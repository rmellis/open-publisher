/**
 * OpenPublisher - Colored Paper Stock Proofing Preview & Kraft / Pastel Print Assist (v5.32.14)
 * Session-only subtractive paper stock proofing overlay (mix-blend-mode: multiply) with
 * optional procedural paper fiber grain, live Print Assist preview, and print-time pixel
 * compensation for pastel card, cream stock, and brown recycled kraft paper.
 */
(function(window) {
    'use strict';

    const PANEL_ID = 'op-paper-stock-panel';
    const OVERLAY_ID = 'op-paper-stock-overlay';
    const PILL_ID = 'op-paper-stock-pill';
    const STYLE_ID = 'op-paper-stock-style';
    const SVG_DEFS_ID = 'op-paper-stock-svg-defs';
    const SVG_FILTER_ID = 'op-paper-stock-assist-filter';

    const PRESETS = [
        { id: 'off', label: 'White Paper (Off)', hex: '#FFFFFF', defaultGrain: false, group: 'none' },
        { id: 'kraft-brown', label: 'Brown Kraft', hex: '#C49A6C', defaultGrain: true, group: 'kraft' },
        { id: 'kraft-dark', label: 'Dark Recycled Kraft', hex: '#A47B52', defaultGrain: true, group: 'kraft' },
        { id: 'cream-ivory', label: 'Warm Cream / Ivory', hex: '#F5EBD6', defaultGrain: true, group: 'pastel' },
        { id: 'pastel-yellow', label: 'Pastel Yellow', hex: '#FFF099', defaultGrain: false, group: 'pastel' },
        { id: 'pastel-blue', label: 'Pastel Blue', hex: '#CCE6FF', defaultGrain: false, group: 'pastel' },
        { id: 'pastel-pink', label: 'Pastel Pink', hex: '#FFD6E5', defaultGrain: false, group: 'pastel' },
        { id: 'pastel-sage', label: 'Pastel Sage Green', hex: '#D4EBD0', defaultGrain: false, group: 'pastel' },
        { id: 'custom', label: 'Custom Stock Color', hex: '#E8D8C3', defaultGrain: false, group: 'custom' }
    ];

    const ASSIST_MODES = [
        { id: 'off', label: 'Proof Only (Normal Print)', desc: 'Simulate colored paper on screen without changing printed inks.' },
        { id: 'pastel-compensate', label: 'Pastel Counter-Balance', desc: 'Pre-balances ink channels to counter yellow, cream, or pastel casts.' },
        { id: 'kraft-boost', label: 'Kraft High-Contrast Boost', desc: 'Deepens light colors and boosts ink density so graphics read on brown kraft.' },
        { id: 'monochrome-kraft', label: 'Rich Black Ink Only', desc: 'Crisp high-contrast charcoal/black ink for rustic kraft or bright stock.' }
    ];

    const GRAIN_SVG_URI = 'url("data:image/svg+xml,' + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160">' +
        '<filter id="g"><feTurbulence type="fractalNoise" baseFrequency="0.78" numOctaves="3" stitchTiles="stitch"/>' +
        '<feColorMatrix type="saturate" values="0"/>' +
        '<feComponentTransfer><feFuncA type="linear" slope="0.09"/></feComponentTransfer></filter>' +
        '<rect width="160" height="160" filter="url(#g)"/></svg>'
    ) + '")';

    const _state = {
        presetId: 'off',
        customHex: '#E8D8C3',
        paperGrain: false,
        assistMode: 'off',
        assistStrength: 75,
        previewAssistOnCanvas: true,
        comparingRaw: false
    };

    let _skipAssistNextExport = false;
    let _paperObserver = null;
    let _observedPaper = null;
    let _langListenerBound = false;
    let _escKeyListener = null;

    function tr(str) {
        if (window.OPI18n && typeof window.OPI18n.t === 'function') {
            return window.OPI18n.t(str);
        }
        return str;
    }

    function normalizeHex(hex, fallback) {
        const raw = String(hex || '').trim();
        const m3 = raw.match(/^#?([0-9a-f]{3})$/i);
        if (m3) {
            const c = m3[1];
            return ('#' + c[0] + c[0] + c[1] + c[1] + c[2] + c[2]).toUpperCase();
        }
        const m6 = raw.match(/^#?([0-9a-f]{6})$/i);
        if (m6) {
            return ('#' + m6[1]).toUpperCase();
        }
        return fallback || '#FFFFFF';
    }

    function hexToRgb(hex) {
        const clean = normalizeHex(hex, '#FFFFFF').slice(1);
        return {
            r: parseInt(clean.slice(0, 2), 16),
            g: parseInt(clean.slice(2, 4), 16),
            b: parseInt(clean.slice(4, 6), 16)
        };
    }

    function clamp01(v) {
        return v < 0 ? 0 : (v > 1 ? 1 : v);
    }

    function getPresetById(id) {
        return PRESETS.find(p => p.id === id) || PRESETS[0];
    }

    function getActiveHex() {
        if (_state.presetId === 'off') return '#FFFFFF';
        if (_state.presetId === 'custom') return normalizeHex(_state.customHex, '#E8D8C3');
        return getPresetById(_state.presetId).hex;
    }

    function getActivePresetInfo() {
        const preset = getPresetById(_state.presetId);
        return {
            id: preset.id,
            label: tr(preset.label),
            rawLabel: preset.label,
            hex: getActiveHex(),
            group: preset.group
        };
    }

    function getAssistModeLabel(modeId) {
        const m = ASSIST_MODES.find(x => x.id === (modeId || _state.assistMode)) || ASSIST_MODES[0];
        return tr(m.label);
    }

    function getRecommendedAssistForCurrentStock() {
        if (_state.presetId === 'off') return null;
        const preset = getPresetById(_state.presetId);
        if (preset.group === 'kraft') return 'kraft-boost';
        if (preset.group === 'pastel') return 'pastel-compensate';
        if (preset.group === 'custom') {
            const rgb = hexToRgb(getActiveHex());
            const luma = (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;
            return luma < 0.72 ? 'kraft-boost' : 'pastel-compensate';
        }
        return null;
    }

    function isProofingActive() {
        return _state.presetId !== 'off';
    }

    function isPrintAssistActive() {
        if (_skipAssistNextExport) return false;
        return isProofingActive() && _state.assistMode !== 'off';
    }

    // =========================================================================
    // 1. REAL-WORLD PRINT-TIME PIXEL COMPENSATION ENGINE
    // =========================================================================

    function applyPrintAssistToCanvas(canvas) {
        const stockHex = getActiveHex();
        if (!canvas || !isPrintAssistActive()) {
            return { applied: false, mode: 'off', stockHex };
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) {
            return { applied: false, mode: _state.assistMode, stockHex };
        }
        const width = canvas.width || 0;
        const height = canvas.height || 0;
        if (width <= 0 || height <= 0) {
            return { applied: false, mode: _state.assistMode, stockHex };
        }

        const imgData = ctx.getImageData(0, 0, width, height);
        const data = imgData.data;
        const mode = _state.assistMode;
        const strength = Math.max(0, Math.min(1, (_state.assistStrength || 0) / 100));
        const stockRgb = hexToRgb(stockHex);
        const pr = Math.max(0.45, stockRgb.r / 255);
        const pg = Math.max(0.45, stockRgb.g / 255);
        const pb = Math.max(0.45, stockRgb.b / 255);

        for (let i = 0; i < data.length; i += 4) {
            const a = data[i + 3];
            if (a === 0) continue;

            const r = data[i] / 255;
            const g = data[i + 1] / 255;
            const b = data[i + 2] / 255;

            const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
            const maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
            const minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
            const chroma = maxC - minC;

            // Pure white / near-white protection: never print ink onto blank paper
            if (luma >= 0.96 && chroma <= 0.03) {
                data[i] = 255;
                data[i + 1] = 255;
                data[i + 2] = 255;
                continue;
            }

            if (mode === 'monochrome-kraft') {
                if (luma >= 0.94 && chroma <= 0.04) {
                    data[i] = 255;
                    data[i + 1] = 255;
                    data[i + 2] = 255;
                    continue;
                }
                // High-contrast dark charcoal/black curve for clean readability on dark/tinted stock
                const norm = clamp01(luma / 0.94);
                const curved = clamp01(Math.pow(norm, 1.38) * 0.92);
                const contrasted = clamp01((curved - 0.48) * 1.28 + 0.42);
                const outByte = Math.round(contrasted * 255);
                data[i] = outByte;
                data[i + 1] = outByte;
                data[i + 2] = outByte;
                continue;
            }

            const lumaWeight = luma >= 0.96 ? 0 : (luma <= 0.86 ? 1 : (0.96 - luma) / 0.10);
            const chromaWeight = chroma <= 0.03 ? 0 : (chroma >= 0.08 ? 1 : (chroma - 0.03) / 0.05);
            const inkWeight = lumaWeight > chromaWeight ? lumaWeight : chromaWeight;
            const s = strength * inkWeight;
            if (s <= 0.0001) continue;

            let rOut = r;
            let gOut = g;
            let bOut = b;

            if (mode === 'pastel-compensate') {
                const invR = 1 - s * (1 - pr);
                const invG = 1 - s * (1 - pg);
                const invB = 1 - s * (1 - pb);
                const rAdj = Math.min(1, r / (invR > 0.25 ? invR : 0.25));
                const gAdj = Math.min(1, g / (invG > 0.25 ? invG : 0.25));
                const bAdj = Math.min(1, b / (invB > 0.25 ? invB : 0.25));

                // Subtle saturation & midtone contrast guard so compensated hues stay crisp
                const lAdj = 0.2126 * rAdj + 0.7152 * gAdj + 0.0722 * bAdj;
                const satBoost = 1 + 0.12 * s;
                const cScale = 1 + 0.08 * s;
                const lCont = clamp01((lAdj - 0.5) * cScale + 0.5);
                const lDelta = lCont - lAdj;
                rOut = clamp01(lAdj + (rAdj - lAdj) * satBoost + lDelta);
                gOut = clamp01(lAdj + (gAdj - lAdj) * satBoost + lDelta);
                bOut = clamp01(lAdj + (bAdj - lAdj) * satBoost + lDelta);
            } else if (mode === 'kraft-boost') {
                // Deepen light pastels/midtones via gentle power curve so ink reads clearly on kraft
                const gamma = 1 + 0.45 * s;
                const rg = Math.pow(r, gamma);
                const gg = Math.pow(g, gamma);
                const bg = Math.pow(b, gamma);

                // Boost color saturation in luma-preserving space
                const lg = 0.2126 * rg + 0.7152 * gg + 0.0722 * bg;
                const sat = 1 + 0.35 * s;
                rOut = clamp01(lg + (rg - lg) * sat);
                gOut = clamp01(lg + (gg - lg) * sat);
                bOut = clamp01(lg + (bg - lg) * sat);

                // Snap very dark pixels slightly deeper for crisp rich black outlines & text
                if (luma < 0.22) {
                    const darkFactor = 1 - 0.18 * s * ((0.22 - luma) / 0.22);
                    rOut = clamp01(rOut * darkFactor);
                    gOut = clamp01(gOut * darkFactor);
                    bOut = clamp01(bOut * darkFactor);
                }
            }

            data[i] = Math.round(rOut * 255);
            data[i + 1] = Math.round(gOut * 255);
            data[i + 2] = Math.round(bOut * 255);
        }

        ctx.putImageData(imgData, 0, 0);
        return { applied: true, mode, stockHex };
    }

    // =========================================================================
    // 2. LIVE CANVAS OVERLAY, SVG ASSIST PREVIEW & RIBBON/PILL SYNC
    // =========================================================================

    function ensureStyles() {
        if (document.getElementById(STYLE_ID)) return;
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
            #paper.paper-stock-proofing-active {
                isolation: isolate;
            }
            #paper.paper-stock-assist-preview:not(.paper-stock-compare-raw) > .pub-element,
            #paper.paper-stock-assist-preview:not(.paper-stock-compare-raw) > [data-is-theme="true"] {
                filter: var(--op-paper-stock-assist-filter, none);
            }
            body.op-paper-stock-active #multi-page-wrapper .multi-page-slot {
                position: relative;
                isolation: isolate;
            }
            body.op-paper-stock-active #multi-page-wrapper .multi-page-slot::after {
                content: '';
                position: absolute;
                inset: 0;
                pointer-events: none;
                background-color: var(--op-paper-stock-hex, transparent);
                mix-blend-mode: multiply;
                z-index: 50;
                border-radius: inherit;
            }

            /* Floating Studio Panel (AI Studio / Find & Replace Chrome) */
            #${PANEL_ID} {
                position: fixed;
                top: 108px;
                right: 24px;
                width: 424px;
                max-width: calc(100vw - 24px);
                max-height: calc(100vh - 132px);
                z-index: 1000004;
                background: #ffffff;
                color: #1e293b;
                border: 1px solid var(--ui-border, #cccccc);
                border-radius: 12px;
                box-shadow: 0 14px 36px rgba(0, 0, 0, 0.24);
                display: flex;
                flex-direction: column;
                overflow: hidden;
                font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
                font-size: 12.5px;
                box-sizing: border-box;
            }
            html[dir="rtl"] #${PANEL_ID} {
                left: 24px;
                right: auto;
            }
            #${PANEL_ID} * {
                box-sizing: border-box;
            }
            .op-ps-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 6px 8px 6px 16px;
                background: linear-gradient(135deg, var(--ui-theme-color, #007670), var(--ui-theme-dark, #005a55));
                color: #ffffff;
                cursor: default;
                user-select: none;
                flex-shrink: 0;
            }
            .op-ps-header:active {
                cursor: default;
            }
            .op-ps-title-wrap {
                display: flex;
                align-items: center;
                gap: 8px;
                font-size: 14px;
                font-weight: 700;
                min-width: 0;
            }
            .op-ps-header-actions {
                display: flex;
                align-items: center;
                gap: 6px;
                flex-shrink: 0;
            }
            .op-ps-header-actions .custom-dialog-close {
                width: 34px;
                height: 34px;
                font-size: 17px;
                border-radius: 8px;
            }
            .op-ps-help-btn:hover {
                background: rgba(255, 255, 255, 0.25) !important;
            }
            .op-ps-body {
                padding: 11px 14px 12px 14px;
                display: flex;
                flex-direction: column;
                gap: 9px;
                overflow-y: auto;
                min-height: 0;
            }
            .op-ps-section-label {
                font-size: 11px;
                font-weight: 700;
                text-transform: uppercase;
                letter-spacing: 0.04em;
                color: var(--ui-theme-color, #007670);
                margin: 0;
                display: flex;
                align-items: center;
                justify-content: space-between;
            }
            .op-ps-swatch-grid {
                display: grid;
                grid-template-columns: repeat(3, 1fr);
                gap: 6px;
            }
            .op-ps-swatch-btn {
                display: flex;
                align-items: center;
                gap: 6px;
                padding: 5px 7px;
                min-height: 36px;
                border-radius: 8px;
                border: 1.5px solid #d8dee4;
                background: #ffffff;
                color: #1e293b;
                font-family: inherit;
                font-size: 11px;
                font-weight: 600;
                line-height: 1.18;
                text-align: start;
                cursor: pointer;
                transition: border-color 0.14s ease, box-shadow 0.14s ease, background 0.14s ease;
                min-width: 0;
            }
            .op-ps-swatch-btn:hover {
                border-color: var(--ui-theme-color, #007670);
                background: #f8fafc;
            }
            .op-ps-swatch-btn.active {
                border-color: var(--ui-theme-color, #007670);
                background: color-mix(in srgb, var(--ui-theme-color, #007670) 8%, #ffffff);
                box-shadow: 0 0 0 1px var(--ui-theme-color, #007670);
            }
            .op-ps-chip {
                width: 20px;
                height: 20px;
                border-radius: 6px;
                border: 1px solid rgba(15, 23, 42, 0.22);
                flex-shrink: 0;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                font-size: 10px;
                color: #0f172a;
                position: relative;
            }
            .op-ps-chip-check {
                display: none;
                font-size: 10px;
                font-weight: 800;
            }
            .op-ps-swatch-btn.active .op-ps-chip-check {
                display: inline-block;
            }
            .op-ps-swatch-name {
                overflow: hidden;
                display: -webkit-box;
                -webkit-line-clamp: 2;
                -webkit-box-orient: vertical;
                white-space: normal;
                word-break: break-word;
                flex: 1 1 auto;
                min-width: 0;
            }
            .op-ps-custom-row {
                display: none;
                align-items: center;
                gap: 8px;
                padding: 6px 9px;
                border-radius: 8px;
                background: #f8fafc;
                border: 1px solid #cbd5e1;
            }
            .op-ps-custom-row.is-visible {
                display: flex;
            }
            .op-ps-custom-row input[type="color"] {
                width: 34px;
                height: 26px;
                border: 1px solid #cbd5e1;
                border-radius: 6px;
                padding: 0;
                background: transparent;
                cursor: pointer;
            }
            .op-ps-hex-input {
                width: 96px;
                height: 28px;
                padding: 0 8px;
                border: 1.5px solid #cbd5e1;
                border-radius: 6px;
                font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
                font-size: 12px;
                color: #0f172a;
                background: #ffffff;
                outline: none;
            }
            .op-ps-hex-input:focus {
                border-color: var(--ui-theme-color, #007670);
            }
            .op-ps-toggle-row {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 8px;
                flex-wrap: wrap;
                padding: 2px 0;
            }
            .op-ps-checkbox {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                font-size: 12px;
                font-weight: 600;
                color: #334155;
                cursor: pointer;
                user-select: none;
            }
            .op-ps-checkbox input[type="checkbox"] {
                accent-color: var(--ui-theme-color, #007670);
                width: 14px;
                height: 14px;
                margin: 0;
                cursor: pointer;
            }
            .op-ps-mini-actions {
                display: flex;
                align-items: center;
                gap: 6px;
            }
            .op-ps-pill-btn {
                height: 26px;
                padding: 0 10px;
                border-radius: 999px;
                border: 1px solid #cbd5e1;
                background: #f1f5f9;
                color: #334155;
                font-family: inherit;
                font-size: 11px;
                font-weight: 700;
                cursor: pointer;
                transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease;
                user-select: none;
            }
            .op-ps-pill-btn:hover:not(:disabled) {
                border-color: var(--ui-theme-color, #007670);
                color: var(--ui-theme-color, #007670);
                background: #ffffff;
            }
            .op-ps-pill-btn.is-held {
                background: var(--ui-theme-color, #007670);
                border-color: var(--ui-theme-color, #007670);
                color: #ffffff;
            }
            .op-ps-pill-btn:disabled {
                opacity: 0.45;
                cursor: not-allowed;
            }
            .op-ps-assist-list {
                display: flex;
                flex-direction: column;
                gap: 5px;
            }
            .op-ps-assist-card {
                display: flex;
                align-items: flex-start;
                gap: 8px;
                padding: 6px 9px;
                border-radius: 8px;
                border: 1.5px solid #e2e8f0;
                background: #ffffff;
                cursor: pointer;
                transition: border-color 0.14s ease, background 0.14s ease;
            }
            .op-ps-assist-card:hover {
                border-color: var(--ui-theme-color, #007670);
            }
            .op-ps-assist-card.active {
                border-color: var(--ui-theme-color, #007670);
                background: color-mix(in srgb, var(--ui-theme-color, #007670) 8%, #ffffff);
            }
            .op-ps-assist-card input[type="radio"] {
                margin: 2px 0 0 0;
                accent-color: var(--ui-theme-color, #007670);
                cursor: pointer;
                flex-shrink: 0;
            }
            .op-ps-assist-text {
                flex: 1 1 auto;
                min-width: 0;
            }
            .op-ps-assist-title-row {
                display: flex;
                align-items: center;
                gap: 6px;
                flex-wrap: wrap;
            }
            .op-ps-assist-title {
                font-size: 12px;
                font-weight: 700;
                color: #0f172a;
            }
            .op-ps-rec-badge {
                display: none;
                font-size: 10px;
                font-weight: 700;
                padding: 1px 6px;
                border-radius: 999px;
                background: var(--ui-theme-color, #007670);
                color: #ffffff;
            }
            .op-ps-rec-badge.is-visible {
                display: inline-block;
            }
            .op-ps-assist-desc {
                display: block;
                font-size: 11px;
                line-height: 1.32;
                color: #475569;
                margin-top: 1px;
            }
            .op-ps-strength-box {
                display: none;
                flex-direction: column;
                gap: 6px;
                padding: 7px 10px;
                border-radius: 8px;
                background: #f8fafc;
                border: 1px solid #e2e8f0;
            }
            .op-ps-strength-box.is-visible {
                display: flex;
            }
            .op-ps-slider-row {
                display: flex;
                align-items: center;
                gap: 8px;
            }
            .op-ps-slider-row input[type="range"] {
                flex: 1 1 auto;
                accent-color: var(--ui-theme-color, #007670);
                cursor: pointer;
            }
            .op-ps-slider-val {
                min-width: 36px;
                text-align: end;
                font-size: 11.5px;
                font-weight: 700;
                color: var(--ui-theme-color, #007670);
                font-variant-numeric: tabular-nums;
            }
            .op-ps-physics-note {
                display: flex;
                align-items: flex-start;
                gap: 8px;
                padding: 7px 9px;
                border-radius: 8px;
                background: #f8fafc;
                border: 1px solid #e2e8f0;
                font-size: 11px;
                line-height: 1.38;
                color: #475569;
            }
            .op-ps-physics-note i {
                color: var(--ui-theme-color, #007670);
                margin-top: 2px;
                flex-shrink: 0;
            }

            /* Floating Bottom Status Pill */
            #${PILL_ID} {
                position: fixed;
                bottom: 38px;
                left: 50%;
                transform: translateX(-50%);
                z-index: 9800;
                display: inline-flex;
                align-items: center;
                gap: 8px;
                padding: 5px 8px 5px 10px;
                border-radius: 999px;
                background: #ffffff;
                color: #0f172a;
                border: 1.5px solid var(--ui-theme-color, #007670);
                box-shadow: 0 8px 24px rgba(0, 0, 0, 0.18);
                font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
                font-size: 12px;
                font-weight: 600;
                white-space: nowrap;
                max-width: calc(100vw - 24px);
                box-sizing: border-box;
            }
            .op-ps-pill-dot {
                width: 14px;
                height: 14px;
                border-radius: 50%;
                border: 1px solid rgba(15, 23, 42, 0.28);
                flex-shrink: 0;
            }
            .op-ps-pill-badge {
                font-size: 10.5px;
                font-weight: 700;
                padding: 1px 7px;
                border-radius: 999px;
                background: var(--ui-theme-color, #007670);
                color: #ffffff;
            }
            .op-ps-pill-cfg {
                border: none;
                background: #e2eceb;
                color: var(--ui-theme-dark, #005a55);
                font-family: inherit;
                font-size: 11px;
                font-weight: 700;
                padding: 3px 9px;
                border-radius: 999px;
                cursor: pointer;
            }
            .op-ps-pill-cfg:hover {
                background: #d2e3e1;
            }
            .op-ps-pill-off {
                width: 22px;
                height: 22px;
                border: none;
                border-radius: 50%;
                background: transparent;
                color: #64748b;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                cursor: pointer;
                font-size: 12px;
            }
            .op-ps-pill-off:hover {
                background: #fee2e2;
                color: #dc2626;
            }

            /* Dark Mode */
            body.dark-mode #${PANEL_ID} {
                background: #1e1e1e;
                color: #f1f5f9;
                border-color: #334155;
                box-shadow: 0 18px 44px rgba(0, 0, 0, 0.56);
            }
            body.dark-mode .op-ps-section-label,
            body.dark-mode .op-ps-slider-val {
                color: #5eead4;
            }
            body.dark-mode .op-ps-swatch-btn,
            body.dark-mode .op-ps-assist-card {
                background: #252526;
                border-color: #3f3f46;
                color: #f1f5f9;
            }
            body.dark-mode .op-ps-swatch-btn:hover,
            body.dark-mode .op-ps-assist-card:hover {
                border-color: var(--ui-theme-color, #14b8a6);
                background: #2d2d30;
            }
            body.dark-mode .op-ps-swatch-btn.active,
            body.dark-mode .op-ps-assist-card.active {
                border-color: var(--ui-theme-color, #14b8a6);
                background: color-mix(in srgb, var(--ui-theme-color, #14b8a6) 18%, #252526);
            }
            body.dark-mode .op-ps-assist-title,
            body.dark-mode .op-ps-checkbox {
                color: #f1f5f9;
            }
            body.dark-mode .op-ps-assist-desc,
            body.dark-mode .op-ps-physics-note {
                color: #cbd5e1;
            }
            body.dark-mode .op-ps-custom-row,
            body.dark-mode .op-ps-strength-box,
            body.dark-mode .op-ps-physics-note {
                background: #141416;
                border-color: #3f3f46;
            }
            body.dark-mode .op-ps-hex-input {
                background: #252526;
                color: #f8fafc;
                border-color: #3f3f46;
            }
            body.dark-mode .op-ps-pill-btn {
                background: #2d2d30;
                border-color: #3f3f46;
                color: #e2e8f0;
            }
            body.dark-mode #${PILL_ID} {
                background: #1e293b;
                color: #f8fafc;
                border-color: var(--ui-theme-color, #14b8a6);
                box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
            }
            body.dark-mode .op-ps-pill-cfg {
                background: #334155;
                color: #e2e8f0;
            }
            body.dark-mode .op-ps-pill-cfg:hover {
                background: #475569;
            }

            /* Bright Theme High-Contrast Overrides */
            body.bright-theme:not(.dark-mode) .op-ps-header,
            body.bright-theme:not(.dark-mode) .op-ps-header .custom-dialog-close,
            body.bright-theme:not(.dark-mode) .op-ps-rec-badge,
            body.bright-theme:not(.dark-mode) .op-ps-pill-badge,
            body.bright-theme:not(.dark-mode) .op-ps-pill-btn.is-held {
                color: #111111 !important;
            }
            body.bright-theme:not(.dark-mode) .op-ps-help-btn:hover,
            body.bright-theme:not(.dark-mode) .op-ps-header .custom-dialog-close:hover {
                background: rgba(0, 0, 0, 0.14) !important;
                color: #000000 !important;
            }

            @media print {
                #${OVERLAY_ID},
                #${PANEL_ID},
                #${PILL_ID},
                #${SVG_DEFS_ID} {
                    display: none !important;
                }
            }
        `;
        document.head.appendChild(style);
    }

    function ensureSvgFilterDefs() {
        let svg = document.getElementById(SVG_DEFS_ID);
        if (!svg) {
            svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.id = SVG_DEFS_ID;
            svg.setAttribute('aria-hidden', 'true');
            svg.setAttribute('data-html2canvas-ignore', 'true');
            svg.setAttribute('data-no-i18n', 'true');
            svg.style.cssText = 'position:absolute; width:0; height:0; overflow:hidden; pointer-events:none;';
            document.body.appendChild(svg);
        }
        return svg;
    }

    function updateLiveAssistPreviewFilter(paper) {
        if (!paper) return;
        const shouldPreview = isProofingActive() && _state.assistMode !== 'off' && _state.previewAssistOnCanvas;
        paper.classList.toggle('paper-stock-assist-preview', shouldPreview);
        paper.classList.toggle('paper-stock-compare-raw', !!_state.comparingRaw);

        if (!shouldPreview) {
            paper.style.removeProperty('--op-paper-stock-assist-filter');
            return;
        }

        const strength = Math.max(0, Math.min(1, (_state.assistStrength || 0) / 100));
        if (_state.assistMode === 'monochrome-kraft') {
            paper.style.setProperty('--op-paper-stock-assist-filter', 'grayscale(1) contrast(1.36) brightness(0.92)');
            return;
        }

        const svg = ensureSvgFilterDefs();
        if (_state.assistMode === 'kraft-boost') {
            const gamma = (1 + 0.42 * strength).toFixed(3);
            const sat = (1 + 0.35 * strength).toFixed(3);
            svg.innerHTML =
                `<defs><filter id="${SVG_FILTER_ID}" color-interpolation-filters="sRGB">` +
                `<feComponentTransfer>` +
                `<feFuncR type="gamma" amplitude="1" exponent="${gamma}" offset="0"/>` +
                `<feFuncG type="gamma" amplitude="1" exponent="${gamma}" offset="0"/>` +
                `<feFuncB type="gamma" amplitude="1" exponent="${gamma}" offset="0"/>` +
                `</feComponentTransfer>` +
                `<feColorMatrix type="saturate" values="${sat}"/>` +
                `</filter></defs>`;
            paper.style.setProperty('--op-paper-stock-assist-filter', `url(#${SVG_FILTER_ID})`);
            return;
        }

        if (_state.assistMode === 'pastel-compensate') {
            const rgb = hexToRgb(getActiveHex());
            const pr = Math.max(0.45, rgb.r / 255);
            const pg = Math.max(0.45, rgb.g / 255);
            const pb = Math.max(0.45, rgb.b / 255);
            const gr = Math.min(1.65, 1 / (1 - strength * (1 - pr))).toFixed(3);
            const gg = Math.min(1.65, 1 / (1 - strength * (1 - pg))).toFixed(3);
            const gb = Math.min(1.65, 1 / (1 - strength * (1 - pb))).toFixed(3);
            const sat = (1 + 0.12 * strength).toFixed(3);
            svg.innerHTML =
                `<defs><filter id="${SVG_FILTER_ID}" color-interpolation-filters="sRGB">` +
                `<feColorMatrix type="matrix" values="${gr} 0 0 0 0  0 ${gg} 0 0 0  0 0 ${gb} 0 0  0 0 0 1 0"/>` +
                `<feColorMatrix type="saturate" values="${sat}"/>` +
                `</filter></defs>`;
            paper.style.setProperty('--op-paper-stock-assist-filter', `url(#${SVG_FILTER_ID})`);
        }
    }

    function detachPaperObserver() {
        if (_paperObserver) {
            try { _paperObserver.disconnect(); } catch (_) {}
            _paperObserver = null;
        }
        _observedPaper = null;
    }

    function ensurePaperObserver(paper) {
        if (!paper || typeof MutationObserver !== 'function') return;
        if (_paperObserver && _observedPaper === paper) return;
        detachPaperObserver();
        _observedPaper = paper;
        _paperObserver = new MutationObserver(() => {
            if (!isProofingActive()) {
                detachPaperObserver();
                return;
            }
            const curPaper = document.getElementById('paper');
            if (!curPaper) return;
            const ov = document.getElementById(OVERLAY_ID);
            if (!ov || ov.parentNode !== curPaper) {
                syncCanvasProofingOverlay();
            }
        });
        _paperObserver.observe(paper, { childList: true });
    }

    function syncRibbonButtons() {
        const active = isProofingActive();
        const viewBtn = document.getElementById('view-paper-stock-btn');
        const revBtn = document.getElementById('review-paper-stock-btn');
        if (viewBtn) viewBtn.classList.toggle('active-tool', active);
        if (revBtn) revBtn.classList.toggle('active-tool', active);
    }

    function syncStatusPill() {
        let pill = document.getElementById(PILL_ID);
        if (!isProofingActive()) {
            if (pill) pill.remove();
            return;
        }
        ensureStyles();
        if (!pill) {
            pill = document.createElement('div');
            pill.id = PILL_ID;
            pill.setAttribute('data-html2canvas-ignore', 'true');
            pill.setAttribute('data-no-i18n', 'true');
            pill.setAttribute('role', 'status');
            document.body.appendChild(pill);
        }
        const info = getActivePresetInfo();
        const assistOn = _state.assistMode !== 'off';
        pill.innerHTML =
            `<span class="op-ps-pill-dot" style="background:${info.hex};"></span>` +
            `<span class="op-ps-pill-label"></span>` +
            (assistOn ? `<span class="op-ps-pill-badge"></span>` : '') +
            `<button type="button" class="op-ps-pill-cfg" id="op-ps-pill-configure"></button>` +
            `<button type="button" class="op-ps-pill-off" id="op-ps-pill-turnoff"><i class="fas fa-times" aria-hidden="true"></i></button>`;

        const lbl = pill.querySelector('.op-ps-pill-label');
        if (lbl) lbl.textContent = info.label;
        const badge = pill.querySelector('.op-ps-pill-badge');
        if (badge) badge.textContent = tr('Print Assist ON');
        const cfgBtn = pill.querySelector('#op-ps-pill-configure');
        if (cfgBtn) {
            cfgBtn.textContent = tr('Configure');
            cfgBtn.onclick = () => openModal();
        }
        const offBtn = pill.querySelector('#op-ps-pill-turnoff');
        if (offBtn) {
            offBtn.title = tr('Turn Off Paper Stock Proofing');
            offBtn.setAttribute('aria-label', tr('Turn Off Paper Stock Proofing'));
            offBtn.onclick = () => resetProofing();
        }
    }

    function syncCanvasProofingOverlay() {
        const paper = document.getElementById('paper');
        const active = isProofingActive();
        const hex = getActiveHex();

        if (document.body) {
            document.body.classList.toggle('op-paper-stock-active', active);
            if (active) {
                document.body.style.setProperty('--op-paper-stock-hex', hex);
            } else {
                document.body.style.removeProperty('--op-paper-stock-hex');
            }
        }

        if (!active) {
            detachPaperObserver();
            const existing = document.getElementById(OVERLAY_ID);
            if (existing) existing.remove();
            if (paper) {
                paper.classList.remove('paper-stock-proofing-active', 'paper-stock-assist-preview', 'paper-stock-compare-raw');
                paper.style.removeProperty('--op-paper-stock-assist-filter');
            }
            syncRibbonButtons();
            syncStatusPill();
            return;
        }

        ensureStyles();
        if (paper) {
            paper.classList.add('paper-stock-proofing-active');
            let ov = document.getElementById(OVERLAY_ID);
            if (!ov) {
                ov = document.createElement('div');
                ov.id = OVERLAY_ID;
            }
            ov.className = 'ignore-selection';
            ov.setAttribute('data-html2canvas-ignore', 'true');
            ov.setAttribute('data-no-i18n', 'true');
            ov.setAttribute('data-is-guide', 'true');
            ov.setAttribute('aria-hidden', 'true');
            ov.style.cssText =
                `position:absolute; inset:0; width:100%; height:100%; pointer-events:none; ` +
                `z-index:9400; mix-blend-mode:multiply; background-color:${hex};` +
                (_state.paperGrain ? ` background-image:${GRAIN_SVG_URI}; background-repeat:repeat; background-size:160px 160px;` : '');
            if (ov.parentNode !== paper) {
                paper.appendChild(ov);
            }
            updateLiveAssistPreviewFilter(paper);
            ensurePaperObserver(paper);
        }

        syncRibbonButtons();
        syncStatusPill();
    }

    // Hook renderPage once so page switches always keep the proofing overlay mounted
    function hookRenderPageOnce() {
        if (typeof window.renderPage === 'function' && !window.renderPage._opPaperStockWrapped) {
            const origRenderPage = window.renderPage;
            const wrapped = function() {
                const res = origRenderPage.apply(this, arguments);
                if (isProofingActive()) {
                    syncCanvasProofingOverlay();
                }
                return res;
            };
            wrapped._opPaperStockWrapped = true;
            window.renderPage = wrapped;
        }
    }

    // =========================================================================
    // 3. FLOATING STUDIO PANEL UI
    // =========================================================================

    function updatePanelUI() {
        const panel = document.getElementById(PANEL_ID);
        if (!panel) return;

        const recMode = getRecommendedAssistForCurrentStock();
        const activeHex = getActiveHex();

        panel.querySelectorAll('.op-ps-swatch-btn').forEach(btn => {
            const pid = btn.getAttribute('data-preset-id');
            btn.classList.toggle('active', pid === _state.presetId);
            if (pid === 'custom') {
                const chip = btn.querySelector('.op-ps-chip');
                if (chip) chip.style.backgroundColor = normalizeHex(_state.customHex, '#E8D8C3');
            }
        });

        const customRow = panel.querySelector('#op-ps-custom-row');
        if (customRow) customRow.classList.toggle('is-visible', _state.presetId === 'custom');
        const colorPicker = panel.querySelector('#op-ps-color-picker');
        const hexInput = panel.querySelector('#op-ps-hex-input');
        if (colorPicker && document.activeElement !== colorPicker) {
            colorPicker.value = normalizeHex(_state.customHex, '#E8D8C3');
        }
        if (hexInput && document.activeElement !== hexInput) {
            hexInput.value = normalizeHex(_state.customHex, '#E8D8C3');
        }

        const grainCb = panel.querySelector('#op-ps-grain-cb');
        if (grainCb) {
            grainCb.checked = !!_state.paperGrain;
            grainCb.disabled = !isProofingActive();
        }

        const compareBtn = panel.querySelector('#op-ps-compare-btn');
        if (compareBtn) {
            compareBtn.disabled = !(isProofingActive() && _state.assistMode !== 'off' && _state.previewAssistOnCanvas);
            compareBtn.classList.toggle('is-held', !!_state.comparingRaw);
        }

        const resetBtn = panel.querySelector('#op-ps-reset-btn');
        if (resetBtn) {
            resetBtn.disabled = !isProofingActive() && _state.assistMode === 'off';
        }

        panel.querySelectorAll('.op-ps-assist-card').forEach(card => {
            const mid = card.getAttribute('data-assist-id');
            const isActive = mid === _state.assistMode;
            card.classList.toggle('active', isActive);
            const radio = card.querySelector('input[type="radio"]');
            if (radio) radio.checked = isActive;
            const badge = card.querySelector('.op-ps-rec-badge');
            if (badge) {
                badge.classList.toggle('is-visible', !!recMode && recMode === mid);
            }
        });

        const strengthBox = panel.querySelector('#op-ps-strength-box');
        const showStrength = _state.assistMode === 'pastel-compensate' || _state.assistMode === 'kraft-boost';
        const showPreviewRow = _state.assistMode !== 'off';
        if (strengthBox) {
            strengthBox.classList.toggle('is-visible', showPreviewRow);
        }
        const sliderRow = panel.querySelector('#op-ps-slider-row');
        if (sliderRow) {
            sliderRow.style.display = showStrength ? 'flex' : 'none';
        }
        const slider = panel.querySelector('#op-ps-strength-slider');
        const sliderVal = panel.querySelector('#op-ps-strength-val');
        if (slider) slider.value = String(_state.assistStrength);
        if (sliderVal) sliderVal.textContent = _state.assistStrength + '%';

        const previewCb = panel.querySelector('#op-ps-preview-assist-cb');
        if (previewCb) previewCb.checked = !!_state.previewAssistOnCanvas;

        const activeChipHex = panel.querySelector('#op-ps-active-hex');
        if (activeChipHex) {
            activeChipHex.textContent = isProofingActive() ? activeHex : '';
        }
    }

    function applyLocalizedLabels(panel) {
        if (!panel) return;
        const setText = (sel, text) => {
            const el = panel.querySelector(sel);
            if (el) el.textContent = tr(text);
        };
        const setAttr = (sel, attr, text) => {
            const el = panel.querySelector(sel);
            if (el) el.setAttribute(attr, tr(text));
        };

        setText('#op-ps-title-text', 'Paper Stock Proofing');
        setAttr('#op-ps-help-btn', 'title', 'Paper Stock Proofing Help');
        setAttr('#op-ps-help-btn', 'aria-label', 'Paper Stock Proofing Help');
        setAttr('#op-ps-close-btn', 'title', 'Close');
        setAttr('#op-ps-close-btn', 'aria-label', 'Close');
        setText('#op-ps-stock-heading', 'Paper Stock Preset');
        setText('#op-ps-custom-label', 'Custom Color:');
        setText('#op-ps-grain-label', 'Paper Grain Texture');
        setText('#op-ps-compare-btn', 'Hold to Compare (Raw Ink)');
        setText('#op-ps-reset-btn', 'Reset to White');
        setText('#op-ps-assist-heading', 'Colored Paper Print Assist');
        setText('#op-ps-strength-label', 'Assist Strength');
        setText('#op-ps-preview-assist-label', 'Live Preview Assist');
        setText('#op-ps-physics-text', 'Home and office inkjet/laser printers do not print white ink - white areas stay bare paper, and bold dark or vibrant inks read best on brown kraft stock.');

        PRESETS.forEach(p => {
            const el = panel.querySelector(`.op-ps-swatch-btn[data-preset-id="${p.id}"] .op-ps-swatch-name`);
            if (el) el.textContent = tr(p.label);
        });
        ASSIST_MODES.forEach(m => {
            const titleEl = panel.querySelector(`.op-ps-assist-card[data-assist-id="${m.id}"] .op-ps-assist-title`);
            const descEl = panel.querySelector(`.op-ps-assist-card[data-assist-id="${m.id}"] .op-ps-assist-desc`);
            const recEl = panel.querySelector(`.op-ps-assist-card[data-assist-id="${m.id}"] .op-ps-rec-badge`);
            if (titleEl) titleEl.textContent = tr(m.label);
            if (descEl) descEl.textContent = tr(m.desc);
            if (recEl) recEl.textContent = tr('Recommended');
        });
    }

    function setPreset(presetId) {
        const preset = getPresetById(presetId);
        _state.presetId = preset.id;
        _state.paperGrain = !!preset.defaultGrain;
        if (preset.id === 'off') {
            _state.assistMode = 'off';
            _state.comparingRaw = false;
        }
        syncCanvasProofingOverlay();
        updatePanelUI();
    }

    function setCustomColor(hex) {
        _state.customHex = normalizeHex(hex, _state.customHex);
        _state.presetId = 'custom';
        syncCanvasProofingOverlay();
        updatePanelUI();
    }

    function setPaperGrain(enabled) {
        _state.paperGrain = !!enabled;
        syncCanvasProofingOverlay();
        updatePanelUI();
    }

    function setAssistMode(modeId) {
        const valid = ASSIST_MODES.some(m => m.id === modeId) ? modeId : 'off';
        _state.assistMode = valid;
        if (valid !== 'off') {
            _state.previewAssistOnCanvas = true;
            if (_state.presetId === 'off') {
                // Auto-select matching stock if user picks an assist mode while on White Paper
                _state.presetId = (valid === 'pastel-compensate') ? 'cream-ivory' : 'kraft-brown';
                _state.paperGrain = getPresetById(_state.presetId).defaultGrain;
            }
        } else {
            _state.comparingRaw = false;
        }
        syncCanvasProofingOverlay();
        updatePanelUI();
    }

    function setAssistStrength(val) {
        const num = Math.max(0, Math.min(100, Math.round(Number(val) || 0)));
        _state.assistStrength = num;
        syncCanvasProofingOverlay();
        updatePanelUI();
    }

    function setPreviewAssistOnCanvas(enabled) {
        _state.previewAssistOnCanvas = !!enabled;
        if (!enabled) _state.comparingRaw = false;
        syncCanvasProofingOverlay();
        updatePanelUI();
    }

    function resetProofing() {
        _state.presetId = 'off';
        _state.paperGrain = false;
        _state.assistMode = 'off';
        _state.comparingRaw = false;
        _skipAssistNextExport = false;
        syncCanvasProofingOverlay();
        updatePanelUI();
    }

    function closeModal() {
        if (_escKeyListener) {
            document.removeEventListener('keydown', _escKeyListener, true);
            _escKeyListener = null;
        }
        _state.comparingRaw = false;
        const paper = document.getElementById('paper');
        if (paper) paper.classList.remove('paper-stock-compare-raw');
        const panel = document.getElementById(PANEL_ID);
        if (panel) panel.remove();
    }

    function openModal() {
        ensureStyles();
        hookRenderPageOnce();

        let panel = document.getElementById(PANEL_ID);
        if (panel) {
            updatePanelUI();
            return;
        }

        panel = document.createElement('div');
        panel.id = PANEL_ID;
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'false');
        panel.setAttribute('aria-labelledby', 'op-ps-title-text');
        panel.setAttribute('data-html2canvas-ignore', 'true');
        panel.setAttribute('data-no-i18n', 'true');
        panel.style.transform = 'translate(0px, 0px)';

        const swatchesHtml = PRESETS.map(p => {
            const chipBg = p.id === 'custom' ? normalizeHex(_state.customHex, '#E8D8C3') : p.hex;
            const checkColor = (p.id === 'kraft-dark') ? '#ffffff' : '#0f172a';
            return `
                <button type="button" class="op-ps-swatch-btn" data-preset-id="${p.id}">
                    <span class="op-ps-chip" style="background-color:${chipBg}; color:${checkColor};">
                        <i class="fas fa-check op-ps-chip-check" aria-hidden="true"></i>
                    </span>
                    <span class="op-ps-swatch-name">${p.label}</span>
                </button>
            `;
        }).join('');

        const assistCardsHtml = ASSIST_MODES.map(m => `
            <label class="op-ps-assist-card" data-assist-id="${m.id}">
                <input type="radio" name="op-ps-assist-mode" value="${m.id}">
                <span class="op-ps-assist-text">
                    <span class="op-ps-assist-title-row">
                        <span class="op-ps-assist-title">${m.label}</span>
                        <span class="op-ps-rec-badge">Recommended</span>
                    </span>
                    <span class="op-ps-assist-desc">${m.desc}</span>
                </span>
            </label>
        `).join('');

        panel.innerHTML = `
            <div class="op-ps-header custom-dialog-header" id="op-ps-header">
                <div class="op-ps-title-wrap">
                    <i class="fas fa-swatchbook" aria-hidden="true"></i>
                    <span id="op-ps-title-text">Paper Stock Proofing</span>
                </div>
                <div class="op-ps-header-actions">
                    <button type="button" class="custom-dialog-close op-ps-help-btn" id="op-ps-help-btn" data-help-topic="paper-stock-proofing" title="Paper Stock Proofing Help" aria-label="Paper Stock Proofing Help">
                        <i class="fas fa-question" aria-hidden="true"></i>
                    </button>
                    <button type="button" class="custom-dialog-close" id="op-ps-close-btn" title="Close" aria-label="Close">
                        <i class="fas fa-times" aria-hidden="true"></i>
                    </button>
                </div>
            </div>
            <div class="op-ps-body">
                <div class="op-ps-section-label">
                    <span id="op-ps-stock-heading">Paper Stock Preset</span>
                    <span id="op-ps-active-hex" style="font-family:monospace; opacity:0.85;"></span>
                </div>
                <div class="op-ps-swatch-grid">${swatchesHtml}</div>
                <div class="op-ps-custom-row" id="op-ps-custom-row">
                    <span id="op-ps-custom-label" style="font-weight:600; font-size:11.5px;">Custom Color:</span>
                    <input type="color" id="op-ps-color-picker" value="${normalizeHex(_state.customHex, '#E8D8C3')}">
                    <input type="text" class="op-ps-hex-input" id="op-ps-hex-input" maxlength="7" value="${normalizeHex(_state.customHex, '#E8D8C3')}">
                </div>
                <div class="op-ps-toggle-row">
                    <label class="op-ps-checkbox">
                        <input type="checkbox" id="op-ps-grain-cb">
                        <span id="op-ps-grain-label">Paper Grain Texture</span>
                    </label>
                    <div class="op-ps-mini-actions">
                        <button type="button" class="op-ps-pill-btn" id="op-ps-compare-btn">Hold to Compare (Raw Ink)</button>
                        <button type="button" class="op-ps-pill-btn" id="op-ps-reset-btn">Reset to White</button>
                    </div>
                </div>

                <div class="op-ps-section-label">
                    <span id="op-ps-assist-heading">Colored Paper Print Assist</span>
                </div>
                <div class="op-ps-assist-list">${assistCardsHtml}</div>

                <div class="op-ps-strength-box" id="op-ps-strength-box">
                    <div class="op-ps-slider-row" id="op-ps-slider-row">
                        <span id="op-ps-strength-label" style="font-weight:600; font-size:11.5px;">Assist Strength</span>
                        <input type="range" id="op-ps-strength-slider" min="0" max="100" step="1" value="${_state.assistStrength}">
                        <span class="op-ps-slider-val" id="op-ps-strength-val">${_state.assistStrength}%</span>
                    </div>
                    <label class="op-ps-checkbox">
                        <input type="checkbox" id="op-ps-preview-assist-cb" checked>
                        <span id="op-ps-preview-assist-label">Live Preview Assist</span>
                    </label>
                </div>

                <div class="op-ps-physics-note">
                    <i class="fas fa-info-circle" aria-hidden="true"></i>
                    <span id="op-ps-physics-text">Home and office inkjet/laser printers do not print white ink - white areas stay bare paper, and bold dark or vibrant inks read best on brown kraft stock.</span>
                </div>
            </div>
        `;

        document.body.appendChild(panel);
        applyLocalizedLabels(panel);
        updatePanelUI();

        const headerEl = panel.querySelector('#op-ps-header');
        if (typeof DialogSystem !== 'undefined' && typeof DialogSystem.makeDraggable === 'function' && headerEl) {
            DialogSystem.makeDraggable(panel, headerEl);
        }

        const helpBtn = panel.querySelector('#op-ps-help-btn');
        if (helpBtn) {
            helpBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (window.OpenPublisherHelp && typeof window.OpenPublisherHelp.open === 'function') {
                    window.OpenPublisherHelp.open('paper-stock-proofing');
                }
            });
        }

        const closeBtn = panel.querySelector('#op-ps-close-btn');
        if (closeBtn) {
            closeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                closeModal();
            });
        }

        panel.querySelectorAll('.op-ps-swatch-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                setPreset(btn.getAttribute('data-preset-id'));
            });
        });

        const colorPicker = panel.querySelector('#op-ps-color-picker');
        const hexInput = panel.querySelector('#op-ps-hex-input');
        if (colorPicker) {
            colorPicker.addEventListener('input', () => setCustomColor(colorPicker.value));
        }
        if (hexInput) {
            hexInput.addEventListener('input', () => {
                if (/^#?[0-9a-f]{6}$/i.test(hexInput.value.trim())) {
                    setCustomColor(hexInput.value);
                }
            });
            hexInput.addEventListener('blur', () => {
                setCustomColor(hexInput.value);
            });
        }

        const grainCb = panel.querySelector('#op-ps-grain-cb');
        if (grainCb) {
            grainCb.addEventListener('change', () => setPaperGrain(grainCb.checked));
        }

        const compareBtn = panel.querySelector('#op-ps-compare-btn');
        if (compareBtn) {
            const startCompare = () => {
                if (compareBtn.disabled) return;
                _state.comparingRaw = true;
                const paper = document.getElementById('paper');
                if (paper) paper.classList.add('paper-stock-compare-raw');
                compareBtn.classList.add('is-held');
            };
            const endCompare = () => {
                if (!_state.comparingRaw) return;
                _state.comparingRaw = false;
                const paper = document.getElementById('paper');
                if (paper) paper.classList.remove('paper-stock-compare-raw');
                compareBtn.classList.remove('is-held');
            };
            compareBtn.addEventListener('pointerdown', startCompare);
            compareBtn.addEventListener('pointerup', endCompare);
            compareBtn.addEventListener('pointerleave', endCompare);
            compareBtn.addEventListener('pointercancel', endCompare);
            compareBtn.addEventListener('blur', endCompare);
        }

        const resetBtn = panel.querySelector('#op-ps-reset-btn');
        if (resetBtn) {
            resetBtn.addEventListener('click', () => resetProofing());
        }

        panel.querySelectorAll('.op-ps-assist-card input[type="radio"]').forEach(radio => {
            radio.addEventListener('change', () => {
                if (radio.checked) setAssistMode(radio.value);
            });
        });

        const slider = panel.querySelector('#op-ps-strength-slider');
        if (slider) {
            slider.addEventListener('input', () => setAssistStrength(slider.value));
        }

        const previewCb = panel.querySelector('#op-ps-preview-assist-cb');
        if (previewCb) {
            previewCb.addEventListener('change', () => setPreviewAssistOnCanvas(previewCb.checked));
        }

        _escKeyListener = (e) => {
            if (e.key !== 'Escape') return;
            if (!document.getElementById(PANEL_ID)) return;
            if (document.getElementById('op-universal-help-overlay')) return;
            e.preventDefault();
            e.stopPropagation();
            closeModal();
        };
        document.addEventListener('keydown', _escKeyListener, true);

        if (!_langListenerBound) {
            _langListenerBound = true;
            window.addEventListener('op-language-changed', () => {
                const p = document.getElementById(PANEL_ID);
                if (p) {
                    applyLocalizedLabels(p);
                    updatePanelUI();
                }
                if (isProofingActive()) syncStatusPill();
            });
        }
    }

    window.PaperStockProofing = {
        PRESETS,
        ASSIST_MODES,
        getState: () => Object.assign({}, _state, { hex: getActiveHex() }),
        setPreset,
        setCustomColor,
        setPaperGrain,
        setAssistMode,
        setAssistStrength,
        setPreviewAssistOnCanvas,
        reset: resetProofing,
        isProofingActive,
        isPrintAssistActive,
        getActivePresetInfo,
        getAssistModeLabel,
        applyPrintAssistToCanvas,
        setTemporaryExportOverride: (skip) => { _skipAssistNextExport = !!skip; },
        open: openModal,
        close: closeModal
    };

    window.openPaperStockModal = openModal;
    window.closePaperStockModal = closeModal;
})(window);
