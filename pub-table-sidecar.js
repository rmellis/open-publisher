/**
 * Original OpenPublisher GNU GPL v2 module for modern Microsoft Publisher 2000+
 * (0x2C) / MS-ODRAW EscherStm table extraction (independent of alosslessdev/mspub-file-format).
 */

const fs = require('fs');

let CFB = null;
try {
    CFB = require('cfb');
} catch (_) {
    CFB = null;
}

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const EMPTY_VALUE_RE = /^(?:none|transparent)$/i;
const EMU_PER_POINT = 12700;
const DEFAULT_BORDER_EMU = 9525; // 0.75pt default when MS Publisher omits lineWidth
const MAX_CHUNKS = 50000;
const MAX_ESCHER_RECORDS = 100000;
const MAX_CELLS = 50000;

function isExplicitNoneBorder(val) {
    return typeof val === 'string' && /^none$/i.test(val.trim());
}

function isVisibleBorder(val) {
    if (val === undefined || val === null) return false;
    const s = String(val).trim();
    return s.length > 0 && !EMPTY_VALUE_RE.test(s);
}

function isUnsetBorderProp(val) {
    return val === undefined || val === null || String(val).trim() === '';
}

function computeTableBorderless(rows, options = {}) {
    if (!Array.isArray(rows) || rows.length === 0) return false;
    const allowAllUnset = Boolean(options && options.allowAllUnset);
    let cellCount = 0;
    for (const row of rows) {
        const cells = row && Array.isArray(row.cells) ? row.cells : [];
        for (const cell of cells) {
            if (!cell || typeof cell !== 'object') continue;
            cellCount++;
            const allVals = [cell.borderTop, cell.borderRight, cell.borderBottom, cell.borderLeft, cell.border];
            if (allVals.some((v) => isVisibleBorder(v))) {
                return false;
            }
            const fourSides = [cell.borderTop, cell.borderRight, cell.borderBottom, cell.borderLeft];
            if (!fourSides.every((v) => isExplicitNoneBorder(v) || (allowAllUnset && isUnsetBorderProp(v)))) {
                return false;
            }
        }
    }
    return cellCount > 0;
}

function normalizeUnsetBordersToNone(rows) {
    if (!Array.isArray(rows)) return;
    for (const row of rows) {
        const cells = row && Array.isArray(row.cells) ? row.cells : [];
        for (const cell of cells) {
            if (!cell || typeof cell !== 'object') continue;
            for (const prop of ['border', 'borderTop', 'borderRight', 'borderBottom', 'borderLeft']) {
                if (isUnsetBorderProp(cell[prop])) {
                    cell[prop] = 'none';
                }
            }
        }
    }
}

function allCellsHaveBackground(rows) {
    if (!Array.isArray(rows) || rows.length === 0) return false;
    let count = 0;
    for (const row of rows) {
        const cells = row && Array.isArray(row.cells) ? row.cells : [];
        for (const cell of cells) {
            if (!cell || typeof cell !== 'object') continue;
            count++;
            if (typeof cell.backgroundColor !== 'string' || !cell.backgroundColor.trim()) {
                return false;
            }
        }
    }
    return count > 0;
}

/**
 * Formats RGB channels into a strict uppercase #RRGGBB CSS hex string.
 * @param {number} r
 * @param {number} g
 * @param {number} b
 * @returns {string}
 */
function toStrictHex(r, g, b) {
    const clamp = (n) => Math.max(0, Math.min(255, Math.round(n)));
    return '#' + [clamp(r), clamp(g), clamp(b)]
        .map((ch) => ch.toString(16).padStart(2, '0').toUpperCase())
        .join('');
}

/**
 * Reads a CFB stream by exact name or case-insensitive basename fallback.
 * @param {object} container
 * @param {string} targetName
 * @returns {Buffer|null}
 */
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

/**
 * Skips one MS Publisher structured record starting after its 2-byte (fid, dtype) header.
 * Returns { value, nextOffset, rawStart, rawEnd } or null if truncated/unknown.
 * @param {Buffer} buf
 * @param {number} dtype
 * @param {number} pos
 * @param {number} end
 * @returns {object|null}
 */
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

/**
 * Parses a flat MS Publisher (fid, dtype, val) record sequence into a map of field IDs.
 * @param {Buffer} buf
 * @param {number} start
 * @param {number} end
 * @returns {object}
 */
function parsePubFields(buf, start, end) {
    const fields = {};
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
        }
        pos = parsed.nextOffset;
    }
    return fields;
}

/**
 * Parses the Contents trailer directory to extract chunks keyed by their canonical object ID.
 * Pub 2000+ stores the trailer offset at +0x1A and sequentially numbers every slot from 0 in field 0x03.
 * @param {Buffer} buf
 * @returns {Array<object>}
 */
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
            const entryFields = parsePubFields(buf, sp + 6, sp + 2 + entryLen);
            chunks.push({
                id: seq,
                type: entryFields[0x02] || 0,
                offset: entryFields[0x04] || 0,
                parentId: entryFields[0x05] || 0
            });
            sp += 2 + entryLen;
            seq++;
            continue;
        }
        break;
    }
    return chunks;
}

/**
 * Extracts the document's scheme color palette from Contents chunk type 0x005C.
 * Palette bytes inside 0x005C are stored in [R, G, B, 0x00] order; index 0 is black and index 7 is white.
 * @param {Buffer} buf
 * @param {Array<object>} chunks
 * @returns {Array<string>}
 */
function extractSchemeColors(buf, chunks) {
    const scheme = ['#000000', null, null, null, null, null, null, '#FFFFFF'];
    const paletteChunk = chunks.find((c) => c.type === 0x005c && c.offset >= 0 && c.offset + 4 <= buf.length);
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
            const subFields = parsePubFields(buf, cp + 6, cp + 2 + entryLen);
            if (subFields[0x01] !== undefined) {
                const rawVal = subFields[0x01] >>> 0;
                const r = rawVal & 0xff;
                const g = (rawVal >>> 8) & 0xff;
                const b = (rawVal >>> 16) & 0xff;
                scheme[idx] = toStrictHex(r, g, b);
            }
            cp += 2 + entryLen;
            idx++;
            continue;
        }
        break;
    }
    return scheme;
}

/**
 * Extracts table dimensions and chunk IDs from Contents chunks of type 0x0010.
 * @param {Buffer} buf
 * @param {Array<object>} chunks
 * @returns {Array<object>}
 */
function extractPubTablesMeta(buf, chunks) {
    const tables = [];
    for (const chunk of chunks) {
        if (chunk.type !== 0x0010) continue;
        if (chunk.offset < 0x40 || chunk.offset + 4 > buf.length) continue;
        const len = buf.readUInt32LE(chunk.offset);
        if (len < 8 || chunk.offset + len > buf.length) continue;
        const fields = parsePubFields(buf, chunk.offset + 4, chunk.offset + len);
        const rowCount = Number(fields[0x66]) || 0;
        const colCount = Number(fields[0x67]) || 0;
        if (rowCount > 0 && colCount > 0 && rowCount * colCount <= MAX_CELLS) {
            tables.push({
                tableId: chunk.id,
                rowCount,
                colCount
            });
        }
    }
    return tables;
}

/**
 * Resolves an Escher COLORREF dword (direct 0x00BBGGRR or 0x080000NN scheme index) to #RRGGBB.
 * @param {number|undefined} colorRef
 * @param {Array<string>} schemeColors
 * @returns {string|null}
 */
function resolveEscherColor(colorRef, schemeColors) {
    if (colorRef === undefined || colorRef === null) return null;
    const val = colorRef >>> 0;
    const flag = (val >>> 24) & 0xff;
    if (flag === 0x00) {
        const r = val & 0xff;
        const g = (val >>> 8) & 0xff;
        const b = (val >>> 16) & 0xff;
        return toStrictHex(r, g, b);
    }
    if (flag === 0x08) {
        const idx = val & 0xff;
        const mapped = schemeColors[idx];
        return mapped && HEX_COLOR_RE.test(mapped) ? mapped : null;
    }
    return null;
}

/**
 * Reads Office Art OPT properties (fbt 0xF00B / 0xF122) into a pid -> uint32 map.
 * @param {Buffer} buf
 * @param {number} count
 * @param {number} start
 * @param {number} end
 * @param {object} target
 */
function readEscherOptProperties(buf, count, start, end, target) {
    for (let i = 0; i < count && start + (i + 1) * 6 <= end; i++) {
        const opid = buf.readUInt16LE(start + i * 6);
        const pid = opid & 0x3fff;
        const val = buf.readUInt32LE(start + i * 6 + 2);
        target[pid] = val;
    }
}

/**
 * Parses EscherStm containers to collect table cell fill shapes and table border line segments.
 * Handles multiple page msofbtDgContainer (0xF002) streams separated by 4-byte headers.
 * @param {Buffer} escherBuf
 * @returns {Array<object>}
 */
function parseEscherTableShapes(escherBuf) {
    const shapes = [];
    if (!escherBuf || escherBuf.length < 8) return shapes;
    let recCounter = 0;

    function parseSpContainer(ds, de) {
        const opts = {};
        const secOpts = {};
        let clientData = null;
        let cp = ds;
        while (cp + 8 <= de && recCounter < MAX_ESCHER_RECORDS) {
            recCounter++;
            const cvi = escherBuf.readUInt16LE(cp);
            const cinst = (cvi >>> 4) & 0x0fff;
            const cfbt = escherBuf.readUInt16LE(cp + 2);
            const clen = escherBuf.readUInt32LE(cp + 4);
            const cds = cp + 8;
            const cde = Math.min(de, cds + clen);
            if (cde < cds) break;

            if (cfbt === 0xf00b) {
                readEscherOptProperties(escherBuf, cinst, cds, cde, opts);
            } else if (cfbt === 0xf122) {
                readEscherOptProperties(escherBuf, cinst, cds, cde, secOpts);
            } else if (cfbt === 0xf010 && cds + 4 <= cde) {
                const blockLen = escherBuf.readUInt32LE(cds);
                const blockEnd = Math.min(cde, cds + Math.max(4, blockLen));
                clientData = parsePubFields(escherBuf, cds + 4, blockEnd);
            }
            cp += 8 + clen;
        }
        if (clientData && clientData[0x02] !== undefined) {
            shapes.push({ opts, secOpts, clientData });
        }
    }

    function walkContainer(start, end, depth) {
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

            if (fbt === 0xf004) {
                parseSpContainer(ds, de);
            } else if (ver === 0x0f) {
                walkContainer(ds, de, depth + 1);
            }
            pos += 8 + len;
        }
    }

    let p0 = 0;
    while (p0 + 8 <= escherBuf.length && recCounter < MAX_ESCHER_RECORDS) {
        const vi = escherBuf.readUInt16LE(p0);
        const ver = vi & 0x0f;
        const fbt = escherBuf.readUInt16LE(p0 + 2);
        const len = escherBuf.readUInt32LE(p0 + 4);
        if (fbt >= 0xf000 && fbt <= 0xf1ff && (ver === 0x0f || ver <= 5) && p0 + 8 + len <= escherBuf.length) {
            walkContainer(p0, p0 + 8 + len, 0);
            p0 += 8 + len;
        } else {
            p0 += 4;
        }
    }

    return shapes;
}

/**
 * Evaluates an Escher fill shape to a strict #RRGGBB color when solid fill is enabled.
 * @param {object} shape
 * @param {Array<string>} schemeColors
 * @returns {string|null}
 */
function extractCellFillHex(shape, schemeColors) {
    const opts = shape.opts;
    const fillBool = opts[0x01bf];
    if (fillBool !== undefined) {
        const useFFilled = (fillBool & 0x00100000) !== 0;
        const fFilled = (fillBool & 0x00000010) !== 0;
        if (useFFilled && !fFilled) return null;
    }
    const fillType = opts[0x0180] !== undefined ? opts[0x0180] : 0;
    if (fillType !== 0) return null;

    const hex = resolveEscherColor(opts[0x0181], schemeColors);
    return hex && HEX_COLOR_RE.test(hex) ? hex : null;
}

/**
 * Evaluates a Publisher table border shape to { visible, widthPt, color, css } or null if undetermined.
 * Returns { visible: false, widthPt: 0, color: null, css: 'none' } when MS Publisher explicitly hides the border.
 * Publisher stores border segments either via stroke properties (0x01ff/0x01c0) or thin filled bars (0x01bf/0x0181) paired with 0x01cb width in EMUs.
 * @param {object} shape
 * @param {Array<string>} schemeColors
 * @returns {object|null}
 */
function extractBorderStyle(shape, schemeColors) {
    const opts = shape.opts;
    const lineBool = opts[0x01ff];
    const fillBool = opts[0x01bf];

    const hasUseLine = lineBool !== undefined && (lineBool & 0x00080000) !== 0;
    const fLine = lineBool !== undefined && (lineBool & 0x00000008) !== 0;
    const lineActive = hasUseLine ? fLine : false;

    const hasUseFill = fillBool !== undefined && (fillBool & 0x00100000) !== 0;
    const fFilled = fillBool !== undefined && (fillBool & 0x00000010) !== 0;
    const fillActive = hasUseFill ? fFilled : false;

    if ((hasUseLine || hasUseFill) && !lineActive && !fillActive) {
        return { visible: false, widthPt: 0, color: null, css: 'none' };
    }

    const rawEmu = opts[0x01cb];
    if (rawEmu !== undefined && rawEmu <= 0) {
        return { visible: false, widthPt: 0, color: null, css: 'none' };
    }

    let rawColor = null;
    if (lineActive && opts[0x01c0] !== undefined) {
        rawColor = opts[0x01c0];
    } else if (fillActive && opts[0x0181] !== undefined) {
        rawColor = opts[0x0181];
    } else if (!hasUseLine && !hasUseFill) {
        rawColor = opts[0x01c0] !== undefined ? opts[0x01c0] : opts[0x0181];
    } else if (lineActive) {
        rawColor = 0x08000000;
    } else {
        return null;
    }

    const color = resolveEscherColor(rawColor, schemeColors);
    if (!color || !HEX_COLOR_RE.test(color)) return null;

    const emu = rawEmu !== undefined ? rawEmu : DEFAULT_BORDER_EMU;
    if (emu <= 0) {
        return { visible: false, widthPt: 0, color: null, css: 'none' };
    }

    const widthPt = Math.round((emu / EMU_PER_POINT) * 100) / 100;
    if (widthPt <= 0) {
        return { visible: false, widthPt: 0, color: null, css: 'none' };
    }

    return {
        visible: true,
        widthPt,
        color,
        css: `${widthPt}pt solid ${color}`
    };
}

/**
 * Builds per-table cell fill maps and 4-sided border grids keyed by tableId.
 * @param {Array<object>} tablesMeta
 * @param {Array<object>} shapes
 * @param {Array<string>} schemeColors
 * @returns {Array<object>}
 */
function assemblePubTableData(tablesMeta, shapes, schemeColors) {
    const byId = new Map();
    const assembled = tablesMeta.map((meta) => {
        const entry = {
            tableId: meta.tableId,
            rowCount: meta.rowCount,
            colCount: meta.colCount,
            cellFills: new Map(),
            sideBorders: Array.from({ length: meta.rowCount }, () =>
                Array.from({ length: meta.colCount }, () => ({
                    top: null,
                    right: null,
                    bottom: null,
                    left: null
                }))
            )
        };
        byId.set(meta.tableId, entry);
        return entry;
    });

    for (const shape of shapes) {
        const cd = shape.clientData;
        const tbl = byId.get(cd[0x02]);
        if (!tbl) continue;

        const kind = cd[0x01];
        if (kind === undefined) {
            const cellIndex = cd[0x03] !== undefined ? Number(cd[0x03]) : 0;
            if (cellIndex < 0 || cellIndex >= tbl.rowCount * tbl.colCount) continue;
            const hex = extractCellFillHex(shape, schemeColors);
            if (hex) {
                tbl.cellFills.set(cellIndex, hex);
            }
            continue;
        }

        const border = extractBorderStyle(shape, schemeColors);
        if (!border) continue;

        if (kind === 1) {
            const rowB = cd[0x04] !== undefined ? Number(cd[0x04]) : 0;
            const colStart = Math.max(0, cd[0x05] !== undefined ? Number(cd[0x05]) : (cd[0x03] !== undefined ? Number(cd[0x03]) : 0));
            const colEnd = Math.min(tbl.colCount, cd[0x07] !== undefined ? Number(cd[0x07]) : tbl.colCount);
            for (let c = colStart; c < colEnd; c++) {
                if (rowB > 0 && rowB - 1 < tbl.rowCount) {
                    tbl.sideBorders[rowB - 1][c].bottom = border;
                }
                if (rowB >= 0 && rowB < tbl.rowCount) {
                    tbl.sideBorders[rowB][c].top = border;
                }
            }
        } else if (kind === 2) {
            const colB = cd[0x05] !== undefined ? Number(cd[0x05]) : 0;
            const rowStart = Math.max(0, cd[0x04] !== undefined ? Number(cd[0x04]) : 0);
            const rowEnd = Math.min(tbl.rowCount, cd[0x06] !== undefined ? Number(cd[0x06]) : tbl.rowCount);
            for (let r = rowStart; r < rowEnd; r++) {
                if (colB > 0 && colB - 1 < tbl.colCount) {
                    tbl.sideBorders[r][colB - 1].right = border;
                }
                if (colB >= 0 && colB < tbl.colCount) {
                    tbl.sideBorders[r][colB].left = border;
                }
            }
        }
    }

    return assembled;
}

function pickDominantVisibleBorder(descriptors) {
    if (!descriptors || descriptors.length === 0) return null;
    const counts = new Map();
    for (const cand of descriptors) {
        if (!cand || !cand.visible) continue;
        const prev = counts.get(cand.css);
        counts.set(cand.css, { count: (prev ? prev.count : 0) + 1, widthPt: cand.widthPt, desc: cand });
    }
    let best = null;
    for (const entry of counts.values()) {
        if (!best || entry.count > best.count || (entry.count === best.count && entry.widthPt > best.widthPt)) {
            best = entry;
        }
    }
    return best ? best.desc : null;
}

/**
 * Resolves per-side border CSS strings ('none', '<w>pt solid #RRGGBB', or null when undetermined) for a logical cell.
 * @param {object} pubTable
 * @param {number} r
 * @param {number} c
 * @param {number} rowSpan
 * @param {number} colSpan
 * @returns {{ borderTop: string|null, borderRight: string|null, borderBottom: string|null, borderLeft: string|null, dominantVisible: string|null }}
 */
function pickCellSideBorders(pubTable, r, c, rowSpan, colSpan) {
    const topCands = [];
    const bottomCands = [];
    const leftCands = [];
    const rightCands = [];
    const maxR = Math.min(pubTable.rowCount - 1, r + rowSpan - 1);
    const maxC = Math.min(pubTable.colCount - 1, c + colSpan - 1);

    for (let cc = c; cc <= maxC; cc++) {
        if (pubTable.sideBorders[r] && pubTable.sideBorders[r][cc].top) {
            topCands.push(pubTable.sideBorders[r][cc].top);
        }
        if (pubTable.sideBorders[maxR] && pubTable.sideBorders[maxR][cc].bottom) {
            bottomCands.push(pubTable.sideBorders[maxR][cc].bottom);
        }
    }
    for (let rr = r; rr <= maxR; rr++) {
        if (pubTable.sideBorders[rr] && pubTable.sideBorders[rr][c].left) {
            leftCands.push(pubTable.sideBorders[rr][c].left);
        }
        if (pubTable.sideBorders[rr] && pubTable.sideBorders[rr][maxC].right) {
            rightCands.push(pubTable.sideBorders[rr][maxC].right);
        }
    }

    const resolveEdge = (cands) => {
        const bestVis = pickDominantVisibleBorder(cands);
        if (bestVis) return { value: bestVis.css, visDesc: bestVis };
        if (cands.some((d) => !d.visible && d.css === 'none')) return { value: 'none', visDesc: null };
        return { value: null, visDesc: null };
    };

    const topRes = resolveEdge(topCands);
    const rightRes = resolveEdge(rightCands);
    const bottomRes = resolveEdge(bottomCands);
    const leftRes = resolveEdge(leftCands);

    const visibleAll = [topRes.visDesc, rightRes.visDesc, bottomRes.visDesc, leftRes.visDesc].filter(Boolean);
    const dominantDesc = pickDominantVisibleBorder(visibleAll);

    return {
        borderTop: topRes.value,
        borderRight: rightRes.value,
        borderBottom: bottomRes.value,
        borderLeft: leftRes.value,
        dominantVisible: dominantDesc ? dominantDesc.css : null
    };
}

/**
 * Computes the logical column count of an ODG table even if ODF omits covered cells.
 * @param {object} odgTable
 * @returns {number}
 */
function getOdgLogicalColCount(odgTable) {
    if (Array.isArray(odgTable.columns) && odgTable.columns.length > 0) {
        return odgTable.columns.length;
    }
    const firstRow = Array.isArray(odgTable.rows) && odgTable.rows[0];
    if (!firstRow || !Array.isArray(firstRow.cells)) return 0;
    return firstRow.cells.reduce((sum, cell) => sum + Math.max(1, Number(cell && cell.colSpan) || 1), 0);
}

/**
 * Applies extracted fill colors and borders onto a single matched ODG table, preserving explicit 'none' and visible ODG borders.
 * @param {object} odgTable
 * @param {object} pubTable
 * @returns {{ cellsColorPatched: number, cellsBorderPatched: number }}
 */
function applyPubTablePatch(odgTable, pubTable) {
    let cellsColorPatched = 0;
    let cellsBorderPatched = 0;
    const occupied = Array.from({ length: pubTable.rowCount }, () => Array(pubTable.colCount).fill(false));

    const rows = Array.isArray(odgTable.rows) ? odgTable.rows : [];
    for (let r = 0; r < rows.length && r < pubTable.rowCount; r++) {
        const row = rows[r];
        const cells = row && Array.isArray(row.cells) ? row.cells : [];
        let colCursor = 0;

        for (let i = 0; i < cells.length; i++) {
            const cell = cells[i];
            if (!cell || typeof cell !== 'object') continue;

            while (colCursor < pubTable.colCount && occupied[r][colCursor]) {
                colCursor++;
            }
            if (colCursor >= pubTable.colCount) break;

            const colSpan = Math.max(1, Number(cell.colSpan) || 1);
            const rowSpan = Math.max(1, Number(cell.rowSpan) || 1);
            for (let rr = r; rr < Math.min(pubTable.rowCount, r + rowSpan); rr++) {
                for (let cc = colCursor; cc < Math.min(pubTable.colCount, colCursor + colSpan); cc++) {
                    occupied[rr][cc] = true;
                }
            }

            const cellIndex = r * pubTable.colCount + colCursor;
            const curBg = cell.backgroundColor ? String(cell.backgroundColor).trim() : '';
            if (!curBg || EMPTY_VALUE_RE.test(curBg)) {
                const pubBg = pubTable.cellFills.get(cellIndex);
                if (pubBg && HEX_COLOR_RE.test(pubBg)) {
                    cell.backgroundColor = pubBg;
                    cellsColorPatched++;
                }
            }

            const pubSides = pickCellSideBorders(pubTable, r, colCursor, rowSpan, colSpan);
            let patchedBorderThisCell = false;
            for (const prop of ['borderTop', 'borderRight', 'borderBottom', 'borderLeft']) {
                if (isUnsetBorderProp(cell[prop]) && pubSides[prop] !== null) {
                    cell[prop] = pubSides[prop];
                    patchedBorderThisCell = true;
                }
            }

            if (isUnsetBorderProp(cell.border)) {
                const existingVisible = [cell.borderTop, cell.borderBottom, cell.borderLeft, cell.borderRight].find((v) => isVisibleBorder(v));
                if (existingVisible) {
                    cell.border = existingVisible;
                    patchedBorderThisCell = true;
                } else if (pubSides.dominantVisible && !isExplicitNoneBorder(cell.borderTop)) {
                    cell.border = pubSides.dominantVisible;
                    patchedBorderThisCell = true;
                } else if (
                    isExplicitNoneBorder(cell.borderTop) &&
                    isExplicitNoneBorder(cell.borderRight) &&
                    isExplicitNoneBorder(cell.borderBottom) &&
                    isExplicitNoneBorder(cell.borderLeft)
                ) {
                    cell.border = 'none';
                    patchedBorderThisCell = true;
                }
            }

            if (patchedBorderThisCell) {
                cellsBorderPatched++;
            }

            colCursor += colSpan;
        }
    }

    const allowAllUnset = cellsBorderPatched === 0;
    odgTable.borderless = computeTableBorderless(odgTable.rows, { allowAllUnset });
    if (odgTable.borderless) {
        odgTable.borderColor = null;
        odgTable.borderWidthPt = 0;
        normalizeUnsetBordersToNone(odgTable.rows);
    }
    if (cellsColorPatched > 0 && allCellsHaveBackground(odgTable.rows)) {
        odgTable.backgroundColor = null;
    }
    return { cellsColorPatched, cellsBorderPatched };
}

/**
 * Enriches extracted ODG tables in place using MS Publisher table cell shading and borders from the raw .pub OLE2 container.
 * Never throws: corrupt, older, or table-free documents return structured diagnostics safely.
 * @param {string} pubFilePath
 * @param {object|null} odgStructure
 * @returns {{ sidecarStatus: 'ok'|'skipped'|'error', tablesFound: number, tablesMatched: number, cellsColorPatched: number, cellsBorderPatched: number, error: string|null }}
 */
function patchOdgTablesFromPub(pubFilePath, odgStructure) {
    const result = {
        sidecarStatus: 'skipped',
        tablesFound: 0,
        tablesMatched: 0,
        cellsColorPatched: 0,
        cellsBorderPatched: 0,
        error: null
    };

    try {
        if (!odgStructure || !Array.isArray(odgStructure.structuredPages)) {
            return result;
        }

        const odgTables = [];
        for (const page of odgStructure.structuredPages) {
            if (page && Array.isArray(page.tables)) {
                for (const tbl of page.tables) {
                    if (tbl && typeof tbl === 'object') odgTables.push(tbl);
                }
            }
        }
        if (odgTables.length === 0) {
            return result;
        }

        if (!CFB) {
            result.sidecarStatus = 'error';
            result.error = 'cfb package is not available';
            return result;
        }
        if (!pubFilePath || !fs.existsSync(pubFilePath)) {
            result.sidecarStatus = 'error';
            result.error = 'Source .pub file not found for sidecar pass';
            return result;
        }

        const fileBuffer = fs.readFileSync(pubFilePath);
        const container = CFB.read(fileBuffer, { type: 'buffer' });
        const contentsBuf = readCfbStream(container, 'Contents');
        const escherBuf = readCfbStream(container, 'EscherStm');

        if (!contentsBuf || !escherBuf) {
            result.sidecarStatus = 'skipped';
            return result;
        }

        const chunks = parseContentsChunks(contentsBuf);
        const tablesMeta = extractPubTablesMeta(contentsBuf, chunks);
        result.tablesFound = tablesMeta.length;
        if (tablesMeta.length === 0) {
            result.sidecarStatus = 'skipped';
            return result;
        }

        const schemeColors = extractSchemeColors(contentsBuf, chunks);
        const shapes = parseEscherTableShapes(escherBuf);
        const pubTables = assemblePubTableData(tablesMeta, shapes, schemeColors);

        let pubIdx = 0;
        for (const odgTable of odgTables) {
            const odgRows = Array.isArray(odgTable.rows) ? odgTable.rows.length : 0;
            const odgCols = getOdgLogicalColCount(odgTable);
            let matchedIdx = -1;

            for (let i = pubIdx; i < pubTables.length; i++) {
                if (pubTables[i].rowCount === odgRows && pubTables[i].colCount === odgCols) {
                    matchedIdx = i;
                    break;
                }
            }
            if (matchedIdx < 0) continue;

            pubIdx = matchedIdx + 1;
            result.tablesMatched++;
            const patched = applyPubTablePatch(odgTable, pubTables[matchedIdx]);
            result.cellsColorPatched += patched.cellsColorPatched;
            result.cellsBorderPatched += patched.cellsBorderPatched;
        }

        result.sidecarStatus = 'ok';
        return result;
    } catch (err) {
        result.sidecarStatus = 'error';
        result.error = err && err.message ? err.message : 'PUB table sidecar extraction failed';
        return result;
    }
}

module.exports = {
    patchOdgTablesFromPub
};
