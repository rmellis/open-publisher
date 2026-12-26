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

    // Explicitly blur any currently active editable element if the user clicked outside of it
    if (document.activeElement && document.activeElement !== document.body) {
        const isEditable = document.activeElement.isContentEditable || 
                           document.activeElement.tagName === 'INPUT' || 
                           document.activeElement.tagName === 'TEXTAREA' ||
                           (document.activeElement.closest && document.activeElement.closest('[contenteditable="true"]'));
        if (isEditable) {
            const targetEditable = e.target.closest && (e.target.closest('[contenteditable="true"]') || e.target.closest('input, textarea'));
            if (!targetEditable || (targetEditable !== document.activeElement && !targetEditable.contains(document.activeElement))) {
                try { document.activeElement.blur(); } catch(err) {}
                if (window.getSelection) {
                    try { window.getSelection().removeAllRanges(); } catch(err) {}
                }
            }
        }
    }

    // Track active half in paired Spreads Mode on pointer click inside #paper
    if (typeof window.isPaperPairedSpread === 'function' && window.isPaperPairedSpread(paper) && typeof window.setActiveSpreadHalf === 'function') {
        if (e.target === paper || (paper.contains && paper.contains(e.target))) {
            const pRect = paper.getBoundingClientRect();
            const z = (typeof state !== 'undefined' && state.zoom) ? state.zoom : 1;
            const paperX = (e.clientX - pRect.left) / (z || 1);
            const splitX = parseFloat(paper.dataset.spreadSplitX) || (paper.offsetWidth / 2);
            const leftIdx = parseInt(paper.dataset.spreadLeftIndex, 10);
            const rightIdx = parseInt(paper.dataset.spreadRightIndex, 10);
            const targetIdx = (paperX >= splitX) ? rightIdx : leftIdx;
            if (!Number.isNaN(targetIdx) && state.currentPageIndex !== targetIdx) {
                window.setActiveSpreadHalf(targetIdx);
            }
        }
    }

    if(e.target === paper || e.target.classList.contains('margin-guides') || e.target.id === 'viewport' || e.target.classList.contains('viewport')) {
        window.deselect();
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

    if(state.cropMode && state.selectedEl) {
        if(e.target.classList.contains('resize-handle')) {
            state.dragMode = 'resize';
            state.dragData = {
                dir: e.target.dataset.dir, startX: e.clientX, startY: e.clientY,
                w: parseFloat(state.selectedEl.style.width), h: parseFloat(state.selectedEl.style.height),
                l: parseFloat(state.selectedEl.style.left), t: parseFloat(state.selectedEl.style.top)
            };
            e.preventDefault();
            return;
        }
        if(e.target.tagName === 'IMG' && e.target.closest('.pub-element') === state.selectedEl) {
            state.dragMode = 'pan-image';
            state.dragData = { startX: e.clientX, startY: e.clientY, l: parseFloat(e.target.style.left) || 0, t: parseFloat(e.target.style.top) || 0 };
            e.preventDefault();
            return;
        }
        if(!e.target.closest('.pub-element.cropping')) if(typeof toggleCrop === 'function') toggleCrop();
    }

    if(e.target.classList.contains('arrow-tip-handle')) {
        state.dragMode = 'arrow-tip';
        const arrowEl = state.selectedEl;
        if(arrowEl) {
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

    if(e.target.classList.contains('connector-end-handle')) {
        const connEl = state.selectedEl;
        if (connEl && window.AutoShapes && window.AutoShapes.isConnectorElement(connEl) && connEl.getAttribute('data-locked') !== 'true') {
            const epEnd = e.target.dataset.connEnd || 'end';
            const world = window.AutoShapes.getConnectorEndpointsWorld(connEl);
            state.dragMode = 'connector-end';
            state.dragData = {
                el: connEl,
                end: epEnd,
                origWorld: world,
                snappedAnchor: null,
                _hasMoved: false,
                handle: e.target
            };
            e.target.classList.add('dragging');
            const overlay = e.target.closest('.selected-overlay') || document.querySelector('.selected-overlay');
            if (overlay) overlay.classList.add('is-adjusting-shape');
        }
        e.preventDefault();
        e.stopPropagation();
        return;
    }

    if(e.target.classList.contains('shape-adjust-handle')) {
        const arrowEl = state.selectedEl;
        if (arrowEl && arrowEl.hasAttribute('data-shape-id') && window.AutoShapes && arrowEl.getAttribute('data-locked') !== 'true') {
            const idx = parseInt(e.target.dataset.adjustIndex, 10) || 0;
            const w = parseFloat(arrowEl.style.width) || arrowEl.offsetWidth || 100;
            const hDim = parseFloat(arrowEl.style.height) || arrowEl.offsetHeight || 100;
            const handles = window.AutoShapes.getHandlesForElement(arrowEl, w, hDim);
            const curH = handles[idx] || { x: 0, y: 0 };
            state.dragMode = 'shape-adjust';
            state.dragData = {
                startX: e.clientX,
                startY: e.clientY,
                handleIndex: idx,
                startLx: curH.x,
                startLy: curH.y,
                w: w,
                h: hDim,
                el: arrowEl,
                handle: e.target,
                _hasMoved: false
            };
            e.target.classList.add('dragging');
            const overlay = e.target.closest('.selected-overlay') || document.querySelector('.selected-overlay');
            if (overlay) overlay.classList.add('is-adjusting-shape');
            if (typeof window.syncActiveShapeAdjustHandle === 'function') {
                window.syncActiveShapeAdjustHandle(arrowEl, idx, overlay);
            }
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

    if(e.target.classList.contains('selection-edge-drag')) {
            const overlay = e.target.closest('.selected-overlay');
            const isGroup = overlay && overlay.classList.contains('group-selection-overlay');
            const targetEl = (overlay && overlay._boundEl && overlay._boundEl !== overlay) ? overlay._boundEl : state.selectedEl;
            if (targetEl && targetEl.getAttribute('data-locked') === 'true') {
                e.preventDefault();
                return;
            }
            if (isGroup && state.multiSelected && state.multiSelected.length > 0) {
                if (typeof window.isSelectionTransformLocked === 'function' && window.isSelectionTransformLocked(state.multiSelected)) {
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
            if (typeof window.isSelectionTransformLocked === 'function' && window.isSelectionTransformLocked(state.multiSelected)) {
                e.preventDefault();
                return;
            }
        } else if (state.selectedEl && state.selectedEl.getAttribute('data-locked') === 'true') {
            e.preventDefault();
            return;
        }
        if(e.target.classList.contains('rotate-handle')) {
            state.dragMode = 'rotate';
            
            // --- NATIVE GROUP ROTATION ENGINE ---
            if (state.multiSelected && state.multiSelected.length > 1) {
                let minL = Infinity, maxR = -Infinity, minT = Infinity, maxB = -Infinity;
                let minSx = Infinity, maxSx = -Infinity, minSy = Infinity, maxSy = -Infinity;
                
                state.multiSelected.forEach(el => {
                    // Collect inner paper coordinates (for flawless movement)
                    const l = parseFloat(el.style.left) || el.offsetLeft;
                    const t = parseFloat(el.style.top) || el.offsetTop;
                    const w = el.offsetWidth, h = el.offsetHeight;
                    if(l < minL) minL = l; if(l + w > maxR) maxR = l + w;
                    if(t < minT) minT = t; if(t + h > maxB) maxB = t + h;
                    
                    // Collect outer screen coordinates (for flawless mouse angle tracking)
                    const r = el.getBoundingClientRect();
                    if(r.left < minSx) minSx = r.left; if(r.right > maxSx) maxSx = r.right;
                    if(r.top < minSy) minSy = r.top; if(r.bottom > maxSy) maxSy = r.bottom;
                });
                
                const cx = minL + (maxR - minL) / 2;
                const cy = minT + (maxB - minT) / 2;
                const screenCx = minSx + (maxSx - minSx) / 2;
                const screenCy = minSy + (maxSy - minSy) / 2;
                const hr = e.target.getBoundingClientRect();
                
                state.dragData = { 
                    cx: cx, cy: cy, screenCx: screenCx, screenCy: screenCy,
                    startAngle: Math.atan2(hr.top + hr.height/2 - screenCy, hr.left + hr.width/2 - screenCx),
                    items: state.multiSelected.map(el => {
                        const style = window.getComputedStyle(el);
                        const rot = style.transform !== 'none' ? Math.atan2(style.transform.split('(')[1].split(')')[0].split(',')[1], style.transform.split('(')[1].split(')')[0].split(',')[0]) * (180/Math.PI) : 0;
                        const itemCx = (parseFloat(el.style.left) || el.offsetLeft) + el.offsetWidth/2;
                        const itemCy = (parseFloat(el.style.top) || el.offsetTop) + el.offsetHeight/2;
                        return { el: el, w: el.offsetWidth, h: el.offsetHeight, dx: itemCx - cx, dy: itemCy - cy, origRot: rot };
                    })
                };
            } else {
                // SINGLE ROTATION
                const rect = state.selectedEl.getBoundingClientRect();
                state.dragData = { cx: rect.left + rect.width/2, cy: rect.top + rect.height/2 };
            }
        } else {
            state.dragMode = 'resize';
            if (state.multiSelected && state.multiSelected.length > 1) {
                let minL = Infinity, minT = Infinity, maxR = -Infinity, maxB = -Infinity;
                state.multiSelected.forEach(el => {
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
                    items: state.multiSelected.map(el => {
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
                const basis = (typeof window.getElementTransformBasis === 'function')
                    ? window.getElementTransformBasis(state.selectedEl)
                    : { u: { x: 1, y: 0 }, v: { x: 0, y: 1 }, rotRad: 0 };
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
                w: curW, h: curH,
                l: curL, t: curT,
                cx: curL + curW / 2, cy: curT + curH / 2,
                u: basis.u, v: basis.v, rotRad: basis.rotRad,
                scaleX: initScaleX,
                scaleY: initScaleY,
                minW: 10, minH: 10
            };
            if (!state.cropMode && typeof window.updateResizeStatusHint === 'function') {
                const initLocked = (typeof window.isElementAspectLocked === 'function')
                    ? window.isElementAspectLocked(state.selectedEl)
                    : !!(state.selectedEl && state.selectedEl.getAttribute('data-aspect-lock') !== 'false' && state.selectedEl.getAttribute('data-lock-aspect') !== 'false');
                window.updateResizeStatusHint(state.dragData.dir, initLocked, Boolean(e.shiftKey));
            }
            const tbl = state.selectedEl.querySelector('table');
            if (tbl) {
                // Clone the table off-screen to measure its true unconstrained bounds
                const clone = tbl.cloneNode(true);
                clone.style.position = 'absolute';
                clone.style.visibility = 'hidden';
                clone.style.width = 'max-content';
                clone.style.height = 'max-content';
                // Reset any inline constraints it might have had
                clone.style.maxWidth = 'none';
                clone.style.maxHeight = 'none';
                
                document.body.appendChild(clone);
                
                const actualMinW = clone.offsetWidth;
                const actualMinH = clone.offsetHeight;
                
                document.body.removeChild(clone);
                
                state.dragData.minW = Math.max(10, actualMinW); 
                state.dragData.minH = Math.max(10, actualMinH);
            }
            const img = state.selectedEl.querySelector('img');
            if(img && state.cropMode) {
                 const parseImgPx = (val, fallback) => {
                     if (!val) return fallback;
                     const s = val.toString().trim();
                     if (s.includes('%')) return fallback;
                     return parseFloat(s) || fallback;
                 };
                 state.dragData.imgW = parseImgPx(img.style.width, img.offsetWidth);
                 state.dragData.imgH = parseImgPx(img.style.height, img.offsetHeight);
                 state.dragData.imgL = parseFloat(img.style.left) || 0;
                 state.dragData.imgT = parseFloat(img.style.top) || 0;
            } else if (img) {
                 if (typeof window.healUncroppedImage === 'function') {
                     window.healUncroppedImage(state.selectedEl);
                 }
                 const rawStyleW = (img.style.width || '').trim();
                 const rawStyleH = (img.style.height || '').trim();
                 const leftPx = parseFloat(img.style.left) || 0;
                 const topPx = parseFloat(img.style.top) || 0;
                 const isZeroOffset = (leftPx === 0 && topPx === 0);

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
        e.preventDefault();
        return;
    }

    let el = e.target.closest('.pub-element');
    if (el && !e.ctrlKey && !e.metaKey) {
        // Click-through hollow decorative border frames when clicking inside their empty interior (> 16px from edges)
        const isHollowFrame = (elem) => {
            if (!elem || elem.getAttribute('data-type') === 'image' || elem.getAttribute('data-type') === 'chart' || elem.getAttribute('data-type') === 'progress-bar' || elem.getAttribute('data-type') === 'smart-arrow' || elem.getAttribute('data-type') === 'advertisement') return false;
            if (elem.textContent && elem.textContent.replace(/@import[^;]+;/g, '').trim().length > 0) return false;
            if (elem.querySelector('img, svg, canvas, table')) return false;
            const c = elem.querySelector('.element-content');
            const inner = c && (c.querySelector('div') || c);
            if (!inner) return false;
            const bg = (inner.style.background || inner.style.backgroundColor || inner.style.backgroundImage || '').toLowerCase();
            const hasOpaqueBg = bg && bg !== 'transparent' && bg !== 'none' && bg !== 'rgba(0, 0, 0, 0)' && !bg.includes('transparent');
            const hasBorder = !!(inner.style.border || inner.style.borderTop || inner.style.borderLeft || inner.style.borderRight || inner.style.borderBottom || inner.style.outline || inner.style.boxShadow);
            return !hasOpaqueBg && hasBorder;
        };
        if (isHollowFrame(el)) {
            const r = el.getBoundingClientRect();
            const borderHitZone = 16;
            const insideInterior = (r.width > 48 && r.height > 48) &&
                (e.clientX > r.left + borderHitZone) && (e.clientX < r.right - borderHitZone) &&
                (e.clientY > r.top + borderHitZone) && (e.clientY < r.bottom - borderHitZone);
            if (insideInterior && typeof document.elementsFromPoint === 'function') {
                const stack = document.elementsFromPoint(e.clientX, e.clientY);
                for (let sIdx = 0; sIdx < stack.length; sIdx++) {
                    const candidate = stack[sIdx].closest && stack[sIdx].closest('.pub-element');
                    if (candidate && candidate !== el && !candidate.classList.contains('master-page-element') && candidate.getAttribute('data-is-border') !== 'true' && !isHollowFrame(candidate)) {
                        // Prefer non-full-page background elements, or elements with text/images
                        const cw = parseFloat(candidate.style.width) || 0;
                        const ch = parseFloat(candidate.style.height) || 0;
                        const paperEl = document.getElementById('paper');
                        const pw = paperEl ? (parseFloat(paperEl.style.width) || 794) : 794;
                        const ph = paperEl ? (parseFloat(paperEl.style.height) || 1123) : 1123;
                        const isFullPageBg = (cw >= pw * 0.95 && ch >= ph * 0.95) && !(candidate.textContent && candidate.textContent.replace(/@import[^;]+;/g, '').trim().length > 0);
                        if (!isFullPageBg) {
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
        // --- v5.4.8: Text Drag & Drop Check (Must run before Ctrl multi-select, single-click only) ---
        if (e.detail === 1 && window.TextDragSystem && window.TextDragSystem.isPointInSelection(e.clientX, e.clientY)) {
            window.TextDragSystem.startDrag(e);
            return;
        }

        // --- NATIVE CTRL/CMD/SHIFT+CLICK MULTI-SELECT ---
        const activeEditable = document.activeElement && document.activeElement.isContentEditable && el.contains(document.activeElement);
        if (e.ctrlKey || e.metaKey || (e.shiftKey && !activeEditable)) {
            if (typeof window.isGroupableElement === 'function' && !window.isGroupableElement(el)) return;
            e.preventDefault();
            state.multiSelected = state.multiSelected || [];
            
            if (state.multiSelected.length === 0 && state.selectedEl) {
                const initUnit = (typeof window.expandElementsWithGroups === 'function')
                    ? window.expandElementsWithGroups([state.selectedEl])
                    : [state.selectedEl];
                initUnit.forEach(item => {
                    if (!state.multiSelected.includes(item)) {
                        state.multiSelected.push(item);
                        item.classList.add('selected');
                    }
                });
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
            
            // Clean up the UI depending on how many items we just selected
            if (state.multiSelected.length === 0) {
                 window.deselect();
            } else if (state.multiSelected.length === 1) {
                 window.selectElement(state.multiSelected[0], { allowGroupSubselect: true });
                 state.multiSelected = [];
            } else {
                 if(state.selectedEl) { state.selectedEl.classList.remove('selected'); state.selectedEl = null; }
                 const gs = (typeof window.getSelectionGroupState === 'function') ? window.getSelectionGroupState(state.multiSelected) : null;
                 document.getElementById('status-msg').innerText = (gs && gs.isSingleGroup)
                     ? `Group Selected (${state.multiSelected.length} elements)`
                     : (state.multiSelected.length + " Elements Selected");
                 if(typeof floatToolbar !== 'undefined') { floatToolbar.style.display = 'none'; const _wa = document.getElementById('wa-float-toolbar'); if(_wa) _wa.style.display = 'none'; }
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
                if(state.selectedEl !== el) {
                    window._isTransitioningSelection = true;
                    try {
                        window.selectElement(el);
                    } finally {
                        window._isTransitioningSelection = false;
                    }
                }
                if(state.multiSelected && state.multiSelected.length > 0) {
                    state.multiSelected.forEach(m => m.classList.remove('selected'));
                    state.multiSelected = [];
                }
            }
        }

        const contentImg = window.getElementContentImage ? window.getElementContentImage(el) : Array.from(el.querySelectorAll('img')).find(img => !img.closest('.element-border-art, .border-art-wrapper, #native-border-art-border'));
        const clickedEditable = e.target.closest && e.target.closest('[contenteditable="true"]');
        const hasEditableText = clickedEditable && el.contains(clickedEditable) && (el.textContent && el.textContent.replace(/@import[^;]+;/g, '').trim().length > 0);
        if((el.querySelector('svg') || contentImg || el.getAttribute('data-type') === 'shape' || isMulti) && !hasEditableText) {
            if (isMulti && typeof window.isSelectionTransformLocked === 'function' && window.isSelectionTransformLocked(state.multiSelected)) {
                e.preventDefault();
                return;
            }
            if (!isMulti && el.getAttribute('data-locked') === 'true') {
                e.preventDefault();
                return;
            }
            state.dragMode = 'drag';
            if (isMulti) {
                const movableMulti = state.multiSelected.filter(m => m && m.getAttribute('data-locked') !== 'true');
                state.dragData = { startX: e.clientX, startY: e.clientY, multi: movableMulti.map(m => ({ el: m, l: parseFloat(m.style.left), t: parseFloat(m.style.top) })) };
            } else {
                state.dragData = { startX: e.clientX, startY: e.clientY, l: parseFloat(el.style.left), t: parseFloat(el.style.top) };
            }
            if (typeof window.setDragCursorState === 'function') window.setDragCursorState(true);
            e.preventDefault();
            return;
        }

        const rect = el.getBoundingClientRect(), edgeSize = 15;
        const nearEdge = (e.clientX < rect.left + edgeSize) || (e.clientX > rect.right - edgeSize) || (e.clientY < rect.top + edgeSize) || (e.clientY > rect.bottom - edgeSize);
        const activeEl = document.activeElement, isEditingText = (activeEl && el.contains(activeEl) && activeEl.isContentEditable) || hasEditableText;

        if (e.detail <= 1 && (nearEdge || !isEditingText)) {
            if (el.getAttribute('data-locked') === 'true' || el.getAttribute('data-hf-locked') === 'true' || el.classList.contains('op-hf-box')) {
                if(!isEditingText) e.preventDefault();
                return;
            }
            state.dragMode = 'drag';
            state.dragData = { startX: e.clientX, startY: e.clientY, l: parseFloat(el.style.left), t: parseFloat(el.style.top) };
            if(isMulti) state.dragData.multi = state.multiSelected.map(m => ({ el: m, l: parseFloat(m.style.left), t: parseFloat(m.style.top) }));
            if (typeof window.setDragCursorState === 'function') window.setDragCursorState(true);
            if(!isEditingText) e.preventDefault();
        }

        setTimeout(() => {
            const input = document.getElementById('doc-protect-pw');
            if (input) input.focus();
        }, 100);
    }
};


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

    const zoom = state.zoom;
    if(state.dragMode === 'drag') {
        const dx = (e.clientX - state.dragData.startX) / zoom;
        const dy = (e.clientY - state.dragData.startY) / zoom;
        if ((Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) && state.dragData) {
            state.dragData._hasMoved = true;
        }
        if(state.dragData.multi && state.dragData.multi.length > 0) {
            state.dragData.multi.forEach(item => {
                item.el.style.left = (item.l + dx) + 'px'; item.el.style.top = (item.t + dy) + 'px';
            });
            if(typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
        } else {
            state.selectedEl.style.left = (state.dragData.l + dx) + 'px'; state.selectedEl.style.top = (state.dragData.t + dy) + 'px';
            if(typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
        }
        if(typeof floatToolbar !== 'undefined') { floatToolbar.style.display = 'none'; const _wa = document.getElementById('wa-float-toolbar'); if(_wa) _wa.style.display = 'none'; }
    } 
    else if(state.dragMode === 'pan-image') {
        const dx = (e.clientX - state.dragData.startX) / zoom;
        const dy = (e.clientY - state.dragData.startY) / zoom;
        const img = state.selectedEl.querySelector('img');
        img.style.left = (state.dragData.l + dx) + 'px'; img.style.top = (state.dragData.t + dy) + 'px';
    } 
    else if(state.dragMode === 'rotate') {
        if (state.dragData) {
            state.dragData._hasMoved = true;
        }
        if (state.multiSelected && state.multiSelected.length > 1) {
            
            // --- NATIVE MATH FOR FLAWLESS ORBITS ---
            const d = state.dragData;
            const currentAngle = Math.atan2(e.clientY - d.screenCy, e.clientX - d.screenCx);
            const deltaRad = currentAngle - d.startAngle;
            const deltaDeg = deltaRad * (180 / Math.PI);
            
            const cosT = Math.cos(deltaRad);
            const sinT = Math.sin(deltaRad);
            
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
            state.selectedEl.style.transform = `rotate(${(Math.atan2(e.clientY - state.dragData.cy, e.clientX - state.dragData.cx) * (180/Math.PI)) + 90}deg)`;
            if (typeof window.renderSelectionOverlays === 'function') {
                window.renderSelectionOverlays();
            }
            if (window.AutoShapes && typeof window.AutoShapes.updateConnectedConnectors === 'function') {
                window.AutoShapes.updateConnectedConnectors(d.items.map(it => it.el));
            }
        }
    } 
    else if(state.dragMode === 'arrow-tip') {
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
    }
    else if (state.dragMode === 'shape-draw') {
        if (window.ShapeDrawMode && typeof window.ShapeDrawMode.updateDrag === 'function') {
            window.ShapeDrawMode.updateDrag(e);
        }
        return;
    }
    else if (state.dragMode === 'connector-end') {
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
    else if (state.dragMode === 'shape-adjust') {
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
        if (window.AutoShapes && d.el) {
            window.AutoShapes.applyHandleForElement(d.el, d.handleIndex, d.startLx + curDx, d.startLy + curDy, d.w, d.h);
        }
        const overlay = document.querySelector('.selected-overlay');
        if (overlay && typeof window.updateShapeAdjustOverlay === 'function') {
            window.updateShapeAdjustOverlay(overlay, d.el);
        }
    }
    else if(state.dragMode === 'text-margin') {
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
    }
    else if(state.dragMode === 'resize') {
        const d = state.dragData;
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
                if (item.el.hasAttribute('data-border-art') && window.BorderArtEngine) {
                    window.BorderArtEngine.refreshElement(item.el, itemNewW, itemNewH);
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
                if (imgDx !== 0 && d.imgL !== undefined) img.style.left = (d.imgL + imgDx) + 'px';
                if (imgDy !== 0 && d.imgT !== undefined) img.style.top = (d.imgT + imgDy) + 'px';
            }
            if(finalW >= minW) { state.selectedEl.style.width = finalW + 'px'; state.selectedEl.style.left = newL + 'px'; }
            if(finalH >= minH) { state.selectedEl.style.height = finalH + 'px'; state.selectedEl.style.top = newT + 'px'; }
        } else {
            let finalScaleX = d.scaleX, finalScaleY = d.scaleY;
            if (canMirror) {
                if (rawW < 0) finalScaleX = -1 * d.scaleX;
                if (rawH < 0) finalScaleY = -1 * d.scaleY;
            }
            if(finalW >= minW) { state.selectedEl.style.width = finalW + 'px'; state.selectedEl.style.left = newL + 'px'; }
            if(finalH >= minH) { state.selectedEl.style.height = finalH + 'px'; state.selectedEl.style.top = newT + 'px'; }
            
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
            }
            if(state.selectedEl && state.selectedEl.hasAttribute('data-shape-id') && typeof window.refreshAutoShape === 'function') {
                window.refreshAutoShape(state.selectedEl, finalW, finalH);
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
        if(typeof floatToolbar !== 'undefined') { floatToolbar.style.display = 'none'; const _wa = document.getElementById('wa-float-toolbar'); if(_wa) _wa.style.display = 'none'; }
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


window.handleMouseUp = function(e) {
    const hadDragMode = Boolean(state.dragMode);
    if(state.dragMode === 'marquee') {
        const box = document.getElementById('marquee-box');
        if(box) {
            const rect = box.getBoundingClientRect();
            box.remove();
            state.multiSelected = [];
            if (rect.width > 3 || rect.height > 3) {
                const rawHits = [];
                paper.querySelectorAll('.pub-element').forEach(el => {
                    const isAllowed = (typeof window.isGroupableElement === 'function')
                        ? window.isGroupableElement(el)
                        : (!el.classList.contains('master-page-element') && el.getAttribute('data-is-border') !== 'true' && el.getAttribute('data-is-theme') !== 'true' && el.getAttribute('data-spread-chrome') !== 'true' && el.getAttribute('data-hf-locked') !== 'true');
                    if (!isAllowed) return;
                    const elRect = el.getBoundingClientRect();
                    if (!(rect.right < elRect.left || rect.left > elRect.right || rect.bottom < elRect.top || rect.top > elRect.bottom)) {
                        rawHits.push(el);
                    }
                });
                const expandedHits = (typeof window.expandElementsWithGroups === 'function')
                    ? window.expandElementsWithGroups(rawHits)
                    : rawHits;
                expandedHits.forEach(el => {
                    state.multiSelected.push(el);
                    el.classList.add('selected');
                });
                if(state.multiSelected.length === 1) {
                    window.selectElement(state.multiSelected[0], { allowGroupSubselect: true });
                    state.multiSelected = [];
                } else if(state.multiSelected.length > 1) {
                    const gs = (typeof window.getSelectionGroupState === 'function') ? window.getSelectionGroupState(state.multiSelected) : null;
                    document.getElementById('status-msg').innerText = (gs && gs.isSingleGroup)
                        ? `Group Selected (${state.multiSelected.length} elements)`
                        : (state.multiSelected.length + " Elements Selected");
                    if(typeof floatToolbar !== 'undefined') { floatToolbar.style.display = 'none'; const _wa = document.getElementById('wa-float-toolbar'); if(_wa) _wa.style.display = 'none'; }
                }
                if(typeof window.updateSelectionObserver === 'function') window.updateSelectionObserver();
                else if(typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
                if(typeof window.syncGroupRibbonButtons === 'function') window.syncGroupRibbonButtons();
            }
        }
    } else if(state.dragMode) {
        if (state.dragMode === 'arrow-tip') {
            if (state.selectedEl) {
                state.selectedEl.setAttribute('data-arrow-head-custom', 'true');
            }
            if (typeof pushHistory === 'function') pushHistory();
            state.dragMode = null;
            return;
        }
        if (state.dragMode === 'text-margin') {
            document.querySelectorAll('.text-margin-handle.dragging').forEach(h => h.classList.remove('dragging'));
            document.querySelectorAll('.text-margin-container.dragging').forEach(c => c.classList.remove('dragging'));
            const badge = document.querySelector('.text-margin-badge');
            if (badge) badge.style.display = 'none';
            if (typeof pushHistory === 'function') pushHistory();
            if (typeof updateThumbnails === 'function') updateThumbnails();
            state.dragMode = null;
            return;
        }
        if (state.dragMode === 'shape-draw') {
            if (window.ShapeDrawMode && typeof window.ShapeDrawMode.endDrag === 'function') {
                window.ShapeDrawMode.endDrag();
            }
            state.dragMode = null;
            return;
        }
        if (state.dragMode === 'connector-end') {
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
            return;
        }
        if (state.dragMode === 'shape-adjust') {
            const hadMoved = !!(state.dragData && state.dragData._hasMoved);
            document.querySelectorAll('.shape-adjust-handle.dragging').forEach(h => h.classList.remove('dragging'));
            document.querySelectorAll('.selected-overlay.is-adjusting-shape').forEach(o => o.classList.remove('is-adjusting-shape'));
            if (hadMoved && typeof pushHistory === 'function') pushHistory();
            if (hadMoved && typeof updateThumbnails === 'function') updateThumbnails();
            state.dragMode = null;
            if (typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
            return;
        }
        if (state.dragMode === 'resize') {
            if (window._waResizeTimer) { clearTimeout(window._waResizeTimer); window._waResizeTimer = null; }
            if (window._arrowResizeTimer) { clearTimeout(window._arrowResizeTimer); window._arrowResizeTimer = null; }
            if (state.selectedEl && typeof window.refreshBetaWordArt === 'function') {
                window.refreshBetaWordArt(state.selectedEl);
            }
            if (state.selectedEl && (state.selectedEl.getAttribute('data-type') === 'smart-arrow' || state.selectedEl.querySelector('.smart-arrow-svg')) && typeof window.refreshSmartArrow === 'function') {
                window.refreshSmartArrow(state.selectedEl);
                const overlay = document.querySelector('.selected-overlay');
                if (overlay && typeof window.updateArrowTipOverlay === 'function') {
                    window.updateArrowTipOverlay(overlay, state.selectedEl);
                }
            }
            if (state.selectedEl && state.selectedEl.hasAttribute('data-shape-id') && typeof window.refreshAutoShape === 'function') {
                window.refreshAutoShape(state.selectedEl);
                const overlay = document.querySelector('.selected-overlay');
                if (overlay && typeof window.updateShapeAdjustOverlay === 'function') {
                    window.updateShapeAdjustOverlay(overlay, state.selectedEl);
                }
            }
            if (state.selectedEl && state.selectedEl.getAttribute('data-type') === 'progress-bar' && window.ProgressBarEngine && typeof window.ProgressBarEngine.refreshElement === 'function') {
                window.ProgressBarEngine.refreshElement(state.selectedEl);
            }
            if (state.dragData && state.dragData.multi) {
                state.dragData.multi.forEach(item => {
                    if (item.el && typeof window.refreshBetaWordArt === 'function') {
                        window.refreshBetaWordArt(item.el);
                    }
                    if (item.el && (item.el.getAttribute('data-type') === 'smart-arrow' || item.el.querySelector('.smart-arrow-svg')) && typeof window.refreshSmartArrow === 'function') {
                        window.refreshSmartArrow(item.el);
                    }
                    if (item.el && item.el.hasAttribute('data-shape-id') && typeof window.refreshAutoShape === 'function') {
                        window.refreshAutoShape(item.el);
                    }
                });
            }
            if (state.dragData && state.dragData.items) {
                state.dragData.items.forEach(item => {
                    if (item.el && typeof window.refreshBetaWordArt === 'function') {
                        window.refreshBetaWordArt(item.el);
                    }
                    if (item.el && (item.el.getAttribute('data-type') === 'smart-arrow' || item.el.querySelector('.smart-arrow-svg')) && typeof window.refreshSmartArrow === 'function') {
                        window.refreshSmartArrow(item.el);
                    }
                    if (item.el && item.el.hasAttribute('data-shape-id') && typeof window.refreshAutoShape === 'function') {
                        window.refreshAutoShape(item.el);
                    }
                    if (item.el && item.el.hasAttribute('data-border-art') && window.BorderArtEngine) {
                        window.BorderArtEngine.refreshElement(item.el);
                    }
                });
            }
            if (state.selectedEl && state.selectedEl.hasAttribute('data-border-art') && window.BorderArtEngine) {
                window.BorderArtEngine.refreshElement(state.selectedEl);
            }
        }
        if (window.TextWrapEngine && typeof window.TextWrapEngine.scheduleRefresh === 'function') {
            window.TextWrapEngine.scheduleRefresh(paper, { immediate: true });
        } else if (window.OpenPubImporter && typeof window.OpenPubImporter.refreshPageTextWrap === 'function') {
            window.OpenPubImporter.refreshPageTextWrap(paper);
        }
        const isTransformDrag = (state.dragMode === 'drag' || state.dragMode === 'resize' || state.dragMode === 'rotate');
        const didTransformMove = !!(state.dragData && state.dragData._hasMoved);
        if (state.dragMode === 'resize' && state.selectedEl && didTransformMove && !state.cropMode && state.dragData && state.dragData._usedFreeResize) {
            const fw = parseFloat(state.selectedEl.style.width) || state.selectedEl.offsetWidth || 1;
            const fh = parseFloat(state.selectedEl.style.height) || state.selectedEl.offsetHeight || 1;
            if (fw > 0 && fh > 0) {
                state.selectedEl.setAttribute('data-aspect-ratio', String(fw / fh));
            }
        }
        const shouldPush = !isTransformDrag || didTransformMove;
        if (shouldPush && typeof pushHistory === 'function') {
            pushHistory();
        } else if (didTransformMove && typeof updateThumbnails === 'function') {
            updateThumbnails();
        }
        if(state.selectedEl && (!state.multiSelected || state.multiSelected.length === 0) && typeof showFloatToolbar === 'function') showFloatToolbar();
        if(typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
    }
    state.dragMode = null;
    if (typeof window.clearResizeStatusHint === 'function') window.clearResizeStatusHint();
    if (typeof window.setDragCursorState === 'function') window.setDragCursorState(false);
    if (hadDragMode && typeof window.renderSelectionOverlays === 'function') {
        window.renderSelectionOverlays();
    }
};

// Live Resize Drag Status Bar Hint Helpers
(function installResizeStatusHints() {
    let prevStatusText = null;
    let hintActive = false;

    window.updateResizeStatusHint = function(handleDir, isElementLocked, shiftHeld) {
        const statusEl = document.getElementById('status-msg');
        if (!statusEl || !handleDir) return;
        const tr = (s) => (typeof window.t === 'function' ? window.t(s) : s);

        if (!hintActive) {
            prevStatusText = statusEl.innerText;
            hintActive = true;
        }

        const isCorner = (handleDir === 'nw' || handleDir === 'ne' || handleDir === 'sw' || handleDir === 'se');
        const isMiddle = (handleDir === 'n' || handleDir === 's' || handleDir === 'e' || handleDir === 'w');
        let msg = '';

        if (isCorner) {
            if (isElementLocked) {
                msg = shiftHeld
                    ? tr('Free Resize (Shift) - Release Shift to lock ratio')
                    : tr('Aspect Ratio Locked - Hold Shift to stretch freely');
            } else {
                msg = shiftHeld
                    ? tr('Aspect Ratio Locked (Shift) - Release Shift for free resize')
                    : tr('Free Resize - Hold Shift to lock ratio');
            }
        } else if (isMiddle) {
            msg = shiftHeld
                ? tr('Proportional Resize (Shift)')
                : tr('Single-Axis Stretch - Hold Shift to scale proportionally');
        }

        if (msg && statusEl.innerText !== msg) {
            statusEl.innerText = msg;
        }
    };

    window.clearResizeStatusHint = function() {
        if (!hintActive) return;
        const statusEl = document.getElementById('status-msg');
        if (statusEl) {
            const tr = (s) => (typeof window.t === 'function' ? window.t(s) : s);
            statusEl.innerText = (prevStatusText !== null && prevStatusText !== undefined) ? prevStatusText : tr('Ready');
        }
        hintActive = false;
        prevStatusText = null;
    };

    if (!window._opResizeStatusShiftListenersBound) {
        window._opResizeStatusShiftListenersBound = true;
        const syncShiftHint = (shiftHeld) => {
            if (typeof state === 'undefined') return;
            if (state.dragMode !== 'resize' || state.cropMode || !state.selectedEl || !state.dragData || state.dragData.isGroup || !state.dragData.dir) {
                return;
            }
            const locked = (typeof window.isElementAspectLocked === 'function')
                ? window.isElementAspectLocked(state.selectedEl)
                : (state.selectedEl.getAttribute('data-aspect-lock') !== 'false' && state.selectedEl.getAttribute('data-lock-aspect') !== 'false');
            window.updateResizeStatusHint(state.dragData.dir, locked, shiftHeld);
        };
        window.addEventListener('keydown', (e) => {
            if (e.key === 'Shift') syncShiftHint(true);
        });
        window.addEventListener('keyup', (e) => {
            if (e.key === 'Shift') syncShiftHint(false);
        });
        window.addEventListener('blur', () => {
            window.clearResizeStatusHint();
        });
    }
})();

if (!window._opDragBlurGuardBound) {
    window._opDragBlurGuardBound = true;
    window.addEventListener('blur', function() {
        if (typeof state !== 'undefined' && state && state.dragMode) {
            const upFn = window.handleMouseUp || (typeof handleMouseUp === 'function' ? handleMouseUp : null);
            if (typeof upFn === 'function') {
                upFn({ type: 'blur', buttons: 0 });
            }
        }
    });
}

document.addEventListener('contextmenu', function(e) {
    if (window.ShapeDrawMode && typeof window.ShapeDrawMode.isActive === 'function' && window.ShapeDrawMode.isActive()) {
        e.preventDefault();
        e.stopPropagation();
        window.ShapeDrawMode.cancel();
    }
}, true);
