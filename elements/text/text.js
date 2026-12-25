// Open Publisher Text Engine (v5.24.2)
// --- FONT DROPDOWN KEYBOARD NAVIGATION ---
let fontNavState = {
    lastSearchedChar: null,
    matchIndex: 0,
    highlightedItem: null
};

window.resetFontNavState = function() {
    fontNavState.lastSearchedChar = null;
    fontNavState.matchIndex = 0;
    if (fontNavState.highlightedItem) {
        fontNavState.highlightedItem.classList.remove('highlighted');
        fontNavState.highlightedItem = null;
    }
    document.querySelectorAll('.font-item.highlighted').forEach(el => el.classList.remove('highlighted'));
    if (typeof hideOpFontFallbackTooltip === 'function') hideOpFontFallbackTooltip();
};

function getActiveFontDropdown() {
    const ribbonMenu = document.getElementById('op-ribbon-font-list');
    if (ribbonMenu && ribbonMenu.style.display === 'block') return ribbonMenu;
    const floatMenu = document.getElementById('op-float-font-list');
    if (floatMenu && floatMenu.style.display === 'block') return floatMenu;
    return null;
}

window.highlightFontItem = function(activeMenu, item, scroll = true) {
    if (!item || !activeMenu) return;
    if (fontNavState.highlightedItem) {
        fontNavState.highlightedItem.classList.remove('highlighted');
    }
    activeMenu.querySelectorAll('.font-item.highlighted').forEach(el => el.classList.remove('highlighted'));
    item.classList.add('highlighted');
    fontNavState.highlightedItem = item;
    if (scroll) {
        item.scrollIntoView({ block: 'nearest' });
    }
};

function handleFontDropdownKeyDown(e) {
    const activeMenu = getActiveFontDropdown();
    if (!activeMenu) return;

    const isSearchInput = !!(e.target && e.target.classList && e.target.classList.contains('vf-dropdown-search'));

    // 1. Escape: Close dropdown
    if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        activeMenu.style.display = 'none';
        window.resetFontNavState();
        return;
    }

    if (isSearchInput && e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Enter') {
        return;
    }

    // 2. Enter: Commit selection
    if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        if (fontNavState.highlightedItem) {
            fontNavState.highlightedItem.click();
        } else {
            activeMenu.style.display = 'none';
        }
        window.resetFontNavState();
        return;
    }

    const allItems = Array.from(activeMenu.querySelectorAll('.font-item')).filter(el => !el.classList.contains('vf-filter-hidden') && el.style.display !== 'none');
    if (allItems.length === 0) return;

    // 3. Arrow Down: Next item
    if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        let currentIndex = fontNavState.highlightedItem ? allItems.indexOf(fontNavState.highlightedItem) : -1;
        let nextIndex = (currentIndex + 1) % allItems.length;
        window.highlightFontItem(activeMenu, allItems[nextIndex]);
        fontNavState.lastSearchedChar = null;
        return;
    }

    // 4. Arrow Up: Previous item
    if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        let currentIndex = fontNavState.highlightedItem ? allItems.indexOf(fontNavState.highlightedItem) : 0;
        let prevIndex = (currentIndex - 1 + allItems.length) % allItems.length;
        window.highlightFontItem(activeMenu, allItems[prevIndex]);
        fontNavState.lastSearchedChar = null;
        return;
    }

    // 5. Letter key: Jump and cycle through fonts starting with that letter
    if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey && /^[a-zA-Z]$/.test(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        const char = e.key.toUpperCase();
        const matchingItems = allItems.filter(item => ((item.dataset && item.dataset.fontName) || item.innerText).trim().toUpperCase().startsWith(char));
        if (matchingItems.length === 0) return;

        if (char === fontNavState.lastSearchedChar && matchingItems.includes(fontNavState.highlightedItem)) {
            // Cycle to the next font starting with the same letter
            fontNavState.matchIndex = (matchingItems.indexOf(fontNavState.highlightedItem) + 1) % matchingItems.length;
        } else {
            // New letter or first press of this letter
            fontNavState.lastSearchedChar = char;
            fontNavState.matchIndex = 0;
        }

        const targetItem = matchingItems[fontNavState.matchIndex];
        window.highlightFontItem(activeMenu, targetItem);
    }
}

let fontKeyNavInitialized = false;
function initFontDropdownKeyNav() {
    if (fontKeyNavInitialized) return;
    window.addEventListener('keydown', handleFontDropdownKeyDown, true);
    fontKeyNavInitialized = true;
}

// --- UNIFIED PRESERVED PARTIAL-TEXT SELECTION & GHOST HIGHLIGHT (v5.31.11) ---
(function installTextSelectionKeeper() {
    if (typeof window === 'undefined' || window.TextSelectionKeeper) return;

    const HIGHLIGHT_NAME = 'op-saved-selection';
    const OVERLAY_ID = 'op-saved-selection-overlay';
    const TOOLBAR_CONTROL_SELECTOR = [
        'input',
        'select',
        'textarea',
        '.ribbon-container',
        '#ribbon-container',
        '#float-toolbar',
        '.custom-dropdown',
        '.vf-dropdown-controls',
        '.vf-dropdown-search',
        '.modern-spinner',
        '.spin-btns',
        '#font-size',
        '#ctx-font-size-text',
        '#ctx-font-size-wa',
        '#float-size-btn',
        '#float-size-list',
        '.font-picker-container',
        '.op-vf-popover',
        '.op-vf-modal-window',
        '#op-thesaurus-sidebar'
    ].join(', ');

    let savedRange = null;
    let savedEditable = null;
    let savedPubEl = null;
    let pendingToolbarFocusUntil = 0;

    function getEditableHost(node) {
        if (!node || !node.isConnected) return null;
        const el = node.nodeType === 3 ? node.parentNode : node;
        if (!el || !el.closest) return null;
        const ed = el.closest('[contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]');
        if (!ed) return null;
        if (typeof document !== 'undefined' && document.getElementById('paper')) {
            return ed.closest('#paper') ? ed : null;
        }
        return ed;
    }

    function isRangeConnectedIn(range, root) {
        if (!range || !root) return false;
        const sc = range.startContainer;
        const ec = range.endContainer;
        if (!sc || !ec || !sc.isConnected || !ec.isConnected) return false;
        const se = sc.nodeType === 3 ? sc.parentNode : sc;
        const ee = ec.nodeType === 3 ? ec.parentNode : ec;
        return !!(se && ee && root.contains(se) && root.contains(ee));
    }

    function isRangeInPaperEditable(range) {
        if (!range) return null;
        const sEd = getEditableHost(range.startContainer);
        const eEd = getEditableHost(range.endContainer);
        return (sEd && eEd && sEd === eEd) ? sEd : null;
    }

    function isToolbarControlNode(el) {
        if (!el || el.nodeType !== 1) return false;
        if (el.closest && el.closest('#paper') && !el.closest('.op-hf-hover-pill')) {
            return false;
        }
        const tag = el.tagName ? el.tagName.toUpperCase() : '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
            return true;
        }
        return !!(el.closest && el.closest(TOOLBAR_CONTROL_SELECTOR));
    }

    function isProtectedFocusActive() {
        if (Date.now() < pendingToolbarFocusUntil) return true;
        if (typeof document === 'undefined') return false;
        return isToolbarControlNode(document.activeElement);
    }

    function isEditableFocused() {
        if (!savedEditable || typeof document === 'undefined') return false;
        const ae = document.activeElement;
        if (!ae) return false;
        return ae === savedEditable || (typeof savedEditable.contains === 'function' && savedEditable.contains(ae));
    }

    function removeFallbackOverlay() {
        if (typeof document === 'undefined') return;
        const existing = document.getElementById(OVERLAY_ID);
        if (existing && existing.parentNode) {
            existing.parentNode.removeChild(existing);
        }
    }

    function hideGhost() {
        if (typeof CSS !== 'undefined' && CSS.highlights && typeof CSS.highlights.delete === 'function') {
            try { CSS.highlights.delete(HIGHLIGHT_NAME); } catch (e) {}
        }
        removeFallbackOverlay();
    }

    function syncGhost() {
        if (!savedRange || savedRange.collapsed || !savedEditable || !savedEditable.isConnected || !isRangeConnectedIn(savedRange, savedEditable)) {
            hideGhost();
            return;
        }
        if (isEditableFocused()) {
            hideGhost();
            return;
        }

        if (typeof CSS !== 'undefined' && CSS.highlights && typeof CSS.highlights.set === 'function' && typeof Highlight === 'function') {
            try {
                CSS.highlights.set(HIGHLIGHT_NAME, new Highlight(savedRange));
                removeFallbackOverlay();
                return;
            } catch (e) {}
        }

        if (typeof document === 'undefined' || !document.body || typeof savedRange.getClientRects !== 'function') {
            return;
        }
        const rects = Array.from(savedRange.getClientRects()).filter(r => r && r.width > 0.5 && r.height > 0.5);
        if (rects.length === 0) {
            removeFallbackOverlay();
            return;
        }
        let overlay = document.getElementById(OVERLAY_ID);
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.id = OVERLAY_ID;
            overlay.setAttribute('aria-hidden', 'true');
            document.body.appendChild(overlay);
        }
        overlay.innerHTML = '';
        rects.forEach(r => {
            const box = document.createElement('div');
            box.className = 'op-saved-sel-rect';
            box.style.left = r.left + 'px';
            box.style.top = r.top + 'px';
            box.style.width = r.width + 'px';
            box.style.height = r.height + 'px';
            overlay.appendChild(box);
        });
    }

    function isFullEditableSelection(editableEl, range) {
        if (!editableEl || !range || range.collapsed) return false;
        const normRange = String(range.toString() || '').replace(/\s+/g, ' ').trim();
        const normAll = String(editableEl.textContent || '').replace(/\s+/g, ' ').trim();
        if (!normAll || normRange.length < normAll.length) return false;
        return normRange === normAll;
    }

    function clear() {
        savedRange = null;
        savedEditable = null;
        savedPubEl = null;
        if (typeof state !== 'undefined') {
            state.lastRange = null;
        }
        hideGhost();
    }

    function setRange(range, editableEl, pubEl) {
        if (!range || range.collapsed) return false;
        const resolvedEd = editableEl || isRangeInPaperEditable(range);
        if (!resolvedEd || !isRangeConnectedIn(range, resolvedEd)) return false;
        savedRange = range.cloneRange();
        savedEditable = resolvedEd;
        savedPubEl = pubEl || (resolvedEd.closest ? resolvedEd.closest('.pub-element') : null) || (typeof state !== 'undefined' ? state.selectedEl : null);
        if (typeof state !== 'undefined') {
            state.lastRange = savedRange.cloneRange();
        }
        syncGhost();
        return true;
    }

    function capture(allowCollapsed = false) {
        if (typeof window === 'undefined' || typeof window.getSelection !== 'function') return false;
        if (typeof state !== 'undefined' && state.isProgrammaticUpdate) return false;
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) {
            if (isProtectedFocusActive()) {
                syncGhost();
            }
            return false;
        }
        const r = sel.getRangeAt(0);
        const host = isRangeInPaperEditable(r);
        if (!host) {
            if (isProtectedFocusActive()) {
                syncGhost();
            }
            return false;
        }
        if (!r.collapsed) {
            return setRange(r, host, host.closest ? host.closest('.pub-element') : null);
        }
        if (allowCollapsed && Date.now() >= pendingToolbarFocusUntil && !isProtectedFocusActive()) {
            // Explicit collapsed click inside the editable text box clears saved partial selection
            if (savedEditable === host || !savedEditable) {
                clear();
            }
        }
        return false;
    }

    function resolveEditable(targetEl) {
        if (!targetEl) return savedEditable;
        const ed = targetEl.querySelector
            ? (targetEl.querySelector('[contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]') ||
               (targetEl.getAttribute && targetEl.getAttribute('contenteditable') === 'true' ? targetEl : null) ||
               targetEl.querySelector('.element-content > div') ||
               targetEl.querySelector('.element-content'))
            : null;
        return ed || targetEl;
    }

    function getValidRange(targetEl) {
        const root = targetEl || savedEditable || (typeof document !== 'undefined' ? document.getElementById('paper') : null);
        if (isProtectedFocusActive() && savedRange && !savedRange.collapsed && root && isRangeConnectedIn(savedRange, root)) {
            return savedRange.cloneRange();
        }
        const sel = (typeof window !== 'undefined' && typeof window.getSelection === 'function') ? window.getSelection() : null;
        if (sel && sel.rangeCount > 0) {
            const live = sel.getRangeAt(0);
            if (!live.collapsed && root && isRangeConnectedIn(live, root)) {
                return live.cloneRange();
            }
        }
        if (savedRange && !savedRange.collapsed && root && isRangeConnectedIn(savedRange, root)) {
            return savedRange.cloneRange();
        }
        if (typeof state !== 'undefined' && state.lastRange && !state.lastRange.collapsed && root && isRangeConnectedIn(state.lastRange, root)) {
            return state.lastRange.cloneRange();
        }
        return null;
    }

    function wireEvents() {
        if (typeof document === 'undefined' || window._opTextSelectionKeeperWired) return;
        window._opTextSelectionKeeperWired = true;

        const onPreToolbarPointer = (e) => {
            if (!e || !e.target) return;
            if (isToolbarControlNode(e.target)) {
                pendingToolbarFocusUntil = Date.now() + 280;
                capture(false);
            }
        };
        document.addEventListener('pointerdown', onPreToolbarPointer, true);
        document.addEventListener('mousedown', onPreToolbarPointer, true);

        document.addEventListener('focusin', (e) => {
            if (!e || !e.target) return;
            if (isToolbarControlNode(e.target)) {
                pendingToolbarFocusUntil = Date.now() + 280;
                capture(false);
                syncGhost();
            } else if (getEditableHost(e.target)) {
                hideGhost();
            }
        }, true);

        document.addEventListener('selectionchange', () => {
            if (window._opBootSelectionChangeActive) return;
            if (typeof state !== 'undefined' && state.isProgrammaticUpdate) return;
            if (isProtectedFocusActive()) {
                syncGhost();
                return;
            }
            capture(true);
        });

        document.addEventListener('mouseup', (e) => {
            if (e && e.target && getEditableHost(e.target)) {
                capture(true);
            }
        });

        document.addEventListener('keyup', (e) => {
            if (e && e.target && getEditableHost(e.target)) {
                capture(true);
            }
        });

        if (typeof window.addEventListener === 'function') {
            window.addEventListener('resize', () => {
                if (typeof document !== 'undefined' && document.getElementById(OVERLAY_ID)) {
                    syncGhost();
                }
            }, { passive: true });
        }
        const vp = document.getElementById('viewport');
        if (vp && typeof vp.addEventListener === 'function') {
            vp.addEventListener('scroll', () => {
                if (typeof document !== 'undefined' && document.getElementById(OVERLAY_ID)) {
                    syncGhost();
                }
            }, { passive: true });
        }
    }

    wireEvents();

    window.TextSelectionKeeper = {
        capture,
        setRange,
        getValidRange,
        isFullEditableSelection,
        isProtectedFocusActive,
        isToolbarControlNode,
        resolveEditable,
        syncGhost,
        hideGhost,
        clear,
        getState() {
            return { range: savedRange, editable: savedEditable, pubEl: savedPubEl };
        }
    };
})();

// --- DOCUMENT FONTS EXTRACTION & DROPDOWN MANAGEMENT (v5.17.10) ---
let _lastDocFontsKey = null;

function getDocumentFonts() {
    const used = new Set();
    const fontLookup = new Map();
    if (typeof fontList !== 'undefined' && Array.isArray(fontList)) {
        fontList.forEach(f => fontLookup.set(f.toLowerCase(), f));
    }

    const GENERIC_FONTS = new Set([
        'sans-serif', 'serif', 'monospace', 'cursive', 'fantasy',
        'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'ui-rounded',
        'inherit', 'initial', 'unset', 'auto', 'none', 'var(--ui-theme-font)'
    ]);
    const INTERNAL_FALLBACK_RE = /^op-.*-fallback$/i;

    const cleanFontName = (raw) => {
        if (!raw || typeof raw !== 'string') return null;
        let cleaned = raw.replace(/&quot;/g, '').replace(/&#39;/g, '').replace(/&apos;/g, '').replace(/["']/g, '').trim();
        if (!cleaned) return null;
        const low = cleaned.toLowerCase();
        // Ignore generic CSS fallback keywords and internal OP fallback identifiers
        if (GENERIC_FONTS.has(low) || INTERNAL_FALLBACK_RE.test(cleaned)) return null;
        // If matches known font list, use canonical casing
        if (fontLookup.has(low)) return fontLookup.get(low);
        // Filter out CSS declarations, measurements, or color codes
        if (/\d+px|\d+pt|!important|rgba?\(|#|;|:|\//i.test(cleaned)) return null;
        // Clean single font name (capitalize words)
        return cleaned.replace(/\b[a-z]/g, c => c.toUpperCase());
    };

    const addFontStack = (stack) => {
        if (!stack || typeof stack !== 'string') return;
        // Normalize any encoded quotes
        const normalized = stack.replace(/&quot;/g, "'").replace(/&#39;/g, "'");
        const parts = normalized.split(',');
        for (const p of parts) {
            const rawPrimary = p.replace(/&quot;/g, '').replace(/&#39;/g, '').replace(/&apos;/g, '').replace(/["']/g, '').trim();
            if (!rawPrimary) continue;
            if (GENERIC_FONTS.has(rawPrimary.toLowerCase())) continue;
            if (INTERNAL_FALLBACK_RE.test(rawPrimary)) break;

            const font = cleanFontName(p);
            if (font) {
                used.add(fontLookup.has(font.toLowerCase()) ? fontLookup.get(font.toLowerCase()) : font);
            }
            break; // Strictly consider only the primary (first non-generic) font token
        }
    };

    // 1. Scan live elements on the active paper canvas
    if (typeof paper !== 'undefined' && paper) {
        const elements = paper.querySelectorAll('.pub-element');
        elements.forEach(el => {
            // Check direct element style
            if (el.style && el.style.fontFamily) {
                addFontStack(el.style.fontFamily);
            }
            // Check WordArt
            const wa = el.querySelector('.wa-text');
            if (wa && wa.style && wa.style.fontFamily) {
                addFontStack(wa.style.fontFamily);
            }
            // Check content wrapper & descendants
            const content = el.querySelector('.element-content') || el;
            if (content.style && content.style.fontFamily) {
                addFontStack(content.style.fontFamily);
            }
            const styledDescendants = content.querySelectorAll('[style*="font-family"], font[face], .shape-text, td, th');
            styledDescendants.forEach(node => {
                if (node.tagName === 'FONT' && node.getAttribute('face')) {
                    addFontStack(node.getAttribute('face'));
                }
                if (node.style && node.style.fontFamily) {
                    addFontStack(node.style.fontFamily);
                }
            });
        });

        // Scan header and footer on active paper
        ['.page-header', '.page-footer'].forEach(sel => {
            const hf = paper.querySelector(sel);
            if (hf && hf.innerHTML && hf.innerHTML.trim()) {
                const nodes = hf.querySelectorAll('[style*="font-family"], font[face]');
                nodes.forEach(node => {
                    if (node.tagName === 'FONT' && node.getAttribute('face')) {
                        addFontStack(node.getAttribute('face'));
                    }
                    if (node.style && node.style.fontFamily) {
                        addFontStack(node.style.fontFamily);
                    }
                });
            }
        });
    }

    // 2. Scan other pages in multi-page publications (state.pages)
    if (typeof state !== 'undefined' && Array.isArray(state.pages)) {
        state.pages.forEach((p, pIdx) => {
            if (pIdx === (state.currentPageIndex || 0)) return; // Already scanned live above
            if (p && Array.isArray(p.elements)) {
                p.elements.forEach(e => {
                    if (e.fontFamily) addFontStack(e.fontFamily);
                    if (e.contentCssText && /font-family\s*:/i.test(e.contentCssText)) {
                        const m = e.contentCssText.match(/font-family\s*:\s*([^;]+)/i);
                        if (m) addFontStack(m[1]);
                    }
                    if (e.innerHTML) {
                        const norm = e.innerHTML.replace(/&quot;/g, "'").replace(/&#39;/g, "'");
                        const ffMatches = norm.match(/font-family\s*:\s*([^;"]+)/gi);
                        if (ffMatches) {
                            ffMatches.forEach(m => addFontStack(m.replace(/font-family\s*:\s*/i, '')));
                        }
                        const faceMatches = norm.match(/<font[^>]+face\s*=\s*["']?([^"'>]+)/gi);
                        if (faceMatches) {
                            faceMatches.forEach(m => addFontStack(m.replace(/<font[^>]+face\s*=\s*["']?/i, '')));
                        }
                    }
                });
            }
            if (p && p.header) {
                const norm = p.header.replace(/&quot;/g, "'").replace(/&#39;/g, "'");
                const ffMatches = norm.match(/font-family\s*:\s*([^;"]+)/gi);
                if (ffMatches) ffMatches.forEach(m => addFontStack(m.replace(/font-family\s*:\s*/i, '')));
            }
            if (p && p.footer) {
                const norm = p.footer.replace(/&quot;/g, "'").replace(/&#39;/g, "'");
                const ffMatches = norm.match(/font-family\s*:\s*([^;"]+)/gi);
                if (ffMatches) ffMatches.forEach(m => addFontStack(m.replace(/font-family\s*:\s*/i, '')));
            }
        });
    }

    const result = Array.from(used);
    result.sort((a, b) => a.localeCompare(b));
    return result;
}

function updateDocumentFontsSection(force = false) {
    const ribbonList = document.getElementById('op-ribbon-font-list');
    const floatList = document.getElementById('op-float-font-list');
    if (!ribbonList && !floatList) return;

    const docFonts = getDocumentFonts();
    const key = docFonts.join('|');
    if (!force && key === _lastDocFontsKey) return;
    _lastDocFontsKey = key;

    [ribbonList, floatList].forEach(list => {
        if (!list) return;
        let docSection = list.querySelector('.font-dropdown-doc-section');

        if (docFonts.length === 0) {
            if (docSection) {
                docSection.style.display = 'none';
                docSection.innerHTML = '';
            }
            return;
        }

        if (!docSection) {
            docSection = document.createElement('div');
            docSection.className = 'font-dropdown-doc-section';
            const ctrl = list.querySelector('.vf-dropdown-controls');
            if (ctrl && ctrl.nextSibling) list.insertBefore(docSection, ctrl.nextSibling);
            else list.appendChild(docSection);
        }

        docSection.innerHTML = '';
        docSection.style.display = 'block';

        // 1. Header: Document Fonts
        const docHeader = document.createElement('div');
        docHeader.className = 'font-dropdown-section-header';
        docHeader.innerHTML = '<i class="fas fa-file-alt" style="font-size:10px; margin-right:6px; opacity:0.75;"></i>Document Fonts';
        docSection.appendChild(docHeader);

        // 2. Document Font Items
        docFonts.forEach(font => {
            const item = createFontDropdownItem(list, font, true);
            item.classList.add('font-item-doc');
            item.setAttribute('data-doc-font', 'true');
            docSection.appendChild(item);
        });

        // 3. Divider
        const div = document.createElement('div');
        div.className = 'font-dropdown-divider';
        docSection.appendChild(div);

        // 4. Header: All Fonts
        const allHeader = document.createElement('div');
        allHeader.className = 'font-dropdown-section-header';
        allHeader.innerText = 'All Fonts';
        docSection.appendChild(allHeader);

        const searchInp = list.querySelector('.vf-dropdown-search');
        applyDropdownFontFilter(list, list.dataset.vfFilterMode || 'all', searchInp ? searchInp.value : '');
    });
}

function getSafeFontFallbackStatus(fontOrStack, fontWeight) {
    if (typeof window !== 'undefined' && window.OpenPubImporter && typeof window.OpenPubImporter.getFontFallbackStatus === 'function') {
        try {
            return window.OpenPubImporter.getFontFallbackStatus(fontOrStack, fontWeight);
        } catch (e) {}
    }
    return null;
}

const FONT_PICKER_TRIGGER_SELECTOR = '#ribbon-font-btn, #float-font, #float-font-btn, #ctx-font-btn-text, #ctx-font-btn-wa, .modern-select, .custom-select, .float-font-btn, .font-picker-btn';
const _opFallbackTooltipState = {
    el: null,
    timer: null,
    activeAnchor: null,
    pendingAnchor: null
};

function getOrCreateOpFallbackTooltipEl() {
    if (_opFallbackTooltipState.el && _opFallbackTooltipState.el.isConnected !== false) {
        return _opFallbackTooltipState.el;
    }
    let tip = (typeof document !== 'undefined' && typeof document.getElementById === 'function')
        ? document.getElementById('op-font-fallback-tooltip')
        : null;
    if (!tip && typeof document !== 'undefined') {
        tip = document.createElement('div');
        tip.id = 'op-font-fallback-tooltip';
        if (typeof tip.setAttribute === 'function') tip.setAttribute('role', 'tooltip');
        if (document.body && typeof document.body.appendChild === 'function') {
            document.body.appendChild(tip);
        }
    }
    _opFallbackTooltipState.el = tip;
    return tip;
}

function readFallbackTooltipData(anchorEl) {
    if (!anchorEl) return null;
    const ds = anchorEl.dataset || {};
    let tooltip = ds.fallbackTooltip || '';
    let primary = ds.fallbackPrimary || '';
    let sub = ds.fallbackSub || '';
    if (!tooltip && !sub && typeof anchorEl.querySelector === 'function') {
        const innerLabel = anchorEl.querySelector('#ribbon-font-label, #float-font-label, #ctx-font-label-text, #ctx-font-label-wa');
        if (innerLabel && innerLabel.dataset) {
            tooltip = innerLabel.dataset.fallbackTooltip || '';
            primary = innerLabel.dataset.fallbackPrimary || primary;
            sub = innerLabel.dataset.fallbackSub || '';
        }
    }
    if (!tooltip && !sub) return null;
    return { tooltip, primary, sub };
}

function resolveFallbackTooltipAnchor(target) {
    if (!target || typeof target.closest !== 'function') return null;
    const item = target.closest('.font-item[data-is-fallback="1"]');
    if (item && readFallbackTooltipData(item)) return item;
    const trigger = target.closest(FONT_PICKER_TRIGGER_SELECTOR) || target.closest('[data-fallback-tooltip]');
    if (trigger && readFallbackTooltipData(trigger)) return trigger;
    return null;
}

function hideOpFontFallbackTooltip() {
    if (_opFallbackTooltipState.timer) {
        clearTimeout(_opFallbackTooltipState.timer);
        _opFallbackTooltipState.timer = null;
    }
    _opFallbackTooltipState.pendingAnchor = null;
    _opFallbackTooltipState.activeAnchor = null;
    const tip = _opFallbackTooltipState.el || ((typeof document !== 'undefined' && typeof document.getElementById === 'function') ? document.getElementById('op-font-fallback-tooltip') : null);
    if (tip && tip.classList) {
        tip.classList.remove('visible');
    }
}

function showOpFontFallbackTooltip(anchorEl, text) {
    if (_opFallbackTooltipState.timer) {
        clearTimeout(_opFallbackTooltipState.timer);
        _opFallbackTooltipState.timer = null;
    }
    _opFallbackTooltipState.pendingAnchor = null;

    const data = readFallbackTooltipData(anchorEl);
    const primary = data ? data.primary : '';
    const sub = data ? data.sub : '';
    const rawText = (typeof text === 'string' && text.trim()) ? text.trim() : (data ? data.tooltip : '');

    if (!sub && !rawText) {
        hideOpFontFallbackTooltip();
        return;
    }

    const tip = getOrCreateOpFallbackTooltipEl();
    if (!tip) return;

    tip.textContent = '';
    if (sub) {
        const titleLine = document.createElement('div');
        titleLine.className = 'op-fb-tt-title';
        titleLine.textContent = 'Fallback: ' + sub;
        tip.appendChild(titleLine);

        const subText = primary ? (primary + ' is not installed locally') : rawText;
        if (subText) {
            const subLine = document.createElement('div');
            subLine.className = 'op-fb-tt-sub';
            subLine.textContent = subText;
            tip.appendChild(subLine);
        }
    } else {
        const titleLine = document.createElement('div');
        titleLine.className = 'op-fb-tt-title';
        titleLine.textContent = rawText;
        tip.appendChild(titleLine);
    }

    const vw = (typeof window !== 'undefined' && window.innerWidth) ? window.innerWidth : 1280;
    const vh = (typeof window !== 'undefined' && window.innerHeight) ? window.innerHeight : 800;
    const margin = 8;
    const gap = 8;
    const tipRect = typeof tip.getBoundingClientRect === 'function' ? tip.getBoundingClientRect() : null;
    const ttW = Math.max((tipRect && tipRect.width) || tip.offsetWidth || 220, 120);
    const ttH = Math.max((tipRect && tipRect.height) || tip.offsetHeight || 44, 28);
    const anchorRect = (anchorEl && typeof anchorEl.getBoundingClientRect === 'function')
        ? anchorEl.getBoundingClientRect()
        : { left: margin, right: 160, top: margin, bottom: 44, width: 144, height: 28 };
    const isDropdownItem = !!(anchorEl && anchorEl.classList && anchorEl.classList.contains('font-item'));

    let left;
    let top;
    if (isDropdownItem) {
        const menuEl = typeof anchorEl.closest === 'function' ? anchorEl.closest('.custom-dropdown') : null;
        const menuRect = (menuEl && typeof menuEl.getBoundingClientRect === 'function') ? menuEl.getBoundingClientRect() : anchorRect;
        left = menuRect.right + gap;
        if (left + ttW > vw - margin) {
            left = menuRect.left - ttW - gap;
        }
        left = Math.max(margin, Math.min(left, vw - ttW - margin));
        top = anchorRect.top + Math.round(((anchorRect.height || 28) - ttH) / 2);
        top = Math.max(margin, Math.min(top, vh - ttH - margin));
    } else {
        left = Math.max(margin, Math.min(anchorRect.left, vw - ttW - margin));
        top = anchorRect.bottom + 6;
        if (top + ttH > vh - margin) {
            top = anchorRect.top - ttH - 6;
        }
        top = Math.max(margin, Math.min(top, vh - ttH - margin));
    }

    tip.style.left = Math.round(left) + 'px';
    tip.style.top = Math.round(top) + 'px';
    if (tip.classList) tip.classList.add('visible');
    _opFallbackTooltipState.activeAnchor = anchorEl || null;
}

window.showOpFontFallbackTooltip = showOpFontFallbackTooltip;
window.hideOpFontFallbackTooltip = hideOpFontFallbackTooltip;

function wireOpFontFallbackTooltipListeners() {
    if (typeof window === 'undefined' || window._opFallbackTooltipWired || typeof document === 'undefined' || typeof document.addEventListener !== 'function') {
        return;
    }
    window._opFallbackTooltipWired = true;

    const scheduleShow = (anchor) => {
        if (!anchor) return;
        if (anchor === _opFallbackTooltipState.activeAnchor || anchor === _opFallbackTooltipState.pendingAnchor) return;
        if (_opFallbackTooltipState.timer) {
            clearTimeout(_opFallbackTooltipState.timer);
        }
        _opFallbackTooltipState.pendingAnchor = anchor;
        _opFallbackTooltipState.timer = setTimeout(() => {
            _opFallbackTooltipState.timer = null;
            _opFallbackTooltipState.pendingAnchor = null;
            showOpFontFallbackTooltip(anchor);
        }, 140);
    };

    document.addEventListener('mouseover', (e) => {
        const anchor = resolveFallbackTooltipAnchor(e.target);
        if (anchor) scheduleShow(anchor);
    });

    document.addEventListener('mouseout', (e) => {
        const leavingAnchor = resolveFallbackTooltipAnchor(e.target);
        if (!leavingAnchor) return;
        const enteringAnchor = resolveFallbackTooltipAnchor(e.relatedTarget);
        if (enteringAnchor !== leavingAnchor) {
            hideOpFontFallbackTooltip();
        }
    });

    document.addEventListener('focusin', (e) => {
        const anchor = resolveFallbackTooltipAnchor(e.target);
        if (anchor) scheduleShow(anchor);
    });

    document.addEventListener('focusout', (e) => {
        const leavingAnchor = resolveFallbackTooltipAnchor(e.target);
        if (leavingAnchor && (leavingAnchor === _opFallbackTooltipState.activeAnchor || leavingAnchor === _opFallbackTooltipState.pendingAnchor)) {
            hideOpFontFallbackTooltip();
        }
    });

    document.addEventListener('mousedown', hideOpFontFallbackTooltip, true);
    document.addEventListener('click', hideOpFontFallbackTooltip, true);
    document.addEventListener('scroll', hideOpFontFallbackTooltip, true);
    document.addEventListener('keydown', (e) => {
        if (e && e.key === 'Escape') hideOpFontFallbackTooltip();
    });
    if (typeof window.addEventListener === 'function') {
        window.addEventListener('blur', hideOpFontFallbackTooltip);
    }
}

window.wireOpFontFallbackTooltipListeners = wireOpFontFallbackTooltipListeners;
wireOpFontFallbackTooltipListeners();

function applyFallbackTooltipDataset(el, fbStatus, displayPrimary) {
    if (!el) return;
    if (el.dataset) {
        el.dataset.isFallback = '1';
        el.dataset.fallbackTooltip = fbStatus.tooltip || '';
        el.dataset.fallbackPrimary = fbStatus.primaryName || displayPrimary;
        el.dataset.fallbackSub = fbStatus.fallbackName || '';
        delete el.dataset.opFallbackTitle;
    }
    if (typeof el.removeAttribute === 'function') el.removeAttribute('title');
    el.title = '';
}

function clearFallbackTooltipDataset(el) {
    if (!el) return;
    if (el.dataset) {
        el.dataset.isFallback = '0';
        delete el.dataset.fallbackTooltip;
        delete el.dataset.fallbackPrimary;
        delete el.dataset.fallbackSub;
        delete el.dataset.opFallbackTitle;
    }
    if (typeof el.removeAttribute === 'function') el.removeAttribute('title');
    el.title = '';
}

function renderActiveFontPickerLabel(labelEl, fontOrStack, fontWeight) {
    if (!labelEl) return;
    const rawStr = String(fontOrStack || 'Segoe UI').trim() || 'Segoe UI';
    const fbStatus = getSafeFontFallbackStatus(rawStr, fontWeight);
    const displayPrimary = (fbStatus && fbStatus.primaryName)
        ? fbStatus.primaryName
        : (rawStr.replace(/['"]/g, '').split(',')[0].trim() || 'Segoe UI');

    if (labelEl.dataset) {
        labelEl.dataset.fontName = displayPrimary;
    }

    const triggerBtn = typeof labelEl.closest === 'function'
        ? labelEl.closest(FONT_PICKER_TRIGGER_SELECTOR)
        : labelEl.parentElement;

    if (fbStatus && fbStatus.isFallback) {
        labelEl.textContent = '';
        labelEl.appendChild(document.createTextNode(displayPrimary));
        const badge = document.createElement('span');
        badge.className = 'op-font-fallback-badge';
        badge.innerText = '(Fallback)';
        labelEl.appendChild(badge);
        applyFallbackTooltipDataset(labelEl, fbStatus, displayPrimary);
        if (triggerBtn) applyFallbackTooltipDataset(triggerBtn, fbStatus, displayPrimary);
    } else {
        labelEl.textContent = displayPrimary;
        clearFallbackTooltipDataset(labelEl);
        if (triggerBtn) clearFallbackTooltipDataset(triggerBtn);
        if (_opFallbackTooltipState.activeAnchor === labelEl || _opFallbackTooltipState.activeAnchor === triggerBtn ||
            _opFallbackTooltipState.pendingAnchor === labelEl || _opFallbackTooltipState.pendingAnchor === triggerBtn) {
            hideOpFontFallbackTooltip();
        }
    }
}
window.renderActiveFontPickerLabel = renderActiveFontPickerLabel;

window.resetActiveFontPickerLabels = function(defaultFont = 'Segoe UI') {
    const cleanDefault = String(defaultFont || 'Segoe UI').trim() || 'Segoe UI';
    const fallbackIds = ['ribbon-font-label', 'float-font-label', 'ctx-font-label-text', 'ctx-font-label-wa'];
    fallbackIds.forEach(id => {
        const lbl = document.getElementById(id);
        if (!lbl) return;
        lbl.textContent = cleanDefault;
        if (lbl.dataset) lbl.dataset.fontName = cleanDefault;
        clearFallbackTooltipDataset(lbl);
        const triggerBtn = typeof lbl.closest === 'function'
            ? lbl.closest(FONT_PICKER_TRIGGER_SELECTOR)
            : lbl.parentElement;
        if (triggerBtn) clearFallbackTooltipDataset(triggerBtn);
    });
    if (typeof hideOpFontFallbackTooltip === 'function') hideOpFontFallbackTooltip();
};

function createFontDropdownItem(list, font, isDocFont = false) {
    const item = document.createElement('div');
    item.className = 'font-item';
    item.dataset.fontName = font;
    const vfEngine = window.VariableFontsEngine;
    const vfDef = vfEngine ? vfEngine.getFontDef(font) : null;
    const isVf = !!vfDef;
    const isCustomVf = !!(vfEngine && vfEngine.isCustomVariableFont(font));
    const visAxes = vfDef ? (vfEngine.getVisibleAxes ? vfEngine.getVisibleAxes(vfDef) : vfDef.axes.filter(a => !a.hidden)) : [];
    const hasCustomAxes = !!(vfDef && vfEngine.hasCustomAxes && vfEngine.hasCustomAxes(vfDef));
    const isRich = !!(isVf && (visAxes.length >= 2 || hasCustomAxes));
    const isSystemFont = !isVf && !isCustomVf && !!(window._opDesktopSystemFontSet && window._opDesktopSystemFontSet.has(font.toLowerCase()));
    const fbStatus = isDocFont ? getSafeFontFallbackStatus(font) : null;
    const isFallback = !isSystemFont && !!(fbStatus && fbStatus.isFallback);

    item.dataset.vf = isVf ? '1' : '0';
    item.dataset.customVf = isCustomVf ? '1' : '0';
    item.dataset.vfMulti = isRich ? '1' : '0';
    item.dataset.systemFont = isSystemFont ? '1' : '0';
    item.dataset.isFallback = isFallback ? '1' : '0';

    const nameSpan = document.createElement('span');
    nameSpan.className = 'font-item-name';
    if (isFallback) {
        nameSpan.appendChild(document.createTextNode(font));
        const fbBadge = document.createElement('span');
        fbBadge.className = 'op-font-fallback-badge';
        fbBadge.innerText = '(Fallback)';
        nameSpan.appendChild(fbBadge);
        nameSpan.style.fontFamily = fbStatus.resolvedStack;
        if (fbStatus.resolvedWeight && fbStatus.resolvedWeight !== 'normal' && fbStatus.resolvedWeight !== '400') {
            nameSpan.style.fontWeight = fbStatus.resolvedWeight;
        }
        item.dataset.resolvedStack = fbStatus.resolvedStack;
        item.dataset.resolvedWeight = fbStatus.resolvedWeight || '';
        item.dataset.fallbackTooltip = fbStatus.tooltip || '';
        item.dataset.fallbackPrimary = fbStatus.primaryName || font;
        item.dataset.fallbackSub = fbStatus.fallbackName || '';
        if (typeof item.removeAttribute === 'function') item.removeAttribute('title');
        item.title = '';
    } else {
        nameSpan.innerText = font;
        nameSpan.style.fontFamily = `"${font}", sans-serif`;
    }
    item.appendChild(nameSpan);

    if (isVf) {
        const badge = document.createElement('span');
        badge.className = 'vf-badge-pill' + (isRich ? ' vf-badge-rich' : '');
        if (isCustomVf) {
            badge.innerText = visAxes.length >= 2 ? `VF ${visAxes.length}` : 'VF+';
        } else if (visAxes.length >= 2) {
            badge.innerText = `VF ${visAxes.length}`;
        } else if (hasCustomAxes) {
            badge.innerText = 'VF ★';
        } else {
            badge.innerText = 'VF';
        }
        const tagList = visAxes.map(a => a.tag).join(', ');
        badge.title = `${isCustomVf ? 'Custom ' : ''}Variable Font (${visAxes.length} ${visAxes.length === 1 ? 'axis' : 'axes'}${tagList ? ': ' + tagList : ''})`;
        item.appendChild(badge);
    } else if (isSystemFont) {
        const sysBadge = document.createElement('span');
        sysBadge.className = 'vf-badge-pill vf-badge-system';
        sysBadge.title = 'Local System Font installed on this computer';
        sysBadge.innerHTML = '<i class="fas fa-desktop" style="font-size:8px; margin-right:3px;"></i>SYS';
        item.appendChild(sysBadge);
    }

    item.onclick = (e) => {
        if (e) e.stopPropagation();
        selectFont(font);
    };
    item.onmouseenter = () => {
        if (typeof window.highlightFontItem === 'function') {
            window.highlightFontItem(list, item, false);
        }
    };
    return item;
}

function loadVisibleDropdownVariableFonts(list) {
    if (!list || !window.VariableFontsEngine || typeof window.VariableFontsEngine.ensureFontLoaded !== 'function') return;
    const listRect = list.getBoundingClientRect();
    if (!listRect || listRect.height <= 0) return;
    const topBound = listRect.top - 120;
    const bottomBound = listRect.bottom + 160;
    const items = list.querySelectorAll('.font-item[data-vf="1"]:not(.vf-filter-hidden)');
    for (const item of items) {
        if (item.style.display === 'none') continue;
        const r = item.getBoundingClientRect();
        if (r.height <= 0) continue;
        if (r.bottom >= topBound && r.top <= bottomBound) {
            const fname = item.dataset.fontName;
            if (fname) window.VariableFontsEngine.ensureFontLoaded(fname);
        }
    }
}
window.loadVisibleDropdownVariableFonts = loadVisibleDropdownVariableFonts;

function applyDropdownFontFilter(list, mode, query) {
    if (!list) return;
    const q = String(query || '').trim().toLowerCase();
    const m = mode || list.dataset.vfFilterMode || 'all';
    list.dataset.vfFilterMode = m;
    list.querySelectorAll('.font-item').forEach(item => {
        const fname = (item.dataset.fontName || item.innerText || '').toLowerCase();
        const isFbItem = item.dataset && item.dataset.isFallback === '1';
        const matchesQ = !q || fname.includes(q) || (isFbItem && q.length >= 2 && 'fallback'.includes(q));
        const matchesMode = m === 'all'
            || (m === 'vf' && item.dataset.vf === '1')
            || (m === 'multi' && item.dataset.vfMulti === '1')
            || (m === 'custom' && item.dataset.customVf === '1')
            || (m === 'system' && item.dataset.systemFont === '1');
        const visible = matchesQ && matchesMode;
        item.classList.toggle('vf-filter-hidden', !visible);
        item.style.display = visible ? '' : 'none';
    });
    const docSection = list.querySelector('.font-dropdown-doc-section');
    if (docSection) {
        const hasVisibleDoc = Array.from(docSection.querySelectorAll('.font-item')).some(it => !it.classList.contains('vf-filter-hidden') && it.style.display !== 'none');
        docSection.style.display = hasVisibleDoc ? 'block' : 'none';
    }
    requestAnimationFrame(() => loadVisibleDropdownVariableFonts(list));
}

function ensureDropdownChrome(list) {
    if (!list) return;
    if (!list.dataset.vfScrollWired) {
        list.dataset.vfScrollWired = '1';
        let scrollRaf = null;
        list.addEventListener('scroll', () => {
            if (scrollRaf) return;
            scrollRaf = requestAnimationFrame(() => {
                scrollRaf = null;
                loadVisibleDropdownVariableFonts(list);
            });
        }, { passive: true });
    }
    if (!list.querySelector('.vf-dropdown-controls')) {
        const ctrl = document.createElement('div');
        ctrl.className = 'vf-dropdown-controls';
        ctrl.addEventListener('mousedown', (e) => e.stopPropagation());
        ctrl.addEventListener('click', (e) => e.stopPropagation());
        ctrl.innerHTML = `
            <input type="text" class="vf-dropdown-search" placeholder="Search fonts..." />
            <div class="vf-dropdown-filters">
                <button type="button" class="vf-dd-filter-btn active" data-vf-dd="all">All</button>
                <button type="button" class="vf-dd-filter-btn" data-vf-dd="vf" title="All Variable Fonts">VF</button>
                <button type="button" class="vf-dd-filter-btn" data-vf-dd="multi" title="Multi-Axis & Creative Custom-Axis Variable Fonts">Multi</button>
                <button type="button" class="vf-dd-filter-btn" data-vf-dd="custom" title="Uploaded Custom Variable Fonts">Custom</button>
                <button type="button" class="vf-dd-filter-btn vf-dd-filter-system" data-vf-dd="system" title="Local System Fonts installed on this computer" style="display:none;">System</button>
            </div>
        `;
        const searchInp = ctrl.querySelector('.vf-dropdown-search');
        searchInp.addEventListener('input', () => applyDropdownFontFilter(list, list.dataset.vfFilterMode || 'all', searchInp.value));
        ctrl.querySelectorAll('.vf-dd-filter-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                ctrl.querySelectorAll('.vf-dd-filter-btn').forEach(b => b.classList.toggle('active', b === btn));
                applyDropdownFontFilter(list, btn.getAttribute('data-vf-dd'), searchInp.value);
            });
        });
        list.prepend(ctrl);
    }
    const sysFilterBtn = list.querySelector('.vf-dd-filter-system');
    if (sysFilterBtn) {
        const hasSysFonts = !!(window._opDesktopSystemFontSet && window._opDesktopSystemFontSet.size > 0);
        sysFilterBtn.style.display = hasSysFonts ? '' : 'none';
        if (!hasSysFonts && list.dataset.vfFilterMode === 'system') {
            list.dataset.vfFilterMode = 'all';
            const allBtn = list.querySelector('.vf-dd-filter-btn[data-vf-dd="all"]');
            list.querySelectorAll('.vf-dd-filter-btn').forEach(b => b.classList.toggle('active', b === allBtn));
        }
    }
    if (!list.querySelector('.vf-dropdown-footer')) {
        const ftr = document.createElement('div');
        ftr.className = 'vf-dropdown-footer';
        ftr.innerHTML = `<button type="button" class="vf-dd-studio-btn"><i class="fas fa-sliders-h"></i> Variable Font Studio...</button>`;
        ftr.querySelector('.vf-dd-studio-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            document.querySelectorAll('.custom-dropdown').forEach(d => d.style.display = 'none');
            hideOpFontFallbackTooltip();
            if (typeof window.showVariableFontsModal === 'function') window.showVariableFontsModal('axes');
        });
        list.appendChild(ftr);
    }
}

let _opFontPickersInitialized = false;
let _opSyncingSystemFonts = false;

function _CollectDesktopSystemFontNames() {
    const raw = [];
    if (Array.isArray(window._opRawDesktopSystemFonts)) {
        raw.push(...window._opRawDesktopSystemFonts);
    }
    if (Array.isArray(window._unifiedFontObjects)) {
        window._unifiedFontObjects.forEach(entry => {
            if (entry && typeof entry.name === 'string' && entry.isGoogle === false) {
                raw.push(entry.name);
            }
        });
    }
    return raw;
}

function mergeDesktopSystemFontsIntoList() {
    const raw = _CollectDesktopSystemFontNames();
    const vfEngine = window.VariableFontsEngine;
    const sysSet = window._opDesktopSystemFontSet instanceof Set
        ? window._opDesktopSystemFontSet
        : (window._opDesktopSystemFontSet = new Set());
    const sysList = [];
    const seenListKeys = new Set(fontList.map(f => f.toLowerCase()));
    let changed = false;

    for (let i = 0; i < raw.length; i++) {
        const clean = typeof raw[i] === 'string' ? raw[i].trim() : '';
        if (!clean || /VF(?:\s*\d+|[★+])$/i.test(clean)) continue;
        if (vfEngine && typeof vfEngine.isVariableFont === 'function' && vfEngine.isVariableFont(clean)) continue;

        const key = clean.toLowerCase();
        if (!sysSet.has(key)) {
            sysSet.add(key);
            changed = true;
        }
        if (!seenListKeys.has(key)) {
            seenListKeys.add(key);
            fontList.push(clean);
            changed = true;
        }
    }

    sysSet.forEach(k => {
        const canonical = fontList.find(f => f.toLowerCase() === k);
        if (canonical) sysList.push(canonical);
    });
    window._opDesktopSystemFonts = sysList.sort((a, b) => a.localeCompare(b));
    return changed;
}

window._opHarvestFontListFallback = function(incomingList) {
    if (!Array.isArray(incomingList)) return;
    const knownKeys = new Set(fontList.map(f => f.toLowerCase()));
    const vfEngine = window.VariableFontsEngine;
    const extras = [];
    incomingList.forEach(raw => {
        const clean = typeof raw === 'string' ? raw.trim() : '';
        if (!clean || /VF(?:\s*\d+|[★+])$/i.test(clean)) return;
        if (vfEngine && typeof vfEngine.isVariableFont === 'function' && vfEngine.isVariableFont(clean)) return;
        if (!knownKeys.has(clean.toLowerCase())) {
            extras.push(clean);
        }
    });
    if (extras.length > 0) {
        if (!Array.isArray(window._opRawDesktopSystemFonts)) window._opRawDesktopSystemFonts = [];
        extras.forEach(n => {
            if (!window._opRawDesktopSystemFonts.some(x => x.toLowerCase() === n.toLowerCase())) {
                window._opRawDesktopSystemFonts.push(n);
            }
        });
    }
};

window._opSyncDesktopSystemFonts = function() {
    if (_opSyncingSystemFonts) return;
    _opSyncingSystemFonts = true;
    try {
        const changed = mergeDesktopSystemFontsIntoList();
        if (window.OpenPubImporter && typeof window.OpenPubImporter.clearLocalFontAvailabilityCache === 'function') {
            window.OpenPubImporter.clearLocalFontAvailabilityCache();
        }
        if (changed && _opFontPickersInitialized && typeof window.rebuildFontPickers === 'function') {
            window.rebuildFontPickers();
        }
    } finally {
        _opSyncingSystemFonts = false;
    }
};

function mergeVariableFontsIntoList() {
    if (window.VariableFontsEngine && Array.isArray(window.VariableFontsEngine.CATALOG)) {
        window.VariableFontsEngine.getAllVariableFonts().forEach(vf => {
            if (!fontList.some(f => f.toLowerCase() === vf.family.toLowerCase())) {
                fontList.push(vf.family);
            }
        });
    }
    mergeDesktopSystemFontsIntoList();
}

function populateFontDropdownItems() {
    const ribbonList = document.getElementById('op-ribbon-font-list');
    const floatList = document.getElementById('op-float-font-list');
    const preloader = document.getElementById('font-preloader');
    mergeVariableFontsIntoList();
    fontList.sort();

    [ribbonList, floatList].forEach(list => {
        if (!list) return;
        list.querySelectorAll(':scope > .font-item').forEach(el => el.remove());
        ensureDropdownChrome(list);
        const ftr = list.querySelector('.vf-dropdown-footer');
        fontList.forEach(font => {
            const item = createFontDropdownItem(list, font);
            if (ftr) list.insertBefore(item, ftr);
            else list.appendChild(item);
        });
        const searchInp = list.querySelector('.vf-dropdown-search');
        applyDropdownFontFilter(list, list.dataset.vfFilterMode || 'all', searchInp ? searchInp.value : '');
    });

    if (preloader && !preloader.dataset.vfInit) {
        preloader.dataset.vfInit = '1';
        fontList.forEach(font => {
            const span = document.createElement('span');
            span.style.fontFamily = font;
            span.innerText = "Quick brown fox jumps over lazy dog 0123456789";
            preloader.appendChild(span);
        });
    }
}

function initFontPickers() {
    populateFontDropdownItems();

    // Proactively load static Google fonts via FontFaceSet API; variable fonts and local OS system fonts skip network preload
    if (document.fonts && typeof document.fonts.load === 'function') {
        const sampleText = 'Quick brown fox 12345 (a, g, t, r)';
        const sysSet = window._opDesktopSystemFontSet;
        fontList.forEach(font => {
            if (sysSet && sysSet.has(font.toLowerCase())) return;
            if (window.VariableFontsEngine && window.VariableFontsEngine.isVariableFont(font)) return;
            document.fonts.load(`16px "${font}"`, sampleText).catch(() => {});
        });
    }

    initFontDropdownKeyNav();
    window.getDocumentFonts = getDocumentFonts;
    window.updateDocumentFontsSection = updateDocumentFontsSection;
    window.rebuildFontPickers = () => {
        populateFontDropdownItems();
        updateDocumentFontsSection(true);
    };
    _opFontPickersInitialized = true;
    updateDocumentFontsSection();
}


function clearFontDropdownSearch() {
    ['op-ribbon-font-list', 'op-float-font-list'].forEach(id => {
        const list = document.getElementById(id);
        if (!list) return;
        const searchInp = list.querySelector('.vf-dropdown-search');
        if (searchInp && searchInp.value !== '') {
            searchInp.value = '';
        }
        applyDropdownFontFilter(list, list.dataset.vfFilterMode || 'all', '');
        list.scrollTop = 0;
    });
    ['ribbon-font-list', 'float-font-list'].forEach(id => {
        const host = document.getElementById(id);
        if (!host) return;
        host.querySelectorAll('input').forEach(inp => {
            if (inp.value !== '') {
                inp.value = '';
                try { inp.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
            }
        });
    });
}

function selectFont(fontName) {
    const fbStatus = getSafeFontFallbackStatus(fontName);
    const primaryFont = (fbStatus && fbStatus.primaryName) ? fbStatus.primaryName : fontName;
    const cssFontFamily = (fbStatus && fbStatus.isFallback && fbStatus.resolvedStack) ? fbStatus.resolvedStack : primaryFont;
    const labelSource = (fbStatus && fbStatus.resolvedStack) ? fbStatus.resolvedStack : primaryFont;
    const labelWeight = fbStatus ? fbStatus.resolvedWeight : undefined;

    ['ribbon-font-label', 'float-font-label', 'ctx-font-label-text', 'ctx-font-label-wa'].forEach(id => {
        const lbl = document.getElementById(id);
        if (lbl) renderActiveFontPickerLabel(lbl, labelSource, labelWeight);
    });
    
    // Load variable Google Fonts stylesheet (with full axis ranges) or static font from cache
    const loadPromise = (window.VariableFontsEngine && window.VariableFontsEngine.isVariableFont(primaryFont))
        ? window.VariableFontsEngine.ensureFontLoaded(primaryFont)
        : ((document.fonts && typeof document.fonts.load === 'function') ? document.fonts.load(`16px "${primaryFont}"`) : Promise.resolve());

    Promise.resolve(loadPromise).then(() => {
        if (state.selectedEl && (state.selectedEl.getAttribute('data-next-box') || state.selectedEl.getAttribute('data-prev-box')) && typeof window.flowTextBoxes === 'function') {
            window.flowTextBoxes(state.selectedEl);
        }
        if (typeof forceRepaint === 'function') forceRepaint();
        if (typeof updateThumbnails === 'function') updateThumbnails();
        if (typeof updateFloatToolbarValues === 'function') updateFloatToolbarValues();
        if (window.VariableFontsEngine) window.VariableFontsEngine.syncRibbonUI();
    }).catch(() => {});

    // Execute
    if (state.selectedEl) {
        if (state.selectedEl.classList && state.selectedEl.classList.contains('op-hf-box')) {
            execCmd('fontName', cssFontFamily);
        } else if (window.VariableFontsEngine) {
            if (window.VariableFontsEngine.isVariableFont(primaryFont)) {
                const def = window.VariableFontsEngine.getFontDef(primaryFont);
                const defAxes = {};
                if (def) def.axes.forEach(a => { defAxes[a.tag] = a.default; });
                window.VariableFontsEngine.applyVariation({
                    family: primaryFont,
                    axes: defAxes,
                    opszMode: 'auto',
                    skipHistory: false,
                    immediateHistory: true,
                    targetEl: state.selectedEl
                });
            } else {
                window.VariableFontsEngine.clearIncompatVariationsOnStaticFont(state.selectedEl, primaryFont);
                execCmd('fontName', cssFontFamily);
            }
        } else {
            execCmd('fontName', cssFontFamily);
        }
        
        // FIXED: Force immediate repaint to show font change
        forceRepaint();
    } else {
        // Set float font updates global execution state
        setFloatFont(cssFontFamily);
    }

    if (window.VariableFontsEngine) {
        window.VariableFontsEngine.syncRibbonUI();
    }
    
    // Refresh document fonts section now that font was chosen
    if (typeof updateDocumentFontsSection === 'function') {
        updateDocumentFontsSection(true);
    }

    // Hide Menus & reset navigation state
    const activeSearchBeforeClose = document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('vf-dropdown-search')
        ? document.activeElement
        : null;
    if (activeSearchBeforeClose && typeof activeSearchBeforeClose.blur === 'function') {
        activeSearchBeforeClose.blur();
    }
    document.querySelectorAll('.custom-dropdown').forEach(d => d.style.display = 'none');
    clearFontDropdownSearch();
    window.resetFontNavState();
}


function syncHighlightWithFontSize(root, targetFontTags, val, wasCollapsed) {
    if (!root) return;

    let fontTags = targetFontTags;
    if (!fontTags || fontTags.length === 0) {
        if (wasCollapsed) {
            fontTags = Array.from(root.querySelectorAll('font[style*="font-size"], span[style*="font-size"]'));
        } else {
            return;
        }
    }
    
    const updatedTargets = [];
    fontTags.forEach(f => {
        if (!f || !f.isConnected) return;
        const tagFontSize = f.style.fontSize || val;
        if (!tagFontSize) return;

        let curr = f.parentElement;
        let hiliteAncestor = null;
        while (curr && curr !== root && root.contains(curr)) {
            if (curr.hasAttribute('data-opub-hilite') ||
                (curr.style && curr.style.backgroundColor && curr.style.backgroundColor !== 'transparent' && curr.style.backgroundColor !== 'rgba(0, 0, 0, 0)')) {
                hiliteAncestor = curr;
                break;
            }
            curr = curr.parentElement;
        }

        if (hiliteAncestor) {
            const bg = hiliteAncestor.style.backgroundColor;
            if (hiliteAncestor.textContent.trim() === f.textContent.trim()) {
                hiliteAncestor.style.fontSize = tagFontSize;
                updatedTargets.push(f);
            } else {
                let topChild = f;
                while (topChild.parentElement && topChild.parentElement !== hiliteAncestor) {
                    topChild = topChild.parentElement;
                }

                const rangeBefore = document.createRange();
                rangeBefore.setStart(hiliteAncestor, 0);
                rangeBefore.setEndBefore(topChild);

                const rangeAfter = document.createRange();
                rangeAfter.setStartAfter(topChild);
                rangeAfter.setEnd(hiliteAncestor, hiliteAncestor.childNodes.length);

                const fragBefore = rangeBefore.cloneContents();
                const fragAfter = rangeAfter.cloneContents();
                const parent = hiliteAncestor.parentNode;

                const hasBefore = fragBefore.textContent && fragBefore.textContent.length > 0;
                const hasAfter = fragAfter.textContent && fragAfter.textContent.length > 0;

                const currentSpan = document.createElement('span');
                currentSpan.style.backgroundColor = bg;
                currentSpan.style.fontSize = tagFontSize;
                currentSpan.setAttribute('data-opub-hilite', 'true');

                if (hasBefore) {
                    const spanBefore = hiliteAncestor.cloneNode(false);
                    spanBefore.appendChild(fragBefore);
                    parent.insertBefore(spanBefore, hiliteAncestor);
                }

                parent.insertBefore(currentSpan, hiliteAncestor);
                currentSpan.appendChild(topChild);

                if (hasAfter) {
                    const spanAfter = hiliteAncestor.cloneNode(false);
                    spanAfter.appendChild(fragAfter);
                    parent.insertBefore(spanAfter, hiliteAncestor);
                }

                hiliteAncestor.remove();
                updatedTargets.push(topChild);
            }
        }

        const innerHilites = f.querySelectorAll('[data-opub-hilite="true"], [data-opub-hilite]');
        innerHilites.forEach(h => {
            h.style.fontSize = tagFontSize;
        });
    });

    if (!wasCollapsed && updatedTargets.length > 0) {
        const connected = updatedTargets.filter(el => el && el.isConnected);
        if (connected.length > 0) {
            const newR = document.createRange();
            if (connected.length === 1) {
                newR.selectNodeContents(connected[0]);
            } else {
                newR.setStartBefore(connected[0]);
                newR.setEndAfter(connected[connected.length - 1]);
            }
            const ae = document.activeElement;
            const aeIsControl = !!(ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT'));
            const sel = window.getSelection();
            if (sel && !aeIsControl) {
                sel.removeAllRanges();
                sel.addRange(newR);
            }
            if (typeof state !== 'undefined') {
                state.lastRange = newR.cloneRange();
            }
        }
    }

    if (wasCollapsed) {
        root.querySelectorAll('[data-opub-hilite="true"], [data-opub-hilite]').forEach(h => {
            h.style.fontSize = val;
        });
    }
}
window.syncHighlightWithFontSize = syncHighlightWithFontSize;

function applyPureFontSizeToEditable(editableContent, targetRange, val, wasCollapsed) {
    if (!editableContent || !val) return { fontTags: [], firstText: null, lastText: null };

    if (wasCollapsed || !targetRange || targetRange.collapsed) {
        const targetNum = parseFloat(val);
        editableContent.style.fontSize = val;
        editableContent.querySelectorAll('font[size]').forEach(f => f.removeAttribute('size'));
        editableContent.querySelectorAll('*').forEach(el => {
            if (el.hasAttribute('data-opub-hilite')) {
                el.style.fontSize = val;
            } else if (el.style && el.style.fontSize) {
                el.style.fontSize = '';
            }
        });
        if (!isNaN(targetNum)) {
            editableContent.querySelectorAll('*').forEach(el => {
                if (el.hasAttribute('data-opub-hilite')) return;
                const hasDirectText = Array.from(el.childNodes).some(n => n.nodeType === 3 && n.nodeValue.trim().length > 0);
                if (hasDirectText) {
                    const compSize = parseFloat(window.getComputedStyle(el).fontSize);
                    if (!isNaN(compSize) && Math.abs(compSize - targetNum) > 0.5) {
                        el.style.fontSize = val;
                    }
                }
            });
        }
        if (typeof window.syncHighlightWithFontSize === 'function') {
            window.syncHighlightWithFontSize(editableContent, [], val, true);
        }
        return { fontTags: [], firstText: null, lastText: null };
    }

    const walker = document.createTreeWalker(editableContent, NodeFilter.SHOW_TEXT, null);
    const slices = [];
    let node;
    while ((node = walker.nextNode())) {
        if (!node.nodeValue || node.nodeValue.length === 0) continue;
        let cStart, cEnd;
        try {
            cStart = targetRange.comparePoint(node, 0);
            cEnd = targetRange.comparePoint(node, node.length);
        } catch (e) { continue; }
        if (cEnd === -1 || cStart === 1) continue;
        const startOff = (node === targetRange.startContainer) ? targetRange.startOffset : 0;
        const endOff = (node === targetRange.endContainer) ? targetRange.endOffset : node.length;
        if (endOff > startOff) {
            slices.push({ node, startOff, endOff });
        }
    }

    const fontTags = [];
    const targetTexts = [];
    slices.forEach(({ node: tOrig, startOff, endOff }) => {
        if (!tOrig || !tOrig.isConnected) return;
        if (endOff < tOrig.length) tOrig.splitText(endOff);
        const tNode = startOff > 0 ? tOrig.splitText(startOff) : tOrig;
        targetTexts.push(tNode);
        const p = tNode.parentElement;
        if (p && p !== editableContent && editableContent.contains(p) && p.childNodes.length === 1 && p.tagName === 'SPAN' && !p.hasAttribute('data-opub-hilite') &&
            (p.hasAttribute('data-opub-size') || p.hasAttribute('data-opub-font') || p.classList.contains('op-vf-span') || (!p.className && p.style.fontSize && p.style.length === 1))) {
            p.style.fontSize = val;
            p.setAttribute('data-opub-size', '1');
            fontTags.push(p);
        } else {
            const span = document.createElement('span');
            span.setAttribute('data-opub-size', '1');
            span.style.fontSize = val;
            tNode.parentNode.insertBefore(span, tNode);
            span.appendChild(tNode);
            fontTags.push(span);
        }
    });

    if (typeof window.syncHighlightWithFontSize === 'function') {
        window.syncHighlightWithFontSize(editableContent, fontTags, val, false);
    }

    const connectedTexts = targetTexts.filter(t => t && t.isConnected);
    return {
        fontTags,
        firstText: connectedTexts[0] || null,
        lastText: connectedTexts[connectedTexts.length - 1] || null
    };
}
window.applyPureFontSizeToEditable = applyPureFontSizeToEditable;

function applyPureFontFamilyToEditable(editableContent, targetRange, val, clearVfOnPartial) {
    if (!editableContent || !targetRange || targetRange.collapsed || !val) {
        return { fontSpans: [], firstText: null, lastText: null };
    }

    const walker = document.createTreeWalker(editableContent, NodeFilter.SHOW_TEXT, null);
    const slices = [];
    let node;
    while ((node = walker.nextNode())) {
        if (!node.nodeValue || node.nodeValue.length === 0) continue;
        let cStart, cEnd;
        try {
            cStart = targetRange.comparePoint(node, 0);
            cEnd = targetRange.comparePoint(node, node.length);
        } catch (e) { continue; }
        if (cEnd === -1 || cStart === 1) continue;
        const startOff = (node === targetRange.startContainer) ? targetRange.startOffset : 0;
        const endOff = (node === targetRange.endContainer) ? targetRange.endOffset : node.length;
        if (endOff > startOff) {
            slices.push({ node, startOff, endOff });
        }
    }

    const fontSpans = [];
    const targetTexts = [];
    slices.forEach(({ node: tOrig, startOff, endOff }) => {
        if (!tOrig || !tOrig.isConnected) return;
        if (endOff < tOrig.length) tOrig.splitText(endOff);
        const tNode = startOff > 0 ? tOrig.splitText(startOff) : tOrig;
        targetTexts.push(tNode);
        const p = tNode.parentElement;
        let targetSpan;
        if (p && p !== editableContent && editableContent.contains(p) && p.childNodes.length === 1 && p.tagName === 'SPAN' && !p.hasAttribute('data-opub-hilite') &&
            (p.hasAttribute('data-opub-font') || p.hasAttribute('data-opub-size') || p.classList.contains('op-vf-span') || (!p.className && p.style.fontFamily && p.style.length === 1))) {
            targetSpan = p;
        } else {
            targetSpan = document.createElement('span');
            tNode.parentNode.insertBefore(targetSpan, tNode);
            targetSpan.appendChild(tNode);
        }
        targetSpan.setAttribute('data-opub-font', '1');
        targetSpan.style.fontFamily = val;
        if (clearVfOnPartial) {
            targetSpan.style.fontVariationSettings = '';
            targetSpan.style.fontOpticalSizing = '';
            targetSpan.style.fontStretch = '';
            targetSpan.removeAttribute('data-vf-font');
            targetSpan.removeAttribute('data-vf-axes');
            targetSpan.removeAttribute('data-vf-opsz-mode');
            targetSpan.removeAttribute('data-vf-opsz-auto-pt');
            targetSpan.classList.remove('op-vf-span');
        }
        fontSpans.push(targetSpan);
    });

    const connectedTexts = targetTexts.filter(t => t && t.isConnected);
    return {
        fontSpans,
        firstText: connectedTexts[0] || null,
        lastText: connectedTexts[connectedTexts.length - 1] || null
    };
}
window.applyPureFontFamilyToEditable = applyPureFontFamilyToEditable;

function setTrueFontSize(val, options) {
    const commitHistory = !(options && options.commitHistory === false);
    if (state.selectedEl) {
        const waText = state.selectedEl.querySelector('.wa-text');
        
        if (waText) {
            // NEW WORDART LOGIC: Change font size, then expand the container box to match!
            waText.style.fontSize = val;
            waText.style.transform = 'none'; 
            
            // Add 8px to account for the 4px padding on each side
            state.selectedEl.style.width = (waText.offsetWidth + 8) + 'px';
            state.selectedEl.style.height = (waText.offsetHeight + 8) + 'px';
            
            syncWordArt(state.selectedEl); 
            
        } else {
            // STANDARD TEXT LOGIC
            if (!val || isNaN(parseFloat(val)) || parseFloat(val) <= 0) return;
            const sel = window.getSelection();
            const liveRange = (sel && sel.rangeCount > 0) ? sel.getRangeAt(0) : null;
            const isValid = (r) => {
                if (!r) return false;
                const sc = r.startContainer, ec = r.endContainer;
                if (!sc || !ec || !sc.isConnected || !ec.isConnected) return false;
                const se = sc.nodeType === 3 ? sc.parentNode : sc;
                const ee = ec.nodeType === 3 ? ec.parentNode : ec;
                return !!(se && ee && state.selectedEl.contains(se) && state.selectedEl.contains(ee));
            };
            const keeperRange = (window.TextSelectionKeeper && typeof window.TextSelectionKeeper.getValidRange === 'function')
                ? window.TextSelectionKeeper.getValidRange(state.selectedEl)
                : null;
            let targetRange = null;
            if (keeperRange && !keeperRange.collapsed) targetRange = keeperRange;
            else if (isValid(liveRange) && !liveRange.collapsed) targetRange = liveRange.cloneRange();
            else if (isValid(state.lastRange) && !state.lastRange.collapsed) targetRange = state.lastRange.cloneRange();
            else if (isValid(liveRange)) targetRange = liveRange.cloneRange();
            else if (isValid(state.lastRange)) targetRange = state.lastRange.cloneRange();

            const activeEl = document.activeElement;
            const activeIsControl = !!(activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT'));
            const isHfBox = !!(state.selectedEl.classList && state.selectedEl.classList.contains('op-hf-box'));
            const content = (isHfBox && window.MasterHeaderFooterEngine)
                ? window.MasterHeaderFooterEngine.getActiveHfEditable(state.selectedEl)
                : (state.selectedEl.querySelector('[contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]') || state.selectedEl.querySelector('.element-content > div') || state.selectedEl.querySelector('.element-content'));
            if (content) {
                if (commitHistory) {
                    const wasLivePreviewing = !!window._opFontSizeLivePreviewing;
                    window._opFontSizeLivePreviewing = false;
                    if (!wasLivePreviewing && typeof pushHistory === 'function') pushHistory(true);
                } else if (!window._opFontSizeLivePreviewing) {
                    window._opFontSizeLivePreviewing = true;
                    if (typeof pushHistory === 'function') pushHistory(true);
                }
                const wasCollapsed = !targetRange || targetRange.collapsed;
                const isLinkedChain = !isHfBox && !!(state.selectedEl.getAttribute && (state.selectedEl.getAttribute('data-next-box') || state.selectedEl.getAttribute('data-prev-box')));
                if (wasCollapsed && isLinkedChain && typeof window.applyToLinkedTextBoxChain === 'function') {
                    window.applyToLinkedTextBoxChain(state.selectedEl, (box, boxContent) => {
                        applyPureFontSizeToEditable(boxContent, null, val, true);
                    });
                    if (!activeIsControl && sel) sel.removeAllRanges();
                } else {
                    const res = applyPureFontSizeToEditable(content, targetRange, val, wasCollapsed);
                    if (!wasCollapsed && res.firstText && res.lastText) {
                        const rebuilt = document.createRange();
                        rebuilt.setStart(res.firstText, 0);
                        rebuilt.setEnd(res.lastText, res.lastText.length);
                        state.lastRange = rebuilt.cloneRange();
                        if (window.TextSelectionKeeper && typeof window.TextSelectionKeeper.setRange === 'function') {
                            window.TextSelectionKeeper.setRange(rebuilt, content, state.selectedEl);
                        }
                        if (!activeIsControl && sel) {
                            sel.removeAllRanges();
                            sel.addRange(rebuilt);
                        }
                    } else if (wasCollapsed && !activeIsControl && sel) {
                        sel.removeAllRanges();
                    }
                }
                if (isHfBox && window.MasterHeaderFooterEngine && typeof window.MasterHeaderFooterEngine.syncMasterHeaderFooterToState === 'function') {
                    window.MasterHeaderFooterEngine.syncMasterHeaderFooterToState();
                }
            }
        }
        
        // Push exact number to UI elements without clobbering the actively edited input
        const numVal = parseInt(val);
        const floatSelect = document.getElementById('float-size');
        const activeNow = document.activeElement;
        const ribbonInput = document.getElementById('font-size');
        if (ribbonInput && ribbonInput !== activeNow && !isNaN(numVal)) {
            ribbonInput.value = numVal;
        }
        
        // Ensure the dropdown has the option before setting it
        if (floatSelect && !isNaN(numVal)) {
            let optionExists = Array.from(floatSelect.options).some(opt => parseInt(opt.value) === numVal);
            if(!optionExists) {
                const newOpt = document.createElement('option');
                newOpt.value = numVal;
                newOpt.innerText = numVal;
                floatSelect.appendChild(newOpt);
            }
            floatSelect.value = numVal;
        }

        if (window.VariableFontsEngine && state.selectedEl) {
            window.VariableFontsEngine.syncAutoOpticalSizeForElement(state.selectedEl, parseFloat(val));
        }

        if (state.selectedEl && (state.selectedEl.getAttribute('data-next-box') || state.selectedEl.getAttribute('data-prev-box')) && typeof window.flowTextBoxes === 'function') {
            window.flowTextBoxes(state.selectedEl);
        }
        
        if (commitHistory) {
            if (typeof window.clearGranularTextHistory === 'function') {
                const ed = state.selectedEl.querySelector ? (state.selectedEl.querySelector('[contenteditable="true"]') || state.selectedEl) : state.selectedEl;
                window.clearGranularTextHistory(ed);
            }
            if (typeof pushHistory === 'function') pushHistory(true);
        }
    }
}

window.handleFontSizeInputEvent = function(inputEl, eventType) {
    if (!inputEl) return;
    const raw = String(inputEl.value || '').trim();
    if (!raw) return;
    const num = parseFloat(raw);
    if (isNaN(num) || num < 1 || num > 500) return;
    if (eventType === 'input') {
        if (typeof window.setTrueFontSize === 'function') {
            window.setTrueFontSize(num + 'px', { commitHistory: false });
        }
    } else {
        if (typeof window.setTrueFontSize === 'function') {
            window.setTrueFontSize(num + 'px', { commitHistory: true });
        }
    }
};


window.getLocalizedTextPlaceholder = function() {
    if (window.OPI18n && typeof window.OPI18n.t === 'function') {
        const t = window.OPI18n.t('Click to edit text');
        if (t) return t;
    }
    return 'Click to edit text';
};

window.isDefaultTextPlaceholder = function(elOrText) {
    if (!elOrText) return false;
    if (typeof elOrText === 'object' && elOrText.nodeType === 1) {
        if (elOrText.getAttribute && elOrText.getAttribute('data-placeholder-default') === '1') {
            const innerTxt = (elOrText.innerText || elOrText.textContent || '').replace(/[\u200B\u00A0]/g, ' ').trim();
            if (!innerTxt) return true;
            if (innerTxt === 'Click to edit text') return true;
            const loc = window.getLocalizedTextPlaceholder();
            if (loc && innerTxt === loc.trim()) return true;
            // Text has already been changed away from the placeholder
            return false;
        }
        const pub = elOrText.closest ? elOrText.closest('.pub-element') : null;
        if (pub && pub.getAttribute('data-placeholder-default') === '1') {
            const ed = elOrText.matches && elOrText.matches('[contenteditable]') ? elOrText : pub.querySelector('[contenteditable]');
            const innerTxt = ((ed || elOrText).innerText || (ed || elOrText).textContent || '').replace(/[\u200B\u00A0]/g, ' ').trim();
            if (innerTxt === 'Click to edit text' || innerTxt === window.getLocalizedTextPlaceholder().trim()) return true;
        }
    }
    const txt = (typeof elOrText === 'string'
        ? elOrText
        : (elOrText.innerText || elOrText.textContent || ''))
        .replace(/[\u200B\u00A0]/g, ' ').trim();
    if (!txt) return false;
    if (txt === 'Click to edit text') return true;
    if (window.OPI18n && typeof window.OPI18n.t === 'function') {
        const localized = String(window.OPI18n.t('Click to edit text') || '').trim();
        if (localized && txt === localized) return true;
    }
    return false;
};

window.resolveNewTextBoxDirection = function() {
    const saved = localStorage.getItem('opub_default_text_direction');
    if (saved === 'ltr' || saved === 'rtl') return saved;
    const uiIsRtl = (document.documentElement && document.documentElement.dir === 'rtl') ||
        (window.OPI18n && typeof window.OPI18n.isRTL === 'function' && window.OPI18n.isRTL());
    return uiIsRtl ? 'rtl' : (saved || 'auto');
};

if (!window._opPlaceholderClearBound) {
    window._opPlaceholderClearBound = true;
    document.addEventListener('input', function(e) {
        const rawNode = e && e.target ? (e.target.nodeType === 3 ? e.target.parentElement : e.target) : null;
        const target = rawNode && rawNode.closest ? rawNode.closest('[contenteditable="true"]') : null;
        if (!target) return;
        const pub = target.closest('.pub-element');
        const flagged = target.getAttribute('data-placeholder-default') === '1' ||
            (pub && pub.getAttribute('data-placeholder-default') === '1');
        if (!flagged) return;
        const txt = (target.innerText || target.textContent || '').replace(/[\u200B\u00A0]/g, ' ').trim();
        if (txt !== 'Click to edit text' && txt !== window.getLocalizedTextPlaceholder().trim()) {
            target.removeAttribute('data-placeholder-default');
            if (pub) pub.removeAttribute('data-placeholder-default');
        }
    }, true);
}

function addTextBox() { 
    const autoHyphenate = localStorage.getItem('opub_autoHyphenate') === 'true';
    const hyphenStyle = autoHyphenate ? ' hyphens:auto; -webkit-hyphens:auto;' : '';
    const userLang = navigator.language || 'en';
    const defaultDir = window.resolveNewTextBoxDirection();
    const dirAttr = ` dir="${defaultDir}"`;
    const dirStyle = (defaultDir === 'rtl') ? ' direction: rtl; text-align: right;' : ((defaultDir === 'ltr') ? ' direction: ltr; text-align: left;' : '');
    const spellAttrs = ` spellcheck="false" lang="${userLang}"`;
    const placeholderText = window.getLocalizedTextPlaceholder();
    state.lastRange = null;

    // Capture any currently selected text box on the current active page/half before createWrapper switches selection
    const paperEl = document.getElementById('paper');
    let prevSel = (typeof state !== 'undefined' && state.selectedEl && paperEl && paperEl.contains(state.selectedEl))
        ? state.selectedEl
        : null;
    if (prevSel && typeof window.isPaperPairedSpread === 'function' && window.isPaperPairedSpread(paperEl)) {
        const splitX = parseFloat(paperEl.dataset.spreadSplitX) || (paperEl.offsetWidth / 2);
        const rightIdx = parseInt(paperEl.dataset.spreadRightIndex, 10);
        const prevCenterX = (parseFloat(prevSel.style.left) || prevSel.offsetLeft || 0) + ((parseFloat(prevSel.style.width) || prevSel.offsetWidth || 0) / 2);
        const prevIsRight = prevCenterX >= splitX;
        const activeIsRight = state.currentPageIndex === rightIdx;
        if (prevIsRight !== activeIsRight) {
            prevSel = null;
        }
    }
    const isPrevTextBox = !!(prevSel && (prevSel.getAttribute('data-type') === 'text' || prevSel.querySelector('[contenteditable="true"]') !== null));
    const prevLeft = isPrevTextBox ? (parseFloat(prevSel.style.left) || prevSel.offsetLeft || 50) : null;
    const prevTop = isPrevTextBox ? (parseFloat(prevSel.style.top) || prevSel.offsetTop || 50) : null;
    
    const schemes = (typeof colorSchemes !== 'undefined') ? colorSchemes : (window.colorSchemes || {});
    const initialColor = (state.currentScheme && schemes[state.currentScheme] && schemes[state.currentScheme][0]) || '#000000';
    const typo = (window.MasterHeaderFooterEngine && typeof window.MasterHeaderFooterEngine.getEffectiveDocumentTypography === 'function')
        ? window.MasterHeaderFooterEngine.getEffectiveDocumentTypography()
        : null;
    const initialFont = (typo && window.MasterHeaderFooterEngine)
        ? window.MasterHeaderFooterEngine.buildFontStack(typo.bodyFont)
        : "'Segoe UI', Tahoma, Arial, 'Noto Sans Arabic', 'Amiri', sans-serif";
    const initialSizeStyle = (typo && typo.fontSize && typo.source === 'global')
        ? ` font-size:${typo.fontSize}px;`
        : '';
    const el = createWrapper(`<div style="color:${initialColor}; padding:10px; height:100%; word-wrap:break-word; outline:none; font-family: ${initialFont};${initialSizeStyle}${hyphenStyle}${dirStyle}" contenteditable="true" data-placeholder-default="1"${spellAttrs}${dirAttr}>${placeholderText}</div>`); 
    el.setAttribute('data-type', 'text');
    el.setAttribute('data-scheme-text', '0');
    el.setAttribute('data-text-direction', defaultDir);
    el.setAttribute('data-placeholder-default', '1');

    if (isPrevTextBox && prevLeft !== null && prevTop !== null) {
        const paperW = (paperEl && (parseFloat(paperEl.style.width) || paperEl.clientWidth)) || 794;
        const paperH = (paperEl && (parseFloat(paperEl.style.height) || paperEl.clientHeight)) || 1123;
        const boxW = parseFloat(el.style.width) || 200;
        const boxH = parseFloat(el.style.height) || 100;
        const maxLeft = Math.max(16, paperW - boxW - 16);
        const maxTop = Math.max(16, paperH - boxH - 16);
        let nextLeft = Math.round(prevLeft + 24);
        let nextTop = Math.round(prevTop + 24);
        if (nextLeft > maxLeft) nextLeft = Math.min(maxLeft, 50 + ((nextLeft - 50) % Math.max(24, maxLeft - 50)));
        if (nextTop > maxTop) nextTop = Math.min(maxTop, 50 + ((nextTop - 50) % Math.max(24, maxTop - 50)));
        el.style.left = Math.max(10, nextLeft) + 'px';
        el.style.top = Math.max(10, nextTop) + 'px';
        if (typeof window.selectElement === 'function') window.selectElement(el);
        if (typeof updateThumbnails === 'function') updateThumbnails();
    }

    applySingleElementScheme(el, state.currentScheme);
    updateFloatToolbarValues();
    if (typeof window.renderSelectionOverlays === 'function') {
        window.renderSelectionOverlays();
    }
    if (window.TemplateCSSColorEngine && typeof window.TemplateCSSColorEngine.refreshRibbonPanel === 'function') {
        window.TemplateCSSColorEngine.refreshRibbonPanel(el);
    }
    return el;
}


function stripCssBackgroundProps(el, isRootEditable) {
    if (!el || el.nodeType !== 1) return;
    el.removeAttribute('bgcolor');
    if (el.style) {
        el.style.removeProperty('background');
        el.style.removeProperty('background-color');
        el.style.removeProperty('background-image');
        el.style.removeProperty('background-clip');
        el.style.removeProperty('-webkit-background-clip');
        if (!isRootEditable) {
            el.style.removeProperty('box-shadow');
        }
        const styleAttr = el.getAttribute('style');
        if (styleAttr !== null && !styleAttr.trim()) {
            el.removeAttribute('style');
        }
    }
}

function isElementTextFullyInRange(el, range) {
    if (!el || !range || !range.intersectsNode(el)) return false;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null, false);
    let firstText = null;
    let lastText = null;
    let node;
    while ((node = walker.nextNode())) {
        if (node.nodeValue && node.nodeValue.length > 0) {
            if (!firstText) firstText = node;
            lastText = node;
        }
    }
    if (!firstText || !lastText) return true;
    try {
        return range.isPointInRange(firstText, 0) && range.isPointInRange(lastText, lastText.nodeValue.length);
    } catch (e) {
        return false;
    }
}

function applySeamlessHighlight(editableRoot, val) {
    if (!editableRoot) return;

    // 1. Remove any pasted <style> tags inside the editable container that could enforce background rules
    editableRoot.querySelectorAll('style').forEach(s => s.remove());

    // 2. Strip pasted CSS backgrounds merged onto the editable root itself (preserve table cells and .element-content)
    const rootTag = editableRoot.tagName ? editableRoot.tagName.toUpperCase() : '';
    if (rootTag !== 'TD' && rootTag !== 'TH' && !editableRoot.classList.contains('element-content')) {
        stripCssBackgroundProps(editableRoot, true);
    }

    // 3. Ensure focus and a valid non-collapsed selection inside editableRoot
    const sel = window.getSelection();
    let range = (sel && sel.rangeCount > 0) ? sel.getRangeAt(0).cloneRange() : null;
    const hasValidRange = range && editableRoot.contains(range.commonAncestorContainer) && !range.collapsed;

    try { editableRoot.focus({ preventScroll: true }); } catch (e) { editableRoot.focus(); }

    if (!hasValidRange) {
        range = document.createRange();
        range.selectNodeContents(editableRoot);
    }
    sel.removeAllRanges();
    sel.addRange(range);

    // 4. Strip conflicting pasted CSS backgrounds from block elements, non-highlight pasted elements,
    // and any existing highlight spans whose text is fully covered by the active selection.
    const blockTags = new Set([
        'DIV', 'P', 'PRE', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
        'UL', 'OL', 'LI', 'DL', 'DT', 'DD', 'SECTION', 'ARTICLE', 'HEADER',
        'FOOTER', 'MAIN', 'ASIDE', 'FIGURE', 'FIGCAPTION'
    ]);
    const tableStructuralTags = new Set(['TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH']);

    editableRoot.querySelectorAll('*').forEach(el => {
        const tag = el.tagName ? el.tagName.toUpperCase() : '';
        if (tableStructuralTags.has(tag)) return;

        const isPastedOrBlock = blockTags.has(tag) || !el.hasAttribute('data-opub-hilite');
        const isFullySelected = isElementTextFullyInRange(el, range);

        if (isPastedOrBlock || isFullySelected) {
            stripCssBackgroundProps(el, false);
            if (isFullySelected) {
                el.removeAttribute('data-opub-hilite');
            }
        }

        // Prevent user-agent default yellow background on pasted <mark> elements
        if (tag === 'MARK' && !el.style.backgroundColor) {
            el.style.backgroundColor = 'transparent';
        }
    });

    // Re-assert the selection range prior to execCommand
    sel.removeAllRanges();
    sel.addRange(range);

    // 5. Apply the highlight color via execCommand
    let applied = false;
    try {
        applied = document.execCommand('hiliteColor', false, val);
    } catch (e) {}
    if (!applied) {
        try {
            document.execCommand('backColor', false, val);
        } catch (e) {}
    }

    if (rootTag !== 'TD' && rootTag !== 'TH' && !editableRoot.classList.contains('element-content')) {
        stripCssBackgroundProps(editableRoot, true);
    }

    // 6. Post-pass: verify all selected text nodes have the highlight color and tag highlight spans
    const postRange = (sel && sel.rangeCount > 0) ? sel.getRangeAt(0) : range;

    editableRoot.querySelectorAll('*').forEach(el => {
        const tag = el.tagName ? el.tagName.toUpperCase() : '';
        if (tableStructuralTags.has(tag) || blockTags.has(tag)) {
            if (blockTags.has(tag)) {
                stripCssBackgroundProps(el, false);
            }
            return;
        }
        if (el.style && el.style.backgroundColor && el.style.backgroundColor !== 'transparent' && el.style.backgroundColor !== 'rgba(0, 0, 0, 0)') {
            try {
                if (postRange && postRange.intersectsNode(el)) {
                    el.setAttribute('data-opub-hilite', 'true');
                }
            } catch (e) {
                el.setAttribute('data-opub-hilite', 'true');
            }
            const innerFont = el.querySelector('font[style*="font-size"], span[style*="font-size"]');
            if (innerFont && innerFont.style && innerFont.style.fontSize) {
                if (el.textContent.trim() === innerFont.textContent.trim()) {
                    el.style.fontSize = innerFont.style.fontSize;
                }
            }
        }
    });

    // Ensure any selected text nodes missed by execCommand (e.g. inside <pre>/<code> or display:inline-block) receive the highlight
    if (postRange && val && val !== 'transparent' && val !== 'none') {
        const textNodesToFix = [];
        const walker = document.createTreeWalker(editableRoot, NodeFilter.SHOW_TEXT, null, false);
        let tNode;
        while ((tNode = walker.nextNode())) {
            if (!tNode.nodeValue || !tNode.nodeValue.trim()) continue;
            let intersects = false;
            try { intersects = postRange.intersectsNode(tNode); } catch (e) {}
            if (!intersects) continue;

            let curr = tNode.parentElement;
            let hasHiliteAncestor = false;
            while (curr && curr !== editableRoot && editableRoot.contains(curr)) {
                const cTag = curr.tagName ? curr.tagName.toUpperCase() : '';
                if (!blockTags.has(cTag) && !tableStructuralTags.has(cTag)) {
                    if (curr.style && curr.style.backgroundColor && curr.style.backgroundColor !== 'transparent' && curr.style.backgroundColor !== 'rgba(0, 0, 0, 0)') {
                        if (isElementTextFullyInRange(curr, postRange)) {
                            curr.style.backgroundColor = val;
                            curr.setAttribute('data-opub-hilite', 'true');
                            hasHiliteAncestor = true;
                            break;
                        }
                    }
                }
                curr = curr.parentElement;
            }
            if (!hasHiliteAncestor) {
                const start = (tNode === postRange.startContainer) ? postRange.startOffset : 0;
                const end = (tNode === postRange.endContainer) ? postRange.endOffset : tNode.nodeValue.length;
                if (start < end) {
                    textNodesToFix.push({ tNode, start, end });
                }
            }
        }

        if (textNodesToFix.length > 0) {
            let firstSpan = null;
            let lastSpan = null;
            textNodesToFix.forEach(({ tNode, start, end }) => {
                if (start >= end || !tNode.nodeValue) return;
                let targetText = tNode;
                if (end < targetText.nodeValue.length) {
                    targetText.splitText(end);
                }
                if (start > 0) {
                    targetText = targetText.splitText(start);
                }

                const parent = targetText.parentElement;
                const pTag = parent && parent.tagName ? parent.tagName.toUpperCase() : '';
                if (parent && parent !== editableRoot && !blockTags.has(pTag) && !tableStructuralTags.has(pTag) && parent.childNodes.length === 1) {
                    parent.style.backgroundColor = val;
                    parent.setAttribute('data-opub-hilite', 'true');
                    if (!firstSpan) firstSpan = parent;
                    lastSpan = parent;
                } else if (targetText.parentNode) {
                    const span = document.createElement('span');
                    span.style.backgroundColor = val;
                    span.setAttribute('data-opub-hilite', 'true');
                    targetText.parentNode.insertBefore(span, targetText);
                    span.appendChild(targetText);
                    if (!firstSpan) firstSpan = span;
                    lastSpan = span;
                }
            });

            if (firstSpan && lastSpan) {
                const newRange = document.createRange();
                newRange.setStartBefore(firstSpan);
                newRange.setEndAfter(lastSpan);
                sel.removeAllRanges();
                sel.addRange(newRange);
            }
        }
    }
}

function resolveEditableHostFromNode(node) {
    if (!node) return null;
    const el = (node.nodeType === 3) ? node.parentElement : (node.nodeType === 1 ? node : null);
    if (!el || !el.closest) return null;
    return el.closest('[contenteditable="true"]');
}

function resolveEditableFromPasteEvent(e) {
    if (e && e.target) {
        const fromTarget = resolveEditableHostFromNode(e.target);
        if (fromTarget) return fromTarget;
    }
    if (document.activeElement) {
        const fromActive = resolveEditableHostFromNode(document.activeElement);
        if (fromActive) return fromActive;
    }
    try {
        const sel = window.getSelection ? window.getSelection() : null;
        if (sel && sel.rangeCount > 0) {
            const fromSel = resolveEditableHostFromNode(sel.anchorNode) || resolveEditableHostFromNode(sel.getRangeAt(0).commonAncestorContainer);
            if (fromSel) return fromSel;
        }
    } catch (_) {}
    return null;
}

function isFullEditablePasteSelection(editable) {
    if (!editable) return false;
    try {
        const sel = window.getSelection ? window.getSelection() : null;
        if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return false;
        const range = sel.getRangeAt(0);
        if (!editable.contains(range.commonAncestorContainer)) return false;
        const total = (editable.innerText || editable.textContent || '').replace(/[\u200B\u00A0\s]+/g, ' ').trim();
        const selected = sel.toString().replace(/[\u200B\u00A0\s]+/g, ' ').trim();
        return total.length > 0 && selected === total;
    } catch (_) {
        return false;
    }
}

window.isEditableRTL = function(el) {
    if (!el || el.nodeType !== 1) return false;
    const explicitDir = (el.getAttribute('dir') || '').toLowerCase();
    if (explicitDir === 'rtl') return true;
    if (explicitDir === 'ltr') return false;
    if (el.style && (el.style.direction || '').toLowerCase() === 'rtl') return true;
    if (el.style && (el.style.direction || '').toLowerCase() === 'ltr') return false;
    const pub = el.closest ? el.closest('.pub-element') : null;
    const pubDir = pub ? (pub.getAttribute('data-text-direction') || '').toLowerCase() : '';
    if (pubDir === 'rtl') return true;
    if (pubDir === 'ltr') return false;
    try {
        return (window.getComputedStyle(el).direction || '').toLowerCase() === 'rtl';
    } catch (_) {
        return false;
    }
};

window.snapshotEditableRTLState = function(el) {
    if (!el || el.nodeType !== 1 || !window.isEditableRTL(el)) return null;
    const pub = el.closest ? el.closest('.pub-element') : null;
    const rawAlign = (el.style && el.style.textAlign ? el.style.textAlign : '').toLowerCase();
    let computedAlign = '';
    try { computedAlign = (window.getComputedStyle(el).textAlign || '').toLowerCase(); } catch (_) {}
    let savedAlign = rawAlign;
    if (!savedAlign || savedAlign === 'start' || savedAlign === '-moz-start' || savedAlign === '-webkit-auto') {
        savedAlign = (computedAlign === 'center' || computedAlign === 'justify' || computedAlign === 'left' || computedAlign === 'right')
            ? computedAlign
            : 'right';
    }
    return {
        dir: 'rtl',
        direction: 'rtl',
        textAlign: savedAlign,
        pubEl: pub,
        pubDataDir: pub ? (pub.getAttribute('data-text-direction') || 'rtl') : 'rtl'
    };
};

window.lockEditableRTLState = function(el, snap) {
    if (!el || el.nodeType !== 1 || !snap) return;
    el.setAttribute('dir', snap.dir);
    el.style.direction = snap.direction;
    if (snap.textAlign) {
        el.style.textAlign = snap.textAlign;
    }
    const pub = snap.pubEl || (el.closest ? el.closest('.pub-element') : null);
    if (pub) {
        pub.setAttribute('data-text-direction', snap.pubDataDir || 'rtl');
    }
};

const LEFT_LIKE_ALIGN_RE = /^(?:left|start|-moz-left|-webkit-left|-webkit-auto|match-parent)$/i;
const RAW_STYLE_LTR_CLEAN_RE = /(?:^|;)\s*(?:direction\s*:\s*ltr(?:\s*!important)?|unicode-bidi\s*:[^;]+|text-align(?:-last)?\s*:\s*(?:left|start|-moz-left|-webkit-left|-webkit-auto|match-parent)(?:\s*!important)?|float\s*:\s*left(?:\s*!important)?|margin-right\s*:\s*auto(?:\s*!important)?)\s*(?=;|$)/gi;

function isInternalEditorMarker(node) {
    if (!node || node.nodeType !== 1) return false;
    return !!(
        node.classList.contains('op-page-num-token') ||
        node.classList.contains('op-wrap-spacer') ||
        node.classList.contains('op-wrap-mid-gap') ||
        node.hasAttribute('data-note-id')
    );
}

function stripConflictingLtrFromElement(node, stripExternalAttrs) {
    if (!node || node.nodeType !== 1) return;
    const dAttr = (node.getAttribute('dir') || '').toLowerCase();
    if (dAttr === 'ltr' || dAttr === 'auto') {
        node.removeAttribute('dir');
    }
    const aAttr = (node.getAttribute('align') || '').toLowerCase();
    if (aAttr === 'left') {
        node.removeAttribute('align');
    }
    if (stripExternalAttrs && !isInternalEditorMarker(node)) {
        if (node.hasAttribute('class')) node.removeAttribute('class');
        if (node.hasAttribute('id')) node.removeAttribute('id');
    }
    if (node.hasAttribute('style')) {
        const rawStyle = node.getAttribute('style') || '';
        if (RAW_STYLE_LTR_CLEAN_RE.test(rawStyle)) {
            RAW_STYLE_LTR_CLEAN_RE.lastIndex = 0;
            const cleaned = rawStyle.replace(RAW_STYLE_LTR_CLEAN_RE, '').replace(/;{2,}/g, ';').replace(/^\s*;\s*/, '').trim();
            if (cleaned) node.setAttribute('style', cleaned);
            else node.removeAttribute('style');
        }
        RAW_STYLE_LTR_CLEAN_RE.lastIndex = 0;
    }
    if (node.style) {
        const sDir = (node.style.direction || '').toLowerCase();
        if (sDir === 'ltr') node.style.removeProperty('direction');
        if (node.style.unicodeBidi) node.style.removeProperty('unicode-bidi');
        const sAlign = (node.style.textAlign || '').toLowerCase();
        if (LEFT_LIKE_ALIGN_RE.test(sAlign)) node.style.removeProperty('text-align');
        const sAlignLast = (node.style.textAlignLast || '').toLowerCase();
        if (LEFT_LIKE_ALIGN_RE.test(sAlignLast)) node.style.removeProperty('text-align-last');
        const sFloat = (node.style.cssFloat || '').toLowerCase();
        if (sFloat === 'left') node.style.removeProperty('float');
        const sStyle = node.getAttribute('style');
        if (sStyle !== null && !sStyle.trim()) {
            node.removeAttribute('style');
        }
    }
}

function parseSanitizedHtmlFragmentForRTL(html) {
    if (!html || typeof html !== 'string') return { html: '', hasElements: false };
    let fragmentStr = html;
    const sfIdx = fragmentStr.indexOf('<!--StartFragment-->');
    const efIdx = fragmentStr.lastIndexOf('<!--EndFragment-->');
    if (sfIdx !== -1 && efIdx > sfIdx) {
        fragmentStr = fragmentStr.slice(sfIdx + '<!--StartFragment-->'.length, efIdx);
    }
    const tpl = document.createElement('template');
    tpl.innerHTML = fragmentStr;
    // Strip non-content metadata/style tags that can inject LTR rules or corrupt layout
    tpl.content.querySelectorAll('style, meta, link, script, title, noscript').forEach(n => n.remove());
    // Strip HTML comment nodes
    const walker = document.createTreeWalker(tpl.content, NodeFilter.SHOW_COMMENT, null, false);
    const comments = [];
    let cNode;
    while ((cNode = walker.nextNode())) comments.push(cNode);
    comments.forEach(n => n.remove());
    // Strip conflicting LTR attributes, inline styles, and external class/id hooks
    const elems = Array.from(tpl.content.querySelectorAll('*'));
    elems.forEach(el => stripConflictingLtrFromElement(el, true));
    return { html: tpl.innerHTML, hasElements: elems.length > 0 };
}

window.sanitizePastedHtmlForRTL = function(html) {
    return parseSanitizedHtmlFragmentForRTL(html).html;
};

window.sanitizeInsertedNodesForRTL = function(editable, existingSet, isFullReplace, rtlSnap) {
    if (!editable || editable.nodeType !== 1) return;
    const wantAlign = (rtlSnap && rtlSnap.textAlign) ? rtlSnap.textAlign : 'right';
    editable.querySelectorAll('*').forEach(el => {
        if (!isFullReplace && existingSet && existingSet.has(el)) return;
        stripConflictingLtrFromElement(el, false);
        try {
            const cs = window.getComputedStyle(el);
            if (cs) {
                if ((cs.direction || '').toLowerCase() === 'ltr') {
                    el.removeAttribute('dir');
                    el.style.direction = 'rtl';
                }
                if (wantAlign !== 'left' && LEFT_LIKE_ALIGN_RE.test((cs.textAlign || '').toLowerCase())) {
                    el.removeAttribute('align');
                    el.style.removeProperty('text-align');
                    const csAfter = window.getComputedStyle(el);
                    if (csAfter && LEFT_LIKE_ALIGN_RE.test((csAfter.textAlign || '').toLowerCase())) {
                        el.style.textAlign = wantAlign;
                    }
                }
            }
        } catch (_) {}
    });
};

function clearPlaceholderFlag(editable) {
    if (!editable || editable.nodeType !== 1) return;
    editable.removeAttribute('data-placeholder-default');
    const pub = editable.closest ? editable.closest('.pub-element') : null;
    if (pub) pub.removeAttribute('data-placeholder-default');
}

function insertSanitizedFragmentFallback(editable, htmlStr) {
    try {
        const sel = window.getSelection ? window.getSelection() : null;
        if (!sel || sel.rangeCount === 0) return false;
        const range = sel.getRangeAt(0);
        if (!editable.contains(range.commonAncestorContainer)) return false;
        range.deleteContents();
        const tpl = document.createElement('template');
        tpl.innerHTML = htmlStr;
        const frag = tpl.content;
        const lastNode = frag.lastChild;
        range.insertNode(frag);
        if (lastNode) {
            const r = document.createRange();
            r.setStartAfter(lastNode);
            r.collapse(true);
            sel.removeAllRanges();
            sel.addRange(r);
        }
        return true;
    } catch (_) {
        return false;
    }
}

document.addEventListener('paste', (e) => {
    const target = resolveEditableFromPasteEvent(e);
    if (!target) return;

    const existingHilites = new Set(target.querySelectorAll('[data-opub-hilite="true"]'));
    const existingNodes = new Set(target.querySelectorAll('*'));
    const rtlSnap = window.snapshotEditableRTLState(target);
    const wasFullSelection = isFullEditablePasteSelection(target);
    const hadPlaceholder = target.getAttribute('data-placeholder-default') === '1' ||
        !!(target.closest && target.closest('.pub-element[data-placeholder-default="1"]'));

    // For ANY rich HTML paste into an RTL text box (unless Shift+V plain-text or image-only),
    // sanitize all conflicting LTR markup/styles/classes/embedded stylesheets before insertion.
    if (rtlSnap && !window._isShiftPasting && e.clipboardData) {
        let hasImageOnly = false;
        if (e.clipboardData.items) {
            let hasImage = false;
            let hasText = false;
            for (let i = 0; i < e.clipboardData.items.length; i++) {
                const t = e.clipboardData.items[i].type || '';
                if (t.startsWith('image/')) hasImage = true;
                else if (t === 'text/plain' || t === 'text/html') hasText = true;
            }
            hasImageOnly = hasImage && !hasText;
        }
        const rawHtml = hasImageOnly ? '' : (e.clipboardData.getData('text/html') || '');
        if (rawHtml) {
            const parsed = parseSanitizedHtmlFragmentForRTL(rawHtml);
            const plain = e.clipboardData.getData('text/plain') || '';
            e.preventDefault();
            clearPlaceholderFlag(target);
            let inserted = false;
            if (parsed.hasElements && parsed.html) {
                try { inserted = document.execCommand('insertHTML', false, parsed.html); } catch (_) { inserted = false; }
                if (!inserted) inserted = insertSanitizedFragmentFallback(target, parsed.html);
            } else if (plain) {
                try { inserted = document.execCommand('insertText', false, plain); } catch (_) { inserted = false; }
            }
            if (!inserted && plain) {
                try { document.execCommand('insertText', false, plain); } catch (_) {}
            }
            window.lockEditableRTLState(target, rtlSnap);
            window.sanitizeInsertedNodesForRTL(target, existingNodes, wasFullSelection, rtlSnap);
        }
    }

    const runPostPasteSync = () => {
        if (!target.isConnected) return;
        target.querySelectorAll('[data-opub-hilite]').forEach(el => {
            if (!existingHilites.has(el)) {
                el.removeAttribute('data-opub-hilite');
            }
        });
        if (hadPlaceholder) {
            const txt = (target.innerText || target.textContent || '').replace(/[\u200B\u00A0]/g, ' ').trim();
            if (txt !== 'Click to edit text' && txt !== window.getLocalizedTextPlaceholder().trim()) {
                clearPlaceholderFlag(target);
            }
        }
        if (rtlSnap) {
            window.lockEditableRTLState(target, rtlSnap);
            window.sanitizeInsertedNodesForRTL(target, existingNodes, wasFullSelection, rtlSnap);
        }
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0 && target.contains(sel.getRangeAt(0).commonAncestorContainer) && typeof state !== 'undefined') {
            state.lastRange = sel.getRangeAt(0).cloneRange();
        }
        if (typeof updateFloatToolbarValues === 'function') {
            updateFloatToolbarValues();
        }
    };

    if (typeof queueMicrotask === 'function') {
        queueMicrotask(runPostPasteSync);
    }
    setTimeout(runPostPasteSync, 0);
    if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(runPostPasteSync);
    }
}, true);


window.syncTextColorIndicators = function(color) {
    if (!color) return;
    let hex = color;
    if (window.TemplateCSSColorEngine && typeof window.TemplateCSSColorEngine.toHex === 'function') {
        const h = window.TemplateCSSColorEngine.toHex(color);
        if (h) hex = h;
    } else if (typeof color === 'string' && color.startsWith('rgb')) {
        const m = color.match(/\d+/g);
        if (m && m.length >= 3) {
            hex = '#' + [m[0], m[1], m[2]].map(x => Math.min(255, Math.max(0, parseInt(x))).toString(16).padStart(2, '0')).join('');
        }
    }
    if (!hex) return;

    const ids = ['ctx-text-color-bar-text', 'ctx-text-color-bar-wa', 'float-text-color-bar', 'float-color', 'text-color'];
    ids.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.style.backgroundColor = hex;
            el.style.background = hex;
        }
    });

    document.querySelectorAll('.float-color-bar#float-text-color-bar, [id^="ctx-text-color-bar"], #text-color, #float-color').forEach(el => {
        el.style.backgroundColor = hex;
        el.style.background = hex;
    });
};

window.syncTextColorIndicatorsFromElement = function(el) {
    if (!el && typeof state !== 'undefined') el = state.selectedEl;
    if (!el) return null;

    let color = null;
    if (window.TemplateCSSColorEngine && typeof window.TemplateCSSColorEngine.scanElement === 'function') {
        try {
            const scan = window.TemplateCSSColorEngine.scanElement(el);
            if (scan && scan.texts && scan.texts.length > 0) {
                color = scan.texts[0].hex;
            }
        } catch (e) {}
    }

    if (!color) {
        const editable = el.querySelector('[contenteditable="true"], .wa-text') ||
                         el.querySelector('.element-content > div') ||
                         el.querySelector('.element-content') || el;
        if (editable) {
            const styled = editable.querySelector('[style*="color"]') || editable.querySelector('font[color]') || editable;
            if (styled && window.getComputedStyle) {
                const comp = window.getComputedStyle(styled).color;
                if (comp) color = comp;
            }
        }
    }

    if (color && typeof window.syncTextColorIndicators === 'function') {
        window.syncTextColorIndicators(color);
    }
    return color;
};

function execCmd(cmd, val) { 
    let preservedPartialApplied = false;
    const isHfTarget = !!(
        (state.selectedEl && state.selectedEl.classList && (state.selectedEl.classList.contains('op-hf-box') || state.selectedEl.getAttribute('data-hf-locked') === 'true')) ||
        (document.activeElement && document.activeElement.closest && document.activeElement.closest('.op-hf-box'))
    );
    if (isHfTarget && window.MasterHeaderFooterEngine && typeof window.MasterHeaderFooterEngine.applyExecCommandToHeaderFooter === 'function') {
        const hfCmds = ['justifyLeft', 'justifyCenter', 'justifyRight', 'foreColor', 'fontName', 'bold', 'italic', 'underline', 'strikeThrough'];
        if (hfCmds.includes(cmd)) {
            if (window.MasterHeaderFooterEngine.applyExecCommandToHeaderFooter(cmd, val)) {
                return;
            }
        }
    }
    if (cmd === 'foreColor' && val) {
        if (typeof window.syncTextColorIndicators === 'function') {
            window.syncTextColorIndicators(val);
        }
    }
    if(cmd === 'foreColor' && state.selectedEl && state.selectedEl.getAttribute('data-type') === 'shape') {
        const shapeDiv = state.selectedEl.querySelector('.element-content div');
        if(shapeDiv) shapeDiv.style.background = val;
        const svgShape = state.selectedEl.querySelector('svg *');
        if(svgShape) svgShape.style.stroke = val;
        updateThumbnails();
        pushHistory();
        return;
    }

    if (cmd === 'foreColor' && state.selectedEl) {
        const waText = state.selectedEl.querySelector ? (state.selectedEl.querySelector('.wa-text') || (state.selectedEl.classList.contains('wa-text') ? state.selectedEl : null)) : null;
        if (waText) {
            const sel = window.getSelection();
            const hasActiveHighlight = sel && sel.rangeCount > 0 && !sel.isCollapsed && waText.contains(sel.getRangeAt(0).commonAncestorContainer);
            if (hasActiveHighlight) {
                try { document.execCommand('styleWithCSS', false, true); } catch(e) {}
                document.execCommand('foreColor', false, val);
                try { document.execCommand('styleWithCSS', false, false); } catch(e) {}
                waText.querySelectorAll('[style*="color"]').forEach(el => {
                    if (el.style && el.style.color) {
                        el.style.setProperty('color', el.style.color, 'important');
                        el.style.setProperty('-webkit-text-fill-color', el.style.color, 'important');
                    }
                });
                waText.querySelectorAll('font[color]').forEach(f => {
                    const c = f.getAttribute('color');
                    f.style.setProperty('color', c, 'important');
                    f.style.setProperty('-webkit-text-fill-color', c, 'important');
                });
            } else {
                waText.querySelectorAll('[style*="color"], font[color]').forEach(child => {
                    child.style.setProperty('color', val, 'important');
                    child.style.setProperty('-webkit-text-fill-color', val, 'important');
                    if (child.hasAttribute('color')) child.removeAttribute('color');
                });
            }
            waText.style.setProperty('color', val, 'important');
            waText.style.setProperty('-webkit-text-fill-color', val, 'important');
            if (typeof syncWordArt === 'function') syncWordArt(state.selectedEl);
            if (typeof updateThumbnails === 'function') updateThumbnails();
            if (typeof pushHistory === 'function') pushHistory();
            if (!state.isProgrammaticUpdate && typeof updateFloatToolbarValues === 'function') updateFloatToolbarValues();
            return;
        }
    }
    
    // --- NEW: Multi-Cell Table Formatting ---
    // If the user has multiple table cells selected (e.g. via the green cross), apply the formatting to all of them.
    if (window._tableSelectedCells && window._tableSelectedCells.length > 1) {
        try { document.execCommand('styleWithCSS', false, true); } catch(e) {}
        const sel = window.getSelection();
        
        window._tableSelectedCells.forEach(cell => {
            const editable = cell.querySelector('[contenteditable="true"]') || cell;
            editable.focus();
            sel.selectAllChildren(editable);
            
            if (cmd === 'hiliteColor' || cmd === 'backColor') {
                applySeamlessHighlight(editable, val);
            } else {
                document.execCommand(cmd, false, val);
            }
        });
        
        try { document.execCommand('styleWithCSS', false, false); } catch(e) {}
        
        // Restore focus to the first cell so the user doesn't lose their cursor
        const firstEditable = window._tableSelectedCells[0].querySelector('[contenteditable="true"]') || window._tableSelectedCells[0];
        firstEditable.focus();
        sel.selectAllChildren(firstEditable);
        if(sel.rangeCount > 0) state.lastRange = sel.getRangeAt(0).cloneRange();
        
        if(!state.isProgrammaticUpdate) updateFloatToolbarValues();
        return;
    }

    // Crucial fix: The native OS color picker (<input type="color">) steals focus when opened.
    // If we don't restore the selection before executing the command, it fails because
    // the text box is no longer the active selection.
    if (cmd !== 'fontName' && !(window.TextSelectionKeeper && typeof window.TextSelectionKeeper.isProtectedFocusActive === 'function' && window.TextSelectionKeeper.isProtectedFocusActive()) && state.lastRange && state.lastRange.commonAncestorContainer && state.lastRange.commonAncestorContainer.isConnected) {
        if (!state.selectedEl || state.selectedEl.contains(state.lastRange.commonAncestorContainer)) {
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(state.lastRange);
        }
    }
    
    // Enable styleWithCSS to force the browser to use <span style="..."> instead of legacy <font> tags.
    // Legacy <font> tags notoriously fail to apply when the selection includes <br> tags or spans across complex nodes.
    try { document.execCommand('styleWithCSS', false, true); } catch(e) {}
    
    if (cmd === 'hiliteColor' || cmd === 'backColor') {
        const sel = window.getSelection();
        let editableRoot = null;
        if (sel && sel.rangeCount > 0 && sel.anchorNode) {
            const anchorEl = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
            if (anchorEl && anchorEl.closest) {
                editableRoot = anchorEl.closest('[contenteditable="true"]');
            }
        }
        if (!editableRoot && state.selectedEl) {
            editableRoot = state.selectedEl.querySelector('[contenteditable="true"]') ||
                           (state.selectedEl.getAttribute('contenteditable') === 'true' ? state.selectedEl : null);
        }
        if (editableRoot) {
            applySeamlessHighlight(editableRoot, val);
        } else {
            document.execCommand('hiliteColor', false, val);
            document.execCommand('backColor', false, val);
        }
    } else if (cmd === 'fontName' && state.selectedEl) {
        preservedPartialApplied = false;
        const waText = state.selectedEl.querySelector('.wa-text');
        if (waText) {
            waText.style.fontFamily = val;
            if (typeof syncWordArt === 'function') syncWordArt(state.selectedEl);
        } else {
            const editableRoot = state.selectedEl.querySelector('[contenteditable="true"]') ||
                                 state.selectedEl.querySelector('.element-content > div') ||
                                 state.selectedEl.querySelector('.element-content');
            const sel = window.getSelection();
            const keeperRange = (window.TextSelectionKeeper && typeof window.TextSelectionKeeper.getValidRange === 'function')
                ? window.TextSelectionKeeper.getValidRange(state.selectedEl)
                : null;
            const liveRange = (sel && sel.rangeCount > 0 && !sel.getRangeAt(0).collapsed && state.selectedEl.contains(sel.getRangeAt(0).commonAncestorContainer))
                ? sel.getRangeAt(0)
                : null;
            const targetRange = liveRange || keeperRange;
            const isPartialRange = !!(targetRange && !targetRange.collapsed && editableRoot &&
                !(window.TextSelectionKeeper && typeof window.TextSelectionKeeper.isFullEditableSelection === 'function' && window.TextSelectionKeeper.isFullEditableSelection(editableRoot, targetRange)));

            if (isPartialRange) {
                const res = applyPureFontFamilyToEditable(editableRoot, targetRange, val, true);
                if (res.firstText && res.lastText) {
                    const nextRange = document.createRange();
                    nextRange.setStart(res.firstText, 0);
                    nextRange.setEnd(res.lastText, res.lastText.length);
                    state.lastRange = nextRange.cloneRange();
                    if (window.TextSelectionKeeper && typeof window.TextSelectionKeeper.setRange === 'function') {
                        window.TextSelectionKeeper.setRange(nextRange, editableRoot, state.selectedEl);
                    }
                    const aeNow = document.activeElement;
                    const activeInSearch = !!(aeNow && aeNow.classList && aeNow.classList.contains('vf-dropdown-search'));
                    const activeIsInput = !!(aeNow && !activeInSearch && (aeNow.tagName === 'INPUT' || aeNow.tagName === 'TEXTAREA' || aeNow.tagName === 'SELECT'));
                    if (!activeIsInput && sel) {
                        sel.removeAllRanges();
                        sel.addRange(nextRange);
                    }
                    preservedPartialApplied = true;
                }
                if (editableRoot && (state.selectedEl.getAttribute('data-next-box') || state.selectedEl.getAttribute('data-prev-box')) && typeof window.flowTextBoxes === 'function') {
                    window.flowTextBoxes(state.selectedEl);
                }
            } else if (editableRoot) {
                const applyFontFamilyToRoot = (rootEl) => {
                    if (!rootEl) return;
                    rootEl.style.fontFamily = val;
                    rootEl.querySelectorAll('[style*="font-family"], font[face]').forEach(child => {
                        child.style.fontFamily = val;
                        if (child.hasAttribute('face')) child.removeAttribute('face');
                    });
                };
                const isLinkedChain = !!(state.selectedEl.getAttribute('data-next-box') || state.selectedEl.getAttribute('data-prev-box'));
                if (isLinkedChain && typeof window.applyToLinkedTextBoxChain === 'function') {
                    window.applyToLinkedTextBoxChain(state.selectedEl, (box, boxContent) => {
                        applyFontFamilyToRoot(boxContent);
                    });
                    if (typeof window.flowTextBoxes === 'function') {
                        window.flowTextBoxes(state.selectedEl);
                    }
                } else {
                    applyFontFamilyToRoot(editableRoot);
                }
            } else {
                document.execCommand('fontName', false, val);
            }
        }
        if (typeof window.clearGranularTextHistory === 'function') {
            const ed = state.selectedEl.querySelector ? (state.selectedEl.querySelector('[contenteditable="true"]') || state.selectedEl) : state.selectedEl;
            window.clearGranularTextHistory(ed);
        }
        if (typeof window.pushHistory === 'function') window.pushHistory(true);
        else if (typeof pushHistory === 'function') pushHistory(true);
        if (preservedPartialApplied && window.TextSelectionKeeper && typeof window.TextSelectionKeeper.syncGhost === 'function') {
            window.TextSelectionKeeper.syncGhost();
        }
    } else {
        document.execCommand(cmd, false, val); 
    }
    
    try { document.execCommand('styleWithCSS', false, false); } catch(e) {}
    
    // Ensure focus returns to the target text box (unless user is actively typing inside a non-search input)
    if (state.selectedEl) {
        const aeCheck = document.activeElement;
        const isSearch = !!(aeCheck && aeCheck.classList && aeCheck.classList.contains('vf-dropdown-search'));
        const isOtherInput = !!(aeCheck && !isSearch && (aeCheck.tagName === 'INPUT' || aeCheck.tagName === 'TEXTAREA' || aeCheck.tagName === 'SELECT'));
        const textEditBox = state.selectedEl.querySelector('[contenteditable="true"]');
        if (!isOtherInput && textEditBox && document.activeElement !== textEditBox) {
            textEditBox.focus();
        }
    } 
    
    const sel = window.getSelection();
    if (!preservedPartialApplied && sel.rangeCount > 0 && (!state.selectedEl || state.selectedEl.contains(sel.getRangeAt(0).commonAncestorContainer))) {
        const rNow = sel.getRangeAt(0);
        if (!rNow.collapsed || !(window.TextSelectionKeeper && typeof window.TextSelectionKeeper.isProtectedFocusActive === 'function' && window.TextSelectionKeeper.isProtectedFocusActive())) {
            state.lastRange = rNow.cloneRange();
        }
    }
    
    if(!state.isProgrammaticUpdate) updateFloatToolbarValues();
    if (typeof window.syncFormatButtonHighlights === 'function') {
        window.syncFormatButtonHighlights();
    }
    if (typeof updateThumbnails === 'function') updateThumbnails();
}


function execFloatCmd(cmd, val) {
    state.isProgrammaticUpdate = true;
    if (state.lastRange && state.lastRange.commonAncestorContainer && state.lastRange.commonAncestorContainer.isConnected) {
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(state.lastRange);
    }
    execCmd(cmd, val);
    if (typeof window.syncFormatButtonHighlights === 'function') {
        window.syncFormatButtonHighlights();
    }
    setTimeout(() => { 
        state.isProgrammaticUpdate = false; 
        updateFloatToolbarValues();
    }, 100);
}


function syncSpellCheckRibbonButton() {
    const btn = document.getElementById('review-spellcheck-btn');
    if (!btn) return;
    const isOn = (typeof state !== 'undefined' && state.spellCheck !== undefined)
        ? !!state.spellCheck
        : (localStorage.getItem('opub_spellcheck') !== 'false');
    btn.classList.toggle('active-tool', isOn);
    btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
}

function toggleSpellCheck() {
    const currentlyOn = (typeof state !== 'undefined' && state.spellCheck !== undefined)
        ? !!state.spellCheck
        : (localStorage.getItem('opub_spellcheck') !== 'false');
    state.spellCheck = !currentlyOn;
    try { localStorage.setItem('opub_spellcheck', state.spellCheck ? 'true' : 'false'); } catch(e) {}
    document.body.setAttribute('spellcheck', 'false');

    if (!state.spellCheck) {
        document.querySelectorAll('.pub-element [contenteditable="true"], [contenteditable="true"]').forEach(el => {
            if (el.classList.contains('wa-text')) return;
            el.setAttribute('spellcheck', 'false');
        });
    }

    if (window.SpellCheckEngine && typeof window.SpellCheckEngine.run === 'function') {
        window.SpellCheckEngine.run();
    }

    syncSpellCheckRibbonButton();

    const statusEl = document.getElementById('status-msg');
    if (statusEl) {
        const msg = state.spellCheck ? 'Spell Check: ON' : 'Spell Check: OFF';
        statusEl.innerText = (typeof window.t === 'function') ? window.t(msg) : msg;
    }
}

if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', syncSpellCheckRibbonButton);
    } else {
        setTimeout(syncSpellCheckRibbonButton, 0);
    }
}

function openThesaurus() { 
    if (window.ThesaurusTool) {
        window.ThesaurusTool.toggleSidebar();
    } else {
        window.open('https://www.thesaurus.com/', '_blank'); 
    }
}


const OP_FONT_WEIGHTS = [
    { weight: 100, label: 'Thin' },
    { weight: 200, label: 'Extra Light' },
    { weight: 300, label: 'Light' },
    { weight: 400, label: 'Regular' },
    { weight: 500, label: 'Medium' },
    { weight: 600, label: 'Semi Bold' },
    { weight: 700, label: 'Bold' },
    { weight: 800, label: 'Extra Bold' },
    { weight: 900, label: 'Black' }
];
const OP_FONT_WEIGHT_LABELS = OP_FONT_WEIGHTS.reduce((acc, item) => {
    acc[item.weight] = item.label;
    return acc;
}, {});

function normalizeComputedFontWeight(rawFw) {
    if (typeof rawFw === 'number' && Number.isFinite(rawFw)) {
        const clamped = Math.max(100, Math.min(900, Math.round(rawFw / 100) * 100));
        return clamped;
    }
    const s = String(rawFw || '').trim().toLowerCase();
    if (!s || s === 'normal') return 400;
    if (s === 'bold' || s === 'bolder') return 700;
    if (s === 'lighter') return 300;
    const n = parseInt(s, 10);
    if (Number.isFinite(n) && n > 0) {
        return Math.max(100, Math.min(900, Math.round(n / 100) * 100));
    }
    return 400;
}

window.ensureFontWeightSplitButtons = function() {
    const candidates = document.querySelectorAll('#ribbon-bold-btn, #float-bold-btn, #template-float-bold-btn, #float-fallback-bold-btn, .modern-format-btn[onclick*="bold"], .float-mini-btn[onclick*="bold"], #float-toolbar .mini-btn[onclick*="bold"]');
    candidates.forEach(btn => {
        if (!btn || !btn.parentNode) return;
        const inSplit = btn.closest('.font-weight-split');
        if (inSplit) {
            btn.classList.add('font-weight-main-btn');
            return;
        }
        const split = document.createElement('div');
        const isFloat = btn.classList.contains('float-mini-btn') || !!(btn.closest && btn.closest('#float-toolbar'));
        split.className = isFloat ? 'font-weight-split float-fw-split' : 'font-weight-split';
        if (btn.id) split.id = `${btn.id}-split`;

        btn.parentNode.insertBefore(split, btn);
        btn.classList.add('font-weight-main-btn');
        btn.setAttribute('onmousedown', btn.getAttribute('onmousedown') || 'event.preventDefault()');
        split.appendChild(btn);

        const arrow = document.createElement('div');
        arrow.className = 'font-weight-arrow-btn';
        if (btn.id) arrow.id = `${btn.id}-arrow`;
        arrow.setAttribute('onmousedown', 'event.preventDefault()');
        arrow.setAttribute('onclick', 'if(window.toggleFontWeightMenu) window.toggleFontWeightMenu(this, event)');
        arrow.setAttribute('title', 'Select Font Weight (100 to 900)');
        arrow.setAttribute('aria-haspopup', 'menu');
        arrow.setAttribute('aria-expanded', 'false');
        arrow.innerHTML = '&#9662;';
        split.appendChild(arrow);
    });
};

if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            if (typeof window.ensureFontWeightSplitButtons === 'function') window.ensureFontWeightSplitButtons();
        });
    } else {
        setTimeout(() => {
            if (typeof window.ensureFontWeightSplitButtons === 'function') window.ensureFontWeightSplitButtons();
        }, 0);
    }
    window.addEventListener('load', () => {
        setTimeout(() => {
            if (typeof window.ensureFontWeightSplitButtons === 'function') window.ensureFontWeightSplitButtons();
        }, 120);
    });
}

window.closeFontWeightMenu = function() {
    const menu = document.getElementById('op-font-weight-menu');
    if (menu) menu.style.display = 'none';
    document.querySelectorAll('.font-weight-split.open').forEach(s => s.classList.remove('open'));
    document.querySelectorAll('.font-weight-arrow-btn[aria-expanded="true"]').forEach(a => a.setAttribute('aria-expanded', 'false'));
    window._activeFontWeightSplit = null;
};

window.toggleFontWeightMenu = function(triggerEl, ev) {
    if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();

    let menu = document.getElementById('op-font-weight-menu');
    if (!menu) {
        menu = document.createElement('div');
        menu.id = 'op-font-weight-menu';
        menu.setAttribute('role', 'menu');
        menu.innerHTML = `<div class="op-fw-header">Font Weight</div>` +
            OP_FONT_WEIGHTS.map(w => `
                <div class="op-fw-item" role="menuitem" data-weight="${w.weight}" onmousedown="event.preventDefault()" onclick="window.applyFontWeight(${w.weight})" style="font-weight:${w.weight};">
                    <span class="op-fw-check"><i class="fas fa-check"></i></span>
                    <span class="op-fw-num">${w.weight}</span>
                    <span class="op-fw-label">${w.label}</span>
                </div>
            `).join('');
        document.body.appendChild(menu);

        if (!window._fontWeightMenuBound) {
            window._fontWeightMenuBound = true;
            document.addEventListener('mousedown', (e) => {
                const m = document.getElementById('op-font-weight-menu');
                if (!m || m.style.display !== 'block') return;
                if (m.contains(e.target)) return;
                if (e.target && e.target.closest && e.target.closest('.font-weight-split')) return;
                window.closeFontWeightMenu();
            });
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') window.closeFontWeightMenu();
            });
        }
    }

    const anchor = (triggerEl && triggerEl.closest && triggerEl.closest('.font-weight-split')) || triggerEl || document.getElementById('ribbon-bold-split');
    const isVisible = menu.style.display === 'block';
    if (isVisible && window._activeFontWeightSplit === anchor) {
        window.closeFontWeightMenu();
        return;
    }

    document.querySelectorAll('.font-weight-split.open').forEach(s => s.classList.remove('open'));
    document.querySelectorAll('.font-weight-arrow-btn[aria-expanded="true"]').forEach(a => a.setAttribute('aria-expanded', 'false'));

    const activeWeight = window._activeFontWeight || 400;
    menu.querySelectorAll('.op-fw-item').forEach(item => {
        item.classList.toggle('active', Number(item.getAttribute('data-weight')) === activeWeight);
    });

    menu.style.display = 'block';
    if (anchor && anchor.getBoundingClientRect) {
        const rect = anchor.getBoundingClientRect();
        const menuW = menu.offsetWidth || 176;
        const menuH = menu.offsetHeight || 280;
        const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuW - 8));
        const fitsBelow = (rect.bottom + 4 + menuH) <= (window.innerHeight - 8);
        const top = fitsBelow
            ? (rect.bottom + 4)
            : Math.max(8, rect.top - menuH - 4);
        menu.style.left = `${left}px`;
        menu.style.top = `${top}px`;
    }

    if (anchor && anchor.classList) {
        anchor.classList.add('open');
        const arrow = anchor.querySelector('.font-weight-arrow-btn');
        if (arrow) arrow.setAttribute('aria-expanded', 'true');
    }
    window._activeFontWeightSplit = anchor || null;
};

function applyFontWeightToRange(range, wStr) {
    if (!range || range.collapsed) return false;
    const ancestor = range.commonAncestorContainer;
    const ancestorEl = ancestor.nodeType === 1 ? ancestor : ancestor.parentElement;

    if (range.startContainer === range.endContainer && range.startContainer.nodeType === 3) {
        const tNode = range.startContainer;
        const parentEl = tNode.parentElement;
        if (parentEl && parentEl.tagName === 'SPAN' && parentEl.childNodes.length === 1 &&
            range.startOffset === 0 && range.endOffset === tNode.nodeValue.length) {
            parentEl.style.fontWeight = wStr;
            return true;
        }
    } else if (ancestorEl && ancestorEl.tagName === 'SPAN' && range.toString() === ancestorEl.textContent) {
        ancestorEl.style.fontWeight = wStr;
        return true;
    }

    const walkerRoot = ancestor.nodeType === 1 ? ancestor : ancestor.parentNode;
    if (!walkerRoot) return false;
    const walker = document.createTreeWalker(walkerRoot, NodeFilter.SHOW_TEXT, null);
    const intersecting = [];
    let cur;
    while ((cur = walker.nextNode())) {
        if (!cur.nodeValue) continue;
        try {
            if (range.intersectsNode(cur)) intersecting.push(cur);
        } catch (err) {}
    }
    if (intersecting.length === 0) return false;

    const wrappedSpans = [];
    const startCont = range.startContainer;
    const startOff = range.startOffset;
    const endCont = range.endContainer;
    const endOff = range.endOffset;

    intersecting.forEach(tNode => {
        let targetText = tNode;
        let localStart = (targetText === startCont) ? startOff : 0;
        let localEnd = (targetText === endCont) ? endOff : targetText.nodeValue.length;

        if (localEnd < targetText.nodeValue.length && localEnd > 0) {
            targetText.splitText(localEnd);
        }
        if (localStart > 0 && localStart < targetText.nodeValue.length) {
            targetText = targetText.splitText(localStart);
        }
        if (!targetText.nodeValue) return;

        const parent = targetText.parentElement;
        if (parent && parent.tagName === 'SPAN' && parent.childNodes.length === 1) {
            parent.style.fontWeight = wStr;
            wrappedSpans.push(parent);
        } else {
            const span = document.createElement('span');
            span.style.fontWeight = wStr;
            targetText.parentNode.insertBefore(span, targetText);
            span.appendChild(targetText);
            wrappedSpans.push(span);
        }
    });

    if (wrappedSpans.length > 0) {
        const sel = window.getSelection();
        if (sel) {
            const newRange = document.createRange();
            newRange.setStartBefore(wrappedSpans[0]);
            newRange.setEndAfter(wrappedSpans[wrappedSpans.length - 1]);
            sel.removeAllRanges();
            sel.addRange(newRange);
            if (typeof state !== 'undefined') state.lastRange = newRange.cloneRange();
        }
        return true;
    }
    return false;
}

window.applyFontWeight = function(weight) {
    const wNum = normalizeComputedFontWeight(weight);
    const wStr = String(wNum);
    window.closeFontWeightMenu();

    if (typeof state !== 'undefined' && state.lastRange && state.lastRange.commonAncestorContainer && state.lastRange.commonAncestorContainer.isConnected) {
        if (!state.selectedEl || state.selectedEl.contains(state.lastRange.commonAncestorContainer)) {
            const sel = window.getSelection();
            if (sel) {
                sel.removeAllRanges();
                sel.addRange(state.lastRange);
            }
        }
    }

    if (window._tableSelectedCells && window._tableSelectedCells.length > 1) {
        window._tableSelectedCells.forEach(cell => {
            const editable = cell.querySelector('[contenteditable="true"]') || cell;
            editable.style.fontWeight = wStr;
            editable.querySelectorAll('[style*="font-weight"], b, strong').forEach(n => {
                n.style.fontWeight = wStr;
            });
        });
        if (typeof window.syncFormatButtonHighlights === 'function') window.syncFormatButtonHighlights();
        if (typeof updateFloatToolbarValues === 'function') updateFloatToolbarValues();
        if (typeof updateThumbnails === 'function') updateThumbnails();
        if (typeof pushHistory === 'function') pushHistory();
        return;
    }

    const sel = window.getSelection();
    const activeRange = (sel && sel.rangeCount > 0) ? sel.getRangeAt(0) : null;
    const selectedEl = (typeof state !== 'undefined') ? state.selectedEl : null;

    let applied = false;
    if (activeRange && !activeRange.collapsed) {
        const anc = activeRange.commonAncestorContainer;
        const ancEl = anc.nodeType === 1 ? anc : anc.parentElement;
        const editable = ancEl && ancEl.closest ? ancEl.closest('[contenteditable="true"]') : null;
        if (editable && (!selectedEl || selectedEl.contains(editable))) {
            applied = applyFontWeightToRange(activeRange, wStr);
        }
    }

    if (!applied && selectedEl) {
        const waText = selectedEl.querySelector ? (selectedEl.querySelector('.wa-text') || (selectedEl.classList.contains('wa-text') ? selectedEl : null)) : null;
        const editable = selectedEl.getAttribute('contenteditable') === 'true'
            ? selectedEl
            : (selectedEl.querySelector ? selectedEl.querySelector('[contenteditable="true"]') : null);

        if (editable) {
            const caretInsideEditable = Boolean(
                document.activeElement &&
                editable.contains(document.activeElement) &&
                activeRange &&
                activeRange.collapsed &&
                editable.contains(activeRange.startContainer)
            );
            if (caretInsideEditable) {
                const anchorEl = activeRange.startContainer.nodeType === 1 ? activeRange.startContainer : activeRange.startContainer.parentElement;
                const spanEl = anchorEl && anchorEl.closest ? anchorEl.closest('span') : null;
                if (spanEl && editable.contains(spanEl) && spanEl !== editable) {
                    spanEl.style.fontWeight = wStr;
                } else {
                    const blockEl = anchorEl && anchorEl.closest ? anchorEl.closest('p, li, div') : null;
                    if (blockEl && editable.contains(blockEl) && blockEl !== editable) {
                        blockEl.style.fontWeight = wStr;
                    } else {
                        editable.style.fontWeight = wStr;
                    }
                }
                applied = true;
            } else {
                editable.style.fontWeight = wStr;
                editable.querySelectorAll('[style*="font-weight"], b, strong').forEach(n => {
                    n.style.fontWeight = wStr;
                });
                applied = true;
            }
        } else if (waText) {
            waText.style.fontWeight = wStr;
            applied = true;
        }
        if (applied && waText && typeof syncWordArt === 'function') {
            syncWordArt(selectedEl);
        }
    }

    if (!applied) return;

    if (typeof window.syncFormatButtonHighlights === 'function') {
        window.syncFormatButtonHighlights();
    }
    if (typeof updateFloatToolbarValues === 'function') updateFloatToolbarValues();
    if (typeof updateThumbnails === 'function') updateThumbnails();
    if (typeof pushHistory === 'function') pushHistory();
};

window.syncFormatButtonHighlights = function(customNode) {
    let node = customNode;
    if (node === undefined) {
        const rangeIsInsideSelected = state.lastRange &&
            state.lastRange.startContainer &&
            state.lastRange.startContainer.isConnected &&
            (!state.selectedEl || state.selectedEl.contains(state.lastRange.startContainer));

        if (rangeIsInsideSelected) {
            node = state.lastRange.startContainer;
            if (node.nodeType === 3) {
                node = node.parentNode;
            } else {
                const offset = state.lastRange.startOffset;
                if (node.childNodes.length > offset) {
                    let child = node.childNodes[offset];
                    if (child.nodeType === 3) child = child.parentNode;
                    if (child && child.nodeType === 1) node = child;
                }
            }
        } else if (state.selectedEl && state.selectedEl.nodeType === 1) {
            const editable = (state.selectedEl.classList.contains('op-hf-box') && window.MasterHeaderFooterEngine)
                ? window.MasterHeaderFooterEngine.getActiveHfEditable(state.selectedEl)
                : (state.selectedEl.querySelector('[contenteditable="true"], .wa-text') ||
                   state.selectedEl.querySelector('.element-content > div') ||
                   state.selectedEl);
            const styledChild = editable ? editable.querySelector('[style*="font-family"], [style*="font-weight"], font[face], b, strong, i, em, u, s, strike, del, [style*="line-through"]') : null;
            node = styledChild || editable;
        }
    }

    let isBold = false;
    let activeWeight = 400;
    let isItalic = false;
    let isUnderline = false;
    let isStrike = false;

    const hasTextContext = !!(state.selectedEl && (
        state.selectedEl.classList.contains('op-hf-box') ||
        state.selectedEl.querySelector('[contenteditable="true"], .wa-text') ||
        state.selectedEl.getAttribute('contenteditable') === 'true'
    ));

    if (hasTextContext && node && node.nodeType === 1) {
        let isBoldCmd = false;
        try { isBoldCmd = document.queryCommandState('bold'); } catch(e) {}
        try { isItalic = document.queryCommandState('italic'); } catch(e) {}
        try { isUnderline = document.queryCommandState('underline'); } catch(e) {}
        try { isStrike = document.queryCommandState('strikeThrough'); } catch(e) {}

        const computed = window.getComputedStyle(node);
        if (computed) {
            activeWeight = normalizeComputedFontWeight(computed.fontWeight);
        }
        if (activeWeight < 600 && isBoldCmd) {
            activeWeight = 700;
        }
        isBold = activeWeight >= 600;
        if (!isBold && node.closest && node.closest('b, strong')) {
            if (activeWeight < 600) activeWeight = 700;
            isBold = true;
        }

        if (!isItalic && computed) {
            const fs = computed.fontStyle;
            const hasItalicAncestor = !!(node.closest && node.closest('i, em, [style*="font-style: italic"], [style*="font-style: oblique"]'));
            isItalic = fs === 'italic' || fs === 'oblique' || hasItalicAncestor;
        }
        if (!isUnderline && computed) {
            const td = computed.textDecorationLine || computed.textDecoration || '';
            const hasUnderlineAncestor = !!(node.closest && node.closest('u, ins, [style*="text-decoration: underline"]'));
            isUnderline = td.includes('underline') || hasUnderlineAncestor;
        }
        if (!isStrike && computed) {
            const td = computed.textDecorationLine || computed.textDecoration || '';
            const hasStrikeAncestor = !!(node.closest && node.closest('s, strike, del, [style*="line-through"]'));
            isStrike = td.includes('line-through') || hasStrikeAncestor;
        }
    }

    if (typeof window.ensureFontWeightSplitButtons === 'function') {
        window.ensureFontWeightSplitButtons();
    }

    window._activeFontWeight = activeWeight;
    document.querySelectorAll('.font-weight-split').forEach(split => {
        split.classList.toggle('active', !!isBold);
        split.classList.toggle('active-tool', !!isBold);
    });

    const weightTitle = `Bold / Font Weight: ${activeWeight} (${OP_FONT_WEIGHT_LABELS[activeWeight] || 'Regular'})`;
    const fwMenu = document.getElementById('op-font-weight-menu');
    if (fwMenu) {
        fwMenu.querySelectorAll('.op-fw-item').forEach(item => {
            item.classList.toggle('active', Number(item.getAttribute('data-weight')) === activeWeight);
        });
    }

    const boldBtns = document.querySelectorAll('#ribbon-bold-btn, #float-bold-btn, #template-float-bold-btn, #float-fallback-bold-btn, .modern-format-btn[onclick*="bold"], .float-mini-btn[onclick*="bold"], #float-toolbar .mini-btn[onclick*="bold"]');
    boldBtns.forEach(btn => {
        btn.classList.toggle('active', !!isBold);
        btn.classList.toggle('active-tool', !!isBold);
        btn.setAttribute('aria-pressed', isBold ? 'true' : 'false');
        btn.setAttribute('title', weightTitle);
    });

    const italicBtns = document.querySelectorAll('#ribbon-italic-btn, #float-italic-btn, #template-float-italic-btn, #float-fallback-italic-btn, .modern-format-btn[onclick*="italic"], .float-mini-btn[onclick*="italic"], #float-toolbar .mini-btn[onclick*="italic"]');
    italicBtns.forEach(btn => {
        btn.classList.toggle('active', !!isItalic);
        btn.classList.toggle('active-tool', !!isItalic);
        btn.setAttribute('aria-pressed', isItalic ? 'true' : 'false');
    });

    const underlineBtns = document.querySelectorAll('#ribbon-underline-btn, #float-underline-btn, #template-float-underline-btn, #float-fallback-underline-btn, .modern-format-btn[onclick*="underline"], .float-mini-btn[onclick*="underline"], #float-toolbar .mini-btn[onclick*="underline"]');
    underlineBtns.forEach(btn => {
        btn.classList.toggle('active', !!isUnderline);
        btn.classList.toggle('active-tool', !!isUnderline);
        btn.setAttribute('aria-pressed', isUnderline ? 'true' : 'false');
    });

    const strikeBtns = document.querySelectorAll('#ribbon-strikethrough-btn, #float-strikethrough-btn, #template-float-strikethrough-btn, #float-fallback-strikethrough-btn, .modern-format-btn[onclick*="strikeThrough"], .float-mini-btn[onclick*="strikeThrough"], #float-toolbar .mini-btn[onclick*="strikeThrough"]');
    strikeBtns.forEach(btn => {
        btn.classList.toggle('active', !!isStrike);
        btn.classList.toggle('active-tool', !!isStrike);
        btn.setAttribute('aria-pressed', isStrike ? 'true' : 'false');
    });

    let activeHeadingLevel = null;
    if (hasTextContext) {
        activeHeadingLevel = '0';
        const probeEl = (node && node.nodeType === 1) ? node : (node && node.parentElement ? node.parentElement : null);
        const hBlock = probeEl && probeEl.closest ? probeEl.closest('h1, h2, h3, [data-heading-level]') : null;
        if (hBlock && !hBlock.classList.contains('pub-element')) {
            const attrLvl = hBlock.getAttribute('data-heading-level');
            if (attrLvl === '1' || attrLvl === '2' || attrLvl === '3') {
                activeHeadingLevel = attrLvl;
            } else if (/^H[123]$/i.test(hBlock.tagName)) {
                activeHeadingLevel = hBlock.tagName.slice(1);
            }
        } else {
            const pBlock = probeEl && probeEl.closest ? probeEl.closest('p') : null;
            if (!pBlock && state.selectedEl && state.selectedEl.getAttribute) {
                const boxLvl = state.selectedEl.getAttribute('data-heading-level');
                if (boxLvl === '1' || boxLvl === '2' || boxLvl === '3') {
                    activeHeadingLevel = boxLvl;
                }
            }
        }
    }
    document.querySelectorAll('#group-format-references .op-heading-level-btn[data-heading-level]').forEach(btn => {
        const isActive = activeHeadingLevel !== null && btn.getAttribute('data-heading-level') === activeHeadingLevel;
        btn.classList.toggle('active-tool', isActive);
        btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    });
};


function updateFloatToolbarValues() {
    const activeId = document.activeElement ? document.activeElement.id : null;
    if(['float-font', 'float-size', 'font-size', 'ribbon-font-btn', 'ctx-font-size-text', 'ctx-font-size-wa'].includes(activeId)) return;

    let node = null;
    const rangeIsInsideSelected = state.lastRange &&
        state.lastRange.startContainer &&
        state.lastRange.startContainer.isConnected &&
        (!state.selectedEl || state.selectedEl.contains(state.lastRange.startContainer));

    if (rangeIsInsideSelected) {
        // Pinpoint the exact text node the cursor is touching
        node = state.lastRange.startContainer;
        if (node.nodeType === 3) {
            node = node.parentNode;
        } else {
            // If the browser targets a wrapper, dig down to the exact child element
            const offset = state.lastRange.startOffset;
            if (node.childNodes.length > offset) {
                let child = node.childNodes[offset];
                if (child.nodeType === 3) child = child.parentNode;
                if (child && child.nodeType === 1) node = child;
            }
        }
    } else if (state.selectedEl && state.selectedEl.nodeType === 1) {
        const editable = (state.selectedEl.classList.contains('op-hf-box') && window.MasterHeaderFooterEngine)
            ? window.MasterHeaderFooterEngine.getActiveHfEditable(state.selectedEl)
            : (state.selectedEl.querySelector('[contenteditable="true"], .wa-text') ||
               state.selectedEl.querySelector('.element-content > div') ||
               state.selectedEl);
        const styledChild = editable ? editable.querySelector('[style*="font-family"], font[face], b, strong, i, em, u, s, strike, del, [style*="line-through"]') : null;
        node = styledChild || editable;
    }

    if (typeof window.syncFormatButtonHighlights === 'function') {
        window.syncFormatButtonHighlights(node);
    }

    if (!node || node.nodeType !== 1) {
        const alignL = document.getElementById('btn-align-left');
        const alignC = document.getElementById('btn-align-center');
        const alignR = document.getElementById('btn-align-right');
        if (alignL) alignL.classList.remove('active-tool');
        if (alignC) alignC.classList.remove('active-tool');
        if (alignR) alignR.classList.remove('active-tool');
        document.querySelectorAll('#float-toolbar [onclick*="justify"], .op-align-btn-group [onclick*="justify"]').forEach(btn => {
            btn.classList.remove('active', 'active-tool');
            btn.setAttribute('aria-pressed', 'false');
        });
        const hasStaleFallback = ['ribbon-font-label', 'float-font-label', 'ctx-font-label-text', 'ctx-font-label-wa'].some(id => {
            const lbl = document.getElementById(id);
            return !!(lbl && lbl.dataset && lbl.dataset.isFallback === '1');
        });
        if (hasStaleFallback && typeof window.resetActiveFontPickerLabels === 'function') {
            window.resetActiveFontPickerLabels('Segoe UI');
        }
        return;
    }

    const computed = window.getComputedStyle(node);
    const rawComputedFam = computed.fontFamily || 'Segoe UI';
    const computedWeight = computed.fontWeight || 'normal';
    
    // Update Font Family Labels
    const ribbonLbl = document.getElementById('ribbon-font-label');
    const floatLbl = document.getElementById('float-font-label');
    const ctxTextLbl = document.getElementById('ctx-font-label-text');
    const ctxWaLbl = document.getElementById('ctx-font-label-wa');
    if (ribbonLbl) renderActiveFontPickerLabel(ribbonLbl, rawComputedFam, computedWeight);
    if (floatLbl) renderActiveFontPickerLabel(floatLbl, rawComputedFam, computedWeight);
    if (ctxTextLbl) renderActiveFontPickerLabel(ctxTextLbl, rawComputedFam, computedWeight);
    if (ctxWaLbl) renderActiveFontPickerLabel(ctxWaLbl, rawComputedFam, computedWeight);

    if (computed && computed.color && typeof window.syncTextColorIndicators === 'function') {
        window.syncTextColorIndicators(computed.color);
    }

    const fSize = parseInt(computed.fontSize);
    
    const floatSelect = document.getElementById('float-size');
    const ribbonInput = document.getElementById('font-size');

    // Force the float dropdown to accept custom numbers
    if (floatSelect && !isNaN(fSize)) {
        let optionExists = Array.from(floatSelect.options).some(opt => parseInt(opt.value) === fSize);
        if(!optionExists) {
            const newOpt = document.createElement('option');
            newOpt.value = fSize;
            newOpt.innerText = fSize;
            floatSelect.appendChild(newOpt);
            
            // Sort options so the new number fits in naturally
            const opts = Array.from(floatSelect.options);
            opts.sort((a,b) => parseInt(a.value) - parseInt(b.value));
            floatSelect.innerHTML = '';
            opts.forEach(o => floatSelect.appendChild(o));
        }
        floatSelect.value = fSize;
    }
    
    // Update the Ribbon Input and Float Size Label
    if (ribbonInput && !isNaN(fSize)) {
        ribbonInput.value = fSize;
    }
    const floatSizeLbl = document.getElementById('float-size-label');
    if (floatSizeLbl && !isNaN(fSize)) {
        floatSizeLbl.innerText = fSize;
    }

    // Update Text Direction and Alignment UI indicators
    const explicitDir = node.getAttribute('dir') || (node.closest && node.closest('[contenteditable]') && node.closest('[contenteditable]').getAttribute('dir')) || '';
    const dirVal = explicitDir || computed.direction || 'ltr';
    if (typeof window.updateTextDirectionUI === 'function') {
        window.updateTextDirectionUI(dirVal);
    }

    // Resolve logical start/end and vendor-prefixed alignment to physical left/right using computed text direction
    const compDir = (computed.direction || 'ltr').toLowerCase();
    const rawAlign = (computed.textAlign || 'start').toLowerCase();
    const effectiveAlign = (rawAlign === 'start' || rawAlign === '-webkit-auto')
        ? (compDir === 'rtl' ? 'right' : 'left')
        : (rawAlign === 'end')
            ? (compDir === 'rtl' ? 'left' : 'right')
            : (rawAlign === '-moz-left' || rawAlign === '-webkit-left')
                ? 'left'
                : (rawAlign === '-moz-right' || rawAlign === '-webkit-right')
                    ? 'right'
                    : (rawAlign === '-moz-center' || rawAlign === '-webkit-center')
                        ? 'center'
                        : rawAlign;
    const isAlignL = effectiveAlign === 'left';
    const isAlignC = effectiveAlign === 'center';
    const isAlignR = effectiveAlign === 'right';
    const isAlignJ = effectiveAlign === 'justify';

    const alignL = document.getElementById('btn-align-left');
    const alignC = document.getElementById('btn-align-center');
    const alignR = document.getElementById('btn-align-right');
    if (alignL) { alignL.classList.toggle('active-tool', isAlignL); alignL.setAttribute('aria-pressed', isAlignL ? 'true' : 'false'); }
    if (alignC) { alignC.classList.toggle('active-tool', isAlignC); alignC.setAttribute('aria-pressed', isAlignC ? 'true' : 'false'); }
    if (alignR) { alignR.classList.toggle('active-tool', isAlignR); alignR.setAttribute('aria-pressed', isAlignR ? 'true' : 'false'); }

    document.querySelectorAll('#float-toolbar [onclick*="justifyLeft"], .op-align-btn-group [onclick*="justifyLeft"]').forEach(btn => {
        btn.classList.toggle('active-tool', isAlignL);
        btn.classList.toggle('active', isAlignL && btn.classList.contains('float-mini-btn'));
        btn.setAttribute('aria-pressed', isAlignL ? 'true' : 'false');
    });
    document.querySelectorAll('#float-toolbar [onclick*="justifyCenter"], .op-align-btn-group [onclick*="justifyCenter"]').forEach(btn => {
        btn.classList.toggle('active-tool', isAlignC);
        btn.classList.toggle('active', isAlignC && btn.classList.contains('float-mini-btn'));
        btn.setAttribute('aria-pressed', isAlignC ? 'true' : 'false');
    });
    document.querySelectorAll('#float-toolbar [onclick*="justifyRight"], .op-align-btn-group [onclick*="justifyRight"]').forEach(btn => {
        btn.classList.toggle('active-tool', isAlignR);
        btn.classList.toggle('active', isAlignR && btn.classList.contains('float-mini-btn'));
        btn.setAttribute('aria-pressed', isAlignR ? 'true' : 'false');
    });
    document.querySelectorAll('#float-toolbar [onclick*="justifyFull"], .op-align-btn-group [onclick*="justifyFull"]').forEach(btn => {
        btn.classList.toggle('active-tool', isAlignJ);
        btn.classList.toggle('active', isAlignJ && btn.classList.contains('float-mini-btn'));
        btn.setAttribute('aria-pressed', isAlignJ ? 'true' : 'false');
    });

    if (window.VariableFontsEngine && typeof window.VariableFontsEngine.syncRibbonUI === 'function') {
        window.VariableFontsEngine.syncRibbonUI(node);
    }
}

window.updateFloatToolbarValues = updateFloatToolbarValues;

window.setTextDirection = function(dir) {
    const targetDir = (dir === 'rtl' || dir === 'auto') ? dir : 'ltr';
    const sel = window.getSelection();
    let editable = null;
    let targetBlock = null;

    if (sel && sel.rangeCount > 0) {
        let node = sel.anchorNode;
        if (node) {
            if (node.nodeType === 3) node = node.parentNode;
            editable = node.closest ? node.closest('[contenteditable="true"]') : null;
            if (editable) {
                targetBlock = (node !== editable && node.closest) ? (node.closest('p, div, li, h1, h2, h3, h4, h5, h6') || editable) : editable;
            }
        }
    }

    if (!editable && typeof state !== 'undefined' && state.selectedEl) {
        editable = state.selectedEl.querySelector('[contenteditable="true"]') ||
                   state.selectedEl.querySelector('.element-content > div') ||
                   state.selectedEl.querySelector('.element-content');
        targetBlock = editable;
    }

    // Support multiple selected table cells
    if (window._tableSelectedCells && window._tableSelectedCells.length > 0) {
        window._tableSelectedCells.forEach(cell => {
            cell.setAttribute('dir', targetDir);
            if (targetDir === 'auto') {
                cell.style.removeProperty('direction');
            } else {
                cell.style.direction = targetDir;
            }
            if (targetDir === 'rtl') {
                if (!cell.style.textAlign || cell.style.textAlign === 'left' || cell.style.textAlign === 'start') {
                    cell.style.textAlign = 'right';
                }
            } else if (targetDir === 'ltr') {
                if (cell.style.textAlign === 'right' || cell.style.textAlign === 'end') {
                    cell.style.textAlign = 'left';
                }
            }
        });
        window.updateTextDirectionUI(targetDir);
        if (typeof updateFloatToolbarValues === 'function') updateFloatToolbarValues();
        if (typeof saveState === 'function') saveState();
        if (typeof pushHistory === 'function') pushHistory();
        if (typeof updateThumbnails === 'function') updateThumbnails();
        return;
    }

    if (editable) {
        if (targetDir === 'auto') {
            editable.setAttribute('dir', 'auto');
            editable.style.removeProperty('direction');
            if (targetBlock && targetBlock !== editable) {
                targetBlock.setAttribute('dir', 'auto');
                targetBlock.style.removeProperty('direction');
            }
        } else {
            editable.setAttribute('dir', targetDir);
            editable.style.direction = targetDir;
            if (targetBlock && targetBlock !== editable) {
                targetBlock.setAttribute('dir', targetDir);
                targetBlock.style.direction = targetDir;
            }
            if (targetDir === 'rtl') {
                if (!editable.style.textAlign || editable.style.textAlign === 'left' || editable.style.textAlign === 'start') {
                    editable.style.textAlign = 'right';
                }
                if (targetBlock && targetBlock !== editable && (!targetBlock.style.textAlign || targetBlock.style.textAlign === 'left' || targetBlock.style.textAlign === 'start')) {
                    targetBlock.style.textAlign = 'right';
                }
            } else if (targetDir === 'ltr') {
                if (editable.style.textAlign === 'right' || editable.style.textAlign === 'end') {
                    editable.style.textAlign = 'left';
                }
                if (targetBlock && targetBlock !== editable && (targetBlock.style.textAlign === 'right' || targetBlock.style.textAlign === 'end')) {
                    targetBlock.style.textAlign = 'left';
                }
            }
        }

        const pubEl = editable.closest('.pub-element');
        if (pubEl) {
            pubEl.setAttribute('data-text-direction', targetDir);
        }

        window.updateTextDirectionUI(targetDir);
        if (typeof updateFloatToolbarValues === 'function') updateFloatToolbarValues();
        if (typeof saveState === 'function') saveState();
        if (typeof pushHistory === 'function') pushHistory();
        if (typeof updateThumbnails === 'function') updateThumbnails();
    }
};

window.updateTextDirectionUI = function(currentDir) {
    let dir = currentDir;
    if (!dir) {
        let node = null;
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0 && sel.anchorNode) {
            node = sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentNode : sel.anchorNode;
        } else if (typeof state !== 'undefined' && state.selectedEl) {
            node = state.selectedEl.querySelector('[contenteditable="true"]') ||
                   state.selectedEl.querySelector('.element-content > div') ||
                   state.selectedEl;
        }
        if (node && node.nodeType === 1) {
            dir = node.getAttribute('dir') || node.style.direction || (window.getComputedStyle ? window.getComputedStyle(node).direction : 'ltr');
        } else {
            dir = 'ltr';
        }
    }

    const isRtl = dir === 'rtl';
    const isAuto = dir === 'auto';
    const isLtr = !isRtl && !isAuto;

    const btnLtr = document.getElementById('btn-text-dir-ltr');
    const btnRtl = document.getElementById('btn-text-dir-rtl');
    const btnAuto = document.getElementById('btn-text-dir-auto');
    const floatLtr = document.getElementById('float-dir-ltr');
    const floatRtl = document.getElementById('float-dir-rtl');

    if (btnLtr) btnLtr.classList.toggle('active-tool', isLtr);
    if (btnRtl) btnRtl.classList.toggle('active-tool', isRtl);
    if (btnAuto) btnAuto.classList.toggle('active-tool', isAuto);
    if (floatLtr) floatLtr.classList.toggle('active-tool', isLtr);
    if (floatRtl) floatRtl.classList.toggle('active-tool', isRtl);

    ['text', 'wa'].forEach(s => {
        const cLtr = document.getElementById(`ctx-dir-ltr-${s}`);
        const cRtl = document.getElementById(`ctx-dir-rtl-${s}`);
        const cAuto = document.getElementById(`ctx-dir-auto-${s}`);
        if (cLtr) cLtr.classList.toggle('active-tool', isLtr);
        if (cRtl) cRtl.classList.toggle('active-tool', isRtl);
        if (cAuto) cAuto.classList.toggle('active-tool', isAuto);
    });
};

// Global Keyboard Shortcut: Left Ctrl + Left Shift (LTR) & Right Ctrl + Right Shift (RTL)
// Matches native Windows / Microsoft Publisher behavior by triggering on keyup only
// when no other key or action occurred while the pair was held.
(function bindTextDirectionChordShortcut() {
    let leftCtrl = false;
    let rightCtrl = false;
    let leftShift = false;
    let rightShift = false;
    let pendingDir = null;
    let cancelled = false;

    function resolveModCode(e) {
        if (e.code === 'ControlLeft' || e.code === 'ControlRight' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
            return e.code;
        }
        if (e.key === 'Control') {
            if (e.location === KeyboardEvent.DOM_KEY_LOCATION_LEFT) return 'ControlLeft';
            if (e.location === KeyboardEvent.DOM_KEY_LOCATION_RIGHT) return 'ControlRight';
        } else if (e.key === 'Shift') {
            if (e.location === KeyboardEvent.DOM_KEY_LOCATION_LEFT) return 'ShiftLeft';
            if (e.location === KeyboardEvent.DOM_KEY_LOCATION_RIGHT) return 'ShiftRight';
        }
        return null;
    }

    function cancelChord() {
        pendingDir = null;
        cancelled = true;
    }

    function resetAll() {
        leftCtrl = false;
        rightCtrl = false;
        leftShift = false;
        rightShift = false;
        pendingDir = null;
        cancelled = false;
    }

    function updatePending() {
        if (cancelled) {
            pendingDir = null;
            return;
        }
        if (leftCtrl && leftShift && !rightCtrl && !rightShift) {
            pendingDir = 'ltr';
        } else if (rightCtrl && rightShift && !leftCtrl && !leftShift) {
            pendingDir = 'rtl';
        } else if ((leftCtrl && rightShift) || (rightCtrl && leftShift) || (leftCtrl && rightCtrl) || (leftShift && rightShift)) {
            cancelChord();
        }
    }

    document.addEventListener('keydown', function(e) {
        if (e.altKey || e.metaKey) {
            cancelChord();
            return;
        }
        const mod = resolveModCode(e);
        if (!mod) {
            cancelChord();
            return;
        }
        if (mod === 'ControlLeft') leftCtrl = true;
        else if (mod === 'ControlRight') rightCtrl = true;
        else if (mod === 'ShiftLeft') leftShift = true;
        else if (mod === 'ShiftRight') rightShift = true;
        updatePending();
    }, true);

    document.addEventListener('keyup', function(e) {
        const mod = resolveModCode(e);
        if (!mod) return;

        const dirToApply = (!cancelled && pendingDir) ? pendingDir : null;
        if (mod === 'ControlLeft') leftCtrl = false;
        else if (mod === 'ControlRight') rightCtrl = false;
        else if (mod === 'ShiftLeft') leftShift = false;
        else if (mod === 'ShiftRight') rightShift = false;

        if (dirToApply) {
            pendingDir = null;
            cancelled = true;
            window.setTextDirection(dirToApply);
        }

        if (!leftCtrl && !rightCtrl && !leftShift && !rightShift) {
            pendingDir = null;
            cancelled = false;
        }
    }, true);

    document.addEventListener('paste', cancelChord, true);
    document.addEventListener('mousedown', cancelChord, true);
    window.addEventListener('blur', resetAll);
})();


function showFloatToolbar() {
    if (document.body.classList.contains('dashboard-open')) return;
    const dash = document.getElementById('dashboard-overlay');
    if (dash && dash.style.display !== 'none' && dash.style.display !== '') return;
    if(!state.selectedEl) return;
    
    const el = state.selectedEl;
    const contentImg = window.getElementContentImage ? window.getElementContentImage(el) : Array.from(el.querySelectorAll('img')).find(img => !img.closest('.element-border-art, .border-art-wrapper, #native-border-art-border'));
    const isImage = !!contentImg;
    const isBetaWordArt = el.querySelector('.beta-wa-img');
    const isSvg = el.querySelector('svg');
    const isShape = el.getAttribute('data-type') === 'shape';
    const isWordArt = el.querySelector('.wa-text');
    const isTable = el.querySelector('table');
    
    const waToolbar = document.getElementById('wa-float-toolbar');
    
    // Always reset both
    { floatToolbar.style.display = 'none'; const _wa = document.getElementById('wa-float-toolbar'); if(_wa) _wa.style.display = 'none'; }
    if (waToolbar) waToolbar.style.display = 'none';
    
    const isProgressBar = el.getAttribute('data-type') === 'progress-bar' || el.querySelector('.progress-bar-widget');
    if (isProgressBar) {
        if (window.ProgressBarEngine && typeof window.ProgressBarEngine.showToolbar === 'function') {
            window.ProgressBarEngine.showToolbar(el);
        }
        return;
    } else {
        if (window.ProgressBarEngine && typeof window.ProgressBarEngine.hideToolbar === 'function') {
            window.ProgressBarEngine.hideToolbar();
        }
    }
    
    let activeToolbar = null;
    
    if (isBetaWordArt) {
        activeToolbar = waToolbar;
    } else {
        // Standard negative logic for the text toolbar
        if(isImage || (isShape && !isWordArt && !isTable)) return;
        if(isSvg && !isWordArt && !isShape) return;
        activeToolbar = floatToolbar;
    }

    if (!activeToolbar) return;

    const rect = state.selectedEl.getBoundingClientRect();
    activeToolbar.style.display = 'flex';
    
    if (activeToolbar === floatToolbar) {
        if (window._globalFloatPos) {
            activeToolbar.style.bottom = 'auto';
            activeToolbar.style.transform = 'none';
            activeToolbar.style.top = window._globalFloatPos.top + 'px';
            activeToolbar.style.left = window._globalFloatPos.left + 'px';
        } else {
            // Dock the text toolbar at the bottom center by default
            activeToolbar.style.top = 'auto';
            activeToolbar.style.bottom = '30px';
            activeToolbar.style.left = '50%';
            activeToolbar.style.transform = 'translateX(-50%)';
        }
        updateFloatToolbarValues();
    } else {
        // Position the WordArt toolbar near the object
        let top = rect.top - 80; 
        let left = rect.left;
        if (activeToolbar === waToolbar) top -= 20;
        if(top < 10) top = rect.bottom + 20; 
        if(left < 10) left = 10;
        
        activeToolbar.style.bottom = 'auto';
        activeToolbar.style.transform = 'none';
        activeToolbar.style.top = top + 'px';
        activeToolbar.style.left = left + 'px';
    }
}

function setFloatSize(val) {
    state.isProgrammaticUpdate = true;
    setTrueFontSize(val + 'px');
    setTimeout(() => { state.isProgrammaticUpdate = false; }, 100);
}

function setFloatFont(val) {
    state.isProgrammaticUpdate = true;
    if (state.lastRange) {
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(state.lastRange);
    }
    document.execCommand('fontName', false, val);
    setTimeout(() => { state.isProgrammaticUpdate = false; }, 100);
}


function isTextEditing() {
     const ae = document.activeElement;
     return !!(ae && (ae.isContentEditable || ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || (ae.closest && ae.closest('[contenteditable="true"]'))));
}
window.isTextEditing = isTextEditing;

// --- MIGRATED FONT LIST ---
const fontList = [
    "Arial", "Segoe UI", "Times New Roman", "Courier New", "Verdana", "Georgia", "Comic Sans MS", "Impact", "Trebuchet MS",
    "Abril Fatface", "Acme", "Alex Brush", "Anton", "Architects Daughter", "Archivo Black", "Arvo", "Bangers", "Barlow", "Bebas Neue", "Bitter",
    "Bodoni Moda", "Bree Serif", "Bungee", "Bungee Shade", "Cabin", "Cabin Sketch", "Cairo", "Caveat", "Caveat Brush", "Chalkboard", "Cinzel", "Cinzel Decorative", "Comfortaa", "Comic Neue", "Concert One", "Cookie", "Courgette", "Creepster",
    "Crimson Text", "Dancing Script", "DM Sans", "Dosis", "EB Garamond", "Exo 2", "Fira Sans", "Fjalla One", "Fredoka One", "Fredericka the Great",
    "Gloria Hallelujah", "Great Vibes", "Heebo", "Hind", "IBM Plex Sans", "Inconsolata", "Indie Flower", "Inter", "Josefin Sans", "Kanit",
    "Karla", "Lato", "Libre Baskerville", "Lobster", "Lora", "Manrope", "Maven Pro", "Merriweather", "Monoton", "Montserrat", "Mukta",
    "Nanum Gothic", "Noto Sans", "Nunito", "Old Standard TT", "Open Sans", "Orbitron", "Oswald", "Outfit", "Oxygen", "Pacifico", "Passion One",
    "Patrick Hand", "Permanent Marker", "Playfair Display", "Plus Jakarta Sans", "Poppins", "Press Start 2P", "Prompt", "PT Sans", "PT Serif", "Quicksand",
    "Rajdhani", "Raleway", "Righteous", "Roboto", "Roboto Condensed", "Roboto Mono", "Roboto Slab", "Rubik", "Sacramento", "Satisfy", "Schoolbell",
    "Shadows Into Light", "Signika", "Slabo 27px", "Source Code Pro", "Source Sans Pro", "Space Grotesk", "Space Mono", "Syne", "Teko", "Titillium Web",
    "Ubuntu", "Varela Round", "Vollkorn", "Work Sans", "Yanone Kaffeesatz", "Zilla Slab"
];
(function protectWindowFontListReference() {
    const existingPreload = Array.isArray(window.fontList) ? window.fontList.slice() : null;
    if (existingPreload && typeof window._opHarvestFontListFallback === 'function') {
        window._opHarvestFontListFallback(existingPreload);
    }
    try {
        Object.defineProperty(window, 'fontList', {
            configurable: true,
            enumerable: true,
            get() { return fontList; },
            set(nextVal) {
                if (Array.isArray(nextVal) && nextVal !== fontList) {
                    if (typeof window._opHarvestFontListFallback === 'function') {
                        window._opHarvestFontListFallback(nextVal);
                    }
                    if (typeof window._opSyncDesktopSystemFonts === 'function') {
                        window._opSyncDesktopSystemFonts();
                    }
                }
            }
        });
    } catch (e) {
        window.fontList = fontList;
    }
})();

/* =========================================================================
   STYLED TEXT BOX SYSTEM (v5.11.9)
   Dual-Mode Architecture: Creation Templates + Contextual Ribbon Styling
   ========================================================================= */

window.TextBoxStylesSystem = {
    presets: [
        {
            id: 'quote-teal',
            name: 'Pull Quote (Teal)',
            cat: 'quotes',
            desc: 'Editorial pull quote with teal left accent stripe',
            defaultWidth: 280,
            defaultHeight: 100,
            containerStyle: {
                background: 'rgba(0, 118, 112, 0.05)',
                border: 'none',
                borderLeft: '4px solid var(--ui-theme-color, #007670)',
                borderRadius: '0 8px 8px 0',
                boxShadow: 'none',
                padding: '14px 18px'
            },
            textStyle: {
                color: '#1e293b',
                fontFamily: 'Georgia, serif',
                fontStyle: 'italic',
                fontSize: '15px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:rgba(0,118,112,0.08); border-left:3px solid #007670; border-radius:0 4px 4px 0;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'quote-gold',
            name: 'Quote (Warm Amber)',
            cat: 'quotes',
            desc: 'Warm amber quote with elegant gold border',
            defaultWidth: 280,
            defaultHeight: 100,
            containerStyle: {
                background: '#fffbeb',
                border: 'none',
                borderLeft: '4px solid #f59e0b',
                borderRadius: '4px',
                boxShadow: 'none',
                padding: '14px 18px'
            },
            textStyle: {
                color: '#78350f',
                fontFamily: 'Georgia, serif',
                fontStyle: 'italic',
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#fffbeb; border-left:3px solid #f59e0b; border-radius:3px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'callout-soft',
            name: 'Soft Notice Box',
            cat: 'quotes',
            desc: 'Gentle pastel fill with rounded border',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: '#f0f9ff',
                border: '1px solid #bae6fd',
                borderRadius: '8px',
                boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                padding: '12px 14px'
            },
            textStyle: {
                color: '#0f172a',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#f0f9ff; border:1px solid #bae6fd; border-radius:4px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'callout-tip',
            name: 'Pro Tip Callout',
            cat: 'quotes',
            desc: 'Amber tip box with subtle accent',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: '#fffbeb',
                border: '1px solid #fde68a',
                borderRadius: '8px',
                boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                padding: '12px 14px'
            },
            textStyle: {
                color: '#78350f',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#fffbeb; border:1px solid #fde68a; border-radius:4px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-dark',
            name: 'Modern Dark Card',
            cat: 'cards',
            desc: 'Deep slate card with high contrast light typography',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: 'linear-gradient(145deg, #1e293b, #0f172a)',
                border: '1px solid #334155',
                borderRadius: '10px',
                boxShadow: '0 4px 12px rgba(15, 23, 42, 0.25)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#f8fafc',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:linear-gradient(145deg, #1e293b, #0f172a); border:1px solid #334155; border-radius:5px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-elevated',
            name: 'Elevated Soft Card',
            cat: 'cards',
            desc: 'Crisp white card with gentle elevation drop shadow',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '10px',
                boxShadow: '0 8px 20px -4px rgba(0, 0, 0, 0.1), 0 4px 6px -2px rgba(0, 0, 0, 0.05)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#0f172a',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#ffffff; border:1px solid #e2e8f0; border-radius:5px; box-shadow:0 2px 6px rgba(0,0,0,0.1);',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-frosted',
            name: 'Frosted Glass Panel',
            cat: 'cards',
            desc: 'Translucent glassmorphic panel with soft blurred background',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: 'rgba(255, 255, 255, 0.75)',
                backdropFilter: 'blur(8px)',
                border: '1px solid rgba(255, 255, 255, 0.8)',
                borderRadius: '10px',
                boxShadow: '0 6px 20px 0 rgba(31, 38, 135, 0.12)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#1e293b',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:rgba(255,255,255,0.7); border:1px solid rgba(255,255,255,0.9); border-radius:5px; box-shadow:0 2px 6px rgba(0,0,0,0.08);',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-header',
            name: 'Accent Header Card',
            cat: 'cards',
            desc: 'Structured card featuring a top colored theme banner border',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: '#ffffff',
                border: '1px solid #ccfbf1',
                borderTop: '5px solid var(--ui-theme-color, #007670)',
                borderRadius: '8px',
                boxShadow: '0 4px 10px rgba(0, 118, 112, 0.08)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#334155',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#ffffff; border:1px solid #ccfbf1; border-top:5px solid #007670; border-radius:4px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'stat-highlight',
            name: 'Metric / KPI Counter',
            cat: 'metrics',
            desc: 'Bold numeric stat callout box',
            defaultWidth: 220,
            defaultHeight: 90,
            containerStyle: {
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderTop: '4px solid var(--ui-theme-color, #007670)',
                borderRadius: '6px',
                boxShadow: '0 2px 6px rgba(0,0,0,0.04)',
                padding: '14px 16px'
            },
            textStyle: {
                color: 'var(--ui-theme-color, #007670)',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '18px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:#f8fafc; border:1px solid #e2e8f0; border-top:3px solid #007670; border-radius:3px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'pill-vibrant',
            name: 'Vibrant Ribbon Pill',
            cat: 'metrics',
            desc: 'Smooth theme-colored pill banner for prominent alerts',
            defaultWidth: 240,
            defaultHeight: 50,
            containerStyle: {
                background: 'linear-gradient(135deg, var(--ui-theme-color, #007670), var(--ui-theme-dark, #004d40))',
                border: 'none',
                borderRadius: '999px',
                boxShadow: '0 4px 12px rgba(0, 118, 112, 0.3)',
                padding: '10px 20px'
            },
            textStyle: {
                color: '#ffffff',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:linear-gradient(135deg, #007670, #004d40); border-radius:12px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'pill-dark',
            name: 'Dark Badge Pill',
            cat: 'metrics',
            desc: 'Compact dark pill with vibrant cyan badge text',
            defaultWidth: 240,
            defaultHeight: 50,
            containerStyle: {
                background: '#0f172a',
                border: '1px solid #334155',
                borderRadius: '999px',
                boxShadow: '0 2px 6px rgba(0,0,0,0.2)',
                padding: '10px 18px'
            },
            textStyle: {
                color: '#38bdf8',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:#0f172a; border:1px solid #334155; border-radius:12px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'ticket-coupon',
            name: 'Dashed Voucher / Ticket',
            cat: 'borders',
            desc: 'Dashed coupon card with promo styling',
            defaultWidth: 240,
            defaultHeight: 90,
            containerStyle: {
                background: '#fefce8',
                border: '2px dashed #ca8a04',
                borderRadius: '8px',
                boxShadow: 'none',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#854d0e',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:#fefce8; border:2px dashed #ca8a04; border-radius:4px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'frame-classic',
            name: 'Classic Editorial Frame',
            cat: 'borders',
            desc: 'Vintage double frame with classic serif typography',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: '#faf8f5',
                border: '1px solid #78350f',
                outline: '1px solid #78350f',
                outlineOffset: '-4px',
                borderRadius: '0px',
                boxShadow: 'none',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#451a03',
                fontFamily: 'Georgia, serif',
                fontSize: '14px',
                fontStyle: 'italic',
                textAlign: 'center'
            },
            previewCSS: 'background:#faf8f5; border:1px solid #78350f; outline:1px solid #78350f; outline-offset:-2px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'accent-top',
            name: 'Minimal Top-Accent',
            cat: 'borders',
            desc: 'Modern card with prominent top color line',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderTop: '4px solid var(--ui-theme-color, #007670)',
                borderRadius: '0 0 6px 6px',
                boxShadow: '0 2px 8px rgba(0,0,0,0.06)',
                padding: '12px 14px'
            },
            textStyle: {
                color: '#0f172a',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#ffffff; border:1px solid #e2e8f0; border-top:3px solid #007670; border-radius:0 0 3px 3px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'solid-theme',
            name: 'Solid Theme Callout',
            cat: 'cards',
            desc: 'Full theme fill with white text matching UI color',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: 'var(--ui-theme-color, #007670)',
                border: 'none',
                borderRadius: '8px',
                boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#ffffff',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#007670; border-radius:4px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'quote-modern',
            name: 'Modern Indigo Quote',
            cat: 'quotes',
            desc: 'Contemporary blockquote with bold indigo border and slate tint',
            defaultWidth: 280,
            defaultHeight: 100,
            containerStyle: {
                background: '#f8fafc',
                border: 'none',
                borderLeft: '4px solid #6366f1',
                borderRadius: '0 6px 6px 0',
                boxShadow: 'none',
                padding: '14px 18px'
            },
            textStyle: {
                color: '#334155',
                fontFamily: "'Segoe UI', sans-serif",
                fontStyle: 'italic',
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#f8fafc; border-left:3px solid #6366f1; border-radius:0 4px 4px 0;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'callout-warning',
            name: 'Caution / Warning Box',
            cat: 'quotes',
            desc: 'High-visibility amber alert box for notices and caveats',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: '#fffbeb',
                border: '1px solid #fcd34d',
                borderLeft: '5px solid #d97706',
                borderRadius: '6px',
                boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                padding: '12px 16px'
            },
            textStyle: {
                color: '#92400e',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#fffbeb; border:1px solid #fcd34d; border-left:4px solid #d97706; border-radius:3px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'callout-success',
            name: 'Success / Tip Box',
            cat: 'quotes',
            desc: 'Gentle mint green callout for key takeaways and approvals',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: '#f0fdf4',
                border: '1px solid #bbf7d0',
                borderLeft: '5px solid #16a34a',
                borderRadius: '6px',
                boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                padding: '12px 16px'
            },
            textStyle: {
                color: '#166534',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#f0fdf4; border:1px solid #bbf7d0; border-left:4px solid #16a34a; border-radius:3px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-sunset',
            name: 'Sunset Gradient Card',
            cat: 'cards',
            desc: 'Warm sunset orange-rose gradient with radiant white text',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: 'linear-gradient(135deg, #f97316, #e11d48)',
                border: 'none',
                borderRadius: '10px',
                boxShadow: '0 4px 14px rgba(249, 115, 22, 0.3)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#ffffff',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:linear-gradient(135deg, #f97316, #e11d48); border-radius:5px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-ocean',
            name: 'Deep Ocean Gradient Card',
            cat: 'cards',
            desc: 'Rich oceanic teal-to-blue gradient panel with crisp white text',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: 'linear-gradient(135deg, #0ea5e9, #1e40af)',
                border: 'none',
                borderRadius: '10px',
                boxShadow: '0 4px 14px rgba(14, 165, 233, 0.3)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#ffffff',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:linear-gradient(135deg, #0ea5e9, #1e40af); border-radius:5px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-neon-cyber',
            name: 'Cyber Neon Card',
            cat: 'cards',
            desc: 'Dark tech container with luminous cyan glowing border',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: '#090d16',
                border: '1px solid #06b6d4',
                borderRadius: '8px',
                boxShadow: '0 0 12px rgba(6, 182, 212, 0.35)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#e0f2fe',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#090d16; border:1px solid #06b6d4; border-radius:4px; box-shadow:0 0 6px rgba(6,182,212,0.4);',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'pill-gold',
            name: 'Gold Foil Pill',
            cat: 'metrics',
            desc: 'Warm amber gold metallic pill badge with dark contrast lettering',
            defaultWidth: 240,
            defaultHeight: 50,
            containerStyle: {
                background: 'linear-gradient(135deg, #fef08a, #d97706)',
                border: '1px solid #b45309',
                borderRadius: '999px',
                boxShadow: '0 3px 10px rgba(217, 119, 6, 0.25)',
                padding: '10px 20px'
            },
            textStyle: {
                color: '#451a03',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:linear-gradient(135deg, #fef08a, #d97706); border:1px solid #b45309; border-radius:12px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'stat-glass',
            name: 'Glassmorphic Metric Card',
            cat: 'metrics',
            desc: 'Translucent frosted stat counter box with dark accent text',
            defaultWidth: 220,
            defaultHeight: 90,
            containerStyle: {
                background: 'rgba(255, 255, 255, 0.82)',
                backdropFilter: 'blur(10px)',
                border: '1px solid rgba(226, 232, 240, 0.8)',
                borderRadius: '12px',
                boxShadow: '0 8px 16px rgba(0, 0, 0, 0.06)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#0f172a',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '18px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:rgba(255,255,255,0.85); border:1px solid #cbd5e1; border-radius:6px; box-shadow:0 2px 6px rgba(0,0,0,0.06);',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'ticket-retro',
            name: 'Antique / Perforated Ticket',
            cat: 'borders',
            desc: 'Classic vintage coupon with dotted outline and aged sepia tone',
            defaultWidth: 250,
            defaultHeight: 90,
            containerStyle: {
                background: '#fffbeb',
                border: '2px dotted #92400e',
                borderRadius: '4px',
                boxShadow: 'none',
                padding: '12px 16px'
            },
            textStyle: {
                color: '#78350f',
                fontFamily: 'Georgia, serif',
                fontSize: '14px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:#fffbeb; border:2px dotted #92400e; border-radius:3px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'frame-certificate',
            name: 'Formal Certificate Border',
            cat: 'borders',
            desc: 'Double gold line formal diploma / award certificate style frame',
            defaultWidth: 270,
            defaultHeight: 110,
            containerStyle: {
                background: '#ffffff',
                border: '3px double #d97706',
                borderRadius: '0px',
                boxShadow: 'none',
                padding: '14px 18px'
            },
            textStyle: {
                color: '#78350f',
                fontFamily: 'Georgia, serif',
                fontSize: '14px',
                textAlign: 'center',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#ffffff; border:3px double #d97706;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'accent-left-bold',
            name: 'Editorial Lead Deck',
            cat: 'borders',
            desc: 'Clean white panel with heavy dark slate left band',
            defaultWidth: 270,
            defaultHeight: 100,
            containerStyle: {
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderLeft: '6px solid #1e293b',
                borderRadius: '0 6px 6px 0',
                boxShadow: '0 2px 6px rgba(0,0,0,0.04)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#0f172a',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#f8fafc; border:1px solid #e2e8f0; border-left:4px solid #1e293b; border-radius:0 3px 3px 0;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'quote-crimson',
            name: 'Crimson Editorial Quote',
            cat: 'quotes',
            desc: 'Rich crimson left border with delicate blush tint and serif typography',
            defaultWidth: 280,
            defaultHeight: 100,
            containerStyle: {
                background: '#fff1f2',
                border: 'none',
                borderLeft: '4px solid #be123c',
                borderRadius: '0 6px 6px 0',
                padding: '14px 18px'
            },
            textStyle: {
                color: '#881337',
                fontFamily: 'Georgia, serif',
                fontStyle: 'italic',
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#fff1f2; border-left:3px solid #be123c; border-radius:0 3px 3px 0;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'quote-slate-minimal',
            name: 'Minimal Slate Blockquote',
            cat: 'quotes',
            desc: 'Subtle slate border line on clean white background',
            defaultWidth: 280,
            defaultHeight: 100,
            containerStyle: {
                background: '#ffffff',
                border: 'none',
                borderLeft: '3px solid #94a3b8',
                borderRadius: '0',
                padding: '12px 18px'
            },
            textStyle: {
                color: '#475569',
                fontFamily: "'Segoe UI', sans-serif",
                fontStyle: 'italic',
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#ffffff; border-left:3px solid #94a3b8;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'quote-emerald',
            name: 'Emerald Forest Quote',
            cat: 'quotes',
            desc: 'Forest green left accent with soft mint background',
            defaultWidth: 280,
            defaultHeight: 100,
            containerStyle: {
                background: '#ecfdf5',
                border: 'none',
                borderLeft: '4px solid #047857',
                borderRadius: '0 6px 6px 0',
                padding: '14px 18px'
            },
            textStyle: {
                color: '#064e3b',
                fontFamily: 'Georgia, serif',
                fontStyle: 'italic',
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#ecfdf5; border-left:3px solid #047857; border-radius:0 3px 3px 0;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'quote-purple-royal',
            name: 'Royal Purple Quote',
            cat: 'quotes',
            desc: 'Stately violet accent border with soft lavender fill',
            defaultWidth: 280,
            defaultHeight: 100,
            containerStyle: {
                background: '#f5f3ff',
                border: 'none',
                borderLeft: '4px solid #7c3aed',
                borderRadius: '0 6px 6px 0',
                padding: '14px 18px'
            },
            textStyle: {
                color: '#4c1d95',
                fontFamily: 'Georgia, serif',
                fontStyle: 'italic',
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#f5f3ff; border-left:3px solid #7c3aed; border-radius:0 3px 3px 0;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'quote-navy-academic',
            name: 'Academic Navy Quote',
            cat: 'quotes',
            desc: 'Scholarly navy border line with crisp light slate paper tint',
            defaultWidth: 280,
            defaultHeight: 100,
            containerStyle: {
                background: '#f8fafc',
                border: 'none',
                borderLeft: '5px double #1e3a8a',
                borderRadius: '0 4px 4px 0',
                padding: '14px 18px'
            },
            textStyle: {
                color: '#172554',
                fontFamily: "'Times New Roman', serif",
                fontStyle: 'italic',
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#f8fafc; border-left:4px double #1e3a8a;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'quote-charcoal-bold',
            name: 'Bold Charcoal Pullquote',
            cat: 'quotes',
            desc: 'Heavy dark slate left band with contemporary sans-serif copy',
            defaultWidth: 280,
            defaultHeight: 100,
            containerStyle: {
                background: '#f4f4f5',
                border: 'none',
                borderLeft: '6px solid #18181b',
                borderRadius: '0 4px 4px 0',
                padding: '14px 18px'
            },
            textStyle: {
                color: '#09090b',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                fontWeight: '600',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#f4f4f5; border-left:4px solid #18181b;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'quote-coral',
            name: 'Warm Coral Quote',
            cat: 'quotes',
            desc: 'Vibrant coral accent border with gentle warm glow',
            defaultWidth: 280,
            defaultHeight: 100,
            containerStyle: {
                background: '#fff1f2',
                border: 'none',
                borderLeft: '4px solid #f43f5e',
                borderRadius: '0 8px 8px 0',
                padding: '14px 18px'
            },
            textStyle: {
                color: '#9f1239',
                fontFamily: 'Georgia, serif',
                fontStyle: 'italic',
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#fff1f2; border-left:3px solid #f43f5e; border-radius:0 4px 4px 0;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'quote-coffee',
            name: 'Vintage Sepia Quote',
            cat: 'quotes',
            desc: 'Warm coffee brown accent with vintage parchment tint',
            defaultWidth: 280,
            defaultHeight: 100,
            containerStyle: {
                background: '#fefce8',
                border: 'none',
                borderLeft: '4px solid #78350f',
                borderRadius: '0 4px 4px 0',
                padding: '14px 18px'
            },
            textStyle: {
                color: '#451a03',
                fontFamily: 'Georgia, serif',
                fontStyle: 'italic',
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#fefce8; border-left:3px solid #78350f;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'callout-danger',
            name: 'Critical Alert Box',
            cat: 'quotes',
            desc: 'High-contrast red alert callout for warnings and errors',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: '#fef2f2',
                border: '1px solid #fecaca',
                borderLeft: '5px solid #dc2626',
                borderRadius: '6px',
                padding: '12px 16px'
            },
            textStyle: {
                color: '#991b1b',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#fef2f2; border:1px solid #fecaca; border-left:4px solid #dc2626; border-radius:3px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'callout-info',
            name: 'Cyan Information Notice',
            cat: 'quotes',
            desc: 'Crisp informational notice box with cyan highlight bar',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: '#f0f9ff',
                border: '1px solid #bae6fd',
                borderLeft: '5px solid #0284c7',
                borderRadius: '6px',
                padding: '12px 16px'
            },
            textStyle: {
                color: '#075985',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#f0f9ff; border:1px solid #bae6fd; border-left:4px solid #0284c7; border-radius:3px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'callout-note',
            name: 'Neutral Note Callout',
            cat: 'quotes',
            desc: 'Gentle neutral card with subtle grey border for side notes',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                padding: '12px 16px'
            },
            textStyle: {
                color: '#334155',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#f8fafc; border:1px solid #cbd5e1; border-radius:4px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'callout-insight',
            name: 'Deep Insight Callout',
            cat: 'quotes',
            desc: 'Deep indigo accent box for key takeaways and highlights',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: '#eef2ff',
                border: '1px solid #c7d2fe',
                borderLeft: '5px solid #4338ca',
                borderRadius: '6px',
                padding: '12px 16px'
            },
            textStyle: {
                color: '#312e81',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#eef2ff; border:1px solid #c7d2fe; border-left:4px solid #4338ca; border-radius:3px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'callout-quote-centered',
            name: 'Centered Editorial Quote',
            cat: 'quotes',
            desc: 'Elegant top and bottom dividing lines with centered quote copy',
            defaultWidth: 280,
            defaultHeight: 100,
            containerStyle: {
                background: '#ffffff',
                border: 'none',
                borderTop: '2px solid #cbd5e1',
                borderBottom: '2px solid #cbd5e1',
                borderRadius: '0',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#1e293b',
                fontFamily: 'Georgia, serif',
                fontStyle: 'italic',
                fontSize: '14px',
                textAlign: 'center',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#ffffff; border-top:2px solid #cbd5e1; border-bottom:2px solid #cbd5e1;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'callout-dark-quote',
            name: 'Midnight Dark Quote',
            cat: 'quotes',
            desc: 'Deep slate container with luminous teal left stripe',
            defaultWidth: 280,
            defaultHeight: 100,
            containerStyle: {
                background: '#0f172a',
                border: 'none',
                borderLeft: '4px solid #14b8a6',
                borderRadius: '0 6px 6px 0',
                padding: '14px 18px'
            },
            textStyle: {
                color: '#f1f5f9',
                fontFamily: 'Georgia, serif',
                fontStyle: 'italic',
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#0f172a; border-left:3px solid #14b8a6; border-radius:0 3px 3px 0;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'callout-gradient-bar',
            name: 'Prism Accent Quote',
            cat: 'quotes',
            desc: 'Multi-color vibrant gradient left bar on crisp white card',
            defaultWidth: 280,
            defaultHeight: 100,
            containerStyle: {
                background: '#ffffff',
                border: '1px solid #f1f5f9',
                borderLeft: '5px solid #ec4899',
                borderRadius: '0 8px 8px 0',
                boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                padding: '14px 18px'
            },
            textStyle: {
                color: '#1e293b',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#ffffff; border:1px solid #f1f5f9; border-left:4px solid #ec4899; border-radius:0 4px 4px 0;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'callout-question',
            name: 'Reflection / Question Box',
            cat: 'quotes',
            desc: 'Amber dashed container for thought-provoking discussion points',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: '#fffbeb',
                border: '2px dashed #f59e0b',
                borderRadius: '8px',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#92400e',
                fontFamily: 'Georgia, serif',
                fontStyle: 'italic',
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#fffbeb; border:2px dashed #f59e0b; border-radius:4px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'callout-announcement',
            name: 'Notice Announcement',
            cat: 'quotes',
            desc: 'Royal blue card with top color line for prominent announcements',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                borderTop: '4px solid #2563eb',
                borderRadius: '0 0 6px 6px',
                padding: '12px 16px'
            },
            textStyle: {
                color: '#1e40af',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                fontWeight: '600',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#eff6ff; border:1px solid #bfdbfe; border-top:3px solid #2563eb; border-radius:0 0 3px 3px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'callout-checklist',
            name: 'Action Item Callout',
            cat: 'quotes',
            desc: 'Light mint box with green accent for tasks and requirements',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: '#f0fdf4',
                border: '1px solid #bbf7d0',
                borderLeft: '5px solid #10b981',
                borderRadius: '6px',
                padding: '12px 16px'
            },
            textStyle: {
                color: '#065f46',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#f0fdf4; border:1px solid #bbf7d0; border-left:4px solid #10b981; border-radius:3px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-emerald-gradient',
            name: 'Emerald Isle Card',
            cat: 'cards',
            desc: 'Rich emerald-to-teal gradient panel with bright white text',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: 'linear-gradient(135deg, #059669, #0d9488)',
                border: 'none',
                borderRadius: '10px',
                boxShadow: '0 4px 14px rgba(5, 150, 105, 0.3)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#ffffff',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:linear-gradient(135deg, #059669, #0d9488); border-radius:5px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-royal-violet',
            name: 'Royal Violet Card',
            cat: 'cards',
            desc: 'Deep violet to indigo gradient with radiant white copy',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: 'linear-gradient(135deg, #7c3aed, #4338ca)',
                border: 'none',
                borderRadius: '10px',
                boxShadow: '0 4px 14px rgba(124, 58, 237, 0.3)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#ffffff',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:linear-gradient(135deg, #7c3aed, #4338ca); border-radius:5px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-midnight-gold',
            name: 'Midnight Gold Card',
            cat: 'cards',
            desc: 'Obsidian dark card with metallic gold border and champagne text',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: '#09090b',
                border: '1px solid #eab308',
                borderRadius: '8px',
                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.5)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#fef08a',
                fontFamily: 'Georgia, serif',
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#09090b; border:1px solid #eab308; border-radius:4px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-peachy-glow',
            name: 'Peach Glow Pastel',
            cat: 'cards',
            desc: 'Gentle warm pastel peach card with terracotta lettering',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: 'linear-gradient(135deg, #ffedd5, #fee2e2)',
                border: '1px solid #fed7aa',
                borderRadius: '10px',
                boxShadow: '0 2px 8px rgba(254, 215, 170, 0.4)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#9a3412',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:linear-gradient(135deg, #ffedd5, #fee2e2); border:1px solid #fed7aa; border-radius:5px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-lavender-mist',
            name: 'Lavender Mist Card',
            cat: 'cards',
            desc: 'Soft pastel lilac panel with deep purple text',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: 'linear-gradient(135deg, #ede9fe, #fbcfe8)',
                border: '1px solid #ddd6fe',
                borderRadius: '10px',
                boxShadow: '0 2px 8px rgba(221, 214, 254, 0.4)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#5b21b6',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:linear-gradient(135deg, #ede9fe, #fbcfe8); border:1px solid #ddd6fe; border-radius:5px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-minty-fresh',
            name: 'Mint Breeze Card',
            cat: 'cards',
            desc: 'Refreshing pastel mint gradient card with deep teal text',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: 'linear-gradient(135deg, #d1fae5, #cffafe)',
                border: '1px solid #a7f3d0',
                borderRadius: '10px',
                boxShadow: '0 2px 8px rgba(167, 243, 208, 0.4)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#065f46',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:linear-gradient(135deg, #d1fae5, #cffafe); border:1px solid #a7f3d0; border-radius:5px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-slate-glass',
            name: 'Smoky Glass Panel',
            cat: 'cards',
            desc: 'Translucent dark glassmorphic panel with soft backdrop blur',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: 'rgba(15, 23, 42, 0.75)',
                backdropFilter: 'blur(8px)',
                border: '1px solid rgba(255, 255, 255, 0.2)',
                borderRadius: '10px',
                boxShadow: '0 8px 24px rgba(0, 0, 0, 0.3)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#f8fafc',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:rgba(15,23,42,0.8); border:1px solid rgba(255,255,255,0.25); border-radius:5px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-rose-gold',
            name: 'Rose Gold Luxury Card',
            cat: 'cards',
            desc: 'Delicate metallic rose gold gradient with rich wine copy',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: 'linear-gradient(135deg, #fecdd3, #fbcfe8)',
                border: '1px solid #f43f5e',
                borderRadius: '8px',
                boxShadow: '0 2px 8px rgba(244, 63, 94, 0.2)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#881337',
                fontFamily: 'Georgia, serif',
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:linear-gradient(135deg, #fecdd3, #fbcfe8); border:1px solid #f43f5e; border-radius:4px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-aurora',
            name: 'Northern Lights Card',
            cat: 'cards',
            desc: 'Luminous cyan to purple aurora borealis gradient card',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: 'linear-gradient(135deg, #06b6d4, #8b5cf6)',
                border: 'none',
                borderRadius: '10px',
                boxShadow: '0 4px 14px rgba(6, 182, 212, 0.3)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#ffffff',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:linear-gradient(135deg, #06b6d4, #8b5cf6); border-radius:5px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-fire-ember',
            name: 'Fire Ember Card',
            cat: 'cards',
            desc: 'Fiery red-to-orange gradient container with bold white text',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: 'linear-gradient(135deg, #dc2626, #ea580c)',
                border: 'none',
                borderRadius: '10px',
                boxShadow: '0 4px 14px rgba(220, 38, 38, 0.3)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#ffffff',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:linear-gradient(135deg, #dc2626, #ea580c); border-radius:5px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-charcoal-matte',
            name: 'Matte Obsidian Panel',
            cat: 'cards',
            desc: 'Ultra-clean matte dark card with subtle boundary styling',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: '#18181b',
                border: '1px solid #27272a',
                borderRadius: '8px',
                boxShadow: '0 2px 8px rgba(0, 0, 0, 0.4)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#f4f4f5',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#18181b; border:1px solid #27272a; border-radius:4px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-minimal-ghost',
            name: 'Ghost Floating Card',
            cat: 'cards',
            desc: 'Borderless white card elevated by soft multi-tier drop shadow',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: '#ffffff',
                border: 'none',
                borderRadius: '12px',
                boxShadow: '0 20px 25px -5px rgba(0,0,0,0.08), 0 8px 10px -6px rgba(0,0,0,0.04)',
                padding: '16px 18px'
            },
            textStyle: {
                color: '#0f172a',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#ffffff; border-radius:6px; box-shadow:0 3px 8px rgba(0,0,0,0.12);',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-header-crimson',
            name: 'Crimson Banner Card',
            cat: 'cards',
            desc: 'Structured card featuring a top crimson banner accent',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderTop: '5px solid #9f1239',
                borderRadius: '0 0 8px 8px',
                boxShadow: '0 2px 6px rgba(0,0,0,0.05)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#1e293b',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#ffffff; border:1px solid #e2e8f0; border-top:4px solid #9f1239; border-radius:0 0 4px 4px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-header-navy',
            name: 'Navy Executive Card',
            cat: 'cards',
            desc: 'White executive card with top midnight navy bar',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderTop: '5px solid #0f172a',
                borderRadius: '0 0 8px 8px',
                boxShadow: '0 2px 6px rgba(0,0,0,0.05)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#334155',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#ffffff; border:1px solid #e2e8f0; border-top:4px solid #0f172a; border-radius:0 0 4px 4px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-header-gold',
            name: 'Gold Premium Card',
            cat: 'cards',
            desc: 'Warm ivory container with elegant top gold accent line',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: '#fffbeb',
                border: '1px solid #fde68a',
                borderTop: '5px solid #d97706',
                borderRadius: '0 0 8px 8px',
                boxShadow: '0 2px 6px rgba(0,0,0,0.04)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#78350f',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#fffbeb; border:1px solid #fde68a; border-top:4px solid #d97706; border-radius:0 0 4px 4px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-blueprint',
            name: 'Architect Blueprint Card',
            cat: 'cards',
            desc: 'Technical blue card inspired by architectural drafting sheets',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: '#1e3a8a',
                border: '1px solid #3b82f6',
                borderRadius: '4px',
                boxShadow: 'none',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#eff6ff',
                fontFamily: "'Courier New', monospace",
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#1e3a8a; border:1px solid #3b82f6; border-radius:2px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'card-retro-clay',
            name: 'Terracotta Clay Card',
            cat: 'cards',
            desc: 'Warm earthy terracotta clay gradient with ivory text',
            defaultWidth: 260,
            defaultHeight: 110,
            containerStyle: {
                background: 'linear-gradient(135deg, #c2410c, #9a3412)',
                border: 'none',
                borderRadius: '10px',
                boxShadow: '0 4px 12px rgba(194, 65, 12, 0.3)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#fff7ed',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:linear-gradient(135deg, #c2410c, #9a3412); border-radius:5px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'stat-navy',
            name: 'Executive Stat Box',
            cat: 'metrics',
            desc: 'Deep navy box with bright amber gold metric typography',
            defaultWidth: 220,
            defaultHeight: 90,
            containerStyle: {
                background: '#0f172a',
                border: '1px solid #1e293b',
                borderRadius: '8px',
                boxShadow: '0 4px 10px rgba(15,23,42,0.3)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#fbbf24',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '18px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:#0f172a; border:1px solid #1e293b; border-radius:4px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'stat-emerald',
            name: 'Growth Metric Card',
            cat: 'metrics',
            desc: 'White card with vibrant green top border and metric text',
            defaultWidth: 220,
            defaultHeight: 90,
            containerStyle: {
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderTop: '4px solid #10b981',
                borderRadius: '6px',
                boxShadow: '0 2px 6px rgba(0,0,0,0.04)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#047857',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '18px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:#ffffff; border:1px solid #e2e8f0; border-top:3px solid #10b981; border-radius:3px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'stat-rose',
            name: 'KPI Target Callout',
            cat: 'metrics',
            desc: 'Soft blush card with bold ruby red metric numbering',
            defaultWidth: 220,
            defaultHeight: 90,
            containerStyle: {
                background: '#fff1f2',
                border: '1px solid #fecdd3',
                borderTop: '4px solid #f43f5e',
                borderRadius: '6px',
                boxShadow: '0 2px 6px rgba(244,63,94,0.1)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#e11d48',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '18px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:#fff1f2; border:1px solid #fecdd3; border-top:3px solid #f43f5e; border-radius:3px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'stat-minimal-split',
            name: 'Clean Metric Counter',
            cat: 'metrics',
            desc: 'Clean white container with 2px bottom accent line',
            defaultWidth: 220,
            defaultHeight: 90,
            containerStyle: {
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                borderBottom: '3px solid #64748b',
                borderRadius: '4px',
                boxShadow: 'none',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#0f172a',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '18px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:#ffffff; border:1px solid #cbd5e1; border-bottom:2px solid #64748b; border-radius:2px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'stat-dark-neon',
            name: 'Cyber Metric Display',
            cat: 'metrics',
            desc: 'Dark tech display with luminous neon green text',
            defaultWidth: 220,
            defaultHeight: 90,
            containerStyle: {
                background: '#022c22',
                border: '1px solid #10b981',
                borderRadius: '6px',
                boxShadow: '0 0 10px rgba(16,185,129,0.3)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#34d399',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '18px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:#022c22; border:1px solid #10b981; border-radius:3px; box-shadow:0 0 6px rgba(16,185,129,0.4);',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'pill-emerald',
            name: 'Emerald Success Pill',
            cat: 'metrics',
            desc: 'Vibrant green gradient pill for confirmed statuses',
            defaultWidth: 240,
            defaultHeight: 50,
            containerStyle: {
                background: 'linear-gradient(135deg, #10b981, #059669)',
                border: 'none',
                borderRadius: '999px',
                boxShadow: '0 4px 12px rgba(16,185,129,0.3)',
                padding: '10px 20px'
            },
            textStyle: {
                color: '#ffffff',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:linear-gradient(135deg, #10b981, #059669); border-radius:12px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'pill-rose',
            name: 'Ruby Promo Pill',
            cat: 'metrics',
            desc: 'Bright rose-red gradient pill for discounts and highlights',
            defaultWidth: 240,
            defaultHeight: 50,
            containerStyle: {
                background: 'linear-gradient(135deg, #f43f5e, #be123c)',
                border: 'none',
                borderRadius: '999px',
                boxShadow: '0 4px 12px rgba(244,63,94,0.3)',
                padding: '10px 20px'
            },
            textStyle: {
                color: '#ffffff',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:linear-gradient(135deg, #f43f5e, #be123c); border-radius:12px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'pill-purple',
            name: 'Ultra Violet Pill',
            cat: 'metrics',
            desc: 'Vibrant violet-to-purple gradient pill banner',
            defaultWidth: 240,
            defaultHeight: 50,
            containerStyle: {
                background: 'linear-gradient(135deg, #a855f7, #6b21a8)',
                border: 'none',
                borderRadius: '999px',
                boxShadow: '0 4px 12px rgba(168,85,247,0.3)',
                padding: '10px 20px'
            },
            textStyle: {
                color: '#ffffff',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:linear-gradient(135deg, #a855f7, #6b21a8); border-radius:12px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'pill-sky',
            name: 'Sky Blue Pill',
            cat: 'metrics',
            desc: 'Crisp light cyan-to-blue gradient pill',
            defaultWidth: 240,
            defaultHeight: 50,
            containerStyle: {
                background: 'linear-gradient(135deg, #38bdf8, #0284c7)',
                border: 'none',
                borderRadius: '999px',
                boxShadow: '0 4px 12px rgba(56,189,248,0.3)',
                padding: '10px 20px'
            },
            textStyle: {
                color: '#ffffff',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:linear-gradient(135deg, #38bdf8, #0284c7); border-radius:12px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'pill-sunset',
            name: 'Tangerine Sunset Pill',
            cat: 'metrics',
            desc: 'Warm bright orange gradient pill badge',
            defaultWidth: 240,
            defaultHeight: 50,
            containerStyle: {
                background: 'linear-gradient(135deg, #fb923c, #ea580c)',
                border: 'none',
                borderRadius: '999px',
                boxShadow: '0 4px 12px rgba(251,146,60,0.3)',
                padding: '10px 20px'
            },
            textStyle: {
                color: '#ffffff',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:linear-gradient(135deg, #fb923c, #ea580c); border-radius:12px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'pill-silver',
            name: 'Silver Metallic Pill',
            cat: 'metrics',
            desc: 'Refined brushed platinum pill with dark contrast text',
            defaultWidth: 240,
            defaultHeight: 50,
            containerStyle: {
                background: 'linear-gradient(135deg, #f8fafc, #cbd5e1)',
                border: '1px solid #94a3b8',
                borderRadius: '999px',
                boxShadow: '0 2px 6px rgba(0,0,0,0.08)',
                padding: '10px 20px'
            },
            textStyle: {
                color: '#1e293b',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:linear-gradient(135deg, #f8fafc, #cbd5e1); border:1px solid #94a3b8; border-radius:12px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'pill-outline-theme',
            name: 'Theme Outline Pill',
            cat: 'metrics',
            desc: 'White pill with crisp 2px theme color border',
            defaultWidth: 240,
            defaultHeight: 50,
            containerStyle: {
                background: '#ffffff',
                border: '2px solid var(--ui-theme-color, #007670)',
                borderRadius: '999px',
                boxShadow: '0 2px 6px rgba(0,0,0,0.04)',
                padding: '10px 20px'
            },
            textStyle: {
                color: 'var(--ui-theme-color, #007670)',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:#ffffff; border:2px solid #007670; border-radius:12px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'pill-outline-dark',
            name: 'Dark Outline Pill',
            cat: 'metrics',
            desc: 'Transparent pill with bold 2px black border',
            defaultWidth: 240,
            defaultHeight: 50,
            containerStyle: {
                background: 'transparent',
                border: '2px solid #0f172a',
                borderRadius: '999px',
                padding: '10px 20px'
            },
            textStyle: {
                color: '#0f172a',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:transparent; border:2px solid #0f172a; border-radius:12px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'badge-ribbon-tag',
            name: 'Price Tag / Ribbon',
            cat: 'metrics',
            desc: 'Warm amber badge tag for special pricing and offers',
            defaultWidth: 240,
            defaultHeight: 54,
            containerStyle: {
                background: '#f59e0b',
                border: 'none',
                borderRadius: '4px',
                boxShadow: '0 3px 8px rgba(245,158,11,0.3)',
                padding: '10px 16px'
            },
            textStyle: {
                color: '#451a03',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:#f59e0b; border-radius:2px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'badge-sale-flash',
            name: 'Flash Sale Badge',
            cat: 'metrics',
            desc: 'Bold crimson badge with slight glow for high priority notices',
            defaultWidth: 240,
            defaultHeight: 54,
            containerStyle: {
                background: '#e11d48',
                border: 'none',
                borderRadius: '6px',
                boxShadow: '0 4px 12px rgba(225,29,72,0.35)',
                padding: '10px 16px'
            },
            textStyle: {
                color: '#ffffff',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:#e11d48; border-radius:3px; box-shadow:0 0 6px rgba(225,29,72,0.4);',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'badge-verified',
            name: 'Verified Trust Badge',
            cat: 'metrics',
            desc: 'Soft blue pill with royal blue border for trust signals',
            defaultWidth: 240,
            defaultHeight: 50,
            containerStyle: {
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                borderRadius: '999px',
                padding: '10px 20px'
            },
            textStyle: {
                color: '#1d4ed8',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:#eff6ff; border:1px solid #bfdbfe; border-radius:12px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'badge-beta-pill',
            name: 'Feature Flag / Beta Pill',
            cat: 'metrics',
            desc: 'Soft purple badge for labels, versions, and tags',
            defaultWidth: 240,
            defaultHeight: 50,
            containerStyle: {
                background: '#faf5ff',
                border: '1px solid #e9d5ff',
                borderRadius: '999px',
                padding: '10px 20px'
            },
            textStyle: {
                color: '#7e22ce',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:#faf5ff; border:1px solid #e9d5ff; border-radius:12px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'badge-limited',
            name: 'Limited Edition Pill',
            cat: 'metrics',
            desc: 'Deep bronze gradient badge with metallic gold text',
            defaultWidth: 240,
            defaultHeight: 50,
            containerStyle: {
                background: 'linear-gradient(135deg, #451a03, #78350f)',
                border: '1px solid #b45309',
                borderRadius: '999px',
                boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
                padding: '10px 20px'
            },
            textStyle: {
                color: '#fef08a',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:linear-gradient(135deg, #451a03, #78350f); border:1px solid #b45309; border-radius:12px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'stat-modern-circle',
            name: 'Compact Stat Capsule',
            cat: 'metrics',
            desc: 'Dual-toned compact pill capsule with bold metric font',
            defaultWidth: 220,
            defaultHeight: 60,
            containerStyle: {
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: '999px',
                padding: '8px 18px'
            },
            textStyle: {
                color: '#0f172a',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '16px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:#f8fafc; border:1px solid #cbd5e1; border-radius:10px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'stat-floating-shadow',
            name: 'Elevated Metric Pill',
            cat: 'metrics',
            desc: 'White pill elevated by a soft, modern floating shadow',
            defaultWidth: 240,
            defaultHeight: 54,
            containerStyle: {
                background: '#ffffff',
                border: 'none',
                borderRadius: '999px',
                boxShadow: '0 10px 25px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.1)',
                padding: '10px 20px'
            },
            textStyle: {
                color: '#0f172a',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:#ffffff; border-radius:12px; box-shadow:0 3px 8px rgba(0,0,0,0.15);',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'ticket-cinema',
            name: 'Vintage Cinema Pass',
            cat: 'borders',
            desc: 'Dark charcoal vintage pass with dashed gold border',
            defaultWidth: 250,
            defaultHeight: 90,
            containerStyle: {
                background: '#27272a',
                border: '2px dashed #eab308',
                borderRadius: '6px',
                padding: '12px 16px'
            },
            textStyle: {
                color: '#fef08a',
                fontFamily: "'Courier New', monospace",
                fontSize: '14px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:#27272a; border:2px dashed #eab308; border-radius:3px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'ticket-vip',
            name: 'VIP Admission Pass',
            cat: 'borders',
            desc: 'Royal deep purple ticket with elegant gold dashed frame',
            defaultWidth: 250,
            defaultHeight: 90,
            containerStyle: {
                background: '#1e1b4b',
                border: '2px dashed #ca8a04',
                borderRadius: '6px',
                padding: '12px 16px'
            },
            textStyle: {
                color: '#fde047',
                fontFamily: 'Georgia, serif',
                fontSize: '14px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:#1e1b4b; border:2px dashed #ca8a04; border-radius:3px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'ticket-neon',
            name: 'Nightclub Event Ticket',
            cat: 'borders',
            desc: 'Black event stub with hot pink dashed outline',
            defaultWidth: 250,
            defaultHeight: 90,
            containerStyle: {
                background: '#09090b',
                border: '2px dashed #f43f5e',
                borderRadius: '6px',
                padding: '12px 16px'
            },
            textStyle: {
                color: '#fda4af',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:#09090b; border:2px dashed #f43f5e; border-radius:3px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'ticket-clean-minimal',
            name: 'Modern Clean Coupon',
            cat: 'borders',
            desc: 'Minimalist white coupon card with clean grey dashed border',
            defaultWidth: 250,
            defaultHeight: 90,
            containerStyle: {
                background: '#ffffff',
                border: '2px dashed #94a3b8',
                borderRadius: '6px',
                padding: '12px 16px'
            },
            textStyle: {
                color: '#334155',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                fontWeight: '600',
                textAlign: 'center'
            },
            previewCSS: 'background:#ffffff; border:2px dashed #94a3b8; border-radius:3px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'ticket-craft',
            name: 'Kraft Paper Stub',
            cat: 'borders',
            desc: 'Natural warm kraft paper stub with coffee brown dashed line',
            defaultWidth: 250,
            defaultHeight: 90,
            containerStyle: {
                background: '#f5ebe0',
                border: '2px dashed #78350f',
                borderRadius: '4px',
                padding: '12px 16px'
            },
            textStyle: {
                color: '#451a03',
                fontFamily: 'Georgia, serif',
                fontSize: '14px',
                fontWeight: '700',
                textAlign: 'center'
            },
            previewCSS: 'background:#f5ebe0; border:2px dashed #78350f; border-radius:2px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'frame-diploma',
            name: 'Collegiate Diploma Frame',
            cat: 'borders',
            desc: 'Stately double navy border on ivory parchment background',
            defaultWidth: 270,
            defaultHeight: 110,
            containerStyle: {
                background: '#f8fafc',
                border: '3px double #1e3a8a',
                borderRadius: '0px',
                padding: '14px 18px'
            },
            textStyle: {
                color: '#172554',
                fontFamily: "'Times New Roman', serif",
                fontSize: '14px',
                textAlign: 'center',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#f8fafc; border:3px double #1e3a8a;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'frame-ornate-gold',
            name: 'Ornate Gold Box',
            cat: 'borders',
            desc: 'Nested gold borders for luxury product framing and certificates',
            defaultWidth: 270,
            defaultHeight: 110,
            containerStyle: {
                background: '#fafaf9',
                border: '1px solid #d97706',
                outline: '1px solid #d97706',
                outlineOffset: '-5px',
                borderRadius: '0px',
                padding: '14px 18px'
            },
            textStyle: {
                color: '#78350f',
                fontFamily: 'Georgia, serif',
                fontSize: '14px',
                textAlign: 'center',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#fafaf9; border:1px solid #d97706; outline:1px solid #d97706; outline-offset:-2px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'frame-modern-double',
            name: 'Contemporary Double Frame',
            cat: 'borders',
            desc: 'Deep slate modern double border on pure white card',
            defaultWidth: 270,
            defaultHeight: 110,
            containerStyle: {
                background: '#ffffff',
                border: '3px double #0f172a',
                borderRadius: '0px',
                padding: '14px 18px'
            },
            textStyle: {
                color: '#0f172a',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                textAlign: 'center',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#ffffff; border:3px double #0f172a;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'frame-dashed-gold',
            name: 'Golden Dashed Frame',
            cat: 'borders',
            desc: 'Ivory card framed by a warm golden dashed line',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: '#fffbeb',
                border: '2px dashed #b45309',
                borderRadius: '6px',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#78350f',
                fontFamily: 'Georgia, serif',
                fontSize: '14px',
                textAlign: 'center',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#fffbeb; border:2px dashed #b45309; border-radius:3px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'frame-stamp-edge',
            name: 'Postage Stamp Card',
            cat: 'borders',
            desc: 'Vintage postal card with delicate dotted boundary',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: '#faf8f5',
                border: '2px dotted #78350f',
                borderRadius: '0px',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#451a03',
                fontFamily: 'Georgia, serif',
                fontSize: '14px',
                textAlign: 'center',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#faf8f5; border:2px dotted #78350f;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'accent-bottom-bold',
            name: 'Bottom Accent Bar',
            cat: 'borders',
            desc: 'Clean white panel with prominent 5px bottom theme line',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderBottom: '5px solid var(--ui-theme-color, #007670)',
                borderRadius: '6px 6px 0 0',
                boxShadow: '0 2px 6px rgba(0,0,0,0.05)',
                padding: '12px 14px'
            },
            textStyle: {
                color: '#0f172a',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#ffffff; border:1px solid #e2e8f0; border-bottom:4px solid #007670; border-radius:3px 3px 0 0;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'accent-right-bold',
            name: 'Right Accent Lead',
            cat: 'borders',
            desc: 'Contemporary card with heavy right accent boundary stripe',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRight: '6px solid var(--ui-theme-color, #007670)',
                borderRadius: '6px 0 0 6px',
                boxShadow: '0 2px 6px rgba(0,0,0,0.04)',
                padding: '12px 16px'
            },
            textStyle: {
                color: '#0f172a',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#f8fafc; border:1px solid #e2e8f0; border-right:4px solid #007670; border-radius:3px 0 0 3px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'accent-bracket',
            name: 'Editorial Bracket Box',
            cat: 'borders',
            desc: 'Top and bottom bracket border lines framing centered serif text',
            defaultWidth: 270,
            defaultHeight: 100,
            containerStyle: {
                background: '#ffffff',
                border: 'none',
                borderTop: '2px solid #0f172a',
                borderBottom: '2px solid #0f172a',
                borderRadius: '0',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#0f172a',
                fontFamily: 'Georgia, serif',
                fontSize: '14px',
                textAlign: 'center',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#ffffff; border-top:2px solid #0f172a; border-bottom:2px solid #0f172a;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'accent-dual-corners',
            name: 'Opposing Corners Accent',
            cat: 'borders',
            desc: 'Stylized top-left and bottom-right corner borders',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: '#f8fafc',
                borderTop: '3px solid var(--ui-theme-color, #007670)',
                borderLeft: '3px solid var(--ui-theme-color, #007670)',
                borderBottom: '3px solid #64748b',
                borderRight: '3px solid #64748b',
                borderRadius: '4px',
                padding: '12px 16px'
            },
            textStyle: {
                color: '#1e293b',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#f8fafc; border-top:2px solid #007670; border-left:2px solid #007670; border-bottom:2px solid #64748b; border-right:2px solid #64748b; border-radius:2px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'border-cross-hatch',
            name: 'Cross-Border Frame',
            cat: 'borders',
            desc: 'Dual-tone outer outline with nested offset frame',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: '#ffffff',
                border: '1px solid #334155',
                outline: '1px dashed #94a3b8',
                outlineOffset: '-4px',
                borderRadius: '0',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#1e293b',
                fontFamily: 'Georgia, serif',
                fontSize: '14px',
                textAlign: 'center',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#ffffff; border:1px solid #334155; outline:1px dashed #94a3b8; outline-offset:-2px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'border-dotted-round',
            name: 'Dotted Round Notice',
            cat: 'borders',
            desc: 'Soft pastel rounded card with playful dotted blue boundary',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: '#f0f9ff',
                border: '2px dotted #0284c7',
                borderRadius: '12px',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#0369a1',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#f0f9ff; border:2px dotted #0284c7; border-radius:6px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'border-gradient-line',
            name: 'Prism Border Frame',
            cat: 'borders',
            desc: 'Clean white card framed by a vibrant violet gradient border',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: '#ffffff',
                border: '2px solid #8b5cf6',
                borderRadius: '8px',
                boxShadow: '0 4px 12px rgba(139, 92, 246, 0.15)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#4c1d95',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '13px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#ffffff; border:2px solid #8b5cf6; border-radius:4px;',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'border-neon-glow',
            name: 'Cyan Neon Glow Frame',
            cat: 'borders',
            desc: 'Dark container surrounded by an electric cyan glow line',
            defaultWidth: 260,
            defaultHeight: 100,
            containerStyle: {
                background: '#090d16',
                border: '1px solid #06b6d4',
                borderRadius: '6px',
                boxShadow: '0 0 12px rgba(6, 182, 212, 0.4)',
                padding: '14px 16px'
            },
            textStyle: {
                color: '#a5f3fc',
                fontFamily: "'Segoe UI', sans-serif",
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#090d16; border:1px solid #06b6d4; border-radius:3px; box-shadow:0 0 6px rgba(6,182,212,0.5);',
            starterHTML: 'Click to edit text'
        },
        {
            id: 'border-vintage-newspaper',
            name: 'Newspaper Editorial Column',
            cat: 'borders',
            desc: 'Classic newspaper column with top and bottom heavy rules',
            defaultWidth: 270,
            defaultHeight: 100,
            containerStyle: {
                background: '#ffffff',
                border: 'none',
                borderTop: '3px solid #000000',
                borderBottom: '1px solid #000000',
                borderRadius: '0',
                padding: '12px 14px'
            },
            textStyle: {
                color: '#000000',
                fontFamily: "'Times New Roman', serif",
                fontSize: '14px',
                lineHeight: '1.4'
            },
            previewCSS: 'background:#ffffff; border-top:3px solid #000000; border-bottom:1px solid #000000;',
            starterHTML: 'Click to edit text'
        }
    ],

    // 4 quick styles shown directly in the ribbon gallery strip
    quickStyleIds: ['quote-teal', 'callout-soft', 'card-dark', 'stat-highlight'],

    // Solid & Gradient Palettes for Quick Fill Picker
    fillSolidPalette: [
        '#ffffff', '#000000', 'var(--ui-theme-color, #007670)', '#0284c7', '#2563eb', '#7c3aed', '#db2777', '#dc2626',
        '#ea580c', '#d97706', '#ca8a04', '#16a34a', '#059669', '#0d9488', '#0891b2', '#475569',
        '#f8fafc', '#f1f5f9', '#e2e8f0', '#f0fdf4', '#f0f9ff', '#fefce8', '#fff1f2', '#faf5ff',
        '#0f172a', '#1e293b', '#334155', '#14532d', '#0c4a6e', '#713f12', '#881337', '#3b0764'
    ],

    fillGradientPresets: [
        { name: 'Theme Gradient', val: 'linear-gradient(135deg, var(--ui-theme-color, #007670), var(--ui-theme-dark, #004d40))' },
        { name: 'Dark Slate', val: 'linear-gradient(145deg, #1e293b, #0f172a)' },
        { name: 'Sunset Glow', val: 'linear-gradient(135deg, #f97316, #ef4444)' },
        { name: 'Ocean Blue', val: 'linear-gradient(135deg, #06b6d4, #0284c7)' },
        { name: 'Emerald Mint', val: 'linear-gradient(135deg, #10b981, #047857)' },
        { name: 'Purple Dusk', val: 'linear-gradient(135deg, #8b5cf6, #6366f1)' },
        { name: 'Golden Amber', val: 'linear-gradient(135deg, #fbbf24, #d97706)' },
        { name: 'Rose Wine', val: 'linear-gradient(135deg, #f43f5e, #9f1239)' }
    ],

    borderPalette: [
        '#000000', '#ffffff', 'var(--ui-theme-color, #007670)', '#0284c7', '#2563eb', '#7c3aed', '#db2777', '#dc2626',
        '#ea580c', '#d97706', '#ca8a04', '#16a34a', '#059669', '#334155', '#64748b', '#cbd5e1'
    ],

    getPreset: function(id) {
        return this.presets.find(p => p.id === id);
    },

    getVisualBoxTarget: function(el) {
        if (!el) return null;
        const content = el.querySelector('.element-content');
        if (!content) return null;
        const nonStyleChildren = Array.from(content.children).filter(c => c.tagName !== 'STYLE' && c.tagName !== 'SCRIPT');
        if (nonStyleChildren.length === 1 && nonStyleChildren[0].tagName === 'DIV') {
            const inner = nonStyleChildren[0];
            const hasInnerVisuals = !!(
                inner.style.background ||
                inner.style.backgroundColor ||
                inner.style.backgroundImage ||
                inner.style.border ||
                inner.style.borderTop ||
                inner.style.borderLeft ||
                inner.style.borderRight ||
                inner.style.borderBottom ||
                inner.style.borderRadius ||
                inner.style.boxShadow ||
                inner.style.outline ||
                (inner.style.width === '100%' && inner.style.height === '100%')
            );
            const hasContentVisuals = !!(
                content.style.background ||
                content.style.backgroundColor ||
                content.style.backgroundImage ||
                content.style.border ||
                content.style.borderTop ||
                content.style.borderLeft
            );
            if (hasInnerVisuals && !hasContentVisuals) {
                return inner;
            }
        }
        return content;
    },

    applyStyle: function(el, styleId) {
        if (!el && typeof state !== 'undefined') el = state.selectedEl;
        if (!el) return;
        const content = el.querySelector('.element-content');
        if (!content) return;
        const target = this.getVisualBoxTarget(el) || content;
        const editable = el.querySelector('[contenteditable="true"]');

        const preset = this.getPreset(styleId);
        if (!preset) return;

        // Reset previous container styling on both content and inner target
        this.clearContainerStyles(content);
        if (target !== content) this.clearContainerStyles(target);

        // Apply new container styling
        const s = preset.containerStyle;
        if (s.background) {
            target.style.background = s.background;
            target.style.webkitPrintColorAdjust = 'exact';
            target.style.printColorAdjust = 'exact';
        }
        if (s.border) target.style.border = s.border;
        if (s.borderLeft) target.style.borderLeft = s.borderLeft;
        if (s.borderTop) target.style.borderTop = s.borderTop;
        if (s.borderRight) target.style.borderRight = s.borderRight;
        if (s.borderBottom) target.style.borderBottom = s.borderBottom;
        if (s.borderRadius) {
            target.style.borderRadius = s.borderRadius;
            if (target !== content) content.style.borderRadius = s.borderRadius;
            el.setAttribute('data-rounded-corners', s.borderRadius);
        }
        if (s.boxShadow) target.style.boxShadow = s.boxShadow;
        if (s.outline) target.style.outline = s.outline;
        if (s.outlineOffset) target.style.outlineOffset = s.outlineOffset;
        if (s.backdropFilter) {
            target.style.backdropFilter = s.backdropFilter;
            target.style.webkitBackdropFilter = s.backdropFilter;
        }
        target.style.boxSizing = 'border-box';

        // Apply padding to editable
        if (editable && s.padding) {
            editable.style.padding = s.padding;
        }

        // Apply textStyle if text needs contrast adjustment or preset mandates it
        if (editable && preset.textStyle) {
            if (preset.textStyle.color) {
                if (['card-dark', 'pill-dark', 'solid-theme', 'pill-vibrant'].includes(preset.id) || !editable.style.color || editable.style.color === 'rgb(0, 0, 0)' || editable.style.color === '#000000') {
                    editable.style.color = preset.textStyle.color;
                }
            }
            if (preset.textStyle.fontFamily && (!editable.style.fontFamily || editable.style.fontFamily === 'Arial, sans-serif')) {
                editable.style.fontFamily = preset.textStyle.fontFamily;
            }
            if (preset.textStyle.textAlign) {
                editable.style.textAlign = preset.textStyle.textAlign;
            }
        }

        el.setAttribute('data-textbox-style', preset.id);

        this.updateRibbonIndicators(el);
        if (window.TemplateCSSColorEngine && typeof window.TemplateCSSColorEngine.refreshRibbonPanel === 'function') {
            window.TemplateCSSColorEngine.refreshRibbonPanel(el);
        }

        if (typeof pushHistory === 'function') pushHistory();
        if (typeof updateThumbnails === 'function') updateThumbnails();
    },

    applyPlain: function(el) {
        if (!el && typeof state !== 'undefined') el = state.selectedEl;
        if (!el) return;
        const content = el.querySelector('.element-content');
        if (!content) return;
        const target = this.getVisualBoxTarget(el) || content;
        const editable = el.querySelector('[contenteditable="true"]');

        this.clearContainerStyles(content);
        if (target !== content) this.clearContainerStyles(target);
        if (editable) {
            editable.style.padding = '10px';
            editable.style.color = '#000000';
        }
        el.removeAttribute('data-textbox-style');

        this.updateRibbonIndicators(el);
        if (window.TemplateCSSColorEngine && typeof window.TemplateCSSColorEngine.refreshRibbonPanel === 'function') {
            window.TemplateCSSColorEngine.refreshRibbonPanel(el);
        }

        const menu = document.getElementById('styled-textbox-dropdown');
        if (menu) menu.style.display = 'none';

        if (typeof pushHistory === 'function') pushHistory();
        if (typeof updateThumbnails === 'function') updateThumbnails();
    },

    clearContainerStyles: function(content) {
        if (!content) return;
        content.style.background = '';
        content.style.backgroundColor = '';
        content.style.backgroundImage = '';
        content.style.border = 'none';
        content.style.borderLeft = '';
        content.style.borderTop = '';
        content.style.borderRight = '';
        content.style.borderBottom = '';
        content.style.borderRadius = '';
        content.style.boxShadow = '';
        content.style.outline = '';
        content.style.outlineOffset = '';
        content.style.backdropFilter = '';
        content.style.webkitBackdropFilter = '';
    },

    insertStyled: function(styleId) {
        const preset = this.getPreset(styleId);
        if (!preset) return;

        const autoHyphenate = localStorage.getItem('opub_autoHyphenate') === 'true';
        const hyphenStyle = autoHyphenate ? ' hyphens:auto; -webkit-hyphens:auto;' : '';
        const userLang = navigator.language || 'en';
        const spellAttrs = ` spellcheck="false" lang="${userLang}"`;
        const pad = (preset.containerStyle && preset.containerStyle.padding) ? preset.containerStyle.padding : '12px';

        // Clean typography styles applied directly to the contenteditable root
        let textStyleStr = '';
        if (preset.textStyle) {
            if (preset.textStyle.color) textStyleStr += `color:${preset.textStyle.color}; `;
            if (preset.textStyle.fontFamily) textStyleStr += `font-family:${preset.textStyle.fontFamily}; `;
            if (preset.textStyle.fontSize) textStyleStr += `font-size:${preset.textStyle.fontSize}; `;
            if (preset.textStyle.fontStyle) textStyleStr += `font-style:${preset.textStyle.fontStyle}; `;
            if (preset.textStyle.fontWeight) textStyleStr += `font-weight:${preset.textStyle.fontWeight}; `;
            if (preset.textStyle.textAlign) textStyleStr += `text-align:${preset.textStyle.textAlign}; `;
            if (preset.textStyle.lineHeight) textStyleStr += `line-height:${preset.textStyle.lineHeight}; `;
        }

        const defaultDir = (typeof window.resolveNewTextBoxDirection === 'function')
            ? window.resolveNewTextBoxDirection()
            : (localStorage.getItem('opub_default_text_direction') || 'auto');
        const dirAttr = ` dir="${defaultDir}"`;
        const presetAlign = (preset.textStyle && preset.textStyle.textAlign) ? preset.textStyle.textAlign : '';
        const overrideRtlAlign = (defaultDir === 'rtl' && (!presetAlign || presetAlign === 'left' || presetAlign === 'start'))
            ? 'text-align:right; '
            : '';
        const dirStyle = (defaultDir === 'rtl') ? `direction:rtl; ${overrideRtlAlign}` : ((defaultDir === 'ltr') ? 'direction:ltr; ' : '');
        const placeholderText = (typeof window.getLocalizedTextPlaceholder === 'function')
            ? window.getLocalizedTextPlaceholder()
            : 'Click to edit text';

        const html = `<div style="padding:${pad}; height:100%; word-wrap:break-word; outline:none;${hyphenStyle} ${textStyleStr}${dirStyle}" contenteditable="true" data-placeholder-default="1"${spellAttrs}${dirAttr}>${placeholderText}</div>`;

        if (typeof createWrapper !== 'function') return;
        const el = createWrapper(html);
        if (!el) return;
        el.setAttribute('data-text-direction', defaultDir);
        el.setAttribute('data-placeholder-default', '1');

        // Size appropriately
        const w = preset.defaultWidth || 260;
        const h = preset.defaultHeight || 100;
        el.style.width = w + 'px';
        el.style.height = h + 'px';

        // Position neatly on the current paper page
        const paperEl = document.getElementById('paper');
        if (paperEl) {
            const pw = parseInt(paperEl.style.width || 794);
            const ph = parseInt(paperEl.style.height || 1123);
            el.style.left = Math.max(40, Math.round((pw - w) / 2)) + 'px';
            el.style.top = Math.max(60, Math.round((ph - h) / 3)) + 'px';
        }

        // Apply container styles
        const content = el.querySelector('.element-content');
        if (content) {
            const s = preset.containerStyle;
            if (s.background) content.style.background = s.background;
            if (s.border) content.style.border = s.border;
            if (s.borderLeft) content.style.borderLeft = s.borderLeft;
            if (s.borderTop) content.style.borderTop = s.borderTop;
            if (s.borderRight) content.style.borderRight = s.borderRight;
            if (s.borderBottom) content.style.borderBottom = s.borderBottom;
            if (s.borderRadius) content.style.borderRadius = s.borderRadius;
            if (s.boxShadow) content.style.boxShadow = s.boxShadow;
            if (s.outline) content.style.outline = s.outline;
            if (s.outlineOffset) content.style.outlineOffset = s.outlineOffset;
            if (s.backdropFilter) {
                content.style.backdropFilter = s.backdropFilter;
                content.style.webkitBackdropFilter = s.backdropFilter;
            }
            content.style.boxSizing = 'border-box';
        }

        el.setAttribute('data-textbox-style', preset.id);

        // Close dropdown
        const menu = document.getElementById('styled-textbox-dropdown');
        if (menu) menu.style.display = 'none';

        if (typeof selectElement === 'function') selectElement(el);
        if (typeof updateFloatToolbarValues === 'function') updateFloatToolbarValues();
        if (typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
        if (typeof switchTab === 'function') switchTab('format-text');
        this.updateRibbonIndicators(el);

        if (typeof pushHistory === 'function') pushHistory();
        if (typeof updateThumbnails === 'function') updateThumbnails();

        return el;
    },

    // --- COLOR ADJUSTMENT & CONTROL METHODS ---

    applyFill: function(fillVal) {
        let el = (typeof state !== 'undefined') ? state.selectedEl : null;
        if (!el) return;
        let content = el.querySelector('.element-content');
        if (!content) return;
        let target = this.getVisualBoxTarget(el) || content;
        let editable = el.querySelector('[contenteditable="true"]');

        if (fillVal === 'transparent' || fillVal === 'none') {
            target.style.background = 'transparent';
            target.style.backgroundImage = 'none';
            target.style.backgroundColor = 'transparent';
            if (target !== content) {
                content.style.background = 'transparent';
                content.style.backgroundImage = 'none';
                content.style.backgroundColor = 'transparent';
            }
            if (editable && (editable.style.color === 'rgb(255, 255, 255)' || editable.style.color === '#ffffff')) {
                editable.style.color = '#000000';
            }
        } else {
            if (target !== content) {
                content.style.background = '';
                content.style.backgroundColor = '';
                content.style.backgroundImage = '';
            }
            target.style.background = fillVal;
            target.style.webkitPrintColorAdjust = 'exact';
            target.style.printColorAdjust = 'exact';
            // Contrast check for solid dark fills
            if (editable && fillVal.startsWith('#')) {
                const isDark = this.isDarkHex(fillVal);
                if (isDark && (!editable.style.color || editable.style.color === '#000000' || editable.style.color === 'rgb(0, 0, 0)')) {
                    editable.style.color = '#ffffff';
                } else if (!isDark && (editable.style.color === '#ffffff' || editable.style.color === 'rgb(255, 255, 255)')) {
                    editable.style.color = '#0f172a';
                }
            } else if (editable && fillVal.includes('gradient')) {
                // Ensure text readability on dark gradients
                if (fillVal.includes('#1e293b') || fillVal.includes('#0f172a') || fillVal.includes('#1a0533') || fillVal.includes('#004d40') || fillVal.includes('#9f1239')) {
                    if (!editable.style.color || editable.style.color === '#000000' || editable.style.color === 'rgb(0, 0, 0)') {
                        editable.style.color = '#ffffff';
                    }
                }
            }
        }

        this.updateRibbonIndicators(el);
        if (window.TemplateCSSColorEngine && typeof window.TemplateCSSColorEngine.refreshRibbonPanel === 'function') {
            window.TemplateCSSColorEngine.refreshRibbonPanel(el);
        }
        if (typeof pushHistory === 'function') pushHistory();
        if (typeof updateThumbnails === 'function') updateThumbnails();
    },

    isDarkHex: function(hex) {
        if (!hex || !hex.startsWith('#')) return false;
        let c = hex.substring(1);
        if (c.length === 3) c = c.split('').map(x => x + x).join('');
        const num = parseInt(c, 16);
        if (isNaN(num)) return false;
        const r = (num >> 16) & 255;
        const g = (num >> 8) & 255;
        const b = num & 255;
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        return luma < 128;
    },

    applyBorderColor: function(color) {
        let el = (typeof state !== 'undefined') ? state.selectedEl : null;
        if (!el) return;
        let content = el.querySelector('.element-content');
        if (!content) return;
        let target = this.getVisualBoxTarget(el) || content;

        const hasSideOnly = !target.style.border && (target.style.borderLeft || target.style.borderTop || target.style.borderRight || target.style.borderBottom);
        target.style.boxSizing = 'border-box';
        if (hasSideOnly) {
            if (target.style.borderLeft) target.style.borderLeftColor = color;
            if (target.style.borderTop) target.style.borderTopColor = color;
            if (target.style.borderRight) target.style.borderRightColor = color;
            if (target.style.borderBottom) target.style.borderBottomColor = color;
        } else {
            let currentW = parseInt(target.style.borderWidth || target.style.borderTopWidth || target.style.borderLeftWidth) || 0;
            if (currentW <= 0) currentW = 1;
            let currentS = (target.style.borderStyle && target.style.borderStyle !== 'none') ? target.style.borderStyle : 'solid';
            target.style.border = `${currentW}px ${currentS} ${color}`;
        }

        this.updateRibbonIndicators(el);
        if (window.TemplateCSSColorEngine && typeof window.TemplateCSSColorEngine.refreshRibbonPanel === 'function') {
            window.TemplateCSSColorEngine.refreshRibbonPanel(el);
        }
        if (typeof pushHistory === 'function') pushHistory();
        if (typeof updateThumbnails === 'function') updateThumbnails();
    },

    applyBorderWidth: function(px) {
        let el = (typeof state !== 'undefined') ? state.selectedEl : null;
        if (!el) return;
        let content = el.querySelector('.element-content');
        if (!content) return;
        let target = this.getVisualBoxTarget(el) || content;

        if (px <= 0) {
            target.style.border = 'none';
            target.style.borderLeft = '';
            target.style.borderTop = '';
            target.style.borderRight = '';
            target.style.borderBottom = '';
            if (target !== content) content.style.border = 'none';
        } else {
            let currentC = target.style.borderColor || target.style.borderTopColor || target.style.borderLeftColor || '#000000';
            let currentS = (target.style.borderStyle && target.style.borderStyle !== 'none') ? target.style.borderStyle : 'solid';
            target.style.boxSizing = 'border-box';
            target.style.border = `${px}px ${currentS} ${currentC}`;
        }

        this.updateRibbonIndicators(el);
        if (window.TemplateCSSColorEngine && typeof window.TemplateCSSColorEngine.refreshRibbonPanel === 'function') {
            window.TemplateCSSColorEngine.refreshRibbonPanel(el);
        }
        if (typeof pushHistory === 'function') pushHistory();
        if (typeof updateThumbnails === 'function') updateThumbnails();
    },

    applyBorderStyle: function(style) {
        let el = (typeof state !== 'undefined') ? state.selectedEl : null;
        if (!el) return;
        let content = el.querySelector('.element-content');
        if (!content) return;
        let target = this.getVisualBoxTarget(el) || content;

        let currentW = parseInt(target.style.borderWidth || target.style.borderTopWidth || target.style.borderLeftWidth) || 0;
        if (currentW <= 0) currentW = 1;
        let currentC = target.style.borderColor || target.style.borderTopColor || target.style.borderLeftColor || '#000000';
        target.style.boxSizing = 'border-box';
        target.style.border = `${currentW}px ${style} ${currentC}`;

        this.updateRibbonIndicators(el);
        if (window.TemplateCSSColorEngine && typeof window.TemplateCSSColorEngine.refreshRibbonPanel === 'function') {
            window.TemplateCSSColorEngine.refreshRibbonPanel(el);
        }
        if (typeof pushHistory === 'function') pushHistory();
        if (typeof updateThumbnails === 'function') updateThumbnails();
    },

    applyBorderRadius: function(px) {
        let el = (typeof state !== 'undefined') ? state.selectedEl : null;
        if (!el) return;
        let content = el.querySelector('.element-content');
        if (!content) return;
        let target = this.getVisualBoxTarget(el) || content;

        const rVal = px > 0 ? (px >= 900 ? '999px' : `${px}px`) : '0px';
        target.style.borderRadius = rVal;
        if (target !== content) content.style.borderRadius = rVal;
        el.style.borderRadius = rVal;
        el.setAttribute('data-rounded-corners', rVal);
        const tbl = el.querySelector('table');
        if (tbl) tbl.style.borderRadius = rVal;

        if (typeof pushHistory === 'function') pushHistory();
        if (typeof updateThumbnails === 'function') updateThumbnails();
    },

    openFormatDialog: function() {
        const fillMenu = document.getElementById('textbox-fill-dropdown');
        if (fillMenu) fillMenu.style.display = 'none';
        const borderMenu = document.getElementById('textbox-border-dropdown');
        if (borderMenu) borderMenu.style.display = 'none';
        const styleMenu = document.getElementById('styled-textbox-dropdown');
        if (styleMenu) styleMenu.style.display = 'none';

        if (typeof ContextMenuActions !== 'undefined' && typeof ContextMenuActions.formatTextBox === 'function') {
            ContextMenuActions.formatTextBox();
        }
    },

    pickCustomSolidFill: function(btn) {
        let el = (typeof state !== 'undefined') ? state.selectedEl : null;
        if (!el || !window.CustomColorPicker) return;
        let target = this.getVisualBoxTarget(el) || el.querySelector('.element-content');
        let initialHex = '#007670';
        if (target && target.style.backgroundColor && target.style.backgroundColor.startsWith('#')) {
            initialHex = target.style.backgroundColor;
        }

        const fillMenu = document.getElementById('textbox-fill-dropdown');
        const isFromDropdown = btn && fillMenu && fillMenu.contains(btn);
        if (fillMenu) fillMenu.style.display = 'none';

        const ribbonBtn = document.getElementById('btn-textbox-fill');
        const anchor = (isFromDropdown && ribbonBtn) ? ribbonBtn : (btn || ribbonBtn);

        window.CustomColorPicker.open(anchor, initialHex, (chosen) => {
            TextBoxStylesSystem.applyFill(chosen);
        });
    },

    pickCustomBorderColor: function(btn) {
        let el = (typeof state !== 'undefined') ? state.selectedEl : null;
        if (!el || !window.CustomColorPicker) return;
        let target = this.getVisualBoxTarget(el) || el.querySelector('.element-content');
        let initialHex = '#000000';
        if (target && target.style.borderColor && target.style.borderColor.startsWith('#')) {
            initialHex = target.style.borderColor;
        }

        const borderMenu = document.getElementById('textbox-border-dropdown');
        const isFromDropdown = btn && borderMenu && borderMenu.contains(btn);
        if (borderMenu) borderMenu.style.display = 'none';

        const ribbonBtn = document.getElementById('btn-textbox-border');
        const anchor = (isFromDropdown && ribbonBtn) ? ribbonBtn : (btn || ribbonBtn);

        window.CustomColorPicker.open(anchor, initialHex, (chosen) => {
            TextBoxStylesSystem.applyBorderColor(chosen);
        });
    },

    updateRibbonIndicators: function(el) {
        if (!el && typeof state !== 'undefined') el = state.selectedEl;
        const fillBar = document.getElementById('ribbon-box-fill-indicator');
        const borderBar = document.getElementById('ribbon-box-border-indicator');
        if (!el) return;

        const target = this.getVisualBoxTarget(el) || el.querySelector('.element-content');
        if (!target) return;

        if (fillBar) {
            const bg = target.style.background || target.style.backgroundColor || target.style.backgroundImage;
            if (bg && bg !== 'transparent' && bg !== 'none' && bg !== 'rgba(0, 0, 0, 0)') {
                fillBar.style.background = bg;
            } else {
                fillBar.style.background = 'var(--ui-theme-color, #007670)';
            }
        }

        if (borderBar) {
            const bc = target.style.borderColor || target.style.borderTopColor || target.style.borderLeftColor || target.style.borderRightColor || target.style.borderBottomColor;
            const bw = parseInt(target.style.borderWidth || target.style.borderTopWidth || target.style.borderLeftWidth || target.style.borderRightWidth || target.style.borderBottomWidth) || 0;
            if (bw > 0 && bc && bc !== 'transparent') {
                borderBar.style.background = bc;
            } else {
                borderBar.style.background = '#334155';
            }
        }

        if (typeof window.syncTextColorIndicatorsFromElement === 'function') {
            window.syncTextColorIndicatorsFromElement(el);
        }
    },

    toggleFillMenu: function(btn) {
        this.initColorDropdowns();
        const menu = document.getElementById('textbox-fill-dropdown');
        if (!menu) return;

        const isCurrentlyOpen = menu.style.display === 'block';
        document.querySelectorAll('.dropdown-menu').forEach(d => d.style.display = 'none');

        if (!isCurrentlyOpen) {
            if (window.TemplateCSSColorEngine && typeof window.TemplateCSSColorEngine.populateDropdownSection === 'function') {
                window.TemplateCSSColorEngine.populateDropdownSection('textbox-fill-detected-colors');
            }
            menu.style.display = 'block';
            if (btn) {
                const r = btn.getBoundingClientRect();
                let left = r.left;
                if (left + menu.offsetWidth > window.innerWidth) {
                    left = Math.max(10, r.right - menu.offsetWidth);
                }
                menu.style.left = left + 'px';
                menu.style.top = (r.bottom + 4) + 'px';
            }
        }
    },

    toggleBorderMenu: function(btn) {
        this.initColorDropdowns();
        const menu = document.getElementById('textbox-border-dropdown');
        if (!menu) return;

        const isCurrentlyOpen = menu.style.display === 'block';
        document.querySelectorAll('.dropdown-menu').forEach(d => d.style.display = 'none');

        if (!isCurrentlyOpen) {
            menu.style.display = 'block';
            if (btn) {
                const r = btn.getBoundingClientRect();
                let left = r.left;
                if (left + menu.offsetWidth > window.innerWidth) {
                    left = Math.max(10, r.right - menu.offsetWidth);
                }
                menu.style.left = left + 'px';
                menu.style.top = (r.bottom + 4) + 'px';
            }
        }
    },

    initColorDropdowns: function() {
        if (!document.getElementById('textbox-fill-dropdown')) {
            const fillMenu = document.createElement('div');
            fillMenu.id = 'textbox-fill-dropdown';
            fillMenu.className = 'dropdown-menu styled-textbox-menu';
            fillMenu.style.cssText = 'display:none; width:310px; padding:12px; z-index:100000; box-sizing:border-box;';

            fillMenu.innerHTML = `
                <div class="styled-dropdown-header" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; padding-bottom:6px;">
                    <div style="font-weight:700; font-size:12px; display:flex; align-items:center; gap:6px; color:var(--ui-text);">
                        <i class="fas fa-fill-drip" style="color:var(--ui-theme-color);"></i> Box Fill
                    </div>
                    <button type="button" class="styled-opt-chip" onclick="TextBoxStylesSystem.applyFill('transparent'); document.getElementById('textbox-fill-dropdown').style.display='none'; event.stopPropagation();" title="Remove Fill">
                        <i class="fas fa-ban" style="color:#ef4444; margin-right:4px;"></i> No Fill
                    </button>
                </div>

                <div id="textbox-fill-detected-colors" style="display:none; margin-bottom:10px; padding-bottom:8px; border-bottom:1px solid var(--ui-border, #e2e8f0);"></div>

                <div class="styled-section-label">Theme & Solid Colors</div>
                <div class="fill-palette-grid">
                    ${this.fillSolidPalette.map(c => `
                        <div class="fill-color-chip" style="background:${c};" onclick="TextBoxStylesSystem.applyFill('${c}'); document.getElementById('textbox-fill-dropdown').style.display='none'; event.stopPropagation();" title="${c}"></div>
                    `).join('')}
                </div>

                <div class="styled-section-label">Gradient Presets</div>
                <div class="fill-gradient-grid">
                    ${this.fillGradientPresets.map(g => `
                        <div class="fill-gradient-chip" style="background:${g.val};" onclick="TextBoxStylesSystem.applyFill('${g.val}'); document.getElementById('textbox-fill-dropdown').style.display='none'; event.stopPropagation();" title="${g.name}">
                            <span class="fill-grad-name">${g.name}</span>
                        </div>
                    `).join('')}
                </div>

                <div class="styled-dropdown-footer" style="display:flex; flex-direction:column; gap:6px; padding-top:8px;">
                    <button type="button" class="styled-dropdown-footer-btn" onclick="if(window.TemplateCSSColorEngine) { document.getElementById('textbox-fill-dropdown').style.display='none'; window.TemplateCSSColorEngine.openStudio(state.selectedEl); } event.stopPropagation();">
                        <i class="fas fa-swatchbook" style="color:var(--ui-theme-color); margin-right:6px;"></i> CSS Color & Gradient Studio (All Element Colors)...
                    </button>
                    <button type="button" class="styled-dropdown-footer-btn" onclick="TextBoxStylesSystem.pickCustomSolidFill(this); event.stopPropagation();">
                        <i class="fas fa-eye-dropper" style="color:var(--ui-theme-color); margin-right:6px;"></i> More Fill Colors... (Color Picker)
                    </button>
                    <button type="button" class="styled-dropdown-footer-btn" onclick="TextBoxStylesSystem.openFormatDialog(); event.stopPropagation();">
                        <i class="fas fa-sliders-h" style="color:var(--ui-theme-color); margin-right:6px;"></i> Advanced Fill & Gradients (Format Box)...
                    </button>
                </div>
            `;
            document.body.appendChild(fillMenu);
        }

        if (!document.getElementById('textbox-border-dropdown')) {
            const borderMenu = document.createElement('div');
            borderMenu.id = 'textbox-border-dropdown';
            borderMenu.className = 'dropdown-menu styled-textbox-menu';
            borderMenu.style.cssText = 'display:none; width:290px; padding:12px; z-index:100000; box-sizing:border-box;';

            borderMenu.innerHTML = `
                <div class="styled-dropdown-header" style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; padding-bottom:6px;">
                    <div style="font-weight:700; font-size:12px; display:flex; align-items:center; gap:6px; color:var(--ui-text);">
                        <i class="fas fa-border-style" style="color:var(--ui-theme-color);"></i> Box Outline
                    </div>
                    <button type="button" class="styled-opt-chip" onclick="TextBoxStylesSystem.applyBorderWidth(0); document.getElementById('textbox-border-dropdown').style.display='none'; event.stopPropagation();" title="Remove Border">
                        <i class="fas fa-ban" style="color:#ef4444; margin-right:4px;"></i> No Outline
                    </button>
                </div>

                <div class="styled-section-label">Outline Color</div>
                <div class="fill-palette-grid">
                    ${this.borderPalette.map(c => `
                        <div class="fill-color-chip" style="background:${c};" onclick="TextBoxStylesSystem.applyBorderColor('${c}'); document.getElementById('textbox-border-dropdown').style.display='none'; event.stopPropagation();" title="${c}"></div>
                    `).join('')}
                </div>

                <div class="styled-section-label">Border Weight</div>
                <div class="border-opt-grid">
                    <button type="button" class="border-opt-btn" onclick="TextBoxStylesSystem.applyBorderWidth(1); document.getElementById('textbox-border-dropdown').style.display='none'; event.stopPropagation();">1px</button>
                    <button type="button" class="border-opt-btn" onclick="TextBoxStylesSystem.applyBorderWidth(2); document.getElementById('textbox-border-dropdown').style.display='none'; event.stopPropagation();">2px</button>
                    <button type="button" class="border-opt-btn" onclick="TextBoxStylesSystem.applyBorderWidth(3); document.getElementById('textbox-border-dropdown').style.display='none'; event.stopPropagation();">3px</button>
                    <button type="button" class="border-opt-btn" onclick="TextBoxStylesSystem.applyBorderWidth(5); document.getElementById('textbox-border-dropdown').style.display='none'; event.stopPropagation();">5px</button>
                    <button type="button" class="border-opt-btn" onclick="TextBoxStylesSystem.applyBorderWidth(8); document.getElementById('textbox-border-dropdown').style.display='none'; event.stopPropagation();">8px</button>
                    <button type="button" class="border-opt-btn" onclick="TextBoxStylesSystem.applyBorderWidth(12); document.getElementById('textbox-border-dropdown').style.display='none'; event.stopPropagation();">12px</button>
                    <button type="button" class="border-opt-btn" onclick="TextBoxStylesSystem.applyBorderWidth(24); document.getElementById('textbox-border-dropdown').style.display='none'; event.stopPropagation();">24px</button>
                    <button type="button" class="border-opt-btn" onclick="TextBoxStylesSystem.applyBorderWidth(36); document.getElementById('textbox-border-dropdown').style.display='none'; event.stopPropagation();">36px</button>
                </div>

                <div class="styled-section-label">Border Style</div>
                <div class="border-opt-grid">
                    <button type="button" class="border-opt-btn" onclick="TextBoxStylesSystem.applyBorderStyle('solid'); document.getElementById('textbox-border-dropdown').style.display='none'; event.stopPropagation();">Solid</button>
                    <button type="button" class="border-opt-btn" onclick="TextBoxStylesSystem.applyBorderStyle('dashed'); document.getElementById('textbox-border-dropdown').style.display='none'; event.stopPropagation();">Dashed</button>
                    <button type="button" class="border-opt-btn" onclick="TextBoxStylesSystem.applyBorderStyle('dotted'); document.getElementById('textbox-border-dropdown').style.display='none'; event.stopPropagation();">Dotted</button>
                    <button type="button" class="border-opt-btn" onclick="TextBoxStylesSystem.applyBorderStyle('double'); document.getElementById('textbox-border-dropdown').style.display='none'; event.stopPropagation();">Double</button>
                </div>

                <div class="styled-section-label">Corner Radius</div>
                <div class="border-opt-grid">
                    <button type="button" class="border-opt-btn" onclick="TextBoxStylesSystem.applyBorderRadius(0); document.getElementById('textbox-border-dropdown').style.display='none'; event.stopPropagation();">Square (0)</button>
                    <button type="button" class="border-opt-btn" onclick="TextBoxStylesSystem.applyBorderRadius(6); document.getElementById('textbox-border-dropdown').style.display='none'; event.stopPropagation();">Rounded (6px)</button>
                    <button type="button" class="border-opt-btn" onclick="TextBoxStylesSystem.applyBorderRadius(12); document.getElementById('textbox-border-dropdown').style.display='none'; event.stopPropagation();">Card (12px)</button>
                    <button type="button" class="border-opt-btn" onclick="TextBoxStylesSystem.applyBorderRadius(999); document.getElementById('textbox-border-dropdown').style.display='none'; event.stopPropagation();">Pill</button>
                </div>

                <div class="styled-dropdown-footer" style="display:flex; flex-direction:column; gap:6px; padding-top:8px;">
                    <button type="button" class="styled-dropdown-footer-btn" onclick="if(window.TemplateCSSColorEngine) { document.getElementById('textbox-border-dropdown').style.display='none'; window.TemplateCSSColorEngine.openStudio(state.selectedEl); } event.stopPropagation();">
                        <i class="fas fa-swatchbook" style="color:var(--ui-theme-color); margin-right:6px;"></i> CSS Color & Gradient Studio (All Element Colors)...
                    </button>
                    <button type="button" class="styled-dropdown-footer-btn" onclick="TextBoxStylesSystem.pickCustomBorderColor(this); event.stopPropagation();">
                        <i class="fas fa-eye-dropper" style="color:var(--ui-theme-color); margin-right:6px;"></i> More Outline Colors... (Color Picker)
                    </button>
                    <button type="button" class="styled-dropdown-footer-btn" onclick="TextBoxStylesSystem.openFormatDialog(); event.stopPropagation();">
                        <i class="fas fa-sliders-h" style="color:var(--ui-theme-color); margin-right:6px;"></i> Advanced Borders & Corners (Format Box)...
                    </button>
                </div>
            `;
            document.body.appendChild(borderMenu);
        }
    },

    renderRibbonStrip: function() {
        const strip = document.getElementById('textbox-quick-styles-strip');
        if (!strip) return;
        strip.innerHTML = '';

        this.quickStyleIds.forEach(id => {
            const p = this.getPreset(id);
            if (!p) return;
            const btn = document.createElement('div');
            btn.className = 'styled-textbox-quick-swatch';
            btn.title = `Apply Style: ${p.name}`;
            btn.onclick = (e) => {
                e.stopPropagation();
                if (typeof state !== 'undefined' && state.selectedEl) {
                    this.applyStyle(state.selectedEl, p.id);
                }
            };

            // Mini visual representation
            btn.innerHTML = `
                <div class="swatch-mini-preview" style="${p.previewCSS || ''}">
                    <div style="width:70%; height:2px; background:currentColor; opacity:0.5; margin:1px 0;"></div>
                    <div style="width:90%; height:2px; background:currentColor; opacity:0.3; margin:1px 0;"></div>
                </div>
            `;
            strip.appendChild(btn);
        });
    },

    toggleMenu: function(btn, mode) {
        const menu = document.getElementById('styled-textbox-dropdown');
        if (!menu) return;

        const isCurrentlyOpen = menu.style.display === 'block' && menu.getAttribute('data-mode') === mode;
        document.querySelectorAll('.dropdown-menu').forEach(d => d.style.display = 'none');

        if (!isCurrentlyOpen) {
            menu.setAttribute('data-mode', mode);
            this.renderMenu(mode, 'all');
            menu.style.display = 'block';

            if (btn) {
                const r = btn.getBoundingClientRect();
                let left = r.left;
                if (left + menu.offsetWidth > window.innerWidth) {
                    left = Math.max(10, r.right - menu.offsetWidth);
                }
                menu.style.left = left + 'px';
                menu.style.top = (r.bottom + 4) + 'px';
            }
        }
    },

    currentSearchTerm: '',

    onSearchInput: function(val, mode, filterCat) {
        this.currentSearchTerm = val;
        this.renderMenu(mode, filterCat);
        const input = document.getElementById('styled-textbox-search');
        if (input) {
            input.focus();
            input.setSelectionRange(val.length, val.length);
        }
    },

    renderMenu: function(mode, filterCat = 'all') {
        const menu = document.getElementById('styled-textbox-dropdown');
        if (!menu) return;

        const isInsert = mode === 'insert';
        const titleText = isInsert ? 'Insert Styled Text Box' : 'Apply Text Box Style';
        const subText = isInsert ? 'Choose from 100 pre-styled templates to insert' : 'Select a style to apply to the selected text box';

        const categories = [
            { id: 'all', label: `All (${this.presets.length})` },
            { id: 'quotes', label: `Quotes (${this.presets.filter(p => p.cat === 'quotes').length})` },
            { id: 'cards', label: `Cards (${this.presets.filter(p => p.cat === 'cards').length})` },
            { id: 'metrics', label: `Badges & Stats (${this.presets.filter(p => p.cat === 'metrics').length})` },
            { id: 'borders', label: `Borders (${this.presets.filter(p => p.cat === 'borders').length})` }
        ];

        let filtered = filterCat === 'all' ? this.presets : this.presets.filter(p => p.cat === filterCat);
        const searchVal = (this.currentSearchTerm || '').trim().toLowerCase();
        if (searchVal) {
            filtered = filtered.filter(p => p.name.toLowerCase().includes(searchVal) || p.desc.toLowerCase().includes(searchVal) || p.id.toLowerCase().includes(searchVal));
        }

        let html = `
            <div class="styled-dropdown-header">
                <div style="display:flex; align-items:center; justify-content:space-between;">
                    <div style="display:flex; align-items:center; gap:8px;">
                        <i class="fas fa-swatchbook" style="color:var(--ui-theme-color); font-size:16px;"></i>
                        <div>
                            <div style="font-weight:700; font-size:13px; color:var(--ui-text);">${titleText}</div>
                            <div style="font-size:11px; color:var(--ui-text-muted, #64748b);">${subText}</div>
                        </div>
                    </div>
                    <span style="font-size:10px; font-weight:700; background:var(--ui-hover-bg, #f1f5f9); border:1px solid var(--ui-border, #e2e8f0); border-radius:10px; padding:2px 7px; color:var(--ui-theme-color);">100 Presets</span>
                </div>
                <div style="margin-top:6px;">
                    <input type="text" id="styled-textbox-search" placeholder="Search 100 styles (e.g. quote, dark, neon, gold, card)..." value="${this.currentSearchTerm || ''}" oninput="TextBoxStylesSystem.onSearchInput(this.value, '${mode}', '${filterCat}')" onclick="event.stopPropagation();" style="width:100%; box-sizing:border-box; padding:5px 8px; font-size:12px; border:1px solid var(--ui-border, #cbd5e1); border-radius:4px; background:var(--ui-panel-bg, #ffffff); color:var(--ui-text); outline:none;">
                </div>
            </div>

            <div class="styled-cat-pills">
                ${categories.map(c => `
                    <div class="styled-cat-pill ${c.id === filterCat ? 'active' : ''}" onclick="TextBoxStylesSystem.renderMenu('${mode}', '${c.id}'); event.stopPropagation();">
                        ${c.label}
                    </div>
                `).join('')}
            </div>

            <div class="styled-box-grid">
                ${filtered.length > 0 ? filtered.map(p => `
                    <div class="styled-box-card" onclick="TextBoxStylesSystem.${isInsert ? 'insertStyled' : 'applyStyle'}(${isInsert ? `'${p.id}'` : `state.selectedEl, '${p.id}'`}); if(!${isInsert}) document.getElementById('styled-textbox-dropdown').style.display='none'; event.stopPropagation();" title="${p.desc}">
                        <div class="styled-box-preview-box" style="${p.previewCSS || ''}">
                            <div style="width:100%; display:flex; flex-direction:column; align-items:center; gap:2px;">
                                <div style="width:65%; height:3px; background:currentColor; opacity:0.6; border-radius:1px;"></div>
                                <div style="width:85%; height:2px; background:currentColor; opacity:0.35; border-radius:1px;"></div>
                            </div>
                        </div>
                        <div class="styled-box-card-meta">
                            <span class="styled-box-name">${p.name}</span>
                        </div>
                    </div>
                `).join('') : `
                    <div style="grid-column: 1 / -1; text-align: center; padding: 24px 10px; color: var(--ui-text-muted, #64748b); font-size: 13px;">
                        <i class="fas fa-search" style="margin-bottom:6px; font-size:16px; opacity:0.5; display:block;"></i>
                        No styles matching "<b>${searchVal}</b>"
                    </div>
                `}
            </div>

            <div class="styled-dropdown-footer">
                ${!isInsert ? `
                    <button type="button" class="styled-dropdown-footer-btn" style="margin-bottom:6px;" onclick="TextBoxStylesSystem.openFormatDialog(); document.getElementById('styled-textbox-dropdown').style.display='none'; event.stopPropagation();">
                        <i class="fas fa-palette" style="color:var(--ui-theme-color); margin-right:6px;"></i> Customize Box Colors & Borders (Format Box...)
                    </button>
                    <button type="button" class="styled-dropdown-footer-btn" onclick="TextBoxStylesSystem.applyPlain(state.selectedEl); event.stopPropagation();">
                        <i class="fas fa-ban" style="color:#ef4444; margin-right:6px;"></i> Clear Box Styling (Revert to Plain)
                    </button>
                ` : `
                    <button type="button" class="styled-dropdown-footer-btn" onclick="addTextBox(); document.getElementById('styled-textbox-dropdown').style.display='none'; event.stopPropagation();">
                        <i class="fas fa-font" style="color:var(--ui-theme-color); margin-right:6px;"></i> Insert Standard Blank Text Box
                    </button>
                `}
            </div>
        `;

        menu.innerHTML = html;
    }
};

// Ensure dropdowns close when clicking outside
document.addEventListener('click', (e) => {
    const fillMenu = document.getElementById('textbox-fill-dropdown');
    if (fillMenu && fillMenu.style.display === 'block') {
        if (!fillMenu.contains(e.target) && !e.target.closest('#btn-textbox-fill')) {
            fillMenu.style.display = 'none';
        }
    }
    const borderMenu = document.getElementById('textbox-border-dropdown');
    if (borderMenu && borderMenu.style.display === 'block') {
        if (!borderMenu.contains(e.target) && !e.target.closest('#btn-textbox-border')) {
            borderMenu.style.display = 'none';
        }
    }
    const styleMenu = document.getElementById('styled-textbox-dropdown');
    if (styleMenu && styleMenu.style.display === 'block') {
        if (!styleMenu.contains(e.target) && !e.target.closest('#btn-styled-textbox') && !e.target.closest('[onclick*="TextBoxStylesSystem.toggleMenu"]')) {
            styleMenu.style.display = 'none';
        }
    }
});


