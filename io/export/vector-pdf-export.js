// OpenPublisher Opt-In Vector Text & Clickable Links PDF Export Engine
// Standalone sibling module: keeps extensions/print-engine.js 100% untouched.
(function() {
    'use strict';

    let _vectorExportRunning = false;

    function t(key, fallback) {
        try {
            if (window.OPI18n && typeof window.OPI18n.t === 'function') {
                return window.OPI18n.t(key);
            }
        } catch (_) {}
        return fallback !== undefined ? fallback : key;
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function shouldProxyExternalUrl(url) {
        if (!url || typeof url !== 'string') return false;
        const trimmed = url.trim();
        if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:') || trimmed.startsWith('file:')) {
            return false;
        }
        if (!/^https?:\/\//i.test(trimmed)) return false;
        if (trimmed.includes('wsrv.nl')) return false;
        try {
            const parsed = new URL(trimmed, window.location.href);
            if (parsed.origin === window.location.origin) return false;
            const host = (parsed.hostname || '').toLowerCase();
            if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]' || host === '0.0.0.0') {
                return false;
            }
            return true;
        } catch (_) {
            return false;
        }
    }

    function toCorsSafeUrl(url) {
        if (!shouldProxyExternalUrl(url)) return url;
        let cleanUrl = url.replace(/^https?:\/\//i, '');
        if (cleanUrl.includes('acr.floydcraft')) cleanUrl = 'http://' + cleanUrl;
        return 'https://wsrv.nl/?url=' + encodeURIComponent(cleanUrl);
    }

    function rewriteSvgIdsLocal(html, suffix) {
        if (typeof window.rewriteSvgIdsForPrint === 'function') {
            return window.rewriteSvgIdsForPrint(html, suffix);
        }
        if (!html || !html.includes('<svg') || !html.includes('id=')) return html;
        const ids = new Set();
        const idRe = /\bid=["']([^"']+)["']/g;
        let m;
        while ((m = idRe.exec(html)) !== null) {
            if (m[1]) ids.add(m[1]);
        }
        if (ids.size === 0) return html;
        let out = html;
        ids.forEach((oldId) => {
            const newId = oldId + suffix;
            const esc = oldId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            out = out.replace(new RegExp('\\bid=(["\'])' + esc + '\\1', 'g'), 'id=$1' + newId + '$1');
            out = out.replace(new RegExp('url\\(#\\s*' + esc + '\\s*\\)', 'g'), 'url(#' + newId + ')');
            out = out.replace(new RegExp('(xlink:)?href=(["\'])#' + esc + '\\2', 'g'), '$1href=$2#' + newId + '$2');
        });
        return out;
    }

    function resolveDimPx(raw, basePx, fallbackPx) {
        const s = String(raw || '').trim();
        if (s.endsWith('%')) {
            const pct = parseFloat(s);
            if (Number.isFinite(pct) && pct > 0) return (pct / 100) * basePx;
        }
        const n = parseFloat(s);
        return (Number.isFinite(n) && n > 0) ? n : fallbackPx;
    }

    function isDefaultFillLayout(imgStyle) {
        if (!imgStyle) return true;
        const w = String(imgStyle.width || '100%').trim();
        const h = String(imgStyle.height || '100%').trim();
        const l = String(imgStyle.left || '0px').trim();
        const t = String(imgStyle.top || '0px').trim();
        const isFullW = (w === '100%' || w === 'auto' || w === '');
        const isFullH = (h === '100%' || h === 'auto' || h === '');
        const isZeroL = (l === '0' || l === '0px' || l === '0%' || l === '');
        const isZeroT = (t === '0' || t === '0px' || t === '0%' || t === '');
        return isFullW && isFullH && isZeroL && isZeroT;
    }

    function getShapeClipPathForEl(el, page, livePaper) {
        let clip = (el && el.imgStyle && el.imgStyle.clipPath) || (el && el.clipPath) || '';
        if (!clip && el && el.filterAttributes && el.filterAttributes['data-shape-clip']) {
            clip = el.filterAttributes['data-shape-clip'];
        }
        if (!clip && el && el.innerHTML) {
            const m = el.innerHTML.match(/clip-path:\s*([^;"']+)/i);
            if (m && m[1] && m[1].trim() !== 'none') clip = m[1].trim();
        }
        if (!clip && page === state.pages[state.currentPageIndex] && livePaper) {
            const l1 = parseFloat(el.left) || 0;
            const t1 = parseFloat(el.top) || 0;
            const liveEl = (el.id ? livePaper.querySelector('#' + CSS.escape(el.id)) : null) ||
                Array.from(livePaper.querySelectorAll('.pub-element')).find(e =>
                    Math.abs((parseFloat(e.style.left) || 0) - l1) < 2 &&
                    Math.abs((parseFloat(e.style.top) || 0) - t1) < 2
                );
            if (liveEl) {
                const target = liveEl.querySelector('.element-content > div, .element-content img, .element-content');
                if (target) {
                    const cs = window.getComputedStyle(target);
                    if (cs && cs.clipPath && cs.clipPath !== 'none') clip = cs.clipPath;
                }
            }
        }
        clip = String(clip || '').trim();
        return (clip && clip !== 'none') ? clip : '';
    }

    function loadImageSafe(imgEl, src, timeoutMs) {
        return new Promise((resolve) => {
            if (!imgEl || !src) { resolve(false); return; }
            let settled = false;
            const finish = (ok) => {
                if (settled) return;
                settled = true;
                resolve(ok);
            };
            const timer = setTimeout(() => finish(false), timeoutMs || 6000);
            imgEl.onload = () => { clearTimeout(timer); finish(true); };
            imgEl.onerror = () => { clearTimeout(timer); finish(false); };
            imgEl.src = src;
            if (imgEl.complete && imgEl.naturalWidth > 0) {
                clearTimeout(timer);
                finish(true);
            }
        });
    }

    function loadProbeImage(src, useCors, timeoutMs) {
        return new Promise((resolve) => {
            if (!src) { resolve(null); return; }
            const probe = new Image();
            if (useCors) probe.crossOrigin = 'anonymous';
            let settled = false;
            const done = (val) => {
                if (settled) return;
                settled = true;
                resolve(val);
            };
            const timer = setTimeout(() => done(null), timeoutMs || 6000);
            probe.onload = () => { clearTimeout(timer); done(probe); };
            probe.onerror = () => { clearTimeout(timer); done(null); };
            probe.src = src;
        });
    }

    function canvasHasTransparency(canvas) {
        try {
            const w = canvas.width;
            const h = canvas.height;
            if (!w || !h) return false;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (!ctx) return false;
            // Sample grid up to 64x64 for fast alpha detection
            const stepX = Math.max(1, Math.floor(w / 64));
            const stepY = Math.max(1, Math.floor(h / 64));
            const data = ctx.getImageData(0, 0, w, h).data;
            for (let y = 0; y < h; y += stepY) {
                for (let x = 0; x < w; x += stepX) {
                    const a = data[(y * w + x) * 4 + 3];
                    if (a < 252) return true;
                }
            }
            return false;
        } catch (_) {
            return true;
        }
    }

    function canvasToBlobPromise(canvas, mimeType, quality) {
        return new Promise((resolve) => {
            if (!canvas || typeof canvas.toBlob !== 'function') {
                resolve(null);
                return;
            }
            try {
                canvas.toBlob((blob) => resolve(blob || null), mimeType, quality);
            } catch (_) {
                resolve(null);
            }
        });
    }

    async function encodeCanvasForVectorPdf(canvas, qualityMode, forceOpaque, activeBlobUrls) {
        const isEmail = (qualityMode === 'email');
        const hasAlpha = forceOpaque ? false : canvasHasTransparency(canvas);
        const mime = (isEmail && !hasAlpha) ? 'image/jpeg' : 'image/png';
        const q = (mime === 'image/jpeg') ? 0.85 : undefined;
        const blob = await canvasToBlobPromise(canvas, mime, q);
        if (blob && blob.size > 0 && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
            const url = URL.createObjectURL(blob);
            activeBlobUrls.push(url);
            return url;
        }
        try {
            return canvas.toDataURL(mime, q);
        } catch (_) {
            return '';
        }
    }

    async function reencodeImageSrcForQuality(src, targetW, targetH, qualityMode, forceOpaque, activeBlobUrls) {
        if (!src || /^data:image\/svg\+xml/i.test(src) || /\.svg(\?|#|$)/i.test(src)) return src;
        const useCors = shouldProxyExternalUrl(src);
        const safeSrc = useCors ? toCorsSafeUrl(src) : src;
        let probe = await loadProbeImage(safeSrc, useCors || safeSrc.includes('wsrv.nl'), 6000);
        if (!probe && safeSrc !== src) {
            probe = await loadProbeImage(src, false, 4000);
        }
        if (!probe || !probe.naturalWidth || !probe.naturalHeight) return src;

        const maxW = Math.max(1, Math.min(4096, Math.round(targetW)));
        const maxH = Math.max(1, Math.min(4096, Math.round(targetH)));
        const needsResize = (qualityMode === 'email')
            ? (probe.naturalWidth > maxW * 1.05 || probe.naturalHeight > maxH * 1.05 || src.startsWith('data:image/png'))
            : false;
        if (!needsResize && !forceOpaque) return src;

        const outW = Math.max(1, Math.min(probe.naturalWidth, maxW));
        const outH = Math.max(1, Math.min(probe.naturalHeight, maxH));
        const cvs = document.createElement('canvas');
        cvs.width = outW;
        cvs.height = outH;
        const ctx = cvs.getContext('2d');
        if (!ctx) return src;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        if (forceOpaque) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, outW, outH);
        }
        try {
            ctx.drawImage(probe, 0, 0, outW, outH);
            const encoded = await encodeCanvasForVectorPdf(cvs, qualityMode, forceOpaque, activeBlobUrls);
            return encoded || src;
        } catch (_) {
            return src;
        }
    }

    function resolveSheetInches(pxW, pxH, dpiVal, allowPresetSnap) {
        const safeDpi = parseFloat(dpiVal) || 96;
        const rawWIn = pxW / safeDpi;
        const rawHIn = pxH / safeDpi;
        let wIn = rawWIn;
        let hIn = rawHIn;
        if (allowPresetSnap && typeof window.UnitConversionService !== 'undefined') {
            try {
                const fmt = window.UnitConversionService.detectFormat(pxW, pxH, safeDpi);
                const preset = window.UnitConversionService.PRESETS[fmt];
                if (preset) {
                    const isPort = pxW <= pxH;
                    const pWIn = isPort ? preset.widthIn : preset.heightIn;
                    const pHIn = isPort ? preset.heightIn : preset.widthIn;
                    if (Math.abs((pWIn / pHIn) - (pxW / pxH)) < 0.02 &&
                        Math.abs(pWIn - rawWIn) <= 0.6 &&
                        Math.abs(pHIn - rawHIn) <= 0.6) {
                        wIn = pWIn;
                        hIn = pHIn;
                    }
                }
            } catch (_) {}
        }
        return { wInNum: wIn, hInNum: hIn, wIn: wIn.toFixed(3), hIn: hIn.toFixed(3) };
    }

    function resolveMasterDpi(masterPage) {
        let dpi = parseFloat(masterPage && masterPage.dpi) || (typeof state !== 'undefined' && parseFloat(state.dpi)) || 0;
        if (!dpi || dpi <= 0) {
            const pW = parseFloat(masterPage && masterPage.width) || 794;
            const pH = parseFloat(masterPage && masterPage.height) || 1123;
            const shortEdge = Math.min(pW, pH);
            if (shortEdge >= 2000) dpi = 300;
            else if (shortEdge >= 1000) dpi = 140;
            else dpi = 96;
        }
        return dpi;
    }

    function hasLiveSelectableTextOrLink(container) {
        if (!container || !container.querySelector) return false;
        if (container.querySelector('a[href]')) return true;
        const shapeText = container.querySelector('.shape-text');
        if (shapeText && (shapeText.textContent || '').replace(/\u200B/g, '').trim().length > 0) {
            return true;
        }
        return false;
    }

    function elementNeedsSvgShadowBake(elDiv) {
        if (!elDiv) return false;
        const checkFilter = (str) => !!(str && /drop-shadow/i.test(str));
        if (checkFilter(elDiv.style && elDiv.style.filter)) return true;
        if (checkFilter(elDiv.getAttribute && elDiv.getAttribute('data-target-filter'))) return true;
        const content = elDiv.querySelector('.element-content');
        if (content && checkFilter(content.style && content.style.filter)) return true;
        const svg = elDiv.querySelector('svg');
        if (svg && checkFilter(svg.style && svg.style.filter)) return true;
        const shadowType = elDiv.getAttribute && elDiv.getAttribute('data-shadow-type');
        if (shadowType && shadowType !== 'none') return true;
        const shadowColor = elDiv.getAttribute && elDiv.getAttribute('data-shadow-color');
        const shadowBlur = parseFloat((elDiv.getAttribute && elDiv.getAttribute('data-shadow-blur')) || '0');
        const shadowOx = parseFloat((elDiv.getAttribute && elDiv.getAttribute('data-shadow-x')) || '0');
        const shadowOy = parseFloat((elDiv.getAttribute && elDiv.getAttribute('data-shadow-y')) || '0');
        if (shadowColor && (shadowBlur > 0 || shadowOx !== 0 || shadowOy !== 0)) return true;
        return false;
    }

    function stripEditorArtifacts(pageWrapper) {
        const artifactSelectors = [
            '.resize-handle',
            '.rotate-handle',
            '.rotate-stick',
            '.element-quick-actions',
            '.selection-box',
            '.selected-overlay',
            '#selection-overlay-container',
            '.text-overflow-indicator',
            '.overflow-indicator',
            '.column-guide-overlay',
            '.op-col-guides',
            '.op-wrap-points-overlay',
            '.op-wrap-edit-bar',
            '.op-wrap-menu',
            '.op-toc-update-badge',
            '.pb-drag-handle',
            '#pb-float-toolbar',
            '.margin-guides',
            '.emoji-skin-tone-actions',
            '.text-link-indicator',
            '.link-badge',
            '.no-print'
        ].join(', ');

        pageWrapper.querySelectorAll(artifactSelectors).forEach((node) => node.remove());

        // Hide untouched default placeholder prompts without touching user-edited content
        pageWrapper.querySelectorAll('[data-placeholder-default="true"]').forEach((node) => {
            const rawText = (node.textContent || '').replace(/\u200B/g, '').trim();
            const defaultPrompt = (node.getAttribute('data-placeholder-text') || '').trim();
            if (!rawText || !defaultPrompt || rawText === defaultPrompt) {
                node.innerHTML = '';
            }
            node.removeAttribute('data-placeholder-default');
        });

        // Strip editing attributes, selection classes, and focus outlines
        pageWrapper.querySelectorAll('.pub-element, .element-content, [contenteditable], .text-content, .shape-text').forEach((node) => {
            node.removeAttribute('contenteditable');
            node.removeAttribute('spellcheck');
            node.removeAttribute('tabindex');
            node.classList.remove('selected', 'multi-selected', 'editing', 'is-editing', 'active-text-box', 'is-dragging', 'is-resizing');
            if (node.style) {
                node.style.outline = 'none';
                node.style.caretColor = 'transparent';
            }
        });

        // Normalize hyperlinks so native browser PDF export emits crisp clickable /Link annotations
        pageWrapper.querySelectorAll('a[href]').forEach((anchor) => {
            const href = (anchor.getAttribute('href') || '').trim();
            if (!href) return;
            anchor.setAttribute('href', href);
            anchor.removeAttribute('contenteditable');
        });
    }

    function protectExplicitLineHeights(pageWrapper) {
        // Protects explicit text line-heights even if fallback style.css @media print loads on file://
        pageWrapper.querySelectorAll('[style*="line-height"]').forEach((node) => {
            const lh = node.style && node.style.lineHeight;
            if (lh && lh !== 'normal' && lh !== 'inherit' && lh !== 'initial') {
                node.style.setProperty('line-height', lh, 'important');
            }
        });
    }

    function buildRootCssVariablesBlock() {
        const lines = [];
        try {
            const rootStyle = window.getComputedStyle(document.documentElement);
            for (let i = 0; i < rootStyle.length; i++) {
                const prop = rootStyle[i];
                if (prop && prop.startsWith('--')) {
                    const val = rootStyle.getPropertyValue(prop);
                    if (val && val.trim()) {
                        lines.push(`  ${prop}: ${val.trim()};`);
                    }
                }
            }
        } catch (_) {}
        return lines.length ? `:root {\n${lines.join('\n')}\n}` : '';
    }

    function buildHydratedStylesHeadHtml() {
        const parts = [];
        const seenLinks = new Set();
        let inlinedAnyLocalSheet = false;

        try {
            const sheets = Array.from(document.styleSheets || []);
            for (const sheet of sheets) {
                const href = sheet.href || '';
                const isExternal = href && !href.startsWith(window.location.origin);

                if (isExternal) {
                    if (!seenLinks.has(href)) {
                        seenLinks.add(href);
                        parts.push(`<link rel="stylesheet" href="${escapeHtml(href)}">`);
                    }
                    continue;
                }

                // Try extracting same-origin rules so we can strip legacy #op-print-spooler / line-height print traps
                try {
                    const rules = sheet.cssRules;
                    if (rules && rules.length > 0) {
                        const safeRules = [];
                        for (let r = 0; r < rules.length; r++) {
                            const rule = rules[r];
                            const text = rule.cssText || '';
                            if (typeof CSSMediaRule !== 'undefined' && rule instanceof CSSMediaRule) {
                                const mediaText = (rule.media && rule.media.mediaText) ? rule.media.mediaText.toLowerCase() : '';
                                if (mediaText.includes('print')) {
                                    // Filter out legacy spooler-only hide rules and global line-height overrides
                                    if (text.includes('#op-print-spooler') ||
                                        text.includes('line-height: normal !important') ||
                                        text.includes('body > :not(#op-print-spooler)')) {
                                        continue;
                                    }
                                }
                            }
                            safeRules.push(text);
                        }
                        if (safeRules.length > 0) {
                            parts.push(`<style data-op-vector-sheet="${escapeHtml(href || 'inline')}">\n${safeRules.join('\n')}\n</style>`);
                            inlinedAnyLocalSheet = true;
                        }
                        continue;
                    }
                } catch (_) {
                    // SecurityError on file:// or opaque sheets: fall back to <link>
                }

                if (href && !seenLinks.has(href)) {
                    seenLinks.add(href);
                    parts.push(`<link rel="stylesheet" href="${escapeHtml(href)}">`);
                }
            }
        } catch (_) {}

        // Guarantee Google Fonts & local stylesheets are present if sheet enumeration missed any
        document.querySelectorAll('link[rel="stylesheet"]').forEach((linkEl) => {
            const href = linkEl.href;
            if (!href || seenLinks.has(href)) return;
            if (inlinedAnyLocalSheet && href.startsWith(window.location.origin) && /style\.css|rtl\.css/i.test(href)) {
                return;
            }
            seenLinks.add(href);
            parts.push(`<link rel="stylesheet" href="${escapeHtml(href)}">`);
        });

        // Include Variable Fonts & custom uploaded Base64 @font-face definitions
        try {
            if (window.VariableFontsEngine && typeof window.VariableFontsEngine.buildExportFontHeadHTML === 'function') {
                const vfHead = window.VariableFontsEngine.buildExportFontHeadHTML(true);
                if (vfHead) parts.push(vfHead);
            }
        } catch (_) {}

        return parts.join('\n');
    }

    function showVectorProgressModal(totalPages) {
        if (typeof DialogSystem === 'undefined') return;
        const title = t('Preparing Vector PDF...');
        const initialStatus = t(`Preparing Vector PDF Page 1 of ${totalPages}...`);
        DialogSystem.show(title, `
            <div style="text-align:center; padding: 18px 10px; width: 380px; max-width: 90vw; margin: 0 auto; box-sizing: border-box;">
                <div style="margin-bottom: 14px; font-size: 34px; color: var(--ui-theme-color, #007670);">
                    <i class="fas fa-file-pdf"></i>
                </div>
                <p id="op-vpdf-status" style="margin: 0 0 16px; font-size: 15px; color: var(--ui-text, #111); font-weight: 500;">${escapeHtml(initialStatus)}</p>
                <div style="width: 100%; height: 14px; border: 2px solid var(--ui-theme-dark, #005b57); border-radius: 999px; padding: 2px; background: transparent; overflow: hidden; box-sizing: border-box;">
                    <div id="op-vpdf-progress" style="width: 5%; height: 100%; background: var(--ui-theme-color, #007670); border-radius: 999px; transition: width 0.25s ease;"></div>
                </div>
            </div>
            <style>
                #custom-dialog-box:has(#op-vpdf-status) { width: 420px !important; max-width: 92vw !important; }
                #custom-dialog-box:has(#op-vpdf-status) #custom-dialog-confirm,
                #custom-dialog-box:has(#op-vpdf-status) #custom-dialog-cancel { display: none !important; }
            </style>
        `, null, true);
    }

    window.exportVectorPDF = async function(options = {}) {
        if (_vectorExportRunning) return;
        if (typeof state === 'undefined' || !state.pages || state.pages.length === 0) return;

        _vectorExportRunning = true;
        const qualityMode = (options && options.quality === 'email') ? 'email' : 'print';
        const targetDpi = (qualityMode === 'email') ? 150 : 384;

        // 1. Capture live edits from current page into state.pages
        if (typeof serializeCurrentPage === 'function' && state.pages[state.currentPageIndex]) {
            state.pages[state.currentPageIndex] = serializeCurrentPage();
        }

        // 2. Respect Spreads Mode & Cover Page Solo
        let pagesToPrint = state.pages;
        if (state.isSpreadMode && typeof window.buildSpreadExportPages === 'function') {
            pagesToPrint = window.buildSpreadExportPages(
                state.pages,
                !!state.hasMasterPage,
                state.coverPageAlone !== false
            );
        }

        const skipMasterIdx0 = !!(state.hasMasterPage && pagesToPrint === state.pages && pagesToPrint.length > 1);
        const printableEntries = [];
        for (let i = 0; i < pagesToPrint.length; i++) {
            if (skipMasterIdx0 && i === 0) continue;
            printableEntries.push({ page: pagesToPrint[i], origIdx: i });
        }
        if (printableEntries.length === 0) {
            _vectorExportRunning = false;
            return;
        }

        showVectorProgressModal(printableEntries.length);

        const stagingArea = document.createElement('div');
        stagingArea.id = 'op-vector-pdf-staging';
        stagingArea.style.cssText = 'position: fixed; top: 0; left: 0; z-index: -100; opacity: 0.01; pointer-events: none; overflow: visible;';
        document.body.appendChild(stagingArea);

        const activeBlobUrls = [];
        const revokeBlobUrls = () => {
            while (activeBlobUrls.length) {
                const u = activeBlobUrls.pop();
                try { URL.revokeObjectURL(u); } catch (_) {}
            }
        };

        try {
            const statusEl = document.getElementById('op-vpdf-status');
            const progressEl = document.getElementById('op-vpdf-progress');
            const livePaper = document.getElementById('paper');

            let liveBorderHtml = '';
            if (livePaper) {
                const liveBorder = livePaper.querySelector('[data-is-border="true"], #native-blueprint-border, #native-border-art-border');
                if (liveBorder) liveBorderHtml = liveBorder.outerHTML;
            }

            let masterThemeSettings = null;
            if (livePaper && livePaper.getAttribute('data-theme-saved') === 'true') {
                masterThemeSettings = {
                    saved: true,
                    id: livePaper.getAttribute('data-theme-id') || '',
                    name: livePaper.getAttribute('data-theme-name') || '',
                    type: livePaper.getAttribute('data-theme-type') || 'color',
                    c1: livePaper.getAttribute('data-theme-c1') || '#ffffff',
                    c2: livePaper.getAttribute('data-theme-c2') || '',
                    url: livePaper.getAttribute('data-theme-url') || '',
                    sat: livePaper.getAttribute('data-theme-sat') || '100',
                    bri: livePaper.getAttribute('data-theme-bri') || '100',
                    con: livePaper.getAttribute('data-theme-con') || '100',
                    hue: livePaper.getAttribute('data-theme-hue') || '0',
                    tex: livePaper.getAttribute('data-theme-tex') || '100',
                    size: livePaper.getAttribute('data-theme-size') || '100'
                };
            } else if (state.pages[0] && state.pages[0].themeSettings && state.pages[0].themeSettings.saved) {
                masterThemeSettings = state.pages[0].themeSettings;
            }

            const firstPage = printableEntries[0].page;
            const masterDpi = resolveMasterDpi(firstPage);
            const firstW = parseFloat(firstPage.width) || 794;
            const firstH = parseFloat(firstPage.height) || 1123;
            const firstDims = resolveSheetInches(firstW, firstH, parseFloat(firstPage.dpi) || masterDpi, !firstPage._isSpreadExportSheet);

            let maxSheetWidthIn = firstDims.wInNum || 8.268;
            const namedPageCssRules = [];
            const builtSheetsHtml = [];
            const totalPrintable = printableEntries.length;

            for (let pIdx = 0; pIdx < totalPrintable; pIdx++) {
                const { page, origIdx } = printableEntries[pIdx];
                if (statusEl) {
                    statusEl.innerText = t(`Preparing Vector PDF Page ${pIdx + 1} of ${totalPrintable}...`);
                }
                if (progressEl) {
                    progressEl.style.width = `${Math.max(6, Math.round((pIdx / totalPrintable) * 90))}%`;
                }
                await new Promise((r) => setTimeout(r, 15));

                const pW = parseFloat(page.width) || 794;
                const pH = parseFloat(page.height) || 1123;
                const pageDpi = parseFloat(page.dpi) || masterDpi || 96;
                const rawScale = targetDpi / pageDpi;
                const bakeScale = (qualityMode === 'email')
                    ? Math.max(0.75, Math.min(2.0, Math.round(rawScale * 10) / 10))
                    : Math.max(1.0, Math.min(4.0, Math.round(rawScale * 10) / 10));

                const sheetDims = resolveSheetInches(pW, pH, pageDpi, !page._isSpreadExportSheet);
                if (sheetDims.wInNum > maxSheetWidthIn) maxSheetWidthIn = sheetDims.wInNum;

                const pageRuleName = `op_vpage_${pIdx + 1}`;
                namedPageCssRules.push(`@page ${pageRuleName} { size: ${sheetDims.wIn}in ${sheetDims.hIn}in; margin: 0; }`);

                const pageWrapper = document.createElement('div');
                pageWrapper.className = 'op-vector-page';
                pageWrapper.style.width = pW + 'px';
                pageWrapper.style.height = pH + 'px';
                pageWrapper.style.position = 'relative';
                pageWrapper.style.overflow = 'hidden';
                pageWrapper.style.direction = 'ltr';
                pageWrapper.style.background = page.background || '#ffffff';
                if (livePaper && window.getComputedStyle) {
                    const liveCs = window.getComputedStyle(livePaper);
                    pageWrapper.style.fontFamily = liveCs.fontFamily || "'Segoe UI', sans-serif";
                    if (liveCs.fontSize) pageWrapper.style.fontSize = liveCs.fontSize;
                    if (liveCs.lineHeight) pageWrapper.style.lineHeight = liveCs.lineHeight;
                    if (liveCs.letterSpacing && liveCs.letterSpacing !== 'normal') pageWrapper.style.letterSpacing = liveCs.letterSpacing;
                } else {
                    pageWrapper.style.fontFamily = "'Segoe UI', sans-serif";
                }

                // Theme Background (baked cleanly; downsampled to 150 DPI JPEG in Email-Friendly mode)
                let currentTheme = null;
                if (page.themeSettings && page.themeSettings.saved) {
                    currentTheme = page.themeSettings;
                } else if (masterThemeSettings && masterThemeSettings.saved) {
                    currentTheme = masterThemeSettings;
                }

                if (currentTheme && !page.ignoreBackground) {
                    let bakedBgUrl = null;
                    if (typeof window.bakeThemeBackgroundForPrint === 'function') {
                        try {
                            bakedBgUrl = await window.bakeThemeBackgroundForPrint(currentTheme, pW, pH);
                        } catch (_) {}
                    }
                    if (bakedBgUrl) {
                        if (qualityMode === 'email') {
                            bakedBgUrl = await reencodeImageSrcForQuality(
                                bakedBgUrl,
                                pW * bakeScale,
                                pH * bakeScale,
                                'email',
                                true,
                                activeBlobUrls
                            );
                        }
                        pageWrapper.insertAdjacentHTML('afterbegin', `
                            <div class="op-theme-container op-theme-baked-wrap" style="position:absolute; top:0; left:0; width:${pW}px; height:${pH}px; pointer-events:none; z-index:-10;">
                                <img class="op-theme-baked-bg" src="${escapeHtml(bakedBgUrl)}" style="position:absolute; top:0; left:0; width:100%; height:100%; object-fit:fill; display:block; border:none; outline:none; margin:0; padding:0; -webkit-print-color-adjust:exact !important; print-color-adjust:exact !important;">
                            </div>
                        `);
                    } else if (currentTheme.type === 'gradient' && currentTheme.c1 && currentTheme.c2) {
                        pageWrapper.style.background = `linear-gradient(135deg, ${currentTheme.c1}, ${currentTheme.c2})`;
                    } else if (currentTheme.c1) {
                        pageWrapper.style.background = currentTheme.c1;
                    }
                }

                // Gather page + Master Page elements
                let elementsToRender = Array.isArray(page.elements) ? page.elements.slice() : [];
                let renderHeader = page.header || '';
                let renderFooter = page.footer || '';
                if (state.hasMasterPage && origIdx > 0 && pagesToPrint === state.pages && state.pages[0] && !page.ignoreMasterPage) {
                    if (Array.isArray(state.pages[0].elements)) {
                        elementsToRender = state.pages[0].elements.concat(elementsToRender);
                    }
                    renderHeader = state.pages[0].header || '';
                    renderFooter = state.pages[0].footer || '';
                }

                // Strip raw unbaked theme containers so they never occlude baked background
                elementsToRender = elementsToRender.filter(
                    (el) => !(el && el.innerHTML && (el.innerHTML.includes('op-theme-container') || el.innerHTML.includes('op-theme-bg')))
                );

                for (let elIdx = 0; elIdx < elementsToRender.length; elIdx++) {
                    const el = elementsToRender[elIdx];
                    if (!el) continue;

                    const elDiv = document.createElement('div');
                    elDiv.className = 'pub-element';
                    if (el.id) elDiv.id = el.id;
                    if (el.type) elDiv.setAttribute('data-type', el.type);
                    if (el.type === 'advertisement') elDiv.classList.add('has-advertisement');
                    if (el.filterAttributes) {
                        for (const [attrName, attrVal] of Object.entries(el.filterAttributes)) {
                            elDiv.setAttribute(attrName, attrVal);
                        }
                    }
                    if (el.arrowStyle) elDiv.setAttribute('data-arrow-style', el.arrowStyle);
                    if (el.arrowHead) {
                        elDiv.setAttribute('data-arrow-head', el.arrowHead);
                        elDiv.setAttribute('data-arrow-head-px', el.arrowHead);
                        elDiv.setAttribute('data-arrow-head-length', el.arrowHead);
                    }
                    if (el.arrowStrokeWidth) elDiv.setAttribute('data-arrow-stroke-width', el.arrowStrokeWidth);

                    elDiv.style.position = 'absolute';
                    elDiv.style.left = el.left;
                    elDiv.style.top = el.top;
                    elDiv.style.width = el.width;
                    elDiv.style.height = el.height;
                    elDiv.style.zIndex = el.zIndex;
                    elDiv.style.transform = el.transform || 'none';

                    if (el.imgSrc) {
                        elDiv.style.overflow = 'visible';
                        const displayW = resolveDimPx(el.width, pW, resolveDimPx(el.imgStyle && el.imgStyle.width, pW, 400));
                        const displayH = resolveDimPx(el.height, pH, resolveDimPx(el.imgStyle && el.imgStyle.height, pH, 400));
                        const rawSrc = el.imgSrc;
                        const isSvgImage = !!(el.type === 'emoji' || /^data:image\/svg\+xml/i.test(rawSrc) || /\.svg(\?|#|$)/i.test(rawSrc));
                        let finalSrc = shouldProxyExternalUrl(rawSrc) ? toCorsSafeUrl(rawSrc) : rawSrc;

                        const savedImgStyle = { ...(el.imgStyle || {}) };
                        const shapeClipPath = getShapeClipPathForEl(el, page, livePaper);

                        let currentFilter = '';
                        let currentOpacity = '1';
                        if (savedImgStyle.opacity !== undefined && savedImgStyle.opacity !== '' && savedImgStyle.opacity !== null) {
                            currentOpacity = String(savedImgStyle.opacity);
                        }
                        if (savedImgStyle.filter) currentFilter = savedImgStyle.filter;
                        if (!currentFilter && el.filter) currentFilter = el.filter;
                        if (!currentFilter && el.contentCssText) {
                            const fm = el.contentCssText.match(/filter:\s*([^;]+)/i);
                            if (fm) currentFilter = fm[1].trim();
                        }
                        if (!currentFilter && el.innerHTML) {
                            const fm = el.innerHTML.match(/filter:\s*([^;"]+)/i);
                            if (fm) currentFilter = fm[1].trim();
                        }
                        currentFilter = (currentFilter || '').replace(/\bnone\b/g, '').trim();

                        if (!savedImgStyle.objectFit && el.objectFit) {
                            savedImgStyle.objectFit = el.objectFit;
                        }

                        const hasOpacityChange = (currentOpacity !== '' && currentOpacity !== '1' && !isNaN(parseFloat(currentOpacity)) && parseFloat(currentOpacity) < 0.999);
                        const isCropped = !isDefaultFillLayout(savedImgStyle);
                        const hasFilter = !!(currentFilter && currentFilter !== 'none');
                        const hasObjectFit = !!(savedImgStyle.objectFit && savedImgStyle.objectFit !== 'fill');
                        const needsBake = !!(isCropped || shapeClipPath || hasFilter || hasOpacityChange || (hasObjectFit && !isSvgImage));

                        const cropDiv = document.createElement('div');
                        cropDiv.style.width = '100%';
                        cropDiv.style.height = '100%';
                        cropDiv.style.position = 'relative';
                        const sX = el.scaleX || '1';
                        const sY = el.scaleY || '1';
                        cropDiv.style.transform = `scale(${sX}, ${sY})`;
                        cropDiv.style.transformOrigin = 'center center';

                        const img = document.createElement('img');
                        if (shouldProxyExternalUrl(finalSrc) || finalSrc.includes('wsrv.nl')) {
                            img.crossOrigin = 'anonymous';
                        }
                        Object.assign(img.style, savedImgStyle);
                        img.style.clipPath = 'none';
                        img.style.webkitClipPath = 'none';
                        img.style.display = 'block';

                        if (needsBake && typeof window.bakeImageForPrint === 'function') {
                            try {
                                const baked = await window.bakeImageForPrint(finalSrc, displayW, displayH, {
                                    filter: currentFilter,
                                    opacity: currentOpacity,
                                    clipPath: shapeClipPath,
                                    imgStyle: savedImgStyle,
                                    targetScale: bakeScale
                                });
                                let bakedSrc = typeof baked === 'string' ? baked : (baked && baked.src);
                                if (bakedSrc) {
                                    if (qualityMode === 'email') {
                                        const padExtraW = (baked && baked.padW && baked.scale) ? (baked.padW / baked.scale) : 0;
                                        const padExtraH = (baked && baked.padH && baked.scale) ? (baked.padH / baked.scale) : 0;
                                        bakedSrc = await reencodeImageSrcForQuality(
                                            bakedSrc,
                                            (displayW + padExtraW) * bakeScale,
                                            (displayH + padExtraH) * bakeScale,
                                            'email',
                                            false,
                                            activeBlobUrls
                                        );
                                    }
                                    await loadImageSafe(img, bakedSrc, 6000);
                                    if (baked && baked.padW) {
                                        const bScale = baked.scale || 2;
                                        img.style.position = 'absolute';
                                        img.style.left = '0px';
                                        img.style.top = '0px';
                                        img.style.width = `calc(100% + ${baked.padW / bScale}px)`;
                                        img.style.height = `calc(100% + ${baked.padH / bScale}px)`;
                                        img.style.marginLeft = `-${baked.padX / bScale}px`;
                                        img.style.marginTop = `-${baked.padY / bScale}px`;
                                        img.style.maxWidth = 'none';
                                        img.style.maxHeight = 'none';
                                        cropDiv.style.overflow = 'visible';
                                    } else {
                                        img.style.position = 'absolute';
                                        img.style.left = '0px';
                                        img.style.top = '0px';
                                        img.style.width = '100%';
                                        img.style.height = '100%';
                                        img.style.maxWidth = 'none';
                                        img.style.maxHeight = 'none';
                                        img.style.objectFit = 'fill';
                                        cropDiv.style.overflow = (isCropped || shapeClipPath) ? 'hidden' : 'visible';
                                    }
                                    img.style.filter = 'none';
                                    img.style.opacity = '1';
                                    cropDiv.style.clipPath = 'none';
                                    cropDiv.style.webkitClipPath = 'none';
                                }
                            } catch (_) {
                                await loadImageSafe(img, rawSrc, 5000);
                                if (shapeClipPath) {
                                    cropDiv.style.clipPath = shapeClipPath;
                                    cropDiv.style.webkitClipPath = shapeClipPath;
                                    cropDiv.style.overflow = 'hidden';
                                }
                                img.style.filter = currentFilter || 'none';
                                img.style.opacity = hasOpacityChange ? currentOpacity : '1';
                            }
                        } else {
                            let directSrc = rawSrc;
                            if (qualityMode === 'email' && !isSvgImage) {
                                directSrc = await reencodeImageSrcForQuality(
                                    finalSrc,
                                    displayW * bakeScale,
                                    displayH * bakeScale,
                                    'email',
                                    false,
                                    activeBlobUrls
                                );
                            }
                            const loaded = await loadImageSafe(img, directSrc, 6000);
                            if (!loaded && directSrc !== rawSrc) {
                                await loadImageSafe(img, rawSrc, 5000);
                            }
                            img.style.position = 'absolute';
                            img.style.left = savedImgStyle.left || '0px';
                            img.style.top = savedImgStyle.top || '0px';
                            img.style.width = savedImgStyle.width || '100%';
                            img.style.height = savedImgStyle.height || '100%';
                            img.style.objectFit = savedImgStyle.objectFit || 'fill';
                            img.style.objectPosition = savedImgStyle.objectPosition || '50% 50%';
                            if (savedImgStyle.border && savedImgStyle.border !== 'none') {
                                img.style.border = savedImgStyle.border;
                                img.style.boxSizing = savedImgStyle.boxSizing || 'border-box';
                            } else if (savedImgStyle.boxSizing) {
                                img.style.boxSizing = savedImgStyle.boxSizing;
                            }
                            const directBorderRadius = savedImgStyle.borderRadius || el.borderRadius || (el.filterAttributes && el.filterAttributes['data-rounded-corners']) || '';
                            if (directBorderRadius && directBorderRadius !== 'none' && directBorderRadius !== '0px') {
                                img.style.borderRadius = directBorderRadius;
                            }
                            img.style.opacity = '1';
                            cropDiv.style.overflow = 'visible';
                        }

                        cropDiv.appendChild(img);

                        let frameDiv = null;
                        const frameAttr = el.pictureFrame || (el.filterAttributes && el.filterAttributes['data-picture-frame']) || null;
                        if (frameAttr && window.PictureFrameEngine && typeof window.PictureFrameEngine.generateFrameSVG === 'function') {
                            const frameParts = frameAttr.split(':');
                            const fId = frameParts[0] || 'oak_wood';
                            const fWidth = parseInt(frameParts[1], 10) || 24;
                            const mId = frameParts[2] || 'none';
                            const mWidth = parseInt(frameParts[3], 10) || 0;
                            const fShadow = frameParts[4] === '1';
                            const numW = parseFloat(el.width) || 300;
                            const numH = parseFloat(el.height) || 200;
                            const totalInset = fWidth + (mId !== 'none' ? mWidth : 0);
                            if ((!savedImgStyle.left || savedImgStyle.left === '0px' || savedImgStyle.left === 0) && totalInset > 0) {
                                img.style.left = totalInset + 'px';
                                img.style.top = totalInset + 'px';
                                img.style.width = Math.max(10, numW - 2 * totalInset) + 'px';
                                img.style.height = Math.max(10, numH - 2 * totalInset) + 'px';
                                img.style.position = 'absolute';
                            }
                            frameDiv = document.createElement('div');
                            frameDiv.className = 'element-picture-frame';
                            frameDiv.style.cssText = 'position:absolute; inset:0; pointer-events:none; z-index:10; overflow:visible;';
                            frameDiv.innerHTML = window.PictureFrameEngine.generateFrameSVG(fId, numW, numH, fWidth, mId, mWidth, fShadow);
                        }

                        let contentDiv;
                        if (typeof window.createPrintImageContentBox === 'function') {
                            contentDiv = window.createPrintImageContentBox(el, elDiv, img, {
                                childContainer: cropDiv,
                                frameDiv: frameDiv,
                                filterStr: currentFilter,
                                clipPath: shapeClipPath,
                                hasScaleTransform: true
                            });
                        } else {
                            contentDiv = document.createElement('div');
                            contentDiv.className = 'element-content';
                            contentDiv.style.cssText = 'width:100%; height:100%; position:relative; box-sizing:border-box;';
                            contentDiv.appendChild(cropDiv);
                            if (frameDiv) contentDiv.appendChild(frameDiv);
                        }
                        elDiv.appendChild(contentDiv);
                    } else if (el.clipPath) {
                        const sX = el.scaleX || '1';
                        const sY = el.scaleY || '1';
                        const shapeInnerDiv = document.createElement('div');
                        shapeInnerDiv.style.cssText = `width:100%; height:100%; background:${el.bg}; clip-path:${el.clipPath}; -webkit-clip-path:${el.clipPath}; transform: scale(${sX}, ${sY}); transform-origin: center center;`;
                        const contentDiv = document.createElement('div');
                        contentDiv.className = 'element-content';
                        contentDiv.style.cssText = 'width:100%; height:100%; position:relative; box-sizing:border-box;';
                        contentDiv.appendChild(shapeInnerDiv);
                        elDiv.appendChild(contentDiv);
                    } else {
                        const sX = el.scaleX || '1';
                        const sY = el.scaleY || '1';
                        let cleanHTML = String(el.innerHTML || '').replace(/contenteditable="true"/gi, '');
                        cleanHTML = rewriteSvgIdsLocal(cleanHTML, `_opvpdf_${pIdx}_${elIdx}`);

                        let css = el.contentCssText || `transform: scale(${sX}, ${sY}); width:100%; height:100%; transform-origin: center center; outline: none; border: none;`;
                        css = css.replace(/transform-style:\s*preserve-3d;?/gi, '').replace(/backface-visibility:\s*hidden;?/gi, '');
                        if (!/(?:^|;)\s*width\s*:/i.test(css)) css += '; width:100%';
                        if (!/(?:^|;)\s*height\s*:/i.test(css)) css += '; height:100%';

                        elDiv.style.overflow = 'visible';
                        elDiv.innerHTML = `<div class="element-content" style="${css}; position: relative; z-index: 1;">${cleanHTML}</div>`;
                    }

                    pageWrapper.appendChild(elDiv);
                }

                // Page borders (BorderArt & Blueprint)
                if (origIdx === state.currentPageIndex && liveBorderHtml && !pageWrapper.querySelector('#native-border-art-border, [data-is-border="true"]')) {
                    pageWrapper.insertAdjacentHTML('beforeend', liveBorderHtml);
                }
                if (typeof window.createPrintPageBorderNodes === 'function') {
                    const borderNodes = window.createPrintPageBorderNodes(page, origIdx, pagesToPrint, pW, pH);
                    borderNodes.forEach((bn) => {
                        if (bn.id === 'native-border-art-border' && pageWrapper.querySelector('#native-border-art-border, .border-art-wrapper')) return;
                        if (bn.classList && bn.classList.contains('page-border-container') && pageWrapper.querySelector('.page-border-container, #native-blueprint-border')) return;
                        pageWrapper.appendChild(bn);
                    });
                }

                // Headers, Footers & Page Numbers (kept live vector text)
                if (window.MasterHeaderFooterEngine) {
                    const isDocPagesList = (pagesToPrint === state.pages);
                    const metrics = isDocPagesList
                        ? window.MasterHeaderFooterEngine.getDocumentPageMetrics(origIdx)
                        : { isMaster: false, docPageNum: pIdx + 1, totalDocPages: totalPrintable };
                    const hfHtml = window.MasterHeaderFooterEngine.buildExportHeaderFooterHtml(
                        page,
                        isDocPagesList ? origIdx : -1,
                        metrics.docPageNum,
                        metrics.totalDocPages
                    );
                    if (hfHtml) pageWrapper.insertAdjacentHTML('beforeend', hfHtml);
                    window.MasterHeaderFooterEngine.resolvePageNumberTokensInContainer(pageWrapper, metrics.docPageNum, metrics.totalDocPages);
                } else if (state.headersVisible) {
                    if (renderHeader) pageWrapper.insertAdjacentHTML('beforeend', `<div class="page-header visible" style="pointer-events:none; z-index:0;">${renderHeader}</div>`);
                    if (renderFooter) pageWrapper.insertAdjacentHTML('beforeend', `<div class="page-footer visible" style="pointer-events:none; z-index:0;">${renderFooter}</div>`);
                }

                // Watermarks
                if (window.WatermarkEngine) {
                    const wmConfig = (typeof window.WatermarkEngine.getWatermarkForPage === 'function')
                        ? window.WatermarkEngine.getWatermarkForPage(origIdx, pagesToPrint.length, page)
                        : ((state.watermark && window.WatermarkEngine.shouldApplyToPage(state.watermark, origIdx, pagesToPrint.length)) ? state.watermark : null);
                    if (wmConfig) {
                        const wmDiv = document.createElement('div');
                        wmDiv.className = 'op-print-watermark';
                        const z = (wmConfig.layer === 'front') ? 2400 : 0;
                        wmDiv.style.cssText = `position:absolute; inset:0; pointer-events:none; z-index:${z}; overflow:hidden;`;
                        wmDiv.innerHTML = window.WatermarkEngine.generateWatermarkHTML(wmConfig, pW, pH, false);
                        pageWrapper.appendChild(wmDiv);
                    }
                }

                stagingArea.appendChild(pageWrapper);

                // Re-apply multi-column CSS and explicit full-height column dividers (empty and populated)
                // before stripping editing attributes, without side effects on live #paper UI/history.
                if (window.TextColumnsEngine && typeof window.TextColumnsEngine.syncDividersInContainer === 'function') {
                    try {
                        window.TextColumnsEngine.syncDividersInContainer(pageWrapper);
                    } catch (_) {}
                }
                if (window.TextWrapEngine && typeof window.TextWrapEngine.refreshPageTextWrap === 'function') {
                    try {
                        window.TextWrapEngine.refreshPageTextWrap(pageWrapper);
                    } catch (_) {}
                }

                // Strip editor-only handles, guides, overlays, and editing attributes
                stripEditorArtifacts(pageWrapper);

                // Selectively pre-bake ONLY non-text graphic elements that need high-DPI raster fidelity
                const graphicScale = (qualityMode === 'email')
                    ? Math.max(1.5, Math.min(2.0, bakeScale))
                    : Math.max(2.0, Math.min(4.0, bakeScale));

                // A. Legacy WordArt (pure decorative graphic)
                const waNodes = Array.from(new Set(
                    Array.from(pageWrapper.querySelectorAll('.wa-wrapper, .wa-text'))
                        .map((n) => n.closest('.pub-element') || n.closest('.element-content') || n)
                )).filter((n) => n && n.querySelector && n.querySelector('.wa-text') && !n.querySelector('img.wa-baked-img'));
                if (waNodes.length > 0 && typeof window.bakeLegacyWordArtForPrint === 'function') {
                    for (const waEl of waNodes) {
                        try {
                            await window.bakeLegacyWordArtForPrint(waEl, graphicScale);
                        } catch (_) {}
                    }
                }

                // B. Smart Arrows (preserve live text if present; bake pure graphic arrows for zero-bleed caps/shadows)
                const arrowEls = Array.from(pageWrapper.querySelectorAll('.pub-element[data-type="smart-arrow"], .pub-element[data-arrow-style]'));
                if (arrowEls.length > 0 && typeof window.bakeSmartArrowForPrint === 'function') {
                    for (const arrowEl of arrowEls) {
                        try {
                            if (hasLiveSelectableTextOrLink(arrowEl)) continue;
                            window.bakeSmartArrowForPrint(arrowEl, graphicScale);
                        } catch (_) {}
                    }
                }

                // C. Parametric AutoShapes:
                //    - Clean inline <svg> without drop-shadow stays 100% live vector SVG.
                //    - Shadowed AutoShapes bake ONLY their SVG layer (z-index: 0) via bakeAutoShapeForPrint,
                //      leaving .shape-text and any <a href> links as live selectable DOM right above (z-index: 2).
                const autoShapeEls = Array.from(pageWrapper.querySelectorAll('.pub-element[data-shape-id]'));
                if (autoShapeEls.length > 0 && typeof window.bakeAutoShapeForPrint === 'function') {
                    for (const shapeEl of autoShapeEls) {
                        try {
                            if (!elementNeedsSvgShadowBake(shapeEl)) continue;
                            await window.bakeAutoShapeForPrint(shapeEl, graphicScale);
                            const shapeText = shapeEl.querySelector('.shape-text');
                            if (shapeText) {
                                shapeText.style.zIndex = '2';
                            }
                        } catch (_) {}
                    }
                }

                // D. Vector Advertisements (only bake pure graphic badges without live text/links outside SVG)
                const adEls = Array.from(pageWrapper.querySelectorAll('.pub-element.has-advertisement, .pub-element[data-type="advertisement"], .pub-element[data-ad-preset]'));
                if (adEls.length > 0 && typeof window.prepareAdvertisementsForPrint === 'function') {
                    const hasAnyAdWithLiveText = adEls.some((ad) => hasLiveSelectableTextOrLink(ad));
                    if (!hasAnyAdWithLiveText) {
                        try {
                            await window.prepareAdvertisementsForPrint(pageWrapper, graphicScale);
                        } catch (_) {}
                    }
                }

                // Protect explicit text line-heights against fallback stylesheet print rules
                protectExplicitLineHeights(pageWrapper);

                // Compute exact physical scale from canvas px to physical sheet inches (96 CSS px = 1 inch)
                const targetCssW = sheetDims.wInNum * 96;
                const targetCssH = sheetDims.hInNum * 96;
                const scaleX = targetCssW / pW;
                const scaleY = targetCssH / pH;
                const needsScaleTransform = (Math.abs(scaleX - 1) > 0.001 || Math.abs(scaleY - 1) > 0.001);

                pageWrapper.style.position = 'absolute';
                pageWrapper.style.top = '0';
                pageWrapper.style.left = '0';
                if (needsScaleTransform) {
                    pageWrapper.style.transformOrigin = 'top left';
                    pageWrapper.style.transform = `scale(${scaleX.toFixed(6)}, ${scaleY.toFixed(6)})`;
                }

                builtSheetsHtml.push(
                    `<div class="op-vpage-sheet" style="page: ${pageRuleName}; width: ${sheetDims.wIn}in; height: ${sheetDims.hIn}in;">${pageWrapper.outerHTML}</div>`
                );

                stagingArea.innerHTML = '';
            }

            if (progressEl) progressEl.style.width = '100%';
            if (statusEl) statusEl.innerText = t('Opening Print Dialog...');

            // Remove offscreen staging DOM before opening iframe
            stagingArea.remove();

            // 3. Hydrate Isolated Print Iframe (visibility: hidden, NEVER display: none)
            document.querySelectorAll('.op-vector-print-frame').forEach((f) => f.remove());
            const printIframe = document.createElement('iframe');
            printIframe.className = 'op-print-frame op-vector-print-frame';
            printIframe.style.cssText = `
                position: fixed;
                top: 0;
                left: 0;
                width: ${maxSheetWidthIn.toFixed(3)}in;
                height: 100vh;
                visibility: hidden;
                pointer-events: none;
                border: none;
                z-index: -9999;
            `;
            document.body.appendChild(printIframe);

            const resolveCleanPrintDocumentTitle = () => {
                const titleEl = document.getElementById('doc-title');
                const inputEl = document.getElementById('doc-title-input');
                let raw = (titleEl && (titleEl.textContent || titleEl.innerText)) || '';
                if (!String(raw).trim() && inputEl && typeof inputEl.value === 'string') {
                    raw = inputEl.value;
                }
                const getDefaultTitle = () => {
                    try {
                        if (window.OPI18n && typeof window.OPI18n.getDefaultDocumentTitle === 'function') {
                            const locDef = window.OPI18n.getDefaultDocumentTitle(1);
                            if (locDef && String(locDef).trim()) return String(locDef).trim();
                        }
                    } catch (_) {}
                    return 'Publication1';
                };
                if (!String(raw).trim()) raw = getDefaultTitle();
                let cleaned = String(raw)
                    .replace(/[\x00-\x1F\x7F]+/g, ' ')
                    .replace(/[\r\n\t]+/g, ' ')
                    .replace(/\s+/g, ' ')
                    .trim();
                cleaned = cleaned.replace(/(?:\s*\(unsaved\)|\s*\*+)+$/i, '').trim();
                cleaned = cleaned.replace(/\.(?:opub|json)$/i, '').trim();
                cleaned = cleaned.replace(/(?:\s*\(unsaved\)|\s*\*+)+$/i, '').trim();
                cleaned = cleaned.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').replace(/[. ]+$/, '').trim();
                return cleaned || getDefaultTitle();
            };

            const docTitle = resolveCleanPrintDocumentTitle();
            const rootVarsCss = buildRootCssVariablesBlock();
            const hydratedHeadStyles = buildHydratedStylesHeadHtml();

            const iframeDoc = printIframe.contentWindow.document;
            iframeDoc.open();
            iframeDoc.write(`<!DOCTYPE html>
<html lang="${escapeHtml(document.documentElement.lang || 'en')}" dir="ltr">
<head>
    <meta charset="UTF-8">
    <base href="${escapeHtml(document.baseURI)}">
    <title>${escapeHtml(docTitle)}</title>
    ${hydratedHeadStyles}
    <style id="op-vector-print-overrides">
        ${rootVarsCss}
        @page {
            size: ${firstDims.wIn}in ${firstDims.hIn}in;
            margin: 0;
        }
        ${namedPageCssRules.join('\n        ')}
        * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            box-sizing: border-box;
        }
        html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            width: auto !important;
            height: auto !important;
            overflow: visible !important;
            display: block !important;
            visibility: visible !important;
        }
        body > #op-vector-print-root {
            display: block !important;
            visibility: visible !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
        }
        .op-vpage-sheet {
            position: relative !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: hidden !important;
            background: #ffffff;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            page-break-after: always !important;
            break-after: page !important;
        }
        .op-vpage-sheet:last-child {
            page-break-after: auto !important;
            break-after: auto !important;
        }
        .op-vector-page {
            direction: ltr !important;
            overflow: hidden !important;
            box-shadow: none !important;
        }
        .op-vector-page a,
        .op-vector-page a:visited {
            text-decoration: underline;
        }
        .op-vector-page a::after,
        .op-vector-page a[href]::after {
            content: none !important;
        }
        .op-wrap-spacer {
            visibility: hidden !important;
        }
        .no-print {
            display: none !important;
        }
        @media print {
            html, body {
                display: block !important;
                visibility: visible !important;
                margin: 0 !important;
                padding: 0 !important;
            }
            body > #op-vector-print-root {
                display: block !important;
                visibility: visible !important;
            }
        }
    </style>
</head>
<body>
    <div id="op-vector-print-root">${builtSheetsHtml.join('\n')}</div>
</body>
</html>`);
            iframeDoc.close();

            // Wait for iframe images to decode
            const iframeImgs = Array.from(iframeDoc.querySelectorAll('img'));
            if (iframeImgs.length > 0) {
                await Promise.all(iframeImgs.map((frameImg) => {
                    if (frameImg.complete && frameImg.naturalWidth > 0) return Promise.resolve();
                    return new Promise((res) => {
                        let doneCalled = false;
                        const finish = () => { if (!doneCalled) { doneCalled = true; res(); } };
                        frameImg.addEventListener('load', finish, { once: true });
                        frameImg.addEventListener('error', finish, { once: true });
                        setTimeout(finish, 2500);
                    });
                }));
            }

            // Wait for iframe fonts with a 4000ms timeout guard
            try {
                if (iframeDoc.fonts && iframeDoc.fonts.ready) {
                    await Promise.race([
                        iframeDoc.fonts.ready,
                        new Promise((res) => setTimeout(res, 4000))
                    ]);
                }
            } catch (_) {}

            // Settle two paint frames before invoking native print
            await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));

            if (typeof DialogSystem !== 'undefined') DialogSystem.close();

            const prevParentTitle = document.title;
            let titleRestored = false;
            const restoreParentTitle = () => {
                if (titleRestored) return;
                titleRestored = true;
                try {
                    if (document.title === docTitle) {
                        document.title = prevParentTitle;
                    }
                } catch (_) {}
            };

            let cleanedUp = false;
            const cleanup = () => {
                if (cleanedUp) return;
                cleanedUp = true;
                restoreParentTitle();
                try {
                    if (printIframe.contentWindow) {
                        printIframe.contentWindow.removeEventListener('afterprint', cleanup);
                    }
                    window.removeEventListener('afterprint', cleanup);
                } catch (_) {}
                try { printIframe.remove(); } catch (_) {}
                revokeBlobUrls();
            };

            try {
                if (printIframe.contentWindow) {
                    printIframe.contentWindow.addEventListener('afterprint', cleanup, { once: true });
                }
                window.addEventListener('afterprint', cleanup, { once: true });
            } catch (_) {}

            try {
                iframeDoc.title = docTitle;
                document.title = docTitle;
            } catch (_) {}

            // Always invoke iframe.contentWindow.print() directly so our isolated vector iframe prints
            // (never route through legacy OP_Desktop_API.triggerCustomPrint which targets the main window,
            // and never emit OP_EXPORT_COMPLETE so desktop wrappers do not falsely clear dirty state).
            try {
                printIframe.contentWindow.focus();
                printIframe.contentWindow.print();
            } catch (printErr) {
                restoreParentTitle();
                console.warn('[Vector PDF] Iframe print failed:', printErr);
            }

            setTimeout(cleanup, 5000);
        } catch (err) {
            console.error('[Vector PDF] Export failed:', err);
            revokeBlobUrls();
            if (typeof DialogSystem !== 'undefined') {
                DialogSystem.alert(
                    t('Export Error'),
                    t('Failed to prepare Vector PDF. Please try Standard Print PDF instead.')
                );
            }
        } finally {
            try { if (stagingArea && stagingArea.parentNode) stagingArea.remove(); } catch (_) {}
            _vectorExportRunning = false;
        }
    };
})();
