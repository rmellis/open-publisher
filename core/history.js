const _snapshotKeyCache = (typeof WeakMap === 'function') ? new WeakMap() : null;

function getCanonicalSnapshotKey(snapshot) {
    if (!snapshot) return '';
    return JSON.stringify(snapshot, (key, value) => {
        if (key === 'thumb' || key === '_thumbCache') return undefined;
        return value;
    });
}

function getSnapshotKey(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return getCanonicalSnapshotKey(snapshot);
    if (_snapshotKeyCache && _snapshotKeyCache.has(snapshot)) {
        return _snapshotKeyCache.get(snapshot);
    }
    const key = getCanonicalSnapshotKey(snapshot);
    if (_snapshotKeyCache) {
        _snapshotKeyCache.set(snapshot, key);
    }
    return key;
}

function updateUndoRedoButtonStates() {
    if (typeof document === 'undefined' || typeof state === 'undefined') return;
    const canUndo = Array.isArray(state.history) && state.historyIndex > 0;
    const canRedo = Array.isArray(state.history) && state.historyIndex < state.history.length - 1;
    document.querySelectorAll('#undo-btn, .undo-redo-btn[onclick*="undo()"]').forEach(btn => {
        btn.classList.toggle('op-btn-disabled', !canUndo);
        btn.setAttribute('aria-disabled', String(!canUndo));
    });
    document.querySelectorAll('#redo-btn, .undo-redo-btn[onclick*="redo()"]').forEach(btn => {
        btn.classList.toggle('op-btn-disabled', !canRedo);
        btn.setAttribute('aria-disabled', String(!canRedo));
    });
}

function pushHistory() {
    if (typeof window !== 'undefined' && window._isRestoringHistory === true) {
        return;
    }

    state.pages[state.currentPageIndex] = serializeCurrentPage();

    const snapshot = JSON.parse(JSON.stringify({
        pages: state.pages,
        idx: state.currentPageIndex,
        isSpreadMode: state.isSpreadMode,
        coverPageAlone: state.coverPageAlone !== false,
        hasMasterPage: !!state.hasMasterPage,
        headersVisible: !!state.headersVisible,
        showHeaderFooterOnFirstPage: state.showHeaderFooterOnFirstPage !== false,
        pageNumberFormat: state.pageNumberFormat || 'page-n-of-total',
        fontScheme: state.fontScheme ? state.fontScheme : null,
        watermark: state.watermark ? state.watermark : null
    }));

    const nextKey = getSnapshotKey(snapshot);
    const headSnap = (Array.isArray(state.history) && state.historyIndex >= 0 && state.history[state.historyIndex])
        ? state.history[state.historyIndex]
        : null;
    if (headSnap && getSnapshotKey(headSnap) === nextKey) {
        return;
    }

    if (state.historyIndex < state.history.length - 1) {
        state.history = state.history.slice(0, state.historyIndex + 1);
    }

    state.history.push(snapshot);
    state.historyIndex++;
    updateUndoRedoButtonStates();

    if (typeof generateThumbnail === 'function') {
        generateThumbnail(state.currentPageIndex);
    }
}

function undo() {
    if (typeof window !== 'undefined') {
        if (typeof window.hasPendingHistory === 'function' && window.hasPendingHistory() && typeof window.flushHistory === 'function') {
            window.flushHistory();
        }
        if (typeof window.cancelPendingHistory === 'function') {
            window.cancelPendingHistory();
        }
        window._opUndoRedoGeneration = (window._opUndoRedoGeneration || 0) + 1;
    }
    if (state.historyIndex > 0) {
        state.historyIndex--;
        restoreSnapshot(state.history[state.historyIndex]);
    } else {
        updateUndoRedoButtonStates();
    }
}

function redo() {
    if (typeof window !== 'undefined') {
        if (typeof window.cancelPendingHistory === 'function') {
            window.cancelPendingHistory();
        }
        window._opUndoRedoGeneration = (window._opUndoRedoGeneration || 0) + 1;
    }
    if (state.historyIndex < state.history.length - 1) {
        state.historyIndex++;
        restoreSnapshot(state.history[state.historyIndex]);
    } else {
        updateUndoRedoButtonStates();
    }
}

function restoreSnapshot(snap) {
    if (typeof window !== 'undefined' && typeof window.cancelPendingHistory === 'function') {
        window.cancelPendingHistory();
    }
    if (typeof window !== 'undefined') {
        window._isRestoringHistory = true;
    }
    try {
        state.pages = JSON.parse(JSON.stringify(snap.pages));
        if (!window._orientedPagesRegistry) window._orientedPagesRegistry = new Set();
        state.pages.forEach(p => {
            if (!p.id) p.id = Date.now() + Math.random();
            if (!p.orientation) {
                p.orientation = parseFloat(p.width) >= parseFloat(p.height) ? 'landscape' : 'portrait';
            }
            window._orientedPagesRegistry.add(p.id);
        });
        state.currentPageIndex = snap.idx;

        // Restore Spread Mode & Cover Page Alone state (default safely for older snapshots)
        state.isSpreadMode = snap.isSpreadMode || false;
        state.coverPageAlone = (typeof snap.coverPageAlone === 'boolean') ? snap.coverPageAlone : true;
        const btn = document.getElementById('spread-mode-btn');
        if (btn) btn.classList.toggle('active', state.isSpreadMode);
        if (typeof window.syncSpreadRibbonUI === 'function') window.syncSpreadRibbonUI();

        // Restore Master Page & Header/Footer visibility state
        if (typeof snap.hasMasterPage === 'boolean') {
            state.hasMasterPage = snap.hasMasterPage;
        } else {
            state.hasMasterPage = state.pages.length > 0 && !!(state.pages[0] && state.pages[0].id && String(state.pages[0].id).includes('master'));
        }

        if (typeof snap.headersVisible === 'boolean') {
            state.headersVisible = snap.headersVisible;
        } else {
            state.headersVisible = false;
        }

        state.showHeaderFooterOnFirstPage = (typeof snap.showHeaderFooterOnFirstPage === 'boolean') ? snap.showHeaderFooterOnFirstPage : true;
        state.pageNumberFormat = snap.pageNumberFormat || 'page-n-of-total';
        state.fontScheme = (snap.fontScheme && snap.fontScheme.bodyFont) ? JSON.parse(JSON.stringify(snap.fontScheme)) : null;

        if (typeof toggleHeaderFooter === 'function') {
            toggleHeaderFooter(state.headersVisible, true);
        }

        if (snap.watermark) {
            state.watermark = JSON.parse(JSON.stringify(snap.watermark));
        } else {
            delete state.watermark;
        }

        renderPage(state.pages[state.currentPageIndex]);
        if (window.DimensionControlService && typeof window.DimensionControlService.sync === 'function') {
            window.DimensionControlService.sync((typeof state !== 'undefined' && state.selectedEl) ? state.selectedEl : null, true);
        }
        if (window.MasterHeaderFooterEngine) {
            if (typeof window.MasterHeaderFooterEngine.syncFontSchemeRibbonUI === 'function') window.MasterHeaderFooterEngine.syncFontSchemeRibbonUI();
            if (typeof window.MasterHeaderFooterEngine.syncHeaderFooterRibbonState === 'function') window.MasterHeaderFooterEngine.syncHeaderFooterRibbonState();
            if (typeof window.MasterHeaderFooterEngine.syncDefaultToolbarLabels === 'function') window.MasterHeaderFooterEngine.syncDefaultToolbarLabels();
        }
        if (typeof updateSidebar === 'function') updateSidebar();
        if (typeof window.TextSelectionKeeper !== 'undefined' && window.TextSelectionKeeper && typeof window.TextSelectionKeeper.clear === 'function') {
            window.TextSelectionKeeper.clear();
        }
        if (typeof window.clearGranularTextHistory === 'function') {
            window.clearGranularTextHistory();
        }
        if (typeof window.syncLastSavedHistory === 'function') window.syncLastSavedHistory();
        updateUndoRedoButtonStates();
        setTimeout(() => { if (typeof generateAllThumbnails === 'function') generateAllThumbnails(); }, 300);
    } finally {
        if (typeof window !== 'undefined') {
            if (typeof window.cancelPendingHistory === 'function') {
                window.cancelPendingHistory();
            }
            window._isRestoringHistory = false;
        }
    }
}

window.undo = undo;
window.redo = redo;
window.getCanonicalSnapshotKey = getCanonicalSnapshotKey;

function serializeElementNode(el, offsetX = 0) {
    if (!el || !el.style) return null;
    if (el.getAttribute('data-is-theme') === 'true' || el.getAttribute('data-spread-chrome') === 'true' || el.querySelector('.op-theme-container') || el.classList.contains('op-theme-container')) {
        return null;
    }
    if (el.innerHTML && el.innerHTML.includes('spread-fold-line')) {
        return null;
    }
    if (!el.id) {
        el.id = 'pub-el-' + Math.random().toString(36).substr(2, 9);
    }
    let elUid = el.getAttribute('data-el-uid');
    if (!elUid) {
        elUid = 'uid-' + el.id.replace(/^pub-el-/, '') + '-' + Math.random().toString(36).substr(2, 4);
        el.setAttribute('data-el-uid', elUid);
    }
    const rawLeft = parseFloat(el.style.left);
    const computedLeft = (!Number.isNaN(rawLeft) && offsetX)
        ? ((rawLeft - offsetX) + 'px')
        : el.style.left;
    const data = {
        id: el.id,
        uid: elUid,
        left: computedLeft,
        top: el.style.top,
        width: el.style.width,
        height: el.style.height,
        transform: el.style.transform,
        zIndex: el.style.zIndex,
        overflow: el.style.overflow,
        type: el.getAttribute('data-type') || 'box',
        innerHTML: '',
        imgSrc: '',
        clipPath: '',
        bg: '',
        cropMode: el.classList.contains('cropping'),
        imgStyle: {},
        scaleX: el.getAttribute('data-scaleX') || "1",
        scaleY: el.getAttribute('data-scaleY') || "1",
        shrinkOverflow: el.getAttribute('data-shrink-overflow') === 'true',
        growFit: el.getAttribute('data-grow-fit') === 'true',
        arrowStyle: el.getAttribute('data-arrow-style') || null,
        arrowHead: el.getAttribute('data-arrow-head') || null,
        arrowStrokeWidth: el.getAttribute('data-arrow-stroke-width') || null,
        textboxStyle: el.getAttribute('data-textbox-style') || null,
        chartConfig: el.getAttribute('data-chart-config') || null,
        isBorder: el.getAttribute('data-is-border') === 'true' || el.id === 'native-border-art-border' || el.id === 'native-blueprint-border',
        isLocked: el.getAttribute('data-locked') === 'true',
        pictureFrame: el.getAttribute('data-picture-frame') || null,
        frameOrigW: el.getAttribute('data-frame-orig-w') || null,
        frameOrigH: el.getAttribute('data-frame-orig-h') || null,
        frameOrigX: el.getAttribute('data-frame-orig-x') || null,
        frameOrigY: el.getAttribute('data-frame-orig-y') || null
    };

    const content = el.querySelector('.element-content');

    // Extract all filter, styling, and configuration attributes from el
    const filterAttrs = {};
    for (let aIdx = 0; aIdx < el.attributes.length; aIdx++) {
        const attr = el.attributes[aIdx];
        if (attr.name.startsWith('data-filter-') ||
            attr.name.startsWith('data-ad-') ||
            attr.name === 'data-locked' ||
            attr.name === 'data-lock-aspect' ||
            attr.name.startsWith('data-waf-') ||
            attr.name.startsWith('data-pb-') ||
            attr.name.startsWith('data-shape-') ||
            attr.name.startsWith('data-chart-') ||
            attr.name.startsWith('data-shadow-') ||
            attr.name.startsWith('data-border-') ||
            attr.name === 'data-borderless-table' ||
            attr.name.startsWith('data-is-') ||
            attr.name === 'data-composite-svg' ||
            attr.name.startsWith('data-skin-tone') ||
            attr.name.startsWith('data-base-') ||
            attr.name.startsWith('data-current-') ||
            attr.name.startsWith('data-supports-') ||
            attr.name.startsWith('data-text-direction') ||
            attr.name === 'data-placeholder-default' ||
            attr.name.startsWith('data-vf-') ||
            attr.name.startsWith('data-wrap-') ||
            attr.name.startsWith('data-col-') ||
            attr.name === 'dir' ||
            attr.name === 'data-is-border' ||
            attr.name === 'data-aspect-lock' ||
            attr.name === 'data-aspect-ratio' ||
            attr.name === 'data-group-id' ||
            attr.name === 'data-el-uid' ||
            attr.name === 'data-alt' ||
            attr.name === 'aria-label' ||
            attr.name === 'data-pn-format' ||
            attr.name === 'data-rounded-corners' ||
            attr.name === 'data-next-box' ||
            attr.name === 'data-prev-box' ||
            attr.name === 'data-odg-linked-chain' ||
            attr.name === 'data-needs-initial-flow' ||
            attr.name === 'data-text-overflow' ||
            attr.name === 'data-wordsearch' ||
            attr.name.startsWith('data-ws-') ||
            attr.name === 'data-crossword' ||
            attr.name.startsWith('data-cw-') ||
            attr.name === 'data-codebreaker' ||
            attr.name.startsWith('data-cb-') ||
            attr.name === 'data-cryptogram' ||
            attr.name.startsWith('data-cg-') ||
            attr.name === 'data-dot-to-dot' ||
            attr.name.startsWith('data-dtd-') ||
            attr.name === 'data-bingo-raffle' ||
            attr.name.startsWith('data-br-') ||
            attr.name.startsWith('data-picture-frame') ||
            attr.name.startsWith('data-frame-') ||
            attr.name === 'data-toc-box' ||
            attr.name === 'data-footnote-box' ||
            attr.name === 'data-endnote-box' ||
            attr.name === 'data-ref-outline' ||
            attr.name === 'data-ref-guide-color' ||
            attr.name === 'data-heading-level' ||
            attr.name === 'data-note-type' ||
            attr.name === 'data-note-id' ||
            attr.name === 'data-note-text') {
            filterAttrs[attr.name] = attr.value;
        }
    }
    if (Object.keys(filterAttrs).length > 0) {
        data.filterAttributes = filterAttrs;
    }

    data.contentCssText = content ? content.style.cssText : '';
    data.rx3d = content ? content.getAttribute('data-3d-rx') : null;
    data.ry3d = content ? content.getAttribute('data-3d-ry') : null;
    data.rz3d = content ? content.getAttribute('data-3d-rz') : null;
    data.p3d = content ? content.getAttribute('data-3d-p') : null;
    const img = content ? content.querySelector('img') : null;
    const svg = content ? content.querySelector('svg') : null;
    const shapeDiv = content ? content.querySelector('div') : null;
    const isBetaWordArt = img && (img.classList.contains('beta-wa-img') || img.hasAttribute('data-beta-wa-text') || data.type === 'beta-wordart');
    const isTrueImage = !isBetaWordArt && (img || (svg && data.type === 'emoji')) && (data.type === 'image' || data.type === 'emoji' || el.hasAttribute('data-picture-frame') || (content && ((content.children.length === 1 && content.children[0].tagName === 'IMG') || (content.querySelector('img') && content.querySelector('.element-picture-frame')))));

    if (isBetaWordArt) {
        data.type = 'beta-wordart';
        data.waText = img.getAttribute('data-beta-wa-text') || '';
        data.waStyle = img.getAttribute('data-beta-wa-style') || '';
        data.innerHTML = content ? content.innerHTML : '';
    } else if (isTrueImage) {
        let srcVal = img ? img.src : '';
        if (!srcVal && svg && data.type === 'emoji') {
            if (typeof prepareTwemojiSvgMarkup === 'function') {
                const markup = prepareTwemojiSvgMarkup(svg.outerHTML);
                srcVal = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(markup)));
            } else {
                srcVal = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg.outerHTML)));
            }
        }
        data.imgSrc = srcVal;
        const animSrc = (el.dataset && el.dataset.animSrc) || (img && img.dataset && img.dataset.animSrc) || '';
        if (animSrc) {
            data.animSrc = animSrc;
            const rawAnimFrame = parseInt((el.dataset && el.dataset.animFrame) || (img && img.dataset && img.dataset.animFrame) || '0', 10);
            data.animFrame = Number.isFinite(rawAnimFrame) && rawAnimFrame >= 0 ? rawAnimFrame : 0;
        }
        data.altText = (img && img.alt) || el.getAttribute('data-alt') || el.getAttribute('aria-label') || (data.type === 'emoji' ? 'emoji' : '');
        const targetEl = img || svg;
        const imgClipPath = (targetEl && (targetEl.style.clipPath || targetEl.style.webkitClipPath)) || '';
        const imgBorderRadius = (targetEl && targetEl.style.borderRadius) || (content && content.style.borderRadius) || el.getAttribute('data-rounded-corners') || '';
        const imgOpacity = (targetEl && targetEl.style.opacity !== undefined && targetEl.style.opacity !== '') ? targetEl.style.opacity : '';

        let combinedFilter = ((targetEl && targetEl.style.filter) || '').replace(/\bnone\b/g, '').trim();
        if (content && content.style.filter) {
            const cFilter = content.style.filter.replace(/\bnone\b/g, '').trim();
            if (cFilter) {
                if (cFilter.includes('drop-shadow') && combinedFilter.includes('drop-shadow')) {
                    combinedFilter = combinedFilter.replace(/drop-shadow\((?:[^)(]+|\([^)(]*\))*\)/g, '').trim();
                }
                combinedFilter = (combinedFilter + ' ' + cFilter).trim();
            }
        }
        if (el.style && el.style.filter) {
            const eFilter = el.style.filter.replace(/\bnone\b/g, '').trim();
            if (eFilter && !combinedFilter.includes(eFilter)) {
                combinedFilter = (combinedFilter + ' ' + eFilter).trim();
            }
        }

        let imgTransform = (targetEl && targetEl.style.transform) || '';
        if (imgTransform && /rotate\([^)]+\)/i.test(imgTransform) && (!data.transform || data.transform === 'none')) {
            const rotMatch = imgTransform.match(/rotate\([^)]+\)/i);
            if (rotMatch) {
                data.transform = rotMatch[0];
                el.style.transform = rotMatch[0];
                imgTransform = imgTransform.replace(/rotate\([^)]+\)/i, '').trim();
                if (targetEl) targetEl.style.transform = imgTransform;
            }
        }

        data.filter = combinedFilter || '';
        data.imgStyle = {
            width: (targetEl && targetEl.style.width) || '100%',
            height: (targetEl && targetEl.style.height) || '100%',
            top: (targetEl && targetEl.style.top) || '0px',
            left: (targetEl && targetEl.style.left) || '0px',
            position: (targetEl && targetEl.style.position) || 'absolute',
            filter: combinedFilter || '',
            opacity: imgOpacity,
            maxWidth: (targetEl && targetEl.style.maxWidth) || 'none',
            maxHeight: (targetEl && targetEl.style.maxHeight) || 'none',
            transform: imgTransform,
            objectFit: (targetEl && targetEl.style.objectFit) || 'fill',
            border: (targetEl && targetEl.style.border) || '',
            boxSizing: (targetEl && targetEl.style.boxSizing) || ((targetEl && targetEl.style.border) ? 'border-box' : ''),
            boxShadow: (targetEl && targetEl.style.boxShadow) || ''
        };
        if (imgOpacity !== '') {
            data.imgOpacity = imgOpacity;
            if (!filterAttrs['data-filter-transparency']) {
                filterAttrs['data-filter-transparency'] = String(Math.round((1 - parseFloat(imgOpacity)) * 100));
                data.filterAttributes = filterAttrs;
            }
        }
        if (imgClipPath && imgClipPath !== 'none') {
            data.imgStyle.clipPath = imgClipPath;
            data.clipPath = imgClipPath;
        }
        if (imgBorderRadius && imgBorderRadius !== 'none') {
            data.imgStyle.borderRadius = imgBorderRadius;
            data.borderRadius = imgBorderRadius;
        }
        const imgObjectFit = (targetEl && targetEl.style.objectFit) || (targetEl && window.getComputedStyle ? window.getComputedStyle(targetEl).objectFit : '');
        if (imgObjectFit) {
            data.imgStyle.objectFit = imgObjectFit;
            data.objectFit = imgObjectFit;
        }
        if (data.type !== 'emoji') {
            data.type = 'image';
        }
        data.isImage = true;
        data.innerHTML = content ? content.innerHTML : '';
    } else if (shapeDiv && shapeDiv.style.clipPath && data.type === 'shape' && shapeDiv.children.length === 0 && !shapeDiv.textContent.trim() && !shapeDiv.style.backgroundImage) {
        data.clipPath = shapeDiv.style.clipPath;
        data.bg = shapeDiv.style.background;
    } else {
        if (shapeDiv && shapeDiv.style.backgroundImage && shapeDiv.style.backgroundImage.includes('data:image')) {
            data.bgImage = shapeDiv.style.backgroundImage;
            const oldBg = shapeDiv.style.backgroundImage;
            shapeDiv.style.backgroundImage = 'none';
            data.innerHTML = content ? content.innerHTML : '';
            shapeDiv.style.backgroundImage = oldBg;
        } else {
            if (content && content.querySelector('.op-selected-cell')) {
                const cleanClone = content.cloneNode(true);
                cleanClone.querySelectorAll('.op-selected-cell').forEach(c => c.classList.remove('op-selected-cell'));
                data.innerHTML = cleanClone.innerHTML;
            } else {
                data.innerHTML = content ? content.innerHTML : '';
            }
        }
        if (data.innerHTML.includes('<img') || data.innerHTML.includes('<IMG')) {
            data.isImageFallback = true;
        }
    }

    if (!data.altText) {
        const directAlt = el.getAttribute('data-alt') || el.getAttribute('aria-label') || '';
        if (directAlt) data.altText = directAlt;
    }

    const isLinkedFlow = !!(data.filterAttributes && (data.filterAttributes['data-next-box'] || data.filterAttributes['data-prev-box'] || data.filterAttributes['data-toc-box'] || data.filterAttributes['data-footnote-box'] || data.filterAttributes['data-endnote-box']));
    const isGhost = data.type === 'box' && !isLinkedFlow && (!data.innerHTML || data.innerHTML.trim() === '') && !data.bg && !data.bgImage && !data.imgSrc && !data.clipPath;
    return isGhost ? null : data;
}

function serializeCurrentPage() {
    if (typeof window.isPaperPairedSpread === 'function' && window.isPaperPairedSpread(paper)) {
        const leftIdx = parseInt(paper.dataset.spreadLeftIndex, 10);
        const rightIdx = parseInt(paper.dataset.spreadRightIndex, 10);
        if (!Number.isNaN(leftIdx) && !Number.isNaN(rightIdx) && state.pages[leftIdx] && state.pages[rightIdx]) {
            const leftOrig = state.pages[leftIdx];
            const rightOrig = state.pages[rightIdx];
            const leftW = parseFloat(leftOrig.width) || 794;
            const splitX = parseFloat(paper.dataset.spreadSplitX) || leftW;
            const leftElements = [];
            const rightElements = [];
            const els = paper.querySelectorAll('.pub-element:not(.master-page-element)');
            els.forEach(el => {
                if (el.getAttribute('data-spread-chrome') === 'true') return;
                const elLeft = parseFloat(el.style.left) || 0;
                const elW = parseFloat(el.style.width) || el.offsetWidth || 0;
                const centerX = elLeft + (elW / 2);
                const isRightHalf = centerX >= splitX;
                const serialized = serializeElementNode(el, isRightHalf ? splitX : 0);
                if (!serialized) return;
                if (isRightHalf) rightElements.push(serialized);
                else leftElements.push(serialized);
            });
            const cloneHalfPage = (orig, elements) => {
                const copy = JSON.parse(JSON.stringify(orig));
                copy.elements = elements;
                delete copy._spreadLeftPageMeta;
                delete copy._spreadRightPageMeta;
                return copy;
            };
            state.pages[leftIdx] = cloneHalfPage(leftOrig, leftElements);
            state.pages[rightIdx] = cloneHalfPage(rightOrig, rightElements);
            return state.pages[state.currentPageIndex] || state.pages[leftIdx];
        }
    }

    // FIXED: Preserve existing thumbnail if present so it doesn't blank out on page switch
    const existingPage = state.pages[state.currentPageIndex] || {};
    const curW = paper.style.width || '794px';
    const curH = paper.style.height || '1123px';
    const isLand = parseFloat(curW) >= parseFloat(curH);
    
    const serializedHf = (window.MasterHeaderFooterEngine && typeof window.MasterHeaderFooterEngine.serializeHeaderFooterFromPaper === 'function')
        ? window.MasterHeaderFooterEngine.serializeHeaderFooterFromPaper(paper, existingPage)
        : {
            header: paper.querySelector('.page-header') ? paper.querySelector('.page-header').innerHTML : (existingPage.header || ''),
            footer: paper.querySelector('.page-footer') ? paper.querySelector('.page-footer').innerHTML : (existingPage.footer || '')
        };

    const serializedBackground = (() => {
        if (paper.style.background) return paper.style.background;
        const bgImg = paper.style.backgroundImage;
        const bgCol = paper.style.backgroundColor;
        if (bgImg && bgImg !== 'none') {
            const parts = [];
            if (bgCol) parts.push(bgCol);
            parts.push(bgImg);
            if (paper.style.backgroundPosition) parts.push(paper.style.backgroundPosition);
            if (paper.style.backgroundSize) parts.push('/ ' + paper.style.backgroundSize);
            if (paper.style.backgroundRepeat) parts.push(paper.style.backgroundRepeat);
            return parts.join(' ').trim();
        }
        if (bgCol) return bgCol;
        return existingPage.background || 'white';
    })();

    const borderNode = paper.querySelector('.page-border-container') || paper.querySelector('#page-border');
    const isInheritedMasterBorder = !!(borderNode && borderNode.getAttribute('data-master-inherited') === 'true');
    const domBorderStyle = (borderNode && borderNode.getAttribute('data-style')) || paper.getAttribute('data-border-style') || '';
    const resolvedBorderStyle = isInheritedMasterBorder
        ? (existingPage.borderStyle || 'none')
        : (domBorderStyle || existingPage.borderStyle || 'none');
    const extraBorderWrappers = Array.from(paper.querySelectorAll('.page-border-wrapper:not(.pub-element)'))
        .map(w => w.outerHTML)
        .join('');

    const p = {
        id: existingPage.id || Date.now(),
        orientation: isLand ? 'landscape' : 'portrait',
        thumb: existingPage.thumb, // <--- PRESERVE THUMBNAIL
        ignoreMasterPage: existingPage.ignoreMasterPage || false,
        ignoreBackground: existingPage.ignoreBackground || false,
        watermark: existingPage.watermark ? JSON.parse(JSON.stringify(existingPage.watermark)) : null,
        width: curW,
        height: curH,
        dpi: existingPage.dpi || (typeof state !== 'undefined' && state.dpi ? state.dpi : 96),
        format: existingPage.format || (typeof state !== 'undefined' && state.format) || (window.UnitConversionService ? window.UnitConversionService.detectFormat(parseFloat(curW), parseFloat(curH), existingPage.dpi || (typeof state !== 'undefined' && state.dpi ? state.dpi : 96)) : 'A4'),
        background: serializedBackground,
        header: serializedHf.header,
        footer: serializedHf.footer,
        borderStyle: resolvedBorderStyle,
        themeSettings: (paper.getAttribute('data-theme-saved') === 'true') ? {
            saved: true,
            id: paper.getAttribute('data-theme-id') || '',
            name: paper.getAttribute('data-theme-name') || '',
            type: paper.getAttribute('data-theme-type') || '',
            c1: paper.getAttribute('data-theme-c1') || '',
            c2: paper.getAttribute('data-theme-c2') || '',
            url: paper.getAttribute('data-theme-url') || '',
            sat: paper.getAttribute('data-theme-sat') || '100',
            bri: paper.getAttribute('data-theme-bri') || '100',
            con: paper.getAttribute('data-theme-con') || '100',
            hue: paper.getAttribute('data-theme-hue') || '0',
            tex: paper.getAttribute('data-theme-tex') || '100',
            size: paper.getAttribute('data-theme-size') || '100'
        } : (existingPage.themeSettings || null),
        elements: []
    };

    if (existingPage.note) p.note = existingPage.note;
    if (extraBorderWrappers) p.borderWrapperHtml = extraBorderWrappers;
    if (existingPage._singleOrientation) p._singleOrientation = existingPage._singleOrientation;
    if (existingPage._spreadLeftPageMeta) p._spreadLeftPageMeta = JSON.parse(JSON.stringify(existingPage._spreadLeftPageMeta));
    if (existingPage._spreadRightPageMeta !== undefined) {
        p._spreadRightPageMeta = existingPage._spreadRightPageMeta ? JSON.parse(JSON.stringify(existingPage._spreadRightPageMeta)) : null;
    }

    const els = paper.querySelectorAll('.pub-element:not(.master-page-element)');
    els.forEach(el => {
        const data = serializeElementNode(el, 0);
        if (data) {
            p.elements.push(data);
        }
    });
    return p;
}

