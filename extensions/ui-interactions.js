// Open Publisher UI Interactions (v5.34.6)
(function installRulerTrackingEngine() {
    console.log("🛠️ Ruler Tracking Engine initializing (Selection & Cursor Indicators v5.19.1)...");

    let rulerH = null;
    let rulerV = null;
    let selMarkerH = null;
    let curMarkerH = null;
    let selMarkerV = null;
    let curMarkerV = null;

    function ensureRulerMarkers() {
        if (!rulerH) rulerH = document.getElementById('ruler-h');
        if (!rulerV) rulerV = document.getElementById('ruler-v');
        if (!rulerH || !rulerV) return false;

        if (!selMarkerH || !selMarkerH.parentNode) {
            selMarkerH = document.getElementById('ruler-h-selection-marker');
            if (!selMarkerH) {
                selMarkerH = document.createElement('div');
                selMarkerH.id = 'ruler-h-selection-marker';
                selMarkerH.className = 'ruler-selection-marker-h op-ruler-highlight-h';
                rulerH.appendChild(selMarkerH);
            }
        }
        if (!curMarkerH || !curMarkerH.parentNode) {
            curMarkerH = document.getElementById('ruler-h-cursor-marker');
            if (!curMarkerH) {
                curMarkerH = document.createElement('div');
                curMarkerH.id = 'ruler-h-cursor-marker';
                curMarkerH.className = 'ruler-cursor-marker-h';
                rulerH.appendChild(curMarkerH);
            }
        }
        if (!selMarkerV || !selMarkerV.parentNode) {
            selMarkerV = document.getElementById('ruler-v-selection-marker');
            if (!selMarkerV) {
                selMarkerV = document.createElement('div');
                selMarkerV.id = 'ruler-v-selection-marker';
                selMarkerV.className = 'ruler-selection-marker-v op-ruler-highlight-v';
                rulerV.appendChild(selMarkerV);
            }
        }
        if (!curMarkerV || !curMarkerV.parentNode) {
            curMarkerV = document.getElementById('ruler-v-cursor-marker');
            if (!curMarkerV) {
                curMarkerV = document.createElement('div');
                curMarkerV.id = 'ruler-v-cursor-marker';
                curMarkerV.className = 'ruler-cursor-marker-v';
                rulerV.appendChild(curMarkerV);
            }
        }
        return true;
    }

    // --- Cached geometry (refreshed once per frame, never inside mouse events) ---
    let hRectCache = null;
    let vRectCache = null;
    let vpRectCache = null;
    let rulersActive = false;
    let lastRulerHealthCheck = 0;

    // --- Last written values (skip redundant style writes) ---
    let lastSel = { hl: NaN, hw: NaN, vt: NaN, vh: NaN, marquee: null, shownH: null, shownV: null };
    let lastCur = { x: NaN, y: NaN, hShown: null, vShown: null };

    // --- Latest mouse position ---
    let mouseX = -1;
    let mouseY = -1;
    let mouseSeen = false;

    function setDisplay(el, show, key, store) {
        if (store[key] !== show) {
            el.style.display = show ? 'block' : 'none';
            store[key] = show;
        }
    }

    // Writes the cursor hairlines using cached geometry only (no layout reads).
    // Uses transforms so the move is handled by the compositor, not by layout.
    function applyCursor() {
        if (!rulersActive || !mouseSeen || !hRectCache || !vRectCache || !vpRectCache) {
            if (curMarkerH) setDisplay(curMarkerH, false, 'hShown', lastCur);
            if (curMarkerV) setDisplay(curMarkerV, false, 'vShown', lastCur);
            return;
        }

        const inH = mouseX >= hRectCache.left && mouseX <= vpRectCache.right &&
                    mouseY >= hRectCache.top && mouseY <= vpRectCache.bottom;
        const inV = mouseY >= vRectCache.top && mouseY <= vpRectCache.bottom &&
                    mouseX >= vRectCache.left && mouseX <= vpRectCache.right;

        if (inH) {
            const x = Math.round(mouseX - hRectCache.left);
            if (x !== lastCur.x) {
                curMarkerH.style.transform = 'translate3d(' + x + 'px, 0, 0)';
                lastCur.x = x;
            }
        }
        setDisplay(curMarkerH, inH, 'hShown', lastCur);

        if (inV) {
            const y = Math.round(mouseY - vRectCache.top);
            if (y !== lastCur.y) {
                curMarkerV.style.transform = 'translate3d(0, ' + y + 'px, 0)';
                lastCur.y = y;
            }
        }
        setDisplay(curMarkerV, inV, 'vShown', lastCur);
    }

    function hideSelection() {
        setDisplay(selMarkerH, false, 'shownH', lastSel);
        setDisplay(selMarkerV, false, 'shownV', lastSel);
    }

    // 1. Per-frame loop: refresh geometry, update selection spans, then place the cursor
    function trackSelection() {
        if (!ensureRulerMarkers()) {
            requestAnimationFrame(trackSelection);
            return;
        }

        const canvasArea = document.querySelector('.canvas-area');
        const isMultiPage = (canvasArea && canvasArea.classList.contains('multi-page-canvas')) ||
                            (typeof state !== 'undefined' && state.isMultiPageMode);
        rulersActive = !isMultiPage && rulerH.offsetParent !== null;

        if (!rulersActive) {
            hideSelection();
            applyCursor();
            requestAnimationFrame(trackSelection);
            return;
        }

        // Automatic Ruler Canvas Self-Healing (handles background hibernation & low-resource GPU recovery)
        if (!document.hidden) {
            const now = performance.now();
            if (now - lastRulerHealthCheck > 1000) {
                lastRulerHealthCheck = now;
                if (typeof window.isRulerCanvasHealthy === 'function' && !window.isRulerCanvasHealthy()) {
                    if (typeof window.syncRulers === 'function') window.syncRulers();
                }
            }
        }

        // Refresh geometry once per frame so mouse events never touch layout
        hRectCache = rulerH.getBoundingClientRect();
        vRectCache = rulerV.getBoundingClientRect();
        const vp = document.getElementById('viewport');
        vpRectCache = vp ? vp.getBoundingClientRect() : (canvasArea ? canvasArea.getBoundingClientRect() : null);

        let targetRect = null;
        let isMarquee = false;

        // Priority 1: Active Marquee Box drag
        if (typeof state !== 'undefined' && state.dragMode === 'marquee') {
            const marqueeBox = document.getElementById('marquee-box');
            if (marqueeBox && marqueeBox.style.display !== 'none') {
                targetRect = marqueeBox.getBoundingClientRect();
                isMarquee = true;
            }
        }

        // Priority 2: Multi-selection bounding box union
        if (!targetRect && typeof state !== 'undefined' && state.multiSelected && state.multiSelected.length > 0) {
            let minLeft = Infinity, minTop = Infinity, maxRight = -Infinity, maxBottom = -Infinity;
            let count = 0;
            state.multiSelected.forEach(el => {
                if (el && el.getBoundingClientRect) {
                    const r = el.getBoundingClientRect();
                    if (r.width > 0 || r.height > 0) {
                        minLeft = Math.min(minLeft, r.left);
                        minTop = Math.min(minTop, r.top);
                        maxRight = Math.max(maxRight, r.right);
                        maxBottom = Math.max(maxBottom, r.bottom);
                        count++;
                    }
                }
            });
            if (count > 0 && maxRight > minLeft && maxBottom > minTop) {
                targetRect = {
                    left: minLeft,
                    top: minTop,
                    right: maxRight,
                    bottom: maxBottom,
                    width: maxRight - minLeft,
                    height: maxBottom - minTop
                };
            }
        }

        // Priority 3: Single selected element
        if (!targetRect && typeof state !== 'undefined' && state.selectedEl) {
            targetRect = state.selectedEl.getBoundingClientRect();
        }

        // Priority 4: Fallback DOM query
        if (!targetRect) {
            const fallbackEl = document.querySelector('.pub-element.selected');
            if (fallbackEl) {
                targetRect = fallbackEl.getBoundingClientRect();
            }
        }

        if (targetRect && targetRect.width > 0 && targetRect.height > 0) {
            const hl = targetRect.left - hRectCache.left;
            const hw = targetRect.width;
            const vt = targetRect.top - vRectCache.top;
            const vh = targetRect.height;

            // Marquee drags use a lighter, airier tint than object selections
            if (lastSel.marquee !== isMarquee) {
                selMarkerH.classList.toggle('is-marquee', isMarquee);
                selMarkerV.classList.toggle('is-marquee', isMarquee);
                lastSel.marquee = isMarquee;
            }
            if (hl !== lastSel.hl || hw !== lastSel.hw) {
                selMarkerH.style.left = hl + 'px';
                selMarkerH.style.width = hw + 'px';
                lastSel.hl = hl; lastSel.hw = hw;
            }
            if (vt !== lastSel.vt || vh !== lastSel.vh) {
                selMarkerV.style.top = vt + 'px';
                selMarkerV.style.height = vh + 'px';
                lastSel.vt = vt; lastSel.vh = vh;
            }
            setDisplay(selMarkerH, true, 'shownH', lastSel);
            setDisplay(selMarkerV, true, 'shownV', lastSel);
        } else {
            hideSelection();
        }

        // Re-place the cursor against fresh geometry (covers scrolling / zooming under a still mouse)
        applyCursor();

        requestAnimationFrame(trackSelection);
    }

    // 2. Real-time cursor tracking: capture phase so no other handler can swallow the event,
    //    and the markers are moved immediately with cached geometry (zero layout reads).
    function onMouseMove(e) {
        mouseX = e.clientX;
        mouseY = e.clientY;
        mouseSeen = true;
        if (!ensureRulerMarkers()) return;
        // One-time priming: if no animation frame has populated the cache yet, do it now
        if (!hRectCache || !vRectCache || !vpRectCache) {
            const canvasArea = document.querySelector('.canvas-area');
            const isMultiPage = (canvasArea && canvasArea.classList.contains('multi-page-canvas')) ||
                                (typeof state !== 'undefined' && state.isMultiPageMode);
            rulersActive = !isMultiPage && rulerH.offsetParent !== null;
            hRectCache = rulerH.getBoundingClientRect();
            vRectCache = rulerV.getBoundingClientRect();
            const vp = document.getElementById('viewport');
            vpRectCache = vp ? vp.getBoundingClientRect() : (canvasArea ? canvasArea.getBoundingClientRect() : null);
        }
        applyCursor();
    }

    function onMouseLeave() {
        mouseSeen = false;
        applyCursor();
    }

    document.addEventListener('mousemove', onMouseMove, { passive: true, capture: true });
    document.addEventListener('mouseleave', onMouseLeave, { passive: true });
    window.addEventListener('blur', onMouseLeave);

    requestAnimationFrame(trackSelection);
    console.log("✅ Ruler Tracking Engine started successfully.");
})();


(function installKeyboardNudge() {
    console.log("🛠️ Keyboard Nudge Script initializing...");

    let isNudging = false;

    // Listen for key presses
    document.addEventListener('keydown', (e) => {
        // 1. SAFEGUARD: Don't hijack arrow keys if the user is typing in a text box!
        const isTyping = e.target.tagName === 'INPUT' || 
                         e.target.tagName === 'TEXTAREA' || 
                         e.target.isContentEditable;
        if (isTyping) return;

        // 2. Only intercept Arrow keys
        const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
        if (!keys.includes(e.key)) return;

        // 3. Find all currently selected elements
        const selectedEls = document.querySelectorAll('.pub-element.selected');
        if (selectedEls.length === 0) return;

        // 4. Stop the browser window from scrolling
        e.preventDefault(); 
        isNudging = true;

        // 5. Calculate nudge amount (1px normal, 10px Shift, 50px Ctrl/Cmd)
        let nudgeAmount = 1;
        if (e.shiftKey) nudgeAmount = 10;
        if (e.ctrlKey || e.metaKey) nudgeAmount = 50; // The Paint.net "Super Nudge"

        // 6. Move every selected element
        selectedEls.forEach(el => {
            if (el.getAttribute('data-locked') === 'true') return;
            // Get current positions (default to 0 if not set)
            const currentLeft = parseFloat(el.style.left) || 0;
            const currentTop = parseFloat(el.style.top) || 0;

            if (e.key === 'ArrowUp') el.style.top = (currentTop - nudgeAmount) + 'px';
            if (e.key === 'ArrowDown') el.style.top = (currentTop + nudgeAmount) + 'px';
            if (e.key === 'ArrowLeft') el.style.left = (currentLeft - nudgeAmount) + 'px';
            if (e.key === 'ArrowRight') el.style.left = (currentLeft + nudgeAmount) + 'px';

            // Optional: Keep WordArt synced if needed
            if (typeof syncWordArt === 'function' && el.querySelector('.wa-text')) {
                syncWordArt(el);
            }
        });

        if (typeof window.renderSelectionOverlays === 'function') {
            window.renderSelectionOverlays();
        }
        if (window.TextWrapEngine && typeof window.TextWrapEngine.scheduleRefresh === 'function') {
            window.TextWrapEngine.scheduleRefresh(document.getElementById('paper'));
        }
    });

    // 7. Save to history ONLY when the user releases the key 
    // (Prevents spamming the undo history with 100 single-pixel moves)
    document.addEventListener('keyup', (e) => {
        const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
        if (keys.includes(e.key) && isNudging) {
            isNudging = false;
            if (window.TextWrapEngine && typeof window.TextWrapEngine.scheduleRefresh === 'function') {
                window.TextWrapEngine.scheduleRefresh(document.getElementById('paper'), { immediate: true });
            }
            // Trigger your app's global save state
            if (typeof pushHistory === 'function') {
                pushHistory();
            }
        }
    });

    console.log("✅ Keyboard Nudge Script started successfully.");
})();


(function installContextRichFormattingAndOptions() {
    console.log("🛠️ Context Tools Script initializing...");

    const style = document.createElement('style');
    // CSS extracted to style.css
    document.head.appendChild(style);

    const checkInterval = setInterval(() => {
        if (!document.getElementById('ribbon-format-text')) return;
        clearInterval(checkInterval);
        
        // We will loop through both ribbons to inject the same tools
        const targets = [
            { id: 'ribbon-format-text', suffix: 'text' },
            { id: 'ribbon-format-wordart', suffix: 'wa' }
        ];

        targets.forEach(target => {
            const ribbon = document.getElementById(target.id);
            if (!ribbon) return; // Skip if this specific ribbon hasn't rendered yet

            // ==========================================
            // GROUP 1: FONT
            // ==========================================
            const fontGroup = document.createElement('div');
            fontGroup.className = 'group';
            fontGroup.innerHTML = `
                <div style="display:flex; flex-direction:column; gap:6px; padding: 2px;">
                    <div style="display:flex; gap:6px; align-items: center;">
                        <div class="font-picker-container" style="width: 140px;">
                            <div class="modern-select" id="ctx-font-btn-${target.suffix}" onclick="window._currentRibbonSuffix='${target.suffix}'; toggleCustomDropdown('ctx-ribbon'); event.stopPropagation();">
                                <span id="ctx-font-label-${target.suffix}">Segoe UI</span> 
                                <div class="arrow-box"><i class="fas fa-chevron-down" style="font-size:10px;"></i></div>
                            </div>
                        </div>
                        
                        <div class="modern-spinner">
                            <input type="text" id="ctx-font-size-${target.suffix}" value="16" oninput="if(window.handleFontSizeInputEvent) window.handleFontSizeInputEvent(this, 'input')" onchange="if(window.handleFontSizeInputEvent) window.handleFontSizeInputEvent(this, 'commit'); else setTrueFontSize(this.value + 'px')" onkeydown="if(event.key==='Enter'){ event.preventDefault(); if(window.handleFontSizeInputEvent) window.handleFontSizeInputEvent(this, 'commit'); }">
                            <div class="spin-btns">
                                <div onmousedown="holdSpinFontSize('ctx-font-size-${target.suffix}', 1)" onmouseup="stopSpinFontSize()" onmouseleave="stopSpinFontSize()"><i class="fas fa-chevron-up"></i></div>
                                <div onmousedown="holdSpinFontSize('ctx-font-size-${target.suffix}', -1)" onmouseup="stopSpinFontSize()" onmouseleave="stopSpinFontSize()"><i class="fas fa-chevron-down"></i></div>
                            </div>
                        </div>
                        
                        <div style="width:1px; height:20px; background:#ccc; margin:0 2px;"></div>
                        
                        <div class="modern-format-btn" onclick="execCmd('removeFormat')" title="Clear Formatting"><i class="fas fa-eraser"></i></div>
                    </div>
                    
                    <div style="display:flex; gap: 4px; align-items: center;">
                        <div class="modern-format-btn" onmousedown="event.preventDefault()" onclick="execCmd('bold')" title="Bold"><i class="fas fa-bold"></i></div>
                        <div class="modern-format-btn" onmousedown="event.preventDefault()" style="font-family: serif; font-style: italic; font-weight: bold; font-size: 18px; padding-top: 2px;" onclick="execCmd('italic')" title="Italic">I</div>
                        <div class="modern-format-btn" onmousedown="event.preventDefault()" onclick="execCmd('underline')" title="Underline"><i class="fas fa-underline"></i></div>
                        <div class="modern-format-btn" onmousedown="event.preventDefault()" onclick="execCmd('strikeThrough')" title="Strikethrough"><i class="fas fa-strikethrough"></i></div>
                        
                        <div class="modern-format-btn" style="font-size: 12px;" onclick="execCmd('subscript')" title="Subscript"><i class="fas fa-subscript"></i></div>
                        <div class="modern-format-btn" style="font-size: 12px;" onclick="execCmd('superscript')" title="Superscript"><i class="fas fa-superscript"></i></div>
                        <div class="modern-format-btn vf-ribbon-btn" id="ctx-vf-btn-${target.suffix}" onmousedown="event.preventDefault()" onclick="if(window.toggleVariableFontsQuickPopover) window.toggleVariableFontsQuickPopover(this, event); else if(window.showVariableFontsModal) window.showVariableFontsModal();" title="Variable Font Axes & Studio (VF)">VF</div>
                        
                        <div style="width:1px; height:20px; background:#ccc; margin:0 2px;"></div>
                        
                        <div class="modern-format-btn" style="position:relative;" title="Text Color" onclick="CustomColorPicker.open(this, document.getElementById('ctx-text-color-bar-${target.suffix}').style.backgroundColor || '#000000', (c) => { document.getElementById('ctx-text-color-bar-${target.suffix}').style.background=c; execCmd('foreColor', c); })">
                            <i class="fas fa-font" style="margin-top: -2px;"></i>
                            <div style="height:3px; background:black; width:16px; position:absolute; bottom:3px; border-radius: 2px;" id="ctx-text-color-bar-${target.suffix}"></div>
                        </div>
                        
                        <div class="modern-format-btn" style="position:relative;" title="Highlight Color" onclick="CustomColorPicker.open(this, document.getElementById('ctx-bg-color-bar-${target.suffix}').style.backgroundColor || '#ffff00', (c) => { document.getElementById('ctx-bg-color-bar-${target.suffix}').style.background=c; execCmd('hiliteColor', c); })">
                            <i class="fas fa-highlighter" style="margin-top: -2px;"></i>
                            <div style="height:3px; background:yellow; width:16px; position:absolute; bottom:3px; border-radius: 2px;" id="ctx-bg-color-bar-${target.suffix}"></div>
                        </div>
                    </div>
                </div>
                <div class="group-label">Font</div>
            `;

            // ==========================================
            // GROUP 2: PARAGRAPH
            // ==========================================
            const paragraphGroup = document.createElement('div');
            paragraphGroup.className = 'group';
            paragraphGroup.innerHTML = `
                <div style="display:flex; flex-direction:column; padding: 2px;">
                    <div class="ctx-row">
                        <div class="mini-btn ctx-btn-strict" onclick="execCmd('insertUnorderedList')" title="Bullet List"><i class="fas fa-list-ul"></i></div>
                        <div class="mini-btn ctx-btn-strict" onclick="execCmd('insertOrderedList')" title="Numbered List"><i class="fas fa-list-ol"></i></div>
                        
                        <div style="width:1px; height:16px; background:#ccc; margin:0 2px;"></div>
                        
                        <div class="mini-btn ctx-btn-strict" onclick="execCmd('outdent')" title="Decrease Indent"><i class="fas fa-outdent"></i></div>
                        <div class="mini-btn ctx-btn-strict" onclick="execCmd('indent')" title="Increase Indent"><i class="fas fa-indent"></i></div>
                        
                        <div style="width:1px; height:16px; background:#ccc; margin:0 2px;"></div>
                        
                        <div class="mini-btn ctx-btn-strict" id="ctx-dir-ltr-${target.suffix}" onclick="window.setTextDirection('ltr')" title="Left-to-Right Text Direction (Ctrl+Left Shift)"><svg width="14" height="14" viewBox="0 0 16 16"><path d="M1 2.5h7v1.8H1zm0 3.2h5v1.8H1zm0 3.2h7v1.8H1zm0 3.2h4v1.8H1z"/><path d="M10 7.8h4.5m-2.2-2.2 2.2 2.2-2.2 2.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg></div>
                        <div class="mini-btn ctx-btn-strict" id="ctx-dir-rtl-${target.suffix}" onclick="window.setTextDirection('rtl')" title="Right-to-Left Text Direction (Ctrl+Right Shift)"><svg width="14" height="14" viewBox="0 0 16 16"><path d="M8 2.5h7v1.8H8zm2 3.2h5v1.8h-5zm-2 3.2h7v1.8H8zm3 3.2h4v1.8h-4z"/><path d="M6 7.8H1.5m2.2-2.2-2.2 2.2 2.2 2.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg></div>
                    </div>
                    <div class="ctx-row">
                        <div class="op-align-btn-group">
                            <div class="mini-btn ctx-btn-strict" onclick="execCmd('justifyLeft')" title="Align Left"><i class="fas fa-align-left"></i></div>
                            <div class="mini-btn ctx-btn-strict" onclick="execCmd('justifyCenter')" title="Align Center"><i class="fas fa-align-center"></i></div>
                            <div class="mini-btn ctx-btn-strict" onclick="execCmd('justifyRight')" title="Align Right"><i class="fas fa-align-right"></i></div>
                            <div class="mini-btn ctx-btn-strict" onclick="execCmd('justifyFull')" title="Justify"><i class="fas fa-align-justify"></i></div>
                        </div>
                        
                        <div style="width:1px; height:16px; background:#ccc; margin:0 2px;"></div>
                        
                        <div class="mini-btn ctx-btn-strict" onclick="showLineSpacingModal()" title="Line Spacing"><i class="fas fa-arrows-alt-v"></i></div>
                        
                        <div style="width:1px; height:16px; background:#ccc; margin:0 2px;"></div>
                        
                        <div class="mini-btn ctx-btn-strict" id="ctx-dir-auto-${target.suffix}" onclick="window.setTextDirection('auto')" title="Auto Text Direction (Detect from language)"><svg width="14" height="14" viewBox="0 0 16 16"><path d="M1 2.5h14v1.8H1zm2 3.4h10v1.8H3z"/><path d="M2.2 12.5h11.6m-9-2.2-2.4 2.2 2.4 2.2m6.6-4.4 2.4 2.2-2.4 2.2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg></div>
                    </div>
                </div>
                <div class="group-label">Paragraph</div>
            `;

            // ==========================================
            // GROUP 3: VIEW OPTIONS
            // ==========================================
            const optionsGroup = document.createElement('div');
            optionsGroup.className = 'group';
            optionsGroup.innerHTML = `
                <div style="display:flex; flex-direction:column; gap:6px; padding: 2px 6px; justify-content: center; height: 100%;">
                    <label style="font-size:11px; display:flex; align-items:center; gap:4px; cursor:pointer; margin:0; color:var(--ui-text);">
                        <input type="checkbox" id="ribbon-toggle-float-${target.suffix}" checked style="margin:0; cursor:pointer; accent-color: var(--ui-theme-color);"> Show Float Toolbar
                    </label>
                    <label style="font-size:11px; display:flex; align-items:center; gap:4px; cursor:pointer; margin:0; color:var(--ui-text);">
                        <input type="checkbox" id="ribbon-toggle-margins-${target.suffix}" checked style="margin:0; cursor:pointer; accent-color: var(--ui-theme-color);"> Show Page Margins
                    </label>
                </div>
                <div class="group-label">View</div>
            `;

            // Inject the groups securely behind the Clipboard group if it exists
            if (ribbon.children.length > 1) {
                ribbon.insertBefore(fontGroup, ribbon.children[1]);
                ribbon.insertBefore(paragraphGroup, ribbon.children[2]);
                ribbon.insertBefore(optionsGroup, ribbon.children[3]);
            } else {
                ribbon.appendChild(fontGroup);
                ribbon.appendChild(paragraphGroup);
                ribbon.appendChild(optionsGroup);
            }

            // Bind the View option checkboxes for this specific ribbon
            document.getElementById(`ribbon-toggle-float-${target.suffix}`).addEventListener('change', (e) => {
                const ft = document.getElementById('float-toolbar');
                if (ft) {
                    if (!e.target.checked) ft.classList.add('force-hide-float');
                    else ft.classList.remove('force-hide-float');
                }
            });

            document.getElementById(`ribbon-toggle-margins-${target.suffix}`).addEventListener('change', (e) => {
                document.querySelectorAll('.margin-guides').forEach(g => {
                    g.style.display = e.target.checked ? 'block' : 'none';
                });
            });
        });

        // ==========================================
        // GLOBAL LOGIC WIRING (Only needs to run once)
        // ==========================================

        // 1. Font Dropdown Hijack (Reads the _currentRibbonSuffix flag to position correctly)
        if (typeof window.toggleCustomDropdown === 'function' && !window._patchedToggleCustomDropdownCtx) {
            const originalToggle = window.toggleCustomDropdown;
            window.toggleCustomDropdown = function(type) {
                if (type === 'ctx-ribbon') {
                    const menu = document.getElementById('op-ribbon-font-list');
                    if (!menu) return;

                    const isVisible = menu.style.display === 'block';
                    document.querySelectorAll('.custom-dropdown').forEach(d => d.style.display = 'none');
                    
                    if (!isVisible) {
                        if (typeof window.updateDocumentFontsSection === 'function') {
                            window.updateDocumentFontsSection();
                        }
                        const btn = document.getElementById('ctx-font-btn-' + window._currentRibbonSuffix);
                        if (btn) {
                            const rect = btn.getBoundingClientRect();
                            menu.style.left = rect.left + 'px';
                            menu.style.top = (rect.bottom + 2) + 'px';
                            menu.style.width = '240px';
                            menu.style.zIndex = '9999999';
                        }
                        menu.style.display = 'block';
                        if (typeof window.loadVisibleDropdownVariableFonts === 'function') {
                            requestAnimationFrame(() => window.loadVisibleDropdownVariableFonts(menu));
                        }
                    }
                    return;
                }
                originalToggle.apply(this, arguments);
            };
            window._patchedToggleCustomDropdownCtx = true;
        }

        // 2. Sync Font Choice back to our new labels
        const copyRibbonFontLabelToCtx = (sourceEl, targetEl, fallbackText) => {
            if (!targetEl) return;
            const targetTriggerBtn = (typeof targetEl.closest === 'function'
                ? targetEl.closest('#ctx-font-btn-text, #ctx-font-btn-wa, #ribbon-font-btn, #float-font, #float-font-btn, .modern-select, .custom-select, .float-font-btn, .font-picker-btn')
                : null) || targetEl.parentElement;

            const syncFallbackMeta = (srcDs, dstEl) => {
                if (!dstEl) return;
                if (typeof dstEl.removeAttribute === 'function') dstEl.removeAttribute('title');
                dstEl.title = '';
                if (!dstEl.dataset) return;
                if (srcDs && srcDs.isFallback === '1' && (srcDs.fallbackTooltip || srcDs.fallbackSub)) {
                    dstEl.dataset.isFallback = '1';
                    dstEl.dataset.fallbackTooltip = srcDs.fallbackTooltip || '';
                    dstEl.dataset.fallbackPrimary = srcDs.fallbackPrimary || srcDs.fontName || '';
                    dstEl.dataset.fallbackSub = srcDs.fallbackSub || '';
                } else {
                    dstEl.dataset.isFallback = '0';
                    delete dstEl.dataset.fallbackTooltip;
                    delete dstEl.dataset.fallbackPrimary;
                    delete dstEl.dataset.fallbackSub;
                }
                delete dstEl.dataset.opFallbackTitle;
            };

            if (sourceEl) {
                if (typeof sourceEl.innerHTML === 'string') targetEl.innerHTML = sourceEl.innerHTML;
                if (targetEl.dataset) {
                    if (sourceEl.dataset && sourceEl.dataset.fontName) targetEl.dataset.fontName = sourceEl.dataset.fontName;
                    else delete targetEl.dataset.fontName;
                }
                syncFallbackMeta(sourceEl.dataset, targetEl);
                syncFallbackMeta(sourceEl.dataset, targetTriggerBtn);
                return;
            }
            if (typeof window.renderActiveFontPickerLabel === 'function') {
                window.renderActiveFontPickerLabel(targetEl, fallbackText);
            } else {
                targetEl.innerText = fallbackText;
                syncFallbackMeta(null, targetEl);
                syncFallbackMeta(null, targetTriggerBtn);
            }
        };

        if (typeof window.wireOpFontFallbackTooltipListeners === 'function') {
            window.wireOpFontFallbackTooltipListeners();
        }

        if (typeof window.selectFont === 'function' && !window._patchedSelectFontCtx) {
            const originalSelectFont = window.selectFont;
            window.selectFont = function(fontName) {
                originalSelectFont.apply(this, arguments);
                
                // Update labels on BOTH ribbons just to be safe
                const ribbonLabel = document.getElementById('ribbon-font-label');
                const lblText = document.getElementById('ctx-font-label-text');
                const lblWA = document.getElementById('ctx-font-label-wa');
                copyRibbonFontLabelToCtx(ribbonLabel, lblText, fontName);
                copyRibbonFontLabelToCtx(ribbonLabel, lblWA, fontName);
            };
            window._patchedSelectFontCtx = true;
        }

        // 3. Sync font updates when the Float Toolbar updates
        if (typeof window.updateFloatToolbarValues === 'function' && !window._patchedUpdateFloatCtx) {
            const originalUpdateFloat = window.updateFloatToolbarValues;
            window.updateFloatToolbarValues = function() {
                originalUpdateFloat.apply(this, arguments);
                const ribbonLabel = document.getElementById('ribbon-font-label');
                const ribbonSize = document.getElementById('font-size');
                
                if (ribbonLabel) {
                    const lblText = document.getElementById('ctx-font-label-text');
                    const lblWA = document.getElementById('ctx-font-label-wa');
                    copyRibbonFontLabelToCtx(ribbonLabel, lblText, ribbonLabel.innerText);
                    copyRibbonFontLabelToCtx(ribbonLabel, lblWA, ribbonLabel.innerText);
                }
                if (ribbonSize) {
                    const szText = document.getElementById('ctx-font-size-text');
                    const szWA = document.getElementById('ctx-font-size-wa');
                    if (szText && document.activeElement !== szText) szText.value = ribbonSize.value;
                    if (szWA && document.activeElement !== szWA) szWA.value = ribbonSize.value;
                }
            };
            window._patchedUpdateFloatCtx = true;
        }

        console.log("✅ Context Tools for Text & WordArt added successfully.");
    }, 100); 
})();


(function installScratchAreaFading() {
    console.log("🛠️ Scratch Area Fading Script initializing...");

    // 1. Inject the CSS class for the faded effect
    const style = document.createElement('style');
    // CSS extracted to style.css
    document.head.appendChild(style);

    // 2. The collision detection logic
    function checkOffCanvasStatus(el) {
        const paper = document.getElementById('paper');
        if (!paper || !el) return;

        const paperRect = paper.getBoundingClientRect();
        const elRect = el.getBoundingClientRect();

        // Check if the element's bounding box is COMPLETELY outside the paper
        const completelyOutside = (
            elRect.right < paperRect.left ||
            elRect.left > paperRect.right ||
            elRect.bottom < paperRect.top ||
            elRect.top > paperRect.bottom
        );

        if (completelyOutside) {
            el.classList.add('scratch-area-item');
        } else {
            el.classList.remove('scratch-area-item');
        }
    }

    // 3. Set up the invisible observer to watch for position changes
    setTimeout(() => {
        const paper = document.getElementById('paper');
        if (!paper) {
            console.warn("Could not find #paper for Scratch Area logic.");
            return;
        }

        // Run an initial check on all existing elements in case a template loaded
        document.querySelectorAll('.pub-element').forEach(checkOffCanvasStatus);

        // Create an observer that watches for style changes (dragging, nudging, resizing)
        const observer = new MutationObserver((mutations) => {
            mutations.forEach(mutation => {
                // If an element's inline style changes (which happens when its x/y coordinates change)
                if (mutation.type === 'attributes' && mutation.attributeName === 'style') {
                    if (mutation.target.classList.contains('pub-element')) {
                        checkOffCanvasStatus(mutation.target);
                    }
                }
            });
        });

        // Tell the observer to watch the paper and all its children
        observer.observe(paper, { 
            subtree: true, 
            attributes: true, 
            attributeFilter: ['style'] 
        });

        console.log("✅ Scratch Area Fading added successfully.");
    }, 1000); // Small delay to ensure paper is rendered
})();


(function installSmartTextInteraction() {
    console.log("🛠️ Smart Text Interaction Script initializing...");

    let startX = 0;
    let startY = 0;

    // 1. Record exactly where the mouse started
    document.addEventListener('mousedown', (e) => {
        startX = e.clientX;
        startY = e.clientY;
    });

    // 2. Evaluate what the user was trying to do when they let go of the mouse
    document.addEventListener('mouseup', (e) => {
        // Calculate how far the mouse moved
        const dx = Math.abs(e.clientX - startX);
        const dy = Math.abs(e.clientY - startY);

        // If it was a drag, abort completely so we don't mess up the movement engine
        if (dx > 3 || dy > 3) return;

        let pubEl = e.target.closest('.pub-element') || e.target.closest('.page-header') || e.target.closest('.page-footer');
        if (pubEl && typeof state !== 'undefined' && state.selectedEl && state.selectedEl !== pubEl && state.selectedEl.classList.contains('pub-element')) {
            // Respect click-through redirection from hollow decorative border frames
            pubEl = state.selectedEl;
        }
        
        // --- PART A: SINGLE-CLICK TO EDIT WITH EXACT CARET PLACEMENT ---
        if (pubEl) {
            // Target the exact cell/element clicked (Ignores WordArt intentionally)
            let editable = (pubEl.contains(e.target)) ? e.target.closest('[contenteditable="true"]') : null;
            
            // Fallback for wrappers or click-through: find the contenteditable child under (clientX, clientY)
            if (!editable && pubEl.getAttribute('contenteditable') === 'true') {
                editable = pubEl;
            } else if (!editable) {
                const candidates = Array.from(pubEl.querySelectorAll('[contenteditable="true"]')).filter(n => n.tagName !== 'STYLE' && n.tagName !== 'SCRIPT');
                if (candidates.length === 1) {
                    editable = candidates[0];
                } else if (candidates.length > 1) {
                    editable = candidates.find(c => {
                        const r = c.getBoundingClientRect();
                        return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
                    });
                    if (!editable) {
                        // Pick closest vertically to click Y
                        let bestDist = Infinity;
                        candidates.forEach(c => {
                            const r = c.getBoundingClientRect();
                            const cy = (r.top + r.bottom) / 2;
                            const d = Math.abs(e.clientY - cy);
                            if (d < bestDist) { bestDist = d; editable = c; }
                        });
                    }
                }
            }

            // If user double-clicked a non-image decorative box that has no text yet, allow typing into it on demand
            if (!editable && e.detail >= 2 && pubEl.classList.contains('pub-element')) {
                const dtype = pubEl.getAttribute('data-type') || '';
                if (!['image', 'chart', 'progress-bar', 'smart-arrow', 'wordart', 'beta-wordart', 'emoji'].includes(dtype) && !pubEl.querySelector('img, svg, canvas, table')) {
                    const c = pubEl.querySelector('.element-content');
                    const targetDiv = c && (Array.from(c.children).find(ch => ch.tagName === 'DIV') || c);
                    if (targetDiv) {
                        targetDiv.setAttribute('contenteditable', 'true');
                        targetDiv.setAttribute('spellcheck', 'false');
                        targetDiv.style.outline = 'none';
                        editable = targetDiv;
                    }
                }
            }

            if (editable && !e.target.closest('.resize-handle') && !e.target.closest('.rotate-handle')) {
                // Focus the box immediately
                editable.focus();

                // If this is a double or triple click, let the browser handle text selection natively
                if (e.detail > 1) return;

                // MAGIC TRICK: Find the exact letter under the mouse pointer
                let range = null;
                
                // Chrome, Safari, Edge
                if (document.caretRangeFromPoint) { 
                    range = document.caretRangeFromPoint(e.clientX, e.clientY);
                } 
                // Firefox Fallback
                else if (document.caretPositionFromPoint) { 
                    const pos = document.caretPositionFromPoint(e.clientX, e.clientY);
                    if (pos) {
                        range = document.createRange();
                        range.setStart(pos.offsetNode, pos.offset);
                        range.collapse(true);
                    }
                }

                // If we successfully found a text node inside editable, drop the cursor there!
                if (range && editable.contains(range.startContainer)) {
                    const sel = window.getSelection();
                    sel.removeAllRanges();
                    sel.addRange(range);
                }
            }
        } 
        
        // --- PART B: CLEAR HIGHLIGHTS ON EXIT ---
        else {
            const clickedToolbar = e.target.closest('.title-bar') || 
                                   e.target.closest('#ribbon-container') || 
                                   e.target.closest('.ribbon-container') ||
                                   e.target.closest('#custom-color-picker') ||
                                   e.target.closest('.custom-dropdown') ||
                                   e.target.closest('.sidebar-panel') ||
                                   e.target.closest('#float-toolbar') ||
                                   e.target.closest('.custom-dialog') ||
                                   e.target.closest('.op-ref-modal-window') ||
                                   e.target.closest('.op-ref-help-box') ||
                                   e.target.closest('#master-page-edit-bar') ||
                                   e.target.closest('#font-scheme-dropdown') ||
                                   e.target.closest('#op-hf-hover-pill') ||
                                   e.target.closest('input, textarea, select');

            if (!clickedToolbar) {
                if (window.getSelection) {
                    window.getSelection().removeAllRanges();
                }
                
                if (document.activeElement && document.activeElement.getAttribute('contenteditable') === 'true') {
                    document.activeElement.blur();
                }
            }
        }
    });

    // 3. Triple-click in a text box: Select all text in the textbox (v5.17.6)
    document.addEventListener('click', function(e) {
        if (e.detail >= 3 && e.button === 0) {
            let pubEl = e.target.closest('.pub-element') || e.target.closest('.page-header') || e.target.closest('.page-footer');
            if (pubEl && typeof state !== 'undefined' && state.selectedEl && state.selectedEl !== pubEl && state.selectedEl.classList.contains('pub-element')) {
                pubEl = state.selectedEl;
            }
            if (pubEl) {
                const editable = e.target.closest('[contenteditable="true"]') || pubEl.querySelector('[contenteditable="true"]') || (pubEl.getAttribute('contenteditable') === 'true' ? pubEl : null);
                if (editable && !e.target.closest('.resize-handle') && !e.target.closest('.rotate-handle')) {
                    editable.focus();
                    const range = document.createRange();
                    range.selectNodeContents(editable);
                    const sel = window.getSelection();
                    sel.removeAllRanges();
                    sel.addRange(range);
                    if (typeof state !== 'undefined') {
                        state.lastRange = range.cloneRange();
                    }
                    if (typeof updateFloatToolbarValues === 'function') {
                        updateFloatToolbarValues();
                    }
                    e.preventDefault();
                }
            }
        }
    }, true);

    console.log("✅ Smart Text Interaction (Stable) added successfully.");
})();


(function installAntiLag() {
    console.log("🛠️ Anti-Lag Script initializing...");

    let thumbnailTimer = null;

    // Lightweight debounce - coalesce into scheduleThumbnailGenerate so back-to-back calls never rebuild twice
    window.updateThumbnails = function() {
        if (thumbnailTimer) clearTimeout(thumbnailTimer);
        thumbnailTimer = setTimeout(() => {
            thumbnailTimer = null;
            // Skip if the user is actively dragging, cropping, or typing
            if (state.dragMode || state.cropMode || (document.activeElement && document.activeElement.isContentEditable)) {
                window.updateThumbnails();
                return;
            }
            if (typeof serializeCurrentPage === 'function' && state.pages && state.pages[state.currentPageIndex]) {
                state.pages[state.currentPageIndex] = serializeCurrentPage();
            }
            const paperEl = document.getElementById('paper');
            const scheduleFn = (typeof window.scheduleThumbnailGenerate === 'function')
                ? window.scheduleThumbnailGenerate
                : (typeof generateThumbnail === 'function' ? generateThumbnail : null);
            if (!scheduleFn) return;
            if (typeof window.isPaperPairedSpread === 'function' && window.isPaperPairedSpread(paperEl)) {
                const leftIdx = parseInt(paperEl.dataset.spreadLeftIndex, 10);
                const rightIdx = parseInt(paperEl.dataset.spreadRightIndex, 10);
                if (!Number.isNaN(leftIdx)) scheduleFn(leftIdx);
                if (!Number.isNaN(rightIdx) && rightIdx !== leftIdx) scheduleFn(rightIdx);
                return;
            }
            scheduleFn(state.currentPageIndex);
        }, 120);
    };

    console.log("✅ Anti-Lag successfully applied.");
})();


(function installDragAndDrop() {
    function isFileDrag(e) {
        if (!e.dataTransfer) return false;
        const types = e.dataTransfer.types;
        return (types && (types.includes('Files') || types.includes('application/x-moz-file'))) || 
               (e.dataTransfer.files && e.dataTransfer.files.length > 0);
    }

    ['dragenter', 'dragover', 'dragleave'].forEach(eventName => {
        document.body.addEventListener(eventName, function(e) {
            if (isFileDrag(e)) {
                e.preventDefault();
                e.stopPropagation();
            }
        }, false);
    });

    document.body.addEventListener('drop', function(e) {
        if (isFileDrag(e)) {
            e.preventDefault();
            e.stopPropagation();
            handleDrop(e);
        }
    }, false);

    async function handleDrop(e) {
        const dt = e.dataTransfer;
        const files = dt.files;
        if (!files || files.length === 0) return;

        const allDropped = Array.from(files);
        const tiffFiles = [];
        const imageFiles = [];
        const otherFiles = [];

        for (let i = 0; i < allDropped.length; i++) {
            const f = allDropped[i];
            if (window.OP_TIFF && await window.OP_TIFF.isTiffFileOrMagic(f)) {
                tiffFiles.push(f);
            } else if (f.type && f.type.startsWith('image/')) {
                imageFiles.push(f);
            } else {
                otherFiles.push(f);
            }
        }

        const allImageLike = imageFiles.concat(tiffFiles);

        // --- A. HANDLE IMAGES & TIFFS (SMART SWAP OR BATCH) ---
        if (allImageLike.length > 0) {
            if (typeof DashboardSystem !== 'undefined' && DashboardSystem && typeof DashboardSystem.close === 'function') {
                try { DashboardSystem.close(); } catch (err) {}
            }

            let selectedTargets = [];
            if (state.multiSelected && state.multiSelected.length > 0) {
                selectedTargets = state.multiSelected.filter(el => el.getAttribute('data-type') === 'image' || (window.getElementContentImage ? window.getElementContentImage(el) : Array.from(el.querySelectorAll('img')).find(img => !img.closest('.element-border-art, .border-art-wrapper, #native-border-art-border'))));
            } else if (state.selectedEl && (state.selectedEl.getAttribute('data-type') === 'image' || (window.getElementContentImage ? window.getElementContentImage(state.selectedEl) : Array.from(state.selectedEl.querySelectorAll('img')).find(img => !img.closest('.element-border-art, .border-art-wrapper, #native-border-art-border'))))) {
                selectedTargets = [state.selectedEl];
            }

            const paperEl = document.getElementById('paper');
            const rect = paperEl ? paperEl.getBoundingClientRect() : { left: 0, top: 0 };
            const scale = typeof getScale === 'function' ? getScale() : 1;
            let dropX = (e.clientX - rect.left) / scale;
            let dropY = (e.clientY - rect.top) / scale;

            // If dropping exactly 1 image/TIFF onto a single selected target/placeholder
            if (allImageLike.length === 1 && selectedTargets.length === 1) {
                const target = selectedTargets[0];
                if (tiffFiles.length === 1 && window.OP_TIFF && typeof window.OP_TIFF.handleDropOnTarget === 'function') {
                    window.OP_TIFF.handleDropOnTarget(tiffFiles[0], target, { x: dropX, y: dropY });
                    return;
                }
                const img = target.querySelector('.element-content img') || target.querySelector('img');
                if (img && imageFiles.length === 1) {
                    const reader = new FileReader();
                    reader.onload = function(evt) {
                        img.src = evt.target.result;
                        const finishSwap = () => {
                            if (typeof updateThumbnails === 'function') updateThumbnails();
                            if (typeof pushHistory === 'function') pushHistory();
                        };
                        if (typeof window.applyProportionalCoverFit === 'function') {
                            window.applyProportionalCoverFit(target, img, finishSwap);
                        } else {
                            img.removeAttribute('crossorigin');
                            img.style.objectFit = 'fill';
                            target.removeAttribute('data-is-placeholder');
                            finishSwap();
                        }
                    };
                    reader.readAsDataURL(imageFiles[0]);
                    return;
                }
            }

            // Route TIFFs (or mixed image + TIFF drops) through OP_TIFF for silent single-page + queued multi-page handling
            if (tiffFiles.length > 0 && window.OP_TIFF && typeof window.OP_TIFF.handleMixedImageBatch === 'function') {
                window.OP_TIFF.handleMixedImageBatch(allImageLike, { x: dropX, y: dropY }, { context: 'canvas-drop' });
            } else if (typeof window.handleBatchImageFiles === 'function') {
                window.handleBatchImageFiles(imageFiles, { x: dropX, y: dropY });
            } else if (imageFiles.length === 1 && typeof window.insertSmartImage === 'function') {
                const reader = new FileReader();
                reader.onload = function(evt) {
                    window.insertSmartImage(evt.target.result, null, { x: dropX, y: dropY });
                };
                reader.readAsDataURL(imageFiles[0]);
            }
        }

        if (otherFiles.length > 0 && typeof DashboardSystem !== 'undefined' && DashboardSystem && typeof DashboardSystem.close === 'function') {
            try { DashboardSystem.close(); } catch (err) {}
        }

        otherFiles.forEach(file => {
            const fileName = file.name.toLowerCase();
            
            // --- B. HANDLE PDF DOCUMENTS (.pdf) ---
            if (fileName.endsWith('.pdf')) {
                if (typeof openPdfDocument === 'function') openPdfDocument(file);
            }

            // --- C. HANDLE PUBLISHER FILES (.pub, .pubx) ---
            else if (fileName.endsWith('.pub') || fileName.endsWith('.pubx')) {
                if (typeof uploadAndConvertPub === 'function') uploadAndConvertPub(file);
            } 
            
            // --- D. HANDLE WORD DOCUMENTS (.doc, .docx) ---
            else if (fileName.endsWith('.doc') || fileName.endsWith('.docx')) {
                if (typeof uploadAndConvertDoc === 'function') uploadAndConvertDoc(file);
            } 
            
            // --- D. HANDLE OPENPUBLISHER NATIVE FILES (.json, .opub) ---
            else if (fileName.endsWith('.json') || fileName.endsWith('.opub')) {
                const reader = new FileReader();
                window._pendingOpenedOpubName = file.name;
                reader.onload = window.handlePublisherFileLoad;
                reader.readAsText(file);
            }
            
            // --- E. HANDLE EXCEL / CSV / TSV SPREADSHEETS (.xls, .xlsx, .csv, .tsv) ---
            else if (fileName.endsWith('.xls') || fileName.endsWith('.xlsx') || fileName.endsWith('.csv') || fileName.endsWith('.tsv')) {
                if (typeof uploadAndConvertExcel === 'function') uploadAndConvertExcel(file, fileName);
            }
        });
    }
})();
(function initAboutBox() {
    // 1. Automatically inject the "About" button into the "File" ribbon tab
    function injectButton() {
        const fileRibbon = document.getElementById('ribbon-file');
        if (fileRibbon && !document.getElementById('about-btn-group')) {
            const aboutGroup = document.createElement('div');
            aboutGroup.id = 'about-btn-group';
            aboutGroup.className = 'group';
            aboutGroup.innerHTML = `
                <div class="tool-btn" onclick="window.showKnowledgeBase()"><img src="ui/icons/kb.webp?v=5.34.6" style="width:22px; height:22px; object-fit:contain; pointer-events:none; margin-bottom: 0px; filter: hue-rotate(var(--ui-theme-hue-shift, 0deg)) grayscale(var(--ui-theme-grayscale, 0%));">Knowledge<br>Base</div>
                <div class="tool-btn" onclick="window.showAboutDialog()"><i class="fas fa-info-circle"></i>About</div>
                <div class="group-label">Help</div>
            `;
            fileRibbon.appendChild(aboutGroup);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', injectButton);
    } else {
        injectButton();
    }

    // 2. Render the Knowledge Base Dialog
    window.showKnowledgeBase = function() {
        const kbHtml = `<iframe src="https://kb.openpublisher.app/?in_app=true" style="width:100%; height:100%; min-height:500px; border:none; display:block;"></iframe>`;
        DialogSystem.show('Knowledge Base', kbHtml, null, true);
        
        const dialogBox = document.getElementById('custom-dialog-box');
        if(dialogBox) {
            // Decouple from flex centering so CSS resize works naturally from the top-left anchor
            const w = 1200;
            const h = window.innerHeight * 0.85;
            const left = Math.max(0, (window.innerWidth - w) / 2);
            const top = Math.max(0, (window.innerHeight - h) / 2);
            
            dialogBox.style.position = 'absolute';
            dialogBox.style.left = left + 'px';
            dialogBox.style.top = top + 'px';
            
            // Set dimensions and enable native resizing
            dialogBox.style.width = '1200px';
            dialogBox.style.height = '85vh';
            dialogBox.style.maxWidth = '95vw';
            dialogBox.style.maxHeight = '95vh';
            dialogBox.style.resize = 'both';
            dialogBox.style.overflow = 'hidden'; // Required for CSS resize property to work
            
            const body = dialogBox.querySelector('.custom-dialog-body');
            if (body) { 
                body.style.padding = '0'; 
                body.style.height = 'calc(100% - 40px)'; // Account for header
                body.style.overflow = 'hidden'; 
            }
            
            // Hide the OK/Cancel footer entirely
            const footer = dialogBox.querySelector('.custom-dialog-footer');
            if (footer) {
                footer.style.display = 'none';
            }
        }
    };

    // 3. Render the Custom About Dialog
    window.showAboutDialog = function() {
        const aboutHtml = `
            <style>
                #custom-dialog-box:has(.about-container) {
                    width: min(640px, 94vw) !important;
                    max-width: 640px !important;
                    max-height: 90vh !important;
                    display: flex !important;
                    flex-direction: column !important;
                    overflow: hidden !important;
                }
                #custom-dialog-box:has(.about-container) .custom-dialog-header {
                    flex-shrink: 0 !important;
                }
                #custom-dialog-box:has(.about-container) .custom-dialog-body {
                    flex: 1 1 auto !important;
                    min-height: 0 !important;
                    overflow-y: auto !important;
                    padding: 14px 20px 10px !important;
                    gap: 0 !important;
                }
                #custom-dialog-box:has(.about-container) .custom-dialog-footer {
                    flex-shrink: 0 !important;
                    padding: 10px 20px 14px !important;
                    flex-wrap: wrap !important;
                    gap: 8px 12px !important;
                    border-top: 1px solid var(--ui-border, #e2e8f0) !important;
                }
                body.dark-mode #custom-dialog-box:has(.about-container) .custom-dialog-footer {
                    border-top-color: var(--ui-border, #334155) !important;
                }

                .about-container { font-family: 'Segoe UI', Roboto, Helvetica, sans-serif; color: #334155; text-align: center; padding: 2px 0 0; box-sizing: border-box; width: 100%; }
                .about-header { margin-bottom: 10px; }
                
                /* Increased Title & Logo Size */
                .about-title { font-size: 34px; font-weight: 700; color: var(--ui-theme-color); display: flex; align-items: center; justify-content: center; gap: 11px; line-height: 1.1; }
                .about-title i { font-size: 40px; }
                
                .about-subtitle { font-size: 14.5px; color: #64748b; font-weight: 500; margin-top: 4px; }
                .about-version-link {
                    color: inherit; text-decoration: none;
                    transition: color 0.15s ease;
                }
                .about-version-link:hover {
                    color: var(--ui-theme-color, #007670);
                    text-decoration: underline;
                }
                body.dark-mode .about-version-link:hover {
                    color: color-mix(in srgb, var(--ui-theme-color, #14b8a6) 80%, white) !important;
                }
                .about-desc { font-size: 13px; line-height: 1.52; margin-bottom: 11px; padding: 0 8px; }
                .about-ext-chip {
                    display: inline-block;
                    padding: 0 6px;
                    border-radius: 5px;
                    font-weight: 500;
                    font-size: 12.5px;
                    line-height: 1.45;
                    margin: 0 1px;
                    color: #1e293b;
                }
                .about-ext-chip.ext-pdf { background: #f2e6ed; color: #1e293b; }
                .about-ext-chip.ext-pub { background: #f6e7e3; color: #1e293b; }
                .about-ext-chip.ext-doc { background: #e1efeb; color: #1e293b; }
                .about-ext-chip.ext-docx { background: #e5e7f7; color: #1e293b; }
                .about-action-btn { box-shadow: 0 3px 8px rgba(15, 23, 42, 0.16); }
                .about-yt-btn {
                    display: inline-flex; align-items: center; gap: 6px; padding: 8px 16px;
                    background: #FF424D; color: #fff; border-radius: 20px; text-decoration: none;
                    font-weight: 600; font-size: 13px; transition: background-color 0.2s ease, opacity 0.2s ease;
                }
                .about-yt-btn:hover { background: #e03640; color: #fff; text-decoration: none; }

                /* Compact Directory Row (Option A) */
                .about-directories-row {
                    display: flex; align-items: center; justify-content: center; flex-wrap: wrap;
                    gap: 3px 6px; margin: 3px 0 4px; padding: 2px 6px;
                    font-size: 11.5px; line-height: 1.35; color: #64748b;
                }
                .about-directories-label {
                    font-weight: 600; color: #475569; margin-inline-end: 2px;
                }
                .about-directory-link {
                    display: inline-flex; align-items: center; gap: 5px;
                    color: #334155; text-decoration: none; font-weight: 600;
                    padding: 1px 4px; border-radius: 4px;
                    transition: color 0.15s ease, background-color 0.15s ease;
                }
                .about-directory-icon {
                    width: 14px; height: 14px; border-radius: 3px; object-fit: contain;
                    display: block; flex-shrink: 0;
                }
                .about-directory-fallback {
                    font-size: 12px; width: 14px; text-align: center;
                    flex-shrink: 0; opacity: 0.8;
                }
                .about-directory-link:hover {
                    color: var(--ui-theme-color, #007670);
                    background: color-mix(in srgb, var(--ui-theme-color, #007670) 10%, transparent);
                    text-decoration: underline;
                }
                
                /* ywa.app Compact Sponsor Bar */
                .ywa-card {
                    display: flex; align-items: center; gap: 8px; padding: 3px 12px 3px 9px;
                    min-height: 28px; width: 100%; box-sizing: border-box;
                    background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 999px;
                    text-align: left; transition: all 0.2s ease; margin-bottom: 4px;
                }
                .ywa-card:hover { border-color: #94a3b8; background: #f1f5f9; }
                .ywa-logo { width: 22px; height: 22px; object-fit: contain; flex-shrink: 0; border-radius: 4px; }
                .ywa-info { flex: 1; display: flex; align-items: baseline; gap: 5px; min-width: 0; white-space: nowrap; overflow: hidden; }
                .ywa-title { font-weight: 600; font-size: 12px; color: #0f172a; margin: 0; flex-shrink: 0; }
                .ywa-desc { font-size: 11px; color: #475569; line-height: 1.3; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
                .ywa-link { color: #0ea5e9; text-decoration: none; font-weight: 600; transition: color 0.2s; }
                .ywa-link:hover { text-decoration: underline; color: #0284c7; }

                /* Integrated Green Donate Buttons */
                .about-donate-container { display: flex; flex-direction: column; gap: 4px; opacity: 0; align-items: flex-start; }
                .about-donate-label { font-size: 10px; color: #64748b; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; padding-left: 2px; }
                .about-donate-btns-wrapper { display: flex; gap: 8px; }
                .about-donate-btn {
                    display: inline-flex; align-items: center; justify-content: center; gap: 6px;
                    color: #ffffff; padding: 6px 14px; border-radius: 4px;
                    text-decoration: none; font-weight: 600; font-size: 13px; white-space: nowrap;
                    transition: all 0.2s; border: none; cursor: pointer; 
                }
                .patreon-btn { background: #FF424D; }
                .patreon-btn:hover { background: #e03640; color: white; text-decoration: none; }
                .paypal-btn { background: #0079C1; }
                .paypal-btn:hover { background: #005a9c; color: white; text-decoration: none; }

                /* Footer Dev Links (GitHub, CodePen & Status) */
                .about-center-links { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 14px; opacity: 0; align-items: center; }
                .about-footer-link {
                    display: inline-flex; align-items: center; gap: 6px;
                    color: #64748b; text-decoration: none; font-size: 13px; font-weight: 600;
                    transition: color 0.2s; white-space: nowrap;
                }
                .about-footer-link:hover { color: #0f172a; text-decoration: none; }
                .about-footer-link i { font-size: 15px; }
                .about-status-dot {
                    width: 8px; height: 8px; border-radius: 50%;
                    background: #10b981;
                    box-shadow: 0 0 0 2px rgba(16, 185, 129, 0.22);
                    display: inline-block; flex-shrink: 0;
                }

                /* Active Contributors Section */
                .about-contributors-section { text-align: left; margin-top: 8px; margin-bottom: 4px; }
                .about-contrib-label {
                    font-size: 10px; font-weight: 700; text-transform: uppercase;
                    letter-spacing: 0.05em; color: #1e293b; margin-bottom: 6px; padding-left: 2px;
                    display: flex; align-items: center; gap: 5px;
                }
                .about-contributors-grid {
                    display: grid;
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    gap: 6px 10px;
                    box-sizing: border-box;
                    padding: 2px;
                }
                .contributor-badge {
                    display: flex; align-items: center; gap: 7px; padding: 2px 6px 2px 2px; min-height: 26px; box-sizing: border-box;
                    background: transparent; border: 1px solid transparent; border-radius: 999px;
                    text-decoration: none; color: inherit; transition: all 0.15s ease; min-width: 0;
                    position: relative;
                }
                .contributor-badge:hover {
                    background: rgba(148, 163, 184, 0.12);
                    border-color: rgba(148, 163, 184, 0.28);
                    text-decoration: none;
                }
                .contributor-badge.core {
                    padding: 2px 9px 2px 2px;
                    background: color-mix(in srgb, var(--ui-theme-color) 8%, #ffffff);
                    border-color: color-mix(in srgb, var(--ui-theme-color) 35%, #cbd5e1);
                }
                .contributor-badge.core:hover {
                    background: color-mix(in srgb, var(--ui-theme-color) 15%, #ffffff);
                    border-color: var(--ui-theme-color);
                }
                .contributor-badge.core .contributor-name {
                    color: var(--ui-theme-color);
                }
                .contributor-badge.gray-pill {
                    padding: 2px 9px 2px 2px;
                    background: #f1f5f9;
                    border-color: #cbd5e1;
                }
                .contributor-badge.gray-pill:hover {
                    background: #e2e8f0;
                    border-color: #94a3b8;
                }
                .contributor-badge.gemini-pill {
                    background: linear-gradient(90deg, rgba(219, 234, 254, 0.72) 0%, rgba(237, 233, 254, 0.78) 55%, rgba(250, 232, 255, 0.68) 100%);
                    border: 1px solid rgba(167, 139, 250, 0.45);
                    border-radius: 999px;
                    padding: 2px 10px 2px 8px;
                    min-height: 26px;
                }
                .contributor-badge.gemini-pill:hover {
                    background: linear-gradient(90deg, rgba(219, 234, 254, 0.92) 0%, rgba(237, 233, 254, 0.95) 55%, rgba(250, 232, 255, 0.88) 100%);
                    border-color: rgba(139, 92, 246, 0.65);
                }
                .contributor-avatar {
                    width: 22px; height: 22px; display: flex; align-items: center; justify-content: center;
                    flex-shrink: 0; border-radius: 50%; overflow: hidden;
                }
                .contributor-avatar-img {
                    width: 22px; height: 22px; border-radius: 50%; object-fit: cover; display: block;
                    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.15);
                }
                .contributor-monogram {
                    width: 22px; height: 22px; border-radius: 50%;
                    display: inline-flex; align-items: center; justify-content: center;
                    color: #ffffff; font-size: 11px; font-weight: 700; line-height: 1;
                    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.14);
                }
                .contributor-badge.gemini-pill .contributor-avatar { width: 14px; height: 14px; border-radius: 0; overflow: visible; }
                .contributor-meta { display: flex; align-items: baseline; gap: 4px; min-width: 0; overflow: hidden; white-space: nowrap; }
                .contributor-name { font-size: 12px; font-weight: 600; color: #0f172a; flex-shrink: 0; }
                .contributor-sep { font-size: 10px; color: #64748b; flex-shrink: 0; }
                .contributor-role { font-size: 10.5px; color: #475569; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

                body.dark-mode .about-ext-chip.ext-pdf { background: rgba(244, 182, 212, 0.16); color: #e2e8f0; }
                body.dark-mode .about-ext-chip.ext-pub { background: rgba(251, 182, 172, 0.16); color: #e2e8f0; }
                body.dark-mode .about-ext-chip.ext-doc { background: rgba(153, 246, 228, 0.14); color: #e2e8f0; }
                body.dark-mode .about-ext-chip.ext-docx { background: rgba(196, 181, 253, 0.16); color: #e2e8f0; }
                body.dark-mode .contributor-badge:hover { background: rgba(255, 255, 255, 0.08) !important; border-color: rgba(255, 255, 255, 0.18) !important; }
                body.dark-mode .contributor-badge.core {
                    background: color-mix(in srgb, var(--ui-theme-color) 16%, var(--ui-bg, #1e293b)) !important;
                    border-color: color-mix(in srgb, var(--ui-theme-color) 48%, var(--ui-border, #334155)) !important;
                }
                body.dark-mode .contributor-badge.core:hover {
                    background: color-mix(in srgb, var(--ui-theme-color) 25%, var(--ui-bg, #1e293b)) !important;
                    border-color: var(--ui-theme-color) !important;
                }
                body.dark-mode .contributor-badge.core .contributor-name {
                    color: color-mix(in srgb, var(--ui-theme-color) 78%, white) !important;
                }
                body.dark-mode .contributor-badge.gray-pill {
                    background: rgba(148, 163, 184, 0.14) !important;
                    border-color: rgba(148, 163, 184, 0.34) !important;
                }
                body.dark-mode .contributor-badge.gray-pill:hover {
                    background: rgba(148, 163, 184, 0.24) !important;
                    border-color: rgba(148, 163, 184, 0.52) !important;
                }
                body.dark-mode .contributor-badge.gemini-pill {
                    background: linear-gradient(90deg, rgba(59, 130, 246, 0.2) 0%, rgba(139, 92, 246, 0.22) 55%, rgba(217, 70, 239, 0.18) 100%) !important;
                    border-color: rgba(167, 139, 250, 0.45) !important;
                }
                body.dark-mode .contributor-name { color: var(--ui-text, #f1f5f9) !important; }
                body.dark-mode .contributor-role { color: color-mix(in srgb, var(--ui-text, #f1f5f9) 72%, transparent) !important; }
                body.dark-mode .contributor-sep { color: color-mix(in srgb, var(--ui-text, #f1f5f9) 45%, transparent) !important; }
                body.dark-mode .about-contrib-label { color: color-mix(in srgb, var(--ui-text, #f1f5f9) 85%, transparent) !important; }

                /* Supporters of Open Source Card */
                .about-supporters-card {
                    margin-top: 8px;
                    padding: 8px 12px;
                    border-radius: 10px;
                    background: #f8fafc;
                    border: 1px solid #cbd5e1;
                    text-align: left;
                }
                .about-supporters-header {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 8px;
                    margin-bottom: 7px;
                }
                .about-supporters-title {
                    font-size: 10px;
                    font-weight: 700;
                    text-transform: uppercase;
                    letter-spacing: 0.05em;
                    color: #0f172a;
                    display: inline-flex;
                    align-items: center;
                    gap: 5px;
                }
                .about-supporters-list {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 6px;
                }
                .about-supporter-pill {
                    display: inline-flex;
                    align-items: center;
                    gap: 7px;
                    padding: 4px 10px 4px 5px;
                    border-radius: 999px;
                    background: #ffffff;
                    border: 1px solid #cbd5e1;
                    font-size: 12.5px;
                    color: #0f172a;
                    box-shadow: 0 1px 2px rgba(15, 23, 42, 0.05);
                }
                .about-supporter-avatar {
                    width: 22px;
                    height: 22px;
                    border-radius: 50%;
                    object-fit: cover;
                    display: block;
                    flex-shrink: 0;
                }
                .about-supporter-badge {
                    font-size: 11px;
                    font-weight: 600;
                    color: #115e59;
                    background: #f0fdfa;
                    border: 1px solid #99f6e4;
                    border-radius: 6px;
                    padding: 1px 7px;
                    line-height: 1.35;
                }
                body.dark-mode .about-supporters-card {
                    background: color-mix(in srgb, var(--ui-theme-color, #14b8a6) 14%, var(--ui-bg, #1e293b)) !important;
                    border-color: color-mix(in srgb, var(--ui-theme-color, #14b8a6) 42%, var(--ui-border, #334155)) !important;
                }
                body.dark-mode .about-supporters-title {
                    color: color-mix(in srgb, var(--ui-text, #f1f5f9) 88%, transparent) !important;
                }
                body.dark-mode .about-supporter-pill {
                    background: var(--ui-bg, #0f172a) !important;
                    border-color: var(--ui-border, #334155) !important;
                    color: var(--ui-text, #f1f5f9) !important;
                }
                body.dark-mode .about-supporter-badge {
                    background: rgba(20, 184, 166, 0.16) !important;
                    border-color: rgba(45, 212, 191, 0.4) !important;
                    color: #99f6e4 !important;
                }
                body.dark-mode .about-container,
                body.dark-mode .about-desc {
                    color: var(--ui-text, #e2e8f0) !important;
                }
                body.dark-mode .about-subtitle,
                body.dark-mode .about-donate-label,
                body.dark-mode .about-footer-link {
                    color: color-mix(in srgb, var(--ui-text, #f1f5f9) 68%, transparent) !important;
                }
                body.dark-mode .about-footer-link:hover {
                    color: var(--ui-text, #ffffff) !important;
                }
                body.dark-mode .ywa-card {
                    background: rgba(148, 163, 184, 0.12) !important;
                    border-color: rgba(148, 163, 184, 0.3) !important;
                }
                body.dark-mode .ywa-card:hover {
                    background: rgba(148, 163, 184, 0.2) !important;
                    border-color: rgba(148, 163, 184, 0.48) !important;
                }
                body.dark-mode .ywa-title { color: var(--ui-text, #f1f5f9) !important; }
                body.dark-mode .ywa-desc { color: color-mix(in srgb, var(--ui-text, #f1f5f9) 72%, transparent) !important; }
                body.dark-mode .about-directories-row { color: color-mix(in srgb, var(--ui-text, #f1f5f9) 62%, transparent) !important; }
                body.dark-mode .about-directories-label { color: color-mix(in srgb, var(--ui-text, #f1f5f9) 76%, transparent) !important; }
                body.dark-mode .about-directory-link { color: color-mix(in srgb, var(--ui-text, #f1f5f9) 90%, transparent) !important; }
                body.dark-mode .about-directory-link:hover {
                    color: color-mix(in srgb, var(--ui-theme-color, #14b8a6) 80%, white) !important;
                    background: rgba(255, 255, 255, 0.08) !important;
                }

                /* RTL Layout Parity */
                html[dir="rtl"] .about-contributors-section,
                html[dir="rtl"] .about-supporters-card,
                html[dir="rtl"] .ywa-card {
                    text-align: right;
                }
                html[dir="rtl"] .about-contrib-label,
                html[dir="rtl"] .about-donate-label {
                    padding-left: 0;
                    padding-right: 2px;
                }
                html[dir="rtl"] .ywa-card {
                    padding: 3px 9px 3px 12px;
                }
                html[dir="rtl"] .contributor-badge {
                    padding: 2px 2px 2px 6px;
                }
                html[dir="rtl"] .contributor-badge.core,
                html[dir="rtl"] .contributor-badge.gray-pill {
                    padding: 2px 2px 2px 9px;
                }
                html[dir="rtl"] .contributor-badge.gemini-pill {
                    padding: 2px 8px 2px 10px;
                }
                html[dir="rtl"] .about-directory-link {
                    direction: ltr;
                    unicode-bidi: isolate;
                }
                html[dir="rtl"] .contributor-name {
                    direction: ltr;
                    unicode-bidi: isolate;
                }
                html[dir="rtl"] .about-supporter-pill {
                    padding: 4px 5px 4px 10px;
                }

                /* Responsive Narrow Viewport Collapse */
                @media (max-width: 560px) {
                    .about-contributors-grid {
                        grid-template-columns: 1fr;
                    }
                    .about-title {
                        font-size: 28px;
                    }
                    .about-title i {
                        font-size: 34px;
                    }
                }
            </style>

            <div class="about-container">
                <div class="about-header">
                    <div class="about-title"><i class="v5-logo-icon"></i> Open Publisher</div>
                    <div class="about-subtitle"><span>Free Online Desktop Publishing Tool</span> &bull; <a href="https://github.com/rmellis/open-publisher/releases/latest" target="_blank" rel="noopener noreferrer" class="about-version-link" title="View Release Notes">v5.34.6</a></div>
                </div>
                
                <div class="about-desc">
                    <p style="margin: 0;">An open-source, no-signup alternative to traditional desktop publishing software. 
                    It is <strong>100% ad-free</strong> and completely free to use. Design flyers and documents locally in your browser, with support for 
                    editing <span class="about-ext-chip ext-pdf">.pdf</span> files directly, as well as <span class="about-ext-chip ext-pub">.pub</span>, <span class="about-ext-chip ext-doc">.doc</span>, and <span class="about-ext-chip ext-docx">.docx</span> files via cloud conversion.</p>
                    <div class="about-action-btns" style="display: flex; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap; margin-top: 10px;">
                        <a href="#" onclick="window.showKnowledgeBase(); return false;" class="about-action-btn about-kb-btn" style="display: inline-flex; align-items: center; gap: 6px; padding: 8px 16px; background: var(--ui-theme-color); color: #fff; border-radius: 20px; text-decoration: none; font-weight: 600; font-size: 13px; transition: opacity 0.2s;" onmouseover="this.style.opacity='0.85'" onmouseout="this.style.opacity='1'">
                            <img src="ui/icons/kb.webp?v=5.34.6" style="width:16px; height:16px; object-fit:contain; filter: brightness(0) invert(1);"> Open Knowledge Base
                        </a>
                        <a href="https://www.facebook.com/people/OpenPublisher-Free-Desktop-Publishing/61595980781121/" target="_blank" rel="noopener noreferrer" class="about-action-btn about-fb-btn" style="display: inline-flex; align-items: center; gap: 6px; padding: 8px 16px; background: #1877F2; color: #fff; border-radius: 20px; text-decoration: none; font-weight: 600; font-size: 13px; transition: opacity 0.2s;" onmouseover="this.style.opacity='0.85'" onmouseout="this.style.opacity='1'">
                            <i class="fab fa-facebook" style="font-size: 15px;"></i> Facebook Page
                        </a>
                        <a href="https://www.youtube.com/@OpenPublisher" target="_blank" rel="noopener noreferrer" class="about-action-btn about-yt-btn">
                            <i class="fab fa-youtube" style="font-size: 15px;"></i> YouTube
                        </a>
                    </div>
                </div>

                <div class="ywa-card">
                    <img src="https://proxy.duckduckgo.com/iu/?u=https://i.imgur.com/VkbZiaJ.png" alt="ywa.app Logo" class="ywa-logo">
                    <div class="ywa-info">
                        <div class="ywa-title">Featured on ywa.app</div>
                        <span class="contributor-sep">&middot;</span>
                        <div class="ywa-desc">
                            Zero-install web applications at <a href="https://ywa.app" target="_blank" class="ywa-link">ywa.app</a>
                        </div>
                    </div>
                </div>

                <div class="about-directories-row">
                    <span class="about-directories-label">Also listed on:</span>
                    <a href="https://rmellis.itch.io/open-publisher/" target="_blank" rel="noopener noreferrer" class="about-directory-link"><img src="https://www.google.com/s2/favicons?domain=itch.io&amp;sz=32" width="14" height="14" loading="lazy" alt="" class="about-directory-icon" onerror="this.style.display='none';this.nextElementSibling.style.display='inline-block';"><i class="fab fa-itch-io about-directory-fallback" style="display:none;" aria-hidden="true"></i>itch.io</a>
                    <span class="contributor-sep">&middot;</span>
                    <a href="https://sourceforge.net/projects/open-publisher/" target="_blank" rel="noopener noreferrer" class="about-directory-link"><img src="https://www.google.com/s2/favicons?domain=sourceforge.net&amp;sz=32" width="14" height="14" loading="lazy" alt="" class="about-directory-icon" onerror="this.style.display='none';this.nextElementSibling.style.display='inline-block';"><i class="fas fa-cube about-directory-fallback" style="display:none;" aria-hidden="true"></i>SourceForge</a>
                    <span class="contributor-sep">&middot;</span>
                    <a href="https://alternativeto.net/software/open-publisher/about/" target="_blank" rel="noopener noreferrer" class="about-directory-link"><img src="https://www.google.com/s2/favicons?domain=alternativeto.net&amp;sz=32" width="14" height="14" loading="lazy" alt="" class="about-directory-icon" onerror="this.style.display='none';this.nextElementSibling.style.display='inline-block';"><i class="fas fa-globe about-directory-fallback" style="display:none;" aria-hidden="true"></i>AlternativeTo</a>
                    <span class="contributor-sep">&middot;</span>
                    <a href="https://www.saashub.com/open-publisher" target="_blank" rel="noopener noreferrer" class="about-directory-link"><img src="https://www.google.com/s2/favicons?domain=saashub.com&amp;sz=32" width="14" height="14" loading="lazy" alt="" class="about-directory-icon" onerror="this.style.display='none';this.nextElementSibling.style.display='inline-block';"><i class="fas fa-cube about-directory-fallback" style="display:none;" aria-hidden="true"></i>SaaSHub</a>
                    <span class="contributor-sep">&middot;</span>
                    <a href="https://idmo.app/p/open-publisher" target="_blank" rel="noopener noreferrer" class="about-directory-link"><img src="https://www.google.com/s2/favicons?domain=idmo.app&amp;sz=32" width="14" height="14" loading="lazy" alt="" class="about-directory-icon" onerror="this.style.display='none';this.nextElementSibling.style.display='inline-block';"><i class="fas fa-globe about-directory-fallback" style="display:none;" aria-hidden="true"></i>idmo</a>
                </div>

                <div class="about-contributors-section">
                    <div class="about-contrib-label"><i class="fas fa-users" style="font-size: 10px; color: #475569;"></i> Active Contributors</div>
                    <div class="about-contributors-grid">
                        <a href="https://github.com/rmellis" target="_blank" rel="noopener noreferrer" class="contributor-badge core" title="@rmellis - Main Developer">
                            <div class="contributor-avatar">
                                <img src="https://avatars.githubusercontent.com/u/41447552?s=60&v=4" alt="@rmellis" class="contributor-avatar-img" onerror="this.style.display='none';this.nextElementSibling.style.display='inline-flex';">
                                <span class="contributor-monogram" style="display:none;background:var(--ui-theme-color,#0f766e);">R</span>
                            </div>
                            <div class="contributor-meta">
                                <span class="contributor-name">@rmellis</span>
                                <span class="contributor-sep">&middot;</span>
                                <span class="contributor-role">Main Developer</span>
                            </div>
                        </a>
                        <a href="https://github.com/Tallulah95" target="_blank" rel="noopener noreferrer" class="contributor-badge core" title="@tallulah95 - Main Designer & Tester">
                            <div class="contributor-avatar">
                                <img src="https://avatars.githubusercontent.com/u/78120197?s=64&v=4" alt="@tallulah95" class="contributor-avatar-img" onerror="this.style.display='none';this.nextElementSibling.style.display='inline-flex';">
                                <span class="contributor-monogram" style="display:none;background:var(--ui-theme-color,#0f766e);">T</span>
                            </div>
                            <div class="contributor-meta">
                                <span class="contributor-name">@tallulah95</span>
                                <span class="contributor-sep">&middot;</span>
                                <span class="contributor-role">Main Designer &amp; Tester</span>
                            </div>
                        </a>
                        <a href="https://github.com/anupamme" target="_blank" rel="noopener noreferrer" class="contributor-badge gray-pill" title="@anupamme - Security Fix">
                            <div class="contributor-avatar">
                                <img src="https://avatars.githubusercontent.com/u/667857?s=64&v=4" alt="@anupamme" class="contributor-avatar-img" onerror="this.style.display='none';this.nextElementSibling.style.display='inline-flex';">
                                <span class="contributor-monogram" style="display:none;background:#b94a58;">A</span>
                            </div>
                            <div class="contributor-meta">
                                <span class="contributor-name">@anupamme</span>
                                <span class="contributor-sep">&middot;</span>
                                <span class="contributor-role">Security Fix</span>
                            </div>
                        </a>
                        <a href="https://github.com/lucastucious" target="_blank" rel="noopener noreferrer" class="contributor-badge gray-pill" title="@lucastucious - DPI Feature Suggestion">
                            <div class="contributor-avatar">
                                <img src="https://avatars.githubusercontent.com/u/28046122?v=4" alt="@lucastucious" class="contributor-avatar-img" onerror="this.style.display='none';this.nextElementSibling.style.display='inline-flex';">
                                <span class="contributor-monogram" style="display:none;background:#8e61c6;">L</span>
                            </div>
                            <div class="contributor-meta">
                                <span class="contributor-name">@lucastucious</span>
                                <span class="contributor-sep">&middot;</span>
                                <span class="contributor-role">DPI Feature Suggestion</span>
                            </div>
                        </a>
                        <a href="https://github.com/Mohammed-OMAN2026" target="_blank" rel="noopener noreferrer" class="contributor-badge gray-pill" title="@Mohammed-OMAN2026 - Arabic UI Review">
                            <div class="contributor-avatar">
                                <img src="https://avatars.githubusercontent.com/u/354761037?v=4" alt="@Mohammed-OMAN2026" class="contributor-avatar-img" onerror="this.style.display='none';this.nextElementSibling.style.display='inline-flex';">
                                <span class="contributor-monogram" style="display:none;background:#0d9488;">M</span>
                            </div>
                            <div class="contributor-meta">
                                <span class="contributor-name">@Mohammed-OMAN2026</span>
                                <span class="contributor-sep">&middot;</span>
                                <span class="contributor-role">Arabic UI Review</span>
                            </div>
                        </a>
                        <a href="https://github.com/astraym66" target="_blank" rel="noopener noreferrer" class="contributor-badge gray-pill" title="@astraym66 - macOS &amp; Localization Testing">
                            <div class="contributor-avatar">
                                <img src="https://avatars.githubusercontent.com/u/227398247?v=4" alt="@astraym66" class="contributor-avatar-img" onerror="this.style.display='none';this.nextElementSibling.style.display='inline-flex';">
                                <span class="contributor-monogram" style="display:none;background:#dc2626;">A</span>
                            </div>
                            <div class="contributor-meta">
                                <span class="contributor-name">@astraym66</span>
                                <span class="contributor-sep">&middot;</span>
                                <span class="contributor-role">macOS &amp; Localization Testing</span>
                            </div>
                        </a>
                        <a href="https://gemini.google.com" target="_blank" rel="noopener noreferrer" class="contributor-badge gemini-pill" title="Gemini - Complex Problem Solver">
                            <div class="contributor-avatar">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="url(#gemini-sparkle-grad)" style="flex-shrink:0;">
                                    <defs>
                                        <linearGradient id="gemini-sparkle-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                                            <stop offset="0%" stop-color="#4285F4"/>
                                            <stop offset="50%" stop-color="#9B72CB"/>
                                            <stop offset="100%" stop-color="#D96570"/>
                                        </linearGradient>
                                    </defs>
                                    <path d="M12 0C12 6.627 6.627 12 0 12c6.627 0 12 5.373 12 12 0-6.627 5.373-12 12-12-6.627 0-12-5.373-12-12z"/>
                                </svg>
                            </div>
                            <div class="contributor-meta">
                                <span class="contributor-name">Gemini</span>
                                <span class="contributor-sep">&middot;</span>
                                <span class="contributor-role">Complex Problem Solver</span>
                            </div>
                        </a>
                    </div>
                </div>

                <div class="about-supporters-card">
                    <div class="about-supporters-header">
                        <span class="about-supporters-title"><i class="fas fa-heart" style="color: #e11d48; font-size: 10px;"></i> Supporters of Open Source</span>
                    </div>
                    <div class="about-supporters-list">
                        <div class="about-supporter-pill">
                            <img src="https://avatars.githubusercontent.com/u/179221565?s=64&v=4" alt="Frank Reibold" class="about-supporter-avatar" onerror="this.style.display='none';this.nextElementSibling.style.display='inline-flex';">
                            <span class="contributor-monogram" style="display:none;background:var(--ui-theme-color,#0f766e);">F</span>
                            <strong>Frank Reibold</strong>
                            <span class="contributor-sep">&middot;</span>
                            <span class="about-supporter-badge">Founding Supporter</span>
                        </div>
                    </div>
                </div>

                <div id="about-donate-btn" class="about-donate-container">
                    <div class="about-donate-label">Support the Project</div>
                    <div class="about-donate-btns-wrapper">
                        <a href="https://www.patreon.com/cw/OpenPublisher" target="_blank" class="about-donate-btn patreon-btn">
                            <i class="fab fa-patreon"></i> Patreon
                        </a>
                        <a href="https://www.paypal.com/cgi-bin/webscr?cmd=_xclick&business=ltait95@yahoo.co.uk&item_name=Support+Your+Web+Apps" target="_blank" class="about-donate-btn paypal-btn">
                            <i class="fab fa-paypal"></i> PayPal
                        </a>
                    </div>
                </div>
                
                <div id="about-center-links" class="about-center-links">
                    <a href="https://github.com/rmellis/open-publisher" target="_blank" rel="noopener noreferrer" class="about-footer-link">
                        <i class="fab fa-github"></i> GitHub
                    </a>
                    <a href="https://codepen.io/rmellis/pen/bNexPwL" target="_blank" rel="noopener noreferrer" class="about-footer-link">
                        <i class="fab fa-codepen"></i> CodePen
                    </a>
                    <a href="https://stats.openpublisher.app" target="_blank" rel="noopener noreferrer" class="about-footer-link" title="Live Service Status">
                        <span class="about-status-dot" aria-hidden="true"></span> Status
                    </a>
                </div>
            </div>
        `;

        if (typeof DialogSystem !== 'undefined') {
            DialogSystem.init(); 
            DialogSystem.show('About', aboutHtml, null, true);
        }

        // Bulletproof loop
        let moveAttempts = 0;
        const moveInterval = setInterval(() => {
            const donateBtn = document.getElementById('about-donate-btn');
            const centerLinks = document.getElementById('about-center-links');
            const actionRow = document.querySelector('.custom-dialog-footer');
            const dialogBox = document.getElementById('custom-dialog-box');

            if (donateBtn && centerLinks && actionRow && dialogBox) {
                // Lock the width so both contributor columns have generous horizontal room
                dialogBox.style.setProperty('width', 'min(640px, 94vw)', 'important');
                dialogBox.style.setProperty('max-width', '640px', 'important');

                // Adjust footer to perfectly split 3 elements: Left, Center Block, Right
                actionRow.style.display = 'flex';
                actionRow.style.justifyContent = 'space-between';
                actionRow.style.alignItems = 'center';
                actionRow.style.width = '100%';
                
                // Find the OK button
                const buttons = actionRow.querySelectorAll('button');
                let okBtn = null;
                buttons.forEach(b => { 
                    if (b.innerText.trim().toUpperCase() === 'OK' || b.innerText.trim().toUpperCase() === 'CLOSE') okBtn = b; 
                });
                if (!okBtn && buttons.length > 0) okBtn = buttons[buttons.length - 1];

                // Unhide the injected elements
                donateBtn.style.opacity = '1';
                centerLinks.style.opacity = '1';
                
                // Inject them in order BEFORE the OK button: [Donate] -> [Center Block] -> [OK]
                if (okBtn) {
                    actionRow.insertBefore(donateBtn, okBtn);
                    actionRow.insertBefore(centerLinks, okBtn);
                } else {
                    actionRow.appendChild(donateBtn);
                    actionRow.appendChild(centerLinks);
                }
                
                clearInterval(moveInterval); // Success! Stop looping.
            }

            moveAttempts++;
            if (moveAttempts > 20) {
                if (donateBtn) donateBtn.style.opacity = '1';
                if (centerLinks) centerLinks.style.opacity = '1';
                clearInterval(moveInterval);
            }
        }, 20); 
    };
})();


(function init3DViewMode() {
    function inject3DViewButton() {
        const viewRibbon = document.getElementById('ribbon-view');
        if (viewRibbon && !document.getElementById('3dview-btn-group')) {
            const viewGroup = document.createElement('div');
            viewGroup.id = '3dview-btn-group';
            viewGroup.className = 'group';
            viewGroup.innerHTML = `
                <div class="tool-btn" id="btn-ribbon-3dview" onclick="window.toggle3DView()"><i class="fas fa-cube"></i>3D View</div>
                <div class="group-label">Topology</div>
            `;
            viewRibbon.appendChild(viewGroup);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', inject3DViewButton);
    } else {
        inject3DViewButton();
    }

    // Ensure entering Multi-Page View cleanly exits 3D View so the snapshot is never orphaned
    function hookSetViewModeFor3D() {
        if (typeof window.setViewMode === 'function' && !window.setViewMode._op3dWrapped) {
            const origSetViewMode = window.setViewMode;
            const wrapped = function(mode) {
                if (mode === 'multipage' && window.is3DViewActive && typeof window.exit3DView === 'function') {
                    window.exit3DView();
                }
                return origSetViewMode.apply(this, arguments);
            };
            wrapped._op3dWrapped = true;
            window.setViewMode = wrapped;
        }
    }
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', hookSetViewModeFor3D);
    } else {
        hookSetViewModeFor3D();
    }

    const SELECTION_STRIP_SELECTOR = [
        '#selection-overlay-container',
        '.selected-overlay',
        '.element-quick-actions',
        '.resize-handle',
        '.rotate-handle',
        '.rotate-stick',
        '.crop-handle',
        '.selection-edge-drag',
        '.arrow-tip-container',
        '.op-toc-update-badge',
        '.pb-drag-handle',
        '#margin-guides',
        '.margin-guides',
        '.custom-guide',
        '.guide-line',
        '.baseline-guide',
        '[data-is-guide="true"]'
    ].join(', ');

    let activeSessionCleanup = null;
    let activeAnimateExit = null;
    let isExiting3DView = false;
    let exitAnimTimer = null;
    let exitRaf1 = null;
    let exitRaf2 = null;

    function shouldReduceMotion() {
        return typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    function clamp(val, min, max) {
        return Math.max(min, Math.min(max, val));
    }

    function isStructuralBaseElement(el, computedStyle) {
        if (!el || el.nodeType !== 1) return true;
        if (
            el.id === 'margin-guides' ||
            el.id === 'page-border' ||
            el.id === 'native-border-art-border' ||
            el.id === 'native-blueprint-border' ||
            el.tagName === 'CANVAS' ||
            el.getAttribute('data-is-border') === 'true' ||
            el.getAttribute('data-is-theme') === 'true' ||
            el.getAttribute('data-spread-chrome') === 'true' ||
            el.classList.contains('margin-guides') ||
            el.classList.contains('page-border-container') ||
            el.classList.contains('page-border-wrapper') ||
            el.classList.contains('op-theme-container') ||
            el.classList.contains('spread-half-layer') ||
            el.classList.contains('spread-fold-line') ||
            el.classList.contains('page-background')
        ) {
            return true;
        }
        if (el.querySelector && el.querySelector('.spread-fold-line')) {
            return true;
        }
        const pos = computedStyle ? computedStyle.position : window.getComputedStyle(el).position;
        return pos !== 'absolute';
    }

    function isMasterOrHfElement(el) {
        if (!el || el.nodeType !== 1) return false;
        return (
            el.classList.contains('master-page-element') ||
            el.classList.contains('op-hf-box') ||
            el.classList.contains('page-header') ||
            el.classList.contains('page-footer')
        );
    }

    function isSelectionOverlayNode(el) {
        if (!el || el.nodeType !== 1) return false;
        return (
            el.id === 'selection-overlay-container' ||
            el.id === 'margin-guides' ||
            el.classList.contains('selected-overlay') ||
            el.classList.contains('margin-guides') ||
            el.classList.contains('custom-guide') ||
            el.classList.contains('guide-line') ||
            el.classList.contains('baseline-guide') ||
            el.getAttribute('data-is-guide') === 'true'
        );
    }

    function boxesOverlap(a, b, insetPx) {
        const tol = insetPx || 0;
        return (
            (Math.min(a.right, b.right) - Math.max(a.left, b.left)) > tol &&
            (Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)) > tol
        );
    }

    function computeSmartAndZOrderLevels(entries) {
        // Stable sort by ascending computed zIndex, then DOM order
        entries.sort((a, b) => (a.zVal - b.zVal) || (a.domIndex - b.domIndex));

        const masterEntries = [];
        const normalEntries = [];
        entries.forEach((entry) => {
            if (entry.isMaster) masterEntries.push(entry);
            else normalEntries.push(entry);
        });

        // Master / Header-Footer elements sit on a subtle dedicated plane just above the paper base
        masterEntries.forEach((entry) => {
            entry.smartLevel = 0.6;
            entry.zorderLevel = 0.6;
            entry.groupSubOffsetPx = 0;
        });

        // Z-Order mode: sequential levels 1..N
        normalEntries.forEach((entry, idx) => {
            entry.zorderLevel = idx + 1;
        });

        // Smart Layers mode: group flat data-group-id siblings into cohesive elevation bands
        const groupUnitMap = new Map();
        const units = [];

        normalEntries.forEach((entry) => {
            if (entry.groupId) {
                let unit = groupUnitMap.get(entry.groupId);
                if (!unit) {
                    unit = {
                        members: [],
                        sortZ: entry.zVal,
                        firstDomIndex: entry.domIndex,
                        box: { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity },
                        level: 1
                    };
                    groupUnitMap.set(entry.groupId, unit);
                    units.push(unit);
                }
                unit.members.push(entry);
                unit.sortZ = Math.min(unit.sortZ, entry.zVal);
                unit.box.left = Math.min(unit.box.left, entry.box.left);
                unit.box.top = Math.min(unit.box.top, entry.box.top);
                unit.box.right = Math.max(unit.box.right, entry.box.right);
                unit.box.bottom = Math.max(unit.box.bottom, entry.box.bottom);
            } else {
                units.push({
                    members: [entry],
                    sortZ: entry.zVal,
                    firstDomIndex: entry.domIndex,
                    box: Object.assign({}, entry.box),
                    level: 1
                });
            }
        });

        units.sort((a, b) => (a.sortZ - b.sortZ) || (a.firstDomIndex - b.firstDomIndex));

        const placed = [];
        units.forEach((unit) => {
            let level = 1;
            for (let i = 0; i < placed.length; i++) {
                const prev = placed[i];
                if (boxesOverlap(unit.box, prev.box, 2)) {
                    level = Math.max(level, prev.level + 1);
                }
            }
            unit.level = level;
            placed.push(unit);

            unit.members.forEach((member, mIdx) => {
                member.smartLevel = level;
                member.groupSubOffsetPx = (unit.members.length > 1) ? (mIdx * 2) : 0;
            });
        });
    }

    window.is3DViewActive = false;

    window.exit3DView = function(options) {
        const opts = (options && typeof options === 'object') ? options : {};
        const wantAnimate = Boolean(opts.animate);

        const runImmediateCleanup = () => {
            if (exitRaf1 !== null) {
                cancelAnimationFrame(exitRaf1);
                exitRaf1 = null;
            }
            if (exitRaf2 !== null) {
                cancelAnimationFrame(exitRaf2);
                exitRaf2 = null;
            }
            if (exitAnimTimer !== null) {
                clearTimeout(exitAnimTimer);
                exitAnimTimer = null;
            }
            activeAnimateExit = null;
            try {
                if (typeof activeSessionCleanup === 'function') {
                    const fn = activeSessionCleanup;
                    activeSessionCleanup = null;
                    fn();
                    return;
                }
                const livePaper = document.getElementById('paper');
                if (livePaper) {
                    livePaper.style.opacity = '';
                    livePaper.style.pointerEvents = '';
                }
                const overlay = document.getElementById('native-3d-overlay');
                if (overlay) overlay.remove();
                const ribbonBtn = document.getElementById('btn-ribbon-3dview');
                if (ribbonBtn) ribbonBtn.classList.remove('active-tool');
                if (document.body) document.body.classList.remove('op-3d-active');
            } finally {
                if (document.body) document.body.classList.remove('op-3d-active');
                isExiting3DView = false;
                window.is3DViewActive = false;
            }
        };

        // If an exit animation is already running: second Escape or non-animated exit finalizes immediately
        if (isExiting3DView) {
            runImmediateCleanup();
            return;
        }

        if (wantAnimate && typeof activeAnimateExit === 'function') {
            isExiting3DView = true;
            try {
                activeAnimateExit(runImmediateCleanup);
            } catch (_) {
                runImmediateCleanup();
            }
            return;
        }

        runImmediateCleanup();
    };

    window.toggle3DView = function() {
        if (isExiting3DView) {
            window.exit3DView();
            return;
        }
        if (window.is3DViewActive) {
            window.exit3DView({ animate: true });
            return;
        }

        if (typeof state !== 'undefined' && state.viewMode === 'multipage' && typeof window.setViewMode === 'function') {
            window.setViewMode('single');
        }

        const livePaper = document.getElementById('paper');
        const viewport = document.getElementById('viewport');
        if (!livePaper || !viewport) return;

        // Clear selection overlays, floating toolbars, active focus, and DOM text selections before cloning
        if (typeof window.deselect === 'function') {
            window.deselect();
        }
        if (document.activeElement && typeof document.activeElement.blur === 'function') {
            try { document.activeElement.blur(); } catch (_) {}
        }
        if (window.getSelection) {
            try { window.getSelection().removeAllRanges(); } catch (_) {}
        }

        // Remember and hide body-level/fixed guide overlays, scratch-area guides & floating toolbars while 3D View is active
        const savedVisibility = [];
        const hideAndTrack = (el) => {
            if (!el || savedVisibility.some((item) => item.el === el)) return;
            savedVisibility.push({ el, prevDisplay: el.style.display });
            el.style.display = 'none';
        };
        [
            'margin-guide-overlay',
            'margin-guide-overlay-right',
            'grid-guide-overlay',
            'float-toolbar',
            'wa-float-toolbar',
            'pb-float-toolbar',
            'floating-return-to-page-btn'
        ].forEach((id) => {
            hideAndTrack(document.getElementById(id));
        });
        document.querySelectorAll('.custom-guide, .guide-line, .baseline-guide, [data-is-guide="true"]').forEach(hideAndTrack);
        if (document.body) document.body.classList.add('op-3d-active');

        const ribbonBtn = document.getElementById('btn-ribbon-3dview');
        if (ribbonBtn) ribbonBtn.classList.add('active-tool');

        // Measure live paper & elements before hiding #paper
        const livePaperCs = window.getComputedStyle(livePaper);
        const paperRect = livePaper.getBoundingClientRect();
        const paperW = parseFloat(livePaper.style.width) || livePaper.offsetWidth || 794;
        const paperH = parseFloat(livePaper.style.height) || livePaper.offsetHeight || 1123;
        const zoomScaleX = paperRect.width > 0 ? (paperRect.width / paperW) : ((typeof state !== 'undefined' && state.zoom) || 1);
        const zoomScaleY = paperRect.height > 0 ? (paperRect.height / paperH) : zoomScaleX;

        const paperClone = livePaper.cloneNode(true);
        paperClone.id = '3d-paper-clone';
        paperClone.setAttribute('data-no-i18n', 'true');

        // Pair direct children BEFORE stripping selection containers so index pairing is exact
        const liveChildren = Array.from(livePaper.children);
        const cloneChildren = Array.from(paperClone.children);
        const liftedEntries = [];
        const nodesToRemove = [];

        liveChildren.forEach((liveEl, idx) => {
            const cloneEl = cloneChildren[idx];
            if (!cloneEl) return;

            if (isSelectionOverlayNode(liveEl)) {
                nodesToRemove.push(cloneEl);
                return;
            }

            const liveCs = window.getComputedStyle(liveEl);
            if (liveCs.display === 'none' || liveCs.visibility === 'hidden') {
                cloneEl.style.display = 'none';
                return;
            }

            const origTransform = (liveEl.style.transform && liveEl.style.transform !== 'none')
                ? liveEl.style.transform.trim()
                : ((liveCs.transform && liveCs.transform !== 'none') ? liveCs.transform.trim() : '');

            if (isStructuralBaseElement(liveEl, liveCs)) {
                cloneEl.style.transform = origTransform ? `translateZ(0px) ${origTransform}` : 'translateZ(0px)';
                return;
            }

            const r = liveEl.getBoundingClientRect();
            const box = {
                left: (r.left - paperRect.left) / zoomScaleX,
                top: (r.top - paperRect.top) / zoomScaleY,
                right: (r.right - paperRect.left) / zoomScaleX,
                bottom: (r.bottom - paperRect.top) / zoomScaleY
            };

            const isMaster = isMasterOrHfElement(liveEl);
            const rawGroupId = liveEl.getAttribute('data-group-id');
            const groupId = (!isMaster && rawGroupId && rawGroupId.trim()) ? rawGroupId.trim() : '';

            cloneEl.classList.add('op-3d-lifted-layer');
            if (isMaster) {
                cloneEl.classList.add('op-3d-master-layer');
                cloneEl.classList.add('op-3d-lifted-master');
            }
            cloneEl.style.transformStyle = 'flat';
            cloneEl.style.willChange = 'transform';

            liftedEntries.push({
                clone: cloneEl,
                zVal: parseInt(liveCs.zIndex, 10) || 0,
                domIndex: idx,
                box,
                origTransform,
                isMaster,
                groupId,
                smartLevel: 1,
                zorderLevel: 1,
                groupSubOffsetPx: 0
            });
        });

        nodesToRemove.forEach((n) => n.remove());

        // Strip any remaining selection/handle/guide/edit artifacts inside the clone and lock strictly read-only
        paperClone.classList.remove('theme-baselines', 'theme-grid', 'show-boundaries', 'show-text-blocks');
        paperClone.querySelectorAll(SELECTION_STRIP_SELECTOR).forEach((n) => n.remove());
        paperClone.removeAttribute('contenteditable');
        try { paperClone.contentEditable = 'false'; } catch (_) {}
        try { paperClone.tabIndex = -1; } catch (_) {}
        paperClone.querySelectorAll('*').forEach((node) => {
            if (node.id) node.id = node.id + '-3d-clone';
            node.removeAttribute('contenteditable');
            try { node.contentEditable = 'false'; } catch (_) {}
            try { node.tabIndex = -1; } catch (_) {}
            node.style.userSelect = 'none';
            node.style.pointerEvents = 'none';
            if (['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(node.tagName)) {
                node.disabled = true;
            }
        });

        // Preserve real page background (including Master Page yellow tint, themes, gradients, borders)
        paperClone.style.width = paperW + 'px';
        paperClone.style.height = paperH + 'px';
        paperClone.style.opacity = '1';
        if (livePaperCs.backgroundColor && !livePaper.style.background && !livePaper.style.backgroundColor) {
            paperClone.style.backgroundColor = livePaperCs.backgroundColor;
        }
        paperClone.style.position = 'relative';
        paperClone.style.top = 'auto';
        paperClone.style.left = 'auto';
        paperClone.style.margin = '0';
        paperClone.style.transformOrigin = 'center center';
        paperClone.style.transformStyle = 'preserve-3d';
        paperClone.style.pointerEvents = 'none';
        paperClone.style.boxShadow = '0 26px 65px rgba(0, 0, 0, 0.28), 0 4px 16px rgba(0, 0, 0, 0.14)';

        computeSmartAndZOrderLevels(liftedEntries);

        // Compute auto-fit initial zoom from viewport vs paper dimensions (works for A4, 300 DPI, and Spreads)
        const computeAutoFitZoom = () => {
            const vpRect = viewport.getBoundingClientRect();
            const availW = Math.max(240, vpRect.width - 110);
            const availH = Math.max(200, vpRect.height - 165);
            const fit = Math.min(availW / (paperW * 1.15), availH / (paperH * 0.92), 1.0);
            return clamp(Math.round(fit * 100) / 100, 0.08, 3.0);
        };

        let defaultZoom = computeAutoFitZoom();
        let activeZoom = defaultZoom;
        let rotX = 55;
        let rotZ = -28;
        let panX = 0;
        let panY = 0;
        let layerMode = 'smart'; // 'smart' | 'zorder'
        let explodePct = 100;
        let outlinesOn = false;

        // Hide live paper cleanly
        livePaper.style.opacity = '0';
        livePaper.style.pointerEvents = 'none';
        window.is3DViewActive = true;

        // Build position:fixed overlay mounted on document.body synced to #viewport rect
        const overlay = document.createElement('div');
        overlay.id = 'native-3d-overlay';
        overlay.className = 'op-3d-overlay';

        const backdrop = document.createElement('div');
        backdrop.className = 'op-3d-backdrop';

        const stage = document.createElement('div');
        stage.className = 'op-3d-stage';
        stage.appendChild(paperClone);

        // Floating HUD bar matching #float-toolbar (frosted glass, teal border, draggable 6-dot grip, single row)
        const hud = document.createElement('div');
        hud.className = 'op-3d-hud';
        hud.innerHTML = `
            <div class="op-3d-drag-grip" id="op-3d-drag-handle" title="Drag to move" aria-label="Drag to move">
                <div class="grip-dots">
                    <span></span><span></span>
                    <span></span><span></span>
                    <span></span><span></span>
                </div>
            </div>
            <div class="op-3d-hud-group" role="group" aria-label="View Presets">
                <button type="button" class="op-3d-btn active" data-3d-preset="iso" title="Isometric 3D View">Iso</button>
                <button type="button" class="op-3d-btn" data-3d-preset="front" title="Front Elevation View">Front</button>
                <button type="button" class="op-3d-btn" data-3d-preset="top" title="Top-Down View">Top</button>
                <button type="button" class="op-3d-btn" data-3d-action="reset" title="Reset 3D Camera & Depth"><i class="fas fa-undo"></i><span>Reset</span></button>
            </div>
            <div class="op-3d-hud-sep"></div>
            <div class="op-3d-hud-group" role="group" aria-label="Layer Mode">
                <button type="button" class="op-3d-btn active" data-3d-mode="smart" title="Stack overlapping objects into compact smart layers">Smart Layers</button>
                <button type="button" class="op-3d-btn" data-3d-mode="zorder" title="Separate every layer sequentially by Z-order">Z-Order</button>
            </div>
            <div class="op-3d-hud-sep"></div>
            <div class="op-3d-depth-wrap">
                <span class="op-3d-depth-label">Depth</span>
                <input type="range" class="op-3d-depth-slider" min="0" max="200" step="5" value="100" title="Adjust 3D Layer Separation Depth" aria-label="Adjust 3D Layer Separation Depth">
                <span class="op-3d-depth-val" data-no-i18n="true">100%</span>
            </div>
            <div class="op-3d-hud-sep"></div>
            <button type="button" class="op-3d-btn" data-3d-action="outlines" aria-pressed="false" title="Toggle translucent layer outlines"><i class="fas fa-vector-square"></i><span>Outlines</span></button>
            <button type="button" class="op-3d-btn" id="op-3d-btn-orbit" data-3d-action="orbit" aria-pressed="false" title="Toggle smooth 360° auto-orbit"><i class="fas fa-sync-alt"></i><span>Orbit</span></button>
            <div class="op-3d-hud-group" role="group" aria-label="Zoom">
                <button type="button" class="op-3d-btn op-3d-btn-icon" data-3d-action="zoom-out" title="Zoom Out" aria-label="Zoom Out"><i class="fas fa-search-minus"></i></button>
                <button type="button" class="op-3d-btn op-3d-btn-icon" data-3d-action="zoom-in" title="Zoom In" aria-label="Zoom In"><i class="fas fa-search-plus"></i></button>
            </div>
            <span class="op-3d-layer-pill" id="op-3d-layer-pill">0 Layers</span>
            <button type="button" class="op-3d-btn-close" data-3d-action="close" title="Close 3D View (Esc)"><i class="fas fa-times"></i><span>Close 3D View</span></button>
        `;

        const hintBar = document.createElement('div');
        hintBar.className = 'op-3d-hint';
        hintBar.textContent = 'Drag to orbit • Right-drag or Shift+drag to pan • Scroll to zoom • Esc to close';

        overlay.appendChild(backdrop);
        overlay.appendChild(stage);
        overlay.appendChild(hud);
        overlay.appendChild(hintBar);

        let hudManuallyPositioned = false;
        const clampHudInsideOverlay = () => {
            if (!hudManuallyPositioned) return;
            const ovRect = overlay.getBoundingClientRect();
            const hRect = hud.getBoundingClientRect();
            const maxLeft = Math.max(8, ovRect.width - hRect.width - 8);
            const maxTop = Math.max(8, ovRect.height - hRect.height - 8);
            const curLeft = parseFloat(hud.style.left) || 8;
            const curTop = parseFloat(hud.style.top) || 8;
            hud.style.left = Math.round(clamp(curLeft, 8, maxLeft)) + 'px';
            hud.style.top = Math.round(clamp(curTop, 8, maxTop)) + 'px';
        };

        const syncOverlayRect = () => {
            const rect = viewport.getBoundingClientRect();
            overlay.style.top = Math.round(rect.top) + 'px';
            overlay.style.left = Math.round(rect.left) + 'px';
            overlay.style.width = Math.round(rect.width) + 'px';
            overlay.style.height = Math.round(rect.height) + 'px';
            clampHudInsideOverlay();
        };
        syncOverlayRect();
        document.body.appendChild(overlay);

        // Draggable 6-dot grip handler (Mouse + Touch, clamped inside #native-3d-overlay)
        const dragGrip = hud.querySelector('#op-3d-drag-handle');
        let isDraggingHud = false;
        let hudDragStartX = 0;
        let hudDragStartY = 0;
        let hudInitLeft = 0;
        let hudInitTop = 0;

        const beginHudDrag = (clientX, clientY) => {
            const ovRect = overlay.getBoundingClientRect();
            const hRect = hud.getBoundingClientRect();
            hudInitLeft = hRect.left - ovRect.left;
            hudInitTop = hRect.top - ovRect.top;
            hud.style.transform = 'none';
            hud.style.left = Math.round(hudInitLeft) + 'px';
            hud.style.top = Math.round(hudInitTop) + 'px';
            hudManuallyPositioned = true;
            isDraggingHud = true;
            hudDragStartX = clientX;
            hudDragStartY = clientY;
            if (dragGrip) dragGrip.classList.add('is-dragging');
        };

        const moveHudDrag = (clientX, clientY) => {
            if (!isDraggingHud) return;
            const ovRect = overlay.getBoundingClientRect();
            const hRect = hud.getBoundingClientRect();
            const maxLeft = Math.max(8, ovRect.width - hRect.width - 8);
            const maxTop = Math.max(8, ovRect.height - hRect.height - 8);
            const nextLeft = clamp(hudInitLeft + (clientX - hudDragStartX), 8, maxLeft);
            const nextTop = clamp(hudInitTop + (clientY - hudDragStartY), 8, maxTop);
            hud.style.left = Math.round(nextLeft) + 'px';
            hud.style.top = Math.round(nextTop) + 'px';
        };

        const endHudDrag = () => {
            if (!isDraggingHud) return;
            isDraggingHud = false;
            if (dragGrip) dragGrip.classList.remove('is-dragging');
        };

        const onHudGripMouseDown = (e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            beginHudDrag(e.clientX, e.clientY);
        };
        const onHudGripTouchStart = (e) => {
            if (!e.touches || e.touches.length !== 1) return;
            if (e.cancelable) e.preventDefault();
            e.stopPropagation();
            beginHudDrag(e.touches[0].clientX, e.touches[0].clientY);
        };
        const onHudGripTouchMove = (e) => {
            if (!isDraggingHud || !e.touches || e.touches.length === 0) return;
            if (e.cancelable) e.preventDefault();
            e.stopPropagation();
            moveHudDrag(e.touches[0].clientX, e.touches[0].clientY);
        };
        const onHudGripTouchEnd = (e) => {
            if (!isDraggingHud) return;
            e.stopPropagation();
            endHudDrag();
        };

        if (dragGrip) {
            dragGrip.addEventListener('mousedown', onHudGripMouseDown);
            dragGrip.addEventListener('touchstart', onHudGripTouchStart, { passive: false });
            dragGrip.addEventListener('touchmove', onHudGripTouchMove, { passive: false });
            dragGrip.addEventListener('touchend', onHudGripTouchEnd, { passive: true });
            dragGrip.addEventListener('touchcancel', onHudGripTouchEnd, { passive: true });
        }

        // Prevent HUD mouse/double-click events from bubbling into stage orbit or canvas listeners
        const onHudMouseDownStop = (e) => {
            e.stopPropagation();
        };
        hud.addEventListener('mousedown', onHudMouseDownStop);
        hud.addEventListener('dblclick', onHudMouseDownStop);

        let isAutoOrbiting = false;
        let orbitRafId = null;
        let lastOrbitTs = 0;
        let orbitBaseRotX = 55;
        let orbitStartRotX = 55;
        let orbitTraveledDeg = 0;
        let orbitElapsedSec = 0;

        const updateTransform = (animate) => {
            const useAnim = Boolean(animate && !isAutoOrbiting);
            paperClone.style.transition = useAnim
                ? 'transform 0.35s cubic-bezier(0.22, 1, 0.36, 1)'
                : 'none';
            paperClone.style.transform = `translate3d(${panX}px, ${panY}px, 0) scale(${activeZoom}) rotateX(${rotX}deg) rotateZ(${rotZ}deg)`;
        };

        const layerPill = hud.querySelector('#op-3d-layer-pill');
        const depthSlider = hud.querySelector('.op-3d-depth-slider');
        const depthValEl = hud.querySelector('.op-3d-depth-val');
        const orbitBtn = hud.querySelector('#op-3d-btn-orbit');

        const stopAutoOrbit = () => {
            isAutoOrbiting = false;
            if (orbitRafId !== null) {
                cancelAnimationFrame(orbitRafId);
                orbitRafId = null;
            }
            lastOrbitTs = 0;
            orbitTraveledDeg = 0;
            orbitElapsedSec = 0;
            if (orbitBtn) {
                orbitBtn.classList.remove('active');
                orbitBtn.setAttribute('aria-pressed', 'false');
            }
        };

        const stepAutoOrbit = (ts) => {
            if (!isAutoOrbiting || !window.is3DViewActive) {
                orbitRafId = null;
                return;
            }
            if (lastOrbitTs > 0) {
                const dtSec = Math.min(0.1, Math.max(0, (ts - lastOrbitTs) / 1000));
                const stepDeg = dtSec * 18;
                orbitTraveledDeg = (orbitTraveledDeg + stepDeg) % 360;
                orbitElapsedSec += dtSec;
                rotZ = (((rotZ + stepDeg + 180) % 360) + 360) % 360 - 180;
                const tiltOffset = Math.sin((orbitTraveledDeg * Math.PI) / 180) * 12;
                const targetRotX = Math.max(16, Math.min(76, orbitBaseRotX + tiltOffset));
                if (orbitStartRotX !== orbitBaseRotX && orbitElapsedSec < 0.6) {
                    const t = Math.min(1, orbitElapsedSec / 0.6);
                    const ease = 1 - Math.pow(1 - t, 3);
                    rotX = orbitStartRotX + ((targetRotX - orbitStartRotX) * ease);
                } else {
                    rotX = targetRotX;
                }
                updateTransform(false);
            }
            lastOrbitTs = ts;
            orbitRafId = requestAnimationFrame(stepAutoOrbit);
        };

        const startAutoOrbit = () => {
            if (isAutoOrbiting) return;
            isAutoOrbiting = true;
            lastOrbitTs = 0;
            orbitStartRotX = rotX;
            orbitBaseRotX = Math.max(24, Math.min(68, rotX));
            orbitTraveledDeg = 0;
            orbitElapsedSec = 0;
            syncPresetActive('');
            if (orbitBtn) {
                orbitBtn.classList.add('active');
                orbitBtn.setAttribute('aria-pressed', 'true');
            }
            updateTransform(false);
            orbitRafId = requestAnimationFrame(stepAutoOrbit);
        };

        const updateLayerPill = () => {
            if (!layerPill) return;
            const distinct = new Set(liftedEntries.map((e) => (layerMode === 'smart' ? e.smartLevel : e.zorderLevel)));
            layerPill.textContent = `${distinct.size} Layers`;
        };

        const applyLayerDepths = (animate) => {
            const maxLevel = liftedEntries.reduce((acc, e) => {
                const lv = (layerMode === 'smart') ? e.smartLevel : e.zorderLevel;
                return Math.max(acc, lv);
            }, 1);
            const baseStep = Math.min(28, 220 / Math.max(1, maxLevel));
            const factor = explodePct / 100;

            for (let i = 0; i < liftedEntries.length; i++) {
                const entry = liftedEntries[i];
                const lv = (layerMode === 'smart') ? entry.smartLevel : entry.zorderLevel;
                const subStep = (layerMode === 'smart' && entry.groupSubOffsetPx) ? (entry.groupSubOffsetPx * factor) : 0;
                const zPx = Math.round(((lv * baseStep * factor) + subStep) * 100) / 100;
                entry.clone.style.transition = animate
                    ? 'transform 0.42s cubic-bezier(0.22, 1, 0.36, 1)'
                    : 'none';
                entry.clone.style.transform = entry.origTransform
                    ? `translateZ(${zPx}px) ${entry.origTransform}`
                    : `translateZ(${zPx}px)`;
            }
            updateLayerPill();
        };

        const syncPresetActive = (presetName) => {
            hud.querySelectorAll('[data-3d-preset]').forEach((b) => {
                b.classList.toggle('active', !!presetName && b.getAttribute('data-3d-preset') === presetName);
            });
        };

        const syncModeActive = () => {
            hud.querySelectorAll('[data-3d-mode]').forEach((b) => {
                b.classList.toggle('active', b.getAttribute('data-3d-mode') === layerMode);
            });
        };

        // Initial flat pose -> animate smoothly into 3D elevation on next frame
        paperClone.style.transform = `translate3d(0px, 0px, 0) scale(${activeZoom}) rotateX(0deg) rotateZ(0deg)`;
        const liftRaf = requestAnimationFrame(() => {
            updateTransform(true);
            applyLayerDepths(true);
        });

        // HUD click & input handlers
        hud.addEventListener('click', (e) => {
            const btn = e.target.closest('button');
            if (!btn) return;
            const preset = btn.getAttribute('data-3d-preset');
            const mode = btn.getAttribute('data-3d-mode');
            const action = btn.getAttribute('data-3d-action');

            if (preset === 'iso') {
                stopAutoOrbit();
                rotX = 55; rotZ = -28; panX = 0; panY = 0;
                syncPresetActive('iso');
                updateTransform(true);
            } else if (preset === 'front') {
                stopAutoOrbit();
                rotX = 72; rotZ = 0; panX = 0; panY = 0;
                syncPresetActive('front');
                updateTransform(true);
            } else if (preset === 'top') {
                stopAutoOrbit();
                rotX = 0; rotZ = 0; panX = 0; panY = 0;
                syncPresetActive('top');
                updateTransform(true);
            } else if (mode === 'smart' || mode === 'zorder') {
                if (layerMode !== mode) {
                    layerMode = mode;
                    syncModeActive();
                    applyLayerDepths(true);
                }
            } else if (action === 'reset') {
                stopAutoOrbit();
                defaultZoom = computeAutoFitZoom();
                activeZoom = defaultZoom;
                rotX = 55; rotZ = -28; panX = 0; panY = 0;
                explodePct = 100;
                if (depthSlider) depthSlider.value = '100';
                if (depthValEl) depthValEl.textContent = '100%';
                syncPresetActive('iso');
                updateTransform(true);
                applyLayerDepths(true);
            } else if (action === 'outlines') {
                outlinesOn = !outlinesOn;
                paperClone.classList.toggle('op-3d-show-outlines', outlinesOn);
                btn.classList.toggle('active', outlinesOn);
                btn.setAttribute('aria-pressed', outlinesOn ? 'true' : 'false');
            } else if (action === 'orbit') {
                if (isAutoOrbiting) stopAutoOrbit();
                else startAutoOrbit();
            } else if (action === 'zoom-in') {
                activeZoom = clamp(Math.round((activeZoom * 1.15) * 100) / 100, 0.08, 3.0);
                updateTransform(!isAutoOrbiting);
            } else if (action === 'zoom-out') {
                activeZoom = clamp(Math.round((activeZoom / 1.15) * 100) / 100, 0.08, 3.0);
                updateTransform(!isAutoOrbiting);
            } else if (action === 'close') {
                window.exit3DView({ animate: true });
            }
        });

        if (depthSlider) {
            depthSlider.addEventListener('input', () => {
                explodePct = clamp(parseInt(depthSlider.value, 10) || 0, 0, 200);
                if (depthValEl) depthValEl.textContent = explodePct + '%';
                applyLayerDepths(false);
            });
        }

        // Mouse camera controls: Left-drag = Orbit; Right/Middle/Shift+Left = Pan; Wheel = Smooth Zoom
        let dragKind = null; // 'orbit' | 'pan' | null
        let prevMouse = { x: 0, y: 0 };

        const onStageMouseDown = (e) => {
            if (e.target.closest('.op-3d-hud')) return;
            if (e.button === 2 || e.button === 1 || (e.button === 0 && e.shiftKey)) {
                dragKind = 'pan';
                stage.classList.add('is-panning');
            } else if (e.button === 0) {
                stopAutoOrbit();
                dragKind = 'orbit';
                stage.classList.add('is-orbiting');
            } else {
                return;
            }
            e.preventDefault();
            e.stopPropagation();
            if (document.activeElement && document.activeElement !== document.body && !document.activeElement.closest('.op-3d-hud')) {
                try { document.activeElement.blur(); } catch (_) {}
            }
            prevMouse = { x: e.clientX, y: e.clientY };
        };

        const onStageDoubleClick = (e) => {
            e.preventDefault();
            e.stopPropagation();
        };

        const onWindowMouseMove = (e) => {
            if (isDraggingHud) {
                moveHudDrag(e.clientX, e.clientY);
                return;
            }
            if (!dragKind) return;
            const dx = e.clientX - prevMouse.x;
            const dy = e.clientY - prevMouse.y;
            prevMouse = { x: e.clientX, y: e.clientY };

            if (dragKind === 'orbit') {
                rotZ += dx * 0.4;
                rotX = clamp(rotX - dy * 0.4, 0, 82);
                syncPresetActive('');
            } else if (dragKind === 'pan') {
                panX += dx;
                panY += dy;
                syncPresetActive('');
            }
            updateTransform(false);
        };

        const onWindowMouseUp = () => {
            if (isDraggingHud) {
                endHudDrag();
            }
            if (!dragKind) return;
            dragKind = null;
            stage.classList.remove('is-orbiting', 'is-panning');
        };

        const onOverlayContextMenu = (e) => {
            e.preventDefault();
            e.stopPropagation();
        };

        const onOverlayWheel = (e) => {
            if (e.target.closest('.op-3d-hud')) return;
            e.preventDefault();
            const factor = (e.deltaY < 0) ? 1.08 : 0.92;
            activeZoom = clamp(activeZoom * factor, 0.08, 3.0);
            updateTransform(false);
        };

        // Touch camera controls: 1-finger = Orbit, 2-finger = simultaneous Pinch Zoom + 2D Pan
        let touchMode = null; // 'orbit' | 'pinch' | null
        let prevTouch = { x: 0, y: 0 };
        let pinchStartDist = 0;
        let pinchStartZoom = activeZoom;
        let prevMid = { x: 0, y: 0 };

        const getTouchPairMetrics = (t1, t2) => {
            const dx = t2.clientX - t1.clientX;
            const dy = t2.clientY - t1.clientY;
            return {
                dist: Math.hypot(dx, dy) || 1,
                midX: (t1.clientX + t2.clientX) / 2,
                midY: (t1.clientY + t2.clientY) / 2
            };
        };

        const onStageTouchStart = (e) => {
            if (e.target.closest('.op-3d-hud')) return;
            if (e.touches.length === 1) {
                if (e.cancelable) e.preventDefault();
                stopAutoOrbit();
                touchMode = 'orbit';
                prevTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
            } else if (e.touches.length >= 2) {
                if (e.cancelable) e.preventDefault();
                touchMode = 'pinch';
                const m = getTouchPairMetrics(e.touches[0], e.touches[1]);
                pinchStartDist = m.dist;
                pinchStartZoom = activeZoom;
                prevMid = { x: m.midX, y: m.midY };
            }
        };

        const onStageTouchMove = (e) => {
            if (!touchMode) return;
            if (e.cancelable) e.preventDefault();
            if (touchMode === 'orbit' && e.touches.length === 1) {
                const dx = e.touches[0].clientX - prevTouch.x;
                const dy = e.touches[0].clientY - prevTouch.y;
                prevTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
                rotZ += dx * 0.45;
                rotX = clamp(rotX - dy * 0.45, 0, 82);
                syncPresetActive('');
                updateTransform(false);
            } else if (e.touches.length >= 2) {
                const m = getTouchPairMetrics(e.touches[0], e.touches[1]);
                if (touchMode !== 'pinch') {
                    touchMode = 'pinch';
                    pinchStartDist = m.dist;
                    pinchStartZoom = activeZoom;
                    prevMid = { x: m.midX, y: m.midY };
                } else {
                    const ratio = m.dist / Math.max(1, pinchStartDist);
                    activeZoom = clamp(pinchStartZoom * ratio, 0.08, 3.0);
                    panX += (m.midX - prevMid.x);
                    panY += (m.midY - prevMid.y);
                    prevMid = { x: m.midX, y: m.midY };
                    syncPresetActive('');
                    updateTransform(false);
                }
            }
        };

        const onStageTouchEnd = (e) => {
            if (e.touches.length === 0) {
                touchMode = null;
            } else if (e.touches.length === 1) {
                touchMode = 'orbit';
                prevTouch = { x: e.touches[0].clientX, y: e.touches[0].clientY };
            }
        };

        stage.addEventListener('mousedown', onStageMouseDown);
        stage.addEventListener('dblclick', onStageDoubleClick);
        window.addEventListener('mousemove', onWindowMouseMove);
        window.addEventListener('mouseup', onWindowMouseUp);
        overlay.addEventListener('contextmenu', onOverlayContextMenu);
        overlay.addEventListener('wheel', onOverlayWheel, { passive: false });
        stage.addEventListener('touchstart', onStageTouchStart, { passive: false });
        stage.addEventListener('touchmove', onStageTouchMove, { passive: false });
        stage.addEventListener('touchend', onStageTouchEnd, { passive: true });
        stage.addEventListener('touchcancel', onStageTouchEnd, { passive: true });
        window.addEventListener('resize', syncOverlayRect);

        let resizeObs = null;
        if (typeof ResizeObserver === 'function') {
            resizeObs = new ResizeObserver(syncOverlayRect);
            resizeObs.observe(viewport);
        }

        activeAnimateExit = (finalizeCleanup) => {
            stopAutoOrbit();
            if (dragGrip) endHudDrag();
            dragKind = null;
            touchMode = null;
            stage.classList.remove('is-orbiting', 'is-panning');
            if (ribbonBtn) ribbonBtn.classList.remove('active-tool');

            overlay.style.pointerEvents = 'none';
            stage.style.pointerEvents = 'none';
            hud.style.pointerEvents = 'none';

            // Match entry's behavior: shorten rather than hard-skip when prefers-reduced-motion is set
            const reduced = shouldReduceMotion();
            const camMs = reduced ? 160 : 380;
            const layerMs = reduced ? 140 : 320;
            const fadeMs = reduced ? 140 : 300;
            const hudFadeMs = reduced ? 120 : 240;
            const cleanupMs = reduced ? 190 : 410;

            // Measure live 2D landing target before modifying clone transform
            const ovRect = overlay.getBoundingClientRect();
            const liveRect = livePaper.getBoundingClientRect();
            const unscaledW = Math.max(1, paperClone.offsetWidth || paperW);
            const targetZoom = liveRect.width > 0 ? (liveRect.width / unscaledW) : ((typeof state !== 'undefined' && state.zoom) || activeZoom);
            const stageCenterX = ovRect.left + (ovRect.width / 2);
            const stageCenterY = ovRect.top + (ovRect.height / 2);
            const liveCenterX = liveRect.left + (liveRect.width / 2);
            const liveCenterY = liveRect.top + (liveRect.height / 2);
            const targetPanX = Math.round((liveCenterX - stageCenterX) * 100) / 100;
            const targetPanY = Math.round((liveCenterY - stageCenterY) * 100) / 100;

            // Step 1: Commit shortest-path normalized rotZ in [-180, 180) with transition: none
            rotZ = (((rotZ + 180) % 360) + 360) % 360 - 180;
            paperClone.classList.remove('op-3d-show-outlines');
            paperClone.style.transition = 'none';
            paperClone.style.transform = `translate3d(${panX}px, ${panY}px, 0) scale(${activeZoom}) rotateX(${rotX}deg) rotateZ(${rotZ}deg)`;
            void paperClone.offsetWidth;

            // Step 2 (RAF #1): Arm explicit inline transitions so the browser commits the start frame cleanly
            exitRaf1 = requestAnimationFrame(() => {
                exitRaf1 = null;
                if (!isExiting3DView) return;

                paperClone.style.transition = `transform ${camMs}ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow ${camMs}ms ease`;
                for (let i = 0; i < liftedEntries.length; i++) {
                    liftedEntries[i].clone.style.transition = `transform ${layerMs}ms cubic-bezier(0.22, 1, 0.36, 1), filter ${layerMs}ms ease`;
                }
                backdrop.style.transition = `opacity ${fadeMs}ms ease`;
                hud.style.transition = `opacity ${hudFadeMs}ms ease, margin-top ${hudFadeMs}ms ease`;
                hintBar.style.transition = `opacity ${hudFadeMs}ms ease, margin-bottom ${hudFadeMs}ms ease`;
                void paperClone.offsetWidth;

                // Step 3 (RAF #2): Apply final 2D landing transforms, collapse Z-layers, and fade HUD/backdrop
                exitRaf2 = requestAnimationFrame(() => {
                    exitRaf2 = null;
                    if (!isExiting3DView) return;

                    overlay.classList.add('op-3d-exiting');
                    paperClone.style.transform = `translate3d(${targetPanX}px, ${targetPanY}px, 0) scale(${targetZoom}) rotateX(0deg) rotateZ(0deg)`;
                    paperClone.style.boxShadow = '4px 4px 20px rgba(0, 0, 0, 0.2)';
                    for (let i = 0; i < liftedEntries.length; i++) {
                        const entry = liftedEntries[i];
                        entry.clone.style.transform = entry.origTransform
                            ? `translateZ(0px) ${entry.origTransform}`
                            : 'translateZ(0px)';
                        entry.clone.style.filter = 'none';
                    }
                    backdrop.style.opacity = '0';
                    hud.style.opacity = '0';
                    hud.style.marginTop = '-8px';
                    hintBar.style.opacity = '0';
                    hintBar.style.marginBottom = '-8px';

                    exitAnimTimer = setTimeout(() => {
                        exitAnimTimer = null;
                        finalizeCleanup();
                    }, cleanupMs);
                });
            });
        };

        activeSessionCleanup = () => {
            try {
                cancelAnimationFrame(liftRaf);
                if (exitRaf1 !== null) {
                    cancelAnimationFrame(exitRaf1);
                    exitRaf1 = null;
                }
                if (exitRaf2 !== null) {
                    cancelAnimationFrame(exitRaf2);
                    exitRaf2 = null;
                }
                if (exitAnimTimer !== null) {
                    clearTimeout(exitAnimTimer);
                    exitAnimTimer = null;
                }
                activeAnimateExit = null;
                if (dragGrip) {
                    dragGrip.removeEventListener('mousedown', onHudGripMouseDown);
                    dragGrip.removeEventListener('touchstart', onHudGripTouchStart);
                    dragGrip.removeEventListener('touchmove', onHudGripTouchMove);
                    dragGrip.removeEventListener('touchend', onHudGripTouchEnd);
                    dragGrip.removeEventListener('touchcancel', onHudGripTouchEnd);
                }
                hud.removeEventListener('mousedown', onHudMouseDownStop);
                hud.removeEventListener('dblclick', onHudMouseDownStop);
                stage.removeEventListener('mousedown', onStageMouseDown);
                stage.removeEventListener('dblclick', onStageDoubleClick);
                window.removeEventListener('mousemove', onWindowMouseMove);
                window.removeEventListener('mouseup', onWindowMouseUp);
                overlay.removeEventListener('contextmenu', onOverlayContextMenu);
                overlay.removeEventListener('wheel', onOverlayWheel);
                stage.removeEventListener('touchstart', onStageTouchStart);
                stage.removeEventListener('touchmove', onStageTouchMove);
                stage.removeEventListener('touchend', onStageTouchEnd);
                stage.removeEventListener('touchcancel', onStageTouchEnd);
                window.removeEventListener('resize', syncOverlayRect);
                if (resizeObs) {
                    try { resizeObs.disconnect(); } catch (_) {}
                }
                // Restore live #paper immediately before removing overlay so swap is flicker-free
                livePaper.style.opacity = '';
                livePaper.style.pointerEvents = '';
                overlay.remove();
                savedVisibility.forEach(({ el, prevDisplay }) => {
                    if (el) el.style.display = prevDisplay;
                });
                if (typeof window.syncMarginGuideOverlay === 'function') window.syncMarginGuideOverlay();
                if (typeof window.syncGridGuideOverlay === 'function') window.syncGridGuideOverlay();
                if (ribbonBtn) ribbonBtn.classList.remove('active-tool');
                if (document.body) document.body.classList.remove('op-3d-active');
            } finally {
                stopAutoOrbit();
                if (document.body) document.body.classList.remove('op-3d-active');
                isExiting3DView = false;
                window.is3DViewActive = false;
            }
        };
    };
})();


(function initDraggableModals() {
    
    // 1. THE SAFE ZONE: Creates a hidden bunker to protect grids from being deleted
    window.rescueGrids = function rescueGrids() {
        let safeZone = document.getElementById('modal-safe-zone');
        if (!safeZone) {
            safeZone = document.createElement('div');
            safeZone.id = 'modal-safe-zone';
            safeZone.style.display = 'none';
            document.body.appendChild(safeZone);
        }
        const grids = ['template-cats', 'template-grid', 'clipart-grid', 'ad-grid', 'dialog-wordart-grid', 'beta-wa-grid', 'itp-cards-grid', 'itp-category-bar'];
        grids.forEach(id => {
            const el = document.getElementById(id);
            if (el) safeZone.appendChild(el); 
        });
    }

    // 2. MONKEY-PATCH DIALOGSYSTEM: We intercept Show and Close to save the grids first!
    if (typeof DialogSystem !== 'undefined' && !DialogSystem._isPatchedForGrids) {
        const originalShow = DialogSystem.show;
        DialogSystem.show = function() {
            rescueGrids(); // Save grids before overwriting HTML
            if (originalShow) originalShow.apply(this, arguments);
        };

        const originalClose = DialogSystem.close;
        DialogSystem.close = function() {
            rescueGrids(); // Save grids before destroying the dialog box!
            if (originalClose) originalClose.apply(this, arguments);
        };
        
        DialogSystem._isPatchedForGrids = true;
    }




    // 4. TEMPLATES MODAL OVERRIDE (v5.16.11: Added Multi-Page Insert Template Banner)
    window.showTemplateModal = function() {
        if(typeof rescueGrids === 'function') rescueGrids();
        const cats = document.getElementById('template-cats');
        const grid = document.getElementById('template-grid');
        if (!cats || !grid) return; 

        const bannerHtml = `
            <div class="template-multipage-banner" style="display:flex; align-items:center; justify-content:space-between; background:linear-gradient(135deg, color-mix(in srgb, var(--ui-theme-color, #0d9e8f) 12%, #ffffff) 0%, color-mix(in srgb, var(--ui-theme-color, #0d9e8f) 4%, #ffffff) 100%); border:1px solid color-mix(in srgb, var(--ui-theme-color, #0d9e8f) 30%, transparent); border-radius:8px; padding:10px 16px; margin-bottom:5px; box-shadow:0 2px 6px rgba(0,0,0,0.03);">
                <div style="display:flex; align-items:center; gap:12px;">
                    <div style="width:34px; height:34px; border-radius:6px; background:var(--ui-theme-color, #0d9e8f); color:#ffffff; display:flex; align-items:center; justify-content:center; font-size:15px; flex-shrink:0; box-shadow:0 2px 5px rgba(0,0,0,0.15);">
                        <i class="fas fa-layer-group"></i>
                    </div>
                    <div>
                        <div style="font-weight:600; font-size:13px; color:#1e293b;">Insert Templates into Multi-Page Publications</div>
                        <div style="font-size:11px; color:#64748b;">Add templates directly to specific pages or mix multiple template styles across your document.</div>
                    </div>
                </div>
                <button id="btn-open-insert-template-modal" onclick="if(window.showInsertTemplateModal) window.showInsertTemplateModal();" style="display:inline-flex; align-items:center; gap:8px; background:var(--ui-theme-color, #0d9e8f); color:#ffffff; border:none; padding:8px 16px; border-radius:6px; font-weight:600; font-size:12px; cursor:pointer; box-shadow:0 2px 8px color-mix(in srgb, var(--ui-theme-color, #0d9e8f) 35%, transparent); transition:all 0.2s ease; white-space:nowrap;">
                    <i class="fas fa-file-medical"></i> Insert Template to Page...
                </button>
            </div>
        `;

        const html = `<div id="dialog-template-container" style="display:flex; flex-direction:column; gap:12px;">${bannerHtml}</div>`;
        DialogSystem.show('Publication Templates', html, null, true);
        
        const dialogBox = document.getElementById('custom-dialog-box');
        if(dialogBox) {
            dialogBox.style.width = '1050px';
            dialogBox.style.maxWidth = '95vw';
            const body = dialogBox.querySelector('.custom-dialog-body');
            if (body) { body.style.maxHeight = '75vh'; body.style.overflowY = 'auto'; }
        }
        
        const container = document.getElementById('dialog-template-container');
        if(container) {
            container.appendChild(cats);
            container.appendChild(grid);
            cats.style.display = 'flex';
            grid.style.display = 'grid';
        }
    };

    // 5. CLIPART MODAL OVERRIDE (v5.11.6: Beta WordArt Style Emoji Dialog)
    window.showClipartModal = function() {
        rescueGrids();
        const grid = document.getElementById('clipart-grid');
        if (!grid) return;

        const uiHTML = `
            <style>
                /* Overwrite default dialog styles to achieve the edge-to-edge banner */
                #custom-dialog-box:has(#dialog-clipart-container) #custom-dialog-header { display: none !important; }
                #custom-dialog-box:has(#dialog-clipart-container) .custom-dialog-footer { display: none !important; }
                #custom-dialog-box:has(#dialog-clipart-container) .custom-dialog-body { padding: 0 !important; background: #f3f4f6 !important; border-radius: 8px; overflow: hidden; }
                
                /* The Green Header Banner */
                .emoji-modal-header {
                    background: var(--ui-theme-dark);
                    padding: 15px 25px;
                    text-align: center;
                    border-top-left-radius: 8px;
                    border-top-right-radius: 8px;
                    cursor: default;
                    user-select: none;
                    position: relative;
                }
                .emoji-modal-header:active {
                    cursor: default;
                }
                .emoji-modal-title {
                    color: white;
                    font-family: 'Segoe UI', sans-serif;
                    font-size: 20px;
                    font-weight: 600;
                    margin-bottom: 12px;
                    pointer-events: none;
                }
                
                /* The Giant White Input Box */
                .emoji-modal-input-wrapper {
                    position: relative;
                    width: 100%;
                    box-sizing: border-box;
                }
                .emoji-modal-input {
                    width: 100%;
                    padding: 12px 42px 12px 15px;
                    font-size: 20px;
                    font-family: 'Segoe UI', Arial, sans-serif;
                    font-weight: 600;
                    text-align: center;
                    color: #111;
                    border: none;
                    border-radius: 4px;
                    box-shadow: 0 4px 10px rgba(0,0,0,0.1);
                    outline: none;
                    box-sizing: border-box;
                    transition: box-shadow 0.2s;
                }
                .emoji-modal-input:focus {
                    box-shadow: 0 0 0 4px rgba(255, 255, 255, 0.4);
                }
                .emoji-modal-input::placeholder {
                    color: #94a3b8;
                    font-weight: 600;
                    font-size: 18px;
                }
                #emoji-search-clear {
                    display: none;
                    position: absolute;
                    right: 14px;
                    top: 50%;
                    transform: translateY(-50%);
                    cursor: pointer;
                    color: #888;
                    font-size: 18px;
                    transition: color 0.15s;
                }
                #emoji-search-clear:hover {
                    color: #333;
                }

                /* Grid Area */
                .emoji-modal-grid-container {
                    padding: 15px 20px;
                    background: #f1f5f9;
                    max-height: 55vh;
                    overflow-y: auto;
                }
                #clipart-grid {
                    display: grid !important;
                    grid-template-columns: repeat(5, 1fr) !important;
                    gap: 10px !important;
                }
                @media (min-width: 650px) {
                    #clipart-grid {
                        grid-template-columns: repeat(6, 1fr) !important;
                    }
                }
                @media (min-width: 800px) {
                    #clipart-grid {
                        grid-template-columns: repeat(7, 1fr) !important;
                    }
                }
                
                /* The Selectable Cards (Exact Beta WordArt style) */
                #clipart-grid .gallery-item.emoji-item {
                    background: white;
                    border: 3px solid transparent;
                    border-radius: 12px;
                    height: 65px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    padding: 6px;
                    cursor: pointer;
                    box-shadow: 0 2px 6px rgba(0,0,0,0.04);
                    transition: all 0.15s ease-in-out;
                    box-sizing: border-box;
                }
                #clipart-grid .gallery-item.emoji-item:hover {
                    box-shadow: 0 6px 12px rgba(0,0,0,0.08);
                    transform: translateY(-2px);
                }
                #clipart-grid .gallery-item.emoji-item.selected {
                    border-color: var(--ui-theme-color);
                    background: #f0fdf4; 
                    box-shadow: 0 4px 8px rgba(0, 118, 112, 0.15);
                }
                #clipart-grid .gallery-item.emoji-item img {
                    max-width: 44px;
                    max-height: 44px;
                    width: 44px;
                    height: 44px;
                    object-fit: contain;
                    pointer-events: none;
                    user-select: none;
                }
                #clipart-grid .gallery-item.emoji-item .emoji-fallback-char {
                    font-size: 34px;
                    line-height: 1;
                    user-select: none;
                    pointer-events: none;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    width: 100%;
                    height: 100%;
                    font-family: 'Segoe UI Emoji', 'Apple Color Emoji', 'Noto Color Emoji', sans-serif;
                }

                /* Category Header inside grid */
                #clipart-grid .emoji-category-header {
                    grid-column: 1 / -1;
                    font-family: 'Segoe UI', sans-serif;
                    font-size: 13px;
                    font-weight: 700;
                    text-transform: uppercase;
                    letter-spacing: 0.5px;
                    color: #64748b;
                    padding: 12px 6px 4px 6px;
                    border-bottom: 1px solid #e2e8f0;
                    margin-top: 8px;
                    background: transparent;
                }

                /* Custom Footer */
                .emoji-modal-footer {
                    padding: 10px 20px;
                    background: #f1f5f9;
                    display: flex;
                    justify-content: flex-end;
                    gap: 10px;
                    border-bottom-left-radius: 8px;
                    border-bottom-right-radius: 8px;
                    border-top: 1px solid #e2e8f0;
                }
                .emoji-btn {
                    padding: 8px 24px;
                    font-size: 14px;
                    font-weight: 700;
                    border-radius: 20px;
                    cursor: pointer;
                    font-family: 'Segoe UI', sans-serif;
                    border: none;
                    transition: all 0.2s;
                }
                .emoji-btn-ok {
                    background: var(--ui-theme-dark);
                    color: white;
                }
                .emoji-btn-ok:hover {
                    background: var(--ui-theme-color);
                }
                .emoji-btn-cancel {
                    background: white;
                    color: var(--ui-theme-dark);
                    border: 2px solid #cbd5e1;
                }
                .emoji-btn-cancel:hover {
                    background: #f8fafc;
                    border-color: #94a3b8;
                }
                
                /* Custom Scrollbar */
                .emoji-modal-grid-container::-webkit-scrollbar { width: 8px; }
                .emoji-modal-grid-container::-webkit-scrollbar-track { background: transparent; }
                .emoji-modal-grid-container::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 10px; }
                .emoji-modal-grid-container::-webkit-scrollbar-thumb:hover { background: #94a3b8; }

                /* Dark Mode Overrides */
                body.dark-mode #custom-dialog-box:has(#dialog-clipart-container) .custom-dialog-body { background: #1e293b !important; }
                body.dark-mode .emoji-modal-grid-container { background: #0f172a !important; }
                body.dark-mode .emoji-modal-footer { background: #0f172a !important; border-top-color: #334155 !important; }
                body.dark-mode #clipart-grid .gallery-item.emoji-item { background: #1e293b !important; box-shadow: 0 2px 6px rgba(0,0,0,0.3) !important; }
                body.dark-mode #clipart-grid .gallery-item.emoji-item.selected { border-color: var(--ui-theme-color) !important; background: #064e3b !important; }
                body.dark-mode #clipart-grid .emoji-category-header { color: #94a3b8 !important; border-bottom-color: #334155 !important; }
                body.dark-mode .emoji-btn-cancel { background: #1e293b !important; color: #e2e8f0 !important; border-color: #475569 !important; }
                body.dark-mode .emoji-btn-cancel:hover { background: #334155 !important; }
                body.dark-mode .emoji-modal-input { background: #1e293b !important; color: #f8fafc !important; }
            </style>
            
            <div class="emoji-modal-header" id="emoji-modal-header">
                <div style="position: absolute; top: 8px; right: 8px; z-index: 10; display: flex; align-items: center; gap: 6px;">
                    <div class="custom-dialog-close op-modal-help-btn" id="emoji-help-btn" title="Emojis &amp; Vector Icons Help" onclick="event.stopPropagation(); if(window.OpenPublisherHelp) window.OpenPublisherHelp.open('emojis');"><i class="fas fa-question"></i></div>
                    <div class="custom-dialog-close" id="emoji-close-x" title="Close"><i class="fas fa-times"></i></div>
                </div>
                <div class="emoji-modal-title">Emojis</div>
                <div class="emoji-modal-input-wrapper">
                    <input type="text" id="emoji-search-input" class="emoji-modal-input" placeholder="Search Emojis (e.g. smile, hand, heart, food)..." autocomplete="off">
                    <span id="emoji-search-clear" title="Clear search"><i class="fas fa-times-circle"></i></span>
                </div>
            </div>
            
            <div class="emoji-modal-grid-container" id="dialog-clipart-container"></div>
            
            <div class="emoji-modal-footer">
                <button class="emoji-btn emoji-btn-ok" id="emoji-btn-ok">OK</button>
                <button class="emoji-btn emoji-btn-cancel" id="emoji-btn-cancel">Cancel</button>
            </div>
        `;

        DialogSystem.show('', uiHTML, null, true);
        
        setTimeout(() => {
            const dialogBox = document.getElementById('custom-dialog-box');
            if (dialogBox) { 
                dialogBox.style.width = '850px'; 
                dialogBox.style.maxWidth = '95vw'; 
                dialogBox.style.padding = '0';
                dialogBox.style.backgroundColor = 'transparent';
                dialogBox.style.boxShadow = '0 10px 30px rgba(0,0,0,0.3)';

                const header = document.getElementById('emoji-modal-header');
                if (header) {
                    let isDragging = false;
                    header.addEventListener('mousedown', function(e) {
                        if (e.target.tagName.toLowerCase() === 'input' || e.target.closest('.custom-dialog-close') || e.target.id === 'emoji-search-clear' || e.target.closest('#emoji-search-clear')) return;
                        isDragging = true;
                        const rect = dialogBox.getBoundingClientRect();
                        const offsetX = e.clientX - rect.left;
                        const offsetY = e.clientY - rect.top;

                        dialogBox.style.position = 'fixed';
                        dialogBox.style.transform = 'none';
                        dialogBox.style.margin = '0';
                        dialogBox.style.bottom = 'auto';
                        dialogBox.style.right = 'auto';
                        dialogBox.style.left = (e.clientX - offsetX) + 'px';
                        dialogBox.style.top = (e.clientY - offsetY) + 'px';

                        const onMouseMove = (me) => {
                            if (!isDragging) return;
                            dialogBox.style.left = (me.clientX - offsetX) + 'px';
                            dialogBox.style.top = (me.clientY - offsetY) + 'px';
                        };

                        const onMouseUp = () => {
                            isDragging = false;
                            document.removeEventListener('mousemove', onMouseMove);
                            document.removeEventListener('mouseup', onMouseUp);
                        };

                        document.addEventListener('mousemove', onMouseMove);
                        document.addEventListener('mouseup', onMouseUp);
                    });
                }
            }
        }, 10);
        
        const container = document.getElementById('dialog-clipart-container');
        if (container) {
            container.appendChild(grid);
            grid.style.display = 'grid';
        }

        const closeX = document.getElementById('emoji-close-x');
        if (closeX) closeX.onclick = () => DialogSystem.close();

        const cancelBtn = document.getElementById('emoji-btn-cancel');
        if (cancelBtn) cancelBtn.onclick = () => DialogSystem.close();

        const selectEmoji = (item) => {
            if (!item) return;
            grid.querySelectorAll('.gallery-item.emoji-item.selected').forEach(c => c.classList.remove('selected'));
            item.classList.add('selected');
            const img = item.querySelector('img');
            grid.dataset.selectedUrl = (img && img.src) || '';
            grid.dataset.selectedChar = item.getAttribute('data-char') || (img && img.alt) || '';
        };

        const executeInsertion = () => {
            let selected = grid.querySelector('.gallery-item.emoji-item.selected');
            if (!selected || selected.style.display === 'none') {
                selected = grid.querySelector('.gallery-item.emoji-item:not([style*="display: none"])');
            }
            if (selected) {
                const img = selected.querySelector('img');
                const url = (img && img.src) || grid.dataset.selectedUrl;
                const char = selected.getAttribute('data-char') || grid.dataset.selectedChar || (img && img.alt) || '';
                DialogSystem.close();
                if (url && typeof insertEmojiFromUrl === 'function') {
                    insertEmojiFromUrl(url, char);
                }
            } else {
                DialogSystem.close();
            }
        };

        const okBtn = document.getElementById('emoji-btn-ok');
        if (okBtn) {
            okBtn.onclick = executeInsertion;
        }

        // Pre-select first emoji card if none selected
        const firstVisibleCard = grid.querySelector('.gallery-item.emoji-item:not([style*="display: none"])');
        if (firstVisibleCard && !grid.querySelector('.gallery-item.emoji-item.selected')) {
            selectEmoji(firstVisibleCard);
        }

        Array.from(grid.children).forEach(item => {
            if (item.classList.contains('gallery-item')) {
                item.onclick = (e) => {
                    e.stopPropagation();
                    selectEmoji(item);
                };
                item.ondblclick = (e) => {
                    e.stopPropagation();
                    selectEmoji(item);
                    executeInsertion();
                };
            }
        });

        const searchInput = document.getElementById('emoji-search-input');
        const searchClear = document.getElementById('emoji-search-clear');
        if (searchInput) {
            searchInput.value = '';
            if (typeof window.filterEmojis === 'function') {
                window.filterEmojis('');
            }
            const firstCard = grid.querySelector('.gallery-item.emoji-item:not([style*="display: none"])');
            if (firstCard) selectEmoji(firstCard);

            searchInput.addEventListener('input', (e) => {
                if (typeof window.filterEmojis === 'function') {
                    window.filterEmojis(e.target.value);
                }
                const selected = grid.querySelector('.gallery-item.emoji-item.selected');
                if (!selected || selected.style.display === 'none') {
                    const firstMatch = grid.querySelector('.gallery-item.emoji-item:not([style*="display: none"])');
                    if (firstMatch) selectEmoji(firstMatch);
                }
            });
            searchInput.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') {
                    if (searchInput.value) {
                        searchInput.value = '';
                        if (typeof window.filterEmojis === 'function') {
                            window.filterEmojis('');
                        }
                        const firstCard = grid.querySelector('.gallery-item.emoji-item:not([style*="display: none"])');
                        if (firstCard) selectEmoji(firstCard);
                    } else if (typeof DialogSystem !== 'undefined') {
                        DialogSystem.close();
                    }
                } else if (e.key === 'Enter') {
                    e.preventDefault();
                    executeInsertion();
                }
            });
            setTimeout(() => searchInput.focus(), 80);
        }

        if (searchClear) {
            searchClear.addEventListener('click', () => {
                if (searchInput) {
                    searchInput.value = '';
                    if (typeof window.filterEmojis === 'function') {
                        window.filterEmojis('');
                    }
                    const firstCard = grid.querySelector('.gallery-item.emoji-item:not([style*="display: none"])');
                    if (firstCard) selectEmoji(firstCard);
                    searchInput.focus();
                }
            });
        }
    };

    // 6. ADS MODAL OVERRIDE (Updated v5.19.1: Modern Advertisement Studio)
    const originalModernShowAdModal = window.showAdModal;
    window.showAdModal = function(targetEl = null) {
        if (typeof originalModernShowAdModal === 'function' && window.AdvertisementEngine) {
            originalModernShowAdModal(targetEl);
            return;
        }
        rescueGrids();
        const grid = document.getElementById('ad-grid');
        if (!grid) return;

        const html = `<div id="dialog-ad-container"></div>`;
        DialogSystem.show('Advertisement Templates', html, null, true);
        
        const dialogBox = document.getElementById('custom-dialog-box');
        if(dialogBox) { 
            dialogBox.style.width = '700px'; 
            dialogBox.style.maxWidth = '95vw'; 
            const body = dialogBox.querySelector('.custom-dialog-body');
            if (body) { body.style.maxHeight = '65vh'; body.style.overflowY = 'auto'; }
        }
        
        const container = document.getElementById('dialog-ad-container');
        if (container) {
            container.appendChild(grid);
            grid.style.display = 'grid';
        }
        
        Array.from(grid.children).forEach(item => {
            if (item.classList.contains('gallery-item') && !item.dataset.modalHooked) {
                const originalClick = item.onclick;
                item.onclick = (e) => {
                    DialogSystem.close();
                    if(originalClick) originalClick(e);
                };
                item.dataset.modalHooked = 'true';
            }
        });
    };

})();


(function initWordArtExpansion() {
    
    // 1. INJECT THE MASSIVE CSS PAYLOAD
    const style = document.createElement('style');
    // CSS extracted to style.css
    document.head.appendChild(style);

    // 2. NON-DESTRUCTIVE MODAL INJECTION
    /* Legacy WordArt injection replaced by optimized core modal */
})();


(function initTemplateEngineV11() {

    // 1. DIALOG CRASH PREVENTION
    if (typeof DialogSystem !== 'undefined' && !DialogSystem._isSafelyPatched) {
        const originalShow = DialogSystem.show;
        DialogSystem.show = function(title, content, onConfirm, isAlert, confirmText, onApply) {
            const safeConfirm = onConfirm ? function() {
                try { return onConfirm(); } catch(e) { console.error("Dialog Blocked:", e); }
            } : null;
            originalShow.call(DialogSystem, title, content, safeConfirm, isAlert, confirmText, onApply);
        };
        DialogSystem._isSafelyPatched = true;
    }

    // 2. DEEP TEMPLATE EDITABILITY ENGINE
    window.ensureTemplateElementsEditable = function(rootEl) {
        const paperEl = rootEl || document.getElementById('paper');
        if (!paperEl) return;
        const isSpell = typeof state !== 'undefined' ? (state.spellCheck !== false) : true;
        const langCode = navigator.language || 'en';
        const pw = parseFloat(paperEl.style.width) || 794;
        const ph = parseFloat(paperEl.style.height) || 1123;

        const pubElements = paperEl.querySelectorAll('.pub-element');
        pubElements.forEach(el => {
            if (el.classList.contains('master-page-element') || el.getAttribute('data-is-border') === 'true') return;
            if (window.isChartElement && window.isChartElement(el)) {
                if (el.getAttribute('data-type') !== 'chart') el.setAttribute('data-type', 'chart');
                el.querySelectorAll('[contenteditable]').forEach(ce => ce.removeAttribute('contenteditable'));
                return;
            }
            const dtype = el.getAttribute('data-type') || '';
            if (['image', 'chart', 'progress-bar', 'smart-arrow', 'wordart', 'beta-wordart', 'emoji'].includes(dtype)) return;
            if (el.querySelector('.progress-bar-widget, .wa-wrapper, .wa-text, svg.smart-arrow-svg, .chart-pie-group, .chart-column-group, .chart-bar-group, .chart-line-group, .chart-area-group, .chart-half-donut-group, .chart-stacked-group, .chart-radar-group, .chart-slice')) return;

            const contentContainer = el.querySelector('.element-content');
            if (!contentContainer) return;

            // Never leave contenteditable on <style>, <script>, <img>, <svg>, <canvas>
            contentContainer.querySelectorAll('style, script, img, svg, canvas').forEach(badNode => {
                if (badNode.hasAttribute('contenteditable')) badNode.removeAttribute('contenteditable');
            });

            // Determine visible text (ignoring <style> and <script> content)
            const visibleText = Array.from(contentContainer.childNodes)
                .filter(n => n.nodeName !== 'STYLE' && n.nodeName !== 'SCRIPT')
                .map(n => n.textContent || '')
                .join('')
                .trim();

            const nonStyleChildren = Array.from(contentContainer.children).filter(
                c => c.tagName !== 'STYLE' && c.tagName !== 'SCRIPT'
            );
            if (nonStyleChildren.length === 0) return;

            // Normalize single-child elements:
            // 1. Promote centered inner rotate(...) to the outer .pub-element transform so selection bounding box & print match
            // 2. Ensure bordered <img>/<div > uses box-sizing: border-box
            // 3. Ensure empty background/frame <div> fills 100% width and height
            if (nonStyleChildren.length === 1) {
                const onlyChild = nonStyleChildren[0];
                if (onlyChild && onlyChild.style) {
                    const childTf = onlyChild.style.transform || '';
                    const childOrigin = (onlyChild.style.transformOrigin || '').toLowerCase();
                    const hasCornerOrigin = childOrigin.includes('left') || childOrigin.includes('top') || childOrigin.includes('right') || childOrigin.includes('bottom');
                    if (childTf && /rotate\([^)]+\)/i.test(childTf) && !hasCornerOrigin && (!el.style.transform || el.style.transform === 'none')) {
                        const rotMatch = childTf.match(/rotate\([^)]+\)/i);
                        if (rotMatch) {
                            el.style.transform = rotMatch[0];
                            onlyChild.style.transform = childTf.replace(/rotate\([^)]+\)/i, '').trim();
                        }
                    }
                    if ((onlyChild.style.border || onlyChild.style.padding) && !onlyChild.style.boxSizing) {
                        onlyChild.style.boxSizing = 'border-box';
                    }
                    if (onlyChild.tagName === 'DIV' && onlyChild.children.length === 0 && !visibleText) {
                        if (!onlyChild.style.width) onlyChild.style.width = '100%';
                        if (!onlyChild.style.height) onlyChild.style.height = '100%';
                        if (!onlyChild.style.boxSizing) onlyChild.style.boxSizing = 'border-box';
                    }
                }
            }

            // Check if this is a pure image/SVG element with no text
            if (nonStyleChildren.length === 1 && ['IMG', 'SVG', 'CANVAS'].includes(nonStyleChildren[0].tagName)) {
                return;
            }

            // If element has a table, make table cells editable
            const tables = contentContainer.querySelectorAll('table');
            if (tables.length > 0) {
                contentContainer.querySelectorAll('td, th').forEach(cell => {
                    cell.setAttribute('contenteditable', 'true');
                    cell.setAttribute('spellcheck', 'false');
                    if (isSpell) cell.setAttribute('lang', langCode);
                    cell.style.outline = 'none';
                });
                contentContainer.style.pointerEvents = 'auto';
                return;
            }

            const isLinkedFlowBox = !!(el.getAttribute('data-next-box') || el.getAttribute('data-prev-box'));
            const isExplicitText = (dtype === 'text' || isLinkedFlowBox || !!contentContainer.querySelector('.text-content'));

            // If element has NO visible text, check if it is a decorative background, divider line, or hollow frame
            if (!visibleText) {
                const ew = parseFloat(el.style.width) || el.offsetWidth || 0;
                const eh = parseFloat(el.style.height) || el.offsetHeight || 0;
                const firstNode = nonStyleChildren[0];
                const isThinLine = (ew <= 14 || eh <= 14);
                const isFullPageBg = (ew >= pw * 0.9 && eh >= ph * 0.9);
                const hasImgOrSvg = !!contentContainer.querySelector('img, svg, canvas');
                const hasClipPath = !!(firstNode && firstNode.style && firstNode.style.clipPath);
                const bgStr = (firstNode && firstNode.style && (firstNode.style.background || firstNode.style.backgroundColor || firstNode.style.backgroundImage)) || '';
                const rawBorder = (firstNode && firstNode.style && (firstNode.style.border || firstNode.style.borderTop || firstNode.style.borderLeft || firstNode.style.borderBottom || firstNode.style.borderRight)) || '';
                const hasVisibleBorder = !!(rawBorder && !/^(none|0(px)?(\s+none)?)$/i.test(rawBorder.trim()));
                const isHollowBorder = !bgStr || bgStr === 'transparent' || bgStr === 'none' ? hasVisibleBorder : false;

                if (!isExplicitText && (isThinLine || isFullPageBg || hasImgOrSvg || hasClipPath || isHollowBorder || dtype === 'shape')) {
                    // Remove accidental contenteditable from pure decorative shapes/lines/frames
                    contentContainer.querySelectorAll('[contenteditable="true"]').forEach(ce => ce.removeAttribute('contenteditable'));
                    return;
                }

                // Preserve or restore contenteditable on text boxes and linked flow frames even when empty
                if (isExplicitText && !hasImgOrSvg && dtype !== 'shape' && dtype !== 'table') {
                    const editableTarget = contentContainer.querySelector('[contenteditable]') || nonStyleChildren.find(n => n.tagName === 'DIV');
                    if (editableTarget && editableTarget.getAttribute('contenteditable') !== 'true') {
                        editableTarget.setAttribute('contenteditable', 'true');
                    }
                    return;
                }
            }

            // Element has text (or is a blank user text box)
            const hasEmbeddedMedia = !!contentContainer.querySelector('img, svg, canvas');
            const applyEditableAttrs = (node) => {
                if (!node || node.nodeType !== 1) return;
                if (['STYLE', 'SCRIPT', 'IMG', 'SVG', 'CANVAS'].includes(node.tagName)) return;
                node.setAttribute('contenteditable', 'true');
                node.setAttribute('spellcheck', 'false');
                if (isSpell) node.setAttribute('lang', langCode);
                if (!node.style.outline) node.style.outline = 'none';
                node.style.pointerEvents = 'auto';
            };

            if (!hasEmbeddedMedia) {
                // Make every direct non-style child editable (supports single wrapper div OR multiple sibling h1/p/div tags)
                nonStyleChildren.forEach(child => {
                    if (!child.style.clipPath || (child.textContent && child.textContent.trim().length > 0)) {
                        applyEditableAttrs(child);
                    }
                });
            } else {
                // Composite element containing both <img>/<svg> and text:
                // Apply contenteditable to the deepest text-bearing containers that do NOT wrap <img>/<svg>
                let markedAny = false;
                const walkForTextContainers = (node) => {
                    if (!node || node.nodeType !== 1) return;
                    if (['STYLE', 'SCRIPT', 'IMG', 'SVG', 'CANVAS'].includes(node.tagName)) return;
                    const containsMedia = !!node.querySelector('img, svg, canvas');
                    const hasText = (node.textContent || '').trim().length > 0;
                    if (!hasText) return;
                    if (!containsMedia) {
                        applyEditableAttrs(node);
                        markedAny = true;
                        return;
                    }
                    // Has both media and text: check if it has direct text nodes alongside media
                    const hasDirectText = Array.from(node.childNodes).some(
                        cn => cn.nodeType === 3 && (cn.textContent || '').trim().length > 0
                    );
                    if (hasDirectText) {
                        applyEditableAttrs(node);
                        markedAny = true;
                    } else {
                        Array.from(node.children).forEach(walkForTextContainers);
                    }
                };
                nonStyleChildren.forEach(walkForTextContainers);
                if (!markedAny && visibleText) {
                    nonStyleChildren.forEach(applyEditableAttrs);
                }
            }
            contentContainer.style.pointerEvents = 'auto';
        });
    };

    if (typeof window.originalRenderPage_BeforeEditSweep === 'undefined') {
        window.originalRenderPage_BeforeEditSweep = window.renderPage;
        window.renderPage = function(page) {
            const ret = window.originalRenderPage_BeforeEditSweep(page);
            window.ensureTemplateElementsEditable(document.getElementById('paper'));
            setTimeout(() => {
                window.ensureTemplateElementsEditable(document.getElementById('paper'));
            }, 40);
            return ret;
        };
    }

    // 3. UNIVERSAL CSS COLOR, MULTI-STOP GRADIENT, BORDER & THEME STUDIO
    window.TemplateCSSColorEngine = {
        designerPalettes: [
            { id: 'royal-gold', name: 'Royal Navy & Gold', colors: ['#0a1628', '#1e293b', '#d4af37', '#f8fafc', '#94a3b8'] },
            { id: 'emerald-cream', name: 'Emerald & Cream', colors: ['#064e3b', '#047857', '#d97706', '#fdfbf7', '#6ee7b7'] },
            { id: 'midnight-neon', name: 'Midnight Neon', colors: ['#0f0728', '#1e1b4b', '#a855f7', '#00f5d4', '#f8fafc'] },
            { id: 'crimson-slate', name: 'Crimson & Slate', colors: ['#111827', '#1f2937', '#e11d48', '#ffffff', '#fda4af'] },
            { id: 'teal-executive', name: 'Teal Executive', colors: ['#0f172a', '#007670', '#14b8a6', '#f8fafc', '#cbd5e1'] },
            { id: 'terracotta-warm', name: 'Warm Terracotta', colors: ['#291d18', '#b05c34', '#e07a5f', '#faf6f0', '#f2cc8f'] },
            { id: 'rose-blush', name: 'Rose Gold & Blush', colors: ['#2d1b22', '#b76e79', '#e8a598', '#fdf8f6', '#f4d5cd'] },
            { id: 'cyber-electric', name: 'Electric Blue & Dark', colors: ['#090d16', '#1e3a8a', '#3b82f6', '#60a5fa', '#f8fafc'] },
            { id: 'forest-sage', name: 'Forest & Sage', colors: ['#1b4332', '#2d6a4f', '#52b788', '#f4f9f5', '#b7e4c7'] },
            { id: 'sunset-festival', name: 'Sunset Festival', colors: ['#3b0764', '#be185d', '#ea580c', '#fef3c7', '#fde047'] },
            { id: 'champagne-noir', name: 'Champagne Noir', colors: ['#0d0d0d', '#1c1c1c', '#c9a84c', '#f5f0e6', '#a39e93'] },
            { id: 'monochrome-pro', name: 'Monochrome Studio', colors: ['#09090b', '#27272a', '#71717a', '#fafafa', '#e4e4e7'] }
        ],

        // Normalize any CSS color (#rgb, #rrggbb, rgb(), rgba(), var(--...), named) to 6-digit #hex
        toHex: function(colorStr) {
            if (!colorStr) return null;
            let s = colorStr.toString().trim();
            if (s.toLowerCase().startsWith('var(')) {
                const m = s.match(/var\(\s*(--[^,\s)]+)/i);
                if (m && typeof getComputedStyle === 'function') {
                    const resolved = getComputedStyle(document.documentElement).getPropertyValue(m[1]).trim();
                    if (resolved) s = resolved;
                    else return '#007670';
                } else {
                    return '#007670';
                }
            }
            s = s.toLowerCase();
            if (!s || s === 'transparent' || s === 'none' || s === 'inherit' || s === 'initial' || s === 'currentcolor') return null;
            if (s === 'rgba(0, 0, 0, 0)' || s === 'rgba(0,0,0,0)') return null;
            if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
            if (/^#[0-9a-f]{3}$/i.test(s)) {
                return '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
            }
            if (/^#[0-9a-f]{8}$/i.test(s)) return s.substring(0, 7).toLowerCase();
            const rgbMatch = s.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
            if (rgbMatch) {
                if (rgbMatch[4] !== undefined && parseFloat(rgbMatch[4]) === 0) return null;
                const r = Math.min(255, Math.max(0, parseInt(rgbMatch[1]))).toString(16).padStart(2, '0');
                const g = Math.min(255, Math.max(0, parseInt(rgbMatch[2]))).toString(16).padStart(2, '0');
                const b = Math.min(255, Math.max(0, parseInt(rgbMatch[3]))).toString(16).padStart(2, '0');
                return `#${r}${g}${b}`;
            }
            const namedMap = {
                white: '#ffffff', black: '#000000', gold: '#ffd700', silver: '#c0c0c0',
                red: '#ff0000', blue: '#0000ff', green: '#008000', yellow: '#ffff00',
                orange: '#ffa500', purple: '#800080', pink: '#ffc0cb', teal: '#008080',
                navy: '#000080', gray: '#808080', grey: '#808080', cyan: '#00ffff',
                magenta: '#ff00ff', maroon: '#800000', olive: '#808000', coral: '#ff7f50',
                crimson: '#dc143c', indigo: '#4b0082', violet: '#ee82ee', khaki: '#f0e68c',
                ivory: '#fffff0', beige: '#f5f5dc', wheat: '#f5deb3', tan: '#d2b48c'
            };
            return namedMap[s] || null;
        },

        syncTextColorIndicators: function(color) {
            if (typeof window.syncTextColorIndicators === 'function') {
                window.syncTextColorIndicators(color);
            }
        },

        syncTextColorIndicatorsFromElement: function(el) {
            if (typeof window.syncTextColorIndicatorsFromElement === 'function') {
                window.syncTextColorIndicatorsFromElement(el);
            }
        },

        // Replace the Nth color token inside a CSS gradient string
        replaceGradientStopColor: function(gradStr, stopIndex, newColor) {
            if (!gradStr) return gradStr;
            const colorRegex = /(#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*[\d.]+)?\s*\))/g;
            let idx = 0;
            return gradStr.replace(colorRegex, (match) => {
                if (idx++ === stopIndex) {
                    // If original stop was rgba with alpha < 1 and newColor is #hex, preserve alpha if user wants, or use newColor
                    const alphaMatch = match.match(/rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([\d.]+)\s*\)/i);
                    if (alphaMatch && parseFloat(alphaMatch[1]) > 0 && parseFloat(alphaMatch[1]) < 1 && /^#[0-9a-f]{6}$/i.test(newColor)) {
                        const a = parseFloat(alphaMatch[1]);
                        const r = parseInt(newColor.slice(1, 3), 16);
                        const g = parseInt(newColor.slice(3, 5), 16);
                        const b = parseInt(newColor.slice(5, 7), 16);
                        return `rgba(${r}, ${g}, ${b}, ${a})`;
                    }
                    return newColor;
                }
                return match;
            });
        },

        // Extract all color stops from a gradient string
        extractGradientStops: function(gradStr) {
            if (!gradStr || !gradStr.includes('gradient')) return [];
            const colorRegex = /(#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*[\d.]+)?\s*\))/g;
            const stops = [];
            let m;
            let i = 0;
            while ((m = colorRegex.exec(gradStr)) !== null) {
                const raw = m[1];
                const hex = this.toHex(raw);
                if (hex) {
                    stops.push({ index: i, raw: raw, hex: hex });
                }
                i++;
            }
            return stops;
        },

        // Friendly label for a DOM node inside a template element
        describeNode: function(node, rootContent) {
            if (!node || node === rootContent) return 'Box';
            if (node.classList) {
                if (node.classList.contains('op-toc-header')) return 'TOC Header Divider';
                if (node.classList.contains('op-endnote-header')) return 'Endnotes Divider';
                if (node.classList.contains('op-footnote-divider')) return 'Footnote Divider';
                if (node.classList.contains('op-toc-leader')) return 'TOC Leader Line';
                if (node.classList.contains('op-toc-update-badge')) return 'Update TOC Button';
                if (node.classList.contains('op-toc-page-num')) return 'TOC Page Number';
                if (node.classList.contains('op-toc-title')) return 'TOC Title';
            }
            const txt = (node.textContent || '').replace(/@import[^;]+;/g, '').trim();
            if (txt.length > 0 && txt.length <= 22) {
                return `"${txt.substring(0, 18)}${txt.length > 18 ? '...' : ''}"`;
            }
            const tag = (node.tagName || '').toUpperCase();
            if (['SVG', 'PATH', 'CIRCLE', 'RECT', 'POLYGON', 'LINE', 'ELLIPSE'].includes(tag)) return `Vector (${tag.toLowerCase()})`;
            if (tag === 'TD' || tag === 'TH') return `Table Cell`;
            if (tag === 'TABLE') return `Table`;
            if (tag === 'HR') return `Divider Line`;
            if (/^H[1-6]$/.test(tag)) return `Heading (${tag})`;
            const w = node.style && node.style.width;
            const h = node.style && node.style.height;
            if (h && parseFloat(h) <= 12 && w && (w === '100%' || parseFloat(w) > 30)) return 'Accent Bar / Line';
            if (w && parseFloat(w) <= 12 && h && (h === '100%' || parseFloat(h) > 30)) return 'Vertical Accent Strip';
            if (node.parentElement === rootContent) return 'Main Container';
            return 'Inner Element';
        },

        // Scan a .pub-element and return all editable CSS color slots, gradients, bars, borders, and images
        scanElement: function(el) {
            const result = {
                gradients: [],
                fills: [],
                borders: [],
                svgs: [],
                texts: [],
                bars: [],
                images: [],
                allSwatches: []
            };
            if (!el) return result;
            // Never scan or modify chart widgets, progress bars, smart arrows, or wordart with CSS Color Studio
            const dtype = el.getAttribute ? (el.getAttribute('data-type') || '') : '';
            if (['chart', 'progress-bar', 'smart-arrow', 'wordart', 'beta-wordart', 'emoji'].includes(dtype)) return result;
            if (window.isChartElement && window.isChartElement(el)) return result;
            if (el.querySelector && el.querySelector('.progress-bar-widget, svg.smart-arrow-svg, .wa-wrapper')) return result;

            const content = el.querySelector('.element-content');
            if (!content) return result;

            const nodes = [content, ...Array.from(content.querySelectorAll('*'))].filter(
                n => n.tagName !== 'STYLE' && n.tagName !== 'SCRIPT' && !n.classList.contains('resize-handle') && !n.classList.contains('rotate-handle')
            );

            const textGroups = new Map(); // hex -> { hex, nodes: [], label }
            const svgPrimitiveCount = content.querySelectorAll('svg path, svg polygon, svg polyline, svg rect, svg ellipse, svg circle, svg line').length;
            const shouldGroupSvg = (typeof window.isCompositeSvgElement === 'function' && window.isCompositeSvgElement(el)) || svgPrimitiveCount > 8;
            const svgFillGroups = new Map();
            const svgStrokeGroups = new Map();

            nodes.forEach((node) => {
                if (!node.style && !['SVG', 'PATH', 'RECT', 'CIRCLE', 'POLYGON', 'ELLIPSE', 'LINE', 'POLYLINE'].includes(node.tagName)) return;
                const nodeDesc = this.describeNode(node, content);
                const rawStyle = node.getAttribute ? (node.getAttribute('style') || '') : '';

                // 1. Gradients (background or backgroundImage)
                const bgFull = (node.style && (node.style.backgroundImage || node.style.background)) || '';
                if (bgFull && bgFull.includes('gradient')) {
                    const stops = this.extractGradientStops(bgFull);
                    if (stops.length > 0) {
                        const gradEntry = {
                            node: node,
                            label: `${nodeDesc} Gradient`,
                            rawGradient: bgFull,
                            stops: stops
                        };
                        result.gradients.push(gradEntry);
                        stops.forEach((st, sIdx) => {
                            result.allSwatches.push({
                                category: 'gradient',
                                label: `${nodeDesc} Gradient Stop ${sIdx + 1}`,
                                shortLabel: `Grad ${sIdx + 1}`,
                                hex: st.hex,
                                apply: (newHex) => {
                                    const currentGrad = node.style.backgroundImage && node.style.backgroundImage.includes('gradient')
                                        ? node.style.backgroundImage
                                        : node.style.background;
                                    const updated = this.replaceGradientStopColor(currentGrad, st.index, newHex);
                                    node.style.background = updated;
                                    node.style.webkitPrintColorAdjust = 'exact';
                                    node.style.printColorAdjust = 'exact';
                                }
                            });
                        });
                    }
                } else if (node.style) {
                    // 2. Solid Background Fill
                    const bgCol = node.style.backgroundColor || (rawStyle.match(/background(?:-color)?\s*:\s*([^;]+)/i) || [])[1];
                    if (bgCol && !bgCol.includes('gradient') && !bgCol.includes('url(')) {
                        const hex = this.toHex(bgCol);
                        if (hex) {
                            const slot = {
                                category: 'fill',
                                node: node,
                                label: `${nodeDesc} Fill`,
                                shortLabel: 'Fill',
                                hex: hex,
                                apply: (newHex) => {
                                    node.style.background = newHex;
                                    node.style.backgroundColor = newHex;
                                    node.style.webkitPrintColorAdjust = 'exact';
                                    node.style.printColorAdjust = 'exact';
                                }
                            };
                            result.fills.push(slot);
                            result.allSwatches.push(slot);
                        }
                    }
                }

                // 3. Borders & Accent Side Borders & Outlines
                if (node.style) {
                    const borderProps = [
                        { prop: 'border', colorProp: 'borderColor', widthProp: 'borderWidth', name: 'Border' },
                        { prop: 'borderTop', colorProp: 'borderTopColor', widthProp: 'borderTopWidth', name: 'Top Border' },
                        { prop: 'borderBottom', colorProp: 'borderBottomColor', widthProp: 'borderBottomWidth', name: 'Bottom Border' },
                        { prop: 'borderLeft', colorProp: 'borderLeftColor', widthProp: 'borderLeftWidth', name: 'Left Accent' },
                        { prop: 'borderRight', colorProp: 'borderRightColor', widthProp: 'borderRightWidth', name: 'Right Accent' },
                        { prop: 'outline', colorProp: 'outlineColor', widthProp: 'outlineWidth', name: 'Outline' }
                    ];
                    const hasFullBorder = !!(node.style.borderWidth && parseFloat(node.style.borderWidth) > 0 && node.style.borderStyle !== 'none');
                    borderProps.forEach(bp => {
                        if (bp.prop !== 'border' && bp.prop !== 'outline' && hasFullBorder) {
                            // Skip individual sides if uniform border is set
                            if (node.style.borderTopColor === node.style.borderBottomColor &&
                                node.style.borderLeftColor === node.style.borderRightColor &&
                                node.style.borderTopColor === node.style.borderLeftColor &&
                                node.style.borderTopWidth === node.style.borderLeftWidth) {
                                return;
                            }
                        }
                        if (bp.prop === 'border' && !hasFullBorder) return;
                        let wVal = node.style[bp.widthProp];
                        let cVal = node.style[bp.colorProp];
                        if ((!wVal || !cVal) && rawStyle) {
                            const cssProp = bp.prop.replace(/[A-Z]/g, m => '-' + m.toLowerCase());
                            const mProp = rawStyle.match(new RegExp('(?:^|;)\\s*' + cssProp + '\\s*:\\s*([^;]+)', 'i'));
                            if (mProp && !/\bnone\b/i.test(mProp[1])) {
                                const parts = mProp[1].trim();
                                const wm = parts.match(/(\d+(?:\.\d+)?px)/i);
                                const cm = parts.match(/(var\([^)]+\)|#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|[a-zA-Z]+)$/);
                                if (!wVal && wm) wVal = wm[1];
                                if (!cVal && cm) cVal = cm[1];
                            }
                        }
                        if (wVal && parseFloat(wVal) > 0 && cVal) {
                            const hex = this.toHex(cVal);
                            if (hex) {
                                const bSlot = {
                                    category: 'border',
                                    node: node,
                                    prop: bp.prop,
                                    colorProp: bp.colorProp,
                                    widthProp: bp.widthProp,
                                    widthPx: parseFloat(wVal) || 1,
                                    label: `${nodeDesc} ${bp.name}`,
                                    shortLabel: bp.name,
                                    hex: hex,
                                    apply: (newHex) => {
                                        node.style[bp.colorProp] = newHex;
                                    }
                                };
                                result.borders.push(bSlot);
                                result.allSwatches.push(bSlot);
                            }
                        }
                    });
                }

                // 4. SVG & Vector Elements
                const tag = (node.tagName || '').toUpperCase();
                if (['SVG', 'PATH', 'RECT', 'CIRCLE', 'POLYGON', 'ELLIPSE', 'LINE', 'POLYLINE'].includes(tag)) {
                    const fillAttr = node.getAttribute('fill') || (node.style && node.style.fill);
                    const strokeAttr = node.getAttribute('stroke') || (node.style && node.style.stroke);
                    const fillHex = this.toHex(fillAttr);
                    if (fillHex) {
                        if (shouldGroupSvg) {
                            const key = fillHex.toLowerCase();
                            if (!svgFillGroups.has(key)) {
                                svgFillGroups.set(key, { hex: fillHex, nodes: [node], tag: tag.toLowerCase() });
                            } else {
                                svgFillGroups.get(key).nodes.push(node);
                            }
                        } else {
                            const sSlot = {
                                category: 'svg',
                                node: node,
                                label: `SVG ${tag.toLowerCase()} Fill`,
                                shortLabel: 'Vector',
                                hex: fillHex,
                                apply: (newHex) => {
                                    if (node.hasAttribute('fill')) node.setAttribute('fill', newHex);
                                    if (node.style && node.style.fill) node.style.fill = newHex;
                                }
                            };
                            result.svgs.push(sSlot);
                            result.allSwatches.push(sSlot);
                        }
                    }
                    const strokeHex = this.toHex(strokeAttr);
                    if (strokeHex) {
                        if (shouldGroupSvg) {
                            const key = strokeHex.toLowerCase();
                            if (!svgStrokeGroups.has(key)) {
                                svgStrokeGroups.set(key, { hex: strokeHex, nodes: [node], tag: tag.toLowerCase() });
                            } else {
                                svgStrokeGroups.get(key).nodes.push(node);
                            }
                        } else {
                            const stSlot = {
                                category: 'svg',
                                node: node,
                                label: `SVG ${tag.toLowerCase()} Stroke`,
                                shortLabel: 'Stroke',
                                hex: strokeHex,
                                apply: (newHex) => {
                                    if (node.hasAttribute('stroke')) node.setAttribute('stroke', newHex);
                                    if (node.style && node.style.stroke) node.style.stroke = newHex;
                                }
                            };
                            result.svgs.push(stSlot);
                            result.allSwatches.push(stSlot);
                        }
                    }
                }

                // 5. CSS Width-Based Progress / Skill Bars inside composite divs
                if (tag === 'DIV' && node.style && node.style.width && node.style.width.endsWith('%')) {
                    const pct = parseFloat(node.style.width);
                    if (pct > 0 && pct < 100 && node.children.length === 0 && !(node.textContent || '').trim()) {
                        const parentH = node.parentElement && node.parentElement.style ? parseFloat(node.parentElement.style.height) : 0;
                        const selfH = parseFloat(node.style.height) || parentH;
                        if (selfH > 0 && selfH <= 32) {
                            result.bars.push({
                                node: node,
                                pct: Math.round(pct),
                                label: `Bar Fill (${Math.round(pct)}%)`
                            });
                        }
                    }
                }

                // 6. Embedded Images
                if (tag === 'IMG') {
                    result.images.push({
                        node: node,
                        src: node.src,
                        opacity: node.style.opacity !== '' && node.style.opacity !== undefined ? parseFloat(node.style.opacity) : 1,
                        objectFit: node.style.objectFit || 'cover'
                    });
                }

                // 7. Text Colors (group by hex so user can change matching text colors cleanly)
                if (node.style && node.style.color) {
                    const hasText = Array.from(node.childNodes).some(cn => cn.nodeType === 3 && (cn.textContent || '').trim().length > 0) ||
                                    (node === content || node.parentElement === content) && (node.textContent || '').trim().length > 0;
                    if (hasText) {
                        const tHex = this.toHex(node.style.color);
                        if (tHex) {
                            if (!textGroups.has(tHex)) {
                                textGroups.set(tHex, {
                                    category: 'text',
                                    hex: tHex,
                                    nodes: [node],
                                    label: `Text (${nodeDesc})`,
                                    shortLabel: 'Text'
                                });
                            } else {
                                textGroups.get(tHex).nodes.push(node);
                            }
                        }
                    }
                }
            });

            if (shouldGroupSvg) {
                svgFillGroups.forEach((grp) => {
                    const slot = {
                        category: 'svg',
                        node: grp.nodes[0],
                        nodes: grp.nodes,
                        label: grp.nodes.length > 1 ? `SVG Fill (${grp.nodes.length} shapes)` : `SVG ${grp.tag} Fill`,
                        shortLabel: 'Vector',
                        hex: grp.hex,
                        apply: (newHex) => {
                            grp.nodes.forEach(n => {
                                if (n.hasAttribute('fill') || !(n.style && n.style.fill)) n.setAttribute('fill', newHex);
                                if (n.style && n.style.fill) n.style.fill = newHex;
                            });
                        }
                    };
                    result.svgs.push(slot);
                    result.allSwatches.push(slot);
                });
                svgStrokeGroups.forEach((grp) => {
                    const slot = {
                        category: 'svg',
                        node: grp.nodes[0],
                        nodes: grp.nodes,
                        label: grp.nodes.length > 1 ? `SVG Stroke (${grp.nodes.length} shapes)` : `SVG ${grp.tag} Stroke`,
                        shortLabel: 'Stroke',
                        hex: grp.hex,
                        apply: (newHex) => {
                            grp.nodes.forEach(n => {
                                if (n.hasAttribute('stroke') || !(n.style && n.style.stroke)) n.setAttribute('stroke', newHex);
                                if (n.style && n.style.stroke) n.style.stroke = newHex;
                            });
                        }
                    };
                    result.svgs.push(slot);
                    result.allSwatches.push(slot);
                });
            }

            textGroups.forEach((tg) => {
                const slot = {
                    category: 'text',
                    hex: tg.hex,
                    label: tg.nodes.length > 1 ? `Text Color (${tg.nodes.length} items)` : tg.label,
                    shortLabel: 'Text',
                    apply: (newHex) => {
                        tg.nodes.forEach(n => { n.style.color = newHex; });
                    }
                };
                result.texts.push(slot);
                result.allSwatches.push(slot);
            });

            // Fallback for text elements where color is computed or inherited (e.g. freshly placed text box)
            const isTextEl = el.querySelector('[contenteditable="true"], .text-content') !== null ||
                             el.getAttribute('data-type') === 'text' ||
                             (content && (content.querySelector('[contenteditable="true"]') || content.querySelector('div[contenteditable]')));
            if (result.texts.length === 0 && isTextEl) {
                const textNode = (content && (content.querySelector('[contenteditable="true"]') || content.querySelector('div'))) || content;
                let col = (textNode && textNode.style && textNode.style.color) || (content && content.style && content.style.color);
                if (!col && textNode && window.getComputedStyle) {
                    try { col = window.getComputedStyle(textNode).color; } catch (e) {}
                }
                const tHex = this.toHex(col) || '#000000';
                const slot = {
                    category: 'text',
                    hex: tHex,
                    label: 'Text Color',
                    shortLabel: 'Text',
                    apply: (newHex) => {
                        if (textNode && textNode.style) textNode.style.color = newHex;
                        if (content && content.style) content.style.color = newHex;
                    }
                };
                result.texts.push(slot);
                result.allSwatches.push(slot);
            }

            return result;
        },

        // Populate the "Detected Element Colors" section inside Box Fill dropdown
        populateDropdownSection: function(containerId) {
            const container = document.getElementById(containerId);
            if (!container) return;
            const el = typeof state !== 'undefined' ? state.selectedEl : null;
            if (!el) {
                container.style.display = 'none';
                return;
            }
            const scan = this.scanElement(el);
            if (scan.allSwatches.length === 0) {
                container.style.display = 'none';
                return;
            }
            container.style.display = 'block';
            container.innerHTML = `
                <div class="styled-section-label" style="display:flex; justify-content:space-between; align-items:center;">
                    <span>Detected Element Colors (Click to Edit)</span>
                    <span style="font-size:10px; color:var(--ui-theme-color); cursor:pointer; font-weight:700;" onclick="document.getElementById('textbox-fill-dropdown').style.display='none'; window.TemplateCSSColorEngine.openStudio(state.selectedEl); event.stopPropagation();">Open Studio &rarr;</span>
                </div>
                <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:4px;"></div>
            `;
            const strip = container.lastElementChild;
            scan.allSwatches.slice(0, 12).forEach((sw) => {
                const chip = document.createElement('div');
                chip.style.cssText = 'display:inline-flex; align-items:center; gap:5px; padding:3px 7px 3px 4px; border-radius:14px; border:1px solid var(--ui-border, #cbd5e1); background:var(--ui-bg, #f8fafc); cursor:pointer; font-size:10.5px; font-weight:600; color:var(--ui-text, #1e293b); transition:all 0.15s;';
                chip.title = `Click to change ${sw.label} (${sw.hex})`;
                chip.innerHTML = `<span style="width:14px; height:14px; border-radius:50%; background:${sw.hex}; border:1px solid rgba(0,0,0,0.2); display:inline-block; flex-shrink:0;"></span><span>${sw.shortLabel}</span>`;
                chip.onclick = (e) => {
                    e.stopPropagation();
                    if (!window.CustomColorPicker) return;
                    window.CustomColorPicker.open(chip, sw.hex, (newColor) => {
                        sw.apply(newColor);
                        sw.hex = newColor;
                        chip.firstElementChild.style.background = newColor;
                        if (sw.category === 'text' && typeof window.syncTextColorIndicators === 'function') {
                            window.syncTextColorIndicators(newColor);
                        }
                        if (window.TextBoxStylesSystem) window.TextBoxStylesSystem.updateRibbonIndicators(el);
                        this.refreshRibbonPanel(el);
                        if (typeof pushHistory === 'function') pushHistory();
                        if (typeof updateThumbnails === 'function') updateThumbnails();
                    });
                };
                strip.appendChild(chip);
            });
        },

        // Inject the live "Element Colors & CSS" group into all contextual Ribbon tabs
        injectRibbonGroups: function() {
            const ribbonIds = ['ribbon-format-text', 'ribbon-format-shape', 'ribbon-format-pic', 'ribbon-table-design'];
            ribbonIds.forEach(rId => {
                const rib = document.getElementById(rId);
                if (!rib || rib.querySelector('.op-css-colors-ribbon-group')) return;
                const grp = document.createElement('div');
                grp.className = 'group op-css-colors-ribbon-group';
                grp.innerHTML = `
                    <div style="display:flex; align-items:center; gap:6px; height:100%; padding:0 4px;">
                        <div class="op-css-ribbon-swatch-grid" style="display:grid; grid-template-columns:repeat(4, 18px); grid-auto-rows:18px; gap:4px; align-content:center; min-width:36px;"></div>
                        <div class="tool-btn" onclick="window.TemplateCSSColorEngine.openStudio((window.state && window.state.selectedEl) || null);" title="Customize All CSS Colors, Gradients, Borders & Page Palette" style="min-width:58px;">
                            <i class="fas fa-palette" style="color:var(--ui-theme-color);"></i>
                            <span style="font-size:10.5px; line-height:1.1; margin-top:2px;">CSS Colors<br>&amp; Style</span>
                        </div>
                    </div>
                    <div class="group-label">Element Colors</div>
                `;
                // Insert right after Text Box Styles or Shape Styles or Adjust group
                const styleGrp = rib.querySelector('#group-format-textbox-styles') || rib.children[1] || null;
                if (styleGrp && styleGrp.nextSibling) {
                    rib.insertBefore(grp, styleGrp.nextSibling);
                } else {
                    rib.appendChild(grp);
                }
            });
        },

        // Refresh the live color swatches in the Ribbon and floating quick-pill when selection changes
        refreshRibbonPanel: function(el) {
            this.injectRibbonGroups();
            if (!el && typeof state !== 'undefined') el = state.selectedEl;
            const grids = document.querySelectorAll('.op-css-ribbon-swatch-grid');
            if (!el) {
                grids.forEach(g => { g.innerHTML = ''; });
                this.hideFloatingPill();
                return;
            }
            const scan = this.scanElement(el);
            const swatches = scan.allSwatches.slice(0, 8);
            grids.forEach(grid => {
                grid.innerHTML = '';
                if (swatches.length === 0) {
                    grid.style.display = 'none';
                    return;
                }
                grid.style.display = 'grid';
                grid.style.gridTemplateColumns = `repeat(${Math.min(4, Math.max(1, Math.ceil(swatches.length / 2)))}, 18px)`;
                swatches.forEach(sw => {
                    const dot = document.createElement('div');
                    dot.style.cssText = `width:18px; height:18px; border-radius:4px; background:${sw.hex}; border:1.5px solid rgba(0,0,0,0.25); box-shadow:inset 0 0 0 1px rgba(255,255,255,0.35); cursor:pointer; transition:transform 0.12s;`;
                    dot.title = `${sw.label} (${sw.hex}) - Click to recolor`;
                    dot.onmouseenter = () => { dot.style.transform = 'scale(1.15)'; };
                    dot.onmouseleave = () => { dot.style.transform = 'scale(1)'; };
                dot.onclick = (e) => {
                        e.stopPropagation();
                        if (!window.CustomColorPicker) return;
                        window.CustomColorPicker.open(dot, sw.hex, (newColor) => {
                            sw.apply(newColor);
                            sw.hex = newColor;
                            dot.style.background = newColor;
                            if (sw.category === 'text' && typeof window.syncTextColorIndicators === 'function') {
                                window.syncTextColorIndicators(newColor);
                            }
                            if (window.TextBoxStylesSystem) window.TextBoxStylesSystem.updateRibbonIndicators(el);
                            // Update floating pill dots in-place if open, then refresh after picker closes
                            setTimeout(() => {
                                if (!window.CustomColorPicker || !window.CustomColorPicker.isOpen) {
                                    this.refreshFloatingPill(el);
                                }
                            }, 30);
                            if (typeof pushHistory === 'function') pushHistory();
                            if (typeof updateThumbnails === 'function') updateThumbnails();
                        });
                    };
                    grid.appendChild(dot);
                });
            });
            this.refreshFloatingPill(el, scan);
        },

        hideFloatingPill: function() {
            document.querySelectorAll('.op-floating-css-color-pill, #op-floating-css-color-pill').forEach(p => {
                p.style.display = 'none';
            });
        },

        // Render sleek floating Colors & Style action bar inside Selected Element Overlay (Top-Left, Opposite Quick Actions)
        renderFloatingPill: function(overlay, el, preScanned) {
            if (!overlay || !el || !el.isConnected || (typeof state !== 'undefined' && state.cropMode)) {
                return;
            }
            if (el.getAttribute('data-hf-locked') === 'true' || (el.classList && (el.classList.contains('op-hf-box') || el.classList.contains('page-header') || el.classList.contains('page-footer')))) {
                overlay.querySelectorAll('.op-floating-css-color-pill').forEach(p => p.remove());
                this.hideFloatingPill();
                return;
            }
            const dtype = el.getAttribute('data-type') || '';
            if (['smart-arrow', 'wordart', 'beta-wordart', 'emoji'].includes(dtype) || el.querySelector('svg.smart-arrow-svg, .wa-wrapper, .wa-text')) {
                return;
            }
            // Avoid duplicating Fill/Outline clutter on standard SVG shapes / parametric AutoShapes / Smart Arrows
            const isSuppressedShape = (typeof window.shouldSuppressFloatingCssColorPill === 'function')
                ? window.shouldSuppressFloatingCssColorPill(el)
                : ((dtype === 'shape' && el.hasAttribute('data-shape-id')) ||
                    dtype === 'smart-arrow' ||
                    (typeof window.isQuickShapeControlTarget === 'function' && window.isQuickShapeControlTarget(el)));
            if (isSuppressedShape) {
                overlay.classList.add('is-shape-control-target');
                overlay.querySelectorAll('.op-floating-css-color-pill').forEach(p => p.remove());
                this.hideFloatingPill();
                return;
            }
            overlay.classList.remove('is-shape-control-target');
            // Skip standalone raw images (they use Format Picture sidebar)
            const standaloneImg = window.getElementContentImage ? window.getElementContentImage(el) : null;
            if (dtype === 'image' || standaloneImg) {
                return;
            }

            const tr = (str, params, fallback) => (typeof window.t === 'function' ? window.t(str, params, fallback) : (fallback !== undefined ? fallback : str));

            let pill = overlay.querySelector('.op-floating-css-color-pill');
            if (!pill) {
                pill = document.createElement('div');
                pill.className = 'op-floating-css-color-pill';
                pill.setAttribute('role', 'toolbar');
                pill.setAttribute('aria-label', tr('Color and Style Actions'));
                overlay.appendChild(pill);
            } else {
                pill.setAttribute('aria-label', tr('Color and Style Actions'));
            }
            pill.style.display = '';
            pill.innerHTML = '';

            // Clean up any old legacy detached pill on body
            const legacyBodyPill = document.getElementById('op-floating-css-color-pill');
            if (legacyBodyPill && legacyBodyPill.parentElement === document.body) {
                legacyBodyPill.remove();
            }

            // 1. Dedicated Chart Studio button for Chart elements (instead of CSS Colors & Style)
            const isChart = (dtype === 'chart') || (window.isChartElement && window.isChartElement(el));
            if (isChart) {
                const chartBtn = document.createElement('button');
                chartBtn.type = 'button';
                chartBtn.className = 'cs-floating-pill-btn';
                const chartIcon = document.createElement('i');
                chartIcon.className = 'fas fa-chart-pie';
                chartIcon.style.fontSize = '11px';
                const chartLabel = document.createElement('span');
                chartLabel.className = 'cs-floating-pill-btn-label';
                chartLabel.textContent = ' ' + tr('Edit Chart & Graph');
                chartBtn.appendChild(chartIcon);
                chartBtn.appendChild(chartLabel);
                chartBtn.title = tr('Open Chart & Graph Format Studio');
                chartBtn.onclick = (e) => {
                    e.stopPropagation();
                    if (typeof window.showChartModal === 'function') {
                        window.showChartModal(el);
                    }
                };
                pill.appendChild(chartBtn);
                if (typeof window.updateColorStylePillPosition === 'function') {
                    window.updateColorStylePillPosition(pill, el);
                }
                return;
            }

            // 2. Dedicated Progress Bar Studio button for Progress Bar widgets
            const isProgressBar = (dtype === 'progress-bar') || !!el.querySelector('.progress-bar-widget');
            if (isProgressBar) {
                const pbBtn = document.createElement('button');
                pbBtn.type = 'button';
                pbBtn.className = 'cs-floating-pill-btn';
                const pbIcon = document.createElement('i');
                pbIcon.className = 'fas fa-tasks';
                pbIcon.style.fontSize = '11px';
                const pbLabel = document.createElement('span');
                pbLabel.className = 'cs-floating-pill-btn-label';
                pbLabel.textContent = ' ' + tr('Edit Progress Bar');
                pbBtn.appendChild(pbIcon);
                pbBtn.appendChild(pbLabel);
                pbBtn.title = tr('Open Progress Bar & Meter Studio');
                pbBtn.onclick = (e) => {
                    e.stopPropagation();
                    if (window.ProgressBarEngine && typeof window.ProgressBarEngine.showModal === 'function') {
                        window.ProgressBarEngine.showModal(el);
                    }
                };
                pill.appendChild(pbBtn);
                if (typeof window.updateColorStylePillPosition === 'function') {
                    window.updateColorStylePillPosition(pill, el);
                }
                return;
            }

            const scan = preScanned || this.scanElement(el);
            // Collect unique swatches across fills, borders, vectors, and text
            const seenHexes = new Set();
            const displaySwatches = [];
            scan.allSwatches.forEach(sw => {
                const lower = (sw.hex || '').toLowerCase();
                if (lower && !seenHexes.has(lower) && displaySwatches.length < 5) {
                    seenHexes.add(lower);
                    displaySwatches.push(sw);
                }
            });

            pill.classList.toggle('has-single-swatch', displaySwatches.length === 1);
            displaySwatches.forEach(sw => {
                const dot = document.createElement('div');
                dot.className = 'cs-floating-pill-swatch' + (displaySwatches.length === 1 ? ' single-swatch' : '');
                dot.style.backgroundColor = sw.hex;
                const swLabelTr = tr(sw.label);
                dot.title = tr('{0} ({1}) - Click to change color', [swLabelTr, sw.hex], `${swLabelTr} (${sw.hex}) - Click to change color`);
                dot.onclick = (e) => {
                    e.stopPropagation();
                    if (!window.CustomColorPicker) return;
                    window.CustomColorPicker.open(dot, sw.hex, (newColor) => {
                        sw.apply(newColor);
                        sw.hex = newColor;
                        dot.style.backgroundColor = newColor;
                        if (sw.category === 'text' && typeof window.syncTextColorIndicators === 'function') {
                            window.syncTextColorIndicators(newColor);
                        }
                        if (window.TextBoxStylesSystem) window.TextBoxStylesSystem.updateRibbonIndicators(el);
                        setTimeout(() => {
                            if (!window.CustomColorPicker || !window.CustomColorPicker.isOpen) {
                                this.refreshRibbonPanel(el);
                            }
                        }, 30);
                        if (typeof pushHistory === 'function') pushHistory();
                        if (typeof updateThumbnails === 'function') updateThumbnails();
                    });
                };
                pill.appendChild(dot);
            });

            if (displaySwatches.length > 0) {
                const divider = document.createElement('div');
                divider.className = 'cs-floating-pill-divider';
                pill.appendChild(divider);
            }

            const studioBtn = document.createElement('button');
            studioBtn.type = 'button';
            studioBtn.className = 'cs-floating-pill-btn';
            const studioIcon = document.createElement('i');
            studioIcon.className = 'fas fa-palette';
            studioIcon.style.fontSize = '10px';
            const studioLabel = document.createElement('span');
            studioLabel.className = 'cs-floating-pill-btn-label';
            studioLabel.textContent = ' ' + tr('Colors & Style');
            studioBtn.appendChild(studioIcon);
            studioBtn.appendChild(studioLabel);
            studioBtn.title = tr('Open CSS Color, Gradient & Style Studio');
            studioBtn.onclick = (e) => {
                e.stopPropagation();
                this.openStudio(el);
            };
            pill.appendChild(studioBtn);

            if (typeof window.updateColorStylePillPosition === 'function') {
                window.updateColorStylePillPosition(pill, el);
            }
        },

        // Trigger floating pill update or delegate to active selection overlay
        refreshFloatingPill: function(el, preScanned) {
            if (!el || !el.isConnected) return;
            if (el.getAttribute('data-hf-locked') === 'true' || (el.classList && (el.classList.contains('op-hf-box') || el.classList.contains('page-header') || el.classList.contains('page-footer')))) {
                this.hideFloatingPill();
                return;
            }
            const overlay = document.querySelector('.selected-overlay');
            if (overlay && overlay._boundEl === el) {
                this.renderFloatingPill(overlay, el, preScanned);
            } else if (typeof window.renderSelectionOverlays === 'function') {
                window.renderSelectionOverlays();
            }
        },

        positionFloatingPill: function(el, pill) {
            if (!pill) pill = document.querySelector('.selected-overlay .op-floating-css-color-pill');
            if (!pill || !el || !el.isConnected) return;
            if (typeof window.updateColorStylePillPosition === 'function') {
                window.updateColorStylePillPosition(pill, el);
            }
        },

        // Scan all elements on the current page and group every CSS color across the page
        scanPagePalette: function() {
            const paperEl = document.getElementById('paper');
            const colorMap = new Map(); // hex -> { hex, count, setters: [] }
            if (!paperEl) return [];

            const addSetter = (hex, fn) => {
                if (!hex) return;
                if (!colorMap.has(hex)) {
                    colorMap.set(hex, { hex: hex, count: 0, setters: [] });
                }
                const entry = colorMap.get(hex);
                entry.count++;
                entry.setters.push(fn);
            };

            // Also include paper background if solid color
            const paperBg = this.toHex(paperEl.style.backgroundColor || paperEl.style.background);
            if (paperBg) {
                addSetter(paperBg, (newHex) => {
                    paperEl.style.background = newHex;
                    if (typeof state !== 'undefined' && state.pages && state.pages[state.currentPageIndex]) {
                        state.pages[state.currentPageIndex].background = newHex;
                    }
                });
            }

            paperEl.querySelectorAll('.pub-element').forEach(el => {
                const scan = this.scanElement(el);
                scan.allSwatches.forEach(sw => {
                    addSetter(sw.hex, sw.apply);
                });
            });

            return Array.from(colorMap.values()).sort((a, b) => b.count - a.count);
        },

        // Apply a 1-click designer palette across the current page (maps existing page colors by luminance rank)
        applyDesignerPaletteToPage: function(paletteId) {
            const pal = this.designerPalettes.find(p => p.id === paletteId);
            if (!pal) return;
            const pageColors = this.scanPagePalette();
            if (pageColors.length === 0) return;

            const getLuma = (hex) => {
                const c = hex.replace('#', '');
                const r = parseInt(c.slice(0, 2), 16) || 0;
                const g = parseInt(c.slice(2, 4), 16) || 0;
                const b = parseInt(c.slice(4, 6), 16) || 0;
                return 0.299 * r + 0.587 * g + 0.114 * b;
            };

            // Sort both current page colors and palette colors from darkest to lightest so contrast is preserved!
            const sortedPage = [...pageColors].sort((a, b) => getLuma(a.hex) - getLuma(b.hex));
            const sortedPal = [...pal.colors].sort((a, b) => getLuma(a) - getLuma(b));

            sortedPage.forEach((entry, idx) => {
                const mappedIdx = sortedPage.length === 1
                    ? 0
                    : Math.min(sortedPal.length - 1, Math.round((idx / (sortedPage.length - 1)) * (sortedPal.length - 1)));
                const targetHex = sortedPal[mappedIdx];
                entry.setters.forEach(fn => fn(targetHex));
            });

            if (typeof state !== 'undefined' && state.selectedEl) {
                this.refreshRibbonPanel(state.selectedEl);
                if (window.TextBoxStylesSystem) window.TextBoxStylesSystem.updateRibbonIndicators(state.selectedEl);
                if (typeof window.syncTextColorIndicatorsFromElement === 'function') {
                    window.syncTextColorIndicatorsFromElement(state.selectedEl);
                }
            }
            if (typeof pushHistory === 'function') pushHistory();
            if (typeof updateThumbnails === 'function') updateThumbnails();
        },

        // Open the full interactive CSS Color, Gradient, Border & Theme Studio modal
        openStudio: function(targetEl) {
            const el = targetEl || (typeof state !== 'undefined' ? state.selectedEl : null);
            if (el && typeof window.syncTextColorIndicatorsFromElement === 'function') {
                window.syncTextColorIndicatorsFromElement(el);
            }
            if (el && ((typeof window.isChartElement === 'function' && window.isChartElement(el)) || el.getAttribute('data-type') === 'chart' || (el.dataset && el.dataset.chartConfig))) {
                if (typeof window.showChartModal === 'function') {
                    window.showChartModal(el);
                    return;
                }
            }
            const scan = el ? this.scanElement(el) : { gradients: [], fills: [], borders: [], svgs: [], texts: [], bars: [], images: [], allSwatches: [] };
            const pagePalette = this.scanPagePalette();
            const visualBox = (el && window.TextBoxStylesSystem) ? window.TextBoxStylesSystem.getVisualBoxTarget(el) : (el && el.querySelector('.element-content'));
            const isShapeEl = !!(el && (el.getAttribute('data-type') === 'shape' || el.hasAttribute('data-shape-id')) && el.querySelector('svg'));
            const shapeStyleState = (isShapeEl && window.AutoShapes && typeof window.AutoShapes.getShapeStyleState === 'function')
                ? window.AutoShapes.getShapeStyleState(el)
                : null;
            const curRadius = visualBox ? (parseInt(visualBox.style.borderRadius) || 0) : 0;
            const isRefBox = !!(el && (el.getAttribute('data-toc-box') === 'true' || el.getAttribute('data-footnote-box') === 'true' || el.getAttribute('data-endnote-box') === 'true'));
            const curBorderStyleRaw = shapeStyleState
                ? (shapeStyleState.strokeIsNone ? 'none' : (shapeStyleState.dashMode === 'dash-dot' ? 'dashed' : (shapeStyleState.dashMode || 'solid')))
                : ((visualBox && visualBox.style.borderStyle && visualBox.style.borderStyle !== 'none')
                    ? visualBox.style.borderStyle
                    : (isRefBox ? (el.getAttribute('data-ref-outline') === 'none' ? 'none' : 'dashed') : 'none'));
            const curOutlineStyle = ['solid', 'dashed', 'dotted', 'double'].includes(curBorderStyleRaw) ? curBorderStyleRaw : 'none';
            const rawCurOutlineWidth = shapeStyleState
                ? shapeStyleState.strokeWidth
                : ((visualBox && (parseFloat(visualBox.style.borderWidth) || parseFloat(visualBox.style.borderTopWidth) || parseFloat(visualBox.style.borderLeftWidth)))
                    ? Math.round(parseFloat(visualBox.style.borderWidth || visualBox.style.borderTopWidth || visualBox.style.borderLeftWidth))
                    : 0);
            const curOutlineWidth = curOutlineStyle === 'none'
                ? Math.max(0, Math.min(72, rawCurOutlineWidth))
                : Math.max(1, Math.min(72, rawCurOutlineWidth || 1));

            const uiHtml = `
                <style>
                    .css-studio-wrap { font-family: 'Segoe UI', system-ui, sans-serif; color: var(--ui-text, #1e293b); display: flex; flex-direction: column; gap: 14px; max-height: 68vh; overflow-y: auto; padding-right: 4px; }
                    .css-studio-section { background: var(--ui-bg, #f8fafc); border: 1px solid var(--ui-border, #e2e8f0); border-radius: 8px; padding: 12px 14px; }
                    .css-studio-sec-title { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; color: var(--ui-theme-color, #007670); margin-bottom: 10px; display: flex; align-items: center; justify-content: space-between; }
                    .css-studio-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(175px, 1fr)); gap: 8px; }
                    .css-slot-card { display: flex; align-items: center; gap: 8px; background: var(--ui-panel-bg, #ffffff); border: 1px solid var(--ui-border, #cbd5e1); border-radius: 6px; padding: 6px 10px; cursor: pointer; transition: border-color 0.15s, box-shadow 0.15s; }
                    .css-slot-card:hover { border-color: var(--ui-theme-color, #007670); box-shadow: 0 2px 6px rgba(0,0,0,0.06); }
                    .css-slot-swatch { width: 24px; height: 24px; border-radius: 5px; border: 1px solid rgba(0,0,0,0.22); flex-shrink: 0; box-shadow: inset 0 0 0 1px rgba(255,255,255,0.35); }
                    .css-slot-meta { display: flex; flex-direction: column; min-width: 0; flex: 1; }
                    .css-slot-label { font-size: 11.5px; font-weight: 600; color: var(--ui-text, #1e293b); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
                    .css-slot-hex { font-size: 10px; color: #64748b; font-family: monospace; }
                    .css-theme-card { display: flex; flex-direction: column; gap: 5px; background: var(--ui-panel-bg, #ffffff); border: 1px solid var(--ui-border, #cbd5e1); border-radius: 6px; padding: 7px 9px; cursor: pointer; transition: all 0.15s; }
                    .css-theme-card:hover { border-color: var(--ui-theme-color, #007670); transform: translateY(-1px); box-shadow: 0 3px 8px rgba(0,0,0,0.08); }
                    .css-theme-bar { display: flex; height: 14px; border-radius: 4px; overflow: hidden; border: 1px solid rgba(0,0,0,0.12); }
                    .css-theme-bar > span { flex: 1; height: 100%; }
                </style>
                <div class="css-studio-wrap" id="css-studio-root">
                    ${el ? `
                        <div class="css-studio-section" id="css-studio-el-section">
                            <div class="css-studio-sec-title">
                                <span><i class="fas fa-crosshairs" style="margin-right:6px;"></i> Selected Element Colors &amp; Gradients</span>
                                <span style="font-size:10.5px; font-weight:600; color:#64748b;">Click any color to customize live</span>
                            </div>
                            <div class="css-studio-grid" id="css-studio-el-swatches"></div>
                            <div id="css-studio-el-extras" style="margin-top:10px; display:flex; flex-direction:column; gap:8px;"></div>
                        </div>
                        <div class="css-studio-section">
                            <div class="css-studio-sec-title">
                                <span><i class="fas fa-vector-square" style="margin-right:6px;"></i> Box Fill, Outline &amp; Corner Styling</span>
                            </div>
                            <div style="display:flex; flex-direction:column; gap:10px;">
                                <!-- Row 1: Fill & Outline Color Actions -->
                                <div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center;">
                                    <button type="button" class="btn-secondary" style="padding:5px 10px; font-size:12px; cursor:pointer;" onclick="if(window.TextBoxStylesSystem) window.TextBoxStylesSystem.pickCustomSolidFill(this);">
                                        <i class="fas fa-fill-drip" style="color:var(--ui-theme-color); margin-right:4px;"></i> Set Solid Box Fill...
                                    </button>
                                    <button type="button" class="btn-secondary" id="css-studio-no-fill-btn" style="padding:5px 10px; font-size:12px; cursor:pointer;" title="Remove Fill (Transparent)">
                                        <i class="fas fa-ban" style="color:#ef4444; margin-right:4px;"></i> No Fill
                                    </button>
                                    <button type="button" class="btn-secondary" style="padding:5px 10px; font-size:12px; cursor:pointer;" onclick="if(window.TextBoxStylesSystem) window.TextBoxStylesSystem.pickCustomBorderColor(this);">
                                        <i class="fas fa-border-style" style="color:var(--ui-theme-color); margin-right:4px;"></i> Set Box Outline Color...
                                    </button>
                                </div>
                                <!-- Row 2: Outline Style & Thickness (kept together) -->
                                <div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center; font-size:12px; font-weight:600;">
                                    <label for="css-studio-outline-style" style="white-space:nowrap; margin:0;">Outline Style:</label>
                                    <select id="css-studio-outline-style" style="width:108px; min-width:90px; max-width:120px; flex:0 0 auto; padding:3px 6px; border:1px solid var(--ui-border,#cbd5e1); border-radius:4px; font-size:12px; background:var(--ui-panel-bg,#fff); color:var(--ui-text,#1e293b);">
                                        <option value="none" ${curOutlineStyle === 'none' ? 'selected' : ''}>None</option>
                                        <option value="solid" ${curOutlineStyle === 'solid' ? 'selected' : ''}>Solid</option>
                                        <option value="dashed" ${curOutlineStyle === 'dashed' ? 'selected' : ''}>Dashed</option>
                                        <option value="dotted" ${curOutlineStyle === 'dotted' ? 'selected' : ''}>Dotted</option>
                                        ${!isShapeEl ? `<option value="double" ${curOutlineStyle === 'double' ? 'selected' : ''}>Double</option>` : ''}
                                    </select>
                                    <input type="range" id="css-studio-outline-width" min="0" max="72" step="1" value="${curOutlineWidth}" style="flex:1 1 120px; min-width:100px; max-width:220px; accent-color:var(--ui-theme-color); margin:0;" title="Outline Width (0-72px)">
                                    <div style="display:inline-flex; align-items:center; gap:3px; flex-shrink:0;">
                                        <input type="number" id="css-studio-outline-winput" min="0" max="72" step="1" value="${curOutlineWidth}" style="width:52px; padding:3px 4px; border:1px solid var(--ui-border,#cbd5e1); border-radius:4px; font-size:12px; text-align:center; background:var(--ui-panel-bg,#fff); color:var(--ui-text,#1e293b);" aria-label="Outline Width in pixels">
                                        <span style="font-size:11px; color:var(--ui-text-muted,#64748b);">px</span>
                                    </div>
                                </div>
                                <!-- Row 3: Corner Radius & Border Art (strictly after Outline controls) -->
                                <div style="display:flex; flex-wrap:wrap; gap:12px; align-items:center; justify-content:space-between; font-size:12px; font-weight:600;">
                                    <div style="display:flex; align-items:center; gap:8px; flex:1 1 220px; min-width:0;">
                                        <label for="css-studio-radius-slider" style="white-space:nowrap; margin:0;">Corner Radius:</label>
                                        <input type="range" id="css-studio-radius-slider" min="0" max="60" value="${Math.min(60, curRadius)}" style="flex:1 1 100px; min-width:90px; max-width:200px; accent-color:var(--ui-theme-color); margin:0;">
                                        <span id="css-studio-radius-val" style="min-width:34px; font-variant-numeric:tabular-nums;">${curRadius}px</span>
                                    </div>
                                    <button type="button" class="btn-secondary" style="padding:5px 10px; font-size:12px; cursor:pointer; flex-shrink:0;" onclick="DialogSystem.close(); if(window.BorderArtEngine) window.BorderArtEngine.openForElement(state.selectedEl);">
                                        <i class="fas fa-palette" style="color:var(--ui-theme-color); margin-right:4px;"></i> Border Art...
                                    </button>
                                </div>
                            </div>
                        </div>
                    ` : ''}

                    <div class="css-studio-section">
                        <div class="css-studio-sec-title">
                            <span><i class="fas fa-swatchbook" style="margin-right:6px;"></i> Entire Page Color Palette (${pagePalette.length} Colors Detected)</span>
                            <span style="font-size:10.5px; font-weight:600; color:#64748b;">Replaces color everywhere on this page</span>
                        </div>
                        <div class="css-studio-grid" id="css-studio-page-swatches"></div>
                    </div>

                    <div class="css-studio-section">
                        <div class="css-studio-sec-title">
                            <span><i class="fas fa-magic" style="margin-right:6px;"></i> 1-Click Designer Color Themes (Re-Theme Entire Page)</span>
                        </div>
                        <div class="css-studio-grid" id="css-studio-themes-grid"></div>
                    </div>
                </div>
            `;

            DialogSystem.show('CSS Color, Gradient & Theme Studio', uiHtml, () => {
                if (el) {
                    this.refreshRibbonPanel(el);
                    if (window.TextBoxStylesSystem) window.TextBoxStylesSystem.updateRibbonIndicators(el);
                    if (typeof window.syncTextColorIndicatorsFromElement === 'function') {
                        window.syncTextColorIndicatorsFromElement(el);
                    }
                }
                if (typeof pushHistory === 'function') pushHistory();
                if (typeof updateThumbnails === 'function') updateThumbnails();
            }, true, 'Done');

            const dlgBox = document.getElementById('custom-dialog-box');
            if (dlgBox) {
                dlgBox.style.width = '720px';
                dlgBox.style.maxWidth = '95vw';
            }

            // Populate Selected Element Swatches
            const elGrid = document.getElementById('css-studio-el-swatches');
            if (elGrid && el) {
                if (scan.allSwatches.length === 0) {
                    elGrid.innerHTML = `<div style="grid-column:1/-1; font-size:12px; color:#64748b;">No custom CSS colors detected on this element yet. Use "Set Solid Box Fill" or "Set Box Outline Color" below to add styling.</div>`;
                } else {
                    scan.allSwatches.forEach(sw => {
                        const card = document.createElement('div');
                        card.className = 'css-slot-card';
                        card.innerHTML = `
                            <div class="css-slot-swatch" style="background:${sw.hex};"></div>
                            <div class="css-slot-meta">
                                <span class="css-slot-label" title="${sw.label}">${sw.label}</span>
                                <span class="css-slot-hex">${sw.hex.toUpperCase()}</span>
                            </div>
                        `;
                        card.onclick = (e) => {
                            e.stopPropagation();
                            if (!window.CustomColorPicker) return;
                            window.CustomColorPicker.open(card.firstElementChild, sw.hex, (newColor) => {
                                sw.apply(newColor);
                                sw.hex = newColor;
                                card.firstElementChild.style.background = newColor;
                                card.querySelector('.css-slot-hex').textContent = newColor.toUpperCase();
                                if (sw.category === 'text' && typeof window.syncTextColorIndicators === 'function') {
                                    window.syncTextColorIndicators(newColor);
                                }
                                if (window.TextBoxStylesSystem) window.TextBoxStylesSystem.updateRibbonIndicators(el);
                                this.refreshRibbonPanel(el);
                                if (typeof pushHistory === 'function') pushHistory();
                                if (typeof updateThumbnails === 'function') updateThumbnails();
                            });
                        };
                        elGrid.appendChild(card);
                    });
                }

                // Populate Extras: CSS Bar Sliders, Border Weight Sliders, and Embedded Image Controls
                const extras = document.getElementById('css-studio-el-extras');
                if (extras) {
                    scan.bars.forEach((bar) => {
                        const row = document.createElement('div');
                        row.style.cssText = 'display:flex; align-items:center; gap:10px; font-size:12px; background:var(--ui-panel-bg,#fff); padding:6px 10px; border-radius:6px; border:1px solid var(--ui-border,#cbd5e1);';
                        row.innerHTML = `
                            <span style="font-weight:600; min-width:120px;"><i class="fas fa-tasks" style="color:var(--ui-theme-color); margin-right:5px;"></i> ${bar.label}:</span>
                            <input type="range" min="1" max="100" value="${bar.pct}" style="flex:1; accent-color:var(--ui-theme-color);">
                            <span style="font-weight:700; min-width:38px; text-align:right;">${bar.pct}%</span>
                        `;
                        const rng = row.querySelector('input');
                        const valSpan = row.lastElementChild;
                        rng.oninput = () => {
                            bar.node.style.width = rng.value + '%';
                            valSpan.textContent = rng.value + '%';
                        };
                        rng.onchange = () => {
                            if (typeof pushHistory === 'function') pushHistory();
                            if (typeof updateThumbnails === 'function') updateThumbnails();
                        };
                        extras.appendChild(row);
                    });

                    scan.images.forEach((imgItem, idx) => {
                        const row = document.createElement('div');
                        row.style.cssText = 'display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; font-size:12px; background:var(--ui-panel-bg,#fff); padding:6px 10px; border-radius:6px; border:1px solid var(--ui-border,#cbd5e1);';
                        const opPct = Math.round(imgItem.opacity * 100);
                        row.innerHTML = `
                            <div style="display:flex; align-items:center; gap:8px;">
                                <i class="fas fa-image" style="color:var(--ui-theme-color);"></i>
                                <span style="font-weight:600;">Embedded Photo ${scan.images.length > 1 ? idx + 1 : ''}</span>
                                <button type="button" class="btn-secondary" style="padding:3px 9px; font-size:11.5px; cursor:pointer;">Swap Photo...</button>
                            </div>
                            <div style="display:flex; align-items:center; gap:6px;">
                                <span style="font-weight:600;">Photo Opacity:</span>
                                <input type="range" min="5" max="100" value="${opPct}" style="width:90px; accent-color:var(--ui-theme-color);">
                                <span style="min-width:34px; font-weight:700;">${opPct}%</span>
                            </div>
                        `;
                        const swapBtn = row.querySelector('button');
                        swapBtn.onclick = () => {
                            const fInput = document.createElement('input');
                            fInput.type = 'file';
                            fInput.accept = 'image/*,.tif,.tiff,image/tiff';
                            fInput.onchange = (ev) => {
                                if (ev.target.files && ev.target.files[0]) {
                                    const picked = ev.target.files[0];
                                    const applyUrl = (url) => {
                                        imgItem.node.src = url;
                                        if (typeof pushHistory === 'function') pushHistory();
                                        if (typeof updateThumbnails === 'function') updateThumbnails();
                                    };
                                    if (window.OP_TIFF && window.OP_TIFF.isTiffFile(picked)) {
                                        window.OP_TIFF.decodeFileToDataUrl(picked, applyUrl);
                                    } else {
                                        const reader = new FileReader();
                                        reader.onload = (loadEv) => applyUrl(loadEv.target.result);
                                        reader.readAsDataURL(picked);
                                    }
                                }
                            };
                            fInput.click();
                        };
                        const opSlider = row.querySelector('input[type="range"]');
                        const opLabel = row.querySelector('div:last-child span:last-child');
                        opSlider.oninput = () => {
                            imgItem.node.style.opacity = (parseInt(opSlider.value) / 100).toFixed(2);
                            opLabel.textContent = opSlider.value + '%';
                        };
                        opSlider.onchange = () => {
                            if (typeof pushHistory === 'function') pushHistory();
                            if (typeof updateThumbnails === 'function') updateThumbnails();
                        };
                        extras.appendChild(row);
                    });
                }

                // Corner radius slider wiring
                const rSlider = document.getElementById('css-studio-radius-slider');
                const rVal = document.getElementById('css-studio-radius-val');
                if (rSlider && visualBox) {
                    rSlider.oninput = () => {
                        const rCss = parseInt(rSlider.value, 10) > 0 ? `${rSlider.value}px` : '0px';
                        visualBox.style.borderRadius = rCss;
                        if (el) {
                            el.style.borderRadius = rCss;
                            el.setAttribute('data-rounded-corners', rCss);
                            const imgEl = el.querySelector('img');
                            if (imgEl && (!imgEl.style.clipPath || imgEl.style.clipPath === 'none')) {
                                imgEl.style.borderRadius = rCss;
                            }
                        }
                        if (rVal) rVal.textContent = rSlider.value + 'px';
                    };
                    rSlider.onchange = () => {
                        if (typeof pushHistory === 'function') pushHistory();
                        if (typeof updateThumbnails === 'function') updateThumbnails();
                    };
                }

                // No Fill button wiring (keeps border/outline completely intact for both text boxes and shapes)
                const noFillBtn = document.getElementById('css-studio-no-fill-btn');
                if (noFillBtn && el) {
                    noFillBtn.addEventListener('click', (ev) => {
                        ev.stopPropagation();
                        if (isShapeEl && window.AutoShapes && typeof window.AutoShapes.setShapeFill === 'function') {
                            window.AutoShapes.setShapeFill(el, 'none');
                            if (typeof window.updateShapeControlOverlay === 'function') {
                                window.updateShapeControlOverlay(null, el);
                            }
                        } else if (window.TextBoxStylesSystem && typeof window.TextBoxStylesSystem.applyFill === 'function') {
                            window.TextBoxStylesSystem.applyFill('transparent');
                        } else if (visualBox) {
                            visualBox.style.background = 'transparent';
                            visualBox.style.backgroundImage = 'none';
                            visualBox.style.backgroundColor = 'transparent';
                        }
                        this.refreshRibbonPanel(el);
                        if (typeof pushHistory === 'function') pushHistory();
                        if (typeof updateThumbnails === 'function') updateThumbnails();
                    });
                }

                // Outline style & width wiring (supports 0-72px thick frame borders cleanly)
                const oStyleSel = document.getElementById('css-studio-outline-style');
                const oWidthSlider = document.getElementById('css-studio-outline-width');
                const oWidthInput = document.getElementById('css-studio-outline-winput');
                const clampOutlinePx = (raw) => {
                    const n = parseInt(raw, 10);
                    if (isNaN(n)) return 0;
                    return Math.max(0, Math.min(72, n));
                };
                const syncOutlineStyleSelectUI = (nextVal) => {
                    if (!oStyleSel) return;
                    if (oStyleSel.value !== nextVal) oStyleSel.value = nextVal;
                    const idx = oStyleSel.selectedIndex;
                    const customWrap = oStyleSel.nextElementSibling;
                    if (customWrap && customWrap.classList && customWrap.classList.contains('custom-dom-select')) {
                        const labelSpan = customWrap.querySelector('span');
                        if (labelSpan && idx >= 0 && oStyleSel.options[idx]) {
                            labelSpan.innerText = oStyleSel.options[idx].text;
                        }
                        const optList = customWrap.querySelector('.custom-dom-select-list');
                        if (optList) {
                            Array.from(optList.children).forEach((child, i) => {
                                child.classList.toggle('is-selected', i === idx);
                            });
                        }
                    }
                };
                const applyBoxOutline = (commitHistory = true, rawWidthOverride = undefined) => {
                    const st = oStyleSel ? oStyleSel.value : 'none';
                    const rawW = (rawWidthOverride !== undefined)
                        ? rawWidthOverride
                        : (oWidthSlider ? oWidthSlider.value : (oWidthInput ? oWidthInput.value : 0));
                    const w = clampOutlinePx(rawW);
                    if (oWidthSlider && String(oWidthSlider.value) !== String(w)) oWidthSlider.value = String(w);
                    if (oWidthInput && document.activeElement !== oWidthInput) oWidthInput.value = String(w);

                    if (isShapeEl && window.AutoShapes) {
                        if (st === 'none' || w <= 0) {
                            if (typeof window.AutoShapes.setShapeStrokeWidth === 'function') {
                                window.AutoShapes.setShapeStrokeWidth(el, 0);
                            }
                        } else {
                            if (typeof window.AutoShapes.setShapeStrokeWidth === 'function') {
                                window.AutoShapes.setShapeStrokeWidth(el, w);
                            }
                            if (typeof window.AutoShapes.setShapeDash === 'function') {
                                window.AutoShapes.setShapeDash(el, st === 'double' ? 'solid' : st);
                            }
                        }
                        if (typeof window.updateShapeControlOverlay === 'function') {
                            window.updateShapeControlOverlay(null, el);
                        }
                    } else if (visualBox) {
                        if (st === 'none' || w <= 0) {
                            visualBox.style.borderStyle = 'none';
                            visualBox.style.borderWidth = '0px';
                            if (isRefBox && el) {
                                el.setAttribute('data-ref-outline', 'none');
                                el.style.borderStyle = '';
                                el.style.borderWidth = '';
                                el.style.borderColor = '';
                            }
                        } else {
                            const existingCol = (visualBox.style.borderColor && visualBox.style.borderColor !== 'transparent')
                                ? visualBox.style.borderColor
                                : (visualBox.style.borderTopColor && visualBox.style.borderTopColor !== 'transparent' ? visualBox.style.borderTopColor : '#334155');
                            visualBox.style.boxSizing = 'border-box';
                            visualBox.style.borderStyle = st;
                            visualBox.style.borderWidth = w + 'px';
                            visualBox.style.borderColor = existingCol;
                            if (isRefBox && el) {
                                el.setAttribute('data-ref-outline', 'custom');
                                el.style.borderStyle = '';
                                el.style.borderWidth = '';
                                el.style.borderColor = '';
                            }
                        }
                    }
                    if (window.TextBoxStylesSystem && typeof window.TextBoxStylesSystem.updateRibbonIndicators === 'function') {
                        window.TextBoxStylesSystem.updateRibbonIndicators(el);
                    }
                    if (commitHistory) {
                        if (typeof pushHistory === 'function') pushHistory();
                        if (typeof updateThumbnails === 'function') updateThumbnails();
                    }
                };
                if (oStyleSel) {
                    oStyleSel.addEventListener('change', () => {
                        if (oStyleSel.value !== 'none') {
                            const curW = clampOutlinePx(oWidthInput ? oWidthInput.value : (oWidthSlider ? oWidthSlider.value : 0));
                            applyBoxOutline(true, curW > 0 ? curW : 1);
                        } else {
                            if (oWidthSlider) oWidthSlider.value = '0';
                            if (oWidthInput) oWidthInput.value = '0';
                            applyBoxOutline(true, 0);
                        }
                    });
                }
                if (oWidthSlider) {
                    oWidthSlider.addEventListener('input', () => {
                        const w = clampOutlinePx(oWidthSlider.value);
                        if (oWidthInput) oWidthInput.value = String(w);
                        if (w > 0 && oStyleSel && oStyleSel.value === 'none') {
                            syncOutlineStyleSelectUI('solid');
                        } else if (w === 0 && oStyleSel && oStyleSel.value !== 'none') {
                            syncOutlineStyleSelectUI('none');
                        }
                        applyBoxOutline(false, w);
                    });
                    oWidthSlider.addEventListener('change', () => {
                        const w = clampOutlinePx(oWidthSlider.value);
                        if (w > 0 && oStyleSel && oStyleSel.value === 'none') {
                            syncOutlineStyleSelectUI('solid');
                        } else if (w === 0 && oStyleSel && oStyleSel.value !== 'none') {
                            syncOutlineStyleSelectUI('none');
                        }
                        applyBoxOutline(true, w);
                    });
                }
                if (oWidthInput) {
                    oWidthInput.addEventListener('input', () => {
                        if (oWidthInput.value === '') return;
                        const w = clampOutlinePx(oWidthInput.value);
                        if (w > 0 && oStyleSel && oStyleSel.value === 'none') {
                            syncOutlineStyleSelectUI('solid');
                        } else if (w === 0 && oStyleSel && oStyleSel.value !== 'none') {
                            syncOutlineStyleSelectUI('none');
                        }
                        applyBoxOutline(false, w);
                    });
                    oWidthInput.addEventListener('change', () => {
                        const w = clampOutlinePx(oWidthInput.value);
                        oWidthInput.value = String(w);
                        if (w > 0 && oStyleSel && oStyleSel.value === 'none') {
                            syncOutlineStyleSelectUI('solid');
                        } else if (w === 0 && oStyleSel && oStyleSel.value !== 'none') {
                            syncOutlineStyleSelectUI('none');
                        }
                        applyBoxOutline(true, w);
                    });
                }
            }

            // Populate Page Palette Swatches
            const pageGrid = document.getElementById('css-studio-page-swatches');
            if (pageGrid) {
                pagePalette.forEach(pEntry => {
                    const card = document.createElement('div');
                    card.className = 'css-slot-card';
                    card.innerHTML = `
                        <div class="css-slot-swatch" style="background:${pEntry.hex};"></div>
                        <div class="css-slot-meta">
                            <span class="css-slot-label">Page Color (${pEntry.count}x)</span>
                            <span class="css-slot-hex">${pEntry.hex.toUpperCase()}</span>
                        </div>
                    `;
                    card.onclick = (e) => {
                        e.stopPropagation();
                        if (!window.CustomColorPicker) return;
                        window.CustomColorPicker.open(card.firstElementChild, pEntry.hex, (newColor) => {
                            pEntry.setters.forEach(fn => fn(newColor));
                            pEntry.hex = newColor;
                            card.firstElementChild.style.background = newColor;
                            card.querySelector('.css-slot-hex').textContent = newColor.toUpperCase();
                            if (el) {
                                this.refreshRibbonPanel(el);
                                if (window.TextBoxStylesSystem) window.TextBoxStylesSystem.updateRibbonIndicators(el);
                                if (typeof window.syncTextColorIndicatorsFromElement === 'function') {
                                    window.syncTextColorIndicatorsFromElement(el);
                                }
                            }
                            if (typeof pushHistory === 'function') pushHistory();
                            if (typeof updateThumbnails === 'function') updateThumbnails();
                        });
                    };
                    pageGrid.appendChild(card);
                });
            }

            // Populate 1-Click Designer Themes
            const themesGrid = document.getElementById('css-studio-themes-grid');
            if (themesGrid) {
                this.designerPalettes.forEach(pal => {
                    const tCard = document.createElement('div');
                    tCard.className = 'css-theme-card';
                    tCard.innerHTML = `
                        <div style="font-size:11px; font-weight:700; color:var(--ui-text,#1e293b);">${pal.name}</div>
                        <div class="css-theme-bar">
                            ${pal.colors.map(c => `<span style="background:${c};"></span>`).join('')}
                        </div>
                    `;
                    tCard.onclick = () => {
                        this.applyDesignerPaletteToPage(pal.id);
                        DialogSystem.close();
                        this.openStudio(el);
                    };
                    themesGrid.appendChild(tCard);
                });
            }
        }
    };

    // Hook selectElement, deselect, scroll, mouseup, and contextmenu so the Ribbon & Floating Pill stay synced
    const ensureSelectHooksWrapped = () => {
        if (typeof window.selectElement === 'function' && !window.selectElement._cssColorHooked) {
            const origSelect = window.selectElement;
            const wrappedSelect = function(el) {
                const res = origSelect.apply(this, arguments);
                if (window.TemplateCSSColorEngine) {
                    window.TemplateCSSColorEngine.refreshRibbonPanel(el);
                }
                return res;
            };
            wrappedSelect._cssColorHooked = true;
            window.selectElement = wrappedSelect;
        }

        if (typeof window.deselect === 'function' && !window.deselect._cssColorHooked) {
            const origDeselect = window.deselect;
            const wrappedDeselect = function() {
                const res = origDeselect.apply(this, arguments);
                if (window.TemplateCSSColorEngine) {
                    window.TemplateCSSColorEngine.hideFloatingPill();
                }
                return res;
            };
            wrappedDeselect._cssColorHooked = true;
            window.deselect = wrappedDeselect;
        }
    };

    const installSelectionHooks = () => {
        if (typeof window.selectElement !== 'function') {
            setTimeout(installSelectionHooks, 100);
            return;
        }
        ensureSelectHooksWrapped();
        // Re-verify hooks after late 1500ms patches in system-patches.js and legacy-fixes.js
        setTimeout(ensureSelectHooksWrapped, 600);
        setTimeout(ensureSelectHooksWrapped, 1700);

        if (window._cssColorEngineHooked) return;
        window._cssColorEngineHooked = true;

        // Keep floating pill aligned on scroll/drag/resize and restore after mouseup
        const vp = document.getElementById('viewport');
        if (vp) {
            vp.addEventListener('scroll', () => {
                if (typeof state !== 'undefined' && state.selectedEl && window.TemplateCSSColorEngine) {
                    window.TemplateCSSColorEngine.positionFloatingPill(state.selectedEl);
                }
            }, { passive: true });
        }
        document.addEventListener('mousemove', () => {
            if (typeof state !== 'undefined' && (state.dragMode || state.isDragging) && window.TemplateCSSColorEngine) {
                window.TemplateCSSColorEngine.hideFloatingPill();
            }
        }, { passive: true });
        window.addEventListener('resize', () => {
            if (typeof state !== 'undefined' && state.selectedEl && window.TemplateCSSColorEngine) {
                window.TemplateCSSColorEngine.positionFloatingPill(state.selectedEl);
            }
        }, { passive: true });
        document.addEventListener('mouseup', (e) => {
            ensureSelectHooksWrapped();
            if (typeof state !== 'undefined' && state.selectedEl && window.TemplateCSSColorEngine) {
                // Do not refresh if clicking inside color picker or modal dialog
                if (e.target && e.target.closest && e.target.closest('.custom-color-picker, #custom-dialog-overlay, #op-floating-css-color-pill')) {
                    return;
                }
                setTimeout(() => {
                    if (typeof state !== 'undefined' && state.selectedEl && window.TemplateCSSColorEngine) {
                        window.TemplateCSSColorEngine.refreshRibbonPanel(state.selectedEl);
                    }
                }, 20);
            }
        }, { passive: true });

        // Upgrade ContextMenuActions.formatTextBox so Format Text Box opens the rich CSS Color & Box Studio (or Chart Studio for charts), while keeping Shape Format Properties independent
        if (typeof window.ContextMenuActions !== 'undefined') {
            const prevFormatTextBox = window.ContextMenuActions.formatTextBox;
            window.ContextMenuActions.formatTextBox = function() {
                const sel = typeof state !== 'undefined' ? state.selectedEl : null;
                if (sel && window.isChartElement && window.isChartElement(sel)) {
                    if (typeof window.showChartModal === 'function') window.showChartModal(sel);
                    return;
                }
                if (sel && (sel.getAttribute('data-type') === 'progress-bar' || (sel.querySelector && sel.querySelector('.progress-bar-widget')))) {
                    if (window.ProgressBarEngine && typeof window.ProgressBarEngine.showModal === 'function') {
                        window.ProgressBarEngine.showModal(sel);
                        return;
                    }
                }
                if (sel && (sel.getAttribute('data-type') === 'shape' || sel.hasAttribute('data-shape-id')) && typeof prevFormatTextBox === 'function') {
                    return prevFormatTextBox.apply(this, arguments);
                }
                if (window.TemplateCSSColorEngine) {
                    window.TemplateCSSColorEngine.openStudio(sel);
                }
            };
        }

        // Inject "Customize Element Colors & CSS..." into Right-Click Context Menu
        const ctxMenu = document.getElementById('context-menu');
        if (ctxMenu && !document.getElementById('ctx-item-css-studio')) {
            const item = document.createElement('div');
            item.id = 'ctx-item-css-studio';
            item.className = 'context-item';
            item.innerHTML = `<i class="fas fa-palette" style="color:var(--ui-theme-color);"></i> Customize Colors &amp; CSS Style...`;
            item.onclick = () => {
                ctxMenu.style.display = 'none';
                const sel = typeof state !== 'undefined' ? state.selectedEl : null;
                if (sel && window.isChartElement && window.isChartElement(sel)) {
                    if (typeof window.showChartModal === 'function') window.showChartModal(sel);
                    return;
                }
                if (window.TemplateCSSColorEngine) {
                    window.TemplateCSSColorEngine.openStudio(sel);
                }
            };
            ctxMenu.insertBefore(item, ctxMenu.firstChild);
        }

        window.TemplateCSSColorEngine.injectRibbonGroups();
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', installSelectionHooks);
    } else {
        setTimeout(installSelectionHooks, 50);
    }

})();


(function applyUITheme() {
    const style = document.createElement('style');
    // CSS extracted to style.css
    document.head.appendChild(style);

    // Spinner Trigger Logic
    document.addEventListener('click', (e) => {
        if(e.target && e.target.closest && e.target.closest('.cat-btn')) {
            const grid = document.getElementById('template-grid');
            if (grid) {
                grid.classList.add('is-loading');
                setTimeout(() => { grid.classList.remove('is-loading'); }, 250); 
            }
        }
    });
    
    const originalShow = window.showTemplateModal;
    if (typeof originalShow === 'function' && !window._loaderHooked) {
        window._loaderHooked = true;
        window.showTemplateModal = function() {
            originalShow();
            const grid = document.getElementById('template-grid');
            if (grid) {
                grid.classList.add('is-loading');
                setTimeout(() => grid.classList.remove('is-loading'), 250);
            }
        }
    }
})();


(function initFormatIndicator() {
    const style = document.createElement('style');
    // CSS extracted to style.css
    document.head.appendChild(style);

    const oldIndicator = document.getElementById('op-format-indicator');
    if (oldIndicator) oldIndicator.remove(); 
    
    const indicator = document.createElement('div');
    indicator.id = 'op-format-indicator';
    
    indicator.title = "To change the page size, click 'Size' in the Home tab.";
    document.body.appendChild(indicator);

    const makeIcon = (label, vw, w, fs, y) => `
        <svg width="${w}" height="35" viewBox="0 0 ${vw} 28" style="display:block;">
            <path d="M 2 28 L 2 4 C 2 2.9 2.9 2 4 2 L ${vw-4} 2 C ${vw-2.9} 2 ${vw-2} 2.9 ${vw-2} 4 L ${vw-2} 28" fill="none" stroke="currentColor" stroke-width="0.8"/>
            <text x="${vw/2}" y="${y}" font-family="Arial, sans-serif" font-size="${fs}" font-weight="bold" fill="currentColor" text-anchor="middle">${label}</text>
        </svg>
    `;

    const makeEnvelopeIcon = (label, fs = 8) => `
        <svg width="40" height="35" viewBox="0 0 36 28" style="display:block;">
            <path d="M 2 20 L 2 4 C 2 2.9 2.9 2 4 2 L 32 2 C 33.1 2 34 2.9 34 4 L 34 20 C 34 21.1 33.1 22 32 22 L 4 22 C 2.9 22 2 21.1 2 20 Z" fill="none" stroke="currentColor" stroke-width="0.8"/>
            <path d="M 3 3.5 L 18 12.5 L 33 3.5" fill="none" stroke="currentColor" stroke-opacity="0.45" stroke-width="0.7" stroke-linejoin="round"/>
            <text x="18" y="18.2" font-family="Arial, sans-serif" font-size="${fs}" font-weight="bold" fill="currentColor" text-anchor="middle">${label}</text>
        </svg>
    `;

    window.setPageFormatIcon = function(format) {
        let svg = '';
        const f = format ? format.toLowerCase() : '';
        if (f === 'letter') svg = makeIcon('LETTER', 32, 40, 6.5, 17);
        else if (f === 'a2') svg = makeIcon('A2', 24, 30, 10, 18);
        else if (f === 'a3') svg = makeIcon('A3', 24, 30, 10, 18);
        else if (f === 'a4') svg = makeIcon('A4', 24, 30, 10, 18);
        else if (f === 'a5') svg = makeIcon('A5', 24, 30, 10, 18);
        else if (f === 'legal') svg = makeIcon('LEGAL', 24, 30, 5.5, 17);
        else if (f === 'tabloid') svg = makeIcon('TABLOID', 34, 42, 5.5, 17);
        else if (f === 'dl') svg = makeEnvelopeIcon('DL', 8);
        else if (f === 'c6') svg = makeEnvelopeIcon('C6', 8);
        else if (f === 'c5') svg = makeEnvelopeIcon('C5', 8);
        else if (f === 'c4') svg = makeEnvelopeIcon('C4', 8);
        else if (f === 'us10') svg = makeEnvelopeIcon('#10', 7.5);
        else if (f === 'businesscard') {
            svg = `
            <svg width="40" height="35" viewBox="0 0 36 28" style="display:block;">
                <path d="M 2 20 L 2 4 C 2 2.9 2.9 2 4 2 L 32 2 C 33.1 2 34 2.9 34 4 L 34 20 C 34 21.1 33.1 22 32 22 L 4 22 C 2.9 22 2 21.1 2 20 Z" fill="none" stroke="currentColor" stroke-width="0.8"/>
                <text x="18" y="14" font-family="Arial, sans-serif" font-size="7" font-weight="bold" fill="currentColor" text-anchor="middle">CARD</text>
            </svg>`;
        }
        else if (f === 'square') svg = makeIcon('SQUARE', 28, 28, 5.5, 17);
        else svg = makeIcon('CUSTOM', 34, 42, 5.5, 17);
        
        indicator.innerHTML = svg;
        indicator.style.transform = 'scale(1.1)';
        setTimeout(() => { indicator.style.transform = 'scale(1)'; }, 150);
        if (typeof window.updateCardSheetRibbonVisibility === 'function') {
            window.updateCardSheetRibbonVisibility();
        }
    };

    indicator.innerHTML = makeIcon('A4', 24, 30, 10, 18);

    const originalLoad = window.loadTemplate;
    if (typeof originalLoad === 'function' && !window._formatHooked) {
        window._formatHooked = true;
        window.loadTemplate = function(t) {
            if (typeof window.notifyDesktopNewDocument === 'function') {
                window.notifyDesktopNewDocument(true);
            }
            originalLoad(t);
            const p0 = (t && t.pages && t.pages[0]) || {};
            let w = parseFloat(t.w || p0.width || 794);
            let h = parseFloat(t.h || p0.height || 1123);
            if (typeof window.isPaperPairedSpread === 'function' && window.isPaperPairedSpread(document.getElementById('paper'))) {
                const singleW = parseFloat(document.getElementById('paper').dataset.spreadSplitX);
                if (singleW > 0 && w > singleW * 1.5) w = w / 2;
            }
            const activeDpi = (p0.dpi) || (typeof state !== 'undefined' && state.dpi) || 96;
            let fmt = t.format || p0.format || (typeof state !== 'undefined' && state.format);
            if (!fmt || fmt === 'Custom') {
                if (window.UnitConversionService && window.UnitConversionService.detectFormat) {
                    fmt = window.UnitConversionService.detectFormat(w, h, activeDpi);
                } else {
                    let shortEdge = Math.min(w, h);
                    let longEdge = Math.max(w, h);
                    
                    if (Math.abs(w - h) <= 10) fmt = 'Square';
                    else if (shortEdge >= 1100) fmt = 'A3';
                    else if (shortEdge >= 1000) fmt = 'Tabloid';
                    else if (shortEdge >= 810 && longEdge > 1100) fmt = 'Legal';
                    else if (shortEdge > 800) fmt = 'Letter';
                    else if (shortEdge < 400 && longEdge < 450) fmt = 'BusinessCard';
                    else if (shortEdge < 600) fmt = 'A5';
                    else fmt = 'A4';
                }
            }
            if (typeof state !== 'undefined') state.format = fmt;
            window.setPageFormatIcon(fmt);
        };
    }
})();
