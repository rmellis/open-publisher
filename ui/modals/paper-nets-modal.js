// OpenPublisher - Paper Engineering & 3D Nets Studio (v5.34.4)
// Parametric die-cut boxes, gift envelopes, table tents, pyramids, cubes, and hexagonal favor boxes
// with true-to-scale 96 DPI mm/inch SVG blueprints, Cricut/Silhouette SVG export, live hierarchical
// 3D Fold Simulator (Rodrigues hinge kinematics + drag-to-orbit), and double-click re-editing.

(function (window) {
    'use strict';

    const MM_TO_PX = 96 / 25.4; // Exact 96 DPI physical CSS baseline (3.779527559 px/mm)
    const IN_TO_MM = 25.4;
    const OVERLAY_ID = 'op-paper-nets-modal';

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

    function fmtNum(n, digits) {
        return Number(n || 0).toFixed(digits != null ? digits : 2);
    }

    function normalizeHexColor(raw, fallback) {
        const fb = fallback || '#007670';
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

    function resolveThemeColor() {
        try {
            const raw = getComputedStyle(document.documentElement).getPropertyValue('--ui-theme-color').trim();
            if (raw && (raw.startsWith('#') || raw.startsWith('rgb'))) return normalizeHexColor(raw, '#007670');
        } catch (_) {}
        return '#007670';
    }

    // =========================================================================
    // 1. MODEL CATALOG & PARAMETER DEFINITIONS (ALL INTERNAL UNITS IN MM)
    // =========================================================================
    const MODEL_SPECS = {
        'tuck-box': {
            id: 'tuck-box',
            name: 'Tuck-Top Box',
            icon: 'fa-box-open',
            defaults: { length: 60, width: 40, height: 80, tabWidth: 12 },
            fields: [
                { key: 'length', label: 'Length (Front)', min: 20, max: 200 },
                { key: 'width', label: 'Width (Depth)', min: 15, max: 160 },
                { key: 'height', label: 'Height', min: 25, max: 240 },
                { key: 'tabWidth', label: 'Tab Width', min: 6, max: 25 }
            ]
        },
        'gift-envelope': {
            id: 'gift-envelope',
            name: 'Gift Envelope',
            icon: 'fa-envelope-open',
            defaults: { length: 130, height: 90, flapDepth: 45, tabWidth: 14 },
            fields: [
                { key: 'length', label: 'Envelope Width', min: 50, max: 230 },
                { key: 'height', label: 'Pocket Height', min: 40, max: 180 },
                { key: 'flapDepth', label: 'Top Flap Depth', min: 18, max: 110 },
                { key: 'tabWidth', label: 'Glue Strip', min: 8, max: 28 }
            ]
        },
        'table-tent': {
            id: 'table-tent',
            name: 'Table Tent',
            icon: 'fa-campground',
            defaults: { length: 120, height: 85, width: 50, tabWidth: 14 },
            fields: [
                { key: 'length', label: 'Card Width', min: 45, max: 240 },
                { key: 'height', label: 'Face Height', min: 35, max: 180 },
                { key: 'width', label: 'Base Spread', min: 20, max: 140 },
                { key: 'tabWidth', label: 'Bottom Glue Tab', min: 8, max: 28 }
            ]
        },
        'pyramid-tent': {
            id: 'pyramid-tent',
            name: 'Pyramid Tent',
            icon: 'fa-mountain',
            defaults: { length: 70, height: 95, tabWidth: 12 },
            fields: [
                { key: 'length', label: 'Base Square', min: 30, max: 160 },
                { key: 'height', label: 'Slant Height', min: 35, max: 200 },
                { key: 'tabWidth', label: 'Glue Flap', min: 6, max: 24 }
            ]
        },
        'cube-box': {
            id: 'cube-box',
            name: 'Keepsake Cube',
            icon: 'fa-cube',
            defaults: { length: 65, tabWidth: 11 },
            fields: [
                { key: 'length', label: 'Cube Edge', min: 25, max: 150 },
                { key: 'tabWidth', label: 'Glue Tabs', min: 6, max: 24 }
            ]
        },
        'hex-prism': {
            id: 'hex-prism',
            name: 'Hexagonal Box',
            icon: 'fa-dice-d6',
            defaults: { length: 36, height: 75, tabWidth: 10 },
            fields: [
                { key: 'length', label: 'Hex Side Width', min: 18, max: 75 },
                { key: 'height', label: 'Box Height', min: 25, max: 190 },
                { key: 'tabWidth', label: 'Glue Strip', min: 6, max: 20 }
            ]
        }
    };

    const PANEL_FILL_PRESETS = [
        { id: 'none', label: 'Transparent (None)', color: 'none' },
        { id: 'white', label: 'Crisp White Card', color: '#ffffff' },
        { id: 'cream', label: 'Warm Cream Ivory', color: '#faf3e3' },
        { id: 'kraft', label: 'Natural Brown Kraft', color: '#e6cfa8' },
        { id: 'pastel', label: 'Soft Mint Tint', color: '#e6f6f4' },
        { id: 'custom', label: 'Custom Fill Color', color: '#f8fafc' }
    ];

    const LINE_WEIGHT_OPTIONS = [
        { id: '0.35', label: 'Thin (0.35 mm)', mm: 0.35 },
        { id: '0.50', label: 'Medium (0.50 mm)', mm: 0.50 },
        { id: '0.70', label: 'Bold (0.70 mm)', mm: 0.70 }
    ];

    function normalizeConfig(raw) {
        const c = raw || {};
        const modelId = MODEL_SPECS[c.modelId] ? c.modelId : 'tuck-box';
        const spec = MODEL_SPECS[modelId];
        const defs = spec.defaults;

        let length = clamp(c.length != null ? c.length : defs.length, 15, 260);
        let width = clamp(c.width != null ? c.width : (defs.width || 40), 12, 200);
        let height = clamp(c.height != null ? c.height : (defs.height || 80), 18, 260);
        let flapDepth = clamp(c.flapDepth != null ? c.flapDepth : (defs.flapDepth || 45), 15, 130);
        let tabWidth = clamp(c.tabWidth != null ? c.tabWidth : (defs.tabWidth || 12), 5, 30);

        spec.fields.forEach(f => {
            if (f.key === 'length') length = clamp(length, f.min, f.max);
            if (f.key === 'width') width = clamp(width, f.min, f.max);
            if (f.key === 'height') height = clamp(height, f.min, f.max);
            if (f.key === 'flapDepth') flapDepth = clamp(flapDepth, f.min, f.max);
            if (f.key === 'tabWidth') tabWidth = clamp(tabWidth, f.min, f.max);
        });

        // Geometric triangle-inequality safety guards
        if (modelId === 'table-tent') {
            width = Math.min(width, Math.max(18, 2 * height - 10));
        } else if (modelId === 'pyramid-tent') {
            height = Math.max(height, Math.ceil(length * 0.56));
        }

        const fillPreset = PANEL_FILL_PRESETS.some(p => p.id === c.fillPreset) ? c.fillPreset : 'white';
        const presetObj = PANEL_FILL_PRESETS.find(p => p.id === fillPreset);
        const panelFill = fillPreset === 'custom'
            ? normalizeHexColor(c.panelFill, '#f8fafc')
            : (presetObj ? presetObj.color : '#ffffff');

        return {
            modelId,
            units: c.units === 'in' ? 'in' : 'mm',
            length,
            width,
            height,
            flapDepth,
            tabWidth,
            fillPreset,
            panelFill,
            cutColor: normalizeHexColor(c.cutColor, '#111827'),
            scoreColor: normalizeHexColor(c.scoreColor, resolveThemeColor()),
            lineWeight: ['0.35', '0.50', '0.70'].includes(String(c.lineWeight)) ? String(c.lineWeight) : '0.50',
            showGuides: c.showGuides != null ? !!c.showGuides : true,
            showLegend: c.showLegend != null ? !!c.showLegend : true,
            autoFitPage: c.autoFitPage != null ? !!c.autoFitPage : false
        };
    }

    // =========================================================================
    // 2. POLYGON & HINGE TREE BUILDERS FOR ALL 6 PARAMETRIC MODELS
    // =========================================================================
    // Convention: In 2D SVG (x right, y down), walking CLOCKWISE around a parent polygon
    // gives directed edge A -> B such that the outward child lies to the left of A -> B,
    // and positive foldAngle (> 0 rad) folds UPWARD (+Y in 3D tabletop space).

    function makeTrapAlongEdge(pA, pB, depth, taper) {
        const dx = pB[0] - pA[0];
        const dy = pB[1] - pA[1];
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        // Left-hand outward normal in SVG (x right, y down) for clockwise parent edge A -> B
        const nx = uy;
        const ny = -ux;
        const tap = Math.min(taper != null ? taper : depth * 0.82, len * 0.42);
        return [
            [pA[0], pA[1]],
            [pA[0] + ux * tap + nx * depth, pA[1] + uy * tap + ny * depth],
            [pB[0] - ux * tap + nx * depth, pB[1] - uy * tap + ny * depth],
            [pB[0], pB[1]]
        ];
    }

    function makeRoundedTongueAlongEdge(pA, pB, depth, steps) {
        const dx = pB[0] - pA[0];
        const dy = pB[1] - pA[1];
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        const nx = uy;
        const ny = -ux;
        const r = Math.min(depth * 0.78, len * 0.25);
        const pts = [[pA[0], pA[1]]];
        const nSteps = steps || 5;
        // Quarter-circle corner 1 (left/A side)
        const c1x = pA[0] + ux * r + nx * (depth - r);
        const c1y = pA[1] + uy * r + ny * (depth - r);
        for (let i = 0; i <= nSteps; i++) {
            const a = Math.PI - (Math.PI / 2) * (i / nSteps);
            const lx = Math.cos(a) * r;
            const ly = Math.sin(a) * r;
            pts.push([c1x + ux * lx + nx * ly, c1y + uy * lx + ny * ly]);
        }
        // Quarter-circle corner 2 (right/B side)
        const c2x = pB[0] - ux * r + nx * (depth - r);
        const c2y = pB[1] - uy * r + ny * (depth - r);
        for (let i = 0; i <= nSteps; i++) {
            const a = (Math.PI / 2) - (Math.PI / 2) * (i / nSteps);
            const lx = Math.cos(a) * r;
            const ly = Math.sin(a) * r;
            pts.push([c2x + ux * lx + nx * ly, c2y + uy * lx + ny * ly]);
        }
        pts.push([pB[0], pB[1]]);
        return pts;
    }

    function createNode(opts) {
        return {
            id: opts.id,
            kind: opts.kind || 'panel', // 'panel' | 'tab'
            label: opts.label || '',
            upsideDown: !!opts.upsideDown,
            pts: opts.pts,
            hingeA: opts.hingeA || null,
            hingeB: opts.hingeB || null,
            foldAngle: opts.foldAngle || 0,
            safeRect: opts.safeRect || null,
            rootPitch: opts.rootPitch || 0, // optional whole-object 3D stand-up rotation
            children: []
        };
    }

    function attachChild(parent, child) {
        parent.children.push(child);
        return child;
    }

    function buildTuckBoxTree(cfg) {
        const L = cfg.length, W = cfg.width, H = cfg.height, T = cfg.tabWidth;
        const D = Math.min(W * 0.72, L * 0.48);

        // Back panel is root; rotates upright (-90 deg around X) as it folds so box stands on its bottom!
        const back = createNode({
            id: 'back',
            label: 'BACK',
            pts: [[W, 0], [W + L, 0], [W + L, H], [W, H]],
            safeRect: { x: W + 3.5, y: 3.5, w: Math.max(4, L - 7), h: Math.max(4, H - 7) },
            rootPitch: -Math.PI / 2
        });

        // Left panel (hinge clockwise on Back: (W, H) -> (W, 0))
        const left = attachChild(back, createNode({
            id: 'left',
            label: 'LEFT',
            pts: [[0, 0], [W, 0], [W, H], [0, H]],
            hingeA: [W, H],
            hingeB: [W, 0],
            foldAngle: Math.PI / 2,
            safeRect: { x: 3.5, y: 3.5, w: Math.max(4, W - 7), h: Math.max(4, H - 7) }
        }));

        // Side glue tab on Left's outer edge ((0, H) -> (0, 0))
        attachChild(left, createNode({
            id: 'side-glue',
            kind: 'tab',
            label: 'GLUE',
            pts: makeTrapAlongEdge([0, H], [0, 0], T, Math.min(T, H * 0.2)),
            hingeA: [0, H],
            hingeB: [0, 0],
            foldAngle: Math.PI / 2
        }));

        // Top & Bottom dust flaps on Left
        attachChild(left, createNode({
            id: 'top-dust-l',
            kind: 'tab',
            pts: makeTrapAlongEdge([0, 0], [W, 0], D, Math.min(D * 0.45, W * 0.28)),
            hingeA: [0, 0],
            hingeB: [W, 0],
            foldAngle: Math.PI / 2
        }));
        attachChild(left, createNode({
            id: 'bot-dust-l',
            kind: 'tab',
            pts: makeTrapAlongEdge([W, H], [0, H], D, Math.min(D * 0.45, W * 0.28)),
            hingeA: [W, H],
            hingeB: [0, H],
            foldAngle: Math.PI / 2
        }));

        // Right panel (hinge clockwise on Back: (W + L, 0) -> (W + L, H))
        const right = attachChild(back, createNode({
            id: 'right',
            label: 'RIGHT',
            pts: [[W + L, 0], [2 * W + L, 0], [2 * W + L, H], [W + L, H]],
            hingeA: [W + L, 0],
            hingeB: [W + L, H],
            foldAngle: Math.PI / 2,
            safeRect: { x: W + L + 3.5, y: 3.5, w: Math.max(4, W - 7), h: Math.max(4, H - 7) }
        }));

        attachChild(right, createNode({
            id: 'top-dust-r',
            kind: 'tab',
            pts: makeTrapAlongEdge([W + L, 0], [2 * W + L, 0], D, Math.min(D * 0.45, W * 0.28)),
            hingeA: [W + L, 0],
            hingeB: [2 * W + L, 0],
            foldAngle: Math.PI / 2
        }));
        attachChild(right, createNode({
            id: 'bot-dust-r',
            kind: 'tab',
            pts: makeTrapAlongEdge([2 * W + L, H], [W + L, H], D, Math.min(D * 0.45, W * 0.28)),
            hingeA: [2 * W + L, H],
            hingeB: [W + L, H],
            foldAngle: Math.PI / 2
        }));

        // Front panel hinged from Right ((2W + L, 0) -> (2W + L, H))
        const front = attachChild(right, createNode({
            id: 'front',
            label: 'FRONT',
            pts: [[2 * W + L, 0], [2 * W + 2 * L, 0], [2 * W + 2 * L, H], [2 * W + L, H]],
            hingeA: [2 * W + L, 0],
            hingeB: [2 * W + L, H],
            foldAngle: Math.PI / 2,
            safeRect: { x: 2 * W + L + 3.5, y: 3.5, w: Math.max(4, L - 7), h: Math.max(4, H - 7) }
        }));

        // Top Lid hinged from Back ((W, 0) -> (W + L, 0))
        const topLid = attachChild(back, createNode({
            id: 'top-lid',
            label: 'TOP',
            pts: [[W, -W], [W + L, -W], [W + L, 0], [W, 0]],
            hingeA: [W, 0],
            hingeB: [W + L, 0],
            foldAngle: Math.PI / 2,
            safeRect: { x: W + 3.5, y: -W + 3.5, w: Math.max(4, L - 7), h: Math.max(4, W - 7) }
        }));

        attachChild(topLid, createNode({
            id: 'top-tuck',
            kind: 'tab',
            pts: makeRoundedTongueAlongEdge([W, -W], [W + L, -W], T, 5),
            hingeA: [W, -W],
            hingeB: [W + L, -W],
            foldAngle: Math.PI / 2
        }));

        // Bottom Lid hinged from Front ((2W + 2L, H) -> (2W + L, H))
        const botLid = attachChild(front, createNode({
            id: 'bot-lid',
            label: 'BOTTOM',
            pts: [[2 * W + L, H], [2 * W + 2 * L, H], [2 * W + 2 * L, H + W], [2 * W + L, H + W]],
            hingeA: [2 * W + 2 * L, H],
            hingeB: [2 * W + L, H],
            foldAngle: Math.PI / 2
        }));

        attachChild(botLid, createNode({
            id: 'bot-tuck',
            kind: 'tab',
            pts: makeRoundedTongueAlongEdge([2 * W + 2 * L, H + W], [2 * W + L, H + W], T, 5),
            hingeA: [2 * W + 2 * L, H + W],
            hingeB: [2 * W + L, H + W],
            foldAngle: Math.PI / 2
        }));

        return back;
    }

    function buildGiftEnvelopeTree(cfg) {
        const L = cfg.length, H = cfg.height, F = cfg.flapDepth, T = cfg.tabWidth;
        const B = Math.round(H * 0.64);

        const front = createNode({
            id: 'env-front',
            label: 'FRONT',
            pts: [[0, 0], [L, 0], [L, H], [0, H]],
            safeRect: { x: 5, y: 5, w: Math.max(6, L - 10), h: Math.max(6, H - 10) },
            rootPitch: -Math.PI * 0.36
        });

        attachChild(front, createNode({
            id: 'env-glue-l',
            kind: 'tab',
            label: 'GLUE',
            pts: makeTrapAlongEdge([0, H], [0, 0], T, Math.min(12, H * 0.22)),
            hingeA: [0, H],
            hingeB: [0, 0],
            foldAngle: (176 * Math.PI) / 180
        }));

        attachChild(front, createNode({
            id: 'env-glue-r',
            kind: 'tab',
            label: 'GLUE',
            pts: makeTrapAlongEdge([L, 0], [L, H], T, Math.min(12, H * 0.22)),
            hingeA: [L, 0],
            hingeB: [L, H],
            foldAngle: (176 * Math.PI) / 180
        }));

        // Bottom pocket panel with subtle side taper
        attachChild(front, createNode({
            id: 'env-pocket',
            label: 'BACK POCKET',
            upsideDown: true,
            pts: [[L, H], [L - 5, H + B], [5, H + B], [0, H]],
            hingeA: [L, H],
            hingeB: [0, H],
            foldAngle: (178 * Math.PI) / 180
        }));

        // Pointed V-flap with smooth rounded tip
        const tipR = Math.min(8, L * 0.08, F * 0.2);
        const flapPts = [
            [0, 0],
            [L * 0.5 - tipR, -F + tipR * 0.45],
            [L * 0.5, -F],
            [L * 0.5 + tipR, -F + tipR * 0.45],
            [L, 0]
        ];
        attachChild(front, createNode({
            id: 'env-top-flap',
            label: 'SEAL FLAP',
            pts: flapPts,
            hingeA: [0, 0],
            hingeB: [L, 0],
            foldAngle: (172 * Math.PI) / 180
        }));

        return front;
    }

    function buildTableTentTree(cfg) {
        const L = cfg.length, H = cfg.height, W = cfg.width, T = cfg.tabWidth;
        const alpha = Math.acos(Math.min(0.95, (W / 2) / H));

        // Base sits flat on the table (y in [2H, 2H + W])
        const base = createNode({
            id: 'tent-base',
            label: 'BASE',
            pts: [[0, 2 * H], [L, 2 * H], [L, 2 * H + W], [0, 2 * H + W]]
        });

        // Front face hinged along (0, 2H) -> (L, 2H)
        const front = attachChild(base, createNode({
            id: 'tent-front',
            label: 'FRONT',
            pts: [[0, H], [L, H], [L, 2 * H], [0, 2 * H]],
            hingeA: [0, 2 * H],
            hingeB: [L, 2 * H],
            foldAngle: Math.PI - alpha,
            safeRect: { x: 5, y: H + 5, w: Math.max(6, L - 10), h: Math.max(6, H - 10) }
        }));

        // Back face hinged from Front at top ridge (0, H) -> (L, H)
        attachChild(front, createNode({
            id: 'tent-back',
            label: 'BACK (UPSIDE DOWN)',
            upsideDown: true,
            pts: [[0, 0], [L, 0], [L, H], [0, H]],
            hingeA: [0, H],
            hingeB: [L, H],
            foldAngle: 2 * alpha,
            safeRect: { x: 5, y: 5, w: Math.max(6, L - 10), h: Math.max(6, H - 10) }
        }));

        // Bottom glue strip hinged from Base ((L, 2H + W) -> (0, 2H + W))
        attachChild(base, createNode({
            id: 'tent-glue',
            kind: 'tab',
            label: 'GLUE',
            pts: makeTrapAlongEdge([L, 2 * H + W], [0, 2 * H + W], T, Math.min(T, L * 0.14)),
            hingeA: [L, 2 * H + W],
            hingeB: [0, 2 * H + W],
            foldAngle: Math.PI - alpha
        }));

        return base;
    }

    function buildPyramidTentTree(cfg) {
        const L = cfg.length, H = cfg.height, T = cfg.tabWidth;
        const alpha = Math.acos(Math.min(0.94, (L / 2) / H));
        const baseFold = Math.PI - alpha;
        // Exact dihedral fold angle along slant edge of square pyramid
        const cosSlantDihedral = -(Math.cos(alpha) * Math.cos(alpha));
        const slantInterior = Math.acos(Math.max(-0.95, Math.min(0.95, cosSlantDihedral)));
        const tabFold = Math.PI - slantInterior;

        const base = createNode({
            id: 'pyr-base',
            label: 'BASE',
            pts: [[0, 0], [L, 0], [L, L], [0, L]]
        });

        const faces = [
            { id: 'pyr-n', label: 'SIDE 1', a: [0, 0], b: [L, 0], apex: [L / 2, -H] },
            { id: 'pyr-e', label: 'SIDE 2', a: [L, 0], b: [L, L], apex: [L + H, L / 2] },
            { id: 'pyr-s', label: 'SIDE 3', a: [L, L], b: [0, L], apex: [L / 2, L + H] },
            { id: 'pyr-w', label: 'SIDE 4', a: [0, L], b: [0, 0], apex: [-H, L / 2] }
        ];

        faces.forEach(f => {
            const tri = attachChild(base, createNode({
                id: f.id,
                label: f.label,
                pts: [f.a, f.apex, f.b],
                hingeA: f.a,
                hingeB: f.b,
                foldAngle: baseFold
            }));
            // Tapered glue tab on right-hand clockwise slant edge (apex -> b)
            attachChild(tri, createNode({
                id: f.id + '-glue',
                kind: 'tab',
                label: 'GLUE',
                pts: makeTrapAlongEdge(f.apex, f.b, T, Math.min(T * 1.15, H * 0.25)),
                hingeA: f.apex,
                hingeB: f.b,
                foldAngle: tabFold
            }));
        });

        return base;
    }

    function buildCubeBoxTree(cfg) {
        const L = cfg.length, T = cfg.tabWidth;
        const inset = (x, y) => ({ x: x + 3.5, y: y + 3.5, w: Math.max(4, L - 7), h: Math.max(4, L - 7) });

        const bottom = createNode({
            id: 'cube-bottom',
            label: 'BOTTOM',
            pts: [[0, 0], [L, 0], [L, L], [0, L]],
            safeRect: inset(0, 0)
        });

        const back = attachChild(bottom, createNode({
            id: 'cube-back',
            label: 'BACK',
            pts: [[0, -L], [L, -L], [L, 0], [0, 0]],
            hingeA: [0, 0],
            hingeB: [L, 0],
            foldAngle: Math.PI / 2,
            safeRect: inset(0, -L)
        }));

        const topLid = attachChild(back, createNode({
            id: 'cube-top',
            label: 'TOP LID',
            pts: [[0, -2 * L], [L, -2 * L], [L, -L], [0, -L]],
            hingeA: [0, -L],
            hingeB: [L, -L],
            foldAngle: Math.PI / 2,
            safeRect: inset(0, -2 * L)
        }));

        // 3 tabs on Top Lid (left, right, rounded front tuck)
        attachChild(topLid, createNode({
            id: 'cube-top-tuck',
            kind: 'tab',
            pts: makeRoundedTongueAlongEdge([0, -2 * L], [L, -2 * L], T, 5),
            hingeA: [0, -2 * L],
            hingeB: [L, -2 * L],
            foldAngle: Math.PI / 2
        }));
        attachChild(topLid, createNode({
            id: 'cube-top-tl',
            kind: 'tab',
            pts: makeTrapAlongEdge([0, -L], [0, -2 * L], T, T),
            hingeA: [0, -L],
            hingeB: [0, -2 * L],
            foldAngle: Math.PI / 2
        }));
        attachChild(topLid, createNode({
            id: 'cube-top-tr',
            kind: 'tab',
            pts: makeTrapAlongEdge([L, -2 * L], [L, -L], T, T),
            hingeA: [L, -2 * L],
            hingeB: [L, -L],
            foldAngle: Math.PI / 2
        }));

        // Front
        attachChild(bottom, createNode({
            id: 'cube-front',
            label: 'FRONT',
            pts: [[0, L], [L, L], [L, 2 * L], [0, 2 * L]],
            hingeA: [L, L],
            hingeB: [0, L],
            foldAngle: Math.PI / 2,
            safeRect: inset(0, L)
        }));

        // Left + 2 non-overlapping 45-deg mitered side glue tabs
        const left = attachChild(bottom, createNode({
            id: 'cube-left',
            label: 'LEFT',
            pts: [[-L, 0], [0, 0], [0, L], [-L, L]],
            hingeA: [0, L],
            hingeB: [0, 0],
            foldAngle: Math.PI / 2,
            safeRect: inset(-L, 0)
        }));
        attachChild(left, createNode({
            id: 'cube-left-gt',
            kind: 'tab',
            label: 'GLUE',
            pts: makeTrapAlongEdge([-L, 0], [0, 0], T, T),
            hingeA: [-L, 0],
            hingeB: [0, 0],
            foldAngle: Math.PI / 2
        }));
        attachChild(left, createNode({
            id: 'cube-left-gb',
            kind: 'tab',
            label: 'GLUE',
            pts: makeTrapAlongEdge([0, L], [-L, L], T, T),
            hingeA: [0, L],
            hingeB: [-L, L],
            foldAngle: Math.PI / 2
        }));

        // Right + 2 non-overlapping 45-deg mitered side glue tabs
        const right = attachChild(bottom, createNode({
            id: 'cube-right',
            label: 'RIGHT',
            pts: [[L, 0], [2 * L, 0], [2 * L, L], [L, L]],
            hingeA: [L, 0],
            hingeB: [L, L],
            foldAngle: Math.PI / 2,
            safeRect: inset(L, 0)
        }));
        attachChild(right, createNode({
            id: 'cube-right-gt',
            kind: 'tab',
            label: 'GLUE',
            pts: makeTrapAlongEdge([L, 0], [2 * L, 0], T, T),
            hingeA: [L, 0],
            hingeB: [2 * L, 0],
            foldAngle: Math.PI / 2
        }));
        attachChild(right, createNode({
            id: 'cube-right-gb',
            kind: 'tab',
            label: 'GLUE',
            pts: makeTrapAlongEdge([2 * L, L], [L, L], T, T),
            hingeA: [2 * L, L],
            hingeB: [L, L],
            foldAngle: Math.PI / 2
        }));

        return bottom;
    }

    function buildHexPrismTree(cfg) {
        const L = cfg.length, H = cfg.height, T = Math.min(cfg.tabWidth, L * 0.42);
        const s3 = Math.sqrt(3) / 2;

        // Regular hexagonal Base attached below Wall 2 (x in [2L, 3L], y = H)
        const basePts = [
            [2 * L, H],
            [3 * L, H],
            [3.5 * L, H + s3 * L],
            [3 * L, H + 2 * s3 * L],
            [2 * L, H + 2 * s3 * L],
            [1.5 * L, H + s3 * L]
        ];
        const hexBase = createNode({
            id: 'hex-base',
            label: 'BASE',
            pts: basePts
        });

        const sideLabels = ['SIDE 1', 'SIDE 2', 'SIDE 3', 'SIDE 4', 'SIDE 5', 'SIDE 6'];
        const makeWall = (idx) => createNode({
            id: 'hex-w' + idx,
            label: sideLabels[idx] || 'SIDE 1',
            pts: [[idx * L, 0], [(idx + 1) * L, 0], [(idx + 1) * L, H], [idx * L, H]],
            safeRect: { x: idx * L + 2.5, y: 3, w: Math.max(3, L - 5), h: Math.max(4, H - 6) }
        });

        // Wall 2 hinges +90 deg up from Hex Base along (2L, H) -> (3L, H)
        const w2 = makeWall(2);
        w2.hingeA = [2 * L, H];
        w2.hingeB = [3 * L, H];
        w2.foldAngle = Math.PI / 2;
        attachChild(hexBase, w2);

        // Left chain: Wall 1 -> Wall 0 -> Side Glue Tab (60 deg folds)
        const w1 = makeWall(1);
        w1.hingeA = [2 * L, H];
        w1.hingeB = [2 * L, 0];
        w1.foldAngle = Math.PI / 3;
        attachChild(w2, w1);

        const w0 = makeWall(0);
        w0.hingeA = [L, H];
        w0.hingeB = [L, 0];
        w0.foldAngle = Math.PI / 3;
        attachChild(w1, w0);

        attachChild(w0, createNode({
            id: 'hex-side-glue',
            kind: 'tab',
            label: 'GLUE',
            pts: makeTrapAlongEdge([0, H], [0, 0], T, Math.min(T, H * 0.2)),
            hingeA: [0, H],
            hingeB: [0, 0],
            foldAngle: Math.PI / 3
        }));

        // Right chain: Wall 3 -> Wall 4 -> Wall 5 (60 deg folds)
        const w3 = makeWall(3);
        w3.hingeA = [3 * L, 0];
        w3.hingeB = [3 * L, H];
        w3.foldAngle = Math.PI / 3;
        attachChild(w2, w3);

        const w4 = makeWall(4);
        w4.hingeA = [4 * L, 0];
        w4.hingeB = [4 * L, H];
        w4.foldAngle = Math.PI / 3;
        attachChild(w3, w4);

        const w5 = makeWall(5);
        w5.hingeA = [5 * L, 0];
        w5.hingeB = [5 * L, H];
        w5.foldAngle = Math.PI / 3;
        attachChild(w4, w5);

        // Regular Hexagonal Top Lid attached above Wall 4 (x in [4L, 5L], y = 0)
        const lidPts = [
            [4 * L, 0],
            [3.5 * L, -s3 * L],
            [4 * L, -2 * s3 * L],
            [5 * L, -2 * s3 * L],
            [5.5 * L, -s3 * L],
            [5 * L, 0]
        ];
        attachChild(w4, createNode({
            id: 'hex-lid',
            label: 'TOP LID',
            pts: lidPts,
            hingeA: [4 * L, 0],
            hingeB: [5 * L, 0],
            foldAngle: Math.PI / 2
        }));

        // Base rim glue tabs on Walls 0, 1, 3, 4, 5 (45-deg miter clears 60-deg hex base slant cleanly)
        const wallsByIdx = [w0, w1, w2, w3, w4, w5];
        [0, 1, 3, 4, 5].forEach(i => {
            attachChild(wallsByIdx[i], createNode({
                id: 'hex-bgt-' + i,
                kind: 'tab',
                pts: makeTrapAlongEdge([(i + 1) * L, H], [i * L, H], T, T),
                hingeA: [(i + 1) * L, H],
                hingeB: [i * L, H],
                foldAngle: Math.PI / 2
            }));
        });

        // Top rim dust tabs on Walls 0, 1, 2, 3, 5
        [0, 1, 2, 3, 5].forEach(i => {
            attachChild(wallsByIdx[i], createNode({
                id: 'hex-tgt-' + i,
                kind: 'tab',
                pts: makeTrapAlongEdge([i * L, 0], [(i + 1) * L, 0], T * 0.85, T * 0.85),
                hingeA: [i * L, 0],
                hingeB: [(i + 1) * L, 0],
                foldAngle: Math.PI / 2
            }));
        });

        return hexBase;
    }

    // =========================================================================
    // 3. UNIFIED GEOMETRY COMPILER (CUT PATHS, SCORE PATHS, BOUNDS & PAGE FIT)
    // =========================================================================
    function getCurrentPageInfoMm() {
        const paper = document.getElementById('paper');
        let pxW = paper ? (parseFloat(paper.style.width) || paper.offsetWidth || 794) : 794;
        let pxH = paper ? (parseFloat(paper.style.height) || paper.offsetHeight || 1123) : 1123;
        if (typeof window.isPaperPairedSpread === 'function' && paper && window.isPaperPairedSpread(paper)) {
            pxW = Math.round(parseFloat(paper.dataset.spreadSplitX) || (pxW / 2));
        }
        const pageWmm = pxW / MM_TO_PX;
        const pageHmm = pxH / MM_TO_PX;
        let formatLabel = (window.state && window.state.format) ? String(window.state.format) : '';
        if (!formatLabel) {
            const s = Math.min(pageWmm, pageHmm), l = Math.max(pageWmm, pageHmm);
            if (Math.abs(s - 210) < 4 && Math.abs(l - 297) < 4) formatLabel = 'A4';
            else if (Math.abs(s - 215.9) < 4 && Math.abs(l - 279.4) < 4) formatLabel = 'Letter';
            else formatLabel = `${Math.round(pageWmm)}x${Math.round(pageHmm)}mm`;
        }
        return { pxW, pxH, pageWmm, pageHmm, formatLabel };
    }

    function edgeKey(a, b) {
        const ax = Math.round(a[0] * 100), ay = Math.round(a[1] * 100);
        const bx = Math.round(b[0] * 100), by = Math.round(b[1] * 100);
        return (ax < bx || (ax === bx && ay <= by))
            ? `${ax},${ay}|${bx},${by}`
            : `${bx},${by}|${ax},${ay}`;
    }

    function polygonCentroid(pts) {
        let sx = 0, sy = 0;
        for (let i = 0; i < pts.length; i++) {
            sx += pts[i][0];
            sy += pts[i][1];
        }
        return [sx / pts.length, sy / pts.length];
    }

    function buildNetGeometry(rawCfg) {
        const cfg = normalizeConfig(rawCfg);
        let root = null;
        if (cfg.modelId === 'tuck-box') root = buildTuckBoxTree(cfg);
        else if (cfg.modelId === 'gift-envelope') root = buildGiftEnvelopeTree(cfg);
        else if (cfg.modelId === 'table-tent') root = buildTableTentTree(cfg);
        else if (cfg.modelId === 'pyramid-tent') root = buildPyramidTentTree(cfg);
        else if (cfg.modelId === 'cube-box') root = buildCubeBoxTree(cfg);
        else root = buildHexPrismTree(cfg);

        // Flatten nodes & find exact unpadded mm bounding box
        const allNodes = [];
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        const walk = (n) => {
            allNodes.push(n);
            for (let i = 0; i < n.pts.length; i++) {
                const p = n.pts[i];
                if (p[0] < minX) minX = p[0];
                if (p[1] < minY) minY = p[1];
                if (p[0] > maxX) maxX = p[0];
                if (p[1] > maxY) maxY = p[1];
            }
            n.children.forEach(walk);
        };
        walk(root);

        const netWmm = Math.max(1, maxX - minX);
        const netHmm = Math.max(1, maxY - minY);
        const padMm = 4;
        const legendHmm = cfg.showLegend ? 11 : 0;
        const shiftX = padMm - minX;
        const shiftY = padMm - minY;
        const totalWmm = netWmm + padMm * 2;
        const totalHmm = netHmm + padMm * 2 + legendHmm;

        // Shift all 2D coordinates into positive SVG viewBox space
        const shiftPt = (p) => [p[0] + shiftX, p[1] + shiftY];
        allNodes.forEach(n => {
            n.pts = n.pts.map(shiftPt);
            if (n.hingeA) n.hingeA = shiftPt(n.hingeA);
            if (n.hingeB) n.hingeB = shiftPt(n.hingeB);
            if (n.safeRect) {
                n.safeRect = {
                    x: n.safeRect.x + shiftX,
                    y: n.safeRect.y + shiftY,
                    w: n.safeRect.w,
                    h: n.safeRect.h
                };
            }
        });

        // Partition hinge score lines vs outer solid cut lines
        const hingeSet = new Set();
        const scoreSegments = [];
        allNodes.forEach(n => {
            if (n.hingeA && n.hingeB) {
                hingeSet.add(edgeKey(n.hingeA, n.hingeB));
                scoreSegments.push([n.hingeA, n.hingeB]);
            }
        });

        const cutSegments = [];
        const panels = [];
        const glueTabs = [];
        const faceLabels = [];
        const safeArtworkRects = [];

        allNodes.forEach(n => {
            const polyD = 'M ' + n.pts.map(p => `${fmtNum(p[0], 3)} ${fmtNum(p[1], 3)}`).join(' L ') + ' Z';
            if (n.kind === 'tab') {
                glueTabs.push({ id: n.id, pts: n.pts, d: polyD, label: n.label });
            } else {
                panels.push({ id: n.id, pts: n.pts, d: polyD, label: n.label });
            }

            if (n.safeRect) safeArtworkRects.push(n.safeRect);
            if (n.label) {
                const c = polygonCentroid(n.pts);
                faceLabels.push({
                    text: n.label,
                    x: c[0],
                    y: c[1],
                    isTab: n.kind === 'tab',
                    upsideDown: !!n.upsideDown
                });
            }

            for (let i = 0; i < n.pts.length; i++) {
                const a = n.pts[i];
                const b = n.pts[(i + 1) % n.pts.length];
                if (!hingeSet.has(edgeKey(a, b))) {
                    cutSegments.push([a, b]);
                }
            }
        });

        const cutPaths = cutSegments.map(seg =>
            `M ${fmtNum(seg[0][0], 3)} ${fmtNum(seg[0][1], 3)} L ${fmtNum(seg[1][0], 3)} ${fmtNum(seg[1][1], 3)}`
        );
        const scorePaths = scoreSegments.map(seg =>
            `M ${fmtNum(seg[0][0], 3)} ${fmtNum(seg[0][1], 3)} L ${fmtNum(seg[1][0], 3)} ${fmtNum(seg[1][1], 3)}`
        );

        const pxW = totalWmm * MM_TO_PX;
        const pxH = totalHmm * MM_TO_PX;

        const pageInfo = getCurrentPageInfoMm();
        const printableWmm = Math.max(40, pageInfo.pageWmm - 12);
        const printableHmm = Math.max(40, pageInfo.pageHmm - 12);
        const fitsCurrentPage = (netWmm <= printableWmm + 0.5) && (netHmm <= printableHmm + 0.5);
        const fitScale = Math.min(1, printableWmm / totalWmm, printableHmm / totalHmm);

        return {
            modelId: cfg.modelId,
            cfg,
            treeRoot: root,
            allNodes,
            panels,
            glueTabs,
            cutPaths,
            scorePaths,
            faceLabels,
            safeArtworkRects,
            boundsMm: { width: netWmm, height: netHmm },
            netWmm,
            netHmm,
            totalWmm,
            totalHmm,
            pxW,
            pxH,
            pageFit: {
                fits: fitsCurrentPage,
                fitScale,
                pageWmm: pageInfo.pageWmm,
                pageHmm: pageInfo.pageHmm,
                formatLabel: pageInfo.formatLabel
            }
        };
    }

    // =========================================================================
    // 4. PURE-VECTOR SCALE-ACCURATE SVG GENERATOR
    // =========================================================================
    function renderNetSvg(rawCfg) {
        const geom = buildNetGeometry(rawCfg);
        const cfg = geom.cfg;
        const strokeW = parseFloat(cfg.lineWeight) || 0.5;
        const pxWInt = Math.max(32, Math.round(geom.pxW));
        const pxHInt = Math.max(32, Math.round(geom.pxH));

        const parts = [];
        parts.push(
            `<svg xmlns="http://www.w3.org/2000/svg" width="${pxWInt}" height="${pxHInt}" viewBox="0 0 ${fmtNum(geom.totalWmm, 2)} ${fmtNum(geom.totalHmm, 2)}">`
        );

        // Subtle cross-hatch pattern for tapered glue tabs
        parts.push(
            `<defs>` +
            `<pattern id="op-net-glue-hatch" width="3.2" height="3.2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">` +
            `<rect width="3.2" height="3.2" fill="rgba(0, 118, 112, 0.06)"/>` +
            `<line x1="0" y1="0" x2="0" y2="3.2" stroke="${escapeXml(cfg.scoreColor)}" stroke-width="0.32" stroke-opacity="0.34"/>` +
            `</pattern>` +
            `</defs>`
        );

        // 1. Panel Fills
        if (cfg.panelFill && cfg.panelFill !== 'none') {
            parts.push(`<g class="op-net-panel-fills" fill="${escapeXml(cfg.panelFill)}" stroke="none">`);
            geom.panels.forEach(p => {
                parts.push(`<path d="${p.d}"/>`);
            });
            parts.push(`</g>`);
        }

        // 2. Tapered Glue Tab Shading
        parts.push(`<g class="op-net-glue-tabs" fill="url(#op-net-glue-hatch)" stroke="none">`);
        geom.glueTabs.forEach(t => {
            parts.push(`<path d="${t.d}"/>`);
        });
        parts.push(`</g>`);

        // 3. Optional Safe Artwork Inset Guides & Face Labels
        if (cfg.showGuides) {
            parts.push(`<g class="op-net-artwork-guides" fill="none" stroke="#94a3b8" stroke-width="0.24" stroke-dasharray="1.5 1.5" opacity="0.72">`);
            geom.safeArtworkRects.forEach(r => {
                parts.push(`<rect x="${fmtNum(r.x, 2)}" y="${fmtNum(r.y, 2)}" width="${fmtNum(r.w, 2)}" height="${fmtNum(r.h, 2)}" rx="1.2"/>`);
            });
            parts.push(`</g>`);

            parts.push(`<g class="op-net-face-labels" font-family="Segoe UI, Arial, sans-serif" text-anchor="middle" dominant-baseline="central" fill="#64748b" opacity="0.82">`);
            geom.faceLabels.forEach(lbl => {
                const fSize = lbl.isTab ? 2.4 : 3.3;
                const weight = lbl.isTab ? '600' : '700';
                const tf = lbl.upsideDown ? ` transform="rotate(180 ${fmtNum(lbl.x, 2)} ${fmtNum(lbl.y, 2)})"` : '';
                parts.push(`<text x="${fmtNum(lbl.x, 2)}" y="${fmtNum(lbl.y, 2)}" font-size="${fSize}" font-weight="${weight}" letter-spacing="0.25"${tf}>${escapeXml(tr(lbl.text))}</text>`);
            });
            parts.push(`</g>`);
        }

        // 4. Fold / Score Lines (Dashed)
        parts.push(
            `<g class="op-net-score-lines" fill="none" stroke="${escapeXml(cfg.scoreColor)}" stroke-width="${fmtNum(strokeW * 0.88, 2)}" stroke-dasharray="2.4 1.8" stroke-linecap="round">` +
            `<path d="${geom.scorePaths.join(' ')}"/>` +
            `</g>`
        );

        // 5. Outer Cut Lines (Crisp Solid)
        parts.push(
            `<g class="op-net-cut-lines" fill="none" stroke="${escapeXml(cfg.cutColor)}" stroke-width="${fmtNum(strokeW, 2)}" stroke-linecap="round" stroke-linejoin="round">` +
            `<path d="${geom.cutPaths.join(' ')}"/>` +
            `</g>`
        );

        // 6. Optional Print Legend & True-to-Scale 50mm Verification Bar
        if (cfg.showLegend) {
            const legY = geom.totalHmm - 4.2;
            const barW = Math.min(50, Math.max(20, Math.floor((geom.totalWmm - 12) / 10) * 10));
            const barIn = (barW / IN_TO_MM).toFixed(2);
            const leftX = 4;

            parts.push(`<g class="op-net-legend" font-family="Segoe UI, Arial, sans-serif" font-size="2.7" fill="#334155">`);
            // Legend key
            parts.push(`<line x1="${leftX}" y1="${fmtNum(legY - 3.4, 2)}" x2="${leftX + 7}" y2="${fmtNum(legY - 3.4, 2)}" stroke="${escapeXml(cfg.cutColor)}" stroke-width="${fmtNum(strokeW, 2)}"/>`);
            parts.push(`<text x="${leftX + 8.5}" y="${fmtNum(legY - 2.5, 2)}" font-weight="600">${escapeXml(tr('Cut'))}</text>`);

            parts.push(`<line x1="${leftX + 18}" y1="${fmtNum(legY - 3.4, 2)}" x2="${leftX + 25}" y2="${fmtNum(legY - 3.4, 2)}" stroke="${escapeXml(cfg.scoreColor)}" stroke-width="${fmtNum(strokeW * 0.9, 2)}" stroke-dasharray="2 1.5"/>`);
            parts.push(`<text x="${leftX + 26.5}" y="${fmtNum(legY - 2.5, 2)}" font-weight="600">${escapeXml(tr('Fold'))}</text>`);

            parts.push(`<rect x="${leftX + 36}" y="${fmtNum(legY - 4.7, 2)}" width="5.5" height="2.6" fill="url(#op-net-glue-hatch)" stroke="${escapeXml(cfg.cutColor)}" stroke-width="0.25"/>`);
            parts.push(`<text x="${leftX + 43}" y="${fmtNum(legY - 2.5, 2)}" font-weight="600">${escapeXml(tr('Glue Tab'))}</text>`);

            // True-to-scale verification ruler bar (50 mm exact in viewBox units)
            parts.push(`<line x1="${leftX}" y1="${fmtNum(legY + 1.1, 2)}" x2="${leftX + barW}" y2="${fmtNum(legY + 1.1, 2)}" stroke="#0f172a" stroke-width="0.4"/>`);
            parts.push(`<line x1="${leftX}" y1="${fmtNum(legY - 0.1, 2)}" x2="${leftX}" y2="${fmtNum(legY + 2.3, 2)}" stroke="#0f172a" stroke-width="0.4"/>`);
            parts.push(`<line x1="${leftX + barW}" y1="${fmtNum(legY - 0.1, 2)}" x2="${leftX + barW}" y2="${fmtNum(legY + 2.3, 2)}" stroke="#0f172a" stroke-width="0.4"/>`);
            for (let tick = 10; tick < barW; tick += 10) {
                parts.push(`<line x1="${leftX + tick}" y1="${fmtNum(legY + 0.3, 2)}" x2="${leftX + tick}" y2="${fmtNum(legY + 1.9, 2)}" stroke="#0f172a" stroke-width="0.3"/>`);
            }
            parts.push(`<text x="${leftX + barW + 2.2}" y="${fmtNum(legY + 1.9, 2)}" font-size="2.5" font-weight="700">${barW} mm (${barIn} in) ${escapeXml(tr('Scale Check'))}</text>`);
            parts.push(`</g>`);
        }

        parts.push(`</svg>`);

        return {
            svg: parts.join(''),
            geometry: geom,
            pxW: pxWInt,
            pxH: pxHInt,
            totalWmm: geom.totalWmm,
            totalHmm: geom.totalHmm,
            pageFit: geom.pageFit
        };
    }

    // =========================================================================
    // 5. HIERARCHICAL 3D FOLD SIMULATOR (RODRIGUES 4x4 MATRIX KINEMATICS)
    // =========================================================================
    function mat4Identity() {
        return [1,0,0,0,  0,1,0,0,  0,0,1,0,  0,0,0,1];
    }

    function mat4Mul(A, B) {
        const out = new Array(16);
        for (let r = 0; r < 4; r++) {
            for (let c = 0; c < 4; c++) {
                out[r * 4 + c] =
                    A[r * 4 + 0] * B[0 * 4 + c] +
                    A[r * 4 + 1] * B[1 * 4 + c] +
                    A[r * 4 + 2] * B[2 * 4 + c] +
                    A[r * 4 + 3] * B[3 * 4 + c];
            }
        }
        return out;
    }

    function mat4Translate(tx, ty, tz) {
        return [
            1, 0, 0, tx,
            0, 1, 0, ty,
            0, 0, 1, tz,
            0, 0, 0, 1
        ];
    }

    function mat4AxisAngle(ux, uy, uz, angle) {
        const len = Math.hypot(ux, uy, uz) || 1;
        const x = ux / len, y = uy / len, z = uz / len;
        const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
        return [
            t*x*x + c,   t*x*y - s*z, t*x*z + s*y, 0,
            t*x*y + s*z, t*y*y + c,   t*y*z - s*x, 0,
            t*x*z - s*y, t*y*z + s*x, t*z*z + c,   0,
            0,           0,           0,           1
        ];
    }

    function mat4TransformPt(M, p) {
        return [
            M[0] * p[0] + M[1] * p[1] + M[2] * p[2] + M[3],
            M[4] * p[0] + M[5] * p[1] + M[6] * p[2] + M[7],
            M[8] * p[0] + M[9] * p[1] + M[10] * p[2] + M[11]
        ];
    }

    function hexToRgbObj(hex, fb) {
        const h = (!hex || hex === 'none') ? (fb || '#f8fafc') : normalizeHexColor(hex, fb || '#f8fafc');
        const clean = h.slice(1);
        return {
            r: parseInt(clean.slice(0, 2), 16) || 248,
            g: parseInt(clean.slice(2, 4), 16) || 250,
            b: parseInt(clean.slice(4, 6), 16) || 252
        };
    }

    function render3DFoldCanvas(canvas, geom, foldProgress01, camera) {
        if (!canvas || !geom || !geom.treeRoot) return;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const cssW = canvas.clientWidth || 500;
        const cssH = canvas.clientHeight || 400;
        if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
            canvas.width = Math.round(cssW * dpr);
            canvas.height = Math.round(cssH * dpr);
        }
        const ctx = canvas.getContext('2d');
        ctx.save();
        ctx.scale(dpr, dpr);

        const isDark = document.body.classList.contains('dark-mode');
        ctx.clearRect(0, 0, cssW, cssH);

        // Subtle studio grid backdrop
        const grad = ctx.createRadialGradient(cssW * 0.5, cssH * 0.48, 20, cssW * 0.5, cssH * 0.5, cssW * 0.65);
        if (isDark) {
            grad.addColorStop(0, '#1e293b');
            grad.addColorStop(1, '#0f172a');
        } else {
            grad.addColorStop(0, '#ffffff');
            grad.addColorStop(1, '#eef2f7');
        }
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, cssW, cssH);

        // Center 2D net origin at root centroid in tabletop XZ space
        const rootCenter = polygonCentroid(geom.treeRoot.pts);
        const map2Dto3D = (pt2) => [pt2[0] - rootCenter[0], 0, pt2[1] - rootCenter[1]];

        const rootPitch = (geom.treeRoot.rootPitch || 0) * foldProgress01;
        const rootMat = rootPitch !== 0 ? mat4AxisAngle(1, 0, 0, rootPitch) : mat4Identity();

        const faces3D = [];
        const walk3D = (node, parentMat) => {
            let localMat = parentMat;
            if (node.hingeA && node.hingeB) {
                const A3 = map2Dto3D(node.hingeA);
                const B3 = map2Dto3D(node.hingeB);
                const ux = B3[0] - A3[0], uy = B3[1] - A3[1], uz = B3[2] - A3[2];
                const ang = node.foldAngle * foldProgress01;
                const hingeMat = mat4Mul(
                    mat4Translate(A3[0], A3[1], A3[2]),
                    mat4Mul(mat4AxisAngle(ux, uy, uz, ang), mat4Translate(-A3[0], -A3[1], -A3[2]))
                );
                localMat = mat4Mul(parentMat, hingeMat);
            }

            const worldPts = node.pts.map(p2 => mat4TransformPt(localMat, map2Dto3D(p2)));
            const worldHinge = (node.hingeA && node.hingeB)
                ? [mat4TransformPt(localMat, map2Dto3D(node.hingeA)), mat4TransformPt(localMat, map2Dto3D(node.hingeB))]
                : null;

            faces3D.push({
                node,
                worldPts,
                worldHinge
            });

            node.children.forEach(ch => walk3D(ch, localMat));
        };
        walk3D(geom.treeRoot, rootMat);

        // Compute world bounding box to auto-center & auto-fit scale nicely at all fold angles
        let wMinX = Infinity, wMinY = Infinity, wMinZ = Infinity;
        let wMaxX = -Infinity, wMaxY = -Infinity, wMaxZ = -Infinity;
        faces3D.forEach(f => {
            f.worldPts.forEach(p => {
                if (p[0] < wMinX) wMinX = p[0]; if (p[0] > wMaxX) wMaxX = p[0];
                if (p[1] < wMinY) wMinY = p[1]; if (p[1] > wMaxY) wMaxY = p[1];
                if (p[2] < wMinZ) wMinZ = p[2]; if (p[2] > wMaxZ) wMaxZ = p[2];
            });
        });
        const cx = (wMinX + wMaxX) * 0.5;
        const cy = (wMinY + wMaxY) * 0.5;
        const cz = (wMinZ + wMaxZ) * 0.5;
        const maxSpan = Math.max(20, geom.totalWmm * 0.88, geom.totalHmm * 0.88);

        // Camera rotation (yaw around Y, pitch around X)
        const yaw = camera.yaw;
        const pitch = camera.pitch;
        const cyaw = Math.cos(yaw), syaw = Math.sin(yaw);
        const cpitch = Math.cos(pitch), spitch = Math.sin(pitch);

        const camDist = maxSpan * 2.55;
        const fovScale = Math.min(cssW, cssH) * 0.76;

        const worldToCam = (p) => {
            const x0 = p[0] - cx;
            const y0 = p[1] - cy;
            const z0 = p[2] - cz;
            // Yaw around Y
            const x1 = x0 * cyaw + z0 * syaw;
            const z1 = -x0 * syaw + z0 * cyaw;
            // Pitch around X
            const y2 = y0 * cpitch - z1 * spitch;
            const z2 = y0 * spitch + z1 * cpitch;
            return [x1, y2, z2];
        };

        const projectCam = (cp) => {
            const zDepth = Math.max(20, camDist - cp[2]);
            const s = (fovScale * (camDist / maxSpan)) / zDepth;
            return [
                cssW * 0.5 + cp[0] * s,
                cssH * 0.51 - cp[1] * s,
                cp[2]
            ];
        };

        const baseRgb = hexToRgbObj(
            geom.cfg.panelFill === 'none' ? '#f8fafc' : geom.cfg.panelFill,
            '#ffffff'
        );
        const tabRgb = {
            r: Math.round(baseRgb.r * 0.88 + 15),
            g: Math.round(baseRgb.g * 0.91 + 18),
            b: Math.round(baseRgb.b * 0.91 + 18)
        };

        // Light direction in camera space
        const lx = 0.36, ly = 0.74, lz = 0.56;

        const drawList = faces3D.map(f => {
            const camPts = f.worldPts.map(worldToCam);
            const projPts = camPts.map(projectCam);

            // Average camera Z + slight bias for glue tabs tucked inside
            let avgZ = 0;
            for (let i = 0; i < camPts.length; i++) avgZ += camPts[i][2];
            avgZ /= camPts.length;
            if (f.node.kind === 'tab') avgZ -= 0.35;

            // Face normal in camera space for Lambertian shading
            let nx = 0, ny = 0, nz = 1;
            if (camPts.length >= 3) {
                const ux = camPts[1][0] - camPts[0][0], uy = camPts[1][1] - camPts[0][1], uz = camPts[1][2] - camPts[0][2];
                const vx = camPts[2][0] - camPts[0][0], vy = camPts[2][1] - camPts[0][1], vz = camPts[2][2] - camPts[0][2];
                nx = uy * vz - uz * vy;
                ny = uz * vx - ux * vz;
                nz = ux * vy - uy * vx;
                const nl = Math.hypot(nx, ny, nz) || 1;
                nx /= nl; ny /= nl; nz /= nl;
            }
            const ndotl = Math.abs(nx * lx + ny * ly + nz * lz);
            const isBackSide = nz > 0; // Distinguish inner vs outer stock surface slightly
            const shade = (isBackSide ? 0.80 : 0.86) + ndotl * 0.22;

            return {
                node: f.node,
                projPts,
                projHinge: f.worldHinge ? [projectCam(worldToCam(f.worldHinge[0])), projectCam(worldToCam(f.worldHinge[1]))] : null,
                avgZ,
                shade
            };
        });

        // Painter's algorithm sort (back to front)
        drawList.sort((a, b) => a.avgZ - b.avgZ);

        drawList.forEach(item => {
            const pts = item.projPts;
            if (pts.length < 3) return;
            const srcCol = item.node.kind === 'tab' ? tabRgb : baseRgb;
            const r = Math.min(255, Math.round(srcCol.r * item.shade));
            const g = Math.min(255, Math.round(srcCol.g * item.shade));
            const b = Math.min(255, Math.round(srcCol.b * item.shade));

            ctx.beginPath();
            ctx.moveTo(pts[0][0], pts[0][1]);
            for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
            ctx.closePath();

            ctx.fillStyle = item.node.kind === 'tab'
                ? `rgba(${r}, ${g}, ${b}, 0.90)`
                : `rgb(${r}, ${g}, ${b})`;
            ctx.fill();

            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            ctx.setLineDash([]);
            ctx.lineWidth = item.node.kind === 'tab' ? 1.0 : 1.45;
            ctx.strokeStyle = geom.cfg.cutColor || '#111827';
            ctx.stroke();

            if (item.projHinge) {
                ctx.beginPath();
                ctx.setLineDash([4, 3]);
                ctx.lineWidth = 1.25;
                ctx.strokeStyle = geom.cfg.scoreColor || '#007670';
                ctx.moveTo(item.projHinge[0][0], item.projHinge[0][1]);
                ctx.lineTo(item.projHinge[1][0], item.projHinge[1][1]);
                ctx.stroke();
                ctx.setLineDash([]);
            }

            if (geom.cfg.showGuides && item.node.label && item.node.kind !== 'tab') {
                const c2 = polygonCentroid(pts);
                ctx.fillStyle = 'rgba(51, 65, 85, 0.72)';
                ctx.font = '700 10px "Segoe UI", Arial, sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(item.node.label.replace(' (UPSIDE DOWN)', ''), c2[0], c2[1]);
            }
        });

        ctx.restore();
    }

    // =========================================================================
    // 6. CANVAS INSERTION, IN-PLACE UPDATE, SVG DOWNLOAD & DOUBLE-CLICK EDITING
    // =========================================================================
    function encodeSvgDataUri(svgMarkup) {
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgMarkup);
    }

    function insertOrUpdateNetOnCanvas(cfg, editEl) {
        const rendered = renderNetSvg(cfg);
        const dataUri = encodeSvgDataUri(rendered.svg);
        const paper = document.getElementById('paper');
        const paperW = paper ? (parseFloat(paper.style.width) || paper.offsetWidth || 794) : 794;
        const paperH = paper ? (parseFloat(paper.style.height) || paper.offsetHeight || 1123) : 1123;

        let targetW = rendered.pxW;
        let targetH = rendered.pxH;
        if (cfg.autoFitPage && !rendered.pageFit.fits && rendered.pageFit.fitScale < 1) {
            targetW = Math.max(48, Math.round(rendered.pxW * rendered.pageFit.fitScale));
            targetH = Math.max(48, Math.round(rendered.pxH * rendered.pageFit.fitScale));
        }
        const aspect = (targetW / Math.max(1, targetH)).toFixed(6);
        const serializedCfg = JSON.stringify(cfg);

        if (editEl && editEl.parentNode) {
            const img = editEl.querySelector('img');
            if (img) {
                img.src = dataUri;
                img.style.objectFit = 'contain';
            }
            editEl.style.width = `${targetW}px`;
            editEl.style.height = `${targetH}px`;
            editEl.setAttribute('data-paper-net', 'true');
            editEl.setAttribute('data-paper-net-config', serializedCfg);
            editEl.setAttribute('data-aspect-ratio', aspect);

            if (typeof window.selectElement === 'function') window.selectElement(editEl);
            if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
            if (typeof window.pushHistory === 'function') window.pushHistory();
            const st = document.getElementById('status-msg');
            if (st) st.innerText = tr('Updated 3D paper net ({0} x {1} mm)', [Math.round(rendered.geometry.netWmm), Math.round(rendered.geometry.netHmm)]);
            return editEl;
        }

        if (typeof window.createWrapper !== 'function') return null;
        const imgHtml = `<img src="${dataUri}" alt="${escapeXml(MODEL_SPECS[cfg.modelId].name)}" style="width:100%; height:100%; top:0px; left:0px; position:absolute; object-fit:contain; max-width:none; max-height:none; pointer-events:none;">`;
        const wrapper = window.createWrapper(imgHtml, 'image');
        wrapper.setAttribute('data-type', 'image');
        wrapper.setAttribute('data-paper-net', 'true');
        wrapper.setAttribute('data-paper-net-config', serializedCfg);
        wrapper.setAttribute('data-aspect-ratio', aspect);
        wrapper.style.width = `${targetW}px`;
        wrapper.style.height = `${targetH}px`;
        wrapper.style.left = `${Math.max(12, Math.round((paperW - targetW) / 2))}px`;
        wrapper.style.top = `${Math.max(12, Math.round((paperH - targetH) / 2))}px`;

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
        const st = document.getElementById('status-msg');
        if (st) st.innerText = tr('Inserted 3D paper net ({0} x {1} mm)', [Math.round(rendered.geometry.netWmm), Math.round(rendered.geometry.netHmm)]);
        return wrapper;
    }

    function downloadNetAsSvg(cfg) {
        const rendered = renderNetSvg(cfg);
        const blob = new Blob([rendered.svg], { type: 'image/svg+xml;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `openpublisher-${cfg.modelId}-${Math.round(rendered.geometry.netWmm)}x${Math.round(rendered.geometry.netHmm)}mm.svg`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1500);
    }

    function installCanvasHandlers() {
        if (window._paperNetsCanvasHandlersInstalled) return;
        window._paperNetsCanvasHandlersInstalled = true;

        document.addEventListener('dblclick', function (e) {
            const el = e.target && e.target.closest ? e.target.closest('#paper .pub-element[data-paper-net="true"]') : null;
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
    // 7. FUN TAB STUDIO MODAL UI (MATCHING WORD SEARCH & BINGO/RAFFLE HOUSE STYLE)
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
        const selects = rootEl.querySelectorAll('select.pn-select');
        const controllers = [];

        const closeAll = (exceptMenu) => {
            document.querySelectorAll('.pn-select-menu.open').forEach(menu => {
                if (menu !== exceptMenu) menu.classList.remove('open');
            });
            rootEl.querySelectorAll('.pn-modern-select.open').forEach(btn => {
                if (!exceptMenu || btn._pnMenu !== exceptMenu) btn.classList.remove('open');
            });
        };

        selects.forEach(sel => {
            sel.style.display = 'none';
            const wrapper = document.createElement('div');
            wrapper.className = 'pn-select-wrap';
            sel.parentNode.insertBefore(wrapper, sel);
            wrapper.appendChild(sel);

            const trigger = document.createElement('div');
            trigger.className = 'modern-select pn-modern-select';
            trigger.setAttribute('tabindex', '0');
            trigger.setAttribute('role', 'combobox');
            trigger.setAttribute('aria-expanded', 'false');

            const labelSpan = document.createElement('span');
            labelSpan.className = 'pn-select-label';
            const arrowBox = document.createElement('div');
            arrowBox.className = 'arrow-box';
            arrowBox.innerHTML = '<i class="fas fa-chevron-down" style="font-size:10px;"></i>';
            trigger.appendChild(labelSpan);
            trigger.appendChild(arrowBox);
            wrapper.appendChild(trigger);

            const menu = document.createElement('div');
            menu.className = 'pn-select-menu';
            document.body.appendChild(menu);
            trigger._pnMenu = menu;

            const syncLabel = () => {
                const opt = sel.options[sel.selectedIndex] || sel.options[0];
                labelSpan.textContent = opt ? opt.textContent : '';
                menu.querySelectorAll('.pn-select-option').forEach(o => {
                    o.classList.toggle('active', o.dataset.value === sel.value);
                });
            };

            const rebuild = () => {
                menu.innerHTML = '';
                Array.from(sel.options).forEach(opt => {
                    const item = document.createElement('div');
                    item.className = 'pn-select-option';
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
                const estH = Math.min(230, menu.children.length * 31 + 10);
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
        if (editEl && editEl.getAttribute('data-paper-net-config')) {
            try { saved = JSON.parse(editEl.getAttribute('data-paper-net-config')); } catch (_) {}
        }

        let cfg = normalizeConfig(saved || {});
        let viewMode = '2d'; // '2d' | '3d'
        let foldPercent = 78;
        let isAnimating = false;
        let animDir = 1;
        let animRafId = null;
        const camera = { yaw: -0.58, pitch: 0.48 };

        const overlay = document.createElement('div');
        overlay.id = OVERLAY_ID;
        overlay.className = 'pn-modal-overlay';
        overlay.setAttribute('data-html2canvas-ignore', 'true');
        overlay.setAttribute('data-no-i18n', 'true');

        const modelTilesHtml = Object.keys(MODEL_SPECS).map(k => {
            const m = MODEL_SPECS[k];
            return `<button type="button" class="pn-model-tile${cfg.modelId === k ? ' active' : ''}" data-model="${k}">
                <i class="fas ${m.icon}" aria-hidden="true"></i>
                <span>${escapeXml(tr(m.name))}</span>
            </button>`;
        }).join('');

        const fillPresetOptionsHtml = PANEL_FILL_PRESETS.map(p =>
            `<option value="${p.id}"${cfg.fillPreset === p.id ? ' selected' : ''}>${escapeXml(tr(p.label))}</option>`
        ).join('');

        const lineWeightOptionsHtml = LINE_WEIGHT_OPTIONS.map(w =>
            `<option value="${w.id}"${cfg.lineWeight === w.id ? ' selected' : ''}>${escapeXml(tr(w.label))}</option>`
        ).join('');

        overlay.innerHTML = `
            <style>
                .pn-modal-overlay {
                    position: fixed; inset: 0; background: rgba(0, 0, 0, 0.14);
                    z-index: 1000010; display: flex; align-items: center; justify-content: center;
                    padding: 14px; box-sizing: border-box;
                    font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
                }
                .pn-modal-overlay * { box-sizing: border-box; }
                .pn-modal-box {
                    width: 900px; max-width: calc(100vw - 24px); max-height: 92vh;
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #1e293b);
                    border-radius: 10px; box-shadow: 0 20px 55px rgba(0, 0, 0, 0.34);
                    border: 1px solid var(--ui-border, #cbd5e1);
                    display: flex; flex-direction: column; overflow: hidden;
                }
                .pn-modal-header {
                    padding: 10px 14px 10px 20px;
                    background: linear-gradient(135deg, var(--ui-theme-color, #0f766e), var(--ui-theme-dark, #0b5a54));
                    color: #ffffff; display: flex; align-items: center; justify-content: space-between;
                    cursor: default; user-select: none; min-height: 48px;
                }
                .pn-header-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
                .pn-header-actions .custom-dialog-close {
                    width: 34px; height: 34px; font-size: 17px; border-radius: 8px; cursor: pointer;
                }
                .pn-help-btn:hover,
                body.dark-mode .pn-help-btn:hover {
                    background: rgba(255, 255, 255, 0.25) !important;
                }
                .pn-modal-body {
                    display: grid; grid-template-columns: 320px 1fr; flex: 1; min-height: 0; overflow: hidden;
                }
                .pn-controls-pane {
                    padding: 12px 14px; border-inline-end: 1px solid var(--ui-border, #e2e8f0);
                    overflow-y: auto; display: flex; flex-direction: column; gap: 10px;
                    background: var(--ui-surface-bg, #f8fafc);
                }
                body.dark-mode .pn-controls-pane { background: #0f172a; border-color: #334155; }
                .pn-field-label {
                    display: flex; align-items: center; justify-content: space-between;
                    font-size: 11px; font-weight: 700; text-transform: uppercase;
                    letter-spacing: 0.45px; color: var(--ui-theme-dark, #0f766e); margin-bottom: 4px;
                }
                body.dark-mode .pn-field-label { color: #5eead4; }
                .pn-model-grid {
                    display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px;
                }
                .pn-model-tile {
                    display: flex; flex-direction: column; align-items: center; justify-content: center;
                    gap: 5px; padding: 8px 5px; border-radius: 7px;
                    border: 1.5px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #334155);
                    font-family: inherit; font-size: 11px; font-weight: 600; cursor: pointer;
                    text-align: center; line-height: 1.2; transition: all 0.14s ease;
                }
                .pn-model-tile i { font-size: 15px; color: var(--ui-theme-color, #007670); }
                body.dark-mode .pn-model-tile { background: #1e293b; color: #e2e8f0; border-color: #475569; }
                body.dark-mode .pn-model-tile i { color: #5eead4; }
                .pn-model-tile:hover { border-color: var(--ui-theme-color, #007670); }
                .pn-model-tile.active,
                body.dark-mode .pn-model-tile.active {
                    background: var(--ui-theme-color, #007670); border-color: var(--ui-theme-color, #007670);
                    color: #ffffff; font-weight: 700;
                }
                .pn-model-tile.active i,
                body.dark-mode .pn-model-tile.active i { color: #ffffff; }

                .pn-unit-pills {
                    display: inline-flex; border: 1px solid var(--ui-border, #cbd5e1); border-radius: 6px; overflow: hidden;
                }
                .pn-unit-btn {
                    border: none; background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #334155);
                    font-size: 10.5px; font-weight: 700; padding: 2px 8px; cursor: pointer; text-transform: lowercase;
                }
                body.dark-mode .pn-unit-btn { background: #1e293b; color: #cbd5e1; }
                .pn-unit-btn.active,
                body.dark-mode .pn-unit-btn.active {
                    background: var(--ui-theme-color, #007670); color: #ffffff;
                }

                .pn-dims-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
                .pn-dim-item { display: flex; flex-direction: column; gap: 3px; }
                .pn-dim-sub { font-size: 11px; font-weight: 600; color: #475569; }
                body.dark-mode .pn-dim-sub { color: #cbd5e1; }
                .pn-input-wrap { position: relative; display: flex; align-items: center; }
                .pn-input {
                    width: 100%; border-radius: 6px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #0f172a);
                    padding: 5px 28px 5px 8px; font-size: 12.5px; font-weight: 600; font-family: inherit; outline: none;
                }
                body.dark-mode .pn-input { background: #1e293b; color: #f8fafc; border-color: #475569; }
                .pn-input:focus { border-color: var(--ui-theme-color, #007670); box-shadow: 0 0 0 2px rgba(0, 118, 112, 0.16); }
                .pn-unit-suffix {
                    position: absolute; inset-inline-end: 8px; font-size: 10.5px; font-weight: 700;
                    color: #64748b; pointer-events: none;
                }

                .pn-select-wrap { position: relative; width: 100%; }
                .pn-modern-select {
                    width: 100%; min-width: 0; height: 30px; padding: 0 0 0 9px;
                    border-radius: 6px; font-size: 12px; justify-content: space-between;
                    border: 1px solid var(--ui-border, #cbd5e1); background: var(--ui-panel-bg, #ffffff);
                    color: var(--ui-text, #0f172a); cursor: pointer;
                }
                body.dark-mode .pn-modern-select { background: #1e293b; color: #f1f5f9; border-color: #475569; }
                .pn-modern-select span { color: var(--ui-text, #0f172a) !important; padding-left: 0; }
                body.dark-mode .pn-modern-select span { color: #f1f5f9 !important; filter: none !important; }
                .pn-select-label { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: start; }
                .pn-modern-select .arrow-box {
                    height: 100%; width: 28px; display: flex; align-items: center; justify-content: center;
                    background: var(--ui-theme-color, #007670); color: #ffffff;
                    border-top-right-radius: 5px; border-bottom-right-radius: 5px; flex-shrink: 0;
                }
                html[dir="rtl"] .pn-modern-select { padding: 0 9px 0 0; }
                html[dir="rtl"] .pn-modern-select .arrow-box {
                    border-radius: 5px 0 0 5px;
                }
                .pn-select-menu {
                    position: fixed; z-index: 1000060; display: none; flex-direction: column;
                    background: var(--ui-panel-bg, #ffffff); border: 1px solid var(--ui-border, #cbd5e1);
                    border-radius: 7px; box-shadow: 0 10px 26px rgba(0, 0, 0, 0.22);
                    padding: 4px; max-height: 230px; overflow-y: auto;
                }
                body.dark-mode .pn-select-menu { background: #1e293b; border-color: #475569; }
                .pn-select-menu.open { display: flex; }
                .pn-select-option {
                    padding: 6px 10px; font-size: 12px; border-radius: 5px; cursor: pointer;
                    color: var(--ui-text, #1e293b); white-space: nowrap;
                }
                body.dark-mode .pn-select-option { color: #f8fafc; }
                .pn-select-option:hover { background: rgba(0, 118, 112, 0.12); }
                .pn-select-option.active { background: var(--ui-theme-color, #007670); color: #ffffff; font-weight: 700; }

                .pn-row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
                .pn-color-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
                .pn-color-chip {
                    display: flex; align-items: center; justify-content: space-between; gap: 4px;
                    padding: 4px 7px; border-radius: 6px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #1e293b);
                    font-size: 11px; font-weight: 600; cursor: pointer;
                }
                body.dark-mode .pn-color-chip { background: #1e293b; color: #e2e8f0; border-color: #475569; }
                .pn-color-chip:hover { border-color: var(--ui-theme-color, #007670); }
                .pn-swatch-box {
                    width: 16px; height: 16px; border-radius: 4px;
                    border: 1px solid rgba(0, 0, 0, 0.25); flex-shrink: 0;
                }
                .pn-swatch-checker {
                    background-image: linear-gradient(45deg, #cbd5e1 25%, transparent 25%),
                        linear-gradient(-45deg, #cbd5e1 25%, transparent 25%),
                        linear-gradient(45deg, transparent 75%, #cbd5e1 75%),
                        linear-gradient(-45deg, transparent 75%, #cbd5e1 75%);
                    background-size: 8px 8px;
                    background-position: 0 0, 0 4px, 4px -4px, -4px 0;
                }

                .pn-checks-box {
                    display: flex; flex-direction: column; gap: 6px;
                    padding: 8px 10px; border-radius: 8px;
                    background: var(--ui-panel-bg, #ffffff); border: 1px solid var(--ui-border, #e2e8f0);
                }
                body.dark-mode .pn-checks-box { background: #1e293b; border-color: #334155; }
                .pn-check-label {
                    display: flex; align-items: center; gap: 7px; font-size: 12px; cursor: pointer;
                    color: var(--ui-text, #1e293b); user-select: none;
                }
                body.dark-mode .pn-check-label { color: #e2e8f0; }
                .pn-check-label input { accent-color: var(--ui-theme-color, #007670); cursor: pointer; margin: 0; }

                /* Right Preview Pane */
                .pn-preview-pane {
                    display: flex; flex-direction: column; min-height: 0; padding: 12px 14px;
                    background: var(--ui-panel-bg, #ffffff);
                }
                body.dark-mode .pn-preview-pane { background: #111827; }
                .pn-preview-card {
                    flex: 1; min-height: 0; display: flex; flex-direction: column;
                    border-radius: 10px; border: 1px solid var(--ui-border, #e2e8f0);
                    background: #f8fafc; overflow: hidden;
                }
                body.dark-mode .pn-preview-card { background: #1e293b; border-color: #334155; }
                .pn-preview-toolbar {
                    display: flex; align-items: center; justify-content: space-between; gap: 8px;
                    padding: 8px 12px; border-bottom: 1px solid var(--ui-border, #e2e8f0);
                    background: var(--ui-panel-bg, #ffffff); flex-wrap: wrap;
                }
                body.dark-mode .pn-preview-toolbar { background: #0f172a; border-bottom-color: #334155; }
                .pn-preview-tabs { display: flex; gap: 6px; }
                .pn-ptab {
                    padding: 5px 11px; border-radius: 6px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: transparent; color: var(--ui-text, #334155); font-family: inherit;
                    font-size: 11.5px; font-weight: 600; cursor: pointer;
                    display: inline-flex; align-items: center; gap: 5px;
                }
                body.dark-mode .pn-ptab { color: #cbd5e1; border-color: #475569; }
                .pn-ptab.active {
                    background: var(--ui-theme-color, #007670); border-color: var(--ui-theme-color, #007670); color: #ffffff;
                }
                .pn-fit-badge {
                    display: inline-flex; align-items: center; gap: 6px;
                    padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700;
                }
                .pn-fit-ok { background: rgba(21, 128, 61, 0.13); color: #15803d; }
                body.dark-mode .pn-fit-ok { background: rgba(34, 197, 94, 0.18); color: #86efac; }
                .pn-fit-warn { background: rgba(217, 119, 6, 0.15); color: #b45309; }
                body.dark-mode .pn-fit-warn { background: rgba(245, 158, 11, 0.2); color: #fcd34d; }
                .pn-fit-fix-btn {
                    border: 1px solid currentColor; background: transparent; color: inherit;
                    font-size: 10.5px; font-weight: 700; border-radius: 999px; padding: 1px 7px; cursor: pointer;
                }

                .pn-stage-host {
                    flex: 1; min-height: 350px; position: relative;
                    display: flex; align-items: center; justify-content: center;
                    padding: 12px; overflow: hidden;
                }
                .pn-svg-wrap {
                    width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;
                }
                .pn-svg-wrap svg {
                    max-width: 100%; max-height: 370px; width: auto; height: auto;
                    background: #ffffff; border-radius: 6px;
                    box-shadow: 0 4px 16px rgba(15, 23, 42, 0.10);
                }
                body.dark-mode .pn-svg-wrap svg {
                    background: #f8fafc;
                }
                #pn-3d-canvas {
                    width: 100%; height: 370px; display: none; border-radius: 6px;
                    cursor: grab; touch-action: none;
                }
                #pn-3d-canvas:active { cursor: grabbing; }

                .pn-status-bar {
                    padding: 8px 12px; border-top: 1px solid var(--ui-border, #e2e8f0);
                    background: var(--ui-panel-bg, #ffffff);
                    display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
                    font-size: 11.5px; color: #475569;
                }
                body.dark-mode .pn-status-bar { background: #0f172a; border-top-color: #334155; color: #94a3b8; }
                .pn-fold-controls {
                    display: none; align-items: center; gap: 8px; flex: 1; justify-content: flex-end;
                }
                .pn-fold-controls.visible { display: flex; }
                .pn-fold-slider {
                    width: 140px; accent-color: var(--ui-theme-color, #007670); cursor: pointer;
                }
                .pn-anim-btn {
                    padding: 4px 10px; border-radius: 999px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-surface-bg, #f8fafc); color: var(--ui-text, #1e293b);
                    font-size: 11px; font-weight: 700; cursor: pointer;
                    display: inline-flex; align-items: center; gap: 5px;
                }
                body.dark-mode .pn-anim-btn { background: #1e293b; color: #f8fafc; border-color: #475569; }

                /* Footer with 20px Rounded Pill Buttons */
                .pn-modal-footer {
                    padding: 12px 20px; border-top: 1px solid var(--ui-border, #e2e8f0);
                    display: flex; align-items: center; justify-content: space-between; gap: 10px;
                    background: var(--ui-panel-bg, #ffffff);
                }
                body.dark-mode .pn-modal-footer { background: #111827; border-top-color: #334155; }
                .pn-footer-right { display: flex; align-items: center; gap: 8px; }
                .pn-btn-secondary {
                    padding: 7px 16px; border-radius: 20px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: transparent; color: var(--ui-text, #1e293b); font-family: inherit;
                    font-size: 12.5px; font-weight: 600; cursor: pointer;
                    display: inline-flex; align-items: center; gap: 6px;
                }
                body.dark-mode .pn-btn-secondary { color: #e2e8f0; border-color: #475569; }
                .pn-btn-secondary:hover { border-color: var(--ui-theme-color, #007670); }
                .pn-btn-primary {
                    padding: 7px 20px; border-radius: 20px; border: none;
                    background: var(--ui-theme-color, #007670); color: #ffffff; font-family: inherit;
                    font-size: 12.5px; font-weight: 700; cursor: pointer;
                    display: inline-flex; align-items: center; gap: 7px;
                }
                .pn-btn-primary:hover { background: var(--ui-theme-dark, #0b5a54); }

                /* Bright-theme dark ink contrast parity */
                body.bright-theme .pn-modal-header,
                body.bright-theme .pn-modal-header .custom-dialog-close,
                body.bright-theme .pn-model-tile.active,
                body.bright-theme .pn-model-tile.active i,
                body.bright-theme .pn-unit-btn.active,
                body.bright-theme .pn-ptab.active,
                body.bright-theme .pn-btn-primary,
                body.bright-theme .pn-modern-select .arrow-box,
                body.bright-theme .pn-select-option.active {
                    color: #111111 !important;
                }
                body.bright-theme .pn-help-btn:hover,
                body.bright-theme .pn-modal-header .custom-dialog-close:hover {
                    background: rgba(0, 0, 0, 0.14) !important;
                    color: #000000 !important;
                }

                @media (max-width: 820px) {
                    .pn-modal-body { grid-template-columns: 1fr; overflow-y: auto; }
                    .pn-controls-pane { border-inline-end: none; border-bottom: 1px solid var(--ui-border, #e2e8f0); }
                }
            </style>

            <div class="pn-modal-box" id="pn-modal-box" role="dialog" aria-modal="true" aria-labelledby="pn-modal-title">
                <div class="pn-modal-header" id="pn-modal-header" title="${escapeXml(tr('Drag to move'))}">
                    <div id="pn-modal-title" style="display:flex; align-items:center; gap:10px;">
                        <i class="fas fa-box-open" style="font-size:17px;" aria-hidden="true"></i>
                        <div>
                            <div style="font-size:15px; font-weight:700;">${escapeXml(tr('Paper Engineering & 3D Nets Studio'))}</div>
                            <div style="font-size:11px; opacity:0.88;">${escapeXml(tr('Parametric die-cut boxes, envelopes & table tents with live 3D fold simulator'))}</div>
                        </div>
                    </div>
                    <div class="pn-header-actions">
                        <button type="button" class="custom-dialog-close pn-help-btn" id="pn-help-btn" data-help-topic="paper-nets" title="${escapeXml(tr('Paper Engineering & 3D Nets Help'))}" aria-label="${escapeXml(tr('Paper Engineering & 3D Nets Help'))}">
                            <i class="fas fa-question" aria-hidden="true"></i>
                        </button>
                        <button type="button" class="custom-dialog-close" id="pn-close-x" title="${escapeXml(tr('Close'))}" aria-label="${escapeXml(tr('Close'))}">
                            <i class="fas fa-times" aria-hidden="true"></i>
                        </button>
                    </div>
                </div>

                <div class="pn-modal-body">
                    <div class="pn-controls-pane">
                        <div>
                            <div class="pn-field-label"><span>${escapeXml(tr('3D Craft Model'))}</span></div>
                            <div class="pn-model-grid" id="pn-model-grid">${modelTilesHtml}</div>
                        </div>

                        <div>
                            <div class="pn-field-label">
                                <span>${escapeXml(tr('Dimensions'))}</span>
                                <div class="pn-unit-pills" role="group" aria-label="${escapeXml(tr('Units'))}">
                                    <button type="button" class="pn-unit-btn${cfg.units === 'mm' ? ' active' : ''}" data-unit="mm">mm</button>
                                    <button type="button" class="pn-unit-btn${cfg.units === 'in' ? ' active' : ''}" data-unit="in">in</button>
                                </div>
                            </div>
                            <div class="pn-dims-grid" id="pn-dims-grid"></div>
                        </div>

                        <div class="pn-row-2">
                            <div>
                                <div class="pn-field-label"><span>${escapeXml(tr('Panel Fill'))}</span></div>
                                <select id="pn-fill-preset" class="pn-select">${fillPresetOptionsHtml}</select>
                            </div>
                            <div>
                                <div class="pn-field-label"><span>${escapeXml(tr('Line Weight'))}</span></div>
                                <select id="pn-line-weight" class="pn-select">${lineWeightOptionsHtml}</select>
                            </div>
                        </div>

                        <div>
                            <div class="pn-field-label"><span>${escapeXml(tr('Colors'))}</span></div>
                            <div class="pn-color-grid">
                                <button type="button" class="pn-color-chip" data-color-key="panelFill" title="${escapeXml(tr('Panel Fill Color'))}">
                                    <span>${escapeXml(tr('Fill'))}</span>
                                    <span class="pn-swatch-box${cfg.panelFill === 'none' ? ' pn-swatch-checker' : ''}" id="pn-swatch-panelFill" style="${cfg.panelFill !== 'none' ? 'background:' + escapeXml(cfg.panelFill) : ''}"></span>
                                </button>
                                <button type="button" class="pn-color-chip" data-color-key="cutColor" title="${escapeXml(tr('Cut Line Color'))}">
                                    <span>${escapeXml(tr('Cut'))}</span>
                                    <span class="pn-swatch-box" id="pn-swatch-cutColor" style="background:${escapeXml(cfg.cutColor)};"></span>
                                </button>
                                <button type="button" class="pn-color-chip" data-color-key="scoreColor" title="${escapeXml(tr('Fold Line Color'))}">
                                    <span>${escapeXml(tr('Fold'))}</span>
                                    <span class="pn-swatch-box" id="pn-swatch-scoreColor" style="background:${escapeXml(cfg.scoreColor)};"></span>
                                </button>
                            </div>
                        </div>

                        <div>
                            <div class="pn-field-label"><span>${escapeXml(tr('Guides & Print Scale'))}</span></div>
                            <div class="pn-checks-box">
                                <label class="pn-check-label">
                                    <input type="checkbox" id="pn-chk-guides"${cfg.showGuides ? ' checked' : ''}>
                                    <span>${escapeXml(tr('Show Face & Glue Guides'))}</span>
                                </label>
                                <label class="pn-check-label">
                                    <input type="checkbox" id="pn-chk-legend"${cfg.showLegend ? ' checked' : ''}>
                                    <span>${escapeXml(tr('Include Cut/Fold Legend & 50mm Scale Bar'))}</span>
                                </label>
                                <label class="pn-check-label">
                                    <input type="checkbox" id="pn-chk-autofit"${cfg.autoFitPage ? ' checked' : ''}>
                                    <span>${escapeXml(tr('Auto-Scale to Fit Page if Oversized'))}</span>
                                </label>
                            </div>
                        </div>
                    </div>

                    <div class="pn-preview-pane">
                        <div class="pn-preview-card">
                            <div class="pn-preview-toolbar">
                                <div class="pn-preview-tabs" role="tablist">
                                    <button type="button" class="pn-ptab active" id="pn-tab-2d">
                                        <i class="fas fa-drafting-compass" aria-hidden="true"></i>
                                        <span>${escapeXml(tr('2D Die-Cut Net'))}</span>
                                    </button>
                                    <button type="button" class="pn-ptab" id="pn-tab-3d">
                                        <i class="fas fa-cube" aria-hidden="true"></i>
                                        <span>${escapeXml(tr('3D Fold Preview'))}</span>
                                    </button>
                                </div>
                                <div id="pn-fit-badge-host"></div>
                            </div>

                            <div class="pn-stage-host">
                                <div class="pn-svg-wrap" id="pn-svg-wrap"></div>
                                <canvas id="pn-3d-canvas"></canvas>
                            </div>

                            <div class="pn-status-bar">
                                <span id="pn-net-size-readout"></span>
                                <div class="pn-fold-controls" id="pn-fold-controls">
                                    <span style="font-weight:700;" id="pn-fold-label">${escapeXml(tr('Fold'))}: 78%</span>
                                    <input type="range" min="0" max="100" value="78" class="pn-fold-slider" id="pn-fold-slider" aria-label="${escapeXml(tr('Fold Progress'))}">
                                    <button type="button" class="pn-anim-btn" id="pn-anim-btn">
                                        <i class="fas fa-play" id="pn-anim-icon" aria-hidden="true"></i>
                                        <span id="pn-anim-text">${escapeXml(tr('Animate'))}</span>
                                    </button>
                                    <span style="font-size:11px; opacity:0.8;">${escapeXml(tr('Drag to rotate 3D preview'))}</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="pn-modal-footer">
                    <button type="button" class="pn-btn-secondary" id="pn-download-svg-btn" title="${escapeXml(tr('Download vector SVG for Cricut, Silhouette, or laser cutters'))}">
                        <i class="fas fa-download" aria-hidden="true"></i>
                        <span>${escapeXml(tr('Download SVG'))}</span>
                    </button>
                    <div class="pn-footer-right">
                        <button type="button" class="pn-btn-secondary" id="pn-cancel-btn">${escapeXml(tr('Cancel'))}</button>
                        <button type="button" class="pn-btn-primary" id="pn-insert-btn">
                            <i class="fas fa-check" aria-hidden="true"></i>
                            <span>${escapeXml(editEl ? tr('Update Net Template') : tr('Insert Net Template'))}</span>
                        </button>
                    </div>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        const modalBox = overlay.querySelector('#pn-modal-box');
        const headerEl = overlay.querySelector('#pn-modal-header');
        const teardownDrag = makeModalDraggable(modalBox, headerEl);
        const selectCtrl = enhanceSelectControls(overlay);

        const dimsGrid = overlay.querySelector('#pn-dims-grid');
        const svgWrap = overlay.querySelector('#pn-svg-wrap');
        const canvas3d = overlay.querySelector('#pn-3d-canvas');
        const fitHost = overlay.querySelector('#pn-fit-badge-host');
        const sizeReadout = overlay.querySelector('#pn-net-size-readout');
        const foldControls = overlay.querySelector('#pn-fold-controls');
        const foldSlider = overlay.querySelector('#pn-fold-slider');
        const foldLabel = overlay.querySelector('#pn-fold-label');

        let latestRendered = null;

        function renderDimensionInputs() {
            const spec = MODEL_SPECS[cfg.modelId];
            const isInch = cfg.units === 'in';
            const step = isInch ? '0.05' : '1';
            const unitTxt = isInch ? 'in' : 'mm';

            dimsGrid.innerHTML = spec.fields.map(f => {
                const mmVal = cfg[f.key];
                const dispVal = isInch ? (mmVal / IN_TO_MM).toFixed(2) : Math.round(mmVal);
                return `<div class="pn-dim-item">
                    <label class="pn-dim-sub" for="pn-dim-${f.key}">${escapeXml(tr(f.label))}</label>
                    <div class="pn-input-wrap">
                        <input type="number" class="pn-input" id="pn-dim-${f.key}" data-dim-key="${f.key}" step="${step}" value="${dispVal}">
                        <span class="pn-unit-suffix">${unitTxt}</span>
                    </div>
                </div>`;
            }).join('');

            dimsGrid.querySelectorAll('input[data-dim-key]').forEach(inp => {
                const onDimInput = () => {
                    const key = inp.getAttribute('data-dim-key');
                    const rawNum = parseFloat(inp.value);
                    if (!Number.isFinite(rawNum) || rawNum <= 0) return;
                    const nextMm = cfg.units === 'in' ? (rawNum * IN_TO_MM) : rawNum;
                    const nextObj = Object.assign({}, cfg);
                    nextObj[key] = nextMm;
                    cfg = normalizeConfig(nextObj);
                    refreshPreview();
                };
                inp.addEventListener('input', onDimInput);
                inp.addEventListener('change', () => {
                    onDimInput();
                    renderDimensionInputs();
                });
            });
        }

        function updateSwatchesUI() {
            const fillSw = overlay.querySelector('#pn-swatch-panelFill');
            if (fillSw) {
                if (cfg.panelFill === 'none') {
                    fillSw.classList.add('pn-swatch-checker');
                    fillSw.style.background = '';
                } else {
                    fillSw.classList.remove('pn-swatch-checker');
                    fillSw.style.background = cfg.panelFill;
                }
            }
            const cutSw = overlay.querySelector('#pn-swatch-cutColor');
            if (cutSw) cutSw.style.background = cfg.cutColor;
            const scSw = overlay.querySelector('#pn-swatch-scoreColor');
            if (scSw) scSw.style.background = cfg.scoreColor;
        }

        function refreshPreview() {
            latestRendered = renderNetSvg(cfg);
            const g = latestRendered.geometry;
            const pf = latestRendered.pageFit;

            // Page fit badge
            const wDisp = cfg.units === 'in'
                ? `${(g.netWmm / IN_TO_MM).toFixed(2)} x ${(g.netHmm / IN_TO_MM).toFixed(2)} in`
                : `${Math.round(g.netWmm)} x ${Math.round(g.netHmm)} mm`;

            if (pf.fits) {
                fitHost.innerHTML = `<span class="pn-fit-badge pn-fit-ok"><i class="fas fa-check-circle" aria-hidden="true"></i>${escapeXml(tr('Fits on current page ({0})', [pf.formatLabel]))}</span>`;
            } else if (cfg.autoFitPage) {
                fitHost.innerHTML = `<span class="pn-fit-badge pn-fit-ok"><i class="fas fa-compress-arrows-alt" aria-hidden="true"></i>${escapeXml(tr('Auto-fitted ({0}%) to {1}', [Math.round(pf.fitScale * 100), pf.formatLabel]))}</span>`;
            } else {
                fitHost.innerHTML = `<span class="pn-fit-badge pn-fit-warn"><i class="fas fa-exclamation-triangle" aria-hidden="true"></i>${escapeXml(tr('Exceeds {0} page', [pf.formatLabel]))} <button type="button" class="pn-fit-fix-btn" id="pn-quick-fit-btn">${escapeXml(tr('Scale to Fit Page'))}</button></span>`;
                const qBtn = overlay.querySelector('#pn-quick-fit-btn');
                if (qBtn) {
                    qBtn.addEventListener('click', () => {
                        cfg.autoFitPage = true;
                        const chk = overlay.querySelector('#pn-chk-autofit');
                        if (chk) chk.checked = true;
                        refreshPreview();
                    });
                }
            }

            const inReadout = `${(g.netWmm / IN_TO_MM).toFixed(2)} x ${(g.netHmm / IN_TO_MM).toFixed(2)} in`;
            const mmReadout = `${Math.round(g.netWmm)} x ${Math.round(g.netHmm)} mm`;
            sizeReadout.textContent = cfg.units === 'in'
                ? `${tr('Flat Net')}: ${inReadout} (${mmReadout})`
                : `${tr('Flat Net')}: ${mmReadout} (${inReadout})`;

            if (viewMode === '2d') {
                svgWrap.style.display = 'flex';
                canvas3d.style.display = 'none';
                foldControls.classList.remove('visible');
                svgWrap.innerHTML = latestRendered.svg;
            } else {
                svgWrap.style.display = 'none';
                canvas3d.style.display = 'block';
                foldControls.classList.add('visible');
                foldLabel.textContent = `${tr('Fold')}: ${Math.round(foldPercent)}%`;
                render3DFoldCanvas(canvas3d, g, foldPercent / 100, camera);
            }
        }

        // Model tile switching
        overlay.querySelectorAll('.pn-model-tile').forEach(btn => {
            btn.addEventListener('click', () => {
                const mId = btn.getAttribute('data-model');
                if (!MODEL_SPECS[mId]) return;
                const defs = MODEL_SPECS[mId].defaults;
                cfg = normalizeConfig(Object.assign({}, cfg, defs, { modelId: mId }));
                overlay.querySelectorAll('.pn-model-tile').forEach(b => b.classList.toggle('active', b === btn));
                renderDimensionInputs();
                refreshPreview();
            });
        });

        // Unit toggle (mm / in)
        overlay.querySelectorAll('.pn-unit-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                cfg.units = btn.getAttribute('data-unit') === 'in' ? 'in' : 'mm';
                overlay.querySelectorAll('.pn-unit-btn').forEach(b => b.classList.toggle('active', b === btn));
                renderDimensionInputs();
                refreshPreview();
            });
        });

        // Fill preset & Line weight selects
        overlay.querySelector('#pn-fill-preset').addEventListener('change', (e) => {
            cfg.fillPreset = e.target.value;
            const p = PANEL_FILL_PRESETS.find(x => x.id === cfg.fillPreset);
            if (p && cfg.fillPreset !== 'custom') cfg.panelFill = p.color;
            else if (cfg.fillPreset === 'custom' && cfg.panelFill === 'none') cfg.panelFill = '#f8fafc';
            updateSwatchesUI();
            refreshPreview();
        });
        overlay.querySelector('#pn-line-weight').addEventListener('change', (e) => {
            cfg.lineWeight = e.target.value;
            refreshPreview();
        });

        // CustomColorPicker swatches
        overlay.querySelectorAll('.pn-color-chip').forEach(chip => {
            chip.addEventListener('click', (e) => {
                e.stopPropagation();
                selectCtrl.closeAll();
                const key = chip.getAttribute('data-color-key');
                const initCol = (cfg[key] && cfg[key] !== 'none') ? cfg[key] : '#ffffff';
                const applyCol = (picked) => {
                    const clean = normalizeHexColor(picked, initCol);
                    cfg[key] = clean;
                    if (key === 'panelFill') {
                        cfg.fillPreset = clean === 'none' ? 'none' : 'custom';
                        const sel = overlay.querySelector('#pn-fill-preset');
                        if (sel) sel.value = cfg.fillPreset;
                        selectCtrl.syncAll();
                    }
                    updateSwatchesUI();
                    refreshPreview();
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
        });

        // Checkboxes
        overlay.querySelector('#pn-chk-guides').addEventListener('change', (e) => {
            cfg.showGuides = !!e.target.checked;
            refreshPreview();
        });
        overlay.querySelector('#pn-chk-legend').addEventListener('change', (e) => {
            cfg.showLegend = !!e.target.checked;
            refreshPreview();
        });
        overlay.querySelector('#pn-chk-autofit').addEventListener('change', (e) => {
            cfg.autoFitPage = !!e.target.checked;
            refreshPreview();
        });

        // 2D / 3D View Switcher + Fold Slider + Animation + Drag-to-Orbit
        const stopAnim = () => {
            isAnimating = false;
            if (animRafId) { cancelAnimationFrame(animRafId); animRafId = null; }
            const ic = overlay.querySelector('#pn-anim-icon');
            const tx = overlay.querySelector('#pn-anim-text');
            if (ic) ic.className = 'fas fa-play';
            if (tx) tx.textContent = tr('Animate');
        };

        overlay.querySelector('#pn-tab-2d').addEventListener('click', () => {
            stopAnim();
            viewMode = '2d';
            overlay.querySelector('#pn-tab-2d').classList.add('active');
            overlay.querySelector('#pn-tab-3d').classList.remove('active');
            refreshPreview();
        });
        overlay.querySelector('#pn-tab-3d').addEventListener('click', () => {
            viewMode = '3d';
            overlay.querySelector('#pn-tab-3d').classList.add('active');
            overlay.querySelector('#pn-tab-2d').classList.remove('active');
            refreshPreview();
        });

        foldSlider.addEventListener('input', () => {
            stopAnim();
            foldPercent = clamp(foldSlider.value, 0, 100);
            foldLabel.textContent = `${tr('Fold')}: ${Math.round(foldPercent)}%`;
            if (latestRendered) {
                render3DFoldCanvas(canvas3d, latestRendered.geometry, foldPercent / 100, camera);
            }
        });

        overlay.querySelector('#pn-anim-btn').addEventListener('click', () => {
            if (isAnimating) {
                stopAnim();
                return;
            }
            isAnimating = true;
            const ic = overlay.querySelector('#pn-anim-icon');
            const tx = overlay.querySelector('#pn-anim-text');
            if (ic) ic.className = 'fas fa-pause';
            if (tx) tx.textContent = tr('Pause');
            if (foldPercent >= 99) animDir = -1;
            else if (foldPercent <= 1) animDir = 1;

            let lastTs = performance.now();
            const stepAnim = (ts) => {
                if (!isAnimating) return;
                const dt = Math.min(50, ts - lastTs);
                lastTs = ts;
                foldPercent += animDir * (dt * 0.045);
                if (foldPercent >= 100) { foldPercent = 100; animDir = -1; }
                else if (foldPercent <= 0) { foldPercent = 0; animDir = 1; }
                foldSlider.value = String(Math.round(foldPercent));
                foldLabel.textContent = `${tr('Fold')}: ${Math.round(foldPercent)}%`;
                camera.yaw += dt * 0.00035;
                if (latestRendered) {
                    render3DFoldCanvas(canvas3d, latestRendered.geometry, foldPercent / 100, camera);
                }
                animRafId = requestAnimationFrame(stepAnim);
            };
            animRafId = requestAnimationFrame(stepAnim);
        });

        // Mouse / pointer drag-to-orbit on 3D canvas
        let orbitDrag = null;
        canvas3d.addEventListener('pointerdown', (e) => {
            orbitDrag = { x: e.clientX, y: e.clientY, yaw: camera.yaw, pitch: camera.pitch };
            try { canvas3d.setPointerCapture(e.pointerId); } catch (_) {}
        });
        canvas3d.addEventListener('pointermove', (e) => {
            if (!orbitDrag) return;
            const dx = e.clientX - orbitDrag.x;
            const dy = e.clientY - orbitDrag.y;
            camera.yaw = orbitDrag.yaw + dx * 0.011;
            camera.pitch = clamp(orbitDrag.pitch + dy * 0.011, -1.25, 1.35);
            if (latestRendered && !isAnimating) {
                render3DFoldCanvas(canvas3d, latestRendered.geometry, foldPercent / 100, camera);
            }
        });
        const endOrbit = () => { orbitDrag = null; };
        canvas3d.addEventListener('pointerup', endOrbit);
        canvas3d.addEventListener('pointercancel', endOrbit);

        // Help, Close, Attention Flash, Download SVG & Insert
        overlay.querySelector('#pn-help-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            selectCtrl.closeAll();
            if (window.OpenPublisherHelp && typeof window.OpenPublisherHelp.open === 'function') {
                window.OpenPublisherHelp.open('paper-nets');
            }
        });

        let onKeyDown = null;
        const closeModal = () => {
            stopAnim();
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

        overlay.querySelector('#pn-close-x').addEventListener('click', closeModal);
        overlay.querySelector('#pn-cancel-btn').addEventListener('click', closeModal);

        // Subtle XP-style window attention flash on backdrop click
        overlay.addEventListener('mousedown', (e) => {
            if (window.CustomColorPicker && window.CustomColorPicker.isOpen) return;
            if (e.target === overlay) {
                if (typeof window.triggerModalPulse === 'function') {
                    window.triggerModalPulse(modalBox);
                } else if (typeof window.triggerModalAttentionFlash === 'function') {
                    window.triggerModalAttentionFlash(modalBox);
                }
            }
        });

        overlay.querySelector('#pn-download-svg-btn').addEventListener('click', () => {
            downloadNetAsSvg(cfg);
        });

        overlay.querySelector('#pn-insert-btn').addEventListener('click', () => {
            const finalCfg = Object.assign({}, cfg);
            closeModal();
            insertOrUpdateNetOnCanvas(finalCfg, editEl);
        });

        renderDimensionInputs();
        updateSwatchesUI();
        selectCtrl.syncAll();
        refreshPreview();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', installCanvasHandlers);
    } else {
        installCanvasHandlers();
    }

    window.PaperNetsStudio = {
        showModal,
        buildNetGeometry,
        renderNetSvg
    };
})(window);
