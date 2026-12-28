window.emitIPCExportEvent = function(type, payload = 0) {
    try { window.postMessage({ type: type, payload: payload }, '*'); } catch(e) {}
};

window.exportAsHTML = async function(opts = {}) {
    if (typeof opts === 'boolean') opts = { seamless: opts };
    window.emitIPCExportEvent('OP_EXPORT_START');
    // Save current page state first
    state.pages[state.currentPageIndex] = serializeCurrentPage();
    
    const docTitle = document.getElementById('doc-title').innerText || 'Publication1';

    const escapeHtmlAttr = (str) => String(str === undefined || str === null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    
    // --- Progress Dialog ---
    const progressHtml = `
        <div style="text-align:center; padding: 10px;">
            <p id="html-export-status" style="margin-bottom:15px; font-weight:bold;">Preparing HTML Export...</p>
            <div style="width:100%; background:#eee; border-radius:10px; overflow:hidden; height:10px;">
                <div id="html-export-progress" style="width:0%; height:100%; background:var(--ui-theme-color); transition: width 0.3s;"></div>
            </div>
        </div>
    `;
    if (typeof DialogSystem !== 'undefined') DialogSystem.show('Export as HTML', progressHtml, null, true);
    
    setTimeout(() => {
        if (document.getElementById('custom-dialog-confirm')) document.getElementById('custom-dialog-confirm').style.display = 'none';
        if (document.getElementById('custom-dialog-cancel')) document.getElementById('custom-dialog-cancel').style.display = 'none';
    }, 10);
    
    await new Promise(r => setTimeout(r, 100));
    
    try {
        // --- 1. Font Scanner Helpers & Index Google Fonts Map ---
        const setStatus = (msg, pct) => {
            const s = document.getElementById('html-export-status');
            const p = document.getElementById('html-export-progress');
            if (s) s.innerText = msg;
            if (p) p.style.width = pct + '%';
            window.emitIPCExportEvent('OP_EXPORT_PROGRESS', pct);
        };
        
        setStatus('Scanning typography...', 15);
        await new Promise(r => setTimeout(r, 50));

        const GENERIC_FAMILIES = new Set([
            'inherit', 'initial', 'unset', 'revert', 'sans-serif', 'serif', 'monospace',
            'cursive', 'fantasy', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace',
            'emoji', 'math', 'fangsong'
        ]);
        const SYSTEM_FONTS = new Set([
            'arial', 'arial black', 'calibri', 'cambria', 'candara', 'century gothic',
            'comic sans ms', 'consolas', 'constantia', 'corbel', 'courier', 'courier new',
            'franklin gothic medium', 'garamond', 'geneva', 'georgia', 'helvetica', 'helvetica neue',
            'impact', 'lucida console', 'lucida grande', 'lucida sans unicode', 'microsoft sans serif',
            'palatino', 'palatino linotype', 'segoe print', 'segoe script', 'segoe ui', 'sylfaen',
            'tahoma', 'times', 'times new roman', 'trebuchet ms', 'verdana',
            'apple color emoji', 'segoe ui emoji', 'segoe ui symbol', 'noto color emoji',
            '-apple-system', 'blinkmacsystemfont'
        ]);
        const FALLBACK_FONT_SPECS = {
            'chalkboard': {
                css: "@font-face { font-family: 'Chalkboard'; src: local('Chalkboard'), local('Chalkboard SE'), local('Schoolbell'); font-display: swap; }"
            },
            'op-gillsans-ultrabold-fallback': {
                faces: [
                    { family: 'OP-GillSans-UltraBold-Fallback', url: 'assets/fonts/fallbacks/PeaceSans.otf', weight: '100 900', style: 'normal', extra: 'size-adjust: 100%;' }
                ]
            },
            'op-gillsans-fallback': {
                faces: [
                    { family: 'OP-GillSans-Fallback', url: 'assets/fonts/fallbacks/GilliusADFNo2-Regular.otf', weight: '100 500', style: 'normal' },
                    { family: 'OP-GillSans-Fallback', url: 'assets/fonts/fallbacks/GilliusADFNo2-Italic.otf', weight: '100 500', style: 'italic' },
                    { family: 'OP-GillSans-Fallback', url: 'assets/fonts/fallbacks/GilliusADFNo2-Bold.otf', weight: '600 900', style: 'normal' },
                    { family: 'OP-GillSans-Fallback', url: 'assets/fonts/fallbacks/GilliusADFNo2-BoldItalic.otf', weight: '600 900', style: 'italic' }
                ]
            },
            'op-gillsans-cond-fallback': {
                faces: [
                    { family: 'OP-GillSans-Cond-Fallback', url: 'assets/fonts/fallbacks/GilliusADFNo2-Cond.otf', weight: '100 500', style: 'normal' },
                    { family: 'OP-GillSans-Cond-Fallback', url: 'assets/fonts/fallbacks/GilliusADFNo2-BoldCond.otf', weight: '600 900', style: 'normal' }
                ]
            }
        };

        const indexGoogleFontMap = new Map();
        document.querySelectorAll('link[href*="fonts.googleapis.com/css2"]').forEach(linkEl => {
            const href = linkEl.getAttribute('href') || '';
            const qIdx = href.indexOf('?');
            if (qIdx < 0) return;
            const query = href.slice(qIdx + 1);
            query.split('&').forEach(part => {
                if (!part.startsWith('family=')) return;
                const spec = part.slice(7);
                const colonIdx = spec.indexOf(':');
                const rawName = (colonIdx >= 0 ? spec.slice(0, colonIdx) : spec).replace(/\+/g, ' ');
                let decodedName = rawName;
                try { decodedName = decodeURIComponent(rawName); } catch (_) {}
                const key = decodedName.trim().toLowerCase();
                if (key) indexGoogleFontMap.set(key, 'family=' + spec);
            });
        });

        const usedFonts = new Map(); // lowerCaseName -> originalName
        const collectFontStack = (stackStr) => {
            if (!stackStr || typeof stackStr !== 'string') return;
            const cleaned = stackStr.replace(/\\"/g, '"').replace(/\\'/g, "'");
            cleaned.split(',').forEach(token => {
                const name = token.trim().replace(/^['"]+|['"]+$/g, '').trim();
                if (!name) return;
                const lower = name.toLowerCase();
                if (GENERIC_FAMILIES.has(lower)) return;
                if (!usedFonts.has(lower)) {
                    usedFonts.set(lower, name);
                }
            });
        };

        state.pages.forEach(page => {
            const pageStr = JSON.stringify(page);
            const fontRegex = /font-family\s*:\s*([^;}\\<]+)/gi;
            let m;
            while ((m = fontRegex.exec(pageStr)) !== null) {
                collectFontStack(m[1]);
            }
            const faceRegex = /\bface\s*=\s*\\?['"]([^'"\\]+)\\?['"]/gi;
            while ((m = faceRegex.exec(pageStr)) !== null) {
                collectFontStack(m[1]);
            }
        });
        
        // --- 1.5 Setup Print Spooler for Computed Styles ---
        setStatus('Generating exact computed styles...', 30);
        await new Promise(r => setTimeout(r, 50));
        
        let printSpooler = document.getElementById('op-html-spooler');
        if (!printSpooler) {
            printSpooler = document.createElement('div');
            printSpooler.id = 'op-html-spooler';
            printSpooler.style.position = 'absolute';
            printSpooler.style.left = '-9999px';
            printSpooler.style.opacity = '0.01'; // Changed from visibility:hidden for html2canvas
            printSpooler.style.pointerEvents = 'none';
            document.body.appendChild(printSpooler);
        }
        printSpooler.innerHTML = '';
        
        let pagesHTML = '';
        const firstExportPage = (state.hasMasterPage && state.pages.length > 1) ? state.pages[1] : state.pages[0];
        const basePageW = parseFloat(firstExportPage && firstExportPage.width) || 794;
        const basePageH = parseFloat(firstExportPage && firstExportPage.height) || 1123;
        const exportedPageCount = (state.hasMasterPage && state.pages.length > 1) ? (state.pages.length - 1) : state.pages.length;
        
        for (let i = 0; i < state.pages.length; i++) {
            if (state.hasMasterPage && state.pages.length > 1 && i === 0) continue;
            setStatus(`Rendering page ${i + 1} of ${state.pages.length}...`, 30 + Math.round((i / state.pages.length) * 50));
            await new Promise(r => setTimeout(r, 20));
            
            const page = state.pages[i];
            const pW = parseFloat(page.width) || 794;
            const pH = parseFloat(page.height) || 1123;
            
            // Build the page in the spooler to get computed styles
            let pageWrapper = document.createElement('div');
            pageWrapper.className = 'op-page';
            pageWrapper.style.position = 'relative';
            pageWrapper.style.width = pW + 'px';
            pageWrapper.style.height = pH + 'px';
            pageWrapper.style.setProperty('--op-page-h', pH + 'px');
            pageWrapper.style.background = page.background || '#ffffff';
            pageWrapper.style.margin = opts.seamless ? '0 auto' : '0 auto 30px auto';
            pageWrapper.style.overflow = 'hidden';
            pageWrapper.style.boxShadow = opts.seamless ? 'none' : '0 2px 15px rgba(0,0,0,0.12)';
            pageWrapper.style.boxSizing = 'border-box';

            // Bake saved Page Theme Studio background (own or inherited from Master Page)
            let effectiveThemeSettings = null;
            if (page.themeSettings && page.themeSettings.saved) {
                effectiveThemeSettings = page.themeSettings;
            } else if (state.hasMasterPage && i > 0 && !page.ignoreMasterPage &&
                       state.pages[0] && state.pages[0].themeSettings && state.pages[0].themeSettings.saved) {
                effectiveThemeSettings = state.pages[0].themeSettings;
            }
            if (effectiveThemeSettings && typeof window.bakeThemeBackgroundForPrint === 'function') {
                try {
                    const bakedThemeUrl = await window.bakeThemeBackgroundForPrint(effectiveThemeSettings, pW, pH);
                    if (bakedThemeUrl) {
                        const themeBgImg = document.createElement('img');
                        themeBgImg.className = 'op-export-theme-bg';
                        themeBgImg.src = bakedThemeUrl;
                        themeBgImg.alt = '';
                        themeBgImg.style.cssText = 'position:absolute; inset:0; width:100%; height:100%; object-fit:fill; z-index:0; pointer-events:none;';
                        pageWrapper.appendChild(themeBgImg);
                    }
                } catch (themeErr) {
                    console.warn('Theme background bake failed during HTML export:', themeErr);
                }
            }
            
            let elementsToRender = page.elements || [];
            let renderHeader = page.header || '';
            let renderFooter = page.footer || '';

            if (state.hasMasterPage && i > 0 && state.pages[0] && !page.ignoreMasterPage) {
                if (state.pages[0].elements) {
                    elementsToRender = state.pages[0].elements.concat(elementsToRender);
                }
                renderHeader = state.pages[0].header || '';
                renderFooter = state.pages[0].footer || '';
            }
            
            if (elementsToRender.length > 0) {
                for (const data of elementsToRender) {
                    if (data.innerHTML && data.innerHTML.includes('spread-fold-line')) continue;
                    if (data.type === 'box' && data.innerHTML && data.innerHTML.includes('op-theme-container')) continue;
                    
                    let elDiv = document.createElement('div');
                    elDiv.className = 'pub-element';
                    if (data.id) elDiv.id = data.id;
                    elDiv.style.position = 'absolute';
                    elDiv.style.left = data.left;
                    elDiv.style.top = data.top;
                    elDiv.style.width = data.width;
                    elDiv.style.height = data.height;
                    elDiv.style.zIndex = (data.zIndex !== undefined && data.zIndex !== null && data.zIndex !== '') ? data.zIndex : 10;
                    if (data.transform && data.transform !== 'none') elDiv.style.transform = data.transform;
                    if (data.overflow) elDiv.style.overflow = data.overflow;
                    if (data.type) elDiv.setAttribute('data-type', data.type);
                    if (data.textboxStyle) elDiv.setAttribute('data-textbox-style', data.textboxStyle);
                    if (data.isBorder) elDiv.setAttribute('data-is-border', 'true');
                    if (data.filterAttributes) {
                        for (const [attrName, attrVal] of Object.entries(data.filterAttributes)) {
                            if (attrName && attrVal !== undefined && attrVal !== null) {
                                elDiv.setAttribute(attrName, attrVal);
                            }
                        }
                    }
                    
                    let contentDiv = document.createElement('div');
                    contentDiv.className = 'element-content';
                    contentDiv.style.width = '100%';
                    contentDiv.style.height = '100%';
                    contentDiv.style.overflow = 'visible';
                    contentDiv.style.position = 'relative';
                    if (data.rx3d) contentDiv.setAttribute('data-3d-rx', data.rx3d);
                    if (data.ry3d) contentDiv.setAttribute('data-3d-ry', data.ry3d);
                    if (data.rz3d) contentDiv.setAttribute('data-3d-rz', data.rz3d);
                    if (data.p3d) contentDiv.setAttribute('data-3d-p', data.p3d);

                    let finalFilter = '';
                    let cssTextToApply = data.contentCssText || `transform: scale(${data.scaleX || 1}, ${data.scaleY || 1});`;
                    
                    if (data.imgSrc) {
                        const s = data.imgStyle || {};
                        finalFilter = (s.filter || data.filter || '').replace(/\bnone\b/g, '').trim();
                        if (!finalFilter && data.contentCssText) {
                            const fMatch = data.contentCssText.match(/filter:\s*([^;]+)/i);
                            if (fMatch) finalFilter = fMatch[1].replace(/\bnone\b/g, '').trim();
                        }
                        if (!finalFilter && data.filterAttributes) {
                            const fa = data.filterAttributes;
                            const b = fa['data-filter-brightness'] || 100;
                            const c = fa['data-filter-contrast'] || 100;
                            const sat = fa['data-filter-saturate'] || 100;
                            const h = fa['data-filter-hue-rotate'] || 0;
                            const bl = fa['data-filter-blur'] || 0;
                            const sep = fa['data-filter-sepia'] || 0;
                            const g = fa['data-filter-grayscale'] || 0;
                            const inv = fa['data-filter-invert'] || 0;
                            if (b != 100 || c != 100 || sat != 100 || h != 0 || bl != 0 || sep != 0 || g != 0 || inv != 0) {
                                finalFilter = `brightness(${b}%) contrast(${c}%) saturate(${sat}%) hue-rotate(${h}deg) blur(${bl}px) sepia(${sep}%) grayscale(${g}%) invert(${inv}%)`;
                            }
                        }
                        if (!finalFilter) finalFilter = 'none';

                        let imgFilter = finalFilter;
                        if (imgFilter.includes('drop-shadow')) {
                            elDiv.style.overflow = 'visible';
                            imgFilter = imgFilter.replace(/drop-shadow\((?:[^)(]+|\([^)(]*\))*\)/g, '').trim();
                            if (!imgFilter) imgFilter = 'none';
                            if (!cssTextToApply.includes('drop-shadow')) {
                                const dsMatches = finalFilter.match(/drop-shadow\((?:[^)(]+|\([^)(]*\))*\)/g);
                                if (dsMatches) {
                                    const dsStr = dsMatches.join(' ');
                                    if (/filter\s*:/i.test(cssTextToApply)) {
                                        cssTextToApply = cssTextToApply.replace(/filter\s*:\s*([^;]+)/i, `filter: $1 ${dsStr}`);
                                    } else {
                                        cssTextToApply += ` filter: ${dsStr};`;
                                    }
                                }
                            }
                        }

                        contentDiv.style.cssText += cssTextToApply;

                        let img = document.createElement('img');
                        img.crossOrigin = 'anonymous';
                        img.setAttribute('crossorigin', 'anonymous');
                        let src = data.imgSrc;
                        if (opts.base64 && !src.startsWith('data:')) {
                            try {
                                const response = await fetch(src, { mode: 'cors', credentials: 'omit' });
                                const blob = await response.blob();
                                src = await new Promise((resolve) => {
                                    const reader = new FileReader();
                                    reader.onloadend = () => resolve(reader.result);
                                    reader.readAsDataURL(blob);
                                });
                            } catch (e) {
                                console.warn('CORS blocked base64 conversion for:', src);
                            }
                        }
                        img.src = src;
                        img.alt = data.altText || '';
                        img.style.width = s.width || '100%';
                        img.style.height = s.height || '100%';
                        img.style.top = (s.top !== undefined && s.top !== '') ? s.top : '0';
                        img.style.left = (s.left !== undefined && s.left !== '') ? s.left : '0';
                        img.style.position = s.position || 'absolute';
                        img.style.maxWidth = s.maxWidth || 'none';
                        img.style.maxHeight = s.maxHeight || 'none';
                        img.style.objectFit = s.objectFit || data.objectFit || 'fill';
                        img.style.filter = imgFilter;

                        if (s.opacity !== undefined && s.opacity !== '' && s.opacity !== null) {
                            img.style.opacity = s.opacity;
                        } else if (data.imgOpacity !== undefined && data.imgOpacity !== '' && data.imgOpacity !== null) {
                            img.style.opacity = data.imgOpacity;
                        } else if (data.filterAttributes && data.filterAttributes['data-filter-transparency']) {
                            const tVal = parseFloat(data.filterAttributes['data-filter-transparency']) || 0;
                            img.style.opacity = String(1 - (tVal / 100));
                        }

                        if (s.transform) img.style.transform = s.transform;
                        if (s.border && s.border !== 'none') {
                            img.style.border = s.border;
                            img.style.boxSizing = s.boxSizing || 'border-box';
                        } else if (s.boxSizing) {
                            img.style.boxSizing = s.boxSizing;
                        }
                        if (s.boxShadow && s.boxShadow !== 'none') {
                            img.style.boxShadow = s.boxShadow;
                        }

                        const effectiveClip = s.clipPath || data.clipPath || '';
                        const effectiveRadius = s.borderRadius || data.borderRadius || (data.filterAttributes && data.filterAttributes['data-rounded-corners']) || '';
                        if (effectiveClip && effectiveClip !== 'none') {
                            img.style.clipPath = effectiveClip;
                            img.style.webkitClipPath = effectiveClip;
                        }
                        if (effectiveRadius && effectiveRadius !== 'none' && effectiveRadius !== '0px') {
                            img.style.borderRadius = effectiveRadius;
                            elDiv.setAttribute('data-rounded-corners', effectiveRadius);
                            elDiv.style.borderRadius = effectiveRadius;
                            img.setAttribute('data-rounded-corners', effectiveRadius);
                            contentDiv.style.borderRadius = effectiveRadius;
                            contentDiv.style.clipPath = '';
                            contentDiv.style.webkitClipPath = '';
                            contentDiv.style.overflow = 'visible';
                            elDiv.style.overflow = 'visible';
                        } else if (effectiveClip && effectiveClip !== 'none') {
                            const hasShadow = (cssTextToApply && cssTextToApply.includes('drop-shadow')) ||
                                (finalFilter && finalFilter.includes('drop-shadow')) ||
                                (data.filter && data.filter.includes('drop-shadow')) ||
                                (s.filter && s.filter.includes('drop-shadow'));
                            if (hasShadow) {
                                contentDiv.style.clipPath = '';
                                contentDiv.style.webkitClipPath = '';
                                contentDiv.style.overflow = 'visible';
                                elDiv.style.overflow = 'visible';
                            } else {
                                contentDiv.style.clipPath = effectiveClip;
                                contentDiv.style.webkitClipPath = effectiveClip;
                                contentDiv.style.overflow = 'hidden';
                            }
                        }

                        contentDiv.appendChild(img);

                        const frameAttr = data.pictureFrame || (data.filterAttributes && data.filterAttributes['data-picture-frame']) || (data.innerHTML && data.innerHTML.includes('data-picture-frame') ? (data.innerHTML.match(/data-picture-frame="([^"]+)"/) || [])[1] : null);
                        if (frameAttr && window.PictureFrameEngine) {
                            const frameParts = frameAttr.split(':');
                            const fId = frameParts[0] || 'oak_wood';
                            const fWidth = parseInt(frameParts[1]) || 24;
                            const mId = frameParts[2] || 'none';
                            const mWidth = parseInt(frameParts[3]) || 0;
                            const fShadow = frameParts[4] === '1';
                            const numW = parseFloat(data.width) || parseFloat(elDiv.style.width) || 300;
                            const numH = parseFloat(data.height) || parseFloat(elDiv.style.height) || 200;
                            const totalInset = fWidth + (mId !== 'none' ? mWidth : 0);

                            if ((!data.imgStyle || !data.imgStyle.left || data.imgStyle.left === '0px' || data.imgStyle.left === 0) && totalInset > 0) {
                                img.style.left = totalInset + 'px';
                                img.style.top = totalInset + 'px';
                                img.style.width = Math.max(10, numW - 2 * totalInset) + 'px';
                                img.style.height = Math.max(10, numH - 2 * totalInset) + 'px';
                                img.style.position = 'absolute';
                            }

                            const frameDiv = document.createElement('div');
                            frameDiv.className = 'element-picture-frame';
                            frameDiv.style.cssText = 'position: absolute; inset: 0; pointer-events: none; z-index: 10; overflow: visible;';
                            frameDiv.innerHTML = window.PictureFrameEngine.generateFrameSVG(fId, numW, numH, fWidth, mId, mWidth, fShadow);
                            contentDiv.appendChild(frameDiv);
                        }
                    } else if (data.clipPath && !data.innerHTML) {
                        contentDiv.style.cssText += cssTextToApply;
                        let bgDiv = document.createElement('div');
                        bgDiv.style.width = '100%';
                        bgDiv.style.height = '100%';
                        bgDiv.style.background = data.bg;
                        bgDiv.style.clipPath = data.clipPath;
                        bgDiv.style.webkitClipPath = data.clipPath;
                        contentDiv.appendChild(bgDiv);
                    } else {
                        contentDiv.style.cssText += cssTextToApply;
                        contentDiv.innerHTML = (data.innerHTML || '').replace(/contenteditable="true"/g, 'contenteditable="false"');
                    }

                    if ((cssTextToApply && cssTextToApply.includes('drop-shadow')) ||
                        (finalFilter && finalFilter.includes('drop-shadow')) ||
                        (data.filter && data.filter.includes('drop-shadow')) ||
                        (data.imgStyle && data.imgStyle.filter && data.imgStyle.filter.includes('drop-shadow'))) {
                        elDiv.style.overflow = 'visible';
                        contentDiv.style.overflow = 'visible';
                    }
                    
                    elDiv.appendChild(contentDiv);
                    pageWrapper.appendChild(elDiv);
                }
            }
            if (window.MasterHeaderFooterEngine) {
                const metrics = window.MasterHeaderFooterEngine.getDocumentPageMetrics(i);
                const hfHtml = window.MasterHeaderFooterEngine.buildExportHeaderFooterHtml(page, i, metrics.docPageNum, metrics.totalDocPages);
                if (hfHtml) {
                    pageWrapper.insertAdjacentHTML('beforeend', hfHtml);
                }
                window.MasterHeaderFooterEngine.resolvePageNumberTokensInContainer(pageWrapper, metrics.docPageNum, metrics.totalDocPages);
            } else if (state.headersVisible) {
                if (renderHeader) pageWrapper.insertAdjacentHTML('beforeend', `<div class="page-header visible" style="pointer-events:none; z-index:0; position:absolute; top:0; left:0; width:100%; font-family:inherit;">${renderHeader}</div>`);
                if (renderFooter) pageWrapper.insertAdjacentHTML('beforeend', `<div class="page-footer visible" style="pointer-events:none; z-index:0; position:absolute; bottom:0; left:0; width:100%; font-family:inherit;">${renderFooter}</div>`);
            }
            
            if (typeof window.createPrintPageBorderNodes === 'function') {
                const borderNodes = window.createPrintPageBorderNodes(page, i, state.pages, pW, pH);
                borderNodes.forEach(bn => pageWrapper.appendChild(bn));
            }
            
            printSpooler.appendChild(pageWrapper);

            // Render explicit full-height column dividers (inline-styled for standalone HTML export)
            if (window.TextColumnsEngine && typeof window.TextColumnsEngine.syncDividersInContainer === 'function') {
                try {
                    window.TextColumnsEngine.syncDividersInContainer(pageWrapper);
                } catch (_) {}
            }

            // Strip interactive editor badges/handles that should never appear in HTML or email exports
            pageWrapper.querySelectorAll('.op-toc-update-badge, .no-print, .pb-drag-handle, #pb-float-toolbar, .margin-guides, .resize-handle, .rotate-handle, .rotate-stick, .selection-box, .element-quick-actions, .emoji-skin-tone-actions, #selection-overlay-container, .selected-overlay, .op-hf-hover-pill, .op-master-edit-bar').forEach(el => el.remove());

            // Collect computed font families from rendered spooler elements (captures class-based WordArt, headers/footers, etc.)
            pageWrapper.querySelectorAll('.wa-text, .wa-wrapper, .text-content, .shape-text, [contenteditable], p, span, font, h1, h2, h3, h4, h5, h6, li, td, th, .page-header, .page-footer').forEach(el => {
                try {
                    const ff = window.getComputedStyle(el).fontFamily;
                    if (ff) collectFontStack(ff);
                } catch (_) {}
            });
            
            // --- Inline Computed Styles ---
            // For Tables and WordArt, we extract the exact styles calculated by the browser
            // and hard-bake them into the style attribute, dodging CORS and email client limitations!
            const targetElements = pageWrapper.querySelectorAll('.wa-text, .wa-wrapper, table, th, td, tr, .pub-table');
            targetElements.forEach(el => {
                const comp = window.getComputedStyle(el);
                const props = [
                    'color', 'background', 'font-family', 'font-size', 'font-weight', 'font-stretch', 'font-style', 'font-variation-settings', 'font-optical-sizing', 'letter-spacing',
                    'text-shadow', 'text-transform', 'text-align', 'border', 'border-top', 'border-bottom', 'border-left', 'border-right',
                    'border-collapse', 'padding', 'margin', 'filter', '-webkit-text-stroke', '-webkit-background-clip', 'transform'
                ];
                let inlineStr = '';
                props.forEach(p => {
                    const val = comp.getPropertyValue(p);
                    if (val && val !== 'none' && val !== 'normal' && val !== '0px' && val !== 'rgba(0, 0, 0, 0)' && val !== 'transparent' && val !== 'matrix(1, 0, 0, 1, 0, 0)') {
                        inlineStr += `${p}: ${val}; `;
                    }
                });
                
                // Keep background-clip for WordArt gradients
                if (el.className && typeof el.className === 'string' && el.className.includes('wa-style-') && comp.webkitBackgroundClip === 'text') {
                    inlineStr += `-webkit-background-clip: text; -webkit-text-fill-color: transparent; `;
                }
                
                el.style.cssText += inlineStr;
            });
            
            if (opts.email && typeof html2canvas !== 'undefined') {
                const arrowTargets = Array.from(pageWrapper.querySelectorAll('[data-type="smart-arrow"], .pub-element[data-type="smart-arrow"], svg.smart-arrow-svg'));
                const smartArrows = Array.from(new Set(arrowTargets.map(el => (el.classList && el.classList.contains('smart-arrow-svg')) ? (el.closest('[data-type="smart-arrow"]') || el.closest('.pub-element') || el) : el)));
                smartArrows.forEach(arrowEl => {
                    if (typeof window.bakeSmartArrowForPrint === 'function') {
                        window.bakeSmartArrowForPrint(arrowEl, 3.0);
                    }
                });
                if (typeof window.bakeAutoShapeForPrint === 'function') {
                    const autoShapeTargets = Array.from(pageWrapper.querySelectorAll('.pub-element[data-shape-id]'));
                    for (const shapeEl of autoShapeTargets) {
                        try {
                            await window.bakeAutoShapeForPrint(shapeEl, 3.0);
                        } catch (e) {}
                    }
                }
                const waTargets = Array.from(pageWrapper.querySelectorAll('.wa-wrapper, .wa-text')).map(el => el.closest('.pub-element') || el.closest('.element-content') || el);
                const uniqueWa = Array.from(new Set(waTargets)).filter(el => el && el.querySelector && el.querySelector('.wa-text') && !el.querySelector('img.wa-baked-img'));
                for (const waEl of uniqueWa) {
                    if (typeof window.bakeLegacyWordArtForPrint === 'function') {
                        try {
                            await window.bakeLegacyWordArtForPrint(waEl, 3.0);
                        } catch (e) {}
                    }
                }

                // Vector Advertisement Print Overflow Allowance (v5.19.1)
                if (typeof window.prepareAdvertisementsForPrint === 'function') {
                    await window.prepareAdvertisementsForPrint(pageWrapper, 3.0);
                } else if (window.AdvertisementEngine && typeof window.AdvertisementEngine.prepareForPrint === 'function') {
                    await window.AdvertisementEngine.prepareForPrint(pageWrapper, 3.0);
                }
                const emailBg = (typeof window.sanitizeH2cBackgroundColor === 'function')
                    ? window.sanitizeH2cBackgroundColor(page.background || '#ffffff', !!(effectiveThemeSettings && effectiveThemeSettings.saved))
                    : null;
                if (typeof window.normalizeTextBackgroundsForPrint === 'function') {
                    window.normalizeTextBackgroundsForPrint(pageWrapper);
                }
                if (typeof window.bakeElementShadowUnderlays === 'function') {
                    window.bakeElementShadowUnderlays(pageWrapper, null, 2);
                }
                if (window.TextColumnsEngine && typeof window.TextColumnsEngine.bakeMultiColumnBoxesForCanvas === 'function') {
                    await window.TextColumnsEngine.bakeMultiColumnBoxesForCanvas(pageWrapper, 2);
                }
                if (window.VariableFontsEngine && typeof window.VariableFontsEngine.bakeVariableFontElementsForCanvas === 'function') {
                    await window.VariableFontsEngine.bakeVariableFontElementsForCanvas(pageWrapper, 2);
                }
                if (typeof window.normalizeObjectFitImagesForPrint === 'function') {
                    await window.normalizeObjectFitImagesForPrint(pageWrapper, 2);
                }
                const canvas = await html2canvas(pageWrapper, { scale: 2, useCORS: true, backgroundColor: emailBg });
                const imgData = canvas.toDataURL('image/jpeg', 0.85);
                const tbl = `
<table class="op-email-page-table" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin: ${opts.seamless ? '0 auto' : '0 auto 30px auto'};">
    <tr>
        <td align="center">
            <img src="${imgData}" width="${pW}" style="display:block; max-width:100%; height:auto; border:0;" />
        </td>
    </tr>
</table>`;
                pagesHTML += `\n<!-- Page ${i + 1} -->\n` + tbl;
            } else {
                pagesHTML += `\n<!-- Page ${i + 1} -->\n` + pageWrapper.outerHTML;
            }
            printSpooler.innerHTML = ''; // Clean up after capturing
        }
        
        // Clean up spooler entirely
        if (printSpooler && printSpooler.parentNode) document.body.removeChild(printSpooler);

        // --- 2. Build Verified Google Fonts <link> & Fallback @font-face CSS ---
        let fontLink = '';
        let fallbackFontFaceCss = '';
        if (opts.fonts !== false) {
            const googleFontSpecs = [];
            const seenGoogleSpecs = new Set();
            const neededFallbacks = new Set();

            usedFonts.forEach((origName, lowerName) => {
                if (FALLBACK_FONT_SPECS[lowerName]) {
                    neededFallbacks.add(lowerName);
                    return;
                }
                if (SYSTEM_FONTS.has(lowerName) || GENERIC_FAMILIES.has(lowerName)) return;
                if (window.VariableFontsEngine && typeof window.VariableFontsEngine.isVariableFont === 'function' && window.VariableFontsEngine.isVariableFont(origName)) {
                    return;
                }
                let param = indexGoogleFontMap.get(lowerName);
                if (!param) {
                    param = 'family=' + encodeURIComponent(origName).replace(/%20/g, '+');
                }
                if (!seenGoogleSpecs.has(param)) {
                    seenGoogleSpecs.add(param);
                    googleFontSpecs.push(param);
                }
            });

            if (googleFontSpecs.length > 0) {
                fontLink = `<link href="https://fonts.googleapis.com/css2?${googleFontSpecs.join('&')}&display=swap" rel="stylesheet">`;
            }
            if (window.VariableFontsEngine && typeof window.VariableFontsEngine.buildExportFontHeadHTML === 'function') {
                fontLink += window.VariableFontsEngine.buildExportFontHeadHTML(opts.base64 !== false);
            }

            const fallbackRules = [];
            for (const fbKey of neededFallbacks) {
                const spec = FALLBACK_FONT_SPECS[fbKey];
                if (!spec) continue;
                if (spec.css) {
                    fallbackRules.push(spec.css);
                } else if (Array.isArray(spec.faces)) {
                    for (const face of spec.faces) {
                        let fontSrcUrl = face.url;
                        try {
                            fontSrcUrl = new URL(face.url, window.location.href).href;
                        } catch (_) {}
                        if (opts.base64 !== false) {
                            try {
                                const resp = await fetch(fontSrcUrl, { credentials: 'omit' });
                                if (resp.ok) {
                                    const blob = await resp.blob();
                                    const dataUrl = await new Promise((resolve) => {
                                        const reader = new FileReader();
                                        reader.onloadend = () => resolve(reader.result);
                                        reader.readAsDataURL(blob);
                                    });
                                    if (dataUrl && typeof dataUrl === 'string') {
                                        fontSrcUrl = dataUrl;
                                    }
                                }
                            } catch (_) {}
                        }
                        fallbackRules.push(
                            `@font-face { font-family: '${face.family}'; src: url('${fontSrcUrl}') format('opentype'); font-weight: ${face.weight}; font-style: ${face.style}; ${face.extra || ''} font-display: swap; }`
                        );
                    }
                }
            }
            if (fallbackRules.length > 0) {
                fallbackFontFaceCss = '\n        ' + fallbackRules.join('\n        ');
            }
        }
        
        // --- 3. Assemble final HTML ---
        setStatus('Assembling HTML file...', 85);
        await new Promise(r => setTimeout(r, 50));

        // Carry over active :root theme/document CSS variables
        const rootVarEntries = [];
        const seenRootVars = new Set();
        const rootComp = document.documentElement ? window.getComputedStyle(document.documentElement) : null;
        ['--pub-color', '--pub-dark', '--ui-theme-color', '--ui-theme-dark'].forEach(vName => {
            const vVal = rootComp ? rootComp.getPropertyValue(vName).trim() : '';
            if (vVal) {
                rootVarEntries.push(`${vName}: ${vVal};`);
                seenRootVars.add(vName);
            }
        });
        if (document.documentElement && document.documentElement.style) {
            for (let idx = 0; idx < document.documentElement.style.length; idx++) {
                const propName = document.documentElement.style[idx];
                if (propName && !seenRootVars.has(propName) && (propName.startsWith('--theme-') || propName.startsWith('--scheme-'))) {
                    const vVal = document.documentElement.style.getPropertyValue(propName).trim();
                    if (vVal) {
                        rootVarEntries.push(`${propName}: ${vVal};`);
                        seenRootVars.add(propName);
                    }
                }
            }
        }
        const rootVarsCss = rootVarEntries.length > 0
            ? `\n        :root {\n            ${rootVarEntries.join('\n            ')}\n        }`
            : '';
        
        let seoTags = '';
        if (opts.seo) {
            let fullText = '';
            state.pages.forEach(p => p.elements && p.elements.forEach(e => {
                if (e.innerHTML && !e.innerHTML.includes('spread-fold-line')) {
                    let temp = document.createElement('div');
                    temp.innerHTML = e.innerHTML.replace(/<[^>]+>/g, ' ');
                    fullText += temp.textContent + ' ';
                }
            }));
            if (fullText.length > 20) {
                const stopWords = ['the','is','at','which','and','on','a','an','in','of','to','for','with','it','as','be','are','that','this','from','by','or','you','your','we','our','will','can'];
                const words = fullText.toLowerCase().replace(/[^a-z\s]/g, '').split(/\s+/).filter(Boolean);
                const frequency = {};
                words.forEach(w => { if (w.length > 2 && !stopWords.includes(w)) frequency[w] = (frequency[w] || 0) + 1; });
                const keywords = Object.keys(frequency).sort((a, b) => frequency[b] - frequency[a]).slice(0, 5).join(', ');
                const desc = fullText.substring(0, 150).replace(/\s+/g, ' ').trim() + '...';
                seoTags = `
    <meta name="description" content="${escapeHtmlAttr(desc)}">
    <meta name="keywords" content="${escapeHtmlAttr(keywords)}">
    <meta property="og:title" content="${escapeHtmlAttr(docTitle)}">
    <meta property="og:description" content="${escapeHtmlAttr(desc)}">
    <meta property="og:type" content="article">`;
            }
        }

        const safeDocTitle = escapeHtmlAttr(docTitle);
        const safeCommentTitle = String(docTitle).replace(/--/g, '- -');
        const bodyBg = opts.seamless ? ((firstExportPage && firstExportPage.background) || '#ffffff') : '#f0f0f0';

        let finalHTML = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${safeDocTitle}</title>${seoTags}
    ${fontLink}
    <style>
        /* Open Publisher HTML Export */${fallbackFontFaceCss}${rootVarsCss}
        html, body { margin: 0; padding: 0; }
        *, *::before, *::after { box-sizing: border-box; }
        body {
            background: ${bodyBg};
            font-family: 'Segoe UI', Arial, sans-serif;
            padding: ${opts.seamless ? '0' : '20px 0'};
            overflow-x: hidden;
            ${opts.selectable !== false && !opts.email ? '' : 'user-select: none; -webkit-user-select: none;'}
        }
        .op-page {
            position: relative;
            box-sizing: border-box;
            page-break-after: always;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
        }
        .op-page:last-child {
            page-break-after: auto;
            margin-bottom: 0 !important;
        }
        .pub-element {
            position: absolute;
            z-index: 10;
            box-sizing: border-box;
        }
        .element-content {
            width: 100%;
            height: 100%;
            overflow: visible;
            position: relative;
            box-sizing: border-box;
        }
        .text-content {
            width: 100%;
            height: 100%;
            box-sizing: border-box;
            word-wrap: break-word;
            overflow-wrap: break-word;
        }
        .shape-text {
            position: absolute;
            inset: 0;
            display: flex;
            flex-direction: column;
            justify-content: center;
            box-sizing: border-box;
            word-wrap: break-word;
            overflow-wrap: break-word;
        }
        .op-page table {
            border-collapse: separate;
            border-spacing: 0;
            width: 100%;
            height: 100%;
            table-layout: fixed;
        }
        .op-page table[data-borderless-table="true"],
        .op-page .pub-element[data-borderless-table="true"] table,
        .op-page table[data-borderless-table="true"] td,
        .op-page table[data-borderless-table="true"] th,
        .op-page .pub-element[data-borderless-table="true"] td,
        .op-page .pub-element[data-borderless-table="true"] th {
            border: none !important;
            border-width: 0 !important;
            box-shadow: none !important;
        }
        .pub-element[data-col-count] > .element-content > .text-content,
        .pub-element[data-col-count] > .element-content > [contenteditable] {
            height: 100%;
            box-sizing: border-box;
        }
        .pub-element[data-col-count="2"] > .element-content > .text-content,
        .pub-element[data-col-count="2"] > .element-content > [contenteditable] { column-count: 2; }
        .pub-element[data-col-count="3"] > .element-content > .text-content,
        .pub-element[data-col-count="3"] > .element-content > [contenteditable] { column-count: 3; }
        .pub-element[data-col-count="4"] > .element-content > .text-content,
        .pub-element[data-col-count="4"] > .element-content > [contenteditable] { column-count: 4; }
        .op-col-divider-layer {
            position: absolute;
            inset: 0;
            pointer-events: none;
        }
        img { border: 0; display: block; }
        .op-wrap-spacer { display: block; pointer-events: none !important; user-select: none !important; background: transparent !important; border: 0 !important; margin: 0 !important; padding: 0 !important; box-sizing: border-box !important; }
        .op-wrap-spacer.op-wrap-mid-gap { display: inline-block; vertical-align: baseline; }
        .no-print, .op-toc-update-badge { display: none !important; }
        @media print {
            body { background: white; padding: 0; overflow-x: visible; }
            .op-page { box-shadow: none !important; margin: 0 auto !important; transform: none !important; }
        }
        ${opts.autoscale !== false ? `
        @media (max-width: ${basePageW}px) {
            body { padding: 0; }
            .op-page {
                transform-origin: top left;
                transform: scale(calc(100vw / ${basePageW}px));
                margin-left: 0 !important;
                margin-right: 0 !important;
                margin-bottom: calc(var(--op-page-h, ${basePageH}px) * ((100vw / ${basePageW}px) - 1) + ${opts.seamless ? '0px' : '16px'}) !important;
            }
            .op-page:last-child {
                margin-bottom: calc(var(--op-page-h, ${basePageH}px) * ((100vw / ${basePageW}px) - 1)) !important;
            }
            .op-email-page-table {
                width: 100% !important;
                margin-left: 0 !important;
                margin-right: 0 !important;
                margin-bottom: ${opts.seamless ? '0' : '16px'} !important;
            }
            .op-email-page-table:last-child {
                margin-bottom: 0 !important;
            }
        }
        ` : `
        @media (max-width: 850px) {
            .op-page {
                transform-origin: top left;
                transform: scale(0.5);
                margin-left: 0 !important;
                margin-right: 0 !important;
                margin-bottom: calc(var(--op-page-h, ${basePageH}px) * -0.5 + ${opts.seamless ? '0px' : '16px'}) !important;
            }
            .op-page:last-child {
                margin-bottom: calc(var(--op-page-h, ${basePageH}px) * -0.5) !important;
            }
        }`}
    </style>
</head>
<body>
    <!--
        Generated by Open Publisher (https://openpublisher.app)
        Document: ${safeCommentTitle}
        Pages: ${exportedPageCount}
        Date: ${new Date().toISOString().split('T')[0]}
    -->
${pagesHTML}
</body>
</html>`;
        
        if (opts.minify) {
            finalHTML = finalHTML.replace(/>\s+</g, '><').trim();
        }
        
        // --- 4. Download ---
        setStatus('Downloading...', 100);
        await new Promise(r => setTimeout(r, 100));
        
        const blob = new Blob([finalHTML], { type: 'text/html;charset=utf-8' });
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        const safeFileName = (docTitle.replace(/[<>:"/\\|?*]+/g, '').trim() || 'Publication').replace(/\s+/g, '_');
        a.download = safeFileName + '.html';
        a.click();
        setTimeout(() => { try { URL.revokeObjectURL(blobUrl); } catch (_) {} }, 5000);
        
        window.emitIPCExportEvent('OP_EXPORT_COMPLETE');
        setTimeout(() => { if (typeof DialogSystem !== 'undefined') DialogSystem.close(); }, 1200);
        
    } catch (err) {
        window.emitIPCExportEvent('OP_EXPORT_COMPLETE');
        if (typeof DialogSystem !== 'undefined') {
            DialogSystem.close();
            DialogSystem.alert('Export Error', 'Failed to export HTML: ' + err.message);
        }
    }
}

/* =========================================================================
   PACK AND GO (COMMERCIAL PRINTER EXPORT)
   ========================================================================= */
window.packAndGo = async function() {
    if (typeof JSZip === 'undefined') {
        if(typeof DialogSystem !== 'undefined') DialogSystem.alert('Error', 'Zip library not loaded. Check your connection.');
        return;
    }
    
    window.emitIPCExportEvent('OP_EXPORT_START');
    
    // UI Progress Indicator
    const progressHtml = `
        <div style="text-align:center; padding: 10px;">
            <p id="pack-status" style="margin-bottom:15px; font-weight:bold;">Analyzing Document Assets...</p>
            <div style="width:100%; background:#eee; border-radius:10px; overflow:hidden; height:10px;">
                <div id="pack-progress" style="width:0%; height:100%; background:var(--ui-theme-color); transition: width 0.3s;"></div>
            </div>
        </div>
    `;
    if(typeof DialogSystem !== 'undefined') DialogSystem.show('Pack and Go', progressHtml, null, true);
    
    setTimeout(() => {
        if(document.getElementById('custom-dialog-confirm')) document.getElementById('custom-dialog-confirm').style.display = 'none';
        if(document.getElementById('custom-dialog-cancel')) document.getElementById('custom-dialog-cancel').style.display = 'none';
    }, 10);
    
    // Wait for UI to render
    await new Promise(r => setTimeout(r, 100));
    
    try {
        const zip = new JSZip();
        const imgFolder = zip.folder("Images");
        
        // 1. Serialize State
        state.pages[state.currentPageIndex] = serializeCurrentPage();
        const docData = {
            title: document.getElementById('doc-title').innerText,
            pages: state.pages,
            colorModel: document.getElementById('paper').classList.contains('cmyk-mode') ? 'CMYK' : 'RGB'
        };
        let docString = JSON.stringify(docData);
        
        // 2. Extract Base64 Images
        if(document.getElementById('pack-status')) document.getElementById('pack-status').innerText = 'Extracting Images...';
        if(document.getElementById('pack-progress')) document.getElementById('pack-progress').style.width = '30%';
        window.emitIPCExportEvent('OP_EXPORT_PROGRESS', 30);
        await new Promise(r => setTimeout(r, 50));
        
        let imgCount = 1;
        docString = docString.replace(/data:image\/(png|jpeg|gif|webp);base64,([a-zA-Z0-9+/=]+)/g, function(match, ext, data) {
            let filename = `image_${imgCount}.${ext}`;
            imgFolder.file(filename, data, {base64: true});
            imgCount++;
            return `Images/${filename}`;
        });
        
        // 3. Scan for Typography
        if(document.getElementById('pack-status')) document.getElementById('pack-status').innerText = 'Compiling Fonts...';
        if(document.getElementById('pack-progress')) document.getElementById('pack-progress').style.width = '60%';
        window.emitIPCExportEvent('OP_EXPORT_PROGRESS', 60);
        await new Promise(r => setTimeout(r, 50));
        
        let usedFonts = new Set();
        const fontRegex = /font-family:\\?['"]?([^\\'";]+)\\?['"]?/gi;
        let match;
        while ((match = fontRegex.exec(docString)) !== null) {
            let font = match[1].trim();
            font = font.split(',')[0].replace(/['"]/g, '').trim();
            usedFonts.add(font);
        }
        usedFonts.delete('inherit');
        usedFonts.delete('sans-serif');
        usedFonts.delete('serif');
        
        let fontsText = "--- Open Publisher: Pack and Go Font Manifest ---\n\n";
        fontsText += "The following fonts are required to correctly render this document.\n";
        fontsText += "Standard web fonts can be downloaded for free via Google Fonts (fonts.google.com).\n\n";
        usedFonts.forEach(f => {
            fontsText += `- ${f}\n`;
        });
        if (window.VariableFontsEngine && typeof window.VariableFontsEngine.getUsedVariableFontsInDocument === 'function') {
            const usedVfs = window.VariableFontsEngine.getUsedVariableFontsInDocument();
            if (usedVfs.length > 0) {
                fontsText += "\n--- Variable Fonts Used ---\n";
                const fontsZipFolder = zip.folder("Fonts");
                usedVfs.forEach(vf => {
                    const axisTags = (vf.axes || []).filter(a => !a.hidden).map(a => a.tag).join(', ');
                    fontsText += `- ${vf.family} [${vf.isCustom ? 'Embedded Binary' : 'Google Variable Font'}] (Axes: ${axisTags})\n`;
                    if (vf.isCustom && vf.dataUri && fontsZipFolder) {
                        const b64Part = vf.dataUri.split(',')[1];
                        if (b64Part) fontsZipFolder.file(vf.fileName || (vf.family + '.ttf'), b64Part, { base64: true });
                    }
                });
            }
        }
        zip.file("Fonts.txt", fontsText);
        
        // 4. Save Native Project File
        if(document.getElementById('pack-status')) document.getElementById('pack-status').innerText = 'Building Archive...';
        if(document.getElementById('pack-progress')) document.getElementById('pack-progress').style.width = '85%';
        window.emitIPCExportEvent('OP_EXPORT_PROGRESS', 85);
        await new Promise(r => setTimeout(r, 50));
        
        zip.file(docData.title + ".opub", docString);
        
        const content = await zip.generateAsync({type:"blob"}, function updateCallback(metadata) {
            if(document.getElementById('pack-status')) document.getElementById('pack-status').innerText = `Zipping: ${metadata.percent.toFixed(0)}%`;
            if(document.getElementById('pack-progress')) document.getElementById('pack-progress').style.width = metadata.percent + '%';
            window.emitIPCExportEvent('OP_EXPORT_PROGRESS', metadata.percent);
        });
        
        if(document.getElementById('pack-status')) document.getElementById('pack-status').innerText = 'Done!';
        if(document.getElementById('pack-progress')) document.getElementById('pack-progress').style.width = '100%';
        window.emitIPCExportEvent('OP_EXPORT_PROGRESS', 100);
        window.emitIPCExportEvent('OP_EXPORT_COMPLETE');
        if(document.getElementById('pack-status')) document.getElementById('pack-status').innerText = 'Download Starting...';
        
        const a = document.createElement('a');
        a.href = URL.createObjectURL(content);
        a.download = docData.title.replace(/\s+/g, '_') + '_PackAndGo.zip';
        a.click();
        
        setTimeout(() => { if(typeof DialogSystem !== 'undefined') DialogSystem.close(); }, 1500);
        
    } catch(err) {
        window.emitIPCExportEvent('OP_EXPORT_COMPLETE');
        if(typeof DialogSystem !== 'undefined') {
            DialogSystem.close();
            DialogSystem.alert('Error', 'Failed to generate package: ' + err);
        }
    }
}
function isNwjsDesktopClient() {
    return typeof nw !== 'undefined' || Boolean(window.process && window.process.versions && window.process.versions.nw);
}

function isAppleTouchDevice() {
    if (isNwjsDesktopClient()) return false;
    const ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
    const platform = (typeof navigator !== 'undefined' && navigator.platform) ? navigator.platform : '';
    const touchPoints = (typeof navigator !== 'undefined' && typeof navigator.maxTouchPoints === 'number') ? navigator.maxTouchPoints : 0;
    return /iPad|iPhone|iPod/.test(ua) || (platform === 'MacIntel' && touchPoints > 1);
}

function isStandalonePWA() {
    if (isNwjsDesktopClient()) return false;
    const navStandalone = typeof window !== 'undefined' && window.navigator && window.navigator.standalone === true;
    const mediaStandalone = typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
    return navStandalone || mediaStandalone;
}

window.exportNativePDF = function() {
    if (typeof DialogSystem !== 'undefined') {
        const appleTouch = isAppleTouchDevice();
        const standalonePwa = appleTouch && isStandalonePWA();

        let savedMode = 'standard';
        let savedQuality = 'print';
        try {
            const m = localStorage.getItem('op_pdf_export_mode');
            if (m === 'vector' || m === 'standard') savedMode = m;
            const q = localStorage.getItem('op_pdf_export_quality');
            if (q === 'email' || q === 'print') savedQuality = q;
        } catch (_) {}

        let tipHtml = `
            <div class="op-pdf-tip">
                <i class="fas fa-info-circle op-pdf-tip-icon"></i>
                <div>In the print dialog that opens, choose <b>"Save as PDF"</b> as your destination (avoid <b>"Microsoft Print to PDF"</b> on Windows, which flattens clickable hyperlinks).</div>
            </div>
        `;
        let actionLabel = 'Open Print Dialog';

        if (standalonePwa) {
            tipHtml = `
                <div class="op-pdf-warn">
                    <b>iPadOS / iOS Web App Notice:</b> iPadOS disables printing and PDF export when launched with <b>"Open as Web App"</b> enabled. To save a PDF, open <b>openpublisher.app</b> directly in standard Safari (or re-add the Home Screen shortcut with <b>"Open as Web App"</b> switched <b>OFF</b>).
                </div>
            `;
            actionLabel = 'Try Print Dialog Anyway';
        } else if (appleTouch) {
            tipHtml = `
                <div class="op-pdf-tip">
                    <i class="fas fa-info-circle op-pdf-tip-icon"></i>
                    <div>When the Print Preview opens, tap the <b>Share</b> icon at the top (or pinch outward with two fingers on the preview page) and choose <b>"Save to Files"</b> to save the PDF to any folder.</div>
                </div>
            `;
        }

        const isVector = (savedMode === 'vector');
        const isEmail = (savedQuality === 'email');

        const paperAssistActive = !!(window.PaperStockProofing && typeof window.PaperStockProofing.isPrintAssistActive === 'function' && window.PaperStockProofing.isPrintAssistActive());
        let paperAssistHtml = '';
        if (paperAssistActive) {
            const stockInfo = window.PaperStockProofing.getActivePresetInfo();
            const modeLabel = window.PaperStockProofing.getAssistModeLabel();
            const tr = (s) => (window.OPI18n && typeof window.OPI18n.t === 'function') ? window.OPI18n.t(s) : s;
            const summaryLine = tr('Colored Paper Print Assist is active ({0} - {1}).')
                .replace('{0}', stockInfo.label)
                .replace('{1}', modeLabel);
            paperAssistHtml = `
                <div class="op-pdf-tip" style="margin-top:8px; border-left:3px solid var(--ui-theme-color, #007670);">
                    <i class="fas fa-swatchbook op-pdf-tip-icon"></i>
                    <div>
                        <div style="font-weight:700; margin-bottom:4px;">${summaryLine}</div>
                        <label style="display:inline-flex; align-items:center; gap:6px; cursor:pointer; font-size:12px;">
                            <input type="checkbox" id="op-pdf-keep-paper-assist" checked style="accent-color:var(--ui-theme-color, #007670); margin:0;">
                            <span>${tr('Keep Colored Paper Print Assist active for this export')}</span>
                        </label>
                        <div style="font-size:11.5px; opacity:0.85; margin-top:3px;">${tr('Pixel-level Print Assist applies in Standard Print PDF mode.')}</div>
                    </div>
                </div>
            `;
        }

        const msg = `
            <style>
                .op-pdf-modal-wrap {
                    text-align: left;
                    font-size: 13.5px;
                    max-width: 520px;
                    margin: 0 auto;
                }
                html[dir="rtl"] .op-pdf-modal-wrap {
                    text-align: right;
                }
                .op-pdf-section-title {
                    font-size: 12px;
                    font-weight: 700;
                    text-transform: uppercase;
                    letter-spacing: 0.04em;
                    color: var(--ui-theme-color, #007670);
                    margin: 0 0 8px 0;
                    display: flex;
                    align-items: center;
                    gap: 6px;
                }
                .op-pdf-option-card {
                    display: flex;
                    align-items: flex-start;
                    gap: 11px;
                    padding: 11px 12px;
                    border: 1.5px solid var(--ui-border, #d8dee4);
                    border-radius: 8px;
                    margin-bottom: 8px;
                    cursor: pointer;
                    background: var(--ui-panel-bg, #ffffff);
                    transition: border-color 0.16s ease, background-color 0.16s ease;
                }
                .op-pdf-option-card:hover {
                    border-color: var(--ui-theme-color, #007670);
                }
                .op-pdf-option-card:has(input:checked) {
                    border-color: var(--ui-theme-color, #007670);
                    background: rgba(0, 118, 112, 0.08);
                }
                body.dark-mode .op-pdf-option-card {
                    background: #1f2937;
                    border-color: #374151;
                }
                body.dark-mode .op-pdf-option-card:has(input:checked) {
                    background: rgba(0, 168, 158, 0.16);
                    border-color: var(--ui-theme-color, #14b8a6);
                }
                .op-pdf-option-card input[type="radio"] {
                    margin-top: 3px;
                    accent-color: var(--ui-theme-color, #007670);
                    flex-shrink: 0;
                    cursor: pointer;
                }
                .op-pdf-opt-title {
                    display: block;
                    font-weight: 700;
                    font-size: 13.5px;
                    color: var(--ui-text, #111827);
                    margin-bottom: 2px;
                }
                .op-pdf-opt-desc {
                    display: block;
                    font-size: 12px;
                    line-height: 1.4;
                    color: var(--ui-text-muted, #4b5563);
                }
                body.dark-mode .op-pdf-opt-title {
                    color: #f3f4f6;
                }
                body.dark-mode .op-pdf-opt-desc {
                    color: #cbd5e1;
                }
                .op-pdf-quality-wrap {
                    margin-top: 12px;
                    padding-top: 10px;
                    border-top: 1px solid var(--ui-border, #e5e7eb);
                    transition: opacity 0.16s ease;
                }
                body.dark-mode .op-pdf-quality-wrap {
                    border-top-color: #374151;
                }
                .op-pdf-quality-wrap.is-hidden {
                    display: none;
                }
                .op-pdf-quality-grid {
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 8px;
                }
                @media (max-width: 460px) {
                    .op-pdf-quality-grid {
                        grid-template-columns: 1fr;
                    }
                }
                .op-pdf-quality-grid .op-pdf-option-card {
                    margin-bottom: 0;
                    padding: 9px 10px;
                }
                .op-pdf-tip {
                    display: flex;
                    align-items: flex-start;
                    gap: 9px;
                    margin-top: 12px;
                    padding: 10px 12px;
                    border-radius: 7px;
                    background: var(--ui-panel-bg, #f3f6f8);
                    border: 1px solid var(--ui-border, #dce3e8);
                    font-size: 12.5px;
                    line-height: 1.45;
                    color: var(--ui-text, #334155);
                }
                body.dark-mode .op-pdf-tip {
                    background: #1e293b;
                    border-color: #334155;
                    color: #e2e8f0;
                }
                .op-pdf-tip-icon {
                    color: var(--ui-theme-color, #007670);
                    margin-top: 2px;
                    flex-shrink: 0;
                }
                .op-pdf-warn {
                    margin-top: 12px;
                    padding: 10px 12px;
                    background: #fffbeb;
                    border: 1px solid #f59e0b;
                    color: #78350f;
                    border-radius: 7px;
                    font-size: 12.5px;
                    line-height: 1.45;
                }
                body.dark-mode .op-pdf-warn {
                    background: #451a03;
                    border-color: #b45309;
                    color: #fef3c7;
                }
                .op-pdf-footer {
                    display: flex;
                    justify-content: flex-end;
                    gap: 10px;
                    margin-top: 16px;
                }
                .op-pdf-btn-cancel {
                    padding: 8px 16px;
                    border-radius: 6px;
                    font-weight: 600;
                    cursor: pointer;
                    background: transparent;
                    color: var(--ui-text, #333);
                    border: 1px solid var(--ui-border, #cbd5e1);
                }
                body.dark-mode .op-pdf-btn-cancel {
                    color: #e5e7eb;
                    border-color: #4b5563;
                }
                .op-pdf-btn-primary {
                    border: none;
                    padding: 8px 18px;
                    border-radius: 6px;
                    font-weight: 600;
                    cursor: pointer;
                }
                #custom-dialog-box:has(.op-pdf-modal-wrap) {
                    width: 540px !important;
                    max-width: 94vw !important;
                }
            </style>
            <div class="op-pdf-modal-wrap">
                <div class="op-pdf-section-title"><i class="fas fa-file-pdf"></i> <span>PDF Format</span></div>
                <label class="op-pdf-option-card">
                    <input type="radio" name="op-pdf-mode" value="standard" ${!isVector ? 'checked' : ''}>
                    <div>
                        <span class="op-pdf-opt-title">Standard Print PDF (384 DPI Flattened)</span>
                        <span class="op-pdf-opt-desc">Pixel-exact flattened layout ideal for commercial printing, Booklets, and complex visual effects.</span>
                    </div>
                </label>
                <label class="op-pdf-option-card">
                    <input type="radio" name="op-pdf-mode" value="vector" ${isVector ? 'checked' : ''}>
                    <div>
                        <span class="op-pdf-opt-title">Vector Text &amp; Links PDF (Beta)</span>
                        <span class="op-pdf-opt-desc">Selectable, searchable text and clickable hyperlinks with crisp vector typography across all 20 languages.</span>
                    </div>
                </label>

                <div id="op-pdf-quality-section" class="op-pdf-quality-wrap ${!isVector ? 'is-hidden' : ''}">
                    <div class="op-pdf-section-title"><i class="fas fa-sliders-h"></i> <span>Image &amp; Graphics Quality</span></div>
                    <div class="op-pdf-quality-grid">
                        <label class="op-pdf-option-card">
                            <input type="radio" name="op-pdf-quality" value="print" ${!isEmail ? 'checked' : ''}>
                            <div>
                                <span class="op-pdf-opt-title">Print Quality (384 DPI)</span>
                                <span class="op-pdf-opt-desc">Maximum sharpness for printing and archiving.</span>
                            </div>
                        </label>
                        <label class="op-pdf-option-card">
                            <input type="radio" name="op-pdf-quality" value="email" ${isEmail ? 'checked' : ''}>
                            <div>
                                <span class="op-pdf-opt-title">Email-Friendly (150 DPI)</span>
                                <span class="op-pdf-opt-desc">Smaller file size for email and web sharing while keeping vector text razor-sharp.</span>
                            </div>
                        </label>
                    </div>
                </div>

                ${tipHtml}
                ${paperAssistHtml}

                <div class="op-pdf-footer">
                    <button id="btn-cancel-pdf" class="op-pdf-btn-cancel" type="button">Cancel</button>
                    <button id="btn-proceed-pdf" class="btn-primary op-pdf-btn-primary" type="button">${actionLabel}</button>
                </div>
            </div>
        `;
        DialogSystem.show('Export PDF', msg, null, true);

        setTimeout(() => {
            if (document.getElementById('custom-dialog-confirm')) document.getElementById('custom-dialog-confirm').style.display = 'none';
            if (document.getElementById('custom-dialog-cancel')) document.getElementById('custom-dialog-cancel').style.display = 'none';

            const qualitySection = document.getElementById('op-pdf-quality-section');
            const modeRadios = Array.from(document.querySelectorAll('input[name="op-pdf-mode"]'));
            const qualityRadios = Array.from(document.querySelectorAll('input[name="op-pdf-quality"]'));

            const syncQualityVisibility = () => {
                const selectedMode = (modeRadios.find((r) => r.checked) || {}).value || 'standard';
                if (qualitySection) {
                    qualitySection.classList.toggle('is-hidden', selectedMode !== 'vector');
                }
            };
            modeRadios.forEach((radio) => radio.addEventListener('change', syncQualityVisibility));
            syncQualityVisibility();

            const cancelBtn = document.getElementById('btn-cancel-pdf');
            if (cancelBtn) {
                cancelBtn.onclick = () => DialogSystem.close();
            }

            const proceedBtn = document.getElementById('btn-proceed-pdf');
            if (proceedBtn) {
                proceedBtn.onclick = () => {
                    const selectedMode = (modeRadios.find((r) => r.checked) || {}).value || 'standard';
                    const selectedQuality = (qualityRadios.find((r) => r.checked) || {}).value || 'print';
                    try {
                        localStorage.setItem('op_pdf_export_mode', selectedMode);
                        localStorage.setItem('op_pdf_export_quality', selectedQuality);
                    } catch (_) {}

                    const keepAssistCb = document.getElementById('op-pdf-keep-paper-assist');
                    const skipAssistForRun = !!(keepAssistCb && !keepAssistCb.checked);
                    if (skipAssistForRun && window.PaperStockProofing && typeof window.PaperStockProofing.setTemporaryExportOverride === 'function') {
                        window.PaperStockProofing.setTemporaryExportOverride(true);
                    }

                    DialogSystem.close();
                    setTimeout(() => {
                        const clearAssistOverride = () => {
                            if (skipAssistForRun && window.PaperStockProofing && typeof window.PaperStockProofing.setTemporaryExportOverride === 'function') {
                                window.PaperStockProofing.setTemporaryExportOverride(false);
                            }
                        };
                        if (selectedMode === 'vector' && typeof window.exportVectorPDF === 'function') {
                            Promise.resolve(window.exportVectorPDF({ quality: selectedQuality })).finally(clearAssistOverride);
                        } else if (typeof printFullDocument === 'function') {
                            Promise.resolve(printFullDocument()).finally(clearAssistOverride);
                        } else {
                            clearAssistOverride();
                        }
                    }, 300);
                };
            }
        }, 10);
    } else {
        if (typeof printFullDocument === 'function') printFullDocument();
    }
};

window.exportXPS = function() {
    if(typeof DialogSystem !== 'undefined') {
        const msg = `
            <div style="text-align: center; font-size: 14px; margin-bottom: 10px;">
                <p>To save this document as an XPS file, you can use the built-in Windows XPS Document Writer.</p>
                <br>
                <p>In the print dialog that opens, simply change your <b>Destination</b> or <b>Printer</b> to <b>"Microsoft XPS Document Writer"</b>.</p>
            </div>
            <div style="text-align: center; margin-top: 20px;">
                <button id="btn-proceed-xps" class="btn-primary" style="border:none; padding:8px 18px; border-radius:6px; font-weight:600; cursor:pointer;">Open Print Dialog</button>
            </div>
        `;
        DialogSystem.show('Export as XPS', msg, null, true);
        
        setTimeout(() => {
            if(document.getElementById('custom-dialog-confirm')) document.getElementById('custom-dialog-confirm').style.display = 'none';
            if(document.getElementById('custom-dialog-cancel')) document.getElementById('custom-dialog-cancel').style.display = 'none';
            
            document.getElementById('btn-proceed-xps').onclick = () => {
                DialogSystem.close();
                setTimeout(() => {
                    if (typeof printFullDocument === 'function') printFullDocument();
                }, 300);
            };
        }, 10);
    } else {
        if (typeof printFullDocument === 'function') printFullDocument();
    }
};


// --- MIGRATED IMAGE EXPORT LOGIC ---
window.exportImageResolutionSetting = 96;
window.exportAsImage = async function(dpi) {
    window.emitIPCExportEvent('OP_EXPORT_START');
    if (typeof DialogSystem !== 'undefined') {
        DialogSystem.alert('Exporting...', 'Generating image of current page...');
        setTimeout(() => {
            const confirmBtn = document.getElementById('custom-dialog-confirm');
            if (confirmBtn && confirmBtn.parentElement) {
                confirmBtn.parentElement.style.display = 'none';
            }
        }, 10);
    }

    try {
        if(typeof deselect === 'function') deselect();
        await new Promise(r => setTimeout(r, 100));

        const paper = document.getElementById('paper');
        if (!paper) throw new Error("Could not find current page.");

        const scale = dpi === 300 ? 3.125 : 1;

        const canvas = await window.capturePageAsCanvasWithFilters(paper, scale);
        
        const docTitle = (document.getElementById('doc-title').innerText || 'Publication').replace(/[^a-zA-Z0-9 -]/g, '');
        
        const a = document.createElement('a');
        a.href = canvas.toDataURL('image/jpeg', 0.95);
        a.download = `${docTitle}_Page_${state.currentPageIndex + 1}.jpg`;
        a.click();

        window.emitIPCExportEvent('OP_EXPORT_COMPLETE');
        if (typeof DialogSystem !== 'undefined') DialogSystem.close();

    } catch(err) {
        window.emitIPCExportEvent('OP_EXPORT_COMPLETE');
        if (typeof DialogSystem !== 'undefined') {
            DialogSystem.close();
            setTimeout(() => DialogSystem.alert('Error', 'Failed to generate image: ' + err), 300);
        }

        setTimeout(() => {
            const input = document.getElementById('doc-protect-pw');
            if (input) input.focus();
        }, 100);
    }
}
