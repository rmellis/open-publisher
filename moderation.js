const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Persistent on-disk quarantine folder; never inside os.tmpdir() / TMPDIR (may be a RAM disk).
const BLOCKED_DIR = process.env.QUARANTINE_DIR && process.env.QUARANTINE_DIR.trim()
    ? path.resolve(process.env.QUARANTINE_DIR.trim())
    : path.join(__dirname, 'blocked');

/**
 * Move a file, falling back to copy + unlink when rename crosses devices (EXDEV, e.g. tmpfs -> ext4).
 */
async function moveFileSafe(src, dest, fsImpl = fs) {
    try {
        await fsImpl.promises.rename(src, dest);
    } catch (err) {
        if (err && (err.code === 'EXDEV' || err.code === 'EPERM')) {
            await fsImpl.promises.copyFile(src, dest);
            try { await fsImpl.promises.unlink(src); } catch {}
        } else {
            throw err;
        }
    }
}

function moveFileSafeSync(src, dest, fsImpl = fs) {
    try {
        fsImpl.renameSync(src, dest);
    } catch (err) {
        if (err && (err.code === 'EXDEV' || err.code === 'EPERM')) {
            fsImpl.copyFileSync(src, dest);
            try { fsImpl.unlinkSync(src); } catch {}
        } else {
            throw err;
        }
    }
}
const RULES_PATH = process.env.MODERATION_RULES_PATH && process.env.MODERATION_RULES_PATH.trim()
    ? path.resolve(process.env.MODERATION_RULES_PATH.trim())
    : path.join(__dirname, 'moderation-rules.json');
const DEFAULT_CONTACT_EMAIL = process.env.MODERATION_CONTACT_EMAIL && process.env.MODERATION_CONTACT_EMAIL.trim()
    ? process.env.MODERATION_CONTACT_EMAIL.trim()
    : 'security@openpublisher.app';

// Fallback rules used only if moderation-rules.json is missing or invalid.
// Configure active filter categories and keywords in moderation-rules.json (or MODERATION_RULES_PATH).
const DEFAULT_RULES = {
    contactEmail: DEFAULT_CONTACT_EMAIL,
    allowlist: [],
    categories: []
};

function normalizeCategoryAction(action) {
    return typeof action === 'string' && action.trim().toLowerCase() === 'quarantine'
        ? 'quarantine'
        : 'delete';
}

let cachedRules = null;
let cachedMtimeMs = null;

function loadRules() {
    try {
        if (fs.existsSync(RULES_PATH)) {
            const stat = fs.statSync(RULES_PATH);
            if (cachedRules && cachedMtimeMs === stat.mtimeMs) {
                return cachedRules;
            }
            const parsed = JSON.parse(fs.readFileSync(RULES_PATH, 'utf8'));
            if (parsed && Array.isArray(parsed.categories)) {
                cachedRules = {
                    contactEmail: typeof parsed.contactEmail === 'string' && parsed.contactEmail.trim()
                        ? parsed.contactEmail.trim()
                        : DEFAULT_CONTACT_EMAIL,
                    allowlist: Array.isArray(parsed.allowlist) ? parsed.allowlist : [],
                    categories: parsed.categories
                };
                cachedMtimeMs = stat.mtimeMs;
                return cachedRules;
            }
        }
    } catch (err) {
        console.warn('Failed to load moderation-rules.json, using default rules:', err.message);
    }
    return DEFAULT_RULES;
}

function safeDecodeURIComponent(str) {
    try {
        return decodeURIComponent(str);
    } catch {
        return str;
    }
}

function normalizeForMatching(input) {
    return safeDecodeURIComponent(String(input || ''))
        .toLowerCase()
        .replace(/[_\-.+/\\]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function toLeetspeakNormalized(input) {
    return String(input || '')
        .replace(/0/g, 'o')
        .replace(/1/g, 'i')
        .replace(/3/g, 'e')
        .replace(/4/g, 'a')
        .replace(/5/g, 's')
        .replace(/7/g, 't')
        .replace(/@/g, 'a')
        .replace(/\$/g, 's');
}

function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildKeywordRegex(keyword) {
    const normalizedKw = normalizeForMatching(keyword);
    if (!normalizedKw) return null;
    const body = escapeRegex(normalizedKw).replace(/\s+/g, '\\s+');
    return {
        normalizedKw,
        regex: new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, 'iu')
    };
}

/**
 * Screen an incoming document filename against configured moderation categories.
 */
function screenFilename(originalName) {
    const rules = loadRules();
    const rawName = String(originalName || '').trim();
    const stemRaw = path.parse(rawName).name || rawName;
    const normalizedName = normalizeForMatching(stemRaw);
    const leetName = toLeetspeakNormalized(normalizedName);
    const fullLower = safeDecodeURIComponent(rawName).toLowerCase();

    const allowlist = Array.isArray(rules.allowlist) ? rules.allowlist : [];
    const isAllowlisted = allowlist.some((entry) => {
        const cleanEntry = String(entry || '').trim().toLowerCase();
        if (!cleanEntry) return false;
        return cleanEntry === fullLower || normalizeForMatching(cleanEntry) === normalizedName;
    });

    if (isAllowlisted || !normalizedName) {
        return {
            blocked: false,
            action: null,
            category: null,
            categoryId: null,
            matchedRules: [],
            normalizedName,
            contactEmail: rules.contactEmail || DEFAULT_CONTACT_EMAIL
        };
    }

    const matchedRules = [];
    let primaryCategory = null;
    let primaryCategoryId = null;
    let resolvedAction = null;

    for (const cat of rules.categories) {
        if (!cat || !Array.isArray(cat.keywords)) continue;
        const catAction = normalizeCategoryAction(cat.action);
        for (const kw of cat.keywords) {
            const compiled = buildKeywordRegex(kw);
            if (!compiled) continue;

            const { normalizedKw, regex } = compiled;
            const isLatinLong = /^[a-z0-9\s]+$/i.test(normalizedKw) && normalizedKw.length >= 5;
            const matched = regex.test(normalizedName) || (isLatinLong && regex.test(leetName));

            if (matched) {
                if (!primaryCategory) {
                    primaryCategory = cat.label || cat.id || 'Policy Violation';
                    primaryCategoryId = cat.id || 'policy';
                }
                if (resolvedAction === null || catAction === 'delete') {
                    resolvedAction = catAction;
                }
                matchedRules.push(`${cat.label || cat.id}: ${normalizedKw}`);
            }
        }
    }

    const blocked = matchedRules.length > 0;
    return {
        blocked,
        action: blocked ? (resolvedAction || 'delete') : null,
        category: primaryCategory,
        categoryId: primaryCategoryId,
        matchedRules,
        normalizedName,
        contactEmail: rules.contactEmail || DEFAULT_CONTACT_EMAIL
    };
}

function pad2(n) {
    return String(n).padStart(2, '0');
}

function generateQuarantineId(now = Date.now()) {
    const d = new Date(now);
    const datePart = `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}`;
    const timePart = `${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}`;
    const randHex = crypto.randomBytes(2).toString('hex').toUpperCase();
    return `BLK-${datePart}-${timePart}-${randHex}`;
}

function sanitizeFileNameForWindows(originalName) {
    const parsed = path.parse(String(originalName || 'document.bin'));
    const safeExt = (parsed.ext || '').replace(/[<>:"/\\|?*\x00-\x1F]/g, '').slice(0, 16);
    const safeStem = (parsed.name || 'document')
        .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
        .replace(/[. ]+$/g, '')
        .slice(0, 100) || 'document';
    return `${safeStem}${safeExt}`;
}

/**
 * Display path for a quarantined file: relative to the app folder when inside it,
 * otherwise the absolute saved path (QUARANTINE_DIR outside __dirname).
 */
function computeDisplayPath(savedPath, savedFileName) {
    const rel = path.relative(__dirname, savedPath);
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return rel.split(path.sep).join('/');
    return savedPath || path.join(BLOCKED_DIR, savedFileName);
}

/**
 * Move an uploaded temporary file into the local `blocked/` quarantine directory
 * and store a companion `.meta.json` audit record.
 */
function quarantineFile({ tempFilePath, originalName, endpoint, sizeBytes, matchResult, clientIp }) {
    if (!fs.existsSync(BLOCKED_DIR)) {
        fs.mkdirSync(BLOCKED_DIR, { recursive: true });
    }

    const timestamp = Date.now();
    const quarantineId = generateQuarantineId(timestamp);
    const safeOriginalName = sanitizeFileNameForWindows(originalName);
    const savedFileName = `${quarantineId}_${safeOriginalName}`;
    const savedPath = path.join(BLOCKED_DIR, savedFileName);

    moveFileSafeSync(tempFilePath, savedPath);

    const record = {
        quarantineId,
        timestamp,
        originalName: originalName || 'Document',
        action: 'quarantine',
        fileDeleted: false,
        savedFileName,
        relativePath: computeDisplayPath(savedPath, savedFileName),
        sizeBytes: Number(sizeBytes) || 0,
        endpoint: endpoint || '',
        category: matchResult ? matchResult.category : 'Policy Violation',
        categoryId: matchResult ? matchResult.categoryId : 'policy',
        matchedRules: matchResult && Array.isArray(matchResult.matchedRules) ? matchResult.matchedRules : [],
        clientIp: clientIp || ''
    };

    const metaPath = `${savedPath}.meta.json`;
    fs.writeFileSync(metaPath, JSON.stringify(record, null, 2), 'utf8');
    return record;
}

/**
 * Immediately delete a flagged temporary upload and write a metadata-only
 * audit record (`<id>.rejected.meta.json`) inside `blocked/` without storing
 * any uploaded file binary on disk.
 */
function rejectAndDeleteFile({ tempFilePath, originalName, endpoint, sizeBytes, matchResult, clientIp }) {
    if (tempFilePath) {
        try {
            fs.unlinkSync(tempFilePath);
        } catch (err) {
            if (!err || err.code !== 'ENOENT') throw err;
        }
    }

    if (!fs.existsSync(BLOCKED_DIR)) {
        fs.mkdirSync(BLOCKED_DIR, { recursive: true });
    }

    const timestamp = Date.now();
    const quarantineId = generateQuarantineId(timestamp);
    const record = {
        quarantineId,
        timestamp,
        originalName: originalName || 'Document',
        action: 'delete',
        fileDeleted: true,
        savedFileName: null,
        relativePath: null,
        sizeBytes: Number(sizeBytes) || 0,
        endpoint: endpoint || '',
        category: matchResult ? matchResult.category : 'Policy Violation',
        categoryId: matchResult ? matchResult.categoryId : 'policy',
        matchedRules: matchResult && Array.isArray(matchResult.matchedRules) ? matchResult.matchedRules : [],
        clientIp: clientIp || ''
    };

    const metaPath = path.join(BLOCKED_DIR, `${quarantineId}.rejected.meta.json`);
    fs.writeFileSync(metaPath, JSON.stringify(record, null, 2), 'utf8');
    return record;
}

function toPdfAscii(str) {
    return String(str || '').replace(/[^\x20-\x7E]/g, '?');
}

function escapePdfString(str) {
    return toPdfAscii(str)
        .replace(/\\/g, '\\\\')
        .replace(/\(/g, '\\(')
        .replace(/\)/g, '\\)');
}

function wrapLines(text, maxChars = 76) {
    const clean = toPdfAscii(text).trim();
    if (!clean) return [''];
    const words = clean.split(/\s+/);
    const lines = [];
    let current = '';

    for (const word of words) {
        if (word.length > maxChars) {
            if (current) {
                lines.push(current);
                current = '';
            }
            for (let i = 0; i < word.length; i += maxChars) {
                lines.push(word.slice(i, i + maxChars));
            }
            continue;
        }
        const candidate = current ? `${current} ${word}` : word;
        if (candidate.length > maxChars) {
            lines.push(current);
            current = word;
        } else {
            current = candidate;
        }
    }
    if (current) lines.push(current);
    return lines;
}

/**
 * Generate a self-contained single-page PDF 1.4 notice advising the uploader
 * that their document was rejected/deleted or quarantined and explaining how to dispute via email.
 */
function buildQuarantineNoticePdf({ quarantineId, originalName, category, contactEmail, timestamp, action, fileDeleted }) {
    const email = toPdfAscii(contactEmail || DEFAULT_CONTACT_EMAIL);
    const isoTime = new Date(timestamp || Date.now()).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC');
    const isDeleted = Boolean(fileDeleted) || action !== 'quarantine';

    const ops = [];

    // Header bar (crimson)
    ops.push('0.72 0.11 0.14 rg');
    ops.push('0 692 612 100 re f');

    // Header text (white)
    ops.push('1 1 1 rg');
    ops.push('BT /F2 20 Tf 48 750 Td (OpenPublisher Content Safety Notice) Tj ET');
    const subtitle = isDeleted
        ? 'Document Rejected by Automated Safety Screening'
        : 'Document Quarantined for Manual Review';
    ops.push(`BT /F1 12 Tf 48 726 Td (${escapePdfString(subtitle)}) Tj ET`);

    // Body introduction (dark slate)
    ops.push('0.12 0.16 0.23 rg');
    ops.push('BT /F2 13 Tf 48 648 Td (Your document was not converted.) Tj ET');

    const introParagraphs = isDeleted
        ? [
            'This file was flagged by OpenPublisher automated safety screening and rejected before conversion.',
            'The original file was not processed into a converted document and was immediately deleted from the server.'
        ]
        : [
            'This file was flagged by OpenPublisher automated safety screening and placed into quarantine for manual review.',
            'The original file was not processed into a converted document and has been held locally for administrator inspection.'
        ];

    let y = 622;
    for (const para of introParagraphs) {
        for (const line of wrapLines(para, 82)) {
            ops.push(`BT /F1 11 Tf 48 ${y} Td (${escapePdfString(line)}) Tj ET`);
            y -= 16;
        }
        y -= 6;
    }

    // Metadata box
    const boxTop = y - 8;
    const fileLines = wrapLines(originalName || 'Document', 58).slice(0, 3);
    const boxHeight = 104 + Math.max(0, fileLines.length - 1) * 16;
    const boxBottom = boxTop - boxHeight;

    ops.push('0.96 0.97 0.98 rg');
    ops.push(`48 ${boxBottom} 516 ${boxHeight} re f`);
    ops.push('0.82 0.85 0.90 RG 1 w');
    ops.push(`48 ${boxBottom} 516 ${boxHeight} re S`);

    let rowY = boxTop - 24;
    const drawField = (label, valueLines) => {
        ops.push('0.35 0.41 0.50 rg');
        ops.push(`BT /F2 10 Tf 64 ${rowY} Td (${escapePdfString(label)}) Tj ET`);
        ops.push('0.10 0.13 0.18 rg');
        valueLines.forEach((vLine, idx) => {
            const lineY = rowY - idx * 15;
            ops.push(`BT /F1 10 Tf 180 ${lineY} Td (${escapePdfString(vLine)}) Tj ET`);
        });
        rowY -= Math.max(22, valueLines.length * 15 + 8);
    };

    drawField('Reference ID:', [quarantineId || 'BLK-UNKNOWN']);
    drawField('Category:', wrapLines(category || 'Policy Review', 58).slice(0, 1));
    drawField('Timestamp:', [isoTime]);
    drawField('Filename:', fileLines);

    // Dispute instructions
    let dY = boxBottom - 34;
    ops.push('0.12 0.16 0.23 rg');
    ops.push(`BT /F2 13 Tf 48 ${dY} Td (How to Dispute This Decision) Tj ET`);
    dY -= 22;

    const disputeParagraphs = isDeleted
        ? [
            `If you believe this document was rejected in error, please email ${email} and include your Reference ID (${quarantineId || 'BLK-UNKNOWN'}) along with a brief explanation.`,
            'An administrator can review the reference metadata or allowlist a false positive for future uploads.'
        ]
        : [
            `If you believe this document was quarantined in error, please email ${email} and include your Reference ID (${quarantineId || 'BLK-UNKNOWN'}) along with a brief explanation.`,
            'An administrator will manually review the quarantined file and follow up regarding your request.'
        ];
    for (const para of disputeParagraphs) {
        for (const line of wrapLines(para, 82)) {
            ops.push(`BT /F1 11 Tf 48 ${dY} Td (${escapePdfString(line)}) Tj ET`);
            dY -= 16;
        }
        dY -= 6;
    }

    // Footer
    ops.push('0.45 0.50 0.58 rg');
    ops.push(`BT /F1 9 Tf 48 48 Td (${escapePdfString(`OpenPublisher Security Review | Contact: ${email}`)}) Tj ET`);

    const streamData = ops.join('\n');
    const streamLen = Buffer.byteLength(streamData, 'latin1');

    const objects = [
        '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
        '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
        '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
        '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
        '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
        `6 0 obj\n<< /Length ${streamLen} >>\nstream\n${streamData}\nendstream\nendobj\n`
    ];

    const parts = [];
    let offset = 0;
    const pushStr = (str) => {
        const buf = Buffer.from(str, 'latin1');
        parts.push(buf);
        offset += buf.length;
    };

    pushStr('%PDF-1.4\n');
    const objOffsets = [0];
    for (const objStr of objects) {
        objOffsets.push(offset);
        pushStr(objStr);
    }

    const xrefOffset = offset;
    pushStr(`xref\n0 ${objects.length + 1}\n`);
    pushStr('0000000000 65535 f \n');
    for (let i = 1; i <= objects.length; i++) {
        pushStr(`${String(objOffsets[i]).padStart(10, '0')} 00000 n \n`);
    }
    pushStr(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

    return Buffer.concat(parts);
}

/**
 * Load recent moderation records from the `blocked/` folder, including both
 * quarantined files (whose underlying file still exists on disk) and
 * metadata-only `.rejected.meta.json` records for immediately deleted uploads.
 */
function loadRecentBlocked(limit = 50) {
    if (!fs.existsSync(BLOCKED_DIR)) return [];
    try {
        const entries = fs.readdirSync(BLOCKED_DIR).filter((f) => f.endsWith('.meta.json'));
        const records = [];

        for (const metaFile of entries) {
            try {
                const raw = fs.readFileSync(path.join(BLOCKED_DIR, metaFile), 'utf8');
                const parsed = JSON.parse(raw);
                if (!parsed) continue;
                const isDeletedRecord = Boolean(parsed.fileDeleted)
                    || parsed.action === 'delete'
                    || metaFile.endsWith('.rejected.meta.json');
                if (isDeletedRecord) {
                    records.push({
                        ...parsed,
                        action: 'delete',
                        fileDeleted: true,
                        savedFileName: null,
                        relativePath: null
                    });
                    continue;
                }
                if (!parsed.savedFileName) continue;
                const quarantinedFilePath = path.join(BLOCKED_DIR, parsed.savedFileName);
                if (!fs.existsSync(quarantinedFilePath)) continue;
                records.push({
                    ...parsed,
                    action: parsed.action || 'quarantine',
                    fileDeleted: false
                });
            } catch {}
        }

        records.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
        return records.slice(0, limit);
    } catch {
        return [];
    }
}

module.exports = {
    BLOCKED_DIR,
    RULES_PATH,
    DEFAULT_CONTACT_EMAIL,
    loadRules,
    screenFilename,
    quarantineFile,
    rejectAndDeleteFile,
    moveFileSafe,
    moveFileSafeSync,
    computeDisplayPath,
    buildQuarantineNoticePdf,
    loadRecentBlocked
};
