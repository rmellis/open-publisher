function isGroupableElement(el) {
    if (!el || el.nodeType !== 1) return false;
    if (!el.classList || !el.classList.contains('pub-element')) return false;
    const paperEl = (typeof document !== 'undefined') ? document.getElementById('paper') : null;
    if (!paperEl || !paperEl.contains(el)) return false;
    if (el.classList.contains('master-page-element') ||
        el.classList.contains('ignore-selection') ||
        el.classList.contains('op-hf-box') ||
        el.classList.contains('cloaked') ||
        el.classList.contains('native-blueprint-border')) {
        return false;
    }
    if (el.id === 'native-blueprint-border' || el.id === 'native-border-art-border') return false;
    if ((el.dataset && el.dataset.cloaked === 'true') ||
        el.getAttribute('data-is-border') === 'true' ||
        el.getAttribute('data-is-theme') === 'true' ||
        el.getAttribute('data-spread-chrome') === 'true' ||
        el.getAttribute('data-hf-locked') === 'true') {
        return false;
    }
    if (el.style && el.style.display === 'none') return false;
    return true;
}

function getGroupMembers(groupId) {
    if (!groupId || typeof document === 'undefined') return [];
    const paperEl = document.getElementById('paper');
    if (!paperEl) return [];
    return Array.from(paperEl.querySelectorAll('.pub-element')).filter(el => {
        return isGroupableElement(el) && el.getAttribute('data-group-id') === groupId;
    });
}

function expandElementsWithGroups(els) {
    const paperEl = (typeof document !== 'undefined') ? document.getElementById('paper') : null;
    if (!paperEl || !Array.isArray(els) || els.length === 0) return [];
    const included = new Set();
    els.forEach(el => {
        if (!isGroupableElement(el)) return;
        const gid = el.getAttribute('data-group-id');
        if (gid) {
            const members = getGroupMembers(gid);
            if (members.length >= 2) {
                members.forEach(m => included.add(m));
            } else {
                included.add(el);
            }
        } else {
            included.add(el);
        }
    });
    return Array.from(paperEl.querySelectorAll('.pub-element')).filter(el => included.has(el));
}

function getActiveSelectionElements(els) {
    if (Array.isArray(els)) return els;
    if (typeof state === 'undefined' || !state) return [];
    if (Array.isArray(state.multiSelected) && state.multiSelected.length > 0) {
        return state.multiSelected;
    }
    if (state.selectedEl) return [state.selectedEl];
    return [];
}

function getSelectionGroupState(els) {
    const raw = getActiveSelectionElements(els);
    const seen = new Set();
    const groupable = [];
    raw.forEach(el => {
        if (!seen.has(el) && isGroupableElement(el)) {
            seen.add(el);
            groupable.push(el);
        }
    });
    const gidSet = new Set();
    groupable.forEach(el => {
        const gid = el.getAttribute('data-group-id');
        if (gid) gidSet.add(gid);
    });
    const groupIds = Array.from(gidSet);
    const isSingleGroup = (
        groupIds.length === 1 &&
        groupable.length >= 2 &&
        groupable.every(el => el.getAttribute('data-group-id') === groupIds[0]) &&
        getGroupMembers(groupIds[0]).length === groupable.length
    );
    const canUngroup = groupIds.length > 0;
    const canGroup = groupable.length >= 2 && !isSingleGroup;
    return { canGroup, canUngroup, isSingleGroup, groupIds, groupable };
}

function cleanupOrphanGroups(targetGroupIds) {
    if (typeof document === 'undefined') return false;
    const paperEl = document.getElementById('paper');
    if (!paperEl) return false;
    const targetSet = Array.isArray(targetGroupIds) && targetGroupIds.length > 0
        ? new Set(targetGroupIds.filter(Boolean))
        : null;
    const buckets = new Map();
    paperEl.querySelectorAll('.pub-element').forEach(el => {
        if (!isGroupableElement(el)) return;
        const gid = el.getAttribute('data-group-id');
        if (!gid) return;
        if (targetSet && !targetSet.has(gid)) return;
        if (!buckets.has(gid)) buckets.set(gid, []);
        buckets.get(gid).push(el);
    });
    let cleaned = false;
    buckets.forEach(members => {
        if (members.length < 2) {
            members.forEach(el => {
                el.removeAttribute('data-group-id');
                cleaned = true;
            });
        }
    });
    return cleaned;
}

function syncGroupRibbonButtons() {
    if (typeof document === 'undefined') return;
    const gs = getSelectionGroupState();
    const showUngroup = !!(gs.isSingleGroup || (gs.canUngroup && !gs.canGroup));
    const buttons = document.querySelectorAll('#op-global-group-tab-btn, #ribbon-home-group-btn, .op-group-toggle-btn, .tool-btn[onclick*="toggleGroup"]');
    buttons.forEach(btn => {
        if (!btn) return;
        const iconClass = showUngroup ? 'fas fa-object-ungroup' : 'fas fa-object-group';
        const label = showUngroup ? 'Ungroup' : 'Group';
        const title = 'Group Selected Objects (Ctrl+Shift+G)';
        const activeTitle = showUngroup ? 'Ungroup Selected Objects (Ctrl+Shift+G)' : title;
        const hasAccentColor = !!(btn.closest('.ribbon-context-toolbar') || btn.closest('#ribbon-table-design') || btn.closest('#ribbon-table-layout'));
        const iconStyle = hasAccentColor ? ' style="color:var(--ui-theme-color)"' : '';
        btn.innerHTML = `<i class="${iconClass}"${iconStyle}></i>${label}`;
        btn.title = activeTitle;
        btn.setAttribute('aria-label', activeTitle);
        btn.classList.toggle('active-tool', showUngroup);
    });
}

function selectGroupMembers(members) {
    const valid = [];
    const seen = new Set();
    (Array.isArray(members) ? members : []).forEach(el => {
        if (!seen.has(el) && isGroupableElement(el)) {
            seen.add(el);
            valid.push(el);
        }
    });
    if (valid.length === 0) {
        if (typeof window.deselect === 'function') window.deselect();
        return;
    }
    if (valid.length === 1) {
        if (typeof window.selectElement === 'function') {
            window.selectElement(valid[0], { allowGroupSubselect: true });
        }
        return;
    }
    if (typeof window.deselect === 'function') {
        window._isTransitioningSelection = true;
        try {
            window.deselect();
        } finally {
            window._isTransitioningSelection = false;
        }
    }
    state.selectedEl = null;
    state.multiSelected = valid;
    valid.forEach(el => el.classList.add('selected'));

    const gs = getSelectionGroupState(valid);
    const status = document.getElementById('status-msg');
    if (status) {
        status.innerText = gs.isSingleGroup
            ? `Group Selected (${valid.length} elements)`
            : `${valid.length} Elements Selected`;
    }
    const ft = (typeof floatToolbar !== 'undefined' ? floatToolbar : null) || document.getElementById('float-toolbar');
    if (ft) ft.style.display = 'none';
    const waFt = document.getElementById('wa-float-toolbar');
    if (waFt) waFt.style.display = 'none';
    if (window.ProgressBarEngine && typeof window.ProgressBarEngine.hideToolbar === 'function') {
        window.ProgressBarEngine.hideToolbar();
    }
    if (typeof window.syncShadowPaneForSelection === 'function') {
        window.syncShadowPaneForSelection(null);
    }
    if (typeof window.updateSelectionObserver === 'function') {
        window.updateSelectionObserver();
    } else if (typeof window.renderSelectionOverlays === 'function') {
        window.renderSelectionOverlays();
    }
    if (typeof window.refreshSelectionPane === 'function') {
        window.refreshSelectionPane();
    }
    syncGroupRibbonButtons();
}

function generateUniqueGroupId() {
    return `grp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function groupSelected() {
    const raw = getActiveSelectionElements();
    const merged = expandElementsWithGroups(raw);
    if (merged.length < 2) {
        if (typeof window.showToast === 'function') {
            window.showToast('Select 2 or more elements to group.');
        }
        return false;
    }
    const gs = getSelectionGroupState(merged);
    if (gs.isSingleGroup) {
        selectGroupMembers(merged);
        return false;
    }
    const newGroupId = generateUniqueGroupId();
    merged.forEach(el => el.setAttribute('data-group-id', newGroupId));
    cleanupOrphanGroups();
    selectGroupMembers(merged);
    if (typeof updateThumbnails === 'function') updateThumbnails();
    if (typeof pushHistory === 'function') pushHistory(true);
    if (typeof window.refreshSelectionPane === 'function') window.refreshSelectionPane();
    syncGroupRibbonButtons();
    return true;
}

function ungroupSelected() {
    const paperEl = (typeof document !== 'undefined') ? document.getElementById('paper') : null;
    if (!paperEl) return false;
    const raw = getActiveSelectionElements();
    const selectedGroupable = [];
    const seen = new Set();
    raw.forEach(el => {
        if (!seen.has(el) && isGroupableElement(el)) {
            seen.add(el);
            selectedGroupable.push(el);
        }
    });
    const gidSet = new Set();
    selectedGroupable.forEach(el => {
        const gid = el.getAttribute('data-group-id');
        if (gid) gidSet.add(gid);
    });
    if (gidSet.size === 0) return false;

    const resultSet = new Set(selectedGroupable);
    paperEl.querySelectorAll('.pub-element').forEach(el => {
        if (!isGroupableElement(el)) return;
        const gid = el.getAttribute('data-group-id');
        if (gid && gidSet.has(gid)) {
            el.removeAttribute('data-group-id');
            resultSet.add(el);
        }
    });
    const finalSelection = Array.from(paperEl.querySelectorAll('.pub-element')).filter(el => resultSet.has(el));
    if (finalSelection.length === 1) {
        if (typeof window.selectElement === 'function') {
            window.selectElement(finalSelection[0], { allowGroupSubselect: true });
        }
    } else if (finalSelection.length > 1) {
        selectGroupMembers(finalSelection);
    } else if (typeof window.deselect === 'function') {
        window.deselect();
    }
    if (typeof updateThumbnails === 'function') updateThumbnails();
    if (typeof pushHistory === 'function') pushHistory(true);
    if (typeof window.refreshSelectionPane === 'function') window.refreshSelectionPane();
    syncGroupRibbonButtons();
    return true;
}

function toggleGroup() {
    const gs = getSelectionGroupState();
    if (gs.isSingleGroup) {
        return ungroupSelected();
    }
    if (gs.canGroup) {
        return groupSelected();
    }
    if (gs.canUngroup) {
        return ungroupSelected();
    }
    if (typeof window.showToast === 'function') {
        window.showToast('Select 2 or more elements to group.');
    }
    return false;
}

// ==========================================
// CORE SELECTION MANAGEMENT
// ==========================================

function deselect() {
    if (typeof window !== 'undefined' && window.TextSelectionKeeper && typeof window.TextSelectionKeeper.clear === 'function') {
        window.TextSelectionKeeper.clear();
    }
    if (!window._preservingTextLinkOnPageSwitch && window.isLinkingTextBox && typeof window.cancelTextBoxLinking === 'function') {
        window.cancelTextBoxLinking();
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

    if(state.cropMode && typeof toggleCrop === 'function') toggleCrop(); 
    if(state.shapeEditMode && typeof window.exitShapeEditMode === 'function') window.exitShapeEditMode();
    if(window.TextWrapEngine && typeof window.TextWrapEngine.isEditingWrapPoints === 'function' && window.TextWrapEngine.isEditingWrapPoints()) window.TextWrapEngine.exitWrapPointsEdit(true);
    if(state.multiSelected) { state.multiSelected.forEach(el => el.classList.remove('selected')); state.multiSelected = []; }
    if(state.selectedEl) {
        state.selectedEl.classList.remove('selected');
        const wa = state.selectedEl.querySelector('.wa-text');
        if(wa) { wa.classList.remove('editing'); wa.setAttribute('contenteditable', 'false'); if(typeof syncWordArt === 'function') syncWordArt(state.selectedEl); }
    }
    document.querySelectorAll('.op-selected-cell').forEach(c => c.classList.remove('op-selected-cell'));
    window._tableSelectedCells = [];
    window._tableSelectionStartCell = null;
    state.selectedEl = null;
    if (typeof window.syncFormatButtonHighlights === 'function') window.syncFormatButtonHighlights(null);
    if (window._isTransitioningSelection) return;
    document.getElementById('status-msg').innerText = "Ready";
    { floatToolbar.style.display = 'none'; const _wa = document.getElementById('wa-float-toolbar'); if(_wa) _wa.style.display = 'none'; }
    if (window.ProgressBarEngine && typeof window.ProgressBarEngine.hideToolbar === 'function') window.ProgressBarEngine.hideToolbar();
    if (typeof window.syncShadowPaneForSelection === 'function') window.syncShadowPaneForSelection(null);
    if (window.updateIndentMarkersPosition) window.updateIndentMarkersPosition();
    if (typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
    if (typeof syncGroupRibbonButtons === 'function') syncGroupRibbonButtons();
    if (window.TextWrapEngine && typeof window.TextWrapEngine.syncRibbonUI === 'function') window.TextWrapEngine.syncRibbonUI(null);
}

function executeDeleteElements(elsToRemove) {
    if (!elsToRemove || elsToRemove.length === 0) return;
    if (typeof window.handleLinkedBoxesRemoved === 'function') {
        window.handleLinkedBoxesRemoved(elsToRemove);
    }
    elsToRemove.forEach(el => {
        if (el && el.remove) el.remove();
    });
    if (window.AutoShapes && typeof window.AutoShapes.updateConnectedConnectors === 'function') {
        window.AutoShapes.updateConnectedConnectors(null);
    }
    cleanupOrphanGroups();
    if (state.multiSelected && state.multiSelected.length > 0) {
        state.multiSelected = [];
    }
    if (state.selectedEl && elsToRemove.includes(state.selectedEl)) {
        state.selectedEl = null;
    }
    if (window.TextWrapEngine && typeof window.TextWrapEngine.scheduleRefresh === 'function') {
        window.TextWrapEngine.scheduleRefresh(document.getElementById('paper'), { immediate: true });
        if (typeof window.TextWrapEngine.syncRibbonUI === 'function') window.TextWrapEngine.syncRibbonUI(state.selectedEl);
    }
    if (typeof updateThumbnails === 'function') updateThumbnails();
    if (typeof pushHistory === 'function') pushHistory(true);
    {
        const ft = (typeof floatToolbar !== 'undefined' ? floatToolbar : null) || document.getElementById('float-toolbar');
        if (ft) ft.style.display = 'none';
        const _wa = document.getElementById('wa-float-toolbar');
        if (_wa) _wa.style.display = 'none';
    }
    const status = document.getElementById('status-msg');
    if (status) status.innerText = 'Ready';
    if (window.ProgressBarEngine && typeof window.ProgressBarEngine.hideToolbar === 'function') window.ProgressBarEngine.hideToolbar();
    if (typeof window.syncShadowPaneForSelection === 'function') window.syncShadowPaneForSelection(state.selectedEl);
    if (!state.selectedEl && (!state.multiSelected || state.multiSelected.length === 0)) {
        window._lastRibbonSelectedEl = null;
        window._userManualTabForEl = null;
        window._userManualTabId = null;
        if (window.ContextRibbonSystem && typeof window.ContextRibbonSystem.hideAllTabs === 'function') {
            window.ContextRibbonSystem.hideAllTabs(true);
        }
    }
    if (typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
    if (typeof syncGroupRibbonButtons === 'function') syncGroupRibbonButtons();
    if (window.TextWrapEngine && typeof window.TextWrapEngine.syncRibbonUI === 'function') window.TextWrapEngine.syncRibbonUI(null);
}

function showLinkedTextBoxDeleteModal(elsToRemove, chainInfo) {
    const count = (chainInfo && chainInfo.totalLinkedCount) || 2;
    const pages = (chainInfo && chainInfo.pageNumbers) || [];
    const spansMultiplePages = pages.length > 1;
    const pageListText = spansMultiplePages ? ` across Pages ${pages.join(', ')}` : '';
    const isMulti = elsToRemove.length > 1;
    const singleLabel = isMulti ? 'Delete Selected Boxes' : 'Delete Selected Text Box';
    const allLabel = `Delete All Linked (${count})`;

    const bodyHtml = `
        <div style="display:flex; flex-direction:column; gap:12px; min-width:340px; max-width:440px;">
            <div style="display:flex; align-items:flex-start; gap:12px; padding:12px; border-radius:8px; background: #f8fafc; border: 1px solid #e2e8f0;">
                <div style="width:36px; height:36px; border-radius:8px; background:var(--ui-theme-color, #007670); color:#fff; display:flex; align-items:center; justify-content:center; flex-shrink:0; font-size:16px;">
                    <i class="fas fa-link"></i>
                </div>
                <div style="font-size:13px; line-height:1.45; color: #1e293b;">
                    <div style="font-weight:700; margin-bottom:4px;">This text box is part of a linked text flow chain.</div>
                    <div style="color: #64748b;">
                        This chain currently links <strong>${count} text boxes</strong>${pageListText}. Choose whether to remove only the selected box or the entire linked chain:
                    </div>
                </div>
            </div>
            <ul style="margin:0; padding-left:18px; font-size:12.5px; line-height:1.55; color: #334155;">
                <li><strong>${singleLabel}:</strong> Removes only the selection and reflows its story into the remaining linked boxes.</li>
                <li><strong>${allLabel}:</strong> Deletes all ${count} connected text boxes in this chain${spansMultiplePages ? ' (including linked boxes on other pages)' : ''}.</li>
                <li><strong>Leave Them Alone:</strong> Keeps all text boxes and links unchanged.</li>
            </ul>
        </div>
    `;

    DialogSystem.show('Delete Linked Text Box', bodyHtml, null, true);

    const dialogBox = document.getElementById('custom-dialog-box');
    const footer = dialogBox ? dialogBox.querySelector('.custom-dialog-footer') : null;
    if (!footer) return;

    footer.style.display = 'flex';
    footer.style.flexWrap = 'wrap';
    footer.style.justifyContent = 'flex-end';
    footer.style.gap = '8px';
    footer.innerHTML = `
        <button type="button" class="btn-secondary" id="btn-linked-del-cancel">Leave Them Alone</button>
        <button type="button" class="btn-primary" id="btn-linked-del-single">${singleLabel}</button>
        <button type="button" class="btn-primary" id="btn-linked-del-all" style="background:#dc2626; border-color:#dc2626; color:#ffffff;">${allLabel}</button>
    `;

    const cancelBtn = document.getElementById('btn-linked-del-cancel');
    const singleBtn = document.getElementById('btn-linked-del-single');
    const allBtn = document.getElementById('btn-linked-del-all');

    if (cancelBtn) {
        cancelBtn.onclick = () => DialogSystem.close();
    }
    if (singleBtn) {
        singleBtn.onclick = () => {
            DialogSystem.close();
            executeDeleteElements(elsToRemove);
        };
    }
    if (allBtn) {
        allBtn.onmouseenter = () => { allBtn.style.background = '#b91c1c'; allBtn.style.borderColor = '#b91c1c'; };
        allBtn.onmouseleave = () => { allBtn.style.background = '#dc2626'; allBtn.style.borderColor = '#dc2626'; };
        allBtn.onclick = () => {
            DialogSystem.close();
            if (typeof window.deleteAllLinkedTextBoxes === 'function') {
                window.deleteAllLinkedTextBoxes(elsToRemove);
            } else {
                executeDeleteElements(elsToRemove);
            }
        };
    }
}

function deleteSelected() {
    let elsToRemove = [];
    if (state.multiSelected && state.multiSelected.length > 0) {
        elsToRemove = state.multiSelected.slice();
    } else if (state.selectedEl) {
        elsToRemove = [state.selectedEl];
    }
    if (elsToRemove.length === 0) return;

    const hasLinkedAttr = elsToRemove.some(el => el && el.getAttribute && (el.getAttribute('data-next-box') || el.getAttribute('data-prev-box')));
    if (hasLinkedAttr && typeof DialogSystem !== 'undefined') {
        const chainInfo = (typeof window.getLinkedChainInfoForElements === 'function')
            ? window.getLinkedChainInfoForElements(elsToRemove)
            : null;
        if (!chainInfo || chainInfo.totalLinkedCount >= 2) {
            showLinkedTextBoxDeleteModal(elsToRemove, chainInfo);
            return;
        }
    }

    executeDeleteElements(elsToRemove);
}

function rotateSelectedImage() {
    if(state.selectedEl) {
        const currentTransform = state.selectedEl.style.transform || 'none';
        // Parse rotation
        let angle = 0;
        if(currentTransform.includes('rotate')) {
            const match = currentTransform.match(/rotate\(([-\d.]+)deg\)/);
            if(match) angle = parseFloat(match[1]);
        }
        angle += 90;
        state.selectedEl.style.transform = `rotate(${angle}deg)`;
        if (window.TextWrapEngine && typeof window.TextWrapEngine.scheduleRefresh === 'function') {
            window.TextWrapEngine.scheduleRefresh(document.getElementById('paper'), { immediate: true });
        }
        updateThumbnails();
        pushHistory();
    } else {
        DialogSystem.alert('Notice', "Please select an object to rotate.");
    }
}

function duplicateSelected() {
    // 1. Defocus any active text editing so changes are committed
    if (document.activeElement && document.activeElement.blur) {
        document.activeElement.blur();
    }

    const paper = document.getElementById('paper');
    if (!paper) return;

    // 2. Multi-selection duplication support
    if (state.multiSelected && state.multiSelected.length > 1) {
        const groupCounts = new Map();
        state.multiSelected.forEach(el => {
            if (!el || el.getAttribute('data-is-theme') === 'true' || el.getAttribute('data-is-border') === 'true') return;
            const gid = el.getAttribute('data-group-id');
            if (gid) groupCounts.set(gid, (groupCounts.get(gid) || 0) + 1);
        });
        const remappedGroups = new Map();
        groupCounts.forEach((count, oldGid) => {
            if (count >= 2) remappedGroups.set(oldGid, generateUniqueGroupId());
        });

        const newSelection = [];
        state.multiSelected.forEach(el => {
            if (el.getAttribute('data-is-theme') === 'true' || el.getAttribute('data-is-border') === 'true') return;
            const clone = el.cloneNode(true);
            clone.id = 'pub-el-' + Date.now() + '-' + Math.random().toString(36).substr(2, 6);
            clone.style.left = (parseFloat(clone.style.left || 0) + 20) + 'px';
            clone.style.top = (parseFloat(clone.style.top || 0) + 20) + 'px';
            clone.classList.remove('selected', 'cropping', 'editing-shape');
            const oldGid = clone.getAttribute('data-group-id');
            if (oldGid) {
                if (remappedGroups.has(oldGid)) clone.setAttribute('data-group-id', remappedGroups.get(oldGid));
                else clone.removeAttribute('data-group-id');
            }
            
            // Clean unneeded child overlays if any
            clone.querySelectorAll('.element-quick-actions').forEach(qa => qa.remove());
            if (window.TextWrapEngine && typeof window.TextWrapEngine.stripWrapSpacers === 'function') {
                window.TextWrapEngine.stripWrapSpacers(clone);
            } else {
                clone.querySelectorAll('.op-wrap-spacer, [data-op-wrap-spacer]').forEach(sp => sp.remove());
            }
            
            // Disconnect linked text boxes if any
            clone.removeAttribute('data-next-box');
            clone.removeAttribute('data-prev-box');
            const inner = clone.querySelector('[contenteditable="true"], .text-content');
            if (inner) {
                inner.removeAttribute('data-next-box');
                inner.removeAttribute('data-prev-box');
                inner.setAttribute('contenteditable', 'true');
            }
            
            paper.appendChild(clone);
            newSelection.push(clone);
        });

        if (newSelection.length > 0) {
            if (typeof window.deselect === 'function') window.deselect();
            state.multiSelected = newSelection;
            newSelection.forEach(el => el.classList.add('selected'));
            if (typeof window.updateSelectionObserver === 'function') window.updateSelectionObserver();
            else if (typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
            if (typeof syncGroupRibbonButtons === 'function') syncGroupRibbonButtons();
            if (window.TextWrapEngine && typeof window.TextWrapEngine.scheduleRefresh === 'function') {
                window.TextWrapEngine.scheduleRefresh(paper, { immediate: true });
            }
            if (typeof updateThumbnails === 'function') updateThumbnails();
            if (typeof pushHistory === 'function') pushHistory(true);
        }
        return;
    }

    // 3. Single selected element duplication
    let target = state.selectedEl;
    if (!target && state.multiSelected && state.multiSelected.length === 1) {
        target = state.multiSelected[0];
    }
    if (!target) return;
    if (target.getAttribute('data-is-theme') === 'true' || target.getAttribute('data-is-border') === 'true') return;

    const clone = target.cloneNode(true);
    clone.id = 'pub-el-' + Date.now() + '-' + Math.random().toString(36).substr(2, 6);
    clone.removeAttribute('data-group-id');
    
    // Offset +20px right and down
    const curLeft = parseFloat(target.style.left) || target.offsetLeft || 0;
    const curTop = parseFloat(target.style.top) || target.offsetTop || 0;
    clone.style.left = (curLeft + 20) + 'px';
    clone.style.top = (curTop + 20) + 'px';

    // Remove any leftover quick actions or selection classes
    clone.classList.remove('selected', 'cropping', 'editing-shape');
    clone.querySelectorAll('.element-quick-actions').forEach(qa => qa.remove());
    if (window.TextWrapEngine && typeof window.TextWrapEngine.stripWrapSpacers === 'function') {
        window.TextWrapEngine.stripWrapSpacers(clone);
    } else {
        clone.querySelectorAll('.op-wrap-spacer, [data-op-wrap-spacer]').forEach(sp => sp.remove());
    }

    // Disconnect linked text boxes so the clone is fully independent
    clone.removeAttribute('data-next-box');
    clone.removeAttribute('data-prev-box');
    const innerText = clone.querySelector('[contenteditable="true"], .text-content');
    if (innerText) {
        innerText.removeAttribute('data-next-box');
        innerText.removeAttribute('data-prev-box');
        innerText.setAttribute('contenteditable', 'true');
    }

    // Append to canvas
    paper.appendChild(clone);

    // Select the new clone
    if (typeof selectElement === 'function') {
        selectElement(clone);
    } else if (typeof window.selectElement === 'function') {
        window.selectElement(clone);
    }

    // Refresh UI & history
    if (window.TextWrapEngine && typeof window.TextWrapEngine.scheduleRefresh === 'function') {
        window.TextWrapEngine.scheduleRefresh(paper, { immediate: true });
    }
    if (typeof updateThumbnails === 'function') updateThumbnails();
    if (typeof pushHistory === 'function') pushHistory(true);
}

const _baseSelectElementForGrouping = (typeof window !== 'undefined' && typeof window.selectElement === 'function')
    ? window.selectElement
    : null;
if (_baseSelectElementForGrouping && !_baseSelectElementForGrouping._flatGroupingWrapped) {
    const groupedSelectElement = function(el, opts) {
        const allowSub = !!(
            (opts && opts.allowGroupSubselect) ||
            (typeof window !== 'undefined' && window._allowGroupSubselect) ||
            (typeof window !== 'undefined' && window.isLinkingTextBox)
        );
        if (el && !allowSub && isGroupableElement(el)) {
            const gid = el.getAttribute('data-group-id');
            if (gid && (typeof state === 'undefined' || state.selectedEl !== el)) {
                const members = getGroupMembers(gid);
                if (members.length >= 2) {
                    selectGroupMembers(members);
                    return;
                }
            }
        }
        if (typeof state !== 'undefined' && Array.isArray(state.multiSelected) && state.multiSelected.length > 0) {
            state.multiSelected.forEach(m => {
                if (m && m !== el && m.classList) m.classList.remove('selected');
            });
            state.multiSelected = [];
        }
        const res = _baseSelectElementForGrouping.apply(this, arguments);
        syncGroupRibbonButtons();
        return res;
    };
    groupedSelectElement._flatGroupingWrapped = true;
    window.selectElement = groupedSelectElement;
    if (typeof selectElement !== 'undefined') {
        try { selectElement = groupedSelectElement; } catch (_) {}
    }
}

window.isGroupableElement = isGroupableElement;
window.getGroupMembers = getGroupMembers;
window.expandElementsWithGroups = expandElementsWithGroups;
window.getSelectionGroupState = getSelectionGroupState;
window.cleanupOrphanGroups = cleanupOrphanGroups;
window.syncGroupRibbonButtons = syncGroupRibbonButtons;
window.selectGroupMembers = selectGroupMembers;
window.groupSelected = groupSelected;
window.ungroupSelected = ungroupSelected;
window.toggleGroup = toggleGroup;
window.groupItems = toggleGroup;
if (typeof ContextRibbonActions !== 'undefined' && ContextRibbonActions) {
    ContextRibbonActions.toggleGroup = toggleGroup;
}
window.deselect = deselect;
window.deleteSelected = deleteSelected;
window.rotateSelectedImage = rotateSelectedImage;
window.duplicateSelected = duplicateSelected;
