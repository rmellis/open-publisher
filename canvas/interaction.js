function handleMouseDown(e) {
    if (e.button !== 0) return;
    if (e.target.classList.contains('custom-guide')) {
        if (state.isGuidesLocked) return;
        state.dragMode = 'drag-guide';
        const isH = e.target.classList.contains('h');
        state.dragData = {
            guide: e.target,
            dir: isH ? 'h' : 'v',
            startX: e.clientX,
            startY: e.clientY,
            startPos: parseFloat(e.target.style[isH ? 'top' : 'left'])
        };
        e.preventDefault();
        return;
    }

    if(e.target === paper || e.target.classList.contains('margin-guides')) {
        deselect();
        return;
    }

    if(state.shapeEditMode && e.target.classList.contains('shape-edit-handle')) {
        state.dragMode = 'shape-point';
        state.dragData = {
            index: parseInt(e.target.dataset.index),
            startX: e.clientX,
            startY: e.clientY
        };
        e.preventDefault();
        return;
    }


    // Handle Cropping Logic
    if(state.cropMode && state.selectedEl) {
        if(e.target.classList.contains('resize-handle')) {
            state.dragMode = 'resize'; 
            state.dragData = {
                dir: e.target.dataset.dir,
                startX: e.clientX, startY: e.clientY,
                w: parseFloat(state.selectedEl.style.width),
                h: parseFloat(state.selectedEl.style.height),
                l: parseFloat(state.selectedEl.style.left),
                t: parseFloat(state.selectedEl.style.top)
            };
            e.preventDefault();
            return;
        }
        
        if(e.target.tagName === 'IMG' && e.target.closest('.pub-element') === state.selectedEl) {
            state.dragMode = 'pan-image';
            const img = e.target;
            state.dragData = {
                startX: e.clientX, startY: e.clientY,
                l: parseFloat(img.style.left) || 0,
                t: parseFloat(img.style.top) || 0
            };
            e.preventDefault();
            return;
        }
        
        if(!e.target.closest('.pub-element.cropping')) {
            toggleCrop();
        }
    }

    // Standard Logic (Resize/Rotate)
    if(e.target.classList.contains('rotate-handle') || e.target.classList.contains('resize-handle')) {
        if (state.selectedEl && state.selectedEl.getAttribute('data-locked') === 'true') {
            e.preventDefault();
            return;
        }
        if(e.target.classList.contains('rotate-handle')) {
            state.dragMode = 'rotate';
            const rect = state.selectedEl.getBoundingClientRect();
            state.dragData = { cx: rect.left + rect.width/2, cy: rect.top + rect.height/2 };
        } else {
            state.dragMode = 'resize';
            const content = state.selectedEl.querySelector('.element-content');
            // Store current scale state
            const curSX = parseFloat(state.selectedEl.getAttribute('data-scaleX')) || 1;
            const curSY = parseFloat(state.selectedEl.getAttribute('data-scaleY')) || 1;

            state.dragData = {
                dir: e.target.dataset.dir,
                startX: e.clientX, startY: e.clientY,
                w: parseFloat(state.selectedEl.style.width),
                h: parseFloat(state.selectedEl.style.height),
                l: parseFloat(state.selectedEl.style.left),
                t: parseFloat(state.selectedEl.style.top),
                scaleX: curSX,
                scaleY: curSY
            };
            if (!state.cropMode && typeof window.updateResizeStatusHint === 'function') {
                const initLocked = (typeof window.isElementAspectLocked === 'function')
                    ? window.isElementAspectLocked(state.selectedEl)
                    : !!(state.selectedEl && state.selectedEl.getAttribute('data-aspect-lock') !== 'false' && state.selectedEl.getAttribute('data-lock-aspect') !== 'false');
                window.updateResizeStatusHint(state.dragData.dir, initLocked, Boolean(e.shiftKey));
            }
        }
        e.preventDefault(); 
        return;
    }

    const el = e.target.closest('.pub-element');
    if(el) {
        // --- v5.4.8: Text Drag & Drop Check (single-click only) ---
        if (e.detail === 1 && window.TextDragSystem && window.TextDragSystem.isPointInSelection(e.clientX, e.clientY)) {
            window.TextDragSystem.startDrag(e);
            return;
        }

        // If not already selected, select it
        const isSelected = (state.selectedEl === el);
        if(!isSelected) selectElement(el);
        
        // Click on WordArt to edit?
        if(el.querySelector('.wa-text') && isSelected) {
            // Do nothing here, allow drag, double click handles edit
        }

        // --- EDGE DRAG LOGIC (Robust) ---
        const isClipart = el.querySelector('svg');
        const contentImg = window.getElementContentImage ? window.getElementContentImage(el) : Array.from(el.querySelectorAll('img')).find(img => !img.closest('.element-border-art, .border-art-wrapper, #native-border-art-border'));
        const isImage = !!contentImg;
        const isShape = el.getAttribute('data-type') === 'shape';
        const clickedNode = e.target.nodeType === 3 ? e.target.parentNode : e.target;
        const clickedEditable = clickedNode && clickedNode.closest ? clickedNode.closest('[contenteditable="true"]') : null;
        const clickedInEditable = !!(clickedEditable && el.contains(clickedEditable));
        
        // 1. NON-TEXT ITEMS: Drag immediately unless clicking inside an active shape text overlay
        if ((isClipart || isImage || isShape) && !clickedInEditable) {
             if (el.getAttribute('data-locked') === 'true') {
                 e.preventDefault();
                 return;
             }
             state.dragMode = 'drag';
             state.dragData = {
                startX: e.clientX, startY: e.clientY,
                l: parseFloat(el.style.left), t: parseFloat(el.style.top)
             };
             e.preventDefault();
             return;
        }

        // 2. TEXT/EDITABLE ITEMS:
        // Drag if clicking edge OR using move cursor area
        const rect = el.getBoundingClientRect();
        const edgeSize = isShape ? Math.min(12, Math.max(6, Math.floor(Math.min(rect.width, rect.height) * 0.15))) : 15; 
        const x = e.clientX; 
        const y = e.clientY;
        
        const nearEdge = (x < rect.left + edgeSize) || (x > rect.right - edgeSize) || 
                         (y < rect.top + edgeSize) || (y > rect.bottom - edgeSize);
        
        if (clickedInEditable && !nearEdge) {
            clickedEditable.style.userSelect = 'text';
            clickedEditable.style.webkitUserSelect = 'text';
            clickedEditable.style.cursor = 'text';
            if (document.activeElement !== clickedEditable) {
                clickedEditable.focus();
            }
            return;
        }

        // --- FIX: Allow dragging over and over unless specifically in text edit mode ---
        // If the user clicks inside, but isn't explicitly targeting a text cursor or selected text
        // we should allow drag. 
        const activeEl = document.activeElement;
        const isEditingText = activeEl && el.contains(activeEl) && (activeEl.isContentEditable);

        if (e.detail <= 1 && (nearEdge || !isEditingText)) {
            if (el.getAttribute('data-locked') === 'true') {
                if(!isEditingText) e.preventDefault();
                return;
            }
            state.dragMode = 'drag';
            state.dragData = {
                startX: e.clientX, startY: e.clientY,
                l: parseFloat(el.style.left), t: parseFloat(el.style.top)
            };
            if(!isEditingText) e.preventDefault(); 
        }
    }
}

function handleMouseMove(e) {
    document.getElementById('coord-display').innerText = `X: ${e.clientX} | Y: ${e.clientY}`;
    
    // Cursor Update Logic
    if(!state.dragMode && !state.cropMode) {
        const el = e.target.closest('.pub-element');
        if(el) {
            if (el.getAttribute('data-locked') === 'true') {
                el.style.cursor = 'default';
                const editable = el.querySelector('[contenteditable="true"]');
                if (editable) editable.style.cursor = 'default';
                return;
            }
            const contentImg = window.getElementContentImage ? window.getElementContentImage(el) : Array.from(el.querySelectorAll('img')).find(img => !img.closest('.element-border-art, .border-art-wrapper, #native-border-art-border'));
            const isShapeEl = el.getAttribute('data-type') === 'shape';
            const isShape = contentImg || el.querySelector('svg') || isShapeEl;
            const rect = el.getBoundingClientRect();
            const hoverNode = e.target.nodeType === 3 ? e.target.parentNode : e.target;
            const hoverEditable = hoverNode && hoverNode.closest ? hoverNode.closest('[contenteditable="true"]') : null;
            
            if (isShape) {
                if (hoverEditable && el.contains(hoverEditable)) {
                    const shapeEdge = Math.min(12, Math.max(6, Math.floor(Math.min(rect.width, rect.height) * 0.15)));
                    const nearEdge = (e.clientX < rect.left + shapeEdge) || (e.clientX > rect.right - shapeEdge) ||
                                     (e.clientY < rect.top + shapeEdge) || (e.clientY > rect.bottom - shapeEdge);
                    const cursorVal = nearEdge ? 'move' : 'text';
                    el.style.cursor = cursorVal;
                    hoverEditable.style.cursor = cursorVal;
                } else {
                    el.style.cursor = 'move';
                }
            } else {
                // For text boxes, only edges are move
                const edgeSize = 15;
                const x = e.clientX; const y = e.clientY;
                const nearEdge = (x < rect.left + edgeSize) || (x > rect.right - edgeSize) || 
                                 (y < rect.top + edgeSize) || (y > rect.bottom - edgeSize);
                const cursorVal = nearEdge ? 'move' : 'text';
                el.style.cursor = cursorVal;
                const editable = el.querySelector('[contenteditable="true"]');
                if (editable) editable.style.cursor = cursorVal;
            }
        }
    }

    if(!state.dragMode || !state.selectedEl) return;

    const zoom = state.zoom;
    


    if (state.dragMode === 'drag-guide') {
        const dx = (e.clientX - state.dragData.startX) / zoom;
        const dy = (e.clientY - state.dragData.startY) / zoom;
        
        if (state.dragData.dir === 'h') {
            state.dragData.guide.style.top = (state.dragData.startPos + dy) + 'px';
        } else {
            state.dragData.guide.style.left = (state.dragData.startPos + dx) + 'px';
        }
        return;
    }

    if(state.dragMode === 'drag') {
        const dx = (e.clientX - state.dragData.startX) / zoom;
        const dy = (e.clientY - state.dragData.startY) / zoom;
        let rawX = state.dragData.l + dx;
        let rawY = state.dragData.t + dy;
        
        const snapped = window.applySnapping(rawX, rawY, state.selectedEl.offsetWidth, state.selectedEl.offsetHeight);
        
        state.selectedEl.style.left = snapped.x + 'px';
        state.selectedEl.style.top = snapped.y + 'px';
        
        // Hide toolbar while dragging
        { floatToolbar.style.display = 'none'; const _wa = document.getElementById('wa-float-toolbar'); if(_wa) _wa.style.display = 'none'; }
    }
    else if(state.dragMode === 'shape-point') {
        const dx = (e.clientX - state.dragData.startX) / zoom;
        const dy = (e.clientY - state.dragData.startY) / zoom;
        const el = state.selectedEl;
        
        // Convert dx, dy to percentages or SVG coords based on shape size
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        
        const ptIndex = state.dragData.index;
        const pt = window._shapeEditContext.points[ptIndex];
        
        if (window._shapeEditContext.type === 'clip-path') {
            // Percentages
            const pX = (dx / w) * 100;
            const pY = (dy / h) * 100;
            pt.x = Math.max(0, Math.min(100, pt.x + pX));
            pt.y = Math.max(0, Math.min(100, pt.y + pY));
            
            // Apply new clip-path
            const newPoints = window._shapeEditContext.points.map(p => `${p.x}% ${p.y}%`).join(', ');
            window._shapeEditContext.contentDiv.style.clipPath = `polygon(${newPoints})`;
        } else if (window._shapeEditContext.type === 'svg-polygon') {
            // SVG viewbox is usually 0 0 100 100
            const pX = (dx / w) * 100;
            const pY = (dy / h) * 100;
            pt.x = pt.x + pX;
            pt.y = pt.y + pY;
            
            // Apply new points attribute
            const newPoints = window._shapeEditContext.points.map(p => `${p.x},${p.y}`).join(' ');
            window._shapeEditContext.svgPolygon.setAttribute('points', newPoints);
        }
        
        // Update drag start so we do relative steps
        state.dragData.startX = e.clientX;
        state.dragData.startY = e.clientY;
        
        // Update handle position
        const handle = document.querySelector(`.shape-edit-handle[data-index="${ptIndex}"]`);
        if (handle) {
            handle.style.left = pt.x + '%';
            handle.style.top = pt.y + '%';
        }
    }
    else if(state.dragMode === 'pan-image') {
        const dx = (e.clientX - state.dragData.startX) / zoom;
        const dy = (e.clientY - state.dragData.startY) / zoom;
        const img = state.selectedEl.querySelector('img');
        img.style.left = (state.dragData.l + dx) + 'px';
        img.style.top = (state.dragData.t + dy) + 'px';
    }
    else if(state.dragMode === 'rotate') {
        const angle = Math.atan2(e.clientY - state.dragData.cy, e.clientX - state.dragData.cx) * (180/Math.PI);
        state.selectedEl.style.transform = `rotate(${angle + 90}deg)`;
    }
    else if(state.dragMode === 'resize') {
        const dx = (e.clientX - state.dragData.startX) / zoom;
        const dy = (e.clientY - state.dragData.startY) / zoom;
        const d = state.dragData;
        
        // Calculate raw new dimensions
        let rawW = d.w;
        let rawH = d.h;
        let newL = d.l;
        let newT = d.t;
        
        // --- CROP MASKING LOGIC ---
        // If Cropping, dragging Left/Top handles changes container size/pos
        // We must move the inner image inversely to keep it "stationary" visually.
        const isCrop = state.cropMode;
        let imgDx = 0;
        let imgDy = 0;

        // Horizontal
        if (d.dir.includes('e')) {
            rawW = d.w + dx;
        } else if (d.dir.includes('w')) {
            rawW = d.w - dx;
            newL = d.l + dx;
            if(isCrop) imgDx = -dx;
        }
        
        // Vertical
        if (d.dir.includes('s')) {
            rawH = d.h + dy;
        } else if (d.dir.includes('n')) {
            rawH = d.h - dy;
            newT = d.t + dy;
            if(isCrop) imgDy = -dy;
        }

        if (isCrop) {
            // Update Image Position for Masking Effect
            const img = state.selectedEl.querySelector('img');
            if (imgDx !== 0) {
                 const curL = parseFloat(img.style.left) || 0;
                 img.style.left = (curL + imgDx) + 'px';
            }
            if (imgDy !== 0) {
                 const curT = parseFloat(img.style.top) || 0;
                 img.style.top = (curT + imgDy) + 'px';
            }
            // Apply Simple Container Resize
            if(rawW > 10) {
                state.selectedEl.style.width = rawW + 'px';
                state.selectedEl.style.left = newL + 'px';
            }
            if(rawH > 10) {
                state.selectedEl.style.height = rawH + 'px';
                state.selectedEl.style.top = newT + 'px';
            }
        } else {
            // --- NORMAL RESIZE WITH MIRRORING ---
            // Handle Mirroring (Negative Scale)
            const isTable = !!(state.selectedEl && (state.selectedEl.querySelector('table') || (d.minW && d.minW > 10)));
            const isArrow = !!(state.selectedEl && (
                state.selectedEl.getAttribute('data-type') === 'smart-arrow' ||
                state.selectedEl.getAttribute('data-type') === 'arrow' ||
                state.selectedEl.querySelector('.smart-arrow-svg') ||
                state.selectedEl.querySelector('.smart-arrow-baked-img') ||
                state.selectedEl.hasAttribute('data-arrow-style')
            ));
            const canMirror = !isTable && !isArrow;
            const isElementLocked = (typeof window.isElementAspectLocked === 'function')
                ? window.isElementAspectLocked(state.selectedEl)
                : !!(state.selectedEl && state.selectedEl.getAttribute('data-aspect-lock') !== 'false' && state.selectedEl.getAttribute('data-lock-aspect') !== 'false');
            const isCornerHandle = (d.dir === 'nw' || d.dir === 'ne' || d.dir === 'sw' || d.dir === 'se');
            const isMiddleEdgeHandle = (d.dir === 'n' || d.dir === 's' || d.dir === 'e' || d.dir === 'w');
            const isAspectLocked = isCornerHandle
                ? (isElementLocked !== Boolean(e.shiftKey))
                : (isMiddleEdgeHandle ? Boolean(e.shiftKey) : (isElementLocked !== Boolean(e.shiftKey)));
            if (typeof window.updateResizeStatusHint === 'function') {
                window.updateResizeStatusHint(d.dir, isElementLocked, Boolean(e.shiftKey));
            }
            d._usedFreeResize = !isAspectLocked;

            if (isAspectLocked) {
                const safeW = d.w || 1;
                const safeH = d.h || 1;
                const minScale = Math.max(10 / safeW, 10 / safeH);
                let dominantScale = (d.dir === 'e' || d.dir === 'w')
                    ? Math.abs(rawW / safeW)
                    : ((d.dir === 'n' || d.dir === 's') ? Math.abs(rawH / safeH) : Math.max(Math.abs(rawW / safeW), Math.abs(rawH / safeH)));
                dominantScale = Math.max(dominantScale, minScale);
                const signX = (canMirror && rawW < 0) ? -1 : 1;
                const signY = (canMirror && rawH < 0) ? -1 : 1;
                rawW = signX * Math.max(10, safeW * dominantScale);
                rawH = signY * Math.max(10, safeH * dominantScale);
                if (d.dir.includes('w')) newL = d.l + (d.w - rawW);
                else if (!d.dir.includes('e')) newL = d.l + ((d.w - Math.abs(rawW)) / 2);
                if (d.dir.includes('n')) newT = d.t + (d.h - rawH);
                else if (!d.dir.includes('s')) newT = d.t + ((d.h - Math.abs(rawH)) / 2);
            }

            let finalScaleX = d.scaleX;
            let finalScaleY = d.scaleY;
            
            if (canMirror && rawW < 0) {
                rawW = Math.abs(rawW);
                if (d.dir.includes('e')) newL = d.l - rawW;
                else if (d.dir.includes('w')) newL = d.l + d.w;
                finalScaleX = -1 * d.scaleX;
            } else if (!canMirror) {
                rawW = Math.max(10, rawW);
            }
            if (canMirror && rawH < 0) {
                rawH = Math.abs(rawH);
                if (d.dir.includes('s')) newT = d.t - rawH;
                else if (d.dir.includes('n')) newT = d.t + d.h;
                finalScaleY = -1 * d.scaleY;
            } else if (!canMirror) {
                rawH = Math.max(10, rawH);
            }

            // Apply
            state.selectedEl.style.width = rawW + 'px';
            state.selectedEl.style.height = rawH + 'px';
            state.selectedEl.style.left = newL + 'px';
            state.selectedEl.style.top = newT + 'px';
            
            // Update Scale Transform on Content
            const content = state.selectedEl.querySelector('.element-content');
            content.style.transform = `scale(${finalScaleX}, ${finalScaleY})`;
            
            // Store state
            state.selectedEl.setAttribute('data-scaleX', finalScaleX);
            state.selectedEl.setAttribute('data-scaleY', finalScaleY);

            // NEW: Stretch WordArt while dragging
            if(state.selectedEl.querySelector('.wa-text')) {
                syncWordArt(state.selectedEl);
            }
            if(state.selectedEl.querySelector('.beta-wa-img')) {
                if (window._waResizeTimer) clearTimeout(window._waResizeTimer);
                window._waResizeTimer = setTimeout(() => {
                    if (state.selectedEl && typeof window.refreshBetaWordArt === 'function') {
                        window.refreshBetaWordArt(state.selectedEl);
                    }
                }, 40);
            }
            if(state.selectedEl && (state.selectedEl.getAttribute('data-type') === 'smart-arrow' || state.selectedEl.querySelector('.smart-arrow-svg'))) {
                if (typeof window.refreshSmartArrow === 'function') {
                    window.refreshSmartArrow(state.selectedEl, rawW, rawH);
                }
            }
            if(state.selectedEl && state.selectedEl.hasAttribute('data-shape-id') && typeof window.refreshAutoShape === 'function') {
                window.refreshAutoShape(state.selectedEl, rawW, rawH);
            }
            if(state.selectedEl && state.selectedEl.hasAttribute('data-border-art') && window.BorderArtEngine) {
                window.BorderArtEngine.refreshElement(state.selectedEl, rawW, rawH);
            }
        }

        { floatToolbar.style.display = 'none'; const _wa = document.getElementById('wa-float-toolbar'); if(_wa) _wa.style.display = 'none'; }
        if(typeof window.syncRealtimeThumbnailDrag === 'function') window.syncRealtimeThumbnailDrag();
    }
}

function handleMouseUp() {
    if (typeof window.clearResizeStatusHint === 'function') window.clearResizeStatusHint();
    if (state.dragMode === 'shape-draw') {
        if (window.ShapeDrawMode && typeof window.ShapeDrawMode.endDrag === 'function') {
            window.ShapeDrawMode.endDrag();
        }
        state.dragMode = null;
        return;
    }
    if (state.dragMode === 'drag-guide' && state.dragData.guide) {
        // If dragged outside the paper area, delete it
        const paperRect = paper.getBoundingClientRect();
        const guideRect = state.dragData.guide.getBoundingClientRect();
        
        let remove = false;
        if (state.dragData.dir === 'h') {
            if (guideRect.top < paperRect.top - 10 || guideRect.top > paperRect.bottom + 10) remove = true;
        } else {
            if (guideRect.left < paperRect.left - 10 || guideRect.left > paperRect.right + 10) remove = true;
        }
        
        if (remove) {
            state.dragData.guide.remove();
        }
    }

    if(state.dragMode) {
        if (state.dragMode === 'resize') {
            if (window._waResizeTimer) { clearTimeout(window._waResizeTimer); window._waResizeTimer = null; }
            if (window._arrowResizeTimer) { clearTimeout(window._arrowResizeTimer); window._arrowResizeTimer = null; }
            if (state.selectedEl && typeof window.refreshBetaWordArt === 'function') {
                window.refreshBetaWordArt(state.selectedEl);
            }
            if (state.selectedEl && (state.selectedEl.getAttribute('data-type') === 'smart-arrow' || state.selectedEl.querySelector('.smart-arrow-svg')) && typeof window.refreshSmartArrow === 'function') {
                window.refreshSmartArrow(state.selectedEl);
            }
            if (state.selectedEl && state.selectedEl.hasAttribute('data-shape-id') && typeof window.refreshAutoShape === 'function') {
                window.refreshAutoShape(state.selectedEl);
            }
        }
        setTimeout(() => updateThumbnails(), 50);
        pushHistory(); 
        // Show toolbar again if item is selected
        if(state.selectedEl) showFloatToolbar();
    }
    state.dragMode = null;
}

function handleKeyUp(e) {
    if (!e || !e.target || !e.target.isContentEditable) return;
    if (typeof window !== 'undefined' && window._isRestoringHistory === true) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key || '';
    if (
        key === 'Control' || key === 'Meta' || key === 'Shift' || key === 'Alt' ||
        key === 'Escape' || key === 'Tab' || key === 'CapsLock' ||
        key === 'ArrowUp' || key === 'ArrowDown' || key === 'ArrowLeft' || key === 'ArrowRight' ||
        key === 'Home' || key === 'End' || key === 'PageUp' || key === 'PageDown' ||
        /^F\d+$/.test(key)
    ) {
        return;
    }
    const targetEl = e.target;
    if (window._opKeyupHistoryTimer) clearTimeout(window._opKeyupHistoryTimer);
    window._opKeyupHistoryTimer = setTimeout(() => {
        window._opKeyupHistoryTimer = null;
        if (typeof window !== 'undefined' && window._isRestoringHistory === true) return;
        updateThumbnails();
        if (typeof window._opSyncActiveTextHistory === 'function') {
            window._opSyncActiveTextHistory(targetEl);
        } else {
            pushHistory();
        }
    }, 1000);
}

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

    // Only heal if uncropped AND dimensions were corrupted to 100px/100 or left blank
    const wCorrupt = (wVal === '' || wVal === '100px' || wVal === '100' || (!wVal.endsWith('px') && !wVal.includes('%')));
    const hCorrupt = (hVal === '' || hVal === '100px' || hVal === '100' || (!hVal.endsWith('px') && !hVal.includes('%')));
    if (isZeroOffset && (wCorrupt || hCorrupt)) {
        img.style.width = '100%';
        img.style.height = '100%';
        img.style.left = '0px';
        img.style.top = '0px';
    }
};

function selectElement(el) {
    if (window.isLinkingTextBox) {
        if (typeof window.linkTextBoxes === 'function') {
            const linked = window.linkTextBoxes(window.linkingSourceBox || window.linkingSourceId, el);
            if (!linked) return;
        } else {
            if (typeof window.cancelTextBoxLinking === 'function') window.cancelTextBoxLinking();
            return;
        }
    }

    // Ensure any previously focused text box/input is blurred when selecting a different element
    if (document.activeElement && document.activeElement !== document.body) {
        const isEditable = document.activeElement.isContentEditable || 
                           document.activeElement.tagName === 'INPUT' || 
                           document.activeElement.tagName === 'TEXTAREA' ||
                           (document.activeElement.closest && document.activeElement.closest('[contenteditable="true"]'));
        if (isEditable && (!el || !el.contains(document.activeElement))) {
            try { document.activeElement.blur(); } catch(err) {}
            if (window.getSelection) {
                try { window.getSelection().removeAllRanges(); } catch(err) {}
            }
        }
    }

    window._isTransitioningSelection = true;
    try {
        if(state.selectedEl && state.selectedEl !== el) {
            if (window.TextSelectionKeeper && typeof window.TextSelectionKeeper.clear === 'function') {
                window.TextSelectionKeeper.clear();
            }
            deselect();
        }
        state.selectedEl = el;
        el.classList.add('selected');
        if (typeof window.isPaperPairedSpread === 'function' && window.isPaperPairedSpread(paper) && typeof window.setActiveSpreadHalf === 'function') {
            const splitX = parseFloat(paper.dataset.spreadSplitX) || (paper.offsetWidth / 2);
            const centerX = (parseFloat(el.style.left) || 0) + ((parseFloat(el.style.width) || el.offsetWidth || 0) / 2);
            const leftIdx = parseInt(paper.dataset.spreadLeftIndex, 10);
            const rightIdx = parseInt(paper.dataset.spreadRightIndex, 10);
            const targetIdx = (centerX >= splitX) ? rightIdx : leftIdx;
            if (!Number.isNaN(targetIdx) && state.currentPageIndex !== targetIdx) {
                window.setActiveSpreadHalf(targetIdx);
            }
        }
        if (window.healUncroppedImage) window.healUncroppedImage(el);
        document.getElementById('status-msg').innerText = "Element Selected";
        
        if (typeof window.syncShadowPaneForSelection === 'function') {
            window.syncShadowPaneForSelection(el);
        } else if (window.parseShadowToSliders && document.getElementById('op-shadow-sidebar') && document.getElementById('op-shadow-sidebar').classList.contains('visible')) {
            window.parseShadowToSliders();
        }
        showFloatToolbar();
        if (window.SpellCheckEngine) window.SpellCheckEngine.trigger(100);
        if (typeof window.updateSelectionObserver === 'function') window.updateSelectionObserver();
        else if (typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
    } finally {
        window._isTransitioningSelection = false;
    }
}

function deselect() {
    if (window.TextSelectionKeeper && typeof window.TextSelectionKeeper.clear === 'function') {
        window.TextSelectionKeeper.clear();
    }
    if (document.activeElement && document.activeElement !== document.body) {
        const isEditable = document.activeElement.isContentEditable || 
                           document.activeElement.tagName === 'INPUT' || 
                           document.activeElement.tagName === 'TEXTAREA' ||
                           (document.activeElement.closest && document.activeElement.closest('[contenteditable="true"]'));
        if (isEditable) {
            try { document.activeElement.blur(); } catch(err) {}
            if (window.getSelection) {
                try { window.getSelection().removeAllRanges(); } catch(err) {}
            }
        }
    }

    if(state.cropMode) toggleCrop(); 
    if(state.shapeEditMode && typeof window.exitShapeEditMode === 'function') window.exitShapeEditMode();

    if(state.selectedEl) {
        state.selectedEl.classList.remove('selected');
        const wa = state.selectedEl.querySelector('.wa-text');
        if(wa) {
             wa.classList.remove('editing');
             wa.setAttribute('contenteditable', 'false');
             syncWordArt(state.selectedEl); // NEW: Stretch to fit box when done typing
        }
    }
    state.selectedEl = null;
    if (typeof window.syncFormatButtonHighlights === 'function') window.syncFormatButtonHighlights(null);
    if (window._isTransitioningSelection) return;
    document.getElementById('status-msg').innerText = "Ready";
    { floatToolbar.style.display = 'none'; const _wa = document.getElementById('wa-float-toolbar'); if(_wa) _wa.style.display = 'none'; }
    const waToolbar = document.getElementById('wa-float-toolbar');
    if (waToolbar) waToolbar.style.display = 'none';
    if (window.ProgressBarEngine && typeof window.ProgressBarEngine.hideToolbar === 'function') window.ProgressBarEngine.hideToolbar();
    if (window.SpellCheckEngine) window.SpellCheckEngine.trigger(100);
}


function selectAllElements() {
    const all = document.querySelectorAll('.pub-element');
    if(all.length > 0) selectElement(all[0]); 
    DialogSystem.alert('Selection', "All elements selected (Bulk move not yet supported in this version).");
}

function copyEl() { if(state.selectedEl) state.copiedEl = state.selectedEl.cloneNode(true); }

function cutEl() { 
    if (typeof window.copyEl === 'function') {
        window.copyEl(true);
    } else {
        copyEl();
        deleteSelected();
    }
}

function pasteEl() { 
    if(state.copiedEl) { 
        const n = state.copiedEl.cloneNode(true);
        n.style.left = (parseFloat(n.style.left)+20)+'px';
        n.style.top = (parseFloat(n.style.top)+20)+'px';
        paper.appendChild(n);
        selectElement(n);
        updateThumbnails();
        pushHistory();
    } 
}

function deleteSelected() { 
    if(state.selectedEl) { 
        if (state.selectedEl.getAttribute('data-hf-locked') === 'true' || state.selectedEl.classList.contains('op-hf-box')) {
            return;
        }
        state.selectedEl.remove(); 
        state.selectedEl=null; 
        updateThumbnails();
        pushHistory();
        { floatToolbar.style.display = 'none'; const _wa = document.getElementById('wa-float-toolbar'); if(_wa) _wa.style.display = 'none'; }
    } 
}

function setupZoomControls() {
    window.addEventListener('wheel', (e) => {
        if(e.ctrlKey) {
            e.preventDefault();
            if (e.deltaY > 0) {
                if (typeof window.zoomStepOut === 'function') window.zoomStepOut();
                else setZoom(Math.max(0.05, state.zoom - 0.1));
            } else {
                if (typeof window.zoomStepIn === 'function') window.zoomStepIn();
                else setZoom(Math.min(3.0, state.zoom + 0.1));
            }
        }
    }, {passive: false});

    document.addEventListener('keydown', (e) => {
        if(e.ctrlKey && (e.key === '+' || e.key === '=')) {
            e.preventDefault();
            if (typeof window.zoomStepIn === 'function') window.zoomStepIn();
            else setZoom(Math.min(3.0, state.zoom + 0.1));
        }
        if(e.ctrlKey && e.key === '-') {
            e.preventDefault();
            if (typeof window.zoomStepOut === 'function') window.zoomStepOut();
            else setZoom(Math.max(0.05, state.zoom - 0.1));
        }
        if(e.ctrlKey && e.key === '0') {
            e.preventDefault();
            setZoom(1.0);
        }
    });
}

function forceRepaint() {
    if(state.selectedEl) {
        const el = state.selectedEl;
        // Toggling a harmless style property forces layout recalculation
        const oldDisplay = el.style.display;
        el.style.display = 'none';
        // Trigger reflow
        el.offsetHeight; 
        el.style.display = oldDisplay || 'block'; 
        
        // Ensure focus remains for continued editing
        const content = el.querySelector('.element-content');
        if(content && content.getAttribute('contenteditable') === 'true') {
            content.focus();
        }
    }
}
// Double Click Edit
document.addEventListener('dblclick', (e) => {
    const el = e.target.closest('.pub-element');
    const hfBoxTarget = e.target.closest('.op-hf-box, .page-header, .page-footer');

    // --- Direct Master Page Entry (Headers/Footers, zero confirmation dialog) ---
    if (!el && (hfBoxTarget || e.target.closest('#paper'))) {
        const paper = document.getElementById('paper');
        if (paper) {
            const rect = paper.getBoundingClientRect();
            const inPaper = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
            if (hfBoxTarget || inPaper) {
                const relativeY = e.clientY - rect.top;
                const unscaledY = relativeY / (state.zoom || 1);
                const paperHeight = parseFloat(paper.style.height) || 1123;

                // If clicked within visible header/footer box or top/bottom 100px margin zone
                if (hfBoxTarget || unscaledY <= 100 || unscaledY >= paperHeight - 100) {
                    const editingMaster = (window.MasterHeaderFooterEngine && typeof window.MasterHeaderFooterEngine.isEditingMasterPage === 'function')
                        ? window.MasterHeaderFooterEngine.isEditingMasterPage()
                        : !!(state.hasMasterPage && state.currentPageIndex === 0);
                    if (!editingMaster) {
                        const targetRole = ((hfBoxTarget && hfBoxTarget.classList.contains('page-footer')) || unscaledY >= paperHeight - 100)
                            ? 'footer'
                            : 'header';
                        if (window.MasterHeaderFooterEngine && typeof window.MasterHeaderFooterEngine.enterMasterPageMode === 'function') {
                            window.MasterHeaderFooterEngine.enterMasterPageMode(targetRole);
                        }
                    }
                    // If already editing the Master Page, leave native double/triple-click selection untouched
                    return;
                }
            }
        }
    }
    // ------------------------------------------------

    if(el) {
        const paperEl = document.getElementById('paper');
        const isInGroupMulti = !!(
            paperEl && paperEl.contains(el) &&
            el.getAttribute('data-group-id') &&
            ((typeof state !== 'undefined' && Array.isArray(state.multiSelected) && state.multiSelected.includes(el)) ||
             (typeof state !== 'undefined' && state.selectedEl !== el))
        );
        if (isInGroupMulti && typeof window.selectElement === 'function') {
            window.selectElement(el, { allowGroupSubselect: true });
        }

        const betaWa = el.querySelector('.beta-wa-img');
        if(betaWa) {
            if (typeof window.showBetaWordArtModal === 'function') {
                window.showBetaWordArtModal(el);
            }
            return;
        }

        const wa = el.querySelector('.wa-text');
        if(wa) {
            wa.classList.add('editing');
            wa.setAttribute('contenteditable', 'true');
            wa.style.transform = 'none'; // NEW: Snap back to natural size for typing
            wa.focus();
            return;
        }

        const isShape = el.getAttribute('data-type') === 'shape';
        
        // UN-FLATTEN 3D IMAGES
        if (el.hasAttribute('data-original-state')) {
            try {
                const s = JSON.parse(decodeURIComponent(el.getAttribute('data-original-state')));
                
                // BACKUP THE PNG STATE FOR CANCEL
                const pngContentHTML = el.querySelector('.element-content').outerHTML;
                const pngWidth = el.style.width;
                const pngHeight = el.style.height;
                const pngLeft = el.style.left;
                const pngTop = el.style.top;
                const pngType = el.getAttribute('data-type');
                const pngOriginalState = el.getAttribute('data-original-state');
                
                const content = el.querySelector('.element-content');
                if (content) {
                    content.outerHTML = s.html;
                }
                el.style.width = s.w;
                el.style.height = s.h;
                el.style.left = s.l;
                el.style.top = s.t;
                el.setAttribute('data-type', s.type);
                el.removeAttribute('data-original-state');
                
                selectElement(el);
                
                if (typeof ContextMenuActions !== 'undefined' && typeof ContextMenuActions.formatTextBox === 'function') {
                    ContextMenuActions.formatTextBox();
                    
                    // Attach our own cancel hook wrapper to restore the PNG instantly!
                    if (window._dialogCancelHook) {
                        const originalHook = window._dialogCancelHook;
                        window._dialogCancelHook = () => {
                            originalHook(); 
                            const curContent = el.querySelector('.element-content');
                            if(curContent) curContent.outerHTML = pngContentHTML;
                            el.style.width = pngWidth;
                            el.style.height = pngHeight;
                            el.style.left = pngLeft;
                            el.style.top = pngTop;
                            el.setAttribute('data-type', pngType);
                            el.setAttribute('data-original-state', pngOriginalState);
                            selectElement(el);
                        };
                    }
                }
                return;
            } catch(err) {
                console.error("Failed to unflatten state", err);
            }
        }
        
        if ((window.isChartElement && window.isChartElement(el)) || el.getAttribute('data-type') === 'chart') {
            if (typeof window.showChartModal === 'function') window.showChartModal(el);
            return;
        }
        if (el.getAttribute('data-type') === 'progress-bar' || el.querySelector('.progress-bar-widget')) {
            if (window.ProgressBarEngine && typeof window.ProgressBarEngine.showModal === 'function') window.ProgressBarEngine.showModal(el);
            return;
        }

        if (el.getAttribute('data-type') === 'advertisement' || el.classList.contains('has-advertisement') || el.hasAttribute('data-ad-preset')) {
            if (typeof window.showAdModal === 'function') window.showAdModal(el);
            return;
        }

        if (isShape) {
            const shapeId = el.getAttribute('data-shape-id');
            const shapeSpec = (shapeId && window.AutoShapes && typeof window.AutoShapes.getShape === 'function')
                ? window.AutoShapes.getShape(shapeId)
                : null;
            const isOpenLine = !!(shapeSpec && shapeSpec.isOpenLine) || (window.AutoShapes && typeof window.AutoShapes.getShapeStyleState === 'function' && window.AutoShapes.getShapeStyleState(el).isOpenLine);
            const isCompositeSvg = typeof window.isCompositeSvgElement === 'function' && window.isCompositeSvgElement(el);
            const isSpecialWidget = el.hasAttribute('data-dot-to-dot') || el.hasAttribute('data-bingo-raffle') || el.getAttribute('data-is-border') === 'true';
            if (!isOpenLine && !isCompositeSvg && !isSpecialWidget && typeof ContextMenuActions !== 'undefined' && typeof ContextMenuActions.addShapeText === 'function') {
                ContextMenuActions.addShapeText();
                return;
            }
            if (typeof ContextMenuActions !== 'undefined' && typeof ContextMenuActions.formatTextBox === 'function') {
                ContextMenuActions.formatTextBox();
                return;
            }
        }
        
        const content = el.querySelector('.element-content div, .element-content table');
        if(content) { 
            content.setAttribute('contenteditable', 'true');
            content.focus();
        }
    }
});

