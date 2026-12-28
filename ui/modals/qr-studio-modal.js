/**
 * OpenPublisher - Offline Vector SVG QR Code Studio (v5.32.16)
 * Self-contained ISO/IEC 18004 QR matrix encoder (Versions 1-14, UTF-8 Byte mode,
 * ECC L/M/Q/H, GF(256) Reed-Solomon, 8-mask ISO penalty optimization) and pure-vector
 * SVG renderer with 7 payload builders, 6 presets, gradients, 5 dot styles, 4 eye styles,
 * center icons/logos, 6 frames, live WCAG contrast meter, and double-click re-editing.
 */
(function(window) {
    'use strict';

    const OVERLAY_ID = 'op-qr-studio-overlay';
    const STYLE_ID = 'op-qr-studio-style';

    function tr(str) {
        if (window.OPI18n && typeof window.OPI18n.t === 'function') {
            return window.OPI18n.t(str);
        }
        return str;
    }

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function normalizeHex(val, fallback) {
        const fb = fallback || '#000000';
        const s = String(val || '').trim();
        if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
        if (/^[0-9a-f]{6}$/i.test(s)) return '#' + s.toLowerCase();
        if (/^#[0-9a-f]{3}$/i.test(s)) {
            return ('#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toLowerCase();
        }
        return fb;
    }

    // =========================================================================
    // 1. PURE-JS ISO/IEC 18004 QR CODE ENCODER (VERSIONS 1-14, UTF-8 BYTE MODE)
    // =========================================================================
    const GF_EXP = new Uint8Array(512);
    const GF_LOG = new Uint8Array(256);
    (function initGaloisField() {
        let x = 1;
        for (let i = 0; i < 255; i++) {
            GF_EXP[i] = x;
            GF_LOG[x] = i;
            x <<= 1;
            if (x & 0x100) x ^= 0x11d;
        }
        for (let i = 255; i < 512; i++) {
            GF_EXP[i] = GF_EXP[i - 255];
        }
    })();

    function gfMul(a, b) {
        if (a === 0 || b === 0) return 0;
        return GF_EXP[GF_LOG[a] + GF_LOG[b]];
    }

    function rsGeneratorPoly(degree) {
        let poly = new Uint8Array([1]);
        for (let i = 0; i < degree; i++) {
            const next = new Uint8Array(poly.length + 1);
            const root = GF_EXP[i];
            for (let j = 0; j < poly.length; j++) {
                next[j] ^= poly[j];
                next[j + 1] ^= gfMul(poly[j], root);
            }
            poly = next;
        }
        return poly;
    }

    function rsComputeRemainder(data, ecCount) {
        const gen = rsGeneratorPoly(ecCount);
        const rem = new Uint8Array(ecCount);
        for (let i = 0; i < data.length; i++) {
            const factor = data[i] ^ rem[0];
            for (let j = 0; j < ecCount - 1; j++) {
                rem[j] = rem[j + 1];
            }
            rem[ecCount - 1] = 0;
            if (factor !== 0) {
                for (let j = 0; j < ecCount; j++) {
                    rem[j] ^= gfMul(gen[j + 1], factor);
                }
            }
        }
        return rem;
    }

    // ISO/IEC 18004 Table 9: [ecCodewordsPerBlock, numBlocks] per version (1..14)
    // Index 0..3 => L, M, Q, H
    const ECC_LEVEL_INDEX = { L: 0, M: 1, Q: 2, H: 3 };
    const ECC_FORMAT_BITS = [1, 0, 3, 2]; // L=01, M=00, Q=11, H=10

    const ALIGNMENT_CENTERS = [
        [],
        [],
        [6, 18],
        [6, 22],
        [6, 26],
        [6, 30],
        [6, 34],
        [6, 22, 38],
        [6, 24, 42],
        [6, 26, 46],
        [6, 28, 50],
        [6, 30, 54],
        [6, 32, 58],
        [6, 34, 62],
        [6, 26, 46, 66]
    ];

    const RS_SPEC = {
        L: [null, [7, 1], [10, 1], [15, 1], [20, 1], [26, 1], [18, 2], [20, 2], [24, 2], [30, 2], [18, 4], [20, 4], [24, 4], [26, 4], [30, 4]],
        M: [null, [10, 1], [16, 1], [26, 1], [18, 2], [24, 2], [16, 4], [18, 4], [22, 4], [22, 5], [26, 5], [30, 5], [22, 8], [22, 9], [24, 9]],
        Q: [null, [13, 1], [22, 1], [18, 2], [26, 2], [18, 4], [24, 4], [18, 6], [22, 6], [20, 8], [24, 8], [28, 8], [26, 10], [24, 12], [20, 16]],
        H: [null, [17, 1], [28, 1], [22, 2], [16, 4], [22, 4], [28, 4], [26, 5], [26, 6], [24, 8], [28, 8], [24, 11], [28, 11], [22, 16], [24, 16]]
    };

    function getRawDataModules(version) {
        const size = version * 4 + 17;
        let result = size * size;
        // 3 finder patterns (8x8 incl separators) + 1 dark module + 30 format bits (31 incl dark, minus timing overlap)
        // Exact ISO formula:
        result = (16 * version + 128) * version + 64;
        if (version >= 2) {
            const numAlign = Math.floor(version / 7) + 2;
            result -= (25 * numAlign - 10) * numAlign - 55;
            if (version >= 7) result -= 36;
        }
        return result;
    }

    function getDataCodewordCapacity(version, ecc) {
        const totalCw = Math.floor(getRawDataModules(version) / 8);
        const spec = RS_SPEC[ecc][version];
        return totalCw - spec[0] * spec[1];
    }

    function utf8ToBytes(str) {
        if (typeof TextEncoder !== 'undefined') {
            return new TextEncoder().encode(String(str));
        }
        const raw = unescape(encodeURIComponent(String(str)));
        const out = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
        return out;
    }

    function appendBits(bitBuf, val, len) {
        for (let i = len - 1; i >= 0; i--) {
            bitBuf.push((val >>> i) & 1);
        }
    }

    function buildDataCodewords(bytes, version, ecc) {
        const dataCap = getDataCodewordCapacity(version, ecc);
        const capBits = dataCap * 8;
        const countBits = version <= 9 ? 8 : 16;
        const bits = [];

        // Byte mode indicator (0100)
        appendBits(bits, 0x4, 4);
        appendBits(bits, bytes.length, countBits);
        for (let i = 0; i < bytes.length; i++) {
            appendBits(bits, bytes[i], 8);
        }

        // Terminator (up to 4 zero bits)
        const termLen = Math.min(4, capBits - bits.length);
        appendBits(bits, 0, termLen);

        // Pad to byte boundary
        while (bits.length % 8 !== 0) bits.push(0);

        // Pack into bytes
        const codewords = [];
        for (let i = 0; i < bits.length; i += 8) {
            let b = 0;
            for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
            codewords.push(b);
        }

        // Pad codewords alternating 0xEC, 0x11
        let padToggle = 0;
        while (codewords.length < dataCap) {
            codewords.push(padToggle === 0 ? 0xec : 0x11);
            padToggle ^= 1;
        }
        return new Uint8Array(codewords);
    }

    function interleaveWithEcc(dataCw, version, ecc) {
        const totalCw = Math.floor(getRawDataModules(version) / 8);
        const [ecPerBlock, numBlocks] = RS_SPEC[ecc][version];
        const numShortBlocks = numBlocks - (totalCw % numBlocks);
        const shortBlockTotal = Math.floor(totalCw / numBlocks);
        const shortBlockData = shortBlockTotal - ecPerBlock;

        const dataBlocks = [];
        const ecBlocks = [];
        let offset = 0;
        for (let b = 0; b < numBlocks; b++) {
            const dLen = shortBlockData + (b < numShortBlocks ? 0 : 1);
            const slice = dataCw.subarray(offset, offset + dLen);
            offset += dLen;
            dataBlocks.push(slice);
            ecBlocks.push(rsComputeRemainder(slice, ecPerBlock));
        }

        const result = new Uint8Array(totalCw);
        let idx = 0;
        const maxDataLen = shortBlockData + (numShortBlocks < numBlocks ? 1 : 0);
        for (let i = 0; i < maxDataLen; i++) {
            for (let b = 0; b < numBlocks; b++) {
                if (i < dataBlocks[b].length) {
                    result[idx++] = dataBlocks[b][i];
                }
            }
        }
        for (let i = 0; i < ecPerBlock; i++) {
            for (let b = 0; b < numBlocks; b++) {
                result[idx++] = ecBlocks[b][i];
            }
        }
        return result;
    }

    function createMatrixGrid(size, fillVal) {
        const g = new Array(size);
        for (let r = 0; r < size; r++) {
            g[r] = new Array(size).fill(fillVal);
        }
        return g;
    }

    function setupFunctionPatterns(version) {
        const size = version * 4 + 17;
        const modules = createMatrixGrid(size, false);
        const isFunction = createMatrixGrid(size, false);
        const isEye = createMatrixGrid(size, false);

        const setFn = (r, c, val) => {
            if (r < 0 || r >= size || c < 0 || c >= size) return;
            modules[r][c] = !!val;
            isFunction[r][c] = true;
        };

        // Timing patterns
        for (let i = 0; i < size; i++) {
            setFn(6, i, i % 2 === 0);
            setFn(i, 6, i % 2 === 0);
        }

        // Finder patterns (7x7) + 1-module white separators
        const drawFinder = (topR, leftC) => {
            for (let dr = -1; dr <= 7; dr++) {
                for (let dc = -1; dc <= 7; dc++) {
                    const r = topR + dr;
                    const c = leftC + dc;
                    if (r < 0 || r >= size || c < 0 || c >= size) continue;
                    const inBox = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
                    const isDark = inBox && (
                        dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
                        (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)
                    );
                    setFn(r, c, isDark);
                    if (inBox) isEye[r][c] = true;
                }
            }
        };
        drawFinder(0, 0);
        drawFinder(0, size - 7);
        drawFinder(size - 7, 0);

        // Alignment patterns (V2-V14)
        const centers = ALIGNMENT_CENTERS[version] || [];
        for (let i = 0; i < centers.length; i++) {
            for (let j = 0; j < centers.length; j++) {
                const cr = centers[i];
                const cc = centers[j];
                if ((i === 0 && j === 0) ||
                    (i === 0 && j === centers.length - 1) ||
                    (i === centers.length - 1 && j === 0)) {
                    continue;
                }
                for (let dr = -2; dr <= 2; dr++) {
                    for (let dc = -2; dc <= 2; dc++) {
                        const dist = Math.max(Math.abs(dr), Math.abs(dc));
                        setFn(cr + dr, cc + dc, dist !== 1);
                    }
                }
            }
        }

        // Reserve Format Info slots (actual bits written per mask)
        for (let i = 0; i <= 5; i++) setFn(i, 8, false);
        setFn(7, 8, false);
        setFn(8, 8, false);
        setFn(8, 7, false);
        for (let i = 0; i <= 5; i++) setFn(8, i, false);
        for (let i = 0; i < 8; i++) setFn(8, size - 1 - i, false);
        for (let i = 0; i < 7; i++) setFn(size - 1 - i, 8, false);
        // Dark module at (4*version + 9, 8) = (size - 8, 8)
        setFn(size - 8, 8, true);

        // Version Information (V7-V14)
        if (version >= 7) {
            let rem = version;
            for (let i = 0; i < 12; i++) {
                rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
            }
            const vBits = (version << 12) | rem;
            for (let i = 0; i < 18; i++) {
                const bit = ((vBits >>> i) & 1) !== 0;
                const a = size - 11 + (i % 3);
                const b = Math.floor(i / 3);
                setFn(a, b, bit);
                setFn(b, a, bit);
            }
        }

        return { size, modules, isFunction, isEye };
    }

    function writeFormatBits(modules, size, ecc, mask) {
        const eccFmt = ECC_FORMAT_BITS[ECC_LEVEL_INDEX[ecc]];
        const data = (eccFmt << 3) | mask;
        let rem = data;
        for (let i = 0; i < 10; i++) {
            rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
        }
        const bits = ((data << 10) | rem) ^ 0x5412;
        const getBit = (idx) => ((bits >>> idx) & 1) !== 0;

        for (let i = 0; i <= 5; i++) modules[i][8] = getBit(i);
        modules[7][8] = getBit(6);
        modules[8][8] = getBit(7);
        modules[8][7] = getBit(8);
        for (let i = 9; i < 15; i++) modules[8][14 - i] = getBit(i);

        for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = getBit(i);
        for (let i = 8; i < 15; i++) modules[size - 15 + i][8] = getBit(i);
        modules[size - 8][8] = true;
    }

    function placeCodewords(modules, isFunction, size, allCodewords) {
        let bitIdx = 0;
        const totalBits = allCodewords.length * 8;
        let upward = true;
        for (let right = size - 1; right >= 1; right -= 2) {
            if (right === 6) right = 5;
            for (let vert = 0; vert < size; vert++) {
                const r = upward ? (size - 1 - vert) : vert;
                for (let j = 0; j < 2; j++) {
                    const c = right - j;
                    if (!isFunction[r][c]) {
                        let dark = false;
                        if (bitIdx < totalBits) {
                            dark = ((allCodewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) !== 0;
                        }
                        modules[r][c] = dark;
                        bitIdx++;
                    }
                }
            }
            upward = !upward;
        }
    }

    function maskPredicate(mask, r, c) {
        switch (mask) {
            case 0: return ((r + c) & 1) === 0;
            case 1: return (r & 1) === 0;
            case 2: return (c % 3) === 0;
            case 3: return ((r + c) % 3) === 0;
            case 4: return ((Math.floor(r / 2) + Math.floor(c / 3)) & 1) === 0;
            case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
            case 6: return ((((r * c) % 2) + ((r * c) % 3)) & 1) === 0;
            case 7: return ((((r + c) % 2) + ((r * c) % 3)) & 1) === 0;
            default: return false;
        }
    }

    function computePenaltyScore(modules, size) {
        let score = 0;

        // N1: 5+ consecutive same-color modules in row or column
        // N3: 1:1:3:1:1 finder-like pattern with 4 light modules on either side
        const evalLine = (getCell) => {
            let runColor = getCell(0);
            let runLen = 1;
            const runs = [];
            for (let i = 1; i < size; i++) {
                const v = getCell(i);
                if (v === runColor) {
                    runLen++;
                } else {
                    if (runLen >= 5) score += 3 + (runLen - 5);
                    runs.push([runColor, runLen]);
                    runColor = v;
                    runLen = 1;
                }
            }
            if (runLen >= 5) score += 3 + (runLen - 5);
            runs.push([runColor, runLen]);

            // Check 1:1:3:1:1 dark-light-dark-light-dark patterns with >=4 light before or after
            for (let k = 0; k <= runs.length - 5; k++) {
                if (runs[k][0] === true && runs[k][1] === 1 &&
                    runs[k + 1][0] === false && runs[k + 1][1] === 1 &&
                    runs[k + 2][0] === true && runs[k + 2][1] === 3 &&
                    runs[k + 3][0] === false && runs[k + 3][1] === 1 &&
                    runs[k + 4][0] === true && runs[k + 4][1] === 1) {
                    const prevLight = (k === 0) ? 4 : (runs[k - 1][0] === false ? runs[k - 1][1] : 0);
                    const nextLight = (k + 5 === runs.length) ? 4 : (runs[k + 5][0] === false ? runs[k + 5][1] : 0);
                    if (prevLight >= 4 || nextLight >= 4) score += 40;
                }
            }
        };

        for (let r = 0; r < size; r++) evalLine((c) => modules[r][c]);
        for (let c = 0; c < size; c++) evalLine((r) => modules[r][c]);

        // N2: 2x2 blocks of same color
        for (let r = 0; r < size - 1; r++) {
            for (let c = 0; c < size - 1; c++) {
                const v = modules[r][c];
                if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
                    score += 3;
                }
            }
        }

        // N4: Dark module balance around 50%
        let darkCount = 0;
        for (let r = 0; r < size; r++) {
            for (let c = 0; c < size; c++) {
                if (modules[r][c]) darkCount++;
            }
        }
        const total = size * size;
        const k = Math.floor(Math.abs(darkCount * 20 - total * 10) / total);
        score += k * 10;
        return score;
    }

    function encodeMatrix(text, eccLevel) {
        const ecc = (eccLevel && RS_SPEC[String(eccLevel).toUpperCase()]) ? String(eccLevel).toUpperCase() : 'M';
        const payload = String(text == null ? '' : text);
        const bytes = utf8ToBytes(payload);

        // Select smallest version 1..14 that fits
        let version = -1;
        for (let v = 1; v <= 14; v++) {
            const countBits = v <= 9 ? 8 : 16;
            const neededBits = 4 + countBits + bytes.length * 8;
            const capBits = getDataCodewordCapacity(v, ecc) * 8;
            if (neededBits <= capBits) {
                version = v;
                break;
            }
        }
        if (version === -1) {
            const maxCap = getDataCodewordCapacity(14, ecc) - 3;
            const err = new Error(`Content exceeds maximum capacity (${maxCap} bytes at ECC ${ecc}).`);
            err.code = 'CAPACITY_EXCEEDED';
            err.maxBytes = maxCap;
            throw err;
        }

        const dataCw = buildDataCodewords(bytes, version, ecc);
        const allCw = interleaveWithEcc(dataCw, version, ecc);
        const base = setupFunctionPatterns(version);
        placeCodewords(base.modules, base.isFunction, base.size, allCw);

        let bestMask = 0;
        let bestScore = Infinity;
        let bestModules = null;

        for (let m = 0; m < 8; m++) {
            const candidate = createMatrixGrid(base.size, false);
            for (let r = 0; r < base.size; r++) {
                for (let c = 0; c < base.size; c++) {
                    let dark = base.modules[r][c];
                    if (!base.isFunction[r][c] && maskPredicate(m, r, c)) {
                        dark = !dark;
                    }
                    candidate[r][c] = dark;
                }
            }
            writeFormatBits(candidate, base.size, ecc, m);
            const score = computePenaltyScore(candidate, base.size);
            if (score < bestScore) {
                bestScore = score;
                bestMask = m;
                bestModules = candidate;
            }
        }

        return {
            size: base.size,
            version,
            ecc,
            mask: bestMask,
            modules: bestModules,
            isFunction: base.isFunction,
            isEye: base.isEye
        };
    }

    // =========================================================================
    // 2. BUILT-IN CENTER ICONS, PRESETS & WCAG CONTRAST SCANNABILITY METER
    // =========================================================================
    const BUILTIN_ICONS = [
        { id: 'globe', label: 'Web', path: '<circle cx="12" cy="12" r="9.5" fill="none" stroke="CURRENT" stroke-width="2"/><path d="M2.5 12h19M12 2.5c2.8 2.6 4.2 5.8 4.2 9.5s-1.4 6.9-4.2 9.5c-2.8-2.6-4.2-5.8-4.2-9.5s1.4-6.9 4.2-9.5z" fill="none" stroke="CURRENT" stroke-width="1.8"/>' },
        { id: 'wifi', label: 'Wi-Fi', path: '<path d="M2.5 9.2a14 14 0 0 1 19 0M5.8 12.8a9.2 9.2 0 0 1 12.4 0M9.2 16.4a4.4 4.4 0 0 1 5.6 0" fill="none" stroke="CURRENT" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="19.5" r="1.6" fill="CURRENT"/>' },
        { id: 'mail', label: 'Email', path: '<rect x="2.5" y="5" width="19" height="14" rx="2.5" fill="none" stroke="CURRENT" stroke-width="2"/><path d="M3.5 6.5L12 13l8.5-6.5" fill="none" stroke="CURRENT" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' },
        { id: 'phone', label: 'Phone', path: '<path d="M6.6 3.5h3.2l1.4 4-2 1.8a11.5 11.5 0 0 0 5.5 5.5l1.8-2 4 1.4v3.2a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2z" fill="none" stroke="CURRENT" stroke-width="2" stroke-linejoin="round"/>' },
        { id: 'star', label: 'Star', path: '<path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9L12 2.5z" fill="CURRENT"/>' },
        { id: 'heart', label: 'Heart', path: '<path d="M12 20.6l-1.3-1.2C5.4 14.7 2.5 12 2.5 8.5A4.8 4.8 0 0 1 7.3 3.7c1.8 0 3.5.9 4.7 2.3a6.2 6.2 0 0 1 4.7-2.3 4.8 4.8 0 0 1 4.8 4.8c0 3.5-2.9 6.2-8.2 10.9L12 20.6z" fill="CURRENT"/>' },
        { id: 'shop', label: 'Shop', path: '<path d="M6 8h12l1.2 12H4.8L6 8z" fill="none" stroke="CURRENT" stroke-width="2" stroke-linejoin="round"/><path d="M9 8V6a3 3 0 0 1 6 0v2" fill="none" stroke="CURRENT" stroke-width="2" stroke-linecap="round"/>' },
        { id: 'calendar', label: 'Event', path: '<rect x="3" y="5" width="18" height="16" rx="2.5" fill="none" stroke="CURRENT" stroke-width="2"/><path d="M3 10h18M8 3v4M16 3v4" fill="none" stroke="CURRENT" stroke-width="2" stroke-linecap="round"/><circle cx="9" cy="14.5" r="1.2" fill="CURRENT"/><circle cx="15" cy="14.5" r="1.2" fill="CURRENT"/>' },
        { id: 'pin', label: 'Location', path: '<path d="M12 21.5s-6.5-5.7-6.5-11a6.5 6.5 0 1 1 13 0c0 5.3-6.5 11-6.5 11z" fill="none" stroke="CURRENT" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="10.5" r="2.3" fill="CURRENT"/>' },
        { id: 'music', label: 'Music', path: '<path d="M9 18V6l11-2v12" fill="none" stroke="CURRENT" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6.5" cy="18" r="2.5" fill="CURRENT"/><circle cx="17.5" cy="16" r="2.5" fill="CURRENT"/>' }
    ];

    const DESIGNER_PRESETS = [
        {
            id: 'classic',
            name: 'Classic Print',
            swatch: '#111827',
            swatch2: '#111827',
            cfg: {
                color: '#111827', color2: '#111827', useGradient: false, gradDir: '135deg',
                bgcolor: '#ffffff', transparentBg: false, dotStyle: 'square', eyeStyle: 'square',
                useEyeColor: false, eyeColor: '#111827', frame: 'none', frameColor: '#111827', quiet: 3
            }
        },
        {
            id: 'teal',
            name: 'Publisher Teal',
            swatch: '#007670',
            swatch2: '#004d49',
            cfg: {
                color: '#007670', color2: '#004d49', useGradient: true, gradDir: '135deg',
                bgcolor: '#ffffff', transparentBg: false, dotStyle: 'rounded', eyeStyle: 'rounded',
                useEyeColor: true, eyeColor: '#004d49', frame: 'rounded', frameColor: '#007670', quiet: 2
            }
        },
        {
            id: 'midnight',
            name: 'Midnight Gradient',
            swatch: '#1e3a8a',
            swatch2: '#6d28d9',
            cfg: {
                color: '#1e3a8a', color2: '#6d28d9', useGradient: true, gradDir: '135deg',
                bgcolor: '#ffffff', transparentBg: false, dotStyle: 'classy', eyeStyle: 'extra-rounded',
                useEyeColor: true, eyeColor: '#1e1b4b', frame: 'brackets', frameColor: '#1e3a8a', quiet: 2
            }
        },
        {
            id: 'gold',
            name: 'Warm Gold',
            swatch: '#78350f',
            swatch2: '#b45309',
            cfg: {
                color: '#78350f', color2: '#b45309', useGradient: true, gradDir: '135deg',
                bgcolor: '#fffbeb', transparentBg: false, dotStyle: 'diamond', eyeStyle: 'rounded',
                useEyeColor: true, eyeColor: '#78350f', frame: 'rounded', frameColor: '#92400e', quiet: 2
            }
        },
        {
            id: 'dots',
            name: 'Modern Dots',
            swatch: '#0f172a',
            swatch2: '#0369a1',
            cfg: {
                color: '#0f172a', color2: '#0369a1', useGradient: true, gradDir: '0deg',
                bgcolor: '#ffffff', transparentBg: false, dotStyle: 'dots', eyeStyle: 'circle',
                useEyeColor: true, eyeColor: '#0f172a', frame: 'none', frameColor: '#0f172a', quiet: 3
            }
        },
        {
            id: 'scan-badge',
            name: 'Scan-Me Badge',
            swatch: '#007670',
            swatch2: '#0f766e',
            cfg: {
                color: '#0f172a', color2: '#007670', useGradient: false, gradDir: '135deg',
                bgcolor: '#ffffff', transparentBg: false, dotStyle: 'rounded', eyeStyle: 'rounded',
                useEyeColor: true, eyeColor: '#007670', frame: 'scan-bottom', frameText: 'SCAN ME', frameColor: '#007670', quiet: 2
            }
        }
    ];

    function hexToRgb(hex) {
        const h = normalizeHex(hex, '#000000').slice(1);
        return {
            r: parseInt(h.slice(0, 2), 16),
            g: parseInt(h.slice(2, 4), 16),
            b: parseInt(h.slice(4, 6), 16)
        };
    }

    function relativeLuminance(hex) {
        const { r, g, b } = hexToRgb(hex);
        const lin = (c) => {
            const s = c / 255;
            return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    }

    function contrastRatio(hexA, hexB) {
        const l1 = relativeLuminance(hexA);
        const l2 = relativeLuminance(hexB);
        const lighter = Math.max(l1, l2);
        const darker = Math.min(l1, l2);
        return (lighter + 0.05) / (darker + 0.05);
    }

    function evaluateScannability(cfg) {
        const bgHex = cfg.transparentBg ? '#ffffff' : normalizeHex(cfg.bgcolor, '#ffffff');
        const fg1 = normalizeHex(cfg.color, '#000000');
        const fg2 = cfg.useGradient ? normalizeHex(cfg.color2, fg1) : fg1;
        const r1 = contrastRatio(fg1, bgHex);
        const r2 = contrastRatio(fg2, bgHex);
        const worstRatio = Math.min(r1, r2);
        const bgLum = relativeLuminance(bgHex);
        const fgLumMax = Math.max(relativeLuminance(fg1), relativeLuminance(fg2));
        const inverted = fgLumMax > bgLum + 0.04;

        let level = 'high';
        let label = tr('High Scannability');
        let note = '';
        if (inverted) {
            level = 'low';
            label = tr('Low Contrast Warning');
            note = tr('Inverted colors may fail on some scanners');
        } else if (worstRatio < 3.0) {
            level = 'low';
            label = tr('Low Contrast Warning');
            note = tr('Use a darker foreground or lighter background');
        } else if (worstRatio < 4.5) {
            level = 'medium';
            label = tr('Medium Contrast');
            note = tr('Increase contrast for reliable small-print scanning');
        }
        return {
            ratio: worstRatio,
            ratioText: worstRatio.toFixed(1) + ':1',
            inverted,
            level,
            label,
            note
        };
    }

    // =========================================================================
    // 3. PURE-VECTOR SVG RENDERER
    // =========================================================================
    function renderEyeSvg(originX, originY, eyeStyle, fillAttr, bgHex, transparentBg) {
        const x = originX;
        const y = originY;
        const parts = [];
        // Outer 7x7 ring (thickness 1) + inner 3x3 pupil at (x+2, y+2)
        if (eyeStyle === 'circle') {
            parts.push(`<path d="M ${x + 3.5} ${y} A 3.5 3.5 0 1 0 ${x + 3.5} ${y + 7} A 3.5 3.5 0 1 0 ${x + 3.5} ${y} Z M ${x + 3.5} ${y + 1} A 2.5 2.5 0 1 1 ${x + 3.5} ${y + 6} A 2.5 2.5 0 1 1 ${x + 3.5} ${y + 1} Z" fill="${fillAttr}" fill-rule="evenodd"/>`);
            parts.push(`<circle cx="${x + 3.5}" cy="${y + 3.5}" r="1.5" fill="${fillAttr}"/>`);
        } else if (eyeStyle === 'extra-rounded') {
            parts.push(`<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="2.2" ry="2.2" fill="none" stroke="${fillAttr}" stroke-width="1"/>`);
            parts.push(`<circle cx="${x + 3.5}" cy="${y + 3.5}" r="1.5" fill="${fillAttr}"/>`);
        } else if (eyeStyle === 'rounded') {
            parts.push(`<rect x="${x + 0.5}" y="${y + 0.5}" width="6" height="6" rx="1.25" ry="1.25" fill="none" stroke="${fillAttr}" stroke-width="1"/>`);
            parts.push(`<rect x="${x + 2}" y="${y + 2}" width="3" height="3" rx="0.85" ry="0.85" fill="${fillAttr}"/>`);
        } else {
            // Classic square
            parts.push(`<path d="M ${x} ${y} h7 v7 h-7 Z M ${x + 1} ${y + 1} v5 h5 v-5 Z" fill="${fillAttr}" fill-rule="evenodd"/>`);
            parts.push(`<rect x="${x + 2}" y="${y + 2}" width="3" height="3" fill="${fillAttr}"/>`);
        }
        return parts.join('');
    }

    function renderModulePath(r, c, dotStyle, modules, size) {
        if (dotStyle === 'dots') {
            const cx = c + 0.5;
            const cy = r + 0.5;
            const rad = 0.44;
            return `<circle cx="${cx}" cy="${cy}" r="${rad}"/>`;
        }
        if (dotStyle === 'diamond') {
            const cx = c + 0.5;
            const cy = r + 0.5;
            return `<polygon points="${cx},${r + 0.04} ${c + 0.96},${cy} ${cx},${r + 0.96} ${c + 0.04},${cy}"/>`;
        }
        if (dotStyle === 'rounded') {
            return `<rect x="${c + 0.05}" y="${r + 0.05}" width="0.9" height="0.9" rx="0.32" ry="0.32"/>`;
        }
        if (dotStyle === 'classy') {
            // Leaf / asymmetric diagonally rounded module (top-left & bottom-right rounded)
            const x = c + 0.04;
            const y = r + 0.04;
            const w = 0.92;
            const cr = 0.38;
            return `<path d="M ${x + cr} ${y} H ${x + w} V ${y + w - cr} Q ${x + w} ${y + w} ${x + w - cr} ${y + w} H ${x} V ${y + cr} Q ${x} ${y} ${x + cr} ${y} Z"/>`;
        }
        // Classic crisp square with tiny overlap to eliminate subpixel hairline seams in browsers/PDF
        return `M${c} ${r}h1.02v1.02h-1.02z`;
    }

    function renderSvg(rawConfig) {
        const cfg = Object.assign({
            data: 'https://openpublisher.app',
            ecc: 'M',
            color: '#111827',
            color2: '#007670',
            useGradient: false,
            gradDir: '135deg',
            bgcolor: '#ffffff',
            transparentBg: false,
            dotStyle: 'square',
            eyeStyle: 'square',
            useEyeColor: false,
            eyeColor: '#111827',
            frame: 'none',
            frameText: 'SCAN ME',
            frameColor: '#007670',
            quiet: 3,
            logoType: 'none',
            logoIcon: 'globe',
            logoSize: 20,
            logoSrc: ''
        }, rawConfig || {});

        const hasLogo = (cfg.logoType === 'icon' && !!cfg.logoIcon) || (cfg.logoType === 'upload' && !!cfg.logoSrc);
        const effectiveEcc = hasLogo ? 'H' : (cfg.ecc || 'M');
        const matrix = encodeMatrix(cfg.data || 'https://openpublisher.app', effectiveEcc);
        const size = matrix.size;

        const fgColor1 = normalizeHex(cfg.color, '#111827');
        const fgColor2 = normalizeHex(cfg.color2, fgColor1);
        const bgColor = normalizeHex(cfg.bgcolor, '#ffffff');
        const eyeColor = cfg.useEyeColor ? normalizeHex(cfg.eyeColor, fgColor1) : null;
        const frameColor = normalizeHex(cfg.frameColor, fgColor1);
        const quiet = Math.max(1, Math.min(6, parseInt(cfg.quiet, 10) || 2));
        const frame = cfg.frame || 'none';
        const caption = String(cfg.frameText || '').trim() || 'SCAN ME';

        const qrBoxModules = size + quiet * 2;
        const outW = 512;
        const hasBannerTop = frame === 'scan-top';
        const hasBannerBottom = frame === 'scan-bottom';
        const hasBracketCaption = frame === 'brackets' && String(cfg.frameText || '').trim().length > 0;
        const bannerH = (hasBannerTop || hasBannerBottom) ? 98 : (hasBracketCaption ? 68 : 0);
        const outH = outW + bannerH;

        let qrDrawX = 0;
        let qrDrawY = hasBannerTop ? bannerH : 0;
        let qrDrawSize = outW;

        if (frame === 'circle') {
            // Inscribe the full QR + quiet zone cleanly inside the circular badge
            qrDrawSize = Math.round(outW * 0.68);
            qrDrawX = Math.round((outW - qrDrawSize) / 2);
            qrDrawY = Math.round((outW - qrDrawSize) / 2);
        } else if (frame === 'rounded' || frame === 'scan-bottom' || frame === 'scan-top') {
            const pad = 22;
            qrDrawSize = outW - pad * 2;
            qrDrawX = pad;
            qrDrawY = hasBannerTop ? (bannerH + 14) : pad;
        } else if (frame === 'brackets') {
            const pad = 34;
            qrDrawSize = outW - pad * 2;
            qrDrawX = pad;
            qrDrawY = pad;
        }

        const scale = qrDrawSize / qrBoxModules;
        const defs = [];
        let fgFillRef = fgColor1;

        if (cfg.useGradient && fgColor1 !== fgColor2) {
            let x1 = '0%', y1 = '0%', x2 = '100%', y2 = '100%';
            if (cfg.gradDir === '0deg') { x1 = '0%'; y1 = '50%'; x2 = '100%'; y2 = '50%'; }
            else if (cfg.gradDir === '90deg') { x1 = '50%'; y1 = '0%'; x2 = '50%'; y2 = '100%'; }
            defs.push(`<linearGradient id="op-qr-fg" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0%" stop-color="${fgColor1}"/><stop offset="100%" stop-color="${fgColor2}"/></linearGradient>`);
            fgFillRef = 'url(#op-qr-fg)';
        }

        // Logo safe-zone knockout radius in module coordinates
        const logoPct = Math.max(14, Math.min(26, parseFloat(cfg.logoSize) || 20)) / 100;
        const centerM = size / 2;
        const knockHalfM = hasLogo ? (size * logoPct * 0.56) : 0;

        // Build module SVG markup in module coordinate space (0..size)
        const squarePaths = [];
        const shapeEls = [];
        for (let r = 0; r < size; r++) {
            for (let c = 0; c < size; c++) {
                if (!matrix.modules[r][c]) continue;
                if (matrix.isEye[r][c]) continue;
                if (hasLogo) {
                    const dx = (c + 0.5) - centerM;
                    const dy = (r + 0.5) - centerM;
                    if (Math.abs(dx) < knockHalfM && Math.abs(dy) < knockHalfM) continue;
                }
                if (cfg.dotStyle === 'square') {
                    squarePaths.push(renderModulePath(r, c, 'square', matrix.modules, size));
                } else {
                    shapeEls.push(renderModulePath(r, c, cfg.dotStyle, matrix.modules, size));
                }
            }
        }

        const eyeFillAttr = eyeColor || fgFillRef;
        const eyesSvg =
            renderEyeSvg(0, 0, cfg.eyeStyle, eyeFillAttr, bgColor, cfg.transparentBg) +
            renderEyeSvg(size - 7, 0, cfg.eyeStyle, eyeFillAttr, bgColor, cfg.transparentBg) +
            renderEyeSvg(0, size - 7, cfg.eyeStyle, eyeFillAttr, bgColor, cfg.transparentBg);

        // Background & Frame container layer
        const frameBack = [];
        const frameFront = [];

        if (frame === 'circle') {
            if (!cfg.transparentBg) {
                frameBack.push(`<circle cx="${outW / 2}" cy="${outW / 2}" r="${outW / 2 - 6}" fill="${bgColor}" stroke="${frameColor}" stroke-width="10"/>`);
            } else {
                frameBack.push(`<circle cx="${outW / 2}" cy="${outW / 2}" r="${outW / 2 - 6}" fill="none" stroke="${frameColor}" stroke-width="10"/>`);
            }
        } else if (frame === 'rounded') {
            frameBack.push(`<rect x="6" y="6" width="${outW - 12}" height="${outH - 12}" rx="34" ry="34" fill="${cfg.transparentBg ? 'none' : bgColor}" stroke="${frameColor}" stroke-width="10"/>`);
        } else if (frame === 'scan-bottom') {
            frameBack.push(`<rect x="6" y="6" width="${outW - 12}" height="${outH - 12}" rx="30" ry="30" fill="${cfg.transparentBg ? 'none' : bgColor}" stroke="${frameColor}" stroke-width="10"/>`);
            const pillY = outW - 2;
            frameFront.push(`<rect x="26" y="${pillY}" width="${outW - 52}" height="74" rx="22" ry="22" fill="${frameColor}"/>`);
            const captionContrast = contrastRatio('#ffffff', frameColor) >= contrastRatio('#111827', frameColor) ? '#ffffff' : '#111827';
            const fontSize = caption.length > 18 ? 26 : (caption.length > 12 ? 32 : 38);
            frameFront.push(`<text x="${outW / 2}" y="${pillY + 49}" text-anchor="middle" fill="${captionContrast}" font-family="Segoe UI, Arial, sans-serif" font-size="${fontSize}" font-weight="800" letter-spacing="1.5">${escapeHtml(caption)}</text>`);
        } else if (frame === 'scan-top') {
            frameBack.push(`<rect x="6" y="6" width="${outW - 12}" height="${outH - 12}" rx="30" ry="30" fill="${cfg.transparentBg ? 'none' : bgColor}" stroke="${frameColor}" stroke-width="10"/>`);
            frameFront.push(`<rect x="26" y="24" width="${outW - 52}" height="72" rx="22" ry="22" fill="${frameColor}"/>`);
            const captionContrast = contrastRatio('#ffffff', frameColor) >= contrastRatio('#111827', frameColor) ? '#ffffff' : '#111827';
            const fontSize = caption.length > 18 ? 26 : (caption.length > 12 ? 32 : 38);
            frameFront.push(`<text x="${outW / 2}" y="72" text-anchor="middle" fill="${captionContrast}" font-family="Segoe UI, Arial, sans-serif" font-size="${fontSize}" font-weight="800" letter-spacing="1.5">${escapeHtml(caption)}</text>`);
        } else if (frame === 'brackets') {
            if (!cfg.transparentBg) {
                frameBack.push(`<rect x="0" y="0" width="${outW}" height="${outH}" rx="20" ry="20" fill="${bgColor}"/>`);
            }
            const b = 16;
            const len = 76;
            const right = outW - b;
            const bot = outW - b;
            frameFront.push(
                `<path d="M ${b} ${b + len} V ${b + 16} Q ${b} ${b} ${b + 16} ${b} H ${b + len}` +
                ` M ${right - len} ${b} H ${right - 16} Q ${right} ${b} ${right} ${b + 16} V ${b + len}` +
                ` M ${b} ${bot - len} V ${bot - 16} Q ${b} ${bot} ${b + 16} ${bot} H ${b + len}` +
                ` M ${right - len} ${bot} H ${right - 16} Q ${right} ${bot} ${right} ${bot - 16} V ${bot - len}"` +
                ` fill="none" stroke="${frameColor}" stroke-width="12" stroke-linecap="round"/>`
            );
            if (hasBracketCaption) {
                const fontSize = caption.length > 18 ? 24 : 30;
                frameFront.push(`<text x="${outW / 2}" y="${outW + 40}" text-anchor="middle" fill="${frameColor}" font-family="Segoe UI, Arial, sans-serif" font-size="${fontSize}" font-weight="800" letter-spacing="1.5">${escapeHtml(caption)}</text>`);
            }
        } else {
            if (!cfg.transparentBg) {
                frameBack.push(`<rect x="0" y="0" width="${outW}" height="${outH}" fill="${bgColor}"/>`);
            }
        }

        // Center Logo SVG overlay
        let logoSvg = '';
        if (hasLogo) {
            const logoPx = Math.round(qrDrawSize * (size / qrBoxModules) * logoPct);
            const padPx = Math.max(8, Math.round(logoPx * 0.16));
            const badgeSize = logoPx + padPx * 2;
            const cx = qrDrawX + qrDrawSize / 2;
            const cy = qrDrawY + qrDrawSize / 2;
            const bx = cx - badgeSize / 2;
            const by = cy - badgeSize / 2;
            const padFill = cfg.transparentBg ? '#ffffff' : bgColor;
            const isRoundBadge = cfg.eyeStyle === 'circle' || cfg.frame === 'circle';

            if (isRoundBadge) {
                logoSvg += `<circle cx="${cx}" cy="${cy}" r="${badgeSize / 2}" fill="${padFill}"/>`;
            } else {
                logoSvg += `<rect x="${bx}" y="${by}" width="${badgeSize}" height="${badgeSize}" rx="${Math.round(badgeSize * 0.22)}" ry="${Math.round(badgeSize * 0.22)}" fill="${padFill}"/>`;
            }

            if (cfg.logoType === 'icon') {
                const iconDef = BUILTIN_ICONS.find(i => i.id === cfg.logoIcon) || BUILTIN_ICONS[0];
                const iconColor = eyeColor || fgColor1;
                const innerScale = (logoPx * 0.86) / 24;
                const ix = cx - (12 * innerScale);
                const iy = cy - (12 * innerScale);
                const iconPath = iconDef.path.replace(/CURRENT/g, iconColor);
                logoSvg += `<g transform="translate(${ix.toFixed(2)},${iy.toFixed(2)}) scale(${innerScale.toFixed(4)})">${iconPath}</g>`;
            } else if (cfg.logoType === 'upload' && cfg.logoSrc) {
                const clipId = 'op-qr-logo-clip';
                if (isRoundBadge) {
                    defs.push(`<clipPath id="${clipId}"><circle cx="${cx}" cy="${cy}" r="${logoPx / 2}"/></clipPath>`);
                } else {
                    const lx = cx - logoPx / 2;
                    const ly = cy - logoPx / 2;
                    defs.push(`<clipPath id="${clipId}"><rect x="${lx}" y="${ly}" width="${logoPx}" height="${logoPx}" rx="${Math.round(logoPx * 0.16)}" ry="${Math.round(logoPx * 0.16)}"/></clipPath>`);
                }
                logoSvg += `<image href="${escapeHtml(cfg.logoSrc)}" x="${(cx - logoPx / 2).toFixed(2)}" y="${(cy - logoPx / 2).toFixed(2)}" width="${logoPx}" height="${logoPx}" preserveAspectRatio="xMidYMid meet" clip-path="url(#${clipId})"/>`;
            }
        }

        const modTx = (qrDrawX + quiet * scale).toFixed(2);
        const modTy = (qrDrawY + quiet * scale).toFixed(2);
        const modBody = cfg.dotStyle === 'square'
            ? `<path d="${squarePaths.join('')}" fill="${fgFillRef}"/>`
            : `<g fill="${fgFillRef}">${shapeEls.join('')}</g>`;

        const defsBlock = defs.length ? `<defs>${defs.join('')}</defs>` : '';
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${outW}" height="${outH}" viewBox="0 0 ${outW} ${outH}">${defsBlock}${frameBack.join('')}<g transform="translate(${modTx},${modTy}) scale(${scale.toFixed(6)})">${modBody}${eyesSvg}</g>${logoSvg}${frameFront.join('')}</svg>`;
        const dataUri = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);

        return {
            svg,
            dataUri,
            width: outW,
            height: outH,
            matrix
        };
    }

    // =========================================================================
    // 4. PAYLOAD BUILDERS & REVERSE PARSER (7 TYPES)
    // =========================================================================
    function escapeWifiField(str) {
        return String(str || '').replace(/([\\;,:"])/g, '\\$1');
    }

    function unescapeWifiField(str) {
        return String(str || '').replace(/\\([\\;,:"])/g, '$1');
    }

    function composePayload(type, fields) {
        const f = fields || {};
        switch (type) {
            case 'url': {
                const raw = String(f.url || '').trim();
                return raw || 'https://openpublisher.app';
            }
            case 'text':
                return String(f.text || '');
            case 'wifi': {
                const sec = f.wifiSec || 'WPA';
                const ssid = escapeWifiField(f.wifiSsid || '');
                const pass = sec === 'nopass' ? '' : escapeWifiField(f.wifiPass || '');
                const hidden = f.wifiHidden ? 'true' : 'false';
                return `WIFI:T:${sec};S:${ssid};P:${pass};H:${hidden};;`;
            }
            case 'vcard': {
                const lines = ['BEGIN:VCARD', 'VERSION:3.0'];
                if (f.vcName) lines.push(`FN:${String(f.vcName).trim()}`);
                if (f.vcOrg) lines.push(`ORG:${String(f.vcOrg).trim()}`);
                if (f.vcTel) lines.push(`TEL:${String(f.vcTel).trim()}`);
                if (f.vcEmail) lines.push(`EMAIL:${String(f.vcEmail).trim()}`);
                if (f.vcUrl) lines.push(`URL:${String(f.vcUrl).trim()}`);
                lines.push('END:VCARD');
                return lines.join('\n');
            }
            case 'email': {
                const to = String(f.emailTo || '').trim();
                const params = [];
                if (f.emailSub) params.push('subject=' + encodeURIComponent(String(f.emailSub).trim()));
                if (f.emailBody) params.push('body=' + encodeURIComponent(String(f.emailBody).trim()));
                return `mailto:${to}${params.length ? '?' + params.join('&') : ''}`;
            }
            case 'phone': {
                const tel = String(f.phoneNum || '').trim();
                return `tel:${tel}`;
            }
            case 'sms': {
                const num = String(f.smsNum || '').trim();
                const msg = String(f.smsMsg || '');
                return `SMSTO:${num}:${msg}`;
            }
            default:
                return String(f.url || f.text || '');
        }
    }

    function parsePayloadToFields(rawData, preferredType) {
        const str = String(rawData || '').trim();
        const fields = {
            url: 'https://openpublisher.app',
            text: '',
            wifiSsid: '',
            wifiPass: '',
            wifiSec: 'WPA',
            wifiHidden: false,
            vcName: '',
            vcOrg: '',
            vcTel: '',
            vcEmail: '',
            vcUrl: '',
            emailTo: '',
            emailSub: '',
            emailBody: '',
            phoneNum: '',
            smsNum: '',
            smsMsg: ''
        };

        let detectedType = preferredType || '';
        if (/^WIFI:/i.test(str)) {
            detectedType = 'wifi';
            const secM = str.match(/T:([^;]*)/i);
            const ssidM = str.match(/S:((?:\\.|[^;])*)/i);
            const passM = str.match(/P:((?:\\.|[^;])*)/i);
            const hidM = str.match(/H:(true|false)/i);
            if (secM) fields.wifiSec = secM[1] || 'WPA';
            if (ssidM) fields.wifiSsid = unescapeWifiField(ssidM[1]);
            if (passM) fields.wifiPass = unescapeWifiField(passM[1]);
            if (hidM) fields.wifiHidden = hidM[1].toLowerCase() === 'true';
        } else if (/^BEGIN:VCARD/i.test(str)) {
            detectedType = 'vcard';
            const getLine = (key) => {
                const m = str.match(new RegExp('^' + key + '(?:;[^:]*)?:(.*)$', 'im'));
                return m ? m[1].trim() : '';
            };
            fields.vcName = getLine('FN');
            fields.vcOrg = getLine('ORG');
            fields.vcTel = getLine('TEL');
            fields.vcEmail = getLine('EMAIL');
            fields.vcUrl = getLine('URL');
        } else if (/^mailto:/i.test(str)) {
            detectedType = 'email';
            const rest = str.slice(7);
            const qIdx = rest.indexOf('?');
            fields.emailTo = qIdx >= 0 ? rest.slice(0, qIdx) : rest;
            if (qIdx >= 0) {
                try {
                    const usp = new URLSearchParams(rest.slice(qIdx + 1));
                    fields.emailSub = usp.get('subject') || '';
                    fields.emailBody = usp.get('body') || '';
                } catch (_) {}
            }
        } else if (/^tel:/i.test(str)) {
            detectedType = 'phone';
            fields.phoneNum = str.slice(4);
        } else if (/^SMSTO:/i.test(str)) {
            detectedType = 'sms';
            const rest = str.slice(6);
            const colIdx = rest.indexOf(':');
            if (colIdx >= 0) {
                fields.smsNum = rest.slice(0, colIdx);
                fields.smsMsg = rest.slice(colIdx + 1);
            } else {
                fields.smsNum = rest;
            }
        } else if (/^https?:\/\//i.test(str) || detectedType === 'url') {
            detectedType = 'url';
            fields.url = str || 'https://openpublisher.app';
        } else {
            detectedType = detectedType || 'text';
            fields.text = str;
        }

        return { type: detectedType, fields };
    }

    // =========================================================================
    // 5. STUDIO STYLES (NATIVE OPENPUBLISHER CHROME, LIGHT / DARK / BRIGHT / RTL)
    // =========================================================================
    function ensureStyles() {
        if (document.getElementById(STYLE_ID)) return;
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
            #${OVERLAY_ID} {
                position: fixed;
                inset: 0;
                z-index: 1000010;
                background: rgba(15, 23, 42, 0.45);
                display: flex;
                align-items: center;
                justify-content: center;
                padding: 12px;
                box-sizing: border-box;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            }
            #${OVERLAY_ID} * { box-sizing: border-box; }
            .op-qrs-dialog {
                width: 790px;
                max-width: calc(100vw - 24px);
                max-height: calc(100vh - 24px);
                background: #ffffff;
                color: #0f172a;
                border: 1px solid #cbd5e1;
                border-radius: 12px;
                box-shadow: 0 20px 50px rgba(0, 0, 0, 0.28);
                display: flex;
                flex-direction: column;
                overflow: hidden;
            }
            .op-qrs-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 7px 10px 7px 18px;
                background: linear-gradient(135deg, var(--ui-theme-color, #007670), var(--ui-theme-dark, #005a55));
                color: #ffffff;
                cursor: default;
                user-select: none;
                flex-shrink: 0;
            }
            .op-qrs-header:active { cursor: default; }
            .op-qrs-title {
                display: flex;
                align-items: center;
                gap: 9px;
                font-size: 15px;
                font-weight: 700;
            }
            .op-qrs-header-actions {
                display: flex;
                align-items: center;
                gap: 6px;
            }
            .op-qrs-header-actions .custom-dialog-close {
                width: 34px;
                height: 34px;
                font-size: 16px;
                border-radius: 8px;
                cursor: pointer;
            }
            .op-qrs-help-btn:hover { background: rgba(255, 255, 255, 0.25) !important; }
            .op-qrs-body {
                display: grid;
                grid-template-columns: 1fr 276px;
                gap: 16px;
                padding: 14px 16px;
                min-height: 0;
                overflow-y: auto;
            }
            @media (max-width: 740px) {
                .op-qrs-body { grid-template-columns: 1fr; }
            }
            .op-qrs-left {
                display: flex;
                flex-direction: column;
                gap: 10px;
                min-width: 0;
            }
            .op-qrs-tabs {
                display: grid;
                grid-template-columns: repeat(3, 1fr);
                gap: 4px;
                background: #f1f5f9;
                padding: 4px;
                border-radius: 10px;
                border: 1px solid #e2e8f0;
            }
            .op-qrs-tab-btn {
                border: none;
                background: transparent;
                color: #475569;
                font-family: inherit;
                font-size: 12.5px;
                font-weight: 700;
                padding: 7px 8px;
                border-radius: 7px;
                cursor: pointer;
                transition: background 0.14s ease, color 0.14s ease, box-shadow 0.14s ease;
            }
            .op-qrs-tab-btn.active {
                background: #ffffff;
                color: var(--ui-theme-color, #007670);
                box-shadow: 0 1px 3px rgba(15, 23, 42, 0.12);
            }
            .op-qrs-pane {
                display: none;
                flex-direction: column;
                gap: 10px;
            }
            .op-qrs-pane.active { display: flex; }
            .op-qrs-type-pills {
                display: flex;
                flex-wrap: wrap;
                gap: 5px;
            }
            .op-qrs-pill {
                border: 1.5px solid #cbd5e1;
                background: #ffffff;
                color: #334155;
                font-family: inherit;
                font-size: 11.5px;
                font-weight: 600;
                padding: 5px 10px;
                border-radius: 999px;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 5px;
                transition: all 0.14s ease;
            }
            .op-qrs-pill:hover { border-color: var(--ui-theme-color, #007670); }
            .op-qrs-pill.active {
                background: var(--ui-theme-color, #007670);
                border-color: var(--ui-theme-color, #007670);
                color: #ffffff;
            }
            .op-qrs-field-group {
                display: flex;
                flex-direction: column;
                gap: 4px;
            }
            .op-qrs-field-row {
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 8px;
            }
            .op-qrs-label {
                font-size: 11.5px;
                font-weight: 700;
                color: #334155;
            }
            .op-qrs-section-hdr {
                font-size: 10.5px;
                font-weight: 800;
                text-transform: uppercase;
                letter-spacing: 0.04em;
                color: var(--ui-theme-color, #007670);
                margin-top: 2px;
            }
            .op-qrs-input, .op-qrs-select, .op-qrs-textarea {
                width: 100%;
                padding: 6px 9px;
                border: 1.5px solid #cbd5e1;
                border-radius: 7px;
                background: #ffffff;
                color: #0f172a;
                font-family: inherit;
                font-size: 12.5px;
                outline: none;
            }
            .op-qrs-input:focus, .op-qrs-select:focus, .op-qrs-textarea:focus {
                border-color: var(--ui-theme-color, #007670);
            }
            .op-qrs-textarea {
                resize: vertical;
                min-height: 68px;
            }
            .op-qrs-encoded-box {
                font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
                font-size: 11px;
                background: #f8fafc;
                color: #475569;
                border: 1px solid #e2e8f0;
                border-radius: 7px;
                padding: 6px 8px;
                word-break: break-all;
                max-height: 54px;
                overflow-y: auto;
            }
            .op-qrs-presets {
                display: grid;
                grid-template-columns: repeat(3, 1fr);
                gap: 6px;
            }
            .op-qrs-preset-btn {
                display: flex;
                align-items: center;
                gap: 6px;
                padding: 5px 7px;
                border-radius: 8px;
                border: 1.5px solid #d8dee4;
                background: #ffffff;
                color: #1e293b;
                font-family: inherit;
                font-size: 11px;
                font-weight: 600;
                cursor: pointer;
                text-align: start;
            }
            .op-qrs-preset-btn:hover { border-color: var(--ui-theme-color, #007670); background: #f8fafc; }
            .op-qrs-preset-dot {
                width: 16px;
                height: 16px;
                border-radius: 5px;
                flex-shrink: 0;
                border: 1px solid rgba(0, 0, 0, 0.16);
            }
            .op-qrs-inline-row {
                display: flex;
                align-items: center;
                gap: 8px;
                flex-wrap: wrap;
            }
            .op-qrs-swatch {
                width: 34px;
                height: 24px;
                border-radius: 6px;
                border: 1.5px solid #cbd5e1;
                cursor: pointer;
                flex-shrink: 0;
                box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.08);
            }
            .op-qrs-tile-grid-5 {
                display: grid;
                grid-template-columns: repeat(5, 1fr);
                gap: 5px;
            }
            .op-qrs-tile-grid-4 {
                display: grid;
                grid-template-columns: repeat(4, 1fr);
                gap: 5px;
            }
            .op-qrs-tile-grid-3 {
                display: grid;
                grid-template-columns: repeat(3, 1fr);
                gap: 5px;
            }
            .op-qrs-tile-btn {
                border: 1.5px solid #cbd5e1;
                background: #ffffff;
                color: #334155;
                font-family: inherit;
                font-size: 11px;
                font-weight: 600;
                padding: 6px 5px;
                border-radius: 7px;
                cursor: pointer;
                text-align: center;
                transition: all 0.14s ease;
            }
            .op-qrs-tile-btn:hover { border-color: var(--ui-theme-color, #007670); }
            .op-qrs-tile-btn.active {
                border-color: var(--ui-theme-color, #007670);
                background: color-mix(in srgb, var(--ui-theme-color, #007670) 10%, #ffffff);
                color: var(--ui-theme-color, #007670);
                font-weight: 700;
            }
            .op-qrs-icon-grid {
                display: grid;
                grid-template-columns: repeat(5, 1fr);
                gap: 5px;
            }
            .op-qrs-icon-btn {
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                gap: 2px;
                padding: 5px 4px;
                border-radius: 7px;
                border: 1.5px solid #cbd5e1;
                background: #ffffff;
                color: #334155;
                font-family: inherit;
                font-size: 10px;
                font-weight: 600;
                cursor: pointer;
            }
            .op-qrs-icon-btn.active {
                border-color: var(--ui-theme-color, #007670);
                background: color-mix(in srgb, var(--ui-theme-color, #007670) 10%, #ffffff);
                color: var(--ui-theme-color, #007670);
            }
            .op-qrs-ecc-btn:disabled {
                opacity: 0.45;
                cursor: not-allowed;
            }
            .op-qrs-lock-note {
                font-size: 11px;
                font-weight: 600;
                color: var(--ui-theme-color, #007670);
            }
            .op-qrs-check {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                font-size: 12px;
                font-weight: 600;
                color: #334155;
                cursor: pointer;
            }
            .op-qrs-check input { accent-color: var(--ui-theme-color, #007670); cursor: pointer; }
            .op-qrs-range {
                flex: 1;
                accent-color: var(--ui-theme-color, #007670);
                cursor: pointer;
            }
            .op-qrs-right {
                display: flex;
                flex-direction: column;
                align-items: center;
                gap: 10px;
                padding: 12px;
                background: #f8fafc;
                border: 1px solid #e2e8f0;
                border-radius: 10px;
            }
            .op-qrs-stage {
                width: 244px;
                height: 244px;
                border-radius: 10px;
                border: 1px solid #cbd5e1;
                background: #ffffff;
                display: flex;
                align-items: center;
                justify-content: center;
                padding: 10px;
                overflow: hidden;
            }
            .op-qrs-stage.is-checker {
                background-image:
                    linear-gradient(45deg, #e2e8f0 25%, transparent 25%),
                    linear-gradient(-45deg, #e2e8f0 25%, transparent 25%),
                    linear-gradient(45deg, transparent 75%, #e2e8f0 75%),
                    linear-gradient(-45deg, transparent 75%, #e2e8f0 75%);
                background-size: 14px 14px;
                background-position: 0 0, 0 7px, 7px -7px, -7px 0;
                background-color: #f8fafc;
            }
            .op-qrs-stage img {
                max-width: 100%;
                max-height: 100%;
                object-fit: contain;
                display: block;
            }
            .op-qrs-meter {
                width: 100%;
                border-radius: 8px;
                padding: 8px 10px;
                border: 1px solid #e2e8f0;
                background: #ffffff;
                display: flex;
                flex-direction: column;
                gap: 4px;
            }
            .op-qrs-meter-top {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 6px;
            }
            .op-qrs-badge {
                font-size: 11px;
                font-weight: 700;
                padding: 2px 8px;
                border-radius: 999px;
            }
            .op-qrs-badge.high { background: #dcfce7; color: #166534; }
            .op-qrs-badge.medium { background: #fef3c7; color: #92400e; }
            .op-qrs-badge.low { background: #fee2e2; color: #991b1b; }
            .op-qrs-ratio {
                font-size: 11.5px;
                font-weight: 700;
                color: #334155;
                font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
            }
            .op-qrs-meta {
                font-size: 11px;
                color: #64748b;
            }
            .op-qrs-note {
                font-size: 11px;
                font-weight: 600;
                color: #b91c1c;
                line-height: 1.3;
            }
            .op-qrs-error {
                display: none;
                width: 100%;
                font-size: 11.5px;
                font-weight: 600;
                color: #b91c1c;
                background: #fef2f2;
                border: 1px solid #fecaca;
                border-radius: 7px;
                padding: 6px 8px;
            }
            .op-qrs-footer {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 10px;
                padding: 10px 16px;
                border-top: 1px solid #e2e8f0;
                background: #f8fafc;
                flex-shrink: 0;
            }
            .op-qrs-footer-right {
                display: flex;
                align-items: center;
                gap: 8px;
            }
            .op-qrs-btn {
                border: 1px solid #cbd5e1;
                background: #ffffff;
                color: #334155;
                font-family: inherit;
                font-size: 12.5px;
                font-weight: 600;
                padding: 7px 14px;
                border-radius: 8px;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                gap: 6px;
            }
            .op-qrs-btn:hover { background: #f1f5f9; }
            .op-qrs-btn-primary {
                background: var(--ui-theme-color, #007670);
                border-color: var(--ui-theme-color, #007670);
                color: #ffffff;
            }
            .op-qrs-btn-primary:hover { filter: brightness(1.06); background: var(--ui-theme-color, #007670); }
            .op-qrs-btn-sm { padding: 5px 10px; font-size: 11.5px; }

            /* Dark Mode */
            body.dark-mode .op-qrs-dialog {
                background: #1e1e1e;
                color: #f1f5f9;
                border-color: #374151;
            }
            body.dark-mode .op-qrs-tabs {
                background: #262a33;
                border-color: #374151;
            }
            body.dark-mode .op-qrs-tab-btn { color: #cbd5e1; }
            body.dark-mode .op-qrs-tab-btn.active {
                background: #1e1e1e;
                color: #5eead4;
            }
            body.dark-mode .op-qrs-label,
            body.dark-mode .op-qrs-check,
            body.dark-mode .op-qrs-ratio { color: #e2e8f0; }
            body.dark-mode .op-qrs-input,
            body.dark-mode .op-qrs-select,
            body.dark-mode .op-qrs-textarea,
            body.dark-mode .op-qrs-pill,
            body.dark-mode .op-qrs-tile-btn,
            body.dark-mode .op-qrs-preset-btn,
            body.dark-mode .op-qrs-icon-btn,
            body.dark-mode .op-qrs-btn {
                background: #252a34;
                color: #f1f5f9;
                border-color: #4b5563;
            }
            body.dark-mode .op-qrs-pill.active,
            body.dark-mode .op-qrs-btn-primary {
                background: var(--ui-theme-color, #007670);
                border-color: var(--ui-theme-color, #007670);
                color: #ffffff;
            }
            body.dark-mode .op-qrs-tile-btn.active,
            body.dark-mode .op-qrs-icon-btn.active {
                background: color-mix(in srgb, var(--ui-theme-color, #007670) 24%, #252a34);
                border-color: #5eead4;
                color: #5eead4;
            }
            body.dark-mode .op-qrs-right,
            body.dark-mode .op-qrs-footer,
            body.dark-mode .op-qrs-encoded-box {
                background: #252a34;
                border-color: #374151;
                color: #cbd5e1;
            }
            body.dark-mode .op-qrs-meter {
                background: #1e1e1e;
                border-color: #374151;
            }
            body.dark-mode .op-qrs-stage {
                border-color: #4b5563;
                background: #111827;
            }
            body.dark-mode .op-qrs-stage.is-checker {
                background-color: #1b1f27;
                background-image:
                    linear-gradient(45deg, #2d3442 25%, transparent 25%),
                    linear-gradient(-45deg, #2d3442 25%, transparent 25%),
                    linear-gradient(45deg, transparent 75%, #2d3442 75%),
                    linear-gradient(-45deg, transparent 75%, #2d3442 75%);
            }
            body.dark-mode .op-qrs-note { color: #fca5a5; }
            body.dark-mode .op-qrs-meta { color: #94a3b8; }

            /* Bright Theme */
            body.bright-theme .op-qrs-header { color: #111111; }
            body.bright-theme .op-qrs-header-actions .custom-dialog-close {
                color: #111111 !important;
                background: rgba(255, 255, 255, 0.55) !important;
            }
        `;
        document.head.appendChild(style);
    }

    // =========================================================================
    // 6. STUDIO MODAL CONTROLLER & CANVAS INSERT / UPDATE WIRING
    // =========================================================================
    function readConfigFromElement(editEl) {
        const defaults = {
            data: 'https://openpublisher.app',
            type: 'url',
            color: '#111827',
            color2: '#007670',
            useGradient: false,
            gradDir: '135deg',
            bgcolor: '#ffffff',
            transparentBg: false,
            dotStyle: 'square',
            eyeStyle: 'square',
            useEyeColor: false,
            eyeColor: '#111827',
            ecc: 'M',
            frame: 'none',
            frameText: 'SCAN ME',
            frameColor: '#007670',
            quiet: 3,
            logoType: 'none',
            logoIcon: 'globe',
            logoSize: 20,
            logoSrc: ''
        };
        if (!editEl || editEl.nodeType !== 1) return defaults;

        const g = (attr) => editEl.getAttribute(attr);
        const rawData = g('data-qr-data') || 'https://openpublisher.app';
        const legacyStyle = g('data-qr-style') || '';
        let frame = g('data-qr-frame') || '';
        if (!frame) {
            if (legacyStyle === 'rounded') frame = 'rounded';
            else if (legacyStyle === 'circle') frame = 'circle';
            else frame = 'none';
        }
        const color = normalizeHex(g('data-qr-color'), '#111827');
        const color2 = normalizeHex(g('data-qr-color2'), '#007670');
        const eyeColorAttr = g('data-qr-eye-color') || '';

        return {
            data: rawData,
            type: g('data-qr-type') || '',
            color,
            color2,
            useGradient: g('data-qr-use-gradient') === 'true',
            gradDir: g('data-qr-grad-dir') || '135deg',
            bgcolor: normalizeHex(g('data-qr-bgcolor'), '#ffffff'),
            transparentBg: g('data-qr-transparent') === 'true',
            dotStyle: g('data-qr-dot-style') || 'square',
            eyeStyle: g('data-qr-eye-style') || 'square',
            useEyeColor: !!eyeColorAttr,
            eyeColor: normalizeHex(eyeColorAttr, color),
            ecc: g('data-qr-ecc') || 'M',
            frame,
            frameText: g('data-qr-frame-text') || 'SCAN ME',
            frameColor: normalizeHex(g('data-qr-frame-color'), color),
            quiet: Math.max(1, Math.min(6, parseInt(g('data-qr-quiet'), 10) || (frame === 'none' ? 3 : 2))),
            logoType: g('data-qr-logo-type') || 'none',
            logoIcon: g('data-qr-logo-icon') || 'globe',
            logoSize: Math.max(14, Math.min(26, parseInt(g('data-qr-logo-size'), 10) || 20)),
            logoSrc: g('data-qr-logo-src') || ''
        };
    }

    function stampQrAttributes(target, cfg) {
        if (!target || !target.setAttribute) return;
        const legacyStyle = (cfg.frame === 'circle' || cfg.frame === 'rounded') ? cfg.frame : 'square';
        target.setAttribute('data-type', 'qr');
        target.setAttribute('data-qr-data', String(cfg.data || ''));
        target.setAttribute('data-qr-type', String(cfg.type || 'url'));
        target.setAttribute('data-qr-color', normalizeHex(cfg.color, '#111827'));
        target.setAttribute('data-qr-color2', normalizeHex(cfg.color2, '#007670'));
        target.setAttribute('data-qr-use-gradient', cfg.useGradient ? 'true' : 'false');
        target.setAttribute('data-qr-grad-dir', String(cfg.gradDir || '135deg'));
        target.setAttribute('data-qr-bgcolor', normalizeHex(cfg.bgcolor, '#ffffff'));
        target.setAttribute('data-qr-transparent', cfg.transparentBg ? 'true' : 'false');
        target.setAttribute('data-qr-dot-style', String(cfg.dotStyle || 'square'));
        target.setAttribute('data-qr-eye-style', String(cfg.eyeStyle || 'square'));
        if (cfg.useEyeColor) {
            target.setAttribute('data-qr-eye-color', normalizeHex(cfg.eyeColor, cfg.color));
        } else {
            target.removeAttribute('data-qr-eye-color');
        }
        const hasLogo = (cfg.logoType === 'icon' && !!cfg.logoIcon) || (cfg.logoType === 'upload' && !!cfg.logoSrc);
        target.setAttribute('data-qr-ecc', hasLogo ? 'H' : String(cfg.ecc || 'M'));
        target.setAttribute('data-qr-frame', String(cfg.frame || 'none'));
        target.setAttribute('data-qr-frame-text', String(cfg.frameText || 'SCAN ME'));
        target.setAttribute('data-qr-frame-color', normalizeHex(cfg.frameColor, cfg.color));
        target.setAttribute('data-qr-quiet', String(cfg.quiet || 2));
        target.setAttribute('data-qr-logo-type', String(cfg.logoType || 'none'));
        target.setAttribute('data-qr-logo-icon', String(cfg.logoIcon || 'globe'));
        target.setAttribute('data-qr-logo-size', String(cfg.logoSize || 20));
        if (cfg.logoType === 'upload' && cfg.logoSrc) {
            target.setAttribute('data-qr-logo-src', String(cfg.logoSrc));
        } else {
            target.removeAttribute('data-qr-logo-src');
        }
        target.setAttribute('data-qr-style', legacyStyle);
    }

    function close() {
        const ov = document.getElementById(OVERLAY_ID);
        if (ov) ov.remove();
        if (window._opQrStudioEscHandler) {
            document.removeEventListener('keydown', window._opQrStudioEscHandler);
            window._opQrStudioEscHandler = null;
        }
    }

    function open(editEl) {
        ensureStyles();
        close();

        const isEdit = !!(editEl && editEl.nodeType === 1);
        const cfg = readConfigFromElement(editEl);
        const parsed = parsePayloadToFields(cfg.data, cfg.type);
        cfg.type = parsed.type;
        const fields = parsed.fields;
        let logoFileName = cfg.logoSrc ? tr('Uploaded Logo') : '';
        let lastRender = null;

        const overlay = document.createElement('div');
        overlay.id = OVERLAY_ID;
        overlay.setAttribute('data-html2canvas-ignore', 'true');
        overlay.setAttribute('data-no-i18n', 'true');

        const types = [
            { id: 'url', label: tr('URL'), icon: 'fa-link' },
            { id: 'text', label: tr('Text'), icon: 'fa-align-left' },
            { id: 'wifi', label: tr('Wi-Fi'), icon: 'fa-wifi' },
            { id: 'vcard', label: tr('vCard'), icon: 'fa-address-card' },
            { id: 'email', label: tr('Email'), icon: 'fa-envelope' },
            { id: 'phone', label: tr('Phone'), icon: 'fa-phone' },
            { id: 'sms', label: tr('SMS'), icon: 'fa-comment-dots' }
        ];

        const dotStyles = [
            { id: 'square', label: tr('Square') },
            { id: 'rounded', label: tr('Rounded') },
            { id: 'dots', label: tr('Dots') },
            { id: 'classy', label: tr('Classy') },
            { id: 'diamond', label: tr('Diamond') }
        ];

        const eyeStyles = [
            { id: 'square', label: tr('Square') },
            { id: 'rounded', label: tr('Rounded') },
            { id: 'circle', label: tr('Circle') },
            { id: 'extra-rounded', label: tr('Extra Rounded') }
        ];

        const frameStyles = [
            { id: 'none', label: tr('None') },
            { id: 'rounded', label: tr('Rounded Card') },
            { id: 'circle', label: tr('Circular Badge') },
            { id: 'scan-bottom', label: tr('Bottom Banner') },
            { id: 'scan-top', label: tr('Top Banner') },
            { id: 'brackets', label: tr('Corner Brackets') }
        ];

        const eccLevels = [
            { id: 'L', label: tr('L 7%') },
            { id: 'M', label: tr('M 15%') },
            { id: 'Q', label: tr('Q 25%') },
            { id: 'H', label: tr('H 30%') }
        ];

        overlay.innerHTML = `
            <div class="op-qrs-dialog" id="op-qr-studio-dialog" style="transform: translate(0px, 0px);">
                <div class="custom-dialog-header op-qrs-header" id="op-qr-studio-header">
                    <div class="op-qrs-title">
                        <i class="fas fa-qrcode" aria-hidden="true"></i>
                        <span>${escapeHtml(tr('QR Code Studio'))}</span>
                    </div>
                    <div class="op-qrs-header-actions">
                        <button type="button" class="custom-dialog-close op-qrs-help-btn" id="op-qrs-help-btn" data-help-topic="qr-code" title="${escapeHtml(tr('QR Code Studio Help'))}" aria-label="${escapeHtml(tr('QR Code Studio Help'))}">
                            <i class="fas fa-question" aria-hidden="true"></i>
                        </button>
                        <button type="button" class="custom-dialog-close" id="op-qrs-close-btn" title="${escapeHtml(tr('Close'))}" aria-label="${escapeHtml(tr('Close'))}">
                            <i class="fas fa-times" aria-hidden="true"></i>
                        </button>
                    </div>
                </div>
                <div class="op-qrs-body">
                    <div class="op-qrs-left">
                        <div class="op-qrs-tabs" role="tablist">
                            <button type="button" class="op-qrs-tab-btn active" data-tab="content">${escapeHtml(tr('Content'))}</button>
                            <button type="button" class="op-qrs-tab-btn" data-tab="style">${escapeHtml(tr('Style & Colors'))}</button>
                            <button type="button" class="op-qrs-tab-btn" data-tab="frame">${escapeHtml(tr('Logo & Frame'))}</button>
                        </div>

                        <!-- TAB 1: CONTENT -->
                        <div class="op-qrs-pane active" data-pane="content">
                            <div class="op-qrs-type-pills" id="op-qrs-type-pills">
                                ${types.map(t => `<button type="button" class="op-qrs-pill${cfg.type === t.id ? ' active' : ''}" data-type="${t.id}"><i class="fas ${t.icon}" aria-hidden="true"></i> ${escapeHtml(t.label)}</button>`).join('')}
                            </div>
                            <div id="op-qrs-payload-fields"></div>
                            <div class="op-qrs-field-group" id="op-qrs-encoded-wrap" style="display:none;">
                                <span class="op-qrs-label">${escapeHtml(tr('Encoded QR Payload'))}</span>
                                <div class="op-qrs-encoded-box" id="op-qrs-encoded-preview"></div>
                            </div>
                        </div>

                        <!-- TAB 2: STYLE & COLORS -->
                        <div class="op-qrs-pane" data-pane="style">
                            <div class="op-qrs-section-hdr">${escapeHtml(tr('Designer Presets'))}</div>
                            <div class="op-qrs-presets" id="op-qrs-presets">
                                ${DESIGNER_PRESETS.map(p => `<button type="button" class="op-qrs-preset-btn" data-preset="${p.id}"><span class="op-qrs-preset-dot" style="background:linear-gradient(135deg,${p.swatch},${p.swatch2});"></span><span>${escapeHtml(tr(p.name))}</span></button>`).join('')}
                            </div>

                            <div class="op-qrs-section-hdr">${escapeHtml(tr('Colors & Gradient'))}</div>
                            <div class="op-qrs-inline-row">
                                <button type="button" class="op-qrs-pill${!cfg.useGradient ? ' active' : ''}" id="op-qrs-fill-solid">${escapeHtml(tr('Solid'))}</button>
                                <button type="button" class="op-qrs-pill${cfg.useGradient ? ' active' : ''}" id="op-qrs-fill-grad">${escapeHtml(tr('Gradient'))}</button>
                                <div class="op-qrs-swatch" id="op-qrs-swatch-c1" style="background:${escapeHtml(cfg.color)};" title="${escapeHtml(tr('Foreground Color 1'))}"></div>
                                <div class="op-qrs-swatch" id="op-qrs-swatch-c2" style="background:${escapeHtml(cfg.color2)};${cfg.useGradient ? '' : 'display:none;'}" title="${escapeHtml(tr('Foreground Color 2'))}"></div>
                                <select id="op-qrs-grad-dir" class="op-qrs-select" style="width:auto;${cfg.useGradient ? '' : 'display:none;'}">
                                    <option value="135deg"${cfg.gradDir === '135deg' ? ' selected' : ''}>${escapeHtml(tr('Diagonal'))}</option>
                                    <option value="0deg"${cfg.gradDir === '0deg' ? ' selected' : ''}>${escapeHtml(tr('Horizontal'))}</option>
                                    <option value="90deg"${cfg.gradDir === '90deg' ? ' selected' : ''}>${escapeHtml(tr('Vertical'))}</option>
                                </select>
                            </div>
                            <div class="op-qrs-inline-row">
                                <span class="op-qrs-label">${escapeHtml(tr('Background:'))}</span>
                                <div class="op-qrs-swatch" id="op-qrs-swatch-bg" style="background:${escapeHtml(cfg.bgcolor)};" title="${escapeHtml(tr('Background Color'))}"></div>
                                <label class="op-qrs-check">
                                    <input type="checkbox" id="op-qrs-transparent"${cfg.transparentBg ? ' checked' : ''}>
                                    <span>${escapeHtml(tr('Transparent Background'))}</span>
                                </label>
                            </div>

                            <div class="op-qrs-section-hdr">${escapeHtml(tr('Dot Style'))}</div>
                            <div class="op-qrs-tile-grid-5" id="op-qrs-dot-grid">
                                ${dotStyles.map(d => `<button type="button" class="op-qrs-tile-btn${cfg.dotStyle === d.id ? ' active' : ''}" data-dot="${d.id}">${escapeHtml(d.label)}</button>`).join('')}
                            </div>

                            <div class="op-qrs-section-hdr">${escapeHtml(tr('Corner Eye Style'))}</div>
                            <div class="op-qrs-tile-grid-4" id="op-qrs-eye-grid">
                                ${eyeStyles.map(e => `<button type="button" class="op-qrs-tile-btn${cfg.eyeStyle === e.id ? ' active' : ''}" data-eye="${e.id}">${escapeHtml(e.label)}</button>`).join('')}
                            </div>
                            <div class="op-qrs-inline-row">
                                <label class="op-qrs-check">
                                    <input type="checkbox" id="op-qrs-eye-custom"${cfg.useEyeColor ? ' checked' : ''}>
                                    <span>${escapeHtml(tr('Custom Eye Color'))}</span>
                                </label>
                                <div class="op-qrs-swatch" id="op-qrs-swatch-eye" style="background:${escapeHtml(cfg.eyeColor)};${cfg.useEyeColor ? '' : 'display:none;'}" title="${escapeHtml(tr('Eye Color'))}"></div>
                            </div>

                            <div class="op-qrs-section-hdr" style="display:flex;justify-content:space-between;align-items:center;">
                                <span>${escapeHtml(tr('Error Correction'))}</span>
                                <span class="op-qrs-lock-note" id="op-qrs-ecc-note" style="display:none;">${escapeHtml(tr('Auto H (30%) for logo'))}</span>
                            </div>
                            <div class="op-qrs-tile-grid-4" id="op-qrs-ecc-grid">
                                ${eccLevels.map(ec => `<button type="button" class="op-qrs-tile-btn op-qrs-ecc-btn${cfg.ecc === ec.id ? ' active' : ''}" data-ecc="${ec.id}">${escapeHtml(ec.label)}</button>`).join('')}
                            </div>
                        </div>

                        <!-- TAB 3: LOGO & FRAME -->
                        <div class="op-qrs-pane" data-pane="frame">
                            <div class="op-qrs-section-hdr">${escapeHtml(tr('Center Logo'))}</div>
                            <div class="op-qrs-inline-row" id="op-qrs-logo-mode-row">
                                <button type="button" class="op-qrs-pill${cfg.logoType === 'none' ? ' active' : ''}" data-logo-mode="none">${escapeHtml(tr('None'))}</button>
                                <button type="button" class="op-qrs-pill${cfg.logoType === 'icon' ? ' active' : ''}" data-logo-mode="icon">${escapeHtml(tr('Built-in Icon'))}</button>
                                <button type="button" class="op-qrs-pill${cfg.logoType === 'upload' ? ' active' : ''}" data-logo-mode="upload">${escapeHtml(tr('Upload Logo...'))}</button>
                                <input type="file" id="op-qrs-logo-file" accept="image/*,.tif,.tiff,image/tiff" style="display:none;">
                            </div>
                            <div class="op-qrs-icon-grid" id="op-qrs-icon-grid" style="${cfg.logoType === 'icon' ? '' : 'display:none;'}">
                                ${BUILTIN_ICONS.map(ic => `<button type="button" class="op-qrs-icon-btn${cfg.logoIcon === ic.id ? ' active' : ''}" data-icon="${ic.id}"><svg width="18" height="18" viewBox="0 0 24 24">${ic.path.replace(/CURRENT/g, 'currentColor')}</svg><span>${escapeHtml(tr(ic.label))}</span></button>`).join('')}
                            </div>
                            <div class="op-qrs-inline-row" id="op-qrs-upload-info" style="${cfg.logoType === 'upload' ? '' : 'display:none;'}">
                                <button type="button" class="op-qrs-btn op-qrs-btn-sm" id="op-qrs-pick-logo-btn"><i class="fas fa-upload" aria-hidden="true"></i> ${escapeHtml(tr('Choose Logo Image'))}</button>
                                <span class="op-qrs-meta" id="op-qrs-logo-filename">${escapeHtml(logoFileName || tr('No logo selected'))}</span>
                                <button type="button" class="op-qrs-btn op-qrs-btn-sm" id="op-qrs-clear-logo-btn" style="${cfg.logoSrc ? '' : 'display:none;'}">${escapeHtml(tr('Clear'))}</button>
                            </div>
                            <div class="op-qrs-inline-row" id="op-qrs-logo-size-row" style="${cfg.logoType !== 'none' ? '' : 'display:none;'}">
                                <span class="op-qrs-label">${escapeHtml(tr('Logo Size:'))}</span>
                                <input type="range" class="op-qrs-range" id="op-qrs-logo-size" min="14" max="26" value="${cfg.logoSize}">
                                <span class="op-qrs-ratio" id="op-qrs-logo-size-val">${cfg.logoSize}%</span>
                            </div>

                            <div class="op-qrs-section-hdr">${escapeHtml(tr('Frame Style'))}</div>
                            <div class="op-qrs-tile-grid-3" id="op-qrs-frame-grid">
                                ${frameStyles.map(fr => `<button type="button" class="op-qrs-tile-btn${cfg.frame === fr.id ? ' active' : ''}" data-frame="${fr.id}">${escapeHtml(fr.label)}</button>`).join('')}
                            </div>
                            <div class="op-qrs-field-row" id="op-qrs-frame-opts-row" style="${cfg.frame !== 'none' ? '' : 'display:none;'}">
                                <div class="op-qrs-field-group" id="op-qrs-caption-wrap" style="${(cfg.frame === 'scan-bottom' || cfg.frame === 'scan-top' || cfg.frame === 'brackets') ? '' : 'display:none;'}">
                                    <label class="op-qrs-label" for="op-qrs-frame-text">${escapeHtml(tr('Frame Caption'))}</label>
                                    <input type="text" class="op-qrs-input" id="op-qrs-frame-text" maxlength="28" value="${escapeHtml(cfg.frameText)}">
                                </div>
                                <div class="op-qrs-field-group">
                                    <span class="op-qrs-label">${escapeHtml(tr('Frame Accent Color'))}</span>
                                    <div class="op-qrs-inline-row" style="margin-top:3px;">
                                        <div class="op-qrs-swatch" id="op-qrs-swatch-frame" style="background:${escapeHtml(cfg.frameColor)};"></div>
                                        <span class="op-qrs-meta" id="op-qrs-frame-hex">${escapeHtml(cfg.frameColor.toUpperCase())}</span>
                                    </div>
                                </div>
                            </div>
                            <div class="op-qrs-inline-row">
                                <span class="op-qrs-label">${escapeHtml(tr('Quiet Zone:'))}</span>
                                <input type="range" class="op-qrs-range" id="op-qrs-quiet" min="1" max="6" value="${cfg.quiet}">
                                <span class="op-qrs-ratio" id="op-qrs-quiet-val">${cfg.quiet}</span>
                            </div>
                        </div>
                    </div>

                    <!-- RIGHT COLUMN: LIVE VECTOR PREVIEW & SCANNABILITY METER -->
                    <div class="op-qrs-right">
                        <div class="op-qrs-stage${cfg.transparentBg ? ' is-checker' : ''}" id="op-qrs-stage">
                            <img id="op-qrs-preview-img" alt="QR Code Preview">
                        </div>
                        <div class="op-qrs-error" id="op-qrs-error"></div>
                        <div class="op-qrs-meter" id="op-qrs-meter">
                            <div class="op-qrs-meter-top">
                                <span class="op-qrs-badge high" id="op-qrs-badge">${escapeHtml(tr('High Scannability'))}</span>
                                <span class="op-qrs-ratio" id="op-qrs-ratio">18.1:1</span>
                            </div>
                            <div class="op-qrs-meta" id="op-qrs-matrix-info"></div>
                            <div class="op-qrs-note" id="op-qrs-note" style="display:none;"></div>
                        </div>
                    </div>
                </div>
                <div class="op-qrs-footer">
                    <button type="button" class="op-qrs-btn" id="op-qrs-download-svg">
                        <i class="fas fa-download" aria-hidden="true"></i> ${escapeHtml(tr('Download SVG'))}
                    </button>
                    <div class="op-qrs-footer-right">
                        <button type="button" class="op-qrs-btn" id="op-qrs-cancel-btn">${escapeHtml(tr('Cancel'))}</button>
                        <button type="button" class="op-qrs-btn op-qrs-btn-primary" id="op-qrs-submit-btn">
                            <i class="fas fa-check" aria-hidden="true"></i> ${escapeHtml(isEdit ? tr('Update QR Code') : tr('Insert QR Code'))}
                        </button>
                    </div>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        const dialogBox = overlay.querySelector('#op-qr-studio-dialog');
        const headerEl = overlay.querySelector('#op-qr-studio-header');
        if (typeof DialogSystem !== 'undefined' && typeof DialogSystem.makeDraggable === 'function') {
            DialogSystem.makeDraggable(dialogBox, headerEl);
        }

        // Open Help button wiring
        const helpBtn = overlay.querySelector('#op-qrs-help-btn');
        if (helpBtn) {
            helpBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (window.OpenPublisherHelp && typeof window.OpenPublisherHelp.open === 'function') {
                    window.OpenPublisherHelp.open('qr-code');
                }
            });
        }
        overlay.querySelector('#op-qrs-close-btn').addEventListener('click', close);
        overlay.querySelector('#op-qrs-cancel-btn').addEventListener('click', close);
        overlay.addEventListener('mousedown', (e) => {
            if (e.target === overlay) close();
        });
        window._opQrStudioEscHandler = (e) => {
            if (e.key === 'Escape') close();
        };
        document.addEventListener('keydown', window._opQrStudioEscHandler);

        // Color picker helper
        function bindSwatch(elId, getVal, onPick) {
            const sw = overlay.querySelector('#' + elId);
            if (!sw) return;
            sw.addEventListener('click', () => {
                const cur = getVal();
                if (typeof CustomColorPicker !== 'undefined' && typeof CustomColorPicker.open === 'function') {
                    CustomColorPicker.open(sw, cur, (chosen) => {
                        const hex = normalizeHex(chosen, cur);
                        sw.style.background = hex;
                        onPick(hex);
                        updatePreview();
                    });
                } else {
                    const inp = document.createElement('input');
                    inp.type = 'color';
                    inp.value = cur;
                    inp.oninput = () => {
                        const hex = normalizeHex(inp.value, cur);
                        sw.style.background = hex;
                        onPick(hex);
                        updatePreview();
                    };
                    inp.click();
                }
            });
        }

        // Render Payload Fields for Active Type
        const fieldsHost = overlay.querySelector('#op-qrs-payload-fields');
        const encodedWrap = overlay.querySelector('#op-qrs-encoded-wrap');
        const encodedPreview = overlay.querySelector('#op-qrs-encoded-preview');

        function renderPayloadFields() {
            const t = cfg.type;
            let html = '';
            if (t === 'url') {
                html = `
                    <div class="op-qrs-field-group">
                        <label class="op-qrs-label" for="op-qrs-f-url">${escapeHtml(tr('Website URL'))}</label>
                        <input type="url" class="op-qrs-input" id="op-qrs-f-url" placeholder="https://example.com" value="${escapeHtml(fields.url)}">
                    </div>`;
            } else if (t === 'text') {
                html = `
                    <div class="op-qrs-field-group">
                        <label class="op-qrs-label" for="op-qrs-f-text">${escapeHtml(tr('Plain Text'))}</label>
                        <textarea class="op-qrs-textarea" id="op-qrs-f-text" placeholder="${escapeHtml(tr('Enter text, event details, or notes...'))}">${escapeHtml(fields.text)}</textarea>
                    </div>`;
            } else if (t === 'wifi') {
                html = `
                    <div class="op-qrs-field-row">
                        <div class="op-qrs-field-group">
                            <label class="op-qrs-label" for="op-qrs-f-wssid">${escapeHtml(tr('Network Name (SSID)'))}</label>
                            <input type="text" class="op-qrs-input" id="op-qrs-f-wssid" placeholder="MyWiFi" value="${escapeHtml(fields.wifiSsid)}">
                        </div>
                        <div class="op-qrs-field-group">
                            <label class="op-qrs-label" for="op-qrs-f-wsec">${escapeHtml(tr('Security'))}</label>
                            <select class="op-qrs-select" id="op-qrs-f-wsec">
                                <option value="WPA"${fields.wifiSec === 'WPA' ? ' selected' : ''}>WPA / WPA2</option>
                                <option value="WEP"${fields.wifiSec === 'WEP' ? ' selected' : ''}>WEP</option>
                                <option value="nopass"${fields.wifiSec === 'nopass' ? ' selected' : ''}>${escapeHtml(tr('Open (No Password)'))}</option>
                            </select>
                        </div>
                    </div>
                    <div class="op-qrs-field-row">
                        <div class="op-qrs-field-group">
                            <label class="op-qrs-label" for="op-qrs-f-wpass">${escapeHtml(tr('Password'))}</label>
                            <input type="text" class="op-qrs-input" id="op-qrs-f-wpass" value="${escapeHtml(fields.wifiPass)}">
                        </div>
                        <div class="op-qrs-field-group" style="justify-content:flex-end;">
                            <label class="op-qrs-check" style="padding-bottom:6px;">
                                <input type="checkbox" id="op-qrs-f-whid"${fields.wifiHidden ? ' checked' : ''}>
                                <span>${escapeHtml(tr('Hidden Network'))}</span>
                            </label>
                        </div>
                    </div>`;
            } else if (t === 'vcard') {
                html = `
                    <div class="op-qrs-field-row">
                        <div class="op-qrs-field-group">
                            <label class="op-qrs-label" for="op-qrs-f-vname">${escapeHtml(tr('Full Name'))}</label>
                            <input type="text" class="op-qrs-input" id="op-qrs-f-vname" value="${escapeHtml(fields.vcName)}">
                        </div>
                        <div class="op-qrs-field-group">
                            <label class="op-qrs-label" for="op-qrs-f-vorg">${escapeHtml(tr('Organization'))}</label>
                            <input type="text" class="op-qrs-input" id="op-qrs-f-vorg" value="${escapeHtml(fields.vcOrg)}">
                        </div>
                    </div>
                    <div class="op-qrs-field-row">
                        <div class="op-qrs-field-group">
                            <label class="op-qrs-label" for="op-qrs-f-vtel">${escapeHtml(tr('Phone'))}</label>
                            <input type="tel" class="op-qrs-input" id="op-qrs-f-vtel" value="${escapeHtml(fields.vcTel)}">
                        </div>
                        <div class="op-qrs-field-group">
                            <label class="op-qrs-label" for="op-qrs-f-vmail">${escapeHtml(tr('Email'))}</label>
                            <input type="email" class="op-qrs-input" id="op-qrs-f-vmail" value="${escapeHtml(fields.vcEmail)}">
                        </div>
                    </div>
                    <div class="op-qrs-field-group">
                        <label class="op-qrs-label" for="op-qrs-f-vurl">${escapeHtml(tr('Website'))}</label>
                        <input type="url" class="op-qrs-input" id="op-qrs-f-vurl" value="${escapeHtml(fields.vcUrl)}">
                    </div>`;
            } else if (t === 'email') {
                html = `
                    <div class="op-qrs-field-row">
                        <div class="op-qrs-field-group">
                            <label class="op-qrs-label" for="op-qrs-f-eto">${escapeHtml(tr('Recipient Email'))}</label>
                            <input type="email" class="op-qrs-input" id="op-qrs-f-eto" placeholder="hello@example.com" value="${escapeHtml(fields.emailTo)}">
                        </div>
                        <div class="op-qrs-field-group">
                            <label class="op-qrs-label" for="op-qrs-f-esub">${escapeHtml(tr('Subject'))}</label>
                            <input type="text" class="op-qrs-input" id="op-qrs-f-esub" value="${escapeHtml(fields.emailSub)}">
                        </div>
                    </div>
                    <div class="op-qrs-field-group">
                        <label class="op-qrs-label" for="op-qrs-f-ebody">${escapeHtml(tr('Message'))}</label>
                        <textarea class="op-qrs-textarea" id="op-qrs-f-ebody" style="min-height:54px;">${escapeHtml(fields.emailBody)}</textarea>
                    </div>`;
            } else if (t === 'phone') {
                html = `
                    <div class="op-qrs-field-group">
                        <label class="op-qrs-label" for="op-qrs-f-pnum">${escapeHtml(tr('Phone Number'))}</label>
                        <input type="tel" class="op-qrs-input" id="op-qrs-f-pnum" placeholder="+1 555 0199" value="${escapeHtml(fields.phoneNum)}">
                    </div>`;
            } else if (t === 'sms') {
                html = `
                    <div class="op-qrs-field-group">
                        <label class="op-qrs-label" for="op-qrs-f-snum">${escapeHtml(tr('Phone Number'))}</label>
                        <input type="tel" class="op-qrs-input" id="op-qrs-f-snum" placeholder="+1 555 0199" value="${escapeHtml(fields.smsNum)}">
                    </div>
                    <div class="op-qrs-field-group">
                        <label class="op-qrs-label" for="op-qrs-f-smsg">${escapeHtml(tr('SMS Message'))}</label>
                        <textarea class="op-qrs-textarea" id="op-qrs-f-smsg" style="min-height:56px;">${escapeHtml(fields.smsMsg)}</textarea>
                    </div>`;
            }
            fieldsHost.innerHTML = html;

            const wire = (id, key, isCheck) => {
                const node = fieldsHost.querySelector('#' + id);
                if (!node) return;
                node.addEventListener(isCheck ? 'change' : 'input', () => {
                    fields[key] = isCheck ? node.checked : node.value;
                    updatePreview();
                });
                if (node.tagName === 'SELECT') {
                    node.addEventListener('change', () => {
                        fields[key] = node.value;
                        updatePreview();
                    });
                }
            };
            wire('op-qrs-f-url', 'url');
            wire('op-qrs-f-text', 'text');
            wire('op-qrs-f-wssid', 'wifiSsid');
            wire('op-qrs-f-wsec', 'wifiSec');
            wire('op-qrs-f-wpass', 'wifiPass');
            wire('op-qrs-f-whid', 'wifiHidden', true);
            wire('op-qrs-f-vname', 'vcName');
            wire('op-qrs-f-vorg', 'vcOrg');
            wire('op-qrs-f-vtel', 'vcTel');
            wire('op-qrs-f-vmail', 'vcEmail');
            wire('op-qrs-f-vurl', 'vcUrl');
            wire('op-qrs-f-eto', 'emailTo');
            wire('op-qrs-f-esub', 'emailSub');
            wire('op-qrs-f-ebody', 'emailBody');
            wire('op-qrs-f-pnum', 'phoneNum');
            wire('op-qrs-f-snum', 'smsNum');
            wire('op-qrs-f-smsg', 'smsMsg');
        }

        function syncControlsFromConfig() {
            overlay.querySelector('#op-qrs-fill-solid').classList.toggle('active', !cfg.useGradient);
            overlay.querySelector('#op-qrs-fill-grad').classList.toggle('active', !!cfg.useGradient);
            overlay.querySelector('#op-qrs-swatch-c1').style.background = cfg.color;
            const sw2 = overlay.querySelector('#op-qrs-swatch-c2');
            sw2.style.background = cfg.color2;
            sw2.style.display = cfg.useGradient ? '' : 'none';
            const gd = overlay.querySelector('#op-qrs-grad-dir');
            gd.value = cfg.gradDir;
            gd.style.display = cfg.useGradient ? '' : 'none';

            overlay.querySelector('#op-qrs-swatch-bg').style.background = cfg.bgcolor;
            overlay.querySelector('#op-qrs-transparent').checked = !!cfg.transparentBg;
            overlay.querySelector('#op-qrs-stage').classList.toggle('is-checker', !!cfg.transparentBg);

            overlay.querySelectorAll('#op-qrs-dot-grid [data-dot]').forEach(b => b.classList.toggle('active', b.dataset.dot === cfg.dotStyle));
            overlay.querySelectorAll('#op-qrs-eye-grid [data-eye]').forEach(b => b.classList.toggle('active', b.dataset.eye === cfg.eyeStyle));
            overlay.querySelector('#op-qrs-eye-custom').checked = !!cfg.useEyeColor;
            const swe = overlay.querySelector('#op-qrs-swatch-eye');
            swe.style.background = cfg.eyeColor;
            swe.style.display = cfg.useEyeColor ? '' : 'none';

            const hasLogo = (cfg.logoType === 'icon' && !!cfg.logoIcon) || (cfg.logoType === 'upload' && !!cfg.logoSrc);
            overlay.querySelector('#op-qrs-ecc-note').style.display = hasLogo ? '' : 'none';
            overlay.querySelectorAll('#op-qrs-ecc-grid [data-ecc]').forEach(b => {
                const eff = hasLogo ? 'H' : cfg.ecc;
                b.classList.toggle('active', b.dataset.ecc === eff);
                b.disabled = hasLogo && b.dataset.ecc !== 'H';
            });

            overlay.querySelectorAll('#op-qrs-logo-mode-row [data-logo-mode]').forEach(b => b.classList.toggle('active', b.dataset.logoMode === cfg.logoType));
            overlay.querySelector('#op-qrs-icon-grid').style.display = cfg.logoType === 'icon' ? '' : 'none';
            overlay.querySelectorAll('#op-qrs-icon-grid [data-icon]').forEach(b => b.classList.toggle('active', b.dataset.icon === cfg.logoIcon));
            overlay.querySelector('#op-qrs-upload-info').style.display = cfg.logoType === 'upload' ? '' : 'none';
            overlay.querySelector('#op-qrs-logo-filename').textContent = logoFileName || tr('No logo selected');
            overlay.querySelector('#op-qrs-clear-logo-btn').style.display = cfg.logoSrc ? '' : 'none';
            overlay.querySelector('#op-qrs-logo-size-row').style.display = cfg.logoType !== 'none' ? '' : 'none';
            overlay.querySelector('#op-qrs-logo-size').value = String(cfg.logoSize);
            overlay.querySelector('#op-qrs-logo-size-val').textContent = cfg.logoSize + '%';

            overlay.querySelectorAll('#op-qrs-frame-grid [data-frame]').forEach(b => b.classList.toggle('active', b.dataset.frame === cfg.frame));
            const hasCaption = cfg.frame === 'scan-bottom' || cfg.frame === 'scan-top' || cfg.frame === 'brackets';
            overlay.querySelector('#op-qrs-frame-opts-row').style.display = cfg.frame !== 'none' ? '' : 'none';
            overlay.querySelector('#op-qrs-caption-wrap').style.display = hasCaption ? '' : 'none';
            overlay.querySelector('#op-qrs-frame-text').value = cfg.frameText;
            overlay.querySelector('#op-qrs-swatch-frame').style.background = cfg.frameColor;
            overlay.querySelector('#op-qrs-frame-hex').textContent = cfg.frameColor.toUpperCase();
            overlay.querySelector('#op-qrs-quiet').value = String(cfg.quiet);
            overlay.querySelector('#op-qrs-quiet-val').textContent = String(cfg.quiet);
        }

        function updatePreview() {
            cfg.data = composePayload(cfg.type, fields);
            const showEncoded = cfg.type !== 'url' && cfg.type !== 'text';
            encodedWrap.style.display = showEncoded ? '' : 'none';
            if (showEncoded) encodedPreview.textContent = cfg.data;

            const errBox = overlay.querySelector('#op-qrs-error');
            const submitBtn = overlay.querySelector('#op-qrs-submit-btn');
            const imgEl = overlay.querySelector('#op-qrs-preview-img');
            const matrixInfo = overlay.querySelector('#op-qrs-matrix-info');

            try {
                const rendered = renderSvg(cfg);
                lastRender = rendered;
                imgEl.src = rendered.dataUri;
                errBox.style.display = 'none';
                submitBtn.disabled = false;
                matrixInfo.textContent = `${rendered.matrix.size}x${rendered.matrix.size} (V${rendered.matrix.version}) - ECC ${rendered.matrix.ecc}`;
            } catch (err) {
                lastRender = null;
                errBox.textContent = (err && err.code === 'CAPACITY_EXCEEDED')
                    ? tr('Content is too long for a scannable QR code. Shorten the text or lower Error Correction.')
                    : (err && err.message ? err.message : tr('Failed to generate QR code.'));
                errBox.style.display = 'block';
                submitBtn.disabled = true;
            }

            const scan = evaluateScannability(cfg);
            const badge = overlay.querySelector('#op-qrs-badge');
            badge.className = 'op-qrs-badge ' + scan.level;
            badge.textContent = scan.label;
            overlay.querySelector('#op-qrs-ratio').textContent = scan.ratioText;
            const noteEl = overlay.querySelector('#op-qrs-note');
            if (scan.note) {
                noteEl.textContent = scan.note;
                noteEl.style.display = '';
            } else {
                noteEl.style.display = 'none';
            }
        }

        // Wire Tabs
        overlay.querySelectorAll('.op-qrs-tab-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const tab = btn.dataset.tab;
                overlay.querySelectorAll('.op-qrs-tab-btn').forEach(b => b.classList.toggle('active', b === btn));
                overlay.querySelectorAll('.op-qrs-pane').forEach(p => p.classList.toggle('active', p.dataset.pane === tab));
            });
        });

        // Wire Payload Type Pills
        overlay.querySelectorAll('#op-qrs-type-pills [data-type]').forEach(btn => {
            btn.addEventListener('click', () => {
                cfg.type = btn.dataset.type;
                overlay.querySelectorAll('#op-qrs-type-pills [data-type]').forEach(b => b.classList.toggle('active', b === btn));
                renderPayloadFields();
                updatePreview();
            });
        });

        // Wire Designer Presets
        overlay.querySelectorAll('#op-qrs-presets [data-preset]').forEach(btn => {
            btn.addEventListener('click', () => {
                const preset = DESIGNER_PRESETS.find(p => p.id === btn.dataset.preset);
                if (!preset) return;
                Object.assign(cfg, preset.cfg);
                syncControlsFromConfig();
                updatePreview();
            });
        });

        // Wire Style Controls
        overlay.querySelector('#op-qrs-fill-solid').addEventListener('click', () => {
            cfg.useGradient = false;
            syncControlsFromConfig();
            updatePreview();
        });
        overlay.querySelector('#op-qrs-fill-grad').addEventListener('click', () => {
            cfg.useGradient = true;
            syncControlsFromConfig();
            updatePreview();
        });
        overlay.querySelector('#op-qrs-grad-dir').addEventListener('change', (e) => {
            cfg.gradDir = e.target.value;
            updatePreview();
        });
        bindSwatch('op-qrs-swatch-c1', () => cfg.color, (c) => { cfg.color = c; });
        bindSwatch('op-qrs-swatch-c2', () => cfg.color2, (c) => { cfg.color2 = c; });
        bindSwatch('op-qrs-swatch-bg', () => cfg.bgcolor, (c) => { cfg.bgcolor = c; });
        bindSwatch('op-qrs-swatch-eye', () => cfg.eyeColor, (c) => { cfg.eyeColor = c; });
        bindSwatch('op-qrs-swatch-frame', () => cfg.frameColor, (c) => {
            cfg.frameColor = c;
            overlay.querySelector('#op-qrs-frame-hex').textContent = c.toUpperCase();
        });

        overlay.querySelector('#op-qrs-transparent').addEventListener('change', (e) => {
            cfg.transparentBg = e.target.checked;
            overlay.querySelector('#op-qrs-stage').classList.toggle('is-checker', cfg.transparentBg);
            updatePreview();
        });
        overlay.querySelectorAll('#op-qrs-dot-grid [data-dot]').forEach(btn => {
            btn.addEventListener('click', () => {
                cfg.dotStyle = btn.dataset.dot;
                syncControlsFromConfig();
                updatePreview();
            });
        });
        overlay.querySelectorAll('#op-qrs-eye-grid [data-eye]').forEach(btn => {
            btn.addEventListener('click', () => {
                cfg.eyeStyle = btn.dataset.eye;
                syncControlsFromConfig();
                updatePreview();
            });
        });
        overlay.querySelector('#op-qrs-eye-custom').addEventListener('change', (e) => {
            cfg.useEyeColor = e.target.checked;
            syncControlsFromConfig();
            updatePreview();
        });
        overlay.querySelectorAll('#op-qrs-ecc-grid [data-ecc]').forEach(btn => {
            btn.addEventListener('click', () => {
                if (btn.disabled) return;
                cfg.ecc = btn.dataset.ecc;
                syncControlsFromConfig();
                updatePreview();
            });
        });

        // Wire Logo & Frame Controls
        const logoFileInput = overlay.querySelector('#op-qrs-logo-file');
        overlay.querySelectorAll('#op-qrs-logo-mode-row [data-logo-mode]').forEach(btn => {
            btn.addEventListener('click', () => {
                cfg.logoType = btn.dataset.logoMode;
                syncControlsFromConfig();
                updatePreview();
                if (cfg.logoType === 'upload' && !cfg.logoSrc) {
                    logoFileInput.value = '';
                    logoFileInput.click();
                }
            });
        });
        overlay.querySelectorAll('#op-qrs-icon-grid [data-icon]').forEach(btn => {
            btn.addEventListener('click', () => {
                cfg.logoIcon = btn.dataset.icon;
                cfg.logoType = 'icon';
                syncControlsFromConfig();
                updatePreview();
            });
        });
        overlay.querySelector('#op-qrs-pick-logo-btn').addEventListener('click', () => {
            logoFileInput.value = '';
            logoFileInput.click();
        });
        logoFileInput.addEventListener('change', () => {
            const file = logoFileInput.files && logoFileInput.files[0];
            if (!file) return;
            const applyLogoUrl = (url) => {
                if (!url) return;
                cfg.logoType = 'upload';
                cfg.logoSrc = url;
                logoFileName = file.name || tr('Uploaded Logo');
                syncControlsFromConfig();
                updatePreview();
            };
            const readStd = () => {
                const reader = new FileReader();
                reader.onload = (ev) => applyLogoUrl(ev.target && ev.target.result);
                reader.readAsDataURL(file);
            };
            if (window.OP_TIFF && typeof window.OP_TIFF.isTiffFileOrMagic === 'function') {
                window.OP_TIFF.isTiffFileOrMagic(file).then((isTiff) => {
                    if (isTiff && typeof window.OP_TIFF.decodeFileToDataUrl === 'function') {
                        window.OP_TIFF.decodeFileToDataUrl(file, applyLogoUrl);
                    } else {
                        readStd();
                    }
                }).catch(readStd);
            } else {
                readStd();
            }
        });
        overlay.querySelector('#op-qrs-clear-logo-btn').addEventListener('click', () => {
            cfg.logoSrc = '';
            cfg.logoType = 'none';
            logoFileName = '';
            syncControlsFromConfig();
            updatePreview();
        });
        overlay.querySelector('#op-qrs-logo-size').addEventListener('input', (e) => {
            cfg.logoSize = parseInt(e.target.value, 10) || 20;
            overlay.querySelector('#op-qrs-logo-size-val').textContent = cfg.logoSize + '%';
            updatePreview();
        });

        overlay.querySelectorAll('#op-qrs-frame-grid [data-frame]').forEach(btn => {
            btn.addEventListener('click', () => {
                cfg.frame = btn.dataset.frame;
                if (cfg.frame === 'none' && cfg.quiet < 2) cfg.quiet = 3;
                syncControlsFromConfig();
                updatePreview();
            });
        });
        overlay.querySelector('#op-qrs-frame-text').addEventListener('input', (e) => {
            cfg.frameText = e.target.value;
            updatePreview();
        });
        overlay.querySelector('#op-qrs-quiet').addEventListener('input', (e) => {
            cfg.quiet = parseInt(e.target.value, 10) || 2;
            overlay.querySelector('#op-qrs-quiet-val').textContent = String(cfg.quiet);
            updatePreview();
        });

        // Download SVG button
        overlay.querySelector('#op-qrs-download-svg').addEventListener('click', () => {
            if (!lastRender) return;
            const blob = new Blob([lastRender.svg], { type: 'image/svg+xml;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'openpublisher-qrcode.svg';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        });

        // Insert / Update CTA
        overlay.querySelector('#op-qrs-submit-btn').addEventListener('click', () => {
            if (!lastRender) return;
            const finalDataUrl = lastRender.dataUri;

            if (isEdit) {
                stampQrAttributes(editEl, cfg);
                const existingImg = editEl.querySelector('.element-content img') || editEl.querySelector('img');
                if (existingImg) {
                    existingImg.src = finalDataUrl;
                    existingImg.style.objectFit = 'contain';
                } else {
                    const contentEl = editEl.querySelector('.element-content');
                    if (contentEl) {
                        contentEl.innerHTML = `<div style="width:100%; height:100%; pointer-events:none;"><img src="${finalDataUrl}" style="width:100%; height:100%; object-fit:contain; pointer-events:none;"></div>`;
                    }
                }
                if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
                if (typeof window.pushHistory === 'function') window.pushHistory();
                close();
                return;
            }

            if (typeof window.createWrapper === 'function') {
                const imgHtml = `<div style="width:100%; height:100%; pointer-events:none;"><img src="${finalDataUrl}" style="width:100%; height:100%; object-fit:contain; pointer-events:none;"></div>`;
                const createdEl = window.createWrapper(imgHtml);
                const targetEl = createdEl || (typeof state !== 'undefined' ? state.selectedEl : null);
                if (targetEl) {
                    stampQrAttributes(targetEl, cfg);
                    const hasTallBanner = cfg.frame === 'scan-bottom' || cfg.frame === 'scan-top';
                    const hasBracketCap = cfg.frame === 'brackets' && String(cfg.frameText || '').trim().length > 0;
                    targetEl.style.width = '160px';
                    targetEl.style.height = hasTallBanner ? '192px' : (hasBracketCap ? '182px' : '160px');
                    if (typeof window.applyDefaultImageLockRatio === 'function') {
                        window.applyDefaultImageLockRatio(targetEl, parseFloat(targetEl.style.width), parseFloat(targetEl.style.height));
                    }
                    if (typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
                    if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
                    if (typeof window.pushHistory === 'function') window.pushHistory();
                }
            }
            close();
        });

        renderPayloadFields();
        syncControlsFromConfig();
        updatePreview();
    }

    window.QRCodeStudio = {
        encodeMatrix,
        renderSvg,
        composePayload,
        parsePayloadToFields,
        evaluateScannability,
        open,
        close
    };
    window.showQRCodeModal = function(editEl = null) {
        return open(editEl);
    };
})(window);
