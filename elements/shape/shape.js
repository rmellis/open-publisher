window.isCompositeSvgElement = function(el) {
    if (!el || !el.querySelector) return false;
    if ((el.dataset && el.dataset.compositeSvg === 'true') ||
        (el.getAttribute && el.getAttribute('data-composite-svg') === 'true')) {
        return true;
    }
    if (el.hasAttribute && (el.hasAttribute('data-shape-id') || el.hasAttribute('data-shape-name') || el.hasAttribute('data-maze-architect') || el.hasAttribute('data-sudoku-math') || el.hasAttribute('data-tournament-bracket') || el.hasAttribute('data-coloring-studio') || el.hasAttribute('data-paper-net'))) {
        return false;
    }
    const content = el.querySelector('.element-content') || el;
    if (el.getAttribute && el.getAttribute('data-type') === 'shape' && content.querySelector('svg g.shape-path')) {
        return false;
    }
    const svgs = Array.from(content.querySelectorAll('svg')).filter(svg => {
        return !svg.closest('.element-border-art, .border-art-wrapper, .element-picture-frame, #native-border-art-border');
    });
    let totalPrimitives = 0;
    for (let i = 0; i < svgs.length; i++) {
        totalPrimitives += svgs[i].querySelectorAll('path, polygon, polyline, rect, ellipse, circle, line').length;
        if (totalPrimitives > 1) return true;
    }
    return false;
};

/**
 * Splits a compositeSvg vector clipart element into individually editable shapes.
 */
window.ungroupCompositeSvg = function(el) {
    el = el || (typeof state !== 'undefined' ? state.selectedEl : null);
    if (!el || !window.isCompositeSvgElement || !window.isCompositeSvgElement(el)) return;

    const content = el.querySelector('.element-content') || el;
    const rootSvg = Array.from(content.querySelectorAll('svg')).find(s => {
        return !s.closest('.element-border-art, .border-art-wrapper, .element-picture-frame, #native-border-art-border');
    });
    if (!rootSvg) return;

    const container = el.parentNode || document.getElementById('paper');
    if (!container) return;

    const parentLeft = parseFloat(el.style.left) || 0;
    const parentTop = parseFloat(el.style.top) || 0;
    const parentW = parseFloat(el.style.width) || el.offsetWidth || 100;
    const parentH = parseFloat(el.style.height) || el.offsetHeight || 100;
    const parentZ = el.style.zIndex || '10';

    let rotDeg = 0;
    const rotMatch = (el.style.transform || '').match(/rotate\(([-0-9.]+)deg\)/i);
    if (rotMatch) rotDeg = parseFloat(rotMatch[1]) || 0;

    let vbX = 0, vbY = 0, vbW = parentW, vbH = parentH;
    const vbAttr = (rootSvg.getAttribute('viewBox') || '').trim();
    if (vbAttr) {
        const vbParts = vbAttr.split(/[\s,]+/).map(Number);
        if (vbParts.length === 4 && vbParts.every(Number.isFinite) && vbParts[2] > 0 && vbParts[3] > 0) {
            [vbX, vbY, vbW, vbH] = vbParts;
        }
    }
    const scaleX = parentW / vbW;
    const scaleY = parentH / vbH;
    const parentCx = parentLeft + parentW / 2;
    const parentCy = parentTop + parentH / 2;

    const rootOpRaw = (rootSvg.style && rootSvg.style.opacity !== '') ? rootSvg.style.opacity : rootSvg.getAttribute('opacity');
    const rootOpacity = (rootOpRaw != null && rootOpRaw !== '' && !isNaN(Number(rootOpRaw)))
        ? Math.max(0, Math.min(1, Number(rootOpRaw)))
        : 1;

    function getFallbackBBox(node) {
        const tag = (node.tagName || '').toLowerCase();
        if (tag === 'rect') {
            return {
                x: parseFloat(node.getAttribute('x')) || 0,
                y: parseFloat(node.getAttribute('y')) || 0,
                width: parseFloat(node.getAttribute('width')) || 0,
                height: parseFloat(node.getAttribute('height')) || 0
            };
        }
        if (tag === 'ellipse') {
            const cx = parseFloat(node.getAttribute('cx')) || 0;
            const cy = parseFloat(node.getAttribute('cy')) || 0;
            const rx = parseFloat(node.getAttribute('rx')) || 0;
            const ry = parseFloat(node.getAttribute('ry')) || 0;
            return { x: cx - rx, y: cy - ry, width: rx * 2, height: ry * 2 };
        }
        if (tag === 'circle') {
            const cx = parseFloat(node.getAttribute('cx')) || 0;
            const cy = parseFloat(node.getAttribute('cy')) || 0;
            const r = parseFloat(node.getAttribute('r')) || 0;
            return { x: cx - r, y: cy - r, width: r * 2, height: r * 2 };
        }
        if (tag === 'line') {
            const x1 = parseFloat(node.getAttribute('x1')) || 0;
            const y1 = parseFloat(node.getAttribute('y1')) || 0;
            const x2 = parseFloat(node.getAttribute('x2')) || 0;
            const y2 = parseFloat(node.getAttribute('y2')) || 0;
            return { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
        }
        return null;
    }

    function multiplyMat(m1, m2) {
        return {
            a: m1.a * m2.a + m1.c * m2.b,
            b: m1.b * m2.a + m1.d * m2.b,
            c: m1.a * m2.c + m1.c * m2.d,
            d: m1.b * m2.c + m1.d * m2.d,
            e: m1.a * m2.e + m1.c * m2.f + m1.e,
            f: m1.b * m2.e + m1.d * m2.f + m1.f
        };
    }

    function parseAttrTransform(str) {
        let m = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
        if (!str) return m;
        const re = /(translate|scale|matrix)\(([^)]+)\)/gi;
        let match;
        while ((match = re.exec(str)) !== null) {
            const fn = match[1].toLowerCase();
            const nums = match[2].trim().split(/[\s,]+/).map(Number);
            let op = null;
            if (fn === 'translate' && nums.length >= 1) {
                op = { a: 1, b: 0, c: 0, d: 1, e: nums[0] || 0, f: nums[1] || 0 };
            } else if (fn === 'scale' && nums.length >= 1) {
                const sx = Number.isFinite(nums[0]) ? nums[0] : 1;
                const sy = nums.length >= 2 && Number.isFinite(nums[1]) ? nums[1] : sx;
                op = { a: sx, b: 0, c: 0, d: sy, e: 0, f: 0 };
            } else if (fn === 'matrix' && nums.length >= 6) {
                op = { a: nums[0], b: nums[1], c: nums[2], d: nums[3], e: nums[4], f: nums[5] };
            }
            if (op) m = multiplyMat(m, op);
        }
        return m;
    }

    function getLocalToRootMatrix(prim) {
        try {
            if (typeof rootSvg.getCTM === 'function' && typeof prim.getCTM === 'function') {
                const rootCtm = rootSvg.getCTM();
                const primCtm = prim.getCTM();
                if (rootCtm && primCtm && typeof rootCtm.inverse === 'function') {
                    const rel = rootCtm.inverse().multiply(primCtm);
                    if ([rel.a, rel.b, rel.c, rel.d, rel.e, rel.f].every(Number.isFinite)) {
                        return { a: rel.a, b: rel.b, c: rel.c, d: rel.d, e: rel.e, f: rel.f };
                    }
                }
            }
        } catch (err) {}

        const chain = [];
        let cur = prim;
        while (cur && cur !== rootSvg) {
            const tAttr = cur.getAttribute ? cur.getAttribute('transform') : '';
            if (tAttr) chain.unshift(tAttr);
            cur = cur.parentNode;
        }
        let mat = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
        chain.forEach(tStr => {
            mat = multiplyMat(mat, parseAttrTransform(tStr));
        });
        return mat;
    }

    const primitives = Array.from(rootSvg.querySelectorAll('path, polygon, polyline, rect, ellipse, circle, line'));
    const items = [];
    const rad = rotDeg * Math.PI / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    primitives.forEach(prim => {
        const fillRaw = (prim.style && prim.style.fill) || prim.getAttribute('fill') || 'none';
        const strokeRaw = (prim.style && prim.style.stroke) || prim.getAttribute('stroke') || 'none';
        const swRaw = (prim.style && prim.style.strokeWidth) || prim.getAttribute('stroke-width') || '';
        const strokeWidth = parseFloat(swRaw) || 0;
        const dashRaw = (prim.style && prim.style.strokeDasharray) || prim.getAttribute('stroke-dasharray') || '';
        const primOpRaw = (prim.style && prim.style.opacity !== '') ? prim.style.opacity : prim.getAttribute('opacity');
        const primOpacity = (primOpRaw != null && primOpRaw !== '' && !isNaN(Number(primOpRaw)))
            ? Math.max(0, Math.min(1, Number(primOpRaw)))
            : 1;
        const combinedOpacity = Math.max(0, Math.min(1, primOpacity * rootOpacity));

        if (String(fillRaw).trim().toLowerCase() === 'none' &&
            (String(strokeRaw).trim().toLowerCase() === 'none' || strokeWidth <= 0)) {
            return;
        }

        let bbox = null;
        try {
            if (typeof prim.getBBox === 'function') bbox = prim.getBBox();
        } catch (err) {}
        if (!bbox || (!Number.isFinite(bbox.x) || !Number.isFinite(bbox.y))) {
            bbox = getFallbackBBox(prim);
        }
        if (!bbox) return;

        const mat = getLocalToRootMatrix(prim);
        const corners = [
            { x: bbox.x, y: bbox.y },
            { x: bbox.x + bbox.width, y: bbox.y },
            { x: bbox.x, y: bbox.y + bbox.height },
            { x: bbox.x + bbox.width, y: bbox.y + bbox.height }
        ];
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        corners.forEach(pt => {
            const tx = mat.a * pt.x + mat.c * pt.y + mat.e;
            const ty = mat.b * pt.x + mat.d * pt.y + mat.f;
            if (tx < minX) minX = tx;
            if (ty < minY) minY = ty;
            if (tx > maxX) maxX = tx;
            if (ty > maxY) maxY = ty;
        });

        const minPx = Math.max(2, strokeWidth > 0 ? strokeWidth : 2);
        const minVbW = minPx / Math.max(scaleX, 0.001);
        const minVbH = minPx / Math.max(scaleY, 0.001);
        if ((maxX - minX) < minVbW) {
            const mx = (minX + maxX) / 2;
            minX = mx - minVbW / 2;
            maxX = mx + minVbW / 2;
        }
        if ((maxY - minY) < minVbH) {
            const my = (minY + maxY) / 2;
            minY = my - minVbH / 2;
            maxY = my + minVbH / 2;
        }

        const rw = maxX - minX;
        const rh = maxY - minY;
        const localLeft = (minX - vbX) * scaleX;
        const localTop = (minY - vbY) * scaleY;
        const childW = Math.max(2, rw * scaleX);
        const childH = Math.max(2, rh * scaleY);

        const relCx = (localLeft + childW / 2) - parentW / 2;
        const relCy = (localTop + childH / 2) - parentH / 2;
        const finalLeft = rotDeg !== 0 ? (parentCx + (relCx * cos - relCy * sin) - childW / 2) : (parentLeft + localLeft);
        const finalTop = rotDeg !== 0 ? (parentCy + (relCx * sin + relCy * cos) - childH / 2) : (parentTop + localTop);

        const cloned = prim.cloneNode(false);
        if (cloned.style) {
            cloned.style.fill = '';
            cloned.style.stroke = '';
            cloned.style.strokeWidth = '';
            cloned.style.strokeDasharray = '';
            cloned.style.opacity = '';
        }
        cloned.removeAttribute('transform');
        cloned.setAttribute('fill', fillRaw);
        if (String(strokeRaw).trim().toLowerCase() !== 'none' && strokeWidth > 0) {
            cloned.setAttribute('stroke', strokeRaw);
            cloned.setAttribute('stroke-width', String(strokeWidth));
            cloned.setAttribute('vector-effect', 'non-scaling-stroke');
            if (dashRaw) cloned.setAttribute('stroke-dasharray', dashRaw);
        } else {
            cloned.setAttribute('stroke', 'none');
            cloned.removeAttribute('stroke-width');
            cloned.removeAttribute('stroke-dasharray');
        }
        if (combinedOpacity < 1) {
            cloned.setAttribute('opacity', combinedOpacity.toFixed(3));
        } else {
            cloned.removeAttribute('opacity');
        }

        const primHtml = cloned.outerHTML;
        const isPurePositiveScaleTranslate = Math.abs(mat.b) < 1e-6 && Math.abs(mat.c) < 1e-6 && mat.a > 1e-6 && mat.d > 1e-6;
        let svgHtml;
        if (isPurePositiveScaleTranslate) {
            const lVbX = (minX - mat.e) / mat.a;
            const lVbY = (minY - mat.f) / mat.d;
            const lVbW = Math.max(1e-4, rw / mat.a);
            const lVbH = Math.max(1e-4, rh / mat.d);
            svgHtml = `<svg preserveAspectRatio="none" viewBox="${lVbX.toFixed(4)} ${lVbY.toFixed(4)} ${lVbW.toFixed(4)} ${lVbH.toFixed(4)}" style="width:100%; height:100%; overflow:visible; position:absolute; top:0; left:0; pointer-events:none;">${primHtml}</svg>`;
        } else {
            svgHtml = `<svg preserveAspectRatio="none" viewBox="${minX.toFixed(4)} ${minY.toFixed(4)} ${rw.toFixed(4)} ${rh.toFixed(4)}" style="width:100%; height:100%; overflow:visible; position:absolute; top:0; left:0; pointer-events:none;"><g transform="matrix(${mat.a.toFixed(6)} ${mat.b.toFixed(6)} ${mat.c.toFixed(6)} ${mat.d.toFixed(6)} ${mat.e.toFixed(4)} ${mat.f.toFixed(4)})">${primHtml}</g></svg>`;
        }

        items.push({
            left: finalLeft,
            top: finalTop,
            width: childW,
            height: childH,
            svgHtml
        });
    });

    if (items.length === 0) return;

    const executeUngroup = () => {
        if (!document.contains(el)) return;
        const frag = document.createDocumentFragment();
        const created = [];
        items.forEach(item => {
            const shapeEl = document.createElement('div');
            shapeEl.className = 'pub-element';
            shapeEl.setAttribute('data-type', 'shape');
            shapeEl.setAttribute('data-scaleX', '1');
            shapeEl.setAttribute('data-scaleY', '1');
            shapeEl.style.left = `${item.left.toFixed(2)}px`;
            shapeEl.style.top = `${item.top.toFixed(2)}px`;
            shapeEl.style.width = `${item.width.toFixed(2)}px`;
            shapeEl.style.height = `${item.height.toFixed(2)}px`;
            shapeEl.style.zIndex = parentZ;
            shapeEl.style.transform = rotDeg !== 0 ? `rotate(${rotDeg}deg)` : 'none';
            shapeEl.innerHTML = `
                <div class="element-content">${item.svgHtml}</div>
                <div class="resize-handle rh-nw" data-dir="nw"></div>
                <div class="resize-handle rh-n" data-dir="n"></div>
                <div class="resize-handle rh-ne" data-dir="ne"></div>
                <div class="resize-handle rh-e" data-dir="e"></div>
                <div class="resize-handle rh-se" data-dir="se"></div>
                <div class="resize-handle rh-s" data-dir="s"></div>
                <div class="resize-handle rh-sw" data-dir="sw"></div>
                <div class="resize-handle rh-w" data-dir="w"></div>
                <div class="rotate-stick"></div>
                <div class="rotate-handle"></div>
            `;
            frag.appendChild(shapeEl);
            created.push(shapeEl);
        });

        if (typeof state !== 'undefined' && state.shapeEditMode && typeof window.exitShapeEditMode === 'function') {
            window.exitShapeEditMode();
        }
        container.insertBefore(frag, el);
        el.remove();

        if (created.length > 0 && typeof selectElement === 'function') {
            selectElement(created[0]);
        } else if (typeof deselect === 'function') {
            deselect();
        }
        if (typeof pushHistory === 'function') pushHistory();
        if (typeof updateThumbnails === 'function') updateThumbnails();

        const msg = `Ungrouped vector clipart into ${created.length} editable shapes.`;
        const statusEl = document.getElementById('status-msg');
        if (statusEl) statusEl.innerText = msg;
        if (typeof window.showToastNotification === 'function') {
            window.showToastNotification(msg, 'fa-object-ungroup');
        }
    };

    if (items.length > 25) {
        const promptText = `Split this vector graphic into ${items.length} individual editable shapes? You can undo this with Ctrl+Z.`;
        if (window.DialogSystem && typeof window.DialogSystem.show === 'function') {
            window.DialogSystem.show(
                'Ungroup Vector Clipart',
                `<p style="margin:0; line-height:1.5;">Split this vector graphic into <strong>${items.length}</strong> individual editable shapes? You can undo this with <strong>Ctrl+Z</strong>.</p>`,
                executeUngroup,
                false,
                'Ungroup'
            );
        } else if (window.confirm(promptText)) {
            executeUngroup();
        }
    } else {
        executeUngroup();
    }
};

window.exitShapeEditMode = function() {
    if(!state.shapeEditMode) return;
    state.shapeEditMode = false;
    
    let elToFlatten = null;
    
    if(window._shapeEditContext) {
        const el = window._shapeEditContext.el;
        el.classList.remove('editing-shape');
        el.querySelectorAll('.shape-edit-handle').forEach(h => h.remove());
        if (!(window.isCompositeSvgElement && window.isCompositeSvgElement(el))) {
            elToFlatten = el;
        }
        window._shapeEditContext = null;
    }
    const statusMsg = document.getElementById('status-msg');
    if (statusMsg) statusMsg.innerText = "Element Selected";
    
    if (elToFlatten && window.ContextMenuActions && window.ContextMenuActions.flattenToImage) {
        const previouslySelected = state.selectedEl;
        state.selectedEl = elToFlatten;
        window.ContextMenuActions.flattenToImage();
        state.selectedEl = previouslySelected;
    }
};

function insertLegacyShapeElement(shapeCfg, opts) {
    if (!shapeCfg || !shapeCfg.markup || typeof createWrapper !== 'function') return null;
    const options = opts || {};
    const w = options.width || (shapeCfg.defaultSize ? shapeCfg.defaultSize.w : 100);
    const h = options.height || (shapeCfg.defaultSize ? shapeCfg.defaultSize.h : 100);
    const insFill = (typeof colorSchemes !== 'undefined' && colorSchemes[state.currentScheme]) ? colorSchemes[state.currentScheme][3] : 'var(--ui-theme-color)';
    const insStroke = (typeof colorSchemes !== 'undefined' && colorSchemes[state.currentScheme]) ? colorSchemes[state.currentScheme][0] : 'var(--ui-theme-dark)';
    const hasCustomInitFill = shapeCfg.initialFill !== undefined;
    const hasCustomInitSw = shapeCfg.initialStrokeWidth !== undefined;
    const startFill = hasCustomInitFill ? shapeCfg.initialFill : insFill;
    const startSw = hasCustomInitSw ? shapeCfg.initialStrokeWidth : 2;
    const svgString = `<svg preserveAspectRatio="none" viewBox="0 0 100 100" style="width:100%; height:100%; overflow:visible; position:absolute; top:0; left:0;"><g class="shape-path" fill="${startFill}" stroke="${insStroke}" stroke-width="${startSw}" stroke-linejoin="round" stroke-miterlimit="4">${shapeCfg.markup}</g></svg>`;
    const el = createWrapper(svgString);
    if (!el) return null;
    el.setAttribute('data-type', 'shape');
    if (shapeCfg.name) el.setAttribute('data-shape-name', String(shapeCfg.name));
    if (shapeCfg.category) el.setAttribute('data-shape-category', String(shapeCfg.category));
    if (startFill !== 'none' && startFill !== 'transparent') {
        el.setAttribute('data-scheme-fill', '3');
    }
    el.setAttribute('data-scheme-stroke', '0');
    el.style.width = Math.round(w) + 'px';
    el.style.height = Math.round(h) + 'px';
    if (typeof options.left === 'number') el.style.left = Math.round(options.left) + 'px';
    if (typeof options.top === 'number') el.style.top = Math.round(options.top) + 'px';
    if (options.scaleX === -1 || options.scaleY === -1) {
        const sx = options.scaleX === -1 ? -1 : 1;
        const sy = options.scaleY === -1 ? -1 : 1;
        el.setAttribute('data-scaleX', String(sx));
        el.setAttribute('data-scaleY', String(sy));
        const content = el.querySelector('.element-content');
        if (content) {
            content.style.transform = `scale(${sx}, ${sy})`;
        }
    }
    if (!hasCustomInitFill && !hasCustomInitSw && window.AutoShapes && typeof window.AutoShapes.applyDefaultShapeStyleToElement === 'function') {
        window.AutoShapes.applyDefaultShapeStyleToElement(el, false);
    }
    if (typeof applySingleElementScheme === 'function' && typeof state !== 'undefined' && state.currentScheme) {
        applySingleElementScheme(el, state.currentScheme);
    }
    if (typeof selectElement === 'function') selectElement(el);
    if (typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
    if (typeof window.ContextRibbonSystem !== 'undefined' && typeof window.ContextRibbonSystem.updateTabs === 'function') {
        window.ContextRibbonSystem.updateTabs(el);
    }
    if (typeof updateThumbnails === 'function') updateThumbnails();
    if (typeof pushHistory === 'function') pushHistory();
    return el;
}

window.ShapeDrawMode = (function() {
    let activeConfig = null;
    let activeTouchId = null;
    let lastTouchInputTime = 0;
    let lastTouchDrawEnd = { time: 0, x: 0, y: 0 };
    const tr = (s) => (typeof window.t === 'function' ? window.t(s) : s);

    const TOUCH_UI_IGNORE_SELECTOR = [
        '#op-shape-draw-pill',
        '.ribbon-container',
        '.title-bar',
        '.status-bar',
        '.dropdown-menu',
        '.custom-dropdown',
        '.pub-context-menu',
        '.modal-overlay',
        '.custom-dialog-overlay',
        '#custom-dialog-overlay',
        '.op-ref-modal-backdrop',
        '.op-ref-modal-window',
        '#dashboard-overlay',
        '#splash-screen',
        '.sidebar',
        '#sidebar',
        '.op-sidebar',
        '.sidebar-panel',
        '#op-table-sidebar',
        '#op-touch-multiselect-btn',
        '#op-phone-ribbon-toggle',
        '#native-3d-overlay',
        '#drawing-overlay-canvas'
    ].join(', ');

    function shouldShowTouchPill() {
        if (document.body && document.body.classList.contains('op-touch-active')) return true;
        if (lastTouchInputTime && (Date.now() - lastTouchInputTime) < 2000) return true;
        try {
            if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
        } catch (_) {}
        return false;
    }

    function positionTouchDrawPill(pill) {
        const el = pill || document.getElementById('op-shape-draw-pill');
        if (!el) return;
        const viewport = document.getElementById('viewport');
        let topPx = 12;
        if (viewport) {
            const vRect = viewport.getBoundingClientRect();
            if (vRect && vRect.top > 0) {
                topPx = Math.round(vRect.top + 10);
            }
        }
        el.style.top = Math.max(10, topPx) + 'px';
    }

    function hideTouchDrawPill() {
        const pill = document.getElementById('op-shape-draw-pill');
        if (pill) pill.remove();
    }

    function showTouchDrawPill(config) {
        if (!config || !document.body) return;
        let pill = document.getElementById('op-shape-draw-pill');
        if (!pill) {
            pill = document.createElement('div');
            pill.id = 'op-shape-draw-pill';
            pill.setAttribute('role', 'status');
            pill.setAttribute('aria-live', 'polite');
            pill.innerHTML =
                '<span class="op-shape-draw-pill-icon" aria-hidden="true"><i class="fas fa-shapes"></i></span>' +
                '<span class="op-shape-draw-pill-text"><span class="op-shape-draw-pill-prefix"></span> <strong class="op-shape-draw-pill-name"></strong></span>' +
                '<button type="button" class="op-shape-draw-pill-cancel"></button>';
            ['mousedown', 'pointerdown', 'touchstart'].forEach((evtName) => {
                pill.addEventListener(evtName, (e) => {
                    e.stopPropagation();
                });
            });
            const cancelBtn = pill.querySelector('.op-shape-draw-pill-cancel');
            if (cancelBtn) {
                cancelBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    cancel(false);
                });
            }
            document.body.appendChild(pill);
        }

        const prefixEl = pill.querySelector('.op-shape-draw-pill-prefix');
        const nameEl = pill.querySelector('.op-shape-draw-pill-name');
        const cancelBtn = pill.querySelector('.op-shape-draw-pill-cancel');
        if (prefixEl) prefixEl.textContent = tr('Tap or drag to draw');
        if (nameEl) nameEl.textContent = tr(config.name || 'Shape');
        if (cancelBtn) cancelBtn.textContent = tr('Cancel');
        positionTouchDrawPill(pill);
    }

    function abortActiveStroke() {
        activeTouchId = null;
        removePreview();
        if (window.AutoShapes && typeof window.AutoShapes.clearSnapAnchorsOverlay === 'function') {
            window.AutoShapes.clearSnapAnchorsOverlay();
        }
        if (typeof state !== 'undefined' && state.dragMode === 'shape-draw') {
            state.dragMode = null;
            state.dragData = null;
        }
    }

    function clearDropdownUi() {
        const dropdown = document.getElementById('shape-dropdown');
        if (dropdown) {
            const sIn = dropdown.querySelector('.shape-search-input');
            if (sIn) sIn.value = '';
            filterShapeDropdownItems('');
            dropdown.style.display = 'none';
        }
        const arrowDropdown = document.getElementById('arrow-dropdown');
        if (arrowDropdown) {
            arrowDropdown.style.display = 'none';
        }
    }

    function getPaperLocalCoords(clientX, clientY) {
        const paper = document.getElementById('paper');
        if (!paper) return { x: 0, y: 0, pw: 794, ph: 1123 };
        const rect = paper.getBoundingClientRect();
        const zoom = (typeof state !== 'undefined' && state.zoom) ? parseFloat(state.zoom) : 1;
        const z = zoom > 0 ? zoom : 1;
        const pw = parseFloat(paper.style.width) || paper.offsetWidth || 794;
        const ph = parseFloat(paper.style.height) || paper.offsetHeight || 1123;
        return {
            x: (clientX - rect.left) / z,
            y: (clientY - rect.top) / z,
            pw: pw,
            ph: ph
        };
    }

    function removePreview() {
        const prev = document.getElementById('op-shape-draw-preview');
        if (prev) prev.remove();
    }

    function updatePreviewVisual(d) {
        const prev = d.previewEl || document.getElementById('op-shape-draw-preview');
        if (!prev || !d.rect) return;
        const r = d.rect;
        prev.style.left = Math.round(r.left) + 'px';
        prev.style.top = Math.round(r.top) + 'px';
        prev.style.width = Math.max(1, Math.round(r.width)) + 'px';
        prev.style.height = Math.max(1, Math.round(r.height)) + 'px';

        const svgHost = prev.querySelector('.op-shape-draw-preview-svg');
        if (svgHost) {
            const w = Math.max(8, Math.round(r.width));
            const h = Math.max(8, Math.round(r.height));
            const sx = d.scaleX === -1 ? -1 : 1;
            const sy = d.scaleY === -1 ? -1 : 1;
            svgHost.style.transform = (sx === -1 || sy === -1) ? `scale(${sx}, ${sy})` : '';
            if (d.config.kind === 'parametric' && window.AutoShapes) {
                const spec = window.AutoShapes.getShape(d.config.shapeId);
                if (spec) {
                    const fill = spec.isOpenLine ? 'none' : 'rgba(0, 118, 112, 0.16)';
                    const extraOpts = spec.isConnector ? {
                        p1: d.p1Norm,
                        p2: d.p2Norm,
                        connStartSide: d.connStart ? d.connStart.side : null,
                        connEndSide: d.connEnd ? d.connEnd.side : null
                    } : {};
                    svgHost.innerHTML = window.AutoShapes.buildSvgMarkup(spec, w, h, spec.defaults, Object.assign({
                        fill: fill,
                        stroke: '#007670',
                        strokeWidth: spec.isOpenLine ? 2.5 : 1.5
                    }, extraOpts));
                }
            } else if (d.config.kind === 'smart-arrow' && typeof window.buildSmartArrowPreviewSvg === 'function') {
                svgHost.innerHTML = window.buildSmartArrowPreviewSvg(d.config.styleId, w, h);
            } else if (d.config.markup) {
                const prevFill = d.config.initialFill === 'none' ? 'none' : 'rgba(0, 118, 112, 0.16)';
                const prevSw = d.config.initialStrokeWidth ? Math.min(4, Math.max(1.5, d.config.initialStrokeWidth * 0.5)) : 1.5;
                svgHost.innerHTML = `<svg preserveAspectRatio="none" viewBox="0 0 100 100" style="width:100%; height:100%; overflow:visible;"><g fill="${prevFill}" stroke="#007670" stroke-width="${prevSw}" stroke-linejoin="round">${d.config.markup}</g></svg>`;
            }
        }

        const badge = prev.querySelector('.op-shape-draw-dim-badge');
        if (badge) {
            badge.textContent = `${Math.max(1, Math.round(r.width))} × ${Math.max(1, Math.round(r.height))}`;
        }
    }

    function start(config) {
        if (!config) return;
        if (window.isDrawingModeActive && window.isDrawingModeActive() && typeof window.finishDrawing === 'function') {
            window.finishDrawing();
        }
        if (typeof window.disablePanMode === 'function') {
            window.disablePanMode();
        }
        if (typeof window.deselect === 'function') {
            window.deselect();
        }
        clearDropdownUi();
        removePreview();
        activeTouchId = null;
        activeConfig = config;
        document.body.classList.add('op-shape-draw-mode');
        const paper = document.getElementById('paper');
        if (paper) paper.classList.add('op-shape-draw-mode');
        if (shouldShowTouchPill()) {
            showTouchDrawPill(config);
        } else {
            hideTouchDrawPill();
        }
        const status = document.getElementById('status-msg');
        if (status) {
            const drawHintPrefix = tr('Click and drag to draw');
            const drawHintSuffix = tr('Shift to constrain, Esc to cancel');
            const shapeLabel = tr(config.name || 'Shape');
            status.innerText = drawHintPrefix + ' ' + shapeLabel + ' - ' + drawHintSuffix;
        }
    }

    function cancel(silent) {
        activeConfig = null;
        activeTouchId = null;
        document.body.classList.remove('op-shape-draw-mode');
        const paper = document.getElementById('paper');
        if (paper) paper.classList.remove('op-shape-draw-mode');
        hideTouchDrawPill();
        removePreview();
        if (window.AutoShapes && typeof window.AutoShapes.clearSnapAnchorsOverlay === 'function') {
            window.AutoShapes.clearSnapAnchorsOverlay();
        }
        if (typeof state !== 'undefined' && state.dragMode === 'shape-draw') {
            state.dragMode = null;
            state.dragData = null;
        }
        if (!silent) {
            const status = document.getElementById('status-msg');
            if (status) status.innerText = tr('Ready');
        }
    }

    function beginDrag(e) {
        if (!activeConfig || !e || e.button !== 0) return false;
        if (!e._fromTouch && lastTouchDrawEnd.time && (Date.now() - lastTouchDrawEnd.time) < 650 && Math.hypot(e.clientX - lastTouchDrawEnd.x, e.clientY - lastTouchDrawEnd.y) < 30) {
            return false;
        }
        const paper = document.getElementById('paper');
        if (!paper || (e.target !== paper && !paper.contains(e.target))) return false;
        const coords = getPaperLocalCoords(e.clientX, e.clientY);
        let startPx = Math.max(0, Math.min(coords.pw, coords.x));
        let startPy = Math.max(0, Math.min(coords.ph, coords.y));
        const spec = (activeConfig.kind === 'parametric' && window.AutoShapes) ? window.AutoShapes.getShape(activeConfig.shapeId) : null;
        const zoom = (typeof state !== 'undefined' && state.zoom) ? parseFloat(state.zoom) : 1;
        let connStart = null;
        if (spec && spec.isConnector && window.AutoShapes && typeof window.AutoShapes.renderSnapAnchorsOverlay === 'function') {
            connStart = window.AutoShapes.renderSnapAnchorsOverlay(startPx, startPy, null, zoom);
            if (connStart) {
                startPx = connStart.x;
                startPy = connStart.y;
            }
        }

        removePreview();
        const prev = document.createElement('div');
        prev.id = 'op-shape-draw-preview';
        prev.innerHTML = '<div class="op-shape-draw-preview-svg"></div><div class="op-shape-draw-dim-badge"></div>';
        if (e._fromTouch) {
            prev.style.display = 'none';
        }
        paper.appendChild(prev);

        state.dragMode = 'shape-draw';
        state.dragData = {
            startClientX: e.clientX,
            startClientY: e.clientY,
            startPx: startPx,
            startPy: startPy,
            curPx: startPx,
            curPy: startPy,
            config: activeConfig,
            connStart: connStart,
            connEnd: null,
            p1Norm: [0, 0.5],
            p2Norm: [1, 0.5],
            moved: false,
            isTouch: !!e._fromTouch,
            rect: { left: startPx, top: startPy, width: 1, height: 1 },
            scaleX: 1,
            scaleY: 1,
            previewEl: prev
        };
        if (!e._fromTouch) {
            updatePreviewVisual(state.dragData);
        }
        return true;
    }

    function updateDrag(e) {
        if (typeof state === 'undefined' || state.dragMode !== 'shape-draw' || !state.dragData) return false;
        const d = state.dragData;
        const coords = getPaperLocalCoords(e.clientX, e.clientY);
        let rawCurX = Math.max(0, Math.min(coords.pw, coords.x));
        let rawCurY = Math.max(0, Math.min(coords.ph, coords.y));
        const spec = (d.config.kind === 'parametric' && window.AutoShapes) ? window.AutoShapes.getShape(d.config.shapeId) : null;
        const isLine = !!(spec && (spec.isOpenLine || spec.category === 'Lines'));
        const zoom = (typeof state !== 'undefined' && state.zoom) ? parseFloat(state.zoom) : 1;

        const moveThreshold = d.isTouch ? 10 : 6;
        if (!d.moved && Math.hypot(e.clientX - d.startClientX, e.clientY - d.startClientY) >= moveThreshold) {
            d.moved = true;
            if (d.previewEl && d.previewEl.style.display === 'none') {
                d.previewEl.style.display = '';
            }
        }

        let endAnchor = null;
        if (spec && spec.isConnector && !e.shiftKey && window.AutoShapes && typeof window.AutoShapes.renderSnapAnchorsOverlay === 'function') {
            endAnchor = window.AutoShapes.renderSnapAnchorsOverlay(rawCurX, rawCurY, null, zoom);
            if (endAnchor) {
                rawCurX = endAnchor.x;
                rawCurY = endAnchor.y;
            }
        }
        d.connEnd = endAnchor;

        let dx = rawCurX - d.startPx;
        let dy = rawCurY - d.startPy;

        if (e.shiftKey) {
            if (isLine) {
                const len = Math.hypot(dx, dy);
                if (len > 0.5) {
                    const angle = Math.atan2(dy, dx);
                    const snap = Math.round(angle / (Math.PI / 12)) * (Math.PI / 12);
                    dx = Math.cos(snap) * len;
                    dy = Math.sin(snap) * len;
                }
            } else {
                const side = Math.max(Math.abs(dx), Math.abs(dy));
                dx = dx < 0 ? -side : side;
                dy = dy < 0 ? -side : side;
            }
        }

        const endPx = d.startPx + dx;
        const endPy = d.startPy + dy;
        const isSmartArrow = d.config.kind === 'smart-arrow';
        const sx = (((isLine && !spec?.isConnector) || isSmartArrow) && dx < 0) ? -1 : 1;
        const sy = (((isLine && !spec?.isConnector) || isSmartArrow) && dy < 0) ? -1 : 1;
        let left = Math.min(d.startPx, endPx);
        let top = Math.min(d.startPy, endPy);
        let width = Math.abs(dx);
        let height = Math.abs(dy);

        if (isLine) {
            const minLineBox = 20;
            if (width < minLineBox && d.moved) {
                const cx = left + width / 2;
                left = Math.max(0, Math.min(coords.pw - minLineBox, cx - minLineBox / 2));
                width = minLineBox;
            }
            if (height < minLineBox && d.moved) {
                const cy = top + height / 2;
                top = Math.max(0, Math.min(coords.ph - minLineBox, cy - minLineBox / 2));
                height = minLineBox;
            }
        }

        d.curPx = endPx;
        d.curPy = endPy;
        d.scaleX = sx;
        d.scaleY = sy;
        d.rect = {
            left: Math.max(0, left),
            top: Math.max(0, top),
            width: Math.max(1, width),
            height: Math.max(1, height)
        };
        if (spec && spec.isConnector) {
            d.p1Norm = [(d.startPx - d.rect.left) / d.rect.width, (d.startPy - d.rect.top) / d.rect.height];
            d.p2Norm = [(endPx - d.rect.left) / d.rect.width, (endPy - d.rect.top) / d.rect.height];
        }
        if (d.moved) {
            updatePreviewVisual(d);
        }
        return true;
    }

    function endDrag() {
        if (typeof state === 'undefined' || state.dragMode !== 'shape-draw' || !state.dragData) return false;
        const d = state.dragData;
        const cfg = d.config;
        const spec = (cfg.kind === 'parametric' && window.AutoShapes) ? window.AutoShapes.getShape(cfg.shapeId) : null;
        const paper = document.getElementById('paper');
        const pw = (paper && parseFloat(paper.style.width)) || (paper && paper.offsetWidth) || 794;
        const ph = (paper && parseFloat(paper.style.height)) || (paper && paper.offsetHeight) || 1123;

        let finalRect;
        let sx = 1;
        let sy = 1;
        let p1World = null;
        let p2World = null;
        if (!d.moved || !d.rect || (d.rect.width < 6 && d.rect.height < 6)) {
            const defW = (spec && spec.defaultSize ? spec.defaultSize.w : (cfg.defaultSize ? cfg.defaultSize.w : 120));
            const defH = (spec && spec.defaultSize ? spec.defaultSize.h : (cfg.defaultSize ? cfg.defaultSize.h : 100));
            finalRect = {
                left: Math.max(0, Math.min(pw - defW, Math.round(d.startPx - defW / 2))),
                top: Math.max(0, Math.min(ph - defH, Math.round(d.startPy - defH / 2))),
                width: defW,
                height: defH
            };
        } else {
            finalRect = {
                left: Math.round(d.rect.left),
                top: Math.round(d.rect.top),
                width: Math.max(12, Math.round(d.rect.width)),
                height: Math.max(12, Math.round(d.rect.height))
            };
            sx = d.scaleX === -1 ? -1 : 1;
            sy = d.scaleY === -1 ? -1 : 1;
            if (spec && spec.isConnector) {
                p1World = { x: d.startPx, y: d.startPy };
                p2World = { x: d.curPx, y: d.curPy };
            }
        }

        const cStart = (d.moved && d.connStart) ? d.connStart : null;
        const cEnd = (d.moved && d.connEnd) ? d.connEnd : null;

        cancel(true);
        state.dragMode = null;
        state.dragData = null;

        if (cfg.kind === 'parametric' && window.AutoShapes) {
            window.AutoShapes.insertShape(cfg.shapeId, {
                left: finalRect.left,
                top: finalRect.top,
                width: finalRect.width,
                height: finalRect.height,
                scaleX: sx,
                scaleY: sy,
                p1World: p1World,
                p2World: p2World,
                connStart: cStart,
                connEnd: cEnd
            });
        } else if (cfg.kind === 'smart-arrow' && typeof window.insertSmartArrow === 'function') {
            window.insertSmartArrow(cfg.styleId, {
                left: finalRect.left,
                top: finalRect.top,
                width: finalRect.width,
                height: finalRect.height,
                scaleX: sx,
                scaleY: sy
            });
        } else if (cfg.kind === 'legacy') {
            insertLegacyShapeElement(cfg, {
                left: finalRect.left,
                top: finalRect.top,
                width: finalRect.width,
                height: finalRect.height,
                scaleX: sx,
                scaleY: sy
            });
        }
        return true;
    }

    function findTouchById(touchList, id) {
        if (!touchList || id === null || id === undefined) return null;
        for (let i = 0; i < touchList.length; i++) {
            if (touchList[i].identifier === id) return touchList[i];
        }
        return null;
    }

    function installTouchDrawListeners() {
        if (window._opShapeTouchDrawBound) return;
        window._opShapeTouchDrawBound = true;

        document.addEventListener('touchstart', () => {
            lastTouchInputTime = Date.now();
        }, { capture: true, passive: true });

        document.addEventListener('pointerdown', (e) => {
            if (e && e.pointerType === 'touch') {
                lastTouchInputTime = Date.now();
            }
        }, { capture: true, passive: true });

        window.addEventListener('touchstart', (e) => {
            if (!activeConfig) return;
            if (window.is3DViewActive) return;

            if (e.touches && e.touches.length >= 2) {
                if (activeTouchId !== null || (typeof state !== 'undefined' && state.dragMode === 'shape-draw')) {
                    abortActiveStroke();
                }
                return;
            }
            if (!e.touches || e.touches.length !== 1) return;

            const rawNode = e.target;
            const target = (rawNode && rawNode.nodeType === 3) ? rawNode.parentNode : rawNode;
            if (!target || !target.closest) return;
            if (target.closest(TOUCH_UI_IGNORE_SELECTOR)) return;

            const paper = document.getElementById('paper');
            if (!paper || (target !== paper && !paper.contains(target))) return;

            if (!document.getElementById('op-shape-draw-pill')) {
                showTouchDrawPill(activeConfig);
            }

            const t = e.touches[0];
            if (e.cancelable) e.preventDefault();
            activeTouchId = t.identifier;
            const started = beginDrag({
                button: 0,
                target: target,
                clientX: t.clientX,
                clientY: t.clientY,
                shiftKey: false,
                _fromTouch: true
            });
            if (!started) {
                activeTouchId = null;
            }
        }, { passive: false });

        window.addEventListener('touchmove', (e) => {
            if (activeTouchId === null) return;
            if (e.touches && e.touches.length >= 2) {
                abortActiveStroke();
                return;
            }
            const t = findTouchById(e.touches, activeTouchId);
            if (!t) return;
            if (e.cancelable) e.preventDefault();
            updateDrag({
                clientX: t.clientX,
                clientY: t.clientY,
                shiftKey: false
            });
        }, { passive: false });

        window.addEventListener('touchend', (e) => {
            if (activeTouchId === null) return;
            if (findTouchById(e.touches, activeTouchId)) return;
            const t = findTouchById(e.changedTouches, activeTouchId) || (e.changedTouches && e.changedTouches[0]) || null;
            if (e.cancelable) e.preventDefault();
            if (t) {
                lastTouchDrawEnd = { time: Date.now(), x: t.clientX, y: t.clientY };
                if (window.OpenPublisherTouch && typeof window.OpenPublisherTouch.recordHandledTouch === 'function') {
                    window.OpenPublisherTouch.recordHandledTouch(t.clientX, t.clientY);
                }
            }
            activeTouchId = null;
            endDrag();
        }, { passive: false });

        window.addEventListener('touchcancel', () => {
            if (activeTouchId !== null) {
                abortActiveStroke();
            }
        }, { passive: false });

        window.addEventListener('resize', () => {
            if (activeConfig && document.getElementById('op-shape-draw-pill')) {
                positionTouchDrawPill();
            }
        }, { passive: true });
    }

    installTouchDrawListeners();

    return {
        start,
        cancel,
        abortActiveStroke,
        beginDrag,
        updateDrag,
        endDrag,
        isActive: () => !!activeConfig,
        getConfig: () => activeConfig
    };
})();

function handleShapeDropdownPick(payload) {
    const dropdown = document.getElementById('shape-dropdown');
    const mode = (dropdown && dropdown.dataset.mode) || 'insert';
    const targetEl = (dropdown && dropdown._changeTargetEl) || (typeof state !== 'undefined' ? state.selectedEl : null);
    if (dropdown) {
        const sIn = dropdown.querySelector('.shape-search-input');
        if (sIn) sIn.value = '';
        filterShapeDropdownItems('');
        dropdown.style.display = 'none';
        dropdown.dataset.mode = 'insert';
        dropdown._changeTargetEl = null;
    }

    if (mode === 'change' && targetEl && targetEl.getAttribute('data-type') === 'shape') {
        if (payload.kind === 'parametric' && window.AutoShapes) {
            window.AutoShapes.changeShape(targetEl, payload.shapeId);
        } else if (payload.kind === 'legacy' && window.AutoShapes) {
            window.AutoShapes.changeShapeToLegacy(targetEl, payload);
        }
        return;
    }

    if (window.ShapeDrawMode) {
        window.ShapeDrawMode.start(payload);
    }
}

function updateShapeDropdownModeUI(mode, targetEl) {
    const dropdown = document.getElementById('shape-dropdown');
    if (!dropdown) return;
    const isChange = mode === 'change' && targetEl && targetEl.getAttribute('data-type') === 'shape';
    dropdown.dataset.mode = isChange ? 'change' : 'insert';
    dropdown._changeTargetEl = isChange ? targetEl : null;

    const banner = dropdown.querySelector('.shape-dropdown-mode-banner');
    if (banner) {
        banner.style.display = isChange ? 'flex' : 'none';
    }
    const curShapeId = isChange ? (targetEl.getAttribute('data-shape-id') || '') : '';
    dropdown.querySelectorAll('.shape-dropdown-item').forEach(it => {
        const isCur = !!(isChange && curShapeId && it.getAttribute('data-shape-id') === curShapeId);
        it.classList.toggle('is-current-shape', isCur);
    });
}

function positionAndShowShapeDropdown(btn, e, mode, targetEl) {
    const m = document.getElementById('shape-dropdown');
    if (!m) return;
    document.querySelectorAll('.dropdown-menu').forEach(d => { if (d !== m) d.style.display = 'none'; });
    refreshShapeDropdownRecentSection();
    const searchInput = m.querySelector('.shape-search-input');
    if (searchInput) {
        searchInput.value = '';
        filterShapeDropdownItems('');
    }
    updateShapeDropdownModeUI(mode, targetEl);
    m.style.display = 'block';
    const vw = window.innerWidth || document.documentElement.clientWidth || 1200;
    const vh = window.innerHeight || document.documentElement.clientHeight || 800;
    const menuW = m.offsetWidth || 380;
    const menuH = Math.min(m.offsetHeight || 450, vh - 20);
    let left = 50;
    let top = 120;
    if (btn && btn.getBoundingClientRect) {
        const r = btn.getBoundingClientRect();
        left = r.left;
        top = r.bottom + 5;
    } else if (e && typeof e.clientX === 'number') {
        left = e.clientX;
        top = e.clientY;
    } else if (targetEl && targetEl.getBoundingClientRect) {
        const r = targetEl.getBoundingClientRect();
        left = r.right + 10;
        top = r.top;
    }
    if (left + menuW > vw - 10) left = Math.max(10, vw - menuW - 10);
    if (left < 10) left = 10;
    if (top + menuH > vh - 10) top = Math.max(10, vh - menuH - 10);
    m.style.left = Math.round(left) + 'px';
    m.style.top = Math.round(top) + 'px';
}

window.openChangeShapeMenu = function(btn, e, targetEl) {
    const el = targetEl || (typeof state !== 'undefined' ? state.selectedEl : null);
    if (!el || el.getAttribute('data-type') !== 'shape') return;
    positionAndShowShapeDropdown(btn || null, e || null, 'change', el);
};

function refreshShapeDropdownRecentSection() {
    const recentWrap = document.getElementById('shape-recent-section');
    const recentGrid = document.getElementById('shape-recent-grid');
    if (!recentWrap || !recentGrid || !window.AutoShapes) return;
    const recentIds = window.AutoShapes.getRecentIds();
    recentGrid.innerHTML = '';
    if (!recentIds || recentIds.length === 0) {
        recentWrap.style.display = 'none';
        return;
    }
    recentIds.forEach(id => {
        const shape = window.AutoShapes.getShape(id);
        if (!shape) return;
        const item = document.createElement('div');
        item.title = shape.name;
        item.className = 'shape-dropdown-item shape-recent-item';
        item.setAttribute('data-shape-id', shape.id);
        item.setAttribute('data-shape-name', shape.name);
        item.innerHTML = window.AutoShapes.buildPreviewSvg(shape, 100);
        item.onclick = () => {
            handleShapeDropdownPick({ kind: 'parametric', shapeId: shape.id, name: shape.name });
        };
        recentGrid.appendChild(item);
    });
    recentWrap.style.display = 'block';
}
window.refreshShapeDropdownRecentSection = refreshShapeDropdownRecentSection;

function filterShapeDropdownItems(query) {
    const dropdown = document.getElementById('shape-dropdown');
    if (!dropdown) return;
    const q = String(query || '').trim().toLowerCase();
    const recentWrap = document.getElementById('shape-recent-section');
    if (recentWrap) {
        if (q) {
            recentWrap.style.display = 'none';
        } else {
            refreshShapeDropdownRecentSection();
        }
    }
    const sections = dropdown.querySelectorAll('.shape-category-section');
    sections.forEach(sec => {
        let visibleCount = 0;
        sec.querySelectorAll('.shape-dropdown-item').forEach(item => {
            const name = (item.getAttribute('data-shape-name') || item.title || '').toLowerCase();
            const match = !q || name.includes(q);
            item.style.display = match ? '' : 'none';
            if (match) visibleCount++;
        });
        sec.style.display = visibleCount > 0 ? '' : 'none';
    });
}

function toggleShapeMenu(btn, e) {
    const m = document.getElementById('shape-dropdown');
    if (!m) return;
    const wasOpen = m.style.display === 'block' && m.dataset.mode !== 'change';
    if (wasOpen) {
        document.querySelectorAll('.dropdown-menu').forEach(d => { if (d !== m) d.style.display = 'none'; });
        m.style.display = 'none';
        return;
    }
    positionAndShowShapeDropdown(btn, e, 'insert', null);
}
/* =========================================================================
   FEATURE: Advanced Vector Shapes Engine (Hollow Variants Added)
   ========================================================================= */
window.initShapes = function() {
    console.log("🛠️ Advanced Vector Shapes Library (Hollow Variants) initializing...");

    const dropdown = document.getElementById('shape-dropdown');
    if (!dropdown) return;

    dropdown.innerHTML = '';
    dropdown.style.width = '380px';
    dropdown.style.maxHeight = '450px';
    dropdown.style.overflowY = 'auto';
    dropdown.style.padding = '0';
    dropdown.style.scrollbarWidth = 'thin';

    // --- MATHEMATICAL GENERATORS ---
    const poly = (sides) => {
        let pts = [];
        for(let i=0; i<sides; i++) {
            let a = (i * 2 * Math.PI / sides) - Math.PI/2;
            pts.push(`${(50 + 45*Math.cos(a)).toFixed(1)},${(50 + 45*Math.sin(a)).toFixed(1)}`);
        }
        return `<polygon points="${pts.join(' ')}" />`;
    };

    const star = (pts, ir) => {
        let points = [];
        for(let i=0; i<pts*2; i++) {
            let r = i%2===0 ? 45 : ir;
            let a = (i * Math.PI / pts) - Math.PI/2;
            points.push(`${(50 + r*Math.cos(a)).toFixed(1)},${(50 + r*Math.sin(a)).toFixed(1)}`);
        }
        return `<polygon points="${points.join(' ')}" />`;
    };

    const gear = (teeth) => {
        let points = [];
        const pts = teeth * 2;
        for(let i=0; i<pts; i++) {
            let rOuter = 45; let rInner = 35;
            let a1 = (i * Math.PI / teeth) - Math.PI/2;
            let a2 = ((i + 0.5) * Math.PI / teeth) - Math.PI/2;
            let r = i%2===0 ? rOuter : rInner;
            points.push(`${(50 + r*Math.cos(a1)).toFixed(1)},${(50 + r*Math.sin(a1)).toFixed(1)}`);
            points.push(`${(50 + r*Math.cos(a2)).toFixed(1)},${(50 + r*Math.sin(a2)).toFixed(1)}`);
        }
        return `<path d="M ${points[0]} L ${points.slice(1).join(' L ')} Z M 50,35 A 15,15 0 1,0 50,65 A 15,15 0 1,0 50,35 Z" fill-rule="evenodd" />`;
    };

    // Helper to instantly generate hollow/outline versions without trapping Fill or Width on a nested <g>
    const stripShadeOverlays = (markup) => String(markup || '').replace(/<[^>]+data-shape-overlay\s*=\s*["']shade["'][^>]*\/?>(?:<\/[^>]+>)?/gi, '');
    const makeHollow = (arr) => arr.map(shape => ({
        name: `Hollow ${shape.name}`,
        markup: stripShadeOverlays(shape.markup),
        initialFill: 'none',
        initialStrokeWidth: 6,
        isHollow: true
    }));

    // --- GENERATE DYNAMIC ARRAYS ---
    const polygons = [];
    for(let i=3; i<=24; i++) polygons.push({ name: `${i}-Sided Polygon`, markup: poly(i) });

    const stars = [];
    [3,4,5,6,7,8,9,10,12,14,16,18,20,24,32,48].forEach(pts => {
        stars.push({ name: `${pts}-Point Star`, markup: star(pts, pts > 10 ? 35 : 20) });
    });

    const bursts = [];
    [8,12,16,24,32,40,48].forEach(pts => {
        bursts.push({ name: `${pts}-Point Burst`, markup: star(pts, 40) });
    });

    const gears = [];
    [6,8,10,12,14,16,20,24].forEach(teeth => {
        gears.push({ name: `${teeth}-Tooth Gear`, markup: gear(teeth) });
    });

    const basicShapes = [
        { name: 'Rectangle', markup: `<rect x="5" y="5" width="90" height="90" />` },
        { name: 'Rounded Rect', markup: `<rect x="5" y="5" width="90" height="90" rx="15" ry="15" />` },
        { name: 'Snip Corner Rect', markup: `<polygon points="20,5 95,5 95,95 5,95 5,20" />` },
        { name: 'Snip Same Side', markup: `<polygon points="20,5 80,5 95,20 95,95 5,95 5,20" />` },
        { name: 'Snip Diagonal', markup: `<polygon points="20,5 95,5 95,80 80,95 5,95 5,20" />` },
        { name: 'Oval', markup: `<ellipse cx="50" cy="50" rx="45" ry="45" />` },
        { name: 'Circle', markup: `<circle cx="50" cy="50" r="45" />` },
        { name: 'Right Triangle', markup: `<polygon points="5,5 95,95 5,95" />` },
        { name: 'Parallelogram', markup: `<polygon points="20,5 95,5 80,95 5,95" />` },
        { name: 'Trapezoid', markup: `<polygon points="25,5 75,5 95,95 5,95" />` },
        { name: 'Diamond', markup: `<polygon points="50,5 95,50 50,95 5,50" />` },
        { name: 'Cross', markup: `<polygon points="35,5 65,5 65,35 95,35 95,65 65,65 65,95 35,95 35,65 5,65 5,35 35,35" />` },
        { name: 'Frame', markup: `<path d="M5,5 H95 V95 H5 Z M20,20 V80 H80 V20 Z" fill-rule="evenodd" />` },
        { name: 'Ring (Donut)', markup: `<path d="M50,5 A45,45 0 1,0 50,95 A45,45 0 1,0 50,5 Z M50,25 A25,25 0 1,1 50,75 A25,25 0 1,1 50,25 Z" fill-rule="evenodd" />` },
        { name: 'Half Frame', markup: `<path d="M5,5 H95 V25 H25 V95 H5 Z" />` },
        { name: 'L-Shape', markup: `<polygon points="5,5 35,5 35,65 95,65 95,95 5,95" />` },
        { name: 'Diagonal Stripe', markup: `<polygon points="5,80 20,95 95,20 80,5" />` },
        { name: 'Heart', markup: `<path d="M50,90 C5,60 5,20 25,20 C35,20 45,30 50,40 C55,30 65,20 75,20 C95,20 95,60 50,90 Z" />` },
        { name: 'Lightning', markup: `<polygon points="60,5 15,55 45,55 40,95 85,45 55,45" />` },
        { name: 'Smiley', markup: `<path d="M50,5 A45,45 0 1,0 50,95 A45,45 0 1,0 50,5 Z M35,30 A7,7 0 1,1 35,44 A7,7 0 1,1 35,30 Z M65,30 A7,7 0 1,1 65,44 A7,7 0 1,1 65,30 Z M25,60 Q50,85 75,60 Q50,75 25,60 Z" fill-rule="evenodd" />` },
        { name: 'Sun', markup: `<path d="M50,25 A25,25 0 1,0 50,75 A25,25 0 1,0 50,25 Z M50,5 L55,15 H45 Z M50,95 L45,85 H55 Z M5,50 L15,45 V55 Z M95,50 L85,55 V45 Z M18,18 L28,22 L22,28 Z M82,82 L72,78 L78,72 Z M18,82 L22,72 L28,78 Z M82,18 L78,28 L72,22 Z" />` },
        { name: 'Moon', markup: `<path d="M50,5 A45,45 0 1,0 95,50 A35,35 0 1,1 50,5 Z" />` },
        { name: 'Cloud', markup: `<path d="M30,45 A20,20 0 0,1 70,45 A25,25 0 0,1 90,70 A15,15 0 0,1 75,90 H25 A15,15 0 0,1 15,65 A20,20 0 0,1 30,45 Z" />` },
        { name: 'Teardrop', markup: `<path d="M50,5 C50,5 15,45 15,65 A35,35 0 0,0 85,65 C85,45 50,5 50,5 Z" />` },
        { name: 'Cylinder', markup: `<path d="M15,20 A35,10 0 0,0 85,20 V80 A35,10 0 0,1 15,80 Z M15,20 A35,10 0 0,1 85,20 A35,10 0 0,1 15,20 Z" fill-rule="evenodd" />` },
        { name: 'Cube', markup: `<path d="M5,35 L35,5 H95 V65 L65,95 H5 Z" stroke-linejoin="round" /><path d="M5,35 L35,5 H95 L65,35 Z" fill="rgba(255,255,255,0.22)" stroke="none" data-shape-overlay="shade" /><path d="M65,35 L95,5 V65 L65,95 Z" fill="rgba(0,0,0,0.18)" stroke="none" data-shape-overlay="shade" /><path d="M5,35 H65 V95 M65,35 L95,5" fill="none" stroke-linejoin="round" />` },
        { name: 'Plaque', markup: `<polygon points="15,5 85,5 95,15 95,85 85,95 15,95 5,85 5,15" />` },
        { name: 'Shield', markup: `<path d="M10,10 H90 V40 C90,70 50,95 50,95 C50,95 10,70 10,40 Z" />` },
        { name: 'Folded Corner', markup: `<path d="M15,5 H65 L85,25 V95 H15 Z M65,5 V25 H85" fill-rule="evenodd" />` },
        { name: 'Bevel', markup: `<polygon points="15,15 85,15 95,25 95,95 5,95 5,25" />` },
        { name: 'Pie', markup: `<path d="M50,50 L50,5 A45,45 0 1,1 5,50 Z" />` },
        { name: 'Chord', markup: `<path d="M50,5 A45,45 0 1,1 18.1,81.8 Z" />` },
        { name: 'No Symbol', markup: `<path d="M50,5 A45,45 0 1,0 50,95 A45,45 0 1,0 50,5 Z M20,20 L80,80" />`, initialFill: 'none', initialStrokeWidth: 8 }
    ];

    const blockArrows = [
        { name: 'Right Arrow', markup: `<polygon points="5,35 55,35 55,15 95,50 55,85 55,65 5,65" />` },
        { name: 'Left Arrow', markup: `<polygon points="95,35 45,35 45,15 5,50 45,85 45,65 95,65" />` },
        { name: 'Up Arrow', markup: `<polygon points="35,95 35,45 15,45 50,5 85,45 65,45 65,95" />` },
        { name: 'Down Arrow', markup: `<polygon points="35,5 35,55 15,55 50,95 85,55 65,55 65,5" />` },
        { name: 'Left-Right Arrow', markup: `<polygon points="25,40 45,40 45,30 55,30 55,40 75,40 75,60 55,60 55,70 45,70 45,60 25,60" />` }, 
        { name: 'Up-Down Arrow', markup: `<polygon points="40,25 30,25 50,5 70,25 60,25 60,75 70,75 50,95 30,75 40,75" />` },
        { name: 'Quad Arrow', markup: `<polygon points="40,40 40,25 30,25 50,5 70,25 60,25 60,40 75,40 75,30 95,50 75,70 75,60 60,60 60,75 70,75 50,95 30,75 40,75 40,60 25,60 25,70 5,50 25,30 25,40" />` },
        { name: 'Chevron', markup: `<polygon points="10,10 60,10 90,50 60,90 10,90 40,50" />` },
        { name: 'Pentagon Arrow', markup: `<polygon points="5,15 65,15 95,50 65,85 5,85" />` },
        { name: 'Notched Right', markup: `<polygon points="5,15 65,15 95,50 65,85 5,85 30,50" />` },
        { name: 'Striped Right', markup: `<path d="M25,15 H65 L95,50 L65,85 H25 L55,50 Z M5,15 H15 L45,50 L15,85 H5 L35,50 Z" />` },
        { name: 'U-Turn', markup: `<path d="M40,95 V65 H70 A20,20 0 0,0 70,25 H30 V10 L5,35 L30,60 V45 H70 A5,5 0 0,1 70,55 H40 Z" />` },
        { name: 'Circular Arrow', markup: `<path d="M50,15 A35,35 0 1,1 15,50 H5 L20,25 L35,50 H25 A25,25 0 1,0 50,25 Z" />` },
        { name: 'Curved Right', markup: `<path d="M5,80 Q5,40 50,40 V20 L95,50 L50,80 V60 Q20,60 5,80 Z" />` },
        { name: 'Curved Left', markup: `<path d="M95,80 Q95,40 50,40 V20 L5,50 L50,80 V60 Q80,60 95,80 Z" />` },
        { name: 'Curved Up', markup: `<path d="M20,95 Q20,50 40,50 H20 L50,5 L80,50 H60 Q60,80 20,95 Z" />` },
        { name: 'Right Callout', markup: `<polygon points="5,25 65,25 65,10 95,50 65,90 65,75 5,75" />` },
        { name: 'Left Callout', markup: `<polygon points="95,25 35,25 35,10 5,50 35,90 35,75 95,75" />` },
        { name: 'Up Callout', markup: `<polygon points="25,95 25,35 10,35 50,5 90,35 75,35 75,95" />` },
        { name: 'Down Callout', markup: `<polygon points="25,5 25,65 10,65 50,95 90,65 75,65 75,5" />` }
    ];

    // --- THE MASTER SVG COORDINATE LIBRARY ---
    const shapeLibrary = {
        "Basic Shapes": basicShapes,
        "Hollow Basic Shapes": makeHollow(basicShapes),
        "Symbols & Icons": [
            { name: 'Checkmark', markup: `<path d="M10,50 L40,80 L90,10" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`, initialFill: 'none', initialStrokeWidth: 10 },
            { name: 'X Mark', markup: `<path d="M15,15 L85,85 M85,15 L15,85" fill="none" stroke-linecap="round"/>`, initialFill: 'none', initialStrokeWidth: 10 },
            { name: 'Home', markup: `<path d="M50,5 L5,45 V95 H35 V60 H65 V95 H95 V45 Z" />` },
            { name: 'User', markup: `<circle cx="50" cy="30" r="20" /><path d="M20,95 C20,70 30,60 50,60 C70,60 80,70 80,95 Z" />` },
            { name: 'Magnifying Glass', markup: `<circle cx="40" cy="40" r="25" /><line x1="60" y1="60" x2="90" y2="90" stroke-linecap="round"/>`, initialFill: 'none', initialStrokeWidth: 8 },
            { name: 'Star Icon', markup: star(5, 20) },
            { name: 'Bell', markup: `<path d="M20,75 C20,60 30,50 30,35 A20,20 0 0,1 70,35 C70,50 80,60 80,75 H20 Z M40,85 A10,10 0 0,0 60,85 Z" />` },
            { name: 'Lock', markup: `<rect x="25" y="45" width="50" height="40" rx="5" /><path d="M35,45 V30 A15,15 0 0,1 65,30 V45" fill="none" />`, initialStrokeWidth: 6 },
            { name: 'Unlock', markup: `<rect x="25" y="45" width="50" height="40" rx="5" /><path d="M35,45 V30 A15,15 0 0,1 65,30" fill="none" />`, initialStrokeWidth: 6 },
            { name: 'Mail', markup: `<rect x="10" y="20" width="80" height="60" rx="5" /><path d="M10,25 L50,55 L90,25" fill="none" />`, initialStrokeWidth: 4 },
            { name: 'Play', markup: `<polygon points="30,20 80,50 30,80" />` },
            { name: 'Pause', markup: `<rect x="25" y="20" width="15" height="60" /><rect x="60" y="20" width="15" height="60" />` },
            { name: 'Stop', markup: `<rect x="20" y="20" width="60" height="60" />` },
            { name: 'Record', markup: `<circle cx="50" cy="50" r="30" />` }
        ],
        "Block Arrows": blockArrows,
        "Hollow Arrows": [
            { name: 'Standard Hollow Point', markup: `<line x1="10" y1="50" x2="75" y2="50" fill="none" /><polygon points="75,30 95,50 75,70" />`, initialFill: 'none', initialStrokeWidth: 5, isHollow: true },
            { name: 'Standard Hollow Double', markup: `<line x1="25" y1="50" x2="75" y2="50" fill="none" /><polygon points="25,30 5,50 25,70" /><polygon points="75,30 95,50 75,70" />`, initialFill: 'none', initialStrokeWidth: 5, isHollow: true },
            { name: 'Standard Hollow Curved', markup: `<path d="M 10,50 Q 50,10 75,50" fill="none" /><polygon points="65,35 85,60 85,35" />`, initialFill: 'none', initialStrokeWidth: 5, isHollow: true },
            { name: 'Flat Stop', markup: `<line x1="10" y1="50" x2="85" y2="50" fill="none" /><line x1="85" y1="20" x2="85" y2="80" fill="none" />`, initialFill: 'none', initialStrokeWidth: 5, isHollow: true },
            { name: 'Flat Stop Double', markup: `<line x1="15" y1="50" x2="85" y2="50" fill="none" /><line x1="15" y1="20" x2="15" y2="80" fill="none" /><line x1="85" y1="20" x2="85" y2="80" fill="none" />`, initialFill: 'none', initialStrokeWidth: 5, isHollow: true },
            { name: 'Flat Stop Curved', markup: `<path d="M 10,50 Q 50,10 85,50" fill="none" /><line x1="75" y1="60" x2="95" y2="40" fill="none" />`, initialFill: 'none', initialStrokeWidth: 5, isHollow: true },
            { name: 'Diamond Hollow', markup: `<line x1="10" y1="50" x2="70" y2="50" fill="none" /><polygon points="70,50 82,38 94,50 82,62" />`, initialFill: 'none', initialStrokeWidth: 5, isHollow: true },
            { name: 'Diamond Hollow Double', markup: `<line x1="30" y1="50" x2="70" y2="50" fill="none" /><polygon points="30,50 18,38 6,50 18,62" /><polygon points="70,50 82,38 94,50 82,62" />`, initialFill: 'none', initialStrokeWidth: 5, isHollow: true },
            { name: 'Diamond Hollow Curved', markup: `<path d="M 10,50 Q 50,10 70,50" fill="none" /><polygon points="70,50 82,38 94,50 82,62" />`, initialFill: 'none', initialStrokeWidth: 5, isHollow: true },
            ...makeHollow(blockArrows)
        ],
        "Polygons": polygons,
        "Hollow Polygons": makeHollow(polygons.slice(0, 10)), // Limit to first 10 so it's not overwhelming
        "Stars": stars,
        "Hollow Stars": makeHollow(stars.slice(0, 8)), // Limit to standard stars
        "Sunbursts & Badges": bursts,
        "Gears": gears,
        "Equation Shapes": [
            { name: 'Plus', markup: `<polygon points="40,10 60,10 60,40 90,40 90,60 60,60 60,90 40,90 40,60 10,60 10,40 40,40" />` },
            { name: 'Minus', markup: `<rect x="10" y="40" width="80" height="20" />` },
            { name: 'Multiply', markup: `<polygon points="20,10 50,40 80,10 90,20 60,50 90,80 80,90 50,60 20,90 10,80 40,50 10,20" />` },
            { name: 'Divide', markup: `<rect x="10" y="45" width="80" height="10" /><circle cx="50" cy="25" r="8" /><circle cx="50" cy="75" r="8" />` },
            { name: 'Equal', markup: `<rect x="10" y="25" width="80" height="15" /><rect x="10" y="60" width="80" height="15" />` },
            { name: 'Not Equal', markup: `<path d="M10,35 H90 V45 H10 Z M10,65 H90 V75 H10 Z M30,95 L40,95 L70,5 L60,5 Z" />` },
            { name: 'Greater Than', markup: `<polygon points="15,15 85,50 15,85 15,65 60,50 15,35" />` },
            { name: 'Less Than', markup: `<polygon points="85,15 15,50 85,85 85,65 40,50 85,35" />` },
            { name: 'Left Bracket', markup: `<path d="M60,5 H40 A20,20 0 0,0 20,25 V75 A20,20 0 0,0 40,95 H60 V85 H40 A10,10 0 0,1 30,75 V25 A10,10 0 0,1 40,15 H60 Z" />` },
            { name: 'Right Bracket', markup: `<path d="M40,5 H60 A20,20 0 0,1 80,25 V75 A20,20 0 0,1 60,95 H40 V85 H60 A10,10 0 0,0 70,75 V25 A10,10 0 0,0 60,15 H40 Z" />` },
            { name: 'Left Brace', markup: `<path d="M70,5 C40,5 40,40 10,50 C40,60 40,95 70,95 V85 C50,85 50,60 30,50 C50,40 50,15 70,15 Z" />` },
            { name: 'Right Brace', markup: `<path d="M30,5 C60,5 60,40 90,50 C60,60 60,95 30,95 V85 C50,85 50,60 70,50 C50,40 50,15 30,15 Z" />` }
        ],
        "Flowchart": [
            { name: 'Process', markup: `<rect x="5" y="15" width="90" height="70" />` },
            { name: 'Alternate Process', markup: `<rect x="5" y="15" width="90" height="70" rx="15" ry="15" />` },
            { name: 'Decision', markup: `<polygon points="50,5 95,50 50,95 5,50" />` },
            { name: 'Data', markup: `<polygon points="20,15 95,15 80,85 5,85" />` },
            { name: 'Predefined Process', markup: `<path d="M5,15 H95 V85 H5 Z M15,15 V85 M85,15 V85" fill-rule="evenodd" />` },
            { name: 'Internal Storage', markup: `<path d="M5,15 H95 V85 H5 Z M5,25 H95 M15,15 V85" fill-rule="evenodd" />` },
            { name: 'Document', markup: `<path d="M5,10 H95 V80 Q75,100 50,80 T5,80 Z" />` },
            { name: 'Multidocument', markup: `<path d="M15,5 H95 V65 Q80,85 60,65 T15,65 Z M10,10 V70 Q30,90 50,70 L65,70 V75 Q45,95 25,75 T5,75 V15 Z M5,15 V80 Q25,100 45,80 L55,80 V85 Q35,105 15,85 T5,80 V15 Z" fill-rule="evenodd" />` },
            { name: 'Terminator', markup: `<rect x="5" y="20" width="90" height="60" rx="30" ry="30" />` },
            { name: 'Preparation', markup: `<polygon points="25,15 75,15 95,50 75,85 25,85 5,50" />` },
            { name: 'Manual Input', markup: `<polygon points="5,30 95,15 95,85 5,85" />` },
            { name: 'Manual Operation', markup: `<polygon points="20,15 80,15 95,85 5,85" />` },
            { name: 'Connector', markup: `<circle cx="50" cy="50" r="30" />` },
            { name: 'Off-page Connector', markup: `<polygon points="20,15 80,15 80,65 50,95 20,65" />` },
            { name: 'Card', markup: `<polygon points="25,15 95,15 95,85 5,85 5,35" />` },
            { name: 'Punched Tape', markup: `<path d="M5,15 Q25,5 50,15 T95,15 V85 Q75,95 50,85 T5,85 Z" />` },
            { name: 'Summing Junction', markup: `<circle cx="50" cy="50" r="40" /><path d="M22,22 L78,78 M22,78 L78,22" fill="none" />` },
            { name: 'Or', markup: `<circle cx="50" cy="50" r="40" /><path d="M50,10 V90 M10,50 H90" fill="none" />` },
            { name: 'Collate', markup: `<polygon points="5,15 95,15 50,50 95,85 5,85 50,50" fill-rule="evenodd" />` },
            { name: 'Sort', markup: `<path d="M50,5 L95,50 L5,50 Z M50,95 L95,50 L5,50 Z" fill-rule="evenodd" />` },
            { name: 'Merge', markup: `<polygon points="5,15 95,15 50,85" />` },
            { name: 'Delay', markup: `<path d="M5,15 H50 A35,35 0 0,1 50,85 H5 Z" />` }
        ],
        "Banners & Ribbons": [
            { name: 'Up Ribbon', markup: `<path d="M5,30 L25,30 L25,10 Q50,30 75,10 L75,30 L95,30 L85,55 L95,80 L5,80 L15,55 Z" />` },
            { name: 'Down Ribbon', markup: `<path d="M5,20 L95,20 L85,45 L95,70 L75,70 L75,90 Q50,70 25,90 L25,70 L5,70 L15,45 Z" />` },
            { name: 'Curved Ribbon', markup: `<path d="M5,40 Q25,20 50,40 T95,40 V80 Q75,60 50,80 T5,80 Z" />` },
            { name: 'Scroll Vertical', markup: `<path d="M20,10 Q50,0 80,10 V90 Q50,100 20,90 Z" stroke-linejoin="round" /><path d="M20,10 A10,10 0 1,1 20,30 M80,90 A10,10 0 1,0 80,70" fill="none" stroke-linejoin="round" />` },
            { name: 'Scroll Horizontal', markup: `<path d="M10,20 Q0,50 10,80 H90 Q100,50 90,20 Z" stroke-linejoin="round" /><path d="M10,20 A10,10 0 1,0 30,20 M90,80 A10,10 0 1,1 70,80" fill="none" stroke-linejoin="round" />` }
        ],
        "Callouts": [
            { name: 'Rect Callout', markup: `<path d="M5,5 H95 V65 H60 L40,95 L40,65 H5 Z" />` },
            { name: 'Rounded Callout', markup: `<path d="M15,5 H85 A10,10 0 0,1 95,15 V55 A10,10 0 0,1 85,65 H60 L40,95 L40,65 H15 A10,10 0 0,1 5,55 V15 A10,10 0 0,1 15,5 Z" />` },
            { name: 'Oval Callout', markup: `<path d="M50,5 A45,30 0 1,1 5,35 C5,50 20,60 30,65 L15,95 L45,70 A45,30 0 0,1 50,5 Z" />` },
            { name: 'Cloud Callout', markup: `<path d="M 30,40 C 20,40 20,60 30,60 C 30,70 50,75 55,65 L 75,90 L 70,60 C 85,60 85,40 75,35 C 90,20 70,10 60,20 C 50,10 35,15 30,30 Z" />` },
            { name: 'Line Callout 1', markup: `<path d="M10,10 H90 V40 H10 Z" stroke-linejoin="round" /><path d="M50,40 L30,90" fill="none" stroke-linecap="round" />` },
            { name: 'Line Callout 2', markup: `<path d="M10,10 H90 V40 H10 Z" stroke-linejoin="round" /><path d="M50,40 L30,60 H10" fill="none" stroke-linecap="round" stroke-linejoin="round" />` }
        ]
    };

    // --- RENDER THE UI ---
    const createSearchHeader = () => {
        const tr = (s) => (typeof window.t === 'function' ? window.t(s) : s);
        const modeBanner = document.createElement('div');
        modeBanner.className = 'shape-dropdown-mode-banner';
        modeBanner.style.display = 'none';
        const modeTitle = tr('Change Shape');
        const modeSubtitle = tr('Click any shape to replace selected');
        modeBanner.innerHTML = '<i class="fas fa-exchange-alt"></i><div class="shape-dropdown-mode-text"><strong>' + modeTitle + '</strong><span>' + modeSubtitle + '</span></div>';
        modeBanner.onclick = (ev) => ev.stopPropagation();
        dropdown.appendChild(modeBanner);

        const searchWrap = document.createElement('div');
        searchWrap.className = 'shape-search-wrap';
        searchWrap.onclick = (ev) => ev.stopPropagation();
        const searchInput = document.createElement('input');
        searchInput.type = 'text';
        searchInput.className = 'shape-search-input';
        searchInput.placeholder = 'Search shapes...';
        searchInput.addEventListener('input', (ev) => {
            filterShapeDropdownItems(ev.target.value);
        });
        searchInput.addEventListener('keydown', (ev) => {
            if (ev.key === 'Escape') {
                searchInput.value = '';
                filterShapeDropdownItems('');
                dropdown.style.display = 'none';
            }
            ev.stopPropagation();
        });
        searchWrap.appendChild(searchInput);
        dropdown.appendChild(searchWrap);

        const recentWrap = document.createElement('div');
        recentWrap.id = 'shape-recent-section';
        recentWrap.style.display = 'none';
        const recentHdr = document.createElement('div');
        recentHdr.className = 'dropdown-category-header';
        recentHdr.innerText = 'Recently Used Shapes';
        recentWrap.appendChild(recentHdr);
        const recentGrid = document.createElement('div');
        recentGrid.id = 'shape-recent-grid';
        recentGrid.className = 'shape-dropdown-grid';
        recentWrap.appendChild(recentGrid);
        dropdown.appendChild(recentWrap);
    };

    createSearchHeader();

    let totalLoadedCount = 0;

    // 1. Parametric Publisher AutoShapes Categories
    if (window.AutoShapes && Array.isArray(window.AutoShapes.CATEGORIES)) {
        window.AutoShapes.CATEGORIES.forEach(category => {
            const catShapes = window.AutoShapes.getShapesByCategory(category);
            if (!catShapes || catShapes.length === 0) return;

            const sec = document.createElement('div');
            sec.className = 'shape-category-section';

            const header = document.createElement('div');
            header.className = 'dropdown-category-header';
            header.innerText = category;
            sec.appendChild(header);

            const grid = document.createElement('div');
            grid.className = 'shape-dropdown-grid';
            sec.appendChild(grid);

            catShapes.forEach(shape => {
                const item = document.createElement('div');
                item.title = shape.name;
                item.className = 'shape-dropdown-item';
                item.setAttribute('data-shape-id', shape.id);
                item.setAttribute('data-shape-name', shape.name);
                item.innerHTML = window.AutoShapes.buildPreviewSvg(shape, 100);
                item.onclick = () => {
                    handleShapeDropdownPick({ kind: 'parametric', shapeId: shape.id, name: shape.name });
                };
                grid.appendChild(item);
                totalLoadedCount++;
            });

            dropdown.appendChild(sec);
        });
    }

    // 2. Specialty & Hollow Legacy Categories (preserve all legacy shapes; avoid duplicating core Publisher categories)
    const legacySpecialtyCategories = (window.AutoShapes)
        ? ['Symbols & Icons', 'Polygons', 'Gears', 'Sunbursts & Badges', 'Equation Shapes', 'Hollow Basic Shapes', 'Hollow Arrows', 'Hollow Polygons', 'Hollow Stars']
        : Object.keys(shapeLibrary);

    legacySpecialtyCategories.forEach(category => {
        const list = shapeLibrary[category];
        if (!list || list.length === 0) return;

        const sec = document.createElement('div');
        sec.className = 'shape-category-section';

        const header = document.createElement('div');
        header.className = 'dropdown-category-header';
        header.innerText = category;
        sec.appendChild(header);

        const grid = document.createElement('div');
        grid.className = 'shape-dropdown-grid';
        sec.appendChild(grid);

        list.forEach(shape => {
            const item = document.createElement('div');
            item.title = shape.name;
            item.className = 'shape-dropdown-item';
            item.setAttribute('data-shape-name', shape.name);
            item.setAttribute('data-shape-category', category);

            const previewFill = shape.initialFill !== undefined ? shape.initialFill : 'var(--ui-theme-color)';
            const previewSw = shape.initialStrokeWidth !== undefined ? shape.initialStrokeWidth : 2;
            item.innerHTML = `<svg class="shape-preview-vector" viewBox="0 0 100 100" style="width:100%; height:100%; overflow:visible;"><g fill="${previewFill}" stroke="var(--ui-theme-dark)" stroke-width="${previewSw}" stroke-linejoin="round">${shape.markup}</g></svg>`;

            item.onclick = () => {
                handleShapeDropdownPick({
                    kind: 'legacy',
                    name: shape.name,
                    category: category,
                    markup: shape.markup,
                    initialFill: shape.initialFill,
                    initialStrokeWidth: shape.initialStrokeWidth,
                    isHollow: !!shape.isHollow,
                    defaultSize: { w: 100, h: 100 }
                });
            };

            grid.appendChild(item);
            totalLoadedCount++;
        });

        dropdown.appendChild(sec);
    });

    refreshShapeDropdownRecentSection();

    console.log(`✅ Loaded ${totalLoadedCount} Vector & Parametric Shapes successfully.`);
};
/* =========================================================================
   BUG FIX: Shape Color Inheritance & Contextual Ribbon Routing
   ========================================================================= */
(function installShapeFixes() {
    
    // 1. FIX BUG 2: Ensure contextual ribbons instantly recognize new SVG shapes
    // We proxy the createWrapper function to inject the data-type attribute *before* the ribbon checks it.
    if (!window._patchedCreateWrapperForShapes) {
        const originalCreateWrapper = window.createWrapper;
        window.createWrapper = function(htmlContent) {
            const el = originalCreateWrapper.apply(this, arguments);
            
            // If the content generated is one of our new SVG shapes...
            if (htmlContent.includes('<svg') && htmlContent.includes('shape-path')) {
                el.setAttribute('data-type', 'shape');
                
                // Immediately correct the contextual ribbon tab
                if (typeof window.ContextRibbonSystem !== 'undefined') {
                    window.ContextRibbonSystem.updateTabs(el);
                }
            }
            return el;
        };
        window._patchedCreateWrapperForShapes = true;
    }

    // 2. FIX BUG 1: Format Text Box router (handles SVG fills + Hollow stripping)
    // We rewrite the format tool to understand the difference between text boxes and vector shapes
    if (typeof ContextMenuActions !== 'undefined') {
        ContextMenuActions.openBorderArt = function() {
            if (!state.selectedEl) return;
            if (window.BorderArtEngine) {
                BorderArtEngine.openForElement(state.selectedEl);
            }
        };
        ContextMenuActions.formatTextBox = function() {
            if (!state.selectedEl) return;
            
            if (state.selectedEl.getAttribute('data-type') === 'progress-bar' || state.selectedEl.querySelector('.progress-bar-widget')) {
                if (window.ProgressBarEngine && typeof window.ProgressBarEngine.showModal === 'function') {
                    return window.ProgressBarEngine.showModal(state.selectedEl);
                }
            }
            
            let currentBg = "#ffffff";
            let currentBc = "#000000";
            let currentBt = 0;
            let currentFillType = 'solid';
            
            let currentGradPreset = 'custom';
            let currentGradC1 = '#ff0000';
            let currentGradC2 = '#0000ff';
            let currentGradStyle = 'linear_90';
            
            let currentPatStyle = 'dots';
            let currentPatFg = '#ff0000';
            let currentPatBg = '#0000ff';
            let currentPatScale = 1.0;
            let currentOpacity = 1.0;
            let currentRadius = 0;
            let currentDashMode = 'solid';
            
            const isShape = state.selectedEl.getAttribute('data-type') === 'shape';
            const svgOuter = state.selectedEl.querySelector('svg .shape-path') || state.selectedEl.querySelector('svg g') || state.selectedEl.querySelector('svg rect') || state.selectedEl.querySelector('svg polygon') || state.selectedEl.querySelector('svg path');
            const content = state.selectedEl.querySelector('.element-content');
            const imgEl = state.selectedEl.querySelector('img');
            const isTextBox = Boolean(!isShape && !imgEl && (state.selectedEl.getAttribute('data-type') === 'text' || (content && (content.querySelector('[contenteditable="true"]') || content.querySelector('.text-content') || content.isContentEditable))));
            
            if (isShape && svgOuter) {
                const fillAttr = svgOuter.getAttribute('fill');
                if (fillAttr === 'transparent' || fillAttr === 'none') currentFillType = 'none';
            }
            if (content) {
                if (content.style.opacity) currentOpacity = parseFloat(content.style.opacity);
                if (content.style.borderRadius) currentRadius = parseInt(content.style.borderRadius) || 0;
                const configAttr = content.getAttribute('data-format-config');
                if (configAttr) {
                    try {
                        const config = JSON.parse(decodeURIComponent(configAttr));
                        if (config.gradPreset) currentGradPreset = config.gradPreset;
                        if (config.gradC1) currentGradC1 = config.gradC1;
                        if (config.gradC2) currentGradC2 = config.gradC2;
                        if (config.gradStyle) currentGradStyle = config.gradStyle;
                        if (config.patStyle) currentPatStyle = config.patStyle;
                        if (config.patFg) currentPatFg = config.patFg;
                        if (config.patBg) currentPatBg = config.patBg;
                        if (config.patScale) currentPatScale = parseFloat(config.patScale);
                        if (config.opacity !== undefined) currentOpacity = parseFloat(config.opacity);
                        if (config.borderRadius !== undefined) currentRadius = parseInt(config.borderRadius) || 0;
                    } catch(e) {}
                }
            }
            const hasShapeId = state.selectedEl.hasAttribute('data-shape-id');
            const autoShapeId = hasShapeId ? state.selectedEl.getAttribute('data-shape-id') : '';
            const originalShapeAdjusts = hasShapeId ? state.selectedEl.getAttribute('data-shape-adjusts') : null;
            if (!currentRadius && hasShapeId && (autoShapeId === 'rounded-rect' || autoShapeId === 'callout-rounded') && window.AutoShapes) {
                const elW = parseFloat(state.selectedEl.style.width) || state.selectedEl.offsetWidth || 100;
                const elH = parseFloat(state.selectedEl.style.height) || state.selectedEl.offsetHeight || 100;
                const maxR = autoShapeId === 'callout-rounded' ? Math.min(elW, elH) * 0.42 : Math.min(elW, elH) / 2;
                const adjs = window.AutoShapes.getAdjusts(state.selectedEl);
                if (adjs.length > 0) currentRadius = Math.round(adjs[0] * maxR);
            }
            if (!currentRadius && state.selectedEl.getAttribute('data-rounded-corners')) {
                currentRadius = parseInt(state.selectedEl.getAttribute('data-rounded-corners')) || 0;
            } else if (!currentRadius && state.selectedEl.style.borderRadius) {
                currentRadius = parseInt(state.selectedEl.style.borderRadius) || 0;
            } else if (!currentRadius && imgEl && imgEl.style.borderRadius) {
                currentRadius = parseInt(imgEl.style.borderRadius) || 0;
            }

            // Populate existing colors & borders
            if (isShape && svgOuter) {
                const fill = svgOuter.getAttribute('fill');
                if (fill === 'none' || fill === 'transparent') currentFillType = 'none';
                else if (fill) {
                    if (fill.startsWith('#')) currentBg = fill;
                    else if (fill.startsWith('url(#grad-')) currentFillType = 'gradient';
                    else if (fill.startsWith('url(#pat-')) currentFillType = 'pattern';
                }
                const stroke = svgOuter.getAttribute('stroke');
                if (stroke && stroke.startsWith('#')) currentBc = stroke;
                
                const strokeWidth = svgOuter.getAttribute('stroke-width');
                if (strokeWidth) currentBt = parseInt(strokeWidth);
                if (window.AutoShapes && typeof window.AutoShapes.getShapeStyleState === 'function') {
                    const st = window.AutoShapes.getShapeStyleState(state.selectedEl);
                    currentDashMode = st.dashMode || 'solid';
                    if (!st.fillIsNone && !st.fillIsGradient && st.fillHex) currentBg = st.fillHex;
                    if (!st.strokeIsNone && st.strokeHex) currentBc = st.strokeHex;
                    currentBt = st.strokeWidth;
                }
            } else if (content) {
                const bg = (content.style.background || '').trim();
                const bgColor = (content.style.backgroundColor || '').trim();
                if (bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)' || bg === 'none' || (!bg && (!bgColor || bgColor === 'transparent' || bgColor === 'rgba(0, 0, 0, 0)'))) {
                    currentFillType = 'none';
                } else if (bg && bg.includes('gradient')) {
                    if (bg.includes('repeating') || bg.includes('conic')) currentFillType = 'pattern';
                    else currentFillType = 'gradient';
                } else if (bg) {
                    currentBg = bg;
                } else if (bgColor) {
                    currentBg = bgColor;
                }
                
                if (content.style.borderStyle === 'none') {
                    currentBt = 0;
                } else if (content.style.borderWidth || content.style.borderTopWidth || content.style.borderLeftWidth) {
                    currentBt = parseInt(content.style.borderWidth || content.style.borderTopWidth || content.style.borderLeftWidth, 10) || 0;
                }
                if (content.style.borderColor || content.style.borderTopColor || content.style.borderLeftColor) {
                    currentBc = content.style.borderColor || content.style.borderTopColor || content.style.borderLeftColor;
                }
            }
            
            let current3dRx = 0; let current3dRy = 0; let current3dRz = 0; let current3dP = 800;
            
            // Live Preview Capture State
            let originalSvgDefs = '';
            let originalSvgFill = '';
            let originalSvgStroke = '';
            let originalSvgStrokeWidth = '';
            let originalSvgDasharray = '';
            let originalDataShapeDash = state.selectedEl.getAttribute('data-shape-dash') || '';
            let originalCssBackground = '';
            let originalCssBackgroundImage = '';
            let originalCssBackgroundColor = '';
            let originalCssBackgroundSize = '';
            let originalCssBorder = '';
            let originalCssBoxSizing = '';
            let originalCssTransform = '';
            let originalCssOpacity = '';
            let originalDataSchemeFill = '';
            let originalDataSchemeStroke = '';
            let originalBorderRadius = content ? (content.style.borderRadius || '') : '';
            let originalOverflow = content ? (content.style.overflow || '') : '';
            let originalImgRadius = '';
            let originalImgClipPath = '';
            let originalImgDataCorners = '';
            let originalElDataCorners = state.selectedEl.getAttribute('data-rounded-corners') || '';
            let originalSvgRx = (svgOuter && svgOuter.tagName && svgOuter.tagName.toLowerCase() === 'rect') ? svgOuter.getAttribute('rx') : null;
            let originalSvgRy = (svgOuter && svgOuter.tagName && svgOuter.tagName.toLowerCase() === 'rect') ? svgOuter.getAttribute('ry') : null;

            if (imgEl) {
                originalImgRadius = imgEl.style.borderRadius || '';
                originalImgClipPath = imgEl.style.clipPath || imgEl.style.webkitClipPath || '';
                originalImgDataCorners = imgEl.getAttribute('data-rounded-corners') || '';
            }

            // Universal 3D Capture
            if (content) {
                current3dRx = content.getAttribute('data-3d-rx') || 0;
                current3dRy = content.getAttribute('data-3d-ry') || 0;
                current3dRz = content.getAttribute('data-3d-rz') || 0;
                current3dP = content.getAttribute('data-3d-p') || 800;
                originalCssTransform = content.style.transform || '';
                content.style.transformStyle = 'preserve-3d';
            }

            if (isShape && svgOuter) {
                const defs = svgOuter.closest('svg').querySelector('defs');
                if (defs) originalSvgDefs = defs.outerHTML;
                originalSvgFill = svgOuter.getAttribute('fill') || '';
                originalSvgStroke = svgOuter.getAttribute('stroke') || '';
                originalSvgStrokeWidth = svgOuter.getAttribute('stroke-width') || '';
                originalSvgDasharray = svgOuter.getAttribute('stroke-dasharray') || '';
            } else if (content) {
                originalCssBackground = content.style.background || '';
                originalCssBackgroundImage = content.style.backgroundImage || '';
                originalCssBackgroundColor = content.style.backgroundColor || '';
                originalCssBackgroundSize = content.style.backgroundSize || '';
                originalCssBorder = content.style.border || '';
                originalCssBoxSizing = content.style.boxSizing || '';
                originalCssOpacity = content.style.opacity || '';
            }
            originalDataSchemeFill = state.selectedEl.getAttribute('data-scheme-fill') || '';
            originalDataSchemeStroke = state.selectedEl.getAttribute('data-scheme-stroke') || '';
            
            window._dialogCancelHook = () => {
                if (content) {
                    content.style.transform = originalCssTransform;
                    content.setAttribute('data-3d-rx', current3dRx);
                    content.setAttribute('data-3d-ry', current3dRy);
                    content.setAttribute('data-3d-rz', current3dRz);
                    content.setAttribute('data-3d-p', current3dP);
                    content.style.borderRadius = originalBorderRadius;
                    content.style.overflow = originalOverflow;
                }
                
                if (imgEl) {
                    imgEl.style.borderRadius = originalImgRadius;
                    imgEl.style.clipPath = originalImgClipPath;
                    imgEl.style.webkitClipPath = originalImgClipPath;
                    if (originalImgDataCorners) imgEl.setAttribute('data-rounded-corners', originalImgDataCorners);
                    else imgEl.removeAttribute('data-rounded-corners');
                }
                
                if (originalElDataCorners) state.selectedEl.setAttribute('data-rounded-corners', originalElDataCorners);
                else state.selectedEl.removeAttribute('data-rounded-corners');

                if (hasShapeId) {
                    if (originalShapeAdjusts !== null) state.selectedEl.setAttribute('data-shape-adjusts', originalShapeAdjusts);
                    else state.selectedEl.removeAttribute('data-shape-adjusts');
                    if (typeof window.refreshAutoShape === 'function') window.refreshAutoShape(state.selectedEl);
                    if (typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
                }

                if (svgOuter && svgOuter.tagName && svgOuter.tagName.toLowerCase() === 'rect') {
                    if (originalSvgRx !== null) svgOuter.setAttribute('rx', originalSvgRx);
                    else svgOuter.removeAttribute('rx');
                    if (originalSvgRy !== null) svgOuter.setAttribute('ry', originalSvgRy);
                    else svgOuter.removeAttribute('ry');
                }
                
                if (isShape && svgOuter) {
                    const svgRoot = svgOuter.closest('svg');
                    const defs = svgRoot.querySelector('defs');
                    if (defs) defs.remove();
                    if (originalSvgDefs) svgRoot.insertAdjacentHTML('afterbegin', originalSvgDefs);
                    
                    if (originalSvgFill) svgOuter.setAttribute('fill', originalSvgFill); else svgOuter.removeAttribute('fill');
                    if (originalSvgStroke) svgOuter.setAttribute('stroke', originalSvgStroke); else svgOuter.removeAttribute('stroke');
                    if (originalSvgStrokeWidth) svgOuter.setAttribute('stroke-width', originalSvgStrokeWidth); else svgOuter.removeAttribute('stroke-width');
                    if (originalSvgDasharray) svgOuter.setAttribute('stroke-dasharray', originalSvgDasharray); else svgOuter.removeAttribute('stroke-dasharray');
                    if (originalDataShapeDash) state.selectedEl.setAttribute('data-shape-dash', originalDataShapeDash);
                    else state.selectedEl.removeAttribute('data-shape-dash');
                    
                    svgOuter.style.transform = '';
                } else if (content) {
                    content.style.background = originalCssBackground;
                    content.style.backgroundImage = originalCssBackgroundImage;
                    content.style.backgroundColor = originalCssBackgroundColor;
                    content.style.backgroundSize = originalCssBackgroundSize;
                    content.style.border = originalCssBorder;
                    content.style.boxSizing = originalCssBoxSizing;
                    content.style.opacity = originalCssOpacity;
                }
                
                if (originalDataSchemeFill) state.selectedEl.setAttribute('data-scheme-fill', originalDataSchemeFill);
                else state.selectedEl.removeAttribute('data-scheme-fill');
                
                if (originalDataSchemeStroke) state.selectedEl.setAttribute('data-scheme-stroke', originalDataSchemeStroke);
                else state.selectedEl.removeAttribute('data-scheme-stroke');
                if (typeof window.updateShapeControlOverlay === 'function') {
                    window.updateShapeControlOverlay(null, state.selectedEl);
                }
            };

            const tr = (s) => (typeof window.t === 'function' ? window.t(s) : s);
            const dashFieldHtml = isShape ? (
                '<div class="fp-row">' +
                    '<label class="fp-label">' + tr('Outline Dash:') + '</label>' +
                    '<select id="ctx-box-dash" class="fp-select" style="width:160px;" onchange="window._applyFormatPreview && window._applyFormatPreview();">' +
                        '<option value="solid"' + (currentDashMode === 'solid' ? ' selected' : '') + '>' + tr('Solid') + '</option>' +
                        '<option value="dashed"' + (currentDashMode === 'dashed' ? ' selected' : '') + '>' + tr('Dashed') + '</option>' +
                        '<option value="dotted"' + (currentDashMode === 'dotted' ? ' selected' : '') + '>' + tr('Dotted') + '</option>' +
                        '<option value="dash-dot"' + (currentDashMode === 'dash-dot' ? ' selected' : '') + '>' + tr('Dash-Dot') + '</option>' +
                    '</select>' +
                '</div>'
            ) : '';

            const form = `
                <div class="fp-container">
                    <!-- Left Column -->
                    <div class="fp-left-col">
                        <!-- Fill Type -->
                        <div class="fp-row">
                            <label class="fp-label">Fill Type:</label>
                            <div style="display:flex; align-items:center; gap:6px; flex:0 0 auto;">
                                <select id="ctx-box-fill-type" class="fp-select" style="width:150px;" onchange="
                                    document.getElementById('ctx-box-solid-panel').style.display = this.value==='solid' ? 'block' : 'none';
                                    document.getElementById('ctx-box-gradient-panel').style.display = this.value==='gradient' ? 'flex' : 'none';
                                    document.getElementById('ctx-box-pattern-panel').style.display = this.value==='pattern' ? 'flex' : 'none';
                                ">
                                    <option value="none" ${currentFillType==='none'?'selected':''}>No Fill (Transparent)</option>
                                    <option value="solid" ${currentFillType==='solid'?'selected':''}>Solid Color</option>
                                    <option value="gradient" ${currentFillType==='gradient'?'selected':''}>Gradient Fill</option>
                                    <option value="pattern" ${currentFillType==='pattern'?'selected':''}>Pattern Fill</option>
                                </select>
                                <button type="button" class="btn-secondary" style="padding:4px 8px; font-size:11.5px; line-height:1.2; white-space:nowrap; border-radius:6px; cursor:pointer; flex-shrink:0;" title="Remove Fill (Keep Border)" onclick="
                                    const sel = document.getElementById('ctx-box-fill-type');
                                    if (sel) {
                                        sel.value = 'none';
                                        const cw = sel.nextElementSibling;
                                        if (cw && cw.classList && cw.classList.contains('custom-dom-select')) {
                                            const sp = cw.querySelector('span');
                                            if (sp && sel.options[sel.selectedIndex]) sp.innerText = sel.options[sel.selectedIndex].text;
                                            const ol = cw.querySelector('.custom-dom-select-list');
                                            if (ol) Array.from(ol.children).forEach((ch, idx) => ch.classList.toggle('is-selected', idx === sel.selectedIndex));
                                        }
                                        sel.dispatchEvent(new Event('change'));
                                    }
                                "><i class="fas fa-ban" style="color:#ef4444; margin-right:3px;"></i>No Fill</button>
                            </div>
                        </div>

                        <!-- Fill Color (Solid) -->
                        <div id="ctx-box-solid-panel" style="display:${currentFillType==='solid'?'block':'none'};">
                            <div class="fp-row-top">
                                <label class="fp-label" style="margin-top:4px;">Fill Color:</label>
                                <div class="fp-swatch-group">
                                    <input type="hidden" id="ctx-box-bg" value="${currentBg.startsWith('#') ? currentBg : '#ffffff'}">
                                    <div id="ctx-box-bg-preview" class="fp-color-swatch" style="background-color:${currentBg.startsWith('#') ? currentBg : '#ffffff'};" onclick="CustomColorPicker.open(this, document.getElementById('ctx-box-bg').value, (c) => { document.getElementById('ctx-box-bg').value = c; document.getElementById('ctx-box-bg').removeAttribute('data-scheme-index'); this.style.backgroundColor = c; window._applyFormatPreview(); })"></div>
                                    <div class="fp-scheme-swatches" title="Scheme Colors">
                                        ${colorSchemes[state.currentScheme].map((c, i) => `<div class="fp-scheme-chip" style="background:${c};" onclick="document.getElementById('ctx-box-bg').value='${c}'; document.getElementById('ctx-box-bg').setAttribute('data-scheme-index', '${i}'); document.getElementById('ctx-box-bg-preview').style.backgroundColor = '${c}'; window._applyFormatPreview();"></div>`).join('')}
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- Gradient Fill Panel -->
                        <div id="ctx-box-gradient-panel" class="fp-subpanel" style="display:${currentFillType==='gradient'?'flex':'none'};">
                            <div class="fp-row">
                                <label class="fp-label" style="font-size:12.5px;">Gradient Preset:</label>
                                <select id="ctx-box-grad-preset" class="fp-select" style="width:165px;" onchange="document.getElementById('ctx-custom-grad').style.display = this.value==='custom' ? 'block' : 'none'; window._applyFormatPreview();">
                                    <option value="custom" ${currentGradPreset==='custom'?'selected':''}>Custom 2-Color</option>
                                    <option value="gold" ${currentGradPreset==='gold'?'selected':''}>Metallic Gold</option>
                                    <option value="silver" ${currentGradPreset==='silver'?'selected':''}>Metallic Silver</option>
                                    <option value="chrome" ${currentGradPreset==='chrome'?'selected':''}>Metallic Chrome</option>
                                    <option value="bronze" ${currentGradPreset==='bronze'?'selected':''}>Metallic Bronze</option>
                                    <option value="sunset" ${currentGradPreset==='sunset'?'selected':''}>Sunset Glow</option>
                                    <option value="ocean" ${currentGradPreset==='ocean'?'selected':''}>Ocean Blue</option>
                                </select>
                            </div>
                            <div id="ctx-custom-grad" style="display:${currentGradPreset==='custom'?'block':'none'};">
                                <div class="fp-row">
                                    <label class="fp-label" style="font-size:12px;">Colors:</label>
                                    <div style="display:flex; gap:8px;">
                                        <input type="hidden" id="ctx-box-grad-1" value="${currentGradC1}">
                                        <div style="background-color:${currentGradC1}; width:34px; height:24px; border:1px solid #ccc; border-radius:4px; cursor:pointer;" onclick="CustomColorPicker.open(this, document.getElementById('ctx-box-grad-1').value, (c) => { document.getElementById('ctx-box-grad-1').value = c; this.style.backgroundColor = c; window._applyFormatPreview(); })"></div>
                                        <input type="hidden" id="ctx-box-grad-2" value="${currentGradC2}">
                                        <div style="background-color:${currentGradC2}; width:34px; height:24px; border:1px solid #ccc; border-radius:4px; cursor:pointer;" onclick="CustomColorPicker.open(this, document.getElementById('ctx-box-grad-2').value, (c) => { document.getElementById('ctx-box-grad-2').value = c; this.style.backgroundColor = c; window._applyFormatPreview(); })"></div>
                                    </div>
                                </div>
                            </div>
                            <div class="fp-row">
                                <label class="fp-label" style="font-size:12.5px;">Gradient Style:</label>
                                <select id="ctx-box-grad-style" class="fp-select" style="width:165px;" onchange="window._applyFormatPreview();">
                                    <option value="linear_90" ${currentGradStyle==='linear_90'?'selected':''}>Linear (Left-Right)</option>
                                    <option value="linear_180" ${currentGradStyle==='linear_180'?'selected':''}>Linear (Top-Down)</option>
                                    <option value="linear_45" ${currentGradStyle==='linear_45'?'selected':''}>Linear (Diagonal)</option>
                                    <option value="radial" ${currentGradStyle==='radial'?'selected':''}>Radial (Center Out)</option>
                                </select>
                            </div>
                        </div>

                        <!-- Pattern Fill Panel -->
                        <div id="ctx-box-pattern-panel" class="fp-subpanel" style="display:${currentFillType==='pattern'?'flex':'none'};">
                            <div class="fp-row">
                                <label class="fp-label" style="font-size:12.5px;">Pattern Style:</label>
                                <select id="ctx-box-pat-style" class="fp-select" style="width:165px;" onchange="window._applyFormatPreview();">
                                    <option value="dots" ${currentPatStyle==='dots'?'selected':''}>Tiny Dots</option>
                                    <option value="lines_diag" ${currentPatStyle==='lines_diag'?'selected':''}>Diagonal Lines</option>
                                    <option value="crosshatch" ${currentPatStyle==='crosshatch'?'selected':''}>Crosshatch</option>
                                    <option value="checker" ${currentPatStyle==='checker'?'selected':''}>Checkerboard</option>
                                    <option value="lines_v" ${currentPatStyle==='lines_v'?'selected':''}>Vertical Lines</option>
                                    <option value="lines_h" ${currentPatStyle==='lines_h'?'selected':''}>Horizontal Lines</option>
                                    <option value="grid" ${currentPatStyle==='grid'?'selected':''}>Square Grid</option>
                                    <option value="polka" ${currentPatStyle==='polka'?'selected':''}>Polka Dots</option>
                                </select>
                            </div>
                            <div class="fp-row">
                                <label class="fp-label" style="font-size:12px;">Pattern / BG:</label>
                                <div style="display:flex; gap:8px;">
                                    <input type="hidden" id="ctx-box-pat-fg" value="${currentPatFg}">
                                    <div style="background-color:${currentPatFg}; width:34px; height:24px; border:1px solid #ccc; border-radius:4px; cursor:pointer;" onclick="CustomColorPicker.open(this, document.getElementById('ctx-box-pat-fg').value, (c) => { document.getElementById('ctx-box-pat-fg').value = c; this.style.backgroundColor = c; window._applyFormatPreview(); })" title="Pattern Color"></div>
                                    <input type="hidden" id="ctx-box-pat-bg" value="${currentPatBg}">
                                    <div style="background-color:${currentPatBg}; width:34px; height:24px; border:1px solid #ccc; border-radius:4px; cursor:pointer;" onclick="CustomColorPicker.open(this, document.getElementById('ctx-box-pat-bg').value, (c) => { document.getElementById('ctx-box-pat-bg').value = c; this.style.backgroundColor = c; window._applyFormatPreview(); })" title="Background Color"></div>
                                </div>
                            </div>
                            <div class="fp-row fp-row-slider">
                                <label class="fp-label" style="font-size:12px;">Scale:</label>
                                <input type="range" class="fp-slider" id="ctx-box-pat-scale" min="0.2" max="3" step="0.1" value="${currentPatScale}" oninput="document.getElementById('ctx-box-pat-scale-val').innerText = this.value + 'x'; window._applyFormatPreview();">
                                <span id="ctx-box-pat-scale-val" class="fp-readout">${currentPatScale}x</span>
                            </div>
                        </div>

                        <!-- Object Opacity -->
                        <div class="fp-row fp-row-slider">
                            <label class="fp-label">Object Opacity:</label>
                            <input type="range" class="fp-slider" id="ctx-box-opacity" min="0" max="100" step="1" value="${Math.round(currentOpacity * 100)}" oninput="document.getElementById('ctx-box-opacity-val').innerText = this.value + '%'; window._applyFormatPreview && window._applyFormatPreview();">
                            <span id="ctx-box-opacity-val" class="fp-readout">${Math.round(currentOpacity * 100)}%</span>
                        </div>
                        <div class="fp-tip">Note: Object Opacity fades both fill and border. Use "No Fill" to make only the interior transparent.</div>

                        <!-- Border / Stroke Color -->
                        <div class="fp-row-top">
                            <label class="fp-label" style="margin-top:4px;">Border / Stroke Color:</label>
                            <div class="fp-swatch-group">
                                <input type="hidden" id="ctx-box-bc" value="${currentBc}">
                                <div id="ctx-box-bc-preview" class="fp-color-swatch" style="background-color:${currentBc};" onclick="CustomColorPicker.open(this, document.getElementById('ctx-box-bc').value, (c) => { document.getElementById('ctx-box-bc').value = c; document.getElementById('ctx-box-bc').removeAttribute('data-scheme-index'); this.style.backgroundColor = c; window._applyFormatPreview(); })"></div>
                                <div class="fp-scheme-swatches" title="Scheme Colors">
                                    ${colorSchemes[state.currentScheme].map((c, i) => `<div class="fp-scheme-chip" style="background:${c};" onclick="document.getElementById('ctx-box-bc').value='${c}'; document.getElementById('ctx-box-bc').setAttribute('data-scheme-index', '${i}'); document.getElementById('ctx-box-bc-preview').style.backgroundColor = '${c}'; window._applyFormatPreview();"></div>`).join('')}
                                </div>
                            </div>
                        </div>

                        <!-- Border Thickness -->
                        <div class="fp-row fp-row-slider">
                            <label class="fp-label">Border Thickness (px):</label>
                            <div style="display:flex; align-items:center; gap:8px; flex:1; justify-content:flex-end; min-width:0;">
                                <input type="range" class="fp-slider" id="ctx-box-bt-slider" min="0" max="72" step="1" value="${Math.min(72, Math.max(0, currentBt))}" oninput="const n=document.getElementById('ctx-box-bt'); if(n) n.value=this.value;">
                                <div class="fp-spinner">
                                    <input type="text" id="ctx-box-bt" value="${Math.min(72, Math.max(0, currentBt))}" oninput="const raw=parseInt(this.value, 10); if(!isNaN(raw)){ const s=document.getElementById('ctx-box-bt-slider'); if(s) s.value=Math.max(0, Math.min(72, raw)); }" onchange="const v=Math.max(0, Math.min(72, parseInt(this.value, 10)||0)); this.value=v; const s=document.getElementById('ctx-box-bt-slider'); if(s) s.value=v;">
                                    <div class="spin-btns">
                                        <div onclick="const n=document.getElementById('ctx-box-bt'); const v=Math.min(72, parseInt(n.value||0, 10)+1); n.value=v; const s=document.getElementById('ctx-box-bt-slider'); if(s) s.value=v; window._applyFormatPreview && window._applyFormatPreview();"><i class="fas fa-chevron-up"></i></div>
                                        <div onclick="const n=document.getElementById('ctx-box-bt'); const v=Math.max(0, parseInt(n.value||0, 10)-1); n.value=v; const s=document.getElementById('ctx-box-bt-slider'); if(s) s.value=v; window._applyFormatPreview && window._applyFormatPreview();"><i class="fas fa-chevron-down"></i></div>
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div class="fp-tip">Tip: Set thickness to 0 to remove the border (max 72px for thick frame borders).</div>

                        ${dashFieldHtml}

                        <!-- Rounded Corners (NEW) -->
                        <div class="fp-row fp-row-corner">
                            <label class="fp-label">Rounded Corners:</label>
                            <div class="fp-corner-icon" title="Corner Radius"></div>
                            <input type="range" class="fp-slider" id="ctx-box-radius" min="0" max="100" step="1" value="${currentRadius}" oninput="document.getElementById('ctx-box-radius-val').innerText = this.value + 'px'; window._applyFormatPreview && window._applyFormatPreview();">
                            <span id="ctx-box-radius-val" class="fp-readout">${currentRadius}px</span>
                        </div>

                        <!-- Clipart Border Art Card -->
                        <div class="fp-border-art-box">
                            <div>
                                <div class="fp-border-art-title">Clipart Border Art</div>
                                <div class="fp-border-art-sub">Add decorative picture borders to this box</div>
                            </div>
                            <button type="button" class="fp-btn-border-art" onclick="DialogSystem.close(); if(window.BorderArtEngine) window.BorderArtEngine.openForElement(state.selectedEl);">
                                <i class="fas fa-palette"></i> Border Art...
                            </button>
                        </div>
                    </div>

                    <!-- Right Column: 3D Rotation & Depth -->
                    <div class="fp-right-col">
                        <div class="fp-3d-title">
                            <div style="display:flex; align-items:center; gap:8px;">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0;">
                                    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
                                    <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
                                    <line x1="12" y1="22.08" x2="12" y2="12"></line>
                                </svg>
                                <span>3D Rotation &amp; Depth</span>
                            </div>
                            <button type="button" class="fp-btn-reset-3d" onclick="window._reset3DValues && window._reset3DValues();" title="Reset 3D rotation and depth">
                                <i class="fas fa-undo-alt"></i> Reset
                            </button>
                        </div>

                        <div class="fp-row fp-row-slider">
                            <label class="fp-label-3d">Perspective (Depth):</label>
                            <input type="range" class="fp-slider" id="ctx-box-3d-p" min="100" max="2000" step="50" value="${current3dP}" oninput="document.getElementById('ctx-val-3d-p').innerText = this.value + 'px'; window._applyFormatPreview && window._applyFormatPreview();">
                            <span id="ctx-val-3d-p" class="fp-readout">${current3dP}px</span>
                        </div>

                        <div class="fp-row fp-row-slider">
                            <label class="fp-label-3d">X Rotation (Pitch):</label>
                            <input type="range" class="fp-slider" id="ctx-box-3d-rx" min="-180" max="180" step="1" value="${current3dRx}" oninput="document.getElementById('ctx-val-3d-rx').innerText = this.value + '°'; window._applyFormatPreview && window._applyFormatPreview();">
                            <span id="ctx-val-3d-rx" class="fp-readout">${current3dRx}°</span>
                        </div>

                        <div class="fp-row fp-row-slider">
                            <label class="fp-label-3d">Y Rotation (Yaw):</label>
                            <input type="range" class="fp-slider" id="ctx-box-3d-ry" min="-180" max="180" step="1" value="${current3dRy}" oninput="document.getElementById('ctx-val-3d-ry').innerText = this.value + '°'; window._applyFormatPreview && window._applyFormatPreview();">
                            <span id="ctx-val-3d-ry" class="fp-readout">${current3dRy}°</span>
                        </div>

                        <div class="fp-row fp-row-slider">
                            <label class="fp-label-3d">Z Rotation (Roll):</label>
                            <input type="range" class="fp-slider" id="ctx-box-3d-rz" min="-180" max="180" step="1" value="${current3dRz}" oninput="document.getElementById('ctx-val-3d-rz').innerText = this.value + '°'; window._applyFormatPreview && window._applyFormatPreview();">
                            <span id="ctx-val-3d-rz" class="fp-readout">${current3dRz}°</span>
                        </div>

                        ${isTextBox ? `
                        <div class="fp-3d-warning-note">
                            <i class="fas fa-exclamation-triangle"></i>
                            <div><strong>Note:</strong> Applying a 3D effect converts the text box into an image, and you will not be able to edit the text again.</div>
                        </div>
                        ` : ''}

                        <div class="fp-divider"></div>

                        <div class="fp-actions">
                            <button type="button" class="fp-btn-cancel" onclick="DialogSystem.close();">Cancel</button>
                            <button type="button" class="fp-btn-ok" onclick="const cf = document.getElementById('custom-dialog-confirm'); if (cf) cf.click(); else DialogSystem.close();">OK</button>
                        </div>
                    </div>
                </div>
            `;

            window._reset3DValues = () => {
                const rx = document.getElementById('ctx-box-3d-rx');
                const ry = document.getElementById('ctx-box-3d-ry');
                const rz = document.getElementById('ctx-box-3d-rz');
                const p = document.getElementById('ctx-box-3d-p');
                if (rx) rx.value = 0;
                if (ry) ry.value = 0;
                if (rz) rz.value = 0;
                if (p) p.value = 800;

                const valRx = document.getElementById('ctx-val-3d-rx');
                const valRy = document.getElementById('ctx-val-3d-ry');
                const valRz = document.getElementById('ctx-val-3d-rz');
                const valP = document.getElementById('ctx-val-3d-p');
                if (valRx) valRx.innerText = '0°';
                if (valRy) valRy.innerText = '0°';
                if (valRz) valRz.innerText = '0°';
                if (valP) valP.innerText = '800px';

                if (typeof window._applyFormatPreview === 'function') {
                    window._applyFormatPreview();
                }
            };

            window._applyFormatPreview = () => {
                if (!document.getElementById('ctx-box-fill-type')) return;
                const fillType = document.getElementById('ctx-box-fill-type').value;
                const bgInput = document.getElementById('ctx-box-bg');
                const bcInput = document.getElementById('ctx-box-bc');
                const bg = bgInput ? bgInput.value : '#ffffff';
                const bc = bcInput ? bcInput.value : '#000000';
                const btInput = document.getElementById('ctx-box-bt');
                const bt = btInput ? Math.max(0, Math.min(72, parseInt(btInput.value, 10) || 0)) : 0;
                
                const schemeFill = bgInput ? bgInput.getAttribute('data-scheme-index') : null;
                if (schemeFill !== null && fillType === 'solid') state.selectedEl.setAttribute('data-scheme-fill', schemeFill);
                else state.selectedEl.removeAttribute('data-scheme-fill');
                
                const schemeStroke = bcInput ? bcInput.getAttribute('data-scheme-index') : null;
                if (schemeStroke !== null) state.selectedEl.setAttribute('data-scheme-stroke', schemeStroke);
                else state.selectedEl.removeAttribute('data-scheme-stroke');
                
                const gradPreset = document.getElementById('ctx-box-grad-preset') ? document.getElementById('ctx-box-grad-preset').value : 'custom';
                const gradC1 = document.getElementById('ctx-box-grad-1') ? document.getElementById('ctx-box-grad-1').value : '#ff0000';
                const gradC2 = document.getElementById('ctx-box-grad-2') ? document.getElementById('ctx-box-grad-2').value : '#0000ff';
                const gradStyle = document.getElementById('ctx-box-grad-style') ? document.getElementById('ctx-box-grad-style').value : 'linear_90';
                
                const patStyle = document.getElementById('ctx-box-pat-style') ? document.getElementById('ctx-box-pat-style').value : 'dots';
                const patFg = document.getElementById('ctx-box-pat-fg') ? document.getElementById('ctx-box-pat-fg').value : '#ff0000';
                const patBg = document.getElementById('ctx-box-pat-bg') ? document.getElementById('ctx-box-pat-bg').value : '#0000ff';
                const patScale = document.getElementById('ctx-box-pat-scale') ? parseFloat(document.getElementById('ctx-box-pat-scale').value) : 1.0;
                
                const val3dRx = document.getElementById('ctx-box-3d-rx') ? parseFloat(document.getElementById('ctx-box-3d-rx').value) || 0 : 0;
                const val3dRy = document.getElementById('ctx-box-3d-ry') ? parseFloat(document.getElementById('ctx-box-3d-ry').value) || 0 : 0;
                const val3dRz = document.getElementById('ctx-box-3d-rz') ? parseFloat(document.getElementById('ctx-box-3d-rz').value) || 0 : 0;
                const val3dP = document.getElementById('ctx-box-3d-p') ? parseFloat(document.getElementById('ctx-box-3d-p').value) || 800 : 800;
                
                const opacityVal = document.getElementById('ctx-box-opacity') ? parseFloat(document.getElementById('ctx-box-opacity').value) / 100 : 1.0;
                const radiusVal = document.getElementById('ctx-box-radius') ? (parseInt(document.getElementById('ctx-box-radius').value) || 0) : 0;
                
                const has3D = (val3dRx !== 0 || val3dRy !== 0 || val3dRz !== 0);
                const transform3DStr = has3D
                    ? `perspective(${val3dP}px) rotateX(${val3dRx}deg) rotateY(${val3dRy}deg) rotateZ(${val3dRz}deg)`
                    : 'none';
                
                // Define Presets
                const presets = {
                    gold: [{o:0, c:"#bf953f"}, {o:25, c:"#fcf6ba"}, {o:50, c:"#b38728"}, {o:75, c:"#fbf5b7"}, {o:100, c:"#aa771c"}],
                    silver: [{o:0, c:"#e0e0e0"}, {o:25, c:"#f8f8f8"}, {o:50, c:"#b0b0b0"}, {o:75, c:"#f0f0f0"}, {o:100, c:"#909090"}],
                    chrome: [{o:0, c:"#d1d5da"}, {o:48, c:"#ffffff"}, {o:50, c:"#8b939c"}, {o:100, c:"#d1d5da"}],
                    bronze: [{o:0, c:"#cd7f32"}, {o:50, c:"#e6b080"}, {o:100, c:"#b3621b"}],
                    sunset: [{o:0, c:"#ff5e62"}, {o:100, c:"#ff9966"}],
                    ocean: [{o:0, c:"#2E3192"}, {o:100, c:"#1BFFFF"}],
                    custom: [{o:0, c:gradC1}, {o:100, c:gradC2}]
                };
                
                const stops = presets[gradPreset] || presets.custom;

                if (isShape && svgOuter) {
                    const svgRoot = svgOuter.closest('svg');
                    
                    // Cleanup old gradients
                    const oldDefs = svgRoot.querySelector('defs');
                    if (oldDefs) oldDefs.remove();

                    const cleanChildren = (attr) => {
                        svgOuter.querySelectorAll('*').forEach(child => {
                            if (child.getAttribute('data-shape-overlay') === 'shade') return;
                            if (child.getAttribute(attr) !== 'none') child.removeAttribute(attr);
                        });
                    };

                    if (fillType === 'none') {
                        svgOuter.setAttribute('fill', 'none');
                        cleanChildren('fill');
                    } else if (fillType === 'solid') {
                        svgOuter.setAttribute('fill', bg);
                        cleanChildren('fill');
                        svgOuter.querySelectorAll('[fill="transparent"]').forEach(child => {
                            if (child.getAttribute('data-shape-overlay') !== 'shade') child.removeAttribute('fill');
                        });
                    } else if (fillType === 'gradient') {
                        const gradId = 'grad-' + Math.random().toString(36).substr(2, 9);
                        let defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
                        
                        const isRadial = gradStyle === 'radial';
                        let gradEl = document.createElementNS('http://www.w3.org/2000/svg', isRadial ? 'radialGradient' : 'linearGradient');
                        gradEl.setAttribute('id', gradId);
                        
                        if (!isRadial) {
                            if (gradStyle === 'linear_90') { gradEl.setAttribute('x1', '0%'); gradEl.setAttribute('y1', '0%'); gradEl.setAttribute('x2', '100%'); gradEl.setAttribute('y2', '0%'); }
                            else if (gradStyle === 'linear_180') { gradEl.setAttribute('x1', '0%'); gradEl.setAttribute('y1', '0%'); gradEl.setAttribute('x2', '0%'); gradEl.setAttribute('y2', '100%'); }
                            else if (gradStyle === 'linear_45') { gradEl.setAttribute('x1', '0%'); gradEl.setAttribute('y1', '0%'); gradEl.setAttribute('x2', '100%'); gradEl.setAttribute('y2', '100%'); }
                        }
                        
                        stops.forEach(s => {
                            let stopEl = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
                            stopEl.setAttribute('offset', s.o + '%');
                            stopEl.setAttribute('stop-color', s.c);
                            gradEl.appendChild(stopEl);
                        });
                        
                        defs.appendChild(gradEl);
                        svgRoot.insertBefore(defs, svgRoot.firstChild);
                        
                        svgOuter.setAttribute('fill', `url(#${gradId})`);
                        cleanChildren('fill');
                        svgOuter.querySelectorAll('[fill="transparent"]').forEach(child => {
                            if (child.getAttribute('data-shape-overlay') !== 'shade') child.removeAttribute('fill');
                        });
                    } else if (fillType === 'pattern') {
                        const patId = 'pat-' + Math.random().toString(36).substr(2, 9);
                        let defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
                        let patEl = document.createElementNS('http://www.w3.org/2000/svg', 'pattern');
                        patEl.setAttribute('id', patId);
                        patEl.setAttribute('patternUnits', 'userSpaceOnUse');
                        patEl.setAttribute('patternTransform', `scale(${patScale})`);
                        
                        let bgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
                        bgRect.setAttribute('width', '100%');
                        bgRect.setAttribute('height', '100%');
                        bgRect.setAttribute('fill', patBg);
                        patEl.appendChild(bgRect);

                        if (patStyle === 'dots') {
                            patEl.setAttribute('width', '10');
                            patEl.setAttribute('height', '10');
                            let circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
                            circle.setAttribute('cx', '5'); circle.setAttribute('cy', '5');
                            circle.setAttribute('r', '2'); circle.setAttribute('fill', patFg);
                            patEl.appendChild(circle);
                        } else if (patStyle === 'lines_diag') {
                            patEl.setAttribute('width', '10');
                            patEl.setAttribute('height', '10');
                            let path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                            path.setAttribute('d', 'M-1,1 l2,-2 M0,10 l10,-10 M9,11 l2,-2');
                            path.setAttribute('stroke', patFg); path.setAttribute('stroke-width', '2');
                            patEl.appendChild(path);
                        } else if (patStyle === 'crosshatch') {
                            patEl.setAttribute('width', '10');
                            patEl.setAttribute('height', '10');
                            let path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                            path.setAttribute('d', 'M0,0 l10,10 M10,0 l-10,10');
                            path.setAttribute('stroke', patFg); path.setAttribute('stroke-width', '1');
                            patEl.appendChild(path);
                        } else if (patStyle === 'checker') {
                            patEl.setAttribute('width', '20');
                            patEl.setAttribute('height', '20');
                            let r1 = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
                            r1.setAttribute('width', '10'); r1.setAttribute('height', '10'); r1.setAttribute('fill', patFg);
                            let r2 = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
                            r2.setAttribute('x', '10'); r2.setAttribute('y', '10');
                            r2.setAttribute('width', '10'); r2.setAttribute('height', '10'); r2.setAttribute('fill', patFg);
                            patEl.appendChild(r1); patEl.appendChild(r2);
                        } else if (patStyle === 'lines_v') {
                            patEl.setAttribute('width', '10');
                            patEl.setAttribute('height', '10');
                            let path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                            path.setAttribute('d', 'M5,0 l0,10');
                            path.setAttribute('stroke', patFg); path.setAttribute('stroke-width', '2');
                            patEl.appendChild(path);
                        } else if (patStyle === 'lines_h') {
                            patEl.setAttribute('width', '10');
                            patEl.setAttribute('height', '10');
                            let path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                            path.setAttribute('d', 'M0,5 l10,0');
                            path.setAttribute('stroke', patFg); path.setAttribute('stroke-width', '2');
                            patEl.appendChild(path);
                        } else if (patStyle === 'grid') {
                            patEl.setAttribute('width', '20');
                            patEl.setAttribute('height', '20');
                            let path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                            path.setAttribute('d', 'M20,0 l0,20 l-20,0');
                            path.setAttribute('fill', 'none');
                            path.setAttribute('stroke', patFg); path.setAttribute('stroke-width', '1');
                            patEl.appendChild(path);
                        } else if (patStyle === 'polka') {
                            patEl.setAttribute('width', '20');
                            patEl.setAttribute('height', '20');
                            let circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
                            circle.setAttribute('cx', '10'); circle.setAttribute('cy', '10');
                            circle.setAttribute('r', '6'); circle.setAttribute('fill', patFg);
                            patEl.appendChild(circle);
                        }

                        defs.appendChild(patEl);
                        svgRoot.insertBefore(defs, svgRoot.firstChild);
                        
                        svgOuter.setAttribute('fill', `url(#${patId})`);
                        cleanChildren('fill');
                        svgOuter.querySelectorAll('[fill="transparent"]').forEach(child => {
                            if (child.getAttribute('data-shape-overlay') !== 'shade') child.removeAttribute('fill');
                        });
                    }
                    
                    if (bt <= 0) {
                        svgOuter.setAttribute('stroke', 'none');
                        svgOuter.setAttribute('stroke-width', '0');
                        svgOuter.removeAttribute('stroke-dasharray');
                    } else {
                        svgOuter.setAttribute('stroke', bc);
                        svgOuter.setAttribute('stroke-width', bt);
                    }
                    cleanChildren('stroke');
                    
                    svgOuter.style.transform = ''; // Clear legacy transform from SVG
                    
                    svgOuter.querySelectorAll('[stroke-width]').forEach(child => {
                        if (child !== svgOuter && child.getAttribute('data-shape-overlay') !== 'shade') child.removeAttribute('stroke-width');
                    });

                    const dashSel = document.getElementById('ctx-box-dash');
                    if (dashSel && window.AutoShapes && typeof window.AutoShapes.setShapeDash === 'function') {
                        if (bt > 0) {
                            window.AutoShapes.setShapeDash(state.selectedEl, dashSel.value);
                        } else {
                            state.selectedEl.setAttribute('data-shape-dash', dashSel.value || 'solid');
                        }
                    }
                    if (typeof window.updateShapeControlOverlay === 'function') {
                        window.updateShapeControlOverlay(null, state.selectedEl);
                    }

                    if (content) {
                        content.style.background = 'transparent';
                        content.style.border = 'none';
                    }
                } else if (content) {
                    // Standard HTML Text Box / Image Container Formatting
                    if (fillType === 'none') {
                        content.style.background = 'transparent';
                    } else if (fillType === 'solid') {
                        content.style.background = bg;
                    } else if (fillType === 'gradient') {
                        const cssStops = stops.map(s => `${s.c} ${s.o}%`).join(', ');
                        if (gradStyle === 'radial') {
                            content.style.background = `radial-gradient(circle, ${cssStops})`;
                        } else {
                            let angle = '90deg';
                            if (gradStyle === 'linear_180') angle = '180deg';
                            if (gradStyle === 'linear_45') angle = '135deg';
                            content.style.background = `linear-gradient(${angle}, ${cssStops})`;
                        }
                    } else if (fillType === 'pattern') {
                        content.style.backgroundColor = patBg;
                        if (patStyle === 'dots') {
                            content.style.backgroundImage = `radial-gradient(${patFg} 20%, transparent 20%)`;
                            content.style.backgroundSize = `${10 * patScale}px ${10 * patScale}px`;
                        } else if (patStyle === 'lines_diag') {
                            content.style.backgroundImage = `repeating-linear-gradient(45deg, ${patFg} 0, ${patFg} ${2 * patScale}px, transparent ${2 * patScale}px, transparent ${10 * patScale}px)`;
                            content.style.backgroundSize = 'auto';
                        } else if (patStyle === 'crosshatch') {
                            content.style.backgroundImage = `repeating-linear-gradient(45deg, ${patFg} 0, ${patFg} ${1 * patScale}px, transparent ${1 * patScale}px, transparent ${10 * patScale}px), repeating-linear-gradient(-45deg, ${patFg} 0, ${patFg} ${1 * patScale}px, transparent ${1 * patScale}px, transparent ${10 * patScale}px)`;
                            content.style.backgroundSize = 'auto';
                        } else if (patStyle === 'checker') {
                            content.style.backgroundImage = `conic-gradient(${patFg} 90deg, transparent 90deg 180deg, ${patFg} 180deg 270deg, transparent 270deg)`;
                            content.style.backgroundSize = `${20 * patScale}px ${20 * patScale}px`;
                        } else if (patStyle === 'lines_v') {
                            content.style.backgroundImage = `repeating-linear-gradient(90deg, ${patFg} 0, ${patFg} ${2 * patScale}px, transparent ${2 * patScale}px, transparent ${10 * patScale}px)`;
                            content.style.backgroundSize = 'auto';
                        } else if (patStyle === 'lines_h') {
                            content.style.backgroundImage = `repeating-linear-gradient(0deg, ${patFg} 0, ${patFg} ${2 * patScale}px, transparent ${2 * patScale}px, transparent ${10 * patScale}px)`;
                            content.style.backgroundSize = 'auto';
                        } else if (patStyle === 'grid') {
                            content.style.backgroundImage = `repeating-linear-gradient(0deg, ${patFg} 0, ${patFg} ${1 * patScale}px, transparent ${1 * patScale}px, transparent ${20 * patScale}px), repeating-linear-gradient(90deg, ${patFg} 0, ${patFg} ${1 * patScale}px, transparent ${1 * patScale}px, transparent ${20 * patScale}px)`;
                            content.style.backgroundSize = 'auto';
                        } else if (patStyle === 'polka') {
                            content.style.backgroundImage = `radial-gradient(${patFg} 30%, transparent 30%)`;
                            content.style.backgroundSize = `${20 * patScale}px ${20 * patScale}px`;
                        }
                    }
                    content.style.boxSizing = 'border-box';
                    content.style.border = bt > 0 ? `${bt}px solid ${bc}` : 'none';
                }

                const currentImg = state.selectedEl ? state.selectedEl.querySelector('img') : null;
                // Rounded Corners Handling (skip CSS borderRadius/overflow clipping on parametric data-shape-id SVG elements)
                if (hasShapeId) {
                    if ((autoShapeId === 'rounded-rect' || autoShapeId === 'callout-rounded') && window.AutoShapes) {
                        const elW = parseFloat(state.selectedEl.style.width) || state.selectedEl.offsetWidth || 100;
                        const elH = parseFloat(state.selectedEl.style.height) || state.selectedEl.offsetHeight || 100;
                        const maxR = Math.max(1, autoShapeId === 'callout-rounded' ? Math.min(elW, elH) * 0.42 : Math.min(elW, elH) / 2);
                        const adjs = window.AutoShapes.getAdjusts(state.selectedEl);
                        if (adjs.length > 0) {
                            adjs[0] = Math.max(0, Math.min(1, radiusVal / maxR));
                            window.AutoShapes.setAdjusts(state.selectedEl, adjs);
                            window.AutoShapes.refresh(state.selectedEl);
                            if (typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
                        }
                    }
                } else {
                    const radiusStr = radiusVal > 0 ? `${radiusVal}px` : '';
                    if (content) {
                        content.style.borderRadius = radiusStr;
                        if (radiusVal > 0 && !currentImg) {
                            content.style.overflow = 'hidden';
                        } else {
                            content.style.overflow = 'visible';
                            if (currentImg) {
                                content.style.clipPath = '';
                                content.style.webkitClipPath = '';
                                state.selectedEl.style.overflow = 'visible';
                            }
                        }
                    }

                    if (currentImg) {
                        if (radiusVal > 0) {
                            const clip = `inset(0 round ${radiusVal}px)`;
                            currentImg.style.clipPath = clip;
                            currentImg.style.webkitClipPath = clip;
                            currentImg.style.borderRadius = `${radiusVal}px`;
                            currentImg.setAttribute('data-rounded-corners', `${radiusVal}px`);
                            state.selectedEl.setAttribute('data-rounded-corners', `${radiusVal}px`);
                        } else {
                            currentImg.style.clipPath = 'none';
                            currentImg.style.webkitClipPath = 'none';
                            currentImg.style.borderRadius = '';
                            currentImg.removeAttribute('data-rounded-corners');
                            state.selectedEl.removeAttribute('data-rounded-corners');
                        }
                    } else {
                        if (radiusVal > 0) {
                            state.selectedEl.setAttribute('data-rounded-corners', `${radiusVal}px`);
                        } else {
                            state.selectedEl.removeAttribute('data-rounded-corners');
                        }
                    }

                    if (isShape && svgOuter && svgOuter.tagName && svgOuter.tagName.toLowerCase() === 'rect') {
                        if (radiusVal > 0) {
                            svgOuter.setAttribute('rx', radiusVal);
                            svgOuter.setAttribute('ry', radiusVal);
                        } else {
                            svgOuter.removeAttribute('rx');
                            svgOuter.removeAttribute('ry');
                        }
                    }
                }
                
                // Universal 3D Formatting
                if (content) {
                    if (has3D) {
                        content.setAttribute('data-3d-rx', val3dRx);
                        content.setAttribute('data-3d-ry', val3dRy);
                        content.setAttribute('data-3d-rz', val3dRz);
                        content.setAttribute('data-3d-p', val3dP);
                        content.style.transform = transform3DStr;
                        content.style.transformOrigin = 'center';
                        content.style.transformStyle = 'preserve-3d';
                        content.style.backfaceVisibility = 'hidden'; 
                    } else {
                        content.removeAttribute('data-3d-rx');
                        content.removeAttribute('data-3d-ry');
                        content.removeAttribute('data-3d-rz');
                        content.removeAttribute('data-3d-p');
                        content.style.transform = 'none';
                        content.style.transformOrigin = '';
                        content.style.transformStyle = '';
                        content.style.backfaceVisibility = '';
                    }
                    content.style.opacity = opacityVal;
                    
                    // Save formatting state for next open
                    const formatConfig = {
                        gradPreset, gradC1, gradC2, gradStyle,
                        patStyle, patFg, patBg, patScale,
                        opacity: opacityVal,
                        borderRadius: radiusVal
                    };
                    content.setAttribute('data-format-config', encodeURIComponent(JSON.stringify(formatConfig)));
                }
            };
            
            DialogSystem.show('Format Properties', form, () => {
                window._applyFormatPreview();
                
                const rx = parseFloat(content.getAttribute('data-3d-rx')) || 0;
                const ry = parseFloat(content.getAttribute('data-3d-ry')) || 0;
                const rz = parseFloat(content.getAttribute('data-3d-rz')) || 0;
                const has3D = (rx !== 0 || ry !== 0 || rz !== 0);
                
                window._dialogCancelHook = null;
                
                if (typeof updateThumbnails === 'function') updateThumbnails();

                if (has3D && typeof ContextMenuActions !== 'undefined' && ContextMenuActions.flattenToImage) {
                    setTimeout(() => {
                        ContextMenuActions.flattenToImage();
                    }, 50);
                } else {
                    if (typeof pushHistory === 'function') pushHistory();
                }
            });

            // Mark modal for customized wide landscape styling
            const dlgBox = document.getElementById('custom-dialog-box');
            if (dlgBox) {
                dlgBox.classList.add('format-properties-modal');
            }
            
            // Attach live preview listeners
            setTimeout(() => {
                const dlg = document.getElementById('custom-dialog-box');
                if (!dlg) return;
                dlg.querySelectorAll('select, input').forEach(el => {
                    el.addEventListener('input', window._applyFormatPreview);
                    el.addEventListener('change', window._applyFormatPreview);
                });
            }, 50);
        };
    }
    
    console.log("✅ Smart Formatting Router & Ribbon Fix loaded successfully.");
})();


// --- MIGRATED SHAPE EDIT POINTS LOGIC ---
window.toggleShapeEditPoints = function(el) {
    el = el || state.selectedEl;
    if(!el) return;
    if (window.isCompositeSvgElement && window.isCompositeSvgElement(el)) {
        if (state.shapeEditMode && typeof window.exitShapeEditMode === 'function') {
            window.exitShapeEditMode();
        }
        return;
    }
    if(state.shapeEditMode) {
        window.exitShapeEditMode();
        return;
    }
    
    // Check if it's a shape
    const dataType = el.getAttribute('data-type');
    let type = null;
    let contentDiv = el.querySelector('.element-content > div:not(.shape-text)') || el.querySelector('.element-content');
    let svgPolygon = el.querySelector('svg polygon');
    let points = [];
    
    let svgViewBox = { x: 0, y: 0, w: 100, h: 100 };
    if(dataType === 'shape' && contentDiv && contentDiv.style.clipPath && contentDiv.style.clipPath.includes('polygon')) {
        type = 'clip-path';
        // Parse clip-path polygon(x% y%, x% y%, ...)
        const match = contentDiv.style.clipPath.match(/polygon\(([^)]+)\)/);
        if(match) {
            const pts = match[1].split(',').map(s => s.trim());
            pts.forEach(p => {
                const parts = p.split(' ');
                if(parts.length >= 2) {
                    points.push({
                        x: parseFloat(parts[0]),
                        y: parseFloat(parts[1])
                    });
                }
            });
        }
    } else if(svgPolygon) {
        type = 'svg-polygon';
        const svgParent = svgPolygon.closest('svg');
        const vbAttr = svgParent ? (svgParent.getAttribute('viewBox') || '').trim() : '';
        if (vbAttr) {
            const vbParts = vbAttr.split(/[\s,]+/).map(Number);
            if (vbParts.length === 4 && vbParts.every(Number.isFinite) && vbParts[2] > 0 && vbParts[3] > 0) {
                svgViewBox = { x: vbParts[0], y: vbParts[1], w: vbParts[2], h: vbParts[3] };
            }
        }
        // Parse points="x,y x,y"
        const ptsAttr = svgPolygon.getAttribute('points');
        if(ptsAttr) {
            const pts = ptsAttr.trim().split(/[\s,]+/);
            for(let i=0; i<pts.length; i+=2) {
                if(i+1 < pts.length) {
                    points.push({
                        x: parseFloat(pts[i]),
                        y: parseFloat(pts[i+1])
                    });
                }
            }
        }
    } else if(dataType === 'shape' && contentDiv && (!contentDiv.style.clipPath || contentDiv.style.clipPath.includes('inset'))) {
        type = 'clip-path';
        contentDiv.style.clipPath = 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)';
        points = [
            {x: 0, y: 0},
            {x: 100, y: 0},
            {x: 100, y: 100},
            {x: 0, y: 100}
        ];
    } else {
        return; // Not a supported shape
    }
    
    if(points.length === 0) return;
    
    state.shapeEditMode = true;
    el.classList.add('editing-shape');
    document.getElementById('status-msg').innerText = "Shape Edit Mode: Drag points to modify shape.";
    
    window._shapeEditContext = { el, type, points, contentDiv, svgPolygon, svgViewBox };
    window.renderShapeEditHandles();
}

window.renderShapeEditHandles = function() {
    if(!state.shapeEditMode || !window._shapeEditContext) return;
    const { el, points, type, svgViewBox } = window._shapeEditContext;
    if (window.isCompositeSvgElement && window.isCompositeSvgElement(el)) return;
    
    // Remove existing handles
    el.querySelectorAll('.shape-edit-handle').forEach(h => h.remove());
    const vb = svgViewBox || { x: 0, y: 0, w: 100, h: 100 };
    
    points.forEach((pt, index) => {
        const handle = document.createElement('div');
        handle.className = 'shape-edit-handle';
        handle.dataset.index = index;
        
        if(type === 'clip-path') {
            handle.style.left = pt.x + '%';
            handle.style.top = pt.y + '%';
        } else if(type === 'svg-polygon') {
            handle.style.left = (((pt.x - vb.x) / vb.w) * 100) + '%';
            handle.style.top = (((pt.y - vb.y) / vb.h) * 100) + '%';
        }
        el.appendChild(handle);
    });
}
