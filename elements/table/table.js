function initTablePicker() {
    const grid = document.getElementById('table-picker-grid');
    const label = document.getElementById('table-grid-label');
    
    // Generate 10x10 Grid
    for(let r=1; r<=10; r++) {
        for(let c=1; c<=10; c++) {
            const cell = document.createElement('div');
            cell.style.width = '18px';
            cell.style.height = '18px';
            cell.style.border = '1px solid var(--ui-border)';
            cell.style.backgroundColor = 'var(--ui-bg)';
            cell.style.cursor = 'pointer';
            cell.dataset.r = r;
            cell.dataset.c = c;
            
            cell.onmouseover = () => {
                label.innerText = `${c} x ${r} Table`;
                Array.from(grid.children).forEach(child => {
                    const cr = parseInt(child.dataset.r);
                    const cc = parseInt(child.dataset.c);
                    if(cr <= r && cc <= c) {
                        child.style.backgroundColor = 'color-mix(in srgb, var(--ui-theme-color) 30%, transparent)';
                        child.style.borderColor = 'var(--ui-theme-color)';
                    } else {
                        child.style.backgroundColor = 'var(--ui-bg)';
                        child.style.borderColor = 'var(--ui-border)';
                    }
                });
            };
            
            cell.onclick = () => {
                insertTable(r, c);
                document.getElementById('table-dropdown').style.display = 'none';
            };
            
            grid.appendChild(cell);
        }
    }
}

function toggleTableMenu(btn, e) {
    const m = document.getElementById('table-dropdown');
    const isBlock = m.style.display === 'block';
    document.querySelectorAll('.dropdown-menu').forEach(d => { if(d!==m) d.style.display = 'none'; });
    if (!isBlock) {
        m.style.display = 'block';
        if (btn) {
            const r = btn.getBoundingClientRect();
            if (r.left + m.offsetWidth > window.innerWidth) m.style.left = (r.right - m.offsetWidth) + 'px';
            else m.style.left = r.left + 'px';
            m.style.top = (r.bottom+5) + 'px';
        } else if (e) {
            if (e.clientX + m.offsetWidth > window.innerWidth) m.style.left = (window.innerWidth - m.offsetWidth - 10) + 'px';
            else m.style.left = e.clientX + 'px';
            m.style.top = e.clientY + 'px';
        }
    } else {
        m.style.display = 'none';
    }
}

function promptCustomTable() {
    document.getElementById('table-dropdown').style.display = 'none';
    
    const formHtml = `
        <div class="input-group" style="margin-bottom:10px;">
            <label>Columns:</label>
            <input type="number" id="dialog-cols" value="5" min="1" max="20">
        </div>
        <div class="input-group">
            <label>Rows:</label>
            <input type="number" id="dialog-rows" value="5" min="1" max="50">
        </div>
    `;

    DialogSystem.show('Insert Custom Table', formHtml, () => {
        const cols = parseInt(document.getElementById('dialog-cols').value);
        const rows = parseInt(document.getElementById('dialog-rows').value);
        
        if(!isNaN(cols) && cols > 0 && !isNaN(rows) && rows > 0) {
            insertTable(rows, cols);
        }
    });
}

function insertTable(rows, cols) {
    let html = '<table style="width:100%; height:100%; border-spacing:0; table-layout:fixed; border-collapse:separate; border-top:1px solid #000; border-left:1px solid #000;">';
    for(let i=0; i<rows; i++) {
        html += '<tr>';
        for(let j=0; j<cols; j++) {
            html += '<td style="border-right:1px solid #000; border-bottom:1px solid #000; border-top:none; border-left:none; min-width:20px; height:20px; outline:none;" contenteditable="true">&nbsp;</td>';
        }
        html += '</tr>';
    }
    html += '</table>';
    const el = createWrapper(html);
    el.setAttribute('data-type', 'table');
    
    const tbl = el.querySelector('table');
    if (tbl) {
        const clone = tbl.cloneNode(true);
        clone.style.position = 'absolute'; clone.style.visibility = 'hidden';
        clone.style.width = 'max-content'; clone.style.height = 'max-content';
        clone.style.maxWidth = 'none'; clone.style.maxHeight = 'none';
        document.body.appendChild(clone);
        
        const minW = clone.offsetWidth;
        const minH = clone.offsetHeight;
        
        document.body.removeChild(clone);
        
        el.style.width = Math.max(200, minW + 10) + 'px';
        el.style.height = Math.max(100, minH + 10) + 'px';
    } else {
        el.style.width = Math.max(200, cols * 50) + 'px';
        el.style.height = Math.max(100, rows * 25) + 'px';
    }
    
    // Replace the default 200x100 history snapshot with our correctly-sized one
    if(typeof state !== 'undefined' && state.history && state.history.length > 0) {
        state.history.pop();
        state.historyIndex--;
        if(typeof pushHistory === 'function') pushHistory();
    }
}

function addTable() { 
    // Fallback if needed, but UI uses insertTable
    insertTable(3,3); 
}

    window.clearSelectedCellText = function() {
        let changed = false;
        if (window._tableSelectedCells && window._tableSelectedCells.length > 0) {
            window._tableSelectedCells.forEach(cell => {
                cell.innerHTML = '<br>';
                changed = true;
            });
        } else {
            const activeCell = ContextRibbonActions.getActiveCell();
            if (activeCell) {
                activeCell.innerHTML = '<br>';
                changed = true;
            }
        }
        
        if (changed) {
            pushHistory();
        }
    };

    // The Styled Tables gallery (openTableTemplatesModal) and its insert/apply logic now live in
    // elements/table/table-styles.js (v5.17.9), which loads after this file.

(function initCellBordersModule() {
    'use strict';

    const STYLE_OPTIONS = [
        { id: 'solid', label: 'Solid', css: 'solid' },
        { id: 'dashed', label: 'Dashed', css: 'dashed' },
        { id: 'dotted', label: 'Dotted', css: 'dotted' },
        { id: 'double', label: 'Double', css: 'double' },
        { id: 'none', label: 'None', css: 'none' }
    ];

    const QUICK_COLORS = [
        { hex: '#000000', name: 'Black' },
        { hex: '#475569', name: 'Slate' },
        { hex: '#94a3b8', name: 'Gray' },
        { hex: '#007670', name: 'OpenPublisher Teal' },
        { hex: '#2563eb', name: 'Blue' },
        { hex: '#dc2626', name: 'Red' },
        { hex: '#16a34a', name: 'Green' },
        { hex: '#ffffff', name: 'White' }
    ];

    const SIDE_LIST = ['top', 'bottom', 'left', 'right'];
    const ALL_ROLES = ['top', 'bottom', 'left', 'right', 'insideH', 'insideV'];

    const capSide = side => side.charAt(0).toUpperCase() + side.slice(1);
    const oppositeSide = side => (
        side === 'top' ? 'bottom' :
        side === 'bottom' ? 'top' :
        side === 'left' ? 'right' : 'left'
    );

    function clampNum(val, min, max, fallback) {
        const n = parseFloat(val);
        if (!Number.isFinite(n)) return fallback;
        return Math.min(max, Math.max(min, n));
    }

    function normalizeHexColor(raw, fallback) {
        const fb = fallback || '#000000';
        if (!raw || typeof raw !== 'string') return fb;
        const s = raw.trim().toLowerCase();
        if (!s || s === 'transparent' || s === 'none') return fb;
        if (s === 'black') return '#000000';
        if (s === 'white') return '#ffffff';
        if (/^#[0-9a-f]{6}$/.test(s)) return s;
        if (/^#[0-9a-f]{3}$/.test(s)) {
            return '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
        }
        const m = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/);
        if (m) {
            if (m[4] !== undefined && parseFloat(m[4]) === 0) return fb;
            const toHex = n => Math.round(clampNum(n, 0, 255, 0)).toString(16).padStart(2, '0');
            return '#' + toHex(m[1]) + toHex(m[2]) + toHex(m[3]);
        }
        return fb;
    }

    function makeNoneSpec() {
        return { style: 'none', width: 0, color: '#000000' };
    }

    function parseBorderCss(raw) {
        if (!raw || typeof raw !== 'string') return makeNoneSpec();
        const trimmed = raw.trim();
        if (!trimmed) return makeNoneSpec();
        const lower = trimmed.toLowerCase();
        if (lower === 'none' || lower === 'hidden' || lower === '0' || lower === '0px' || lower === '0pt') {
            return makeNoneSpec();
        }
        if (/\brgba\([^)]*,\s*0(?:\.0+)?\s*\)/i.test(trimmed) || /\btransparent\b/i.test(lower)) {
            return makeNoneSpec();
        }

        const explicitColorMatch = trimmed.match(/rgba?\([^)]+\)|#[0-9a-fA-F]{3,8}/i);
        const withoutExplicitColor = explicitColorMatch
            ? trimmed.replace(explicitColorMatch[0], ' ')
            : trimmed;
        const lowerNoColor = withoutExplicitColor.toLowerCase();

        const styleMatch = lowerNoColor.match(/\b(none|hidden|solid|dashed|dotted|double|groove|ridge|inset|outset)\b/);
        let style = styleMatch ? styleMatch[1] : 'solid';
        if (style === 'none' || style === 'hidden') return makeNoneSpec();
        if (style === 'groove' || style === 'ridge' || style === 'inset' || style === 'outset') {
            style = 'solid';
        }

        let width = 1;
        const widthMatch = lowerNoColor.match(/(\d+(?:\.\d+)?|\.\d+)\s*(px|pt|cm|mm|in)?\b/);
        if (widthMatch) {
            const num = parseFloat(widthMatch[1]);
            const unit = widthMatch[2] || 'px';
            if (unit === 'pt') width = num * (96 / 72);
            else if (unit === 'mm') width = num * (96 / 25.4);
            else if (unit === 'cm') width = num * (96 / 2.54);
            else if (unit === 'in') width = num * 96;
            else width = num;
            width = Math.round(width * 100) / 100;
        } else if (/\bthin\b/.test(lowerNoColor)) {
            width = 1;
        } else if (/\bmedium\b/.test(lowerNoColor)) {
            width = 3;
        } else if (/\bthick\b/.test(lowerNoColor)) {
            width = 5;
        }

        if (!(width > 0)) return makeNoneSpec();

        let colorStr = explicitColorMatch ? explicitColorMatch[0] : '';
        if (!colorStr) {
            colorStr = withoutExplicitColor
                .replace(/\b(none|hidden|solid|dashed|dotted|double|groove|ridge|inset|outset|thin|medium|thick)\b/ig, '')
                .replace(/(\d+(?:\.\d+)?|\.\d+)\s*(px|pt|cm|mm|in)?\b/ig, '')
                .trim();
        }
        const color = normalizeHexColor(colorStr, '#000000');
        return { style, width, color };
    }

    function formatBorderCss(spec) {
        if (!spec || spec.mixed || spec.style === 'none' || !(spec.width > 0)) {
            return 'none';
        }
        const w = Math.max(1, Math.round(clampNum(spec.width, 1, 64, 1) * 100) / 100);
        const st = spec.style || 'solid';
        const col = normalizeHexColor(spec.color, '#000000');
        return `${w}px ${st} ${col}`;
    }

    function bordersEqual(a, b) {
        if (!a || !b || a.mixed || b.mixed) return false;
        const aNone = a.style === 'none' || !(a.width > 0);
        const bNone = b.style === 'none' || !(b.width > 0);
        if (aNone && bNone) return true;
        if (aNone || bNone) return false;
        return a.style === b.style &&
            Math.round(a.width * 100) === Math.round(b.width * 100) &&
            normalizeHexColor(a.color) === normalizeHexColor(b.color);
    }

    function readElementSideBorder(el, side) {
        if (!el || !el.style) return makeNoneSpec();
        const cap = capSide(side);
        const inlineFull = el.style['border' + cap];
        const inlineStyle = el.style['border' + cap + 'Style'];
        const inlineWidth = el.style['border' + cap + 'Width'];
        const inlineColor = el.style['border' + cap + 'Color'];

        if (inlineStyle === 'none' || inlineStyle === 'hidden' || inlineFull === 'none' || inlineWidth === '0px' || inlineWidth === '0') {
            return makeNoneSpec();
        }
        if (inlineFull && inlineFull !== 'initial') {
            return parseBorderCss(inlineFull);
        }
        if (inlineStyle || inlineWidth || inlineColor) {
            const w = inlineWidth ? parseBorderCss(inlineWidth + ' solid').width : 1;
            const st = inlineStyle || 'solid';
            if (st === 'none' || !(w > 0)) return makeNoneSpec();
            return {
                style: (['solid', 'dashed', 'dotted', 'double'].includes(st) ? st : 'solid'),
                width: w,
                color: normalizeHexColor(inlineColor, '#000000')
            };
        }

        if (typeof getComputedStyle === 'function') {
            try {
                const cs = getComputedStyle(el);
                if (cs) {
                    const cStyle = cs['border' + cap + 'Style'];
                    const cWidth = cs['border' + cap + 'Width'];
                    const cColor = cs['border' + cap + 'Color'];
                    if (!cStyle || cStyle === 'none' || cStyle === 'hidden') return makeNoneSpec();
                    const parsed = parseBorderCss(`${cWidth || '1px'} ${cStyle} ${cColor || '#000000'}`);
                    if (cColor && /\brgba\([^)]*,\s*0(?:\.0+)?\s*\)/i.test(cColor)) return makeNoneSpec();
                    return parsed;
                }
            } catch (e) { /* ignore detached nodes */ }
        }
        return makeNoneSpec();
    }

    function buildTableGridMap(table) {
        const grid = [];
        const cellMap = new Map();
        if (!table || !table.rows) return { grid, cellMap, numRows: 0, numCols: 0 };

        let numCols = 0;
        for (let r = 0; r < table.rows.length; r++) {
            const row = table.rows[r];
            if (!grid[r]) grid[r] = [];
            let c = 0;
            for (let i = 0; i < row.cells.length; i++) {
                const cell = row.cells[i];
                while (grid[r][c] !== undefined) c++;
                const rs = Math.max(1, parseInt(cell.getAttribute ? (cell.getAttribute('rowspan') || 1) : (cell.rowSpan || 1), 10) || 1);
                const cs = Math.max(1, parseInt(cell.getAttribute ? (cell.getAttribute('colspan') || 1) : (cell.colSpan || 1), 10) || 1);
                cellMap.set(cell, { r, c, rs, cs });
                for (let yy = 0; yy < rs; yy++) {
                    if (!grid[r + yy]) grid[r + yy] = [];
                    for (let xx = 0; xx < cs; xx++) {
                        grid[r + yy][c + xx] = cell;
                    }
                }
                c += cs;
                if (c > numCols) numCols = c;
            }
        }
        return { grid, cellMap, numRows: table.rows.length, numCols };
    }

    function getSideNeighbors(gridInfo, info, side) {
        const neighbors = [];
        const seen = new Set();
        const { grid, numRows, numCols } = gridInfo;

        if (side === 'top' && info.r > 0) {
            const row = grid[info.r - 1] || [];
            for (let col = info.c; col < info.c + info.cs; col++) {
                const nb = row[col];
                if (nb && !seen.has(nb)) { seen.add(nb); neighbors.push(nb); }
            }
        } else if (side === 'bottom' && info.r + info.rs < numRows) {
            const row = grid[info.r + info.rs] || [];
            for (let col = info.c; col < info.c + info.cs; col++) {
                const nb = row[col];
                if (nb && !seen.has(nb)) { seen.add(nb); neighbors.push(nb); }
            }
        } else if (side === 'left' && info.c > 0) {
            for (let row = info.r; row < info.r + info.rs; row++) {
                const nb = (grid[row] || [])[info.c - 1];
                if (nb && !seen.has(nb)) { seen.add(nb); neighbors.push(nb); }
            }
        } else if (side === 'right' && info.c + info.cs < numCols) {
            for (let row = info.r; row < info.r + info.rs; row++) {
                const nb = (grid[row] || [])[info.c + info.cs];
                if (nb && !seen.has(nb)) { seen.add(nb); neighbors.push(nb); }
            }
        }
        return neighbors;
    }

    function classifyCellSideRole(gridInfo, info, side, selSet) {
        const neighbors = getSideNeighbors(gridInfo, info, side);
        if (neighbors.length === 0) return side;
        const allSelected = neighbors.every(nb => selSet.has(nb));
        if (!allSelected) return side;
        return (side === 'top' || side === 'bottom') ? 'insideH' : 'insideV';
    }

    function classifySelectionEdges(table, targetCells, existingGrid) {
        const gridInfo = existingGrid || buildTableGridMap(table);
        const selSet = new Set(targetCells || []);
        const roleBuckets = { top: [], bottom: [], left: [], right: [], insideH: [], insideV: [] };
        let hasInsideH = false;
        let hasInsideV = false;

        selSet.forEach(cell => {
            const info = gridInfo.cellMap.get(cell);
            if (!info) return;
            SIDE_LIST.forEach(side => {
                const role = classifyCellSideRole(gridInfo, info, side, selSet);
                if (role === 'insideH') hasInsideH = true;
                if (role === 'insideV') hasInsideV = true;
                roleBuckets[role].push({ cell, info, side });
            });
        });

        return { gridInfo, selSet, roleBuckets, hasInsideH, hasInsideV };
    }

    function materializeTableBorders(table, gridInfo) {
        if (!table) return;
        const tblBorders = {
            top: readElementSideBorder(table, 'top'),
            right: readElementSideBorder(table, 'right'),
            bottom: readElementSideBorder(table, 'bottom'),
            left: readElementSideBorder(table, 'left')
        };

        const hasTableLevelBorder = SIDE_LIST.some(s => tblBorders[s].style !== 'none');
        if (hasTableLevelBorder) {
            gridInfo.cellMap.forEach((info, cell) => {
                if (info.r === 0 && tblBorders.top.style !== 'none' && readElementSideBorder(cell, 'top').style === 'none') {
                    cell.style.borderTop = formatBorderCss(tblBorders.top);
                }
                if (info.r + info.rs === gridInfo.numRows && tblBorders.bottom.style !== 'none' && readElementSideBorder(cell, 'bottom').style === 'none') {
                    cell.style.borderBottom = formatBorderCss(tblBorders.bottom);
                }
                if (info.c === 0 && tblBorders.left.style !== 'none' && readElementSideBorder(cell, 'left').style === 'none') {
                    cell.style.borderLeft = formatBorderCss(tblBorders.left);
                }
                if (info.c + info.cs === gridInfo.numCols && tblBorders.right.style !== 'none' && readElementSideBorder(cell, 'right').style === 'none') {
                    cell.style.borderRight = formatBorderCss(tblBorders.right);
                }
            });
            table.style.borderTop = 'none';
            table.style.borderRight = 'none';
            table.style.borderBottom = 'none';
            table.style.borderLeft = 'none';
        }

        // Preserve non-zero borderSpacing designs (e.g. floating cards), collapse standard zero-spacing grids
        let spacingVal = 0;
        try {
            const rawSp = table.style.borderSpacing || (typeof getComputedStyle === 'function' ? getComputedStyle(table).borderSpacing : '0');
            spacingVal = parseFloat(String(rawSp || '0')) || 0;
        } catch (e) { spacingVal = 0; }
        if (spacingVal === 0) {
            table.style.borderCollapse = 'collapse';
        }
    }

    function syncBorderlessTableFlag(table) {
        if (!table || !table.querySelectorAll) return true;
        const cells = Array.from(table.querySelectorAll('td, th'));
        const tableVisible = SIDE_LIST.some(s => readElementSideBorder(table, s).style !== 'none');
        const anyCellVisible = cells.some(cell => SIDE_LIST.some(s => readElementSideBorder(cell, s).style !== 'none'));
        const isBorderless = cells.length > 0 && !tableVisible && !anyCellVisible;

        const pubEl = typeof table.closest === 'function' ? table.closest('.pub-element') : null;
        if (isBorderless) {
            if (table.setAttribute) table.setAttribute('data-borderless-table', 'true');
            table.style.border = 'none';
            if (pubEl) {
                if (pubEl.setAttribute) pubEl.setAttribute('data-borderless-table', 'true');
                const contentEl = pubEl.querySelector ? pubEl.querySelector('.element-content') : null;
                if (contentEl && contentEl.style) contentEl.style.border = 'none';
            }
        } else {
            if (table.removeAttribute) table.removeAttribute('data-borderless-table');
            if (pubEl && pubEl.removeAttribute) pubEl.removeAttribute('data-borderless-table');
        }
        return isBorderless;
    }

    function applyEdgesToSelection(table, targetCells, edgeSpecs) {
        if (!table || !targetCells || targetCells.length === 0 || !edgeSpecs) return false;

        const gridInfo = buildTableGridMap(table);
        materializeTableBorders(table, gridInfo);

        const classified = classifySelectionEdges(table, targetCells, gridInfo);
        const selSet = classified.selSet;
        let modified = false;

        ALL_ROLES.forEach(role => {
            const spec = edgeSpecs[role];
            if (!spec || spec.mixed) return;
            const cssVal = formatBorderCss(spec);

            classified.roleBuckets[role].forEach(({ cell, info, side }) => {
                const prop = 'border' + capSide(side);
                const opp = oppositeSide(side);
                const oppProp = 'border' + capSide(opp);

                cell.style[prop] = cssVal;
                modified = true;

                // Sync touching neighbor's opposite edge for border-collapse: collapse
                const neighbors = getSideNeighbors(gridInfo, info, side);
                neighbors.forEach(nb => {
                    const nbInfo = gridInfo.cellMap.get(nb);
                    if (!nbInfo) return;

                    const isHoriz = (side === 'top' || side === 'bottom');
                    const nbContained = isHoriz
                        ? (nbInfo.c >= info.c && nbInfo.c + nbInfo.cs <= info.c + info.cs)
                        : (nbInfo.r >= info.r && nbInfo.r + nbInfo.rs <= info.r + info.rs);

                    if (nbContained) {
                        // Do not overwrite another selected cell's opposite edge unless it shares the same role
                        if (!selSet.has(nb) || role === 'insideH' || role === 'insideV') {
                            nb.style[oppProp] = cssVal;
                        }
                    } else if (!selSet.has(nb)) {
                        // Wider merged neighbor spans beyond this cell: preserve its border on untouched siblings first
                        const nbOld = readElementSideBorder(nb, opp);
                        if (nbOld.style !== 'none') {
                            const nbBackSiblings = getSideNeighbors(gridInfo, nbInfo, opp);
                            nbBackSiblings.forEach(sib => {
                                if (sib !== cell && !selSet.has(sib) && readElementSideBorder(sib, side).style === 'none') {
                                    sib.style[prop] = formatBorderCss(nbOld);
                                }
                            });
                        }
                        nb.style[oppProp] = 'none';
                    }
                });
            });
        });

        syncBorderlessTableFlag(table);
        if (modified && typeof window !== 'undefined') {
            if (typeof window.pushHistory === 'function') window.pushHistory();
            if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
        }
        return modified;
    }

    function getSelectedTable() {
        if (typeof state !== 'undefined' && state && state.selectedEl && state.selectedEl.querySelector) {
            return state.selectedEl.querySelector('table');
        }
        return null;
    }

    function resolveTargetCells(table, opts) {
        if (!table) return [];
        const hasMultiSel = typeof window !== 'undefined' && Array.isArray(window._tableSelectedCells) && window._tableSelectedCells.length > 0;
        const multiValid = hasMultiSel ? window._tableSelectedCells.filter(c => c && table.contains(c)) : [];

        if (opts && opts.fromContextMenu && typeof window !== 'undefined' && window._tableContextCell && table.contains(window._tableContextCell)) {
            if (multiValid.length > 1 && multiValid.includes(window._tableContextCell)) {
                return multiValid;
            }
            return [window._tableContextCell];
        }
        if (multiValid.length > 0) {
            return multiValid;
        }
        if (typeof window !== 'undefined' && window.ContextRibbonActions && typeof window.ContextRibbonActions.getTargetCells === 'function') {
            const ribbonTargets = window.ContextRibbonActions.getTargetCells();
            if (Array.isArray(ribbonTargets) && ribbonTargets.length > 0) {
                const valid = ribbonTargets.filter(c => c && table.contains(c));
                if (valid.length > 0) return valid;
            }
        }
        if (typeof document !== 'undefined' && document.activeElement && document.activeElement.closest) {
            const activeCell = document.activeElement.closest('td, th');
            if (activeCell && table.contains(activeCell)) return [activeCell];
        }
        return Array.from(table.querySelectorAll('td, th'));
    }

    function getRibbonBorderDefaults() {
        let width = 1;
        let color = '#000000';
        if (typeof document !== 'undefined') {
            const widthInp = document.getElementById('ctx-tbl-border-ribbon');
            if (widthInp) {
                const parsed = parseInt(widthInp.value, 10);
                if (Number.isFinite(parsed)) width = clampNum(parsed, 0, 12, 1);
            }
            const colorEl = document.getElementById('ctx-tbl-border-color-ribbon') ||
                document.querySelector('#ribbon-table-design .modern-color-picker');
            if (colorEl && colorEl.style && colorEl.style.backgroundColor) {
                color = normalizeHexColor(colorEl.style.backgroundColor, '#000000');
            }
        }
        return { width, color };
    }

    function presetToEdgeSpecs(presetKey, strokeSpec) {
        const visible = (!strokeSpec || strokeSpec.style === 'none' || !(strokeSpec.width > 0))
            ? { style: 'solid', width: 1, color: strokeSpec && strokeSpec.color ? strokeSpec.color : '#000000' }
            : strokeSpec;
        const none = makeNoneSpec();

        switch (presetKey) {
            case 'all':
                return { top: visible, bottom: visible, left: visible, right: visible, insideH: visible, insideV: visible };
            case 'outside':
                return { top: visible, bottom: visible, left: visible, right: visible };
            case 'inside':
                return { insideH: visible, insideV: visible };
            case 'top':
                return { top: visible };
            case 'bottom':
                return { bottom: visible };
            case 'left':
                return { left: visible };
            case 'right':
                return { right: visible };
            case 'none':
                return { top: none, bottom: none, left: none, right: none, insideH: none, insideV: none };
            default:
                return null;
        }
    }

    function applyPreset(presetKey, opts) {
        hideBordersDropdown();
        const table = getSelectedTable();
        if (!table) return false;
        const targetCells = resolveTargetCells(table, opts);
        if (targetCells.length === 0) return false;

        const defaults = getRibbonBorderDefaults();
        const stroke = presetKey === 'none'
            ? makeNoneSpec()
            : { style: 'solid', width: Math.max(1, defaults.width || 1), color: defaults.color };

        const specs = presetToEdgeSpecs(presetKey, stroke);
        if (!specs) return false;
        return applyEdgesToSelection(table, targetCells, specs);
    }

    /* ------------------------------------------------------------------ *
     *  Ribbon Quick-Preset Dropdown (#ctx-tbl-borders-dropdown)
     * ------------------------------------------------------------------ */
    const DROPDOWN_ITEMS = [
        { key: 'all', label: 'All Borders' },
        { key: 'outside', label: 'Outside Borders' },
        { key: 'inside', label: 'Inside Borders' },
        { key: 'top', label: 'Top Border' },
        { key: 'bottom', label: 'Bottom Border' },
        { key: 'left', label: 'Left Border' },
        { key: 'right', label: 'Right Border' },
        { key: 'none', label: 'No Border' }
    ];

    function borderPresetSvg(key) {
        const bgGrid = '<rect x="2" y="2" width="12" height="12" fill="none" stroke="currentColor" stroke-opacity="0.22" stroke-width="1" stroke-dasharray="1.5,1.5"/>' +
            '<line x1="8" y1="2" x2="8" y2="14" stroke="currentColor" stroke-opacity="0.22" stroke-width="1" stroke-dasharray="1.5,1.5"/>' +
            '<line x1="2" y1="8" x2="14" y2="8" stroke="currentColor" stroke-opacity="0.22" stroke-width="1" stroke-dasharray="1.5,1.5"/>';
        let active = '';
        if (key === 'all') {
            active = '<rect x="2" y="2" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.6"/>' +
                '<line x1="8" y1="2" x2="8" y2="14" stroke="currentColor" stroke-width="1.4"/>' +
                '<line x1="2" y1="8" x2="14" y2="8" stroke="currentColor" stroke-width="1.4"/>';
        } else if (key === 'outside') {
            active = '<rect x="2" y="2" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8"/>';
        } else if (key === 'inside') {
            active = '<line x1="8" y1="2" x2="8" y2="14" stroke="currentColor" stroke-width="1.6"/>' +
                '<line x1="2" y1="8" x2="14" y2="8" stroke="currentColor" stroke-width="1.6"/>';
        } else if (key === 'top') {
            active = '<line x1="2" y1="2.2" x2="14" y2="2.2" stroke="currentColor" stroke-width="2"/>';
        } else if (key === 'bottom') {
            active = '<line x1="2" y1="13.8" x2="14" y2="13.8" stroke="currentColor" stroke-width="2"/>';
        } else if (key === 'left') {
            active = '<line x1="2.2" y1="2" x2="2.2" y2="14" stroke="currentColor" stroke-width="2"/>';
        } else if (key === 'right') {
            active = '<line x1="13.8" y1="2" x2="13.8" y2="14" stroke="currentColor" stroke-width="2"/>';
        }
        return `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">${bgGrid}${active}</svg>`;
    }

    function ensureBordersDropdown() {
        if (typeof document === 'undefined') return null;
        let drop = document.getElementById('ctx-tbl-borders-dropdown');
        if (drop) return drop;

        drop = document.createElement('div');
        drop.id = 'ctx-tbl-borders-dropdown';
        drop.className = 'custom-dropdown op-tbl-borders-dropdown';
        drop.setAttribute('role', 'menu');
        drop.style.display = 'none';

        const itemsHtml = DROPDOWN_ITEMS.map(item => `
            <div class="op-tbl-borders-item" role="menuitem" data-preset="${item.key}" onmousedown="event.preventDefault()">
                <span class="op-tbl-borders-icon">${borderPresetSvg(item.key)}</span>
                <span>${item.label}</span>
            </div>`).join('');

        drop.innerHTML = itemsHtml + `
            <div class="op-tbl-borders-sep"></div>
            <div class="op-tbl-borders-item op-tbl-borders-custom" role="menuitem" data-action="custom" onmousedown="event.preventDefault()">
                <span class="op-tbl-borders-icon"><i class="fas fa-sliders-h"></i></span>
                <span>Custom Borders...</span>
            </div>`;

        drop.addEventListener('click', e => {
            e.stopPropagation();
            const item = e.target.closest('.op-tbl-borders-item');
            if (!item) return;
            const preset = item.getAttribute('data-preset');
            if (preset) {
                applyPreset(preset);
                return;
            }
            if (item.getAttribute('data-action') === 'custom') {
                hideBordersDropdown();
                openModal();
            }
        });

        document.body.appendChild(drop);
        return drop;
    }

    function hideBordersDropdown() {
        if (typeof document === 'undefined') return;
        const drop = document.getElementById('ctx-tbl-borders-dropdown');
        if (drop) drop.style.display = 'none';
        const btn = document.getElementById('ctx-tbl-borders-btn');
        if (btn) btn.setAttribute('aria-expanded', 'false');
    }

    function toggleTableBordersMenu(btn, event) {
        if (event) event.stopPropagation();
        const drop = ensureBordersDropdown();
        if (!drop) return;

        const isOpen = drop.style.display === 'block';
        if (typeof document !== 'undefined') {
            document.querySelectorAll('.custom-dropdown, .dropdown-menu').forEach(d => {
                if (d !== drop) d.style.display = 'none';
            });
        }
        if (isOpen) {
            hideBordersDropdown();
            return;
        }

        drop.style.display = 'block';
        if (btn && btn.getBoundingClientRect) {
            const rect = btn.getBoundingClientRect();
            const dropW = drop.offsetWidth || 190;
            const left = Math.min(rect.left, Math.max(8, window.innerWidth - dropW - 10));
            drop.style.left = Math.max(8, left) + 'px';
            drop.style.top = (rect.bottom + 4) + 'px';
            btn.setAttribute('aria-expanded', 'true');
        }
    }

    /* ------------------------------------------------------------------ *
     *  Interactive "Cell Borders" Modal Dialog
     * ------------------------------------------------------------------ */
    function inspectSelectionRoles(table, targetCells) {
        const classified = classifySelectionEdges(table, targetCells);
        const edges = {};
        let firstVisible = null;

        ALL_ROLES.forEach(role => {
            const entries = classified.roleBuckets[role];
            if (!entries || entries.length === 0) {
                edges[role] = makeNoneSpec();
                return;
            }
            const firstSpec = readElementSideBorder(entries[0].cell, entries[0].side);
            let allMatch = true;
            for (let i = 1; i < entries.length; i++) {
                const s = readElementSideBorder(entries[i].cell, entries[i].side);
                if (!bordersEqual(firstSpec, s)) {
                    allMatch = false;
                    break;
                }
            }
            if (allMatch) {
                edges[role] = firstSpec;
                if (!firstVisible && firstSpec.style !== 'none') firstVisible = firstSpec;
            } else {
                edges[role] = { mixed: true };
                if (!firstVisible) {
                    const found = entries.map(en => readElementSideBorder(en.cell, en.side)).find(sp => sp.style !== 'none');
                    if (found) firstVisible = found;
                }
            }
        });

        return {
            edges,
            firstVisible,
            hasInsideH: classified.hasInsideH,
            hasInsideV: classified.hasInsideV
        };
    }

    function openModal(opts) {
        if (typeof DialogSystem === 'undefined') return;
        const table = getSelectedTable();
        if (!table) return;
        const targetCells = resolveTargetCells(table, opts);
        if (targetCells.length === 0) return;

        const info = inspectSelectionRoles(table, targetCells);
        const ribbonDefaults = getRibbonBorderDefaults();
        const seedSpec = info.firstVisible || {
            style: 'solid',
            width: Math.max(1, ribbonDefaults.width || 1),
            color: ribbonDefaults.color || '#000000'
        };

        const modalState = {
            style: seedSpec.style || 'solid',
            width: clampNum(Math.round(seedSpec.width || 1), 0, 12, 1),
            color: normalizeHexColor(seedSpec.color, '#000000'),
            edges: info.edges,
            hasInsideH: info.hasInsideH,
            hasInsideV: info.hasInsideV,
            selectedEdges: new Set(),
            penDirty: false
        };

        const styleListHtml = STYLE_OPTIONS.map(opt => `
            <div role="button" tabindex="0" class="opcb-style-opt" data-style="${opt.id}">
                <span class="opcb-style-name">${opt.label}</span>
                <span class="opcb-style-sample ${opt.id === 'none' ? 'is-none' : ''}" style="${opt.id === 'none' ? '' : `border-top-style:${opt.css};`}">${opt.id === 'none' ? 'No line' : ''}</span>
            </div>`).join('');

        const swatchesHtml = QUICK_COLORS.map(sw => `
            <div role="button" tabindex="0" class="opcb-swatch" data-color="${sw.hex}" title="${sw.name}" style="background:${sw.hex};"></div>`).join('');

        const gridColsClass = modalState.hasInsideV ? 'cols-2' : 'cols-1';
        const gridRowsClass = modalState.hasInsideH ? 'rows-2' : 'rows-1';
        const cellCountLabel = targetCells.length === 1 ? '1 cell selected' : `${targetCells.length} cells selected`;

        const modalHtml = `
<div class="opcb-root" id="opcb-root">
  <div class="opcb-body">
    <div class="opcb-col-controls">
      <div class="opcb-section">
        <div class="opcb-label">Line Style</div>
        <div class="opcb-style-list" id="opcb-style-list">${styleListHtml}</div>
      </div>
      <div class="opcb-section">
        <div class="opcb-label">Width</div>
        <div class="opcb-width-row">
          <input type="range" id="opcb-width-range" min="0" max="12" step="1" value="${modalState.width}">
          <div class="opcb-width-spinner-wrap">
            <div class="modern-spinner opcb-width-spinner">
              <input type="text" id="opcb-width-num" value="${modalState.width}" inputmode="numeric">
              <div class="spin-btns">
                <div role="button" tabindex="0" data-spin="up" title="Increase width"><i class="fas fa-chevron-up"></i></div>
                <div role="button" tabindex="0" data-spin="down" title="Decrease width"><i class="fas fa-chevron-down"></i></div>
              </div>
            </div>
            <span class="opcb-px-unit">px</span>
          </div>
        </div>
      </div>
      <div class="opcb-section">
        <div class="opcb-label">Color</div>
        <div class="opcb-color-row">
          <div role="button" tabindex="0" class="modern-select opcb-color-select" id="opcb-color-well" title="Open Custom Color Picker">
            <span class="opcb-color-select-inner">
              <span class="opcb-color-chip" id="opcb-color-chip" style="background:${modalState.color};"></span>
              <span class="opcb-color-hex" id="opcb-color-hex">${modalState.color.toUpperCase()}</span>
            </span>
            <div class="arrow-box"><i class="fas fa-chevron-down" style="font-size:10px;"></i></div>
          </div>
        </div>
        <div class="opcb-swatches" id="opcb-swatches">${swatchesHtml}</div>
      </div>
    </div>

    <div class="opcb-col-preview">
      <div class="opcb-preview-top">
        <span class="opcb-label">Preview</span>
        <div class="opcb-presets">
          <div role="button" tabindex="0" class="opcb-pill" data-preset="none">None</div>
          <div role="button" tabindex="0" class="opcb-pill" data-preset="outside">Outside</div>
          <div role="button" tabindex="0" class="opcb-pill" data-preset="all">All</div>
        </div>
      </div>

      <div class="opcb-diagram-area">
        <div class="opcb-diagram-row">
          <div class="opcb-side-btns">
            <div role="button" tabindex="0" class="opcb-edge-btn" data-edge="top" aria-pressed="false" title="Select Top Border">${borderPresetSvg('top')}<span>Top</span></div>
            <div role="button" tabindex="${modalState.hasInsideH ? '0' : '-1'}" class="opcb-edge-btn ${modalState.hasInsideH ? '' : 'is-disabled'}" data-edge="insideH" aria-pressed="false" aria-disabled="${modalState.hasInsideH ? 'false' : 'true'}" title="Select Inside Horizontal Border">${borderPresetSvg('inside')}<span>Inside H</span></div>
            <div role="button" tabindex="0" class="opcb-edge-btn" data-edge="bottom" aria-pressed="false" title="Select Bottom Border">${borderPresetSvg('bottom')}<span>Bottom</span></div>
          </div>
          <div class="opcb-canvas-wrap">
            <div class="opcb-canvas ${gridColsClass} ${gridRowsClass}" id="opcb-canvas">
              <div class="opcb-corner tl"></div>
              <div class="opcb-corner tr"></div>
              <div class="opcb-corner bl"></div>
              <div class="opcb-corner br"></div>
              <div class="opcb-preview-grid" id="opcb-preview-grid">
                <div class="opcb-pv-cell">Text</div>
                ${modalState.hasInsideV ? '<div class="opcb-pv-cell">Text</div>' : ''}
                ${modalState.hasInsideH ? '<div class="opcb-pv-cell">Text</div>' : ''}
                ${modalState.hasInsideH && modalState.hasInsideV ? '<div class="opcb-pv-cell">Text</div>' : ''}
              </div>
              <div role="button" tabindex="0" class="opcb-hit opcb-hit-top" data-edge="top" aria-pressed="false" title="Select Top Border"><span class="opcb-line"></span></div>
              <div role="button" tabindex="0" class="opcb-hit opcb-hit-bottom" data-edge="bottom" aria-pressed="false" title="Select Bottom Border"><span class="opcb-line"></span></div>
              <div role="button" tabindex="0" class="opcb-hit opcb-hit-left" data-edge="left" aria-pressed="false" title="Select Left Border"><span class="opcb-line"></span></div>
              <div role="button" tabindex="0" class="opcb-hit opcb-hit-right" data-edge="right" aria-pressed="false" title="Select Right Border"><span class="opcb-line"></span></div>
              ${modalState.hasInsideH ? '<div role="button" tabindex="0" class="opcb-hit opcb-hit-insideH" data-edge="insideH" aria-pressed="false" title="Select Inside Horizontal Border"><span class="opcb-line"></span></div>' : ''}
              ${modalState.hasInsideV ? '<div role="button" tabindex="0" class="opcb-hit opcb-hit-insideV" data-edge="insideV" aria-pressed="false" title="Select Inside Vertical Border"><span class="opcb-line"></span></div>' : ''}
            </div>
          </div>
        </div>
        <div class="opcb-bottom-btns">
          <div role="button" tabindex="0" class="opcb-edge-btn" data-edge="left" aria-pressed="false" title="Select Left Border">${borderPresetSvg('left')}<span>Left</span></div>
          <div role="button" tabindex="${modalState.hasInsideV ? '0' : '-1'}" class="opcb-edge-btn ${modalState.hasInsideV ? '' : 'is-disabled'}" data-edge="insideV" aria-pressed="false" aria-disabled="${modalState.hasInsideV ? 'false' : 'true'}" title="Select Inside Vertical Border">${borderPresetSvg('inside')}<span>Inside V</span></div>
          <div role="button" tabindex="0" class="opcb-edge-btn" data-edge="right" aria-pressed="false" title="Select Right Border">${borderPresetSvg('right')}<span>Right</span></div>
        </div>
      </div>

      <div class="opcb-caption">
        <span>${cellCountLabel}</span>
        <span>Select edge(s), then pick style, width, or color</span>
      </div>
    </div>
  </div>

  <div class="opcb-foot">
    <button type="button" class="btn-secondary" data-act="cancel">Cancel</button>
    <button type="button" class="btn-primary" data-act="apply">Apply Borders</button>
  </div>
</div>`;

        DialogSystem.show('Cell Borders', modalHtml, null, false, 'Apply Borders');
        const box = document.getElementById('custom-dialog-box');
        if (!box) return;
        box.classList.add('op-cell-borders-modal');

        function closeCustomColorPicker() {
            if (typeof window !== 'undefined' && window.CustomColorPicker && window.CustomColorPicker.isOpen && typeof window.CustomColorPicker.close === 'function') {
                window.CustomColorPicker.close();
            }
        }

        // Clean up dialog class and color picker popup when modal closes
        const prevCancel = window._dialogCancelHook;
        window._dialogCancelHook = function() {
            closeCustomColorPicker();
            box.classList.remove('op-cell-borders-modal');
            if (typeof prevCancel === 'function') prevCancel();
        };

        const root = box.querySelector('#opcb-root');
        if (!root) return;

        function getActiveStroke() {
            if (modalState.style === 'none' || !(modalState.width > 0)) {
                return makeNoneSpec();
            }
            return {
                style: modalState.style,
                width: Math.max(1, modalState.width),
                color: modalState.color
            };
        }

        function getVisibleStrokeForPreset() {
            return {
                style: modalState.style === 'none' ? 'solid' : modalState.style,
                width: modalState.width > 0 ? modalState.width : 1,
                color: modalState.color || '#000000'
            };
        }

        function applyActivePenToSelectedEdges() {
            if (modalState.selectedEdges.size === 0) return;
            const pen = getActiveStroke();
            modalState.selectedEdges.forEach(role => {
                modalState.edges[role] = { ...pen };
            });
        }

        function paintLineElement(lineEl, spec, isVert) {
            if (!lineEl) return;
            lineEl.classList.remove('is-none', 'is-mixed');
            lineEl.style.borderTop = '';
            lineEl.style.borderLeft = '';
            if (spec && spec.mixed) {
                lineEl.classList.add('is-mixed');
                return;
            }
            if (!spec || spec.style === 'none' || !(spec.width > 0)) {
                lineEl.classList.add('is-none');
                return;
            }
            const displayW = spec.style === 'double'
                ? Math.max(3, Math.min(8, spec.width))
                : Math.max(1, Math.min(8, spec.width));
            const rule = `${displayW}px ${spec.style} ${spec.color}`;
            if (isVert) lineEl.style.borderLeft = rule;
            else lineEl.style.borderTop = rule;
        }

        function renderModal() {
            root.querySelectorAll('.opcb-style-opt').forEach(btn => {
                btn.classList.toggle('is-active', btn.getAttribute('data-style') === modalState.style);
            });

            const wRange = root.querySelector('#opcb-width-range');
            const wNum = root.querySelector('#opcb-width-num');
            if (wRange) wRange.value = String(modalState.width);
            if (wNum && document.activeElement !== wNum) wNum.value = String(modalState.width);

            const chip = root.querySelector('#opcb-color-chip');
            const cHex = root.querySelector('#opcb-color-hex');
            if (chip) chip.style.background = modalState.color;
            if (cHex) cHex.textContent = modalState.color.toUpperCase();

            root.querySelectorAll('.opcb-swatch').forEach(sw => {
                sw.classList.toggle('is-active', sw.getAttribute('data-color').toLowerCase() === modalState.color.toLowerCase());
            });

            ALL_ROLES.forEach(role => {
                const spec = modalState.edges[role];
                const isSelected = modalState.selectedEdges.has(role);
                const hasBorder = Boolean(spec && !spec.mixed && spec.style !== 'none' && spec.width > 0);
                const isMixed = Boolean(spec && spec.mixed);
                const isVert = (role === 'left' || role === 'right' || role === 'insideV');

                const hitWrap = root.querySelector(`.opcb-hit[data-edge="${role}"]`);
                if (hitWrap) {
                    hitWrap.classList.toggle('is-selected', isSelected);
                    hitWrap.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
                    paintLineElement(hitWrap.querySelector('.opcb-line'), spec, isVert);
                }

                const btn = root.querySelector(`.opcb-edge-btn[data-edge="${role}"]`);
                if (btn) {
                    btn.classList.toggle('is-selected', isSelected);
                    btn.classList.toggle('has-border', hasBorder);
                    btn.classList.toggle('is-mixed', isMixed);
                    btn.setAttribute('aria-pressed', isSelected ? 'true' : 'false');
                }
            });
        }

        function toggleEdgeSelection(role) {
            if (role === 'insideH' && !modalState.hasInsideH) return;
            if (role === 'insideV' && !modalState.hasInsideV) return;

            if (modalState.selectedEdges.has(role)) {
                modalState.selectedEdges.delete(role);
            } else {
                modalState.selectedEdges.add(role);
                const cur = modalState.edges[role];
                const pen = getActiveStroke();
                if (modalState.penDirty || !cur || (!cur.mixed && cur.style === 'none' && pen.style !== 'none')) {
                    modalState.edges[role] = { ...pen };
                } else if (!modalState.penDirty && modalState.selectedEdges.size === 1 && cur && !cur.mixed && cur.style !== 'none' && cur.width > 0) {
                    modalState.style = cur.style;
                    modalState.width = clampNum(Math.round(cur.width), 0, 12, modalState.width);
                    modalState.color = normalizeHexColor(cur.color, '#000000');
                }
            }
            renderModal();
        }

        root.addEventListener('click', e => {
            const styleBtn = e.target.closest('.opcb-style-opt');
            if (styleBtn) {
                const st = styleBtn.getAttribute('data-style');
                modalState.style = st;
                if (st !== 'none' && modalState.width === 0) modalState.width = 1;
                modalState.penDirty = true;
                applyActivePenToSelectedEdges();
                renderModal();
                return;
            }

            const colorWell = e.target.closest('#opcb-color-well');
            if (colorWell) {
                e.stopPropagation();
                if (typeof window !== 'undefined' && window.CustomColorPicker && typeof window.CustomColorPicker.open === 'function') {
                    window.CustomColorPicker.open(colorWell, modalState.color, chosenColor => {
                        modalState.color = normalizeHexColor(chosenColor, modalState.color);
                        if (modalState.style === 'none') modalState.style = 'solid';
                        if (modalState.width === 0) modalState.width = 1;
                        modalState.penDirty = true;
                        applyActivePenToSelectedEdges();
                        renderModal();
                    });
                }
                return;
            }

            const swatch = e.target.closest('.opcb-swatch');
            if (swatch) {
                modalState.color = normalizeHexColor(swatch.getAttribute('data-color'), '#000000');
                if (modalState.style === 'none') modalState.style = 'solid';
                if (modalState.width === 0) modalState.width = 1;
                modalState.penDirty = true;
                applyActivePenToSelectedEdges();
                renderModal();
                return;
            }

            const presetBtn = e.target.closest('[data-preset]');
            if (presetBtn) {
                const key = presetBtn.getAttribute('data-preset');
                if (key === 'none') {
                    ALL_ROLES.forEach(r => { modalState.edges[r] = makeNoneSpec(); });
                    modalState.selectedEdges.clear();
                } else if (key === 'outside') {
                    const vis = getVisibleStrokeForPreset();
                    ['top', 'bottom', 'left', 'right'].forEach(r => { modalState.edges[r] = { ...vis }; });
                    if (modalState.hasInsideH) modalState.edges.insideH = makeNoneSpec();
                    if (modalState.hasInsideV) modalState.edges.insideV = makeNoneSpec();
                    modalState.selectedEdges = new Set(['top', 'bottom', 'left', 'right']);
                } else if (key === 'all') {
                    const vis = getVisibleStrokeForPreset();
                    const sel = ['top', 'bottom', 'left', 'right'];
                    if (modalState.hasInsideH) sel.push('insideH');
                    if (modalState.hasInsideV) sel.push('insideV');
                    sel.forEach(r => { modalState.edges[r] = { ...vis }; });
                    modalState.selectedEdges = new Set(sel);
                }
                renderModal();
                return;
            }

            const edgeTarget = e.target.closest('[data-edge]');
            if (edgeTarget && !edgeTarget.classList.contains('is-disabled') && edgeTarget.getAttribute('aria-disabled') !== 'true') {
                toggleEdgeSelection(edgeTarget.getAttribute('data-edge'));
                return;
            }

            const spinBtn = e.target.closest('[data-spin]');
            if (spinBtn) {
                e.stopPropagation();
                const delta = spinBtn.getAttribute('data-spin') === 'up' ? 1 : -1;
                onWidthChange(clampNum(modalState.width + delta, 0, 12, modalState.width));
                return;
            }

            const actBtn = e.target.closest('[data-act]');
            if (actBtn) {
                const act = actBtn.getAttribute('data-act');
                if (act === 'cancel') {
                    closeCustomColorPicker();
                    DialogSystem.close();
                } else if (act === 'apply') {
                    closeCustomColorPicker();
                    applyEdgesToSelection(table, targetCells, modalState.edges);
                    if (modalState.style !== 'none' && modalState.width > 0) {
                        const wInp = document.getElementById('ctx-tbl-border-ribbon');
                        if (wInp) wInp.value = String(Math.round(modalState.width));
                        const cEl = document.getElementById('ctx-tbl-border-color-ribbon') ||
                            document.querySelector('#ribbon-table-design .modern-color-picker');
                        if (cEl && cEl.style) cEl.style.backgroundColor = modalState.color;
                    }
                    DialogSystem.close();
                }
            }
        });

        root.addEventListener('keydown', e => {
            if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[role="button"]') && e.target.getAttribute('aria-disabled') !== 'true') {
                e.preventDefault();
                e.target.click();
            }
        });

        const widthRange = root.querySelector('#opcb-width-range');
        const widthNum = root.querySelector('#opcb-width-num');
        const onWidthChange = val => {
            const w = clampNum(Math.round(parseFloat(val)), 0, 12, modalState.width);
            modalState.width = w;
            if (w === 0) modalState.style = 'none';
            else if (modalState.style === 'none') modalState.style = 'solid';
            modalState.penDirty = true;
            applyActivePenToSelectedEdges();
            renderModal();
        };
        if (widthRange) widthRange.addEventListener('input', () => onWidthChange(widthRange.value));
        if (widthNum) {
            widthNum.addEventListener('input', () => {
                if (widthNum.value === '') return;
                onWidthChange(widthNum.value);
            });
            widthNum.addEventListener('blur', () => {
                widthNum.value = String(modalState.width);
                renderModal();
            });
            widthNum.addEventListener('keydown', e => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    e.stopPropagation();
                    onWidthChange(widthNum.value);
                } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    onWidthChange(clampNum(modalState.width + 1, 0, 12, modalState.width));
                } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    onWidthChange(clampNum(modalState.width - 1, 0, 12, modalState.width));
                }
            });
        }

        renderModal();
    }

    if (typeof document !== 'undefined') {
        document.addEventListener('click', e => {
            const drop = document.getElementById('ctx-tbl-borders-dropdown');
            if (!drop || drop.style.display !== 'block') return;
            const btn = document.getElementById('ctx-tbl-borders-btn');
            if (drop.contains(e.target) || (btn && btn.contains(e.target))) return;
            hideBordersDropdown();
        });
        document.addEventListener('keydown', e => {
            if (e.key === 'Escape') hideBordersDropdown();
        });
    }

    const host = (typeof window !== 'undefined') ? window : globalThis;
    host.toggleTableBordersMenu = toggleTableBordersMenu;
    host.applyTableBorderPreset = applyPreset;
    host.openCellBordersModal = openModal;
    host.OpCellBorders = {
        parseBorderCss,
        formatBorderCss,
        bordersEqual,
        normalizeHexColor,
        buildTableGridMap,
        classifySelectionEdges,
        applyEdgesToSelection,
        syncBorderlessTableFlag,
        resolveTargetCells,
        presetToEdgeSpecs,
        applyPreset,
        openModal
    };
})();

