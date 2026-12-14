/**
 * Original OpenPublisher GNU GPL v2 module for modern Microsoft Publisher 2000+
 * (0x2C) / MS-ODRAW EscherStm shape extraction (independent of alosslessdev/mspub-file-format).
 */

const crypto = require('crypto');
const fs = require('fs');

let CFB = null;
try {
    CFB = require('cfb');
} catch (_) {
    CFB = null;
}

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const EMU_PER_INCH = 914400;
const EMU_PER_PX = 9525; // 914400 / 96 DPI
const EMU_PER_MM = 36000;
const EMU_PER_PT = 12700;
const MAX_CHUNKS = 50000;
const MAX_ESCHER_RECORDS = 100000;
const VIEWBOX_SIZE = 21600;

// Non-geometric Escher shape types handled natively as containers, images, text, or connectors.
const SKIP_MSOSPT_IDS = new Set([
    0,   // NotPrimitive / group / freeform
    20,  // Line
    32, 33, 34, 35, 36, 37, 38, 39, 40, // Connectors
    75,  // PictureFrame
    202  // TextBox
]);

function roundMetric(val, decimals = 2) {
    if (!Number.isFinite(val)) return 0;
    const f = Math.pow(10, decimals);
    return Math.round(val * f) / f;
}

function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
}

function normalizeRotationDeg(deg) {
    if (!Number.isFinite(deg)) return 0;
    let d = deg % 360;
    if (d <= -180) d += 360;
    if (d > 180) d -= 360;
    const rounded = roundMetric(d, 2);
    return rounded === 0 ? 0 : rounded;
}

function fmtCoord(n) {
    return String(Math.round(n));
}

function toStrictHex(r, g, b) {
    return '#' + [clamp(Math.round(r), 0, 255), clamp(Math.round(g), 0, 255), clamp(Math.round(b), 0, 255)]
        .map((c) => c.toString(16).padStart(2, '0').toUpperCase())
        .join('');
}

function readCfbStream(container, targetName) {
    if (!container || !CFB) return null;
    const direct = CFB.find(container, targetName) || CFB.find(container, '/' + targetName);
    if (direct && direct.content && direct.content.length > 0) {
        return Buffer.from(direct.content);
    }
    const lowerTarget = targetName.toLowerCase();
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

function readPubFieldValue(buf, dtype, pos, end) {
    if (dtype === 0x08 || dtype === 0x78) {
        return { value: true, nextOffset: pos, rawStart: pos, rawEnd: pos };
    }
    if (dtype === 0x10 || dtype === 0x12 || dtype === 0x18) {
        if (pos + 2 > end) return null;
        return { value: buf.readUInt16LE(pos), nextOffset: pos + 2, rawStart: pos, rawEnd: pos + 2 };
    }
    if (dtype === 0x20 || dtype === 0x22 || dtype === 0x48 || dtype === 0x58 || dtype === 0x68 || dtype === 0x70 || dtype === 0xb8) {
        if (pos + 4 > end) return null;
        return { value: buf.readUInt32LE(pos), nextOffset: pos + 4, rawStart: pos, rawEnd: pos + 4 };
    }
    if (dtype === 0x28 || dtype === 0x30) {
        if (pos + 8 > end) return null;
        return { value: null, nextOffset: pos + 8, rawStart: pos, rawEnd: pos + 8 };
    }
    if ((dtype & 0x80) !== 0) {
        if (pos + 4 > end) return null;
        const len = buf.readUInt32LE(pos);
        if (len < 4 || pos + len > end) return null;
        return { value: len, nextOffset: pos + len, rawStart: pos + 4, rawEnd: pos + len };
    }
    return null;
}

function parsePubFields(buf, start, end) {
    const fields = {};
    const raw = {};
    let pos = start;
    let steps = 0;
    while (pos + 2 <= end && steps < 4096) {
        steps++;
        const fid = buf[pos];
        const dtype = buf[pos + 1];
        const parsed = readPubFieldValue(buf, dtype, pos + 2, end);
        if (!parsed) break;
        if (fields[fid] === undefined) {
            fields[fid] = parsed.value;
            raw[fid] = { dtype, rawStart: parsed.rawStart, rawEnd: parsed.rawEnd };
        }
        pos = parsed.nextOffset;
    }
    return { fields, raw };
}

function parseIdList(buf, start, end) {
    const ids = [];
    let p = start;
    let steps = 0;
    while (p + 2 <= end && steps < 4096) {
        steps++;
        const dtype = buf[p + 1];
        const parsed = readPubFieldValue(buf, dtype, p + 2, end);
        if (!parsed) break;
        if (typeof parsed.value === 'number') {
            ids.push(parsed.value);
        }
        p = parsed.nextOffset;
    }
    return ids;
}

function parseContentsChunks(buf) {
    if (!buf || buf.length < 0x40) return [];
    const magic = buf.readUInt32LE(0x00);
    if (magic !== 0x002cace8) return [];

    const trailerOff = buf.readUInt32LE(0x1a);
    if (trailerOff < 0x40 || trailerOff + 8 > buf.length) return [];

    const trailerLen = buf.readUInt32LE(trailerOff);
    const trailerEnd = Math.min(buf.length, trailerOff + trailerLen);
    if (trailerLen < 8 || trailerOff + 4 >= trailerEnd) return [];

    let listStart = -1;
    let listEnd = -1;
    let pos = trailerOff + 4;
    let steps = 0;
    while (pos + 2 <= trailerEnd && steps < 512) {
        steps++;
        const fid = buf[pos];
        const dtype = buf[pos + 1];
        const parsed = readPubFieldValue(buf, dtype, pos + 2, trailerEnd);
        if (!parsed) break;
        if (fid === 0x03 && (dtype & 0x80) !== 0) {
            listStart = parsed.rawStart;
            listEnd = parsed.rawEnd;
            break;
        }
        pos = parsed.nextOffset;
    }
    if (listStart < 0 || listStart >= listEnd) return [];

    const chunks = [];
    let sp = listStart;
    let seq = 0;
    while (sp + 2 <= listEnd && seq < MAX_CHUNKS) {
        if (buf[sp] === 0x00 && buf[sp + 1] === 0x78) {
            sp += 2;
            seq++;
            continue;
        }
        if (buf[sp] === 0x00 && buf[sp + 1] === 0x88) {
            if (sp + 6 > listEnd) break;
            const entryLen = buf.readUInt32LE(sp + 2);
            if (entryLen < 4 || sp + 2 + entryLen > listEnd) break;
            const { fields } = parsePubFields(buf, sp + 6, sp + 2 + entryLen);
            chunks.push({
                id: seq,
                type: fields[0x02] || 0,
                offset: fields[0x04] || 0,
                parentId: fields[0x05] || 0
            });
            sp += 2 + entryLen;
            seq++;
            continue;
        }
        break;
    }
    return chunks;
}

function readChunkBody(buf, chunk) {
    if (!chunk || !chunk.offset || chunk.offset < 0x40 || chunk.offset + 4 > buf.length) return null;
    const len = buf.readUInt32LE(chunk.offset);
    if (len < 4 || chunk.offset + len > buf.length) return null;
    return parsePubFields(buf, chunk.offset + 4, chunk.offset + len);
}

function extractSchemeColors(buf, chunks) {
    const scheme = ['#000000', null, null, null, null, null, null, '#FFFFFF'];
    const paletteChunk = chunks.find((c) => c.type === 0x005c && c.offset >= 0x40 && c.offset + 4 <= buf.length);
    if (!paletteChunk) return scheme;

    const chunkLen = buf.readUInt32LE(paletteChunk.offset);
    const chunkEnd = Math.min(buf.length, paletteChunk.offset + chunkLen);
    let pos = paletteChunk.offset + 4;
    let containerStart = -1;
    let containerEnd = -1;

    while (pos + 2 <= chunkEnd) {
        const fid = buf[pos];
        const dtype = buf[pos + 1];
        const parsed = readPubFieldValue(buf, dtype, pos + 2, chunkEnd);
        if (!parsed) break;
        if (fid === 0x02 && (dtype & 0x80) !== 0) {
            containerStart = parsed.rawStart;
            containerEnd = parsed.rawEnd;
            break;
        }
        pos = parsed.nextOffset;
    }
    if (containerStart < 0) return scheme;

    let cp = containerStart;
    let idx = 0;
    while (cp + 2 <= containerEnd && idx < 64) {
        if (buf[cp] === 0x00 && buf[cp + 1] === 0x78) {
            if (!scheme[idx] && idx === 0) scheme[idx] = '#000000';
            cp += 2;
            idx++;
            continue;
        }
        if (buf[cp] === 0x00 && buf[cp + 1] === 0x88) {
            if (cp + 6 > containerEnd) break;
            const entryLen = buf.readUInt32LE(cp + 2);
            if (entryLen < 4 || cp + 2 + entryLen > containerEnd) break;
            const { fields } = parsePubFields(buf, cp + 6, cp + 2 + entryLen);
            if (fields[0x01] !== undefined) {
                const rawVal = fields[0x01] >>> 0;
                scheme[idx] = toStrictHex(rawVal & 0xff, (rawVal >>> 8) & 0xff, (rawVal >>> 16) & 0xff);
            }
            cp += 2 + entryLen;
            idx++;
            continue;
        }
        break;
    }
    return scheme;
}

function resolveEscherColor(colorRef, schemeColors) {
    if (colorRef === undefined || colorRef === null) return null;
    const val = colorRef >>> 0;
    const flag = (val >>> 24) & 0xff;
    if (flag === 0x00) {
        return toStrictHex(val & 0xff, (val >>> 8) & 0xff, (val >>> 16) & 0xff);
    }
    if (flag === 0x08) {
        const idx = val & 0xff;
        const mapped = schemeColors[idx];
        return mapped && HEX_COLOR_RE.test(mapped) ? mapped : null;
    }
    return null;
}

/**
 * Resolves ordered visible document Page chunk IDs from Contents (0x0044 -> 0x0043).
 * Real content pages carry field 0x10 === 5; Master pages carry 0 (left), 1 (right), or 3 (single).
 * Trailing pasteboard/scratch pages (field 0x06 uint32[0] === 0, or past odgPageCount) are excluded.
 */
function extractVisiblePageIds(contentsBuf, chunks, odgPageCount) {
    const chunkById = new Map(chunks.map((c) => [c.id, c]));
    const docChunk = chunks.find((c) => c.type === 0x0044);
    const docBody = docChunk ? readChunkBody(contentsBuf, docChunk) : null;
    const candidateIds = (docBody && docBody.raw[0x02])
        ? parseIdList(contentsBuf, docBody.raw[0x02].rawStart, docBody.raw[0x02].rawEnd)
        : chunks.filter((c) => c.type === 0x0043).map((c) => c.id);

    const visibleIds = [];
    const fallbackIds = [];

    for (const pid of candidateIds) {
        const pc = chunkById.get(pid);
        if (!pc || pc.type !== 0x0043) continue;
        const body = readChunkBody(contentsBuf, pc);
        if (!body) continue;
        if (body.fields[0x10] !== 5) continue; // Exclude all master pages (0 = left, 1 = right, 3 = single)

        let firstFlag = 0;
        if (body.raw[0x06] && body.raw[0x06].rawEnd - body.raw[0x06].rawStart >= 4) {
            firstFlag = contentsBuf.readUInt32LE(body.raw[0x06].rawStart);
        }
        if (firstFlag !== 0) {
            visibleIds.push(pid);
        } else if ((body.fields[0x01] || 0) > 0) {
            fallbackIds.push(pid);
        }
    }

    if (visibleIds.length > 0) {
        return odgPageCount > 0 ? visibleIds.slice(0, odgPageCount) : visibleIds;
    }
    return fallbackIds.slice(0, Math.max(1, odgPageCount || fallbackIds.length));
}

const BOOL_BITFIELD_PIDS = new Set([0x00ff, 0x01bf, 0x01ff, 0x023f, 0x03bf]);

function mergeEscherBoolBitfield(existingVal, newVal) {
    if (existingVal === undefined) return newVal >>> 0;
    const mask = (newVal >>> 16) & 0xffff;
    const existingMask = (existingVal >>> 16) & 0xffff;
    const existingBits = existingVal & 0xffff;
    const newBits = newVal & 0xffff;
    const mergedMask = existingMask | mask;
    const mergedBits = (existingBits & ~mask) | (newBits & mask);
    return ((mergedMask << 16) | mergedBits) >>> 0;
}

function readEscherOptProperties(buf, count, start, end, target, complexTarget = null, isTertiary = false) {
    const complexEntries = [];
    for (let i = 0; i < count && start + (i + 1) * 6 <= end; i++) {
        const opid = buf.readUInt16LE(start + i * 6);
        const pid = opid & 0x3fff;
        const isComplex = Boolean(opid & 0x8000);
        const val = buf.readUInt32LE(start + i * 6 + 2);
        if (!isTertiary) {
            target[pid] = val;
        } else if (BOOL_BITFIELD_PIDS.has(pid)) {
            target[pid] = mergeEscherBoolBitfield(target[pid], val);
        } else if (target[pid] === undefined) {
            target[pid] = val;
        }
        if (isComplex) {
            complexEntries.push({ pid, len: val });
        }
    }

    let cpos = start + count * 6;
    for (const item of complexEntries) {
        if (cpos >= end) break;
        const sliceEnd = Math.min(end, cpos + item.len);
        if (complexTarget && (!isTertiary || complexTarget[item.pid] === undefined)) {
            complexTarget[item.pid] = buf.subarray(cpos, sliceEnd);
        }
        cpos = sliceEnd;
    }
}

function decodeUtf16LeZ(buf) {
    if (!buf || buf.length < 2) return '';
    return buf.toString('utf16le').replace(/\0+$/g, '').replace(/\r\n?/g, '\n');
}

function parseEscherShadeColors(buf, schemeColors) {
    if (!buf || buf.length < 6) return null;
    const nElems = buf.readUInt16LE(0);
    const cbElem = buf.readUInt16LE(4);
    if (nElems === 0 || nElems > 64 || cbElem < 4) return null;

    const stops = [];
    for (let i = 0; i < nElems && 6 + (i + 1) * cbElem <= buf.length; i++) {
        const off = 6 + i * cbElem;
        const colorRef = buf.readUInt32LE(off);
        const color = resolveEscherColor(colorRef, schemeColors);
        if (!color) continue;
        const offset = cbElem >= 8
            ? clamp(buf.readInt32LE(off + 4) / 65536, 0, 1)
            : (nElems > 1 ? i / (nElems - 1) : 0);
        stops.push({ color, offset: roundMetric(offset, 4) });
    }
    if (stops.length === 0) return null;
    const span = stops.length >= 2 ? (stops[stops.length - 1].offset - stops[0].offset) : 0;
    return { stops, span };
}

function findEscherDgContainers(buf) {
    const results = [];
    for (let i = 0; i + 8 <= buf.length; i++) {
        if (buf[i] === 0x0f && buf[i + 1] === 0x00 && buf[i + 2] === 0x02 && buf[i + 3] === 0xf0) {
            const len = buf.readUInt32LE(i + 4);
            if (len >= 8 && i + 8 + len <= buf.length) {
                const prefix = i >= 4 ? buf.readUInt32LE(i - 4) : null;
                results.push({ offset: i, len, prefix, dataStart: i + 8, dataEnd: i + 8 + len });
                i += 7 + len;
            }
        }
    }
    return results;
}

function mapChildAnchorThroughGroup(anchor, group) {
    const [gl, gt, gr, gb] = group.rcg;
    const [dl, dt, dr, db] = group.dst;
    const gw = gr - gl;
    const gh = gb - gt;
    if (gw === 0 || gh === 0) return anchor;
    const sx = (dr - dl) / gw;
    const sy = (db - dt) / gh;
    return [
        dl + (anchor[0] - gl) * sx,
        dt + (anchor[1] - gt) * sy,
        dl + (anchor[2] - gl) * sx,
        dt + (anchor[3] - gt) * sy
    ];
}

function mapAnchorThroughStack(anchor, groupStack) {
    let cur = anchor;
    for (let i = groupStack.length - 1; i >= 0; i--) {
        cur = mapChildAnchorThroughGroup(cur, groupStack[i]);
    }
    return cur;
}

function parseSpContainerRecord(escherBuf, ds, de, groupStack) {
    let msospt = null;
    let spid = null;
    let flags = 0;
    let clientAnchor = null;
    let childAnchor = null;
    let spgrRect = null;
    let clientDataFields = null;
    const opts = {};
    const complexOpts = {};

    let cp = ds;
    let steps = 0;
    while (cp + 8 <= de && steps < MAX_ESCHER_RECORDS) {
        steps++;
        const cvi = escherBuf.readUInt16LE(cp);
        const cinst = (cvi >>> 4) & 0x0fff;
        const cfbt = escherBuf.readUInt16LE(cp + 2);
        const clen = escherBuf.readUInt32LE(cp + 4);
        const cds = cp + 8;
        const cde = Math.min(de, cds + clen);
        if (cde < cds) break;

        if (cfbt === 0xf00a && cds + 8 <= cde) {
            msospt = cinst;
            spid = escherBuf.readUInt32LE(cds);
            flags = escherBuf.readUInt32LE(cds + 4);
        } else if (cfbt === 0xf009 && cds + 16 <= cde) {
            spgrRect = [
                escherBuf.readInt32LE(cds),
                escherBuf.readInt32LE(cds + 4),
                escherBuf.readInt32LE(cds + 8),
                escherBuf.readInt32LE(cds + 12)
            ];
        } else if (cfbt === 0xf00b || cfbt === 0xf122) {
            readEscherOptProperties(escherBuf, cinst, cds, cde, opts, complexOpts, cfbt === 0xf122);
        } else if (cfbt === 0xf00f && cds + 16 <= cde) {
            childAnchor = [
                escherBuf.readInt32LE(cds),
                escherBuf.readInt32LE(cds + 4),
                escherBuf.readInt32LE(cds + 8),
                escherBuf.readInt32LE(cds + 12)
            ];
        } else if (cfbt === 0xf010 && cds + 6 <= cde) {
            const blen = escherBuf.readUInt32LE(cds);
            const bend = Math.min(cde, cds + Math.max(4, blen));
            const ca = parsePubFields(escherBuf, cds + 4, bend).fields;
            if (ca[1] !== undefined && ca[2] !== undefined && ca[3] !== undefined && ca[4] !== undefined) {
                clientAnchor = [ca[1] | 0, ca[2] | 0, ca[3] | 0, ca[4] | 0];
            }
        } else if (cfbt === 0xf011 && cds + 6 <= cde) {
            const blen = escherBuf.readUInt32LE(cds);
            const bend = Math.min(cde, cds + Math.max(4, blen));
            clientDataFields = parsePubFields(escherBuf, cds + 4, bend).fields;
        }
        cp += 8 + clen;
    }

    let resolvedRect = null;
    if (clientAnchor) {
        resolvedRect = clientAnchor;
    } else if (childAnchor) {
        resolvedRect = groupStack.length > 0 ? mapAnchorThroughStack(childAnchor, groupStack) : childAnchor;
    }

    const groupRotationDeg = groupStack.length > 0
        ? (groupStack[groupStack.length - 1].groupRotDeg || 0)
        : 0;
    const rotatedGroupStack = groupStack
        .filter((g) => g && g.dst && Math.abs(g.selfRotDeg || 0) > 0.05)
        .map((g) => ({ dst: g.dst, rotDeg: g.selfRotDeg }));

    return { msospt, spid, flags, spgrRect, resolvedRect, groupRotationDeg, rotatedGroupStack, opts, complexOpts, clientDataFields };
}

function collectEscherShapes(escherBuf) {
    const collected = [];
    if (!escherBuf || escherBuf.length < 8) return collected;

    const dgContainers = findEscherDgContainers(escherBuf);
    const primaryDgs = dgContainers.filter((d) => d.prefix === 0);
    const targetDgs = primaryDgs.length > 0 ? primaryDgs : dgContainers;
    let recCounter = 0;

    function walk(start, end, groupStack, depth) {
        if (depth > 16) return;
        let pos = start;
        while (pos + 8 <= end && recCounter < MAX_ESCHER_RECORDS) {
            recCounter++;
            const vi = escherBuf.readUInt16LE(pos);
            const ver = vi & 0x0f;
            const fbt = escherBuf.readUInt16LE(pos + 2);
            const len = escherBuf.readUInt32LE(pos + 4);
            if (pos + 8 + len > end) break;
            const ds = pos + 8;
            const de = ds + len;

            if (fbt === 0xf003) {
                let nextStack = groupStack;
                if (ds + 8 <= de) {
                    const fvi = escherBuf.readUInt16LE(ds);
                    const ffbt = escherBuf.readUInt16LE(ds + 2);
                    const flen = escherBuf.readUInt32LE(ds + 4);
                    if ((fvi & 0x0f) === 0x0f && ffbt === 0xf004 && ds + 8 + flen <= de) {
                        const hdr = parseSpContainerRecord(escherBuf, ds + 8, ds + 8 + flen, groupStack);
                        const parentRotDeg = groupStack.length > 0 ? (groupStack[groupStack.length - 1].groupRotDeg || 0) : 0;
                        const hdrRotDeg = (hdr.opts && hdr.opts[0x0004] !== undefined)
                            ? ((hdr.opts[0x0004] | 0) / 65536)
                            : 0;
                        const nextGroupRotDeg = normalizeRotationDeg(parentRotDeg + hdrRotDeg);
                        if (hdr.spgrRect && hdr.resolvedRect) {
                            nextStack = groupStack.concat([{
                                rcg: hdr.spgrRect,
                                dst: hdr.resolvedRect,
                                selfRotDeg: normalizeRotationDeg(hdrRotDeg),
                                groupRotDeg: nextGroupRotDeg
                            }]);
                        }
                    }
                }
                walk(ds, de, nextStack, depth + 1);
            } else if (fbt === 0xf004) {
                const shape = parseSpContainerRecord(escherBuf, ds, de, groupStack);
                if (shape.spid !== null) {
                    collected.push(shape);
                }
            } else if (ver === 0x0f) {
                walk(ds, de, groupStack, depth + 1);
            }

            pos += 8 + len;
        }
    }

    for (const dg of targetDgs) {
        walk(dg.dataStart, dg.dataEnd, [], 0);
    }
    return collected;
}

// =============================================================================
// SVG Path Helpers & Parametric OfficeArt AutoShape Generators (21600x21600)
// =============================================================================

function polyPath(pts, closed = true) {
    if (!pts || pts.length === 0) return '';
    const head = `M${fmtCoord(pts[0][0])},${fmtCoord(pts[0][1])}`;
    const rest = pts.slice(1).map((p) => `L${fmtCoord(p[0])},${fmtCoord(p[1])}`).join(' ');
    return closed ? `${head} ${rest} Z` : `${head} ${rest}`;
}

function regularStarPath(points, cx, cy, rOuter, rInner, startDeg = -90) {
    const verts = [];
    const total = points * 2;
    for (let i = 0; i < total; i++) {
        const rad = ((startDeg + (i * 360) / total) * Math.PI) / 180;
        const r = i % 2 === 0 ? rOuter : rInner;
        verts.push([cx + r * Math.cos(rad), cy + r * Math.sin(rad)]);
    }
    return polyPath(verts, true);
}

function regularPolygonPath(sides, cx, cy, rx, ry, startDeg = -90) {
    const verts = [];
    for (let i = 0; i < sides; i++) {
        const rad = ((startDeg + (i * 360) / sides) * Math.PI) / 180;
        verts.push([cx + rx * Math.cos(rad), cy + ry * Math.sin(rad)]);
    }
    return polyPath(verts, true);
}

function roundedRectSubpath(x, y, w, h, r) {
    const rad = Math.max(0, Math.min(r, w / 2, h / 2));
    if (rad <= 0) {
        return polyPath([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true);
    }
    return [
        `M${fmtCoord(x + rad)},${fmtCoord(y)}`,
        `L${fmtCoord(x + w - rad)},${fmtCoord(y)}`,
        `Q${fmtCoord(x + w)},${fmtCoord(y)} ${fmtCoord(x + w)},${fmtCoord(y + rad)}`,
        `L${fmtCoord(x + w)},${fmtCoord(y + h - rad)}`,
        `Q${fmtCoord(x + w)},${fmtCoord(y + h)} ${fmtCoord(x + w - rad)},${fmtCoord(y + h)}`,
        `L${fmtCoord(x + rad)},${fmtCoord(y + h)}`,
        `Q${fmtCoord(x)},${fmtCoord(y + h)} ${fmtCoord(x)},${fmtCoord(y + h - rad)}`,
        `L${fmtCoord(x)},${fmtCoord(y + rad)}`,
        `Q${fmtCoord(x)},${fmtCoord(y)} ${fmtCoord(x + rad)},${fmtCoord(y)} Z`
    ].join(' ');
}

function circleSubpath(cx, cy, r) {
    return [
        `M${fmtCoord(cx)},${fmtCoord(cy - r)}`,
        `A${fmtCoord(r)},${fmtCoord(r)} 0 1,1 ${fmtCoord(cx)},${fmtCoord(cy + r)}`,
        `A${fmtCoord(r)},${fmtCoord(r)} 0 1,1 ${fmtCoord(cx)},${fmtCoord(cy - r)} Z`
    ].join(' ');
}

/**
 * Normalizes callout tail tip inside [600..21000] while preserving which side the pointer exits from.
 */
function buildWedgeCalloutPath(adj, rounded) {
    const rawAdj1 = adj[0] !== undefined ? adj[0] : -20833;
    const rawAdj2 = adj[1] !== undefined ? adj[1] : 23500;

    // Determine dominant side (bottom default in MS Publisher callouts)
    const dx = rawAdj1 - 10800;
    const dy = rawAdj2 - 10800;
    let side = 'bottom';
    if (rawAdj2 > 18000 || (Math.abs(dy) >= Math.abs(dx) && dy > 0)) side = 'bottom';
    else if (rawAdj2 < 3600 || (Math.abs(dy) >= Math.abs(dx) && dy < 0)) side = 'top';
    else if (dx < 0) side = 'left';
    else side = 'right';

    const margin = 400;
    const tailDepth = 4300;
    let bx = margin;
    let by = margin;
    let bw = VIEWBOX_SIZE - 2 * margin;
    let bh = VIEWBOX_SIZE - 2 * margin;

    if (side === 'bottom') bh -= tailDepth;
    else if (side === 'top') { by += tailDepth; bh -= tailDepth; }
    else if (side === 'right') bw -= tailDepth;
    else { bx += tailDepth; bw -= tailDepth; }

    const bx2 = bx + bw;
    const by2 = by + bh;
    const r = rounded ? Math.min(2600, Math.round(Math.min(bw, bh) * 0.22)) : 0;
    const tipX = clamp(rawAdj1, bx + 400, bx2 - 400);
    const tipY = clamp(rawAdj2, by + 400, by2 - 400);

    if (side === 'bottom') {
        const baseMid = clamp(bx + (rawAdj1 < 0 ? bw * 0.28 : rawAdj1 > VIEWBOX_SIZE ? bw * 0.72 : (rawAdj1 - bx) * 0.65 + bw * 0.18), bx + r + 1800, bx2 - r - 1800);
        const w1 = clamp(baseMid + 1400, bx + r + 800, bx2 - r);
        const w2 = clamp(baseMid - 1400, bx + r, w1 - 900);
        const tx = rawAdj1 < 0 ? bx + 800 : (rawAdj1 > VIEWBOX_SIZE ? bx2 - 800 : tipX);
        const ty = VIEWBOX_SIZE - margin;
        return [
            `M${fmtCoord(bx + r)},${fmtCoord(by)}`,
            `L${fmtCoord(bx2 - r)},${fmtCoord(by)}`,
            r ? `Q${fmtCoord(bx2)},${fmtCoord(by)} ${fmtCoord(bx2)},${fmtCoord(by + r)}` : '',
            `L${fmtCoord(bx2)},${fmtCoord(by2 - r)}`,
            r ? `Q${fmtCoord(bx2)},${fmtCoord(by2)} ${fmtCoord(bx2 - r)},${fmtCoord(by2)}` : '',
            `L${fmtCoord(w1)},${fmtCoord(by2)}`,
            `L${fmtCoord(tx)},${fmtCoord(ty)}`,
            `L${fmtCoord(w2)},${fmtCoord(by2)}`,
            `L${fmtCoord(bx + r)},${fmtCoord(by2)}`,
            r ? `Q${fmtCoord(bx)},${fmtCoord(by2)} ${fmtCoord(bx)},${fmtCoord(by2 - r)}` : '',
            `L${fmtCoord(bx)},${fmtCoord(by + r)}`,
            r ? `Q${fmtCoord(bx)},${fmtCoord(by)} ${fmtCoord(bx + r)},${fmtCoord(by)}` : '',
            'Z'
        ].filter(Boolean).join(' ');
    }

    if (side === 'top') {
        const baseMid = clamp(tipX, bx + r + 1800, bx2 - r - 1800);
        const w1 = clamp(baseMid - 1400, bx + r, bx2 - r - 900);
        const w2 = clamp(baseMid + 1400, w1 + 900, bx2 - r);
        const tx = clamp(tipX, bx + 800, bx2 - 800);
        return [
            `M${fmtCoord(bx + r)},${fmtCoord(by)}`,
            `L${fmtCoord(w1)},${fmtCoord(by)}`,
            `L${fmtCoord(tx)},${fmtCoord(margin)}`,
            `L${fmtCoord(w2)},${fmtCoord(by)}`,
            `L${fmtCoord(bx2 - r)},${fmtCoord(by)}`,
            r ? `Q${fmtCoord(bx2)},${fmtCoord(by)} ${fmtCoord(bx2)},${fmtCoord(by + r)}` : '',
            `L${fmtCoord(bx2)},${fmtCoord(by2 - r)}`,
            r ? `Q${fmtCoord(bx2)},${fmtCoord(by2)} ${fmtCoord(bx2 - r)},${fmtCoord(by2)}` : '',
            `L${fmtCoord(bx + r)},${fmtCoord(by2)}`,
            r ? `Q${fmtCoord(bx)},${fmtCoord(by2)} ${fmtCoord(bx)},${fmtCoord(by2 - r)}` : '',
            `L${fmtCoord(bx)},${fmtCoord(by + r)}`,
            r ? `Q${fmtCoord(bx)},${fmtCoord(by)} ${fmtCoord(bx + r)},${fmtCoord(by)}` : '',
            'Z'
        ].filter(Boolean).join(' ');
    }

    if (side === 'right') {
        const baseMid = clamp(tipY, by + r + 1800, by2 - r - 1800);
        const h1 = clamp(baseMid - 1400, by + r, by2 - r - 900);
        const h2 = clamp(baseMid + 1400, h1 + 900, by2 - r);
        return [
            `M${fmtCoord(bx + r)},${fmtCoord(by)}`,
            `L${fmtCoord(bx2 - r)},${fmtCoord(by)}`,
            r ? `Q${fmtCoord(bx2)},${fmtCoord(by)} ${fmtCoord(bx2)},${fmtCoord(by + r)}` : '',
            `L${fmtCoord(bx2)},${fmtCoord(h1)}`,
            `L${fmtCoord(VIEWBOX_SIZE - margin)},${fmtCoord(tipY)}`,
            `L${fmtCoord(bx2)},${fmtCoord(h2)}`,
            `L${fmtCoord(bx2)},${fmtCoord(by2 - r)}`,
            r ? `Q${fmtCoord(bx2)},${fmtCoord(by2)} ${fmtCoord(bx2 - r)},${fmtCoord(by2)}` : '',
            `L${fmtCoord(bx + r)},${fmtCoord(by2)}`,
            r ? `Q${fmtCoord(bx)},${fmtCoord(by2)} ${fmtCoord(bx)},${fmtCoord(by2 - r)}` : '',
            `L${fmtCoord(bx)},${fmtCoord(by + r)}`,
            r ? `Q${fmtCoord(bx)},${fmtCoord(by)} ${fmtCoord(bx + r)},${fmtCoord(by)}` : '',
            'Z'
        ].filter(Boolean).join(' ');
    }

    // Left
    const baseMid = clamp(tipY, by + r + 1800, by2 - r - 1800);
    const h1 = clamp(baseMid + 1400, by + r + 900, by2 - r);
    const h2 = clamp(baseMid - 1400, by + r, h1 - 900);
    return [
        `M${fmtCoord(bx + r)},${fmtCoord(by)}`,
        `L${fmtCoord(bx2 - r)},${fmtCoord(by)}`,
        r ? `Q${fmtCoord(bx2)},${fmtCoord(by)} ${fmtCoord(bx2)},${fmtCoord(by + r)}` : '',
        `L${fmtCoord(bx2)},${fmtCoord(by2 - r)}`,
        r ? `Q${fmtCoord(bx2)},${fmtCoord(by2)} ${fmtCoord(bx2 - r)},${fmtCoord(by2)}` : '',
        `L${fmtCoord(bx + r)},${fmtCoord(by2)}`,
        r ? `Q${fmtCoord(bx)},${fmtCoord(by2)} ${fmtCoord(bx)},${fmtCoord(by2 - r)}` : '',
        `L${fmtCoord(bx)},${fmtCoord(h1)}`,
        `L${fmtCoord(margin)},${fmtCoord(tipY)}`,
        `L${fmtCoord(bx)},${fmtCoord(h2)}`,
        `L${fmtCoord(bx)},${fmtCoord(by + r)}`,
        r ? `Q${fmtCoord(bx)},${fmtCoord(by)} ${fmtCoord(bx + r)},${fmtCoord(by)}` : '',
        'Z'
    ].filter(Boolean).join(' ');
}

function buildWedgeEllipseCalloutPath(adj) {
    // Oval body cleanly occupying top 80% so bottom wedge tail stays inside [0..21600].
    const a1 = adj[0] !== undefined ? adj[0] : 5400;
    const a2 = adj[1] !== undefined ? adj[1] : 23500;
    const dx = a1 - 10800;
    const dy = a2 - 10800;

    let cx = 10800;
    let cy = 8800;
    let rx = 10200;
    let ry = 8200;
    let tipX = clamp(a1 < 10800 ? 4600 : 17000, 2600, 19000);
    let tipY = 21100;
    let startDeg = 128;
    let endDeg = 104;

    if (a2 >= 18000 || (Math.abs(dy) >= Math.abs(dx) && dy >= 0)) {
        // Bottom tail (default + PROBE.pub spid=1045)
        cx = 10800; cy = 8800; rx = 10200; ry = 8200;
        tipX = clamp(a1, 2800, 18800);
        tipY = 21100;
        const baseDeg = a1 < 10800 ? 122 : 58;
        startDeg = baseDeg + 14;
        endDeg = baseDeg - 14;
    } else if (a2 < 3600 || (Math.abs(dy) >= Math.abs(dx) && dy < 0)) {
        cx = 10800; cy = 12800; rx = 10200; ry = 8200;
        tipX = clamp(a1, 2800, 18800);
        tipY = 500;
        const baseDeg = a1 < 10800 ? 238 : 302;
        startDeg = baseDeg + 14;
        endDeg = baseDeg - 14;
    } else if (dx < 0) {
        cx = 12600; cy = 10800; rx = 8400; ry = 10000;
        tipX = 500;
        tipY = clamp(a2, 3200, 18400);
        startDeg = 194;
        endDeg = 166;
    } else {
        cx = 9000; cy = 10800; rx = 8400; ry = 10000;
        tipX = 21100;
        tipY = clamp(a2, 3200, 18400);
        startDeg = 14;
        endDeg = 346;
    }

    const r1 = (startDeg * Math.PI) / 180;
    const r2 = (endDeg * Math.PI) / 180;
    const x1 = cx + rx * Math.cos(r1);
    const y1 = cy + ry * Math.sin(r1);
    const x2 = cx + rx * Math.cos(r2);
    const y2 = cy + ry * Math.sin(r2);

    return [
        `M${fmtCoord(x1)},${fmtCoord(y1)}`,
        `A${fmtCoord(rx)},${fmtCoord(ry)} 0 1,1 ${fmtCoord(x2)},${fmtCoord(y2)}`,
        `L${fmtCoord(tipX)},${fmtCoord(tipY)}`,
        'Z'
    ].join(' ');
}

function buildCloudCalloutPath(adj) {
    // Scalloped cloud body occupying upper 80% + 3 thought puffs toward tail direction
    const a1 = adj[0] !== undefined ? adj[0] : 5000;
    const flipSide = a1 > 13500;
    const cloud = [
        'M3900,8300',
        'C1600,8200 700,6400 1800,4800',
        'C2400,3700 3900,3300 5000,3700',
        'C5800,1400 8400,400 10900,1300',
        'C12600,400 15600,900 16500,2900',
        'C18800,2600 20800,4400 20600,6700',
        'C21400,8400 20700,10800 18900,11700',
        'C19300,14100 17100,15900 14700,15300',
        'C13400,16800 10500,16900 9100,15500',
        'C7000,16600 4100,15600 3500,13300',
        'C1200,12900 600,10400 2100,9000',
        'C2600,8500 3200,8300 3900,8300 Z'
    ].join(' ');

    const puffs = flipSide
        ? [
            circleSubpath(14800, 17400, 1150),
            circleSubpath(16800, 19100, 780),
            circleSubpath(18400, 20500, 480)
        ]
        : [
            circleSubpath(6800, 17400, 1150),
            circleSubpath(4800, 19100, 780),
            circleSubpath(3200, 20500, 480)
        ];

    return [cloud, ...puffs].join(' ');
}

function buildQuadArrowCalloutPath(adj) {
    // Central square + 4 symmetric outward arrowheads (matches OfficeArt msospt=83)
    const boxInset = clamp(adj[0] !== undefined ? adj[0] : 5400, 3200, 7800);
    const arrowHead = clamp(adj[3] !== undefined ? VIEWBOX_SIZE - adj[3] : 3400, 2000, 5200);
    const halfShaft = clamp(adj[2] !== undefined ? 10800 - adj[2] : 1650, 900, 2800);
    const halfHead = clamp(adj[1] !== undefined ? 10800 - adj[1] : 3400, halfShaft + 700, 4800);

    const b1 = boxInset;
    const b2 = VIEWBOX_SIZE - boxInset;
    const tipMin = 400;
    const tipMax = VIEWBOX_SIZE - 400;
    const mid = 10800;

    const topNeck = tipMin + arrowHead;
    const botNeck = tipMax - arrowHead;
    const leftNeck = tipMin + arrowHead;
    const rightNeck = tipMax - arrowHead;

    return polyPath([
        // Top arrow
        [mid - halfShaft, b1],
        [mid - halfShaft, topNeck],
        [mid - halfHead, topNeck],
        [mid, tipMin],
        [mid + halfHead, topNeck],
        [mid + halfShaft, topNeck],
        [mid + halfShaft, b1],
        // Top-right corner
        [b2, b1],
        // Right arrow
        [b2, mid - halfShaft],
        [rightNeck, mid - halfShaft],
        [rightNeck, mid - halfHead],
        [tipMax, mid],
        [rightNeck, mid + halfHead],
        [rightNeck, mid + halfShaft],
        [b2, mid + halfShaft],
        // Bottom-right corner
        [b2, b2],
        // Bottom arrow
        [mid + halfShaft, b2],
        [mid + halfShaft, botNeck],
        [mid + halfHead, botNeck],
        [mid, tipMax],
        [mid - halfHead, botNeck],
        [mid - halfShaft, botNeck],
        [mid - halfShaft, b2],
        // Bottom-left corner
        [b1, b2],
        // Left arrow
        [b1, mid + halfShaft],
        [leftNeck, mid + halfShaft],
        [leftNeck, mid + halfHead],
        [tipMin, mid],
        [leftNeck, mid - halfHead],
        [leftNeck, mid - halfShaft],
        [b1, mid - halfShaft],
        // Top-left corner
        [b1, b1]
    ], true);
}

function buildCurvedUpRibbonPath() {
    // OfficeArt msospt=108 (EllipseRibbon2 / CurvedUpRibbon): arched center banner + folded ends
    return [
        // Left tail wing
        'M600,19400',
        'Q2600,17200 4800,16000',
        'L4800,10400',
        'Q2400,11500 600,13600',
        'L2600,16500 Z',
        // Right tail wing
        'M21000,19400',
        'Q19000,17200 16800,16000',
        'L16800,10400',
        'Q19200,11500 21000,13600',
        'L19000,16500 Z',
        // Main upward arched ribbon body overlapping ends
        'M3200,13200',
        'Q10800,5200 18400,13200',
        'L18400,6600',
        'Q10800,-1200 3200,6600 Z'
    ].join(' ');
}

function buildCurvedDownRibbonPath() {
    // OfficeArt msospt=107 (EllipseRibbon / CurvedDownRibbon)
    return [
        // Left tail wing
        'M600,2200',
        'Q2600,4400 4800,5600',
        'L4800,11200',
        'Q2400,10100 600,8000',
        'L2600,5100 Z',
        // Right tail wing
        'M21000,2200',
        'Q19000,4400 16800,5600',
        'L16800,11200',
        'Q19200,10100 21000,8000',
        'L19000,5100 Z',
        // Main downward arched ribbon body
        'M3200,8400',
        'Q10800,16400 18400,8400',
        'L18400,15000',
        'Q10800,22800 3200,15000 Z'
    ].join(' ');
}

function buildBorderCalloutPath(adj, hasAccent) {
    const bx = 1800;
    const by = 1800;
    const bw = 18000;
    const bh = 13200;
    const tipX = clamp(adj[1] !== undefined ? adj[1] : 500, 400, 21200);
    const tipY = clamp(adj[0] !== undefined ? adj[0] : 20800, 15200, 21200);
    const box = polyPath([[bx, by], [bx + bw, by], [bx + bw, by + bh], [bx, by + bh]], true);
    const leader = `M${fmtCoord(bx)},${fmtCoord(by + bh * 0.55)} L${fmtCoord(bx - 1200)},${fmtCoord(by + bh * 0.72)} L${fmtCoord(tipX)},${fmtCoord(tipY)}`;
    const accent = hasAccent ? ` M${fmtCoord(bx)},${fmtCoord(by)} L${fmtCoord(bx)},${fmtCoord(by + bh)}` : '';
    return `${box} ${leader}${accent}`;
}

const SHAPE_GENERATORS = {
    1: {
        name: 'Rectangle',
        build: () => polyPath([[0, 0], [21600, 0], [21600, 21600], [0, 21600]], true)
    },
    2: {
        name: 'RoundRectangle',
        build: (adj) => {
            const r = clamp(adj[0] !== undefined ? adj[0] : 3600, 0, 10800);
            return roundedRectSubpath(0, 0, 21600, 21600, r);
        }
    },
    3: {
        name: 'Ellipse',
        build: () => circleSubpath(10800, 10800, 10800)
    },
    4: {
        name: 'Diamond',
        build: () => polyPath([[10800, 0], [21600, 10800], [10800, 21600], [0, 10800]], true)
    },
    5: {
        name: 'IsoscelesTriangle',
        build: (adj) => {
            const apex = clamp(adj[0] !== undefined ? adj[0] : 10800, 0, 21600);
            return polyPath([[apex, 0], [21600, 21600], [0, 21600]], true);
        }
    },
    6: {
        name: 'RightTriangle',
        build: () => polyPath([[0, 0], [21600, 21600], [0, 21600]], true)
    },
    7: {
        name: 'Parallelogram',
        build: (adj) => {
            const off = clamp(adj[0] !== undefined ? adj[0] : 5400, 0, 21600);
            return polyPath([[off, 0], [21600, 0], [21600 - off, 21600], [0, 21600]], true);
        }
    },
    8: {
        name: 'Trapezoid',
        build: (adj) => {
            const off = clamp(adj[0] !== undefined ? adj[0] : 5400, 0, 10800);
            return polyPath([[off, 0], [21600 - off, 0], [21600, 21600], [0, 21600]], true);
        }
    },
    9: {
        name: 'Hexagon',
        build: (adj) => {
            const off = clamp(adj[0] !== undefined ? adj[0] : 5400, 0, 10800);
            return polyPath([[off, 0], [21600 - off, 0], [21600, 10800], [21600 - off, 21600], [off, 21600], [0, 10800]], true);
        }
    },
    10: {
        name: 'Octagon',
        build: (adj) => {
            const off = clamp(adj[0] !== undefined ? adj[0] : 6326, 0, 10800);
            return polyPath([
                [off, 0], [21600 - off, 0], [21600, off], [21600, 21600 - off],
                [21600 - off, 21600], [off, 21600], [0, 21600 - off], [0, off]
            ], true);
        }
    },
    11: {
        name: 'Plus',
        build: (adj) => {
            const c = clamp(adj[0] !== undefined ? adj[0] : 5400, 0, 10800);
            return polyPath([
                [c, 0], [21600 - c, 0], [21600 - c, c], [21600, c],
                [21600, 21600 - c], [21600 - c, 21600 - c], [21600 - c, 21600], [c, 21600],
                [c, 21600 - c], [0, 21600 - c], [0, c], [c, c]
            ], true);
        }
    },
    12: {
        name: 'Star5',
        build: () => regularStarPath(5, 10800, 11400, 10800, 4120, -90)
    },
    13: {
        name: 'RightArrow',
        build: (adj) => {
            const headX = clamp(adj[0] !== undefined ? adj[0] : 16200, 1000, 21000);
            const shaftY1 = clamp(adj[1] !== undefined ? adj[1] : 5400, 500, 10400);
            const shaftY2 = 21600 - shaftY1;
            return polyPath([
                [0, shaftY1], [headX, shaftY1], [headX, 0],
                [21600, 10800], [headX, 21600], [headX, shaftY2], [0, shaftY2]
            ], true);
        }
    },
    15: {
        name: 'HomePlate',
        build: (adj) => {
            const tipX = clamp(adj[0] !== undefined ? adj[0] : 16200, 0, 21600);
            return polyPath([[0, 0], [tipX, 0], [21600, 10800], [tipX, 21600], [0, 21600]], true);
        }
    },
    16: {
        name: 'Cube',
        build: () => [
            polyPath([[0, 5400], [16200, 5400], [16200, 21600], [0, 21600]], true),
            polyPath([[0, 5400], [5400, 0], [21600, 0], [16200, 5400]], true),
            polyPath([[16200, 5400], [21600, 0], [21600, 16200], [16200, 21600]], true)
        ].join(' ')
    },
    19: {
        name: 'Arc',
        build: (adj, isFilled = true) => {
            const d0 = (adj[0] !== undefined ? adj[0] : 0) / 65536;
            const d1 = (adj[1] !== undefined ? adj[1] : 90 * 65536) / 65536;
            const r = 10800;
            const cx = 10800;
            const cy = 10800;
            let sweep = ((d1 - d0) % 360 + 360) % 360;
            if (sweep === 0 && d1 !== d0) {
                return circleSubpath(cx, cy, r);
            }
            if (sweep === 0) sweep = 90;
            const a0 = ((d0 - 90) * Math.PI) / 180;
            const a1 = (((d0 + sweep) - 90) * Math.PI) / 180;
            const x1 = cx + r * Math.cos(a0);
            const y1 = cy + r * Math.sin(a0);
            const x2 = cx + r * Math.cos(a1);
            const y2 = cy + r * Math.sin(a1);
            const large = sweep > 180 ? 1 : 0;
            if (isFilled) {
                return `M${fmtCoord(cx)},${fmtCoord(cy)} L${fmtCoord(x1)},${fmtCoord(y1)} A${fmtCoord(r)},${fmtCoord(r)} 0 ${large},1 ${fmtCoord(x2)},${fmtCoord(y2)} Z`;
            }
            return `M${fmtCoord(x1)},${fmtCoord(y1)} A${fmtCoord(r)},${fmtCoord(r)} 0 ${large},1 ${fmtCoord(x2)},${fmtCoord(y2)}`;
        }
    },
    21: {
        name: 'Plaque',
        build: (adj) => {
            const r = clamp(adj[0] !== undefined ? adj[0] : 3600, 800, 9600);
            return [
                `M${fmtCoord(r)},0 L${fmtCoord(21600 - r)},0`,
                `A${fmtCoord(r)},${fmtCoord(r)} 0 0,1 21600,${fmtCoord(r)}`,
                `L21600,${fmtCoord(21600 - r)}`,
                `A${fmtCoord(r)},${fmtCoord(r)} 0 0,1 ${fmtCoord(21600 - r)},21600`,
                `L${fmtCoord(r)},21600`,
                `A${fmtCoord(r)},${fmtCoord(r)} 0 0,1 0,${fmtCoord(21600 - r)}`,
                `L0,${fmtCoord(r)}`,
                `A${fmtCoord(r)},${fmtCoord(r)} 0 0,1 ${fmtCoord(r)},0 Z`
            ].join(' ');
        }
    },
    22: {
        name: 'Can',
        build: () => [
            'M0,3200 A10800,3200 0 1,1 21600,3200 A10800,3200 0 1,1 0,3200',
            'L0,18400 A10800,3200 0 0,0 21600,18400 L21600,3200'
        ].join(' ')
    },
    23: {
        name: 'Donut',
        build: (adj) => {
            const t = clamp(adj[0] !== undefined ? adj[0] : 5400, 1200, 9600);
            const ri = 10800 - t;
            return `${circleSubpath(10800, 10800, 10800)} ${circleSubpath(10800, 10800, ri)}`;
        }
    },
    41: { name: 'BorderCallout1', build: (adj) => buildBorderCalloutPath(adj, false) },
    42: { name: 'BorderCallout2', build: (adj) => buildBorderCalloutPath(adj, false) },
    43: { name: 'BorderCallout3', build: (adj) => buildBorderCalloutPath(adj, false) },
    44: { name: 'AccentCallout1', build: (adj) => buildBorderCalloutPath(adj, true) },
    45: { name: 'AccentCallout2', build: (adj) => buildBorderCalloutPath(adj, true) },
    46: { name: 'AccentCallout3', build: (adj) => buildBorderCalloutPath(adj, true) },
    47: { name: 'Callout1', build: (adj) => buildBorderCalloutPath(adj, false) },
    48: { name: 'Callout2', build: (adj) => buildBorderCalloutPath(adj, false) },
    49: { name: 'Callout3', build: (adj) => buildBorderCalloutPath(adj, false) },
    50: { name: 'AccentBorderCallout1', build: (adj) => buildBorderCalloutPath(adj, true) },
    51: { name: 'AccentBorderCallout2', build: (adj) => buildBorderCalloutPath(adj, true) },
    52: { name: 'AccentBorderCallout3', build: (adj) => buildBorderCalloutPath(adj, true) },
    53: {
        name: 'Ribbon',
        build: () => [
            polyPath([[0, 0], [5400, 0], [5400, 15200], [0, 15200], [2700, 7600]], true),
            polyPath([[16200, 0], [21600, 0], [18900, 7600], [21600, 15200], [16200, 15200]], true),
            polyPath([[3200, 3600], [18400, 3600], [18400, 21600], [3200, 21600]], true)
        ].join(' ')
    },
    54: {
        name: 'Ribbon2',
        build: () => [
            polyPath([[0, 6400], [5400, 6400], [5400, 21600], [0, 21600], [2700, 14000]], true),
            polyPath([[16200, 6400], [21600, 6400], [18900, 14000], [21600, 21600], [16200, 21600]], true),
            polyPath([[3200, 0], [18400, 0], [18400, 18000], [3200, 18000]], true)
        ].join(' ')
    },
    55: {
        name: 'Chevron',
        build: (adj) => {
            const off = clamp(adj[0] !== undefined ? adj[0] : 5400, 1200, 10800);
            return polyPath([[0, 0], [21600 - off, 0], [21600, 10800], [21600 - off, 21600], [0, 21600], [off, 10800]], true);
        }
    },
    56: {
        name: 'HomePlate',
        build: (adj) => {
            const off = clamp(adj[0] !== undefined ? adj[0] : 16200, 5400, 20800);
            return polyPath([[0, 0], [off, 0], [21600, 10800], [off, 21600], [0, 21600]], true);
        }
    },
    57: {
        name: 'NoSmoking',
        build: () => `${circleSubpath(10800, 10800, 10400)} ${circleSubpath(10800, 10800, 7400)} M4600,5600 L17000,16000`
    },
    58: { name: 'Seal8', build: () => regularStarPath(8, 10800, 10800, 10800, 8100, -90) },
    59: { name: 'Seal16', build: () => regularStarPath(16, 10800, 10800, 10800, 8600, -90) },
    60: { name: 'Seal32', build: () => regularStarPath(32, 10800, 10800, 10800, 9100, -90) },
    61: {
        name: 'WedgeRectCallout',
        build: (adj) => buildWedgeCalloutPath(adj, false)
    },
    62: {
        name: 'WedgeRRectCallout',
        build: (adj) => buildWedgeCalloutPath(adj, true)
    },
    63: {
        name: 'WedgeEllipseCallout',
        build: (adj) => buildWedgeEllipseCalloutPath(adj)
    },
    64: {
        name: 'Wave',
        build: () => [
            'M0,3200',
            'C5400,-800 16200,7200 21600,3200',
            'L21600,18400',
            'C16200,22400 5400,14400 0,18400 Z'
        ].join(' ')
    },
    65: {
        name: 'FoldedCorner',
        build: (adj) => {
            const c = clamp(adj[0] !== undefined ? 21600 - adj[0] : 3400, 1200, 8000);
            const x = 21600 - c;
            const y = 21600 - c;
            return [
                polyPath([[0, 0], [21600, 0], [21600, y], [x, 21600], [0, 21600]], true),
                polyPath([[x, 21600], [x + 600, y + 600], [21600, y]], true)
            ].join(' ');
        }
    },
    66: {
        name: 'LeftArrow',
        build: (adj) => {
            const headX = clamp(adj[0] !== undefined ? adj[0] : 5400, 600, 20600);
            const sy1 = clamp(adj[1] !== undefined ? adj[1] : 5400, 500, 10400);
            const sy2 = 21600 - sy1;
            return polyPath([[0, 10800], [headX, 0], [headX, sy1], [21600, sy1], [21600, sy2], [headX, sy2], [headX, 21600]], true);
        }
    },
    67: {
        name: 'DownArrow',
        build: (adj) => {
            const headY = clamp(adj[0] !== undefined ? adj[0] : 16200, 1000, 21000);
            const sx1 = clamp(adj[1] !== undefined ? adj[1] : 5400, 500, 10400);
            const sx2 = 21600 - sx1;
            return polyPath([[sx1, 0], [sx2, 0], [sx2, headY], [21600, headY], [10800, 21600], [0, headY], [sx1, headY]], true);
        }
    },
    68: {
        name: 'UpArrow',
        build: (adj) => {
            const headY = clamp(adj[0] !== undefined ? adj[0] : 5400, 600, 20600);
            const sx1 = clamp(adj[1] !== undefined ? adj[1] : 5400, 500, 10400);
            const sx2 = 21600 - sx1;
            return polyPath([[10800, 0], [21600, headY], [sx2, headY], [sx2, 21600], [sx1, 21600], [sx1, headY], [0, headY]], true);
        }
    },
    69: {
        name: 'LeftRightArrow',
        build: (adj) => {
            const head = clamp(adj[0] !== undefined ? adj[0] : 4600, 1200, 9600);
            const sy1 = clamp(adj[1] !== undefined ? adj[1] : 5400, 500, 10400);
            const sy2 = 21600 - sy1;
            return polyPath([
                [0, 10800], [head, 0], [head, sy1], [21600 - head, sy1], [21600 - head, 0],
                [21600, 10800], [21600 - head, 21600], [21600 - head, sy2], [head, sy2], [head, 21600]
            ], true);
        }
    },
    70: {
        name: 'UpDownArrow',
        build: (adj) => {
            const head = clamp(adj[0] !== undefined ? adj[0] : 4600, 1200, 9600);
            const sx1 = clamp(adj[1] !== undefined ? adj[1] : 5400, 500, 10400);
            const sx2 = 21600 - sx1;
            return polyPath([
                [10800, 0], [21600, head], [sx2, head], [sx2, 21600 - head], [21600, 21600 - head],
                [10800, 21600], [0, 21600 - head], [sx1, 21600 - head], [sx1, head], [0, head]
            ], true);
        }
    },
    71: {
        name: 'IrregularSeal1',
        build: () => regularStarPath(12, 10800, 10800, 10800, 5800, -78)
    },
    72: {
        name: 'IrregularSeal2',
        build: () => regularStarPath(14, 10800, 10800, 10800, 5200, -90)
    },
    73: {
        name: 'LightningBolt',
        build: () => polyPath([
            [8600, 0], [13000, 0], [10400, 7600], [17800, 7600],
            [6200, 21600], [9200, 12200], [3400, 12200]
        ], true)
    },
    74: {
        name: 'Heart',
        build: () => [
            'M10800,20800',
            'C3600,15400 200,10400 200,6200',
            'C200,2600 3200,400 6600,400',
            'C8600,400 10000,1600 10800,3200',
            'C11600,1600 13000,400 15000,400',
            'C18400,400 21400,2600 21400,6200',
            'C21400,10400 18000,15400 10800,20800 Z'
        ].join(' ')
    },
    76: {
        name: 'QuadArrow',
        build: () => {
            const m = 10800;
            const s = 1800;
            const h = 3800;
            const n = 4200;
            return polyPath([
                [m, 0], [m + h, n], [m + s, n], [m + s, m - s],
                [21600 - n, m - s], [21600 - n, m - h], [21600, m], [21600 - n, m + h], [21600 - n, m + s],
                [m + s, m + s], [m + s, 21600 - n], [m + h, 21600 - n], [m, 21600], [m - h, 21600 - n], [m - s, 21600 - n],
                [m - s, m + s], [n, m + s], [n, m + h], [0, m], [n, m - h], [n, m - s], [m - s, m - s], [m - s, n], [m - h, n]
            ], true);
        }
    },
    77: {
        name: 'LeftArrowCallout',
        build: () => polyPath([[5400, 0], [21600, 0], [21600, 21600], [5400, 21600], [5400, 13400], [2600, 13400], [2600, 16200], [0, 10800], [2600, 5400], [2600, 8200], [5400, 8200]], true)
    },
    78: {
        name: 'RightArrowCallout',
        build: () => polyPath([[0, 0], [16200, 0], [16200, 8200], [19000, 8200], [19000, 5400], [21600, 10800], [19000, 16200], [19000, 13400], [16200, 13400], [16200, 21600], [0, 21600]], true)
    },
    79: {
        name: 'UpArrowCallout',
        build: () => polyPath([[0, 5400], [8200, 5400], [8200, 2600], [5400, 2600], [10800, 0], [16200, 2600], [13400, 2600], [13400, 5400], [21600, 5400], [21600, 21600], [0, 21600]], true)
    },
    80: {
        name: 'DownArrowCallout',
        build: () => polyPath([[0, 0], [21600, 0], [21600, 16200], [13400, 16200], [13400, 19000], [16200, 19000], [10800, 21600], [5400, 19000], [8200, 19000], [8200, 16200], [0, 16200]], true)
    },
    81: {
        name: 'LeftRightArrowCallout',
        build: () => polyPath([
            [5400, 0], [16200, 0], [16200, 8200], [19000, 8200], [19000, 5400], [21600, 10800],
            [19000, 16200], [19000, 13400], [16200, 13400], [16200, 21600], [5400, 21600],
            [5400, 13400], [2600, 13400], [2600, 16200], [0, 10800], [2600, 5400], [2600, 8200], [5400, 8200]
        ], true)
    },
    82: {
        name: 'UpDownArrowCallout',
        build: () => polyPath([
            [0, 5400], [8200, 5400], [8200, 2600], [5400, 2600], [10800, 0], [16200, 2600], [13400, 2600], [13400, 5400],
            [21600, 5400], [21600, 16200], [13400, 16200], [13400, 19000], [16200, 19000], [10800, 21600],
            [5400, 19000], [8200, 19000], [8200, 16200], [0, 16200]
        ], true)
    },
    83: {
        name: 'QuadArrowCallout',
        build: (adj) => buildQuadArrowCalloutPath(adj)
    },
    84: {
        name: 'Bevel',
        build: () => [
            polyPath([[0, 0], [21600, 0], [21600, 21600], [0, 21600]], true),
            polyPath([[3200, 3200], [18400, 3200], [18400, 18400], [3200, 18400]], true),
            'M0,0 L3200,3200 M21600,0 L18400,3200 M21600,21600 L18400,18400 M0,21600 L3200,18400'
        ].join(' ')
    },
    85: {
        name: 'LeftBracket',
        build: () => 'M18000,400 L7200,400 Q1200,400 1200,4400 L1200,17200 Q1200,21200 7200,21200 L18000,21200'
    },
    86: {
        name: 'RightBracket',
        build: () => 'M3600,400 L14400,400 Q20400,400 20400,4400 L20400,17200 Q20400,21200 14400,21200 L3600,21200'
    },
    87: {
        name: 'LeftBrace',
        build: () => 'M17600,400 Q10800,400 10800,4800 L10800,8200 Q10800,10800 4000,10800 Q10800,10800 10800,13400 L10800,16800 Q10800,21200 17600,21200'
    },
    88: {
        name: 'RightBrace',
        build: () => 'M4000,400 Q10800,400 10800,4800 L10800,8200 Q10800,10800 17600,10800 Q10800,10800 10800,13400 L10800,16800 Q10800,21200 4000,21200'
    },
    89: {
        name: 'LeftUpArrow',
        build: () => polyPath([
            [14000, 0], [20600, 4800], [16400, 4800], [16400, 16400],
            [4800, 16400], [4800, 20600], [0, 14000], [4800, 7400],
            [4800, 11600], [11600, 11600], [11600, 4800], [7400, 4800]
        ], true)
    },
    90: {
        name: 'BentUpArrow',
        build: () => polyPath([
            [15200, 0], [21600, 5600], [17600, 5600], [17600, 21600],
            [0, 21600], [0, 15200], [12800, 15200], [12800, 5600], [8800, 5600]
        ], true)
    },
    91: {
        name: 'BentArrow',
        build: () => polyPath([
            [15600, 0], [21600, 5400], [15600, 10800], [15600, 7600],
            [8200, 7600], [5400, 10400], [5400, 21600], [0, 21600],
            [0, 9600], [6000, 3200], [15600, 3200]
        ], true)
    },
    92: { name: 'Seal24', build: () => regularStarPath(24, 10800, 10800, 10800, 8900, -90) },
    93: {
        name: 'StripedRightArrow',
        build: () => [
            polyPath([[0, 5400], [1600, 5400], [1600, 16200], [0, 16200]], true),
            polyPath([[2800, 5400], [5200, 5400], [5200, 16200], [2800, 16200]], true),
            polyPath([[6400, 5400], [15400, 5400], [15400, 0], [21600, 10800], [15400, 21600], [15400, 16200], [6400, 16200]], true)
        ].join(' ')
    },
    94: {
        name: 'NotchedRightArrow',
        build: () => polyPath([
            [0, 5400], [15800, 5400], [15800, 0], [21600, 10800],
            [15800, 21600], [15800, 16200], [0, 16200], [4200, 10800]
        ], true)
    },
    95: {
        name: 'BlockArc',
        build: (adj) => {
            const cx = 10800;
            const cy = 10800;
            const rOut = 10800;
            const startDeg = (adj[0] !== undefined ? adj[0] : 180 * 65536) / 65536;
            const endDeg = (adj[1] !== undefined ? adj[1] : 0) / 65536;
            const rInner = clamp(adj[2] !== undefined ? adj[2] : 5400, 0, 10600);
            const sweep = ((endDeg - startDeg) % 360 + 360) % 360;
            if (sweep === 0 || Math.abs(endDeg - startDeg) >= 360) {
                return rInner > 0
                    ? `${circleSubpath(cx, cy, rOut)} ${circleSubpath(cx, cy, rInner)}`
                    : circleSubpath(cx, cy, rOut);
            }
            const a0 = (startDeg * Math.PI) / 180;
            const a1 = ((startDeg + sweep) * Math.PI) / 180;
            const ox1 = cx + rOut * Math.cos(a0);
            const oy1 = cy + rOut * Math.sin(a0);
            const ox2 = cx + rOut * Math.cos(a1);
            const oy2 = cy + rOut * Math.sin(a1);
            const large = sweep > 180 ? 1 : 0;
            if (rInner <= 0) {
                return `M${fmtCoord(ox1)},${fmtCoord(oy1)} A${rOut},${rOut} 0 ${large},1 ${fmtCoord(ox2)},${fmtCoord(oy2)} L${cx},${cy} Z`;
            }
            const ix2 = cx + rInner * Math.cos(a1);
            const iy2 = cy + rInner * Math.sin(a1);
            const ix1 = cx + rInner * Math.cos(a0);
            const iy1 = cy + rInner * Math.sin(a0);
            return [
                `M${fmtCoord(ox1)},${fmtCoord(oy1)}`,
                `A${rOut},${rOut} 0 ${large},1 ${fmtCoord(ox2)},${fmtCoord(oy2)}`,
                `L${fmtCoord(ix2)},${fmtCoord(iy2)}`,
                `A${fmtCoord(rInner)},${fmtCoord(rInner)} 0 ${large},0 ${fmtCoord(ix1)},${fmtCoord(iy1)} Z`
            ].join(' ');
        }
    },
    97: {
        name: 'VerticalScroll',
        build: () => [
            'M3600,2800 L19600,2800 Q21400,2800 21400,4800 L21400,7200 L18400,7200 L18400,18800',
            'Q18400,21400 15600,21400 L2400,21400 Q400,21400 400,19000 L400,16400 L3600,16400 Z'
        ].join(' ')
    },
    98: {
        name: 'HorizontalScroll',
        build: () => [
            'M2800,18000 L2800,2000 Q2800,400 5000,400 L19000,400 Q21200,400 21200,2800 L21200,5600',
            'L18400,5600 L18400,18800 Q18400,21200 16000,21200 L1400,21200 Q400,21200 400,19200 L400,16000 L2800,16000 Z'
        ].join(' ')
    },
    99: {
        name: 'CircularArrow',
        build: () => [
            'M18400,10800 A7600,7600 0 1,1 7200,4100',
            'L7200,1400 L2000,6600 L8200,10800 L8200,7800',
            'A4400,4400 0 1,0 15200,10800 Z'
        ].join(' ')
    },
    101: {
        name: 'UturnArrow',
        build: () => [
            'M600,21200 L600,8200 C600,2600 4600,400 9400,400',
            'C14400,400 18000,2800 18000,8200 L18000,14200 L21200,14200 L15800,21200',
            'L10400,14200 L13600,14200 L13600,8400 C13600,5600 11600,4600 9400,4600',
            'C7000,4600 5200,5600 5200,8400 L5200,21200 Z'
        ].join(' ')
    },
    102: {
        name: 'CurvedRightArrow',
        build: () => 'M1200,1400 Q16800,1400 19800,6800 L21400,6800 L18200,13400 L13600,8200 L15400,8200 Q13000,5200 1200,5200 Z'
    },
    103: {
        name: 'CurvedLeftArrow',
        build: () => 'M20400,1400 Q4800,1400 1800,6800 L200,6800 L3400,13400 L8000,8200 L6200,8200 Q8600,5200 20400,5200 Z'
    },
    104: {
        name: 'CurvedUpArrow',
        build: () => 'M1400,20400 Q1400,4800 6800,1800 L6800,200 L13400,3400 L8200,8000 L8200,6200 Q5200,8600 5200,20400 Z'
    },
    105: {
        name: 'CurvedDownArrow',
        build: () => 'M1400,1200 Q1400,16800 6800,19800 L6800,21400 L13400,18200 L8200,13600 L8200,15400 Q5200,13000 5200,1200 Z'
    },
    106: {
        name: 'CloudCallout',
        build: (adj) => buildCloudCalloutPath(adj)
    },
    107: {
        name: 'EllipseRibbon',
        build: () => buildCurvedDownRibbonPath()
    },
    108: {
        name: 'EllipseRibbon2',
        build: () => buildCurvedUpRibbonPath()
    },
    109: {
        name: 'FlowChartProcess',
        build: () => polyPath([[0, 0], [21600, 0], [21600, 21600], [0, 21600]], true)
    },
    110: {
        name: 'FlowChartDecision',
        build: () => polyPath([[10800, 0], [21600, 10800], [10800, 21600], [0, 10800]], true)
    },
    111: {
        name: 'FlowChartInputOutput',
        build: () => polyPath([[4200, 0], [21600, 0], [17400, 21600], [0, 21600]], true)
    },
    112: {
        name: 'FlowChartPredefinedProcess',
        build: () => `${polyPath([[0, 0], [21600, 0], [21600, 21600], [0, 21600]], true)} M2800,0 L2800,21600 M18800,0 L18800,21600`
    },
    113: {
        name: 'FlowChartInternalStorage',
        build: () => `${polyPath([[0, 0], [21600, 0], [21600, 21600], [0, 21600]], true)} M3200,0 L3200,21600 M0,3200 L21600,3200`
    },
    114: {
        name: 'FlowChartDocument',
        build: () => 'M0,0 L21600,0 L21600,18000 Q16200,14800 10800,18000 Q5400,21200 0,18000 Z'
    },
    116: {
        name: 'FlowChartTerminator',
        build: () => roundedRectSubpath(0, 0, 21600, 21600, 10800)
    },
    117: {
        name: 'FlowChartPreparation',
        build: () => polyPath([[4400, 0], [17200, 0], [21600, 10800], [17200, 21600], [4400, 21600], [0, 10800]], true)
    },
    120: {
        name: 'FlowChartConnector',
        build: (adj, isFilled) => SHAPE_GENERATORS[3].build(adj, isFilled)
    },
    123: {
        name: 'FlowChartManualInput',
        build: () => polyPath([[0, 4800], [21600, 0], [21600, 21600], [0, 21600]], true)
    },
    124: {
        name: 'FlowChartManualOperation',
        build: () => polyPath([[0, 0], [21600, 0], [17600, 21600], [4000, 21600]], true)
    },
    135: {
        name: 'FlowChartAlternateProcess',
        build: () => roundedRectSubpath(0, 0, 21600, 21600, 3600)
    },
    176: {
        name: 'FlowChartAlternateProcess',
        build: (adj, isFilled) => SHAPE_GENERATORS[2].build(adj, isFilled)
    },
    182: {
        name: 'LeftRightUpArrow',
        build: (adj) => {
            const rawAdj2 = clamp(adj[1] !== undefined ? adj[1] : 6171, 400, 10200);
            const rawAdj1 = clamp(adj[0] !== undefined ? adj[0] : 9257, rawAdj2, 10600);
            const shaftHalfW = clamp(10800 - rawAdj1, 200, 10400);
            const headDepth = clamp(adj[2] !== undefined ? adj[2] : 6171, 800, 10800 - shaftHalfW);
            const headHalfW = clamp(10800 - rawAdj2, shaftHalfW, Math.min(10400, Math.floor((21600 - headDepth) / 2)));
            const cy = 21600 - headHalfW;
            const syTop = cy - shaftHalfW;
            const syBot = cy + shaftHalfW;
            const sxLeft = 10800 - shaftHalfW;
            const sxRight = 10800 + shaftHalfW;
            return polyPath([
                [10800, 0], [10800 + headHalfW, headDepth], [sxRight, headDepth], [sxRight, syTop],
                [21600 - headDepth, syTop], [21600 - headDepth, cy - headHalfW], [21600, cy], [21600 - headDepth, 21600],
                [21600 - headDepth, syBot], [headDepth, syBot], [headDepth, 21600], [0, cy],
                [headDepth, cy - headHalfW], [headDepth, syTop], [sxLeft, syTop], [sxLeft, headDepth], [10800 - headHalfW, headDepth]
            ], true);
        }
    },
    183: {
        name: 'Sun',
        build: () => [
            regularStarPath(8, 10800, 10800, 10800, 6800, -90),
            circleSubpath(10800, 10800, 5200)
        ].join(' ')
    },
    184: {
        name: 'Moon',
        build: () => 'M15800,800 C7200,800 1800,5200 1800,10800 C1800,16400 7200,20800 15800,20800 C10800,18400 8400,15000 8400,10800 C8400,6600 10800,3200 15800,800 Z'
    },
    187: {
        name: 'Seal4',
        build: () => regularStarPath(4, 10800, 10800, 10800, 3200, -90)
    },
    188: {
        name: 'DoubleWave',
        build: () => [
            'M0,3200 C2700,-600 8100,7000 10800,3200 C13500,-600 18900,7000 21600,3200',
            'L21600,18400 C18900,22200 13500,14600 10800,18400 C8100,22200 2700,14600 0,18400 Z'
        ].join(' ')
    }
};

/**
 * Applies horizontal/vertical flipping within [0..21600] coordinates on standard SVG path data.
 */
function transformSvgPath(d, flipH, flipV) {
    if ((!flipH && !flipV) || !d) return d;
    const tokens = d.match(/[MLCQAZmlcqaz]|-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g);
    if (!tokens) return d;

    const out = [];
    let i = 0;
    let cmd = '';
    const mapX = (x) => (flipH ? VIEWBOX_SIZE - x : x);
    const mapY = (y) => (flipV ? VIEWBOX_SIZE - y : y);

    while (i < tokens.length) {
        const tok = tokens[i];
        if (/^[MLCQAZmlcqaz]$/.test(tok)) {
            cmd = tok;
            out.push(cmd);
            i++;
            if (cmd === 'Z' || cmd === 'z') continue;
            continue;
        }
        const upper = cmd.toUpperCase();
        if (upper === 'M' || upper === 'L') {
            const x = parseFloat(tokens[i++]);
            const y = parseFloat(tokens[i++]);
            if (Number.isFinite(x) && Number.isFinite(y)) {
                out.push(`${fmtCoord(mapX(x))},${fmtCoord(mapY(y))}`);
            }
        } else if (upper === 'Q') {
            const x1 = parseFloat(tokens[i++]);
            const y1 = parseFloat(tokens[i++]);
            const x2 = parseFloat(tokens[i++]);
            const y2 = parseFloat(tokens[i++]);
            if ([x1, y1, x2, y2].every(Number.isFinite)) {
                out.push(`${fmtCoord(mapX(x1))},${fmtCoord(mapY(y1))} ${fmtCoord(mapX(x2))},${fmtCoord(mapY(y2))}`);
            }
        } else if (upper === 'C') {
            const x1 = parseFloat(tokens[i++]);
            const y1 = parseFloat(tokens[i++]);
            const x2 = parseFloat(tokens[i++]);
            const y2 = parseFloat(tokens[i++]);
            const x3 = parseFloat(tokens[i++]);
            const y3 = parseFloat(tokens[i++]);
            if ([x1, y1, x2, y2, x3, y3].every(Number.isFinite)) {
                out.push(`${fmtCoord(mapX(x1))},${fmtCoord(mapY(y1))} ${fmtCoord(mapX(x2))},${fmtCoord(mapY(y2))} ${fmtCoord(mapX(x3))},${fmtCoord(mapY(y3))}`);
            }
        } else if (upper === 'A') {
            const rx = parseFloat(tokens[i++]);
            const ry = parseFloat(tokens[i++]);
            const rot = parseFloat(tokens[i++]);
            const large = parseFloat(tokens[i++]);
            const sweep = parseFloat(tokens[i++]);
            const x = parseFloat(tokens[i++]);
            const y = parseFloat(tokens[i++]);
            if ([rx, ry, rot, large, sweep, x, y].every(Number.isFinite)) {
                const flippedSweep = (flipH !== flipV) ? (sweep ? 0 : 1) : sweep;
                out.push(`${fmtCoord(rx)},${fmtCoord(ry)} ${fmtCoord(rot)} ${large ? 1 : 0},${flippedSweep ? 1 : 0} ${fmtCoord(mapX(x))},${fmtCoord(mapY(y))}`);
            }
        } else {
            i++;
        }
    }
    return out.join(' ');
}

// =============================================================================
// MS-ODRAW Custom Parametric Geometry (pGuides / pVertices / pSegmentInfo)
// =============================================================================

function evaluateEscherGuides(guidesBuf, opts, geoRect) {
    if (!guidesBuf || guidesBuf.length < 6) return [];
    const nElems = Math.min(guidesBuf.readUInt16LE(0), 512);
    const cbElem = guidesBuf.readUInt16LE(4);
    if (nElems === 0 || cbElem !== 8) return [];

    const geoW = geoRect.right - geoRect.left;
    const geoH = geoRect.bottom - geoRect.top;
    const results = new Array(nElems).fill(0);

    const resolveParam = (raw, isRef) => {
        if (!isRef) return raw;
        const u = raw & 0xffff;
        if (u >= 0x0400 && u < 0x0400 + nElems) return results[u - 0x0400];
        if (u >= 0x0147 && u <= 0x0150) return opts[u] !== undefined ? (opts[u] | 0) : 0;
        if (u === 0x0140) return geoRect.left;
        if (u === 0x0141) return geoRect.top;
        if (u === 0x0142) return geoRect.right;
        if (u === 0x0143) return geoRect.bottom;
        if (u === 0x0100) return geoW;
        if (u === 0x0101) return geoH;
        if (u === 0x0102) return (geoRect.left + geoRect.right) / 2;
        if (u === 0x0103) return (geoRect.top + geoRect.bottom) / 2;
        if (u === 0x0104) return geoW / 2;
        if (u === 0x0105) return geoH / 2;
        return 0;
    };

    for (let i = 0; i < nElems && 6 + (i + 1) * 8 <= guidesBuf.length; i++) {
        const off = 6 + i * 8;
        const sgf = guidesBuf.readUInt16LE(off);
        const op = sgf & 0x1fff;
        const f1 = Boolean(sgf & 0x2000);
        const f2 = Boolean(sgf & 0x4000);
        const f3 = Boolean(sgf & 0x8000);
        const p1 = resolveParam(guidesBuf.readInt16LE(off + 2), f1);
        const p2 = resolveParam(guidesBuf.readInt16LE(off + 4), f2);
        const p3 = resolveParam(guidesBuf.readInt16LE(off + 6), f3);

        let val = 0;
        switch (op) {
            case 0: val = p1 + p2 - p3; break;
            case 1: val = p3 !== 0 ? (p1 * p2) / p3 : 0; break;
            case 2: val = (p1 + p2) / 2; break;
            case 3: val = Math.abs(p1); break;
            case 4: val = Math.min(p1, p2); break;
            case 5: val = Math.max(p1, p2); break;
            case 6: val = p1 > 0 ? p2 : p3; break;
            case 7: val = Math.hypot(p1, p2, p3); break;
            case 8: val = Math.atan2(p2, p1) * (180 / Math.PI) * 65536; break;
            case 9: val = p1 * Math.sin((p2 / 65536) * Math.PI / 180); break;
            case 10: val = p1 * Math.cos((p2 / 65536) * Math.PI / 180); break;
            case 11: val = p1 * Math.cos(Math.atan2(p3, p2)); break;
            case 12: val = p1 * Math.sin(Math.atan2(p3, p2)); break;
            case 13: val = Math.sqrt(Math.max(0, p1)); break;
            case 14: val = p1 + p2 * 65536 - p3 * 65536; break;
            case 15: val = p2 !== 0 ? p3 * Math.sqrt(Math.max(0, 1 - (p1 / p2) ** 2)) : 0; break;
            case 16: val = p1 * Math.tan((p2 / 65536) * Math.PI / 180); break;
            default: val = 0; break;
        }
        results[i] = Number.isFinite(val) ? val : 0;
    }
    return results;
}

function parseEscherVertices(vertBuf, guides) {
    if (!vertBuf || vertBuf.length < 6) return [];
    const nElems = Math.min(vertBuf.readUInt16LE(0), 4096);
    const cbElem = vertBuf.readUInt16LE(4);
    const verts = [];

    if (cbElem === 8) {
        const resolve32 = (raw) => {
            const u = raw >>> 0;
            if ((u & 0x80000000) !== 0) {
                const idx = u & 0x7fffffff;
                if (idx < guides.length) return guides[idx];
            }
            return raw;
        };
        for (let i = 0; i < nElems && 6 + (i + 1) * 8 <= vertBuf.length; i++) {
            const off = 6 + i * 8;
            verts.push([
                resolve32(vertBuf.readInt32LE(off)),
                resolve32(vertBuf.readInt32LE(off + 4))
            ]);
        }
    } else if (cbElem === 4) {
        const resolve16 = (raw) => {
            const u = raw & 0xffff;
            if ((u & 0x8000) !== 0) {
                const idx = u & 0x7fff;
                if (idx < guides.length) return guides[idx];
            }
            return raw;
        };
        for (let i = 0; i < nElems && 6 + (i + 1) * 4 <= vertBuf.length; i++) {
            const off = 6 + i * 4;
            verts.push([
                resolve16(vertBuf.readInt16LE(off)),
                resolve16(vertBuf.readInt16LE(off + 2))
            ]);
        }
    }
    return verts;
}

function appendEllipticalArcAsCubics(cmds, cx, cy, rx, ry, startAng, sweepDelta, connectMode, curPt) {
    if (!Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(rx) || !Number.isFinite(ry)) return curPt;
    if (!Number.isFinite(startAng) || !Number.isFinite(sweepDelta)) return curPt;

    const sx = cx + rx * Math.cos(startAng);
    const sy = cy + ry * Math.sin(startAng);
    if (connectMode === 'M') {
        cmds.push({ type: 'M', x: sx, y: sy });
    } else if (connectMode === 'L') {
        if (!curPt || Math.hypot(sx - curPt[0], sy - curPt[1]) > 1e-3) {
            cmds.push({ type: 'L', x: sx, y: sy });
        }
    }

    let nextCur = [sx, sy];
    if (rx <= 1e-6 || ry <= 1e-6 || Math.abs(sweepDelta) <= 1e-8) {
        const ex = cx + rx * Math.cos(startAng + sweepDelta);
        const ey = cy + ry * Math.sin(startAng + sweepDelta);
        if (Math.hypot(ex - sx, ey - sy) > 1e-3) {
            cmds.push({ type: 'L', x: ex, y: ey });
            nextCur = [ex, ey];
        }
        return nextCur;
    }

    const nSegs = Math.max(1, Math.min(32, Math.ceil(Math.abs(sweepDelta) / (Math.PI / 4))));
    const da = sweepDelta / nSegs;
    const alpha = (4 / 3) * Math.tan(da / 4);

    for (let s = 0; s < nSegs; s++) {
        const a1 = startAng + s * da;
        const a2 = a1 + da;
        const cos1 = Math.cos(a1);
        const sin1 = Math.sin(a1);
        const cos2 = Math.cos(a2);
        const sin2 = Math.sin(a2);

        const x0 = cx + rx * cos1;
        const y0 = cy + ry * sin1;
        const x3 = cx + rx * cos2;
        const y3 = cy + ry * sin2;
        const x1 = x0 - alpha * rx * sin1;
        const y1 = y0 + alpha * ry * cos1;
        const x2 = x3 + alpha * rx * sin2;
        const y2 = y3 - alpha * ry * cos2;

        cmds.push({ type: 'C', x1, y1, x2, y2, x3, y3 });
        nextCur = [x3, y3];
    }
    return nextCur;
}

function buildCustomEscherGeometry({ opts, complexOpts, anchorBoxPx, flipH, flipV, rotationDeg, localRotDeg }) {
    const vertBuf = complexOpts && complexOpts[0x0145];
    if (!vertBuf || vertBuf.length < 6) return null;
    if (!anchorBoxPx || !Number.isFinite(anchorBoxPx.w) || !Number.isFinite(anchorBoxPx.h)) return null;
    if (anchorBoxPx.w <= 0 || anchorBoxPx.h <= 0) return null;

    let geoLeft = opts[0x0140] !== undefined ? (opts[0x0140] | 0) : 0;
    let geoTop = opts[0x0141] !== undefined ? (opts[0x0141] | 0) : 0;
    let geoRight = opts[0x0142] !== undefined ? (opts[0x0142] | 0) : VIEWBOX_SIZE;
    let geoBottom = opts[0x0143] !== undefined ? (opts[0x0143] | 0) : VIEWBOX_SIZE;

    const rawGuides = evaluateEscherGuides(complexOpts[0x0156], opts, {
        left: geoLeft,
        top: geoTop,
        right: geoRight,
        bottom: geoBottom
    });
    const verts = parseEscherVertices(vertBuf, rawGuides);
    if (verts.length === 0) return null;

    if (geoRight <= geoLeft || geoBottom <= geoTop) {
        let minVx = Infinity;
        let minVy = Infinity;
        let maxVx = -Infinity;
        let maxVy = -Infinity;
        for (const v of verts) {
            minVx = Math.min(minVx, v[0]);
            minVy = Math.min(minVy, v[1]);
            maxVx = Math.max(maxVx, v[0]);
            maxVy = Math.max(maxVy, v[1]);
        }
        geoLeft = minVx;
        geoTop = minVy;
        geoRight = maxVx > minVx ? maxVx : minVx + 1;
        geoBottom = maxVy > minVy ? maxVy : minVy + 1;
    }

    const geoW = geoRight - geoLeft;
    const geoH = geoBottom - geoTop;
    if (!Number.isFinite(geoW) || !Number.isFinite(geoH) || geoW <= 0 || geoH <= 0) return null;

    const segBuf = complexOpts[0x0146];
    const geoCmds = [];
    let vi = 0;
    let cur = null;
    let subStart = null;
    let hasCurrent = false;

    if (!segBuf || segBuf.length < 6) {
        geoCmds.push({ type: 'M', x: verts[0][0], y: verts[0][1] });
        for (let k = 1; k < verts.length; k++) {
            geoCmds.push({ type: 'L', x: verts[k][0], y: verts[k][1] });
        }
        geoCmds.push({ type: 'Z' });
    } else {
        const nSegs = Math.min(segBuf.readUInt16LE(0), 4096);
        const cbSeg = segBuf.readUInt16LE(4);
        if (cbSeg !== 2) return null;

        for (let s = 0; s < nSegs && 6 + (s + 1) * 2 <= segBuf.length; s++) {
            const w = segBuf.readUInt16LE(6 + s * 2);
            const segType = (w >>> 13) & 0x07;

            if (segType === 0) {
                const cnt = w & 0x1fff;
                for (let k = 0; k < cnt && vi < verts.length; k++) {
                    const pt = verts[vi++];
                    if (!hasCurrent) {
                        geoCmds.push({ type: 'M', x: pt[0], y: pt[1] });
                        subStart = pt;
                        hasCurrent = true;
                    } else {
                        geoCmds.push({ type: 'L', x: pt[0], y: pt[1] });
                    }
                    cur = pt;
                }
            } else if (segType === 1) {
                const cnt = w & 0x1fff;
                for (let k = 0; k < cnt && vi + 2 < verts.length; k++) {
                    const c1 = verts[vi++];
                    const c2 = verts[vi++];
                    const p3 = verts[vi++];
                    if (!hasCurrent) {
                        geoCmds.push({ type: 'M', x: c1[0], y: c1[1] });
                        subStart = c1;
                        hasCurrent = true;
                    }
                    geoCmds.push({ type: 'C', x1: c1[0], y1: c1[1], x2: c2[0], y2: c2[1], x3: p3[0], y3: p3[1] });
                    cur = p3;
                }
            } else if (segType === 2) {
                if (vi < verts.length) {
                    const pt = verts[vi++];
                    geoCmds.push({ type: 'M', x: pt[0], y: pt[1] });
                    cur = pt;
                    subStart = pt;
                    hasCurrent = true;
                }
            } else if (segType === 3) {
                geoCmds.push({ type: 'Z' });
                if (subStart) cur = subStart;
            } else if (segType === 4) {
                hasCurrent = false;
            } else if (segType === 5) {
                const esc = (w >>> 8) & 0x1f;
                const vCnt = w & 0xff;
                const endVi = Math.min(verts.length, vi + vCnt);

                if (esc === 0x01 || esc === 0x02) {
                    const connectTo = esc === 0x01;
                    while (vi + 2 < endVi) {
                        const center = verts[vi++];
                        const radii = verts[vi++];
                        const angles = verts[vi++];
                        const rx = Math.abs(radii[0]);
                        const ry = Math.abs(radii[1]);
                        const startDeg = angles[0] / 65536;
                        const sweepDeg = angles[1] / 65536;
                        const startRad = (-startDeg * Math.PI) / 180;
                        const sweepRad = (-sweepDeg * Math.PI) / 180;
                        const mode = !hasCurrent ? 'M' : (connectTo ? 'L' : 'none');
                        cur = appendEllipticalArcAsCubics(geoCmds, center[0], center[1], rx, ry, startRad, sweepRad, mode, cur);
                        if (!hasCurrent && cur) {
                            subStart = [center[0] + rx * Math.cos(startRad), center[1] + ry * Math.sin(startRad)];
                            hasCurrent = true;
                        }
                    }
                } else if (esc >= 0x03 && esc <= 0x06) {
                    const connectTo = esc === 0x03 || esc === 0x05;
                    const clockwise = esc === 0x05 || esc === 0x06;
                    while (vi + 3 < endVi) {
                        const tl = verts[vi++];
                        const br = verts[vi++];
                        const sp = verts[vi++];
                        const ep = verts[vi++];
                        const cx = (tl[0] + br[0]) / 2;
                        const cy = (tl[1] + br[1]) / 2;
                        const rx = Math.abs(br[0] - tl[0]) / 2;
                        const ry = Math.abs(br[1] - tl[1]) / 2;
                        const startAng = Math.atan2(rx > 0 ? (sp[1] - cy) / (ry || 1) : 0, ry > 0 ? (sp[0] - cx) / (rx || 1) : 0);
                        const endAng = Math.atan2(rx > 0 ? (ep[1] - cy) / (ry || 1) : 0, ry > 0 ? (ep[0] - cx) / (rx || 1) : 0);

                        let sweep = endAng - startAng;
                        if (clockwise) {
                            while (sweep < 0) sweep += 2 * Math.PI;
                            while (sweep >= 2 * Math.PI) sweep -= 2 * Math.PI;
                            if (sweep === 0 && Math.hypot(ep[0] - sp[0], ep[1] - sp[1]) <= 1e-3 && rx > 0 && ry > 0) {
                                sweep = 2 * Math.PI;
                            }
                        } else {
                            while (sweep > 0) sweep -= 2 * Math.PI;
                            while (sweep <= -2 * Math.PI) sweep += 2 * Math.PI;
                            if (sweep === 0 && Math.hypot(ep[0] - sp[0], ep[1] - sp[1]) <= 1e-3 && rx > 0 && ry > 0) {
                                sweep = -2 * Math.PI;
                            }
                        }
                        const mode = !hasCurrent ? 'M' : (connectTo ? 'L' : 'none');
                        cur = appendEllipticalArcAsCubics(geoCmds, cx, cy, rx, ry, startAng, sweep, mode, cur);
                        if (!hasCurrent && cur) {
                            subStart = [cx + rx * Math.cos(startAng), cy + ry * Math.sin(startAng)];
                            hasCurrent = true;
                        }
                    }
                } else if (esc === 0x07 || esc === 0x08) {
                    const k = 0.55228475;
                    let horizFirst = esc === 0x07;
                    while (vi < endVi) {
                        const target = verts[vi++];
                        if (!hasCurrent) {
                            geoCmds.push({ type: 'M', x: target[0], y: target[1] });
                            cur = target;
                            subStart = target;
                            hasCurrent = true;
                        } else {
                            const dx = target[0] - cur[0];
                            const dy = target[1] - cur[1];
                            if (horizFirst) {
                                geoCmds.push({
                                    type: 'C',
                                    x1: cur[0] + dx * k, y1: cur[1],
                                    x2: target[0], y2: target[1] - dy * k,
                                    x3: target[0], y3: target[1]
                                });
                            } else {
                                geoCmds.push({
                                    type: 'C',
                                    x1: cur[0], y1: cur[1] + dy * k,
                                    x2: target[0] - dx * k, y2: target[1],
                                    x3: target[0], y3: target[1]
                                });
                            }
                            cur = target;
                        }
                        horizFirst = !horizFirst;
                    }
                } else if (esc === 0x09) {
                    while (vi + 1 < endVi) {
                        const qc = verts[vi++];
                        const ep = verts[vi++];
                        const base = cur || qc;
                        geoCmds.push({
                            type: 'C',
                            x1: base[0] + (2 / 3) * (qc[0] - base[0]),
                            y1: base[1] + (2 / 3) * (qc[1] - base[1]),
                            x2: ep[0] + (2 / 3) * (qc[0] - ep[0]),
                            y2: ep[1] + (2 / 3) * (qc[1] - ep[1]),
                            x3: ep[0],
                            y3: ep[1]
                        });
                        cur = ep;
                        hasCurrent = true;
                    }
                }
                vi = endVi;
            }
        }
    }

    if (geoCmds.length < 2) return null;

    const anchorCx = anchorBoxPx.x + anchorBoxPx.w / 2;
    const anchorCy = anchorBoxPx.y + anchorBoxPx.h / 2;

    // MS-ODRAW 2.2.15: ClientAnchor swaps width and height when local rotation is in [45, 135) or [225, 315).
    const swapRotDeg = Number.isFinite(localRotDeg) ? localRotDeg : (rotationDeg || 0);
    const swapRotMod = ((swapRotDeg % 360) + 360) % 360;
    const needsAnchorSwap = (swapRotMod >= 45 && swapRotMod < 135) || (swapRotMod >= 225 && swapRotMod < 315);
    const preAnchorW = needsAnchorSwap ? anchorBoxPx.h : anchorBoxPx.w;
    const preAnchorH = needsAnchorSwap ? anchorBoxPx.w : anchorBoxPx.h;
    const preAnchorX = anchorCx - preAnchorW / 2;
    const preAnchorY = anchorCy - preAnchorH / 2;

    // Emit unrotated local vertices and return normalized rotationDeg so CSS rotate() renders tilt without double rotation.
    const toScreen = (gx, gy) => {
        let nx = (gx - geoLeft) / geoW;
        let ny = (gy - geoTop) / geoH;
        if (flipH) nx = 1 - nx;
        if (flipV) ny = 1 - ny;
        return [
            preAnchorX + nx * preAnchorW,
            preAnchorY + ny * preAnchorH
        ];
    };

    const screenCmds = [];
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let prevScreen = null;

    const expandPoint = (px, py) => {
        if (!Number.isFinite(px) || !Number.isFinite(py)) return;
        minX = Math.min(minX, px);
        minY = Math.min(minY, py);
        maxX = Math.max(maxX, px);
        maxY = Math.max(maxY, py);
    };

    for (const c of geoCmds) {
        if (c.type === 'M' || c.type === 'L') {
            const pt = toScreen(c.x, c.y);
            expandPoint(pt[0], pt[1]);
            screenCmds.push({ type: c.type, x: pt[0], y: pt[1] });
            prevScreen = pt;
        } else if (c.type === 'C') {
            const p0 = prevScreen || toScreen(c.x1, c.y1);
            const p1 = toScreen(c.x1, c.y1);
            const p2 = toScreen(c.x2, c.y2);
            const p3 = toScreen(c.x3, c.y3);
            expandPoint(p0[0], p0[1]);
            expandPoint(p3[0], p3[1]);
            for (let t = 0.05; t < 1; t += 0.05) {
                const u = 1 - t;
                const bx = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0];
                const by = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1];
                expandPoint(bx, by);
            }
            screenCmds.push({ type: 'C', x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1], x3: p3[0], y3: p3[1] });
            prevScreen = p3;
        } else if (c.type === 'Z') {
            screenCmds.push({ type: 'Z' });
        }
    }

    const tightW = maxX - minX;
    const tightH = maxY - minY;
    if (!Number.isFinite(minX) || !Number.isFinite(minY) || !Number.isFinite(tightW) || !Number.isFinite(tightH)) {
        return null;
    }
    if (tightW < 1 || tightH < 1) return null;

    const VB_SCALE = 100;
    const vbW = Math.max(1, Math.round(tightW * VB_SCALE));
    const vbH = Math.max(1, Math.round(tightH * VB_SCALE));
    const parts = [];
    const sx = (px) => Math.round((px - minX) * VB_SCALE);
    const sy = (py) => Math.round((py - minY) * VB_SCALE);

    for (const sc of screenCmds) {
        if (sc.type === 'M') parts.push(`M${sx(sc.x)},${sy(sc.y)}`);
        else if (sc.type === 'L') parts.push(`L${sx(sc.x)},${sy(sc.y)}`);
        else if (sc.type === 'C') {
            parts.push(`C${sx(sc.x1)},${sy(sc.y1)} ${sx(sc.x2)},${sy(sc.y2)} ${sx(sc.x3)},${sy(sc.y3)}`);
        } else if (sc.type === 'Z') {
            parts.push('Z');
        }
    }

    const normRotDeg = normalizeRotationDeg(rotationDeg || 0);
    let outX = minX;
    let outY = minY;
    // Rotate tight sub-box center around anchor center so CSS rotate() places off-center rotated shapes accurately.
    if (Math.abs(normRotDeg) > 0.001) {
        const tightCx = minX + tightW / 2;
        const tightCy = minY + tightH / 2;
        const dx = tightCx - anchorCx;
        const dy = tightCy - anchorCy;
        if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) {
            const rad = (normRotDeg * Math.PI) / 180;
            const cosR = Math.cos(rad);
            const sinR = Math.sin(rad);
            const rotCx = anchorCx + (dx * cosR - dy * sinR);
            const rotCy = anchorCy + (dx * sinR + dy * cosR);
            outX = rotCx - tightW / 2;
            outY = rotCy - tightH / 2;
        }
    }

    return {
        d: parts.join(' '),
        viewBox: [0, 0, vbW, vbH],
        boxPx: {
            x: roundMetric(outX, 2),
            y: roundMetric(outY, 2),
            w: roundMetric(tightW, 2),
            h: roundMetric(tightH, 2)
        },
        rotationDeg: normRotDeg
    };
}

// =============================================================================
// Bounding-Box Deduplication Against Existing ODG Elements
// =============================================================================

function mmToPx(mm) {
    return (Number(mm) || 0) * (96 / 25.4);
}

function getElementBox(el) {
    if (!el || typeof el !== 'object') return null;
    const x = Number.isFinite(el.x) ? el.x : (Number.isFinite(el.left) ? el.left : mmToPx(el.xMm));
    const y = Number.isFinite(el.y) ? el.y : (Number.isFinite(el.top) ? el.top : mmToPx(el.yMm));
    const w = Number.isFinite(el.width) ? el.width : (Number.isFinite(el.w) ? el.w : mmToPx(el.widthMm));
    const h = Number.isFinite(el.height) ? el.height : (Number.isFinite(el.h) ? el.h : mmToPx(el.heightMm));
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
        return null;
    }
    return {
        x,
        y,
        w,
        h,
        type: el.type || null
    };
}

function collectExistingPageBoxes(page) {
    const boxes = [];
    const lists = [page.shapes, page.textBoxes, page.images, page.tables, page.customShapes];
    for (const list of lists) {
        if (!Array.isArray(list)) continue;
        for (const el of list) {
            if (el && (el.degeneratePath || el.offCanvasRunaway)) continue;
            const box = getElementBox(el);
            if (!box) continue;
            if (el.type === 'text-box') {
                const hasFill = Boolean((el.fill && el.fill !== 'none') || el.backgroundColor);
                const hasBorder = Boolean(el.borderColor && Number(el.borderWidthPt) > 0 && el.borderStyle !== 'none');
                box.isBareTextBox = !hasFill && !hasBorder;
                box.zIndex = Number.isFinite(el.zIndex) ? el.zIndex : null;
            }
            boxes.push(box);
        }
    }
    return boxes;
}

function computeIntersectionArea(a, b) {
    const ix1 = Math.max(a.x, b.x);
    const iy1 = Math.max(a.y, b.y);
    const ix2 = Math.min(a.x + a.w, b.x + b.w);
    const iy2 = Math.min(a.y + a.h, b.y + b.h);
    if (ix2 <= ix1 || iy2 <= iy1) return 0;
    return (ix2 - ix1) * (iy2 - iy1);
}

function computeBoxIoU(a, b) {
    const inter = computeIntersectionArea(a, b);
    if (inter <= 0) return 0;
    const union = a.w * a.h + b.w * b.h - inter;
    return union > 0 ? inter / union : 0;
}

function findOverlappingTextBox(cand, existingBoxes) {
    let minZ = null;
    for (const ex of existingBoxes) {
        if (!ex.isBareTextBox || ex.zIndex === null) continue;
        const exArea = ex.w * ex.h;
        const inter = computeIntersectionArea(cand, ex);
        const containment = exArea > 0 ? (inter / exArea) : 0;
        if (computeBoxIoU(cand, ex) >= 0.5 || containment >= 0.75) {
            minZ = minZ === null ? ex.zIndex : Math.min(minZ, ex.zIndex);
        }
    }
    return minZ;
}

function boxesMatchLoosely(a, b, centerFactor = 0.08, minCenterPx = 8, sizeFactor = 0.12, minSizePx = 10, minIoU = 0.72) {
    const aCx = a.x + a.w / 2;
    const aCy = a.y + a.h / 2;
    const bCx = b.x + b.w / 2;
    const bCy = b.y + b.h / 2;
    const maxW = Math.max(a.w, b.w);
    const maxH = Math.max(a.h, b.h);
    const sameCenterAndSize =
        Math.abs(aCx - bCx) <= Math.max(minCenterPx, centerFactor * maxW) &&
        Math.abs(aCy - bCy) <= Math.max(minCenterPx, centerFactor * maxH) &&
        Math.abs(a.w - b.w) <= Math.max(minSizePx, sizeFactor * maxW) &&
        Math.abs(a.h - b.h) <= Math.max(minSizePx, sizeFactor * maxH);
    return sameCenterAndSize || computeBoxIoU(a, b) >= minIoU;
}

function isDuplicateBoundingBox(cand, existingBoxes, msospt, rotationDeg = 0) {
    const candArea = cand.w * cand.h;
    const rotCand = rotationDeg ? computeRotatedAabb(cand.x, cand.y, cand.w, cand.h, rotationDeg) : null;
    const rotArea = rotCand ? (rotCand.w * rotCand.h) : 0;

    for (const ex of existingBoxes) {
        // LibreOffice often drops an AutoShape's fill/stroke when it holds text, leaving only a bare text-box.
        // Do not let a transparent, borderless text-box suppress recovering non-rectangle AutoShapes (e.g. callouts).
        if (ex.isBareTextBox && msospt !== 1) {
            continue;
        }

        if (boxesMatchLoosely(cand, ex)) return true;
        if (rotCand && boxesMatchLoosely(rotCand, ex)) return true;

        if (ex.type === 'compositeSvg') {
            if (candArea > 0 && computeIntersectionArea(cand, ex) / candArea >= 0.85) return true;
            if (rotArea > 0 && computeIntersectionArea(rotCand, ex) / rotArea >= 0.85) return true;
        }
    }
    return false;
}

// =============================================================================
// WordArt Stub Cleanup, WordArt Recovery & Gradient Patching
// =============================================================================

function computeRotatedAabb(x, y, w, h, rotationDeg) {
    if (!rotationDeg) return { x, y, w, h };
    const rad = (rotationDeg * Math.PI) / 180;
    const c = Math.abs(Math.cos(rad));
    const s = Math.abs(Math.sin(rad));
    const rw = w * c + h * s;
    const rh = w * s + h * c;
    const cx = x + w / 2;
    const cy = y + h / 2;
    return { x: cx - rw / 2, y: cy - rh / 2, w: rw, h: rh };
}

function isDegenerateWordArtStubPath(d) {
    if (typeof d !== 'string' || !d.trim()) return false;
    if (/[CcQqAaSsTt]/.test(d)) return false;
    const subpaths = d.trim().split(/(?=[Mm])/).filter((s) => s.trim().length > 0);
    if (subpaths.length === 0) return false;
    for (const sp of subpaths) {
        const segs = sp.match(/[LlHhVv]/g);
        if (segs && segs.length > 1) return false;
    }
    return true;
}

function removeMatchingWordArtStubs(odgPage, unrotBox, rotBox) {
    if (!Array.isArray(odgPage.shapes) || odgPage.shapes.length === 0) return 0;
    let removed = 0;
    odgPage.shapes = odgPage.shapes.filter((shp) => {
        if (!shp || shp.type !== 'path' || !isDegenerateWordArtStubPath(shp.d)) return true;
        const box = getElementBox(shp);
        if (!box) return true;
        const matches =
            boxesMatchLoosely(box, unrotBox, 0.12, 12, 0.18, 16, 0.55) ||
            boxesMatchLoosely(box, rotBox, 0.12, 12, 0.18, 16, 0.55);
        if (matches) {
            removed++;
            return false;
        }
        return true;
    });
    return removed;
}

function getMaxPageZIndex(odgPage) {
    let maxZ = 0;
    for (const list of [odgPage.shapes, odgPage.textBoxes, odgPage.images, odgPage.tables, odgPage.customShapes]) {
        if (!Array.isArray(list)) continue;
        for (const el of list) {
            if (el && Number.isFinite(el.zIndex)) {
                maxZ = Math.max(maxZ, el.zIndex);
            }
        }
    }
    return maxZ;
}

function recoverWordArtTextBox({ odgPage, pageIdx, spid, msospt, rectEmu, xPx, yPx, wPx, hPx, rotationDeg, pageWidthEmu, pageHeightEmu, opts, complexOpts, schemeColors }) {
    const rawText = decodeUtf16LeZ(complexOpts[0x00c0]);
    if (!rawText || !rawText.trim()) return { recovered: false, stubsRemoved: 0 };

    const unrotBox = { x: xPx, y: yPx, w: wPx, h: hPx };
    const rotBox = computeRotatedAabb(xPx, yPx, wPx, hPx, rotationDeg);
    const stubsRemoved = removeMatchingWordArtStubs(odgPage, unrotBox, rotBox);

    if (!Array.isArray(odgPage.textBoxes)) odgPage.textBoxes = [];
    const normTarget = rawText.replace(/\s+/g, ' ').trim();
    const alreadyPresent = odgPage.textBoxes.some((tb) => {
        if (!tb || typeof tb.text !== 'string') return false;
        const box = getElementBox(tb);
        if (!box) return false;
        const boxMatch = boxesMatchLoosely(box, unrotBox, 0.12, 12, 0.18, 16, 0.55)
            || boxesMatchLoosely(box, rotBox, 0.12, 12, 0.18, 16, 0.55);
        return boxMatch && tb.text.replace(/\s+/g, ' ').trim() === normTarget;
    });
    if (alreadyPresent) return { recovered: false, stubsRemoved };

    const fontFamily = decodeUtf16LeZ(complexOpts[0x00c5]).trim() || 'Arial Black';
    const gflags = opts[0x00ff] || 0;
    const isBold = Boolean((gflags & 0x00200020) === 0x00200020) || /black|bold/i.test(fontFamily);
    const isItalic = Boolean((gflags & 0x00100010) === 0x00100010);
    const isUnderline = Boolean((gflags & 0x00080008) === 0x00080008);
    const fontWeight = isBold ? 'bold' : 'normal';

    const lines = rawText.split('\n');
    const lineCount = Math.max(1, lines.length);
    const maxLineChars = Math.max(1, ...lines.map((l) => l.trim().length));
    const heightFitPx = (hPx / lineCount) * 0.74;
    const widthFitPx = (wPx * 0.94) / (maxLineChars * 0.68);
    let fontSizePx = Math.min(heightFitPx, widthFitPx);
    if (opts[0x00c3] !== undefined) {
        const gSizePx = ((opts[0x00c3] >>> 0) / 65536) * (96 / 72);
        if (gSizePx >= 8 && gSizePx <= heightFitPx * 1.15 && gSizePx <= widthFitPx * 1.25) {
            fontSizePx = gSizePx;
        }
    }
    fontSizePx = roundMetric(clamp(fontSizePx, 8, 160), 1);
    const fontSizePt = roundMetric(fontSizePx * 0.75, 1);

    const shadeInfo = parseEscherShadeColors(complexOpts[0x0197], schemeColors);
    const resolvedFill = resolveEscherColor(opts[0x0181], schemeColors)
        || (shadeInfo && shadeInfo.stops[0] ? shadeInfo.stops[0].color : null);

    const lineBool = opts[0x01ff] || 0;
    const hasLine = (lineBool & 0x00080000) ? Boolean(lineBool & 0x00000008) : (opts[0x01c0] !== undefined);
    const textStrokeColor = hasLine ? resolveEscherColor(opts[0x01c0], schemeColors) : null;
    const lineWidthEmu = opts[0x01cb] !== undefined ? (opts[0x01cb] >>> 0) : EMU_PER_PX;
    const textStrokeWidthPx = textStrokeColor ? roundMetric(lineWidthEmu / EMU_PER_PX, 2) : 0;

    let textColor = resolvedFill || '#333333';
    if (textColor === '#FFFFFF' && !textStrokeColor) {
        textColor = '#333333';
    }

    const shadowBool = opts[0x023f] || 0;
    let textShadow = '';
    if ((shadowBool & 0x00020002) === 0x00020002) {
        const shadowColor = resolveEscherColor(opts[0x0201], schemeColors) || '#666666';
        textShadow = `2px 2px 3px ${shadowColor}`;
    }

    const rawOpacity = opts[0x0182];
    const opacity = rawOpacity !== undefined ? roundMetric(clamp((rawOpacity >>> 0) / 65536, 0, 1), 3) : 1;

    const [leftEmu, topEmu, rightEmu, bottomEmu] = rectEmu;
    const xMm = roundMetric((leftEmu + pageWidthEmu / 2) / EMU_PER_MM, 2);
    const yMm = roundMetric((topEmu + pageHeightEmu / 2) / EMU_PER_MM, 2);
    const widthMm = roundMetric((rightEmu - leftEmu) / EMU_PER_MM, 2);
    const heightMm = roundMetric((bottomEmu - topEmu) / EMU_PER_MM, 2);
    const xPt = roundMetric((leftEmu + pageWidthEmu / 2) / EMU_PER_PT, 2);
    const yPt = roundMetric((topEmu + pageHeightEmu / 2) / EMU_PER_PT, 2);
    const widthPt = roundMetric((rightEmu - leftEmu) / EMU_PER_PT, 2);
    const heightPt = roundMetric((bottomEmu - topEmu) / EMU_PER_PT, 2);

    const paragraphs = lines.map((lineText) => {
        const run = {
            text: lineText,
            fontFamily,
            fontGeneric: null,
            fontSizePt,
            fontSize: fontSizePx,
            fontWeight,
            bold: isBold,
            italic: isItalic,
            underline: isUnderline,
            color: textColor,
            href: null,
            isBold,
            isItalic
        };
        const trimmed = lineText.trim();
        return {
            textAlign: 'center',
            lineHeight: null,
            spaceBeforePt: 0,
            spaceAfterPt: 0,
            marginLeftPt: 0,
            marginRightPt: 0,
            textIndentPt: 0,
            isEmpty: trimmed.length === 0,
            list: null,
            fontFamily,
            fontGeneric: null,
            fontWeight,
            bold: isBold,
            text: lineText,
            runs: [run],
            spans: [run]
        };
    });

    const zIndex = Math.max(1, roundMetric(getMaxPageZIndex(odgPage) + 1, 2));

    odgPage.textBoxes.push({
        id: `pub_wordart_${pageIdx}_${spid}`,
        type: 'text-box',
        name: `WordArt ${spid}`,
        chainNextName: null,
        xMm,
        yMm,
        widthMm,
        heightMm,
        xPt,
        yPt,
        widthPt,
        heightPt,
        left: xPx,
        top: yPx,
        x: xPx,
        y: yPx,
        width: wPx,
        height: hPx,
        w: wPx,
        h: hPx,
        rotationDeg,
        rotation: rotationDeg,
        transform: rotationDeg ? `rotate(${rotationDeg})` : null,
        zIndex,
        opacity,
        fill: 'none',
        backgroundColor: null,
        borderColor: null,
        borderWidthPt: 0,
        borderStyle: 'none',
        padding: { topMm: 0, rightMm: 0, bottomMm: 0, leftMm: 0, topPt: 0, rightPt: 0, bottomPt: 0, leftPt: 0 },
        verticalAlign: 'middle',
        horizontalAlign: 'center',
        textAlign: 'center',
        fontFamily,
        fontGeneric: null,
        fontWeight,
        fontSizePt,
        fontSize: fontSizePx,
        bold: isBold,
        isBold,
        isItalic,
        underline: isUnderline,
        color: textColor,
        textStrokeColor,
        textStrokeWidthPx,
        textShadow,
        text: rawText,
        paragraphs,
        recoveredFromPub: true,
        isWordArt: true,
        msospt
    });

    return { recovered: true, stubsRemoved };
}

function patchShapeGradientFromEscher({ odgPage, candBox, opts, complexOpts, schemeColors }) {
    if (![4, 5, 6, 7].includes(opts[0x0180]) || !Array.isArray(odgPage.shapes)) return false;

    const primaryColor = resolveEscherColor(opts[0x0181], schemeColors);
    const backColor = resolveEscherColor(opts[0x0183], schemeColors);
    const shadeInfo = parseEscherShadeColors(complexOpts[0x0197], schemeColors);

    let startColor = null;
    let endColor = null;
    let stops = null;

    if (shadeInfo && shadeInfo.stops.length >= 2 && shadeInfo.span >= 0.5) {
        startColor = shadeInfo.stops[0].color;
        endColor = shadeInfo.stops[shadeInfo.stops.length - 1].color;
        stops = shadeInfo.stops;
    } else if (primaryColor && backColor) {
        startColor = primaryColor;
        endColor = backColor;
        stops = [{ color: startColor, offset: 0 }, { color: endColor, offset: 1 }];
    } else if (shadeInfo && shadeInfo.stops.length >= 2) {
        startColor = shadeInfo.stops[0].color;
        endColor = shadeInfo.stops[shadeInfo.stops.length - 1].color;
        stops = shadeInfo.stops;
    }

    if (!startColor || !endColor) return false;

    let patched = false;
    for (const shp of odgPage.shapes) {
        if (!shp || !shp.fillGradient || typeof shp.fillGradient !== 'object') continue;
        const shpBox = getElementBox(shp);
        if (!shpBox || !boxesMatchLoosely(candBox, shpBox)) continue;

        shp.fillGradient.startColor = startColor;
        shp.fillGradient.endColor = endColor;
        shp.fillGradient.stops = stops;
        if (opts[0x018b] !== undefined) {
            const angleDeg = roundMetric((opts[0x018b] | 0) / 65536, 1);
            shp.fillGradient.angleDeg = angleDeg;
            shp.fillGradient.angle = `${angleDeg}deg`;
        }
        if (shp.fillColor !== undefined) {
            shp.fillColor = startColor;
        }
        if (shp.type === 'path' && shp.fill && shp.fill !== 'none') {
            shp.fill = startColor;
        }
        shp.gradientPatchedFromPub = true;
        patched = true;
    }
    return patched;
}

function extractEscherShapeShadow(opts, _complexOpts, schemeColors) {
    if (!opts) return null;
    const shadowBool = opts[0x023f] || 0;
    if ((shadowBool & 0x00020002) !== 0x00020002) return null;

    const shadowType = opts[0x0200] !== undefined ? (opts[0x0200] >>> 0) : 0;
    const color = resolveEscherColor(opts[0x0201], schemeColors) || '#000000';
    const opacity = opts[0x0204] !== undefined
        ? roundMetric(clamp((opts[0x0204] >>> 0) / 65536, 0, 1), 2)
        : 0.35;
    const offsetX = opts[0x0205] !== undefined
        ? roundMetric((opts[0x0205] | 0) / EMU_PER_PX, 2)
        : 2.67;
    const offsetY = opts[0x0206] !== undefined
        ? roundMetric((opts[0x0206] | 0) / EMU_PER_PX, 2)
        : 2.67;
    const blur = opts[0x021c] !== undefined
        ? roundMetric((opts[0x021c] >>> 0) / EMU_PER_PX, 2)
        : 0;
    const rawScaleY = opts[0x020c] !== undefined ? ((opts[0x020c] | 0) / 65536) : null;
    const originY = opts[0x0211] !== undefined ? ((opts[0x0211] | 0) / 65536) : 0;

    if (shadowType === 2 || (rawScaleY !== null && Math.abs(rawScaleY) < 0.85 && originY >= 0)) {
        return {
            type: 'perspective-below',
            color,
            opacity,
            offsetX,
            offsetY,
            blur,
            scaleY: roundMetric(rawScaleY !== null ? Math.abs(rawScaleY) : 0.25, 2)
        };
    }

    return {
        type: 'drop',
        color,
        opacity,
        offsetX,
        offsetY,
        blur
    };
}

function patchShapeShadowFromEscher({ odgPage, candBox, shadow }) {
    if (!shadow || !Array.isArray(odgPage.shapes)) return false;
    let patched = false;
    for (const shp of odgPage.shapes) {
        if (!shp) continue;
        const shpBox = getElementBox(shp);
        if (!shpBox || !boxesMatchLoosely(candBox, shpBox)) continue;
        shp.shadow = shadow;
        shp.shadowPatchedFromPub = true;
        patched = true;
    }
    return patched;
}

function findMatchingDegenerateShape(odgPage, claimedIds, { fillColor, stroke, anchorBoxPx, rotAnchorBoxPx }) {
    if (!Array.isArray(odgPage.shapes) || odgPage.shapes.length === 0) return null;
    const normFill = (fillColor || 'none').toUpperCase();
    const normStroke = (stroke || 'none').toUpperCase();

    const expandBox = (b, pad) => ({ x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 });
    const expAnchor = expandBox(anchorBoxPx, 20);
    const expRotAnchor = expandBox(rotAnchorBoxPx, 20);

    const colorCandidates = [];
    const anchorMatches = [];

    for (const shp of odgPage.shapes) {
        if (!shp || (!shp.degeneratePath && !shp.offCanvasRunaway)) continue;
        if (claimedIds.has(shp.id)) continue;

        const shpFill = (shp.fill || 'none').toUpperCase();
        const shpStroke = (shp.stroke && shp.stroke !== 'none' && Number(shp.strokeWidth) > 0)
            ? shp.stroke.toUpperCase()
            : 'NONE';
        if (shpFill !== normFill) continue;
        if (shpStroke !== normStroke && (normStroke === 'NONE' || shpStroke === 'NONE')) continue;

        colorCandidates.push(shp);
        const shpBox = getElementBox(shp);
        if (shpBox && (computeIntersectionArea(shpBox, expAnchor) > 0 || computeIntersectionArea(shpBox, expRotAnchor) > 0)) {
            anchorMatches.push(shp);
        }
    }

    if (anchorMatches.length === 1) return anchorMatches[0];
    if (anchorMatches.length > 1) return anchorMatches[0];
    if (colorCandidates.length === 1) return colorCandidates[0];
    return null;
}

function rotatePointThroughGroupStackMm(cxMm, cyMm, rotatedGroupStack, pageWidthEmu, pageHeightEmu) {
    let curX = cxMm;
    let curY = cyMm;
    if (!Array.isArray(rotatedGroupStack) || rotatedGroupStack.length === 0) {
        return { cxMm: curX, cyMm: curY };
    }
    for (let i = rotatedGroupStack.length - 1; i >= 0; i--) {
        const g = rotatedGroupStack[i];
        if (!g || !Array.isArray(g.dst) || g.dst.length !== 4 || !Number.isFinite(g.rotDeg) || Math.abs(g.rotDeg) <= 0.05) {
            continue;
        }
        const gcxMm = ((g.dst[0] + g.dst[2]) / 2 + pageWidthEmu / 2) / EMU_PER_MM;
        const gcyMm = ((g.dst[1] + g.dst[3]) / 2 + pageHeightEmu / 2) / EMU_PER_MM;
        const theta = (g.rotDeg * Math.PI) / 180;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);
        const dx = curX - gcxMm;
        const dy = curY - gcyMm;
        curX = gcxMm + (dx * cosT - dy * sinT);
        curY = gcyMm + (dx * sinT + dy * cosT);
    }
    return { cxMm: curX, cyMm: curY };
}

function setOrReplaceSvgOpenTagAttr(openTag, attrName, attrVal) {
    const re = new RegExp(`(\\s${attrName}\\s*=\\s*)(["'])[^"']*\\2`, 'i');
    if (re.test(openTag)) {
        return openTag.replace(re, `$1"${attrVal}"`);
    }
    return openTag.replace(/>$/, ` ${attrName}="${attrVal}">`);
}

function buildCroppedSvgImageAsset(origAsset, croppedKey, { cropT, cropB, cropL, cropR }) {
    if (!origAsset || origAsset.supported === false || typeof origAsset.dataUri !== 'string') {
        return null;
    }
    const isSvgMime = origAsset.mimeType === 'image/svg+xml' || /^data:image\/svg\+xml/i.test(origAsset.dataUri);
    if (!isSvgMime) return null;

    const visW = 1 - cropL - cropR;
    const visH = 1 - cropT - cropB;
    if (!Number.isFinite(visW) || !Number.isFinite(visH) || visW <= 0.01 || visH <= 0.01) {
        return null;
    }

    let svgText = null;
    const b64Idx = origAsset.dataUri.indexOf(';base64,');
    if (b64Idx !== -1) {
        svgText = Buffer.from(origAsset.dataUri.slice(b64Idx + 8), 'base64').toString('utf8');
    } else {
        const commaIdx = origAsset.dataUri.indexOf(',');
        if (commaIdx === -1) return null;
        const rawPayload = origAsset.dataUri.slice(commaIdx + 1);
        try {
            svgText = decodeURIComponent(rawPayload);
        } catch (_) {
            svgText = rawPayload;
        }
    }
    if (!svgText) return null;

    const svgTagMatch = svgText.match(/<svg\b[^>]*>/i);
    if (!svgTagMatch) return null;
    const svgOpenTag = svgTagMatch[0];
    const vbMatch = svgOpenTag.match(/\bviewBox\s*=\s*(["'])\s*([^"']+)\s*\1/i);
    if (!vbMatch) return null;

    const vbParts = vbMatch[2].trim().split(/[\s,]+/).map(Number);
    if (vbParts.length !== 4 || !vbParts.every(Number.isFinite) || vbParts[2] <= 0 || vbParts[3] <= 0) {
        return null;
    }
    const [vbX, vbY, vbW, vbH] = vbParts;
    const newX = roundMetric(vbX + cropL * vbW, 2);
    const newY = roundMetric(vbY + cropT * vbH, 2);
    const newW = roundMetric(vbW * visW, 2);
    const newH = roundMetric(vbH * visH, 2);
    if (newW <= 0 || newH <= 0) return null;

    const widthAttrMatch = svgOpenTag.match(/\bwidth\s*=\s*(["'])([^"']+)\1/i);
    const heightAttrMatch = svgOpenTag.match(/\bheight\s*=\s*(["'])([^"']+)\1/i);
    const baseW = (Number.isFinite(Number(origAsset.widthPx)) && Number(origAsset.widthPx) > 0)
        ? Number(origAsset.widthPx)
        : ((widthAttrMatch && Number.isFinite(parseFloat(widthAttrMatch[2])) && parseFloat(widthAttrMatch[2]) > 0) ? parseFloat(widthAttrMatch[2]) : 100);
    const baseH = (Number.isFinite(Number(origAsset.heightPx)) && Number(origAsset.heightPx) > 0)
        ? Number(origAsset.heightPx)
        : ((heightAttrMatch && Number.isFinite(parseFloat(heightAttrMatch[2])) && parseFloat(heightAttrMatch[2]) > 0) ? parseFloat(heightAttrMatch[2]) : 100);

    const newWidthPx = Math.max(1, Math.round(baseW * visW));
    const newHeightPx = Math.max(1, Math.round(baseH * visH));

    let nextOpenTag = setOrReplaceSvgOpenTagAttr(svgOpenTag, 'viewBox', `${newX} ${newY} ${newW} ${newH}`);
    nextOpenTag = setOrReplaceSvgOpenTagAttr(nextOpenTag, 'width', String(newWidthPx));
    nextOpenTag = setOrReplaceSvgOpenTagAttr(nextOpenTag, 'height', String(newHeightPx));

    const updatedSvg = svgText.slice(0, svgTagMatch.index)
        + nextOpenTag
        + svgText.slice(svgTagMatch.index + svgOpenTag.length);
    const croppedBuf = Buffer.from(updatedSvg, 'utf8');
    const sha256 = crypto.createHash('sha256').update(croppedBuf).digest('hex').slice(0, 16);

    return {
        ...origAsset,
        href: croppedKey,
        widthPx: newWidthPx,
        heightPx: newHeightPx,
        byteLength: croppedBuf.length,
        sha256,
        dataUri: `data:image/svg+xml;base64,${croppedBuf.toString('base64')}`
    };
}

function patchBitmapFillImageFromEscher({
    odgData,
    odgPage,
    pageIdx,
    spid,
    msospt,
    rectEmu,
    wPx,
    hPx,
    rotationDeg,
    rotatedGroupStack,
    pageWidthEmu,
    pageHeightEmu,
    opts,
    claimedImageIds
}) {
    if (!opts || opts[0x0104] === undefined) return false;
    if (!Array.isArray(odgPage.images) || odgPage.images.length === 0) return false;
    if (!Array.isArray(rectEmu) || rectEmu.length !== 4) return false;

    const cropT = opts[0x0100] !== undefined ? ((opts[0x0100] | 0) / 65536) : 0;
    const cropB = opts[0x0101] !== undefined ? ((opts[0x0101] | 0) / 65536) : 0;
    const cropL = opts[0x0102] !== undefined ? ((opts[0x0102] | 0) / 65536) : 0;
    const cropR = opts[0x0103] !== undefined ? ((opts[0x0103] | 0) / 65536) : 0;

    const hasRotation = Math.abs(rotationDeg) > 0.05;
    const hasCrop = Math.abs(cropT) > 0.001 || Math.abs(cropB) > 0.001 || Math.abs(cropL) > 0.001 || Math.abs(cropR) > 0.001;
    if (!hasRotation && !hasCrop) return false;

    const [leftEmu, topEmu, rightEmu, bottomEmu] = rectEmu;
    const widthMm = (rightEmu - leftEmu) / EMU_PER_MM;
    const heightMm = (bottomEmu - topEmu) / EMU_PER_MM;
    const baseCxMm = ((leftEmu + rightEmu) / 2 + pageWidthEmu / 2) / EMU_PER_MM;
    const baseCyMm = ((topEmu + bottomEmu) / 2 + pageHeightEmu / 2) / EMU_PER_MM;
    const rotatedCenter = rotatePointThroughGroupStackMm(baseCxMm, baseCyMm, rotatedGroupStack, pageWidthEmu, pageHeightEmu);

    const effXMm = rotatedCenter.cxMm - widthMm / 2;
    const effYMm = rotatedCenter.cyMm - heightMm / 2;
    const effXPx = roundMetric((effXMm * 96) / 25.4, 2);
    const effYPx = roundMetric((effYMm * 96) / 25.4, 2);
    const unrotBox = { x: effXPx, y: effYPx, w: wPx, h: hPx };
    const rotBox = computeRotatedAabb(effXPx, effYPx, wPx, hPx, rotationDeg);

    let bestImg = null;
    let bestIoU = 0;

    for (const img of odgPage.images) {
        if (!img || img.sourceType !== 'bitmap-fill' || claimedImageIds.has(img.id)) continue;
        const imgBox = getElementBox(img);
        if (!imgBox) continue;

        const imgCx = imgBox.x + imgBox.w / 2;
        const imgCy = imgBox.y + imgBox.h / 2;

        for (const candBox of [rotBox, unrotBox]) {
            const candCx = candBox.x + candBox.w / 2;
            const candCy = candBox.y + candBox.h / 2;
            const centerOk = Math.abs(imgCx - candCx) <= Math.max(12, candBox.w * 0.08)
                && Math.abs(imgCy - candCy) <= Math.max(12, candBox.h * 0.15);
            const sizeOk = Math.abs(imgBox.w - candBox.w) <= Math.max(12, candBox.w * 0.12)
                && Math.abs(imgBox.h - candBox.h) <= Math.max(14, candBox.h * 0.28);
            if (!centerOk || !sizeOk) continue;

            const iou = computeBoxIoU(imgBox, candBox);
            if (iou >= 0.55 && iou > bestIoU) {
                bestIoU = iou;
                bestImg = img;
            }
        }
    }

    if (!bestImg) return false;
    claimedImageIds.add(bestImg.id);

    let mutated = false;
    if ((msospt === 1 || msospt === 75) && hasRotation) {
        const xMm = roundMetric(effXMm, 2);
        const yMm = roundMetric(effYMm, 2);
        const wMm = roundMetric(widthMm, 2);
        const hMm = roundMetric(heightMm, 2);

        bestImg.xMm = xMm;
        bestImg.yMm = yMm;
        bestImg.widthMm = wMm;
        bestImg.heightMm = hMm;
        bestImg.xPt = roundMetric((xMm * 72) / 25.4, 2);
        bestImg.yPt = roundMetric((yMm * 72) / 25.4, 2);
        bestImg.widthPt = roundMetric((wMm * 72) / 25.4, 2);
        bestImg.heightPt = roundMetric((hMm * 72) / 25.4, 2);
        bestImg.left = roundMetric((xMm * 96) / 25.4, 1);
        bestImg.top = roundMetric((yMm * 96) / 25.4, 1);
        bestImg.width = roundMetric((wMm * 96) / 25.4, 1);
        bestImg.height = roundMetric((hMm * 96) / 25.4, 1);
        bestImg.rotationDeg = rotationDeg;
        bestImg.rotation = rotationDeg;
        bestImg.transform = `rotate(${rotationDeg})`;
        bestImg.clipPolygon = null;
        mutated = true;
    }

    if (hasCrop && odgData && odgData.images && bestImg.href && odgData.images[bestImg.href]) {
        const baseKey = String(bestImg.href).replace(/__escher_\d+_\d+$/, '');
        const croppedKey = `${baseKey}__escher_${pageIdx}_${spid}`;
        const croppedAsset = buildCroppedSvgImageAsset(odgData.images[bestImg.href], croppedKey, { cropT, cropB, cropL, cropR });
        if (croppedAsset) {
            odgData.images[croppedKey] = croppedAsset;
            bestImg.href = croppedKey;
            bestImg.widthPx = croppedAsset.widthPx;
            bestImg.heightPx = croppedAsset.heightPx;
            if (odgData.stats && typeof odgData.stats === 'object') {
                odgData.stats.uniqueImageCount = Object.keys(odgData.images).length;
            }
            mutated = true;
        }
    }

    if (mutated && odgData && Array.isArray(odgData.extractedImages)) {
        const ex = odgData.extractedImages.find((item) => item && item.pageIndex === pageIdx && item.id === bestImg.id);
        if (ex) {
            ex.xMm = bestImg.xMm;
            ex.yMm = bestImg.yMm;
            ex.widthMm = bestImg.widthMm;
            ex.heightMm = bestImg.heightMm;
            ex.xPt = bestImg.xPt;
            ex.yPt = bestImg.yPt;
            ex.widthPt = bestImg.widthPt;
            ex.heightPt = bestImg.heightPt;
            ex.left = bestImg.left;
            ex.top = bestImg.top;
            ex.width = bestImg.width;
            ex.height = bestImg.height;
            ex.rotationDeg = bestImg.rotationDeg;
            ex.rotation = bestImg.rotation;
            ex.transform = bestImg.transform;
            ex.clipPolygon = bestImg.clipPolygon;
            ex.href = bestImg.href;
            ex.widthPx = bestImg.widthPx;
            ex.heightPx = bestImg.heightPx;
        }
    }

    return mutated;
}

function patchTextBoxRotationFromEscher({
    odgPage,
    rectEmu,
    rotationDeg,
    rotatedGroupStack,
    pageWidthEmu,
    pageHeightEmu,
    claimedTextBoxIds
}) {
    if (Math.abs(rotationDeg) <= 0.05) return false;
    if (!odgPage || !Array.isArray(odgPage.textBoxes) || odgPage.textBoxes.length === 0) return false;
    if (!Array.isArray(rectEmu) || rectEmu.length !== 4) return false;

    const [leftEmu, topEmu, rightEmu, bottomEmu] = rectEmu;
    const xMm = roundMetric((leftEmu + pageWidthEmu / 2) / EMU_PER_MM, 2);
    const yMm = roundMetric((topEmu + pageHeightEmu / 2) / EMU_PER_MM, 2);
    const widthMm = roundMetric((rightEmu - leftEmu) / EMU_PER_MM, 2);
    const heightMm = roundMetric((bottomEmu - topEmu) / EMU_PER_MM, 2);

    let bestTb = null;
    let bestScore = Infinity;

    for (const tb of odgPage.textBoxes) {
        if (!tb || claimedTextBoxIds.has(tb.id)) continue;
        if (Math.abs(Number(tb.rotationDeg) || 0) >= 0.05) continue;

        const dx = Math.abs((Number(tb.xMm) || 0) - xMm);
        const dy = Math.abs((Number(tb.yMm) || 0) - yMm);
        const dw = Math.abs((Number(tb.widthMm) || 0) - widthMm);
        const dh = Math.abs((Number(tb.heightMm) || 0) - heightMm);
        if (dx <= 2.5 && dy <= 2.5 && dw <= 2.5 && dh <= 2.5) {
            const score = dx + dy + dw + dh;
            if (score < bestScore) {
                bestScore = score;
                bestTb = tb;
            }
        }
    }

    if (!bestTb) return false;
    claimedTextBoxIds.add(bestTb.id);

    bestTb.rotationDeg = rotationDeg;
    bestTb.rotation = rotationDeg;
    bestTb.transform = `rotate(${rotationDeg})`;

    if (Array.isArray(rotatedGroupStack) && rotatedGroupStack.length > 0) {
        const curW = Number(bestTb.widthMm) || widthMm;
        const curH = Number(bestTb.heightMm) || heightMm;
        const cxMm = (Number(bestTb.xMm) || 0) + curW / 2;
        const cyMm = (Number(bestTb.yMm) || 0) + curH / 2;
        const rotCenter = rotatePointThroughGroupStackMm(cxMm, cyMm, rotatedGroupStack, pageWidthEmu, pageHeightEmu);
        const newXMm = roundMetric(rotCenter.cxMm - curW / 2, 2);
        const newYMm = roundMetric(rotCenter.cyMm - curH / 2, 2);
        bestTb.xMm = newXMm;
        bestTb.yMm = newYMm;
        bestTb.xPt = roundMetric((newXMm * 72) / 25.4, 2);
        bestTb.yPt = roundMetric((newYMm * 72) / 25.4, 2);
        bestTb.left = roundMetric((newXMm * 96) / 25.4, 1);
        bestTb.top = roundMetric((newYMm * 96) / 25.4, 1);
    }

    return true;
}

/**
 * Extract signed 32-bit Escher adjust values (0x0147..0x0150) into the array format
 * expected by OpenPublisher's AutoShapes.fromMsospt(msospt, escherAdjusts).
 */
function extractEscherAdjusts(opts) {
    if (!opts || typeof opts !== 'object') return [];
    let maxIdx = -1;
    for (let a = 0; a < 10; a++) {
        if (opts[0x0147 + a] !== undefined) maxIdx = a;
    }
    if (maxIdx < 0) return [];
    const out = [];
    for (let a = 0; a <= maxIdx; a++) {
        const raw = opts[0x0147 + a];
        out.push(raw !== undefined ? (raw | 0) : null);
    }
    return out;
}

/**
 * Strict eligibility guard for MS-ODRAW AutoShape preset live-handle metadata.
 */
function isEligibleAutoShapePreset({ msospt, hasCustomVerts, opts }) {
    if (!Number.isInteger(msospt) || msospt <= 0) return false;
    if (msospt === 100 || msospt === 202 || msospt === 75) return false;
    if (msospt >= 136 && msospt <= 175) return false;
    if (hasCustomVerts) return false;
    if (opts && opts[0x0104] !== undefined) return false;
    if (opts && opts[0x0180] === 3) return false;
    return true;
}

function normalizeColorForTagMatch(val) {
    if (!val || typeof val !== 'string') return '';
    const trimmed = val.trim().toLowerCase();
    if (!trimmed || trimmed === 'none' || trimmed === 'solid' || trimmed === 'gradient') return '';
    return trimmed;
}

/**
 * Strictly additive tagging of existing ODG shapes with MS-ODRAW msospt and escherAdjusts.
 * Never alters geometry, path data, styling, rotation, or zIndex.
 */
function tagExistingOdgShapePresetMeta({
    odgPage,
    candBox,
    rotationDeg,
    localRotationDeg,
    msospt,
    escherAdjusts,
    fillColor,
    stroke,
    claimedPresetShapes
}) {
    if (!odgPage || !Array.isArray(odgPage.shapes) || odgPage.shapes.length === 0 || !candBox) {
        return false;
    }

    const targetBoxes = [candBox];
    if (Math.abs(rotationDeg) > 0.05) {
        targetBoxes.push(computeRotatedAabb(candBox.x, candBox.y, candBox.w, candBox.h, rotationDeg));
    }
    const swapRotMod = (((localRotationDeg !== undefined ? localRotationDeg : rotationDeg) % 360) + 360) % 360;
    if ((swapRotMod >= 45 && swapRotMod < 135) || (swapRotMod >= 225 && swapRotMod < 315)) {
        const cx = candBox.x + candBox.w / 2;
        const cy = candBox.y + candBox.h / 2;
        const preSwapBox = {
            x: cx - candBox.h / 2,
            y: cy - candBox.w / 2,
            w: candBox.h,
            h: candBox.w
        };
        targetBoxes.push(preSwapBox);
        if (Math.abs(rotationDeg) > 0.05) {
            targetBoxes.push(computeRotatedAabb(preSwapBox.x, preSwapBox.y, preSwapBox.w, preSwapBox.h, rotationDeg));
        }
    }

    const targetFill = normalizeColorForTagMatch(fillColor);
    const targetStroke = normalizeColorForTagMatch(stroke);
    const matches = [];

    for (const shp of odgPage.shapes) {
        if (!shp || typeof shp !== 'object') continue;
        if (claimedPresetShapes && claimedPresetShapes.has(shp)) continue;
        if (shp.msospt != null) continue;
        if (shp.recoveredFromPub || shp.degeneratePath || shp.offCanvasRunaway) continue;
        if (shp.type === 'compositeSvg' || shp.type === 'group' || shp.type === 'line') continue;
        if ((Array.isArray(shp.children) && shp.children.length > 1) || (Array.isArray(shp.subpaths) && shp.subpaths.length > 1)) continue;
        if (
            shp.fill === 'bitmap' ||
            shp.fillType === 'bitmap' ||
            shp.bitmapFill ||
            shp.imageHref ||
            shp.clipPolygon ||
            shp.isCustomPath ||
            shp.hasCustomVertices
        ) {
            continue;
        }

        const shpBox = getElementBox(shp);
        if (!shpBox) continue;

        let bestBoxScore = -Infinity;
        for (const tBox of targetBoxes) {
            const maxW = Math.max(tBox.w, shpBox.w);
            const maxH = Math.max(tBox.h, shpBox.h);
            const dx = Math.abs((tBox.x + tBox.w / 2) - (shpBox.x + shpBox.w / 2));
            const dy = Math.abs((tBox.y + tBox.h / 2) - (shpBox.y + shpBox.h / 2));
            const dw = Math.abs(tBox.w - shpBox.w);
            const dh = Math.abs(tBox.h - shpBox.h);
            const iou = computeBoxIoU(tBox, shpBox);
            const tightGeo = (
                dx <= Math.max(5, 0.05 * maxW) &&
                dy <= Math.max(5, 0.05 * maxH) &&
                dw <= Math.max(6, 0.08 * maxW) &&
                dh <= Math.max(6, 0.08 * maxH)
            );
            if (!tightGeo && iou < 0.85) continue;

            const score = iou - (dx / Math.max(1, maxW) + dy / Math.max(1, maxH)) * 0.25;
            if (score > bestBoxScore) bestBoxScore = score;
        }

        if (bestBoxScore === -Infinity) continue;

        let colorMatchCount = 0;
        const shpFill = normalizeColorForTagMatch(shp.fillColor || shp.fill);
        const shpStroke = normalizeColorForTagMatch(shp.strokeColor || shp.stroke);
        if (targetFill && shpFill && targetFill === shpFill) colorMatchCount++;
        if (targetStroke && shpStroke && targetStroke === shpStroke) colorMatchCount++;

        matches.push({ shp, colorMatchCount, score: bestBoxScore });
    }

    if (matches.length === 0) return false;

    matches.sort((a, b) => {
        if (b.colorMatchCount !== a.colorMatchCount) return b.colorMatchCount - a.colorMatchCount;
        return b.score - a.score;
    });

    if (
        matches.length > 1 &&
        matches[0].colorMatchCount === matches[1].colorMatchCount &&
        Math.abs(matches[0].score - matches[1].score) < 0.05
    ) {
        return false;
    }

    const winner = matches[0].shp;
    winner.msospt = msospt;
    winner.escherAdjusts = escherAdjusts;
    if (claimedPresetShapes) claimedPresetShapes.add(winner);
    return true;
}

// =============================================================================
// Main Export: patchOdgShapesFromPub(pubFilePath, odgData)
// =============================================================================

function patchOdgShapesFromPub(pubFilePath, odgData) {
    const result = {
        sidecarStatus: 'skipped',
        shapesFound: 0,
        shapesRecovered: 0,
        degeneratePathsReplaced: 0,
        wordArtRecovered: 0,
        wordArtStubsRemoved: 0,
        brokenCalloutStubsRemoved: 0,
        gradientsPatched: 0,
        shadowsPatched: 0,
        bitmapFillsPatched: 0,
        textBoxRotationsPatched: 0,
        presetMetaTagged: 0,
        twoPageSpread: false,
        unhandledDroppedMsospt: [],
        error: null
    };

    try {
        if (!CFB) {
            result.error = 'cfb dependency is unavailable';
            return result;
        }
        if (!pubFilePath || !odgData || !Array.isArray(odgData.structuredPages) || odgData.structuredPages.length === 0) {
            result.error = 'Missing .pub path or ODG structuredPages';
            return result;
        }
        if (!fs.existsSync(pubFilePath)) {
            result.error = 'Source .pub file not found';
            return result;
        }

        const fileBuf = fs.readFileSync(pubFilePath);
        if (!fileBuf || fileBuf.length < 512) {
            result.error = 'Source .pub file is empty or invalid';
            return result;
        }

        const cfb = CFB.read(fileBuf, { type: 'buffer' });
        const contentsBuf = readCfbStream(cfb, 'Contents');
        if (!contentsBuf) {
            odgData.twoPageSpread = false;
            odgData.coverPageAlone = true;
            result.error = 'Missing Contents stream in .pub container';
            return result;
        }

        const chunks = parseContentsChunks(contentsBuf);
        if (chunks.length === 0) {
            odgData.twoPageSpread = false;
            odgData.coverPageAlone = true;
            result.error = 'No readable Publisher Contents chunks';
            return result;
        }

        // Detect Two-Page Spread (doc[0x0b]) before Escher checks so pure-text spread publications still report it.
        const docChunk = chunks.find((c) => c.type === 0x0044);
        let hasDocSpreadFlag = false;
        if (docChunk) {
            try {
                const parsedDoc = readChunkBody(contentsBuf, docChunk);
                const docFields = parsedDoc && parsedDoc.fields ? parsedDoc.fields : null;
                hasDocSpreadFlag = Boolean(docFields && docFields[0x0b] === true);
            } catch (_) {
                hasDocSpreadFlag = false;
            }
        }
        const pageCount = Array.isArray(odgData && odgData.structuredPages) ? odgData.structuredPages.length : 0;
        const twoPageSpread = Boolean(hasDocSpreadFlag && pageCount >= 2);
        odgData.twoPageSpread = twoPageSpread;
        odgData.coverPageAlone = true;
        result.twoPageSpread = twoPageSpread;

        const escherBuf = readCfbStream(cfb, 'EscherStm');
        if (!escherBuf) {
            result.error = 'Missing EscherStm stream in .pub container';
            return result;
        }

        const chunkById = new Map(chunks.map((c) => [c.id, c]));
        const schemeColors = extractSchemeColors(contentsBuf, chunks);
        const visiblePageIds = extractVisiblePageIds(contentsBuf, chunks, odgData.structuredPages.length);
        const pageIdToIndex = new Map();
        for (let i = 0; i < visiblePageIds.length && i < odgData.structuredPages.length; i++) {
            pageIdToIndex.set(visiblePageIds[i], i);
        }

        const escherShapes = collectEscherShapes(escherBuf);
        const existingBoxesPerPage = odgData.structuredPages.map((p) => collectExistingPageBoxes(p));
        const claimedDegeneratePerPage = odgData.structuredPages.map(() => new Set());
        const claimedBitmapImageIdsPerPage = odgData.structuredPages.map(() => new Set());
        const claimedTextBoxIdsPerPage = odgData.structuredPages.map(() => new Set());
        const claimedPresetShapesPerPage = odgData.structuredPages.map(() => new Set());

        for (const rec of escherShapes) {
            const { msospt, spid, flags, resolvedRect, groupRotationDeg, rotatedGroupStack, opts, complexOpts, clientDataFields } = rec;
            if (msospt === null || spid === null) continue;
            if ((flags & 0x0001) !== 0) continue; // fGroup
            if ((flags & 0x0004) !== 0) continue; // fPatriarch
            if ((flags & 0x0400) !== 0) continue; // fBackground
            const hasCustomVerts = Boolean(complexOpts && complexOpts[0x0145] && complexOpts[0x0145].length >= 6);
            const isRotatedTextBoxCand = msospt === 202;
            const isPictureFrameCand = msospt === 75;
            if (SKIP_MSOSPT_IDS.has(msospt) && !(msospt === 0 && hasCustomVerts) && !isRotatedTextBoxCand && !isPictureFrameCand) continue;

            // Skip hidden shapes (fUsefHidden 0x00020000 + fHidden 0x00000002)
            const hiddenOpt = opts[0x03bf] || 0;
            if ((hiddenOpt & 0x00020002) === 0x00020002) continue;

            // Resolve owning page via ClientData (0xF011) -> Contents parentId chain
            if (!clientDataFields) continue;
            const chunkId = clientDataFields[0x01] !== undefined ? clientDataFields[0x01] : clientDataFields[0x02];
            if (chunkId === undefined) continue;

            let curChunk = chunkById.get(chunkId);
            let isTableDescendant = false;
            let pageId = null;
            let hops = 0;
            while (curChunk && hops < 12) {
                if (curChunk.type === 0x0010) {
                    isTableDescendant = true;
                    break;
                }
                if (curChunk.type === 0x0043) {
                    pageId = curChunk.id;
                    break;
                }
                curChunk = chunkById.get(curChunk.parentId);
                hops++;
            }
            if (isTableDescendant || pageId === null) continue;

            const pageIdx = pageIdToIndex.get(pageId);
            if (pageIdx === undefined) continue;
            const odgPage = odgData.structuredPages[pageIdx];
            if (!odgPage) continue;

            const hasUnclaimedDegenerate = Array.isArray(odgPage.shapes) && odgPage.shapes.some(
                (s) => s && (s.degeneratePath || s.offCanvasRunaway) && !claimedDegeneratePerPage[pageIdx].has(s.id)
            );
            if (msospt === 0 && !hasUnclaimedDegenerate) continue;

            if (!resolvedRect || resolvedRect.length !== 4) continue;
            const [leftEmu, topEmu, rightEmu, bottomEmu] = resolvedRect;
            const pageWidthEmu = ((odgPage.widthMm || 210) / 25.4) * EMU_PER_INCH;
            const pageHeightEmu = ((odgPage.heightMm || 297) / 25.4) * EMU_PER_INCH;

            const rawX = (leftEmu + pageWidthEmu / 2) / EMU_PER_PX;
            const rawY = (topEmu + pageHeightEmu / 2) / EMU_PER_PX;
            const rawW = (rightEmu - leftEmu) / EMU_PER_PX;
            const rawH = (bottomEmu - topEmu) / EMU_PER_PX;

            if (!Number.isFinite(rawW) || !Number.isFinite(rawH) || rawW < 2 || rawH < 2) continue;

            const xPx = roundMetric(rawX, 2);
            const yPx = roundMetric(rawY, 2);
            const wPx = roundMetric(rawW, 2);
            const hPx = roundMetric(rawH, 2);
            const localRotationDeg = opts[0x0004] !== undefined
                ? ((opts[0x0004] | 0) / 65536)
                : 0;
            const rotationDeg = normalizeRotationDeg(localRotationDeg + (groupRotationDeg || 0));

            if (msospt === 202) {
                if (patchTextBoxRotationFromEscher({
                    odgPage,
                    rectEmu: resolvedRect,
                    rotationDeg,
                    rotatedGroupStack,
                    pageWidthEmu,
                    pageHeightEmu,
                    claimedTextBoxIds: claimedTextBoxIdsPerPage[pageIdx]
                })) {
                    result.textBoxRotationsPatched++;
                }
                continue;
            }

            if (opts[0x0104] !== undefined || msospt === 75) {
                if (patchBitmapFillImageFromEscher({
                    odgData,
                    odgPage,
                    pageIdx,
                    spid,
                    msospt,
                    rectEmu: resolvedRect,
                    wPx,
                    hPx,
                    rotationDeg,
                    rotatedGroupStack,
                    pageWidthEmu,
                    pageHeightEmu,
                    opts,
                    claimedImageIds: claimedBitmapImageIdsPerPage[pageIdx]
                })) {
                    result.bitmapFillsPatched++;
                    existingBoxesPerPage[pageIdx] = collectExistingPageBoxes(odgPage);
                    continue;
                }
                if (msospt === 75) continue;
            }

            // Recover WordArt (msospt 136-175) as native editable text-boxes and remove empty LO guide stubs
            if (msospt >= 136 && msospt <= 175) {
                const waRes = recoverWordArtTextBox({
                    odgPage,
                    pageIdx,
                    spid,
                    msospt,
                    rectEmu: resolvedRect,
                    xPx,
                    yPx,
                    wPx,
                    hPx,
                    rotationDeg,
                    pageWidthEmu,
                    pageHeightEmu,
                    opts,
                    complexOpts,
                    schemeColors
                });
                if (waRes.stubsRemoved > 0) {
                    result.wordArtStubsRemoved += waRes.stubsRemoved;
                    existingBoxesPerPage[pageIdx] = collectExistingPageBoxes(odgPage);
                } else if (waRes.recovered) {
                    existingBoxesPerPage[pageIdx] = collectExistingPageBoxes(odgPage);
                }
                if (waRes.recovered) {
                    result.wordArtRecovered++;
                }
                continue;
            }

            // Skip picture/bitmap filled frames (handled as images)
            if (opts[0x0180] === 3) continue;

            const candBox = { x: xPx, y: yPx, w: wPx, h: hPx, type: 'path' };

            // Patch binary gradient stop colors onto matching existing ODG gradient shapes
            if (patchShapeGradientFromEscher({ odgPage, candBox, opts, complexOpts, schemeColors })) {
                result.gradientsPatched++;
            }

            const extractedShadow = extractEscherShapeShadow(opts, complexOpts, schemeColors);
            if (extractedShadow && patchShapeShadowFromEscher({ odgPage, candBox, shadow: extractedShadow })) {
                result.shadowsPatched++;
            }

            // Style resolution
            const fillBool = opts[0x01bf] || 0;
            const hasUseFilled = Boolean(fillBool & 0x00100000);
            const isFilled = hasUseFilled ? Boolean(fillBool & 0x00000010) : (opts[0x0181] !== undefined);
            const fillColor = isFilled ? (resolveEscherColor(opts[0x0181], schemeColors) || '#FFFFFF') : 'none';

            const lineBool = opts[0x01ff] || 0;
            const hasUseLine = Boolean(lineBool & 0x00080000);
            const hasLine = hasUseLine ? Boolean(lineBool & 0x00000008) : true;
            const resolvedLineColor = hasLine ? (resolveEscherColor(opts[0x01c0], schemeColors) || '#000000') : 'none';
            const lineWidthEmu = opts[0x01cb] !== undefined ? (opts[0x01cb] >>> 0) : EMU_PER_PX;
            const strokeWidthPx = (hasLine && resolvedLineColor !== 'none' && lineWidthEmu > 0)
                ? roundMetric(lineWidthEmu / EMU_PER_PX, 2)
                : 0;
            const stroke = strokeWidthPx > 0 ? resolvedLineColor : 'none';

            if (fillColor === 'none' && stroke === 'none') continue;

            result.shapesFound++;

            const rawOpacity = opts[0x0182];
            const opacity = rawOpacity !== undefined
                ? roundMetric(clamp((rawOpacity >>> 0) / 65536, 0, 1), 3)
                : 1;
            const flipH = Boolean(flags & 0x0040);
            const flipV = Boolean(flags & 0x0080);
            const eligiblePreset = isEligibleAutoShapePreset({ msospt, hasCustomVerts, opts });
            const escherAdjusts = eligiblePreset ? extractEscherAdjusts(opts) : null;

            const buildShapeGeometry = () => {
                if (hasCustomVerts) {
                    const customGeom = buildCustomEscherGeometry({
                        opts,
                        complexOpts,
                        anchorBoxPx: candBox,
                        flipH,
                        flipV,
                        rotationDeg,
                        localRotDeg: localRotationDeg
                    });
                    if (customGeom) {
                        return {
                            d: customGeom.d,
                            viewBox: customGeom.viewBox,
                            boxPx: customGeom.boxPx,
                            rotationDeg: customGeom.rotationDeg,
                            msosptName: msospt === 0 ? 'Freeform' : `CustomShape${msospt}`
                        };
                    }
                }
                const generator = SHAPE_GENERATORS[msospt];
                if (!generator) return null;
                const adjusts = [];
                for (let a = 0; a < 10; a++) {
                    const rawAdj = opts[0x0147 + a];
                    adjusts.push(rawAdj !== undefined ? (rawAdj | 0) : undefined);
                }
                const rawPathD = generator.build(adjusts, fillColor !== 'none');
                const svgD = transformSvgPath(rawPathD, flipH, flipV);
                if (!svgD || !svgD.trim()) return null;
                return {
                    d: svgD.trim(),
                    viewBox: [0, 0, VIEWBOX_SIZE, VIEWBOX_SIZE],
                    boxPx: candBox,
                    rotationDeg,
                    msosptName: generator.name
                };
            };

            if (hasUnclaimedDegenerate) {
                const rotAnchorBoxPx = computeRotatedAabb(xPx, yPx, wPx, hPx, rotationDeg);
                const degenTarget = findMatchingDegenerateShape(odgPage, claimedDegeneratePerPage[pageIdx], {
                    fillColor,
                    stroke,
                    anchorBoxPx: candBox,
                    rotAnchorBoxPx
                });
                if (degenTarget) {
                    const rebuilt = buildShapeGeometry();
                    if (rebuilt) {
                        const pageWpx = roundMetric(pageWidthEmu / EMU_PER_PX, 2);
                        const pageHpx = roundMetric(pageHeightEmu / EMU_PER_PX, 2);
                        const b = rebuilt.boxPx;
                        const overlapsPage = (b.x + b.w) > 0 && b.x < pageWpx && (b.y + b.h) > 0 && b.y < pageHpx;
                        if (overlapsPage) {
                            const pxToMm = 25.4 / 96;
                            const pxToPt = 72 / 96;
                            degenTarget.xMm = roundMetric(b.x * pxToMm, 2);
                            degenTarget.yMm = roundMetric(b.y * pxToMm, 2);
                            degenTarget.widthMm = roundMetric(b.w * pxToMm, 2);
                            degenTarget.heightMm = roundMetric(b.h * pxToMm, 2);
                            degenTarget.xPt = roundMetric(b.x * pxToPt, 2);
                            degenTarget.yPt = roundMetric(b.y * pxToPt, 2);
                            degenTarget.widthPt = roundMetric(b.w * pxToPt, 2);
                            degenTarget.heightPt = roundMetric(b.h * pxToPt, 2);
                            degenTarget.left = b.x;
                            degenTarget.top = b.y;
                            degenTarget.x = b.x;
                            degenTarget.y = b.y;
                            degenTarget.width = b.w;
                            degenTarget.height = b.h;
                            degenTarget.w = b.w;
                            degenTarget.h = b.h;
                            degenTarget.rotationDeg = rebuilt.rotationDeg;
                            degenTarget.rotation = rebuilt.rotationDeg;
                            degenTarget.transform = rebuilt.rotationDeg ? `rotate(${rebuilt.rotationDeg})` : null;
                            degenTarget.viewBox = rebuilt.viewBox;
                            degenTarget.d = rebuilt.d;
                            degenTarget.fill = fillColor;
                            degenTarget.fillGradient = null;
                            degenTarget.stroke = stroke;
                            degenTarget.strokeWidth = strokeWidthPx;
                            degenTarget.opacity = opacity;
                            degenTarget.recoveredFromPub = true;
                            degenTarget.degeneratePathReplaced = true;
                            degenTarget.msosptName = rebuilt.msosptName;
                            if (eligiblePreset) {
                                degenTarget.msospt = msospt;
                                degenTarget.escherAdjusts = escherAdjusts;
                                result.presetMetaTagged++;
                            } else {
                                delete degenTarget.msospt;
                                delete degenTarget.escherAdjusts;
                                degenTarget.isCustomPath = true;
                            }
                            delete degenTarget.degeneratePath;
                            delete degenTarget.offCanvasRunaway;
                            if (extractedShadow) {
                                degenTarget.shadow = extractedShadow;
                                degenTarget.shadowPatchedFromPub = true;
                                result.shadowsPatched++;
                            }
                            claimedDegeneratePerPage[pageIdx].add(degenTarget.id);
                            existingBoxesPerPage[pageIdx].push({ x: b.x, y: b.y, w: b.w, h: b.h, type: 'path' });
                            result.degeneratePathsReplaced++;
                            result.shapesRecovered++;
                            continue;
                        }
                    }
                }
            }

            if (msospt === 0) continue;

            if (isDuplicateBoundingBox(candBox, existingBoxesPerPage[pageIdx], msospt, rotationDeg)) {
                if (eligiblePreset && tagExistingOdgShapePresetMeta({
                    odgPage,
                    candBox,
                    rotationDeg,
                    localRotationDeg,
                    msospt,
                    escherAdjusts,
                    fillColor,
                    stroke,
                    claimedPresetShapes: claimedPresetShapesPerPage[pageIdx]
                })) {
                    result.presetMetaTagged++;
                }
                continue;
            }

            const rebuilt = buildShapeGeometry();
            if (!rebuilt) {
                result.unhandledDroppedMsospt.push({ pageIndex: pageIdx, spid, msospt });
                continue;
            }
            if (rebuilt.boxPx !== candBox && isDuplicateBoundingBox(rebuilt.boxPx, existingBoxesPerPage[pageIdx], msospt, rebuilt.rotationDeg)) {
                if (eligiblePreset && tagExistingOdgShapePresetMeta({
                    odgPage,
                    candBox: rebuilt.boxPx,
                    rotationDeg: rebuilt.rotationDeg,
                    localRotationDeg,
                    msospt,
                    escherAdjusts,
                    fillColor,
                    stroke,
                    claimedPresetShapes: claimedPresetShapesPerPage[pageIdx]
                })) {
                    result.presetMetaTagged++;
                }
                continue;
            }

            const pxToMm = 25.4 / 96;
            const pxToPt = 72 / 96;
            const b = rebuilt.boxPx;
            const xMm = roundMetric(b.x * pxToMm, 2);
            const yMm = roundMetric(b.y * pxToMm, 2);
            const widthMm = roundMetric(b.w * pxToMm, 2);
            const heightMm = roundMetric(b.h * pxToMm, 2);
            const xPt = roundMetric(b.x * pxToPt, 2);
            const yPt = roundMetric(b.y * pxToPt, 2);
            const widthPt = roundMetric(b.w * pxToPt, 2);
            const heightPt = roundMetric(b.h * pxToPt, 2);

            if (!Array.isArray(odgPage.shapes)) odgPage.shapes = [];

            // Remove LibreOffice's broken, left-shifted callout path stub (e.g. shp_0_33) when recovering CustomShape
            if ((msospt === 100 || String(rebuilt.msosptName || '').startsWith('CustomShape')) && fillColor !== 'none') {
                const targetFillNorm = String(fillColor).trim().toLowerCase();
                const prunedIds = new Set();
                odgPage.shapes = odgPage.shapes.filter((ex) => {
                    if (!ex || ex.type !== 'path' || ex.recoveredFromPub || ex.degeneratePath) return true;
                    const exFillNorm = String(ex.fill || ex.fillColor || '').trim().toLowerCase();
                    if (exFillNorm !== targetFillNorm) return true;
                    const exW = Number(ex.widthMm);
                    const exH = Number(ex.heightMm);
                    const exY = Number(ex.yMm);
                    if (!Number.isFinite(exW) || !Number.isFinite(exH) || !Number.isFinite(exY) || exW <= 0 || exH <= 0) return true;
                    const wDiff = Math.abs(exW - widthMm) / Math.max(exW, widthMm);
                    const hDiff = Math.abs(exH - heightMm) / Math.max(exH, heightMm);
                    const yOverlaps = exY < yMm + heightMm && exY + exH > yMm;
                    const hasDisconnectedM = typeof ex.d === 'string' && /^\s*M\s*[+-]?\d[\d.,\s+-]*M/i.test(ex.d);
                    if (wDiff <= 0.15 && hDiff <= 0.35 && yOverlaps && hasDisconnectedM) {
                        if (ex.id) prunedIds.add(ex.id);
                        result.brokenCalloutStubsRemoved++;
                        return false;
                    }
                    return true;
                });
                if (prunedIds.size > 0) {
                    existingBoxesPerPage[pageIdx] = collectExistingPageBoxes(odgPage);
                }
            }

            const maxZ = odgPage.shapes.reduce((mx, s) => Math.max(mx, Number(s && s.zIndex) || 0), 0);
            const overlapTextZ = findOverlappingTextBox(b, existingBoxesPerPage[pageIdx]);
            const zIndex = overlapTextZ !== null
                ? Math.max(0, roundMetric(overlapTextZ - 0.1, 2))
                : Math.max(maxZ + 1, odgPage.shapes.length + 1);

            const newShape = {
                id: `pub_shp_${pageIdx}_${spid}`,
                type: 'path',
                xMm,
                yMm,
                widthMm,
                heightMm,
                xPt,
                yPt,
                widthPt,
                heightPt,
                left: b.x,
                top: b.y,
                x: b.x,
                y: b.y,
                width: b.w,
                height: b.h,
                w: b.w,
                h: b.h,
                rotationDeg: rebuilt.rotationDeg,
                rotation: rebuilt.rotationDeg,
                transform: rebuilt.rotationDeg ? `rotate(${rebuilt.rotationDeg})` : null,
                viewBox: rebuilt.viewBox,
                d: rebuilt.d,
                fill: fillColor,
                fillGradient: null,
                stroke,
                strokeWidth: strokeWidthPx,
                opacity,
                zIndex,
                recoveredFromPub: true,
                msosptName: rebuilt.msosptName
            };
            if (eligiblePreset) {
                newShape.msospt = msospt;
                newShape.escherAdjusts = escherAdjusts;
                result.presetMetaTagged++;
            } else {
                newShape.isCustomPath = true;
            }
            if (extractedShadow) {
                newShape.shadow = extractedShadow;
                newShape.shadowPatchedFromPub = true;
                result.shadowsPatched++;
            }
            odgPage.shapes.push(newShape);

            existingBoxesPerPage[pageIdx].push({ x: b.x, y: b.y, w: b.w, h: b.h, type: 'path' });
            result.shapesRecovered++;
        }

        if (result.unhandledDroppedMsospt.length > 0) {
            const summary = summarizeUnhandledMsospt(result.unhandledDroppedMsospt);
            result.unhandledDroppedMsosptCounts = summary.counts;
            console.warn(summary.message);
        }

        result.sidecarStatus = 'ok';
        return result;
    } catch (err) {
        result.sidecarStatus = 'error';
        result.error = err && err.message ? err.message : String(err);
        return result;
    }
}

/**
 * Group unhandled dropped msospt instances by shape ID for compact per-job logging.
 */
function summarizeUnhandledMsospt(entries) {
    const counts = {};
    const list = Array.isArray(entries) ? entries : [];
    for (const item of list) {
        if (!item || item.msospt === undefined || item.msospt === null) continue;
        const key = String(item.msospt);
        counts[key] = (counts[key] || 0) + 1;
    }
    const sorted = Object.entries(counts).sort((a, b) => {
        if (b[1] !== a[1]) return b[1] - a[1];
        return Number(a[0]) - Number(b[0]);
    });
    const parts = sorted.map(([id, cnt]) => `msospt=${id} x${cnt}`);
    const message = `[pub-shape-sidecar] Unhandled dropped msospt summary (${list.length} shapes): ${parts.join(', ')}`;
    return { total: list.length, counts, message };
}

module.exports = {
    patchOdgShapesFromPub,
    extractVisiblePageIds,
    parseContentsChunks,
    buildCustomEscherGeometry,
    summarizeUnhandledMsospt,
    extractEscherAdjusts,
    isEligibleAutoShapePreset,
    SHAPE_GENERATORS
};
