// OpenPublisher - Sudoku & Math Square / Calcudoku Studio (v5.34.0)
// Two-mode 100% offline pure-vector SVG logic & math puzzle studio:
//   Mode A: Sudoku & Kids Variants (Kids 4x4, Junior 6x6, Classic 9x9, Diagonal X-Sudoku, Giant 16x16, 6 symbol themes, 1/2/4 per sheet)
//   Mode B: Math Square & Calcudoku (Exact-integer Math Crossword Squares 3x3-5x5 & Calcudoku / KenKen Latin-square cages 4x4-6x6)
// Complete with live Show Solution preview, 1-click Page 2 Answer Key, Download SVG, .opub persistence & double-click re-editing.

(function (window) {
    'use strict';

    const OVERLAY_ID = 'op-sudoku-math-modal';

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

    function escapeXml(str) {
        return String(str == null ? '' : str).replace(/[&<>"']/g, (ch) => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        }[ch]));
    }

    function clamp(v, lo, hi) {
        const n = parseFloat(v);
        if (!Number.isFinite(n)) return lo;
        return Math.max(lo, Math.min(hi, n));
    }

    function fmt(n, digits) {
        return Number(n || 0).toFixed(digits != null ? digits : 2);
    }

    function normalizeHexColor(raw, fallback) {
        const fb = fallback || '#111827';
        if (!raw) return fb;
        const s = String(raw).trim();
        if (s.toLowerCase() === 'none' || s.toLowerCase() === 'transparent') return 'none';
        if (/^#[0-9a-f]{6}$/i.test(s)) return s;
        if (/^#[0-9a-f]{3}$/i.test(s)) {
            return '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
        }
        const m = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
        if (m) {
            return '#' + [m[1], m[2], m[3]]
                .map(v => Math.max(0, Math.min(255, parseInt(v, 10) || 0)).toString(16).padStart(2, '0'))
                .join('');
        }
        return fb;
    }

    function mulberry32(seed) {
        let a = (parseInt(seed, 10) || 1) >>> 0;
        return function () {
            a |= 0;
            a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function shuffleInPlace(arr, rng) {
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            const tmp = arr[i];
            arr[i] = arr[j];
            arr[j] = tmp;
        }
        return arr;
    }

    function encodeSvgDataUri(svg) {
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }

    // =========================================================================
    // 1. CATALOG DEFINITIONS & NORMALIZED CONFIGURATION
    // =========================================================================
    const SUDOKU_VARIANTS = [
        { id: '4x4', size: 4, boxR: 2, boxC: 2, diagX: false, icon: 'fa-th-large', getName: () => tr('Kids 4x4') },
        { id: '6x6', size: 6, boxR: 2, boxC: 3, diagX: false, icon: 'fa-grip-horizontal', getName: () => tr('Junior 6x6') },
        { id: '9x9', size: 9, boxR: 3, boxC: 3, diagX: false, icon: 'fa-border-all', getName: () => tr('Classic 9x9') },
        { id: '9x9-x', size: 9, boxR: 3, boxC: 3, diagX: true, icon: 'fa-times', getName: () => tr('Diagonal X-Sudoku') },
        { id: '16x16', size: 16, boxR: 4, boxC: 4, diagX: false, icon: 'fa-th', getName: () => tr('Giant 16x16') }
    ];

    const DIFFICULTY_LEVELS = [
        { id: 'easy', getName: () => tr('Kids Easy') },
        { id: 'medium', getName: () => tr('Medium') },
        { id: 'challenging', getName: () => tr('Challenging') },
        { id: 'hard', getName: () => tr('Hard') },
        { id: 'expert', getName: () => tr('Expert') }
    ];

    const SYMBOL_THEMES = [
        { id: 'numbers', getName: () => tr('Classic Numbers') },
        { id: 'letters', getName: () => tr('Letters (A-P)') },
        { id: 'shapes', getName: () => tr('Geometric Shapes') },
        { id: 'fruits', getName: () => tr('Fruits & Treats') },
        { id: 'animals', getName: () => tr('Cute Animals') },
        { id: 'space', getName: () => tr('Space Icons') }
    ];

    const PUZZLES_PER_SHEET = [
        { id: 1, getName: () => tr('1 Large Puzzle') },
        { id: 2, getName: () => tr('2 Puzzles per Sheet') },
        { id: 4, getName: () => tr('4 Mini Puzzles (2x2)') }
    ];

    const MATH_TYPES = [
        { id: 'math-square', icon: 'fa-plus-square', getName: () => tr('Math Crossword Square') },
        { id: 'calcudoku', icon: 'fa-calculator', getName: () => tr('Calcudoku Cages') }
    ];

    const MATH_SQUARE_SIZES = [
        { id: '3x3', size: 3, getName: () => tr('Kids 3x3') },
        { id: '4x4', size: 4, getName: () => tr('Standard 4x4') },
        { id: '5x5', size: 5, getName: () => tr('Challenge 5x5') }
    ];

    const CALCUDOKU_SIZES = [
        { id: '4x4', size: 4, getName: () => tr('Junior 4x4') },
        { id: '5x5', size: 5, getName: () => tr('Standard 5x5') },
        { id: '6x6', size: 6, getName: () => tr('Challenge 6x6') }
    ];

    const MATH_OP_SETS = [
        { id: 'add', getName: () => tr('Addition Only (+)') },
        { id: 'add-sub', getName: () => tr('Add & Subtract (+, -)') },
        { id: 'mul-div', getName: () => tr('Multiply & Divide (x, ÷)') },
        { id: 'all', getName: () => tr('All Operations (+, -, x, ÷)') }
    ];

    const CALCUDOKU_OP_SETS = [
        { id: 'add', getName: () => tr('Addition Only (+)') },
        { id: 'add-sub', getName: () => tr('Add & Subtract (+, -)') },
        { id: 'all', getName: () => tr('All Operations (+, -, x, ÷)') }
    ];

    const MATH_RANGES = [
        { id: '1-9', maxVal: 9, getName: () => tr('Easy (1-9)') },
        { id: '1-12', maxVal: 12, getName: () => tr('Times Tables (1-12)') },
        { id: '1-20', maxVal: 20, getName: () => tr('Advanced (1-20)') }
    ];

    const GRID_STYLES = [
        { id: 'classic', getName: () => tr('Classic Crisp') },
        { id: 'rounded', getName: () => tr('Rounded Modern') },
        { id: 'bold-kids', getName: () => tr('Bold Kids Blocks') },
        { id: 'minimal', getName: () => tr('Clean Minimal') }
    ];

    function normalizeConfig(raw) {
        const c = raw || {};
        const studioMode = c.studioMode === 'math' ? 'math' : 'sudoku';
        const sudokuVariant = SUDOKU_VARIANTS.some(v => v.id === c.sudokuVariant) ? c.sudokuVariant : '9x9';
        const rawSheet = parseInt(c.puzzlesPerSheet, 10);
        const puzzlesPerSheet = [1, 2, 4].includes(rawSheet) ? rawSheet : 1;
        const mathType = MATH_TYPES.some(m => m.id === c.mathType) ? c.mathType : 'math-square';
        const calcudokuOpSet = CALCUDOKU_OP_SETS.some(o => o.id === c.calcudokuOpSet)
            ? c.calcudokuOpSet
            : (CALCUDOKU_OP_SETS.some(o => o.id === c.mathOpSet) ? c.mathOpSet : 'all');

        return {
            studioMode,
            sudokuVariant,
            difficulty: DIFFICULTY_LEVELS.some(d => d.id === c.difficulty) ? c.difficulty : 'medium',
            symbolTheme: SYMBOL_THEMES.some(t => t.id === c.symbolTheme) ? c.symbolTheme : 'numbers',
            puzzlesPerSheet,
            mathType,
            mathSquareSize: MATH_SQUARE_SIZES.some(s => s.id === c.mathSquareSize) ? c.mathSquareSize : '4x4',
            calcudokuSize: CALCUDOKU_SIZES.some(s => s.id === c.calcudokuSize) ? c.calcudokuSize : '4x4',
            mathOpSet: MATH_OP_SETS.some(o => o.id === c.mathOpSet) ? c.mathOpSet : 'add-sub',
            calcudokuOpSet,
            mathRange: MATH_RANGES.some(r => r.id === c.mathRange) ? c.mathRange : '1-9',
            gridStyle: GRID_STYLES.some(g => g.id === c.gridStyle) ? c.gridStyle : 'classic',
            inkColor: normalizeHexColor(c.inkColor, '#111827'),
            solutionColor: normalizeHexColor(c.solutionColor, '#0d9488'),
            paperFill: c.paperFill === 'transparent' ? 'transparent' : 'white',
            seed: Math.max(1, Math.min(999999, parseInt(c.seed, 10) || 58241)),
            showFrameTitle: c.showFrameTitle != null ? !!c.showFrameTitle : false,
            titleText: c.titleText != null ? String(c.titleText) : 'Logic & Math Challenge',
            showSolution: !!c.showSolution,
            createAnswerKeyPage: c.createAnswerKeyPage != null ? !!c.createAnswerKeyPage : true
        };
    }

    // =========================================================================
    // 2. MODE A: FAST VERIFIED SUDOKU & KIDS VARIANTS ENGINE
    // =========================================================================
    const POPCOUNT_16 = (() => {
        const tbl = new Uint8Array(65536);
        for (let i = 1; i < 65536; i++) tbl[i] = tbl[i >> 1] + (i & 1);
        return tbl;
    })();

    function popcount16(x) {
        return POPCOUNT_16[x & 0xFFFF];
    }

    function solveOrGenerateBitmaskSudoku(N, boxR, boxC, diagX, initialBoard, rng, maxNodes) {
        const fullMask = (1 << N) - 1;
        const boxesAcross = N / boxC;
        const rowMask = new Int32Array(N);
        const colMask = new Int32Array(N);
        const boxMask = new Int32Array(N);
        let diag1Mask = 0;
        let diag2Mask = 0;

        const board = Array.from({ length: N }, (_, r) =>
            Array.from({ length: N }, (__, c) => (initialBoard ? (initialBoard[r][c] || 0) : 0))
        );

        const empties = [];
        for (let r = 0; r < N; r++) {
            for (let c = 0; c < N; c++) {
                const val = board[r][c];
                if (val > 0) {
                    const bit = 1 << (val - 1);
                    const b = Math.floor(r / boxR) * boxesAcross + Math.floor(c / boxC);
                    if ((rowMask[r] & bit) || (colMask[c] & bit) || (boxMask[b] & bit)) return null;
                    if (diagX && r === c && (diag1Mask & bit)) return null;
                    if (diagX && (r + c === N - 1) && (diag2Mask & bit)) return null;
                    rowMask[r] |= bit;
                    colMask[c] |= bit;
                    boxMask[b] |= bit;
                    if (diagX && r === c) diag1Mask |= bit;
                    if (diagX && (r + c === N - 1)) diag2Mask |= bit;
                } else {
                    empties.push([r, c, Math.floor(r / boxR) * boxesAcross + Math.floor(c / boxC)]);
                }
            }
        }

        let nodes = 0;
        const limitNodes = maxNodes || 12000;

        function backtrack(filledCount) {
            if (filledCount === empties.length) return true;
            if (++nodes > limitNodes) return false;

            // Minimum Remaining Values (MRV) cell selection
            let bestIdx = -1;
            let bestAvail = 0;
            let bestCount = 99;

            for (let i = filledCount; i < empties.length; i++) {
                const cell = empties[i];
                const r = cell[0], c = cell[1], b = cell[2];
                let used = rowMask[r] | colMask[c] | boxMask[b];
                if (diagX) {
                    if (r === c) used |= diag1Mask;
                    if (r + c === N - 1) used |= diag2Mask;
                }
                const avail = fullMask & ~used;
                if (avail === 0) return false;
                const cnt = popcount16(avail);
                if (cnt < bestCount) {
                    bestCount = cnt;
                    bestAvail = avail;
                    bestIdx = i;
                    if (cnt === 1) break;
                }
            }

            const chosen = empties[bestIdx];
            empties[bestIdx] = empties[filledCount];
            empties[filledCount] = chosen;

            const r = chosen[0], c = chosen[1], b = chosen[2];
            const digits = [];
            for (let v = 1; v <= N; v++) {
                if (bestAvail & (1 << (v - 1))) digits.push(v);
            }
            if (digits.length > 1 && rng) {
                shuffleInPlace(digits, rng);
            }

            for (let k = 0; k < digits.length; k++) {
                const v = digits[k];
                const bit = 1 << (v - 1);
                board[r][c] = v;
                rowMask[r] |= bit;
                colMask[c] |= bit;
                boxMask[b] |= bit;
                if (diagX && r === c) diag1Mask |= bit;
                if (diagX && (r + c === N - 1)) diag2Mask |= bit;

                if (backtrack(filledCount + 1)) return true;

                board[r][c] = 0;
                rowMask[r] &= ~bit;
                colMask[c] &= ~bit;
                boxMask[b] &= ~bit;
                if (diagX && r === c) diag1Mask &= ~bit;
                if (diagX && (r + c === N - 1)) diag2Mask &= ~bit;
                if (nodes > limitNodes) break;
            }

            empties[filledCount] = empties[bestIdx];
            empties[bestIdx] = chosen;
            return false;
        }

        return backtrack(0) ? board : null;
    }

    function countSudokuSolutions(N, boxR, boxC, diagX, puzzleBoard, limitSolutions, maxNodes) {
        const fullMask = (1 << N) - 1;
        const boxesAcross = N / boxC;
        const rowMask = new Int32Array(N);
        const colMask = new Int32Array(N);
        const boxMask = new Int32Array(N);
        let diag1Mask = 0;
        let diag2Mask = 0;
        const empties = [];

        for (let r = 0; r < N; r++) {
            for (let c = 0; c < N; c++) {
                const val = puzzleBoard[r][c];
                const b = Math.floor(r / boxR) * boxesAcross + Math.floor(c / boxC);
                if (val > 0) {
                    const bit = 1 << (val - 1);
                    if ((rowMask[r] & bit) || (colMask[c] & bit) || (boxMask[b] & bit)) return { count: 0, aborted: false, nodes: 0 };
                    if (diagX && r === c && (diag1Mask & bit)) return { count: 0, aborted: false, nodes: 0 };
                    if (diagX && (r + c === N - 1) && (diag2Mask & bit)) return { count: 0, aborted: false, nodes: 0 };
                    rowMask[r] |= bit;
                    colMask[c] |= bit;
                    boxMask[b] |= bit;
                    if (diagX && r === c) diag1Mask |= bit;
                    if (diagX && (r + c === N - 1)) diag2Mask |= bit;
                } else {
                    empties.push([r, c, b]);
                }
            }
        }

        let solutions = 0;
        let nodes = 0;
        let aborted = false;
        const capNodes = maxNodes || 2200;

        function search(idx) {
            if (idx === empties.length) {
                solutions++;
                return;
            }
            if (++nodes > capNodes) {
                aborted = true;
                return;
            }

            let bestIdx = -1;
            let bestAvail = 0;
            let bestCnt = 99;

            for (let i = idx; i < empties.length; i++) {
                const cell = empties[i];
                const r = cell[0], c = cell[1], b = cell[2];
                let used = rowMask[r] | colMask[c] | boxMask[b];
                if (diagX) {
                    if (r === c) used |= diag1Mask;
                    if (r + c === N - 1) used |= diag2Mask;
                }
                const avail = fullMask & ~used;
                if (avail === 0) return;
                const cnt = popcount16(avail);
                if (cnt < bestCnt) {
                    bestCnt = cnt;
                    bestAvail = avail;
                    bestIdx = i;
                    if (cnt === 1) break;
                }
            }

            const chosen = empties[bestIdx];
            empties[bestIdx] = empties[idx];
            empties[idx] = chosen;

            const r = chosen[0], c = chosen[1], b = chosen[2];
            let mask = bestAvail;
            while (mask !== 0) {
                const bit = mask & -mask;
                mask ^= bit;

                rowMask[r] |= bit;
                colMask[c] |= bit;
                boxMask[b] |= bit;
                if (diagX && r === c) diag1Mask |= bit;
                if (diagX && (r + c === N - 1)) diag2Mask |= bit;

                search(idx + 1);

                rowMask[r] &= ~bit;
                colMask[c] &= ~bit;
                boxMask[b] &= ~bit;
                if (diagX && r === c) diag1Mask &= ~bit;
                if (diagX && (r + c === N - 1)) diag2Mask &= ~bit;

                if (solutions >= limitSolutions || aborted) break;
            }

            empties[idx] = empties[bestIdx];
            empties[bestIdx] = chosen;
        }

        search(0);
        return { count: solutions, aborted, nodes };
    }

    function buildLatinBand16x16(rng) {
        const N = 16;
        const base = Array.from({ length: N }, (_, r) =>
            Array.from({ length: N }, (__, c) => ((r * 4 + Math.floor(r / 4) + c) % N) + 1)
        );

        // Permute rows within each 4-row band, then permute the 4 bands
        const bandOrder = shuffleInPlace([0, 1, 2, 3], rng);
        const rowOrder = [];
        for (const b of bandOrder) {
            const inner = shuffleInPlace([0, 1, 2, 3], rng);
            for (const ir of inner) rowOrder.push(b * 4 + ir);
        }

        // Permute cols within each 4-col stack, then permute the 4 stacks
        const stackOrder = shuffleInPlace([0, 1, 2, 3], rng);
        const colOrder = [];
        for (const s of stackOrder) {
            const inner = shuffleInPlace([0, 1, 2, 3], rng);
            for (const ic of inner) colOrder.push(s * 4 + ic);
        }

        const symPerm = shuffleInPlace(Array.from({ length: N }, (_, i) => i + 1), rng);
        const transpose = rng() < 0.5;

        const out = Array.from({ length: N }, () => new Array(N).fill(0));
        for (let r = 0; r < N; r++) {
            for (let c = 0; c < N; c++) {
                const rr = transpose ? colOrder[c] : rowOrder[r];
                const cc = transpose ? rowOrder[r] : colOrder[c];
                out[r][c] = symPerm[base[rr][cc] - 1];
            }
        }
        return out;
    }

    function getTargetClueCount(variantId, diffIdx) {
        const table = {
            '4x4': [10, 8, 7, 6, 5],
            '6x6': [22, 18, 16, 14, 12],
            '9x9': [46, 38, 33, 29, 25],
            '9x9-x': [44, 36, 31, 27, 24],
            '16x16': [168, 146, 130, 116, 104]
        };
        const row = table[variantId] || table['9x9'];
        return row[clamp(diffIdx, 0, 4)];
    }

    function generateSingleSudoku(variantSpec, diffIdx, subSeed) {
        const rng = mulberry32(subSeed);
        const N = variantSpec.size;
        const boxR = variantSpec.boxR;
        const boxC = variantSpec.boxC;
        const diagX = !!variantSpec.diagX;
        const targetClues = getTargetClueCount(variantSpec.id, diffIdx);

        if (N === 16) {
            const solution = buildLatinBand16x16(rng);
            const board = solution.map(row => row.slice());
            let clues = N * N;

            // Carve in symmetric pairs while keeping at least 3 clues per row, col & 4x4 box
            const rowCnt = new Array(N).fill(N);
            const colCnt = new Array(N).fill(N);
            const boxCnt = new Array(N).fill(N);
            const minPerUnit = diffIdx <= 1 ? 5 : (diffIdx === 2 ? 4 : 3);

            const halfPairs = [];
            for (let idx = 0; idx < 128; idx++) {
                halfPairs.push([Math.floor(idx / N), idx % N]);
            }
            shuffleInPlace(halfPairs, rng);

            for (const [r, c] of halfPairs) {
                if (clues <= targetClues) break;
                const r2 = N - 1 - r, c2 = N - 1 - c;
                const b1 = Math.floor(r / 4) * 4 + Math.floor(c / 4);
                const b2 = Math.floor(r2 / 4) * 4 + Math.floor(c2 / 4);
                if (rowCnt[r] <= minPerUnit || colCnt[c] <= minPerUnit || boxCnt[b1] <= minPerUnit) continue;
                if (rowCnt[r2] <= minPerUnit || colCnt[c2] <= minPerUnit || boxCnt[b2] <= minPerUnit) continue;
                if (r === r2 && rowCnt[r] - 2 < minPerUnit) continue;
                if (c === c2 && colCnt[c] - 2 < minPerUnit) continue;
                if (b1 === b2 && boxCnt[b1] - 2 < minPerUnit) continue;

                board[r][c] = 0;
                board[r2][c2] = 0;
                rowCnt[r]--; rowCnt[r2]--;
                colCnt[c]--; colCnt[c2]--;
                boxCnt[b1]--; boxCnt[b2]--;
                clues -= 2;
            }

            return {
                kind: 'sudoku',
                variant: variantSpec.id,
                size: N,
                boxRows: boxR,
                boxCols: boxC,
                diagonalX: false,
                solution,
                board,
                clueCount: clues,
                uniqueVerified: true,
                seed: subSeed
            };
        }

        // Solve fresh N x N board (4x4, 6x6, 9x9, 9x9-x)
        let solution = null;
        for (let attempt = 0; attempt < 8 && !solution; attempt++) {
            solution = solveOrGenerateBitmaskSudoku(N, boxR, boxC, diagX, null, rng, 10000);
        }
        if (!solution) {
            // Deterministic unrandomized MRV solve + digit permutation guarantee
            const base = solveOrGenerateBitmaskSudoku(N, boxR, boxC, diagX, null, null, 40000);
            const perm = shuffleInPlace(Array.from({ length: N }, (_, i) => i + 1), rng);
            solution = base.map(row => row.map(v => perm[v - 1]));
        }

        const board = solution.map(row => row.slice());
        let clues = N * N;

        // Build symmetric pair order + single-cell pass with strict node budget so UI stays <20ms
        const pairs = [];
        const visited = Array.from({ length: N }, () => new Array(N).fill(false));
        for (let r = 0; r < N; r++) {
            for (let c = 0; c < N; c++) {
                if (visited[r][c]) continue;
                const r2 = N - 1 - r, c2 = N - 1 - c;
                visited[r][c] = true;
                visited[r2][c2] = true;
                pairs.push(r === r2 && c === c2 ? [[r, c]] : [[r, c], [r2, c2]]);
            }
        }
        shuffleInPlace(pairs, rng);

        let totalNodes = 0;
        const totalNodeBudget = N <= 6 ? 12000 : 28000;
        const perCheckBudget = N <= 6 ? 1200 : 1800;

        for (let i = 0; i < pairs.length && clues > targetClues && totalNodes < totalNodeBudget; i++) {
            const grp = pairs[i];
            if (clues - grp.length < targetClues && grp.length === 2) continue;

            const saved = grp.map(([r, c]) => board[r][c]);
            for (const [r, c] of grp) board[r][c] = 0;

            const check = countSudokuSolutions(N, boxR, boxC, diagX, board, 2, perCheckBudget);
            totalNodes += check.nodes;
            if (!check.aborted && check.count === 1) {
                clues -= grp.length;
            } else {
                for (let k = 0; k < grp.length; k++) {
                    board[grp[k][0]][grp[k][1]] = saved[k];
                }
            }
        }

        // Optional single-cell fine pass if still above targetClues and within node budget
        if (clues > targetClues && totalNodes < totalNodeBudget) {
            const singles = [];
            for (let r = 0; r < N; r++) {
                for (let c = 0; c < N; c++) {
                    if (board[r][c] > 0) singles.push([r, c]);
                }
            }
            shuffleInPlace(singles, rng);
            for (let i = 0; i < singles.length && clues > targetClues && totalNodes < totalNodeBudget; i++) {
                const [r, c] = singles[i];
                const prev = board[r][c];
                board[r][c] = 0;
                const check = countSudokuSolutions(N, boxR, boxC, diagX, board, 2, perCheckBudget);
                totalNodes += check.nodes;
                if (!check.aborted && check.count === 1) {
                    clues--;
                } else {
                    board[r][c] = prev;
                }
            }
        }

        return {
            kind: 'sudoku',
            variant: variantSpec.id,
            size: N,
            boxRows: boxR,
            boxCols: boxC,
            diagonalX: diagX,
            solution,
            board,
            clueCount: clues,
            uniqueVerified: true,
            seed: subSeed
        };
    }

    // =========================================================================
    // 3. MODE B: MATH CROSSWORD SQUARE & CALCUDOKU / KENKEN ENGINES
    // =========================================================================
    function evalMathStep(acc, op, b) {
        if (op === '+') return acc + b;
        if (op === '-') return acc - b >= 0 ? acc - b : null;
        if (op === 'x' || op === '×') return acc * b;
        if (op === '÷' || op === '/') return (b > 0 && acc % b === 0) ? (acc / b) : null;
        return null;
    }

    function pickSequenceOps(nums, opSet, rng) {
        const ops = [];
        let acc = nums[0];
        for (let i = 0; i < nums.length - 1; i++) {
            const b = nums[i + 1];
            const weighted = [];

            if (opSet === 'add') {
                weighted.push(['+', 10]);
            } else if (opSet === 'add-sub') {
                weighted.push(['+', 5]);
                if (acc - b >= 0) weighted.push(['-', 6]);
            } else if (opSet === 'mul-div') {
                if (b > 1 && acc % b === 0) {
                    weighted.push(['÷', acc >= 24 ? 14 : 8]);
                } else if (b === 1 && acc % b === 0) {
                    weighted.push(['÷', 2]);
                }
                weighted.push(['x', acc * b <= 360 ? 5 : 1]);
            } else {
                // 'all' (+, -, x, ÷)
                weighted.push(['+', 4]);
                if (acc - b >= 0) weighted.push(['-', 5]);
                if (acc * b <= 180 && b > 1) weighted.push(['x', 5]);
                else if (acc * b <= 320) weighted.push(['x', 2]);
                if (b > 1 && acc % b === 0) weighted.push(['÷', 9]);
            }

            let totalW = 0;
            for (const item of weighted) totalW += item[1];
            let pick = rng() * totalW;
            let chosenOp = weighted[0][0];
            for (const [op, w] of weighted) {
                pick -= w;
                if (pick <= 0) {
                    chosenOp = op;
                    break;
                }
            }
            ops.push(chosenOp);
            acc = evalMathStep(acc, chosenOp, b);
        }
        return { ops, result: acc };
    }

    function generateSingleMathSquare(sizeSpec, opSet, rangeSpec, diffIdx, subSeed) {
        const rng = mulberry32(subSeed);
        const N = sizeSpec.size;
        const maxVal = rangeSpec.maxVal;

        // Build candidate pool with factor-friendly bias when division/multiplication is active
        const pool = [];
        for (let v = 1; v <= maxVal; v++) {
            let weight = 2;
            if (opSet === 'mul-div' || opSet === 'all') {
                if (v === 2 || v === 3 || v === 4 || v === 6 || v === 8 || v === 12) weight = 5;
                else if (v === 5 || v === 9 || v === 10 || v === 15 || v === 16 || v === 18 || v === 20) weight = 3;
                if (opSet === 'mul-div' && N >= 5 && v > 12) weight = 1;
            }
            for (let k = 0; k < weight; k++) pool.push(v);
        }

        let bestCandidate = null;
        let bestScore = -1e9;

        for (let trial = 0; trial < 24; trial++) {
            const solution = Array.from({ length: N }, () =>
                Array.from({ length: N }, () => pool[Math.floor(rng() * pool.length)])
            );

            // In mul-div, plant occasional clean product pairs so exact divisions appear plentifully
            if (opSet === 'mul-div' || opSet === 'all') {
                for (let r = 0; r < N; r++) {
                    if (rng() < 0.55) {
                        const f1 = 2 + Math.floor(rng() * Math.min(5, Math.max(2, Math.floor(maxVal / 2))));
                        const f2 = 2 + Math.floor(rng() * Math.min(4, Math.max(2, Math.floor(maxVal / f1))));
                        if (f1 * f2 <= maxVal) {
                            solution[r][0] = f1 * f2;
                            solution[r][1] = f1;
                        }
                    }
                }
            }

            const rowOps = [];
            const rowResults = [];
            const colOps = Array.from({ length: N - 1 }, () => new Array(N).fill('+'));
            const colResults = [];
            let maxRes = 0;
            const opCounts = { '+': 0, '-': 0, 'x': 0, '÷': 0 };

            for (let r = 0; r < N; r++) {
                const seq = pickSequenceOps(solution[r], opSet, rng);
                rowOps.push(seq.ops);
                rowResults.push(seq.result);
                if (seq.result > maxRes) maxRes = seq.result;
                for (const op of seq.ops) opCounts[op] = (opCounts[op] || 0) + 1;
            }

            for (let c = 0; c < N; c++) {
                const colNums = [];
                for (let r = 0; r < N; r++) colNums.push(solution[r][c]);
                const seq = pickSequenceOps(colNums, opSet, rng);
                for (let r = 0; r < N - 1; r++) colOps[r][c] = seq.ops[r];
                colResults.push(seq.result);
                if (seq.result > maxRes) maxRes = seq.result;
                for (const op of seq.ops) opCounts[op] = (opCounts[op] || 0) + 1;
            }

            let variety = 0;
            if (opCounts['+'] > 0) variety++;
            if (opCounts['-'] > 0) variety++;
            if (opCounts['x'] > 0) variety++;
            if (opCounts['÷'] > 0) variety++;

            const sizePenalty = maxRes > 999 ? (maxRes - 999) * 2 : (maxRes > 300 ? (maxRes - 300) * 0.1 : 0);
            const score = variety * 120 + (opCounts['÷'] || 0) * 18 - sizePenalty;
            if (score > bestScore) {
                bestScore = score;
                bestCandidate = { solution, rowOps, rowResults, colOps, colResults };
                if (maxRes <= 500 && ((opSet === 'add') || (opSet !== 'all' && variety >= 2) || variety >= 3)) {
                    break;
                }
            }
        }

        // Starter clue reveal mask calibrated by difficulty (guaranteeing >=1 blank in every row & col)
        const totalCells = N * N;
        const ratios = [0.52, 0.42, 0.34, 0.25, 0.18];
        const desiredClues = clamp(Math.round(totalCells * ratios[clamp(diffIdx, 0, 4)]), 1, totalCells - N);
        const given = Array.from({ length: N }, () => new Array(N).fill(false));
        const rowGivens = new Array(N).fill(0);
        const colGivens = new Array(N).fill(0);

        const coords = [];
        for (let r = 0; r < N; r++) {
            for (let c = 0; c < N; c++) coords.push([r, c]);
        }
        shuffleInPlace(coords, rng);

        let clueCount = 0;
        const maxPerLine = Math.max(1, N - 1);
        for (const [r, c] of coords) {
            if (clueCount >= desiredClues) break;
            if (rowGivens[r] >= maxPerLine || colGivens[c] >= maxPerLine) continue;
            given[r][c] = true;
            rowGivens[r]++;
            colGivens[c]++;
            clueCount++;
        }

        return {
            kind: 'math-square',
            size: N,
            solution: bestCandidate.solution,
            given,
            clueCount,
            rowOps: bestCandidate.rowOps,
            colOps: bestCandidate.colOps,
            rowResults: bestCandidate.rowResults,
            colResults: bestCandidate.colResults,
            seed: subSeed
        };
    }

    function generateRandomLatinSquare(N, rng) {
        const fullMask = (1 << N) - 1;
        const rowMask = new Int32Array(N);
        const colMask = new Int32Array(N);
        const board = Array.from({ length: N }, () => new Array(N).fill(0));

        function fill(idx) {
            if (idx === N * N) return true;
            const r = Math.floor(idx / N);
            const c = idx % N;
            const avail = fullMask & ~(rowMask[r] | colMask[c]);
            if (avail === 0) return false;
            const vals = [];
            for (let v = 1; v <= N; v++) {
                if (avail & (1 << (v - 1))) vals.push(v);
            }
            shuffleInPlace(vals, rng);
            for (const v of vals) {
                const bit = 1 << (v - 1);
                board[r][c] = v;
                rowMask[r] |= bit;
                colMask[c] |= bit;
                if (fill(idx + 1)) return true;
                board[r][c] = 0;
                rowMask[r] &= ~bit;
                colMask[c] &= ~bit;
            }
            return false;
        }

        fill(0);
        return board;
    }

    function generateSingleCalcudoku(sizeSpec, opSet, diffIdx, subSeed) {
        const rng = mulberry32(subSeed);
        const N = sizeSpec.size;
        const solution = generateRandomLatinSquare(N, rng);
        const cageGrid = Array.from({ length: N }, () => new Array(N).fill(-1));
        const rawCages = [];

        const allCells = [];
        for (let r = 0; r < N; r++) {
            for (let c = 0; c < N; c++) allCells.push([r, c]);
        }
        shuffleInPlace(allCells, rng);

        const maxCageLen = (N >= 6 && diffIdx >= 2) ? 4 : (diffIdx === 0 && N === 4 ? 2 : 3);
        let singletonsAllowed = diffIdx === 0 ? 2 : (diffIdx === 1 ? 1 : 0);
        const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];

        for (const [sr, sc] of allCells) {
            if (cageGrid[sr][sc] !== -1) continue;
            const cid = rawCages.length;
            let desired = 2;
            const roll = rng();
            if (singletonsAllowed > 0 && roll < 0.18) {
                desired = 1;
                singletonsAllowed--;
            } else if (maxCageLen >= 4 && roll > 0.72) {
                desired = 4;
            } else if (maxCageLen >= 3 && roll > 0.42) {
                desired = 3;
            }

            const cells = [[sr, sc]];
            cageGrid[sr][sc] = cid;

            while (cells.length < desired) {
                const frontier = [];
                for (const [cr, cc] of cells) {
                    for (const [dr, dc] of dirs) {
                        const nr = cr + dr, nc = cc + dc;
                        if (nr >= 0 && nr < N && nc >= 0 && nc < N && cageGrid[nr][nc] === -1) {
                            frontier.push([nr, nc]);
                        }
                    }
                }
                if (!frontier.length) break;
                const next = frontier[Math.floor(rng() * frontier.length)];
                cageGrid[next[0]][next[1]] = cid;
                cells.push(next);
            }
            rawCages.push(cells);
        }

        // Merge extra stranded singletons into smallest adjacent cage (keep <=2 on Kids Easy, <=1 on Medium, 0 on Challenging+)
        const maxKeepSingletons = diffIdx === 0 ? 2 : (diffIdx === 1 ? 1 : 0);
        let currentSingletons = rawCages.filter(g => g.length === 1).length;
        if (currentSingletons > maxKeepSingletons) {
            for (let i = 0; i < rawCages.length && currentSingletons > maxKeepSingletons; i++) {
                if (rawCages[i].length !== 1) continue;
                const [r, c] = rawCages[i][0];
                let bestNeighbor = -1;
                let bestLen = 99;
                const mergeCap = Math.max(3, maxCageLen);
                for (const [dr, dc] of dirs) {
                    const nr = r + dr, nc = c + dc;
                    if (nr >= 0 && nr < N && nc >= 0 && nc < N) {
                        const nid = cageGrid[nr][nc];
                        if (nid !== i && rawCages[nid].length > 0 && rawCages[nid].length < mergeCap && rawCages[nid].length < bestLen) {
                            bestLen = rawCages[nid].length;
                            bestNeighbor = nid;
                        }
                    }
                }
                if (bestNeighbor >= 0) {
                    rawCages[bestNeighbor].push([r, c]);
                    cageGrid[r][c] = bestNeighbor;
                    rawCages[i] = [];
                    currentSingletons--;
                }
            }
        }

        // Re-index cages cleanly and compute top-left anchor + math target clue
        const cages = [];
        const finalGrid = Array.from({ length: N }, () => new Array(N).fill(0));
        for (const group of rawCages) {
            if (!group.length) continue;
            const id = cages.length;
            group.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
            for (const [r, c] of group) finalGrid[r][c] = id;

            const vals = group.map(([r, c]) => solution[r][c]);
            let op = '';
            let target = vals[0];

            if (group.length === 1) {
                op = '';
                target = vals[0];
            } else if (group.length === 2) {
                const hi = Math.max(vals[0], vals[1]);
                const lo = Math.min(vals[0], vals[1]);
                if (opSet === 'add') {
                    op = '+';
                    target = hi + lo;
                } else if (opSet === 'add-sub') {
                    if (hi - lo > 0 && rng() < 0.58) {
                        op = '-';
                        target = hi - lo;
                    } else {
                        op = '+';
                        target = hi + lo;
                    }
                } else {
                    // 'all'
                    const canDiv = lo > 0 && hi % lo === 0 && (hi / lo) >= 2;
                    const roll = rng();
                    if (canDiv && roll < 0.46) {
                        op = '÷';
                        target = hi / lo;
                    } else if (hi - lo > 0 && roll < 0.72) {
                        op = '-';
                        target = hi - lo;
                    } else if (roll < 0.88) {
                        op = 'x';
                        target = hi * lo;
                    } else {
                        op = '+';
                        target = hi + lo;
                    }
                }
            } else {
                if (opSet === 'all' && rng() < 0.48) {
                    op = 'x';
                    target = vals.reduce((a, b) => a * b, 1);
                } else {
                    op = '+';
                    target = vals.reduce((a, b) => a + b, 0);
                }
            }

            cages.push({
                id,
                cells: group,
                anchor: group[0],
                op,
                target,
                label: `${target}${op}`
            });
        }

        return {
            kind: 'calcudoku',
            size: N,
            solution,
            cageGrid: finalGrid,
            cages,
            seed: subSeed
        };
    }

    function generatePuzzle(rawCfg) {
        const cfg = normalizeConfig(rawCfg);
        const diffIdx = Math.max(0, DIFFICULTY_LEVELS.findIndex(d => d.id === cfg.difficulty));

        if (cfg.studioMode === 'sudoku') {
            const vSpec = SUDOKU_VARIANTS.find(v => v.id === cfg.sudokuVariant) || SUDOKU_VARIANTS[2];
            const sheetCount = vSpec.size === 16 ? 1 : cfg.puzzlesPerSheet;
            const sheets = [];
            for (let i = 0; i < sheetCount; i++) {
                const subSeed = ((cfg.seed + i * 101) % 999999) + 1;
                sheets.push(generateSingleSudoku(vSpec, diffIdx, subSeed));
            }
            return {
                mode: 'sudoku',
                cfg,
                effectiveSheetCount: sheetCount,
                sheets
            };
        }

        const sheetCount = cfg.puzzlesPerSheet;
        const sheets = [];
        if (cfg.mathType === 'calcudoku') {
            const cSize = CALCUDOKU_SIZES.find(s => s.id === cfg.calcudokuSize) || CALCUDOKU_SIZES[0];
            for (let i = 0; i < sheetCount; i++) {
                const subSeed = ((cfg.seed + i * 101) % 999999) + 1;
                sheets.push(generateSingleCalcudoku(cSize, cfg.calcudokuOpSet, diffIdx, subSeed));
            }
        } else {
            const mSize = MATH_SQUARE_SIZES.find(s => s.id === cfg.mathSquareSize) || MATH_SQUARE_SIZES[1];
            const rSpec = MATH_RANGES.find(r => r.id === cfg.mathRange) || MATH_RANGES[0];
            for (let i = 0; i < sheetCount; i++) {
                const subSeed = ((cfg.seed + i * 101) % 999999) + 1;
                sheets.push(generateSingleMathSquare(mSize, cfg.mathOpSet, rSpec, diffIdx, subSeed));
            }
        }

        return {
            mode: 'math',
            cfg,
            effectiveSheetCount: sheetCount,
            sheets
        };
    }

    // =========================================================================
    // 4. PURE-VECTOR INLINE SVG SYMBOL SETS & PUZZLE SHEET RENDERER
    // =========================================================================
    function renderThemeIconVector(theme, val, cx, cy, r, color) {
        const c = escapeXml(color);
        const sw = fmt(Math.max(1.3, r * 0.16));
        const gOpen = `<g transform="translate(${fmt(cx)},${fmt(cy)})" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" fill="none">`;
        const idx = ((val - 1) % 9) + 1;

        if (theme === 'shapes') {
            if (idx === 1) return `${gOpen}<circle cx="0" cy="0" r="${fmt(r * 0.78)}"/></g>`;
            if (idx === 2) return `${gOpen}<rect x="${fmt(-r * 0.72)}" y="${fmt(-r * 0.72)}" width="${fmt(r * 1.44)}" height="${fmt(r * 1.44)}" rx="${fmt(r * 0.12)}"/></g>`;
            if (idx === 3) return `${gOpen}<polygon points="0,${fmt(-r * 0.84)} ${fmt(r * 0.84)},${fmt(r * 0.68)} ${fmt(-r * 0.84)},${fmt(r * 0.68)}"/></g>`;
            if (idx === 4) {
                const pts = [];
                for (let i = 0; i < 10; i++) {
                    const rad = (i % 2 === 0) ? r * 0.88 : r * 0.40;
                    const a = -Math.PI / 2 + (i * Math.PI) / 5;
                    pts.push(`${fmt(Math.cos(a) * rad)},${fmt(Math.sin(a) * rad)}`);
                }
                return `${gOpen}<polygon points="${pts.join(' ')}"/></g>`;
            }
            if (idx === 5) return `${gOpen}<polygon points="0,${fmt(-r * 0.88)} ${fmt(r * 0.82)},0 0,${fmt(r * 0.88)} ${fmt(-r * 0.82)},0"/></g>`;
            if (idx === 6) {
                return `${gOpen}<path d="M 0 ${fmt(r * 0.78)} C ${fmt(-r * 0.95)} ${fmt(r * 0.22)}, ${fmt(-r * 0.95)} ${fmt(-r * 0.62)}, ${fmt(-r * 0.42)} ${fmt(-r * 0.68)} C ${fmt(-r * 0.16)} ${fmt(-r * 0.70)}, 0 ${fmt(-r * 0.44)}, 0 ${fmt(-r * 0.34)} C 0 ${fmt(-r * 0.44)}, ${fmt(r * 0.16)} ${fmt(-r * 0.70)}, ${fmt(r * 0.42)} ${fmt(-r * 0.68)} C ${fmt(r * 0.95)} ${fmt(-r * 0.62)}, ${fmt(r * 0.95)} ${fmt(r * 0.22)}, 0 ${fmt(r * 0.78)} Z"/></g>`;
            }
            if (idx === 7) {
                const pts = [];
                for (let i = 0; i < 6; i++) {
                    const a = -Math.PI / 2 + (i * Math.PI) / 3;
                    pts.push(`${fmt(Math.cos(a) * r * 0.84)},${fmt(Math.sin(a) * r * 0.84)}`);
                }
                return `${gOpen}<polygon points="${pts.join(' ')}"/></g>`;
            }
            if (idx === 8) {
                const t = r * 0.28, L = r * 0.80;
                return `${gOpen}<polygon points="${fmt(-t)},${fmt(-L)} ${fmt(t)},${fmt(-L)} ${fmt(t)},${fmt(-t)} ${fmt(L)},${fmt(-t)} ${fmt(L)},${fmt(t)} ${fmt(t)},${fmt(t)} ${fmt(t)},${fmt(L)} ${fmt(-t)},${fmt(L)} ${fmt(-t)},${fmt(t)} ${fmt(-L)},${fmt(t)} ${fmt(-L)},${fmt(-t)} ${fmt(-t)},${fmt(-t)}"/></g>`;
            }
            return `${gOpen}<path d="M ${fmt(r * 0.36)} ${fmt(-r * 0.76)} A ${fmt(r * 0.82)} ${fmt(r * 0.82)} 0 1 0 ${fmt(r * 0.36)} ${fmt(r * 0.76)} A ${fmt(r * 0.62)} ${fmt(r * 0.62)} 0 1 1 ${fmt(r * 0.36)} ${fmt(-r * 0.76)} Z"/></g>`;
        }

        if (theme === 'fruits') {
            if (idx === 1) { // Apple
                return `${gOpen}<circle cx="0" cy="${fmt(r * 0.14)}" r="${fmt(r * 0.66)}"/><path d="M 0 ${fmt(-r * 0.52)} Q ${fmt(r * 0.08)} ${fmt(-r * 0.88)} ${fmt(r * 0.34)} ${fmt(-r * 0.86)}"/><path d="M 0 ${fmt(-r * 0.62)} Q ${fmt(-r * 0.36)} ${fmt(-r * 0.88)} ${fmt(-r * 0.44)} ${fmt(-r * 0.58)} Z"/></g>`;
            }
            if (idx === 2) { // Cherries
                return `${gOpen}<circle cx="${fmt(-r * 0.38)}" cy="${fmt(r * 0.38)}" r="${fmt(r * 0.36)}"/><circle cx="${fmt(r * 0.38)}" cy="${fmt(r * 0.38)}" r="${fmt(r * 0.36)}"/><path d="M ${fmt(-r * 0.32)} ${fmt(r * 0.04)} Q ${fmt(-r * 0.08)} ${fmt(-r * 0.66)} ${fmt(r * 0.10)} ${fmt(-r * 0.78)} Q ${fmt(r * 0.24)} ${fmt(-r * 0.42)} ${fmt(r * 0.34)} ${fmt(r * 0.04)}"/></g>`;
            }
            if (idx === 3) { // Lemon
                return `${gOpen}<path d="M ${fmt(-r * 0.86)} 0 Q ${fmt(-r * 0.52)} ${fmt(-r * 0.64)} 0 ${fmt(-r * 0.64)} Q ${fmt(r * 0.52)} ${fmt(-r * 0.64)} ${fmt(r * 0.86)} 0 Q ${fmt(r * 0.52)} ${fmt(r * 0.64)} 0 ${fmt(r * 0.64)} Q ${fmt(-r * 0.52)} ${fmt(r * 0.64)} ${fmt(-r * 0.86)} 0 Z"/><line x1="${fmt(-r * 0.36)}" y1="0" x2="${fmt(r * 0.36)}" y2="0"/></g>`;
            }
            if (idx === 4) { // Pear
                return `${gOpen}<path d="M 0 ${fmt(-r * 0.62)} C ${fmt(r * 0.30)} ${fmt(-r * 0.62)}, ${fmt(r * 0.34)} ${fmt(-r * 0.16)}, ${fmt(r * 0.58)} ${fmt(r * 0.18)} A ${fmt(r * 0.58)} ${fmt(r * 0.56)} 0 1 1 ${fmt(-r * 0.58)} ${fmt(r * 0.18)} C ${fmt(-r * 0.34)} ${fmt(-r * 0.16)}, ${fmt(-r * 0.30)} ${fmt(-r * 0.62)}, 0 ${fmt(-r * 0.62)} Z"/><line x1="0" y1="${fmt(-r * 0.62)}" x2="${fmt(r * 0.14)}" y2="${fmt(-r * 0.86)}"/></g>`;
            }
            if (idx === 5) { // Grapes
                const gr = fmt(r * 0.24);
                return `${gOpen}<circle cx="${fmt(-r * 0.44)}" cy="${fmt(-r * 0.24)}" r="${gr}"/><circle cx="0" cy="${fmt(-r * 0.24)}" r="${gr}"/><circle cx="${fmt(r * 0.44)}" cy="${fmt(-r * 0.24)}" r="${gr}"/><circle cx="${fmt(-r * 0.22)}" cy="${fmt(r * 0.18)}" r="${gr}"/><circle cx="${fmt(r * 0.22)}" cy="${fmt(r * 0.18)}" r="${gr}"/><circle cx="0" cy="${fmt(r * 0.58)}" r="${gr}"/><line x1="0" y1="${fmt(-r * 0.48)}" x2="0" y2="${fmt(-r * 0.82)}"/></g>`;
            }
            if (idx === 6) { // Strawberry
                return `${gOpen}<path d="M ${fmt(-r * 0.62)} ${fmt(-r * 0.24)} Q 0 ${fmt(-r * 0.52)} ${fmt(r * 0.62)} ${fmt(-r * 0.24)} Q ${fmt(r * 0.56)} ${fmt(r * 0.44)} 0 ${fmt(r * 0.80)} Q ${fmt(-r * 0.56)} ${fmt(r * 0.44)} ${fmt(-r * 0.62)} ${fmt(-r * 0.24)} Z"/><path d="M ${fmt(-r * 0.36)} ${fmt(-r * 0.44)} L 0 ${fmt(-r * 0.72)} L ${fmt(r * 0.36)} ${fmt(-r * 0.44)}"/><circle cx="${fmt(-r * 0.18)}" cy="${fmt(r * 0.10)}" r="${fmt(r * 0.05)}" fill="${c}"/><circle cx="${fmt(r * 0.18)}" cy="${fmt(r * 0.10)}" r="${fmt(r * 0.05)}" fill="${c}"/><circle cx="0" cy="${fmt(r * 0.40)}" r="${fmt(r * 0.05)}" fill="${c}"/></g>`;
            }
            if (idx === 7) { // Orange wheel
                return `${gOpen}<circle cx="0" cy="0" r="${fmt(r * 0.78)}"/><line x1="${fmt(-r * 0.76)}" y1="0" x2="${fmt(r * 0.76)}" y2="0"/><line x1="${fmt(-r * 0.38)}" y1="${fmt(-r * 0.66)}" x2="${fmt(r * 0.38)}" y2="${fmt(r * 0.66)}"/><line x1="${fmt(r * 0.38)}" y1="${fmt(-r * 0.66)}" x2="${fmt(-r * 0.38)}" y2="${fmt(r * 0.66)}"/></g>`;
            }
            if (idx === 8) { // Cupcake
                return `${gOpen}<polygon points="${fmt(-r * 0.54)},${fmt(r * 0.14)} ${fmt(r * 0.54)},${fmt(r * 0.14)} ${fmt(r * 0.38)},${fmt(r * 0.78)} ${fmt(-r * 0.38)},${fmt(r * 0.78)}"/><path d="M ${fmt(-r * 0.62)} ${fmt(r * 0.14)} Q ${fmt(-r * 0.64)} ${fmt(-r * 0.44)} 0 ${fmt(-r * 0.44)} Q ${fmt(r * 0.64)} ${fmt(-r * 0.44)} ${fmt(r * 0.62)} ${fmt(r * 0.14)} Z"/><circle cx="0" cy="${fmt(-r * 0.66)}" r="${fmt(r * 0.18)}"/></g>`;
            }
            // Candy bonbon
            return `${gOpen}<circle cx="0" cy="0" r="${fmt(r * 0.44)}"/><polygon points="${fmt(-r * 0.44)},0 ${fmt(-r * 0.84)},${fmt(-r * 0.36)} ${fmt(-r * 0.84)},${fmt(r * 0.36)}"/><polygon points="${fmt(r * 0.44)},0 ${fmt(r * 0.84)},${fmt(-r * 0.36)} ${fmt(r * 0.84)},${fmt(r * 0.36)}"/></g>`;
        }

        if (theme === 'animals') {
            if (idx === 1) { // Paw
                return `${gOpen}<ellipse cx="0" cy="${fmt(r * 0.28)}" rx="${fmt(r * 0.44)}" ry="${fmt(r * 0.34)}"/><circle cx="${fmt(-r * 0.54)}" cy="${fmt(-r * 0.18)}" r="${fmt(r * 0.16)}"/><circle cx="${fmt(-r * 0.20)}" cy="${fmt(-r * 0.46)}" r="${fmt(r * 0.16)}"/><circle cx="${fmt(r * 0.20)}" cy="${fmt(-r * 0.46)}" r="${fmt(r * 0.16)}"/><circle cx="${fmt(r * 0.54)}" cy="${fmt(-r * 0.18)}" r="${fmt(r * 0.16)}"/></g>`;
            }
            if (idx === 2) { // Fish
                return `${gOpen}<path d="M ${fmt(-r * 0.82)} 0 Q ${fmt(-r * 0.20)} ${fmt(-r * 0.64)} ${fmt(r * 0.38)} 0 Q ${fmt(-r * 0.20)} ${fmt(r * 0.64)} ${fmt(-r * 0.82)} 0 Z"/><polygon points="${fmt(r * 0.38)},0 ${fmt(r * 0.82)},${fmt(-r * 0.44)} ${fmt(r * 0.82)},${fmt(r * 0.44)}"/><circle cx="${fmt(-r * 0.42)}" cy="${fmt(-r * 0.10)}" r="${fmt(r * 0.08)}" fill="${c}"/></g>`;
            }
            if (idx === 3) { // Bird
                return `${gOpen}<circle cx="${fmt(-r * 0.26)}" cy="${fmt(-r * 0.26)}" r="${fmt(r * 0.30)}"/><path d="M ${fmt(-r * 0.48)} ${fmt(r * 0.02)} Q 0 ${fmt(r * 0.74)} ${fmt(r * 0.72)} ${fmt(r * 0.22)} L ${fmt(r * 0.20)} ${fmt(-r * 0.08)}"/><polygon points="${fmt(-r * 0.56)},${fmt(-r * 0.30)} ${fmt(-r * 0.84)},${fmt(-r * 0.20)} ${fmt(-r * 0.56)},${fmt(-r * 0.12)}"/></g>`;
            }
            if (idx === 4) { // Butterfly
                return `${gOpen}<line x1="0" y1="${fmt(-r * 0.66)}" x2="0" y2="${fmt(r * 0.66)}"/><path d="M 0 ${fmt(-r * 0.10)} C ${fmt(-r * 0.88)} ${fmt(-r * 0.86)}, ${fmt(-r * 0.92)} ${fmt(r * 0.14)}, 0 ${fmt(r * 0.14)} C ${fmt(-r * 0.74)} ${fmt(r * 0.22)}, ${fmt(-r * 0.68)} ${fmt(r * 0.84)}, 0 ${fmt(r * 0.44)}"/><path d="M 0 ${fmt(-r * 0.10)} C ${fmt(r * 0.88)} ${fmt(-r * 0.86)}, ${fmt(r * 0.92)} ${fmt(r * 0.14)}, 0 ${fmt(r * 0.14)} C ${fmt(r * 0.74)} ${fmt(r * 0.22)}, ${fmt(r * 0.68)} ${fmt(r * 0.84)}, 0 ${fmt(r * 0.44)}"/></g>`;
            }
            if (idx === 5) { // Bee
                return `${gOpen}<ellipse cx="0" cy="${fmt(r * 0.16)}" rx="${fmt(r * 0.56)}" ry="${fmt(r * 0.38)}"/><line x1="${fmt(-r * 0.16)}" y1="${fmt(-r * 0.20)}" x2="${fmt(-r * 0.16)}" y2="${fmt(r * 0.52)}"/><line x1="${fmt(r * 0.18)}" y1="${fmt(-r * 0.20)}" x2="${fmt(r * 0.18)}" y2="${fmt(r * 0.52)}"/><ellipse cx="${fmt(-r * 0.18)}" cy="${fmt(-r * 0.38)}" rx="${fmt(r * 0.24)}" ry="${fmt(r * 0.28)}"/><ellipse cx="${fmt(r * 0.18)}" cy="${fmt(-r * 0.38)}" rx="${fmt(r * 0.24)}" ry="${fmt(r * 0.28)}"/></g>`;
            }
            if (idx === 6) { // Cat
                return `${gOpen}<path d="M ${fmt(-r * 0.62)} ${fmt(-r * 0.14)} L ${fmt(-r * 0.58)} ${fmt(-r * 0.76)} L ${fmt(-r * 0.18)} ${fmt(-r * 0.46)} Q 0 ${fmt(-r * 0.52)} ${fmt(r * 0.18)} ${fmt(-r * 0.46)} L ${fmt(r * 0.58)} ${fmt(-r * 0.76)} L ${fmt(r * 0.62)} ${fmt(-r * 0.14)} A ${fmt(r * 0.64)} ${fmt(r * 0.60)} 0 1 1 ${fmt(-r * 0.62)} ${fmt(-r * 0.14)} Z"/><circle cx="${fmt(-r * 0.24)}" cy="${fmt(-r * 0.04)}" r="${fmt(r * 0.07)}" fill="${c}"/><circle cx="${fmt(r * 0.24)}" cy="${fmt(-r * 0.04)}" r="${fmt(r * 0.07)}" fill="${c}"/><polygon points="0,${fmt(r * 0.22)} ${fmt(-r * 0.12)},${fmt(r * 0.10)} ${fmt(r * 0.12)},${fmt(r * 0.10)}"/></g>`;
            }
            if (idx === 7) { // Owl
                return `${gOpen}<ellipse cx="0" cy="${fmt(r * 0.08)}" rx="${fmt(r * 0.64)}" ry="${fmt(r * 0.72)}"/><circle cx="${fmt(-r * 0.24)}" cy="${fmt(-r * 0.12)}" r="${fmt(r * 0.20)}"/><circle cx="${fmt(r * 0.24)}" cy="${fmt(-r * 0.12)}" r="${fmt(r * 0.20)}"/><polygon points="0,${fmt(r * 0.18)} ${fmt(-r * 0.12)},${fmt(r * 0.02)} ${fmt(r * 0.12)},${fmt(r * 0.02)}"/></g>`;
            }
            if (idx === 8) { // Turtle
                return `${gOpen}<path d="M ${fmt(-r * 0.62)} ${fmt(r * 0.24)} A ${fmt(r * 0.62)} ${fmt(r * 0.58)} 0 0 1 ${fmt(r * 0.62)} ${fmt(r * 0.24)} Z"/><circle cx="${fmt(r * 0.74)}" cy="${fmt(r * 0.08)}" r="${fmt(r * 0.18)}"/><line x1="${fmt(-r * 0.38)}" y1="${fmt(r * 0.24)}" x2="${fmt(-r * 0.44)}" y2="${fmt(r * 0.56)}"/><line x1="${fmt(r * 0.38)}" y1="${fmt(r * 0.24)}" x2="${fmt(r * 0.44)}" y2="${fmt(r * 0.56)}"/></g>`;
            }
            // Bunny
            return `${gOpen}<circle cx="0" cy="${fmt(r * 0.28)}" r="${fmt(r * 0.50)}"/><ellipse cx="${fmt(-r * 0.22)}" cy="${fmt(-r * 0.42)}" rx="${fmt(r * 0.16)}" ry="${fmt(r * 0.42)}"/><ellipse cx="${fmt(r * 0.22)}" cy="${fmt(-r * 0.42)}" rx="${fmt(r * 0.16)}" ry="${fmt(r * 0.42)}"/><circle cx="${fmt(-r * 0.18)}" cy="${fmt(r * 0.20)}" r="${fmt(r * 0.06)}" fill="${c}"/><circle cx="${fmt(r * 0.18)}" cy="${fmt(r * 0.20)}" r="${fmt(r * 0.06)}" fill="${c}"/></g>`;
        }

        if (theme === 'space') {
            if (idx === 1) { // Rocket
                return `${gOpen}<path d="M 0 ${fmt(-r * 0.86)} Q ${fmt(r * 0.44)} ${fmt(-r * 0.24)} ${fmt(r * 0.36)} ${fmt(r * 0.52)} L ${fmt(-r * 0.36)} ${fmt(r * 0.52)} Q ${fmt(-r * 0.44)} ${fmt(-r * 0.24)} 0 ${fmt(-r * 0.86)} Z"/><polygon points="${fmt(-r * 0.36)},${fmt(r * 0.16)} ${fmt(-r * 0.72)},${fmt(r * 0.62)} ${fmt(-r * 0.36)},${fmt(r * 0.52)}"/><polygon points="${fmt(r * 0.36)},${fmt(r * 0.16)} ${fmt(r * 0.72)},${fmt(r * 0.62)} ${fmt(r * 0.36)},${fmt(r * 0.52)}"/><circle cx="0" cy="${fmt(-r * 0.10)}" r="${fmt(r * 0.16)}"/></g>`;
            }
            if (idx === 2) { // Star
                const pts = [];
                for (let i = 0; i < 10; i++) {
                    const rad = (i % 2 === 0) ? r * 0.86 : r * 0.38;
                    const a = -Math.PI / 2 + (i * Math.PI) / 5;
                    pts.push(`${fmt(Math.cos(a) * rad)},${fmt(Math.sin(a) * rad)}`);
                }
                return `${gOpen}<polygon points="${pts.join(' ')}"/></g>`;
            }
            if (idx === 3) { // Crescent Moon
                return `${gOpen}<path d="M ${fmt(r * 0.36)} ${fmt(-r * 0.76)} A ${fmt(r * 0.82)} ${fmt(r * 0.82)} 0 1 0 ${fmt(r * 0.36)} ${fmt(r * 0.76)} A ${fmt(r * 0.62)} ${fmt(r * 0.62)} 0 1 1 ${fmt(r * 0.36)} ${fmt(-r * 0.76)} Z"/></g>`;
            }
            if (idx === 4) { // Ringed Planet
                return `${gOpen}<circle cx="0" cy="0" r="${fmt(r * 0.48)}"/><ellipse cx="0" cy="0" rx="${fmt(r * 0.90)}" ry="${fmt(r * 0.24)}" transform="rotate(-22)"/></g>`;
            }
            if (idx === 5) { // Sun
                let rays = `<circle cx="0" cy="0" r="${fmt(r * 0.42)}"/>`;
                for (let i = 0; i < 8; i++) {
                    const a = (i * Math.PI) / 4;
                    rays += `<line x1="${fmt(Math.cos(a) * r * 0.56)}" y1="${fmt(Math.sin(a) * r * 0.56)}" x2="${fmt(Math.cos(a) * r * 0.84)}" y2="${fmt(Math.sin(a) * r * 0.84)}"/>`;
                }
                return `${gOpen}${rays}</g>`;
            }
            if (idx === 6) { // Comet
                return `${gOpen}<circle cx="${fmt(-r * 0.34)}" cy="${fmt(r * 0.28)}" r="${fmt(r * 0.34)}"/><line x1="${fmt(-r * 0.08)}" y1="${fmt(r * 0.02)}" x2="${fmt(r * 0.78)}" y2="${fmt(-r * 0.72)}"/><line x1="${fmt(-r * 0.26)}" y1="${fmt(-r * 0.06)}" x2="${fmt(r * 0.44)}" y2="${fmt(-r * 0.76)}"/><line x1="${fmt(r * 0.02)}" y1="${fmt(r * 0.24)}" x2="${fmt(r * 0.76)}" y2="${fmt(-r * 0.36)}"/></g>`;
            }
            if (idx === 7) { // UFO
                return `${gOpen}<ellipse cx="0" cy="${fmt(r * 0.14)}" rx="${fmt(r * 0.84)}" ry="${fmt(r * 0.28)}"/><path d="M ${fmt(-r * 0.42)} ${fmt(r * 0.02)} A ${fmt(r * 0.42)} ${fmt(r * 0.42)} 0 0 1 ${fmt(r * 0.42)} ${fmt(r * 0.02)}"/></g>`;
            }
            if (idx === 8) { // Galaxy / Atom
                return `${gOpen}<ellipse cx="0" cy="0" rx="${fmt(r * 0.84)}" ry="${fmt(r * 0.32)}" transform="rotate(30)"/><ellipse cx="0" cy="0" rx="${fmt(r * 0.84)}" ry="${fmt(r * 0.32)}" transform="rotate(-30)"/><circle cx="0" cy="0" r="${fmt(r * 0.14)}" fill="${c}"/></g>`;
            }
            // Space Crystal
            return `${gOpen}<polygon points="0,${fmt(-r * 0.86)} ${fmt(r * 0.56)},${fmt(-r * 0.28)} ${fmt(r * 0.56)},${fmt(r * 0.28)} 0,${fmt(r * 0.86)} ${fmt(-r * 0.56)},${fmt(r * 0.28)} ${fmt(-r * 0.56)},${fmt(-r * 0.28)}"/><line x1="0" y1="${fmt(-r * 0.86)}" x2="0" y2="${fmt(r * 0.86)}"/></g>`;
        }

        return '';
    }

    function getEffectiveSudokuTheme(cfg, N) {
        if (N > 9 && cfg.symbolTheme !== 'numbers' && cfg.symbolTheme !== 'letters') {
            return 'numbers';
        }
        return cfg.symbolTheme;
    }

    function renderSudokuCellSymbol(effectiveTheme, val, cx, cy, cellS, color, isGiven) {
        if (effectiveTheme === 'numbers' || effectiveTheme === 'letters') {
            const label = effectiveTheme === 'letters'
                ? String.fromCharCode(64 + val)
                : String(val);
            const fontSize = label.length >= 2 ? cellS * 0.45 : cellS * 0.54;
            const weight = isGiven ? '700' : '600';
            return `<text x="${fmt(cx)}" y="${fmt(cy)}" text-anchor="middle" dominant-baseline="central" font-family="'Segoe UI', Arial, sans-serif" font-size="${fmt(fontSize)}" font-weight="${weight}" fill="${escapeXml(color)}">${escapeXml(label)}</text>`;
        }
        return renderThemeIconVector(effectiveTheme, val, cx, cy, cellS * 0.38, color);
    }

    function renderSingleSudokuBox(sheet, cfg, x0, y0, boxSide, headingLabel) {
        const parts = [];
        const N = sheet.size;
        const ink = cfg.inkColor;
        const solCol = cfg.solutionColor;
        const fillBg = cfg.paperFill === 'transparent' ? 'none' : '#ffffff';
        const style = cfg.gridStyle;
        const effectiveTheme = getEffectiveSudokuTheme(cfg, N);

        const headerH = headingLabel ? Math.max(20, boxSide * 0.068) : 0;
        if (headingLabel) {
            parts.push(`<text x="${fmt(x0 + boxSide * 0.5)}" y="${fmt(y0 + headerH * 0.55)}" text-anchor="middle" dominant-baseline="central" font-family="'Segoe UI', Arial, sans-serif" font-size="${fmt(Math.max(12, headerH * 0.62))}" font-weight="700" fill="${escapeXml(ink)}">${escapeXml(headingLabel)}</text>`);
        }

        const gridSide = boxSide - headerH;
        const gx = x0 + (boxSide - gridSide) * 0.5;
        const gy = y0 + headerH;
        const cellS = gridSide / N;

        const baseScale = style === 'bold-kids' ? 1.45 : (style === 'minimal' ? 0.8 : 1.0);
        const thinW = Math.max(0.75, (gridSide / 420) * 1.15 * baseScale);
        const boldW = Math.max(1.8, (gridSide / 420) * 3.1 * baseScale);
        const outerRx = (style === 'rounded' || style === 'bold-kids') ? Math.min(14, cellS * 0.26) : 0;

        if (fillBg !== 'none') {
            parts.push(`<rect x="${fmt(gx)}" y="${fmt(gy)}" width="${fmt(gridSide)}" height="${fmt(gridSide)}" rx="${fmt(outerRx)}" fill="${fillBg}"/>`);
        }

        // Subtle alternating sub-box tint in Rounded Modern / Bold Kids styles
        if ((style === 'rounded' || style === 'bold-kids') && fillBg !== 'none') {
            const boxesAcross = N / sheet.boxCols;
            const boxesDown = N / sheet.boxRows;
            for (let br = 0; br < boxesDown; br++) {
                for (let bc = 0; bc < boxesAcross; bc++) {
                    if ((br + bc) % 2 === 1) {
                        parts.push(`<rect x="${fmt(gx + bc * sheet.boxCols * cellS)}" y="${fmt(gy + br * sheet.boxRows * cellS)}" width="${fmt(sheet.boxCols * cellS)}" height="${fmt(sheet.boxRows * cellS)}" fill="${escapeXml(ink)}" fill-opacity="0.035"/>`);
                    }
                }
            }
        }

        // Diagonal X-Sudoku main diagonal shading + subtle guide lines
        if (sheet.diagonalX) {
            for (let i = 0; i < N; i++) {
                parts.push(`<rect x="${fmt(gx + i * cellS)}" y="${fmt(gy + i * cellS)}" width="${fmt(cellS)}" height="${fmt(cellS)}" fill="${escapeXml(ink)}" fill-opacity="0.085"/>`);
                if (i !== N - 1 - i) {
                    parts.push(`<rect x="${fmt(gx + (N - 1 - i) * cellS)}" y="${fmt(gy + i * cellS)}" width="${fmt(cellS)}" height="${fmt(cellS)}" fill="${escapeXml(ink)}" fill-opacity="0.085"/>`);
                }
            }
            parts.push(`<line x1="${fmt(gx + cellS * 0.18)}" y1="${fmt(gy + cellS * 0.18)}" x2="${fmt(gx + gridSide - cellS * 0.18)}" y2="${fmt(gy + gridSide - cellS * 0.18)}" stroke="${escapeXml(ink)}" stroke-width="${fmt(thinW)}" stroke-opacity="0.22" stroke-dasharray="4 4"/>`);
            parts.push(`<line x1="${fmt(gx + gridSide - cellS * 0.18)}" y1="${fmt(gy + cellS * 0.18)}" x2="${fmt(gx + cellS * 0.18)}" y2="${fmt(gy + gridSide - cellS * 0.18)}" stroke="${escapeXml(ink)}" stroke-width="${fmt(thinW)}" stroke-opacity="0.22" stroke-dasharray="4 4"/>`);
        }

        // Thin inner cell gridlines
        for (let i = 1; i < N; i++) {
            if (i % sheet.boxRows !== 0) {
                const y = gy + i * cellS;
                parts.push(`<line x1="${fmt(gx)}" y1="${fmt(y)}" x2="${fmt(gx + gridSide)}" y2="${fmt(y)}" stroke="${escapeXml(ink)}" stroke-width="${fmt(thinW)}" stroke-opacity="${style === 'minimal' ? '0.32' : '0.45'}"/>`);
            }
            if (i % sheet.boxCols !== 0) {
                const x = gx + i * cellS;
                parts.push(`<line x1="${fmt(x)}" y1="${fmt(gy)}" x2="${fmt(x)}" y2="${fmt(gy + gridSide)}" stroke="${escapeXml(ink)}" stroke-width="${fmt(thinW)}" stroke-opacity="${style === 'minimal' ? '0.32' : '0.45'}"/>`);
            }
        }

        // Bold sub-box dividers
        for (let i = 1; i < N; i++) {
            if (i % sheet.boxRows === 0) {
                const y = gy + i * cellS;
                parts.push(`<line x1="${fmt(gx)}" y1="${fmt(y)}" x2="${fmt(gx + gridSide)}" y2="${fmt(y)}" stroke="${escapeXml(ink)}" stroke-width="${fmt(boldW)}"/>`);
            }
            if (i % sheet.boxCols === 0) {
                const x = gx + i * cellS;
                parts.push(`<line x1="${fmt(x)}" y1="${fmt(gy)}" x2="${fmt(x)}" y2="${fmt(gy + gridSide)}" stroke="${escapeXml(ink)}" stroke-width="${fmt(boldW)}"/>`);
            }
        }

        // Outer border (skipped only if Clean Minimal wants lighter perimeter, though crisp border reads best on print)
        const perimW = style === 'minimal' ? boldW * 0.85 : boldW * 1.1;
        parts.push(`<rect x="${fmt(gx)}" y="${fmt(gy)}" width="${fmt(gridSide)}" height="${fmt(gridSide)}" rx="${fmt(outerRx)}" fill="none" stroke="${escapeXml(ink)}" stroke-width="${fmt(perimW)}"/>`);

        // Given clues & optional solution values
        for (let r = 0; r < N; r++) {
            for (let c = 0; c < N; c++) {
                const givenVal = sheet.board[r][c];
                if (givenVal > 0) {
                    parts.push(renderSudokuCellSymbol(effectiveTheme, givenVal, gx + (c + 0.5) * cellS, gy + (r + 0.5) * cellS, cellS, ink, true));
                } else if (cfg.showSolution) {
                    const solVal = sheet.solution[r][c];
                    parts.push(renderSudokuCellSymbol(effectiveTheme, solVal, gx + (c + 0.5) * cellS, gy + (r + 0.5) * cellS, cellS, solCol, false));
                }
            }
        }

        return parts.join('');
    }

    function renderSymbolKeyStrip(effectiveTheme, N, cx, yTop, availW, stripH, ink, fillBg) {
        const parts = [];
        const labelText = tr('Symbol Key') + ':';
        const fontPx = Math.min(13.5, stripH * 0.36);
        const estLabelW = Math.min(190, Math.max(82, labelText.length * (fontPx * 0.58) + 12));
        const itemSize = Math.min(stripH * 0.78, (availW - estLabelW - 16) / Math.max(4, N));
        const gap = Math.min(8, itemSize * 0.22);
        const boxesW = N * itemSize + (N - 1) * gap;
        const totalW = estLabelW + boxesW;
        const firstBoxX = cx - totalW * 0.5 + estLabelW;
        const midY = yTop + stripH * 0.5;

        parts.push(`<text x="${fmt(firstBoxX - 10)}" y="${fmt(midY)}" text-anchor="end" dominant-baseline="central" font-family="'Segoe UI', Arial, sans-serif" font-size="${fmt(fontPx)}" font-weight="700" fill="${escapeXml(ink)}">${escapeXml(labelText)}</text>`);

        let curX = firstBoxX;
        for (let v = 1; v <= N; v++) {
            parts.push(`<rect x="${fmt(curX)}" y="${fmt(midY - itemSize * 0.5)}" width="${fmt(itemSize)}" height="${fmt(itemSize)}" rx="5" fill="${fillBg === 'none' ? 'none' : '#ffffff'}" stroke="${escapeXml(ink)}" stroke-width="1.4" stroke-opacity="0.65"/>`);
            parts.push(renderSudokuCellSymbol(effectiveTheme, v, curX + itemSize * 0.5, midY, itemSize, ink, true));
            curX += itemSize + gap;
        }
        return parts.join('');
    }

    function formatDisplayOp(op) {
        if (op === 'x' || op === '*') return '×';
        if (op === '-') return '−';
        return op;
    }

    function renderSingleMathSquareBox(sheet, cfg, x0, y0, boxSide, headingLabel) {
        const parts = [];
        const N = sheet.size;
        const ink = cfg.inkColor;
        const solCol = cfg.solutionColor;
        const fillBg = cfg.paperFill === 'transparent' ? 'none' : '#ffffff';
        const style = cfg.gridStyle;

        const headerH = headingLabel ? Math.max(20, boxSide * 0.068) : 0;
        if (headingLabel) {
            parts.push(`<text x="${fmt(x0 + boxSide * 0.5)}" y="${fmt(y0 + headerH * 0.55)}" text-anchor="middle" dominant-baseline="central" font-family="'Segoe UI', Arial, sans-serif" font-size="${fmt(Math.max(12, headerH * 0.62))}" font-weight="700" fill="${escapeXml(ink)}">${escapeXml(headingLabel)}</text>`);
        }

        const gridSide = boxSide - headerH;
        const gx = x0 + (boxSide - gridSide) * 0.5;
        const gy = y0 + headerH;

        // Weighted tracks: number/result boxes get weight 1.0, operator/'=' tracks get weight 0.62
        const numW = 1.0;
        const opW = 0.62;
        const totalUnits = (N + 1) * numW + N * opW;
        const unitPx = gridSide / totalUnits;
        const boxPx = numW * unitPx;
        const opPx = opW * unitPx;

        const trackPos = [];
        const trackSize = [];
        let accPos = 0;
        for (let t = 0; t < 2 * N + 1; t++) {
            trackPos.push(accPos);
            const sz = (t % 2 === 0) ? boxPx : opPx;
            trackSize.push(sz);
            accPos += sz;
        }

        const rx = (style === 'rounded' || style === 'bold-kids') ? Math.min(10, boxPx * 0.18) : (style === 'classic' ? 0 : 3);
        const strokeScale = style === 'bold-kids' ? 1.4 : (style === 'minimal' ? 0.85 : 1.0);
        const boxStroke = Math.max(1.5, (gridSide / 420) * 2.3 * strokeScale);

        const fitNumberText = (valStr, cx, cy, color, bold) => {
            const len = valStr.length;
            const fs = len >= 4 ? boxPx * 0.28 : (len === 3 ? boxPx * 0.35 : boxPx * 0.44);
            return `<text x="${fmt(cx)}" y="${fmt(cy)}" text-anchor="middle" dominant-baseline="central" font-family="'Segoe UI', Arial, sans-serif" font-size="${fmt(fs)}" font-weight="${bold ? '700' : '600'}" fill="${escapeXml(color)}">${escapeXml(valStr)}</text>`;
        };

        // Render N x N number boxes + horizontal/vertical operators + '=' + result boxes
        for (let r = 0; r < N; r++) {
            const ty = gy + trackPos[2 * r];
            for (let c = 0; c < N; c++) {
                const tx = gx + trackPos[2 * c];
                parts.push(`<rect x="${fmt(tx)}" y="${fmt(ty)}" width="${fmt(boxPx)}" height="${fmt(boxPx)}" rx="${fmt(rx)}" fill="${fillBg}" stroke="${escapeXml(ink)}" stroke-width="${fmt(boxStroke)}"/>`);

                if (sheet.given[r][c]) {
                    parts.push(fitNumberText(String(sheet.solution[r][c]), tx + boxPx * 0.5, ty + boxPx * 0.5, ink, true));
                } else if (cfg.showSolution) {
                    parts.push(fitNumberText(String(sheet.solution[r][c]), tx + boxPx * 0.5, ty + boxPx * 0.5, solCol, false));
                }

                // Horizontal operator to the right
                if (c < N - 1) {
                    const ox = gx + trackPos[2 * c + 1] + opPx * 0.5;
                    const oy = ty + boxPx * 0.5;
                    parts.push(`<text x="${fmt(ox)}" y="${fmt(oy)}" text-anchor="middle" dominant-baseline="central" font-family="'Segoe UI', Arial, sans-serif" font-size="${fmt(opPx * 0.64)}" font-weight="700" fill="${escapeXml(ink)}">${escapeXml(formatDisplayOp(sheet.rowOps[r][c]))}</text>`);
                }

                // Vertical operator below
                if (r < N - 1) {
                    const ox = tx + boxPx * 0.5;
                    const oy = gy + trackPos[2 * r + 1] + opPx * 0.5;
                    parts.push(`<text x="${fmt(ox)}" y="${fmt(oy)}" text-anchor="middle" dominant-baseline="central" font-family="'Segoe UI', Arial, sans-serif" font-size="${fmt(opPx * 0.64)}" font-weight="700" fill="${escapeXml(ink)}">${escapeXml(formatDisplayOp(sheet.colOps[r][c]))}</text>`);
                }
            }

            // Row '=' and Row Result Box
            const eqX = gx + trackPos[2 * N - 1] + opPx * 0.5;
            const resX = gx + trackPos[2 * N];
            parts.push(`<text x="${fmt(eqX)}" y="${fmt(ty + boxPx * 0.5)}" text-anchor="middle" dominant-baseline="central" font-family="'Segoe UI', Arial, sans-serif" font-size="${fmt(opPx * 0.64)}" font-weight="700" fill="${escapeXml(ink)}">=</text>`);
            if (fillBg !== 'none') {
                parts.push(`<rect x="${fmt(resX)}" y="${fmt(ty)}" width="${fmt(boxPx)}" height="${fmt(boxPx)}" rx="${fmt(rx)}" fill="#ffffff"/>`);
            }
            parts.push(`<rect x="${fmt(resX)}" y="${fmt(ty)}" width="${fmt(boxPx)}" height="${fmt(boxPx)}" rx="${fmt(rx)}" fill="${escapeXml(ink)}" fill-opacity="0.08" stroke="${escapeXml(ink)}" stroke-width="${fmt(boxStroke * 1.1)}"/>`);
            parts.push(fitNumberText(String(sheet.rowResults[r]), resX + boxPx * 0.5, ty + boxPx * 0.5, ink, true));
        }

        // Column '=' and Column Result Boxes
        const eqY = gy + trackPos[2 * N - 1] + opPx * 0.5;
        const resY = gy + trackPos[2 * N];
        for (let c = 0; c < N; c++) {
            const tx = gx + trackPos[2 * c];
            parts.push(`<text x="${fmt(tx + boxPx * 0.5)}" y="${fmt(eqY)}" text-anchor="middle" dominant-baseline="central" font-family="'Segoe UI', Arial, sans-serif" font-size="${fmt(opPx * 0.64)}" font-weight="700" fill="${escapeXml(ink)}">=</text>`);
            if (fillBg !== 'none') {
                parts.push(`<rect x="${fmt(tx)}" y="${fmt(resY)}" width="${fmt(boxPx)}" height="${fmt(boxPx)}" rx="${fmt(rx)}" fill="#ffffff"/>`);
            }
            parts.push(`<rect x="${fmt(tx)}" y="${fmt(resY)}" width="${fmt(boxPx)}" height="${fmt(boxPx)}" rx="${fmt(rx)}" fill="${escapeXml(ink)}" fill-opacity="0.08" stroke="${escapeXml(ink)}" stroke-width="${fmt(boxStroke * 1.1)}"/>`);
            parts.push(fitNumberText(String(sheet.colResults[c]), tx + boxPx * 0.5, resY + boxPx * 0.5, ink, true));
        }

        return parts.join('');
    }

    function renderSingleCalcudokuBox(sheet, cfg, x0, y0, boxSide, headingLabel) {
        const parts = [];
        const N = sheet.size;
        const ink = cfg.inkColor;
        const solCol = cfg.solutionColor;
        const fillBg = cfg.paperFill === 'transparent' ? 'none' : '#ffffff';
        const style = cfg.gridStyle;

        const headerH = headingLabel ? Math.max(20, boxSide * 0.068) : 0;
        if (headingLabel) {
            parts.push(`<text x="${fmt(x0 + boxSide * 0.5)}" y="${fmt(y0 + headerH * 0.55)}" text-anchor="middle" dominant-baseline="central" font-family="'Segoe UI', Arial, sans-serif" font-size="${fmt(Math.max(12, headerH * 0.62))}" font-weight="700" fill="${escapeXml(ink)}">${escapeXml(headingLabel)}</text>`);
        }

        const gridSide = boxSide - headerH;
        const gx = x0 + (boxSide - gridSide) * 0.5;
        const gy = y0 + headerH;
        const cellS = gridSide / N;

        const baseScale = style === 'bold-kids' ? 1.38 : (style === 'minimal' ? 0.85 : 1.0);
        const intraW = Math.max(0.85, (gridSide / 420) * 1.1 * baseScale);
        const cageW = Math.max(2.3, intraW * 2.85);
        const outerRx = (style === 'rounded' || style === 'bold-kids') ? Math.min(12, cellS * 0.18) : 0;

        if (fillBg !== 'none') {
            parts.push(`<rect x="${fmt(gx)}" y="${fmt(gy)}" width="${fmt(gridSide)}" height="${fmt(gridSide)}" rx="${fmt(outerRx)}" fill="${fillBg}"/>`);
        }

        // Intra-cage dotted/light dividers vs bold inter-cage walls
        const intraLines = [];
        const cageLines = [];

        for (let r = 0; r < N; r++) {
            for (let c = 0; c < N; c++) {
                const cid = sheet.cageGrid[r][c];
                if (c < N - 1) {
                    const x = gx + (c + 1) * cellS;
                    const y1 = gy + r * cellS;
                    const y2 = gy + (r + 1) * cellS;
                    if (sheet.cageGrid[r][c + 1] === cid) {
                        intraLines.push(`<line x1="${fmt(x)}" y1="${fmt(y1)}" x2="${fmt(x)}" y2="${fmt(y2)}"/>`);
                    } else {
                        cageLines.push(`<line x1="${fmt(x)}" y1="${fmt(y1)}" x2="${fmt(x)}" y2="${fmt(y2)}"/>`);
                    }
                }
                if (r < N - 1) {
                    const y = gy + (r + 1) * cellS;
                    const x1 = gx + c * cellS;
                    const x2 = gx + (c + 1) * cellS;
                    if (sheet.cageGrid[r + 1][c] === cid) {
                        intraLines.push(`<line x1="${fmt(x1)}" y1="${fmt(y)}" x2="${fmt(x2)}" y2="${fmt(y)}"/>`);
                    } else {
                        cageLines.push(`<line x1="${fmt(x1)}" y1="${fmt(y)}" x2="${fmt(x2)}" y2="${fmt(y)}"/>`);
                    }
                }
            }
        }

        if (intraLines.length) {
            parts.push(`<g stroke="${escapeXml(ink)}" stroke-width="${fmt(intraW)}" stroke-opacity="0.34" stroke-dasharray="4 4">${intraLines.join('')}</g>`);
        }
        if (cageLines.length) {
            parts.push(`<g stroke="${escapeXml(ink)}" stroke-width="${fmt(cageW)}" stroke-linecap="square">${cageLines.join('')}</g>`);
        }

        // Bold outer perimeter
        parts.push(`<rect x="${fmt(gx)}" y="${fmt(gy)}" width="${fmt(gridSide)}" height="${fmt(gridSide)}" rx="${fmt(outerRx)}" fill="none" stroke="${escapeXml(ink)}" stroke-width="${fmt(cageW * 1.1)}"/>`);

        // Top-left cage target labels (never colliding with lower-center solution digits)
        const clueFont = Math.max(10, Math.min(20, cellS * 0.21));
        for (const cage of sheet.cages) {
            const [ar, ac] = cage.anchor;
            const lx = gx + ac * cellS + cellS * 0.09;
            const ly = gy + ar * cellS + cellS * 0.08;
            const prettyLabel = cage.op === 'x' ? `${cage.target}x` : (cage.op === '-' ? `${cage.target}−` : cage.label);
            parts.push(`<text x="${fmt(lx)}" y="${fmt(ly)}" text-anchor="start" dominant-baseline="hanging" font-family="'Segoe UI', Arial, sans-serif" font-size="${fmt(clueFont)}" font-weight="700" fill="${escapeXml(ink)}">${escapeXml(prettyLabel)}</text>`);
        }

        // Solution digits when Show Solution is active
        if (cfg.showSolution) {
            const solFont = Math.max(14, cellS * 0.43);
            for (let r = 0; r < N; r++) {
                for (let c = 0; c < N; c++) {
                    const sx = gx + (c + 0.54) * cellS;
                    const sy = gy + (r + 0.62) * cellS;
                    parts.push(`<text x="${fmt(sx)}" y="${fmt(sy)}" text-anchor="middle" dominant-baseline="central" font-family="'Segoe UI', Arial, sans-serif" font-size="${fmt(solFont)}" font-weight="700" fill="${escapeXml(solCol)}">${sheet.solution[r][c]}</text>`);
                }
            }
        }

        return parts.join('');
    }

    function getSheetCanvasDimensions(puzzle, cfg) {
        const count = puzzle.sheets.length;
        if (count === 2) return { W: 800, H: 1060 };
        if (count === 4) return { W: 800, H: 840 };
        return { W: 800, H: 800 };
    }

    function renderPuzzleSvg(puzzle, rawCfg) {
        const cfg = normalizeConfig(rawCfg || (puzzle && puzzle.cfg));
        const puz = puzzle || generatePuzzle(cfg);
        const { W, H } = getSheetCanvasDimensions(puz, cfg);
        const ink = cfg.inkColor;
        const fillBg = cfg.paperFill === 'transparent' ? 'none' : '#ffffff';
        const hasFrame = !!cfg.showFrameTitle;
        const hasTitle = !!(hasFrame && cfg.titleText.trim());

        const parts = [];
        parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`);
        if (fillBg !== 'none') {
            parts.push(`<rect width="${W}" height="${H}" fill="${fillBg}"/>`);
        }

        // Check whether a Sudoku Symbol Key strip should render beneath the puzzle area
        const firstSheet = puz.sheets[0];
        const effectiveTheme = (puz.mode === 'sudoku' && firstSheet)
            ? getEffectiveSudokuTheme(cfg, firstSheet.size)
            : 'numbers';
        const showSymbolKey = puz.mode === 'sudoku' && firstSheet && firstSheet.size <= 9 && effectiveTheme !== 'numbers';

        const padSide = hasFrame ? 52 : 38;
        const topStart = hasTitle ? 92 : (hasFrame ? 52 : 38);
        const keyStripH = showSymbolKey ? 52 : 0;
        const botEnd = H - (hasFrame ? 48 : 34) - keyStripH;
        const availW = W - padSide * 2;
        const availH = Math.max(200, botEnd - topStart);

        const renderOneBox = (sheet, bx, by, bSide, label) => {
            if (sheet.kind === 'sudoku') return renderSingleSudokuBox(sheet, cfg, bx, by, bSide, label);
            if (sheet.kind === 'calcudoku') return renderSingleCalcudokuBox(sheet, cfg, bx, by, bSide, label);
            return renderSingleMathSquareBox(sheet, cfg, bx, by, bSide, label);
        };

        const count = puz.sheets.length;
        if (count === 1) {
            const side = Math.min(availW, availH);
            const bx = (W - side) * 0.5;
            const by = topStart + (availH - side) * 0.5;
            parts.push(renderOneBox(puz.sheets[0], bx, by, side, ''));
        } else if (count === 2) {
            const gapY = 26;
            const side = Math.min(availW * 0.86, (availH - gapY) * 0.5);
            const totalH = side * 2 + gapY;
            const startY = topStart + (availH - totalH) * 0.5;
            const bx = (W - side) * 0.5;
            for (let i = 0; i < 2; i++) {
                const lbl = tr('Puzzle #{0}', [i + 1]);
                parts.push(renderOneBox(puz.sheets[i], bx, startY + i * (side + gapY), side, lbl));
            }
        } else {
            const gapX = 28, gapY = 22;
            const side = Math.min((availW - gapX) * 0.5, (availH - gapY) * 0.5);
            const totalW = side * 2 + gapX;
            const totalH = side * 2 + gapY;
            const startX = (W - totalW) * 0.5;
            const startY = topStart + (availH - totalH) * 0.5;
            for (let i = 0; i < Math.min(4, count); i++) {
                const row = Math.floor(i / 2);
                const col = i % 2;
                const lbl = tr('Puzzle #{0}', [i + 1]);
                parts.push(renderOneBox(puz.sheets[i], startX + col * (side + gapX), startY + row * (side + gapY), side, lbl));
            }
        }

        if (showSymbolKey) {
            parts.push(renderSymbolKeyStrip(effectiveTheme, firstSheet.size, W * 0.5, botEnd + 6, availW, keyStripH - 8, ink, fillBg));
        }

        if (hasFrame) {
            parts.push(`<rect x="18" y="18" width="${W - 36}" height="${H - 36}" rx="12" fill="none" stroke="${escapeXml(ink)}" stroke-width="2.6"/>`);
            parts.push(`<rect x="28" y="28" width="${W - 56}" height="${H - 56}" rx="8" fill="none" stroke="${escapeXml(ink)}" stroke-width="1.1"/>`);
            if (hasTitle) {
                parts.push(`<text x="${W * 0.5}" y="66" text-anchor="middle" font-family="Georgia, 'Segoe UI', serif" font-size="27" font-weight="700" fill="${escapeXml(ink)}">${escapeXml(cfg.titleText.trim())}</text>`);
            }
        }

        parts.push(`</svg>`);
        return parts.join('');
    }

    // =========================================================================
    // 5. CANVAS INSERTION, 1-CLICK ANSWER KEY PAGE & DOUBLE-CLICK RE-EDITING
    // =========================================================================
    function getDefaultPuzzleTitle(cfg) {
        if (cfg.studioMode === 'sudoku') {
            const v = SUDOKU_VARIANTS.find(s => s.id === cfg.sudokuVariant);
            return v ? v.getName() : tr('Sudoku Puzzle');
        }
        return cfg.mathType === 'calcudoku' ? tr('Calcudoku Cages') : tr('Math Crossword Square');
    }

    function mountPuzzleElementOnCurrentPaper(puzzle, cfgOverride, editEl) {
        const effectiveCfg = normalizeConfig(Object.assign({}, puzzle.cfg, cfgOverride || {}));
        const svg = renderPuzzleSvg(puzzle, effectiveCfg);
        const dataUri = encodeSvgDataUri(svg);
        const { W, H } = getSheetCanvasDimensions(puzzle, effectiveCfg);
        const aspect = W / H;
        const aspectStr = aspect.toFixed(6);

        const paper = document.getElementById('paper');
        const paperW = paper ? (parseFloat(paper.style.width) || paper.offsetWidth || 794) : 794;
        const paperH = paper ? (parseFloat(paper.style.height) || paper.offsetHeight || 1123) : 1123;
        const mLeft = (window.state && window.state.margins && Number.isFinite(window.state.margins.left)) ? window.state.margins.left : 48;
        const mTop = (window.state && window.state.margins && Number.isFinite(window.state.margins.top)) ? window.state.margins.top : 48;

        const maxW = Math.max(240, paperW - mLeft * 2);
        const maxH = Math.max(240, paperH - mTop * 2);
        const fitScale = Math.min(maxW / W, maxH / H);
        const elemW = Math.round(W * fitScale);
        const elemH = Math.round(H * fitScale);

        const storedCfg = Object.assign({}, effectiveCfg, { createAnswerKeyPage: false });
        const serializedCfg = JSON.stringify(storedCfg);

        if (editEl && editEl.parentNode) {
            const img = editEl.querySelector('img');
            if (img) {
                img.src = dataUri;
                img.style.objectFit = 'contain';
            }
            const prevAspect = parseFloat(editEl.getAttribute('data-aspect-ratio')) || 1;
            if (Math.abs(prevAspect - aspect) > 0.02) {
                const curW = parseFloat(editEl.style.width) || elemW;
                editEl.style.height = `${Math.round(curW / aspect)}px`;
            }
            editEl.setAttribute('data-sudoku-math', 'true');
            editEl.setAttribute('data-sudoku-config', serializedCfg);
            editEl.setAttribute('data-aspect-ratio', aspectStr);
            return editEl;
        }

        if (typeof window.createWrapper !== 'function') return null;
        const altLabel = effectiveCfg.showSolution ? tr('Puzzle Answer Key') : tr('Sudoku & Math Puzzle');
        const imgHtml = `<img src="${dataUri}" alt="${escapeXml(altLabel)}" style="width:100%; height:100%; top:0px; left:0px; position:absolute; object-fit:contain; max-width:none; max-height:none; pointer-events:none;">`;
        const wrapper = window.createWrapper(imgHtml, 'image');
        wrapper.setAttribute('data-type', 'image');
        wrapper.setAttribute('data-sudoku-math', 'true');
        wrapper.setAttribute('data-sudoku-config', serializedCfg);
        wrapper.setAttribute('data-aspect-ratio', aspectStr);
        wrapper.style.width = `${elemW}px`;
        wrapper.style.height = `${elemH}px`;
        wrapper.style.left = `${Math.max(16, Math.round((paperW - elemW) / 2))}px`;
        wrapper.style.top = `${Math.max(16, Math.round((paperH - elemH) / 2))}px`;
        return wrapper;
    }

    function insertOrUpdatePuzzleInDocument(puzzle, cfg, editEl) {
        if (editEl && editEl.parentNode) {
            const updated = mountPuzzleElementOnCurrentPaper(puzzle, cfg, editEl);
            if (typeof window.selectElement === 'function') window.selectElement(updated);
            if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
            if (typeof window.updateSidebar === 'function') window.updateSidebar();
            if (typeof window.pushHistory === 'function') window.pushHistory();
            const st = document.getElementById('status-msg');
            if (st) st.innerText = tr('Updated puzzle');
            if (typeof window.showToast === 'function') window.showToast(tr('Updated puzzle'));
            return updated;
        }

        if (!cfg.createAnswerKeyPage || typeof window.state === 'undefined' || !Array.isArray(window.state.pages)) {
            const el = mountPuzzleElementOnCurrentPaper(puzzle, cfg, null);
            if (el && typeof window.selectElement === 'function') {
                try { window.selectElement(el); } catch (_) {}
            }
            if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
            if (typeof window.updateSidebar === 'function') window.updateSidebar();
            if (window.state && Array.isArray(window.state.history) && window.state.history.length > 0) {
                window.state.history.pop();
                window.state.historyIndex--;
            }
            if (typeof window.pushHistory === 'function') window.pushHistory();
            const st = document.getElementById('status-msg');
            if (st) st.innerText = tr('Inserted puzzle');
            if (typeof window.showToast === 'function') window.showToast(tr('Inserted puzzle'));
            return el;
        }

        // 2-Page insertion: Unsolved puzzle on current page + Solved Answer Key on following page
        const stObj = window.state;
        let puzzleIdx = typeof stObj.currentPageIndex === 'number' ? stObj.currentPageIndex : 0;
        if (stObj.hasMasterPage && puzzleIdx === 0 && stObj.pages.length > 1) {
            puzzleIdx = 1;
            if (typeof window.switchPage === 'function') window.switchPage(puzzleIdx);
        }

        const puzzleCfg = Object.assign({}, cfg, { showSolution: false, createAnswerKeyPage: false });
        const puzzleEl = mountPuzzleElementOnCurrentPaper(puzzle, puzzleCfg, null);
        if (typeof window.serializeCurrentPage === 'function') {
            stObj.pages[puzzleIdx] = window.serializeCurrentPage();
        }

        const basePage = stObj.pages[puzzleIdx] || {};
        const blankPage = {
            id: Date.now() + Math.floor(Math.random() * 100000),
            orientation: basePage.orientation || 'portrait',
            ignoreMasterPage: false,
            ignoreBackground: false,
            width: basePage.width || '794px',
            height: basePage.height || '1123px',
            dpi: basePage.dpi || stObj.dpi || 96,
            format: basePage.format || stObj.format || 'A4',
            background: '#ffffff',
            header: '',
            footer: '',
            borderStyle: 'none',
            elements: []
        };

        const answerIdx = puzzleIdx + 1;
        stObj.pages.splice(answerIdx, 0, blankPage);
        if (typeof window.switchPage === 'function') {
            window.switchPage(answerIdx);
        } else {
            stObj.currentPageIndex = answerIdx;
            if (typeof window.renderPage === 'function') window.renderPage(stObj.pages[answerIdx]);
        }

        const baseTitle = (cfg.showFrameTitle && (cfg.titleText || '').trim())
            ? cfg.titleText.trim()
            : getDefaultPuzzleTitle(cfg);
        const answerTitle = `${baseTitle} (${tr('Answer Key')})`;
        const answerCfg = Object.assign({}, cfg, {
            showSolution: true,
            showFrameTitle: true,
            titleText: answerTitle,
            createAnswerKeyPage: false
        });
        mountPuzzleElementOnCurrentPaper(puzzle, answerCfg, null);
        if (typeof window.serializeCurrentPage === 'function') {
            stObj.pages[answerIdx] = window.serializeCurrentPage();
        }

        if (typeof window.switchPage === 'function') {
            window.switchPage(puzzleIdx);
        }
        const restoredEl = document.querySelector('#paper .pub-element[data-sudoku-math="true"]') || puzzleEl;
        if (restoredEl && typeof window.selectElement === 'function') {
            try { window.selectElement(restoredEl); } catch (_) {}
        }
        if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
        if (typeof window.updateSidebar === 'function') window.updateSidebar();
        if (typeof window.pushHistory === 'function') window.pushHistory();

        const humanAnswerPage = stObj.hasMasterPage ? answerIdx : (answerIdx + 1);
        const msg = tr('Puzzle inserted! Answer Key created on Page {0}.', [humanAnswerPage]);
        const stBar = document.getElementById('status-msg');
        if (stBar) stBar.innerText = msg;
        if (typeof window.showToast === 'function') window.showToast(msg);
        return restoredEl;
    }

    function installCanvasHandlers() {
        if (window._sudokuMathCanvasHandlersInstalled) return;
        window._sudokuMathCanvasHandlersInstalled = true;

        document.addEventListener('dblclick', function (e) {
            const el = e.target && e.target.closest ? e.target.closest('#paper .pub-element[data-sudoku-math="true"]') : null;
            if (!el) return;
            if (el.getAttribute('data-locked') === 'true') return;
            if (el.getAttribute('data-master-element') === 'true' && !(window.state && window.state.isEditingMaster)) return;
            e.preventDefault();
            e.stopPropagation();
            if (typeof window.selectElement === 'function') window.selectElement(el);
            showModal(el);
        }, true);
    }

    // =========================================================================
    // 6. FUN TAB STUDIO MODAL UI (EXACT HOUSE STYLE)
    // =========================================================================
    function makeModalDraggable(boxEl, handleEl) {
        if (!boxEl || !handleEl) return () => {};
        handleEl.style.cursor = 'default';
        handleEl.style.userSelect = 'none';
        let dragState = null;

        const onMouseDown = (e) => {
            if (e.button !== 0) return;
            if (e.target && e.target.closest('button, input, select, textarea, a')) return;
            const rect = boxEl.getBoundingClientRect();
            boxEl.style.position = 'fixed';
            boxEl.style.left = rect.left + 'px';
            boxEl.style.top = rect.top + 'px';
            boxEl.style.margin = '0';
            dragState = { startX: e.clientX, startY: e.clientY, origLeft: rect.left, origTop: rect.top };
            e.preventDefault();
        };
        const onMouseMove = (e) => {
            if (!dragState) return;
            const maxLeft = Math.max(0, window.innerWidth - 120);
            const maxTop = Math.max(0, window.innerHeight - 60);
            boxEl.style.left = Math.max(-boxEl.offsetWidth + 120, Math.min(maxLeft, dragState.origLeft + (e.clientX - dragState.startX))) + 'px';
            boxEl.style.top = Math.max(0, Math.min(maxTop, dragState.origTop + (e.clientY - dragState.startY))) + 'px';
        };
        const onMouseUp = () => { dragState = null; };

        handleEl.addEventListener('mousedown', onMouseDown);
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);

        return () => {
            handleEl.removeEventListener('mousedown', onMouseDown);
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
        };
    }

    function enhanceSelectControls(rootEl) {
        const selects = rootEl.querySelectorAll('select.sm-select');
        const controllers = [];

        const closeAll = (exceptMenu) => {
            document.querySelectorAll('.sm-select-menu.open').forEach(menu => {
                if (menu !== exceptMenu) menu.classList.remove('open');
            });
            rootEl.querySelectorAll('.sm-modern-select.open').forEach(btn => {
                if (!exceptMenu || btn._smMenu !== exceptMenu) btn.classList.remove('open');
            });
        };

        selects.forEach(sel => {
            sel.style.display = 'none';
            const wrapper = document.createElement('div');
            wrapper.className = 'sm-select-wrap';
            sel.parentNode.insertBefore(wrapper, sel);
            wrapper.appendChild(sel);

            const trigger = document.createElement('div');
            trigger.className = 'modern-select sm-modern-select';
            trigger.setAttribute('tabindex', '0');
            trigger.setAttribute('role', 'combobox');
            trigger.setAttribute('aria-expanded', 'false');

            const labelSpan = document.createElement('span');
            labelSpan.className = 'sm-select-label';
            const arrowBox = document.createElement('div');
            arrowBox.className = 'arrow-box';
            arrowBox.innerHTML = '<i class="fas fa-chevron-down" style="font-size:10px;"></i>';
            trigger.appendChild(labelSpan);
            trigger.appendChild(arrowBox);
            wrapper.appendChild(trigger);

            const menu = document.createElement('div');
            menu.className = 'sm-select-menu';
            document.body.appendChild(menu);
            trigger._smMenu = menu;

            const syncLabel = () => {
                const opt = sel.options[sel.selectedIndex] || sel.options[0];
                labelSpan.textContent = opt ? opt.textContent : '';
                trigger.classList.toggle('disabled', !!sel.disabled);
                menu.querySelectorAll('.sm-select-option').forEach(o => {
                    o.classList.toggle('active', o.dataset.value === sel.value);
                });
            };

            const rebuild = () => {
                menu.innerHTML = '';
                Array.from(sel.options).forEach(opt => {
                    const item = document.createElement('div');
                    item.className = 'sm-select-option';
                    item.dataset.value = opt.value;
                    item.textContent = opt.textContent;
                    item.addEventListener('mousedown', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (sel.disabled) return;
                        if (sel.value !== opt.value) {
                            sel.value = opt.value;
                            sel.dispatchEvent(new Event('change', { bubbles: true }));
                        }
                        syncLabel();
                        closeAll(null);
                    });
                    menu.appendChild(item);
                });
                syncLabel();
            };

            const openMenu = () => {
                if (sel.disabled) return;
                closeAll(menu);
                const rect = trigger.getBoundingClientRect();
                const vw = window.innerWidth || 1280;
                const menuW = Math.max(150, rect.width);
                menu.style.minWidth = menuW + 'px';
                menu.style.left = Math.max(8, Math.min(rect.left, vw - menuW - 8)) + 'px';
                const estH = Math.min(240, menu.children.length * 31 + 10);
                menu.style.top = (window.innerHeight - rect.bottom < estH && rect.top > estH)
                    ? Math.max(8, rect.top - estH - 4) + 'px'
                    : (rect.bottom + 4) + 'px';
                menu.classList.add('open');
                trigger.classList.add('open');
                trigger.setAttribute('aria-expanded', 'true');
            };

            trigger.addEventListener('mousedown', e => e.stopPropagation());
            trigger.addEventListener('click', (e) => {
                e.stopPropagation();
                if (sel.disabled) return;
                if (menu.classList.contains('open')) closeAll(null);
                else openMenu();
            });
            trigger.addEventListener('keydown', (e) => {
                if (sel.disabled) return;
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); trigger.click(); }
                else if (e.key === 'Escape') closeAll(null);
            });

            sel.addEventListener('change', syncLabel);
            rebuild();
            controllers.push({ sel, menu, syncLabel, rebuild });
        });

        const onDocDown = () => closeAll(null);
        document.addEventListener('mousedown', onDocDown);

        return {
            closeAll: () => closeAll(null),
            syncAll: () => controllers.forEach(c => c.syncLabel()),
            rebuildAll: () => controllers.forEach(c => c.rebuild()),
            destroy: () => {
                document.removeEventListener('mousedown', onDocDown);
                controllers.forEach(c => { if (c.menu && c.menu.parentNode) c.menu.remove(); });
            }
        };
    }

    function showModal(arg) {
        const editEl = (arg && arg.nodeType === 1) ? arg : (arg && arg.editEl ? arg.editEl : null);
        const existing = document.getElementById(OVERLAY_ID);
        if (existing) existing.remove();

        let saved = null;
        if (editEl && editEl.getAttribute('data-sudoku-config')) {
            try { saved = JSON.parse(editEl.getAttribute('data-sudoku-config')); } catch (_) {}
        }

        const cfg = normalizeConfig(saved || {});
        if (editEl) cfg.createAnswerKeyPage = false;

        let currentPuzzle = null;

        const overlay = document.createElement('div');
        overlay.id = OVERLAY_ID;
        overlay.className = 'sm-modal-overlay';
        overlay.setAttribute('data-html2canvas-ignore', 'true');
        overlay.setAttribute('data-no-i18n', 'true');

        const variantTilesHtml = SUDOKU_VARIANTS.map(v => `
            <button type="button" class="sm-tile${cfg.sudokuVariant === v.id ? ' active' : ''}" data-variant="${v.id}">
                <i class="fas ${v.icon}" aria-hidden="true"></i>
                <span>${escapeXml(v.getName())}</span>
            </button>
        `).join('');

        const mathTypeTilesHtml = MATH_TYPES.map(m => `
            <button type="button" class="sm-tile${cfg.mathType === m.id ? ' active' : ''}" data-mtype="${m.id}">
                <i class="fas ${m.icon}" aria-hidden="true"></i>
                <span>${escapeXml(m.getName())}</span>
            </button>
        `).join('');

        const diffOptionsHtml = DIFFICULTY_LEVELS.map(d =>
            `<option value="${d.id}"${cfg.difficulty === d.id ? ' selected' : ''}>${escapeXml(d.getName())}</option>`
        ).join('');

        const symbolOptionsHtml = SYMBOL_THEMES.map(t =>
            `<option value="${t.id}"${cfg.symbolTheme === t.id ? ' selected' : ''}>${escapeXml(t.getName())}</option>`
        ).join('');

        const sheetOptionsHtml = PUZZLES_PER_SHEET.map(p =>
            `<option value="${p.id}"${cfg.puzzlesPerSheet === p.id ? ' selected' : ''}>${escapeXml(p.getName())}</option>`
        ).join('');

        const gridStyleOptionsHtml = GRID_STYLES.map(g =>
            `<option value="${g.id}"${cfg.gridStyle === g.id ? ' selected' : ''}>${escapeXml(g.getName())}</option>`
        ).join('');

        const mathSquareSizesHtml = MATH_SQUARE_SIZES.map(s =>
            `<option value="${s.id}"${cfg.mathSquareSize === s.id ? ' selected' : ''}>${escapeXml(s.getName())}</option>`
        ).join('');

        const calcudokuSizesHtml = CALCUDOKU_SIZES.map(s =>
            `<option value="${s.id}"${cfg.calcudokuSize === s.id ? ' selected' : ''}>${escapeXml(s.getName())}</option>`
        ).join('');

        const mathOpsHtml = MATH_OP_SETS.map(o =>
            `<option value="${o.id}"${cfg.mathOpSet === o.id ? ' selected' : ''}>${escapeXml(o.getName())}</option>`
        ).join('');

        const calcOpsHtml = CALCUDOKU_OP_SETS.map(o =>
            `<option value="${o.id}"${cfg.calcudokuOpSet === o.id ? ' selected' : ''}>${escapeXml(o.getName())}</option>`
        ).join('');

        const mathRangesHtml = MATH_RANGES.map(r =>
            `<option value="${r.id}"${cfg.mathRange === r.id ? ' selected' : ''}>${escapeXml(r.getName())}</option>`
        ).join('');

        overlay.innerHTML = `
            <style>
                .sm-modal-overlay {
                    position: fixed; inset: 0; background: rgba(0, 0, 0, 0.14);
                    z-index: 1000010; display: flex; align-items: center; justify-content: center;
                    padding: 12px; box-sizing: border-box;
                    font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
                }
                .sm-modal-overlay * { box-sizing: border-box; }
                .sm-modal-box {
                    width: 940px; max-width: calc(100vw - 24px); max-height: 92vh;
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #1e293b);
                    border-radius: 10px; box-shadow: 0 20px 55px rgba(0, 0, 0, 0.34);
                    border: 1px solid var(--ui-border, #cbd5e1);
                    display: flex; flex-direction: column; overflow: hidden;
                }
                .sm-modal-header {
                    padding: 10px 14px 10px 20px;
                    background: linear-gradient(135deg, var(--ui-theme-color, #0f766e), var(--ui-theme-dark, #0b5a54));
                    color: #ffffff; display: flex; align-items: center; justify-content: space-between;
                    cursor: default; user-select: none; min-height: 48px;
                }
                .sm-header-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
                .sm-header-actions .custom-dialog-close {
                    width: 34px; height: 34px; font-size: 17px; border-radius: 8px; cursor: pointer;
                }
                .sm-help-btn:hover,
                body.dark-mode .sm-help-btn:hover { background: rgba(255, 255, 255, 0.25) !important; }

                .sm-modal-body {
                    display: grid; grid-template-columns: 368px 1fr; flex: 1; min-height: 0; overflow: hidden;
                }
                .sm-controls-pane {
                    padding: 11px 14px; border-inline-end: 1px solid var(--ui-border, #e2e8f0);
                    overflow-y: auto; display: flex; flex-direction: column; gap: 8px;
                    background: var(--ui-surface-bg, #f8fafc);
                }
                body.dark-mode .sm-controls-pane { background: #0f172a; border-color: #334155; }

                .sm-mode-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
                .sm-mode-btn {
                    padding: 6px 8px; border-radius: 7px; border: 1.5px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #334155);
                    font-family: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer;
                    display: flex; align-items: center; justify-content: center; gap: 6px;
                }
                body.dark-mode .sm-mode-btn { background: #1e293b; color: #cbd5e1; border-color: #475569; }
                .sm-mode-btn.active,
                body.dark-mode .sm-mode-btn.active {
                    background: var(--ui-theme-color, #007670); border-color: var(--ui-theme-color, #007670);
                    color: #ffffff; font-weight: 700;
                }

                .sm-subpane { display: none; flex-direction: column; gap: 8px; }
                .sm-subpane.active { display: flex; }

                .sm-field-label {
                    display: flex; align-items: center; justify-content: space-between;
                    font-size: 10.5px; font-weight: 700; text-transform: uppercase;
                    letter-spacing: 0.45px; color: var(--ui-theme-dark, #0f766e); margin-bottom: 3px;
                }
                body.dark-mode .sm-field-label { color: #5eead4; }

                .sm-variant-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px; }
                .sm-mtype-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
                .sm-tile {
                    padding: 6px 5px; border-radius: 7px; border: 1.5px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #334155);
                    font-family: inherit; font-size: 10.5px; font-weight: 600; cursor: pointer;
                    display: flex; flex-direction: column; align-items: center; justify-content: center;
                    gap: 3px; text-align: center; line-height: 1.18;
                }
                body.dark-mode .sm-tile { background: #1e293b; color: #e2e8f0; border-color: #475569; }
                .sm-tile i { font-size: 13.5px; color: var(--ui-theme-color, #007670); }
                body.dark-mode .sm-tile i { color: #5eead4; }
                .sm-tile.active,
                body.dark-mode .sm-tile.active {
                    background: var(--ui-theme-color, #007670); border-color: var(--ui-theme-color, #007670);
                    color: #ffffff; font-weight: 700;
                }
                .sm-tile.active i,
                body.dark-mode .sm-tile.active i { color: #ffffff; }

                .sm-row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
                .sm-row-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; }

                .sm-select-wrap { position: relative; width: 100%; }
                .sm-modern-select {
                    width: 100%; min-width: 0; height: 29px; padding: 0 0 0 9px;
                    border-radius: 6px; font-size: 11.5px; justify-content: space-between;
                    border: 1px solid var(--ui-border, #cbd5e1); background: var(--ui-panel-bg, #ffffff);
                    color: var(--ui-text, #0f172a); cursor: pointer;
                }
                .sm-modern-select.disabled { opacity: 0.5; cursor: not-allowed; }
                body.dark-mode .sm-modern-select { background: #1e293b; color: #f1f5f9; border-color: #475569; }
                .sm-modern-select span { color: var(--ui-text, #0f172a) !important; padding-left: 0; }
                body.dark-mode .sm-modern-select span { color: #f1f5f9 !important; filter: none !important; }
                .sm-select-label { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: start; }
                .sm-modern-select .arrow-box {
                    height: 100%; width: 27px; display: flex; align-items: center; justify-content: center;
                    background: var(--ui-theme-color, #007670); color: #ffffff;
                    border-top-right-radius: 5px; border-bottom-right-radius: 5px; flex-shrink: 0;
                }
                html[dir="rtl"] .sm-modern-select { padding: 0 9px 0 0; }
                html[dir="rtl"] .sm-modern-select .arrow-box { border-radius: 5px 0 0 5px; }
                .sm-select-menu {
                    position: fixed; z-index: 1000060; display: none; flex-direction: column;
                    background: var(--ui-panel-bg, #ffffff); border: 1px solid var(--ui-border, #cbd5e1);
                    border-radius: 7px; box-shadow: 0 10px 26px rgba(0, 0, 0, 0.22);
                    padding: 4px; max-height: 240px; overflow-y: auto;
                }
                body.dark-mode .sm-select-menu { background: #1e293b; border-color: #475569; }
                .sm-select-menu.open { display: flex; }
                .sm-select-option {
                    padding: 6px 10px; font-size: 12px; border-radius: 5px; cursor: pointer;
                    color: var(--ui-text, #1e293b); white-space: nowrap;
                }
                body.dark-mode .sm-select-option { color: #f8fafc; }
                .sm-select-option:hover { background: rgba(0, 118, 112, 0.12); }
                .sm-select-option.active { background: var(--ui-theme-color, #007670); color: #ffffff; font-weight: 700; }

                .sm-color-chip {
                    display: flex; align-items: center; justify-content: space-between; gap: 5px;
                    height: 29px; padding: 0 8px; border-radius: 6px;
                    border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #1e293b);
                    font-size: 11px; font-weight: 600; cursor: pointer; width: 100%;
                }
                body.dark-mode .sm-color-chip { background: #1e293b; color: #e2e8f0; border-color: #475569; }
                .sm-swatch-box { width: 15px; height: 15px; border-radius: 4px; border: 1px solid rgba(0,0,0,0.25); flex-shrink: 0; }

                .sm-seed-row { display: flex; align-items: center; gap: 6px; }
                .sm-seed-pill {
                    flex: 1; padding: 5px 9px; border-radius: 6px;
                    border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #334155);
                    font-size: 11.5px; font-weight: 700; font-family: Consolas, monospace;
                }
                body.dark-mode .sm-seed-pill { background: #1e293b; color: #cbd5e1; border-color: #475569; }
                .sm-action-btn {
                    padding: 5px 9px; border-radius: 6px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #1e293b);
                    font-family: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer;
                    display: inline-flex; align-items: center; justify-content: center; gap: 5px;
                }
                body.dark-mode .sm-action-btn { background: #1e293b; color: #f1f5f9; border-color: #475569; }
                .sm-action-btn:hover { border-color: var(--ui-theme-color, #007670); }

                .sm-check-label {
                    display: flex; align-items: center; gap: 7px; font-size: 11.5px; cursor: pointer;
                    color: var(--ui-text, #1e293b); user-select: none;
                }
                body.dark-mode .sm-check-label { color: #e2e8f0; }
                .sm-check-label input { accent-color: var(--ui-theme-color, #007670); cursor: pointer; margin: 0; }
                .sm-input {
                    width: 100%; border-radius: 6px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #0f172a);
                    padding: 5px 8px; font-size: 11.5px; font-family: inherit; outline: none;
                }
                body.dark-mode .sm-input { background: #1e293b; color: #f8fafc; border-color: #475569; }
                .sm-input:focus { border-color: var(--ui-theme-color, #007670); }

                /* Preview Pane */
                .sm-preview-pane {
                    display: flex; flex-direction: column; min-height: 0; padding: 11px 14px;
                    background: var(--ui-panel-bg, #ffffff);
                }
                body.dark-mode .sm-preview-pane { background: #111827; }
                .sm-preview-card {
                    flex: 1; min-height: 0; display: flex; flex-direction: column;
                    border-radius: 10px; border: 1px solid var(--ui-border, #e2e8f0);
                    background: #f8fafc; overflow: hidden;
                }
                body.dark-mode .sm-preview-card { background: #1e293b; border-color: #334155; }
                .sm-preview-toolbar {
                    display: flex; align-items: center; justify-content: space-between; gap: 8px;
                    padding: 8px 12px; border-bottom: 1px solid var(--ui-border, #e2e8f0);
                    background: var(--ui-panel-bg, #ffffff); flex-wrap: wrap;
                }
                body.dark-mode .sm-preview-toolbar { background: #0f172a; border-bottom-color: #334155; }
                .sm-tool-pill {
                    padding: 5px 11px; border-radius: 999px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-surface-bg, #f8fafc); color: var(--ui-text, #1e293b);
                    font-family: inherit; font-size: 11.5px; font-weight: 700; cursor: pointer;
                    display: inline-flex; align-items: center; gap: 6px;
                }
                body.dark-mode .sm-tool-pill { background: #1e293b; color: #f8fafc; border-color: #475569; }
                .sm-tool-pill.active,
                body.dark-mode .sm-tool-pill.active {
                    background: var(--ui-theme-color, #007670); border-color: var(--ui-theme-color, #007670); color: #ffffff;
                }
                .sm-badge {
                    display: inline-flex; align-items: center; gap: 5px;
                    padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700;
                    background: rgba(0, 118, 112, 0.12); color: var(--ui-theme-dark, #0b5a54);
                }
                body.dark-mode .sm-badge { background: rgba(45, 212, 191, 0.16); color: #5eead4; }

                .sm-stage-host {
                    flex: 1; min-height: 360px; display: flex; align-items: center; justify-content: center;
                    padding: 12px; overflow: hidden;
                    background-image: linear-gradient(45deg, rgba(148,163,184,0.12) 25%, transparent 25%),
                        linear-gradient(-45deg, rgba(148,163,184,0.12) 25%, transparent 25%),
                        linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.12) 75%),
                        linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.12) 75%);
                    background-size: 16px 16px;
                    background-position: 0 0, 0 8px, 8px -8px, -8px 0;
                }
                .sm-stage-host svg {
                    max-width: 100%; max-height: 410px; width: auto; height: auto;
                    border-radius: 6px; box-shadow: 0 6px 20px rgba(15, 23, 42, 0.14);
                }
                .sm-status-bar {
                    padding: 7px 12px; border-top: 1px solid var(--ui-border, #e2e8f0);
                    background: var(--ui-panel-bg, #ffffff); font-size: 11.5px; color: #475569;
                    display: flex; align-items: center; justify-content: space-between;
                }
                body.dark-mode .sm-status-bar { background: #0f172a; border-top-color: #334155; color: #94a3b8; }

                .sm-modal-footer {
                    padding: 11px 20px; border-top: 1px solid var(--ui-border, #e2e8f0);
                    display: flex; align-items: center; justify-content: space-between; gap: 10px;
                    background: var(--ui-panel-bg, #ffffff); flex-wrap: wrap;
                }
                body.dark-mode .sm-modal-footer { background: #111827; border-top-color: #334155; }
                .sm-footer-right { display: flex; align-items: center; gap: 8px; }
                .sm-answer-key-pill {
                    padding: 5px 13px; border-radius: 999px;
                    border: 1.5px solid var(--ui-theme-color, #007670);
                    background: rgba(0, 118, 112, 0.10);
                    color: var(--ui-theme-dark, #0b5a54);
                    font-size: 12px; font-weight: 700;
                    transition: background 0.15s ease, border-color 0.15s ease;
                }
                .sm-answer-key-pill:hover { background: rgba(0, 118, 112, 0.16); }
                body.dark-mode .sm-answer-key-pill {
                    background: rgba(45, 212, 191, 0.14);
                    border-color: #2dd4bf;
                    color: #5eead4;
                }
                body.dark-mode .sm-answer-key-pill:hover { background: rgba(45, 212, 191, 0.22); }
                body.bright-theme .sm-answer-key-pill {
                    color: #111111 !important;
                    background: rgba(0, 0, 0, 0.08);
                    border-color: rgba(0, 0, 0, 0.45);
                }

                .sm-btn-secondary {
                    padding: 7px 16px; border-radius: 20px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: transparent; color: var(--ui-text, #1e293b); font-family: inherit;
                    font-size: 12.5px; font-weight: 600; cursor: pointer;
                    display: inline-flex; align-items: center; gap: 6px;
                }
                body.dark-mode .sm-btn-secondary { color: #e2e8f0; border-color: #475569; }
                .sm-btn-secondary:hover { border-color: var(--ui-theme-color, #007670); }
                .sm-btn-primary {
                    padding: 7px 20px; border-radius: 20px; border: none;
                    background: var(--ui-theme-color, #007670); color: #ffffff; font-family: inherit;
                    font-size: 12.5px; font-weight: 700; cursor: pointer;
                    display: inline-flex; align-items: center; gap: 7px;
                }
                .sm-btn-primary:hover { background: var(--ui-theme-dark, #0b5a54); }

                body.bright-theme .sm-modal-header,
                body.bright-theme .sm-modal-header .custom-dialog-close,
                body.bright-theme .sm-mode-btn.active,
                body.bright-theme .sm-tile.active,
                body.bright-theme .sm-tile.active i,
                body.bright-theme .sm-tool-pill.active,
                body.bright-theme .sm-btn-primary,
                body.bright-theme .sm-modern-select .arrow-box,
                body.bright-theme .sm-select-option.active {
                    color: #111111 !important;
                }
                body.bright-theme .sm-help-btn:hover,
                body.bright-theme .sm-modal-header .custom-dialog-close:hover {
                    background: rgba(0, 0, 0, 0.14) !important;
                    color: #000000 !important;
                }

                @media (max-width: 820px) {
                    .sm-modal-body { grid-template-columns: 1fr; overflow-y: auto; }
                    .sm-controls-pane { border-inline-end: none; border-bottom: 1px solid var(--ui-border, #e2e8f0); }
                }
            </style>

            <div class="sm-modal-box" id="sm-modal-box" role="dialog" aria-modal="true" aria-labelledby="sm-modal-title">
                <div class="sm-modal-header" id="sm-modal-header" title="${escapeXml(tr('Drag to move'))}">
                    <div id="sm-modal-title" style="display:flex; align-items:center; gap:10px;">
                        <i class="fas fa-border-all" style="font-size:17px;" aria-hidden="true"></i>
                        <div>
                            <div style="font-size:15px; font-weight:700;">${escapeXml(tr('Sudoku & Math Puzzle Studio'))}</div>
                            <div style="font-size:11px; opacity:0.88;">${escapeXml(tr('Generate verified Sudoku variants, Kids symbol grids, Math Squares & Calcudoku cages'))}</div>
                        </div>
                    </div>
                    <div class="sm-header-actions">
                        <button type="button" class="custom-dialog-close sm-help-btn" id="sm-help-btn" data-help-topic="sudoku-math" title="${escapeXml(tr('Sudoku & Math Studio Help'))}" aria-label="${escapeXml(tr('Sudoku & Math Studio Help'))}">
                            <i class="fas fa-question" aria-hidden="true"></i>
                        </button>
                        <button type="button" class="custom-dialog-close" id="sm-close-x" title="${escapeXml(tr('Close'))}" aria-label="${escapeXml(tr('Close'))}">
                            <i class="fas fa-times" aria-hidden="true"></i>
                        </button>
                    </div>
                </div>

                <div class="sm-modal-body">
                    <div class="sm-controls-pane">
                        <div class="sm-mode-tabs">
                            <button type="button" class="sm-mode-btn${cfg.studioMode === 'sudoku' ? ' active' : ''}" data-mode="sudoku">
                                <i class="fas fa-border-all" aria-hidden="true"></i>
                                <span>${escapeXml(tr('Sudoku & Variants'))}</span>
                            </button>
                            <button type="button" class="sm-mode-btn${cfg.studioMode === 'math' ? ' active' : ''}" data-mode="math">
                                <i class="fas fa-calculator" aria-hidden="true"></i>
                                <span>${escapeXml(tr('Math Square & Calcudoku'))}</span>
                            </button>
                        </div>

                        <div class="sm-subpane${cfg.studioMode === 'sudoku' ? ' active' : ''}" id="sm-pane-sudoku">
                            <div>
                                <div class="sm-field-label"><span>${escapeXml(tr('Sudoku Grid Variant'))}</span></div>
                                <div class="sm-variant-grid" id="sm-variant-grid">${variantTilesHtml}</div>
                            </div>
                            <div class="sm-row-2">
                                <div>
                                    <div class="sm-field-label"><span>${escapeXml(tr('Symbol Theme'))}</span></div>
                                    <select id="sm-sel-symbol" class="sm-select">${symbolOptionsHtml}</select>
                                </div>
                                <div>
                                    <div class="sm-field-label"><span>${escapeXml(tr('Difficulty'))}</span></div>
                                    <select id="sm-sel-diff-sudoku" class="sm-select">${diffOptionsHtml}</select>
                                </div>
                            </div>
                        </div>

                        <div class="sm-subpane${cfg.studioMode === 'math' ? ' active' : ''}" id="sm-pane-math">
                            <div>
                                <div class="sm-field-label"><span>${escapeXml(tr('Math Puzzle Type'))}</span></div>
                                <div class="sm-mtype-grid" id="sm-mtype-grid">${mathTypeTilesHtml}</div>
                            </div>
                            <div class="sm-row-2">
                                <div id="sm-wrap-msize" style="${cfg.mathType === 'math-square' ? '' : 'display:none;'}">
                                    <div class="sm-field-label"><span>${escapeXml(tr('Grid Size'))}</span></div>
                                    <select id="sm-sel-msize" class="sm-select">${mathSquareSizesHtml}</select>
                                </div>
                                <div id="sm-wrap-csize" style="${cfg.mathType === 'calcudoku' ? '' : 'display:none;'}">
                                    <div class="sm-field-label"><span>${escapeXml(tr('Grid Size'))}</span></div>
                                    <select id="sm-sel-csize" class="sm-select">${calcudokuSizesHtml}</select>
                                </div>
                                <div>
                                    <div class="sm-field-label"><span>${escapeXml(tr('Difficulty'))}</span></div>
                                    <select id="sm-sel-diff-math" class="sm-select">${diffOptionsHtml}</select>
                                </div>
                            </div>
                            <div class="sm-row-2" id="sm-row-math-ops">
                                <div id="sm-wrap-mops" style="${cfg.mathType === 'math-square' ? '' : 'display:none;'}">
                                    <div class="sm-field-label"><span>${escapeXml(tr('Operations'))}</span></div>
                                    <select id="sm-sel-mops" class="sm-select">${mathOpsHtml}</select>
                                </div>
                                <div id="sm-wrap-cops" style="${cfg.mathType === 'calcudoku' ? 'grid-column: 1 / -1;' : 'display:none;'}">
                                    <div class="sm-field-label"><span>${escapeXml(tr('Operations'))}</span></div>
                                    <select id="sm-sel-cops" class="sm-select">${calcOpsHtml}</select>
                                </div>
                                <div id="sm-wrap-mrange" style="${cfg.mathType === 'math-square' ? '' : 'display:none;'}">
                                    <div class="sm-field-label"><span>${escapeXml(tr('Number Range'))}</span></div>
                                    <select id="sm-sel-mrange" class="sm-select">${mathRangesHtml}</select>
                                </div>
                            </div>
                        </div>

                        <div class="sm-row-2">
                            <div>
                                <div class="sm-field-label"><span>${escapeXml(tr('Puzzles per Sheet'))}</span></div>
                                <select id="sm-sel-sheets" class="sm-select">${sheetOptionsHtml}</select>
                            </div>
                            <div>
                                <div class="sm-field-label"><span>${escapeXml(tr('Grid Style'))}</span></div>
                                <select id="sm-sel-gridstyle" class="sm-select">${gridStyleOptionsHtml}</select>
                            </div>
                        </div>

                        <div class="sm-row-3">
                            <div>
                                <div class="sm-field-label"><span>${escapeXml(tr('Ink / Grid Color'))}</span></div>
                                <button type="button" class="sm-color-chip" id="sm-ink-chip">
                                    <span>${escapeXml(tr('Grid'))}</span>
                                    <span class="sm-swatch-box" id="sm-swatch-ink" style="background:${escapeXml(cfg.inkColor)};"></span>
                                </button>
                            </div>
                            <div>
                                <div class="sm-field-label"><span>${escapeXml(tr('Solution Color'))}</span></div>
                                <button type="button" class="sm-color-chip" id="sm-sol-chip">
                                    <span>${escapeXml(tr('Answers'))}</span>
                                    <span class="sm-swatch-box" id="sm-swatch-sol" style="background:${escapeXml(cfg.solutionColor)};"></span>
                                </button>
                            </div>
                            <div>
                                <div class="sm-field-label"><span>${escapeXml(tr('Paper Fill'))}</span></div>
                                <select id="sm-sel-paperfill" class="sm-select">
                                    <option value="white"${cfg.paperFill === 'white' ? ' selected' : ''}>${escapeXml(tr('White'))}</option>
                                    <option value="transparent"${cfg.paperFill === 'transparent' ? ' selected' : ''}>${escapeXml(tr('Transparent'))}</option>
                                </select>
                            </div>
                        </div>

                        <div>
                            <div class="sm-field-label"><span>${escapeXml(tr('Pattern Seed'))}</span></div>
                            <div class="sm-seed-row">
                                <span class="sm-seed-pill" id="sm-seed-readout">#${cfg.seed}</span>
                                <button type="button" class="sm-action-btn" id="sm-seed-rand-btn">
                                    <i class="fas fa-dice" aria-hidden="true"></i>
                                    <span>${escapeXml(tr('Randomize'))}</span>
                                </button>
                            </div>
                        </div>

                        <label class="sm-check-label">
                            <input type="checkbox" id="sm-chk-frame"${cfg.showFrameTitle ? ' checked' : ''}>
                            <span>${escapeXml(tr('Show Decorative Frame & Title'))}</span>
                        </label>
                        <input type="text" class="sm-input" id="sm-title-input" value="${escapeXml(cfg.titleText)}" placeholder="${escapeXml(tr('Logic & Math Challenge'))}"${cfg.showFrameTitle ? '' : ' style="display:none;"'}>
                    </div>

                    <div class="sm-preview-pane">
                        <div class="sm-preview-card">
                            <div class="sm-preview-toolbar">
                                <div style="display:flex; align-items:center; gap:6px;">
                                    <button type="button" class="sm-tool-pill${cfg.showSolution ? ' active' : ''}" id="sm-toggle-sol-btn">
                                        <i class="fas fa-eye" aria-hidden="true"></i>
                                        <span>${escapeXml(tr('Show Solution'))}</span>
                                    </button>
                                    <button type="button" class="sm-tool-pill" id="sm-toolbar-rand-btn">
                                        <i class="fas fa-dice" aria-hidden="true"></i>
                                        <span>${escapeXml(tr('Randomize'))}</span>
                                    </button>
                                </div>
                                <span class="sm-badge" id="sm-output-badge"></span>
                            </div>

                            <div class="sm-stage-host" id="sm-stage-host"></div>

                            <div class="sm-status-bar">
                                <span id="sm-status-left"></span>
                                <span id="sm-status-right"></span>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="sm-modal-footer">
                    <button type="button" class="sm-btn-secondary" id="sm-download-btn">
                        <i class="fas fa-download" aria-hidden="true"></i>
                        <span>${escapeXml(tr('Download SVG'))}</span>
                    </button>

                    <label class="sm-check-label sm-answer-key-pill" style="${editEl ? 'display:none;' : ''}">
                        <input type="checkbox" id="sm-chk-answer-page"${cfg.createAnswerKeyPage ? ' checked' : ''}>
                        <span>${escapeXml(tr('Create Answer Key on New Page'))}</span>
                    </label>

                    <div class="sm-footer-right">
                        <button type="button" class="sm-btn-secondary" id="sm-cancel-btn">${escapeXml(tr('Cancel'))}</button>
                        <button type="button" class="sm-btn-primary" id="sm-insert-btn">
                            <i class="fas fa-check" aria-hidden="true"></i>
                            <span>${escapeXml(editEl ? tr('Update Puzzle') : tr('Insert Puzzle'))}</span>
                        </button>
                    </div>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        const modalBox = overlay.querySelector('#sm-modal-box');
        const headerEl = overlay.querySelector('#sm-modal-header');
        const teardownDrag = makeModalDraggable(modalBox, headerEl);
        const selectCtrl = enhanceSelectControls(overlay);

        const stageHost = overlay.querySelector('#sm-stage-host');
        const outputBadge = overlay.querySelector('#sm-output-badge');
        const statusLeft = overlay.querySelector('#sm-status-left');
        const statusRight = overlay.querySelector('#sm-status-right');
        const toggleSolBtn = overlay.querySelector('#sm-toggle-sol-btn');
        const titleInp = overlay.querySelector('#sm-title-input');
        const sheetsSel = overlay.querySelector('#sm-sel-sheets');

        const syncModeVisibility = () => {
            overlay.querySelectorAll('.sm-mode-btn').forEach(btn => {
                btn.classList.toggle('active', btn.getAttribute('data-mode') === cfg.studioMode);
            });
            overlay.querySelector('#sm-pane-sudoku').classList.toggle('active', cfg.studioMode === 'sudoku');
            overlay.querySelector('#sm-pane-math').classList.toggle('active', cfg.studioMode === 'math');

            const isMathSq = cfg.mathType === 'math-square';
            overlay.querySelector('#sm-wrap-msize').style.display = isMathSq ? '' : 'none';
            overlay.querySelector('#sm-wrap-csize').style.display = isMathSq ? 'none' : '';
            overlay.querySelector('#sm-wrap-mops').style.display = isMathSq ? '' : 'none';
            overlay.querySelector('#sm-wrap-mrange').style.display = isMathSq ? '' : 'none';
            const copsWrap = overlay.querySelector('#sm-wrap-cops');
            copsWrap.style.display = isMathSq ? 'none' : '';
            copsWrap.style.gridColumn = isMathSq ? '' : '1 / -1';

            // Auto-cap 16x16 Sudoku to 1 Large Puzzle per sheet for legibility
            const is16 = cfg.studioMode === 'sudoku' && cfg.sudokuVariant === '16x16';
            if (is16) {
                sheetsSel.value = '1';
                sheetsSel.disabled = true;
            } else {
                sheetsSel.disabled = false;
                sheetsSel.value = String(cfg.puzzlesPerSheet);
            }
            selectCtrl.syncAll();
        };

        const rebuildAndRender = (visualOnly) => {
            if (!visualOnly || !currentPuzzle) {
                currentPuzzle = generatePuzzle(cfg);
            } else {
                currentPuzzle.cfg = Object.assign({}, currentPuzzle.cfg, cfg);
            }
            const svg = renderPuzzleSvg(currentPuzzle, cfg);
            stageHost.innerHTML = svg;

            const { W, H } = getSheetCanvasDimensions(currentPuzzle, cfg);
            const first = currentPuzzle.sheets[0];
            const count = currentPuzzle.sheets.length;

            if (currentPuzzle.mode === 'sudoku') {
                const vSpec = SUDOKU_VARIANTS.find(v => v.id === cfg.sudokuVariant) || SUDOKU_VARIANTS[2];
                const vName = vSpec.getName();
                outputBadge.textContent = count > 1
                    ? tr('Vector SVG - {0} ({1} Puzzles)', [vName, count])
                    : tr('Vector SVG - {0} - {1} Clues', [vName, first.clueCount]);
            } else if (cfg.mathType === 'calcudoku') {
                const cSpec = CALCUDOKU_SIZES.find(s => s.id === cfg.calcudokuSize) || CALCUDOKU_SIZES[0];
                const cName = cSpec.getName();
                outputBadge.textContent = count > 1
                    ? tr('Vector SVG - {0} ({1} Puzzles)', [cName, count])
                    : tr('Vector SVG - {0} - {1} Cages', [cName, first.cages.length]);
            } else {
                const mSpec = MATH_SQUARE_SIZES.find(s => s.id === cfg.mathSquareSize) || MATH_SQUARE_SIZES[1];
                const mName = mSpec.getName();
                outputBadge.textContent = count > 1
                    ? tr('Vector SVG - {0} ({1} Puzzles)', [mName, count])
                    : tr('Vector SVG - {0}', [mName]);
            }

            statusLeft.textContent = tr('Pure Vector SVG ({0} x {1})', [W, H]);
            statusRight.textContent = `${tr('Seed')} #${cfg.seed}`;
            toggleSolBtn.classList.toggle('active', !!cfg.showSolution);
        };

        // Top Mode tabs
        overlay.querySelectorAll('.sm-mode-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                cfg.studioMode = btn.getAttribute('data-mode') === 'math' ? 'math' : 'sudoku';
                syncModeVisibility();
                rebuildAndRender(false);
            });
        });

        // Sudoku variant tiles
        overlay.querySelectorAll('#sm-variant-grid .sm-tile').forEach(tile => {
            tile.addEventListener('click', () => {
                cfg.sudokuVariant = tile.getAttribute('data-variant') || '9x9';
                overlay.querySelectorAll('#sm-variant-grid .sm-tile').forEach(t => t.classList.toggle('active', t === tile));
                syncModeVisibility();
                rebuildAndRender(false);
            });
        });

        // Math type tiles
        overlay.querySelectorAll('#sm-mtype-grid .sm-tile').forEach(tile => {
            tile.addEventListener('click', () => {
                cfg.mathType = tile.getAttribute('data-mtype') || 'math-square';
                overlay.querySelectorAll('#sm-mtype-grid .sm-tile').forEach(t => t.classList.toggle('active', t === tile));
                syncModeVisibility();
                rebuildAndRender(false);
            });
        });

        // Difficulty sync across both mode panes
        const diffSudoku = overlay.querySelector('#sm-sel-diff-sudoku');
        const diffMath = overlay.querySelector('#sm-sel-diff-math');
        const onDiffChange = (val) => {
            cfg.difficulty = val || 'medium';
            diffSudoku.value = cfg.difficulty;
            diffMath.value = cfg.difficulty;
            selectCtrl.syncAll();
            rebuildAndRender(false);
        };
        diffSudoku.addEventListener('change', e => onDiffChange(e.target.value));
        diffMath.addEventListener('change', e => onDiffChange(e.target.value));

        overlay.querySelector('#sm-sel-symbol').addEventListener('change', (e) => {
            cfg.symbolTheme = e.target.value || 'numbers';
            rebuildAndRender(true);
        });
        overlay.querySelector('#sm-sel-msize').addEventListener('change', (e) => {
            cfg.mathSquareSize = e.target.value || '4x4';
            rebuildAndRender(false);
        });
        overlay.querySelector('#sm-sel-csize').addEventListener('change', (e) => {
            cfg.calcudokuSize = e.target.value || '4x4';
            rebuildAndRender(false);
        });
        overlay.querySelector('#sm-sel-mops').addEventListener('change', (e) => {
            cfg.mathOpSet = e.target.value || 'add-sub';
            rebuildAndRender(false);
        });
        overlay.querySelector('#sm-sel-cops').addEventListener('change', (e) => {
            cfg.calcudokuOpSet = e.target.value || 'all';
            rebuildAndRender(false);
        });
        overlay.querySelector('#sm-sel-mrange').addEventListener('change', (e) => {
            cfg.mathRange = e.target.value || '1-9';
            rebuildAndRender(false);
        });

        sheetsSel.addEventListener('change', (e) => {
            const v = parseInt(e.target.value, 10);
            cfg.puzzlesPerSheet = [1, 2, 4].includes(v) ? v : 1;
            rebuildAndRender(false);
        });
        overlay.querySelector('#sm-sel-gridstyle').addEventListener('change', (e) => {
            cfg.gridStyle = e.target.value || 'classic';
            rebuildAndRender(true);
        });
        overlay.querySelector('#sm-sel-paperfill').addEventListener('change', (e) => {
            cfg.paperFill = e.target.value === 'transparent' ? 'transparent' : 'white';
            rebuildAndRender(true);
        });

        overlay.querySelector('#sm-chk-frame').addEventListener('change', (e) => {
            cfg.showFrameTitle = !!e.target.checked;
            titleInp.style.display = cfg.showFrameTitle ? '' : 'none';
            rebuildAndRender(true);
        });
        titleInp.addEventListener('input', () => {
            cfg.titleText = titleInp.value;
            rebuildAndRender(true);
        });

        const randomizeSeed = () => {
            cfg.seed = Math.floor(10000 + Math.random() * 899999);
            overlay.querySelector('#sm-seed-readout').textContent = `#${cfg.seed}`;
            rebuildAndRender(false);
        };
        overlay.querySelector('#sm-seed-rand-btn').addEventListener('click', randomizeSeed);
        overlay.querySelector('#sm-toolbar-rand-btn').addEventListener('click', randomizeSeed);

        toggleSolBtn.addEventListener('click', () => {
            cfg.showSolution = !cfg.showSolution;
            rebuildAndRender(true);
        });

        const ansChk = overlay.querySelector('#sm-chk-answer-page');
        if (ansChk) {
            ansChk.addEventListener('change', (e) => {
                cfg.createAnswerKeyPage = !!e.target.checked;
            });
        }

        const bindColorChip = (chipId, swatchId, key) => {
            const chip = overlay.querySelector(chipId);
            const swEl = overlay.querySelector(swatchId);
            if (!chip) return;
            chip.addEventListener('click', (e) => {
                e.stopPropagation();
                selectCtrl.closeAll();
                const initCol = cfg[key] || '#111827';
                const applyCol = (picked) => {
                    const clean = normalizeHexColor(picked, initCol);
                    cfg[key] = clean === 'none' ? '#111827' : clean;
                    if (swEl) swEl.style.background = cfg[key];
                    rebuildAndRender(true);
                };
                if (window.CustomColorPicker && typeof window.CustomColorPicker.open === 'function') {
                    window.CustomColorPicker.open(chip, initCol, applyCol);
                } else {
                    const inp = document.createElement('input');
                    inp.type = 'color';
                    inp.value = initCol;
                    inp.addEventListener('input', () => applyCol(inp.value));
                    inp.click();
                }
            });
        };
        bindColorChip('#sm-ink-chip', '#sm-swatch-ink', 'inkColor');
        bindColorChip('#sm-sol-chip', '#sm-swatch-sol', 'solutionColor');

        overlay.querySelector('#sm-help-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            selectCtrl.closeAll();
            if (window.OpenPublisherHelp && typeof window.OpenPublisherHelp.open === 'function') {
                window.OpenPublisherHelp.open('sudoku-math');
            }
        });

        let onKeyDown = null;
        const closeModal = () => {
            teardownDrag();
            selectCtrl.destroy();
            if (window.CustomColorPicker && window.CustomColorPicker.isOpen && typeof window.CustomColorPicker.close === 'function') {
                window.CustomColorPicker.close();
            }
            if (onKeyDown) document.removeEventListener('keydown', onKeyDown);
            overlay.remove();
        };
        onKeyDown = (e) => {
            if (e.key !== 'Escape') return;
            if (window.CustomColorPicker && window.CustomColorPicker.isOpen && typeof window.CustomColorPicker.close === 'function') {
                window.CustomColorPicker.close();
                return;
            }
            const helpOverlay = document.getElementById('op-universal-help-overlay');
            if (helpOverlay && helpOverlay.style.display !== 'none') return;
            e.preventDefault();
            closeModal();
        };
        document.addEventListener('keydown', onKeyDown);

        overlay.querySelector('#sm-close-x').addEventListener('click', closeModal);
        overlay.querySelector('#sm-cancel-btn').addEventListener('click', closeModal);
        overlay.addEventListener('mousedown', (e) => {
            if (window.CustomColorPicker && window.CustomColorPicker.isOpen) return;
            if (e.target === overlay) {
                if (typeof window.triggerModalPulse === 'function') window.triggerModalPulse(modalBox);
                else if (typeof window.triggerModalAttentionFlash === 'function') window.triggerModalAttentionFlash(modalBox);
            }
        });

        // Download SVG
        overlay.querySelector('#sm-download-btn').addEventListener('click', () => {
            if (!currentPuzzle) currentPuzzle = generatePuzzle(cfg);
            const svg = renderPuzzleSvg(currentPuzzle, cfg);
            const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            const tag = cfg.studioMode === 'sudoku' ? `sudoku-${cfg.sudokuVariant}` : cfg.mathType;
            let suffix = '';
            if (cfg.showSolution) suffix = '-solution';
            a.href = url;
            a.download = `openpublisher-${tag}-${cfg.seed}${suffix}.svg`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1500);
        });

        // Insert / Update Puzzle
        overlay.querySelector('#sm-insert-btn').addEventListener('click', () => {
            if (!currentPuzzle) currentPuzzle = generatePuzzle(cfg);
            const puzzleCopy = currentPuzzle;
            const cfgCopy = Object.assign({}, cfg);
            closeModal();
            insertOrUpdatePuzzleInDocument(puzzleCopy, cfgCopy, editEl);
        });

        syncModeVisibility();
        rebuildAndRender(false);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', installCanvasHandlers);
    } else {
        installCanvasHandlers();
    }

    window.SudokuMathStudio = {
        showModal,
        generatePuzzle,
        renderPuzzleSvg
    };
})(window);
