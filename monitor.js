const { exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const util = require('util');

const execAsync = util.promisify(exec);

const DEFAULT_INACTIVITY_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_JOBS = 200;
const MAX_LOGS = 400;
const MAX_ISSUES = 200;

/**
 * Create a self-contained monitoring, console-capture, and watchdog controller
 * for the OpenPublisher conversion server.
 */
function createMonitor({ resolveLibreOfficePath, inactivityMs, loadRecentBlocked, workerCount, ports } = {}) {
    const thresholdMs = Number(inactivityMs || process.env.INACTIVITY_ALERT_MS) || DEFAULT_INACTIVITY_MS;
    const poolSize = Math.max(1, parseInt(workerCount || process.env.WORKER_COUNT, 10) || 3);
    const serverStartedAt = Date.now();

    let seq = 0;
    const nextId = (prefix) => `${prefix}_${Date.now()}_${++seq}`;

    const state = {
        serverStartedAt,
        lastDocumentAt: null,
        lastSuccessAt: null,
        lastFileName: null,
        inactivityThresholdMs: thresholdMs,
        inactivityAlertActive: false,
        inactivityTriggeredAt: null,
        blockedFolderCount: 0,
        workerCount: poolSize,
        ports: ports || {
            publicPort: Number(process.env.PORT) || 3000,
            monitorPort: Number(process.env.MONITOR_PORT) || 3001
        },
        stats: {
            totalReceived: 0,
            succeeded: 0,
            warnings: 0,
            failed: 0,
            quarantined: 0,
            cancelled: 0,
            activeCount: 0,
            queuedCount: 0,
            workerCount: poolSize,
            totalDurationMs: 0,
            completedWithDuration: 0
        },
        health: {
            libreOffice: {
                ok: null,
                path: '',
                detail: 'Checking...',
                checkedAt: null
            },
            cloudflared: {
                running: null,
                detail: 'Checking...',
                checkedAt: null
            }
        }
    };

    const jobs = [];
    const logs = [];
    const issues = [];
    const sseClients = new Set();

    // Preserve original console methods so terminal output remains identical
    const origConsole = {
        log: console.log.bind(console),
        warn: console.warn.bind(console),
        error: console.error.bind(console)
    };

    let suppressConsoleHook = false;
    let watchdogInterval = null;
    let heartbeatInterval = null;
    let healthInterval = null;
    let previousCloudflaredRunning = null;

    function formatArgs(args) {
        return args.map((arg) => {
            if (arg instanceof Error) {
                return arg.stack || arg.message || String(arg);
            }
            if (typeof arg === 'string') return arg;
            try {
                return JSON.stringify(arg);
            } catch {
                return String(arg);
            }
        }).join(' ');
    }

    function pushLimited(arr, item, limit) {
        arr.unshift(item);
        if (arr.length > limit) arr.length = limit;
    }

    function broadcast(event, payload) {
        if (sseClients.size === 0) return;
        const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
        for (const res of sseClients) {
            try {
                res.write(frame);
            } catch {
                sseClients.delete(res);
            }
        }
    }

    function getSnapshotState() {
        const now = Date.now();
        const baseline = state.lastDocumentAt || state.serverStartedAt;
        const msSinceLastActivity = Math.max(0, now - baseline);
        const avgDurationMs = state.stats.completedWithDuration > 0
            ? Math.round(state.stats.totalDurationMs / state.stats.completedWithDuration)
            : 0;

        return {
            ...state,
            now,
            hostname: os.hostname(),
            uptimeMs: now - state.serverStartedAt,
            msSinceLastActivity,
            avgDurationMs
        };
    }

    function addLogEntry(level, message, meta = {}) {
        const entry = {
            id: nextId('log'),
            timestamp: Date.now(),
            level,
            message: String(message || '').trimEnd(),
            ...meta
        };
        if (!entry.message) return entry;
        pushLimited(logs, entry, MAX_LOGS);
        broadcast('log', entry);
        return entry;
    }

    function recordIssue({
        level = 'warn',
        source = 'server',
        title,
        message,
        details = '',
        fileName = null,
        endpoint = null,
        jobId = null,
        quarantineId = null,
        savedFileName = null,
        relativePath = null,
        category = null,
        matchedRules = null
    }) {
        const defaultTitle = level === 'error'
            ? 'Error'
            : level === 'alert'
            ? 'Offline Alert'
            : level === 'blocked'
            ? 'Document Quarantined'
            : 'Warning';

        const issue = {
            id: nextId('iss'),
            timestamp: Date.now(),
            level,
            source,
            title: title || defaultTitle,
            message: String(message || 'Unknown issue'),
            details: details ? String(details) : '',
            fileName,
            endpoint,
            jobId,
            quarantineId,
            savedFileName,
            relativePath,
            category,
            matchedRules,
            dismissed: false
        };
        pushLimited(issues, issue, MAX_ISSUES);
        broadcast('issue', issue);
        return issue;
    }

    function emitConsole(level, text) {
        suppressConsoleHook = true;
        try {
            origConsole[level](text);
        } finally {
            suppressConsoleHook = false;
        }
        addLogEntry(level, text);
    }

    function installConsoleHooks() {
        if (console.__openPublisherHooked) return;
        console.__openPublisherHooked = true;

        ['log', 'warn', 'error'].forEach((level) => {
            console[level] = (...args) => {
                origConsole[level](...args);
                if (suppressConsoleHook) return;

                const text = formatArgs(args);
                addLogEntry(level, text);

                if (level === 'warn' || level === 'error') {
                    const firstLine = text.split(/\r?\n/)[0] || text;
                    recordIssue({
                        level,
                        source: 'console',
                        title: level === 'error' ? 'Server Error' : 'Server Warning',
                        message: firstLine,
                        details: text !== firstLine ? text : ''
                    });
                }
            };
        });
    }

    function findJob(jobId) {
        return jobs.find((j) => j.id === jobId) || null;
    }

    function createJob({ kind, endpoint, originalName, sizeBytes, clientIp = null }) {
        const now = Date.now();
        const ext = path.extname(originalName || '').toLowerCase() || (kind === 'pub' ? '.pub' : '.doc');
        const job = {
            id: nextId('job'),
            kind,
            endpoint,
            originalName: originalName || 'Document',
            ext,
            sizeBytes: Number(sizeBytes) || 0,
            clientIp: clientIp || null,
            status: 'queued',
            workerId: null,
            createdAt: now,
            startedAt: null,
            finishedAt: null,
            durationMs: null,
            pdfSizeBytes: null,
            pdfPageCount: null,
            odgPages: null,
            odgPageCount: null,
            odgStatus: null,
            extractedTextBoxCount: null,
            extractedImageCount: null,
            odgError: null,
            warning: null,
            error: null,
            cancelReason: null
        };

        const wasInactive = state.inactivityAlertActive;
        const quietMs = now - (state.lastDocumentAt || state.serverStartedAt);

        state.lastDocumentAt = now;
        state.lastFileName = job.originalName;
        state.stats.totalReceived += 1;
        state.stats.queuedCount += 1;

        if (wasInactive) {
            state.inactivityAlertActive = false;
            state.inactivityTriggeredAt = null;
            const mins = Math.round(quietMs / 60000);
            emitConsole('log', `[Watchdog] Traffic resumed with "${job.originalName}" after ${mins}m of inactivity.`);
            recordIssue({
                level: 'warn',
                source: 'watchdog',
                title: 'Traffic Resumed',
                message: `Document flow resumed after ${mins} minutes of inactivity.`,
                fileName: job.originalName,
                endpoint
            });
        }

        pushLimited(jobs, job, MAX_JOBS);
        const ipTag = job.clientIp ? ` [${job.clientIp}]` : '';
        emitConsole('log', `[Queued] (${ext}) ${job.originalName} (${formatBytes(job.sizeBytes)}) via ${endpoint}${ipTag}`);
        broadcast('job', job);
        broadcast('state', getSnapshotState());
        return job;
    }

    function markJobConverting(jobId, { workerId = null } = {}) {
        const job = findJob(jobId);
        if (!job) return;
        const prevStatus = job.status;
        job.status = 'converting';
        job.startedAt = Date.now();
        job.workerId = Number.isInteger(workerId) ? workerId : null;
        if (prevStatus === 'queued') {
            if (state.stats.queuedCount > 0) state.stats.queuedCount -= 1;
            state.stats.activeCount += 1;
        }
        const workerTag = job.workerId !== null ? `[worker-${job.workerId}] ` : '';
        emitConsole('log', `[Converting] ${workerTag}${job.originalName} -> PDF via LibreOffice...`);
        broadcast('job', job);
        broadcast('state', getSnapshotState());
    }

    function completeJob(jobId, {
        pdfSizeBytes = 0,
        odgPages = null,
        odgStatus = null,
        odgPageCount = null,
        pdfPageCount = null,
        extractedTextBoxCount = null,
        extractedImageCount = null,
        odgError = null,
        tableSidecar = null,
        warning = null,
        warningDetails = ''
    } = {}) {
        const job = findJob(jobId);
        if (!job) return;
        const now = Date.now();
        const prevStatus = job.status;
        job.finishedAt = now;
        job.durationMs = now - (job.startedAt || job.createdAt);
        job.pdfSizeBytes = pdfSizeBytes;
        job.odgPages = odgPages !== null ? odgPages : odgPageCount;
        job.odgStatus = odgStatus || null;
        job.odgPageCount = odgPageCount !== null ? odgPageCount : odgPages;
        job.pdfPageCount = pdfPageCount !== null ? pdfPageCount : null;
        job.extractedTextBoxCount = extractedTextBoxCount !== null ? extractedTextBoxCount : null;
        job.extractedImageCount = extractedImageCount !== null ? extractedImageCount : null;
        job.odgError = odgError || null;
        job.tableSidecar = tableSidecar || null;
        job.warning = warning || null;
        job.status = warning ? 'warning' : 'success';

        if (prevStatus === 'converting' && state.stats.activeCount > 0) {
            state.stats.activeCount -= 1;
        } else if (prevStatus === 'queued' && state.stats.queuedCount > 0) {
            state.stats.queuedCount -= 1;
        }
        state.stats.succeeded += 1;
        if (warning) state.stats.warnings += 1;
        state.stats.totalDurationMs += job.durationMs;
        state.stats.completedWithDuration += 1;
        state.lastSuccessAt = now;

        const workerTag = job.workerId !== null ? `[worker-${job.workerId}] ` : '';
        const pdfPagesTag = pdfPageCount !== null ? `, ${pdfPageCount} PDF page${pdfPageCount === 1 ? '' : 's'}` : '';
        let odgDiagTag = '';
        if (odgStatus) {
            const parts = [`ODG: ${odgStatus}`];
            if (odgPageCount !== null) parts.push(`${odgPageCount}p`);
            if (extractedTextBoxCount !== null) parts.push(`${extractedTextBoxCount} textBoxes`);
            if (extractedImageCount !== null) parts.push(`${extractedImageCount} images`);
            if (odgError && odgStatus !== 'ok') parts.push(`reason=${odgError}`);
            odgDiagTag = ` | ${parts.join(', ')}`;
        } else if (odgPages !== null) {
            odgDiagTag = `, ${odgPages} ODG pages`;
        }
        let sidecarTag = '';
        if (tableSidecar && tableSidecar.sidecarStatus === 'ok') {
            sidecarTag = ` | tableSidecar: ok (${tableSidecar.tablesMatched}/${tableSidecar.tablesFound} tbl, ${tableSidecar.cellsColorPatched} fills, ${tableSidecar.cellsBorderPatched} borders)`;
        } else if (tableSidecar && tableSidecar.sidecarStatus === 'error') {
            sidecarTag = ` | tableSidecar: error (${tableSidecar.error || 'unknown'})`;
        }
        emitConsole('log', `[Success] ${workerTag}${job.originalName} converted in ${(job.durationMs / 1000).toFixed(2)}s (PDF: ${formatBytes(pdfSizeBytes)}${pdfPagesTag}${odgDiagTag}${sidecarTag})`);

        if (warning) {
            emitConsole('warn', `[Warning] ${job.originalName}: ${warning}`);
            recordIssue({
                level: 'warn',
                source: job.kind,
                title: 'Conversion Warning',
                message: warning,
                details: warningDetails,
                fileName: job.originalName,
                endpoint: job.endpoint,
                jobId: job.id
            });
        }

        broadcast('job', job);
        broadcast('state', getSnapshotState());
    }

    function failJob(jobId, { message, details = '' } = {}) {
        const job = findJob(jobId);
        const now = Date.now();
        const errMsg = message || 'Conversion failed.';

        if (job) {
            if (job.status === 'converting' && state.stats.activeCount > 0) {
                state.stats.activeCount -= 1;
            } else if (job.status === 'queued' && state.stats.queuedCount > 0) {
                state.stats.queuedCount -= 1;
            }
            job.finishedAt = now;
            job.durationMs = now - (job.startedAt || job.createdAt);
            job.status = 'error';
            job.error = errMsg;
            broadcast('job', job);
        }

        state.stats.failed += 1;
        const nameLabel = job ? job.originalName : 'Unknown file';
        emitConsole('error', `[Failed] ${nameLabel}: ${errMsg}${details ? `\n${details}` : ''}`);
        recordIssue({
            level: 'error',
            source: job ? job.kind : 'server',
            title: 'Conversion Failed',
            message: errMsg,
            details,
            fileName: job ? job.originalName : null,
            endpoint: job ? job.endpoint : null,
            jobId: job ? job.id : null
        });
        broadcast('state', getSnapshotState());
    }

    function cancelJob(jobId, { reason = 'Client disconnected' } = {}) {
        const job = findJob(jobId);
        if (!job) return;
        if (job.status !== 'queued' && job.status !== 'converting') return;

        const now = Date.now();
        if (job.status === 'queued' && state.stats.queuedCount > 0) {
            state.stats.queuedCount -= 1;
        } else if (job.status === 'converting' && state.stats.activeCount > 0) {
            state.stats.activeCount -= 1;
        }

        job.finishedAt = now;
        job.durationMs = now - job.createdAt;
        job.status = 'cancelled';
        job.cancelReason = reason;
        state.stats.cancelled += 1;

        const ipTag = job.clientIp ? ` [${job.clientIp}]` : '';
        emitConsole('log', `[Cancelled] ${job.originalName}${ipTag}: ${reason}`);
        broadcast('job', job);
        broadcast('state', getSnapshotState());
    }

    function quarantineJob(jobId, { quarantineId, category, matchedRules, savedFileName, relativePath, clientIp, pdfSizeBytes = 0, action = 'quarantine', fileDeleted = false } = {}) {
        const job = findJob(jobId);
        const now = Date.now();
        const catLabel = category || 'Policy Violation';
        const rulesList = Array.isArray(matchedRules) ? matchedRules : [];
        const isDeleted = Boolean(fileDeleted) || action === 'delete';
        const effectiveAction = isDeleted ? 'delete' : 'quarantine';
        const relPath = isDeleted
            ? null
            : (relativePath || (savedFileName ? `blocked/${savedFileName}` : 'blocked/'));

        if (job) {
            if (job.status === 'queued' && state.stats.queuedCount > 0) {
                state.stats.queuedCount -= 1;
            } else if (job.status === 'converting' && state.stats.activeCount > 0) {
                state.stats.activeCount -= 1;
            }
            job.finishedAt = now;
            job.durationMs = now - job.createdAt;
            job.status = 'blocked';
            job.pdfSizeBytes = pdfSizeBytes;
            job.quarantineId = quarantineId || null;
            job.quarantineCategory = catLabel;
            job.action = effectiveAction;
            job.fileDeleted = isDeleted;
            job.savedFileName = isDeleted ? null : (savedFileName || null);
            job.relativePath = relPath;
            job.matchedRules = rulesList;
            broadcast('job', job);
        }

        state.stats.quarantined += 1;
        if (typeof loadRecentBlocked === 'function') {
            state.blockedFolderCount = loadRecentBlocked(200).length;
        } else {
            state.blockedFolderCount += 1;
        }

        const fileName = job ? job.originalName : (savedFileName || 'Unknown file');
        const endpoint = job ? job.endpoint : null;
        const rulesText = rulesList.length ? rulesList.join('\n') : 'Matched safety screening rule';

        if (isDeleted) {
            emitConsole('warn', `[REJECTED] ${fileName} -> deleted immediately (ID: ${quarantineId || 'N/A'}, Category: ${catLabel})`);
        } else {
            emitConsole('warn', `[QUARANTINED] ${fileName} -> ${relPath} (ID: ${quarantineId || 'N/A'}, Category: ${catLabel})`);
        }
        recordIssue({
            level: 'blocked',
            source: 'moderation',
            title: isDeleted ? 'Document Rejected (Deleted)' : 'Document Quarantined',
            message: isDeleted
                ? `Rejected (${catLabel}) before conversion and deleted from disk; notice PDF returned to sender.`
                : `Quarantined (${catLabel}) before conversion; notice PDF returned to sender.`,
            details: `${isDeleted ? 'Reference ID' : 'Quarantine ID'}: ${quarantineId || 'N/A'}\n${isDeleted ? 'Storage: Deleted immediately (metadata-only audit)' : `Folder: ${relPath}`}\nCategory: ${catLabel}\nEndpoint: ${endpoint || 'N/A'}${clientIp ? `\nClient IP: ${clientIp}` : ''}\nMatched rules:\n${rulesText}`,
            fileName,
            endpoint,
            jobId: job ? job.id : null,
            quarantineId: quarantineId || null,
            action: effectiveAction,
            fileDeleted: isDeleted,
            savedFileName: isDeleted ? null : (savedFileName || null),
            relativePath: relPath,
            category: catLabel,
            matchedRules: rulesList
        });
        broadcast('state', getSnapshotState());
    }

    function checkInactivityWatchdog() {
        const now = Date.now();
        const baseline = state.lastDocumentAt || state.serverStartedAt;
        const elapsed = now - baseline;

        if (!state.inactivityAlertActive && elapsed >= state.inactivityThresholdMs) {
            state.inactivityAlertActive = true;
            state.inactivityTriggeredAt = now;
            const hours = (elapsed / 3600000).toFixed(1);
            const msg = state.lastDocumentAt
                ? `No documents received for ${hours} hours (last: ${state.lastFileName || 'unknown'}). Tunnel or upstream may be offline.`
                : `No documents received since server started ${hours} hours ago. Tunnel or upstream may be offline.`;

            emitConsole('error', `[WATCHDOG ALERT] ${msg}`);
            recordIssue({
                level: 'alert',
                source: 'watchdog',
                title: '2-Hour Inactivity Alert',
                message: msg,
                details: `Threshold: ${Math.round(state.inactivityThresholdMs / 60000)} minutes\nLast activity: ${state.lastDocumentAt ? new Date(state.lastDocumentAt).toISOString() : 'None since startup'}`
            });
            broadcast('state', getSnapshotState());
        }
    }

    function resetInactivityWatchdog() {
        state.lastDocumentAt = Date.now();
        state.inactivityAlertActive = false;
        state.inactivityTriggeredAt = null;
        emitConsole('log', '[Watchdog] Inactivity timer manually acknowledged/reset.');
        broadcast('state', getSnapshotState());
    }

    /**
     * POSIX process check: pgrep -x first, pidof as fallback when pgrep is unavailable.
     * pgrep exit code 1 means "no match" (not running); ENOENT means the tool is missing.
     */
    async function isPosixProcessRunning(name) {
        try {
            await execAsync(`pgrep -x ${name}`, { timeout: 4000 });
            return true;
        } catch (err) {
            if (err && err.code === 1) return false;
        }
        try {
            await execAsync(`pidof ${name}`, { timeout: 4000 });
            return true;
        } catch (err) {
            if (err && err.code === 1) return false;
            throw err;
        }
    }

    async function checkSystemHealth() {
        const now = Date.now();

        // 1. Check LibreOffice binary availability
        if (typeof resolveLibreOfficePath === 'function') {
            const rawCmd = resolveLibreOfficePath();
            let unquoted = rawCmd.replace(/^"|"$/g, '');
            if (unquoted === 'soffice') {
                // Align with server.js: explicit env override, then platform candidate paths, then PATH lookup.
                const override = (process.env.SOFFICE_PATH || process.env.LIBREOFFICE_PATH || '').trim().replace(/^"|"$/g, '');
                const candidates = override ? [override] : (
                    process.platform === 'win32'
                        ? ['C:\\Program Files\\LibreOffice\\program\\soffice.exe', 'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe']
                        : process.platform === 'darwin'
                            ? ['/Applications/LibreOffice.app/Contents/MacOS/soffice', '/usr/local/bin/soffice', '/usr/bin/soffice']
                            : ['/usr/bin/soffice', '/usr/bin/libreoffice', '/usr/local/bin/soffice', '/opt/libreoffice/program/soffice', '/snap/bin/libreoffice']
                );
                const hit = candidates.find((c) => fs.existsSync(c));
                if (hit) unquoted = hit;
                else if (override) unquoted = override;
            }
            const prevOk = state.health.libreOffice.ok;

            if (unquoted === 'soffice') {
                try {
                    const finder = process.platform === 'win32' ? 'where soffice' : 'which soffice';
                    const { stdout } = await execAsync(finder, { timeout: 4000 });
                    state.health.libreOffice = {
                        ok: true,
                        path: stdout.trim().split(/\r?\n/)[0] || 'soffice',
                        detail: 'Found in system PATH',
                        checkedAt: now
                    };
                } catch {
                    state.health.libreOffice = {
                        ok: false,
                        path: 'soffice',
                        detail: 'LibreOffice (soffice) not found in default paths or PATH',
                        checkedAt: now
                    };
                }
            } else {
                const exists = fs.existsSync(unquoted);
                state.health.libreOffice = {
                    ok: exists,
                    path: unquoted,
                    detail: exists ? 'Executable found' : `Executable not found at ${unquoted}`,
                    checkedAt: now
                };
            }

            if (state.health.libreOffice.ok === false && prevOk !== false) {
                emitConsole('error', `[Health] LibreOffice missing: ${state.health.libreOffice.detail}`);
                recordIssue({
                    level: 'error',
                    source: 'health',
                    title: 'LibreOffice Not Found',
                    message: state.health.libreOffice.detail,
                    details: `Resolved path: ${state.health.libreOffice.path}`
                });
            }
        }

        // 2. Check cloudflared (non-invasive process inspection: tasklist on Windows, pgrep/pidof elsewhere)
        {
            try {
                let running;
                const cfName = process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared';
                if (process.platform === 'win32') {
                    const { stdout } = await execAsync('tasklist /FI "IMAGENAME eq cloudflared.exe" /FO CSV /NH', { timeout: 4000 });
                    running = /"cloudflared\.exe"/i.test(stdout);
                } else {
                    running = await isPosixProcessRunning('cloudflared');
                }
                state.health.cloudflared = {
                    running,
                    detail: running ? `${cfName} active locally` : `${cfName} not running on this machine`,
                    checkedAt: now
                };

                if (previousCloudflaredRunning === true && running === false) {
                    emitConsole('warn', `[Health] ${cfName} is no longer running locally. Quick tunnel may have closed.`);
                    recordIssue({
                        level: 'warn',
                        source: 'tunnel',
                        title: 'Cloudflare Tunnel Stopped',
                        message: `${cfName} is no longer detected on this host.`,
                        details: 'Check start-cloudflare.bat console or restart the quick tunnel.'
                    });
                }
                previousCloudflaredRunning = running;
            } catch (err) {
                state.health.cloudflared = {
                    running: null,
                    detail: `Unable to check process: ${err.message}`,
                    checkedAt: now
                };
            }
        }

        broadcast('state', getSnapshotState());
    }

    function startBackgroundChecks() {
        installConsoleHooks();
        checkSystemHealth().catch(() => {});

        if (!watchdogInterval) {
            watchdogInterval = setInterval(checkInactivityWatchdog, 15000);
            watchdogInterval.unref();
        }
        if (!healthInterval) {
            healthInterval = setInterval(() => {
                checkSystemHealth().catch(() => {});
            }, 30000);
            healthInterval.unref();
        }
        if (!heartbeatInterval) {
            heartbeatInterval = setInterval(() => {
                broadcast('ping', {
                    now: Date.now(),
                    state: getSnapshotState()
                });
            }, 10000);
            heartbeatInterval.unref();
        }
    }

    function stopBackgroundChecks() {
        clearInterval(watchdogInterval);
        clearInterval(healthInterval);
        clearInterval(heartbeatInterval);
        watchdogInterval = null;
        healthInterval = null;
        heartbeatInterval = null;
    }

    function registerRoutes(app) {
        app.get('/api/status', (req, res) => {
            res.json({
                ok: true,
                state: getSnapshotState(),
                jobsCount: jobs.length,
                issuesCount: issues.filter((i) => !i.dismissed).length
            });
        });

        app.get('/api/events', (req, res) => {
            res.setHeader('Content-Type', 'text/event-stream');
            res.setHeader('Cache-Control', 'no-cache, no-transform');
            res.setHeader('Connection', 'keep-alive');
            res.setHeader('X-Accel-Buffering', 'no');
            if (typeof res.flushHeaders === 'function') res.flushHeaders();

            sseClients.add(res);

            const initPayload = {
                state: getSnapshotState(),
                jobs: jobs.slice(0, 100),
                logs: logs.slice(0, 200),
                issues: issues.filter((i) => !i.dismissed).slice(0, 100)
            };
            res.write(`event: init\ndata: ${JSON.stringify(initPayload)}\n\n`);

            req.on('close', () => {
                sseClients.delete(res);
            });
        });

        app.post('/api/issues/dismiss', (req, res) => {
            const { id, all } = req.body || {};
            if (all) {
                issues.forEach((i) => { i.dismissed = true; });
            } else if (id) {
                const target = issues.find((i) => i.id === id);
                if (target) target.dismissed = true;
            }
            broadcast('issues_sync', issues.filter((i) => !i.dismissed).slice(0, 100));
            res.json({ ok: true });
        });

        app.post('/api/logs/clear', (req, res) => {
            logs.length = 0;
            broadcast('logs_cleared', { now: Date.now() });
            res.json({ ok: true });
        });

        app.post('/api/watchdog/acknowledge', (req, res) => {
            resetInactivityWatchdog();
            res.json({ ok: true, state: getSnapshotState() });
        });
    }

    function preloadBlockedHistory() {
        if (typeof loadRecentBlocked !== 'function') return;
        const recentBlocked = loadRecentBlocked(50);
        state.blockedFolderCount = recentBlocked.length;
        for (let i = recentBlocked.length - 1; i >= 0; i--) {
            const rec = recentBlocked[i];
            if (!rec || !rec.quarantineId) continue;
            const exists = issues.some((iss) => iss.quarantineId && iss.quarantineId === rec.quarantineId);
            if (exists) continue;
            const rulesText = Array.isArray(rec.matchedRules) && rec.matchedRules.length
                ? rec.matchedRules.join('\n')
                : 'Matched safety screening rule';
            const isDeleted = Boolean(rec.fileDeleted) || rec.action === 'delete';
            const relPath = isDeleted
                ? null
                : (rec.relativePath || (rec.savedFileName ? `blocked/${rec.savedFileName}` : null));
            pushLimited(issues, {
                id: nextId('iss'),
                timestamp: rec.timestamp || Date.now(),
                level: 'blocked',
                source: 'moderation',
                title: isDeleted ? 'Document Rejected (Deleted)' : 'Document Quarantined',
                message: isDeleted
                    ? `Rejected (${rec.category || 'Policy Violation'}) before conversion and deleted from disk.`
                    : `Quarantined (${rec.category || 'Policy Violation'}) for manual review.`,
                details: `${isDeleted ? 'Reference ID' : 'Quarantine ID'}: ${rec.quarantineId}\n${isDeleted ? 'Storage: Deleted immediately (metadata-only audit)' : `Folder: ${relPath}`}\nCategory: ${rec.category || 'Policy Violation'}\nEndpoint: ${rec.endpoint || 'N/A'}${rec.clientIp ? `\nClient IP: ${rec.clientIp}` : ''}\nMatched rules:\n${rulesText}`,
                fileName: rec.originalName || rec.savedFileName || 'Document',
                endpoint: rec.endpoint || null,
                jobId: null,
                quarantineId: rec.quarantineId,
                action: isDeleted ? 'delete' : 'quarantine',
                fileDeleted: isDeleted,
                savedFileName: isDeleted ? null : rec.savedFileName,
                relativePath: relPath,
                category: rec.category || null,
                matchedRules: rec.matchedRules || [],
                dismissed: false
            }, MAX_ISSUES);
        }
    }

    preloadBlockedHistory();

    return {
        installConsoleHooks,
        startBackgroundChecks,
        stopBackgroundChecks,
        registerRoutes,
        createJob,
        markJobConverting,
        completeJob,
        failJob,
        cancelJob,
        quarantineJob,
        recordIssue,
        checkSystemHealth,
        getSnapshotState
    };
}

function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

module.exports = {
    createMonitor,
    DEFAULT_INACTIVITY_MS,
    formatBytes
};
