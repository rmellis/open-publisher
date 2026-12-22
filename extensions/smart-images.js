// Open Publisher Smart Images Engine (v5.11.9)
(function installSmartImages() {
    console.log("🛠️ Smart Image Script initializing (v5.11.9)...");

    // 1. The Bulletproof Image Builder
    window.insertSmartImage = function(imageSrc, fallbackSrc, dropCoords = null) {
        const spinner = document.createElement('div');
        spinner.id = 'op-image-import-spinner';
        spinner.innerHTML = `
            <div style="text-align: center; color: var(--ui-theme-color); font-family: 'Segoe UI', Arial, sans-serif; background: rgba(255,255,255,0.95); padding: 24px 44px; border-radius: 12px; box-shadow: 0 8px 30px rgba(0,0,0,0.25); border: 1px solid rgba(0,0,0,0.08); pointer-events: auto;">
                <i class="fas fa-spinner fa-spin" style="font-size: 48px; margin-bottom: 15px;"></i>
                <div style="font-size: 18px; font-weight: 600; letter-spacing: 0.5px; color: #1e293b;">Importing Image...</div>
                <div style="font-size: 14px; opacity: 0.75; margin-top: 5px; color: #64748b;">Please wait</div>
            </div>
        `;
        spinner.style.position = 'fixed';
        spinner.style.top = '0';
        spinner.style.left = '0';
        spinner.style.width = '100vw';
        spinner.style.height = '100vh';
        spinner.style.backgroundColor = 'rgba(0, 0, 0, 0.18)';
        spinner.style.backdropFilter = 'blur(1px)';
        spinner.style.display = 'flex';
        spinner.style.alignItems = 'center';
        spinner.style.justifyContent = 'center';
        spinner.style.zIndex = '999999';
        spinner.style.pointerEvents = 'auto';
        document.body.appendChild(spinner);

        const removeSpinner = () => {
            if (spinner && spinner.parentNode) {
                spinner.parentNode.removeChild(spinner);
            }
        };

        const img = new Image();
        let fallbackAttempted = false;
        let loaded = false;
        let timeoutId = null;

        function getRightSidebarOffset() {
            const sidebars = [
                document.getElementById('op-image-sidebar'),
                document.getElementById('op-selection-sidebar'),
                document.getElementById('op-shadow-sidebar'),
                document.getElementById('op-a11y-sidebar'),
                document.getElementById('op-graphics-sidebar'),
                document.getElementById('op-thesaurus-sidebar')
            ];
            let maxRightWidth = 0;
            for (const sb of sidebars) {
                if (sb && (sb.classList.contains('visible') || sb.offsetWidth > 100)) {
                    const rect = sb.getBoundingClientRect();
                    if (rect.width > maxRightWidth) maxRightWidth = rect.width;
                }
            }
            const anyVisible = document.querySelector('.op-sidebar.visible, [id$="-sidebar"].visible');
            if (anyVisible) {
                const w = anyVisible.getBoundingClientRect().width || anyVisible.offsetWidth;
                if (w > maxRightWidth) maxRightWidth = w;
            }
            // If an image sidebar is active or about to open on image select, use standard sidebar width (300px)
            if (maxRightWidth === 0) {
                maxRightWidth = 310;
            }
            return (maxRightWidth + 24) + 'px';
        }

        function showClipartToast(titleMsg, detailMsg) {
            let toast = document.getElementById('op-clipart-toast');
            if (!toast) {
                toast = document.createElement('div');
                toast.id = 'op-clipart-toast';
                document.body.appendChild(toast);
            }

            const rightOffset = getRightSidebarOffset();
            toast.style.position = 'fixed';
            toast.style.bottom = '35px';
            toast.style.right = rightOffset;
            toast.style.background = 'linear-gradient(135deg, var(--ui-theme-dark, #005a55) 0%, var(--ui-theme-color, #007670) 100%)';
            toast.style.backdropFilter = 'blur(10px)';
            toast.style.webkitBackdropFilter = 'blur(10px)';
            toast.style.color = '#ffffff';
            toast.style.padding = '10px 18px';
            toast.style.borderRadius = '8px';
            toast.style.border = '1px solid rgba(255, 255, 255, 0.35)';
            toast.style.boxShadow = '0 12px 28px -4px rgba(0, 45, 42, 0.45), 0 4px 10px -2px rgba(0, 0, 0, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.25)';
            toast.style.fontFamily = "'Segoe UI', Arial, sans-serif";
            toast.style.zIndex = '100000';
            toast.style.transition = 'opacity 0.35s cubic-bezier(0.16, 1, 0.3, 1), transform 0.35s cubic-bezier(0.16, 1, 0.3, 1)';
            toast.style.opacity = '0';
            toast.style.transform = 'translateY(15px)';
            toast.style.pointerEvents = 'none';

            const title = titleMsg || 'Using Preview Resolution';
            const detail = detailMsg || 'Server timed out • fallback applied';

            toast.innerHTML = `
                <div style="display:flex; align-items:center; gap:12px;">
                    <div style="background:#ffffff; color:var(--ui-theme-dark, #005a55); width:30px; height:30px; border-radius:7px; display:flex; align-items:center; justify-content:center; font-size:14px; flex-shrink:0; box-shadow:0 2px 6px rgba(0,0,0,0.18);">
                        <i class="fas fa-info" style="color:var(--ui-theme-color, #007670);"></i>
                    </div>
                    <div>
                        <div style="font-weight:700; font-size:13px; color:#ffffff; letter-spacing:0.25px;">
                            ${title}
                        </div>
                        <div style="font-size:11px; color:#e0f2f1; opacity:0.95; margin-top:2px;">
                            ${detail}
                        </div>
                    </div>
                </div>
            `;

            requestAnimationFrame(() => {
                toast.style.opacity = '1';
                toast.style.transform = 'translateY(0)';
                toast.style.pointerEvents = 'auto';
            });

            if (window._clipartToastTimeout) clearTimeout(window._clipartToastTimeout);
            window._clipartToastTimeout = setTimeout(() => {
                if (toast) {
                    toast.style.opacity = '0';
                    toast.style.transform = 'translateY(15px)';
                    toast.style.pointerEvents = 'none';
                }
            }, 4500);
        }

        const triggerFallback = (reason) => {
            if (fallbackSrc && !fallbackAttempted) {
                console.warn(`Primary image failed (${reason}), falling back to:`, fallbackSrc);
                fallbackAttempted = true;
                if (timeoutId) {
                    clearTimeout(timeoutId);
                    timeoutId = null;
                }
                img.src = fallbackSrc;
                showClipartToast('Using Preview Resolution', 'Server timed out • fallback applied');
            } else {
                if (timeoutId) {
                    clearTimeout(timeoutId);
                    timeoutId = null;
                }
                removeSpinner();
                DialogSystem.alert('Error', 'Failed to load image. It may not exist on the server.');
            }
        };

        // If fallbackSrc exists and is distinct, race primary fetch with a 3.5s timeout
        if (fallbackSrc && fallbackSrc !== imageSrc) {
            timeoutId = setTimeout(() => {
                if (!loaded && !fallbackAttempted) {
                    triggerFallback('timeout after 3.5s');
                }
            }, 3500);
        }

        img.onerror = function() {
            triggerFallback('onerror');
        };
        img.onload = function() {
            if (timeoutId) {
                clearTimeout(timeoutId);
                timeoutId = null;
            }
            if (loaded) return;
            // Check if the proxy returned a 1x1 error pixel instead of a 404
            if (img.naturalWidth <= 1 && fallbackSrc && !fallbackAttempted) {
                triggerFallback('1x1 pixel returned');
                return;
            }
            
            if (img.naturalWidth <= 1) {
                removeSpinner();
                DialogSystem.alert('Error', 'The image loaded but appears to be empty or corrupted.');
                return;
            }

            loaded = true;
            removeSpinner();

            try {
                let finalWidth = img.naturalWidth;
                let finalHeight = img.naturalHeight;

                const currentPaper = document.getElementById('paper') || (typeof paper !== 'undefined' ? paper : null);

                // Use actual paper size, fallback to A4 if missing
                const maxWidth = (currentPaper ? currentPaper.offsetWidth : 794) - 40;
                const maxHeight = (currentPaper ? currentPaper.offsetHeight : 1123) - 40;

                // Scale down if it exceeds the page bounds, preserving aspect ratio
                if (finalWidth > maxWidth || finalHeight > maxHeight) {
                    const scale = Math.min(maxWidth / finalWidth, maxHeight / finalHeight);
                    finalWidth = Math.round(finalWidth * scale);
                    finalHeight = Math.round(finalHeight * scale);
                }

                // Use drop coordinates if supplied, otherwise default to 50px
                let leftPos = 50;
                let topPos = 50;
                if (dropCoords && typeof dropCoords.x === 'number' && typeof dropCoords.y === 'number') {
                    leftPos = Math.round(dropCoords.x);
                    topPos = Math.round(dropCoords.y);
                }

                // 🚨 THE BYPASS: Create the element manually to avoid the 200x100 hardcode!
                const el = document.createElement('div');
                el.className = 'pub-element';
                el.style.left = leftPos + 'px';
                el.style.top = topPos + 'px';
                el.style.width = finalWidth + 'px';
                el.style.height = finalHeight + 'px';
                el.style.zIndex = 10;
                el.setAttribute('data-type', 'image');
                
                el.setAttribute('data-scaleX', "1");
                el.setAttribute('data-scaleY', "1");
                if (typeof window.applyDefaultImageLockRatio === 'function') {
                    window.applyDefaultImageLockRatio(el, finalWidth, finalHeight);
                } else if (finalWidth > 0 && finalHeight > 0) {
                    el.setAttribute('data-aspect-ratio', String(finalWidth / finalHeight));
                }
                
                // Inject the HTML with the exact resize handles so it behaves normally
                el.innerHTML = `
                    <div class="element-content">
                        <img src="${img.src}" draggable="false" style="width: 100%; height: 100%; object-fit: fill; display: block; position: absolute; top: 0; left: 0;${fallbackAttempted ? ' image-rendering: -webkit-optimize-contrast;' : ''}">
                    </div>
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
                
                if (currentPaper) {
                    currentPaper.appendChild(el);
                    if (typeof selectElement === 'function') selectElement(el);
                    if (typeof updateThumbnails === 'function') updateThumbnails();
                    if (typeof pushHistory === 'function') pushHistory();
                }
            } catch (err) {
                console.error("Error creating smart image element:", err);
                removeSpinner();
            }
        };
        
        img.src = imageSrc;
        if (img.complete && img.naturalWidth > 1) {
            img.onload();
        }
    };

    // --- BATCH IMAGE IMPORT SYSTEM ---
    window._pendingBatchImages = null;

    function readFileAsDataURL(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = (err) => reject(err);
            reader.readAsDataURL(file);
        });
    }

    function loadImageElement(src) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = (err) => reject(err);
            img.src = src;
        });
    }

    function showBatchImportSpinner(count, mode) {
        const spinner = document.createElement('div');
        spinner.id = 'op-batch-import-spinner';
        const modeText = mode === 'newPages' 
            ? `Generating ${count} new pages...` 
            : `Adding ${count} images to page...`;
        spinner.innerHTML = `
            <div style="text-align: center; color: var(--ui-theme-color); font-family: 'Segoe UI', Arial, sans-serif; background: rgba(255,255,255,0.95); padding: 24px 44px; border-radius: 12px; box-shadow: 0 8px 30px rgba(0,0,0,0.25); border: 1px solid rgba(0,0,0,0.08); pointer-events: auto;">
                <i class="fas fa-spinner fa-spin" style="font-size: 48px; margin-bottom: 15px;"></i>
                <div style="font-size: 18px; font-weight: 600; letter-spacing: 0.5px; color: #1e293b;">${modeText}</div>
                <div style="font-size: 14px; opacity: 0.75; margin-top: 5px; color: #64748b;">Please wait</div>
            </div>
        `;
        spinner.style.position = 'fixed';
        spinner.style.top = '0';
        spinner.style.left = '0';
        spinner.style.width = '100vw';
        spinner.style.height = '100vh';
        spinner.style.backgroundColor = 'rgba(0, 0, 0, 0.2)';
        spinner.style.backdropFilter = 'blur(1px)';
        spinner.style.display = 'flex';
        spinner.style.alignItems = 'center';
        spinner.style.justifyContent = 'center';
        spinner.style.zIndex = '999999';
        spinner.style.pointerEvents = 'auto';
        document.body.appendChild(spinner);
        return spinner;
    }

    function createSmartImageElement(src, x, y, width, height) {
        const el = document.createElement('div');
        el.className = 'pub-element';
        el.style.left = x + 'px';
        el.style.top = y + 'px';
        el.style.width = width + 'px';
        el.style.height = height + 'px';
        el.style.zIndex = 10;
        el.setAttribute('data-type', 'image');
        el.setAttribute('data-scaleX', "1");
        el.setAttribute('data-scaleY', "1");
        if (typeof window.applyDefaultImageLockRatio === 'function') {
            window.applyDefaultImageLockRatio(el, width, height);
        } else if (width > 0 && height > 0) {
            el.setAttribute('data-aspect-ratio', String(width / height));
        }

        el.innerHTML = `
            <div class="element-content">
                <img src="${src}" draggable="false" style="width: 100%; height: 100%; object-fit: fill; display: block; position: absolute; top: 0; left: 0;">
            </div>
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
        return el;
    }

    function handleStandardBatchImageFiles(fileList, dropCoords = null) {
        const files = Array.from(fileList || []).filter(f => f && f.type && f.type.startsWith('image/'));
        if (files.length === 0) return;

        if (files.length === 1) {
            // Direct single-image insert with zero friction
            const reader = new FileReader();
            reader.onload = function(evt) {
                window.insertSmartImage(evt.target.result, null, dropCoords);
            };
            reader.readAsDataURL(files[0]);
            return;
        }

        // Multiple images: store pending and show modal
        window._pendingBatchImages = {
            files: files,
            dropCoords: dropCoords
        };
        window.showBatchImageChoiceModal(files.length);
    }

    window._opHandleStandardBatchImageFiles = handleStandardBatchImageFiles;

    window.handleBatchImageFiles = function(fileList, dropCoords = null, opts = null) {
        const allFiles = Array.from(fileList || []).filter(Boolean);
        if (allFiles.length === 0) return;

        if (window.OP_TIFF && typeof window.OP_TIFF.handleMixedImageBatch === 'function') {
            const hasTiffOrUnknown = allFiles.some(f => window.OP_TIFF.isTiffFile(f) || !f.type || f.type === 'application/octet-stream');
            if (hasTiffOrUnknown) {
                window.OP_TIFF.handleMixedImageBatch(allFiles, dropCoords, opts || { context: 'insert-picture' });
                return;
            }
        }

        handleStandardBatchImageFiles(allFiles, dropCoords);
    };

    window.showBatchImageChoiceModal = function(count) {
        const modalHtml = `
            <div style="font-family: 'Inter', system-ui, sans-serif; display: flex; flex-direction: column; gap: 16px; max-width: 520px; margin: 0 auto; padding: 4px 0;">
                <p style="margin: 0; font-size: 14px; color: #64748b; line-height: 1.5;">
                    You selected <strong>${count} images</strong>. How would you like to add them to your publication?
                </p>

                <div style="display: flex; flex-direction: column; gap: 12px;">
                    <!-- Option 1: Current Page -->
                    <div id="batch-opt-current-page" class="batch-import-card" role="button" tabindex="0" onclick="window.executeBatchImageImport('currentPage')" 
                         style="border: 2px solid var(--ui-border, #e2e8f0); border-radius: 10px; padding: 16px; display: flex; align-items: center; gap: 16px; cursor: pointer; transition: all 0.2s ease; background: var(--ui-panel-bg, #ffffff);">
                        <div style="width: 48px; height: 48px; border-radius: 10px; background: color-mix(in srgb, var(--ui-theme-color) 12%, transparent); color: var(--ui-theme-color); display: flex; align-items: center; justify-content: center; font-size: 22px; flex-shrink: 0;">
                            <i class="fas fa-layer-group"></i>
                        </div>
                        <div style="flex-grow: 1;">
                            <div style="font-weight: 600; font-size: 15px; color: var(--ui-text, #1e293b); margin-bottom: 3px;">
                                Place all on current page
                            </div>
                            <div style="font-size: 13px; color: #64748b; line-height: 1.4;">
                                Add all ${count} images onto the active page with staggered positioning.
                            </div>
                        </div>
                        <div style="color: var(--ui-theme-color); font-size: 16px; padding-right: 4px;">
                            <i class="fas fa-chevron-right"></i>
                        </div>
                    </div>

                    <!-- Option 2: New Page for Each -->
                    <div id="batch-opt-new-pages" class="batch-import-card" role="button" tabindex="0" onclick="window.executeBatchImageImport('newPages')" 
                         style="border: 2px solid var(--ui-border, #e2e8f0); border-radius: 10px; padding: 16px; display: flex; align-items: center; gap: 16px; cursor: pointer; transition: all 0.2s ease; background: var(--ui-panel-bg, #ffffff);">
                        <div style="width: 48px; height: 48px; border-radius: 10px; background: color-mix(in srgb, var(--ui-theme-color) 12%, transparent); color: var(--ui-theme-color); display: flex; align-items: center; justify-content: center; font-size: 22px; flex-shrink: 0;">
                            <i class="fas fa-file-circle-plus"></i>
                        </div>
                        <div style="flex-grow: 1;">
                            <div style="font-weight: 600; font-size: 15px; color: var(--ui-text, #1e293b); margin-bottom: 3px;">
                                Create a new page for each image
                            </div>
                            <div style="font-size: 13px; color: #64748b; line-height: 1.4;">
                                Automatically generate ${count} pages, placing each image centered on its own page.
                            </div>
                        </div>
                        <div style="color: var(--ui-theme-color); font-size: 16px; padding-right: 4px;">
                            <i class="fas fa-chevron-right"></i>
                        </div>
                    </div>
                </div>
            </div>
        `;

        if (typeof DialogSystem !== 'undefined') {
            DialogSystem.show('Import Multiple Images', modalHtml, null, false);
        }

        // Programmatic event bindings and UI cleanup for desktop shells (NW.js / Electron / Web)
        setTimeout(() => {
            const confirmBtn = document.getElementById('custom-dialog-confirm');
            if (confirmBtn) confirmBtn.style.display = 'none';

            const optCurrent = document.getElementById('batch-opt-current-page');
            const optNew = document.getElementById('batch-opt-new-pages');

            if (optCurrent) {
                const triggerCurrent = (e) => {
                    if (e) { e.preventDefault(); e.stopPropagation(); }
                    window.executeBatchImageImport('currentPage');
                };
                optCurrent.addEventListener('click', triggerCurrent);
                optCurrent.addEventListener('pointerdown', (e) => {
                    if (e.button === 0) triggerCurrent(e);
                });
                optCurrent.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        triggerCurrent(e);
                    }
                });
            }

            if (optNew) {
                const triggerNew = (e) => {
                    if (e) { e.preventDefault(); e.stopPropagation(); }
                    window.executeBatchImageImport('newPages');
                };
                optNew.addEventListener('click', triggerNew);
                optNew.addEventListener('pointerdown', (e) => {
                    if (e.button === 0) triggerNew(e);
                });
                optNew.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        triggerNew(e);
                    }
                });
            }
        }, 20);
    };

    window.executeBatchImageImport = async function(mode) {
        if (!window._pendingBatchImages || !window._pendingBatchImages.files) {
            if (typeof DialogSystem !== 'undefined') DialogSystem.close();
            return;
        }

        const { files, dropCoords } = window._pendingBatchImages;
        window._pendingBatchImages = null;
        if (typeof DialogSystem !== 'undefined') DialogSystem.close();

        const spinner = showBatchImportSpinner(files.length, mode);

        try {
            if (mode === 'currentPage') {
                await importBatchOnCurrentPage(files, dropCoords);
            } else if (mode === 'newPages') {
                await importBatchOnNewPages(files);
            }
        } catch (err) {
            console.error("Batch image import failed:", err);
            if (typeof DialogSystem !== 'undefined') {
                DialogSystem.alert('Import Error', 'An error occurred while importing images: ' + (err.message || err));
            }
        } finally {
            if (spinner && spinner.parentNode) spinner.parentNode.removeChild(spinner);
        }
    };

    async function importBatchOnCurrentPage(files, dropCoords) {
        const paperEl = document.getElementById('paper');
        const paperW = paperEl ? paperEl.offsetWidth : 794;
        const paperH = paperEl ? paperEl.offsetHeight : 1123;
        const maxWidth = paperW - 80;
        const maxHeight = paperH - 80;

        let baseX = 50;
        let baseY = 50;
        if (dropCoords && typeof dropCoords.x === 'number' && typeof dropCoords.y === 'number') {
            baseX = Math.round(dropCoords.x);
            baseY = Math.round(dropCoords.y);
        }

        let lastInsertedEl = null;

        for (let i = 0; i < files.length; i++) {
            const file = files[i];
            const dataUrl = await readFileAsDataURL(file);
            const img = await loadImageElement(dataUrl);

            let finalWidth = img.naturalWidth || 300;
            let finalHeight = img.naturalHeight || 200;

            if (finalWidth > maxWidth || finalHeight > maxHeight) {
                const ratio = Math.min(maxWidth / finalWidth, maxHeight / finalHeight);
                finalWidth = Math.round(finalWidth * ratio);
                finalHeight = Math.round(finalHeight * ratio);
            }

            const offset = (i % 10) * 25;
            let posX = baseX + offset;
            let posY = baseY + offset;

            const minMargin = 20;
            const maxX = Math.max(minMargin, paperW - finalWidth - minMargin);
            const maxY = Math.max(minMargin, paperH - finalHeight - minMargin);
            posX = Math.max(minMargin, Math.min(maxX, posX));
            posY = Math.max(minMargin, Math.min(maxY, posY));

            const el = createSmartImageElement(img.src, posX, posY, finalWidth, finalHeight);
            if (paperEl) {
                paperEl.appendChild(el);
                lastInsertedEl = el;
            }
        }

        if (lastInsertedEl && typeof selectElement === 'function') {
            selectElement(lastInsertedEl);
        }
        if (typeof updateThumbnails === 'function') updateThumbnails();
        if (typeof pushHistory === 'function') pushHistory();

        const statusMsg = document.getElementById('status-msg');
        if (statusMsg) statusMsg.innerText = `Added ${files.length} images to page`;
    }

    async function importBatchOnNewPages(files) {
        if (!files || files.length === 0) return;

        // Ensure state and state.pages are present
        if (typeof state === 'undefined') window.state = { pages: [] };
        if (!state.pages) state.pages = [];

        // Save active page before appending new pages
        if (typeof serializeCurrentPage === 'function' && state.pages.length > 0 && typeof state.currentPageIndex === 'number' && state.pages[state.currentPageIndex]) {
            state.pages[state.currentPageIndex] = serializeCurrentPage();
        }

        const paperEl = document.getElementById('paper');
        const currentElements = paperEl ? paperEl.querySelectorAll('.pub-element') : [];
        const isDocEmpty = (state.pages.length === 1 && currentElements.length === 0);

        // Inherit page dimensions from the current document or default A4
        const basePage = state.pages.length > 0 ? state.pages[0] : null;
        let defaultW = (basePage && basePage.width) ? basePage.width : (paperEl && paperEl.style.width ? paperEl.style.width : '794px');
        let defaultH = (basePage && basePage.height) ? basePage.height : (paperEl && paperEl.style.height ? paperEl.style.height : '1123px');

        const firstTargetIndex = isDocEmpty ? 0 : state.pages.length;

        for (let i = 0; i < files.length; i++) {
            const file = files[i];
            const dataUrl = await readFileAsDataURL(file);
            const img = await loadImageElement(dataUrl);

            const pW = parseFloat(defaultW) || 794;
            const pH = parseFloat(defaultH) || 1123;
            const maxWidth = pW - 80;
            const maxHeight = pH - 80;

            let finalWidth = img.naturalWidth || 300;
            let finalHeight = img.naturalHeight || 200;

            if (finalWidth > maxWidth || finalHeight > maxHeight) {
                const ratio = Math.min(maxWidth / finalWidth, maxHeight / finalHeight);
                finalWidth = Math.round(finalWidth * ratio);
                finalHeight = Math.round(finalHeight * ratio);
            }

            const posX = Math.max(20, Math.round((pW - finalWidth) / 2));
            const posY = Math.max(20, Math.round((pH - finalHeight) / 2));

            const imgElData = {
                left: posX + 'px',
                top: posY + 'px',
                width: finalWidth + 'px',
                height: finalHeight + 'px',
                transform: 'none',
                zIndex: 10,
                type: 'image',
                imgSrc: dataUrl,
                altText: file.name ? file.name.replace(/\.[^/.]+$/, "") : '',
                scaleX: "1",
                scaleY: "1",
                imgStyle: {
                    width: '100%',
                    height: '100%',
                    top: '0px',
                    left: '0px',
                    position: 'absolute',
                    objectFit: 'fill'
                }
            };

            if (i === 0 && isDocEmpty) {
                // Populate the existing empty page
                const el = createSmartImageElement(img.src, posX, posY, finalWidth, finalHeight);
                if (paperEl) paperEl.appendChild(el);
                if (typeof serializeCurrentPage === 'function') {
                    state.pages[0] = serializeCurrentPage();
                } else {
                    state.pages[0].elements = [imgElData];
                }
            } else {
                // Construct new page data in memory without DOM layout thrashing or race conditions
                const isLand = pW >= pH;
                const newPage = {
                    id: Date.now() + i + Math.random(),
                    orientation: isLand ? 'landscape' : 'portrait',
                    width: defaultW,
                    height: defaultH,
                    dpi: (basePage && basePage.dpi) || (typeof state !== 'undefined' && state.dpi) || 96,
                    unit: (basePage && basePage.unit) || (typeof state !== 'undefined' && state.unit) || 'cm',
                    background: '#ffffff',
                    header: (basePage && basePage.header) ? basePage.header : 'Header (Type here)',
                    footer: (basePage && basePage.footer) ? basePage.footer : 'Footer (Type here)',
                    borderStyle: (basePage && basePage.borderStyle) ? basePage.borderStyle : 'none',
                    elements: [imgElData]
                };
                state.pages.push(newPage);
            }
        }

        // Navigate to the start of the newly added pages
        state.currentPageIndex = firstTargetIndex;
        if (typeof renderPage === 'function' && state.pages[firstTargetIndex]) {
            renderPage(state.pages[firstTargetIndex]);
        }

        if (typeof updateSidebar === 'function') updateSidebar();
        if (typeof updateThumbnails === 'function') updateThumbnails();
        if (typeof pushHistory === 'function') pushHistory();

        const statusMsg = document.getElementById('status-msg');
        if (statusMsg) statusMsg.innerText = `Created ${files.length} pages for batch images`;
    }

    // 2. Kill the old event listener by cloning and replacing the upload button
    const oldUploadBtn = document.getElementById('img-upload');
    if (oldUploadBtn) {
        const newUploadBtn = oldUploadBtn.cloneNode(true);
        oldUploadBtn.parentNode.replaceChild(newUploadBtn, oldUploadBtn);

        // 3. Attach our new smart listener supporting single and multiple files
        newUploadBtn.addEventListener('change', (e) => {
            if (e.target.files && e.target.files.length > 0) {
                window.handleBatchImageFiles(e.target.files);
            }
            e.target.value = ''; // Reset input so the same files can be chosen again
        });
    }

    // 4. Add Global Paste Support (Ctrl+V)
    document.addEventListener('paste', function(e) {
        // Don't intercept if user is typing text
        const active = document.activeElement;
        if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable)) {
            if (window._isShiftPasting) {
                e.preventDefault();
                const clipboardData = e.clipboardData || window.clipboardData || (e.originalEvent && e.originalEvent.clipboardData);
                if (clipboardData) {
                    const text = clipboardData.getData('text/plain');
                    if (text) {
                        const success = document.execCommand('insertText', false, text);
                        if (!success && active.isContentEditable) {
                            const selection = window.getSelection();
                            if (selection.rangeCount > 0) {
                                const range = selection.getRangeAt(0);
                                range.deleteContents();
                                range.insertNode(document.createTextNode(text));
                                range.collapse(false);
                            }
                        } else if (!success) {
                            // Fallback for INPUT or TEXTAREA
                            const start = active.selectionStart;
                            const end = active.selectionEnd;
                            const val = active.value;
                            active.value = val.substring(0, start) + text + val.substring(end);
                            active.selectionStart = active.selectionEnd = start + text.length;
                        }
                    }
                }
                window._isShiftPasting = false;
            }
            return;
        }
        
        const items = (e.clipboardData || e.originalEvent.clipboardData).items;
        for (let i = 0; i < items.length; i++) {
            if (items[i].type.indexOf('image') !== -1) {
                const blob = items[i].getAsFile();
                const reader = new FileReader();
                reader.onload = function(event) {
                    window.insertSmartImage(event.target.result);
                };
                reader.readAsDataURL(blob);
                e.preventDefault();
                break; // Only paste one image at a time
            }
        }
    });

    console.log("✅ Smart Image Script installed successfully.");
})();


(function installAspectRatioLock() {
    console.log("🛠️ Aspect Ratio Lock Script initializing...");

    // We override the master MouseMove engine to inject our Aspect Ratio math
    window.handleMouseMove = function(e) {
        const cd = document.getElementById('coord-display'); 
        if(cd) cd.innerText = `X: ${e.clientX} | Y: ${e.clientY}`;
        
        // 1. Cursor Hover States
        if(!state.dragMode && !state.cropMode) {
            const el = e.target.closest('.pub-element');
            if(el) {
                const contentImg = window.getElementContentImage ? window.getElementContentImage(el) : Array.from(el.querySelectorAll('img')).find(img => !img.closest('.element-border-art, .border-art-wrapper, #native-border-art-border'));
                const isShape = !!contentImg || el.querySelector('svg') || el.getAttribute('data-type') === 'shape';
                const rect = el.getBoundingClientRect();
                if (isShape) { 
                    el.style.cursor = 'move'; 
                } else { 
                    const edgeSize = 15; 
                    const cursorVal = ((e.clientX < rect.left + edgeSize) || (e.clientX > rect.right - edgeSize) || (e.clientY < rect.top + edgeSize) || (e.clientY > rect.bottom - edgeSize)) ? 'move' : 'text';
                    el.style.cursor = cursorVal; 
                    const editable = el.querySelector('[contenteditable="true"]');
                    if (editable) editable.style.cursor = cursorVal;
                }
            }
        }
        
        if(!state.dragMode) return;
        
        // 2. Marquee Multi-Select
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
        const dx = (e.clientX - state.dragData.startX) / zoom;
        const dy = (e.clientY - state.dragData.startY) / zoom;
        
        // 3. Dragging Elements
        if(state.dragMode === 'drag') {
            if(state.dragData.multi && state.dragData.multi.length > 0) { 
                state.dragData.multi.forEach(item => { 
                    item.el.style.left = (item.l + dx) + 'px'; 
                    item.el.style.top = (item.t + dy) + 'px'; 
                }); 
            } else { 
                state.selectedEl.style.left = (state.dragData.l + dx) + 'px'; 
                state.selectedEl.style.top = (state.dragData.t + dy) + 'px'; 
            }
            if(typeof floatToolbar !== 'undefined') { floatToolbar.style.display = 'none'; const _wa = document.getElementById('wa-float-toolbar'); if(_wa) _wa.style.display = 'none'; }
        }
        // 4. Panning inside Crop Box
        else if(state.dragMode === 'pan-image') {
            const img = state.selectedEl.querySelector('img'); 
            img.style.left = (state.dragData.l + dx) + 'px'; 
            img.style.top = (state.dragData.t + dy) + 'px';
        }
        // 5. Rotation
        else if(state.dragMode === 'rotate') {
            const angle = Math.atan2(e.clientY - state.dragData.cy, e.clientX - state.dragData.cx) * (180/Math.PI);
            state.selectedEl.style.transform = `rotate(${angle + 90}deg)`;
        }
        // 6. Resizing Engine
        else if(state.dragMode === 'resize') {
            const d = state.dragData; 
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

            // --- Aspect Ratio Lock ---
            // Corner handles: XOR with Shift; middle edge handles: free single-axis unless Shift is held.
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
                if (finalW >= minW) { state.selectedEl.style.width = finalW + 'px'; state.selectedEl.style.left = newL + 'px'; }
                if (finalH >= minH) { state.selectedEl.style.height = finalH + 'px'; state.selectedEl.style.top = newT + 'px'; }
            } else {
                let finalScaleX = d.scaleX, finalScaleY = d.scaleY;
                if (canMirror) {
                    if (rawW < 0) finalScaleX = -1 * d.scaleX;
                    if (rawH < 0) finalScaleY = -1 * d.scaleY;
                }
                if (finalW >= minW) { state.selectedEl.style.width = finalW + 'px'; state.selectedEl.style.left = newL + 'px'; }
                if (finalH >= minH) { state.selectedEl.style.height = finalH + 'px'; state.selectedEl.style.top = newT + 'px'; }

                const img = state.selectedEl.querySelector('img');
                if (img && d.isLegacyPixelCrop && d.imgW !== undefined) {
                    const ratioX = finalW / Math.abs(d.w), ratioY = finalH / Math.abs(d.h);
                    img.style.width = (d.imgW * ratioX) + 'px'; 
                    img.style.height = (d.imgH * ratioY) + 'px';
                    img.style.left = (d.imgL * ratioX) + 'px'; 
                    img.style.top = (d.imgT * ratioY) + 'px';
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
                state.selectedEl.setAttribute('data-scaleX', finalScaleX); 
                state.selectedEl.setAttribute('data-scaleY', finalScaleY);
                
                if(typeof syncWordArt === 'function' && state.selectedEl.querySelector('.wa-text')) syncWordArt(state.selectedEl);
            }
            if(typeof floatToolbar !== 'undefined') { floatToolbar.style.display = 'none'; const _wa = document.getElementById('wa-float-toolbar'); if(_wa) _wa.style.display = 'none'; }
        }
    };
})();
