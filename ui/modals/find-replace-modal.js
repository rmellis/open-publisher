/**
 * OpenPublisher - Non-Blocking Find & Replace Studio (v5.32.13)
 * Zero-dependency floating Find & Replace dialog with multi-page TreeWalker search,
 * non-destructive local paper highlight overlay (zero DOM mutation), Unicode-aware
 * Whole Word matching, formatting-preserving Replace / Replace All, linked text box
 * reflow, single-step Undo/Redo safety, and Light / Dark / Bright / RTL support.
 */
(function(window) {
    'use strict';

    const PANEL_ID = 'op-find-replace-panel';
    const HIGHLIGHT_LAYER_ID = 'op-find-highlight-layer';
    const STYLE_ID = 'op-find-replace-style';
    const SKIP_ANCESTOR_SELECTOR = '.element-quick-actions, .resize-handle, .rotate-handle, .text-overflow-indicator, [data-flow-sentinel], script, style, svg, .table-col-resizer, .table-row-resizer, .op-non-editable-chrome, .element-border-art, .border-art-wrapper, .element-picture-frame';
    const NON_TEXT_TYPES = new Set([
        'image', 'emoji', 'qr', 'chart', 'progress-bar', 'advertisement',
        'beta-wordart', 'wordart', 'page-number', 'smart-arrow'
    ]);
    const BLOCK_TAGS = new Set([
        'DIV', 'P', 'LI', 'UL', 'OL', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
        'BLOCKQUOTE', 'PRE', 'TR', 'TD', 'TH', 'TABLE', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER'
    ]);
    const WORD_CHAR_RE = /[\p{L}\p{N}_]/u;

    let _mode = 'find';
    let _matches = [];
    let _activeIndex = -1;
    let _lastStatus = '';
    let _syncRafId = 0;
    let _refreshTimer = 0;
    let _pendingElementDrag = false;
    let _globalKeyListener = null;
    let _langChangeListener = null;
    let _paperInputListener = null;
    let _lastPaperInputEl = null;
    let _windowMouseDownListener = null;
    let _windowMouseUpListener = null;

    function tr(text) {
        if (window.OPI18n && typeof window.OPI18n.t === 'function') {
            return window.OPI18n.t(text);
        }
        return text;
    }

    function trf(pattern, ...args) {
        let out = tr(pattern);
        for (let i = 0; i < args.length; i++) {
            out = out.split('{' + i + '}').join(String(args[i]));
        }
        return out;
    }

    function escapeRegExp(str) {
        return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    function isDashboardVisible() {
        const dash = document.getElementById('dashboard-overlay');
        if (!dash) return false;
        if (document.body && document.body.classList.contains('dashboard-open')) return true;
        return dash.style.display && dash.style.display !== 'none' && getComputedStyle(dash).display !== 'none';
    }

    function getCurrentPageIndex() {
        return (typeof state !== 'undefined' && typeof state.currentPageIndex === 'number')
            ? state.currentPageIndex
            : 0;
    }

    function getPageLabel(pageIdx) {
        const hasMaster = (typeof state !== 'undefined' && !!state.hasMasterPage);
        if (hasMaster && pageIdx === 0) {
            return tr('Master Page');
        }
        const displayNum = hasMaster ? pageIdx : (pageIdx + 1);
        return trf('Page {0}', displayNum);
    }

    function getLiveSpreadInfo() {
        const paper = document.getElementById('paper');
        if (!paper) return { paper: null, isPaired: false, leftIdx: getCurrentPageIndex(), rightIdx: null, splitX: 0 };
        const isPaired = (typeof window.isPaperPairedSpread === 'function' && window.isPaperPairedSpread(paper));
        if (isPaired) {
            const leftIdx = parseInt(paper.dataset.spreadLeftIndex, 10);
            const rightIdx = parseInt(paper.dataset.spreadRightIndex, 10);
            const splitX = parseFloat(paper.dataset.spreadSplitX) || 0;
            if (!Number.isNaN(leftIdx) && !Number.isNaN(rightIdx)) {
                return { paper, isPaired: true, leftIdx, rightIdx, splitX };
            }
        }
        return { paper, isPaired: false, leftIdx: getCurrentPageIndex(), rightIdx: null, splitX: 0 };
    }

    function getLiveElementPageIndex(el, spreadInfo) {
        if (!spreadInfo || !spreadInfo.isPaired) {
            return getCurrentPageIndex();
        }
        const elLeft = parseFloat(el.style.left) || 0;
        const elW = parseFloat(el.style.width) || el.offsetWidth || 0;
        const centerX = elLeft + (elW / 2);
        return centerX >= spreadInfo.splitX ? spreadInfo.rightIdx : spreadInfo.leftIdx;
    }

    function isSearchableLiveElement(el) {
        if (!el || !el.classList || !el.classList.contains('pub-element')) return false;
        if (el.classList.contains('master-page-element') ||
            el.classList.contains('ignore-selection') ||
            el.classList.contains('cloaked') ||
            el.classList.contains('native-blueprint-border')) {
            return false;
        }
        if (el.id === 'native-blueprint-border' || el.id === 'native-border-art-border') return false;
        if (el.getAttribute('data-locked') === 'true' ||
            el.getAttribute('data-is-border') === 'true' ||
            el.getAttribute('data-is-theme') === 'true' ||
            el.getAttribute('data-spread-chrome') === 'true' ||
            el.getAttribute('data-cloaked') === 'true') {
            return false;
        }
        if (el.style && el.style.display === 'none') return false;
        const elType = (el.getAttribute('data-type') || '').toLowerCase();
        if (NON_TEXT_TYPES.has(elType)) return false;
        if (el.hasAttribute('data-ad-preset') ||
            el.hasAttribute('data-chart-config') ||
            el.querySelector('.progress-bar-widget, .beta-wa-img, .wa-text')) {
            return false;
        }
        return true;
    }

    function isSearchableSerializedElement(elData) {
        if (!elData || typeof elData !== 'object') return false;
        if (elData.isLocked || elData.isBorder) return false;
        if (elData.filterAttributes && (
            elData.filterAttributes['data-locked'] === 'true' ||
            elData.filterAttributes['data-is-border'] === 'true' ||
            elData.filterAttributes['data-is-theme'] === 'true' ||
            elData.filterAttributes['data-ad-preset'] ||
            elData.filterAttributes['data-chart-config']
        )) {
            return false;
        }
        const elType = String(elData.type || '').toLowerCase();
        if (NON_TEXT_TYPES.has(elType)) return false;
        if (!elData.innerHTML || typeof elData.innerHTML !== 'string' || !elData.innerHTML.trim()) return false;
        if (elData.imgSrc && !elData.innerHTML.replace(/<[^>]*>/g, '').trim()) return false;
        return true;
    }

    function getEditableBlocksFromRoot(rootEl, isDetached) {
        if (!rootEl) return [];
        const scope = isDetached
            ? rootEl
            : (rootEl.querySelector('.element-content') || rootEl);
        if (!scope) return [];

        const table = scope.querySelector('table');
        if (table) {
            const cells = Array.from(scope.querySelectorAll('td, th')).filter(cell => {
                return !cell.closest(SKIP_ANCESTOR_SELECTOR);
            });
            if (cells.length > 0) return cells;
        }

        if (!isDetached) {
            const editables = Array.from(scope.querySelectorAll('[contenteditable="true"]')).filter(node => {
                if (node.closest(SKIP_ANCESTOR_SELECTOR)) return false;
                let p = node.parentElement;
                while (p && p !== scope) {
                    if (p.getAttribute && p.getAttribute('contenteditable') === 'true') return false;
                    p = p.parentElement;
                }
                return true;
            });
            if (editables.length > 0) return editables;

            if (scope.getAttribute && scope.getAttribute('contenteditable') === 'true') {
                return [scope];
            }
            // Fallback for editable shapes/text containers whose .element-content holds text directly
            const textInner = scope.querySelector('.text-content, .shape-text');
            if (textInner && !textInner.closest(SKIP_ANCESTOR_SELECTOR)) {
                return [textInner];
            }
        }

        return [scope];
    }

    function hasBlockBoundaryBetween(root, nodeA, nodeB) {
        if (!nodeA || !nodeB || nodeA === nodeB) return false;
        // Walk from nodeA forward in document order until nodeB; if we cross a <br> or exit/enter a block tag, return true
        const blockAncestorOf = (node) => {
            let cur = node.parentNode;
            while (cur && cur !== root) {
                if (cur.nodeType === 1 && BLOCK_TAGS.has(cur.tagName)) return cur;
                cur = cur.parentNode;
            }
            return root;
        };
        if (blockAncestorOf(nodeA) !== blockAncestorOf(nodeB)) return true;

        const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, null);
        walker.currentNode = nodeA;
        let step = walker.nextNode();
        let guard = 0;
        while (step && step !== nodeB && guard < 200) {
            guard++;
            if (step.nodeType === 1 && (step.tagName === 'BR' || BLOCK_TAGS.has(step.tagName))) {
                return true;
            }
            step = walker.nextNode();
        }
        return false;
    }

    function buildBlockTextMap(blockRoot) {
        const spans = [];
        let fullText = '';
        let prevTextNode = null;

        const walker = document.createTreeWalker(
            blockRoot,
            NodeFilter.SHOW_TEXT,
            {
                acceptNode: function(node) {
                    if (!node || !node.nodeValue) return NodeFilter.FILTER_REJECT;
                    const parent = node.parentElement;
                    if (parent && parent !== blockRoot && parent.closest) {
                        const skipped = parent.closest(SKIP_ANCESTOR_SELECTOR);
                        if (skipped && blockRoot.contains(skipped)) {
                            return NodeFilter.FILTER_REJECT;
                        }
                    }
                    return NodeFilter.FILTER_ACCEPT;
                }
            }
        );

        let textNode = walker.nextNode();
        while (textNode) {
            const val = textNode.nodeValue;
            if (val.length > 0) {
                if (prevTextNode && hasBlockBoundaryBetween(blockRoot, prevTextNode, textNode)) {
                    fullText += '\n';
                }
                const start = fullText.length;
                fullText += val;
                const end = fullText.length;
                spans.push({ node: textNode, start, end });
                prevTextNode = textNode;
            }
            textNode = walker.nextNode();
        }

        return { fullText, spans };
    }

    function isWholeWordMatch(fullText, start, end) {
        const matched = fullText.slice(start, end);
        const chars = Array.from(matched);
        if (chars.length === 0) return false;
        const firstChar = chars[0];
        const lastChar = chars[chars.length - 1];

        if (WORD_CHAR_RE.test(firstChar) && start > 0) {
            const beforeSlice = fullText.slice(Math.max(0, start - 2), start);
            const prevChars = Array.from(beforeSlice);
            const prevChar = prevChars[prevChars.length - 1];
            if (prevChar && WORD_CHAR_RE.test(prevChar)) return false;
        }
        if (WORD_CHAR_RE.test(lastChar) && end < fullText.length) {
            const afterSlice = fullText.slice(end, Math.min(fullText.length, end + 2));
            const nextChar = Array.from(afterSlice)[0];
            if (nextChar && WORD_CHAR_RE.test(nextChar)) return false;
        }
        return true;
    }

    function findRangesInText(fullText, query, matchCase, wholeWord) {
        if (!query || !fullText) return [];
        const flags = matchCase ? 'gu' : 'gui';
        let re;
        try {
            re = new RegExp(escapeRegExp(query), flags);
        } catch (_) {
            return [];
        }
        const results = [];
        let m;
        while ((m = re.exec(fullText)) !== null) {
            if (m[0].length === 0) {
                re.lastIndex++;
                continue;
            }
            const start = m.index;
            const end = m.index + m[0].length;
            if (!wholeWord || isWholeWordMatch(fullText, start, end)) {
                results.push({ start, end, text: m[0] });
            }
        }
        return results;
    }

    function resolveDomRangeFromSpanMap(spans, start, end) {
        if (!spans || spans.length === 0 || end <= start) return null;
        let startNode = null;
        let startOffset = 0;
        let endNode = null;
        let endOffset = 0;

        for (let i = 0; i < spans.length; i++) {
            const s = spans[i];
            if (!startNode && start >= s.start && start < s.end) {
                startNode = s.node;
                startOffset = start - s.start;
            }
            if (end > s.start && end <= s.end) {
                endNode = s.node;
                endOffset = end - s.start;
                break;
            }
        }

        if (!startNode || !endNode) return null;
        if (!document.contains(startNode) || !document.contains(endNode)) return null;

        try {
            const range = document.createRange();
            range.setStart(startNode, Math.min(startOffset, startNode.nodeValue.length));
            range.setEnd(endNode, Math.min(endOffset, endNode.nodeValue.length));
            return range;
        } catch (_) {
            return null;
        }
    }

    function replaceRangeInSpanMap(spans, start, end, replaceText) {
        const overlapping = [];
        for (let i = 0; i < spans.length; i++) {
            const s = spans[i];
            if (s.end > start && s.start < end) {
                overlapping.push(s);
            }
        }
        if (overlapping.length === 0) return false;

        const literalReplacement = String(replaceText == null ? '' : replaceText);
        for (let i = 0; i < overlapping.length; i++) {
            const s = overlapping[i];
            const val = s.node.nodeValue || '';
            const localStart = Math.max(0, Math.min(val.length, Math.max(s.start, start) - s.start));
            const localEnd = Math.max(localStart, Math.min(val.length, Math.min(s.end, end) - s.start));
            if (i === 0) {
                s.node.nodeValue = val.slice(0, localStart) + literalReplacement + val.slice(localEnd);
            } else {
                s.node.nodeValue = val.slice(0, localStart) + val.slice(localEnd);
            }
        }
        return true;
    }

    function getUiOptions() {
        const panel = document.getElementById(PANEL_ID);
        if (!panel) {
            return { query: '', replaceText: '', matchCase: false, wholeWord: false, allPages: true };
        }
        const findInput = panel.querySelector('#op-fr-find-input');
        const replaceInput = panel.querySelector('#op-fr-replace-input');
        const caseCb = panel.querySelector('#op-fr-match-case');
        const wordCb = panel.querySelector('#op-fr-whole-word');
        const allPagesCb = panel.querySelector('#op-fr-all-pages');
        return {
            query: findInput ? findInput.value : '',
            replaceText: replaceInput ? replaceInput.value : '',
            matchCase: !!(caseCb && caseCb.checked),
            wholeWord: !!(wordCb && wordCb.checked),
            allPages: allPagesCb ? !!allPagesCb.checked : true
        };
    }

    function scanMatches() {
        const opts = getUiOptions();
        const query = opts.query;
        if (!query) {
            _matches = [];
            _activeIndex = -1;
            return _matches;
        }

        const spreadInfo = getLiveSpreadInfo();
        const paper = spreadInfo.paper;
        const livePageSet = new Set();
        livePageSet.add(spreadInfo.leftIdx);
        if (spreadInfo.isPaired && spreadInfo.rightIdx !== null) {
            livePageSet.add(spreadInfo.rightIdx);
        }

        const totalPages = (typeof state !== 'undefined' && Array.isArray(state.pages) && state.pages.length > 0)
            ? state.pages.length
            : 1;

        const pageIndicesToSearch = [];
        if (opts.allPages) {
            for (let p = 0; p < totalPages; p++) pageIndicesToSearch.push(p);
        } else {
            pageIndicesToSearch.push(getCurrentPageIndex());
        }

        // Pre-group live #paper elements by their logical pageIndex so order stays page-by-page
        const liveElsByPage = new Map();
        if (paper) {
            const allLiveEls = Array.from(paper.querySelectorAll('.pub-element')).filter(isSearchableLiveElement);
            for (let i = 0; i < allLiveEls.length; i++) {
                const el = allLiveEls[i];
                const pIdx = getLiveElementPageIndex(el, spreadInfo);
                if (!liveElsByPage.has(pIdx)) liveElsByPage.set(pIdx, []);
                liveElsByPage.get(pIdx).push(el);
            }
        }

        const found = [];

        for (let i = 0; i < pageIndicesToSearch.length; i++) {
            const pIdx = pageIndicesToSearch[i];
            if (livePageSet.has(pIdx) && paper) {
                const liveEls = liveElsByPage.get(pIdx) || [];
                for (let eIdx = 0; eIdx < liveEls.length; eIdx++) {
                    const el = liveEls[eIdx];
                    const blocks = getEditableBlocksFromRoot(el, false);
                    for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
                        const block = blocks[bIdx];
                        const map = buildBlockTextMap(block);
                        const ranges = findRangesInText(map.fullText, query, opts.matchCase, opts.wholeWord);
                        for (let rIdx = 0; rIdx < ranges.length; rIdx++) {
                            const r = ranges[rIdx];
                            found.push({
                                pageIndex: pIdx,
                                isLive: true,
                                el,
                                elId: el.id || null,
                                elIndex: eIdx,
                                blockEl: block,
                                blockIndex: bIdx,
                                spans: map.spans,
                                start: r.start,
                                end: r.end,
                                matchText: r.text
                            });
                        }
                    }
                }
            } else if (typeof state !== 'undefined' && Array.isArray(state.pages) && state.pages[pIdx]) {
                const pageData = state.pages[pIdx];
                const serializedEls = Array.isArray(pageData.elements) ? pageData.elements : [];
                for (let eIdx = 0; eIdx < serializedEls.length; eIdx++) {
                    const elData = serializedEls[eIdx];
                    if (!isSearchableSerializedElement(elData)) continue;
                    const tmp = document.createElement('div');
                    tmp.innerHTML = elData.innerHTML;
                    const blocks = getEditableBlocksFromRoot(tmp, true);
                    for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
                        const map = buildBlockTextMap(blocks[bIdx]);
                        const ranges = findRangesInText(map.fullText, query, opts.matchCase, opts.wholeWord);
                        for (let rIdx = 0; rIdx < ranges.length; rIdx++) {
                            const r = ranges[rIdx];
                            found.push({
                                pageIndex: pIdx,
                                isLive: false,
                                el: null,
                                elId: elData.id || null,
                                elIndex: eIdx,
                                blockEl: null,
                                blockIndex: bIdx,
                                spans: null,
                                start: r.start,
                                end: r.end,
                                matchText: r.text
                            });
                        }
                    }
                }
            }
        }

        _matches = found;
        return _matches;
    }

    // =========================================================================
    // NON-DESTRUCTIVE LOCAL PAPER HIGHLIGHT OVERLAY (ZERO <mark> POLLUTION)
    // =========================================================================

    function ensureHighlightLayer(paperEl) {
        const paper = paperEl || document.getElementById('paper');
        if (!paper) return null;
        let layer = document.getElementById(HIGHLIGHT_LAYER_ID);
        if (!layer) {
            layer = document.createElement('div');
            layer.id = HIGHLIGHT_LAYER_ID;
        }
        layer.className = 'ignore-selection';
        layer.setAttribute('data-html2canvas-ignore', 'true');
        layer.setAttribute('data-no-i18n', 'true');
        layer.setAttribute('data-is-guide', 'true');
        layer.setAttribute('aria-hidden', 'true');
        layer.style.cssText = 'position:absolute; inset:0; width:100%; height:100%; pointer-events:none; z-index:9500; overflow:visible;';
        if (layer.parentNode !== paper) {
            paper.appendChild(layer);
        }
        return layer;
    }

    function destroyHighlightLayer() {
        const layers = document.querySelectorAll('#' + HIGHLIGHT_LAYER_ID);
        for (let i = 0; i < layers.length; i++) {
            layers[i].remove();
        }
    }

    function renderHighlights() {
        const panel = document.getElementById(PANEL_ID);
        const paper = document.getElementById('paper');
        if (!panel
            || isDashboardVisible()
            || window.is3DViewActive
            || window._multiPageActive
            || (typeof state !== 'undefined' && state.viewMode === 'multipage')
            || !paper
            || paper.style.display === 'none') {
            destroyHighlightLayer();
            return;
        }
        if (!_matches || _matches.length === 0) {
            const existing = document.getElementById(HIGHLIGHT_LAYER_ID);
            if (existing) existing.innerHTML = '';
            return;
        }

        const layer = ensureHighlightLayer(paper);
        if (!layer) return;

        const pr = paper.getBoundingClientRect();
        const paperW = parseFloat(paper.style.width) || paper.offsetWidth || 794;
        const paperH = parseFloat(paper.style.height) || paper.offsetHeight || 1123;
        const scaleX = pr.width > 0 ? (pr.width / paperW) : ((typeof state !== 'undefined' && state.zoom) || 1);
        const scaleY = pr.height > 0 ? (pr.height / paperH) : scaleX;
        const activeOutlinePx = Math.max(1, 2 / (scaleX || 1)).toFixed(2);

        const frag = document.createDocumentFragment();
        for (let i = 0; i < _matches.length; i++) {
            const m = _matches[i];
            if (!m.isLive || !m.spans) continue;
            const range = resolveDomRangeFromSpanMap(m.spans, m.start, m.end);
            if (!range) continue;
            const rects = range.getClientRects();
            const isActive = (i === _activeIndex);
            for (let j = 0; j < rects.length; j++) {
                const r = rects[j];
                if (r.width <= 0 || r.height <= 0) continue;
                const localLeft = (r.left - pr.left) / scaleX;
                const localTop = (r.top - pr.top) / scaleY;
                const localW = r.width / scaleX;
                const localH = r.height / scaleY;
                const box = document.createElement('div');
                box.className = isActive ? 'op-fr-hl-rect op-fr-hl-active' : 'op-fr-hl-rect';
                box.style.cssText =
                    `position:absolute; left:${localLeft.toFixed(2)}px; top:${localTop.toFixed(2)}px; ` +
                    `width:${localW.toFixed(2)}px; height:${localH.toFixed(2)}px; ` +
                    `pointer-events:none; border-radius:2px; box-sizing:border-box; ` +
                    (isActive
                        ? `background:rgba(249, 115, 22, 0.48); outline:${activeOutlinePx}px solid #ea580c; z-index:2;`
                        : 'background:rgba(250, 204, 21, 0.42); z-index:1;');
                frag.appendChild(box);
            }
        }
        layer.innerHTML = '';
        layer.appendChild(frag);
    }

    function scheduleHighlightSync() {
        if (_syncRafId) return;
        _syncRafId = requestAnimationFrame(() => {
            _syncRafId = 0;
            renderHighlights();
        });
    }

    function scheduleCanvasRefresh() {
        if (_refreshTimer) clearTimeout(_refreshTimer);
        _refreshTimer = setTimeout(() => {
            _refreshTimer = 0;
            if (!document.getElementById(PANEL_ID)) return;
            const opts = getUiOptions();
            if (opts.query) {
                runLiveSearch(true);
            } else {
                renderHighlights();
            }
        }, 120);
    }

    function selectMatchElementPreservingFocus(el) {
        if (!el || !document.contains(el)) return;
        const panel = document.getElementById(PANEL_ID);
        const prevActive = document.activeElement;
        const focusWasInPanel = !!(panel && prevActive && panel.contains(prevActive));
        let selStart = null;
        let selEnd = null;
        if (focusWasInPanel && (prevActive.tagName === 'INPUT' || prevActive.tagName === 'TEXTAREA')) {
            try {
                selStart = prevActive.selectionStart;
                selEnd = prevActive.selectionEnd;
            } catch (_) {}
        }

        try {
            if (typeof window.selectElement === 'function') {
                window.selectElement(el, { allowGroupSubselect: true });
            }
        } catch (_) {}

        if (focusWasInPanel && prevActive && document.contains(prevActive)) {
            try {
                prevActive.focus({ preventScroll: true });
                if (selStart !== null && selEnd !== null && typeof prevActive.setSelectionRange === 'function') {
                    prevActive.setSelectionRange(selStart, selEnd);
                }
            } catch (_) {}
        }
    }

    function scrollMatchIntoView(match) {
        if (!match || !match.isLive || !match.spans) return;
        const vp = document.getElementById('viewport');
        if (!vp) return;
        const range = resolveDomRangeFromSpanMap(match.spans, match.start, match.end);
        if (!range) return;
        const mr = range.getBoundingClientRect();
        if (mr.width === 0 && mr.height === 0) return;

        const vr = vp.getBoundingClientRect();
        const padX = vr.width * 0.18;
        const padY = vr.height * 0.18;
        const isComfortablyVisible =
            mr.left >= vr.left + padX &&
            mr.right <= vr.right - padX &&
            mr.top >= vr.top + padY &&
            mr.bottom <= vr.bottom - padY;

        if (!isComfortablyVisible) {
            const targetScrollLeft = vp.scrollLeft + (mr.left + mr.width / 2) - (vr.left + vr.width / 2);
            const targetScrollTop = vp.scrollTop + (mr.top + mr.height / 2) - (vr.top + vr.height / 2);
            try {
                vp.scrollTo({
                    left: Math.max(0, targetScrollLeft),
                    top: Math.max(0, targetScrollTop),
                    behavior: 'smooth'
                });
            } catch (_) {
                vp.scrollLeft = Math.max(0, targetScrollLeft);
                vp.scrollTop = Math.max(0, targetScrollTop);
            }
        }
    }

    function updateCounterAndStatus(statusMsg) {
        const panel = document.getElementById(PANEL_ID);
        if (!panel) return;
        const counterEl = panel.querySelector('#op-fr-counter');
        const statusEl = panel.querySelector('#op-fr-status');
        const prevBtn = panel.querySelector('#op-fr-prev-btn');
        const nextBtn = panel.querySelector('#op-fr-next-btn');
        const replaceBtn = panel.querySelector('#op-fr-replace-btn');
        const replaceAllBtn = panel.querySelector('#op-fr-replace-all-btn');
        const opts = getUiOptions();

        if (!opts.query) {
            if (counterEl) {
                counterEl.textContent = '';
                counterEl.classList.remove('is-zero');
            }
        } else if (_matches.length === 0) {
            if (counterEl) {
                counterEl.textContent = trf('{0} of {1}', 0, 0);
                counterEl.classList.add('is-zero');
            }
        } else {
            const displayIdx = (_activeIndex >= 0 && _activeIndex < _matches.length) ? (_activeIndex + 1) : 1;
            if (counterEl) {
                counterEl.textContent = trf('{0} of {1}', displayIdx, _matches.length);
                counterEl.classList.remove('is-zero');
            }
        }

        const hasMatches = _matches.length > 0;
        if (prevBtn) prevBtn.disabled = !hasMatches;
        if (nextBtn) nextBtn.disabled = !hasMatches;
        if (replaceBtn) replaceBtn.disabled = !hasMatches;
        if (replaceAllBtn) replaceAllBtn.disabled = !hasMatches;

        if (statusMsg !== undefined) {
            _lastStatus = statusMsg;
        } else if (opts.query && _matches.length === 0) {
            _lastStatus = tr('No matches found');
        } else if (hasMatches && _activeIndex >= 0 && _matches[_activeIndex]) {
            const m = _matches[_activeIndex];
            const totalPages = (typeof state !== 'undefined' && Array.isArray(state.pages)) ? state.pages.length : 1;
            _lastStatus = totalPages > 1 ? getPageLabel(m.pageIndex) : '';
        } else {
            _lastStatus = '';
        }

        if (statusEl) {
            statusEl.textContent = _lastStatus;
            statusEl.classList.toggle('is-empty', !_lastStatus);
        }
    }

    function goToMatch(idx, statusHint) {
        if (!_matches || _matches.length === 0) {
            _activeIndex = -1;
            renderHighlights();
            updateCounterAndStatus(statusHint);
            return;
        }
        const safeIdx = ((idx % _matches.length) + _matches.length) % _matches.length;
        let match = _matches[safeIdx];

        const spreadInfo = getLiveSpreadInfo();
        const isOnLivePaper = (match.pageIndex === spreadInfo.leftIdx) ||
            (spreadInfo.isPaired && match.pageIndex === spreadInfo.rightIdx);

        if (!isOnLivePaper && typeof window.switchPage === 'function') {
            window.switchPage(match.pageIndex);
            // Re-scan so newly rendered #paper elements get live DOM span maps
            const prevTarget = {
                pageIndex: match.pageIndex,
                elId: match.elId,
                blockIndex: match.blockIndex,
                start: match.start,
                end: match.end
            };
            scanMatches();
            let reboundIdx = -1;
            for (let i = 0; i < _matches.length; i++) {
                const c = _matches[i];
                if (c.pageIndex === prevTarget.pageIndex &&
                    c.blockIndex === prevTarget.blockIndex &&
                    c.start === prevTarget.start &&
                    c.end === prevTarget.end &&
                    (!prevTarget.elId || c.elId === prevTarget.elId)) {
                    reboundIdx = i;
                    break;
                }
            }
            _activeIndex = reboundIdx >= 0 ? reboundIdx : Math.min(safeIdx, _matches.length - 1);
            match = _matches[_activeIndex];
        } else {
            _activeIndex = safeIdx;
            if (!match.isLive) {
                scanMatches();
                _activeIndex = Math.min(safeIdx, _matches.length - 1);
                match = _matches[_activeIndex];
            }
        }

        if (match && match.isLive && match.el) {
            selectMatchElementPreservingFocus(match.el);
            scrollMatchIntoView(match);
        }

        renderHighlights();
        updateCounterAndStatus(statusHint);
    }

    function stepMatch(delta) {
        if (!_matches || _matches.length === 0) {
            scanMatches();
            if (_matches.length === 0) {
                renderHighlights();
                updateCounterAndStatus(tr('No matches found'));
                return;
            }
        }
        let nextIdx;
        let wrapStatus;
        if (_activeIndex < 0) {
            nextIdx = delta >= 0 ? 0 : (_matches.length - 1);
        } else {
            nextIdx = _activeIndex + delta;
            if (nextIdx >= _matches.length) {
                nextIdx = 0;
                if (_matches.length > 1) wrapStatus = tr('Wrapped to start');
            } else if (nextIdx < 0) {
                nextIdx = _matches.length - 1;
                if (_matches.length > 1) wrapStatus = tr('Wrapped to end');
            }
        }
        goToMatch(nextIdx, wrapStatus);
    }

    function reflowLinkedElement(el) {
        if (!el || !document.contains(el)) return;
        if (!el.getAttribute('data-next-box') && !el.getAttribute('data-prev-box')) return;
        if (window.TextFlowEngine && typeof window.TextFlowEngine.reflowChainFromElement === 'function') {
            window.TextFlowEngine.reflowChainFromElement(el);
        } else if (typeof window.flowTextBoxes === 'function') {
            window.flowTextBoxes(el);
        }
    }

    function replaceCurrentMatch() {
        const opts = getUiOptions();
        if (!opts.query) return;
        if (!_matches || _matches.length === 0) {
            scanMatches();
            if (_matches.length === 0) {
                updateCounterAndStatus(tr('No matches found'));
                return;
            }
        }

        const idx = (_activeIndex >= 0 && _activeIndex < _matches.length) ? _activeIndex : 0;
        let match = _matches[idx];

        // Ensure match is on the live page before editing
        if (!match.isLive || !match.spans || !match.el || !document.contains(match.el)) {
            goToMatch(idx);
            if (_activeIndex < 0 || !_matches[_activeIndex]) return;
            match = _matches[_activeIndex];
            if (!match.isLive || !match.spans) return;
        }

        // Capture pre-replace state if not yet snapshotted so Ctrl+Z always reverts cleanly
        if (typeof window.pushHistory === 'function') {
            try { window.pushHistory(); } catch (_) {}
        }

        const replaced = replaceRangeInSpanMap(match.spans, match.start, match.end, opts.replaceText);
        if (!replaced) return;

        reflowLinkedElement(match.el);

        if (typeof window.updateThumbnails === 'function') {
            try { window.updateThumbnails(); } catch (_) {}
        }
        if (typeof window.pushHistory === 'function') {
            try { window.pushHistory(true); } catch (_) {}
        }

        const prevIdx = _activeIndex;
        const prevPageIdx = match.pageIndex;
        const prevStart = match.start;
        const replacementLen = opts.replaceText.length;

        scanMatches();
        if (_matches.length === 0) {
            _activeIndex = -1;
            renderHighlights();
            updateCounterAndStatus(trf('Replaced {0} occurrence', 1));
            return;
        }

        // Advance cleanly to the next match after the replacement site (avoiding infinite loops when replacement contains query)
        let nextIdx = -1;
        for (let i = 0; i < _matches.length; i++) {
            const c = _matches[i];
            if (c.pageIndex > prevPageIdx) {
                nextIdx = i;
                break;
            }
            if (c.pageIndex === prevPageIdx && (c.el !== match.el || c.blockIndex > match.blockIndex || (c.blockIndex === match.blockIndex && c.start >= prevStart + replacementLen))) {
                nextIdx = i;
                break;
            }
        }
        if (nextIdx < 0) nextIdx = Math.min(prevIdx, _matches.length - 1);
        goToMatch(nextIdx, trf('Replaced {0} occurrence', 1));
    }

    function replaceAllMatches() {
        const opts = getUiOptions();
        if (!opts.query) return;

        // Ensure pre-replace baseline is recorded in history for clean 1-step Undo
        if (typeof window.pushHistory === 'function') {
            try { window.pushHistory(); } catch (_) {}
        }
        if (typeof window.saveCurrentPage === 'function') {
            try { window.saveCurrentPage(); } catch (_) {}
        } else if (typeof window.serializeCurrentPage === 'function' && typeof state !== 'undefined' && Array.isArray(state.pages)) {
            try { state.pages[state.currentPageIndex] = window.serializeCurrentPage(); } catch (_) {}
        }

        const spreadInfo = getLiveSpreadInfo();
        const paper = spreadInfo.paper;
        const livePageSet = new Set();
        livePageSet.add(spreadInfo.leftIdx);
        if (spreadInfo.isPaired && spreadInfo.rightIdx !== null) {
            livePageSet.add(spreadInfo.rightIdx);
        }

        const totalPages = (typeof state !== 'undefined' && Array.isArray(state.pages) && state.pages.length > 0)
            ? state.pages.length
            : 1;
        const pageIndices = [];
        if (opts.allPages) {
            for (let p = 0; p < totalPages; p++) pageIndices.push(p);
        } else {
            pageIndices.push(getCurrentPageIndex());
        }

        let totalReplaced = 0;
        const linkedElsToReflow = new Set();

        // 1. Live #paper elements
        if (paper) {
            const allLiveEls = Array.from(paper.querySelectorAll('.pub-element')).filter(isSearchableLiveElement);
            for (let eIdx = 0; eIdx < allLiveEls.length; eIdx++) {
                const el = allLiveEls[eIdx];
                const elPage = getLiveElementPageIndex(el, spreadInfo);
                if (!opts.allPages && elPage !== getCurrentPageIndex()) continue;

                const blocks = getEditableBlocksFromRoot(el, false);
                let elModified = false;
                for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
                    const map = buildBlockTextMap(blocks[bIdx]);
                    const ranges = findRangesInText(map.fullText, opts.query, opts.matchCase, opts.wholeWord);
                    if (ranges.length === 0) continue;
                    for (let rIdx = ranges.length - 1; rIdx >= 0; rIdx--) {
                        if (replaceRangeInSpanMap(map.spans, ranges[rIdx].start, ranges[rIdx].end, opts.replaceText)) {
                            totalReplaced++;
                            elModified = true;
                        }
                    }
                }
                if (elModified && (el.getAttribute('data-next-box') || el.getAttribute('data-prev-box'))) {
                    linkedElsToReflow.add(el);
                }
            }
        }

        // 2. Inactive pages in state.pages
        if (opts.allPages && typeof state !== 'undefined' && Array.isArray(state.pages)) {
            for (let i = 0; i < pageIndices.length; i++) {
                const pIdx = pageIndices[i];
                if (livePageSet.has(pIdx)) continue;
                const pageData = state.pages[pIdx];
                if (!pageData || !Array.isArray(pageData.elements)) continue;

                for (let eIdx = 0; eIdx < pageData.elements.length; eIdx++) {
                    const elData = pageData.elements[eIdx];
                    if (!isSearchableSerializedElement(elData)) continue;
                    const tmp = document.createElement('div');
                    tmp.innerHTML = elData.innerHTML;
                    const blocks = getEditableBlocksFromRoot(tmp, true);
                    let elModified = false;
                    for (let bIdx = 0; bIdx < blocks.length; bIdx++) {
                        const map = buildBlockTextMap(blocks[bIdx]);
                        const ranges = findRangesInText(map.fullText, opts.query, opts.matchCase, opts.wholeWord);
                        if (ranges.length === 0) continue;
                        for (let rIdx = ranges.length - 1; rIdx >= 0; rIdx--) {
                            if (replaceRangeInSpanMap(map.spans, ranges[rIdx].start, ranges[rIdx].end, opts.replaceText)) {
                                totalReplaced++;
                                elModified = true;
                            }
                        }
                    }
                    if (elModified) {
                        elData.innerHTML = tmp.innerHTML;
                    }
                }
            }
        }

        if (totalReplaced === 0) {
            scanMatches();
            renderHighlights();
            updateCounterAndStatus(tr('No matches found'));
            return;
        }

        linkedElsToReflow.forEach(el => reflowLinkedElement(el));

        if (typeof window.serializeCurrentPage === 'function' && typeof state !== 'undefined' && Array.isArray(state.pages)) {
            try { state.pages[state.currentPageIndex] = window.serializeCurrentPage(); } catch (_) {}
        }
        if (typeof window.updateThumbnails === 'function') {
            try { window.updateThumbnails(); } catch (_) {}
        }
        if (typeof window.updateSidebar === 'function') {
            try { window.updateSidebar(); } catch (_) {}
        }
        if (typeof window.pushHistory === 'function') {
            try { window.pushHistory(true); } catch (_) {}
        }

        scanMatches();
        _activeIndex = _matches.length > 0 ? 0 : -1;
        renderHighlights();
        const msg = totalReplaced === 1
            ? trf('Replaced {0} occurrence', 1)
            : trf('Replaced {0} occurrences', totalReplaced);
        updateCounterAndStatus(msg);
    }

    function runLiveSearch(preserveActiveMatch) {
        const prev = (preserveActiveMatch && _activeIndex >= 0 && _matches[_activeIndex])
            ? _matches[_activeIndex]
            : null;
        scanMatches();
        if (_matches.length === 0) {
            _activeIndex = -1;
            renderHighlights();
            updateCounterAndStatus();
            return;
        }

        let targetIdx = 0;
        if (prev) {
            const exact = _matches.findIndex(m =>
                m.pageIndex === prev.pageIndex &&
                m.elIndex === prev.elIndex &&
                m.blockIndex === prev.blockIndex &&
                m.start === prev.start
            );
            if (exact >= 0) {
                targetIdx = exact;
            }
        } else {
            // Prefer first match on the current page when typing a fresh query
            const curPage = getCurrentPageIndex();
            const onCurIdx = _matches.findIndex(m => m.pageIndex === curPage);
            if (onCurIdx >= 0) targetIdx = onCurIdx;
        }

        _activeIndex = targetIdx;
        const activeMatch = _matches[_activeIndex];
        if (activeMatch && activeMatch.isLive) {
            scrollMatchIntoView(activeMatch);
        }
        renderHighlights();
        updateCounterAndStatus();
    }

    // =========================================================================
    // SCOPED STUDIO STYLES (LIGHT, DARK, BRIGHT THEME & RTL AWARE)
    // =========================================================================

    function ensureStyles() {
        if (document.getElementById(STYLE_ID)) return;
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
            #${PANEL_ID} {
                position: fixed;
                top: 132px;
                right: 24px;
                width: 390px;
                max-width: calc(100vw - 24px);
                z-index: 1000005;
                background: var(--ui-panel-bg, #ffffff);
                color: var(--ui-text, #1e293b);
                border: 1px solid var(--ui-border, #cccccc);
                border-radius: 12px;
                box-shadow: 0 12px 32px rgba(0, 0, 0, 0.24);
                overflow: hidden;
                font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
                font-size: 13px;
                box-sizing: border-box;
            }
            html[dir="rtl"] #${PANEL_ID} {
                left: 24px;
                right: auto;
            }
            #${PANEL_ID} * {
                box-sizing: border-box;
            }
            .op-fr-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 6px 6px 6px 18px;
                background: var(--ui-theme-color, #007670);
                color: #ffffff;
                cursor: default;
                user-select: none;
            }
            .op-fr-header:active {
                cursor: default;
            }
            .op-fr-title-wrap {
                display: flex;
                align-items: center;
                gap: 9px;
                font-size: 14px;
                font-weight: 700;
                letter-spacing: 0.01em;
                min-width: 0;
            }
            .op-fr-header-actions {
                display: flex;
                align-items: center;
                gap: 6px;
                flex-shrink: 0;
            }
            .op-fr-header-actions .custom-dialog-close {
                width: 36px;
                height: 36px;
                font-size: 18px;
                border-radius: 10px;
            }
            .op-fr-help-btn:hover {
                background: rgba(255, 255, 255, 0.25) !important;
            }
            .op-fr-tabs {
                display: grid;
                grid-template-columns: 1fr 1fr;
                gap: 4px;
                margin: 12px 14px 0 14px;
                padding: 3px;
                border-radius: 9px;
                background: #f1f5f9;
                border: 1px solid #cbd5e1;
            }
            .op-fr-tab-btn {
                border: 1px solid transparent;
                background: transparent;
                color: #475569;
                font-family: inherit;
                font-size: 12.5px;
                font-weight: 600;
                padding: 6px 10px;
                border-radius: 7px;
                cursor: pointer;
                transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
            }
            .op-fr-tab-btn:hover:not(.active) {
                color: #0f172a;
                background: rgba(15, 23, 42, 0.04);
            }
            .op-fr-tab-btn.active {
                background: #ffffff;
                color: var(--ui-theme-color, #007670);
                border-color: #e2e8f0;
                box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
                font-weight: 700;
            }
            .op-fr-body {
                padding: 12px 14px 13px 14px;
                display: flex;
                flex-direction: column;
                gap: 10px;
            }
            .op-fr-field {
                display: flex;
                flex-direction: column;
                gap: 5px;
            }
            .op-fr-label {
                font-size: 12px;
                font-weight: 700;
                color: var(--ui-text, #1e293b);
            }
            .op-fr-input-row {
                display: flex;
                align-items: center;
                gap: 6px;
            }
            .op-fr-input-box {
                position: relative;
                flex: 1 1 auto;
                min-width: 0;
                display: flex;
                align-items: center;
            }
            .op-fr-input {
                width: 100%;
                height: 34px;
                padding: 0 10px;
                border: 1.5px solid var(--ui-border, #cbd5e1);
                border-radius: 8px;
                background: var(--ui-panel-bg, #ffffff);
                color: var(--ui-text, #0f172a);
                font-family: inherit;
                font-size: 13px;
                outline: none;
                transition: border-color 0.15s ease, box-shadow 0.15s ease;
            }
            #op-fr-find-input {
                padding-inline-end: 74px;
            }
            .op-fr-input:focus {
                border-color: var(--ui-theme-color, #007670);
                box-shadow: 0 0 0 2px color-mix(in srgb, var(--ui-theme-color, #007670) 16%, transparent);
            }
            .op-fr-counter {
                position: absolute;
                inset-inline-end: 8px;
                font-size: 11px;
                font-weight: 700;
                color: #64748b;
                pointer-events: none;
                white-space: nowrap;
                font-variant-numeric: tabular-nums;
            }
            .op-fr-counter.is-zero {
                color: #dc2626;
            }
            .op-fr-nav-btn {
                width: 32px;
                height: 34px;
                flex-shrink: 0;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                background: var(--ui-theme-dark, #005a55);
                border: 1.5px solid var(--ui-theme-dark, #005a55);
                border-radius: 8px;
                color: #ffffff;
                cursor: pointer;
                transition: background 0.14s ease, border-color 0.14s ease, opacity 0.14s ease;
            }
            .op-fr-nav-btn:hover:not(:disabled) {
                background: var(--ui-theme-color, #007670);
                border-color: var(--ui-theme-color, #007670);
                color: #ffffff;
            }
            .op-fr-nav-btn:disabled {
                opacity: 0.42;
                cursor: not-allowed;
            }
            .op-fr-options {
                display: flex;
                flex-wrap: wrap;
                align-items: center;
                gap: 10px 14px;
                padding-top: 2px;
            }
            .op-fr-checkbox {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                font-size: 12px;
                color: var(--ui-text, #334155);
                cursor: pointer;
                user-select: none;
            }
            .op-fr-checkbox input[type="checkbox"] {
                accent-color: var(--ui-theme-color, #007670);
                width: 14px;
                height: 14px;
                margin: 0;
                cursor: pointer;
            }
            .op-fr-replace-section {
                display: flex;
                flex-direction: column;
                gap: 10px;
            }
            #${PANEL_ID}[data-mode="find"] .op-fr-replace-section {
                display: none;
            }
            .op-fr-actions {
                display: flex;
                align-items: center;
                gap: 8px;
            }
            .op-fr-btn {
                flex: 1 1 0;
                height: 34px;
                padding: 0 14px;
                border-radius: 999px;
                font-family: inherit;
                font-size: 12.5px;
                font-weight: 700;
                cursor: pointer;
                background: #e2eceb;
                border: none;
                color: var(--ui-theme-dark, #005a55);
                transition: background 0.15s ease, opacity 0.15s ease;
            }
            .op-fr-btn:hover:not(:disabled) {
                background: #d2e3e1;
            }
            .op-fr-btn-primary {
                background: var(--ui-theme-color, #007670);
                border: none;
                color: #ffffff;
            }
            .op-fr-btn-primary:hover:not(:disabled) {
                background: var(--ui-theme-dark, #005a55);
            }
            .op-fr-btn:disabled {
                opacity: 0.45;
                cursor: not-allowed;
            }
            .op-fr-status {
                font-size: 11.5px;
                font-weight: 600;
                color: #475569;
                min-height: 16px;
                line-height: 1.35;
            }
            .op-fr-status.is-empty {
                display: none;
            }

            /* Dark Mode */
            body.dark-mode #${PANEL_ID} {
                background: #1e293b;
                color: #f1f5f9;
                border-color: #334155;
                box-shadow: 0 18px 44px rgba(0, 0, 0, 0.52);
            }
            body.dark-mode .op-fr-tabs {
                background: #0f172a;
                border-color: #334155;
            }
            body.dark-mode .op-fr-tab-btn {
                color: #94a3b8;
            }
            body.dark-mode .op-fr-tab-btn:hover:not(.active) {
                color: #f8fafc;
                background: rgba(255, 255, 255, 0.06);
            }
            body.dark-mode .op-fr-tab-btn.active {
                background: #1e293b;
                color: #5eead4;
                border-color: #334155;
                box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
            }
            body.dark-mode .op-fr-label {
                color: #e2e8f0;
            }
            body.dark-mode .op-fr-status,
            body.dark-mode .op-fr-counter {
                color: #94a3b8;
            }
            body.dark-mode .op-fr-checkbox {
                color: #e2e8f0;
            }
            body.dark-mode .op-fr-input {
                background: #0f172a;
                color: #f8fafc;
                border-color: #334155;
            }
            body.dark-mode .op-fr-input:focus {
                border-color: var(--ui-theme-color, #14b8a6);
                box-shadow: 0 0 0 2px color-mix(in srgb, var(--ui-theme-color, #14b8a6) 24%, transparent);
            }
            body.dark-mode .op-fr-btn:not(.op-fr-btn-primary) {
                background: #334155;
                color: #e2e8f0;
                border: none;
            }
            body.dark-mode .op-fr-btn:not(.op-fr-btn-primary):hover:not(:disabled) {
                background: #475569;
            }
            body.dark-mode .op-fr-btn-primary {
                background: var(--ui-theme-color, #0d9488);
                border: none;
                color: #ffffff;
            }
            body.dark-mode .op-fr-counter.is-zero {
                color: #f87171;
            }

            /* Bright Theme High-Contrast Overrides */
            body.bright-theme:not(.dark-mode) .op-fr-header,
            body.bright-theme:not(.dark-mode) .op-fr-header .custom-dialog-close,
            body.bright-theme:not(.dark-mode) .op-fr-nav-btn,
            body.bright-theme:not(.dark-mode) .op-fr-btn-primary,
            body.bright-theme:not(.dark-mode) .op-fr-btn {
                color: #111111 !important;
            }
            body.bright-theme:not(.dark-mode) .op-fr-tab-btn.active {
                color: #0f172a;
            }
            body.bright-theme:not(.dark-mode) .op-fr-help-btn:hover,
            body.bright-theme:not(.dark-mode) .op-fr-header .custom-dialog-close:hover {
                background: rgba(0, 0, 0, 0.14) !important;
                color: #000000 !important;
            }
            @media print {
                #${HIGHLIGHT_LAYER_ID},
                #${PANEL_ID} {
                    display: none !important;
                }
            }
        `;
        document.head.appendChild(style);
    }

    function getSeedSelectionText() {
        const paper = document.getElementById('paper');
        if (!paper) return '';
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return '';
        const anchor = sel.anchorNode;
        if (!anchor || !paper.contains(anchor)) return '';
        const text = String(sel.toString() || '').trim();
        if (!text || text.length > 120 || /[\r\n]/.test(text)) return '';
        return text;
    }

    function applyMode(panel, mode) {
        _mode = (mode === 'replace') ? 'replace' : 'find';
        panel.setAttribute('data-mode', _mode);
        const findTab = panel.querySelector('#op-fr-tab-find');
        const replaceTab = panel.querySelector('#op-fr-tab-replace');
        if (findTab) {
            findTab.classList.toggle('active', _mode === 'find');
            findTab.setAttribute('aria-selected', _mode === 'find' ? 'true' : 'false');
        }
        if (replaceTab) {
            replaceTab.classList.toggle('active', _mode === 'replace');
            replaceTab.setAttribute('aria-selected', _mode === 'replace' ? 'true' : 'false');
        }
    }

    function applyLocalizedLabels(panel) {
        if (!panel) return;
        const setText = (sel, str) => {
            const el = panel.querySelector(sel);
            if (el) el.textContent = tr(str);
        };
        const setAttr = (sel, attr, str) => {
            const el = panel.querySelector(sel);
            if (el) el.setAttribute(attr, tr(str));
        };

        setText('#op-fr-title-text', 'Find & Replace');
        setAttr('#op-fr-help-btn', 'title', 'Find & Replace Help');
        setAttr('#op-fr-help-btn', 'aria-label', 'Find & Replace Help');
        setAttr('#op-fr-close-btn', 'title', 'Close');
        setAttr('#op-fr-close-btn', 'aria-label', 'Close');
        setText('#op-fr-tab-find', 'Find');
        setText('#op-fr-tab-replace', 'Replace');
        setText('#op-fr-find-label', 'Find what');
        setAttr('#op-fr-find-input', 'placeholder', 'Type text to find...');
        setAttr('#op-fr-prev-btn', 'title', 'Previous Match (Shift+Enter)');
        setAttr('#op-fr-prev-btn', 'aria-label', 'Previous Match (Shift+Enter)');
        setAttr('#op-fr-next-btn', 'title', 'Next Match (Enter)');
        setAttr('#op-fr-next-btn', 'aria-label', 'Next Match (Enter)');
        setText('#op-fr-replace-label', 'Replace with');
        setAttr('#op-fr-replace-input', 'placeholder', 'Replacement text...');
        setText('#op-fr-case-label', 'Match case');
        setText('#op-fr-word-label', 'Whole word');
        setText('#op-fr-pages-label', 'All pages');
        setText('#op-fr-replace-btn', 'Replace');
        setText('#op-fr-replace-all-btn', 'Replace All');
        updateCounterAndStatus();
    }

    function bindRuntimeListeners() {
        unbindRuntimeListeners();

        const paper = document.getElementById('paper');
        _paperInputListener = () => scheduleCanvasRefresh();
        if (paper) {
            paper.addEventListener('input', _paperInputListener, true);
            _lastPaperInputEl = paper;
        }

        _windowMouseDownListener = (e) => {
            const p = document.getElementById('paper');
            const tgt = e && e.target;
            if (p && tgt && tgt.closest && p.contains(tgt) && tgt.closest('.pub-element, .resize-handle, .rotate-handle')) {
                _pendingElementDrag = true;
            } else {
                _pendingElementDrag = false;
            }
        };
        window.addEventListener('mousedown', _windowMouseDownListener, true);

        _windowMouseUpListener = () => {
            if (_pendingElementDrag) {
                _pendingElementDrag = false;
                scheduleCanvasRefresh();
            }
        };
        window.addEventListener('mouseup', _windowMouseUpListener, true);

        _langChangeListener = () => {
            const panel = document.getElementById(PANEL_ID);
            if (panel) applyLocalizedLabels(panel);
        };
        window.addEventListener('op-language-changed', _langChangeListener);

        _globalKeyListener = (e) => {
            const panel = document.getElementById(PANEL_ID);
            if (!panel) return;
            if (e.key === 'Escape') {
                // If Universal Help modal is open on top of Find & Replace, let Help close first
                if (document.getElementById('op-universal-help-overlay')) return;
                e.preventDefault();
                e.stopPropagation();
                window.closeFindReplaceModal();
            }
        };
        document.addEventListener('keydown', _globalKeyListener, true);
    }

    function unbindRuntimeListeners() {
        if (_syncRafId) {
            cancelAnimationFrame(_syncRafId);
            _syncRafId = 0;
        }
        if (_refreshTimer) {
            clearTimeout(_refreshTimer);
            _refreshTimer = 0;
        }
        _pendingElementDrag = false;

        if (_lastPaperInputEl && _paperInputListener) {
            _lastPaperInputEl.removeEventListener('input', _paperInputListener, true);
        }
        _lastPaperInputEl = null;
        _paperInputListener = null;

        if (_windowMouseDownListener) {
            window.removeEventListener('mousedown', _windowMouseDownListener, true);
            _windowMouseDownListener = null;
        }
        if (_windowMouseUpListener) {
            window.removeEventListener('mouseup', _windowMouseUpListener, true);
            _windowMouseUpListener = null;
        }
        if (_langChangeListener) {
            window.removeEventListener('op-language-changed', _langChangeListener);
            _langChangeListener = null;
        }
        if (_globalKeyListener) {
            document.removeEventListener('keydown', _globalKeyListener, true);
            _globalKeyListener = null;
        }
    }

    function closeFindReplaceModal() {
        unbindRuntimeListeners();
        destroyHighlightLayer();
        const panel = document.getElementById(PANEL_ID);
        if (panel) panel.remove();
        _matches = [];
        _activeIndex = -1;
        _lastStatus = '';
    }

    function showFindReplaceModal(mode = 'find') {
        if (isDashboardVisible()) return;
        ensureStyles();

        const seedText = getSeedSelectionText();
        let panel = document.getElementById(PANEL_ID);

        if (panel) {
            applyMode(panel, mode);
            const findInput = panel.querySelector('#op-fr-find-input');
            if (findInput) {
                if (seedText && seedText !== findInput.value) {
                    findInput.value = seedText;
                    runLiveSearch(false);
                } else if (findInput.value) {
                    runLiveSearch(true);
                }
                findInput.focus();
                findInput.select();
            }
            return;
        }

        panel = document.createElement('div');
        panel.id = PANEL_ID;
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'false');
        panel.setAttribute('aria-labelledby', 'op-fr-title-text');
        panel.setAttribute('data-html2canvas-ignore', 'true');
        panel.setAttribute('data-no-i18n', 'true');
        panel.style.transform = 'translate(0px, 0px)';

        panel.innerHTML = `
            <div class="op-fr-header" id="op-fr-header">
                <div class="op-fr-title-wrap">
                    <i class="fas fa-search" aria-hidden="true"></i>
                    <span id="op-fr-title-text">Find &amp; Replace</span>
                </div>
                <div class="op-fr-header-actions">
                    <button type="button" class="custom-dialog-close op-fr-help-btn" id="op-fr-help-btn" title="Find &amp; Replace Help" aria-label="Find &amp; Replace Help">
                        <i class="fas fa-question" aria-hidden="true"></i>
                    </button>
                    <button type="button" class="custom-dialog-close" id="op-fr-close-btn" title="Close" aria-label="Close">
                        <i class="fas fa-times" aria-hidden="true"></i>
                    </button>
                </div>
            </div>
            <div class="op-fr-tabs" role="tablist">
                <button type="button" class="op-fr-tab-btn" id="op-fr-tab-find" role="tab" aria-selected="true">Find</button>
                <button type="button" class="op-fr-tab-btn" id="op-fr-tab-replace" role="tab" aria-selected="false">Replace</button>
            </div>
            <div class="op-fr-body">
                <div class="op-fr-field">
                    <label class="op-fr-label" id="op-fr-find-label" for="op-fr-find-input">Find what</label>
                    <div class="op-fr-input-row">
                        <div class="op-fr-input-box">
                            <input type="text" class="op-fr-input" id="op-fr-find-input" autocomplete="off" spellcheck="false" placeholder="Type text to find...">
                            <span class="op-fr-counter" id="op-fr-counter" aria-live="polite"></span>
                        </div>
                        <button type="button" class="op-fr-nav-btn" id="op-fr-prev-btn" title="Previous Match (Shift+Enter)" aria-label="Previous Match (Shift+Enter)" disabled>
                            <i class="fas fa-chevron-up" aria-hidden="true"></i>
                        </button>
                        <button type="button" class="op-fr-nav-btn" id="op-fr-next-btn" title="Next Match (Enter)" aria-label="Next Match (Enter)" disabled>
                            <i class="fas fa-chevron-down" aria-hidden="true"></i>
                        </button>
                    </div>
                </div>
                <div class="op-fr-replace-section">
                    <div class="op-fr-field">
                        <label class="op-fr-label" id="op-fr-replace-label" for="op-fr-replace-input">Replace with</label>
                        <input type="text" class="op-fr-input" id="op-fr-replace-input" autocomplete="off" spellcheck="false" placeholder="Replacement text...">
                    </div>
                </div>
                <div class="op-fr-options">
                    <label class="op-fr-checkbox">
                        <input type="checkbox" id="op-fr-match-case">
                        <span id="op-fr-case-label">Match case</span>
                    </label>
                    <label class="op-fr-checkbox">
                        <input type="checkbox" id="op-fr-whole-word">
                        <span id="op-fr-word-label">Whole word</span>
                    </label>
                    <label class="op-fr-checkbox">
                        <input type="checkbox" id="op-fr-all-pages" checked>
                        <span id="op-fr-pages-label">All pages</span>
                    </label>
                </div>
                <div class="op-fr-replace-section">
                    <div class="op-fr-actions">
                        <button type="button" class="op-fr-btn op-fr-btn-primary" id="op-fr-replace-btn" disabled>Replace</button>
                        <button type="button" class="op-fr-btn" id="op-fr-replace-all-btn" disabled>Replace All</button>
                    </div>
                </div>
                <div class="op-fr-status is-empty" id="op-fr-status" aria-live="polite"></div>
            </div>
        `;

        document.body.appendChild(panel);
        applyMode(panel, mode);
        applyLocalizedLabels(panel);

        const headerEl = panel.querySelector('#op-fr-header');
        if (typeof DialogSystem !== 'undefined' && typeof DialogSystem.makeDraggable === 'function' && headerEl) {
            DialogSystem.makeDraggable(panel, headerEl);
        }

        const findInput = panel.querySelector('#op-fr-find-input');
        const replaceInput = panel.querySelector('#op-fr-replace-input');
        const helpBtn = panel.querySelector('#op-fr-help-btn');
        const closeBtn = panel.querySelector('#op-fr-close-btn');
        const findTab = panel.querySelector('#op-fr-tab-find');
        const replaceTab = panel.querySelector('#op-fr-tab-replace');
        const prevBtn = panel.querySelector('#op-fr-prev-btn');
        const nextBtn = panel.querySelector('#op-fr-next-btn');
        const replaceBtn = panel.querySelector('#op-fr-replace-btn');
        const replaceAllBtn = panel.querySelector('#op-fr-replace-all-btn');
        const caseCb = panel.querySelector('#op-fr-match-case');
        const wordCb = panel.querySelector('#op-fr-whole-word');
        const allPagesCb = panel.querySelector('#op-fr-all-pages');

        if (helpBtn) {
            helpBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (window.OpenPublisherHelp && typeof window.OpenPublisherHelp.open === 'function') {
                    window.OpenPublisherHelp.open('find-replace');
                }
            });
        }
        if (closeBtn) {
            closeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                closeFindReplaceModal();
            });
        }
        if (findTab) {
            findTab.addEventListener('click', () => {
                applyMode(panel, 'find');
                if (findInput) findInput.focus();
            });
        }
        if (replaceTab) {
            replaceTab.addEventListener('click', () => {
                applyMode(panel, 'replace');
                if (findInput && !findInput.value) findInput.focus();
                else if (replaceInput) replaceInput.focus();
            });
        }

        if (findInput) {
            findInput.addEventListener('input', () => runLiveSearch(false));
            findInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    stepMatch(e.shiftKey ? -1 : 1);
                }
            });
        }
        if (replaceInput) {
            replaceInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    if (e.shiftKey) stepMatch(-1);
                    else replaceCurrentMatch();
                }
            });
        }

        // Allow Ctrl+F / Ctrl+H inside the panel's own inputs to switch/focus smoothly
        panel.addEventListener('keydown', (e) => {
            const key = e.key ? e.key.toLowerCase() : '';
            if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && key === 'f') {
                e.preventDefault();
                e.stopPropagation();
                applyMode(panel, 'find');
                if (findInput) { findInput.focus(); findInput.select(); }
                return;
            }
            if (((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && key === 'h') ||
                (e.metaKey && e.altKey && !e.shiftKey && key === 'f')) {
                e.preventDefault();
                e.stopPropagation();
                applyMode(panel, 'replace');
                if (findInput) { findInput.focus(); findInput.select(); }
                return;
            }
        });

        if (prevBtn) prevBtn.addEventListener('click', () => stepMatch(-1));
        if (nextBtn) nextBtn.addEventListener('click', () => stepMatch(1));
        if (replaceBtn) replaceBtn.addEventListener('click', () => replaceCurrentMatch());
        if (replaceAllBtn) replaceAllBtn.addEventListener('click', () => replaceAllMatches());

        [caseCb, wordCb, allPagesCb].forEach(cb => {
            if (cb) cb.addEventListener('change', () => runLiveSearch(false));
        });

        bindRuntimeListeners();

        if (findInput) {
            if (seedText) {
                findInput.value = seedText;
                runLiveSearch(false);
            }
            findInput.focus();
            findInput.select();
        }
    }

    // Hook setZoom so highlights re-align immediately whenever zoom changes while dialog is open
    const origSetZoom = window.setZoom;
    if (typeof origSetZoom === 'function' && !origSetZoom._opFindReplaceWrapped) {
        const wrappedSetZoom = function() {
            const res = origSetZoom.apply(this, arguments);
            if (document.getElementById(PANEL_ID)) scheduleHighlightSync();
            return res;
        };
        wrappedSetZoom._opFindReplaceWrapped = true;
        window.setZoom = wrappedSetZoom;
    }

    window.showFindReplaceModal = showFindReplaceModal;
    window.openFindDialog = function() { showFindReplaceModal('find'); };
    window.openReplaceDialog = function() { showFindReplaceModal('replace'); };
    window.closeFindReplaceModal = closeFindReplaceModal;
})(window);
