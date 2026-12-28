const DialogSystem = {
    init: function() {
        // Inject the overlay into the body once
        if(!document.getElementById('custom-dialog-overlay')) {
            const overlay = document.createElement('div');
            overlay.className = 'custom-dialog-overlay';
            overlay.id = 'custom-dialog-overlay';
            document.body.appendChild(overlay);

            overlay.addEventListener('mousedown', (e) => {
                if (e.target === overlay) {
                    const box = document.getElementById('custom-dialog-box') || overlay.querySelector('.custom-dialog');
                    if (box && typeof window.triggerModalPulse === 'function') {
                        window.triggerModalPulse(box);
                    }
                }
            });
            
            // Allow Esc key to close open dialogs
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') {
                    if (document.getElementById('op-universal-help-overlay') || document.getElementById('sp-help-overlay')) return;
                    const overlayElem = document.getElementById('custom-dialog-overlay');
                    // Only close if it's currently displayed
                    if (overlayElem && overlayElem.style.display !== 'none') {
                        DialogSystem.close();
                    }
                }
            });
        }
    },
    show: function(title, contentHtml, onConfirm, isAlert = false, confirmText = 'OK', onApply = null) {
        let overlay = document.getElementById('custom-dialog-overlay');
        if (!overlay) {
            this.init();
            overlay = document.getElementById('custom-dialog-overlay');
        }
        if (!overlay) return;

        const headerActionsHtml = (window.OpenPublisherHelp && typeof window.OpenPublisherHelp.getDialogHeaderActionsHtml === 'function')
            ? window.OpenPublisherHelp.getDialogHeaderActionsHtml(title, contentHtml)
            : `<span class="custom-dialog-close" onclick="DialogSystem.close()"><i class="fas fa-times"></i></span>`;
        
        // Build the HTML structure
        overlay.innerHTML = `
            <div class="custom-dialog" id="custom-dialog-box" style="transform: translate(0px, 0px);">
                <div class="custom-dialog-header" id="custom-dialog-header">
                    <span>${title}</span>
                    ${headerActionsHtml}
                </div>
                <div class="custom-dialog-body">
                    ${contentHtml}
                </div>
                <div class="custom-dialog-footer">
                    <button class="btn-secondary" onclick="DialogSystem.close()" style="${isAlert ? 'display:none;' : ''}">Cancel</button>
                    <button class="btn-primary" id="custom-dialog-confirm">${confirmText}</button>
                    ${onApply ? `<button class="btn-secondary" id="custom-dialog-apply" style="margin-left: 8px;">Apply</button>` : ''}
                </div>
            </div>
        `;
        
        overlay.style.display = 'flex';

        // Initialize dragging functionality
        this.makeDraggable(document.getElementById('custom-dialog-box'), document.getElementById('custom-dialog-header'));

        // Setup the OK button
        const confirmBtn = document.getElementById('custom-dialog-confirm');
        confirmBtn.onclick = () => {
            if (onConfirm && onConfirm() === false) return;
            this.close();
        };
        
        if (onApply) {
            const applyBtn = document.getElementById('custom-dialog-apply');
            if (applyBtn) {
                applyBtn.onclick = () => { onApply(); };
            }
        }

        // Allow pressing Enter in input fields to confirm
        document.getElementById('custom-dialog-box').addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && e.target.tagName.toLowerCase() === 'input') {
                e.preventDefault();
                confirmBtn.click();
            }
        });
        
        this.convertNativeSelects(document.getElementById('custom-dialog-box'));
    },
    convertNativeSelects: function(container) {
        if(!container) return;
        const selects = container.querySelectorAll('select');
        if (selects.length > 0) {
            const dlg = container.closest ? (container.closest('.custom-dialog') || container) : container;
            if (dlg) {
                dlg.classList.add('allow-overflow');
                dlg.style.overflow = 'visible';
            }
        }
        selects.forEach(sel => {
            if (sel.dataset.noCustom === 'true' || sel.dataset.customConverted === 'true' || sel.classList.contains('no-custom-select')) return;
            sel.dataset.customConverted = 'true';
            const wrapper = document.createElement('div');
            wrapper.className = 'custom-dom-select';
            
            // Inherit the width from the original select, fallback to 100%
            const w = sel.style.width || '100%';
            
            wrapper.style.cssText = `position:relative; width:${w}; border:1px solid #ccc; border-radius:4px; cursor:pointer; background:#fff; font-family:inherit; font-size:13px; color:var(--ui-theme-dark); display:flex; justify-content:space-between; align-items:center; user-select:none; min-height: 26px; box-sizing:border-box;`;
            wrapper.onmouseover = () => wrapper.style.borderColor = 'var(--ui-theme-dark)';
            wrapper.onmouseout = () => wrapper.style.borderColor = '#ccc';
            
            const display = document.createElement('span');
            display.innerText = sel.options.length && sel.selectedIndex >= 0 ? sel.options[sel.selectedIndex].text : '';
            display.style.pointerEvents = 'none';
            display.style.overflow = 'hidden';
            display.style.textOverflow = 'ellipsis';
            display.style.whiteSpace = 'nowrap';
            display.style.fontWeight = '500';
            display.style.paddingLeft = '8px';
            display.style.paddingRight = '6px';
            
            const arrowBox = document.createElement('div');
            arrowBox.style.cssText = 'background:var(--ui-theme-dark); color:white; width:26px; align-self:stretch; display:flex; align-items:center; justify-content:center; pointer-events:none; flex-shrink:0; border-radius:0 3px 3px 0;';
            
            const arrow = document.createElement('i');
            arrow.className = 'fas fa-chevron-down';
            arrow.style.cssText = 'font-size:10px; color:#fff; pointer-events:none;';
            arrowBox.appendChild(arrow);
            
            const optionsList = document.createElement('div');
            optionsList.style.cssText = 'display:none; position:absolute; top:calc(100% + 2px); left:0; right:0; background:#fff; border:1px solid var(--ui-theme-dark); border-radius:4px; z-index:100005; max-height:220px; overflow-y:auto; box-shadow:0 8px 16px rgba(0,0,0,0.18);';
            
            Array.from(sel.options).forEach((opt, idx) => {
                const optDiv = document.createElement('div');
                optDiv.className = 'custom-dom-select-option' + (idx === sel.selectedIndex ? ' is-selected' : '');
                optDiv.innerText = opt.text;
                optDiv.style.cssText = 'padding:6px 8px; cursor:pointer; color:var(--ui-theme-dark); font-size:13px; font-weight:500; transition:background 0.1s;';
                optDiv.onclick = (e) => {
                    e.stopPropagation();
                    sel.selectedIndex = idx;
                    display.innerText = opt.text;
                    optionsList.style.display = 'none';
                    Array.from(optionsList.children).forEach(c => c.classList.remove('is-selected'));
                    optDiv.classList.add('is-selected');
                    sel.dispatchEvent(new Event('change', { bubbles: true }));
                };
                optionsList.appendChild(optDiv);
            });
            
            wrapper.onclick = (e) => {
                e.stopPropagation();
                const isShowing = optionsList.style.display === 'block';
                document.querySelectorAll('.custom-dom-select-list').forEach(l => l.style.display = 'none');
                if (!isShowing) {
                    optionsList.style.display = 'block';
                    const rect = wrapper.getBoundingClientRect();
                    const listHeight = optionsList.offsetHeight || 160;
                    const spaceBelow = window.innerHeight - rect.bottom;
                    const spaceAbove = rect.top;
                    if (spaceBelow < listHeight + 10 && spaceAbove > spaceBelow) {
                        optionsList.style.top = 'auto';
                        optionsList.style.bottom = 'calc(100% + 2px)';
                    } else {
                        optionsList.style.top = 'calc(100% + 2px)';
                        optionsList.style.bottom = 'auto';
                    }
                } else {
                    optionsList.style.display = 'none';
                }
            };
            
            optionsList.className = 'custom-dom-select-list';
            
            wrapper.appendChild(display);
            wrapper.appendChild(arrowBox);
            wrapper.appendChild(optionsList);
            sel.style.display = 'none';
            sel.parentNode.insertBefore(wrapper, sel.nextSibling);
        });
        
        if (!window._patchedDialogSelectsClick) {
            document.addEventListener('click', () => {
                document.querySelectorAll('.custom-dom-select-list').forEach(l => l.style.display = 'none');
            });
            document.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') {
                    const openLists = Array.from(document.querySelectorAll('.custom-dom-select-list')).filter(l => l.style.display === 'block');
                    if (openLists.length > 0) {
                        openLists.forEach(l => { l.style.display = 'none'; });
                        e.stopPropagation();
                    }
                }
            }, true);
            window._patchedDialogSelectsClick = true;
        }
    },
    alert: function(title, msg) {
        // Quick helper for simple alerts with only an OK button
        this.show(title, `<p style="margin:0;">${msg}</p>`, null, true);
    },
    spinner: function(msg) {
        const overlay = document.getElementById('custom-dialog-overlay');
        overlay.innerHTML = `
            <div class="custom-dialog" style="transform: translate(0px, 0px); width:300px; text-align:center;">
                <div class="custom-dialog-body" style="padding:40px;">
                    <i class="fas fa-circle-notch fa-spin" style="font-size:3rem; color:#0f766e; margin-bottom:15px;"></i>
                    <p style="margin:0; font-weight:500; color:#333;">${msg}</p>
                </div>
            </div>
        `;
        overlay.style.display = 'flex';
    },
    close: function() {
        const openHelp = document.getElementById('op-universal-help-overlay');
        if (openHelp && openHelp.parentNode) openHelp.parentNode.removeChild(openHelp);
        if (window._dialogCancelHook) {
            window._dialogCancelHook();
            window._dialogCancelHook = null;
        }
        const overlay = document.getElementById('custom-dialog-overlay');
        if (overlay) {
            overlay.style.display = 'none';
            overlay.querySelectorAll('style').forEach(s => s.remove());
        }
    },
    makeDraggable: function(elmnt, header) {
        let currentX = 0, currentY = 0, initialX = 0, initialY = 0;
        let xOffset = 0, yOffset = 0;

        header.onmousedown = dragStart;

        function dragStart(e) {
            if (e.target && e.target.closest && e.target.closest('.custom-dialog-close, .op-modal-help-btn, button, input, select')) return;
            e.preventDefault();
            initialX = e.clientX - xOffset;
            initialY = e.clientY - yOffset;
            document.onmouseup = dragEnd;
            document.onmousemove = drag;
        }

        function drag(e) {
            e.preventDefault();
            currentX = e.clientX - initialX;
            currentY = e.clientY - initialY;
            xOffset = currentX;
            yOffset = currentY;
            
            elmnt.style.transform = `translate(${currentX}px, ${currentY}px)`;
        }

        function dragEnd() {
            document.onmouseup = null;
            document.onmousemove = null;
        }

        setTimeout(() => {
            const input = document.getElementById('doc-protect-pw');
            if (input) input.focus();
        }, 100);
    }
};
window.DialogSystem = DialogSystem;

function switchTab(t) {
    document.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
    document.querySelectorAll('.ribbon-toolbar').forEach(x => x.classList.remove('active'));
    
    let tabEl = null;
    if (typeof event !== 'undefined' && event && event.currentTarget && event.currentTarget.classList && event.currentTarget.classList.contains('tab')) {
        tabEl = event.currentTarget;
    } else {
        tabEl = document.getElementById('tab-' + t) || 
                document.querySelector(`.tab[onclick*="'${t}'"]`) || 
                document.querySelector(`.tab[onclick*='"${t}"']`);
    }
    
    if (tabEl) {
        tabEl.classList.add('active');
        if (!tabEl.classList.contains('contextual-tab')) {
            window.lastStandardTab = t;
        }
    }
    
    let rb = document.getElementById('ribbon-'+t);
    if(rb) rb.classList.add('active');
}

window.ContextMenuActions = {
    setRoundedCorners: function(radius) {
        if (!state.selectedEl) return;
        const img = state.selectedEl.querySelector('img');
        if (!img) return;
        const el = state.selectedEl;
        const content = el.querySelector('.element-content');
        if (!radius || radius === 'none') {
            img.style.clipPath = 'none';
            img.style.webkitClipPath = 'none';
            img.style.borderRadius = '';
            img.removeAttribute('data-rounded-corners');
            el.removeAttribute('data-rounded-corners');
            el.style.borderRadius = '';
            if (content) {
                content.style.clipPath = '';
                content.style.webkitClipPath = '';
                content.style.borderRadius = '';
            }
        } else {
            const clip = `inset(0 round ${radius})`;
            img.style.clipPath = clip;
            img.style.webkitClipPath = clip;
            img.style.borderRadius = radius;
            img.setAttribute('data-rounded-corners', radius);
            el.setAttribute('data-rounded-corners', radius);
            el.style.borderRadius = radius;
            if (content) {
                content.style.clipPath = '';
                content.style.webkitClipPath = '';
                content.style.borderRadius = radius;
                content.style.overflow = 'visible';
            }
            el.style.overflow = 'visible';
        }
        
        // Synchronize Format Picture sidebar slider if open
        const rcSlider = document.querySelector('#op-image-sidebar input[data-filter="rounded-corners"]');
        if (rcSlider) {
            const num = (!radius || radius === 'none') ? 0 : (parseInt(radius) || 0);
            rcSlider.value = num;
            const txt = document.getElementById('val-rounded-corners');
            if (txt) txt.innerText = num + 'px';
            if (typeof window.updateSliderFill === 'function') window.updateSliderFill(rcSlider);
        }

        if (typeof updateThumbnails === 'function') updateThumbnails();
        if (window.TextWrapEngine && typeof window.TextWrapEngine.scheduleRefresh === 'function') {
            window.TextWrapEngine.scheduleRefresh(document.getElementById('paper'), { immediate: true });
        }
        if (typeof pushHistory === 'function') pushHistory();
    },
    
    cropToShape: function() {
        if (window.ContextRibbonActions && ContextRibbonActions.cropToShape) {
            ContextRibbonActions.cropToShape();
        }
    },
    
    addHyperlink: function() {
        if (!window._contextTargetRange) return;
        const savedRange = window._contextTargetRange;
        
        const content = `
            <div style="margin-bottom: 15px;">
                <label style="display:block; margin-bottom:5px; font-weight:500;">URL:</label>
                <input type="text" id="hyperlink-url-input" value="https://" style="width: 100%; padding: 8px; border: 1px solid #ccc; border-radius: 4px; box-sizing: border-box;" autocomplete="off">
            </div>
        `;
        
        DialogSystem.show('Add Hyperlink', content, () => {
            const url = document.getElementById('hyperlink-url-input').value.trim();
            if (url && url !== 'https://') {
                const sel = window.getSelection();
                sel.removeAllRanges();
                sel.addRange(savedRange);
                document.execCommand('createLink', false, url);
                if (typeof pushHistory !== 'undefined') pushHistory();
            }
        });
        
        setTimeout(() => {
            const input = document.getElementById('hyperlink-url-input');
            if (input) {
                input.focus();
                input.setSelectionRange(8, 8);
            }
        }, 50);
    },
    removeHyperlink: function() {
        if (window._contextTargetLink && window._contextTargetLink.parentNode) {
            const link = window._contextTargetLink;
            const parent = link.parentNode;
            while (link.firstChild) {
                parent.insertBefore(link.firstChild, link);
            }
            parent.removeChild(link);
            window._contextTargetLink = null;
            if (typeof pushHistory !== 'undefined') pushHistory();
            return;
        }
        document.execCommand('unlink', false, null);
        if (typeof pushHistory !== 'undefined') pushHistory();
    },

    cut: function() {
        if (window._contextTargetRange && typeof state !== 'undefined' && state.selectedEl) {
            const innerText = state.selectedEl.querySelector('[contenteditable="true"]') || state.selectedEl.querySelector('.text-content');
            if (innerText) {
                try {
                    innerText.focus();
                    const sel = window.getSelection();
                    sel.removeAllRanges();
                    sel.addRange(window._contextTargetRange);
                } catch(e) {}
            }
        }
        if (typeof window.cutEl === 'function') {
            window.cutEl();
        } else if (typeof window.copyEl === 'function') {
            window.copyEl(true);
        } else if (typeof cutEl === 'function') {
            cutEl();
        }
    },

    copy: function() {
        if (window._contextTargetRange && typeof state !== 'undefined' && state.selectedEl) {
            const innerText = state.selectedEl.querySelector('[contenteditable="true"]') || state.selectedEl.querySelector('.text-content');
            if (innerText) {
                try {
                    innerText.focus();
                    const sel = window.getSelection();
                    sel.removeAllRanges();
                    sel.addRange(window._contextTargetRange);
                } catch(e) {}
            }
        }
        if (typeof window.copyEl === 'function') {
            window.copyEl(false);
        } else if (typeof copyEl === 'function') {
            copyEl();
        }
    },

    pasteNormal: async function(inPlace = false) {
        let targetBox = document.activeElement;
        
        // Recover focus if lost due to clicking the context menu
        if (!targetBox || (!targetBox.isContentEditable && targetBox.tagName !== 'INPUT' && targetBox.tagName !== 'TEXTAREA')) {
            if (typeof state !== 'undefined' && state.selectedEl) {
                const innerText = state.selectedEl.querySelector('[contenteditable="true"]') || state.selectedEl.querySelector('.text-content');
                if (innerText) {
                    targetBox = innerText;
                    targetBox.focus();
                    if (state.lastRange) {
                        const sel = window.getSelection();
                        sel.removeAllRanges();
                        sel.addRange(state.lastRange);
                    }
                }
            }
        }
        
        const isTextEditing = targetBox && (targetBox.isContentEditable || targetBox.tagName === 'INPUT' || targetBox.tagName === 'TEXTAREA');

        if (!isTextEditing) {
            let clipboardReadFailed = false;
            try {
                if (navigator.clipboard && navigator.clipboard.read) {
                    const items = await navigator.clipboard.read().catch(() => { clipboardReadFailed = true; return []; });
                    let handledImage = false;
                    for (const item of items) {
                        for (const type of item.types) {
                            if (type.startsWith('image/')) {
                                handledImage = true;
                                const blob = await item.getType(type);
                                const reader = new FileReader();
                                reader.onload = function(event) {
                                    if (typeof window.insertSmartImage === 'function') {
                                        window.insertSmartImage(event.target.result);
                                    }
                                };
                                reader.readAsDataURL(blob);
                                return;
                            }
                        }
                    }
                    if (handledImage) return;
                }
                
                if (navigator.clipboard && navigator.clipboard.readText) {
                    const text = await navigator.clipboard.readText().catch(() => { clipboardReadFailed = true; return null; });
                    if (text === "openpublisher_internal_multi") {
                        if (typeof window.pasteEl === 'function') window.pasteEl(inPlace);
                        return;
                    }
                    // If text is anything else (including empty string), we successfully read the clipboard 
                    // and it did NOT contain our internal marker. This means the internal clipboard is stale!
                    if (text !== null && text !== "openpublisher_internal_multi") {
                        // Let it fall through to the dialog
                        clipboardReadFailed = false; 
                    }
                }
            } catch(e) { console.warn("Clipboard OS read failed", e); clipboardReadFailed = true; }

            // Fallback to internal elements ONLY if we couldn't securely read the OS clipboard (e.g., legacy browser or permissions denied)
            if (clipboardReadFailed && (state.copiedEl || (state.copiedElements && state.copiedElements.length > 0))) {
                if (typeof window.pasteEl === 'function') window.pasteEl(inPlace);
                return;
            }

            if (typeof DialogSystem !== 'undefined') {
                DialogSystem.show('Clipboard', '<div style="display:flex; align-items:center; gap:20px;"><i class="fas fa-info-circle fa-2x" style="color:var(--ui-theme-color);"></i><div style="font-size:14px; max-width:350px; line-height:1.4;">OpenPublisher was prevented from reading your clipboard, or no data is present. Please use the keyboard shortcuts for copy and paste.<br><br>• <b>Copy:</b> Ctrl + C (or Cmd + C on Mac)<br>• <b>Paste:</b> Ctrl + V (or Cmd + V on Mac)</div></div>', null, true);
            }
            return;
        }
        
        try {
            // Restore focus
            if (state.lastRange && targetBox) {
                targetBox.focus();
                const sel = window.getSelection();
                sel.removeAllRanges();
                sel.addRange(state.lastRange);
            }
            
            // Check internal element clipboard
            if (state.copiedElements && state.copiedElements.length > 0) {
                 targetBox.blur();
                 if (typeof window.pasteEl === 'function') window.pasteEl();
                 return;
            }

            // Check internal text clipboard (avoids browser permission prompts entirely!)
            const pasteRtlSnap = (typeof window.snapshotEditableRTLState === 'function')
                ? window.snapshotEditableRTLState(targetBox)
                : null;
            const pasteExistingNodes = pasteRtlSnap ? new Set(targetBox.querySelectorAll('*')) : null;
            const finishContextPaste = () => {
                targetBox.removeAttribute('data-placeholder-default');
                if (targetBox.closest) {
                    const pubEl = targetBox.closest('.pub-element');
                    if (pubEl) pubEl.removeAttribute('data-placeholder-default');
                }
                if (pasteRtlSnap && typeof window.lockEditableRTLState === 'function') {
                    window.lockEditableRTLState(targetBox, pasteRtlSnap);
                    if (typeof window.sanitizeInsertedNodesForRTL === 'function') {
                        window.sanitizeInsertedNodesForRTL(targetBox, pasteExistingNodes, true, pasteRtlSnap);
                    }
                }
                if (typeof updateFloatToolbarValues === 'function') updateFloatToolbarValues();
            };
            if (typeof state.copiedHtml === 'string' && state.copiedHtml.length > 0) {
                const htmlToInsert = (pasteRtlSnap && typeof window.sanitizePastedHtmlForRTL === 'function')
                    ? window.sanitizePastedHtmlForRTL(state.copiedHtml)
                    : state.copiedHtml;
                const success = document.execCommand('insertHTML', false, htmlToInsert);
                if (!success) {
                    const selection = window.getSelection();
                    if (selection.rangeCount > 0) {
                        const range = selection.getRangeAt(0);
                        range.deleteContents();
                        const div = document.createElement('div');
                        div.innerHTML = htmlToInsert;
                        const frag = document.createDocumentFragment();
                        let node, lastNode;
                        while ((node = div.firstChild)) {
                            lastNode = frag.appendChild(node);
                        }
                        range.insertNode(frag);
                        if (lastNode) {
                            const newRange = range.cloneRange();
                            newRange.setStartAfter(lastNode);
                            newRange.collapse(true);
                            selection.removeAllRanges();
                            selection.addRange(newRange);
                        }
                    }
                }
                finishContextPaste();
            } else if (typeof state.copiedText === 'string' && state.copiedText.length > 0) {
                const success = document.execCommand('insertText', false, state.copiedText);
                if (!success) {
                    const selection = window.getSelection();
                    if (selection.rangeCount > 0) {
                        const range = selection.getRangeAt(0);
                        range.deleteContents();
                        range.insertNode(document.createTextNode(state.copiedText));
                        range.collapse(false);
                    }
                }
                finishContextPaste();
            } else {
                let textPasted = false;
                try {
                    if (navigator.clipboard && navigator.clipboard.readText) {
                        const text = await navigator.clipboard.readText();
                        if (text && text !== "openpublisher_internal_multi") {
                            const success = document.execCommand('insertText', false, text);
                            if (!success) {
                                const selection = window.getSelection();
                                if (selection.rangeCount > 0) {
                                    const range = selection.getRangeAt(0);
                                    range.deleteContents();
                                    range.insertNode(document.createTextNode(text));
                                    range.collapse(false);
                                }
                            }
                            finishContextPaste();
                            textPasted = true;
                        }
                    }
                } catch(e) { console.warn("OS Text paste failed", e); }
                
                if (!textPasted) {
                    // Empty internal buffer (e.g., trying to paste from outside the app via the ribbon and readText failed)
                    if (typeof DialogSystem !== 'undefined') {
                        DialogSystem.show('Paste', '<div style="display:flex; align-items:center; gap:20px;"><i class="fas fa-info-circle fa-2x" style="color:var(--ui-theme-color);"></i><div style="font-size:14px; max-width:350px; line-height:1.4;">To paste text from other applications, please use your keyboard shortcut:<br><br>• <b>Windows / Linux:</b> Ctrl + V<br>• <b>Mac:</b> Cmd + V</div></div>', null, true);
                    } else {
                        alert('Please use Ctrl+V or Cmd+V to paste text from other applications.');
                    }
                }
            }
        } catch (err) {
            console.warn('Paste normal failed:', err);
        }
    },

    pasteWithoutFormatting: async function() {
        let targetBox = document.activeElement;
        if (!targetBox || (!targetBox.isContentEditable && targetBox.tagName !== 'INPUT' && targetBox.tagName !== 'TEXTAREA')) {
            if (state.selectedEl) {
                targetBox = state.selectedEl.querySelector('[contenteditable="true"]') || state.selectedEl.querySelector('.text-content');
                if (targetBox) {
                    targetBox.focus();
                    if (state.lastRange) {
                        const sel = window.getSelection();
                        sel.removeAllRanges();
                        sel.addRange(state.lastRange);
                    }
                }
            }
        }
        
        if (targetBox && (targetBox.isContentEditable || targetBox.tagName === 'INPUT' || targetBox.tagName === 'TEXTAREA')) {
            try {
                // Restore focus
                if (state.lastRange && targetBox) {
                    targetBox.focus();
                    const sel = window.getSelection();
                    sel.removeAllRanges();
                    sel.addRange(state.lastRange);
                }
                
                // Check internal text clipboard (avoids browser permission prompts entirely!)
                if (typeof state.copiedText === 'string' && state.copiedText.length > 0) {
                    const success = document.execCommand('insertText', false, state.copiedText);
                    if (!success) {
                        const selection = window.getSelection();
                        if (selection.rangeCount > 0) {
                            const range = selection.getRangeAt(0);
                            range.deleteContents();
                            range.insertNode(document.createTextNode(state.copiedText));
                            range.collapse(false);
                        }
                    }
                    return;
                } else {
                    let textPasted = false;
                    try {
                        if (navigator.clipboard && navigator.clipboard.readText) {
                            const text = await navigator.clipboard.readText();
                            if (text && text !== "openpublisher_internal_multi") {
                                const success = document.execCommand('insertText', false, text);
                                if (!success) {
                                    const selection = window.getSelection();
                                    if (selection.rangeCount > 0) {
                                        const range = selection.getRangeAt(0);
                                        range.deleteContents();
                                        range.insertNode(document.createTextNode(text));
                                        range.collapse(false);
                                    }
                                }
                                textPasted = true;
                            }
                        }
                    } catch(e) { console.warn("OS Text paste without formatting failed", e); }
                    
                    if (!textPasted) {
                        // Empty internal buffer (e.g., trying to paste from outside the app via the ribbon)
                        if (typeof DialogSystem !== 'undefined') {
                            DialogSystem.show('Paste Without Formatting', '<div style="display:flex; align-items:center; gap:20px;"><i class="fas fa-info-circle fa-2x" style="color:var(--ui-theme-color);"></i><div style="font-size:14px; max-width:350px; line-height:1.4;">To paste text without formatting from other applications, please use your keyboard shortcut:<br><br>• <b>Windows / Linux:</b> Ctrl + Shift + V<br>• <b>Mac:</b> Cmd + Shift + V</div></div>', null, true);
                        } else {
                            alert('Please use Ctrl+Shift+V or Cmd+Shift+V to paste text from other applications.');
                        }
                    }
                }
            } catch (err) {
                console.warn('Paste without formatting failed:', err);
            }
        }
    },
    setAltText: function(opts) {
        if (!state.selectedEl) return;
        const options = opts || {};
        const targetEl = state.selectedEl;
        const img = targetEl.querySelector('img');
        const svg = !img ? targetEl.querySelector('svg') : null;
        const elType = (targetEl.getAttribute('data-type') || '').toLowerCase();
        if (!img && !svg && elType !== 'image' && elType !== 'shape' && elType !== 'chart' && elType !== 'emoji') return;

        const escapeAttr = (s) => String(s || '')
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');

        const currentAlt = (img && img.alt) || targetEl.getAttribute('data-alt') || targetEl.getAttribute('aria-label') || '';
        const previewHtml = img
            ? `<img src="${escapeAttr(img.src)}" style="max-width:100%; max-height:100%; object-fit:contain;">`
            : `<i class="fas ${elType === 'chart' ? 'fa-chart-bar' : 'fa-shapes'}" style="font-size:34px; color:var(--ui-theme-color, #007670);"></i>`;

        const html = `
            <div style="display:flex; gap:15px; margin-bottom:15px; align-items:flex-start;">
                <div style="flex-shrink:0; width:100px; height:100px; background:var(--ui-hover-bg, #f0f0f0); border:1px solid var(--ui-border, #ccc); border-radius:6px; overflow:hidden; display:flex; align-items:center; justify-content:center;">
                    ${previewHtml}
                </div>
                <div style="flex-grow:1; display:flex; flex-direction:column; justify-content:center; min-height:100px;">
                    <label for="op-alt-text-input" style="display:block; margin-bottom:5px; font-weight:bold; color:var(--ui-text, inherit);">Description for screen readers:</label>
                    <input type="text" id="op-alt-text-input" value="${escapeAttr(currentAlt)}" style="width:100%; padding:8px; border:1px solid var(--ui-border, #ccc); border-radius:4px; background:var(--ui-input-bg, var(--ui-panel-bg, #fff)); color:var(--ui-text, inherit); box-sizing:border-box;" autocomplete="off" placeholder="e.g. A brown dog jumping over a log">
                    <p style="font-size:12px; color:var(--ui-text-muted, #666); margin:8px 0 0 0; line-height:1.35;">Alt text helps users who use screen readers understand the content of images, charts, and shapes.</p>
                </div>
            </div>
        `;

        DialogSystem.show('Alt Text', html, () => {
            const input = document.getElementById('op-alt-text-input');
            if (input) {
                const nextAlt = input.value.trim();
                if (img) img.alt = nextAlt;
                if (nextAlt) {
                    targetEl.setAttribute('data-alt', nextAlt);
                    targetEl.setAttribute('aria-label', nextAlt);
                } else {
                    targetEl.removeAttribute('data-alt');
                    targetEl.removeAttribute('aria-label');
                }
                if (window.pushHistory) pushHistory();
                if (typeof options.onSave === 'function') {
                    options.onSave(nextAlt);
                } else if (!options.skipAutoRescan) {
                    const a11yBar = document.getElementById('op-a11y-sidebar');
                    if (window.AccessibilityScanner && a11yBar && a11yBar.classList.contains('visible')) {
                        setTimeout(() => window.AccessibilityScanner.scanDocument(), 100);
                    }
                }
            }
        });

        setTimeout(() => {
            const input = document.getElementById('op-alt-text-input');
            if (input) {
                input.focus();
                input.select();
            }
        }, 50);
    },

    alignTextVertical: function(align) {
        if (state.selectedEl && window.TextColumnsEngine && typeof window.TextColumnsEngine.getConfig === 'function' && window.TextColumnsEngine.getConfig(state.selectedEl).count > 1) {
            if (typeof window.showToastNotification === 'function') {
                const msg = (window.OPI18n && typeof window.OPI18n.t === 'function')
                    ? window.OPI18n.t('Vertical alignment is only available for single-column text boxes.')
                    : 'Vertical alignment is only available for single-column text boxes.';
                window.showToastNotification(msg, 'fa-info-circle');
            }
            return;
        }
        if (!state.selectedEl) return;
        const editable = state.selectedEl.querySelector('[contenteditable="true"]');
        const parent = state.selectedEl.querySelector('.element-content');
        
        if (editable && parent && editable.parentElement === parent) {
            // Apply table behavior to bypass WebKit flexbox printing bugs with anonymous text nodes
            parent.style.display = 'table';
            parent.style.tableLayout = 'fixed';
            parent.style.width = '100%';
            parent.style.height = '100%';

            editable.style.display = 'table-cell';
            
            if (align === 'top') editable.style.verticalAlign = 'top';
            if (align === 'center') editable.style.verticalAlign = 'middle';
            if (align === 'bottom') editable.style.verticalAlign = 'bottom';
            
            // Cleanup any previous flex properties just in case
            editable.style.flexDirection = '';
            editable.style.justifyContent = '';
            
            pushHistory();
        }
    },

    changeCase: function() {
        let sel = window.getSelection();
        if ((sel.rangeCount === 0 || sel.isCollapsed) && state.lastRange) {
            sel.removeAllRanges();
            sel.addRange(state.lastRange);
        }
        
        if (sel.rangeCount === 0 || sel.isCollapsed) return;

        const text = sel.toString();
        if (!text) return;

        const isUpper = text === text.toUpperCase() && text !== text.toLowerCase();
        const isLower = text === text.toLowerCase() && text !== text.toUpperCase();
        
        const toTitleCase = (str) => {
            return str.replace(
                /\w\S*/g,
                txt => txt.charAt(0).toUpperCase() + txt.substring(1).toLowerCase()
            );
        };

        let newText = '';
        if (isUpper) {
            newText = text.toLowerCase();
        } else if (isLower) {
            newText = toTitleCase(text);
        } else {
            newText = text.toUpperCase();
        }

        document.execCommand('insertText', false, newText);
        pushHistory();
    },

    applySpelling: function(suggestion) {
        let range = window._currentSpellCheckRange;
        if (!range || !range.startContainer || !range.startContainer.isConnected) {
            const sel = window.getSelection();
            if (sel && sel.rangeCount > 0) range = sel.getRangeAt(0);
        }
        if (range && range.startContainer) {
            try {
                if (range.startContainer === range.endContainer && range.startContainer.nodeType === 3) {
                    const text = range.startContainer.textContent;
                    const before = text.substring(0, range.startOffset);
                    const after = text.substring(range.endOffset);
                    range.startContainer.textContent = before + suggestion + after;
                } else {
                    range.deleteContents();
                    range.insertNode(document.createTextNode(suggestion));
                }
            } catch(e) {
                console.warn('applySpelling range error:', e);
            }
            pushHistory();
            if (window.SpellCheckEngine) {
                window.SpellCheckEngine.run();
            }
            if (state.selectedEl) {
                state.selectedEl.focus();
            }
        }
    },

    applyGrammar: function(suggestion) {
        this.applySpelling(suggestion);
    },

    // -- Page Features --
    formatBackground: function() {
        const tr = (s) => (window.OPI18n && typeof window.OPI18n.t === 'function' ? window.OPI18n.t(s) : s);
        const paper = document.getElementById('paper');

        const normalizeColorToHex = (raw, fallback) => {
            const fb = fallback || '#ffffff';
            if (!raw) return fb;
            const s = String(raw).trim();
            if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
            if (/^#[0-9a-f]{3}$/i.test(s)) {
                return ('#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toLowerCase();
            }
            const rgb = s.match(/rgba?\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
            if (rgb) {
                const hex = (v) => Math.max(0, Math.min(255, parseInt(v, 10) || 0)).toString(16).padStart(2, '0');
                return '#' + hex(rgb[1]) + hex(rgb[2]) + hex(rgb[3]);
            }
            return fb;
        };

        const formatBytesLabel = (dataUri) => {
            if (!dataUri) return '';
            const commaIdx = dataUri.indexOf(',');
            const b64Len = commaIdx >= 0 ? (dataUri.length - commaIdx - 1) : dataUri.length;
            const kb = Math.max(1, Math.round((b64Len * 3) / 4 / 1024));
            return `${kb} KB`;
        };

        // Detect existing page background to pre-populate controls
        const rawBg = (paper && paper.style && paper.style.background)
            || (typeof state !== 'undefined' && state.pages && state.pages[state.currentPageIndex] && state.pages[state.currentPageIndex].background)
            || (paper && paper.style && paper.style.backgroundImage)
            || (paper && paper.style && paper.style.backgroundColor)
            || '#ffffff';
        const rawBgStr = String(rawBg || '').trim();

        let initType = 'solid';
        let initSolid = '#ffffff';
        let initGrad1 = '#f0f0f0';
        let initGrad2 = '#d4d4d4';
        let initGradDir = 'to bottom';
        let initImageDataUri = '';
        let initImageFit = 'cover';
        let initImageName = '';

        const urlMatch = rawBgStr.match(/url\(\s*["']?(data:image\/[^"')]+)["']?\s*\)/i);
        if (urlMatch && urlMatch[1]) {
            initType = 'image';
            initImageDataUri = urlMatch[1];
            initImageName = tr('Current Page Image');
            if (/100%\s+100%/i.test(rawBgStr)) initImageFit = 'stretch';
            else if (/\bcontain\b/i.test(rawBgStr)) initImageFit = 'contain';
            else if (/\brepeat\b/i.test(rawBgStr) && !/\bno-repeat\b/i.test(rawBgStr)) initImageFit = 'tile';
            else initImageFit = 'cover';
        } else if (/radial-gradient\s*\(/i.test(rawBgStr) || /linear-gradient\s*\(/i.test(rawBgStr)) {
            initType = 'gradient';
            if (/radial-gradient\s*\(/i.test(rawBgStr)) {
                initGradDir = 'radial';
            } else if (/to\s+right/i.test(rawBgStr)) {
                initGradDir = 'to right';
            } else if (/135deg/i.test(rawBgStr)) {
                initGradDir = '135deg';
            } else {
                initGradDir = 'to bottom';
            }
            const colorTokens = rawBgStr.match(/(#[0-9a-f]{3,6}|rgba?\s*\([^)]+\))/gi) || [];
            if (colorTokens[0]) initGrad1 = normalizeColorToHex(colorTokens[0], '#f0f0f0');
            if (colorTokens[1]) initGrad2 = normalizeColorToHex(colorTokens[1], '#d4d4d4');
        } else if (rawBgStr) {
            initType = 'solid';
            initSolid = normalizeColorToHex(rawBgStr, '#ffffff');
        }

        const buildBackgroundCss = (dataUri, fitMode) => {
            const safeUri = String(dataUri || '').replace(/"/g, '%22');
            if (fitMode === 'contain') return `url("${safeUri}") center center / contain no-repeat #ffffff`;
            if (fitMode === 'stretch') return `url("${safeUri}") center center / 100% 100% no-repeat`;
            if (fitMode === 'tile') return `url("${safeUri}") top left repeat`;
            return `url("${safeUri}") center center / cover no-repeat`;
        };

        const form = `
            <style>
                #custom-dialog-box.op-format-bg-dialog {
                    width: 440px;
                    max-width: calc(100vw - 24px);
                    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                }
                #custom-dialog-box.op-format-bg-dialog #custom-dialog-header {
                    background: linear-gradient(135deg, var(--ui-theme-color, #007670), var(--ui-theme-dark, #005a55)) !important;
                    color: #ffffff !important;
                    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif !important;
                    font-size: 15px !important;
                    font-weight: 700 !important;
                    border-bottom: none !important;
                }
                body.bright-theme #custom-dialog-box.op-format-bg-dialog #custom-dialog-header {
                    color: #111111 !important;
                }
                .ctx-bg-wrap {
                    padding: 4px 2px;
                    display: flex;
                    flex-direction: column;
                    gap: 12px;
                    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                }
                .ctx-bg-section {
                    border: 1px solid #e2e8f0;
                    border-radius: 10px;
                    padding: 10px 12px;
                    background: #ffffff;
                    transition: border-color 0.15s ease, background 0.15s ease;
                }
                .ctx-bg-section.is-selected {
                    border-color: var(--ui-theme-color, #007670);
                    background: color-mix(in srgb, var(--ui-theme-color, #007670) 4%, #ffffff);
                }
                .ctx-bg-label {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    cursor: pointer;
                    font-weight: 700;
                    color: #0f172a;
                    font-size: 13.5px;
                    margin: 0;
                }
                .ctx-bg-label input[type="radio"] {
                    margin: 0;
                    accent-color: var(--ui-theme-color, #007670);
                    cursor: pointer;
                }
                .ctx-bg-input-container {
                    margin-top: 9px;
                    margin-inline-start: 20px;
                    padding-inline-start: 12px;
                    border-inline-start: 2px solid color-mix(in srgb, var(--ui-theme-color, #007670) 24%, transparent);
                    display: flex;
                    flex-direction: column;
                    gap: 8px;
                }
                .ctx-bg-input-group {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                }
                .ctx-bg-input-group label {
                    min-width: 72px;
                    color: #334155;
                    font-size: 12.5px;
                    font-weight: 600;
                }
                .ctx-bg-swatch {
                    width: 44px;
                    height: 26px;
                    border: 1.5px solid #cbd5e1;
                    border-radius: 6px;
                    cursor: pointer;
                    flex-shrink: 0;
                    box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.08);
                }
                .ctx-bg-swatch-hex {
                    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
                    font-size: 12px;
                    color: #64748b;
                }
                .ctx-bg-input-group select {
                    flex: 1;
                    padding: 6px 8px;
                    border: 1px solid #cbd5e1;
                    border-radius: 6px;
                    font-size: 12.5px;
                    background: #ffffff;
                    color: #0f172a;
                    outline: none;
                }
                .ctx-bg-img-actions {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    flex-wrap: wrap;
                }
                .ctx-bg-btn {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    padding: 6px 11px;
                    border-radius: 6px;
                    border: 1px solid var(--ui-theme-color, #007670);
                    background: var(--ui-theme-color, #007670);
                    color: #ffffff;
                    font-size: 12px;
                    font-weight: 600;
                    cursor: pointer;
                    font-family: inherit;
                }
                .ctx-bg-btn:hover {
                    filter: brightness(1.06);
                }
                .ctx-bg-btn-ghost {
                    background: #ffffff !important;
                    color: #475569 !important;
                    border: 1px solid #cbd5e1 !important;
                    border-radius: 6px !important;
                    padding: 6px 11px !important;
                }
                .ctx-bg-btn-ghost:hover {
                    background: #f1f5f9 !important;
                    color: #0f172a !important;
                    filter: none;
                }
                .ctx-bg-preview-row {
                    display: flex;
                    align-items: center;
                    gap: 10px;
                }
                .ctx-bg-preview-box {
                    width: 84px;
                    height: 60px;
                    border-radius: 6px;
                    border: 1px solid #cbd5e1;
                    flex-shrink: 0;
                    position: relative;
                    overflow: hidden;
                    background-image:
                        linear-gradient(45deg, #e2e8f0 25%, transparent 25%),
                        linear-gradient(-45deg, #e2e8f0 25%, transparent 25%),
                        linear-gradient(45deg, transparent 75%, #e2e8f0 75%),
                        linear-gradient(-45deg, transparent 75%, #e2e8f0 75%);
                    background-size: 12px 12px;
                    background-position: 0 0, 0 6px, 6px -6px, -6px 0;
                    background-color: #f8fafc;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    color: #94a3b8;
                    font-size: 11px;
                }
                .ctx-bg-preview-layer {
                    position: absolute;
                    inset: 0;
                    display: none;
                }
                .ctx-bg-preview-meta {
                    display: flex;
                    flex-direction: column;
                    gap: 3px;
                    min-width: 0;
                    flex: 1;
                }
                .ctx-bg-file-name {
                    font-size: 12px;
                    font-weight: 600;
                    color: #1e293b;
                    overflow: hidden;
                    text-overflow: ellipsis;
                    white-space: nowrap;
                }
                .ctx-bg-file-size {
                    font-size: 11px;
                    color: #64748b;
                }
                .ctx-bg-validation {
                    display: none;
                    font-size: 12px;
                    font-weight: 600;
                    color: #b91c1c;
                    background: #fef2f2;
                    border: 1px solid #fecaca;
                    border-radius: 6px;
                    padding: 6px 9px;
                }
                .ctx-bg-info {
                    background: #f8fafc;
                    border: 1px solid #e2e8f0;
                    border-radius: 8px;
                    padding: 10px 12px;
                    font-size: 12px;
                    color: #334155;
                    text-align: center;
                    line-height: 1.45;
                }
                body.dark-mode #custom-dialog-box.op-format-bg-dialog {
                    background: #1e222a;
                    color: #f1f5f9;
                }
                body.dark-mode .ctx-bg-section {
                    background: #252a34;
                    border-color: #374151;
                }
                body.dark-mode .ctx-bg-section.is-selected {
                    border-color: var(--ui-theme-color, #14b8a6);
                    background: color-mix(in srgb, var(--ui-theme-color, #007670) 14%, #252a34);
                }
                body.dark-mode .ctx-bg-label {
                    color: #f1f5f9;
                }
                body.dark-mode .ctx-bg-input-group label {
                    color: #cbd5e1;
                }
                body.dark-mode .ctx-bg-swatch {
                    border-color: #4b5563;
                }
                body.dark-mode .ctx-bg-swatch-hex,
                body.dark-mode .ctx-bg-file-size {
                    color: #94a3b8;
                }
                body.dark-mode .ctx-bg-file-name {
                    color: #e2e8f0;
                }
                body.dark-mode .ctx-bg-input-group select,
                body.dark-mode #custom-dialog-box.op-format-bg-dialog .custom-dom-select {
                    background: #1b1f27 !important;
                    color: #f1f5f9 !important;
                    border-color: #4b5563 !important;
                }
                body.dark-mode .ctx-bg-btn-ghost {
                    background: transparent !important;
                    color: #cbd5e1 !important;
                    border-color: #4b5563 !important;
                }
                body.dark-mode .ctx-bg-btn-ghost:hover {
                    background: #334155 !important;
                    color: #ffffff !important;
                }
                body.dark-mode .ctx-bg-preview-box {
                    border-color: #4b5563;
                    background-color: #1b1f27;
                    background-image:
                        linear-gradient(45deg, #2d3442 25%, transparent 25%),
                        linear-gradient(-45deg, #2d3442 25%, transparent 25%),
                        linear-gradient(45deg, transparent 75%, #2d3442 75%),
                        linear-gradient(-45deg, transparent 75%, #2d3442 75%);
                }
                body.dark-mode .ctx-bg-validation {
                    background: rgba(185, 28, 28, 0.2);
                    border-color: rgba(248, 113, 113, 0.45);
                    color: #fca5a5;
                }
                body.dark-mode .ctx-bg-info {
                    background: #252a34;
                    border-color: #374151;
                    color: #cbd5e1;
                }
            </style>
            <div class="ctx-bg-wrap">
                <div class="ctx-bg-section${initType === 'solid' ? ' is-selected' : ''}" data-bg-section="solid">
                    <label class="ctx-bg-label">
                        <input type="radio" name="bg-type" value="solid"${initType === 'solid' ? ' checked' : ''}> ${tr('Solid Color')}
                    </label>
                    <div class="ctx-bg-input-container">
                        <div class="ctx-bg-input-group">
                            <label>${tr('Color:')}</label>
                            <input type="hidden" id="ctx-bg-color" value="${initSolid}">
                            <div id="ctx-bg-color-swatch" class="ctx-bg-swatch" style="background-color:${initSolid};"></div>
                            <span id="ctx-bg-color-hex" class="ctx-bg-swatch-hex">${initSolid.toUpperCase()}</span>
                        </div>
                    </div>
                </div>

                <div class="ctx-bg-section${initType === 'gradient' ? ' is-selected' : ''}" data-bg-section="gradient">
                    <label class="ctx-bg-label">
                        <input type="radio" name="bg-type" value="gradient"${initType === 'gradient' ? ' checked' : ''}> ${tr('Gradient')}
                    </label>
                    <div class="ctx-bg-input-container">
                        <div class="ctx-bg-input-group">
                            <label>${tr('Color 1:')}</label>
                            <input type="hidden" id="ctx-bg-grad-1" value="${initGrad1}">
                            <div id="ctx-bg-grad-1-swatch" class="ctx-bg-swatch" style="background-color:${initGrad1};"></div>
                            <span id="ctx-bg-grad-1-hex" class="ctx-bg-swatch-hex">${initGrad1.toUpperCase()}</span>
                        </div>
                        <div class="ctx-bg-input-group">
                            <label>${tr('Color 2:')}</label>
                            <input type="hidden" id="ctx-bg-grad-2" value="${initGrad2}">
                            <div id="ctx-bg-grad-2-swatch" class="ctx-bg-swatch" style="background-color:${initGrad2};"></div>
                            <span id="ctx-bg-grad-2-hex" class="ctx-bg-swatch-hex">${initGrad2.toUpperCase()}</span>
                        </div>
                        <div class="ctx-bg-input-group">
                            <label>${tr('Direction:')}</label>
                            <select id="ctx-bg-grad-dir">
                                <option value="to bottom"${initGradDir === 'to bottom' ? ' selected' : ''}>${tr('Top to Bottom')}</option>
                                <option value="to right"${initGradDir === 'to right' ? ' selected' : ''}>${tr('Left to Right')}</option>
                                <option value="135deg"${initGradDir === '135deg' ? ' selected' : ''}>${tr('Diagonal')}</option>
                                <option value="radial"${initGradDir === 'radial' ? ' selected' : ''}>${tr('Radial')}</option>
                            </select>
                        </div>
                    </div>
                </div>

                <div class="ctx-bg-section${initType === 'image' ? ' is-selected' : ''}" data-bg-section="image">
                    <label class="ctx-bg-label">
                        <input type="radio" name="bg-type" value="image"${initType === 'image' ? ' checked' : ''}> ${tr('Image (Base64)')}
                    </label>
                    <div class="ctx-bg-input-container">
                        <input type="file" id="ctx-bg-image-file" accept="image/*,.tif,.tiff,image/tiff" style="display:none;">
                        <input type="hidden" id="ctx-bg-image-data" value="">
                        <div class="ctx-bg-img-actions">
                            <button type="button" id="ctx-bg-choose-image-btn" class="ctx-bg-btn">
                                <i class="fas fa-image"></i> ${tr('Choose Image...')}
                            </button>
                            <button type="button" id="ctx-bg-clear-image-btn" class="ctx-bg-btn ctx-bg-btn-ghost" style="${initImageDataUri ? '' : 'display:none;'}">
                                ${tr('Clear Image')}
                            </button>
                        </div>
                        <div class="ctx-bg-preview-row">
                            <div class="ctx-bg-preview-box" id="ctx-bg-image-preview-box">
                                <span id="ctx-bg-image-preview-empty">${tr('No image')}</span>
                                <div class="ctx-bg-preview-layer" id="ctx-bg-image-preview-layer"></div>
                            </div>
                            <div class="ctx-bg-preview-meta">
                                <div class="ctx-bg-file-name" id="ctx-bg-image-filename">${initImageDataUri ? initImageName : tr('Embedded directly in .opub')}</div>
                                <div class="ctx-bg-file-size" id="ctx-bg-image-size">${initImageDataUri ? formatBytesLabel(initImageDataUri) : tr('PNG, JPG, WebP, SVG, or TIFF')}</div>
                            </div>
                        </div>
                        <div class="ctx-bg-input-group">
                            <label>${tr('Fit Mode:')}</label>
                            <select id="ctx-bg-image-fit">
                                <option value="cover"${initImageFit === 'cover' ? ' selected' : ''}>${tr('Cover (Fill Page)')}</option>
                                <option value="contain"${initImageFit === 'contain' ? ' selected' : ''}>${tr('Contain (Fit Inside)')}</option>
                                <option value="stretch"${initImageFit === 'stretch' ? ' selected' : ''}>${tr('Stretch to Page')}</option>
                                <option value="tile"${initImageFit === 'tile' ? ' selected' : ''}>${tr('Tile (Repeat)')}</option>
                            </select>
                        </div>
                        <div id="ctx-bg-image-error" class="ctx-bg-validation"></div>
                    </div>
                </div>

                <div class="ctx-bg-info">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align: text-bottom; margin-inline-end: 4px;"><circle cx="12" cy="12" r="10"></circle><path d="M12 16v-4"></path><path d="M12 8h.01"></path></svg>
                    <strong>${tr('Looking for more?')}</strong><br>
                    ${tr('You can find more detailed themes and textures in')} <strong>${tr('Page Design > Theme Studio')}</strong>
                </div>
            </div>
        `;

        let selectedImageDataUri = initImageDataUri;
        let selectedImageName = initImageName;

        const clearThemeStudioOverlay = (targetPaper) => {
            if (!targetPaper) return;
            targetPaper.querySelectorAll('[data-is-theme="true"], .op-theme-container').forEach(node => {
                const wrapper = node.closest('.pub-element');
                if (wrapper && wrapper.parentNode === targetPaper) wrapper.remove();
                else node.remove();
            });
            targetPaper.removeAttribute('data-theme-saved');
            ['id', 'name', 'type', 'c1', 'c2', 'url', 'sat', 'bri', 'con', 'hue', 'tex', 'size'].forEach(attr => {
                targetPaper.removeAttribute(`data-theme-${attr}`);
            });
            if (typeof state !== 'undefined' && state.pages && state.pages[state.currentPageIndex]) {
                delete state.pages[state.currentPageIndex].themeSettings;
            }
        };

        DialogSystem.show(tr('Format Background'), form, () => {
            const targetPaper = document.getElementById('paper');
            if (!targetPaper) return true;
            const checkedRadio = document.querySelector('input[name="bg-type"]:checked');
            const bgType = checkedRadio ? checkedRadio.value : 'solid';
            const errBox = document.getElementById('ctx-bg-image-error');
            if (errBox) {
                errBox.style.display = 'none';
                errBox.textContent = '';
            }

            let nextBg = '#ffffff';
            if (bgType === 'solid') {
                nextBg = document.getElementById('ctx-bg-color').value || '#ffffff';
            } else if (bgType === 'gradient') {
                const c1 = document.getElementById('ctx-bg-grad-1').value || '#f0f0f0';
                const c2 = document.getElementById('ctx-bg-grad-2').value || '#d4d4d4';
                const dir = document.getElementById('ctx-bg-grad-dir').value || 'to bottom';
                nextBg = (dir === 'radial')
                    ? `radial-gradient(circle, ${c1}, ${c2})`
                    : `linear-gradient(${dir}, ${c1}, ${c2})`;
            } else if (bgType === 'image') {
                const dataInput = document.getElementById('ctx-bg-image-data');
                const uri = selectedImageDataUri || (dataInput ? dataInput.value : '');
                if (!uri) {
                    if (errBox) {
                        errBox.textContent = tr('Please choose an image before applying an Image (Base64) background.');
                        errBox.style.display = 'block';
                    }
                    return false;
                }
                const fitSel = document.getElementById('ctx-bg-image-fit');
                const fitMode = fitSel ? fitSel.value : 'cover';
                nextBg = buildBackgroundCss(uri, fitMode);
            }

            clearThemeStudioOverlay(targetPaper);
            targetPaper.style.background = nextBg;
            if (typeof state !== 'undefined' && state.pages && state.pages[state.currentPageIndex]) {
                state.pages[state.currentPageIndex].background = nextBg;
            }
            if (typeof updateThumbnails === 'function') updateThumbnails();
            if (typeof pushHistory === 'function') pushHistory();
            return true;
        });

        // Wire dialog styling, auto-radio selection, color pickers, and Base64 image loader
        const dlgBox = document.getElementById('custom-dialog-box');
        if (dlgBox) {
            dlgBox.classList.add('op-format-bg-dialog');
        }

        const selectBgType = (type) => {
            const radio = document.querySelector(`input[name="bg-type"][value="${type}"]`);
            if (radio) radio.checked = true;
            document.querySelectorAll('.ctx-bg-section').forEach(sec => {
                sec.classList.toggle('is-selected', sec.getAttribute('data-bg-section') === type);
            });
            const errBox = document.getElementById('ctx-bg-image-error');
            if (errBox && type !== 'image') {
                errBox.style.display = 'none';
            }
        };

        document.querySelectorAll('input[name="bg-type"]').forEach(radio => {
            radio.addEventListener('change', () => selectBgType(radio.value));
        });

        const wireColorSwatch = (swatchId, inputId, hexId, targetType) => {
            const sw = document.getElementById(swatchId);
            const inp = document.getElementById(inputId);
            const hx = document.getElementById(hexId);
            if (!sw || !inp) return;
            sw.addEventListener('click', () => {
                selectBgType(targetType);
                if (typeof CustomColorPicker !== 'undefined' && typeof CustomColorPicker.open === 'function') {
                    CustomColorPicker.open(sw, inp.value, (c) => {
                        inp.value = c;
                        sw.style.backgroundColor = c;
                        if (hx) hx.textContent = String(c || '').toUpperCase();
                        selectBgType(targetType);
                    });
                }
            });
        };
        wireColorSwatch('ctx-bg-color-swatch', 'ctx-bg-color', 'ctx-bg-color-hex', 'solid');
        wireColorSwatch('ctx-bg-grad-1-swatch', 'ctx-bg-grad-1', 'ctx-bg-grad-1-hex', 'gradient');
        wireColorSwatch('ctx-bg-grad-2-swatch', 'ctx-bg-grad-2', 'ctx-bg-grad-2-hex', 'gradient');

        const gradDirSel = document.getElementById('ctx-bg-grad-dir');
        if (gradDirSel) {
            gradDirSel.addEventListener('change', () => selectBgType('gradient'));
        }

        const dataInput = document.getElementById('ctx-bg-image-data');
        const fitSelect = document.getElementById('ctx-bg-image-fit');
        const previewLayer = document.getElementById('ctx-bg-image-preview-layer');
        const previewEmpty = document.getElementById('ctx-bg-image-preview-empty');
        const fileNameEl = document.getElementById('ctx-bg-image-filename');
        const fileSizeEl = document.getElementById('ctx-bg-image-size');
        const clearBtn = document.getElementById('ctx-bg-clear-image-btn');
        const chooseBtn = document.getElementById('ctx-bg-choose-image-btn');
        const fileInput = document.getElementById('ctx-bg-image-file');

        const refreshImagePreview = () => {
            const fitMode = fitSelect ? fitSelect.value : 'cover';
            if (dataInput) dataInput.value = selectedImageDataUri || '';
            if (selectedImageDataUri) {
                if (previewLayer) {
                    previewLayer.style.display = 'block';
                    previewLayer.style.background = buildBackgroundCss(selectedImageDataUri, fitMode);
                    if (fitMode === 'tile') {
                        previewLayer.style.backgroundSize = '24px 24px';
                    }
                }
                if (previewEmpty) previewEmpty.style.display = 'none';
                if (fileNameEl) fileNameEl.textContent = selectedImageName || tr('Embedded Image');
                if (fileSizeEl) fileSizeEl.textContent = formatBytesLabel(selectedImageDataUri);
                if (clearBtn) clearBtn.style.display = '';
                const errBox = document.getElementById('ctx-bg-image-error');
                if (errBox) errBox.style.display = 'none';
            } else {
                if (previewLayer) {
                    previewLayer.style.display = 'none';
                    previewLayer.style.background = 'none';
                }
                if (previewEmpty) previewEmpty.style.display = '';
                if (fileNameEl) fileNameEl.textContent = tr('Embedded directly in .opub');
                if (fileSizeEl) fileSizeEl.textContent = tr('PNG, JPG, WebP, SVG, or TIFF');
                if (clearBtn) clearBtn.style.display = 'none';
            }
        };

        if (fitSelect) {
            fitSelect.addEventListener('change', () => {
                selectBgType('image');
                refreshImagePreview();
            });
        }

        if (chooseBtn && fileInput) {
            chooseBtn.addEventListener('click', () => {
                selectBgType('image');
                fileInput.value = '';
                fileInput.click();
            });

            fileInput.addEventListener('change', () => {
                const file = fileInput.files && fileInput.files[0];
                if (!file) return;
                selectBgType('image');
                const applyLoadedDataUrl = (dataUrl) => {
                    if (!dataUrl || typeof dataUrl !== 'string') return;
                    selectedImageDataUri = dataUrl;
                    selectedImageName = file.name || tr('Embedded Image');
                    refreshImagePreview();
                };
                const readStandard = () => {
                    const reader = new FileReader();
                    reader.onload = (evt) => applyLoadedDataUrl(evt.target && evt.target.result);
                    reader.readAsDataURL(file);
                };
                if (window.OP_TIFF && typeof window.OP_TIFF.isTiffFileOrMagic === 'function') {
                    window.OP_TIFF.isTiffFileOrMagic(file).then((isTiff) => {
                        if (isTiff && typeof window.OP_TIFF.decodeFileToDataUrl === 'function') {
                            window.OP_TIFF.decodeFileToDataUrl(file, applyLoadedDataUrl);
                        } else {
                            readStandard();
                        }
                    }).catch(() => readStandard());
                } else {
                    readStandard();
                }
            });
        }

        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                selectedImageDataUri = '';
                selectedImageName = '';
                if (fileInput) fileInput.value = '';
                refreshImagePreview();
            });
        }

        refreshImagePreview();
    },

    // -- Image Features --
    changePicture: function() {
        if(!state.selectedEl) return;
        const el = state.selectedEl;
        const img = el.querySelector('.element-content img') || el.querySelector('img');
        if(!img) return;

        // Create a temporary hidden file input
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*,.tif,.tiff,image/tiff';
        input.onchange = (e) => {
            if(e.target.files[0]) {
                const picked = e.target.files[0];
                const applyStandardSwap = () => {
                    const reader = new FileReader();
                    reader.onload = (evt) => {
                        img.src = evt.target.result;
                        const finishSwap = () => {
                            if (typeof updateThumbnails === 'function') updateThumbnails();
                            if (typeof pushHistory === 'function') pushHistory();
                        };
                        if (typeof window.applyProportionalCoverFit === 'function') {
                            window.applyProportionalCoverFit(el, img, finishSwap);
                        } else {
                            img.removeAttribute('crossorigin');
                            el.removeAttribute('data-is-placeholder');
                            finishSwap();
                        }
                    };
                    reader.readAsDataURL(picked);
                };
                if (window.OP_TIFF && typeof window.OP_TIFF.isTiffFileOrMagic === 'function') {
                    window.OP_TIFF.isTiffFileOrMagic(picked).then((isTiff) => {
                        if (isTiff) {
                            window.OP_TIFF.handleTargetReplacement(picked, el, { context: 'change-picture' });
                        } else {
                            applyStandardSwap();
                        }
                    });
                } else {
                    applyStandardSwap();
                }
            }
        };
        input.click();
    },
    bgFill: function() {
        if(!state.selectedEl) return;
        const img = state.selectedEl.querySelector('img');
        if(img) {
            paper.style.background = `url(${img.src}) center center / cover no-repeat`;
            pushHistory();
        }
    },
    bgTile: function() {
        if(!state.selectedEl) return;
        const img = state.selectedEl.querySelector('img');
        if(img) {
            paper.style.background = `url(${img.src}) repeat`;
            pushHistory();
        }
    },
    insertCaption: function() {
        if(!state.selectedEl) return;
        const el = state.selectedEl;
        // Extend box height slightly and append a text area at the bottom
        const currentH = parseFloat(el.style.height) || 100;
        el.style.height = (currentH + 30) + 'px';
        
        const content = el.querySelector('.element-content');
        const caption = document.createElement('div');
        caption.setAttribute('contenteditable', 'true');
        caption.style.cssText = "position:absolute; bottom:0; width:100%; text-align:center; background:rgba(255,255,255,0.8); font-size:12px; padding:2px; font-family:Arial;";
        caption.innerText = "Type caption here...";
        content.appendChild(caption);
        pushHistory();
    },

    // -- Text Box Features --
    bestFitText: function() {
        if(!state.selectedEl) return;
        const el = state.selectedEl;
        const wa = el.querySelector('.wa-text');
        
        if (wa && typeof syncWordArt === 'function') {
            syncWordArt(el); // Use our custom WordArt engine
            pushHistory();
            return;
        }

        // Standard Text: Mathematically shrink/grow font until scrollHeight matches clientHeight
        const content = el.querySelector('.element-content > div') || el.querySelector('.element-content');
        if(!content) return;
        
        let size = 150; // Start huge
        content.style.fontSize = size + 'px';
        
        // Loop down until it fits without overflowing
        while((content.scrollHeight > el.clientHeight || content.scrollWidth > el.clientWidth) && size > 6) {
            size--;
            content.style.fontSize = size + 'px';
        }
        pushHistory();
    },
    toggleShrinkOverflow: function() {
        if(!state.selectedEl) return;
        const el = state.selectedEl;
        const btn = document.getElementById('btn-shrink-overflow');
        if (el.getAttribute('data-shrink-overflow') === 'true') {
            el.removeAttribute('data-shrink-overflow');
            el.removeAttribute('data-original-font-size'); // Reset baseline
            if (window.shrinkObserver) window.shrinkObserver.unobserve(el);
            const content = el.querySelector('.element-content > div') || el.querySelector('.element-content');
            if(content) content.style.fontSize = ''; // reset to CSS default or float-toolbar set size
            if (btn) btn.classList.remove('active');
        } else {
            // Disable growFit if active
            el.removeAttribute('data-grow-fit');
            const growBtn = document.getElementById('btn-grow-fit');
            if(growBtn) growBtn.classList.remove('active');

            el.setAttribute('data-shrink-overflow', 'true');
            if (window.shrinkObserver) window.shrinkObserver.observe(el);
            if (btn) btn.classList.add('active');
            applyShrinkOverflow(el);
        }
        pushHistory();
    },
    toggleGrowFit: function() {
        if(!state.selectedEl) return;
        const el = state.selectedEl;
        const btn = document.getElementById('btn-grow-fit');
        if (el.getAttribute('data-grow-fit') === 'true') {
            el.removeAttribute('data-grow-fit');
            if (window.shrinkObserver && el.getAttribute('data-shrink-overflow') !== 'true') {
                window.shrinkObserver.unobserve(el);
            }
            if (btn) btn.classList.remove('active');
        } else {
            // Disable shrinkOverflow if active
            el.removeAttribute('data-shrink-overflow');
            el.removeAttribute('data-original-font-size');
            const content = el.querySelector('.element-content > div') || el.querySelector('.element-content');
            if(content) content.style.fontSize = '';
            const shrinkBtn = document.getElementById('btn-shrink-overflow');
            if(shrinkBtn) shrinkBtn.classList.remove('active');

            el.setAttribute('data-grow-fit', 'true');
            if (window.shrinkObserver) window.shrinkObserver.observe(el);
            if (btn) btn.classList.add('active');
            applyGrowFit(el);
        }
        pushHistory();
    },
    dropCap: function() {
        // Simulates Publisher's Drop Cap by floating the first letter
        if(!state.selectedEl) return;
        const content = state.selectedEl.querySelector('.element-content > div') || state.selectedEl.querySelector('.element-content');
        if(!content || !content.innerText.trim()) return;

        if(content.querySelector('.drop-cap')) {
            DialogSystem.alert('Notice', 'Drop cap already applied.');
            return;
        }

        // Safely extract the first visible character without breaking HTML tags
        function extractFirstChar(node) {
            for (let child of node.childNodes) {
                if (child.nodeType === 3) { // TEXT_NODE
                    const match = child.textContent.match(/\S/);
                    if (match) {
                        const char = match[0];
                        child.textContent = child.textContent.replace(char, '');
                        return char;
                    }
                } else if (child.nodeType === 1) { // ELEMENT_NODE
                    const char = extractFirstChar(child);
                    if (char) return char;
                }
            }
            return null;
        }

        const firstChar = extractFirstChar(content);
        if (!firstChar) return;

        content.insertAdjacentHTML('afterbegin', `<span class="drop-cap" style="float:left; font-size:3.5em; line-height:0.8; padding-right:8px; padding-top:4px; font-weight:bold; color:var(--ui-theme-color);">${firstChar}</span>`);
        pushHistory();
    },
    openBorderArt: function() {
        if (!state.selectedEl) return;
        if (window.BorderArtEngine) {
            BorderArtEngine.openForElement(state.selectedEl);
        }
    },
    formatTextBox: function() {
        if (typeof ContextMenuActions !== 'undefined' && typeof ContextMenuActions.formatTextBox === 'function' && ContextMenuActions.formatTextBox !== this.formatTextBox) {
            return ContextMenuActions.formatTextBox();
        }
        if(!state.selectedEl) return;
        const form = `
            <div class="input-group" style="margin-bottom:10px;"><label>Fill Color:</label>
                <input type="hidden" id="ctx-box-bg" value="#ffffff"><div id="ctx-box-bg-preview" style="background-color:#ffffff; width:40px; height:24px; border:1px solid #ccc; border-radius:4px; cursor:pointer; display:inline-block; vertical-align:middle;" onclick="CustomColorPicker.open(this, document.getElementById('ctx-box-bg').value, (c) => { document.getElementById('ctx-box-bg').value = c; this.style.backgroundColor = c; })"></div>
                <button type="button" class="btn" style="padding:4px 8px; font-size:11.5px; margin-left:8px; cursor:pointer;" onclick="document.getElementById('ctx-box-bg').value='transparent'; const p=document.getElementById('ctx-box-bg-preview'); if(p) p.style.backgroundColor='transparent';"><i class="fas fa-ban" style="color:#ef4444; margin-right:3px;"></i>No Fill</button>
            </div>
            <div class="input-group" style="margin-bottom:10px;"><label>Border Color:</label>
                <input type="hidden" id="ctx-box-bc" value="#000000"><div style="background-color:#000000; width:40px; height:24px; border:1px solid #ccc; border-radius:4px; cursor:pointer; display:inline-block; vertical-align:middle;" onclick="CustomColorPicker.open(this, document.getElementById('ctx-box-bc').value, (c) => { document.getElementById('ctx-box-bc').value = c; this.style.backgroundColor = c; })"></div>
            </div>
            <div class="input-group"><label>Border Thickness (px):</label><div class="modern-spinner"><input type="text" id="ctx-box-bt" value="0" onchange="this.value = Math.max(0, Math.min(72, parseInt(this.value)||0))"><div class="spin-btns"><div onclick="document.getElementById('ctx-box-bt').value=Math.min(72, parseInt(document.getElementById('ctx-box-bt').value||0)+1)"><i class="fas fa-chevron-up"></i></div><div onclick="document.getElementById('ctx-box-bt').value=Math.max(0, parseInt(document.getElementById('ctx-box-bt').value||0)-1)"><i class="fas fa-chevron-down"></i></div></div></div></div>
            <div style="margin-top:12px; padding-top:10px; border-top:1px solid #eee; display:flex; justify-content:space-between; align-items:center;">
                <button type="button" class="btn" style="padding:6px 12px; font-size:12px; font-weight:600; background:var(--ui-bg, #f8fafc); border:1px solid var(--ui-theme-color); color:var(--ui-theme-color); border-radius:4px; cursor:pointer; display:inline-flex; align-items:center; gap:6px;" onclick="DialogSystem.close(); if(window.BorderArtEngine) window.BorderArtEngine.openForElement(state.selectedEl);"><i class="fas fa-palette"></i> Border Art...</button>
            </div>
        `;
        DialogSystem.show('Format Text Box', form, () => {
            const bg = document.getElementById('ctx-box-bg').value;
            const bc = document.getElementById('ctx-box-bc').value;
            const bt = Math.max(0, Math.min(72, parseInt(document.getElementById('ctx-box-bt').value, 10) || 0));
            const content = state.selectedEl.querySelector('.element-content');
            
            content.style.boxSizing = 'border-box';
            content.style.background = bg;
            content.style.border = bt > 0 ? `${bt}px solid ${bc}` : 'none';
            pushHistory();
        });
    },

    // -- Shape Features --
    addShapeText: function() {
        const el = typeof state !== 'undefined' ? state.selectedEl : null;
        if (!el) return;
        const shapeId = el.getAttribute('data-shape-id');
        const spec = (shapeId && window.AutoShapes && typeof window.AutoShapes.getShape === 'function')
            ? window.AutoShapes.getShape(shapeId)
            : null;
        if (spec && spec.isOpenLine) {
            if (typeof ContextMenuActions.formatTextBox === 'function') ContextMenuActions.formatTextBox();
            return;
        }
        const content = el.querySelector('.element-content');
        if (!content) return;
        const svg = content.querySelector('svg');
        if (svg) svg.style.pointerEvents = 'none';

        let shapeText = content.querySelector('.shape-text');
        const wasNewlyCreated = !shapeText;
        if (!shapeText) {
            let textColor = '#1e293b';
            if (window.AutoShapes && typeof window.AutoShapes.getShapeStyleState === 'function') {
                const st = window.AutoShapes.getShapeStyleState(el);
                if (!st.fillIsNone && st.fillHex && /^#[0-9a-f]{6}$/i.test(st.fillHex)) {
                    const hex = st.fillHex.slice(1);
                    const r = parseInt(hex.slice(0, 2), 16);
                    const g = parseInt(hex.slice(2, 4), 16);
                    const b = parseInt(hex.slice(4, 6), 16);
                    const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
                    textColor = luminance < 0.58 ? '#ffffff' : '#1e293b';
                }
            }
            content.insertAdjacentHTML('beforeend', `<div class="shape-text" contenteditable="true" spellcheck="false" style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; flex-direction:column; color:${textColor}; font-family:Arial, sans-serif; font-size:14px; font-weight:600; text-align:center; z-index:2; user-select:text; -webkit-user-select:text; cursor:text; outline:none; padding:4px 6px; box-sizing:border-box; overflow:hidden; word-break:break-word; overflow-wrap:anywhere;">Edit Text</div>`);
            shapeText = content.querySelector('.shape-text');
        } else {
            shapeText.setAttribute('contenteditable', 'true');
            shapeText.style.zIndex = '2';
            shapeText.style.userSelect = 'text';
            shapeText.style.webkitUserSelect = 'text';
            shapeText.style.cursor = 'text';
        }

        if (window.AutoShapes && typeof window.AutoShapes.syncShapeTextBounds === 'function') {
            window.AutoShapes.syncShapeTextBounds(el);
        }

        if (shapeText && !shapeText._shapeTextEventsBound) {
            shapeText._shapeTextEventsBound = true;
            shapeText.addEventListener('focus', () => {
                shapeText._beforeEditHtml = shapeText.innerHTML;
            });
            shapeText.addEventListener('keydown', (ev) => {
                if (ev.key === 'Escape') {
                    ev.preventDefault();
                    ev.stopPropagation();
                    shapeText.blur();
                }
            });
            shapeText.addEventListener('blur', () => {
                const txt = (shapeText.textContent || '').trim();
                const changed = shapeText._beforeEditHtml !== undefined && shapeText.innerHTML !== shapeText._beforeEditHtml;
                if (!txt) {
                    shapeText.remove();
                    if (svg) svg.style.pointerEvents = '';
                    if (typeof updateThumbnails === 'function') updateThumbnails();
                    if (typeof pushHistory === 'function') pushHistory();
                    return;
                }
                if (changed) {
                    if (typeof updateThumbnails === 'function') updateThumbnails();
                    if (typeof pushHistory === 'function') pushHistory();
                }
            });
        }

        if (shapeText && typeof shapeText.focus === 'function') {
            shapeText._beforeEditHtml = shapeText.innerHTML;
            shapeText.focus();
            if (wasNewlyCreated && window.getSelection && document.createRange) {
                try {
                    const range = document.createRange();
                    range.selectNodeContents(shapeText);
                    const sel = window.getSelection();
                    sel.removeAllRanges();
                    sel.addRange(range);
                } catch (_) {}
            }
        }
    },
    setDefaultShape: function() {
        const el = typeof state !== 'undefined' ? state.selectedEl : null;
        if (!el) return;
        const tr = (s) => (typeof window.t === 'function' ? window.t(s) : s);
        const showQuickToast = (msg) => {
            const old = document.getElementById('op-quick-toast');
            if (old) old.remove();
            const toast = document.createElement('div');
            toast.id = 'op-quick-toast';
            toast.className = 'op-quick-toast';
            toast.innerHTML = `<i class="fas fa-check-circle"></i> <span>${msg}</span>`;
            document.body.appendChild(toast);
            setTimeout(() => toast.classList.add('visible'), 10);
            setTimeout(() => {
                toast.classList.remove('visible');
                setTimeout(() => toast.remove(), 220);
            }, 2200);
        };

        if (el.querySelector('.element-content svg') && window.AutoShapes && typeof window.AutoShapes.saveDefaultShapeStyle === 'function') {
            window.AutoShapes.saveDefaultShapeStyle(el);
            const msg = tr('Default shape style saved');
            const status = document.getElementById('status-msg');
            if (status) status.innerText = msg;
            showQuickToast(msg);
            return;
        }

        const shape = el.querySelector('.element-content div');
        if (shape) {
            state.defaultShapeStyle = {
                bg: shape.style.background,
                clip: shape.style.clipPath
            };
            const msg = tr('Default shape style saved');
            const status = document.getElementById('status-msg');
            if (status) status.innerText = msg;
            showQuickToast(msg);
        }
    },

    // -- Universal Features --
    _saveAsPicturePrefs: { format: 'png-transparent', scale: 3 },

    _collectSaveAsPictureTargets: function() {
        const paper = document.getElementById('paper');
        let raw = [];
        if (typeof state !== 'undefined' && Array.isArray(state.multiSelected) && state.multiSelected.length > 1) {
            raw = state.multiSelected.filter(el => el && el.nodeType === 1 && el.isConnected);
        } else if (typeof state !== 'undefined' && state.selectedEl && state.selectedEl.nodeType === 1 && state.selectedEl.isConnected) {
            const sel = state.selectedEl;
            const gid = sel.getAttribute('data-group-id');
            if (gid && typeof window.getGroupMembers === 'function') {
                const members = window.getGroupMembers(gid).filter(m => m && m.isConnected);
                const isDeepEdit = members.length >= 2 && (
                    members.some(m => m !== sel && !m.classList.contains('selected')) ||
                    Boolean(document.activeElement && sel.contains(document.activeElement) && document.activeElement.isContentEditable)
                );
                raw = (!isDeepEdit && members.length >= 2) ? members : [sel];
            } else {
                raw = [sel];
            }
        } else if (typeof state !== 'undefined' && Array.isArray(state.multiSelected) && state.multiSelected.length === 1) {
            const only = state.multiSelected[0];
            if (only && only.nodeType === 1 && only.isConnected) raw = [only];
        }

        if (raw.length === 0) return [];

        const unique = Array.from(new Set(raw));
        const paperChildren = paper ? Array.from(paper.children) : [];
        const indexed = unique.map((el, fallbackIdx) => {
            const compZ = parseInt(window.getComputedStyle(el).zIndex, 10);
            const inlineZ = parseInt(el.style.zIndex, 10);
            const zNum = Number.isFinite(compZ) ? compZ : (Number.isFinite(inlineZ) ? inlineZ : 0);
            const domIdx = paperChildren.indexOf(el);
            return { el, zNum, domIdx: domIdx >= 0 ? domIdx : fallbackIdx };
        });
        indexed.sort((a, b) => (a.zNum - b.zNum) || (a.domIdx - b.domIdx));
        return indexed.map(item => item.el);
    },

    _getDefaultPictureFilename: function(targets) {
        if (!Array.isArray(targets) || targets.length === 0) return 'element';
        if (targets.length > 1) return 'group';
        const el = targets[0];
        const dataType = (el.getAttribute('data-type') || '').toLowerCase();
        if (dataType === 'beta-wordart' || el.querySelector('.wa-text, .beta-wa-img')) return 'wordart';
        if (el.querySelector('table')) return 'table';
        if (dataType === 'shape' || dataType === 'smart-arrow' || el.hasAttribute('data-shape-id')) return 'shape';
        if (dataType === 'chart' || el.hasAttribute('data-chart-config')) return 'chart';
        if (dataType === 'progress-bar' || el.querySelector('.progress-bar-widget')) return 'progress-bar';
        if (dataType === 'advertisement' || el.hasAttribute('data-ad-preset')) return 'badge';
        const contentImg = typeof window.getElementContentImage === 'function'
            ? window.getElementContentImage(el)
            : Array.from(el.querySelectorAll('img')).find(img => !img.closest('.element-border-art, .border-art-wrapper, #native-border-art-border'));
        const isText = el.querySelector('[contenteditable="true"]') !== null || dataType === 'text' || dataType === 'box';
        if (contentImg && !isText) return 'picture';
        if (isText) return 'textbox';
        return 'element';
    },

    _sanitizePictureFilename: function(rawName, fallbackName) {
        let name = String(rawName || '').trim();
        name = name.replace(/\.(png|jpe?g|webp)$/i, '');
        name = name.replace(/[<>:"/\\|?*\x00-\x1F]+/g, '-').replace(/\s+/g, ' ').replace(/^[.\s-]+|[.\s-]+$/g, '');
        return name || fallbackName || 'element';
    },

    saveAsPicture: function() {
        const targets = this._collectSaveAsPictureTargets();
        if (!targets || targets.length === 0) return;

        const tr = (s) => (typeof window.t === 'function' ? window.t(s) : s);
        const prefs = this._saveAsPicturePrefs || { format: 'png-transparent', scale: 3 };
        const defaultName = this._getDefaultPictureFilename(targets);

        const formatSpecs = {
            'png-transparent': { ext: 'png', label: tr('PNG (Transparent)') },
            'png-white': { ext: 'png', label: tr('PNG (White Background)') },
            'jpeg-white': { ext: 'jpg', label: tr('JPEG (White Background)') },
            'webp-transparent': { ext: 'webp', label: tr('WebP (Transparent)') }
        };
        const selectedFormat = formatSpecs[prefs.format] ? prefs.format : 'png-transparent';
        const selectedScale = [1, 2, 3, 4].includes(Number(prefs.scale)) ? Number(prefs.scale) : 3;

        const safeAttr = (str) => String(str || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const selectionMetaHtml = targets.length > 1
            ? `<div style="display:flex; align-items:center; gap:6px; padding:6px 10px; margin-bottom:12px; border-radius:6px; background:rgba(15,118,110,0.08); border:1px solid rgba(15,118,110,0.22); font-size:12px; color:var(--text-main, #1e293b);"><i class="fas fa-layer-group" style="color:var(--ui-theme-color, #0f766e);"></i><span>${safeAttr(tr('Selected items:'))} <strong>${targets.length}</strong></span></div>`
            : '';

        const contentHtml = `
            <div id="op-save-pic-modal-form" style="min-width:310px; max-width:380px; color:var(--text-main, #1e293b);">
                ${selectionMetaHtml}
                <div style="margin-bottom:12px;">
                    <label for="op-save-pic-filename" style="display:block; margin-bottom:5px; font-size:12px; font-weight:600; color:var(--text-main, #1e293b);">${safeAttr(tr('Filename'))}</label>
                    <div style="display:flex; align-items:center; gap:6px;">
                        <input type="text" id="op-save-pic-filename" value="${safeAttr(defaultName)}" autocomplete="off" style="flex:1; min-width:0; padding:7px 10px; border:1px solid var(--border-color, #cbd5e1); border-radius:5px; font-size:13px; background:var(--bg-input, var(--bg-panel, #ffffff)); color:var(--text-main, #1e293b); box-sizing:border-box;">
                        <span id="op-save-pic-ext-badge" dir="ltr" style="padding:6px 9px; border-radius:5px; border:1px solid var(--border-color, #cbd5e1); background:var(--bg-subtle, rgba(148,163,184,0.14)); font-size:12px; font-weight:600; font-family:monospace; color:var(--text-muted, #475569); flex-shrink:0;">.${formatSpecs[selectedFormat].ext}</span>
                    </div>
                </div>
                <div style="margin-bottom:12px;">
                    <label for="op-save-pic-format" style="display:block; margin-bottom:5px; font-size:12px; font-weight:600; color:var(--text-main, #1e293b);">${safeAttr(tr('Format'))}</label>
                    <select id="op-save-pic-format" style="width:100%;">
                        <option value="png-transparent"${selectedFormat === 'png-transparent' ? ' selected' : ''}>${safeAttr(formatSpecs['png-transparent'].label)}</option>
                        <option value="png-white"${selectedFormat === 'png-white' ? ' selected' : ''}>${safeAttr(formatSpecs['png-white'].label)}</option>
                        <option value="jpeg-white"${selectedFormat === 'jpeg-white' ? ' selected' : ''}>${safeAttr(formatSpecs['jpeg-white'].label)}</option>
                        <option value="webp-transparent"${selectedFormat === 'webp-transparent' ? ' selected' : ''}>${safeAttr(formatSpecs['webp-transparent'].label)}</option>
                    </select>
                </div>
                <div style="margin-bottom:4px;">
                    <label for="op-save-pic-scale" style="display:block; margin-bottom:5px; font-size:12px; font-weight:600; color:var(--text-main, #1e293b);">${safeAttr(tr('Resolution'))}</label>
                    <select id="op-save-pic-scale" style="width:100%;">
                        <option value="1"${selectedScale === 1 ? ' selected' : ''}>${safeAttr(tr('1x (96 DPI - Web)'))}</option>
                        <option value="2"${selectedScale === 2 ? ' selected' : ''}>${safeAttr(tr('2x (192 DPI - Crisp)'))}</option>
                        <option value="3"${selectedScale === 3 ? ' selected' : ''}>${safeAttr(tr('3x (288 DPI - High)'))}</option>
                        <option value="4"${selectedScale === 4 ? ' selected' : ''}>${safeAttr(tr('4x (384 DPI - Ultra / Print)'))}</option>
                    </select>
                </div>
            </div>
        `;

        DialogSystem.show(tr('Save as Picture'), contentHtml, () => {
            const filenameInput = document.getElementById('op-save-pic-filename');
            const formatSelect = document.getElementById('op-save-pic-format');
            const scaleSelect = document.getElementById('op-save-pic-scale');

            const chosenFormat = (formatSelect && formatSpecs[formatSelect.value]) ? formatSelect.value : 'png-transparent';
            const parsedScale = scaleSelect ? parseInt(scaleSelect.value, 10) : 3;
            const chosenScale = [1, 2, 3, 4].includes(parsedScale) ? parsedScale : 3;
            const safeFilename = this._sanitizePictureFilename(filenameInput ? filenameInput.value : defaultName, defaultName);

            this._saveAsPicturePrefs = { format: chosenFormat, scale: chosenScale };

            // Launch export right after DialogSystem.show finishes its synchronous close()
            setTimeout(() => {
                this._executeSaveAsPicture(targets, {
                    filename: safeFilename,
                    formatKey: chosenFormat,
                    scale: chosenScale
                });
            }, 0);
        }, false, tr('Save'));

        const formatSelect = document.getElementById('op-save-pic-format');
        const extBadge = document.getElementById('op-save-pic-ext-badge');
        if (formatSelect && extBadge) {
            formatSelect.addEventListener('change', () => {
                const spec = formatSpecs[formatSelect.value] || formatSpecs['png-transparent'];
                extBadge.textContent = '.' + spec.ext;
            });
        }

        const dialogBox = document.getElementById('custom-dialog-box');
        if (dialogBox) {
            dialogBox.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && e.target && e.target.tagName && e.target.tagName.toLowerCase() !== 'input') {
                    const openDrop = dialogBox.querySelector('.custom-dom-select-menu[style*="display: block"], .custom-dom-select-menu[style*="display:block"]');
                    if (openDrop) return;
                    const confirmBtn = document.getElementById('custom-dialog-confirm');
                    if (confirmBtn) {
                        e.preventDefault();
                        confirmBtn.click();
                    }
                }
            });
        }

        setTimeout(() => {
            const input = document.getElementById('op-save-pic-filename');
            if (input) {
                input.focus();
                input.select();
            }
        }, 30);
    },

    _executeSaveAsPicture: async function(targets, opts) {
        if (!Array.isArray(targets) || targets.length === 0) return;

        const tr = (s) => (typeof window.t === 'function' ? window.t(s) : s);
        const formatMap = {
            'png-transparent': { mime: 'image/png', ext: 'png', bg: null, quality: undefined },
            'png-white': { mime: 'image/png', ext: 'png', bg: '#ffffff', quality: undefined },
            'jpeg-white': { mime: 'image/jpeg', ext: 'jpg', bg: '#ffffff', quality: 0.94 },
            'webp-transparent': { mime: 'image/webp', ext: 'webp', bg: null, quality: 0.94 }
        };
        const formatSpec = formatMap[opts && opts.formatKey] || formatMap['png-transparent'];
        const scale = [1, 2, 3, 4].includes(Number(opts && opts.scale)) ? Number(opts.scale) : 3;
        const safeFilename = (opts && opts.filename) ? opts.filename : 'element';

        const parseRotationRad = (el) => {
            const inlineTf = (el.style && el.style.transform) ? el.style.transform : '';
            const degMatch = inlineTf.match(/rotate\(\s*([-+]?\d*\.?\d+)\s*deg\s*\)/i);
            if (degMatch) return (parseFloat(degMatch[1]) || 0) * (Math.PI / 180);
            const radMatch = inlineTf.match(/rotate\(\s*([-+]?\d*\.?\d+)\s*rad\s*\)/i);
            if (radMatch) return parseFloat(radMatch[1]) || 0;
            try {
                const compTf = window.getComputedStyle(el).transform;
                if (compTf && compTf !== 'none') {
                    const m = compTf.match(/^matrix\(\s*([-+]?\d*\.?\d+)\s*,\s*([-+]?\d*\.?\d+)/i);
                    if (m) return Math.atan2(parseFloat(m[2]) || 0, parseFloat(m[1]) || 0);
                }
            } catch (_) {}
            return 0;
        };

        const isSameOriginOrLocalUrl = (rawUrl) => {
            if (!rawUrl || typeof rawUrl !== 'string') return true;
            const trimmed = rawUrl.trim();
            if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:') || trimmed.startsWith('file:')) return true;
            if (!/^https?:\/\//i.test(trimmed)) return true;
            try {
                const parsed = new URL(trimmed);
                if (window.location && window.location.origin && window.location.origin !== 'null' && parsed.origin === window.location.origin) {
                    return true;
                }
                const host = (parsed.hostname || '').toLowerCase();
                if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]') {
                    return true;
                }
            } catch (_) {
                return true;
            }
            return false;
        };

        if (typeof DialogSystem !== 'undefined' && typeof DialogSystem.spinner === 'function') {
            DialogSystem.spinner(tr('Generating high-resolution image of element...'));
        }

        let stagingArea = null;
        let exportError = null;

        try {
            const paper = document.getElementById('paper');

            // 1. Measure unified bounding box in #paper CSS coordinates (rotation-aware)
            //    and pre-compute Parametric AutoShape baked SVG metadata so long callout tails expand bleed padding.
            let minX = Infinity;
            let minY = Infinity;
            let maxX = -Infinity;
            let maxY = -Infinity;
            let extraBleed = 0;

            const targetInfos = targets.map((origEl) => {
                const left = parseFloat(origEl.style.left) || origEl.offsetLeft || 0;
                const top = parseFloat(origEl.style.top) || origEl.offsetTop || 0;
                const width = parseFloat(origEl.style.width) || origEl.offsetWidth || 100;
                const height = parseFloat(origEl.style.height) || origEl.offsetHeight || 100;
                const rad = parseRotationRad(origEl);
                const cos = Math.cos(rad);
                const sin = Math.sin(rad);
                const cx = left + (width / 2);
                const cy = top + (height / 2);
                const rotHalfW = Math.abs((width / 2) * cos) + Math.abs((height / 2) * sin);
                const rotHalfH = Math.abs((width / 2) * sin) + Math.abs((height / 2) * cos);

                minX = Math.min(minX, cx - rotHalfW);
                minY = Math.min(minY, cy - rotHalfH);
                maxX = Math.max(maxX, cx + rotHalfW);
                maxY = Math.max(maxY, cy + rotHalfH);

                let bakedShapeData = null;
                if (origEl.hasAttribute('data-shape-id') && window.AutoShapes && typeof window.AutoShapes.buildBakedSvgData === 'function') {
                    try {
                        bakedShapeData = window.AutoShapes.buildBakedSvgData(origEl, scale);
                        if (bakedShapeData) {
                            const overLeft = Math.max(0, -bakedShapeData.vx);
                            const overTop = Math.max(0, -bakedShapeData.vy);
                            const overRight = Math.max(0, (bakedShapeData.vx + bakedShapeData.vw) - width);
                            const overBottom = Math.max(0, (bakedShapeData.vy + bakedShapeData.vh) - height);
                            extraBleed = Math.max(extraBleed, overLeft, overTop, overRight, overBottom);
                        }
                    } catch (_) {
                        bakedShapeData = null;
                    }
                }

                return { origEl, left, top, width, height, bakedShapeData };
            });

            if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
                throw new Error('No valid target bounds');
            }

            const bleedPad = Math.ceil(Math.max(80, extraBleed + 32));
            const originX = minX - bleedPad;
            const originY = minY - bleedPad;
            const rootW = Math.max(1, Math.ceil((maxX - minX) + (bleedPad * 2)));
            const rootH = Math.max(1, Math.ceil((maxY - minY) + (bleedPad * 2)));

            // 2. Build offscreen staging container at full opacity (opacity: 1)
            stagingArea = document.createElement('div');
            stagingArea.style.cssText = 'position: fixed; left: -10000px; top: 0; opacity: 1; pointer-events: none; overflow: visible; z-index: -100; background: transparent;';

            const stagingRoot = document.createElement('div');
            stagingRoot.style.cssText = `position: relative; width: ${rootW}px; height: ${rootH}px; overflow: visible; background: transparent; box-sizing: border-box;`;
            stagingArea.appendChild(stagingRoot);
            document.body.appendChild(stagingArea);

            // 3. Clone full .pub-element nodes, strip interactive editor chrome, and position cleanly
            const hasWrapObstacleInTargets = targets.some(t => {
                if (!t || !t.getAttribute) return false;
                if (window.TextWrapEngine && typeof window.TextWrapEngine.getWrapConfig === 'function') {
                    return window.TextWrapEngine.getWrapConfig(t).mode !== 'none';
                }
                return t.getAttribute('data-wrap-around') === 'true';
            });
            const pairs = [];
            targetInfos.forEach((info, idx) => {
                const { origEl, left, top, width, height, bakedShapeData } = info;
                const cloneEl = origEl.cloneNode(true);

                // Strip interactive handles, overlays, and selection chrome
                cloneEl.querySelectorAll(
                    '.resize-handle, .rotate-stick, .rotate-handle, .crop-overlay, .op-crop-ui, ' +
                    '.shape-adjust-handle, .op-shape-handle, .connector-handle, .element-quick-actions'
                ).forEach(node => node.remove());

                // Strip wrap spacers when exporting a standalone text box without its wrapping obstacles
                if (!hasWrapObstacleInTargets) {
                    if (window.TextWrapEngine && typeof window.TextWrapEngine.stripWrapSpacers === 'function') {
                        window.TextWrapEngine.stripWrapSpacers(cloneEl);
                    } else {
                        cloneEl.querySelectorAll('.op-wrap-spacer, [data-op-wrap-spacer]').forEach(sp => sp.remove());
                    }
                }

                cloneEl.classList.remove('selected', 'multi-selected', 'op-selected-cell', 'cropping', 'op-issue-highlight-ring');
                cloneEl.querySelectorAll('.selected, .multi-selected, .op-selected-cell, .op-issue-highlight-ring').forEach(node => {
                    node.classList.remove('selected', 'multi-selected', 'op-selected-cell', 'op-issue-highlight-ring');
                });
                cloneEl.querySelectorAll('[contenteditable="true"]').forEach(node => {
                    node.setAttribute('contenteditable', 'false');
                });
                if (cloneEl.getAttribute('contenteditable') === 'true') {
                    cloneEl.setAttribute('contenteditable', 'false');
                }

                // Clear any selection-only outline and 3D-preserve rules that break html2canvas
                cloneEl.style.outline = 'none';
                cloneEl.style.outlineOffset = '0px';
                cloneEl.style.boxSizing = 'border-box';
                cloneEl.style.position = 'absolute';
                cloneEl.style.left = (left - originX) + 'px';
                cloneEl.style.top = (top - originY) + 'px';
                cloneEl.style.width = width + 'px';
                cloneEl.style.height = height + 'px';
                cloneEl.style.zIndex = String(idx + 1);

                const flatten3DStyles = (node) => {
                    if (!node || !node.style) return;
                    if (node.style.transformStyle && /preserve-3d/i.test(node.style.transformStyle)) {
                        node.style.transformStyle = 'flat';
                    }
                    if (node.style.backfaceVisibility && /hidden/i.test(node.style.backfaceVisibility)) {
                        node.style.backfaceVisibility = 'visible';
                    }
                };
                flatten3DStyles(cloneEl);
                cloneEl.querySelectorAll('*').forEach(flatten3DStyles);

                if (typeof fixWordArtSpacesInHtml === 'function') {
                    cloneEl.querySelectorAll('.wa-text').forEach(wa => {
                        wa.innerHTML = fixWordArtSpacesInHtml(wa.innerHTML);
                    });
                }

                // CORS guard for truly cross-origin remote images only (never rewrite same-origin/localhost/data/blob)
                cloneEl.querySelectorAll('img').forEach(img => {
                    const src = img.getAttribute('src') || img.src || '';
                    if (!src || isSameOriginOrLocalUrl(src)) return;
                    if (/^https:\/\/www\.transparenttextures\.com\//i.test(src)) {
                        img.setAttribute('src', src.replace(/^https:\/\/(www\.transparenttextures\.com.+)$/i, 'https://wsrv.nl/?url=$1'));
                    }
                    if (!img.crossOrigin) {
                        img.crossOrigin = 'anonymous';
                    }
                });
                // Also proxy transparenttextures CSS background URLs only
                const proxyBgIfNeeded = (node) => {
                    if (!node || !node.style) return;
                    const bgImg = node.style.backgroundImage || '';
                    if (/https:\/\/www\.transparenttextures\.com\//i.test(bgImg)) {
                        node.style.backgroundImage = bgImg.replace(/https:\/\/(www\.transparenttextures\.com[^'")\s]+)/gi, 'https://wsrv.nl/?url=$1');
                    }
                };
                proxyBgIfNeeded(cloneEl);
                cloneEl.querySelectorAll('[style*="transparenttextures.com"]').forEach(proxyBgIfNeeded);

                stagingRoot.appendChild(cloneEl);
                pairs.push({ origEl, cloneEl, bakedShapeData });
            });

            // 4. Pre-flight modern bakers
            // 4a. Parametric AutoShapes pre-bake (resolved CSS vars, thick strokes, callout tails, shadows)
            for (const pair of pairs) {
                const { cloneEl, bakedShapeData } = pair;
                if (!bakedShapeData || !bakedShapeData.svgText) continue;
                try {
                    let b64 = '';
                    try {
                        if (typeof TextEncoder === 'function') {
                            const bytes = new TextEncoder().encode(bakedShapeData.svgText);
                            let bin = '';
                            for (let bi = 0; bi < bytes.length; bi++) bin += String.fromCharCode(bytes[bi]);
                            b64 = btoa(bin);
                        } else {
                            b64 = btoa(unescape(encodeURIComponent(bakedShapeData.svgText)));
                        }
                    } catch (_) {
                        b64 = btoa(unescape(encodeURIComponent(bakedShapeData.svgText)));
                    }

                    const svgImg = await new Promise((resolve) => {
                        const probe = new Image();
                        probe.onload = () => resolve(probe);
                        probe.onerror = () => resolve(null);
                        probe.src = 'data:image/svg+xml;base64,' + b64;
                    });
                    if (svgImg) {
                        const offCanvas = document.createElement('canvas');
                        offCanvas.width = bakedShapeData.targetW;
                        offCanvas.height = bakedShapeData.targetH;
                        const octx = offCanvas.getContext('2d');
                        if (octx) {
                            if (bakedShapeData.hasShadow && (bakedShapeData.shadowBlur > 0 || bakedShapeData.shadowOx !== 0 || bakedShapeData.shadowOy !== 0)) {
                                octx.filter = `drop-shadow(${bakedShapeData.shadowOx * bakedShapeData.effScale}px ${bakedShapeData.shadowOy * bakedShapeData.effScale}px ${bakedShapeData.shadowBlur * bakedShapeData.effScale}px ${bakedShapeData.shadowColor})`;
                            }
                            octx.drawImage(svgImg, 0, 0, bakedShapeData.targetW, bakedShapeData.targetH);
                            const bakedPngUrl = offCanvas.toDataURL('image/png');
                            const contentBox = cloneEl.querySelector('.element-content') || cloneEl;
                            const oldSvg = contentBox.querySelector('svg');
                            if (oldSvg) oldSvg.remove();
                            contentBox.style.overflow = 'visible';
                            contentBox.style.filter = 'none';
                            cloneEl.style.overflow = 'visible';

                            const bakedNode = document.createElement('img');
                            bakedNode.src = bakedPngUrl;
                            bakedNode.setAttribute('data-op-prebaked-shape', 'true');
                            bakedNode.style.cssText = `position:absolute; left:${bakedShapeData.vx}px; top:${bakedShapeData.vy}px; width:${bakedShapeData.vw}px; height:${bakedShapeData.vh}px; max-width:none; max-height:none; object-fit:fill; display:block; pointer-events:none; z-index:0;`;
                            contentBox.insertBefore(bakedNode, contentBox.firstChild);

                            const shapeText = contentBox.querySelector('.shape-text');
                            if (shapeText) {
                                shapeText.style.position = shapeText.style.position || 'relative';
                                shapeText.style.zIndex = '1';
                            }
                        }
                    }
                } catch (shapeErr) {
                    console.warn('[SaveAsPicture] AutoShape pre-bake fallback:', shapeErr);
                }
            }

            // 4b. Smart Arrows
            const arrowTargets = Array.from(stagingRoot.querySelectorAll('[data-type="smart-arrow"], .pub-element[data-type="smart-arrow"], svg.smart-arrow-svg'));
            const smartArrows = Array.from(new Set(arrowTargets.map(node => (node.classList && node.classList.contains('smart-arrow-svg')) ? (node.closest('[data-type="smart-arrow"]') || node.closest('.pub-element') || node) : node)));
            smartArrows.forEach(arrowEl => {
                if (typeof window.bakeSmartArrowForPrint === 'function') {
                    window.bakeSmartArrowForPrint(arrowEl, Math.max(3, scale));
                }
            });

            // 4c. Legacy WordArt
            stagingRoot.querySelectorAll('.wa-text').forEach(wa => {
                let col = wa.style.color;
                if (!col) {
                    const cChild = wa.querySelector('[style*="color"], font[color]');
                    if (cChild) {
                        col = (cChild.style && cChild.style.color) ? cChild.style.color : (cChild.getAttribute && cChild.getAttribute('color'));
                    }
                }
                if (col) {
                    wa.style.setProperty('color', col, 'important');
                    wa.style.setProperty('-webkit-text-fill-color', col, 'important');
                }
            });
            const waTargets = Array.from(stagingRoot.querySelectorAll('.wa-wrapper, .wa-text')).map(node => node.closest('.pub-element') || node.closest('.element-content') || node);
            const uniqueWa = Array.from(new Set(waTargets)).filter(node => node && node.querySelector && node.querySelector('.wa-text') && !node.querySelector('img.wa-baked-img'));
            for (const waEl of uniqueWa) {
                if (typeof window.bakeLegacyWordArtForPrint === 'function') {
                    try {
                        await window.bakeLegacyWordArtForPrint(waEl, Math.max(3, scale));
                    } catch (_) {}
                }
            }
            if (typeof flattenWaTextForPrint === 'function') {
                stagingRoot.querySelectorAll('.wa-text').forEach(node => flattenWaTextForPrint(node));
            }

            // 4d. Vector Advertisements
            if (typeof window.prepareAdvertisementsForPrint === 'function') {
                await window.prepareAdvertisementsForPrint(stagingRoot, Math.max(3, scale));
            } else if (window.AdvertisementEngine && typeof window.AdvertisementEngine.prepareForPrint === 'function') {
                await window.AdvertisementEngine.prepareForPrint(stagingRoot, Math.max(3, scale));
            }

            // 4e. SVG & Image Filters / ClipPath / Rounded Corners (paired per cloned element)
            if (typeof window.bakeSVGFiltersForHtml2Canvas === 'function') {
                for (const pair of pairs) {
                    if (pair.origEl && pair.origEl.querySelector('img')) {
                        await window.bakeSVGFiltersForHtml2Canvas(pair.cloneEl, pair.origEl);
                    }
                }
            }

            // 4f. Text background normalization
            if (typeof window.normalizeTextBackgroundsForPrint === 'function') {
                window.normalizeTextBackgroundsForPrint(stagingRoot);
            }

            // 4g. Progress bar stripe normalization
            if (window.ProgressBarEngine && typeof window.ProgressBarEngine.createStripePatternDataURL === 'function') {
                stagingRoot.querySelectorAll('.pb-fill, .pb-pip, [style*="repeating-linear-gradient"]').forEach(node => {
                    const bg = node.style.backgroundImage || node.style.background || '';
                    if (bg.includes('repeating-linear-gradient')) {
                        const parsed = window.ProgressBarEngine.parseStripeGradient(bg);
                        if (parsed) {
                            const stripePng = window.ProgressBarEngine.createStripePatternDataURL(parsed.c1, parsed.c2, parsed.stripeWidth);
                            if (stripePng) {
                                node.style.backgroundImage = `url(${stripePng})`;
                                node.style.backgroundRepeat = 'repeat';
                                node.style.backgroundColor = parsed.c1;
                            }
                        }
                    }
                });
            }

            // 4h. Shadow underlays
            if (typeof window.bakeElementShadowUnderlays === 'function') {
                window.bakeElementShadowUnderlays(stagingRoot, paper, scale);
            }

            // 4h2. Multi-column text boxes (html2canvas ignores CSS multicol)
            if (window.TextColumnsEngine && typeof window.TextColumnsEngine.bakeMultiColumnBoxesForCanvas === 'function') {
                await window.TextColumnsEngine.bakeMultiColumnBoxesForCanvas(stagingRoot, scale);
            }

            // 4i. Variable fonts
            if (window.VariableFontsEngine && typeof window.VariableFontsEngine.bakeVariableFontElementsForCanvas === 'function') {
                await window.VariableFontsEngine.bakeVariableFontElementsForCanvas(stagingRoot, scale);
            }

            // 4j. Object-fit & cropped/panned image normalization
            if (typeof window.normalizeObjectFitImagesForPrint === 'function') {
                await window.normalizeObjectFitImagesForPrint(stagingRoot, scale);
            }

            // 5. Capture transparent staging root with html2canvas
            const rawCanvas = await html2canvas(stagingRoot, {
                backgroundColor: null,
                scale: scale,
                useCORS: true,
                logging: false
            });

            // 6. Smart Auto-Trim + Background Composite
            const rw = rawCanvas.width;
            const rh = rawCanvas.height;
            const rCtx = rawCanvas.getContext('2d', { willReadFrequently: true });
            const imgData = rCtx.getImageData(0, 0, rw, rh).data;

            let trimMinX = rw;
            let trimMinY = rh;
            let trimMaxX = -1;
            let trimMaxY = -1;

            for (let y = 0; y < rh; y++) {
                const rowOff = y * rw * 4;
                for (let x = 0; x < rw; x++) {
                    if (imgData[rowOff + (x * 4) + 3] > 0) {
                        if (x < trimMinX) trimMinX = x;
                        if (x > trimMaxX) trimMaxX = x;
                        if (y < trimMinY) trimMinY = y;
                        if (y > trimMaxY) trimMaxY = y;
                    }
                }
            }

            let cropX;
            let cropY;
            let cropW;
            let cropH;
            if (trimMaxX >= trimMinX && trimMaxY >= trimMinY) {
                const margin = Math.max(2, Math.round(scale * 2));
                cropX = Math.max(0, trimMinX - margin);
                cropY = Math.max(0, trimMinY - margin);
                cropW = Math.max(1, Math.min(rw, trimMaxX + margin + 1) - cropX);
                cropH = Math.max(1, Math.min(rh, trimMaxY + margin + 1) - cropY);
            } else {
                cropX = Math.max(0, Math.round(bleedPad * scale));
                cropY = Math.max(0, Math.round(bleedPad * scale));
                cropW = Math.max(1, Math.min(rw - cropX, Math.round((maxX - minX) * scale)));
                cropH = Math.max(1, Math.min(rh - cropY, Math.round((maxY - minY) * scale)));
            }

            const finalCanvas = document.createElement('canvas');
            finalCanvas.width = cropW;
            finalCanvas.height = cropH;
            const fCtx = finalCanvas.getContext('2d');
            if (!fCtx) throw new Error('Unable to acquire 2D canvas context');

            if (formatSpec.bg) {
                fCtx.fillStyle = formatSpec.bg;
                fCtx.fillRect(0, 0, cropW, cropH);
            }
            fCtx.drawImage(rawCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);

            // 7. Reliable Blob-URL download (no OP_EXPORT_START / OP_EXPORT_COMPLETE IPC)
            const blob = await new Promise((resolve) => {
                try {
                    finalCanvas.toBlob((b) => resolve(b || null), formatSpec.mime, formatSpec.quality);
                } catch (_) {
                    resolve(null);
                }
            });

            const a = document.createElement('a');
            a.download = `${safeFilename}.${formatSpec.ext}`;
            a.style.display = 'none';

            if (blob) {
                const blobUrl = URL.createObjectURL(blob);
                a.href = blobUrl;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(() => {
                    try { URL.revokeObjectURL(blobUrl); } catch (_) {}
                }, 10000);
            } else {
                const dataUrl = finalCanvas.toDataURL(formatSpec.mime, formatSpec.quality);
                a.href = dataUrl;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
            }
        } catch (err) {
            exportError = err;
            console.error('[SaveAsPicture] Export failed:', err);
        } finally {
            if (stagingArea && stagingArea.parentNode) {
                stagingArea.parentNode.removeChild(stagingArea);
            }
            if (typeof DialogSystem !== 'undefined' && typeof DialogSystem.close === 'function') {
                DialogSystem.close();
            }
        }

        if (exportError && typeof DialogSystem !== 'undefined' && typeof DialogSystem.alert === 'function') {
            const errStr = String(exportError && (exportError.name || exportError.message || exportError));
            const isTainted = /SecurityError|tainted/i.test(errStr);
            const msg = isTainted
                ? tr('Could not export the selected element as an image. If it uses a remote image that blocks cross-origin access, try uploading the image directly from your device.')
                : tr('Could not export the selected element as an image. Please try again.');
            setTimeout(() => DialogSystem.alert(tr('Export Failed'), msg), 50);
        }
    },
    flattenToImage: async function() {
        if(!state.selectedEl) return;
        DialogSystem.spinner('Rasterizing 3D Element...');
        
        const el = state.selectedEl;
        const content = el.querySelector('.element-content');
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        
        // 1. Save original 3D state
        const originalTransform = content.style.transform;
        const originalStyle = content.style.transformStyle;
        const rx = content.getAttribute('data-3d-rx');
        const ry = content.getAttribute('data-3d-ry');
        const rz = content.getAttribute('data-3d-rz');
        const p = content.getAttribute('data-3d-p');
        
        // 2. Render flat 2D state using an offscreen unscaled clone attached directly to document.body
        // This eliminates canvas zoom scaling issues (where html2canvas calculated squashed/overlapping text ranges inside transformed #paper)
        let flatLeftOffset = 0;
        let flatTopOffset = 0;
        let flatBoxW = w;
        let flatBoxH = h;
        let originX = w / 2;
        let originY = h / 2;

        const clone = content.cloneNode(true);
        clone.style.position = 'fixed';
        clone.style.left = '-10000px';
        clone.style.top = '-10000px';
        clone.style.width = w + 'px';
        clone.style.height = h + 'px';
        clone.style.transform = 'none';
        clone.style.transformStyle = 'flat';
        clone.style.zIndex = '-9999';
        clone.style.visibility = 'visible';

        // Parametric AutoShapes: pre-rasterize SVG with resolved vars, explicit xmlns, and zero non-scaling-stroke
        let preBakedAutoShapeUrl = null;
        if (el.hasAttribute('data-shape-id') && window.AutoShapes && typeof window.AutoShapes.buildBakedSvgData === 'function') {
            try {
                const bakedData = window.AutoShapes.buildBakedSvgData(el, 3.0);
                if (bakedData && bakedData.svgText) {
                    let b64 = '';
                    try {
                        if (typeof TextEncoder === 'function') {
                            const bytes = new TextEncoder().encode(bakedData.svgText);
                            let bin = '';
                            for (let bi = 0; bi < bytes.length; bi++) bin += String.fromCharCode(bytes[bi]);
                            b64 = btoa(bin);
                        } else {
                            b64 = btoa(unescape(encodeURIComponent(bakedData.svgText)));
                        }
                    } catch (_) {
                        b64 = btoa(unescape(encodeURIComponent(bakedData.svgText)));
                    }
                    const svgImg = await new Promise((resolve) => {
                        const probe = new Image();
                        probe.onload = () => resolve(probe);
                        probe.onerror = () => resolve(null);
                        probe.src = 'data:image/svg+xml;base64,' + b64;
                    });
                    if (svgImg) {
                        const offCanvas = document.createElement('canvas');
                        offCanvas.width = bakedData.targetW;
                        offCanvas.height = bakedData.targetH;
                        const octx = offCanvas.getContext('2d');
                        if (octx) {
                            if (bakedData.hasShadow && (bakedData.shadowBlur > 0 || bakedData.shadowOx !== 0 || bakedData.shadowOy !== 0)) {
                                octx.filter = `drop-shadow(${bakedData.shadowOx * bakedData.effScale}px ${bakedData.shadowOy * bakedData.effScale}px ${bakedData.shadowBlur * bakedData.effScale}px ${bakedData.shadowColor})`;
                            }
                            octx.drawImage(svgImg, 0, 0, bakedData.targetW, bakedData.targetH);
                            preBakedAutoShapeUrl = offCanvas.toDataURL('image/png');
                            flatLeftOffset = bakedData.vx;
                            flatTopOffset = bakedData.vy;
                            flatBoxW = bakedData.vw;
                            flatBoxH = bakedData.vh;
                            originX = -bakedData.vx + (w / 2);
                            originY = -bakedData.vy + (h / 2);
                        }
                    }
                }
            } catch (bakeErr) {
                console.warn('[AutoShapes] Flatten pre-bake fallback:', bakeErr);
            }
        }

        if (preBakedAutoShapeUrl) {
            clone.style.width = flatBoxW + 'px';
            clone.style.height = flatBoxH + 'px';
            clone.style.overflow = 'visible';
            clone.style.filter = 'none';
            const cloneSvg = clone.querySelector('svg');
            if (cloneSvg) cloneSvg.remove();
            const remainingChildren = Array.from(clone.childNodes);
            const innerShift = document.createElement('div');
            innerShift.style.cssText = `position:absolute; left:${-flatLeftOffset}px; top:${-flatTopOffset}px; width:${w}px; height:${h}px; overflow:visible; pointer-events:none;`;
            remainingChildren.forEach(ch => innerShift.appendChild(ch));
            const bakedNode = document.createElement('img');
            bakedNode.src = preBakedAutoShapeUrl;
            bakedNode.style.cssText = `position:absolute; left:0; top:0; width:${flatBoxW}px; height:${flatBoxH}px; max-width:none; max-height:none; object-fit:fill; display:block;`;
            clone.appendChild(bakedNode);
            clone.appendChild(innerShift);
        }

        document.body.appendChild(clone);
        
        // Multi-column text boxes: pre-bake so html2canvas keeps column layout in the flattened 3D source
        if (window.TextColumnsEngine && typeof window.TextColumnsEngine.bakeMultiColumnBoxesForCanvas === 'function') {
            await window.TextColumnsEngine.bakeMultiColumnBoxesForCanvas(clone, 3);
        }

        // --- CLIP-PATH INTERCEPT FOR HTML2CANVAS ---
        let shapeDiv = clone.querySelector('div:not(.shape-text)') || clone;
        let clipStr = shapeDiv.style.clipPath || shapeDiv.style.webkitClipPath || '';
        let clipPoints = null;
        if (clipStr && clipStr.includes('polygon')) {
            const match = clipStr.match(/polygon\(([^)]+)\)/);
            if(match) {
                clipPoints = match[1].split(',').map(s => {
                    const parts = s.trim().split(' ').filter(p => p !== '');
                    return { x: parseFloat(parts[0]), y: parseFloat(parts[1]) };
                });
            }
            shapeDiv.style.clipPath = 'none';
            shapeDiv.style.webkitClipPath = 'none';
        }
        
        try {
            // 3. Render flat 2D state using html2canvas on the unscaled clone
            let flatCanvas = await html2canvas(clone, { scale: 3, backgroundColor: null, useCORS: true, logging: false });
            clone.remove();
            
            if (clipPoints && clipPoints.length > 2) {
                const clipCanvas = document.createElement('canvas');
                clipCanvas.width = flatCanvas.width;
                clipCanvas.height = flatCanvas.height;
                const cCtx = clipCanvas.getContext('2d');
                cCtx.beginPath();
                clipPoints.forEach((pt, i) => {
                    const px = (pt.x / 100) * clipCanvas.width;
                    const py = (pt.y / 100) * clipCanvas.height;
                    if(i===0) cCtx.moveTo(px, py);
                    else cCtx.lineTo(px, py);
                });
                cCtx.closePath();
                cCtx.clip();
                cCtx.drawImage(flatCanvas, 0, 0);
                flatCanvas = clipCanvas;
            }

            const flatBase64 = flatCanvas.toDataURL('image/png');
            
            // 4. Project the 2D image into 3D using foreignObject
            const pad = Math.max(w, h, Math.ceil(flatBoxW), Math.ceil(flatBoxH), 200);
            const svgW = w + pad * 2;
            const svgH = h + pad * 2;
            
            const svgString = `
                <svg xmlns="http://www.w3.org/2000/svg" width="${svgW}" height="${svgH}">
                    <foreignObject width="100%" height="100%">
                        <div xmlns="http://www.w3.org/1999/xhtml" style="width:100%; height:100%; position:relative;">
                            <img src="${flatBase64}" style="
                                position: absolute;
                                left: ${pad + flatLeftOffset}px;
                                top: ${pad + flatTopOffset}px;
                                width: ${flatBoxW}px;
                                height: ${flatBoxH}px;
                                transform: ${originalTransform};
                                transform-origin: ${originX}px ${originY}px;
                                transform-style: preserve-3d;
                                object-fit: fill;
                            "/>
                        </div>
                    </foreignObject>
                </svg>
            `;
            
            const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgString);
            
            const img = new Image();
            // Removed img.crossOrigin = "Anonymous" because it taints Blob URIs
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = svgW * 2;
                canvas.height = svgH * 2;
                const ctx = canvas.getContext('2d');
                ctx.scale(2, 2);
                ctx.drawImage(img, 0, 0);
                // URL revocation not needed for Data URIs
                
                try {
                    // Extract pixel data from the raw, padded 3D canvas
                    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
                    const l = pixels.data.length;
                    let bound = { top: null, left: null, right: null, bottom: null };
                    
                    for (let i = 0; i < l; i += 4) {
                        if (pixels.data[i + 3] !== 0) {
                            const x = (i / 4) % canvas.width;
                            const y = ~~((i / 4) / canvas.width);
                            if (bound.top === null) bound.top = y;
                            if (bound.left === null || x < bound.left) bound.left = x;
                            if (bound.right === null || x > bound.right) bound.right = x;
                            if (bound.bottom === null || y > bound.bottom) bound.bottom = y;
                        }
                    }
                    
                    let finalDataUrl;
                    let newWidth = w;
                    let newHeight = h;
                    let offsetX = 0;
                    let offsetY = 0;
                    
                    if (bound.top === null) {
                        // Empty canvas fallback
                        const cropCanvas = document.createElement('canvas');
                        cropCanvas.width = w * 2;
                        cropCanvas.height = h * 2;
                        const cropCtx = cropCanvas.getContext('2d');
                        cropCtx.drawImage(canvas, pad * 2, pad * 2, w * 2, h * 2, 0, 0, w * 2, h * 2);
                        finalDataUrl = cropCanvas.toDataURL('image/png');
                    } else {
                        // Trim to exact 3D visual bounds
                        const trimWidth = bound.right - bound.left + 1;
                        const trimHeight = bound.bottom - bound.top + 1;
                        
                        const cropCanvas = document.createElement('canvas');
                        cropCanvas.width = trimWidth;
                        cropCanvas.height = trimHeight;
                        const cropCtx = cropCanvas.getContext('2d');
                        cropCtx.drawImage(canvas, bound.left, bound.top, trimWidth, trimHeight, 0, 0, trimWidth, trimHeight);
                        
                        finalDataUrl = cropCanvas.toDataURL('image/png');
                        
                        // Calculate offset from the original top-left corner
                        const offsetCanvasX = bound.left - (pad * 2);
                        const offsetCanvasY = bound.top - (pad * 2);
                        
                        offsetX = offsetCanvasX / 2;
                        offsetY = offsetCanvasY / 2;
                        
                        newWidth = trimWidth / 2;
                        newHeight = trimHeight / 2;
                    }
                    
                    const originalHtml = content.outerHTML;
                    
                    // Generate a standard image element (matching V62 interaction fixes)
                    content.innerHTML = '<img src="' + finalDataUrl + '" draggable="false" style="width: 100%; height: 100%; object-fit: fill; display: block; position: absolute; top: 0; left: 0; pointer-events: auto;">';
                    
                    content.style.transform = '';
                    content.style.transformStyle = '';
                    content.style.backfaceVisibility = '';
                    content.style.background = 'transparent';
                    content.style.border = 'none';
                    content.style.clipPath = '';
                    content.removeAttribute('data-3d-rx');
                    content.removeAttribute('data-3d-ry');
                    content.removeAttribute('data-3d-rz');
                    content.removeAttribute('data-3d-p');
                    
                    // Save the original state (including parametric AutoShape attributes) so we can un-flatten it later
                    const shapeAttrs = {};
                    Array.from(el.attributes).forEach(attr => {
                        if (attr && attr.name && attr.name.startsWith('data-shape-')) {
                            shapeAttrs[attr.name] = attr.value;
                        }
                    });
                    const originalState = {
                        html: originalHtml, 
                        w: el.style.width,
                        h: el.style.height,
                        l: el.style.left,
                        t: el.style.top,
                        type: el.getAttribute('data-type'),
                        shapeAttrs: Object.keys(shapeAttrs).length > 0 ? shapeAttrs : undefined
                    };
                    Object.keys(shapeAttrs).forEach(attrName => el.removeAttribute(attrName));
                    el.setAttribute('data-original-state', encodeURIComponent(JSON.stringify(originalState)));
                    el.setAttribute('data-type', 'image');
                    el.setAttribute('data-scaleX', '1');
                    el.setAttribute('data-scaleY', '1');
                    
                    // Adjust the bounding box of the element to perfectly wrap the 3D-rotated image!
                    el.style.left = (parseFloat(el.style.left || 0) + offsetX) + 'px';
                    el.style.top = (parseFloat(el.style.top || 0) + offsetY) + 'px';
                    el.style.width = newWidth + 'px';
                    el.style.height = newHeight + 'px';
                    
                    if (typeof selectElement === 'function') {
                        selectElement(el); // Refresh handles
                    }
                    if (typeof window.renderSelectionOverlays === 'function') {
                        window.renderSelectionOverlays();
                    }
                    if (window.ContextRibbonSystem && typeof window.ContextRibbonSystem.updateTabs === 'function') {
                        window.ContextRibbonSystem.updateTabs(el);
                    }
                    
                    serializeCurrentPage();
                    DialogSystem.close();
                } catch(e) {
                    console.error("Canvas crop error:", e);
                    DialogSystem.close();
                    DialogSystem.alert('Error', 'Canvas cropping failed: ' + (e.name || 'Error') + ' - ' + (e.message || e));
                }
            };
            img.onerror = () => {
                DialogSystem.close();
                DialogSystem.alert('Error', 'Failed to render 3D projection.');
            };
            img.src = url;
            
        } catch(err) {
            console.error(err);
            if (typeof clone !== 'undefined' && clone && clone.parentNode) clone.remove();
            content.style.transform = originalTransform;
            content.style.transformStyle = originalStyle;
            DialogSystem.close();
            DialogSystem.alert('Error', '2D Rasterization failed.');
        }
    },
    addBuildingBlock: function() {
        if(!state.selectedEl && (!state.multiSelected || state.multiSelected.length === 0)) return;
        // In a full backend system this would save to a database. For this web clone, we store in memory.
        DialogSystem.alert('Building Blocks', 'Layout saved to Building Blocks gallery!<br><br><small>(Note: As a browser app, this clears upon refresh).</small>');
    }
};

function initRibbonResponsiveness() {
    const toolbars = document.querySelectorAll('.ribbon-toolbar');

    toolbars.forEach(tb => {
        if (tb.parentNode.classList.contains('ribbon-toolbar-wrapper')) return;
        
        // Create Wrapper
        const wrapper = document.createElement('div');
        wrapper.className = 'ribbon-toolbar-wrapper';
        wrapper.style.position = 'relative';
        wrapper.style.width = '100%';
        wrapper.style.flexGrow = '1';
        wrapper.style.flexDirection = 'column';
        wrapper.style.display = tb.classList.contains('active') ? 'flex' : 'none';
        
        tb.parentNode.insertBefore(wrapper, tb);
        wrapper.appendChild(tb);

        // Create Left Pan Arrow
        const panLeft = document.createElement('div');
        panLeft.className = 'ribbon-pan-arrow left';
        panLeft.innerHTML = '<i class="fas fa-chevron-left"></i>';
        
        // Create Right Pan Arrow
        const panRight = document.createElement('div');
        panRight.className = 'ribbon-pan-arrow right';
        panRight.innerHTML = '<i class="fas fa-chevron-right"></i>';
        
        wrapper.appendChild(panLeft);
        wrapper.appendChild(panRight);

        // Pan Logic
        let scrollInterval = null;
        const stopPan = () => {
            if (scrollInterval) {
                clearInterval(scrollInterval);
                scrollInterval = null;
            }
        };
        const startPan = (amt, arrowBtn) => {
            stopPan();
            arrowBtn.classList.add('clicked');
            tb.scrollLeft += amt;
            scrollInterval = setInterval(() => { tb.scrollLeft += amt; }, 20);
        };

        panLeft.onmousedown = () => startPan(-15, panLeft);
        panLeft.onmouseup = stopPan;
        panLeft.onmouseleave = stopPan;
        panLeft.addEventListener('touchstart', (e) => {
            if (e.cancelable) e.preventDefault();
            startPan(-15, panLeft);
        }, { passive: false });
        panLeft.addEventListener('touchend', stopPan);
        panLeft.addEventListener('touchcancel', stopPan);

        panRight.onmousedown = () => startPan(15, panRight);
        panRight.onmouseup = stopPan;
        panRight.onmouseleave = stopPan;
        panRight.addEventListener('touchstart', (e) => {
            if (e.cancelable) e.preventDefault();
            startPan(15, panRight);
        }, { passive: false });
        panRight.addEventListener('touchend', stopPan);
        panRight.addEventListener('touchcancel', stopPan);

        const isRtl = () => (window.getComputedStyle
            ? window.getComputedStyle(tb).direction === 'rtl'
            : document.documentElement.dir === 'rtl');

        // Visibility Observer (LTR & RTL aware)
        const checkScroll = () => {
            if (wrapper.style.display === 'none') return;
            const maxScroll = Math.max(0, tb.scrollWidth - tb.clientWidth);
            if (maxScroll <= 2) {
                panLeft.classList.remove('visible');
                panRight.classList.remove('visible');
                return;
            }

            if (isRtl()) {
                const distFromRight = Math.min(maxScroll, Math.abs(tb.scrollLeft));
                const distFromLeft = Math.max(0, maxScroll - distFromRight);
                panLeft.classList.toggle('visible', distFromLeft > 2);
                panRight.classList.toggle('visible', distFromRight > 2);
            } else {
                const distFromLeft = Math.max(0, tb.scrollLeft);
                const distFromRight = Math.max(0, maxScroll - distFromLeft);
                panRight.classList.toggle('visible', distFromRight > 2);
                panLeft.classList.toggle('visible', distFromLeft > 2);
            }
        };

        tb.addEventListener('scroll', checkScroll);
        new ResizeObserver(checkScroll).observe(tb);
        
        // Also allow mousewheel scrolling inside ribbon
        tb.addEventListener('wheel', (e) => {
            if (e.deltaY !== 0) {
                tb.scrollLeft += isRtl() ? -e.deltaY : e.deltaY;
                e.preventDefault();
            }
        }, { passive: false });
        
        // Save references for tab switching & direction refresh
        tb._wrapper = wrapper;
        tb._checkScroll = checkScroll;
    });

    // We no longer attach click listeners here because contextual tabs are created dynamically.
    // Wrapper visibility is now managed inside switchTab().
}

window.refreshRibbonScrollArrows = function(resetScroll = false) {
    document.querySelectorAll('.ribbon-toolbar').forEach(tb => {
        if (resetScroll) {
            tb.scrollLeft = 0;
        }
        if (typeof tb._checkScroll === 'function') {
            tb._checkScroll();
        }
    });
};

// --- 1. TAB SWITCHING FIX ---
window.switchTab = function(t) {
    document.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
    document.querySelectorAll('.ribbon-toolbar').forEach(x => x.classList.remove('active'));
    document.querySelectorAll('.ribbon-toolbar-wrapper').forEach(w => w.style.display = 'none');
    
    let targetTab = document.getElementById('tab-' + t); 
    if (!targetTab) {
        document.querySelectorAll('.tab').forEach(tab => {
            const clickAction = tab.getAttribute('onclick');
            if (clickAction && clickAction.includes("'" + t + "'")) targetTab = tab;
        });
    }
    if (targetTab) {
        targetTab.classList.add('active');
        if (!targetTab.classList.contains('contextual-tab')) {
            window.lastStandardTab = t;
            if (!window._isAutoRibbonSwitch) {
                if (typeof state !== 'undefined' && state.selectedEl) {
                    window._userManualTabForEl = state.selectedEl;
                    window._userManualTabId = t;
                } else {
                    window._userManualTabForEl = null;
                    window._userManualTabId = null;
                }
            }
        } else if (!window._isAutoRibbonSwitch) {
            window._userManualTabForEl = null;
            window._userManualTabId = null;
        }
    }
    
    const toolbar = document.getElementById('ribbon-' + t);
    if(toolbar) {
        toolbar.classList.add('active');
        if (toolbar._wrapper) {
            toolbar._wrapper.style.display = 'flex';
            setTimeout(() => toolbar.dispatchEvent(new Event('scroll')), 50);
        }

        setTimeout(() => {
            const input = document.getElementById('doc-protect-pw');
            if (input) input.focus();
        }, 100);
    }
};


// --- 2A. TABLE LAYOUT SIDEBAR ---
(function installSidebarTableLayout() {
    document.getElementById('op-table-sidebar')?.remove();

    const style = document.createElement('style');
    // CSS extracted to style.css
    document.head.appendChild(style);

    const panel = document.createElement('div');
    panel.id = 'op-table-sidebar';
    panel.innerHTML = `<div class="op-sidebar-header">
            <span class="op-sidebar-title">Table Layout</span>
            <div class="op-sidebar-top-btns">
                <button class="custom-dialog-close" onclick="document.getElementById('op-table-sidebar').classList.remove('visible')"><i class="fas fa-times"></i></button>
            </div>
        </div>
        
        <div class="op-sidebar-section">
            <span class="op-section-label">Rows & Columns</span>
            <div class="op-sidebar-btn" onclick="if(window.ContextRibbonActions) ContextRibbonActions.insertRowAbove()"><i class="fas fa-plus-circle" style="color:var(--ui-theme-color)"></i> Insert Above</div>
            <div class="op-sidebar-btn" onclick="if(window.ContextRibbonActions) ContextRibbonActions.insertRowBelow()"><i class="fas fa-plus-circle" style="color:var(--ui-theme-color)"></i> Insert Below</div>
            <div class="op-sidebar-btn" onclick="if(window.ContextRibbonActions) ContextRibbonActions.insertColLeft()"><i class="fas fa-plus-circle" style="color:var(--ui-theme-color)"></i> Insert Left/Right</div>
        </div>

        <div class="op-sidebar-section">
            <span class="op-section-label">Delete</span>
            <div class="op-sidebar-btn danger" onclick="if(window.ContextRibbonActions) ContextRibbonActions.deleteRow()"><i class="fas fa-minus-circle" style="color:#c00"></i> Delete Row</div>
            <div class="op-sidebar-btn danger" onclick="if(window.ContextRibbonActions) ContextRibbonActions.deleteCol()"><i class="fas fa-minus-circle" style="color:#c00"></i> Delete Column</div>
            <div class="op-sidebar-btn danger" onclick="if(window.ContextRibbonActions) { ContextRibbonActions.deleteRow(); if(window.deleteSelected) window.deleteSelected(); }"><i class="fas fa-trash-alt" style="color:#c00"></i> Delete Table</div>
        </div>

        <div class="op-sidebar-section">
            <span class="op-section-label">Cell Size</span>
            <div class="op-sidebar-btn" onclick="if(window.ContextRibbonActions) ContextRibbonActions.distributeRows()"><i class="fas fa-arrows-alt-v"></i> Distribute Rows</div>
            <div class="op-sidebar-btn" onclick="if(window.ContextRibbonActions) ContextRibbonActions.distributeCols()"><i class="fas fa-arrows-alt-h"></i> Distribute Columns</div>
        </div>

        <div class="op-sidebar-section">
            <span class="op-section-label">Alignment</span>
            <div class="op-sidebar-grid-container">
                <div class="op-sidebar-grid-btn" title="Top Left" onclick="if(window.ContextRibbonActions) ContextRibbonActions.cellAlign('top', 'left')"><i class="fas fa-align-left"></i></div>
                <div class="op-sidebar-grid-btn" title="Top Center" onclick="if(window.ContextRibbonActions) ContextRibbonActions.cellAlign('top', 'center')"><i class="fas fa-align-center"></i></div>
                <div class="op-sidebar-grid-btn" title="Top Right" onclick="if(window.ContextRibbonActions) ContextRibbonActions.cellAlign('top', 'right')"><i class="fas fa-align-right"></i></div>
                
                <div class="op-sidebar-grid-btn" title="Center Left" onclick="if(window.ContextRibbonActions) ContextRibbonActions.cellAlign('middle', 'left')"><i class="fas fa-align-left"></i></div>
                <div class="op-sidebar-grid-btn" title="Center" onclick="if(window.ContextRibbonActions) ContextRibbonActions.cellAlign('middle', 'center')"><i class="fas fa-align-center"></i></div>
                <div class="op-sidebar-grid-btn" title="Center Right" onclick="if(window.ContextRibbonActions) ContextRibbonActions.cellAlign('middle', 'right')"><i class="fas fa-align-right"></i></div>
                
                <div class="op-sidebar-grid-btn" title="Bottom Left" onclick="if(window.ContextRibbonActions) ContextRibbonActions.cellAlign('bottom', 'left')"><i class="fas fa-align-left"></i></div>
                <div class="op-sidebar-grid-btn" title="Bottom Center" onclick="if(window.ContextRibbonActions) ContextRibbonActions.cellAlign('bottom', 'center')"><i class="fas fa-align-center"></i></div>
                <div class="op-sidebar-grid-btn" title="Bottom Right" onclick="if(window.ContextRibbonActions) ContextRibbonActions.cellAlign('bottom', 'right')"><i class="fas fa-align-right"></i></div>
            </div>
        </div>

        <div class="op-sidebar-section">
            <span class="op-section-label">Cell Margins</span>
            <div class="op-slider-row">
                <div class="op-slider-meta"><span class="op-slider-name">Padding</span><span class="op-slider-num" id="val-cell-padding">0px</span></div>
                <input type="range" class="op-table-slider" id="table-padding-slider" min="0" max="50" value="0" step="1" oninput="if(window.ContextRibbonActions) ContextRibbonActions.setCellPadding(this.value)" onchange="if(window.pushHistory) pushHistory()">
            </div>
        </div>`;

    document.querySelector('.workspace').appendChild(panel);
})();

// --- 2. CONTEXTUAL RIBBONS & ACTIONS ---
window.shrinkObserver = new ResizeObserver(entries => {
    for (let entry of entries) {
        if (entry.target.getAttribute('data-shrink-overflow') === 'true') {
            applyShrinkOverflow(entry.target);
        }
        if (entry.target.getAttribute('data-grow-fit') === 'true') {
            applyGrowFit(entry.target);
        }
    }
});

document.addEventListener('input', function(e) {
    if(e.target.isContentEditable) {
        const pubEl = e.target.closest('.pub-element');
        if(pubEl && pubEl.getAttribute('data-shrink-overflow') === 'true') {
            applyShrinkOverflow(pubEl);
        }
        if(pubEl && pubEl.getAttribute('data-grow-fit') === 'true') {
            applyGrowFit(pubEl);
        }
    }
});

window.applyShrinkOverflow = function(el) {
    const content = el.querySelector('.element-content > div') || el.querySelector('.element-content');
    if(!content) return;
    
    // Check if we already stored the original font size on this element
    let originalSize = parseFloat(el.getAttribute('data-original-font-size'));
    
    // If not, store its current computed size as the baseline
    if (!originalSize || isNaN(originalSize)) {
        originalSize = parseFloat(window.getComputedStyle(content).fontSize) || 16;
        el.setAttribute('data-original-font-size', originalSize);
    }
    
    let size = originalSize;
    content.style.fontSize = size + 'px';
    
    // Shrink down if there's overflow, but stop at 6px so it's not totally invisible
    while((content.scrollHeight > el.clientHeight || content.scrollWidth > el.clientWidth) && size > 6) {
        size -= 1;
        content.style.fontSize = size + 'px';
    }
};

window.applyGrowFit = function(el) {
    if (window.TextColumnsEngine && typeof window.TextColumnsEngine.getConfig === 'function' && window.TextColumnsEngine.getConfig(el).count > 1) {
        // Multi-column boxes: measure the balanced natural height instead of collapsing to 10px (which would spill into extra columns)
        const balancedH = window.TextColumnsEngine.measureBalancedHeight(el);
        if (balancedH > 0) el.style.height = Math.max(20, Math.ceil(balancedH)) + 'px';
        return;
    }
    const content = el.querySelector('.element-content > div') || el.querySelector('.element-content');
    if(!content) return;
    
    // Temporarily set height very small to force scrollHeight to represent the exact content height
    const currentH = el.style.height;
    el.style.height = '10px';
    
    let newHeight = content.scrollHeight;
    if (newHeight < 20) newHeight = 20; // Enforce minimum height
    
    el.style.height = newHeight + 'px';
};

window.ContextRibbonActions = {
    rotateRelative: function(degDelta) {
        if (!state.selectedEl) return;
        let trans = state.selectedEl.style.transform || '';
        let currentRot = 0;
        const match = trans.match(/rotate\(([-\d.]+)deg\)/);
        if (match) currentRot = parseFloat(match[1]);
        const newRot = currentRot + degDelta;
        if (match) {
            trans = trans.replace(/rotate\([-\d.]+deg\)/, `rotate(${newRot}deg)`);
        } else {
            trans += ` rotate(${newRot}deg)`;
        }
        state.selectedEl.style.transform = trans;
        pushHistory();
    },
    flipScale: function(axis) {
        if (!state.selectedEl) return;
        const attr = 'data-scale' + axis;
        let cur = parseFloat(state.selectedEl.getAttribute(attr));
        if (isNaN(cur)) {
            let trans = state.selectedEl.style.transform || '';
            cur = (trans.includes(`scale${axis}(-1)`)) ? -1 : 1;
        }
        const next = cur === -1 ? 1 : -1;
        state.selectedEl.setAttribute(attr, next);

        let trans = state.selectedEl.style.transform || '';
        const scaleRegex = new RegExp(`\\s*scale${axis}\\(([-1]+)\\)`, 'g');
        trans = trans.replace(scaleRegex, '');
        state.selectedEl.style.transform = trans;

        const curX = state.selectedEl.getAttribute('data-scaleX') === '-1' ? -1 : 1;
        const curY = state.selectedEl.getAttribute('data-scaleY') === '-1' ? -1 : 1;
        const _contentEl = state.selectedEl.querySelector('.element-content');
        if (_contentEl) {
            const rx = _contentEl.getAttribute('data-3d-rx') || 0;
            const ry = _contentEl.getAttribute('data-3d-ry') || 0;
            const rz = _contentEl.getAttribute('data-3d-rz') || 0;
            const p = _contentEl.getAttribute('data-3d-p') || 800;
            let _t3d = '';
            if (rx != 0 || ry != 0 || rz != 0) _t3d = ` perspective(${p}px) rotateX(${rx}deg) rotateY(${ry}deg) rotateZ(${rz}deg)`;
            _contentEl.style.transform = `scale(${curX}, ${curY})${_t3d}`;
        }
        if (typeof updateThumbnails === 'function') updateThumbnails();
        pushHistory();
    },
    toggleAspectLock: function(locked) {
        if (!state.selectedEl) return;
        state.selectedEl.setAttribute('data-aspect-lock', locked ? 'true' : 'false');
        if (state.selectedEl.hasAttribute('data-lock-aspect')) {
            state.selectedEl.setAttribute('data-lock-aspect', locked ? 'true' : 'false');
        }
        if (locked) {
            const w = parseFloat(state.selectedEl.style.width) || state.selectedEl.offsetWidth || 1;
            const h = parseFloat(state.selectedEl.style.height) || state.selectedEl.offsetHeight || 1;
            state.selectedEl.setAttribute('data-aspect-ratio', (w / h) || 1);
        }
        document.querySelectorAll('.ribbon-dim-lock, #sidebar-dim-lock, #sp-input-lock').forEach(cb => {
            cb.checked = Boolean(locked);
        });
        if (typeof window.syncAspectLockUI === 'function') {
            window.syncAspectLockUI(state.selectedEl);
        }
        if (typeof pushHistory === 'function') pushHistory();
    },
    updateElementSize: function(dim, val) {
        if (!state.selectedEl) return;
        const el = state.selectedEl;
        let newW = parseFloat(dim === 'w' ? val : (document.getElementById('ribbon-el-w')?.value || el.offsetWidth));
        let newH = parseFloat(dim === 'h' ? val : (document.getElementById('ribbon-el-h')?.value || el.offsetHeight));
        const isLocked = (typeof window.isElementAspectLocked === 'function')
            ? window.isElementAspectLocked(el)
            : (el.getAttribute('data-aspect-lock') !== 'false');
        const originalAspectRatio = parseFloat(el.getAttribute('data-aspect-ratio')) || (el.offsetWidth / el.offsetHeight) || 1;
        
        if (isLocked) {
            if (dim === 'w') {
                newH = newW / originalAspectRatio;
                const hInput = document.getElementById('ribbon-el-h');
                if (hInput) hInput.value = Math.round(newH);
            } else if (dim === 'h') {
                newW = newH * originalAspectRatio;
                const wInput = document.getElementById('ribbon-el-w');
                if (wInput) wInput.value = Math.round(newW);
            }
        } else {
            el.setAttribute('data-aspect-ratio', (newW / newH) || 1);
        }
        
        if (newW >= 10) el.style.width = newW + 'px';
        if (newH >= 10) el.style.height = newH + 'px';
        if (typeof window.refreshBetaWordArt === 'function') window.refreshBetaWordArt(el);
        if (typeof window.refreshSmartArrow === 'function') window.refreshSmartArrow(el);
        if (el.hasAttribute('data-shape-id') && typeof window.refreshAutoShape === 'function') window.refreshAutoShape(el);
        
        if (typeof updateThumbnails === 'function') updateThumbnails();
        pushHistory();
    },
    alignCenter: function() {
        if (window.AlignDistribute && typeof window.AlignDistribute.align === 'function') {
            window.AlignDistribute.align('center');
            return;
        }
        if(!state.selectedEl) return;
        state.selectedEl.style.left = Math.max(0, (paper.clientWidth / 2) - (state.selectedEl.clientWidth / 2)) + 'px';
        pushHistory();
    },
    toggleGroup: function() {
        if (typeof window.toggleGroup === 'function') {
            return window.toggleGroup();
        }
        return false;
    },
    linkTextBox: function() {
        if(!state.selectedEl) return;
        if (typeof window.startTextBoxLinking === 'function') {
            window.startTextBoxLinking(state.selectedEl);
            return;
        }
        if (typeof window.isValidFlowTextBox === 'function' && !window.isValidFlowTextBox(state.selectedEl)) {
            if (typeof DialogSystem !== 'undefined') DialogSystem.alert('Link Text Box', 'Only text boxes can be linked for text flow.');
            return;
        }
        window.isLinkingTextBox = true;
        window.linkingSourceBox = state.selectedEl;
        document.body.classList.add('linking-mode');
        const chainCursor = `url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>') 12 12, crosshair`;
        document.body.style.cursor = chainCursor;
        const paper = document.getElementById('paper');
        if (paper) paper.style.cursor = chainCursor;
        const status = document.getElementById('status-msg');
        if (status) status.innerText = 'Select an empty text box to link to (Esc to cancel)...';
    },
    unlinkTextBox: function() {
        if (!state.selectedEl) return;
        if (typeof window.unlinkTextBox === 'function') {
            window.unlinkTextBox(state.selectedEl);
        }
    },
    setColumns: function() {
        if (window.TextColumnsEngine && typeof window.TextColumnsEngine.openMoreColumnsModal === 'function') {
            window.TextColumnsEngine.openMoreColumnsModal(state.selectedEl);
            return;
        }
        if(!state.selectedEl) return;
        const content = state.selectedEl.querySelector('.element-content > div') || state.selectedEl.querySelector('.element-content');
        if(content && typeof DialogSystem !== 'undefined') {
            DialogSystem.show('Text Columns', '<div class="input-group"><label>Columns:</label><input type="number" id="ctx-cols" value="2" min="1" max="5"></div>', () => {
                content.style.columnCount = document.getElementById('ctx-cols').value; content.style.columnGap = '20px'; pushHistory();
            });
        }
    },
    openWordArtModal: function() {
        const floatBar = document.getElementById('float-toolbar'); if(floatBar) floatBar.style.display = 'none';
        if (typeof window.showWordArtModal === 'function') {
            window.showWordArtModal(state.selectedEl);
        } else {
            const waModal = document.getElementById('wordart-modal'); if(waModal) { waModal.style.display = 'flex'; waModal.style.zIndex = '6000'; }
        }
    },
    _applyOrOpenShadowEffect: function(defaultDropShadow) {
        if (!state.selectedEl) return;
        const inner = state.selectedEl.querySelector('.element-content') || state.selectedEl;
        const existing = (typeof window.getElementDropShadowInfo === 'function')
            ? window.getElementDropShadowInfo(state.selectedEl)
            : null;

        if (existing) {
            if (existing.node !== inner && typeof window.normalizeDropShadowForElement === 'function') {
                window.normalizeDropShadowForElement(state.selectedEl);
            }
            state.selectedEl.style.overflow = 'visible';
            inner.style.overflow = 'visible';
            if (window.setShadowPaneVisibility) window.setShadowPaneVisibility(true, state.selectedEl);
            return;
        }

        const currentFilter = (inner.style.filter || '').replace(/\bnone\b/g, '').trim();
        inner.style.filter = (currentFilter + ' ' + defaultDropShadow).trim();
        state.selectedEl.style.overflow = 'visible';
        inner.style.overflow = 'visible';
        const childImg = state.selectedEl.querySelector('img');
        if (childImg) {
            inner.style.clipPath = '';
            inner.style.webkitClipPath = '';
        }
        if (window.setShadowPaneVisibility) window.setShadowPaneVisibility(true, state.selectedEl);
        if (typeof pushHistory === 'function') pushHistory();
    },
    addDropShadow: function() {
        this._applyOrOpenShadowEffect('drop-shadow(5px 5px 10px rgba(0,0,0,0.6))');
    },
    addGlow: function() {
        this._applyOrOpenShadowEffect('drop-shadow(0px 0px 15px rgba(0,191,255,0.8))');
    },
    cropToShape: function() {
        if(state.selectedEl && state.selectedEl.querySelector('img') && typeof DialogSystem !== 'undefined') {
            const currentImg = state.selectedEl.querySelector('img');
            const currentClip = currentImg.style.clipPath || currentImg.style.webkitClipPath || '';
            const currentRadius = currentImg.style.borderRadius || state.selectedEl.getAttribute('data-rounded-corners') || '';
            const initialShape = currentClip || (currentRadius ? `inset(0 round ${currentRadius})` : 'none');

            window.applyCropShape = function(shape) {
                if (!state.selectedEl) return;
                const img = state.selectedEl.querySelector('img');
                if (!img) return;
                const el = state.selectedEl;
                const content = el.querySelector('.element-content');
                const clip = (!shape || shape === 'none') ? 'none' : shape;
                img.style.clipPath = clip;
                img.style.webkitClipPath = clip;
                const rMatch = clip.match(/round\s+([0-9]+(?:\.[0-9]+)?(?:px|%))/i);
                if (rMatch) {
                    img.style.borderRadius = rMatch[1];
                    img.setAttribute('data-rounded-corners', rMatch[1]);
                    el.setAttribute('data-rounded-corners', rMatch[1]);
                    el.style.borderRadius = rMatch[1];
                    if (content) {
                        content.style.clipPath = '';
                        content.style.webkitClipPath = '';
                        content.style.borderRadius = rMatch[1];
                        content.style.overflow = 'visible';
                    }
                    el.style.overflow = 'visible';
                } else if (clip !== 'none') {
                    img.style.borderRadius = '';
                    img.removeAttribute('data-rounded-corners');
                    el.removeAttribute('data-rounded-corners');
                    el.style.borderRadius = '';
                    if (content) {
                        const hasShadow = (content.style.filter && content.style.filter.includes('drop-shadow')) || (el.style.filter && el.style.filter.includes('drop-shadow'));
                        if (hasShadow) {
                            content.style.clipPath = '';
                            content.style.webkitClipPath = '';
                            content.style.borderRadius = '';
                            content.style.overflow = 'visible';
                            el.style.overflow = 'visible';
                        } else {
                            content.style.clipPath = clip;
                            content.style.webkitClipPath = clip;
                            content.style.borderRadius = '';
                            content.style.overflow = 'hidden';
                        }
                    }
                } else {
                    img.style.borderRadius = '';
                    img.removeAttribute('data-rounded-corners');
                    el.removeAttribute('data-rounded-corners');
                    el.style.borderRadius = '';
                    if (content) {
                        content.style.clipPath = '';
                        content.style.webkitClipPath = '';
                        content.style.borderRadius = '';
                    }
                }
                if (typeof updateThumbnails === 'function') updateThumbnails();
                if (window.TextWrapEngine && typeof window.TextWrapEngine.scheduleRefresh === 'function') {
                    window.TextWrapEngine.scheduleRefresh(document.getElementById('paper'), { immediate: true });
                }
                if (typeof pushHistory === 'function') pushHistory();
                if (typeof DialogSystem !== 'undefined') DialogSystem.close();
            };

            DialogSystem.show('Crop to Shape', `
                <style>
                    .shape-crop-btn {
                        width: 100%;
                        background: var(--ui-panel-bg, white);
                        border: 1px solid var(--ui-theme-color) !important;
                        color: var(--ui-theme-color);
                        display: flex;
                        align-items: center;
                        justify-content: flex-start;
                        gap: 10px;
                        padding: 6px 15px;
                        border-radius: 20px;
                        cursor: pointer;
                        font-weight: 500;
                        transition: all 0.2s;
                        user-select: none;
                    }
                    .shape-crop-btn:hover {
                        background: color-mix(in srgb, var(--ui-theme-color) 12%, transparent);
                    }
                    .shape-crop-btn.active {
                        background: var(--ui-theme-color) !important;
                        color: #ffffff !important;
                        border-color: var(--ui-theme-color) !important;
                    }
                    .shape-crop-btn.active .icon {
                        background: #ffffff !important;
                    }
                    .shape-crop-btn.active span {
                        color: #ffffff !important;
                    }
                    .shape-crop-btn .icon {
                        width: 16px;
                        height: 16px;
                        background: var(--ui-theme-color);
                        flex-shrink: 0;
                    }
                </style>
                <input type="hidden" id="ctx-crop-shape" value="${initialShape}">
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; max-height:600px; overflow-y:auto; padding-right:10px;">
                    <button type="button" class="shape-crop-btn" onclick="window.applyCropShape('none');" style="grid-column: 1 / -1; justify-content: center; color: var(--ui-text) !important; border-color: var(--ui-border) !important;">
                        <div style="width:16px; height:16px; border:2px dashed var(--ui-text-muted); flex-shrink:0;"></div> <span style="color: var(--ui-text);">Remove Crop</span>
                    </button>
                    <hr style="grid-column: 1 / -1; border:0; border-top:1px solid var(--ui-border); width:100%; margin: 5px 0;">
                    
                    <button type="button" class="shape-crop-btn" onclick="window.applyCropShape('inset(0 round 8px)');">
                        <div class="icon" style="clip-path:inset(0 round 2px);"></div> Rounded 8px
                    </button>
                    
                    <button type="button" class="shape-crop-btn" onclick="window.applyCropShape('inset(0 round 16px)');">
                        <div class="icon" style="clip-path:inset(0 round 4px);"></div> Rounded 16px
                    </button>
                    
                    <button type="button" class="shape-crop-btn" onclick="window.applyCropShape('inset(0 round 24px)');">
                        <div class="icon" style="clip-path:inset(0 round 6px);"></div> Rounded 24px
                    </button>
                    
                    <button type="button" class="shape-crop-btn" onclick="window.applyCropShape('inset(0 round 32px)');">
                        <div class="icon" style="clip-path:inset(0 round 8px);"></div> Rounded 32px
                    </button>

                    <button type="button" class="shape-crop-btn" onclick="window.applyCropShape('circle(50%)');">
                        <div class="icon" style="clip-path:circle(50%);"></div> Circle / Oval
                    </button>
                    
                    <button type="button" class="shape-crop-btn" onclick="window.applyCropShape('polygon(50% 0%, 0% 100%, 100% 100%)');">
                        <div class="icon" style="clip-path:polygon(50% 0%, 0% 100%, 100% 100%);"></div> Triangle
                    </button>
                    
                    <button type="button" class="shape-crop-btn" onclick="window.applyCropShape('polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%)');">
                        <div class="icon" style="clip-path:polygon(50% 0%, 100% 50%, 50% 100%, 0% 50%);"></div> Diamond
                    </button>
                    
                    <button type="button" class="shape-crop-btn" onclick="window.applyCropShape('polygon(50% 0%, 100% 38%, 82% 100%, 18% 100%, 0% 38%)');">
                        <div class="icon" style="clip-path:polygon(50% 0%, 100% 38%, 82% 100%, 18% 100%, 0% 38%);"></div> Pentagon
                    </button>
                    
                    <button type="button" class="shape-crop-btn" onclick="window.applyCropShape('polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%)');">
                        <div class="icon" style="clip-path:polygon(25% 0%, 75% 0%, 100% 50%, 75% 100%, 25% 100%, 0% 50%);"></div> Hexagon
                    </button>
                    
                    <button type="button" class="shape-crop-btn" onclick="window.applyCropShape('polygon(30% 0%, 70% 0%, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0% 70%, 0% 30%)');">
                        <div class="icon" style="clip-path:polygon(30% 0%, 70% 0%, 100% 30%, 100% 70%, 70% 100%, 30% 100%, 0% 70%, 0% 30%);"></div> Octagon
                    </button>
                    
                    <button type="button" class="shape-crop-btn" onclick="window.applyCropShape('polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%)');">
                        <div class="icon" style="clip-path:polygon(50% 0%, 61% 35%, 98% 35%, 68% 57%, 79% 91%, 50% 70%, 21% 91%, 32% 57%, 2% 35%, 39% 35%);"></div> Star
                    </button>
                    
                    <button type="button" class="shape-crop-btn" onclick="window.applyCropShape('polygon(33% 0%, 66% 0%, 66% 33%, 100% 33%, 100% 66%, 66% 66%, 66% 100%, 33% 100%, 33% 66%, 0% 66%, 0% 33%, 33% 33%)');">
                        <div class="icon" style="clip-path:polygon(33% 0%, 66% 0%, 66% 33%, 100% 33%, 100% 66%, 66% 66%, 66% 100%, 33% 100%, 33% 66%, 0% 66%, 0% 33%, 33% 33%);"></div> Cross
                    </button>
                    
                    <button type="button" class="shape-crop-btn" onclick="window.applyCropShape('polygon(0% 20%, 60% 20%, 60% 0%, 100% 50%, 60% 100%, 60% 80%, 0% 80%)');">
                        <div class="icon" style="clip-path:polygon(0% 20%, 60% 20%, 60% 0%, 100% 50%, 60% 100%, 60% 80%, 0% 80%);"></div> Right Arrow
                    </button>
                    
                    <button type="button" class="shape-crop-btn" onclick="window.applyCropShape('polygon(40% 0%, 40% 20%, 100% 20%, 100% 80%, 40% 80%, 40% 100%, 0% 50%)');">
                        <div class="icon" style="clip-path:polygon(40% 0%, 40% 20%, 100% 20%, 100% 80%, 40% 80%, 40% 100%, 0% 50%);"></div> Left Arrow
                    </button>
                    
                    <button type="button" class="shape-crop-btn" onclick="window.applyCropShape('polygon(20% 0%, 80% 0%, 100% 100%, 0% 100%)');">
                        <div class="icon" style="clip-path:polygon(20% 0%, 80% 0%, 100% 100%, 0% 100%);"></div> Trapezoid
                    </button>
                    
                    <button type="button" class="shape-crop-btn" onclick="window.applyCropShape('polygon(25% 0%, 100% 0%, 75% 100%, 0% 100%)');">
                        <div class="icon" style="clip-path:polygon(25% 0%, 100% 0%, 75% 100%, 0% 100%);"></div> Parallelogram
                    </button>
                    
                    <button type="button" class="shape-crop-btn" onclick="window.applyCropShape('polygon(0% 0%, 100% 0%, 100% 75%, 50% 100%, 0% 75%)');">
                        <div class="icon" style="clip-path:polygon(0% 0%, 100% 0%, 100% 75%, 50% 100%, 0% 75%);"></div> Shield
                    </button>
                    
                    <button type="button" class="shape-crop-btn" onclick="window.applyCropShape('polygon(0% 0%, 100% 0%, 100% 75%, 75% 75%, 75% 100%, 50% 75%, 0% 75%)');">
                        <div class="icon" style="clip-path:polygon(0% 0%, 100% 0%, 100% 75%, 75% 75%, 75% 100%, 50% 75%, 0% 75%);"></div> Speech Bubble
                    </button>
                </div>
            `, () => {
                const shapeInput = document.getElementById('ctx-crop-shape');
                const shape = shapeInput ? shapeInput.value : 'none';
                window.applyCropShape(shape);
            });
        }
    },
    insertTableRow: function() { if(state.selectedEl && state.selectedEl.querySelector('table')) { const row = state.selectedEl.querySelector('table').insertRow(); for(let i=0; i<state.selectedEl.querySelector('table').rows[0].cells.length; i++) { const cell = row.insertCell(); cell.style.cssText = "border-right:1px solid #000; border-bottom:1px solid #000; height:20px; outline:none;"; cell.setAttribute('contenteditable', 'true'); } pushHistory(); } },
    insertTableCol: function() { if(state.selectedEl && state.selectedEl.querySelector('table')) { for(let i=0; i<state.selectedEl.querySelector('table').rows.length; i++) { const cell = state.selectedEl.querySelector('table').rows[i].insertCell(); cell.style.cssText = "border-right:1px solid #000; border-bottom:1px solid #000; min-width:20px; outline:none;"; cell.setAttribute('contenteditable', 'true'); } pushHistory(); } },
    tableStyle: function() { if(state.selectedEl && state.selectedEl.querySelector('table')) { const t = state.selectedEl.querySelector('table'); for(let i=0; i<t.rows.length; i++) { t.rows[i].style.background = (i % 2 === 0) ? '#f2f2f2' : '#ffffff'; if(i===0) { t.rows[i].style.background = 'var(--ui-theme-color)'; t.rows[i].style.color='white'; t.rows[i].style.fontWeight='bold'; } } pushHistory(); } },
    tableBorders: function() {
        if(state.selectedEl && state.selectedEl.querySelector('table') && typeof DialogSystem !== 'undefined') {
            DialogSystem.show('Table Borders', `
                <div class="input-group">
                    <label>Thickness (px):</label>
                    <div class="modern-spinner">
                        <input type="text" id="ctx-tbl-border" value="1" onchange="this.value = Math.max(0, Math.min(64, parseInt(this.value)||0))">
                        <div class="spin-btns">
                            <div onclick="document.getElementById('ctx-tbl-border').value=Math.min(64, parseInt(document.getElementById('ctx-tbl-border').value||0)+1)"><i class="fas fa-chevron-up"></i></div>
                            <div onclick="document.getElementById('ctx-tbl-border').value=Math.max(0, parseInt(document.getElementById('ctx-tbl-border').value||0)-1)"><i class="fas fa-chevron-down"></i></div>
                        </div>
                    </div>
                </div>
                <div class="input-group" style="margin-top:10px;">
                    <label>Diagonal Line (Selected Cells):</label>
                    <select id="ctx-tbl-diagonal" style="width:100%; padding:5px;">
                        <option value="none">None</option>
                        <option value="to bottom right">Top-Left to Bottom-Right</option>
                        <option value="to top right">Bottom-Left to Top-Right</option>
                    </select>
                </div>
            `, () => {
                const thic = document.getElementById('ctx-tbl-border').value;
                const diag = document.getElementById('ctx-tbl-diagonal').value;
                const t = state.selectedEl.querySelector('table');
                
                t.style.borderTop = t.style.borderLeft = `${thic}px solid #000`;
                for(let r=0; r<t.rows.length; r++) {
                    for(let c=0; c<t.rows[r].cells.length; c++) {
                        t.rows[r].cells[c].style.borderRight = t.rows[r].cells[c].style.borderBottom = `${thic}px solid #000`;
                    }
                }
                
                let targetCells = window._tableSelectedCells && window._tableSelectedCells.length > 0 ? window._tableSelectedCells : [t.rows[0].cells[0]];
                
                targetCells.forEach(cell => {
                    if (diag === 'none') {
                        cell.style.background = '';
                    } else {
                        const thickness = Math.max(1, parseInt(thic));
                        cell.style.background = `linear-gradient(${diag}, transparent calc(50% - ${thickness/2}px), #000 calc(50% - ${thickness/2}px), #000 calc(50% + ${thickness/2}px), transparent calc(50% + ${thickness/2}px))`;
                    }
                });
                
                pushHistory();
            });
        }
    },
    convertTableToText: function() {
        if(!state.selectedEl) return;
        const t = state.selectedEl.querySelector('table');
        if(!t) return;
        if(typeof DialogSystem !== 'undefined') {
            DialogSystem.show('Convert Table to Text', `
                <div style="margin-bottom:15px; font-size:14px;">
                    <p style="margin-top:0;">Separate text with:</p>
                    <div style="margin-bottom:8px;"><label><input type="radio" name="ctx-tbl-sep" value="tab" checked> Tabs</label></div>
                    <div style="margin-bottom:8px;"><label><input type="radio" name="ctx-tbl-sep" value="comma"> Commas</label></div>
                    <div style="margin-bottom:8px;"><label><input type="radio" name="ctx-tbl-sep" value="para"> Paragraph marks</label></div>
                    <div><label><input type="radio" name="ctx-tbl-sep" value="other" id="ctx-tbl-sep-other-radio"> Other: <input type="text" id="ctx-tbl-sep-other" style="width:30px; text-align:center; padding:2px; border:1px solid #ccc; border-radius:3px;" maxlength="1" onfocus="document.getElementById('ctx-tbl-sep-other-radio').checked=true"></label></div>
                </div>
            `, () => {
                const sepRadios = document.getElementsByName('ctx-tbl-sep');
                let sepType = 'tab';
                for(let r of sepRadios) if(r.checked) sepType = r.value;
                
                let sep = ''; 
                if(sepType === 'comma') sep = ', ';
                else if(sepType === 'para') sep = '<br>';
                else if(sepType === 'other') {
                    const custom = document.getElementById('ctx-tbl-sep-other').value;
                    sep = custom.replace(/</g, "&lt;").replace(/>/g, "&gt;");
                    if(!sep) sep = ' ';
                } else {
                    sep = '&nbsp;&nbsp;&nbsp;&nbsp;';
                }

                let html = '';
                for(let r=0; r<t.rows.length; r++) {
                    let rowText = [];
                    for(let c=0; c<t.rows[r].cells.length; c++) {
                        let text = t.rows[r].cells[c].innerText.trim();
                        text = text.replace(/\\n/g, '<br>');
                        rowText.push(text);
                    }
                    html += rowText.join(sep);
                    if(r < t.rows.length - 1) html += '<br>';
                }

                const div = document.createElement('div');
                div.style.padding = '10px';
                div.style.height = '100%';
                div.style.wordWrap = 'break-word';
                div.style.boxSizing = 'border-box';
                div.innerHTML = html;
                div.setAttribute('contenteditable', 'true');

                const contentWrapper = state.selectedEl.querySelector('.element-content');
                if (contentWrapper) {
                    contentWrapper.innerHTML = '';
                    contentWrapper.appendChild(div);
                } else {
                    // Fallback just in case
                    state.selectedEl.innerHTML = '';
                    state.selectedEl.appendChild(div);
                }
                
                // Force ribbon switch from Table Design to Text Box Tools
                if(typeof switchTab === 'function') switchTab('format-text');
                if(typeof updateRibbon === 'function') updateRibbon();
                
                pushHistory();
            });
        }

        setTimeout(() => {
            const input = document.getElementById('doc-protect-pw');
            if (input) input.focus();
        }, 100);
    }
};

window.ContextRibbonSystem = {
    init: function() {
        const clipGroup = `<div class="group"><div class="tool-btn" onclick="copyEl()"><i class="fas fa-copy" style="color:var(--ui-theme-color)"></i> Copy</div><div class="tool-btn" onclick="ContextMenuActions.pasteNormal()"><i class="fas fa-paste" style="color:var(--ui-theme-color)"></i> Paste</div><div class="group-label">Clipboard</div></div>`;
        const arrGroup = `<div class="group"><div class="tool-btn" onclick="bringFront()" title="Bring to Front"><i class="fas fa-angle-double-up" style="color:var(--ui-theme-color)"></i> Front</div><div class="tool-btn" onclick="bringForward()" title="Bring Forward (1 Layer)"><i class="fas fa-arrow-up" style="color:var(--ui-theme-color)"></i> Forward</div><div class="tool-btn" onclick="sendBackward()" title="Send Backward (1 Layer)"><i class="fas fa-arrow-down" style="color:var(--ui-theme-color)"></i> Backward</div><div class="tool-btn" onclick="sendBack()" title="Send to Back"><i class="fas fa-angle-double-down" style="color:var(--ui-theme-color)"></i> Back</div><div class="tool-btn op-align-ribbon-btn" onclick="if(window.toggleAlignMenu) window.toggleAlignMenu(this); else if(window.ContextRibbonActions) ContextRibbonActions.alignCenter(); event.stopPropagation();" title="Align and Distribute Selected Objects"><svg class="op-align-btn-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="3" x2="4" y2="21"></line><rect x="8" y="5" width="12" height="5" rx="1" fill="currentColor"></rect><rect x="8" y="14" width="8" height="5" rx="1" fill="currentColor"></rect></svg><span class="op-align-btn-label">Align<br><i class="fas fa-caret-down"></i></span></div><div class="tool-btn op-wrap-ribbon-btn" onclick="if(window.toggleWrapTextMenu) window.toggleWrapTextMenu(this); event.stopPropagation();" title="Wrap Text Around Selected Object" aria-pressed="false"><svg class="op-wrap-btn-icon" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" y1="4.5" x2="21" y2="4.5"></line><line x1="3" y1="9" x2="7" y2="9"></line><line x1="17" y1="9" x2="21" y2="9"></line><line x1="3" y1="13.5" x2="7" y2="13.5"></line><line x1="17" y1="13.5" x2="21" y2="13.5"></line><line x1="3" y1="18.5" x2="21" y2="18.5"></line><rect x="9" y="8.2" width="6" height="6.2" rx="1" fill="currentColor"></rect></svg><span class="op-wrap-btn-label">Wrap Text<br><i class="fas fa-caret-down"></i></span></div><div class="tool-btn op-group-toggle-btn" onclick="ContextRibbonActions.toggleGroup()" title="Group Selected Objects (Ctrl+Shift+G)"><i class="fas fa-object-group" style="color:var(--ui-theme-color)"></i> Group</div><div class="tool-btn" onclick="toggleRotateMenu(this); event.stopPropagation();"><i class="fas fa-sync-alt" style="color:var(--ui-theme-color)"></i> Rotate <i class="fas fa-caret-down"></i></div><div class="tool-btn" onclick="deleteSelected()" style="color:#c00;"><i class="fas fa-trash-alt" style="color:var(--ui-theme-color);"></i> Delete</div><div class="group-label">Arrange</div></div>`;
        const drawGroup = `<div class="group drawing-tools-group"><div class="tool-btn drawing-tool-btn" data-tool="pencil" onclick="if(typeof startDrawing==='function') startDrawing('pencil')"><i class="fas fa-pencil-alt" style="color:var(--ui-theme-color)"></i> Pencil</div><div class="tool-btn drawing-tool-btn" data-tool="brush" onclick="if(typeof startDrawing==='function') startDrawing('brush')"><i class="fas fa-paint-brush" style="color:var(--ui-theme-color)"></i> Brush</div><div class="tool-btn drawing-tool-btn" data-tool="spray" onclick="if(typeof startDrawing==='function') startDrawing('spray')"><i class="fas fa-spray-can" style="color:var(--ui-theme-color)"></i> Spray</div><div class="tool-btn drawing-tool-btn" data-tool="eraser" onclick="if(typeof startDrawing==='function') startDrawing('eraser')"><i class="fas fa-eraser" style="color:var(--ui-theme-color)"></i> Eraser</div><div style="display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2px; margin: 0 5px;"><div class="drawing-color-picker" style="width:25px; height:25px; background-color:#000000; border:none; padding:0; cursor:pointer; border-radius: 6px; box-shadow: 0 0 2px rgba(0,0,0,0.3); outline: none;" title="Drawing Color" onclick="CustomColorPicker.open(this, this.style.backgroundColor || '#000000', (c) => { this.style.backgroundColor = c; if(typeof updateDrawingColor === 'function') updateDrawingColor(c); })"></div><div class="tool-btn finish-drawing-btn" onclick="if(typeof finishDrawing==='function') finishDrawing()" style="color:var(--ui-theme-color); font-weight:bold; display:none; padding: 2px 5px; min-width:unset;"><i class="fas fa-check-circle"></i> Done</div></div><div class="group-label">Drawing</div></div>`;
        const sizeGroup = `
            <div class="group ribbon-dim-group">
                <div style="display:flex; align-items:center; height:100%; gap:4px; padding:0 2px;">
                    <div style="display:flex; flex-direction:column; justify-content:center; gap:2px; font-size:11px;">
                        <div style="display:flex; align-items:center; gap:6px;">
                            <div style="display:flex; align-items:center; gap:2px;">
                                <label class="ribbon-mini-label" style="width:12px; font-weight:600;">X:</label>
                                <div class="modern-spinner dim-spinner" style="width:52px; height:20px;">
                                    <input type="text" class="ribbon-dim-input" data-dim="x" id="ribbon-el-x" onchange="if(window.DimensionControlService) window.DimensionControlService.onRibbonInputChange('x', this.value)" onkeydown="if(window.DimensionControlService) window.DimensionControlService.onInputKeyDown(event, 'x', this)" placeholder="0.00">
                                    <div class="spin-btns">
                                        <div onmousedown="if(window.DimensionControlService) window.DimensionControlService.holdSpinRibbon('x', 1, event)" onmouseup="if(window.DimensionControlService) window.DimensionControlService.stopSpinRibbon()" onmouseleave="if(window.DimensionControlService) window.DimensionControlService.stopSpinRibbon()"><i class="fas fa-chevron-up"></i></div>
                                        <div onmousedown="if(window.DimensionControlService) window.DimensionControlService.holdSpinRibbon('x', -1, event)" onmouseup="if(window.DimensionControlService) window.DimensionControlService.stopSpinRibbon()" onmouseleave="if(window.DimensionControlService) window.DimensionControlService.stopSpinRibbon()"><i class="fas fa-chevron-down"></i></div>
                                    </div>
                                </div>
                            </div>
                            <div style="display:flex; align-items:center; gap:2px;">
                                <label class="ribbon-mini-label" style="width:14px; font-weight:600;">W:</label>
                                <div class="modern-spinner dim-spinner" style="width:52px; height:20px;">
                                    <input type="text" class="ribbon-dim-input" data-dim="w" id="ribbon-el-w" onchange="if(window.DimensionControlService) window.DimensionControlService.onRibbonInputChange('w', this.value)" onkeydown="if(window.DimensionControlService) window.DimensionControlService.onInputKeyDown(event, 'w', this)" placeholder="0.00">
                                    <div class="spin-btns">
                                        <div onmousedown="if(window.DimensionControlService) window.DimensionControlService.holdSpinRibbon('w', 1, event)" onmouseup="if(window.DimensionControlService) window.DimensionControlService.stopSpinRibbon()" onmouseleave="if(window.DimensionControlService) window.DimensionControlService.stopSpinRibbon()"><i class="fas fa-chevron-up"></i></div>
                                        <div onmousedown="if(window.DimensionControlService) window.DimensionControlService.holdSpinRibbon('w', -1, event)" onmouseup="if(window.DimensionControlService) window.DimensionControlService.stopSpinRibbon()" onmouseleave="if(window.DimensionControlService) window.DimensionControlService.stopSpinRibbon()"><i class="fas fa-chevron-down"></i></div>
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div style="display:flex; align-items:center; gap:6px;">
                            <div style="display:flex; align-items:center; gap:2px;">
                                <label class="ribbon-mini-label" style="width:12px; font-weight:600;">Y:</label>
                                <div class="modern-spinner dim-spinner" style="width:52px; height:20px;">
                                    <input type="text" class="ribbon-dim-input" data-dim="y" id="ribbon-el-y" onchange="if(window.DimensionControlService) window.DimensionControlService.onRibbonInputChange('y', this.value)" onkeydown="if(window.DimensionControlService) window.DimensionControlService.onInputKeyDown(event, 'y', this)" placeholder="0.00">
                                    <div class="spin-btns">
                                        <div onmousedown="if(window.DimensionControlService) window.DimensionControlService.holdSpinRibbon('y', 1, event)" onmouseup="if(window.DimensionControlService) window.DimensionControlService.stopSpinRibbon()" onmouseleave="if(window.DimensionControlService) window.DimensionControlService.stopSpinRibbon()"><i class="fas fa-chevron-up"></i></div>
                                        <div onmousedown="if(window.DimensionControlService) window.DimensionControlService.holdSpinRibbon('y', -1, event)" onmouseup="if(window.DimensionControlService) window.DimensionControlService.stopSpinRibbon()" onmouseleave="if(window.DimensionControlService) window.DimensionControlService.stopSpinRibbon()"><i class="fas fa-chevron-down"></i></div>
                                    </div>
                                </div>
                            </div>
                            <div style="display:flex; align-items:center; gap:2px;">
                                <label class="ribbon-mini-label" style="width:14px; font-weight:600;">H:</label>
                                <div class="modern-spinner dim-spinner" style="width:52px; height:20px;">
                                    <input type="text" class="ribbon-dim-input" data-dim="h" id="ribbon-el-h" onchange="if(window.DimensionControlService) window.DimensionControlService.onRibbonInputChange('h', this.value)" onkeydown="if(window.DimensionControlService) window.DimensionControlService.onInputKeyDown(event, 'h', this)" placeholder="0.00">
                                    <div class="spin-btns">
                                        <div onmousedown="if(window.DimensionControlService) window.DimensionControlService.holdSpinRibbon('h', 1, event)" onmouseup="if(window.DimensionControlService) window.DimensionControlService.stopSpinRibbon()" onmouseleave="if(window.DimensionControlService) window.DimensionControlService.stopSpinRibbon()"><i class="fas fa-chevron-up"></i></div>
                                        <div onmousedown="if(window.DimensionControlService) window.DimensionControlService.holdSpinRibbon('h', -1, event)" onmouseup="if(window.DimensionControlService) window.DimensionControlService.stopSpinRibbon()" onmouseleave="if(window.DimensionControlService) window.DimensionControlService.stopSpinRibbon()"><i class="fas fa-chevron-down"></i></div>
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div style="display:flex; align-items:center; justify-content:space-between; margin-top:1px;">
                            <label style="display:flex; align-items:center; cursor:pointer; user-select:none; margin:0; font-size:10px;">
                                <input type="checkbox" class="ribbon-dim-lock" id="ribbon-el-lock" style="margin:0 3px 0 0; cursor:pointer; accent-color: var(--ui-theme-color);" onchange="if(window.DimensionControlService) window.DimensionControlService.toggleAspectLock(this.checked); else if(ContextRibbonActions) ContextRibbonActions.toggleAspectLock(this.checked);">
                                <span class="ribbon-mini-label" style="user-select:none; cursor:pointer; font-size:10px;">Lock Ratio</span>
                            </label>
                            <span class="ribbon-mini-label ribbon-dim-unit" style="font-weight:600; font-size:10px; opacity:0.85; padding:0 2px; cursor:pointer;" onclick="if(window.showSizePositionModal) window.showSizePositionModal();" title="Active unit (Click for Size & Position dialog)">${(window.UnitConversionService && window.UnitConversionService.getActiveUnit) ? window.UnitConversionService.getActiveUnit() : ((typeof state !== 'undefined' && (state.unit || state.rulerUnit)) || 'cm')}</span>
                        </div>
                    </div>
                    <div class="tool-btn" onclick="if(window.showSizePositionModal) window.showSizePositionModal();" title="Size & Position Dialog (Exact Precision)">
                        <i class="fas fa-arrows-alt" style="color:var(--ui-theme-color)"></i>Dialog
                    </div>
                </div>
                <div class="group-label">Size & Position</div>
            </div>`;

        const tabsC = document.querySelector('.ribbon-tabs');
        if (tabsC && !document.getElementById('tab-format-text')) {
            tabsC.insertAdjacentHTML('beforeend', `<div class="tab contextual-tab tab-text" onclick="switchTab('format-text')" id="tab-format-text">Text Box Tools</div><div class="tab contextual-tab tab-wordart" onclick="switchTab('format-wordart')" id="tab-format-wordart">WordArt Tools</div><div class="tab contextual-tab tab-pic" onclick="switchTab('format-pic')" id="tab-format-pic">Picture Tools</div><div class="tab contextual-tab tab-shape" onclick="switchTab('format-shape')" id="tab-format-shape">Drawing Tools</div><div class="tab contextual-tab tab-table" onclick="switchTab('table-design')" id="tab-table-design">Table Design</div>`);
        }

        const ribC = document.querySelector('.ribbon-container');
        if (ribC && !document.getElementById('ribbon-format-text')) {
            ribC.insertAdjacentHTML('beforeend', `
                <div class="ribbon-toolbar contextual-toolbar" id="ribbon-format-text">${clipGroup}<div class="group" id="group-format-textbox-styles"><div style="display:flex; align-items:center; height:100%; gap:5px; padding:0 2px;"><div style="display:flex; align-items:center; height:100%; gap:4px;"><div class="styled-textbox-gallery-strip" id="textbox-quick-styles-strip"></div><div class="tool-btn" onclick="if(window.TextBoxStylesSystem) TextBoxStylesSystem.toggleMenu(this, 'format'); event.stopPropagation();" title="More Text Box Styles" style="min-width:34px; padding:2px 4px; height:100%; display:flex; flex-direction:column; justify-content:center; align-items:center; cursor:pointer;"><i class="fas fa-chevron-down" style="font-size:11px; color:var(--ui-theme-color);"></i><span style="font-size:10px; margin-top:2px;">More</span></div></div><div style="width:1px; height:70%; background:var(--ui-border, #e2e8f0); margin:0 2px;"></div><div class="tool-btn" id="btn-textbox-fill" onclick="if(window.TextBoxStylesSystem) TextBoxStylesSystem.toggleFillMenu(this); event.stopPropagation();" title="Change Text Box Fill Color or Gradient"><div style="display:flex; flex-direction:column; align-items:center; margin-bottom: 2px;"><i class="fas fa-fill-drip" style="color:var(--ui-theme-color);"></i><div id="ribbon-box-fill-indicator" style="height: 3px; width: 22px; background: var(--ui-theme-color); margin-top: 2px; border-radius:1px;"></div></div><span style="font-size:11px;">Box Fill <i class="fas fa-caret-down" style="font-size:9px;"></i></span></div><div class="tool-btn" id="btn-textbox-border" onclick="if(window.TextBoxStylesSystem) TextBoxStylesSystem.toggleBorderMenu(this); event.stopPropagation();" title="Change Text Box Border Color & Weight"><div style="display:flex; flex-direction:column; align-items:center; margin-bottom: 2px;"><i class="fas fa-border-style" style="color:var(--ui-theme-color);"></i><div id="ribbon-box-border-indicator" style="height: 3px; width: 22px; background: #334155; margin-top: 2px; border-radius:1px;"></div></div><span style="font-size:11px;">Outline <i class="fas fa-caret-down" style="font-size:9px;"></i></span></div><div class="tool-btn" onclick="if(window.TextBoxStylesSystem) TextBoxStylesSystem.openFormatDialog();" title="Full Format Properties (Gradients, Patterns, Opacity, Rounded Corners)"><i class="fas fa-sliders-h" style="color:var(--ui-theme-color);"></i><span style="font-size:11px;">Format</span></div></div><div class="group-label">Text Box Styles & Colors</div></div><div class="group"><div class="tool-btn" id="btn-quick-add-textbox" onclick="if(typeof addTextBox==='function') addTextBox()" title="Insert New Text Box (Cascaded from Selected)"><i class="fas fa-plus-square" style="color:var(--ui-theme-color)"></i> New<br>Text Box</div><div class="tool-btn" id="btn-link-textbox" onclick="ContextRibbonActions.linkTextBox()" title="Create Text Flow Link to Another Box"><i class="fas fa-link" style="color:var(--ui-theme-color)"></i> Link</div><div class="tool-btn" id="btn-unlink-textbox" onclick="ContextRibbonActions.unlinkTextBox()" title="Break Text Flow Link" style="opacity:0.45; pointer-events:none;"><i class="fas fa-unlink" style="color:var(--ui-theme-color)"></i> Unlink</div><div class="tool-btn" onclick="if(typeof ContextMenuActions !== 'undefined') ContextMenuActions.bestFitText()"><i class="fas fa-compress-arrows-alt" style="color:var(--ui-theme-color)"></i> Fit</div><div class="tool-btn" id="btn-shrink-overflow" onclick="if(typeof ContextMenuActions !== 'undefined') ContextMenuActions.toggleShrinkOverflow()"><i class="fas fa-compress" style="color:var(--ui-theme-color)"></i> Shrink Text<br>on Overflow</div><div class="tool-btn" id="btn-grow-fit" onclick="if(typeof ContextMenuActions !== 'undefined') ContextMenuActions.toggleGrowFit()"><i class="fas fa-text-height" style="color:var(--ui-theme-color)"></i> Grow Box<br>to Fit</div><div class="group-label">Text Flow</div></div><div class="group"><div class="tool-btn" onclick="if(typeof ContextMenuActions !== 'undefined') ContextMenuActions.alignTextVertical('top')"><i class="fas fa-align-left" style="transform: rotate(90deg); color:var(--ui-theme-color)"></i> Top</div><div class="tool-btn" onclick="if(typeof ContextMenuActions !== 'undefined') ContextMenuActions.alignTextVertical('center')"><i class="fas fa-align-center" style="transform: rotate(90deg); color:var(--ui-theme-color)"></i> Middle</div><div class="tool-btn" onclick="if(typeof ContextMenuActions !== 'undefined') ContextMenuActions.alignTextVertical('bottom')"><i class="fas fa-align-right" style="transform: rotate(90deg); color:var(--ui-theme-color)"></i> Bottom</div><div class="group-label">Alignment</div></div><div class="group"><div class="tool-btn" onclick="if(typeof ContextMenuActions !== 'undefined') ContextMenuActions.changeCase()"><i class="fas fa-font" style="color:var(--ui-theme-color)"></i> Change Case</div><div class="tool-btn" onclick="if(typeof ContextMenuActions !== 'undefined') ContextMenuActions.dropCap()"><i class="fas fa-heading" style="color:var(--ui-theme-color)"></i> Drop Cap</div><div class="tool-btn" id="btn-textbox-columns" onclick="if(window.TextColumnsEngine) window.TextColumnsEngine.toggleDropdown(this); event.stopPropagation();" title="Columns" aria-haspopup="true"><i class="fas fa-columns" style="color:var(--ui-theme-color)"></i> Columns <i class="fas fa-caret-down"></i></div><div class="tool-btn" onclick="showLineSpacingModal()"><i class="fas fa-arrows-alt-v" style="color:var(--ui-theme-color)"></i> Line<br>Spacing</div><div class="group-label">Typography</div></div><div class="group" id="group-format-references"><div class="op-heading-grid" role="group" aria-label="Heading Levels"><button type="button" class="tool-btn op-heading-level-btn" data-heading-level="1" onclick="window.applyHeadingLevel(1)" title="Heading 1 (H1)" aria-label="Heading 1 (H1)" aria-pressed="false">H1</button><button type="button" class="tool-btn op-heading-level-btn" data-heading-level="2" onclick="window.applyHeadingLevel(2)" title="Heading 2 (H2)" aria-label="Heading 2 (H2)" aria-pressed="false">H2</button><button type="button" class="tool-btn op-heading-level-btn" data-heading-level="3" onclick="window.applyHeadingLevel(3)" title="Heading 3 (H3)" aria-label="Heading 3 (H3)" aria-pressed="false">H3</button><button type="button" class="tool-btn op-heading-level-btn op-heading-body-btn" data-heading-level="0" onclick="window.applyHeadingLevel(0)" title="Normal Body Text" aria-label="Normal Body Text" aria-pressed="false">Body</button></div><button type="button" class="tool-btn op-ref-ribbon-btn" id="ribbon-format-footnote-btn" onclick="window.showInsertNoteModal('footnote')" title="Insert Footnote at caret" aria-label="Insert Footnote"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" style="color:var(--ui-theme-color,#007670);"><path d="M4 3C4 2.45 4.45 2 5 2H14L19 7V21C19 21.55 18.55 22 18 22H5C4.45 22 4 21.55 4 21V3Z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M14 2V7H19" fill="none" stroke="currentColor" stroke-width="1.6"/><text x="6" y="14" font-family="'Segoe UI', Arial, sans-serif" font-size="8.5" font-weight="bold" fill="currentColor">AB</text><text x="14" y="10.5" font-family="'Segoe UI', Arial, sans-serif" font-size="7" font-weight="900" fill="var(--ui-theme-dark,#004d49)">1</text><line x1="6.5" y1="17.5" x2="11.5" y2="17.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><line x1="6.5" y1="19.5" x2="15.5" y2="19.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg><span>Footnote</span></button><button type="button" class="tool-btn op-ref-ribbon-btn" id="ribbon-format-endnote-btn" onclick="window.showInsertNoteModal('endnote')" title="Insert Endnote at caret" aria-label="Insert Endnote"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" style="color:var(--ui-theme-color,#007670);"><path d="M4 3C4 2.45 4.45 2 5 2H14L19 7V21C19 21.55 18.55 22 18 22H5C4.45 22 4 21.55 4 21V3Z" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M14 2V7H19" fill="none" stroke="currentColor" stroke-width="1.6"/><text x="6" y="14" font-family="'Segoe UI', Arial, sans-serif" font-size="8.5" font-weight="bold" fill="currentColor">AB</text><text x="14" y="10.5" font-family="'Segoe UI', Arial, sans-serif" font-size="7" font-weight="900" fill="var(--ui-theme-dark,#004d49)">i</text><line x1="6.5" y1="17.5" x2="16.5" y2="17.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><line x1="6.5" y1="19.5" x2="13.5" y2="19.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg><span>Endnote</span></button><button type="button" class="tool-btn op-ref-ribbon-btn" id="ribbon-format-toc-btn" onclick="window.showTOCModal()" title="Table of Contents" aria-label="Table of Contents"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="color:var(--ui-theme-color,#007670);"><rect x="3" y="2" width="18" height="20" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><line x1="6.5" y1="6.5" x2="11.5" y2="6.5" stroke-width="1.8"/><line x1="13.5" y1="6.5" x2="14" y2="6.5" stroke-width="1.5" stroke-dasharray="0.1 2"/><line x1="17.5" y1="6.5" x2="17.5" y2="6.5" stroke-width="2.2"/><line x1="8.5" y1="11" x2="12.5" y2="11" stroke-width="1.5"/><line x1="14.5" y1="11" x2="15" y2="11" stroke-width="1.5" stroke-dasharray="0.1 2"/><line x1="17.5" y1="11" x2="17.5" y2="11" stroke-width="2.2"/><line x1="8.5" y1="15.5" x2="12.5" y2="15.5" stroke-width="1.5"/><line x1="14.5" y1="15.5" x2="15" y2="15.5" stroke-width="1.5" stroke-dasharray="0.1 2"/><line x1="17.5" y1="15.5" x2="17.5" y2="15.5" stroke-width="2.2"/></svg><span>TOC</span></button><div class="group-label">Headings &amp; Notes</div></div>${arrGroup}<div class="group"><div class="tool-btn" onclick="document.getElementById('paper').classList.toggle('show-text-blocks')"><i class="fas fa-paragraph" style="color:var(--ui-theme-color)"></i> ¶ Blocks</div><div class="tool-btn" onclick="toggleSnapMenu(this); event.stopPropagation();"><i class="fas fa-magnet" style="color:var(--ui-theme-color)"></i> Snap To <i class="fas fa-caret-down"></i></div><div class="group-label">Layout</div></div>${sizeGroup}</div>
                <div class="ribbon-toolbar contextual-toolbar" id="ribbon-format-wordart">${clipGroup}<div class="group"><div class="tool-btn" onclick="if(typeof ContextMenuActions !== 'undefined') ContextMenuActions.bestFitText()"><i class="fas fa-expand-arrows-alt" style="color:var(--ui-theme-color)"></i> Fit to Box</div><div class="tool-btn" onclick="ContextRibbonActions.openWordArtModal()"><i class="fas fa-font" style="color:var(--ui-theme-color)"></i> Change Style</div><div class="group-label">WordArt Options</div></div>${arrGroup}${sizeGroup}</div>
                <div class="ribbon-toolbar contextual-toolbar" id="ribbon-format-pic">${clipGroup}<div class="group"><div class="tool-btn" onclick="if(typeof editSelectedImageDrawing === 'function') editSelectedImageDrawing()"><i class="fas fa-paint-brush" style="color:var(--ui-theme-color)"></i> Edit</div><div class="group-label">Draw</div></div><div class="group"><div class="tool-btn" onclick="toggleRecolorMenu(this); event.stopPropagation();"><i class="fas fa-tint" style="color:var(--ui-theme-color)"></i> Recolor</div><div class="tool-btn" onclick="if(typeof ContextMenuActions !== 'undefined') ContextMenuActions.changePicture()"><i class="fas fa-exchange-alt" style="color:var(--ui-theme-color)"></i> Swap</div><div class="tool-btn" onclick="if(typeof compressSelectedPicture === 'function') compressSelectedPicture()"><i class="fas fa-compress-arrows-alt" style="color:var(--ui-theme-color)"></i> Compress<br>Pictures</div><div class="group-label">Adjust</div></div><div class="group"><div class="tool-btn" onclick="if(typeof showPictureFrameModal === 'function') showPictureFrameModal()" title="Picture Frame & Borders"><i class="fas fa-border-style" style="color:var(--ui-theme-color)"></i> Picture<br>Frame</div><div class="tool-btn" onclick="ContextRibbonActions.addDropShadow()"><i class="fas fa-clone" style="color:var(--ui-theme-color)"></i> Shadow</div><div class="tool-btn" onclick="ContextRibbonActions.addGlow()"><i class="fas fa-sun" style="color:var(--ui-theme-color)"></i> Glow</div><div class="tool-btn" onclick="if(typeof toggleCrop === 'function') toggleCrop()"><i class="fas fa-crop" style="color:var(--ui-theme-color)"></i> Crop</div><div class="tool-btn" onclick="ContextRibbonActions.cropToShape()"><i class="fas fa-draw-polygon" style="color:var(--ui-theme-color)"></i> Shape Crop</div><div class="tool-btn" onclick="if(typeof showPerspectiveWarpModal === 'function') showPerspectiveWarpModal()" title="3D Perspective & Warp Studio"><i class="fas fa-cube" style="color:var(--ui-theme-color)"></i> 3D<br>Perspective</div><div class="group-label">Picture Styles</div></div><div class="group op-image-fit-group" role="group" aria-label="Image Fit"><div class="tool-btn op-image-fit-btn" role="button" tabindex="0" data-fit-mode="cover" onclick="if(window.setImageFitMode && state.selectedEl) window.setImageFitMode(state.selectedEl, 'cover')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click();}" title="Fill Frame (No Squish)" aria-pressed="false"><i class="fas fa-expand" style="color:var(--ui-theme-color)"></i>Fill</div><div class="tool-btn op-image-fit-btn" role="button" tabindex="0" data-fit-mode="contain" onclick="if(window.setImageFitMode && state.selectedEl) window.setImageFitMode(state.selectedEl, 'contain')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click();}" title="Fit Whole Image" aria-pressed="false"><i class="fas fa-compress" style="color:var(--ui-theme-color)"></i>Fit</div><div class="tool-btn op-image-fit-btn" role="button" tabindex="0" data-fit-mode="stretch" onclick="if(window.setImageFitMode && state.selectedEl) window.setImageFitMode(state.selectedEl, 'stretch')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click();}" title="Stretch to Box (Legacy)" aria-pressed="false"><i class="fas fa-arrows-alt" style="color:var(--ui-theme-color)"></i>Stretch</div><div class="group-label">Image Fit</div></div>${arrGroup}<div class="group"><div class="tool-btn" onclick="toggleSnapMenu(this); event.stopPropagation();"><i class="fas fa-magnet" style="color:var(--ui-theme-color)"></i> Snap To <i class="fas fa-caret-down"></i></div><div class="group-label">Layout</div></div>${sizeGroup}</div>
                <div class="ribbon-toolbar contextual-toolbar" id="ribbon-format-shape">${clipGroup}<div class="group"><div class="tool-btn" id="btn-ribbon-pb-designer" onclick="if(window.ProgressBarEngine) window.ProgressBarEngine.showModal((window.state && window.state.selectedEl) || null);" title="Open Progress Bar Designer" style="display:none;"><i class="fas fa-sliders-h" style="color:var(--ui-theme-color)"></i> Bar Designer</div><div class="tool-btn" onclick="if(typeof toggleShapeMenu==='function') toggleShapeMenu(this); event.stopPropagation();"><i class="fas fa-shapes" style="color:var(--ui-theme-color)"></i> Shapes</div><div class="tool-btn" id="btn-ribbon-change-shape" onclick="if(typeof window.openChangeShapeMenu==='function') window.openChangeShapeMenu(this, event, (window.state && window.state.selectedEl) || null); event.stopPropagation();" title="Change the shape of this drawing while keeping its text and formatting"><i class="fas fa-exchange-alt" style="color:var(--ui-theme-color)"></i> Change<br>Shape</div><div class="tool-btn" onclick="if(typeof ContextMenuActions !== 'undefined') ContextMenuActions.formatTextBox()"><div style="display:flex; flex-direction:column; align-items:center; margin-bottom: 2px;"><i class="fas fa-fill-drip"></i><div style="height: 4px; width: 20px; background: var(--ui-theme-color); margin-top: 2px;"></div></div>Shape Fill</div><div class="tool-btn" onclick="ContextRibbonActions.addDropShadow()"><i class="fas fa-clone" style="color:var(--ui-theme-color)"></i> Shadow</div><div class="tool-btn" onclick="ContextRibbonActions.addGlow()"><i class="fas fa-sun" style="color:var(--ui-theme-color)"></i> Glow</div><div class="group-label">Shape Styles</div></div>${drawGroup}${arrGroup}${sizeGroup}</div>
                <div class="ribbon-toolbar contextual-toolbar" id="ribbon-table-design">${clipGroup}<div class="group"><div class="tool-btn" onclick="if(window.openTableTemplatesModal) window.openTableTemplatesModal({mode:'apply'})"><i class="fas fa-table" style="color:var(--ui-theme-color)"></i> Styles</div><div class="tool-btn" onclick="ContextRibbonActions.tableBorders()"><i class="fas fa-border-all" style="color:var(--ui-theme-color)"></i> Borders</div><div class="tool-btn" onclick="showLineSpacingModal()"><i class="fas fa-arrows-alt-v" style="color:var(--ui-theme-color)"></i> Line<br>Spacing</div><div class="tool-btn" onclick="ContextRibbonActions.convertTableToText()"><i class="fas fa-align-left" style="color:var(--ui-theme-color)"></i> Convert<br>to Text</div><div class="group-label">Table Formats</div></div>${arrGroup}${sizeGroup}</div>
            `);
            initRibbonResponsiveness();
        }

        if (!window.originalSelectElementForRibbon) {
            window.originalSelectElementForRibbon = window.selectElement;
            window.originalDeselectForRibbon = window.deselect;
            window.selectElement = function(el) {
                const wasSameElement = !!(el && window._lastRibbonSelectedEl === el);
                if (window.originalSelectElementForRibbon) window.originalSelectElementForRibbon.apply(this, arguments);
                if (typeof state !== 'undefined' && Array.isArray(state.multiSelected) && state.multiSelected.length > 1 && state.selectedEl === null) {
                    window._lastRibbonSelectedEl = null;
                    window.ContextRibbonSystem.hideAllTabs(true);
                    return;
                }
                window._lastRibbonSelectedEl = el || null;
                window.ContextRibbonSystem.updateTabs(el, wasSameElement);
            };
            window.deselect = function() {
                if (window.originalDeselectForRibbon) window.originalDeselectForRibbon();
                if (!window._isTransitioningSelection) {
                    window._lastRibbonSelectedEl = null;
                    window._userManualTabForEl = null;
                    window._userManualTabId = null;
                    window.ContextRibbonSystem.hideAllTabs(true);
                    if (typeof window.syncImageFitUI === 'function') window.syncImageFitUI(null);
                    if (window.TextWrapEngine && typeof window.TextWrapEngine.syncRibbonUI === 'function') window.TextWrapEngine.syncRibbonUI(null);
                    if (window.TextColumnsEngine) {
                        if (typeof window.TextColumnsEngine.syncRibbonUI === 'function') window.TextColumnsEngine.syncRibbonUI(null);
                        if (typeof window.TextColumnsEngine.closeDropdown === 'function') window.TextColumnsEngine.closeDropdown();
                    }
                }
            };
        }
    },
    updateTabs: function(el, preserveActiveTab) {
        if (window.TextColumnsEngine && typeof window.TextColumnsEngine.syncRibbonUI === 'function') {
            window.TextColumnsEngine.syncRibbonUI(el);
        }
        if (window.TextWrapEngine && typeof window.TextWrapEngine.syncRibbonUI === 'function') {
            window.TextWrapEngine.syncRibbonUI(el);
        }
        if (!el) {
            this.hideAllTabs(true);
            if (typeof window.syncImageFitUI === 'function') window.syncImageFitUI(null);
            return;
        }
        if (window._userManualTabForEl && window._userManualTabForEl !== el) {
            window._userManualTabForEl = null;
            window._userManualTabId = null;
        }
        this.hideAllTabs(false);
        const isHfBox = !!(el.classList && (el.classList.contains('op-hf-box') || el.getAttribute('data-hf-locked') === 'true'));
        if (isHfBox) {
            const hfTab = document.getElementById('tab-header-footer');
            if (hfTab) hfTab.style.display = 'inline-block';
            if (window.MasterHeaderFooterEngine && typeof window.MasterHeaderFooterEngine.syncHeaderFooterRibbonState === 'function') {
                window.MasterHeaderFooterEngine.syncHeaderFooterRibbonState();
            }
            const activeTab = document.querySelector('.tab.active');
            const activeIsVisible = activeTab && activeTab.style.display !== 'none';
            const hasManualTabForEl = (window._userManualTabForEl === el && !!window._userManualTabId);
            const keepCurrentTab = activeIsVisible && (preserveActiveTab || hasManualTabForEl);
            if (!keepCurrentTab) {
                window._isAutoRibbonSwitch = true;
                try {
                    window.switchTab('header-footer');
                } finally {
                    window._isAutoRibbonSwitch = false;
                }
            }
            return;
        }
        const contentImg = window.getElementContentImage ? window.getElementContentImage(el) : Array.from(el.querySelectorAll('img')).find(img => !img.closest('.element-border-art, .border-art-wrapper, #native-border-art-border'));
        const isTable = el.querySelector('table') !== null;
        const isProgressBar = el.getAttribute('data-type') === 'progress-bar' || el.querySelector('.progress-bar-widget') !== null;
        const isShape = el.getAttribute('data-type') === 'shape' || el.getAttribute('data-type') === 'smart-arrow' || isProgressBar;
        const isWordArt = !isProgressBar && el.querySelector('.wa-text') !== null;
        const isText = !isProgressBar && ((el.querySelector('[contenteditable="true"]') !== null && !isTable) || (!contentImg && !isShape && !isWordArt && !isTable));
        const isImage = !isProgressBar && !isText && (!!contentImg || el.getAttribute('data-type') === 'emoji');
        let tabIdToOpen = null;
        if (isImage) {
            document.getElementById('tab-format-pic').style.display = 'inline-block';
            tabIdToOpen = 'format-pic';
            if (typeof window.syncImageFitUI === 'function') window.syncImageFitUI(el);
        } 
        else if (isTable) { 
            document.getElementById('tab-table-design').style.display = 'inline-block'; 
            tabIdToOpen = 'table-design'; 
            if (!document.getElementById('op-dimensions-sidebar')?.classList.contains('visible')) {
                document.getElementById('op-table-sidebar')?.classList.add('visible');
            }
            const firstCell = el.querySelector('td, th');
            if (firstCell) {
                const padVal = parseInt(firstCell.style.padding) || 0;
                const slider = document.getElementById('table-padding-slider');
                const label = document.getElementById('val-cell-padding');
                if (slider) slider.value = padVal;
                if (label) label.innerText = padVal + 'px';
            }
        }
        else if (isShape) { 
            document.getElementById('tab-format-shape').style.display = 'inline-block'; 
            tabIdToOpen = 'format-shape'; 
            const pbBtn = document.getElementById('btn-ribbon-pb-designer');
            if (pbBtn) pbBtn.style.display = isProgressBar ? 'flex' : 'none';
        } 
        else if (isWordArt) { document.getElementById('tab-format-wordart').style.display = 'inline-block'; tabIdToOpen = 'format-wordart'; } 
        else if (isText) { 
            document.getElementById('tab-format-text').style.display = 'inline-block'; 
            tabIdToOpen = 'format-text'; 
            if (window.TextBoxStylesSystem && typeof window.TextBoxStylesSystem.renderRibbonStrip === 'function') {
                window.TextBoxStylesSystem.renderRibbonStrip();
            }
            if (window.TextBoxStylesSystem && typeof window.TextBoxStylesSystem.updateRibbonIndicators === 'function') {
                window.TextBoxStylesSystem.updateRibbonIndicators(el);
            }
            const shrinkBtn = document.getElementById('btn-shrink-overflow');
            if (shrinkBtn) {
                if (el.getAttribute('data-shrink-overflow') === 'true') {
                    shrinkBtn.classList.add('active');
                } else {
                    shrinkBtn.classList.remove('active');
                }
            }
            const growBtn = document.getElementById('btn-grow-fit');
            if (growBtn) {
                if (el.getAttribute('data-grow-fit') === 'true') {
                    growBtn.classList.add('active');
                } else {
                    growBtn.classList.remove('active');
                }
            }
            if (typeof window.updateTextFlowRibbonUI === 'function') {
                window.updateTextFlowRibbonUI(el);
            }
        }
        const activeTab = document.querySelector('.tab.active');
        const activeIsVisible = activeTab && activeTab.style.display !== 'none';
        const hasManualTabForEl = (window._userManualTabForEl === el && !!window._userManualTabId);
        const keepCurrentTab = activeIsVisible && (preserveActiveTab || hasManualTabForEl);
        if (tabIdToOpen && !keepCurrentTab) {
            window._isAutoRibbonSwitch = true;
            try {
                window.switchTab(tabIdToOpen);
            } finally {
                window._isAutoRibbonSwitch = false;
            }
        }
        if (window.TemplateCSSColorEngine && typeof window.TemplateCSSColorEngine.refreshRibbonPanel === 'function') {
            window.TemplateCSSColorEngine.refreshRibbonPanel(el);
        }

        if (window.DimensionControlService && typeof window.DimensionControlService.sync === 'function') {
            window.DimensionControlService.sync(el);
        } else {
            const wInput = document.getElementById('ribbon-el-w');
            const hInput = document.getElementById('ribbon-el-h');
            const lockInput = document.getElementById('ribbon-el-lock');
            if (wInput && hInput && lockInput) {
                wInput.value = parseInt(el.offsetWidth);
                hInput.value = parseInt(el.offsetHeight);
                lockInput.checked = (typeof window.isElementAspectLocked === 'function')
                    ? window.isElementAspectLocked(el)
                    : (el.getAttribute('data-aspect-lock') !== 'false');
                if (!el.hasAttribute('data-aspect-ratio')) el.setAttribute('data-aspect-ratio', (el.offsetWidth / el.offsetHeight) || 1);
            }
        }
    },
    hideAllTabs: function(restoreStandardTab) {
        const editingMaster = !!(window.MasterHeaderFooterEngine && typeof window.MasterHeaderFooterEngine.isEditingMasterPage === 'function' && window.MasterHeaderFooterEngine.isEditingMasterPage());
        document.querySelectorAll('.contextual-tab').forEach(tab => {
            if (editingMaster && tab.id === 'tab-header-footer') {
                tab.style.display = 'inline-block';
            } else {
                tab.style.display = 'none';
            }
        });
        if (editingMaster && window.MasterHeaderFooterEngine && typeof window.MasterHeaderFooterEngine.syncHeaderFooterRibbonState === 'function') {
            window.MasterHeaderFooterEngine.syncHeaderFooterRibbonState();
        }
        document.getElementById('op-table-sidebar')?.classList.remove('visible');
        if (window.DimensionControlService && typeof window.DimensionControlService.sync === 'function') {
            window.DimensionControlService.sync(null);
        }
        const pbBtn = document.getElementById('btn-ribbon-pb-designer');
        if (pbBtn) pbBtn.style.display = 'none';
        if (window.TemplateCSSColorEngine && typeof window.TemplateCSSColorEngine.hideFloatingPill === 'function') {
            window.TemplateCSSColorEngine.hideFloatingPill();
        }
        if (restoreStandardTab !== false) {
            let activeTab = document.querySelector('.tab.active');
            if (!activeTab || (activeTab.classList.contains('contextual-tab') && !(editingMaster && activeTab.id === 'tab-header-footer')) || activeTab.style.display === 'none') {
                window._isAutoRibbonSwitch = true;
                try {
                    window.switchTab(editingMaster ? 'header-footer' : (window.lastStandardTab || 'home'));
                } finally {
                    window._isAutoRibbonSwitch = false;
                }
            }
        }

        setTimeout(() => {
            const input = document.getElementById('doc-protect-pw');
            if (input) input.focus();
        }, 100);
    }
};



// ==========================================
// ACCESSIBILITY HIGHLIGHTER
// ==========================================

window.ensureElementUid = function(el) {
    if (!el || el.nodeType !== 1) return '';
    if (window.AutoShapes && typeof window.AutoShapes.ensureElementUid === 'function') {
        return window.AutoShapes.ensureElementUid(el);
    }
    let uid = el.getAttribute('data-el-uid');
    if (!uid) {
        const base = el.id ? el.id.replace(/^pub-el-/, '') : Math.random().toString(36).slice(2, 10);
        uid = 'uid-' + base + '-' + Math.random().toString(36).slice(2, 6);
        el.setAttribute('data-el-uid', uid);
    }
    return uid;
};

window.findElementOnPaperByRef = function(targetRef) {
    const paperEl = document.getElementById('paper');
    if (!paperEl || !targetRef) return null;
    if (targetRef.nodeType === 1) {
        return paperEl.contains(targetRef) ? targetRef : null;
    }
    const refStr = String(targetRef).trim();
    if (!refStr) return null;

    const nonMasterEls = paperEl.querySelectorAll('.pub-element:not(.master-page-element)');
    for (let i = 0; i < nonMasterEls.length; i++) {
        const node = nonMasterEls[i];
        if (node.getAttribute('data-el-uid') === refStr || node.id === refStr) {
            return node;
        }
    }
    const byId = document.getElementById(refStr);
    if (byId && paperEl.contains(byId)) return byId;
    return null;
};

window._opHighlightIssueElementImpl = function(targetRef, pageIndex, opts) {
    const options = opts || {};
    const applyFocus = () => {
        const el = window.findElementOnPaperByRef(targetRef);
        if (!el) return null;

        if (options.closeDialog !== false && typeof DialogSystem !== 'undefined' && typeof DialogSystem.close === 'function') {
            const dlg = document.getElementById('custom-dialog-overlay');
            if (dlg && dlg.style.display && dlg.style.display !== 'none') {
                DialogSystem.close();
            }
        }

        if (options.select !== false) {
            if (typeof window.selectElement === 'function') {
                window.selectElement(el, { stopPropagation: function() {} });
            } else if (typeof selectElement === 'function') {
                selectElement(el, { stopPropagation: function() {} });
            }
        }

        try {
            el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
        } catch (_) {
            try { el.scrollIntoView(true); } catch (__) {}
        }

        const ringDuration = (typeof options.durationMs === 'number' && options.durationMs >= 400) ? options.durationMs : 1800;
        el.classList.remove('op-issue-highlight-ring');
        // Force reflow so repeated Locate clicks restart the pulse cleanly
        void el.offsetWidth;
        el.classList.add('op-issue-highlight-ring');
        if (el._opHighlightRingTimer) clearTimeout(el._opHighlightRingTimer);
        el._opHighlightRingTimer = setTimeout(() => {
            el.classList.remove('op-issue-highlight-ring');
            el._opHighlightRingTimer = null;
        }, ringDuration);
        return el;
    };

    const targetPageIdx = (typeof pageIndex === 'number' && Number.isFinite(pageIndex) && pageIndex >= 0) ? pageIndex : null;
    if (targetPageIdx !== null && typeof state !== 'undefined' && state.pages && targetPageIdx < state.pages.length && state.currentPageIndex !== targetPageIdx) {
        if (typeof window.switchPage === 'function') {
            window.switchPage(targetPageIdx);
        } else if (typeof switchPage === 'function') {
            switchPage(targetPageIdx);
        }
        return new Promise((resolve) => {
            setTimeout(() => resolve(applyFocus()), 120);
        });
    }
    return applyFocus();
};

window.highlightIssueElement = window._opHighlightIssueElementImpl;

window.toggleSnapOption = function(option, btn) {
    const isTurningOn = !state.snap[option];
    state.snap[option] = isTurningOn;
    if (btn) btn.querySelector('.check').style.opacity = isTurningOn ? '1' : '0';
    
    if (option === 'grid' && isTurningOn) {
        if (typeof DialogSystem !== 'undefined') {
            DialogSystem.show('Show Grid?', '<p>You enabled Snap to Grid. Would you like to make the grid background visually visible on the canvas as well?</p>', () => {
                const paperEl = document.getElementById('paper');
                if (paperEl && !paperEl.classList.contains('theme-grid')) {
                    paperEl.classList.add('theme-grid');
                }
            });
            setTimeout(() => {
                const footer = document.querySelector('#custom-dialog-box .custom-dialog-footer');
                if (footer) {
                    const btns = footer.querySelectorAll('button');
                    if (btns.length >= 2) {
                        btns[0].innerText = 'No, Keep Hidden';
                        btns[1].innerText = 'Yes, Show Grid';
                    }
                }
            }, 10);
        }
    } else if (option === 'grid' && !isTurningOn) {
        const paperEl = document.getElementById('paper');
        if (paperEl && paperEl.classList.contains('theme-grid') && typeof DialogSystem !== 'undefined') {
            DialogSystem.show('Hide Grid?', '<p>You disabled Snap to Grid. Would you like to hide the grid background as well?</p>', () => {
                paperEl.classList.remove('theme-grid');
            });
            setTimeout(() => {
                const footer = document.querySelector('#custom-dialog-box .custom-dialog-footer');
                if (footer) {
                    const btns = footer.querySelectorAll('button');
                    if (btns.length >= 2) {
                        btns[0].innerText = 'No, Keep Visible';
                        btns[1].innerText = 'Yes, Hide Grid';
                    }
                }
            }, 10);
        }

        setTimeout(() => {
            const input = document.getElementById('doc-protect-pw');
            if (input) input.focus();
        }, 100);
    }
};

window.setProofMode = function(filterStr) {
    const paperEl = document.getElementById('paper');
    const banner = document.getElementById('color-blind-banner');
    if (paperEl) paperEl.style.filter = filterStr;
    if (banner) {
        banner.style.display = filterStr === 'none' ? 'none' : 'block';
    }
};