// =========================================================================
// OpenPublisher Text Flow & Linked Text Box Engine (v5.21.2)
// Supports continuous story reflow across resize, typing, paste, margins,
// cross-page chains, undo/redo, deletion, and rich HTML formatting.
// =========================================================================

(function() {
    if (typeof window === 'undefined') return;

    const PLACEHOLDER_TEXT = 'Click to edit text';
    const FLOW_CONT_ATTR = 'data-flow-cont';
    const FLOW_SENTINEL_ATTR = 'data-flow-sentinel';

    window._isFlowingText = false;
    window._flowTimers = window._flowTimers || new Map();

    function generateFlowBoxId() {
        return 'pub-txt-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
    }

    function ensureBoxId(box) {
        if (!box) return '';
        if (typeof box === 'object' && box.kind) return ensureFlowRefId(box);
        if (!box.id) {
            box.id = generateFlowBoxId();
        }
        return box.id;
    }
    window.ensureFlowBoxId = ensureBoxId;

    function getCurrentPageIdxSafe() {
        return (typeof state !== 'undefined' && typeof state.currentPageIndex === 'number') ? state.currentPageIndex : 0;
    }

    function ensureTextBoxTypeAndEditable(box) {
        if (!box || !box.getAttribute) return null;
        if (box.querySelector('table') || box.querySelector('.wa-text')) return null;
        const dtype = box.getAttribute('data-type');
        if (dtype === 'chart' || dtype === 'progress-bar' || dtype === 'shape' || dtype === 'image' || dtype === 'table') return null;

        let content = box.querySelector('.text-content') ||
                      box.querySelector('[contenteditable="true"]:not(.wa-text)') ||
                      box.querySelector('[contenteditable]:not(.wa-text):not([contenteditable="false"])');

        if (!content) {
            const isMarkedTextOrLinked = (dtype === 'text' || box.getAttribute('data-scheme-text') !== null || !!box.getAttribute('data-next-box') || !!box.getAttribute('data-prev-box'));
            if (isMarkedTextOrLinked && !box.querySelector('img, svg, canvas')) {
                const elContent = box.querySelector('.element-content') || box;
                const fallbackDiv = Array.from(elContent.children).find(ch => ch.tagName === 'DIV');
                if (fallbackDiv) {
                    fallbackDiv.setAttribute('contenteditable', 'true');
                    content = fallbackDiv;
                }
            }
        }
        return content || null;
    }

    function getEditableTextContent(box) {
        return ensureTextBoxTypeAndEditable(box);
    }
    window.getEditableTextContent = getEditableTextContent;

    function isValidFlowTextBox(box) {
        if (!box || !box.classList || !box.classList.contains('pub-element')) return false;
        if (box.classList.contains('master-page-element')) return false;
        return !!getEditableTextContent(box);
    }
    window.isValidFlowTextBox = isValidFlowTextBox;

    function hydrateSerializedFlowBox(data) {
        if (!data || data._isMaster || data.isMasterElement || data.imgSrc) return null;
        if (data.type === 'shape' || data.type === 'chart' || data.type === 'progress-bar' || data.type === 'image' || data.type === 'table') return null;

        const el = document.createElement('div');
        el.className = 'pub-element';
        if (data.id) el.id = data.id;
        el.style.position = 'absolute';
        el.style.left = data.left || '0px';
        el.style.top = data.top || '0px';
        el.style.width = data.width || '200px';
        el.style.height = data.height || '100px';
        el.style.transform = data.transform || 'none';
        if (data.overflow) el.style.overflow = data.overflow;
        if (data.type) el.setAttribute('data-type', data.type);
        if (data.textboxStyle) el.setAttribute('data-textbox-style', data.textboxStyle);
        if (data.filterAttributes) {
            Object.entries(data.filterAttributes).forEach(([k, v]) => {
                if (k && v !== undefined && v !== null) el.setAttribute(k, v);
            });
        }

        const ec = document.createElement('div');
        ec.className = 'element-content';
        ec.style.cssText = 'position:relative; width:100%; height:100%;';
        if (data.contentCssText) ec.style.cssText = data.contentCssText;
        ec.innerHTML = data.innerHTML || '';
        el.appendChild(ec);
        return el;
    }

    function isValidFlowData(data) {
        const tempEl = hydrateSerializedFlowBox(data);
        if (!tempEl) return false;
        return isValidFlowTextBox(tempEl);
    }

    function isLivePaperFlowEl(node) {
        if (!node || node.nodeType !== 1 || !node.classList || !node.classList.contains('pub-element')) return false;
        if (node.closest && node.closest('#op-textflow-measure-host')) return false;
        const paperEl = document.getElementById('paper');
        return !!(paperEl ? paperEl.contains(node) : document.contains(node));
    }

    function locateFlowBox(idOrEl) {
        if (!idOrEl) return null;
        if (typeof idOrEl === 'object' && idOrEl.kind) return idOrEl;

        const currPageIdx = getCurrentPageIdxSafe();
        if (typeof idOrEl === 'object' && idOrEl.nodeType === 1) {
            if (isLivePaperFlowEl(idOrEl)) {
                return { kind: 'dom', box: idOrEl, id: idOrEl.id || '', pageIndex: currPageIdx };
            }
            if (!idOrEl.id) return null;
            idOrEl = idOrEl.id;
        }

        const id = (typeof idOrEl === 'string') ? idOrEl : (idOrEl && idOrEl.id);
        if (!id) return null;

        const paperEl = document.getElementById('paper');
        if (paperEl) {
            const paperEls = paperEl.querySelectorAll('.pub-element');
            for (let i = 0; i < paperEls.length; i++) {
                if (paperEls[i].id === id) {
                    return { kind: 'dom', box: paperEls[i], id: id, pageIndex: currPageIdx };
                }
            }
        } else {
            const domEl = document.getElementById(id);
            if (isLivePaperFlowEl(domEl)) {
                return { kind: 'dom', box: domEl, id: id, pageIndex: currPageIdx };
            }
        }

        if (typeof state !== 'undefined' && Array.isArray(state.pages)) {
            for (let pIdx = 0; pIdx < state.pages.length; pIdx++) {
                if (pIdx === currPageIdx) continue;
                const page = state.pages[pIdx];
                if (!page || !Array.isArray(page.elements)) continue;
                for (let j = 0; j < page.elements.length; j++) {
                    const elData = page.elements[j];
                    if (elData && elData.id === id) {
                        return { kind: 'data', data: elData, id: id, pageIndex: pIdx };
                    }
                }
            }
        }
        return null;
    }

    function getFlowAttr(ref, attr) {
        if (!ref) return null;
        if (ref.kind === 'dom') return ref.box.getAttribute(attr);
        return (ref.data && ref.data.filterAttributes && ref.data.filterAttributes[attr]) || null;
    }

    function setFlowAttr(ref, attr, val) {
        if (!ref) return;
        if (ref.kind === 'dom') {
            ref.box.setAttribute(attr, val);
        } else if (ref.data) {
            if (!ref.data.filterAttributes) ref.data.filterAttributes = {};
            ref.data.filterAttributes[attr] = String(val);
        }
    }

    function removeFlowAttr(ref, attr) {
        if (!ref) return;
        if (ref.kind === 'dom') {
            ref.box.removeAttribute(attr);
        } else if (ref.data && ref.data.filterAttributes) {
            delete ref.data.filterAttributes[attr];
        }
    }

    function markFlowRefAsText(ref) {
        if (!ref) return;
        if (ref.kind === 'dom') {
            const dt = ref.box.getAttribute('data-type');
            if (!dt || dt === 'box') ref.box.setAttribute('data-type', 'text');
        } else if (ref.data) {
            if (!ref.data.type || ref.data.type === 'box') ref.data.type = 'text';
        }
    }

    function ensureFlowRefId(ref) {
        if (!ref) return '';
        if (ref.kind === 'dom') {
            ref.id = ensureBoxId(ref.box);
            return ref.id;
        }
        if (ref.data) {
            if (!ref.data.id) ref.data.id = generateFlowBoxId();
            ref.id = ref.data.id;
            return ref.id;
        }
        return '';
    }

    function isValidFlowRef(ref) {
        if (!ref) return false;
        if (ref.kind === 'dom') return isValidFlowTextBox(ref.box);
        return isValidFlowData(ref.data);
    }

    function sameFlowRef(a, b) {
        if (!a || !b) return false;
        if (a.kind === 'dom' && b.kind === 'dom') return a.box === b.box;
        if (a.kind === 'data' && b.kind === 'data') return a.data === b.data;
        if (a.id && b.id) return a.id === b.id;
        return false;
    }

    function getPlainTextNormalized(el) {
        if (!el) return '';
        return (el.innerText || el.textContent || '').replace(/[\u200B\u00A0]/g, ' ').trim();
    }

    function isPlaceholderNode(contentEl) {
        if (!contentEl) return false;
        if (typeof window.isDefaultTextPlaceholder === 'function') {
            return window.isDefaultTextPlaceholder(contentEl);
        }
        return getPlainTextNormalized(contentEl) === PLACEHOLDER_TEXT;
    }

    function isEditableEmptyOrPlaceholder(contentEl) {
        if (!contentEl) return true;
        if (contentEl.querySelector('img, svg, table, canvas')) return false;
        const txt = getPlainTextNormalized(contentEl);
        return txt === '' || isPlaceholderNode(contentEl);
    }

    function getTextFlowHeadRef(boxOrId) {
        const startRef = locateFlowBox(boxOrId);
        if (!startRef) return null;
        const visited = new Set([startRef.id || startRef.box || startRef.data]);
        let curr = startRef;
        while (true) {
            const prevId = getFlowAttr(curr, 'data-prev-box');
            if (!prevId) break;
            const prev = locateFlowBox(prevId);
            const prevKey = prev ? (prev.id || prev.box || prev.data) : null;
            if (!prev || visited.has(prevKey) || !isValidFlowRef(prev)) {
                removeFlowAttr(curr, 'data-prev-box');
                break;
            }
            const currId = curr.id || (curr.kind === 'dom' ? curr.box.id : (curr.data && curr.data.id));
            if (currId && getFlowAttr(prev, 'data-next-box') !== currId) {
                removeFlowAttr(curr, 'data-prev-box');
                break;
            }
            visited.add(prevKey);
            curr = prev;
        }
        return curr;
    }

    function getTextFlowHead(box) {
        const ref = getTextFlowHeadRef(box);
        if (!ref) return null;
        return ref.kind === 'dom' ? ref.box : null;
    }
    window.getTextFlowHead = getTextFlowHead;

    function getTextFlowChainRefs(headRefOrBox) {
        const headRef = locateFlowBox(headRefOrBox);
        if (!headRef) return [];
        const chain = [];
        const visited = new Set();
        let curr = headRef;
        while (curr) {
            const key = curr.id || curr.box || curr.data;
            if (visited.has(key)) break;
            visited.add(key);

            if (!isValidFlowRef(curr)) {
                removeFlowAttr(curr, 'data-next-box');
                break;
            }

            chain.push(curr);
            const nextId = getFlowAttr(curr, 'data-next-box');
            if (!nextId) break;
            const next = locateFlowBox(nextId);
            const nextKey = next ? (next.id || next.box || next.data) : null;
            if (!next || visited.has(nextKey) || !isValidFlowRef(next)) {
                removeFlowAttr(curr, 'data-next-box');
                break;
            }
            const currId = ensureFlowRefId(curr);
            if (getFlowAttr(next, 'data-prev-box') !== currId) {
                setFlowAttr(next, 'data-prev-box', currId);
            }
            curr = next;
        }
        return chain;
    }

    function getTextFlowChain(headBox) {
        const refs = getTextFlowChainRefs(headBox);
        const chain = [];
        for (let i = 0; i < refs.length; i++) {
            const r = refs[i];
            if (r.kind === 'dom') {
                const c = getEditableTextContent(r.box);
                if (c) chain.push({ box: r.box, content: c, ref: r, pageIndex: r.pageIndex });
            }
        }
        return chain;
    }
    window.getTextFlowChain = getTextFlowChain;

    // --- Story Caret Unit Counter (Characters + Non-Continuation Block/BR Boundaries) ---
    function isBlockTag(node) {
        if (!node || node.nodeType !== Node.ELEMENT_NODE) return false;
        const tag = node.tagName;
        return tag === 'DIV' || tag === 'P' || tag === 'H1' || tag === 'H2' || tag === 'H3' ||
               tag === 'H4' || tag === 'H5' || tag === 'H6' || tag === 'LI' || tag === 'BLOCKQUOTE' || tag === 'PRE';
    }

    const WRAP_SPACER_SELECTOR = '.op-wrap-spacer, [data-op-wrap-spacer]';

    function isWrapSpacerNode(node) {
        return Boolean(
            node &&
            node.nodeType === Node.ELEMENT_NODE &&
            ((node.classList && node.classList.contains('op-wrap-spacer')) || node.hasAttribute('data-op-wrap-spacer'))
        );
    }

    function previousContentSibling(node) {
        let prev = node ? node.previousSibling : null;
        while (prev && isWrapSpacerNode(prev)) {
            prev = prev.previousSibling;
        }
        return prev;
    }

    function detachWrapSpacers(contentEl) {
        if (!contentEl || !contentEl.querySelectorAll) return [];
        const allSpacers = Array.from(contentEl.querySelectorAll(WRAP_SPACER_SELECTOR));
        const floatSpacers = [];
        allSpacers.forEach(sp => {
            const p = sp.parentNode;
            sp.remove();
            if (p && p.normalize) p.normalize();
            // Never prepend inline mid-gap spans at the top of a linked frame
            if (!(sp.classList && sp.classList.contains('op-wrap-mid-gap'))) {
                floatSpacers.push(sp);
            }
        });
        return floatSpacers;
    }

    function prependWrapSpacers(targetEl, spacers, maxStackH) {
        if (!targetEl || !Array.isArray(spacers) || spacers.length === 0) return;
        const anchor = targetEl.firstChild || null;
        const clampActive = typeof maxStackH === 'number' && Number.isFinite(maxStackH) && maxStackH >= 0;
        const limitH = clampActive ? Math.floor(maxStackH) : Infinity;
        let emittedH = 0;
        let prevBandH = 0;
        let prevSide = '';

        for (let i = 0; i < spacers.length; i++) {
            const sp = spacers[i];
            if (!sp) continue;
            const clone = sp.cloneNode(true);
            if (clampActive) {
                const rawH = parseFloat(clone.style && clone.style.height) || 0;
                const side = String((clone.style && clone.style.float) || '').toLowerCase();
                const clear = String((clone.style && clone.style.clear) || '').toLowerCase();
                const isPairedRight = (side === 'right' && clear === 'right' && prevSide === 'left' && prevBandH > 0);
                if (isPairedRight) {
                    const pairedH = Math.min(rawH > 0 ? rawH : prevBandH, prevBandH);
                    if (pairedH > 0) clone.style.height = pairedH + 'px';
                    targetEl.insertBefore(clone, anchor);
                    prevSide = side;
                    continue;
                }
                const rem = limitH - emittedH;
                if (rem <= 0) break;
                const clampedH = rawH > 0 ? Math.min(rawH, rem) : 0;
                if (rawH > 0) {
                    if (clampedH < rawH) {
                        clone.style.height = clampedH + 'px';
                    }
                    emittedH += clampedH;
                    prevBandH = clampedH;
                } else {
                    prevBandH = 0;
                }
                prevSide = side;
            }
            targetEl.insertBefore(clone, anchor);
        }
    }

    function hasRealNonSpacerText(root) {
        if (!root) return false;
        const clone = root.cloneNode(true);
        if (clone.querySelectorAll) {
            clone.querySelectorAll(WRAP_SPACER_SELECTOR).forEach(sp => sp.remove());
        }
        if (clone.textContent && clone.textContent.trim().length > 0) return true;
        return Boolean(clone.querySelector && clone.querySelector('img, svg, hr, video, canvas, table'));
    }

    function didOnlySpacersOverflowProbe(probeClone) {
        if (!probeClone || typeof document.createRange !== 'function' || typeof probeClone.getBoundingClientRect !== 'function') {
            return false;
        }
        // Never mask horizontal / multi-column overflow
        if (probeClone.scrollWidth > probeClone.clientWidth + 0.5) {
            return false;
        }
        const cloneRect = probeClone.getBoundingClientRect();
        if (!cloneRect || !(cloneRect.height > 0)) return false;
        let firstNonSpacerIdx = -1;
        for (let i = 0; i < probeClone.childNodes.length; i++) {
            if (!isWrapSpacerNode(probeClone.childNodes[i])) {
                firstNonSpacerIdx = i;
                break;
            }
        }
        if (firstNonSpacerIdx < 0) return true;
        if (!hasRealNonSpacerText(probeClone)) return true;
        try {
            const r = document.createRange();
            if (typeof r.getBoundingClientRect !== 'function') return false;
            r.setStart(probeClone, firstNonSpacerIdx);
            r.setEnd(probeClone, probeClone.childNodes.length);
            const contentRect = r.getBoundingClientRect();
            if (!contentRect || !(contentRect.height > 0)) return false;
            return contentRect.bottom <= cloneRect.bottom + 0.5 && contentRect.right <= cloneRect.right + 0.5;
        } catch (err) {
            return false;
        }
    }

    function tr(str) {
        if (window.OPI18n) {
            if (typeof window.OPI18n.translatePhrase === 'function') return window.OPI18n.translatePhrase(str);
            if (typeof window.OPI18n.t === 'function') return window.OPI18n.t(str);
        }
        return str;
    }

    function countStoryUnitsInRoot(root, stopContainer, stopOffset) {
        let units = 0;
        let stopped = false;

        function walk(node, isTopBoxContent) {
            if (stopped) return;

            if (node.nodeType === Node.TEXT_NODE) {
                if (node === stopContainer) {
                    units += Math.min(stopOffset || 0, node.nodeValue.length);
                    stopped = true;
                    return;
                }
                units += node.nodeValue.length;
                return;
            }

            if (node.nodeType !== Node.ELEMENT_NODE) return;
            if (node.hasAttribute(FLOW_SENTINEL_ATTR) || isWrapSpacerNode(node)) return;

            // Count non-continuation block element transitions BEFORE checking node === stopContainer
            // so a caret sitting at (newBlock, 0) (e.g. Chromium's <div><br></div> on Enter) counts the +1 transition.
            if (!isTopBoxContent && isBlockTag(node) && node.getAttribute(FLOW_CONT_ATTR) !== 'true') {
                if (previousContentSibling(node) !== null) {
                    units += 1;
                }
            }

            if (node === stopContainer) {
                const children = node.childNodes;
                const limit = Math.min(stopOffset || 0, children.length);
                for (let i = 0; i < limit; i++) {
                    walk(children[i], false);
                    if (stopped) return;
                }
                stopped = true;
                return;
            }

            if (node.tagName === 'BR') {
                units += 1;
                return;
            }

            const children = node.childNodes;
            for (let i = 0; i < children.length; i++) {
                walk(children[i], false);
                if (stopped) return;
            }
        }

        walk(root, true);
        return units;
    }

    function firstNonSpacerChild(root) {
        if (!root || !root.childNodes) return null;
        for (let i = 0; i < root.childNodes.length; i++) {
            const ch = root.childNodes[i];
            if (ch.nodeType === Node.ELEMENT_NODE && (ch.hasAttribute(FLOW_SENTINEL_ATTR) || isWrapSpacerNode(ch))) {
                continue;
            }
            if (ch.nodeType === Node.TEXT_NODE && ch.nodeValue === '') continue;
            return ch;
        }
        return null;
    }

    function hasNonSpacerContent(root) {
        return firstNonSpacerChild(root) !== null;
    }

    function startsWithNewBlockBoundary(prevContent, nextContent) {
        if (!hasNonSpacerContent(prevContent)) return false;
        const first = firstNonSpacerChild(nextContent);
        return Boolean(
            first &&
            isBlockTag(first) &&
            first.getAttribute(FLOW_CONT_ATTR) !== 'true'
        );
    }

    function resolveStoryUnitInRoot(root, targetUnits, preferRight) {
        let units = 0;
        let lastValidPos = null;

        function recordPos(node, offset) {
            lastValidPos = { node: node, offset: offset };
        }

        function walk(node, isTopBoxContent) {
            if (node.nodeType === Node.TEXT_NODE) {
                const len = node.nodeValue.length;
                if (preferRight ? (units + len > targetUnits) : (units + len >= targetUnits)) {
                    return { node: node, offset: Math.max(0, Math.min(len, targetUnits - units)) };
                }
                units += len;
                recordPos(node, len);
                return null;
            }

            if (node.nodeType !== Node.ELEMENT_NODE) return null;
            if (node.hasAttribute(FLOW_SENTINEL_ATTR) || isWrapSpacerNode(node)) return null;

            if (node.tagName === 'BR') {
                const parent = node.parentNode;
                const idx = Array.prototype.indexOf.call(parent.childNodes, node);
                if (targetUnits <= units) {
                    return { node: parent, offset: idx };
                }
                if (units + 1 >= targetUnits) {
                    return { node: parent, offset: idx + 1 };
                }
                units += 1;
                recordPos(parent, idx + 1);
                return null;
            }

            if (!isTopBoxContent && isBlockTag(node) && node.getAttribute(FLOW_CONT_ATTR) !== 'true') {
                if (previousContentSibling(node) !== null) {
                    if (units + 1 >= targetUnits) {
                        // Target sits right at start of this block
                        if (node.firstChild && node.firstChild.nodeType === Node.TEXT_NODE) {
                            return { node: node.firstChild, offset: 0 };
                        }
                        return { node: node, offset: 0 };
                    }
                    units += 1;
                }
            }

            if (node.childNodes.length === 0 && units >= targetUnits) {
                return { node: node, offset: 0 };
            }

            for (let i = 0; i < node.childNodes.length; i++) {
                const found = walk(node.childNodes[i], false);
                if (found) return found;
            }
            return null;
        }

        const res = walk(root, true);
        if (res) return { found: true, pos: res, consumed: units };
        return { found: false, pos: lastValidPos || { node: root, offset: root.childNodes.length }, consumed: units };
    }

    window._textFlowInternals = {
        countStoryUnitsInRoot: countStoryUnitsInRoot,
        resolveStoryUnitInRoot: resolveStoryUnitInRoot,
        startsWithNewBlockBoundary: startsWithNewBlockBoundary
    };

    // --- Story Gathering & Continuation Merging ---
    function removeFlowArtifacts(node) {
        if (!node) return;
        if (node.querySelectorAll) {
            node.querySelectorAll(`[${FLOW_SENTINEL_ATTR}], ${WRAP_SPACER_SELECTOR}`).forEach(el => {
                const p = el.parentNode;
                el.remove();
                if (p && p.normalize) p.normalize();
            });
        }
    }

    function canMergeContinuationElement(target, first) {
        if (!target || !first || target.nodeType !== Node.ELEMENT_NODE || first.nodeType !== Node.ELEMENT_NODE) return false;
        if (target.tagName !== first.tagName) return false;
        const vfAttrs = ['data-vf-font', 'data-vf-axes', 'data-vf-opsz-mode'];
        for (let i = 0; i < vfAttrs.length; i++) {
            if ((target.getAttribute(vfAttrs[i]) || '') !== (first.getAttribute(vfAttrs[i]) || '')) {
                return false;
            }
        }
        const hasVfStyle = target.classList.contains('op-vf-span') ||
            first.classList.contains('op-vf-span') ||
            Boolean(target.style && target.style.fontVariationSettings) ||
            Boolean(first.style && first.style.fontVariationSettings);
        if (hasVfStyle) {
            if ((target.style.fontFamily || '') !== (first.style.fontFamily || '') ||
                (target.style.fontVariationSettings || '') !== (first.style.fontVariationSettings || '') ||
                (target.style.fontWeight || '') !== (first.style.fontWeight || '') ||
                (target.style.fontStretch || '') !== (first.style.fontStretch || '') ||
                (target.style.fontStyle || '') !== (first.style.fontStyle || '')) {
                return false;
            }
        }
        return true;
    }

    function mergeContinuationNodes(storyDiv, nextFragment) {
        const nodes = Array.from(nextFragment.childNodes);
        while (nodes.length > 0) {
            const first = nodes[0];
            if (first.nodeType === Node.ELEMENT_NODE && first.getAttribute(FLOW_CONT_ATTR) === 'true') {
                // Find the last element child of storyDiv to merge into
                let target = storyDiv.lastChild;
                // Ignore trailing zero-length text nodes if any
                while (target && target.nodeType === Node.TEXT_NODE && target.nodeValue === '') {
                    const toRemove = target;
                    target = target.previousSibling;
                    toRemove.remove();
                }
                if (canMergeContinuationElement(target, first)) {
                    first.removeAttribute(FLOW_CONT_ATTR);
                    const innerFrag = document.createDocumentFragment();
                    while (first.firstChild) innerFrag.appendChild(first.firstChild);
                    mergeContinuationNodes(target, innerFrag);
                    nodes.shift();
                    continue;
                }
                // Strip attribute even if no matching previous sibling exists
                first.removeAttribute(FLOW_CONT_ATTR);
            }
            break;
        }
        nodes.forEach(n => {
            if (n.nodeType === Node.ELEMENT_NODE) {
                n.removeAttribute(FLOW_CONT_ATTR);
                if (n.querySelectorAll) {
                    n.querySelectorAll(`[${FLOW_CONT_ATTR}]`).forEach(c => c.removeAttribute(FLOW_CONT_ATTR));
                }
            }
            storyDiv.appendChild(n);
        });
    }

    function gatherStory(chain) {
        const storyDiv = document.createElement('div');
        for (let i = 0; i < chain.length; i++) {
            const contentEl = chain[i].content;
            // Clear untouched placeholder text on non-head boxes
            if (i > 0 && isEditableEmptyOrPlaceholder(contentEl)) {
                if (isPlaceholderNode(contentEl)) continue;
            }
            const frag = document.createDocumentFragment();
            Array.from(contentEl.childNodes).forEach(child => {
                frag.appendChild(child.cloneNode(true));
            });
            removeFlowArtifacts(frag);
            if (storyDiv.childNodes.length === 0) {
                storyDiv.appendChild(frag);
            } else {
                mergeContinuationNodes(storyDiv, frag);
            }
        }
        storyDiv.normalize();
        return storyDiv;
    }

    // --- Accurate Off-Screen Measurement Setup ---
    function getUsableDimensions(box, content) {
        const elContent = box.querySelector('.element-content') || box;
        const ecComp = window.getComputedStyle(elContent);
        const cComp = window.getComputedStyle(content);

        const boxW = parseFloat(box.style.width) || box.clientWidth || 200;
        const boxH = parseFloat(box.style.height) || box.clientHeight || 100;

        const ecBorderX = (parseFloat(ecComp.borderLeftWidth) || 0) + (parseFloat(ecComp.borderRightWidth) || 0);
        const ecBorderY = (parseFloat(ecComp.borderTopWidth) || 0) + (parseFloat(ecComp.borderBottomWidth) || 0);
        const ecPadX = (elContent !== content) ? ((parseFloat(ecComp.paddingLeft) || 0) + (parseFloat(ecComp.paddingRight) || 0)) : 0;
        const ecPadY = (elContent !== content) ? ((parseFloat(ecComp.paddingTop) || 0) + (parseFloat(ecComp.paddingBottom) || 0)) : 0;

        const cPadX = (parseFloat(cComp.paddingLeft) || 0) + (parseFloat(cComp.paddingRight) || 0);
        const cPadY = (parseFloat(cComp.paddingTop) || 0) + (parseFloat(cComp.paddingBottom) || 0);
        const cBorderX = (parseFloat(cComp.borderLeftWidth) || 0) + (parseFloat(cComp.borderRightWidth) || 0);
        const cBorderY = (parseFloat(cComp.borderTopWidth) || 0) + (parseFloat(cComp.borderBottomWidth) || 0);

        const usableW = Math.max(8, boxW - ecBorderX - ecPadX - cPadX - cBorderX);
        const usableH = Math.max(2, boxH - ecBorderY - ecPadY - cPadY - cBorderY);

        return { usableW, usableH, elContent, ecComp, cComp, boxW, boxH };
    }

    const TYPO_PROPS = [
        'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontVariant',
        'fontStretch', 'fontVariationSettings', 'fontOpticalSizing',
        'fontFeatureSettings', 'fontKerning',
        'lineHeight', 'letterSpacing', 'wordSpacing', 'textAlign', 'textTransform',
        'textIndent', 'wordWrap', 'overflowWrap', 'wordBreak', 'whiteSpace',
        'hyphens', 'direction', 'columnCount', 'columnGap', 'columnFill', 'color'
    ];

    function createMeasureProbe(boxObj) {
        const dims = getUsableDimensions(boxObj.box, boxObj.content);

        const outerEl = document.createElement('div');
        outerEl.className = 'pub-element';
        outerEl.style.cssText = `position:fixed; left:-99999px; top:-99999px; visibility:hidden; pointer-events:none; margin:0; padding:0; transform:none; width:${dims.boxW}px; height:${dims.boxH}px;`;

        const outerContent = document.createElement('div');
        outerContent.className = 'element-content';
        outerContent.style.cssText = 'position:relative; width:100%; height:100%; margin:0; padding:0; overflow:hidden;';

        const clone = document.createElement('div');
        if (boxObj.content.className) clone.className = boxObj.content.className;

        TYPO_PROPS.forEach(prop => {
            const val = dims.cComp[prop];
            if (val !== undefined && val !== '') {
                clone.style[prop] = val;
            }
        });

        if (boxObj.content.style && boxObj.content.style.fontVariationSettings &&
            (!clone.style.fontVariationSettings || clone.style.fontVariationSettings === 'normal')) {
            clone.style.fontVariationSettings = boxObj.content.style.fontVariationSettings;
        }

        // Support columns placed on .element-content by ContextRibbonActions.setColumns
        if ((!clone.style.columnCount || clone.style.columnCount === 'auto') && dims.ecComp.columnCount && dims.ecComp.columnCount !== 'auto') {
            clone.style.columnCount = dims.ecComp.columnCount;
            clone.style.columnGap = dims.ecComp.columnGap;
        }

        // Fixed inner measurement viewport with 0 padding avoids Chrome vs Gecko scrollHeight+paddingBottom quirks
        clone.style.display = 'block';
        clone.style.boxSizing = 'content-box';
        clone.style.width = dims.usableW + 'px';
        clone.style.height = dims.usableH + 'px';
        clone.style.padding = '0px';
        clone.style.border = 'none';
        clone.style.margin = '0px';
        clone.style.overflow = 'hidden';

        outerContent.appendChild(clone);
        outerEl.appendChild(outerContent);

        return { outerEl, clone, dims };
    }

    function doesCloneFit(clone, hasWrapSpacers) {
        if ((clone.scrollHeight <= clone.clientHeight + 0.5) &&
            (clone.scrollWidth <= clone.clientWidth + 0.5)) {
            return true;
        }
        if (hasWrapSpacers && didOnlySpacersOverflowProbe(clone)) {
            return true;
        }
        return false;
    }

    // --- Collect Break Candidates Across Rich DOM ---
    function collectBreakCandidates(root) {
        const candidates = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, null, false);
        let node;
        while ((node = walker.nextNode())) {
            if (isWrapSpacerNode(node) || (node.closest && node.closest(WRAP_SPACER_SELECTOR))) {
                continue;
            }
            if (node.nodeType === Node.TEXT_NODE) {
                const text = node.nodeValue;
                if (!text || text.length === 0) continue;
                const regex = /\S+\s*|\s+/g;
                let match;
                while ((match = regex.exec(text)) !== null) {
                    const tokenEnd = match.index + match[0].length;
                    const trimmedWordEnd = match.index + match[0].replace(/\s+$/, '').length;
                    if (trimmedWordEnd > match.index && trimmedWordEnd < tokenEnd) {
                        candidates.push({ node: node, offset: trimmedWordEnd, charCount: trimmedWordEnd });
                    }
                    candidates.push({ node: node, offset: tokenEnd, charCount: tokenEnd });
                }
            } else if (node.nodeType === Node.ELEMENT_NODE) {
                if (node.tagName === 'BR' || node.tagName === 'IMG' || node.tagName === 'HR' ||
                    (isBlockTag(node) && node.textContent === '' && !node.querySelector('img, svg'))) {
                    const parent = node.parentNode;
                    if (parent) {
                        const idx = Array.prototype.indexOf.call(parent.childNodes, node);
                        candidates.push({ node: parent, offset: idx + 1 });
                    }
                }
            }
        }
        return candidates;
    }

    function isNodeVisuallyEmpty(node) {
        if (!node) return true;
        if (node.nodeType === Node.TEXT_NODE) return node.nodeValue.length === 0;
        if (node.nodeType !== Node.ELEMENT_NODE) return true;
        if (node.tagName === 'BR' || node.tagName === 'IMG' || node.tagName === 'SVG' || node.tagName === 'HR') return false;
        if (node.querySelector && node.querySelector('img, svg, hr, br')) return false;
        return node.textContent.length === 0;
    }

    function markTailContinuationAncestors(cloneRoot, splitNode, tailFrag) {
        // Compute ancestor path from cloneRoot down to splitNode
        const tagChain = [];
        let curr = splitNode.nodeType === Node.TEXT_NODE ? splitNode.parentNode : splitNode;
        while (curr && curr !== cloneRoot) {
            tagChain.unshift(curr.tagName);
            curr = curr.parentNode;
        }
        // Apply data-flow-cont="true" down the leading edge of tailFrag matching the split ancestors
        let tailPtr = tailFrag.firstChild;
        for (let i = 0; i < tagChain.length; i++) {
            while (tailPtr && tailPtr.nodeType === Node.TEXT_NODE && tailPtr.nodeValue === '') {
                const rm = tailPtr;
                tailPtr = tailPtr.nextSibling;
                rm.remove();
            }
            if (tailPtr && tailPtr.nodeType === Node.ELEMENT_NODE && tailPtr.tagName === tagChain[i]) {
                tailPtr.setAttribute(FLOW_CONT_ATTR, 'true');
                tailPtr = tailPtr.firstChild;
            } else {
                break;
            }
        }

        // Remove empty leading continuation shells created if split fell right at end of a block
        let guard = 0;
        while (tailFrag.firstChild && guard++ < 10) {
            const fc = tailFrag.firstChild;
            if (fc.nodeType === Node.ELEMENT_NODE && fc.getAttribute(FLOW_CONT_ATTR) === 'true' && isNodeVisuallyEmpty(fc)) {
                fc.remove();
            } else {
                break;
            }
        }
    }

    function splitFragmentForBox(storyFrag, boxObj, measureHost) {
        const probe = createMeasureProbe(boxObj);
        const testProbe = createMeasureProbe(boxObj);
        measureHost.appendChild(probe.outerEl);
        measureHost.appendChild(testProbe.outerEl);

        const clone = probe.clone;
        const testClone = testProbe.clone;
        const wrapSpacers = Array.isArray(boxObj && boxObj.wrapSpacers) ? boxObj.wrapSpacers : [];
        const hasWrapSpacers = wrapSpacers.length > 0;
        const maxProbeSpacerH = Math.max(0, Math.floor(probe.dims.usableH) - 1);

        // Keep each frame's own wrap-around float spacers at the start during fit measurement,
        // clamped to inner usable height so tall spacers alone never drain the frame empty.
        prependWrapSpacers(clone, wrapSpacers, maxProbeSpacerH);
        const storyStartOffset = clone.childNodes.length;

        // Place full remaining story into probe after wrap spacers
        Array.from(storyFrag.childNodes).forEach(n => clone.appendChild(n.cloneNode(true)));

        if (doesCloneFit(clone, hasWrapSpacers)) {
            probe.outerEl.remove();
            testProbe.outerEl.remove();
            return {
                headFrag: storyFrag,
                tailFrag: document.createDocumentFragment(),
                overflowed: false
            };
        }

        const candidates = collectBreakCandidates(clone);
        let splitPoint = null;

        if (candidates.length > 0) {
            let low = 0;
            let high = candidates.length - 1;
            let bestIdx = -1;

            while (low <= high) {
                const mid = (low + high) >> 1;
                const cand = candidates[mid];
                const r = document.createRange();
                r.setStart(clone, storyStartOffset);
                r.setEnd(cand.node, cand.offset);
                testClone.innerHTML = '';
                prependWrapSpacers(testClone, wrapSpacers, maxProbeSpacerH);
                testClone.appendChild(r.cloneContents());

                if (doesCloneFit(testClone, hasWrapSpacers)) {
                    bestIdx = mid;
                    low = mid + 1;
                } else {
                    high = mid - 1;
                }
            }

            if (bestIdx >= 0) {
                splitPoint = candidates[bestIdx];
            } else if (candidates[0].node.nodeType === Node.TEXT_NODE && candidates[0].offset > 1) {
                // First token was a single long word/URL that wrapped/overflowed: binary search character offsets within it
                const firstNode = candidates[0].node;
                let cLow = 1;
                let cHigh = candidates[0].offset;
                let bestChar = 0;
                while (cLow <= cHigh) {
                    const cMid = (cLow + cHigh) >> 1;
                    const r = document.createRange();
                    r.setStart(clone, storyStartOffset);
                    r.setEnd(firstNode, cMid);
                    testClone.innerHTML = '';
                    prependWrapSpacers(testClone, wrapSpacers, maxProbeSpacerH);
                    testClone.appendChild(r.cloneContents());
                    if (doesCloneFit(testClone, hasWrapSpacers)) {
                        bestChar = cMid;
                        cLow = cMid + 1;
                    } else {
                        cHigh = cMid - 1;
                    }
                }
                if (bestChar > 0) {
                    splitPoint = { node: firstNode, offset: bestChar };
                }
            }
        }

        if (!splitPoint) {
            // Even 1 line/char does not fit in this frame (e.g., shrunk tiny): spill ALL content to next box!
            probe.outerEl.remove();
            testProbe.outerEl.remove();
            return {
                headFrag: document.createDocumentFragment(),
                tailFrag: storyFrag,
                overflowed: true
            };
        }

        const headRange = document.createRange();
        headRange.setStart(clone, storyStartOffset);
        headRange.setEnd(splitPoint.node, splitPoint.offset);
        const headFrag = headRange.cloneContents();

        const tailRange = document.createRange();
        tailRange.setStart(splitPoint.node, splitPoint.offset);
        tailRange.setEnd(clone, clone.childNodes.length);
        const tailFrag = tailRange.cloneContents();

        markTailContinuationAncestors(clone, splitPoint.node, tailFrag);

        // Clean empty trailing block artifact on headFrag if range ended at empty wrapper edge
        while (headFrag.lastChild && headFrag.lastChild.nodeType === Node.ELEMENT_NODE && isNodeVisuallyEmpty(headFrag.lastChild)) {
            const origTag = headFrag.lastChild;
            if (origTag.tagName !== 'BR' && !origTag.querySelector('br')) {
                origTag.remove();
            } else {
                break;
            }
        }

        probe.outerEl.remove();
        testProbe.outerEl.remove();

        return {
            headFrag: headFrag,
            tailFrag: tailFrag,
            overflowed: true
        };
    }

    const CHAIN_SYNC_STYLE_PROPS = [
        'fontFamily', 'fontSize', 'fontWeight', 'fontStretch', 'fontStyle',
        'fontVariationSettings', 'fontOpticalSizing', 'fontFeatureSettings', 'fontKerning',
        'lineHeight', 'letterSpacing', 'wordSpacing', 'textTransform', 'color'
    ];
    const CHAIN_CLEAR_WHEN_EMPTY_PROPS = new Set([
        'fontSize', 'fontWeight', 'fontStretch', 'fontStyle',
        'fontVariationSettings', 'fontOpticalSizing', 'fontFeatureSettings', 'fontKerning',
        'lineHeight', 'letterSpacing', 'wordSpacing', 'textTransform'
    ]);
    const CHAIN_SYNC_VF_ATTRS = [
        'data-vf-font', 'data-vf-axes', 'data-vf-opsz-mode', 'data-vf-opsz-auto-pt'
    ];

    function syncChainRootTypography(chain) {
        if (!Array.isArray(chain) || chain.length < 2) return;
        const headContent = chain[0] && chain[0].content;
        if (!headContent) return;

        for (let i = 1; i < chain.length; i++) {
            const targetContent = chain[i] && chain[i].content;
            if (!targetContent || !targetContent.style) continue;

            for (let p = 0; p < CHAIN_SYNC_STYLE_PROPS.length; p++) {
                const prop = CHAIN_SYNC_STYLE_PROPS[p];
                const val = headContent.style ? headContent.style[prop] : '';
                if (val) {
                    if (targetContent.style[prop] !== val) {
                        targetContent.style[prop] = val;
                    }
                } else if (CHAIN_CLEAR_WHEN_EMPTY_PROPS.has(prop)) {
                    if (targetContent.style[prop]) {
                        targetContent.style[prop] = '';
                    }
                }
            }

            for (let a = 0; a < CHAIN_SYNC_VF_ATTRS.length; a++) {
                const attr = CHAIN_SYNC_VF_ATTRS[a];
                if (headContent.hasAttribute(attr)) {
                    const v = headContent.getAttribute(attr);
                    if (targetContent.getAttribute(attr) !== v) {
                        targetContent.setAttribute(attr, v);
                    }
                } else if (targetContent.hasAttribute(attr)) {
                    targetContent.removeAttribute(attr);
                }
            }
        }
    }

    window.applyToLinkedTextBoxChain = function(boxOrEl, fn) {
        if (!boxOrEl || typeof fn !== 'function') return false;
        const box = (boxOrEl.classList && boxOrEl.classList.contains('pub-element'))
            ? boxOrEl
            : (boxOrEl.closest ? boxOrEl.closest('.pub-element') : null);
        if (!box) return false;

        const isLinked = !!(box.getAttribute('data-next-box') || box.getAttribute('data-prev-box'));
        if (!isLinked) {
            const content = getEditableTextContent(box);
            if (content) fn(box, content, false);
            return false;
        }

        const headRef = getTextFlowHeadRef(box);
        const chainRefs = headRef ? getTextFlowChainRefs(headRef) : [];
        if (chainRefs.length === 0) {
            const content = getEditableTextContent(box);
            if (content) fn(box, content, false);
            return false;
        }

        let touchedOffPage = false;
        for (let i = 0; i < chainRefs.length; i++) {
            const ref = chainRefs[i];
            if (ref.kind === 'dom' && ref.box) {
                const content = getEditableTextContent(ref.box);
                if (content) fn(ref.box, content, false);
            } else if (ref.kind === 'data' && ref.data) {
                const hydrated = hydrateSerializedFlowBox(ref.data);
                if (hydrated) {
                    const content = getEditableTextContent(hydrated);
                    if (content) {
                        fn(hydrated, content, true);
                        const ec = hydrated.querySelector('.element-content');
                        ref.data.innerHTML = ec ? ec.innerHTML : content.innerHTML;
                        if (ec) ref.data.contentCssText = ec.style.cssText;
                        touchedOffPage = true;
                    }
                }
            }
        }

        if (touchedOffPage && typeof window.updateSidebar === 'function') {
            clearTimeout(window._crossPageThumbTimer);
            window._crossPageThumbTimer = setTimeout(() => {
                if (typeof window.updateSidebar === 'function') window.updateSidebar();
            }, 150);
        }
        return true;
    };

    function applyLinkedBoxStyles(boxObj) {
        const content = boxObj.content;
        if (content.style.boxSizing !== 'border-box') content.style.boxSizing = 'border-box';
        if (content.style.height !== '100%') content.style.height = '100%';
        if (content.style.overflow !== 'hidden') content.style.overflow = 'hidden';
        const disp = content.style.display;
        if (disp === 'flex' || disp === 'inline-flex' || disp === 'table-cell') {
            content.style.display = 'block';
            content.style.flexDirection = '';
            content.style.justifyContent = '';
        }
    }

    // --- Main Story Reflow Engine (supports single-page & cross-page chains) ---
    window.flowTextBoxes = function(headBox) {
        if (!headBox || window._isFlowingText) return;
        const resolvedHeadRef = getTextFlowHeadRef(headBox);
        if (!resolvedHeadRef) return;

        const timerKey = resolvedHeadRef.id || (headBox && headBox.id) || 'default';
        const pendingTimer = window._flowTimers && window._flowTimers.get(timerKey);
        if (pendingTimer) {
            if (pendingTimer.type === 'raf') cancelAnimationFrame(pendingTimer.id);
            else clearTimeout(pendingTimer.id);
            window._flowTimers.delete(timerKey);
        }

        const chainRefs = getTextFlowChainRefs(resolvedHeadRef);
        if (chainRefs.length < 2) {
            if (chainRefs.length === 1) {
                removeFlowAttr(chainRefs[0], 'data-text-overflow');
            }
            return;
        }

        window._isFlowingText = true;
        let modifiedOffPage = false;

        // 1. Create off-screen measure host (also hosts hydrated off-page boxes so computed styles & overflow match)
        const measureHost = document.createElement('div');
        measureHost.id = 'op-textflow-measure-host';
        measureHost.setAttribute('data-textflow-measure', 'true');
        measureHost.style.cssText = 'position:fixed; left:-99999px; top:-99999px; width:0; height:0; visibility:hidden; pointer-events:none; overflow:visible;';
        document.body.appendChild(measureHost);

        try {
            const chain = [];
            for (let i = 0; i < chainRefs.length; i++) {
                const ref = chainRefs[i];
                if (ref.kind === 'dom') {
                    const content = getEditableTextContent(ref.box);
                    if (content) {
                        chain.push({ box: ref.box, content: content, ref: ref, pageIndex: ref.pageIndex });
                    }
                } else {
                    const hydrated = hydrateSerializedFlowBox(ref.data);
                    if (hydrated) {
                        measureHost.appendChild(hydrated);
                        const content = getEditableTextContent(hydrated);
                        if (content) {
                            chain.push({ box: hydrated, content: content, ref: ref, pageIndex: ref.pageIndex, isHydrated: true });
                        }
                    }
                }
            }

            if (chain.length < 2) {
                if (chainRefs.length >= 1) removeFlowAttr(chainRefs[0], 'data-text-overflow');
                return;
            }

            // 2. Capture global selection offsets if user is currently focused/selecting inside an active on-page box
            let globalStartUnits = -1;
            let globalEndUnits = -1;
            let savedLastRangeStartUnits = -1;
            let savedLastRangeEndUnits = -1;
            let hadChainFocus = false;
            const activeEl = document.activeElement;
            for (let i = 0; i < chain.length; i++) {
                if (!chain[i].isHydrated && activeEl && (chain[i].content === activeEl || chain[i].content.contains(activeEl))) {
                    hadChainFocus = true;
                    break;
                }
            }
            const captureRangeUnits = (range) => {
                if (!range || !range.startContainer || !range.endContainer) return { start: -1, end: -1 };
                let sUnits = -1;
                let eUnits = -1;
                let accStart = 0;
                for (let i = 0; i < chain.length; i++) {
                    const contentEl = chain[i].content;
                    if (i > 0 && startsWithNewBlockBoundary(chain[i - 1].content, contentEl)) {
                        accStart += 1;
                    }
                    if (!chain[i].isHydrated && contentEl.contains(range.startContainer)) {
                        sUnits = accStart + countStoryUnitsInRoot(contentEl, range.startContainer, range.startOffset);
                        break;
                    }
                    if (i === 0 || !isEditableEmptyOrPlaceholder(contentEl) || !isPlaceholderNode(contentEl)) {
                        accStart += countStoryUnitsInRoot(contentEl, null, 0);
                    }
                }
                if (range.collapsed) {
                    eUnits = sUnits;
                } else if (sUnits !== -1) {
                    let accEnd = 0;
                    for (let i = 0; i < chain.length; i++) {
                        const contentEl = chain[i].content;
                        if (i > 0 && startsWithNewBlockBoundary(chain[i - 1].content, contentEl)) {
                            accEnd += 1;
                        }
                        if (!chain[i].isHydrated && contentEl.contains(range.endContainer)) {
                            eUnits = accEnd + countStoryUnitsInRoot(contentEl, range.endContainer, range.endOffset);
                            break;
                        }
                        if (i === 0 || !isEditableEmptyOrPlaceholder(contentEl) || !isPlaceholderNode(contentEl)) {
                            accEnd += countStoryUnitsInRoot(contentEl, null, 0);
                        }
                    }
                }
                return { start: sUnits, end: eUnits };
            };

            const sel = window.getSelection ? window.getSelection() : null;
            if (sel && sel.rangeCount > 0) {
                const cap = captureRangeUnits(sel.getRangeAt(0));
                globalStartUnits = cap.start;
                globalEndUnits = cap.end;
            }
            if (!hadChainFocus && typeof state !== 'undefined' && state.lastRange &&
                state.lastRange.startContainer && state.lastRange.startContainer.isConnected &&
                state.lastRange.endContainer && state.lastRange.endContainer.isConnected) {
                const capSaved = captureRangeUnits(state.lastRange);
                savedLastRangeStartUnits = capSaved.start;
                savedLastRangeEndUnits = capSaved.end;
            }

            // 3. Gather entire chain into one continuous Story DOM (ignoring wrap-around float spacers)
            const storyDiv = gatherStory(chain);
            let remainderFrag = document.createDocumentFragment();
            while (storyDiv.firstChild) remainderFrag.appendChild(storyDiv.firstChild);

            // Detach and preserve each box's own wrap-around float spacers before packing frames
            chain.forEach(boxObj => {
                boxObj.wrapSpacers = detachWrapSpacers(boxObj.content);
            });

            // Sync head box root typography & Variable Font attributes across downstream boxes before measuring/packing
            syncChainRootTypography(chain);

            // 4. Pack story fragments frame-by-frame across all pages in the chain
            for (let i = 0; i < chain.length; i++) {
                const boxObj = chain[i];
                applyLinkedBoxStyles(boxObj);

                if (i === chain.length - 1) {
                    // Last box keeps ALL remaining story text, preceded by its own wrap spacers
                    boxObj.content.innerHTML = '';
                    prependWrapSpacers(boxObj.content, boxObj.wrapSpacers);
                    boxObj.content.appendChild(remainderFrag);
                    boxObj.content.normalize();

                    // Check if final box still overflows (ignoring empty tail frames or spacer-only overflow)
                    let stillOverflows = false;
                    if (hasRealNonSpacerText(boxObj.content)) {
                        const probe = createMeasureProbe(boxObj);
                        const hasFinalSpacers = Array.isArray(boxObj.wrapSpacers) && boxObj.wrapSpacers.length > 0;
                        const maxFinalSpacerH = Math.max(0, Math.floor(probe.dims.usableH) - 1);
                        measureHost.appendChild(probe.outerEl);
                        if (hasFinalSpacers) {
                            prependWrapSpacers(probe.clone, boxObj.wrapSpacers, maxFinalSpacerH);
                        }
                        Array.from(boxObj.content.childNodes).forEach(n => {
                            if (!isWrapSpacerNode(n)) probe.clone.appendChild(n.cloneNode(true));
                        });
                        stillOverflows = !doesCloneFit(probe.clone, hasFinalSpacers);
                        probe.outerEl.remove();
                    }

                    if (stillOverflows) {
                        boxObj.box.setAttribute('data-text-overflow', 'true');
                        setFlowAttr(boxObj.ref, 'data-text-overflow', 'true');
                    } else {
                        boxObj.box.removeAttribute('data-text-overflow');
                        removeFlowAttr(boxObj.ref, 'data-text-overflow');
                    }
                    break;
                }

                boxObj.box.removeAttribute('data-text-overflow');
                removeFlowAttr(boxObj.ref, 'data-text-overflow');
                if (remainderFrag.childNodes.length === 0) {
                    boxObj.content.innerHTML = '';
                    prependWrapSpacers(boxObj.content, boxObj.wrapSpacers);
                    continue;
                }

                const res = splitFragmentForBox(remainderFrag, boxObj, measureHost);
                boxObj.content.innerHTML = '';
                prependWrapSpacers(boxObj.content, boxObj.wrapSpacers);
                boxObj.content.appendChild(res.headFrag);
                boxObj.content.normalize();
                remainderFrag = res.tailFrag;
            }

            // 5. Commit hydrated off-page frames back into state.pages[pageIndex].elements
            for (let i = 0; i < chain.length; i++) {
                const boxObj = chain[i];
                if (boxObj.isHydrated && boxObj.ref && boxObj.ref.data) {
                    const ec = boxObj.box.querySelector('.element-content');
                    boxObj.ref.data.innerHTML = ec ? ec.innerHTML : boxObj.content.innerHTML;
                    if (ec) boxObj.ref.data.contentCssText = ec.style.cssText;
                    markFlowRefAsText(boxObj.ref);
                    modifiedOffPage = true;
                } else {
                    markFlowRefAsText(boxObj.ref);
                }
            }

            // 6. Restore caret or text selection across on-page boxes if editing/selecting was active
            const resolveInChain = (targetUnits, preferRight) => {
                let rem = Math.max(0, targetUnits);
                let resContent = null;
                let resPos = null;
                let resIsHydrated = false;
                for (let i = 0; i < chain.length; i++) {
                    const c = chain[i].content;
                    if (i > 0 && startsWithNewBlockBoundary(chain[i - 1].content, c)) {
                        if (rem <= 1) {
                            const firstBlock = firstNonSpacerChild(c);
                            resContent = c;
                            resIsHydrated = !!chain[i].isHydrated;
                            if (firstBlock && firstBlock.firstChild && firstBlock.firstChild.nodeType === Node.TEXT_NODE) {
                                resPos = { node: firstBlock.firstChild, offset: 0 };
                            } else if (firstBlock) {
                                resPos = { node: firstBlock, offset: 0 };
                            } else {
                                resPos = { node: c, offset: 0 };
                            }
                            break;
                        }
                        rem -= 1;
                    }
                    const resolved = resolveStoryUnitInRoot(c, rem, preferRight);
                    resContent = c;
                    resPos = resolved.pos;
                    resIsHydrated = !!chain[i].isHydrated;
                    if (resolved.found) break;
                    rem -= resolved.consumed;
                }
                return (!resIsHydrated && resContent && resPos) ? { content: resContent, pos: resPos } : null;
            };

            if (hadChainFocus && globalStartUnits !== -1 && sel) {
                const isNonCollapsed = globalEndUnits > globalStartUnits;
                const startLoc = resolveInChain(globalStartUnits, isNonCollapsed);
                const endLoc = isNonCollapsed ? resolveInChain(globalEndUnits, false) : startLoc;

                if (startLoc && endLoc) {
                    try {
                        const newRange = document.createRange();
                        newRange.setStart(startLoc.pos.node, startLoc.pos.offset);
                        if (isNonCollapsed) {
                            if (endLoc.content === startLoc.content) {
                                newRange.setEnd(endLoc.pos.node, endLoc.pos.offset);
                            } else {
                                newRange.setEnd(startLoc.content, startLoc.content.childNodes.length);
                            }
                        } else {
                            newRange.collapse(true);
                        }
                        sel.removeAllRanges();
                        sel.addRange(newRange);
                        if (document.activeElement !== startLoc.content) {
                            startLoc.content.focus({ preventScroll: true });
                        }
                        if (typeof state !== 'undefined') {
                            state.lastRange = newRange.cloneRange();
                        }
                    } catch (err) {}
                }
            } else if (!hadChainFocus && savedLastRangeStartUnits !== -1 && typeof state !== 'undefined') {
                const isNonCollapsed = savedLastRangeEndUnits > savedLastRangeStartUnits;
                const startLoc = resolveInChain(savedLastRangeStartUnits, isNonCollapsed);
                const endLoc = isNonCollapsed ? resolveInChain(savedLastRangeEndUnits, false) : startLoc;

                if (startLoc && endLoc) {
                    try {
                        const newRange = document.createRange();
                        newRange.setStart(startLoc.pos.node, startLoc.pos.offset);
                        if (isNonCollapsed) {
                            if (endLoc.content === startLoc.content) {
                                newRange.setEnd(endLoc.pos.node, endLoc.pos.offset);
                            } else {
                                newRange.setEnd(startLoc.content, startLoc.content.childNodes.length);
                            }
                        } else {
                            newRange.collapse(true);
                        }
                        state.lastRange = newRange.cloneRange();
                    } catch (err) {}
                }
            }

        } finally {
            if (measureHost.parentNode) measureHost.parentNode.removeChild(measureHost);
            // Drain all DOM/style mutations caused by flowTextBoxes so textFlowMutationObserver does not self-trigger in a loop
            if (textFlowMutationObserver) {
                try { textFlowMutationObserver.takeRecords(); } catch (e) {}
            }
            window._isFlowingText = false;
        }

        if (typeof window.renderSelectionOverlays === 'function') {
            window.renderSelectionOverlays();
        }

        if (modifiedOffPage && typeof window.updateSidebar === 'function') {
            clearTimeout(window._crossPageThumbTimer);
            window._crossPageThumbTimer = setTimeout(() => {
                if (typeof window.updateSidebar === 'function') window.updateSidebar();
            }, 150);
        }

        // Immediately repaint app spellcheck highlights after Text nodes are re-packed, plus schedule full proofing pass
        if (window.SpellCheckEngine) {
            if (typeof window.SpellCheckEngine.paintHighlights === 'function') {
                window.SpellCheckEngine.paintHighlights();
            }
            if (typeof window.SpellCheckEngine.trigger === 'function') {
                window.SpellCheckEngine.trigger(250);
            }
        }

        // Auto-follow caret and page to the upstream box if user typed/pasted into an empty downstream box
        followUpstreamBoxIfEmptied();
    };

    function isFlowRefNonEmpty(ref) {
        if (!ref) return false;
        if (ref.kind === 'dom') {
            const c = getEditableTextContent(ref.box);
            return !!(c && !isEditableEmptyOrPlaceholder(c));
        }
        if (ref.kind === 'data' && ref.data) {
            const tmp = document.createElement('div');
            tmp.innerHTML = ref.data.innerHTML || '';
            const c = tmp.querySelector('[contenteditable="true"]') || tmp;
            return !isEditableEmptyOrPlaceholder(c);
        }
        return false;
    }

    function focusBoxAtEnd(domBox) {
        if (!domBox || !document.contains(domBox)) return;
        if (typeof window.selectElement === 'function') {
            window.selectElement(domBox);
        }
        const editable = getEditableTextContent(domBox);
        if (!editable) return;
        try {
            editable.focus({ preventScroll: false });
        } catch (e) {
            editable.focus();
        }
        if (typeof editable.scrollIntoView === 'function') {
            try { editable.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {}
        }
        try {
            const range = document.createRange();
            const walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT, null, false);
            let lastText = null;
            let node;
            while ((node = walker.nextNode())) {
                if (node.nodeValue && node.nodeValue.length > 0) {
                    lastText = node;
                }
            }
            if (lastText) {
                range.setStart(lastText, lastText.nodeValue.length);
                range.collapse(true);
            } else {
                range.selectNodeContents(editable);
                range.collapse(false);
            }
            const sel = window.getSelection ? window.getSelection() : null;
            if (sel) {
                sel.removeAllRanges();
                sel.addRange(range);
            }
            if (typeof state !== 'undefined') {
                state.lastRange = range.cloneRange();
            }
        } catch (err) {}
    }

    function followUpstreamBoxIfEmptied() {
        const downstreamBox = window._pendingUpstreamFollowBox;
        window._pendingUpstreamFollowBox = null;
        if (!downstreamBox || !document.contains(downstreamBox) || !downstreamBox.getAttribute('data-prev-box')) {
            return;
        }
        const downstreamContent = getEditableTextContent(downstreamBox);
        if (!downstreamContent || !isEditableEmptyOrPlaceholder(downstreamContent) ||
            (downstreamContent.querySelector && downstreamContent.querySelector('br'))) {
            return;
        }

        const headRef = getTextFlowHeadRef(downstreamBox);
        const chainRefs = getTextFlowChainRefs(headRef);
        if (chainRefs.length < 2) return;

        const targetIdx = chainRefs.findIndex(r => r.kind === 'dom' && r.box === downstreamBox);
        if (targetIdx <= 0) return;

        // Locate the last non-empty upstream box in the chain (or fall back to head box #1)
        let destRef = null;
        for (let i = targetIdx - 1; i >= 0; i--) {
            if (isFlowRefNonEmpty(chainRefs[i])) {
                destRef = chainRefs[i];
                break;
            }
        }
        if (!destRef) {
            destRef = chainRefs[0];
        }
        if (!destRef) return;

        const currPageIdx = getCurrentPageIdxSafe();
        if (typeof destRef.pageIndex === 'number' && destRef.pageIndex !== currPageIdx && typeof window.switchPage === 'function') {
            const destId = ensureFlowRefId(destRef) || destRef.id;
            window.switchPage(destRef.pageIndex);
            const switchedNow = destId ? document.getElementById(destId) : null;
            if (switchedNow) {
                focusBoxAtEnd(switchedNow);
            }
            requestAnimationFrame(() => {
                const switchedAfter = destId ? document.getElementById(destId) : null;
                if (switchedAfter) focusBoxAtEnd(switchedAfter);
            });
        } else if (destRef.kind === 'dom' && document.contains(destRef.box)) {
            focusBoxAtEnd(destRef.box);
        }
    }

    // --- Scheduled Coalesced Reflow (by chain head) ---
    window.scheduleTextFlow = function(boxOrEl, delayMs) {
        if (!boxOrEl || window._isFlowingText) return;
        const box = boxOrEl.classList && boxOrEl.classList.contains('pub-element')
            ? boxOrEl
            : (boxOrEl.closest ? boxOrEl.closest('.pub-element') : null);
        if (!box) return;
        if (!box.getAttribute('data-next-box') && !box.getAttribute('data-prev-box')) return;

        const headRef = getTextFlowHeadRef(box);
        if (!headRef) return;
        const key = headRef.id || box.id || 'default';

        const prevTimer = window._flowTimers.get(key);
        if (prevTimer) {
            if (prevTimer.type === 'raf') cancelAnimationFrame(prevTimer.id);
            else clearTimeout(prevTimer.id);
        }

        if (!delayMs) {
            const rafId = requestAnimationFrame(() => {
                window._flowTimers.delete(key);
                if (document.contains(box)) {
                    window.flowTextBoxes(box);
                }
            });
            window._flowTimers.set(key, { type: 'raf', id: rafId });
        } else {
            const tId = setTimeout(() => {
                window._flowTimers.delete(key);
                if (document.contains(box)) {
                    window.flowTextBoxes(box);
                }
            }, delayMs);
            window._flowTimers.set(key, { type: 'timeout', id: tId });
        }
    };

    // --- Live Resize & Style/Content Observers ---
    const observedBoxes = new WeakSet();
    const lastObservedSizes = new WeakMap();
    const textFlowResizeObserver = (typeof ResizeObserver !== 'undefined') ? new ResizeObserver(entries => {
        if (window._isFlowingText) return;
        for (let i = 0; i < entries.length; i++) {
            const entry = entries[i];
            const target = entry.target;
            if (!target || (!target.getAttribute('data-next-box') && !target.getAttribute('data-prev-box'))) continue;
            const cr = entry.contentRect;
            const w = Math.round((cr ? cr.width : target.offsetWidth) * 10) / 10;
            const h = Math.round((cr ? cr.height : target.offsetHeight) * 10) / 10;
            const prev = lastObservedSizes.get(target);
            lastObservedSizes.set(target, { w: w, h: h });
            if (!prev || (prev.w === w && prev.h === h)) continue;
            window.scheduleTextFlow(target, 0);
        }
    }) : null;

    const textFlowMutationObserver = (typeof MutationObserver !== 'undefined') ? new MutationObserver(mutations => {
        if (window._isFlowingText) return;
        const touchedBoxes = new Set();
        for (let i = 0; i < mutations.length; i++) {
            const m = mutations[i];
            const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
            const box = el && el.closest ? el.closest('.pub-element') : null;
            if (box && (box.getAttribute('data-next-box') || box.getAttribute('data-prev-box'))) {
                touchedBoxes.add(box);
            }
        }
        touchedBoxes.forEach(box => window.scheduleTextFlow(box, 20));
    }) : null;

    function observeLinkedTextBox(box) {
        if (!box || observedBoxes.has(box)) return;
        observedBoxes.add(box);
        if (textFlowResizeObserver) {
            textFlowResizeObserver.observe(box);
        }
        const elContent = box.querySelector('.element-content') || box;
        if (textFlowMutationObserver && elContent) {
            textFlowMutationObserver.observe(elContent, {
                attributes: true,
                attributeFilter: ['style', 'class'],
                childList: true,
                characterData: true,
                subtree: true
            });
        }
    }
    window.observeLinkedTextBox = observeLinkedTextBox;

    window.initTextFlowLinks = function(root) {
        const scope = root || document.getElementById('paper') || document;
        const linked = scope.querySelectorAll('.pub-element[data-next-box], .pub-element[data-prev-box]');
        const headsMap = new Map();
        linked.forEach(box => {
            observeLinkedTextBox(box);
            ensureTextBoxTypeAndEditable(box);
            const hRef = getTextFlowHeadRef(box);
            if (hRef) {
                const hKey = ensureFlowRefId(hRef) || hRef.id;
                if (hKey && !headsMap.has(hKey)) headsMap.set(hKey, hRef);
            }
        });
        // Ensure visual flow and overflow flags match current container dimensions after load/render
        requestAnimationFrame(() => {
            headsMap.forEach(hRef => {
                if (hRef.kind === 'dom' && !document.contains(hRef.box)) return;
                window.flowTextBoxes(hRef);
            });
        });
    };

    // --- Link / Unlink / Cancel / Deletion Management ---
    const CHAIN_CURSOR = `url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>') 12 12, crosshair`;

    window.syncTextBoxLinkingUI = function() {
        if (!window.isLinkingTextBox) return;
        document.body.classList.add('linking-mode');
        document.body.style.cursor = CHAIN_CURSOR;
        const paper = document.getElementById('paper');
        if (paper) paper.style.cursor = CHAIN_CURSOR;
        const status = document.getElementById('status-msg');
        if (status) {
            const currPage = getCurrentPageIdxSafe();
            const srcPage = (typeof window.linkingSourcePageIndex === 'number') ? window.linkingSourcePageIndex : currPage;
            status.innerText = (currPage !== srcPage)
                ? `Linking from Page ${srcPage + 1}: select an empty text box on this page (Esc to cancel)...`
                : 'Select an empty text box to link to, or switch pages (Esc to cancel)...';
        }
    };

    window.startTextBoxLinking = function(sourceBox) {
        if (!sourceBox) return false;
        if (!isValidFlowTextBox(sourceBox)) {
            if (typeof DialogSystem !== 'undefined') DialogSystem.alert('Link Text Box', 'Only text boxes can be linked for text flow.');
            return false;
        }
        markFlowRefAsText({ kind: 'dom', box: sourceBox, id: ensureBoxId(sourceBox), pageIndex: getCurrentPageIdxSafe() });
        window.isLinkingTextBox = true;
        window.linkingSourceBox = sourceBox;
        window.linkingSourceId = ensureBoxId(sourceBox);
        window.linkingSourcePageIndex = getCurrentPageIdxSafe();
        window.syncTextBoxLinkingUI();
        return true;
    };

    window.cancelTextBoxLinking = function() {
        window.isLinkingTextBox = false;
        window.linkingSourceBox = null;
        window.linkingSourceId = null;
        window.linkingSourcePageIndex = null;
        document.body.classList.remove('linking-mode');
        document.body.style.cursor = 'default';
        const paper = document.getElementById('paper');
        if (paper) paper.style.cursor = 'default';
        const status = document.getElementById('status-msg');
        if (status && (status.innerText.includes('link') || status.innerText.includes('Linking'))) {
            status.innerText = 'Ready';
        }
    };

    function wouldCreateCycleRefs(sourceRef, targetRef) {
        const visited = new Set([targetRef.id || targetRef.box || targetRef.data]);
        let curr = sourceRef;
        while (curr) {
            const key = curr.id || curr.box || curr.data;
            if (visited.has(key)) return true;
            visited.add(key);
            const prevId = getFlowAttr(curr, 'data-prev-box');
            curr = prevId ? locateFlowBox(prevId) : null;
        }
        return false;
    }

    window.linkTextBoxes = function(sourceBoxOrId, targetBox) {
        const sourceRef = locateFlowBox(sourceBoxOrId || window.linkingSourceBox || window.linkingSourceId);
        const targetRef = locateFlowBox(targetBox);
        window.cancelTextBoxLinking();

        if (!sourceRef || !targetRef || targetRef.kind !== 'dom' || !document.contains(targetRef.box)) {
            return false;
        }

        if (!isValidFlowRef(targetRef)) {
            if (typeof DialogSystem !== 'undefined') DialogSystem.alert('Invalid Selection', 'Please select a text box to link to.');
            return false;
        }

        if (!isValidFlowRef(sourceRef)) {
            if (typeof DialogSystem !== 'undefined') DialogSystem.alert('Link Text Box', 'Source text box is no longer available.');
            return false;
        }

        if (sameFlowRef(sourceRef, targetRef) || wouldCreateCycleRefs(sourceRef, targetRef)) {
            if (typeof DialogSystem !== 'undefined') DialogSystem.alert('Link Text Box', 'Cannot create a circular link back to an earlier or same text box.');
            return false;
        }

        const targetContent = getEditableTextContent(targetRef.box);
        if (!isEditableEmptyOrPlaceholder(targetContent)) {
            if (typeof DialogSystem !== 'undefined') DialogSystem.alert('Link Text Box', 'You need to select an empty text box to pour the text into.');
            return false;
        }

        // Clear placeholder text cleanly before pouring story into targetBox
        if (targetContent && isPlaceholderNode(targetContent)) {
            targetContent.innerHTML = '';
            targetContent.removeAttribute('data-placeholder-default');
            if (targetRef.box && targetRef.box.removeAttribute) {
                targetRef.box.removeAttribute('data-placeholder-default');
            }
        }

        const srcId = ensureFlowRefId(sourceRef);
        const tgtId = ensureFlowRefId(targetRef);
        markFlowRefAsText(sourceRef);
        markFlowRefAsText(targetRef);

        // Detach targetBox from any previous incoming link if it had one (same page or cross-page)
        const targetOldPrevId = getFlowAttr(targetRef, 'data-prev-box');
        if (targetOldPrevId) {
            const oldPrevRef = locateFlowBox(targetOldPrevId);
            if (oldPrevRef && getFlowAttr(oldPrevRef, 'data-next-box') === tgtId) {
                removeFlowAttr(oldPrevRef, 'data-next-box');
            }
            removeFlowAttr(targetRef, 'data-prev-box');
        }

        // Support splicing if sourceBox already had a next box (unless targetBox is already its next)
        const sourceOldNextId = getFlowAttr(sourceRef, 'data-next-box');
        if (sourceOldNextId && sourceOldNextId !== tgtId) {
            const oldNextRef = locateFlowBox(sourceOldNextId);
            if (oldNextRef) {
                let tailRef = targetRef;
                const seen = new Set([tailRef.id || tailRef.box || tailRef.data]);
                while (getFlowAttr(tailRef, 'data-next-box')) {
                    const nxtRef = locateFlowBox(getFlowAttr(tailRef, 'data-next-box'));
                    const nxtKey = nxtRef ? (nxtRef.id || nxtRef.box || nxtRef.data) : null;
                    if (!nxtRef || seen.has(nxtKey)) break;
                    seen.add(nxtKey);
                    tailRef = nxtRef;
                }
                const oldNextKey = oldNextRef.id || oldNextRef.box || oldNextRef.data;
                if (!sameFlowRef(tailRef, oldNextRef) && !seen.has(oldNextKey)) {
                    const tailId = ensureFlowRefId(tailRef);
                    const oldNextIdResolved = ensureFlowRefId(oldNextRef);
                    setFlowAttr(tailRef, 'data-next-box', oldNextIdResolved);
                    setFlowAttr(oldNextRef, 'data-prev-box', tailId);
                } else {
                    removeFlowAttr(oldNextRef, 'data-prev-box');
                }
            }
        }

        setFlowAttr(sourceRef, 'data-next-box', tgtId);
        setFlowAttr(targetRef, 'data-prev-box', srcId);

        // Disable mutually exclusive grow-fit on linked frames so fixed bounds govern flow
        [sourceRef, targetRef].forEach(ref => {
            if (getFlowAttr(ref, 'data-grow-fit') === 'true') {
                removeFlowAttr(ref, 'data-grow-fit');
                if (ref.kind === 'dom' && window.shrinkObserver && ref.box.getAttribute('data-shrink-overflow') !== 'true') {
                    window.shrinkObserver.unobserve(ref.box);
                }
            }
            if (ref.kind === 'dom') {
                observeLinkedTextBox(ref.box);
            }
        });

        const headRef = getTextFlowHeadRef(sourceRef);
        window.flowTextBoxes(headRef);

        if (sourceRef.pageIndex !== targetRef.pageIndex && typeof window.updateSidebar === 'function') {
            window.updateSidebar();
        }
        if (typeof window.updateTextFlowRibbonUI === 'function') {
            window.updateTextFlowRibbonUI(targetRef.box);
        }
        if (typeof window.pushHistory === 'function') {
            window.pushHistory();
        }
        return true;
    };

    function cleanLeadingContinuationMarker(box) {
        const content = getEditableTextContent(box);
        if (!content || !content.firstElementChild) return;
        let ptr = content.firstElementChild;
        while (ptr) {
            ptr.removeAttribute(FLOW_CONT_ATTR);
            ptr = ptr.firstElementChild;
        }
    }

    function cleanLeadingContinuationMarkerOnRef(ref) {
        if (!ref) return;
        if (ref.kind === 'dom') {
            cleanLeadingContinuationMarker(ref.box);
        } else if (ref.data) {
            const hydrated = hydrateSerializedFlowBox(ref.data);
            if (hydrated) {
                cleanLeadingContinuationMarker(hydrated);
                const ec = hydrated.querySelector('.element-content');
                if (ec) ref.data.innerHTML = ec.innerHTML;
            }
        }
    }

    function mergeSerializedHtmlIntoRef(targetRef, fragmentNodes, prepend) {
        if (!targetRef || !fragmentNodes || fragmentNodes.length === 0) return;
        if (targetRef.kind === 'dom') {
            const content = getEditableTextContent(targetRef.box);
            if (!content) return;
            const tmp = document.createElement('div');
            fragmentNodes.forEach(n => tmp.appendChild(n.cloneNode(true)));
            if (prepend) {
                const nextFrag = document.createDocumentFragment();
                while (content.firstChild) nextFrag.appendChild(content.firstChild);
                mergeContinuationNodes(tmp, nextFrag);
                content.innerHTML = '';
                while (tmp.firstChild) content.appendChild(tmp.firstChild);
            } else {
                mergeContinuationNodes(content, tmp);
            }
            content.normalize();
        } else if (targetRef.data) {
            const hydrated = hydrateSerializedFlowBox(targetRef.data);
            if (!hydrated) return;
            const content = getEditableTextContent(hydrated);
            if (!content) return;
            const tmp = document.createElement('div');
            fragmentNodes.forEach(n => tmp.appendChild(n.cloneNode(true)));
            if (prepend) {
                const nextFrag = document.createDocumentFragment();
                while (content.firstChild) nextFrag.appendChild(content.firstChild);
                mergeContinuationNodes(tmp, nextFrag);
                content.innerHTML = '';
                while (tmp.firstChild) content.appendChild(tmp.firstChild);
            } else {
                mergeContinuationNodes(content, tmp);
            }
            content.normalize();
            const ec = hydrated.querySelector('.element-content');
            if (ec) targetRef.data.innerHTML = ec.innerHTML;
        }
    }

    window.unlinkTextBox = function(box) {
        const boxRef = locateFlowBox(box);
        if (!boxRef) return false;
        const nextId = getFlowAttr(boxRef, 'data-next-box');
        const prevId = getFlowAttr(boxRef, 'data-prev-box');

        if (!nextId && !prevId) return false;

        let upstreamHeadRef = null;
        let downstreamHeadRef = null;
        let touchedOffPage = (boxRef.kind === 'data');

        if (nextId) {
            const nextRef = locateFlowBox(nextId);
            removeFlowAttr(boxRef, 'data-next-box');
            if (nextRef) {
                if (nextRef.kind === 'data') touchedOffPage = true;
                removeFlowAttr(nextRef, 'data-prev-box');
                cleanLeadingContinuationMarkerOnRef(nextRef);
                downstreamHeadRef = nextRef;
            }
            upstreamHeadRef = getTextFlowHeadRef(boxRef);
        } else if (prevId) {
            const prevRef = locateFlowBox(prevId);
            removeFlowAttr(boxRef, 'data-prev-box');
            cleanLeadingContinuationMarkerOnRef(boxRef);
            if (prevRef) {
                if (prevRef.kind === 'data') touchedOffPage = true;
                removeFlowAttr(prevRef, 'data-next-box');
                upstreamHeadRef = getTextFlowHeadRef(prevRef);
            }
            downstreamHeadRef = boxRef;
        }

        if (upstreamHeadRef) window.flowTextBoxes(upstreamHeadRef);
        if (downstreamHeadRef) window.flowTextBoxes(downstreamHeadRef);

        [boxRef, upstreamHeadRef, downstreamHeadRef].forEach(r => {
            if (!r) return;
            if (!getFlowAttr(r, 'data-next-box') && !getFlowAttr(r, 'data-prev-box')) {
                removeFlowAttr(r, 'data-text-overflow');
            }
        });

        if (touchedOffPage && typeof window.updateSidebar === 'function') window.updateSidebar();
        if (typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
        if (typeof window.updateTextFlowRibbonUI === 'function' && boxRef.kind === 'dom') window.updateTextFlowRibbonUI(boxRef.box);
        if (typeof window.pushHistory === 'function') window.pushHistory();
        return true;
    };

    function focusBoxForTyping(domBox) {
        if (!domBox || !document.contains(domBox)) return;
        if (typeof window.selectElement === 'function') {
            window.selectElement(domBox);
        }
        const editable = getEditableTextContent(domBox);
        if (!editable) return;
        try {
            editable.focus({ preventScroll: false });
        } catch (e) {
            try { editable.focus(); } catch (_) {}
        }
        try {
            const range = document.createRange();
            range.selectNodeContents(editable);
            range.collapse(false);
            const sel = window.getSelection ? window.getSelection() : null;
            if (sel) {
                sel.removeAllRanges();
                sel.addRange(range);
            }
            if (typeof state !== 'undefined') {
                state.lastRange = range.cloneRange();
            }
        } catch (err) {}
    }

    window.unlinkPreviousTextBox = function(box) {
        const boxRef = locateFlowBox(box);
        if (!boxRef) return false;
        const prevId = getFlowAttr(boxRef, 'data-prev-box');
        if (!prevId) return false;

        let touchedOffPage = (boxRef.kind === 'data');
        const prevRef = locateFlowBox(prevId);
        let upstreamHeadRef = null;

        removeFlowAttr(boxRef, 'data-prev-box');
        cleanLeadingContinuationMarkerOnRef(boxRef);

        if (prevRef) {
            if (prevRef.kind === 'data') touchedOffPage = true;
            removeFlowAttr(prevRef, 'data-next-box');
            upstreamHeadRef = getTextFlowHeadRef(prevRef);
        }

        if (upstreamHeadRef) window.flowTextBoxes(upstreamHeadRef);
        window.flowTextBoxes(boxRef);

        [boxRef, prevRef, upstreamHeadRef].forEach(r => {
            if (!r) return;
            if (!getFlowAttr(r, 'data-next-box') && !getFlowAttr(r, 'data-prev-box')) {
                removeFlowAttr(r, 'data-text-overflow');
            }
        });

        if (touchedOffPage && typeof window.updateSidebar === 'function') window.updateSidebar();
        if (typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
        if (typeof window.updateTextFlowRibbonUI === 'function' && boxRef.kind === 'dom') {
            window.updateTextFlowRibbonUI(boxRef.box);
        }
        if (typeof window.pushHistory === 'function') window.pushHistory();

        if (boxRef.kind === 'dom' && document.contains(boxRef.box)) {
            focusBoxForTyping(boxRef.box);
        }
        return true;
    };

    function isEmptyDownstreamLinkedBox(box) {
        if (!box || !box.getAttribute) return false;
        if (!box.getAttribute('data-prev-box')) return false;
        const content = getEditableTextContent(box);
        if (!content) return false;
        if (content.querySelector && content.querySelector('br, img, svg, table, canvas')) {
            return false;
        }
        return isEditableEmptyOrPlaceholder(content);
    }
    window.isEmptyDownstreamLinkedBox = isEmptyDownstreamLinkedBox;

    function isCustomDialogOpen() {
        const overlay = document.getElementById('custom-dialog-overlay');
        return !!(overlay && overlay.style.display && overlay.style.display !== 'none');
    }

    function findEmptyDownstreamBoxFromTarget(target) {
        if (!target) return null;
        const el = (target.nodeType === 1) ? target : target.parentElement;
        if (!el || !el.closest) return null;
        const editable = el.closest('[contenteditable="true"], .text-content');
        if (!editable) return null;
        const isEditable = Boolean(editable.isContentEditable || (editable.getAttribute && editable.getAttribute('contenteditable') === 'true'));
        if (!isEditable) return null;
        const box = editable.closest('.pub-element');
        if (!box || !isLivePaperFlowEl(box)) return null;
        if (!isEmptyDownstreamLinkedBox(box)) return null;
        return box;
    }

    function promptBreakEmptyDownstreamLink(box) {
        if (!box || !isEmptyDownstreamLinkedBox(box)) return false;
        if (isCustomDialogOpen()) return true;
        if (typeof DialogSystem === 'undefined' || typeof DialogSystem.show !== 'function') return false;

        const title = tr('Linked Text Box');
        const lead = tr('This text box is part of a linked chain.');
        const bodyText = tr('This text box is connected to a previous box. To disconnect it from the previous box and start a new story here, click Break Link. To keep it in the current chain, click Cancel.');
        const confirmLabel = tr('Break Link');

        const contentHtml = `
            <div style="max-width:420px; line-height:1.5; font-size:13.5px;">
                <p style="margin:0 0 10px 0; font-weight:600;">${lead}</p>
                <p style="margin:0; opacity:0.9;">${bodyText}</p>
            </div>
        `;

        DialogSystem.show(title, contentHtml, () => {
            window.unlinkPreviousTextBox(box);
            requestAnimationFrame(() => {
                if (document.contains(box)) {
                    focusBoxForTyping(box);
                }
            });
        }, false, confirmLabel);
        return true;
    }
    window.promptBreakEmptyDownstreamLink = promptBreakEmptyDownstreamLink;

    window.handleLinkedBoxesRemoved = function(removedEls) {
        if (!removedEls || removedEls.length === 0) return;
        const removedSet = new Set(removedEls);
        const removedIds = new Set(removedEls.map(b => b && b.id).filter(Boolean));
        const headsToReflow = new Map();
        let touchedOffPage = false;

        const isRemovedRef = (r) => {
            if (!r) return false;
            if (r.kind === 'dom') return removedSet.has(r.box) || (r.id && removedIds.has(r.id));
            return r.id ? removedIds.has(r.id) : false;
        };

        removedEls.forEach(box => {
            if (!box || !box.getAttribute) return;
            const prevId = box.getAttribute('data-prev-box');
            const nextId = box.getAttribute('data-next-box');
            if (!prevId && !nextId) return;

            // Find nearest surviving prev (same page or cross-page)
            let prevRef = prevId ? locateFlowBox(prevId) : null;
            const seenPrev = new Set();
            while (prevRef && isRemovedRef(prevRef) && !seenPrev.has(prevRef.id || prevRef.box)) {
                seenPrev.add(prevRef.id || prevRef.box);
                const pId = getFlowAttr(prevRef, 'data-prev-box');
                prevRef = pId ? locateFlowBox(pId) : null;
            }

            // Find nearest surviving next (same page or cross-page)
            let nextRef = nextId ? locateFlowBox(nextId) : null;
            const seenNext = new Set();
            while (nextRef && isRemovedRef(nextRef) && !seenNext.has(nextRef.id || nextRef.box)) {
                seenNext.add(nextRef.id || nextRef.box);
                const nId = getFlowAttr(nextRef, 'data-next-box');
                nextRef = nId ? locateFlowBox(nId) : null;
            }

            const boxContent = getEditableTextContent(box);
            const childNodesArr = boxContent ? Array.from(boxContent.childNodes) : [];

            if (prevRef && nextRef) {
                const prevIdRes = ensureFlowRefId(prevRef);
                const nextIdRes = ensureFlowRefId(nextRef);
                setFlowAttr(prevRef, 'data-next-box', nextIdRes);
                setFlowAttr(nextRef, 'data-prev-box', prevIdRes);
                if (prevRef.kind === 'data' || nextRef.kind === 'data') touchedOffPage = true;
                if (childNodesArr.length > 0) {
                    mergeSerializedHtmlIntoRef(prevRef, childNodesArr, false);
                }
                const hRef = getTextFlowHeadRef(prevRef);
                if (hRef) headsToReflow.set(ensureFlowRefId(hRef) || hRef.id, hRef);
            } else if (prevRef) {
                removeFlowAttr(prevRef, 'data-next-box');
                if (prevRef.kind === 'data') touchedOffPage = true;
                if (childNodesArr.length > 0) {
                    mergeSerializedHtmlIntoRef(prevRef, childNodesArr, false);
                }
                const hRef = getTextFlowHeadRef(prevRef);
                if (hRef) headsToReflow.set(ensureFlowRefId(hRef) || hRef.id, hRef);
            } else if (nextRef) {
                removeFlowAttr(nextRef, 'data-prev-box');
                cleanLeadingContinuationMarkerOnRef(nextRef);
                if (nextRef.kind === 'data') touchedOffPage = true;
                if (childNodesArr.length > 0) {
                    mergeSerializedHtmlIntoRef(nextRef, childNodesArr, true);
                }
                headsToReflow.set(ensureFlowRefId(nextRef) || nextRef.id, nextRef);
            }

            box.removeAttribute('data-prev-box');
            box.removeAttribute('data-next-box');
            box.removeAttribute('data-text-overflow');
        });

        headsToReflow.forEach(hRef => {
            if (!isRemovedRef(hRef)) {
                window.flowTextBoxes(hRef);
            }
        });
        if (touchedOffPage && typeof window.updateSidebar === 'function') {
            window.updateSidebar();
        }
    };

    function collectLinkedChainRefsForElements(els) {
        const list = Array.isArray(els) ? els : (els ? [els] : []);
        const seenKeys = new Set();
        const refs = [];
        const pageSet = new Set();
        let linkedTriggerCount = 0;

        list.forEach(el => {
            if (!el || !el.getAttribute) return;
            if (!el.getAttribute('data-next-box') && !el.getAttribute('data-prev-box')) return;
            linkedTriggerCount++;
            const headRef = getTextFlowHeadRef(el);
            const chainRefs = getTextFlowChainRefs(headRef);
            chainRefs.forEach(r => {
                const key = r.id || (r.kind === 'dom' ? r.box : r.data);
                if (key && !seenKeys.has(key)) {
                    seenKeys.add(key);
                    refs.push(r);
                    if (typeof r.pageIndex === 'number') pageSet.add(r.pageIndex + 1);
                }
            });
        });

        return {
            hasLinked: refs.length > 0 && linkedTriggerCount > 0,
            chainRefs: refs,
            totalLinkedCount: refs.length,
            pageNumbers: Array.from(pageSet).sort((a, b) => a - b)
        };
    }

    window.getLinkedChainInfoForElements = function(els) {
        return collectLinkedChainRefsForElements(els);
    };

    window.deleteAllLinkedTextBoxes = function(els) {
        const list = Array.isArray(els) ? els : (els ? [els] : []);
        const info = collectLinkedChainRefsForElements(list);
        const currPageIdx = getCurrentPageIdxSafe();
        const offPageIdsByPage = new Map();
        const domToRemove = new Set();

        info.chainRefs.forEach(r => {
            if (r.kind === 'dom' && r.box) {
                domToRemove.add(r.box);
            } else if (r.kind === 'data' && r.id && typeof r.pageIndex === 'number') {
                if (!offPageIdsByPage.has(r.pageIndex)) offPageIdsByPage.set(r.pageIndex, new Set());
                offPageIdsByPage.get(r.pageIndex).add(r.id);
            }
        });

        list.forEach(el => {
            if (el && el.nodeType === 1) domToRemove.add(el);
        });

        domToRemove.forEach(el => {
            if (el && el.remove) el.remove();
        });

        let touchedOffPage = false;
        if (typeof state !== 'undefined' && Array.isArray(state.pages)) {
            offPageIdsByPage.forEach((idSet, pIdx) => {
                if (pIdx === currPageIdx) return;
                const page = state.pages[pIdx];
                if (page && Array.isArray(page.elements)) {
                    const beforeLen = page.elements.length;
                    page.elements = page.elements.filter(item => !item || !idSet.has(item.id));
                    if (page.elements.length !== beforeLen) touchedOffPage = true;
                }
            });
        }

        if (typeof state !== 'undefined') {
            state.selectedEl = null;
            state.multiSelected = [];
        }
        const ft = (typeof floatToolbar !== 'undefined' ? floatToolbar : null) || document.getElementById('float-toolbar');
        if (ft) ft.style.display = 'none';
        const waFt = document.getElementById('wa-float-toolbar');
        if (waFt) waFt.style.display = 'none';
        if (window.ProgressBarEngine && typeof window.ProgressBarEngine.hideToolbar === 'function') {
            window.ProgressBarEngine.hideToolbar();
        }
        const status = document.getElementById('status-msg');
        if (status) status.innerText = 'Ready';

        if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
        if (touchedOffPage && typeof window.updateSidebar === 'function') window.updateSidebar();
        if (typeof window.pushHistory === 'function') window.pushHistory();
        if (typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
        return true;
    };

    // --- Ribbon Sync Helper ---
    window.updateTextFlowRibbonUI = function(el) {
        const unlinkBtn = document.getElementById('btn-unlink-textbox');
        const linkBtn = document.getElementById('btn-link-textbox');
        const target = el || (typeof state !== 'undefined' ? state.selectedEl : null);
        const isLinked = !!(target && (target.getAttribute('data-next-box') || target.getAttribute('data-prev-box')));
        const hasForward = !!(target && target.getAttribute('data-next-box'));

        if (linkBtn) {
            linkBtn.classList.toggle('active', hasForward);
        }
        if (unlinkBtn) {
            unlinkBtn.style.opacity = isLinked ? '1' : '0.45';
            unlinkBtn.style.pointerEvents = isLinked ? 'auto' : 'none';
            unlinkBtn.title = hasForward ? 'Break Forward Text Flow Link' : (isLinked ? 'Break Text Flow Link' : 'Break Text Flow Link (Not Linked)');
        }
    };

    function navigateToLinkedBox(targetRef) {
        if (!targetRef) return;
        if (targetRef.kind === 'dom' && document.contains(targetRef.box)) {
            if (typeof window.selectElement === 'function') window.selectElement(targetRef.box);
            return;
        }
        if (typeof targetRef.pageIndex === 'number' && typeof window.switchPage === 'function') {
            window.switchPage(targetRef.pageIndex);
            requestAnimationFrame(() => {
                const switchedEl = targetRef.id ? document.getElementById(targetRef.id) : null;
                if (switchedEl && typeof window.selectElement === 'function') {
                    window.selectElement(switchedEl);
                }
            });
        }
    }

    // --- Visual Chain Overlay Connectors, Cross-Page Badges & Overflow Indicators ---
    window.renderTextFlowOverlays = function(overlayContainer) {
        if (!overlayContainer) return;
        const paper = document.getElementById('paper');
        if (!paper) return;

        overlayContainer.querySelectorAll('.op-textflow-overlay').forEach(n => n.remove());

        let activeEl = (typeof state !== 'undefined') ? state.selectedEl : null;
        if (!activeEl && typeof state !== 'undefined' && state.multiSelected && state.multiSelected.length === 1) {
            activeEl = state.multiSelected[0];
        }
        if (!activeEl || !document.contains(activeEl)) return;
        if (!activeEl.getAttribute('data-next-box') && !activeEl.getAttribute('data-prev-box')) return;

        const headRef = getTextFlowHeadRef(activeEl);
        const chainRefs = getTextFlowChainRefs(headRef);
        if (chainRefs.length < 2) return;

        const currPageIdx = getCurrentPageIdxSafe();
        const svgNS = 'http://www.w3.org/2000/svg';
        const layer = document.createElement('div');
        layer.className = 'op-textflow-overlay';
        // Layer above .selected-overlay (999999) so cross-page navigation badges are never blocked by selection border drag bars
        layer.style.cssText = 'position:absolute; inset:0; width:100%; height:100%; pointer-events:none; z-index:1000020;';

        const svg = document.createElementNS(svgNS, 'svg');
        svg.setAttribute('width', paper.style.width || String(paper.clientWidth));
        svg.setAttribute('height', paper.style.height || String(paper.clientHeight));
        svg.style.cssText = 'position:absolute; inset:0; width:100%; height:100%; overflow:visible; pointer-events:none;';

        const defs = document.createElementNS(svgNS, 'defs');
        const marker = document.createElementNS(svgNS, 'marker');
        marker.setAttribute('id', 'op-flow-arrowhead');
        marker.setAttribute('viewBox', '0 0 10 10');
        marker.setAttribute('refX', '8');
        marker.setAttribute('refY', '5');
        marker.setAttribute('markerWidth', '7');
        marker.setAttribute('markerHeight', '7');
        marker.setAttribute('orient', 'auto-start-reverse');
        const mPath = document.createElementNS(svgNS, 'path');
        mPath.setAttribute('d', 'M 0 1 L 9 5 L 0 9 z');
        mPath.setAttribute('fill', '#007670');
        marker.appendChild(mPath);
        defs.appendChild(marker);
        svg.appendChild(defs);

        for (let i = 0; i < chainRefs.length - 1; i++) {
            const r1 = chainRefs[i];
            const r2 = chainRefs[i + 1];
            if (r1.kind !== 'dom' || r2.kind !== 'dom') continue;
            if (r1.pageIndex !== currPageIdx || r2.pageIndex !== currPageIdx) continue;
            if (!isLivePaperFlowEl(r1.box) || !isLivePaperFlowEl(r2.box)) continue;

            const b1 = r1.box;
            const b2 = r2.box;

            const x1 = (parseFloat(b1.style.left) || b1.offsetLeft) + (parseFloat(b1.style.width) || b1.offsetWidth);
            const y1 = (parseFloat(b1.style.top) || b1.offsetTop) + (parseFloat(b1.style.height) || b1.offsetHeight) - 14;
            const x2 = (parseFloat(b2.style.left) || b2.offsetLeft);
            const y2 = (parseFloat(b2.style.top) || b2.offsetTop) + 14;

            const cxOffset = Math.max(40, Math.abs(x2 - x1) * 0.45);
            const path = document.createElementNS(svgNS, 'path');
            path.setAttribute('d', `M ${x1} ${y1} C ${x1 + cxOffset} ${y1}, ${x2 - cxOffset} ${y2}, ${x2} ${y2}`);
            path.setAttribute('fill', 'none');
            path.setAttribute('stroke', '#007670');
            path.setAttribute('stroke-width', '2');
            path.setAttribute('stroke-dasharray', '6 4');
            path.setAttribute('opacity', '0.85');
            path.setAttribute('marker-end', 'url(#op-flow-arrowhead)');
            svg.appendChild(path);
        }

        layer.appendChild(svg);

        const bindPillNavigation = (pillEl, targetRef) => {
            let lastHandledTs = 0;
            pillEl.className = 'op-textflow-pill';
            pillEl.addEventListener('pointerdown', (ev) => {
                ev.stopPropagation();
                ev.preventDefault();
            });
            pillEl.addEventListener('mousedown', (ev) => {
                if (ev.button !== 0) return;
                ev.stopPropagation();
                ev.preventDefault();
                lastHandledTs = Date.now();
                navigateToLinkedBox(targetRef);
            });
            pillEl.addEventListener('click', (ev) => {
                ev.stopPropagation();
                ev.preventDefault();
                if (Date.now() - lastHandledTs > 250) {
                    navigateToLinkedBox(targetRef);
                }
            });
        };

        // Outline on-page linked frames, add step chips (1, 2, 3...), and cross-page navigation pills
        chainRefs.forEach((itemRef, idx) => {
            if (itemRef.kind !== 'dom' || itemRef.pageIndex !== currPageIdx || !isLivePaperFlowEl(itemRef.box)) return;
            const b = itemRef.box;
            const l = parseFloat(b.style.left) || b.offsetLeft;
            const t = parseFloat(b.style.top) || b.offsetTop;
            const w = parseFloat(b.style.width) || b.offsetWidth;
            const h = parseFloat(b.style.height) || b.offsetHeight;

            if (b !== activeEl) {
                const outline = document.createElement('div');
                outline.style.cssText = `position:absolute; left:${l}px; top:${t}px; width:${w}px; height:${h}px; transform:${b.style.transform || 'none'}; border:1.5px dashed rgba(0,118,112,0.75); box-sizing:border-box; pointer-events:none;`;
                layer.appendChild(outline);
            }

            const colorPillEl = (b === activeEl) ? overlayContainer.querySelector('.selected-overlay .op-floating-css-color-pill') : null;
            const hasTopLeftColorPill = !!(colorPillEl && colorPillEl.style.display !== 'none');

            const prevRef = idx > 0 ? chainRefs[idx - 1] : null;
            if (prevRef && prevRef.pageIndex !== currPageIdx) {
                const prevPill = document.createElement('div');
                prevPill.title = `Flows from Page ${prevRef.pageIndex + 1} (click to jump)`;
                let prevLeft = l;
                let prevTop = t - 22;
                if (hasTopLeftColorPill) {
                    if (l >= 54) {
                        prevLeft = l - 52;
                        prevTop = t;
                    } else {
                        prevLeft = l;
                        prevTop = t + h + 4;
                    }
                }
                prevPill.style.cssText = `position:absolute; left:${prevLeft}px; top:${prevTop}px; height:18px; padding:0 7px; border-radius:9px; background:#0f766e; color:#fff; font:700 10px/18px 'Segoe UI',sans-serif; pointer-events:auto; cursor:pointer; z-index:1000025; box-shadow:0 1px 4px rgba(0,0,0,0.28); user-select:none;`;
                prevPill.textContent = `\u2190 P${prevRef.pageIndex + 1}`;
                bindPillNavigation(prevPill, prevRef);
                layer.appendChild(prevPill);
            }

            const nextRef = idx < chainRefs.length - 1 ? chainRefs[idx + 1] : null;
            if (nextRef && nextRef.pageIndex !== currPageIdx) {
                const nextPill = document.createElement('div');
                nextPill.title = `Continues on Page ${nextRef.pageIndex + 1} (click to jump)`;
                nextPill.style.cssText = `position:absolute; left:${Math.max(l, l + w - 66)}px; top:${t + h + 4}px; height:18px; padding:0 7px; border-radius:9px; background:#0f766e; color:#fff; font:700 10px/18px 'Segoe UI',sans-serif; pointer-events:auto; cursor:pointer; z-index:1000025; box-shadow:0 1px 4px rgba(0,0,0,0.28); user-select:none;`;
                nextPill.textContent = `#${idx + 1} \u2192 P${nextRef.pageIndex + 1}`;
                bindPillNavigation(nextPill, nextRef);
                layer.appendChild(nextPill);
            } else {
                const chip = document.createElement('div');
                chip.title = `Linked Story Box #${idx + 1}`;
                chip.style.cssText = `position:absolute; left:${Math.max(l, l + w - 22)}px; top:${t + h + 4}px; min-width:18px; height:18px; padding:0 5px; border-radius:9px; background:${b.getAttribute('data-text-overflow') === 'true' ? '#dc2626' : '#007670'}; color:#fff; font:700 10px/18px 'Segoe UI',sans-serif; text-align:center; pointer-events:auto; cursor:pointer; z-index:1000025; box-shadow:0 1px 4px rgba(0,0,0,0.28); user-select:none;`;
                chip.textContent = (b.getAttribute('data-text-overflow') === 'true') ? `${idx + 1}+` : `${idx + 1}`;
                bindPillNavigation(chip, itemRef);
                layer.appendChild(chip);
            }
        });

        overlayContainer.appendChild(layer);
    };

    // --- Unified Event Listeners ---
    if (!window._textFlowListenersInstalled) {
        window._textFlowListenersInstalled = true;

        const BLOCKED_EMPTY_DOWNSTREAM_INPUT_TYPES = new Set([
            'insertText',
            'insertParagraph',
            'insertLineBreak',
            'insertFromPaste',
            'insertFromPasteAsQuotation',
            'insertFromDrop',
            'insertCompositionText',
            'insertFromComposition',
            'insertReplacementText'
        ]);

        window.addEventListener('beforeinput', function(e) {
            if (window._isFlowingText) return;
            if (!e.inputType || !BLOCKED_EMPTY_DOWNSTREAM_INPUT_TYPES.has(e.inputType)) return;
            const box = findEmptyDownstreamBoxFromTarget(e.target);
            if (!box) return;
            e.preventDefault();
            e.stopPropagation();
            promptBreakEmptyDownstreamLink(box);
        }, true);

        window.addEventListener('keydown', function(e) {
            if (window._isFlowingText) return;
            if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
            const isPrintable = typeof e.key === 'string' && e.key.length === 1;
            const isEnter = e.key === 'Enter';
            if (!isPrintable && !isEnter) return;
            const box = findEmptyDownstreamBoxFromTarget(e.target);
            if (!box) return;
            e.preventDefault();
            e.stopPropagation();
            promptBreakEmptyDownstreamLink(box);
        }, true);

        window.addEventListener('paste', function(e) {
            if (window._isFlowingText) return;
            const box = findEmptyDownstreamBoxFromTarget(e.target);
            if (!box) return;
            e.preventDefault();
            e.stopPropagation();
            promptBreakEmptyDownstreamLink(box);
        }, true);

        window.addEventListener('dblclick', function(e) {
            if (window._isFlowingText) return;
            const box = findEmptyDownstreamBoxFromTarget(e.target);
            if (!box) return;
            e.preventDefault();
            e.stopPropagation();
            promptBreakEmptyDownstreamLink(box);
        }, true);

        window.addEventListener('input', function(e) {
            if (window._isFlowingText) return;
            if (e.target && e.target.isContentEditable) {
                const box = e.target.closest ? e.target.closest('.pub-element') : null;
                if (box && (box.getAttribute('data-next-box') || box.getAttribute('data-prev-box'))) {
                    if (box.getAttribute('data-prev-box')) {
                        window._pendingUpstreamFollowBox = box;
                    }
                    window.scheduleTextFlow(box, 16);
                }
            }
        });

        window.addEventListener('paste', function(e) {
            if (window._isFlowingText) return;
            if (e.target && e.target.isContentEditable) {
                const box = e.target.closest ? e.target.closest('.pub-element') : null;
                if (box && (box.getAttribute('data-next-box') || box.getAttribute('data-prev-box'))) {
                    if (box.getAttribute('data-prev-box')) {
                        window._pendingUpstreamFollowBox = box;
                    }
                    window.scheduleTextFlow(box, 20);
                }
            }
        });

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => window.initTextFlowLinks());
        } else {
            window.initTextFlowLinks();
        }
    }
})();
