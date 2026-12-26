/* OpenPublisher Seasonal Christmas Snow Accent (Dec 12 - Jan 1)
 * Self-contained 3D layered snowdrifts, HiDPI offscreen snowflake sprite atlas,
 * and two-zone 60fps atmospheric snowfall with spotless page exclusion.
 */
(function () {
    'use strict';

    const STYLE_ID = 'op-seasonal-snow-style';
    const BODY_ACTIVE_CLASS = 'op-seasonal-snow-on';

    const TABS_LEDGE_ID = 'op-tabs-snow-ledge';
    const RIBBON_LEDGE_ID = 'op-ribbon-snow-ledge';
    const STATUS_LEDGE_ID = 'op-status-snow-ledge';
    const DASHBOARD_LEDGE_ID = 'op-dashboard-snow-ledge';

    const HEADER_CANVAS_ID = 'op-header-snow-canvas';
    const MAIN_CANVAS_ID = 'op-seasonal-snow-canvas';
    const TOGGLE_ID = 'op-snow-toggle-btn';

    const SPRITE_SIZE = 64;
    const SPRITE_HALF = 32;
    const FROST_MAX_PX = 3200;
    const FROST_CSS_PROPS = [
        '--op-frost-header-img',
        '--op-frost-status-img',
        '--op-frost-dash-img',
        '--op-frost-dash-side-img',
        '--op-frost-vw',
        '--op-frost-hh',
        '--op-frost-tabs-offset'
    ];

    let active = false;
    let holidayEligible = false;

    const frostState = {
        vw: 0,
        titleH: 0,
        tabsH: 0,
        themeKey: '',
        dashSideUrl: '',
        dashSideThemeKey: ''
    };

    let headerCanvas = null;
    let headerCtx = null;
    let headerParticles = [];
    let headerWidth = 0;
    let headerHeight = 0;

    let mainCanvas = null;
    let mainCtx = null;
    let mainParticles = [];
    let mainWidth = 0;
    let mainHeight = 0;
    let mainTop = 0;

    let dpr = 1;
    let spriteAtlas = null;
    let spriteThemeKey = '';

    let rafId = 0;
    let lastFrameTime = 0;
    let simSeconds = 0;
    let pausedForDrag = false;

    let isDarkMode = false;
    let isBrightTheme = false;
    let isReducedMotion = false;

    let headerExclusions = [];
    let lastHeaderRectTime = 0;
    let mainExclusions = [];
    let lastMainRectTime = 0;
    let exclusionsDirty = true;

    const pointer = {
        x: -9999,
        y: -9999,
        vx: 0,
        vy: 0,
        lastX: 0,
        lastY: 0,
        lastMoveTime: 0,
        hasPrev: false
    };

    let resizeTimer = 0;
    let localeFontSyncTimer = 0;
    let ribbonResizeObserver = null;
    let bodyClassObserver = null;
    let rootAttrObserver = null;
    let reducedMotionMq = null;
    let globalListenersBound = false;

    function getMuteStorageKey(dateObj) {
        const d = dateObj || new Date();
        const seasonYear = (d.getMonth() === 0 && d.getDate() === 1) ? (d.getFullYear() - 1) : d.getFullYear();
        return 'op_seasonal_snow_muted_' + seasonYear;
    }

    function readMutedPreference() {
        try {
            return localStorage.getItem(getMuteStorageKey()) === '1';
        } catch (_) {
            return false;
        }
    }

    function writeMutedPreference(muted) {
        try {
            const key = getMuteStorageKey();
            if (muted) {
                localStorage.setItem(key, '1');
            } else {
                localStorage.removeItem(key);
            }
        } catch (_) {}
    }

    function isHolidayDateWindow(dateObj) {
        const now = dateObj || new Date();
        const month = now.getMonth();
        const day = now.getDate();
        return (month === 11 && day >= 12) || (month === 0 && day === 1);
    }

    function getQuerySnowOverride() {
        try {
            const search = (window.location && window.location.search) ? window.location.search : '';
            if (!search) return null;
            const params = new URLSearchParams(search);
            const val = params.get('snow');
            if (val === '1') return '1';
            if (val === '0') return '0';
        } catch (_) {}
        return null;
    }

    function prefersReducedMotion() {
        if (!reducedMotionMq && typeof window.matchMedia === 'function') {
            try {
                reducedMotionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
            } catch (_) {
                reducedMotionMq = null;
            }
        }
        isReducedMotion = !!(reducedMotionMq && reducedMotionMq.matches);
        return isReducedMotion;
    }

    function syncBodyActiveClass(isOn) {
        if (!document.body || !document.body.classList) return;
        document.body.classList.toggle(BODY_ACTIVE_CLASS, !!isOn);
    }

    function ensureStylesInjected() {
        if (document.getElementById(STYLE_ID)) return;
        const styleEl = document.createElement('style');
        styleEl.id = STYLE_ID;
        styleEl.setAttribute('data-no-i18n', 'true');
        styleEl.textContent = [
            '#dashboard-overlay .dashboard-header {',
            '    position: relative;',
            '    z-index: 2;',
            '}',
            'body.op-seasonal-snow-on .title-bar {',
            '    background-color: var(--ui-theme-color) !important;',
            '    background-image: var(--op-frost-header-img, none) !important;',
            '    background-repeat: no-repeat !important;',
            '    background-size: var(--op-frost-vw, 100%) var(--op-frost-hh, 70px) !important;',
            '    background-position: 0 0 !important;',
            '    box-shadow: inset 0 1px 0 rgba(238, 249, 255, 0.30);',
            '}',
            'body.op-seasonal-snow-on .ribbon-tabs {',
            '    background-color: var(--ui-theme-color) !important;',
            '    background-image: var(--op-frost-header-img, none) !important;',
            '    background-repeat: no-repeat !important;',
            '    background-size: var(--op-frost-vw, 100%) var(--op-frost-hh, 70px) !important;',
            '    background-position: 0 var(--op-frost-tabs-offset, -35px) !important;',
            '}',
            'body.op-seasonal-snow-on .status-bar {',
            '    background-color: var(--ui-theme-color) !important;',
            '    background-image: var(--op-frost-status-img, none) !important;',
            '    background-repeat: no-repeat !important;',
            '    background-size: var(--op-frost-vw, 100%) 28px !important;',
            '    background-position: 0 0 !important;',
            '}',
            'body.op-seasonal-snow-on #dashboard-overlay .dashboard-header {',
            '    background-color: var(--ui-theme-color) !important;',
            '    background-image: var(--op-frost-dash-img, none) !important;',
            '    background-repeat: no-repeat !important;',
            '    background-size: 100% 62px !important;',
            '    background-position: 0 0 !important;',
            '    box-shadow: inset 0 1px 0 rgba(238, 249, 255, 0.28);',
            '}',
            'body.op-seasonal-snow-on #dashboard-overlay .dashboard-sidebar {',
            '    background-color: var(--ui-theme-color) !important;',
            '    background-image: var(--op-frost-dash-side-img, none) !important;',
            '    background-repeat: no-repeat !important;',
            '    background-size: 240px 100% !important;',
            '    background-position: 0 0 !important;',
            '}',
            'body.op-seasonal-snow-on #dashboard-overlay .dashboard-nav {',
            '    background-image: var(--op-frost-dash-side-img, none) !important;',
            '    background-repeat: no-repeat !important;',
            '    background-size: 250px 100% !important;',
            '    background-position: 0 0 !important;',
            '}',
            'body.op-seasonal-snow-on .ribbon-container {',
            '    border-bottom-color: transparent !important;',
            '}',
            'body.op-seasonal-snow-on .ribbon-tabs > .tab {',
            '    position: relative;',
            '    z-index: 2;',
            '}',
            'body.op-seasonal-snow-on .ribbon-tabs > .tab.active,',
            'body.op-seasonal-snow-on .ribbon-tabs > .contextual-tab.active {',
            '    position: relative;',
            '    z-index: 7;',
            '    background-color: var(--ribbon-bg) !important;',
            '    background-image: none !important;',
            '}',
            'body.op-seasonal-snow-on .ribbon-tabs > .tab.file-tab:not(.active) {',
            '    background: linear-gradient(180deg, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.07) 68%, rgba(255, 255, 255, 0) 100%) !important;',
            '    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.26), inset 1px 0 0 rgba(255, 255, 255, 0.12), inset -1px 0 0 rgba(255, 255, 255, 0.12);',
            '}',
            'body.op-seasonal-snow-on .ribbon-tabs > .tab.file-tab:not(.active):hover {',
            '    background: linear-gradient(180deg, rgba(255, 255, 255, 0.24) 0%, rgba(255, 255, 255, 0.11) 72%, rgba(255, 255, 255, 0) 100%) !important;',
            '}',
            'body.op-seasonal-snow-on.bright-theme:not(.dark-mode) .ribbon-tabs > .tab.file-tab:not(.active) {',
            '    background: linear-gradient(180deg, rgba(0, 0, 0, 0.10) 0%, rgba(0, 0, 0, 0.04) 68%, rgba(0, 0, 0, 0) 100%) !important;',
            '    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.45);',
            '}',
            'body.op-seasonal-snow-on.bright-theme:not(.dark-mode) .ribbon-tabs > .tab.file-tab:not(.active):hover {',
            '    background: linear-gradient(180deg, rgba(0, 0, 0, 0.16) 0%, rgba(0, 0, 0, 0.07) 72%, rgba(0, 0, 0, 0) 100%) !important;',
            '}',
            'body.op-seasonal-snow-on .ribbon-tabs > .tab.file-tab.active {',
            '    background: var(--ribbon-bg) !important;',
            '    background-image: none !important;',
            '    color: var(--ui-text) !important;',
            '    box-shadow: 0 -2px 5px rgba(0, 0, 0, 0.1);',
            '}',
            'body.op-seasonal-snow-on.dark-mode .ribbon-tabs > .tab.file-tab.active {',
            '    color: var(--ui-text) !important;',
            '    box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.3), 0 -2px 5px rgba(0, 0, 0, 0.2);',
            '}',
            'body.op-seasonal-snow-on .ribbon-toolbar {',
            '    position: relative;',
            '    z-index: 3;',
            '}',
            '#op-tabs-snow-ledge {',
            '    position: absolute;',
            '    left: 0;',
            '    right: 0;',
            '    top: 26px;',
            '    height: 11px;',
            '    pointer-events: none !important;',
            '    user-select: none !important;',
            '    z-index: 5;',
            '    overflow: visible;',
            '    display: block;',
            '}',
            '#op-tabs-snow-ledge svg {',
            '    display: block;',
            '    width: 100%;',
            '    height: 11px;',
            '    overflow: visible;',
            '    filter: drop-shadow(0 -1px 1.8px rgba(12, 32, 52, 0.18));',
            '}',
            '#op-ribbon-snow-ledge {',
            '    position: absolute;',
            '    left: 0;',
            '    right: 0;',
            '    bottom: -14px;',
            '    height: 18px;',
            '    pointer-events: none !important;',
            '    user-select: none !important;',
            '    z-index: 60;',
            '    overflow: visible;',
            '    display: block;',
            '}',
            '#op-ribbon-snow-ledge svg {',
            '    display: block;',
            '    width: 100%;',
            '    height: 18px;',
            '    overflow: visible;',
            '    filter: drop-shadow(0 1.4px 1.1px rgba(18, 38, 60, 0.26)) drop-shadow(0 3.2px 3.6px rgba(15, 35, 58, 0.15));',
            '}',
            'body.dark-mode #op-ribbon-snow-ledge svg {',
            '    filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.52));',
            '}',
            '#op-status-snow-ledge {',
            '    position: absolute;',
            '    left: 0;',
            '    right: 0;',
            '    top: -2px;',
            '    height: 8px;',
            '    pointer-events: none !important;',
            '    user-select: none !important;',
            '    z-index: 6;',
            '    overflow: visible;',
            '    display: block;',
            '}',
            '#op-status-snow-ledge svg {',
            '    display: block;',
            '    width: 100%;',
            '    height: 8px;',
            '    overflow: visible;',
            '    filter: drop-shadow(0 1.2px 1.4px rgba(10, 26, 44, 0.28));',
            '}',
            'body.dark-mode #op-status-snow-ledge svg {',
            '    filter: drop-shadow(0 1.3px 1.8px rgba(0, 0, 0, 0.48));',
            '}',
            '#op-dashboard-snow-ledge {',
            '    position: absolute;',
            '    left: 0;',
            '    right: 0;',
            '    bottom: -12px;',
            '    height: 16px;',
            '    pointer-events: none !important;',
            '    user-select: none !important;',
            '    z-index: 5;',
            '    overflow: visible;',
            '    display: block;',
            '}',
            '#op-dashboard-snow-ledge svg {',
            '    display: block;',
            '    width: 100%;',
            '    height: 16px;',
            '    overflow: visible;',
            '    filter: drop-shadow(0 2px 3px rgba(12, 32, 54, 0.24));',
            '}',
            'body.dark-mode #op-dashboard-snow-ledge svg {',
            '    filter: drop-shadow(0 2px 3.2px rgba(0, 0, 0, 0.52));',
            '}',
            '#op-tabs-snow-ledge .op-snow-rect-dark,',
            '#op-ribbon-snow-ledge .op-snow-rect-dark,',
            '#op-status-snow-ledge .op-snow-rect-dark,',
            '#op-dashboard-snow-ledge .op-snow-rect-dark {',
            '    display: none;',
            '}',
            'body.dark-mode #op-tabs-snow-ledge .op-snow-rect-light,',
            'body.dark-mode #op-ribbon-snow-ledge .op-snow-rect-light,',
            'body.dark-mode #op-status-snow-ledge .op-snow-rect-light,',
            'body.dark-mode #op-dashboard-snow-ledge .op-snow-rect-light {',
            '    display: none;',
            '}',
            'body.dark-mode #op-tabs-snow-ledge .op-snow-rect-dark,',
            'body.dark-mode #op-ribbon-snow-ledge .op-snow-rect-dark,',
            'body.dark-mode #op-status-snow-ledge .op-snow-rect-dark,',
            'body.dark-mode #op-dashboard-snow-ledge .op-snow-rect-dark {',
            '    display: inline;',
            '}',
            '#op-header-snow-canvas {',
            '    position: fixed;',
            '    left: 0;',
            '    top: 0;',
            '    width: 100%;',
            '    pointer-events: none !important;',
            '    user-select: none !important;',
            '    z-index: 102;',
            '    display: block;',
            '}',
            '#op-seasonal-snow-canvas {',
            '    position: fixed;',
            '    left: 0;',
            '    right: 0;',
            '    width: 100%;',
            '    pointer-events: none !important;',
            '    user-select: none !important;',
            '    z-index: 99;',
            '    display: block;',
            '}',
            '#op-snow-toggle-btn {',
            '    position: relative;',
            '    background: transparent;',
            '    border: 1px solid transparent;',
            '    color: inherit;',
            '    border-radius: 3px;',
            '    width: 20px;',
            '    height: 18px;',
            '    padding: 0;',
            '    margin-inline-end: 2px;',
            '    display: inline-flex;',
            '    align-items: center;',
            '    justify-content: center;',
            '    font-size: 10.5px;',
            '    cursor: pointer;',
            '    opacity: 0.76;',
            '    flex-shrink: 0;',
            '    transition: opacity 0.16s ease, background 0.16s ease, border-color 0.16s ease;',
            '}',
            '#op-snow-toggle-btn:hover {',
            '    opacity: 1;',
            '    background: rgba(255, 255, 255, 0.18);',
            '    border-color: rgba(255, 255, 255, 0.3);',
            '}',
            'body.bright-theme:not(.dark-mode) #op-snow-toggle-btn:hover {',
            '    background: rgba(0, 0, 0, 0.1);',
            '    border-color: rgba(0, 0, 0, 0.22);',
            '}',
            '#op-snow-toggle-btn.is-muted {',
            '    opacity: 0.35;',
            '}',
            '#op-snow-toggle-btn.is-muted:hover {',
            '    opacity: 0.68;',
            '}',
            '#op-snow-toggle-btn.is-muted::after {',
            '    content: "";',
            '    position: absolute;',
            '    width: 12px;',
            '    height: 1.35px;',
            '    background: currentColor;',
            '    transform: rotate(-42deg);',
            '    border-radius: 1px;',
            '    pointer-events: none;',
            '}',
            'body.focus-mode #op-header-snow-canvas,',
            'body.focus-mode #op-seasonal-snow-canvas,',
            'body.focus-mode #op-tabs-snow-ledge,',
            'body.focus-mode #op-ribbon-snow-ledge,',
            'body.focus-mode #op-status-snow-ledge,',
            'body.focus-mode #op-dashboard-snow-ledge,',
            'body.focus-mode #op-snow-toggle-btn {',
            '    display: none !important;',
            '}',
            '@media print {',
            '    #op-header-snow-canvas,',
            '    #op-seasonal-snow-canvas,',
            '    #op-tabs-snow-ledge,',
            '    #op-ribbon-snow-ledge,',
            '    #op-status-snow-ledge,',
            '    #op-dashboard-snow-ledge,',
            '    #op-snow-toggle-btn {',
            '        display: none !important;',
            '    }',
            '}'
        ].join('\n');
        (document.head || document.documentElement).appendChild(styleEl);
    }

    /* ------------------------------------------------------------------
     * 1200px Seamless Zero-Stroke 3D Snowdrift Builders
     * Every <path> carries stroke="none" with horizontal C1 tangents at x=0 and x=1200.
     * ------------------------------------------------------------------ */

    function buildIciclesGroupMarkup(specs, bodyFillId, highlightFill) {
        let out = '';
        for (let i = 0; i < specs.length; i++) {
            const ic = specs[i];
            const hw = ic.w * 0.5;
            const y0 = ic.y0;
            const yTip = ic.yTip;
            const len = yTip - y0;
            const yMid = +(y0 + len * 0.52).toFixed(2);
            const yNear = +(yTip - 0.55).toFixed(2);
            const x = ic.x;

            const bodyD =
                'M' + (x - hw).toFixed(2) + ',' + y0.toFixed(2) +
                ' C' + (x - hw * 0.62).toFixed(2) + ',' + yMid +
                ' ' + (x - 0.42).toFixed(2) + ',' + yNear +
                ' ' + x.toFixed(2) + ',' + yTip.toFixed(2) +
                ' C' + (x + 0.42).toFixed(2) + ',' + yNear +
                ' ' + (x + hw * 0.62).toFixed(2) + ',' + yMid +
                ' ' + (x + hw).toFixed(2) + ',' + y0.toFixed(2) + ' Z';

            const hlX = x - hw * 0.16;
            const hlW = Math.max(0.45, hw * 0.28);
            const hlTip = +(y0 + len * 0.78).toFixed(2);
            const hlD =
                'M' + (hlX - hlW).toFixed(2) + ',' + (y0 + 0.4).toFixed(2) +
                ' L' + hlX.toFixed(2) + ',' + hlTip +
                ' L' + (hlX + hlW * 0.7).toFixed(2) + ',' + (y0 + 0.4).toFixed(2) + ' Z';

            out += '<path d="' + bodyD + '" fill="url(#' + bodyFillId + ')" stroke="none"/>';
            out += '<path d="' + hlD + '" fill="' + highlightFill + '" stroke="none"/>';
        }
        return out;
    }

    function buildTabsSnowSvg() {
        // 1200x11 settled snowbank along the dark-teal .ribbon-tabs horizon
        const backRidgeD =
            'M0,5.2 C82,5.2 145,2.7 232,2.7 C324,2.7 398,6.8 494,6.8 ' +
            'C585,6.8 652,3.1 744,3.1 C834,3.1 904,6.5 988,6.5 ' +
            'C1068,6.5 1126,5.2 1200,5.2 L1200,9.5 L0,9.5 Z';

        const frontBankD =
            'M0,6.1 C74,6.1 128,3.4 204,3.4 C288,3.4 362,7.6 452,7.6 ' +
            'C546,7.6 616,3.8 708,3.8 C798,3.8 876,7.8 964,7.8 ' +
            'C1048,7.8 1122,6.1 1200,6.1 L1200,10.3 L0,10.3 Z';

        return (
            '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="11" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
                '<defs>' +
                    '<linearGradient id="op-tabs-front-light" x1="0" y1="3.2" x2="0" y2="10.3" gradientUnits="userSpaceOnUse">' +
                        '<stop offset="0%" stop-color="#ffffff"/>' +
                        '<stop offset="70%" stop-color="#ffffff"/>' +
                        '<stop offset="100%" stop-color="rgba(243, 242, 241, 0)"/>' +
                    '</linearGradient>' +
                    '<linearGradient id="op-tabs-front-dark" x1="0" y1="3.2" x2="0" y2="10.3" gradientUnits="userSpaceOnUse">' +
                        '<stop offset="0%" stop-color="#ffffff"/>' +
                        '<stop offset="68%" stop-color="#dce8f5"/>' +
                        '<stop offset="100%" stop-color="rgba(220, 232, 245, 0)"/>' +
                    '</linearGradient>' +
                    '<pattern id="op-tabs-pat-light" width="1200" height="11" patternUnits="userSpaceOnUse">' +
                        '<path d="' + backRidgeD + '" fill="rgba(226, 240, 255, 0.52)" stroke="none"/>' +
                        '<path d="' + frontBankD + '" fill="url(#op-tabs-front-light)" stroke="none"/>' +
                    '</pattern>' +
                    '<pattern id="op-tabs-pat-dark" width="1200" height="11" patternUnits="userSpaceOnUse">' +
                        '<path d="' + backRidgeD + '" fill="rgba(210, 230, 250, 0.38)" stroke="none"/>' +
                        '<path d="' + frontBankD + '" fill="url(#op-tabs-front-dark)" stroke="none"/>' +
                    '</pattern>' +
                '</defs>' +
                '<rect class="op-snow-rect-light" width="100%" height="11" fill="url(#op-tabs-pat-light)"/>' +
                '<rect class="op-snow-rect-dark" width="100%" height="11" fill="url(#op-tabs-pat-dark)"/>' +
            '</svg>'
        );
    }

    function buildRibbonSnowSvg() {
        // 1200x18 overhanging 3D snow cornice (y = 4 aligns with ribbon bottom edge)
        // Underside subsurface lip overhangs calmly between y = 6.3 and y = 9.9
        const underLipD =
            'M0,2.6 L1200,2.6 L1200,7.8 ' +
            'C1136,7.8 1088,9.6 1018,9.6 C944,9.6 892,6.5 816,6.5 ' +
            'C738,6.5 686,9.9 604,9.9 C518,9.9 464,6.4 382,6.4 ' +
            'C302,6.4 246,9.5 168,9.5 C92,9.5 54,7.8 0,7.8 Z';

        // Pure-white upper snowcap sits ~1.35..1.65px above underside lip, blending seamlessly to alpha 0 at y = 0
        const snowCapD =
            'M0,0 L1200,0 L1200,6.35 ' +
            'C1136,6.35 1088,8.0 1018,8.0 C944,8.0 892,5.15 816,5.15 ' +
            'C738,5.15 686,8.25 604,8.25 C518,8.25 464,5.05 382,5.05 ' +
            'C302,5.05 246,7.95 168,7.95 C92,7.95 54,6.35 0,6.35 Z';

        const icicles = [
            { x: 94,  y0: 7.9, w: 3.6, yTip: 13.8 },
            { x: 286, y0: 7.6, w: 4.5, yTip: 16.2 },
            { x: 512, y0: 7.5, w: 3.3, yTip: 12.8 },
            { x: 748, y0: 7.4, w: 4.8, yTip: 16.6 },
            { x: 935, y0: 7.5, w: 3.5, yTip: 13.5 },
            { x: 1118, y0: 7.9, w: 4.2, yTip: 15.2 }
        ];

        const iciclesLight = buildIciclesGroupMarkup(icicles, 'op-rib-icicle-light', 'rgba(255, 255, 255, 0.9)');
        const iciclesDark = buildIciclesGroupMarkup(icicles, 'op-rib-icicle-dark', 'rgba(255, 255, 255, 0.78)');

        return (
            '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="18" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
                '<defs>' +
                    '<linearGradient id="op-rib-cap-light" x1="0" y1="0" x2="0" y2="8.5" gradientUnits="userSpaceOnUse">' +
                        '<stop offset="0%" stop-color="rgba(255, 255, 255, 0)"/>' +
                        '<stop offset="36%" stop-color="#ffffff"/>' +
                        '<stop offset="78%" stop-color="#ffffff"/>' +
                        '<stop offset="100%" stop-color="#f7fbff"/>' +
                    '</linearGradient>' +
                    '<linearGradient id="op-rib-lip-light" x1="0" y1="2.6" x2="0" y2="10.0" gradientUnits="userSpaceOnUse">' +
                        '<stop offset="0%" stop-color="rgba(221, 232, 244, 0)"/>' +
                        '<stop offset="35%" stop-color="#e3edf7"/>' +
                        '<stop offset="100%" stop-color="#d5e3f2"/>' +
                    '</linearGradient>' +
                    '<linearGradient id="op-rib-icicle-light" x1="0" y1="7.2" x2="0" y2="16.8" gradientUnits="userSpaceOnUse">' +
                        '<stop offset="0%" stop-color="rgba(246, 251, 255, 0.96)"/>' +
                        '<stop offset="55%" stop-color="rgba(222, 239, 253, 0.82)"/>' +
                        '<stop offset="100%" stop-color="rgba(198, 226, 250, 0.54)"/>' +
                    '</linearGradient>' +
                    '<linearGradient id="op-rib-cap-dark" x1="0" y1="0" x2="0" y2="8.5" gradientUnits="userSpaceOnUse">' +
                        '<stop offset="0%" stop-color="rgba(245, 250, 255, 0)"/>' +
                        '<stop offset="38%" stop-color="rgba(246, 251, 255, 0.94)"/>' +
                        '<stop offset="100%" stop-color="rgba(226, 239, 252, 0.90)"/>' +
                    '</linearGradient>' +
                    '<linearGradient id="op-rib-lip-dark" x1="0" y1="2.6" x2="0" y2="10.0" gradientUnits="userSpaceOnUse">' +
                        '<stop offset="0%" stop-color="rgba(185, 210, 235, 0)"/>' +
                        '<stop offset="38%" stop-color="rgba(185, 210, 235, 0.72)"/>' +
                        '<stop offset="100%" stop-color="rgba(162, 194, 226, 0.74)"/>' +
                    '</linearGradient>' +
                    '<linearGradient id="op-rib-icicle-dark" x1="0" y1="7.2" x2="0" y2="16.8" gradientUnits="userSpaceOnUse">' +
                        '<stop offset="0%" stop-color="rgba(240, 248, 255, 0.92)"/>' +
                        '<stop offset="100%" stop-color="rgba(186, 218, 246, 0.48)"/>' +
                    '</linearGradient>' +
                    '<pattern id="op-rib-pat-light" width="1200" height="18" patternUnits="userSpaceOnUse">' +
                        iciclesLight +
                        '<path d="' + underLipD + '" fill="url(#op-rib-lip-light)" stroke="none"/>' +
                        '<path d="' + snowCapD + '" fill="url(#op-rib-cap-light)" stroke="none"/>' +
                    '</pattern>' +
                    '<pattern id="op-rib-pat-dark" width="1200" height="18" patternUnits="userSpaceOnUse">' +
                        iciclesDark +
                        '<path d="' + underLipD + '" fill="url(#op-rib-lip-dark)" stroke="none"/>' +
                        '<path d="' + snowCapD + '" fill="url(#op-rib-cap-dark)" stroke="none"/>' +
                    '</pattern>' +
                '</defs>' +
                '<rect class="op-snow-rect-light" width="100%" height="18" fill="url(#op-rib-pat-light)"/>' +
                '<rect class="op-snow-rect-dark" width="100%" height="18" fill="url(#op-rib-pat-dark)"/>' +
            '</svg>'
        );
    }

    function buildStatusSnowSvg() {
        // 1200x8 settled snow rim draping gently onto the top edge of .status-bar (top: -2px)
        const rearRidgeD =
            'M0,1.4 C86,1.4 152,0.5 244,0.5 C338,0.5 414,2.0 512,2.0 ' +
            'C608,2.0 684,0.7 780,0.7 C876,0.7 952,2.1 1044,2.1 ' +
            'C1116,2.1 1156,1.4 1200,1.4 L1200,3.6 L0,3.6 Z';

        const topCrest =
            'M0,1.7 C78,1.7 142,0.75 228,0.75 C322,0.75 396,2.15 492,2.15 ' +
            'C590,2.15 668,0.85 764,0.85 C860,0.85 938,2.2 1030,2.2 ' +
            'C1108,2.2 1152,1.7 1200,1.7';

        const underRimRev =
            ' L1200,4.6 C1140,4.6 1086,5.7 1008,5.7 C926,5.7 858,3.75 772,3.75 ' +
            'C684,3.75 612,5.8 522,5.8 C432,5.8 362,3.7 274,3.7 ' +
            'C188,3.7 118,5.55 46,5.55 C20,5.55 10,4.6 0,4.6 Z';

        const capRimRev =
            ' L1200,3.65 C1140,3.65 1086,4.7 1008,4.7 C926,4.7 858,2.9 772,2.9 ' +
            'C684,2.9 612,4.8 522,4.8 C432,4.8 362,2.85 274,2.85 ' +
            'C188,2.85 118,4.55 46,4.55 C20,4.55 10,3.65 0,3.65 Z';

        return (
            '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="8" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
                '<defs>' +
                    '<linearGradient id="op-stat-cap-light" x1="0" y1="0.7" x2="0" y2="5.0" gradientUnits="userSpaceOnUse">' +
                        '<stop offset="0%" stop-color="#ffffff"/>' +
                        '<stop offset="72%" stop-color="#f7fbff"/>' +
                        '<stop offset="100%" stop-color="#eaf3fc"/>' +
                    '</linearGradient>' +
                    '<linearGradient id="op-stat-cap-dark" x1="0" y1="0.7" x2="0" y2="5.0" gradientUnits="userSpaceOnUse">' +
                        '<stop offset="0%" stop-color="rgba(248, 252, 255, 0.96)"/>' +
                        '<stop offset="100%" stop-color="rgba(222, 237, 252, 0.90)"/>' +
                    '</linearGradient>' +
                    '<pattern id="op-stat-pat-light" width="1200" height="8" patternUnits="userSpaceOnUse">' +
                        '<path d="' + rearRidgeD + '" fill="rgba(228, 241, 255, 0.56)" stroke="none"/>' +
                        '<path d="' + topCrest + underRimRev + '" fill="#d6e5f4" stroke="none"/>' +
                        '<path d="' + topCrest + capRimRev + '" fill="url(#op-stat-cap-light)" stroke="none"/>' +
                    '</pattern>' +
                    '<pattern id="op-stat-pat-dark" width="1200" height="8" patternUnits="userSpaceOnUse">' +
                        '<path d="' + rearRidgeD + '" fill="rgba(208, 228, 248, 0.42)" stroke="none"/>' +
                        '<path d="' + topCrest + underRimRev + '" fill="rgba(176, 204, 232, 0.75)" stroke="none"/>' +
                        '<path d="' + topCrest + capRimRev + '" fill="url(#op-stat-cap-dark)" stroke="none"/>' +
                    '</pattern>' +
                '</defs>' +
                '<rect class="op-snow-rect-light" width="100%" height="8" fill="url(#op-stat-pat-light)"/>' +
                '<rect class="op-snow-rect-dark" width="100%" height="8" fill="url(#op-stat-pat-dark)"/>' +
            '</svg>'
        );
    }

    function buildDashboardSnowSvg() {
        // 1200x16 overhanging 3D snow cornice on .dashboard-header (bottom: -12px, header bottom at y = 4)
        const underLipD =
            'M0,2.2 L1200,2.2 L1200,7.2 ' +
            'C1136,7.2 1088,8.9 1018,8.9 C944,8.9 892,6.0 816,6.0 ' +
            'C738,6.0 686,9.1 604,9.1 C518,9.1 464,5.9 382,5.9 ' +
            'C302,5.9 246,8.8 168,8.8 C92,8.8 54,7.2 0,7.2 Z';

        const snowCapD =
            'M0,0 L1200,0 L1200,5.85 ' +
            'C1136,5.85 1088,7.45 1018,7.45 C944,7.45 892,4.7 816,4.7 ' +
            'C738,4.7 686,7.65 604,7.65 C518,7.65 464,4.6 382,4.6 ' +
            'C302,4.6 246,7.35 168,7.35 C92,7.35 54,5.85 0,5.85 Z';

        const icicles = [
            { x: 112, y0: 7.2, w: 3.4, yTip: 12.6 },
            { x: 310, y0: 7.0, w: 4.3, yTip: 14.8 },
            { x: 540, y0: 7.1, w: 3.2, yTip: 11.9 },
            { x: 762, y0: 6.9, w: 4.5, yTip: 15.1 },
            { x: 960, y0: 7.0, w: 3.4, yTip: 12.4 },
            { x: 1132, y0: 7.2, w: 4.0, yTip: 14.0 }
        ];

        const iciclesLight = buildIciclesGroupMarkup(icicles, 'op-dash-icicle-light', 'rgba(255, 255, 255, 0.9)');
        const iciclesDark = buildIciclesGroupMarkup(icicles, 'op-dash-icicle-dark', 'rgba(255, 255, 255, 0.78)');

        return (
            '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="16" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
                '<defs>' +
                    '<linearGradient id="op-dash-cap-light" x1="0" y1="0" x2="0" y2="7.8" gradientUnits="userSpaceOnUse">' +
                        '<stop offset="0%" stop-color="rgba(255, 255, 255, 0)"/>' +
                        '<stop offset="38%" stop-color="#ffffff"/>' +
                        '<stop offset="100%" stop-color="#f6fbff"/>' +
                    '</linearGradient>' +
                    '<linearGradient id="op-dash-lip-light" x1="0" y1="2.2" x2="0" y2="9.2" gradientUnits="userSpaceOnUse">' +
                        '<stop offset="0%" stop-color="rgba(214, 229, 244, 0)"/>' +
                        '<stop offset="38%" stop-color="#e1ecf7"/>' +
                        '<stop offset="100%" stop-color="#d2e2f2"/>' +
                    '</linearGradient>' +
                    '<linearGradient id="op-dash-icicle-light" x1="0" y1="6.8" x2="0" y2="15.3" gradientUnits="userSpaceOnUse">' +
                        '<stop offset="0%" stop-color="rgba(246, 251, 255, 0.96)"/>' +
                        '<stop offset="100%" stop-color="rgba(198, 226, 250, 0.54)"/>' +
                    '</linearGradient>' +
                    '<linearGradient id="op-dash-cap-dark" x1="0" y1="0" x2="0" y2="7.8" gradientUnits="userSpaceOnUse">' +
                        '<stop offset="0%" stop-color="rgba(245, 250, 255, 0)"/>' +
                        '<stop offset="38%" stop-color="rgba(246, 251, 255, 0.95)"/>' +
                        '<stop offset="100%" stop-color="rgba(224, 238, 252, 0.90)"/>' +
                    '</linearGradient>' +
                    '<linearGradient id="op-dash-lip-dark" x1="0" y1="2.2" x2="0" y2="9.2" gradientUnits="userSpaceOnUse">' +
                        '<stop offset="0%" stop-color="rgba(182, 208, 234, 0)"/>' +
                        '<stop offset="38%" stop-color="rgba(182, 208, 234, 0.72)"/>' +
                        '<stop offset="100%" stop-color="rgba(160, 192, 224, 0.74)"/>' +
                    '</linearGradient>' +
                    '<linearGradient id="op-dash-icicle-dark" x1="0" y1="6.8" x2="0" y2="15.3" gradientUnits="userSpaceOnUse">' +
                        '<stop offset="0%" stop-color="rgba(240, 248, 255, 0.92)"/>' +
                        '<stop offset="100%" stop-color="rgba(186, 218, 246, 0.48)"/>' +
                    '</linearGradient>' +
                    '<pattern id="op-dash-pat-light" width="1200" height="16" patternUnits="userSpaceOnUse">' +
                        iciclesLight +
                        '<path d="' + underLipD + '" fill="url(#op-dash-lip-light)" stroke="none"/>' +
                        '<path d="' + snowCapD + '" fill="url(#op-dash-cap-light)" stroke="none"/>' +
                    '</pattern>' +
                    '<pattern id="op-dash-pat-dark" width="1200" height="16" patternUnits="userSpaceOnUse">' +
                        iciclesDark +
                        '<path d="' + underLipD + '" fill="url(#op-dash-lip-dark)" stroke="none"/>' +
                        '<path d="' + snowCapD + '" fill="url(#op-dash-cap-dark)" stroke="none"/>' +
                    '</pattern>' +
                '</defs>' +
                '<rect class="op-snow-rect-light" width="100%" height="16" fill="url(#op-dash-pat-light)"/>' +
                '<rect class="op-snow-rect-dark" width="100%" height="16" fill="url(#op-dash-pat-dark)"/>' +
            '</svg>'
        );
    }

    function createLedgeNode(tagName, id, svgMarkup) {
        const el = document.createElement(tagName);
        el.id = id;
        el.setAttribute('data-html2canvas-ignore', 'true');
        el.setAttribute('data-no-i18n', 'true');
        el.setAttribute('aria-hidden', 'true');
        el.innerHTML = svgMarkup;
        return el;
    }

    function syncTabsLedgePosition() {
        const tabsLedge = document.getElementById(TABS_LEDGE_ID);
        if (!tabsLedge) return;
        const ribbon = document.querySelector('.ribbon-container');
        const ribbonTabs = document.querySelector('.ribbon-container .ribbon-tabs') || document.querySelector('.ribbon-tabs');
        if (!ribbonTabs) return;
        let tabsBottom = 0;
        if (ribbon && typeof ribbon.getBoundingClientRect === 'function' && typeof ribbonTabs.getBoundingClientRect === 'function') {
            const ribbonRect = ribbon.getBoundingClientRect();
            const tabsRect = ribbonTabs.getBoundingClientRect();
            if (ribbonRect && tabsRect && ribbonRect.height > 0 && tabsRect.height > 0) {
                let effectiveBottom = tabsRect.bottom;
                const activeTab = ribbonTabs.querySelector('.tab.active');
                if (activeTab && typeof activeTab.getBoundingClientRect === 'function') {
                    const activeTabRect = activeTab.getBoundingClientRect();
                    if (activeTabRect && activeTabRect.height > 0 && activeTabRect.bottom > effectiveBottom) {
                        effectiveBottom = activeTabRect.bottom;
                    }
                }
                tabsBottom = effectiveBottom - ribbonRect.top;
            }
        }
        if (!(tabsBottom > 0)) {
            const offTop = Number(ribbonTabs.offsetTop) || 0;
            const offH = Number(ribbonTabs.offsetHeight) || 35;
            tabsBottom = offTop + offH;
        }
        tabsLedge.style.top = Math.max(0, Math.round(tabsBottom - 8)) + 'px';
    }

    function mountSnowLedges() {
        const ribbon = document.querySelector('.ribbon-container');
        if (ribbon) {
            if (!document.getElementById(TABS_LEDGE_ID)) {
                ribbon.appendChild(createLedgeNode('div', TABS_LEDGE_ID, buildTabsSnowSvg()));
            }
            if (!document.getElementById(RIBBON_LEDGE_ID)) {
                ribbon.appendChild(createLedgeNode('div', RIBBON_LEDGE_ID, buildRibbonSnowSvg()));
            }
            syncTabsLedgePosition();

            if (!ribbonResizeObserver && typeof ResizeObserver === 'function') {
                try {
                    ribbonResizeObserver = new ResizeObserver(function () {
                        syncTabsLedgePosition();
                        syncFrostTextures(false);
                        scheduleBoundsSync();
                    });
                    ribbonResizeObserver.observe(ribbon);
                    const ribbonTabs = document.querySelector('.ribbon-container .ribbon-tabs') || document.querySelector('.ribbon-tabs');
                    if (ribbonTabs) ribbonResizeObserver.observe(ribbonTabs);
                    const titleBar = document.querySelector('.title-bar');
                    if (titleBar) ribbonResizeObserver.observe(titleBar);
                } catch (_) {
                    ribbonResizeObserver = null;
                }
            }
        }

        const statusBar = document.querySelector('.status-bar');
        if (statusBar && !document.getElementById(STATUS_LEDGE_ID)) {
            statusBar.appendChild(createLedgeNode('span', STATUS_LEDGE_ID, buildStatusSnowSvg()));
        }

        const dashHeader = document.querySelector('#dashboard-overlay .dashboard-header') || document.querySelector('.dashboard-header');
        if (dashHeader && !document.getElementById(DASHBOARD_LEDGE_ID)) {
            dashHeader.appendChild(createLedgeNode('span', DASHBOARD_LEDGE_ID, buildDashboardSnowSvg()));
        }
    }

    function unmountSnowLedges() {
        if (ribbonResizeObserver) {
            try { ribbonResizeObserver.disconnect(); } catch (_) {}
            ribbonResizeObserver = null;
        }
        const ids = [TABS_LEDGE_ID, RIBBON_LEDGE_ID, STATUS_LEDGE_ID, DASHBOARD_LEDGE_ID];
        for (let i = 0; i < ids.length; i++) {
            const node = document.getElementById(ids[i]);
            if (node && node.parentNode) {
                node.parentNode.removeChild(node);
            }
        }
    }

    /* ------------------------------------------------------------------
     * Pre-Rendered 64x64 Offscreen Snowflake Sprite Atlas (5 Sprites)
     * Bakes soft Gaussian elevation shadow directly into cached sprites (zero rings).
     * ------------------------------------------------------------------ */

    function createOffscreenCanvas(size) {
        const c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        return c;
    }

    function applySpriteShadow(sCtx, subtleScale) {
        const mult = subtleScale === undefined ? 1 : subtleScale;
        if (isDarkMode) {
            sCtx.shadowColor = 'rgba(175, 220, 255, ' + (0.42 * mult).toFixed(3) + ')';
            sCtx.shadowBlur = 5;
            sCtx.shadowOffsetX = 0;
            sCtx.shadowOffsetY = 0;
        } else {
            sCtx.shadowColor = 'rgba(18, 40, 64, ' + (0.38 * mult).toFixed(3) + ')';
            sCtx.shadowBlur = 6;
            sCtx.shadowOffsetX = 0;
            sCtx.shadowOffsetY = 1.4;
        }
    }

    function stampScratchWithShadow(scratch, subtleScale) {
        const out = createOffscreenCanvas(SPRITE_SIZE);
        const oCtx = out.getContext('2d');
        if (!oCtx || typeof oCtx.drawImage !== 'function') return out;
        applySpriteShadow(oCtx, subtleScale);
        oCtx.drawImage(scratch, 0, 0);
        return out;
    }

    function drawRadialPuff(gCtx, cx, cy, radius, stops) {
        if (typeof gCtx.createRadialGradient !== 'function') return;
        const grad = gCtx.createRadialGradient(cx, cy, 0, cx, cy, radius);
        for (let i = 0; i < stops.length; i++) {
            grad.addColorStop(stops[i][0], stops[i][1]);
        }
        gCtx.fillStyle = grad;
        gCtx.beginPath();
        gCtx.arc(cx, cy, radius, 0, Math.PI * 2);
        gCtx.fill();
    }

    function buildSprite0MistPowder() {
        const scratch = createOffscreenCanvas(SPRITE_SIZE);
        const g = scratch.getContext('2d');
        if (g) {
            drawRadialPuff(g, SPRITE_HALF, SPRITE_HALF, 18.5, [
                [0.0, 'rgba(255, 255, 255, 1)'],
                [0.26, 'rgba(255, 255, 255, 0.86)'],
                [0.60, 'rgba(248, 252, 255, 0.34)'],
                [1.0, 'rgba(255, 255, 255, 0)']
            ]);
        }
        return stampScratchWithShadow(scratch, 1);
    }

    function buildSprite1FluffyTuft() {
        const scratch = createOffscreenCanvas(SPRITE_SIZE);
        const g = scratch.getContext('2d');
        if (g) {
            const puffs = [
                [-3.9, -2.2, 13.8, 0.90],
                [4.1, -1.3, 13.0, 0.88],
                [0.1, 3.7, 13.4, 0.90],
                [-0.4, 0.2, 12.2, 1.0]
            ];
            for (let i = 0; i < puffs.length; i++) {
                const pf = puffs[i];
                const peak = pf[3];
                drawRadialPuff(g, SPRITE_HALF + pf[0], SPRITE_HALF + pf[1], pf[2], [
                    [0.0, 'rgba(255, 255, 255, ' + peak + ')'],
                    [0.34, 'rgba(255, 255, 255, ' + (peak * 0.78).toFixed(3) + ')'],
                    [0.68, 'rgba(248, 252, 255, ' + (peak * 0.28).toFixed(3) + ')'],
                    [1.0, 'rgba(255, 255, 255, 0)']
                ]);
            }
        }
        return stampScratchWithShadow(scratch, 1);
    }

    function buildSprite2FernDendrite() {
        const scratch = createOffscreenCanvas(SPRITE_SIZE);
        const g = scratch.getContext('2d');
        if (g && typeof g.moveTo === 'function') {
            drawRadialPuff(g, SPRITE_HALF, SPRITE_HALF, 7.2, [
                [0.0, 'rgba(255, 255, 255, 0.95)'],
                [0.5, 'rgba(255, 255, 255, 0.42)'],
                [1.0, 'rgba(255, 255, 255, 0)']
            ]);

            g.strokeStyle = '#ffffff';
            g.lineCap = 'round';
            g.lineJoin = 'round';

            const armR = 21.0;
            const branchSpecs = [
                { frac: 0.45, len: 7.0, lw: 1.85 },
                { frac: 0.72, len: 4.9, lw: 1.55 }
            ];

            for (let k = 0; k < 6; k++) {
                const ang = (k * Math.PI) / 3;
                const ca = Math.cos(ang);
                const sa = Math.sin(ang);

                g.lineWidth = 2.35;
                g.beginPath();
                g.moveTo(SPRITE_HALF, SPRITE_HALF);
                g.lineTo(SPRITE_HALF + ca * armR, SPRITE_HALF + sa * armR);
                g.stroke();

                for (let b = 0; b < branchSpecs.length; b++) {
                    const bs = branchSpecs[b];
                    const bx = SPRITE_HALF + ca * (armR * bs.frac);
                    const by = SPRITE_HALF + sa * (armR * bs.frac);
                    g.lineWidth = bs.lw;

                    const a1 = ang + Math.PI / 3;
                    const a2 = ang - Math.PI / 3;
                    g.beginPath();
                    g.moveTo(bx + Math.cos(a1) * bs.len, by + Math.sin(a1) * bs.len);
                    g.lineTo(bx, by);
                    g.lineTo(bx + Math.cos(a2) * bs.len, by + Math.sin(a2) * bs.len);
                    g.stroke();
                }
            }
        }
        return stampScratchWithShadow(scratch, 1.05);
    }

    function buildSprite3StellarPlate() {
        const scratch = createOffscreenCanvas(SPRITE_SIZE);
        const g = scratch.getContext('2d');
        if (g && typeof g.moveTo === 'function') {
            g.strokeStyle = '#ffffff';
            g.fillStyle = 'rgba(255, 255, 255, 0.42)';
            g.lineCap = 'round';
            g.lineJoin = 'round';

            // Inner hexagonal crystal plate
            const plateR = 8.0;
            g.lineWidth = 1.65;
            g.beginPath();
            for (let k = 0; k < 6; k++) {
                const ang = (k * Math.PI) / 3;
                const px = SPRITE_HALF + Math.cos(ang) * plateR;
                const py = SPRITE_HALF + Math.sin(ang) * plateR;
                if (k === 0) g.moveTo(px, py);
                else g.lineTo(px, py);
            }
            g.closePath();
            g.fill();
            g.stroke();

            // 6 fine crystal rays + tip V-facets
            const rayR = 20.5;
            for (let k = 0; k < 6; k++) {
                const ang = (k * Math.PI) / 3;
                const ca = Math.cos(ang);
                const sa = Math.sin(ang);

                g.lineWidth = 2.0;
                g.beginPath();
                g.moveTo(SPRITE_HALF + ca * 2.2, SPRITE_HALF + sa * 2.2);
                g.lineTo(SPRITE_HALF + ca * rayR, SPRITE_HALF + sa * rayR);
                g.stroke();

                const vx = SPRITE_HALF + ca * (rayR * 0.77);
                const vy = SPRITE_HALF + sa * (rayR * 0.77);
                const vLen = 3.9;
                const va1 = ang + 0.96;
                const va2 = ang - 0.96;
                g.lineWidth = 1.5;
                g.beginPath();
                g.moveTo(vx + Math.cos(va1) * vLen, vy + Math.sin(va1) * vLen);
                g.lineTo(vx, vy);
                g.lineTo(vx + Math.cos(va2) * vLen, vy + Math.sin(va2) * vLen);
                g.stroke();
            }

            // Bright crystal center
            g.fillStyle = '#ffffff';
            g.beginPath();
            g.arc(SPRITE_HALF, SPRITE_HALF, 2.6, 0, Math.PI * 2);
            g.fill();
        }
        return stampScratchWithShadow(scratch, 1.05);
    }

    function buildSprite4SoftBokeh() {
        const scratch = createOffscreenCanvas(SPRITE_SIZE);
        const g = scratch.getContext('2d');
        if (g) {
            drawRadialPuff(g, SPRITE_HALF, SPRITE_HALF, 25.5, [
                [0.0, 'rgba(255, 255, 255, 0.45)'],
                [0.28, 'rgba(255, 255, 255, 0.36)'],
                [0.58, 'rgba(248, 252, 255, 0.16)'],
                [0.82, 'rgba(248, 252, 255, 0.04)'],
                [1.0, 'rgba(255, 255, 255, 0)']
            ]);
        }
        return stampScratchWithShadow(scratch, 0.42);
    }

    function syncThemeFlagsAndSprites() {
        isDarkMode = !!(document.body && document.body.classList && document.body.classList.contains('dark-mode'));
        isBrightTheme = !!(document.body && document.body.classList && document.body.classList.contains('bright-theme'));
        const nextKey = (isDarkMode ? 'dark' : 'light') + ':' + (isBrightTheme ? 'bright' : 'std');
        const themeChanged = (spriteThemeKey !== nextKey);
        if (!spriteAtlas || themeChanged) {
            spriteThemeKey = nextKey;
            spriteAtlas = [
                buildSprite0MistPowder(),
                buildSprite1FluffyTuft(),
                buildSprite2FernDendrite(),
                buildSprite3StellarPlate(),
                buildSprite4SoftBokeh()
            ];
        }
        if (active && themeChanged) {
            syncFrostTextures(true);
        }
    }

    /* ------------------------------------------------------------------
     * Procedural HiDPI Windowpane Rime & Ice-Crystal Texture Generator
     * Deterministic seeded mulberry32 PRNG; cached as CSS custom properties.
     * ------------------------------------------------------------------ */

    function mulberry32(seed) {
        let a = seed >>> 0;
        return function () {
            a |= 0;
            a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function createFrostHiDpiCanvas(cssW, cssH) {
        const w = Math.max(16, Math.round(cssW));
        const h = Math.max(12, Math.round(cssH));
        const rawDpr = Math.min(window.devicePixelRatio || 1, 2);
        const effDpr = Math.min(rawDpr, FROST_MAX_PX / w, FROST_MAX_PX / h);
        const pxW = Math.max(1, Math.min(FROST_MAX_PX, Math.round(w * effDpr)));
        const pxH = Math.max(1, Math.min(FROST_MAX_PX, Math.round(h * effDpr)));
        const c = document.createElement('canvas');
        c.width = pxW;
        c.height = pxH;
        const g = c.getContext ? c.getContext('2d') : null;
        if (g && typeof g.setTransform === 'function') {
            g.setTransform(pxW / w, 0, 0, pxH / h, 0, 0);
        }
        return { canvas: c, ctx: g, w: w, h: h };
    }

    function drawEllipticalFrostBloom(g, cx, cy, rx, ry, peakAlpha, midAlpha, isSlate) {
        if (!g || typeof g.createRadialGradient !== 'function' || rx <= 0 || ry <= 0) return;
        g.save();
        g.translate(cx, cy);
        g.scale(rx, ry);
        const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
        if (isSlate) {
            grad.addColorStop(0.0, 'rgba(38, 74, 110, ' + (peakAlpha * 0.34).toFixed(3) + ')');
            grad.addColorStop(0.46, 'rgba(38, 74, 110, ' + (midAlpha * 0.30).toFixed(3) + ')');
            grad.addColorStop(1.0, 'rgba(38, 74, 110, 0)');
        } else {
            grad.addColorStop(0.0, 'rgba(236, 248, 255, ' + peakAlpha.toFixed(3) + ')');
            grad.addColorStop(0.44, 'rgba(225, 242, 255, ' + midAlpha.toFixed(3) + ')');
            grad.addColorStop(1.0, 'rgba(225, 242, 255, 0)');
        }
        g.fillStyle = grad;
        g.beginPath();
        g.arc(0, 0, 1, 0, Math.PI * 2);
        g.fill();
        g.restore();
    }

    function drawHorizontalEdgeSheen(g, w, y0, y1, startAlpha, isSlate) {
        if (!g || typeof g.createLinearGradient !== 'function') return;
        const grad = g.createLinearGradient(0, y0, 0, y1);
        if (isSlate) {
            grad.addColorStop(0.0, 'rgba(38, 74, 110, ' + (startAlpha * 0.30).toFixed(3) + ')');
            grad.addColorStop(1.0, 'rgba(38, 74, 110, 0)');
        } else {
            grad.addColorStop(0.0, 'rgba(240, 250, 255, ' + startAlpha.toFixed(3) + ')');
            grad.addColorStop(1.0, 'rgba(240, 250, 255, 0)');
        }
        g.fillStyle = grad;
        const top = Math.min(y0, y1);
        const height = Math.abs(y1 - y0);
        if (typeof g.fillRect === 'function') {
            g.fillRect(0, top, w, height);
        } else {
            g.beginPath();
            g.rect(0, top, w, height);
            g.fill();
        }
    }

    function strokeTaperedFrostFilament(g, x0, y0, x1, y1, lineW, rootAlpha, isSlate) {
        if (typeof g.createLinearGradient === 'function') {
            const grad = g.createLinearGradient(x0, y0, x1, y1);
            if (isSlate) {
                const sa = rootAlpha * 0.36;
                grad.addColorStop(0.0, 'rgba(38, 74, 110, ' + sa.toFixed(3) + ')');
                grad.addColorStop(0.5, 'rgba(38, 74, 110, ' + (sa * 0.44).toFixed(3) + ')');
                grad.addColorStop(1.0, 'rgba(38, 74, 110, 0)');
            } else {
                grad.addColorStop(0.0, 'rgba(248, 253, 255, ' + rootAlpha.toFixed(3) + ')');
                grad.addColorStop(0.5, 'rgba(236, 248, 255, ' + (rootAlpha * 0.44).toFixed(3) + ')');
                grad.addColorStop(1.0, 'rgba(236, 248, 255, 0)');
            }
            g.strokeStyle = grad;
        } else {
            g.strokeStyle = isSlate
                ? ('rgba(38, 74, 110, ' + (rootAlpha * 0.24).toFixed(3) + ')')
                : ('rgba(244, 251, 255, ' + (rootAlpha * 0.6).toFixed(3) + ')');
        }
        g.lineWidth = lineW;
        g.beginPath();
        g.moveTo(x0, y0);
        g.lineTo(x1, y1);
        g.stroke();
    }

    function drawAcicularFrostNeedle(g, x0, y0, angle, len, width, rootAlpha, bCount, allowTertiary, rng, useSlate) {
        if (!g || typeof g.moveTo !== 'function' || len < 3) return;
        const ca = Math.cos(angle);
        const sa = Math.sin(angle);
        const x1 = x0 + ca * len;
        const y1 = y0 + sa * len;

        // Collect deterministic branch geometry so optional slate pass + white pass align identically
        const branches = [];
        for (let i = 0; i < bCount; i++) {
            const frac = 0.16 + ((i + 0.35 + rng() * 0.55) / Math.max(1, bCount)) * 0.68;
            if (frac >= 0.92) continue;
            const bx = x0 + ca * (len * frac);
            const by = y0 + sa * (len * frac);
            const bLen = Math.max(3.6, Math.min(16.0, len * (0.16 + rng() * 0.18) * (1.06 - frac * 0.58)));
            const bW = Math.max(0.28, Math.min(0.55, width * (0.54 + rng() * 0.18)));
            const bAlpha = rootAlpha * (0.76 - frac * 0.34);
            const bothSides = rng() < 0.72;
            const firstSign = rng() < 0.5 ? 1 : -1;
            const signs = bothSides ? [1, -1] : [firstSign];

            for (let s = 0; s < signs.length; s++) {
                const bAng = angle + signs[s] * (Math.PI / 3 + (rng() - 0.5) * 0.08);
                const bc = Math.cos(bAng);
                const bs = Math.sin(bAng);
                const bx1 = bx + bc * bLen;
                const by1 = by + bs * bLen;
                const twigs = [];
                if (allowTertiary && bLen >= 7.2 && rng() < 0.42) {
                    const tFrac = 0.42 + rng() * 0.26;
                    const tx0 = bx + bc * (bLen * tFrac);
                    const ty0 = by + bs * (bLen * tFrac);
                    const tLen = Math.max(2.2, bLen * (0.34 + rng() * 0.16));
                    const tAng = bAng + (rng() < 0.5 ? 1 : -1) * (Math.PI / 3);
                    twigs.push({
                        x0: tx0,
                        y0: ty0,
                        x1: tx0 + Math.cos(tAng) * tLen,
                        y1: ty0 + Math.sin(tAng) * tLen,
                        w: Math.max(0.24, bW * 0.68),
                        a: bAlpha * 0.72
                    });
                }
                branches.push({ x0: bx, y0: by, x1: bx1, y1: by1, w: bW, a: bAlpha, twigs: twigs });
            }
        }

        g.lineCap = 'round';
        const passes = useSlate ? [true, false] : [false];
        for (let p = 0; p < passes.length; p++) {
            const slate = passes[p];
            const ox = slate ? 0.55 : 0;
            const oy = slate ? 0.75 : 0;
            strokeTaperedFrostFilament(g, x0 + ox, y0 + oy, x1 + ox, y1 + oy, width, rootAlpha, slate);
            for (let b = 0; b < branches.length; b++) {
                const br = branches[b];
                strokeTaperedFrostFilament(g, br.x0 + ox, br.y0 + oy, br.x1 + ox, br.y1 + oy, br.w, br.a, slate);
                for (let t = 0; t < br.twigs.length; t++) {
                    const tw = br.twigs[t];
                    strokeTaperedFrostFilament(g, tw.x0 + ox, tw.y0 + oy, tw.x1 + ox, tw.y1 + oy, tw.w, tw.a, slate);
                }
            }
        }
    }

    function computeFrostSpatialDensity(x, y, w, h, mode) {
        const nx = x / Math.max(1, w);
        const ny = y / Math.max(1, h);

        let cornerScore = 0;
        if (mode === 'sidebar') {
            const dTL = Math.hypot(x / 135, y / 165);
            const dBL = Math.hypot(x / 155, (h - y) / 210);
            const dTR = Math.hypot((w - x) / 95, y / 110) * 1.15;
            cornerScore = Math.max(
                Math.max(0, 1 - dTL),
                Math.max(0, 1 - dBL),
                Math.max(0, (1 - dTR) * 0.65)
            );
            const leftRim = Math.max(0, 1 - x / 22) * 0.78;
            const botRim = Math.max(0, 1 - (h - y) / 24) * 0.75;
            const topRim = Math.max(0, 1 - y / 18) * 0.65;
            const clump = 0.68 + 0.32 * Math.sin(x * 0.052 + y * 0.037) * Math.cos(x * 0.031 - y * 0.044);
            return Math.min(1, (0.06 + Math.max(cornerScore * 0.96, leftRim, botRim, topRim)) * clump);
        }

        const rxCorner = Math.min(240, Math.max(105, w * 0.17));
        const ryTop = Math.max(20, h * 0.82);
        const ryBot = Math.max(18, h * 0.66);

        const cTL = Math.max(0, 1 - Math.hypot(x / rxCorner, y / ryTop));
        const cTR = Math.max(0, 1 - Math.hypot((w - x) / (rxCorner * 1.12), y / (ryTop * 1.05)));
        const cBL = Math.max(0, 1 - Math.hypot(x / (rxCorner * 0.84), (h - y) / ryBot));
        const cBR = Math.max(0, 1 - Math.hypot((w - x) / (rxCorner * 0.96), (h - y) / (ryBot * 1.04)));
        cornerScore = Math.max(cTL, cTR * 1.04, cBL * 0.9, cBR * 0.95);

        const rimSpan = Math.min(16, h * 0.34);
        const topRim = Math.max(0, 1 - y / rimSpan) * 0.76;
        const botRim = Math.max(0, 1 - (h - y) / rimSpan) * 0.72;

        // Smooth 2D multi-sine powdery patch clumping
        const clump = 0.66 + 0.34 * (
            0.6 * Math.sin(x * 0.041 + y * 0.083 + 0.7) * Math.cos(x * 0.024 - y * 0.061) +
            0.4 * Math.sin(x * 0.089 - y * 0.11 + 1.9)
        );

        let base = Math.max(cornerScore, topRim, botRim);
        // Keep central title/label zone sheer and sparse
        const centerDist = Math.abs(nx - 0.5) * 2; // 0 at center, 1 at outer edges
        const centerQuiet = (mode === 'header' && ny < 0.56 && centerDist < 0.34) ? 0.48 : 1.0;

        const env = (0.10 + 0.90 * Math.pow(base, 0.88)) * Math.max(0.42, clump) * centerQuiet;
        return Math.max(0.05, Math.min(1, env));
    }

    function scatterPowderyFrostGrains(g, w, h, targetGrains, mode, rng, useSlate) {
        if (!g || typeof g.arc !== 'function') return;

        // 5 frost-dust alpha buckets (0.07..0.37) + 1 bright specular glint bucket (0.56)
        const bucketAlphas = [0.07, 0.13, 0.20, 0.28, 0.36, 0.56];
        const buckets = [[], [], [], [], [], []];

        let accepted = 0;
        const maxAttempts = targetGrains * 3;
        for (let att = 0; att < maxAttempts && accepted < targetGrains; att++) {
            let x;
            let y;
            const bias = rng();
            if (mode === 'sidebar') {
                if (bias < 0.52) {
                    // Corner-biased sample (top-left or bottom-left)
                    x = Math.pow(rng(), 1.75) * w * 0.85;
                    y = (rng() < 0.56) ? (h - Math.pow(rng(), 1.65) * Math.min(240, h * 0.45)) : (Math.pow(rng(), 1.65) * Math.min(190, h * 0.35));
                } else if (bias < 0.82) {
                    // Left or bottom perimeter sample
                    if (rng() < 0.6) {
                        x = Math.pow(rng(), 2.1) * 34;
                        y = rng() * h;
                    } else {
                        x = rng() * w;
                        y = h - Math.pow(rng(), 2.0) * 30;
                    }
                } else {
                    x = rng() * w;
                    y = rng() * h;
                }
            } else if (bias < 0.46) {
                // Outer-corner biased sample
                const fromRight = rng() < 0.54;
                const fromBottom = rng() < 0.44;
                const spreadX = Math.min(260, w * 0.24);
                const dx = Math.pow(rng(), 1.6) * spreadX;
                const dy = Math.pow(rng(), 1.5) * h * 0.88;
                x = fromRight ? (w - dx) : dx;
                y = fromBottom ? (h - dy) : dy;
            } else if (bias < 0.82) {
                // Top/bottom icy rim sample
                x = rng() * w;
                const rimD = Math.pow(rng(), 1.85) * Math.min(22, h * 0.48);
                y = (rng() < 0.56) ? rimD : (h - rimD);
            } else {
                // Sheer center & mid-pane micro-specks
                x = rng() * w;
                y = rng() * h;
            }

            if (x < 0 || x > w || y < 0 || y > h) continue;
            const env = computeFrostSpatialDensity(x, y, w, h, mode);
            if (bias >= 0.82 && rng() > env * 1.45) continue;

            accepted++;
            const isGlint = (env > 0.46 && rng() < 0.062);
            let bIdx;
            let rad;
            if (isGlint) {
                bIdx = 5;
                rad = 0.62 + rng() * 0.22; // ~0.7px bright crystal glint
            } else {
                const rawA = (0.05 + (0.10 + 0.23 * env) * (0.45 + 0.55 * rng()));
                if (rawA < 0.10) bIdx = 0;
                else if (rawA < 0.165) bIdx = 1;
                else if (rawA < 0.24) bIdx = 2;
                else if (rawA < 0.32) bIdx = 3;
                else bIdx = 4;
                rad = 0.45 + Math.pow(rng(), 1.35) * (0.52 + 0.28 * env); // 0.45..1.25px
            }
            buckets[bIdx].push(x, y, rad);
        }

        if (useSlate) {
            for (let b = 1; b < buckets.length; b++) {
                const arr = buckets[b];
                if (!arr.length) continue;
                g.fillStyle = 'rgba(38, 74, 110, ' + (bucketAlphas[b] * 0.36).toFixed(3) + ')';
                g.beginPath();
                for (let i = 0; i < arr.length; i += 3) {
                    const gx = arr[i] + 0.45;
                    const gy = arr[i + 1] + 0.65;
                    const gr = arr[i + 2];
                    g.moveTo(gx + gr, gy);
                    g.arc(gx, gy, gr, 0, Math.PI * 2);
                }
                g.fill();
            }
        }

        for (let b = 0; b < buckets.length; b++) {
            const arr = buckets[b];
            if (!arr.length) continue;
            const colPrefix = (b === 5) ? 'rgba(255, 255, 255, ' : 'rgba(244, 251, 255, ';
            g.fillStyle = colPrefix + bucketAlphas[b].toFixed(3) + ')';
            g.beginPath();
            for (let i = 0; i < arr.length; i += 3) {
                const gx = arr[i];
                const gy = arr[i + 1];
                const gr = arr[i + 2];
                g.moveTo(gx + gr, gy);
                g.arc(gx, gy, gr, 0, Math.PI * 2);
            }
            g.fill();
        }
    }

    function generateBarFrostDataUrl(cssW, cssH, mode, seed) {
        try {
            const surf = createFrostHiDpiCanvas(cssW, cssH);
            const g = surf.ctx;
            const w = surf.w;
            const h = surf.h;
            if (!g || typeof surf.canvas.toDataURL !== 'function') return '';

            const rng = mulberry32(seed);
            const useSlate = !!(isBrightTheme && !isDarkMode);

            // Layer A: Soft Corner & Perimeter Rime Mist
            const mistPasses = useSlate ? [true, false] : [false];
            for (let mp = 0; mp < mistPasses.length; mp++) {
                const sl = mistPasses[mp];
                if (mode === 'sidebar') {
                    drawEllipticalFrostBloom(g, 0, 0, 145, 165, 0.18, 0.065, sl);
                    drawEllipticalFrostBloom(g, 0, h, 170, 210, 0.20, 0.075, sl);
                    drawEllipticalFrostBloom(g, w, 0, 88, 95, 0.11, 0.04, sl);
                    drawHorizontalEdgeSheen(g, w, 0, 12, 0.13, sl);
                    drawHorizontalEdgeSheen(g, w, h, h - 14, 0.15, sl);
                } else {
                    const rxTop = Math.min(250, Math.max(120, w * 0.18));
                    const rxBot = Math.min(195, Math.max(95, w * 0.14));
                    const ryTop = Math.max(18, h * 0.86);
                    const ryBot = Math.max(14, h * 0.65);
                    drawEllipticalFrostBloom(g, 0, 0, rxTop * 0.94, ryTop, 0.19, 0.07, sl);
                    drawEllipticalFrostBloom(g, w, 0, rxTop * 1.08, ryTop * 1.05, 0.21, 0.075, sl);
                    drawEllipticalFrostBloom(g, w, h, rxBot * 1.04, ryBot, 0.18, 0.065, sl);
                    drawEllipticalFrostBloom(g, 0, h, rxBot * 0.88, ryBot * 0.94, 0.16, 0.06, sl);

                    const sheenH = Math.min(14, Math.max(6, h * 0.22));
                    drawHorizontalEdgeSheen(g, w, 0, sheenH, 0.16, sl);
                    drawHorizontalEdgeSheen(g, w, h, h - sheenH * 0.86, 0.14, sl);
                }
            }

            // Layer B: Crisscrossing Acicular Ice Needles & 60-Degree Dendritic Frost Filaments
            if (mode === 'sidebar') {
                // Top-left & bottom-left corner fans + left rim needles
                for (let i = 0; i < 14; i++) {
                    const ox = (i < 7) ? (rng() * 36) : 0;
                    const oy = (i >= 7) ? (rng() * 44) : 0;
                    const ang = 0.14 + rng() * 1.24;
                    const len = 42 + Math.pow(rng(), 0.85) * 96;
                    drawAcicularFrostNeedle(g, ox, oy, ang, len, 0.40 + rng() * 0.48, 0.42 + rng() * 0.10, 4 + Math.floor(rng() * 4), true, rng, useSlate);
                }
                for (let i = 0; i < 16; i++) {
                    const ox = (i < 8) ? (rng() * 42) : 0;
                    const oy = h - ((i >= 8) ? (rng() * 52) : 0);
                    const ang = -(0.14 + rng() * 1.26);
                    const len = 46 + Math.pow(rng(), 0.82) * 108;
                    drawAcicularFrostNeedle(g, ox, oy, ang, len, 0.42 + rng() * 0.50, 0.44 + rng() * 0.10, 4 + Math.floor(rng() * 4), true, rng, useSlate);
                }
                for (let i = 0; i < 20; i++) {
                    const oy = 35 + rng() * Math.max(40, h - 70);
                    const ang = (rng() - 0.5) * 1.15;
                    const len = 12 + rng() * 26;
                    drawAcicularFrostNeedle(g, 0, oy, ang, len, 0.35 + rng() * 0.32, 0.34 + rng() * 0.12, 3 + Math.floor(rng() * 2), false, rng, useSlate);
                }
            } else {
                const isCompact = (h <= 34);
                const maxCornerLen = isCompact ? Math.min(96, w * 0.09) : Math.min(165, Math.max(75, w * 0.125));
                const minCornerLen = isCompact ? 24 : 45;
                const topCornerN = isCompact ? 11 : 18;
                const botCornerN = isCompact ? 8 : 13;

                // 1. Top-left & Top-right corner crisscrossing crystal fans
                for (let i = 0; i < topCornerN; i++) {
                    const alongTop = (i % 3 !== 2);
                    const ox = alongTop ? (rng() * Math.min(62, w * 0.06)) : 0;
                    const oy = alongTop ? 0 : (rng() * Math.min(26, h * 0.45));
                    const ang = 0.10 + rng() * (isCompact ? 0.55 : 0.92);
                    const len = minCornerLen + Math.pow(rng(), 0.82) * (maxCornerLen - minCornerLen);
                    const lw = 0.38 + rng() * 0.55;
                    drawAcicularFrostNeedle(g, ox, oy, ang, len, lw, 0.44 + rng() * 0.10, 4 + Math.floor(rng() * 4), true, rng, useSlate);
                }
                for (let i = 0; i < topCornerN + 2; i++) {
                    const alongTop = (i % 3 !== 2);
                    const ox = w - (alongTop ? (rng() * Math.min(68, w * 0.065)) : 0);
                    const oy = alongTop ? 0 : (rng() * Math.min(28, h * 0.48));
                    const ang = Math.PI - (0.09 + rng() * (isCompact ? 0.56 : 0.94));
                    const len = minCornerLen + Math.pow(rng(), 0.78) * (maxCornerLen - minCornerLen);
                    const lw = 0.38 + rng() * 0.56;
                    drawAcicularFrostNeedle(g, ox, oy, ang, len, lw, 0.45 + rng() * 0.10, 4 + Math.floor(rng() * 4), true, rng, useSlate);
                }

                // 2. Bottom-left & Bottom-right corner needles rising from the snowbank
                const botMaxLen = isCompact ? Math.min(72, w * 0.07) : Math.min(120, Math.max(58, w * 0.095));
                const botMinLen = isCompact ? 18 : 35;
                for (let i = 0; i < botCornerN; i++) {
                    const ox = rng() * Math.min(54, w * 0.05);
                    const oy = h - rng() * Math.min(10, h * 0.2);
                    const ang = -(0.12 + rng() * (isCompact ? 0.50 : 0.82));
                    const len = botMinLen + Math.pow(rng(), 0.85) * (botMaxLen - botMinLen);
                    drawAcicularFrostNeedle(g, ox, oy, ang, len, 0.36 + rng() * 0.48, 0.40 + rng() * 0.10, 3 + Math.floor(rng() * 4), true, rng, useSlate);
                }
                for (let i = 0; i < botCornerN + 1; i++) {
                    const ox = w - rng() * Math.min(58, w * 0.055);
                    const oy = h - rng() * Math.min(10, h * 0.2);
                    const ang = -Math.PI + (0.12 + rng() * (isCompact ? 0.50 : 0.84));
                    const len = botMinLen + Math.pow(rng(), 0.82) * (botMaxLen - botMinLen);
                    drawAcicularFrostNeedle(g, ox, oy, ang, len, 0.36 + rng() * 0.50, 0.42 + rng() * 0.10, 3 + Math.floor(rng() * 4), true, rng, useSlate);
                }

                // 3. Top rim needles (12..44px downward at 25..80 deg, denser on outer thirds & right tab area)
                const topRimCount = Math.max(18, Math.min(52, Math.round(w / 34)));
                for (let i = 0; i < topRimCount; i++) {
                    let nx = rng();
                    // Gently favor outer thirds and right-hand open tab area over dead-center #doc-title
                    if (nx > 0.36 && nx < 0.64 && rng() < 0.58) {
                        nx = (rng() < 0.6) ? (0.66 + rng() * 0.32) : (0.02 + rng() * 0.32);
                    }
                    const ox = nx * w;
                    const degRad = (25 + rng() * 55) * (Math.PI / 180);
                    const dir = (rng() < 0.5) ? degRad : (Math.PI - degRad);
                    const edgeBoost = 0.65 + 0.55 * Math.abs(nx - 0.5) * 2;
                    const maxRimL = isCompact ? 17 : 44;
                    const minRimL = isCompact ? 7 : 12;
                    const len = Math.min(maxRimL, (minRimL + rng() * (maxRimL - minRimL) * 0.78) * edgeBoost);
                    drawAcicularFrostNeedle(g, ox, 0, dir, len, 0.35 + rng() * 0.36, 0.35 + rng() * 0.13, 3 + Math.floor(rng() * 3), false, rng, useSlate);
                }

                // 4. Bottom snowbank rim crystals rising gently upward (10..30px)
                const botRimCount = Math.max(14, Math.min(40, Math.round(w / 42)));
                for (let i = 0; i < botRimCount; i++) {
                    const nx = rng();
                    const ox = nx * w;
                    const degRad = (28 + rng() * 54) * (Math.PI / 180);
                    const dir = (rng() < 0.5) ? -degRad : (-Math.PI + degRad);
                    const maxBotRim = isCompact ? 13 : 30;
                    const minBotRim = isCompact ? 6 : 10;
                    const len = minBotRim + rng() * (maxBotRim - minBotRim);
                    drawAcicularFrostNeedle(g, ox, h, dir, len, 0.34 + rng() * 0.34, 0.33 + rng() * 0.13, 3 + Math.floor(rng() * 2), false, rng, useSlate);
                }
            }

            // Layer C: Powdery Micro-Rime Frost Stipple Grain (4,000+ grains on header)
            let grainTarget = 4350;
            if (mode === 'status') grainTarget = 1850;
            else if (mode === 'dashHeader') grainTarget = 3400;
            else if (mode === 'sidebar') grainTarget = 2600;
            scatterPowderyFrostGrains(g, w, h, grainTarget, mode, rng, useSlate);

            const dataUrl = surf.canvas.toDataURL('image/png');
            if (!dataUrl || dataUrl.indexOf('data:image/png') !== 0) return '';
            return 'url("' + dataUrl + '")';
        } catch (_) {
            return '';
        }
    }

    function clearFrostTextures() {
        const root = document.documentElement;
        if (root && root.style && typeof root.style.removeProperty === 'function') {
            for (let i = 0; i < FROST_CSS_PROPS.length; i++) {
                root.style.removeProperty(FROST_CSS_PROPS[i]);
            }
        }
        frostState.vw = 0;
        frostState.titleH = 0;
        frostState.tabsH = 0;
        frostState.themeKey = '';
    }

    function syncFrostTextures(force) {
        if (!active) return;
        const root = document.documentElement;
        if (!root || !root.style || typeof root.style.setProperty !== 'function') return;

        const vw = Math.max(360, Math.round(window.innerWidth || root.clientWidth || 1280));
        const titleBar = document.querySelector('.title-bar');
        const ribbonTabs = document.querySelector('.ribbon-container .ribbon-tabs') || document.querySelector('.ribbon-tabs');
        let rawTitleH = (titleBar && Number(titleBar.offsetHeight)) || 0;
        if (titleBar && typeof titleBar.getBoundingClientRect === 'function') {
            const tbRect = titleBar.getBoundingClientRect();
            if (tbRect && tbRect.height > 0) rawTitleH = Math.max(rawTitleH, tbRect.height);
        }
        let rawTabsH = (ribbonTabs && Number(ribbonTabs.offsetHeight)) || 0;
        if (ribbonTabs && typeof ribbonTabs.getBoundingClientRect === 'function') {
            const rtRect = ribbonTabs.getBoundingClientRect();
            if (rtRect && rtRect.height > 0) rawTabsH = Math.max(rawTabsH, rtRect.height);
            const activeTab = ribbonTabs.querySelector('.tab.active');
            if (activeTab && typeof activeTab.getBoundingClientRect === 'function') {
                const atRect = activeTab.getBoundingClientRect();
                if (atRect && atRect.height > 0) {
                    const spannedH = (rtRect && rtRect.height > 0) ? (atRect.bottom - rtRect.top) : atRect.height;
                    rawTabsH = Math.max(rawTabsH, atRect.height, spannedH);
                }
            }
        }
        const titleH = Math.max(20, Math.ceil(rawTitleH || 35));
        const tabsH = Math.max(20, Math.ceil(rawTabsH || 35));
        const totalH = titleH + tabsH;
        const curThemeKey = spriteThemeKey || ((isDarkMode ? 'dark' : 'light') + ':' + (isBrightTheme ? 'bright' : 'std'));

        const prevTotalH = frostState.titleH + frostState.tabsH;
        const needsRebuild =
            !!force ||
            frostState.vw === 0 ||
            frostState.themeKey !== curThemeKey ||
            Math.abs(vw - frostState.vw) > 64 ||
            Math.abs(totalH - prevTotalH) > 2;

        if (!needsRebuild) {
            if (titleH !== frostState.titleH || tabsH !== frostState.tabsH) {
                frostState.titleH = titleH;
                frostState.tabsH = tabsH;
                root.style.setProperty('--op-frost-hh', totalH + 'px');
                root.style.setProperty('--op-frost-tabs-offset', '-' + titleH + 'px');
            }
            return;
        }

        const headerUrl = generateBarFrostDataUrl(vw, totalH, 'header', 0x51F2026A);
        const statusUrl = generateBarFrostDataUrl(vw, 28, 'status', 0x51F2026B);
        const dashUrl = generateBarFrostDataUrl(vw, 62, 'dashHeader', 0x51F2026C);

        if (!frostState.dashSideUrl || frostState.dashSideThemeKey !== curThemeKey) {
            frostState.dashSideUrl = generateBarFrostDataUrl(240, 720, 'sidebar', 0x51F2026D);
            frostState.dashSideThemeKey = curThemeKey;
        }

        if (!headerUrl) return;

        frostState.vw = vw;
        frostState.titleH = titleH;
        frostState.tabsH = tabsH;
        frostState.themeKey = curThemeKey;

        root.style.setProperty('--op-frost-vw', vw + 'px');
        root.style.setProperty('--op-frost-hh', totalH + 'px');
        root.style.setProperty('--op-frost-tabs-offset', '-' + titleH + 'px');
        root.style.setProperty('--op-frost-header-img', headerUrl);
        if (statusUrl) root.style.setProperty('--op-frost-status-img', statusUrl);
        if (dashUrl) root.style.setProperty('--op-frost-dash-img', dashUrl);
        if (frostState.dashSideUrl) root.style.setProperty('--op-frost-dash-side-img', frostState.dashSideUrl);
    }

    /* ------------------------------------------------------------------
     * Status-Bar One-Click Mute Toggle
     * ------------------------------------------------------------------ */

    function ensureStatusToggleMounted() {
        const statusBar = document.querySelector('.status-bar');
        if (!statusBar) return null;
        let btn = document.getElementById(TOGGLE_ID);
        if (!btn) {
            btn = document.createElement('button');
            btn.type = 'button';
            btn.id = TOGGLE_ID;
            btn.setAttribute('data-html2canvas-ignore', 'true');
            btn.setAttribute('data-no-i18n', 'true');
            const icon = document.createElement('i');
            icon.className = 'far fa-snowflake';
            icon.setAttribute('aria-hidden', 'true');
            btn.appendChild(icon);
            btn.addEventListener('click', function (ev) {
                ev.preventDefault();
                ev.stopPropagation();
                toggleSnow();
            });

            const zoomContainer = document.getElementById('zoom-slider-container');
            const zoomOutBtn = document.getElementById('zoom-out-btn');
            if (zoomContainer) {
                zoomContainer.insertBefore(btn, zoomOutBtn || zoomContainer.firstChild);
            } else {
                statusBar.appendChild(btn);
            }
        }
        syncToggleButtonVisual();
        return btn;
    }

    function syncToggleButtonVisual() {
        const btn = document.getElementById(TOGGLE_ID);
        if (!btn) return;
        btn.classList.toggle('is-muted', !active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    /* ------------------------------------------------------------------
     * Two-Zone Particle Pools & Signed-Distance Exclusion Caching
     * ------------------------------------------------------------------ */

    function targetHeaderCount() {
        const w = Math.max(360, window.innerWidth || 1280);
        const full = Math.min(22, Math.max(14, Math.round(w / 76)));
        return prefersReducedMotion() ? Math.max(7, Math.round(full * 0.5)) : full;
    }

    function targetMainCount() {
        const w = Math.max(360, window.innerWidth || 1280);
        const full = Math.min(46, Math.max(26, Math.round(w / 42)));
        return prefersReducedMotion() ? Math.max(13, Math.round(full * 0.5)) : full;
    }

    function pickMainSpriteIndex(idx, total) {
        // Interleaved across slots so calm flurry lulls keep a balanced mix of powder, tufts, and crystals
        if (idx === total - 1 || (total >= 34 && idx === Math.floor(total * 0.52))) {
            return 4; // ~4% (max 2) soft foreground bokeh
        }
        const m = idx % 12;
        if (m === 3 || m === 9) return 2; // ~16% 6-arm fern dendrite crystal
        if (m === 7) return 3;            // ~8% 6-pointed stellar plate crystal
        if (m === 1 || m === 5 || m === 10) return 1; // ~28% fluffy snow tuft
        return 0;                         // ~44% soft mist powder
    }

    function createMainParticle(idx, total, distributeVertically) {
        const sprite = pickMainSpriteIndex(idx, total);
        let size = 5.2;
        let vy = 0.45;
        let alpha = 0.85;
        let windFactor = 0.75;
        let vRot = 0;
        let vTumble = 0;

        if (sprite === 0) {
            size = 4.0 + Math.random() * 2.5;        // 4.0..6.5px
            vy = 0.34 + ((size - 4.0) / 2.5) * 0.22; // slow far mist
            alpha = 0.74 + Math.random() * 0.20;
            windFactor = 0.62;
        } else if (sprite === 1) {
            size = 6.5 + Math.random() * 3.0;        // 6.5..9.5px
            vy = 0.52 + ((size - 6.5) / 3.0) * 0.28; // medium fluffy tuft
            alpha = 0.82 + Math.random() * 0.16;
            windFactor = 0.88;
            vRot = (Math.random() - 0.5) * 0.012;
        } else if (sprite === 2) {
            size = 8.5 + Math.random() * 4.5;        // 8.5..13.0px
            vy = 0.48 + ((size - 8.5) / 4.5) * 0.28; // rotating dendrite crystal
            alpha = 0.84 + Math.random() * 0.15;
            windFactor = 1.0;
            vRot = (Math.random() < 0.5 ? -1 : 1) * (0.006 + Math.random() * 0.012);
        } else if (sprite === 3) {
            size = 7.5 + Math.random() * 3.5;        // 7.5..11.0px
            vy = 0.50 + ((size - 7.5) / 3.5) * 0.26; // 3D-tumbling stellar plate
            alpha = 0.84 + Math.random() * 0.15;
            windFactor = 0.95;
            vRot = (Math.random() < 0.5 ? -1 : 1) * (0.005 + Math.random() * 0.011);
            vTumble = 0.022 + Math.random() * 0.024;
        } else {
            size = 13.0 + Math.random() * 4.0;       // 13..17px bokeh foreground
            vy = 0.84 + Math.random() * 0.30;
            alpha = 0.32 + Math.random() * 0.10;     // capped <= 0.42
            windFactor = 1.32;
        }

        // Deterministic interleaved slotRatio in (0, 1] for smooth flurry modulation
        const slotRatio = ((idx * 7) % total + 0.5) / total;

        return {
            sprite: sprite,
            slotRatio: slotRatio,
            dormant: false,
            x: Math.random() * Math.max(1, mainWidth),
            y: distributeVertically ? (Math.random() * Math.max(1, mainHeight)) : (-size - Math.random() * 32),
            size: size,
            vy: vy,
            swayAmp: 0.14 + Math.random() * 0.26,
            swayFreq: 0.75 + Math.random() * 0.95,
            phase: Math.random() * Math.PI * 2,
            rot: Math.random() * Math.PI * 2,
            vRot: vRot,
            tumble: Math.random() * Math.PI * 2,
            vTumble: vTumble,
            shimmerPhase: Math.random() * Math.PI * 2,
            windFactor: windFactor,
            wx: 0,
            wy: 0,
            alpha: alpha
        };
    }

    function createHeaderParticle(idx, total, distributeVertically) {
        const m = idx % 8;
        const sprite = (m === 3) ? 2 : (m === 6 ? 3 : (m === 1 || m === 5 ? 1 : 0));
        const size = (sprite >= 2) ? (5.8 + Math.random() * 2.7) : (3.5 + Math.random() * 3.0); // 3.5..8.5px
        const slotRatio = ((idx * 5) % total + 0.5) / total;
        return {
            sprite: sprite,
            slotRatio: slotRatio,
            dormant: false,
            x: Math.random() * Math.max(1, headerWidth),
            y: distributeVertically ? (Math.random() * Math.max(1, headerHeight)) : (-size - Math.random() * 18),
            size: size,
            vy: 0.24 + Math.random() * 0.26,
            swayAmp: 0.11 + Math.random() * 0.18,
            swayFreq: 0.8 + Math.random() * 0.9,
            phase: Math.random() * Math.PI * 2,
            rot: Math.random() * Math.PI * 2,
            vRot: (sprite >= 2) ? ((Math.random() < 0.5 ? -1 : 1) * (0.006 + Math.random() * 0.01)) : 0,
            windFactor: 0.55 + Math.random() * 0.35,
            alpha: 0.72 + Math.random() * 0.24
        };
    }

    function reconcilePools(initialFill) {
        const hCount = targetHeaderCount();
        if (headerParticles.length !== hCount) {
            const nextH = [];
            for (let i = 0; i < hCount; i++) {
                if (i < headerParticles.length && !initialFill) {
                    headerParticles[i].slotRatio = ((i * 5) % hCount + 0.5) / hCount;
                    nextH.push(headerParticles[i]);
                } else {
                    nextH.push(createHeaderParticle(i, hCount, initialFill));
                }
            }
            headerParticles = nextH;
        }

        const mCount = targetMainCount();
        if (mainParticles.length !== mCount) {
            const nextM = [];
            for (let i = 0; i < mCount; i++) {
                if (i < mainParticles.length && !initialFill) {
                    mainParticles[i].slotRatio = ((i * 7) % mCount + 0.5) / mCount;
                    nextM.push(mainParticles[i]);
                } else {
                    nextM.push(createMainParticle(i, mCount, initialFill));
                }
            }
            mainParticles = nextM;
        }
    }

    function syncCanvasBounds() {
        syncTabsLedgePosition();
        syncFrostTextures(false);

        const vw = Math.max(0, Math.round(window.innerWidth || (document.documentElement && document.documentElement.clientWidth) || 0));
        const vh = Math.max(0, Math.round(window.innerHeight || 0));
        const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
        dpr = nextDpr;

        // Zone A: top: 0 -> .ribbon-tabs bottom
        if (headerCanvas) {
            const ribbonTabs = document.querySelector('.ribbon-container .ribbon-tabs') || document.querySelector('.ribbon-tabs');
            const titleBar = document.querySelector('.title-bar');
            let hBottom = 0;
            if (ribbonTabs) {
                const rtRect = ribbonTabs.getBoundingClientRect();
                if (rtRect.height > 0 && rtRect.bottom > 0) hBottom = Math.round(rtRect.bottom);
            } else if (titleBar) {
                const tbRect = titleBar.getBoundingClientRect();
                if (tbRect.height > 0 && tbRect.bottom > 0) hBottom = Math.round(tbRect.bottom);
            }

            const prevHW = headerWidth;
            headerWidth = vw;
            headerHeight = Math.max(0, hBottom);

            headerCanvas.style.top = '0px';
            headerCanvas.style.width = vw + 'px';
            headerCanvas.style.height = headerHeight + 'px';

            const pW = Math.max(1, Math.round(vw * nextDpr));
            const pH = Math.max(1, Math.round(Math.max(1, headerHeight) * nextDpr));
            if (headerCanvas.width !== pW || headerCanvas.height !== pH) {
                headerCanvas.width = pW;
                headerCanvas.height = pH;
            }
            if (headerCtx) headerCtx.setTransform(nextDpr, 0, 0, nextDpr, 0, 0);

            if (prevHW > 0 && vw > 0 && prevHW !== vw) {
                const sx = vw / prevHW;
                for (let i = 0; i < headerParticles.length; i++) headerParticles[i].x *= sx;
            }
        }

        // Zone B: .ribbon-container bottom -> .status-bar top
        let wasEmpty = false;
        if (mainCanvas) {
            const ribbon = document.querySelector('.ribbon-container');
            const statusBar = document.querySelector('.status-bar');

            let topPx = 0;
            if (ribbon) {
                const rRect = ribbon.getBoundingClientRect();
                if (rRect.height > 0 && rRect.bottom > 0) topPx = Math.round(rRect.bottom);
            }

            let statusBarHeight = 0;
            if (statusBar) {
                const sRect = statusBar.getBoundingClientRect();
                if (sRect.height > 0) statusBarHeight = Math.max(0, Math.round(vh - sRect.top));
            }

            const nextHeight = Math.max(0, vh - topPx - statusBarHeight);
            const prevMW = mainWidth;
            const prevMH = mainHeight;
            wasEmpty = (prevMW === 0 || prevMH === 0);

            mainTop = topPx;
            mainWidth = vw;
            mainHeight = nextHeight;

            mainCanvas.style.top = topPx + 'px';
            mainCanvas.style.width = vw + 'px';
            mainCanvas.style.height = nextHeight + 'px';

            const pW = Math.max(1, Math.round(vw * nextDpr));
            const pH = Math.max(1, Math.round(Math.max(1, nextHeight) * nextDpr));
            if (mainCanvas.width !== pW || mainCanvas.height !== pH) {
                mainCanvas.width = pW;
                mainCanvas.height = pH;
            }
            if (mainCtx) mainCtx.setTransform(nextDpr, 0, 0, nextDpr, 0, 0);

            if (prevMW > 0 && vw > 0 && prevMW !== vw) {
                const sx = vw / prevMW;
                for (let i = 0; i < mainParticles.length; i++) mainParticles[i].x *= sx;
            }
            if (prevMH > 0 && nextHeight > 0 && prevMH !== nextHeight) {
                for (let i = 0; i < mainParticles.length; i++) {
                    if (!mainParticles[i].dormant && mainParticles[i].y > nextHeight) {
                        mainParticles[i].y = Math.random() * nextHeight;
                    }
                }
            }
        }

        exclusionsDirty = true;
        reconcilePools(wasEmpty || mainParticles.length === 0);
    }

    function scheduleBoundsSync() {
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () {
            resizeTimer = 0;
            syncCanvasBounds();
        }, 80);
    }

    function pushVisibleRect(list, el, feather, clipBounds, minVis) {
        if (!el || typeof el.getBoundingClientRect !== 'function') return;
        const r = el.getBoundingClientRect();
        if (r.width <= 1 || r.height <= 1) return;
        let left = r.left;
        let top = r.top;
        let right = r.right;
        let bottom = r.bottom;
        if (clipBounds) {
            left = Math.max(left, clipBounds.left);
            top = Math.max(top, clipBounds.top);
            right = Math.min(right, clipBounds.right);
            bottom = Math.min(bottom, clipBounds.bottom);
            if (right <= left || bottom <= top) return;
        }
        if (bottom < -feather || top > (window.innerHeight || 2000) + feather) return;
        if (right < -feather || left > (window.innerWidth || 3000) + feather) return;
        const floor = (typeof minVis === 'number' && minVis > 0) ? minVis : 0;
        list.push({ left: left, top: top, right: right, bottom: bottom, feather: feather, minVis: floor });
    }

    function refreshHeaderExclusionsIfNeeded(now) {
        if (!exclusionsDirty && (now - lastHeaderRectTime < 240)) return;
        lastHeaderRectTime = now;
        const next = [];
        pushVisibleRect(next, document.getElementById('doc-title'), 12, null, 0);
        const activeTab = document.querySelector('.ribbon-tabs > .tab.active') || document.querySelector('.ribbon-tabs .tab.active');
        pushVisibleRect(next, activeTab, 12, null, 0);
        const appTitle = document.querySelector('.title-bar .app-title');
        pushVisibleRect(next, appTitle, 6, null, 0.22);
        if (typeof document.querySelectorAll === 'function') {
            const inactiveTabs = document.querySelectorAll('.ribbon-tabs > .tab:not(.active)');
            for (let i = 0; i < inactiveTabs.length; i++) {
                pushVisibleRect(next, inactiveTabs[i], 6, null, 0.22);
            }
        }
        headerExclusions = next;
    }

    function refreshMainExclusionsIfNeeded(now) {
        if (!exclusionsDirty && (now - lastMainRectTime < 200)) return;
        lastMainRectTime = now;
        exclusionsDirty = false;

        const next = [];
        pushVisibleRect(next, document.getElementById('paper'), 18, null);

        if (typeof document.querySelectorAll === 'function') {
            const extraSheets = document.querySelectorAll('.spread-page, .multipage-card');
            for (let i = 0; i < extraSheets.length; i++) {
                pushVisibleRect(next, extraSheets[i], 18, null);
            }

            const sidebar = document.getElementById('sidebar');
            if (sidebar && typeof sidebar.getBoundingClientRect === 'function') {
                const sRect = sidebar.getBoundingClientRect();
                if (sRect.width > 4 && sRect.height > 4) {
                    const thumbs = sidebar.querySelectorAll ? sidebar.querySelectorAll('.page-thumb') : document.querySelectorAll('#sidebar .page-thumb');
                    for (let j = 0; j < thumbs.length; j++) {
                        pushVisibleRect(next, thumbs[j], 8, sRect);
                    }
                }
            }
        }
        mainExclusions = next;
    }

    function computeExclusionVisibility(vx, vy, rects) {
        let vis = 1;
        for (let i = 0; i < rects.length; i++) {
            const r = rects[i];
            const floor = r.minVis || 0;
            if (vx < r.left - r.feather || vx > r.right + r.feather || vy < r.top - r.feather || vy > r.bottom + r.feather) {
                continue;
            }
            const dx = Math.max(r.left - vx, 0, vx - r.right);
            const dy = Math.max(r.top - vy, 0, vy - r.bottom);
            if (dx === 0 && dy === 0) {
                if (floor <= 0) return 0; // 100% spotless inside full-exclusion rect
                if (floor < vis) vis = floor;
                continue;
            }
            const dist = Math.hypot(dx, dy);
            if (dist < r.feather) {
                const t = dist / r.feather;
                const smooth = floor + (1 - floor) * (t * t * (3 - 2 * t));
                if (smooth < vis) vis = smooth;
                if (vis <= 0.005) return 0;
            }
        }
        return vis;
    }

    /* ------------------------------------------------------------------
     * 60fps Animation Loop, Flurry Envelope & Gentle Air Wake
     * ------------------------------------------------------------------ */

    function isDragActive() {
        return !!(typeof window.state !== 'undefined' && window.state && window.state.dragMode);
    }

    function bindOneShotDragResume() {
        const resumeCheck = function () {
            setTimeout(function () {
                if (!active) return;
                if (!isDragActive()) {
                    window.removeEventListener('mouseup', resumeCheck, true);
                    window.removeEventListener('pointerup', resumeCheck, true);
                    window.removeEventListener('touchend', resumeCheck, true);
                    window.removeEventListener('blur', resumeCheck, true);
                    pausedForDrag = false;
                    startLoop();
                }
            }, 0);
        };
        window.addEventListener('mouseup', resumeCheck, true);
        window.addEventListener('pointerup', resumeCheck, true);
        window.addEventListener('touchend', resumeCheck, true);
        window.addEventListener('blur', resumeCheck, true);
    }

    function computeFlurryAndWind(tSec) {
        // ~28s primary winter flurry swell + secondary harmonic, mapped smoothly into [0.32, 1.0]
        const wave1 = Math.sin(tSec * ((Math.PI * 2) / 28.0));
        const wave2 = Math.sin(tSec * ((Math.PI * 2) / 17.4) + 1.15);
        const norm = Math.max(0, Math.min(1, 0.5 + 0.34 * wave1 + 0.16 * wave2));
        const flurryLevel = 0.32 + 0.68 * norm;

        // Gentle global breeze swaying calmly between -0.18 and +0.28 px/frame
        const breezeNorm = 0.5 + 0.33 * Math.sin(tSec * ((Math.PI * 2) / 23.5) + 0.45) + 0.17 * Math.cos(tSec * ((Math.PI * 2) / 13.3));
        const windX = -0.18 + 0.46 * Math.max(0, Math.min(1, breezeNorm));
        return { flurryLevel: flurryLevel, windX: windX };
    }

    function renderHeaderZone(dt, now, flurryLevel, windX) {
        if (!headerCanvas || !headerCtx || headerWidth <= 0 || headerHeight <= 4 || !spriteAtlas) return;
        refreshHeaderExclusionsIfNeeded(now);
        headerCtx.clearRect(0, 0, headerWidth, headerHeight);

        const topFade = 7;
        const bottomFade = 12;

        for (let i = 0; i < headerParticles.length; i++) {
            const p = headerParticles[i];
            if (p.dormant) {
                if (p.slotRatio <= flurryLevel) {
                    p.dormant = false;
                    p.y = -p.size - Math.random() * 16;
                    p.x = Math.random() * headerWidth;
                } else {
                    continue;
                }
            }

            p.y += p.vy * dt;
            p.x += (windX * p.windFactor + Math.sin(p.phase + simSeconds * p.swayFreq) * p.swayAmp) * dt;
            if (p.vRot) p.rot += p.vRot * dt;

            if (p.y > headerHeight + p.size) {
                if (p.slotRatio > flurryLevel) {
                    p.dormant = true;
                    continue;
                }
                p.y = -p.size - Math.random() * 14;
                p.x = Math.random() * headerWidth;
            }
            if (p.x < -p.size - 4) p.x = headerWidth + p.size;
            else if (p.x > headerWidth + p.size + 4) p.x = -p.size;

            if (p.y < -p.size || p.y > headerHeight + p.size) continue;

            let edge = 1;
            if (p.y < topFade) edge = Math.max(0, (p.y + p.size * 0.5) / (topFade + p.size * 0.5));
            if (headerHeight - p.y < bottomFade) {
                edge = Math.min(edge, Math.max(0, (headerHeight - p.y) / bottomFade));
            }
            if (edge <= 0.015) continue;

            const excl = computeExclusionVisibility(p.x, p.y, headerExclusions);
            const alpha = p.alpha * edge * excl;
            if (alpha <= 0.015) continue;

            const img = spriteAtlas[p.sprite];
            if (!img) continue;
            const half = p.size * 0.5;

            headerCtx.save();
            headerCtx.globalAlpha = alpha;
            if (p.vRot) {
                headerCtx.translate(p.x, p.y);
                headerCtx.rotate(p.rot);
                headerCtx.drawImage(img, -half, -half, p.size, p.size);
            } else {
                headerCtx.drawImage(img, p.x - half, p.y - half, p.size, p.size);
            }
            headerCtx.restore();
        }
    }

    function renderMainZone(dt, now, flurryLevel, windX) {
        if (!mainCanvas || !mainCtx || mainWidth <= 0 || mainHeight <= 4 || !spriteAtlas) return;
        refreshMainExclusionsIfNeeded(now);
        mainCtx.clearRect(0, 0, mainWidth, mainHeight);

        const topFade = 24;
        const bottomFade = 32;
        const wakeDecay = Math.pow(0.92, dt);
        const pointerFresh = (now - pointer.lastMoveTime) < 140;
        const wakeRadius = 60;
        const wakeRadiusSq = wakeRadius * wakeRadius;

        if (!pointerFresh) {
            pointer.vx *= wakeDecay;
            pointer.vy *= wakeDecay;
        }

        for (let i = 0; i < mainParticles.length; i++) {
            const p = mainParticles[i];
            if (p.dormant) {
                if (p.slotRatio <= flurryLevel) {
                    p.dormant = false;
                    p.y = -p.size - Math.random() * 28;
                    p.x = Math.random() * mainWidth;
                    p.wx = 0;
                    p.wy = 0;
                } else {
                    continue;
                }
            }

            // Whisper-subtle pointer air wake
            if (pointerFresh) {
                const dx = p.x - pointer.x;
                const dy = (mainTop + p.y) - pointer.y;
                const dSq = dx * dx + dy * dy;
                if (dSq > 0.5 && dSq < wakeRadiusSq) {
                    const dist = Math.sqrt(dSq);
                    const falloff = (1 - dist / wakeRadius);
                    const strength = falloff * falloff * 0.045;
                    p.wx += (pointer.vx * 0.55 + (dx / dist) * 0.9) * strength * dt;
                    p.wy += (pointer.vy * 0.35 + (dy / dist) * 0.5) * strength * dt;
                    if (p.wx > 0.95) p.wx = 0.95;
                    else if (p.wx < -0.95) p.wx = -0.95;
                    if (p.wy > 0.45) p.wy = 0.45;
                    else if (p.wy < -0.35) p.wy = -0.35;
                }
            }

            p.wx *= wakeDecay;
            p.wy *= wakeDecay;

            p.y += (p.vy + p.wy) * dt;
            p.x += (windX * p.windFactor + Math.sin(p.phase + simSeconds * p.swayFreq) * p.swayAmp + p.wx) * dt;
            if (p.vRot) p.rot += p.vRot * dt;
            if (p.vTumble) p.tumble += p.vTumble * dt;

            if (p.y > mainHeight + p.size) {
                if (p.slotRatio > flurryLevel) {
                    p.dormant = true;
                    continue;
                }
                p.y = -p.size - Math.random() * 24;
                p.x = Math.random() * mainWidth;
                p.wx = 0;
                p.wy = 0;
            }
            if (p.x < -p.size - 8) p.x = mainWidth + p.size + 4;
            else if (p.x > mainWidth + p.size + 8) p.x = -p.size - 4;

            if (p.y < -p.size || p.y > mainHeight + p.size) continue;

            let edge = 1;
            if (p.y < topFade) {
                edge = Math.max(0, (p.y + p.size * 0.4) / (topFade + p.size * 0.4));
            }
            if (mainHeight - p.y < bottomFade) {
                edge = Math.min(edge, Math.max(0, (mainHeight - p.y) / bottomFade));
            }
            if (edge <= 0.012) continue;

            const excl = computeExclusionVisibility(p.x, mainTop + p.y, mainExclusions);
            if (excl <= 0.008) continue;

            let shimmer = 1;
            if (p.sprite === 2 || p.sprite === 3) {
                shimmer = 0.90 + 0.10 * Math.sin(simSeconds * 2.4 + p.shimmerPhase);
            }

            const alpha = Math.min(1, p.alpha * edge * excl * shimmer);
            if (alpha <= 0.012) continue;

            const img = spriteAtlas[p.sprite];
            if (!img) continue;
            const half = p.size * 0.5;

            mainCtx.save();
            mainCtx.globalAlpha = alpha;
            if (p.sprite === 3) {
                mainCtx.translate(p.x, p.y);
                mainCtx.rotate(p.rot);
                mainCtx.scale(1, 0.68 + 0.32 * Math.cos(p.tumble));
                mainCtx.drawImage(img, -half, -half, p.size, p.size);
            } else if (p.vRot) {
                mainCtx.translate(p.x, p.y);
                mainCtx.rotate(p.rot);
                mainCtx.drawImage(img, -half, -half, p.size, p.size);
            } else {
                mainCtx.drawImage(img, p.x - half, p.y - half, p.size, p.size);
            }
            mainCtx.restore();
        }
    }

    function renderTick(now) {
        if (!active || (!mainCanvas && !headerCanvas)) {
            rafId = 0;
            return;
        }
        if (document.hidden) {
            rafId = 0;
            return;
        }
        if (isDragActive()) {
            rafId = 0;
            if (!pausedForDrag) {
                pausedForDrag = true;
                bindOneShotDragResume();
            }
            return;
        }

        const elapsed = lastFrameTime ? Math.max(1, now - lastFrameTime) : 16.667;
        lastFrameTime = now;

        const rawDt = Math.min(2.2, elapsed / 16.667);
        const motionMult = isReducedMotion ? 0.45 : 1.0;
        const dt = rawDt * motionMult;
        simSeconds += (dt * 16.667) / 1000;

        const env = computeFlurryAndWind(simSeconds);
        renderHeaderZone(dt, now, env.flurryLevel, env.windX);
        renderMainZone(dt, now, env.flurryLevel, env.windX);

        rafId = requestAnimationFrame(renderTick);
    }

    function startLoop() {
        if (rafId || !active || (!mainCanvas && !headerCanvas) || document.hidden) return;
        lastFrameTime = 0;
        rafId = requestAnimationFrame(renderTick);
    }

    function stopLoop() {
        if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = 0;
        }
        lastFrameTime = 0;
        pausedForDrag = false;
    }

    function mountSnowCanvases() {
        if (!document.body) return;
        prefersReducedMotion();
        syncThemeFlagsAndSprites();

        if (!headerCanvas) {
            headerCanvas = document.getElementById(HEADER_CANVAS_ID);
            if (!headerCanvas) {
                headerCanvas = document.createElement('canvas');
                headerCanvas.id = HEADER_CANVAS_ID;
                headerCanvas.setAttribute('data-html2canvas-ignore', 'true');
                headerCanvas.setAttribute('data-no-i18n', 'true');
                headerCanvas.setAttribute('aria-hidden', 'true');
                document.body.appendChild(headerCanvas);
            }
            headerCtx = headerCanvas.getContext('2d');
        }

        if (!mainCanvas) {
            mainCanvas = document.getElementById(MAIN_CANVAS_ID);
            if (!mainCanvas) {
                mainCanvas = document.createElement('canvas');
                mainCanvas.id = MAIN_CANVAS_ID;
                mainCanvas.setAttribute('data-html2canvas-ignore', 'true');
                mainCanvas.setAttribute('data-no-i18n', 'true');
                mainCanvas.setAttribute('aria-hidden', 'true');
                document.body.appendChild(mainCanvas);
            }
            mainCtx = mainCanvas.getContext('2d');
        }

        headerWidth = 0;
        headerHeight = 0;
        mainWidth = 0;
        mainHeight = 0;
        syncCanvasBounds();
        startLoop();
    }

    function unmountSnowCanvases() {
        stopLoop();
        if (headerCanvas && headerCanvas.parentNode) {
            headerCanvas.parentNode.removeChild(headerCanvas);
        }
        if (mainCanvas && mainCanvas.parentNode) {
            mainCanvas.parentNode.removeChild(mainCanvas);
        }
        headerCanvas = null;
        headerCtx = null;
        headerParticles = [];
        headerWidth = 0;
        headerHeight = 0;

        mainCanvas = null;
        mainCtx = null;
        mainParticles = [];
        mainWidth = 0;
        mainHeight = 0;
    }

    function syncLayoutAfterLocaleOrFontChange() {
        if (!active) return;
        syncTabsLedgePosition();
        syncFrostTextures(true);
        scheduleBoundsSync();
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(function () {
                if (!active) return;
                syncTabsLedgePosition();
                syncFrostTextures(true);
                scheduleBoundsSync();
            });
        }
        if (localeFontSyncTimer) clearTimeout(localeFontSyncTimer);
        localeFontSyncTimer = setTimeout(function () {
            localeFontSyncTimer = 0;
            if (!active) return;
            syncTabsLedgePosition();
            syncFrostTextures(true);
            scheduleBoundsSync();
        }, 180);
    }

    function bindGlobalObserversOnce() {
        if (globalListenersBound) return;
        globalListenersBound = true;

        window.addEventListener('resize', function () {
            if (active) scheduleBoundsSync();
        }, { passive: true });

        window.addEventListener('scroll', function () {
            if (active) exclusionsDirty = true;
        }, { capture: true, passive: true });

        window.addEventListener('mousemove', function (ev) {
            if (!active || !ev || (typeof ev.buttons === 'number' && ev.buttons !== 0) || isDragActive()) return;
            const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
            const cx = ev.clientX;
            const cy = ev.clientY;
            if (pointer.hasPrev && (now - pointer.lastMoveTime) < 120) {
                const dx = cx - pointer.lastX;
                const dy = cy - pointer.lastY;
                pointer.vx = pointer.vx * 0.55 + Math.max(-14, Math.min(14, dx)) * 0.45;
                pointer.vy = pointer.vy * 0.55 + Math.max(-14, Math.min(14, dy)) * 0.45;
            } else {
                pointer.vx = 0;
                pointer.vy = 0;
            }
            pointer.x = cx;
            pointer.y = cy;
            pointer.lastX = cx;
            pointer.lastY = cy;
            pointer.lastMoveTime = now;
            pointer.hasPrev = true;
        }, { passive: true });

        document.addEventListener('visibilitychange', function () {
            if (!active) return;
            if (document.hidden) {
                stopLoop();
            } else if (mainCanvas || headerCanvas) {
                startLoop();
            }
        });

        if (document.body && typeof MutationObserver === 'function') {
            bodyClassObserver = new MutationObserver(function () {
                syncThemeFlagsAndSprites();
            });
            bodyClassObserver.observe(document.body, { attributes: true, attributeFilter: ['class'] });
        }

        if (document.documentElement && typeof MutationObserver === 'function') {
            rootAttrObserver = new MutationObserver(function () {
                syncLayoutAfterLocaleOrFontChange();
            });
            rootAttrObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['dir', 'lang', 'class'] });
        }

        if (document.fonts) {
            if (document.fonts.ready && typeof document.fonts.ready.then === 'function') {
                document.fonts.ready.then(function () {
                    syncLayoutAfterLocaleOrFontChange();
                }).catch(function () {});
            }
            if (typeof document.fonts.addEventListener === 'function') {
                document.fonts.addEventListener('loadingdone', function () {
                    syncLayoutAfterLocaleOrFontChange();
                });
            }
        }

        prefersReducedMotion();
        if (reducedMotionMq) {
            const onMotionChange = function () {
                prefersReducedMotion();
                if (!active) return;
                reconcilePools(true);
            };
            if (typeof reducedMotionMq.addEventListener === 'function') {
                reducedMotionMq.addEventListener('change', onMotionChange);
            } else if (typeof reducedMotionMq.addListener === 'function') {
                reducedMotionMq.addListener(onMotionChange);
            }
        }
    }

    function enableSnow(persistPreference) {
        ensureStylesInjected();
        bindGlobalObserversOnce();
        active = true;
        syncBodyActiveClass(true);
        if (persistPreference !== false) {
            writeMutedPreference(false);
        }
        if (holidayEligible || document.getElementById(TOGGLE_ID)) {
            ensureStatusToggleMounted();
        }
        mountSnowLedges();
        mountSnowCanvases();
        syncToggleButtonVisual();
        requestAnimationFrame(function () {
            if (active) syncCanvasBounds();
        });
        return true;
    }

    function disableSnow(persistPreference) {
        active = false;
        syncBodyActiveClass(false);
        clearFrostTextures();
        if (persistPreference !== false) {
            writeMutedPreference(true);
        }
        unmountSnowCanvases();
        unmountSnowLedges();
        syncToggleButtonVisual();
        return false;
    }

    function toggleSnow() {
        return active ? disableSnow(true) : enableSnow(true);
    }

    function isActive() {
        return active;
    }

    function bootSeasonalSnow() {
        const override = getQuerySnowOverride();
        if (override === '0') {
            holidayEligible = false;
            syncBodyActiveClass(false);
            return;
        }

        const inDateWindow = isHolidayDateWindow();
        holidayEligible = (override === '1') || inDateWindow;
        if (!holidayEligible) {
            syncBodyActiveClass(false);
            return;
        }

        ensureStylesInjected();
        ensureStatusToggleMounted();

        if (override === '1') {
            enableSnow(false);
        } else if (!readMutedPreference()) {
            enableSnow(false);
        } else {
            active = false;
            syncBodyActiveClass(false);
            syncToggleButtonVisual();
        }
    }

    window.OPChristmasSnow = {
        enable: function () { return enableSnow(true); },
        disable: function () { return disableSnow(true); },
        toggle: toggleSnow,
        isActive: isActive
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootSeasonalSnow, { once: true });
    } else {
        bootSeasonalSnow();
    }
})();
