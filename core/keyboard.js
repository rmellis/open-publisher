// ==========================================
// KEYBOARD SHORTCUTS ENGINE
// ==========================================
document.addEventListener('keydown', (e) => {
        const activeEl = document.activeElement;
        const activeTag = activeEl ? activeEl.tagName : '';
        if (window.is3DViewActive) {
            if (e.key === 'Escape') {
                e.preventDefault();
                if (e.repeat) return;
                if (typeof window.exit3DView === 'function') window.exit3DView({ animate: true });
                else if (typeof window.toggle3DView === 'function') window.toggle3DView();
                return;
            }
            // Allow interactive 3D HUD controls (and external modal/ribbon form fields outside #paper) to receive native keys
            const in3dHud = !!(activeEl && activeEl.closest && activeEl.closest('#native-3d-overlay .op-3d-hud'));
            const isExternalFormField = (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') &&
                !(activeEl && activeEl.closest && activeEl.closest('#paper, #3d-paper-clone'));
            if (in3dHud || isExternalFormField) {
                return;
            }
            // Block any printable character, editing key, or canvas shortcut from mutating hidden #paper
            if (!e.ctrlKey && !e.metaKey && !e.altKey) {
                if (
                    (e.key && e.key.length === 1) ||
                    e.key === 'Delete' ||
                    e.key === 'Backspace' ||
                    e.key === 'Enter' ||
                    e.key === 'Tab' ||
                    e.key === 'F9' ||
                    (e.key && e.key.startsWith('Arrow'))
                ) {
                    e.preventDefault();
                }
            } else if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key) {
                const lk = e.key.toLowerCase();
                if (['z', 'y', 'x', 'c', 'v', 'd', 'b', 'i', 'u', 'g'].includes(lk)) {
                    e.preventDefault();
                }
            }
            return;
        }
        const inFindReplace = !!(activeEl && activeEl.closest && activeEl.closest('#op-find-replace-panel'));
        const isOtherFormField = (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') && !inFindReplace;

        // Find (Ctrl+F / Cmd+F) & Find and Replace (Ctrl+H / Cmd+H / Cmd+Alt+F)
        if (!isOtherFormField && (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key) {
            const lk = e.key.toLowerCase();
            const dashEl = document.getElementById('dashboard-overlay');
            const isDashOpen = !!(dashEl && (document.body.classList.contains('dashboard-open') || (dashEl.style.display && dashEl.style.display !== 'none')));
            if (!isDashOpen) {
                if (!e.altKey && lk === 'f') {
                    e.preventDefault();
                    if (typeof window.showFindReplaceModal === 'function') {
                        window.showFindReplaceModal('find');
                    }
                    return;
                }
                if ((!e.altKey && lk === 'h') || (e.metaKey && e.altKey && lk === 'f')) {
                    e.preventDefault();
                    if (typeof window.showFindReplaceModal === 'function') {
                        window.showFindReplaceModal('replace');
                    }
                    return;
                }
            }
        }
        if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
            return;
        }
        if (typeof state !== 'undefined' && state.viewMode === 'multipage') {
            if (e.key === 'Enter') {
                e.preventDefault();
                if (typeof window.openPageInSingleMode === 'function') {
                    window.openPageInSingleMode(state.currentPageIndex || 0);
                }
                return;
            }
            if (e.key === 'Escape') {
                e.preventDefault();
                if (typeof window.setViewMode === 'function') {
                    window.setViewMode('single');
                }
                return;
            }
            if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                e.preventDefault();
                const prev = Math.max(0, (state.currentPageIndex || 0) - 1);
                if (typeof window.selectMultiPageSlot === 'function') window.selectMultiPageSlot(prev);
                return;
            }
            if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                e.preventDefault();
                const next = Math.min((state.pages ? state.pages.length - 1 : 0), (state.currentPageIndex || 0) + 1);
                if (typeof window.selectMultiPageSlot === 'function') window.selectMultiPageSlot(next);
                return;
            }
        }

        if (e.key === 'Tab' && document.activeElement && document.activeElement.isContentEditable) {
            e.preventDefault();
            if (window.handleTabKey) window.handleTabKey(e);
            return;
        }

        // Key Shortcuts
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'z' || e.key === 'Z')) {
            if (window.isDrawingModeActive && window.isDrawingModeActive()) return;
            e.preventDefault();
            undo();
            return;
        }
        if ((e.ctrlKey || e.metaKey) && (((e.key === 'y' || e.key === 'Y') && !e.shiftKey) || ((e.key === 'z' || e.key === 'Z') && e.shiftKey))) {
            if (window.isDrawingModeActive && window.isDrawingModeActive()) return;
            e.preventDefault();
            redo();
            return;
        }
        // Toggle Boundaries
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'o' || e.key === 'O')) {
            e.preventDefault();
            const paper = document.getElementById('paper');
            if (paper) paper.classList.toggle('show-boundaries');
            return;
        }
        // Quick Zoom
        if (e.key === 'F9') {
            e.preventDefault();
            if (state.zoom !== 1.0) {
                state._lastZoomLevel = state.zoom;
                setZoom(1.0);
            } else if (state._lastZoomLevel && state._lastZoomLevel !== 1.0) {
                setZoom(state._lastZoomLevel);
            }
            return;
        }
        // Whole Page View
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'l' || e.key === 'L')) {
            e.preventDefault();
            if (typeof fitToPage === 'function') fitToPage();
            return;
        }
        // Group / Ungroup Toggle (Ctrl+Shift+G or Cmd+Shift+G)
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && (e.key === 'g' || e.key === 'G')) {
            if (!isTextEditing()) {
                e.preventDefault();
                if (typeof window.toggleGroup === 'function') window.toggleGroup();
                return;
            }
        }
        // Ungroup (Ctrl+Shift+U or Cmd+Shift+U)
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && (e.key === 'u' || e.key === 'U')) {
            if (!isTextEditing()) {
                e.preventDefault();
                if (typeof window.ungroupSelected === 'function') window.ungroupSelected();
                return;
            }
        }
        // Cut
        if ((e.ctrlKey || e.metaKey) && (e.key === 'x' || e.key === 'X')) {
            const sel = window.getSelection();
            const hasTextSel = sel && sel.rangeCount > 0 && !sel.isCollapsed;
            // Let the browser dispatch a native cut event (with live synchronous clipboardData)
            // when the user is actively editing text with a non-collapsed text selection.
            if ((state.selectedEl || (state.multiSelected && state.multiSelected.length > 0)) && !(isTextEditing() && hasTextSel)) {
                e.preventDefault();
                if (typeof window.cutEl === 'function') window.cutEl();
                else if (typeof cutEl === 'function') cutEl();
                return;
            }
        }
        // Copy
        if ((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'C')) {
            if (e._opCopyHandled) return;
            const sel = window.getSelection();
            const hasTextSel = sel && sel.rangeCount > 0 && !sel.isCollapsed;
            // Only block element copy if the user is actively editing text AND has text highlighted.
            // If they are in text-editing mode (black border) but nothing is highlighted,
            // copy the whole element instead.
            if (state.selectedEl && !(isTextEditing() && hasTextSel)) {
                 e.preventDefault();
                 copyEl();
            }
        }
        // Paste
        if ((e.ctrlKey || e.metaKey) && (e.key === 'v' || e.key === 'V')) {
            let textEditing = isTextEditing();
            
            // If they are not actively editing, but have a text element selected and want to paste text into it
            if (e.shiftKey && !textEditing && typeof state !== 'undefined' && state.selectedEl) {
                const innerText = state.selectedEl.querySelector('[contenteditable="true"]') || state.selectedEl.querySelector('.text-content');
                if (innerText) {
                    innerText.focus();
                    textEditing = true;
                }
            }

            if (e.shiftKey && textEditing) {
                // Set a flag to intercept the native paste event that will follow
                window._isShiftPasting = true;
                setTimeout(() => window._isShiftPasting = false, 100);
                // Do NOT preventDefault, allow the native paste event to trigger!
            } else if (!e.shiftKey && !textEditing) {
                // Native paste event in legacy-fixes.js now cleanly handles Ctrl+V for both internal vector elements and external images.
            }
        }
        
        // Bold (Ctrl+B), Italic (Ctrl+I), Underline (Ctrl+U)
        if ((e.ctrlKey || e.metaKey) && (e.key === 'b' || e.key === 'B') && isTextEditing()) {
            e.preventDefault();
            document.execCommand('bold');
            if (typeof window.syncFormatButtonHighlights === 'function') window.syncFormatButtonHighlights();
            pushHistory();
            return;
        }
        if ((e.ctrlKey || e.metaKey) && (e.key === 'i' || e.key === 'I') && isTextEditing()) {
            e.preventDefault();
            document.execCommand('italic');
            if (typeof window.syncFormatButtonHighlights === 'function') window.syncFormatButtonHighlights();
            pushHistory();
            return;
        }
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'u' || e.key === 'U') && isTextEditing()) {
            e.preventDefault();
            document.execCommand('underline');
            if (typeof window.syncFormatButtonHighlights === 'function') window.syncFormatButtonHighlights();
            pushHistory();
            return;
        }

        // Strikethrough (Alt+Shift+5 or Ctrl+Shift+X)
        if (((e.altKey && e.shiftKey && (e.key === '5' || e.code === 'Digit5')) || ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'x' || e.key === 'X'))) && isTextEditing()) {
            e.preventDefault();
            document.execCommand('strikeThrough');
            if (typeof window.syncFormatButtonHighlights === 'function') window.syncFormatButtonHighlights();
            pushHistory();
            return;
        }

        // Quick Tool & Command Search (Ctrl+K / Cmd+K) - strictly without Shift so Ctrl+Shift+K Small Caps stays untouched
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'k' || e.key === 'K')) {
            if (window.OPSpotlightSearch && typeof window.OPSpotlightSearch.toggle === 'function') {
                e.preventDefault();
                window.OPSpotlightSearch.toggle();
                return;
            }
        }

        // Small Caps (Ctrl+Shift+K)
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'k' || e.key === 'K') && isTextEditing()) {
            e.preventDefault();
            const selection = window.getSelection();
            if (selection.rangeCount > 0 && !selection.isCollapsed) {
                const range = selection.getRangeAt(0);
                let parent = selection.anchorNode;
                if (parent.nodeType === 3) parent = parent.parentNode;
                
                const div = document.createElement('div');
                div.appendChild(range.cloneContents());
                let html = div.innerHTML;
                
                if (window.getComputedStyle(parent).fontVariant === 'small-caps') {
                    document.execCommand('insertHTML', false, '<span style="font-variant: normal;">' + html + '</span>');
                } else {
                    document.execCommand('insertHTML', false, '<span style="font-variant: small-caps;">' + html + '</span>');
                }
                pushHistory();
            }
            return;
        }

        // Superscript (Ctrl+Shift++)
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === '+' || e.key === '=')) {
            if (isTextEditing()) {
                e.preventDefault();
                document.execCommand('superscript');
                pushHistory();
            }
            return;
        }

        // Subscript (Ctrl+=)
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key === '=') {
            if (isTextEditing()) {
                e.preventDefault();
                document.execCommand('subscript');
                pushHistory();
            }
            return;
        }
        
        // Change Case (Shift+F3)
        if (!e.ctrlKey && !e.metaKey && e.shiftKey && e.key === 'F3') {
            if (isTextEditing()) {
                e.preventDefault();
                if(typeof ContextMenuActions !== 'undefined' && ContextMenuActions.changeCase) {
                    ContextMenuActions.changeCase();
                }
            }
            return;
        }

        // Font Size Nudge (Ctrl+Shift+> to increase, Ctrl+Shift+< to decrease)
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === '>' || e.key === '.' || e.key === '<' || e.key === ',')) {
            if (isTextEditing()) {
                e.preventDefault();
                const increase = (e.key === '>' || e.key === '.');
                let currentSize = 12;
                let refRange = null;
                const liveSel = window.getSelection();
                const liveRange = (liveSel && liveSel.rangeCount > 0) ? liveSel.getRangeAt(0) : null;
                const isRangeUsable = (r) => {
                    if (!r) return false;
                    const sc = r.startContainer;
                    const ec = r.endContainer;
                    if (!sc || !ec || !sc.isConnected || !ec.isConnected) return false;
                    const se = sc.nodeType === 3 ? sc.parentNode : sc;
                    const ee = ec.nodeType === 3 ? ec.parentNode : ec;
                    return !!(se && ee && state.selectedEl.contains(se) && state.selectedEl.contains(ee));
                };
                if (isRangeUsable(liveRange) && !liveRange.collapsed) {
                    refRange = liveRange;
                } else if (isRangeUsable(state.lastRange) && !state.lastRange.collapsed) {
                    refRange = state.lastRange;
                } else if (isRangeUsable(liveRange)) {
                    refRange = liveRange;
                } else if (isRangeUsable(state.lastRange)) {
                    refRange = state.lastRange;
                }
                if (refRange) {
                    let node = refRange.startContainer;
                    if (node.nodeType === 3) {
                        node = node.parentNode;
                    } else {
                        const offset = refRange.startOffset;
                        if (node.childNodes.length > offset) {
                            let child = node.childNodes[offset];
                            if (child.nodeType === 3) child = child.parentNode;
                            if (child && child.nodeType === 1) node = child;
                        }
                    }
                    if (node && node.nodeType === 1) {
                        currentSize = parseInt(window.getComputedStyle(node).fontSize) || 12;
                    }
                } else {
                    const ed = state.selectedEl.querySelector('[contenteditable="true"]');
                    if (ed) currentSize = parseInt(window.getComputedStyle(ed).fontSize) || 12;
                }
                const newSize = increase ? currentSize + 1 : Math.max(1, currentSize - 1);
                setTrueFontSize(newSize + 'px');
                
                const floatLabel = document.getElementById('float-size-label');
                if (floatLabel) floatLabel.innerText = newSize;
            }
            return;
        }

        // Clear Formatting (Ctrl+Space)
        if ((e.ctrlKey || e.metaKey) && e.key === ' ') {
            if (isTextEditing()) {
                e.preventDefault();
                document.execCommand('removeFormat');
                // Reset to default font and size
                document.execCommand('fontName', false, 'Segoe UI');
                document.execCommand('fontSize', false, '3'); // size 3 = ~12px
                pushHistory();
            }
            return;
        }
        
        // Lock Guides (Ctrl+Alt+;)
        if ((e.ctrlKey || e.metaKey) && e.altKey && e.key === ';') {
            e.preventDefault();
            toggleLockGuides();
            return;
        }

        // Duplicate Selected Text Box / Element (Ctrl+D or Cmd+D)
        // CRITICAL: Strictly check !e.shiftKey and !e.altKey to avoid intercepting Ctrl+Shift+D (which is reserved for the Desktop App Debug HUD)
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'd' || e.key === 'D')) {
            if (typeof state !== 'undefined' && (state.selectedEl || (state.multiSelected && state.multiSelected.length > 0))) {
                e.preventDefault();
                if (typeof window.duplicateSelected === 'function') {
                    window.duplicateSelected();
                } else if (typeof duplicateSelected === 'function') {
                    duplicateSelected();
                }
                return;
            }
        }

        // Only delete if not editing text (supports Delete and Mac Backspace)
        if ((e.key === 'Delete' || e.key === 'Backspace') && !isTextEditing()) {
            if (typeof state !== 'undefined' && state.selectedEl && (state.selectedEl.getAttribute('data-hf-locked') === 'true' || state.selectedEl.classList.contains('op-hf-box'))) {
                return;
            }
            e.preventDefault();
            deleteSelected();
        }
        if(e.key === 'Escape') {
            if (window.TextWrapEngine && typeof window.TextWrapEngine.isEditingWrapPoints === 'function' && window.TextWrapEngine.isEditingWrapPoints()) {
                e.preventDefault();
                window.TextWrapEngine.exitWrapPointsEdit(false);
                return;
            }
            if (window.ShapeDrawMode && typeof window.ShapeDrawMode.isActive === 'function' && window.ShapeDrawMode.isActive()) {
                e.preventDefault();
                window.ShapeDrawMode.cancel();
                return;
            }
            if (window.isLinkingTextBox && typeof window.cancelTextBoxLinking === 'function') {
                window.cancelTextBoxLinking();
                return;
            }
            deselect();
        } 
    });


// ==========================================
// TAB INDENTATION OVERRIDE
// ==========================================

window.handleTabKey = function(e) {
    if (!window._activeIndentBlock) {
        document.execCommand('insertHTML', false, '&nbsp;&nbsp;&nbsp;&nbsp;');
        return;
    }
    const block = window._activeIndentBlock;
    
    const rawTabs = block.getAttribute('data-tabs');
    let tabs = rawTabs ? JSON.parse(rawTabs) : [];
    if (tabs.length === 0) {
        document.execCommand('insertHTML', false, '&nbsp;&nbsp;&nbsp;&nbsp;');
        return;
    }
    
    if (!block.classList.contains('op-tab-container')) {
        const html = block.innerHTML;
        block.innerHTML = '';
        block.classList.add('op-tab-container');
        const span = document.createElement('span');
        span.className = 'op-tab-block op-tab-block-left';
        if (!html || html.trim() === '') span.innerHTML = '&#8203;'; else span.innerHTML = html;
        block.appendChild(span);
        
        const sel = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(span);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
    }
    
    const sel = window.getSelection();
    if (sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    
    let currentSpan = range.commonAncestorContainer;
    while (currentSpan && currentSpan.nodeType !== 1) currentSpan = currentSpan.parentNode;
    while (currentSpan && !currentSpan.classList?.contains('op-tab-block')) {
        if (currentSpan === block || !currentSpan.parentNode) break;
        currentSpan = currentSpan.parentNode;
    }
    
    if (!currentSpan || !currentSpan.classList?.contains('op-tab-block')) {
        currentSpan = block.querySelector('.op-tab-block') || block.lastElementChild;
    }
    
    if (!currentSpan) return;
    
    const existingSpacers = block.querySelectorAll('.op-tab-spacer').length;
    const tabDef = tabs[Math.min(existingSpacers, tabs.length - 1)];
    
    const spacer = document.createElement('span');
    spacer.className = 'op-tab-spacer';
    spacer.contentEditable = 'false';
    if (tabDef.leader !== 'none') spacer.classList.add(`op-tab-leader-${tabDef.leader}`);
    
    const newTextSpan = document.createElement('span');
    newTextSpan.className = `op-tab-block op-tab-block-${tabDef.align === 'decimal' ? 'right' : tabDef.align}`;

    try {
        const extractRange = document.createRange();
        extractRange.setStart(range.endContainer, range.endOffset);
        extractRange.setEndAfter(currentSpan.lastChild || currentSpan);
        const extractedContent = extractRange.extractContents();
        if (extractedContent.textContent.length > 0) {
            newTextSpan.appendChild(extractedContent);
        } else {
            newTextSpan.innerHTML = '&#8203;';
        }
    } catch (err) {
        newTextSpan.innerHTML = '&#8203;';
    }
    
    block.insertBefore(spacer, currentSpan.nextSibling);
    block.insertBefore(newTextSpan, spacer.nextSibling);
    
    const newRange = document.createRange();
    newRange.selectNodeContents(newTextSpan);
    newRange.collapse(true);
    sel.removeAllRanges();
    sel.addRange(newRange);
    
    pushHistory();
};