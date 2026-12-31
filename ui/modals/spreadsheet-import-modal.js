/**
 * OpenPublisher - Excel / CSV / TSV Spreadsheet Import Assistant Modal (v5.34.3)
 * 100% client-side, offline-capable spreadsheet parser and live table studio for
 * .xlsx, .xls, .csv, and .tsv files with multi-sheet switching, RFC 4180 CSV/TSV
 * delimiter detection, Excel style & merge preservation, and native table insertion.
 */
(function (window) {
    'use strict';

    const OVERLAY_ID = 'op-sheet-import-overlay';
    const DIALOG_ID = 'op-sheet-import-dialog';
    const STYLE_ID = 'op-sheet-import-style';
    const PICKER_ID = 'op-sheet-import-file-input';
    const PREVIEW_MAX_ROWS = 50;

    function tr(str, params) {
        if (window.OPI18n && typeof window.OPI18n.t === 'function') {
            return window.OPI18n.t(str, params);
        }
        if (Array.isArray(params) && params.length) {
            return String(str).replace(/\{(\d+)\}/g, (_, idx) => {
                const v = params[parseInt(idx, 10)];
                return v !== undefined && v !== null ? String(v) : '';
            });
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

    function formatCellHtml(text) {
        const escaped = escapeHtml(text == null ? '' : String(text));
        return escaped.replace(/\r\n|\r|\n/g, '<br>') || '&nbsp;';
    }

    // =========================================================================
    // 1. TABLE THEMES & EXCEL THEME COLOR FALLBACKS
    // =========================================================================
    const TABLE_THEMES = [
        {
            id: 'teal',
            name: 'Publisher Teal',
            swatch: '#007670',
            headerBg: '#007670',
            headerText: '#ffffff',
            bandBg: '#f0fdfa',
            border: '#cbd5e1'
        },
        {
            id: 'slate',
            name: 'Classic Slate',
            swatch: '#334155',
            headerBg: '#334155',
            headerText: '#ffffff',
            bandBg: '#f8fafc',
            border: '#cbd5e1'
        },
        {
            id: 'ocean',
            name: 'Ocean Blue',
            swatch: '#1d4ed8',
            headerBg: '#1d4ed8',
            headerText: '#ffffff',
            bandBg: '#eff6ff',
            border: '#bfdbfe'
        },
        {
            id: 'forest',
            name: 'Forest Green',
            swatch: '#15803d',
            headerBg: '#15803d',
            headerText: '#ffffff',
            bandBg: '#f0fdf4',
            border: '#bbf7d0'
        },
        {
            id: 'amber',
            name: 'Warm Amber',
            swatch: '#b45309',
            headerBg: '#b45309',
            headerText: '#ffffff',
            bandBg: '#fffbeb',
            border: '#fde68a'
        },
        {
            id: 'minimal',
            name: 'Minimal Gray',
            swatch: '#94a3b8',
            headerBg: '#f1f5f9',
            headerText: '#0f172a',
            bandBg: '#f8fafc',
            border: '#cbd5e1'
        }
    ];

    const OFFICE_THEME_PALETTE = [
        '#ffffff', '#000000', '#e7e6e6', '#44546a',
        '#4472c4', '#ed7d31', '#a5a5a5', '#ffc000',
        '#5b9bd5', '#70ad47'
    ];

    function applyExcelTint(hex, tint) {
        if (!hex || !Number.isFinite(tint) || tint === 0) return hex;
        const clean = hex.replace('#', '');
        if (clean.length !== 6) return hex;
        let r = parseInt(clean.slice(0, 2), 16);
        let g = parseInt(clean.slice(2, 4), 16);
        let b = parseInt(clean.slice(4, 6), 16);
        const adj = (c) => {
            if (tint > 0) return Math.round(c + (255 - c) * tint);
            return Math.round(c * (1 + tint));
        };
        r = Math.max(0, Math.min(255, adj(r)));
        g = Math.max(0, Math.min(255, adj(g)));
        b = Math.max(0, Math.min(255, adj(b)));
        return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
    }

    function resolveExcelColor(colorObj) {
        if (!colorObj || typeof colorObj !== 'object') return '';
        if (typeof colorObj.argb === 'string' && colorObj.argb.length >= 6) {
            const argb = colorObj.argb.trim().toUpperCase();
            if (argb.length === 8) {
                const alphaHex = argb.slice(0, 2);
                const rgb = argb.slice(2);
                if (alphaHex === '00') return '';
                if (alphaHex === 'FF') return '#' + rgb;
                const a = (parseInt(alphaHex, 16) / 255).toFixed(2);
                const r = parseInt(rgb.slice(0, 2), 16);
                const g = parseInt(rgb.slice(2, 4), 16);
                const b = parseInt(rgb.slice(4, 6), 16);
                return `rgba(${r},${g},${b},${a})`;
            }
            if (/^[0-9A-F]{6}$/.test(argb)) return '#' + argb;
        }
        if (typeof colorObj.theme === 'number' && OFFICE_THEME_PALETTE[colorObj.theme]) {
            const base = OFFICE_THEME_PALETTE[colorObj.theme];
            return typeof colorObj.tint === 'number' ? applyExcelTint(base, colorObj.tint) : base;
        }
        return '';
    }

    // =========================================================================
    // 2. RFC 4180 DELIMITED (CSV / TSV) PARSER & AUTO-DETECTOR
    // =========================================================================
    function detectDelimiter(rawText, fallbackHint) {
        const clean = String(rawText || '').replace(/^\uFEFF/, '');
        const lines = [];
        let cur = '';
        let inQuotes = false;
        for (let i = 0; i < clean.length && lines.length < 20; i++) {
            const ch = clean[i];
            if (ch === '"') {
                if (inQuotes && clean[i + 1] === '"') {
                    cur += '""';
                    i++;
                } else {
                    inQuotes = !inQuotes;
                    cur += ch;
                }
            } else if ((ch === '\n' || ch === '\r') && !inQuotes) {
                if (ch === '\r' && clean[i + 1] === '\n') i++;
                if (cur.trim().length > 0) lines.push(cur);
                cur = '';
            } else {
                cur += ch;
            }
        }
        if (cur.trim().length > 0 && lines.length < 20) lines.push(cur);
        if (lines.length === 0) return fallbackHint || ',';

        const candidates = [',', '\t', ';', '|'];
        let bestDelim = fallbackHint || ',';
        let bestScore = -1;

        for (let cIdx = 0; cIdx < candidates.length; cIdx++) {
            const delim = candidates[cIdx];
            const counts = [];
            for (let l = 0; l < lines.length; l++) {
                const line = lines[l];
                let q = false;
                let hits = 0;
                for (let k = 0; k < line.length; k++) {
                    const ch = line[k];
                    if (ch === '"') {
                        if (q && line[k + 1] === '"') k++;
                        else q = !q;
                    } else if (!q && ch === delim) {
                        hits++;
                    }
                }
                counts.push(hits);
            }
            const nonZero = counts.filter(n => n > 0);
            if (nonZero.length === 0) continue;
            const total = nonZero.reduce((a, b) => a + b, 0);
            const avg = total / lines.length;
            const consistentLines = counts.filter(n => n === counts[0] && n > 0).length;
            const consistencyRatio = consistentLines / lines.length;
            const bonus = delim === fallbackHint ? 0.35 : 0;
            const score = (consistencyRatio * 10) + Math.min(avg, 25) * 0.5 + (nonZero.length / lines.length) * 3 + bonus;
            if (score > bestScore) {
                bestScore = score;
                bestDelim = delim;
            }
        }
        return bestDelim;
    }

    function parseDelimitedText(text, delimiter, fallbackHint) {
        const clean = String(text == null ? '' : text).replace(/^\uFEFF/, '');
        const activeDelim = (!delimiter || delimiter === 'auto')
            ? detectDelimiter(clean, fallbackHint || ',')
            : delimiter;

        const rows = [];
        let row = [];
        let field = '';
        let inQuotes = false;
        let fieldStarted = false;

        for (let i = 0; i < clean.length; i++) {
            const ch = clean[i];
            if (inQuotes) {
                if (ch === '"') {
                    if (clean[i + 1] === '"') {
                        field += '"';
                        i++;
                    } else {
                        inQuotes = false;
                    }
                } else {
                    field += ch;
                }
            } else {
                if (ch === '"' && !fieldStarted) {
                    inQuotes = true;
                    fieldStarted = true;
                } else if (ch === activeDelim) {
                    row.push(field);
                    field = '';
                    fieldStarted = false;
                } else if (ch === '\r' || ch === '\n') {
                    if (ch === '\r' && clean[i + 1] === '\n') i++;
                    row.push(field);
                    rows.push(row);
                    row = [];
                    field = '';
                    fieldStarted = false;
                } else {
                    field += ch;
                    fieldStarted = true;
                }
            }
        }
        if (fieldStarted || row.length > 0) {
            row.push(field);
            rows.push(row);
        }

        let maxCols = 0;
        for (let r = 0; r < rows.length; r++) {
            if (rows[r].length > maxCols) maxCols = rows[r].length;
        }
        // Normalize jagged rows to rectangular cell grids
        const grid = rows.map(rArr => {
            const out = [];
            for (let c = 0; c < maxCols; c++) {
                out.push({
                    text: rArr[c] !== undefined ? String(rArr[c]) : '',
                    style: null,
                    colspan: 1,
                    rowspan: 1,
                    covered: false
                });
            }
            return out;
        });

        return {
            rows: grid,
            rawRows: rows,
            delimiter: activeDelim,
            maxCols
        };
    }

    // =========================================================================
    // 3. EXCEL (.XLSX / .XLS) PARSERS (EXCELJS + SHEETJS FALLBACK)
    // =========================================================================
    function extractExcelJsCellText(cell) {
        if (!cell) return '';
        const val = cell.value;
        if (val === null || val === undefined) return '';
        if (typeof val === 'string') return val;
        if (typeof val === 'number' || typeof val === 'boolean') return String(val);
        if (val instanceof Date) {
            try {
                return val.toISOString().slice(0, 10);
            } catch (_) {
                return String(val);
            }
        }
        if (typeof val === 'object') {
            if (Array.isArray(val.richText)) {
                return val.richText.map(seg => (seg && seg.text) ? String(seg.text) : '').join('');
            }
            if (val.result !== undefined && val.result !== null) {
                if (val.result instanceof Date) {
                    try { return val.result.toISOString().slice(0, 10); } catch (_) {}
                }
                if (typeof val.result === 'object' && val.result.error) return String(val.result.error);
                return String(val.result);
            }
            if (typeof val.text === 'string') return val.text;
            if (typeof val.hyperlink === 'string') return val.hyperlink;
            if (val.error) return String(val.error);
        }
        if (typeof cell.text === 'string') return cell.text;
        return String(val);
    }

    function parseA1Range(rangeStr) {
        const m = String(rangeStr || '').trim().match(/^([A-Z]+)(\d+):([A-Z]+)(\d+)$/i);
        if (!m) return null;
        const colToIdx = (letters) => {
            let n = 0;
            const up = letters.toUpperCase();
            for (let i = 0; i < up.length; i++) n = n * 26 + (up.charCodeAt(i) - 64);
            return n - 1;
        };
        return {
            r1: parseInt(m[2], 10) - 1,
            c1: colToIdx(m[1]),
            r2: parseInt(m[4], 10) - 1,
            c2: colToIdx(m[3])
        };
    }

    async function parseXlsxWithExcelJS(arrayBuffer) {
        if (typeof window.ExcelJS === 'undefined') {
            throw new Error('ExcelJS not loaded');
        }
        const workbook = new window.ExcelJS.Workbook();
        await workbook.xlsx.load(arrayBuffer);
        if (!workbook.worksheets || workbook.worksheets.length === 0) {
            throw new Error('Workbook contains no worksheets');
        }

        const sheets = [];
        for (let sIdx = 0; sIdx < workbook.worksheets.length; sIdx++) {
            const ws = workbook.worksheets[sIdx];
            const rowCount = ws.rowCount || 0;
            const colCount = Math.max(ws.columnCount || 0, ws.actualColumnCount || 0);
            let maxRow = rowCount;
            let maxCol = colCount;

            // Scan merges to ensure bounds cover merged cells too
            const mergeRanges = [];
            const rawMerges = (ws.model && Array.isArray(ws.model.merges) && ws.model.merges.length)
                ? ws.model.merges
                : (ws._merges ? Object.keys(ws._merges) : []);
            rawMerges.forEach(ref => {
                const parsed = parseA1Range(ref);
                if (parsed) {
                    mergeRanges.push(parsed);
                    if (parsed.r2 + 1 > maxRow) maxRow = parsed.r2 + 1;
                    if (parsed.c2 + 1 > maxCol) maxCol = parsed.c2 + 1;
                }
            });

            if (maxRow === 0 || maxCol === 0) {
                sheets.push({
                    name: ws.name || `Sheet ${sIdx + 1}`,
                    rows: [],
                    hasStyles: false,
                    hasMerges: false
                });
                continue;
            }

            // Cap pathological empty Excel dimensions (e.g. 16384 styled empty columns)
            const safeMaxRow = Math.min(maxRow, 2000);
            const safeMaxCol = Math.min(maxCol, 100);

            let hasStyles = false;
            const grid = [];

            for (let r = 1; r <= safeMaxRow; r++) {
                const rowObj = ws.getRow(r);
                const rowCells = [];
                for (let c = 1; c <= safeMaxCol; c++) {
                    const cell = rowObj.getCell(c);
                    const text = extractExcelJsCellText(cell);
                    const st = {};
                    let cellHasStyle = false;

                    if (cell.fill && cell.fill.type === 'pattern' && cell.fill.pattern !== 'none' && cell.fill.fgColor) {
                        const bg = resolveExcelColor(cell.fill.fgColor);
                        if (bg && bg.toLowerCase() !== '#ffffff') {
                            st.backgroundColor = bg;
                            cellHasStyle = true;
                        }
                    }
                    if (cell.font) {
                        const fc = resolveExcelColor(cell.font.color);
                        if (fc) { st.color = fc; cellHasStyle = true; }
                        if (cell.font.bold) { st.bold = true; cellHasStyle = true; }
                        if (cell.font.italic) { st.italic = true; cellHasStyle = true; }
                        if (cell.font.underline) { st.underline = true; cellHasStyle = true; }
                        if (typeof cell.font.size === 'number' && cell.font.size >= 8 && cell.font.size <= 24) {
                            st.fontSizePx = Math.round(cell.font.size * (96 / 72));
                        }
                    }
                    if (cell.alignment) {
                        if (cell.alignment.horizontal) {
                            const h = String(cell.alignment.horizontal).toLowerCase();
                            if (h === 'left' || h === 'center' || h === 'right' || h === 'justify') {
                                st.textAlign = h;
                                cellHasStyle = true;
                            }
                        }
                        if (cell.alignment.vertical) {
                            const v = String(cell.alignment.vertical).toLowerCase();
                            st.verticalAlign = v === 'middle' || v === 'center' ? 'middle' : (v === 'bottom' ? 'bottom' : 'top');
                        }
                    }

                    if (cellHasStyle) hasStyles = true;
                    rowCells.push({
                        text,
                        style: cellHasStyle ? st : null,
                        colspan: 1,
                        rowspan: 1,
                        covered: false
                    });
                }
                grid.push(rowCells);
            }

            let hasMerges = false;
            mergeRanges.forEach(mr => {
                if (mr.r1 >= grid.length || mr.c1 >= safeMaxCol) return;
                const rEnd = Math.min(mr.r2, grid.length - 1);
                const cEnd = Math.min(mr.c2, safeMaxCol - 1);
                const rSpan = rEnd - mr.r1 + 1;
                const cSpan = cEnd - mr.c1 + 1;
                if (rSpan <= 1 && cSpan <= 1) return;
                hasMerges = true;
                const origin = grid[mr.r1][mr.c1];
                origin.colspan = cSpan;
                origin.rowspan = rSpan;
                for (let rr = mr.r1; rr <= rEnd; rr++) {
                    for (let cc = mr.c1; cc <= cEnd; cc++) {
                        if (rr === mr.r1 && cc === mr.c1) continue;
                        grid[rr][cc].covered = true;
                    }
                }
            });

            sheets.push({
                name: ws.name || `Sheet ${sIdx + 1}`,
                rows: grid,
                hasStyles,
                hasMerges
            });
        }
        return sheets;
    }

    function parseWithSheetJS(arrayBuffer) {
        if (typeof window.XLSX === 'undefined') {
            throw new Error('SheetJS library is not loaded');
        }
        const data = new Uint8Array(arrayBuffer);
        const workbook = window.XLSX.read(data, { type: 'array' });
        if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
            throw new Error('Workbook contains no worksheets');
        }

        const sheets = [];
        for (let sIdx = 0; sIdx < workbook.SheetNames.length; sIdx++) {
            const name = workbook.SheetNames[sIdx];
            const ws = workbook.Sheets[name];
            if (!ws || !ws['!ref']) {
                sheets.push({ name, rows: [], hasStyles: false, hasMerges: false });
                continue;
            }
            const range = window.XLSX.utils.decode_range(ws['!ref']);
            const numRows = Math.min(range.e.r - range.s.r + 1, 2000);
            const numCols = Math.min(range.e.c - range.s.c + 1, 100);
            const grid = [];

            for (let r = 0; r < numRows; r++) {
                const rowCells = [];
                for (let c = 0; c < numCols; c++) {
                    const addr = window.XLSX.utils.encode_cell({ r: range.s.r + r, c: range.s.c + c });
                    const cell = ws[addr];
                    let text = '';
                    if (cell) {
                        if (cell.w !== undefined && cell.w !== null) text = String(cell.w);
                        else if (cell.v !== undefined && cell.v !== null) text = String(cell.v);
                    }
                    rowCells.push({
                        text,
                        style: null,
                        colspan: 1,
                        rowspan: 1,
                        covered: false
                    });
                }
                grid.push(rowCells);
            }

            let hasMerges = false;
            const merges = Array.isArray(ws['!merges']) ? ws['!merges'] : [];
            merges.forEach(m => {
                const r1 = m.s.r - range.s.r;
                const c1 = m.s.c - range.s.c;
                const r2 = Math.min(m.e.r - range.s.r, numRows - 1);
                const c2 = Math.min(m.e.c - range.s.c, numCols - 1);
                if (r1 < 0 || c1 < 0 || r1 >= numRows || c1 >= numCols) return;
                const rSpan = r2 - r1 + 1;
                const cSpan = c2 - c1 + 1;
                if (rSpan <= 1 && cSpan <= 1) return;
                hasMerges = true;
                grid[r1][c1].colspan = cSpan;
                grid[r1][c1].rowspan = rSpan;
                for (let rr = r1; rr <= r2; rr++) {
                    for (let cc = c1; cc <= c2; cc++) {
                        if (rr === r1 && cc === c1) continue;
                        grid[rr][cc].covered = true;
                    }
                }
            });

            sheets.push({
                name,
                rows: grid,
                hasStyles: false,
                hasMerges
            });
        }
        return sheets;
    }

    // =========================================================================
    // 4. GRID TRIMMING & HTML TABLE BUILDER
    // =========================================================================
    function cloneAndNormalizeGrid(rawRows, trimEmpty) {
        if (!Array.isArray(rawRows) || rawRows.length === 0) {
            return { rows: [], rowCount: 0, colCount: 0, hasMerges: false };
        }
        let maxCols = 0;
        rawRows.forEach(r => { if (r.length > maxCols) maxCols = r.length; });
        if (maxCols === 0) return { rows: [], rowCount: 0, colCount: 0, hasMerges: false };

        let rStart = 0;
        let rEnd = rawRows.length - 1;
        let cStart = 0;
        let cEnd = maxCols - 1;

        if (trimEmpty) {
            const isCellContentful = (cell) => {
                if (!cell) return false;
                if (cell.covered) return true;
                if (cell.text && String(cell.text).trim() !== '') return true;
                if (cell.style && cell.style.backgroundColor) return true;
                return false;
            };
            while (rStart <= rEnd && !rawRows[rStart].some(isCellContentful)) rStart++;
            while (rEnd >= rStart && !rawRows[rEnd].some(isCellContentful)) rEnd--;
            if (rStart > rEnd) {
                return { rows: [], rowCount: 0, colCount: 0, hasMerges: false };
            }
            const colHasData = (c) => {
                for (let r = rStart; r <= rEnd; r++) {
                    if (isCellContentful(rawRows[r][c])) return true;
                }
                return false;
            };
            while (cStart <= cEnd && !colHasData(cStart)) cStart++;
            while (cEnd >= cStart && !colHasData(cEnd)) cEnd--;
            if (cStart > cEnd) {
                return { rows: [], rowCount: 0, colCount: 0, hasMerges: false };
            }
        }

        const outRows = [];
        let hasMerges = false;
        const outRowTotal = rEnd - rStart + 1;
        const outColTotal = cEnd - cStart + 1;

        for (let r = rStart; r <= rEnd; r++) {
            const outR = [];
            for (let c = cStart; c <= cEnd; c++) {
                const src = rawRows[r][c] || { text: '', style: null, colspan: 1, rowspan: 1, covered: false };
                const maxRSpan = outRowTotal - (r - rStart);
                const maxCSpan = outColTotal - (c - cStart);
                const rSpan = Math.max(1, Math.min(src.rowspan || 1, maxRSpan));
                const cSpan = Math.max(1, Math.min(src.colspan || 1, maxCSpan));
                if (rSpan > 1 || cSpan > 1) hasMerges = true;
                outR.push({
                    text: src.text || '',
                    style: src.style ? Object.assign({}, src.style) : null,
                    colspan: cSpan,
                    rowspan: rSpan,
                    covered: !!src.covered
                });
            }
            outRows.push(outR);
        }

        return {
            rows: outRows,
            rowCount: outRows.length,
            colCount: outColTotal,
            hasMerges
        };
    }

    function buildTableHtml(normalizedGrid, opts, maxRowsOverride) {
        const theme = TABLE_THEMES.find(t => t.id === opts.themeId) || TABLE_THEMES[0];
        const totalRows = normalizedGrid.rows.length;
        const limitNum = (opts.rowLimit === 'all') ? totalRows : Math.min(totalRows, parseInt(opts.rowLimit, 10) || totalRows);
        const renderLimit = (typeof maxRowsOverride === 'number' && maxRowsOverride > 0)
            ? Math.min(limitNum, maxRowsOverride)
            : limitNum;

        const useExcelStyles = !!(opts.keepExcelStyles && opts.sheetHasStyles);
        const borderCol = useExcelStyles ? '#cbd5e1' : theme.border;

        let tbodyHtml = '';
        for (let r = 0; r < renderLimit; r++) {
            const row = normalizedGrid.rows[r];
            const isHeader = !!(opts.firstRowHeader && r === 0);
            const isBanded = !!(opts.bandedRows && !isHeader && ((opts.firstRowHeader ? r : r + 1) % 2 === 0));
            let cellsHtml = '';

            for (let c = 0; c < row.length; c++) {
                const cell = row[c];
                if (cell.covered) continue;
                const cSpan = cell.colspan || 1;
                const rSpan = Math.min(cell.rowspan || 1, renderLimit - r);

                const css = [
                    `border: 1px solid ${borderCol}`,
                    'padding: 6px 8px',
                    'word-wrap: break-word',
                    'overflow-wrap: break-word',
                    'outline: none'
                ];

                const st = useExcelStyles && cell.style ? cell.style : null;
                if (st) {
                    if (st.backgroundColor) css.push(`background-color: ${st.backgroundColor}`);
                    else if (isHeader) css.push(`background-color: ${theme.headerBg}`);
                    else if (isBanded) css.push(`background-color: ${theme.bandBg}`);

                    if (st.color) css.push(`color: ${st.color}`);
                    else if (isHeader && !st.backgroundColor) css.push(`color: ${theme.headerText}`);

                    if (st.bold || isHeader) css.push('font-weight: 700');
                    if (st.italic) css.push('font-style: italic');
                    if (st.underline) css.push('text-decoration: underline');
                    if (st.fontSizePx) css.push(`font-size: ${st.fontSizePx}px`);
                    if (st.textAlign) css.push(`text-align: ${st.textAlign}`);
                    else if (isHeader) css.push('text-align: left');
                    css.push(`vertical-align: ${st.verticalAlign || 'middle'}`);
                } else {
                    if (isHeader) {
                        css.push(`background-color: ${theme.headerBg}`);
                        css.push(`color: ${theme.headerText}`);
                        css.push('font-weight: 700');
                        css.push('text-align: left');
                    } else {
                        if (isBanded) css.push(`background-color: ${theme.bandBg}`);
                        else css.push('background-color: #ffffff');
                        css.push('color: #0f172a');
                    }
                    css.push('vertical-align: middle');
                }

                const tag = isHeader ? 'th' : 'td';
                const spanAttrs =
                    (cSpan > 1 ? ` colspan="${cSpan}"` : '') +
                    (rSpan > 1 ? ` rowspan="${rSpan}"` : '');
                cellsHtml += `<${tag}${spanAttrs} contenteditable="true" spellcheck="false" style="${css.join('; ')};">${formatCellHtml(cell.text)}</${tag}>`;
            }
            tbodyHtml += `<tr>${cellsHtml}</tr>`;
        }

        const html = `<table style="width: 100%; border-collapse: collapse; font-family: inherit; font-size: 12px; color: #0f172a; background: #ffffff;"><tbody>${tbodyHtml}</tbody></table>`;
        return {
            html,
            insertedRows: limitNum,
            previewedRows: renderLimit,
            totalRows,
            colCount: normalizedGrid.colCount
        };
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
            #${DIALOG_ID} {
                width: 840px;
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
            .op-sia-header {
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
            .op-sia-header:active { cursor: default; }
            .op-sia-title {
                display: flex;
                align-items: center;
                gap: 9px;
                font-size: 15px;
                font-weight: 700;
            }
            .op-sia-header-actions {
                display: flex;
                align-items: center;
                gap: 6px;
            }
            .op-sia-header-actions .custom-dialog-close {
                width: 34px;
                height: 34px;
                font-size: 16px;
                border-radius: 8px;
                cursor: pointer;
            }
            .op-sia-help-btn:hover { background: rgba(255, 255, 255, 0.25) !important; }
            .op-sia-body {
                display: grid;
                grid-template-columns: 262px 1fr;
                gap: 16px;
                padding: 14px 16px;
                min-height: 0;
                flex: 1;
                overflow: hidden;
            }
            @media (max-width: 780px) {
                .op-sia-body {
                    grid-template-columns: 1fr;
                    overflow-y: auto;
                }
            }
            .op-sia-sidebar {
                display: flex;
                flex-direction: column;
                gap: 10px;
                min-width: 0;
                overflow-y: auto;
                padding-inline-end: 2px;
            }
            .op-sia-file-card {
                background: #f8fafc;
                border: 1px solid #e2e8f0;
                border-radius: 9px;
                padding: 9px 10px;
                display: flex;
                flex-direction: column;
                gap: 4px;
            }
            .op-sia-file-top {
                display: flex;
                align-items: center;
                gap: 7px;
                min-width: 0;
            }
            .op-sia-format-pill {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                padding: 2px 7px;
                border-radius: 6px;
                font-size: 10.5px;
                font-weight: 800;
                letter-spacing: 0.04em;
                background: var(--ui-theme-color, #007670);
                color: #ffffff;
                flex-shrink: 0;
            }
            .op-sia-filename {
                font-size: 12.5px;
                font-weight: 700;
                color: #0f172a;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }
            .op-sia-dims {
                font-size: 11.5px;
                color: #64748b;
                font-weight: 500;
            }
            .op-sia-field {
                display: flex;
                flex-direction: column;
                gap: 4px;
            }
            .op-sia-label {
                font-size: 11px;
                font-weight: 700;
                text-transform: uppercase;
                letter-spacing: 0.03em;
                color: #475569;
            }
            .op-sia-select {
                width: 100%;
                padding: 6px 9px;
                border-radius: 7px;
                border: 1px solid #cbd5e1;
                background: #ffffff;
                color: #0f172a;
                font-family: inherit;
                font-size: 12.5px;
                font-weight: 500;
                outline: none;
            }
            .op-sia-select:focus {
                border-color: var(--ui-theme-color, #007670);
                box-shadow: 0 0 0 2px rgba(0, 118, 112, 0.14);
            }
            .op-sia-checks {
                display: flex;
                flex-direction: column;
                gap: 6px;
                padding: 8px 10px;
                border-radius: 9px;
                background: #f8fafc;
                border: 1px solid #e2e8f0;
            }
            .op-sia-check {
                display: flex;
                align-items: center;
                gap: 8px;
                font-size: 12.5px;
                font-weight: 500;
                color: #1e293b;
                cursor: pointer;
                user-select: none;
            }
            .op-sia-check input[type="checkbox"] {
                width: 15px;
                height: 15px;
                margin: 0;
                accent-color: var(--ui-theme-color, #007670);
                cursor: pointer;
                flex-shrink: 0;
            }
            .op-sia-swatches {
                display: grid;
                grid-template-columns: repeat(2, 1fr);
                gap: 5px;
            }
            .op-sia-swatch-btn {
                display: flex;
                align-items: center;
                gap: 6px;
                padding: 5px 8px;
                border-radius: 7px;
                border: 1.5px solid #cbd5e1;
                background: #ffffff;
                color: #1e293b;
                font-family: inherit;
                font-size: 11.5px;
                font-weight: 600;
                cursor: pointer;
                transition: border-color 0.14s ease, background 0.14s ease;
                text-align: start;
                white-space: nowrap;
                overflow: hidden;
            }
            .op-sia-swatch-btn span:last-child {
                overflow: hidden;
                text-overflow: ellipsis;
            }
            .op-sia-swatch-btn:hover {
                border-color: var(--ui-theme-color, #007670);
            }
            .op-sia-swatch-btn.active {
                border-color: var(--ui-theme-color, #007670);
                background: rgba(0, 118, 112, 0.08);
                color: var(--ui-theme-dark, #005a55);
            }
            .op-sia-swatch-dot {
                width: 12px;
                height: 12px;
                border-radius: 50%;
                flex-shrink: 0;
                border: 1px solid rgba(15, 23, 42, 0.18);
            }
            .op-sia-swatches-wrap.is-muted {
                opacity: 0.48;
                pointer-events: none;
            }
            .op-sia-stage {
                display: flex;
                flex-direction: column;
                min-width: 0;
                min-height: 360px;
                max-height: 480px;
                gap: 8px;
            }
            .op-sia-stage-top {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 8px;
            }
            .op-sia-preview-box {
                flex: 1;
                min-height: 0;
                overflow: auto;
                border: 1px solid #cbd5e1;
                border-radius: 9px;
                background: #f1f5f9;
                padding: 12px;
            }
            .op-sia-preview-paper {
                background: #ffffff;
                border-radius: 6px;
                padding: 8px;
                box-shadow: 0 2px 10px rgba(15, 23, 42, 0.08);
                min-width: 100%;
                width: max-content;
                max-width: 100%;
            }
            .op-sia-preview-paper table {
                pointer-events: none;
            }
            .op-sia-empty {
                padding: 40px 16px;
                text-align: center;
                color: #64748b;
                font-size: 13px;
            }
            .op-sia-infobar {
                display: flex;
                align-items: center;
                justify-content: space-between;
                flex-wrap: wrap;
                gap: 8px;
                font-size: 11.5px;
                color: #475569;
                padding: 6px 10px;
                border-radius: 8px;
                background: #f8fafc;
                border: 1px solid #e2e8f0;
            }
            .op-sia-info-tags {
                display: flex;
                align-items: center;
                gap: 6px;
                flex-wrap: wrap;
            }
            .op-sia-tag {
                display: inline-flex;
                align-items: center;
                gap: 4px;
                padding: 2px 7px;
                border-radius: 999px;
                font-size: 11px;
                font-weight: 600;
                background: rgba(0, 118, 112, 0.11);
                color: var(--ui-theme-dark, #005a55);
            }
            .op-sia-footer {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 10px;
                padding: 10px 16px;
                border-top: 1px solid #e2e8f0;
                background: #f8fafc;
                flex-shrink: 0;
            }
            .op-sia-footer-right {
                display: flex;
                align-items: center;
                gap: 8px;
            }
            .op-sia-btn {
                padding: 8px 14px;
                border-radius: 8px;
                font-family: inherit;
                font-size: 12.5px;
                font-weight: 600;
                cursor: pointer;
                border: 1px solid transparent;
                display: inline-flex;
                align-items: center;
                gap: 6px;
                transition: background-color 0.15s ease, border-color 0.15s ease;
            }
            .op-sia-btn-secondary {
                background: #ffffff;
                border-color: #cbd5e1;
                color: #334155;
            }
            .op-sia-btn-secondary:hover {
                background: #f1f5f9;
                color: #0f172a;
            }
            .op-sia-btn-primary {
                background: var(--ui-theme-color, #007670);
                color: #ffffff;
                padding: 8px 18px;
            }
            .op-sia-btn-primary:hover {
                background: var(--ui-theme-dark, #005a55);
            }
            .op-sia-btn-primary:disabled {
                opacity: 0.45;
                cursor: not-allowed;
            }

            /* Bright Theme readability */
            body.bright-theme .op-sia-header,
            body.bright-theme .op-sia-format-pill,
            body.bright-theme .op-sia-btn-primary {
                color: #111827;
            }
            body.bright-theme .op-sia-header-actions .custom-dialog-close {
                color: #111827;
                background: rgba(255, 255, 255, 0.35);
            }

            /* Dark Mode */
            body.dark-mode #${DIALOG_ID} {
                background: #1e1e1e;
                color: #f1f5f9;
                border-color: #334155;
            }
            body.dark-mode .op-sia-file-card,
            body.dark-mode .op-sia-checks,
            body.dark-mode .op-sia-infobar {
                background: #252932;
                border-color: #374151;
            }
            body.dark-mode .op-sia-filename,
            body.dark-mode .op-sia-check {
                color: #f1f5f9;
            }
            body.dark-mode .op-sia-dims,
            body.dark-mode .op-sia-label,
            body.dark-mode .op-sia-infobar {
                color: #94a3b8;
            }
            body.dark-mode .op-sia-select,
            body.dark-mode .op-sia-swatch-btn,
            body.dark-mode .op-sia-btn-secondary {
                background: #252932;
                border-color: #475569;
                color: #e2e8f0;
            }
            body.dark-mode .op-sia-swatch-btn.active {
                background: rgba(45, 212, 191, 0.16);
                border-color: #2dd4bf;
                color: #5eead4;
            }
            body.dark-mode .op-sia-tag {
                background: rgba(45, 212, 191, 0.16);
                color: #5eead4;
            }
            body.dark-mode .op-sia-preview-box {
                background: #14171d;
                border-color: #374151;
            }
            body.dark-mode .op-sia-footer {
                background: #191c22;
                border-top-color: #334155;
            }
            body.dark-mode .op-sia-btn-secondary:hover {
                background: #334155;
                color: #ffffff;
            }
        `;
        document.head.appendChild(style);
    }

    // =========================================================================
    // 6. MODAL STATE, LIVE PREVIEW & TABLE INSERTION
    // =========================================================================
    let activeKeydownHandler = null;

    function closeModal() {
        const existing = document.getElementById(OVERLAY_ID);
        if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
        if (activeKeydownHandler) {
            document.removeEventListener('keydown', activeKeydownHandler);
            activeKeydownHandler = null;
        }
    }

    function insertTableIntoCanvas(tableHtml, fitToMargins, statsInfo) {
        if (typeof window.createWrapper !== 'function') {
            if (window.DialogSystem) window.DialogSystem.alert(tr('Error'), tr('Canvas editor is not ready.'));
            return;
        }
        const paper = document.getElementById('paper');
        const paperW = (paper && (parseFloat(paper.style.width) || paper.offsetWidth)) || 794;
        const mLeft = (window.state && window.state.margins && Number.isFinite(window.state.margins.left)) ? window.state.margins.left : 48;
        const mRight = (window.state && window.state.margins && Number.isFinite(window.state.margins.right)) ? window.state.margins.right : 48;
        const mTop = (window.state && window.state.margins && Number.isFinite(window.state.margins.top)) ? window.state.margins.top : 64;

        const targetW = fitToMargins
            ? Math.max(260, Math.min(paperW - 32, Math.round(paperW - mLeft - mRight)))
            : Math.min(540, Math.max(260, paperW - 40));

        // Measure exact rendered table height offscreen at target width
        const meas = document.createElement('div');
        meas.setAttribute('data-html2canvas-ignore', 'true');
        meas.style.cssText = `position:fixed; left:-99999px; top:0; visibility:hidden; pointer-events:none; width:${targetW}px; box-sizing:border-box;`;
        meas.innerHTML = tableHtml;
        document.body.appendChild(meas);
        const measuredH = Math.max(40, Math.ceil(meas.scrollHeight || meas.offsetHeight || 160));
        document.body.removeChild(meas);

        const wrapper = window.createWrapper(tableHtml);
        wrapper.setAttribute('data-type', 'table');
        wrapper.style.width = `${targetW}px`;
        wrapper.style.height = `${measuredH + 6}px`;
        wrapper.style.left = `${Math.max(16, Math.round((paperW - targetW) / 2))}px`;
        wrapper.style.top = `${Math.max(36, Math.round(mTop))}px`;

        if (typeof window.selectElement === 'function') {
            try { window.selectElement(wrapper); } catch (_) {}
        }
        if (typeof window.updateThumbnails === 'function') {
            try { window.updateThumbnails(); } catch (_) {}
        }
        if (window.state && Array.isArray(window.state.history) && window.state.history.length > 0) {
            window.state.history.pop();
            window.state.historyIndex--;
        }
        if (typeof window.pushHistory === 'function') {
            window.pushHistory();
        }
        const statusEl = document.getElementById('status-msg');
        if (statusEl && statsInfo) {
            statusEl.innerText = tr('Imported table ({0} rows x {1} columns)', [statsInfo.insertedRows, statsInfo.colCount]);
        }
    }

    function renderAssistantModal(session) {
        closeModal();
        ensureStyles();

        const isDelimited = session.format === 'CSV' || session.format === 'TSV';
        const isExcel = session.format === 'XLSX' || session.format === 'XLS';

        const stateCfg = {
            sheetIndex: 0,
            delimiter: 'auto',
            firstRowHeader: true,
            bandedRows: true,
            keepExcelStyles: !!(session.format === 'XLSX' && session.sheets[0] && session.sheets[0].hasStyles),
            trimEmpty: true,
            fitToMargins: true,
            themeId: 'teal',
            rowLimit: 'all'
        };

        function getActiveSheetData() {
            if (isDelimited) {
                const parsed = parseDelimitedText(session.rawText, stateCfg.delimiter, session.format === 'TSV' ? '\t' : ',');
                return {
                    name: session.fileName,
                    rows: parsed.rows,
                    hasStyles: false,
                    hasMerges: false,
                    detectedDelimiter: parsed.delimiter
                };
            }
            return session.sheets[stateCfg.sheetIndex] || { name: 'Sheet1', rows: [], hasStyles: false, hasMerges: false };
        }

        // Auto-default Row Limit to First 50 if initial sheet has > 100 rows
        const initSheet = getActiveSheetData();
        const initNorm = cloneAndNormalizeGrid(initSheet.rows, true);
        if (initNorm.rowCount > 100) {
            stateCfg.rowLimit = '50';
        }

        const overlay = document.createElement('div');
        overlay.id = OVERLAY_ID;
        overlay.setAttribute('data-html2canvas-ignore', 'true');
        overlay.setAttribute('data-no-i18n', 'true');

        const sheetOptionsHtml = isExcel
            ? session.sheets.map((s, i) => `<option value="${i}">${escapeHtml(s.name)}</option>`).join('')
            : '';

        const swatchesHtml = TABLE_THEMES.map(t => `
            <button type="button" class="op-sia-swatch-btn${stateCfg.themeId === t.id ? ' active' : ''}" data-theme="${t.id}">
                <span class="op-sia-swatch-dot" style="background:${t.swatch};"></span>
                <span>${escapeHtml(tr(t.name))}</span>
            </button>
        `).join('');

        overlay.innerHTML = `
            <div id="${DIALOG_ID}" role="dialog" aria-modal="true" aria-labelledby="op-sia-heading" style="transform: translate(0px, 0px);">
                <div class="custom-dialog-header op-sia-header" id="op-sia-header">
                    <div class="op-sia-title" id="op-sia-heading">
                        <i class="fas fa-file-excel" aria-hidden="true"></i>
                        <span>${escapeHtml(tr('Spreadsheet Import Assistant'))}</span>
                    </div>
                    <div class="op-sia-header-actions">
                        <button type="button" class="custom-dialog-close op-sia-help-btn" id="op-sia-help-btn" data-help-topic="spreadsheet-import" title="${escapeHtml(tr('Spreadsheet Import Assistant Help'))}" aria-label="${escapeHtml(tr('Spreadsheet Import Assistant Help'))}">
                            <i class="fas fa-question" aria-hidden="true"></i>
                        </button>
                        <button type="button" class="custom-dialog-close" id="op-sia-close-btn" title="${escapeHtml(tr('Close'))}" aria-label="${escapeHtml(tr('Close'))}">
                            <i class="fas fa-times" aria-hidden="true"></i>
                        </button>
                    </div>
                </div>

                <div class="op-sia-body">
                    <div class="op-sia-sidebar">
                        <div class="op-sia-file-card">
                            <div class="op-sia-file-top">
                                <span class="op-sia-format-pill">${escapeHtml(session.format)}</span>
                                <span class="op-sia-filename" title="${escapeHtml(session.fileName)}">${escapeHtml(session.fileName)}</span>
                            </div>
                            <div class="op-sia-dims" id="op-sia-dims"></div>
                        </div>

                        ${isExcel ? `
                        <div class="op-sia-field" id="op-sia-sheet-wrap">
                            <label class="op-sia-label" for="op-sia-sheet-select">${escapeHtml(tr('Worksheet'))}</label>
                            <select id="op-sia-sheet-select" class="op-sia-select">${sheetOptionsHtml}</select>
                        </div>
                        ` : ''}

                        ${isDelimited ? `
                        <div class="op-sia-field" id="op-sia-delim-wrap">
                            <label class="op-sia-label" for="op-sia-delim-select">${escapeHtml(tr('Delimiter'))}</label>
                            <select id="op-sia-delim-select" class="op-sia-select">
                                <option value="auto" selected>${escapeHtml(tr('Auto-Detect'))}</option>
                                <option value=",">${escapeHtml(tr('Comma (,)'))}</option>
                                <option value="\t">${escapeHtml(tr('Tab (TSV)'))}</option>
                                <option value=";">${escapeHtml(tr('Semicolon (;)'))}</option>
                                <option value="|">${escapeHtml(tr('Pipe (|)'))}</option>
                            </select>
                        </div>
                        ` : ''}

                        <div class="op-sia-field">
                            <span class="op-sia-label">${escapeHtml(tr('Table Options'))}</span>
                            <div class="op-sia-checks">
                                <label class="op-sia-check">
                                    <input type="checkbox" id="op-sia-opt-header" checked>
                                    <span>${escapeHtml(tr('First Row as Header'))}</span>
                                </label>
                                <label class="op-sia-check">
                                    <input type="checkbox" id="op-sia-opt-banded" checked>
                                    <span>${escapeHtml(tr('Banded Rows'))}</span>
                                </label>
                                ${session.format === 'XLSX' ? `
                                <label class="op-sia-check" id="op-sia-opt-excel-wrap">
                                    <input type="checkbox" id="op-sia-opt-excel-styles" ${stateCfg.keepExcelStyles ? 'checked' : ''}>
                                    <span>${escapeHtml(tr('Keep Excel Colors & Fonts'))}</span>
                                </label>
                                ` : ''}
                                <label class="op-sia-check">
                                    <input type="checkbox" id="op-sia-opt-trim" checked>
                                    <span>${escapeHtml(tr('Trim Empty Rows & Columns'))}</span>
                                </label>
                                <label class="op-sia-check">
                                    <input type="checkbox" id="op-sia-opt-fit" checked>
                                    <span>${escapeHtml(tr('Fit Width to Page Margins'))}</span>
                                </label>
                            </div>
                        </div>

                        <div class="op-sia-field op-sia-swatches-wrap" id="op-sia-swatches-wrap">
                            <span class="op-sia-label">${escapeHtml(tr('Table Style Theme'))}</span>
                            <div class="op-sia-swatches" id="op-sia-swatches">${swatchesHtml}</div>
                        </div>

                        <div class="op-sia-field">
                            <label class="op-sia-label" for="op-sia-row-limit">${escapeHtml(tr('Row Limit'))}</label>
                            <select id="op-sia-row-limit" class="op-sia-select">
                                <option value="all"${stateCfg.rowLimit === 'all' ? ' selected' : ''}>${escapeHtml(tr('All Rows'))}</option>
                                <option value="25"${stateCfg.rowLimit === '25' ? ' selected' : ''}>${escapeHtml(tr('First 25'))}</option>
                                <option value="50"${stateCfg.rowLimit === '50' ? ' selected' : ''}>${escapeHtml(tr('First 50'))}</option>
                                <option value="100"${stateCfg.rowLimit === '100' ? ' selected' : ''}>${escapeHtml(tr('First 100'))}</option>
                            </select>
                        </div>
                    </div>

                    <div class="op-sia-stage">
                        <div class="op-sia-stage-top">
                            <span class="op-sia-label">${escapeHtml(tr('Live Table Preview'))}</span>
                            <span class="op-sia-dims" id="op-sia-preview-note"></span>
                        </div>
                        <div class="op-sia-preview-box" id="op-sia-preview-box">
                            <div class="op-sia-preview-paper" id="op-sia-preview-paper"></div>
                        </div>
                        <div class="op-sia-infobar" id="op-sia-infobar">
                            <span id="op-sia-info-summary"></span>
                            <div class="op-sia-info-tags" id="op-sia-info-tags"></div>
                        </div>
                    </div>
                </div>

                <div class="op-sia-footer">
                    <button type="button" class="op-sia-btn op-sia-btn-secondary" id="op-sia-choose-other">
                        <i class="fas fa-folder-open" aria-hidden="true"></i>
                        <span>${escapeHtml(tr('Choose Different File...'))}</span>
                    </button>
                    <div class="op-sia-footer-right">
                        <button type="button" class="op-sia-btn op-sia-btn-secondary" id="op-sia-cancel-btn">${escapeHtml(tr('Cancel'))}</button>
                        <button type="button" class="op-sia-btn op-sia-btn-primary" id="op-sia-insert-btn">
                            <i class="fas fa-table" aria-hidden="true"></i>
                            <span>${escapeHtml(tr('Insert Table'))}</span>
                        </button>
                    </div>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        // Drag support via native DialogSystem.makeDraggable
        const dlgEl = document.getElementById(DIALOG_ID);
        const hdrEl = document.getElementById('op-sia-header');
        if (window.DialogSystem && typeof window.DialogSystem.makeDraggable === 'function') {
            window.DialogSystem.makeDraggable(dlgEl, hdrEl);
        }

        const dimsEl = document.getElementById('op-sia-dims');
        const previewPaperEl = document.getElementById('op-sia-preview-paper');
        const previewNoteEl = document.getElementById('op-sia-preview-note');
        const infoSummaryEl = document.getElementById('op-sia-info-summary');
        const infoTagsEl = document.getElementById('op-sia-info-tags');
        const insertBtn = document.getElementById('op-sia-insert-btn');
        const swatchesWrap = document.getElementById('op-sia-swatches-wrap');
        const excelStyleWrap = document.getElementById('op-sia-opt-excel-wrap');
        const excelStyleChk = document.getElementById('op-sia-opt-excel-styles');

        let latestBuild = null;
        let latestNormalized = null;

        function delimLabel(d) {
            if (d === '\t') return tr('Tab (TSV)');
            if (d === ';') return tr('Semicolon (;)');
            if (d === '|') return tr('Pipe (|)');
            return tr('Comma (,)');
        }

        function refreshPreview() {
            const sheet = getActiveSheetData();
            const normalized = cloneAndNormalizeGrid(sheet.rows, stateCfg.trimEmpty);
            latestNormalized = normalized;

            // Update Excel styles toggle availability per sheet
            if (excelStyleWrap && excelStyleChk) {
                if (sheet.hasStyles) {
                    excelStyleWrap.style.display = 'flex';
                    excelStyleChk.disabled = false;
                } else {
                    excelStyleWrap.style.display = 'none';
                    excelStyleChk.disabled = true;
                }
            }
            const stylesActive = !!(stateCfg.keepExcelStyles && sheet.hasStyles);
            if (swatchesWrap) {
                swatchesWrap.classList.toggle('is-muted', stylesActive);
            }

            dimsEl.textContent = tr('{0} rows x {1} columns', [normalized.rowCount, normalized.colCount]);

            if (normalized.rowCount === 0 || normalized.colCount === 0) {
                previewPaperEl.innerHTML = `<div class="op-sia-empty">${escapeHtml(tr('No tabular data found in this sheet.'))}</div>`;
                previewNoteEl.textContent = '';
                infoSummaryEl.textContent = tr('Inserting {0} rows x {1} columns', [0, 0]);
                infoTagsEl.innerHTML = '';
                insertBtn.disabled = true;
                latestBuild = null;
                return;
            }

            insertBtn.disabled = false;
            const buildOpts = Object.assign({}, stateCfg, { sheetHasStyles: !!sheet.hasStyles });
            const previewResult = buildTableHtml(normalized, buildOpts, PREVIEW_MAX_ROWS);
            latestBuild = { buildOpts, normalized };

            previewPaperEl.innerHTML = previewResult.html;
            if (previewResult.insertedRows > previewResult.previewedRows) {
                previewNoteEl.textContent = tr('Previewing first {0} of {1} rows', [previewResult.previewedRows, previewResult.insertedRows]);
            } else {
                previewNoteEl.textContent = '';
            }

            infoSummaryEl.textContent = tr('Inserting {0} rows x {1} columns', [previewResult.insertedRows, previewResult.colCount]);

            const tags = [];
            if (isDelimited && sheet.detectedDelimiter) {
                tags.push(`<span class="op-sia-tag">${escapeHtml(delimLabel(sheet.detectedDelimiter))}</span>`);
            }
            if (stylesActive) {
                tags.push(`<span class="op-sia-tag"><i class="fas fa-palette" aria-hidden="true"></i>${escapeHtml(tr('Excel Styling'))}</span>`);
            }
            if (normalized.hasMerges) {
                tags.push(`<span class="op-sia-tag"><i class="fas fa-object-group" aria-hidden="true"></i>${escapeHtml(tr('Merged Cells'))}</span>`);
            }
            infoTagsEl.innerHTML = tags.join('');
        }

        // Bind controls
        const sheetSelect = document.getElementById('op-sia-sheet-select');
        if (sheetSelect) {
            sheetSelect.addEventListener('change', () => {
                stateCfg.sheetIndex = parseInt(sheetSelect.value, 10) || 0;
                const sh = session.sheets[stateCfg.sheetIndex];
                if (excelStyleChk && sh) {
                    stateCfg.keepExcelStyles = !!sh.hasStyles;
                    excelStyleChk.checked = stateCfg.keepExcelStyles;
                }
                refreshPreview();
            });
        }

        const delimSelect = document.getElementById('op-sia-delim-select');
        if (delimSelect) {
            delimSelect.addEventListener('change', () => {
                stateCfg.delimiter = delimSelect.value;
                refreshPreview();
            });
        }

        document.getElementById('op-sia-opt-header').addEventListener('change', (e) => {
            stateCfg.firstRowHeader = !!e.target.checked;
            refreshPreview();
        });
        document.getElementById('op-sia-opt-banded').addEventListener('change', (e) => {
            stateCfg.bandedRows = !!e.target.checked;
            refreshPreview();
        });
        if (excelStyleChk) {
            excelStyleChk.addEventListener('change', (e) => {
                stateCfg.keepExcelStyles = !!e.target.checked;
                refreshPreview();
            });
        }
        document.getElementById('op-sia-opt-trim').addEventListener('change', (e) => {
            stateCfg.trimEmpty = !!e.target.checked;
            refreshPreview();
        });
        document.getElementById('op-sia-opt-fit').addEventListener('change', (e) => {
            stateCfg.fitToMargins = !!e.target.checked;
        });

        document.querySelectorAll('#op-sia-swatches .op-sia-swatch-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                stateCfg.themeId = btn.getAttribute('data-theme') || 'teal';
                document.querySelectorAll('#op-sia-swatches .op-sia-swatch-btn').forEach(b => {
                    b.classList.toggle('active', b === btn);
                });
                refreshPreview();
            });
        });

        document.getElementById('op-sia-row-limit').addEventListener('change', (e) => {
            stateCfg.rowLimit = e.target.value || 'all';
            refreshPreview();
        });

        // Header & Footer buttons
        document.getElementById('op-sia-help-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            if (window.OpenPublisherHelp && typeof window.OpenPublisherHelp.open === 'function') {
                window.OpenPublisherHelp.open('spreadsheet-import');
            }
        });
        document.getElementById('op-sia-close-btn').addEventListener('click', closeModal);
        document.getElementById('op-sia-cancel-btn').addEventListener('click', closeModal);
        document.getElementById('op-sia-choose-other').addEventListener('click', () => {
            triggerFilePicker();
        });

        insertBtn.addEventListener('click', () => {
            if (!latestBuild || !latestNormalized || latestNormalized.rowCount === 0) return;
            const finalResult = buildTableHtml(latestNormalized, latestBuild.buildOpts, null);
            closeModal();
            insertTableIntoCanvas(finalResult.html, stateCfg.fitToMargins, finalResult);
        });

        activeKeydownHandler = (e) => {
            if (e.key === 'Escape') {
                const helpOverlay = document.getElementById('op-universal-help-overlay');
                if (helpOverlay && helpOverlay.style.display !== 'none') return;
                e.preventDefault();
                closeModal();
            }
        };
        document.addEventListener('keydown', activeKeydownHandler);

        refreshPreview();
    }

    async function openForFile(file) {
        if (!file) return;
        if (typeof window.DashboardSystem !== 'undefined' && window.DashboardSystem && typeof window.DashboardSystem.close === 'function') {
            try { window.DashboardSystem.close(); } catch (_) {}
        }

        const fileName = String(file.name || 'spreadsheet.csv');
        const lower = fileName.toLowerCase();

        try {
            if (lower.endsWith('.csv') || lower.endsWith('.tsv')) {
                const rawText = await file.text();
                renderAssistantModal({
                    fileName,
                    format: lower.endsWith('.tsv') ? 'TSV' : 'CSV',
                    rawText,
                    sheets: []
                });
                return;
            }

            if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
                const buf = await file.arrayBuffer();
                let sheets = null;
                const isXlsx = lower.endsWith('.xlsx');
                if (isXlsx && typeof window.ExcelJS !== 'undefined') {
                    try {
                        sheets = await parseXlsxWithExcelJS(buf);
                    } catch (excelErr) {
                        console.warn('[SpreadsheetImportAssistant] ExcelJS parse failed, falling back to SheetJS:', excelErr);
                        sheets = parseWithSheetJS(buf);
                    }
                } else {
                    sheets = parseWithSheetJS(buf);
                }
                renderAssistantModal({
                    fileName,
                    format: isXlsx ? 'XLSX' : 'XLS',
                    rawText: '',
                    sheets: sheets || []
                });
                return;
            }

            if (window.DialogSystem) {
                window.DialogSystem.alert(tr('Unsupported File'), tr('Please choose a .xlsx, .xls, .csv, or .tsv spreadsheet file.'));
            }
        } catch (err) {
            console.error('[SpreadsheetImportAssistant] Failed to open spreadsheet:', err);
            if (window.DialogSystem) {
                window.DialogSystem.alert(tr('Error'), tr('Could not read this spreadsheet file. Please ensure it is a valid Excel, CSV, or TSV file.'));
            }
        }
    }

    function triggerFilePicker() {
        let input = document.getElementById(PICKER_ID);
        if (!input) {
            input = document.createElement('input');
            input.type = 'file';
            input.id = PICKER_ID;
            input.style.display = 'none';
            input.accept = '.xlsx,.xls,.csv,.tsv,text/csv,text/tab-separated-values,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel';
            input.addEventListener('change', (e) => {
                const file = e.target.files && e.target.files[0];
                e.target.value = '';
                if (file) openForFile(file);
            });
            document.body.appendChild(input);
        }
        input.value = '';
        input.click();
    }

    window.SpreadsheetImportAssistant = {
        openForFile,
        triggerFilePicker,
        parseDelimitedText,
        close: closeModal
    };
})(window);
