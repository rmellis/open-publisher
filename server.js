/**
 * OpenPublisher Document Conversion Server (GNU GPL v2).
 * This server and the modern Microsoft Publisher 2000+ (0x2C) sidecars
 * (pub-shape-sidecar.js, pub-table-sidecar.js) are original OpenPublisher code.
 * Clean-room legacy Publisher 95/97/98 (0x22) recovery in pub-legacy-sidecar.js
 * was written from the MPL-2.0 alosslessdev/mspub-file-format specification
 * (spec/ and kaitai/ only).
 */

const express = require('express');
const multer = require('multer');
const { spawn, execFileSync } = require('child_process');
const cors = require('cors');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { createMonitor } = require('./monitor');
const { patchOdgTablesFromPub } = require('./pub-table-sidecar');
const { patchOdgShapesFromPub } = require('./pub-shape-sidecar');
const { patchOdgLegacyFromPub } = require('./pub-legacy-sidecar');
const {
    screenFilename,
    quarantineFile,
    rejectAndDeleteFile,
    buildQuarantineNoticePdf,
    loadRecentBlocked,
    BLOCKED_DIR
} = require('./moderation');

const PORT = Number(process.env.PORT) || 3000;
const MONITOR_PORT = Number(process.env.MONITOR_PORT) || 3001;
/**
 * Resolve LibreOffice worker count: LIBREOFFICE_WORKERS (or legacy WORKER_COUNT) clamped to 1..12,
 * otherwise auto-scaled from CPU threads: min(6, max(3, cpus - 2)).
 */
function resolveWorkerCount(env, cpuCount) {
    const raw = parseInt(env.LIBREOFFICE_WORKERS, 10);
    const legacy = parseInt(env.WORKER_COUNT, 10);
    const explicit = Number.isFinite(raw) ? raw : (Number.isFinite(legacy) ? legacy : null);
    if (explicit !== null) return Math.min(12, Math.max(1, explicit));
    return Math.min(6, Math.max(3, (Number(cpuCount) || 1) - 2));
}
const WORKER_COUNT = resolveWorkerCount(process.env, os.cpus().length);
const LIBREOFFICE_PDF_TIMEOUT_MS = Number(process.env.LIBREOFFICE_PDF_TIMEOUT_MS) || 60000;
const LIBREOFFICE_ODG_TIMEOUT_MS = Number(process.env.LIBREOFFICE_ODG_TIMEOUT_MS) || 25000;
const LIBREOFFICE_MAX_OUTPUT = 16 * 1024; // Keep last 16 KB of stdout/stderr
const MAX_QUEUE_SIZE = Math.max(1, parseInt(process.env.MAX_QUEUE, 10) || parseInt(process.env.MAX_QUEUE_SIZE, 10) || Math.max(12, WORKER_COUNT * 3));
const MAX_PER_IP_INFLIGHT = Math.max(1, parseInt(process.env.MAX_PER_IP_INFLIGHT, 10) || 3);
const MAX_QUEUE_WAIT_MS = Math.max(1000, parseInt(process.env.MAX_QUEUE_WAIT_MS, 10) || 45000);
const ODG_SKIP_AFTER_ELAPSED_MS = Math.max(5000, parseInt(process.env.ODG_SKIP_AFTER_ELAPSED_MS, 10) || 65000);
const MAX_UPLOAD_MB = Math.max(1, parseInt(process.env.MAX_UPLOAD_MB, 10) || 50);
const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
const UPLOAD_SWEEP_INTERVAL_MS = 30 * 60 * 1000;
// Worker profiles: WORKER_PROFILE_DIR, else os.tmpdir() (honors TMPDIR RAM disk) on Linux/macOS.
// Windows keeps the persistent ./lo-profiles default for backward compatibility.
const LO_PROFILES_DIR = process.env.WORKER_PROFILE_DIR && process.env.WORKER_PROFILE_DIR.trim()
    ? path.resolve(process.env.WORKER_PROFILE_DIR.trim())
    : (process.platform === 'win32'
        ? path.join(__dirname, 'lo-profiles')
        : path.join(os.tmpdir(), 'lo-profiles'));

const FAST_HEADLESS_FLAGS = [
    '--headless',
    '--nologo',
    '--nofirststartwizard',
    '--norestore',
    '--nodefault'
];

let AdmZip = null;
let DOMParser = null;
let XMLSerializer = null;
const odgParserLoadErrors = [];
try {
    AdmZip = require('adm-zip');
} catch (e) {
    odgParserLoadErrors.push(`adm-zip: ${e.message}`);
}
try {
    const xmldom = require('@xmldom/xmldom');
    DOMParser = xmldom.DOMParser;
    XMLSerializer = xmldom.XMLSerializer;
    if (typeof DOMParser !== 'function') {
        odgParserLoadErrors.push('@xmldom/xmldom: DOMParser export is not a constructor');
        DOMParser = null;
    }
    if (typeof XMLSerializer !== 'function') {
        XMLSerializer = null;
    }
} catch (e) {
    odgParserLoadErrors.push(`@xmldom/xmldom: ${e.message}`);
}
if (odgParserLoadErrors.length > 0) {
    console.warn(`[Startup Warning] ODG extraction dependencies unavailable (${odgParserLoadErrors.join('; ')}). /api/convert-pub will fall back to PDF-only.`);
}

const uploadDir = process.env.UPLOAD_DIR && process.env.UPLOAD_DIR.trim()
    ? path.resolve(process.env.UPLOAD_DIR.trim())
    : (process.env.TMPDIR && process.env.TMPDIR.trim()
        ? path.join(process.env.TMPDIR.trim(), 'pub-uploads')
        : path.join(__dirname, 'uploads'));
fs.mkdirSync(uploadDir, { recursive: true });
if (!fs.existsSync(BLOCKED_DIR)) fs.mkdirSync(BLOCKED_DIR, { recursive: true });
console.log('[Startup] Quarantine directory: ' + BLOCKED_DIR);
fs.mkdirSync(LO_PROFILES_DIR, { recursive: true });
console.log(`[Startup] LibreOffice workers: ${WORKER_COUNT} (max queue ${MAX_QUEUE_SIZE}); upload dir: ${uploadDir}; worker profile base dir: ${LO_PROFILES_DIR}`);

/**
 * Fix Multer/Busboy UTF-8 filename mojibake (reinterprets latin1 byte strings as UTF-8
 * when valid, while leaving pure ASCII and already-decoded Unicode strings untouched).
 */
function decodeOriginalFilename(rawName) {
    if (!rawName) return '';
    const str = String(rawName);
    if (!/[\u0080-\u00FF]/.test(str) || /[^\u0000-\u00FF]/.test(str)) {
        return str;
    }
    const decoded = Buffer.from(str, 'latin1').toString('utf8');
    if (decoded.includes('\uFFFD')) {
        return str;
    }
    return decoded;
}

const trackedUploadPaths = new Set();

function normalizeTrackedPath(targetPath) {
    return targetPath ? path.resolve(targetPath) : '';
}

function trackUploadPath(targetPath) {
    const normalized = normalizeTrackedPath(targetPath);
    if (normalized) trackedUploadPaths.add(normalized);
}

function untrackUploadPath(targetPath) {
    const normalized = normalizeTrackedPath(targetPath);
    if (normalized) trackedUploadPaths.delete(normalized);
}

/**
 * Sweep orphaned temp files and output folders inside uploads/ ONLY.
 * Never touches blocked/ or lo-profiles/.
 */
function sweepUploadsDir({ maxAgeMs = 0 } = {}) {
    if (!fs.existsSync(uploadDir)) return 0;
    const resolvedUploadDir = path.resolve(uploadDir);
    const now = Date.now();
    let removed = 0;

    let entries = [];
    try {
        entries = fs.readdirSync(resolvedUploadDir, { withFileTypes: true });
    } catch {
        return 0;
    }

    for (const entry of entries) {
        const resolvedTarget = path.resolve(resolvedUploadDir, entry.name);
        if (!resolvedTarget.startsWith(resolvedUploadDir + path.sep)) continue;
        if (trackedUploadPaths.has(resolvedTarget)) continue;

        if (maxAgeMs > 0) {
            try {
                const stat = fs.statSync(resolvedTarget);
                if (now - stat.mtimeMs < maxAgeMs) continue;
            } catch {
                continue;
            }
        }

        try {
            if (entry.isDirectory()) {
                fs.rmSync(resolvedTarget, { recursive: true, force: true });
            } else {
                fs.unlinkSync(resolvedTarget);
            }
            removed += 1;
        } catch {}
    }

    return removed;
}

const KNOWN_EXTENSIONS = new Set(['.pub', '.pubx', '.doc', '.docx']);
const uploadStorage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, uploadDir),
    filename: (req, file, cb) => {
        const decodedName = decodeOriginalFilename(file.originalname || '');
        const rawExt = path.extname(decodedName).toLowerCase();
        const safeExt = KNOWN_EXTENSIONS.has(rawExt)
            ? rawExt
            : (/^\.[a-z0-9]{1,8}$/.test(rawExt) ? rawExt : '');
        // Pure ASCII temp filename on disk; decoded UTF-8 originalname stays in memory only
        const fileName = `upload_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${safeExt}`;
        const fullPath = path.join(uploadDir, fileName);
        req._pendingUploadPath = fullPath;
        trackUploadPath(fullPath);
        cb(null, fileName);
    }
});

const upload = multer({
    storage: uploadStorage,
    limits: { fileSize: MAX_UPLOAD_BYTES }
});

/**
 * Public conversion Express app (exposed on PORT, e.g. via Cloudflare Quick Tunnel).
 * Intentionally does NOT mount public/ static assets or any monitoring endpoints.
 */
const app = express();
app.set('trust proxy', 1);
app.use(cors());
app.use(express.json({ limit: '50mb' }));

/**
 * Private LAN monitoring Express app (served on MONITOR_PORT, default 3001).
 */
const monitorApp = express();
monitorApp.use(express.json({ limit: '2mb' }));
monitorApp.use(express.static(path.join(__dirname, 'public')));

/**
 * Resolve unquoted LibreOffice executable path across Windows, macOS, and Linux
 * for direct child_process.spawn execution (no cmd.exe wrapper).
 */
function resolveLibreOfficePath() {
    const override = process.env.SOFFICE_PATH || process.env.LIBREOFFICE_PATH;
    if (override && override.trim()) {
        return override.trim().replace(/^"|"$/g, '');
    }
    let candidates;
    if (process.platform === 'win32') {
        candidates = [
            'C:\\Program Files\\LibreOffice\\program\\soffice.exe',
            'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe'
        ];
    } else if (process.platform === 'darwin') {
        candidates = [
            '/Applications/LibreOffice.app/Contents/MacOS/soffice',
            '/usr/local/bin/soffice',
            '/usr/bin/soffice'
        ];
    } else {
        candidates = [
            '/usr/bin/soffice',
            '/usr/bin/libreoffice',
            '/usr/local/bin/soffice',
            '/opt/libreoffice/program/soffice',
            '/snap/bin/libreoffice'
        ];
    }
    for (const c of candidates) {
        if (fs.existsSync(c)) return c;
    }
    return process.platform === 'win32' ? 'soffice' : 'soffice';
}

/**
 * Environment for LibreOffice child processes: forwards TMPDIR / TEMP / TMP so a
 * configured RAM disk (for example TMPDIR=/path/to/ramdisk) is used by LibreOffice.
 */
function buildLibreOfficeEnv() {
    const env = { ...process.env };
    const tmp = process.env.TMPDIR || process.env.TEMP || process.env.TMP;
    if (tmp) {
        env.TMPDIR = tmp;
        env.TEMP = tmp;
        env.TMP = tmp;
    }
    return env;
}

/**
 * Convert a local filesystem directory path into a properly encoded file:/// URI
 * compatible with LibreOffice's -env:UserInstallation flag on Windows and Unix.
 */
function toFileUri(dirPath) {
    return pathToFileURL(path.resolve(dirPath)).href;
}

/**
 * Delete stale LibreOffice .lock / .~lock.* files inside a worker profile directory.
 */
function cleanProfileLocks(profileDir, depth = 0) {
    if (!profileDir || depth > 2 || !fs.existsSync(profileDir)) return;
    let entries = [];
    try {
        entries = fs.readdirSync(profileDir, { withFileTypes: true });
    } catch {
        return;
    }
    for (const entry of entries) {
        const fullPath = path.join(profileDir, entry.name);
        if (entry.isDirectory()) {
            cleanProfileLocks(fullPath, depth + 1);
        } else if (entry.name === '.lock' || entry.name.startsWith('.~lock.')) {
            try { fs.unlinkSync(fullPath); } catch {}
        }
    }
}

/**
 * Create a parallel LibreOffice worker pool backed by persistent isolated user profiles
 * (./lo-profiles/worker-0, worker-1, ...).
 */
function createWorkerPool(count) {
    const workers = [];
    for (let i = 0; i < count; i++) {
        const profileDir = path.join(LO_PROFILES_DIR, `worker-${i}`);
        if (!fs.existsSync(profileDir)) {
            fs.mkdirSync(profileDir, { recursive: true });
        }
        cleanProfileLocks(profileDir);
        workers.push({
            id: i,
            name: `worker-${i}`,
            profileDir,
            profileUri: toFileUri(profileDir)
        });
    }

    // Also clean stale locks in any leftover worker-* directories if WORKER_COUNT was lowered
    try {
        for (const entry of fs.readdirSync(LO_PROFILES_DIR, { withFileTypes: true })) {
            if (entry.isDirectory() && entry.name.startsWith('worker-')) {
                cleanProfileLocks(path.join(LO_PROFILES_DIR, entry.name));
            }
        }
    } catch {}

    const available = [...workers];
    const waiters = [];

    function acquire({ maxWaitMs = MAX_QUEUE_WAIT_MS } = {}) {
        if (available.length > 0) {
            return {
                promise: Promise.resolve(available.shift()),
                cancel: () => false
            };
        }

        let waiter = null;
        const promise = new Promise((resolve, reject) => {
            waiter = {
                resolve,
                reject,
                settled: false,
                timer: null
            };
            if (maxWaitMs > 0) {
                waiter.timer = setTimeout(() => {
                    if (waiter.settled) return;
                    waiter.settled = true;
                    const idx = waiters.indexOf(waiter);
                    if (idx !== -1) waiters.splice(idx, 1);
                    const err = new Error(`Conversion queue wait exceeded ${Math.round(maxWaitMs / 1000)}s`);
                    err.code = 'QUEUE_TIMEOUT';
                    err.status = 503;
                    reject(err);
                }, maxWaitMs);
                waiter.timer.unref();
            }
            waiters.push(waiter);
        });

        function cancel(reason = 'Client disconnected while queued') {
            if (!waiter || waiter.settled) return false;
            waiter.settled = true;
            if (waiter.timer) clearTimeout(waiter.timer);
            const idx = waiters.indexOf(waiter);
            if (idx !== -1) waiters.splice(idx, 1);
            const err = new Error(reason);
            err.code = 'CLIENT_CANCELLED';
            waiter.reject(err);
            return true;
        }

        return { promise, cancel };
    }

    function release(worker) {
        while (waiters.length > 0) {
            const nextWaiter = waiters.shift();
            if (nextWaiter.settled) continue;
            nextWaiter.settled = true;
            if (nextWaiter.timer) clearTimeout(nextWaiter.timer);
            nextWaiter.resolve(worker);
            return;
        }
        available.push(worker);
    }

    async function run(taskFn, options = {}) {
        const { promise } = acquire(options);
        const worker = await promise;
        try {
            return await taskFn(worker);
        } finally {
            release(worker);
        }
    }

    return {
        count,
        workers,
        acquire,
        release,
        run,
        getQueueSize: () => waiters.length,
        getActiveCount: () => count - available.length
    };
}

const workerPool = createWorkerPool(WORKER_COUNT);
const activeLibreOfficeChildren = new Set();

function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Forcefully terminate a LibreOffice process tree (soffice.exe + soffice.bin children).
 */
function killProcessTree(child) {
    return new Promise((resolve) => {
        if (!child || !child.pid) return resolve();

        let settled = false;
        const done = () => {
            if (settled) return;
            settled = true;
            resolve();
        };

        const guard = setTimeout(done, 4000);
        guard.unref();

        if (process.platform !== 'win32') {
            // POSIX: kill the whole process group (soffice wrapper + soffice.bin), fall back to the child.
            try { process.kill(-child.pid, 'SIGKILL'); } catch {
                try { child.kill('SIGKILL'); } catch {}
            }
            clearTimeout(guard);
            done();
            return;
        }
        if (process.platform === 'win32') {
            try {
                const killer = spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], {
                    windowsHide: true,
                    stdio: 'ignore'
                });
                killer.once('close', () => {
                    clearTimeout(guard);
                    done();
                });
                killer.once('error', () => {
                    try { child.kill('SIGKILL'); } catch {}
                    clearTimeout(guard);
                    done();
                });
            } catch {
                try { child.kill('SIGKILL'); } catch {}
                clearTimeout(guard);
                done();
            }
        } else {
            try { child.kill('SIGKILL'); } catch {}
            clearTimeout(guard);
            done();
        }
    });
}

/**
 * Spawn headless LibreOffice directly (no cmd.exe shell) using an isolated worker profile,
 * enforcing a hard timeout with Windows process-tree kill and profile lock cleanup.
 */
function runLibreOffice(worker, convertArgs, timeoutMs) {
    return new Promise((resolve, reject) => {
        const sofficePath = resolveLibreOfficePath();
        const args = [
            ...FAST_HEADLESS_FLAGS,
            `-env:UserInstallation=${worker.profileUri}`,
            ...convertArgs
        ];

        let stdout = '';
        let stderr = '';
        let finished = false;
        let timedOut = false;

        const child = spawn(sofficePath, args, {
            windowsHide: true,
            detached: process.platform !== 'win32',
            env: buildLibreOfficeEnv(),
            stdio: ['ignore', 'pipe', 'pipe']
        });
        activeLibreOfficeChildren.add(child);

        let closeResolve = null;
        const closePromise = new Promise((r) => { closeResolve = r; });

        const appendCapped = (current, chunk) => {
            const combined = current + chunk.toString('utf8');
            if (combined.length <= LIBREOFFICE_MAX_OUTPUT) return combined;
            return combined.slice(-LIBREOFFICE_MAX_OUTPUT);
        };

        if (child.stdout) {
            child.stdout.on('data', (chunk) => { stdout = appendCapped(stdout, chunk); });
        }
        if (child.stderr) {
            child.stderr.on('data', (chunk) => { stderr = appendCapped(stderr, chunk); });
        }

        const timer = setTimeout(async () => {
            if (finished) return;
            timedOut = true;
            finished = true;

            await killProcessTree(child);
            activeLibreOfficeChildren.delete(child);
            await Promise.race([closePromise, delay(1500)]);
            await delay(250);
            cleanProfileLocks(worker.profileDir);

            const err = new Error(
                `LibreOffice timed out after ${Math.round(timeoutMs / 1000)}s (${worker.name}, PID ${child.pid || 'unknown'})`
            );
            err.code = 'ETIMEDOUT';
            err.timedOut = true;
            err.stdout = stdout;
            err.stderr = stderr;
            reject(err);
        }, timeoutMs);
        timer.unref();

        child.once('error', (spawnErr) => {
            activeLibreOfficeChildren.delete(child);
            if (closeResolve) closeResolve();
            if (finished) return;
            finished = true;
            clearTimeout(timer);
            cleanProfileLocks(worker.profileDir);
            spawnErr.stdout = stdout;
            spawnErr.stderr = stderr;
            reject(spawnErr);
        });

        child.once('close', (code, signal) => {
            activeLibreOfficeChildren.delete(child);
            if (closeResolve) closeResolve();
            if (finished || timedOut) return;
            finished = true;
            clearTimeout(timer);

            if (code === 0) {
                resolve({ stdout, stderr });
            } else {
                cleanProfileLocks(worker.profileDir);
                const err = new Error(
                    `LibreOffice exited with code ${code}${signal ? ` (signal ${signal})` : ''} (${worker.name})`
                );
                err.exitCode = code;
                err.signal = signal;
                err.stdout = stdout;
                err.stderr = stderr;
                reject(err);
            }
        });
    });
}

/**
 * Translate Private Use Area (PUA) and Symbol/Wingdings/Webdings characters
 * into standard Unicode glyphs (such as the Windows key symbol).
 */
const PUA_SYMBOL_MAP = {
    '\uF0FF': '⊞', '\uE000': '⊞', '\uE782': '⊞', '\uF8FF': '⊞',
    '\uF021': '✁', '\uF022': '“', '\uF028': '☎', '\uF029': '✆',
    '\uF02A': '✉', '\uF03C': '💾', '\uF04A': '☺', '\uF04B': '😐',
    '\uF04C': '☹', '\uF050': '✈', '\uF052': '☀', '\uF054': '❄',
    '\uF06C': '●', '\uF06D': '❍', '\uF06E': '■', '\uF06F': '□',
    '\uF071': '❑', '\uF072': '❒', '\uF073': '⧫', '\uF074': '◆',
    '\uF075': '❖', '\uF076': '➢', '\uF077': '♦', '\uF091': '‘',
    '\uF092': '’', '\uF093': '“', '\uF094': '”', '\uF096': '-',
    '\uF097': '-', '\uF09F': '•', '\uF0A7': '▪', '\uF0A8': '▫',
    '\uF0B7': '•', '\uF0D8': '➢', '\uF0DC': '➔', '\uF0E0': '➡',
    '\uF0E8': '➔', '\uF0F0': '⇨', '\uF0FC': '✔', '\uF0FD': '☒',
    '\uF0FE': '☑'
};

function sanitizePublisherText(str, fontName = '') {
    if (!str) return '';
    let out = String(str);
    // Replace known PUA codes
    out = out.replace(/[\uE000-\uF8FF]/g, (ch) => {
        if (PUA_SYMBOL_MAP[ch]) return PUA_SYMBOL_MAP[ch];
        const code = ch.charCodeAt(0);
        // Wingdings / Symbol ASCII mapped into 0xF020..0xF07E
        if (code >= 0xF020 && code <= 0xF07E) {
            const lowerFont = (fontName || '').toLowerCase();
            if (!lowerFont.includes('wingding') && !lowerFont.includes('webding') && !lowerFont.includes('symbol')) {
                return String.fromCharCode(code - 0xF000);
            }
        }
        return '⊞';
    });
    // Repair corrupted replacement character quotes around words (e.g. \uFFFDDuplicate\uFFFD -> “Duplicate”)
    out = out.replace(/\uFFFD([^\uFFFD]+)\uFFFD/g, '“$1”');
    out = out.replace(/^\uFFFD/, '“').replace(/\uFFFD$/, '”');
    return out;
}

function roundMetric(val, decimals = 2) {
    const num = Number(val);
    if (!Number.isFinite(num)) return 0;
    const factor = Math.pow(10, decimals);
    return Math.round(num * factor) / factor;
}

const MM_PER_INCH = 25.4;
const PT_PER_INCH = 72;
const PX_PER_INCH = 96;

function mmToPt(mm) {
    return (Number(mm) || 0) * (PT_PER_INCH / MM_PER_INCH);
}

function mmToPx(mm) {
    return (Number(mm) || 0) * (PX_PER_INCH / MM_PER_INCH);
}

function ptToPx(pt) {
    return (Number(pt) || 0) * (PX_PER_INCH / PT_PER_INCH);
}

/**
 * Convert ODF measurement strings (e.g. "2.54cm", "1.5in", "72pt", "10mm", "100px")
 * into millimeters (mm). Returns fallback (default 0) when missing/unparseable.
 */
function parseMeasureToMm(val, fallback = 0) {
    if (val === undefined || val === null || val === '') return fallback;
    const s = String(val).trim().toLowerCase();
    const num = parseFloat(s);
    if (!Number.isFinite(num)) return fallback;
    if (s.endsWith('cm')) return num * 10;
    if (s.endsWith('mm')) return num;
    if (s.endsWith('in')) return num * MM_PER_INCH;
    if (s.endsWith('pt')) return num * (MM_PER_INCH / PT_PER_INCH);
    if (s.endsWith('pc')) return num * 12 * (MM_PER_INCH / PT_PER_INCH);
    if (s.endsWith('px')) return num * (MM_PER_INCH / PX_PER_INCH);
    // Bare unitless lengths in SVG/ODF default to mm / user units (treat small cm-less values safely as px-equivalent)
    return num * (MM_PER_INCH / PX_PER_INCH);
}

/**
 * Convert measurement strings (e.g. "2.54cm", "1.5in", "72pt", "100px") to 96-DPI CSS pixels
 */
function parseMeasureToPx(val) {
    if (val === undefined || val === null || val === '') return 0;
    const s = String(val).trim().toLowerCase();
    const num = parseFloat(s);
    if (isNaN(num)) return 0;
    if (s.endsWith('cm')) return num * (96 / 2.54);
    if (s.endsWith('mm')) return num * (96 / 25.4);
    if (s.endsWith('in')) return num * 96;
    if (s.endsWith('pt')) return num * (96 / 72);
    if (s.endsWith('pc')) return num * 16;
    return num;
}

function parseMeasureToPt(val, fallback = 0) {
    if (val === undefined || val === null || val === '') return fallback;
    const mm = parseMeasureToMm(val, null);
    if (mm === null) return fallback;
    return roundMetric(mmToPt(mm), 2);
}

function parseOpacityValue(val) {
    if (val === undefined || val === null || val === '') return null;
    const s = String(val).trim();
    const num = parseFloat(s);
    if (!Number.isFinite(num)) return null;
    if (s.endsWith('%')) return roundMetric(Math.max(0, Math.min(1, num / 100)), 3);
    if (num > 1) return roundMetric(Math.max(0, Math.min(1, num / 100)), 3);
    return roundMetric(Math.max(0, Math.min(1, num)), 3);
}

function parseDrawTransform(transformStr) {
    if (!transformStr || !String(transformStr).trim()) return null;
    const raw = String(transformStr).trim();
    let rotationDeg = 0;
    let translateXMm = 0;
    let translateYMm = 0;

    const rotMatch = raw.match(/rotate\s*\(\s*([^)]+)\)/i);
    if (rotMatch) {
        const rad = parseFloat(rotMatch[1]);
        if (Number.isFinite(rad)) {
            // ODF SVG rotate(angle) uses counter-clockwise radians; CSS rotate is clockwise degrees
            rotationDeg = roundMetric((-rad * 180) / Math.PI, 2);
        }
    }
    const transMatch = raw.match(/translate\s*\(\s*([^\s,)]+)[\s,]+([^)]+)\)/i);
    if (transMatch) {
        translateXMm = parseMeasureToMm(transMatch[1], 0);
        translateYMm = parseMeasureToMm(transMatch[2], 0);
    }

    return {
        raw,
        rotationDeg,
        translateXMm: roundMetric(translateXMm, 2),
        translateYMm: roundMetric(translateYMm, 2)
    };
}

/**
 * Count total PDF pages directly from a rendered PDF buffer without extra dependencies.
 */
function countPdfPages(pdfBuffer) {
    if (!pdfBuffer || !pdfBuffer.length) return null;
    try {
        const latin = Buffer.isBuffer(pdfBuffer) ? pdfBuffer.toString('latin1') : String(pdfBuffer);
        // Count leaf /Type /Page dictionaries (LibreOffice exports uncompressed page objects)
        const leafMatches = latin.match(/\/Type\s*\/Page(?![a-zA-Z0-9])/g);
        const leafCount = leafMatches ? leafMatches.length : 0;

        // Also inspect /Type /Pages /Count N declarations
        let maxDeclaredCount = 0;
        const pagesDictRegex = /\/Type\s*\/Pages\b[\s\S]{0,400}?\/Count\s+(\d+)/g;
        let m;
        while ((m = pagesDictRegex.exec(latin)) !== null) {
            const count = parseInt(m[1], 10);
            if (Number.isFinite(count) && count > maxDeclaredCount) {
                maxDeclaredCount = count;
            }
        }
        return maxDeclaredCount > 0 ? maxDeclaredCount : (leafCount > 0 ? leafCount : null);
    } catch {
        return null;
    }
}

/**
 * Deduplicate cloned/offset shadow text frames emitted by libmspub / SVG / ODG.
 * Converts the underlying offset shadow node into native CSS text-shadow properties
 * on the primary editable text node.
 */
function deduplicateShadowFrames(frames) {
    if (!Array.isArray(frames) || frames.length < 2) return frames || [];
    const consumed = new Set();
    const result = [];

    const norm = (t) => (t || '').replace(/\s+/g, ' ').trim();

    for (let i = 0; i < frames.length; i++) {
        if (consumed.has(i)) continue;
        const a = { ...frames[i] };
        const textA = norm(a.text);
        if (!textA) {
            result.push(a);
            continue;
        }

        for (let j = i + 1; j < frames.length; j++) {
            if (consumed.has(j)) continue;
            const b = frames[j];
            const textB = norm(b.text);
            if (!textB || textA !== textB) continue;

            const fontSize = a.fontSize || b.fontSize || 16;
            const dx = (b.left || 0) - (a.left || 0);
            const dy = (b.top || 0) - (a.top || 0);
            const dist = Math.hypot(dx, dy);

            if (dist >= 0.2 && dist <= Math.max(12, fontSize * 0.6)) {
                consumed.add(j);
                if (dist < 0.45) {
                    // Ultra-small offset is synthetic faux-bold
                    a.isBold = true;
                } else {
                    const aIsShadow = (dx <= 0.5 && dy <= 0.5) || (a.color && b.color && a.color !== b.color);
                    const primary = aIsShadow ? b : a;
                    const shadow = aIsShadow ? a : b;
                    const offX = (shadow.left - primary.left);
                    const offY = (shadow.top - primary.top);
                    const sColor = shadow.color || 'rgba(0,0,0,0.35)';

                    Object.assign(a, primary);
                    a.width = Math.max(primary.width || 0, shadow.width || 0);
                    a.height = Math.max(primary.height || 0, shadow.height || 0);
                    a.widthMm = Math.max(primary.widthMm || 0, shadow.widthMm || 0);
                    a.heightMm = Math.max(primary.heightMm || 0, shadow.heightMm || 0);
                    a.widthPt = Math.max(primary.widthPt || 0, shadow.widthPt || 0);
                    a.heightPt = Math.max(primary.heightPt || 0, shadow.heightPt || 0);
                    a.isBold = Boolean(primary.isBold || shadow.isBold);
                    a.isItalic = Boolean(primary.isItalic || shadow.isItalic);
                    a.shadow = {
                        offsetX: Number(offX.toFixed(1)),
                        offsetY: Number(offY.toFixed(1)),
                        blurRadius: 2,
                        color: sColor,
                        opacity: 0.65
                    };
                    a.textShadow = `${offX.toFixed(1)}px ${offY.toFixed(1)}px 2px ${sColor}`;
                }
            }
        }
        result.push(a);
    }
    return result;
}

function normalizeLinkedStoryText(rawText) {
    return String(rawText || '').replace(/[\u00a0\u200b\s]+/g, ' ').trim();
}

function findPairedColumnBackdropHeightMm(tb, shapes) {
    if (!tb || !Array.isArray(shapes)) return null;
    let bestHeight = null;
    let bestDelta = Infinity;
    for (const shp of shapes) {
        if (!shp || !Number.isFinite(shp.xMm) || !Number.isFinite(shp.yMm) || !Number.isFinite(shp.widthMm) || !Number.isFinite(shp.heightMm)) {
            continue;
        }
        const dx = Math.abs(shp.xMm - tb.xMm);
        const dy = Math.abs(shp.yMm - tb.yMm);
        const dw = Math.abs(shp.widthMm - tb.widthMm);
        if (dx <= 2.5 && dy <= 2.5 && dw <= 2.5 && shp.heightMm > 2 && shp.heightMm < tb.heightMm - 4) {
            const delta = dx + dy + dw;
            if (delta < bestDelta) {
                bestDelta = delta;
                bestHeight = shp.heightMm;
            }
        }
    }
    return bestHeight;
}

function findColumnBlockingHeightMm(tb, chainXMin, chainXMax, chainSet, textBoxes, shapes, tables, pageHeightMm, normTextLen, paraCount) {
    if (normTextLen < 250 || paraCount < 3) return null;
    const validPageH = Number.isFinite(pageHeightMm) && pageHeightMm > 20;
    const overflowsPageBottom = validPageH && (tb.yMm + tb.heightMm > pageHeightMm + 1);
    let minBottomY = validPageH ? (pageHeightMm - 8) : (tb.yMm + tb.heightMm);
    const checkBlocker = (bx, by, bw) => {
        if (!Number.isFinite(by) || by <= tb.yMm + 4) return;
        const bRight = bx + (Number.isFinite(bw) ? bw : 0);
        if (bRight <= chainXMin + 2 || bx >= chainXMax - 2) return;
        if (by - 2 < minBottomY) {
            minBottomY = by - 2;
        }
    };

    for (const other of textBoxes || []) {
        if (!other || chainSet.has(other)) continue;
        checkBlocker(other.xMm, other.yMm, other.widthMm);
    }
    for (const tbl of tables || []) {
        if (!tbl) continue;
        checkBlocker(tbl.xMm, tbl.yMm, tbl.widthMm);
    }
    for (const shp of shapes || []) {
        if (!shp || !Number.isFinite(shp.widthMm) || !Number.isFinite(shp.heightMm)) continue;
        if (shp.widthMm >= tb.widthMm * 1.4 && shp.heightMm <= 25) {
            checkBlocker(shp.xMm, shp.yMm, shp.widthMm);
        }
    }

    const candidateH = minBottomY - tb.yMm;
    if (candidateH > 4 && (overflowsPageBottom || candidateH <= tb.heightMm * 0.75)) {
        return candidateH;
    }
    return null;
}

/**
 * Detects LibreOffice (libmspub) duplicated multi-column linked text-box stories on a page,
 * deduplicates continuation boxes, clamps inflated heights, and attaches chain metadata.
 */
function deduplicateLinkedColumnTextBoxes(textBoxes, shapes, tables, pageHeightMm, pageIndex) {
    if (!Array.isArray(textBoxes) || textBoxes.length < 2) return [];

    const textBuckets = new Map();
    for (const tb of textBoxes) {
        if (!tb || !Number.isFinite(tb.xMm) || !Number.isFinite(tb.yMm) || !Number.isFinite(tb.widthMm) || !Number.isFinite(tb.heightMm)) {
            continue;
        }
        const normText = normalizeLinkedStoryText(tb.text);
        const paraCount = Array.isArray(tb.paragraphs) ? tb.paragraphs.length : 0;
        if (normText.length < 40 && paraCount < 2) continue;
        if (!textBuckets.has(normText)) textBuckets.set(normText, []);
        textBuckets.get(normText).push(tb);
    }

    const chains = [];
    const assigned = new Set();
    let chainSeq = 0;

    for (const [normText, bucket] of textBuckets.entries()) {
        if (bucket.length < 2) continue;
        const sorted = bucket.slice().sort((a, b) => (a.yMm - b.yMm) || (a.xMm - b.xMm));

        for (let i = 0; i < sorted.length; i++) {
            const seed = sorted[i];
            if (assigned.has(seed)) continue;

            const rowCandidates = [seed];
            for (let j = i + 1; j < sorted.length; j++) {
                const cand = sorted[j];
                if (assigned.has(cand)) continue;
                if (Math.abs(cand.yMm - seed.yMm) > 4) continue;
                const maxW = Math.max(seed.widthMm, cand.widthMm);
                if (Math.abs(cand.widthMm - seed.widthMm) > Math.max(3, 0.15 * maxW)) continue;
                rowCandidates.push(cand);
            }

            if (rowCandidates.length < 2) continue;
            rowCandidates.sort((a, b) => a.xMm - b.xMm);

            // Keep strictly non-overlapping horizontal columns
            const columns = [rowCandidates[0]];
            for (let k = 1; k < rowCandidates.length; k++) {
                const prev = columns[columns.length - 1];
                const cur = rowCandidates[k];
                if (cur.xMm >= prev.xMm + prev.widthMm - 1.5) {
                    columns.push(cur);
                }
            }
            if (columns.length < 2) continue;

            const chainSet = new Set(columns);
            const chainXMin = columns[0].xMm;
            const chainXMax = columns[columns.length - 1].xMm + columns[columns.length - 1].widthMm;
            const paraCount = Array.isArray(seed.paragraphs) ? seed.paragraphs.length : 0;

            const clampedHeights = columns.map((col) => {
                const backdropH = findPairedColumnBackdropHeightMm(col, shapes);
                if (backdropH !== null) return backdropH;
                return findColumnBlockingHeightMm(col, chainXMin, chainXMax, chainSet, textBoxes, shapes, tables, pageHeightMm, normText.length, paraCount);
            });

            const hasInflationEvidence = clampedHeights.some((h) => h !== null)
                || (normText.length >= 300 && paraCount >= 3);
            if (!hasInflationEvidence) continue;

            const nonNullHeights = clampedHeights.filter((h) => h !== null);
            const fallbackClampH = nonNullHeights.length > 0 ? Math.min(...nonNullHeights) : null;
            const chainGroupId = `chain_${pageIndex}_${chainSeq++}`;
            const origHeightsMm = columns.map((c) => c.heightMm);

            for (let idx = 0; idx < columns.length; idx++) {
                const box = columns[idx];
                assigned.add(box);
                const newH = clampedHeights[idx] !== null ? clampedHeights[idx] : fallbackClampH;
                if (newH !== null && newH < box.heightMm) {
                    const roundedMm = roundMetric(newH, 2);
                    box.heightMm = roundedMm;
                    box.heightPt = roundMetric(mmToPt(roundedMm), 2);
                    box.height = roundMetric(mmToPx(roundedMm), 1);
                }

                box.chainGroupId = chainGroupId;
                box.chainOrder = idx;
                box.prevTextBoxId = idx > 0 ? columns[idx - 1].id : null;
                box.nextTextBoxId = (idx + 1 < columns.length) ? columns[idx + 1].id : null;
                box.deduplicatedContinuation = idx > 0;
                if (idx > 0) {
                    box.text = '';
                    box.paragraphs = [];
                }
            }

            chains.push({
                chainGroupId,
                boxIds: columns.map((c) => c.id),
                origHeightsMm,
                clampedHeightsMm: columns.map((c) => c.heightMm)
            });
        }
    }

    return chains;
}

const IMAGE_MIME_BY_EXT = {
    '.png': { mimeType: 'image/png', supported: true },
    '.jpg': { mimeType: 'image/jpeg', supported: true },
    '.jpeg': { mimeType: 'image/jpeg', supported: true },
    '.gif': { mimeType: 'image/gif', supported: true },
    '.svg': { mimeType: 'image/svg+xml', supported: true },
    '.webp': { mimeType: 'image/webp', supported: true },
    '.bmp': { mimeType: 'image/bmp', supported: true },
    '.ico': { mimeType: 'image/x-icon', supported: true },
    '.tif': { mimeType: 'image/tiff', supported: false, reason: 'TIFF images are not natively renderable across browsers' },
    '.tiff': { mimeType: 'image/tiff', supported: false, reason: 'TIFF images are not natively renderable across browsers' },
    '.wmf': { mimeType: 'image/x-wmf', supported: false, reason: 'Windows Metafile (.wmf) is not renderable in browsers' },
    '.emf': { mimeType: 'image/x-emf', supported: false, reason: 'Enhanced Metafile (.emf) is not renderable in browsers' },
    '.svm': { mimeType: 'application/x-svm', supported: false, reason: 'StarView Metafile (.svm) is not renderable in browsers' }
};

function sniffImageSignature(buf, href) {
    let ext = path.extname(href || '').toLowerCase();
    if (buf && buf.length >= 12) {
        if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) {
            ext = '.png';
        } else if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) {
            ext = '.jpg';
        } else if (buf.slice(0, 6).toString('ascii') === 'GIF87a' || buf.slice(0, 6).toString('ascii') === 'GIF89a') {
            ext = '.gif';
        } else if (buf[0] === 0x42 && buf[1] === 0x4D) {
            ext = '.bmp';
        } else if (buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') {
            ext = '.webp';
        } else if (buf.slice(0, 6).toString('ascii') === 'VCLMTF') {
            ext = '.svm';
        } else if (buf.length >= 44 && buf.readUInt32LE(0) === 1 && buf.slice(40, 44).toString('ascii') === ' EMF') {
            ext = '.emf';
        } else if (buf.readUInt32LE(0) === 0x9AC6CDD7 || (buf[0] === 0x01 && buf[1] === 0x00 && buf[2] === 0x09 && buf[3] === 0x00)) {
            ext = '.wmf';
        } else if (/^\s*(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(buf.slice(0, 512).toString('utf8'))) {
            ext = '.svg';
        }
    }
    const info = IMAGE_MIME_BY_EXT[ext] || {
        mimeType: 'application/octet-stream',
        supported: false,
        reason: `Unsupported binary image format (${ext || 'unknown'})`
    };
    return { ext, ...info };
}

function parseImagePixelDimensions(buf, mimeType) {
    if (!buf || !buf.length) return { widthPx: null, heightPx: null };
    try {
        if (mimeType === 'image/png' && buf.length >= 24) {
            return { widthPx: buf.readUInt32BE(16), heightPx: buf.readUInt32BE(20) };
        }
        if (mimeType === 'image/gif' && buf.length >= 10) {
            return { widthPx: buf.readUInt16LE(6), heightPx: buf.readUInt16LE(8) };
        }
        if (mimeType === 'image/bmp' && buf.length >= 26) {
            return { widthPx: Math.abs(buf.readInt32LE(18)), heightPx: Math.abs(buf.readInt32LE(22)) };
        }
        if (mimeType === 'image/jpeg' && buf.length >= 4) {
            let offset = 2;
            while (offset + 9 < buf.length) {
                if (buf[offset] !== 0xFF) break;
                const marker = buf[offset + 1];
                if (marker === 0xD8 || marker === 0xD9 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) {
                    offset += 2;
                    continue;
                }
                const segLen = buf.readUInt16BE(offset + 2);
                if (segLen < 2) break;
                const isSof = (marker >= 0xC0 && marker <= 0xCF) && marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC;
                if (isSof && offset + 8 < buf.length) {
                    return {
                        heightPx: buf.readUInt16BE(offset + 5),
                        widthPx: buf.readUInt16BE(offset + 7)
                    };
                }
                offset += 2 + segLen;
            }
        }
        if (mimeType === 'image/webp' && buf.length >= 30) {
            const chunk = buf.slice(12, 16).toString('ascii');
            if (chunk === 'VP8X' && buf.length >= 30) {
                const w = 1 + buf.readUIntLE(24, 3);
                const h = 1 + buf.readUIntLE(27, 3);
                return { widthPx: w, heightPx: h };
            }
            if (chunk === 'VP8L' && buf.length >= 25) {
                const b0 = buf[21], b1 = buf[22], b2 = buf[23], b3 = buf[24];
                const w = 1 + (((b1 & 0x3F) << 8) | b0);
                const h = 1 + (((b3 & 0x0F) << 10) | (b2 << 2) | ((b1 & 0xC0) >> 6));
                return { widthPx: w, heightPx: h };
            }
            if (chunk === 'VP8 ' && buf.length >= 30 && buf[23] === 0x9D && buf[24] === 0x01 && buf[25] === 0x2A) {
                return { widthPx: buf.readUInt16LE(26) & 0x3FFF, heightPx: buf.readUInt16LE(28) & 0x3FFF };
            }
        }
        if (mimeType === 'image/svg+xml') {
            const head = buf.slice(0, 1024).toString('utf8');
            const wMatch = head.match(/\bwidth\s*=\s*["'](\d+(?:\.\d+)?)(?:px)?["']/i);
            const hMatch = head.match(/\bheight\s*=\s*["'](\d+(?:\.\d+)?)(?:px)?["']/i);
            if (wMatch && hMatch) {
                return { widthPx: Math.round(parseFloat(wMatch[1])), heightPx: Math.round(parseFloat(hMatch[1])) };
            }
            const vbMatch = head.match(/\bviewBox\s*=\s*["']\s*[-\d.]+\s+[-\d.]+\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*["']/i);
            if (vbMatch) {
                return { widthPx: Math.round(parseFloat(vbMatch[1])), heightPx: Math.round(parseFloat(vbMatch[2])) };
            }
        }
    } catch {}
    return { widthPx: null, heightPx: null };
}

function isInsideDefOrClipPath(node) {
    let cur = node ? node.parentNode : null;
    while (cur && cur.nodeType === 1) {
        const name = cur.nodeName;
        if (name === 'defs' || name === 'clipPath' || name === 'mask') return true;
        cur = cur.parentNode;
    }
    return false;
}

function hasExcludedSlideAncestor(node) {
    let cur = node ? node.parentNode : null;
    while (cur && cur.nodeType === 1) {
        if (cur.nodeName === 'g') {
            const cls = getXmlAttr(cur, 'class') || '';
            if (/\b(?:Background|Master_Slide|BackgroundObjects)\b/i.test(cls)) {
                return true;
            }
        }
        cur = cur.parentNode;
    }
    return false;
}

function isWhitePaintValue(val) {
    if (!val) return false;
    const s = String(val).trim().toLowerCase().replace(/\s+/g, '');
    return s === '#ffffff' || s === '#fff' || s === 'white' || s === 'rgb(255,255,255)';
}

/**
 * Tightly crops a LibreOffice Draw-exported SVG to the union of its graphic BoundingBox rects,
 * strips any full-page background rect/layer, and sets proportional pixel width/height + preserveAspectRatio="none".
 * Returns a UTF-8 SVG Buffer or null if valid graphic bounds cannot be determined.
 * @param {string} svgText
 * @returns {Buffer|null}
 */
function cropLibreOfficeMetafileSvg(svgText) {
    if (!svgText || !DOMParser || !XMLSerializer) return null;
    const trimmed = String(svgText).trim();
    if (!trimmed.includes('<svg')) return null;

    let svgDoc;
    try {
        svgDoc = new DOMParser().parseFromString(trimmed, 'image/svg+xml');
    } catch {
        return null;
    }
    const root = svgDoc && svgDoc.documentElement;
    if (!root || root.nodeName !== 'svg') return null;

    const vbParts = (getXmlAttr(root, 'viewBox') || '').trim().split(/[\s,]+/).map(Number);
    const pageVbW = (vbParts.length === 4 && Number.isFinite(vbParts[2]) && vbParts[2] > 0) ? vbParts[2] : 21000;
    const pageVbH = (vbParts.length === 4 && Number.isFinite(vbParts[3]) && vbParts[3] > 0) ? vbParts[3] : 29700;

    // Determine physical mm per viewBox unit from root width attribute (e.g. "210mm" / 21000 = 0.01mm/unit)
    const rawWAttr = getXmlAttr(root, 'width');
    const wMm = rawWAttr ? parseMeasureToMm(rawWAttr, 0) : 0;
    const mmPerUnit = (wMm > 0 && pageVbW > 0) ? (wMm / pageVbW) : 0.01;

    // Remove full-page Background / Master_Slide groups if present
    const gNodes = Array.from(root.getElementsByTagName('g'));
    for (const gNode of gNodes) {
        if (!gNode.parentNode) continue;
        const cls = getXmlAttr(gNode, 'class') || '';
        if (/\b(?:Background|Master_Slide|BackgroundObjects)\b/i.test(cls)) {
            gNode.parentNode.removeChild(gNode);
        }
    }

    // Scan <rect> elements for BoundingBox rects and full-page white background rects
    const allRects = Array.from(root.getElementsByTagName('rect'));
    const graphicBoxes = [];
    for (const rect of allRects) {
        if (!rect.parentNode) continue;
        if (isInsideDefOrClipPath(rect) || hasExcludedSlideAncestor(rect)) continue;

        const cls = getXmlAttr(rect, 'class') || '';
        const rx = parseFloat(getXmlAttr(rect, 'x') || '0');
        const ry = parseFloat(getXmlAttr(rect, 'y') || '0');
        const rw = parseFloat(getXmlAttr(rect, 'width') || '0');
        const rh = parseFloat(getXmlAttr(rect, 'height') || '0');
        if (![rx, ry, rw, rh].every(Number.isFinite) || rw <= 0 || rh <= 0) continue;

        const isFullPageRect = rw >= pageVbW * 0.98 && rh >= pageVbH * 0.98;
        if (/\bBoundingBox\b/i.test(cls)) {
            if (!isFullPageRect) {
                graphicBoxes.push({ x: rx, y: ry, w: rw, h: rh });
            }
            continue;
        }

        if (isFullPageRect && isWhitePaintValue(getXmlAttr(rect, 'fill'))) {
            rect.parentNode.removeChild(rect);
        }
    }

    if (graphicBoxes.length === 0) return null;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const b of graphicBoxes) {
        if (b.x < minX) minX = b.x;
        if (b.y < minY) minY = b.y;
        if (b.x + b.w > maxX) maxX = b.x + b.w;
        if (b.y + b.h > maxY) maxY = b.y + b.h;
    }

    const tightW = Math.round(maxX - minX);
    const tightH = Math.round(maxY - minY);
    if (!Number.isFinite(tightW) || !Number.isFinite(tightH) || tightW <= 0 || tightH <= 0) {
        return null;
    }

    const pxPerUnit = mmPerUnit * (96 / 25.4);
    const widthPx = Math.max(1, Math.round(tightW * pxPerUnit));
    const heightPx = Math.max(1, Math.round(tightH * pxPerUnit));

    root.setAttribute('viewBox', `${Math.round(minX)} ${Math.round(minY)} ${tightW} ${tightH}`);
    root.setAttribute('width', String(widthPx));
    root.setAttribute('height', String(heightPx));
    root.setAttribute('preserveAspectRatio', 'none');

    const serialized = new XMLSerializer().serializeToString(svgDoc);
    if (!serialized || !serialized.includes('<svg')) return null;
    return Buffer.from(serialized, 'utf8');
}

/**
 * Batch-convert unique Windows/Enhanced Metafile buffers (.wmf / .emf) to tightly cropped SVGs
 * via a single isolated headless LibreOffice invocation. Degrades gracefully per entry if conversion fails.
 * @param {Array<{ sha256: string, ext: string, buf: Buffer }>} metafileEntries
 * @returns {Map<string, Buffer>} Map of full sha256 hex -> tightly cropped UTF-8 SVG Buffer
 */
function convertMetafilesToSvgBatch(metafileEntries) {
    const convertedByHash = new Map();
    if (!Array.isArray(metafileEntries) || metafileEntries.length === 0) {
        return convertedByHash;
    }

    let tempRoot = null;
    try {
        tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pub-meta-'));
        const inDir = path.join(tempRoot, 'in');
        const outDir = path.join(tempRoot, 'out');
        const profileDir = path.join(tempRoot, 'lo-profile');
        fs.mkdirSync(inDir, { recursive: true });
        fs.mkdirSync(outDir, { recursive: true });
        fs.mkdirSync(profileDir, { recursive: true });

        const queued = [];
        const seenHashes = new Set();
        for (const item of metafileEntries) {
            if (!item || !item.sha256 || !item.buf || !item.buf.length) continue;
            if (seenHashes.has(item.sha256)) continue;
            const ext = (item.ext === '.emf' || item.ext === '.wmf') ? item.ext : null;
            if (!ext) continue;
            seenHashes.add(item.sha256);

            const safeHash = String(item.sha256).replace(/[^0-9a-f]/gi, '').slice(0, 64) || String(queued.length);
            const inPath = path.join(inDir, `${safeHash}${ext}`);
            const outPath = path.join(outDir, `${safeHash}.svg`);
            fs.writeFileSync(inPath, item.buf);
            queued.push({ sha256: item.sha256, inPath, outPath });
        }

        if (queued.length === 0) {
            return convertedByHash;
        }

        const sofficePath = resolveLibreOfficePath();
        const timeoutMs = Number(process.env.LIBREOFFICE_METAFILE_TIMEOUT_MS) || LIBREOFFICE_ODG_TIMEOUT_MS || 25000;
        const args = [
            ...FAST_HEADLESS_FLAGS,
            '--nolockcheck',
            `-env:UserInstallation=${toFileUri(profileDir)}`,
            '--convert-to', 'svg',
            '--outdir', outDir,
            ...queued.map((q) => q.inPath)
        ];

        try {
            execFileSync(sofficePath, args, {
                timeout: timeoutMs,
                windowsHide: true,
                env: buildLibreOfficeEnv(),
                stdio: ['ignore', 'pipe', 'pipe'],
                maxBuffer: 1024 * 1024
            });
        } catch (err) {
            const msg = err && err.message ? err.message : String(err);
            console.warn(`[ODG Metafile Batch] LibreOffice .wmf/.emf -> .svg batch warning: ${msg}`);
        }

        for (const q of queued) {
            try {
                if (!fs.existsSync(q.outPath)) continue;
                const rawSvg = fs.readFileSync(q.outPath, 'utf8');
                const croppedBuf = cropLibreOfficeMetafileSvg(rawSvg);
                if (croppedBuf && croppedBuf.length > 0) {
                    convertedByHash.set(q.sha256, croppedBuf);
                }
            } catch {}
        }
    } catch (outerErr) {
        const msg = outerErr && outerErr.message ? outerErr.message : String(outerErr);
        console.warn(`[ODG Metafile Batch] Failed to prepare metafile batch: ${msg}`);
    } finally {
        if (tempRoot) {
            try {
                fs.rmSync(tempRoot, { recursive: true, force: true });
            } catch {}
        }
    }

    return convertedByHash;
}

function getXmlAttr(node, name) {
    if (!node || typeof node.getAttribute !== 'function') return null;
    const val = node.getAttribute(name);
    return val !== '' && val !== undefined ? val : null;
}

function getDirectChildren(node, tagName = null) {
    const out = [];
    if (!node || !node.childNodes) return out;
    for (let i = 0; i < node.childNodes.length; i++) {
        const ch = node.childNodes[i];
        if (ch.nodeType === 1 && (!tagName || ch.nodeName === tagName)) {
            out.push(ch);
        }
    }
    return out;
}

function getFirstDirectChild(node, tagName) {
    if (!node || !node.childNodes) return null;
    for (let i = 0; i < node.childNodes.length; i++) {
        const ch = node.childNodes[i];
        if (ch.nodeType === 1 && ch.nodeName === tagName) return ch;
    }
    return null;
}

function parseSvgPoints(pointsStr) {
    if (!pointsStr) return [];
    const tokens = String(pointsStr).trim().split(/\s+/);
    const pts = [];
    for (const tok of tokens) {
        const parts = tok.split(',');
        if (parts.length >= 2) {
            const x = parseFloat(parts[0]);
            const y = parseFloat(parts[1]);
            if (Number.isFinite(x) && Number.isFinite(y)) {
                pts.push([x, y]);
            }
        }
    }
    return pts;
}

function parseViewBox(vbStr) {
    if (!vbStr) return null;
    const nums = String(vbStr).trim().split(/[\s,]+/).map(Number);
    if (nums.length === 4 && nums.every(Number.isFinite)) {
        return { minX: nums[0], minY: nums[1], width: nums[2], height: nums[3] };
    }
    return null;
}

function parseViewBoxArray(vbStr) {
    const vb = parseViewBox(vbStr);
    return vb ? [vb.minX, vb.minY, vb.width, vb.height] : null;
}

function combineDrawTransforms(parentTransform, ownTransform) {
    if (!parentTransform && !ownTransform) return null;
    return {
        raw: ownTransform ? ownTransform.raw : parentTransform.raw,
        rotationDeg: roundMetric((parentTransform ? parentTransform.rotationDeg : 0) + (ownTransform ? ownTransform.rotationDeg : 0), 2),
        translateXMm: roundMetric((parentTransform ? parentTransform.translateXMm : 0) + (ownTransform ? ownTransform.translateXMm : 0), 2),
        translateYMm: roundMetric((parentTransform ? parentTransform.translateYMm : 0) + (ownTransform ? ownTransform.translateYMm : 0), 2)
    };
}

function resolveVectorPaint(graphic) {
    const g = graphic || {};
    let fill = 'none';
    let fillGradient = null;
    if (g.fill === 'solid' && g.fillColor) {
        fill = g.fillColor;
    } else if (g.fill === 'gradient' && g.fillGradient) {
        fill = g.fillGradient.startColor || 'none';
        fillGradient = g.fillGradient;
    }
    const rawStrokeWidthPx = (g.stroke && g.stroke !== 'none') ? roundMetric(mmToPx(g.strokeWidthMm || 0), 2) : 0;
    const stroke = (g.stroke && g.stroke !== 'none' && rawStrokeWidthPx > 0) ? (g.strokeColor || '#000000') : 'none';
    const strokeWidth = stroke !== 'none' ? rawStrokeWidthPx : 0;
    const opacity = g.opacity !== undefined ? g.opacity : 1;
    const isInvisible = (!fill || fill === 'none') && (!fillGradient) && (!stroke || stroke === 'none' || strokeWidth <= 0);
    return { fill, fillGradient, stroke, strokeWidth, opacity, isInvisible };
}

function applyOdfColorShade(hexColor, mode) {
    if (!hexColor || hexColor === 'none') return hexColor;
    const raw = String(hexColor).trim();
    const m6 = raw.match(/^#([0-9a-fA-F]{6})$/);
    const m3 = raw.match(/^#([0-9a-fA-F]{3})$/);
    let r, g, b;
    if (m6) {
        r = parseInt(m6[1].slice(0, 2), 16);
        g = parseInt(m6[1].slice(2, 4), 16);
        b = parseInt(m6[1].slice(4, 6), 16);
    } else if (m3) {
        r = parseInt(m3[1][0] + m3[1][0], 16);
        g = parseInt(m3[1][1] + m3[1][1], 16);
        b = parseInt(m3[1][2] + m3[1][2], 16);
    } else {
        return hexColor;
    }

    const shadeChannel = (c) => {
        if (mode === 'H') return c + (255 - c) * 0.4;
        if (mode === 'I') return c + (255 - c) * 0.2;
        if (mode === 'J') return c * 0.6;
        if (mode === 'K') return c * 0.8;
        return c;
    };
    const toHex = (c) => Math.max(0, Math.min(255, Math.round(shadeChannel(c)))).toString(16).padStart(2, '0').toUpperCase();
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Safe recursive-descent arithmetic evaluator for ODF <draw:equation draw:formula="..."/>.
 * Returns a finite number, { pending: true } if referencing an unresolved ?equation, or null on invalid syntax/math.
 */
function evaluateOdfFormula(formulaStr, env) {
    if (formulaStr === undefined || formulaStr === null) return null;
    const src = String(formulaStr).trim();
    if (!src) return null;

    const tokens = [];
    const tokenRe = /\s+|([+\-*/(),])|(\$\d+)|(\?[A-Za-z_][A-Za-z0-9_]*)|((?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)|([A-Za-z_][A-Za-z0-9_]*)/g;
    let lastIndex = 0;
    let m;
    while ((m = tokenRe.exec(src)) !== null) {
        if (m.index !== lastIndex) return null;
        lastIndex = tokenRe.lastIndex;
        if (m[1]) tokens.push({ type: m[1] });
        else if (m[2]) tokens.push({ type: 'MOD', index: parseInt(m[2].slice(1), 10) });
        else if (m[3]) tokens.push({ type: 'EQ', name: m[3].slice(1) });
        else if (m[4]) tokens.push({ type: 'NUM', value: parseFloat(m[4]) });
        else if (m[5]) tokens.push({ type: 'ID', name: m[5] });
    }
    if (lastIndex !== src.length || tokens.length === 0) return null;

    let pos = 0;
    let sawPending = false;
    const peek = () => tokens[pos] || null;
    const consume = () => tokens[pos++];

    function parseExpr() {
        return parseAdd();
    }

    function parseAdd() {
        let left = parseMul();
        if (left === null) return null;
        while (peek() && (peek().type === '+' || peek().type === '-')) {
            const op = consume().type;
            const right = parseMul();
            if (right === null) return null;
            left = op === '+' ? (left + right) : (left - right);
        }
        return left;
    }

    function parseMul() {
        let left = parseUnary();
        if (left === null) return null;
        while (peek() && (peek().type === '*' || peek().type === '/')) {
            const op = consume().type;
            const right = parseUnary();
            if (right === null) return null;
            if (op === '/') {
                if (right === 0) return NaN;
                left = left / right;
            } else {
                left = left * right;
            }
        }
        return left;
    }

    function parseUnary() {
        if (peek() && (peek().type === '+' || peek().type === '-')) {
            const op = consume().type;
            const val = parseUnary();
            if (val === null) return null;
            return op === '-' ? -val : val;
        }
        return parsePrimary();
    }

    function parsePrimary() {
        const tok = peek();
        if (!tok) return null;

        if (tok.type === 'NUM') {
            consume();
            return tok.value;
        }
        if (tok.type === 'MOD') {
            consume();
            const val = env.modifiers && Number.isFinite(env.modifiers[tok.index]) ? env.modifiers[tok.index] : 0;
            return val;
        }
        if (tok.type === 'EQ') {
            consume();
            if (env.equations && Object.prototype.hasOwnProperty.call(env.equations, tok.name)) {
                return env.equations[tok.name];
            }
            sawPending = true;
            return NaN;
        }
        if (tok.type === '(') {
            consume();
            const inner = parseExpr();
            if (inner === null || !peek() || peek().type !== ')') return null;
            consume();
            return inner;
        }
        if (tok.type === 'ID') {
            consume();
            const lower = tok.name.toLowerCase();
            if (peek() && peek().type === '(') {
                consume();
                const args = [];
                if (peek() && peek().type !== ')') {
                    while (true) {
                        const arg = parseExpr();
                        if (arg === null) return null;
                        args.push(arg);
                        if (peek() && peek().type === ',') {
                            consume();
                            continue;
                        }
                        break;
                    }
                }
                if (!peek() || peek().type !== ')') return null;
                consume();

                if (lower === 'abs' && args.length === 1) return Math.abs(args[0]);
                if (lower === 'sqrt' && args.length === 1) return args[0] < 0 ? NaN : Math.sqrt(args[0]);
                if (lower === 'sin' && args.length === 1) return Math.sin(args[0]);
                if (lower === 'cos' && args.length === 1) return Math.cos(args[0]);
                if (lower === 'tan' && args.length === 1) return Math.tan(args[0]);
                if (lower === 'atan2' && args.length === 2) return Math.atan2(args[0], args[1]);
                if (lower === 'min' && args.length === 2) return Math.min(args[0], args[1]);
                if (lower === 'max' && args.length === 2) return Math.max(args[0], args[1]);
                if (lower === 'if' && args.length === 3) return args[0] > 0 ? args[1] : args[2];
                return null;
            }
            if (env.constants && Object.prototype.hasOwnProperty.call(env.constants, lower)) {
                return env.constants[lower];
            }
            return null;
        }
        return null;
    }

    const result = parseExpr();
    if (pos !== tokens.length || result === null) return null;
    if (sawPending) return { pending: true };
    if (!Number.isFinite(result)) return null;
    return result;
}

function synthesizePresetEnhancedPath(drawType, modifiers) {
    const t = (drawType || '').trim().toLowerCase();
    const mods = Array.isArray(modifiers) ? modifiers : [];
    const clampMod = (idx, def, min, max) => {
        const raw = Number.isFinite(mods[idx]) ? mods[idx] : def;
        return Math.max(min, Math.min(max, raw));
    };

    if (t === 'round-rectangle') {
        const r = clampMod(0, 3600, 0, 10800);
        return `M ${r} 0 L ${21600 - r} 0 X 21600 ${r} L 21600 ${21600 - r} Y ${21600 - r} 21600 L ${r} 21600 X 0 ${21600 - r} L 0 ${r} Y ${r} 0 Z N`;
    }
    if (t === 'ellipse') {
        return 'U 10800 10800 10800 10800 0 360 Z N';
    }
    if (t === 'diamond') {
        return 'M 10800 0 L 21600 10800 L 10800 21600 L 0 10800 Z N';
    }
    if (t === 'isosceles-triangle') {
        const ax = clampMod(0, 10800, 0, 21600);
        return `M ${ax} 0 L 21600 21600 L 0 21600 Z N`;
    }
    if (t === 'right-triangle') {
        return 'M 0 0 L 21600 21600 L 0 21600 Z N';
    }
    if (t === 'chevron') {
        const d = clampMod(0, 5400, 0, 21600);
        return `M 0 0 L ${21600 - d} 0 L 21600 10800 L ${21600 - d} 21600 L 0 21600 L ${d} 10800 Z N`;
    }
    if (t === 'pentagon') {
        const d = clampMod(0, 5400, 0, 21600);
        return `M 0 0 L ${21600 - d} 0 L 21600 10800 L ${21600 - d} 21600 L 0 21600 Z N`;
    }
    if (t === 'right-arrow') {
        const hx = clampMod(0, 16200, 0, 21600);
        const sy = clampMod(1, 5400, 0, 10800);
        return `M 0 ${sy} L ${hx} ${sy} L ${hx} 0 L 21600 10800 L ${hx} 21600 L ${hx} ${21600 - sy} L 0 ${21600 - sy} Z N`;
    }
    if (t === 'left-arrow') {
        const hx = clampMod(0, 5400, 0, 21600);
        const sy = clampMod(1, 5400, 0, 10800);
        return `M 0 10800 L ${hx} 0 L ${hx} ${sy} L 21600 ${sy} L 21600 ${21600 - sy} L ${hx} ${21600 - sy} L ${hx} 21600 Z N`;
    }
    if (t === 'up-arrow') {
        const hy = clampMod(0, 5400, 0, 21600);
        const sx = clampMod(1, 5400, 0, 10800);
        return `M 10800 0 L 21600 ${hy} L ${21600 - sx} ${hy} L ${21600 - sx} 21600 L ${sx} 21600 L ${sx} ${hy} L 0 ${hy} Z N`;
    }
    if (t === 'down-arrow') {
        const hy = clampMod(0, 16200, 0, 21600);
        const sx = clampMod(1, 5400, 0, 10800);
        return `M ${sx} 0 L ${21600 - sx} 0 L ${21600 - sx} ${hy} L 21600 ${hy} L 10800 21600 L 0 ${hy} L ${sx} ${hy} Z N`;
    }
    return null;
}

/**
 * Decodes ODF <draw:custom-shape> / <draw:enhanced-geometry> into SVG subpaths and viewBox.
 * Returns null if unsupported commands, invalid math/equations, or empty geometry occur.
 */
function decodeEnhancedGeometry(node, geom, paint) {
    const enhGeom = getFirstDirectChild(node, 'draw:enhanced-geometry');
    if (!enhGeom) return null;

    const viewBox = parseViewBoxArray(getXmlAttr(enhGeom, 'svg:viewBox')) || [0, 0, 21600, 21600];
    const [vbX, vbY, vbW, vbH] = viewBox;
    if (!Number.isFinite(vbW) || !Number.isFinite(vbH) || vbW <= 0 || vbH <= 0) return null;

    const drawType = (getXmlAttr(enhGeom, 'draw:type') || '').trim().toLowerCase();
    const modAttr = getXmlAttr(enhGeom, 'draw:modifiers');
    const modifiers = modAttr
        ? modAttr.trim().split(/\s+/).map((tok) => parseFloat(tok)).filter((n) => Number.isFinite(n))
        : [];
    const flipX = getXmlAttr(enhGeom, 'draw:mirror-horizontal') === 'true';
    const flipY = getXmlAttr(enhGeom, 'draw:mirror-vertical') === 'true';
    const xStretchAttr = parseFloat(getXmlAttr(enhGeom, 'draw:path-stretchpoint-x'));
    const yStretchAttr = parseFloat(getXmlAttr(enhGeom, 'draw:path-stretchpoint-y'));

    const env = {
        modifiers,
        equations: {},
        constants: {
            left: vbX,
            top: vbY,
            right: vbX + vbW,
            bottom: vbY + vbH,
            width: vbW,
            height: vbH,
            xstretch: Number.isFinite(xStretchAttr) ? xStretchAttr : 0,
            ystretch: Number.isFinite(yStretchAttr) ? yStretchAttr : 0,
            hasstroke: paint && paint.stroke !== 'none' ? 1 : 0,
            hasfill: paint && paint.fill !== 'none' ? 1 : 0,
            logwidth: roundMetric((geom && geom.widthMm ? geom.widthMm : 0) * 100, 2),
            logheight: roundMetric((geom && geom.heightMm ? geom.heightMm : 0) * 100, 2),
            pi: Math.PI
        }
    };

    const eqNodes = getDirectChildren(enhGeom, 'draw:equation');
    const pendingEqs = [];
    for (const eqNode of eqNodes) {
        const name = getXmlAttr(eqNode, 'draw:name');
        const formula = getXmlAttr(eqNode, 'draw:formula');
        if (name && formula) pendingEqs.push({ name: name.trim(), formula });
    }
    const maxPasses = Math.min(pendingEqs.length + 2, 32);
    for (let pass = 0; pass < maxPasses && pendingEqs.length > 0; pass++) {
        let progressed = false;
        for (let i = pendingEqs.length - 1; i >= 0; i--) {
            const val = evaluateOdfFormula(pendingEqs[i].formula, env);
            if (typeof val === 'number' && Number.isFinite(val)) {
                env.equations[pendingEqs[i].name] = val;
                pendingEqs.splice(i, 1);
                progressed = true;
            } else if (val === null) {
                env.equations[pendingEqs[i].name] = NaN;
                pendingEqs.splice(i, 1);
            }
        }
        if (!progressed) break;
    }

    const rawPathAttr = getXmlAttr(enhGeom, 'draw:enhanced-path');
    const pathStr = (rawPathAttr && rawPathAttr.trim()) ? rawPathAttr : synthesizePresetEnhancedPath(drawType, modifiers);
    if (!pathStr || !pathStr.trim()) return null;

    const tokens = [];
    const pathTokenRe = /\s+|,|([A-Za-z])|(\$\d+)|(\?[A-Za-z_][A-Za-z0-9_]*)|([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/g;
    let lastIdx = 0;
    let pm;
    while ((pm = pathTokenRe.exec(pathStr)) !== null) {
        if (pm.index !== lastIdx) return null;
        lastIdx = pathTokenRe.lastIndex;
        if (pm[1]) tokens.push({ type: 'CMD', cmd: pm[1] });
        else if (pm[2]) tokens.push({ type: 'ARG', raw: pm[2], kind: 'MOD', index: parseInt(pm[2].slice(1), 10) });
        else if (pm[3]) tokens.push({ type: 'ARG', raw: pm[3], kind: 'EQ', name: pm[3].slice(1) });
        else if (pm[4]) tokens.push({ type: 'ARG', raw: pm[4], kind: 'NUM', value: parseFloat(pm[4]) });
    }
    if (lastIdx !== pathStr.length || tokens.length === 0) return null;

    function resolveArg(tok) {
        if (!tok || tok.type !== 'ARG') return null;
        let v;
        if (tok.kind === 'NUM') v = tok.value;
        else if (tok.kind === 'MOD') v = Number.isFinite(env.modifiers[tok.index]) ? env.modifiers[tok.index] : null;
        else if (tok.kind === 'EQ') v = env.equations[tok.name];
        return (typeof v === 'number' && Number.isFinite(v)) ? v : null;
    }

    const fmt = (n) => {
        if (!Number.isFinite(n)) return null;
        return String(roundMetric(n, 2));
    };

    const rawSubpaths = [];
    let sp = { dParts: [], noFill: false, noStroke: false, shadeMode: null, hasPoint: false, curX: 0, curY: 0, startX: 0, startY: 0 };

    function flushSubpath() {
        if (sp.dParts.length > 0) {
            rawSubpaths.push({
                dParts: sp.dParts,
                noFill: sp.noFill,
                noStroke: sp.noStroke,
                shadeMode: sp.shadeMode
            });
        }
        sp = { dParts: [], noFill: false, noStroke: false, shadeMode: null, hasPoint: false, curX: 0, curY: 0, startX: 0, startY: 0 };
    }

    function readArgs(idxRef, count) {
        const vals = [];
        for (let i = 0; i < count; i++) {
            const v = resolveArg(tokens[idxRef.i++]);
            if (v === null) return null;
            vals.push(v);
        }
        return vals;
    }

    function emitArcPair(cx, cy, rx, ry, sRad, eRad, sweepFlag) {
        const mRad = sRad + (sweepFlag ? Math.PI : -Math.PI);
        const mx = cx + rx * Math.cos(mRad);
        const my = cy + ry * Math.sin(mRad);
        const ex = cx + rx * Math.cos(eRad);
        const ey = cy + ry * Math.sin(eRad);
        const fRx = fmt(rx), fRy = fmt(ry), fMx = fmt(mx), fMy = fmt(my), fEx = fmt(ex), fEy = fmt(ey);
        if (!fRx || !fRy || !fMx || !fMy || !fEx || !fEy) return false;
        sp.dParts.push(`A ${fRx} ${fRy} 0 0 ${sweepFlag} ${fMx} ${fMy}`);
        sp.dParts.push(`A ${fRx} ${fRy} 0 0 ${sweepFlag} ${fEx} ${fEy}`);
        return true;
    }

    const idxRef = { i: 0 };
    const ZERO_ARG_CMDS = new Set(['Z', 'N', 'F', 'S', 'H', 'I', 'J', 'K']);
    const ARG_COUNTS = {
        M: 2, L: 2, C: 6, Q: 4, X: 2, Y: 2,
        A: 8, B: 8, W: 8, V: 8,
        T: 6, U: 6, G: 4
    };

    while (idxRef.i < tokens.length) {
        const curTok = tokens[idxRef.i];
        if (curTok.type !== 'CMD') return null;
        const cmd = curTok.cmd;
        idxRef.i++;

        if (ZERO_ARG_CMDS.has(cmd)) {
            if (cmd === 'Z') {
                if (sp.hasPoint) {
                    sp.dParts.push('Z');
                    sp.curX = sp.startX;
                    sp.curY = sp.startY;
                }
            } else if (cmd === 'N') {
                flushSubpath();
            } else if (cmd === 'F') {
                sp.noFill = true;
            } else if (cmd === 'S') {
                sp.noStroke = true;
            } else {
                sp.shadeMode = cmd;
            }
            continue;
        }

        const tupleLen = ARG_COUNTS[cmd];
        if (!tupleLen) return null;
        if (idxRef.i >= tokens.length || tokens[idxRef.i].type !== 'ARG') return null;

        let tupleIdx = 0;
        while (idxRef.i < tokens.length && tokens[idxRef.i].type === 'ARG') {
            const args = readArgs(idxRef, tupleLen);
            if (!args) return null;

            if (cmd === 'M') {
                const [x, y] = args;
                const fx = fmt(x), fy = fmt(y);
                if (!fx || !fy) return null;
                if (tupleIdx === 0) {
                    sp.dParts.push(`M ${fx} ${fy}`);
                    sp.startX = x;
                    sp.startY = y;
                    sp.hasPoint = true;
                } else {
                    sp.dParts.push(`L ${fx} ${fy}`);
                }
                sp.curX = x;
                sp.curY = y;
            } else if (cmd === 'L') {
                const [x, y] = args;
                const fx = fmt(x), fy = fmt(y);
                if (!fx || !fy) return null;
                if (!sp.hasPoint) {
                    sp.dParts.push(`M ${fx} ${fy}`);
                    sp.startX = x;
                    sp.startY = y;
                    sp.hasPoint = true;
                } else {
                    sp.dParts.push(`L ${fx} ${fy}`);
                }
                sp.curX = x;
                sp.curY = y;
            } else if (cmd === 'C') {
                if (!sp.hasPoint) return null;
                const [x1, y1, x2, y2, x, y] = args;
                const p = [fmt(x1), fmt(y1), fmt(x2), fmt(y2), fmt(x), fmt(y)];
                if (p.some((v) => !v)) return null;
                sp.dParts.push(`C ${p.join(' ')}`);
                sp.curX = x;
                sp.curY = y;
            } else if (cmd === 'Q') {
                if (!sp.hasPoint) return null;
                const [x1, y1, x, y] = args;
                const p = [fmt(x1), fmt(y1), fmt(x), fmt(y)];
                if (p.some((v) => !v)) return null;
                sp.dParts.push(`Q ${p.join(' ')}`);
                sp.curX = x;
                sp.curY = y;
            } else if (cmd === 'X' || cmd === 'Y') {
                if (!sp.hasPoint) return null;
                const [x, y] = args;
                const rx = Math.abs(x - sp.curX);
                const ry = Math.abs(y - sp.curY);
                const fx = fmt(x), fy = fmt(y);
                if (!fx || !fy) return null;
                if (rx === 0 || ry === 0) {
                    sp.dParts.push(`L ${fx} ${fy}`);
                } else {
                    const sameSign = (x > sp.curX) === (y > sp.curY);
                    const sweep = cmd === 'X' ? (sameSign ? 1 : 0) : (sameSign ? 0 : 1);
                    sp.dParts.push(`A ${fmt(rx)} ${fmt(ry)} 0 0 ${sweep} ${fx} ${fy}`);
                }
                sp.curX = x;
                sp.curY = y;
            } else if (cmd === 'A' || cmd === 'B' || cmd === 'W' || cmd === 'V') {
                const [x1, y1, x2, y2, x3, y3, x4, y4] = args;
                const cx = (x1 + x2) / 2;
                const cy = (y1 + y2) / 2;
                const rx = Math.abs(x2 - x1) / 2;
                const ry = Math.abs(y2 - y1) / 2;
                if (rx <= 0 || ry <= 0) return null;

                const tStart = Math.atan2((y3 - cy) / ry, (x3 - cx) / rx);
                const tEnd = Math.atan2((y4 - cy) / ry, (x4 - cx) / rx);
                const sx = cx + rx * Math.cos(tStart);
                const sy = cy + ry * Math.sin(tStart);
                const ex = cx + rx * Math.cos(tEnd);
                const ey = cy + ry * Math.sin(tEnd);
                const fSx = fmt(sx), fSy = fmt(sy), fEx = fmt(ex), fEy = fmt(ey), fRx = fmt(rx), fRy = fmt(ry);
                if (!fSx || !fSy || !fEx || !fEy || !fRx || !fRy) return null;

                if (cmd === 'B' || cmd === 'V' || !sp.hasPoint) {
                    sp.dParts.push(`M ${fSx} ${fSy}`);
                    if (!sp.hasPoint) {
                        sp.startX = sx;
                        sp.startY = sy;
                    }
                } else {
                    sp.dParts.push(`L ${fSx} ${fSy}`);
                }

                const isCW = cmd === 'W' || cmd === 'V';
                const sweep = isCW ? 1 : 0;
                const twoPi = 2 * Math.PI;
                const delta = isCW
                    ? (((tEnd - tStart) % twoPi) + twoPi) % twoPi
                    : (((tStart - tEnd) % twoPi) + twoPi) % twoPi;

                if (delta < 1e-4 || Math.abs(delta - twoPi) < 1e-4) {
                    if (!emitArcPair(cx, cy, rx, ry, tStart, tEnd, sweep)) return null;
                } else {
                    const largeArc = delta > Math.PI ? 1 : 0;
                    sp.dParts.push(`A ${fRx} ${fRy} 0 ${largeArc} ${sweep} ${fEx} ${fEy}`);
                }
                sp.curX = ex;
                sp.curY = ey;
                sp.hasPoint = true;
            } else if (cmd === 'T' || cmd === 'U') {
                const [cx, cy, rxArg, ryArg, startDeg, endDeg] = args;
                const rx = Math.abs(rxArg);
                const ry = Math.abs(ryArg);
                if (rx <= 0 || ry <= 0) return null;

                const sRad = (startDeg * Math.PI) / 180;
                const eRad = (endDeg * Math.PI) / 180;
                const sx = cx + rx * Math.cos(sRad);
                const sy = cy + ry * Math.sin(sRad);
                const ex = cx + rx * Math.cos(eRad);
                const ey = cy + ry * Math.sin(eRad);
                const fSx = fmt(sx), fSy = fmt(sy), fEx = fmt(ex), fEy = fmt(ey), fRx = fmt(rx), fRy = fmt(ry);
                if (!fSx || !fSy || !fEx || !fEy || !fRx || !fRy) return null;

                if (cmd === 'U' || !sp.hasPoint) {
                    sp.dParts.push(`M ${fSx} ${fSy}`);
                    if (!sp.hasPoint) {
                        sp.startX = sx;
                        sp.startY = sy;
                    }
                } else {
                    sp.dParts.push(`L ${fSx} ${fSy}`);
                }

                const diffDeg = endDeg - startDeg;
                const sweep = diffDeg >= 0 ? 1 : 0;
                if (Math.abs(diffDeg) >= 359.999) {
                    if (!emitArcPair(cx, cy, rx, ry, sRad, eRad, sweep)) return null;
                } else if (Math.abs(diffDeg) > 1e-4) {
                    const largeArc = Math.abs(diffDeg) > 180 ? 1 : 0;
                    sp.dParts.push(`A ${fRx} ${fRy} 0 ${largeArc} ${sweep} ${fEx} ${fEy}`);
                }
                sp.curX = ex;
                sp.curY = ey;
                sp.hasPoint = true;
            } else if (cmd === 'G') {
                if (!sp.hasPoint) return null;
                const [rxArg, ryArg, startDeg, swingDeg] = args;
                const rx = Math.abs(rxArg);
                const ry = Math.abs(ryArg);
                if (rx <= 0 || ry <= 0) return null;

                const sRad = (startDeg * Math.PI) / 180;
                const eRad = ((startDeg + swingDeg) * Math.PI) / 180;
                const cx = sp.curX - rx * Math.cos(sRad);
                const cy = sp.curY - ry * Math.sin(sRad);
                const ex = cx + rx * Math.cos(eRad);
                const ey = cy + ry * Math.sin(eRad);
                const fEx = fmt(ex), fEy = fmt(ey), fRx = fmt(rx), fRy = fmt(ry);
                if (!fEx || !fEy || !fRx || !fRy) return null;

                const sweep = swingDeg >= 0 ? 1 : 0;
                if (Math.abs(swingDeg) >= 359.999) {
                    if (!emitArcPair(cx, cy, rx, ry, sRad, eRad, sweep)) return null;
                } else if (Math.abs(swingDeg) > 1e-4) {
                    const largeArc = Math.abs(swingDeg) > 180 ? 1 : 0;
                    sp.dParts.push(`A ${fRx} ${fRy} 0 ${largeArc} ${sweep} ${fEx} ${fEy}`);
                }
                sp.curX = ex;
                sp.curY = ey;
            }
            tupleIdx++;
        }
    }
    flushSubpath();

    const baseFill = paint && paint.fill ? paint.fill : 'none';
    const baseStroke = paint && paint.stroke ? paint.stroke : 'none';
    const baseStrokeWidth = baseStroke !== 'none' && paint ? (paint.strokeWidth || 0) : 0;
    const baseOpacity = paint && paint.opacity !== undefined ? paint.opacity : 1;

    const subpaths = [];
    for (const item of rawSubpaths) {
        const spFill = item.noFill
            ? 'none'
            : (item.shadeMode && baseFill !== 'none' ? applyOdfColorShade(baseFill, item.shadeMode) : baseFill);
        const spStroke = item.noStroke ? 'none' : baseStroke;
        const spStrokeWidth = spStroke !== 'none' ? baseStrokeWidth : 0;
        if ((!spFill || spFill === 'none') && (!spStroke || spStroke === 'none' || spStrokeWidth <= 0)) {
            continue;
        }
        subpaths.push({
            d: item.dParts.join(' '),
            fill: spFill,
            stroke: spStroke,
            strokeWidth: spStrokeWidth,
            opacity: baseOpacity
        });
    }

    if (subpaths.length === 0) return null;
    return { viewBox, flipX, flipY, subpaths };
}

function isAxisAlignedRectPolygon(points, viewBox) {
    if (!Array.isArray(points) || points.length !== 4) return false;
    const xs = Array.from(new Set(points.map((p) => p[0])));
    const ys = Array.from(new Set(points.map((p) => p[1])));
    if (xs.length !== 2 || ys.length !== 2) return false;
    if (!viewBox) return true;
    const minX = Math.min(...xs), maxX = Math.max(...xs);
    const minY = Math.min(...ys), maxY = Math.max(...ys);
    return (
        Math.abs(minX - viewBox.minX) <= 2 &&
        Math.abs(minY - viewBox.minY) <= 2 &&
        Math.abs((maxX - minX) - viewBox.width) <= 2 &&
        Math.abs((maxY - minY) - viewBox.height) <= 2
    );
}

/**
 * Analyze SVG path `d` to detect LibreOffice-collapsed zero-area vector paths
 * (such as 2-point chords emitted when libmspub drops curved segments).
 */
function analyzeSvgPathDegeneracy(d) {
    if (typeof d !== 'string' || !d.trim()) {
        return { isZeroArea: true, hasCurves: false, maxDistinctVertices: 0, totalEnclosedArea: 0 };
    }
    const tokenRe = /[MmLlHhVvCcSsQqTtAaZz]|-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g;
    const tokens = [];
    let m;
    while ((m = tokenRe.exec(d)) !== null && tokens.length < 20000) {
        tokens.push(m[0]);
    }
    if (tokens.length === 0) {
        return { isZeroArea: true, hasCurves: false, maxDistinctVertices: 0, totalEnclosedArea: 0 };
    }

    const subpaths = [];
    let cur = [];
    let hasCurves = false;
    let cx = 0;
    let cy = 0;
    let sx = 0;
    let sy = 0;
    let cmd = '';
    let i = 0;

    const pushVertex = (px, py) => {
        if (!Number.isFinite(px) || !Number.isFinite(py)) return;
        const last = cur.length > 0 ? cur[cur.length - 1] : null;
        if (!last || Math.abs(last[0] - px) > 1e-4 || Math.abs(last[1] - py) > 1e-4) {
            cur.push([px, py]);
        }
    };
    const flushSubpath = () => {
        if (cur.length > 0) subpaths.push(cur);
        cur = [];
    };
    const readNums = (count) => {
        if (i + count > tokens.length) return null;
        const out = [];
        for (let k = 0; k < count; k++) {
            const v = parseFloat(tokens[i + k]);
            if (!Number.isFinite(v)) return null;
            out.push(v);
        }
        i += count;
        return out;
    };

    const MAX_STEPS = 20000;
    let steps = 0;
    while (i < tokens.length && steps < MAX_STEPS) {
        steps++;
        const tok = tokens[i];
        if (/^[MmLlHhVvCcSsQqTtAaZz]$/.test(tok)) {
            cmd = tok;
            i++;
            if (cmd === 'Z' || cmd === 'z') {
                cx = sx;
                cy = sy;
                flushSubpath();
                continue;
            }
            continue;
        }
        if (!cmd) {
            i++;
            continue;
        }

        const isRel = cmd === cmd.toLowerCase();
        const up = cmd.toUpperCase();

        if (up === 'M') {
            const nums = readNums(2);
            if (!nums) break;
            flushSubpath();
            cx = isRel ? cx + nums[0] : nums[0];
            cy = isRel ? cy + nums[1] : nums[1];
            sx = cx;
            sy = cy;
            pushVertex(cx, cy);
            cmd = isRel ? 'l' : 'L'; // Implicit subsequent pairs are LineTo
        } else if (up === 'L') {
            const nums = readNums(2);
            if (!nums) break;
            cx = isRel ? cx + nums[0] : nums[0];
            cy = isRel ? cy + nums[1] : nums[1];
            pushVertex(cx, cy);
        } else if (up === 'H') {
            const nums = readNums(1);
            if (!nums) break;
            cx = isRel ? cx + nums[0] : nums[0];
            pushVertex(cx, cy);
        } else if (up === 'V') {
            const nums = readNums(1);
            if (!nums) break;
            cy = isRel ? cy + nums[0] : nums[0];
            pushVertex(cx, cy);
        } else if (up === 'C') {
            const nums = readNums(6);
            if (!nums) break;
            const x1 = isRel ? cx + nums[0] : nums[0];
            const y1 = isRel ? cy + nums[1] : nums[1];
            const x2 = isRel ? cx + nums[2] : nums[2];
            const y2 = isRel ? cy + nums[3] : nums[3];
            const x3 = isRel ? cx + nums[4] : nums[4];
            const y3 = isRel ? cy + nums[5] : nums[5];
            if (Math.hypot(x3 - cx, y3 - cy) > 1e-4 || Math.hypot(x1 - cx, y1 - cy) > 1e-4 || Math.hypot(x2 - x3, y2 - y3) > 1e-4) {
                hasCurves = true;
            }
            cx = x3;
            cy = y3;
            pushVertex(cx, cy);
        } else if (up === 'S' || up === 'Q') {
            const nums = readNums(4);
            if (!nums) break;
            const x1 = isRel ? cx + nums[0] : nums[0];
            const y1 = isRel ? cy + nums[1] : nums[1];
            const x2 = isRel ? cx + nums[2] : nums[2];
            const y2 = isRel ? cy + nums[3] : nums[3];
            if (Math.hypot(x2 - cx, y2 - cy) > 1e-4 || Math.hypot(x1 - cx, y1 - cy) > 1e-4) {
                hasCurves = true;
            }
            cx = x2;
            cy = y2;
            pushVertex(cx, cy);
        } else if (up === 'T') {
            const nums = readNums(2);
            if (!nums) break;
            const x1 = isRel ? cx + nums[0] : nums[0];
            const y1 = isRel ? cy + nums[1] : nums[1];
            if (Math.hypot(x1 - cx, y1 - cy) > 1e-4) {
                hasCurves = true;
            }
            cx = x1;
            cy = y1;
            pushVertex(cx, cy);
        } else if (up === 'A') {
            const nums = readNums(7);
            if (!nums) break;
            const rx = Math.abs(nums[0]);
            const ry = Math.abs(nums[1]);
            const ex = isRel ? cx + nums[5] : nums[5];
            const ey = isRel ? cy + nums[6] : nums[6];
            if (rx > 1e-4 && ry > 1e-4 && Math.hypot(ex - cx, ey - cy) > 1e-4) {
                hasCurves = true;
            }
            cx = ex;
            cy = ey;
            pushVertex(cx, cy);
        } else {
            i++;
        }
    }
    flushSubpath();

    let maxDistinctVertices = 0;
    let totalEnclosedArea = 0;
    for (const sp of subpaths) {
        const pts = sp.slice();
        if (pts.length > 1) {
            const first = pts[0];
            const last = pts[pts.length - 1];
            if (Math.abs(first[0] - last[0]) <= 1e-4 && Math.abs(first[1] - last[1]) <= 1e-4) {
                pts.pop();
            }
        }
        if (pts.length > maxDistinctVertices) maxDistinctVertices = pts.length;
        if (pts.length >= 3) {
            let sum = 0;
            for (let k = 0; k < pts.length; k++) {
                const a = pts[k];
                const b = pts[(k + 1) % pts.length];
                sum += a[0] * b[1] - b[0] * a[1];
            }
            totalEnclosedArea += Math.abs(sum) * 0.5;
        }
    }

    const isZeroArea = !hasCurves && (maxDistinctVertices < 3 || totalEnclosedArea <= 1e-2);
    return { isZeroArea, hasCurves, maxDistinctVertices, totalEnclosedArea };
}

/**
 * Extract full editable v2 ODG structure (styles.xml, content.xml, Pictures/)
 * produced by LibreOffice (libmspub), including:
 * - Page dimensions & margins from master-page / page-layout
 * - Intact multi-line text boxes with paragraphs, inline runs, typography, borders & fills
 * - Individual embedded images from BOTH <draw:frame><draw:image> and bitmap-filled shapes (<draw:polygon>/<draw:rect>)
 * - Basic vector shapes, lines, tables, and complex-vector fallback flags
 * - Top-level deduplicated images map & linked-story duplicate-page detection
 */
function extractOdgStructure(odgPath) {
    if (!AdmZip || !DOMParser || !fs.existsSync(odgPath)) return null;

    const zip = new AdmZip(odgPath);
    const contentEntry = zip.getEntry('content.xml');
    if (!contentEntry) return null;

    const parser = new DOMParser();
    const contentDoc = parser.parseFromString(contentEntry.getData().toString('utf8'), 'text/xml');
    const stylesEntry = zip.getEntry('styles.xml');
    const stylesDoc = stylesEntry ? parser.parseFromString(stylesEntry.getData().toString('utf8'), 'text/xml') : null;

    const xmlDocs = [stylesDoc, contentDoc].filter(Boolean);

    // 1. Font face declarations (preserving exact desktop family names and generic fallback)
    const ODF_FONT_GENERIC_MAP = {
        roman: 'serif',
        swiss: 'sans-serif',
        modern: 'monospace',
        script: 'cursive'
    };

    function normalizeExactFontName(raw) {
        if (!raw) return '';
        return String(raw)
            .trim()
            .replace(/^['"]+|['"]+$/g, '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function parseOdfFontWeight(raw) {
        if (raw === undefined || raw === null || raw === '') return null;
        const s = String(raw).trim().toLowerCase();
        if (s === 'bold') return 'bold';
        if (s === 'normal') return 'normal';
        if (/^\d{3}$/.test(s)) {
            const num = Number(s);
            if (num >= 100 && num <= 900) return num;
        }
        return null;
    }

    const fontFaceMap = {};
    for (const xdoc of xmlDocs) {
        const ffNodes = xdoc.getElementsByTagName('style:font-face');
        for (let i = 0; i < ffNodes.length; i++) {
            const ff = ffNodes[i];
            const name = getXmlAttr(ff, 'style:name');
            if (!name) continue;
            const rawFamily = getXmlAttr(ff, 'svg:font-family');
            const rawGeneric = (getXmlAttr(ff, 'style:font-family-generic') || '').trim().toLowerCase();
            const cleanName = normalizeExactFontName(name);
            const family = normalizeExactFontName(rawFamily) || cleanName;
            const generic = ODF_FONT_GENERIC_MAP[rawGeneric] || null;
            const prev = fontFaceMap[name] || fontFaceMap[cleanName];
            const entry = {
                family,
                generic: generic || (prev ? prev.generic : null)
            };
            fontFaceMap[name] = entry;
            if (cleanName && cleanName !== name) {
                fontFaceMap[cleanName] = entry;
            }
        }
    }

    // 2. Bitmap fill images (<draw:fill-image draw:name="Bitmap_5f_0" xlink:href="Pictures/..."/>)
    const fillImageMap = {};
    const gradientMap = {};
    for (const xdoc of xmlDocs) {
        const fiNodes = xdoc.getElementsByTagName('draw:fill-image');
        for (let i = 0; i < fiNodes.length; i++) {
            const fi = fiNodes[i];
            const name = getXmlAttr(fi, 'draw:name');
            const href = getXmlAttr(fi, 'xlink:href');
            if (name && href) fillImageMap[name] = href;
        }
        const parseOdfGradientAngleDeg = (rawAngle) => {
            if (rawAngle === undefined || rawAngle === null || rawAngle === '') return 0;
            const s = String(rawAngle).trim().toLowerCase();
            if (s.endsWith('deg')) {
                const deg = parseFloat(s);
                return Number.isFinite(deg) ? roundMetric(deg, 2) : 0;
            }
            if (s.endsWith('rad')) {
                const rad = parseFloat(s);
                return Number.isFinite(rad) ? roundMetric((rad * 180) / Math.PI, 2) : 0;
            }
            const num = parseFloat(s);
            return Number.isFinite(num) ? roundMetric(num / 10, 2) : 0;
        };
        const gradNodes = xdoc.getElementsByTagName('draw:gradient');
        for (let i = 0; i < gradNodes.length; i++) {
            const g = gradNodes[i];
            const name = getXmlAttr(g, 'draw:name');
            if (name) {
                const angle = getXmlAttr(g, 'draw:angle');
                gradientMap[name] = {
                    style: getXmlAttr(g, 'draw:style') || 'linear',
                    startColor: getXmlAttr(g, 'draw:start-color'),
                    endColor: getXmlAttr(g, 'draw:end-color'),
                    angle,
                    angleDeg: parseOdfGradientAngleDeg(angle),
                    cx: getXmlAttr(g, 'draw:cx') || null,
                    cy: getXmlAttr(g, 'draw:cy') || null
                };
            }
        }
    }

    // 3. List styles
    const listStyleMap = {};
    for (const xdoc of xmlDocs) {
        const lsNodes = xdoc.getElementsByTagName('text:list-style');
        for (let i = 0; i < lsNodes.length; i++) {
            const ls = lsNodes[i];
            const name = getXmlAttr(ls, 'style:name');
            if (!name) continue;
            const levels = {};
            const bulletNodes = ls.getElementsByTagName('text:list-level-style-bullet');
            for (let j = 0; j < bulletNodes.length; j++) {
                const bn = bulletNodes[j];
                const lvl = parseInt(getXmlAttr(bn, 'text:level') || '1', 10);
                levels[lvl] = {
                    ordered: false,
                    bulletChar: getXmlAttr(bn, 'text:bullet-char') || '•'
                };
            }
            const numNodes = ls.getElementsByTagName('text:list-level-style-number');
            for (let j = 0; j < numNodes.length; j++) {
                const nn = numNodes[j];
                const lvl = parseInt(getXmlAttr(nn, 'text:level') || '1', 10);
                levels[lvl] = {
                    ordered: true,
                    numFormat: getXmlAttr(nn, 'style:num-format') || '1',
                    numPrefix: getXmlAttr(nn, 'style:num-prefix') || '',
                    numSuffix: getXmlAttr(nn, 'style:num-suffix') || '.'
                };
            }
            listStyleMap[name] = levels;
        }
    }

    // 4. Parse style definitions from both styles.xml and content.xml
    const defaultStylesByFamily = {};
    const rawStylesByKey = {}; // `${family}::${name}` and fallback by name
    const rawStylesByName = {};

    function normalizeOdfBorderValue(raw) {
        if (raw === undefined || raw === null) return null;
        const s = String(raw).trim();
        if (!s) return null;
        if (/^none$/i.test(s)) return 'none';
        const tokens = s.split(/\s+/);
        if (tokens.some((tok) => /^none$/i.test(tok))) return 'none';
        if (/^0(?:\.0+)?(?:cm|pt|mm|in|px|pc)?$/i.test(tokens[0])) return 'none';
        if (parseMeasureToMm(tokens[0], -1) === 0) return 'none';
        return s;
    }

    function isVisibleBorderValue(val) {
        if (val === undefined || val === null) return false;
        const s = String(val).trim();
        return s.length > 0 && !/^(?:none|transparent)$/i.test(s);
    }

    function isExplicitNoneBorderValue(val) {
        return typeof val === 'string' && /^none$/i.test(val.trim());
    }

    function computeTableBorderless(rows) {
        if (!Array.isArray(rows) || rows.length === 0) return false;
        let cellCount = 0;
        for (const row of rows) {
            const cells = row && Array.isArray(row.cells) ? row.cells : [];
            for (const cell of cells) {
                if (!cell || typeof cell !== 'object') continue;
                cellCount++;
                const allVals = [cell.borderTop, cell.borderRight, cell.borderBottom, cell.borderLeft, cell.border];
                if (allVals.some((v) => isVisibleBorderValue(v))) {
                    return false;
                }
                const fourSides = [cell.borderTop, cell.borderRight, cell.borderBottom, cell.borderLeft];
                if (!fourSides.every((v) => isExplicitNoneBorderValue(v))) {
                    return false;
                }
            }
        }
        return cellCount > 0;
    }

    function extractStyleNodeProps(sNode) {
        const pProps = getFirstDirectChild(sNode, 'style:paragraph-properties');
        const tProps = getFirstDirectChild(sNode, 'style:text-properties');
        const gProps = getFirstDirectChild(sNode, 'style:graphic-properties') || getFirstDirectChild(sNode, 'loext:graphic-properties');
        const dpProps = getFirstDirectChild(sNode, 'style:drawing-page-properties');
        const tcProps = getFirstDirectChild(sNode, 'style:table-cell-properties');
        const colProps = getFirstDirectChild(sNode, 'style:table-column-properties');
        const rowProps = getFirstDirectChild(sNode, 'style:table-row-properties');

        const paragraph = {};
        if (pProps) {
            const align = getXmlAttr(pProps, 'fo:text-align');
            if (align) paragraph.textAlign = align === 'end' ? 'right' : (align === 'start' ? 'left' : align);
            const lh = getXmlAttr(pProps, 'fo:line-height');
            if (lh) paragraph.lineHeight = lh;
            const mt = getXmlAttr(pProps, 'fo:margin-top');
            if (mt !== null) paragraph.spaceBeforePt = parseMeasureToPt(mt, 0);
            const mb = getXmlAttr(pProps, 'fo:margin-bottom');
            if (mb !== null) paragraph.spaceAfterPt = parseMeasureToPt(mb, 0);
            const ml = getXmlAttr(pProps, 'fo:margin-left');
            if (ml !== null) paragraph.marginLeftPt = parseMeasureToPt(ml, 0);
            const mr = getXmlAttr(pProps, 'fo:margin-right');
            if (mr !== null) paragraph.marginRightPt = parseMeasureToPt(mr, 0);
            const ti = getXmlAttr(pProps, 'fo:text-indent');
            if (ti !== null) paragraph.textIndentPt = parseMeasureToPt(ti, 0);
        }

        const text = {};
        if (tProps) {
            const fontNameAttr = getXmlAttr(tProps, 'style:font-name');
            const fontFamilyAttr = getXmlAttr(tProps, 'fo:font-family');
            const cleanFontName = normalizeExactFontName(fontNameAttr);
            const cleanFontFamily = normalizeExactFontName(fontFamilyAttr);
            const faceEntry = (fontNameAttr && fontFaceMap[fontNameAttr])
                || (cleanFontName && fontFaceMap[cleanFontName])
                || (fontFamilyAttr && fontFaceMap[fontFamilyAttr])
                || (cleanFontFamily && fontFaceMap[cleanFontFamily])
                || null;
            const resolvedFamily = (faceEntry && faceEntry.family) || cleanFontFamily || cleanFontName;
            if (resolvedFamily) {
                text.fontFamily = resolvedFamily;
            }
            const directGenericRaw = (getXmlAttr(tProps, 'style:font-family-generic') || '').trim().toLowerCase();
            const resolvedGeneric = (faceEntry && faceEntry.generic) || ODF_FONT_GENERIC_MAP[directGenericRaw] || null;
            if (resolvedGeneric) {
                text.fontGeneric = resolvedGeneric;
            }
            const fsVal = getXmlAttr(tProps, 'fo:font-size');
            if (fsVal && !fsVal.endsWith('%')) {
                text.fontSizePt = parseMeasureToPt(fsVal, null);
                text.fontSize = roundMetric(parseMeasureToPx(fsVal), 1);
            }
            const fwRaw = getXmlAttr(tProps, 'fo:font-weight')
                || getXmlAttr(tProps, 'style:font-weight-asian')
                || getXmlAttr(tProps, 'style:font-weight-complex');
            const parsedFw = parseOdfFontWeight(fwRaw);
            if (parsedFw !== null) {
                text.fontWeight = parsedFw;
                text.bold = parsedFw === 'bold' || (typeof parsedFw === 'number' && parsedFw >= 600);
            }
            const fst = getXmlAttr(tProps, 'fo:font-style');
            if (fst) text.italic = fst === 'italic' || fst === 'oblique';
            const uStyle = getXmlAttr(tProps, 'style:text-underline-style');
            if (uStyle) text.underline = uStyle !== 'none';
            const col = getXmlAttr(tProps, 'fo:color');
            if (col) text.color = col;
            const winCol = getXmlAttr(tProps, 'style:use-window-font-color');
            if (winCol === 'true' && !col) text.color = '#000000';
            const tShadow = getXmlAttr(tProps, 'fo:text-shadow');
            if (tShadow) text.textShadow = tShadow === 'none' ? '' : tShadow;
        }

        const graphic = {};
        if (gProps) {
            const fill = getXmlAttr(gProps, 'draw:fill');
            if (fill) graphic.fill = fill;
            const fillColor = getXmlAttr(gProps, 'draw:fill-color');
            if (fillColor) graphic.fillColor = fillColor;
            const fillImageName = getXmlAttr(gProps, 'draw:fill-image-name');
            if (fillImageName) graphic.fillImageName = fillImageName;
            const fillGradName = getXmlAttr(gProps, 'draw:fill-gradient-name');
            if (fillGradName && gradientMap[fillGradName]) graphic.fillGradient = gradientMap[fillGradName];
            const repeat = getXmlAttr(gProps, 'style:repeat');
            if (repeat) graphic.repeat = repeat;

            const stroke = getXmlAttr(gProps, 'draw:stroke');
            if (stroke) graphic.stroke = stroke;
            const strokeDash = getXmlAttr(gProps, 'draw:stroke-dash');
            if (strokeDash) graphic.strokeDash = strokeDash;
            const strokeColor = getXmlAttr(gProps, 'svg:stroke-color');
            if (strokeColor) graphic.strokeColor = strokeColor;
            const strokeWidth = getXmlAttr(gProps, 'svg:stroke-width');
            if (strokeWidth !== null) {
                graphic.strokeWidthMm = roundMetric(parseMeasureToMm(strokeWidth, 0), 3);
                graphic.strokeWidthPt = parseMeasureToPt(strokeWidth, 0);
            }
            const op = getXmlAttr(gProps, 'draw:opacity') || getXmlAttr(gProps, 'loext:opacity');
            const parsedOp = parseOpacityValue(op);
            if (parsedOp !== null) graphic.opacity = parsedOp;

            const ptVal = getXmlAttr(gProps, 'fo:padding-top');
            const prVal = getXmlAttr(gProps, 'fo:padding-right');
            const pbVal = getXmlAttr(gProps, 'fo:padding-bottom');
            const plVal = getXmlAttr(gProps, 'fo:padding-left');
            if (ptVal !== null || prVal !== null || pbVal !== null || plVal !== null) {
                graphic.padding = {
                    topMm: roundMetric(parseMeasureToMm(ptVal, 0), 2),
                    rightMm: roundMetric(parseMeasureToMm(prVal, 0), 2),
                    bottomMm: roundMetric(parseMeasureToMm(pbVal, 0), 2),
                    leftMm: roundMetric(parseMeasureToMm(plVal, 0), 2),
                    topPt: parseMeasureToPt(ptVal, 0),
                    rightPt: parseMeasureToPt(prVal, 0),
                    bottomPt: parseMeasureToPt(pbVal, 0),
                    leftPt: parseMeasureToPt(plVal, 0)
                };
            }

            const vAlign = getXmlAttr(gProps, 'draw:textarea-vertical-align');
            if (vAlign) graphic.verticalAlign = vAlign;
            const hAlign = getXmlAttr(gProps, 'draw:textarea-horizontal-align');
            if (hAlign) graphic.horizontalAlign = hAlign === 'justify' ? 'left' : hAlign;

            const mStart = getXmlAttr(gProps, 'draw:marker-start');
            if (mStart) graphic.markerStart = mStart;
            const mEnd = getXmlAttr(gProps, 'draw:marker-end');
            if (mEnd) graphic.markerEnd = mEnd;

            const drawShadow = getXmlAttr(gProps, 'draw:shadow');
            if (drawShadow === 'visible') {
                const sx = parseMeasureToPx(getXmlAttr(gProps, 'draw:shadow-offset-x') || '2pt');
                const sy = parseMeasureToPx(getXmlAttr(gProps, 'draw:shadow-offset-y') || '2pt');
                const sc = getXmlAttr(gProps, 'draw:shadow-color') || '#808080';
                graphic.boxShadow = `${sx.toFixed(1)}px ${sy.toFixed(1)}px 3px ${sc}`;
            }
        }

        const drawingPage = {};
        if (dpProps) {
            const fill = getXmlAttr(dpProps, 'draw:fill');
            if (fill) drawingPage.fill = fill;
            const fc = getXmlAttr(dpProps, 'draw:fill-color');
            if (fc) drawingPage.fillColor = fc;
        }

        const cell = {};
        if (tcProps) {
            const bg = getXmlAttr(tcProps, 'fo:background-color');
            if (bg && bg !== 'transparent') cell.backgroundColor = bg;

            const bAll = normalizeOdfBorderValue(getXmlAttr(tcProps, 'fo:border'));
            const bTop = normalizeOdfBorderValue(getXmlAttr(tcProps, 'fo:border-top'));
            const bRight = normalizeOdfBorderValue(getXmlAttr(tcProps, 'fo:border-right'));
            const bBottom = normalizeOdfBorderValue(getXmlAttr(tcProps, 'fo:border-bottom'));
            const bLeft = normalizeOdfBorderValue(getXmlAttr(tcProps, 'fo:border-left'));

            if (bAll !== null) {
                cell.borderTop = bAll;
                cell.borderRight = bAll;
                cell.borderBottom = bAll;
                cell.borderLeft = bAll;
            }
            if (bTop !== null) cell.borderTop = bTop;
            if (bRight !== null) cell.borderRight = bRight;
            if (bBottom !== null) cell.borderBottom = bBottom;
            if (bLeft !== null) cell.borderLeft = bLeft;

            const sides = [cell.borderTop, cell.borderBottom, cell.borderLeft, cell.borderRight];
            const firstVisible = sides.find((v) => isVisibleBorderValue(v));
            if (firstVisible) {
                cell.border = (bAll !== null && isVisibleBorderValue(bAll)) ? bAll : firstVisible;
            } else if (
                isExplicitNoneBorderValue(cell.borderTop) &&
                isExplicitNoneBorderValue(cell.borderRight) &&
                isExplicitNoneBorderValue(cell.borderBottom) &&
                isExplicitNoneBorderValue(cell.borderLeft)
            ) {
                cell.border = 'none';
            } else if (bAll !== null) {
                cell.border = bAll;
            } else if (sides.some((v) => isExplicitNoneBorderValue(v))) {
                cell.border = 'none';
            }

            const va = getXmlAttr(tcProps, 'style:vertical-align');
            if (va) cell.verticalAlign = va;
            const ptVal = getXmlAttr(tcProps, 'fo:padding-top') || getXmlAttr(tcProps, 'fo:padding');
            if (ptVal !== null) cell.paddingPt = parseMeasureToPt(ptVal, 2);
        }

        const columnWidthMm = colProps ? roundMetric(parseMeasureToMm(getXmlAttr(colProps, 'style:column-width'), 0), 2) : null;
        const rowHeightMm = rowProps ? roundMetric(parseMeasureToMm(getXmlAttr(rowProps, 'style:row-height'), 0), 2) : null;

        return {
            parentStyleName: getXmlAttr(sNode, 'style:parent-style-name'),
            listStyleName: getXmlAttr(sNode, 'style:list-style-name'),
            paragraph,
            text,
            graphic,
            drawingPage,
            cell,
            columnWidthMm,
            rowHeightMm
        };
    }

    for (const xdoc of xmlDocs) {
        const defNodes = xdoc.getElementsByTagName('style:default-style');
        for (let i = 0; i < defNodes.length; i++) {
            const dn = defNodes[i];
            const fam = getXmlAttr(dn, 'style:family');
            if (fam) defaultStylesByFamily[fam] = extractStyleNodeProps(dn);
        }
        const sNodes = xdoc.getElementsByTagName('style:style');
        for (let i = 0; i < sNodes.length; i++) {
            const sn = sNodes[i];
            const name = getXmlAttr(sn, 'style:name');
            if (!name) continue;
            const family = getXmlAttr(sn, 'style:family') || 'graphic';
            const props = extractStyleNodeProps(sn);
            props.name = name;
            props.family = family;
            rawStylesByKey[`${family}::${name}`] = props;
            if (!rawStylesByName[name]) rawStylesByName[name] = props;
        }
    }

    function resolveStyle(styleName, preferredFamily = null) {
        const chain = [];
        const visited = new Set();
        let curName = styleName;
        let curFam = preferredFamily;

        while (curName && !visited.has(curName)) {
            visited.add(curName);
            const node = (curFam && rawStylesByKey[`${curFam}::${curName}`]) || rawStylesByName[curName];
            if (!node) break;
            chain.unshift(node);
            curFam = node.family || curFam;
            curName = node.parentStyleName;
        }

        const resolved = {
            paragraph: {},
            text: {},
            graphic: { padding: {} },
            drawingPage: {},
            cell: {},
            listStyleName: null,
            columnWidthMm: null,
            rowHeightMm: null
        };

        const defNode = curFam ? defaultStylesByFamily[curFam] : null;
        if (defNode) {
            Object.assign(resolved.paragraph, defNode.paragraph);
            Object.assign(resolved.text, defNode.text);
            Object.assign(resolved.graphic, defNode.graphic);
            if (defNode.graphic.padding) resolved.graphic.padding = { ...defNode.graphic.padding };
        }

        for (const step of chain) {
            Object.assign(resolved.paragraph, step.paragraph);
            Object.assign(resolved.text, step.text);
            const prevPadding = resolved.graphic.padding || {};
            Object.assign(resolved.graphic, step.graphic);
            if (step.graphic.padding) {
                resolved.graphic.padding = { ...prevPadding, ...step.graphic.padding };
            }
            Object.assign(resolved.drawingPage, step.drawingPage);
            Object.assign(resolved.cell, step.cell);
            if (step.listStyleName) resolved.listStyleName = step.listStyleName;
            if (step.columnWidthMm !== null) resolved.columnWidthMm = step.columnWidthMm;
            if (step.rowHeightMm !== null) resolved.rowHeightMm = step.rowHeightMm;
        }

        return resolved;
    }

    // 5. Parse page layouts and master pages (from styles.xml, fallback to content.xml)
    const pageLayouts = {};
    const masterPages = {};
    for (const xdoc of xmlDocs) {
        const plNodes = xdoc.getElementsByTagName('style:page-layout');
        for (let i = 0; i < plNodes.length; i++) {
            const pl = plNodes[i];
            const name = getXmlAttr(pl, 'style:name');
            const props = getFirstDirectChild(pl, 'style:page-layout-properties');
            if (!name || !props) continue;
            const wMm = roundMetric(parseMeasureToMm(getXmlAttr(props, 'fo:page-width'), 210), 2);
            const hMm = roundMetric(parseMeasureToMm(getXmlAttr(props, 'fo:page-height'), 297), 2);
            const mtMm = roundMetric(parseMeasureToMm(getXmlAttr(props, 'fo:margin-top'), 0), 2);
            const mrMm = roundMetric(parseMeasureToMm(getXmlAttr(props, 'fo:margin-right'), 0), 2);
            const mbMm = roundMetric(parseMeasureToMm(getXmlAttr(props, 'fo:margin-bottom'), 0), 2);
            const mlMm = roundMetric(parseMeasureToMm(getXmlAttr(props, 'fo:margin-left'), 0), 2);
            pageLayouts[name] = {
                widthMm: wMm,
                heightMm: hMm,
                widthPt: roundMetric(mmToPt(wMm), 2),
                heightPt: roundMetric(mmToPt(hMm), 2),
                orientation: getXmlAttr(props, 'style:print-orientation') || (wMm > hMm ? 'landscape' : 'portrait'),
                margins: {
                    topMm: mtMm,
                    rightMm: mrMm,
                    bottomMm: mbMm,
                    leftMm: mlMm,
                    topPt: roundMetric(mmToPt(mtMm), 2),
                    rightPt: roundMetric(mmToPt(mrMm), 2),
                    bottomPt: roundMetric(mmToPt(mbMm), 2),
                    leftPt: roundMetric(mmToPt(mlMm), 2)
                }
            };
        }

        const mpNodes = xdoc.getElementsByTagName('style:master-page');
        for (let i = 0; i < mpNodes.length; i++) {
            const mp = mpNodes[i];
            const name = getXmlAttr(mp, 'style:name');
            if (!name) continue;
            masterPages[name] = {
                name,
                pageLayoutName: getXmlAttr(mp, 'style:page-layout-name'),
                drawingStyleName: getXmlAttr(mp, 'draw:style-name')
            };
        }
    }

    // 6. Top-level deduplicated image registry keyed by href
    const imagesMap = {};
    const extractedImages = [];
    let elementSeq = 0;
    const nextElemId = (prefix, pIdx) => `${prefix}_${pIdx}_${++elementSeq}`;

    function isSyntheticOdgTablePreviewHref(rawHref) {
        if (!rawHref) return false;
        const normalizedHref = String(rawHref).replace(/^\.\//, '').replace(/\\/g, '/').trim();
        return /(?:^|\/)TablePreview\d*\.svm$/i.test(normalizedHref);
    }

    // Pre-convert unique embedded .wmf / .emf metafiles to tightly cropped SVGs in one headless LibreOffice batch
    const metafileQueue = [];
    const seenMetafileHashes = new Set();
    for (const zEntry of zip.getEntries()) {
        if (!zEntry || zEntry.isDirectory) continue;
        const entryName = String(zEntry.entryName || '').replace(/^\.\//, '').replace(/\\/g, '/');
        if (!/^Pictures\//i.test(entryName) || isSyntheticOdgTablePreviewHref(entryName)) continue;
        const rawBuf = zEntry.getData();
        if (!rawBuf || rawBuf.length === 0) continue;
        const rawSig = sniffImageSignature(rawBuf, entryName);
        if (rawSig.ext !== '.wmf' && rawSig.ext !== '.emf') continue;
        const fullHash = crypto.createHash('sha256').update(rawBuf).digest('hex');
        if (seenMetafileHashes.has(fullHash)) continue;
        seenMetafileHashes.add(fullHash);
        metafileQueue.push({ sha256: fullHash, ext: rawSig.ext, buf: rawBuf });
    }
    const convertedMetafileSvgs = convertMetafilesToSvgBatch(metafileQueue);

    function registerImageAsset(rawHref) {
        if (!rawHref) return null;
        const normalizedHref = String(rawHref).replace(/^\.\//, '').replace(/\\/g, '/').trim();
        if (isSyntheticOdgTablePreviewHref(normalizedHref)) {
            return null;
        }
        if (imagesMap[normalizedHref]) {
            return imagesMap[normalizedHref];
        }
        const entry = zip.getEntry(normalizedHref) || zip.getEntry(rawHref);
        if (!entry) return null;

        const rawBuf = entry.getData();
        const rawSig = sniffImageSignature(rawBuf, normalizedHref);
        let outBuf = rawBuf;
        let outSig = rawSig;
        if (rawSig.ext === '.wmf' || rawSig.ext === '.emf') {
            const fullHash = crypto.createHash('sha256').update(rawBuf).digest('hex');
            const svgBuf = convertedMetafileSvgs.get(fullHash);
            if (svgBuf && svgBuf.length > 0) {
                outBuf = svgBuf;
                outSig = { ext: '.svg', mimeType: 'image/svg+xml', supported: true, reason: null };
            }
        }

        const dims = outSig.supported ? parseImagePixelDimensions(outBuf, outSig.mimeType) : { widthPx: null, heightPx: null };
        const hash = crypto.createHash('sha256').update(outBuf).digest('hex').slice(0, 16);

        const asset = {
            href: normalizedHref,
            mimeType: outSig.mimeType,
            ext: outSig.ext,
            supported: outSig.supported,
            reason: outSig.reason || null,
            byteLength: outBuf.length,
            widthPx: dims.widthPx,
            heightPx: dims.heightPx,
            sha256: hash,
            dataUri: outSig.supported ? `data:${outSig.mimeType};base64,${outBuf.toString('base64')}` : null
        };
        imagesMap[normalizedHref] = asset;
        return asset;
    }

    // 7. Paragraph & inline run extraction
    function extractParagraphsFromContainer(containerNode, inheritedFrameStyle, listContext = null, outParagraphs = []) {
        if (!containerNode || !containerNode.childNodes) return outParagraphs;

        for (let i = 0; i < containerNode.childNodes.length; i++) {
            const child = containerNode.childNodes[i];
            if (child.nodeType !== 1) continue;

            if (child.nodeName === 'text:list') {
                const nextLevel = listContext ? listContext.level + 1 : 1;
                const listStyleName = getXmlAttr(child, 'text:style-name') || (listContext && listContext.listStyleName) || null;
                const items = getDirectChildren(child, 'text:list-item');
                for (let liIdx = 0; liIdx < items.length; liIdx++) {
                    const item = items[liIdx];
                    let listInfo = { ordered: false, level: nextLevel, marker: '•', listStyleName };
                    if (listStyleName && listStyleMap[listStyleName] && listStyleMap[listStyleName][nextLevel]) {
                        const def = listStyleMap[listStyleName][nextLevel];
                        listInfo = {
                            ordered: Boolean(def.ordered),
                            level: nextLevel,
                            marker: def.ordered ? `${liIdx + 1}${def.numSuffix || '.'}` : (def.bulletChar || '•'),
                            listStyleName
                        };
                    }
                    extractParagraphsFromContainer(item, inheritedFrameStyle, listInfo, outParagraphs);
                }
                continue;
            }

            if (child.nodeName !== 'text:p' && child.nodeName !== 'text:h') continue;

            const pResolved = resolveStyle(getXmlAttr(child, 'text:style-name'), 'paragraph');
            const baseTextStyle = {
                ...inheritedFrameStyle.text,
                ...pResolved.text
            };
            const pMeta = {
                ...inheritedFrameStyle.paragraph,
                ...pResolved.paragraph
            };

            const rawRuns = [];
            function walkInline(node, activeStyle, activeHref) {
                if (!node || !node.childNodes) return;
                for (let k = 0; k < node.childNodes.length; k++) {
                    const c = node.childNodes[k];
                    if (c.nodeType === 3) {
                        const txt = sanitizePublisherText(c.nodeValue, activeStyle.fontFamily);
                        if (txt) {
                            rawRuns.push({ text: txt, style: activeStyle, href: activeHref || null });
                        }
                    } else if (c.nodeType === 1) {
                        if (c.nodeName === 'text:span') {
                            const spanRes = resolveStyle(getXmlAttr(c, 'text:style-name'), 'text');
                            const mergedStyle = { ...activeStyle, ...spanRes.text };
                            walkInline(c, mergedStyle, activeHref);
                        } else if (c.nodeName === 'text:a') {
                            const linkHref = getXmlAttr(c, 'xlink:href') || null;
                            const linkStyleName = getXmlAttr(c, 'text:style-name');
                            const linkRes = linkStyleName ? resolveStyle(linkStyleName, 'text') : { text: {} };
                            walkInline(c, { ...activeStyle, ...linkRes.text }, linkHref || activeHref);
                        } else if (c.nodeName === 'text:line-break') {
                            rawRuns.push({ text: '\n', style: activeStyle, href: activeHref || null });
                        } else if (c.nodeName === 'text:tab') {
                            rawRuns.push({ text: '\t', style: activeStyle, href: activeHref || null });
                        } else if (c.nodeName === 'text:s') {
                            const spCount = Math.max(1, parseInt(getXmlAttr(c, 'text:c') || '1', 10));
                            rawRuns.push({ text: ' '.repeat(spCount), style: activeStyle, href: activeHref || null });
                        } else {
                            walkInline(c, activeStyle, activeHref);
                        }
                    }
                }
            }

            walkInline(child, baseTextStyle, null);

            // Coalesce adjacent runs with identical styling for clean editable structure
            const mergedRuns = [];
            for (const rr of rawRuns) {
                const fontPt = rr.style.fontSizePt || 12;
                const fontWeight = rr.style.fontWeight !== undefined
                    ? rr.style.fontWeight
                    : (rr.style.bold ? 'bold' : 'normal');
                const isBold = fontWeight === 'bold'
                    || (typeof fontWeight === 'number' && fontWeight >= 600)
                    || Boolean(rr.style.bold);
                const runObj = {
                    text: rr.text,
                    fontFamily: rr.style.fontFamily || 'Liberation Sans',
                    fontGeneric: rr.style.fontGeneric || null,
                    fontSizePt: fontPt,
                    fontSize: rr.style.fontSize || roundMetric(ptToPx(fontPt), 1),
                    fontWeight,
                    bold: isBold,
                    italic: Boolean(rr.style.italic),
                    underline: Boolean(rr.style.underline),
                    color: rr.style.color || '#000000',
                    href: rr.href || null
                };
                const prev = mergedRuns[mergedRuns.length - 1];
                if (
                    prev &&
                    prev.fontFamily === runObj.fontFamily &&
                    prev.fontGeneric === runObj.fontGeneric &&
                    prev.fontSizePt === runObj.fontSizePt &&
                    prev.fontWeight === runObj.fontWeight &&
                    prev.bold === runObj.bold &&
                    prev.italic === runObj.italic &&
                    prev.underline === runObj.underline &&
                    prev.color === runObj.color &&
                    prev.href === runObj.href
                ) {
                    prev.text += runObj.text;
                } else {
                    mergedRuns.push(runObj);
                }
            }

            // Build legacy-compatible alias fields (`isBold`, `isItalic`) cleanly alongside v2 run properties
            const runs = mergedRuns.map((r) => ({
                ...r,
                isBold: r.bold,
                isItalic: r.italic
            }));

            const paraText = runs.map((r) => r.text).join('');
            const isEmpty = !paraText.trim();
            const firstParaRun = runs.find((r) => (r.text || '').trim().length > 0) || runs[0] || null;
            const paraFontWeight = firstParaRun && firstParaRun.fontWeight !== undefined
                ? firstParaRun.fontWeight
                : (baseTextStyle.fontWeight !== undefined
                    ? baseTextStyle.fontWeight
                    : (baseTextStyle.bold ? 'bold' : 'normal'));

            outParagraphs.push({
                textAlign: pMeta.textAlign || 'left',
                lineHeight: pMeta.lineHeight || null,
                spaceBeforePt: pMeta.spaceBeforePt ?? 0,
                spaceAfterPt: pMeta.spaceAfterPt ?? 0,
                marginLeftPt: pMeta.marginLeftPt ?? 0,
                marginRightPt: pMeta.marginRightPt ?? 0,
                textIndentPt: pMeta.textIndentPt ?? 0,
                isEmpty,
                list: listContext ? {
                    ordered: listContext.ordered,
                    level: listContext.level,
                    marker: listContext.marker
                } : null,
                fontFamily: (firstParaRun && firstParaRun.fontFamily) || baseTextStyle.fontFamily || 'Liberation Sans',
                fontGeneric: (firstParaRun && firstParaRun.fontGeneric) || baseTextStyle.fontGeneric || null,
                fontWeight: paraFontWeight,
                bold: Boolean(firstParaRun ? firstParaRun.bold : baseTextStyle.bold),
                text: paraText,
                runs,
                spans: runs
            });
        }

        return outParagraphs;
    }

    function computeBoxGeometry(node, inheritedTransform = null) {
        let xMm = parseMeasureToMm(getXmlAttr(node, 'svg:x'), 0);
        let yMm = parseMeasureToMm(getXmlAttr(node, 'svg:y'), 0);
        const widthMm = parseMeasureToMm(getXmlAttr(node, 'svg:width'), 0);
        const heightMm = parseMeasureToMm(getXmlAttr(node, 'svg:height'), 0);

        const ownTransform = parseDrawTransform(getXmlAttr(node, 'draw:transform'));
        if (ownTransform) {
            if (!getXmlAttr(node, 'svg:x') && ownTransform.translateXMm) xMm = ownTransform.translateXMm;
            if (!getXmlAttr(node, 'svg:y') && ownTransform.translateYMm) yMm = ownTransform.translateYMm;
        }
        const rotationDeg = (ownTransform ? ownTransform.rotationDeg : 0) + (inheritedTransform ? inheritedTransform.rotationDeg : 0);

        return {
            xMm: roundMetric(xMm, 2),
            yMm: roundMetric(yMm, 2),
            widthMm: roundMetric(widthMm, 2),
            heightMm: roundMetric(heightMm, 2),
            xPt: roundMetric(mmToPt(xMm), 2),
            yPt: roundMetric(mmToPt(yMm), 2),
            widthPt: roundMetric(mmToPt(widthMm), 2),
            heightPt: roundMetric(mmToPt(heightMm), 2),
            left: roundMetric(mmToPx(xMm), 1),
            top: roundMetric(mmToPx(yMm), 1),
            width: roundMetric(mmToPx(widthMm), 1),
            height: roundMetric(mmToPx(heightMm), 1),
            rotationDeg: roundMetric(rotationDeg, 2),
            transform: ownTransform ? ownTransform.raw : null
        };
    }

    // 8. Parse pages in paint order
    const pageNodes = contentDoc.getElementsByTagName('draw:page');
    const structuredPages = [];
    const seenNormalizedPageTexts = [];

    for (let pIdx = 0; pIdx < pageNodes.length; pIdx++) {
        const pageNode = pageNodes[pIdx];
        const pageName = getXmlAttr(pageNode, 'draw:name') || `page${pIdx + 1}`;
        const masterPageName = getXmlAttr(pageNode, 'draw:master-page-name');
        const dpStyleName = getXmlAttr(pageNode, 'draw:style-name');

        const master = masterPageName ? masterPages[masterPageName] : null;
        const layout = (master && master.pageLayoutName && pageLayouts[master.pageLayoutName])
            || Object.values(pageLayouts)[0]
            || {
                widthMm: 210,
                heightMm: 297,
                widthPt: 595.28,
                heightPt: 841.89,
                orientation: 'portrait',
                margins: { topMm: 0, rightMm: 0, bottomMm: 0, leftMm: 0, topPt: 0, rightPt: 0, bottomPt: 0, leftPt: 0 }
            };

        const dpResolved = resolveStyle(dpStyleName || (master && master.drawingStyleName), 'drawing-page');
        const backgroundColor = dpResolved.drawingPage.fill === 'solid' ? (dpResolved.drawingPage.fillColor || null) : null;

        const textBoxes = [];
        const images = [];
        const shapes = [];
        const tables = [];
        const customShapes = [];
        const complexVectorReasons = [];
        let zCursor = 0;

        function pushImagePlacement({
            href,
            sourceType,
            geom,
            graphic,
            zIndex,
            clipPolygon = null,
            clipShape = null,
            clipStrokeColor = null,
            clipStrokeWidthPx = 0,
            clipStrokeWidthPt = 0
        }) {
            if (isSyntheticOdgTablePreviewHref(href)) return false;
            const asset = registerImageAsset(href);
            if (!asset) return false;
            if (!asset.supported) {
                complexVectorReasons.push(`Unsupported image format (${asset.ext || asset.mimeType}) at ${asset.href}`);
            }
            const imgPlacement = {
                id: nextElemId('img', pIdx),
                type: 'image',
                href: asset.href,
                sourceType,
                mimeType: asset.mimeType,
                ext: asset.ext,
                supported: asset.supported,
                reason: asset.reason || null,
                ...geom,
                opacity: graphic && graphic.opacity !== undefined ? graphic.opacity : 1,
                zIndex,
                widthPx: asset.widthPx,
                heightPx: asset.heightPx,
                repeat: (graphic && graphic.repeat) || 'stretch',
                clipPolygon,
                clipShape,
                clipStrokeColor: clipStrokeColor || null,
                clipStrokeWidthPx: clipStrokeWidthPx || 0,
                clipStrokeWidthPt: clipStrokeWidthPt || 0
            };
            images.push(imgPlacement);
            extractedImages.push({
                pageIndex: pIdx,
                ...imgPlacement
            });
            return true;
        }

        const VECTOR_CLIPART_TAGS = new Set([
            'draw:path',
            'draw:polygon',
            'draw:polyline',
            'draw:line',
            'draw:rect',
            'draw:ellipse',
            'draw:circle'
        ]);
        const CURVE_OR_PATH_TAGS = new Set(['draw:path', 'draw:ellipse', 'draw:circle']);

        function hasNonEmptyTextChild(node) {
            if (!node || typeof node.getElementsByTagName !== 'function') return false;
            const pNodes = node.getElementsByTagName('text:p');
            for (let i = 0; i < pNodes.length; i++) {
                if ((pNodes[i].textContent || '').trim().length > 0) {
                    return true;
                }
            }
            return false;
        }

        const FILL_STROKE_PAIR_TAGS = new Set([
            'draw:path',
            'draw:polygon',
            'draw:polyline',
            'draw:rect',
            'draw:ellipse',
            'draw:circle'
        ]);

        function computePairBoxPx(item) {
            const node = item.node;
            const shapeKind = item.tag.replace('draw:', '');
            const geom = computeBoxGeometry(node, item.parentTransform);
            const gpTxMm = item.parentTransform ? (item.parentTransform.translateXMm || 0) : 0;
            const gpTyMm = item.parentTransform ? (item.parentTransform.translateYMm || 0) : 0;

            if (gpTxMm || gpTyMm) {
                geom.xMm = roundMetric(geom.xMm + gpTxMm, 2);
                geom.yMm = roundMetric(geom.yMm + gpTyMm, 2);
                geom.xPt = roundMetric(mmToPt(geom.xMm), 2);
                geom.yPt = roundMetric(mmToPt(geom.yMm), 2);
                geom.left = roundMetric(mmToPx(geom.xMm), 1);
                geom.top = roundMetric(mmToPx(geom.yMm), 1);
            }

            if ((shapeKind === 'ellipse' || shapeKind === 'circle') && !geom.widthMm) {
                const cxAttr = getXmlAttr(node, 'svg:cx');
                const cyAttr = getXmlAttr(node, 'svg:cy');
                const rxAttr = getXmlAttr(node, 'svg:rx') || getXmlAttr(node, 'svg:r');
                const ryAttr = getXmlAttr(node, 'svg:ry') || getXmlAttr(node, 'svg:r');
                if (cxAttr && rxAttr) {
                    const rxMm = parseMeasureToMm(rxAttr, 0);
                    const ryMm = parseMeasureToMm(ryAttr || rxAttr, 0);
                    const cxMm = parseMeasureToMm(cxAttr, 0) + gpTxMm;
                    const cyMm = parseMeasureToMm(cyAttr || cxAttr, 0) + gpTyMm;
                    geom.xMm = roundMetric(cxMm - rxMm, 2);
                    geom.yMm = roundMetric(cyMm - ryMm, 2);
                    geom.widthMm = roundMetric(rxMm * 2, 2);
                    geom.heightMm = roundMetric(ryMm * 2, 2);
                    geom.xPt = roundMetric(mmToPt(geom.xMm), 2);
                    geom.yPt = roundMetric(mmToPt(geom.yMm), 2);
                    geom.widthPt = roundMetric(mmToPt(geom.widthMm), 2);
                    geom.heightPt = roundMetric(mmToPt(geom.heightMm), 2);
                    geom.left = roundMetric(mmToPx(geom.xMm), 1);
                    geom.top = roundMetric(mmToPx(geom.yMm), 1);
                    geom.width = roundMetric(mmToPx(geom.widthMm), 1);
                    geom.height = roundMetric(mmToPx(geom.heightMm), 1);
                }
            }

            return {
                geom,
                left: mmToPx(geom.xMm),
                top: mmToPx(geom.yMm),
                width: mmToPx(geom.widthMm),
                height: mmToPx(geom.heightMm)
            };
        }

        function collectGroupPairLeaves(groupEl, inheritedTransform, { allowBitmap = false } = {}) {
            const visible = [];
            let disqualified = false;

            function collect(node, curTransform) {
                if (disqualified || !node || node.nodeType !== 1) return;
                const nodeTag = node.nodeName;

                if (nodeTag === 'draw:g') {
                    const nextTransform = combineDrawTransforms(
                        curTransform,
                        parseDrawTransform(getXmlAttr(node, 'draw:transform'))
                    );
                    for (const child of getDirectChildren(node)) {
                        collect(child, nextTransform);
                        if (disqualified) return;
                    }
                    return;
                }

                if (nodeTag === 'text:p' || nodeTag === 'text:list' || nodeTag === 'svg:title' || nodeTag === 'svg:desc') {
                    return;
                }

                if (!FILL_STROKE_PAIR_TAGS.has(nodeTag)) {
                    disqualified = true;
                    return;
                }

                if (hasNonEmptyTextChild(node)) {
                    disqualified = true;
                    return;
                }

                const g = resolveStyle(getXmlAttr(node, 'draw:style-name'), 'graphic').graphic;
                const isBitmap = g.fill === 'bitmap';
                if (g.fill === 'hatch' || (g.fill === 'gradient' && !g.fillGradient) || (isBitmap && !allowBitmap)) {
                    disqualified = true;
                    return;
                }

                const paint = resolveVectorPaint(g);
                if (!isBitmap && paint.isInvisible) {
                    return;
                }

                visible.push({ node, tag: nodeTag, g, paint, parentTransform: curTransform });
                if (visible.length > 2) {
                    disqualified = true;
                }
            }

            collect(groupEl, inheritedTransform);
            if (disqualified || visible.length !== 2) {
                return null;
            }
            return visible;
        }

        function pairBoxesAligned(boxA, boxB, strokeWidthPx) {
            const tol = Math.max(4, strokeWidthPx * 1.5);
            return (
                Math.abs(boxA.left - boxB.left) <= tol &&
                Math.abs(boxA.top - boxB.top) <= tol &&
                Math.abs(boxA.width - boxB.width) <= tol &&
                Math.abs(boxA.height - boxB.height) <= tol
            );
        }

        function buildBitmapClipMetadata(node, tag) {
            let clipPolygon = null;
            const clipShape = (tag === 'draw:ellipse' || tag === 'draw:circle') ? 'ellipse' : null;
            if (tag === 'draw:polygon') {
                const pts = parseSvgPoints(getXmlAttr(node, 'draw:points'));
                const vb = parseViewBox(getXmlAttr(node, 'svg:viewBox'));
                if (pts.length > 0 && !isAxisAlignedRectPolygon(pts, vb)) {
                    clipPolygon = { viewBox: vb, points: pts };
                }
            }
            return { clipPolygon, clipShape };
        }

        function tryMergeBitmapStrokePair(groupEl, inheritedTransform = null) {
            const visible = collectGroupPairLeaves(groupEl, inheritedTransform, { allowBitmap: true });
            if (!visible) return false;
            if (visible[0].tag === 'draw:polyline' || visible[1].tag === 'draw:polyline') return false;

            const isBitmapItem = (it) => it.g.fill === 'bitmap' && it.g.fillImageName && fillImageMap[it.g.fillImageName];
            const isStrokeOnly = (it) => (!it.g.fill || it.g.fill === 'none') && it.paint.stroke !== 'none' && it.paint.strokeWidth > 0;

            let bitmapItem = null;
            let strokeItem = null;
            if (isBitmapItem(visible[0]) && isStrokeOnly(visible[1])) {
                bitmapItem = visible[0];
                strokeItem = visible[1];
            } else if (isBitmapItem(visible[1]) && isStrokeOnly(visible[0])) {
                bitmapItem = visible[1];
                strokeItem = visible[0];
            } else {
                return false;
            }

            const bitmapBox = computePairBoxPx(bitmapItem);
            const strokeBox = computePairBoxPx(strokeItem);
            if (!pairBoxesAligned(bitmapBox, strokeBox, strokeItem.paint.strokeWidth)) {
                return false;
            }

            const { clipPolygon, clipShape } = buildBitmapClipMetadata(bitmapItem.node, bitmapItem.tag);
            return pushImagePlacement({
                href: fillImageMap[bitmapItem.g.fillImageName],
                sourceType: 'bitmap-fill',
                geom: bitmapBox.geom,
                graphic: bitmapItem.g,
                zIndex: zCursor++,
                clipPolygon,
                clipShape,
                clipStrokeColor: strokeItem.paint.stroke,
                clipStrokeWidthPx: strokeItem.paint.strokeWidth,
                clipStrokeWidthPt: roundMetric(strokeItem.g.strokeWidthPt || 0, 2)
            });
        }

        function tryMergeFillStrokePair(groupEl, inheritedTransform = null) {
            const visible = collectGroupPairLeaves(groupEl, inheritedTransform, { allowBitmap: false });
            if (!visible) {
                return null;
            }
            if (visible[0].tag === 'draw:polyline' || visible[1].tag === 'draw:polyline') {
                return null;
            }

            const isFillOnly = (it) => it.paint.fill !== 'none' && (it.paint.stroke === 'none' || it.paint.strokeWidth <= 0);
            const isStrokeOnly = (it) => it.paint.fill === 'none' && it.paint.stroke !== 'none' && it.paint.strokeWidth > 0;

            let fillItem = null;
            let strokeItem = null;
            if (isFillOnly(visible[0]) && isStrokeOnly(visible[1])) {
                fillItem = visible[0];
                strokeItem = visible[1];
            } else if (isFillOnly(visible[1]) && isStrokeOnly(visible[0])) {
                fillItem = visible[1];
                strokeItem = visible[0];
            } else {
                return null;
            }

            const fillBox = computePairBoxPx(fillItem);
            const strokeBox = computePairBoxPx(strokeItem);
            if (!pairBoxesAligned(fillBox, strokeBox, strokeItem.paint.strokeWidth)) {
                return null;
            }

            const fillPathD = fillItem.tag === 'draw:path' ? getXmlAttr(fillItem.node, 'svg:d') : null;
            const strokePathD = strokeItem.tag === 'draw:path' ? getXmlAttr(strokeItem.node, 'svg:d') : null;
            if ((fillPathD && fillPathD.trim()) || (strokePathD && strokePathD.trim())) {
                const pathItem = (fillPathD && fillPathD.trim()) ? fillItem : strokeItem;
                const pathBox = pathItem === fillItem ? fillBox : strokeBox;
                const pathD = ((pathItem === fillItem ? fillPathD : strokePathD) || '').trim();
                const xPx = roundMetric(pathBox.left, 2);
                const yPx = roundMetric(pathBox.top, 2);
                const wPx = roundMetric(Math.max(pathBox.width, 1), 2);
                const hPx = roundMetric(Math.max(pathBox.height, 1), 2);

                return {
                    id: nextElemId('shp', pIdx),
                    ...pathBox.geom,
                    type: 'path',
                    x: xPx,
                    y: yPx,
                    width: wPx,
                    height: hPx,
                    viewBox: parseViewBoxArray(getXmlAttr(pathItem.node, 'svg:viewBox')),
                    d: pathD,
                    fill: fillItem.paint.fill,
                    fillGradient: fillItem.paint.fillGradient || null,
                    stroke: strokeItem.paint.stroke,
                    strokeWidth: strokeItem.paint.strokeWidth,
                    strokeWidthMm: strokeItem.g.strokeWidthMm || 0,
                    strokeWidthPt: strokeItem.g.strokeWidthPt || 0,
                    strokeDash: strokeItem.g.strokeDash || null,
                    opacity: fillItem.paint.opacity,
                    zIndex: zCursor++
                };
            }

            const shapeKind = fillItem.tag.replace('draw:', '');
            const extra = {};
            if (shapeKind === 'polygon') {
                extra.viewBox = parseViewBox(getXmlAttr(fillItem.node, 'svg:viewBox'));
                extra.points = parseSvgPoints(getXmlAttr(fillItem.node, 'draw:points'));
            } else if (shapeKind === 'rect') {
                const cr = getXmlAttr(fillItem.node, 'draw:corner-radius');
                const rxAttr = getXmlAttr(fillItem.node, 'svg:rx');
                const ryAttr = getXmlAttr(fillItem.node, 'svg:ry');
                const crMm = cr ? parseMeasureToMm(cr, 0) : 0;
                const rxAttrMm = rxAttr ? parseMeasureToMm(rxAttr, 0) : 0;
                const ryAttrMm = ryAttr ? parseMeasureToMm(ryAttr, 0) : 0;
                if (crMm > 0) {
                    extra.cornerRadiusMm = roundMetric(crMm, 2);
                    extra.cornerRadiusPt = parseMeasureToPt(cr, 0);
                }
                const effRxMm = rxAttrMm > 0 ? rxAttrMm : crMm;
                const effRyMm = ryAttrMm > 0 ? ryAttrMm : (rxAttrMm > 0 ? rxAttrMm : crMm);
                const rxPx = roundMetric(mmToPx(effRxMm), 2);
                const ryPx = roundMetric(mmToPx(effRyMm), 2);
                if (rxPx > 0 || ryPx > 0) {
                    extra.rx = rxPx;
                    extra.ry = ryPx;
                    extra.cornerRadiusPx = Math.max(rxPx, ryPx);
                }
            } else if (shapeKind === 'ellipse' || shapeKind === 'circle') {
                extra.drawKind = getXmlAttr(fillItem.node, 'draw:kind') || 'full';
            }

            return {
                id: nextElemId('shp', pIdx),
                type: 'shape',
                kind: shapeKind,
                ...fillBox.geom,
                ...extra,
                fill: fillItem.g.fill === 'gradient' ? 'gradient' : 'solid',
                fillColor: fillItem.paint.fill,
                fillGradient: fillItem.g.fill === 'gradient' ? (fillItem.g.fillGradient || null) : null,
                strokeStyle: strokeItem.g.stroke || 'solid',
                strokeColor: strokeItem.paint.stroke,
                stroke: strokeItem.paint.stroke,
                strokeWidth: strokeItem.paint.strokeWidth,
                strokeWidthMm: strokeItem.g.strokeWidthMm || 0,
                strokeWidthPt: strokeItem.g.strokeWidthPt || 0,
                strokeDash: strokeItem.g.strokeDash || null,
                opacity: fillItem.paint.opacity,
                zIndex: zCursor++,
                text: null,
                paragraphs: null
            };
        }

        function tryCollapseVectorClipartGroup(groupEl, inheritedTransform = null) {
            const retained = [];
            let visibleCount = 0;
            let hasCurveOrPath = false;
            let disqualified = false;

            function collect(node, curTransform) {
                if (disqualified || !node || node.nodeType !== 1) return;
                const nodeTag = node.nodeName;

                if (nodeTag === 'draw:g') {
                    const nextTransform = combineDrawTransforms(
                        curTransform,
                        parseDrawTransform(getXmlAttr(node, 'draw:transform'))
                    );
                    for (const child of getDirectChildren(node)) {
                        collect(child, nextTransform);
                        if (disqualified) return;
                    }
                    return;
                }

                if (nodeTag === 'text:p' || nodeTag === 'text:list' || nodeTag === 'svg:title' || nodeTag === 'svg:desc') {
                    return;
                }

                if (!VECTOR_CLIPART_TAGS.has(nodeTag)) {
                    disqualified = true;
                    return;
                }

                if (hasNonEmptyTextChild(node)) {
                    disqualified = true;
                    return;
                }

                const g = resolveStyle(getXmlAttr(node, 'draw:style-name'), 'graphic').graphic;
                if (g.fill === 'bitmap' || g.fill === 'hatch' || (g.fill === 'gradient' && !g.fillGradient)) {
                    disqualified = true;
                    return;
                }

                const paint = resolveVectorPaint(g);
                if (paint.isInvisible) {
                    return;
                }

                const shapeTransform = combineDrawTransforms(
                    curTransform,
                    parseDrawTransform(getXmlAttr(node, 'draw:transform'))
                );
                retained.push({ node, tag: nodeTag, paint, transform: shapeTransform });
                visibleCount++;
                if (CURVE_OR_PATH_TAGS.has(nodeTag)) {
                    hasCurveOrPath = true;
                }
            }

            collect(groupEl, inheritedTransform);
            if (disqualified || visibleCount === 0 || (!hasCurveOrPath && visibleCount < 15)) {
                return null;
            }

            let minX = Infinity;
            let minY = Infinity;
            let maxX = -Infinity;
            let maxY = -Infinity;
            const prepared = [];

            for (const item of retained) {
                const { node, tag: nodeTag, paint, transform } = item;
                const shapeKind = nodeTag.replace('draw:', '');
                const txPx = transform ? mmToPx(transform.translateXMm || 0) : 0;
                const tyPx = transform ? mmToPx(transform.translateYMm || 0) : 0;

                if (shapeKind === 'line') {
                    const x1 = parseMeasureToPx(getXmlAttr(node, 'svg:x1')) + txPx;
                    const y1 = parseMeasureToPx(getXmlAttr(node, 'svg:y1')) + tyPx;
                    const x2 = parseMeasureToPx(getXmlAttr(node, 'svg:x2')) + txPx;
                    const y2 = parseMeasureToPx(getXmlAttr(node, 'svg:y2')) + tyPx;
                    minX = Math.min(minX, x1, x2);
                    minY = Math.min(minY, y1, y2);
                    maxX = Math.max(maxX, x1, x2);
                    maxY = Math.max(maxY, y1, y2);
                    prepared.push({ kind: 'line', x1, y1, x2, y2, paint });
                } else {
                    const xAttr = getXmlAttr(node, 'svg:x');
                    const yAttr = getXmlAttr(node, 'svg:y');
                    const wAttr = getXmlAttr(node, 'svg:width');
                    const hAttr = getXmlAttr(node, 'svg:height');
                    let childX = (xAttr ? parseMeasureToPx(xAttr) : 0) + txPx;
                    let childY = (yAttr ? parseMeasureToPx(yAttr) : 0) + tyPx;
                    let childW = wAttr ? parseMeasureToPx(wAttr) : 0;
                    let childH = hAttr ? parseMeasureToPx(hAttr) : 0;

                    if ((shapeKind === 'ellipse' || shapeKind === 'circle') && childW <= 0) {
                        const cxAttr = getXmlAttr(node, 'svg:cx');
                        const cyAttr = getXmlAttr(node, 'svg:cy');
                        const rxAttr = getXmlAttr(node, 'svg:rx') || getXmlAttr(node, 'svg:r');
                        const ryAttr = getXmlAttr(node, 'svg:ry') || getXmlAttr(node, 'svg:r');
                        if (cxAttr && rxAttr) {
                            const rxPx = parseMeasureToPx(rxAttr);
                            const ryPx = parseMeasureToPx(ryAttr || rxAttr);
                            const cxPx = parseMeasureToPx(cxAttr) + txPx;
                            const cyPx = parseMeasureToPx(cyAttr || cxAttr) + tyPx;
                            childX = cxPx - rxPx;
                            childY = cyPx - ryPx;
                            childW = rxPx * 2;
                            childH = ryPx * 2;
                        }
                    }

                    minX = Math.min(minX, childX);
                    minY = Math.min(minY, childY);
                    maxX = Math.max(maxX, childX + childW);
                    maxY = Math.max(maxY, childY + childH);
                    prepared.push({
                        kind: shapeKind,
                        childX,
                        childY,
                        childW,
                        childH,
                        viewBox: parseViewBoxArray(getXmlAttr(node, 'svg:viewBox')),
                        d: getXmlAttr(node, 'svg:d') || null,
                        points: getXmlAttr(node, 'draw:points') || null,
                        paint
                    });
                }
            }

            if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(maxX) || !Number.isFinite(maxY)) {
                return null;
            }

            const groupW = Math.max(maxX - minX, 1);
            const groupH = Math.max(maxY - minY, 1);
            const children = prepared.map((c) => {
                if (c.kind === 'line') {
                    return {
                        tag: 'line',
                        x1: roundMetric(c.x1 - minX, 2),
                        y1: roundMetric(c.y1 - minY, 2),
                        x2: roundMetric(c.x2 - minX, 2),
                        y2: roundMetric(c.y2 - minY, 2),
                        stroke: c.paint.stroke,
                        strokeWidth: c.paint.strokeWidth,
                        opacity: c.paint.opacity
                    };
                }
                return {
                    tag: c.kind,
                    dx: roundMetric(c.childX - minX, 2),
                    dy: roundMetric(c.childY - minY, 2),
                    w: roundMetric(c.childW, 2),
                    h: roundMetric(c.childH, 2),
                    viewBox: c.viewBox,
                    d: c.d,
                    points: c.points,
                    fill: c.paint.fill,
                    stroke: c.paint.stroke,
                    strokeWidth: c.paint.strokeWidth,
                    opacity: c.paint.opacity
                };
            });

            const pxToMmFactor = MM_PER_INCH / PX_PER_INCH;
            const xMm = roundMetric(minX * pxToMmFactor, 2);
            const yMm = roundMetric(minY * pxToMmFactor, 2);
            const widthMm = roundMetric(groupW * pxToMmFactor, 2);
            const heightMm = roundMetric(groupH * pxToMmFactor, 2);

            return {
                id: nextElemId('shp', pIdx),
                type: 'compositeSvg',
                x: roundMetric(minX, 2),
                y: roundMetric(minY, 2),
                width: roundMetric(groupW, 2),
                height: roundMetric(groupH, 2),
                left: roundMetric(minX, 2),
                top: roundMetric(minY, 2),
                xMm,
                yMm,
                widthMm,
                heightMm,
                xPt: roundMetric(mmToPt(xMm), 2),
                yPt: roundMetric(mmToPt(yMm), 2),
                widthPt: roundMetric(mmToPt(widthMm), 2),
                heightPt: roundMetric(mmToPt(heightMm), 2),
                zIndex: zCursor++,
                children
            };
        }

        function walkPageElement(el, groupTransform = null) {
            if (!el || el.nodeType !== 1) return;
            const tag = el.nodeName;

            if (tag === 'draw:g') {
                if (tryMergeBitmapStrokePair(el, groupTransform)) {
                    return;
                }
                const mergedPair = tryMergeFillStrokePair(el, groupTransform);
                if (mergedPair) {
                    shapes.push(mergedPair);
                    return;
                }
                const collapsed = tryCollapseVectorClipartGroup(el, groupTransform);
                if (collapsed) {
                    shapes.push(collapsed);
                    return;
                }
                const gTransform = combineDrawTransforms(groupTransform, parseDrawTransform(getXmlAttr(el, 'draw:transform')));
                for (const child of getDirectChildren(el)) {
                    walkPageElement(child, gTransform);
                }
                return;
            }

            if (tag === 'draw:frame') {
                const zIndex = zCursor++;
                const geom = computeBoxGeometry(el, groupTransform);
                const gStyleName = getXmlAttr(el, 'draw:style-name');
                const tStyleName = getXmlAttr(el, 'draw:text-style-name');
                const gRes = resolveStyle(gStyleName, 'graphic');
                const tRes = resolveStyle(tStyleName, 'paragraph');
                const combinedStyle = {
                    graphic: gRes.graphic,
                    paragraph: { ...gRes.paragraph, ...tRes.paragraph },
                    text: { ...gRes.text, ...tRes.text }
                };
                const g = combinedStyle.graphic;
                const fillColor = g.fill === 'solid' ? (g.fillColor || null) : null;
                const borderColor = (g.stroke && g.stroke !== 'none') ? (g.strokeColor || '#000000') : null;
                const borderWidthPt = (g.stroke && g.stroke !== 'none') ? (g.strokeWidthPt || 0) : 0;

                // B. Check <table:table> inside frame (in ODF, sibling <draw:image> alongside <table:table> is a fallback preview)
                const tableNode = getFirstDirectChild(el, 'table:table');

                // A. Embedded <draw:image> children (pick browser-supported fallback if multiple provided)
                const imgNodes = tableNode ? [] : getDirectChildren(el, 'draw:image');
                if (imgNodes.length > 0) {
                    let chosenAsset = null;
                    let chosenHref = null;
                    for (const imgN of imgNodes) {
                        const candHref = getXmlAttr(imgN, 'xlink:href');
                        if (isSyntheticOdgTablePreviewHref(candHref)) continue;
                        const candAsset = registerImageAsset(candHref);
                        if (candAsset && candAsset.supported) {
                            chosenAsset = candAsset;
                            chosenHref = candAsset.href;
                            break;
                        }
                        if (!chosenAsset && candAsset) {
                            chosenAsset = candAsset;
                            chosenHref = candAsset.href;
                        }
                    }
                    if (chosenHref) {
                        pushImagePlacement({
                            href: chosenHref,
                            sourceType: 'draw:image',
                            geom,
                            graphic: g,
                            zIndex
                        });
                    }
                }

                if (tableNode) {
                    const colNodes = getDirectChildren(tableNode, 'table:table-column');
                    const columns = colNodes.map((cn) => {
                        const cRes = resolveStyle(getXmlAttr(cn, 'table:style-name'), 'table-column');
                        const wMm = cRes.columnWidthMm || 0;
                        return { widthMm: wMm, widthPt: roundMetric(mmToPt(wMm), 2) };
                    });
                    const rowNodes = getDirectChildren(tableNode, 'table:table-row');
                    const rows = rowNodes.map((rn) => {
                        const rRes = resolveStyle(getXmlAttr(rn, 'table:style-name'), 'table-row');
                        const hMm = rRes.rowHeightMm || 0;
                        const cellNodes = getDirectChildren(rn, 'table:table-cell');
                        const cells = cellNodes.map((cellNode) => {
                            const cellStyle = resolveStyle(getXmlAttr(cellNode, 'table:style-name'), 'table-cell');
                            const cellParagraphs = extractParagraphsFromContainer(cellNode, {
                                paragraph: cellStyle.paragraph,
                                text: cellStyle.text
                            });
                            const borderTop = cellStyle.cell.borderTop !== undefined ? cellStyle.cell.borderTop : null;
                            const borderRight = cellStyle.cell.borderRight !== undefined ? cellStyle.cell.borderRight : null;
                            const borderBottom = cellStyle.cell.borderBottom !== undefined ? cellStyle.cell.borderBottom : null;
                            const borderLeft = cellStyle.cell.borderLeft !== undefined ? cellStyle.cell.borderLeft : null;
                            const visibleSide = [borderTop, borderBottom, borderLeft, borderRight].find((v) => isVisibleBorderValue(v));
                            let border = cellStyle.cell.border !== undefined ? cellStyle.cell.border : null;
                            if (visibleSide) {
                                border = isVisibleBorderValue(border) ? border : visibleSide;
                            } else if (
                                isExplicitNoneBorderValue(borderTop) &&
                                isExplicitNoneBorderValue(borderRight) &&
                                isExplicitNoneBorderValue(borderBottom) &&
                                isExplicitNoneBorderValue(borderLeft)
                            ) {
                                border = 'none';
                            }
                            return {
                                colSpan: parseInt(getXmlAttr(cellNode, 'table:number-columns-spanned') || '1', 10),
                                rowSpan: parseInt(getXmlAttr(cellNode, 'table:number-rows-spanned') || '1', 10),
                                backgroundColor: cellStyle.cell.backgroundColor || null,
                                border,
                                borderTop,
                                borderRight,
                                borderBottom,
                                borderLeft,
                                verticalAlign: cellStyle.cell.verticalAlign || 'top',
                                text: cellParagraphs.map((p) => p.text).join('\n'),
                                paragraphs: cellParagraphs
                            };
                        });
                        return {
                            heightMm: hMm,
                            heightPt: roundMetric(mmToPt(hMm), 2),
                            cells
                        };
                    });

                    const hasVisibleCellBorder = rows.some((row) =>
                        (row.cells || []).some((cell) =>
                            [cell.border, cell.borderTop, cell.borderRight, cell.borderBottom, cell.borderLeft]
                                .some((v) => isVisibleBorderValue(v))
                        )
                    );
                    const tableBorderless = computeTableBorderless(rows);
                    tables.push({
                        id: nextElemId('tbl', pIdx),
                        type: 'table',
                        ...geom,
                        opacity: g.opacity !== undefined ? g.opacity : 1,
                        backgroundColor: fillColor,
                        borderColor: hasVisibleCellBorder ? borderColor : null,
                        borderWidthPt: hasVisibleCellBorder ? borderWidthPt : 0,
                        borderless: tableBorderless,
                        zIndex,
                        columns,
                        rows
                    });
                }

                // C. <draw:text-box>
                const tbNode = getFirstDirectChild(el, 'draw:text-box');
                if (tbNode) {
                    const frameName = getXmlAttr(el, 'draw:name') || getXmlAttr(tbNode, 'draw:name');
                    const chainNextName = getXmlAttr(tbNode, 'draw:chain-next-name') || getXmlAttr(el, 'draw:chain-next-name');
                    const paragraphs = extractParagraphsFromContainer(tbNode, combinedStyle);
                    const fullText = paragraphs.map((p) => p.text).join('\n');
                    const hasVisibleText = fullText.trim().length > 0;
                    const hasVisibleBox = Boolean(fillColor || (borderColor && borderWidthPt > 0));

                    if (hasVisibleText || hasVisibleBox) {
                        const firstNonEmptyRun = paragraphs.flatMap((p) => p.runs)[0] || {};
                        const firstPara = paragraphs.find((p) => !p.isEmpty) || paragraphs[0] || {};
                        textBoxes.push({
                            id: nextElemId('tb', pIdx),
                            type: 'text-box',
                            name: frameName || null,
                            chainNextName: chainNextName || null,
                            ...geom,
                            zIndex,
                            opacity: g.opacity !== undefined ? g.opacity : 1,
                            fill: g.fill || 'none',
                            backgroundColor: fillColor,
                            borderColor,
                            borderWidthPt,
                            borderStyle: g.stroke || 'none',
                            padding: g.padding && Object.keys(g.padding).length > 0
                                ? g.padding
                                : { topMm: 1.25, rightMm: 2.5, bottomMm: 1.25, leftMm: 2.5, topPt: 3.54, rightPt: 7.09, bottomPt: 3.54, leftPt: 7.09 },
                            verticalAlign: g.verticalAlign || 'top',
                            horizontalAlign: g.horizontalAlign || firstPara.textAlign || 'left',
                            textAlign: firstPara.textAlign || g.horizontalAlign || 'left',
                            fontFamily: firstNonEmptyRun.fontFamily || combinedStyle.text.fontFamily || 'Liberation Sans',
                            fontGeneric: firstNonEmptyRun.fontGeneric || combinedStyle.text.fontGeneric || null,
                            fontWeight: firstNonEmptyRun.fontWeight !== undefined
                                ? firstNonEmptyRun.fontWeight
                                : (combinedStyle.text.fontWeight !== undefined
                                    ? combinedStyle.text.fontWeight
                                    : (Boolean(firstNonEmptyRun.bold || combinedStyle.text.bold) ? 'bold' : 'normal')),
                            fontSizePt: firstNonEmptyRun.fontSizePt || combinedStyle.text.fontSizePt || 12,
                            fontSize: firstNonEmptyRun.fontSize || combinedStyle.text.fontSize || 16,
                            bold: Boolean(firstNonEmptyRun.bold || combinedStyle.text.bold),
                            isBold: Boolean(firstNonEmptyRun.bold || combinedStyle.text.bold),
                            isItalic: Boolean(firstNonEmptyRun.italic || combinedStyle.text.italic),
                            underline: Boolean(firstNonEmptyRun.underline || combinedStyle.text.underline),
                            color: firstNonEmptyRun.color || combinedStyle.text.color || '#000000',
                            textShadow: g.boxShadow || combinedStyle.text.textShadow || '',
                            text: fullText,
                            paragraphs
                        });
                    }
                }

                // D. OLE / embedded objects fallback flag
                if (getFirstDirectChild(el, 'draw:object') || getFirstDirectChild(el, 'draw:object-ole')) {
                    complexVectorReasons.push('Embedded OLE/object in draw:frame');
                }
                return;
            }

            if (tag === 'draw:polygon' || tag === 'draw:polyline' || tag === 'draw:rect' || tag === 'draw:ellipse' || tag === 'draw:circle' || tag === 'draw:line') {
                const zIndex = zCursor++;
                const gStyleName = getXmlAttr(el, 'draw:style-name');
                const tStyleName = getXmlAttr(el, 'draw:text-style-name');
                const gRes = resolveStyle(gStyleName, 'graphic');
                const tRes = resolveStyle(tStyleName, 'paragraph');
                const g = gRes.graphic;

                // Handle bitmap-filled polygon / rect / ellipse as individual embedded image!
                if (tag !== 'draw:line' && tag !== 'draw:polyline' && g.fill === 'bitmap' && g.fillImageName && fillImageMap[g.fillImageName]) {
                    const geom = computeBoxGeometry(el, groupTransform);
                    const href = fillImageMap[g.fillImageName];
                    const { clipPolygon, clipShape } = buildBitmapClipMetadata(el, tag);
                    const paint = resolveVectorPaint(g);
                    pushImagePlacement({
                        href,
                        sourceType: 'bitmap-fill',
                        geom,
                        graphic: g,
                        zIndex,
                        clipPolygon,
                        clipShape,
                        clipStrokeColor: paint.stroke !== 'none' ? paint.stroke : null,
                        clipStrokeWidthPx: paint.stroke !== 'none' ? paint.strokeWidth : 0,
                        clipStrokeWidthPt: paint.stroke !== 'none' ? roundMetric(g.strokeWidthPt || 0, 2) : 0
                    });
                    return;
                }

                const shapeKind = tag.replace('draw:', '');
                let geom;
                let extra = {};
                if (shapeKind === 'line') {
                    const x1Mm = roundMetric(parseMeasureToMm(getXmlAttr(el, 'svg:x1'), 0), 2);
                    const y1Mm = roundMetric(parseMeasureToMm(getXmlAttr(el, 'svg:y1'), 0), 2);
                    const x2Mm = roundMetric(parseMeasureToMm(getXmlAttr(el, 'svg:x2'), 0), 2);
                    const y2Mm = roundMetric(parseMeasureToMm(getXmlAttr(el, 'svg:y2'), 0), 2);
                    const minX = roundMetric(Math.min(x1Mm, x2Mm), 2);
                    const minY = roundMetric(Math.min(y1Mm, y2Mm), 2);
                    const wMm = roundMetric(Math.abs(x2Mm - x1Mm), 2);
                    const hMm = roundMetric(Math.abs(y2Mm - y1Mm), 2);
                    geom = {
                        xMm: minX, yMm: minY, widthMm: wMm, heightMm: hMm,
                        xPt: roundMetric(mmToPt(minX), 2), yPt: roundMetric(mmToPt(minY), 2),
                        widthPt: roundMetric(mmToPt(wMm), 2), heightPt: roundMetric(mmToPt(hMm), 2),
                        left: roundMetric(mmToPx(minX), 1), top: roundMetric(mmToPx(minY), 1),
                        width: roundMetric(mmToPx(wMm), 1), height: roundMetric(mmToPx(hMm), 1),
                        rotationDeg: groupTransform ? groupTransform.rotationDeg : 0,
                        transform: getXmlAttr(el, 'draw:transform')
                    };
                    extra = {
                        x1Mm, y1Mm, x2Mm, y2Mm,
                        x1Pt: roundMetric(mmToPt(x1Mm), 2), y1Pt: roundMetric(mmToPt(y1Mm), 2),
                        x2Pt: roundMetric(mmToPt(x2Mm), 2), y2Pt: roundMetric(mmToPt(y2Mm), 2),
                        markerStart: g.markerStart || null,
                        markerEnd: g.markerEnd || null
                    };
                } else {
                    geom = computeBoxGeometry(el, groupTransform);
                    if (shapeKind === 'ellipse' || shapeKind === 'circle') {
                        const cxAttr = getXmlAttr(el, 'svg:cx');
                        const cyAttr = getXmlAttr(el, 'svg:cy');
                        const rxAttr = getXmlAttr(el, 'svg:rx') || getXmlAttr(el, 'svg:r');
                        const ryAttr = getXmlAttr(el, 'svg:ry') || getXmlAttr(el, 'svg:r');
                        if (!geom.widthMm && cxAttr && rxAttr) {
                            const rxMm = parseMeasureToMm(rxAttr, 0);
                            const ryMm = parseMeasureToMm(ryAttr || rxAttr, 0);
                            const cxMm = parseMeasureToMm(cxAttr, 0);
                            const cyMm = parseMeasureToMm(cyAttr || cxAttr, 0);
                            geom.xMm = roundMetric(cxMm - rxMm, 2);
                            geom.yMm = roundMetric(cyMm - ryMm, 2);
                            geom.widthMm = roundMetric(rxMm * 2, 2);
                            geom.heightMm = roundMetric(ryMm * 2, 2);
                            geom.xPt = roundMetric(mmToPt(geom.xMm), 2);
                            geom.yPt = roundMetric(mmToPt(geom.yMm), 2);
                            geom.widthPt = roundMetric(mmToPt(geom.widthMm), 2);
                            geom.heightPt = roundMetric(mmToPt(geom.heightMm), 2);
                        }
                        extra.drawKind = getXmlAttr(el, 'draw:kind') || 'full';
                    } else if (shapeKind === 'rect') {
                        const cr = getXmlAttr(el, 'draw:corner-radius');
                        const rxAttr = getXmlAttr(el, 'svg:rx');
                        const ryAttr = getXmlAttr(el, 'svg:ry');
                        const crMm = cr ? parseMeasureToMm(cr, 0) : 0;
                        const rxAttrMm = rxAttr ? parseMeasureToMm(rxAttr, 0) : 0;
                        const ryAttrMm = ryAttr ? parseMeasureToMm(ryAttr, 0) : 0;
                        if (crMm > 0) {
                            extra.cornerRadiusMm = roundMetric(crMm, 2);
                            extra.cornerRadiusPt = parseMeasureToPt(cr, 0);
                        }
                        const effRxMm = rxAttrMm > 0 ? rxAttrMm : crMm;
                        const effRyMm = ryAttrMm > 0 ? ryAttrMm : (rxAttrMm > 0 ? rxAttrMm : crMm);
                        const rxPx = roundMetric(mmToPx(effRxMm), 2);
                        const ryPx = roundMetric(mmToPx(effRyMm), 2);
                        if (rxPx > 0 || ryPx > 0) {
                            extra.rx = rxPx;
                            extra.ry = ryPx;
                            extra.cornerRadiusPx = Math.max(rxPx, ryPx);
                        }
                    } else if (shapeKind === 'polygon' || shapeKind === 'polyline') {
                        extra.viewBox = parseViewBox(getXmlAttr(el, 'svg:viewBox'));
                        extra.points = parseSvgPoints(getXmlAttr(el, 'draw:points'));
                    }
                }

                const combinedStyle = {
                    graphic: g,
                    paragraph: { ...gRes.paragraph, ...tRes.paragraph },
                    text: { ...gRes.text, ...tRes.text }
                };
                const shapeParagraphs = extractParagraphsFromContainer(el, combinedStyle);
                const shapeText = shapeParagraphs.map((p) => p.text).join('\n').trim();

                if (g.fill === 'hatch' || (g.fill === 'gradient' && !g.fillGradient)) {
                    complexVectorReasons.push(`Unmapped ${g.fill} fill on ${tag}`);
                }

                shapes.push({
                    id: nextElemId('shp', pIdx),
                    type: 'shape',
                    kind: shapeKind,
                    ...geom,
                    ...extra,
                    fill: g.fill || 'none',
                    fillColor: g.fill === 'solid'
                        ? (g.fillColor || null)
                        : (g.fill === 'gradient' && g.fillGradient ? (g.fillGradient.startColor || null) : null),
                    fillGradient: g.fill === 'gradient' ? (g.fillGradient || null) : null,
                    strokeStyle: g.stroke || 'none',
                    strokeColor: (g.stroke && g.stroke !== 'none') ? (g.strokeColor || '#000000') : null,
                    strokeWidthMm: (g.stroke && g.stroke !== 'none') ? (g.strokeWidthMm || 0) : 0,
                    strokeWidthPt: (g.stroke && g.stroke !== 'none') ? (g.strokeWidthPt || 0) : 0,
                    opacity: g.opacity !== undefined ? g.opacity : 1,
                    zIndex,
                    text: shapeText || null,
                    paragraphs: shapeText ? shapeParagraphs : null
                });
                return;
            }

            if (tag === 'draw:path') {
                const gStyleName = getXmlAttr(el, 'draw:style-name');
                const tStyleName = getXmlAttr(el, 'draw:text-style-name');
                const gRes = resolveStyle(gStyleName, 'graphic');
                const tRes = resolveStyle(tStyleName, 'paragraph');
                const g = gRes.graphic;
                const geom = computeBoxGeometry(el, groupTransform);

                if (g.fill === 'bitmap' && g.fillImageName && fillImageMap[g.fillImageName]) {
                    pushImagePlacement({
                        href: fillImageMap[g.fillImageName],
                        sourceType: 'bitmap-fill',
                        geom,
                        graphic: g,
                        zIndex: zCursor++
                    });
                    return;
                }

                const dAttr = getXmlAttr(el, 'svg:d');
                if (dAttr && dAttr.trim() && g.fill !== 'hatch' && g.fill !== 'bitmap' && (g.fill !== 'gradient' || Boolean(g.fillGradient))) {
                    const paint = resolveVectorPaint(g);
                    if (paint.isInvisible) {
                        return;
                    }
                    const xPx = roundMetric(mmToPx(geom.xMm), 2);
                    const yPx = roundMetric(mmToPx(geom.yMm), 2);
                    const wPx = roundMetric(Math.max(mmToPx(geom.widthMm), 1), 2);
                    const hPx = roundMetric(Math.max(mmToPx(geom.heightMm), 1), 2);
                    const pathStats = analyzeSvgPathDegeneracy(dAttr);
                    const hasFill = Boolean((paint.fill && paint.fill !== 'none') || paint.fillGradient);
                    const hasStroke = Boolean(paint.stroke && paint.stroke !== 'none' && Number(paint.strokeWidth) > 0);
                    const isDegeneratePath = hasFill && !hasStroke && pathStats.isZeroArea;
                    const pageWpx = mmToPx(layout.widthMm || 210);
                    const pageHpx = mmToPx(layout.heightMm || 297);
                    const isOffCanvasRunaway = (xPx > pageWpx * 1.25)
                        || (yPx < -pageHpx * 0.25)
                        || ((xPx + wPx) < -pageWpx * 0.25)
                        || (yPx > pageHpx * 1.25);
                    shapes.push({
                        id: nextElemId('shp', pIdx),
                        ...geom,
                        type: 'path',
                        x: xPx,
                        y: yPx,
                        width: wPx,
                        height: hPx,
                        viewBox: parseViewBoxArray(getXmlAttr(el, 'svg:viewBox')),
                        d: dAttr.trim(),
                        fill: paint.fill,
                        fillGradient: paint.fillGradient || null,
                        stroke: paint.stroke,
                        strokeWidth: paint.strokeWidth,
                        opacity: paint.opacity,
                        zIndex: zCursor++,
                        ...(isDegeneratePath ? { degeneratePath: true } : {}),
                        ...(isOffCanvasRunaway ? { offCanvasRunaway: true } : {})
                    });
                    return;
                }

                const shapeParagraphs = extractParagraphsFromContainer(el, {
                    graphic: g,
                    paragraph: { ...gRes.paragraph, ...tRes.paragraph },
                    text: { ...gRes.text, ...tRes.text }
                });
                const shapeText = shapeParagraphs.map((p) => p.text).join('\n').trim();
                if (geom.width > 2 || geom.height > 2 || shapeText) {
                    const reasonLabel = (g.fill === 'gradient' || g.fill === 'hatch')
                        ? `Unmapped ${g.fill} fill on draw:path`
                        : 'draw:path (path)';
                    complexVectorReasons.push(reasonLabel);
                    customShapes.push({
                        id: nextElemId('cshp', pIdx),
                        type: 'custom-shape',
                        tag,
                        shapeType: 'path',
                        enhancedPath: dAttr || null,
                        ...geom,
                        fill: g.fill || 'none',
                        fillColor: g.fill === 'solid' ? (g.fillColor || null) : null,
                        strokeColor: (g.stroke && g.stroke !== 'none') ? (g.strokeColor || '#000000') : null,
                        strokeWidthPt: (g.stroke && g.stroke !== 'none') ? (g.strokeWidthPt || 0) : 0,
                        opacity: g.opacity !== undefined ? g.opacity : 1,
                        zIndex: zCursor++,
                        text: shapeText || null,
                        paragraphs: shapeText ? shapeParagraphs : null,
                        isComplexVector: true
                    });
                }
                return;
            }

            if (tag === 'draw:custom-shape') {
                const geom = computeBoxGeometry(el, groupTransform);
                const gStyleName = getXmlAttr(el, 'draw:style-name');
                const tStyleName = getXmlAttr(el, 'draw:text-style-name');
                const gRes = resolveStyle(gStyleName, 'graphic');
                const tRes = resolveStyle(tStyleName, 'paragraph');
                const g = gRes.graphic;

                const enhGeom = getFirstDirectChild(el, 'draw:enhanced-geometry');
                const shapeType = (enhGeom && getXmlAttr(enhGeom, 'draw:type')) || 'custom-shape';
                const enhancedPath = (enhGeom && getXmlAttr(enhGeom, 'draw:enhanced-path')) || getXmlAttr(el, 'svg:d') || null;

                // Extract bitmap-filled custom-shapes cleanly as separate bitmap-fill images without flattening the page
                if (g.fill === 'bitmap' && g.fillImageName && fillImageMap[g.fillImageName]) {
                    const zIndex = zCursor++;
                    pushImagePlacement({
                        href: fillImageMap[g.fillImageName],
                        sourceType: 'bitmap-fill',
                        geom,
                        graphic: g,
                        zIndex,
                        clipShape: shapeType !== 'rectangle' ? shapeType : null
                    });
                    return;
                }

                const shapeParagraphs = extractParagraphsFromContainer(el, {
                    graphic: g,
                    paragraph: { ...gRes.paragraph, ...tRes.paragraph },
                    text: { ...gRes.text, ...tRes.text }
                });
                const shapeText = shapeParagraphs.map((p) => p.text).join('\n').trim();

                if (g.fill !== 'bitmap' && g.fill !== 'hatch' && (g.fill !== 'gradient' || Boolean(g.fillGradient))) {
                    const paint = resolveVectorPaint(g);
                    if (paint.isInvisible && !shapeText) {
                        return;
                    }
                    const decoded = decodeEnhancedGeometry(el, geom, paint);
                    if (decoded) {
                        const xPx = roundMetric(mmToPx(geom.xMm), 2);
                        const yPx = roundMetric(mmToPx(geom.yMm), 2);
                        const wPx = roundMetric(Math.max(mmToPx(geom.widthMm), 1), 2);
                        const hPx = roundMetric(Math.max(mmToPx(geom.heightMm), 1), 2);
                        const firstSp = decoded.subpaths[0];
                        const isUniform = decoded.subpaths.every((sp) => (
                            sp.fill === firstSp.fill &&
                            sp.stroke === firstSp.stroke &&
                            sp.strokeWidth === firstSp.strokeWidth &&
                            sp.opacity === firstSp.opacity
                        ));

                        const shapeObj = {
                            id: nextElemId('shp', pIdx),
                            ...geom,
                            type: 'path',
                            x: xPx,
                            y: yPx,
                            width: wPx,
                            height: hPx,
                            viewBox: decoded.viewBox,
                            flipX: decoded.flipX,
                            flipY: decoded.flipY,
                            fill: isUniform ? firstSp.fill : paint.fill,
                            fillGradient: paint.fillGradient || null,
                            stroke: isUniform ? firstSp.stroke : paint.stroke,
                            strokeWidth: isUniform ? firstSp.strokeWidth : paint.strokeWidth,
                            opacity: isUniform ? firstSp.opacity : paint.opacity,
                            zIndex: zCursor++,
                            text: shapeText || null,
                            paragraphs: shapeText ? shapeParagraphs : null
                        };
                        if (isUniform) {
                            shapeObj.d = decoded.subpaths.map((sp) => sp.d).join(' ');
                        } else {
                            shapeObj.subpaths = decoded.subpaths;
                        }
                        shapes.push(shapeObj);
                        return;
                    }
                }

                if (geom.width > 2 || geom.height > 2 || shapeText) {
                    const zIndex = zCursor++;
                    complexVectorReasons.push(`${tag}${shapeType ? ` (${shapeType})` : ''}`);
                    customShapes.push({
                        id: nextElemId('cshp', pIdx),
                        type: 'custom-shape',
                        tag,
                        shapeType,
                        enhancedPath,
                        ...geom,
                        fill: g.fill || 'none',
                        fillColor: g.fill === 'solid' ? (g.fillColor || null) : null,
                        strokeColor: (g.stroke && g.stroke !== 'none') ? (g.strokeColor || '#000000') : null,
                        strokeWidthPt: (g.stroke && g.stroke !== 'none') ? (g.strokeWidthPt || 0) : 0,
                        opacity: g.opacity !== undefined ? g.opacity : 1,
                        zIndex,
                        text: shapeText || null,
                        paragraphs: shapeText ? shapeParagraphs : null,
                        isComplexVector: true
                    });
                }
                return;
            }

            if (tag === 'draw:connector') {
                const geom = computeBoxGeometry(el, groupTransform);
                const gStyleName = getXmlAttr(el, 'draw:style-name');
                const tStyleName = getXmlAttr(el, 'draw:text-style-name');
                const gRes = resolveStyle(gStyleName, 'graphic');
                const tRes = resolveStyle(tStyleName, 'paragraph');
                const g = gRes.graphic;
                const paint = resolveVectorPaint(g);
                const shapeParagraphs = extractParagraphsFromContainer(el, {
                    graphic: g,
                    paragraph: { ...gRes.paragraph, ...tRes.paragraph },
                    text: { ...gRes.text, ...tRes.text }
                });
                const shapeText = shapeParagraphs.map((p) => p.text).join('\n').trim();
                const dAttr = getXmlAttr(el, 'svg:d');

                if (paint.stroke !== 'none' && paint.strokeWidth > 0) {
                    if (dAttr && dAttr.trim()) {
                        const xPx = roundMetric(mmToPx(geom.xMm), 2);
                        const yPx = roundMetric(mmToPx(geom.yMm), 2);
                        const wPx = roundMetric(Math.max(mmToPx(geom.widthMm), 1), 2);
                        const hPx = roundMetric(Math.max(mmToPx(geom.heightMm), 1), 2);
                        const viewBox = parseViewBoxArray(getXmlAttr(el, 'svg:viewBox')) || [0, 0, wPx, hPx];
                        shapes.push({
                            id: nextElemId('shp', pIdx),
                            ...geom,
                            type: 'path',
                            x: xPx,
                            y: yPx,
                            width: wPx,
                            height: hPx,
                            viewBox,
                            d: dAttr.trim(),
                            fill: 'none',
                            stroke: paint.stroke,
                            strokeWidth: paint.strokeWidth,
                            opacity: paint.opacity,
                            markerStart: g.markerStart || null,
                            markerEnd: g.markerEnd || null,
                            zIndex: zCursor++,
                            text: shapeText || null,
                            paragraphs: shapeText ? shapeParagraphs : null
                        });
                        return;
                    }

                    const x1Attr = getXmlAttr(el, 'svg:x1');
                    const y1Attr = getXmlAttr(el, 'svg:y1');
                    const x2Attr = getXmlAttr(el, 'svg:x2');
                    const y2Attr = getXmlAttr(el, 'svg:y2');
                    if (x1Attr && y1Attr && x2Attr && y2Attr) {
                        const txMm = groupTransform ? (groupTransform.translateXMm || 0) : 0;
                        const tyMm = groupTransform ? (groupTransform.translateYMm || 0) : 0;
                        const x1Mm = roundMetric(parseMeasureToMm(x1Attr, 0) + txMm, 2);
                        const y1Mm = roundMetric(parseMeasureToMm(y1Attr, 0) + tyMm, 2);
                        const x2Mm = roundMetric(parseMeasureToMm(x2Attr, 0) + txMm, 2);
                        const y2Mm = roundMetric(parseMeasureToMm(y2Attr, 0) + tyMm, 2);
                        const minX = roundMetric(Math.min(x1Mm, x2Mm), 2);
                        const minY = roundMetric(Math.min(y1Mm, y2Mm), 2);
                        const wMm = roundMetric(Math.abs(x2Mm - x1Mm), 2);
                        const hMm = roundMetric(Math.abs(y2Mm - y1Mm), 2);
                        shapes.push({
                            id: nextElemId('shp', pIdx),
                            type: 'shape',
                            kind: 'line',
                            xMm: minX,
                            yMm: minY,
                            widthMm: wMm,
                            heightMm: hMm,
                            xPt: roundMetric(mmToPt(minX), 2),
                            yPt: roundMetric(mmToPt(minY), 2),
                            widthPt: roundMetric(mmToPt(wMm), 2),
                            heightPt: roundMetric(mmToPt(hMm), 2),
                            left: roundMetric(mmToPx(minX), 1),
                            top: roundMetric(mmToPx(minY), 1),
                            width: roundMetric(mmToPx(wMm), 1),
                            height: roundMetric(mmToPx(hMm), 1),
                            rotationDeg: groupTransform ? groupTransform.rotationDeg : 0,
                            transform: getXmlAttr(el, 'draw:transform'),
                            x1Mm,
                            y1Mm,
                            x2Mm,
                            y2Mm,
                            x1Pt: roundMetric(mmToPt(x1Mm), 2),
                            y1Pt: roundMetric(mmToPt(y1Mm), 2),
                            x2Pt: roundMetric(mmToPt(x2Mm), 2),
                            y2Pt: roundMetric(mmToPt(y2Mm), 2),
                            markerStart: g.markerStart || null,
                            markerEnd: g.markerEnd || null,
                            fill: 'none',
                            fillColor: null,
                            fillGradient: null,
                            strokeStyle: g.stroke || 'solid',
                            strokeColor: paint.stroke,
                            strokeWidthMm: g.strokeWidthMm || 0,
                            strokeWidthPt: g.strokeWidthPt || 0,
                            opacity: paint.opacity,
                            zIndex: zCursor++,
                            text: shapeText || null,
                            paragraphs: shapeText ? shapeParagraphs : null
                        });
                        return;
                    }
                }

                if (paint.isInvisible && !shapeText) {
                    return;
                }

                if (geom.width > 2 || geom.height > 2 || shapeText) {
                    complexVectorReasons.push(`${tag} (connector)`);
                    customShapes.push({
                        id: nextElemId('cshp', pIdx),
                        type: 'custom-shape',
                        tag,
                        shapeType: 'connector',
                        enhancedPath: dAttr || null,
                        ...geom,
                        fill: g.fill || 'none',
                        fillColor: g.fill === 'solid' ? (g.fillColor || null) : null,
                        strokeColor: (g.stroke && g.stroke !== 'none') ? (g.strokeColor || '#000000') : null,
                        strokeWidthPt: (g.stroke && g.stroke !== 'none') ? (g.strokeWidthPt || 0) : 0,
                        opacity: g.opacity !== undefined ? g.opacity : 1,
                        zIndex: zCursor++,
                        text: shapeText || null,
                        paragraphs: shapeText ? shapeParagraphs : null,
                        isComplexVector: true
                    });
                }
            }
        }

        for (const child of getDirectChildren(pageNode)) {
            walkPageElement(child, null);
        }

        const dedupedTextBoxes = deduplicateShadowFrames(textBoxes);
        deduplicateLinkedColumnTextBoxes(dedupedTextBoxes, shapes, tables, layout.heightMm, pIdx);
        const normalizedPageText = dedupedTextBoxes
            .map((tb) => (tb.text || '').replace(/\s+/g, ' ').trim())
            .filter(Boolean)
            .join(' ');

        let duplicateTextOfPageIndex = null;
        if (normalizedPageText.length > 0 && images.length === 0 && shapes.length === 0 && customShapes.length === 0) {
            const matchIdx = seenNormalizedPageTexts.findIndex((t) => t === normalizedPageText);
            if (matchIdx !== -1) {
                duplicateTextOfPageIndex = matchIdx;
            }
        }
        seenNormalizedPageTexts.push(normalizedPageText);

        structuredPages.push({
            pageIndex: pIdx,
            name: pageName,
            masterPageName: masterPageName || null,
            widthMm: layout.widthMm,
            heightMm: layout.heightMm,
            widthPt: layout.widthPt,
            heightPt: layout.heightPt,
            orientation: layout.orientation,
            margins: layout.margins,
            backgroundColor,
            hasComplexVectors: complexVectorReasons.length > 0,
            complexVectorReasons,
            duplicateTextOfPageIndex,
            textBoxes: dedupedTextBoxes,
            images,
            shapes,
            tables,
            customShapes
        });
    }

    const totalTextBoxes = structuredPages.reduce((sum, p) => sum + p.textBoxes.length, 0);
    const totalImages = structuredPages.reduce((sum, p) => sum + p.images.length, 0);
    const totalShapes = structuredPages.reduce((sum, p) => sum + p.shapes.length, 0);
    const totalTables = structuredPages.reduce((sum, p) => sum + p.tables.length, 0);
    const totalCustomShapes = structuredPages.reduce((sum, p) => sum + p.customShapes.length, 0);
    const unsupportedImageCount = Object.values(imagesMap).filter((img) => !img.supported).length;
    const duplicateStoryPages = structuredPages
        .filter((p) => p.duplicateTextOfPageIndex !== null)
        .map((p) => ({
            pageIndex: p.pageIndex,
            matchesPageIndex: p.duplicateTextOfPageIndex,
            hasImages: p.images.length > 0,
            hasShapes: p.shapes.length > 0 || p.customShapes.length > 0
        }));

    return {
        odgVersion: 2,
        images: imagesMap,
        structuredPages,
        extractedImages,
        stats: {
            odgPageCount: structuredPages.length,
            extractedTextBoxCount: totalTextBoxes,
            extractedImageCount: totalImages,
            uniqueImageCount: Object.keys(imagesMap).length,
            unsupportedImageCount,
            shapeCount: totalShapes,
            tableCount: totalTables,
            customShapeCount: totalCustomShapes,
            duplicateStoryPages
        }
    };
}

const monitor = createMonitor({
    resolveLibreOfficePath,
    loadRecentBlocked,
    workerCount: WORKER_COUNT,
    ports: { publicPort: PORT, monitorPort: MONITOR_PORT }
});

// Persistent lifetime .pub conversion stats (stored on persistent disk beside server.js, never in os.tmpdir())
const STATS_FILE = process.env.STATS_FILE || path.join(__dirname, 'conversion-stats.json');
const STATS_SAVE_DEBOUNCE_MS = 5000;

let conversionStats = {
    lifetimeConverted: 0,
    sessionConverted: 0,
    firstTrackedAt: new Date().toISOString()
};
let statsDirty = false;
let statsSaveTimer = null;

function syncConversionStatsToMonitor() {
    const snapshot = monitor && typeof monitor.getSnapshotState === 'function' ? monitor.getSnapshotState() : null;
    if (!snapshot || !snapshot.stats || typeof snapshot.stats !== 'object') return;
    snapshot.stats.lifetimeConverted = conversionStats.lifetimeConverted;
    snapshot.stats.sessionConverted = conversionStats.sessionConverted;
    snapshot.stats.firstTrackedAt = conversionStats.firstTrackedAt;
}

function loadConversionStats(filePath = STATS_FILE) {
    if (statsSaveTimer) {
        clearTimeout(statsSaveTimer);
        statsSaveTimer = null;
    }
    statsDirty = false;
    conversionStats.sessionConverted = 0;

    if (!fs.existsSync(filePath)) {
        conversionStats.lifetimeConverted = 0;
        conversionStats.firstTrackedAt = new Date().toISOString();
        console.log(`[Stats] No existing conversion stats file at ${filePath}; starting lifetimeConverted at 0.`);
        syncConversionStatsToMonitor();
        return { ...conversionStats };
    }

    try {
        const raw = fs.readFileSync(filePath, 'utf8');
        const data = JSON.parse(raw);
        const rawLifetime = data && typeof data === 'object' ? data.lifetimeConverted : undefined;
        const parsedLifetime = typeof rawLifetime === 'number'
            ? rawLifetime
            : (typeof rawLifetime === 'string' && rawLifetime.trim() !== '' ? Number(rawLifetime) : NaN);
        if (!Number.isFinite(parsedLifetime) || parsedLifetime < 0) {
            throw new Error('Invalid lifetimeConverted value');
        }
        conversionStats.lifetimeConverted = Math.floor(parsedLifetime);
        conversionStats.firstTrackedAt = (typeof data.firstTrackedAt === 'string' && data.firstTrackedAt.trim())
            ? data.firstTrackedAt.trim()
            : new Date().toISOString();
        console.log(`[Stats] Loaded lifetimeConverted=${conversionStats.lifetimeConverted} from ${filePath}.`);
    } catch (err) {
        console.warn(`[Stats] Failed to load conversion stats from ${filePath} (${err.message}); falling back to 0.`);
        conversionStats.lifetimeConverted = 0;
        conversionStats.firstTrackedAt = new Date().toISOString();
    }

    syncConversionStatsToMonitor();
    return { ...conversionStats };
}

function flushConversionStatsSync({ forceIfMissing = false, filePath = STATS_FILE } = {}) {
    if (statsSaveTimer) {
        clearTimeout(statsSaveTimer);
        statsSaveTimer = null;
    }

    const shouldWrite = statsDirty || (forceIfMissing && conversionStats.lifetimeConverted > 0 && !fs.existsSync(filePath));
    if (!shouldWrite) {
        return false;
    }

    const payload = {
        lifetimeConverted: conversionStats.lifetimeConverted,
        firstTrackedAt: conversionStats.firstTrackedAt,
        updatedAt: new Date().toISOString()
    };
    const tmpPath = `${filePath}.tmp`;

    try {
        fs.mkdirSync(path.dirname(filePath), { recursive: true });
        fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
        fs.renameSync(tmpPath, filePath);
        statsDirty = false;
        return true;
    } catch (err) {
        console.warn(`[Stats] Failed to persist conversion stats to ${filePath}: ${err.message}`);
        try {
            if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
        } catch {}
        return false;
    }
}

function scheduleSaveConversionStats(filePath = STATS_FILE) {
    statsDirty = true;
    if (statsSaveTimer) return;
    statsSaveTimer = setTimeout(() => {
        statsSaveTimer = null;
        flushConversionStatsSync({ filePath });
    }, STATS_SAVE_DEBOUNCE_MS);
    if (typeof statsSaveTimer.unref === 'function') {
        statsSaveTimer.unref();
    }
}

function recordPubConversionSuccess(filePath = STATS_FILE) {
    conversionStats.lifetimeConverted += 1;
    conversionStats.sessionConverted += 1;
    syncConversionStatsToMonitor();
    scheduleSaveConversionStats(filePath);
    return { ...conversionStats };
}

function getConversionStats() {
    return { ...conversionStats, statsDirty };
}

loadConversionStats();

// Mount monitoring API and dashboard strictly on the private LAN monitorApp (MONITOR_PORT)
monitor.registerRoutes(monitorApp);
monitorApp.get(['/', '/monitor'], (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Minimal health response on public port root; never expose filenames, logs, or dashboard via quick tunnel
app.get('/', (req, res) => {
    res.status(200).json({ ok: true });
});

function getClientIp(req) {
    const cfIp = req && req.headers ? req.headers['cf-connecting-ip'] : '';
    if (cfIp && String(cfIp).trim()) {
        return String(cfIp).split(',')[0].trim();
    }
    const xff = req && req.headers ? req.headers['x-forwarded-for'] : '';
    if (xff && String(xff).trim()) {
        return String(xff).split(',')[0].trim();
    }
    const remoteAddr = req && req.socket && req.socket.remoteAddress
        ? String(req.socket.remoteAddress).trim()
        : '';
    return remoteAddr || 'unknown';
}

const ipInFlight = new Map();

function getIpInFlightCount(ip) {
    return ipInFlight.get(ip) || 0;
}

function incrementIpInFlight(ip) {
    const next = (ipInFlight.get(ip) || 0) + 1;
    ipInFlight.set(ip, next);
    return next;
}

function decrementIpInFlight(ip) {
    const current = ipInFlight.get(ip) || 0;
    if (current <= 1) {
        ipInFlight.delete(ip);
    } else {
        ipInFlight.set(ip, current - 1);
    }
}

/**
 * Resolve the expected LibreOffice output file inside outDir using the input file's
 * basename WITHOUT extension (path.parse(inputPath).name + targetExt), falling back
 * to a case-insensitive extension scan inside outDir.
 */
function resolveConvertedOutputPath(outDir, inputPath, targetExt) {
    const normalizedExt = targetExt.startsWith('.') ? targetExt.toLowerCase() : `.${targetExt.toLowerCase()}`;
    const expectedPath = path.join(outDir, `${path.parse(inputPath).name}${normalizedExt}`);
    if (fs.existsSync(expectedPath)) {
        return expectedPath;
    }
    if (!fs.existsSync(outDir)) return null;
    const match = fs.readdirSync(outDir).find((f) => f.toLowerCase().endsWith(normalizedExt));
    return match ? path.join(outDir, match) : null;
}

function tryQuarantineUpload({ req, res, job, tempFilePath, originalName, endpoint, includeStructuredFields, clientIp }) {
    const screen = screenFilename(originalName);
    if (!screen.blocked) return false;

    const resolvedIp = clientIp || req._clientIp || getClientIp(req);
    const action = screen.action === 'quarantine' ? 'quarantine' : 'delete';
    const record = action === 'quarantine'
        ? quarantineFile({
            tempFilePath,
            originalName,
            endpoint,
            sizeBytes: req.file.size,
            matchResult: screen,
            clientIp: resolvedIp
        })
        : rejectAndDeleteFile({
            tempFilePath,
            originalName,
            endpoint,
            sizeBytes: req.file.size,
            matchResult: screen,
            clientIp: resolvedIp
        });

    const noticePdf = buildQuarantineNoticePdf({
        quarantineId: record.quarantineId,
        originalName,
        category: screen.category,
        contactEmail: screen.contactEmail,
        timestamp: record.timestamp,
        action,
        fileDeleted: Boolean(record.fileDeleted)
    });

    monitor.quarantineJob(job.id, {
        ...record,
        action,
        fileDeleted: Boolean(record.fileDeleted),
        pdfSizeBytes: noticePdf.length
    });

    const payload = {
        title: action === 'quarantine' ? 'Document Quarantined' : 'Document Rejected',
        pdfData: noticePdf.toString('base64')
    };
    if (includeStructuredFields) {
        payload.odgVersion = null;
        payload.odgStatus = 'skipped';
        payload.odgPageCount = 0;
        payload.pdfPageCount = 1;
        payload.extractedTextBoxCount = 0;
        payload.extractedImageCount = 0;
        payload.uniqueImageCount = 0;
        payload.pageCountMismatch = false;
        payload.duplicateStoryPages = [];
        payload.odgError = action === 'quarantine'
            ? 'Document quarantined before conversion'
            : 'Document rejected and deleted before conversion';
        payload.images = null;
        payload.structuredPages = null;
        payload.extractedImages = null;
    }
    res.json(payload);
    return true;
}

function cleanupPaths(...targets) {
    for (const target of targets) {
        if (!target || !fs.existsSync(target)) continue;
        try {
            const stat = fs.statSync(target);
            if (stat.isDirectory()) {
                fs.rmSync(target, { recursive: true, force: true });
            } else {
                fs.unlinkSync(target);
            }
        } catch (e) {}
    }
}

function formatExecDetails(err) {
    if (!err) return '';
    return [err.stderr, err.stdout, err.stack || err.message]
        .filter((part) => part && String(part).trim())
        .map((part) => String(part).trim())
        .join('\n\n');
}

/**
 * Shared upload middleware enforcing per-IP inflight limits (429), queue backpressure (503),
 * file size limits (413), and graceful cleanup on premature disconnects / aborted upload streams.
 */
function createUploadGuard(fieldName, endpoint) {
    const singleUpload = upload.single(fieldName);
    return (req, res, next) => {
        req._jobStartTime = Date.now();
        const clientIp = getClientIp(req);
        req._clientIp = clientIp;

        if (getIpInFlightCount(clientIp) >= MAX_PER_IP_INFLIGHT) {
            console.log(`[Rate Limited] ${endpoint} rejected for ${clientIp} (${MAX_PER_IP_INFLIGHT} inflight limit reached)`);
            return res.status(429).json({
                error: `Too many concurrent conversions from your IP (max ${MAX_PER_IP_INFLIGHT}). Please wait for an active conversion to finish.`
            });
        }

        if (workerPool.getQueueSize() >= MAX_QUEUE_SIZE) {
            console.log(`[Queue Full] ${endpoint} rejected for ${clientIp} (queue ${workerPool.getQueueSize()}/${MAX_QUEUE_SIZE})`);
            return res.status(503).json({
                error: 'Conversion server is busy. Please retry shortly.'
            });
        }

        incrementIpInFlight(clientIp);
        let ipSlotReleased = false;
        const releaseIpSlot = () => {
            if (ipSlotReleased) return;
            ipSlotReleased = true;
            decrementIpInFlight(clientIp);
        };
        req._releaseIpSlot = releaseIpSlot;

        req._clientDisconnected = false;
        let uploadComplete = false;
        res.on('close', () => {
            if (!res.writableEnded) {
                req._clientDisconnected = true;
                if (!uploadComplete) {
                    const pendingPath = (req.file && req.file.path) || req._pendingUploadPath;
                    if (pendingPath) {
                        cleanupPaths(pendingPath);
                        untrackUploadPath(pendingPath);
                    }
                    releaseIpSlot();
                }
            }
        });
        res.on('finish', () => {
            releaseIpSlot();
        });

        singleUpload(req, res, (err) => {
            uploadComplete = true;
            const uploadedPath = (req.file && req.file.path) || req._pendingUploadPath;

            if (err) {
                if (uploadedPath) {
                    cleanupPaths(uploadedPath);
                    untrackUploadPath(uploadedPath);
                }
                releaseIpSlot();

                if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
                    console.log(`[Upload Rejected] ${endpoint} from ${clientIp}: file exceeded ${MAX_UPLOAD_MB} MB limit`);
                    if (!res.headersSent) {
                        return res.status(413).json({
                            error: `File exceeds the ${MAX_UPLOAD_MB} MB upload limit.`
                        });
                    }
                    return;
                }

                const errMsg = (err && err.message) ? String(err.message) : '';
                const isAborted = req._clientDisconnected ||
                    req.aborted ||
                    err.code === 'ECONNRESET' ||
                    err.code === 'ECONNABORTED' ||
                    /aborted|unexpected end of form|unexpected end of multipart/i.test(errMsg);

                if (isAborted) {
                    console.log(`[Upload Aborted] ${endpoint} from ${clientIp}: client disconnected during upload`);
                    return;
                }

                console.log(`[Upload Error] ${endpoint} from ${clientIp}: ${errMsg || 'Invalid upload'}`);
                if (!res.headersSent) {
                    return res.status(400).json({ error: 'Invalid file upload.' });
                }
                return;
            }

            if (req._clientDisconnected || res.writableEnded) {
                if (uploadedPath) {
                    cleanupPaths(uploadedPath);
                    untrackUploadPath(uploadedPath);
                }
                releaseIpSlot();
                console.log(`[Upload Aborted] ${endpoint} from ${clientIp}: client disconnected before queuing`);
                return;
            }

            if (workerPool.getQueueSize() >= MAX_QUEUE_SIZE) {
                if (uploadedPath) {
                    cleanupPaths(uploadedPath);
                    untrackUploadPath(uploadedPath);
                }
                releaseIpSlot();
                console.log(`[Queue Full] ${endpoint} rejected for ${clientIp} after upload (queue ${workerPool.getQueueSize()}/${MAX_QUEUE_SIZE})`);
                if (!res.headersSent) {
                    return res.status(503).json({
                        error: 'Conversion server is busy. Please retry shortly.'
                    });
                }
                return;
            }

            return next();
        });
    };
}

app.post('/api/convert-pub', createUploadGuard('pubFile', '/api/convert-pub'), async (req, res) => {
    const jobStartTime = req._jobStartTime || Date.now();
    const clientIp = req._clientIp || getClientIp(req);

    if (!req.file) {
        if (typeof req._releaseIpSlot === 'function') req._releaseIpSlot();
        monitor.recordIssue({
            level: 'warn',
            source: 'pub',
            title: 'Missing Upload File',
            message: 'POST /api/convert-pub received no file under field "pubFile".',
            endpoint: '/api/convert-pub'
        });
        return res.status(400).json({ error: 'No Publisher file uploaded.' });
    }

    const uploadedFilePath = req.file.path;
    const originalFileName = decodeOriginalFilename(req.file.originalname) || 'Document.pub';
    const outDir = path.join(uploadDir, `out_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`);
    trackUploadPath(uploadedFilePath);
    trackUploadPath(outDir);

    const job = monitor.createJob({
        kind: 'pub',
        endpoint: '/api/convert-pub',
        originalName: originalFileName,
        sizeBytes: req.file.size,
        clientIp
    });
    let movedToBlocked = false;
    let acquisition = null;
    let workerAcquired = false;

    const onClientClose = () => {
        if (!res.writableEnded) {
            req._clientDisconnected = true;
            if (acquisition && !workerAcquired) {
                acquisition.cancel('Client disconnected while queued');
            }
        }
    };
    res.on('close', onClientClose);

    try {
        movedToBlocked = tryQuarantineUpload({
            req,
            res,
            job,
            tempFilePath: uploadedFilePath,
            originalName: originalFileName,
            endpoint: '/api/convert-pub',
            includeStructuredFields: true,
            clientIp
        });
        if (movedToBlocked) return;

        if (req._clientDisconnected || res.writableEnded) {
            monitor.cancelJob(job.id, { reason: 'Client disconnected before queuing' });
            return;
        }

        acquisition = workerPool.acquire({ maxWaitMs: MAX_QUEUE_WAIT_MS });
        const worker = await acquisition.promise;
        workerAcquired = true;

        try {
            if (req._clientDisconnected || res.writableEnded) {
                monitor.cancelJob(job.id, { reason: 'Client disconnected before conversion started' });
                return;
            }

            monitor.markJobConverting(job.id, { workerId: worker.id });
            fs.mkdirSync(outDir, { recursive: true });

            // 1. Export as high-fidelity PDF
            await runLibreOffice(
                worker,
                ['--convert-to', 'pdf', '--outdir', outDir, uploadedFilePath],
                LIBREOFFICE_PDF_TIMEOUT_MS
            );

            const pdfFilePath = resolveConvertedOutputPath(outDir, uploadedFilePath, '.pdf');
            if (!pdfFilePath) {
                throw new Error('LibreOffice did not produce a PDF file.');
            }
            const pdfBuffer = fs.readFileSync(pdfFilePath);
            const pdfBase64 = pdfBuffer.toString('base64');
            const pdfPageCount = countPdfPages(pdfBuffer);

            // 2. Optional ODG extraction, guarded by Cloudflare 100s time budget & client disconnect check
            let odgData = null;
            let odgStatus = 'ok';
            let odgError = null;
            let odgWarning = null;
            let odgWarningDetails = '';
            let tableSidecar = {
                sidecarStatus: 'skipped',
                tablesFound: 0,
                tablesMatched: 0,
                cellsColorPatched: 0,
                cellsBorderPatched: 0,
                error: null
            };
            let shapeSidecar = {
                sidecarStatus: 'skipped',
                shapesFound: 0,
                shapesRecovered: 0,
                wordArtRecovered: 0,
                wordArtStubsRemoved: 0,
                gradientsPatched: 0,
                shadowsPatched: 0,
                unhandledDroppedMsospt: [],
                error: null
            };
            let legacySidecar = {
                active: false,
                versionByte: null,
                hdrTag: null,
                shapesRecovered: 0,
                textBoxesPatched: 0,
                textBoxesRecovered: 0,
                tablesRecovered: 0,
                imagesRecovered: 0,
                oleObjectsRecovered: 0,
                borderArtRecovered: 0,
                rotationsFixed: 0,
                shadowsPatched: 0,
                colorsFixed: 0,
                blankPagesRemoved: 0,
                galleryPageRecovered: false,
                warnings: [],
                error: null
            };
            const elapsedAfterPdfMs = Date.now() - jobStartTime;

            if (!AdmZip || !DOMParser) {
                odgStatus = 'skipped';
                odgError = `Missing ODG dependencies (${odgParserLoadErrors.join('; ') || 'adm-zip/@xmldom/xmldom unavailable'})`;
                odgWarning = `Optional ODG extraction skipped: ${odgError}`;
            } else if (req._clientDisconnected || res.writableEnded) {
                odgStatus = 'skipped';
                odgError = 'Client disconnected before ODG extraction';
            } else if (elapsedAfterPdfMs > ODG_SKIP_AFTER_ELAPSED_MS) {
                const elapsedSec = (elapsedAfterPdfMs / 1000).toFixed(1);
                const budgetSec = Math.round(ODG_SKIP_AFTER_ELAPSED_MS / 1000);
                odgStatus = 'skipped';
                odgError = `Elapsed ${elapsedSec}s after PDF exceeded ${budgetSec}s Cloudflare budget`;
                odgWarning = `Optional ODG extraction skipped (${odgError}); returned completed PDF.`;
            } else {
                try {
                    await runLibreOffice(
                        worker,
                        ['--convert-to', 'odg', '--outdir', outDir, uploadedFilePath],
                        LIBREOFFICE_ODG_TIMEOUT_MS
                    );
                    const odgFilePath = resolveConvertedOutputPath(outDir, uploadedFilePath, '.odg');
                    if (!odgFilePath) {
                        odgStatus = 'error';
                        odgError = 'LibreOffice did not produce an .odg output file';
                        odgWarning = `Optional ODG extraction failed: ${odgError}`;
                    } else {
                        try {
                            odgData = extractOdgStructure(odgFilePath);
                            if (!odgData) {
                                odgStatus = 'error';
                                odgError = 'ODG archive did not contain readable content.xml';
                                odgWarning = `Optional ODG extraction failed: ${odgError}`;
                            } else {
                                legacySidecar = await patchOdgLegacyFromPub(uploadedFilePath, odgData, {
                                    resolveLibreOfficePath,
                                    toFileUri,
                                    buildLibreOfficeEnv,
                                    convertMetafilesToSvgBatch
                                });
                                if (!legacySidecar || !legacySidecar.active) {
                                    tableSidecar = patchOdgTablesFromPub(uploadedFilePath, odgData);
                                    shapeSidecar = patchOdgShapesFromPub(uploadedFilePath, odgData);
                                }
                            }
                        } catch (parseErr) {
                            odgStatus = 'error';
                            odgError = `ODG XML parse failed: ${parseErr.message}`;
                            odgWarning = `Optional ODG extraction failed: ${odgError}`;
                            odgWarningDetails = formatExecDetails(parseErr);
                        }
                    }
                } catch (odgErr) {
                    odgStatus = (odgErr && (odgErr.timedOut || odgErr.code === 'ETIMEDOUT')) ? 'timeout' : 'error';
                    odgError = odgErr && odgErr.message ? odgErr.message : 'LibreOffice ODG export failed';
                    odgWarning = `Optional ODG extraction ${odgStatus === 'timeout' ? 'timed out' : 'failed'}: ${odgError}`;
                    odgWarningDetails = formatExecDetails(odgErr);
                }
            }

            if (req._clientDisconnected || res.writableEnded) {
                monitor.cancelJob(job.id, { reason: 'Client disconnected during conversion' });
                return;
            }

            const odgPageCount = odgData ? odgData.structuredPages.length : 0;
            const extractedTextBoxCount = odgData ? odgData.stats.extractedTextBoxCount : 0;
            const extractedImageCount = odgData ? odgData.stats.extractedImageCount : 0;
            const uniqueImageCount = odgData ? odgData.stats.uniqueImageCount : 0;
            const duplicateStoryPages = odgData ? odgData.stats.duplicateStoryPages : [];
            const pageCountMismatch = Boolean(pdfPageCount !== null && odgData && pdfPageCount !== odgPageCount);

            res.json({
                title: originalFileName.replace(/\.[^/.]+$/, ''),
                pdfData: pdfBase64,
                odgVersion: odgData ? odgData.odgVersion : null,
                odgStatus,
                odgPageCount,
                pdfPageCount,
                twoPageSpread: Boolean(odgData && odgData.twoPageSpread),
                coverPageAlone: (odgData && typeof odgData.coverPageAlone === 'boolean') ? odgData.coverPageAlone : true,
                extractedTextBoxCount,
                extractedImageCount,
                uniqueImageCount,
                pageCountMismatch,
                duplicateStoryPages,
                odgError,
                legacySidecar,
                tableSidecar,
                shapeSidecar,
                images: odgData ? odgData.images : null,
                structuredPages: odgData ? odgData.structuredPages : null,
                extractedImages: odgData ? odgData.extractedImages : null
            });

            recordPubConversionSuccess();

            monitor.completeJob(job.id, {
                pdfSizeBytes: pdfBuffer.length,
                pdfPageCount,
                odgPages: odgData ? odgPageCount : null,
                odgStatus,
                odgPageCount: odgData ? odgPageCount : 0,
                extractedTextBoxCount,
                extractedImageCount,
                odgError,
                tableSidecar,
                warning: odgWarning,
                warningDetails: odgWarningDetails
            });
        } finally {
            workerPool.release(worker);
        }
    } catch (error) {
        if (error && error.code === 'CLIENT_CANCELLED') {
            monitor.cancelJob(job.id, { reason: error.message || 'Client disconnected while queued' });
            return;
        }
        if (error && error.code === 'QUEUE_TIMEOUT') {
            monitor.cancelJob(job.id, { reason: error.message || 'Queue wait timeout exceeded' });
            if (!res.headersSent && !res.writableEnded) {
                res.status(503).json({ error: 'Conversion queue timed out. Please retry shortly.' });
            }
            return;
        }
        monitor.failJob(job.id, {
            message: error.message || 'Conversion failed.',
            details: formatExecDetails(error)
        });
        if (!res.headersSent && !res.writableEnded) {
            res.status(500).json({ error: 'Conversion failed.' });
        }
    } finally {
        res.off('close', onClientClose);
        if (movedToBlocked) {
            cleanupPaths(outDir);
        } else {
            cleanupPaths(uploadedFilePath, outDir);
        }
        untrackUploadPath(uploadedFilePath);
        untrackUploadPath(outDir);
        if (typeof req._releaseIpSlot === 'function') req._releaseIpSlot();
    }
});

/* =========================================================================
   WORD DOCUMENT CONVERSION ENDPOINT (.doc / .docx) (BULLETPROOF V2)
   ========================================================================= */
app.post('/api/convert-doc', createUploadGuard('docFile', '/api/convert-doc'), async (req, res) => {
    const clientIp = req._clientIp || getClientIp(req);

    if (!req.file) {
        if (typeof req._releaseIpSlot === 'function') req._releaseIpSlot();
        monitor.recordIssue({
            level: 'warn',
            source: 'doc',
            title: 'Missing Upload File',
            message: 'POST /api/convert-doc received no file under field "docFile".',
            endpoint: '/api/convert-doc'
        });
        return res.status(400).json({ error: 'No document file uploaded.' });
    }

    const inputPath = req.file.path;
    const originalFileName = decodeOriginalFilename(req.file.originalname) || 'Document.docx';
    const outputDir = path.join(uploadDir, `doc_out_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`);
    trackUploadPath(inputPath);
    trackUploadPath(outputDir);

    const job = monitor.createJob({
        kind: 'doc',
        endpoint: '/api/convert-doc',
        originalName: originalFileName,
        sizeBytes: req.file.size,
        clientIp
    });
    let movedToBlocked = false;
    let acquisition = null;
    let workerAcquired = false;

    const onClientClose = () => {
        if (!res.writableEnded) {
            req._clientDisconnected = true;
            if (acquisition && !workerAcquired) {
                acquisition.cancel('Client disconnected while queued');
            }
        }
    };
    res.on('close', onClientClose);

    try {
        movedToBlocked = tryQuarantineUpload({
            req,
            res,
            job,
            tempFilePath: inputPath,
            originalName: originalFileName,
            endpoint: '/api/convert-doc',
            includeStructuredFields: false,
            clientIp
        });
        if (movedToBlocked) return;

        if (req._clientDisconnected || res.writableEnded) {
            monitor.cancelJob(job.id, { reason: 'Client disconnected before queuing' });
            return;
        }

        acquisition = workerPool.acquire({ maxWaitMs: MAX_QUEUE_WAIT_MS });
        const worker = await acquisition.promise;
        workerAcquired = true;

        try {
            if (req._clientDisconnected || res.writableEnded) {
                monitor.cancelJob(job.id, { reason: 'Client disconnected before conversion started' });
                return;
            }

            monitor.markJobConverting(job.id, { workerId: worker.id });
            if (!fs.existsSync(outputDir)) {
                fs.mkdirSync(outputDir, { recursive: true });
            }

            await runLibreOffice(
                worker,
                ['--convert-to', 'pdf:writer_pdf_Export', '--outdir', outputDir, inputPath],
                LIBREOFFICE_PDF_TIMEOUT_MS
            );

            const pdfPath = resolveConvertedOutputPath(outputDir, inputPath, '.pdf');
            if (!pdfPath) {
                throw new Error('LibreOffice ran, but no PDF was found.');
            }

            const pdfBuffer = fs.readFileSync(pdfPath);
            const base64Pdf = pdfBuffer.toString('base64');
            const originalTitle = path.parse(originalFileName).name;

            if (req._clientDisconnected || res.writableEnded) {
                monitor.cancelJob(job.id, { reason: 'Client disconnected during conversion' });
                return;
            }

            res.json({
                title: originalTitle,
                pdfData: base64Pdf
            });

            monitor.completeJob(job.id, { pdfSizeBytes: pdfBuffer.length });
        } finally {
            workerPool.release(worker);
        }
    } catch (error) {
        if (error && error.code === 'CLIENT_CANCELLED') {
            monitor.cancelJob(job.id, { reason: error.message || 'Client disconnected while queued' });
            return;
        }
        if (error && error.code === 'QUEUE_TIMEOUT') {
            monitor.cancelJob(job.id, { reason: error.message || 'Queue wait timeout exceeded' });
            if (!res.headersSent && !res.writableEnded) {
                res.status(503).json({ error: 'Conversion queue timed out. Please retry shortly.' });
            }
            return;
        }
        monitor.failJob(job.id, {
            message: error.message || 'Failed to convert document.',
            details: formatExecDetails(error)
        });
        if (!res.headersSent && !res.writableEnded) {
            res.status(500).json({ error: 'Failed to convert document.' });
        }
    } finally {
        res.off('close', onClientClose);
        if (movedToBlocked) {
            cleanupPaths(outputDir);
        } else {
            cleanupPaths(inputPath, outputDir);
        }
        untrackUploadPath(inputPath);
        untrackUploadPath(outputDir);
        if (typeof req._releaseIpSlot === 'function') req._releaseIpSlot();
    }
});

app.use((err, req, res, next) => {
    const pendingPath = (req && req.file && req.file.path) || (req && req._pendingUploadPath);
    if (pendingPath) {
        cleanupPaths(pendingPath);
        untrackUploadPath(pendingPath);
    }
    if (req && typeof req._releaseIpSlot === 'function') {
        req._releaseIpSlot();
    }

    if (err && err.code === 'LIMIT_FILE_SIZE') {
        if (!res.headersSent) {
            return res.status(413).json({ error: `File exceeds the ${MAX_UPLOAD_MB} MB upload limit.` });
        }
        return;
    }

    const msg = err && err.message ? err.message : 'Unexpected server error';
    if (err && (err.type === 'request.aborted' || err.code === 'ECONNRESET' || err.code === 'ECONNABORTED')) {
        console.log(`[Request Aborted] ${req.method} ${req.originalUrl}: ${msg}`);
        return;
    }

    console.error(`Express Error (${req.method} ${req.originalUrl}):`, msg, err && err.stack ? `\n${err.stack}` : '');
    if (!res.headersSent) {
        res.status(err.status || 500).json({ error: 'Request failed.' });
    }
});

monitorApp.use((err, req, res, next) => {
    const msg = err && err.message ? err.message : 'Unexpected monitor error';
    console.error(`Monitor Express Error (${req.method} ${req.originalUrl}):`, msg);
    if (!res.headersSent) {
        res.status(err.status || 500).json({ error: msg });
    }
});

if (require.main === module) {
    const sweptOnStartup = sweepUploadsDir({ maxAgeMs: 0 });
    if (sweptOnStartup > 0) {
        console.log(`[Startup Sweeper] Removed ${sweptOnStartup} leftover item(s) from uploads/.`);
    }

    const uploadSweepTimer = setInterval(() => {
        const swept = sweepUploadsDir({ maxAgeMs: UPLOAD_SWEEP_INTERVAL_MS });
        if (swept > 0) {
            console.log(`[Uploads Sweeper] Removed ${swept} orphaned item(s) older than 30m from uploads/.`);
        }
    }, UPLOAD_SWEEP_INTERVAL_MS);
    uploadSweepTimer.unref();

    monitor.startBackgroundChecks();
    if (odgParserLoadErrors.length > 0 || !AdmZip || !DOMParser) {
        console.warn(`[ODG Warning] Structured ODG extraction disabled at startup: ${odgParserLoadErrors.join('; ') || 'adm-zip or @xmldom/xmldom missing'}`);
    }
    const publicServer = app.listen(PORT, () => {
        console.log(`Public Conversion API running on http://localhost:${PORT} (POST /api/convert-pub, POST /api/convert-doc)`);
        console.log(`LibreOffice Worker Pool ready: ${WORKER_COUNT} isolated workers (PDF timeout: ${LIBREOFFICE_PDF_TIMEOUT_MS}ms, ODG timeout: ${LIBREOFFICE_ODG_TIMEOUT_MS}ms, ODG budget: ${ODG_SKIP_AFTER_ELAPSED_MS}ms)`);
        console.log(`Backpressure & Limits: max queue ${MAX_QUEUE_SIZE}, max per-IP ${MAX_PER_IP_INFLIGHT}, queue wait ${MAX_QUEUE_WAIT_MS}ms, max upload ${MAX_UPLOAD_MB}MB`);
    });
    const monitorServer = monitorApp.listen(MONITOR_PORT, () => {
        console.log(`Private LAN Monitoring Dashboard running on http://localhost:${MONITOR_PORT}/ (not exposed on tunnel port ${PORT})`);
    });

    let shuttingDown = false;
    async function gracefulShutdown(signal) {
        if (shuttingDown) return;
        shuttingDown = true;
        console.log(`[Shutdown] Received ${signal}. Closing servers and terminating ${activeLibreOfficeChildren.size} active LibreOffice worker(s)...`);

        clearInterval(uploadSweepTimer);
        monitor.stopBackgroundChecks();
        flushConversionStatsSync({ forceIfMissing: true });

        const forceExitTimer = setTimeout(() => {
            process.exit(0);
        }, 5000);
        forceExitTimer.unref();

        try { publicServer.close(); } catch {}
        try { monitorServer.close(); } catch {}

        const runningChildren = Array.from(activeLibreOfficeChildren);
        await Promise.all(runningChildren.map((child) => killProcessTree(child).catch(() => {})));
        activeLibreOfficeChildren.clear();

        for (const worker of workerPool.workers) {
            cleanProfileLocks(worker.profileDir);
        }

        clearTimeout(forceExitTimer);
        process.exit(0);
    }

    process.on('SIGINT', () => { gracefulShutdown('SIGINT'); });
    process.on('SIGTERM', () => { gracefulShutdown('SIGTERM'); });
}

module.exports = {
    app,
    monitorApp,
    monitor,
    workerPool,
    getClientIp,
    decodeOriginalFilename,
    resolveConvertedOutputPath,
    sweepUploadsDir,
    toFileUri,
    cleanProfileLocks,
    resolveLibreOfficePath,
    sanitizePublisherText,
    parseMeasureToMm,
    parseMeasureToPx,
    countPdfPages,
    deduplicateShadowFrames,
    deduplicateLinkedColumnTextBoxes,
    analyzeSvgPathDegeneracy,
    convertMetafilesToSvgBatch,
    extractOdgStructure,
    STATS_FILE,
    STATS_SAVE_DEBOUNCE_MS,
    loadConversionStats,
    scheduleSaveConversionStats,
    flushConversionStatsSync,
    recordPubConversionSuccess,
    getConversionStats
};
