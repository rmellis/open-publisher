// ==========================================
// OPEN PUBLISHER FILE LOADER (v5.17.0)
// Staged Progress UI, Anti-Blank Delay & Desktop Association Handler
// ==========================================

(function() {
    let _activeLoadSeq = 0;

    function tr(str) {
        return (window.OPI18n && typeof window.OPI18n.t === 'function') ? window.OPI18n.t(str) : str;
    }

    function getLocalizedUntitledTitle() {
        return (window.OPI18n && typeof window.OPI18n.getDefaultDocumentTitle === 'function')
            ? window.OPI18n.getDefaultDocumentTitle(1)
            : 'Publication1';
    }

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    window.clearWrapperPourArtifacts = function(paperEl) {
        if (!paperEl) {
            return { removedPourClass: false, removedCurtain: false, healedChildren: 0 };
        }
        let removedPourClass = false;
        let removedCurtain = false;
        let healedChildren = 0;

        if (paperEl.classList && paperEl.classList.contains('paper-pouring')) {
            paperEl.classList.remove('paper-pouring');
            removedPourClass = true;
        }

        const curtain = paperEl.querySelector('#paper-pour-curtain');
        if (curtain && !window._isPourAnimating) {
            curtain.remove();
            removedCurtain = true;
        }

        Array.from(paperEl.children).forEach((el) => {
            if (!el.classList || !el.classList.contains('pub-element')) return;
            const inlineTransform = el.style.transform || '';
            if (el.style.opacity === '0' && el.style.filter === 'blur(2.5px)' && inlineTransform.includes('translateY(-22px)')) {
                el.style.opacity = '';
                el.style.filter = '';
                el.style.transition = '';
                el.style.transform = inlineTransform.replace(/translateY\(-22px\)\s*/g, '').trim();
                healedChildren++;
            }
        });

        return { removedPourClass, removedCurtain, healedChildren };
    };

    function verifyCanvasRenderedAndVisible(loadSeq, reason, rafRetryCount) {
        if (loadSeq !== _activeLoadSeq) return;
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                if (loadSeq !== _activeLoadSeq) return;
                const viewport = document.getElementById('viewport');
                const paperEl = document.getElementById('paper');
                if (!viewport || !paperEl) return;

                // Deterministic 0x0 viewport guard
                if (viewport.clientWidth === 0 || viewport.clientHeight === 0) {
                    console.info('[OP-ColdStart] Viewport has 0x0 dimensions; waiting via ResizeObserver', { loadSeq, reason });
                    if (window._opColdStartResizeObserver) {
                        try { window._opColdStartResizeObserver.disconnect(); } catch (e) {}
                        window._opColdStartResizeObserver = null;
                    }
                    if (typeof ResizeObserver === 'function') {
                        const ro = new ResizeObserver(() => {
                            if (loadSeq !== _activeLoadSeq) {
                                ro.disconnect();
                                if (window._opColdStartResizeObserver === ro) window._opColdStartResizeObserver = null;
                                return;
                            }
                            if (viewport.clientWidth > 0 && viewport.clientHeight > 0) {
                                ro.disconnect();
                                if (window._opColdStartResizeObserver === ro) window._opColdStartResizeObserver = null;
                                verifyCanvasRenderedAndVisible(loadSeq, 'resize-ready');
                            }
                        });
                        window._opColdStartResizeObserver = ro;
                        ro.observe(viewport);
                    } else if ((rafRetryCount || 0) < 10) {
                        verifyCanvasRenderedAndVisible(loadSeq, 'raf-resize-retry', (rafRetryCount || 0) + 1);
                    }
                    return;
                }

                // Orphaned pour-state guard
                const pourStats = window.clearWrapperPourArtifacts(paperEl);
                if (pourStats.removedPourClass || pourStats.removedCurtain || pourStats.healedChildren > 0) {
                    console.info('[OP-ColdStart] Cleared orphaned wrapper pour state', Object.assign({ loadSeq, reason }, pourStats));
                }

                // Missing DOM self-heal (single-shot per loadSeq)
                const pageIdx = (typeof state !== 'undefined' && typeof state.currentPageIndex === 'number') ? state.currentPageIndex : 0;
                const activePage = (typeof state !== 'undefined' && Array.isArray(state.pages)) ? state.pages[pageIdx] : null;
                const expectedCount = (activePage && Array.isArray(activePage.elements)) ? activePage.elements.length : 0;
                const mountedCount = paperEl.querySelectorAll('.pub-element').length;
                if (expectedCount > 0 && mountedCount === 0 && paperEl._opSelfHealSeq !== loadSeq) {
                    paperEl._opSelfHealSeq = loadSeq;
                    console.info('[OP-ColdStart] Self-heal triggered: re-rendering missing canvas elements', { loadSeq, reason, pageIdx, expectedCount, mountedCount });
                    if (typeof renderPage === 'function') {
                        renderPage(activePage);
                    }
                    window.clearWrapperPourArtifacts(paperEl);
                }

                // Off-screen / uncentered paper guard
                const vpRect = viewport.getBoundingClientRect();
                const paperRect = paperEl.getBoundingClientRect();
                const intersectsX = paperRect.right > vpRect.left + 8 && paperRect.left < vpRect.right - 8;
                const intersectsY = paperRect.bottom > vpRect.top + 8 && paperRect.top < vpRect.bottom - 8;
                if (paperRect.width === 0 || paperRect.height === 0 || !intersectsX || !intersectsY) {
                    console.info('[OP-ColdStart] Re-centering off-screen paper in viewport', {
                        loadSeq,
                        reason,
                        viewportSize: viewport.clientWidth + 'x' + viewport.clientHeight,
                        scrollLeft: viewport.scrollLeft,
                        marginLeft: paperEl.style.marginLeft
                    });
                    if (typeof window.focusPage === 'function') {
                        window.focusPage(pageIdx);
                    }
                    const postVpRect = viewport.getBoundingClientRect();
                    const postPaperRect = paperEl.getBoundingClientRect();
                    const postIntersectsX = postPaperRect.right > postVpRect.left + 8 && postPaperRect.left < postVpRect.right - 8;
                    if (!postIntersectsX && viewport.scrollWidth > viewport.clientWidth) {
                        viewport.scrollLeft = Math.max(0, Math.round((viewport.scrollWidth - viewport.clientWidth) / 2));
                    }
                    if (typeof window.syncRulers === 'function') window.syncRulers();
                    if (typeof window.syncMarginGuideOverlay === 'function') window.syncMarginGuideOverlay();
                }

                console.info('[OP-ColdStart] Canvas verification complete', {
                    reason,
                    loadSeq,
                    pageIdx,
                    expectedElements: expectedCount,
                    mountedElements: paperEl.querySelectorAll('.pub-element').length,
                    viewportSize: `${viewport.clientWidth}x${viewport.clientHeight}`,
                    hasPaperPouring: paperEl.classList.contains('paper-pouring')
                });
            });
        });
    }

    function ensureLoadingModalStyles() {
        if (document.getElementById('op-pub-loading-styles')) return;
        const style = document.createElement('style');
        style.id = 'op-pub-loading-styles';
        style.textContent = `
            #op-pub-loading-overlay {
                position: fixed;
                top: 0;
                left: 0;
                right: 0;
                bottom: 0;
                z-index: 99999999;
                display: flex;
                align-items: center;
                justify-content: center;
                background: rgba(15, 23, 42, 0.55);
                backdrop-filter: blur(8px);
                -webkit-backdrop-filter: blur(8px);
                opacity: 1;
                transition: opacity 0.25s cubic-bezier(0.16, 1, 0.3, 1);
                user-select: none;
                -webkit-user-select: none;
            }
            #op-pub-loading-overlay.fade-out {
                opacity: 0;
                pointer-events: none;
            }
            .op-pub-loading-card {
                background: #ffffff;
                border-radius: 16px;
                box-shadow: 0 25px 60px rgba(0, 0, 0, 0.3), 0 0 0 1px rgba(226, 232, 240, 0.8);
                width: 390px;
                max-width: 90vw;
                padding: 30px 24px 24px;
                text-align: center;
                box-sizing: border-box;
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
                animation: opPubModalPop 0.28s cubic-bezier(0.16, 1, 0.3, 1);
            }
            @keyframes opPubModalPop {
                from { transform: scale(0.92); opacity: 0; }
                to { transform: scale(1); opacity: 1; }
            }
            .op-pub-loading-icon-badge {
                width: 56px;
                height: 56px;
                border-radius: 50%;
                background: rgba(0, 118, 112, 0.12);
                display: inline-flex;
                align-items: center;
                justify-content: center;
                margin-bottom: 14px;
                color: var(--ui-theme-color, #007670);
                font-size: 24px;
            }
            .op-pub-loading-title {
                font-size: 18px;
                font-weight: 700;
                color: #0f172a;
                margin-bottom: 4px;
            }
            .op-pub-loading-subtitle {
                font-size: 13px;
                color: #64748b;
                margin-bottom: 20px;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
                padding: 0 10px;
            }
            .op-pub-loading-status {
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 9px;
                margin-bottom: 12px;
                font-size: 14px;
                font-weight: 600;
                color: var(--ui-theme-dark, #005a55);
                min-height: 24px;
            }
            .op-pub-loading-progress-track {
                width: 100%;
                height: 8px;
                background: #e2e8f0;
                border-radius: 4px;
                overflow: hidden;
                position: relative;
                margin-bottom: 10px;
            }
            .op-pub-loading-progress-bar {
                width: 20%;
                height: 100%;
                background: linear-gradient(90deg, var(--ui-theme-color, #007670), var(--ui-theme-dark, #005a55));
                border-radius: 4px;
                transition: width 0.22s cubic-bezier(0.16, 1, 0.3, 1);
            }
            .op-pub-loading-footer {
                display: flex;
                justify-content: space-between;
                align-items: center;
                font-size: 11px;
                color: #94a3b8;
                font-weight: 500;
            }
            body.dark-mode .op-pub-loading-card,
            html.dark-mode .op-pub-loading-card {
                background: #1e293b !important;
                box-shadow: 0 25px 60px rgba(0, 0, 0, 0.6), 0 0 0 1px rgba(255, 255, 255, 0.12) !important;
            }
            body.dark-mode .op-pub-loading-title,
            html.dark-mode .op-pub-loading-title {
                color: #f8fafc !important;
            }
            body.dark-mode .op-pub-loading-subtitle,
            html.dark-mode .op-pub-loading-subtitle {
                color: #94a3b8 !important;
            }
            body.dark-mode .op-pub-loading-status,
            html.dark-mode .op-pub-loading-status {
                color: #38bdf8 !important;
            }
            body.dark-mode .op-pub-loading-progress-track,
            html.dark-mode .op-pub-loading-progress-track {
                background: rgba(255, 255, 255, 0.12) !important;
            }
        `;
        document.head.appendChild(style);
    }

    function applyDocumentToState(data, loadSeq) {
        if (data.isTemplate) {
            const titleEl = document.getElementById('doc-title');
            if (titleEl) titleEl.innerText = getLocalizedUntitledTitle();
            if (typeof window.notifyDesktopNewDocument === 'function') {
                window.notifyDesktopNewDocument(true);
            } else {
                window._wrapperBoundTitle = null;
                window._wrapperHasSavedOnDisk = false;
                if (typeof state !== 'undefined' && state) {
                    state._wrapperBoundTitle = null;
                    state._wrapperHasSavedOnDisk = false;
                }
            }
        } else {
            const titleEl = document.getElementById('doc-title');
            const docTitle = (data.title || getLocalizedUntitledTitle()).replace(/ \*$/, '').trim();
            if (titleEl) titleEl.innerText = docTitle;
            window._wrapperBoundTitle = docTitle;
            window._wrapperHasSavedOnDisk = true;
            window._userManuallyRenamedTitle = false;
            window._desktopActivePathCleared = false;
            if (typeof state !== 'undefined' && state) {
                state._wrapperBoundTitle = docTitle;
                state._wrapperHasSavedOnDisk = true;
            }
        }
        
        state.pages = data.pages;
        state.hasMasterPage = data.hasMasterPage || false;
        state.headersVisible = typeof data.headersVisible === 'boolean' ? data.headersVisible : (state.hasMasterPage || false);
        const initialPageIdx = (state.hasMasterPage && Array.isArray(state.pages) && state.pages.length > 1) ? 1 : 0;
        state.currentPageIndex = initialPageIdx;
        if (window.MasterHeaderFooterEngine && typeof window.MasterHeaderFooterEngine.migrateLoadedDocument === 'function') {
            window.MasterHeaderFooterEngine.migrateLoadedDocument(data);
        }
        state.rulerOriginX = data.rulerOriginX || 0;
        state.rulerOriginY = data.rulerOriginY || 0;
        state.dpi = data.dpi || (data.pages && data.pages[0] && data.pages[0].dpi) || 96;
        const docDpi = state.dpi;
        const firstP = data.pages && data.pages[0];
        const isCardFile = data.format === 'BusinessCard' || (firstP && (firstP.format === 'BusinessCard' || (parseFloat(firstP.width) <= 360 && parseFloat(firstP.height) <= 260)));
        const defaultMInches = isCardFile ? 0.125 : 0.5;
        const loadedMargins = data.margins || { top: Math.round(defaultMInches * docDpi), right: Math.round(defaultMInches * docDpi), bottom: Math.round(defaultMInches * docDpi), left: Math.round(defaultMInches * docDpi) };
        const loadedMarginsDpi = data.marginsDpi || (data.dpi ? data.dpi : 96);

        if (data.marginsDpi && data.marginsDpi !== docDpi && data.marginsDpi > 0) {
            const ratio = docDpi / data.marginsDpi;
            state.margins = {
                top: Math.round(loadedMargins.top * ratio),
                right: Math.round(loadedMargins.right * ratio),
                bottom: Math.round(loadedMargins.bottom * ratio),
                left: Math.round(loadedMargins.left * ratio)
            };
            state.marginsDpi = docDpi;
        } else if (!data.marginsDpi && docDpi !== 96 && loadedMargins.top === 48 && loadedMargins.right === 48 && loadedMargins.bottom === 48 && loadedMargins.left === 48) {
            const ratio = docDpi / 96;
            state.margins = {
                top: Math.round(48 * ratio),
                right: Math.round(48 * ratio),
                bottom: Math.round(48 * ratio),
                left: Math.round(48 * ratio)
            };
            state.marginsDpi = docDpi;
        } else {
            state.margins = loadedMargins;
            state.marginsDpi = loadedMarginsDpi;
        }
        const savedGlobalUnit = (window.UnitConversionService && typeof window.UnitConversionService.getSavedUnit === 'function')
            ? window.UnitConversionService.getSavedUnit()
            : null;
        if (savedGlobalUnit) {
            state.unit = savedGlobalUnit;
            state.rulerUnit = savedGlobalUnit;
            state._userExplicitRulerUnit = true;
        } else {
            const docUnit = (data.rulerUnit && data.rulerUnitExplicit) ? data.rulerUnit : (data.unit || 'cm');
            state.unit = docUnit;
            state.rulerUnit = docUnit;
            state._userExplicitRulerUnit = !!(data.rulerUnit && data.rulerUnitExplicit);
        }
        if (window.DimensionControlService && typeof window.DimensionControlService.sync === 'function') {
            window.DimensionControlService.sync(null, true);
        }
        
        if (data.isSpreadMode !== undefined) {
            state.isSpreadMode = !!data.isSpreadMode;
        } else {
            state.isSpreadMode = false;
        }
        state.coverPageAlone = (typeof data.coverPageAlone === 'boolean') ? data.coverPageAlone : true;
        if (typeof window.normalizeLegacySpreadPagesOnLoad === 'function' && Array.isArray(state.pages)) {
            state.pages = window.normalizeLegacySpreadPagesOnLoad(state.pages, state.isSpreadMode, !!state.hasMasterPage, data.spreadModelVersion);
        }
        
        const btn = document.getElementById('spread-mode-btn');
        if (btn) btn.classList.toggle('active', state.isSpreadMode);
        if (typeof window.syncSpreadRibbonUI === 'function') window.syncSpreadRibbonUI();

        const paperEl = document.getElementById('paper');
        if (paperEl) {
            delete paperEl.dataset.spreadPaired;
            delete paperEl.dataset.spreadLeftIndex;
            delete paperEl.dataset.spreadRightIndex;
            delete paperEl.dataset.spreadSplitX;
            delete paperEl.dataset.activeSpreadSide;
            paperEl.classList.remove('is-spread');
            if (data.colorModel === 'CMYK') {
                paperEl.classList.add('cmyk-mode');
            } else {
                paperEl.classList.remove('cmyk-mode');
            }
        }
        
        // Normalize orientation on loaded pages
        if (!window._orientedPagesRegistry) window._orientedPagesRegistry = new Set();
        if (state.pages && Array.isArray(state.pages)) {
            state.pages.forEach(p => {
                if (!p.id) p.id = Date.now() + Math.random();
                if (!p.dpi) p.dpi = state.dpi;
                if (!p.format && state.format) p.format = state.format;
                if (!p.orientation && data.orientation && !state.isSpreadMode) {
                    p.orientation = data.orientation;
                }
                if (p.orientation) {
                    let curW = parseFloat(p.width) || 794;
                    let curH = parseFloat(p.height) || 1123;
                    if (p.orientation === 'landscape' && curW < curH) {
                        p.width = Math.max(curW, curH) + 'px';
                        p.height = Math.min(curW, curH) + 'px';
                    } else if (p.orientation === 'portrait' && curW > curH) {
                        p.width = Math.min(curW, curH) + 'px';
                        p.height = Math.max(curW, curH) + 'px';
                    }
                } else {
                    p.orientation = (parseFloat(p.width) >= parseFloat(p.height || '1123')) ? 'landscape' : 'portrait';
                }
                if (p.elements && Array.isArray(p.elements)) {
                    p.elements.forEach(el => {
                        if (!el.left || isNaN(parseFloat(el.left))) el.left = '20px';
                        if (!el.top || isNaN(parseFloat(el.top))) el.top = '20px';
                        if (parseFloat(el.left) < -200) el.left = '20px';
                        if (parseFloat(el.top) < -200) el.top = '20px';
                    });
                }
                window._orientedPagesRegistry.add(p.id);
            });
        }
        if (window._multiPageActive && typeof exitMultiPageView === 'function') {
            exitMultiPageView();
        }
        state.viewMode = 'single';
        if (typeof window.updateViewModeUI === 'function') window.updateViewModeUI();
        state.history = [];
        state.historyIndex = -1;
        if (data.watermark) {
            state.watermark = JSON.parse(JSON.stringify(data.watermark));
        } else {
            delete state.watermark;
        }
        if (data.themeSettings && data.themeSettings.saved) {
            if (state.pages && state.pages[0] && !state.pages[0].themeSettings) {
                state.pages[0].themeSettings = Object.assign({}, data.themeSettings);
            }
        }
        function refreshAfterVariableFontRestore() {
            if ((typeof loadSeq === 'number' && loadSeq !== _activeLoadSeq) || typeof state === 'undefined' || !state.pages || state.pages.length === 0) {
                return;
            }
            const paperEl = document.getElementById('paper');
            if (typeof window.forceRepaint === 'function') {
                window.forceRepaint();
            }
            if (paperEl && typeof window.initTextFlowLinks === 'function') {
                window.initTextFlowLinks(paperEl);
            }
            if (paperEl && typeof window.upgradeAllCanvasWordArt === 'function') {
                window.upgradeAllCanvasWordArt(paperEl);
            }
            if (typeof window.generateAllThumbnails === 'function') {
                window.generateAllThumbnails();
            } else if (typeof window.updateThumbnails === 'function') {
                window.updateThumbnails();
            }
            if (typeof window.updateDocumentFontsSection === 'function') {
                window.updateDocumentFontsSection(true);
            }
            if (window.VariableFontsEngine && typeof window.VariableFontsEngine.syncRibbonUI === 'function') {
                window.VariableFontsEngine.syncRibbonUI();
            }
            window.clearWrapperPourArtifacts(paperEl);
        }

        if (window.VariableFontsEngine && typeof window.VariableFontsEngine.restoreFromOpub === 'function') {
            Promise.resolve(window.VariableFontsEngine.restoreFromOpub(data.variableFonts || null, data))
                .then((loadedAny) => {
                    if (loadedAny) {
                        refreshAfterVariableFontRestore();
                    } else if (typeof window.updateDocumentFontsSection === 'function') {
                        window.updateDocumentFontsSection(true);
                    }
                })
                .catch(() => {});
        }
        
        // Render the initial page onto canvas paper (Page 1 when Master Page exists)
        const activeStartIdx = (typeof state.currentPageIndex === 'number' && state.pages[state.currentPageIndex]) ? state.currentPageIndex : 0;
        if (typeof renderPage === 'function' && state.pages[activeStartIdx]) {
            renderPage(state.pages[activeStartIdx]);
        }
        if (window._pourAnimationCleanupTimer) {
            clearTimeout(window._pourAnimationCleanupTimer);
            window._pourAnimationCleanupTimer = null;
        }
        window._isPourAnimating = false;
        const activePaperEl = paperEl || document.getElementById('paper');
        const pourCleanup = window.clearWrapperPourArtifacts(activePaperEl);
        console.info('[OP-ColdStart] applyDocumentToState rendered page ' + activeStartIdx, {
            loadSeq,
            pages: state.pages.length,
            expectedElements: state.pages[activeStartIdx] && state.pages[activeStartIdx].elements ? state.pages[activeStartIdx].elements.length : 0,
            mountedElements: activePaperEl ? activePaperEl.querySelectorAll('.pub-element').length : 0,
            pourCleanup
        });

        if (typeof window.updateDpiDisplay === 'function') window.updateDpiDisplay(state.dpi);
        if (state.format && typeof window.setPageFormatIcon === 'function') window.setPageFormatIcon(state.format);
        if (typeof window.focusPage === 'function') {
            window.focusPage(activeStartIdx);
        }
        if (typeof window.syncMarginGuideOverlay === 'function') {
            window.syncMarginGuideOverlay();
        }
        if (typeof updateSidebar === 'function') {
            updateSidebar();
        }
        if (typeof toggleHeaderFooter === 'function') {
            toggleHeaderFooter(state.headersVisible, true);
        }
        verifyCanvasRenderedAndVisible(loadSeq, 'post-apply');
    }

    /**
     * Staged publication loading with visual progress dialog and delay buffer.
     * Prevents race conditions during startup in desktop wrappers (NW.js / Electron)
     * and provides engaging visual feedback.
     */
    window.loadPublicationWithProgress = function(data, onComplete) {
        if (data && data.assets && window.OPImagePool && typeof window.OPImagePool.unpackOpubAssets === 'function') {
            data = window.OPImagePool.unpackOpubAssets(data);
        }
        if (!data || !data.pages) return;
        const loadSeq = ++_activeLoadSeq;
        ensureLoadingModalStyles();
        window._documentLoadingActive = true;
        window._hasLoadedInitialDocument = true;

        // Dismiss dashboard non-destructively and remove splash screen immediately
        if (typeof DashboardSystem !== 'undefined' && DashboardSystem) {
            if (typeof DashboardSystem.close === 'function') {
                try { DashboardSystem.close({ suppressBlank: true }); } catch(e) {}
            } else if (typeof DashboardSystem.hide === 'function') {
                try { DashboardSystem.hide(true); } catch(e) {}
            }
        }
        const splash = document.getElementById('splash-screen');
        if (splash) splash.remove();

        const docTitle = data.isTemplate ? getLocalizedUntitledTitle() : (data.title || getLocalizedUntitledTitle());
        const titleEl = document.getElementById('doc-title');
        if (titleEl) titleEl.innerText = docTitle;

        let overlay = document.getElementById('op-pub-loading-overlay');
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.id = 'op-pub-loading-overlay';
            document.body.appendChild(overlay);
        }
        overlay.className = '';
        overlay.style.display = 'flex';

        overlay.innerHTML = `
            <div class="op-pub-loading-card">
                <div class="op-pub-loading-icon-badge">
                    <i class="fas fa-book-open"></i>
                </div>
                <div class="op-pub-loading-title" id="op-loading-heading">${escapeHtml(tr('Reading Document...'))}</div>
                <div class="op-pub-loading-subtitle" id="op-loading-docname" data-no-i18n="true">${escapeHtml(docTitle)}</div>
                
                <div class="op-pub-loading-status">
                    <i class="fas fa-circle-notch fa-spin"></i>
                    <span id="op-loading-status-text">${escapeHtml(tr('Reading publication..'))}</span>
                </div>
                
                <div class="op-pub-loading-progress-track">
                    <div class="op-pub-loading-progress-bar" id="op-loading-progress-bar" style="width: 20%;"></div>
                </div>
                
                <div class="op-pub-loading-footer">
                    <span id="op-loading-step-label">${escapeHtml(tr('Analyzing publication structure'))}</span>
                    <span id="op-loading-pct">20%</span>
                </div>
            </div>
        `;

        // Gather document statistics for accurate stage sublabels
        let imgCount = 0;
        let waCount = 0;
        let totalElements = 0;
        if (data.pages && Array.isArray(data.pages)) {
            data.pages.forEach(p => {
                if (p.elements && Array.isArray(p.elements)) {
                    totalElements += p.elements.length;
                    p.elements.forEach(el => {
                        if (el.imgSrc || el.isImage || el.type === 'image') imgCount++;
                        if (el.type === 'wordart' || el.type === 'beta-wordart' || (el.innerHTML && (el.innerHTML.includes('wa-') || el.innerHTML.includes('wordart')))) waCount++;
                    });
                }
            });
        }

        const updateStage = (text, stepLabel, pct) => {
            const statusText = document.getElementById('op-loading-status-text');
            const progressEl = document.getElementById('op-loading-progress-bar');
            const stepLabelEl = document.getElementById('op-loading-step-label');
            const pctEl = document.getElementById('op-loading-pct');
            if (statusText) statusText.textContent = tr(text);
            if (progressEl) progressEl.style.width = pct + '%';
            if (stepLabelEl) stepLabelEl.textContent = tr(stepLabel);
            if (pctEl) pctEl.textContent = pct + '%';
        };

        // Stage 1 (0ms - Immediate): Reading publication..
        updateStage(tr('Reading publication..'), tr('Analyzing publication structure'), 20);
        if (window.VariableFontsEngine && typeof window.VariableFontsEngine.restoreFromOpub === 'function') {
            Promise.resolve(window.VariableFontsEngine.restoreFromOpub(data.variableFonts || null, data)).catch(() => false);
        }

        // Stage 2 (180ms): Extracting images..
        setTimeout(() => {
            if (loadSeq !== _activeLoadSeq) return;
            const imgMsg = imgCount > 0 ? tr(`Resolving ${imgCount} image assets`) : tr('Scanning image buffers');
            updateStage(tr('Extracting images..'), imgMsg, 40);
        }, 180);

        // Stage 3 (360ms): Decoding wordart..
        setTimeout(() => {
            if (loadSeq !== _activeLoadSeq) return;
            const waMsg = waCount > 0 ? tr(`Decoding ${waCount} WordArt objects`) : tr('Initializing typography & vector curves');
            updateStage(tr('Decoding wordart..'), waMsg, 60);
        }, 360);

        // Stage 4 (540ms): Importing assets..
        setTimeout(() => {
            if (loadSeq !== _activeLoadSeq) return;
            const assetMsg = totalElements > 0 ? tr(`Importing ${totalElements} layout elements`) : tr('Synchronizing layout & margins');
            updateStage(tr('Importing assets..'), assetMsg, 80);
        }, 540);

        // Stage 5 (720ms): Crafting the page..
        setTimeout(() => {
            if (loadSeq !== _activeLoadSeq) return;
            updateStage(tr('Crafting the page..'), tr('Constructing canvas elements'), 95);
            applyDocumentToState(data, loadSeq);
        }, 720);

        // Stage 6 (920ms): Ready!
        setTimeout(() => {
            if (loadSeq !== _activeLoadSeq) return;
            updateStage(tr('Ready!'), tr('Publication loaded'), 100);
            if (typeof generateAllThumbnails === 'function') generateAllThumbnails();
            if (typeof window.flushHistory === 'function') {
                window.flushHistory();
            } else if (typeof pushHistory === 'function') {
                pushHistory(true);
            }
            window._documentLoadingActive = false;
            if (typeof window.markDesktopDocumentClean === 'function') {
                window.markDesktopDocumentClean();
            }
            verifyCanvasRenderedAndVisible(loadSeq, 'stage-6-ready');
            if (typeof onComplete === 'function') onComplete();
        }, 920);

        // Stage 7 (1080ms): Smooth fade out and dismissal
        setTimeout(() => {
            if (loadSeq !== _activeLoadSeq) return;
            overlay.classList.add('fade-out');
            setTimeout(() => {
                if (loadSeq !== _activeLoadSeq) return;
                if (overlay && overlay.parentNode) {
                    overlay.remove();
                }
            }, 260);
        }, 1080);
    };

    /**
     * Primary document load handler for .opub files.
     * Supports FileReader events, JSON strings, and direct object payloads.
     */
    window.handlePublisherFileLoad = (evt) => {
        try {
            let rawData;
            if (typeof evt === 'string') {
                rawData = JSON.parse(evt);
            } else if (evt && evt.pages && Array.isArray(evt.pages)) {
                rawData = evt;
            } else if (evt && evt.target && typeof evt.target.result === 'string') {
                rawData = JSON.parse(evt.target.result);
            } else {
                rawData = evt;
            }
            
            // Legacy support for older array-based saves
            if (Array.isArray(rawData)) {
                rawData = { title: getLocalizedUntitledTitle(), pages: rawData };
            }

            // Unpack deduplicated in-file .opub image assets before legacy sanitization and rendering
            if (rawData && rawData.assets && !rawData.encrypted && window.OPImagePool && typeof window.OPImagePool.unpackOpubAssets === 'function') {
                rawData = window.OPImagePool.unpackOpubAssets(rawData);
            }

            // Automatically sanitize legacy broken .pub imports & cloned shadow layers
            if (window.OpenPubImporter && typeof window.OpenPubImporter.sanitizeLegacyOpubData === 'function') {
                rawData = window.OpenPubImporter.sanitizeLegacyOpubData(rawData);
            }

            console.info('[OP-ColdStart] Handoff received', {
                bootCompleted: Boolean(window._opBootCompleted),
                readyState: document.readyState,
                pages: rawData && Array.isArray(rawData.pages) ? rawData.pages.length : 0,
                encrypted: Boolean(rawData && rawData.encrypted)
            });

            const suppressRecent = Boolean(window._opSuppressRecentOnNextLoad);
            window._opSuppressRecentOnNextLoad = false;
            const pendingOpenedName = window._pendingOpenedOpubName || window._pendingStartupPublicationName || null;
            window._pendingOpenedOpubName = null;
            window._pendingStartupPublicationName = null;

            // Resolve real OS disk filename in priority order so renamed/copied .opub files do not revert to stale JSON data.title
            const defaultDocTitleRe = /^(Untitled(\s+Publication)?|Publication\s*\d*)$/i;
            let resolvedDiskName = pendingOpenedName;
            if (!resolvedDiskName && !suppressRecent && window._wrapperIncomingFileTitle && (Date.now() - (window._wrapperIncomingFileTitleAt || 0)) < 20000) {
                resolvedDiskName = window._wrapperIncomingFileTitle;
                window._wrapperIncomingFileTitle = null;
                window._wrapperIncomingFileTitleAt = 0;
            }
            if (!resolvedDiskName && !suppressRecent && !window._hasLoadedInitialDocument) {
                const earlyTitleEl = document.getElementById('doc-title');
                const earlyDomTitle = earlyTitleEl ? (earlyTitleEl.innerText || '').replace(/ \*$/, '').trim() : '';
                const isEarlyDefault = defaultDocTitleRe.test(earlyDomTitle) || Boolean(window.OPI18n && typeof window.OPI18n.isDefaultDocumentTitle === 'function' && window.OPI18n.isDefaultDocumentTitle(earlyDomTitle));
                if (earlyDomTitle && !isEarlyDefault) {
                    resolvedDiskName = earlyDomTitle;
                }
            }

            const resolvedDiskBase = resolvedDiskName ? String(resolvedDiskName).split(/[\\/]/).pop().trim() : '';
            const resolvedDiskTitle = resolvedDiskBase ? resolvedDiskBase.replace(/\.(opub|json)$/i, '').trim() : '';

            if (rawData && typeof rawData === 'object' && !rawData.isTemplate && resolvedDiskTitle) {
                rawData.title = resolvedDiskTitle;
            }

            const openedFromDisk = Boolean(
                !suppressRecent && (
                    resolvedDiskBase ||
                    window._pendingStartupIsFromDisk ||
                    typeof evt === 'string' ||
                    (evt && evt.target && typeof evt.target.result === 'string')
                )
            );
            window._pendingStartupIsFromDisk = false;

            const paperEl = document.getElementById('paper');
            const waitingForBoot = !window._opBootCompleted && (document.readyState === 'loading' || typeof window.bootOpenPublisher === 'function');
            if (!document.body || !paperEl || waitingForBoot) {
                // Early startup invocation: defer deterministically until bootOpenPublisher finishes
                window._pendingStartupPublication = rawData;
                window._pendingStartupPublicationName = resolvedDiskBase || null;
                window._pendingStartupIsFromDisk = openedFromDisk;
                window._hasLoadedInitialDocument = true;
                window._documentLoadingActive = true;
                console.info('[OP-ColdStart] Queued early .opub handoff until bootOpenPublisher finishes', {
                    hasBody: Boolean(document.body),
                    hasPaper: Boolean(paperEl),
                    bootCompleted: Boolean(window._opBootCompleted),
                    readyState: document.readyState
                });
                return;
            }

            if (openedFromDisk && rawData && (rawData.encrypted || (Array.isArray(rawData.pages) && rawData.pages.length > 0)) && window.DashboardSystem && typeof window.DashboardSystem.addToRecent === 'function') {
                try {
                    const baseTitle = resolvedDiskBase || (rawData.title || 'Untitled Publication');
                    const recentName = /\.(opub|json)$/i.test(baseTitle) ? baseTitle : (baseTitle + '.opub');
                    const formatLabel = rawData.format || (rawData.pages && rawData.pages[0] && rawData.pages[0].format) || '';
                    window.DashboardSystem.addToRecent(recentName, rawData, '', formatLabel);
                } catch (recentErr) {}
            }

            if (rawData.encrypted) {
                const diskTitleForDecrypted = resolvedDiskTitle;
                const promptForPassword = () => {
                    const html = `
                        <div style="padding: 10px; display: flex; align-items: flex-start; gap: 20px;">
                            <i class="fas fa-unlock-keyhole" style="font-size: 48px; color: var(--ui-theme-color); margin-top: 5px;"></i>
                            <div style="flex: 1;">
                                <p style="margin-bottom:15px; font-size:14px; color:#444;">This document is protected. Please enter the password to open it:</p>
                                <input type="password" id="doc-decrypt-input" style="width:100%; padding:8px; border:2px solid var(--ui-theme-color); border-radius:8px; margin-bottom:15px; outline: none; transition: border-color 0.2s;" placeholder="Password">
                            </div>
                        </div>
                    `;
                    if (typeof DialogSystem !== 'undefined') {
                        DialogSystem.show('Protected Document', html, async () => {
                            const pw = document.getElementById('doc-decrypt-input').value;
                            try {
                                DialogSystem.alert(tr('Decrypting...'), tr('Decrypting document with AES-GCM...'));
                                let decryptedData = await window.decryptDocumentData(rawData, pw);
                                DialogSystem.close();
                                if (decryptedData && decryptedData.assets && window.OPImagePool && typeof window.OPImagePool.unpackOpubAssets === 'function') {
                                    decryptedData = window.OPImagePool.unpackOpubAssets(decryptedData);
                                }
                                if (decryptedData && typeof decryptedData === 'object' && !decryptedData.isTemplate && diskTitleForDecrypted) {
                                    decryptedData.title = diskTitleForDecrypted;
                                }
                                state.documentPassword = pw;
                                if (typeof window.updateProtectionIndicator === 'function') {
                                    window.updateProtectionIndicator();
                                }
                                window.loadPublicationWithProgress(decryptedData);
                            } catch(err) {
                                const errorHtml = `
                                    <div style="display: flex; align-items: flex-start; gap: 20px; padding: 10px;">
                                        <i class="fas fa-times" style="font-size: 48px; color: #d9534f; margin-top: 5px;"></i>
                                        <div style="flex: 1; display: flex; align-items: center; min-height: 48px;">
                                            <p style="margin: 0; font-size: 15px; color: #333;">The password was Incorrect.</p>
                                        </div>
                                    </div>
                                `;
                                DialogSystem.show('Decryption Failed', errorHtml, () => {
                                    setTimeout(promptForPassword, 10);
                                });
                                const confirmBtn = document.getElementById('custom-dialog-confirm');
                                if (confirmBtn) confirmBtn.innerText = tr('Retry');
                            }
                        });
                    }
                };
                promptForPassword();
            } else {
                state.documentPassword = null;
                if (typeof window.updateProtectionIndicator === 'function') {
                    window.updateProtectionIndicator();
                }
                window.loadPublicationWithProgress(rawData);
            }

        } catch(err) { 
            if (typeof DialogSystem !== 'undefined') DialogSystem.alert(tr('Error'), tr('Error opening file: ' + err)); 
        }
    };

    /**
     * Automatic NW.js command line argument watcher for file associations.
     */
    window.checkNwStartupArgv = function() {
        if (window._startupFileProcessed) return;
        try {
            const nwObj = (typeof nw !== 'undefined' && nw) || (typeof window !== 'undefined' && window.nw);
            if (!nwObj || !nwObj.App || !Array.isArray(nwObj.App.argv) || nwObj.App.argv.length === 0) return;
            
            const targetPath = nwObj.App.argv.find(arg => typeof arg === 'string' && (arg.toLowerCase().endsWith('.opub') || arg.toLowerCase().endsWith('.json')));
            if (targetPath && typeof require === 'function') {
                const fs = require('fs');
                if (fs && typeof fs.existsSync === 'function' && fs.existsSync(targetPath)) {
                    window._startupFileProcessed = true;
                    window._documentLoadingActive = true;
                    window._hasLoadedInitialDocument = true;
                    const fileContent = fs.readFileSync(targetPath, 'utf8');
                    window._pendingOpenedOpubName = String(targetPath).split(/[\\/]/).pop();
                    window.handlePublisherFileLoad(fileContent);
                }
            }
        } catch(err) {
            // Non-Node environment
        }
    };

    // Listen for runtime file open events in NW.js
    try {
        const nwObj = (typeof nw !== 'undefined' && nw) || (typeof window !== 'undefined' && window.nw);
        if (nwObj && nwObj.App && typeof nwObj.App.on === 'function') {
            nwObj.App.on('open', function(cmdline) {
                try {
                    if (typeof cmdline === 'string' && typeof require === 'function') {
                        const match = cmdline.match(/(?:[a-zA-Z]:\\[^\t\r\n"]+\.opub|"[^"]+\.opub")/i);
                        const rawPath = match ? match[0].replace(/^"|"$/g, '') : null;
                        if (rawPath) {
                            const fs = require('fs');
                            if (fs && fs.existsSync(rawPath)) {
                                const content = fs.readFileSync(rawPath, 'utf8');
                                window._pendingOpenedOpubName = String(rawPath).split(/[\\/]/).pop();
                                window.handlePublisherFileLoad(content);
                            }
                        }
                    }
                } catch(e) {}
            });
        }
    } catch(e) {}

    // Global aliases for desktop wrappers
    window.loadPublisherFile = window.handlePublisherFileLoad;
    window.loadPublication = window.handlePublisherFileLoad;
    window.loadProject = window.handlePublisherFileLoad;

})();
