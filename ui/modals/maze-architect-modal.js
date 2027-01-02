// OpenPublisher - Parametric Maze Architect Studio (v5.34.5)
// 100% offline pure-vector SVG maze generator & solver across 14 topologies/shapes:
//   - 4 True Mathematical Topologies: Classic Grid, Circular Polar, Hex Honeycomb, Triangular Delta
//   - 10 Connected Shaped Silhouettes: Heart, 5-Point Star, Diamond, Pine Tree, Castle Tower,
//     Space Rocket, Royal Crown, Playful Cat, Butterfly, Cozy House
//   - 3 Carving Engines (Recursive Backtracker, Growing Tree, Randomized Prim's), 5 Difficulty Presets,
//     exact BFS longest-perimeter solver, 12 Start->Finish vector badge pairs, 4 Wall Styles,
//     1-click Answer Key on New Page, Download SVG, .opub persistence & double-click re-editing.

(function (window) {
    'use strict';

    const OVERLAY_ID = 'op-maze-architect-modal';

    function tr(str, params) {
        if (window.OPI18n && typeof window.OPI18n.t === 'function') {
            return window.OPI18n.t(str, params);
        }
        if (typeof window.t === 'function') {
            return window.t(str, params);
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

    function encodeSvgDataUri(svg) {
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }

    // =========================================================================
    // 1. CATALOG DEFINITIONS (14 SHAPES, 3 ALGORITHMS, 5 DIFFICULTIES, 12 THEMES, 4 WALLS)
    // =========================================================================
    const SHAPE_CATEGORIES = [
        { id: 'all', getName: () => tr('All') },
        { id: 'classic', getName: () => tr('Classic Grids') },
        { id: 'shaped', getName: () => tr('Shaped Mazes') }
    ];

    const MAZE_SHAPES = [
        // 4 True Mathematical Topologies
        { id: 'rectangular', category: 'classic', getName: () => tr('Classic Grid'), icon: 'fa-border-all' },
        { id: 'circular', category: 'classic', getName: () => tr('Circular Polar'), icon: 'fa-bullseye' },
        { id: 'hexagonal', category: 'classic', getName: () => tr('Hex Honeycomb'), icon: 'fa-cubes' },
        { id: 'triangular', category: 'classic', getName: () => tr('Triangular Delta'), icon: 'fa-play' },
        // 10 Shaped Silhouette Masks
        { id: 'mask-heart', category: 'shaped', getName: () => tr('Heart'), icon: 'fa-heart' },
        { id: 'mask-star', category: 'shaped', getName: () => tr('5-Point Star'), icon: 'fa-star' },
        { id: 'mask-diamond', category: 'shaped', getName: () => tr('Diamond'), icon: 'fa-gem' },
        { id: 'mask-tree', category: 'shaped', getName: () => tr('Pine Tree'), icon: 'fa-tree' },
        { id: 'mask-castle', category: 'shaped', getName: () => tr('Castle Tower'), icon: 'fa-chess-rook' },
        { id: 'mask-rocket', category: 'shaped', getName: () => tr('Space Rocket'), icon: 'fa-rocket' },
        { id: 'mask-crown', category: 'shaped', getName: () => tr('Royal Crown'), icon: 'fa-crown' },
        { id: 'mask-cat', category: 'shaped', getName: () => tr('Playful Cat'), icon: 'fa-cat' },
        { id: 'mask-butterfly', category: 'shaped', getName: () => tr('Butterfly'), icon: 'fa-spa' },
        { id: 'mask-house', category: 'shaped', getName: () => tr('Cozy House'), icon: 'fa-home' }
    ];

    const CARVING_ALGORITHMS = [
        { id: 'backtracker', getName: () => tr('Winding Corridors') },
        { id: 'growing-tree', getName: () => tr('Branching Labyrinth') },
        { id: 'prims', getName: () => tr('Tricky Dead-Ends') }
    ];

    const DIFFICULTY_LEVELS = [
        { id: 'easy', getName: () => tr('Kids Easy') },
        { id: 'medium', getName: () => tr('Medium') },
        { id: 'challenging', getName: () => tr('Challenging') },
        { id: 'expert', getName: () => tr('Expert') },
        { id: 'master', getName: () => tr('Master') }
    ];

    const THEME_PAIRS = [
        { id: 'arrows', getName: () => tr('Start & Finish Arrows') },
        { id: 'mouse-cheese', getName: () => tr('Mouse -> Cheese') },
        { id: 'bee-flower', getName: () => tr('Bee -> Flower') },
        { id: 'rocket-planet', getName: () => tr('Rocket -> Planet') },
        { id: 'pirate-treasure', getName: () => tr('Pirate -> Treasure') },
        { id: 'knight-castle', getName: () => tr('Knight -> Castle') },
        { id: 'puppy-bone', getName: () => tr('Puppy -> Bone') },
        { id: 'bunny-carrot', getName: () => tr('Bunny -> Carrot') },
        { id: 'explorer-star', getName: () => tr('Explorer -> Star') },
        { id: 'car-flag', getName: () => tr('Car -> Finish Flag') },
        { id: 'owl-moon', getName: () => tr('Owl -> Moon') },
        { id: 'none', getName: () => tr('Clean Openings Only') }
    ];

    const WALL_STYLES = [
        { id: 'square', getName: () => tr('Crisp Square') },
        { id: 'rounded', getName: () => tr('Smooth Rounded') },
        { id: 'double', getName: () => tr('Architectural Double') },
        { id: 'thick-kids', getName: () => tr('Bold Kids Paths') }
    ];

    function normalizeConfig(raw) {
        const c = raw || {};
        return {
            shapeId: MAZE_SHAPES.some(s => s.id === c.shapeId) ? c.shapeId : 'rectangular',
            algorithm: CARVING_ALGORITHMS.some(a => a.id === c.algorithm) ? c.algorithm : 'backtracker',
            difficulty: DIFFICULTY_LEVELS.some(d => d.id === c.difficulty) ? c.difficulty : 'medium',
            densityOffset: Math.round(clamp(c.densityOffset != null ? c.densityOffset : 3, 1, 5)),
            themePair: THEME_PAIRS.some(t => t.id === c.themePair) ? c.themePair : 'arrows',
            wallStyle: WALL_STYLES.some(w => w.id === c.wallStyle) ? c.wallStyle : 'rounded',
            wallThickness: Number(clamp(c.wallThickness != null ? c.wallThickness : 2.6, 1.5, 6.0).toFixed(1)),
            wallColor: normalizeHexColor(c.wallColor, '#111827'),
            solutionColor: normalizeHexColor(c.solutionColor, '#e11d48'),
            paperFill: c.paperFill === 'transparent' ? 'transparent' : 'white',
            seed: Math.max(1, Math.min(999999, parseInt(c.seed, 10) || 73921)),
            showFrameTitle: c.showFrameTitle != null ? !!c.showFrameTitle : false,
            titleText: c.titleText != null ? String(c.titleText) : 'Can You Solve the Maze?',
            showSolution: !!c.showSolution,
            createAnswerKeyPage: c.createAnswerKeyPage != null ? !!c.createAnswerKeyPage : true
        };
    }

    // =========================================================================
    // 2. SHAPED SILHOUETTE MASKS & LARGEST CONNECTED-COMPONENT FILTER
    // =========================================================================
    function pointInPoly(px, py, poly) {
        let inside = false;
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
            const xi = poly[i][0], yi = poly[i][1];
            const xj = poly[j][0], yj = poly[j][1];
            const intersect = ((yi > py) !== (yj > py)) &&
                (px < (xj - xi) * (py - yi) / ((yj - yi) || 1e-9) + xi);
            if (intersect) inside = !inside;
        }
        return inside;
    }

    const STAR_5_POLY = (() => {
        const pts = [];
        for (let i = 0; i < 10; i++) {
            const r = (i % 2 === 0) ? 0.98 : 0.48;
            const a = -Math.PI / 2 + (i * Math.PI) / 5;
            pts.push([Math.cos(a) * r, Math.sin(a) * r + 0.04]);
        }
        return pts;
    })();

    const ROCKET_POLY = [
        [0, -0.96],
        [0.32, -0.34],
        [0.34, -0.14],
        [0.96, 0.36],
        [0.96, 0.54],
        [0.34, 0.48],
        [0.26, 0.48],
        [0, 0.96],
        [-0.26, 0.48],
        [-0.34, 0.48],
        [-0.96, 0.54],
        [-0.96, 0.36],
        [-0.34, -0.14],
        [-0.32, -0.34]
    ];

    const BUTTERFLY_WING_POLY = [
        [0.10, -0.26],
        [0.58, -0.94],
        [0.98, -0.78],
        [0.94, -0.12],
        [0.40, 0.06],
        [0.82, 0.28],
        [0.70, 0.86],
        [0.24, 0.78],
        [0.10, 0.42]
    ];

    function testSilhouettePoint(shapeId, nx, ny) {
        if (shapeId === 'mask-heart') {
            const x = nx * 1.18;
            const y = -ny * 1.18 + 0.18;
            const a = x * x + y * y - 1;
            return (a * a * a - x * x * y * y * y) <= 0;
        }
        if (shapeId === 'mask-star') {
            return pointInPoly(nx, ny, STAR_5_POLY);
        }
        if (shapeId === 'mask-diamond') {
            return (Math.abs(nx) + Math.abs(ny)) <= 0.98;
        }
        if (shapeId === 'mask-tree') {
            // 3 wide overlapping evergreen tiers + trunk
            const inTop = ny >= -0.94 && ny <= -0.26 && Math.abs(nx) <= ((ny + 0.98) / 0.72) * 0.56;
            const inMid = ny >= -0.36 && ny <= 0.24 && Math.abs(nx) <= (0.20 + ((ny + 0.36) / 0.60) * 0.56);
            const inBot = ny >= 0.12 && ny <= 0.70 && Math.abs(nx) <= (0.30 + ((ny - 0.12) / 0.58) * 0.64);
            const inTrunk = ny >= 0.64 && ny <= 0.96 && Math.abs(nx) <= 0.24;
            return inTop || inMid || inBot || inTrunk;
        }
        if (shapeId === 'mask-castle') {
            // Main fortress curtain wall, left/right towers, tall central keep & battlements
            const mainBody = Math.abs(nx) <= 0.88 && ny >= -0.22 && ny <= 0.92;
            const leftTower = nx >= -0.90 && nx <= -0.44 && ny >= -0.78 && ny <= 0.92;
            const rightTower = nx >= 0.44 && nx <= 0.90 && ny >= -0.78 && ny <= 0.92;
            const keep = Math.abs(nx) <= 0.30 && ny >= -0.92 && ny <= 0.92;
            return mainBody || leftTower || rightTower || keep;
        }
        if (shapeId === 'mask-rocket') {
            // Pointed delta-wing Space Rocket with sleek fuselage, angular swept wings & exhaust flame
            return pointInPoly(nx, ny, ROCKET_POLY);
        }
        if (shapeId === 'mask-crown') {
            // Wide royal headband + 3 bold flaring crown spires
            const inBand = Math.abs(nx) <= 0.88 && ny >= 0.20 && ny <= 0.84;
            const centerSpire = ny >= -0.86 && ny <= 0.28 && Math.abs(nx) <= (0.10 + ((ny + 0.86) / 1.14) * 0.34);
            const leftSpire = ny >= -0.74 && ny <= 0.28 &&
                nx >= (-0.94 + (0.28 - ny) * 0.06) &&
                nx <= (-0.82 + ((ny + 0.74) / 1.02) * 0.54);
            const rightSpire = ny >= -0.74 && ny <= 0.28 &&
                nx <= (0.94 - (0.28 - ny) * 0.06) &&
                nx >= (0.82 - ((ny + 0.74) / 1.02) * 0.54);
            return inBand || centerSpire || leftSpire || rightSpire;
        }
        if (shapeId === 'mask-cat') {
            // Plump cat head, pointed ears, sitting body & curved tail
            const inHead = Math.hypot(nx, ny + 0.28) <= 0.48;
            const earL = pointInPoly(nx, ny, [[-0.46, -0.46], [-0.40, -0.95], [-0.06, -0.64]]);
            const earR = pointInPoly(nx, ny, [[0.46, -0.46], [0.40, -0.95], [0.06, -0.64]]);
            const inBody = ((nx * nx) / (0.52 * 0.52) + ((ny - 0.44) * (ny - 0.44)) / (0.50 * 0.50)) <= 1;
            const inTail = ((nx - 0.56) * (nx - 0.56)) / (0.30 * 0.30) + ((ny - 0.42) * (ny - 0.42)) / (0.36 * 0.36) <= 1 && nx >= 0.30;
            return inHead || earL || earR || inBody || inTail;
        }
        if (shapeId === 'mask-butterfly') {
            // Symmetrical sweeping forewings & smaller hindwings with top/bottom V-notches, waist pinch & slim central body
            const ax = Math.abs(nx);
            const inBody = ax <= 0.14 && ny >= -0.44 && ny <= 0.56;
            return inBody || pointInPoly(ax, ny, BUTTERFLY_WING_POLY);
        }
        if (shapeId === 'mask-house') {
            // Gabled roof + chimney + cozy house walls
            const inWalls = Math.abs(nx) <= 0.76 && ny >= -0.08 && ny <= 0.92;
            const inRoof = ny >= -0.92 && ny <= -0.02 && Math.abs(nx) <= ((ny + 0.94) / 0.92) * 0.96;
            const inChimney = nx >= 0.34 && nx <= 0.64 && ny >= -0.82 && ny <= -0.15;
            return inWalls || inRoof || inChimney;
        }
        return true;
    }

    function buildLargestConnectedMask(shapeId, rows, cols) {
        const raw = Array.from({ length: rows }, () => new Array(cols).fill(false));
        for (let r = 0; r < rows; r++) {
            const ny = ((r + 0.5) / rows) * 2 - 1;
            for (let c = 0; c < cols; c++) {
                const nx = ((c + 0.5) / cols) * 2 - 1;
                if (shapeId === 'rectangular') {
                    raw[r][c] = true;
                } else {
                    raw[r][c] = testSilhouettePoint(shapeId, nx, ny);
                }
            }
        }

        // Keep strictly the largest 4-connected component so 100% of cells are mutually reachable
        const seen = Array.from({ length: rows }, () => new Array(cols).fill(false));
        let bestComp = [];
        const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];

        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                if (!raw[r][c] || seen[r][c]) continue;
                const comp = [];
                const q = [[r, c]];
                seen[r][c] = true;
                for (let head = 0; head < q.length; head++) {
                    const [cr, cc] = q[head];
                    comp.push([cr, cc]);
                    for (const [dr, dc] of dirs) {
                        const nr = cr + dr, nc = cc + dc;
                        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && raw[nr][nc] && !seen[nr][nc]) {
                            seen[nr][nc] = true;
                            q.push([nr, nc]);
                        }
                    }
                }
                if (comp.length > bestComp.length) bestComp = comp;
            }
        }

        const clean = Array.from({ length: rows }, () => new Array(cols).fill(false));
        for (const [r, c] of bestComp) clean[r][c] = true;
        return clean;
    }

    // =========================================================================
    // 3. TOPOLOGY GRAPH BUILDERS (ORTHOGONAL/MASKED, POLAR, HEX, TRIANGULAR)
    // =========================================================================
    function resolveDimensions(cfg) {
        const diffIdx = Math.max(0, DIFFICULTY_LEVELS.findIndex(d => d.id === cfg.difficulty)); // 0..4
        const densDelta = cfg.densityOffset - 3; // -2..+2

        if (cfg.shapeId === 'rectangular') {
            const bases = [8, 12, 16, 21, 27];
            const n = Math.max(5, Math.min(34, bases[diffIdx] + densDelta * 2));
            return { rows: n, cols: n };
        }
        if (cfg.shapeId.startsWith('mask-')) {
            const bases = [15, 19, 23, 27, 32];
            const n = Math.max(13, Math.min(36, bases[diffIdx] + densDelta * 2));
            return { rows: n, cols: n };
        }
        if (cfg.shapeId === 'circular') {
            const ringBases = [4, 6, 8, 10, 13];
            const rings = Math.max(3, Math.min(16, ringBases[diffIdx] + densDelta));
            const baseSectors = diffIdx === 0 ? 6 : (diffIdx >= 3 ? 10 : 8);
            return { rings, baseSectors };
        }
        if (cfg.shapeId === 'hexagonal') {
            const radBases = [3, 5, 7, 9, 11];
            const hexRadius = Math.max(2, Math.min(13, radBases[diffIdx] + densDelta));
            return { hexRadius };
        }
        if (cfg.shapeId === 'triangular') {
            const triBases = [7, 10, 13, 16, 20];
            const triRows = Math.max(5, Math.min(24, triBases[diffIdx] + densDelta));
            return { triRows };
        }
        return { rows: 12, cols: 12 };
    }

    function buildOrthogonalGraph(cfg, cx, cy, maxR) {
        const { rows, cols } = resolveDimensions(cfg);
        const mask = buildLargestConnectedMask(cfg.shapeId, rows, cols);

        // Compute tight active bounding box so masked silhouettes fill the stage generously
        let minR = rows, maxRow = -1, minC = cols, maxCol = -1;
        for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
                if (mask[r][c]) {
                    if (r < minR) minR = r;
                    if (r > maxRow) maxRow = r;
                    if (c < minC) minC = c;
                    if (c > maxCol) maxCol = c;
                }
            }
        }
        const actRows = Math.max(1, maxRow - minR + 1);
        const actCols = Math.max(1, maxCol - minC + 1);
        const cellSize = (maxR * 1.92) / Math.max(actRows, actCols);
        const originX = cx - (actCols * cellSize) * 0.5;
        const originY = cy - (actRows * cellSize) * 0.5;

        const cellIdAt = Array.from({ length: rows }, () => new Array(cols).fill(-1));
        const cells = [];
        for (let r = minR; r <= maxRow; r++) {
            for (let c = minC; c <= maxCol; c++) {
                if (!mask[r][c]) continue;
                const id = cells.length;
                cellIdAt[r][c] = id;
                cells.push({
                    id,
                    r,
                    c,
                    cx: originX + (c - minC + 0.5) * cellSize,
                    cy: originY + (r - minR + 0.5) * cellSize
                });
            }
        }

        const walls = [];
        const adj = Array.from({ length: cells.length }, () => []);

        const addWall = (cellA, cellB, x1, y1, x2, y2, normalAngle) => {
            const wid = walls.length;
            walls.push({
                id: wid,
                cellA,
                cellB,
                kind: 'line',
                x1, y1, x2, y2,
                midX: (x1 + x2) * 0.5,
                midY: (y1 + y2) * 0.5,
                normalAngle,
                open: false
            });
            if (cellB >= 0) {
                adj[cellA].push({ to: cellB, wallId: wid });
                adj[cellB].push({ to: cellA, wallId: wid });
            }
        };

        for (const cell of cells) {
            const { id, r, c } = cell;
            const xL = originX + (c - minC) * cellSize;
            const xR = xL + cellSize;
            const yT = originY + (r - minR) * cellSize;
            const yB = yT + cellSize;

            // Top wall
            const topNb = (r > 0) ? cellIdAt[r - 1][c] : -1;
            if (topNb === -1) addWall(id, -1, xL, yT, xR, yT, -Math.PI / 2);
            // Left wall
            const leftNb = (c > 0) ? cellIdAt[r][c - 1] : -1;
            if (leftNb === -1) addWall(id, -1, xL, yT, xL, yB, Math.PI);
            // Right wall (interior shared if rightNb >= 0, else exterior)
            const rightNb = (c + 1 < cols) ? cellIdAt[r][c + 1] : -1;
            addWall(id, rightNb, xR, yT, xR, yB, 0);
            // Bottom wall (interior shared if botNb >= 0, else exterior)
            const botNb = (r + 1 < rows) ? cellIdAt[r + 1][c] : -1;
            addWall(id, botNb, xL, yB, xR, yB, Math.PI / 2);
        }

        return { topology: 'orthogonal', cells, walls, adj, corridorSize: cellSize, cx, cy, maxR };
    }

    function buildCircularPolarGraph(cfg, cx, cy, maxR) {
        const { rings, baseSectors } = resolveDimensions(cfg);
        const radiusOuter = maxR * 0.95;
        const rHub = Math.max(24, radiusOuter * 0.16);
        const dr = (radiusOuter - rHub) / rings;

        const sectors = new Array(rings);
        sectors[0] = baseSectors;
        for (let k = 1; k < rings; k++) {
            const rMid = rHub + (k + 0.5) * dr;
            const arcW = (Math.PI * 2 * rMid) / sectors[k - 1];
            sectors[k] = (arcW > dr * 1.75) ? sectors[k - 1] * 2 : sectors[k - 1];
        }

        const cells = [];
        const ringCellIds = Array.from({ length: rings }, () => []);
        for (let k = 0; k < rings; k++) {
            const sc = sectors[k];
            const dA = (Math.PI * 2) / sc;
            const rMid = rHub + (k + 0.5) * dr;
            for (let s = 0; s < sc; s++) {
                const aMid = -Math.PI / 2 + (s + 0.5) * dA;
                const id = cells.length;
                ringCellIds[k].push(id);
                cells.push({
                    id,
                    ring: k,
                    sector: s,
                    sectorCount: sc,
                    rMid,
                    aMid,
                    cx: cx + Math.cos(aMid) * rMid,
                    cy: cy + Math.sin(aMid) * rMid
                });
            }
        }

        const walls = [];
        const adj = Array.from({ length: cells.length }, () => []);

        const addLineWall = (cellA, cellB, x1, y1, x2, y2, normalAngle) => {
            const wid = walls.length;
            walls.push({
                id: wid, cellA, cellB, kind: 'line',
                x1, y1, x2, y2,
                midX: (x1 + x2) * 0.5, midY: (y1 + y2) * 0.5,
                normalAngle, open: false
            });
            if (cellB >= 0) {
                adj[cellA].push({ to: cellB, wallId: wid });
                adj[cellB].push({ to: cellA, wallId: wid });
            }
        };

        const addArcWall = (cellA, cellB, radius, a0, a1, normalAngle, tag) => {
            const wid = walls.length;
            const aMid = (a0 + a1) * 0.5;
            walls.push({
                id: wid, cellA, cellB, kind: 'arc',
                cx, cy, radius, a0, a1,
                x1: cx + Math.cos(a0) * radius,
                y1: cy + Math.sin(a0) * radius,
                x2: cx + Math.cos(a1) * radius,
                y2: cy + Math.sin(a1) * radius,
                midX: cx + Math.cos(aMid) * radius,
                midY: cy + Math.sin(aMid) * radius,
                normalAngle,
                tag: tag || '',
                open: false
            });
            if (cellB >= 0) {
                adj[cellA].push({ to: cellB, wallId: wid });
                adj[cellB].push({ to: cellA, wallId: wid });
            }
        };

        for (let k = 0; k < rings; k++) {
            const sc = sectors[k];
            const dA = (Math.PI * 2) / sc;
            const rIn = rHub + k * dr;
            const rOut = rIn + dr;

            for (let s = 0; s < sc; s++) {
                const cellId = ringCellIds[k][s];
                const nextCellId = ringCellIds[k][(s + 1) % sc];
                const a0 = -Math.PI / 2 + s * dA;
                const a1 = a0 + dA;
                const aMid = (a0 + a1) * 0.5;

                // Radial spoke wall between s and s + 1
                addLineWall(
                    cellId,
                    nextCellId,
                    cx + Math.cos(a1) * rIn,
                    cy + Math.sin(a1) * rIn,
                    cx + Math.cos(a1) * rOut,
                    cy + Math.sin(a1) * rOut,
                    a1 + Math.PI / 2
                );

                // Inner hub wall for ring 0
                if (k === 0) {
                    addArcWall(cellId, -1, rHub, a0, a1, aMid + Math.PI, 'hub');
                } else {
                    // Shared concentric arc wall with ring k - 1
                    const parentSector = (sectors[k] === sectors[k - 1] * 2) ? Math.floor(s / 2) : s;
                    const parentId = ringCellIds[k - 1][parentSector];
                    addArcWall(parentId, cellId, rIn, a0, a1, aMid, '');
                }

                // Outer perimeter arc wall for outermost ring
                if (k === rings - 1) {
                    addArcWall(cellId, -1, rOut, a0, a1, aMid, 'outer');
                }
            }
        }

        return { topology: 'circular', cells, walls, adj, corridorSize: dr, cx, cy, maxR, rHub, radiusOuter };
    }

    function buildHexHoneycombGraph(cfg, cx, cy, maxR) {
        const { hexRadius } = resolveDimensions(cfg);
        const R = hexRadius;
        // Pointy-top hex width = sqrt(3)*s, total span across 2*R+1 hexes = sqrt(3)*s*(2*R + 1)
        const side = (maxR * 1.90) / (Math.sqrt(3) * (2 * R + 1));
        const SQ3 = Math.sqrt(3);

        const keyOf = (q, r) => `${q},${r}`;
        const idMap = new Map();
        const cells = [];

        for (let r = -R; r <= R; r++) {
            const qMin = Math.max(-R, -r - R);
            const qMax = Math.min(R, -r + R);
            for (let q = qMin; q <= qMax; q++) {
                const id = cells.length;
                idMap.set(keyOf(q, r), id);
                cells.push({
                    id,
                    q,
                    r,
                    cx: cx + side * SQ3 * (q + r * 0.5),
                    cy: cy + side * 1.5 * r
                });
            }
        }

        const walls = [];
        const adj = Array.from({ length: cells.length }, () => []);
        // Clockwise edge directions matching vertices v[e] -> v[(e+1)%6] where v[k] is at angle -PI/2 + k*PI/3
        const hexNeighbors = [
            { dq: 1, dr: -1, norm: -Math.PI / 3 },    // e=0: NE
            { dq: 1, dr: 0, norm: 0 },                // e=1: E
            { dq: 0, dr: 1, norm: Math.PI / 3 },      // e=2: SE
            { dq: -1, dr: 1, norm: (2 * Math.PI) / 3 }, // e=3: SW
            { dq: -1, dr: 0, norm: Math.PI },         // e=4: W
            { dq: 0, dr: -1, norm: -(2 * Math.PI) / 3 } // e=5: NW
        ];

        for (const cell of cells) {
            const verts = [];
            for (let k = 0; k < 6; k++) {
                const ang = -Math.PI / 2 + (k * Math.PI) / 3;
                verts.push([cell.cx + Math.cos(ang) * side, cell.cy + Math.sin(ang) * side]);
            }

            for (let e = 0; e < 6; e++) {
                const dir = hexNeighbors[e];
                const nbKey = keyOf(cell.q + dir.dq, cell.r + dir.dr);
                const nbId = idMap.has(nbKey) ? idMap.get(nbKey) : -1;
                if (nbId >= 0 && nbId < cell.id) continue; // already added from lower-id cell

                const p1 = verts[e];
                const p2 = verts[(e + 1) % 6];
                const wid = walls.length;
                walls.push({
                    id: wid,
                    cellA: cell.id,
                    cellB: nbId,
                    kind: 'line',
                    x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1],
                    midX: (p1[0] + p2[0]) * 0.5,
                    midY: (p1[1] + p2[1]) * 0.5,
                    normalAngle: dir.norm,
                    open: false
                });
                if (nbId >= 0) {
                    adj[cell.id].push({ to: nbId, wallId: wid });
                    adj[nbId].push({ to: cell.id, wallId: wid });
                }
            }
        }

        return { topology: 'hexagonal', cells, walls, adj, corridorSize: side * 1.5, cx, cy, maxR };
    }

    function buildTriangularDeltaGraph(cfg, cx, cy, maxR) {
        const { triRows } = resolveDimensions(cfg);
        const N = triRows;
        const side = (maxR * 1.94) / N;
        const rowH = (side * Math.sqrt(3)) / 2;
        const totalH = N * rowH;
        const topY = cy - totalH * 0.48;

        const idAt = Array.from({ length: N }, (_, r) => new Array(2 * r + 1).fill(-1));
        const cells = [];

        for (let r = 0; r < N; r++) {
            const yT = topY + r * rowH;
            const yB = yT + rowH;
            for (let c = 0; c <= 2 * r; c++) {
                const id = cells.length;
                idAt[r][c] = id;
                const isUp = (c % 2 === 0);
                const k = Math.floor(c / 2);
                if (isUp) {
                    const ax = cx + (k - r * 0.5) * side;
                    const blx = ax - side * 0.5;
                    const brx = ax + side * 0.5;
                    cells.push({
                        id, r, c, isUp: true,
                        verts: [[ax, yT], [blx, yB], [brx, yB]], // A, BL, BR
                        cx: ax,
                        cy: yT + rowH * (2 / 3)
                    });
                } else {
                    const tlx = cx + (k - r * 0.5) * side;
                    const trx = tlx + side;
                    const bx = tlx + side * 0.5;
                    cells.push({
                        id, r, c, isUp: false,
                        verts: [[tlx, yT], [trx, yT], [bx, yB]], // TL, TR, B
                        cx: bx,
                        cy: yT + rowH * (1 / 3)
                    });
                }
            }
        }

        const walls = [];
        const adj = Array.from({ length: cells.length }, () => []);
        const addedPairs = new Set();

        const addTriWall = (cellA, cellB, p1, p2, normalAngle) => {
            if (cellB >= 0) {
                const lo = Math.min(cellA, cellB), hi = Math.max(cellA, cellB);
                const key = `${lo}:${hi}`;
                if (addedPairs.has(key)) return;
                addedPairs.add(key);
            }
            const wid = walls.length;
            walls.push({
                id: wid,
                cellA,
                cellB,
                kind: 'line',
                x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1],
                midX: (p1[0] + p2[0]) * 0.5,
                midY: (p1[1] + p2[1]) * 0.5,
                normalAngle,
                open: false
            });
            if (cellB >= 0) {
                adj[cellA].push({ to: cellB, wallId: wid });
                adj[cellB].push({ to: cellA, wallId: wid });
            }
        };

        for (const cell of cells) {
            const { id, r, c, isUp, verts } = cell;
            if (isUp) {
                const [A, BL, BR] = verts;
                // Left slant (A -> BL): outward normal is -150 deg (-5*PI/6)
                const leftNb = (c > 0) ? idAt[r][c - 1] : -1;
                addTriWall(id, leftNb, A, BL, -(5 * Math.PI) / 6);
                // Right slant (A -> BR): outward normal is -30 deg (-PI/6)
                const rightNb = (c < 2 * r) ? idAt[r][c + 1] : -1;
                addTriWall(id, rightNb, A, BR, -Math.PI / 6);
                // Bottom base (BL -> BR): outward normal is +90 deg (PI/2)
                const botNb = (r + 1 < N) ? idAt[r + 1][c + 1] : -1;
                addTriWall(id, botNb, BL, BR, Math.PI / 2);
            } else {
                const [TL, TR, B] = verts;
                addTriWall(id, idAt[r][c - 1], TL, B, 0);
                addTriWall(id, idAt[r][c + 1], TR, B, 0);
                addTriWall(id, idAt[r - 1][c - 1], TL, TR, -Math.PI / 2);
            }
        }

        return { topology: 'triangular', cells, walls, adj, corridorSize: rowH * 0.85, cx, cy, maxR };
    }

    // =========================================================================
    // 4. CARVING ENGINES & GUARANTEED BFS LONGEST-PATH SOLVER
    // =========================================================================
    function carveSpanningTree(graph, algorithm, rng) {
        const N = graph.cells.length;
        if (N <= 1) return;
        const visited = new Uint8Array(N);
        const startNode = Math.floor(rng() * N);

        if (algorithm === 'prims') {
            visited[startNode] = 1;
            const frontier = [];
            for (const e of graph.adj[startNode]) frontier.push(e.wallId);

            while (frontier.length > 0) {
                const pick = Math.floor(rng() * frontier.length);
                const wid = frontier[pick];
                frontier[pick] = frontier[frontier.length - 1];
                frontier.pop();

                const w = graph.walls[wid];
                const vA = visited[w.cellA], vB = visited[w.cellB];
                if (vA ^ vB) {
                    w.open = true;
                    const nextCell = vA ? w.cellB : w.cellA;
                    visited[nextCell] = 1;
                    for (const e of graph.adj[nextCell]) {
                        if (!graph.walls[e.wallId].open) frontier.push(e.wallId);
                    }
                }
            }
            return;
        }

        // Backtracker (100% newest) or Growing Tree (55% newest, 45% random)
        const active = [startNode];
        visited[startNode] = 1;

        while (active.length > 0) {
            const useNewest = (algorithm === 'backtracker') || (rng() < 0.55);
            const idx = useNewest ? (active.length - 1) : Math.floor(rng() * active.length);
            const u = active[idx];

            const candidates = [];
            for (const e of graph.adj[u]) {
                if (!visited[e.to]) candidates.push(e);
            }

            if (candidates.length > 0) {
                const chosen = candidates[Math.floor(rng() * candidates.length)];
                graph.walls[chosen.wallId].open = true;
                visited[chosen.to] = 1;
                active.push(chosen.to);
            } else {
                active[idx] = active[active.length - 1];
                active.pop();
            }
        }
    }

    function runMazeBfs(graph, sourceId) {
        const N = graph.cells.length;
        const dist = new Int32Array(N).fill(-1);
        const parent = new Int32Array(N).fill(-1);
        const q = new Int32Array(N);
        let head = 0, tail = 0;

        dist[sourceId] = 0;
        q[tail++] = sourceId;

        while (head < tail) {
            const u = q[head++];
            const dNext = dist[u] + 1;
            for (const e of graph.adj[u]) {
                if (!graph.walls[e.wallId].open) continue;
                if (dist[e.to] === -1) {
                    dist[e.to] = dNext;
                    parent[e.to] = u;
                    q[tail++] = e.to;
                }
            }
        }
        return { dist, parent };
    }

    function selectDoorwaysAndSolve(graph) {
        const exteriorByCell = new Map();
        for (const w of graph.walls) {
            if (w.cellB === -1) {
                if (!exteriorByCell.has(w.cellA)) exteriorByCell.set(w.cellA, []);
                exteriorByCell.get(w.cellA).push(w);
            }
        }

        let startCell = 0, finishCell = graph.cells.length - 1;
        let startWall = null, finishWall = null;

        if (graph.topology === 'circular') {
            // Outer doorway near top (-PI/2) -> Inner hub doorway with maximum BFS steps!
            const outerWalls = graph.walls.filter(w => w.cellB === -1 && w.tag === 'outer');
            const hubWalls = graph.walls.filter(w => w.cellB === -1 && w.tag === 'hub');

            outerWalls.sort((a, b) => a.midY - b.midY || a.midX - b.midX);
            startWall = outerWalls[0];
            startCell = startWall.cellA;

            const bfs = runMazeBfs(graph, startCell);
            let bestSteps = -1;
            for (const hw of hubWalls) {
                if (bfs.dist[hw.cellA] > bestSteps) {
                    bestSteps = bfs.dist[hw.cellA];
                    finishWall = hw;
                    finishCell = hw.cellA;
                }
            }
        } else {
            // 2-pass BFS diameter restricted to exterior boundary cells
            const boundaryCells = Array.from(exteriorByCell.keys());
            boundaryCells.sort((a, b) => (graph.cells[a].cy + graph.cells[a].cx * 0.65) - (graph.cells[b].cy + graph.cells[b].cx * 0.65));
            const seedBoundary = boundaryCells[0] || 0;

            const bfs1 = runMazeBfs(graph, seedBoundary);
            let farA = seedBoundary;
            for (const cid of boundaryCells) {
                if (bfs1.dist[cid] > bfs1.dist[farA]) farA = cid;
            }

            const bfs2 = runMazeBfs(graph, farA);
            let farB = farA;
            for (const cid of boundaryCells) {
                if (bfs2.dist[cid] > bfs2.dist[farB]) farB = cid;
            }

            // Order Start near top-left and Finish near bottom-right for natural reading flow
            const scoreTL = (cid) => graph.cells[cid].cy + graph.cells[cid].cx * 0.65;
            if (scoreTL(farA) <= scoreTL(farB)) {
                startCell = farA;
                finishCell = farB;
            } else {
                startCell = farB;
                finishCell = farA;
            }

            const pickBestExteriorWall = (cid, targetAngle) => {
                const list = exteriorByCell.get(cid) || [];
                let best = list[0] || null;
                let bestScore = -1e9;
                for (const w of list) {
                    const score = Math.cos(w.normalAngle - targetAngle);
                    if (score > bestScore) {
                        bestScore = score;
                        best = w;
                    }
                }
                return best;
            };

            const dirToCenterFromStart = Math.atan2(graph.cells[startCell].cy - graph.cy, graph.cells[startCell].cx - graph.cx);
            const dirToCenterFromFinish = Math.atan2(graph.cells[finishCell].cy - graph.cy, graph.cells[finishCell].cx - graph.cx);
            startWall = pickBestExteriorWall(startCell, dirToCenterFromStart);
            finishWall = pickBestExteriorWall(finishCell, dirToCenterFromFinish);
            if (startWall && finishWall && startWall.id === finishWall.id && (exteriorByCell.get(finishCell) || []).length > 1) {
                finishWall = (exteriorByCell.get(finishCell) || []).find(w => w.id !== startWall.id) || finishWall;
            }
        }

        if (startWall) startWall.open = true;
        if (finishWall) finishWall.open = true;

        // Recompute exact shortest path from startCell to finishCell
        const finalBfs = runMazeBfs(graph, startCell);
        const pathCells = [];
        let cur = finishCell;
        while (cur !== -1) {
            pathCells.push(cur);
            if (cur === startCell) break;
            cur = finalBfs.parent[cur];
        }
        pathCells.reverse();

        // Build crisp centerline points including Start entry & Finish exit
        const pts = [];
        const entryOut = Math.min(18, Math.max(8, graph.corridorSize * 0.42));
        if (startWall) {
            pts.push([
                startWall.midX + Math.cos(startWall.normalAngle) * entryOut,
                startWall.midY + Math.sin(startWall.normalAngle) * entryOut
            ]);
            pts.push([startWall.midX, startWall.midY]);
        }

        for (let i = 0; i < pathCells.length; i++) {
            const cCurr = graph.cells[pathCells[i]];
            if (i > 0 && graph.topology === 'circular') {
                const cPrev = graph.cells[pathCells[i - 1]];
                if (cPrev.ring === cCurr.ring) {
                    // Insert smooth arc midpoint along ring so solution follows polar curvature
                    let da = cCurr.aMid - cPrev.aMid;
                    while (da > Math.PI) da -= Math.PI * 2;
                    while (da < -Math.PI) da += Math.PI * 2;
                    const aHalf = cPrev.aMid + da * 0.5;
                    pts.push([
                        graph.cx + Math.cos(aHalf) * cCurr.rMid,
                        graph.cy + Math.sin(aHalf) * cCurr.rMid
                    ]);
                }
            }
            pts.push([cCurr.cx, cCurr.cy]);
        }

        if (finishWall) {
            pts.push([finishWall.midX, finishWall.midY]);
            if (graph.topology === 'circular') {
                pts.push([graph.cx, graph.cy]);
            } else {
                pts.push([
                    finishWall.midX + Math.cos(finishWall.normalAngle) * entryOut,
                    finishWall.midY + Math.sin(finishWall.normalAngle) * entryOut
                ]);
            }
        }

        return {
            startCell,
            finishCell,
            startWall,
            finishWall,
            pathCells,
            solutionSteps: pathCells.length,
            solutionPoints: pts
        };
    }

    function generateMaze(rawCfg) {
        const cfg = normalizeConfig(rawCfg);
        const rng = mulberry32(cfg.seed);
        const hasTitle = !!(cfg.showFrameTitle && cfg.titleText.trim());
        const cx = 400;
        const cy = hasTitle ? 416 : 400;
        const hasIcons = cfg.themePair !== 'none';
        const maxR = hasTitle
            ? (hasIcons ? 286 : 308)
            : (cfg.showFrameTitle ? (hasIcons ? 306 : 328) : (hasIcons ? 320 : 346));

        let graph;
        if (cfg.shapeId === 'circular') {
            graph = buildCircularPolarGraph(cfg, cx, cy, maxR);
        } else if (cfg.shapeId === 'hexagonal') {
            graph = buildHexHoneycombGraph(cfg, cx, cy, maxR);
        } else if (cfg.shapeId === 'triangular') {
            graph = buildTriangularDeltaGraph(cfg, cx, cy, maxR);
        } else {
            graph = buildOrthogonalGraph(cfg, cx, cy, maxR);
        }

        carveSpanningTree(graph, cfg.algorithm, rng);
        const solved = selectDoorwaysAndSolve(graph);

        return {
            cfg,
            graph,
            solved
        };
    }

    // =========================================================================
    // 5. 12 START -> FINISH PRINTABLE VECTOR ICON BADGE PAIRS & SVG RENDERER
    // =========================================================================
    function renderThemeBadgeIcon(themePair, isStart, x, y, size, ink, fillBg, travelAngle) {
        if (themePair === 'none') return '';
        const bg = fillBg === 'none' ? '#ffffff' : fillBg;
        const s = size;
        const sw = fmt(Math.max(1.6, s * 0.085));

        if (themePair === 'arrows') {
            const deg = (travelAngle * 180) / Math.PI;
            return `<g transform="translate(${fmt(x)} ${fmt(y)}) rotate(${fmt(deg)})" stroke="${escapeXml(ink)}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" fill="none">` +
                `<line x1="${fmt(-s * 0.42)}" y1="0" x2="${fmt(s * 0.36)}" y2="0"/>` +
                `<polyline points="${fmt(s * 0.04)},${fmt(-s * 0.30)} ${fmt(s * 0.40)},0 ${fmt(s * 0.04)},${fmt(s * 0.30)}"/>` +
                `</g>`;
        }

        // Miniature monochrome line-art SVG badges centered at (x, y) within radius s*0.55
        const r = s * 0.5;
        let art = '';

        if (themePair === 'mouse-cheese') {
            art = isStart
                ? `<circle cx="${fmt(-r * 0.52)}" cy="${fmt(-r * 0.46)}" r="${fmt(r * 0.38)}" fill="${bg}"/>` +
                  `<circle cx="${fmt(r * 0.52)}" cy="${fmt(-r * 0.46)}" r="${fmt(r * 0.38)}" fill="${bg}"/>` +
                  `<ellipse cx="0" cy="${fmt(r * 0.12)}" rx="${fmt(r * 0.62)}" ry="${fmt(r * 0.54)}" fill="${bg}"/>` +
                  `<circle cx="${fmt(-r * 0.22)}" cy="${fmt(r * 0.02)}" r="${fmt(r * 0.08)}" fill="${escapeXml(ink)}"/>` +
                  `<circle cx="${fmt(r * 0.22)}" cy="${fmt(r * 0.02)}" r="${fmt(r * 0.08)}" fill="${escapeXml(ink)}"/>` +
                  `<circle cx="0" cy="${fmt(r * 0.34)}" r="${fmt(r * 0.11)}" fill="${escapeXml(ink)}"/>`
                : `<polygon points="${fmt(-r * 0.78)},${fmt(r * 0.52)} ${fmt(r * 0.76)},${fmt(r * 0.52)} ${fmt(r * 0.62)},${fmt(-r * 0.48)} ${fmt(-r * 0.48)},${fmt(-r * 0.12)}" fill="${bg}"/>` +
                  `<circle cx="${fmt(-r * 0.12)}" cy="${fmt(r * 0.22)}" r="${fmt(r * 0.16)}" fill="none"/>` +
                  `<circle cx="${fmt(r * 0.34)}" cy="${fmt(r * 0.08)}" r="${fmt(r * 0.13)}" fill="none"/>`;
        } else if (themePair === 'bee-flower') {
            art = isStart
                ? `<ellipse cx="${fmt(-r * 0.24)}" cy="${fmt(-r * 0.44)}" rx="${fmt(r * 0.26)}" ry="${fmt(r * 0.36)}" transform="rotate(-22)" fill="${bg}"/>` +
                  `<ellipse cx="${fmt(r * 0.24)}" cy="${fmt(-r * 0.44)}" rx="${fmt(r * 0.26)}" ry="${fmt(r * 0.36)}" transform="rotate(22)" fill="${bg}"/>` +
                  `<ellipse cx="0" cy="${fmt(r * 0.14)}" rx="${fmt(r * 0.68)}" ry="${fmt(r * 0.44)}" fill="${bg}"/>` +
                  `<line x1="${fmt(-r * 0.2)}" y1="${fmt(-r * 0.26)}" x2="${fmt(-r * 0.2)}" y2="${fmt(r * 0.54)}"/>` +
                  `<line x1="${fmt(r * 0.18)}" y1="${fmt(-r * 0.26)}" x2="${fmt(r * 0.18)}" y2="${fmt(r * 0.54)}"/>`
                : [0, 1, 2, 3, 4].map(k => {
                    const a = (k * Math.PI * 2) / 5 - Math.PI / 2;
                    return `<circle cx="${fmt(Math.cos(a) * r * 0.46)}" cy="${fmt(Math.sin(a) * r * 0.46)}" r="${fmt(r * 0.34)}" fill="${bg}"/>`;
                }).join('') + `<circle cx="0" cy="0" r="${fmt(r * 0.28)}" fill="${bg}"/>`;
        } else if (themePair === 'rocket-planet') {
            art = isStart
                ? `<path d="M 0 ${fmt(-r * 0.85)} C ${fmt(r * 0.46)} ${fmt(-r * 0.35)}, ${fmt(r * 0.44)} ${fmt(r * 0.35)}, ${fmt(r * 0.34)} ${fmt(r * 0.65)} L ${fmt(-r * 0.34)} ${fmt(r * 0.65)} C ${fmt(-r * 0.44)} ${fmt(r * 0.35)}, ${fmt(-r * 0.46)} ${fmt(-r * 0.35)}, 0 ${fmt(-r * 0.85)} Z" fill="${bg}"/>` +
                  `<polygon points="${fmt(-r * 0.36)},${fmt(r * 0.25)} ${fmt(-r * 0.72)},${fmt(r * 0.72)} ${fmt(-r * 0.34)},${fmt(r * 0.65)}" fill="${bg}"/>` +
                  `<polygon points="${fmt(r * 0.36)},${fmt(r * 0.25)} ${fmt(r * 0.72)},${fmt(r * 0.72)} ${fmt(r * 0.34)},${fmt(r * 0.65)}" fill="${bg}"/>` +
                  `<circle cx="0" cy="${fmt(-r * 0.08)}" r="${fmt(r * 0.18)}" fill="none"/>`
                : `<circle cx="0" cy="0" r="${fmt(r * 0.54)}" fill="${bg}"/>` +
                  `<ellipse cx="0" cy="0" rx="${fmt(r * 0.96)}" ry="${fmt(r * 0.28)}" transform="rotate(-22)" fill="none"/>`;
        } else if (themePair === 'pirate-treasure') {
            art = isStart
                ? `<path d="M ${fmt(-r * 0.78)} ${fmt(r * 0.22)} L ${fmt(r * 0.78)} ${fmt(r * 0.22)} L ${fmt(r * 0.52)} ${fmt(r * 0.68)} L ${fmt(-r * 0.52)} ${fmt(r * 0.68)} Z" fill="${bg}"/>` +
                  `<line x1="0" y1="${fmt(-r * 0.76)}" x2="0" y2="${fmt(r * 0.22)}"/>` +
                  `<polygon points="0,${fmt(-r * 0.72)} ${fmt(r * 0.66)},${fmt(-r * 0.14)} 0,${fmt(r * 0.04)}" fill="${bg}"/>`
                : `<rect x="${fmt(-r * 0.68)}" y="${fmt(-r * 0.12)}" width="${fmt(r * 1.36)}" height="${fmt(r * 0.78)}" rx="3" fill="${bg}"/>` +
                  `<path d="M ${fmt(-r * 0.68)} ${fmt(-r * 0.12)} Q 0 ${fmt(-r * 0.76)} ${fmt(r * 0.68)} ${fmt(-r * 0.12)} Z" fill="${bg}"/>` +
                  `<rect x="${fmt(-r * 0.14)}" y="${fmt(-r * 0.06)}" width="${fmt(r * 0.28)}" height="${fmt(r * 0.30)}" fill="${bg}"/>`;
        } else if (themePair === 'knight-castle') {
            art = isStart
                ? `<path d="M 0 ${fmt(-r * 0.78)} L ${fmt(r * 0.64)} ${fmt(-r * 0.46)} L ${fmt(r * 0.56)} ${fmt(r * 0.22)} Q 0 ${fmt(r * 0.84)} ${fmt(-r * 0.56)} ${fmt(r * 0.22)} L ${fmt(-r * 0.64)} ${fmt(-r * 0.46)} Z" fill="${bg}"/>` +
                  `<line x1="0" y1="${fmt(-r * 0.46)}" x2="0" y2="${fmt(r * 0.44)}"/>` +
                  `<line x1="${fmt(-r * 0.34)}" y1="${fmt(-r * 0.08)}" x2="${fmt(r * 0.34)}" y2="${fmt(-r * 0.08)}"/>`
                : `<path d="M ${fmt(-r * 0.72)} ${fmt(r * 0.68)} L ${fmt(-r * 0.72)} ${fmt(-r * 0.48)} L ${fmt(-r * 0.42)} ${fmt(-r * 0.48)} L ${fmt(-r * 0.42)} ${fmt(-r * 0.20)} L ${fmt(-r * 0.16)} ${fmt(-r * 0.20)} L ${fmt(-r * 0.16)} ${fmt(-r * 0.64)} L ${fmt(r * 0.16)} ${fmt(-r * 0.64)} L ${fmt(r * 0.16)} ${fmt(-r * 0.20)} L ${fmt(r * 0.42)} ${fmt(-r * 0.20)} L ${fmt(r * 0.42)} ${fmt(-r * 0.48)} L ${fmt(r * 0.72)} ${fmt(-r * 0.48)} L ${fmt(r * 0.72)} ${fmt(r * 0.68)} Z" fill="${bg}"/>` +
                  `<path d="M ${fmt(-r * 0.20)} ${fmt(r * 0.68)} L ${fmt(-r * 0.20)} ${fmt(r * 0.22)} Q 0 ${fmt(r * 0.02)} ${fmt(r * 0.20)} ${fmt(r * 0.22)} L ${fmt(r * 0.20)} ${fmt(r * 0.68)}" fill="none"/>`;
        } else if (themePair === 'puppy-bone') {
            art = isStart
                ? `<ellipse cx="${fmt(-r * 0.62)}" cy="${fmt(r * 0.05)}" rx="${fmt(r * 0.22)}" ry="${fmt(r * 0.46)}" transform="rotate(16)" fill="${bg}"/>` +
                  `<ellipse cx="${fmt(r * 0.62)}" cy="${fmt(r * 0.05)}" rx="${fmt(r * 0.22)}" ry="${fmt(r * 0.46)}" transform="rotate(-16)" fill="${bg}"/>` +
                  `<circle cx="0" cy="0" r="${fmt(r * 0.56)}" fill="${bg}"/>` +
                  `<circle cx="${fmt(-r * 0.20)}" cy="${fmt(-r * 0.10)}" r="${fmt(r * 0.08)}" fill="${escapeXml(ink)}"/>` +
                  `<circle cx="${fmt(r * 0.20)}" cy="${fmt(-r * 0.10)}" r="${fmt(r * 0.08)}" fill="${escapeXml(ink)}"/>` +
                  `<ellipse cx="0" cy="${fmt(r * 0.16)}" rx="${fmt(r * 0.14)}" ry="${fmt(r * 0.10)}" fill="${escapeXml(ink)}"/>`
                : `<circle cx="${fmt(-r * 0.56)}" cy="${fmt(-r * 0.22)}" r="${fmt(r * 0.22)}" fill="${bg}"/>` +
                  `<circle cx="${fmt(-r * 0.56)}" cy="${fmt(r * 0.22)}" r="${fmt(r * 0.22)}" fill="${bg}"/>` +
                  `<circle cx="${fmt(r * 0.56)}" cy="${fmt(-r * 0.22)}" r="${fmt(r * 0.22)}" fill="${bg}"/>` +
                  `<circle cx="${fmt(r * 0.56)}" cy="${fmt(r * 0.22)}" r="${fmt(r * 0.22)}" fill="${bg}"/>` +
                  `<rect x="${fmt(-r * 0.52)}" y="${fmt(-r * 0.16)}" width="${fmt(r * 1.04)}" height="${fmt(r * 0.32)}" fill="${bg}"/>`;
        } else if (themePair === 'bunny-carrot') {
            art = isStart
                ? `<ellipse cx="${fmt(-r * 0.24)}" cy="${fmt(-r * 0.50)}" rx="${fmt(r * 0.16)}" ry="${fmt(r * 0.42)}" transform="rotate(-8)" fill="${bg}"/>` +
                  `<ellipse cx="${fmt(r * 0.24)}" cy="${fmt(-r * 0.50)}" rx="${fmt(r * 0.16)}" ry="${fmt(r * 0.42)}" transform="rotate(8)" fill="${bg}"/>` +
                  `<circle cx="0" cy="${fmt(r * 0.18)}" r="${fmt(r * 0.50)}" fill="${bg}"/>` +
                  `<circle cx="${fmt(-r * 0.18)}" cy="${fmt(r * 0.10)}" r="${fmt(r * 0.07)}" fill="${escapeXml(ink)}"/>` +
                  `<circle cx="${fmt(r * 0.18)}" cy="${fmt(r * 0.10)}" r="${fmt(r * 0.07)}" fill="${escapeXml(ink)}"/>`
                : `<polygon points="${fmt(-r * 0.38)},${fmt(-r * 0.30)} ${fmt(r * 0.38)},${fmt(-r * 0.30)} 0,${fmt(r * 0.82)}" fill="${bg}"/>` +
                  `<path d="M 0 ${fmt(-r * 0.30)} L ${fmt(-r * 0.28)} ${fmt(-r * 0.74)} M 0 ${fmt(-r * 0.30)} L 0 ${fmt(-r * 0.80)} M 0 ${fmt(-r * 0.30)} L ${fmt(r * 0.28)} ${fmt(-r * 0.74)}"/>`;
        } else if (themePair === 'explorer-star') {
            art = isStart
                ? `<circle cx="0" cy="0" r="${fmt(r * 0.72)}" fill="${bg}"/>` +
                  `<polygon points="0,${fmt(-r * 0.52)} ${fmt(r * 0.18)},0 0,${fmt(r * 0.52)} ${fmt(-r * 0.18)},0" fill="${bg}"/>` +
                  `<circle cx="0" cy="0" r="${fmt(r * 0.09)}" fill="${escapeXml(ink)}"/>`
                : (() => {
                    const pts = [];
                    for (let i = 0; i < 10; i++) {
                        const rad = (i % 2 === 0) ? r * 0.82 : r * 0.36;
                        const a = -Math.PI / 2 + (i * Math.PI) / 5;
                        pts.push(`${fmt(Math.cos(a) * rad)},${fmt(Math.sin(a) * rad)}`);
                    }
                    return `<polygon points="${pts.join(' ')}" fill="${bg}"/>`;
                })();
        } else if (themePair === 'car-flag') {
            art = isStart
                ? `<path d="M ${fmt(-r * 0.78)} ${fmt(r * 0.32)} L ${fmt(-r * 0.78)} ${fmt(r * 0.02)} L ${fmt(-r * 0.42)} ${fmt(-r * 0.02)} L ${fmt(-r * 0.22)} ${fmt(-r * 0.42)} L ${fmt(r * 0.30)} ${fmt(-r * 0.42)} L ${fmt(r * 0.52)} ${fmt(-r * 0.02)} L ${fmt(r * 0.78)} ${fmt(r * 0.04)} L ${fmt(r * 0.78)} ${fmt(r * 0.32)} Z" fill="${bg}"/>` +
                  `<circle cx="${fmt(-r * 0.42)}" cy="${fmt(r * 0.36)}" r="${fmt(r * 0.22)}" fill="${bg}"/>` +
                  `<circle cx="${fmt(r * 0.42)}" cy="${fmt(r * 0.36)}" r="${fmt(r * 0.22)}" fill="${bg}"/>`
                : `<line x1="${fmt(-r * 0.52)}" y1="${fmt(-r * 0.74)}" x2="${fmt(-r * 0.52)}" y2="${fmt(r * 0.76)}"/>` +
                  `<rect x="${fmt(-r * 0.52)}" y="${fmt(-r * 0.70)}" width="${fmt(r * 1.12)}" height="${fmt(r * 0.74)}" fill="${bg}"/>` +
                  `<line x1="${fmt(r * 0.04)}" y1="${fmt(-r * 0.70)}" x2="${fmt(r * 0.04)}" y2="${fmt(r * 0.04)}"/>` +
                  `<line x1="${fmt(-r * 0.52)}" y1="${fmt(-r * 0.33)}" x2="${fmt(r * 0.60)}" y2="${fmt(-r * 0.33)}"/>`;
        } else if (themePair === 'owl-moon') {
            art = isStart
                ? `<path d="M ${fmt(-r * 0.56)} ${fmt(-r * 0.64)} L ${fmt(-r * 0.28)} ${fmt(-r * 0.42)} L ${fmt(r * 0.28)} ${fmt(-r * 0.42)} L ${fmt(r * 0.56)} ${fmt(-r * 0.64)} L ${fmt(r * 0.62)} ${fmt(r * 0.16)} Q 0 ${fmt(r * 0.78)} ${fmt(-r * 0.62)} ${fmt(r * 0.16)} Z" fill="${bg}"/>` +
                  `<circle cx="${fmt(-r * 0.24)}" cy="${fmt(-r * 0.06)}" r="${fmt(r * 0.22)}" fill="${bg}"/>` +
                  `<circle cx="${fmt(r * 0.24)}" cy="${fmt(-r * 0.06)}" r="${fmt(r * 0.22)}" fill="${bg}"/>` +
                  `<polygon points="0,${fmt(r * 0.08)} ${fmt(-r * 0.12)},${fmt(r * 0.28)} ${fmt(r * 0.12)},${fmt(r * 0.28)}" fill="${escapeXml(ink)}"/>`
                : `<path d="M ${fmt(r * 0.28)} ${fmt(-r * 0.68)} A ${fmt(r * 0.70)} ${fmt(r * 0.70)} 0 1 0 ${fmt(r * 0.48)} ${fmt(r * 0.56)} A ${fmt(r * 0.54)} ${fmt(r * 0.54)} 0 1 1 ${fmt(r * 0.28)} ${fmt(-r * 0.68)} Z" fill="${bg}"/>`;
        }

        return `<g transform="translate(${fmt(x)} ${fmt(y)})" stroke="${escapeXml(ink)}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" fill="none">${art}</g>`;
    }

    function renderMazeSvg(input, overrideOpts) {
        const maze = (input && input.graph && input.solved) ? input : generateMaze(input);
        const cfg = Object.assign({}, maze.cfg, overrideOpts || {});
        const { graph, solved } = maze;

        const W = 800, H = 800;
        const fillBg = cfg.paperFill === 'transparent' ? 'none' : '#ffffff';
        const ink = cfg.wallColor;
        const solColor = cfg.solutionColor;
        const hasTitle = !!(cfg.showFrameTitle && cfg.titleText.trim());

        // Assemble closed wall SVG path data
        const pathSegs = [];
        for (const w of graph.walls) {
            if (w.open) continue;
            if (w.kind === 'arc') {
                const largeArc = (w.a1 - w.a0) > Math.PI ? 1 : 0;
                pathSegs.push(`M ${fmt(w.x1)} ${fmt(w.y1)} A ${fmt(w.radius)} ${fmt(w.radius)} 0 ${largeArc} 1 ${fmt(w.x2)} ${fmt(w.y2)}`);
            } else {
                pathSegs.push(`M ${fmt(w.x1)} ${fmt(w.y1)} L ${fmt(w.x2)} ${fmt(w.y2)}`);
            }
        }
        const wallsD = pathSegs.join(' ');

        const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`];
        if (fillBg !== 'none') {
            parts.push(`<rect width="${W}" height="${H}" fill="${fillBg}"/>`);
        }

        // Solution Path (drawn underneath walls so corridors frame it cleanly)
        if (cfg.showSolution && solved.solutionPoints.length >= 2) {
            const solPts = solved.solutionPoints.map(p => `${fmt(p[0])},${fmt(p[1])}`).join(' ');
            const solW = Math.max(2.6, Math.min(graph.corridorSize * 0.34, cfg.wallThickness * 1.35));
            parts.push(
                `<polyline points="${solPts}" fill="none" stroke="${escapeXml(solColor)}" stroke-width="${fmt(solW)}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${fmt(solW * 2.1)} ${fmt(solW * 1.35)}" opacity="0.92"/>`
            );
        }

        // Maze Walls across 4 Wall Styles
        if (cfg.wallStyle === 'double') {
            const outerSw = Math.max(3.6, cfg.wallThickness * 2.05);
            const innerSw = Math.max(1.2, outerSw * 0.36);
            const hollowCol = fillBg === 'none' ? '#ffffff' : fillBg;
            parts.push(`<path d="${wallsD}" fill="none" stroke="${escapeXml(ink)}" stroke-width="${fmt(outerSw)}" stroke-linecap="square" stroke-linejoin="round"/>`);
            parts.push(`<path d="${wallsD}" fill="none" stroke="${hollowCol}" stroke-width="${fmt(innerSw)}" stroke-linecap="square" stroke-linejoin="round"/>`);
        } else {
            const cap = (cfg.wallStyle === 'square') ? 'square' : 'round';
            const join = (cfg.wallStyle === 'square') ? 'miter' : 'round';
            const sw = (cfg.wallStyle === 'thick-kids') ? cfg.wallThickness * 1.55 : cfg.wallThickness;
            parts.push(`<path d="${wallsD}" fill="none" stroke="${escapeXml(ink)}" stroke-width="${fmt(sw)}" stroke-linecap="${cap}" stroke-linejoin="${join}"/>`);
        }

        // Start & Finish Vector Theme Badges
        if (cfg.themePair !== 'none') {
            const iconSize = Math.round(clamp(graph.corridorSize * 0.92, 22, 36));
            const offset = iconSize * 0.68 + cfg.wallThickness;
            const clampPad = cfg.showFrameTitle ? 52 : 28;
            const minY = hasTitle ? 88 : clampPad;

            if (solved.startWall) {
                const sw = solved.startWall;
                const sx = clamp(sw.midX + Math.cos(sw.normalAngle) * offset, clampPad, W - clampPad);
                const sy = clamp(sw.midY + Math.sin(sw.normalAngle) * offset, minY, H - clampPad);
                const inwardAngle = sw.normalAngle + Math.PI;
                parts.push(renderThemeBadgeIcon(cfg.themePair, true, sx, sy, iconSize, ink, fillBg, inwardAngle));
            }
            if (solved.finishWall) {
                if (graph.topology === 'circular') {
                    const hubIconSize = Math.round(clamp((graph.rHub || 32) * 1.05, 20, 36));
                    const fw = solved.finishWall;
                    parts.push(renderThemeBadgeIcon(cfg.themePair, false, graph.cx, graph.cy, hubIconSize, ink, fillBg, fw.normalAngle));
                } else {
                    const fw = solved.finishWall;
                    const fx = clamp(fw.midX + Math.cos(fw.normalAngle) * offset, clampPad, W - clampPad);
                    const fy = clamp(fw.midY + Math.sin(fw.normalAngle) * offset, minY, H - clampPad);
                    parts.push(renderThemeBadgeIcon(cfg.themePair, false, fx, fy, iconSize, ink, fillBg, fw.normalAngle));
                }
            }
        }

        // Optional Decorative Page Frame & Title Header
        if (cfg.showFrameTitle) {
            parts.push(`<rect x="18" y="18" width="${W - 36}" height="${H - 36}" rx="12" fill="none" stroke="${escapeXml(ink)}" stroke-width="${fmt(Math.max(2.2, cfg.wallThickness * 0.95))}"/>`);
            parts.push(`<rect x="28" y="28" width="${W - 56}" height="${H - 56}" rx="8" fill="none" stroke="${escapeXml(ink)}" stroke-width="${fmt(Math.max(1.0, cfg.wallThickness * 0.45))}"/>`);
            if (hasTitle) {
                parts.push(`<text x="400" y="68" text-anchor="middle" font-family="Georgia, 'Segoe UI', serif" font-size="28" font-weight="700" fill="${escapeXml(ink)}">${escapeXml(cfg.titleText.trim())}</text>`);
            }
        }

        parts.push(`</svg>`);
        return parts.join('');
    }

    // =========================================================================
    // 6. CANVAS INSERTION, 1-CLICK ANSWER KEY PAGE, DOWNLOAD & DOUBLE-CLICK EDIT
    // =========================================================================
    function mountMazeElementOnCurrentPaper(maze, cfgOverride, editEl) {
        const effectiveCfg = Object.assign({}, maze.cfg, cfgOverride || {});
        const svg = renderMazeSvg(maze, effectiveCfg);
        const dataUri = encodeSvgDataUri(svg);

        const paper = document.getElementById('paper');
        const paperW = paper ? (parseFloat(paper.style.width) || paper.offsetWidth || 794) : 794;
        const paperH = paper ? (parseFloat(paper.style.height) || paper.offsetHeight || 1123) : 1123;
        const mLeft = (window.state && window.state.margins && Number.isFinite(window.state.margins.left)) ? window.state.margins.left : 48;
        const mTop = (window.state && window.state.margins && Number.isFinite(window.state.margins.top)) ? window.state.margins.top : 48;

        const side = Math.round(Math.max(240, Math.min(paperW - mLeft * 2, paperH - mTop * 2)));
        const storedCfg = Object.assign({}, effectiveCfg, { createAnswerKeyPage: false });
        const serializedCfg = JSON.stringify(storedCfg);

        if (editEl && editEl.parentNode) {
            const img = editEl.querySelector('img');
            if (img) {
                img.src = dataUri;
                img.style.objectFit = 'contain';
            }
            editEl.setAttribute('data-maze-architect', 'true');
            editEl.setAttribute('data-maze-config', serializedCfg);
            editEl.setAttribute('data-aspect-ratio', '1.000000');
            return editEl;
        }

        if (typeof window.createWrapper !== 'function') return null;
        const altLabel = effectiveCfg.showSolution ? tr('Maze Answer Key') : tr('Maze Puzzle');
        const imgHtml = `<img src="${dataUri}" alt="${escapeXml(altLabel)}" style="width:100%; height:100%; top:0px; left:0px; position:absolute; object-fit:contain; max-width:none; max-height:none; pointer-events:none;">`;
        const wrapper = window.createWrapper(imgHtml, 'image');
        wrapper.setAttribute('data-type', 'image');
        wrapper.setAttribute('data-maze-architect', 'true');
        wrapper.setAttribute('data-maze-config', serializedCfg);
        wrapper.setAttribute('data-aspect-ratio', '1.000000');
        wrapper.style.width = `${side}px`;
        wrapper.style.height = `${side}px`;
        wrapper.style.left = `${Math.max(16, Math.round((paperW - side) / 2))}px`;
        wrapper.style.top = `${Math.max(16, Math.round((paperH - side) / 2))}px`;
        return wrapper;
    }

    function insertOrUpdateMazeInDocument(maze, cfg, editEl) {
        if (editEl && editEl.parentNode) {
            const updated = mountMazeElementOnCurrentPaper(maze, cfg, editEl);
            if (typeof window.selectElement === 'function') window.selectElement(updated);
            if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
            if (typeof window.updateSidebar === 'function') window.updateSidebar();
            if (typeof window.pushHistory === 'function') window.pushHistory();
            const st = document.getElementById('status-msg');
            if (st) st.innerText = tr('Updated maze');
            if (typeof window.showToast === 'function') window.showToast(tr('Updated maze'));
            return updated;
        }

        // Single-page direct insertion when Answer Key on New Page is unchecked
        if (!cfg.createAnswerKeyPage || typeof window.state === 'undefined' || !Array.isArray(window.state.pages)) {
            const el = mountMazeElementOnCurrentPaper(maze, cfg, null);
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
            if (st) st.innerText = tr('Inserted maze');
            if (typeof window.showToast === 'function') window.showToast(tr('Inserted maze'));
            return el;
        }

        // 2-Page insertion: Unsolved puzzle on current page + Solved Answer Key on a new following page
        const stObj = window.state;
        let puzzleIdx = typeof stObj.currentPageIndex === 'number' ? stObj.currentPageIndex : 0;
        if (stObj.hasMasterPage && puzzleIdx === 0 && stObj.pages.length > 1) {
            puzzleIdx = 1;
            if (typeof window.switchPage === 'function') window.switchPage(puzzleIdx);
        }

        const puzzleCfg = Object.assign({}, cfg, { showSolution: false, createAnswerKeyPage: false });
        const puzzleEl = mountMazeElementOnCurrentPaper(maze, puzzleCfg, null);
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

        const baseTitle = (cfg.titleText || '').trim() || tr('Can You Solve the Maze?');
        const answerTitle = `${baseTitle} (${tr('Answer Key')})`;
        const answerCfg = Object.assign({}, cfg, {
            showSolution: true,
            showFrameTitle: true,
            titleText: answerTitle,
            createAnswerKeyPage: false
        });
        mountMazeElementOnCurrentPaper(maze, answerCfg, null);
        if (typeof window.serializeCurrentPage === 'function') {
            stObj.pages[answerIdx] = window.serializeCurrentPage();
        }

        // Return smoothly to puzzle page and highlight inserted puzzle
        if (typeof window.switchPage === 'function') {
            window.switchPage(puzzleIdx);
        }
        const restoredEl = document.querySelector('#paper .pub-element[data-maze-architect="true"]') || puzzleEl;
        if (restoredEl && typeof window.selectElement === 'function') {
            try { window.selectElement(restoredEl); } catch (_) {}
        }
        if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
        if (typeof window.updateSidebar === 'function') window.updateSidebar();
        if (typeof window.pushHistory === 'function') window.pushHistory();

        const humanAnswerPage = stObj.hasMasterPage ? answerIdx : (answerIdx + 1);
        const msg = tr('Maze inserted! Answer Key created on Page {0}.', [humanAnswerPage]);
        const stBar = document.getElementById('status-msg');
        if (stBar) stBar.innerText = msg;
        if (typeof window.showToast === 'function') window.showToast(msg);
        return restoredEl;
    }

    function installCanvasHandlers() {
        if (window._mazeArchitectCanvasHandlersInstalled) return;
        window._mazeArchitectCanvasHandlersInstalled = true;

        document.addEventListener('dblclick', function (e) {
            const el = e.target && e.target.closest ? e.target.closest('#paper .pub-element[data-maze-architect="true"]') : null;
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
    // 7. FUN TAB STUDIO MODAL UI (EXACT HOUSE STYLE)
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
        const selects = rootEl.querySelectorAll('select.mz-select');
        const controllers = [];

        const closeAll = (exceptMenu) => {
            document.querySelectorAll('.mz-select-menu.open').forEach(menu => {
                if (menu !== exceptMenu) menu.classList.remove('open');
            });
            rootEl.querySelectorAll('.mz-modern-select.open').forEach(btn => {
                if (!exceptMenu || btn._mzMenu !== exceptMenu) btn.classList.remove('open');
            });
        };

        selects.forEach(sel => {
            sel.style.display = 'none';
            const wrapper = document.createElement('div');
            wrapper.className = 'mz-select-wrap';
            sel.parentNode.insertBefore(wrapper, sel);
            wrapper.appendChild(sel);

            const trigger = document.createElement('div');
            trigger.className = 'modern-select mz-modern-select';
            trigger.setAttribute('tabindex', '0');
            trigger.setAttribute('role', 'combobox');
            trigger.setAttribute('aria-expanded', 'false');

            const labelSpan = document.createElement('span');
            labelSpan.className = 'mz-select-label';
            const arrowBox = document.createElement('div');
            arrowBox.className = 'arrow-box';
            arrowBox.innerHTML = '<i class="fas fa-chevron-down" style="font-size:10px;"></i>';
            trigger.appendChild(labelSpan);
            trigger.appendChild(arrowBox);
            wrapper.appendChild(trigger);

            const menu = document.createElement('div');
            menu.className = 'mz-select-menu';
            document.body.appendChild(menu);
            trigger._mzMenu = menu;

            const syncLabel = () => {
                const opt = sel.options[sel.selectedIndex] || sel.options[0];
                labelSpan.textContent = opt ? opt.textContent : '';
                menu.querySelectorAll('.mz-select-option').forEach(o => {
                    o.classList.toggle('active', o.dataset.value === sel.value);
                });
            };

            const rebuild = () => {
                menu.innerHTML = '';
                Array.from(sel.options).forEach(opt => {
                    const item = document.createElement('div');
                    item.className = 'mz-select-option';
                    item.dataset.value = opt.value;
                    item.textContent = opt.textContent;
                    item.addEventListener('mousedown', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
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
                if (menu.classList.contains('open')) closeAll(null);
                else openMenu();
            });
            trigger.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); trigger.click(); }
                else if (e.key === 'Escape') closeAll(null);
            });

            sel.addEventListener('change', syncLabel);
            rebuild();
            controllers.push({ sel, menu, syncLabel });
        });

        const onDocDown = () => closeAll(null);
        document.addEventListener('mousedown', onDocDown);

        return {
            closeAll: () => closeAll(null),
            syncAll: () => controllers.forEach(c => c.syncLabel()),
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
        if (editEl && editEl.getAttribute('data-maze-config')) {
            try { saved = JSON.parse(editEl.getAttribute('data-maze-config')); } catch (_) {}
        }

        const cfg = normalizeConfig(saved || {});
        if (editEl) cfg.createAnswerKeyPage = false;

        let activeCat = 'all';
        let currentMaze = null;

        const overlay = document.createElement('div');
        overlay.id = OVERLAY_ID;
        overlay.className = 'mz-modal-overlay';
        overlay.setAttribute('data-html2canvas-ignore', 'true');
        overlay.setAttribute('data-no-i18n', 'true');

        const catPillsHtml = SHAPE_CATEGORIES.map(c => `
            <button type="button" class="mz-cat-pill${c.id === 'all' ? ' active' : ''}" data-cat="${c.id}">
                ${escapeXml(c.getName())}
            </button>
        `).join('');

        const shapeTilesHtml = MAZE_SHAPES.map(s => `
            <button type="button" class="mz-shape-tile${cfg.shapeId === s.id ? ' active' : ''}" data-shape="${s.id}" data-cat="${s.category}">
                <i class="fas ${s.icon}" aria-hidden="true"></i>
                <span>${escapeXml(s.getName())}</span>
            </button>
        `).join('');

        const algoOptionsHtml = CARVING_ALGORITHMS.map(a =>
            `<option value="${a.id}"${cfg.algorithm === a.id ? ' selected' : ''}>${escapeXml(a.getName())}</option>`
        ).join('');

        const diffOptionsHtml = DIFFICULTY_LEVELS.map(d =>
            `<option value="${d.id}"${cfg.difficulty === d.id ? ' selected' : ''}>${escapeXml(d.getName())}</option>`
        ).join('');

        const themeOptionsHtml = THEME_PAIRS.map(t =>
            `<option value="${t.id}"${cfg.themePair === t.id ? ' selected' : ''}>${escapeXml(t.getName())}</option>`
        ).join('');

        const wallOptionsHtml = WALL_STYLES.map(w =>
            `<option value="${w.id}"${cfg.wallStyle === w.id ? ' selected' : ''}>${escapeXml(w.getName())}</option>`
        ).join('');

        overlay.innerHTML = `
            <style>
                .mz-modal-overlay {
                    position: fixed; inset: 0; background: rgba(0, 0, 0, 0.14);
                    z-index: 1000010; display: flex; align-items: center; justify-content: center;
                    padding: 12px; box-sizing: border-box;
                    font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
                }
                .mz-modal-overlay * { box-sizing: border-box; }
                .mz-modal-box {
                    width: 940px; max-width: calc(100vw - 24px); max-height: 92vh;
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #1e293b);
                    border-radius: 10px; box-shadow: 0 20px 55px rgba(0, 0, 0, 0.34);
                    border: 1px solid var(--ui-border, #cbd5e1);
                    display: flex; flex-direction: column; overflow: hidden;
                }
                .mz-modal-header {
                    padding: 10px 14px 10px 20px;
                    background: linear-gradient(135deg, var(--ui-theme-color, #0f766e), var(--ui-theme-dark, #0b5a54));
                    color: #ffffff; display: flex; align-items: center; justify-content: space-between;
                    cursor: default; user-select: none; min-height: 48px;
                }
                .mz-header-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
                .mz-header-actions .custom-dialog-close {
                    width: 34px; height: 34px; font-size: 17px; border-radius: 8px; cursor: pointer;
                }
                .mz-help-btn:hover,
                body.dark-mode .mz-help-btn:hover { background: rgba(255, 255, 255, 0.25) !important; }

                .mz-modal-body {
                    display: grid; grid-template-columns: 368px 1fr; flex: 1; min-height: 0; overflow: hidden;
                }
                .mz-controls-pane {
                    padding: 11px 14px; border-inline-end: 1px solid var(--ui-border, #e2e8f0);
                    overflow-y: auto; display: flex; flex-direction: column; gap: 8px;
                    background: var(--ui-surface-bg, #f8fafc);
                }
                body.dark-mode .mz-controls-pane { background: #0f172a; border-color: #334155; }

                .mz-field-label {
                    display: flex; align-items: center; justify-content: space-between;
                    font-size: 10.5px; font-weight: 700; text-transform: uppercase;
                    letter-spacing: 0.45px; color: var(--ui-theme-dark, #0f766e); margin-bottom: 3px;
                }
                body.dark-mode .mz-field-label { color: #5eead4; }

                .mz-cat-bar { display: flex; align-items: center; gap: 4px; margin-bottom: 5px; flex-wrap: wrap; }
                .mz-cat-pill {
                    padding: 3px 9px; border-radius: 999px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #475569);
                    font-family: inherit; font-size: 10.5px; font-weight: 600; cursor: pointer;
                }
                body.dark-mode .mz-cat-pill { background: #1e293b; color: #cbd5e1; border-color: #475569; }
                .mz-cat-pill.active,
                body.dark-mode .mz-cat-pill.active {
                    background: var(--ui-theme-color, #007670); border-color: var(--ui-theme-color, #007670);
                    color: #ffffff; font-weight: 700;
                }

                .mz-shape-grid {
                    display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px;
                    max-height: 124px; overflow-y: auto; padding-inline-end: 2px;
                }
                .mz-shape-tile {
                    padding: 6px 5px; border-radius: 7px; border: 1.5px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #334155);
                    font-family: inherit; font-size: 10.5px; font-weight: 600; cursor: pointer;
                    display: flex; flex-direction: column; align-items: center; justify-content: center;
                    gap: 3px; text-align: center; line-height: 1.18;
                }
                body.dark-mode .mz-shape-tile { background: #1e293b; color: #e2e8f0; border-color: #475569; }
                .mz-shape-tile i { font-size: 13.5px; color: var(--ui-theme-color, #007670); }
                body.dark-mode .mz-shape-tile i { color: #5eead4; }
                .mz-shape-tile.active,
                body.dark-mode .mz-shape-tile.active {
                    background: var(--ui-theme-color, #007670); border-color: var(--ui-theme-color, #007670);
                    color: #ffffff; font-weight: 700;
                }
                .mz-shape-tile.active i,
                body.dark-mode .mz-shape-tile.active i { color: #ffffff; }

                .mz-row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
                .mz-row-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; }

                .mz-slider-row { display: flex; flex-direction: column; gap: 2px; }
                .mz-slider-head {
                    display: flex; justify-content: space-between; font-size: 11.5px; font-weight: 600;
                    color: var(--ui-text, #334155);
                }
                body.dark-mode .mz-slider-head { color: #cbd5e1; }
                .mz-range { width: 100%; accent-color: var(--ui-theme-color, #007670); cursor: pointer; margin: 0; }

                .mz-select-wrap { position: relative; width: 100%; }
                .mz-modern-select {
                    width: 100%; min-width: 0; height: 29px; padding: 0 0 0 9px;
                    border-radius: 6px; font-size: 11.5px; justify-content: space-between;
                    border: 1px solid var(--ui-border, #cbd5e1); background: var(--ui-panel-bg, #ffffff);
                    color: var(--ui-text, #0f172a); cursor: pointer;
                }
                body.dark-mode .mz-modern-select { background: #1e293b; color: #f1f5f9; border-color: #475569; }
                .mz-modern-select span { color: var(--ui-text, #0f172a) !important; padding-left: 0; }
                body.dark-mode .mz-modern-select span { color: #f1f5f9 !important; filter: none !important; }
                .mz-select-label { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: start; }
                .mz-modern-select .arrow-box {
                    height: 100%; width: 27px; display: flex; align-items: center; justify-content: center;
                    background: var(--ui-theme-color, #007670); color: #ffffff;
                    border-top-right-radius: 5px; border-bottom-right-radius: 5px; flex-shrink: 0;
                }
                html[dir="rtl"] .mz-modern-select { padding: 0 9px 0 0; }
                html[dir="rtl"] .mz-modern-select .arrow-box { border-radius: 5px 0 0 5px; }
                .mz-select-menu {
                    position: fixed; z-index: 1000060; display: none; flex-direction: column;
                    background: var(--ui-panel-bg, #ffffff); border: 1px solid var(--ui-border, #cbd5e1);
                    border-radius: 7px; box-shadow: 0 10px 26px rgba(0, 0, 0, 0.22);
                    padding: 4px; max-height: 240px; overflow-y: auto;
                }
                body.dark-mode .mz-select-menu { background: #1e293b; border-color: #475569; }
                .mz-select-menu.open { display: flex; }
                .mz-select-option {
                    padding: 6px 10px; font-size: 12px; border-radius: 5px; cursor: pointer;
                    color: var(--ui-text, #1e293b); white-space: nowrap;
                }
                body.dark-mode .mz-select-option { color: #f8fafc; }
                .mz-select-option:hover { background: rgba(0, 118, 112, 0.12); }
                .mz-select-option.active { background: var(--ui-theme-color, #007670); color: #ffffff; font-weight: 700; }

                .mz-color-chip {
                    display: flex; align-items: center; justify-content: space-between; gap: 5px;
                    height: 29px; padding: 0 8px; border-radius: 6px;
                    border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #1e293b);
                    font-size: 11px; font-weight: 600; cursor: pointer; width: 100%;
                }
                body.dark-mode .mz-color-chip { background: #1e293b; color: #e2e8f0; border-color: #475569; }
                .mz-swatch-box { width: 15px; height: 15px; border-radius: 4px; border: 1px solid rgba(0,0,0,0.25); flex-shrink: 0; }

                .mz-seed-row { display: flex; align-items: center; gap: 6px; }
                .mz-seed-pill {
                    flex: 1; padding: 5px 9px; border-radius: 6px;
                    border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #334155);
                    font-size: 11.5px; font-weight: 700; font-family: Consolas, monospace;
                }
                body.dark-mode .mz-seed-pill { background: #1e293b; color: #cbd5e1; border-color: #475569; }
                .mz-action-btn {
                    padding: 5px 9px; border-radius: 6px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #1e293b);
                    font-family: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer;
                    display: inline-flex; align-items: center; justify-content: center; gap: 5px;
                }
                body.dark-mode .mz-action-btn { background: #1e293b; color: #f1f5f9; border-color: #475569; }
                .mz-action-btn:hover { border-color: var(--ui-theme-color, #007670); }

                .mz-check-label {
                    display: flex; align-items: center; gap: 7px; font-size: 11.5px; cursor: pointer;
                    color: var(--ui-text, #1e293b); user-select: none;
                }
                body.dark-mode .mz-check-label { color: #e2e8f0; }
                .mz-check-label input { accent-color: var(--ui-theme-color, #007670); cursor: pointer; margin: 0; }
                .mz-input {
                    width: 100%; border-radius: 6px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #0f172a);
                    padding: 5px 8px; font-size: 11.5px; font-family: inherit; outline: none;
                }
                body.dark-mode .mz-input { background: #1e293b; color: #f8fafc; border-color: #475569; }
                .mz-input:focus { border-color: var(--ui-theme-color, #007670); }

                /* Preview Pane */
                .mz-preview-pane {
                    display: flex; flex-direction: column; min-height: 0; padding: 11px 14px;
                    background: var(--ui-panel-bg, #ffffff);
                }
                body.dark-mode .mz-preview-pane { background: #111827; }
                .mz-preview-card {
                    flex: 1; min-height: 0; display: flex; flex-direction: column;
                    border-radius: 10px; border: 1px solid var(--ui-border, #e2e8f0);
                    background: #f8fafc; overflow: hidden;
                }
                body.dark-mode .mz-preview-card { background: #1e293b; border-color: #334155; }
                .mz-preview-toolbar {
                    display: flex; align-items: center; justify-content: space-between; gap: 8px;
                    padding: 8px 12px; border-bottom: 1px solid var(--ui-border, #e2e8f0);
                    background: var(--ui-panel-bg, #ffffff); flex-wrap: wrap;
                }
                body.dark-mode .mz-preview-toolbar { background: #0f172a; border-bottom-color: #334155; }
                .mz-tool-pill {
                    padding: 5px 11px; border-radius: 999px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-surface-bg, #f8fafc); color: var(--ui-text, #1e293b);
                    font-family: inherit; font-size: 11.5px; font-weight: 700; cursor: pointer;
                    display: inline-flex; align-items: center; gap: 6px;
                }
                body.dark-mode .mz-tool-pill { background: #1e293b; color: #f8fafc; border-color: #475569; }
                .mz-tool-pill.active,
                body.dark-mode .mz-tool-pill.active {
                    background: var(--ui-theme-color, #007670); border-color: var(--ui-theme-color, #007670); color: #ffffff;
                }
                .mz-badge {
                    display: inline-flex; align-items: center; gap: 5px;
                    padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700;
                    background: rgba(0, 118, 112, 0.12); color: var(--ui-theme-dark, #0b5a54);
                }
                body.dark-mode .mz-badge { background: rgba(45, 212, 191, 0.16); color: #5eead4; }

                .mz-stage-host {
                    flex: 1; min-height: 360px; display: flex; align-items: center; justify-content: center;
                    padding: 12px; overflow: hidden;
                    background-image: linear-gradient(45deg, rgba(148,163,184,0.12) 25%, transparent 25%),
                        linear-gradient(-45deg, rgba(148,163,184,0.12) 25%, transparent 25%),
                        linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.12) 75%),
                        linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.12) 75%);
                    background-size: 16px 16px;
                    background-position: 0 0, 0 8px, 8px -8px, -8px 0;
                }
                .mz-stage-host svg {
                    max-width: 100%; max-height: 410px; width: auto; height: auto;
                    border-radius: 6px; box-shadow: 0 6px 20px rgba(15, 23, 42, 0.14);
                }
                .mz-status-bar {
                    padding: 7px 12px; border-top: 1px solid var(--ui-border, #e2e8f0);
                    background: var(--ui-panel-bg, #ffffff); font-size: 11.5px; color: #475569;
                    display: flex; align-items: center; justify-content: space-between;
                }
                body.dark-mode .mz-status-bar { background: #0f172a; border-top-color: #334155; color: #94a3b8; }

                .mz-modal-footer {
                    padding: 11px 20px; border-top: 1px solid var(--ui-border, #e2e8f0);
                    display: flex; align-items: center; justify-content: space-between; gap: 10px;
                    background: var(--ui-panel-bg, #ffffff); flex-wrap: wrap;
                }
                body.dark-mode .mz-modal-footer { background: #111827; border-top-color: #334155; }
                .mz-footer-right { display: flex; align-items: center; gap: 8px; }
                .mz-answer-key-pill {
                    padding: 5px 13px; border-radius: 999px;
                    border: 1.5px solid var(--ui-theme-color, #007670);
                    background: rgba(0, 118, 112, 0.10);
                    color: var(--ui-theme-dark, #0b5a54);
                    font-size: 12px; font-weight: 700;
                    transition: background 0.15s ease, border-color 0.15s ease;
                }
                .mz-answer-key-pill:hover {
                    background: rgba(0, 118, 112, 0.16);
                }
                body.dark-mode .mz-answer-key-pill {
                    background: rgba(45, 212, 191, 0.14);
                    border-color: #2dd4bf;
                    color: #5eead4;
                }
                body.dark-mode .mz-answer-key-pill:hover {
                    background: rgba(45, 212, 191, 0.22);
                }
                body.bright-theme .mz-answer-key-pill {
                    color: #111111 !important;
                    background: rgba(0, 0, 0, 0.08);
                    border-color: rgba(0, 0, 0, 0.45);
                }
                .mz-btn-secondary {
                    padding: 7px 16px; border-radius: 20px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: transparent; color: var(--ui-text, #1e293b); font-family: inherit;
                    font-size: 12.5px; font-weight: 600; cursor: pointer;
                    display: inline-flex; align-items: center; gap: 6px;
                }
                body.dark-mode .mz-btn-secondary { color: #e2e8f0; border-color: #475569; }
                .mz-btn-secondary:hover { border-color: var(--ui-theme-color, #007670); }
                .mz-btn-primary {
                    padding: 7px 20px; border-radius: 20px; border: none;
                    background: var(--ui-theme-color, #007670); color: #ffffff; font-family: inherit;
                    font-size: 12.5px; font-weight: 700; cursor: pointer;
                    display: inline-flex; align-items: center; gap: 7px;
                }
                .mz-btn-primary:hover { background: var(--ui-theme-dark, #0b5a54); }

                body.bright-theme .mz-modal-header,
                body.bright-theme .mz-modal-header .custom-dialog-close,
                body.bright-theme .mz-cat-pill.active,
                body.bright-theme .mz-shape-tile.active,
                body.bright-theme .mz-shape-tile.active i,
                body.bright-theme .mz-tool-pill.active,
                body.bright-theme .mz-btn-primary,
                body.bright-theme .mz-modern-select .arrow-box,
                body.bright-theme .mz-select-option.active {
                    color: #111111 !important;
                }
                body.bright-theme .mz-help-btn:hover,
                body.bright-theme .mz-modal-header .custom-dialog-close:hover {
                    background: rgba(0, 0, 0, 0.14) !important;
                    color: #000000 !important;
                }

                @media (max-width: 820px) {
                    .mz-modal-body { grid-template-columns: 1fr; overflow-y: auto; }
                    .mz-controls-pane { border-inline-end: none; border-bottom: 1px solid var(--ui-border, #e2e8f0); }
                }
            </style>

            <div class="mz-modal-box" id="mz-modal-box" role="dialog" aria-modal="true" aria-labelledby="mz-modal-title">
                <div class="mz-modal-header" id="mz-modal-header" title="${escapeXml(tr('Drag to move'))}">
                    <div id="mz-modal-title" style="display:flex; align-items:center; gap:10px;">
                        <i class="fas fa-route" style="font-size:17px;" aria-hidden="true"></i>
                        <div>
                            <div style="font-size:15px; font-weight:700;">${escapeXml(tr('Parametric Maze Architect'))}</div>
                            <div style="font-size:11px; opacity:0.88;">${escapeXml(tr('Generate solvable vector mazes across 14 topologies & shapes with instant answer keys'))}</div>
                        </div>
                    </div>
                    <div class="mz-header-actions">
                        <button type="button" class="custom-dialog-close mz-help-btn" id="mz-help-btn" data-help-topic="maze-architect" title="${escapeXml(tr('Parametric Maze Architect Help'))}" aria-label="${escapeXml(tr('Parametric Maze Architect Help'))}">
                            <i class="fas fa-question" aria-hidden="true"></i>
                        </button>
                        <button type="button" class="custom-dialog-close" id="mz-close-x" title="${escapeXml(tr('Close'))}" aria-label="${escapeXml(tr('Close'))}">
                            <i class="fas fa-times" aria-hidden="true"></i>
                        </button>
                    </div>
                </div>

                <div class="mz-modal-body">
                    <div class="mz-controls-pane">
                        <div>
                            <div class="mz-field-label"><span>${escapeXml(tr('Maze Topology & Shape'))}</span></div>
                            <div class="mz-cat-bar" id="mz-cat-bar">${catPillsHtml}</div>
                            <div class="mz-shape-grid" id="mz-shape-grid">${shapeTilesHtml}</div>
                        </div>

                        <div class="mz-row-2">
                            <div>
                                <div class="mz-field-label"><span>${escapeXml(tr('Difficulty'))}</span></div>
                                <select id="mz-sel-difficulty" class="mz-select">${diffOptionsHtml}</select>
                            </div>
                            <div>
                                <div class="mz-field-label"><span>${escapeXml(tr('Carving Style'))}</span></div>
                                <select id="mz-sel-algorithm" class="mz-select">${algoOptionsHtml}</select>
                            </div>
                        </div>

                        <div class="mz-slider-row">
                            <div class="mz-slider-head"><span>${escapeXml(tr('Grid Density'))}</span><span id="mz-val-density">${cfg.densityOffset} / 5</span></div>
                            <input type="range" class="mz-range" id="mz-rng-density" min="1" max="5" step="1" value="${cfg.densityOffset}">
                        </div>

                        <div class="mz-row-2">
                            <div>
                                <div class="mz-field-label"><span>${escapeXml(tr('Start / Finish Theme'))}</span></div>
                                <select id="mz-sel-theme" class="mz-select">${themeOptionsHtml}</select>
                            </div>
                            <div>
                                <div class="mz-field-label"><span>${escapeXml(tr('Wall Style'))}</span></div>
                                <select id="mz-sel-wallstyle" class="mz-select">${wallOptionsHtml}</select>
                            </div>
                        </div>

                        <div class="mz-slider-row">
                            <div class="mz-slider-head"><span>${escapeXml(tr('Wall Thickness'))}</span><span id="mz-val-thick">${cfg.wallThickness} px</span></div>
                            <input type="range" class="mz-range" id="mz-rng-thick" min="1.5" max="6.0" step="0.1" value="${cfg.wallThickness}">
                        </div>

                        <div class="mz-row-3">
                            <div>
                                <div class="mz-field-label"><span>${escapeXml(tr('Wall Color'))}</span></div>
                                <button type="button" class="mz-color-chip" id="mz-wall-chip">
                                    <span>${escapeXml(tr('Walls'))}</span>
                                    <span class="mz-swatch-box" id="mz-swatch-wall" style="background:${escapeXml(cfg.wallColor)};"></span>
                                </button>
                            </div>
                            <div>
                                <div class="mz-field-label"><span>${escapeXml(tr('Solution Color'))}</span></div>
                                <button type="button" class="mz-color-chip" id="mz-sol-chip">
                                    <span>${escapeXml(tr('Path'))}</span>
                                    <span class="mz-swatch-box" id="mz-swatch-sol" style="background:${escapeXml(cfg.solutionColor)};"></span>
                                </button>
                            </div>
                            <div>
                                <div class="mz-field-label"><span>${escapeXml(tr('Paper Fill'))}</span></div>
                                <select id="mz-sel-paperfill" class="mz-select">
                                    <option value="white"${cfg.paperFill === 'white' ? ' selected' : ''}>${escapeXml(tr('White'))}</option>
                                    <option value="transparent"${cfg.paperFill === 'transparent' ? ' selected' : ''}>${escapeXml(tr('Transparent'))}</option>
                                </select>
                            </div>
                        </div>

                        <div>
                            <div class="mz-field-label"><span>${escapeXml(tr('Pattern Seed'))}</span></div>
                            <div class="mz-seed-row">
                                <span class="mz-seed-pill" id="mz-seed-readout">#${cfg.seed}</span>
                                <button type="button" class="mz-action-btn" id="mz-seed-rand-btn">
                                    <i class="fas fa-dice" aria-hidden="true"></i>
                                    <span>${escapeXml(tr('Randomize'))}</span>
                                </button>
                            </div>
                        </div>

                        <label class="mz-check-label">
                            <input type="checkbox" id="mz-chk-frame"${cfg.showFrameTitle ? ' checked' : ''}>
                            <span>${escapeXml(tr('Show Decorative Frame & Title'))}</span>
                        </label>
                        <input type="text" class="mz-input" id="mz-title-input" value="${escapeXml(cfg.titleText)}" placeholder="${escapeXml(tr('Can You Solve the Maze?'))}"${cfg.showFrameTitle ? '' : ' style="display:none;"'}>
                    </div>

                    <div class="mz-preview-pane">
                        <div class="mz-preview-card">
                            <div class="mz-preview-toolbar">
                                <div style="display:flex; align-items:center; gap:6px;">
                                    <button type="button" class="mz-tool-pill${cfg.showSolution ? ' active' : ''}" id="mz-toggle-sol-btn">
                                        <i class="fas fa-route" aria-hidden="true"></i>
                                        <span>${escapeXml(tr('Show Solution Path'))}</span>
                                    </button>
                                    <button type="button" class="mz-tool-pill" id="mz-toolbar-rand-btn">
                                        <i class="fas fa-dice" aria-hidden="true"></i>
                                        <span>${escapeXml(tr('Randomize'))}</span>
                                    </button>
                                </div>
                                <span class="mz-badge" id="mz-output-badge"></span>
                            </div>

                            <div class="mz-stage-host" id="mz-stage-host"></div>

                            <div class="mz-status-bar">
                                <span id="mz-status-left"></span>
                                <span id="mz-status-right"></span>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="mz-modal-footer">
                    <button type="button" class="mz-btn-secondary" id="mz-download-btn">
                        <i class="fas fa-download" aria-hidden="true"></i>
                        <span>${escapeXml(tr('Download SVG'))}</span>
                    </button>

                    <label class="mz-check-label mz-answer-key-pill" style="${editEl ? 'display:none;' : ''}">
                        <input type="checkbox" id="mz-chk-answer-page"${cfg.createAnswerKeyPage ? ' checked' : ''}>
                        <span>${escapeXml(tr('Create Answer Key on New Page'))}</span>
                    </label>

                    <div class="mz-footer-right">
                        <button type="button" class="mz-btn-secondary" id="mz-cancel-btn">${escapeXml(tr('Cancel'))}</button>
                        <button type="button" class="mz-btn-primary" id="mz-insert-btn">
                            <i class="fas fa-check" aria-hidden="true"></i>
                            <span>${escapeXml(editEl ? tr('Update Maze') : tr('Insert Maze'))}</span>
                        </button>
                    </div>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        const modalBox = overlay.querySelector('#mz-modal-box');
        const headerEl = overlay.querySelector('#mz-modal-header');
        const teardownDrag = makeModalDraggable(modalBox, headerEl);
        const selectCtrl = enhanceSelectControls(overlay);

        const stageHost = overlay.querySelector('#mz-stage-host');
        const outputBadge = overlay.querySelector('#mz-output-badge');
        const statusLeft = overlay.querySelector('#mz-status-left');
        const statusRight = overlay.querySelector('#mz-status-right');
        const toggleSolBtn = overlay.querySelector('#mz-toggle-sol-btn');
        const titleInp = overlay.querySelector('#mz-title-input');

        const rebuildAndRender = (visualOnly) => {
            if (!visualOnly || !currentMaze) {
                currentMaze = generateMaze(cfg);
            } else {
                currentMaze.cfg = Object.assign({}, currentMaze.cfg, cfg);
            }
            const svg = renderMazeSvg(currentMaze, cfg);
            stageHost.innerHTML = svg;

            const steps = currentMaze.solved.solutionSteps;
            const totalCells = currentMaze.graph.cells.length;
            outputBadge.textContent = tr('Vector SVG - {0} Steps', [steps]);
            statusLeft.textContent = tr('{0} Cells - Pure Vector SVG (800 x 800)', [totalCells]);
            statusRight.textContent = `${tr('Seed')} #${cfg.seed}`;
            toggleSolBtn.classList.toggle('active', !!cfg.showSolution);
        };

        // Category pills
        overlay.querySelectorAll('#mz-cat-bar .mz-cat-pill').forEach(pill => {
            pill.addEventListener('click', () => {
                activeCat = pill.getAttribute('data-cat') || 'all';
                overlay.querySelectorAll('#mz-cat-bar .mz-cat-pill').forEach(p => p.classList.toggle('active', p === pill));
                overlay.querySelectorAll('#mz-shape-grid .mz-shape-tile').forEach(tile => {
                    const cat = tile.getAttribute('data-cat');
                    tile.style.display = (activeCat === 'all' || cat === activeCat) ? '' : 'none';
                });
            });
        });

        // Shape tiles
        overlay.querySelectorAll('#mz-shape-grid .mz-shape-tile').forEach(tile => {
            tile.addEventListener('click', () => {
                cfg.shapeId = tile.getAttribute('data-shape') || 'rectangular';
                overlay.querySelectorAll('#mz-shape-grid .mz-shape-tile').forEach(t => t.classList.toggle('active', t === tile));
                rebuildAndRender(false);
            });
        });

        // Structural controls
        overlay.querySelector('#mz-sel-difficulty').addEventListener('change', (e) => {
            cfg.difficulty = e.target.value || 'medium';
            rebuildAndRender(false);
        });
        overlay.querySelector('#mz-sel-algorithm').addEventListener('change', (e) => {
            cfg.algorithm = e.target.value || 'backtracker';
            rebuildAndRender(false);
        });
        overlay.querySelector('#mz-rng-density').addEventListener('input', (e) => {
            cfg.densityOffset = Math.round(clamp(e.target.value, 1, 5));
            overlay.querySelector('#mz-val-density').textContent = `${cfg.densityOffset} / 5`;
            rebuildAndRender(false);
        });

        // Theme & Frame controls (frame/theme affects maxR spacing slightly so regenerate cleanly)
        overlay.querySelector('#mz-sel-theme').addEventListener('change', (e) => {
            cfg.themePair = e.target.value || 'arrows';
            rebuildAndRender(false);
        });
        overlay.querySelector('#mz-chk-frame').addEventListener('change', (e) => {
            cfg.showFrameTitle = !!e.target.checked;
            titleInp.style.display = cfg.showFrameTitle ? '' : 'none';
            rebuildAndRender(false);
        });
        titleInp.addEventListener('input', () => {
            cfg.titleText = titleInp.value;
            rebuildAndRender(false);
        });

        // Purely visual controls (no maze topology reshuffle needed!)
        overlay.querySelector('#mz-sel-wallstyle').addEventListener('change', (e) => {
            cfg.wallStyle = e.target.value || 'rounded';
            rebuildAndRender(true);
        });
        overlay.querySelector('#mz-rng-thick').addEventListener('input', (e) => {
            cfg.wallThickness = Number(clamp(e.target.value, 1.5, 6.0).toFixed(1));
            overlay.querySelector('#mz-val-thick').textContent = `${cfg.wallThickness} px`;
            rebuildAndRender(true);
        });
        overlay.querySelector('#mz-sel-paperfill').addEventListener('change', (e) => {
            cfg.paperFill = e.target.value === 'transparent' ? 'transparent' : 'white';
            rebuildAndRender(true);
        });

        const randomizeSeed = () => {
            cfg.seed = Math.floor(10000 + Math.random() * 899999);
            overlay.querySelector('#mz-seed-readout').textContent = `#${cfg.seed}`;
            rebuildAndRender(false);
        };
        overlay.querySelector('#mz-seed-rand-btn').addEventListener('click', randomizeSeed);
        overlay.querySelector('#mz-toolbar-rand-btn').addEventListener('click', randomizeSeed);

        toggleSolBtn.addEventListener('click', () => {
            cfg.showSolution = !cfg.showSolution;
            rebuildAndRender(true);
        });

        const ansChk = overlay.querySelector('#mz-chk-answer-page');
        if (ansChk) {
            ansChk.addEventListener('change', (e) => {
                cfg.createAnswerKeyPage = !!e.target.checked;
            });
        }

        // CustomColorPicker swatches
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
        bindColorChip('#mz-wall-chip', '#mz-swatch-wall', 'wallColor');
        bindColorChip('#mz-sol-chip', '#mz-swatch-sol', 'solutionColor');

        // Help, Close, Escape & XP Attention Pulse
        overlay.querySelector('#mz-help-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            selectCtrl.closeAll();
            if (window.OpenPublisherHelp && typeof window.OpenPublisherHelp.open === 'function') {
                window.OpenPublisherHelp.open('maze-architect');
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

        overlay.querySelector('#mz-close-x').addEventListener('click', closeModal);
        overlay.querySelector('#mz-cancel-btn').addEventListener('click', closeModal);
        overlay.addEventListener('mousedown', (e) => {
            if (window.CustomColorPicker && window.CustomColorPicker.isOpen) return;
            if (e.target === overlay) {
                if (typeof window.triggerModalPulse === 'function') window.triggerModalPulse(modalBox);
                else if (typeof window.triggerModalAttentionFlash === 'function') window.triggerModalAttentionFlash(modalBox);
            }
        });

        // Download SVG
        overlay.querySelector('#mz-download-btn').addEventListener('click', () => {
            if (!currentMaze) currentMaze = generateMaze(cfg);
            const svg = renderMazeSvg(currentMaze, cfg);
            const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            let suffix = '';
            if (cfg.showSolution) suffix = '-solution';
            a.href = url;
            a.download = `openpublisher-maze-${cfg.shapeId}-${cfg.seed}${suffix}.svg`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1500);
        });

        // Insert / Update Maze
        overlay.querySelector('#mz-insert-btn').addEventListener('click', () => {
            if (!currentMaze) currentMaze = generateMaze(cfg);
            const mazeCopy = currentMaze;
            const cfgCopy = Object.assign({}, cfg);
            closeModal();
            insertOrUpdateMazeInDocument(mazeCopy, cfgCopy, editEl);
        });

        selectCtrl.syncAll();
        rebuildAndRender(false);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', installCanvasHandlers);
    } else {
        installCanvasHandlers();
    }

    window.MazeArchitectStudio = {
        showModal,
        generateMaze,
        renderMazeSvg
    };
})(window);
