if (typeof window.updateSliderFill !== 'function') {
    window.updateSliderFill = function(slider) {
        if (!slider) return;
        const min = slider.min !== '' ? parseFloat(slider.min) : 0;
        const max = slider.max !== '' ? parseFloat(slider.max) : 100;
        const val = slider.value !== '' ? parseFloat(slider.value) : min;
        const range = max - min;
        const pct = range === 0 ? 0 : Math.min(100, Math.max(0, ((val - min) / range) * 100));
        slider.style.setProperty('--slider-progress', pct.toFixed(2) + '%');
    };
}
if (!window._sliderFillListenerInstalled) {
    window._sliderFillListenerInstalled = true;
    document.addEventListener('input', function(e) {
        if (e.target && (e.target.classList.contains('op-sidebar-slider') || e.target.classList.contains('wa-sidebar-input'))) {
            window.updateSliderFill(e.target);
        }
    }, true);
}

function isSelectionTransformLocked(els) {
    const list = Array.isArray(els) ? els.filter(Boolean) : [];
    if (list.length === 0) return false;
    const allLocked = list.every(el => el.getAttribute('data-locked') === 'true' || el.getAttribute('data-hf-locked') === 'true' || el.classList.contains('op-hf-box'));
    if (allLocked) return true;
    // If any locked member shares a data-group-id with other selected elements, lock the group as a unit
    for (let i = 0; i < list.length; i++) {
        const el = list[i];
        const isLocked = el.getAttribute('data-locked') === 'true' || el.getAttribute('data-hf-locked') === 'true' || el.classList.contains('op-hf-box');
        if (!isLocked) continue;
        const gid = el.getAttribute('data-group-id');
        if (gid) return true;
    }
    return false;
}
window.isSelectionTransformLocked = isSelectionTransformLocked;

function computeMultiDragBounds(els) {
    let minL = Infinity, minT = Infinity, maxR = -Infinity, maxB = -Infinity;
    els.forEach(m => {
        const l = parseFloat(m.style.left) || m.offsetLeft || 0;
        const t = parseFloat(m.style.top) || m.offsetTop || 0;
        const w = m.offsetWidth || parseFloat(m.style.width) || 0;
        const h = m.offsetHeight || parseFloat(m.style.height) || 0;
        if (l < minL) minL = l;
        if (t < minT) minT = t;
        if (l + w > maxR) maxR = l + w;
        if (t + h > maxB) maxB = t + h;
    });
    if (minL === Infinity) return { l: 0, t: 0, w: 0, h: 0 };
    return { l: minL, t: minT, w: maxR - minL, h: maxB - minT };
}

(function installEventShield() {

    let _suppressModClickUntil = 0;

    function isShiftSelectingTextInside(e, el) {
        if (!e.shiftKey || e.ctrlKey || e.metaKey) return false;
        const active = document.activeElement;
        return !!(active && active.isContentEditable && el && el.contains(active));
    }

    // 1. Intercept Mousedown to toggle items or saved groups into multi-select
    window.addEventListener('mousedown', function(e) {
        if (e.button !== 0) return;
        // Allow resize/rotate handle and quick-action clicks (including Ctrl+drag scale-from-center)
        if (e.target && typeof e.target.closest === 'function' &&
            e.target.closest('.resize-handle, .rotate-handle, .rotate-stick, .element-quick-actions')) {
            return;
        }
        // v5.4.8: If user is clicking highlighted text, allow TextDragSystem to handle text drag / copy
        if (window.TextDragSystem && window.TextDragSystem.isPointInSelection(e.clientX, e.clientY)) {
            return;
        }

        const el = e.target.closest('.pub-element');
        const hasMod = !!(e.ctrlKey || e.metaKey || (e.shiftKey && !isShiftSelectingTextInside(e, el)));
        if (hasMod && el) {
            if (typeof window.isGroupableElement === 'function' && !window.isGroupableElement(el)) {
                return;
            }
            // Kill the app's native mousedown logic
            e.preventDefault();
            e.stopImmediatePropagation();

            // Initialize the array
            if (!state.multiSelected) state.multiSelected = [];

            // Migrate the first item (expanding its saved group if any)
            if (state.selectedEl && state.multiSelected.length === 0) {
                const initUnit = (typeof window.expandElementsWithGroups === 'function')
                    ? window.expandElementsWithGroups([state.selectedEl])
                    : [state.selectedEl];
                initUnit.forEach(item => {
                    if (!state.multiSelected.includes(item)) {
                        state.multiSelected.push(item);
                        item.classList.add('selected');
                    }
                });
                state.selectedEl = null;
            }

            // Toggle the clicked element AND all members of its saved group (single unit)
            const unit = (typeof window.expandElementsWithGroups === 'function')
                ? window.expandElementsWithGroups([el])
                : [el];
            const targetUnit = unit.length > 0 ? unit : [el];
            const isRemoving = targetUnit.every(item => state.multiSelected.includes(item));

            if (isRemoving) {
                const removeSet = new Set(targetUnit);
                state.multiSelected = state.multiSelected.filter(m => !removeSet.has(m));
                targetUnit.forEach(m => m.classList.remove('selected'));
            } else {
                targetUnit.forEach(item => {
                    if (!state.multiSelected.includes(item)) {
                        state.multiSelected.push(item);
                    }
                    item.classList.add('selected');
                });
            }

            // Resolve the UI
            if (state.multiSelected.length === 0) {
                if (typeof window.deselect === 'function') window.deselect();
            } else if (state.multiSelected.length === 1) {
                if (typeof window.selectElement === 'function') window.selectElement(state.multiSelected[0], { allowGroupSubselect: true });
                state.multiSelected = [];
            } else {
                const gs = (typeof window.getSelectionGroupState === 'function') ? window.getSelectionGroupState(state.multiSelected) : null;
                const status = document.getElementById('status-msg');
                if (status) {
                    status.innerText = (gs && gs.isSingleGroup)
                        ? `Group Selected (${state.multiSelected.length} elements)`
                        : (state.multiSelected.length + " Elements Selected");
                }
                const ft = document.getElementById('float-toolbar');
                if (ft) ft.style.display = 'none';
                const waFt = document.getElementById('wa-float-toolbar');
                if (waFt) waFt.style.display = 'none';
                if (typeof window.updateSelectionObserver === 'function') window.updateSelectionObserver();
                else if (typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
                if (typeof window.syncGroupRibbonButtons === 'function') window.syncGroupRibbonButtons();
            }
        }
    }, true); // Capture Phase before bubble handlers

    // 2. Capture-phase click blocker
    window.addEventListener('click', function(e) {
        if (_suppressModClickUntil > 0) {
            const withinWindow = Date.now() <= _suppressModClickUntil;
            _suppressModClickUntil = 0;
            if (withinWindow) {
                e.preventDefault();
                e.stopImmediatePropagation();
                return;
            }
        }
        const el = (e.target && typeof e.target.closest === 'function') ? e.target.closest('.pub-element') : null;
        const hasMod = !!(e.ctrlKey || e.metaKey || (e.shiftKey && !isShiftSelectingTextInside(e, el)));
        if (hasMod && el) {
            if (typeof window.isGroupableElement === 'function' && !window.isGroupableElement(el)) return;
            if (window._justFinishedTextDrag) {
                window._justFinishedTextDrag = false;
            }
            e.preventDefault();
            e.stopImmediatePropagation();
        }
    }, true);

    // 3. Capture-phase mouseup blocker
    window.addEventListener('mouseup', function(e) {
        // Never block mouseup while an active canvas drag/resize/rotate/marquee/pan is in progress
        if (typeof state !== 'undefined' && state && state.dragMode) {
            if (e.ctrlKey || e.metaKey || e.shiftKey) {
                _suppressModClickUntil = Date.now() + 80;
            }
            return;
        }
        const el = (e.target && typeof e.target.closest === 'function') ? e.target.closest('.pub-element') : null;
        const hasMod = !!(e.ctrlKey || e.metaKey || (e.shiftKey && !isShiftSelectingTextInside(e, el)));
        if (hasMod && el) {
            if (typeof window.isGroupableElement === 'function' && !window.isGroupableElement(el)) return;
            if (window.TextDragSystem && typeof window.TextDragSystem.isDragging === 'function' && window.TextDragSystem.isDragging()) {
                return;
            }
            e.stopImmediatePropagation();
        }
    }, true);

})();


(function installShortcutOverrides() {
    document.addEventListener('keydown', function(e) {
        // SAVE: Ctrl+S / Cmd+S
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && !e.shiftKey) {
            e.preventDefault(); 
            if (typeof window.saveDocument === 'function') {
                window.saveDocument();
            } else {
                console.error("Open Publisher: saveDocument() is not accessible.");
            }
        }

        // SAVE AS: Ctrl+Shift+S / Cmd+Shift+S
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && e.shiftKey) {
            e.preventDefault(); 
            if (typeof window.saveDocumentAs === 'function') {
                window.saveDocumentAs();
            } else {
                console.error("Open Publisher: saveDocumentAs() is not accessible.");
            }
        }
        
        // OPEN: Ctrl+O / Cmd+O
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o' && !e.shiftKey) {
            e.preventDefault(); 
            if (typeof window.openDocument === 'function') {
                window.openDocument();
            } else {
                console.error("Open Publisher: openDocument() is not accessible.");
            }
        }
    }, true); // Use capture phase to intercept it early

    console.log("✅ Shortcut overrides (Ctrl+S, Ctrl+O) installed successfully.");
})();


(function installZIndexOverlayPatch() {
    window._selectionObserver = null;
    
    window.updateSelectionObserver = function() {
        if (window._selectionObserver) window._selectionObserver.disconnect();
        
        let els = [];
        if (state.selectedEl) els.push(state.selectedEl);
        if (state.multiSelected && state.multiSelected.length > 0) els = state.multiSelected;

        if (els.length > 0) {
            window._selectionObserver = new MutationObserver(() => {
                if (state.dragMode !== 'resize' && state.dragMode !== 'rotate') window.renderSelectionOverlays();
            });
            els.forEach(el => {
                window._selectionObserver.observe(el, { attributes: true, attributeFilter: ['style', 'class', 'data-scaleX', 'data-scaleY'] });
            });
            window.renderSelectionOverlays();
        } else {
            const container = document.getElementById('selection-overlay-container');
            if (container) container.innerHTML = '';
        }
    };

    window.getElementTransformBasis = function(el) {
        let u = { x: 1, y: 0 };
        let v = { x: 0, y: 1 };
        let rotRad = 0;
        if (!el) return { u, v, rotRad };

        const compStyle = window.getComputedStyle(el);
        const tr = compStyle.transform || el.style.transform;
        if (tr && tr !== 'none') {
            const m = tr.match(/^matrix\(([^)]+)\)$/);
            if (m) {
                const vals = m[1].split(',').map(parseFloat);
                const a = vals[0], b = vals[1], c = vals[2], d = vals[3];
                const uLen = Math.hypot(a, b);
                const vLen = Math.hypot(c, d);
                if (uLen > 0.0001) u = { x: a / uLen, y: b / uLen };
                if (vLen > 0.0001) v = { x: c / vLen, y: d / vLen };
                rotRad = Math.atan2(b, a);
            } else {
                const m3d = tr.match(/^matrix3d\(([^)]+)\)$/);
                if (m3d) {
                    const vals = m3d[1].split(',').map(parseFloat);
                    const a = vals[0], b = vals[1], c = vals[4], d = vals[5];
                    const uLen = Math.hypot(a, b);
                    const vLen = Math.hypot(c, d);
                    if (uLen > 0.0001) u = { x: a / uLen, y: b / uLen };
                    if (vLen > 0.0001) v = { x: c / vLen, y: d / vLen };
                    rotRad = Math.atan2(b, a);
                } else {
                    const rMatch = tr.match(/rotate\(([-\d.]+)deg\)/);
                    if (rMatch) {
                        rotRad = parseFloat(rMatch[1]) * (Math.PI / 180);
                        u = { x: Math.cos(rotRad), y: Math.sin(rotRad) };
                        v = { x: -Math.sin(rotRad), y: Math.cos(rotRad) };
                    }
                    const sxMatch = tr.match(/scaleX\(([-\d.]+)\)/);
                    if (sxMatch && parseFloat(sxMatch[1]) < 0) {
                        u = { x: -u.x, y: -u.y };
                    }
                    const syMatch = tr.match(/scaleY\(([-\d.]+)\)/);
                    if (syMatch && parseFloat(syMatch[1]) < 0) {
                        v = { x: -v.x, y: -v.y };
                    }
                }
            }
        }
        return { u, v, rotRad };
    };

    window.getRotatedHandleCursor = function(dir, rotDeg) {
        const angleMap = { 'n': 0, 'ne': 45, 'e': 90, 'se': 135, 's': 180, 'sw': 225, 'w': 270, 'nw': 315 };
        const baseAngle = angleMap[dir];
        if (baseAngle === undefined) return 'pointer';
        let totalAngle = Math.round((baseAngle + rotDeg) % 360);
        if (totalAngle < 0) totalAngle += 360;
        const index = Math.round(totalAngle / 45) % 8;
        const cursors = [
            'ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize',
            'ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize'
        ];
        return cursors[index];
    };

    window.renderSelectionOverlays = function() {
        const paper = document.getElementById('paper');
        if(!paper) return;
        if (typeof window.syncHandleScaling === 'function') {
            window.syncHandleScaling(state.zoom);
        }
        let container = document.getElementById('selection-overlay-container');
        if (!container) {
            container = document.createElement('div');
            container.id = 'selection-overlay-container';
            container.style.cssText = 'position: absolute; top: 0; left: 0; width: 100%; height: 100%; pointer-events: none; z-index: 999999;';
            paper.appendChild(container);
        }
        let els = [];
        if (state.multiSelected && state.multiSelected.length > 0) {
            els = state.multiSelected;
        } else if (state.selectedEl) {
            els.push(state.selectedEl);
        }

        const isTransforming = (typeof state !== 'undefined' && !!state.dragMode);

        if (els.length === 1 && (!state.multiSelected || state.multiSelected.length === 0)) {
            const el = els[0];
            if (typeof state !== 'undefined' && state.wrapPointsEditEl && state.wrapPointsEditEl !== el && window.TextWrapEngine && typeof window.TextWrapEngine.exitWrapPointsEdit === 'function') {
                window.TextWrapEngine.exitWrapPointsEdit(true);
            }
            const selectedOverlays = container.querySelectorAll(':scope > .selected-overlay');
            const existing = selectedOverlays.length === 1 ? selectedOverlays[0] : null;
            const isHfLocked = el.getAttribute('data-hf-locked') === 'true' || el.classList.contains('op-hf-box');
            if (existing && existing._boundEl === el && !el.classList.contains('editing-shape') && !el.classList.contains('cropping') && !el.classList.contains('editing-wrap-points') && !existing.classList.contains('is-editing-wrap-points')) {
                existing.classList.toggle('is-transforming', isTransforming);
                existing.classList.toggle('is-adjusting-shape', typeof state !== 'undefined' && state.dragMode === 'shape-adjust');
                existing.classList.toggle('is-locked', el.getAttribute('data-locked') === 'true' || isHfLocked);
                existing.classList.toggle('is-hf-locked', isHfLocked);
                existing.style.left = el.style.left;
                existing.style.top = el.style.top;
                existing.style.width = el.style.width;
                existing.style.height = el.style.height;
                existing.style.transform = el.style.transform;
                if (isHfLocked) {
                    existing.querySelectorAll('.selection-edge-drag, .resize-handle, .rotate-stick, .rotate-handle, .element-quick-actions, .op-floating-css-color-pill').forEach(n => n.remove());
                    container.style.display = 'block';
                    return;
                }
                if (!existing.querySelector('.selection-edge-drag')) {
                    ['n', 's', 'w', 'e'].forEach(side => {
                        const edge = document.createElement('div');
                        edge.className = `selection-edge-drag openpublisher-movable sed-${side}`;
                        edge.dataset.edge = side;
                        existing.appendChild(edge);
                    });
                }
                if (el.getAttribute('data-type') === 'smart-arrow' || el.querySelector('.smart-arrow-svg')) {
                    const svg = el.querySelector('svg.smart-arrow-svg') || el.querySelector('svg');
                    const curStyle = el.getAttribute('data-arrow-style') || (svg && svg.getAttribute('data-arrow-style')) || 'block-right';
                    if (existing.querySelector('.arrow-tip-container') && existing._boundArrowStyle === curStyle) {
                        if (typeof window.updateArrowTipOverlay === 'function') {
                            window.updateArrowTipOverlay(existing, el);
                        }
                    } else if (typeof window.renderSmartArrowTipControls === 'function') {
                        window.renderSmartArrowTipControls(existing, el);
                    }
                }
                if (el.hasAttribute('data-shape-id') && window.AutoShapes) {
                    const curShapeId = el.getAttribute('data-shape-id');
                    if (existing.querySelector('.shape-adjust-container') && existing._boundAutoShapeId === curShapeId) {
                        if (typeof window.updateShapeAdjustOverlay === 'function') {
                            window.updateShapeAdjustOverlay(existing, el);
                        }
                    } else if (typeof window.renderShapeAdjustControls === 'function') {
                        window.renderShapeAdjustControls(existing, el);
                    }
                    if (window.AutoShapes.isConnectorElement && window.AutoShapes.isConnectorElement(el)) {
                        if (typeof window.updateConnectorEndHandles === 'function') window.updateConnectorEndHandles(existing, el);
                    } else {
                        existing.querySelectorAll('.connector-end-handle-container').forEach(n => n.remove());
                    }
                } else {
                    const oldAdj = existing.querySelector('.shape-adjust-container');
                    if (oldAdj) oldAdj.remove();
                    existing.querySelectorAll('.connector-end-handle-container').forEach(n => n.remove());
                    existing._boundAutoShapeId = null;
                }
                if (typeof window.isQuickShapeControlTarget === 'function' && window.isQuickShapeControlTarget(el)) {
                    const curControlKey = el.getAttribute('data-shape-id') || '__legacy__';
                    if (existing.querySelector('.shape-control-overlay') && existing._boundShapeControlEl === el && existing._boundShapeControlKey === curControlKey) {
                        if (typeof window.updateShapeControlOverlay === 'function') {
                            window.updateShapeControlOverlay(existing, el);
                        }
                    } else if (typeof window.renderShapeControlOverlay === 'function') {
                        window.renderShapeControlOverlay(existing, el);
                    }
                } else {
                    const oldShapeCtrl = existing.querySelector('.shape-control-overlay');
                    if (oldShapeCtrl) oldShapeCtrl.remove();
                    existing._boundShapeControlEl = null;
                    existing._boundShapeControlKey = null;
                }
                if (typeof window.renderTextMarginControls === 'function') {
                    window.renderTextMarginControls(existing, el);
                }
                let qaPill = existing.querySelector('.element-quick-actions');
                if (el.getAttribute('data-is-theme') !== 'true' && el.getAttribute('data-is-border') !== 'true' && el.id !== 'native-border-art-border' && el.id !== 'native-blueprint-border') {
                    const shouldHaveFit = typeof window.shouldShowImageFitQuickAction === 'function' ? window.shouldShowImageFitQuickAction(el) : false;
                    const hasFit = !!(qaPill && qaPill.querySelector('.quick-action-fit'));
                    if (!qaPill || shouldHaveFit !== hasFit) {
                        if (typeof window.renderElementQuickActions === 'function') {
                            window.renderElementQuickActions(existing, el);
                        }
                    } else if (typeof window.updateQuickActionsPosition === 'function') {
                        window.updateQuickActionsPosition(qaPill, el);
                        if (typeof window.syncImageFitUI === 'function' && shouldHaveFit) {
                            window.syncImageFitUI(el);
                        }
                        if (typeof window.syncAspectLockUI === 'function') {
                            window.syncAspectLockUI(el);
                        }
                        if (window.TextWrapEngine && typeof window.TextWrapEngine.syncUI === 'function') {
                            window.TextWrapEngine.syncUI(el);
                        }
                    }
                }

                let csPill = existing.querySelector('.op-floating-css-color-pill');
                const suppressCssPillOnShape = typeof window.shouldSuppressFloatingCssColorPill === 'function'
                    ? window.shouldSuppressFloatingCssColorPill(el)
                    : ((el.getAttribute('data-type') === 'shape' && el.hasAttribute('data-shape-id')) ||
                        el.getAttribute('data-type') === 'smart-arrow' ||
                        (typeof window.isQuickShapeControlTarget === 'function' && window.isQuickShapeControlTarget(el)));
                existing.classList.toggle('is-shape-control-target', !!suppressCssPillOnShape);
                if (suppressCssPillOnShape) {
                    if (csPill) csPill.remove();
                    existing.querySelectorAll('.op-floating-css-color-pill').forEach(p => p.remove());
                } else if (el.getAttribute('data-is-theme') !== 'true' && el.getAttribute('data-is-border') !== 'true' && el.id !== 'native-border-art-border' && el.id !== 'native-blueprint-border') {
                    if (!csPill) {
                        if (window.TemplateCSSColorEngine && typeof window.TemplateCSSColorEngine.renderFloatingPill === 'function') {
                            window.TemplateCSSColorEngine.renderFloatingPill(existing, el);
                        }
                    } else {
                        csPill.style.display = '';
                        if (typeof window.updateColorStylePillPosition === 'function') {
                            window.updateColorStylePillPosition(csPill, el);
                        }
                    }
                }

                // Emoji Skin Tone Floating Actions
                if (typeof window.ensureEmojiAttributes === 'function') {
                    window.ensureEmojiAttributes(el);
                }
                const isSkinEmoji = (el.getAttribute('data-type') === 'emoji' || !!el.getAttribute('data-base-hex')) &&
                                    (el.getAttribute('data-supports-skin-tone') === 'true' || (window.emojiSupportsSkinTone && window.emojiSupportsSkinTone(el.getAttribute('data-base-hex'))));
                let stPill = existing.querySelector('.emoji-skin-tone-actions');
                if (isSkinEmoji) {
                    if (!stPill) {
                        if (typeof window.renderEmojiSkinToneActions === 'function') {
                            window.renderEmojiSkinToneActions(existing, el);
                        }
                    } else if (typeof window.updateEmojiSkinTonePosition === 'function') {
                        window.updateEmojiSkinTonePosition(stPill, el);
                    }
                } else if (stPill) {
                    stPill.remove();
                }

                if (isTransforming || existing._lastRot === el.style.transform) {
                    if (typeof window.renderTextFlowOverlays === 'function') {
                        window.renderTextFlowOverlays(container);
                    }
                    if (typeof window.DimensionControlService === 'object' && typeof window.DimensionControlService.sync === 'function') {
                        window.DimensionControlService.sync(el);
                    }
                    return;
                }
            }
        }

        container.innerHTML = '';

        if (els.length === 1) {
            const el = els[0];
            const overlay = document.createElement('div');
            overlay.className = 'selected-overlay' + (isTransforming ? ' is-transforming' : '') + (typeof state !== 'undefined' && state.dragMode === 'shape-adjust' ? ' is-adjusting-shape' : '') + (el.classList.contains('cropping') ? ' is-cropping' : '') + (el.getAttribute('data-locked') === 'true' ? ' is-locked' : ''); 
            overlay._boundEl = el;
            overlay._lastRot = el.style.transform; 
            overlay.style.cssText = `
                position: absolute;
                left: ${el.style.left}; top: ${el.style.top};
                width: ${el.style.width}; height: ${el.style.height};
                transform: ${el.style.transform};
                pointer-events: none;
                z-index: 999999;
            `;
            
            const box = document.createElement('div');
            box.className = 'selection-border-box';
            overlay.appendChild(box);

            const isHfLocked = el.getAttribute('data-hf-locked') === 'true' || el.classList.contains('op-hf-box');
            overlay.classList.toggle('is-locked', el.getAttribute('data-locked') === 'true' || isHfLocked);
            overlay.classList.toggle('is-hf-locked', isHfLocked);

            const isEditingWrapPts = !!(el.classList.contains('editing-wrap-points') || (window.TextWrapEngine && typeof window.TextWrapEngine.isEditingWrapPoints === 'function' && window.TextWrapEngine.isEditingWrapPoints(el)));

            if (!isHfLocked && !isEditingWrapPts) {
                ['n', 's', 'w', 'e'].forEach(side => {
                    const edge = document.createElement('div');
                    edge.className = `selection-edge-drag openpublisher-movable sed-${side}`;
                    edge.dataset.edge = side;
                    overlay.appendChild(edge);
                });
            }

            if (isEditingWrapPts && window.TextWrapEngine && typeof window.TextWrapEngine.renderWrapPointsOverlay === 'function') {
                window.TextWrapEngine.renderWrapPointsOverlay(overlay, el);
            }

            if (!isHfLocked && !isEditingWrapPts && !el.classList.contains('editing-shape') && !el.classList.contains('cropping')) {
                const basis = window.getElementTransformBasis(el);
                const rotDeg = Math.round(basis.rotRad * (180 / Math.PI));
                const dirs = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
                dirs.forEach(dir => {
                    const h = document.createElement('div');
                    h.className = `resize-handle openpublisher-resize-handle rh-${dir}`;
                    h.dataset.dir = dir;
                    h.style.pointerEvents = 'auto'; 
                    h.style.display = 'block';
                    h.style.cursor = window.getRotatedHandleCursor(dir, rotDeg);
                    overlay.appendChild(h);
                });
                const rStick = document.createElement('div');
                rStick.className = 'rotate-stick';
                rStick.style.display = 'block';
                
                const rHandle = document.createElement('div');
                rHandle.className = 'rotate-handle';
                rHandle.style.pointerEvents = 'auto'; 
                rHandle.style.display = 'block';
                
                overlay.appendChild(rStick);
                overlay.appendChild(rHandle);

                // --- SMART ARROW INNER TIP CONTROLS (Sub-box, amber handle, pill slider) ---
                if (el.getAttribute('data-type') === 'smart-arrow' || el.querySelector('.smart-arrow-svg')) {
                    if (typeof window.renderSmartArrowTipControls === 'function') {
                        window.renderSmartArrowTipControls(overlay, el);
                    }
                }

                // --- PARAMETRIC AUTOSHAPE YELLOW DIAMOND HANDLES ---
                if (el.hasAttribute('data-shape-id') && window.AutoShapes) {
                    if (typeof window.renderShapeAdjustControls === 'function') {
                        window.renderShapeAdjustControls(overlay, el);
                    }
                    if (window.AutoShapes.isConnectorElement && window.AutoShapes.isConnectorElement(el) && typeof window.renderConnectorEndHandles === 'function') {
                        window.renderConnectorEndHandles(overlay, el);
                    }
                }

                // --- FLOATING QUICK SHAPE ADJUSTMENT BOX ---
                if (typeof window.isQuickShapeControlTarget === 'function' && window.isQuickShapeControlTarget(el)) {
                    if (typeof window.renderShapeControlOverlay === 'function') {
                        window.renderShapeControlOverlay(overlay, el);
                    }
                }

                // --- TEXT BOX MARGIN & INSET CONTROLS (v5.17.1) ---
                if (typeof window.renderTextMarginControls === 'function') {
                    window.renderTextMarginControls(overlay, el);
                }

                // --- FLOATING MICRO-ACTION PILL (Clone & Delete) ---
                if (el.getAttribute('data-is-theme') !== 'true' && el.getAttribute('data-is-border') !== 'true' && el.id !== 'native-border-art-border' && el.id !== 'native-blueprint-border') {
                    if (typeof window.renderElementQuickActions === 'function') {
                        window.renderElementQuickActions(overlay, el);
                    }
                }

                // --- FLOATING COLORS & STYLE TOOLBAR (Top-Left) ---
                const skipCssPill = typeof window.shouldSuppressFloatingCssColorPill === 'function'
                    ? window.shouldSuppressFloatingCssColorPill(el)
                    : ((el.getAttribute('data-type') === 'shape' && el.hasAttribute('data-shape-id')) ||
                        el.getAttribute('data-type') === 'smart-arrow' ||
                        (typeof window.isQuickShapeControlTarget === 'function' && window.isQuickShapeControlTarget(el)));
                overlay.classList.toggle('is-shape-control-target', !!skipCssPill);
                if (!skipCssPill && el.getAttribute('data-is-theme') !== 'true' && el.getAttribute('data-is-border') !== 'true' && el.id !== 'native-border-art-border' && el.id !== 'native-blueprint-border') {
                    if (window.TemplateCSSColorEngine && typeof window.TemplateCSSColorEngine.renderFloatingPill === 'function') {
                        window.TemplateCSSColorEngine.renderFloatingPill(overlay, el);
                    }
                }

                // --- FLOATING EMOJI SKIN TONE TOOLBAR ---
                if (typeof window.ensureEmojiAttributes === 'function') {
                    window.ensureEmojiAttributes(el);
                }
                if ((el.getAttribute('data-type') === 'emoji' || !!el.getAttribute('data-base-hex')) &&
                    (el.getAttribute('data-supports-skin-tone') === 'true' || (window.emojiSupportsSkinTone && window.emojiSupportsSkinTone(el.getAttribute('data-base-hex'))))) {
                    if (typeof window.renderEmojiSkinToneActions === 'function') {
                        window.renderEmojiSkinToneActions(overlay, el);
                    }
                }
            }

            container.appendChild(overlay);
        }

        if (els.length > 1) {
            let minL = Infinity, minT = Infinity, maxR = -Infinity, maxB = -Infinity;
            els.forEach(el => {
                const l = parseFloat(el.style.left) || el.offsetLeft;
                const t = parseFloat(el.style.top) || el.offsetTop;
                const w = el.offsetWidth || parseFloat(el.style.width) || 0;
                const h = el.offsetHeight || parseFloat(el.style.height) || 0;

                let basis = { rotRad: 0 };
                if (typeof window.getElementTransformBasis === 'function') {
                    basis = window.getElementTransformBasis(el);
                }
                const rotRad = basis.rotRad || 0;

                if (Math.abs(rotRad) > 0.001) {
                    const cx = l + w / 2;
                    const cy = t + h / 2;
                    const cos = Math.cos(rotRad);
                    const sin = Math.sin(rotRad);
                    const hw = w / 2;
                    const hh = h / 2;
                    const corners = [
                        { x: -hw, y: -hh },
                        { x: hw, y: -hh },
                        { x: hw, y: hh },
                        { x: -hw, y: hh }
                    ];
                    corners.forEach(pt => {
                        const rx = cx + pt.x * cos - pt.y * sin;
                        const ry = cy + pt.x * sin + pt.y * cos;
                        if (rx < minL) minL = rx;
                        if (rx > maxR) maxR = rx;
                        if (ry < minT) minT = ry;
                        if (ry > maxB) maxB = ry;
                    });
                } else {
                    if (l < minL) minL = l;
                    if (t < minT) minT = t;
                    if (l + w > maxR) maxR = l + w;
                    if (t + h > maxB) maxB = t + h;
                }
            });

            if (minL !== Infinity && maxR > minL && maxB > minT) {
                const groupW = maxR - minL;
                const groupH = maxB - minT;
                const groupState = (typeof window.getSelectionGroupState === 'function') ? window.getSelectionGroupState(els) : null;
                const isTrueGroup = !!(groupState && groupState.isSingleGroup);
                const isGroupLocked = isSelectionTransformLocked(els);
                const groupOverlay = document.createElement('div');
                groupOverlay.id = 'group-selection-overlay';
                groupOverlay.className = 'selected-overlay group-selection-overlay' +
                    (isTrueGroup ? ' is-true-group' : '') +
                    (isGroupLocked ? ' is-locked' : '') +
                    (isTransforming ? ' is-transforming' : '');
                groupOverlay._boundEl = groupOverlay;
                groupOverlay.style.cssText = `
                    position: absolute;
                    left: ${minL}px; top: ${minT}px;
                    width: ${groupW}px; height: ${groupH}px;
                    pointer-events: none;
                    z-index: 1000000;
                `;

                const groupBox = document.createElement('div');
                groupBox.className = 'selection-border-box group-border-box';
                groupOverlay.appendChild(groupBox);

                if (!isGroupLocked) {
                    ['n', 's', 'w', 'e'].forEach(side => {
                        const edge = document.createElement('div');
                        edge.className = `selection-edge-drag openpublisher-movable sed-${side}`;
                        edge.dataset.edge = side;
                        groupOverlay.appendChild(edge);
                    });

                    const dirs = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
                    dirs.forEach(dir => {
                        const h = document.createElement('div');
                        h.className = `resize-handle openpublisher-resize-handle rh-${dir}`;
                        h.dataset.dir = dir;
                        h.dataset.isGroup = 'true';
                        h.style.pointerEvents = 'auto';
                        h.style.display = 'block';
                        h.style.cursor = dir + '-resize';
                        groupOverlay.appendChild(h);
                    });

                    const rStick = document.createElement('div');
                    rStick.className = 'rotate-stick';
                    rStick.style.display = 'block';

                    const rHandle = document.createElement('div');
                    rHandle.className = 'rotate-handle';
                    rHandle.dataset.isGroup = 'true';
                    rHandle.style.pointerEvents = 'auto';
                    rHandle.style.display = 'block';

                    groupOverlay.appendChild(rStick);
                    groupOverlay.appendChild(rHandle);
                }

                if (typeof window.renderElementQuickActions === 'function') {
                    window.renderElementQuickActions(groupOverlay, groupOverlay);
                }

                container.appendChild(groupOverlay);
            }
        }
        if (typeof window.renderTextFlowOverlays === 'function') {
            window.renderTextFlowOverlays(container);
        }
        if (typeof window.DimensionControlService === 'object' && typeof window.DimensionControlService.sync === 'function') {
            window.DimensionControlService.sync(els.length === 1 ? els[0] : null);
        }
        if (typeof window.syncGroupRibbonButtons === 'function') {
            window.syncGroupRibbonButtons();
        }
    };

    // Rebuild active selection overlays immediately on live language switches
    if (!window._opSelectionOverlayI18nBound) {
        window._opSelectionOverlayI18nBound = true;
        const bindOverlayI18n = () => {
            if (window.OPI18n && typeof window.OPI18n.onChange === 'function') {
                window.OPI18n.onChange(() => {
                    const container = document.getElementById('selection-overlay-container');
                    if (container) {
                        container.innerHTML = '';
                        if (typeof window.renderSelectionOverlays === 'function') {
                            window.renderSelectionOverlays();
                        }
                    }
                });
                return true;
            }
            return false;
        };
        if (!bindOverlayI18n()) {
            window.addEventListener('load', bindOverlayI18n, { once: true });
        }
    }

    /**
     * Render Smart Arrow Inner Tip Sub-Selection Box, Drag Handle, and Floating Pill Slider.
     */
    window.renderSmartArrowTipControls = function(overlay, el) {
        if (!overlay || !el || typeof window.getArrowTipInfo !== 'function') return;
        const info = window.getArrowTipInfo(el);
        if (!info) return;

        overlay._boundArrowStyle = info.styleId;

        const oldCont = overlay.querySelector('.arrow-tip-container');
        if (oldCont) oldCont.remove();

        const container = document.createElement('div');
        container.className = 'arrow-tip-container';

        const tr = (str, params, fallback) => (typeof window.t === 'function' ? window.t(str, params, fallback) : (fallback !== undefined ? fallback : str));
        const escAttr = (s) => String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;');

        // 1. Inner sub-selection box(es) around arrowhead point (>)
        info.subBoxes.forEach((sb, idx) => {
            const subbox = document.createElement('div');
            subbox.className = 'arrow-tip-subbox';
            subbox.dataset.index = String(idx);
            subbox.style.left = sb.left + 'px';
            subbox.style.top = sb.top + 'px';
            subbox.style.width = sb.width + 'px';
            subbox.style.height = sb.height + 'px';

            const badge = document.createElement('div');
            badge.className = 'arrow-tip-badge';
            badge.innerText = tr('Tip: {0}px', [info.headLength], `Tip: ${info.headLength}px`);
            subbox.appendChild(badge);

            container.appendChild(subbox);
        });

        // 2. Amber junction drag handle(s)
        info.handles.forEach(h => {
            const handle = document.createElement('div');
            handle.className = 'arrow-tip-handle';
            handle.dataset.arrowTipHandle = h.dir;
            handle.style.left = h.x + 'px';
            handle.style.top = h.y + 'px';
            handle.style.cursor = h.cursor;
            handle.title = tr('Drag to resize arrowhead tip (>)');

            handle.addEventListener('mousedown', function(e) {
                e.preventDefault();
                e.stopPropagation();
                state.dragMode = 'arrow-tip';
                const arrowEl = state.selectedEl || el;
                if (arrowEl) {
                    const w = parseFloat(arrowEl.style.width) || arrowEl.offsetWidth;
                    const hDim = parseFloat(arrowEl.style.height) || arrowEl.offsetHeight;
                    const tipInfo = (typeof window.getArrowTipInfo === 'function') ? window.getArrowTipInfo(arrowEl) : null;
                    const headLength = tipInfo ? tipInfo.headLength : (parseFloat(arrowEl.getAttribute('data-arrow-head-px')) || parseFloat(arrowEl.getAttribute('data-arrow-head')) || Math.round(hDim * 0.7));
                    state.dragData = {
                        startX: e.clientX,
                        startY: e.clientY,
                        dir: handle.dataset.arrowTipHandle || h.dir,
                        startHead: headLength,
                        w: w,
                        h: hDim,
                        el: arrowEl
                    };
                }
            });

            container.appendChild(handle);
        });

        // 3. Floating Action Bar overlay (Tip Slider + Fill & Outline Color Pickers)
        const topPos = parseFloat(el.style.top) || 0;
        const paperEl = document.getElementById('paper');
        const paperH = (paperEl && parseFloat(paperEl.style.height)) || 1123;
        const zoom = (typeof state !== 'undefined' && parseFloat(state.zoom)) || 0.6;
        const uiScale = Math.min(3.5, Math.max(0.5, 1 / zoom));
        const isNearBottom = (topPos + info.h + (75 * uiScale) > paperH);

        const pathEl = el.querySelector('path.smart-arrow-path') || el.querySelector('svg path');
        let curFill = pathEl ? (pathEl.getAttribute('fill') || '#296869') : '#296869';
        let curStroke = pathEl ? (pathEl.getAttribute('stroke') || '#1a4344') : '#1a4344';
        const isNoFill = (!curFill || curFill === 'none' || curFill === 'transparent');
        const rawStrokeWidth = pathEl ? parseFloat(pathEl.getAttribute('stroke-width')) : 2;
        const curStrokeWidth = (pathEl && curStroke !== 'none' && curStroke !== 'transparent') ? (isNaN(rawStrokeWidth) ? 2 : rawStrokeWidth) : 0;
        const isNoStroke = (!curStroke || curStroke === 'none' || curStroke === 'transparent' || curStrokeWidth <= 0);

        const sliderPill = document.createElement('div');
        sliderPill.className = 'arrow-tip-slider-overlay' + (isNearBottom ? ' dock-top' : '');

        sliderPill.innerHTML = `
            <div class="arrow-tip-top-row">
                <div class="arrow-tip-slider-section">
                    <i class="fas fa-play" style="color: #f59e0b; font-size: 9px;"></i>
                    <span style="font-size: 11px; font-weight: 600; color: #374151; white-space: nowrap;">${escAttr(tr('Tip:'))}</span>
                    <input type="range" class="arrow-tip-range-input" min="${info.minHead}" max="${info.maxHead}" value="${info.headLength}">
                    <span class="arrow-tip-range-val">${info.headLength}px</span>
                </div>
                <div class="arrow-tip-divider"></div>
                <div class="arrow-color-section">
                    <button type="button" class="arrow-color-btn arrow-fill-btn" title="${escAttr(tr('Arrow Fill Color (Click to change, right-click to toggle transparent)'))}">
                        <span class="arrow-color-swatch-wrap">
                            <span class="arrow-color-swatch arrow-fill-swatch${isNoFill ? ' no-color' : ''}" style="background-color: ${isNoFill ? 'transparent' : curFill}"></span>
                        </span>
                        <span class="arrow-color-btn-label">${escAttr(tr('Fill'))}</span>
                    </button>
                    <button type="button" class="arrow-color-btn arrow-stroke-btn" title="${escAttr(tr('Arrow Outline Color (Click to change, right-click to toggle transparent)'))}">
                        <span class="arrow-color-swatch-wrap">
                            <span class="arrow-color-swatch arrow-stroke-swatch${isNoStroke ? ' no-color' : ''}" style="background-color: ${isNoStroke ? 'transparent' : curStroke}"></span>
                        </span>
                        <span class="arrow-color-btn-label">${escAttr(tr('Outline'))}</span>
                    </button>
                </div>
            </div>
            <div class="arrow-tip-h-divider"></div>
            <div class="arrow-thickness-section" title="${escAttr(tr('Outline Thickness: Drag slider or scroll with mouse wheel down to 0px to remove outline'))}">
                <span class="arrow-thickness-label">
                    <i class="fas fa-border-all"></i>
                    <span>${escAttr(tr('Width:'))}</span>
                </span>
                <button type="button" class="arrow-thickness-step-btn arrow-thickness-dec" title="${escAttr(tr('Decrease Outline Thickness (-1px)'))}">-</button>
                <input type="range" class="arrow-stroke-width-input" min="0" max="24" step="1" value="${curStrokeWidth}">
                <button type="button" class="arrow-thickness-step-btn arrow-thickness-inc" title="${escAttr(tr('Increase Outline Thickness (+1px)'))}">+</button>
                <span class="arrow-stroke-width-val">${curStrokeWidth}px</span>
            </div>
        `;

        const rangeInput = sliderPill.querySelector('.arrow-tip-range-input');
        const rangeVal = sliderPill.querySelector('.arrow-tip-range-val');
        const fillBtn = sliderPill.querySelector('.arrow-fill-btn');
        const fillSwatch = sliderPill.querySelector('.arrow-fill-swatch');
        const strokeBtn = sliderPill.querySelector('.arrow-stroke-btn');
        const strokeSwatch = sliderPill.querySelector('.arrow-stroke-swatch');
        const thicknessSection = sliderPill.querySelector('.arrow-thickness-section');
        const strokeInput = sliderPill.querySelector('.arrow-stroke-width-input');
        const strokeVal = sliderPill.querySelector('.arrow-stroke-width-val');
        const decBtn = sliderPill.querySelector('.arrow-thickness-dec');
        const incBtn = sliderPill.querySelector('.arrow-thickness-inc');

        sliderPill.addEventListener('mousedown', e => e.stopPropagation());
        sliderPill.addEventListener('mouseup', (e) => {
            if (typeof state !== 'undefined' && state && state.dragMode) return;
            e.stopPropagation();
        });
        if (rangeInput) rangeInput.addEventListener('mousedown', e => e.stopPropagation());

        if (rangeInput) {
            rangeInput.addEventListener('input', () => {
                const val = parseInt(rangeInput.value, 10);
                if (rangeVal) rangeVal.innerText = val + 'px';
                if (typeof window.refreshSmartArrow === 'function') {
                    window.refreshSmartArrow(el, null, null, val);
                }
                window.updateArrowTipOverlay(overlay, el, val);
            });

            rangeInput.addEventListener('change', () => {
                if (typeof window.pushHistory === 'function') window.pushHistory();
            });
        }

        // Thickness controls & mouse wheel scrolling handler
        function applyThickness(newVal) {
            const val = Math.max(0, Math.min(24, parseInt(newVal, 10) || 0));
            if (strokeInput) strokeInput.value = val;
            if (strokeVal) strokeVal.innerText = val + 'px';
            if (typeof window.setSmartArrowStrokeWidth === 'function') {
                window.setSmartArrowStrokeWidth(el, val);
            }
            window.updateArrowTipOverlay(overlay, el);
        }

        if (strokeInput) {
            strokeInput.addEventListener('mousedown', e => e.stopPropagation());
            strokeInput.addEventListener('input', () => {
                applyThickness(strokeInput.value);
            });
            strokeInput.addEventListener('change', () => {
                if (typeof window.pushHistory === 'function') window.pushHistory();
            });
        }

        if (decBtn) {
            decBtn.addEventListener('mousedown', e => e.stopPropagation());
            decBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const cur = parseInt(strokeInput ? strokeInput.value : 0, 10) || 0;
                applyThickness(cur - 1);
                if (typeof window.pushHistory === 'function') window.pushHistory();
            });
        }

        if (incBtn) {
            incBtn.addEventListener('mousedown', e => e.stopPropagation());
            incBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const cur = parseInt(strokeInput ? strokeInput.value : 0, 10) || 0;
                applyThickness(cur + 1);
                if (typeof window.pushHistory === 'function') window.pushHistory();
            });
        }

        if (thicknessSection) {
            thicknessSection.addEventListener('mousedown', e => e.stopPropagation());
            // Support scrolling with mouse wheel directly over thickness section all the way down to 0px!
            thicknessSection.addEventListener('wheel', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const curVal = strokeInput ? (parseInt(strokeInput.value, 10) || 0) : 2;
                // Scrolling wheel downwards decreases thickness down to 0px
                const step = e.deltaY > 0 ? -1 : 1;
                applyThickness(curVal + step);
                if (typeof window.pushHistory === 'function') window.pushHistory();
            }, { passive: false });
        }

        // Color helper
        function toHex(col) {
            if (!col || col === 'none' || col === 'transparent') return '#ffffff';
            if (/^#[0-9A-Fa-f]{6}$/i.test(col)) return col;
            if (/^#[0-9A-Fa-f]{3}$/i.test(col)) {
                return '#' + col[1] + col[1] + col[2] + col[2] + col[3] + col[3];
            }
            try {
                const dummy = document.createElement('div');
                dummy.style.color = col;
                document.body.appendChild(dummy);
                const computed = window.getComputedStyle(dummy).color;
                dummy.remove();
                const m = computed.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
                if (m) {
                    const r = parseInt(m[1], 10).toString(16).padStart(2, '0');
                    const g = parseInt(m[2], 10).toString(16).padStart(2, '0');
                    const b = parseInt(m[3], 10).toString(16).padStart(2, '0');
                    return `#${r}${g}${b}`;
                }
            } catch(e) {}
            return '#007670';
        }

        // Fill button handlers
        if (fillBtn) {
            fillBtn.addEventListener('mousedown', e => e.stopPropagation());
            fillBtn.addEventListener('mouseup', (e) => {
                if (typeof state !== 'undefined' && state && state.dragMode) return;
                e.stopPropagation();
            });
            fillBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!window.CustomColorPicker) return;
                const path = el.querySelector('path.smart-arrow-path') || el.querySelector('svg path');
                let rawCol = path ? path.getAttribute('fill') : '#296869';
                const initialHex = (rawCol && rawCol !== 'none') ? toHex(rawCol) : '#296869';

                window.CustomColorPicker.open(fillBtn, initialHex, (chosenColor) => {
                    if (typeof window.setSmartArrowColor === 'function') {
                        window.setSmartArrowColor(el, 'fill', chosenColor);
                    } else {
                        if (path) path.setAttribute('fill', chosenColor);
                        el.removeAttribute('data-scheme-fill');
                    }
                    if (fillSwatch) {
                        fillSwatch.classList.remove('no-color');
                        fillSwatch.style.backgroundColor = chosenColor;
                    }
                    if (typeof window.pushHistory === 'function') window.pushHistory();
                });
            });

            // Right click: toggle No Fill
            fillBtn.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const path = el.querySelector('path.smart-arrow-path') || el.querySelector('svg path');
                const isCurrentlyNone = path && (path.getAttribute('fill') === 'none');
                const newFill = isCurrentlyNone ? (el.getAttribute('data-prev-fill') || '#296869') : 'none';
                if (!isCurrentlyNone && path) {
                    el.setAttribute('data-prev-fill', path.getAttribute('fill') || '#296869');
                }
                if (typeof window.setSmartArrowColor === 'function') {
                    window.setSmartArrowColor(el, 'fill', newFill);
                } else {
                    if (path) path.setAttribute('fill', newFill);
                }
                if (fillSwatch) {
                    if (newFill === 'none') {
                        fillSwatch.classList.add('no-color');
                        fillSwatch.style.backgroundColor = 'transparent';
                    } else {
                        fillSwatch.classList.remove('no-color');
                        fillSwatch.style.backgroundColor = newFill;
                    }
                }
                if (typeof window.pushHistory === 'function') window.pushHistory();
            });
        }

        // Outline button handlers
        if (strokeBtn) {
            strokeBtn.addEventListener('mousedown', e => e.stopPropagation());
            strokeBtn.addEventListener('mouseup', (e) => {
                if (typeof state !== 'undefined' && state && state.dragMode) return;
                e.stopPropagation();
            });
            strokeBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!window.CustomColorPicker) return;
                const path = el.querySelector('path.smart-arrow-path') || el.querySelector('svg path');
                let rawCol = path ? path.getAttribute('stroke') : '#1a4344';
                const initialHex = (rawCol && rawCol !== 'none') ? toHex(rawCol) : '#1a4344';

                window.CustomColorPicker.open(strokeBtn, initialHex, (chosenColor) => {
                    if (typeof window.setSmartArrowColor === 'function') {
                        window.setSmartArrowColor(el, 'stroke', chosenColor);
                    } else {
                        if (path) path.setAttribute('stroke', chosenColor);
                        el.removeAttribute('data-scheme-stroke');
                    }
                    const curW = strokeInput ? (parseInt(strokeInput.value, 10) || 0) : 0;
                    if (curW <= 0) {
                        if (typeof window.setSmartArrowStrokeWidth === 'function') {
                            window.setSmartArrowStrokeWidth(el, 2);
                        }
                    }
                    window.updateArrowTipOverlay(overlay, el);
                    if (typeof window.pushHistory === 'function') window.pushHistory();
                });
            });

            // Right click: toggle No Outline
            strokeBtn.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const path = el.querySelector('path.smart-arrow-path') || el.querySelector('svg path');
                const sw = path ? (parseFloat(path.getAttribute('stroke-width')) || 0) : 0;
                const isCurrentlyNone = path && (path.getAttribute('stroke') === 'none' || sw <= 0);
                if (!isCurrentlyNone) {
                    if (path) {
                        el.setAttribute('data-prev-stroke', path.getAttribute('stroke') || '#1a4344');
                        el.setAttribute('data-prev-stroke-width', String(sw > 0 ? sw : 2));
                    }
                    if (typeof window.setSmartArrowStrokeWidth === 'function') {
                        window.setSmartArrowStrokeWidth(el, 0);
                    }
                } else {
                    const prevWidth = parseInt(el.getAttribute('data-prev-stroke-width'), 10) || 2;
                    if (typeof window.setSmartArrowStrokeWidth === 'function') {
                        window.setSmartArrowStrokeWidth(el, prevWidth);
                    }
                }
                window.updateArrowTipOverlay(overlay, el);
                if (typeof window.pushHistory === 'function') window.pushHistory();
            });
        }

        container.appendChild(sliderPill);
        overlay.appendChild(container);
    };

    function getElementFlipFlags(el) {
        if (!el || !el.getAttribute) return { isFlipX: false, isFlipY: false };
        const sxAttr = el.getAttribute('data-scaleX');
        const syAttr = el.getAttribute('data-scaleY');
        const tf = (el.style && el.style.transform) ? el.style.transform : '';
        return {
            isFlipX: (sxAttr === '-1') || tf.includes('scaleX(-1)') || tf.includes('scale(-1'),
            isFlipY: (syAttr === '-1') || tf.includes('scaleY(-1)') || tf.includes(', -1)')
        };
    }

    window.renderShapeAdjustControls = function(overlay, el) {
        if (!overlay || !el || !el.hasAttribute('data-shape-id') || !window.AutoShapes) return;
        const oldCont = overlay.querySelector('.shape-adjust-container');
        if (oldCont) oldCont.remove();

        const handles = window.AutoShapes.getHandlesForElement(el);
        const shapeId = el.getAttribute('data-shape-id') || '';
        overlay._boundAutoShapeId = shapeId;
        if (!handles || handles.length === 0) return;

        const elW = parseFloat(el.style.width) || el.offsetWidth || 100;
        const elH = parseFloat(el.style.height) || el.offsetHeight || 100;
        const flip = getElementFlipFlags(el);

        const container = document.createElement('div');
        container.className = 'shape-adjust-container';

        handles.forEach((h, idx) => {
            const handle = document.createElement('div');
            handle.className = 'shape-adjust-handle';
            handle.dataset.adjustIndex = String(idx);
            const visualX = flip.isFlipX ? (elW - h.x) : h.x;
            const visualY = flip.isFlipY ? (elH - h.y) : h.y;
            handle.style.left = visualX + 'px';
            handle.style.top = visualY + 'px';
            handle.style.cursor = h.cursor || 'pointer';
            const tr = (str) => (typeof window.t === 'function' ? window.t(str) : str);
            handle.title = tr(h.label ? h.label : 'Adjust Shape') + ' (' + tr('Double-click to reset') + ')';

            handle.addEventListener('mousedown', function(e) {
                e.preventDefault();
                e.stopPropagation();
                const targetEl = state.selectedEl || el;
                if (!targetEl || targetEl.getAttribute('data-locked') === 'true') return;
                const w = parseFloat(targetEl.style.width) || targetEl.offsetWidth || 100;
                const hDim = parseFloat(targetEl.style.height) || targetEl.offsetHeight || 100;
                const latestHandles = window.AutoShapes.getHandlesForElement(targetEl, w, hDim);
                const curH = latestHandles[idx] || h;
                state.dragMode = 'shape-adjust';
                state.dragData = {
                    startX: e.clientX,
                    startY: e.clientY,
                    handleIndex: idx,
                    startLx: curH.x,
                    startLy: curH.y,
                    w: w,
                    h: hDim,
                    el: targetEl,
                    handle: handle,
                    _hasMoved: false
                };
                handle.classList.add('dragging');
                if (overlay) overlay.classList.add('is-adjusting-shape');
                if (typeof window.syncActiveShapeAdjustHandle === 'function') {
                    window.syncActiveShapeAdjustHandle(targetEl, idx, overlay);
                }
            });

            handle.addEventListener('dblclick', function(e) {
                e.preventDefault();
                e.stopPropagation();
                const targetEl = state.selectedEl || el;
                if (!targetEl || targetEl.getAttribute('data-locked') === 'true') return;
                window.AutoShapes.resetHandleToDefault(targetEl, idx);
                window.updateShapeAdjustOverlay(overlay, targetEl);
                if (typeof updateThumbnails === 'function') updateThumbnails();
                if (typeof pushHistory === 'function') pushHistory();
            });

            container.appendChild(handle);
        });

        overlay.appendChild(container);
    };

    window.renderConnectorEndHandles = function(overlay, el) {
        if (!overlay || !el || !window.AutoShapes || !window.AutoShapes.isConnectorElement(el)) return;
        overlay.querySelectorAll('.connector-end-handle-container').forEach(n => n.remove());
        const loc = window.AutoShapes.getConnectorEndpointsLocal(el);
        const container = document.createElement('div');
        container.className = 'connector-end-handle-container';
        const tr = (str) => (typeof window.t === 'function' ? window.t(str) : str);

        [
            { end: 'start', x: loc.x1, y: loc.y1, bound: !!el.getAttribute('data-shape-conn-start'), title: tr('Drag Start Point (Snaps to shapes)') },
            { end: 'end', x: loc.x2, y: loc.y2, bound: !!el.getAttribute('data-shape-conn-end'), title: tr('Drag End Point (Snaps to shapes)') }
        ].forEach((ep) => {
            const h = document.createElement('div');
            h.className = 'connector-end-handle' + (ep.bound ? ' is-snapped' : '');
            h.dataset.connEnd = ep.end;
            h.style.left = ep.x + 'px';
            h.style.top = ep.y + 'px';
            h.title = ep.title;

            h.addEventListener('mousedown', function(e) {
                e.preventDefault();
                e.stopPropagation();
                const targetEl = (typeof state !== 'undefined' && state.selectedEl) || el;
                if (!targetEl || targetEl.getAttribute('data-locked') === 'true') return;
                const world = window.AutoShapes.getConnectorEndpointsWorld(targetEl);
                state.dragMode = 'connector-end';
                state.dragData = {
                    el: targetEl,
                    end: ep.end,
                    origWorld: world,
                    snappedAnchor: null,
                    _hasMoved: false,
                    handle: h
                };
                h.classList.add('dragging');
                overlay.classList.add('is-adjusting-shape');
            });

            container.appendChild(h);
        });
        overlay.appendChild(container);
    };

    window.updateConnectorEndHandles = function(overlay, el) {
        const targetOverlay = overlay || (el && (el.querySelector('.selected-overlay') || el.querySelector('.selection-overlay'))) || document.querySelector('.selected-overlay') || document.querySelector('.selection-overlay');
        if (!targetOverlay || !el || !window.AutoShapes || !window.AutoShapes.isConnectorElement(el)) return;
        const container = targetOverlay.querySelector('.connector-end-handle-container');
        if (!container) {
            window.renderConnectorEndHandles(targetOverlay, el);
            return;
        }
        const loc = window.AutoShapes.getConnectorEndpointsLocal(el);
        const startH = container.querySelector('.connector-end-handle[data-conn-end="start"]');
        const endH = container.querySelector('.connector-end-handle[data-conn-end="end"]');
        if (startH) {
            startH.style.left = loc.x1 + 'px';
            startH.style.top = loc.y1 + 'px';
            startH.classList.toggle('is-snapped', !!el.getAttribute('data-shape-conn-start'));
        }
        if (endH) {
            endH.style.left = loc.x2 + 'px';
            endH.style.top = loc.y2 + 'px';
            endH.classList.toggle('is-snapped', !!el.getAttribute('data-shape-conn-end'));
        }
    };

    window.syncActiveShapeAdjustHandle = function(el, handleIndex, overlay) {
        if (!el || !window.AutoShapes || typeof window.AutoShapes.getAdjustSpecs !== 'function') return;
        const specs = window.AutoShapes.getAdjustSpecs(el);
        if (!specs.length) return;
        const curIdx = Number.isInteger(el._activeShapeAdjustSpecIdx) ? el._activeShapeAdjustSpecIdx : 0;
        const curSpec = specs[curIdx];
        if (!curSpec || curSpec.handleIndex !== handleIndex) {
            const match = specs.find(s => s.handleIndex === handleIndex);
            if (match) {
                el._activeShapeAdjustSpecIdx = match.index;
            }
        }
        if (typeof window.updateShapeControlOverlay === 'function') {
            window.updateShapeControlOverlay(overlay || null, el);
        }
    };

    window.isQuickShapeControlTarget = function(el) {
        if (!el || !el.getAttribute) return false;
        if (el.getAttribute('data-type') !== 'shape') return false;
        if (el.getAttribute('data-locked') === 'true' || el.getAttribute('data-hf-locked') === 'true') return false;
        if (el.getAttribute('data-is-theme') === 'true' || el.getAttribute('data-is-border') === 'true') return false;
        if (el.id === 'native-border-art-border' || el.id === 'native-blueprint-border') return false;
        if (el.classList && (el.classList.contains('op-hf-box') || el.classList.contains('editing-shape') || el.classList.contains('cropping'))) return false;
        if (el.querySelector('svg.smart-arrow-svg, .progress-bar-widget')) return false;
        if (el.hasAttribute('data-dot-to-dot') || el.hasAttribute('data-bingo-raffle') || el.hasAttribute('data-paper-net') || el.hasAttribute('data-coloring-studio') || el.hasAttribute('data-maze-architect') || el.hasAttribute('data-sudoku-math') || el.hasAttribute('data-tournament-bracket') || el.hasAttribute('data-wordsearch') || el.hasAttribute('data-crossword') || el.hasAttribute('data-codebreaker') || el.hasAttribute('data-cryptogram') || el.hasAttribute('data-chart')) return false;
        if (window.isChartElement && window.isChartElement(el)) return false;
        const content = el.querySelector('.element-content') || el;
        const svg = content.querySelector('svg');
        if (!svg) return false;
        if (!el.hasAttribute('data-shape-id') && typeof window.isCompositeSvgElement === 'function' && window.isCompositeSvgElement(el)) {
            return false;
        }
        return true;
    };

    window.shouldSuppressFloatingCssColorPill = function(el) {
        if (!el || !el.getAttribute) return false;
        const dtype = el.getAttribute('data-type') || '';
        const isShapeLike = (typeof el.matches === 'function' && (el.matches('[data-shape-id]') || el.matches('[data-type="smart-arrow"]'))) ||
            el.hasAttribute('data-shape-id') ||
            dtype === 'smart-arrow' ||
            (typeof window.isQuickShapeControlTarget === 'function' && window.isQuickShapeControlTarget(el));
        if (!isShapeLike) return false;

        const builtinVarRe = /^--(ui-theme-|zoom-|handle-|rotate-|crop-|shape-|arrow-|arrow-ui-|op-ref-|slider-)/i;
        const hasCustomCssVarDecl = (node) => {
            if (!node || !node.getAttribute) return false;
            const st = node.getAttribute('style') || '';
            if (!st) return false;
            const declMatches = st.match(/--[a-z0-9_-]+\s*:/gi) || [];
            for (let i = 0; i < declMatches.length; i++) {
                const name = declMatches[i].replace(/\s*:$/, '').trim();
                if (!builtinVarRe.test(name)) return true;
            }
            const varMatches = st.match(/var\(\s*(--[a-z0-9_-]+)/gi) || [];
            for (let i = 0; i < varMatches.length; i++) {
                const name = varMatches[i].replace(/^var\(\s*/i, '').trim();
                if (!builtinVarRe.test(name)) return true;
            }
            return false;
        };
        if (hasCustomCssVarDecl(el)) return false;
        if (typeof el.querySelectorAll === 'function') {
            const styledNodes = el.querySelectorAll('[style]');
            for (let i = 0; i < styledNodes.length; i++) {
                if (hasCustomCssVarDecl(styledNodes[i])) return false;
            }
        }
        return true;
    };

    function formatShapeAdjustReadout(spec, val) {
        if (!spec) return '';
        if (spec.unit === 'deg') {
            return Math.round(val) + '°';
        }
        const span = spec.max - spec.min;
        const pct = span > 0 ? Math.round(((val - spec.min) / span) * 100) : 0;
        return Math.max(0, Math.min(100, pct)) + '%';
    }

    function specValueToSliderPos(spec, val) {
        if (!spec) return 0;
        const span = spec.max - spec.min;
        if (span <= 0) return 0;
        const norm = (val - spec.min) / span;
        return Math.max(0, Math.min(1000, Math.round(norm * 1000)));
    }

    function sliderPosToSpecValue(spec, pos) {
        if (!spec) return 0;
        const norm = Math.max(0, Math.min(1, (parseFloat(pos) || 0) / 1000));
        return spec.min + norm * (spec.max - spec.min);
    }

    function buildShapeDashSvg(mode) {
        if (mode === 'dashed') {
            return '<svg viewBox="0 0 22 6" width="22" height="6" aria-hidden="true"><line x1="1" y1="3" x2="21" y2="3" stroke="currentColor" stroke-width="2" stroke-dasharray="5 3" stroke-linecap="butt"/></svg>';
        }
        if (mode === 'dotted') {
            return '<svg viewBox="0 0 22 6" width="22" height="6" aria-hidden="true"><line x1="2" y1="3" x2="21" y2="3" stroke="currentColor" stroke-width="2" stroke-dasharray="2 3" stroke-linecap="round"/></svg>';
        }
        return '<svg viewBox="0 0 22 6" width="22" height="6" aria-hidden="true"><line x1="1" y1="3" x2="21" y2="3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
    }

    function openQuickShapeColorPicker(anchorBtn, initialHex, onPick) {
        if (window.CustomColorPicker && typeof window.CustomColorPicker.open === 'function') {
            window.CustomColorPicker.open(anchorBtn, initialHex, onPick);
            return;
        }
        const fallback = document.createElement('input');
        fallback.type = 'color';
        fallback.value = /^#[0-9a-f]{6}$/i.test(initialHex) ? initialHex : '#3498db';
        fallback.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;';
        document.body.appendChild(fallback);
        fallback.addEventListener('input', () => onPick(fallback.value, true));
        fallback.addEventListener('change', () => {
            onPick(fallback.value, false);
            fallback.remove();
        });
        fallback.click();
    }

    window.renderShapeControlOverlay = function(overlay, el) {
        if (!overlay || !el || !window.AutoShapes) return;
        const oldBox = overlay.querySelector('.shape-control-overlay');
        if (oldBox) oldBox.remove();
        if (!window.isQuickShapeControlTarget(el)) {
            overlay._boundShapeControlEl = null;
            overlay._boundShapeControlKey = null;
            return;
        }

        const tr = (str) => (typeof window.t === 'function' ? window.t(str) : str);
        const specs = window.AutoShapes.getAdjustSpecs(el);
        const styleState = window.AutoShapes.getShapeStyleState(el);
        const curShapeKey = el.getAttribute('data-shape-id') || '__legacy__';
        overlay._boundShapeControlEl = el;
        overlay._boundShapeControlKey = curShapeKey;

        if (!Number.isInteger(el._activeShapeAdjustSpecIdx) || el._activeShapeAdjustSpecIdx < 0 || el._activeShapeAdjustSpecIdx >= specs.length) {
            el._activeShapeAdjustSpecIdx = 0;
        }

        const box = document.createElement('div');
        box.className = 'shape-control-overlay';
        box.setAttribute('role', 'toolbar');
        box.setAttribute('aria-label', tr('Quick Shape Controls'));

        // Prevent canvas drag/deselect/double-click modal when interacting with controls
        ['mousedown', 'pointerdown', 'mouseup', 'click', 'dblclick', 'touchstart'].forEach(evtName => {
            box.addEventListener(evtName, (e) => {
                if (evtName === 'mouseup' && typeof state !== 'undefined' && state && state.dragMode) return;
                e.stopPropagation();
            });
        });

        // ---------------------------------------------------------------------
        // ROW 1: Contextual Yellow-Diamond Adjust Row (parametric shapes only)
        // ---------------------------------------------------------------------
        if (specs.length > 0) {
            const adjustSection = document.createElement('div');
            adjustSection.className = 'shape-control-adjust-section';

            if (specs.length > 1) {
                const tabsRow = document.createElement('div');
                tabsRow.className = 'shape-adjust-tabs';
                specs.forEach((sp) => {
                    const tabBtn = document.createElement('button');
                    tabBtn.type = 'button';
                    tabBtn.className = 'shape-adjust-tab' + (sp.index === el._activeShapeAdjustSpecIdx ? ' active' : '');
                    tabBtn.dataset.specIndex = String(sp.index);
                    tabBtn.textContent = tr(sp.shortLabel);
                    tabBtn.title = tr(sp.label);
                    tabBtn.addEventListener('click', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        el._activeShapeAdjustSpecIdx = sp.index;
                        window.updateShapeControlOverlay(overlay, el);
                        const hEls = overlay.querySelectorAll('.shape-adjust-handle');
                        hEls.forEach((he, hIdx) => {
                            he.classList.toggle('active-spec-pulse', hIdx === sp.handleIndex);
                        });
                        setTimeout(() => {
                            overlay.querySelectorAll('.shape-adjust-handle.active-spec-pulse').forEach(he => he.classList.remove('active-spec-pulse'));
                        }, 420);
                    });
                    tabsRow.appendChild(tabBtn);
                });
                adjustSection.appendChild(tabsRow);
            }

            const activeSpec = specs[el._activeShapeAdjustSpecIdx] || specs[0];
            const sliderRow = document.createElement('div');
            sliderRow.className = 'shape-control-adjust-row';

            const diamondIcon = document.createElement('span');
            diamondIcon.className = 'shape-adjust-diamond-icon';
            diamondIcon.setAttribute('aria-hidden', 'true');

            const labelEl = document.createElement('span');
            labelEl.className = 'shape-adjust-active-label';
            labelEl.textContent = tr(specs.length > 1 ? activeSpec.shortLabel : activeSpec.label);
            labelEl.title = tr(activeSpec.label);

            const rangeInput = document.createElement('input');
            rangeInput.type = 'range';
            rangeInput.className = 'shape-adjust-range-input';
            rangeInput.min = '0';
            rangeInput.max = '1000';
            rangeInput.step = '1';
            rangeInput.value = String(specValueToSliderPos(activeSpec, activeSpec.value));
            rangeInput.setAttribute('aria-label', tr(activeSpec.label));

            const readoutEl = document.createElement('span');
            readoutEl.className = 'shape-adjust-range-val';
            readoutEl.textContent = formatShapeAdjustReadout(activeSpec, activeSpec.value);

            const resetBtn = document.createElement('button');
            resetBtn.type = 'button';
            resetBtn.className = 'shape-adjust-reset-btn';
            resetBtn.title = tr('Reset');
            resetBtn.setAttribute('aria-label', tr('Reset'));
            resetBtn.innerHTML = '<i class="fas fa-undo-alt"></i>';

            rangeInput.addEventListener('input', (e) => {
                e.stopPropagation();
                const latestSpecs = window.AutoShapes.getAdjustSpecs(el);
                const curIdx = Math.max(0, Math.min(latestSpecs.length - 1, el._activeShapeAdjustSpecIdx || 0));
                const sp = latestSpecs[curIdx];
                if (!sp) return;
                const nextVal = sliderPosToSpecValue(sp, rangeInput.value);
                window.AutoShapes.setAdjustValue(el, curIdx, nextVal);
                readoutEl.textContent = formatShapeAdjustReadout(sp, nextVal);
            });
            rangeInput.addEventListener('change', (e) => {
                e.stopPropagation();
                if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
                if (typeof window.pushHistory === 'function') window.pushHistory();
            });
            rangeInput.addEventListener('wheel', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const latestSpecs = window.AutoShapes.getAdjustSpecs(el);
                const curIdx = Math.max(0, Math.min(latestSpecs.length - 1, el._activeShapeAdjustSpecIdx || 0));
                const sp = latestSpecs[curIdx];
                if (!sp) return;
                const step = sp.unit === 'deg' ? 5 : (sp.max - sp.min) * 0.02;
                const dir = e.deltaY < 0 ? 1 : -1;
                const nextVal = Math.max(sp.min, Math.min(sp.max, sp.value + dir * step));
                window.AutoShapes.setAdjustValue(el, curIdx, nextVal);
                if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
                if (typeof window.pushHistory === 'function') window.pushHistory();
            }, { passive: false });

            resetBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const curIdx = el._activeShapeAdjustSpecIdx || 0;
                window.AutoShapes.resetAdjustSpec(el, curIdx);
                window.updateShapeControlOverlay(overlay, el);
                if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
                if (typeof window.pushHistory === 'function') window.pushHistory();
            });

            sliderRow.appendChild(diamondIcon);
            sliderRow.appendChild(labelEl);
            sliderRow.appendChild(rangeInput);
            sliderRow.appendChild(readoutEl);
            sliderRow.appendChild(resetBtn);
            adjustSection.appendChild(sliderRow);
            box.appendChild(adjustSection);

            const hDiv1 = document.createElement('div');
            hDiv1.className = 'arrow-tip-h-divider';
            box.appendChild(hDiv1);
        }

        // ---------------------------------------------------------------------
        // ROW 2: Colors (Fill & Outline), Dash Toggle & Format Properties
        // ---------------------------------------------------------------------
        const styleRow = document.createElement('div');
        styleRow.className = 'shape-control-style-row';

        if (!styleState.isOpenLine) {
            const fillWrap = document.createElement('div');
            fillWrap.className = 'shape-color-control';

            const fillBtn = document.createElement('button');
            fillBtn.type = 'button';
            fillBtn.className = 'arrow-color-btn shape-fill-btn';
            const fillLabelText = tr('Fill');
            fillBtn.title = tr('Shape Fill') + ' (' + tr('Right-click for None') + ')';
            fillBtn.innerHTML = `<span class="arrow-color-swatch-wrap"><span class="arrow-color-swatch shape-fill-swatch"></span></span><span>${fillLabelText}</span>`;

            fillBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const st = window.AutoShapes.getShapeStyleState(el);
                openQuickShapeColorPicker(fillBtn, st.fillHex, (newColor, isLiveInput) => {
                    window.AutoShapes.setShapeFill(el, newColor);
                    window.updateShapeControlOverlay(overlay, el);
                    if (!isLiveInput) {
                        if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
                        if (typeof window.pushHistory === 'function') window.pushHistory();
                    }
                });
            });
            fillBtn.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const st = window.AutoShapes.getShapeStyleState(el);
                const nextFill = st.fillIsNone ? (el.dataset.prevShapeFill || '#3498db') : 'none';
                window.AutoShapes.setShapeFill(el, nextFill);
                window.updateShapeControlOverlay(overlay, el);
                if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
                if (typeof window.pushHistory === 'function') window.pushHistory();
            });

            const fillClearBtn = document.createElement('button');
            fillClearBtn.type = 'button';
            fillClearBtn.className = 'shape-color-clear-btn shape-fill-clear-btn';
            fillClearBtn.title = tr('Clear Fill');
            fillClearBtn.setAttribute('aria-label', tr('Clear Fill'));
            fillClearBtn.innerHTML = '&times;';
            fillClearBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                window.AutoShapes.setShapeFill(el, 'none');
                window.updateShapeControlOverlay(overlay, el);
                if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
                if (typeof window.pushHistory === 'function') window.pushHistory();
            });

            fillWrap.appendChild(fillBtn);
            fillWrap.appendChild(fillClearBtn);
            styleRow.appendChild(fillWrap);
        }

        const strokeWrap = document.createElement('div');
        strokeWrap.className = 'shape-color-control';

        const strokeBtn = document.createElement('button');
        strokeBtn.type = 'button';
        strokeBtn.className = 'arrow-color-btn shape-stroke-btn';
        const outlineLabelText = tr('Outline');
        strokeBtn.title = tr('Shape Outline') + ' (' + tr('Right-click for None') + ')';
        strokeBtn.innerHTML = `<span class="arrow-color-swatch-wrap"><span class="arrow-color-swatch shape-stroke-swatch"></span></span><span>${outlineLabelText}</span>`;

        strokeBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const st = window.AutoShapes.getShapeStyleState(el);
            openQuickShapeColorPicker(strokeBtn, st.strokeHex, (newColor, isLiveInput) => {
                window.AutoShapes.setShapeOutline(el, newColor);
                window.updateShapeControlOverlay(overlay, el);
                if (!isLiveInput) {
                    if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
                    if (typeof window.pushHistory === 'function') window.pushHistory();
                }
            });
        });
        strokeBtn.addEventListener('contextmenu', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const st = window.AutoShapes.getShapeStyleState(el);
            const nextStroke = st.strokeIsNone ? (el.dataset.prevShapeStroke || '#2c3e50') : 'none';
            window.AutoShapes.setShapeOutline(el, nextStroke);
            window.updateShapeControlOverlay(overlay, el);
            if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
            if (typeof window.pushHistory === 'function') window.pushHistory();
        });

        const strokeClearBtn = document.createElement('button');
        strokeClearBtn.type = 'button';
        strokeClearBtn.className = 'shape-color-clear-btn shape-stroke-clear-btn';
        strokeClearBtn.title = tr('Clear Outline');
        strokeClearBtn.setAttribute('aria-label', tr('Clear Outline'));
        strokeClearBtn.innerHTML = '&times;';
        strokeClearBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            window.AutoShapes.setShapeOutline(el, 'none');
            window.updateShapeControlOverlay(overlay, el);
            if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
            if (typeof window.pushHistory === 'function') window.pushHistory();
        });

        strokeWrap.appendChild(strokeBtn);
        strokeWrap.appendChild(strokeClearBtn);
        styleRow.appendChild(strokeWrap);

        // Connector Start / End Arrowhead Selectors (rendered inline inside Row 2 when Fill is hidden)
        if (window.AutoShapes && typeof window.AutoShapes.isConnectorElement === 'function' && window.AutoShapes.isConnectorElement(el)) {
            const curArrows = window.AutoShapes.getConnectorArrowheads(el);
            const arrowOpts = [
                { v: 'none', label: 'None' },
                { v: 'triangle', label: 'Triangle' },
                { v: 'open', label: 'Open' },
                { v: 'diamond', label: 'Diamond' },
                { v: 'circle', label: 'Circle' }
            ];
            const makeArrowSelect = (which, curVal, shortLbl, ariaLbl) => {
                const wrap = document.createElement('label');
                wrap.className = 'shape-conn-arrow-ctrl';
                wrap.title = tr(ariaLbl);
                const lblSpan = document.createElement('span');
                lblSpan.textContent = tr(shortLbl);
                const sel = document.createElement('select');
                sel.className = 'shape-conn-arrow-select';
                sel.dataset.connArrowSide = which;
                sel.setAttribute('aria-label', tr(ariaLbl));
                arrowOpts.forEach(o => {
                    const optEl = document.createElement('option');
                    optEl.value = o.v;
                    optEl.textContent = tr(o.label);
                    if (o.v === curVal) optEl.selected = true;
                    sel.appendChild(optEl);
                });
                sel.addEventListener('change', (ev) => {
                    ev.stopPropagation();
                    window.AutoShapes.setConnectorArrowhead(el, which, sel.value);
                    window.updateShapeControlOverlay(overlay, el);
                    if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
                    if (typeof window.pushHistory === 'function') window.pushHistory();
                });
                wrap.appendChild(lblSpan);
                wrap.appendChild(sel);
                return wrap;
            };
            styleRow.appendChild(makeArrowSelect('start', curArrows.start, 'Start', 'Start Arrowhead'));
            styleRow.appendChild(makeArrowSelect('end', curArrows.end, 'End', 'End Arrowhead'));
        }

        // Dash segmented toggle: Solid / Dashed / Dotted
        const dashGroup = document.createElement('div');
        dashGroup.className = 'shape-dash-group';
        dashGroup.setAttribute('role', 'group');
        dashGroup.setAttribute('aria-label', tr('Outline Style'));
        [
            { mode: 'solid', label: 'Solid' },
            { mode: 'dashed', label: 'Dashed' },
            { mode: 'dotted', label: 'Dotted' }
        ].forEach((opt) => {
            const dBtn = document.createElement('button');
            dBtn.type = 'button';
            dBtn.className = 'shape-dash-btn' + (styleState.dashMode === opt.mode ? ' active' : '');
            dBtn.dataset.dash = opt.mode;
            dBtn.title = tr(opt.label);
            dBtn.setAttribute('aria-label', tr(opt.label));
            dBtn.innerHTML = buildShapeDashSvg(opt.mode);
            dBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                window.AutoShapes.setShapeDash(el, opt.mode);
                window.updateShapeControlOverlay(overlay, el);
                if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
                if (typeof window.pushHistory === 'function') window.pushHistory();
            });
            dashGroup.appendChild(dBtn);
        });
        styleRow.appendChild(dashGroup);

        // Compact More / Format Properties button
        const moreBtn = document.createElement('button');
        moreBtn.type = 'button';
        moreBtn.className = 'shape-more-btn';
        moreBtn.title = tr('Format Properties');
        moreBtn.setAttribute('aria-label', tr('Format Properties'));
        moreBtn.innerHTML = '<i class="fas fa-sliders-h"></i>';
        moreBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (typeof state !== 'undefined') state.selectedEl = el;
            if (window.ContextMenuActions && typeof window.ContextMenuActions.formatTextBox === 'function') {
                window.ContextMenuActions.formatTextBox();
            }
        });
        styleRow.appendChild(moreBtn);
        box.appendChild(styleRow);

        const hDiv2 = document.createElement('div');
        hDiv2.className = 'arrow-tip-h-divider';
        box.appendChild(hDiv2);

        // ---------------------------------------------------------------------
        // ROW 3: Outline Width (matching .arrow-tip-slider-overlay Width row)
        // ---------------------------------------------------------------------
        const widthRow = document.createElement('div');
        widthRow.className = 'arrow-thickness-section shape-width-row';

        const widthLabel = document.createElement('span');
        widthLabel.className = 'arrow-thickness-label';
        const widthLabelText = tr('Width:');
        widthLabel.innerHTML = `<i class="fas fa-minus"></i> <span>${widthLabelText}</span>`;

        const minusBtn = document.createElement('button');
        minusBtn.type = 'button';
        minusBtn.className = 'arrow-thickness-step-btn';
        minusBtn.textContent = '-';
        minusBtn.title = tr('Decrease Width');

        const widthSlider = document.createElement('input');
        widthSlider.type = 'range';
        widthSlider.className = 'arrow-stroke-width-input shape-stroke-width-input';
        widthSlider.min = '0';
        widthSlider.max = '72';
        widthSlider.step = '1';
        widthSlider.value = String(styleState.strokeWidth);
        widthSlider.setAttribute('aria-label', tr('Outline Width'));

        const plusBtn = document.createElement('button');
        plusBtn.type = 'button';
        plusBtn.className = 'arrow-thickness-step-btn';
        plusBtn.textContent = '+';
        plusBtn.title = tr('Increase Width');

        const widthVal = document.createElement('span');
        widthVal.className = 'arrow-stroke-width-val shape-stroke-width-val';
        widthVal.textContent = styleState.strokeWidth + 'px';

        const applyWidthLive = (val, commitHistory) => {
            const clamped = Math.max(0, Math.min(72, Math.round(parseFloat(val) || 0)));
            window.AutoShapes.setShapeStrokeWidth(el, clamped);
            window.updateShapeControlOverlay(overlay, el);
            if (commitHistory) {
                if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
                if (typeof window.pushHistory === 'function') window.pushHistory();
            }
        };

        widthSlider.addEventListener('input', (e) => {
            e.stopPropagation();
            applyWidthLive(widthSlider.value, false);
        });
        widthSlider.addEventListener('change', (e) => {
            e.stopPropagation();
            if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
            if (typeof window.pushHistory === 'function') window.pushHistory();
        });
        minusBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const cur = window.AutoShapes.getShapeStyleState(el).strokeWidth;
            applyWidthLive(cur - 1, true);
        });
        plusBtn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const cur = window.AutoShapes.getShapeStyleState(el).strokeWidth;
            applyWidthLive(cur + 1, true);
        });
        widthRow.addEventListener('wheel', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const cur = window.AutoShapes.getShapeStyleState(el).strokeWidth;
            const delta = e.deltaY < 0 ? 1 : -1;
            applyWidthLive(cur + delta, true);
        }, { passive: false });

        widthRow.appendChild(widthLabel);
        widthRow.appendChild(minusBtn);
        widthRow.appendChild(widthSlider);
        widthRow.appendChild(plusBtn);
        widthRow.appendChild(widthVal);
        box.appendChild(widthRow);

        overlay.appendChild(box);
        window.updateShapeControlOverlay(overlay, el);
    };

    window.updateShapeControlOverlay = function(overlay, el) {
        const targetOverlay = overlay || (el && (el.querySelector('.selected-overlay') || el.querySelector('.selection-overlay'))) || document.querySelector('.selected-overlay') || document.querySelector('.selection-overlay');
        if (!targetOverlay || !el || !window.AutoShapes) return;
        const box = targetOverlay.querySelector('.shape-control-overlay');
        if (!box) return;

        const tr = (str) => (typeof window.t === 'function' ? window.t(str) : str);
        const specs = window.AutoShapes.getAdjustSpecs(el);
        const styleState = window.AutoShapes.getShapeStyleState(el);

        // Update Row 1 (Contextual Yellow-Diamond Adjust Row)
        if (specs.length > 0) {
            if (!Number.isInteger(el._activeShapeAdjustSpecIdx) || el._activeShapeAdjustSpecIdx < 0 || el._activeShapeAdjustSpecIdx >= specs.length) {
                el._activeShapeAdjustSpecIdx = 0;
            }
            const activeSpec = specs[el._activeShapeAdjustSpecIdx] || specs[0];
            box.querySelectorAll('.shape-adjust-tab').forEach(tb => {
                tb.classList.toggle('active', parseInt(tb.dataset.specIndex, 10) === activeSpec.index);
            });
            const labelEl = box.querySelector('.shape-adjust-active-label');
            if (labelEl) {
                labelEl.textContent = tr(specs.length > 1 ? activeSpec.shortLabel : activeSpec.label);
                labelEl.title = tr(activeSpec.label);
            }
            const rangeInput = box.querySelector('.shape-adjust-range-input');
            if (rangeInput && document.activeElement !== rangeInput) {
                rangeInput.value = String(specValueToSliderPos(activeSpec, activeSpec.value));
            }
            const readoutEl = box.querySelector('.shape-adjust-range-val');
            if (readoutEl) {
                readoutEl.textContent = formatShapeAdjustReadout(activeSpec, activeSpec.value);
            }
        }

        // Update Row 2 Swatches & Clear buttons
        const fillSwatch = box.querySelector('.shape-fill-swatch');
        if (fillSwatch) {
            fillSwatch.classList.toggle('is-none', styleState.fillIsNone);
            fillSwatch.classList.toggle('is-gradient', styleState.fillIsGradient);
            fillSwatch.style.background = (styleState.fillIsNone || styleState.fillIsGradient) ? '' : styleState.fillHex;
        }
        const fillClearBtn = box.querySelector('.shape-fill-clear-btn');
        if (fillClearBtn) {
            fillClearBtn.style.display = styleState.fillIsNone ? 'none' : '';
        }

        const strokeSwatch = box.querySelector('.shape-stroke-swatch');
        if (strokeSwatch) {
            strokeSwatch.classList.toggle('is-none', styleState.strokeIsNone);
            strokeSwatch.style.background = styleState.strokeIsNone ? '' : styleState.strokeHex;
        }
        const strokeClearBtn = box.querySelector('.shape-stroke-clear-btn');
        if (strokeClearBtn) {
            strokeClearBtn.style.display = styleState.strokeIsNone ? 'none' : '';
        }

        box.querySelectorAll('.shape-dash-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.dash === styleState.dashMode);
        });

        if (window.AutoShapes && typeof window.AutoShapes.isConnectorElement === 'function' && window.AutoShapes.isConnectorElement(el)) {
            const curArrows = window.AutoShapes.getConnectorArrowheads(el);
            const sSel = box.querySelector('.shape-conn-arrow-select[data-conn-arrow-side="start"]');
            const eSel = box.querySelector('.shape-conn-arrow-select[data-conn-arrow-side="end"]');
            if (sSel && document.activeElement !== sSel) sSel.value = curArrows.start;
            if (eSel && document.activeElement !== eSel) eSel.value = curArrows.end;
        }

        // Update Row 3 Width slider & readout
        const widthSlider = box.querySelector('.shape-stroke-width-input');
        if (widthSlider && document.activeElement !== widthSlider) {
            widthSlider.value = String(styleState.strokeWidth);
        }
        const widthVal = box.querySelector('.shape-stroke-width-val');
        if (widthVal) {
            widthVal.textContent = styleState.strokeWidth + 'px';
        }

        // Flip above element (dock-top) when near the bottom edge of #paper
        const topPos = parseFloat(el.style.top) || 0;
        const elH = parseFloat(el.style.height) || el.offsetHeight || 100;
        const paperEl = document.getElementById('paper');
        const paperH = (paperEl && parseFloat(paperEl.style.height)) || 1123;
        const zoom = (typeof state !== 'undefined' && parseFloat(state.zoom)) || 0.6;
        const uiScale = Math.min(3.5, Math.max(0.5, 1 / zoom));
        const estHeight = specs.length > 1 ? 132 : (specs.length === 1 ? 106 : 82);
        const isNearBottom = (topPos + elH + (estHeight * uiScale) > paperH);
        box.classList.toggle('dock-top', isNearBottom);
    };

    window.updateShapeAdjustOverlay = function(overlay, el) {
        const targetOverlay = overlay || (el && (el.querySelector('.selected-overlay') || el.querySelector('.selection-overlay'))) || document.querySelector('.selected-overlay') || document.querySelector('.selection-overlay');
        if (!targetOverlay || !el || !el.hasAttribute('data-shape-id') || !window.AutoShapes) return;
        const shapeId = el.getAttribute('data-shape-id') || '';
        const handles = window.AutoShapes.getHandlesForElement(el);
        const existing = targetOverlay.querySelectorAll('.shape-adjust-handle');
        if (targetOverlay._boundAutoShapeId !== shapeId || existing.length !== handles.length) {
            window.renderShapeAdjustControls(targetOverlay, el);
        } else {
            const elW = parseFloat(el.style.width) || el.offsetWidth || 100;
            const elH = parseFloat(el.style.height) || el.offsetHeight || 100;
            const flip = getElementFlipFlags(el);
            handles.forEach((h, idx) => {
                const hEl = existing[idx];
                if (hEl) {
                    const visualX = flip.isFlipX ? (elW - h.x) : h.x;
                    const visualY = flip.isFlipY ? (elH - h.y) : h.y;
                    hEl.style.left = visualX + 'px';
                    hEl.style.top = visualY + 'px';
                    hEl.style.cursor = h.cursor || 'pointer';
                }
            });
        }
        if (typeof window.updateShapeControlOverlay === 'function') {
            window.updateShapeControlOverlay(targetOverlay, el);
        }
        if (typeof window.updateConnectorEndHandles === 'function') {
            window.updateConnectorEndHandles(targetOverlay, el);
        }
    };

    /**
     * Synchronously update the position and values of the Tip subbox, handle, and slider.
     */
    window.updateArrowTipOverlay = function(overlay, el, forcedHead) {
        const targetOverlay = overlay || (el && (el.querySelector('.selected-overlay') || el.querySelector('.selection-overlay'))) || document.querySelector('.selected-overlay') || document.querySelector('.selection-overlay');
        if (!targetOverlay || !el || typeof window.getArrowTipInfo !== 'function') return;
        const info = window.getArrowTipInfo(el, forcedHead);
        if (!info) return;

        const subboxes = targetOverlay.querySelectorAll('.arrow-tip-subbox');
        subboxes.forEach((sb, idx) => {
            if (info.subBoxes[idx]) {
                const b = info.subBoxes[idx];
                sb.style.left = b.left + 'px';
                sb.style.top = b.top + 'px';
                sb.style.width = b.width + 'px';
                sb.style.height = b.height + 'px';
                const badge = sb.querySelector('.arrow-tip-badge');
                if (badge) {
                    badge.innerText = (typeof window.t === 'function')
                        ? window.t('Tip: {0}px', [info.headLength], `Tip: ${info.headLength}px`)
                        : `Tip: ${info.headLength}px`;
                }
            }
        });

        const handles = targetOverlay.querySelectorAll('.arrow-tip-handle');
        handles.forEach((hEl, idx) => {
            if (info.handles[idx]) {
                hEl.style.left = info.handles[idx].x + 'px';
                hEl.style.top = info.handles[idx].y + 'px';
                hEl.dataset.arrowTipHandle = info.handles[idx].dir;
                hEl.style.cursor = info.handles[idx].cursor;
            }
        });
        targetOverlay._boundArrowStyle = info.styleId;

        const rangeInput = targetOverlay.querySelector('.arrow-tip-range-input');
        const rangeVal = targetOverlay.querySelector('.arrow-tip-range-val');
        if (rangeInput) {
            rangeInput.max = String(info.maxHead);
            rangeInput.value = String(info.headLength);
        }
        if (rangeVal) {
            rangeVal.innerText = info.headLength + 'px';
        }

        const sliderPill = targetOverlay.querySelector('.arrow-tip-slider-overlay');
        if (sliderPill) {
            const topPos = parseFloat(el.style.top) || 0;
            const paperEl = document.getElementById('paper');
            const paperH = (paperEl && parseFloat(paperEl.style.height)) || 1123;
            const zoom = (typeof state !== 'undefined' && parseFloat(state.zoom)) || 0.6;
            const uiScale = Math.min(3.5, Math.max(0.5, 1 / zoom));
            const isNearBottom = (topPos + info.h + (75 * uiScale) > paperH);
            sliderPill.classList.toggle('dock-top', isNearBottom);
        }

        // Sync thickness slider and readout
        const strokeInput = targetOverlay.querySelector('.arrow-stroke-width-input');
        const strokeVal = targetOverlay.querySelector('.arrow-stroke-width-val');
        const path = el.querySelector('path.smart-arrow-path') || el.querySelector('svg path');
        let currentWidth = 0;
        if (path && path.getAttribute('stroke') !== 'none' && path.getAttribute('stroke') !== 'transparent') {
            currentWidth = parseFloat(path.getAttribute('stroke-width')) || 0;
        }
        if (strokeInput && document.activeElement !== strokeInput) {
            strokeInput.value = String(currentWidth);
        }
        if (strokeVal) {
            strokeVal.innerText = currentWidth + 'px';
        }

        // Sync color swatches with arrow element's current styling
        const fillSwatch = targetOverlay.querySelector('.arrow-fill-swatch');
        const strokeSwatch = targetOverlay.querySelector('.arrow-stroke-swatch');
        if (fillSwatch || strokeSwatch) {
            if (path) {
                const f = path.getAttribute('fill');
                if (fillSwatch) {
                    if (!f || f === 'none' || f === 'transparent') {
                        fillSwatch.classList.add('no-color');
                        fillSwatch.style.backgroundColor = 'transparent';
                    } else {
                        fillSwatch.classList.remove('no-color');
                        fillSwatch.style.backgroundColor = f;
                    }
                }
                const s = path.getAttribute('stroke');
                const sw = parseFloat(path.getAttribute('stroke-width')) || 0;
                if (strokeSwatch) {
                    if (!s || s === 'none' || s === 'transparent' || sw <= 0) {
                        strokeSwatch.classList.add('no-color');
                        strokeSwatch.style.backgroundColor = 'transparent';
                    } else {
                        strokeSwatch.classList.remove('no-color');
                        strokeSwatch.style.backgroundColor = s;
                    }
                }
            }
        }
    };

    /**
     * TEXT BOX MARGIN & INSET CONTROLS (v5.17.1)
     * Provides smaller, discrete drag handles to adjust text padding / insets in real time.
     */
    window.isTextBoxElement = function(el) {
        if (!el || !el.classList || !el.classList.contains('pub-element')) return false;
        if (el.classList.contains('wa-wrapper') || el.querySelector('.wa-wrapper') || el.querySelector('.wa-text') || el.querySelector('.beta-wa-img')) return false;
        if (el.querySelector('table')) return false;
        if (el.getAttribute('data-type') === 'smart-arrow' || el.querySelector('.smart-arrow-svg') || el.querySelector('.smart-arrow-baked-img')) return false;
        if (el.getAttribute('data-type') === 'progress-bar' || el.getAttribute('data-type') === 'chart') return false;
        if (el.getAttribute('data-type') === 'shape') return false;
        if (el.getAttribute('data-is-border') === 'true' || el.id === 'native-border-art-border') return false;
        if (el.getAttribute('data-type') === 'advertisement' || el.classList.contains('has-advertisement') || el.hasAttribute('data-ad-preset') || el.querySelector('.element-advertisement')) {
            return true;
        }
        return !!(el.querySelector('[contenteditable="true"]') || el.querySelector('.text-content') || el.getAttribute('data-type') === 'text');
    };

    window.getTextBoxPaddingTarget = function(el) {
        if (!el) return null;
        const editable = el.querySelector('[contenteditable="true"]');
        if (editable) return editable;
        const content = el.querySelector('.element-content');
        if (content) return content;
        return el;
    };

    window.getTextBoxPadding = function(el) {
        if (!el) return { top: 0, right: 0, bottom: 0, left: 0 };
        const isAd = el.getAttribute('data-type') === 'advertisement' || el.classList.contains('has-advertisement') || el.hasAttribute('data-ad-preset') || el.querySelector('.element-advertisement');
        if (isAd) {
            const offX = parseFloat(el.getAttribute('data-ad-offset-x')) || 0;
            const offY = parseFloat(el.getAttribute('data-ad-offset-y')) || 0;
            const elW = parseFloat(el.style.width) || el.offsetWidth || 180;
            const elH = parseFloat(el.style.height) || el.offsetHeight || 180;
            const basePadX = Math.round(elW * 0.15);
            const basePadY = Math.round(elH * 0.15);
            return {
                top: Math.max(5, Math.min(elH - 10, basePadY + offY)),
                bottom: Math.max(5, Math.min(elH - 10, basePadY - offY)),
                left: Math.max(5, Math.min(elW - 10, basePadX + offX)),
                right: Math.max(5, Math.min(elW - 10, basePadX - offX))
            };
        }
        const target = window.getTextBoxPaddingTarget(el);
        if (!target) return { top: 0, right: 0, bottom: 0, left: 0 };
        const style = target.style;
        const comp = window.getComputedStyle ? window.getComputedStyle(target) : {};
        const top = parseFloat(style.paddingTop) || parseFloat(comp.paddingTop) || 0;
        const right = parseFloat(style.paddingRight) || parseFloat(comp.paddingRight) || 0;
        const bottom = parseFloat(style.paddingBottom) || parseFloat(comp.paddingBottom) || 0;
        const left = parseFloat(style.paddingLeft) || parseFloat(comp.paddingLeft) || 0;
        return {
            top: Math.round(top),
            right: Math.round(right),
            bottom: Math.round(bottom),
            left: Math.round(left)
        };
    };

    window.getEditableTextHeight = function(target) {
        if (!target) return 16;
        try {
            const range = document.createRange();
            range.selectNodeContents(target);
            const rect = range.getBoundingClientRect();
            const zoom = (typeof state !== 'undefined' && state.zoom) ? state.zoom : 1;
            if (rect && rect.height > 0) {
                return Math.max(12, Math.round(rect.height / zoom));
            }
        } catch (e) {}
        if (target.firstElementChild && target.firstElementChild.offsetHeight > 0) {
            return target.firstElementChild.offsetHeight;
        }
        const fs = parseFloat(window.getComputedStyle(target).fontSize) || 16;
        const lh = parseFloat(window.getComputedStyle(target).lineHeight) || (fs * 1.25);
        return Math.round(lh);
    };

    window.updateTextMarginControlsPositions = function(overlay, el) {
        if (!overlay || !el) return;
        const container = overlay.querySelector('.text-margin-container');
        if (!container) return;
        const elW = parseFloat(el.style.width) || el.offsetWidth;
        const elH = parseFloat(el.style.height) || el.offsetHeight;
        const pad = window.getTextBoxPadding(el);

        const isAd = el && (el.getAttribute('data-type') === 'advertisement' || el.classList.contains('has-advertisement') || el.hasAttribute('data-ad-preset') || el.querySelector('.element-advertisement'));
        const guideBox = container.querySelector('.text-margin-guide-box');
        if (guideBox) {
            if (isAd) {
                guideBox.style.display = 'none';
            } else {
                guideBox.style.display = 'block';
                guideBox.style.left = Math.min(pad.left, elW) + 'px';
                guideBox.style.top = Math.min(pad.top, elH) + 'px';
                guideBox.style.width = Math.max(0, elW - pad.left - pad.right) + 'px';
                guideBox.style.height = Math.max(0, elH - pad.top - pad.bottom) + 'px';
            }
        }

        // Separate margin handles laterally from the 8 outer element resize handles (which sit at 50% midpoint).
        // By offsetting the margin handles by 22-28px, they never sit in the same place as outer handles even when margin is 0.
        const lateralOffset = Math.min(28, Math.max(16, elW * 0.16));
        const verticalOffset = Math.min(28, Math.max(16, elH * 0.16));

        // When margin is 0 or very small (<= 6px), clamp visual handle inward by 5px so it never overlaps the outer box border
        const hTop = container.querySelector('.tmh-top');
        if (hTop) {
            hTop.style.left = (elW / 2 + lateralOffset) + 'px';
            const vTop = (pad.top <= 6) ? Math.max(pad.top, 5) : pad.top;
            hTop.style.top = Math.max(0, Math.min(elH, vTop)) + 'px';
            hTop.classList.toggle('at-edge', pad.top <= 6);
        }
        const hBottom = container.querySelector('.tmh-bottom');
        if (hBottom) {
            hBottom.style.left = (elW / 2 + lateralOffset) + 'px';
            const vBottom = (pad.bottom <= 6) ? Math.max(pad.bottom, 5) : pad.bottom;
            hBottom.style.top = Math.max(0, Math.min(elH, elH - vBottom)) + 'px';
            hBottom.classList.toggle('at-edge', pad.bottom <= 6);
        }
        const hLeft = container.querySelector('.tmh-left');
        if (hLeft) {
            const vLeft = (pad.left <= 6) ? Math.max(pad.left, 5) : pad.left;
            hLeft.style.left = Math.max(0, Math.min(elW, vLeft)) + 'px';
            hLeft.style.top = (elH / 2 + verticalOffset) + 'px';
            hLeft.classList.toggle('at-edge', pad.left <= 6);
        }
        const hRight = container.querySelector('.tmh-right');
        if (hRight) {
            const vRight = (pad.right <= 6) ? Math.max(pad.right, 5) : pad.right;
            hRight.style.left = Math.max(0, Math.min(elW, elW - vRight)) + 'px';
            hRight.style.top = (elH / 2 + verticalOffset) + 'px';
            hRight.classList.toggle('at-edge', pad.right <= 6);
        }

        if (isAd) {
            if (hTop) hTop.title = 'Drag to adjust vertical text position inside badge (Double-click to center)';
            if (hBottom) hBottom.title = 'Drag to adjust vertical text position inside badge (Double-click to center)';
            if (hLeft) hLeft.title = 'Drag to adjust horizontal text position inside badge (Double-click to center)';
            if (hRight) hRight.title = 'Drag to adjust horizontal text position inside badge (Double-click to center)';
        }
    };

    window.showTextMarginBadge = function(handle, el, dir, val) {
        if (!handle || !el) return;
        const overlay = handle.closest('.selected-overlay');
        if (!overlay) return;
        let badge = overlay.querySelector('.text-margin-badge');
        if (!badge) {
            badge = document.createElement('div');
            badge.className = 'text-margin-badge';
            const container = overlay.querySelector('.text-margin-container') || overlay;
            container.appendChild(badge);
        }
        badge.style.display = 'block';
        window.updateTextMarginBadge(el, dir, val, false, false);
    };

    window.updateTextMarginBadge = function(el, dir, val, isCentered, isAlt) {
        const overlay = document.querySelector('.selected-overlay');
        if (!overlay) return;
        const badge = overlay.querySelector('.text-margin-badge');
        const container = overlay.querySelector('.text-margin-container');
        if (!badge || !container) return;

        const isAd = el && (el.getAttribute('data-type') === 'advertisement' || el.classList.contains('has-advertisement') || el.hasAttribute('data-ad-preset') || el.querySelector('.element-advertisement'));
        let label;
        if (isAd) {
            if (dir === 'top' || dir === 'bottom') {
                label = `↕ Text Y: ${val > 0 ? '+' : ''}${val}px`;
            } else {
                label = `↔ Text X: ${val > 0 ? '+' : ''}${val}px`;
            }
        } else {
            const dirName = dir.charAt(0).toUpperCase() + dir.slice(1);
            label = `${dirName}: ${val}px`;
            if (isCentered) {
                label += ' (Centered)';
            } else if (isAlt) {
                label += ' (Symmetrical)';
            }
        }
        badge.innerText = label;

        const handle = container.querySelector(`.tmh-${dir}`);
        if (handle) {
            const hLeft = parseFloat(handle.style.left) || 0;
            const hTop = parseFloat(handle.style.top) || 0;
            badge.style.left = hLeft + 'px';
            badge.style.top = (hTop - 6) + 'px';
        }
    };

    window.renderTextMarginControls = function(overlay, el) {
        if (!overlay || !el) return;
        if (!window.isTextBoxElement(el)) {
            const oldCont = overlay.querySelector('.text-margin-container');
            if (oldCont) oldCont.remove();
            return;
        }

        let container = overlay.querySelector('.text-margin-container');
        if (!container) {
            const tr = (s) => (typeof window.t === 'function' ? window.t(s) : s);
            const escTm = (s) => String(s || '').replace(/"/g, '&quot;');
            container = document.createElement('div');
            container.className = 'text-margin-container';
            container.innerHTML = `
                <div class="text-margin-guide-box"></div>
                <div class="text-margin-handle tmh-top" data-margin-dir="top" title="${escTm(tr('Drag to adjust top text margin (Double-click to center vertically, Alt+Drag for symmetrical)'))}"></div>
                <div class="text-margin-handle tmh-bottom" data-margin-dir="bottom" title="${escTm(tr('Drag to adjust bottom text margin (Alt+Drag for symmetrical)'))}"></div>
                <div class="text-margin-handle tmh-left" data-margin-dir="left" title="${escTm(tr('Drag to adjust left text margin (Alt+Drag for symmetrical)'))}"></div>
                <div class="text-margin-handle tmh-right" data-margin-dir="right" title="${escTm(tr('Drag to adjust right text margin (Alt+Drag for symmetrical)'))}"></div>
                <div class="text-margin-badge"></div>
            `;
            overlay.appendChild(container);

            // Stable hover tracking between el and overlay to completely eliminate flickering
            if (!container._hoverBound) {
                container._hoverBound = true;
                const setHover = (val) => {
                    overlay.classList.toggle('is-hovered', val);
                    container.classList.toggle('is-hovered', val);
                };
                el.addEventListener('mouseenter', () => setHover(true));
                el.addEventListener('mouseleave', (e) => {
                    if (!overlay.contains(e.relatedTarget)) {
                        setHover(false);
                    }
                });
                overlay.addEventListener('mouseenter', () => setHover(true));
                overlay.addEventListener('mouseleave', (e) => {
                    if (!el.contains(e.relatedTarget)) {
                        setHover(false);
                    }
                });
            }

            const hTop = container.querySelector('.tmh-top');
            const hBottom = container.querySelector('.tmh-bottom');
            const hLeft = container.querySelector('.tmh-left');
            const hRight = container.querySelector('.tmh-right');

            const isAd = el && (el.getAttribute('data-type') === 'advertisement' || el.classList.contains('has-advertisement') || el.hasAttribute('data-ad-preset') || el.querySelector('.element-advertisement'));

            const autoCenterVertical = (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (isAd) {
                    const content = el.querySelector('.element-content');
                    if (content) content.style.padding = '';
                    el.style.padding = '';
                    el.setAttribute('data-ad-offset-y', '0');
                    if (window.AdvertisementEngine) {
                        window.AdvertisementEngine.updateAdvertisement(el, { offsetY: 0 });
                    }
                    window.updateTextMarginControlsPositions(overlay, el);
                    window.showTextMarginBadge(hTop, el, 'top', 0);
                    window.updateTextMarginBadge(el, 'top', 0, true, false);
                    setTimeout(() => {
                        const b = overlay.querySelector('.text-margin-badge');
                        if (b) b.style.display = 'none';
                    }, 1200);
                    if (typeof pushHistory === 'function') pushHistory();
                    if (typeof updateThumbnails === 'function') updateThumbnails();
                    return;
                }
                const target = window.getTextBoxPaddingTarget(el);
                if (!target) return;
                const elH = parseFloat(el.style.height) || el.offsetHeight;
                
                target.style.boxSizing = 'border-box';
                target.style.height = '100%';
                const textH = (typeof window.getEditableTextHeight === 'function') ? window.getEditableTextHeight(target) : 24;
                const centerPad = Math.max(0, Math.round((elH - textH) / 2));
                
                target.style.paddingTop = centerPad + 'px';
                target.style.paddingBottom = centerPad + 'px';
                window.updateTextMarginControlsPositions(overlay, el);
                window.showTextMarginBadge(hTop, el, 'top', centerPad);
                window.updateTextMarginBadge(el, 'top', centerPad, true, false);
                setTimeout(() => {
                    const b = overlay.querySelector('.text-margin-badge');
                    if (b) b.style.display = 'none';
                }, 1200);

                if (typeof pushHistory === 'function') pushHistory();
                if (typeof updateThumbnails === 'function') updateThumbnails();
            };

            const autoCenterHorizontal = (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (isAd) {
                    const content = el.querySelector('.element-content');
                    if (content) content.style.padding = '';
                    el.style.padding = '';
                    el.setAttribute('data-ad-offset-x', '0');
                    if (window.AdvertisementEngine) {
                        window.AdvertisementEngine.updateAdvertisement(el, { offsetX: 0 });
                    }
                    window.updateTextMarginControlsPositions(overlay, el);
                    window.showTextMarginBadge(hLeft, el, 'left', 0);
                    window.updateTextMarginBadge(el, 'left', 0, true, false);
                    setTimeout(() => {
                        const b = overlay.querySelector('.text-margin-badge');
                        if (b) b.style.display = 'none';
                    }, 1200);
                    if (typeof pushHistory === 'function') pushHistory();
                    if (typeof updateThumbnails === 'function') updateThumbnails();
                    return;
                }
            };

            if (hTop) hTop.addEventListener('dblclick', autoCenterVertical);
            if (hBottom) hBottom.addEventListener('dblclick', autoCenterVertical);
            if (hLeft) hLeft.addEventListener('dblclick', autoCenterHorizontal);
            if (hRight) hRight.addEventListener('dblclick', autoCenterHorizontal);
        }

        window.updateTextMarginControlsPositions(overlay, el);
    };

    /**
     * Render Floating Micro-Action Pill (Clone & Delete) on Selected Element Overlay.
     */
    window.toggleElementLock = function(targetEl) {
        const isGroupOverlayTarget = !targetEl || targetEl.id === 'group-selection-overlay' || (targetEl.classList && targetEl.classList.contains('group-selection-overlay'));
        let targets = [];
        if (isGroupOverlayTarget) {
            if (state.multiSelected && state.multiSelected.length > 0) {
                targets = state.multiSelected.slice();
            } else if (state.selectedEl) {
                targets = [state.selectedEl];
            }
        } else {
            targets = [targetEl];
            if (state.multiSelected && state.multiSelected.length > 0 && state.multiSelected.includes(targetEl)) {
                targets = state.multiSelected.slice();
            }
        }
        targets = targets.filter(m => m && m.nodeType === 1 && m.id !== 'group-selection-overlay');
        if (targets.length === 0) return;

        const allCurrentlyLocked = targets.every(m => m.getAttribute('data-locked') === 'true');
        const willBeLocked = !allCurrentlyLocked;

        targets.forEach(m => {
            if (willBeLocked) {
                m.setAttribute('data-locked', 'true');
                m.classList.add('is-locked');
                m.style.cursor = 'default';
            } else {
                m.removeAttribute('data-locked');
                m.classList.remove('is-locked');
            }
        });

        const overlay = document.querySelector('.selected-overlay');
        if (overlay && overlay._boundEl === targetEl && targetEl && targetEl.id !== 'group-selection-overlay') {
            overlay.classList.toggle('is-locked', willBeLocked);
            if (typeof window.renderElementQuickActions === 'function') {
                window.renderElementQuickActions(overlay, targetEl);
            }
        }

        if (typeof window.renderSelectionOverlays === 'function') {
            window.renderSelectionOverlays();
        }

        if (typeof pushHistory === 'function') {
            pushHistory(true);
        }
    };

    window.syncAspectLockUI = function(el) {
        const target = el || ((typeof state !== 'undefined') ? state.selectedEl : null);
        const tr = (s) => (typeof window.t === 'function' ? window.t(s) : s);
        const isLocked = target
            ? (typeof window.isElementAspectLocked === 'function'
                ? window.isElementAspectLocked(target)
                : (target.getAttribute('data-aspect-lock') !== 'false' && target.getAttribute('data-lock-aspect') !== 'false'))
            : false;

        const tooltip = isLocked
            ? tr('Aspect Ratio Locked (click to unlock, or hold Shift while dragging)')
            : tr('Aspect Ratio Unlocked (click to lock, or hold Shift while dragging)');

        const overlayContainer = document.getElementById('selection-overlay-container');
        if (overlayContainer) {
            overlayContainer.querySelectorAll('.quick-action-aspect-lock').forEach(btn => {
                btn.classList.toggle('is-locked', isLocked);
                btn.setAttribute('title', tooltip);
                btn.setAttribute('aria-label', tooltip);
                btn.setAttribute('aria-pressed', isLocked ? 'true' : 'false');
                const icon = btn.querySelector('i');
                if (icon) {
                    icon.className = isLocked ? 'fa-solid fa-link' : 'fa-solid fa-link-slash';
                }
            });
        }

        const fpToggle = document.getElementById('fp-lock-aspect-ratio');
        if (fpToggle) {
            fpToggle.checked = isLocked;
            fpToggle.disabled = !target;
        }
    };

    window.renderElementQuickActions = function(overlay, el) {
        if (!overlay || !el) return;

        const oldPill = overlay.querySelector('.element-quick-actions');
        if (oldPill) oldPill.remove();

        const tr = (s, params, fallback) => (typeof window.t === 'function' ? window.t(s, params, fallback) : (fallback !== undefined ? fallback : s));
        const escAttrQa = (s) => String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;');
        const isGroupOverlay = overlay.classList.contains('group-selection-overlay') || el.id === 'group-selection-overlay';
        const multiTargets = (isGroupOverlay && Array.isArray(state.multiSelected) && state.multiSelected.length > 0)
            ? state.multiSelected
            : [el];
        const isLocked = multiTargets.every(m => m && m.getAttribute && m.getAttribute('data-locked') === 'true');
        const isTextBox = !isGroupOverlay && !!(el.querySelector('[contenteditable="true"], .text-content') || el.getAttribute('data-type') === 'text');
        const lockTooltip = escAttrQa(tr(isLocked ? (isGroupOverlay ? 'Unlock Selection' : 'Unlock Object') : (isGroupOverlay ? 'Lock Selection' : 'Lock in Place')));
        const cloneTooltip = escAttrQa(tr(isGroupOverlay ? 'Duplicate Selection (Ctrl+D)' : (isTextBox ? 'Clone Text Box (Ctrl+D)' : 'Duplicate Element (Ctrl+D)')));
        const deleteTooltip = escAttrQa(tr(isGroupOverlay ? 'Delete Selection (Del)' : (isTextBox ? 'Delete Text Box (Del)' : 'Delete Element (Del)')));

        let groupBtnHtml = '';
        if (isGroupOverlay && typeof window.getSelectionGroupState === 'function') {
            const gs = window.getSelectionGroupState(multiTargets);
            const showUngroup = !!(gs.isSingleGroup || (gs.canUngroup && !gs.canGroup));
            const groupIcon = showUngroup ? 'fa-object-ungroup' : 'fa-object-group';
            const groupTooltip = escAttrQa(tr(showUngroup ? 'Ungroup Objects (Ctrl+Shift+G)' : 'Group Objects (Ctrl+Shift+G)'));
            groupBtnHtml = `
                <button type="button" class="quick-action-btn quick-action-group" title="${groupTooltip}" aria-label="${groupTooltip}">
                    <i class="fas ${groupIcon}"></i>
                </button>
                <div class="quick-action-divider"></div>
            `;
        }

        const isStandaloneImage = !isGroupOverlay && (
            (typeof window.shouldShowImageFitQuickAction === 'function')
                ? window.shouldShowImageFitQuickAction(el)
                : (el.getAttribute('data-type') === 'image'
                    && el.getAttribute('data-type') !== 'emoji'
                    && el.getAttribute('data-is-placeholder') !== 'true'
                    && !!(el.querySelector('.element-content img') || el.querySelector('img')))
        );
        let fitBtnHtml = '';
        if (isStandaloneImage) {
            const fitMode = (typeof window.getImageFitMode === 'function') ? window.getImageFitMode(el) : 'stretch';
            const rawFitLabel = fitMode === 'cover' ? 'Fill' : (fitMode === 'contain' ? 'Fit' : 'Stretch');
            const fitLabel = tr(rawFitLabel);
            const fitTooltip = escAttrQa(tr('Image Fit: {0} (click to cycle Fill / Fit / Stretch)', [fitLabel], `Image Fit: ${fitLabel} (click to cycle Fill / Fit / Stretch)`));
            fitBtnHtml = `
                <button type="button" class="quick-action-btn quick-action-fit no-print" data-fit-mode="${fitMode}" title="${fitTooltip}" aria-label="${fitTooltip}">${escAttrQa(fitLabel)}</button>
                <div class="quick-action-divider"></div>
            `;
        }

        let aspectBtnHtml = '';
        let wrapBtnHtml = '';
        if (!isGroupOverlay) {
            const isAspectLocked = (typeof window.isElementAspectLocked === 'function')
                ? window.isElementAspectLocked(el)
                : (el.getAttribute('data-aspect-lock') !== 'false' && el.getAttribute('data-lock-aspect') !== 'false');
            const aspectTooltip = (isAspectLocked
                ? tr('Aspect Ratio Locked (click to unlock, or hold Shift while dragging)')
                : tr('Aspect Ratio Unlocked (click to lock, or hold Shift while dragging)')
            ).replace(/"/g, '&quot;');
            aspectBtnHtml = `
                <button type="button" class="quick-action-btn quick-action-aspect-lock ${isAspectLocked ? 'is-locked' : ''}" title="${aspectTooltip}" aria-label="${aspectTooltip}" aria-pressed="${isAspectLocked ? 'true' : 'false'}">
                    <i class="fa-solid ${isAspectLocked ? 'fa-link' : 'fa-link-slash'}"></i>
                </button>
                <div class="quick-action-divider"></div>
            `;

            const wrapCfg = (window.TextWrapEngine && typeof window.TextWrapEngine.getWrapConfig === 'function')
                ? window.TextWrapEngine.getWrapConfig(el)
                : { mode: el.getAttribute('data-wrap-around') === 'true' ? 'square' : 'none' };
            const isWrapping = Boolean(wrapCfg && wrapCfg.mode !== 'none');
            const wrapModeLabels = { none: 'None', square: 'Square', tight: 'Tight', through: 'Through', 'top-bottom': 'Top and Bottom' };
            const wrapTooltip = (`${tr('Wrap Text')}: ${tr(wrapModeLabels[wrapCfg.mode] || 'None')}`).replace(/"/g, '&quot;');
            wrapBtnHtml = `
                <button type="button" class="quick-action-btn quick-action-wrap-text ${isWrapping ? 'is-active' : ''}" title="${wrapTooltip}" aria-label="${wrapTooltip}" aria-pressed="${isWrapping ? 'true' : 'false'}">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <line x1="3" y1="5" x2="21" y2="5"></line>
                        <line x1="3" y1="10" x2="7.5" y2="10"></line>
                        <line x1="16.5" y1="10" x2="21" y2="10"></line>
                        <line x1="3" y1="14.5" x2="7.5" y2="14.5"></line>
                        <line x1="16.5" y1="14.5" x2="21" y2="14.5"></line>
                        <line x1="3" y1="19" x2="21" y2="19"></line>
                        <rect x="9.5" y="9" width="5" height="6" rx="0.8" fill="currentColor"></rect>
                    </svg>
                </button>
                <div class="quick-action-divider"></div>
            `;
        }

        const pill = document.createElement('div');
        pill.className = 'element-quick-actions';
        pill.setAttribute('role', 'toolbar');
        pill.setAttribute('aria-label', 'Element Quick Actions');

        pill.innerHTML = `
            ${groupBtnHtml}
            ${fitBtnHtml}
            ${aspectBtnHtml}
            ${wrapBtnHtml}
            <button type="button" class="quick-action-btn quick-action-lock ${isLocked ? 'is-locked' : ''}" title="${lockTooltip}" aria-label="${lockTooltip}">
                <i class="fas ${isLocked ? 'fa-lock' : 'fa-lock-open'}"></i>
            </button>
            <div class="quick-action-divider"></div>
            <button type="button" class="quick-action-btn quick-action-clone" title="${cloneTooltip}" aria-label="${cloneTooltip}">
                <i class="fas fa-clone"></i>
            </button>
            <div class="quick-action-divider"></div>
            <button type="button" class="quick-action-btn quick-action-delete" title="${deleteTooltip}" aria-label="${deleteTooltip}">
                <i class="fas fa-trash-alt"></i>
            </button>
        `;

        // Prevent pill pointer/mouse events from bubbling into #paper or window.handleMouseUp
        // so the overlay is never torn down between mousedown and click.
        pill.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            e.stopPropagation();
        });
        pill.addEventListener('mousedown', (e) => {
            e.preventDefault();
            e.stopPropagation();
        });
        pill.addEventListener('pointerup', (e) => {
            if (typeof state !== 'undefined' && state && state.dragMode) return;
            e.stopPropagation();
        });
        pill.addEventListener('mouseup', (e) => {
            if (typeof state !== 'undefined' && state && state.dragMode) return;
            e.stopPropagation();
        });

        const groupBtn = pill.querySelector('.quick-action-group');
        if (groupBtn) {
            groupBtn.addEventListener('mousedown', (e) => {
                e.preventDefault();
                e.stopPropagation();
            });
            groupBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (typeof window.toggleGroup === 'function') {
                    window.toggleGroup();
                }
            });
        }

        const fitBtn = pill.querySelector('.quick-action-fit');
        if (fitBtn) {
            fitBtn.addEventListener('mousedown', (e) => {
                e.preventDefault();
                e.stopPropagation();
            });
            fitBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (typeof window.cycleImageFitMode === 'function') {
                    window.cycleImageFitMode(el);
                }
            });
        }

        const aspectLockBtn = pill.querySelector('.quick-action-aspect-lock');
        if (aspectLockBtn) {
            aspectLockBtn.addEventListener('mousedown', (e) => {
                e.preventDefault();
                e.stopPropagation();
            });
            aspectLockBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!el) return;
                if (typeof state !== 'undefined' && state.selectedEl !== el && typeof window.selectElement === 'function') {
                    window.selectElement(el, { allowGroupSubselect: true });
                }
                const currentlyLocked = (typeof window.isElementAspectLocked === 'function')
                    ? window.isElementAspectLocked(el)
                    : (el.getAttribute('data-aspect-lock') !== 'false' && el.getAttribute('data-lock-aspect') !== 'false');
                const nextLocked = !currentlyLocked;
                if (window.DimensionControlService && typeof window.DimensionControlService.toggleAspectLock === 'function') {
                    window.DimensionControlService.toggleAspectLock(nextLocked);
                } else if (typeof ContextRibbonActions !== 'undefined' && typeof ContextRibbonActions.toggleAspectLock === 'function') {
                    ContextRibbonActions.toggleAspectLock(nextLocked);
                }
            });
        }

        const wrapTextBtn = pill.querySelector('.quick-action-wrap-text');
        if (wrapTextBtn) {
            wrapTextBtn.addEventListener('mousedown', (e) => {
                e.preventDefault();
                e.stopPropagation();
            });
            wrapTextBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!el) return;
                if (typeof state !== 'undefined' && state.selectedEl !== el && typeof window.selectElement === 'function') {
                    window.selectElement(el, { allowGroupSubselect: true });
                }
                if (window.TextWrapEngine && typeof window.TextWrapEngine.toggleMenu === 'function') {
                    window.TextWrapEngine.toggleMenu(wrapTextBtn);
                }
            });
        }

        const lockBtn = pill.querySelector('.quick-action-lock');
        if (lockBtn) {
            lockBtn.addEventListener('mousedown', (e) => {
                e.preventDefault();
                e.stopPropagation();
            });
            lockBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (typeof window.toggleElementLock === 'function') {
                    window.toggleElementLock(isGroupOverlay ? null : el);
                }
            });
        }

        const cloneBtn = pill.querySelector('.quick-action-clone');
        if (cloneBtn) {
            cloneBtn.addEventListener('mousedown', (e) => {
                e.preventDefault();
                e.stopPropagation();
            });
            cloneBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (typeof window.duplicateSelected === 'function') {
                    window.duplicateSelected();
                } else if (typeof duplicateSelected === 'function') {
                    duplicateSelected();
                }
            });
        }

        const deleteBtn = pill.querySelector('.quick-action-delete');
        if (deleteBtn) {
            deleteBtn.addEventListener('mousedown', (e) => {
                e.preventDefault();
                e.stopPropagation();
            });
            deleteBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (typeof window.deleteSelected === 'function') {
                    window.deleteSelected();
                } else if (typeof deleteSelected === 'function') {
                    deleteSelected();
                }
            });
        }

        overlay.appendChild(pill);

        if (typeof window.updateQuickActionsPosition === 'function') {
            window.updateQuickActionsPosition(pill, el);
        }
    };

    window.updateQuickActionsPosition = function(pill, el) {
        if (!pill || !el) return;
        const zoom = (typeof state !== 'undefined' && parseFloat(state.zoom)) || 0.6;
        const topVal = parseFloat(el.style.top) || el.offsetTop || 0;
        const elW = parseFloat(el.style.width) || el.offsetWidth || 100;
        const elH = parseFloat(el.style.height) || el.offsetHeight || 100;
        const paper = document.getElementById('paper');
        const paperH = paper ? (parseFloat(paper.style.height) || 1123) : 1123;
        const clearance = 12;

        // Measure actual rendered pill width in screen pixels (pill uses inverse-zoom scaling so offsetWidth == screen px)
        let pillScreenW = pill.offsetWidth || 0;
        if (pillScreenW <= 0) {
            const btnCount = pill.querySelectorAll('.quick-action-btn').length || 3;
            const hasFit = !!pill.querySelector('.quick-action-fit');
            pillScreenW = (btnCount * 29) + (hasFit ? 28 : 0) + 14;
        }
        // Center .rotate-handle is 13px wide (6.5px half-width); 22px past 50% keeps ~15.5px visible gap
        const rotateCenterClearancePx = 22;
        const minScreenWForRightAlign = (pillScreenW + rotateCenterClearancePx) * 2;

        pill.classList.remove('flip-bottom', 'inside-top', 'offset-from-rotate');
        if (topVal < clearance) {
            if (topVal + elH + (36 / zoom) > paperH) {
                pill.classList.add('inside-top');
            } else {
                pill.classList.add('flip-bottom');
            }
        } else if ((elW * zoom) < minScreenWForRightAlign) {
            pill.classList.add('offset-from-rotate');
        }
    };

    window.ensureColorStylePillStyles = function() {
        if (document.getElementById('op-floating-pill-styles')) return;
        const style = document.createElement('style');
        style.id = 'op-floating-pill-styles';
        style.textContent = `
            .selected-overlay .op-floating-css-color-pill,
            #op-floating-css-color-pill,
            .op-floating-css-color-pill {
                transform-origin: 0% 0% !important;
                transform: scale(var(--ui-inv-zoom, 1)) translateY(calc(-100% - 6px)) !important;
            }
            .selected-overlay .op-floating-css-color-pill:hover,
            #op-floating-css-color-pill:hover,
            .op-floating-css-color-pill:hover {
                transform: scale(var(--ui-inv-zoom, 1)) translateY(calc(-100% - 8px)) !important;
            }
            .selected-overlay.is-transforming .op-floating-css-color-pill,
            body.is-dragging-element .op-floating-css-color-pill,
            body.is-dragging-element #op-floating-css-color-pill,
            .selected-overlay.is-transforming ~ #op-floating-css-color-pill,
            body.is-transforming #op-floating-css-color-pill,
            body.is-transforming .op-floating-css-color-pill {
                transform: scale(var(--ui-inv-zoom, 1)) translateY(calc(-100% - 4px)) scale(0.92) !important;
            }
            .selected-overlay .op-floating-css-color-pill.offset-from-rotate,
            #op-floating-css-color-pill.offset-from-rotate,
            .op-floating-css-color-pill.offset-from-rotate {
                left: auto !important;
                right: 50% !important;
                transform-origin: 100% 0% !important;
                transform: scale(var(--ui-inv-zoom, 1)) translate(-20px, calc(-100% - 6px)) !important;
            }
            .selected-overlay .op-floating-css-color-pill.offset-from-rotate:hover,
            #op-floating-css-color-pill.offset-from-rotate:hover,
            .op-floating-css-color-pill.offset-from-rotate:hover {
                transform: scale(var(--ui-inv-zoom, 1)) translate(-20px, calc(-100% - 8px)) !important;
            }
            .selected-overlay.is-transforming .op-floating-css-color-pill.offset-from-rotate,
            body.is-dragging-element .op-floating-css-color-pill.offset-from-rotate {
                transform: scale(var(--ui-inv-zoom, 1)) translate(-20px, calc(-100% - 4px)) scale(0.92) !important;
            }
            .selected-overlay .op-floating-css-color-pill.flip-bottom,
            #op-floating-css-color-pill.flip-bottom,
            .op-floating-css-color-pill.flip-bottom {
                top: auto !important;
                bottom: 0 !important;
                left: 0 !important;
                right: auto !important;
                transform-origin: 0% 100% !important;
                transform: scale(var(--ui-inv-zoom, 1)) translateY(calc(100% + 6px)) !important;
            }
            .selected-overlay .op-floating-css-color-pill.flip-bottom:hover,
            #op-floating-css-color-pill.flip-bottom:hover,
            .op-floating-css-color-pill.flip-bottom:hover {
                transform: scale(var(--ui-inv-zoom, 1)) translateY(calc(100% + 8px)) !important;
            }
            .selected-overlay.is-transforming .op-floating-css-color-pill.flip-bottom,
            body.is-dragging-element .op-floating-css-color-pill.flip-bottom {
                transform: scale(var(--ui-inv-zoom, 1)) translateY(calc(100% + 4px)) scale(0.92) !important;
            }
            .op-floating-css-color-pill.is-compact {
                padding: 2px 5px !important;
                gap: 3px !important;
                min-width: 65px !important;
                width: auto !important;
                display: inline-flex !important;
                align-items: center !important;
                justify-content: center !important;
                box-sizing: border-box !important;
            }
            .op-floating-css-color-pill.is-compact .cs-floating-pill-swatch.single-swatch,
            .op-floating-css-color-pill.is-compact .cs-floating-pill-swatch:first-child:nth-last-child(3),
            .op-floating-css-color-pill.is-compact.has-single-swatch .cs-floating-pill-swatch {
                margin: 0 5px !important;
                flex-shrink: 0 !important;
            }
            .op-floating-css-color-pill.is-compact .cs-floating-pill-swatch:not(.single-swatch):not(:first-child:nth-last-child(3)) {
                margin: 0 1px !important;
                flex-shrink: 0 !important;
            }
            .op-floating-css-color-pill.is-compact .cs-floating-pill-divider {
                width: 1px !important;
                height: 14px !important;
                margin: 0 1px !important;
                flex-shrink: 0 !important;
            }
            .op-floating-css-color-pill.is-compact .cs-floating-pill-btn {
                width: 24px !important;
                height: 24px !important;
                min-width: 24px !important;
                padding: 0 !important;
                margin: 0 !important;
                display: inline-flex !important;
                align-items: center !important;
                justify-content: center !important;
                flex-shrink: 0 !important;
            }
            .op-floating-css-color-pill.is-compact .cs-floating-pill-btn-label {
                display: none !important;
            }
        `;
        document.head.appendChild(style);
    };

    window.updateColorStylePillPosition = function(pill, el) {
        if (!pill || !el) return;
        if (typeof window.shouldSuppressFloatingCssColorPill === 'function' && window.shouldSuppressFloatingCssColorPill(el)) {
            if (pill.parentNode) pill.parentNode.removeChild(pill);
            return;
        }
        if (typeof window.ensureColorStylePillStyles === 'function') window.ensureColorStylePillStyles();
        pill.style.display = '';
        const zoom = (typeof state !== 'undefined' && parseFloat(state.zoom)) || 0.6;
        const topVal = parseFloat(el.style.top) || el.offsetTop || 0;
        const elW = parseFloat(el.style.width) || el.offsetWidth || 100;
        const elH = parseFloat(el.style.height) || el.offsetHeight || 100;
        const paper = document.getElementById('paper');
        const paperH = paper ? (parseFloat(paper.style.height) || 1123) : 1123;
        const clearance = 12;

        // Visual screen width drives compact vs expanded mode:
        // When screen width is >= 240px (either by resizing box wider OR by zooming in),
        // there is plenty of room on screen, so reveal the full "Colors & Style" label!
        // When screen width is < 240px, condense to compact swatches + icon (matching quick actions width).
        const isCompact = (elW * zoom) < 240;
        pill.classList.toggle('is-compact', isCompact);

        const csPillScreenW = pill.offsetWidth || (isCompact ? 80 : 175);
        const minScreenWForLeftAlign = (csPillScreenW + 20) * 2;

        pill.classList.remove('flip-bottom', 'inside-top', 'offset-from-rotate');
        if (topVal < clearance) {
            if (topVal + elH + (36 / zoom) > paperH) {
                pill.classList.add('inside-top');
            } else {
                pill.classList.add('flip-bottom');
            }
        } else if (elW * zoom < 105) {
            // When zoomed out a lot or element is tiny on screen (< 105px), flip Colors & Style to bottom
            // so Clone & Delete and Colors & Style NEVER overlap!
            pill.classList.add('flip-bottom');
        } else if ((elW * zoom) < minScreenWForLeftAlign) {
            pill.classList.add('offset-from-rotate');
        }
    };

    /**
     * Render Floating Emoji Skin Tone Actions Toolbar on Selected Element Overlay.
     */
    window.renderEmojiSkinToneActions = function(overlay, el) {
        if (!overlay || !el) return;

        const oldPill = overlay.querySelector('.emoji-skin-tone-actions');
        if (oldPill) oldPill.remove();

        if (typeof window.ensureEmojiAttributes === 'function') {
            window.ensureEmojiAttributes(el);
        }

        const baseHex = el.getAttribute('data-base-hex');
        const supports = el.getAttribute('data-supports-skin-tone') === 'true' ||
                         (window.emojiSupportsSkinTone && window.emojiSupportsSkinTone(baseHex));
        if (!supports) return;

        const currentTone = el.getAttribute('data-skin-tone') || 'default';
        const pill = document.createElement('div');
        pill.className = 'emoji-skin-tone-actions';
        pill.setAttribute('role', 'toolbar');
        pill.setAttribute('aria-label', 'Emoji Skin Tone');

        const tones = window.SKIN_TONES || [
            { id: 'default', name: 'Default', hex: '', color: '#ffdc5d', border: '#e6c547' },
            { id: 'light', name: 'Light', hex: '1f3fb', color: '#fadcbc', border: '#e2c5a4' },
            { id: 'medium-light', name: 'Medium-Light', hex: '1f3fc', color: '#e0bb95', border: '#c7a37e' },
            { id: 'medium', name: 'Medium', hex: '1f3fd', color: '#bf8f68', border: '#a57953' },
            { id: 'medium-dark', name: 'Medium-Dark', hex: '1f3fe', color: '#9b643d', border: '#83522f' },
            { id: 'dark', name: 'Dark', hex: '1f3ff', color: '#594539', border: '#45342a' }
        ];

        let buttonsHtml = '';
        tones.forEach((tone, idx) => {
            if (idx === 1) {
                buttonsHtml += '<div class="quick-action-divider"></div>';
            }
            const isActive = tone.id === currentTone;
            buttonsHtml += `
                <button type="button" class="skin-tone-swatch tone-${tone.id}${isActive ? ' active' : ''}" 
                        data-tone="${tone.id}" 
                        title="${tone.name} skin tone" 
                        aria-label="${tone.name} skin tone" 
                        aria-pressed="${isActive ? 'true' : 'false'}">
                    <span class="swatch-color" style="background-color: ${tone.color}; border: 1px solid ${tone.border};"></span>
                </button>
            `;
        });

        pill.innerHTML = buttonsHtml;

        pill.querySelectorAll('.skin-tone-swatch').forEach(btn => {
            btn.addEventListener('mousedown', (e) => {
                e.preventDefault();
                e.stopPropagation();
            });
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const toneId = btn.getAttribute('data-tone');
                if (typeof window.setEmojiSkinTone === 'function') {
                    window.setEmojiSkinTone(el, toneId);
                }
            });
        });

        if (typeof window.updateEmojiSkinTonePosition === 'function') {
            window.updateEmojiSkinTonePosition(pill, el);
        }

        overlay.appendChild(pill);
    };

    window.updateEmojiSkinTonePosition = function(pill, el) {
        if (!pill || !el) return;
        const zoom = (typeof state !== 'undefined' && parseFloat(state.zoom)) || 0.6;
        const topVal = parseFloat(el.style.top) || el.offsetTop || 0;
        const elH = parseFloat(el.style.height) || el.offsetHeight || 100;
        const paper = document.getElementById('paper');
        const paperH = paper ? (parseFloat(paper.style.height) || 1123) : 1123;

        pill.classList.remove('inside-bottom');
        if (topVal + elH + (42 / zoom) > paperH) {
            pill.classList.add('inside-bottom');
        }
    };

    window.addEventListener('mouseup', () => {
        document.querySelectorAll('.selected-overlay.is-transforming').forEach(o => o.classList.remove('is-transforming'));
        document.body.classList.remove('is-dragging-element');
    });

    // Polling fallback to catch selection changes across the app
    setTimeout(() => {
        let lastSelected = null;
        let lastMultiCount = 0;
        setInterval(() => {
            const currentMultiCount = state.multiSelected ? state.multiSelected.length : 0;
            if (state.selectedEl !== lastSelected || currentMultiCount !== lastMultiCount) {
                lastSelected = state.selectedEl;
                lastMultiCount = currentMultiCount;
                window.updateSelectionObserver();
            }
        }, 100);
    }, 1500);

})();


(function upgradeSaveSystem() {
    
window.updateProtectionIndicator = function() {
    const indicator = document.getElementById('protected-indicator');
    if (indicator) {
        indicator.style.display = state.documentPassword ? 'inline-flex' : 'none';
    }
};

window.showProtectDocumentModal = function() {
    const isProtected = !!state.documentPassword;
    const descHtml = isProtected
        ? `<p style="margin-bottom: 15px; font-size: 14px; color: #444;">This document is currently <strong>protected</strong>. Enter a new password to change it, or clear the boxes to remove protection.</p>`
        : `<p style="margin-bottom: 15px; font-size: 14px; color: #444;">Enter a password to encrypt this document. The file will be locked with AES-GCM encryption upon saving.</p>`;
    const html = `
        <div style="padding: 10px; display: flex; align-items: flex-start; gap: 20px;">
            <i class="fas fa-key" style="font-size: 48px; color: var(--ui-theme-color); margin-top: 10px;"></i>
            <div style="flex-grow: 1;">
                ${descHtml}
                <div style="margin-bottom: 15px;">
                    <label style="display:block; font-size:14px; font-weight:400; color:#333; margin-bottom:5px;">Document Password</label>
                    <input type="password" id="doc-protect-pw" placeholder="Enter password..." value="${isProtected ? state.documentPassword : ''}" style="width: 100%; padding: 8px; border: 2px solid var(--ui-theme-color); border-radius: 8px; outline: none; transition: border-color 0.2s;">
                </div>
                <div style="margin-bottom: 15px;">
                    <label style="display:block; font-size:14px; font-weight:400; color:#333; margin-bottom:5px;">Confirm Password</label>
                    <input type="password" id="doc-protect-pw-confirm" placeholder="Confirm password..." value="${isProtected ? state.documentPassword : ''}" style="width: 100%; padding: 8px; border: 2px solid var(--ui-theme-color); border-radius: 8px; outline: none; transition: border-color 0.2s;">
                    <div id="doc-protect-error" style="display: none; color: #d9534f; font-size: 12px; margin-top: 5px; font-weight: 600;"><i class="fas fa-exclamation-triangle"></i> Passwords do not match!</div>
                </div>
                <p style="font-size: 11px; color: #d9534f; margin-bottom: 0;"><strong>Warning:</strong> If you lose this password, your document cannot be recovered.</p>
            </div>
        </div>
    `;

    if (typeof DialogSystem !== 'undefined') {
        DialogSystem.show('Protect Document', html, () => {
            const pw = document.getElementById('doc-protect-pw').value.trim();
            if (pw === '') {
                state.documentPassword = null;
                window.updateProtectionIndicator();
                DialogSystem.alert('Protection Removed', 'Document protection has been disabled. The file will be saved as plain text on your next save.');
            } else {
                state.documentPassword = pw;
                window.updateProtectionIndicator();
                DialogSystem.alert('Protection Enabled', 'Password has been set! The document will be fully encrypted on your next save.');
            }
        });

        // Intercept confirm click to validate passwords match
        const confirmBtn = document.getElementById('custom-dialog-confirm');
        if (confirmBtn) {
            const originalOnclick = confirmBtn.onclick;
            confirmBtn.onclick = (e) => {
                const pw = document.getElementById('doc-protect-pw').value.trim();
                const cpw = document.getElementById('doc-protect-pw-confirm').value.trim();
                if (pw !== cpw) {
                    document.getElementById('doc-protect-error').style.display = 'block';
                    document.getElementById('doc-protect-pw-confirm').style.borderColor = '#d9534f';
                    return; // Stop execution, dialog stays open
                }
                document.getElementById('doc-protect-error').style.display = 'none';
                if (originalOnclick) originalOnclick(e);
            };
            
            // Hide error when typing
            document.getElementById('doc-protect-pw-confirm').oninput = function() {
                this.style.borderColor = 'var(--ui-theme-color)';
                document.getElementById('doc-protect-error').style.display = 'none';
            };
            document.getElementById('doc-protect-pw').oninput = function() {
                document.getElementById('doc-protect-pw-confirm').style.borderColor = 'var(--ui-theme-color)';
                document.getElementById('doc-protect-error').style.display = 'none';
            };
        }

        setTimeout(() => {
            const input = document.getElementById('doc-protect-pw');
            if (input) input.focus();
        }, 100);
    }
};

// --- CRYPTO HELPERS ---
async function deriveKeyForDocument(password, salt) {
    const enc = new TextEncoder();
    const keyMaterial = await window.crypto.subtle.importKey(
        "raw",
        enc.encode(password),
        { name: "PBKDF2" },
        false,
        ["deriveBits", "deriveKey"]
    );
    return window.crypto.subtle.deriveKey(
        {
            name: "PBKDF2",
            salt: salt,
            iterations: 100000,
            hash: "SHA-256"
        },
        keyMaterial,
        { name: "AES-GCM", length: 256 },
        true,
        ["encrypt", "decrypt"]
    );
}

async function bufferToBase64Async(buffer) {
    return new Promise((resolve, reject) => {
        const blob = new Blob([buffer], { type: 'application/octet-stream' });
        const reader = new FileReader();
        reader.onload = () => {
            const dataUrl = reader.result;
            resolve(dataUrl.substring(dataUrl.indexOf(',') + 1));
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
    });
}

async function base64ToBufferAsync(base64) {
    const res = await fetch(`data:application/octet-stream;base64,${base64}`);
    return await res.arrayBuffer();
}

window.encryptDocumentData = async function(docData, password) {
    const salt = window.crypto.getRandomValues(new Uint8Array(16));
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKeyForDocument(password, salt);
    
    const enc = new TextEncoder();
    const encodedData = enc.encode(JSON.stringify(docData));
    
    const encryptedContent = await window.crypto.subtle.encrypt(
        { name: "AES-GCM", iv: iv },
        key,
        encodedData
    );
    
    return {
        encrypted: true,
        salt: await bufferToBase64Async(salt),
        iv: await bufferToBase64Async(iv),
        data: await bufferToBase64Async(encryptedContent)
    };
};

window.decryptDocumentData = async function(encryptedObj, password) {
    const salt = await base64ToBufferAsync(encryptedObj.salt);
    const iv = await base64ToBufferAsync(encryptedObj.iv);
    const encryptedContent = await base64ToBufferAsync(encryptedObj.data);
    
    const key = await deriveKeyForDocument(password, salt);
    
    const decryptedContent = await window.crypto.subtle.decrypt(
        { name: "AES-GCM", iv: new Uint8Array(iv) },
        key,
        encryptedContent
    );
    
    const dec = new TextDecoder();
    return JSON.parse(dec.decode(decryptedContent));
};

    let _desktopBridgeActive = false;

    function isDesktopEnvironment() {
        // 1. Root and body class tagging
        if (typeof document !== 'undefined') {
            if (document.documentElement && document.documentElement.classList.contains('is-desktop-app')) return true;
            if (document.body && (document.body.classList.contains('is-desktop-app') || document.body.classList.contains('mac-theme'))) return true;
        }

        // 2. Desktop IPC bridges & window flags
        if (_desktopBridgeActive || 
            (typeof window !== 'undefined' && (window._desktopBridgeActive || (window.desktopIPC && window.desktopIPC.isDesktop) || window._opBridgeActive || window._isDesktopClient))) {
            return true;
        }

        // 3. Wrapper-injected styles check (#coord-display altered by wrapper.html webview.insertCSS)
        if (typeof document !== 'undefined') {
            const coord = document.getElementById('coord-display');
            if (coord) {
                const cs = window.getComputedStyle(coord);
                if (cs && (cs.zIndex === '999999' || (cs.transform && cs.transform.includes('-15')))) {
                    return true;
                }
            }
        }

        // 4. NW.js environment detection across all platforms (Windows, macOS, Linux, FreeBSD)
        if (typeof nw !== 'undefined' && nw !== null) return true;
        if (typeof window !== 'undefined' && typeof window.nw !== 'undefined' && window.nw !== null) return true;
        if (typeof globalThis !== 'undefined' && typeof globalThis.nw !== 'undefined' && globalThis.nw !== null) return true;
        if (typeof global !== 'undefined' && typeof global.nw !== 'undefined' && global.nw !== null) return true;

        // 5. NW.js Node process versions
        if (typeof process !== 'undefined' && process && process.versions && !!(process.versions.nw || process.versions['node-webkit'] || process.versions['nw-flavor'])) return true;
        if (typeof window !== 'undefined' && window.process && window.process.versions && !!(window.process.versions.nw || window.process.versions['node-webkit'] || window.process.versions['nw-flavor'])) return true;
        if (typeof global !== 'undefined' && global.process && global.process.versions && !!(global.process.versions.nw || global.process.versions['node-webkit'])) return true;

        // 6. Electron runtime & FreeBSD standalone package
        if (typeof process !== 'undefined' && process && process.versions && !!process.versions.electron) return true;
        if (typeof window !== 'undefined' && window.process && (window.process.type || (window.process.versions && window.process.versions.electron))) return true;

        // 7. User Agent inspection (case-insensitive for OpenPublisher, nwjs, nw.js, node-webkit, Electron)
        if (typeof navigator !== 'undefined' && navigator.userAgent) {
            if (/OpenPublisher|nwjs|nw\.js|node-webkit|Electron/i.test(navigator.userAgent)) {
                return true;
            }
        }

        // 8. NW.js application protocol
        if (typeof location !== 'undefined' && location.protocol === 'chrome-extension:') {
            if (typeof chrome !== 'undefined' && (chrome.app || chrome.runtime)) return true;
        }

        // 9. NW.js GUI module
        try {
            if (typeof require === 'function' && require('nw.gui')) return true;
        } catch(e) {}

        return false;
    }
    window.isDesktopApp = isDesktopEnvironment;

    async function masterSaveDocument(isTemplate = false, forceSaveAs = false) {
        if (isTemplate && typeof window.showExportTemplateModal === 'function') {
            window.showExportTemplateModal();
            return;
        }

        // 1. Serialize the current page before saving
        const isDashOpen = () => {
            const dash = document.getElementById('dashboard-overlay');
            return dash && window.getComputedStyle(dash).display !== 'none';
        };
        if (typeof serializeCurrentPage === 'function' && !isDashOpen()) {
            try { state.pages[state.currentPageIndex] = serializeCurrentPage(); } catch(e) {}
        }
        if (!isDashOpen() && typeof window.flushHistory === 'function') {
            try { window.flushHistory(); } catch(e) {}
        }
        
        const firstPage = state.pages[0] || {};
        const curDpi = state.dpi || (firstPage && firstPage.dpi) || 96;
        state.dpi = curDpi;

        const detectedFormat = (typeof state !== 'undefined' && state.format)
            || (firstPage && firstPage.format)
            || (window.UnitConversionService ? window.UnitConversionService.detectFormat(parseFloat(firstPage.width || paper.style.width || 794), parseFloat(firstPage.height || paper.style.height || 1123), curDpi) : 'A4');
        state.format = detectedFormat;

        // Ensure all pages have explicit orientation, dpi, and format set
        state.pages.forEach(p => {
            if (!p.orientation) {
                p.orientation = parseFloat(p.width) >= parseFloat(p.height) ? 'landscape' : 'portrait';
            }
            if (!p.dpi) {
                p.dpi = curDpi;
            }
            if (!p.format) {
                p.format = detectedFormat;
            }
        });
        
        // Get the current title from the UI
        const titleEl = document.getElementById('doc-title');
        const currentTitle = titleEl ? titleEl.innerText.replace(/ \*$/, '') : 'Publication1';
        
        const docData = {
            title: currentTitle,
            format: detectedFormat,
            dpi: curDpi,
            unit: state.unit || 'cm',
            rulerUnit: state.rulerUnit || 'cm',
            rulerUnitExplicit: !!state._userExplicitRulerUnit,
            pages: state.pages,
            isTemplate: isTemplate,
            hasMasterPage: state.hasMasterPage || false,
            headersVisible: state.headersVisible || false,
            showHeaderFooterOnFirstPage: state.showHeaderFooterOnFirstPage !== false,
            pageNumberFormat: state.pageNumberFormat || 'page-n-of-total',
            fontScheme: state.fontScheme ? JSON.parse(JSON.stringify(state.fontScheme)) : null,
            isSpreadMode: state.isSpreadMode || false,
            coverPageAlone: state.coverPageAlone !== false,
            spreadModelVersion: 2,
            rulerOriginX: state.rulerOriginX || 0,
            rulerOriginY: state.rulerOriginY || 0,
            margins: state.margins || {top: 48, right: 48, bottom: 48, left: 48},
            marginsDpi: state.marginsDpi || curDpi,
            documentProperties: state.documentProperties || { author: '', company: '', subject: '', keywords: '' }
        };

        if (window.VariableFontsEngine && typeof window.VariableFontsEngine.getExportFontDataForOpub === 'function') {
            const vfExport = window.VariableFontsEngine.getExportFontDataForOpub();
            if (vfExport) docData.variableFonts = vfExport;
        }

        const packedDocData = (window.OPImagePool && typeof window.OPImagePool.packOpubAssets === 'function')
            ? window.OPImagePool.packOpubAssets(docData)
            : docData;

        let savePayload = packedDocData;
        if (state.documentPassword) {
            try {
                if (typeof DialogSystem !== 'undefined') DialogSystem.alert('Encrypting...', 'Encrypting document with AES-GCM 256...');
                savePayload = await window.encryptDocumentData(packedDocData, state.documentPassword);
                if (typeof DialogSystem !== 'undefined') DialogSystem.close();
            } catch (err) {
                if (typeof DialogSystem !== 'undefined') DialogSystem.alert('Encryption Error', 'Failed to encrypt document: ' + err.message);
                return;
            }
        }

        // Track desktop wrapper binding strictly from confirmed disk saves, trusted user renames, or file loads.
        const boundTitle = window._wrapperBoundTitle || (typeof state !== 'undefined' && state ? state._wrapperBoundTitle : null);
        const hasDiskBinding = !!(window._wrapperHasSavedOnDisk || (typeof state !== 'undefined' && state && state._wrapperHasSavedOnDisk));
        const isTrustedRename = !!(window._userManuallyRenamedTitle && boundTitle && currentTitle !== boundTitle);
        const needsDetach = !!(forceSaveAs || isTemplate || isTrustedRename || (!hasDiskBinding && !boundTitle && !window._desktopActivePathCleared));

        // DESKTOP WRAPPER PATH:
        // Safely bridges directly to wrapper.html atomicSave with full AES-GCM encryption & rich metadata
        if (isDesktopEnvironment()) {
            if (needsDetach) {
                // Detach wrapper's activeFilePath so OP_SAVE_DATA triggers native Save As dialog
                // and prevents overwriting the original document or template on disk
                if (typeof window.notifyDesktopNewDocument === 'function') {
                    window.notifyDesktopNewDocument(true);
                } else {
                    window._wrapperBoundTitle = null;
                    window._wrapperHasSavedOnDisk = false;
                    window._userManuallyRenamedTitle = false;
                    window._desktopActivePathCleared = true;
                    if (typeof state !== 'undefined' && state) {
                        state._wrapperBoundTitle = null;
                        state._wrapperHasSavedOnDisk = false;
                    }
                    console.log('OP_IPC:' + JSON.stringify({ type: 'OP_NEW_DOC' }));
                }
            } else if (hasDiskBinding) {
                window._userManuallyRenamedTitle = false;
                window._desktopActivePathCleared = false;
            }

            if (window._desktopSaveInFlightTimer) {
                clearTimeout(window._desktopSaveInFlightTimer);
            }
            const isLargeDoc = isLargeSavePayload(savePayload);
            window._desktopSaveInFlight = true;
            window._desktopSaveWriteStarted = false;
            window._pendingDesktopRecentSave = {
                docData: savePayload,
                isEncrypted: !!state.documentPassword,
                detectedFormat: detectedFormat,
                isLargeDoc: isLargeDoc
            };
            window._desktopSaveInFlightTimer = setTimeout(() => {
                // Clear in-flight flag if user cancels the native nwsaveas dialog without falsely marking as saved.
                window._desktopSaveInFlight = false;
                window._desktopSaveWriteStarted = false;
                window._desktopSaveInFlightTimer = null;
                window._pendingDesktopRecentSave = null;
                hideDesktopSavingPill();
            }, 600000);

            // For direct saves (no Save As dialog), paint the progress bar & large-file pill BEFORE heavy JSON.stringify + sync disk write.
            // Never mark clean prematurely when needsDetach is true so canceling Save As preserves unsaved dirty state.
            if (!needsDetach) {
                window._desktopSaveWriteStarted = true;
                wrappedStartDesktopSaveAnimation();
                if (isLargeDoc) {
                    showDesktopSavingPill('Saving...');
                }
                await new Promise((resolve) => {
                    if (typeof requestAnimationFrame === 'function') {
                        requestAnimationFrame(() => setTimeout(resolve, 16));
                    } else {
                        setTimeout(resolve, 16);
                    }
                });
            }

            const payloadStr = JSON.stringify(savePayload);
            console.log('OP_IPC:' + JSON.stringify({ type: 'OP_SAVE_DATA', payload: payloadStr }));
            return;
        }
        
        const blob = new Blob([JSON.stringify(savePayload)], {type: 'application/json'});

        // 2. Try to use the modern File System API (Chrome/Edge/Opera)
        if (window.showSaveFilePicker) {
            try {
                // Pop the OS Save Dialog and wait for the user's decision
                const fileHandle = await window.showSaveFilePicker({
                    suggestedName: currentTitle + '.opub',
                    types: [{
                        description: 'Open Publisher Document',
                        accept: { 'application/json': ['.opub'] },
                    }],
                });

                // Write the file to their hard drive
                const writable = await fileHandle.createWritable();
                await writable.write(blob);
                await writable.close();

                // ✨ THE FIX: Update the UI with the exact name they typed!
                // We strip the ".opub" extension off so it looks clean in the toolbar
                const newName = fileHandle.name.replace(/\.opub$/i, '');
                
                // If they just saved a template, instantly rename their current working session 
                // so they don't accidentally overwrite the template on their next Ctrl+S
                if (isTemplate) {
                    document.getElementById('doc-title').innerText = "Untitled " + newName;
                } else {
                    document.getElementById('doc-title').innerText = newName;
                }

                window._wrapperBoundTitle = newName;
                if (typeof state !== 'undefined' && state) {
                    state._wrapperBoundTitle = newName;
                }

                if (window.DashboardSystem && typeof window.DashboardSystem.addToRecent === 'function') {
                    try {
                        const recentName = /\.opub$/i.test(fileHandle.name) ? fileHandle.name : (newName + '.opub');
                        const recentPayload = state.documentPassword
                            ? savePayload
                            : Object.assign({}, packedDocData, { title: newName });
                        window.DashboardSystem.addToRecent(recentName, recentPayload, '', detectedFormat);
                    } catch (e) {}
                }
                
                // Optional: Flash a quick success message
                if (typeof DialogSystem !== 'undefined') {
                    DialogSystem.alert('Saved', `Document successfully saved as "${fileHandle.name}"`);
                }

            } catch (err) {
                // If they clicked "Cancel" in the OS dialog, an AbortError is thrown.
                // We can safely ignore it.
                if (err.name === 'AbortError') {
                    return;
                }
                console.warn('showSaveFilePicker failed, falling back to download:', err);
                if (window.DashboardSystem && typeof window.DashboardSystem.addToRecent === 'function') {
                    try {
                        window.DashboardSystem.addToRecent(currentTitle + '.opub', savePayload, '', detectedFormat);
                    } catch (e) {}
                }
                const a = document.createElement('a');
                a.href = URL.createObjectURL(blob);
                a.download = currentTitle + '.opub';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(() => URL.revokeObjectURL(a.href), 1000);
            }
        } 
        // 3. FALLBACK for Firefox/Safari (They don't fully support the new API yet)
        else {
            if (window.DashboardSystem && typeof window.DashboardSystem.addToRecent === 'function') {
                try {
                    window.DashboardSystem.addToRecent(currentTitle + '.opub', savePayload, '', detectedFormat);
                } catch (e) {}
            }
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = currentTitle + '.opub';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            
            // Clean up the memory leak 
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        }
    }

    // Previous Versions snapshot extractor with full encryption support
    async function masterExtractSnapshot(isManual) {
        if (typeof state === 'undefined' || !state.pages) return;
        const isDashOpen = () => {
            const dash = document.getElementById('dashboard-overlay');
            return dash && window.getComputedStyle(dash).display !== 'none';
        };
        if (typeof serializeCurrentPage === 'function' && !isDashOpen()) {
            try { state.pages[state.currentPageIndex] = serializeCurrentPage(); } catch(e) {}
        }
        if (!isDashOpen() && typeof window.flushHistory === 'function') {
            try { window.flushHistory(); } catch(e) {}
        }
        const titleEl = document.getElementById('doc-title');
        const docTitle = titleEl ? titleEl.innerText.replace(/ \*$/, '') : 'Publication';
        const docData = { title: docTitle, pages: state.pages };
        if (window.VariableFontsEngine && typeof window.VariableFontsEngine.getExportFontDataForOpub === 'function') {
            const vfExport = window.VariableFontsEngine.getExportFontDataForOpub();
            if (vfExport) docData.variableFonts = vfExport;
        }
        let payload = docData;
        if (state.documentPassword && typeof window.encryptDocumentData === 'function') {
            try {
                payload = await window.encryptDocumentData(docData, state.documentPassword);
            } catch(e) {}
        }
        console.log('OP_IPC:' + JSON.stringify({ 
            type: 'OP_PERIODIC_VERSION_DATA', 
            payload: JSON.stringify(payload),
            isManual: !!isManual 
        }));
    }

    // Protect window.saveDocument and window.extractDocumentSnapshot from being hijacked
    // by desktop wrapper scripts that lack encryption & metadata support:
    try {
        Object.defineProperty(window, 'saveDocument', {
            get: function() {
                return masterSaveDocument;
            },
            set: function(newFn) {
                // When wrapper.html runs: window.saveDocument = function() { ... }
                // We intercept the assignment, record that the desktop bridge is active,
                // and retain our secure masterSaveDocument with AES-GCM encryption & full metadata.
                _desktopBridgeActive = true;
                window._desktopBridgeActive = true;
                window._isDesktopClient = true;
                if (typeof window.markAsDesktopClient === 'function') {
                    window.markAsDesktopClient();
                } else {
                    if (document.documentElement) document.documentElement.classList.add('is-desktop-app');
                    if (document.body) document.body.classList.add('is-desktop-app');
                    if (window.PwaInstallSystem && typeof window.PwaInstallSystem.hideInstallButtons === 'function') {
                        window.PwaInstallSystem.hideInstallButtons();
                    }
                }
                console.log("OpenPublisher: Desktop save bridge connected securely with encryption support.");
            },
            configurable: true,
            enumerable: true
        });
    } catch(e) {
        window.saveDocument = masterSaveDocument;
    }

    async function masterSaveDocumentAs() {
        if (isDesktopEnvironment()) {
            return masterSaveDocument(false, true);
        }

        if (window.showSaveFilePicker) {
            return masterSaveDocument(false, true);
        }

        const titleEl = document.getElementById('doc-title');
        const currentTitle = titleEl ? titleEl.innerText.replace(/ \*$/, '').trim() : 'Untitled Document';
        if (typeof DialogSystem !== 'undefined') {
            const html = `
                <div style="margin-bottom:15px; font-size:14px; color:#555;">
                    Enter a new name for your document.
                </div>
                <input type="text" id="save-as-filename" class="op-input-field" value="${currentTitle}" style="width:100%; padding:8px; border:1px solid #ccc; border-radius:4px; font-family:inherit;" />
            `;
            DialogSystem.show('Save As', html, () => {
                const input = document.getElementById('save-as-filename');
                if (input && input.value.trim() !== '') {
                    if (titleEl) titleEl.innerText = input.value.trim();
                    masterSaveDocument(false, true);
                }
            }, false, 'Save As');
        } else {
            masterSaveDocument(false, true);
        }
    }

    try {
        Object.defineProperty(window, 'saveDocumentAs', {
            get: function() {
                return masterSaveDocumentAs;
            },
            set: function(newFn) {
                // Lock definition against external tampering
            },
            configurable: true,
            enumerable: true
        });
    } catch(e) {
        window.saveDocumentAs = masterSaveDocumentAs;
    }

    // Desktop save binding helpers, animation traps, and trusted title rename tracking
    if (typeof window._desktopActivePathCleared !== 'boolean') {
        window._desktopActivePathCleared = true;
    }
    if (typeof window._wrapperHasSavedOnDisk !== 'boolean') {
        window._wrapperHasSavedOnDisk = false;
    }
    if (typeof window._userManuallyRenamedTitle !== 'boolean') {
        window._userManuallyRenamedTitle = false;
    }
    if (typeof window._desktopSaveInFlight !== 'boolean') {
        window._desktopSaveInFlight = false;
    }

    function syncDesktopSavedStateFromDom() {
        const dt = document.getElementById('doc-title');
        const domTitle = dt ? dt.innerText.replace(/ \*$/, '').trim() : '';
        const stateTitle = (typeof state !== 'undefined' && state && state.title) ? String(state.title).replace(/ \*$/, '').trim() : '';
        const finalTitle = domTitle || stateTitle;
        if (finalTitle) {
            window._wrapperBoundTitle = finalTitle;
            if (typeof state !== 'undefined' && state) {
                state._wrapperBoundTitle = finalTitle;
            }
        }
        window._wrapperHasSavedOnDisk = true;
        window._userManuallyRenamedTitle = false;
        window._desktopActivePathCleared = false;
        if (typeof state !== 'undefined' && state) {
            state._wrapperHasSavedOnDisk = true;
        }
    }

    window.syncDesktopSavedStateFromDom = syncDesktopSavedStateFromDom;

    window.notifyDesktopNewDocument = function(emitIpc = true) {
        if (window._desktopSaveInFlightTimer) {
            clearTimeout(window._desktopSaveInFlightTimer);
            window._desktopSaveInFlightTimer = null;
        }
        window._wrapperBoundTitle = null;
        window._wrapperHasSavedOnDisk = false;
        window._userManuallyRenamedTitle = false;
        window._desktopSaveInFlight = false;
        window._desktopSaveWriteStarted = false;
        window._pendingDesktopRecentSave = null;
        window._desktopActivePathCleared = true;
        hideDesktopSavingPill();
        if (typeof state !== 'undefined' && state) {
            state._wrapperBoundTitle = null;
            state._wrapperHasSavedOnDisk = false;
        }
        if (emitIpc && isDesktopEnvironment()) {
            console.log('OP_IPC:' + JSON.stringify({ type: 'OP_NEW_DOC' }));
        }
    };

    function isDefaultUntitledDocName(name) {
        const clean = String(name || '').trim();
        return /^(Untitled(\s+Publication)?|Publication\s*\d*)$/i.test(clean) ||
            Boolean(window.OPI18n && typeof window.OPI18n.isDefaultDocumentTitle === 'function' && window.OPI18n.isDefaultDocumentTitle(clean));
    }

    function commitPendingDesktopRecentSave() {
        const pending = window._pendingDesktopRecentSave;
        if (!pending) return;
        window._pendingDesktopRecentSave = null;
        const titleEl = document.getElementById('doc-title');
        const domTitle = titleEl ? (titleEl.innerText || '').replace(/ \*$/, '').trim() : '';
        const confirmedTitle = domTitle || (typeof state !== 'undefined' && state && state.title) || 'Untitled Publication';
        const recentName = /\.opub$/i.test(confirmedTitle) ? confirmedTitle : (confirmedTitle + '.opub');
        const recentPayload = pending.isEncrypted
            ? pending.docData
            : Object.assign({}, pending.docData, { title: confirmedTitle });
        window._lastDesktopRecentCommit = {
            recentName: recentName,
            confirmedTitle: confirmedTitle,
            pending: pending,
            committedAt: Date.now()
        };
        if (window.DashboardSystem && typeof window.DashboardSystem.addToRecent === 'function') {
            try {
                window.DashboardSystem.addToRecent(recentName, recentPayload, '', pending.detectedFormat);
            } catch (e) {}
        }
    }

    function reconcileLateDesktopRecentTitle(nextTitle) {
        const last = window._lastDesktopRecentCommit;
        if (!last) return;
        if ((Date.now() - last.committedAt) > 100) {
            window._lastDesktopRecentCommit = null;
            return;
        }
        const cleanNext = String(nextTitle || '').replace(/ \*$/, '').trim();
        if (!cleanNext || cleanNext === last.confirmedTitle || isDefaultUntitledDocName(cleanNext)) {
            return;
        }
        const prevRecentName = last.recentName;
        const nextRecentName = /\.opub$/i.test(cleanNext) ? cleanNext : (cleanNext + '.opub');
        last.confirmedTitle = cleanNext;
        last.recentName = nextRecentName;
        const updatedPayload = last.pending.isEncrypted
            ? last.pending.docData
            : Object.assign({}, last.pending.docData, { title: cleanNext });
        if (window.DashboardSystem) {
            try {
                if (prevRecentName && prevRecentName !== nextRecentName && typeof window.DashboardSystem.removeFromRecent === 'function') {
                    window.DashboardSystem.removeFromRecent(prevRecentName);
                }
                if (typeof window.DashboardSystem.addToRecent === 'function') {
                    window.DashboardSystem.addToRecent(nextRecentName, updatedPayload, '', last.pending.detectedFormat);
                }
            } catch (e) {}
        }
    }

    function onDocTitleMutationEvent(e) {
        if (!e || !e.target || e.target.id !== 'doc-title') return;
        const cleanTitle = (e.target.innerText || '').replace(/ \*$/, '').trim();
        if (!e.isTrusted) {
            // Wrapper updateTitleScript dispatches synthetic input/change events after nwsaveas or file open:
            // never treat them as manual user renames.
            if (window._desktopSaveInFlight && cleanTitle) {
                syncDesktopSavedStateFromDom();
                reconcileLateDesktopRecentTitle(cleanTitle);
            } else if (cleanTitle && !isDefaultUntitledDocName(cleanTitle)) {
                window._wrapperIncomingFileTitle = cleanTitle;
                window._wrapperIncomingFileTitleAt = Date.now();
                reconcileLateDesktopRecentTitle(cleanTitle);
            }
            return;
        }
        const bound = window._wrapperBoundTitle || (typeof state !== 'undefined' && state ? state._wrapperBoundTitle : null);
        const hasDisk = !!(window._wrapperHasSavedOnDisk || (typeof state !== 'undefined' && state && state._wrapperHasSavedOnDisk));
        window._userManuallyRenamedTitle = !!(hasDisk && bound && cleanTitle && cleanTitle !== bound);
    }

    if (!window._opDocTitleRenameListenerAttached) {
        window._opDocTitleRenameListenerAttached = true;
        document.addEventListener('input', onDocTitleMutationEvent, true);
        document.addEventListener('change', onDocTitleMutationEvent, true);
    }

    function getDocTitleTarget(target) {
        if (!target) return null;
        if (target.id === 'doc-title') return target;
        if (target.closest) return target.closest('#doc-title');
        return null;
    }

    function getFallbackDocTitleText() {
        if (window.OPI18n && typeof window.OPI18n.getDefaultDocumentTitle === 'function') {
            try {
                const defTitle = window.OPI18n.getDefaultDocumentTitle(1);
                if (defTitle) return defTitle;
            } catch (_) {}
        }
        return 'Publication1';
    }

    function normalizeDocTitleSingleLine(titleEl, applyFallback) {
        if (!titleEl) return;
        const raw = (titleEl.textContent || '').replace(/[\r\n]+/g, ' ');
        const trimmed = raw.trim();
        const finalText = (applyFallback && !trimmed) ? getFallbackDocTitleText() : trimmed;
        const hasElementChildren = titleEl.children && titleEl.children.length > 0;
        if (hasElementChildren || titleEl.textContent !== finalText) {
            titleEl.textContent = finalText;
        }
    }

    if (!window._opDocTitleSingleLineGuardAttached) {
        window._opDocTitleSingleLineGuardAttached = true;

        document.addEventListener('keydown', (e) => {
            if (!e || e.key !== 'Enter') return;
            const titleEl = getDocTitleTarget(e.target);
            if (!titleEl) return;
            e.preventDefault();
            e.stopPropagation();
            normalizeDocTitleSingleLine(titleEl, true);
            try {
                const sel = window.getSelection();
                if (sel) sel.removeAllRanges();
            } catch (_) {}
            titleEl.blur();
            if (titleEl._opCommitFlashTimer) {
                clearTimeout(titleEl._opCommitFlashTimer);
                titleEl._opCommitFlashTimer = null;
            }
            titleEl.classList.remove('op-title-committed');
            void titleEl.offsetWidth;
            titleEl.classList.add('op-title-committed');
            titleEl._opCommitFlashTimer = setTimeout(() => {
                titleEl.classList.remove('op-title-committed');
                titleEl._opCommitFlashTimer = null;
            }, 720);
        }, true);

        document.addEventListener('paste', (e) => {
            const titleEl = getDocTitleTarget(e.target);
            if (!titleEl) return;
            e.preventDefault();
            e.stopPropagation();
            let rawText = '';
            try {
                const cd = e.clipboardData || window.clipboardData;
                if (cd) {
                    rawText = cd.getData('text/plain') || cd.getData('Text') || '';
                }
            } catch (_) {}
            const clean = String(rawText).replace(/[\r\n]+/g, ' ');
            let inserted = false;
            try {
                if (typeof document.execCommand === 'function') {
                    inserted = document.execCommand('insertText', false, clean);
                }
            } catch (_) {
                inserted = false;
            }
            if (!inserted) {
                try {
                    const sel = window.getSelection();
                    if (sel && sel.rangeCount > 0 && titleEl.contains(sel.anchorNode)) {
                        const range = sel.getRangeAt(0);
                        range.deleteContents();
                        const textNode = document.createTextNode(clean);
                        range.insertNode(textNode);
                        range.setStartAfter(textNode);
                        range.collapse(true);
                        sel.removeAllRanges();
                        sel.addRange(range);
                    } else {
                        titleEl.textContent = ((titleEl.textContent || '') + clean).replace(/[\r\n]+/g, ' ');
                    }
                } catch (_) {
                    titleEl.textContent = ((titleEl.textContent || '') + clean).replace(/[\r\n]+/g, ' ');
                }
            }
        }, true);

        document.addEventListener('blur', (e) => {
            const titleEl = getDocTitleTarget(e.target);
            if (!titleEl) return;
            normalizeDocTitleSingleLine(titleEl, true);
        }, true);
    }

    // --- NON-BLOCKING DESKTOP SAVING PILL & PROGRESS BAR PAINT HELPERS ---
    function isLargeSavePayload(payload) {
        if (!payload || typeof payload !== 'object') return false;
        const THRESHOLD = 2 * 1024 * 1024;
        if (typeof payload.ciphertext === 'string' && payload.ciphertext.length > THRESHOLD) {
            return true;
        }
        const pages = Array.isArray(payload.pages) ? payload.pages : [];
        let approxChars = 0;
        let imageCount = 0;
        for (let i = 0; i < pages.length; i++) {
            const p = pages[i];
            if (!p) continue;
            if (p.themeSettings && typeof p.themeSettings.url === 'string') {
                approxChars += p.themeSettings.url.length;
                if (approxChars > THRESHOLD) return true;
            }
            const els = Array.isArray(p.elements) ? p.elements : [];
            for (let j = 0; j < els.length; j++) {
                const el = els[j];
                if (!el) continue;
                if (typeof el.imgSrc === 'string') {
                    approxChars += el.imgSrc.length;
                    if (el.imgSrc.length > 50000) imageCount++;
                }
                if (typeof el.animSrc === 'string') approxChars += el.animSrc.length;
                if (typeof el.bgImage === 'string') approxChars += el.bgImage.length;
                if (typeof el.innerHTML === 'string') approxChars += el.innerHTML.length;
                if (approxChars > THRESHOLD) return true;
            }
        }
        return pages.length >= 12 && imageCount >= 3;
    }

    function ensureDesktopSavingPillStyle() {
        if (typeof document === 'undefined' || !document.head) return;
        if (document.getElementById('op-desktop-saving-pill-style')) return;
        const st = document.createElement('style');
        st.id = 'op-desktop-saving-pill-style';
        st.textContent = `
            @keyframes op-desktop-save-spin {
                from { transform: rotate(0deg); }
                to { transform: rotate(360deg); }
            }
            #op-desktop-saving-pill {
                position: fixed;
                right: 16px;
                bottom: 36px;
                z-index: 99999;
                pointer-events: none;
                display: inline-flex;
                align-items: center;
                gap: 8px;
                padding: 6px 12px;
                border-radius: 999px;
                background: var(--ui-panel-bg, #ffffff);
                color: var(--ui-text, #1f2937);
                border: 1px solid var(--ui-border, rgba(0, 0, 0, 0.14));
                box-shadow: 0 4px 14px rgba(0, 0, 0, 0.18);
                font-family: inherit;
                font-size: 12px;
                font-weight: 600;
                line-height: 1;
                opacity: 1;
            }
            #op-desktop-saving-pill .op-save-pill-spinner {
                width: 12px;
                height: 12px;
                border-radius: 50%;
                border: 2px solid color-mix(in srgb, var(--ui-theme-color, #007670) 24%, transparent);
                border-top-color: var(--ui-theme-color, #007670);
                animation: op-desktop-save-spin 0.75s linear infinite;
                flex-shrink: 0;
            }
            body.dark-mode #op-desktop-saving-pill {
                background: var(--ui-panel-bg, #1f2429);
                color: var(--ui-text, #f1f5f9);
                border-color: var(--ui-border, rgba(255, 255, 255, 0.14));
                box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
            }
            body.bright-theme #op-desktop-saving-pill {
                color: #111111;
            }
            html[dir="rtl"] #op-desktop-saving-pill {
                right: auto;
                left: 16px;
            }
        `;
        document.head.appendChild(st);
    }

    function showDesktopSavingPill(text) {
        if (typeof document === 'undefined' || !document.body) return;
        ensureDesktopSavingPillStyle();
        let pill = document.getElementById('op-desktop-saving-pill');
        if (!pill) {
            pill = document.createElement('div');
            pill.id = 'op-desktop-saving-pill';
            pill.setAttribute('role', 'status');
            pill.setAttribute('aria-live', 'polite');
            pill.innerHTML = '<span class="op-save-pill-spinner" aria-hidden="true"></span><span class="op-save-pill-label"></span>';
            document.body.appendChild(pill);
        }
        const labelEl = pill.querySelector('.op-save-pill-label');
        if (labelEl) {
            labelEl.textContent = text || 'Saving...';
        }
        pill.style.display = 'inline-flex';
        try { void pill.offsetWidth; } catch (e) {}
    }

    function hideDesktopSavingPill() {
        if (typeof document === 'undefined') return;
        const pill = document.getElementById('op-desktop-saving-pill');
        if (pill && pill.parentNode) {
            pill.parentNode.removeChild(pill);
        }
    }

    function forcePaintDesktopSaveBar() {
        if (typeof document === 'undefined') return;
        const bar = document.getElementById('desktop-save-progress-bar');
        if (!bar) return;
        bar.style.transition = 'width 0.35s ease, opacity 0.1s ease';
        bar.style.opacity = '1';
        bar.style.width = '70%';
        try { void bar.offsetWidth; } catch (e) {}
    }

    // --- CANONICAL POST-SAVE DIRTY STATE TRACKING & _checkDirtyStatus WRAPPERS ---
    if (typeof window._opHasConfirmedCleanState !== 'boolean') {
        window._opHasConfirmedCleanState = false;
    }
    if (typeof window._opUserEditedSinceSave !== 'boolean') {
        window._opUserEditedSinceSave = false;
    }
    if (typeof window._opLastConfirmedCleanKey === 'undefined') {
        window._opLastConfirmedCleanKey = null;
    }

    let _origUpdateDirtyBaseline = (typeof window._updateDirtyBaseline === 'function') ? window._updateDirtyBaseline : null;
    let _origCheckDirtyStatus = (typeof window._checkDirtyStatus === 'function') ? window._checkDirtyStatus : null;

    function isDashboardOverlayVisible() {
        if (typeof document === 'undefined') return false;
        const dash = document.getElementById('dashboard-overlay');
        if (!dash) return false;
        try {
            return window.getComputedStyle(dash).display !== 'none';
        } catch (e) {
            return dash.style.display !== 'none';
        }
    }

    function hasDocumentUserContent() {
        if (typeof state !== 'undefined' && state && Array.isArray(state.pages)) {
            for (let i = 0; i < state.pages.length; i++) {
                const p = state.pages[i];
                if (!p) continue;
                if (Array.isArray(p.elements) && p.elements.length > 0) return true;
                if (Array.isArray(p.layers) && p.layers.length > 0) return true;
            }
        }
        if (typeof document !== 'undefined') {
            const paperEl = document.getElementById('paper');
            if (paperEl && typeof paperEl.querySelector === 'function' && paperEl.querySelector('.pub-element:not(.master-page-element)')) {
                return true;
            }
        }
        return false;
    }

    function computeCanonicalDirtyPagesKey() {
        if (typeof state === 'undefined' || !state || !Array.isArray(state.pages)) return '';
        if (!isDashboardOverlayVisible() && typeof serializeCurrentPage === 'function' && state.pages[state.currentPageIndex]) {
            try {
                state.pages[state.currentPageIndex] = serializeCurrentPage();
            } catch (e) {}
        }
        const stripTransient = (k, v) => (k === 'thumb' || k === '_thumbCache' ? undefined : v);
        try {
            if (window.OPImagePool && typeof window.OPImagePool.dehydrateSnapshot === 'function') {
                const dehydrated = window.OPImagePool.dehydrateSnapshot({ pages: state.pages });
                if (typeof window.getCanonicalSnapshotKey === 'function') {
                    return window.getCanonicalSnapshotKey(dehydrated);
                }
                return JSON.stringify(dehydrated, stripTransient);
            }
            if (typeof window.getCanonicalSnapshotKey === 'function') {
                return window.getCanonicalSnapshotKey({ pages: state.pages });
            }
            return JSON.stringify(state.pages, stripTransient);
        } catch (e) {
            return '';
        }
    }

    function wrappedUpdateDirtyBaseline() {
        if (typeof _origUpdateDirtyBaseline === 'function' && _origUpdateDirtyBaseline !== wrappedUpdateDirtyBaseline) {
            try {
                _origUpdateDirtyBaseline.apply(this, arguments);
            } catch (e) {}
        }
        window._opLastConfirmedCleanKey = computeCanonicalDirtyPagesKey();
        window._opHasConfirmedCleanState = true;
        window._opUserEditedSinceSave = false;
    }

    window.markDesktopDocumentClean = function(opts) {
        window._opHasConfirmedCleanState = true;
        window._opUserEditedSinceSave = false;
        window._opLastConfirmedCleanKey = computeCanonicalDirtyPagesKey();
        if (typeof _origUpdateDirtyBaseline === 'function' && _origUpdateDirtyBaseline !== wrappedUpdateDirtyBaseline) {
            try {
                _origUpdateDirtyBaseline();
            } catch (e) {}
        }
        if (isDesktopEnvironment()) {
            console.log('OP_IPC:' + JSON.stringify({ type: 'OP_DIRTY_STATE_CHANGE', payload: false }));
        }
    };

    if (typeof window._desktopSaveWriteStarted !== 'boolean') {
        window._desktopSaveWriteStarted = false;
    }

    function wrappedCheckDirtyStatus() {
        const emitDirtyResponse = (dirty) => {
            const val = Boolean(dirty);
            console.log('OP_IPC:' + JSON.stringify({ type: 'OP_DIRTY_RESPONSE', payload: val }));
            return val;
        };

        // 1. Blank empty publication -> never prompt on close
        if (!hasDocumentUserContent()) {
            return emitDirtyResponse(false);
        }

        // 2. Active desktop disk write in progress -> do not exit mid-write
        if (window._desktopSaveWriteStarted) {
            return emitDirtyResponse(true);
        }

        // 3. Confirmed clean state with no real user edits since last save/load -> close cleanly
        if (window._opHasConfirmedCleanState && !window._opUserEditedSinceSave) {
            return emitDirtyResponse(false);
        }

        // 4. Compare canonical dehydrated key against last confirmed clean baseline
        if (window._opLastConfirmedCleanKey !== null && window._opLastConfirmedCleanKey !== undefined) {
            const currentKey = computeCanonicalDirtyPagesKey();
            const isDirty = currentKey !== window._opLastConfirmedCleanKey;
            if (!isDirty) {
                window._opUserEditedSinceSave = false;
            }
            return emitDirtyResponse(isDirty);
        }

        // 5. Fallback to wrapper's original dirty checker if no clean baseline exists yet
        if (typeof _origCheckDirtyStatus === 'function' && _origCheckDirtyStatus !== wrappedCheckDirtyStatus) {
            return _origCheckDirtyStatus.apply(this, arguments);
        }
        return emitDirtyResponse(true);
    }

    try {
        Object.defineProperty(window, '_updateDirtyBaseline', {
            get: function() { return wrappedUpdateDirtyBaseline; },
            set: function(fn) {
                if (typeof fn === 'function' && fn !== wrappedUpdateDirtyBaseline) {
                    _origUpdateDirtyBaseline = fn;
                }
            },
            configurable: true,
            enumerable: true
        });
    } catch (e) {
        window._updateDirtyBaseline = wrappedUpdateDirtyBaseline;
    }

    try {
        Object.defineProperty(window, '_checkDirtyStatus', {
            get: function() { return wrappedCheckDirtyStatus; },
            set: function(fn) {
                if (typeof fn === 'function' && fn !== wrappedCheckDirtyStatus) {
                    _origCheckDirtyStatus = fn;
                }
            },
            configurable: true,
            enumerable: true
        });
    } catch (e) {
        window._checkDirtyStatus = wrappedCheckDirtyStatus;
    }

    window._opNotifyHistoryMutation = function(prevLen, prevIdx) {
        if (window._isRestoringHistory || window._documentLoadingActive) return;
        if (typeof state === 'undefined' || !state || !Array.isArray(state.history)) return;
        const curLen = state.history.length;
        const curIdx = state.historyIndex;
        if (curLen === prevLen && curIdx === prevIdx) return;
        // Ignore the very first baseline history snapshot pushed on fresh load/init
        if (prevLen === 0 && curLen === 1 && curIdx === 0) return;
        window._opUserEditedSinceSave = true;
    };

    function wrapHistoryNavMethod(methodName) {
        const fn = window[methodName];
        if (typeof fn !== 'function' || fn._opDirtyHooked) return;
        const wrapped = function() {
            const prevIdx = (typeof state !== 'undefined' && state) ? state.historyIndex : -1;
            const res = fn.apply(this, arguments);
            if (!window._documentLoadingActive && typeof state !== 'undefined' && state && state.historyIndex !== prevIdx) {
                window._opUserEditedSinceSave = true;
            }
            return res;
        };
        wrapped._opDirtyHooked = true;
        window[methodName] = wrapped;
    }

    wrapHistoryNavMethod('undo');
    wrapHistoryNavMethod('redo');

    if (!window._opRealEditListenersAttached && typeof document !== 'undefined') {
        window._opRealEditListenersAttached = true;

        const isInsidePaper = (target) => {
            if (!target) return false;
            const paperEl = document.getElementById('paper');
            if (!paperEl || typeof paperEl.contains !== 'function') return false;
            return paperEl.contains(target);
        };

        const markPaperUserEdit = (e) => {
            if (!e || !e.isTrusted) return;
            if (window._documentLoadingActive || window._isRestoringHistory) return;
            if (!isInsidePaper(e.target)) return;
            window._opUserEditedSinceSave = true;
        };

        const NON_EDIT_KEYS = new Set([
            'Control', 'Shift', 'Alt', 'Meta', 'CapsLock', 'NumLock', 'ScrollLock', 'OS', 'AltGraph',
            'Escape', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
            'Home', 'End', 'PageUp', 'PageDown', 'Insert', 'ContextMenu', 'Pause', 'PrintScreen',
            'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12'
        ]);

        const onPaperKeyDown = (e) => {
            if (!e || !e.isTrusted) return;
            if (window._documentLoadingActive || window._isRestoringHistory) return;
            if (!isInsidePaper(e.target)) return;
            const key = e.key || '';
            if (!key || NON_EDIT_KEYS.has(key)) return;
            if (e.ctrlKey || e.metaKey) {
                const lower = key.toLowerCase();
                if (lower === 's' || lower === 'c' || lower === 'a' || lower === 'p' || lower === 'f' || lower === '+' || lower === '-' || lower === '=' || lower === '0') {
                    return;
                }
            }
            window._opUserEditedSinceSave = true;
        };

        document.addEventListener('input', markPaperUserEdit, true);
        document.addEventListener('paste', markPaperUserEdit, true);
        document.addEventListener('drop', markPaperUserEdit, true);
        document.addEventListener('keydown', onPaperKeyDown, true);
    }

    let _origStartDesktopSaveAnim = (typeof window.startDesktopSaveAnimation === 'function') ? window.startDesktopSaveAnimation : function() {};
    let _origFinishDesktopSaveAnim = (typeof window.finishDesktopSaveAnimation === 'function') ? window.finishDesktopSaveAnimation : function() {};

    function wrappedStartDesktopSaveAnimation() {
        window._desktopSaveWriteStarted = true;
        try {
            if (typeof _origStartDesktopSaveAnim === 'function' && _origStartDesktopSaveAnim !== wrappedStartDesktopSaveAnimation) {
                _origStartDesktopSaveAnim.apply(this, arguments);
            }
        } catch(e) {}
        forcePaintDesktopSaveBar();
        if (window._pendingDesktopRecentSave && window._pendingDesktopRecentSave.isLargeDoc) {
            showDesktopSavingPill('Saving...');
        }
        Promise.resolve().then(() => { syncDesktopSavedStateFromDom(); });
        setTimeout(syncDesktopSavedStateFromDom, 0);
        setTimeout(syncDesktopSavedStateFromDom, 60);
    }

    function wrappedFinishDesktopSaveAnimation() {
        try {
            if (typeof _origFinishDesktopSaveAnim === 'function' && _origFinishDesktopSaveAnim !== wrappedFinishDesktopSaveAnimation) {
                _origFinishDesktopSaveAnim.apply(this, arguments);
            }
        } catch(e) {}
        hideDesktopSavingPill();
        window._desktopSaveInFlight = false;
        window._desktopSaveWriteStarted = false;
        if (window._desktopSaveInFlightTimer) {
            clearTimeout(window._desktopSaveInFlightTimer);
            window._desktopSaveInFlightTimer = null;
        }
        syncDesktopSavedStateFromDom();
        // Commit Recent entry synchronously so Save & Exit starts IndexedDB writes before app shutdown
        commitPendingDesktopRecentSave();
        // Immediately mark clean so clicking [X] / macOS close right after Save never false-positives
        if (typeof window.markDesktopDocumentClean === 'function') {
            window.markDesktopDocumentClean();
        }
        setTimeout(() => {
            syncDesktopSavedStateFromDom();
            const dt = document.getElementById('doc-title');
            if (dt) reconcileLateDesktopRecentTitle(dt.innerText);
        }, 0);
        setTimeout(() => {
            syncDesktopSavedStateFromDom();
            const dt = document.getElementById('doc-title');
            if (dt) reconcileLateDesktopRecentTitle(dt.innerText);
        }, 60);
        setTimeout(() => {
            if (!window._opUserEditedSinceSave && !window._desktopSaveInFlight && typeof window.markDesktopDocumentClean === 'function') {
                window.markDesktopDocumentClean();
            }
        }, 180);
    }

    try {
        Object.defineProperty(window, 'startDesktopSaveAnimation', {
            get: function() { return wrappedStartDesktopSaveAnimation; },
            set: function(fn) {
                if (typeof fn === 'function' && fn !== wrappedStartDesktopSaveAnimation) {
                    _origStartDesktopSaveAnim = fn;
                }
            },
            configurable: true,
            enumerable: true
        });
    } catch(e) {
        window.startDesktopSaveAnimation = wrappedStartDesktopSaveAnimation;
    }

    try {
        Object.defineProperty(window, 'finishDesktopSaveAnimation', {
            get: function() { return wrappedFinishDesktopSaveAnimation; },
            set: function(fn) {
                if (typeof fn === 'function' && fn !== wrappedFinishDesktopSaveAnimation) {
                    _origFinishDesktopSaveAnim = fn;
                }
            },
            configurable: true,
            enumerable: true
        });
    } catch(e) {
        window.finishDesktopSaveAnimation = wrappedFinishDesktopSaveAnimation;
    }

    try {
        Object.defineProperty(window, 'extractDocumentSnapshot', {
            get: function() {
                return masterExtractSnapshot;
            },
            set: function(newFn) {
                _desktopBridgeActive = true;
                window._desktopBridgeActive = true;
                window._isDesktopClient = true;
                if (typeof window.markAsDesktopClient === 'function') {
                    window.markAsDesktopClient();
                } else {
                    if (document.documentElement) document.documentElement.classList.add('is-desktop-app');
                    if (document.body) document.body.classList.add('is-desktop-app');
                    if (window.PwaInstallSystem && typeof window.PwaInstallSystem.hideInstallButtons === 'function') {
                        window.PwaInstallSystem.hideInstallButtons();
                    }
                }
            },
            configurable: true,
            enumerable: true
        });
    } catch(e) {
        window.extractDocumentSnapshot = masterExtractSnapshot;
    }
    
    console.log("✅ Modern Secure Save System with Title Sync & Desktop Encryption Bridge installed.");
})();


(function installSidebarImageFilters() {
    
    let userCollapsed = false; 

    // 1. Inject YOUR Preferred Refined CSS (Untouched)
    const style = document.createElement('style');
    // CSS extracted to style.css
    document.head.appendChild(style);

    // 2. Inject HTML (Untouched)
    const expander = document.createElement('div');
    expander.id = 'op-sidebar-expander';
    expander.innerHTML = '<i class="fas fa-chevron-left"></i>';
    document.body.appendChild(expander);

    const panel = document.createElement('div');
    panel.id = 'op-image-sidebar';
    panel.innerHTML = `<div class="op-sidebar-header">
            <span class="op-sidebar-title">Format Picture</span>
            <div class="op-sidebar-top-btns">
                <button class="op-header-btn" id="filter-reset-btn" style="margin-right:8px" title="Reset All"><i class="fas fa-undo"></i></button>
                <button class="custom-dialog-close" id="filter-close-btn"><i class="fas fa-times"></i></button>
            </div>
        </div>

        <!-- Sidebar Section Navigation Tabs -->
        <div class="op-sidebar-tab-bar" id="op-format-pic-tabs">
            <button type="button" class="op-sidebar-tab-btn active" id="op-tab-pic-btn"><i class="fas fa-image"></i> Picture</button>
            <button type="button" class="op-sidebar-tab-btn" id="op-tab-frame-btn"><i class="fas fa-border-style"></i> Frame <span id="op-frame-tab-indicator" class="op-sidebar-frame-badge" style="display:none;"></span></button>
        </div>

        <!-- Tab 1: Picture Filters & Adjustments -->
        <div id="op-sidebar-pic-tab-pane">
            <div class="op-sidebar-section">
                <span class="op-section-label">Visibility</span>
                <div class="op-slider-row">
                    <div class="op-slider-meta"><span class="op-slider-name">Transparency</span><span class="op-slider-num" id="val-transparency">0%</span></div>
                    <input type="range" class="op-sidebar-slider" data-filter="transparency" min="0" max="100" value="0">
                </div>
            </div>

            <div class="op-sidebar-section op-fp-aspect-card">
                <label class="op-fp-toggle-row" for="fp-lock-aspect-ratio">
                    <span class="op-fp-toggle-label">Lock Aspect Ratio</span>
                    <span class="op-fp-switch">
                        <input type="checkbox" id="fp-lock-aspect-ratio">
                        <span class="op-fp-switch-track"></span>
                    </span>
                </label>
                <div class="op-fp-toggle-hint">Keeps corner drags proportional. Side handles still stretch freely.</div>
            </div>

            <div class="op-sidebar-section op-fp-wrap-card">
                <div class="op-fp-wrap-header">
                    <span class="op-section-label">Text Wrapping</span>
                    <span class="op-fp-wrap-mode-label">None</span>
                </div>
                <div class="op-fp-wrap-track" role="group" aria-label="Text Wrapping">
                    <button type="button" class="op-fp-wrap-mode-btn" data-wrap-mode="none" title="None" aria-label="None" aria-pressed="false">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" y1="5" x2="21" y2="5"></line><line x1="3" y1="9.5" x2="21" y2="9.5"></line><line x1="3" y1="14" x2="21" y2="14"></line><line x1="3" y1="18.5" x2="21" y2="18.5"></line><rect x="7" y="7" width="10" height="10" rx="1.5" fill="var(--ui-theme-color,#007670)" fill-opacity="0.28" stroke="var(--ui-theme-color,#007670)" stroke-dasharray="2.5 2"></rect></svg>
                    </button>
                    <button type="button" class="op-fp-wrap-mode-btn" data-wrap-mode="square" title="Square" aria-label="Square" aria-pressed="false">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" y1="4.5" x2="21" y2="4.5"></line><line x1="3" y1="9" x2="6.5" y2="9"></line><line x1="17.5" y1="9" x2="21" y2="9"></line><line x1="3" y1="14" x2="6.5" y2="14"></line><line x1="17.5" y1="14" x2="21" y2="14"></line><line x1="3" y1="19" x2="21" y2="19"></line><rect x="8.5" y="7.5" width="7" height="8" rx="1" fill="var(--ui-theme-color,#007670)" stroke="var(--ui-theme-color,#007670)"></rect></svg>
                    </button>
                    <button type="button" class="op-fp-wrap-mode-btn" data-wrap-mode="tight" title="Tight" aria-label="Tight" aria-pressed="false">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" y1="4.5" x2="21" y2="4.5"></line><line x1="3" y1="9" x2="8.5" y2="9"></line><line x1="15.5" y1="9" x2="21" y2="9"></line><line x1="3" y1="14" x2="6.5" y2="14"></line><line x1="17.5" y1="14" x2="21" y2="14"></line><line x1="3" y1="19" x2="21" y2="19"></line><polygon points="12,7 16,15.5 8,15.5" fill="var(--ui-theme-color,#007670)" stroke="var(--ui-theme-color,#007670)"></polygon></svg>
                    </button>
                    <button type="button" class="op-fp-wrap-mode-btn" data-wrap-mode="through" title="Through" aria-label="Through" aria-pressed="false">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" y1="4.5" x2="21" y2="4.5"></line><line x1="3" y1="9" x2="7.5" y2="9"></line><line x1="16.5" y1="9" x2="21" y2="9"></line><line x1="3" y1="12" x2="9.5" y2="12"></line><line x1="14.5" y1="12" x2="21" y2="12"></line><line x1="3" y1="15" x2="7.5" y2="15"></line><line x1="16.5" y1="15" x2="21" y2="15"></line><line x1="3" y1="19" x2="21" y2="19"></line><polygon points="9,7.5 15,7.5 12.5,12 15,16.5 9,16.5 11.5,12" fill="var(--ui-theme-color,#007670)" stroke="var(--ui-theme-color,#007670)"></polygon></svg>
                    </button>
                    <button type="button" class="op-fp-wrap-mode-btn" data-wrap-mode="top-bottom" title="Top and Bottom" aria-label="Top and Bottom" aria-pressed="false">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" y1="4.5" x2="21" y2="4.5"></line><rect x="6.5" y="8" width="11" height="8" rx="1" fill="var(--ui-theme-color,#007670)" stroke="var(--ui-theme-color,#007670)"></rect><line x1="3" y1="19.5" x2="21" y2="19.5"></line></svg>
                    </button>
                </div>
                <div class="op-fp-wrap-actions">
                    <button type="button" class="op-fp-wrap-action-btn op-fp-wrap-edit-btn" title="Edit Wrap Points"><i class="fas fa-bezier-curve"></i><span>Edit Points</span></button>
                    <button type="button" class="op-fp-wrap-action-btn op-fp-wrap-more-btn" title="More Layout Options..."><i class="fas fa-sliders-h"></i><span>Options...</span></button>
                </div>
                <button type="button" class="op-fp-wrap-action-btn op-fp-wrap-reset-btn" style="display:none;"><i class="fas fa-undo"></i><span>Reset Wrap Points</span></button>
            </div>

            <div class="op-sidebar-section">
                <span class="op-section-label">Light & Tone</span>
                <div class="op-slider-row">
                    <div class="op-slider-meta"><span class="op-slider-name">Brightness</span><span class="op-slider-num" id="val-brightness">100%</span></div>
                    <input type="range" class="op-sidebar-slider" data-filter="brightness" min="0" max="200" value="100">
                </div>
                <div class="op-slider-row">
                    <div class="op-slider-meta"><span class="op-slider-name">Contrast</span><span class="op-slider-num" id="val-contrast">100%</span></div>
                    <input type="range" class="op-sidebar-slider" data-filter="contrast" min="0" max="200" value="100">
                </div>
            </div>

            <div class="op-sidebar-section">
                <span class="op-section-label">Color Settings</span>
                <div class="op-slider-row">
                    <div class="op-slider-meta"><span class="op-slider-name">Saturation</span><span class="op-slider-num" id="val-saturate">100%</span></div>
                    <input type="range" class="op-sidebar-slider" data-filter="saturate" min="0" max="200" value="100">
                </div>
                <div class="op-slider-row">
                    <div class="op-slider-meta"><span class="op-slider-name">Hue</span><span class="op-slider-num" id="val-hue-rotate">0°</span></div>
                    <input type="range" class="op-sidebar-slider" data-filter="hue-rotate" min="-180" max="180" value="0">
                </div>
                <div class="op-slider-row">
                    <div class="op-slider-meta"><span class="op-slider-name">Grayscale</span><span class="op-slider-num" id="val-grayscale">0%</span></div>
                    <input type="range" class="op-sidebar-slider" data-filter="grayscale" min="0" max="100" value="0">
                </div>
            </div>

            <div class="op-sidebar-section">
                <span class="op-section-label">Effects</span>
                <div class="op-slider-row">
                    <div class="op-slider-meta"><span class="op-slider-name">Blur</span><span class="op-slider-num" id="val-blur">0px</span></div>
                    <input type="range" class="op-sidebar-slider" data-filter="blur" min="0" max="10" value="0" step="0.5">
                </div>
                <div class="op-slider-row">
                    <div class="op-slider-meta"><span class="op-slider-name">Sepia</span><span class="op-slider-num" id="val-sepia">0%</span></div>
                    <input type="range" class="op-sidebar-slider" data-filter="sepia" min="0" max="100" value="0">
                </div>
                <div class="op-slider-row">
                    <div class="op-slider-meta"><span class="op-slider-name">Invert</span><span class="op-slider-num" id="val-invert">0%</span></div>
                    <input type="range" class="op-sidebar-slider" data-filter="invert" min="0" max="100" value="0">
                </div>
            </div>
            
            <div class="op-sidebar-section">
                <span class="op-section-label">Corners</span>
                <div class="op-slider-row">
                    <div class="op-slider-meta"><span class="op-slider-name">Rounded Corners</span><span class="op-slider-num" id="val-rounded-corners">0px</span></div>
                    <input type="range" class="op-sidebar-slider" data-filter="rounded-corners" min="0" max="100" value="0">
                </div>
            </div>
        </div>

        <!-- Tab 2: Picture Frame Settings (Separate Section) -->
        <div id="op-sidebar-frame-tab-pane" style="display:none;">
            <!-- Active Frame Controls -->
            <div id="op-frame-active-controls">
                <!-- Frame Style -->
                <div class="op-sidebar-section">
                    <span class="op-section-label">Frame Style</span>
                    <div class="op-custom-dropdown-container">
                        <div class="op-custom-select-trigger" id="op-frame-style-trigger" tabindex="0">
                            <span id="op-frame-style-label">Classic Natural Oak</span>
                            <div class="drop-arrow"><i class="fas fa-chevron-down"></i></div>
                        </div>
                        <div class="custom-dropdown op-frame-custom-dropdown" id="op-frame-style-dropdown" style="display:none; position:absolute; top:calc(100% + 4px); left:0; z-index:999999;">
                            <div class="op-dropdown-group-header">Wood & Timber</div>
                            <div class="op-frame-item font-item" data-value="oak_wood">Classic Natural Oak</div>
                            <div class="op-frame-item font-item" data-value="dark_walnut">Dark Walnut & Mahogany</div>
                            <div class="op-frame-item font-item" data-value="blonde_maple">Blonde Natural Maple</div>
                            <div class="op-frame-item font-item" data-value="shabby_chic">Distressed Barnwood</div>
                            <div class="op-frame-item font-item" data-value="cherry_wood">American Cherrywood</div>

                            <div class="op-dropdown-group-header">Ornate & Metal</div>
                            <div class="op-frame-item font-item" data-value="baroque_gold">Ornate Baroque Gold</div>
                            <div class="op-frame-item font-item" data-value="antique_silver">Burnished Antique Silver</div>
                            <div class="op-frame-item font-item" data-value="brushed_aluminum">Brushed Champagne Metal</div>
                            <div class="op-frame-item font-item" data-value="art_deco">Art Deco Brass & Enamel</div>

                            <div class="op-dropdown-group-header">Modern Gallery</div>
                            <div class="op-frame-item font-item" data-value="gallery_black">Museum Gallery Box (Black)</div>
                            <div class="op-frame-item font-item" data-value="studio_white">Studio Gallery Float (White)</div>
                            <div class="op-frame-item font-item" data-value="espresso_box">Espresso Gallery Shadowbox</div>

                            <div class="op-dropdown-group-header">Artistic & Novelty</div>
                            <div class="op-frame-item font-item" data-value="retro_plastic_teal">Retro Molded Plastic (Publisher Teal)</div>
                            <div class="op-frame-item font-item" data-value="retro_plastic_red">Retro Molded Plastic (Cherry Red)</div>
                            <div class="op-frame-item font-item" data-value="retro_plastic_yellow">Retro Molded Plastic (Sunshine Yellow)</div>
                            <div class="op-frame-item font-item" data-value="retro_plastic_blue">Retro Molded Plastic (Electric Blue)</div>
                            <div class="op-frame-item font-item" data-value="retro_plastic_green">Retro Molded Plastic (Emerald Green)</div>
                            <div class="op-frame-item font-item" data-value="retro_plastic_purple">Retro Molded Plastic (Royal Purple)</div>
                            <div class="op-frame-item font-item" data-value="retro_plastic_orange">Retro Molded Plastic (Tangerine Orange)</div>
                            <div class="op-frame-item font-item" data-value="retro_plastic_white">Retro Molded Plastic (Glossy White)</div>
                            <div class="op-frame-item font-item" data-value="retro_plastic_black">Retro Molded Plastic (Glossy Jet Black)</div>
                            <div class="op-frame-item font-item" data-value="scalloped_stamp">Vintage Postage Stamp</div>
                        </div>
                        <select class="op-sidebar-select" id="op-frame-style-select" style="display:none;">
                            <optgroup label="Wood & Timber">
                                <option value="oak_wood">Classic Natural Oak</option>
                                <option value="dark_walnut">Dark Walnut & Mahogany</option>
                                <option value="blonde_maple">Blonde Natural Maple</option>
                                <option value="shabby_chic">Distressed Barnwood</option>
                                <option value="cherry_wood">American Cherrywood</option>
                            </optgroup>
                            <optgroup label="Ornate & Metal">
                                <option value="baroque_gold">Ornate Baroque Gold</option>
                                <option value="antique_silver">Burnished Antique Silver</option>
                                <option value="brushed_aluminum">Brushed Champagne Metal</option>
                                <option value="art_deco">Art Deco Brass & Enamel</option>
                            </optgroup>
                            <optgroup label="Modern Gallery">
                                <option value="gallery_black">Museum Gallery Box (Black)</option>
                                <option value="studio_white">Studio Gallery Float (White)</option>
                                <option value="espresso_box">Espresso Gallery Shadowbox</option>
                            </optgroup>
                            <optgroup label="Artistic & Novelty">
                                <option value="retro_plastic_teal">Retro Molded Plastic (Publisher Teal)</option>
                                <option value="retro_plastic_red">Retro Molded Plastic (Cherry Red)</option>
                                <option value="retro_plastic_yellow">Retro Molded Plastic (Sunshine Yellow)</option>
                                <option value="retro_plastic_blue">Retro Molded Plastic (Electric Blue)</option>
                                <option value="retro_plastic_green">Retro Molded Plastic (Emerald Green)</option>
                                <option value="retro_plastic_purple">Retro Molded Plastic (Royal Purple)</option>
                                <option value="retro_plastic_orange">Retro Molded Plastic (Tangerine Orange)</option>
                                <option value="retro_plastic_white">Retro Molded Plastic (Glossy White)</option>
                                <option value="retro_plastic_black">Retro Molded Plastic (Glossy Jet Black)</option>
                                <option value="scalloped_stamp">Vintage Postage Stamp</option>
                            </optgroup>
                        </select>
                    </div>
                    <button type="button" id="op-frame-browse-gallery-btn" style="width:100%; margin-top:8px; padding:6px 10px; font-size:11px; font-weight:600; color:var(--ui-theme-color, #0f766e); background:rgba(15,118,110,0.08); border:1px dashed var(--ui-theme-color, #0f766e); border-radius:6px; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px;">
                        <i class="fas fa-th-large"></i> Browse Full Frame Gallery...
                    </button>
                </div>

                <!-- Frame Dimensions -->
                <div class="op-sidebar-section">
                    <span class="op-section-label">Frame Dimensions</span>
                    <div class="op-slider-row">
                        <div class="op-slider-meta">
                            <span class="op-slider-name">Frame Width</span>
                            <span class="op-slider-num" id="val-frame-width">24px</span>
                        </div>
                        <input type="range" class="op-sidebar-slider" id="op-frame-width-slider" min="8" max="54" step="2" value="24">
                    </div>
                </div>

                <!-- Matboard (Passe-Partout) -->
                <div class="op-sidebar-section">
                    <span class="op-section-label">Matboard (Passe-Partout)</span>
                    <label style="display:flex; align-items:center; gap:8px; font-size:12px; font-weight:600; color:#334155; cursor:pointer; margin-bottom:10px;">
                        <input type="checkbox" id="op-frame-mat-toggle" style="accent-color:var(--ui-theme-color, #0f766e);">
                        <span>Inner Matboard (Margin)</span>
                    </label>
                    <div id="op-frame-mat-details" style="display:none; flex-direction:column; gap:10px;">
                        <select class="op-sidebar-select" id="op-frame-mat-select">
                            <option value="studio_white">Studio White (Beveled)</option>
                            <option value="warm_cream">Warm Cream Linen</option>
                            <option value="charcoal">Museum Charcoal</option>
                            <option value="white_gold">White Mat with Gold Fillet</option>
                        </select>
                        <div class="op-slider-row">
                            <div class="op-slider-meta">
                                <span class="op-slider-name">Mat Width</span>
                                <span class="op-slider-num" id="val-frame-mat-width">16px</span>
                            </div>
                            <input type="range" class="op-sidebar-slider" id="op-frame-mat-slider" min="6" max="36" step="2" value="16">
                        </div>
                    </div>
                </div>

                <!-- Lighting & Fitting -->
                <div class="op-sidebar-section">
                    <span class="op-section-label">Lighting & Fitting</span>
                    <label style="display:flex; align-items:center; gap:8px; font-size:12px; font-weight:600; color:#334155; cursor:pointer; margin-bottom:12px;">
                        <input type="checkbox" id="op-frame-shadow-toggle" style="accent-color:var(--ui-theme-color, #0f766e);">
                        <span>3D Wall Drop Shadow</span>
                    </label>
                    <div style="display:flex; align-items:center; gap:12px; font-size:11px; color:#475569;">
                        <span style="font-weight:700;">Fitting:</span>
                        <label style="display:flex; align-items:center; gap:4px; cursor:pointer;">
                            <input type="radio" name="op-sidebar-fit" value="outside" style="accent-color:var(--ui-theme-color, #0f766e);"> Outside
                        </label>
                        <label style="display:flex; align-items:center; gap:4px; cursor:pointer;">
                            <input type="radio" name="op-sidebar-fit" value="inside" style="accent-color:var(--ui-theme-color, #0f766e);"> Inside
                        </label>
                    </div>
                </div>

                <!-- Remove Frame Action -->
                <div class="op-sidebar-section" style="padding:12px;">
                    <button type="button" id="op-frame-remove-btn" style="width:100%; padding:8px 12px; background:#fff1f2; color:#e11d48; border:1px solid #fecdd3; border-radius:8px; font-size:12px; font-weight:700; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:6px; transition:all 0.15s ease;">
                        <i class="fas fa-trash-alt"></i> Remove Frame
                    </button>
                </div>
            </div>

            <!-- Empty State (when image has NO frame) -->
            <div id="op-frame-empty-controls" style="display:none; text-align:center; padding:10px 0;">
                <div class="op-sidebar-section" style="padding:22px 14px;">
                    <i class="fas fa-border-style" style="font-size:32px; color:var(--ui-theme-color, #0f766e); opacity:0.6; margin-bottom:12px; display:block;"></i>
                    <div style="font-size:13px; font-weight:700; color:#1e293b; margin-bottom:6px;">No Frame Attached</div>
                    <div style="font-size:11px; color:#64748b; line-height:1.4; margin-bottom:16px;">Add a realistic wood, metallic, gallery, or plastic artistic frame to this image.</div>
                    <button type="button" id="op-frame-add-dialog-btn" style="width:100%; padding:9px 14px; background:var(--ui-theme-color, #0f766e); color:#ffffff; border:none; border-radius:8px; font-size:12px; font-weight:700; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:8px; box-shadow:0 2px 6px rgba(15,118,110,0.25);">
                        <i class="fas fa-plus"></i> Choose Picture Frame...
                    </button>
                </div>
            </div>
        </div>`;
    document.body.appendChild(panel);

    // 3. Logic
    const vp = document.getElementById('viewport') || document.getElementById('workspace');

    // Helper to sync visibility based on selection and user preference
    const refreshVisibility = (el) => {
        const contentImg = window.getElementContentImage ? window.getElementContentImage(el) : Array.from((el && el.querySelectorAll) ? el.querySelectorAll('img') : []).find(img => !img.closest('.element-border-art, .border-art-wrapper, #native-border-art-border'));
        if (el && (contentImg || el.getAttribute('data-type') === 'emoji')) {
            if (document.getElementById('op-dimensions-sidebar')?.classList.contains('visible')) {
                if (panel.classList.contains('visible')) panel.classList.remove('visible');
                if (expander.classList.contains('visible')) expander.classList.remove('visible');
                if (typeof window.syncWorkspaceLayout === 'function') window.syncWorkspaceLayout();
                return;
            }
            const isBetaWordArt = el.querySelector('.beta-wa-img') !== null;
            const titleEl = panel.querySelector('.op-sidebar-title');
            if (titleEl) titleEl.innerText = isBetaWordArt ? 'Format WordArt' : 'Format Picture';
            if (userCollapsed) {
                if (panel.classList.contains('visible')) panel.classList.remove('visible');
                if (!expander.classList.contains('visible')) expander.classList.add('visible');
            } else {
                if (!panel.classList.contains('visible')) panel.classList.add('visible');
                if (expander.classList.contains('visible')) expander.classList.remove('visible');
            }
            if (typeof window.syncWorkspaceLayout === 'function') window.syncWorkspaceLayout();
            // Sync slider values
            document.querySelectorAll('.op-sidebar-slider').forEach(s => {
                const f = s.dataset.filter;
                let v = el.getAttribute(`data-filter-${f}`);
                if (v === null || v === undefined) {
                    if (f === 'transparency') {
                        const img = contentImg;
                        if (img && img.style.opacity !== '' && img.style.opacity !== undefined) {
                            v = Math.round((1 - parseFloat(img.style.opacity)) * 100);
                        } else {
                            v = 0;
                        }
                    } else if (f === 'rounded-corners') {
                        const rawR = el.getAttribute('data-rounded-corners') || (contentImg ? (contentImg.getAttribute('data-rounded-corners') || contentImg.style.borderRadius) : null) || el.style.borderRadius;
                        v = rawR ? (parseInt(rawR) || 0) : 0;
                    } else {
                        v = (['brightness','contrast','saturate'].includes(f)?100:0);
                    }
                }
                s.value = v; 
                const txt = document.getElementById(`val-${f}`);
                if(txt) txt.innerText = v + (f==='hue-rotate'?'°':(f==='blur'||f==='rounded-corners')?'px':'%');
                if (typeof window.updateSliderFill === 'function') window.updateSliderFill(s);
            });
            syncFrameInputs(el);
            if (typeof window.syncAspectLockUI === 'function') {
                window.syncAspectLockUI(el);
            }
            if (window.TextWrapEngine && typeof window.TextWrapEngine.syncUI === 'function') {
                window.TextWrapEngine.syncUI(el);
            }
        } else {
            if (panel.classList.contains('visible')) panel.classList.remove('visible');
            if (expander.classList.contains('visible')) expander.classList.remove('visible');
            if (typeof window.syncWorkspaceLayout === 'function') window.syncWorkspaceLayout();
        }
    };

    const apply = (el) => {
        const contentImg = window.getElementContentImage ? window.getElementContentImage(el) : Array.from((el && el.querySelectorAll) ? el.querySelectorAll('img') : []).find(img => !img.closest('.element-border-art, .border-art-wrapper, #native-border-art-border'));
        const img = contentImg || (el.getAttribute('data-type') === 'emoji' ? el.querySelector('svg') : null); if(!img) return;
        const get = (f, d) => el.getAttribute(`data-filter-${f}`) || d;
        img.style.filter = `brightness(${get('brightness',100)}%) contrast(${get('contrast',100)}%) saturate(${get('saturate',100)}%) hue-rotate(${get('hue-rotate',0)}deg) blur(${get('blur',0)}px) sepia(${get('sepia',0)}%) grayscale(${get('grayscale',0)}%) invert(${get('invert',0)}%)`;
        img.style.opacity = 1 - (get('transparency',0) / 100);

        const curIdx = (typeof state !== 'undefined' && state.currentPageIndex !== undefined) ? state.currentPageIndex : 0;
        const activeThumb = document.getElementById('thumb-' + curIdx);
        if (activeThumb && el.id) {
            const tEl = activeThumb.querySelector(`[data-target-id="${el.id}"]`);
            if (tEl) {
                const tImg = tEl.querySelector('img');
                if (tImg) {
                    tImg.style.filter = img.style.filter;
                    tImg.style.opacity = img.style.opacity;
                }
            }
        }
    };

    const applyRoundedCorners = (el, v) => {
        if (!el) return;
        const contentImg = window.getElementContentImage ? window.getElementContentImage(el) : Array.from((el && el.querySelectorAll) ? el.querySelectorAll('img') : []).find(img => !img.closest('.element-border-art, .border-art-wrapper, #native-border-art-border'));
        const img = contentImg || (el.getAttribute('data-type') === 'emoji' ? el.querySelector('svg') : null);
        const content = el.querySelector('.element-content');
        const num = parseInt(v) || 0;
        
        if (num <= 0) {
            if (img) {
                img.style.clipPath = 'none';
                img.style.webkitClipPath = 'none';
                img.style.borderRadius = '';
                img.removeAttribute('data-rounded-corners');
            }
            el.removeAttribute('data-rounded-corners');
            el.style.borderRadius = '';
            if (content) {
                content.style.clipPath = '';
                content.style.webkitClipPath = '';
                content.style.borderRadius = '';
            }
        } else {
            const radStr = `${num}px`;
            const clip = `inset(0 round ${radStr})`;
            if (img) {
                img.style.clipPath = clip;
                img.style.webkitClipPath = clip;
                img.style.borderRadius = radStr;
                img.setAttribute('data-rounded-corners', radStr);
            }
            el.setAttribute('data-rounded-corners', radStr);
            el.style.borderRadius = radStr;
            if (content) {
                content.style.clipPath = '';
                content.style.webkitClipPath = '';
                content.style.borderRadius = radStr;
                content.style.overflow = 'visible';
            }
            el.style.overflow = 'visible';
        }

        const curIdx = (typeof state !== 'undefined' && state.currentPageIndex !== undefined) ? state.currentPageIndex : 0;
        const activeThumb = document.getElementById('thumb-' + curIdx);
        if (activeThumb && el.id) {
            const tEl = activeThumb.querySelector(`[data-target-id="${el.id}"]`);
            if (tEl) {
                const tImg = tEl.querySelector('img');
                if (tImg) {
                    if (num <= 0) {
                        tImg.style.clipPath = 'none';
                        tImg.style.webkitClipPath = 'none';
                        tImg.style.borderRadius = '';
                    } else {
                        const radStr = `${num}px`;
                        tImg.style.clipPath = `inset(0 round ${radStr})`;
                        tImg.style.webkitClipPath = `inset(0 round ${radStr})`;
                        tImg.style.borderRadius = radStr;
                    }
                }
            }
        }
    };

    const fpAspectToggle = panel.querySelector('#fp-lock-aspect-ratio');
    if (fpAspectToggle) {
        fpAspectToggle.addEventListener('change', (e) => {
            if (!state.selectedEl) return;
            if (window.DimensionControlService && typeof window.DimensionControlService.toggleAspectLock === 'function') {
                window.DimensionControlService.toggleAspectLock(e.target.checked);
            } else if (typeof ContextRibbonActions !== 'undefined' && typeof ContextRibbonActions.toggleAspectLock === 'function') {
                ContextRibbonActions.toggleAspectLock(e.target.checked);
            }
        });
    }

    const fpWrapCard = panel.querySelector('.op-fp-wrap-card');
    if (fpWrapCard) {
        fpWrapCard.querySelectorAll('.op-fp-wrap-mode-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                if (window.TextWrapEngine && typeof window.TextWrapEngine.setWrapMode === 'function') {
                    window.TextWrapEngine.setWrapMode(btn.getAttribute('data-wrap-mode'));
                }
            });
        });
        const fpWrapEditBtn = fpWrapCard.querySelector('.op-fp-wrap-edit-btn');
        if (fpWrapEditBtn) {
            fpWrapEditBtn.addEventListener('click', () => {
                if (window.TextWrapEngine && typeof window.TextWrapEngine.toggleWrapPointsEdit === 'function') {
                    window.TextWrapEngine.toggleWrapPointsEdit();
                }
            });
        }
        const fpWrapMoreBtn = fpWrapCard.querySelector('.op-fp-wrap-more-btn');
        if (fpWrapMoreBtn) {
            fpWrapMoreBtn.addEventListener('click', () => {
                if (window.TextWrapEngine && typeof window.TextWrapEngine.openLayoutOptionsModal === 'function') {
                    window.TextWrapEngine.openLayoutOptionsModal();
                }
            });
        }
        const fpWrapResetBtn = fpWrapCard.querySelector('.op-fp-wrap-reset-btn');
        if (fpWrapResetBtn) {
            fpWrapResetBtn.addEventListener('click', () => {
                if (window.TextWrapEngine && typeof window.TextWrapEngine.resetWrapPoints === 'function') {
                    window.TextWrapEngine.resetWrapPoints();
                }
            });
        }
    }

    document.querySelectorAll('.op-sidebar-slider').forEach(s => {
        if (typeof window.updateSliderFill === 'function') window.updateSliderFill(s);
        s.addEventListener('input', e => {
            if (typeof window.updateSliderFill === 'function') window.updateSliderFill(e.target);
            if(!state.selectedEl) return;
            const f = e.target.dataset.filter, v = e.target.value;
            if (f === 'rounded-corners') {
                applyRoundedCorners(state.selectedEl, v);
                if (window.TextWrapEngine && typeof window.TextWrapEngine.scheduleRefresh === 'function') {
                    window.TextWrapEngine.scheduleRefresh(document.getElementById('paper'));
                }
            } else {
                state.selectedEl.setAttribute(`data-filter-${f}`, v);
                apply(state.selectedEl);
            }
            const txt = document.getElementById(`val-${f}`);
            if(txt) txt.innerText = v + (f==='hue-rotate'?'°':(f==='blur'||f==='rounded-corners')?'px':'%');
        });
        s.addEventListener('change', (e) => {
            if (e.target && e.target.dataset && e.target.dataset.filter === 'rounded-corners' && window.TextWrapEngine && typeof window.TextWrapEngine.scheduleRefresh === 'function') {
                window.TextWrapEngine.scheduleRefresh(document.getElementById('paper'), { immediate: true });
            }
            if(window.pushHistory) pushHistory();
        });
    });

    document.getElementById('filter-reset-btn').addEventListener('click', () => {
        if(!state.selectedEl) return;
        document.querySelectorAll('.op-sidebar-slider').forEach(s => {
            const f = s.dataset.filter, d = (['brightness','contrast','saturate'].includes(f)?100:0);
            if (f === 'rounded-corners') {
                applyRoundedCorners(state.selectedEl, 0);
            } else {
                state.selectedEl.removeAttribute(`data-filter-${f}`);
            }
            s.value = d; 
            const txt = document.getElementById(`val-${f}`);
            if(txt) txt.innerText = d + (f==='hue-rotate'?'°':(f==='blur'||f==='rounded-corners')?'px':'%');
            if (typeof window.updateSliderFill === 'function') window.updateSliderFill(s);
        });
        apply(state.selectedEl);
        if(window.pushHistory) pushHistory();
    });

    document.getElementById('filter-close-btn').addEventListener('click', () => { 
        userCollapsed = true; 
        refreshVisibility(state.selectedEl);
    });

    document.getElementById('op-sidebar-expander').addEventListener('click', () => { 
        userCollapsed = false; 
        if (typeof window.retractOtherSidebars === 'function') window.retractOtherSidebars('op-image-sidebar');
        refreshVisibility(state.selectedEl);
    });


    // Tab switching logic for Format Picture sidebar
    const tabPicBtn = panel.querySelector('#op-tab-pic-btn');
    const tabFrameBtn = panel.querySelector('#op-tab-frame-btn');
    const picTabPane = panel.querySelector('#op-sidebar-pic-tab-pane');
    const frameTabPane = panel.querySelector('#op-sidebar-frame-tab-pane');

    const switchSidebarTab = (tab) => {
        if (tab === 'frame') {
            if (tabFrameBtn) tabFrameBtn.classList.add('active');
            if (tabPicBtn) tabPicBtn.classList.remove('active');
            if (frameTabPane) frameTabPane.style.display = 'block';
            if (picTabPane) picTabPane.style.display = 'none';
            if (state.selectedEl) syncFrameInputs(state.selectedEl);
        } else {
            if (tabPicBtn) tabPicBtn.classList.add('active');
            if (tabFrameBtn) tabFrameBtn.classList.remove('active');
            if (picTabPane) picTabPane.style.display = 'block';
            if (frameTabPane) frameTabPane.style.display = 'none';
        }
    };

    if (tabPicBtn) tabPicBtn.onclick = () => switchSidebarTab('pic');
    if (tabFrameBtn) tabFrameBtn.onclick = () => switchSidebarTab('frame');

    // Sync frame inputs helper
    const syncFrameInputs = (el) => {
        if (!el || !panel) return;
        const config = window.PictureFrameEngine ? window.PictureFrameEngine.getFrameConfig(el) : null;
        const activeBlock = panel.querySelector('#op-frame-active-controls');
        const emptyBlock = panel.querySelector('#op-frame-empty-controls');
        const tabIndicator = panel.querySelector('#op-frame-tab-indicator');

        if (config) {
            if (activeBlock) activeBlock.style.display = 'block';
            if (emptyBlock) emptyBlock.style.display = 'none';
            if (tabIndicator) tabIndicator.style.display = 'inline-block';

            const styleSelect = panel.querySelector('#op-frame-style-select');
            const canonicalId = (window.PictureFrameEngine && window.PictureFrameEngine.normalizeFrameId) ? window.PictureFrameEngine.normalizeFrameId(config.frameId) : config.frameId;
            if (styleSelect) styleSelect.value = canonicalId;

            const triggerLabel = panel.querySelector('#op-frame-style-label');
            const presetObj = window.PictureFrameEngine ? window.PictureFrameEngine.getPresetById(canonicalId) : null;
            if (triggerLabel && presetObj) {
                triggerLabel.innerText = presetObj.name;
            }
            const frameDropdown = panel.querySelector('#op-frame-style-dropdown');
            if (frameDropdown) {
                frameDropdown.querySelectorAll('.op-frame-item').forEach(it => {
                    if (it.getAttribute('data-value') === canonicalId) it.classList.add('highlighted');
                    else it.classList.remove('highlighted');
                });
            }

            const wSlider = panel.querySelector('#op-frame-width-slider');
            const wVal = panel.querySelector('#val-frame-width');
            if (wSlider) {
                wSlider.value = config.frameWidth;
                if (typeof window.updateSliderFill === 'function') window.updateSliderFill(wSlider);
            }
            if (wVal) wVal.innerText = config.frameWidth + 'px';

            const matToggle = panel.querySelector('#op-frame-mat-toggle');
            const matDetails = panel.querySelector('#op-frame-mat-details');
            const hasMat = (config.matId && config.matId !== 'none' && config.matWidth > 0);
            if (matToggle) matToggle.checked = hasMat;
            if (matDetails) matDetails.style.display = hasMat ? 'flex' : 'none';

            const matSelect = panel.querySelector('#op-frame-mat-select');
            if (matSelect && config.matId && config.matId !== 'none') matSelect.value = config.matId;

            const matLabel = panel.querySelector('#op-frame-mat-label');
            const matPresets = window.PictureFrameEngine ? window.PictureFrameEngine.getMatPresets() : [];
            const currentMatObj = matPresets.find(m => m.id === (config.matId || 'studio_white')) || matPresets[1];
            if (matLabel && currentMatObj) {
                matLabel.innerText = currentMatObj.name;
            }
            const matDropdown = panel.querySelector('#op-frame-mat-dropdown');
            if (matDropdown) {
                matDropdown.querySelectorAll('.op-frame-mat-item').forEach(it => {
                    if (it.getAttribute('data-value') === config.matId) it.classList.add('highlighted');
                    else it.classList.remove('highlighted');
                });
            }

            const matSlider = panel.querySelector('#op-frame-mat-slider');
            const matVal = panel.querySelector('#val-frame-mat-width');
            if (matSlider) {
                matSlider.value = config.matWidth || 16;
                if (typeof window.updateSliderFill === 'function') window.updateSliderFill(matSlider);
            }
            if (matVal) matVal.innerText = (config.matWidth || 16) + 'px';

            const shadowToggle = panel.querySelector('#op-frame-shadow-toggle');
            if (shadowToggle) shadowToggle.checked = !!config.hasShadow;

            const fitRadios = panel.querySelectorAll('input[name="op-sidebar-fit"]');
            fitRadios.forEach(r => { r.checked = (r.value === config.fitMode); });
        } else {
            if (activeBlock) activeBlock.style.display = 'none';
            if (emptyBlock) emptyBlock.style.display = 'block';
            if (tabIndicator) tabIndicator.style.display = 'none';
        }
    };

    window.syncFormatPictureSidebarFrame = function(el) {
        if (el && el === state.selectedEl) {
            syncFrameInputs(el);
            if (typeof window.syncAspectLockUI === 'function') {
                window.syncAspectLockUI(el);
            }
            if (window.TextWrapEngine && typeof window.TextWrapEngine.syncUI === 'function') {
                window.TextWrapEngine.syncUI(el);
            }
            if (el.classList.contains('has-picture-frame') && panel.classList.contains('visible')) {
                switchSidebarTab('frame');
            } else if (!el.classList.contains('has-picture-frame')) {
                switchSidebarTab('pic');
            }
        }
    };

    // Frame Style Trigger & Custom Dropdown (matching Font dropdown UI)
    const frameStyleTrigger = panel.querySelector('#op-frame-style-trigger');
    const frameStyleDropdown = panel.querySelector('#op-frame-style-dropdown');
    const frameSelect = panel.querySelector('#op-frame-style-select');

    if (frameStyleTrigger && frameStyleDropdown) {
        frameStyleTrigger.addEventListener('click', (e) => {
            e.stopPropagation();
            const isOpen = frameStyleDropdown.style.display === 'block';
            document.querySelectorAll('.custom-dropdown').forEach(d => d.style.display = 'none');
            panel.querySelectorAll('.op-custom-select-trigger').forEach(t => t.classList.remove('active'));
            if (!isOpen) {
                frameStyleDropdown.style.display = 'block';
                frameStyleTrigger.classList.add('active');
                const hl = frameStyleDropdown.querySelector('.op-frame-item.highlighted');
                if (hl) hl.scrollIntoView({ block: 'nearest' });
            }
        });

        frameStyleDropdown.querySelectorAll('.op-frame-item').forEach(item => {
            item.addEventListener('click', (e) => {
                e.stopPropagation();
                const val = item.getAttribute('data-value');
                frameStyleDropdown.style.display = 'none';
                frameStyleTrigger.classList.remove('active');
                if (frameSelect) {
                    frameSelect.value = val;
                    frameSelect.dispatchEvent(new Event('change'));
                }
            });
        });
    }

    if (frameSelect) {
        frameSelect.addEventListener('change', (e) => {
            if (!state.selectedEl || !window.PictureFrameEngine) return;
            const cfg = window.PictureFrameEngine.getFrameConfig(state.selectedEl) || { frameWidth: 24, matId: 'none', matWidth: 0, hasShadow: true, fitMode: 'outside' };
            cfg.frameId = (window.PictureFrameEngine && window.PictureFrameEngine.normalizeFrameId) ? window.PictureFrameEngine.normalizeFrameId(e.target.value) : e.target.value;
            window.PictureFrameEngine.applyFrame(state.selectedEl, cfg);
        });
    }

    // Matboard Style Trigger & Custom Dropdown
    const matTrigger = panel.querySelector('#op-frame-mat-trigger');
    const matDropdown = panel.querySelector('#op-frame-mat-dropdown');
    const matSelect = panel.querySelector('#op-frame-mat-select');

    if (matTrigger && matDropdown) {
        matTrigger.addEventListener('click', (e) => {
            e.stopPropagation();
            const isOpen = matDropdown.style.display === 'block';
            document.querySelectorAll('.custom-dropdown').forEach(d => d.style.display = 'none');
            panel.querySelectorAll('.op-custom-select-trigger').forEach(t => t.classList.remove('active'));
            if (!isOpen) {
                matDropdown.style.display = 'block';
                matTrigger.classList.add('active');
                const hl = matDropdown.querySelector('.op-frame-mat-item.highlighted');
                if (hl) hl.scrollIntoView({ block: 'nearest' });
            }
        });

        matDropdown.querySelectorAll('.op-frame-mat-item').forEach(item => {
            item.addEventListener('click', (e) => {
                e.stopPropagation();
                const val = item.getAttribute('data-value');
                matDropdown.style.display = 'none';
                matTrigger.classList.remove('active');
                if (matSelect) {
                    matSelect.value = val;
                    matSelect.dispatchEvent(new Event('change'));
                }
            });
        });
    }

    // Frame Width Slider
    const frameWidthSlider = panel.querySelector('#op-frame-width-slider');
    if (frameWidthSlider) {
        if (typeof window.updateSliderFill === 'function') window.updateSliderFill(frameWidthSlider);
        frameWidthSlider.addEventListener('input', (e) => {
            if (!state.selectedEl || !window.PictureFrameEngine) return;
            const val = parseInt(e.target.value) || 24;
            const txt = panel.querySelector('#val-frame-width');
            if (txt) txt.innerText = val + 'px';
            if (typeof window.updateSliderFill === 'function') window.updateSliderFill(e.target);
            const cfg = window.PictureFrameEngine.getFrameConfig(state.selectedEl);
            if (cfg) {
                cfg.frameWidth = val;
                window.PictureFrameEngine.applyFrame(state.selectedEl, cfg, true);
            }
        });
        frameWidthSlider.addEventListener('change', () => {
            if (typeof window.pushHistory === 'function') window.pushHistory();
        });
    }

    // Matboard Toggle
    const matToggle = panel.querySelector('#op-frame-mat-toggle');
    const matDetails = panel.querySelector('#op-frame-mat-details');
    if (matToggle) {
        matToggle.addEventListener('change', (e) => {
            if (!state.selectedEl || !window.PictureFrameEngine) return;
            const isChecked = e.target.checked;
            if (matDetails) matDetails.style.display = isChecked ? 'flex' : 'none';
            const cfg = window.PictureFrameEngine.getFrameConfig(state.selectedEl);
            if (cfg) {
                if (isChecked) {
                    const sel = panel.querySelector('#op-frame-mat-select');
                    const slider = panel.querySelector('#op-frame-mat-slider');
                    cfg.matId = (sel && sel.value) ? sel.value : 'studio_white';
                    cfg.matWidth = (slider && parseInt(slider.value)) ? parseInt(slider.value) : 16;
                } else {
                    cfg.matId = 'none';
                    cfg.matWidth = 0;
                }
                window.PictureFrameEngine.applyFrame(state.selectedEl, cfg);
            }
        });
    }

    // Matboard Select
    if (matSelect) {
        matSelect.addEventListener('change', (e) => {
            if (!state.selectedEl || !window.PictureFrameEngine) return;
            const cfg = window.PictureFrameEngine.getFrameConfig(state.selectedEl);
            if (cfg) {
                cfg.matId = e.target.value;
                window.PictureFrameEngine.applyFrame(state.selectedEl, cfg);
            }
        });
    }

    // Matboard Width Slider
    const matSlider = panel.querySelector('#op-frame-mat-slider');
    if (matSlider) {
        if (typeof window.updateSliderFill === 'function') window.updateSliderFill(matSlider);
        matSlider.addEventListener('input', (e) => {
            if (!state.selectedEl || !window.PictureFrameEngine) return;
            const val = parseInt(e.target.value) || 16;
            const txt = panel.querySelector('#val-frame-mat-width');
            if (txt) txt.innerText = val + 'px';
            if (typeof window.updateSliderFill === 'function') window.updateSliderFill(e.target);
            const cfg = window.PictureFrameEngine.getFrameConfig(state.selectedEl);
            if (cfg) {
                cfg.matWidth = val;
                window.PictureFrameEngine.applyFrame(state.selectedEl, cfg, true);
            }
        });
        matSlider.addEventListener('change', () => {
            if (typeof window.pushHistory === 'function') window.pushHistory();
        });
    }

    // Shadow Toggle
    const shadowToggle = panel.querySelector('#op-frame-shadow-toggle');
    if (shadowToggle) {
        shadowToggle.addEventListener('change', (e) => {
            if (!state.selectedEl || !window.PictureFrameEngine) return;
            const cfg = window.PictureFrameEngine.getFrameConfig(state.selectedEl);
            if (cfg) {
                cfg.hasShadow = e.target.checked;
                window.PictureFrameEngine.applyFrame(state.selectedEl, cfg);
            }
        });
    }

    // Fitting Radio
    panel.querySelectorAll('input[name="op-sidebar-fit"]').forEach(r => {
        r.addEventListener('change', (e) => {
            if (!state.selectedEl || !window.PictureFrameEngine) return;
            const cfg = window.PictureFrameEngine.getFrameConfig(state.selectedEl);
            if (cfg) {
                cfg.fitMode = e.target.value;
                window.PictureFrameEngine.applyFrame(state.selectedEl, cfg);
            }
        });
    });

    // Remove Frame Button
    const removeBtn = panel.querySelector('#op-frame-remove-btn');
    if (removeBtn) {
        removeBtn.addEventListener('click', () => {
            if (!state.selectedEl || !window.PictureFrameEngine) return;
            window.PictureFrameEngine.removeFrame(state.selectedEl);
            syncFrameInputs(state.selectedEl);
        });
    }

    // Browse Gallery Buttons
    const openGalleryHandler = () => {
        if (typeof showPictureFrameModal === 'function') {
            showPictureFrameModal();
        }
    };
    const browseBtn = panel.querySelector('#op-frame-browse-gallery-btn');
    const addDialogBtn = panel.querySelector('#op-frame-add-dialog-btn');
    if (browseBtn) browseBtn.addEventListener('click', openGalleryHandler);
    if (addDialogBtn) addDialogBtn.addEventListener('click', openGalleryHandler);

    const hookSelection = () => {
        if(window.selectElement && !window.selectElement._filterHookedSys) {
            const oldSel = window.selectElement;
            window.selectElement = function(el) {
                oldSel.apply(this, arguments);
                try { refreshVisibility(el); } catch(e){}
            };
            window.selectElement._filterHookedSys = true;
        }
        if(window.deselect && !window.deselect._filterHookedSys) {
            const oldDes = window.deselect;
            window.deselect = () => { 
                oldDes(); 
                if (window._isTransitioningSelection) return;
                try { refreshVisibility(null); } catch(e){}
            };
            window.deselect._filterHookedSys = true;
        }
    };
    hookSelection();
    setTimeout(hookSelection, 500);
    setTimeout(hookSelection, 1000);
})();


(function lockGlobalWorkspaceAnimation() {
    const viewport = document.getElementById('viewport');
    if (!viewport) return;

    if (!window.syncWorkspaceLayout) {
        window.syncWorkspaceLayout = function() {
            if (!viewport) return;
            if (window._isTransitioningSelection) return;

            const activeSidebar = document.querySelector('#op-image-sidebar.visible, #op-wordart-sidebar.visible, .sidebar-panel.visible');
            const sidebarWidth = 290;
            const screenWidth = window.innerWidth;
            const minContentWidth = 950; 

            if (activeSidebar && screenWidth < sidebarWidth + minContentWidth) {
                const targetWidth = `calc(100% - ${sidebarWidth}px)`;
                const targetMargin = sidebarWidth + 'px';
                if (viewport.style.width !== targetWidth || viewport.style.marginRight !== targetMargin) {
                    viewport.style.setProperty('margin-right', targetMargin, 'important');
                    viewport.style.setProperty('width', targetWidth, 'important');
                }
            } else {
                if (viewport.style.width !== '100%' || viewport.style.marginRight !== '0px') {
                    viewport.style.setProperty('margin-right', '0px', 'important');
                    viewport.style.setProperty('width', '100%', 'important');
                }
            }
        };
    }

    const observer = new MutationObserver((mutations) => {
        let shouldSync = false;
        
        for (let m of mutations) {
            if (m.target.id === 'op-image-sidebar' || m.target.id === 'op-wordart-sidebar' || m.target.classList.contains('sidebar-panel')) {
                shouldSync = true;
                break;
            }
        }

        if (shouldSync) {
            if (window._isTransitioningSelection) return;
            window.syncWorkspaceLayout();
        }
    });

    observer.observe(document.body, { 
        attributes: true, 
        attributeFilter: ['class'],
        subtree: true 
    });

    window.addEventListener('resize', () => {
        if (typeof window.syncWorkspaceLayout === 'function') window.syncWorkspaceLayout();
    });
})();


(function installSidebarWordArt() {
    let waUserCollapsed = false;

    // Helper functions for units and defaults
    const getDef = (f) => {
        if(f === 'lineHeight') return 1.2;
        if(f === 'fontWeight') return 400;
        if(f === 'shadowX' || f === 'shadowY') return 2;
        if(f === 'saturate') return 100; 
        return 0;
    };

    const getUnit = (f) => {
        if (['blur', 'spacing', 'wordSpacing', 'shadowX', 'shadowY'].includes(f)) return 'px';
        if (['opacity', 'saturate'].includes(f)) return '%';
        if (f === 'hue') return '°';
        if (f === 'lineHeight') return 'x';
        return ''; 
    };

    // --- CORE FEATURE: Vector Text Warping Engine ---
    const applyWordArtShape = (target, shape) => {
        // 1. Store the original raw text forever so we can always regenerate
        if (!target.dataset.origText) {
            target.dataset.origText = target.innerText.trim();
        }
        const text = target.dataset.origText;
        
        // 2. If 'none', revert to plain text
        if (!shape || shape === 'none') {
            target.innerHTML = text;
            target.style.display = 'inline-block';
            return;
        }

        // 3. Generate SVG dynamically
        const svgNS = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(svgNS, "svg");
        svg.style.width = "100%";
        svg.style.height = "100%";
        svg.style.minWidth = "150px"; 
        svg.style.minHeight = "80px";
        svg.style.overflow = "visible"; // Prevents bounding box clipping
        
        const defs = document.createElementNS(svgNS, "defs");
        const path = document.createElementNS(svgNS, "path");
        const pathId = "wa-path-" + Math.random().toString(36).substr(2, 9);
        path.id = pathId;
        
        let pathD = "";
        if (shape === 'arch-up') {
            svg.setAttribute("viewBox", "0 0 200 100");
            pathD = "M 10,90 Q 100,-20 190,90"; 
        } else if (shape === 'arch-down') {
            svg.setAttribute("viewBox", "0 0 200 100");
            pathD = "M 10,10 Q 100,120 190,10";
        } else if (shape === 'circle') {
            svg.setAttribute("viewBox", "0 0 200 200");
            svg.style.minHeight = "150px";
            pathD = "M 100, 100 m -80, 0 a 80,80 0 1,1 160,0 a 80,80 0 1,1 -160,0";
        } else if (shape === 'wave') {
            svg.setAttribute("viewBox", "0 0 200 100");
            pathD = "M 10,50 Q 55,0 100,50 T 190,50";
        }

        path.setAttribute("d", pathD);
        path.setAttribute("fill", "transparent");
        defs.appendChild(path);
        svg.appendChild(defs);

        const textEl = document.createElementNS(svgNS, "text");
        textEl.setAttribute("fill", "currentColor"); // Inherits your current font color!
        textEl.style.fontFamily = "inherit";
        textEl.style.fontSize = "26px"; // Scales appropriately to viewBox
        textEl.style.fontWeight = "inherit";
        textEl.style.letterSpacing = "inherit";

        const textPath = document.createElementNS(svgNS, "textPath");
        textPath.setAttribute("href", "#" + pathId);
        textPath.setAttribute("startOffset", "50%");
        textPath.setAttribute("text-anchor", "middle");
        textPath.textContent = text;

        textEl.appendChild(textPath);
        svg.appendChild(textEl);

        target.innerHTML = '';
        target.appendChild(svg);
        target.style.display = 'flex'; 
    };

    const style = document.createElement('style');
    // CSS extracted to style.css
    document.head.appendChild(style);

    const expander = document.createElement('div');
    expander.id = 'op-wa-sidebar-expander';
    expander.innerHTML = '<i class="fas fa-font"></i>';
    document.body.appendChild(expander);

    const panel = document.createElement('div');
    panel.id = 'op-wordart-sidebar';
    panel.innerHTML = `<div class="op-sidebar-header">
            <span class="op-sidebar-title">Format WordArt</span>
            <div class="op-sidebar-top-btns">
                <button class="op-header-btn" id="wa-reset-btn" style="margin-right:8px" title="Reset All"><i class="fas fa-undo"></i></button>
                <button class="custom-dialog-close" id="wa-close-btn"><i class="fas fa-times"></i></button>
            </div>
        </div>
        
        <div class="op-sidebar-section">
            <span class="op-section-label">Text Shape</span>
            <div class="wa-shape-grid" id="wa-shape-controls">
                <button class="wa-shape-btn active" data-shape="none" title="Straight Text">
                    <svg viewBox="0 0 24 24"><text x="12" y="16" font-size="12" text-anchor="middle" font-weight="bold" fill="currentColor">ABC</text></svg>
                </button>
                <button class="wa-shape-btn" data-shape="arch-up" title="Arch Up">
                    <svg viewBox="0 0 24 24"><path d="M 4,16 Q 12,6 20,16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>
                </button>
                <button class="wa-shape-btn" data-shape="arch-down" title="Arch Down">
                    <svg viewBox="0 0 24 24"><path d="M 4,8 Q 12,18 20,8" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>
                </button>
                <button class="wa-shape-btn" data-shape="circle" title="Circle">
                    <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.5" stroke-dasharray="4 3"/></svg>
                </button>
                <button class="wa-shape-btn" data-shape="wave" title="Wave">
                    <svg viewBox="0 0 24 24"><path d="M 3,12 Q 7.5,6 12,12 T 21,12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>
                </button>
            </div>
        </div>

        <div class="op-sidebar-section">
            <span class="op-section-label">Color & Effects</span>
            <div class="op-slider-row">
                <div class="op-slider-meta"><span class="op-slider-name">Hue Shift</span><span class="op-slider-num" id="val-wa-hue">0°</span></div>
                <input type="range" class="wa-sidebar-input" data-waf="hue" min="-180" max="180" value="0" step="1">
            </div>
            <div class="op-slider-row">
                <div class="op-slider-meta"><span class="op-slider-name">Saturation</span><span class="op-slider-num" id="val-wa-saturate">100%</span></div>
                <input type="range" class="wa-sidebar-input" data-waf="saturate" min="0" max="200" value="100" step="1">
            </div>
            <div class="op-slider-row">
                <div class="op-slider-meta"><span class="op-slider-name">Transparency</span><span class="op-slider-num" id="val-wa-opacity">0%</span></div>
                <input type="range" class="wa-sidebar-input" data-waf="opacity" min="0" max="100" value="0">
            </div>
        </div>

        <div class="op-sidebar-section">
            <span class="op-section-label">Drop Shadow</span>
            <div class="op-slider-row">
                <div class="op-slider-meta"><span class="op-slider-name">Shadow X</span><span class="op-slider-num" id="val-wa-shadowX">2px</span></div>
                <input type="range" class="wa-sidebar-input" data-waf="shadowX" min="-50" max="50" value="2" step="1">
            </div>
            <div class="op-slider-row">
                <div class="op-slider-meta"><span class="op-slider-name">Shadow Y</span><span class="op-slider-num" id="val-wa-shadowY">2px</span></div>
                <input type="range" class="wa-sidebar-input" data-waf="shadowY" min="-50" max="50" value="2" step="1">
            </div>
            <div class="op-slider-row">
                <div class="op-slider-meta"><span class="op-slider-name">Shadow Blur</span><span class="op-slider-num" id="val-wa-blur">0px</span></div>
                <input type="range" class="wa-sidebar-input" data-waf="blur" min="0" max="25" value="0">
            </div>
        </div>

        <div class="op-sidebar-section">
            <span class="op-section-label">Typography</span>
            <div class="op-slider-row">
                <div class="op-slider-meta"><span class="op-slider-name">Font Weight</span><span class="op-slider-num" id="val-wa-fontWeight">400</span></div>
                <input type="range" class="wa-sidebar-input" data-waf="fontWeight" min="100" max="900" value="400" step="100">
            </div>
            <div class="op-slider-row">
                <div class="op-slider-meta"><span class="op-slider-name">Letter Spacing</span><span class="op-slider-num" id="val-wa-spacing">0px</span></div>
                <input type="range" class="wa-sidebar-input" data-waf="spacing" min="-10" max="50" value="0" step="1">
            </div>
            <div class="op-slider-row">
                <div class="op-slider-meta"><span class="op-slider-name">Word Spacing</span><span class="op-slider-num" id="val-wa-wordSpacing">0px</span></div>
                <input type="range" class="wa-sidebar-input" data-waf="wordSpacing" min="-20" max="50" value="0" step="1">
            </div>
            <div class="op-slider-row">
                <div class="op-slider-meta"><span class="op-slider-name">Line Height</span><span class="op-slider-num" id="val-wa-lineHeight">1.2x</span></div>
                <input type="range" class="wa-sidebar-input" data-waf="lineHeight" min="0.5" max="3" value="1.2" step="0.1">
            </div>
        </div>`;
    document.body.appendChild(panel);

    const refreshUI = (el) => {
        const isWA = el && (el.classList.contains('wa-text') || el.querySelector('.wa-text') || el.closest('.wa-wrapper'));
        if (isWA) {
            if (document.getElementById('op-dimensions-sidebar')?.classList.contains('visible')) {
                panel.classList.remove('visible');
                expander.classList.remove('visible');
                if (typeof window.syncWorkspaceLayout === 'function') window.syncWorkspaceLayout();
                return;
            }
            if (waUserCollapsed) {
                panel.classList.remove('visible');
                expander.classList.add('visible');
            } else {
                panel.classList.add('visible');
                expander.classList.remove('visible');
            }
            const target = el.querySelector('.wa-text') || el.closest('.wa-text') || (el.classList.contains('wa-text') ? el : null);
            if (target) {
                // Update Sliders
                panel.querySelectorAll('.wa-sidebar-input').forEach(input => {
                    const f = input.dataset.waf;
                    const attrVal = target.getAttribute(`data-waf-${f}`);
                    const v = attrVal !== null ? attrVal : getDef(f);
                    input.value = v;
                    document.getElementById(`val-wa-${f}`).innerText = v + getUnit(f);
                    if (typeof window.updateSliderFill === 'function') window.updateSliderFill(input);
                });
                
                // Update Shape Buttons
                const currentShape = target.getAttribute('data-waf-shape') || 'none';
                panel.querySelectorAll('.wa-shape-btn').forEach(btn => {
                    if(btn.dataset.shape === currentShape) btn.classList.add('active');
                    else btn.classList.remove('active');
                });
            }
        } else {
            panel.classList.remove('visible');
            expander.classList.remove('visible');
        }
    };

    setTimeout(() => {
        if (window.selectElement) {
            const originalSelect = window.selectElement;
            window.selectElement = function(el) {
                originalSelect.apply(this, arguments);
                if (window.healUncroppedImage) window.healUncroppedImage(el);
                if (el && (el.querySelector('.wa-text') || el.classList.contains('wa-text'))) {
                    document.getElementById('op-image-sidebar')?.classList.remove('visible');
                }
                refreshUI(el);
            };
        }
        if (window.deselect) {
            const originalDeselect = window.deselect;
            window.deselect = function() {
                originalDeselect.apply(this, arguments);
                if (window._isTransitioningSelection) return;
                refreshUI(null);
            };
        }
    }, 1500);

    // Sidebar Close / Expander
    document.getElementById('wa-close-btn').onclick = () => { waUserCollapsed = true; refreshUI(state.selectedEl); };
    expander.onclick = () => {
        waUserCollapsed = false;
        if (typeof window.retractOtherSidebars === 'function') window.retractOtherSidebars('op-wordart-sidebar');
        refreshUI(state.selectedEl);
    };

    // --- Shape Button Click Logic ---
    panel.querySelectorAll('.wa-shape-btn').forEach(btn => {
        btn.onclick = (e) => {
            if (!state.selectedEl) return;
            const target = state.selectedEl.querySelector('.wa-text') || state.selectedEl;
            const shape = btn.dataset.shape;
            
            // UI Toggle
            panel.querySelectorAll('.wa-shape-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            
            // Set Attribute & Apply Engine
            target.setAttribute('data-waf-shape', shape);
            applyWordArtShape(target, shape);
            
            // Sync Engine
            if (typeof syncWordArt === 'function') syncWordArt(state.selectedEl);
            if (typeof pushHistory === 'function') pushHistory();
        };
    });

    // Reset Button Logic
    document.getElementById('wa-reset-btn').onclick = () => {
        if (!state.selectedEl) return;
        const target = state.selectedEl.querySelector('.wa-text') || state.selectedEl;
        
        // Reset Sliders
        panel.querySelectorAll('.wa-sidebar-input').forEach(input => {
            const f = input.dataset.waf;
            const d = getDef(f);
            target.removeAttribute(`data-waf-${f}`);
            input.value = d;
            document.getElementById(`val-wa-${f}`).innerText = d + getUnit(f);
            if (typeof window.updateSliderFill === 'function') window.updateSliderFill(input);
        });

        // Reset Shape
        target.removeAttribute('data-waf-shape');
        panel.querySelectorAll('.wa-shape-btn').forEach(b => {
            if(b.dataset.shape === 'none') b.classList.add('active');
            else b.classList.remove('active');
        });
        applyWordArtShape(target, 'none');

        // Strip CSS
        target.style.opacity = 1;
        target.style.letterSpacing = '0px';
        target.style.wordSpacing = '0px';
        target.style.lineHeight = 1.2;
        target.style.fontWeight = 400;
        target.style.filter = '';
        
        if (typeof syncWordArt === 'function') syncWordArt(state.selectedEl);
        if (typeof pushHistory === 'function') pushHistory();
    };

    // Slider Logic
    panel.querySelectorAll('.wa-sidebar-input').forEach(input => {
        if (typeof window.updateSliderFill === 'function') window.updateSliderFill(input);
        input.oninput = (e) => {
            if (!state.selectedEl) return;
            const target = state.selectedEl.querySelector('.wa-text') || state.selectedEl;
            const val = e.target.value;
            const f = e.target.dataset.waf;
            
            target.setAttribute(`data-waf-${f}`, val);
            document.getElementById(`val-wa-${f}`).innerText = val + getUnit(f);
            
            if (f === 'opacity') target.style.opacity = 1 - (val / 100);
            if (f === 'spacing') target.style.letterSpacing = `${val}px`;
            if (f === 'wordSpacing') target.style.wordSpacing = `${val}px`;
            if (f === 'lineHeight') target.style.lineHeight = val;
            if (f === 'fontWeight') target.style.fontWeight = val;
            
            if (['blur', 'shadowX', 'shadowY', 'hue', 'saturate'].includes(f)) {
                const blurVal = target.getAttribute('data-waf-blur') || 0;
                const sxVal = target.getAttribute('data-waf-shadowX') || 2;
                const syVal = target.getAttribute('data-waf-shadowY') || 2;
                const hueVal = target.getAttribute('data-waf-hue') || 0;
                
                const satAttr = target.getAttribute('data-waf-saturate');
                const satVal = satAttr !== null ? satAttr : 100;
                
                let filterStr = '';
                if (blurVal > 0 || sxVal != 0 || syVal != 0) filterStr += `drop-shadow(${sxVal}px ${syVal}px ${blurVal}px rgba(0,0,0,0.5)) `;
                if (hueVal != 0) filterStr += `hue-rotate(${hueVal}deg) `;
                if (satVal != 100) filterStr += `saturate(${satVal}%) `;
                
                target.style.filter = filterStr.trim();
            }

            if (['spacing', 'wordSpacing', 'lineHeight', 'fontWeight', 'blur', 'shadowX', 'shadowY'].includes(f)) {
                if (typeof syncWordArt === 'function') syncWordArt(state.selectedEl);
            }
            if (typeof pushHistory === 'function') pushHistory();
        };
    });
})();


(function enhanceTableRibbons() {
    console.log("🛠️ Enhanced Table Ribbons Script initializing...");

    // --- NEW: Table Multi-Cell Selection State ---
    window._tableSelectionStartCell = null;
    window._tableSelectedCells = [];

    // --- NEW: Table Select-All Handle ---
    const tableSelectHandle = document.createElement('div');
    tableSelectHandle.id = 'op-table-select-handle';
    tableSelectHandle.innerHTML = '<i class="fas fa-arrows-alt"></i>';
    tableSelectHandle.style.cssText = `
        position: absolute;
        width: 18px;
        height: 18px;
        background: var(--ui-theme-color);
        color: white;
        border-radius: 3px;
        display: none;
        align-items: center;
        justify-content: center;
        font-size: 11px;
        cursor: pointer;
        z-index: 10000;
        box-shadow: 0 1px 3px rgba(0,0,0,0.3);
        transform: translate(-9px, -9px);
    `;
    document.body.appendChild(tableSelectHandle);

    let handleTargetTable = null;

    tableSelectHandle.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (handleTargetTable) {
            window._tableSelectionStartCell = null;
            window._tableSelectedCells = Array.from(handleTargetTable.querySelectorAll('td, th'));
            document.querySelectorAll('.op-selected-cell').forEach(c => c.classList.remove('op-selected-cell'));
            window._tableSelectedCells.forEach(c => c.classList.add('op-selected-cell'));
            
            const pubEl = handleTargetTable.closest('.pub-element');
            if (pubEl && typeof selectElement === 'function') {
                selectElement(pubEl);
            }
            if (window.ContextRibbonActions) ContextRibbonActions.showRibbons();
        }
    });

    // Helper: Map DOM table to a 2D logical grid to handle colspans/rowspans
    function getTableGridMap(table) {
        const grid = [];
        const cellMap = new Map(); // Maps cell DOM element to {r, c, rs, cs}
        
        for (let r = 0; r < table.rows.length; r++) {
            const row = table.rows[r];
            if (!grid[r]) grid[r] = [];
            
            let c = 0;
            for (let i = 0; i < row.cells.length; i++) {
                const cell = row.cells[i];
                // Skip already filled grid slots
                while (grid[r][c] !== undefined) c++;
                
                const rs = parseInt(cell.getAttribute('rowspan') || 1);
                const cs = parseInt(cell.getAttribute('colspan') || 1);
                
                cellMap.set(cell, { r, c, rs, cs });
                
                for (let yy = 0; yy < rs; yy++) {
                    for (let xx = 0; xx < cs; xx++) {
                        if (!grid[r + yy]) grid[r + yy] = [];
                        grid[r + yy][c + xx] = cell;
                    }
                }
                c += cs;
            }
        }
        return { grid, cellMap };
    }

    // Helper: Calculate bounding box between two cells
    function getBoundingBox(gridInfo, cellA, cellB) {
        const infoA = gridInfo.cellMap.get(cellA);
        const infoB = gridInfo.cellMap.get(cellB);
        if (!infoA || !infoB) return null;

        let minR = Math.min(infoA.r, infoB.r);
        let maxR = Math.max(infoA.r + infoA.rs - 1, infoB.r + infoB.rs - 1);
        let minC = Math.min(infoA.c, infoB.c);
        let maxC = Math.max(infoA.c + infoA.cs - 1, infoB.c + infoB.cs - 1);

        // Expand bounds if partial merged cells are caught
        let expanded = true;
        while (expanded) {
            expanded = false;
            for (let r = minR; r <= maxR; r++) {
                for (let c = minC; c <= maxC; c++) {
                    const cNode = gridInfo.grid[r][c];
                    if (!cNode) continue;
                    const cInfo = gridInfo.cellMap.get(cNode);
                    if (cInfo.r < minR) { minR = cInfo.r; expanded = true; }
                    if (cInfo.r + cInfo.rs - 1 > maxR) { maxR = cInfo.r + cInfo.rs - 1; expanded = true; }
                    if (cInfo.c < minC) { minC = cInfo.c; expanded = true; }
                    if (cInfo.c + cInfo.cs - 1 > maxC) { maxC = cInfo.c + cInfo.cs - 1; expanded = true; }
                }
            }
        }
        return { minR, maxR, minC, maxC };
    }

    // --- CUSTOM TABLE CELL RESIZER & MULTI-CELL SELECTION LOGIC ---
    window._tableResizeState = null;

    // Bind document-level drag events for tables
    document.addEventListener('mousedown', (e) => {
        const cell = e.target.closest('td, th');

        // If right-clicking on an already selected cell, do not clear the selection
        if (e.button === 2 && cell && window._tableSelectedCells.includes(cell)) {
            return;
        }

        // If clicking inside the UI (context menu, ribbon, sidebars, dropdowns, modals, color picker), do not clear the selection
        if (e.target.closest('.pub-context-menu') || e.target.closest('.ribbon-container') || e.target.closest('.op-sidebar') || e.target.closest('#op-table-sidebar') || e.target.closest('.custom-dropdown') || e.target.closest('.dropdown-menu') || e.target.closest('#custom-dialog-overlay') || e.target.closest('.custom-color-picker')) {
            return;
        }

        // Clear previous selection if clicking outside or left-clicking
        if (window._tableSelectedCells.length > 0 || document.querySelector('.op-selected-cell')) {
            document.querySelectorAll('.op-selected-cell').forEach(c => c.classList.remove('op-selected-cell'));
            window._tableSelectedCells = [];
            window._tableSelectionStartCell = null;
        }

        if (cell && cell.closest('.workspace')) {
            const rect = cell.getBoundingClientRect();
            const isRightEdge = Math.abs(e.clientX - rect.right) <= 8;
            const isBottomEdge = Math.abs(e.clientY - rect.bottom) <= 8;
            const isLeftEdge = Math.abs(e.clientX - rect.left) <= 8;
            const isTopEdge = Math.abs(e.clientY - rect.top) <= 8;
            
            const isBorderClick = isRightEdge || isBottomEdge || isLeftEdge || isTopEdge;
            
            if (isBorderClick && !e.target.closest('.resize-handle')) {
                const table = cell.closest('table');
                const gridInfo = getTableGridMap(table);
                const cInfo = gridInfo.cellMap.get(cell);
                if (!cInfo) return;

                let cellA = null, cellB = null;
                let dir = '';
                
                if (isRightEdge || isLeftEdge) {
                    dir = 'col';
                    const targetCol = isRightEdge ? (cInfo.c + cInfo.cs - 1) : (cInfo.c - 1);
                    if (targetCol >= 0 && gridInfo.grid[0]) {
                        cellA = gridInfo.grid[0][targetCol] || gridInfo.grid[cInfo.r][targetCol];
                        cellB = gridInfo.grid[0][targetCol + 1] || gridInfo.grid[cInfo.r][targetCol + 1];
                    }
                } else if (isBottomEdge || isTopEdge) {
                    dir = 'row';
                    const targetRow = isBottomEdge ? (cInfo.r + cInfo.rs - 1) : (cInfo.r - 1);
                    if (targetRow >= 0 && gridInfo.grid[targetRow]) {
                        cellA = (gridInfo.grid[targetRow][0] || cell).parentElement;
                        if (gridInfo.grid[targetRow + 1]) {
                            cellB = (gridInfo.grid[targetRow + 1][0] || cell).parentElement;
                        }
                    }
                }
                
                if (!cellA || !cellB || cellA === cellB) {
                    // This is an OUTER table edge. We do not want to resize the table via borders.
                    // Return early so the native element drag logic can take over to move it.
                    return;
                }

                // START CUSTOM RESIZE for INTERNAL boundaries
                e.preventDefault(); // Stop text selection
                e.stopPropagation(); // Stop element drag logic from firing
                e.stopImmediatePropagation();
                
                // Freeze all column/row dimensions to absolute pixels to prevent layout shifts during zero-sum resizing
                if (dir === 'col') {
                    const firstRowCells = table.rows[0]?.cells;
                    if (firstRowCells) {
                        for (let i = 0; i < firstRowCells.length; i++) {
                            const c = firstRowCells[i];
                            c.style.width = c.offsetWidth + 'px';
                        }
                    }
                } else if (dir === 'row') {
                    const rows = table.rows;
                    for (let i = 0; i < rows.length; i++) {
                        const r = rows[i];
                        r.style.height = r.offsetHeight + 'px';
                    }
                }
                
                window._tableResizeState = {
                    dir: dir,
                    startX: e.clientX,
                    startY: e.clientY,
                    cellA: cellA,
                    cellB: cellB,
                    startWA: cellA.offsetWidth || 0,
                    startWB: cellB ? cellB.offsetWidth : 0,
                    startHA: cellA.offsetHeight || 0,
                    startHB: cellB ? cellB.offsetHeight : 0
                };
                return;
            }

            if (!isBorderClick && !e.target.closest('.resize-handle')) {
                window._tableSelectionStartCell = cell;
                // Don't add the visual class yet; wait until they actually drag across a boundary
            }
        }
    }, true);

    document.addEventListener('mousemove', (e) => {
        // --- TABLE SELECT HANDLE POSITIONING ---
        if (!e.buttons) {
            const isOnHandle = e.target.closest('#op-table-select-handle');
            let table = null;
            
            const cell = e.target.closest('td, th');
            if (cell && cell.closest('.workspace')) {
                table = cell.closest('table');
            } else {
                const pubEl = e.target.closest('.pub-element');
                if (pubEl && pubEl.querySelector('table')) {
                    table = pubEl.querySelector('table');
                }
            }
            
            if (table) {
                const rect = table.getBoundingClientRect();
                tableSelectHandle.style.display = 'flex';
                tableSelectHandle.style.left = (rect.left + window.scrollX) + 'px';
                tableSelectHandle.style.top = (rect.top + window.scrollY) + 'px';
                handleTargetTable = table;
            } else if (!isOnHandle) {
                tableSelectHandle.style.display = 'none';
                handleTargetTable = null;
            }
        } else if (handleTargetTable && e.buttons > 0) {
            // hide handle while dragging
            tableSelectHandle.style.display = 'none';
        }

        // --- CUSTOM TABLE RESIZER (ACTIVE DRAG) ---
        if (window._tableResizeState) {
            const s = window._tableResizeState;
            if (s.dir === 'col') {
                const dx = e.clientX - s.startX;
                const minW = 15;
                let actualDx = dx;
                
                if (s.startWA + actualDx < minW) actualDx = minW - s.startWA;
                if (s.cellB && s.startWB - actualDx < minW) actualDx = s.startWB - minW;
                
                s.cellA.style.width = (s.startWA + actualDx) + 'px';
                if (s.cellB) s.cellB.style.width = (s.startWB - actualDx) + 'px';
            } else if (s.dir === 'row') {
                const dy = e.clientY - s.startY;
                const minH = 15;
                let actualDy = dy;
                
                if (s.startHA + actualDy < minH) actualDy = minH - s.startHA;
                if (s.cellB && s.startHB - actualDy < minH) actualDy = s.startHB - minH;
                
                s.cellA.style.height = (s.startHA + actualDy) + 'px';
                if (s.cellB) s.cellB.style.height = (s.startHB - actualDy) + 'px';
            }
            return;
        }
        
        // --- HOVER CURSOR CHANGER ---
        const cell = e.target.closest('td, th');
        if (cell && cell.closest('.workspace') && !window._tableSelectionStartCell && !e.buttons) {
            const rect = cell.getBoundingClientRect();
            const isRightEdge = Math.abs(e.clientX - rect.right) <= 8;
            const isBottomEdge = Math.abs(e.clientY - rect.bottom) <= 8;
            const isLeftEdge = Math.abs(e.clientX - rect.left) <= 8;
            const isTopEdge = Math.abs(e.clientY - rect.top) <= 8;
            
            if (isRightEdge || isBottomEdge || isLeftEdge || isTopEdge) {
                const table = cell.closest('table');
                const gridInfo = getTableGridMap(table);
                const cInfo = gridInfo.cellMap.get(cell);
                
                let cellA = null, cellB = null;
                if (cInfo) {
                    if (isRightEdge || isLeftEdge) {
                        const targetCol = isRightEdge ? (cInfo.c + cInfo.cs - 1) : (cInfo.c - 1);
                        if (targetCol >= 0 && gridInfo.grid[0]) {
                            cellA = gridInfo.grid[0][targetCol] || gridInfo.grid[cInfo.r][targetCol];
                            cellB = gridInfo.grid[0][targetCol + 1] || gridInfo.grid[cInfo.r][targetCol + 1];
                        }
                    } else if (isBottomEdge || isTopEdge) {
                        const targetRow = isBottomEdge ? (cInfo.r + cInfo.rs - 1) : (cInfo.r - 1);
                        if (targetRow >= 0 && gridInfo.grid[targetRow]) {
                            cellA = (gridInfo.grid[targetRow][0] || cell).parentElement;
                            if (gridInfo.grid[targetRow + 1]) {
                                cellB = (gridInfo.grid[targetRow + 1][0] || cell).parentElement;
                            }
                        }
                    }
                }
                
                if (!cellA || !cellB || cellA === cellB) {
                    cell.style.cursor = 'move';
                } else if (isRightEdge || isLeftEdge) {
                    cell.style.cursor = 'col-resize';
                } else {
                    cell.style.cursor = 'row-resize';
                }
            } else {
                cell.style.cursor = 'text';
            }
        } else if (cell && !e.buttons) {
             cell.style.cursor = 'text';
        }

        // --- EXISTING MULTI-SELECT LOGIC ---
        if (!window._tableSelectionStartCell) return;
        if (e.buttons !== 1) { // Left mouse button must be held down to drag
            window._tableSelectionStartCell = null;
            return;
        }

        // Because contenteditable can swallow mouseover during native text drag, we use elementFromPoint
        const hoveredEl = document.elementFromPoint(e.clientX, e.clientY);
        if (!hoveredEl) return;

        const hoverCell = hoveredEl.closest('td, th');
        if (!hoverCell) return;
        
        const table = hoverCell.closest('table');
        const startTable = window._tableSelectionStartCell.closest('table');
        if (table !== startTable) return;

        // If we are still just inside the original cell, don't trigger the multi-cell selection yet
        // This preserves native text selection behavior within a single cell.
        if (hoverCell === window._tableSelectionStartCell && window._tableSelectedCells.length <= 1) return;

        // Clear previous visual highlights
        document.querySelectorAll('.op-selected-cell').forEach(c => c.classList.remove('op-selected-cell'));
        window._tableSelectedCells = [];

        const gridInfo = getTableGridMap(table);
        const bbox = getBoundingBox(gridInfo, window._tableSelectionStartCell, hoverCell);
        if (!bbox) return;

        // Collect all cells in bbox
        const uniqueCells = new Set();
        for (let r = bbox.minR; r <= bbox.maxR; r++) {
            for (let c = bbox.minC; c <= bbox.maxC; c++) {
                if (gridInfo.grid[r] && gridInfo.grid[r][c]) {
                    uniqueCells.add(gridInfo.grid[r][c]);
                }
            }
        }

        window._tableSelectedCells = Array.from(uniqueCells);
        window._tableSelectedCells.forEach(c => c.classList.add('op-selected-cell'));
        
        // Force clear native text selection to avoid confusing dual-highlights
        window.getSelection().removeAllRanges();
    });

    document.addEventListener('mouseup', () => {
        window._tableResizeState = null;
        // Just stop tracking the drag initiator. The selection bounding box remains highlighted.
        window._tableSelectionStartCell = null;
    });

    // 1. EXTEND THE CONTEXT ACTIONS
    ContextRibbonActions.getTargetCells = function() {
        if (window._tableSelectedCells && window._tableSelectedCells.length > 0) {
            return window._tableSelectedCells;
        }
        if (state.selectedEl && state.selectedEl.querySelector('table')) {
            if (state.lastRange) {
                let node = state.lastRange.startContainer;
                if (node.nodeType === 3) node = node.parentNode;
                const cell = node.closest('td, th');
                if (cell && state.selectedEl.contains(cell)) {
                    return [cell];
                }
            }
            if (window._tableSelectionStartCell && state.selectedEl.contains(window._tableSelectionStartCell)) {
                return [window._tableSelectionStartCell];
            }
        }
        return null; 
    };

    ContextRibbonActions.getActiveCell = function() {
        const targets = this.getTargetCells();
        if (targets && targets.length > 0) return targets[0];
        if (state.selectedEl && state.selectedEl.querySelector('table')) return state.selectedEl.querySelector('td, th');
        return null;
    };

    const getTable = () => state.selectedEl?.querySelector('table');

    ContextRibbonActions.selectAllCells = function() {
        const table = getTable();
        if (table) {
            window._tableSelectionStartCell = null;
            if (window._tableSelectedCells) {
                window._tableSelectedCells.forEach(c => c.classList.remove('op-selected-cell'));
            }
            window._tableSelectedCells = Array.from(table.querySelectorAll('td, th'));
            window._tableSelectedCells.forEach(c => c.classList.add('op-selected-cell'));
            if (state.selectedEl) state.selectedEl.classList.add('selected');
        }
    };

    // --- Layout Logic ---
    ContextRibbonActions.insertRowAbove = function() {
        const cell = this.getActiveCell(); const table = getTable();
        if (cell && table) {
            const tr = cell.closest('tr');
            const newRow = table.insertRow(tr.rowIndex);
            for(let i=0; i<tr.cells.length; i++) {
                const newCell = newRow.insertCell();
                newCell.style.cssText = tr.cells[i].style.cssText;
                newCell.innerHTML = "&nbsp;";
                newCell.setAttribute('contenteditable', 'true');
            }
            pushHistory();
        }
    };

    ContextRibbonActions.insertRowBelow = function() {
        const cell = this.getActiveCell(); const table = getTable();
        if (cell && table) {
            const tr = cell.closest('tr');
            const newRow = table.insertRow(tr.rowIndex + 1);
            for(let i=0; i<tr.cells.length; i++) {
                const newCell = newRow.insertCell();
                newCell.style.cssText = tr.cells[i].style.cssText;
                newCell.innerHTML = "&nbsp;";
                newCell.setAttribute('contenteditable', 'true');
            }
            pushHistory();
        }
    };

    ContextRibbonActions.insertColLeft = function() {
        const cell = this.getActiveCell(); const table = getTable();
        if (cell && table) {
            const index = cell.cellIndex;
            for(let r=0; r<table.rows.length; r++) {
                const newCell = table.rows[r].insertCell(index);
                const refCell = table.rows[r].cells[index > 0 ? index - 1 : index + 1] || table.rows[r].cells[0];
                newCell.style.cssText = refCell.style.cssText;
                newCell.innerHTML = "&nbsp;";
                newCell.setAttribute('contenteditable', 'true');
            }
            pushHistory();
        }
    };

    ContextRibbonActions.insertColRight = function() {
        const cell = this.getActiveCell(); const table = getTable();
        if (cell && table) {
            const index = cell.cellIndex;
            for(let r=0; r<table.rows.length; r++) {
                const newCell = table.rows[r].insertCell(index + 1);
                const refCell = table.rows[r].cells[index];
                newCell.style.cssText = refCell.style.cssText;
                newCell.innerHTML = "&nbsp;";
                newCell.setAttribute('contenteditable', 'true');
            }
            pushHistory();
        }
    };

    ContextRibbonActions.deleteRow = function() {
        const cell = this.getActiveCell(); const table = getTable();
        if (cell && table) {
            table.deleteRow(cell.closest('tr').rowIndex);
            if(table.rows.length === 0) deleteSelected();
            else pushHistory();
        }
    };

    ContextRibbonActions.deleteCol = function() {
        const cell = this.getActiveCell(); const table = getTable();
        if (cell && table) {
            const index = cell.cellIndex;
            for(let r=0; r<table.rows.length; r++) {
                if (table.rows[r].cells.length > index) table.rows[r].deleteCell(index);
            }
            if(table.rows[0] && table.rows[0].cells.length === 0) deleteSelected();
            else pushHistory();
        }
    };

    ContextRibbonActions.mergeRight = function() {
        const cell = this.getActiveCell();
        if (!cell) return;
        const nextCell = cell.nextElementSibling;
        if (!nextCell) return;
        
        let colSpan1 = parseInt(cell.getAttribute('colspan') || 1);
        let colSpan2 = parseInt(nextCell.getAttribute('colspan') || 1);
        
        cell.setAttribute('colspan', colSpan1 + colSpan2);
        cell.innerHTML += '<br>' + nextCell.innerHTML;
        nextCell.remove();
        pushHistory();
    };

    ContextRibbonActions.mergeDown = function() {
        const cell = this.getActiveCell();
        if (!cell) return;
        const row = cell.parentElement;
        const nextRow = row.nextElementSibling;
        if (!nextRow) return;
        
        const cellIndex = Array.from(row.children).indexOf(cell);
        const nextCell = nextRow.children[cellIndex];
        if (!nextCell) return;
        
        let rowSpan1 = parseInt(cell.getAttribute('rowspan') || 1);
        let rowSpan2 = parseInt(nextCell.getAttribute('rowspan') || 1);
        
        cell.setAttribute('rowspan', rowSpan1 + rowSpan2);
        cell.innerHTML += '<br>' + nextCell.innerHTML;
        nextCell.remove();
        pushHistory();
    };

    ContextRibbonActions.mergeSelectedCells = function() {
        if (!window._tableSelectedCells || window._tableSelectedCells.length <= 1) return;
        
        const table = window._tableSelectedCells[0].closest('table');
        if (!table) return;

        const gridInfo = getTableGridMap(table);
        
        // Find absolute top-left anchor cell
        let minR = Infinity, maxR = -Infinity, minC = Infinity, maxC = -Infinity;
        window._tableSelectedCells.forEach(cell => {
            const info = gridInfo.cellMap.get(cell);
            if (info.r < minR) minR = info.r;
            if (info.r + info.rs - 1 > maxR) maxR = info.r + info.rs - 1;
            if (info.c < minC) minC = info.c;
            if (info.c + info.cs - 1 > maxC) maxC = info.c + info.cs - 1;
        });

        const anchorCell = gridInfo.grid[minR][minC];
        if (!anchorCell) return;

        // Set dimensions
        anchorCell.setAttribute('rowspan', (maxR - minR + 1));
        anchorCell.setAttribute('colspan', (maxC - minC + 1));

        // Merge content and delete others
        let mergedHtml = anchorCell.innerHTML;
        const isEmptyHtml = (html) => {
            let str = html.replace(/&nbsp;/g, '').replace(/<br\s*\/?>/gi, '').replace(/\s+/g, '').trim();
            return str === '' && !html.includes('<img') && !html.includes('<svg') && !html.includes('<canvas');
        };

        if (isEmptyHtml(mergedHtml)) {
            mergedHtml = '';
        }

        window._tableSelectedCells.forEach(cell => {
            if (cell !== anchorCell) {
                if (!isEmptyHtml(cell.innerHTML)) {
                    if (mergedHtml !== '') mergedHtml += '<br>';
                    mergedHtml += cell.innerHTML;
                }
                cell.remove();
            }
        });
        
        if (mergedHtml === '') {
            mergedHtml = '<br>'; // Keep one break for focus/caret
        }

        anchorCell.innerHTML = mergedHtml;
        
        // Clear selection
        document.querySelectorAll('.op-selected-cell').forEach(c => c.classList.remove('op-selected-cell'));
        window._tableSelectedCells = [];
        
        pushHistory();
    };

    ContextRibbonActions.splitSelectedCell = function() {
        const anchorCell = this.getActiveCell();
        if (!anchorCell) return;

        const rSpan = parseInt(anchorCell.getAttribute('rowspan')) || 1;
        const cSpan = parseInt(anchorCell.getAttribute('colspan')) || 1;

        if (rSpan <= 1 && cSpan <= 1) return;

        const table = anchorCell.closest('table');
        if (!table) return;

        const gridInfo = getTableGridMap(table);
        const anchorInfo = gridInfo.cellMap.get(anchorCell);
        if (!anchorInfo) return;

        const startR = anchorInfo.r;
        const startC = anchorInfo.c;

        anchorCell.removeAttribute('rowspan');
        anchorCell.removeAttribute('colspan');

        for (let i = startR; i < startR + rSpan; i++) {
            const tr = table.rows[i];
            if (!tr) continue;

            const colsToInsert = (i === startR) ? cSpan - 1 : cSpan;
            
            let insertBeforeNode = null;
            for (let c = 0; c < tr.cells.length; c++) {
                const physicalCell = tr.cells[c];
                const physicalCellInfo = gridInfo.cellMap.get(physicalCell);
                if (physicalCellInfo && physicalCellInfo.c >= startC + cSpan) {
                    insertBeforeNode = physicalCell;
                    break;
                }
            }

            for (let k = 0; k < colsToInsert; k++) {
                const newTd = document.createElement(anchorCell.tagName);
                newTd.innerHTML = '<br>';
                
                if (insertBeforeNode) {
                    tr.insertBefore(newTd, insertBeforeNode);
                } else {
                    tr.appendChild(newTd);
                }
            }
        }

        if (window._tableSelectedCells) {
            document.querySelectorAll('.op-selected-cell').forEach(c => c.classList.remove('op-selected-cell'));
            window._tableSelectedCells = [];
            window._tableSelectionStartCell = null;
        }

        pushHistory();
    };


    ContextRibbonActions.cellAlign = function(vAlign, hAlign) {
        const cells = this.getTargetCells();
        if (cells && cells.length > 0) {
            cells.forEach(cell => {
                cell.style.verticalAlign = vAlign;
                cell.style.textAlign = hAlign;
            });
            pushHistory();
        }
    };

    ContextRibbonActions.setCellPadding = function(val) {
        const table = getTable();
        if (!table) return;
        
        let targetCells = window._tableSelectedCells && window._tableSelectedCells.length > 0 ? window._tableSelectedCells : Array.from(table.querySelectorAll('td, th'));
        
        targetCells.forEach(td => {
            td.style.padding = val + 'px';
        });
        
        const label = document.getElementById('val-cell-padding');
        if (label) label.innerText = val + 'px';
    };

    ContextRibbonActions.distributeCols = function() {
        const table = getTable();
        if (!table || table.rows.length === 0) return;
        
        const targets = this.getTargetCells();
        const gridInfo = getTableGridMap(table);
        let targetCols = new Set();
        
        if (!targets || targets.length === 0 || targets.length === table.querySelectorAll('td, th').length) {
            for(let c=0; c<gridInfo.grid[0].length; c++) targetCols.add(c);
        } else {
            targets.forEach(cell => {
                const info = gridInfo.cellMap.get(cell);
                if (info) {
                    for (let c = info.c; c < info.c + info.cs; c++) targetCols.add(c);
                }
            });
        }
        
        const colsArr = Array.from(targetCols);
        if (colsArr.length > 0) {
            let totalWidth = 0;
            const cellsToResize = new Set();
            const row0 = gridInfo.grid[0];
            
            // Freeze all columns first
            const firstRowCells = table.rows[0].cells;
            for(let i=0; i<firstRowCells.length; i++) {
                firstRowCells[i].style.width = firstRowCells[i].offsetWidth + 'px';
            }
            
            colsArr.forEach(c => {
                const cell = row0[c];
                if (cell) cellsToResize.add(cell);
            });
            
            cellsToResize.forEach(cell => {
                totalWidth += cell.offsetWidth;
            });
            
            if (cellsToResize.size > 0) {
                const newW = (totalWidth / cellsToResize.size) + 'px';
                cellsToResize.forEach(cell => {
                    cell.style.width = newW;
                });
            }
            pushHistory();
        }
    };

    ContextRibbonActions.distributeRows = function() {
        const table = getTable();
        if (!table || table.rows.length === 0) return;
        
        const targets = this.getTargetCells();
        let targetRows = new Set();
        
        if (!targets || targets.length === 0 || targets.length === table.querySelectorAll('td, th').length) {
            for(let r=0; r<table.rows.length; r++) targetRows.add(r);
        } else {
            const gridInfo = getTableGridMap(table);
            targets.forEach(cell => {
                const info = gridInfo.cellMap.get(cell);
                if (info) {
                    for (let r = info.r; r < info.r + info.rs; r++) targetRows.add(r);
                }
            });
        }
        
        const rowsArr = Array.from(targetRows);
        if (rowsArr.length > 0) {
            let totalHeight = 0;
            // Freeze all rows first to prevent layout shifts
            for(let i=0; i<table.rows.length; i++) {
                table.rows[i].style.height = table.rows[i].offsetHeight + 'px';
            }
            rowsArr.forEach(r => {
                if (table.rows[r]) totalHeight += table.rows[r].offsetHeight;
            });
            const newH = (totalHeight / rowsArr.length) + 'px';
            rowsArr.forEach(r => {
                if (table.rows[r]) table.rows[r].style.height = newH;
            });
            pushHistory();
        }
    };

    // --- Design Logic ---
    ContextRibbonActions.cellFill = function(color) {
        const table = getTable();
        if (table) {
            const targets = this.getTargetCells();
            if (targets) {
                targets.forEach(cell => cell.style.backgroundColor = color);
            } else {
                table.style.backgroundColor = color;
                for(let r=0; r<table.rows.length; r++) {
                    for(let c=0; c<table.rows[r].cells.length; c++) {
                        table.rows[r].cells[c].style.backgroundColor = color;
                    }
                }
            }
            pushHistory();
        }
    };

    ContextRibbonActions.tableBorderColor = function(color) {
        const table = getTable();
        if (table) {
            let targetCells = this.getTargetCells();
            if (targetCells) {
                targetCells.forEach(cell => {
                    cell.style.borderColor = color;
                });
            } else {
                table.style.borderColor = color;
                for(let r=0; r<table.rows.length; r++) {
                    for(let c=0; c<table.rows[r].cells.length; c++) {
                        table.rows[r].cells[c].style.borderColor = color;
                    }
                }
            }
            pushHistory();
        }
    };

    ContextRibbonActions.applyBorderThickness = function(px) {
        const table = getTable();
        if (table) {
            let targetCells = this.getTargetCells();

            if (targetCells) {
                targetCells.forEach(cell => {
                    cell.style.borderWidth = `${px}px`;
                    cell.style.borderStyle = 'solid';
                    if (!cell.style.borderColor && table.style.borderColor) {
                        cell.style.borderColor = table.style.borderColor;
                    }
                });
            } else {
                table.style.borderWidth = `${px}px`;
                table.style.borderStyle = 'solid';
                for(let r=0; r<table.rows.length; r++) {
                    for(let c=0; c<table.rows[r].cells.length; c++) {
                        table.rows[r].cells[c].style.borderWidth = `${px}px`;
                        table.rows[r].cells[c].style.borderStyle = 'solid';
                    }
                }
            }
            pushHistory();
        }
    };

    ContextRibbonActions.cellPadding = function(px) {
        const table = getTable();
        if (table && px) {
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.padding = px;
                }
            }
            pushHistory();
        }
    };

    ContextRibbonActions.applyTemplate = function(type) {
        const table = getTable();
        if (!table) return;
        
        table.style.borderCollapse = 'separate';
        table.style.borderSpacing = '0';
        table.style.overflow = 'hidden';
        table.style.borderRadius = '0px';
        table.style.border = '1px solid #000';
        table.style.boxShadow = 'none';
        
        // Reset wrapper styles
        if(state.selectedEl) {
            state.selectedEl.style.borderRadius = '0px';
            state.selectedEl.style.overflow = 'visible';
            state.selectedEl.style.boxShadow = 'none';
        }

        for(let r=0; r<table.rows.length; r++) {
            for(let c=0; c<table.rows[r].cells.length; c++) {
                table.rows[r].cells[c].style.border = 'none';
                table.rows[r].cells[c].style.borderRight = '1px solid #000';
                table.rows[r].cells[c].style.borderBottom = '1px solid #000';
                table.rows[r].cells[c].style.backgroundColor = 'transparent';
                table.rows[r].cells[c].style.color = '#000';
                table.rows[r].cells[c].style.fontWeight = 'normal';
                table.rows[r].cells[c].style.padding = '6px';
            }
        }

        if (type === 'modern') {
            table.style.border = '1px solid #ccc';
            table.style.borderRadius = '8px';
            if(state.selectedEl) { state.selectedEl.style.borderRadius = '8px'; state.selectedEl.style.overflow = 'hidden'; }

            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = '1px solid #ccc';
                    table.rows[r].cells[c].style.borderBottom = '1px solid #ccc';
                    if (r === 0) {
                        table.rows[r].cells[c].style.backgroundColor = 'var(--ui-theme-color)';
                        table.rows[r].cells[c].style.color = '#fff';
                        table.rows[r].cells[c].style.fontWeight = 'bold';
                    } else if (r % 2 === 1) {
                        table.rows[r].cells[c].style.backgroundColor = '#f9f9f9';
                    }
                }
            }
        } else if (type === 'minimal') {
            table.style.border = 'none';
            table.style.borderTop = '2px solid #333';
            table.style.borderBottom = '2px solid #333';
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = 'none';
                    table.rows[r].cells[c].style.borderBottom = 'none';
                    if (r === 0) {
                        table.rows[r].cells[c].style.borderBottom = '1px solid #333';
                        table.rows[r].cells[c].style.fontWeight = 'bold';
                    }
                }
            }
        } else if (type === 'soft') {
            table.style.border = 'none';
            table.style.borderRadius = '10px';
            table.style.boxShadow = '0 4px 15px rgba(0,0,0,0.08)';
            if(state.selectedEl) { 
                state.selectedEl.style.borderRadius = '10px'; 
                state.selectedEl.style.overflow = 'hidden'; 
                state.selectedEl.style.boxShadow = '0 4px 15px rgba(0,0,0,0.08)'; 
                table.style.boxShadow = 'none'; 
            }

            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = 'none';
                    table.rows[r].cells[c].style.borderBottom = '1px solid #f0f0f0';
                    if (r === 0) {
                        table.rows[r].cells[c].style.backgroundColor = '#f5f7f9';
                        table.rows[r].cells[c].style.fontWeight = 'bold';
                        table.rows[r].cells[c].style.color = 'var(--ui-theme-dark)';
                    }
                }
            }
        } else if (type === 'accent') {
            table.style.border = '1px solid var(--ui-theme-color)';
            table.style.borderRadius = '4px';
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = '1px solid var(--ui-theme-color)';
                    table.rows[r].cells[c].style.borderBottom = '1px solid var(--ui-theme-color)';
                    if (c === 0) {
                        table.rows[r].cells[c].style.backgroundColor = 'var(--ui-theme-color)';
                        table.rows[r].cells[c].style.color = '#fff';
                        table.rows[r].cells[c].style.fontWeight = 'bold';
                    }
                }
            }
        } else if (type === 'dark') {
            table.style.border = '1px solid #444';
            table.style.borderRadius = '8px';
            table.style.backgroundColor = '#222';
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = '1px solid #444';
                    table.rows[r].cells[c].style.borderBottom = '1px solid #444';
                    table.rows[r].cells[c].style.color = '#ddd';
                    if (r === 0) {
                        table.rows[r].cells[c].style.backgroundColor = '#111';
                        table.rows[r].cells[c].style.color = '#fff';
                        table.rows[r].cells[c].style.fontWeight = 'bold';
                    } else if (r % 2 === 1) {
                        table.rows[r].cells[c].style.backgroundColor = '#2a2a2a';
                    }
                }
            }
        } else if (type === 'bordered') {
            table.style.border = '3px solid var(--ui-theme-color)';
            table.style.borderRadius = '12px';
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = '1px dashed var(--ui-theme-color)';
                    table.rows[r].cells[c].style.borderBottom = '1px dashed var(--ui-theme-color)';
                    table.rows[r].cells[c].style.color = 'var(--ui-theme-dark)';
                    if (r === 0) {
                        table.rows[r].cells[c].style.backgroundColor = 'rgba(0, 118, 112, 0.1)';
                        table.rows[r].cells[c].style.fontWeight = 'bold';
                    }
                }
            }
        } else if (type === 'elegant') {
            table.style.border = '1px solid #d4c4b7';
            table.style.borderRadius = '0px';
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = '1px solid #efeae6';
                    table.rows[r].cells[c].style.borderBottom = '1px solid #efeae6';
                    table.rows[r].cells[c].style.color = '#4a4036';
                    if (r === 0) {
                        table.rows[r].cells[c].style.backgroundColor = '#f4f0ec';
                        table.rows[r].cells[c].style.fontWeight = 'bold';
                        table.rows[r].cells[c].style.borderBottom = '2px solid #d4c4b7';
                    }
                }
            }
        } else if (type === 'highlight') {
            table.style.border = 'none';
            table.style.borderRadius = '0px';
            table.style.borderTop = '1px solid #ccc';
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = 'none';
                    table.rows[r].cells[c].style.borderBottom = '1px solid #eee';
                    if (r === 0) {
                        table.rows[r].cells[c].style.borderBottom = '3px solid var(--ui-theme-color)';
                        table.rows[r].cells[c].style.fontWeight = 'bold';
                        table.rows[r].cells[c].style.color = 'var(--ui-theme-dark)';
                    }
                }
            }
        } else if (type === 'ocean') {
            table.style.border = '1px solid #1E3A8A';
            table.style.borderRadius = '8px';
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = '1px solid #93C5FD';
                    table.rows[r].cells[c].style.borderBottom = '1px solid #93C5FD';
                    if (r === 0) {
                        table.rows[r].cells[c].style.backgroundColor = '#1E3A8A';
                        table.rows[r].cells[c].style.color = '#fff';
                        table.rows[r].cells[c].style.fontWeight = 'bold';
                    } else if (r % 2 === 1) {
                        table.rows[r].cells[c].style.backgroundColor = '#EFF6FF';
                    }
                }
            }
        } else if (type === 'sunset') {
            table.style.border = '2px solid #EA580C';
            table.style.borderRadius = '6px';
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = '1px solid #FDBA74';
                    table.rows[r].cells[c].style.borderBottom = '1px solid #FDBA74';
                    if (r === 0) {
                        table.rows[r].cells[c].style.backgroundColor = '#EA580C';
                        table.rows[r].cells[c].style.color = '#fff';
                        table.rows[r].cells[c].style.fontWeight = 'bold';
                    } else if (r % 2 === 1) {
                        table.rows[r].cells[c].style.backgroundColor = '#FFF7ED';
                    }
                }
            }
        } else if (type === 'corporate') {
            table.style.border = '1px solid #1F2937';
            table.style.borderRadius = '0px';
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = '1px solid #E5E7EB';
                    table.rows[r].cells[c].style.borderBottom = '1px solid #E5E7EB';
                    table.rows[r].cells[c].style.color = '#111827';
                    if (r === 0) {
                        table.rows[r].cells[c].style.backgroundColor = '#F3F4F6';
                        table.rows[r].cells[c].style.color = '#1F2937';
                        table.rows[r].cells[c].style.fontWeight = 'bold';
                        table.rows[r].cells[c].style.borderBottom = '2px solid #1F2937';
                    }
                }
            }
        } else if (type === 'monochrome') {
            table.style.border = '4px solid #000';
            table.style.borderRadius = '0px';
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = '2px solid #000';
                    table.rows[r].cells[c].style.borderBottom = '2px solid #000';
                    if (r === 0) {
                        table.rows[r].cells[c].style.backgroundColor = '#000';
                        table.rows[r].cells[c].style.color = '#fff';
                        table.rows[r].cells[c].style.fontWeight = '900';
                    }
                }
            }
        } else if (type === 'neon') {
            table.style.border = '2px solid #39FF14';
            table.style.borderRadius = '4px';
            table.style.backgroundColor = '#000';
            table.style.boxShadow = '0 0 10px #39FF14';
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = '1px solid #1F8A0B';
                    table.rows[r].cells[c].style.borderBottom = '1px solid #1F8A0B';
                    table.rows[r].cells[c].style.color = '#39FF14';
                    if (r === 0) {
                        table.rows[r].cells[c].style.backgroundColor = '#111';
                        table.rows[r].cells[c].style.fontWeight = 'bold';
                        table.rows[r].cells[c].style.borderBottom = '2px solid #39FF14';
                    }
                }
            }
        } else if (type === 'pastel') {
            table.style.border = 'none';
            table.style.borderRadius = '12px';
            table.style.backgroundColor = '#F5F3FF';
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = '2px solid #fff';
                    table.rows[r].cells[c].style.borderBottom = '2px solid #fff';
                    table.rows[r].cells[c].style.color = '#5B21B6';
                    if (r === 0) {
                        table.rows[r].cells[c].style.backgroundColor = '#DDD6FE';
                        table.rows[r].cells[c].style.fontWeight = 'bold';
                    }
                }
            }
        } else if (type === 'ledger') {
            table.style.border = '1px solid #ccc';
            table.style.borderRadius = '0px';
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = '1px solid #eee';
                    table.rows[r].cells[c].style.borderBottom = '1px solid #eee';
                    table.rows[r].cells[c].style.color = '#333';
                    if (r === 0) {
                        table.rows[r].cells[c].style.backgroundColor = '#fff';
                        table.rows[r].cells[c].style.fontWeight = 'bold';
                        table.rows[r].cells[c].style.borderBottom = '3px double #000';
                    } else if (r % 2 === 1) {
                        table.rows[r].cells[c].style.backgroundColor = '#ECFDF5';
                    }
                }
            }
        } else if (type === 'transparent') {
            table.style.border = 'none';
            table.style.borderRadius = '0px';
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = 'none';
                    table.rows[r].cells[c].style.borderBottom = 'none';
                }
            }
        } else if (type === 'forest') {
            table.style.border = '1px solid #166534';
            table.style.borderRadius = '8px';
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = '1px solid #86EFAC';
                    table.rows[r].cells[c].style.borderBottom = '1px solid #86EFAC';
                    if (r === 0) {
                        table.rows[r].cells[c].style.backgroundColor = '#166534';
                        table.rows[r].cells[c].style.color = '#fff';
                        table.rows[r].cells[c].style.fontWeight = 'bold';
                    } else if (r % 2 === 1) {
                        table.rows[r].cells[c].style.backgroundColor = '#F0FDF4';
                    }
                }
            }
        } else if (type === 'ruby') {
            table.style.border = '3px double #991B1B';
            table.style.borderRadius = '0px';
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = '1px solid #FECACA';
                    table.rows[r].cells[c].style.borderBottom = '1px solid #FECACA';
                    if (r === 0) {
                        table.rows[r].cells[c].style.backgroundColor = '#991B1B';
                        table.rows[r].cells[c].style.color = '#fff';
                        table.rows[r].cells[c].style.fontWeight = 'bold';
                    }
                }
            }
        } else if (type === 'gold') {
            table.style.border = '2px solid #B45309';
            table.style.borderRadius = '0px';
            table.style.backgroundColor = '#FEF3C7';
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = '1px solid #D97706';
                    table.rows[r].cells[c].style.borderBottom = '1px solid #D97706';
                    table.rows[r].cells[c].style.color = '#78350F';
                    if (r === 0) {
                        table.rows[r].cells[c].style.backgroundColor = '#F59E0B';
                        table.rows[r].cells[c].style.color = '#fff';
                        table.rows[r].cells[c].style.fontWeight = 'bold';
                    }
                }
            }
        } else if (type === 'hacker') {
            table.style.border = '1px solid #06B6D4';
            table.style.borderRadius = '0px';
            table.style.backgroundColor = '#111827';
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = '1px solid #0891B2';
                    table.rows[r].cells[c].style.borderBottom = '1px solid #0891B2';
                    table.rows[r].cells[c].style.color = '#22D3EE';
                    table.rows[r].cells[c].style.fontFamily = 'monospace';
                    if (r === 0) {
                        table.rows[r].cells[c].style.borderBottom = '2px solid #06B6D4';
                        table.rows[r].cells[c].style.fontWeight = 'bold';
                        table.rows[r].cells[c].style.color = '#67E8F9';
                    }
                }
            }
        } else if (type === 'checker') {
            table.style.border = '2px solid #000';
            table.style.borderRadius = '0px';
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = '1px solid #000';
                    table.rows[r].cells[c].style.borderBottom = '1px solid #000';
                    if ((r + c) % 2 === 0) {
                        table.rows[r].cells[c].style.backgroundColor = '#eee';
                    } else {
                        table.rows[r].cells[c].style.backgroundColor = '#fff';
                    }
                    if (r === 0) {
                        table.rows[r].cells[c].style.fontWeight = 'bold';
                    }
                }
            }
        } else if (type === 'blueprint') {
            table.style.border = '2px solid #fff';
            table.style.borderRadius = '0px';
            table.style.backgroundColor = '#1D4ED8';
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = '1px dashed #fff';
                    table.rows[r].cells[c].style.borderBottom = '1px dashed #fff';
                    table.rows[r].cells[c].style.color = '#fff';
                    if (r === 0) {
                        table.rows[r].cells[c].style.fontWeight = 'bold';
                        table.rows[r].cells[c].style.borderBottom = '2px solid #fff';
                    }
                }
            }
        } else if (type === 'comic') {
            table.style.border = '4px solid #000';
            table.style.borderRadius = '12px';
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = '2px solid #000';
                    table.rows[r].cells[c].style.borderBottom = '2px solid #000';
                    if (r === 0) {
                        table.rows[r].cells[c].style.backgroundColor = '#FDE047';
                        table.rows[r].cells[c].style.fontWeight = '900';
                        table.rows[r].cells[c].style.borderBottom = '4px solid #000';
                    }
                }
            }
        } else if (type === 'dotted') {
            table.style.border = '2px dotted #9CA3AF';
            table.style.borderRadius = '0px';
            for(let r=0; r<table.rows.length; r++) {
                for(let c=0; c<table.rows[r].cells.length; c++) {
                    table.rows[r].cells[c].style.borderRight = '1px dotted #9CA3AF';
                    table.rows[r].cells[c].style.borderBottom = '1px dotted #9CA3AF';
                    if (r === 0) {
                        table.rows[r].cells[c].style.fontWeight = 'bold';
                        table.rows[r].cells[c].style.borderBottom = '2px dotted #9CA3AF';
                    }
                }
            }
        }
        
        // Sync wrapper styling to clip corners properly
        if(state.selectedEl) {
            state.selectedEl.style.borderRadius = table.style.borderRadius || '0px';
            if (table.style.boxShadow && table.style.boxShadow !== 'none') {
                state.selectedEl.style.boxShadow = table.style.boxShadow;
                table.style.boxShadow = 'none'; // move shadow to wrapper
            }
            if(table.style.borderRadius && table.style.borderRadius !== '0px') {
                state.selectedEl.style.overflow = 'hidden';
            } else {
                state.selectedEl.style.overflow = 'visible';
            }
        }

        pushHistory();
    };

    // 2. OVERWRITE THE RIBBON UI HTML
    const checkRibbons = setInterval(() => {
        const designTab = document.getElementById('ribbon-table-design');
        const layoutTab = document.getElementById('ribbon-table-layout');
        
        const clipGroup = `<div class="group"><div class="tool-btn" onclick="copyEl()"><i class="fas fa-copy" style="color:var(--ui-theme-color)"></i> Copy</div><div class="tool-btn" onclick="ContextMenuActions.pasteNormal()"><i class="fas fa-paste" style="color:var(--ui-theme-color)"></i> Paste</div><div class="group-label">Clipboard</div></div>`;
        const arrGroup = `<div class="group"><div class="tool-btn" onclick="bringFront()" title="Bring to Front"><i class="fas fa-angle-double-up" style="color:var(--ui-theme-color)"></i> Front</div><div class="tool-btn" onclick="bringForward()" title="Bring Forward (1 Layer)"><i class="fas fa-arrow-up" style="color:var(--ui-theme-color)"></i> Forward</div><div class="tool-btn" onclick="sendBackward()" title="Send Backward (1 Layer)"><i class="fas fa-arrow-down" style="color:var(--ui-theme-color)"></i> Backward</div><div class="tool-btn" onclick="sendBack()" title="Send to Back"><i class="fas fa-angle-double-down" style="color:var(--ui-theme-color)"></i> Back</div><div class="tool-btn" onclick="ContextRibbonActions.alignCenter()"><i class="fas fa-align-center" style="color:var(--ui-theme-color)"></i> Align</div><div class="tool-btn op-wrap-ribbon-btn" onclick="if(window.toggleWrapTextMenu) window.toggleWrapTextMenu(this); event.stopPropagation();" title="Wrap Text Around Selected Object" aria-pressed="false"><svg class="op-wrap-btn-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" y1="4.5" x2="21" y2="4.5"></line><line x1="3" y1="9" x2="7" y2="9"></line><line x1="17" y1="9" x2="21" y2="9"></line><line x1="3" y1="13.5" x2="7" y2="13.5"></line><line x1="17" y1="13.5" x2="21" y2="13.5"></line><line x1="3" y1="18.5" x2="21" y2="18.5"></line><rect x="9" y="8.2" width="6" height="6.2" rx="1" fill="currentColor"></rect></svg><span class="op-wrap-btn-label">Wrap Text<br><i class="fas fa-caret-down"></i></span></div><div class="tool-btn op-group-toggle-btn" onclick="ContextRibbonActions.toggleGroup()" title="Group Selected Objects (Ctrl+Shift+G)"><i class="fas fa-object-group" style="color:var(--ui-theme-color)"></i> Group</div><div class="tool-btn" onclick="toggleRotateMenu(this); event.stopPropagation();"><i class="fas fa-sync-alt" style="color:var(--ui-theme-color)"></i> Rotate <i class="fas fa-caret-down"></i></div><div class="tool-btn" onclick="deleteSelected()" style="color:#c00;"><i class="fas fa-trash-alt" style="color:var(--ui-theme-color);"></i> Delete</div><div class="group-label">Arrange</div></div>`;

        if (designTab) {
            clearInterval(checkRibbons);

            // --- REBUILD: Table Design ---
            designTab.innerHTML = `${clipGroup}
                <div class="group">
                    <div class="tool-btn" onclick="if(window.openTableTemplatesModal) window.openTableTemplatesModal({mode:'apply'})" title="Apply a table style"><i class="fas fa-table" style="color:var(--ui-theme-color)"></i>Table<br>Styles</div>
                    <div class="group-label">Styles</div>
                </div>
                <div class="group">
                    <div style="display:flex; flex-direction:column; padding: 2px; align-items:center; justify-content:center; gap:5px; height:100%;">
                        <div class="mini-btn ctx-btn-strict ctx-color-strict" style="width:40px; height:35px;" title="Cell Fill Color" onclick="CustomColorPicker.open(this, document.getElementById('ctx-cell-fill-bar').style.backgroundColor || '#ffffff', (color) => { document.getElementById('ctx-cell-fill-bar').style.background=color; ContextRibbonActions.cellFill(color); })">
                            <i class="fas fa-fill-drip" style="font-size:18px; color:var(--ui-theme-color); margin-top:-2px;"></i>
                            <div style="height:5px; background:#ffffff; width:30px; position:absolute; bottom:2px; border:1px solid #ccc;" id="ctx-cell-fill-bar"></div>
                        </div>
                    </div>
                    <div class="group-label">Shading</div>
                </div>
                <div class="group">
                    <div style="display:flex; align-items:center; gap:6px; padding: 2px; height:100%;">
                        <div style="display:flex; flex-direction:column; justify-content:center; gap:6px; height:100%;">
                            <div style="display:flex; align-items:center; gap:4px; font-size:11px;">
                                <i class="fas fa-border-all" style="color:#666; width:14px; text-align:center;"></i>
                                <div class="modern-spinner" style="width: 54px;">
                                    <input type="text" id="ctx-tbl-border-ribbon" value="1" onchange="ContextRibbonActions.applyBorderThickness(this.value)">
                                    <div class="spin-btns">
                                        <div onclick="document.getElementById('ctx-tbl-border-ribbon').value=Math.min(64, parseInt(document.getElementById('ctx-tbl-border-ribbon').value)+1); ContextRibbonActions.applyBorderThickness(document.getElementById('ctx-tbl-border-ribbon').value)"><i class="fas fa-chevron-up"></i></div>
                                        <div onclick="document.getElementById('ctx-tbl-border-ribbon').value=Math.max(0, parseInt(document.getElementById('ctx-tbl-border-ribbon').value)-1); ContextRibbonActions.applyBorderThickness(document.getElementById('ctx-tbl-border-ribbon').value)"><i class="fas fa-chevron-down"></i></div>
                                    </div>
                                </div>
                                px
                            </div>
                            <div style="display:flex; align-items:center; gap:4px; font-size:11px;">
                                <i class="fas fa-palette" style="color:#666; width:14px; text-align:center;"></i>
                                <div class="modern-color-picker" id="ctx-tbl-border-color-ribbon" style="background-color: #000000; width: 54px; height: 22px; cursor: pointer; border: 1px solid #ccc;" onclick="CustomColorPicker.open(this, this.style.backgroundColor || '#000000', (color) => { this.style.backgroundColor = color; ContextRibbonActions.tableBorderColor(color); })"></div> 
                                Color
                            </div>
                        </div>
                        <div class="tool-btn op-tbl-borders-btn" id="ctx-tbl-borders-btn" onmousedown="event.preventDefault()" onclick="if(window.toggleTableBordersMenu) window.toggleTableBordersMenu(this, event)" title="Cell Borders" aria-haspopup="menu" aria-expanded="false">
                            <i class="fas fa-border-all" style="color:var(--ui-theme-color)"></i> Borders <i class="fas fa-caret-down"></i>
                        </div>
                    </div>
                    <div class="group-label">Borders</div>
                </div>
                <div class="group">
                    <div style="display:flex; flex-direction:column; padding: 2px; justify-content:center; align-items:center; height:100%;">
                        <span style="font-size:10px; color:var(--ui-theme-dark); margin-bottom:4px; font-weight:bold;">Cell margins</span>
                        <div class="modern-select" id="ctx-margin-btn" style="position: relative; width: 85px;" onclick="
                            const m = document.getElementById('ctx-margin-dropdown');
                            if(m.style.display === 'block') {
                                m.style.display = 'none';
                            } else {
                                document.querySelectorAll('.custom-dropdown').forEach(d => d.style.display = 'none');
                                const rect = this.getBoundingClientRect();
                                m.style.left = rect.left + 'px';
                                m.style.top = (rect.bottom + 2) + 'px';
                                m.style.display = 'block';
                            }
                            event.stopPropagation();
                        ">
                            <span id="ctx-margin-label" style="font-size: 11px;">Default</span>
                            <div class="arrow-box"><i class="fas fa-chevron-down" style="font-size:10px;"></i></div>
                        </div>
                    </div>
                    <div class="tool-btn" onclick="showLineSpacingModal()"><i class="fas fa-arrows-alt-v" style="color:var(--ui-theme-color)"></i> Line<br>Spacing</div>
                    <div class="group-label">Spacing</div>
                </div>
                ${arrGroup}
                <div class="group" style="padding-right: 12px;">
                    <div style="display:grid; grid-template-columns: repeat(12, 1fr); gap: 4px; padding: 2px 4px; height:100%; align-content: center;">
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('modern')" title="Modern Teal Header">
                            <div style="width:24px; height:18px; border-radius:4px; border:1px solid #aaa; overflow:hidden; display:flex; flex-direction:column;">
                                <div style="flex:1; background:var(--ui-theme-color); display:flex;"><div style="flex:1;border-right:1px solid #aaa;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#f9f9f9; border-top:1px solid #aaa; display:flex;"><div style="flex:1;border-right:1px solid #aaa;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#fff; border-top:1px solid #aaa; display:flex;"><div style="flex:1;border-right:1px solid #aaa;"></div><div style="flex:1;"></div></div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('minimal')" title="Minimalist Lines">
                            <div style="width:24px; height:18px; border-radius:0px; border:none; border-top:2px solid #000; border-bottom:2px solid #000; display:flex; flex-direction:column;">
                                <div style="flex:1; background:#fff; border-bottom:1px solid #000;"></div>
                                <div style="flex:1; background:#fff;"></div>
                                <div style="flex:1; background:#fff;"></div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('soft')" title="Soft Gray Header">
                            <div style="width:24px; height:18px; border-radius:4px; box-shadow:0 2px 4px rgba(0,0,0,0.15); overflow:hidden; display:flex; flex-direction:column;">
                                <div style="flex:1; background:#e0e0e0; display:flex;"><div style="flex:1;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#fff; border-top:1px solid #eee;"></div>
                                <div style="flex:1; background:#fff; border-top:1px solid #eee;"></div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('accent')" title="Teal Accent Column">
                            <div style="width:24px; height:18px; border-radius:3px; border:1px solid var(--ui-theme-color); overflow:hidden; display:flex;">
                                <div style="width:30%; background:var(--ui-theme-color); border-right:1px solid var(--ui-theme-color);"></div>
                                <div style="flex:1; background:#fff; display:flex; flex-direction:column;">
                                    <div style="flex:1; border-bottom:1px solid var(--ui-theme-color);"></div>
                                    <div style="flex:1; border-bottom:1px solid var(--ui-theme-color);"></div>
                                    <div style="flex:1;"></div>
                                </div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('dark')" title="Dark Mode">
                            <div style="width:24px; height:18px; border-radius:4px; border:1px solid #444; background:#222; overflow:hidden; display:flex; flex-direction:column;">
                                <div style="flex:1; background:#111; display:flex;"><div style="flex:1;border-right:1px solid #444;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#2a2a2a; border-top:1px solid #444; display:flex;"><div style="flex:1;border-right:1px solid #444;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#222; border-top:1px solid #444; display:flex;"><div style="flex:1;border-right:1px solid #444;"></div><div style="flex:1;"></div></div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('bordered')" title="Teal Grid Outline">
                            <div style="width:24px; height:18px; border-radius:4px; border:2px solid var(--ui-theme-color); overflow:hidden; display:flex; flex-direction:column;">
                                <div style="flex:1; background:rgba(0,118,112,0.1); display:flex;"><div style="flex:1;border-right:1px dashed var(--ui-theme-color);"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#fff; border-top:1px dashed var(--ui-theme-color); display:flex;"><div style="flex:1;border-right:1px dashed var(--ui-theme-color);"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#fff; border-top:1px dashed var(--ui-theme-color); display:flex;"><div style="flex:1;border-right:1px dashed var(--ui-theme-color);"></div><div style="flex:1;"></div></div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('elegant')" title="Elegant Gold/Cream">
                            <div style="width:24px; height:18px; border-radius:0px; border:1px solid #d4c4b7; overflow:hidden; display:flex; flex-direction:column;">
                                <div style="flex:1; background:#f4f0ec; border-bottom:2px solid #d4c4b7; display:flex;"><div style="flex:1;border-right:1px solid #efeae6;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#fff; display:flex;"><div style="flex:1;border-right:1px solid #efeae6;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#fff; border-top:1px solid #efeae6; display:flex;"><div style="flex:1;border-right:1px solid #efeae6;"></div><div style="flex:1;"></div></div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('highlight')" title="Teal Highlight">
                            <div style="width:24px; height:18px; border-radius:0px; border:none; border-top:1px solid #ccc; display:flex; flex-direction:column;">
                                <div style="flex:1; background:#fff; border-bottom:2px solid var(--ui-theme-color);"></div>
                                <div style="flex:1; background:#fff; border-bottom:1px solid #eee;"></div>
                                <div style="flex:1; background:#fff;"></div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('ocean')" title="Ocean Blue">
                            <div style="width:24px; height:18px; border-radius:4px; border:1px solid #1E3A8A; overflow:hidden; display:flex; flex-direction:column;">
                                <div style="flex:1; background:#1E3A8A; display:flex;"><div style="flex:1;border-right:1px solid #1E3A8A;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#EFF6FF; border-top:1px solid #93C5FD; display:flex;"><div style="flex:1;border-right:1px solid #93C5FD;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#fff; border-top:1px solid #93C5FD; display:flex;"><div style="flex:1;border-right:1px solid #93C5FD;"></div><div style="flex:1;"></div></div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('sunset')" title="Sunset Orange">
                            <div style="width:24px; height:18px; border-radius:4px; border:1px solid #EA580C; overflow:hidden; display:flex; flex-direction:column;">
                                <div style="flex:1; background:#EA580C; display:flex;"><div style="flex:1;border-right:1px solid #EA580C;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#FFF7ED; border-top:1px solid #FDBA74; display:flex;"><div style="flex:1;border-right:1px solid #FDBA74;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#fff; border-top:1px solid #FDBA74; display:flex;"><div style="flex:1;border-right:1px solid #FDBA74;"></div><div style="flex:1;"></div></div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('corporate')" title="Corporate Gray">
                            <div style="width:24px; height:18px; border-radius:0px; border:1px solid #1F2937; overflow:hidden; display:flex; flex-direction:column;">
                                <div style="flex:1; background:#F3F4F6; border-bottom:1px solid #1F2937; display:flex;"><div style="flex:1;border-right:1px solid #E5E7EB;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#fff; display:flex;"><div style="flex:1;border-right:1px solid #E5E7EB;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#fff; border-top:1px solid #E5E7EB; display:flex;"><div style="flex:1;border-right:1px solid #E5E7EB;"></div><div style="flex:1;"></div></div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('monochrome')" title="Monochrome">
                            <div style="width:24px; height:18px; border-radius:0px; border:2px solid #000; overflow:hidden; display:flex; flex-direction:column;">
                                <div style="flex:1; background:#000; display:flex;"><div style="flex:1;border-right:1px solid #000;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#fff; border-top:1px solid #000; display:flex;"><div style="flex:1;border-right:1px solid #000;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#fff; border-top:1px solid #000; display:flex;"><div style="flex:1;border-right:1px solid #000;"></div><div style="flex:1;"></div></div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('neon')" title="Neon Hacker">
                            <div style="width:24px; height:18px; border-radius:3px; border:1px solid #39FF14; background:#000; box-shadow:0 0 3px #39FF14; overflow:hidden; display:flex; flex-direction:column;">
                                <div style="flex:1; background:#111; border-bottom:1px solid #39FF14; display:flex;"><div style="flex:1;border-right:1px solid #1F8A0B;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#000; display:flex;"><div style="flex:1;border-right:1px solid #1F8A0B;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#000; border-top:1px solid #1F8A0B; display:flex;"><div style="flex:1;border-right:1px solid #1F8A0B;"></div><div style="flex:1;"></div></div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('pastel')" title="Pastel Lavender">
                            <div style="width:24px; height:18px; border-radius:4px; background:#F5F3FF; overflow:hidden; display:flex; flex-direction:column;">
                                <div style="flex:1; background:#DDD6FE; display:flex;"><div style="flex:1;border-right:1px solid #fff;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; border-top:1px solid #fff; display:flex;"><div style="flex:1;border-right:1px solid #fff;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; border-top:1px solid #fff; display:flex;"><div style="flex:1;border-right:1px solid #fff;"></div><div style="flex:1;"></div></div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('ledger')" title="Ledger">
                            <div style="width:24px; height:18px; border-radius:0px; border:1px solid #ccc; overflow:hidden; display:flex; flex-direction:column;">
                                <div style="flex:1; background:#fff; border-bottom:2px double #000; display:flex;"><div style="flex:1;border-right:1px solid #eee;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#ECFDF5; display:flex;"><div style="flex:1;border-right:1px solid #eee;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#fff; border-top:1px solid #eee; display:flex;"><div style="flex:1;border-right:1px solid #eee;"></div><div style="flex:1;"></div></div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('transparent')" title="Transparent Gridlines">
                            <div style="width:24px; height:18px; border-radius:0px; border:1px dashed #ccc; overflow:hidden; display:flex; flex-direction:column;">
                                <div style="flex:1; display:flex;"><div style="flex:1;border-right:1px dashed #eee;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; border-top:1px dashed #eee; display:flex;"><div style="flex:1;border-right:1px dashed #eee;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; border-top:1px dashed #eee; display:flex;"><div style="flex:1;border-right:1px dashed #eee;"></div><div style="flex:1;"></div></div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('forest')" title="Forest Green">
                            <div style="width:24px; height:18px; border-radius:4px; border:1px solid #166534; overflow:hidden; display:flex; flex-direction:column;">
                                <div style="flex:1; background:#166534; display:flex;"><div style="flex:1;border-right:1px solid #166534;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#F0FDF4; border-top:1px solid #86EFAC; display:flex;"><div style="flex:1;border-right:1px solid #86EFAC;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#fff; border-top:1px solid #86EFAC; display:flex;"><div style="flex:1;border-right:1px solid #86EFAC;"></div><div style="flex:1;"></div></div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('ruby')" title="Ruby Red">
                            <div style="width:24px; height:18px; border-radius:0px; border:3px double #991B1B; overflow:hidden; display:flex; flex-direction:column;">
                                <div style="flex:1; background:#991B1B; display:flex;"><div style="flex:1;border-right:1px solid #FECACA;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#fff; border-top:1px solid #FECACA; display:flex;"><div style="flex:1;border-right:1px solid #FECACA;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#fff; border-top:1px solid #FECACA; display:flex;"><div style="flex:1;border-right:1px solid #FECACA;"></div><div style="flex:1;"></div></div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('gold')" title="Gold">
                            <div style="width:24px; height:18px; border-radius:0px; border:2px solid #B45309; background:#FEF3C7; overflow:hidden; display:flex; flex-direction:column;">
                                <div style="flex:1; background:#F59E0B; display:flex;"><div style="flex:1;border-right:1px solid #D97706;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#FEF3C7; border-top:1px solid #D97706; display:flex;"><div style="flex:1;border-right:1px solid #D97706;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#FEF3C7; border-top:1px solid #D97706; display:flex;"><div style="flex:1;border-right:1px solid #D97706;"></div><div style="flex:1;"></div></div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('hacker')" title="Cyber Hacker">
                            <div style="width:24px; height:18px; border-radius:0px; border:1px solid #06B6D4; background:#111827; overflow:hidden; display:flex; flex-direction:column;">
                                <div style="flex:1; background:#111827; border-bottom:2px solid #06B6D4; display:flex;"><div style="flex:1;border-right:1px solid #0891B2;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#111827; display:flex;"><div style="flex:1;border-right:1px solid #0891B2;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#111827; border-top:1px solid #0891B2; display:flex;"><div style="flex:1;border-right:1px solid #0891B2;"></div><div style="flex:1;"></div></div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('checker')" title="Checkerboard">
                            <div style="width:24px; height:18px; border-radius:0px; border:2px solid #000; overflow:hidden; display:flex; flex-direction:column;">
                                <div style="flex:1; display:flex;"><div style="flex:1;background:#eee;border-right:1px solid #000;"></div><div style="flex:1;background:#fff;"></div></div>
                                <div style="flex:1; border-top:1px solid #000; display:flex;"><div style="flex:1;background:#fff;border-right:1px solid #000;"></div><div style="flex:1;background:#eee;"></div></div>
                                <div style="flex:1; border-top:1px solid #000; display:flex;"><div style="flex:1;background:#eee;border-right:1px solid #000;"></div><div style="flex:1;background:#fff;"></div></div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('blueprint')" title="Blueprint">
                            <div style="width:24px; height:18px; border-radius:0px; border:2px solid #fff; background:#1D4ED8; overflow:hidden; display:flex; flex-direction:column;">
                                <div style="flex:1; border-bottom:2px solid #fff; display:flex;"><div style="flex:1;border-right:1px dashed #fff;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; display:flex;"><div style="flex:1;border-right:1px dashed #fff;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; border-top:1px dashed #fff; display:flex;"><div style="flex:1;border-right:1px dashed #fff;"></div><div style="flex:1;"></div></div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('comic')" title="Comic Book">
                            <div style="width:24px; height:18px; border-radius:4px; border:3px solid #000; overflow:hidden; display:flex; flex-direction:column;">
                                <div style="flex:1; background:#FDE047; border-bottom:3px solid #000; display:flex;"><div style="flex:1;border-right:2px solid #000;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#fff; display:flex;"><div style="flex:1;border-right:2px solid #000;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; background:#fff; border-top:2px solid #000; display:flex;"><div style="flex:1;border-right:2px solid #000;"></div><div style="flex:1;"></div></div>
                            </div>
                        </div>
                        <div class="template-btn" onclick="ContextRibbonActions.applyTemplate('dotted')" title="Dotted Outline">
                            <div style="width:24px; height:18px; border-radius:0px; border:2px dotted #9CA3AF; overflow:hidden; display:flex; flex-direction:column;">
                                <div style="flex:1; border-bottom:2px dotted #9CA3AF; display:flex;"><div style="flex:1;border-right:1px dotted #9CA3AF;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; display:flex;"><div style="flex:1;border-right:1px dotted #9CA3AF;"></div><div style="flex:1;"></div></div>
                                <div style="flex:1; border-top:1px dotted #9CA3AF; display:flex;"><div style="flex:1;border-right:1px dotted #9CA3AF;"></div><div style="flex:1;"></div></div>
                            </div>
                        </div>
                    </div>
                    <style>
                        .template-btn { cursor:pointer; padding:3px; border:1px solid transparent; border-radius:4px; transition:all 0.1s; display: flex; align-items: center; justify-content: center; background:#fff; }
                        .template-btn:hover { background:rgba(0,118,112,0.1); border-color:var(--ui-theme-color); transform:scale(1.1); box-shadow:0 2px 5px rgba(0,0,0,0.1); }
                    </style>
                    <div class="group-label">Templates</div>
                </div>`;
            
            if(!document.getElementById('ctx-margin-dropdown')) {
                const drop = document.createElement('div');
                drop.id = 'ctx-margin-dropdown';
                drop.className = 'custom-dropdown';
                drop.style.width = '95px';
                drop.innerHTML = `
                    <style>
                        #ctx-margin-dropdown { border-radius: 6px; overflow: hidden; border: 1px solid var(--ui-theme-color); box-shadow: 0 4px 12px rgba(0, 118, 112, 0.15); padding: 2px; }
                        .margin-item { padding: 6px 8px; cursor: pointer; font-size: 11px; display: flex; align-items: center; gap: 6px; border-radius: 4px; transition: all 0.1s; margin-bottom: 2px; }
                        .margin-item:last-child { margin-bottom: 0; }
                        .margin-item:hover { background: rgba(0, 118, 112, 0.1); color: var(--ui-theme-dark); }
                        .margin-item i { color: #666; width: 12px; text-align: center; }
                        .margin-item:hover i { color: var(--ui-theme-dark); }
                    </style>
                    <div class="margin-item" onclick="document.getElementById('ctx-margin-label').innerText='Tight'; ContextRibbonActions.cellPadding('2px'); this.parentElement.style.display='none';"><i class="fas fa-compress"></i> Tight</div>
                    <div class="margin-item" onclick="document.getElementById('ctx-margin-label').innerText='Normal'; ContextRibbonActions.cellPadding('6px'); this.parentElement.style.display='none';"><i class="fas fa-grip-lines"></i> Normal</div>
                    <div class="margin-item" onclick="document.getElementById('ctx-margin-label').innerText='Relaxed'; ContextRibbonActions.cellPadding('12px'); this.parentElement.style.display='none';"><i class="fas fa-expand"></i> Relaxed</div>
                    <div class="margin-item" onclick="document.getElementById('ctx-margin-label').innerText='Default'; ContextRibbonActions.cellPadding(''); this.parentElement.style.display='none';"><i class="fas fa-eraser"></i> Default</div>
                `;
                document.body.appendChild(drop);
            }
            
            
            console.log("✅ Table Ribbons successfully refactored with new layout groups.");
        }
    }, 500);

})();


(function installPanningHand() {
    console.log("🛠️ Infinite Panning Hand Script initializing...");

    let isPanning = false;
    let panModeEnabled = false;
    let startX = 0, startY = 0;
    let animationFrameId = null;

    const viewport = document.getElementById('viewport');
    if (!viewport) return;

    // 1. Inject CSS for Cursors and the Status Bar UI
    const style = document.createElement('style');
    // CSS extracted to style.css
    document.head.appendChild(style);

    // 2. Inject the UI Button neatly on the FAR LEFT of the status bar
    const statusBar = document.querySelector('.status-bar');
    const statusMsg = document.getElementById('status-msg');
    
    if (statusBar && statusMsg) {
        // Group the "Ready" message and our Pan button together so flexbox space-between doesn't break
        let leftGroup = document.getElementById('status-left-group');
        if (!leftGroup) {
            leftGroup = document.createElement('div');
            leftGroup.id = 'status-left-group';
            leftGroup.style.display = 'flex';
            leftGroup.style.alignItems = 'center';
            leftGroup.style.gap = '20px'; // Nice spacing between "Ready" and the button
            
            statusBar.insertBefore(leftGroup, statusMsg);
            leftGroup.appendChild(statusMsg);
        }

        const panBtn = document.createElement('div');
        panBtn.id = 'pan-mode-toggle';
        panBtn.innerHTML = '<i class="fas fa-hand-paper"></i> <span style="font-weight:600;">Pan Tool</span>';
        panBtn.title = "Toggle Pan Mode (Middle-Click also pans)";
        
        leftGroup.appendChild(panBtn);

        window.disablePanMode = function() {
            if (!panModeEnabled) return;
            panModeEnabled = false;
            panBtn.classList.remove('active');
            viewport.classList.remove('pan-mode');
        };

        // Click event to toggle Pan Mode
        panBtn.addEventListener('click', () => {
            panModeEnabled = !panModeEnabled;
            if (panModeEnabled) {
                if (window.ShapeDrawMode && typeof window.ShapeDrawMode.isActive === 'function' && window.ShapeDrawMode.isActive()) {
                    window.ShapeDrawMode.cancel();
                }
                panBtn.classList.add('active');
                viewport.classList.add('pan-mode');
                if (typeof deselect === 'function') deselect(); 
            } else {
                panBtn.classList.remove('active');
                viewport.classList.remove('pan-mode');
            }
        });
    }

    // 3. The "Capture Phase" Shield
    window.addEventListener('mousedown', (e) => {
        if (e.target.closest('#viewport') || e.target.closest('#paper')) {
            if (e.button === 1 || (e.button === 0 && panModeEnabled)) {
                e.preventDefault(); 
                e.stopImmediatePropagation(); 
                
                isPanning = true;
                startX = e.clientX;
                startY = e.clientY;
                viewport.classList.add('panning');
            }
        }
    }, true);

    // 4. Hybrid Math Engine: Scrolls if possible, physically pushes the paper if blocked!
    window.addEventListener('mousemove', (e) => {
        if (!isPanning) return;
        
        const dx = e.clientX - startX;
        const dy = e.clientY - startY;
        startX = e.clientX;
        startY = e.clientY;

        if (animationFrameId) cancelAnimationFrame(animationFrameId);
        
        animationFrameId = requestAnimationFrame(() => {
            const oldScrollLeft = viewport.scrollLeft;
            const oldScrollTop = viewport.scrollTop;
            
            // Try to use native scrollbars first
            viewport.scrollLeft -= dx;
            viewport.scrollTop -= dy;
            
            // Calculate how much movement the scrollbars FAILED to absorb
            const unscrollableX = dx + (viewport.scrollLeft - oldScrollLeft);
            const unscrollableY = dy + (viewport.scrollTop - oldScrollTop);
            
            // Apply the leftover movement directly to the paper or multi-page wrapper to create an infinite canvas feel
            const isMulti = window._multiPageActive || (typeof state !== 'undefined' && state.viewMode === 'multipage');
            const targetEl = isMulti ? document.getElementById('multi-page-wrapper') : document.getElementById('paper');
            if (targetEl && (unscrollableX !== 0 || unscrollableY !== 0)) {
                const currentLeft = parseFloat(targetEl.style.left) || 0;
                const currentTop = parseFloat(targetEl.style.top) || 0;
                
                targetEl.style.left = (currentLeft + unscrollableX) + 'px';
                targetEl.style.top = (currentTop + unscrollableY) + 'px';
                targetEl.dataset.customPanOffset = "true";
            }
            
            // Keep rulers perfectly glued to the moving paper
            if (typeof window.syncRulers === 'function') window.syncRulers();
            if (typeof window.syncMarginGuideOverlay === 'function') window.syncMarginGuideOverlay();
            if (typeof window.checkPageVisibility === 'function') window.checkPageVisibility();
        });
    });

    // 5. Release the Canvas
    window.addEventListener('mouseup', () => {
        if (isPanning) {
            isPanning = false;
            viewport.classList.remove('panning');
            if (typeof window.syncRulers === 'function') window.syncRulers();
            if (typeof window.syncMarginGuideOverlay === 'function') window.syncMarginGuideOverlay();
            if (typeof window.updateCanvasScrollBounds === 'function') window.updateCanvasScrollBounds();
            if (typeof window.checkPageVisibility === 'function') window.checkPageVisibility();
        }
    });
    
    window.addEventListener('mouseleave', () => {
        if (isPanning) {
            isPanning = false;
            viewport.classList.remove('panning');
            if (typeof window.syncRulers === 'function') window.syncRulers();
            if (typeof window.updateCanvasScrollBounds === 'function') window.updateCanvasScrollBounds();
            if (typeof window.checkPageVisibility === 'function') window.checkPageVisibility();
        }
    });

    console.log("✅ Infinite Panning Hand Tool added successfully.");
})();


(function installTableTemplates() {
    console.log("🛠️ Table Templates Script initializing...");

    // 1. Setup Base UI CSS & Structural Table CSS
    const style = document.createElement('style');
    let cssRules = `
        /* Grid of Previews */
        .tt-grid {
            display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 15px;
            max-height: 500px; overflow-y: auto; background: #faf9f8; padding: 15px;
            border-radius: 4px; border: 1px solid #eee;
        }
        .tt-card {
            background: white; border: 1px solid #ddd; border-radius: 6px; padding: 12px;
            cursor: pointer; transition: all 0.2s; display: flex; flex-direction: column; gap: 10px;
        }
        .tt-card:hover { border-color: var(--ui-theme-color); box-shadow: 0 4px 12px rgba(0,0,0,0.1); transform: translateY(-2px); }
        .tt-name { font-size: 13px; font-weight: bold; color: #444; text-align: center; margin-top: auto; }
        
        /* Mini Preview Tables (CSS-only for UI thumbnails) */
        .mini-table { width: 100%; border-collapse: collapse; font-size: 6px; user-select: none; }
        .mini-table th, .mini-table td { padding: 4px; text-align: left; }
        
        /* --- 10 STRUCTURAL TEMPLATE CSS --- */
        .pub-table-minimal th { border-bottom: 2px solid #333; padding: 6px; font-weight: bold; text-align: left; }
        .pub-table-minimal td { border-bottom: 1px solid #eee; padding: 6px; }
        .pub-table-grid th { background: #e1dfdd; border: 1px solid #999; padding: 6px; font-weight: bold; color: #333; text-align: left;}
        .pub-table-grid td { border: 1px solid #999; padding: 6px; }
        .pub-table-schedule { border-left: 4px solid var(--ui-theme-color); }
        .pub-table-schedule th { background: #faf9f8; padding: 8px; text-align: left; border-bottom: 2px solid #ddd; color: #333; }
        .pub-table-schedule td { padding: 8px; border-bottom: 1px solid #eee; }
        .pub-table-schedule tr td:first-child { font-weight: bold; color: var(--ui-theme-color); width: 30%; }
        .pub-table-invoice th { border-bottom: 2px solid #333; padding: 8px; text-align: left; background:#faf9f8; }
        .pub-table-invoice td { border-bottom: 1px solid #eee; padding: 8px; }
        .pub-table-invoice .amount { text-align: right; }
        .pub-table-invoice .total-row td { border-top: 2px solid #333; border-bottom: 3px double #333; background:#fff; }
        .pub-table-pricing th { background: #f8f9fa; padding: 15px; text-align: center; border: 1px solid #ddd; font-size: 18px; }
        .pub-table-pricing td { padding: 10px; text-align: center; border: 1px solid #ddd; }
        .pub-table-pricing .highlight { background: var(--ui-theme-color); color: white; border-color: var(--ui-theme-color); }
        .pub-table-pricing .highlight-cell { border-left: 2px solid var(--ui-theme-color); border-right: 2px solid var(--ui-theme-color); }
        .pub-table-matrix th { border-bottom: 2px solid #ddd; padding: 10px; }
        .pub-table-matrix td { border-bottom: 1px solid #eee; padding: 10px; }
        .pub-table-roster th { background: #e0e0e0; border: 1px solid #999; padding: 6px; text-align: left; }
        .pub-table-roster td { border: 1px solid #ccc; padding: 6px; }
        .pub-table-roster .chk { width: 40px; text-align: center; }
        .pub-table-financial th { border-bottom: 1px solid #000; padding: 6px; text-align: left; }
        .pub-table-financial td { padding: 6px; }
        .pub-table-financial .num { text-align: right; }
        .pub-table-financial .total td { border-top: 1px solid #000; border-bottom: 3px double #000; }
        .pub-table-roadmap th { padding: 8px; text-align: left; border: 1px solid #555; }
        .pub-table-roadmap td { border: 1px solid #ccc; padding: 8px; }
    `;

    // 2. Define 10 Hand-crafted Structural Layouts
    const structuralTemplates = [
        {
            name: 'Clean Minimalist',
            previewHTML: `<table class="mini-table" style="border:none;"><tr><th style="border:none; border-bottom:2px solid #333;">Col 1</th><th style="border:none; border-bottom:2px solid #333;">Col 2</th></tr><tr><td style="border:none; border-bottom:1px solid #eee;">Data</td><td style="border:none; border-bottom:1px solid #eee;">Data</td></tr></table>`,
            insertHTML: `<table class="pub-table-minimal" style="width: 100%; border-collapse: collapse; font-family: Arial, sans-serif; font-size: 14px;" contenteditable="true"><tr><th>Header 1</th><th>Header 2</th><th>Header 3</th></tr><tr><td>Row 1 Data</td><td>Row 1 Data</td><td>Row 1 Data</td></tr><tr><td>Row 2 Data</td><td>Row 2 Data</td><td>Row 2 Data</td></tr></table>`
        },
        {
            name: 'Professional Grid',
            previewHTML: `<table class="mini-table"><tr style="background:#e1dfdd;"><th>Col 1</th><th>Col 2</th></tr><tr><td style="border:1px solid #999;">Data</td><td style="border:1px solid #999;">Data</td></tr></table>`,
            insertHTML: `<table class="pub-table-grid" style="width: 100%; border-collapse: collapse; font-family: Arial, sans-serif; font-size: 14px;" contenteditable="true"><tr><th>Header 1</th><th>Header 2</th><th>Header 3</th></tr><tr><td>Row 1 Data</td><td>Row 1 Data</td><td>Row 1 Data</td></tr><tr><td>Row 2 Data</td><td>Row 2 Data</td><td>Row 2 Data</td></tr></table>`
        },
        {
            name: 'Schedule / Agenda',
            previewHTML: `<table class="mini-table" style="border:none; border-left:3px solid var(--ui-theme-color);"><tr><th style="border:none; border-bottom:2px solid #ddd; background:#faf9f8;">Time</th><th style="border:none; border-bottom:2px solid #ddd; background:#faf9f8;">Event</th></tr><tr><td style="border:none; border-bottom:1px solid #eee; font-weight:bold; color:var(--ui-theme-color);">09:00</td><td style="border:none; border-bottom:1px solid #eee;">Data</td></tr></table>`,
            insertHTML: `<table class="pub-table-schedule" style="width: 100%; border-collapse: collapse; font-family: Arial, sans-serif; font-size: 14px;" contenteditable="true"><tr><th>Time</th><th>Event</th><th>Location</th></tr><tr><td>09:00 AM</td><td>Opening Keynote</td><td>Main Hall</td></tr><tr><td>10:30 AM</td><td>Strategy Session</td><td>Room B</td></tr></table>`
        },
        {
            name: 'Invoice List',
            previewHTML: `<table class="mini-table" style="border:none;"><tr><th style="border:none; border-bottom:2px solid #333;">Item</th><th style="border:none; border-bottom:2px solid #333; text-align:right;">Total</th></tr><tr><td style="border:none; border-bottom:1px solid #eee;">Service</td><td style="border:none; border-bottom:1px solid #eee; text-align:right;">$150</td></tr></table>`,
            insertHTML: `<table class="pub-table-invoice" style="width: 100%; border-collapse: collapse; font-family: Arial, sans-serif; font-size: 14px;" contenteditable="true"><tr><th>Description</th><th>Qty</th><th>Unit Price</th><th class="amount">Total</th></tr><tr><td>Consulting Services</td><td>10</td><td>$150.00</td><td class="amount">$1,500.00</td></tr><tr><td>Software License</td><td>1</td><td>$299.00</td><td class="amount">$299.00</td></tr><tr class="total-row"><td colspan="3" style="text-align:right; font-weight:bold;">Grand Total:</td><td class="amount" style="font-weight:bold;">$1,799.00</td></tr></table>`
        },
        {
            name: 'Pricing Tiers',
            previewHTML: `<table class="mini-table" style="text-align:center;"><tr><th style="border:1px solid #ccc;">Basic</th><th style="background:var(--ui-theme-color); color:#fff;">Pro</th><th style="border:1px solid #ccc;">Max</th></tr><tr><td style="border:1px solid #ccc;">$9</td><td style="border:2px solid var(--ui-theme-color);">$19</td><td style="border:1px solid #ccc;">$29</td></tr></table>`,
            insertHTML: `<table class="pub-table-pricing" style="width: 100%; border-collapse: collapse; font-family: Arial, sans-serif; font-size: 14px; text-align:center;" contenteditable="true"><tr><th>Basic<br><span style="font-size:24px;">$9</span></th><th class="highlight">Pro<br><span style="font-size:24px;">$19</span></th><th>Enterprise<br><span style="font-size:24px;">$49</span></th></tr><tr><td>Feature A</td><td class="highlight-cell">Feature A</td><td>Feature A</td></tr><tr><td>Feature B</td><td class="highlight-cell">Feature B</td><td>Feature B</td></tr></table>`
        },
        {
            name: 'Feature Matrix',
            previewHTML: `<table class="mini-table"><tr><th style="text-align:left;">Feature</th><th>Free</th><th>Pro</th></tr><tr><td style="border-bottom:1px solid #eee;">Multi-user</td><td style="text-align:center; border-bottom:1px solid #eee;">✖</td><td style="text-align:center; border-bottom:1px solid #eee;">✔</td></tr></table>`,
            insertHTML: `<table class="pub-table-matrix" style="width: 100%; border-collapse: collapse; font-family: Arial, sans-serif; font-size: 14px;" contenteditable="true"><tr><th style="text-align:left;">Feature</th><th style="text-align:center;">Starter</th><th style="text-align:center;">Professional</th></tr><tr><td>Cloud Sync</td><td style="text-align:center; color:red;">✖</td><td style="text-align:center; color:green;">✔</td></tr><tr><td>Priority Support</td><td style="text-align:center; color:red;">✖</td><td style="text-align:center; color:green;">✔</td></tr></table>`
        },
        {
            name: 'Attendance Roster',
            previewHTML: `<table class="mini-table"><tr><th style="background:#e0e0e0;">Name</th><th style="background:#e0e0e0; width:10px;">M</th><th style="background:#e0e0e0; width:10px;">T</th></tr><tr><td style="border:1px solid #ccc;">John</td><td style="border:1px solid #ccc;"></td><td style="border:1px solid #ccc;"></td></tr></table>`,
            insertHTML: `<table class="pub-table-roster" style="width: 100%; border-collapse: collapse; font-family: Arial, sans-serif; font-size: 14px;" contenteditable="true"><tr><th>Student Name</th><th class="chk">Mon</th><th class="chk">Tue</th><th class="chk">Wed</th><th class="chk">Thu</th><th class="chk">Fri</th></tr><tr><td>Anderson, Sarah</td><td></td><td></td><td></td><td></td><td></td></tr><tr><td>Miller, James</td><td></td><td></td><td></td><td></td><td></td></tr></table>`
        },
        {
            name: 'Financial Report',
            previewHTML: `<table class="mini-table" style="border:none;"><tr><th style="border-bottom:1px solid #000;">Account</th><th style="border-bottom:1px solid #000;">Q1</th></tr><tr><td style="border-bottom:3px double #000;">Total</td><td style="border-bottom:3px double #000;">$1M</td></tr></table>`,
            insertHTML: `<table class="pub-table-financial" style="width: 100%; border-collapse: collapse; font-family: Arial, sans-serif; font-size: 14px;" contenteditable="true"><tr><th>Category</th><th class="num">Q1</th><th class="num">Q2</th><th class="num">Q3</th><th class="num">Q4</th></tr><tr><td>Revenue</td><td class="num">$150k</td><td class="num">$175k</td><td class="num">$190k</td><td class="num">$210k</td></tr><tr><td>Expenses</td><td class="num">$80k</td><td class="num">$85k</td><td class="num">$90k</td><td class="num">$95k</td></tr><tr class="total"><td style="font-weight:bold;">Net Income</td><td class="num" style="font-weight:bold;">$70k</td><td class="num" style="font-weight:bold;">$90k</td><td class="num" style="font-weight:bold;">$100k</td><td class="num" style="font-weight:bold;">$115k</td></tr></table>`
        },
        {
            name: 'Project Roadmap',
            previewHTML: `<table class="mini-table"><tr style="background:#333; color:#fff;"><th style="border:1px solid #555;">Phase</th><th style="border:1px solid #555;">Status</th></tr><tr><td style="border:1px solid #ccc;">Design</td><td style="border:1px solid #ccc;">Done</td></tr></table>`,
            insertHTML: `<table class="pub-table-roadmap" style="width: 100%; border-collapse: collapse; font-family: Arial, sans-serif; font-size: 14px;" contenteditable="true"><tr style="background:#333; color:white;"><th>Phase</th><th>Task</th><th>Owner</th><th>Status</th></tr><tr><td style="font-weight:bold;">1. Discovery</td><td>Market Research</td><td>Alice</td><td style="color:green; font-weight:bold;">Complete</td></tr><tr><td style="font-weight:bold;">2. Design</td><td>UI Mockups</td><td>Bob</td><td style="color:orange; font-weight:bold;">In Progress</td></tr></table>`
        },
        {
            name: 'Nutrition Facts',
            previewHTML: `<table class="mini-table" style="border:2px solid #000;"><tr><th style="border-bottom:4px solid #000; font-size:8px;">Nutrition</th></tr><tr><td>Calories 200</td></tr></table>`,
            insertHTML: `<table style="width: 100%; border-collapse: collapse; font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; font-size: 14px; border: 4px solid black;" contenteditable="true"><tr><th style="border-bottom: 8px solid black; font-size: 24px; font-weight: 900; padding: 4px; text-align: left;">Nutrition Facts</th></tr><tr><td style="border-bottom: 1px solid black; padding: 4px;"><b>Serving Size</b> 1 cup (228g)</td></tr><tr><td style="border-bottom: 4px solid black; padding: 4px; font-size: 18px;"><b>Calories</b> 280</td></tr><tr><td style="border-bottom: 1px solid black; padding: 4px; text-align: right;"><b>% Daily Value*</b></td></tr><tr><td style="border-bottom: 1px solid black; padding: 4px;"><b>Total Fat</b> 9g <span style="float:right; font-weight:bold;">12%</span></td></tr></table>`
        }
    ];

    // 3. Define 30 Color Themes
    const colorThemes = [
        { id: 'zebra', name: 'Open Publisher', thBg: 'var(--ui-theme-color)', thColor: '#fff', bColor: '#ccc', thBColor: 'var(--ui-theme-dark)', altBg: '#f3f2f1' },
        { id: 'blue', name: 'Corporate Blue', thBg: '#2a5699', thColor: '#fff', bColor: '#c4d4e8', thBColor: '#1e3f70', altBg: '#f0f4fa' },
        { id: 'dark', name: 'Dark Elegant', thBg: '#2c3e50', thColor: '#fff', bColor: '#bdc3c7', thBColor: '#1a252f', altBg: '#f8f9fa' },
        { id: 'crimson', name: 'Crimson Red', thBg: '#c62828', thColor: '#fff', bColor: '#ffcdd2', thBColor: '#b71c1c', altBg: '#ffebee' },
        { id: 'sunset', name: 'Sunset Orange', thBg: '#ef6c00', thColor: '#fff', bColor: '#ffe0b2', thBColor: '#e65100', altBg: '#fff3e0' },
        { id: 'sunflower', name: 'Sunflower Yellow', thBg: '#fbc02d', thColor: '#000', bColor: '#fff9c4', thBColor: '#f57f17', altBg: '#fffde7' },
        { id: 'forest', name: 'Forest Green', thBg: '#2e7d32', thColor: '#fff', bColor: '#c8e6c9', thBColor: '#1b5e20', altBg: '#e8f5e9' },
        { id: 'ocean', name: 'Ocean Teal', thBg: '#00838f', thColor: '#fff', bColor: '#b2ebf2', thBColor: '#006064', altBg: '#e0f7fa' },
        { id: 'royal', name: 'Royal Purple', thBg: '#6a1b9a', thColor: '#fff', bColor: '#e1bee7', thBColor: '#4a148c', altBg: '#f3e5f5' },
        { id: 'magenta', name: 'Deep Magenta', thBg: '#ad1457', thColor: '#fff', bColor: '#f8bbd0', thBColor: '#880e4f', altBg: '#fce4ec' },
        { id: 'slate', name: 'Slate Gray', thBg: '#455a64', thColor: '#fff', bColor: '#cfd8dc', thBColor: '#263238', altBg: '#eceff1' },
        { id: 'choco', name: 'Chocolate Brown', thBg: '#4e342e', thColor: '#fff', bColor: '#d7ccc8', thBColor: '#3e2723', altBg: '#efebe9' },
        { id: 'navy', name: 'Midnight Navy', thBg: '#1a237e', thColor: '#fff', bColor: '#c5cae9', thBColor: '#1a237e', altBg: '#e8eaf6' },
        { id: 'pink', name: 'Vibrant Pink', thBg: '#d81b60', thColor: '#fff', bColor: '#f8bbd0', thBColor: '#c2185b', altBg: '#fce4ec' },
        { id: 'mint', name: 'Mint Fresh', thBg: '#00bfa5', thColor: '#000', bColor: '#b2dfdb', thBColor: '#00897b', altBg: '#e0f2f1' },
        { id: 'indigo', name: 'Indigo Pro', thBg: '#283593', thColor: '#fff', bColor: '#c5cae9', thBColor: '#1a237e', altBg: '#e8eaf6' },
        { id: 'cyber', name: 'Cyber Terminal', thBg: '#000', thColor: '#0f0', bColor: '#0f0', thBColor: '#0f0', altBg: '#111', tdColor: '#0f0' },
        { id: 'blueprint', name: 'Blueprint', thBg: '#0d47a1', thColor: '#fff', bColor: '#8c9eff', thBColor: '#e8eaf6', altBg: '#1a237e', tdColor: '#fff' },
        { id: 'contrast', name: 'High Contrast', thBg: '#000', thColor: '#fff', bColor: '#000', thBColor: '#000', altBg: '#fff' },
        { id: 'pastel', name: 'Soft Pastel', thBg: '#f48fb1', thColor: '#fff', bColor: '#f8bbd0', thBColor: '#f06292', altBg: '#fce4ec' },
        { id: 'neon', name: 'Neon Cyan', thBg: '#00e5ff', thColor: '#000', bColor: '#00e5ff', thBColor: '#00b8d4', altBg: '#e0ffff' },
        { id: 'lavender', name: 'Lavender Dream', thBg: '#7e57c2', thColor: '#fff', bColor: '#d1c4e9', thBColor: '#512da8', altBg: '#ede7f6' },
        { id: 'wine', name: 'Ruby Wine', thBg: '#880e4f', thColor: '#fff', bColor: '#f8bbd0', thBColor: '#4a0029', altBg: '#fce4ec' },
        { id: 'autumn', name: 'Autumn Gold', thBg: '#f57f17', thColor: '#fff', bColor: '#fff59d', thBColor: '#f57f17', altBg: '#fffde7' },
        { id: 'aqua', name: 'Marine Aqua', thBg: '#006064', thColor: '#fff', bColor: '#b2ebf2', thBColor: '#006064', altBg: '#e0f7fa' },
        { id: 'emerald', name: 'Emerald City', thBg: '#00695c', thColor: '#fff', bColor: '#b2dfdb', thBColor: '#004d40', altBg: '#e0f2f1' },
        { id: 'berry', name: 'Berry Purple', thBg: '#8e24aa', thColor: '#fff', bColor: '#e1bee7', thBColor: '#6a1b9a', altBg: '#f3e5f5' },
        { id: 'espresso', name: 'Espresso', thBg: '#3e2723', thColor: '#fff', bColor: '#d7ccc8', thBColor: '#3e2723', altBg: '#efebe9' },
        { id: 'steel', name: 'Steel Blue', thBg: '#37474f', thColor: '#fff', bColor: '#cfd8dc', thBColor: '#263238', altBg: '#eceff1' },
        { id: 'sand', name: 'Desert Sand', thBg: '#8d6e63', thColor: '#fff', bColor: '#d7ccc8', thBColor: '#5d4037', altBg: '#efebe9' }
    ];

    // 4. Generate the 90 Style Variants (Classic, Rounded, Ghost)
    const dynamicTemplates = [];
    colorThemes.forEach(t => {
        // --- Variant 1: Classic Grid ---
        cssRules += `
            .pt-c-${t.id} th { background: ${t.thBg}; color: ${t.thColor}; border: 1px solid ${t.thBColor}; padding: 6px; text-align: left; }
            .pt-c-${t.id} td { border: 1px solid ${t.bColor}; padding: 6px; color: ${t.tdColor || 'inherit'}; }
            .pt-c-${t.id} tr:nth-child(even) td { background: ${t.altBg}; }
        `;
        dynamicTemplates.push({
            name: `${t.name} (Grid)`,
            previewHTML: `<table class="mini-table" style="border:none;"><tr style="background:${t.thBg}; color:${t.thColor};"><th style="border:1px solid ${t.thBColor};">C1</th><th style="border:1px solid ${t.thBColor};">C2</th></tr><tr><td style="border:1px solid ${t.bColor};">A</td><td style="border:1px solid ${t.bColor};">B</td></tr><tr style="background:${t.altBg};"><td style="border:1px solid ${t.bColor};">C</td><td style="border:1px solid ${t.bColor};">D</td></tr></table>`,
            insertHTML: `<table class="pt-c-${t.id}" style="width: 100%; border-collapse: collapse; font-family: Arial, sans-serif; font-size: 14px;" contenteditable="true"><tr><th>Header 1</th><th>Header 2</th><th>Header 3</th></tr><tr><td>Row 1 Data</td><td>Row 1 Data</td><td>Row 1 Data</td></tr><tr><td>Row 2 Data</td><td>Row 2 Data</td><td>Row 2 Data</td></tr><tr><td>Row 3 Data</td><td>Row 3 Data</td><td>Row 3 Data</td></tr></table>`
        });

        // --- Variant 2: Modern SaaS Rounded (3x Radius: 24px) ---
        cssRules += `
            .pt-r-${t.id} { border-collapse: separate; border-spacing: 0; border: 1px solid ${t.bColor}; border-radius: 24px; overflow: hidden; }
            .pt-r-${t.id} th { background: ${t.thBg}; color: ${t.thColor}; border-bottom: 1px solid ${t.bColor}; padding: 8px; text-align: left; font-weight: bold; }
            .pt-r-${t.id} td { border-bottom: 1px solid ${t.bColor}; padding: 8px; color: ${t.tdColor || 'inherit'}; }
            .pt-r-${t.id} tr:last-child td { border-bottom: none; }
            .pt-r-${t.id} tr:nth-child(even) td { background: ${t.altBg === 'transparent' ? '#f9f9f9' : t.altBg}; }
        `;
        dynamicTemplates.push({
            name: `${t.name} (Rounded)`,
            previewHTML: `<table class="mini-table" style="border:1px solid ${t.bColor}; border-radius:12px; overflow:hidden;"><tr style="background:${t.thBg}; color:${t.thColor};"><th style="border-bottom:1px solid ${t.bColor};">C1</th><th style="border-bottom:1px solid ${t.bColor};">C2</th></tr><tr><td style="border-bottom:1px solid ${t.bColor};">A</td><td style="border-bottom:1px solid ${t.bColor};">B</td></tr><tr style="background:${t.altBg === 'transparent' ? '#f9f9f9' : t.altBg};"><td style="border:none;">C</td><td style="border:none;">D</td></tr></table>`,
            insertHTML: `<table class="pt-r-${t.id}" style="width: 100%; font-family: Arial, sans-serif; font-size: 14px;" contenteditable="true"><tr><th>Header 1</th><th>Header 2</th><th>Header 3</th></tr><tr><td>Row 1 Data</td><td>Row 1 Data</td><td>Row 1 Data</td></tr><tr><td>Row 2 Data</td><td>Row 2 Data</td><td>Row 2 Data</td></tr><tr><td>Row 3 Data</td><td>Row 3 Data</td><td>Row 3 Data</td></tr></table>`
        });

        // --- Variant 3: Ghost / Minimal ---
        cssRules += `
            .pt-m-${t.id} th { background: transparent; color: ${t.thBg}; border-bottom: 3px solid ${t.thBg}; padding: 6px; text-align: left; text-transform: uppercase; font-size: 12px; letter-spacing: 1px; }
            .pt-m-${t.id} td { border-bottom: 1px solid ${t.bColor}; padding: 8px; color: ${t.tdColor || 'inherit'}; }
            .pt-m-${t.id} tr:last-child td { border-bottom: 2px solid ${t.thBg}; }
        `;
        dynamicTemplates.push({
            name: `${t.name} (Ghost)`,
            previewHTML: `<table class="mini-table" style="border:none;"><tr><th style="border:none; border-bottom:2px solid ${t.thBg}; color:${t.thBg};">C1</th><th style="border:none; border-bottom:2px solid ${t.thBg}; color:${t.thBg};">C2</th></tr><tr><td style="border:none; border-bottom:1px solid ${t.bColor};">A</td><td style="border:none; border-bottom:1px solid ${t.bColor};">B</td></tr><tr><td style="border:none; border-bottom:2px solid ${t.thBg};">C</td><td style="border:none; border-bottom:2px solid ${t.thBg};">D</td></tr></table>`,
            insertHTML: `<table class="pt-m-${t.id}" style="width: 100%; border-collapse: collapse; font-family: Arial, sans-serif; font-size: 14px;" contenteditable="true"><tr><th>Header 1</th><th>Header 2</th><th>Header 3</th></tr><tr><td>Row 1 Data</td><td>Row 1 Data</td><td>Row 1 Data</td></tr><tr><td>Row 2 Data</td><td>Row 2 Data</td><td>Row 2 Data</td></tr><tr><td>Row 3 Data</td><td>Row 3 Data</td><td>Row 3 Data</td></tr></table>`
        });
    });

    // Finalize CSS and append to document
    style.innerHTML += cssRules;
    document.head.appendChild(style);

    // Merge structural + dynamic themes (100 Total!)
    window.tableTemplatesData = [...structuralTemplates, ...dynamicTemplates];

    // 5. Trigger the Native DialogSystem Window

    // 6. Handle the Click -> Insert -> Close Pipeline

    // 7. Inject the Ribbon Button directly into the "Tables" group
    setTimeout(() => {
        const insertRibbon = document.getElementById('ribbon-insert');
        if (insertRibbon) {
            // FIX: Removed all layout hacks! Pure native .tool-btn styling with your exact span.
            const buttonHTML = `
                <div class="tool-btn" onclick="openTableTemplatesModal()" title="Styled Table Templates">
                    <div style="position:relative; display:flex; justify-content:center; align-items:center; width:26px; height:22px;">
                        <i class="fas fa-table" style="font-size: 24px; color: var(--ui-theme-dark); margin:0;"></i>
                        <i class="fas fa-pen" style="font-size: 11px; position:absolute; bottom: -5px; right: -6px; color: var(--ui-theme-dark); text-shadow: 1px 1px 0px var(--ribbon-bg, #f3f2f1), -1px -1px 0px var(--ribbon-bg, #f3f2f1), 1px -1px 0px var(--ribbon-bg, #f3f2f1), -1px 1px 0px var(--ribbon-bg, #f3f2f1); margin:0;"></i>
                    </div>
                    <span style="line-height:1.1; text-align:center;">Styled<br>Templates</span>
                </div>
            `;
            
            const groups = insertRibbon.querySelectorAll('.group');
            let tableGroup = Array.from(groups).find(g => g.querySelector('.group-label')?.innerText === 'Tables');
            
            if (tableGroup) {
                // Safely inject it right before the "Tables" label text at the bottom
                const label = tableGroup.querySelector('.group-label');
                if(label) label.insertAdjacentHTML('beforebegin', buttonHTML);
            } else {
                console.warn("Could not find the 'Tables' group. Appending safely to the end.");
                const newGroup = document.createElement('div');
                newGroup.className = 'group';
                newGroup.innerHTML = buttonHTML + '<div class="group-label">Tables</div>';
                insertRibbon.appendChild(newGroup);
            }
        }
    }, 1500);
/* =========================================================================
   V95.0 - THE DEFINITIVE CROP ANCHOR FIX
   (REPLACEMENT) Includes both MouseDown and MouseMove to fix the NaNpx bug
   ========================================================================= */
;(function installDefinitiveCropFix() {
    console.log("🛠️ V95.0 Definitive Crop Anchor Fix initializing...");

    // Classic MS Publisher Cursor Engine (v5.16.10)
    window.useClassicCursors = (localStorage.getItem('opub_classic_cursors') !== 'false');
    if (document.body) {
        document.body.classList.toggle('classic-cursors-enabled', window.useClassicCursors);
    }
    window.setDragCursorState = function(isDragging) {
        if (typeof state !== 'undefined' && state) {
            state.isDragging = !!isDragging;
        }
        if (document.body) {
            document.body.classList.toggle('is-dragging-element', !!isDragging);
        }
    };
    window.toggleClassicCursors = function(force) {
        if (typeof force === 'boolean') {
            window.useClassicCursors = force;
        } else {
            window.useClassicCursors = !window.useClassicCursors;
        }
        localStorage.setItem('opub_classic_cursors', window.useClassicCursors ? 'true' : 'false');
        if (document.body) {
            document.body.classList.toggle('classic-cursors-enabled', window.useClassicCursors);
        }
        const btn = document.getElementById('ribbon-classic-cursors-btn');
        if (btn) {
            btn.classList.toggle('active-tool', window.useClassicCursors);
        }
        const optCb = document.getElementById('opt-classic-cursors');
        if (optCb) {
            optCb.checked = window.useClassicCursors;
        }
        if (typeof state !== 'undefined' && state && state.isDragging) {
            window.setDragCursorState(true);
        }
        if (typeof showToast === 'function') {
            showToast(window.useClassicCursors ? 'Classic Publisher Cursors: Enabled' : 'Classic Publisher Cursors: Disabled');
        }
    };
    window.addEventListener('mouseup', function() {
        if (typeof window.setDragCursorState === 'function') {
            window.setDragCursorState(false);
        }
    }, true);

    window.healUncroppedImage = function(el) {
        if (!el) return;
        const img = window.getElementContentImage ? window.getElementContentImage(el) : el.querySelector('img');
        if (!img) return;
        if (!(img.parentElement && img.parentElement.classList.contains('element-content')) && el.getAttribute('data-type') !== 'image') return;
        if (el.classList.contains('cropping') || (typeof state !== 'undefined' && state && state.cropMode)) return;

        const leftVal = (img.style.left || '').trim();
        const topVal = (img.style.top || '').trim();
        const leftPx = parseFloat(leftVal) || 0;
        const topPx = parseFloat(topVal) || 0;
        const isZeroOffset = (leftPx === 0 && topPx === 0);
        const wVal = (img.style.width || '').trim();
        const hVal = (img.style.height || '').trim();

        const wCorrupt = (wVal === '' || wVal === '100px' || wVal === '100' || (!wVal.endsWith('px') && !wVal.includes('%')));
        const hCorrupt = (hVal === '' || hVal === '100px' || hVal === '100' || (!hVal.endsWith('px') && !hVal.includes('%')));
        if (isZeroOffset && (wCorrupt || hCorrupt)) {
            img.style.width = '100%';
            img.style.height = '100%';
            img.style.left = '0px';
            img.style.top = '0px';
        }
    };

    // --- 1. MOUSE DOWN: Capture the starting coordinates of the image! ---
    window.handleMouseDown = function(e) {
        if (e.button !== 0) return;
        if (e.target && e.target.closest && e.target.closest('.op-textflow-pill')) return;
        if (window.ShapeDrawMode && typeof window.ShapeDrawMode.isActive === 'function' && window.ShapeDrawMode.isActive()) {
            if (window.ShapeDrawMode.beginDrag(e)) {
                e.preventDefault();
                e.stopPropagation();
                return;
            }
        }
        if(e.target === paper || e.target.classList.contains('margin-guides') || e.target.id === 'viewport' || e.target.classList.contains('viewport')) {
            if(state.shapeEditMode) window.exitShapeEditMode();
            if(typeof window.deselect === 'function') window.deselect();
            state.dragMode = 'marquee';
            state.dragData = { startX: e.clientX, startY: e.clientY };
            if(!document.getElementById('marquee-box')) {
                const box = document.createElement('div');
                box.id = 'marquee-box';
                box.style.cssText = 'position:fixed; border:1px solid rgba(0,118,112,0.8); background:rgba(0,118,112,0.2); z-index:45; pointer-events:none; box-sizing:border-box; display:none;';
                document.body.appendChild(box);
            }
            return;
        }

        if(state.shapeEditMode && e.target.classList.contains('shape-edit-handle')) {
            state.dragMode = 'shape-point';
            const idx = parseInt(e.target.dataset.index);
            state.dragData = { 
                index: idx, 
                startX: e.clientX, 
                startY: e.clientY, 
                startPtX: window._shapeEditContext.points[idx].x,
                startPtY: window._shapeEditContext.points[idx].y,
                handle: e.target 
            };
            e.preventDefault();
            return;
        }

        if(e.target.classList.contains('arrow-tip-handle')) {
            state.dragMode = 'arrow-tip';
            const arrowEl = state.selectedEl;
            if (arrowEl) {
                const w = parseFloat(arrowEl.style.width) || arrowEl.offsetWidth;
                const h = parseFloat(arrowEl.style.height) || arrowEl.offsetHeight;
                const tipInfo = (typeof window.getArrowTipInfo === 'function') ? window.getArrowTipInfo(arrowEl) : null;
                const headLength = tipInfo ? tipInfo.headLength : (parseFloat(arrowEl.getAttribute('data-arrow-head-px')) || parseFloat(arrowEl.getAttribute('data-arrow-head')) || Math.round(h * 0.7));
                state.dragData = {
                    startX: e.clientX,
                    startY: e.clientY,
                    dir: e.target.dataset.arrowTipHandle || (tipInfo && tipInfo.handles[0] && tipInfo.handles[0].dir) || 'right',
                    startHead: headLength,
                    w: w,
                    h: h,
                    el: arrowEl
                };
            }
            e.preventDefault();
            e.stopPropagation();
            return;
        }

        if(e.target.classList.contains('text-margin-handle')) {
            state.dragMode = 'text-margin';
            const handle = e.target;
            const overlay = handle.closest('.selected-overlay');
            const textEl = (overlay && overlay._boundEl) || state.selectedEl;
            if(textEl) {
                const isAd = textEl && (textEl.getAttribute('data-type') === 'advertisement' || textEl.classList.contains('has-advertisement') || textEl.hasAttribute('data-ad-preset') || textEl.querySelector('.element-advertisement'));
                const curW = parseFloat(textEl.style.width) || textEl.offsetWidth;
                const curH = parseFloat(textEl.style.height) || textEl.offsetHeight;
                const pad = (typeof window.getTextBoxPadding === 'function') ? window.getTextBoxPadding(textEl) : { top: 0, right: 0, bottom: 0, left: 0 };
                const startOffsetX = parseFloat(textEl.getAttribute('data-ad-offset-x')) || 0;
                const startOffsetY = parseFloat(textEl.getAttribute('data-ad-offset-y')) || 0;
                state.dragData = {
                    startX: e.clientX,
                    startY: e.clientY,
                    dir: handle.dataset.marginDir,
                    isAd: isAd,
                    startOffsetX: startOffsetX,
                    startOffsetY: startOffsetY,
                    startPad: { ...pad },
                    w: curW,
                    h: curH,
                    el: textEl,
                    target: (typeof window.getTextBoxPaddingTarget === 'function') ? window.getTextBoxPaddingTarget(textEl) : null,
                    handle: handle
                };
                handle.classList.add('dragging');
                if (overlay) {
                    const cont = overlay.querySelector('.text-margin-container');
                    if (cont) cont.classList.add('dragging');
                }
                if (typeof window.showTextMarginBadge === 'function') {
                    const initVal = isAd ? ((handle.dataset.marginDir === 'left' || handle.dataset.marginDir === 'right') ? startOffsetX : startOffsetY) : pad[handle.dataset.marginDir];
                    window.showTextMarginBadge(handle, textEl, handle.dataset.marginDir, initVal);
                }
            }
            e.preventDefault();
            e.stopPropagation();
            return;
        }


        if(state.cropMode && state.selectedEl) {
            if(e.target.classList.contains('resize-handle')) {
                state.dragMode = 'resize';
                
                // ✨ THE FIX: We MUST capture the image's starting Left & Top here!
                const img = state.selectedEl.querySelector('img');
                const startImgLeft = img ? (parseFloat(img.style.left) || 0) : 0;
                const startImgTop = img ? (parseFloat(img.style.top) || 0) : 0;
                const basis = window.getElementTransformBasis(state.selectedEl);
                const curW = parseFloat(state.selectedEl.style.width) || state.selectedEl.offsetWidth;
                const curH = parseFloat(state.selectedEl.style.height) || state.selectedEl.offsetHeight;
                const curL = parseFloat(state.selectedEl.style.left) || state.selectedEl.offsetLeft;
                const curT = parseFloat(state.selectedEl.style.top) || state.selectedEl.offsetTop;

                state.dragData = {
                    dir: e.target.dataset.dir, startX: e.clientX, startY: e.clientY,
                    w: curW, 
                    h: curH,
                    l: curL, 
                    t: curT,
                    cx: curL + curW / 2,
                    cy: curT + curH / 2,
                    u: basis.u,
                    v: basis.v,
                    rotRad: basis.rotRad,
                    scaleX: parseFloat(state.selectedEl.getAttribute('data-scaleX')) || 1,
                    scaleY: parseFloat(state.selectedEl.getAttribute('data-scaleY')) || 1,
                    minW: 10,
                    minH: 10,
                    imgW: img ? ((img.style.width && !img.style.width.includes('%')) ? parseFloat(img.style.width) : img.offsetWidth) : undefined,
                    imgH: img ? ((img.style.height && !img.style.height.includes('%')) ? parseFloat(img.style.height) : img.offsetHeight) : undefined,
                    imgL: startImgLeft, // ✨ Saved to memory
                    imgT: startImgTop   // ✨ Saved to memory
                };
                e.preventDefault(); return;
            }
            const targetImg = e.target.tagName === 'IMG' ? e.target : e.target.querySelector('img');
            if(targetImg && e.target.closest('.pub-element') === state.selectedEl && !e.target.classList.contains('resize-handle')) {
                state.dragMode = 'pan-image';
                state.dragData = { startX: e.clientX, startY: e.clientY, l: parseFloat(targetImg.style.left) || 0, t: parseFloat(targetImg.style.top) || 0 };
                e.preventDefault(); return;
            }
            if(!e.target.closest('.pub-element.cropping')) if(typeof toggleCrop === 'function') toggleCrop();
        }

        if(e.target.classList.contains('selection-edge-drag')) {
            const overlay = e.target.closest('.selected-overlay');
            const isGroup = overlay && overlay.classList.contains('group-selection-overlay');
            const targetEl = (overlay && overlay._boundEl && overlay._boundEl !== overlay) ? overlay._boundEl : state.selectedEl;
            if (targetEl && targetEl.getAttribute('data-locked') === 'true') {
                e.preventDefault();
                return;
            }
            if (isGroup && state.multiSelected && state.multiSelected.length > 0) {
                if (isSelectionTransformLocked(state.multiSelected)) {
                    e.preventDefault();
                    return;
                }
                const movableMulti = state.multiSelected.filter(m => m && m.getAttribute('data-locked') !== 'true');
                if (movableMulti.length === 0) {
                    e.preventDefault();
                    return;
                }
                state.dragMode = 'drag';
                state.dragData = {
                    startX: e.clientX,
                    startY: e.clientY,
                    groupBounds: computeMultiDragBounds(movableMulti),
                    multi: movableMulti.map(m => ({ el: m, l: parseFloat(m.style.left) || m.offsetLeft, t: parseFloat(m.style.top) || m.offsetTop }))
                };
                document.querySelectorAll('.selected-overlay').forEach(o => o.classList.add('is-transforming'));
                if (typeof window.setDragCursorState === 'function') window.setDragCursorState(true);
                e.preventDefault();
                return;
            } else if (targetEl) {
                state.dragMode = 'drag';
                state.dragData = {
                    startX: e.clientX,
                    startY: e.clientY,
                    l: parseFloat(targetEl.style.left) || targetEl.offsetLeft,
                    t: parseFloat(targetEl.style.top) || targetEl.offsetTop
                };
                document.querySelectorAll('.selected-overlay').forEach(o => o.classList.add('is-transforming'));
                if (typeof window.setDragCursorState === 'function') window.setDragCursorState(true);
                e.preventDefault();
                return;
            }
        }

        if(e.target.classList.contains('rotate-handle') || e.target.classList.contains('resize-handle')) {
            if (state.multiSelected && state.multiSelected.length > 1) {
                if (isSelectionTransformLocked(state.multiSelected)) {
                    e.preventDefault();
                    return;
                }
            } else if (state.selectedEl && state.selectedEl.getAttribute('data-locked') === 'true') {
                e.preventDefault();
                return;
            }
            document.querySelectorAll('.selected-overlay').forEach(o => o.classList.add('is-transforming'));
            if(e.target.classList.contains('rotate-handle')) {
                state.dragMode = 'rotate';
                if (state.multiSelected && state.multiSelected.length > 1) {
                    const rotateTargets = state.multiSelected.filter(el => el && el.getAttribute('data-locked') !== 'true');
                    if (rotateTargets.length === 0) {
                        state.dragMode = null;
                        e.preventDefault();
                        return;
                    }
                    let minL = Infinity, maxR = -Infinity, minT = Infinity, maxB = -Infinity;
                    let minSx = Infinity, maxSx = -Infinity, minSy = Infinity, maxSy = -Infinity;
                    rotateTargets.forEach(el => {
                        const l = parseFloat(el.style.left) || el.offsetLeft;
                        const t = parseFloat(el.style.top) || el.offsetTop;
                        const w = el.offsetWidth, h = el.offsetHeight;
                        if(l < minL) minL = l; if(l + w > maxR) maxR = l + w;
                        if(t < minT) minT = t; if(t + h > maxB) maxB = t + h;
                        const r = el.getBoundingClientRect();
                        if(r.left < minSx) minSx = r.left; if(r.right > maxSx) maxSx = r.right;
                        if(r.top < minSy) minSy = r.top; if(r.bottom > maxSy) maxSy = r.bottom;
                    });
                    const cx = minL + (maxR - minL) / 2, cy = minT + (maxB - minT) / 2;
                    const screenCx = minSx + (maxSx - minSx) / 2, screenCy = minSy + (maxSy - minSy) / 2;
                    const hr = e.target.getBoundingClientRect();
                    state.dragData = { 
                        cx: cx, cy: cy, screenCx: screenCx, screenCy: screenCy,
                        startAngle: Math.atan2(hr.top + hr.height/2 - screenCy, hr.left + hr.width/2 - screenCx),
                        items: rotateTargets.map(el => {
                            let rot = 0;
                            if (typeof window.getElementTransformBasis === 'function') {
                                rot = Math.round(window.getElementTransformBasis(el).rotRad * (180 / Math.PI));
                            } else {
                                const style = window.getComputedStyle(el);
                                rot = style.transform !== 'none' ? Math.atan2(style.transform.split('(')[1].split(')')[0].split(',')[1], style.transform.split('(')[1].split(')')[0].split(',')[0]) * (180/Math.PI) : 0;
                            }
                            return { el: el, w: el.offsetWidth, h: el.offsetHeight, dx: ((parseFloat(el.style.left) || el.offsetLeft) + el.offsetWidth/2) - cx, dy: ((parseFloat(el.style.top) || el.offsetTop) + el.offsetHeight/2) - cy, origRot: rot };
                        })
                    };
                } else {
                    const rect = state.selectedEl.getBoundingClientRect();
                    state.dragData = { cx: rect.left + rect.width/2, cy: rect.top + rect.height/2 };
                }
            } else {
                state.dragMode = 'resize';
                if (state.multiSelected && state.multiSelected.length > 1) {
                    const resizeTargets = state.multiSelected.filter(el => el && el.getAttribute('data-locked') !== 'true');
                    if (resizeTargets.length === 0) {
                        state.dragMode = null;
                        e.preventDefault();
                        return;
                    }
                    let minL = Infinity, minT = Infinity, maxR = -Infinity, maxB = -Infinity;
                    resizeTargets.forEach(el => {
                        const l = parseFloat(el.style.left) || el.offsetLeft;
                        const t = parseFloat(el.style.top) || el.offsetTop;
                        const w = parseFloat(el.style.width) || el.offsetWidth;
                        const h = parseFloat(el.style.height) || el.offsetHeight;
                        if(l < minL) minL = l;
                        if(t < minT) minT = t;
                        if(l + w > maxR) maxR = l + w;
                        if(t + h > maxB) maxB = t + h;
                    });
                    const groupW = maxR - minL;
                    const groupH = maxB - minT;

                    state.dragData = {
                        isGroup: true,
                        dir: e.target.dataset.dir,
                        startX: e.clientX,
                        startY: e.clientY,
                        groupL: minL,
                        groupT: minT,
                        groupW: groupW,
                        groupH: groupH,
                        items: resizeTargets.map(el => {
                            const l = parseFloat(el.style.left) || el.offsetLeft;
                            const t = parseFloat(el.style.top) || el.offsetTop;
                            const w = parseFloat(el.style.width) || el.offsetWidth;
                            const h = parseFloat(el.style.height) || el.offsetHeight;
                            const img = el.querySelector('img');
                            let imgData = null;
                            if (img) {
                                const rawStyleW = (img.style.width || '').trim();
                                const rawStyleH = (img.style.height || '').trim();
                                const leftPx = parseFloat(img.style.left) || 0;
                                const topPx = parseFloat(img.style.top) || 0;
                                imgData = {
                                    left: leftPx,
                                    top: topPx,
                                    w: parseFloat(rawStyleW) || img.offsetWidth,
                                    h: parseFloat(rawStyleH) || img.offsetHeight,
                                    isLegacyPixelCrop: rawStyleW.endsWith('px') && rawStyleH.endsWith('px') && !rawStyleW.includes('%')
                                };
                            }
                            return {
                                el: el,
                                l: l,
                                t: t,
                                w: w,
                                h: h,
                                scaleX: parseFloat(el.getAttribute('data-scaleX')) || 1,
                                scaleY: parseFloat(el.getAttribute('data-scaleY')) || 1,
                                imgData: imgData
                            };
                        })
                    };
                } else {
                    const basis = window.getElementTransformBasis(state.selectedEl);
                    const curW = parseFloat(state.selectedEl.style.width) || state.selectedEl.offsetWidth;
                    const curH = parseFloat(state.selectedEl.style.height) || state.selectedEl.offsetHeight;
                    const curL = parseFloat(state.selectedEl.style.left) || state.selectedEl.offsetLeft;
                    const curT = parseFloat(state.selectedEl.style.top) || state.selectedEl.offsetTop;

                    let initScaleX = parseFloat(state.selectedEl.getAttribute('data-scaleX'));
                    if (isNaN(initScaleX)) initScaleX = 1;
                    if (state.selectedEl.style && state.selectedEl.style.transform) {
                        if (state.selectedEl.style.transform.includes('scaleX(-1)') || state.selectedEl.style.transform.includes('scale(-1')) {
                            initScaleX = -1 * Math.abs(initScaleX);
                        }
                    }
                    let initScaleY = parseFloat(state.selectedEl.getAttribute('data-scaleY'));
                    if (isNaN(initScaleY)) initScaleY = 1;
                    if (state.selectedEl.style && state.selectedEl.style.transform) {
                        if (state.selectedEl.style.transform.includes('scaleY(-1)') || state.selectedEl.style.transform.includes(', -1)')) {
                            initScaleY = -1 * Math.abs(initScaleY);
                        }
                    }

                    state.dragData = {
                        dir: e.target.dataset.dir, startX: e.clientX, startY: e.clientY,
                        w: curW, 
                        h: curH,
                        l: curL, 
                        t: curT,
                        cx: curL + curW / 2,
                        cy: curT + curH / 2,
                        u: basis.u,
                        v: basis.v,
                        rotRad: basis.rotRad,
                        scaleX: initScaleX,
                        scaleY: initScaleY,
                        minW: 10,
                        minH: 10
                    };
                    if (!state.cropMode && typeof window.updateResizeStatusHint === 'function') {
                        const initLocked = (typeof window.isElementAspectLocked === 'function')
                            ? window.isElementAspectLocked(state.selectedEl)
                            : !!(state.selectedEl && state.selectedEl.getAttribute('data-aspect-lock') !== 'false' && state.selectedEl.getAttribute('data-lock-aspect') !== 'false');
                        window.updateResizeStatusHint(state.dragData.dir, initLocked, Boolean(e.shiftKey));
                    }
                    
                    const tbl = state.selectedEl.querySelector('table');
                    if (tbl) {
                        const clone = tbl.cloneNode(true);
                        clone.style.position = 'absolute'; clone.style.visibility = 'hidden';
                        clone.style.width = 'max-content'; clone.style.height = 'max-content';
                        clone.style.maxWidth = 'none'; clone.style.maxHeight = 'none';
                        document.body.appendChild(clone);
                        const minW = clone.offsetWidth; const minH = clone.offsetHeight;
                        document.body.removeChild(clone);
                        state.dragData.minW = Math.max(10, minW); 
                        state.dragData.minH = Math.max(10, minH);
                    }

                    const img = state.selectedEl.querySelector('img');
                    if (img) {
                        if (window.healUncroppedImage) window.healUncroppedImage(state.selectedEl);
                        const rawStyleW = (img.style.width || '').trim();
                        const rawStyleH = (img.style.height || '').trim();
                        const leftPx = parseFloat(img.style.left) || 0;
                        const topPx = parseFloat(img.style.top) || 0;
                        const isZeroOffset = (leftPx === 0 && topPx === 0);

                        // Only true legacy pixel-based crops should scale via JavaScript
                        if (rawStyleW.endsWith('px') && rawStyleH.endsWith('px') && !rawStyleW.includes('%') && (!isZeroOffset || parseFloat(rawStyleW) !== 100)) {
                            const pW = parseFloat(rawStyleW);
                            const pH = parseFloat(rawStyleH);
                            if (pW > 0 && pH > 0) {
                                state.dragData.imgW = pW;
                                state.dragData.imgH = pH;
                                state.dragData.imgL = leftPx;
                                state.dragData.imgT = topPx;
                                state.dragData.isLegacyPixelCrop = true;
                            }
                        }
                    }
                }
            }
            e.preventDefault(); return;
        }

        let el = e.target.closest('.pub-element');
        // Click-through for hollow decorative frames (no fill, only border) when not clicking near the border edge
        if (el && typeof document.elementsFromPoint === 'function') {
            const c = el.querySelector('.element-content');
            const firstDiv = c && c.firstElementChild;
            if (firstDiv && c.children.length === 1 && (el.textContent || '').trim() === '' && !el.querySelector('img, svg')) {
                const bg = (firstDiv.style.background || firstDiv.style.backgroundColor || '').toLowerCase();
                const hasBorder = (firstDiv.style.border || firstDiv.style.borderTop || firstDiv.style.borderBottom || firstDiv.style.borderLeft || firstDiv.style.borderRight || '').length > 0;
                const isHollow = (!bg || bg === 'none' || bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)') && hasBorder;
                if (isHollow) {
                    const r = el.getBoundingClientRect();
                    const bEdge = 16;
                    const onBorder = (e.clientX < r.left + bEdge) || (e.clientX > r.right - bEdge) || (e.clientY < r.top + bEdge) || (e.clientY > r.bottom - bEdge);
                    if (!onBorder) {
                        const stack = document.elementsFromPoint(e.clientX, e.clientY);
                        for (const node of stack) {
                            const candidate = node.closest && node.closest('.pub-element');
                            if (candidate && candidate !== el) {
                                el = candidate;
                                break;
                            }
                        }
                    }
                }
            }
        }
        if(el) {
            if (window.isLinkingTextBox) {
                e.preventDefault();
                if (typeof window.selectElement === 'function') window.selectElement(el);
                return;
            }
            // --- v5.4.8: Text Drag & Drop Check (Must run before Ctrl multi-select) ---
            if (e.button === 0 && window.TextDragSystem && window.TextDragSystem.isPointInSelection(e.clientX, e.clientY)) {
                window.TextDragSystem.startDrag(e);
                return;
            }

            const activeEditable = document.activeElement && document.activeElement.isContentEditable && el.contains(document.activeElement);
            const hasMultiMod = !!(e.ctrlKey || e.metaKey || (e.shiftKey && !activeEditable));
            if (hasMultiMod) {
                if (typeof window.isGroupableElement === 'function' && !window.isGroupableElement(el)) {
                    return;
                }
                e.preventDefault(); e.stopImmediatePropagation();
                state.multiSelected = state.multiSelected || [];
                if (state.selectedEl && state.multiSelected.length === 0) {
                    const initUnit = (typeof window.expandElementsWithGroups === 'function')
                        ? window.expandElementsWithGroups([state.selectedEl])
                        : [state.selectedEl];
                    initUnit.forEach(item => {
                        if (!state.multiSelected.includes(item)) {
                            state.multiSelected.push(item);
                            item.classList.add('selected');
                        }
                    });
                    state.selectedEl = null;
                }
                const unit = (typeof window.expandElementsWithGroups === 'function')
                    ? window.expandElementsWithGroups([el])
                    : [el];
                const targetUnit = unit.length > 0 ? unit : [el];
                const isRemoving = targetUnit.every(item => state.multiSelected.includes(item));
                if (isRemoving) {
                    const removeSet = new Set(targetUnit);
                    state.multiSelected = state.multiSelected.filter(m => !removeSet.has(m));
                    targetUnit.forEach(m => m.classList.remove('selected'));
                } else {
                    targetUnit.forEach(item => {
                        if (!state.multiSelected.includes(item)) state.multiSelected.push(item);
                        item.classList.add('selected');
                    });
                }
                if (state.multiSelected.length === 0) { if(typeof window.deselect === 'function') window.deselect(); } 
                else if (state.multiSelected.length === 1) { if(typeof window.selectElement === 'function') window.selectElement(state.multiSelected[0], { allowGroupSubselect: true }); state.multiSelected = []; } 
                else {
                    const gs = (typeof window.getSelectionGroupState === 'function') ? window.getSelectionGroupState(state.multiSelected) : null;
                    if(document.getElementById('status-msg')) {
                        document.getElementById('status-msg').innerText = (gs && gs.isSingleGroup)
                            ? `Group Selected (${state.multiSelected.length} elements)`
                            : (state.multiSelected.length + " Elements Selected");
                    }
                    if(typeof floatToolbar !== 'undefined' && floatToolbar) { floatToolbar.style.display = 'none'; const _wa = document.getElementById('wa-float-toolbar'); if(_wa) _wa.style.display = 'none'; }
                }
                if (typeof window.updateSelectionObserver === 'function') window.updateSelectionObserver();
                else if (typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
                if (typeof window.syncGroupRibbonButtons === 'function') window.syncGroupRibbonButtons();
                return;
            }

            let isMulti = state.multiSelected && state.multiSelected.includes(el);
            if (!isMulti) {
                const gid = (typeof window.isGroupableElement === 'function' && window.isGroupableElement(el)) ? el.getAttribute('data-group-id') : null;
                const members = gid && typeof window.getGroupMembers === 'function' ? window.getGroupMembers(gid) : [];
                if (gid && members.length >= 2 && state.selectedEl !== el && typeof window.selectGroupMembers === 'function') {
                    window.selectGroupMembers(members);
                    isMulti = true;
                } else {
                    if(state.selectedEl !== el && typeof window.selectElement === 'function') {
                        window.selectElement(el);
                    } else if (state.selectedEl === el && window.TemplateCSSColorEngine) {
                        window.TemplateCSSColorEngine.refreshRibbonPanel(el);
                    }
                    if(state.multiSelected && state.multiSelected.length > 0) { state.multiSelected.forEach(m => m.classList.remove('selected')); state.multiSelected = []; }
                }
            }

            const contentImg = window.getElementContentImage ? window.getElementContentImage(el) : null;
            const clickedEditableNode = (e.target.nodeType === 3 ? e.target.parentNode : e.target);
            const clickedEditable = clickedEditableNode && clickedEditableNode.closest ? clickedEditableNode.closest('[contenteditable="true"]') : null;
            const clickedInEditable = !!(clickedEditable && el.contains(clickedEditable));
            const hasEditableText = !!(clickedInEditable && (el.textContent || '').replace(/@import[^;]+;/g, '').trim().length > 0);
            const isChartEl = window.isChartElement ? window.isChartElement(el) : (el.getAttribute('data-type') === 'chart');
            const isShapeEl = el.getAttribute('data-type') === 'shape';
            if ((el.querySelector('svg') && !clickedInEditable) || isChartEl || (contentImg && !hasEditableText) || (isShapeEl && !clickedInEditable) || isMulti) {
                if (isMulti) {
                    if (isSelectionTransformLocked(state.multiSelected)) {
                        e.preventDefault();
                        return;
                    }
                    const movableMulti = state.multiSelected.filter(m => m && m.getAttribute('data-locked') !== 'true');
                    if (movableMulti.length === 0) {
                        e.preventDefault();
                        return;
                    }
                    state.dragMode = 'drag';
                    state.dragData = {
                        startX: e.clientX,
                        startY: e.clientY,
                        groupBounds: computeMultiDragBounds(movableMulti),
                        multi: movableMulti.map(m => ({ el: m, l: parseFloat(m.style.left) || m.offsetLeft, t: parseFloat(m.style.top) || m.offsetTop }))
                    };
                } else {
                    if (el.getAttribute('data-locked') === 'true') {
                        e.preventDefault();
                        return;
                    }
                    state.dragMode = 'drag';
                    state.dragData = { startX: e.clientX, startY: e.clientY, l: parseFloat(el.style.left), t: parseFloat(el.style.top) };
                }
                document.querySelectorAll('.selected-overlay').forEach(o => o.classList.add('is-transforming'));
                if (typeof window.setDragCursorState === 'function') window.setDragCursorState(true);
                e.preventDefault(); return;
            }

            const targetNode = e.target.nodeType === 3 ? e.target.parentNode : e.target;
            const editable = targetNode.closest('[contenteditable="true"]');
            const targetIsText = !!(editable && el.contains(editable));
            const rect = el.getBoundingClientRect();
            const edgeSize = isShapeEl ? Math.min(12, Math.max(6, Math.floor(Math.min(rect.width, rect.height) * 0.15))) : 15;
            const nearEdge = (e.clientX < rect.left + edgeSize) || (e.clientX > rect.right - edgeSize) || (e.clientY < rect.top + edgeSize) || (e.clientY > rect.bottom - edgeSize);
            const activeEl = document.activeElement, isEditingText = activeEl && el.contains(activeEl) && (activeEl.isContentEditable);

            if (targetIsText && !nearEdge) {
                // Clicking directly on the text: allow native mouse drag-to-highlight selection
                editable.style.userSelect = 'text';
                editable.style.webkitUserSelect = 'text';
                editable.style.cursor = 'text';
                if (editable && document.activeElement !== editable) {
                    editable.focus();
                }
                return;
            }

            if (nearEdge || !isEditingText) {
                if (el.getAttribute('data-locked') === 'true') {
                    if(!isEditingText) e.preventDefault();
                    return;
                }
                state.dragMode = 'drag';
                state.dragData = { startX: e.clientX, startY: e.clientY, l: parseFloat(el.style.left), t: parseFloat(el.style.top) };
                if(isMulti) {
                    const movableMulti = state.multiSelected.filter(m => m && m.getAttribute('data-locked') !== 'true');
                    state.dragData.groupBounds = computeMultiDragBounds(movableMulti);
                    state.dragData.multi = movableMulti.map(m => ({ el: m, l: parseFloat(m.style.left), t: parseFloat(m.style.top) }));
                }
                document.querySelectorAll('.selected-overlay').forEach(o => o.classList.add('is-transforming'));
                if (typeof window.setDragCursorState === 'function') window.setDragCursorState(true);
                if(!isEditingText) e.preventDefault(); 
            }
        }
    };

    // --- 2. MOUSE MOVE: Perfectly mapped counter-translation ---
    window.handleMouseMove = function(e) {
        if (typeof state !== 'undefined' && state && state.dragMode && typeof e.buttons === 'number' && (e.buttons & 1) === 0) {
            const upFn = window.handleMouseUp || (typeof handleMouseUp === 'function' ? handleMouseUp : null);
            if (typeof upFn === 'function') upFn(e);
            return;
        }
        const cd = document.getElementById('coord-display'); 
        if(cd) cd.innerText = `X: ${e.clientX} | Y: ${e.clientY}`;
        
        if(!state.dragMode && !state.cropMode) {
            const el = e.target.closest('.pub-element');
            if(el) {
                const contentEl = el.querySelector('.element-content');
                if (el.getAttribute('data-locked') === 'true') {
                    el.style.cursor = 'default';
                    if (contentEl) contentEl.style.cursor = 'default';
                    const editable = el.querySelector('[contenteditable="true"]');
                    if (editable) editable.style.cursor = 'default';
                    return;
                }
                const elType = (el.getAttribute('data-type') || '').toLowerCase();
                const contentImg = window.getElementContentImage ? window.getElementContentImage(el) : Array.from(el.querySelectorAll('img')).find(img => !img.closest('.element-border-art, .border-art-wrapper, #native-border-art-border'));
                const isNonTextType = elType === 'image' || elType === 'placeholder' || elType === 'shape' || elType === 'chart' || elType === 'advertisement' || elType === 'progress-bar' || elType === 'wordart' || elType === 'emoji' || elType === 'qr';
                const hasEditableInside = !!el.querySelector('[contenteditable="true"]');
                const isNonTextEl = Boolean(contentImg || el.querySelector('svg') || isNonTextType || !hasEditableInside);
                const rect = el.getBoundingClientRect();
                const moveCursor = window.useClassicCursors ? 'var(--cursor-move-truck)' : 'move';
                const hoverNode = e.target.nodeType === 3 ? e.target.parentNode : e.target;
                const hoverEditable = hoverNode && hoverNode.closest ? hoverNode.closest('[contenteditable="true"]') : null;
                if (isNonTextEl) {
                    if (hoverEditable && el.contains(hoverEditable)) {
                        const shapeEdge = Math.min(12, Math.max(6, Math.floor(Math.min(rect.width, rect.height) * 0.15)));
                        const isNearEdge = ((e.clientX < rect.left + shapeEdge) || (e.clientX > rect.right - shapeEdge) || (e.clientY < rect.top + shapeEdge) || (e.clientY > rect.bottom - shapeEdge));
                        const cursorVal = isNearEdge ? moveCursor : 'text';
                        el.style.cursor = cursorVal;
                        if (contentEl) contentEl.style.cursor = cursorVal;
                        hoverEditable.style.cursor = cursorVal;
                    } else {
                        el.style.cursor = moveCursor;
                        if (contentEl) contentEl.style.cursor = moveCursor;
                    }
                } else { 
                    const edgeSize = 15; 
                    const isNearEdge = ((e.clientX < rect.left + edgeSize) || (e.clientX > rect.right - edgeSize) || (e.clientY < rect.top + edgeSize) || (e.clientY > rect.bottom - edgeSize));
                    const cursorVal = isNearEdge ? moveCursor : 'text';
                    el.style.cursor = cursorVal;
                    if (contentEl) contentEl.style.cursor = cursorVal;
                    const editable = el.querySelector('[contenteditable="true"]');
                    if (editable) editable.style.cursor = cursorVal;
                }
            }
        }
        
        if(!state.dragMode) return;
        
        if (state.dragMode === 'shape-draw') {
            if (window.ShapeDrawMode && typeof window.ShapeDrawMode.updateDrag === 'function') {
                window.ShapeDrawMode.updateDrag(e);
            }
            return;
        }
        if (typeof state.dragData === 'undefined' || !state.dragData) return;
        
        if(state.dragMode === 'marquee') {
            const box = document.getElementById('marquee-box');
            if(box) {
                const paperRect = paper.getBoundingClientRect();
                const viewport = document.getElementById('viewport');
                const viewRect = viewport ? viewport.getBoundingClientRect() : null;

                let minX = viewRect ? Math.max(paperRect.left, viewRect.left) : paperRect.left;
                let maxX = viewRect ? Math.min(paperRect.right, viewRect.right) : paperRect.right;
                let minY = viewRect ? Math.max(paperRect.top, viewRect.top) : paperRect.top;
                let maxY = viewRect ? Math.min(paperRect.bottom, viewRect.bottom) : paperRect.bottom;

                const visibleSidebar = document.querySelector('#op-image-sidebar.visible, #op-selection-sidebar.visible, #op-shadow-sidebar.visible, #op-table-sidebar.visible, #op-wordart-sidebar.visible, #op-a11y-sidebar.visible, #op-graphics-sidebar.visible, #op-thesaurus-sidebar.visible, .sidebar-panel.visible');
                if (visibleSidebar) {
                    const sbRect = visibleSidebar.getBoundingClientRect();
                    if (sbRect.left > 0 && sbRect.left < maxX) {
                        maxX = sbRect.left;
                    }
                }

                if (minX <= maxX && minY <= maxY) {
                    const clampedX = Math.max(minX, Math.min(e.clientX, maxX));
                    const clampedY = Math.max(minY, Math.min(e.clientY, maxY));
                    const startX = Math.max(minX, Math.min(state.dragData.startX, maxX));
                    const startY = Math.max(minY, Math.min(state.dragData.startY, maxY));

                    box.style.left = Math.min(clampedX, startX) + 'px'; 
                    box.style.top = Math.min(clampedY, startY) + 'px';
                    box.style.width = Math.abs(clampedX - startX) + 'px'; 
                    box.style.height = Math.abs(clampedY - startY) + 'px';
                    box.style.display = 'block';
                }
            }
            return;
        }
        
        if(!state.selectedEl && (!state.multiSelected || state.multiSelected.length === 0)) return;
        
        const zoom = state.zoom || 1;
        const dx = (e.clientX - state.dragData.startX) / zoom;
        const dy = (e.clientY - state.dragData.startY) / zoom;

        if(state.dragMode === 'arrow-tip') {
            const d = state.dragData;
            let curDx = dx;
            let curDy = dy;
            if (d.el && d.el.style && d.el.style.transform) {
                const rotMatch = d.el.style.transform.match(/rotate\(([-\d.]+)deg\)/);
                if (rotMatch) {
                    const rotDeg = parseFloat(rotMatch[1]) || 0;
                    const rad = rotDeg * (Math.PI / 180);
                    const cos = Math.cos(rad);
                    const sin = Math.sin(rad);
                    curDx = dx * cos + dy * sin;
                    curDy = -dx * sin + dy * cos;
                }
            }

            let newHead = d.startHead;
            if (d.dir === 'right' || d.dir === 'double-h-right') {
                newHead = d.startHead - curDx;
            } else if (d.dir === 'left' || d.dir === 'double-h-left') {
                newHead = d.startHead + curDx;
            } else if (d.dir === 'up' || d.dir === 'double-v-top') {
                newHead = d.startHead + curDy;
            } else if (d.dir === 'down' || d.dir === 'double-v-bottom') {
                newHead = d.startHead - curDy;
            }

            const isVert = (d.dir === 'up' || d.dir === 'down' || d.dir.includes('double-v'));
            const isDouble = d.dir.includes('double');
            const maxHead = isVert 
                ? (isDouble ? Math.floor((d.h - 16) / 2) : d.h - 8)
                : (isDouble ? Math.floor((d.w - 16) / 2) : d.w - 8);

            newHead = Math.max(8, Math.min(Math.round(newHead), Math.max(10, maxHead)));

            if (typeof window.refreshSmartArrow === 'function') {
                window.refreshSmartArrow(d.el, d.w, d.h, newHead);
            }

            const overlay = document.querySelector('.selected-overlay');
            if (overlay && typeof window.updateArrowTipOverlay === 'function') {
                window.updateArrowTipOverlay(overlay, d.el, newHead);
            }
            return;
        }

        if (state.dragMode === 'connector-end') {
            const d = state.dragData;
            const paperEl = document.getElementById('paper');
            const pRect = paperEl ? paperEl.getBoundingClientRect() : null;
            if (pRect && d && d.el && window.AutoShapes) {
                const z = (typeof state !== 'undefined' && parseFloat(state.zoom)) || 1;
                let px = (e.clientX - pRect.left) / z;
                let py = (e.clientY - pRect.top) / z;
                const ow = d.origWorld;
                const otherX = d.end === 'start' ? ow.wx2 : ow.wx1;
                const otherY = d.end === 'start' ? ow.wy2 : ow.wy1;

                const sid = d.el.getAttribute('data-shape-id') || '';
                const isStraightLike = sid === 'line-straight' || sid === 'line-arrow' || sid === 'line-double-arrow' || sid === 'line-diagonal';
                let snapAnchor = null;
                if (e.shiftKey && isStraightLike) {
                    const adx = px - otherX;
                    const ady = py - otherY;
                    const len = Math.hypot(adx, ady);
                    if (len > 1) {
                        const ang = Math.round(Math.atan2(ady, adx) / (Math.PI / 12)) * (Math.PI / 12);
                        px = otherX + Math.cos(ang) * len;
                        py = otherY + Math.sin(ang) * len;
                    }
                    window.AutoShapes.clearSnapAnchorsOverlay();
                } else {
                    snapAnchor = window.AutoShapes.renderSnapAnchorsOverlay(px, py, d.el, z);
                    if (snapAnchor) {
                        px = snapAnchor.x;
                        py = snapAnchor.y;
                    }
                }
                d.snappedAnchor = snapAnchor;
                d._hasMoved = true;

                const wx1 = d.end === 'start' ? px : otherX;
                const wy1 = d.end === 'start' ? py : otherY;
                const wx2 = d.end === 'end' ? px : otherX;
                const wy2 = d.end === 'end' ? py : otherY;
                window.AutoShapes.setConnectorEndpointsWorld(d.el, wx1, wy1, wx2, wy2);
                const overlay = document.querySelector('.selected-overlay');
                if (overlay) {
                    overlay.style.left = d.el.style.left;
                    overlay.style.top = d.el.style.top;
                    overlay.style.width = d.el.style.width;
                    overlay.style.height = d.el.style.height;
                    overlay.style.transform = d.el.style.transform;
                    if (typeof window.updateConnectorEndHandles === 'function') window.updateConnectorEndHandles(overlay, d.el);
                    if (typeof window.updateShapeAdjustOverlay === 'function') window.updateShapeAdjustOverlay(overlay, d.el);
                }
            }
            return;
        }

        if (state.dragMode === 'shape-adjust') {
            const d = state.dragData;
            let curDx = dx;
            let curDy = dy;
            if (d.el && d.el.style && d.el.style.transform) {
                const rotMatch = d.el.style.transform.match(/rotate\(([-\d.]+)deg\)/);
                if (rotMatch) {
                    const rotDeg = parseFloat(rotMatch[1]) || 0;
                    const rad = rotDeg * (Math.PI / 180);
                    const cos = Math.cos(rad);
                    const sin = Math.sin(rad);
                    curDx = dx * cos + dy * sin;
                    curDy = -dx * sin + dy * cos;
                }
            }
            if (d.el) {
                const sxAttr = d.el.getAttribute('data-scaleX');
                const syAttr = d.el.getAttribute('data-scaleY');
                const isFlipX = (sxAttr === '-1') || (d.el.style && d.el.style.transform && (d.el.style.transform.includes('scaleX(-1)') || d.el.style.transform.includes('scale(-1')));
                const isFlipY = (syAttr === '-1') || (d.el.style && d.el.style.transform && (d.el.style.transform.includes('scaleY(-1)') || d.el.style.transform.includes(', -1)')));
                if (isFlipX) curDx = -curDx;
                if (isFlipY) curDy = -curDy;
            }
            d._hasMoved = true;
            const lx = d.startLx + curDx;
            const ly = d.startLy + curDy;
            if (window.AutoShapes && d.el) {
                window.AutoShapes.applyHandleForElement(d.el, d.handleIndex, lx, ly, d.w, d.h);
            }
            const overlay = document.querySelector('.selected-overlay');
            if (overlay && typeof window.updateShapeAdjustOverlay === 'function') {
                window.updateShapeAdjustOverlay(overlay, d.el);
            }
            return;
        }

        if(state.dragMode === 'text-margin') {
            const d = state.dragData;
            let curDx = dx;
            let curDy = dy;
            if (d.el && d.el.style && d.el.style.transform) {
                const rotMatch = d.el.style.transform.match(/rotate\(([-\d.]+)deg\)/);
                if (rotMatch) {
                    const rotDeg = parseFloat(rotMatch[1]) || 0;
                    const rad = rotDeg * (Math.PI / 180);
                    const cos = Math.cos(rad);
                    const sin = Math.sin(rad);
                    curDx = dx * cos + dy * sin;
                    curDy = -dx * sin + dy * cos;
                }
            }
            if (d.el) {
                const sxAttr = d.el.getAttribute('data-scaleX');
                const syAttr = d.el.getAttribute('data-scaleY');
                const isFlipX = (sxAttr === '-1') || (d.el.style && d.el.style.transform && (d.el.style.transform.includes('scaleX(-1)') || d.el.style.transform.includes('scale(-1)')));
                const isFlipY = (syAttr === '-1') || (d.el.style && d.el.style.transform && (d.el.style.transform.includes('scaleY(-1)') || d.el.style.transform.includes(', -1)')));
                if (isFlipX) curDx = -curDx;
                if (isFlipY) curDy = -curDy;
            }

            if (d.isAd && d.el) {
                // Clean any stray inline padding off element-content so badge shape is NEVER moved or squished!
                const content = d.el.querySelector('.element-content');
                if (content && content.style.padding) content.style.padding = '';
                d.el.style.padding = '';

                let newOffsetX = d.startOffsetX;
                let newOffsetY = d.startOffsetY;
                if (d.dir === 'top' || d.dir === 'bottom') {
                    newOffsetY = Math.round(Math.max(-60, Math.min(60, d.startOffsetY + curDy)));
                    d.el.setAttribute('data-ad-offset-y', String(newOffsetY));
                    if (window.AdvertisementEngine) {
                        window.AdvertisementEngine.updateAdvertisement(d.el, { offsetY: newOffsetY });
                    }
                    if (typeof window.updateTextMarginBadge === 'function') {
                        window.updateTextMarginBadge(d.el, d.dir, newOffsetY, false, false);
                    }
                } else if (d.dir === 'left' || d.dir === 'right') {
                    newOffsetX = Math.round(Math.max(-60, Math.min(60, d.startOffsetX + curDx)));
                    d.el.setAttribute('data-ad-offset-x', String(newOffsetX));
                    if (window.AdvertisementEngine) {
                        window.AdvertisementEngine.updateAdvertisement(d.el, { offsetX: newOffsetX });
                    }
                    if (typeof window.updateTextMarginBadge === 'function') {
                        window.updateTextMarginBadge(d.el, d.dir, newOffsetX, false, false);
                    }
                }

                const overlay = document.querySelector('.selected-overlay');
                if (overlay && typeof window.updateTextMarginControlsPositions === 'function') {
                    window.updateTextMarginControlsPositions(overlay, d.el);
                }
                return;
            }

            const isAlt = !!e.altKey;
            const target = d.target;
            if (target) {
                target.style.boxSizing = 'border-box';
                target.style.height = '100%';
                
                if (d.dir === 'top') {
                    let newTop = Math.max(0, Math.min(d.h - 16, Math.round(d.startPad.top + curDy)));
                    const textH = (typeof window.getEditableTextHeight === 'function') ? window.getEditableTextHeight(target) : Math.max(16, target.scrollHeight - (d.startPad.top + d.startPad.bottom));
                    const centerTop = Math.max(0, Math.round((d.h - textH) / 2));
                    const isCentered = (newTop === centerTop);
                    target.style.paddingTop = newTop + 'px';
                    if (isAlt) {
                        target.style.paddingBottom = newTop + 'px';
                    }
                    if (typeof window.updateTextMarginBadge === 'function') {
                        window.updateTextMarginBadge(d.el, 'top', newTop, isCentered, isAlt);
                    }
                } else if (d.dir === 'bottom') {
                    let newBottom = Math.max(0, Math.min(d.h - 16, Math.round(d.startPad.bottom - curDy)));
                    target.style.paddingBottom = newBottom + 'px';
                    if (isAlt) {
                        target.style.paddingTop = newBottom + 'px';
                    }
                    if (typeof window.updateTextMarginBadge === 'function') {
                        window.updateTextMarginBadge(d.el, 'bottom', newBottom, false, isAlt);
                    }
                } else if (d.dir === 'left') {
                    let newLeft = Math.max(0, Math.min(d.w - 16, Math.round(d.startPad.left + curDx)));
                    target.style.paddingLeft = newLeft + 'px';
                    if (isAlt) {
                        target.style.paddingRight = newLeft + 'px';
                    }
                    if (typeof window.updateTextMarginBadge === 'function') {
                        window.updateTextMarginBadge(d.el, 'left', newLeft, false, isAlt);
                    }
                } else if (d.dir === 'right') {
                    let newRight = Math.max(0, Math.min(d.w - 16, Math.round(d.startPad.right - curDx)));
                    target.style.paddingRight = newRight + 'px';
                    if (isAlt) {
                        target.style.paddingLeft = newRight + 'px';
                    }
                    if (typeof window.updateTextMarginBadge === 'function') {
                        window.updateTextMarginBadge(d.el, 'right', newRight, false, isAlt);
                    }
                }
                
                const overlay = document.querySelector('.selected-overlay');
                if (overlay && typeof window.updateTextMarginControlsPositions === 'function') {
                    window.updateTextMarginControlsPositions(overlay, d.el);
                }
            }
            return;
        }
        
        if(state.dragMode === 'shape-point') {
            const w = state.selectedEl.offsetWidth;
            const h = state.selectedEl.offsetHeight;
            const ptIndex = state.dragData.index;
            const pt = window._shapeEditContext.points[ptIndex];
            
            if (window._shapeEditContext.type === 'clip-path') {
                const pX = (dx / w) * 100;
                const pY = (dy / h) * 100;
                pt.x = Math.max(0, Math.min(100, state.dragData.startPtX + pX));
                pt.y = Math.max(0, Math.min(100, state.dragData.startPtY + pY));
                
                const newPoints = window._shapeEditContext.points.map(p => `${p.x}% ${p.y}%`).join(', ');
                window._shapeEditContext.contentDiv.style.clipPath = `polygon(${newPoints})`;
            } else if (window._shapeEditContext.type === 'svg-polygon') {
                const pX = (dx / w) * 100;
                const pY = (dy / h) * 100;
                pt.x = state.dragData.startPtX + pX;
                pt.y = state.dragData.startPtY + pY;
                
                const newPoints = window._shapeEditContext.points.map(p => `${p.x},${p.y}`).join(' ');
                window._shapeEditContext.svgPolygon.setAttribute('points', newPoints);
            }
            
            state.dragData.handle.style.left = pt.x + '%';
            state.dragData.handle.style.top = pt.y + '%';
            return;
        }
        else if(state.dragMode === 'drag') {
            if ((Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) && state.dragData) {
                state.dragData._hasMoved = true;
            }
            if(state.dragData.multi && state.dragData.multi.length > 0) {
                const gb = state.dragData.groupBounds || computeMultiDragBounds(state.dragData.multi.map(item => item.el));
                const s = window.applySnapping(gb.l + dx, gb.t + dy, gb.w, gb.h, state.dragData.multi[0].el, e);
                const adjDx = s.x - gb.l;
                const adjDy = s.y - gb.t;
                state.dragData.multi.forEach(item => {
                    item.el.style.left = (item.l + adjDx) + 'px';
                    item.el.style.top = (item.t + adjDy) + 'px';
                });
                if (typeof window.renderSelectionOverlays === 'function') {
                    window.renderSelectionOverlays();
                }
            } else { 
                const s = window.applySnapping(state.dragData.l + dx, state.dragData.t + dy, state.selectedEl.offsetWidth, state.selectedEl.offsetHeight, state.selectedEl, e);
                state.selectedEl.style.left = s.x + 'px'; state.selectedEl.style.top = s.y + 'px'; 
                if (typeof window.renderSelectionOverlays === 'function') {
                    window.renderSelectionOverlays();
                }
            }
            if(typeof floatToolbar !== 'undefined' && floatToolbar) { floatToolbar.style.display = 'none'; const _wa = document.getElementById('wa-float-toolbar'); if(_wa) _wa.style.display = 'none'; }
            if (window.AutoShapes && typeof window.AutoShapes.updateConnectedConnectors === 'function') {
                const movedList = (state.dragData.multi && state.dragData.multi.length > 0)
                    ? state.dragData.multi.map(it => it.el)
                    : (state.selectedEl ? [state.selectedEl] : null);
                window.AutoShapes.updateConnectedConnectors(movedList);
            }
        }
        else if(state.dragMode === 'pan-image') {
            const img = state.selectedEl.querySelector('img'); 
            img.style.left = (state.dragData.l + dx) + 'px'; img.style.top = (state.dragData.t + dy) + 'px';
        }
        else if(state.dragMode === 'rotate') {
            if (state.dragData) {
                state.dragData._hasMoved = true;
            }
            if (state.multiSelected && state.multiSelected.length > 1) {
                const d = state.dragData;
                const currentAngle = Math.atan2(e.clientY - d.screenCy, e.clientX - d.screenCx);
                const deltaRad = currentAngle - d.startAngle;
                const deltaDeg = deltaRad * (180 / Math.PI);
                const cosT = Math.cos(deltaRad); const sinT = Math.sin(deltaRad);
                
                d.items.forEach(item => {
                    const new_dx = item.dx * cosT - item.dy * sinT;
                    const new_dy = item.dx * sinT + item.dy * cosT;
                    item.el.style.left = (d.cx + new_dx - item.w/2) + 'px';
                    item.el.style.top = (d.cy + new_dy - item.h/2) + 'px';
                    item.el.style.transform = `rotate(${item.origRot + deltaDeg}deg)`;
                });

                const groupOverlay = document.getElementById('group-selection-overlay');
                if (groupOverlay) {
                    groupOverlay.style.transformOrigin = 'center center';
                    groupOverlay.style.transform = `rotate(${deltaDeg}deg)`;
                }
            } else {
                const angle = Math.atan2(e.clientY - state.dragData.cy, e.clientX - state.dragData.cx) * (180/Math.PI);
                state.selectedEl.style.transform = `rotate(${angle + 90}deg)`;
                if (typeof window.renderSelectionOverlays === 'function') {
                    window.renderSelectionOverlays();
                }
            }
            if (window.AutoShapes && typeof window.AutoShapes.updateConnectedConnectors === 'function') {
                const movedList = (state.dragData && state.dragData.items)
                    ? state.dragData.items.map(it => it.el)
                    : (state.selectedEl ? [state.selectedEl] : null);
                window.AutoShapes.updateConnectedConnectors(movedList);
            }
        }
        else if(state.dragMode === 'resize') {
            const d = state.dragData; 
            const zoom = state.zoom || 1;
            const dx = (e.clientX - d.startX) / zoom;
            const dy = (e.clientY - d.startY) / zoom;
            if ((Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) && d) {
                d._hasMoved = true;
            }

            if (d.isGroup) {
                let deltaW = 0;
                let deltaH = 0;
                const isCenterResize = !!(e.ctrlKey || e.metaKey);

                if (isCenterResize) {
                    if (d.dir.includes('e')) deltaW = 2 * dx;
                    else if (d.dir.includes('w')) deltaW = -2 * dx;

                    if (d.dir.includes('s')) deltaH = 2 * dy;
                    else if (d.dir.includes('n')) deltaH = -2 * dy;
                } else {
                    if (d.dir.includes('e')) deltaW = dx;
                    else if (d.dir.includes('w')) deltaW = -dx;

                    if (d.dir.includes('s')) deltaH = dy;
                    else if (d.dir.includes('n')) deltaH = -dy;
                }

                let newGroupW = d.groupW + deltaW;
                let newGroupH = d.groupH + deltaH;
                const minGroupW = 20;
                const minGroupH = 20;

                const isAspectLocked = e.shiftKey;
                if (isAspectLocked) {
                    const safeW = d.groupW || 1;
                    const safeH = d.groupH || 1;
                    const scaleFactorX = Math.abs(newGroupW / safeW);
                    const scaleFactorY = Math.abs(newGroupH / safeH);
                    let dominantScale = 1;
                    if (d.dir === 'e' || d.dir === 'w') dominantScale = scaleFactorX;
                    else if (d.dir === 'n' || d.dir === 's') dominantScale = scaleFactorY;
                    else dominantScale = Math.max(scaleFactorX, scaleFactorY);

                    newGroupW = Math.max(minGroupW, safeW * dominantScale);
                    newGroupH = Math.max(minGroupH, safeH * dominantScale);
                    deltaW = newGroupW - d.groupW;
                    deltaH = newGroupH - d.groupH;
                } else {
                    if (newGroupW < minGroupW) {
                        newGroupW = minGroupW;
                        deltaW = newGroupW - d.groupW;
                    }
                    if (newGroupH < minGroupH) {
                        newGroupH = minGroupH;
                        deltaH = newGroupH - d.groupH;
                    }
                }

                let newGroupL = d.groupL;
                let newGroupT = d.groupT;

                if (isCenterResize) {
                    newGroupL = (d.groupL + d.groupW / 2) - newGroupW / 2;
                    newGroupT = (d.groupT + d.groupH / 2) - newGroupH / 2;
                } else {
                    if (d.dir.includes('w')) newGroupL = d.groupL + (d.groupW - newGroupW);
                    if (d.dir.includes('n')) newGroupT = d.groupT + (d.groupH - newGroupH);
                }

                const factorX = (d.groupW > 0) ? (newGroupW / d.groupW) : 1;
                const factorY = (d.groupH > 0) ? (newGroupH / d.groupH) : 1;

                d.items.forEach(item => {
                    const relX = item.l - d.groupL;
                    const relY = item.t - d.groupT;

                    const itemNewL = newGroupL + relX * factorX;
                    const itemNewT = newGroupT + relY * factorY;
                    const itemNewW = Math.max(10, item.w * factorX);
                    const itemNewH = Math.max(10, item.h * factorY);

                    item.el.style.left = itemNewL + 'px';
                    item.el.style.top = itemNewT + 'px';
                    item.el.style.width = itemNewW + 'px';
                    item.el.style.height = itemNewH + 'px';

                    if (item.imgData && item.imgData.isLegacyPixelCrop) {
                        const img = item.el.querySelector('img');
                        if (img) {
                            const ratioX = itemNewW / item.w;
                            const ratioY = itemNewH / item.h;
                            img.style.width = (item.imgData.w * ratioX) + 'px';
                            img.style.height = (item.imgData.h * ratioY) + 'px';
                            img.style.left = (item.imgData.left * ratioX) + 'px';
                            img.style.top = (item.imgData.top * ratioY) + 'px';
                        }
                    }

                    if (typeof syncWordArt === 'function' && item.el.querySelector('.wa-text')) syncWordArt(item.el);
                    if (item.el.querySelector('.beta-wa-img') && typeof window.refreshBetaWordArt === 'function') {
                        window.refreshBetaWordArt(item.el);
                    }
                    if ((item.el.getAttribute('data-type') === 'smart-arrow' || item.el.querySelector('.smart-arrow-svg')) && typeof window.refreshSmartArrow === 'function') {
                        window.refreshSmartArrow(item.el, itemNewW, itemNewH);
                    }
                    if (item.el.hasAttribute('data-shape-id') && typeof window.refreshAutoShape === 'function') {
                        window.refreshAutoShape(item.el, itemNewW, itemNewH);
                    }
                });

                if (typeof window.renderSelectionOverlays === 'function') {
                    window.renderSelectionOverlays();
                }
                if (window.AutoShapes && typeof window.AutoShapes.updateConnectedConnectors === 'function') {
                    window.AutoShapes.updateConnectedConnectors(d.items.map(it => it.el));
                }

                if (typeof floatToolbar !== 'undefined' && floatToolbar) { 
                    floatToolbar.style.display = 'none'; 
                    const _wa = document.getElementById('wa-float-toolbar'); 
                    if(_wa) _wa.style.display = 'none'; 
                }
                return;
            }

            const u = d.u || { x: 1, y: 0 };
            const v = d.v || { x: 0, y: 1 };

            // Project screen deltas onto element's local basis axes
            const localDx = dx * u.x + dy * u.y;
            const localDy = dx * v.x + dy * v.y;

            const sX = Math.abs(d.scaleX) || 1;
            const sY = Math.abs(d.scaleY) || 1;

            let deltaW = 0;
            let deltaH = 0;

            const isCenterResize = !!(e.ctrlKey || e.metaKey);

            if (isCenterResize) {
                if (d.dir.includes('e')) deltaW = 2 * localDx;
                else if (d.dir.includes('w')) deltaW = -2 * localDx;

                if (d.dir.includes('s')) deltaH = 2 * localDy;
                else if (d.dir.includes('n')) deltaH = -2 * localDy;
            } else {
                if (d.dir.includes('e')) deltaW = localDx;
                else if (d.dir.includes('w')) deltaW = -localDx;

                if (d.dir.includes('s')) deltaH = localDy;
                else if (d.dir.includes('n')) deltaH = -localDy;
            }

            let rawW = d.w + deltaW;
            let rawH = d.h + deltaH;

            const isTable = !!(state.selectedEl && (state.selectedEl.querySelector('table') || (d.minW && d.minW > 10)));
            const isArrow = !!(state.selectedEl && (
                state.selectedEl.getAttribute('data-type') === 'smart-arrow' ||
                state.selectedEl.getAttribute('data-type') === 'arrow' ||
                state.selectedEl.querySelector('.smart-arrow-svg') ||
                state.selectedEl.querySelector('.smart-arrow-baked-img') ||
                state.selectedEl.hasAttribute('data-arrow-style')
            ));
            const canMirror = !state.cropMode && !isTable && !isArrow;
            const minW = d.minW !== undefined ? d.minW : 10;
            const minH = d.minH !== undefined ? d.minH : 10;

            // Aspect Ratio Lock (Standard Resize Only):
            // - Corner handles (nw, ne, sw, se): XOR with Shift (locked when element is locked; Shift temporarily toggles).
            // - Middle edge handles (n, s, e, w): free single-axis resize even when locked; Shift scales proportionally.
            const isElementLocked = (typeof window.isElementAspectLocked === 'function')
                ? window.isElementAspectLocked(state.selectedEl)
                : !!(state.selectedEl && state.selectedEl.getAttribute('data-aspect-lock') !== 'false' && state.selectedEl.getAttribute('data-lock-aspect') !== 'false');
            const isCornerHandle = (d.dir === 'nw' || d.dir === 'ne' || d.dir === 'sw' || d.dir === 'se');
            const isMiddleEdgeHandle = (d.dir === 'n' || d.dir === 's' || d.dir === 'e' || d.dir === 'w');
            const isAspectLocked = !state.cropMode && (
                isCornerHandle
                    ? (isElementLocked !== Boolean(e.shiftKey))
                    : (isMiddleEdgeHandle ? Boolean(e.shiftKey) : (isElementLocked !== Boolean(e.shiftKey)))
            );
            if (!state.cropMode && typeof window.updateResizeStatusHint === 'function') {
                window.updateResizeStatusHint(d.dir, isElementLocked, Boolean(e.shiftKey));
            }
            d._usedFreeResize = !isAspectLocked && !state.cropMode;
            if (isAspectLocked) {
                const safeW = d.w || 1;
                const safeH = d.h || 1;
                const scaleFactorX = Math.abs(rawW / safeW);
                const scaleFactorY = Math.abs(rawH / safeH);
                const minScale = Math.max(minW / safeW, minH / safeH);
                let dominantScale = 1;
                if (d.dir === 'e' || d.dir === 'w') dominantScale = scaleFactorX;
                else if (d.dir === 'n' || d.dir === 's') dominantScale = scaleFactorY;
                else dominantScale = Math.max(scaleFactorX, scaleFactorY);
                dominantScale = Math.max(dominantScale, minScale);

                if (canMirror) {
                    const signX = rawW < 0 ? -1 : 1;
                    const signY = rawH < 0 ? -1 : 1;
                    const magW = Math.max(minW, safeW * dominantScale);
                    const magH = Math.max(minH, safeH * dominantScale);
                    rawW = signX * magW;
                    rawH = signY * magH;
                } else {
                    rawW = Math.max(minW, safeW * dominantScale);
                    rawH = Math.max(minH, safeH * dominantScale);
                }
                deltaW = rawW - d.w;
                deltaH = rawH - d.h;
            } else {
                if (!canMirror) {
                    if (rawW < minW) {
                        rawW = minW;
                        deltaW = rawW - d.w;
                    }
                    if (rawH < minH) {
                        rawH = minH;
                        deltaH = rawH - d.h;
                    }
                }
            }

            // Calculate center shift in local element coordinates
            let deltaCenterLocalX = 0;
            let deltaCenterLocalY = 0;

            if (!isCenterResize) {
                if (d.dir.includes('e')) deltaCenterLocalX = deltaW / 2;
                else if (d.dir.includes('w')) deltaCenterLocalX = -deltaW / 2;

                if (d.dir.includes('s')) deltaCenterLocalY = deltaH / 2;
                else if (d.dir.includes('n')) deltaCenterLocalY = -deltaH / 2;
            }

            // Transform local center displacement back to paper coordinates
            const deltaCenterPaperX = deltaCenterLocalX * u.x + deltaCenterLocalY * v.x;
            const deltaCenterPaperY = deltaCenterLocalX * u.y + deltaCenterLocalY * v.y;

            const curCx = (d.cx !== undefined) ? d.cx : (d.l + d.w / 2);
            const curCy = (d.cy !== undefined) ? d.cy : (d.t + d.h / 2);
            const newCx = curCx + deltaCenterPaperX;
            const newCy = curCy + deltaCenterPaperY;

            const finalW = Math.max(minW, Math.abs(rawW));
            const finalH = Math.max(minH, Math.abs(rawH));

            const newL = newCx - finalW / 2;
            const newT = newCy - finalH / 2;

            if (state.cropMode) {
                let imgDx = 0;
                let imgDy = 0;
                if (isCenterResize) {
                    if (d.dir.includes('e') || d.dir.includes('w')) imgDx = (localDx / sX);
                    if (d.dir.includes('s') || d.dir.includes('n')) imgDy = (localDy / sY);
                } else {
                    if (d.dir.includes('w')) imgDx = -(localDx / sX);
                    if (d.dir.includes('n')) imgDy = -(localDy / sY);
                }
                const img = state.selectedEl.querySelector('img');
                if (img) {
                    // ✨ THE FIX: We use the saved d.imgL so it adds the delta safely without returning NaN!
                    if (imgDx !== 0 && d.imgL !== undefined) img.style.left = (d.imgL + imgDx) + 'px';
                    if (imgDy !== 0 && d.imgT !== undefined) img.style.top = (d.imgT + imgDy) + 'px';
                }
                
                if (finalW >= minW) { state.selectedEl.style.width = finalW + 'px'; state.selectedEl.style.left = newL + 'px'; }
                if (finalH >= minH) { state.selectedEl.style.height = finalH + 'px'; state.selectedEl.style.top = newT + 'px'; }
            } else {
                let finalScaleX = d.scaleX, finalScaleY = d.scaleY;
                if (canMirror) {
                    if (rawW < 0) finalScaleX = -1 * d.scaleX;
                    if (rawH < 0) finalScaleY = -1 * d.scaleY;
                }
                
                if (finalW >= minW) { state.selectedEl.style.width = finalW + 'px'; state.selectedEl.style.left = newL + 'px'; }
                if (finalH >= minH) { state.selectedEl.style.height = finalH + 'px'; state.selectedEl.style.top = newT + 'px'; }

                const img = state.selectedEl.querySelector('img');
                if (img && d.isLegacyPixelCrop && d.imgW !== undefined) {
                    const ratioX = finalW / Math.abs(d.w), ratioY = finalH / Math.abs(d.h);
                    img.style.width = (d.imgW * ratioX) + 'px'; img.style.height = (d.imgH * ratioY) + 'px';
                    img.style.left = (d.imgL * ratioX) + 'px'; img.style.top = (d.imgT * ratioY) + 'px';
                }
                
                const _contentEl = state.selectedEl.querySelector('.element-content');
                let _t3d = '';
                if (_contentEl) {
                    const rx = _contentEl.getAttribute('data-3d-rx') || 0;
                    const ry = _contentEl.getAttribute('data-3d-ry') || 0;
                    const rz = _contentEl.getAttribute('data-3d-rz') || 0;
                    const p = _contentEl.getAttribute('data-3d-p') || 800;
                    if (rx != 0 || ry != 0 || rz != 0) _t3d = ` perspective(${p}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg)`;
                    _contentEl.style.transform = `scale(${finalScaleX}, ${finalScaleY})${_t3d}`;
                }
                state.selectedEl.setAttribute('data-scaleX', finalScaleX); state.selectedEl.setAttribute('data-scaleY', finalScaleY);
                if(typeof syncWordArt === 'function' && state.selectedEl.querySelector('.wa-text')) syncWordArt(state.selectedEl);
                if(state.selectedEl && state.selectedEl.querySelector('.beta-wa-img')) {
                    if (window._waResizeTimer) clearTimeout(window._waResizeTimer);
                    window._waResizeTimer = setTimeout(() => {
                        if (state.selectedEl && typeof window.refreshBetaWordArt === 'function') {
                            window.refreshBetaWordArt(state.selectedEl);
                        }
                    }, 40);
                }
                if(state.selectedEl && (state.selectedEl.getAttribute('data-type') === 'smart-arrow' || state.selectedEl.querySelector('.smart-arrow-svg'))) {
                    if (typeof window.refreshSmartArrow === 'function') {
                        window.refreshSmartArrow(state.selectedEl, finalW, finalH);
                    }
                    const overlay = document.querySelector('.selected-overlay');
                    if (overlay && typeof window.updateArrowTipOverlay === 'function') {
                        window.updateArrowTipOverlay(overlay, state.selectedEl);
                    }
                }
                if (state.selectedEl && state.selectedEl.hasAttribute('data-shape-id') && typeof window.refreshAutoShape === 'function') {
                    window.refreshAutoShape(state.selectedEl, finalW, finalH);
                    const overlay = document.querySelector('.selected-overlay');
                    if (overlay && typeof window.updateShapeAdjustOverlay === 'function') {
                        window.updateShapeAdjustOverlay(overlay, state.selectedEl);
                    }
                }
                if(state.selectedEl && state.selectedEl.hasAttribute('data-border-art') && window.BorderArtEngine) {
                    window.BorderArtEngine.refreshElement(state.selectedEl, finalW, finalH);
                }
            }
            if (typeof window.renderSelectionOverlays === 'function') {
                window.renderSelectionOverlays();
            }
            if (window.AutoShapes && typeof window.AutoShapes.updateConnectedConnectors === 'function' && state.selectedEl) {
                window.AutoShapes.updateConnectedConnectors([state.selectedEl]);
            }
            if(typeof floatToolbar !== 'undefined' && floatToolbar) { floatToolbar.style.display = 'none'; const _wa = document.getElementById('wa-float-toolbar'); if(_wa) _wa.style.display = 'none'; }
        }
        if (state.dragMode && (state.dragMode === 'drag' || state.dragMode === 'resize' || state.dragMode === 'rotate' || state.dragMode === 'shape-adjust')) {
            if (window.TextWrapEngine && typeof window.TextWrapEngine.scheduleRefresh === 'function') {
                window.TextWrapEngine.scheduleRefresh(document.getElementById('paper'));
            }
        }
        if (state.dragMode && typeof window.syncRealtimeThumbnailDrag === 'function') {
            window.syncRealtimeThumbnailDrag();
        }
    };

    window.addEventListener('mouseup', function() {
        if (typeof state !== 'undefined' && state.dragMode === 'text-margin') {
            document.querySelectorAll('.text-margin-handle.dragging').forEach(h => h.classList.remove('dragging'));
            document.querySelectorAll('.text-margin-container.dragging').forEach(c => c.classList.remove('dragging'));
            const badge = document.querySelector('.text-margin-badge');
            if (badge) badge.style.display = 'none';
            if (typeof pushHistory === 'function') pushHistory();
            if (typeof updateThumbnails === 'function') updateThumbnails();
            state.dragMode = null;
        }
        if (typeof state !== 'undefined' && state.dragMode === 'connector-end') {
            const d = state.dragData;
            document.querySelectorAll('.connector-end-handle.dragging').forEach(h => h.classList.remove('dragging'));
            document.querySelectorAll('.selected-overlay.is-adjusting-shape').forEach(o => o.classList.remove('is-adjusting-shape'));
            if (window.AutoShapes) {
                if (d && d.el && d._hasMoved) {
                    window.AutoShapes.bindConnectorEndpoint(d.el, d.end, d.snappedAnchor || null);
                    window.AutoShapes.refresh(d.el);
                }
                window.AutoShapes.clearSnapAnchorsOverlay();
            }
            if (d && d._hasMoved && typeof pushHistory === 'function') pushHistory();
            if (d && d._hasMoved && typeof updateThumbnails === 'function') updateThumbnails();
            state.dragMode = null;
            if (typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
        }
        if (typeof state !== 'undefined' && state.dragMode === 'shape-adjust') {
            const hadMoved = !!(state.dragData && state.dragData._hasMoved);
            document.querySelectorAll('.shape-adjust-handle.dragging').forEach(h => h.classList.remove('dragging'));
            document.querySelectorAll('.selected-overlay.is-adjusting-shape').forEach(o => o.classList.remove('is-adjusting-shape'));
            if (hadMoved && window.TextWrapEngine && typeof window.TextWrapEngine.scheduleRefresh === 'function') {
                window.TextWrapEngine.scheduleRefresh(document.getElementById('paper'), { immediate: true });
            }
            if (hadMoved && typeof pushHistory === 'function') pushHistory();
            if (hadMoved && typeof updateThumbnails === 'function') updateThumbnails();
            state.dragMode = null;
        }
    }, true);

    console.log("✅ Definitive Crop Anchor Fix installed.");
})();
})();


(function installGraphicsManagerSidebar() {
    document.getElementById('op-graphics-sidebar')?.remove();

    const panel = document.createElement('div');
    panel.id = 'op-graphics-sidebar';
    panel.className = 'sidebar-panel op-sidebar';
    panel.innerHTML = `<div class="op-sidebar-header">
            <span class="op-sidebar-title">Graphics Manager</span>
            <div class="op-sidebar-top-btns">
                <button class="custom-dialog-close" onclick="document.getElementById('op-graphics-sidebar').classList.remove('visible')"><i class="fas fa-times"></i></button>
            </div>
        </div>
        <div id="graphics-manager-results" style="padding: 15px; overflow-y:auto; height:calc(100% - 50px); background:transparent;"></div>
    `;
    let workspace = document.querySelector('.workspace');
    if (workspace) workspace.appendChild(panel);
    else document.body.appendChild(panel);
})();

// ==========================================
// CORE ENGINE PERFORMANCE PATCHES
// ==========================================

// 2. Hijack the heavy history serializer (FIXED: Debounce & Canonical Dedup Delegation)
const originalPushHistory = pushHistory;
let historyTimer = null;
let lastSavedHistoryState = "";
let lastSavedHistoryStructure = "";

window.originalPushHistory = originalPushHistory;
window.syncLastSavedHistory = function() {
    lastSavedHistoryState = document.getElementById('paper') ? document.getElementById('paper').innerHTML : "";
    lastSavedHistoryStructure = (typeof state !== 'undefined') ? `${state.pages.length}_${state.hasMasterPage}_${state.headersVisible}_${state.currentPageIndex}` : "";
};

window.hasPendingHistory = function() {
    return Boolean(historyTimer || window._opKeyupHistoryTimer);
};

window.cancelPendingHistory = function() {
    if (historyTimer) {
        clearTimeout(historyTimer);
        historyTimer = null;
    }
    if (window._opKeyupHistoryTimer) {
        clearTimeout(window._opKeyupHistoryTimer);
        window._opKeyupHistoryTimer = null;
    }
};

window.flushHistory = function() {
    window.cancelPendingHistory();
    if (window._isRestoringHistory === true) return;
    const prevLen = (typeof state !== 'undefined' && state && Array.isArray(state.history)) ? state.history.length : 0;
    const prevIdx = (typeof state !== 'undefined' && state) ? state.historyIndex : -1;
    originalPushHistory();
    window.syncLastSavedHistory();
    if (typeof window._opNotifyHistoryMutation === 'function') {
        window._opNotifyHistoryMutation(prevLen, prevIdx);
    }
};

pushHistory = function(immediate = false) {
    if (window._isRestoringHistory === true) return;
    if (immediate) {
        window.flushHistory();
        return;
    }
    // 1. Clear the timer so dragging/typing bursts do not trigger 100 saves
    if (historyTimer) {
        clearTimeout(historyTimer);
        historyTimer = null;
    }

    // 2. Wait 250ms after the user finishes dragging/typing, then let originalPushHistory deduplicate canonically
    historyTimer = setTimeout(() => {
        historyTimer = null;
        if (window._isRestoringHistory === true) return;
        const prevLen = (typeof state !== 'undefined' && state && Array.isArray(state.history)) ? state.history.length : 0;
        const prevIdx = (typeof state !== 'undefined' && state) ? state.historyIndex : -1;
        originalPushHistory();
        window.syncLastSavedHistory();
        if (typeof window._opNotifyHistoryMutation === 'function') {
            window._opNotifyHistoryMutation(prevLen, prevIdx);
        }
    }, 250);
};
window.pushHistory = pushHistory;

// 3. Hijack the synchronous layout thrashing from typing
const originalForceRepaint = forceRepaint;
forceRepaint = function() {
    // Same trick. Let the UI update the text, then fix the focus a split-second later.
    setTimeout(() => {
        originalForceRepaint();
    }, 10);
};


// ==========================================
// PRINT ENGINE CROP MASK FIX
// ==========================================

const cropStyle = document.createElement('style');
cropStyle.innerHTML = `
    @media print {
        .print-crop-mask {
            overflow: hidden !important;
            clip-path: inset(0) !important;
            -webkit-clip-path: inset(0) !important;
            contain: paint !important;
        }
    }
`;
document.head.appendChild(cropStyle);

window.addEventListener('beforeprint', () => {
    const spooler = document.getElementById('op-print-spooler');
    if (spooler) {
        spooler.querySelectorAll('img').forEach(img => {
            if (img.parentElement) img.parentElement.classList.add('print-crop-mask');
        });
    }
});


// ==========================================
// AUTO-ROTATION MIXED ORIENTATION FIX
// ==========================================

// 1. Global registry to remember which pages we've already auto-fixed.
// This ensures we NEVER fight the user if they manually click the Orient button later!
window._orientedPagesRegistry = window._orientedPagesRegistry || new Set();

// --- MAIN CANVAS ENGINE ---
setInterval(() => {
    if (document.hidden) return;
    if (!state.pages || state.pages.length === 0) return;

    const currentPage = state.pages[state.currentPageIndex];
    if (!currentPage || !currentPage.id) return;
    
    // 2. If we haven't checked this specific page yet, check it!
    if (!window._orientedPagesRegistry.has(currentPage.id)) {
        window._orientedPagesRegistry.add(currentPage.id); // Lock it permanently for this session
        
        // If the page already has an explicit orientation assigned, never mutate it!
        if (currentPage.orientation) return;
        
        const bgEl = currentPage.elements.find(e => e.imgSrc && e.imgSrc.startsWith('data:image'));
        
        if (bgEl) {
            const img = new Image();
            img.onload = function() {
                let needsFix = false;
                
                if (img.width > img.height) { 
                    if (currentPage.width !== "1123px") {
                        currentPage.width = "1123px";
                        currentPage.height = "794px";
                        needsFix = true;
                    }
                } else { 
                    if (currentPage.width !== "794px") {
                        currentPage.width = "794px";
                        currentPage.height = "1123px";
                        needsFix = true;
                    }
                }

                if (needsFix) {
                    const paperEl = document.getElementById('paper');
                    if (paperEl) {
                        paperEl.style.width = currentPage.width;
                        paperEl.style.height = currentPage.height;
                    }
                    if (typeof window.renderPage === 'function') window.renderPage(currentPage);
                    if (typeof window.updateThumbnails === 'function') window.updateThumbnails(); 
                }
            };
            img.src = bgEl.imgSrc;
        }
    }
    // NOTE: The aggressive 50ms "Safety Catch" that was fighting your button has been removed!
}, 100);



// ==========================================
// THUMBNAIL ASPECT RATIO FIX
// ==========================================

// --- THUMBNAIL ENGINE (MutationObserver) ---
// Added a safety check to ensure it only boots up once, preventing double-bouncing!
if (!window._thumbObserverRunning) {
    const thumbObserver = new MutationObserver(() => {
        if (!state.pages || state.pages.length === 0) return;
        
        const thumbs = document.querySelectorAll('.page-thumb, .thumbnail, .thumb, .sidebar-thumb, .thumb-item');
        
        thumbs.forEach((thumbNode, index) => {
            const pageData = state.pages[index];
            if (!pageData) return;

            const pW = parseFloat(pageData.width) || 794;
            const pH = parseFloat(pageData.height) || 1123;
            const expectedRatio = `${pW} / ${pH}`;

            if (thumbNode.style.aspectRatio !== expectedRatio) {
                thumbNode.style.aspectRatio = expectedRatio;
                thumbNode.style.height = "auto";
            }

            const innerElements = thumbNode.querySelectorAll('canvas, img');
            innerElements.forEach(el => {
                if (el.closest('.pub-thumb-element')) return;
                if (el.style.objectFit !== "contain") {
                    el.style.width = "100%";
                    el.style.height = "100%";
                    el.style.objectFit = "contain";
                }
            });
        });
    });

    thumbObserver.observe(document.body, { childList: true, subtree: true });
    window._thumbObserverRunning = true; // Lock the observer
}

// ==========================================
// ANTI-IFRAME HIJACK SECURITY PATCH
// ==========================================

if (window.top !== window.self) {
    if (document.referrer && document.referrer.includes("typespectrum.com")) {
      try {
        // Try to hijack the entire browser tab and redirect to your site
        window.top.location.href = "https://ywa.app";
      } catch (e) {
        // If the browser blocks the hijack, absolutely nuke the iframe content
        document.documentElement.innerHTML = `
          <head>
            <title>ERROR</title>
          </head>
          <body style="margin: 0; padding: 0; overflow: hidden;">
            <div style="position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background-color: #e50000; color: white; z-index: 2147483647; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; font-family: system-ui, -apple-system, sans-serif; padding: 20px; box-sizing: border-box;">
              <h1 style="font-size: clamp(24px, 5vw, 48px); margin: 0 0 15px 0; text-transform: uppercase; letter-spacing: 2px;">
                ⚠️ Error ⚠️
              </h1>
              <p style="font-size: clamp(16px, 3vw, 24px); margin: 0 0 10px 0; line-height: 1.5;">
                This WebApp can not be displayed here.
              </p>
              <p style="font-size: clamp(14px, 2.5vw, 20px); margin: 0; line-height: 1.5;">
                Possible Scam site detected</strong>.<br>
                For security, Please visit ywa.app to use it.
              </p>
            </div>
          </body>
        `;
      }
    }
  }

// ==========================================
// ANTI AD-OVERLAY SECURITY PATCH (v5.17.0)
// ==========================================

// Helper to verify trusted cloud desktop platforms (e.g. puter.com)
function isPuterEnvironment() {
    const isPuterHost = (hostname) => {
        if (!hostname) return false;
        const h = hostname.toLowerCase();
        return h === 'puter.com' || h.endsWith('.puter.com') || h === 'puter.site' || h.endsWith('.puter.site');
    };

    try {
        // 1. Current window hostname
        if (isPuterHost(window.location.hostname)) return true;
    } catch (e) {}

    try {
        // 2. Ancestor origins (supported in Chrome/Chromium/Safari/Edge)
        if (window.location && window.location.ancestorOrigins) {
            for (let i = 0; i < window.location.ancestorOrigins.length; i++) {
                try {
                    const originHost = new URL(window.location.ancestorOrigins[i]).hostname;
                    if (isPuterHost(originHost)) return true;
                } catch (err) {
                    const orig = (window.location.ancestorOrigins[i] || '').toLowerCase();
                    if (orig.includes('//puter.com') || orig.includes('.puter.com') || orig.includes('//puter.site') || orig.includes('.puter.site')) return true;
                }
            }
        }
    } catch (e) {}

    try {
        // 3. Document referrer from parent frame
        if (document.referrer) {
            try {
                const refHost = new URL(document.referrer).hostname;
                if (isPuterHost(refHost)) return true;
            } catch (err) {
                const ref = document.referrer.toLowerCase();
                if (ref.includes('//puter.com') || ref.includes('.puter.com') || ref.includes('//puter.site') || ref.includes('.puter.site')) return true;
            }
        }
    } catch (e) {}

    try {
        // 4. Same-origin top window location
        if (window.top && window.top !== window.self && window.top.location) {
            if (isPuterHost(window.top.location.hostname)) return true;
        }
    } catch (e) {}

    try {
        // 5. Puter runtime environment object
        if (typeof window.puter !== 'undefined' || (window.parent && typeof window.parent.puter !== 'undefined')) {
            return true;
        }
    } catch (e) {}

    return false;
}
window.isPuterEnvironment = isPuterEnvironment;

// --- ANTI AD-OVERLAY (INTERSECTION OBSERVER V2) ---
document.addEventListener('DOMContentLoaded', () => {
    // Only run if we are inside an iframe
    if (window.self === window.top) return;

    // Exempt trusted platforms like puter.com from overlay occlusion checks
    if (isPuterEnvironment()) return;

    try {
        const observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                // If the element is intersecting the viewport but is NOT visible (e.g. occluded by a parent iframe's overlay ad)
                if (entry.isIntersecting && !entry.isVisible) {
                    if (isPuterEnvironment()) return;
                    if (!window.hasShownOverlayWarning) {
                        window.hasShownOverlayWarning = true;
                        DialogSystem.show('Security Warning', '<div style="text-align:center; padding: 20px;"><i class="fas fa-shield-alt fa-3x" style="color:#d32f2f; margin-bottom:15px;"></i><br><h3 style="margin-top:0;">Suspicious Activity Detected</h3><p>It appears this website is overlaying unauthorized content (like ads) on top of Open Publisher.</p><p>Open Publisher is a 100% free tool. Please be careful as the surrounding site may be trying to mislead you.</p></div>', null, true);
                    }
                }
            });
        }, { 
            trackVisibility: true, 
            delay: 100 
        });
        
        // We observe the body. If the scammer places an ad anywhere over the body, it triggers.
        observer.observe(document.body);
    } catch (e) {
        // The user's browser does not support trackVisibility (e.g. Firefox/Safari).
        // Fail silently to avoid breaking legitimate usage.
    }
});
// CONTINUOUS FONT SIZE SCALING
window._fontSizeSpinTimer = null;
window._fontSizeSpinTimeout = null;
window._fontSizeSpinDirty = false;
window.holdSpinFontSize = function(inputId, amount) {
    const input = document.getElementById(inputId);
    if (!input) return;
    const update = () => {
        const current = parseInt(input.value) || 12;
        const next = Math.max(1, current + amount);
        input.value = next;
        window._fontSizeSpinDirty = true;
        if(typeof setTrueFontSize === 'function') setTrueFontSize(next + 'px', { commitHistory: false });
    };
    update();
    window._fontSizeSpinTimeout = setTimeout(() => {
        window._fontSizeSpinTimer = setInterval(update, 75);
    }, 400);
};
window.stopSpinFontSize = function() {
    clearTimeout(window._fontSizeSpinTimeout);
    clearInterval(window._fontSizeSpinTimer);
    if (window._fontSizeSpinDirty) {
        window._fontSizeSpinDirty = false;
        window._opFontSizeLivePreviewing = false;
        if (typeof window.clearGranularTextHistory === 'function' && typeof state !== 'undefined' && state.selectedEl) {
            const ed = state.selectedEl.querySelector ? (state.selectedEl.querySelector('[contenteditable="true"]') || state.selectedEl) : state.selectedEl;
            window.clearGranularTextHistory(ed);
        }
        if (typeof pushHistory === 'function') pushHistory(true);
    }
};
