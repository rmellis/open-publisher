// OpenPublisher Tablet & iPad Touch Support Layer (Phase 1)
// Strictly touch-event gated: zero changes to desktop mouse or keyboard paths.
(function installOpenPublisherTouchSupport() {
    'use strict';

    const TOUCH_SLOP_PX = 6;
    const LONG_PRESS_MS = 500;
    const LONG_PRESS_SLOP_PX = 8;
    const DOUBLE_TAP_MS = 320;
    const DOUBLE_TAP_DIST_PX = 28;
    const GHOST_MOUSE_MS = 650;
    const GHOST_MOUSE_DIST_PX = 30;

    const HANDLE_SELECTOR = '.resize-handle, .rotate-handle, .selection-edge-drag, .arrow-tip-handle, .shape-adjust-handle, .connector-end-handle, .text-margin-handle, .shape-edit-handle, .op-wrap-point-handle, .op-wrap-edge-hit';
    const UI_CHROME_BAILOUT_SELECTOR = [
        '#native-3d-overlay',
        '#drawing-overlay-canvas',
        '.modal-overlay',
        '.custom-dialog-overlay',
        '#custom-dialog-overlay',
        '.op-ref-modal-backdrop',
        '.op-ref-modal-window',
        '.pub-context-menu',
        '.custom-dropdown',
        '.dropdown-menu',
        '.custom-color-picker',
        '#dashboard-overlay',
        '#splash-screen',
        '.sidebar',
        '#sidebar',
        '.op-sidebar',
        '.sidebar-panel',
        '#op-table-sidebar',
        '.ribbon-container',
        '.title-bar',
        '.status-bar',
        '#zoom-slider-container',
        '#sidebar-toggle-trigger',
        '#op-touch-multiselect-btn',
        '#op-phone-ribbon-toggle',
        '#op-shape-draw-pill',
        '.element-quick-actions',
        '.shape-control-overlay',
        '.arrow-tip-slider-overlay',
        '#float-toolbar',
        '#wa-float-toolbar',
        '.op-textflow-pill',
        '.op-floating-css-color-pill',
        '#op-floating-css-color-pill',
        '.floating-return-btn',
        'input',
        'textarea',
        'select',
        'button'
    ].join(', ');

    const EMPTY_BG_SELECTOR = '.pub-element, .selected-overlay, ' + HANDLE_SELECTOR + ', .element-quick-actions, .custom-guide';

    let mode = 'idle'; // 'idle' | 'handle-drag' | 'object-tap' | 'object-drag' | 'empty-pending' | 'pan' | 'pinch' | 'pinch-cooldown' | 'context-menu'
    let activeTouchId = null;
    let gesture = null;
    let pinchState = null;
    let pinchRafId = 0;
    let pendingPinchTouches = null;
    let lastTap = null;
    let lastHandledTouch = { time: 0, x: 0, y: 0 };
    let longPressTimer = null;
    let contextSuppressUntil = 0;
    let touchMultiSelectMode = false;
    let multiSelectBtn = null;
    let phoneRibbonToggleBtn = null;

    function getSelectedUnitCount() {
        if (typeof state === 'undefined') return 0;
        if (Array.isArray(state.multiSelected) && state.multiSelected.length > 0) {
            return state.multiSelected.length;
        }
        return state.selectedEl ? 1 : 0;
    }

    function updateMultiSelectButtonUI() {
        if (!multiSelectBtn) return;
        multiSelectBtn.classList.toggle('active', touchMultiSelectMode);
        multiSelectBtn.setAttribute('aria-pressed', touchMultiSelectMode ? 'true' : 'false');
        const labelSpan = multiSelectBtn.querySelector('.op-ms-label');
        if (labelSpan) {
            if (touchMultiSelectMode) {
                const count = getSelectedUnitCount();
                labelSpan.textContent = count > 0 ? ('Multi-Select: On (' + count + ')') : 'Multi-Select: On';
            } else {
                labelSpan.textContent = 'Multi-Select';
            }
        }
    }

    function setMultiSelectMode(next) {
        touchMultiSelectMode = Boolean(next);
        updateMultiSelectButtonUI();
        return touchMultiSelectMode;
    }

    function ensureTouchMultiSelectButton() {
        if (multiSelectBtn && multiSelectBtn.isConnected) return multiSelectBtn;
        const existing = document.getElementById('op-touch-multiselect-btn');
        if (existing) {
            multiSelectBtn = existing;
            return multiSelectBtn;
        }
        if (!document.body) return null;
        const btn = document.createElement('button');
        btn.id = 'op-touch-multiselect-btn';
        btn.type = 'button';
        btn.title = 'Toggle Touch Multi-Select Mode';
        btn.setAttribute('aria-label', 'Toggle Touch Multi-Select Mode');
        btn.setAttribute('aria-pressed', 'false');
        btn.innerHTML = '<i class="fas fa-check-double"></i> <span class="op-ms-label">Multi-Select</span>';
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            setMultiSelectMode(!touchMultiSelectMode);
        });
        document.body.appendChild(btn);
        multiSelectBtn = btn;
        updateMultiSelectButtonUI();
        return multiSelectBtn;
    }

    function ensurePhoneRibbonCollapse() {
        const ribbonTabs = document.querySelector('.ribbon-tabs');
        const ribbonContainer = document.querySelector('.ribbon-container');
        if (!ribbonTabs || !ribbonContainer) return null;
        if (phoneRibbonToggleBtn && phoneRibbonToggleBtn.isConnected) return phoneRibbonToggleBtn;

        let btn = document.getElementById('op-phone-ribbon-toggle');
        if (!btn) {
            btn = document.createElement('button');
            btn.id = 'op-phone-ribbon-toggle';
            btn.type = 'button';
            btn.title = 'Collapse or Expand Ribbon';
            btn.setAttribute('aria-label', 'Collapse or expand ribbon');
            btn.setAttribute('aria-expanded', 'true');
            btn.innerHTML = '<i class="fas fa-chevron-up"></i>';
            ribbonTabs.appendChild(btn);
        }

        const syncIcon = () => {
            const collapsed = ribbonContainer.classList.contains('op-ribbon-collapsed');
            btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
            const icon = btn.querySelector('i');
            if (icon) {
                icon.className = collapsed ? 'fas fa-chevron-down' : 'fas fa-chevron-up';
            }
            if (typeof window.syncRulers === 'function') window.syncRulers();
        };

        if (!btn.dataset.opBound) {
            btn.dataset.opBound = '1';
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                ribbonContainer.classList.toggle('op-ribbon-collapsed');
                syncIcon();
            });
        }

        if (!ribbonTabs.dataset.opCollapseTabWatch) {
            ribbonTabs.dataset.opCollapseTabWatch = '1';
            ribbonTabs.addEventListener('click', (e) => {
                if (e.target && e.target.closest && e.target.closest('.tab') && ribbonContainer.classList.contains('op-ribbon-collapsed')) {
                    ribbonContainer.classList.remove('op-ribbon-collapsed');
                    syncIcon();
                }
            }, true);
        }

        phoneRibbonToggleBtn = btn;
        syncIcon();
        return btn;
    }

    function initVisualViewportSupport() {
        if (typeof window === 'undefined' || !window.visualViewport) return;
        if (window._opTouchVvBound) return;
        window._opTouchVvBound = true;

        window.visualViewport.addEventListener('resize', () => {
            const vv = window.visualViewport;
            if (!vv) return;
            const kbHeight = window.innerHeight - vv.height;
            if (kbHeight <= 120) return;
            const active = document.activeElement;
            const paper = getPaperEl();
            if (!active || !paper || !paper.contains(active)) return;
            const isEditable = active.isContentEditable || (active.closest && active.closest('[contenteditable="true"]'));
            if (!isEditable) return;

            const targetEl = (active.closest && active.closest('.pub-element')) || active;
            if (targetEl && typeof targetEl.scrollIntoView === 'function') {
                try {
                    targetEl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
                } catch (_) {
                    targetEl.scrollIntoView(true);
                }
            }
        });
    }

    function clearLongPressTimer() {
        if (longPressTimer) {
            clearTimeout(longPressTimer);
            longPressTimer = null;
        }
    }

    function getTouchById(touchList, id) {
        if (!touchList || id === null || id === undefined) return null;
        for (let i = 0; i < touchList.length; i++) {
            if (touchList[i].identifier === id) return touchList[i];
        }
        return null;
    }

    function recordHandledTouch(x, y) {
        lastHandledTouch.time = Date.now();
        lastHandledTouch.x = x;
        lastHandledTouch.y = y;
    }

    function makeSyntheticMouse(type, coords, opts) {
        const options = opts || {};
        const evt = new MouseEvent(type, {
            bubbles: true,
            cancelable: true,
            view: window,
            detail: options.detail || (type === 'dblclick' ? 2 : 1),
            screenX: (coords && coords.screenX !== undefined) ? coords.screenX : (coords ? coords.clientX : 0),
            screenY: (coords && coords.screenY !== undefined) ? coords.screenY : (coords ? coords.clientY : 0),
            clientX: coords ? coords.clientX : 0,
            clientY: coords ? coords.clientY : 0,
            button: 0,
            buttons: (type === 'mouseup' || type === 'dblclick') ? 0 : 1,
            ctrlKey: !!options.ctrlKey,
            shiftKey: !!options.shiftKey,
            altKey: !!options.altKey,
            metaKey: !!options.metaKey
        });
        try {
            Object.defineProperty(evt, '_opSyntheticTouch', { value: true });
        } catch (_) {
            evt._opSyntheticTouch = true;
        }
        return evt;
    }

    function getPaperEl() {
        return document.getElementById('paper');
    }

    function isShapeDrawModeActive() {
        if (window.ShapeDrawMode && typeof window.ShapeDrawMode.isActive === 'function' && window.ShapeDrawMode.isActive()) {
            return true;
        }
        if (window.AutoShapes && typeof window.AutoShapes.isDrawingMode === 'function' && window.AutoShapes.isDrawingMode()) {
            return true;
        }
        return !!(document.body && (document.body.classList.contains('op-shape-draw-mode') || document.body.classList.contains('shape-draw-mode')));
    }

    function shouldBailOut(e, viewport, paper) {
        const rawTarget = e.target;
        const target = (rawTarget && rawTarget.nodeType === 3) ? rawTarget.parentNode : rawTarget;
        if (!target || !target.closest) return true;

        if (target.closest(UI_CHROME_BAILOUT_SELECTOR)) {
            return true;
        }

        // Single-finger tap/drag inside an already-selected single contenteditable text box:
        // allow native caret placement, text selection, and tablet virtual keyboard.
        const isHandleOrEdge = !!target.closest(HANDLE_SELECTOR);
        if (e.touches && e.touches.length === 1 && !isHandleOrEdge) {
            const ce = target.closest('[contenteditable="true"]');
            if (ce && paper && paper.contains(ce) && typeof state !== 'undefined' && state.selectedEl && state.selectedEl.contains(ce) && (!state.multiSelected || state.multiSelected.length === 0)) {
                return true;
            }
        }
        return false;
    }

    function isEmptyCanvasTarget(target, viewport, paper) {
        if (!target || !target.closest) return false;
        if (target.closest(EMPTY_BG_SELECTOR)) return false;
        if (target === viewport || target === paper) return true;
        if (target.classList && (target.classList.contains('viewport') || target.classList.contains('margin-guides'))) return true;
        if (target.id === 'page-wrapper' || target.id === 'page-border' || target.id === 'multi-page-wrapper') return true;
        return false;
    }

    function panViewportOrPaper(viewport, dx, dy) {
        if (!viewport || (dx === 0 && dy === 0)) return;
        const oldScrollLeft = viewport.scrollLeft;
        const oldScrollTop = viewport.scrollTop;

        viewport.scrollLeft = oldScrollLeft - dx;
        viewport.scrollTop = oldScrollTop - dy;

        const unscrollableX = dx + (viewport.scrollLeft - oldScrollLeft);
        const unscrollableY = dy + (viewport.scrollTop - oldScrollTop);

        if (unscrollableX !== 0 || unscrollableY !== 0) {
            const isMulti = window._multiPageActive || (typeof state !== 'undefined' && state.viewMode === 'multipage');
            const targetEl = isMulti ? document.getElementById('multi-page-wrapper') : getPaperEl();
            if (targetEl) {
                const curLeft = parseFloat(targetEl.style.left) || 0;
                const curTop = parseFloat(targetEl.style.top) || 0;
                targetEl.style.left = (curLeft + unscrollableX) + 'px';
                targetEl.style.top = (curTop + unscrollableY) + 'px';
                targetEl.dataset.customPanOffset = 'true';
            }
        }

        if (typeof window.syncRulers === 'function') window.syncRulers();
        if (typeof window.syncMarginGuideOverlay === 'function') window.syncMarginGuideOverlay();
        if (typeof window.syncGridGuideOverlay === 'function') window.syncGridGuideOverlay();
        if (typeof window.checkPageVisibility === 'function') window.checkPageVisibility();
    }

    function getDispatchTarget(g) {
        if (g && g.target && g.target.isConnected) return g.target;
        if (g && g.el && g.el.isConnected) return g.el;
        return getPaperEl() || document.body;
    }

    function cancelActiveMouseBridgeGesture() {
        if (!gesture) return;
        if (gesture.mouseDownDispatched) {
            const upEvt = makeSyntheticMouse('mouseup', {
                clientX: gesture.lastX,
                clientY: gesture.lastY,
                screenX: gesture.lastScreenX,
                screenY: gesture.lastScreenY
            });
            getDispatchTarget(gesture).dispatchEvent(upEvt);
            recordHandledTouch(gesture.lastX, gesture.lastY);
        }
        if (typeof state !== 'undefined' && state.dragMode) {
            state.dragMode = null;
            if (typeof window.setDragCursorState === 'function') window.setDragCursorState(false);
            if (typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
        }
        gesture = null;
        activeTouchId = null;
    }

    function beginPinch(e, viewport, paper) {
        clearLongPressTimer();
        cancelActiveMouseBridgeGesture();
        if (window.ShapeDrawMode && typeof window.ShapeDrawMode.abortActiveStroke === 'function') {
            window.ShapeDrawMode.abortActiveStroke();
        }
        if (pinchRafId) {
            cancelAnimationFrame(pinchRafId);
            pinchRafId = 0;
        }
        pendingPinchTouches = null;

        const t0 = e.touches[0];
        const t1 = e.touches[1];
        const startDist = Math.max(10, Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY));
        const startMidX = (t0.clientX + t1.clientX) / 2;
        const startMidY = (t0.clientY + t1.clientY) / 2;
        const startZoom = (typeof state !== 'undefined' && parseFloat(state.zoom)) || 1.0;

        const activeCanvasTarget = (window._multiPageActive || (typeof state !== 'undefined' && state.viewMode === 'multipage'))
            ? (document.getElementById('multi-page-wrapper') || paper)
            : paper;
        const pRect = activeCanvasTarget ? activeCanvasTarget.getBoundingClientRect() : null;

        pinchState = {
            startDist: startDist,
            startZoom: startZoom,
            lastMidX: startMidX,
            lastMidY: startMidY,
            anchorX: pRect ? ((startMidX - pRect.left) / startZoom) : 0,
            anchorY: pRect ? ((startMidY - pRect.top) / startZoom) : 0,
            hasAnchor: Boolean(pRect)
        };
        mode = 'pinch';
        recordHandledTouch(startMidX, startMidY);
    }

    function applyPinchFrame(viewport) {
        pinchRafId = 0;
        if (mode !== 'pinch' || !pinchState || !pendingPinchTouches) return;

        const { x0, y0, x1, y1 } = pendingPinchTouches;
        const curDist = Math.max(10, Math.hypot(x1 - x0, y1 - y0));
        const curMidX = (x0 + x1) / 2;
        const curMidY = (y0 + y1) / 2;

        const pageDpi = (typeof state !== 'undefined' && state.pages && state.pages[state.currentPageIndex] && parseFloat(state.pages[state.currentPageIndex].dpi))
            || (typeof state !== 'undefined' && parseFloat(state.dpi))
            || 96;
        const minZoom = Math.max(0.02, Math.min(0.2, 0.2 * (96 / pageDpi)));
        const nextZoom = Math.max(minZoom, Math.min(3.0, Math.round((pinchState.startZoom * (curDist / pinchState.startDist)) * 1000) / 1000));

        if (typeof window.setZoom === 'function') {
            window.setZoom(nextZoom);
        }

        const paper = getPaperEl();
        const activeCanvasTarget = (window._multiPageActive || (typeof state !== 'undefined' && state.viewMode === 'multipage'))
            ? (document.getElementById('multi-page-wrapper') || paper)
            : paper;

        if (pinchState.hasAnchor && activeCanvasTarget) {
            const pRectNow = activeCanvasTarget.getBoundingClientRect();
            const anchorScreenX = pRectNow.left + (pinchState.anchorX * nextZoom);
            const anchorScreenY = pRectNow.top + (pinchState.anchorY * nextZoom);
            const shiftX = curMidX - anchorScreenX;
            const shiftY = curMidY - anchorScreenY;
            if (Math.abs(shiftX) > 0.25 || Math.abs(shiftY) > 0.25) {
                panViewportOrPaper(viewport, shiftX, shiftY);
            }
        } else {
            const dx = curMidX - pinchState.lastMidX;
            const dy = curMidY - pinchState.lastMidY;
            if (dx !== 0 || dy !== 0) {
                panViewportOrPaper(viewport, dx, dy);
            }
        }

        pinchState.lastMidX = curMidX;
        pinchState.lastMidY = curMidY;
        recordHandledTouch(curMidX, curMidY);

        if (typeof window.syncRulers === 'function') window.syncRulers();
        if (typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
    }

    function init() {
        const viewport = document.getElementById('viewport');
        if (!viewport) return;
        if (viewport.dataset.opTouchBound === '1') return;
        viewport.dataset.opTouchBound = '1';

        function armLongPress(t, target, pubEl, paper) {
            clearLongPressTimer();
            if (target && target.closest && target.closest(HANDLE_SELECTOR)) return;
            const touchId = t.identifier;
            longPressTimer = setTimeout(() => {
                longPressTimer = null;
                if ((mode !== 'object-tap' && mode !== 'empty-pending') || !gesture || activeTouchId !== touchId) {
                    return;
                }
                const distMoved = Math.hypot(gesture.lastX - gesture.startX, gesture.lastY - gesture.startY);
                if (distMoved >= LONG_PRESS_SLOP_PX || gesture.movedPastSlop) {
                    return;
                }

                const lpX = gesture.lastX;
                const lpY = gesture.lastY;
                const lpTarget = gesture.target;
                const lpEl = gesture.el;

                if (typeof state !== 'undefined') {
                    state.dragMode = null;
                    if (state.dragData) state.dragData._hasMoved = false;
                }
                document.body.classList.remove('is-dragging-element', 'is-transforming');
                document.querySelectorAll('.selected-overlay.is-transforming').forEach((overlay) => {
                    overlay.classList.remove('is-transforming');
                });
                cancelActiveMouseBridgeGesture();

                mode = 'context-menu';
                activeTouchId = touchId;
                contextSuppressUntil = Date.now() + 900;
                recordHandledTouch(lpX, lpY);

                if (window.ContextMenuSystem && typeof window.ContextMenuSystem.handleRightClick === 'function') {
                    const ctxTarget = (lpTarget && lpTarget.isConnected)
                        ? lpTarget
                        : ((lpEl && lpEl.isConnected) ? lpEl : paper);
                    window.ContextMenuSystem.handleRightClick({
                        target: ctxTarget,
                        clientX: lpX,
                        clientY: lpY,
                        preventDefault: function() {},
                        stopPropagation: function() {}
                    });
                }
                try {
                    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
                        navigator.vibrate(12);
                    }
                } catch (_) {}
            }, LONG_PRESS_MS);
        }

        function onTouchStart(e) {
            if (document.body) {
                document.body.classList.add('op-touch-active');
            }
            if (window.is3DViewActive) return;
            const paper = getPaperEl();
            if (!paper) return;

            if (e.touches.length >= 2) {
                clearLongPressTimer();
                const rawTarget = e.target && e.target.nodeType === 3 ? e.target.parentNode : e.target;
                if (rawTarget && rawTarget.closest && rawTarget.closest('#native-3d-overlay, #drawing-overlay-canvas, .modal-overlay, .custom-dialog-overlay, #custom-dialog-overlay, .op-ref-modal-backdrop, .op-ref-modal-window, #dashboard-overlay, #splash-screen')) {
                    return;
                }
                if (e.cancelable) e.preventDefault();
                beginPinch(e, viewport, paper);
                return;
            }

            if (mode === 'pinch' || mode === 'pinch-cooldown' || mode === 'context-menu') {
                return;
            }

            if (e.touches.length !== 1) return;
            if (shouldBailOut(e, viewport, paper)) return;
            if (isShapeDrawModeActive()) return;

            const t = e.touches[0];
            const rawTarget = e.target;
            const target = (rawTarget && rawTarget.nodeType === 3) ? rawTarget.parentNode : rawTarget;

            // 1. Resize / rotate / edge strip / arrow-tip / margin handles
            if (target && target.closest && target.closest(HANDLE_SELECTOR)) {
                clearLongPressTimer();
                const handleEl = target.closest(HANDLE_SELECTOR);
                if (e.cancelable) e.preventDefault();
                activeTouchId = t.identifier;
                mode = 'handle-drag';
                gesture = {
                    startX: t.clientX,
                    startY: t.clientY,
                    lastX: t.clientX,
                    lastY: t.clientY,
                    lastScreenX: t.screenX || t.clientX,
                    lastScreenY: t.screenY || t.clientY,
                    movedPastSlop: true,
                    mouseDownDispatched: true,
                    target: handleEl,
                    el: null
                };
                recordHandledTouch(t.clientX, t.clientY);
                handleEl.dispatchEvent(makeSyntheticMouse('mousedown', t));
                return;
            }

            // 2. Canvas element (.pub-element, including grouped elements)
            const pubEl = target && target.closest ? target.closest('.pub-element') : null;
            if (pubEl && paper.contains(pubEl)) {
                if (e.cancelable) e.preventDefault();
                const useMultiShift = Boolean(
                    touchMultiSelectMode &&
                    (typeof window.isGroupableElement !== 'function' || window.isGroupableElement(pubEl))
                );
                activeTouchId = t.identifier;
                mode = 'object-tap';
                gesture = {
                    startX: t.clientX,
                    startY: t.clientY,
                    lastX: t.clientX,
                    lastY: t.clientY,
                    lastScreenX: t.screenX || t.clientX,
                    lastScreenY: t.screenY || t.clientY,
                    startTime: Date.now(),
                    movedPastSlop: false,
                    mouseDownDispatched: true,
                    shiftKey: useMultiShift,
                    isMultiSelectToggle: useMultiShift,
                    target: target,
                    el: pubEl
                };
                recordHandledTouch(t.clientX, t.clientY);
                target.dispatchEvent(makeSyntheticMouse('mousedown', t, { shiftKey: useMultiShift }));
                if (useMultiShift) {
                    updateMultiSelectButtonUI();
                } else {
                    armLongPress(t, target, pubEl, paper);
                }
                return;
            }

            // 3. Empty #viewport / #paper background
            if (isEmptyCanvasTarget(target, viewport, paper)) {
                activeTouchId = t.identifier;
                mode = 'empty-pending';
                gesture = {
                    startX: t.clientX,
                    startY: t.clientY,
                    lastX: t.clientX,
                    lastY: t.clientY,
                    lastScreenX: t.screenX || t.clientX,
                    lastScreenY: t.screenY || t.clientY,
                    movedPastSlop: false,
                    mouseDownDispatched: false,
                    target: target,
                    el: null
                };
                armLongPress(t, target, null, paper);
            }
        }

        function onTouchMove(e) {
            if (mode === 'pinch') {
                if (e.touches.length < 2) return;
                if (e.cancelable) e.preventDefault();
                const t0 = e.touches[0];
                const t1 = e.touches[1];
                pendingPinchTouches = {
                    x0: t0.clientX,
                    y0: t0.clientY,
                    x1: t1.clientX,
                    y1: t1.clientY
                };
                if (!pinchRafId) {
                    pinchRafId = requestAnimationFrame(() => applyPinchFrame(viewport));
                }
                return;
            }

            if (mode === 'context-menu') {
                if (e.cancelable) e.preventDefault();
                return;
            }
            if (mode === 'pinch-cooldown' || mode === 'idle' || !gesture) return;
            if (e.touches.length >= 2) return;

            const t = getTouchById(e.touches, activeTouchId) || e.touches[0];
            if (!t) return;

            const dx = t.clientX - gesture.lastX;
            const dy = t.clientY - gesture.lastY;
            const distFromStart = Math.hypot(t.clientX - gesture.startX, t.clientY - gesture.startY);
            if (distFromStart >= LONG_PRESS_SLOP_PX) {
                clearLongPressTimer();
            }

            if (mode === 'handle-drag') {
                if (e.cancelable) e.preventDefault();
                gesture.lastX = t.clientX;
                gesture.lastY = t.clientY;
                gesture.lastScreenX = t.screenX || t.clientX;
                gesture.lastScreenY = t.screenY || t.clientY;
                recordHandledTouch(t.clientX, t.clientY);
                getDispatchTarget(gesture).dispatchEvent(makeSyntheticMouse('mousemove', t));
                return;
            }

            if (mode === 'object-tap' || mode === 'object-drag') {
                if (e.cancelable) e.preventDefault();
                if (gesture.isMultiSelectToggle) {
                    gesture.lastX = t.clientX;
                    gesture.lastY = t.clientY;
                    return;
                }
                if (!gesture.movedPastSlop) {
                    if (distFromStart < TOUCH_SLOP_PX) {
                        gesture.lastX = t.clientX;
                        gesture.lastY = t.clientY;
                        return;
                    }
                    clearLongPressTimer();
                    gesture.movedPastSlop = true;
                    mode = 'object-drag';
                }
                gesture.lastX = t.clientX;
                gesture.lastY = t.clientY;
                gesture.lastScreenX = t.screenX || t.clientX;
                gesture.lastScreenY = t.screenY || t.clientY;
                recordHandledTouch(t.clientX, t.clientY);
                getDispatchTarget(gesture).dispatchEvent(makeSyntheticMouse('mousemove', t));
                return;
            }

            if (mode === 'empty-pending' || mode === 'pan') {
                if (!gesture.movedPastSlop) {
                    if (distFromStart < TOUCH_SLOP_PX) {
                        gesture.lastX = t.clientX;
                        gesture.lastY = t.clientY;
                        return;
                    }
                    clearLongPressTimer();
                    gesture.movedPastSlop = true;
                    mode = 'pan';
                }
                if (e.cancelable) e.preventDefault();
                panViewportOrPaper(viewport, dx, dy);
                gesture.lastX = t.clientX;
                gesture.lastY = t.clientY;
                gesture.lastScreenX = t.screenX || t.clientX;
                gesture.lastScreenY = t.screenY || t.clientY;
                recordHandledTouch(t.clientX, t.clientY);
            }
        }

        function finishTouch(e, isCancel) {
            clearLongPressTimer();
            if (mode === 'context-menu') {
                if (e.cancelable) e.preventDefault();
                if (!e.touches || e.touches.length === 0 || isCancel) {
                    mode = 'idle';
                    activeTouchId = null;
                    gesture = null;
                    contextSuppressUntil = Date.now() + 500;
                    recordHandledTouch(lastHandledTouch.x, lastHandledTouch.y);
                }
                return;
            }
            if (mode === 'pinch' || mode === 'pinch-cooldown') {
                if (pinchRafId) {
                    cancelAnimationFrame(pinchRafId);
                    pinchRafId = 0;
                }
                pendingPinchTouches = null;
                if (e.touches && e.touches.length > 0 && !isCancel) {
                    mode = 'pinch-cooldown';
                } else {
                    if (typeof window.updateCanvasScrollBounds === 'function') window.updateCanvasScrollBounds();
                    if (typeof window.syncRulers === 'function') window.syncRulers();
                    if (typeof window.syncMarginGuideOverlay === 'function') window.syncMarginGuideOverlay();
                    if (typeof window.syncGridGuideOverlay === 'function') window.syncGridGuideOverlay();
                    pinchState = null;
                    mode = 'idle';
                }
                return;
            }

            if (mode === 'idle' || !gesture) {
                mode = 'idle';
                activeTouchId = null;
                return;
            }

            const activeStillPresent = getTouchById(e.touches, activeTouchId);
            if (activeStillPresent && !isCancel) {
                return;
            }

            const t = getTouchById(e.changedTouches, activeTouchId) || (e.changedTouches && e.changedTouches[0]) || {
                clientX: gesture.lastX,
                clientY: gesture.lastY,
                screenX: gesture.lastScreenX,
                screenY: gesture.lastScreenY
            };

            const endedMode = mode;
            const endedGesture = gesture;
            mode = 'idle';
            activeTouchId = null;
            gesture = null;

            recordHandledTouch(t.clientX, t.clientY);

            if (endedMode === 'handle-drag' || endedMode === 'object-tap' || endedMode === 'object-drag') {
                if (endedGesture.mouseDownDispatched) {
                    getDispatchTarget(endedGesture).dispatchEvent(makeSyntheticMouse('mouseup', t, { shiftKey: !!endedGesture.shiftKey }));
                }
                if ((endedMode === 'handle-drag' || endedMode === 'object-drag') && window.TextWrapEngine && typeof window.TextWrapEngine.scheduleRefresh === 'function') {
                    window.TextWrapEngine.scheduleRefresh(document.getElementById('paper'), { immediate: true });
                }
                if (touchMultiSelectMode) {
                    updateMultiSelectButtonUI();
                }

                if (!isCancel && endedMode === 'object-tap' && !endedGesture.movedPastSlop && endedGesture.el && !endedGesture.isMultiSelectToggle) {
                    const now = Date.now();
                    const isDoubleTap = !!(
                        lastTap &&
                        lastTap.el === endedGesture.el &&
                        (now - lastTap.time) <= DOUBLE_TAP_MS &&
                        Math.hypot(t.clientX - lastTap.x, t.clientY - lastTap.y) <= DOUBLE_TAP_DIST_PX
                    );

                    if (isDoubleTap) {
                        lastTap = null;
                        const dblTarget = (endedGesture.target && endedGesture.target.isConnected) ? endedGesture.target : endedGesture.el;
                        if (dblTarget) {
                            dblTarget.dispatchEvent(makeSyntheticMouse('dblclick', t, { detail: 2 }));
                        }
                        if (endedGesture.el && endedGesture.el.isConnected) {
                            const ce = endedGesture.el.querySelector('[contenteditable="true"]:not(.wa-text)');
                            if (ce && typeof ce.focus === 'function') {
                                try { ce.focus({ preventScroll: false }); } catch (_) { ce.focus(); }
                            }
                        }
                    } else {
                        lastTap = {
                            el: endedGesture.el,
                            time: now,
                            x: t.clientX,
                            y: t.clientY
                        };
                    }
                } else {
                    lastTap = null;
                }
                return;
            }

            if (endedMode === 'pan') {
                lastTap = null;
                if (typeof window.updateCanvasScrollBounds === 'function') window.updateCanvasScrollBounds();
                if (typeof window.syncRulers === 'function') window.syncRulers();
                if (typeof window.syncMarginGuideOverlay === 'function') window.syncMarginGuideOverlay();
                if (typeof window.syncGridGuideOverlay === 'function') window.syncGridGuideOverlay();
                return;
            }

            if (endedMode === 'empty-pending') {
                lastTap = null;
                if (!isCancel && !endedGesture.movedPastSlop) {
                    if (touchMultiSelectMode) {
                        setMultiSelectMode(false);
                    }
                    if (window.ContextMenuSystem && typeof window.ContextMenuSystem.hide === 'function') {
                        window.ContextMenuSystem.hide();
                    }
                    if (typeof window.deselect === 'function') {
                        window.deselect();
                    }
                }
            }
        }

        function onViewportMouseGuard(e) {
            if (!e.isTrusted || e._opSyntheticTouch) return;
            if (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents === false) return;
            const rawTarget = e.target;
            const target = (rawTarget && rawTarget.nodeType === 3) ? rawTarget.parentNode : rawTarget;
            if (target && target.closest && target.closest('.element-quick-actions, .shape-control-overlay, .arrow-tip-slider-overlay, .op-wrap-edit-bar, .op-wrap-menu, #op-shape-draw-pill, button, input, select, textarea, #float-toolbar, #wa-float-toolbar')) {
                return;
            }
            if (!lastHandledTouch.time) return;
            if ((Date.now() - lastHandledTouch.time) > GHOST_MOUSE_MS) return;
            if (Math.hypot(e.clientX - lastHandledTouch.x, e.clientY - lastHandledTouch.y) < GHOST_MOUSE_DIST_PX) {
                e.preventDefault();
                e.stopImmediatePropagation();
            }
        }

        function onDocumentLongPressGuard(e) {
            if (!e.isTrusted || e._opSyntheticTouch) return;
            if (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents === false) return;
            const activeHold = (mode === 'context-menu');
            const withinSuppress = Boolean(contextSuppressUntil && Date.now() <= contextSuppressUntil);
            if (!activeHold && !withinSuppress) return;
            if (activeHold || Math.hypot(e.clientX - lastHandledTouch.x, e.clientY - lastHandledTouch.y) < GHOST_MOUSE_DIST_PX) {
                e.preventDefault();
                e.stopImmediatePropagation();
            }
        }

        viewport.addEventListener('touchstart', onTouchStart, { passive: false });
        viewport.addEventListener('touchmove', onTouchMove, { passive: false });
        viewport.addEventListener('touchend', (e) => finishTouch(e, false), { passive: false });
        viewport.addEventListener('touchcancel', (e) => finishTouch(e, true), { passive: false });

        viewport.addEventListener('mousedown', onViewportMouseGuard, true);
        viewport.addEventListener('mouseup', onViewportMouseGuard, true);
        viewport.addEventListener('click', onViewportMouseGuard, true);

        document.addEventListener('touchstart', () => {
            if (mode !== 'context-menu') {
                contextSuppressUntil = 0;
            }
        }, true);
        ['contextmenu', 'click', 'mouseup', 'mousedown'].forEach((evtName) => {
            document.addEventListener(evtName, onDocumentLongPressGuard, true);
        });

        ensureTouchMultiSelectButton();
        ensurePhoneRibbonCollapse();
        initVisualViewportSupport();

        if (!window._opTouchPointerSyncBound) {
            window._opTouchPointerSyncBound = true;
            document.addEventListener('pointermove', (e) => {
                if (e.pointerType !== 'mouse') return;
                if (lastHandledTouch.time && (Date.now() - lastHandledTouch.time) < GHOST_MOUSE_MS) return;
                if (document.body && document.body.classList.contains('op-touch-active')) {
                    document.body.classList.remove('op-touch-active');
                    if (touchMultiSelectMode) {
                        setMultiSelectMode(false);
                    }
                }
            }, { passive: true });
            document.addEventListener('click', () => {
                if (touchMultiSelectMode) {
                    requestAnimationFrame(updateMultiSelectButtonUI);
                }
            });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    window.OpenPublisherTouch = {
        version: '1.1.0',
        init: init,
        getMode: function() { return mode; },
        isTouchActive: function() { return mode !== 'idle'; },
        isMultiSelectMode: function() { return touchMultiSelectMode; },
        setMultiSelectMode: setMultiSelectMode,
        updateMultiSelectUI: updateMultiSelectButtonUI,
        panViewportOrPaper: panViewportOrPaper,
        recordHandledTouch: recordHandledTouch
    };
})();
