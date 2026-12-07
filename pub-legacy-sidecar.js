/**
 * Clean-room Node.js implementation written from the MPL-2.0
 * alosslessdev/mspub-file-format specification (spec/ and kaitai/ only).
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

let CFB = null;
try {
    CFB = require('cfb');
} catch (_) {
    CFB = null;
}

const EMU_PER_INCH = 914400;
const EMU_PER_MM = 36000;
const EMU_PER_PT = 12700;
const EMU_PER_PX = 9525; // 96 DPI
const PASTEBOARD_CENTER_EMU = 25 * EMU_PER_INCH; // 22860000
const SHADOW_OFFSET_EMU = 57150; // ~4.5pt = 6px at 96 DPI

const MAX_CHUNKS = 50000;
const MAX_PAGES = 2000;
const MAX_CHILDREN = 20000;
const MAX_GROUP_DEPTH = 32;
const MAX_BORDERART_SLOTS = 1024;
const MAX_TABLE_COLS = 128;
const MAX_TABLE_ROWS = 512;
const METAFILE_BATCH_SIZE = 64;
const LIBREOFFICE_BATCH_TIMEOUT_MS = Number(process.env.LIBREOFFICE_LEGACY_BATCH_TIMEOUT_MS) || 45000;

// Publisher 95/97 default 35-color built-in palette (standard fixed table).
const PALETTE_P97 = [
    '#000000', // 0: Black
    '#ffffff', // 1: White
    '#ff0000', // 2: Red
    '#00ff00', // 3: Green
    '#0000ff', // 4: Blue
    '#ffff00', // 5: Yellow
    '#ff00ff', // 6: Magenta
    '#00ffff', // 7: Cyan
    '#808080', // 8: Gray 50%
    '#800000', // 9: Maroon / Dark Red
    '#008000', // 10: Dark Green
    '#000080', // 11: Navy
    '#808000', // 12: Olive
    '#800080', // 13: Purple
    '#008080', // 14: Teal
    '#c0c0c0', // 15: Silver / Light Gray
    '#ff8080', // 16: Light Red
    '#80ff80', // 17: Light Green
    '#8080ff', // 18: Light Blue
    '#ffff80', // 19: Light Yellow
    '#ff80ff', // 20: Light Magenta
    '#80ffff', // 21: Light Cyan
    '#ff9900', // 22: Orange
    '#993300', // 23: Brown
    '#333300', // 24: Dark Olive
    '#003300', // 25: Deep Green
    '#003366', // 26: Deep Teal
    '#000099', // 27: Royal Blue
    '#333399', // 28: Indigo
    '#333333', // 29: Dark Gray 80%
    '#99cc00', // 30: Lime Green
    '#ffcc00', // 31: Gold
    '#ff6600', // 32: Bright Orange
    '#666699', // 33: Slate Blue
    '#969696'  // 34: Gray 40%
];

// CP1252 lookup for 0x80..0x9F (\u2014 avoids literal em dash in source).
const CP1252_80_9F = [
    '\u20AC', '', '\u201A', '\u0192', '\u201E', '\u2026', '\u2020', '\u2021',
    '\u02C6', '\u2030', '\u0160', '\u2039', '\u0152', '', '\u017D', '',
    '', '\u2018', '\u2019', '\u201C', '\u201D', '\u2022', '\u2013', '\u2014',
    '\u02DC', '\u2122', '\u0161', '\u203A', '\u0153', '', '\u017E', '\u0178'
];

function roundMetric(val, decimals = 2) {
    if (!Number.isFinite(val)) return 0;
    const f = Math.pow(10, decimals);
    return Math.round(val * f) / f;
}

function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
}

function emuToMm(emu) {
    return roundMetric(emu / EMU_PER_MM, 2);
}

function emuToPt(emu) {
    return roundMetric(emu / EMU_PER_PT, 2);
}

function emuToPx(emu) {
    return roundMetric(emu / EMU_PER_PX, 2);
}

function toHexRgb(r, g, b) {
    const cr = clamp(Math.round(r), 0, 255).toString(16).padStart(2, '0');
    const cg = clamp(Math.round(g), 0, 255).toString(16).padStart(2, '0');
    const cb = clamp(Math.round(b), 0, 255).toString(16).padStart(2, '0');
    return `#${cr}${cg}${cb}`;
}

function parseHexRgb(hex) {
    if (typeof hex !== 'string') return null;
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
    if (!m) return null;
    return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}

function tintHexTowardWhite(hex, factor = 0.5) {
    const rgb = parseHexRgb(hex) || [0, 0, 0];
    const t = clamp(factor, 0, 1);
    return toHexRgb(
        rgb[0] + (255 - rgb[0]) * t,
        rgb[1] + (255 - rgb[1]) * t,
        rgb[2] + (255 - rgb[2]) * t
    );
}

function shadeHexTowardBlack(hex, factor = 0.5) {
    const rgb = parseHexRgb(hex) || [0, 0, 0];
    const t = clamp(factor, 0, 1);
    return toHexRgb(rgb[0] * (1 - t), rgb[1] * (1 - t), rgb[2] * (1 - t));
}

/**
 * Decode Windows-1252 buffer to UTF-8 string, normalizing Publisher inline controls.
 */
function decodeCp1252(buf) {
    if (!buf || buf.length === 0) return '';
    const input = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
    let out = '';
    for (let i = 0; i < input.length; i++) {
        const b = input[i];
        if (b >= 0x20 && b <= 0x7E) {
            out += String.fromCharCode(b);
        } else if (b >= 0xA0) {
            out += String.fromCharCode(b);
        } else if (b >= 0x80 && b <= 0x9F) {
            out += CP1252_80_9F[b - 0x80];
        } else if (b === 0x0B || b === 0x0A) {
            out += '\n';
        } else if (b === 0x0D) {
            if (i + 1 < input.length && input[i + 1] === 0x0A) continue;
            out += '\n';
        } else if (b === 0x09) {
            out += '\t';
        } else if (b === 0x05) {
            out += '#';
        }
    }
    return out;
}

/**
 * Decode Publisher 95/97/98 32-bit COLORREF into lowercase #rrggbb hex string (or null).
 */
function decodeColorRef(ref, ctx = null) {
    if (ref === null || ref === undefined) return null;
    const val = Number(ref) >>> 0;
    if (!Number.isFinite(val)) return null;
    if (val === 0xFFFFFFFF || val === 0xFEFFFFFF) return null;

    const tag = (val >>> 24) & 0xFF;
    const r = val & 0xFF;
    const g = (val >>> 8) & 0xFF;
    const b = (val >>> 16) & 0xFF;

    // 0x20: explicit BGR RGB literal (0x20BBGGRR)
    if (tag === 0x20) {
        return toHexRgb(r, g, b);
    }

    // 0x80 / 0x81 / 0x90: indexed tint/shade or scheme ref (low byte = index, byte2 = lum)
    if (tag === 0x80 || tag === 0x81 || tag === 0x90 || tag === 0xA0) {
        const customPal = ctx && Array.isArray(ctx.palette) ? ctx.palette : null;
        const idx = r;
        const baseHex = (customPal && customPal[idx])
            || PALETTE_P97[idx % PALETTE_P97.length]
            || '#808080';
        const lum = b;
        if (lum >= 0x80) {
            const factor = clamp((lum - 0x70) / 0x8F, 0.08, 0.92);
            return tintHexTowardWhite(baseHex, factor);
        }
        if (lum > 0) {
            const factor = clamp(1 - lum / 0x80, 0.08, 0.92);
            return shadeHexTowardBlack(baseHex, factor);
        }
        return baseHex;
    }

    // 0x00: low palette index 0..255 vs raw RGB
    if (tag === 0x00) {
        if (val <= 0xFF) {
            const customPal = ctx && Array.isArray(ctx.palette) ? ctx.palette : null;
            if (customPal && customPal[val]) return customPal[val];
            if (val < PALETTE_P97.length) return PALETTE_P97[val];
            return toHexRgb((val * 53) & 0xFF, (val * 97) & 0xFF, (val * 193) & 0xFF);
        }
        return toHexRgb(r, g, b);
    }

    // Fallback: interpret low 24 bits as BGR
    return toHexRgb(r, g, b);
}

/**
 * Decode Publisher 95/97/98 stroke width byte into points.
 */
function decodeLineWidthPt(code) {
    if (code === null || code === undefined) return 0;
    const n = Number(code);
    if (!Number.isFinite(n) || n <= 0) return 0;
    if (n === 0xFF) return 0;
    return roundMetric(n * 0.25, 2);
}

function readCfbStream(container, targetName) {
    if (!container || !CFB) return null;
    const direct = CFB.find(container, targetName) || CFB.find(container, '/' + targetName);
    if (direct && direct.content && direct.content.length > 0) {
        return Buffer.from(direct.content);
    }
    const lowerTarget = String(targetName).toLowerCase();
    const paths = container.FullPaths || [];
    const entries = container.FileIndex || [];
    for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        if (!entry || entry.type !== 2 || !entry.content || entry.content.length === 0) continue;
        const fullPath = String(paths[i] || entry.name || '').replace(/^Root Entry\/?/i, '');
        const baseName = fullPath.split('/').pop().toLowerCase();
        if (baseName === lowerTarget) {
            return Buffer.from(entry.content);
        }
    }
    return null;
}

/**
 * Collect all OLE sub-storages inside /Objects/Object N from the CFB container.
 */
function collectOleObjectStreams(container) {
    const out = new Map();
    if (!container || !Array.isArray(container.FileIndex)) return out;
    const paths = container.FullPaths || [];
    const entries = container.FileIndex || [];
    for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        if (!entry || entry.type !== 2 || !entry.content || entry.content.length === 0) continue;
        const fullPath = String(paths[i] || entry.name || '').replace(/^Root Entry\/?/i, '');
        const m = /(?:^|\/)Objects\/(Object\s+\d+)\/(.+)$/i.exec(fullPath);
        if (!m) continue;
        const objName = m[1].trim();
        const streamName = m[2].replace(/^[\x00-\x1F]+/, '').trim();
        if (!out.has(objName)) {
            out.set(objName, { name: objName, streams: {} });
        }
        out.get(objName).streams[streamName] = Buffer.from(entry.content);
    }
    return out;
}

/**
 * Fast check whether a file path or buffer is a legacy MS Publisher 95/97/98 (0x22) file.
 */
function isLegacyPub959798(filePathOrBuf) {
    if (!CFB) return false;
    try {
        const cfb = Buffer.isBuffer(filePathOrBuf)
            ? CFB.read(filePathOrBuf, { type: 'buffer' })
            : CFB.read(String(filePathOrBuf), { type: 'file' });
        const contents = readCfbStream(cfb, 'Contents');
        if (!contents || contents.length < 26) return false;
        const magic = contents.readUInt16LE(0);
        const verByte = contents[2];
        return (magic === 0xACE8 || magic === 0xACE7) && verByte === 0x22;
    } catch (_) {
        return false;
    }
}

/**
 * Find the embedded metafile/raster graphic slice inside a binary buffer (0x0021 or OlePres000).
 */
function extractGraphicFromBinary(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 16) return null;

    // 1. Placeable Aldus WMF (D7 CD C6 9A)
    const maxScan = Math.min(buf.length - 22, 128);
    for (let off = 0; off <= maxScan; off++) {
        if (buf[off] === 0xD7 && buf[off + 1] === 0xCD && buf[off + 2] === 0xC6 && buf[off + 3] === 0x9A) {
            // Check inner standard WMF header at off + 22
            if (off + 32 <= buf.length && buf[off + 22] === 0x01 && buf[off + 23] === 0x00 && buf[off + 24] === 0x09 && buf[off + 25] === 0x00) {
                const words = buf.readUInt32LE(off + 28);
                const byteLen = words > 0 && (off + 22 + words * 2 <= buf.length) ? (22 + words * 2) : (buf.length - off);
                return { ext: '.wmf', buf: buf.subarray(off, off + byteLen), hasApm: true };
            }
            return { ext: '.wmf', buf: buf.subarray(off), hasApm: true };
        }
    }

    // 2. Raw Memory WMF (01 00 09 00 00 03)
    for (let off = 0; off <= Math.min(buf.length - 18, 128); off++) {
        if (buf[off] === 0x01 && buf[off + 1] === 0x00 && buf[off + 2] === 0x09 && buf[off + 3] === 0x00 &&
            buf[off + 4] === 0x00 && buf[off + 5] === 0x03) {
            const words = buf.readUInt32LE(off + 6);
            const byteLen = (words >= 9 && off + words * 2 <= buf.length) ? (words * 2) : (buf.length - off);
            return { ext: '.wmf', buf: buf.subarray(off, off + byteLen), hasApm: false };
        }
    }

    // 3. EMF (01 00 00 00 ... " EMF" at +0x28)
    for (let off = 0; off <= Math.min(buf.length - 48, 128); off++) {
        if (buf[off] === 0x01 && buf[off + 1] === 0x00 && buf[off + 2] === 0x00 && buf[off + 3] === 0x00 &&
            buf[off + 40] === 0x20 && buf[off + 41] === 0x45 && buf[off + 42] === 0x4D && buf[off + 43] === 0x46) {
            const nBytes = buf.readUInt32LE(off + 48);
            const byteLen = (nBytes >= 88 && off + nBytes <= buf.length) ? nBytes : (buf.length - off);
            return { ext: '.emf', buf: buf.subarray(off, off + byteLen), hasApm: true };
        }
    }

    // 4. PNG / JPEG / BMP
    for (let off = 0; off <= Math.min(buf.length - 16, 128); off++) {
        if (buf[off] === 0x89 && buf[off + 1] === 0x50 && buf[off + 2] === 0x4E && buf[off + 3] === 0x47) {
            return { ext: '.png', buf: buf.subarray(off), isRaster: true };
        }
        if (buf[off] === 0xFF && buf[off + 1] === 0xD8 && buf[off + 2] === 0xFF) {
            return { ext: '.jpg', buf: buf.subarray(off), isRaster: true };
        }
        if (buf[off] === 0x42 && buf[off + 1] === 0x4D) {
            const bmpSize = buf.readUInt32LE(off + 2);
            const end = (bmpSize > 14 && off + bmpSize <= buf.length) ? (off + bmpSize) : buf.length;
            return { ext: '.bmp', buf: buf.subarray(off, end), isRaster: false };
        }
    }

    return null;
}

/**
 * Wrap raw memory WMF (01 00 09 00 00 03) with a 22-byte Aldus Placeable Metafile header
 * if LibreOffice fallback requires explicit bounding box coordinates.
 */
function wrapRawWmfWithApm(rawWmf, widthTwips = 1440, heightTwips = 1440) {
    if (!Buffer.isBuffer(rawWmf) || rawWmf.length < 18) return rawWmf;
    if (rawWmf[0] === 0xD7 && rawWmf[1] === 0xCD && rawWmf[2] === 0xC6 && rawWmf[3] === 0x9A) {
        return rawWmf;
    }
    const hdr = Buffer.alloc(22, 0);
    hdr.writeUInt32LE(0x9AC6CDD7, 0);
    hdr.writeUInt16LE(0, 4); // hmF
    hdr.writeInt16LE(0, 6); // left
    hdr.writeInt16LE(0, 8); // top
    hdr.writeInt16LE(clamp(Math.round(widthTwips), 100, 32000), 10); // right
    hdr.writeInt16LE(clamp(Math.round(heightTwips), 100, 32000), 12); // bottom
    hdr.writeUInt16LE(1440, 14); // inch (twips per inch)
    let checksum = 0;
    for (let i = 0; i < 20; i += 2) {
        checksum ^= hdr.readUInt16LE(i);
    }
    hdr.writeUInt16LE(checksum & 0xFFFF, 20);
    return Buffer.concat([hdr, rawWmf]);
}

/**
 * Parse 0x001E Font Table chunk cleanly with bounds checks.
 */
function parseFontTable001E(data) {
    const fonts = [];
    if (!Buffer.isBuffer(data) || data.length < 10) return fonts;
    const count = data.readUInt16LE(4);
    if (count === 0 || count > 1024) return fonts;

    // Scan printable Windows font-name style C strings inside 0x001E after header
    let pos = 8;
    while (pos < data.length && fonts.length < count) {
        while (pos < data.length && data[pos] < 0x20) pos++;
        if (pos >= data.length) break;
        const start = pos;
        while (pos < data.length && data[pos] !== 0 && data[pos] >= 0x20 && data[pos] < 0x7F && (pos - start) < 64) {
            pos++;
        }
        if (pos < data.length && data[pos] === 0 && pos - start >= 2) {
            const candidate = data.subarray(start, pos).toString('latin1').trim();
            if (/^[A-Za-z][A-Za-z0-9\s\-]{1,40}$/.test(candidate)) {
                fonts.push(candidate);
            }
        }
        pos++;
    }
    return fonts;
}

/**
 * Parse 0x001F BorderArt chunk (auto-detecting W16 vs W32 header).
 * Extracts slot name, bandTwips, and up to 8 WMF edge/corner tiles per slot.
 */
function parseBorderArt001F(data) {
    const slots = new Map();
    if (!Buffer.isBuffer(data) || data.length < 0x16) return slots;

    let hdrBase = 0;
    let slotCount = 0;
    let freeHead = 0xFFFFFFFF;
    let isW32 = false;
    let invalidSentinel = 0xFFFFFFFF;

    // Auto-detect W32 vs W16 layout
    if (data.length >= 0x16) {
        const w32a = data.readUInt32LE(4);
        const w32b = data.readUInt32LE(8);
        const w32sz = data.readUInt32LE(12);
        if (w32a > 0 && w32a === w32b && w32a <= MAX_BORDERART_SLOTS && w32sz <= data.length - 0x16) {
            isW32 = true;
            hdrBase = 0x16;
            slotCount = w32a;
            freeHead = data.readUInt32LE(0x12);
            invalidSentinel = 0xFFFFFFFF;
        }
    }
    if (!isW32 && data.length >= 0x0E) {
        const w16a = data.readUInt16LE(4);
        const w16b = data.readUInt16LE(6);
        const w16sz = data.readUInt16LE(8);
        if (w16a > 0 && w16a === w16b && w16a <= MAX_BORDERART_SLOTS && w16sz <= data.length - 0x0E) {
            isW32 = false;
            hdrBase = 0x0E;
            slotCount = w16a;
            freeHead = data.readUInt16LE(0x0C);
            invalidSentinel = 0xFFFF;
        }
    }

    if (slotCount === 0) return slots;

    const stride = isW32 ? 4 : 2;
    // Slot offset table holds (slotCount + 1) entries (last entry is chunk data end sentinel).
    const tableEnd = hdrBase + (slotCount + 1) * stride;
    if (hdrBase + slotCount * stride > data.length) return slots;

    const readSlotWord = (slotIdx) => {
        const off = hdrBase + slotIdx * stride;
        if (off + stride > data.length) return invalidSentinel;
        return isW32 ? data.readUInt32LE(off) : data.readUInt16LE(off);
    };

    // Walk free chain to exclude freed slots cleanly
    const freeSet = new Set();
    let cur = freeHead;
    let guard = 0;
    while (cur !== invalidSentinel && cur < slotCount && !freeSet.has(cur) && guard < slotCount) {
        freeSet.add(cur);
        cur = readSlotWord(cur);
        guard++;
    }

    // Collect valid active entry offsets (always relative to hdrBase)
    const activeSlots = [];
    for (let s = 0; s < slotCount; s++) {
        if (freeSet.has(s)) continue;
        const rawVal = readSlotWord(s);
        if (rawVal === invalidSentinel) continue;
        const entryOff = hdrBase + rawVal;
        if (entryOff < hdrBase + slotCount * stride || entryOff + 0x42 > data.length) continue;
        activeSlots.push({ slot: s, entryOff });
    }
    activeSlots.sort((a, b) => a.entryOff - b.entryOff);

    for (let i = 0; i < activeSlots.length; i++) {
        const { slot, entryOff } = activeSlots[i];
        const nextEntryOff = (i + 1 < activeSlots.length) ? activeSlots[i + 1].entryOff : data.length;
        const entryEnd = Math.min(data.length, Math.max(entryOff + 0x42, nextEntryOff));

        const refCount = data.readUInt16LE(entryOff);
        // 42-byte null-terminated ASCII/CP1252 BorderArt name at +0x02..+0x2B
        const nameSlice = data.subarray(entryOff + 0x02, entryOff + 0x2C);
        const nulPos = nameSlice.indexOf(0);
        const name = decodeCp1252(nulPos >= 0 ? nameSlice.subarray(0, nulPos) : nameSlice).trim() || `BorderArt ${slot}`;

        const bandTwips = data.readUInt16LE(entryOff + 0x2C) || 240;
        const edgeW = data.readUInt16LE(entryOff + 0x2E) || 0;
        const edgeH = data.readUInt16LE(entryOff + 0x30) || 0;

        // 8 tile offsets at +0x32..+0x41 relative to entryOff
        const tiles = [];
        for (let t = 0; t < 8; t++) {
            const tileRel = data.readUInt16LE(entryOff + 0x32 + t * 2);
            if (tileRel === 0 || tileRel === 0xFFFF) {
                tiles.push(null);
                continue;
            }
            const tileStart = entryOff + tileRel;
            if (tileStart + 18 > entryEnd) {
                tiles.push(null);
                continue;
            }
            // WMF starts with 01 00 09 00 00 03 (mtSize dword at +0x06 in 16-bit words)
            let wmfBuf = null;
            if (data[tileStart] === 0x01 && data[tileStart + 1] === 0x00 &&
                data[tileStart + 2] === 0x09 && data[tileStart + 3] === 0x00) {
                const words = data.readUInt32LE(tileStart + 6);
                const byteLen = (words >= 9 && tileStart + words * 2 <= data.length)
                    ? (words * 2)
                    : (entryEnd - tileStart);
                wmfBuf = data.subarray(tileStart, tileStart + byteLen);
            } else {
                const found = extractGraphicFromBinary(data.subarray(tileStart, entryEnd));
                if (found && found.ext === '.wmf') {
                    wmfBuf = found.buf;
                }
            }
            if (wmfBuf && wmfBuf.length >= 18) {
                const sha256 = crypto.createHash('sha256').update(wmfBuf).digest('hex');
                tiles.push({ index: t, sha256, ext: '.wmf', buf: wmfBuf });
            } else {
                tiles.push(null);
            }
        }

        if (tiles.some(Boolean)) {
            slots.set(slot, { slot, refCount, name, bandTwips, edgeW, edgeH, tiles });
        }
    }
    return slots;
}

function parseSvgViewBox(svgText) {
    const vbMatch = /viewBox\s*=\s*["']\s*([^"']+)\s*["']/i.exec(String(svgText || ''));
    if (!vbMatch) return [0, 0, 100, 100];
    const parts = vbMatch[1].trim().split(/[\s,]+/).map(Number);
    if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) {
        return parts;
    }
    return [0, 0, 100, 100];
}

function isWhiteFillPaint(fillVal) {
    if (!fillVal || typeof fillVal !== 'string') return false;
    const s = fillVal.trim().toLowerCase().replace(/\s+/g, '');
    return s === '#fff' || s === '#ffffff' || s === 'white' || s === 'rgb(255,255,255)';
}

function extractPaintAttrOrStyle(tag, propName) {
    const attrRe = new RegExp(`\\b${propName}\\s*=\\s*["']([^"']+)["']`, 'i');
    const mAttr = attrRe.exec(tag);
    if (mAttr) return mAttr[1].trim();
    const mStyle = /\bstyle\s*=\s*["']([^"']+)["']/i.exec(tag);
    if (mStyle) {
        const propRe = new RegExp(`(?:^|;)\\s*${propName}\\s*:\\s*([^;]+)`, 'i');
        const mProp = propRe.exec(mStyle[1]);
        if (mProp) return mProp[1].trim();
    }
    return null;
}

/**
 * Compute tight bounding box for a pure axis-aligned rectangular path (M/L/H/V/Z only).
 * Returns null if the path contains curves (glyphs, circles) or fewer than 3 points.
 */
function computeSimpleRectPathBounds(dAttr) {
    if (!dAttr || typeof dAttr !== 'string') return null;
    if (/[cCsSqQtTaA]/.test(dAttr)) return null;
    const tokens = dAttr.match(/[mMlLhHvVzZ]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
    if (!tokens || tokens.length < 4) return null;

    let cmd = '';
    let i = 0;
    let cx = 0;
    let cy = 0;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    let pts = 0;

    const record = (x, y) => {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        pts++;
    };

    while (i < tokens.length) {
        if (/^[a-zA-Z]$/.test(tokens[i])) {
            cmd = tokens[i++];
            if (cmd === 'z' || cmd === 'Z') continue;
        }
        if (cmd === 'M' || cmd === 'L') {
            if (i + 1 >= tokens.length) break;
            cx = parseFloat(tokens[i++]);
            cy = parseFloat(tokens[i++]);
            record(cx, cy);
            if (cmd === 'M') cmd = 'L';
        } else if (cmd === 'm' || cmd === 'l') {
            if (i + 1 >= tokens.length) break;
            cx += parseFloat(tokens[i++]);
            cy += parseFloat(tokens[i++]);
            record(cx, cy);
            if (cmd === 'm') cmd = 'l';
        } else if (cmd === 'H') {
            cx = parseFloat(tokens[i++]);
            record(cx, cy);
        } else if (cmd === 'h') {
            cx += parseFloat(tokens[i++]);
            record(cx, cy);
        } else if (cmd === 'V') {
            cy = parseFloat(tokens[i++]);
            record(cx, cy);
        } else if (cmd === 'v') {
            cy += parseFloat(tokens[i++]);
            record(cx, cy);
        } else {
            return null;
        }
    }

    if (pts < 3 || !Number.isFinite(minX)) return null;
    return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

/**
 * Remove opaque full-canvas white backdrop <rect> and rectangular <path> elements from SVG text.
 */
function stripOpaqueWhiteBackdropFromSvg(svgText) {
    if (!svgText || typeof svgText !== 'string') return svgText;
    const [, , vbW, vbH] = parseSvgViewBox(svgText);
    if (!(vbW > 0) || !(vbH > 0)) return svgText;
    const areaThresholdW = vbW * 0.88;
    const areaThresholdH = vbH * 0.88;

    let out = svgText.replace(/<rect\b[^>]*>(?:\s*<\/rect>)?/gi, (tag) => {
        const fill = extractPaintAttrOrStyle(tag, 'fill');
        if (!isWhiteFillPaint(fill)) return tag;
        const wMatch = /\bwidth\s*=\s*["']([^"']+)["']/i.exec(tag);
        const hMatch = /\bheight\s*=\s*["']([^"']+)["']/i.exec(tag);
        const w = wMatch ? parseFloat(wMatch[1]) : 0;
        const h = hMatch ? parseFloat(hMatch[1]) : 0;
        const pctFull = (wMatch && wMatch[1].includes('%') && w >= 88) && (hMatch && hMatch[1].includes('%') && h >= 88);
        if (pctFull || (w >= areaThresholdW && h >= areaThresholdH)) {
            return '';
        }
        return tag;
    });

    out = out.replace(/<path\b[^>]*>(?:\s*<\/path>)?/gi, (tag) => {
        const fill = extractPaintAttrOrStyle(tag, 'fill');
        if (!isWhiteFillPaint(fill)) return tag;
        const dMatch = /\bd\s*=\s*["']([^"']+)["']/i.exec(tag);
        if (!dMatch) return tag;
        const bounds = computeSimpleRectPathBounds(dMatch[1]);
        if (bounds && bounds.width >= areaThresholdW && bounds.height >= areaThresholdH) {
            return '';
        }
        return tag;
    });

    return out;
}

/**
 * Clean a LibreOffice-converted SVG into valid self-contained SVG 1.1 vector fragments
 * with unbound OOO/presentation metadata removed and unique scoped IDs.
 */
function cleanLibreOfficeTileSvg(svgText, uniquePrefix) {
    if (!svgText || typeof svgText !== 'string') return null;
    const [vbX, vbY, vbW, vbH] = parseSvgViewBox(svgText);
    const openStart = svgText.search(/<svg[\s>]/i);
    if (openStart < 0) return null;
    const openEnd = svgText.indexOf('>', openStart);
    const closeStart = svgText.lastIndexOf('</svg>');
    if (openEnd < 0 || closeStart <= openEnd) return null;

    let inner = svgText.slice(openEnd + 1, closeStart);
    // Strip LibreOffice internal metadata & clip defs referencing presentation_clip_path
    inner = inner
        .replace(/<defs\b[^>]*class\s*=\s*["'](?:ClipPathGroup|TextShapeIndex|EmbeddedBulletChars|BulletChars)[^"']*["'][^>]*>[\s\S]*?<\/defs>/gi, '')
        .replace(/<ooo:[^>]*>[\s\S]*?<\/ooo:[^>]*>/gi, '')
        .replace(/<ooo:[^>]+\/>/gi, '')
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<title[\s\S]*?<\/title>/gi, '')
        .replace(/<desc[\s\S]*?<\/desc>/gi, '')
        .replace(/<rect\b[^>]*\bclass\s*=\s*["']BoundingBox["'][^>]*>(?:\s*<\/rect>)?/gi, '')
        .replace(/\s+(?:ooo|presentation|smil|anim|draw|office|text|style|fo|meta):[A-Za-z0-9_-]+\s*=\s*["'][^"']*["']/gi, '')
        .replace(/\s+clip-path\s*=\s*["']url\(#presentation_clip_path[^"']*\)["']/gi, '')
        .replace(/\s+(?:visibility\s*=\s*["']hidden["']|display\s*=\s*["']none["'])/gi, '');

    // Strip any opaque white canvas backdrop rect/path inside this tile using original tile viewBox
    const wrappedForStrip = `<svg viewBox="${vbX} ${vbY} ${vbW} ${vbH}">${inner}</svg>`;
    const strippedWrapped = stripOpaqueWhiteBackdropFromSvg(wrappedForStrip);
    const sOpenEnd = strippedWrapped.indexOf('>');
    const sCloseStart = strippedWrapped.lastIndexOf('</svg>');
    inner = strippedWrapped.slice(sOpenEnd + 1, sCloseStart).trim();

    // Rewrite id="X" / url(#X) / href="#X" cleanly to prevent cross-tile ID collisions
    const safePrefix = String(uniquePrefix || 't').replace(/[^A-Za-z0-9_-]/g, '_');
    const idSet = new Set();
    inner = inner.replace(/\bid\s*=\s*["']([^"']+)["']/g, (_, idVal) => {
        idSet.add(idVal);
        return `id="${safePrefix}_${idVal}"`;
    });
    if (idSet.size > 0) {
        inner = inner.replace(/url\(#([^)]+)\)/g, (full, idVal) => (idSet.has(idVal) ? `url(#${safePrefix}_${idVal})` : full));
        inner = inner.replace(/\b((?:xlink:)?href\s*=\s*["'])#([^"']+)(["'])/g, (full, p1, idVal, p3) => (
            idSet.has(idVal) ? `${p1}#${safePrefix}_${idVal}${p3}` : full
        ));
    }

    if (!inner || inner.trim().length === 0) return null;
    return { vbX, vbY, vbW, vbH, inner };
}

/**
 * Assemble 4 narrow perimeter strip SVGs (top, bottom, left, right) for a BorderArt frame,
 * leaving the page center completely open and placing them behind all page elements.
 */
function buildBorderArtEdgeStrips(borderArtEntry, geom, svgBySha256, pngBySha256) {
    if (!borderArtEntry || !(geom.widthMm > 4) || !(geom.heightMm > 4)) return [];

    // bandTwips is 20ths of a point (1 twip = 25.4 / 1440 mm)
    const rawBandMm = borderArtEntry.bandTwips * 25.4 / 1440;
    const bandMm = roundMetric(clamp(rawBandMm, 2.5, Math.min(geom.widthMm, geom.heightMm) * 0.35), 2);
    const bandPt = roundMetric(bandMm * 72 / 25.4, 2);
    const widthPt = Math.max(4, geom.widthPt);
    const heightPt = Math.max(4, geom.heightPt);

    const tileAssets = borderArtEntry.tiles.map((t, idx) => {
        if (!t) return null;
        const svgBuf = svgBySha256 && svgBySha256.get(t.sha256);
        if (svgBuf) {
            const cleaned = cleanLibreOfficeTileSvg(svgBuf.toString('utf8'), `ba${idx}_${t.sha256.slice(0, 6)}`);
            if (cleaned) return { kind: 'svg', sha256: t.sha256, ...cleaned };
        }
        const pngBuf = pngBySha256 && pngBySha256.get(t.sha256);
        if (pngBuf) {
            return {
                kind: 'png',
                sha256: t.sha256,
                vbX: 0,
                vbY: 0,
                vbW: 100,
                vbH: 100,
                pngDataUri: `data:image/png;base64,${pngBuf.toString('base64')}`
            };
        }
        return null;
    });

    const fallbackTile = tileAssets.find(Boolean);
    if (!fallbackTile) return [];
    const getTile = (idx, altIdx) => tileAssets[idx] || (altIdx !== undefined ? tileAssets[altIdx] : null) || fallbackTile;

    const renderTileFragment = (tile, x, y, w, h) => {
        if (!tile || !(w > 0.1) || !(h > 0.1)) return '';
        const rx = roundMetric(x, 2);
        const ry = roundMetric(y, 2);
        const rw = roundMetric(w, 2);
        const rh = roundMetric(h, 2);
        if (tile.kind === 'png') {
            return `<image href="${tile.pngDataUri}" x="${rx}" y="${ry}" width="${rw}" height="${rh}" preserveAspectRatio="none"/>`;
        }
        return `<svg x="${rx}" y="${ry}" width="${rw}" height="${rh}" viewBox="${tile.vbX} ${tile.vbY} ${tile.vbW} ${tile.vbH}" preserveAspectRatio="none">${tile.inner}</svg>`;
    };

    const wrapStripSvg = (stripWPt, stripHPt, bodyFragments) => {
        const wAttr = roundMetric(stripWPt, 2);
        const hAttr = roundMetric(stripHPt, 2);
        return Buffer.from(
            `<svg xmlns="http://www.w3.org/2000/svg" width="${wAttr}pt" height="${hAttr}pt" viewBox="0 0 ${wAttr} ${hAttr}" fill-rule="evenodd" stroke-linejoin="round">${bodyFragments.join('')}</svg>`,
            'utf8'
        );
    };

    const tTL = getTile(0, 1);
    const tT = getTile(1, 0);
    const tTR = getTile(2, 0);
    const tR = getTile(3, 1);
    const tBR = getTile(4, 2);
    const tB = getTile(5, 1);
    const tBL = getTile(6, 0);
    const tL = getTile(7, 3);

    const strips = [];
    const innerWPt = Math.max(0, widthPt - 2 * bandPt);
    const innerHPt = Math.max(0, heightPt - 2 * bandPt);
    const innerHMm = Math.max(0.5, geom.heightMm - 2 * bandMm);

    // 1. Top strip (TL + repeated T + TR)
    {
        const parts = [];
        parts.push(renderTileFragment(tTL, 0, 0, bandPt, bandPt));
        if (innerWPt > 0.5) {
            const aspectT = clamp(tT.vbW / tT.vbH, 0.4, 3);
            const countH = clamp(Math.round(innerWPt / (bandPt * aspectT)), 1, 80);
            const cellW = innerWPt / countH;
            for (let i = 0; i < countH; i++) {
                parts.push(renderTileFragment(tT, bandPt + i * cellW, 0, cellW, bandPt));
            }
        }
        parts.push(renderTileFragment(tTR, widthPt - bandPt, 0, bandPt, bandPt));
        strips.push({
            side: 'top',
            xMm: geom.xMm,
            yMm: geom.yMm,
            widthMm: geom.widthMm,
            heightMm: bandMm,
            svgBuf: wrapStripSvg(widthPt, bandPt, parts)
        });
    }

    // 2. Bottom strip (BL + repeated B + BR)
    {
        const parts = [];
        parts.push(renderTileFragment(tBL, 0, 0, bandPt, bandPt));
        if (innerWPt > 0.5) {
            const aspectB = clamp(tB.vbW / tB.vbH, 0.4, 3);
            const countH = clamp(Math.round(innerWPt / (bandPt * aspectB)), 1, 80);
            const cellW = innerWPt / countH;
            for (let i = 0; i < countH; i++) {
                parts.push(renderTileFragment(tB, bandPt + i * cellW, 0, cellW, bandPt));
            }
        }
        parts.push(renderTileFragment(tBR, widthPt - bandPt, 0, bandPt, bandPt));
        strips.push({
            side: 'bottom',
            xMm: geom.xMm,
            yMm: roundMetric(geom.yMm + geom.heightMm - bandMm, 2),
            widthMm: geom.widthMm,
            heightMm: bandMm,
            svgBuf: wrapStripSvg(widthPt, bandPt, parts)
        });
    }

    // 3. Left strip (between top and bottom strips)
    if (innerHPt > 0.5) {
        const parts = [];
        const aspectL = clamp(tL.vbH / tL.vbW, 0.4, 3);
        const countV = clamp(Math.round(innerHPt / (bandPt * aspectL)), 1, 80);
        const cellH = innerHPt / countV;
        for (let i = 0; i < countV; i++) {
            parts.push(renderTileFragment(tL, 0, i * cellH, bandPt, cellH));
        }
        strips.push({
            side: 'left',
            xMm: geom.xMm,
            yMm: roundMetric(geom.yMm + bandMm, 2),
            widthMm: bandMm,
            heightMm: roundMetric(innerHMm, 2),
            svgBuf: wrapStripSvg(bandPt, innerHPt, parts)
        });
    }

    // 4. Right strip (between top and bottom strips)
    if (innerHPt > 0.5) {
        const parts = [];
        const aspectR = clamp(tR.vbH / tR.vbW, 0.4, 3);
        const countV = clamp(Math.round(innerHPt / (bandPt * aspectR)), 1, 80);
        const cellH = innerHPt / countV;
        for (let i = 0; i < countV; i++) {
            parts.push(renderTileFragment(tR, 0, i * cellH, bandPt, cellH));
        }
        strips.push({
            side: 'right',
            xMm: roundMetric(geom.xMm + geom.widthMm - bandMm, 2),
            yMm: roundMetric(geom.yMm + bandMm, 2),
            widthMm: bandMm,
            heightMm: roundMetric(innerHMm, 2),
            svgBuf: wrapStripSvg(bandPt, innerHPt, parts)
        });
    }

    return strips;
}

/**
 * Parse Contents 0x002EF0DE Text Store into ordered CP1252 blocks and split table cell arrays.
 */
function parseLegacyTextStore(contents, textOff) {
    const blocks = [];
    if (!Buffer.isBuffer(contents) || !textOff || textOff + 0x16 > contents.length) {
        return blocks;
    }
    const sig = contents.readUInt32LE(textOff);
    if (sig !== 0x002EF0DE) return blocks;

    let tBase = contents.readUInt32LE(textOff + 0x0E);
    let tEnd = contents.readUInt32LE(textOff + 0x12);
    if (tBase < textOff && textOff + tBase < contents.length) {
        // Handle relative offset variant defensively
        tBase += textOff;
        if (tEnd < tBase) tEnd += textOff;
    }
    if (tBase >= contents.length || tEnd <= tBase || tEnd > contents.length) {
        return blocks;
    }

    const rawTextBuf = contents.subarray(tBase, tEnd);
    const rawBlocks = [];
    let start = 0;
    for (let i = 0; i < rawTextBuf.length; i++) {
        if (rawTextBuf[i] === 0x0C) {
            rawBlocks.push(rawTextBuf.subarray(start, i));
            start = i + 1;
        }
    }
    if (start < rawTextBuf.length) {
        rawBlocks.push(rawTextBuf.subarray(start));
    }

    for (const blkBuf of rawBlocks) {
        const cellSegments = [];
        let segStart = 0;
        for (let i = 0; i < blkBuf.length; i++) {
            if (blkBuf[i] === 0x0F) {
                cellSegments.push(decodeCp1252(blkBuf.subarray(segStart, i)));
                segStart = i + 1;
            }
        }
        cellSegments.push(decodeCp1252(blkBuf.subarray(segStart)));
        // Drop empty trailing segment left by terminal 0x0F separator
        if (cellSegments.length > 1 && cellSegments[cellSegments.length - 1] === '') {
            cellSegments.pop();
        }
        const fullText = cellSegments.join(cellSegments.length > 1 ? '\t' : '').trimEnd();
        blocks.push({
            cells: cellSegments,
            text: fullText
        });
    }
    return blocks;
}

/**
 * Parse a single 0x0000..0x0008 Shape record from Contents.
 */
function parseLegacyShapeChunk(chunk, isP98, ctx) {
    const data = chunk.data;
    if (!data || data.length < 0x28) return null;
    const type = chunk.type;
    if (type > 0x0008) return null;

    const rotRaw = data.readUInt16LE(0x04);
    const rotationDeg = roundMetric((rotRaw % 3600) / 10, 2);

    const l = data.readInt32LE(0x06);
    const t = data.readInt32LE(0x0A);
    const r = data.readInt32LE(0x0E);
    const b = data.readInt32LE(0x12);
    const isZeroBox = (l === 0 && t === 0 && r === 0 && b === 0) || (r <= l && b <= t && (r === l || b === t) && type !== 0x0004 && type !== 0x0005);

    const shift = isP98 ? 8 : 0;
    if (0x27 + shift > data.length) return null;

    const flags16 = data.readUInt16LE(0x16);
    const hasShadow = Boolean(flags16 & 0x0001);
    const fillRef = data.readUInt32LE(0x18);
    const backRef = data.readUInt32LE(0x1C);
    const fillStyle = data[0x20];
    const penStyle = data[0x21 + shift];
    const lwCode = data[0x22 + shift];
    const lineRef = data.readUInt32LE(0x23 + shift);

    let rectFillRef = null;
    if (type === 0x0005 && 0x32 + shift <= data.length) {
        rectFillRef = data.readUInt32LE(0x2E + shift);
    }

    let borderArtSlot = -1;
    if ((type === 0x0000 || type === 0x0001 || type === 0x0002 || type === 0x0003 || type === 0x0005) &&
        0x2B + shift <= data.length) {
        borderArtSlot = data.readInt16LE(0x29 + shift);
    }

    let textId = 0xFFFF;
    if ((type === 0x0000 || type === 0x0001) && 0x48 + shift <= data.length) {
        textId = data.readUInt16LE(0x46 + shift);
    }

    const fillColor = (fillStyle >= 2) ? decodeColorRef(fillRef, ctx) : null;
    const backColor = (fillStyle >= 2) ? decodeColorRef(backRef, ctx) : null;
    const strokeWidthPt = decodeLineWidthPt(lwCode);
    const strokeColor = strokeWidthPt > 0 ? decodeColorRef(lineRef, ctx) : null;

    // Parse 0x0001 Table Grid geometry if present
    let tableGrid = null;
    const tblMinOff = 0x6A + shift;
    if (type === 0x0001 && data.length >= tblMinOff) {
        const numCols = data.readUInt16LE(0x4A + shift);
        const numRows = data.readUInt16LE(0x50 + shift);
        if (numCols >= 1 && numCols <= MAX_TABLE_COLS && numRows >= 1 && numRows <= MAX_TABLE_ROWS) {
            const boxW = Math.max(1, r - l);
            const boxH = Math.max(1, b - t);
            const colWidthsEmu = [];
            let prevStopX = 0;
            const colTableEnd = tblMinOff + numCols * 14;
            if (colTableEnd <= data.length) {
                for (let c = 0; c < numCols; c++) {
                    const cOff = tblMinOff + c * 14;
                    const stopX = data.readUInt32LE(cOff);
                    const nomW = data.readUInt32LE(cOff + 8);
                    const derived = (stopX > prevStopX) ? (stopX - prevStopX) : nomW;
                    prevStopX = Math.max(prevStopX, stopX);
                    colWidthsEmu.push(Math.max(EMU_PER_PT, derived || Math.round(boxW / numCols)));
                }
            } else {
                for (let c = 0; c < numCols; c++) colWidthsEmu.push(Math.round(boxW / numCols));
            }
            const totalColW = colWidthsEmu.reduce((s, v) => s + v, 0) || boxW;
            const colScale = boxW / totalColW;
            const scaledColWidthsEmu = colWidthsEmu.map((w) => w * colScale);

            // Attempt reading cumulative row bottoms cleanly, falling back to uniform row heights
            const rowHeightsEmu = [];
            const rowTableStart = colTableEnd;
            const remBytes = Math.max(0, data.length - rowTableStart);
            const rowStride = numRows > 0 ? Math.floor(remBytes / numRows) : 0;
            let parsedRowsOk = false;
            if (rowStride >= 4 && rowStride <= 32) {
                const bottoms = [];
                let prevY = 0;
                let monotonic = true;
                for (let rw = 0; rw < numRows; rw++) {
                    const y = data.readUInt32LE(rowTableStart + rw * rowStride);
                    if (y <= prevY || y > boxH * 1.5) {
                        monotonic = false;
                        break;
                    }
                    bottoms.push(y);
                    prevY = y;
                }
                if (monotonic && bottoms.length === numRows) {
                    let last = 0;
                    for (const y of bottoms) {
                        rowHeightsEmu.push(Math.max(EMU_PER_PT, y - last));
                        last = y;
                    }
                    const totalRowH = rowHeightsEmu.reduce((s, v) => s + v, 0) || boxH;
                    const rowScale = boxH / totalRowH;
                    for (let rw = 0; rw < numRows; rw++) rowHeightsEmu[rw] *= rowScale;
                    parsedRowsOk = true;
                }
            }
            if (!parsedRowsOk) {
                for (let rw = 0; rw < numRows; rw++) {
                    rowHeightsEmu.push(boxH / numRows);
                }
            }

            tableGrid = {
                numCols,
                numRows,
                colWidthsEmu: scaledColWidthsEmu,
                rowHeightsEmu
            };
        }
    }

    return {
        id: chunk.id,
        parentId: chunk.parentId,
        type,
        l,
        t,
        r,
        b,
        isZeroBox,
        rotationDeg,
        flags16,
        hasShadow,
        fillStyle,
        fillRef,
        backRef,
        fillColor,
        backColor,
        penStyle,
        lwCode,
        strokeWidthPt,
        strokeColor,
        rectFillRef,
        borderArtSlot,
        textId,
        tableGrid,
        rawData: data
    };
}

/**
 * Recursively flatten children of a PAGE or GROUP chunk in paint order.
 */
function collectPageElements(pageChunk, chunksById, isP98 = false) {
    const items = [];
    const data = pageChunk.data;
    if (!data || data.length < 0x24) {
        return { pageKind: 0, flag08: 0, items };
    }
    const isP98Page = data[2] === 0x1E;
    const flag08 = data.readUInt16LE(0x08);
    const pageKind = isP98Page
        ? (data.length >= 0x1E ? data.readUInt16LE(0x1C) : 0)
        : data.readUInt16LE(0x18);
    const childCount = isP98Page
        ? (data.length >= 0x20 ? data.readUInt16LE(0x1E) : 0)
        : data.readUInt16LE(0x1A);
    const childStart = isP98Page ? 0x28 : 0x24;

    const topChildIds = [];
    const visited = new Set([pageChunk.id]);
    const walkContainer = (chunkId, depth) => {
        if (depth > MAX_GROUP_DEPTH || items.length >= MAX_CHILDREN) return;
        const c = chunksById.get(chunkId);
        if (!c || !c.data) return;

        if (c.type >= 0x0000 && c.type <= 0x0008) {
            items.push(c);
            return;
        }
        if (c.type !== 0x000F) return; // Only recurse into GROUP (0x000F)

        const gData = c.data;
        const isP98Grp = Boolean(isP98) || (gData.length >= 0x2C && gData[2] === 0x1E);
        let gCount = 0;
        let gStart = 0x22;
        if (isP98Grp && gData.length >= 0x2C) {
            gCount = gData.readUInt16LE(0x20);
            gStart = 0x2A;
        } else if (gData.length >= 0x22) {
            gCount = gData.readUInt16LE(0x18);
            gStart = 0x22;
        }
        const safeCount = Math.min(gCount, MAX_CHILDREN);
        for (let k = 0; k < safeCount && gStart + k * 2 + 2 <= gData.length; k++) {
            const cid = gData.readUInt16LE(gStart + k * 2);
            if (visited.has(cid)) continue;
            visited.add(cid);
            walkContainer(cid, depth + 1);
        }
    };

    const safeTop = Math.min(childCount, MAX_CHILDREN);
    for (let i = 0; i < safeTop && childStart + i * 2 + 2 <= data.length; i++) {
        const cid = data.readUInt16LE(childStart + i * 2);
        topChildIds.push(cid);
        if (visited.has(cid)) continue;
        visited.add(cid);
        walkContainer(cid, 1);
    }

    return { pageKind, flag08, items, topChildIds };
}

/**
 * Fallback single-batch LibreOffice PNG converter for any metafile that fails SVG conversion.
 */
async function convertMetafilesToPngBatchFallback(entries, helpers) {
    const pngMap = new Map();
    if (!Array.isArray(entries) || entries.length === 0) return pngMap;
    if (!helpers || typeof helpers.resolveLibreOfficePath !== 'function') return pngMap;

    const soffice = helpers.resolveLibreOfficePath();
    if (!soffice) return pngMap;

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'opub-legacy-png-'));
    const profileDir = path.join(tmpRoot, 'profile');
    const outDir = path.join(tmpRoot, 'out');
    fs.mkdirSync(profileDir, { recursive: true });
    fs.mkdirSync(outDir, { recursive: true });

    try {
        const inputPaths = [];
        for (let i = 0; i < entries.length; i++) {
            const e = entries[i];
            const inFile = path.join(tmpRoot, `mf_${i}_${e.sha256.slice(0, 10)}${e.ext}`);
            fs.writeFileSync(inFile, e.buf);
            inputPaths.push({ inFile, sha256: e.sha256, stem: `mf_${i}_${e.sha256.slice(0, 10)}` });
        }

        const profileUri = helpers.toFileUri(profileDir);
        const env = helpers.buildLibreOfficeEnv(profileDir);
        const args = [
            '--headless',
            '--norestore',
            '--nolockcheck',
            `-env:UserInstallation=${profileUri}`,
            '--convert-to',
            'png',
            '--outdir',
            outDir,
            ...inputPaths.map((p) => p.inFile)
        ];

        await new Promise((resolve) => {
            const child = spawn(soffice, args, { env, stdio: 'ignore' });
            const timer = setTimeout(() => {
                try { child.kill('SIGKILL'); } catch (_) { }
                resolve();
            }, LIBREOFFICE_BATCH_TIMEOUT_MS);
            child.on('exit', () => {
                clearTimeout(timer);
                resolve();
            });
            child.on('error', () => {
                clearTimeout(timer);
                resolve();
            });
        });

        for (const p of inputPaths) {
            const pngPath = path.join(outDir, `${p.stem}.png`);
            if (fs.existsSync(pngPath)) {
                const buf = fs.readFileSync(pngPath);
                if (buf && buf.length > 0) pngMap.set(p.sha256, buf);
            }
        }
    } catch (_) {
        // Non-fatal fallback
    } finally {
        try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch (_) { }
    }
    return pngMap;
}

/**
 * Convert unique metafiles in batches via server.js's tight-crop SVG converter + PNG fallback.
 */
async function convertAllLegacyGraphics(metafileEntries, helpers) {
    const svgMap = new Map();
    const pngMap = new Map();
    if (!Array.isArray(metafileEntries) || metafileEntries.length === 0) {
        return { svgMap, pngMap };
    }

    const dedup = new Map();
    for (const entry of metafileEntries) {
        if (entry && entry.sha256 && entry.buf && !dedup.has(entry.sha256)) {
            dedup.set(entry.sha256, entry);
        }
    }
    const unique = Array.from(dedup.values());

    if (helpers && typeof helpers.convertMetafilesToSvgBatch === 'function') {
        for (let i = 0; i < unique.length; i += METAFILE_BATCH_SIZE) {
            const slice = unique.slice(i, i + METAFILE_BATCH_SIZE).map((e) => ({
                sha256: e.sha256,
                ext: e.ext,
                buf: e.buf
            }));
            try {
                const batchOut = await helpers.convertMetafilesToSvgBatch(slice);
                if (batchOut && typeof batchOut.get === 'function') {
                    for (const [k, v] of batchOut.entries()) {
                        if (Buffer.isBuffer(v) && v.length > 0) {
                            svgMap.set(k, v);
                        }
                    }
                }
            } catch (_) {
                // Retry missing entries below
            }
        }
    }

    // Retry any failed raw WMFs by wrapping them with a synthetic 22-byte APM header
    const missingRaw = unique.filter((e) => !svgMap.has(e.sha256) && e.ext === '.wmf');
    if (missingRaw.length > 0 && helpers && typeof helpers.convertMetafilesToSvgBatch === 'function') {
        const apmWrapped = missingRaw.map((e) => ({
            sha256: e.sha256,
            ext: '.wmf',
            buf: wrapRawWmfWithApm(e.buf)
        }));
        for (let i = 0; i < apmWrapped.length; i += METAFILE_BATCH_SIZE) {
            try {
                const batchOut = await helpers.convertMetafilesToSvgBatch(apmWrapped.slice(i, i + METAFILE_BATCH_SIZE));
                if (batchOut && typeof batchOut.get === 'function') {
                    for (const [k, v] of batchOut.entries()) {
                        if (Buffer.isBuffer(v) && v.length > 0) svgMap.set(k, v);
                    }
                }
            } catch (_) { }
        }
    }

    // Final single-batch PNG fallback only for entries that still lack an SVG
    const stillMissing = unique.filter((e) => !svgMap.has(e.sha256));
    if (stillMissing.length > 0) {
        const fallbackPngs = await convertMetafilesToPngBatchFallback(
            stillMissing.map((e) => ({
                sha256: e.sha256,
                ext: e.ext,
                buf: e.ext === '.wmf' ? wrapRawWmfWithApm(e.buf) : e.buf
            })),
            helpers
        );
        for (const [k, v] of fallbackPngs.entries()) {
            pngMap.set(k, v);
        }
    }

    // Strip full-canvas opaque white backdrop rects/paths from all converted SVGs (WordArt & ClipArt transparency)
    for (const [sha, buf] of svgMap.entries()) {
        if (!Buffer.isBuffer(buf) || buf.length === 0) continue;
        const stripped = stripOpaqueWhiteBackdropFromSvg(buf.toString('utf8'));
        if (stripped && typeof stripped === 'string') {
            svgMap.set(sha, Buffer.from(stripped, 'utf8'));
        }
    }

    return { svgMap, pngMap };
}

/**
 * Split facing-spread PAGE chunks (pageKind === 2, e.g. BAS2COL.PUB id=324) into
 * [leftSubPage, rightSubPage] whenever shapes cluster into overlapping duplicate-bbox sides.
 */
function splitFacingSpreadPage(parsedPage) {
    if (!parsedPage || parsedPage.pageKind !== 2 || !Array.isArray(parsedPage.shapes) || parsedPage.shapes.length < 2) {
        return [parsedPage];
    }
    const leftShapes = [];
    const rightShapes = [];
    const leftTids = new Set();
    const rightTids = new Set();

    const emuBox = (sh) => {
        const w = Math.max(1, sh.r - sh.l);
        const h = Math.max(1, sh.b - sh.t);
        return { x: sh.l, y: sh.t, w, h, cx: sh.l + w / 2, cy: sh.t + h / 2, r: sh.l + w, b: sh.t + h };
    };

    let switchedToRight = false;
    for (const sh of parsedPage.shapes) {
        if (sh.textId !== 0xFFFF && rightTids.has(sh.textId)) {
            rightShapes.push(sh);
            continue;
        }
        if (!switchedToRight && sh.textId !== 0xFFFF && leftTids.has(sh.textId)) {
            leftShapes.push(sh);
            continue;
        }
        const b = emuBox(sh);
        const overlapsLeft = leftShapes.some((ls) => computeBoxIoU(emuBox(ls), b) >= 0.65);
        if (switchedToRight || overlapsLeft) {
            switchedToRight = true;
            rightShapes.push(sh);
            if (sh.textId !== 0xFFFF) rightTids.add(sh.textId);
        } else {
            leftShapes.push(sh);
            if (sh.textId !== 0xFFFF) leftTids.add(sh.textId);
        }
    }

    if (leftShapes.length === 0 || rightShapes.length === 0) {
        return [parsedPage];
    }
    return [
        { ...parsedPage, splitSide: 'left', shapes: leftShapes },
        { ...parsedPage, splitSide: 'right', shapes: rightShapes }
    ];
}

/**
 * Expand gallery snippet groups (e.g. JAZZY/MODERN/CLASSIC id=267 overlapping at 0,0)
 * and pack them into a non-overlapping 1:1 shelf/grid across pageWidthEmu.
 */
function packGallerySnippets(pageChunk, tailParsedPage, chunksById, isP98, pageWidthEmu, pageHeightEmu) {
    if (!pageChunk || !tailParsedPage || !Array.isArray(tailParsedPage.shapes) || tailParsedPage.shapes.length === 0) {
        return tailParsedPage;
    }

    const shapeById = new Map();
    for (const sh of tailParsedPage.shapes) shapeById.set(sh.id, sh);

    const getGroupChildrenIds = (cid) => {
        const c = chunksById.get(cid);
        if (!c || c.type !== 0x000F || !c.data) return [];
        const gData = c.data;
        const isP98Grp = Boolean(isP98) || (gData.length >= 0x2C && gData[2] === 0x1E);
        const gCount = (isP98Grp && gData.length >= 0x2C)
            ? gData.readUInt16LE(0x20)
            : (gData.length >= 0x22 ? gData.readUInt16LE(0x18) : 0);
        const gStart = (isP98Grp && gData.length >= 0x2C) ? 0x2A : 0x22;
        const ids = [];
        for (let k = 0; k < Math.min(gCount, MAX_CHILDREN) && gStart + k * 2 + 2 <= gData.length; k++) {
            ids.push(gData.readUInt16LE(gStart + k * 2));
        }
        return ids;
    };

    const collectSubtreeShapeIds = (rootId, outIds, visited) => {
        if (visited.has(rootId) || visited.size > MAX_CHILDREN) return;
        visited.add(rootId);
        if (shapeById.has(rootId)) {
            outIds.push(rootId);
            return;
        }
        const childIds = getGroupChildrenIds(rootId);
        for (const cid of childIds) {
            collectSubtreeShapeIds(cid, outIds, visited);
        }
    };

    const data = pageChunk.data;
    const isP98Page = data && data[2] === 0x1E;
    const childCount = data ? (isP98Page ? data.readUInt16LE(0x1E) : data.readUInt16LE(0x1A)) : 0;
    const childStart = isP98Page ? 0x28 : 0x24;
    const topIds = [];
    for (let i = 0; i < Math.min(childCount, MAX_CHILDREN) && data && childStart + i * 2 + 2 <= data.length; i++) {
        topIds.push(data.readUInt16LE(childStart + i * 2));
    }

    // Expand level-1 category groups into level-2 snippets when children heavily overlap near origin
    const snippetRoots = [];
    for (const topId of topIds) {
        const subIds = getGroupChildrenIds(topId);
        if (subIds.length >= 2) {
            for (const sid of subIds) snippetRoots.push(sid);
        } else {
            snippetRoots.push(topId);
        }
    }

    const snippets = [];
    const seenShapeIds = new Set();
    const globalVisited = new Set();
    for (const rootId of snippetRoots) {
        const sIds = [];
        collectSubtreeShapeIds(rootId, sIds, globalVisited);
        const shList = [];
        let minL = Infinity, minT = Infinity, maxR = -Infinity, maxB = -Infinity;
        for (const sid of sIds) {
            if (seenShapeIds.has(sid)) continue;
            seenShapeIds.add(sid);
            const sh = shapeById.get(sid);
            if (!sh) continue;
            shList.push(sh);
            if (sh.l < minL) minL = sh.l;
            if (sh.t < minT) minT = sh.t;
            if (sh.r > maxR) maxR = sh.r;
            if (sh.b > maxB) maxB = sh.b;
        }
        if (shList.length > 0 && Number.isFinite(minL) && maxR > minL && maxB > minT) {
            snippets.push({ rootId, shapes: shList, minL, minT, maxR, maxB, w: maxR - minL, h: maxB - minT });
        }
    }

    // Include any orphan shapes not reached through snippetRoots
    const orphanShapes = tailParsedPage.shapes.filter((sh) => !seenShapeIds.has(sh.id));
    if (orphanShapes.length > 0) {
        let minL = Infinity, minT = Infinity, maxR = -Infinity, maxB = -Infinity;
        for (const sh of orphanShapes) {
            if (sh.l < minL) minL = sh.l;
            if (sh.t < minT) minT = sh.t;
            if (sh.r > maxR) maxR = sh.r;
            if (sh.b > maxB) maxB = sh.b;
        }
        if (Number.isFinite(minL)) {
            snippets.push({ rootId: -1, shapes: orphanShapes, minL, minT, maxR, maxB, w: maxR - minL, h: maxB - minT });
        }
    }

    if (snippets.length <= 1) return tailParsedPage;

    const marginEmu = 12 * EMU_PER_MM;
    const gapEmu = 12 * EMU_PER_MM;
    const maxRowRight = Math.max(pageWidthEmu - marginEmu, marginEmu + 120 * EMU_PER_MM);

    let curX = marginEmu;
    let curY = marginEmu;
    let rowMaxH = 0;

    for (const snip of snippets) {
        if (curX > marginEmu && curX + snip.w > maxRowRight) {
            curX = marginEmu;
            curY += rowMaxH + gapEmu;
            rowMaxH = 0;
        }
        const dx = curX - snip.minL;
        const dy = curY - snip.minT;
        for (const sh of snip.shapes) {
            sh._galleryEmu = {
                x: sh.l + dx,
                y: sh.t + dy,
                w: Math.max(EMU_PER_PT, sh.r - sh.l),
                h: Math.max(EMU_PER_PT, sh.b - sh.t)
            };
        }
        curX += snip.w + gapEmu;
        if (snip.h > rowMaxH) rowMaxH = snip.h;
    }

    return {
        ...tailParsedPage,
        _packedHeightEmu: Math.max(pageHeightEmu, curY + rowMaxH + marginEmu),
        _packedSnippetCount: snippets.length
    };
}
function makeGeom(xEmu, yEmu, wEmu, hEmu) {
    const xMm = emuToMm(xEmu);
    const yMm = emuToMm(yEmu);
    const widthMm = Math.max(0.25, emuToMm(wEmu));
    const heightMm = Math.max(0.25, emuToMm(hEmu));
    const xPt = emuToPt(xEmu);
    const yPt = emuToPt(yEmu);
    const widthPt = Math.max(0.7, emuToPt(wEmu));
    const heightPt = Math.max(0.7, emuToPt(hEmu));
    const xPx = emuToPx(xEmu);
    const yPx = emuToPx(yEmu);
    const wPx = Math.max(1, emuToPx(wEmu));
    const hPx = Math.max(1, emuToPx(hEmu));
    return {
        xMm, yMm, widthMm, heightMm,
        xPt, yPt, widthPt, heightPt,
        left: xPx, top: yPx, x: xPx, y: yPx,
        width: wPx, height: hPx, w: wPx, h: hPx
    };
}

/**
 * Build vector SVG path strings matching Publisher geometric shape types.
 */
function buildVectorShapePayload(pubShape, geom) {
    const w = Math.max(1, geom.widthPt);
    const h = Math.max(1, geom.heightPt);
    const type = pubShape.type;
    let kind = 'polygon';
    let d = `M 0 0 L ${w} 0 L ${w} ${h} L 0 ${h} Z`;

    if (type === 0x0004) {
        kind = 'line';
        d = `M 0 0 L ${w} ${h}`;
    } else if (type === 0x0007) {
        kind = 'ellipse';
        const rx = roundMetric(w / 2, 2);
        const ry = roundMetric(h / 2, 2);
        d = `M ${rx} 0 A ${rx} ${ry} 0 1 0 ${rx} ${h} A ${rx} ${ry} 0 1 0 ${rx} 0 Z`;
    } else if (type === 0x0005) {
        kind = 'rectangle';
        d = `M 0 0 L ${w} 0 L ${w} ${h} L 0 ${h} Z`;
    } else if (type === 0x0008) {
        kind = 'roundrect';
        const r = roundMetric(Math.min(w, h) * 0.15, 2);
        d = `M ${r} 0 L ${w - r} 0 Q ${w} 0 ${w} ${r} L ${w} ${h - r} Q ${w} ${h} ${w - r} ${h} L ${r} ${h} Q 0 ${h} 0 ${h - r} L 0 ${r} Q 0 0 ${r} 0 Z`;
    }

    const fillColor = pubShape.fillColor || null;
    const strokeColor = pubShape.strokeColor || null;
    return {
        id: `pub_shp_${pubShape.id}`,
        name: `pub_shp_${pubShape.id}`,
        type: 'shape',
        kind,
        ...geom,
        viewBox: `0 0 ${w} ${h}`,
        d,
        fill: fillColor ? 'solid' : 'none',
        fillColor,
        stroke: strokeColor,
        strokeWidth: pubShape.strokeWidthPt || 0,
        opacity: 1,
        rotation: pubShape.rotationDeg || 0,
        ...(pubShape.hasShadow ? {
            shadow: {
                enabled: true,
                offsetXMm: emuToMm(SHADOW_OFFSET_EMU),
                offsetYMm: emuToMm(SHADOW_OFFSET_EMU),
                color: tintHexTowardWhite(strokeColor || fillColor || '#000000', 0.5)
            }
        } : {}),
        zIndex: pubShape.zIndex || 1
    };
}

/**
 * Create structured textBox object matching server.js ODG output schema.
 */
function isTransparentOrDefaultWhiteTextFill(pubShape) {
    if (!pubShape || pubShape.fillStyle < 2 || !pubShape.fillColor) return true;
    // Per spec 06-chunk-shape.md section 6.7.7, Publisher 95/97 draws 0x0000 text boxes with BkMode=TRANSPARENT
    // and often leaves sel20=2 + c18=1 (#ffffff) even when text boxes are intended transparent.
    return pubShape.fillColor.toLowerCase() === '#ffffff';
}

function buildRecoveredTextBox(pubShape, geom, textStr, fontFamily) {
    const cleanText = String(textStr || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trimEnd();
    const lines = cleanText.length > 0 ? cleanText.split('\n') : [''];
    const paragraphs = lines.map((line) => ({
        text: line,
        align: 'left',
        spans: [{
            text: line,
            fontFamily: fontFamily || 'Times New Roman',
            fontSizePt: 10,
            color: '#000000'
        }]
    }));
    const hasExplicitBg = !isTransparentOrDefaultWhiteTextFill(pubShape);
    return {
        id: `pub_tb_${pubShape.id}`,
        name: `pub_tb_${pubShape.id}`,
        chainNextName: null,
        ...geom,
        zIndex: pubShape.zIndex || 10,
        opacity: 1,
        fill: hasExplicitBg ? 'solid' : 'none',
        backgroundColor: hasExplicitBg ? pubShape.fillColor : 'transparent',
        borderColor: pubShape.strokeColor || null,
        borderWidthPt: pubShape.strokeWidthPt || 0,
        borderStyle: pubShape.strokeWidthPt > 0 ? 'solid' : 'none',
        padding: { topMm: 0.7, rightMm: 0.7, bottomMm: 0.7, leftMm: 0.7, topPt: 2, rightPt: 2, bottomPt: 2, leftPt: 2 },
        verticalAlign: 'top',
        horizontalAlign: 'left',
        textAlign: 'left',
        fontFamily: fontFamily || 'Times New Roman',
        fontGeneric: 'serif',
        fontWeight: 'normal',
        fontSizePt: 10,
        fontSize: '10pt',
        bold: false,
        isBold: false,
        isItalic: false,
        underline: false,
        color: '#000000',
        textShadow: null,
        rotation: pubShape.rotationDeg || 0,
        rotationDeg: pubShape.rotationDeg || 0,
        text: cleanText,
        paragraphs
    };
}

/**
 * Create structured table object matching server.js ODG output schema.
 */
function buildRecoveredTable(pubShape, geom, cells) {
    const grid = pubShape.tableGrid;
    const hasExplicitStroke = pubShape.strokeWidthPt > 0 && Boolean(pubShape.strokeColor);
    const borderColor = hasExplicitStroke ? pubShape.strokeColor : '#444444';
    const borderWidthPt = hasExplicitStroke ? pubShape.strokeWidthPt : 0.75;
    const borderStr = `${borderWidthPt}pt solid ${borderColor}`;
    const columns = grid.colWidthsEmu.map((wEmu) => ({
        widthMm: Math.max(1, emuToMm(wEmu)),
        widthPt: Math.max(2.8, emuToPt(wEmu))
    }));
    const rows = [];
    for (let r = 0; r < grid.numRows; r++) {
        const hEmu = grid.rowHeightsEmu[r];
        const rowCells = [];
        for (let c = 0; c < grid.numCols; c++) {
            const idx = r * grid.numCols + c;
            const rawCellText = (Array.isArray(cells) && idx < cells.length) ? cells[idx] : '';
            // Trim trailing newlines so 1-line table headers do not expand to 2 paragraphs and overflow
            const cellText = String(rawCellText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/[\r\n]+$/, '');
            rowCells.push({
                colIndex: c,
                rowIndex: r,
                colSpan: 1,
                rowSpan: 1,
                backgroundColor: (pubShape.fillColor && pubShape.fillColor.toLowerCase() !== '#ffffff') ? pubShape.fillColor : null,
                border: borderStr,
                borderTop: borderStr,
                borderRight: borderStr,
                borderBottom: borderStr,
                borderLeft: borderStr,
                verticalAlign: 'middle',
                text: cellText,
                paragraphs: cellText.split('\n').map((line) => ({ text: line, spans: [{ text: line }] }))
            });
        }
        rows.push({
            heightMm: Math.max(1, emuToMm(hEmu)),
            heightPt: Math.max(2.8, emuToPt(hEmu)),
            cells: rowCells
        });
    }

    return {
        id: `pub_tbl_${pubShape.id}`,
        name: `pub_tbl_${pubShape.id}`,
        ...geom,
        zIndex: pubShape.zIndex || 5,
        rotationDeg: pubShape.rotationDeg || 0,
        borderless: false,
        borderColor,
        borderWidthPt,
        columns,
        rows
    };
}

function getBoxMm(item) {
    const x = Number(item.xMm ?? item.leftMm ?? 0);
    const y = Number(item.yMm ?? item.topMm ?? 0);
    const w = Math.max(0.1, Number(item.widthMm ?? 0));
    const h = Math.max(0.1, Number(item.heightMm ?? 0));
    return { x, y, w, h, cx: x + w / 2, cy: y + h / 2, r: x + w, b: y + h };
}

function computeBoxIoU(boxA, boxB) {
    const xOverlap = Math.max(0, Math.min(boxA.r, boxB.r) - Math.max(boxA.x, boxB.x));
    const yOverlap = Math.max(0, Math.min(boxA.b, boxB.b) - Math.max(boxA.y, boxB.y));
    const inter = xOverlap * yOverlap;
    if (inter <= 0) return 0;
    const areaA = boxA.w * boxA.h;
    const areaB = boxB.w * boxB.h;
    const union = areaA + areaB - inter;
    return union > 0 ? inter / union : 0;
}

function boxesContainCenterOrOverlap(boxA, boxB, minIoU = 0.25) {
    if (computeBoxIoU(boxA, boxB) >= minIoU) return true;
    const aInB = boxA.cx >= boxB.x - 1 && boxA.cx <= boxB.r + 1 && boxA.cy >= boxB.y - 1 && boxA.cy <= boxB.b + 1;
    const bInA = boxB.cx >= boxA.x - 1 && boxB.cx <= boxA.r + 1 && boxB.cy >= boxA.y - 1 && boxB.cy <= boxA.b + 1;
    if (aInB || bInA) {
        const xOv = Math.max(0, Math.min(boxA.r, boxB.r) - Math.max(boxA.x, boxB.x));
        const yOv = Math.max(0, Math.min(boxA.b, boxB.b) - Math.max(boxA.y, boxB.y));
        if (xOv > 1 && yOv > 1) return true;
    }
    const centerDist = Math.hypot(boxA.cx - boxB.cx, boxA.cy - boxB.cy);
    if (centerDist <= 12.0) {
        const xOv = Math.max(0, Math.min(boxA.r, boxB.r) - Math.max(boxA.x, boxB.x));
        const yOv = Math.max(0, Math.min(boxA.b, boxB.b) - Math.max(boxA.y, boxB.y));
        if (xOv > 0.5 && yOv > 0.5) return true;
    }
    return false;
}

function normalizeTextPrefix(text, len = 24) {
    return String(text || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, len);
}

/**
 * Find matching textBox index using bbox proximity, IoU/center containment, or text prefix overlap.
 */
function findMatchingTextBoxIndex(list, targetGeom, targetText, options = {}) {
    if (!Array.isArray(list) || list.length === 0) return -1;
    const limit = Math.min(list.length, options && options.maxIndex !== undefined ? options.maxIndex : list.length);
    const excludeSet = options && options.excludeSet ? options.excludeSet : null;
    const targetBox = getBoxMm(targetGeom);
    const targetPref = normalizeTextPrefix(targetText, 24);

    let bestIdx = -1;
    let bestScore = Infinity;

    for (let i = 0; i < limit; i++) {
        if (excludeSet && excludeSet.has(i)) continue;
        const item = list[i];
        if (!item || typeof item !== 'object') continue;
        const itemBox = getBoxMm(item);
        const dx = Math.abs(itemBox.x - targetBox.x);
        const dy = Math.abs(itemBox.y - targetBox.y);
        const dw = Math.abs(itemBox.w - targetBox.w);
        const dh = Math.abs(itemBox.h - targetBox.h);

        let matched = false;
        let score = dx + dy + dw + dh;

        if (dx <= 4.5 && dy <= 4.5 && dw <= 7.0 && dh <= 7.0) {
            matched = true;
        } else if (boxesContainCenterOrOverlap(itemBox, targetBox, 0.25)) {
            matched = true;
            score += 20;
        } else if (dx <= 5.0 && dy <= 5.0) {
            matched = true;
            score += 40;
        } else if (targetPref.length >= 6) {
            const itemPref = normalizeTextPrefix(item.text, 24);
            const yOverlap = Math.min(itemBox.b, targetBox.b) - Math.max(itemBox.y, targetBox.y);
            if (itemPref && (itemPref.startsWith(targetPref.slice(0, 14)) || targetPref.startsWith(itemPref.slice(0, 14))) &&
                dx <= 15.0 && yOverlap > -5.0) {
                matched = true;
                score += 60 + dx;
            }
        }

        if (matched && score < bestScore) {
            bestScore = score;
            bestIdx = i;
        }
    }
    return bestIdx;
}

/**
 * Proportionally split a multi-column linked story across dropped PUB frames on the same page
 * by box area (width * height) on paragraph/newline/word boundaries.
 */
function splitStoryTextAcrossFrames(fullText, frameBoxes) {
    if (!Array.isArray(frameBoxes) || frameBoxes.length <= 1) return [fullText];
    const clean = String(fullText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
    if (!clean) return frameBoxes.map(() => '');

    const areas = frameBoxes.map((fb) => Math.max(10, fb.geom.widthMm * fb.geom.heightMm));
    const totalArea = areas.reduce((s, a) => s + a, 0) || 1;
    const chunks = [];
    let cursor = 0;

    for (let i = 0; i < frameBoxes.length; i++) {
        if (cursor >= clean.length) {
            chunks.push('');
            continue;
        }
        if (i === frameBoxes.length - 1) {
            chunks.push(clean.slice(cursor).trim());
            break;
        }
        const targetLen = Math.max(1, Math.round(clean.length * (areas[i] / totalArea)));
        let splitAt = Math.min(clean.length, cursor + targetLen);
        if (splitAt < clean.length) {
            const backWs = clean.lastIndexOf(' ', splitAt);
            const fwdWs = clean.indexOf(' ', splitAt);
            if (backWs > cursor + targetLen * 0.5) splitAt = backWs;
            else if (fwdWs > 0 && fwdWs - splitAt < 25) splitAt = fwdWs;
        }
        chunks.push(clean.slice(cursor, splitAt).trim());
        cursor = splitAt;
        while (cursor < clean.length && /\s/.test(clean[cursor])) cursor++;
    }
    return chunks;
}

/**
 * Ensure thick left/top border lines (e.g. INVOICE2.PUB 8pt/4pt L-bars) clear text padding
 * and stay behind text boxes.
 */
function applyBorderLineClearanceToTextBoxes(odgPage) {
    if (!odgPage || !Array.isArray(odgPage.textBoxes) || !Array.isArray(odgPage.shapes)) return;
    const lines = [];
    for (const sh of odgPage.shapes) {
        if (!sh || sh.kind !== 'line') continue;
        const swMm = Number(sh.strokeWidthMm) > 0
            ? Number(sh.strokeWidthMm)
            : (Number(sh.strokeWidth) > 0 ? Number(sh.strokeWidth) * 25.4 / 72 : 0);
        if (swMm < 0.8) continue;
        lines.push({ sh, swMm, box: getBoxMm(sh) });
    }
    if (lines.length === 0) return;

    for (const tb of odgPage.textBoxes) {
        if (!tb) continue;
        const tbBox = getBoxMm(tb);
        if (!tb.padding || typeof tb.padding !== 'object') {
            tb.padding = { topMm: 0, rightMm: 0, bottomMm: 0, leftMm: 0, topPt: 0, rightPt: 0, bottomPt: 0, leftPt: 0 };
        }
        for (const { sh, swMm, box: lb } of lines) {
            const isVertical = lb.w <= 1.2 && lb.h >= tbBox.h * 0.45;
            if (isVertical) {
                const vOv = Math.min(tbBox.b, lb.b) - Math.max(tbBox.y, lb.y);
                if (vOv >= Math.min(tbBox.h, lb.h) * 0.5 &&
                    lb.x >= tbBox.x - 1.5 &&
                    lb.x <= tbBox.x + Math.max(5.0, swMm + 2.5)) {
                    const reqLeftMm = roundMetric(Math.max(0, (lb.x + swMm / 2) - tbBox.x) + 1.8, 2);
                    const curLeftMm = Number(tb.padding.leftMm ?? (Number(tb.padding.leftPt || 0) * 25.4 / 72) ?? 0);
                    if (reqLeftMm > curLeftMm) {
                        tb.padding.leftMm = reqLeftMm;
                        tb.padding.leftPt = roundMetric(reqLeftMm * 72 / 25.4, 2);
                        tb.padding.leftPx = roundMetric(reqLeftMm * 96 / 25.4, 2);
                    }
                    const tbZ = Number(tb.zIndex) || 10;
                    if ((Number(sh.zIndex) || 0) >= tbZ) sh.zIndex = tbZ - 0.5;
                }
            }

            const isHorizontal = lb.h <= 1.2 && lb.w >= tbBox.w * 0.45;
            if (isHorizontal) {
                const hOv = Math.min(tbBox.r, lb.r) - Math.max(tbBox.x, lb.x);
                if (hOv >= Math.min(tbBox.w, lb.w) * 0.5 &&
                    lb.y >= tbBox.y - 1.5 &&
                    lb.y <= tbBox.y + Math.max(5.0, swMm + 2.5)) {
                    const reqTopMm = roundMetric(Math.max(0, (lb.y + swMm / 2) - tbBox.y) + 1.2, 2);
                    const curTopMm = Number(tb.padding.topMm ?? (Number(tb.padding.topPt || 0) * 25.4 / 72) ?? 0);
                    if (reqTopMm > curTopMm) {
                        tb.padding.topMm = reqTopMm;
                        tb.padding.topPt = roundMetric(reqTopMm * 72 / 25.4, 2);
                        tb.padding.topPx = roundMetric(reqTopMm * 96 / 25.4, 2);
                    }
                    const tbZ = Number(tb.zIndex) || 10;
                    if ((Number(sh.zIndex) || 0) >= tbZ) sh.zIndex = tbZ - 0.5;
                }
            }
        }
    }
}

/**
 * Find matching index in an ODG element array by bounding box proximity.
 */
function findMatchingElementIndex(list, targetGeom, tolMm = 4.0, options = {}) {
    if (!Array.isArray(list) || list.length === 0) return -1;
    const limit = Math.min(list.length, options && options.maxIndex !== undefined ? options.maxIndex : list.length);
    const excludeSet = options && options.excludeSet ? options.excludeSet : null;
    const allowTopLeftFallback = Boolean(options && options.allowTopLeftFallback);

    let bestIdx = -1;
    let bestScore = Infinity;
    for (let i = 0; i < limit; i++) {
        if (excludeSet && excludeSet.has(i)) continue;
        const item = list[i];
        if (!item || typeof item !== 'object') continue;
        const ix = Number(item.xMm ?? item.leftMm ?? 0);
        const iy = Number(item.yMm ?? item.topMm ?? 0);
        const iw = Number(item.widthMm ?? 0);
        const ih = Number(item.heightMm ?? 0);
        const dx = Math.abs(ix - targetGeom.xMm);
        const dy = Math.abs(iy - targetGeom.yMm);
        const dw = Math.abs(iw - targetGeom.widthMm);
        const dh = Math.abs(ih - targetGeom.heightMm);
        if (dx <= tolMm && dy <= tolMm && dw <= tolMm * 1.5 && dh <= tolMm * 1.5) {
            const score = dx + dy + dw + dh;
            if (score < bestScore) {
                bestScore = score;
                bestIdx = i;
            }
        }
    }

    if (bestIdx < 0 && allowTopLeftFallback) {
        let bestTopLeft = Infinity;
        for (let i = 0; i < limit; i++) {
            if (excludeSet && excludeSet.has(i)) continue;
            const item = list[i];
            if (!item || typeof item !== 'object') continue;
            const ix = Number(item.xMm ?? item.leftMm ?? 0);
            const iy = Number(item.yMm ?? item.topMm ?? 0);
            const dx = Math.abs(ix - targetGeom.xMm);
            const dy = Math.abs(iy - targetGeom.yMm);
            if (dx <= 5.0 && dy <= 5.0) {
                const score = dx + dy;
                if (score < bestTopLeft) {
                    bestTopLeft = score;
                    bestIdx = i;
                }
            }
        }
    }

    return bestIdx;
}

/**
 * Check if any shape in an ODG page's compositeSvg contains solid black fills for non-black PUB items.
 */
function shouldReplaceCompositeSvg(compositeItem, pubShapesInside, ctx) {
    if (!compositeItem || compositeItem.type !== 'compositeSvg' || !Array.isArray(pubShapesInside) || pubShapesInside.length === 0) {
        return false;
    }
    for (const ps of pubShapesInside) {
        const fc = ps.fillColor;
        if (fc && fc !== '#000000') return true;
        if (ps.rotationDeg === 180 || ps.rotationDeg === 270 || ps.rotationDeg === 90) return true;
    }
    return false;
}

/**
 * Main entry point wired into server.js after extractOdgStructure().
 * Performs full clean-room recovery ONLY for version_byte === 0x22 files.
 */
async function patchOdgLegacyFromPub(pubFilePath, odgData, helpers = {}) {
    const result = {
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
        twoPageSpread: false,
        warnings: [],
        error: null
    };

    if (!odgData || !Array.isArray(odgData.structuredPages)) return result;
    if (!CFB) {
        result.error = 'cfb module unavailable';
        return result;
    }

    let cfb = null;
    let contents = null;
    try {
        cfb = CFB.read(pubFilePath, { type: 'file' });
        contents = readCfbStream(cfb, 'Contents');
    } catch (err) {
        result.error = err && err.message ? err.message : String(err);
        return result;
    }

    if (!contents || contents.length < 26) return result;
    const magic = contents.readUInt16LE(0);
    const versionByte = contents[2];
    result.versionByte = versionByte;

    // Fast pass-through for all modern (0x2C) and non-0x22 files
    if ((magic !== 0xACE8 && magic !== 0xACE7) || versionByte !== 0x22) {
        return result;
    }

    try {
        result.active = true;
        const hdrTag = contents.readUInt16LE(12);
        const savedPageId = contents.readUInt16LE(16);
        const textOff = contents.readUInt32LE(18);
        const dirOff = contents.readUInt32LE(22);
        result.hdrTag = hdrTag;
        const isP98 = hdrTag >= 600;

        if (dirOff + 4 > contents.length) {
            result.warnings.push('Invalid Contents directory offset');
            return result;
        }

        const dirCount = Math.min(contents.readUInt16LE(dirOff), MAX_CHUNKS);
        if (dirOff + 4 + dirCount * 10 > contents.length) {
            result.warnings.push('Truncated directory table');
        }

        const rawRecords = [];
        for (let i = 0; i < dirCount; i++) {
            const o = dirOff + 4 + i * 10;
            if (o + 10 > contents.length) break;
            rawRecords.push({
                id: contents.readUInt16LE(o),
                parentId: contents.readUInt16LE(o + 2),
                offset: contents.readUInt32LE(o + 4),
                flags: contents.readUInt16LE(o + 8),
                dirIndex: i
            });
        }

        const byOff = [...rawRecords].sort((a, b) => a.offset - b.offset);
        const chunksById = new Map();
        const pageChunks = [];
        let docChunk = null;

        for (let i = 0; i < byOff.length; i++) {
            const rec = byOff[i];
            if (rec.offset >= contents.length) continue;
            const nextOff = (i + 1 < byOff.length && byOff[i + 1].offset > rec.offset)
                ? Math.min(contents.length, byOff[i + 1].offset)
                : contents.length;
            const data = contents.subarray(rec.offset, nextOff);
            const type = data.length >= 2 ? data.readUInt16LE(0) : 0xFFFF;
            const chunkObj = {
                id: rec.id,
                parentId: rec.parentId,
                offset: rec.offset,
                end: nextOff,
                flags: rec.flags,
                type,
                data,
                dirIndex: rec.dirIndex
            };
            chunksById.set(rec.id, chunkObj);
            if (type === 0x0015 && !docChunk) docChunk = chunkObj;
            if ((type === 0x0014 || type === 0x0041) && pageChunks.length < MAX_PAGES) {
                pageChunks.push(chunkObj);
            }
        }

        if (!docChunk || docChunk.data.length < 0x4E) {
            result.warnings.push('Missing or truncated DOCUMENT chunk');
            return result;
        }

        // Preserve directory order for PAGE sequence
        pageChunks.sort((a, b) => a.dirIndex - b.dirIndex);

        const flags0A = (docChunk && docChunk.data && docChunk.data.length >= 0x0c)
            ? docChunk.data.readUInt16LE(0x0a)
            : 0;
        const hasDocSpreadFlag = Boolean(flags0A & 0x0400);

        const pageWidthEmu = docChunk.data.readUInt32LE(0x14) || (8.5 * EMU_PER_INCH);
        const pageHeightEmu = docChunk.data.readUInt32LE(0x18) || (11 * EMU_PER_INCH);
        const fontTableId = docChunk.data.readUInt16LE(0x4A);
        const borderArtId = docChunk.data.readUInt16LE(0x4C);

        const fontChunk = chunksById.get(fontTableId);
        const fonts = fontChunk ? parseFontTable001E(fontChunk.data) : [];
        const defaultFont = fonts[0] || 'Times New Roman';

        const baChunk = chunksById.get(borderArtId);
        const borderArtMap = baChunk ? parseBorderArt001F(baChunk.data) : new Map();

        // Map optional P98 palette chunk (0x0047)
        const ctx = { palette: null };
        if (isP98 && docChunk.data.length >= 0x70) {
            const palId = docChunk.data.readUInt16LE(0x6E);
            const palChunk = chunksById.get(palId);
            if (palChunk && palChunk.data.length >= 16) {
                const pal = [];
                for (let off = 4; off + 4 <= palChunk.data.length && pal.length < 64; off += 4) {
                    const col = palChunk.data.readUInt32LE(off);
                    pal.push(toHexRgb(col & 0xFF, (col >>> 8) & 0xFF, (col >>> 16) & 0xFF));
                }
                if (pal.length > 0) ctx.palette = pal;
            }
        }

        // Map 0x0021 Image chunks and 0x0022 OLE chunks to their parent shape IDs + CFB Objects streams
        const imageChunksByParent = new Map();
        const oleChunksByParent = new Map();
        const oleChunksAll = [];
        for (const chunk of chunksById.values()) {
            if (chunk.type === 0x0021) {
                imageChunksByParent.set(chunk.parentId, chunk);
            } else if (chunk.type === 0x0022) {
                oleChunksByParent.set(chunk.parentId, chunk);
                oleChunksAll.push(chunk);
            }
        }

        const oleObjects = collectOleObjectStreams(cfb);
        const oleEntriesOrdered = Array.from(oleObjects.values()).sort((a, b) => {
            const na = parseInt((/\d+/.exec(a.name) || ['0'])[0], 10);
            const nb = parseInt((/\d+/.exec(b.name) || ['0'])[0], 10);
            return na - nb;
        });

        // Parse 0x002EF0DE Text Store
        const textBlocks = parseLegacyTextStore(contents, textOff);

        // Extract and inspect each PAGE chunk (index 0 holds zero-bbox prototypes)
/**
 * Compute geometric box metrics compatible with odgData elements from EMU coords.
 */
        const parsedPages = [];
        for (let pIdx = 0; pIdx < pageChunks.length; pIdx++) {
            const pChunk = pageChunks[pIdx];
            const collected = collectPageElements(pChunk, chunksById, isP98);
            const shapes = [];
            for (let z = 0; z < collected.items.length; z++) {
                const sh = parseLegacyShapeChunk(collected.items[z], isP98, ctx);
                if (sh && !sh.isZeroBox) {
                    sh.zIndex = z + 1;
                    shapes.push(sh);
                }
            }
            parsedPages.push({
                id: pChunk.id,
                dirIdx: pIdx,
                flag08: collected.flag08,
                pageKind: collected.pageKind,
                shapes
            });
        }

        // Group ALL non-prototype text/table frames across pages by ascending unique textId
        // to bind 1-to-1 with 0x002EF0DE text blocks
        const tidSet = new Set();
        for (let i = 1; i < parsedPages.length; i++) {
            for (const sh of parsedPages[i].shapes) {
                if ((sh.type === 0x0000 || sh.type === 0x0001) && sh.textId !== 0xFFFF) {
                    tidSet.add(sh.textId);
                }
            }
        }
        const sortedTids = Array.from(tidSet).sort((a, b) => a - b);
        const textByTid = new Map();
        for (let k = 0; k < sortedTids.length && k < textBlocks.length; k++) {
            textByTid.set(sortedTids[k], textBlocks[k]);
        }

        // Determine active PUB content pages (split facing spreads so each logical page gets its own entry)
        const nonProtoPages = parsedPages.slice(1);
        const tailPage = parsedPages.length >= 2 ? parsedPages[parsedPages.length - 1] : null;
        const innerContentPages = nonProtoPages.slice(2, parsedPages.length >= 5 ? nonProtoPages.length - 1 : nonProtoPages.length);
        const innerHasShapes = innerContentPages.some((p) => p.shapes.length > 0);

        let pubContentPages = [];
        if (!innerHasShapes && tailPage && tailPage.shapes.length > 0) {
            const tailChunk = pageChunks[pageChunks.length - 1];
            pubContentPages = [packGallerySnippets(tailChunk, tailPage, chunksById, isP98, pageWidthEmu, pageHeightEmu)];
            result.galleryPageRecovered = true;
        } else {
            const rawActive = innerContentPages.filter((p) => p.shapes.length > 0);
            const fallbackActive = rawActive.length > 0 ? rawActive : nonProtoPages.filter((p) => p.shapes.length > 0);
            for (const p of fallbackActive) {
                for (const splitP of splitFacingSpreadPage(p)) {
                    pubContentPages.push(splitP);
                }
            }
        }

        // Content-aware 1-to-1 page alignment between ODG pages and logical PUB content pages
        const originXDefault = PASTEBOARD_CENTER_EMU - pageWidthEmu / 2;
        const originYDefault = PASTEBOARD_CENTER_EMU - pageHeightEmu / 2;

        const scoreOdgVsPubPage = (odgPg, pubPg) => {
            if (!odgPg || !pubPg) return 0;
            const odgTbs = Array.isArray(odgPg.textBoxes) ? odgPg.textBoxes : [];
            const odgShps = Array.isArray(odgPg.shapes) ? odgPg.shapes : [];
            if (odgTbs.length === 0 && odgShps.length === 0) return 0;

            let score = 0;
            let matchedOdgTbCount = 0;
            const countedOdgTb = new Set();

            for (const sh of pubPg.shapes) {
                const geom = makeGeom(sh.l - originXDefault, sh.t - originYDefault, Math.max(EMU_PER_PT, sh.r - sh.l), Math.max(EMU_PER_PT, sh.b - sh.t));
                const gBox = getBoxMm(geom);
                if (sh.type === 0x0000) {
                    const blk = sh.textId !== 0xFFFF ? textByTid.get(sh.textId) : null;
                    const pubPref = normalizeTextPrefix(blk ? blk.text : '', 24);
                    for (let ti = 0; ti < odgTbs.length; ti++) {
                        const tb = odgTbs[ti];
                        const tbBox = getBoxMm(tb);
                        const dx = Math.abs(tbBox.x - gBox.x);
                        const dy = Math.abs(tbBox.y - gBox.y);
                        const posMatch = boxesContainCenterOrOverlap(tbBox, gBox, 0.25) || (dx <= 8.0 && dy <= 8.0);
                        if (posMatch) {
                            score += (dx <= 5.0 && dy <= 5.0) ? 6 : 3;
                            if (!countedOdgTb.has(ti)) {
                                countedOdgTb.add(ti);
                                matchedOdgTbCount++;
                            }
                            const tbPref = normalizeTextPrefix(tb.text, 24);
                            if (pubPref.length >= 6 && tbPref && (tbPref.startsWith(pubPref.slice(0, 14)) || pubPref.startsWith(tbPref.slice(0, 14)))) {
                                score += 12;
                            }
                        }
                    }
                } else if (sh.type >= 0x0003 && sh.type <= 0x0008) {
                    for (const os of odgShps) {
                        const osBox = getBoxMm(os);
                        const isThinLine = os.kind === 'line' || osBox.h <= 1.5 || osBox.w <= 1.5;
                        if (isThinLine) {
                            const pubIsThin = sh.type === 0x0004 || gBox.h <= 1.5 || gBox.w <= 1.5;
                            if (pubIsThin &&
                                Math.abs(osBox.x - gBox.x) <= 5.0 && Math.abs(osBox.y - gBox.y) <= 5.0 &&
                                Math.abs(osBox.w - gBox.w) <= 8.0 && Math.abs(osBox.h - gBox.h) <= 5.0) {
                                score += 4;
                                break;
                            }
                        } else if (boxesContainCenterOrOverlap(osBox, gBox, 0.4)) {
                            score += 2;
                            break;
                        }
                    }
                }
            }

            // Match standalone text-frame border lines (e.g. BIZSALE.PUB P3 line shapes framing a 0x0000 box)
            if (odgTbs.length === 0 && odgShps.length > 0) {
                for (const sh of pubPg.shapes) {
                    if (sh.type !== 0x0000) continue;
                    const gBox = getBoxMm(makeGeom(sh.l - originXDefault, sh.t - originYDefault, Math.max(EMU_PER_PT, sh.r - sh.l), Math.max(EMU_PER_PT, sh.b - sh.t)));
                    for (const os of odgShps) {
                        const osBox = getBoxMm(os);
                        if (osBox.h <= 1.5 && Math.abs(osBox.x - gBox.x) <= 4.0 && Math.abs(osBox.w - gBox.w) <= 6.0 &&
                            (Math.abs(osBox.y - gBox.y) <= 4.0 || Math.abs(osBox.y - gBox.b) <= 4.0)) {
                            score += 2;
                        } else if (osBox.w <= 1.5 && Math.abs(osBox.y - gBox.y) <= 4.0 && Math.abs(osBox.h - gBox.h) <= 6.0 &&
                            (Math.abs(osBox.x - gBox.x) <= 4.0 || Math.abs(osBox.x - gBox.r) <= 4.0)) {
                            score += 2;
                        }
                    }
                }
            }

            // Require positional match for at least half of ODG textBoxes so unrelated pages do not force-pair
            if (odgTbs.length > 0 && matchedOdgTbCount < Math.ceil(odgTbs.length * 0.5)) {
                return 0;
            }
            return score;
        };

        const isBlankOdgPage = (p) => (
            (!p.shapes || p.shapes.length === 0) &&
            (!p.textBoxes || p.textBoxes.length === 0) &&
            (!p.images || p.images.length === 0) &&
            (!p.tables || p.tables.length === 0)
        );

        const pairScores = [];
        for (let oi = 0; oi < odgData.structuredPages.length; oi++) {
            for (let pi = 0; pi < pubContentPages.length; pi++) {
                const s = scoreOdgVsPubPage(odgData.structuredPages[oi], pubContentPages[pi]);
                if (s > 0) pairScores.push({ oi, pi, s });
            }
        }
        pairScores.sort((a, b) => b.s - a.s);

        const matchedOdgForPub = new Array(pubContentPages.length).fill(-1);
        const usedOdgIndices = new Set();
        for (const pair of pairScores) {
            if (matchedOdgForPub[pair.pi] === -1 && !usedOdgIndices.has(pair.oi)) {
                matchedOdgForPub[pair.pi] = pair.oi;
                usedOdgIndices.add(pair.oi);
            }
        }

        const firstNonBlankOdgIdx = odgData.structuredPages.findIndex((p) => !isBlankOdgPage(p));
        let pairedEntries = [];

        if (pubContentPages.length > 0) {
            const leadingBlankIndices = [];
            const leadingLimit = firstNonBlankOdgIdx >= 0 ? firstNonBlankOdgIdx : odgData.structuredPages.length;
            for (let oi = 0; oi < leadingLimit; oi++) {
                if (!usedOdgIndices.has(oi) && isBlankOdgPage(odgData.structuredPages[oi])) {
                    leadingBlankIndices.push(oi);
                }
            }

            const defWmm = emuToMm(pageWidthEmu);
            const defHmm = emuToMm(pageHeightEmu);
            const defWpt = emuToPt(pageWidthEmu);
            const defHpt = emuToPt(pageHeightEmu);
            const defWpx = emuToPx(pageWidthEmu);
            const defHpx = emuToPx(pageHeightEmu);

            const interiorBlankIndices = [];
            if (firstNonBlankOdgIdx >= 0) {
                for (let oi = firstNonBlankOdgIdx; oi < odgData.structuredPages.length; oi++) {
                    if (!usedOdgIndices.has(oi) && isBlankOdgPage(odgData.structuredPages[oi])) {
                        interiorBlankIndices.push(oi);
                    }
                }
            }

            for (let pi = 0; pi < pubContentPages.length; pi++) {
                const odgIdx = matchedOdgForPub[pi];
                if (odgIdx >= 0) {
                    pairedEntries.push({
                        odgIdx,
                        odgPage: odgData.structuredPages[odgIdx],
                        pubPage: pubContentPages[pi]
                    });
                } else if (leadingBlankIndices.length > 0) {
                    const bIdx = leadingBlankIndices.shift();
                    usedOdgIndices.add(bIdx);
                    pairedEntries.push({
                        odgIdx: bIdx,
                        odgPage: odgData.structuredPages[bIdx],
                        pubPage: pubContentPages[pi]
                    });
                } else if (interiorBlankIndices.length > 0) {
                    const bIdx = interiorBlankIndices.shift();
                    usedOdgIndices.add(bIdx);
                    pairedEntries.push({
                        odgIdx: bIdx,
                        odgPage: odgData.structuredPages[bIdx],
                        pubPage: pubContentPages[pi]
                    });
                } else {
                    pairedEntries.push({
                        odgIdx: -1,
                        odgPage: {
                            pageNumber: pi + 1,
                            name: `page${pi + 1}`,
                            widthMm: defWmm,
                            heightMm: defHmm,
                            widthPt: defWpt,
                            heightPt: defHpt,
                            width: defWpx,
                            height: defHpx,
                            shapes: [],
                            customShapes: [],
                            textBoxes: [],
                            images: [],
                            tables: [],
                            hasComplexVectors: false
                        },
                        pubPage: pubContentPages[pi]
                    });
                }
            }

            // Preserve any interior/trailing keepable ODG pages (>= firstNonBlankOdgIdx) that were not paired
            // (e.g. intentional blank interior pages in CATALOG.PUB and TRVLBROC.PUB), while pruning leading blanks.
            if (firstNonBlankOdgIdx >= 0) {
                const extraAfterStart = [];
                for (let oi = firstNonBlankOdgIdx; oi < odgData.structuredPages.length; oi++) {
                    if (!usedOdgIndices.has(oi)) {
                        extraAfterStart.push({
                            odgIdx: oi,
                            odgPage: odgData.structuredPages[oi],
                            pubPage: null
                        });
                    }
                }
                for (const extra of extraAfterStart) {
                    let insertPos = pairedEntries.length;
                    for (let idx = pairedEntries.length - 1; idx >= 0; idx--) {
                        if (pairedEntries[idx].odgIdx >= 0 && pairedEntries[idx].odgIdx < extra.odgIdx) {
                            insertPos = idx + 1;
                            break;
                        }
                        if (idx === 0) insertPos = 0;
                    }
                    pairedEntries.splice(insertPos, 0, extra);
                }
            }

            // Any remaining unused leading blank ODG pages are phantom blanks and are pruned cleanly
            result.blankPagesRemoved += leadingBlankIndices.length;
            odgData.structuredPages = pairedEntries.map((pe) => pe.odgPage);
        }

        // Prepare OLE object graphic lookup & collect ALL graphics for a single batch conversion
        const resolveOleGraphicForShape = (sh, oleShapeIdx) => {
            const oleChunk = oleChunksByParent.get(sh.id);
            let targetObj = null;

            // Match explicit "Object N" ASCII name inside 0x0022 chunk or numeric stream id
            if (oleChunk && oleChunk.data) {
                const ascii = oleChunk.data.toString('latin1');
                const m = /Object\s+\d+/i.exec(ascii);
                if (m) {
                    for (const [k, v] of oleObjects.entries()) {
                        if (k.toLowerCase() === m[0].toLowerCase()) {
                            targetObj = v;
                            break;
                        }
                    }
                }
                if (!targetObj && oleChunk.data.length >= 12 && oleChunk.data[8] === 0x4D && oleChunk.data[9] === 0x4F) {
                    const objNum = oleChunk.data.readUInt16LE(10);
                    const byNum = oleObjects.get(`Object ${objNum}`);
                    if (byNum) targetObj = byNum;
                }
            }

            // Positional fallback when 0x0022 count matches CFB Object count or unique WordArt
            if (!targetObj && oleEntriesOrdered.length > 0) {
                const idx = clamp(oleShapeIdx, 0, oleEntriesOrdered.length - 1);
                targetObj = oleEntriesOrdered[idx];
            }
            if (!targetObj) return null;

            const presBuf = targetObj.streams.OlePres000 || targetObj.streams.OlePres001 || targetObj.streams.CONTENTS || null;
            if (!presBuf) {
                // Scan any remaining stream inside the Object storage
                for (const sBuf of Object.values(targetObj.streams)) {
                    const g = extractGraphicFromBinary(sBuf);
                    if (g) return { ...g, objName: targetObj.name };
                }
                return null;
            }
            const graphic = extractGraphicFromBinary(presBuf);
            return graphic ? { ...graphic, objName: targetObj.name } : null;
        };

        const resolveImageGraphicForShape = (sh) => {
            const imgChunk = imageChunksByParent.get(sh.id);
            if (!imgChunk || !imgChunk.data) return null;
            return extractGraphicFromBinary(imgChunk.data);
        };

        // Pre-scan all graphics needed across active pages (0x0021, 0x0022, 0x001F tiles)
        const pendingMetafileJobs = [];
        const shapeGraphicRef = new Map();
        const borderArtNeededSlots = new Set();

        for (let pIdx = 0; pIdx < pubContentPages.length; pIdx++) {
            const pubPg = pubContentPages[pIdx];
            let oleCounter = 0;
            for (const sh of pubPg.shapes) {
                if (imageChunksByParent.has(sh.id)) {
                    const gr = resolveImageGraphicForShape(sh);
                    if (gr) {
                        const sha256 = crypto.createHash('sha256').update(gr.buf).digest('hex');
                        shapeGraphicRef.set(sh.id, { kind: 'image', sha256, ...gr });
                        if (!gr.isRaster) pendingMetafileJobs.push({ sha256, ext: gr.ext, buf: gr.buf });
                    }
                } else if (oleChunksByParent.has(sh.id)) {
                    const gr = resolveOleGraphicForShape(sh, oleCounter++);
                    if (gr) {
                        const sha256 = crypto.createHash('sha256').update(gr.buf).digest('hex');
                        shapeGraphicRef.set(sh.id, { kind: 'ole', sha256, ...gr });
                        if (!gr.isRaster) pendingMetafileJobs.push({ sha256, ext: gr.ext, buf: gr.buf });
                    }
                }

                if (sh.borderArtSlot >= 0 && sh.lwCode > 0 && borderArtMap.has(sh.borderArtSlot)) {
                    borderArtNeededSlots.add(sh.borderArtSlot);
                }
            }
        }

        // Also check master pages (index 1, 2) for BorderArt frames not yet discovered
        const masterBaShapes = [];
        for (let mIdx = 1; mIdx <= Math.min(2, parsedPages.length - 1); mIdx++) {
            for (const sh of parsedPages[mIdx].shapes) {
                if (sh.borderArtSlot >= 0 && sh.lwCode > 0 && borderArtMap.has(sh.borderArtSlot)) {
                    borderArtNeededSlots.add(sh.borderArtSlot);
                    masterBaShapes.push(sh);
                }
            }
        }

        for (const slotIdx of borderArtNeededSlots) {
            const ba = borderArtMap.get(slotIdx);
            if (!ba) continue;
            for (const tile of ba.tiles) {
                if (tile && tile.buf) {
                    pendingMetafileJobs.push({ sha256: tile.sha256, ext: tile.ext, buf: tile.buf });
                }
            }
        }

        // Convert all metafiles in ONE single batch pipeline
        const { svgMap, pngMap } = await convertAllLegacyGraphics(pendingMetafileJobs, helpers);

        if (!odgData.images || typeof odgData.images !== 'object') odgData.images = {};
        if (!Array.isArray(odgData.extractedImages)) odgData.extractedImages = [];

        const registerSvgOrRasterAsset = (href, buf, mimeType, ext, geom) => {
            const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
            const dataUri = `data:${mimeType};base64,${buf.toString('base64')}`;
            if (!odgData.images[href]) {
                odgData.images[href] = {
                    href,
                    mimeType,
                    ext,
                    supported: true,
                    reason: null,
                    byteLength: buf.length,
                    widthPx: Math.max(1, Math.round(geom.width)),
                    heightPx: Math.max(1, Math.round(geom.height)),
                    sha256,
                    dataUri
                };
            }
            if (!odgData.extractedImages.some((ei) => ei && ei.href === href)) {
                odgData.extractedImages.push({
                    href,
                    mimeType,
                    ext,
                    supported: true,
                    byteLength: buf.length,
                    sha256,
                    dataUri
                });
            }
            return dataUri;
        };

        // Process each matched ODG page <-> PUB content page
        const pageLoopEntries = pairedEntries.length > 0
            ? pairedEntries
            : odgData.structuredPages.map((op, i) => ({ odgPage: op, pubPage: pubContentPages[i] || null }));
        for (let pageIdx = 0; pageIdx < pageLoopEntries.length; pageIdx++) {
            const { odgPage, pubPage } = pageLoopEntries[pageIdx];
            if (!odgPage || !pubPage) continue;

            if (!Array.isArray(odgPage.shapes)) odgPage.shapes = [];
            if (!Array.isArray(odgPage.textBoxes)) odgPage.textBoxes = [];
            if (!Array.isArray(odgPage.images)) odgPage.images = [];
            if (!Array.isArray(odgPage.tables)) odgPage.tables = [];

            // Compute coordinate transform: gallery shelf coords vs pasteboard center (25", 25")
            const originX = PASTEBOARD_CENTER_EMU - pageWidthEmu / 2;
            const originY = PASTEBOARD_CENTER_EMU - pageHeightEmu / 2;

            const isPackedGalleryPage = Boolean(pubPage._packedHeightEmu);
            if (isPackedGalleryPage && pubPage._packedHeightEmu > pageHeightEmu) {
                const newHmm = emuToMm(pubPage._packedHeightEmu);
                const newHpt = emuToPt(pubPage._packedHeightEmu);
                const newHpx = emuToPx(pubPage._packedHeightEmu);
                odgPage.heightMm = newHmm;
                odgPage.heightPt = newHpt;
                odgPage.height = newHpx;
                if (odgPage.heightPx !== undefined) odgPage.heightPx = newHpx;
            }

            let inPageCount = 0;
            let minL = Infinity, minT = Infinity, maxR = -Infinity, maxB = -Infinity;
            for (const sh of pubPage.shapes) {
                if (sh._galleryEmu) {
                    inPageCount++;
                    continue;
                }
                const rx = sh.l - originX;
                const ry = sh.t - originY;
                if (rx >= -pageWidthEmu * 0.25 && rx <= pageWidthEmu * 1.25 &&
                    ry >= -pageHeightEmu * 0.25 && ry <= pageHeightEmu * 1.25) {
                    inPageCount++;
                }
                if (sh.l < minL) minL = sh.l;
                if (sh.t < minT) minT = sh.t;
                if (sh.r > maxR) maxR = sh.r;
                if (sh.b > maxB) maxB = sh.b;
            }

            let useGalleryRelocate = false;
            let galShiftX = -originX;
            let galShiftY = -originY;
            let galScale = 1;

            if (!isPackedGalleryPage && pubPage.shapes.length > 0 && inPageCount === 0 && Number.isFinite(minL)) {
                useGalleryRelocate = true;
                const margin = Math.round(0.4 * EMU_PER_INCH);
                const availW = Math.max(EMU_PER_INCH, pageWidthEmu - 2 * margin);
                const availH = Math.max(EMU_PER_INCH, pageHeightEmu - 2 * margin);
                const spanW = Math.max(1, maxR - minL);
                const spanH = Math.max(1, maxB - minT);
                galScale = Math.min(1, availW / spanW, availH / spanH);
                galShiftX = margin;
                galShiftY = margin;
            }

            const mapBox = (sh) => {
                if (sh._galleryEmu) {
                    return makeGeom(sh._galleryEmu.x, sh._galleryEmu.y, sh._galleryEmu.w, sh._galleryEmu.h);
                }
                if (useGalleryRelocate) {
                    const xEmu = galShiftX + (sh.l - minL) * galScale;
                    const yEmu = galShiftY + (sh.t - minT) * galScale;
                    const wEmu = Math.max(EMU_PER_PT, (sh.r - sh.l) * galScale);
                    const hEmu = Math.max(EMU_PER_PT, (sh.b - sh.t) * galScale);
                    return makeGeom(xEmu, yEmu, wEmu, hEmu);
                }
                const xEmu = sh.l - originX;
                const yEmu = sh.t - originY;
                const wEmu = Math.max(EMU_PER_PT, sh.r - sh.l);
                const hEmu = Math.max(EMU_PER_PT, sh.b - sh.t);
                return makeGeom(xEmu, yEmu, wEmu, hEmu);
            };

            const computedBoxes = pubPage.shapes.map((sh) => ({ sh, geom: mapBox(sh) }));

            // Pre-group 0x0000 text frames on this page by textId to detect multi-column linked stories
            const pageTidFrames = new Map();
            for (const item of computedBoxes) {
                if (item.sh.type === 0x0000 && item.sh.textId !== 0xFFFF) {
                    if (!pageTidFrames.has(item.sh.textId)) pageTidFrames.set(item.sh.textId, []);
                    pageTidFrames.get(item.sh.textId).push(item);
                }
            }

            // Collect PUB tables on this page so inflated ODG text boxes can be clamped above them
            const pubTableBoxesOnPage = computedBoxes
                .filter((b) => b.sh.type === 0x0001 && b.sh.tableGrid)
                .map((b) => getBoxMm(b.geom));

            // Snapshot pre-existing LibreOffice ODG elements so injected pub_* siblings never suppress each other
            const origImgCount = odgPage.images.length;
            const origTbCount = odgPage.textBoxes.length;
            const origTblCount = odgPage.tables.length;
            const origShpCount = odgPage.shapes.length;
            const matchedOrigImg = new Set();
            const matchedOrigTb = new Set();
            const matchedOrigTbl = new Set();
            const matchedOrigShp = new Set();

            // Pre-evaluate multi-frame linked stories (preserve flowed ODG columns if LibreOffice extracted any,
            // otherwise split story proportionally across dropped linked frames on this page)
            const linkedStoryPlan = new Map();
            for (const [tid, frames] of pageTidFrames.entries()) {
                if (frames.length <= 1) continue;
                const blk = textByTid.get(tid);
                const fullText = blk ? blk.text : '';
                let odgMatchedAny = false;
                const tempUsed = new Set(matchedOrigTb);
                for (const fr of frames) {
                    const idx = findMatchingTextBoxIndex(odgPage.textBoxes, fr.geom, fullText, {
                        maxIndex: origTbCount,
                        excludeSet: tempUsed
                    });
                    if (idx >= 0) {
                        tempUsed.add(idx);
                        matchedOrigTb.add(idx);
                        odgMatchedAny = true;
                    }
                }
                if (odgMatchedAny) {
                    linkedStoryPlan.set(tid, { skipAll: true });
                } else {
                    const parts = splitStoryTextAcrossFrames(fullText, frames);
                    const byShapeId = new Map();
                    for (let k = 0; k < frames.length; k++) {
                        byShapeId.set(frames[k].sh.id, parts[k] || '');
                    }
                    linkedStoryPlan.set(tid, { skipAll: false, byShapeId });
                }
            }

            const origCompositeBoxes = odgPage.shapes
                .filter((s) => s && s.type === 'compositeSvg')
                .map((s) => getBoxMm(s));
            const borderArtFrameBoxes = [];

            for (const { sh, geom } of computedBoxes) {
                // A. Handle Image (0x0021) or OLE (0x0022) shapes
                const gfx = shapeGraphicRef.get(sh.id);
                if (gfx) {
                    const alreadyImgIdx = findMatchingElementIndex(odgPage.images, geom, 4.0, {
                        maxIndex: origImgCount,
                        excludeSet: matchedOrigImg
                    });
                    if (alreadyImgIdx >= 0) {
                        matchedOrigImg.add(alreadyImgIdx);
                    } else {
                        let assetBuf = null;
                        let mime = null;
                        let ext = null;

                        if (gfx.isRaster) {
                            assetBuf = gfx.buf;
                            ext = gfx.ext;
                            mime = ext === '.jpg' ? 'image/jpeg' : 'image/png';
                        } else if (svgMap.has(gfx.sha256)) {
                            assetBuf = svgMap.get(gfx.sha256);
                            ext = '.svg';
                            mime = 'image/svg+xml';
                        } else if (pngMap.has(gfx.sha256)) {
                            assetBuf = pngMap.get(gfx.sha256);
                            ext = '.png';
                            mime = 'image/png';
                        }

                        if (assetBuf) {
                            const href = `Pictures/legacy_${gfx.kind}_${sh.id}${ext}`;
                            const dataUri = registerSvgOrRasterAsset(href, assetBuf, mime, ext, geom);
                            odgPage.images.push({
                                id: `pub_img_${sh.id}`,
                                name: gfx.objName || `pub_img_${sh.id}`,
                                imageId: href,
                                href,
                                mimeType: mime,
                                ...geom,
                                zIndex: sh.zIndex,
                                rotation: sh.rotationDeg || 0,
                                opacity: 1,
                                dataUri
                            });
                            if (gfx.kind === 'ole') result.oleObjectsRecovered++;
                            else result.imagesRecovered++;
                        }
                    }
                }

                // B. Handle BorderArt (0x001F) as 4 narrow perimeter edge strips behind all content
                if (sh.borderArtSlot >= 0 && sh.lwCode > 0 && borderArtMap.has(sh.borderArtSlot)) {
                    const baEntry = borderArtMap.get(sh.borderArtSlot);
                    const strips = buildBorderArtEdgeStrips(baEntry, geom, svgMap, pngMap);
                    if (strips.length > 0) {
                        for (let sIdx = 0; sIdx < strips.length; sIdx++) {
                            const strip = strips[sIdx];
                            const sGeom = makeGeom(
                                strip.xMm * EMU_PER_MM,
                                strip.yMm * EMU_PER_MM,
                                strip.widthMm * EMU_PER_MM,
                                strip.heightMm * EMU_PER_MM
                            );
                            const href = `Pictures/borderart_${pageIdx}_${sh.id}_s${sh.borderArtSlot}_${strip.side}.svg`;
                            const dataUri = registerSvgOrRasterAsset(href, strip.svgBuf, 'image/svg+xml', '.svg', sGeom);
                            odgPage.images.push({
                                id: `pub_ba_${sh.id}_${strip.side}`,
                                name: `${baEntry.name} (${strip.side})`,
                                borderArtName: baEntry.name,
                                borderArtSlot: sh.borderArtSlot,
                                borderArtSide: strip.side,
                                imageId: href,
                                href,
                                mimeType: 'image/svg+xml',
                                ...sGeom,
                                zIndex: -100 + sIdx,
                                rotation: sh.rotationDeg || 0,
                                rotationDeg: sh.rotationDeg || 0,
                                opacity: 1,
                                dataUri
                            });
                        }
                        result.borderArtRecovered++;
                        borderArtFrameBoxes.push(getBoxMm(geom));
                    }
                }

                // C. Handle Text Box (0x0000) un-scrambling, linked-story safety, & dropped recovery
                if (sh.type === 0x0000) {
                    const plan = sh.textId !== 0xFFFF ? linkedStoryPlan.get(sh.textId) : null;
                    if (plan && plan.skipAll) {
                        // Flowed story already extracted across ODG columns; preserve intact
                        continue;
                    }
                    const blk = sh.textId !== 0xFFFF ? textByTid.get(sh.textId) : null;
                    const textStr = (plan && plan.byShapeId && plan.byShapeId.has(sh.id))
                        ? plan.byShapeId.get(sh.id)
                        : (blk ? blk.text : '');

                    const matchIdx = findMatchingTextBoxIndex(odgPage.textBoxes, geom, textStr, {
                        maxIndex: origTbCount,
                        excludeSet: matchedOrigTb
                    });

                    if (matchIdx >= 0) {
                        matchedOrigTb.add(matchIdx);
                        const tb = odgPage.textBoxes[matchIdx];
                        if (textStr && textStr.trim().length > 0 && String(tb.text || '').trim() !== textStr.trim()) {
                            const updated = buildRecoveredTextBox(sh, geom, textStr, defaultFont);
                            tb.text = updated.text;
                            tb.paragraphs = updated.paragraphs;
                            if (!tb.fontFamily) tb.fontFamily = defaultFont;
                            result.textBoxesPatched++;
                        }
                        // Clamp inflated ODG textBox height when a table sits below it
                        const tbBox = getBoxMm(tb);
                        if (tbBox.h > geom.heightMm * 1.35) {
                            const collidesBelow = pubTableBoxesOnPage.some((tblBox) => (
                                Math.min(tbBox.r, tblBox.r) - Math.max(tbBox.x, tblBox.x) > 5 &&
                                tbBox.b > tblBox.y + 1 &&
                                geom.yMm + geom.heightMm <= tblBox.y + 3
                            ));
                            if (collidesBelow) {
                                tb.heightMm = geom.heightMm;
                                tb.heightPt = geom.heightPt;
                                tb.height = geom.height;
                                tb.h = geom.h;
                            }
                        }
                        if (isTransparentOrDefaultWhiteTextFill(sh) && (!tb.backgroundColor || String(tb.backgroundColor).toLowerCase() === '#ffffff')) {
                            tb.fill = 'none';
                            tb.backgroundColor = 'transparent';
                        }
                        if (sh.rotationDeg > 0) {
                            const expectedComp = (360 - sh.rotationDeg) % 360;
                            if (Math.abs((tb.rotation || 0) - expectedComp) < 2 || !tb.rotation) {
                                tb.rotation = sh.rotationDeg;
                                tb.rotationDeg = sh.rotationDeg;
                                result.rotationsFixed++;
                            }
                        }
                    } else if (textStr && textStr.trim().length > 0) {
                        const gBox = getBoxMm(geom);
                        const overlapsAny = odgPage.textBoxes.some((existing) => (
                            existing && boxesContainCenterOrOverlap(getBoxMm(existing), gBox, 0.25)
                        ));
                        if (!overlapsAny) {
                            odgPage.textBoxes.push(buildRecoveredTextBox(sh, geom, textStr, defaultFont));
                            result.textBoxesRecovered++;
                        }
                    }
                    continue;
                }

                // D. Handle Table (0x0001) recovery
                if (sh.type === 0x0001 && sh.tableGrid) {
                    const blk = sh.textId !== 0xFFFF ? textByTid.get(sh.textId) : null;
                    const cells = blk ? blk.cells : [];
                    const matchTblIdx = findMatchingElementIndex(odgPage.tables, geom, 5.0, {
                        maxIndex: origTblCount,
                        excludeSet: matchedOrigTbl
                    });
                    if (matchTblIdx >= 0) {
                        matchedOrigTbl.add(matchTblIdx);
                        const existingTbl = odgPage.tables[matchTblIdx];
                        if (!existingTbl.rows || existingTbl.rows.length < sh.tableGrid.numRows) {
                            odgPage.tables[matchTblIdx] = buildRecoveredTable(sh, geom, cells);
                            result.tablesRecovered++;
                        }
                    } else {
                        odgPage.tables.push(buildRecoveredTable(sh, geom, cells));
                        result.tablesRecovered++;
                    }
                    continue;
                }

                // E. Handle Geometric Shapes (0x0003..0x0008, plus border/fill rects not purely image/OLE)
                if (sh.type >= 0x0003 && sh.type <= 0x0008) {
                    const matchShIdx = findMatchingElementIndex(odgPage.shapes, geom, 3.5, {
                        maxIndex: origShpCount,
                        excludeSet: matchedOrigShp
                    });
                    if (matchShIdx >= 0) {
                        matchedOrigShp.add(matchShIdx);
                        const odgSh = odgPage.shapes[matchShIdx];
                        // Fix rotation complement bug
                        if (sh.rotationDeg > 0) {
                            const comp = (360 - sh.rotationDeg) % 360;
                            if (Math.abs((odgSh.rotation || 0) - comp) < 2 || !odgSh.rotation) {
                                odgSh.rotation = sh.rotationDeg;
                                result.rotationsFixed++;
                            }
                        }
                        // Fix bogus black or mismatched fills/strokes
                        if (sh.fillStyle < 2 && odgSh.fill && odgSh.fill !== 'none') {
                            odgSh.fill = 'none';
                            odgSh.fillColor = null;
                            result.colorsFixed++;
                        } else if (sh.fillStyle >= 2 && sh.fillColor && odgSh.fillColor &&
                            odgSh.fillColor.toLowerCase() !== sh.fillColor.toLowerCase()) {
                            odgSh.fill = 'solid';
                            odgSh.fillColor = sh.fillColor;
                            result.colorsFixed++;
                        }
                        if (sh.hasShadow && !odgSh.shadow) {
                            odgSh.shadow = {
                                enabled: true,
                                offsetXMm: emuToMm(SHADOW_OFFSET_EMU),
                                offsetYMm: emuToMm(SHADOW_OFFSET_EMU),
                                color: tintHexTowardWhite(sh.strokeColor || sh.fillColor || '#000000', 0.5)
                            };
                            result.shadowsPatched++;
                        }
                    } else if (!gfx && (sh.fillColor || sh.strokeColor || sh.type !== 0x0005 || sh.borderArtSlot >= 0)) {
                        const shBox = getBoxMm(geom);
                        const coveredByComposite = origCompositeBoxes.some((cb) => (
                            shBox.cx >= cb.x - 1.5 && shBox.cx <= cb.r + 1.5 && shBox.cy >= cb.y - 1.5 && shBox.cy <= cb.b + 1.5
                        ));
                        if (!coveredByComposite) {
                            odgPage.shapes.push(buildVectorShapePayload(sh, geom));
                            result.shapesRecovered++;
                            if (sh.hasShadow) result.shadowsPatched++;
                        }
                    }
                }
            }

            // Remove LibreOffice grey BorderArt placeholder frames and opaque white borderless text-backing rects
            if (odgPage.shapes.length > 0) {
                const transparentPubTextBoxes = computedBoxes
                    .filter((b) => b.sh.type === 0x0000 && isTransparentOrDefaultWhiteTextFill(b.sh))
                    .map((b) => getBoxMm(b.geom));
                const transparentOdgTextBoxes = odgPage.textBoxes
                    .filter((tb) => tb && (tb.fill === 'none' || !tb.backgroundColor || tb.backgroundColor === 'transparent'))
                    .map((tb) => getBoxMm(tb));
                const allTransTbBoxes = transparentOdgTextBoxes.concat(transparentPubTextBoxes);

                for (let sIdx = odgPage.shapes.length - 1; sIdx >= 0; sIdx--) {
                    const odgSh = odgPage.shapes[sIdx];
                    if (!odgSh || String(odgSh.id || '').startsWith('pub_')) continue;
                    const shBox = getBoxMm(odgSh);

                    // 1. Strip or remove grey placeholder border matching recovered BorderArt (e.g. AWARD.PUB shp_0_1)
                    const matchesBaFrame = borderArtFrameBoxes.some((baBox) => {
                        const dx = Math.abs(shBox.x - baBox.x);
                        const dy = Math.abs(shBox.y - baBox.y);
                        const dw = Math.abs(shBox.w - baBox.w);
                        const dh = Math.abs(shBox.h - baBox.h);
                        return computeBoxIoU(shBox, baBox) >= 0.85 || (dx <= 4.5 && dy <= 4.5 && dw <= 6.0 && dh <= 6.0);
                    });
                    if (matchesBaFrame) {
                        const hasVisibleFill = odgSh.fill && odgSh.fill !== 'none' && odgSh.fillColor && String(odgSh.fillColor).toLowerCase() !== 'transparent';
                        if (!hasVisibleFill) {
                            odgPage.shapes.splice(sIdx, 1);
                            continue;
                        }
                        odgSh.stroke = null;
                        odgSh.strokeColor = null;
                        odgSh.strokeWidth = 0;
                        odgSh.strokeWidthMm = 0;
                        odgSh.strokeWidthPt = 0;
                    }

                    // 2. Remove opaque solid-#ffffff borderless backing shapes behind transparent text boxes (e.g. BAS2COL.PUB)
                    const isSolidWhite = odgSh.fill === 'solid' && String(odgSh.fillColor || '').toLowerCase() === '#ffffff';
                    const hasStroke = (odgSh.strokeColor && String(odgSh.strokeColor).toLowerCase() !== 'none') &&
                        (Number(odgSh.strokeWidthMm) > 0 || Number(odgSh.strokeWidthPt) > 0 || Number(odgSh.strokeWidth) > 0);
                    if (isSolidWhite && !hasStroke) {
                        const backsTransparentText = allTransTbBoxes.some((tbBox) => {
                            const dx = Math.abs(shBox.x - tbBox.x);
                            const dy = Math.abs(shBox.y - tbBox.y);
                            const dw = Math.abs(shBox.w - tbBox.w);
                            const dh = Math.abs(shBox.h - tbBox.h);
                            return boxesContainCenterOrOverlap(shBox, tbBox, 0.5) || (dx <= 3.0 && dy <= 3.0 && dw <= 5.0 && dh <= 5.0);
                        });
                        if (backsTransparentText) {
                            odgPage.shapes.splice(sIdx, 1);
                        }
                    }
                }
            }

            // Ensure thick left/top border lines (e.g. INVOICE2.PUB) clear text padding and stay below text
            applyBorderLineClearanceToTextBoxes(odgPage);

            // Re-sort Z-order cleanly and mark PDF background unnecessary when recovered elements exist
            odgPage.shapes.sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));
            odgPage.images.sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));
            odgPage.textBoxes.sort((a, b) => (a.zIndex || 0) - (b.zIndex || 0));
        }

        // Re-number 1-based page numbers after blank-page pruning
        for (let i = 0; i < odgData.structuredPages.length; i++) {
            odgData.structuredPages[i].pageNumber = i + 1;
        }
        if (odgData.stats) {
            odgData.stats.pageCount = odgData.structuredPages.length;
            odgData.stats.imageCount = Object.keys(odgData.images || {}).length;
            odgData.stats.legacyRecovered = true;
        }
        const finalPageCount = Array.isArray(odgData && odgData.structuredPages) ? odgData.structuredPages.length : 0;
        const twoPageSpread = Boolean(hasDocSpreadFlag && finalPageCount >= 2);
        odgData.twoPageSpread = twoPageSpread;
        odgData.coverPageAlone = true;
        result.twoPageSpread = twoPageSpread;
    } catch (err) {
        result.error = err && err.message ? err.message : String(err);
    }

    return result;
}

module.exports = {
    patchOdgLegacyFromPub,
    decodeColorRef,
    decodeLineWidthPt,
    decodeCp1252,
    isLegacyPub959798
};
