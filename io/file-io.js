window.saveDocument = function() {
    state.pages[state.currentPageIndex] = serializeCurrentPage();
    const firstPage = state.pages[0] || {};
    const curDpi = state.dpi || (firstPage && firstPage.dpi) || 96;
    state.dpi = curDpi;
    const detectedFormat = (typeof state !== 'undefined' && state.format)
        || (firstPage && firstPage.format)
        || (window.UnitConversionService ? window.UnitConversionService.detectFormat(parseFloat(firstPage.width || paper.style.width || 794), parseFloat(firstPage.height || paper.style.height || 1123), curDpi) : 'A4');
    state.format = detectedFormat;

    // Ensure all pages have explicit orientation, dpi, and format set
    state.pages.forEach(p => {
        if (!p.orientation) {
            p.orientation = parseFloat(p.width) >= parseFloat(p.height) ? 'landscape' : 'portrait';
        }
        if (!p.dpi) {
            p.dpi = curDpi;
        }
        if (!p.format) {
            p.format = detectedFormat;
        }
    });
    const docOrientation = firstPage.orientation || (parseFloat(firstPage.width) >= parseFloat(firstPage.height) ? 'landscape' : 'portrait');
    const docData = {
        title: document.getElementById('doc-title').innerText,
        orientation: docOrientation,
        format: detectedFormat,
        dpi: curDpi,
        unit: state.unit || 'cm',
        rulerUnit: state.rulerUnit || 'cm',
        rulerUnitExplicit: !!state._userExplicitRulerUnit,
        pages: state.pages,
        hasMasterPage: state.hasMasterPage || false,
        headersVisible: state.headersVisible || false,
        showHeaderFooterOnFirstPage: state.showHeaderFooterOnFirstPage !== false,
        pageNumberFormat: state.pageNumberFormat || 'page-n-of-total',
        fontScheme: state.fontScheme ? JSON.parse(JSON.stringify(state.fontScheme)) : null,
        isSpreadMode: state.isSpreadMode || false,
        coverPageAlone: state.coverPageAlone !== false,
        spreadModelVersion: 2,
        rulerOriginX: state.rulerOriginX || 0,
        rulerOriginY: state.rulerOriginY || 0,
        margins: state.margins || {top: 48, right: 48, bottom: 48, left: 48},
        colorModel: document.getElementById('paper').classList.contains('cmyk-mode') ? 'CMYK' : 'RGB'
    };

    if (state.watermark) {
        docData.watermark = JSON.parse(JSON.stringify(state.watermark));
    }

    if (window.VariableFontsEngine && typeof window.VariableFontsEngine.getExportFontDataForOpub === 'function') {
        const vfExport = window.VariableFontsEngine.getExportFontDataForOpub();
        if (vfExport) docData.variableFonts = vfExport;
    }
    
    const paperEl = document.getElementById('paper');
    if (paperEl && paperEl.getAttribute('data-theme-saved') === 'true') {
        docData.themeSettings = {
            saved: true,
            id: paperEl.getAttribute('data-theme-id') || '',
            name: paperEl.getAttribute('data-theme-name') || '',
            type: paperEl.getAttribute('data-theme-type') || '',
            c1: paperEl.getAttribute('data-theme-c1') || '',
            c2: paperEl.getAttribute('data-theme-c2') || '',
            url: paperEl.getAttribute('data-theme-url') || '',
            sat: paperEl.getAttribute('data-theme-sat') || '100',
            bri: paperEl.getAttribute('data-theme-bri') || '100',
            con: paperEl.getAttribute('data-theme-con') || '100',
            hue: paperEl.getAttribute('data-theme-hue') || '0',
            tex: paperEl.getAttribute('data-theme-tex') || '100',
            size: paperEl.getAttribute('data-theme-size') || '100'
        };
    }
    
    const packedDocData = (window.OPImagePool && typeof window.OPImagePool.packOpubAssets === 'function')
        ? window.OPImagePool.packOpubAssets(docData)
        : docData;

    if (window.DashboardSystem) {
        let sizeLabel = 'Custom';
        if (typeof window.getPageSizeLabel === 'function' && state.pages.length > 0) {
            const w = parseInt(state.pages[0].width);
            const h = parseInt(state.pages[0].height);
            sizeLabel = window.getPageSizeLabel(w, h);
        }
        try {
            DashboardSystem.addToRecent(packedDocData.title + '.opub', packedDocData, '', sizeLabel);
        } catch(e) {}
    }

    const blob = new Blob([JSON.stringify(packedDocData)], {type: 'application/json'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = packedDocData.title + '.opub'; 
    a.click();
}

window.saveDocumentAs = function() {
    const currentTitle = document.getElementById('doc-title').innerText || 'Untitled Document';
    const html = `
        <div style="margin-bottom:15px; font-size:14px; color:#555;">
            Enter a new name for your document.
        </div>
        <input type="text" id="save-as-filename" class="op-input-field" value="${currentTitle}" style="width:100%; padding:8px; border:1px solid #ccc; border-radius:4px; font-family:inherit;" />
    `;
    DialogSystem.show('Save As', html, () => {
        const input = document.getElementById('save-as-filename');
        if (input && input.value.trim() !== '') {
            document.getElementById('doc-title').innerText = input.value.trim();
            if (typeof window.saveDocument === 'function') {
                window.saveDocument(false, true);
            } else {
                saveDocument();
            }
        }
    }, false, 'Save As');
};

function openDocument() { document.getElementById('file-open').click(); }

window.printFullDocument = async function(isBooklet = false) {
    if (!isBooklet && !window._isMultiUpPrinting && typeof serializeCurrentPage === 'function') {
        state.pages[state.currentPageIndex] = serializeCurrentPage();
    }

    // Smart pre-flight detection for business-card sized documents
    if (!isBooklet && !window._isMultiUpPrinting && state.pages && state.pages.length > 0) {
        const firstPage = state.pages[0];
        if (typeof window.isCardSizedPage === 'function' && window.isCardSizedPage(firstPage) && typeof window.showCardSheetPromptModal === 'function') {
            window.showCardSheetPromptModal();
            return;
        }
    }

    return window.printFullDocumentDirect(isBooklet || window._isMultiUpPrinting);
};

function sanitizeImageContentCssForPrint(cssText, stripTransform) {
    let cleaned = String(cssText || '');
    cleaned = cleaned.replace(/(?:^|;)\s*filter\s*:[^;]*/gi, '');
    cleaned = cleaned.replace(/(?:^|;)\s*(?:-webkit-)?clip-path\s*:[^;]*/gi, '');
    if (stripTransform) {
        cleaned = cleaned.replace(/(?:^|;)\s*transform\s*:[^;]*/gi, '');
    }
    return cleaned.replace(/^[\s;]+|[\s;]+$/g, '');
}

function createPrintImageContentBox(el, elDiv, img, opts) {
    const o = opts || {};
    const contentDiv = document.createElement('div');
    contentDiv.className = 'element-content';
    const cleanedCss = sanitizeImageContentCssForPrint(el && el.contentCssText, Boolean(o.hasScaleTransform));
    if (cleanedCss) {
        contentDiv.style.cssText = cleanedCss;
    }
    contentDiv.style.width = '100%';
    contentDiv.style.height = '100%';
    contentDiv.style.position = 'relative';
    contentDiv.style.boxSizing = 'border-box';
    if (contentDiv.style.setProperty) {
        contentDiv.style.setProperty('-webkit-print-color-adjust', 'exact', 'important');
        contentDiv.style.setProperty('print-color-adjust', 'exact', 'important');
    }

    const fa = (el && el.filterAttributes) || {};
    const effectiveRadius =
        (el && el.imgStyle && el.imgStyle.borderRadius) ||
        (el && el.borderRadius) ||
        contentDiv.style.borderRadius ||
        fa['data-rounded-corners'] ||
        '';
    const effectiveClip = o.clipPath || (el && el.imgStyle && el.imgStyle.clipPath) || (el && el.clipPath) || '';
    const filterStr = String(o.filterStr || '');
    const hasShadow = Boolean((contentDiv.style.boxShadow && contentDiv.style.boxShadow !== 'none') || filterStr.includes('drop-shadow'));

    if (effectiveRadius && effectiveRadius !== 'none' && effectiveRadius !== '0px') {
        contentDiv.style.borderRadius = effectiveRadius;
        if (elDiv) elDiv.style.borderRadius = effectiveRadius;
        if (!effectiveClip || effectiveClip === 'none') {
            if (img) img.style.borderRadius = effectiveRadius;
            if (o.childContainer) o.childContainer.style.borderRadius = effectiveRadius;
            if (!hasShadow) {
                contentDiv.style.overflow = 'hidden';
            }
        }
    }

    if (o.childContainer) {
        contentDiv.appendChild(o.childContainer);
    } else if (img) {
        contentDiv.appendChild(img);
    }
    if (o.frameDiv) {
        contentDiv.appendChild(o.frameDiv);
    }
    return contentDiv;
}

if (typeof window !== 'undefined') {
    window.sanitizeImageContentCssForPrint = sanitizeImageContentCssForPrint;
    window.createPrintImageContentBox = createPrintImageContentBox;
}

window.printFullDocumentDirect = async function(isImposed = false) {
    if (!isImposed && !window._isBookletPrinting && !window._isMultiUpPrinting && typeof serializeCurrentPage === 'function') {
        state.pages[state.currentPageIndex] = serializeCurrentPage();
    }
    // 1. Create or find our secret print container
    let printSpooler = document.getElementById('op-print-spooler');
    if (!printSpooler) {
        printSpooler = document.createElement('div');
        printSpooler.id = 'op-print-spooler';
        document.body.appendChild(printSpooler);
    }
    
    // Clear out any old print jobs
    printSpooler.innerHTML = ''; 

    // 2. Loop through every page saved in the state memory or imposed spreads
    let pagesToRender = (window._imposedSpreads && (isImposed || window._isBookletPrinting || window._isMultiUpPrinting)) 
        ? window._imposedSpreads 
        : state.pages;
    if (!isImposed && !window._isBookletPrinting && !window._isMultiUpPrinting && typeof state !== 'undefined' && state.isSpreadMode && typeof window.buildSpreadExportPages === 'function') {
        pagesToRender = window.buildSpreadExportPages(state.pages, !!state.hasMasterPage, state.coverPageAlone !== false);
    }

    pagesToRender.forEach((page, pageIndex) => {
        if (!isImposed && !window._isBookletPrinting && !window._isMultiUpPrinting && state.hasMasterPage && pagesToRender === state.pages && pagesToRender.length > 1 && pageIndex === 0) {
            return;
        }
        // Create a blank piece of paper for this page
        let pageWrapper = document.createElement('div');
        pageWrapper.className = 'op-print-page';
        pageWrapper.style.width = page.width;
        pageWrapper.style.height = page.height;
        pageWrapper.style.background = page.background || '#ffffff';
        pageWrapper.style.position = 'relative';

        // 3. Reconstruct every element on this specific page
        let elementsToRender = page.elements || [];
        if (!isImposed && !window._isBookletPrinting && !window._isMultiUpPrinting && state.hasMasterPage && pagesToRender === state.pages && pageIndex > 0 && state.pages[0] && state.pages[0].elements && !page.ignoreMasterPage) {
             elementsToRender = state.pages[0].elements.concat(elementsToRender);
        }
        
        // Strip out the master theme wrapper if this page requested a blank background
        if (page.ignoreBackground) {
            elementsToRender = elementsToRender.filter(el => !(el.innerHTML && (el.innerHTML.includes('op-theme-container') || el.innerHTML.includes('op-theme-bg'))));
        }

        elementsToRender.forEach(el => {
            let elDiv = document.createElement('div');
            elDiv.className = 'pub-element';
            if (el.id) elDiv.id = el.id;
            if (el.type) elDiv.setAttribute('data-type', el.type);
            if (el.filterAttributes) {
                for (const [attrName, attrVal] of Object.entries(el.filterAttributes)) {
                    elDiv.setAttribute(attrName, attrVal);
                }
            }
            elDiv.style.position = 'absolute';
            elDiv.style.left = el.left;
            elDiv.style.top = el.top;
            elDiv.style.width = el.width;
            elDiv.style.height = el.height;
            elDiv.style.zIndex = el.zIndex;
            elDiv.style.transform = el.transform || 'none';
            elDiv.style.overflow = 'visible';
            
            // If it's a background image layer, rebuild the image
            if (el.imgSrc) {
                 let img = document.createElement('img');
                 img.crossOrigin = 'anonymous';
                 img.setAttribute('crossorigin', 'anonymous');
                 img.src = el.imgSrc;
                 if (el.altText) img.alt = el.altText;
                 // Apply the exact styles (like opacity) from the state
                 if (el.imgStyle) {
                     Object.assign(img.style, el.imgStyle);
                 }
                 img.style.display = 'block';
                 if (!img.style.width) img.style.width = '100%';
                 if (!img.style.height) img.style.height = '100%';
                 let fStr = (el.imgStyle && el.imgStyle.filter) ? el.imgStyle.filter : (el.filter || '');
                 if (!fStr && el.contentCssText) {
                     const m = el.contentCssText.match(/filter:\s*([^;]+)/i);
                     if (m) fStr = m[1];
                 }
                 if (!fStr && el.innerHTML) {
                     const m = el.innerHTML.match(/filter:\s*([^;"']+)/i);
                     if (m) fStr = m[1];
                 }
                 fStr = (fStr || '').replace(/\bnone\b/g, '').trim();
                 if (fStr) {
                     img.style.filter = fStr;
                     img.style.WebkitFilter = fStr;
                 }
                 const effectiveClip = (el.imgStyle && el.imgStyle.clipPath) || el.clipPath;
                 if (effectiveClip && effectiveClip !== 'none') {
                     img.style.clipPath = effectiveClip;
                     img.style.webkitClipPath = effectiveClip;
                     const rMatch = effectiveClip.match(/round\s+([0-9]+(?:\.[0-9]+)?(?:px|%))/i);
                     if (rMatch) {
                         img.style.borderRadius = rMatch[1];
                     }
                 }
                 const effectiveRadius = (el.imgStyle && el.imgStyle.borderRadius) || el.borderRadius;
                 if (effectiveRadius && effectiveRadius !== 'none') {
                     img.style.borderRadius = effectiveRadius;
                 }

                  let frameDiv = null;
                  const frameAttr = el.pictureFrame || (el.filterAttributes && el.filterAttributes['data-picture-frame']) || (el.innerHTML && el.innerHTML.includes('data-picture-frame') ? (el.innerHTML.match(/data-picture-frame="([^"]+)"/) || [])[1] : null);
                  if (frameAttr && window.PictureFrameEngine) {
                      const frameParts = frameAttr.split(':');
                      const fId = frameParts[0] || 'oak_wood';
                      const fWidth = parseInt(frameParts[1]) || 24;
                      const mId = frameParts[2] || 'none';
                      const mWidth = parseInt(frameParts[3]) || 0;
                      const fShadow = frameParts[4] === '1';
                      const numW = parseFloat(el.width) || parseFloat(elDiv.style.width) || 300;
                      const numH = parseFloat(el.height) || parseFloat(elDiv.style.height) || 200;
                      const totalInset = fWidth + (mId !== 'none' ? mWidth : 0);

                      if ((!el.imgStyle || !el.imgStyle.left || el.imgStyle.left === '0px' || el.imgStyle.left === 0) && totalInset > 0) {
                          img.style.left = totalInset + 'px';
                          img.style.top = totalInset + 'px';
                          img.style.width = Math.max(10, numW - 2 * totalInset) + 'px';
                          img.style.height = Math.max(10, numH - 2 * totalInset) + 'px';
                          img.style.position = 'absolute';
                      }

                      frameDiv = document.createElement('div');
                      frameDiv.className = 'element-picture-frame';
                      frameDiv.style.cssText = 'position: absolute; inset: 0; pointer-events: none; z-index: 10; overflow: visible; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important;';
                      frameDiv.innerHTML = window.PictureFrameEngine.generateFrameSVG(fId, numW, numH, fWidth, mId, mWidth, fShadow);
                  }
                  const contentDiv = createPrintImageContentBox(el, elDiv, img, {
                      filterStr: fStr,
                      clipPath: effectiveClip,
                      frameDiv
                  });
                  elDiv.appendChild(contentDiv);
            } else {
                 const sX = el.scaleX || '1';
                 const sY = el.scaleY || '1';
                 const css = el.contentCssText || `transform: scale(${sX}, ${sY}); width:100%; height:100%; transform-origin: center center; outline: none; border: none;`;
                 const safeCss = String(css).replace(/"/g, '&quot;');
                 const rawInner = el.clipPath && !el.innerHTML
                     ? `<div style="width:100%; height:100%; background:${el.bg}; clip-path:${el.clipPath}; -webkit-clip-path:${el.clipPath};"></div>`
                     : String(el.innerHTML || '').replace(/contenteditable="true"/g, 'contenteditable="false"');
                 elDiv.innerHTML = `<div class="element-content" style="${safeCss}; width:100%; height:100%; position:relative; box-sizing:border-box;">${rawInner}</div>`;
                 elDiv.querySelectorAll('.no-print, .op-toc-update-badge, .pb-drag-handle, #pb-float-toolbar').forEach(node => node.remove());
            }
            pageWrapper.appendChild(elDiv);
        });

        if (window.MasterHeaderFooterEngine) {
            const metrics = window.MasterHeaderFooterEngine.getDocumentPageMetrics(pageIndex);
            const hfHtml = window.MasterHeaderFooterEngine.buildExportHeaderFooterHtml(page, pageIndex, metrics.docPageNum, metrics.totalDocPages);
            if (hfHtml) {
                pageWrapper.insertAdjacentHTML('beforeend', hfHtml);
            }
            window.MasterHeaderFooterEngine.resolvePageNumberTokensInContainer(pageWrapper, metrics.docPageNum, metrics.totalDocPages);
        }

        if (typeof window.createPrintPageBorderNodes === 'function') {
            const borderNodes = window.createPrintPageBorderNodes(page, pageIndex, pagesToRender, parseFloat(page.width) || 794, parseFloat(page.height) || 1123);
            borderNodes.forEach(bn => pageWrapper.appendChild(bn));
        }

        // Add the finished page to our hidden stack
        printSpooler.appendChild(pageWrapper);
    });

    // 4. Trigger the browser's native Print Dialog!
    // Give the DOM 100 milliseconds to render the images before popping the dialog
    await new Promise(resolve => setTimeout(resolve, 100));

    if (window.OP_Desktop_API) {
        await window.OP_Desktop_API.triggerCustomPrint();
    } else {
        window.print();
    }
    
    // 5. Clean up the mess so we don't crash the browser's memory
    printSpooler.innerHTML = '';
}

window.resolveBookletSheetInches = function(sheetMode, samplePage, isLegacySpread) {
    const mode = sheetMode || 'auto-landscape';
    if (mode === 'actual-2x') return null;
    if (mode === 'letter-landscape') return { wIn: 11, hIn: 8.5, family: 'letter' };
    if (mode === 'a4-landscape') return { wIn: 11.693, hIn: 8.268, family: 'a4' };

    // Auto-Fit Landscape Sheet: detect US Letter/Legal/Half-Letter family vs ISO A4/A5 family
    const page = samplePage || (typeof state !== 'undefined' && state && state.pages && (state.hasMasterPage && state.pages.length > 1 ? state.pages[1] : state.pages[0])) || null;
    const fmtStr = String((page && page.format) || (typeof state !== 'undefined' && state && state.format) || '').toLowerCase();
    if (fmtStr && (fmtStr.includes('letter') || fmtStr.includes('legal') || fmtStr.includes('statement') || fmtStr.includes('tabloid') || fmtStr.includes('half-letter'))) {
        return { wIn: 11, hIn: 8.5, family: 'letter' };
    }
    if (fmtStr && (/\ba[0-6]\b/.test(fmtStr) || fmtStr.includes('iso'))) {
        return { wIn: 11.693, hIn: 8.268, family: 'a4' };
    }

    if (page) {
        const dpi = parseFloat(page.dpi) || (typeof state !== 'undefined' && state && parseFloat(state.dpi)) || 96;
        let pW = parseFloat(page.width) || 794;
        const pH = parseFloat(page.height) || 1123;
        if (isLegacySpread) pW = pW / 2;
        const wIn = pW / dpi;
        const hIn = pH / dpi;
        const shortIn = Math.min(wIn, hIn);
        const longIn = Math.max(wIn, hIn);
        const isUsLetter = Math.abs(shortIn - 8.5) <= 0.35 && Math.abs(longIn - 11) <= 0.35;
        const isUsHalfLetter = Math.abs(shortIn - 5.5) <= 0.35 && Math.abs(longIn - 8.5) <= 0.35;
        const isUsLegal = Math.abs(shortIn - 8.5) <= 0.35 && Math.abs(longIn - 14) <= 0.35;
        const isUsTabloid = Math.abs(shortIn - 11) <= 0.35 && Math.abs(longIn - 17) <= 0.35;
        if (isUsLetter || isUsHalfLetter || isUsLegal || isUsTabloid) {
            return { wIn: 11, hIn: 8.5, family: 'letter' };
        }
    }

    return { wIn: 11.693, hIn: 8.268, family: 'a4' };
};

function printBooklet(opts) {
    if (state.pages.length === 0) return;

    const options = (opts && typeof opts === 'object') ? opts : {};
    let savedSheetMode = 'auto-landscape';
    let savedFoldLine = false;
    try {
        savedSheetMode = localStorage.getItem('op_booklet_sheet_mode') || 'auto-landscape';
        savedFoldLine = localStorage.getItem('op_booklet_fold_line') === 'true';
    } catch (e) {}

    const sheetMode = options.sheetMode || savedSheetMode;
    const showFoldLine = (typeof options.showFoldLine === 'boolean') ? options.showFoldLine : savedFoldLine;
    const skipSpreadPrompt = Boolean(options.skipSpreadPrompt);
    
    const executeBookletPrint = () => {
        if (typeof serializeCurrentPage === 'function') {
            state.pages[state.currentPageIndex] = serializeCurrentPage();
        }
        
        // 1. Temporarily split legacy merged spreads back to single pages in memory if needed
        let singlePages = [];
        const hasLegacySpreads = state.isSpreadMode && typeof window.isLegacyMergedSpreadList === 'function' && window.isLegacyMergedSpreadList(state.pages, !!state.hasMasterPage);
        if (hasLegacySpreads) {
            state.pages.forEach((spread, spreadIndex) => {
                if (state.hasMasterPage && spreadIndex === 0) return;
                const singleW = parseInt(spread.width) / 2;
                const leftMeta = spread._spreadLeftPageMeta || {};
                const rightMeta = spread._spreadRightPageMeta;
                const masterBorder = (state.hasMasterPage && state.pages[0] && state.pages[0].borderStyle && state.pages[0].borderStyle !== 'none')
                    ? state.pages[0].borderStyle
                    : 'none';
                const leftIgnoreMaster = !!(leftMeta.ignoreMasterPage !== undefined ? leftMeta.ignoreMasterPage : spread.ignoreMasterPage);
                const rightIgnoreMaster = !!(rightMeta && rightMeta.ignoreMasterPage !== undefined ? rightMeta.ignoreMasterPage : spread.ignoreMasterPage);
                const rawLeftBorder = leftMeta.borderStyle || spread.borderStyle || 'none';
                const rawRightBorder = (rightMeta && rightMeta.borderStyle) || spread.borderStyle || 'none';
                let leftPage = {
                    width: singleW + 'px',
                    height: spread.height,
                    dpi: spread.dpi || state.dpi || 96,
                    format: leftMeta.format || spread.format || state.format || '',
                    background: leftMeta.background || spread.background,
                    themeSettings: leftMeta.themeSettings || spread.themeSettings || null,
                    ignoreBackground: !!(leftMeta.ignoreBackground !== undefined ? leftMeta.ignoreBackground : spread.ignoreBackground),
                    header: leftMeta.header || spread.header || '',
                    footer: leftMeta.footer || spread.footer || '',
                    ignoreMasterPage: leftIgnoreMaster,
                    borderStyle: (rawLeftBorder === 'none' && !leftIgnoreMaster && masterBorder !== 'none') ? masterBorder : rawLeftBorder,
                    borderWrapperHtml: leftMeta.borderWrapperHtml || '',
                    elements: []
                };
                let rightPage = {
                    width: singleW + 'px',
                    height: spread.height,
                    dpi: spread.dpi || state.dpi || 96,
                    format: (rightMeta && rightMeta.format) || spread.format || state.format || '',
                    background: (rightMeta && rightMeta.background) || spread.background,
                    themeSettings: (rightMeta && rightMeta.themeSettings) || spread.themeSettings || null,
                    ignoreBackground: !!(rightMeta && rightMeta.ignoreBackground !== undefined ? rightMeta.ignoreBackground : spread.ignoreBackground),
                    header: (rightMeta && rightMeta.header) || spread.header || '',
                    footer: (rightMeta && rightMeta.footer) || spread.footer || '',
                    ignoreMasterPage: rightIgnoreMaster,
                    borderStyle: (rawRightBorder === 'none' && !rightIgnoreMaster && masterBorder !== 'none') ? masterBorder : rawRightBorder,
                    borderWrapperHtml: (rightMeta && rightMeta.borderWrapperHtml) || '',
                    elements: []
                };
                
                let spreadElements = spread.elements || [];
                if (state.hasMasterPage && spreadIndex > 0 && state.pages[0] && state.pages[0].elements && !spread.ignoreMasterPage) {
                    spreadElements = state.pages[0].elements.concat(spreadElements);
                }
                
                // Strip out the master theme wrapper if this page requested a blank background
                if (spread.ignoreBackground) {
                    spreadElements = spreadElements.filter(el => !(el.innerHTML && (el.innerHTML.includes('op-theme-container') || el.innerHTML.includes('op-theme-bg'))));
                }
                
                spreadElements.forEach(el => {
                    if (el.innerHTML && el.innerHTML.includes('spread-fold-line')) return;
                    let elLeft = parseFloat(el.left);
                    if (elLeft < singleW) {
                        leftPage.elements.push(JSON.parse(JSON.stringify(el)));
                    } else {
                        let newEl = JSON.parse(JSON.stringify(el));
                        newEl.left = (elLeft - singleW) + 'px';
                        rightPage.elements.push(newEl);
                    }
                });
                singlePages.push(leftPage);
                if (spread._spreadRightPageMeta !== null || rightPage.elements.length > 0) {
                    singlePages.push(rightPage);
                }
            });
        } else {
            singlePages = JSON.parse(JSON.stringify(state.pages));
            if (state.hasMasterPage && state.pages[0]) {
                const masterBorder = (state.pages[0].borderStyle && state.pages[0].borderStyle !== 'none') ? state.pages[0].borderStyle : 'none';
                for (let i = 1; i < singlePages.length; i++) {
                    if (!singlePages[i].ignoreMasterPage) {
                        if (state.pages[0].elements) {
                            singlePages[i].elements = state.pages[0].elements.concat(singlePages[i].elements || []);
                        }
                        if ((!singlePages[i].borderStyle || singlePages[i].borderStyle === 'none') && masterBorder !== 'none') {
                            singlePages[i].borderStyle = masterBorder;
                        }
                        if (!singlePages[i].borderWrapperHtml && state.pages[0].borderWrapperHtml) {
                            singlePages[i].borderWrapperHtml = state.pages[0].borderWrapperHtml;
                        }
                    }
                    if (singlePages[i].ignoreBackground) {
                        singlePages[i].elements = singlePages[i].elements.filter(el => !(el.innerHTML && (el.innerHTML.includes('op-theme-container') || el.innerHTML.includes('op-theme-bg'))));
                    }
                }
            }
            if (state.hasMasterPage && singlePages.length > 1) {
                singlePages.shift();
            }
        }
        
        if (singlePages.length === 0) return;

        const baseDpi = parseFloat(singlePages[0].dpi) || (typeof state !== 'undefined' && parseFloat(state.dpi)) || 96;
        const baseFormat = singlePages[0].format || (typeof state !== 'undefined' && state.format) || '';
        const targetSheetInches = window.resolveBookletSheetInches(sheetMode, singlePages[0], false);

        const totalDocPages = Math.max(1, singlePages.length);
        singlePages.forEach((p, idx) => {
            p.docPageNum = idx + 1;
            p.isBlankPad = false;
            if (!p.dpi) p.dpi = baseDpi;
        });

        // 2. Pad to multiple of 4 (in print memory only; never mutates state.pages)
        while (singlePages.length % 4 !== 0) {
            singlePages.push({
                width: singlePages[0].width,
                height: singlePages[0].height,
                dpi: baseDpi,
                format: baseFormat,
                background: '#ffffff',
                elements: [],
                isBlankPad: true,
                ignoreMasterPage: true,
                ignoreBackground: true,
                docPageNum: null
            });
        }
        
        // 3. Saddle-Stitch Imposition
        let imposedSpreads = [];
        let numPages = singlePages.length;
        let singleW = parseInt(singlePages[0].width);
        
        for (let i = 0; i < numPages / 2; i++) {
            let leftIndex, rightIndex;
            if (i % 2 === 0) {
                leftIndex = numPages - 1 - i;
                rightIndex = i;
            } else {
                leftIndex = i;
                rightIndex = numPages - 1 - i;
            }
            
            let leftPage = singlePages[leftIndex];
            let rightPage = singlePages[rightIndex];
            
            let spread = {
                width: (singleW * 2) + 'px',
                height: leftPage.height,
                dpi: baseDpi,
                background: '#ffffff',
                ignoreBackground: true,
                elements: [],
                _bookletHalves: {
                    singleW,
                    totalDocPages,
                    left: {
                        docPageNum: leftPage.docPageNum,
                        isBlankPad: !!leftPage.isBlankPad,
                        ignoreMasterPage: !!(leftPage.ignoreMasterPage || leftPage.isBlankPad),
                        ignoreBackground: !!(leftPage.ignoreBackground || leftPage.isBlankPad),
                        themeSettings: (!leftPage.isBlankPad && !leftPage.ignoreBackground && leftPage.themeSettings && leftPage.themeSettings.saved) ? leftPage.themeSettings : null,
                        header: leftPage.header || '',
                        footer: leftPage.footer || '',
                        borderStyle: (!leftPage.isBlankPad && leftPage.borderStyle) ? leftPage.borderStyle : 'none',
                        borderWrapperHtml: (!leftPage.isBlankPad && leftPage.borderWrapperHtml) ? leftPage.borderWrapperHtml : ''
                    },
                    right: {
                        docPageNum: rightPage.docPageNum,
                        isBlankPad: !!rightPage.isBlankPad,
                        ignoreMasterPage: !!(rightPage.ignoreMasterPage || rightPage.isBlankPad),
                        ignoreBackground: !!(rightPage.ignoreBackground || rightPage.isBlankPad),
                        themeSettings: (!rightPage.isBlankPad && !rightPage.ignoreBackground && rightPage.themeSettings && rightPage.themeSettings.saved) ? rightPage.themeSettings : null,
                        header: rightPage.header || '',
                        footer: rightPage.footer || '',
                        borderStyle: (!rightPage.isBlankPad && rightPage.borderStyle) ? rightPage.borderStyle : 'none',
                        borderWrapperHtml: (!rightPage.isBlankPad && rightPage.borderWrapperHtml) ? rightPage.borderWrapperHtml : ''
                    }
                }
            };

            if (targetSheetInches) {
                spread._targetSheetInches = { wIn: targetSheetInches.wIn, hIn: targetSheetInches.hIn };
            }

            const leftBg = leftPage.isBlankPad ? '#ffffff' : (leftPage.background || '#ffffff');
            if (leftBg && leftBg !== 'transparent') {
                spread.elements.push({
                    left: '0px',
                    top: '0px',
                    width: singleW + 'px',
                    height: spread.height,
                    zIndex: -9999,
                    innerHTML: `<div style="width:100%; height:100%; background: ${leftBg};"></div>`
                });
            }

            const rightBg = rightPage.isBlankPad ? '#ffffff' : (rightPage.background || '#ffffff');
            if (rightBg && rightBg !== 'transparent') {
                spread.elements.push({
                    left: singleW + 'px',
                    top: '0px',
                    width: singleW + 'px',
                    height: spread.height,
                    zIndex: -9999,
                    innerHTML: `<div style="width:100%; height:100%; background: ${rightBg};"></div>`
                });
            }
            
            (leftPage.elements || []).forEach(el => {
                if (el.innerHTML && el.innerHTML.includes('spread-fold-line')) return;
                spread.elements.push(JSON.parse(JSON.stringify(el)));
            });
            (rightPage.elements || []).forEach(el => {
                if (el.innerHTML && el.innerHTML.includes('spread-fold-line')) return;
                let newEl = JSON.parse(JSON.stringify(el));
                newEl.left = (parseFloat(newEl.left) + singleW) + 'px';
                spread.elements.push(newEl);
            });
            
            // Optional center fold guide line (off by default for clean finished booklets)
            if (showFoldLine) {
                spread.elements.push({
                    left: singleW + 'px',
                    top: '0px',
                    width: '1px',
                    height: spread.height,
                    zIndex: 9999,
                    innerHTML: "<div style='width:1px; height:100%; border-left: 1px dashed #999; pointer-events:none;' class='spread-fold-line'></div>"
                });
            }
            
            imposedSpreads.push(spread);
        }
        
        window._isBookletPrinting = true;
        window._imposedSpreads = imposedSpreads;
        printFullDocument(true); // Trigger the print hook
    };

    if (!skipSpreadPrompt && !state.isSpreadMode && typeof DialogSystem !== 'undefined') {
        const dialogHtml = `
            <div style="display: flex; align-items: center; gap: 20px; margin-bottom: 5px;">
                <div style="flex: 1;">
                    <p style="margin: 0 0 15px 0; font-size: 14px; line-height: 1.5; color: #334155; text-align: left;">
                        The Booklet print feature is designed to be used with <b>Spreads</b> enabled in the View menu. 
                    </p>
                    <p style="margin: 0 0 15px 0; font-size: 13px; line-height: 1.5; color: #64748b; text-align: left; background: #f8fafc; padding: 10px; border-radius: 6px; border: 1px solid #e2e8f0;">
                        <i class="fas fa-info-circle" style="color: #0f766e; margin-right: 5px;"></i>
                        To turn on Spreads, click the <b>View</b> tab and select <b>Spreads</b> like in the image to the right.
                    </p>
                    <p style="margin: 0; font-size: 14px; line-height: 1.5; color: #334155; text-align: left; font-weight: 500;">
                        Are you sure you want to continue printing without Spreads?
                    </p>
                </div>
                <div style="flex-shrink: 0; width: 170px;">
                    <img src="https://saw.floydcraft.co.uk/spreads.jpg" alt="Spreads Button" style="width: 100%; height: auto; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.15); border: 1px solid rgba(0,0,0,0.05); display: block;">
                </div>
            </div>
        `;
        DialogSystem.show('Spreads Recommended', dialogHtml, () => {
            executeBookletPrint();
        });
    } else {
        executeBookletPrint();
    }
}

window.printCardSheet = function() {
    if (typeof showCardSheetModal === 'function') {
        showCardSheetModal();
    }
};

async function uploadAndConvertDoc(file) {
    if (typeof DashboardSystem !== 'undefined' && DashboardSystem && typeof DashboardSystem.close === 'function') {
        try { DashboardSystem.close(); } catch (e) {}
    }

    const tr = (str, params) => (window.OPI18n && typeof window.OPI18n.t === 'function')
        ? window.OPI18n.t(str, params)
        : str;

    const fileName = String((file && file.name) || '').trim();
    const isDocxExt = /\.docx$/i.test(fileName);
    const hasDocxEngine = !!(window.OpenPubDocxImporter && typeof window.OpenPubDocxImporter.isDocxZipFile === 'function');
    const isDocxZip = (isDocxExt && hasDocxEngine)
        ? await window.OpenPubDocxImporter.isDocxZipFile(file)
        : false;
    const isOffline = (typeof navigator !== 'undefined' && navigator.onLine === false);

    const showImportProgressModal = (headingText, initialStatus) => {
        const progressHtml = `
            <div class="op-word-progress-wrap" style="text-align:center; padding: 10px 6px;">
                <p id="convert-status" style="margin: 0 0 14px 0; font-weight: 600; font-size: 13px;">${initialStatus}</p>
                <div style="width:100%; background: rgba(148, 163, 184, 0.24); border-radius: 999px; overflow: hidden; height: 10px;">
                    <div id="convert-progress" style="width:4%; height:100%; background: var(--ui-theme-color, #007670); border-radius: 999px; transition: width 0.25s ease;"></div>
                </div>
            </div>
        `;
        DialogSystem.show(headingText, progressHtml, null, true);
        const dlgBox = document.getElementById('custom-dialog-box');
        if (dlgBox) {
            dlgBox.style.width = '440px';
            dlgBox.style.maxWidth = 'calc(100vw - 24px)';
            const footer = dlgBox.querySelector('.custom-dialog-footer');
            if (footer) footer.style.display = 'none';
        }
        const newConfirm = document.getElementById('custom-dialog-confirm');
        if (newConfirm) newConfirm.style.display = 'none';
    };

    const runCloudConversion = (isImageMode) => {
        showImportProgressModal(tr('Processing Document...'), tr('Processing Document...'));

        const formData = new FormData();
        formData.append('docFile', file);

        const xhr = new XMLHttpRequest();
        const docEndpoint = window.OPENPUB_SERVER_URL
            ? `${window.OPENPUB_SERVER_URL.replace(/\/$/, '')}/api/convert-doc`
            : 'https://tank-til-wisdom-helicopter.trycloudflare.com/api/convert-doc';
        xhr.open('POST', docEndpoint, true);

        xhr.upload.onprogress = function(e) {
            if (e.lengthComputable) {
                const percentComplete = (e.loaded / e.total) * 40;
                const progressBar = document.getElementById('convert-progress');
                if (progressBar) progressBar.style.width = percentComplete + '%';

                if (percentComplete >= 40) {
                    const statusText = document.getElementById('convert-status');
                    if (statusText) statusText.innerText = tr('Generating the layout...');

                    let fakeProgress = 40;
                    clearInterval(window.convertInterval);
                    window.convertInterval = setInterval(() => {
                        if (fakeProgress < 75) {
                            fakeProgress += 1;
                            const pb = document.getElementById('convert-progress');
                            if (pb) pb.style.width = fakeProgress + '%';
                        }
                    }, 800);
                }
            }
        };

        xhr.onload = async function() {
            clearInterval(window.convertInterval);

            if (xhr.status === 200) {
                const pb = document.getElementById('convert-progress');
                if (pb) pb.style.width = '85%';
                const statusText = document.getElementById('convert-status');
                if (statusText) statusText.innerText = tr('Processing Mapping...');

                try {
                    const data = JSON.parse(xhr.responseText);

                    const binaryString = window.atob(data.pdfData);
                    const binaryLen = binaryString.length;
                    const bytes = new Uint8Array(binaryLen);
                    for (let i = 0; i < binaryLen; i++) {
                        bytes[i] = binaryString.charCodeAt(i);
                    }

                    const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
                    const opPages = [];

                    let hasImages = false;
                    const ops = pdfjsLib.OPS || { paintJpegXObject: 82, paintImageXObject: 85, paintImageMaskXObject: 83 };
                    const imageOps = [ops.paintJpegXObject, ops.paintImageXObject, ops.paintImageMaskXObject];

                    for (let i = 1; i <= pdf.numPages; i++) {
                        const page = await pdf.getPage(i);
                        const opList = await page.getOperatorList();
                        if (opList.fnArray.some(op => imageOps.includes(op))) {
                            hasImages = true;
                            break;
                        }
                    }

                    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
                        const page = await pdf.getPage(pageNum);
                        const viewport = page.getViewport({ scale: 1.0 });
                        const ratio = 96 / 72;

                        const pageWidth = Math.round(viewport.width * ratio);
                        const pageHeight = Math.round(viewport.height * ratio);

                        let elements = [];

                        if (isImageMode) {
                            const status = document.getElementById('convert-status');
                            if (status) status.innerText = tr('Rendering High-Res Image (Page {0})...', [pageNum]);

                            const viewportImg = page.getViewport({ scale: 2.5 });
                            const canvas = document.createElement('canvas');
                            const ctx = canvas.getContext('2d');
                            canvas.width = viewportImg.width;
                            canvas.height = viewportImg.height;
                            await page.render({ canvasContext: ctx, viewport: viewportImg }).promise;

                            const imgDataUrl = canvas.toDataURL('image/jpeg', 0.95);

                            elements.push({
                                left: '0px', top: '0px', width: '100%', height: '100%',
                                transform: 'none', zIndex: '1', type: 'box',
                                innerHTML: '', imgSrc: imgDataUrl, clipPath: '', bg: '', cropMode: false,
                                imgStyle: { width: '100%', height: '100%', position: 'absolute', pointerEvents: 'none' },
                                scaleX: '1', scaleY: '1'
                            });
                        } else {
                            const status = document.getElementById('convert-status');
                            if (status) status.innerText = tr('Extracting Editable Text (Page {0})...', [pageNum]);

                            const pageResult = await window.OpenPubImporter.processPdfPage(page, pageNum, {
                                isPublisher: false,
                                nativePdf: true,
                                hasImages,
                                structuredPage: (data.structuredPages && data.structuredPages[pageNum - 1]) || null
                            });
                            elements = pageResult.elements;
                        }

                        opPages.push({
                            id: Date.now() + pageNum,
                            width: `${pageWidth}px`, height: `${pageHeight}px`,
                            background: '#ffffff', elements: elements,
                            header: '', footer: '', borderStyle: 'none', thumb: ''
                        });
                    }

                    const pbDone = document.getElementById('convert-progress');
                    if (pbDone) pbDone.style.width = '100%';
                    setTimeout(() => {
                        if (typeof window.notifyDesktopNewDocument === 'function') {
                            window.notifyDesktopNewDocument(true);
                        }
                        document.getElementById('doc-title').innerText = data.title;
                        state.pages = opPages;
                        state.hasMasterPage = false;
                        state.headersVisible = false;
                        state.showHeaderFooterOnFirstPage = true;
                        state.pageNumberFormat = 'page-n-of-total';
                        state.fontScheme = null;
                        state.history = [];
                        state.historyIndex = -1;
                        state.currentPageIndex = 0;
                        renderPage(state.pages[0]);
                        resetImportedDocumentUiState();

                        updateSidebar();
                        if (typeof updateThumbnails === 'function') updateThumbnails();
                        if (typeof pushHistory === 'function') pushHistory();

                        DialogSystem.close();
                    }, 400);
                } catch (err) {
                    console.error(err);
                    DialogSystem.close();
                    DialogSystem.alert(tr('Error'), tr('Failed to assemble layout from the Word document, if you are using CodePen, switch to https://openpublisher.app for pub, doc and docx support..'));
                }
            } else {
                DialogSystem.close();
                DialogSystem.alert(tr('Error'), tr('I dont understand, I cannot process this Word file.'));
            }
        };

        xhr.onerror = function() {
            clearInterval(window.convertInterval);
            DialogSystem.close();
            DialogSystem.alert(tr('Error'), tr('Could not reach the conversion server via cloudflare.'));
        };

        xhr.send(formData);
    };

    const runNativeDocxImport = async () => {
        showImportProgressModal(tr('Importing Word Document...'), tr('Unpacking Word .docx archive...'));

        try {
            const result = await window.OpenPubDocxImporter.importDocxFile(file, (pct, msg) => {
                const pb = document.getElementById('convert-progress');
                if (pb && Number.isFinite(pct)) {
                    pb.style.width = Math.max(5, Math.min(100, Math.round(pct))) + '%';
                }
                const st = document.getElementById('convert-status');
                if (st && msg) st.innerText = msg;
            });

            if (typeof window.notifyDesktopNewDocument === 'function') {
                window.notifyDesktopNewDocument(true);
            }
            const titleEl = document.getElementById('doc-title');
            if (titleEl) titleEl.innerText = result.title;

            state.pages = result.pages;
            if (result.margins) {
                state.margins = result.margins;
                state.marginsDpi = 96;
            }
            state.hasMasterPage = false;
            state.headersVisible = !!(result.stats && result.stats.headersFooters > 0);
            state.showHeaderFooterOnFirstPage = true;
            state.pageNumberFormat = 'page-n-of-total';
            state.fontScheme = null;
            state.history = [];
            state.historyIndex = -1;
            state.currentPageIndex = 0;

            renderPage(state.pages[0]);
            resetImportedDocumentUiState();
            updateSidebar();
            if (typeof updateThumbnails === 'function') updateThumbnails();
            if (typeof pushHistory === 'function') pushHistory();

            DialogSystem.close();

            const st = result.stats || {};
            const summaryMsg = tr(
                'Imported {0} pages ({1} text boxes, {2} tables, {3} images, {4} shapes)',
                [result.pages.length, st.textBoxes || 0, st.tables || 0, st.images || 0, st.shapes || 0]
            );
            const statusMsgEl = document.getElementById('status-msg');
            if (statusMsgEl) statusMsgEl.innerText = summaryMsg;
        } catch (err) {
            console.warn('[OpenPubDocxImporter] Local .docx import failed:', err);
            DialogSystem.close();
            const fallbackBody = `
                <div style="font-size:13px; line-height:1.5;">
                    <p style="margin:0 0 10px 0;">${tr('This .docx file could not be unpacked locally (for example, it may use encryption, password protection, or non-standard XML packaging).')}</p>
                    <p style="margin:0; opacity:0.85;">${tr('Would you like to convert it using OpenPublisher Cloud Conversion (OPUB-SRV) instead?')}</p>
                </div>
            `;
            DialogSystem.show(
                tr('Local .docx Import Unavailable'),
                fallbackBody,
                () => { setTimeout(() => runCloudConversion(false), 20); },
                false,
                tr('Try Cloud Conversion')
            );
        }
    };

    const offlineDocBannerHtml = (!isDocxZip && isOffline) ? `
        <div class="op-import-offline-notice" role="status">
            <i class="fas fa-wifi-slash" style="flex-shrink:0; margin-top:2px;"></i>
            <span>${tr('Legacy .doc files require an internet connection for cloud conversion. Modern .docx, .opub, and .pdf files open 100% locally offline.')}</span>
        </div>
    ` : '';

    const nativeDocxCardHtml = isDocxZip ? `
        <label class="op-import-card">
            <div class="op-card-header">
                <input type="radio" name="importMode" id="mode-native" value="native" checked>
                <div class="op-import-icon icon-native"><i class="fas fa-bolt"></i></div>
                <span class="op-import-title">${tr('Native Editable Objects (Local / Offline)')}</span>
                <span class="op-import-badge">${tr('Recommended')}</span>
            </div>
            <span class="op-import-desc">${tr('Unpacks text, tables, images, and shapes directly into editable OpenPublisher objects right in your browser. Instant and works offline.')}</span>
        </label>
    ` : '';

    const promptHtml = `
        <style>
            .op-word-import-modal {
                font-family: 'Segoe UI', system-ui, -apple-system, Roboto, Helvetica, sans-serif;
                color: #1e293b;
                text-align: start;
                padding: 2px 0 0 0;
                width: 100%;
                box-sizing: border-box;
            }
            .op-word-import-modal .op-import-lead {
                margin: 0 0 12px 0;
                font-size: 13px;
                font-weight: 600;
                color: #334155;
            }
            .op-word-import-modal .op-import-offline-notice {
                display: flex;
                align-items: flex-start;
                gap: 9px;
                padding: 9px 11px;
                margin-bottom: 11px;
                border-radius: 8px;
                background: #fff7ed;
                border: 1px solid #fdba74;
                color: #9a3412;
                font-size: 12px;
                line-height: 1.45;
            }
            .op-word-import-modal .op-import-card {
                display: block;
                padding: 11px 12px;
                border: 1.5px solid #dbe3ec;
                border-radius: 9px;
                margin-bottom: 10px;
                cursor: pointer;
                transition: border-color 0.16s ease, background-color 0.16s ease, box-shadow 0.16s ease;
                background: #ffffff;
                width: 100%;
                box-sizing: border-box;
            }
            .op-word-import-modal .op-import-card:hover {
                border-color: #94a3b8;
                background: #f8fafc;
            }
            .op-word-import-modal .op-import-card:has(input:checked) {
                border-color: var(--ui-theme-color, #007670);
                background: rgba(0, 118, 112, 0.055);
                box-shadow: 0 0 0 1px var(--ui-theme-color, #007670);
            }
            .op-word-import-modal .op-import-card.safe-mode {
                border-color: #fde68a;
                background: #fffbeb;
            }
            .op-word-import-modal .op-import-card.safe-mode:hover {
                border-color: #f59e0b;
                background: #fef3c7;
            }
            .op-word-import-modal .op-import-card.safe-mode:has(input:checked) {
                border-color: #d97706;
                background: #fef3c7;
                box-shadow: 0 0 0 1px #d97706;
            }
            .op-word-import-modal .op-card-header {
                display: flex;
                align-items: center;
                gap: 8px;
                margin-bottom: 4px;
                flex-wrap: wrap;
            }
            .op-word-import-modal .op-import-card input[type="radio"] {
                width: 16px;
                height: 16px;
                margin: 0;
                cursor: pointer;
                accent-color: var(--ui-theme-color, #007670);
                flex-shrink: 0;
            }
            .op-word-import-modal .op-import-card.safe-mode input[type="radio"] {
                accent-color: #d97706;
            }
            .op-word-import-modal .op-import-icon {
                display: flex;
                align-items: center;
                justify-content: center;
                width: 28px;
                height: 28px;
                border-radius: 7px;
                font-size: 13px;
                flex-shrink: 0;
            }
            .op-word-import-modal .icon-native {
                background: rgba(0, 118, 112, 0.13);
                color: var(--ui-theme-dark, #005a55);
            }
            .op-word-import-modal .icon-edit {
                background: #e2e8f0;
                color: #334155;
            }
            .op-word-import-modal .icon-safe {
                background: #fef3c7;
                color: #b45309;
            }
            .op-word-import-modal .op-import-title {
                font-weight: 600;
                font-size: 13px;
                color: #0f172a;
                line-height: 1.25;
            }
            .op-word-import-modal .title-safe {
                color: #92400e;
            }
            .op-word-import-modal .op-import-badge {
                display: inline-flex;
                align-items: center;
                padding: 2px 8px;
                border-radius: 999px;
                font-size: 10.5px;
                font-weight: 700;
                letter-spacing: 0.01em;
                background: rgba(0, 118, 112, 0.13);
                color: var(--ui-theme-dark, #005a55);
                margin-inline-start: auto;
            }
            .op-word-import-modal .op-import-desc {
                font-size: 11.5px;
                color: #475569;
                line-height: 1.45;
                margin-inline-start: 24px;
                display: block;
                white-space: normal;
            }
            .op-word-import-modal .desc-safe {
                color: #92400e;
            }
            .op-word-import-modal .op-import-actions {
                display: flex;
                gap: 8px;
                margin-top: 14px;
                width: 100%;
                box-sizing: border-box;
            }
            .op-word-import-modal .op-btn {
                flex: 1;
                padding: 9px 12px;
                border-radius: 8px;
                font-weight: 600;
                font-size: 12.5px;
                cursor: pointer;
                transition: filter 0.15s ease, background-color 0.15s ease;
                border: 1px solid transparent;
                outline: none;
                text-align: center;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                gap: 6px;
            }
            .op-word-import-modal .op-btn-cancel {
                background: #f1f5f9;
                border-color: #cbd5e1;
                color: #334155;
            }
            .op-word-import-modal .op-btn-cancel:hover {
                background: #e2e8f0;
                color: #0f172a;
            }
            .op-word-import-modal .op-btn-start {
                background: var(--ui-theme-color, #007670);
                color: #ffffff;
            }
            .op-word-import-modal .op-btn-start:hover {
                background: var(--ui-theme-dark, #005a55);
            }
            body.bright-theme .op-word-import-modal .op-btn-start {
                color: #111827;
            }
            body.dark-mode .op-word-import-modal {
                color: #e2e8f0;
            }
            body.dark-mode .op-word-import-modal .op-import-lead {
                color: #cbd5e1;
            }
            body.dark-mode .op-word-import-modal .op-import-offline-notice {
                background: rgba(154, 52, 18, 0.24);
                border-color: rgba(251, 146, 60, 0.45);
                color: #fed7aa;
            }
            body.dark-mode .op-word-import-modal .op-import-card {
                background: #1e2430;
                border-color: #334155;
            }
            body.dark-mode .op-word-import-modal .op-import-card:hover {
                background: #252d3b;
                border-color: #475569;
            }
            body.dark-mode .op-word-import-modal .op-import-card:has(input:checked) {
                border-color: var(--ui-theme-color, #2dd4bf);
                background: rgba(20, 184, 166, 0.14);
                box-shadow: 0 0 0 1px var(--ui-theme-color, #2dd4bf);
            }
            body.dark-mode .op-word-import-modal .op-import-card.safe-mode {
                background: rgba(120, 53, 15, 0.22);
                border-color: rgba(217, 119, 6, 0.45);
            }
            body.dark-mode .op-word-import-modal .op-import-card.safe-mode:hover,
            body.dark-mode .op-word-import-modal .op-import-card.safe-mode:has(input:checked) {
                background: rgba(146, 64, 14, 0.32);
                border-color: #f59e0b;
            }
            body.dark-mode .op-word-import-modal .icon-native {
                background: rgba(45, 212, 191, 0.18);
                color: #5eead4;
            }
            body.dark-mode .op-word-import-modal .icon-edit {
                background: #334155;
                color: #e2e8f0;
            }
            body.dark-mode .op-word-import-modal .icon-safe {
                background: rgba(245, 158, 11, 0.22);
                color: #fbbf24;
            }
            body.dark-mode .op-word-import-modal .op-import-title {
                color: #f1f5f9;
            }
            body.dark-mode .op-word-import-modal .title-safe {
                color: #fde68a;
            }
            body.dark-mode .op-word-import-modal .op-import-badge {
                background: rgba(45, 212, 191, 0.18);
                color: #5eead4;
            }
            body.dark-mode .op-word-import-modal .op-import-desc {
                color: #94a3b8;
            }
            body.dark-mode .op-word-import-modal .desc-safe {
                color: #fcd34d;
            }
            body.dark-mode .op-word-import-modal .op-btn-cancel {
                background: #252d3b;
                border-color: #3f4a5c;
                color: #e2e8f0;
            }
            body.dark-mode .op-word-import-modal .op-btn-cancel:hover {
                background: #334155;
                color: #ffffff;
            }
        </style>

        <div class="op-word-import-modal">
            <p class="op-import-lead">${tr('Select how to process this document:')}</p>
            ${offlineDocBannerHtml}
            ${nativeDocxCardHtml}

            <label class="op-import-card">
                <div class="op-card-header">
                    <input type="radio" name="importMode" id="mode-cloud-editable" value="cloud-editable" ${!isDocxZip ? 'checked' : ''}>
                    <div class="op-import-icon icon-edit"><i class="fas fa-file-signature"></i></div>
                    <span class="op-import-title">${tr('Cloud Exact-Layout Text (OPUB-SRV)')}</span>
                </div>
                <span class="op-import-desc">${tr('Converts via the cloud server for complex Word layouts, then extracts editable text.')}</span>
            </label>

            <label class="op-import-card safe-mode">
                <div class="op-card-header">
                    <input type="radio" name="importMode" id="mode-image" value="image">
                    <div class="op-import-icon icon-safe"><i class="fas fa-file-image"></i></div>
                    <span class="op-import-title title-safe">${tr('Flattened Image Mode (OPUB-SRV)')}</span>
                </div>
                <span class="op-import-desc desc-safe">${tr('Converts each page to a high-resolution uneditable image for 100% locked visual layout.')}</span>
            </label>

            <div class="op-import-actions">
                <button type="button" id="btn-cancel-import" class="op-btn op-btn-cancel">${tr('Cancel')}</button>
                <button type="button" id="btn-start-import" class="op-btn op-btn-start">
                    <i id="btn-start-import-icon" class="fas ${isDocxZip ? 'fa-bolt' : 'fa-cloud-upload-alt'}"></i>
                    <span>${tr('Start')}</span>
                </button>
            </div>
        </div>
    `;

    DialogSystem.show(tr('Import Options'), promptHtml, null, true);

    const dlgBox = document.getElementById('custom-dialog-box');
    if (dlgBox) {
        dlgBox.style.width = '530px';
        dlgBox.style.maxWidth = 'calc(100vw - 24px)';
        const footer = dlgBox.querySelector('.custom-dialog-footer');
        if (footer) footer.style.display = 'none';
    }
    const defaultConfirm = document.getElementById('custom-dialog-confirm');
    if (defaultConfirm) defaultConfirm.style.display = 'none';

    const syncStartBtnIcon = () => {
        const iconEl = document.getElementById('btn-start-import-icon');
        const nativeRadio = document.getElementById('mode-native');
        if (iconEl) {
            iconEl.className = (nativeRadio && nativeRadio.checked)
                ? 'fas fa-bolt'
                : 'fas fa-cloud-upload-alt';
        }
    };
    document.querySelectorAll('.op-word-import-modal input[name="importMode"]').forEach(r => {
        r.addEventListener('change', syncStartBtnIcon);
    });

    const cancelBtn = document.getElementById('btn-cancel-import');
    if (cancelBtn) {
        cancelBtn.onclick = () => {
            DialogSystem.close();
        };
    }

    const startBtn = document.getElementById('btn-start-import');
    if (startBtn) {
        startBtn.onclick = () => {
            const nativeRadio = document.getElementById('mode-native');
            const imageRadio = document.getElementById('mode-image');
            if (nativeRadio && nativeRadio.checked) {
                runNativeDocxImport();
            } else {
                runCloudConversion(!!(imageRadio && imageRadio.checked));
            }
        };
    }
}

function uploadAndConvertExcel(file, fileName) {
    const isModern = fileName.endsWith('.xlsx');
    
    // --- 1. THE PRE-FLIGHT MENU ---
    const promptHtml = `
        <style>
            .op-import-modal { font-family: 'Segoe UI', sans-serif; color: #334155; width: 100%; box-sizing: border-box; }
            .op-import-modal p { margin-top: 0; font-size: 13px; margin-bottom: 12px; font-weight: 500; }
            .op-import-card { display: block; padding: 10px; border: 2px solid #e2e8f0; border-radius: 8px; margin-bottom: 10px; cursor: pointer; transition: all 0.2s ease; background: #ffffff; width: 100%; box-sizing: border-box; }
            .op-import-card:hover { border-color: #94a3b8; background: #f8fafc; }
            .op-import-card:has(input:checked) { border-color: #0ea5e9; background: #f0f9ff; }
            .op-import-card.safe-mode { border-color: #fde68a; background: #fffbeb; }
            .op-import-card.safe-mode:hover { border-color: #fcd34d; background: #fef3c7; }
            .op-import-card.safe-mode:has(input:checked) { border-color: #f59e0b; background: #fef3c7; }
            .op-card-header { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
            .op-import-card input[type="radio"] { width: 16px; height: 16px; margin: 0; cursor: pointer; accent-color: #0ea5e9; }
            .op-import-card.safe-mode input[type="radio"] { accent-color: #d97706; }
            .op-import-icon { display: flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 6px; font-size: 13px; }
            .icon-edit { background: #e0f2fe; color: #0284c7; }
            .icon-safe { background: #fef3c7; color: #d97706; }
            .op-import-title { font-weight: 600; font-size: 13px; color: #0f172a; }
            .title-safe { color: #92400e; }
            .op-import-desc { font-size: 11.5px; color: #64748b; line-height: 1.4; margin-left: 24px; display: block; white-space: normal; }
            .desc-safe { color: #92400e; }
            .op-import-actions { display: flex; gap: 8px; margin-top: 15px; width: 100%; box-sizing: border-box; }
            .op-btn { flex: 1; padding: 8px 0; border-radius: 6px; font-weight: 600; font-size: 12.5px; cursor: pointer; transition: all 0.2s; border: none; text-align: center; }
            .op-btn-cancel { background: #f1f5f9; color: #475569; }
            .op-btn-cancel:hover { background: #e2e8f0; color: #0f172a; }
            .op-btn-start { background: #0ea5e9; color: white; }
            .op-btn-start:hover { background: #0284c7; }
        </style>

        <div class="op-import-modal">
            <p>Select how to process this Spreadsheet file:</p>
            <label class="op-import-card" style="${!isModern ? 'opacity: 0.5; pointer-events: none;' : ''}">
                <div class="op-card-header">
                    <input type="radio" name="importModeExcel" id="mode-styled-excel" value="styled" ${isModern ? 'checked' : 'disabled'}>
                    <div class="op-import-icon icon-edit"><i class="fas fa-palette"></i></div>
                    <span class="op-import-title">Styled Data Mode (ExcelJS)</span>
                </div>
                <span class="op-import-desc">Retains cell colors, font formatting, and alignments. Best for styled reports. ${!isModern ? '<br><b>(Requires .xlsx format)</b>' : ''}</span>
            </label>

            <label class="op-import-card safe-mode">
                <div class="op-card-header">
                    <input type="radio" name="importModeExcel" id="mode-raw-excel" value="raw" ${!isModern ? 'checked' : ''}>
                    <div class="op-import-icon icon-safe"><i class="fas fa-table"></i></div>
                    <span class="op-import-title title-safe">Raw Data Mode (SheetJS)</span>
                </div>
                <span class="op-import-desc desc-safe">Extracts only the raw text and structure. Best for large or overly-complex files.</span>
            </label>

            <div class="op-import-actions">
                <button id="btn-cancel-excel" class="op-btn op-btn-cancel">Cancel</button>
                <button id="btn-start-excel" class="op-btn op-btn-start"><i class="fas fa-cloud-upload-alt" style="margin-right:6px;"></i>Start</button>
            </div>
        </div>
    `;

    DialogSystem.show('Import Spreadsheet', promptHtml, null, true);
    
    setTimeout(() => {
        const dialogContent = document.getElementById('custom-dialog-content');
        if (dialogContent && dialogContent.parentElement) {
            dialogContent.parentElement.style.width = '520px';
            dialogContent.parentElement.style.maxWidth = '95vw';
        }
    }, 10);    
    
    const defaultConfirm = document.getElementById('custom-dialog-confirm');
    const defaultCancel = document.getElementById('custom-dialog-cancel');
    if (defaultConfirm) defaultConfirm.style.display = 'none';
    if (defaultCancel) defaultCancel.style.display = 'none';

    document.getElementById('btn-cancel-excel').onclick = () => DialogSystem.close();

    document.getElementById('btn-start-excel').onclick = () => {
        const mode = document.getElementById('mode-styled-excel').checked ? 'styled' : 'raw';
        DialogSystem.close();
        
        // Execute extraction
        const reader = new FileReader();
        reader.onload = async (evt) => {
            try {
                const buffer = evt.target.result;
                let tableHTML = '';
                
                // Use ExcelJS for modern .xlsx files (retains colors & styles)
                if (mode === 'styled' && typeof ExcelJS !== 'undefined') {
                    const workbook = new ExcelJS.Workbook();
                    await workbook.xlsx.load(buffer);
                    const worksheet = workbook.worksheets[0];
                    
                    let html = '<table style="width: 100%; border-collapse: collapse; font-family: inherit; font-size: 12px;">';
                    
                    worksheet.eachRow({ includeEmpty: true }, function(row, rowNumber) {
                        html += '<tr>';
                        row.eachCell({ includeEmpty: true }, function(cell, colNumber) {
                            let cellStyle = 'border: 1px solid #cbd5e1; padding: 4px 8px;';
                            
                            // Background color
                            if (cell.fill && cell.fill.type === 'pattern' && cell.fill.fgColor && cell.fill.fgColor.argb) {
                                let argb = cell.fill.fgColor.argb;
                                if (argb.length === 8) {
                                    const a = parseInt(argb.substring(0, 2), 16) / 255;
                                    const r = parseInt(argb.substring(2, 4), 16);
                                    const g = parseInt(argb.substring(4, 6), 16);
                                    const b = parseInt(argb.substring(6, 8), 16);
                                    cellStyle += `background-color: rgba(${r},${g},${b},${a});`;
                                } else {
                                    cellStyle += `background-color: #${argb};`;
                                }
                            }
                            
                            // Font color & weight
                            if (cell.font) {
                                if (cell.font.color && cell.font.color.argb) {
                                    let argb = cell.font.color.argb;
                                    if (argb.length === 8) {
                                        cellStyle += `color: #${argb.substring(2)};`;
                                    } else {
                                        cellStyle += `color: #${argb};`;
                                    }
                                }
                                if (cell.font.bold) cellStyle += 'font-weight: bold;';
                                if (cell.font.italic) cellStyle += 'font-style: italic;';
                            }
                            
                            // Alignment
                            if (cell.alignment) {
                                if (cell.alignment.horizontal) cellStyle += `text-align: ${cell.alignment.horizontal};`;
                                if (cell.alignment.vertical) cellStyle += `vertical-align: ${cell.alignment.vertical};`;
                            }
                            
                            const cellValue = cell.text || cell.value || '';
                            html += `<td style="${cellStyle}" contenteditable="true">${cellValue}</td>`;
                        });
                        html += '</tr>';
                    });
                    html += '</table>';
                    tableHTML = html;
                } 
                // Fallback to SheetJS for raw data
                else if (typeof XLSX !== 'undefined') {
                    const data = new Uint8Array(buffer);
                    const workbook = XLSX.read(data, {type: 'array'});
                    const firstSheetName = workbook.SheetNames[0];
                    const worksheet = workbook.Sheets[firstSheetName];
                    let rawHtml = XLSX.utils.sheet_to_html(worksheet, { editable: true });
                    
                    const parser = new DOMParser();
                    const doc = parser.parseFromString(rawHtml, 'text/html');
                    const table = doc.querySelector('table');
                    if (!table) throw new Error("No table found in spreadsheet");
                    
                    table.style.width = '100%';
                    table.style.borderCollapse = 'collapse';
                    table.style.fontFamily = 'inherit';
                    table.style.fontSize = '12px';
                    
                    const tds = table.querySelectorAll('td, th');
                    tds.forEach(td => {
                        td.style.border = '1px solid #cbd5e1';
                        td.style.padding = '4px 8px';
                        td.setAttribute('contenteditable', 'true');
                    });
                    tableHTML = table.outerHTML;
                } else {
                    if (typeof DialogSystem !== 'undefined') DialogSystem.alert('Error', "Excel parsing libraries not loaded.");
                    return;
                }
                
                if (typeof createWrapper === 'function' && tableHTML) {
                    const wrapper = createWrapper(tableHTML);
                    wrapper.setAttribute('data-type', 'table');
                    const tbl = wrapper.querySelector('table');
                    if(tbl) {
                        const clone = tbl.cloneNode(true);
                        clone.style.position = 'absolute'; clone.style.visibility = 'hidden';
                        clone.style.width = 'max-content'; clone.style.height = 'max-content';
                        clone.style.maxWidth = 'none'; clone.style.maxHeight = 'none';
                        document.body.appendChild(clone);
                        
                        const h = clone.offsetHeight;
                        
                        document.body.removeChild(clone);
                        
                        wrapper.style.width = '500px';
                        wrapper.style.height = (h + 10) + 'px';
                    } else {
                        wrapper.style.width = '500px';
                        wrapper.style.height = '300px';
                    }
                    if(typeof state !== 'undefined' && state.history && state.history.length > 0) {
                        state.history.pop();
                        state.historyIndex--;
                        if(typeof pushHistory === 'function') pushHistory();
                    }
                }
            } catch(err) {
                if (typeof DialogSystem !== 'undefined') DialogSystem.alert('Error', "Error parsing spreadsheet: " + err);
            }
        };
        reader.readAsArrayBuffer(file);
    };
}

/* =========================================================================
   MICROSOFT PUBLISHER (.PUB) & PDF LAYOUT RECONSTRUCTION ENGINE (V2)
   ========================================================================= */
window.OpenPubImporter = (function() {
    const PUA_SYMBOL_MAP = {
        '\uF0FF': '⊞', '\uE000': '⊞', '\uE782': '⊞', '\uF8FF': '⊞',
        '\uF021': '✁', '\uF022': '“', '\uF028': '☎', '\uF029': '✆',
        '\uF02A': '✉', '\uF03C': '💾', '\uF04A': '☺', '\uF04B': '😐',
        '\uF04C': '☹', '\uF050': '✈', '\uF052': '☀', '\uF054': '❄',
        '\uF06C': '●', '\uF06D': '❍', '\uF06E': '■', '\uF06F': '□',
        '\uF071': '❑', '\uF072': '❒', '\uF073': '⧫', '\uF074': '◆',
        '\uF075': '❖', '\uF076': '➢', '\uF077': '♦', '\uF091': '‘',
        '\uF092': '’', '\uF093': '“', '\uF094': '”', '\uF096': '-',
        '\uF097': '-', '\uF09F': '•', '\uF0A7': '▪', '\uF0A8': '▫',
        '\uF0B7': '•', '\uF0D8': '➢', '\uF0DC': '➔', '\uF0E0': '➡',
        '\uF0E8': '➔', '\uF0F0': '⇨', '\uF0FC': '✔', '\uF0FD': '☒',
        '\uF0FE': '☑'
    };

    // Clean inline SVG data URL for the Windows key icon when used inline
    const WINDOWS_KEY_SVG_DATA_URL = "data:image/svg+xml;utf8," + encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28">' +
        '<path fill="#181818" d="M2 5.2L12.5 3.6v9.5H2V5.2zm12.2-1.9L26 1.5v11.6H14.2V3.3zM2 14.8h10.5v9.6L2 22.8v-8zm12.2 0H26v11.7l-11.8-1.8v-9.9z"/>' +
        '</svg>'
    );

    function mapPublisherFont(rawName, isPublisher = true) {
        if (!rawName) {
            return isPublisher ? "'Calibri', 'Segoe UI', Arial, sans-serif" : "Arial, Helvetica, sans-serif";
        }
        const cleaned = String(rawName)
            .replace(/^[A-Z]{6}\+/, '')
            .replace(/[-_](Bold|Italic|Oblique|Regular|Roman|Medium|Light|Heavy|Black|PSMT|MT)+/gi, '')
            .trim()
            .toLowerCase();

        if (cleaned.includes('calibri') || cleaned.includes('carlito')) {
            return "'Calibri', 'Carlito', 'Segoe UI', Arial, sans-serif";
        }
        if (cleaned.includes('cambria') || cleaned.includes('caladea')) {
            return "'Cambria', 'Caladea', Georgia, 'Times New Roman', serif";
        }
        if (cleaned.includes('segoe')) {
            return "'Segoe UI', 'Calibri', Arial, sans-serif";
        }
        if (cleaned.includes('tahoma')) {
            return "'Tahoma', 'Geneva', 'Segoe UI', sans-serif";
        }
        if (cleaned.includes('verdana')) {
            return "'Verdana', 'Tahoma', Geneva, sans-serif";
        }
        if (cleaned.includes('franklin')) {
            return "'Franklin Gothic Medium', 'Franklin Gothic', 'Arial Narrow', Arial, sans-serif";
        }
        if (cleaned.includes('trebuchet')) {
            return "'Trebuchet MS', 'Segoe UI', Arial, sans-serif";
        }
        if (cleaned.includes('century gothic') || cleaned.includes('futura')) {
            return "'Century Gothic', 'Futura', 'Segoe UI', sans-serif";
        }
        if (cleaned.includes('gill')) {
            return "'Gill Sans', 'Gill Sans MT', 'Calibri', sans-serif";
        }
        if (cleaned.includes('garamond')) {
            return "'Garamond', Georgia, 'Times New Roman', serif";
        }
        if (cleaned.includes('palatino') || cleaned.includes('antiqua')) {
            return "'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif";
        }
        if (cleaned.includes('georgia')) {
            return "Georgia, 'Cambria', 'Times New Roman', serif";
        }
        if (cleaned.includes('times') || cleaned.includes('liberation serif') || cleaned.includes('dejavu serif')) {
            return "'Times New Roman', Times, Georgia, serif";
        }
        if (cleaned.includes('typewriter')) {
            return "'Inconsolata', 'Cousine', 'Lucida Console', monospace";
        }
        if (cleaned.includes('lucida sans') && !cleaned.includes('console')) {
            return "'Lucida Sans', 'Lucida Sans Unicode', 'Carlito', 'Open Sans', sans-serif";
        }
        if (cleaned.includes('elephant') || cleaned.includes('bodoni')) {
            return "'Abril Fatface', 'Bodoni Moda', 'Playfair Display', Georgia, serif";
        }
        if (cleaned.includes('rockwell') || cleaned.includes('cooper')) {
            return "'Arvo', 'Roboto Slab', 'Zilla Slab', Rockwell, Georgia, serif";
        }
        if (cleaned.includes('gloucester') || cleaned.includes('bernard') || cleaned.includes('playbill')) {
            return "'Old Standard TT', 'EB Garamond', 'Tinos', Georgia, serif";
        }
        if (cleaned.includes('consolas') || cleaned.includes('courier') || cleaned.includes('mono') || cleaned.includes('lucida console')) {
            return "'Consolas', 'Courier New', monospace";
        }
        if (cleaned.includes('impact') || cleaned.includes('haettenschweiler')) {
            return "Impact, 'Arial Black', sans-serif";
        }
        if (cleaned.includes('comic')) {
            return "'Comic Sans MS', 'Comic Neue', cursive";
        }
        if (isPublisher && (cleaned.includes('dejavu sans') || cleaned.includes('liberation sans') || cleaned === 'sans-serif')) {
            return "'Calibri', 'Segoe UI', Arial, sans-serif";
        }
        return "'Calibri', 'Segoe UI', Arial, sans-serif";
    }

    function sanitizePublisherText(str, fontName = '') {
        if (!str) return '';
        let out = String(str);
        out = out.replace(/[\uE000-\uF8FF]/g, (ch) => {
            if (PUA_SYMBOL_MAP[ch]) return PUA_SYMBOL_MAP[ch];
            const code = ch.charCodeAt(0);
            if (code >= 0xF020 && code <= 0xF07E) {
                const lowerFont = (fontName || '').toLowerCase();
                if (!lowerFont.includes('wingding') && !lowerFont.includes('webding') && !lowerFont.includes('symbol')) {
                    return String.fromCharCode(code - 0xF000);
                }
            }
            return '⊞';
        });
        // Repair corrupted replacement character quotes around words (e.g. \uFFFDDuplicate\uFFFD -> “Duplicate”)
        out = out.replace(/\uFFFD([^\uFFFD]+)\uFFFD/g, '“$1”');
        out = out.replace(/^\uFFFD/, '“').replace(/\uFFFD$/, '”');
        return out;
    }

    function parseRgbLuminance(colorStr) {
        if (!colorStr) return 0;
        const m = String(colorStr).match(/(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
        if (m) {
            return 0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3]);
        }
        if (String(colorStr).startsWith('#')) {
            let hex = String(colorStr).slice(1);
            if (hex.length === 3) hex = hex[0]+hex[0]+hex[1]+hex[1]+hex[2]+hex[2];
            const r = parseInt(hex.slice(0, 2), 16) || 0;
            const g = parseInt(hex.slice(2, 4), 16) || 0;
            const b = parseInt(hex.slice(4, 6), 16) || 0;
            return 0.299 * r + 0.587 * g + 0.114 * b;
        }
        return 0;
    }

    /**
     * Phase 2: Deduplicate cloned/offset shadow text layers into native CSS text-shadow.
     * Never keeps duplicate DOM text nodes for shadows.
     */
    function deduplicateAndExtractShadows(rawItems) {
        if (!Array.isArray(rawItems) || rawItems.length === 0) return [];
        const items = rawItems.map((it, idx) => ({ ...it, _origIdx: idx }));
        const consumed = new Set();
        const result = [];

        const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();

        for (let i = 0; i < items.length; i++) {
            if (consumed.has(i)) continue;
            let primary = { ...items[i] };
            const strA = norm(primary.str);
            if (!strA) continue;

            for (let j = i + 1; j < items.length; j++) {
                if (consumed.has(j)) continue;
                const candidate = items[j];
                const strB = norm(candidate.str);
                if (!strB) continue;

                const sameOrSubstring = (strA === strB) ||
                    (strA.length > 3 && strB.length > 3 && (strA.includes(strB) || strB.includes(strA)));
                if (!sameOrSubstring) continue;

                const fontSize = Math.max(primary.fontSize || 16, candidate.fontSize || 16);
                if (Math.abs((primary.fontSize || 16) - (candidate.fontSize || 16)) > fontSize * 0.2) continue;

                const dx = candidate.tx - primary.tx;
                const dy = candidate.ty - primary.ty;
                const dist = Math.hypot(dx, dy);

                if (dist <= Math.max(10, fontSize * 0.5)) {
                    consumed.add(j);
                    if (dist < 0.45) {
                        // Synthetic faux-bold offset
                        if (dist > 0.08) primary.isBold = true;
                        if (candidate.isBold) primary.isBold = true;
                        if (candidate.isItalic) primary.isItalic = true;
                        if (candidate.str.length > primary.str.length) {
                            primary.str = candidate.str;
                            primary.width = candidate.width;
                        }
                    } else if (strA === strB) {
                        // True drop-shadow layer pair!
                        // Determine which node is the shadow vs foreground:
                        // Higher luminance (lighter grey) or earlier painter index when shifted down/right
                        const lumA = parseRgbLuminance(primary.color);
                        const lumB = parseRgbLuminance(candidate.color);
                        let fg = primary;
                        let sh = candidate;
                        if (Math.abs(lumA - lumB) > 15) {
                            fg = lumA < lumB ? primary : candidate;
                            sh = lumA < lumB ? candidate : primary;
                        } else {
                            // In painter's order, item painted second (candidate) sits on top of item painted first (primary)
                            fg = candidate;
                            sh = primary;
                        }
                        const offX = sh.tx - fg.tx;
                        const offY = sh.ty - fg.ty;
                        const sColor = sh.color && sh.color !== 'black' ? sh.color : 'rgba(0, 0, 0, 0.35)';
                        primary = {
                            ...fg,
                            isBold: Boolean(fg.isBold || sh.isBold),
                            isItalic: Boolean(fg.isItalic || sh.isItalic),
                            textShadow: `${offX.toFixed(1)}px ${offY.toFixed(1)}px 2px ${sColor}`
                        };
                    }
                }
            }
            result.push(primary);
        }
        return result;
    }

    /**
     * Crop a clean icon or graphic region from a rendered canvas and make near-white background transparent.
     */
    function cropIconDataUrl(sourceCanvas, x0, y0, x1, y1, makeWhiteTransparent = true) {
        const w = Math.max(1, Math.round(x1 - x0));
        const h = Math.max(1, Math.round(y1 - y0));
        const outCanvas = document.createElement('canvas');
        outCanvas.width = w;
        outCanvas.height = h;
        const outCtx = outCanvas.getContext('2d');
        outCtx.drawImage(sourceCanvas, Math.round(x0), Math.round(y0), w, h, 0, 0, w, h);
        if (makeWhiteTransparent) {
            const imgData = outCtx.getImageData(0, 0, w, h);
            const d = imgData.data;
            for (let i = 0; i < d.length; i += 4) {
                if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) {
                    d[i + 3] = 0;
                }
            }
            outCtx.putImageData(imgData, 0, 0);
        }
        return outCanvas.toDataURL('image/png');
    }

    /**
     * Detect inline key icon graphic just to the left of a "+ K" or "+ P" text item on a rendered canvas.
     */
    function findInlineKeyIcon(canvas, imgData, item, scale) {
        if (!canvas || !imgData || !/^\+\s*[A-Z0-9]/i.test(item.str.trim())) return null;
        const cw = canvas.width;
        const ch = canvas.height;
        const data = imgData.data;

        const searchLeftPx = Math.max(0, Math.floor((item.tx - item.fontSize * 1.15) * scale));
        const searchRightPx = Math.min(cw - 1, Math.floor((item.tx - 3) * scale));
        const topPageY = item.top !== undefined ? item.top : (item.ty - item.fontSize * 0.85);
        const searchTopPx = Math.max(0, Math.floor((topPageY + item.fontSize * 0.15) * scale));
        const searchBotPx = Math.min(ch - 1, Math.floor((topPageY + item.fontSize * 1.05) * scale));

        // Scan from right to left (closest to '+ K' / '+ P') to isolate the icon cluster
        // without accidentally picking up text letters further to the left (like "li" in "Duplicate")
        let maxX = -1, minX = cw, minY = ch, maxY = -1;
        let emptyColsAfterCluster = 0;

        for (let x = searchRightPx; x >= searchLeftPx; x--) {
            let colHasDark = false;
            for (let y = searchTopPx; y <= searchBotPx; y++) {
                const idx = (y * cw + x) * 4;
                const lum = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
                if (lum < 200) {
                    colHasDark = true;
                    if (x > maxX) maxX = x;
                    if (x < minX) minX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
            }
            if (!colHasDark && maxX !== -1) {
                emptyColsAfterCluster++;
                // Allow the narrow white vertical cross-gap inside the 4-pane Windows logo (up to 4px),
                // but stop once we hit the wider white space to the left of the Windows logo!
                if (emptyColsAfterCluster > Math.ceil(4 * scale)) {
                    break;
                }
            } else if (colHasDark) {
                emptyColsAfterCluster = 0;
            }
        }

        if (maxX === -1 || (maxX - minX) < 4 || (maxY - minY) < 6) return null;
        const pad = Math.ceil(2 * scale);
        const dataUrl = cropIconDataUrl(
            canvas,
            Math.max(0, minX - pad),
            Math.max(0, minY - pad),
            Math.min(cw, maxX + pad + 1),
            Math.min(ch, maxY + pad + 1),
            true
        );
        return {
            dataUrl,
            left: minX / scale,
            top: minY / scale,
            width: (maxX - minX + 1) / scale,
            height: (maxY - minY + 1) / scale
        };
    }

    function eraseRegionsFromCanvas(canvas, ctx, imgData, regions, scale) {
        if (!canvas || !ctx || !imgData || !Array.isArray(regions) || regions.length === 0) return;
        const cw = canvas.width;
        const ch = canvas.height;
        const data = imgData.data;

        regions.forEach(reg => {
            const x0 = Math.max(0, Math.floor((reg.left - 3) * scale));
            const x1 = Math.min(cw - 1, Math.ceil((reg.left + reg.width + 4) * scale));
            const y0 = Math.max(0, Math.floor((reg.top - 2) * scale));
            const y1 = Math.min(ch - 1, Math.ceil((reg.top + reg.height + 3) * scale));
            if (x1 <= x0 || y1 <= y0) return;

            const yTop = Math.max(0, y0 - 2);
            const yBot = Math.min(ch - 1, y1 + 2);
            let whiteSamples = 0;
            let totalSamples = 0;
            let sumBgR = 0, sumBgG = 0, sumBgB = 0;

            for (let x = x0; x <= x1; x += 2) {
                const idxT = (yTop * cw + x) * 4;
                const idxB = (yBot * cw + x) * 4;
                if (data[idxT] > 238 && data[idxT + 1] > 238 && data[idxT + 2] > 238) whiteSamples++;
                if (data[idxB] > 238 && data[idxB + 1] > 238 && data[idxB + 2] > 238) whiteSamples++;
                sumBgR += data[idxT] + data[idxB];
                sumBgG += data[idxT + 1] + data[idxB + 1];
                sumBgB += data[idxT + 2] + data[idxB + 2];
                totalSamples += 2;
            }

            const isMostlyWhiteBg = totalSamples > 0 && (whiteSamples / totalSamples) >= 0.78;
            if (isMostlyWhiteBg) {
                for (let y = y0; y <= y1; y++) {
                    let rowIdx = (y * cw + x0) * 4;
                    for (let x = x0; x <= x1; x++) {
                        data[rowIdx] = 255;
                        data[rowIdx + 1] = 255;
                        data[rowIdx + 2] = 255;
                        data[rowIdx + 3] = 255;
                        rowIdx += 4;
                    }
                }
            } else if (reg.inkRGB) {
                const bgR = Math.round(reg.bgRGB ? reg.bgRGB[0] : (sumBgR / Math.max(1, totalSamples)));
                const bgG = Math.round(reg.bgRGB ? reg.bgRGB[1] : (sumBgG / Math.max(1, totalSamples)));
                const bgB = Math.round(reg.bgRGB ? reg.bgRGB[2] : (sumBgB / Math.max(1, totalSamples)));
                const [inkR, inkG, inkB] = reg.inkRGB;

                for (let y = y0; y <= y1; y++) {
                    let rowIdx = (y * cw + x0) * 4;
                    for (let x = x0; x <= x1; x++) {
                        const r = data[rowIdx], g = data[rowIdx + 1], b = data[rowIdx + 2];
                        const distInk = Math.abs(r - inkR) + Math.abs(g - inkG) + Math.abs(b - inkB);
                        const distBg = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
                        if (distInk < 95 && distInk < distBg) {
                            data[rowIdx] = bgR;
                            data[rowIdx + 1] = bgG;
                            data[rowIdx + 2] = bgB;
                        }
                        rowIdx += 4;
                    }
                }
            }
        });

        ctx.putImageData(imgData, 0, 0);
    }

    /**
     * Phase 3: Reconstruct lines, inline spans, callouts, and paragraph alignments,
     * and resolve libmspub font-substitution collisions.
     */
    function reconstructPublisherElements(rawItems, options = {}) {
        const pageWidth = options.pageWidth || 816;
        const pageHeight = options.pageHeight || 1056;
        const sourceCanvas = options.sourceCanvas || null;
        const sourceImgData = options.sourceImgData || null;
        const canvasScale = options.canvasScale || 1.5;
        const isPublisher = options.isPublisher !== false;
        const erasedRegionsOut = Array.isArray(options.erasedRegionsOut) ? options.erasedRegionsOut : [];

        // 1. Sanitize text and map fonts
        const sanitized = rawItems.map(it => {
            const cleanStr = sanitizePublisherText(it.str, it.fontFamily);
            const mappedFont = mapPublisherFont(it.fontFamily, isPublisher);
            const top = it.top !== undefined ? it.top : (it.ty - it.fontSize * 0.85);
            const height = it.height !== undefined ? it.height : (it.fontSize * 1.2);
            return {
                ...it,
                str: cleanStr,
                fontFamily: mappedFont,
                left: it.tx,
                top,
                width: it.width,
                height
            };
        }).filter(it => it.str && it.str.trim());

        // 2. Deduplicate shadow layers into native CSS text-shadow
        const deduped = deduplicateAndExtractShadows(sanitized);

        // 3. Extract inline key icons for "+ K" / "+ P" items if sourceCanvas is available,
        // or attach clean Windows key SVG icon
        const hasShortcutKeys = deduped.some(it => /^\+\s*[A-Z0-9]$/i.test(it.str.trim()));
        deduped.forEach(it => {
            if (/^\+\s*[A-Z0-9]$/i.test(it.str.trim())) {
                const cropped = findInlineKeyIcon(sourceCanvas, sourceImgData, it, canvasScale);
                it.inlineIconUrl = (cropped && cropped.dataUrl) ? cropped.dataUrl : WINDOWS_KEY_SVG_DATA_URL;
                if (cropped) {
                    erasedRegionsOut.push({
                        left: cropped.left - 2,
                        top: cropped.top - 2,
                        width: cropped.width + 4,
                        height: cropped.height + 4
                    });
                }
                erasedRegionsOut.push({
                    left: it.tx - it.fontSize * 1.25,
                    top: it.top - 2,
                    width: it.fontSize * 1.25,
                    height: it.height + 4
                });
            }
        });

        // 4. Merge multi-line side callouts that share the same left X and non-black color
        // ONLY on shortcut-key sheets (e.g. "TV name:" + "HRCONF" or "TV name: Conf" + "4")
        const mergedCallouts = [];
        const usedCalloutIdx = new Set();
        deduped.sort((a, b) => a.top - b.top || a.left - b.left);

        for (let i = 0; i < deduped.length; i++) {
            if (usedCalloutIdx.has(i)) continue;
            const curr = { ...deduped[i] };

            const isSideCallout = hasShortcutKeys && curr.left > pageWidth * 0.55 && curr.width < pageWidth * 0.4;
            if (isSideCallout) {
                for (let j = i + 1; j < deduped.length; j++) {
                    if (usedCalloutIdx.has(j)) continue;
                    const next = deduped[j];
                    const sameLeft = Math.abs(next.left - curr.left) < 8;
                    const verticalStep = next.top - curr.top;
                    if (sameLeft && verticalStep > 0 && verticalStep < curr.fontSize * 1.6 && next.width < pageWidth * 0.4) {
                        usedCalloutIdx.add(j);
                        curr.str = `${curr.str.trim()} ${next.str.trim()}`;
                        curr.width = Math.max(curr.width, next.width) + 25;
                    }
                }
            }
            mergedCallouts.push(curr);
        }

        // 5. Group items sharing the same horizontal baseline into lines
        const lines = [];
        const lineUsed = new Set();

        for (let i = 0; i < mergedCallouts.length; i++) {
            if (lineUsed.has(i)) continue;
            const seed = mergedCallouts[i];
            const group = [seed];
            lineUsed.add(i);

            for (let j = i + 1; j < mergedCallouts.length; j++) {
                if (lineUsed.has(j)) continue;
                const cand = mergedCallouts[j];
                const sameBaseline = Math.abs(cand.top - seed.top) < Math.min(seed.fontSize, cand.fontSize) * 0.42;
                if (!sameBaseline) continue;

                // Never merge a standalone "+ P" / "+ K" shortcut key into a quoted line like “Duplicate”
                const seedIsKey = /^\+\s*[A-Z0-9]$/i.test(seed.str.trim());
                const candIsKey = /^\+\s*[A-Z0-9]$/i.test(cand.str.trim());
                const seedIsQuoted = /^[“"‘'].*[”"’']$/.test(seed.str.trim());
                const candIsQuoted = /^[“"‘'].*[”"’']$/.test(cand.str.trim());
                if ((seedIsKey && candIsQuoted) || (candIsKey && seedIsQuoted)) continue;

                // Do not merge a side callout in a completely different color with a centered display key
                const seedIsRed = /rgb\(\s*2[0-5]\d\s*,\s*[0-6]?\d/.test(seed.color || '');
                const candIsRed = /rgb\(\s*2[0-5]\d\s*,\s*[0-6]?\d/.test(cand.color || '');
                if (seedIsRed !== candIsRed && Math.abs(seed.fontSize - cand.fontSize) > 8) continue;

                // Prevent collapsing multi-column tables/lists across wide horizontal column gaps
                // unless this is a shortcut-key instruction line with an inline key gap
                group.sort((a, b) => a.left - b.left);
                const groupRight = Math.max(...group.map(g => g.left + g.width));
                const hGap = cand.left - groupRight;
                const maxAllowedGap = hasShortcutKeys ? 210 : Math.max(seed.fontSize * 1.5, 20);
                if (hGap > maxAllowedGap) continue;

                group.push(cand);
                lineUsed.add(j);
            }

            group.sort((a, b) => a.left - b.left);
            lines.push(group);
        }

        // 6. Detect split lines with an intentional inline gap (e.g. "To mirror your screen, press" ... "and select")
        // where a floating "+ P" keystroke was vertically displaced onto the next line ("Duplicate") by libmspub!
        const consumedFloatingLines = new Set();
        if (hasShortcutKeys) {
            for (let li = 0; li < lines.length; li++) {
                const grp = lines[li];
                if (grp.length === 2) {
                    const leftPart = grp[0];
                    const rightPart = grp[1];
                    const gapStart = leftPart.left + leftPart.width;
                    const gapEnd = rightPart.left;
                    const gapWidth = gapEnd - gapStart;

                    if (gapWidth > 50 && gapWidth < 220) {
                        for (let fk = 0; fk < lines.length; fk++) {
                            if (fk === li || consumedFloatingLines.has(fk)) continue;
                            if (lines[fk].length === 1 && /^\+\s*[A-Z0-9]$/i.test(lines[fk][0].str.trim())) {
                                const keyItem = lines[fk][0];
                                const vDist = Math.abs(keyItem.top - leftPart.top);
                                if (vDist > 15 && vDist < 85 && Math.abs(keyItem.fontSize - leftPart.fontSize) < 6) {
                                    consumedFloatingLines.add(fk);
                                    erasedRegionsOut.push({
                                        left: gapStart - 4,
                                        top: leftPart.top - 4,
                                        width: gapWidth + 8,
                                        height: (leftPart.height || leftPart.fontSize * 1.2) + 8
                                    });
                                    grp.splice(1, 0, {
                                        ...keyItem,
                                        top: leftPart.top,
                                        fontSize: leftPart.fontSize
                                    });
                                    break;
                                }
                            }
                        }
                    }
                }
            }
        }

        const activeLines = lines.filter((_, idx) => !consumedFloatingLines.has(idx));

        // 7. Build structured line descriptors and detect horizontal alignment
        let lineObjs = activeLines.map(grp => {
            const first = grp[0];
            const minLeft = first.left;
            const maxRight = Math.max(...grp.map(g => g.left + g.width));
            const rawSpanWidth = maxRight - minLeft;

            const estTrueWidth = grp.length === 1 && rawSpanWidth > 180
                ? (rawSpanWidth - 10) / 1.05
                : rawSpanWidth;
            const estCenter = minLeft + estTrueWidth / 2;

            const isSingleShortKey = grp.length === 1 && /^\+\s*[A-Z0-9]$/i.test(first.str.trim());
            const hasInlineIcon = grp.some(g => Boolean(g.inlineIconUrl));
            const isSideCallout = hasShortcutKeys && grp.length === 1 && minLeft > pageWidth * 0.55 && rawSpanWidth < pageWidth * 0.42;

            const sharedLeftMarginCount = activeLines.filter(otherGrp => {
                const oLeft = otherGrp[0].left;
                const oRight = Math.max(...otherGrp.map(g => g.left + g.width));
                const oWidth = oRight - oLeft;
                return Math.abs(oLeft - minLeft) < 3.0 && Math.abs(oWidth - rawSpanWidth) > 25;
            }).length;
            const isLeftMarginColumn = sharedLeftMarginCount >= 1 && minLeft >= 36;

            const explicitAlign = first.textAlign || '';
            const isCentered = explicitAlign
                ? explicitAlign === 'center'
                : (isPublisher && !isSideCallout && !isLeftMarginColumn && (
                    isSingleShortKey ||
                    hasInlineIcon ||
                    Math.abs(estCenter - pageWidth / 2) < pageWidth * (hasShortcutKeys ? 0.075 : 0.055) ||
                    (hasShortcutKeys && grp.length >= 2 && minLeft < pageWidth * 0.2 && maxRight > pageWidth * 0.8)
                ));

            const joinSeparator = (hasShortcutKeys && (hasInlineIcon || grp.length > 1)) ? '&nbsp;&nbsp;' : ' ';
            const spansHtml = grp.map(span => {
                const weightCSS = span.isBold ? 'font-weight: bold;' : 'font-weight: normal;';
                const styleCSS = span.isItalic ? 'font-style: italic;' : 'font-style: normal;';
                const colorCSS = span.color ? `color: ${span.color};` : '';
                const shadowCSS = span.textShadow ? `text-shadow: ${span.textShadow};` : '';
                const winLogoSvgData = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28"><path fill="#222222" d="M2 5.2L12.5 3.6v9.5H2V5.2zm12.2-1.9L26 1.5v11.6H14.2V3.3zM2 14.8h10.5v9.6L2 22.8v-8zm12.2 0H26v11.7l-11.8-1.8v-9.9z"/></svg>');
                const iconHtml = span.inlineIconUrl
                    ? `<span contenteditable="false" style="display: inline-block; position: relative; width: 0.78em; height: 0.78em; vertical-align: -0.07em; margin: 0 8px 0 4px; background-image: url(&quot;${winLogoSvgData}&quot;); background-repeat: no-repeat; background-position: center; background-size: contain; -webkit-print-color-adjust: exact; print-color-adjust: exact; user-select: none;"></span>`
                    : '';
                const safeText = span.str
                    .replace(/&/g, '&amp;')
                    .replace(/</g, '&lt;')
                    .replace(/>/g, '&gt;');
                return `<span style="${weightCSS} ${styleCSS} ${colorCSS} ${shadowCSS}">${iconHtml}${safeText}</span>`;
            }).join(joinSeparator);

            const fontSize = first.fontSize || 28;
            const normalizedFontSize = (isPublisher && Math.abs(fontSize - 29.3) < 1.2) ? 26.5 : fontSize;
            const height = Math.max(...grp.map(g => g.height || fontSize * 1.2));

            let boxLeft = minLeft;
            let boxWidth = Math.min(pageWidth - boxLeft - 8, Math.max(rawSpanWidth * 1.05 + 14, 45));
            let textAlign = explicitAlign || 'left';

            if (isCentered) {
                textAlign = 'center';
                if (isSingleShortKey) {
                    boxWidth = 220;
                    boxLeft = (pageWidth - boxWidth) / 2;
                } else {
                    boxWidth = Math.min(pageWidth - 32, Math.max(estTrueWidth * 1.05, 320));
                    boxLeft = (pageWidth - boxWidth) / 2;
                }
            } else if (isSideCallout) {
                textAlign = 'left';
                boxLeft = Math.max(minLeft, pageWidth * 0.64);
                boxWidth = Math.min(pageWidth - boxLeft - 12, Math.max(rawSpanWidth + 24, 220));
            }

            return {
                left: boxLeft,
                top: first.top,
                width: boxWidth,
                height,
                fontSize: normalizedFontSize,
                fontFamily: first.fontFamily,
                color: first.color || 'rgb(36, 36, 36)',
                textShadow: first.textShadow || 'none',
                textAlign,
                isCentered,
                isSideCallout,
                isSingleShortKey,
                spansHtml,
                rawText: grp.map(g => g.str).join(' ')
            };
        });

        // 8. Resolve vertical overlaps caused by libmspub font/line-spacing substitution
        lineObjs.sort((a, b) => a.top - b.top);
        const slips = [];
        let currSlip = [];
        for (const lo of lineObjs) {
            if (currSlip.length === 0) {
                currSlip.push(lo);
            } else {
                const prevMaxBottom = Math.max(...currSlip.map(x => x.top + x.height));
                if (lo.top - prevMaxBottom > 65) {
                    slips.push(currSlip);
                    currSlip = [lo];
                } else {
                    currSlip.push(lo);
                }
            }
        }
        if (currSlip.length > 0) slips.push(currSlip);

        slips.forEach(slip => {
            const displayKey = slip.find(x => x.isSingleShortKey && x.fontSize >= 38);
            const sideCallout = slip.find(x => x.isSideCallout);
            if (displayKey) {
                const linesAbove = slip.filter(x => x !== displayKey && x !== sideCallout && x.top < displayKey.top);
                if (linesAbove.length > 0) {
                    const bottomAbove = Math.max(...linesAbove.map(x => x.top + x.height));
                    if (displayKey.top < bottomAbove + 4) {
                        displayKey.top = bottomAbove + 4;
                    }
                }
                if (sideCallout) {
                    sideCallout.top = displayKey.top + (displayKey.height - sideCallout.height) * 0.5;
                }
                const obstacleBottom = Math.max(
                    displayKey.top + displayKey.height,
                    sideCallout ? (sideCallout.top + sideCallout.height) : 0
                );
                const linesBelow = slip.filter(x => x !== displayKey && x !== sideCallout && x.top > displayKey.top - 5);
                linesBelow.sort((a, b) => a.top - b.top);
                if (linesBelow.length > 0 && linesBelow[0].top < obstacleBottom + 4) {
                    const shiftDown = (obstacleBottom + 6) - linesBelow[0].top;
                    linesBelow.forEach((lb, idx) => {
                        lb.top += shiftDown;
                        if (idx > 0) {
                            const minTop = linesBelow[idx - 1].top + linesBelow[idx - 1].height + 2;
                            if (lb.top < minTop) lb.top = minTop;
                        }
                    });
                }
            }
        });

        // 9. Emit clean .opub elements
        let zIndexCounter = 10;
        return lineObjs.map(lo => {
            const shadowStyle = (lo.textShadow && lo.textShadow !== 'none')
                ? `text-shadow: ${lo.textShadow};`
                : 'text-shadow: none;';
            return {
                id: 'pub-el-' + Math.random().toString(36).substr(2, 9),
                left: `${lo.left.toFixed(1)}px`,
                top: `${lo.top.toFixed(1)}px`,
                width: `${lo.width.toFixed(1)}px`,
                height: `${lo.height.toFixed(1)}px`,
                transform: 'none',
                zIndex: String(zIndexCounter++),
                type: 'box',
                innerHTML: `<div style="width: 100%; height: 100%; font-family: ${lo.fontFamily}; color: ${lo.color}; font-size: ${lo.fontSize.toFixed(1)}px; line-height: 1.15; text-align: ${lo.textAlign}; white-space: nowrap; overflow: visible; background: transparent; ${shadowStyle} padding: 0px;" contenteditable="true" spellcheck="true" lang="en-US">${lo.spansHtml}</div>`,
                imgSrc: '',
                clipPath: '',
                bg: '',
                cropMode: false,
                imgStyle: {},
                scaleX: '1',
                scaleY: '1'
            };
        });
    }

    /**
     * Native PDF text reconstruction (v5.17.0).
     * - Groups items by REAL baseline and never merges across column gaps (both directions).
     * - Joins items with a space only when the measured gap calls for one.
     * - Places boxes using measured ascent of the substitute font so baselines line up.
     * - Fits each span to the original PDF width via a small letter-spacing correction.
     * - Contrast guard prevents text that matches its local background colour (e.g. white on white).
     */
    let _pdfMeasureCtx = null;
    function measurePdfFont(weight, style, sizePx, family) {
        if (!_pdfMeasureCtx) _pdfMeasureCtx = document.createElement('canvas').getContext('2d');
        const ctx = _pdfMeasureCtx;
        ctx.font = `${style} ${weight} ${sizePx}px ${family}`;
        const m = ctx.measureText('Hxg');
        const asc = m.fontBoundingBoxAscent || sizePx * 0.95;
        const desc = m.fontBoundingBoxDescent || sizePx * 0.25;
        return { ctx, asc, desc };
    }

    function reconstructPdfElements(rawItems, options = {}) {
        const pageWidth = options.pageWidth || 816;
        const lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];

        // 1. Sanitize, map fonts, preserve the real baseline (ty)
        let items = rawItems.map(it => ({
            ...it,
            str: sanitizePublisherText(it.str, it.fontFamily),
            fontFamily: mapPublisherFont(it.fontFamily, false),
            left: it.tx,
            top: it.ty - it.fontSize * 0.85,
            height: it.fontSize * 1.2
        })).filter(it => it.str && it.str.trim());

        // 2. Collapse duplicate / faux-bold / shadow layers
        items = deduplicateAndExtractShadows(items);
        items.sort((a, b) => a.ty - b.ty || a.left - b.left);

        // 3. Group by real baseline, then split on column gaps (interval distance, both directions)
        const used = new Set();
        const lines = [];
        for (let i = 0; i < items.length; i++) {
            if (used.has(i)) continue;
            const seed = items[i];
            const row = [seed];
            used.add(i);
            for (let j = i + 1; j < items.length; j++) {
                if (used.has(j)) continue;
                const c = items[j];
                if (Math.abs(c.ty - seed.ty) < Math.min(seed.fontSize, c.fontSize) * 0.25) {
                    row.push(c);
                    used.add(j);
                }
            }
            row.sort((a, b) => a.left - b.left);
            let chain = [row[0]];
            for (let k = 1; k < row.length; k++) {
                const prev = chain[chain.length - 1];
                const cur = row[k];
                const fs = Math.max(prev.fontSize, cur.fontSize);
                const gap = cur.left - (prev.left + prev.width);
                if (gap >= -fs * 0.15 && gap <= fs * 0.9) {
                    cur._gapBefore = gap;
                    chain.push(cur);
                } else {
                    lines.push(chain);
                    chain = [cur];
                }
            }
            lines.push(chain);
        }

        // 4. Emit one element per line chain
        let z = 10;
        return lines.map(chain => {
            const first = chain[0];
            const minLeft = first.left;
            const maxRight = Math.max(...chain.map(c => c.left + c.width));
            const big = chain.reduce((a, b) => (b.fontSize > a.fontSize ? b : a), chain[0]);
            const bigMetrics = measurePdfFont(big.isBold ? 'bold' : 'normal', big.isItalic ? 'italic' : 'normal', big.fontSize, big.fontFamily);
            const lineHeightPx = bigMetrics.asc + bigMetrics.desc;

            const spans = chain.map((span, idx) => {
                const weight = span.isBold ? 'bold' : 'normal';
                const style = span.isItalic ? 'italic' : 'normal';
                const text = span.str.trim();

                // Contrast guard: never let ink match the local background
                let ink = span.inkRGB || [36, 36, 36];
                const bg = span.bgRGB || [255, 255, 255];
                if (Math.abs(lum(ink) - lum(bg)) < 40) {
                    ink = lum(bg) < 128 ? [255, 255, 255] : [36, 36, 36];
                }

                // Fit substitute-font width to the PDF width
                const mm = measurePdfFont(weight, style, span.fontSize, span.fontFamily);
                const measured = mm.ctx.measureText(text).width;
                let letterSpacing = 0;
                if (measured > 0 && text.length > 1 && span.width > 0) {
                    const ratio = span.width / measured;
                    if (ratio > 0.75 && ratio < 1.35) {
                        letterSpacing = Math.max(-1.5, Math.min(1.5, (span.width - measured) / text.length));
                    }
                }

                const safe = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                const sep = idx === 0 ? '' : ((span._gapBefore !== undefined && span._gapBefore < span.fontSize * 0.15) ? '' : ' ');
                const shadow = span.textShadow ? `text-shadow: ${span.textShadow};` : '';
                return `${sep}<span style="font-family: ${span.fontFamily}; font-size: ${span.fontSize.toFixed(2)}px; font-weight: ${weight}; font-style: ${style}; color: rgb(${ink[0]}, ${ink[1]}, ${ink[2]}); letter-spacing: ${letterSpacing.toFixed(3)}px; ${shadow}">${safe}</span>`;
            }).join('');

            const top = first.ty - bigMetrics.asc;
            const width = Math.min(pageWidth - minLeft + 40, (maxRight - minLeft) + Math.max(6, big.fontSize * 0.5));
            const firstInk = first.inkRGB || [36, 36, 36];
            return {
                id: 'pdf-el-' + Math.random().toString(36).substr(2, 9),
                left: `${minLeft.toFixed(1)}px`,
                top: `${top.toFixed(1)}px`,
                width: `${width.toFixed(1)}px`,
                height: `${lineHeightPx.toFixed(1)}px`,
                transform: 'none',
                zIndex: String(z++),
                type: 'box',
                innerHTML: `<div style="width: 100%; height: 100%; font-family: ${big.fontFamily}; font-size: ${big.fontSize.toFixed(2)}px; line-height: ${lineHeightPx.toFixed(2)}px; color: rgb(${firstInk[0]}, ${firstInk[1]}, ${firstInk[2]}); text-align: left; white-space: nowrap; overflow: visible; background: transparent; padding: 0px;" contenteditable="true" spellcheck="true" lang="en-US">${spans}</div>`,
                imgSrc: '',
                clipPath: '',
                bg: '',
                cropMode: false,
                imgStyle: {},
                scaleX: '1',
                scaleY: '1'
            };
        });
    }

    /**
     * Process a single PDF.js page into clean, deduplicated, properly aligned OpenPublisher elements,
     * while preserving all images, backgrounds, borders, and graphics on a text-erased canvas layer.
     */
    async function processPdfPage(page, pageNum, options = {}) {
        const viewport = page.getViewport({ scale: 1.0 });
        const ratio = 96 / 72;
        const pageWidth = Math.round(viewport.width * ratio);
        const pageHeight = Math.round(viewport.height * ratio);

        const renderScale = 2.0;
        const viewportImg = page.getViewport({ scale: renderScale });
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        canvas.width = viewportImg.width;
        canvas.height = viewportImg.height;
        await page.render({ canvasContext: ctx, viewport: viewportImg }).promise;

        try {
            const fullImgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const canvasWidth = canvas.width;
            const canvasHeight = canvas.height;
            const pxPerPagePx = renderScale / ratio;

            const opList = await page.getOperatorList();
            const ops = (typeof pdfjsLib !== 'undefined' && pdfjsLib.OPS)
                ? pdfjsLib.OPS
                : { paintJpegXObject: 82, paintImageXObject: 85, paintImageMaskXObject: 83, paintInlineImageXObject: 86 };
            const imageOps = [ops.paintJpegXObject, ops.paintImageXObject, ops.paintImageMaskXObject, ops.paintInlineImageXObject].filter(Boolean);
            const pageHasImages = Boolean(options.hasImages) || (opList && Array.isArray(opList.fnArray) && opList.fnArray.some(op => imageOps.includes(op)));

            const textContent = await page.getTextContent();
            const hasRawText = textContent && Array.isArray(textContent.items) && textContent.items.some(it => it.str && it.str.trim());

            let bgCanvas = canvas;
            let bgCtx = ctx;
            let noTextImgData = fullImgData;

            if (hasRawText) {
                bgCanvas = document.createElement('canvas');
                bgCanvas.width = canvasWidth;
                bgCanvas.height = canvasHeight;
                bgCtx = bgCanvas.getContext('2d', { willReadFrequently: true });
                bgCtx.fillText = () => {};
                bgCtx.strokeText = () => {};
                await page.render({ canvasContext: bgCtx, viewport: viewportImg }).promise;
                noTextImgData = bgCtx.getImageData(0, 0, canvasWidth, canvasHeight);
            }

            const rawItems = [];
            const erasedRegions = [];

            textContent.items.forEach(item => {
                if (!item.str || !item.str.trim()) return;
                const tx = item.transform[4] * ratio;
                const ty = (viewport.height - item.transform[5]) * ratio;
                const fontSize = Math.abs(item.transform[0] || item.transform[3]) * ratio;
                const itemWidth = item.width * ratio;

                let isItalicFont = Math.abs(item.transform[1]) > 0.1 || Math.abs(item.transform[2]) > 0.1;
                let isBoldFont = false;
                let detectedFontName = '';

                try {
                    const rawFont = page.commonObjs.get(item.fontName) || page.objs.get(item.fontName);
                    detectedFontName = rawFont?.name || rawFont?.fallbackName || '';
                    const realName = detectedFontName.toLowerCase();
                    isBoldFont = realName.includes('bold') || realName.includes('black') || realName.includes('heavy');
                    if (!isItalicFont) isItalicFont = realName.includes('italic') || realName.includes('oblique');
                } catch (e) {}

                if (!isBoldFont || !isItalicFont || !detectedFontName) {
                    const fallbackStyle = textContent.styles[item.fontName] || {};
                    const fallbackName = fallbackStyle.fontFamily || fallbackStyle.name || '';
                    if (!detectedFontName) detectedFontName = fallbackName;
                    const lowerFb = fallbackName.toLowerCase();
                    if (!isBoldFont) isBoldFont = lowerFb.includes('bold') || lowerFb.includes('black') || lowerFb.includes('heavy');
                    if (!isItalicFont) isItalicFont = lowerFb.includes('italic') || lowerFb.includes('oblique');
                }

                // Compare fullImgData (with text) against noTextImgData (without text) inside the glyph box
                // to extract exact unblended core glyph ink color
                const xStart = Math.max(0, Math.floor(tx * pxPerPagePx));
                const xEnd = Math.min(canvasWidth - 1, Math.ceil((tx + Math.max(itemWidth, 4)) * pxPerPagePx));
                const yStart = Math.max(0, Math.floor((ty - fontSize * 0.75) * pxPerPagePx));
                const yEnd = Math.min(canvasHeight - 1, Math.ceil((ty - fontSize * 0.10) * pxPerPagePx));

                let maxDiff = 0;
                let sumBgR = 0, sumBgG = 0, sumBgB = 0, bgCount = 0;
                const fData = fullImgData.data;
                const nData = noTextImgData.data;

                for (let py = yStart; py <= yEnd; py += 2) {
                    const rowOff = py * canvasWidth;
                    for (let px = xStart; px <= xEnd; px += 2) {
                        const idx = (rowOff + px) * 4;
                        const bgR = nData[idx], bgG = nData[idx + 1], bgB = nData[idx + 2];
                        sumBgR += bgR; sumBgG += bgG; sumBgB += bgB; bgCount++;
                        const diff = Math.abs(fData[idx] - bgR) + Math.abs(fData[idx + 1] - bgG) + Math.abs(fData[idx + 2] - bgB);
                        if (diff > maxDiff) maxDiff = diff;
                    }
                }

                const avgBgR = bgCount > 0 ? sumBgR / bgCount : 255;
                const avgBgG = bgCount > 0 ? sumBgG / bgCount : 255;
                const avgBgB = bgCount > 0 ? sumBgB / bgCount : 255;
                let inkR = (avgBgR + avgBgG + avgBgB) / 3 < 128 ? 255 : 36;
                let inkG = inkR, inkB = inkR;

                if (maxDiff > 12) {
                    const threshold = Math.max(24, maxDiff * 0.65);
                    let optR = 0, optG = 0, optB = 0, samples = 0;
                    for (let py = yStart; py <= yEnd; py += 2) {
                        const rowOff = py * canvasWidth;
                        for (let px = xStart; px <= xEnd; px += 2) {
                            const idx = (rowOff + px) * 4;
                            const diff = Math.abs(fData[idx] - nData[idx]) + Math.abs(fData[idx + 1] - nData[idx + 1]) + Math.abs(fData[idx + 2] - nData[idx + 2]);
                            if (diff >= threshold) {
                                optR += fData[idx];
                                optG += fData[idx + 1];
                                optB += fData[idx + 2];
                                samples++;
                            }
                        }
                    }
                    if (samples > 0) {
                        inkR = Math.round(optR / samples);
                        inkG = Math.round(optG / samples);
                        inkB = Math.round(optB / samples);
                    }
                } else {
                    // Fallback for outline/Type3 glyph paths not rendered via fillText
                    let optR = 0, optG = 0, optB = 0, samples = 0;
                    const py = Math.floor((ty - fontSize * 0.3) * pxPerPagePx);
                    if (py >= 0 && py < canvasHeight) {
                        for (let x = 0; x < itemWidth; x += 2) {
                            const px = Math.floor((tx + x) * pxPerPagePx);
                            if (px >= 0 && px < canvasWidth) {
                                const idx = (py * canvasWidth + px) * 4;
                                const r = fData[idx], g = fData[idx + 1], b = fData[idx + 2];
                                if (Math.abs(r - avgBgR) + Math.abs(g - avgBgG) + Math.abs(b - avgBgB) > 42) {
                                    optR += r; optG += g; optB += b; samples++;
                                }
                            }
                        }
                    }
                    if (samples > 0) {
                        inkR = Math.round(optR / samples);
                        inkG = Math.round(optG / samples);
                        inkB = Math.round(optB / samples);
                    }
                    erasedRegions.push({
                        left: tx,
                        top: ty - fontSize * 0.88,
                        width: itemWidth,
                        height: fontSize * 1.18,
                        inkRGB: [inkR, inkG, inkB],
                        bgRGB: [avgBgR, avgBgG, avgBgB]
                    });
                }

                const finalColor = `rgb(${inkR}, ${inkG}, ${inkB})`;

                rawItems.push({
                    str: item.str.trim(),
                    tx,
                    ty,
                    width: itemWidth,
                    fontSize,
                    isBold: isBoldFont,
                    isItalic: isItalicFont,
                    fontFamily: detectedFontName,
                    color: finalColor,
                    inkRGB: [inkR, inkG, inkB],
                    bgRGB: [avgBgR, avgBgG, avgBgB],
                    hasEOL: Boolean(item.hasEOL)
                });
            });

            const reconstructFn = options.nativePdf ? reconstructPdfElements : reconstructPublisherElements;
            const textElements = reconstructFn(rawItems, {
                pageWidth,
                pageHeight,
                sourceCanvas: canvas,
                sourceImgData: fullImgData,
                canvasScale: pxPerPagePx,
                isPublisher: options.isPublisher !== false,
                erasedRegionsOut: erasedRegions
            });

            // Erase any promoted inline key icons (or outline fallback regions) from the text-free background canvas
            if (erasedRegions.length > 0) {
                eraseRegionsFromCanvas(bgCanvas, bgCtx, noTextImgData, erasedRegions, pxPerPagePx);
            }

            // Check if the background canvas still has non-white visual graphics (photos, cards, borders, shapes, colored backgrounds)
            let nonWhiteCount = 0;
            let totalChecked = 0;
            const d = noTextImgData.data;
            const step = 4;
            for (let y = 0; y < canvasHeight; y += step) {
                const rowOff = y * canvasWidth;
                for (let x = 0; x < canvasWidth; x += step) {
                    const idx = (rowOff + x) * 4;
                    if (d[idx] < 245 || d[idx + 1] < 245 || d[idx + 2] < 245) {
                        nonWhiteCount++;
                    }
                    totalChecked++;
                }
            }
            const nonWhiteRatio = totalChecked > 0 ? (nonWhiteCount / totalChecked) : 0;
            const hasShortcutKeys = rawItems.some(it => /^\+\s*[A-Z0-9]$/i.test(it.str.trim()));

            const backgroundElements = [];
            if (textElements.length === 0 || nonWhiteRatio > 0.0006 || (pageHasImages && !hasShortcutKeys)) {
                const imgDataUrl = bgCanvas.toDataURL('image/jpeg', 0.90);
                backgroundElements.push({
                    left: '0px',
                    top: '0px',
                    width: '100%',
                    height: '100%',
                    transform: 'none',
                    zIndex: '1',
                    type: 'box',
                    innerHTML: '',
                    imgSrc: imgDataUrl,
                    clipPath: '',
                    bg: '',
                    cropMode: false,
                    imgStyle: { width: '100%', height: '100%', position: 'absolute', pointerEvents: 'none' },
                    scaleX: '1',
                    scaleY: '1'
                });
            }

            // Include any standalone extracted images from ServerSide if present and no full-page background was added
            const standaloneImageElements = [];
            if (backgroundElements.length === 0 && options.structuredPage && Array.isArray(options.structuredPage.images)) {
                options.structuredPage.images.forEach((imgObj, idx) => {
                    if (imgObj.width > 45 || imgObj.height > 45) {
                        standaloneImageElements.push({
                            id: `pub-img-${pageNum}-${idx}`,
                            left: `${imgObj.left}px`,
                            top: `${imgObj.top}px`,
                            width: `${imgObj.width}px`,
                            height: `${imgObj.height}px`,
                            transform: 'none',
                            zIndex: String(2 + idx),
                            type: 'box',
                            innerHTML: '',
                            imgSrc: imgObj.dataUrl,
                            clipPath: '',
                            bg: '',
                            cropMode: false,
                            imgStyle: { width: '100%', height: '100%', position: 'absolute', pointerEvents: 'none' },
                            scaleX: '1',
                            scaleY: '1'
                        });
                    }
                });
            }

            return {
                pageWidth,
                pageHeight,
                elements: [...backgroundElements, ...standaloneImageElements, ...textElements]
            };
        } catch (err) {
            console.warn('processPdfPage fallback to raster canvas:', err);
            const fallbackUrl = canvas.toDataURL('image/jpeg', 0.90);
            return {
                pageWidth,
                pageHeight,
                elements: [{
                    left: '0px',
                    top: '0px',
                    width: '100%',
                    height: '100%',
                    transform: 'none',
                    zIndex: '1',
                    type: 'box',
                    innerHTML: '',
                    imgSrc: fallbackUrl,
                    clipPath: '',
                    bg: '',
                    cropMode: false,
                    imgStyle: { width: '100%', height: '100%', position: 'absolute', pointerEvents: 'none' },
                    scaleX: '1',
                    scaleY: '1'
                }]
            };
        }
    }

    /**
     * Direct parser for libmspub SVG / XML payloads (supports Phase 2, 3, & 4 synthetic & live SVG imports)
     */
    function parseLibmspubSvg(svgMarkup, options = {}) {
        const parser = new DOMParser();
        const doc = parser.parseFromString(svgMarkup, 'image/svg+xml');
        const svgRoot = doc.querySelector('svg');
        if (!svgRoot) throw new Error('Invalid SVG payload');

        const pageWidth = parseFloat(svgRoot.getAttribute('width')) || 816;
        const pageHeight = parseFloat(svgRoot.getAttribute('height')) || 1056;
        const elements = [];
        let zCounter = 2;

        // 1. Extract embedded <image> elements and complex vector groups (<g data-complex-vector="true">)
        const imageNodes = Array.from(svgRoot.querySelectorAll('image'));
        imageNodes.forEach((imgNode, idx) => {
            const x = parseFloat(imgNode.getAttribute('x')) || 0;
            const y = parseFloat(imgNode.getAttribute('y')) || 0;
            const w = parseFloat(imgNode.getAttribute('width')) || 32;
            const h = parseFloat(imgNode.getAttribute('height')) || 32;
            const href = imgNode.getAttribute('href') || imgNode.getAttribute('xlink:href') || '';
            if (href && (w > 45 || h > 45)) {
                elements.push({
                    id: `pub-svg-img-${idx}`,
                    left: `${x.toFixed(1)}px`,
                    top: `${y.toFixed(1)}px`,
                    width: `${w.toFixed(1)}px`,
                    height: `${h.toFixed(1)}px`,
                    transform: 'none',
                    zIndex: String(zCounter++),
                    type: 'box',
                    innerHTML: '',
                    imgSrc: href,
                    clipPath: '',
                    bg: '',
                    cropMode: false,
                    imgStyle: { width: '100%', height: '100%', position: 'absolute', pointerEvents: 'none' },
                    scaleX: '1',
                    scaleY: '1'
                });
            }
        });

        // Per-element fallback for complex vector groups
        const complexGroups = Array.from(svgRoot.querySelectorAll('[data-complex-vector="true"], g.complex-vector'));
        complexGroups.forEach((gNode, idx) => {
            const x = parseFloat(gNode.getAttribute('data-x') || gNode.getAttribute('x')) || 0;
            const y = parseFloat(gNode.getAttribute('data-y') || gNode.getAttribute('y')) || 0;
            const w = parseFloat(gNode.getAttribute('data-width') || gNode.getAttribute('width')) || 120;
            const h = parseFloat(gNode.getAttribute('data-height') || gNode.getAttribute('height')) || 80;
            const miniSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}">${gNode.outerHTML}</svg>`;
            const dataUrl = 'data:image/svg+xml;utf8,' + encodeURIComponent(miniSvg);
            elements.push({
                id: `pub-vec-fallback-${idx}`,
                left: `${x.toFixed(1)}px`,
                top: `${y.toFixed(1)}px`,
                width: `${w.toFixed(1)}px`,
                height: `${h.toFixed(1)}px`,
                transform: 'none',
                zIndex: String(zCounter++),
                type: 'box',
                innerHTML: '',
                imgSrc: dataUrl,
                 isImageFallback: true,
                clipPath: '',
                bg: '',
                cropMode: false,
                imgStyle: { width: '100%', height: '100%', position: 'absolute', pointerEvents: 'none' },
                scaleX: '1',
                scaleY: '1'
            });
        });

        // 2. Parse <text> and <tspan> nodes
        const textNodes = Array.from(svgRoot.querySelectorAll('text'));
        const rawTextItems = [];

        textNodes.forEach(tNode => {
            const tx = parseFloat(tNode.getAttribute('x')) || 0;
            const ty = parseFloat(tNode.getAttribute('y')) || 0;
            const fontSize = parseFloat(tNode.getAttribute('font-size')) || 18;
            const fontFamily = tNode.getAttribute('font-family') || 'Calibri';
            const fill = tNode.getAttribute('fill') || '#222222';
            const weight = (tNode.getAttribute('font-weight') || '').toLowerCase();
            const fStyle = (tNode.getAttribute('font-style') || '').toLowerCase();
            const anchor = (tNode.getAttribute('text-anchor') || '').toLowerCase();
            const explicitAlign = anchor === 'middle' ? 'center' : (anchor === 'end' ? 'right' : 'left');

            const tspans = Array.from(tNode.querySelectorAll('tspan'));
            if (tspans.length > 0) {
                const parsedSpans = [];
                let totalEstW = 0;
                tspans.forEach(ts => {
                    const txt = sanitizePublisherText(ts.textContent, ts.getAttribute('font-family') || fontFamily);
                    if (!txt) return;
                    const sFontSize = parseFloat(ts.getAttribute('font-size')) || fontSize;
                    const sWeight = (ts.getAttribute('font-weight') || weight).toLowerCase();
                    const sStyle = (ts.getAttribute('font-style') || fStyle).toLowerCase();
                    const sColor = ts.getAttribute('fill') || fill;
                    const estW = txt.length * sFontSize * 0.52;
                    parsedSpans.push({
                        str: txt,
                        sFontSize,
                        sWeight,
                        sStyle,
                        sColor,
                        sFontFamily: ts.getAttribute('font-family') || fontFamily,
                        hasExplicitX: ts.hasAttribute('x'),
                        explicitX: parseFloat(ts.getAttribute('x')),
                        sY: ts.hasAttribute('y') ? parseFloat(ts.getAttribute('y')) : ty,
                        estW
                    });
                    totalEstW += estW + 6;
                });

                let cursorX = anchor === 'middle' ? (tx - totalEstW / 2) : tx;
                parsedSpans.forEach(ps => {
                    const itemX = ps.hasExplicitX ? ps.explicitX : cursorX;
                    rawTextItems.push({
                        str: ps.str,
                        tx: itemX,
                        ty: ps.sY,
                        width: ps.estW,
                        fontSize: ps.sFontSize,
                        fontFamily: ps.sFontFamily,
                        isBold: ps.sWeight === 'bold' || Number(ps.sWeight) >= 600,
                        isItalic: ps.sStyle === 'italic' || ps.sStyle === 'oblique',
                        color: ps.sColor,
                        textAlign: explicitAlign
                    });
                    cursorX = itemX + ps.estW + 6;
                });
            } else {
                const txt = sanitizePublisherText(tNode.textContent, fontFamily);
                if (!txt || !txt.trim()) return;
                const estW = txt.trim().length * fontSize * 0.52;
                const isShortKey = /^\+\s*[A-Z0-9]$/i.test(txt.trim());
                rawTextItems.push({
                    str: txt.trim(),
                    tx: anchor === 'middle' ? (tx - estW / 2) : tx,
                    ty,
                    width: estW,
                    fontSize,
                    fontFamily,
                    isBold: weight === 'bold' || Number(weight) >= 600,
                    isItalic: fStyle === 'italic' || fStyle === 'oblique',
                    color: fill,
                    textAlign: isShortKey ? 'center' : explicitAlign
                });
            }
        });

        const reconstructedText = reconstructPublisherElements(rawTextItems, {
            pageWidth,
            pageHeight,
            isPublisher: true
        });

        return {
            title: options.title || 'Imported Publisher Document',
            pages: [{
                id: Date.now(),
                width: `${pageWidth}px`,
                height: `${pageHeight}px`,
                background: '#ffffff',
                elements: [...elements, ...reconstructedText],
                header: '',
                footer: '',
                borderStyle: 'none',
                thumb: ''
            }]
        };
    }

    /**
     * Phase 4: Sanitize and repair legacy broken .opub files on load
     * (removes full-page raster ghost text behind haloCSS text elements, merges cloned shadow layers,
     * repairs corrupted quotes/PUA symbols, and reconstructs centered/inline layouts).
     */
    function sanitizeLegacyOpubData(data) {
        if (!data || !Array.isArray(data.pages)) return data;

        data.pages.forEach(page => {
            if (!page || !Array.isArray(page.elements) || page.elements.length < 2) return;
            const pageWidth = parseFloat(page.width) || 816;
            const pageHeight = parseFloat(page.height) || 1056;

            // Detect if this page is a legacy broken .pub import:
            // Has a full-page zIndex=1 background image AND pub-el-* text elements with 8-direction white haloCSS
            // OR has duplicate offset shadow text layers
            const bgElIdx = page.elements.findIndex(el =>
                (el.imgSrc || el.isImage || el.type === 'image') &&
                (el.width === '100%' || parseFloat(el.width) >= pageWidth * 0.95) &&
                (el.height === '100%' || parseFloat(el.height) >= pageHeight * 0.95) &&
                (!el.innerHTML || !el.innerHTML.includes('contenteditable'))
            );

            const hasLegacyHaloElements = page.elements.some(el =>
                el.innerHTML &&
                (el.innerHTML.includes('2px 0 2px') || el.innerHTML.includes('2px 0px 2px')) &&
                el.innerHTML.includes('-2px -2px 2px')
            );

            const textEls = page.elements.filter((el, idx) => idx !== bgElIdx && el.innerHTML && el.innerHTML.includes('contenteditable'));
            if (textEls.length === 0) return;

            if (textEls.some(el => el.innerHTML && (el.innerHTML.includes('data-vf-font') || el.innerHTML.includes('font-variation-settings')))) {
                return;
            }

            // Check if there are legacy cloned shadow nodes even without bgElIdx
            let hasClonedShadows = false;
            if (!hasLegacyHaloElements) {
                const stripHtml = (h) => (h || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
                for (let i = 0; i < textEls.length; i++) {
                    for (let j = i + 1; j < textEls.length; j++) {
                        const tA = stripHtml(textEls[i].innerHTML);
                        const tB = stripHtml(textEls[j].innerHTML);
                        if (tA && tA === tB) {
                            const dx = parseFloat(textEls[j].left) - parseFloat(textEls[i].left);
                            const dy = parseFloat(textEls[j].top) - parseFloat(textEls[i].top);
                            const dist = Math.hypot(dx, dy);
                            if (dist >= 0.2 && dist <= 18) {
                                hasClonedShadows = true;
                                break;
                            }
                        }
                    }
                    if (hasClonedShadows) break;
                }
            }

            // Upgrade any inline <img src="data:image/svg+xml..."> or <svg viewBox="0 0 28 28"> icons inside contenteditable boxes
            const winLogoSvgData = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28"><path fill="#222222" d="M2 5.2L12.5 3.6v9.5H2V5.2zm12.2-1.9L26 1.5v11.6H14.2V3.3zM2 14.8h10.5v9.6L2 22.8v-8zm12.2 0H26v11.7l-11.8-1.8v-9.9z"/></svg>');
            const winSpanIconHtml = `<span contenteditable="false" style="display: inline-block; position: relative; width: 0.78em; height: 0.78em; vertical-align: -0.07em; margin: 0 8px 0 4px; background-image: url(&quot;${winLogoSvgData}&quot;); background-repeat: no-repeat; background-position: center; background-size: contain; -webkit-print-color-adjust: exact; print-color-adjust: exact; user-select: none;"></span>`;
            page.elements.forEach(el => {
                if (el.innerHTML && el.innerHTML.includes('contenteditable')) {
                    el.innerHTML = el.innerHTML
                        .replace(/<img[^>]+src="data:image\/svg\+xml[^"]*"[^>]*>/gi, winSpanIconHtml)
                        .replace(/<svg[^>]*viewBox="0 0 28 28"[^>]*>[\s\S]*?<\/svg>/gi, winSpanIconHtml);
                }
            });

            if (!hasLegacyHaloElements && !hasClonedShadows) return;

            // Parse text elements into rawItems for reconstructPublisherElements
            const rawItems = [];
            const nonTextEls = [];
            const hasLegacyShortcutKeys = textEls.some(el => {
                const plain = (el.innerHTML || '').replace(/<[^>]+>/g, '').trim();
                return /^\+\s*[A-Z0-9]$/i.test(plain);
            });

            page.elements.forEach((el, idx) => {
                if (idx === bgElIdx && hasLegacyHaloElements && hasLegacyShortcutKeys) {
                    // Drop the full-page ghost-text raster background on shortcut-key sheets!
                    return;
                }
                if (!el.innerHTML || !el.innerHTML.includes('contenteditable')) {
                    nonTextEls.push(el);
                    return;
                }

                const tmp = document.createElement('div');
                tmp.innerHTML = el.innerHTML;
                const outerDiv = tmp.querySelector('div') || tmp;
                const spanEl = tmp.querySelector('span') || outerDiv;
                const rawStr = tmp.textContent || '';
                if (!rawStr.trim()) return;

                const styleStr = (outerDiv.getAttribute('style') || '') + ';' + (spanEl.getAttribute('style') || '');
                const fsMatch = styleStr.match(/font-size:\s*([\d.]+)px/i);
                const colMatch = styleStr.match(/color:\s*(rgb\([^)]+\)|#[0-9a-fA-F]{3,8}|[a-zA-Z]+)/i);
                const ffMatch = styleStr.match(/font-family:\s*([^;]+)/i);
                const isBold = /font-weight:\s*(bold|[6-9]00)/i.test(styleStr);
                const isItalic = /font-style:\s*(italic|oblique)/i.test(styleStr);

                // Preserve existing native single text-shadow (if not the 8-direction white halo)
                let existingShadow = '';
                const tsMatch = styleStr.match(/text-shadow:\s*([^;]+)/i);
                if (tsMatch && !tsMatch[1].includes('-2px -2px')) {
                    existingShadow = tsMatch[1].trim();
                }

                const fontSize = fsMatch ? parseFloat(fsMatch[1]) : 24;
                const left = parseFloat(el.left) || 0;
                const top = parseFloat(el.top) || 0;
                const width = parseFloat(el.width) || (rawStr.length * fontSize * 0.55);
                const height = parseFloat(el.height) || (fontSize * 1.2);

                rawItems.push({
                    str: rawStr.trim(),
                    tx: left,
                    ty: top + fontSize * 0.85,
                    top,
                    width,
                    height,
                    fontSize,
                    fontFamily: ffMatch ? ffMatch[1].trim() : 'Calibri',
                    color: colMatch ? colMatch[1].trim() : 'rgb(36, 36, 36)',
                    isBold,
                    isItalic,
                    textShadow: existingShadow !== 'none' ? existingShadow : ''
                });
            });

            const cleanTextElements = reconstructPublisherElements(rawItems, {
                pageWidth,
                pageHeight,
                isPublisher: true
            });

            page.elements = [...nonTextEls, ...cleanTextElements];
        });

        return data;
    }

    const ODG_MM_TO_PX = 96 / 25.4;
    const ODG_PT_TO_PX = 96 / 72;
    const ODG_STANDARD_PAGE_MM = [
        { mmW: 210, mmH: 297, pxW: 794, pxH: 1123 },
        { mmW: 148, mmH: 210, pxW: 559, pxH: 794 },
        { mmW: 297, mmH: 420, pxW: 1123, pxH: 1587 },
        { mmW: 215.9, mmH: 279.4, pxW: 816, pxH: 1056 },
        { mmW: 215.9, mmH: 355.6, pxW: 816, pxH: 1344 },
        { mmW: 279.4, mmH: 431.8, pxW: 1056, pxH: 1632 },
        { mmW: 88.9, mmH: 50.8, pxW: 336, pxH: 192 }
    ];

    function escapeOdgHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function escapeOdgTextWithSpacing(str) {
        let s = escapeOdgHtml(str);
        s = s.replace(/\t/g, '&nbsp;&nbsp;&nbsp;&nbsp;');
        s = s.replace(/ {2,}/g, m => ' ' + '&nbsp;'.repeat(m.length - 1));
        return s;
    }

    function sanitizeOdgHref(href) {
        if (!href || typeof href !== 'string') return '';
        const trimmed = href.trim();
        if (/^(https?:\/\/|mailto:|tel:|#)/i.test(trimmed)) return trimmed;
        return '';
    }

    function odgMeasureToPx(mmVal, ptVal, pxVal, fallback = 0) {
        if (typeof mmVal === 'number' && !isNaN(mmVal)) return mmVal * ODG_MM_TO_PX;
        if (typeof ptVal === 'number' && !isNaN(ptVal)) return ptVal * ODG_PT_TO_PX;
        if (typeof pxVal === 'number' && !isNaN(pxVal)) return pxVal;
        const parsed = parseFloat(pxVal);
        return !isNaN(parsed) ? parsed : fallback;
    }

    function resolveOdgRectPx(item) {
        const x = odgMeasureToPx(item.xMm, item.xPt, item.left != null ? item.left : item.x, 0);
        const y = odgMeasureToPx(item.yMm, item.yPt, item.top != null ? item.top : item.y, 0);
        const w = odgMeasureToPx(item.widthMm, item.widthPt, item.width, 0);
        const h = odgMeasureToPx(item.heightMm, item.heightPt, item.height, 0);
        return { x, y, w, h };
    }

    function snapOdgPageDimensions(sp) {
        const rawMmW = (typeof sp.widthMm === 'number' && sp.widthMm > 0)
            ? sp.widthMm
            : ((typeof sp.widthPt === 'number' && sp.widthPt > 0) ? (sp.widthPt * 25.4 / 72) : 215.9);
        const rawMmH = (typeof sp.heightMm === 'number' && sp.heightMm > 0)
            ? sp.heightMm
            : ((typeof sp.heightPt === 'number' && sp.heightPt > 0) ? (sp.heightPt * 25.4 / 72) : 279.4);

        const tolMm = 1.5;
        for (const preset of ODG_STANDARD_PAGE_MM) {
            if (Math.abs(rawMmW - preset.mmW) <= tolMm && Math.abs(rawMmH - preset.mmH) <= tolMm) {
                return { width: preset.pxW, height: preset.pxH };
            }
            if (Math.abs(rawMmW - preset.mmH) <= tolMm && Math.abs(rawMmH - preset.mmW) <= tolMm) {
                return { width: preset.pxH, height: preset.pxW };
            }
        }
        return {
            width: Math.max(48, Math.round(rawMmW * ODG_MM_TO_PX)),
            height: Math.max(48, Math.round(rawMmH * ODG_MM_TO_PX))
        };
    }

    function detectStandardPageSize(widthMm, heightMm) {
        const wMm = Number(widthMm);
        const hMm = Number(heightMm);
        if (!Number.isFinite(wMm) || !Number.isFinite(hMm) || wMm <= 0 || hMm <= 0) {
            return 'Custom';
        }
        const shortSide = Math.min(wMm, hMm);
        const longSide = Math.max(wMm, hMm);
        const tolMm = 3.5;
        const specs = [
            { name: 'A4', shortMm: 210, longMm: 297 },
            { name: 'Letter', shortMm: 215.9, longMm: 279.4 },
            { name: 'Legal', shortMm: 215.9, longMm: 355.6 },
            { name: 'Tabloid', shortMm: 279.4, longMm: 431.8 },
            { name: 'A5', shortMm: 148, longMm: 210 },
            { name: 'A3', shortMm: 297, longMm: 420 }
        ];
        for (let i = 0; i < specs.length; i++) {
            const s = specs[i];
            if (Math.abs(shortSide - s.shortMm) <= tolMm && Math.abs(longSide - s.longMm) <= tolMm) {
                return s.name;
            }
        }
        return 'Custom';
    }

    function detectImportedMarginPreset(pageObjOrPages, pageWidthPx, pageHeightPx, fallbackPages) {
        const pageList = Array.isArray(pageObjOrPages)
            ? pageObjOrPages.filter(p => p && typeof p === 'object')
            : (pageObjOrPages && typeof pageObjOrPages === 'object' ? [pageObjOrPages] : []);
        const extraPages = Array.isArray(fallbackPages)
            ? fallbackPages.filter(p => p && typeof p === 'object')
            : [];
        if (pageList.length === 0 && extraPages.length === 0) return 'normal';

        const snapMmToPreset = (mmVal) => {
            if (!Number.isFinite(mmVal) || mmVal < 4) return 'none';
            if (mmVal <= 16) return 'narrow';
            if (mmVal <= 28) return 'normal';
            return 'wide';
        };

        const toMm = (val, unitHint) => {
            const n = Number(val);
            if (!Number.isFinite(n) || n <= 0) return NaN;
            if (unitHint === 'pt') return n * 25.4 / 72;
            if (unitHint === 'px') return n / ODG_MM_TO_PX;
            if (unitHint === 'in') return n * 25.4;
            return n;
        };

        // 1. Prefer explicit ODG page margins if present and positive
        const primaryPage = pageList[0] || extraPages[0];
        const explicitMm = [];
        const addSideMm = (val, unitHint) => {
            const mm = toMm(val, unitHint);
            if (Number.isFinite(mm) && mm > 0) explicitMm.push(mm);
        };
        if (primaryPage.margins && typeof primaryPage.margins === 'object') {
            const m = primaryPage.margins;
            const unitHint = String(m.unit || primaryPage.marginsUnit || '').toLowerCase();
            ['top', 'right', 'bottom', 'left'].forEach(side => {
                const cap = side.charAt(0).toUpperCase() + side.slice(1);
                if (m[`${side}Mm`] != null) addSideMm(m[`${side}Mm`], 'mm');
                else if (m[`${side}Pt`] != null) addSideMm(m[`${side}Pt`], 'pt');
                else if (m[`${side}Px`] != null) addSideMm(m[`${side}Px`], 'px');
                else if (m[`${side}In`] != null) addSideMm(m[`${side}In`], 'in');
                else if (m[side] != null) addSideMm(m[side], unitHint || 'mm');
                if (primaryPage[`margin${cap}Mm`] != null) addSideMm(primaryPage[`margin${cap}Mm`], 'mm');
            });
        } else {
            ['Top', 'Right', 'Bottom', 'Left'].forEach(cap => {
                if (primaryPage[`margin${cap}Mm`] != null) addSideMm(primaryPage[`margin${cap}Mm`], 'mm');
                else if (primaryPage[`margin${cap}Pt`] != null) addSideMm(primaryPage[`margin${cap}Pt`], 'pt');
                else if (primaryPage[`margin${cap}Px`] != null) addSideMm(primaryPage[`margin${cap}Px`], 'px');
            });
        }
        if (explicitMm.length > 0) {
            return snapMmToPreset(Math.min.apply(null, explicitMm));
        }

        const isFlattenedOrHybridPage = (pg, pw, ph) => {
            if (!pg || typeof pg !== 'object') return true;
            if (pg.isHybridFallback === true || pg.hasComplexVectors === true) return true;

            const hasOdgTextBoxes = Array.isArray(pg.textBoxes) && pg.textBoxes.length > 0;
            if (hasOdgTextBoxes) return false;

            const elems = Array.isArray(pg.elements) ? pg.elements : [];
            const hasNativeElementText = elems.some(el => el && !el.imgSrc && (el.type === 'box' || el.type === 'text' || el.type === 'wordart'));
            if (hasNativeElementText) return false;

            const odgImages = Array.isArray(pg.images) ? pg.images : [];
            if (odgImages.length === 1) {
                const r = resolveOdgRectPx(odgImages[0]);
                if (r && r.w >= pw * 0.90 && r.h >= ph * 0.90) return true;
            }
            if (elems.length === 1 && elems[0] && elems[0].imgSrc) {
                const wStr = String(elems[0].width != null ? elems[0].width : '');
                const hStr = String(elems[0].height != null ? elems[0].height : '');
                if (wStr === '100%' && hStr === '100%') return true;
                const rw = parseFloat(wStr);
                const rh = parseFloat(hStr);
                if (Number.isFinite(rw) && Number.isFinite(rh) && rw >= pw * 0.90 && rh >= ph * 0.90) return true;
            }
            return false;
        };

        const resolvePageDims = (pg) => {
            const pw = Number(pageWidthPx) || parseFloat(pg.width) || (pg.widthMm ? pg.widthMm * ODG_MM_TO_PX : 0);
            const ph = Number(pageHeightPx) || parseFloat(pg.height) || (pg.heightMm ? pg.heightMm * ODG_MM_TO_PX : 0);
            return { pw, ph };
        };

        const allCandidatePages = pageList.concat(extraPages);
        let targetPage = null;
        let pw = 0;
        let ph = 0;
        for (let i = 0; i < allCandidatePages.length; i++) {
            const candidate = allCandidatePages[i];
            const dims = resolvePageDims(candidate);
            if (!Number.isFinite(dims.pw) || !Number.isFinite(dims.ph) || dims.pw <= 0 || dims.ph <= 0) {
                continue;
            }
            if (!isFlattenedOrHybridPage(candidate, dims.pw, dims.ph)) {
                targetPage = candidate;
                pw = dims.pw;
                ph = dims.ph;
                break;
            }
        }
        if (!targetPage) return 'normal';

        // 2. Prioritize non-background text boxes; ignore decorative corner accents and isolated edge outliers
        const textBoxRects = [];
        const otherRects = [];

        if (Array.isArray(targetPage.textBoxes)) {
            targetPage.textBoxes.forEach(item => {
                if (!item || typeof item !== 'object') return;
                const r = resolveOdgRectPx(item);
                if (r && Number.isFinite(r.w) && Number.isFinite(r.h) && r.w > 0 && r.h > 0) {
                    textBoxRects.push(r);
                }
            });
        }
        [targetPage.shapes, targetPage.customShapes, targetPage.images, targetPage.tables].forEach(arr => {
            if (!Array.isArray(arr)) return;
            arr.forEach(item => {
                if (!item || typeof item !== 'object') return;
                const r = resolveOdgRectPx(item);
                if (r && Number.isFinite(r.w) && Number.isFinite(r.h) && r.w > 0 && r.h > 0) {
                    otherRects.push(r);
                }
            });
        });

        if (Array.isArray(targetPage.elements)) {
            targetPage.elements.forEach(el => {
                if (!el || typeof el !== 'object') return;
                if (el.filterAttributes && el.filterAttributes['data-is-backdrop'] === 'true') return;
                const wStr = String(el.width != null ? el.width : '');
                const hStr = String(el.height != null ? el.height : '');
                if (wStr.includes('%') || hStr.includes('%')) return;
                const rx = parseFloat(el.left != null ? el.left : el.x);
                const ry = parseFloat(el.top != null ? el.top : el.y);
                const rw = parseFloat(el.width != null ? el.width : el.w);
                const rh = parseFloat(el.height != null ? el.height : el.h);
                if (Number.isFinite(rx) && Number.isFinite(ry) && Number.isFinite(rw) && Number.isFinite(rh) && rw > 0 && rh > 0) {
                    const rect = { x: rx, y: ry, w: rw, h: rh };
                    const isTextEl = !el.imgSrc && (el.type === 'box' || el.type === 'text' || el.type === 'wordart');
                    if (isTextEl) textBoxRects.push(rect);
                    else otherRects.push(rect);
                }
            });
        }

        const isFullBleedPanel = (r) => r.w >= pw * 0.95 || r.h >= ph * 0.95;
        const nonBgText = textBoxRects.filter(r => !isFullBleedPanel(r));
        const nonBgOther = otherRects.filter(r => !isFullBleedPanel(r));
        let working = nonBgText.length > 0 ? nonBgText : nonBgOther;
        if (working.length === 0) return 'normal';

        const isTinyCornerOutlier = (r) => {
            if (r.w >= pw * 0.12 || r.h >= ph * 0.12) return false;
            const nearHoriz = Math.min(Math.max(0, r.x), Math.max(0, pw - (r.x + r.w))) < pw * 0.15;
            const nearVert = Math.min(Math.max(0, r.y), Math.max(0, ph - (r.y + r.h))) < ph * 0.15;
            return nearHoriz || nearVert;
        };
        const nonTiny = working.filter(r => !isTinyCornerOutlier(r));
        if (nonTiny.length > 0) {
            working = nonTiny;
        }

        if (working.length >= 2) {
            const calcRectMinInsetMm = (r) => {
                const pxInset = Math.min(
                    Math.max(0, r.x),
                    Math.max(0, r.y),
                    Math.max(0, pw - (r.x + r.w)),
                    Math.max(0, ph - (r.y + r.h))
                );
                return pxInset / ODG_MM_TO_PX;
            };
            const sub4 = [];
            const ge10 = [];
            working.forEach(r => {
                const mm = calcRectMinInsetMm(r);
                if (mm < 4) sub4.push(r);
                else if (mm >= 10) ge10.push(r);
            });
            if (sub4.length === 1 && ge10.length > 0 && ge10.length === working.length - 1) {
                working = ge10;
            }
        }

        let minLeft = Infinity;
        let minTop = Infinity;
        let maxRight = -Infinity;
        let maxBottom = -Infinity;
        working.forEach(r => {
            if (r.x < minLeft) minLeft = r.x;
            if (r.y < minTop) minTop = r.y;
            if (r.x + r.w > maxRight) maxRight = r.x + r.w;
            if (r.y + r.h > maxBottom) maxBottom = r.y + r.h;
        });

        const positiveInsetsPx = [minLeft, minTop, pw - maxRight, ph - maxBottom].filter(v => Number.isFinite(v) && v > 0);
        const minInsetPx = positiveInsetsPx.length > 0 ? Math.min.apply(null, positiveInsetsPx) : 0;
        const minInsetMm = minInsetPx / ODG_MM_TO_PX;
        return snapMmToPreset(minInsetMm);
    }

    function isDuplicateOdgStoryPage(sp, data) {
        if (!sp) return false;
        const hasImages = Array.isArray(sp.images) && sp.images.length > 0;
        const hasShapes = Array.isArray(sp.shapes) && sp.shapes.length > 0;
        const hasCustom = Array.isArray(sp.customShapes) && sp.customShapes.length > 0;
        const hasTables = Array.isArray(sp.tables) && sp.tables.length > 0;
        if (hasImages || hasShapes || hasCustom || hasTables || sp.hasComplexVectors === true) {
            return false;
        }
        if (sp.duplicateTextOfPageIndex !== null && sp.duplicateTextOfPageIndex !== undefined) {
            return true;
        }
        if (Array.isArray(data && data.duplicateStoryPages)) {
            return data.duplicateStoryPages.some(d =>
                d && d.pageIndex === sp.pageIndex && d.hasImages === false && d.hasShapes === false
            );
        }
        return false;
    }

    function normalizeOdgTextAlign(val) {
        if (!val) return '';
        const v = String(val).toLowerCase();
        if (v === 'start') return 'left';
        if (v === 'end') return 'right';
        if (v === 'left' || v === 'center' || v === 'right' || v === 'justify') return v;
        return '';
    }

    // Single line spacing used by LibreOffice Draw for ODG text when no explicit spacing is given
    const ODG_DEFAULT_LINE_HEIGHT = 1.14;
    let _odgImportChainTokenSeq = 0;
    // Fallback body size (11pt) when no run, paragraph, or box size is known
    const ODG_FALLBACK_FONT_PX = 11 * ODG_PT_TO_PX;

    // Returns a CSS line-height value. Percentages are converted to unitless ratios because a
    // CSS percentage line-height is resolved once against the <p> font size and then inherited
    // as a fixed pixel value by every child run, which inflates lines with smaller runs.
    function normalizeOdgLineHeight(val) {
        if (val == null || val === '') return '';
        if (typeof val === 'number') {
            return val > 0 ? String(Number(val.toFixed(3))) : '';
        }
        const s = String(val).trim();
        let m = s.match(/^([0-9]*\.?[0-9]+)%$/);
        if (m) {
            const pct = parseFloat(m[1]);
            return pct > 0 ? String(Number(((pct / 100) * ODG_DEFAULT_LINE_HEIGHT).toFixed(3))) : '';
        }
        m = s.match(/^([0-9]*\.?[0-9]+)pt$/i);
        if (m) {
            return `${(parseFloat(m[1]) * ODG_PT_TO_PX).toFixed(2)}px`;
        }
        if (/^([0-9]*\.?[0-9]+)(px|em|rem)$/i.test(s)) return s;
        if (/^([0-9]*\.?[0-9]+)$/.test(s)) {
            const ratio = parseFloat(s);
            return ratio > 0 ? String(Number(ratio.toFixed(3))) : '';
        }
        return '';
    }

    function odgRunFontPx(r) {
        if (!r) return 0;
        if (typeof r.fontSizePt === 'number' && r.fontSizePt > 0) return r.fontSizePt * ODG_PT_TO_PX;
        if (typeof r.fontSizePx === 'number' && r.fontSizePx > 0) return r.fontSizePx;
        return 0;
    }

    // Effective paragraph font size in px: largest visible run size, then any run size,
    // then the paragraph's own size. Returns 0 when nothing is known.
    function odgParagraphFontPx(p) {
        if (!p) return 0;
        const runs = Array.isArray(p.runs) ? p.runs : [];
        let maxVisible = 0;
        let maxAny = 0;
        runs.forEach(r => {
            const px = odgRunFontPx(r);
            if (!px) return;
            if (px > maxAny) maxAny = px;
            if (r && r.text != null && String(r.text).trim() && px > maxVisible) maxVisible = px;
        });
        if (maxVisible) return maxVisible;
        if (maxAny) return maxAny;
        if (typeof p.fontSizePt === 'number' && p.fontSizePt > 0) return p.fontSizePt * ODG_PT_TO_PX;
        if (typeof p.fontSizePx === 'number' && p.fontSizePx > 0) return p.fontSizePx;
        return 0;
    }

    // Dominant font size (weighted by text length) across a set of paragraphs, used as the
    // container base size so CSS line-box struts match the actual text.
    function computeOdgBaseFontPx(paragraphs, boxFontPt) {
        const weights = new Map();
        (Array.isArray(paragraphs) ? paragraphs : []).forEach(p => {
            const runs = p && Array.isArray(p.runs) ? p.runs : [];
            runs.forEach(r => {
                const px = odgRunFontPx(r);
                const len = r && r.text != null ? String(r.text).trim().length : 0;
                if (!px || !len) return;
                const key = Math.round(px * 100) / 100;
                weights.set(key, (weights.get(key) || 0) + len);
            });
        });
        let best = 0;
        let bestWeight = 0;
        weights.forEach((wgt, px) => {
            if (wgt > bestWeight) { best = px; bestWeight = wgt; }
        });
        if (best) return best;
        if (typeof boxFontPt === 'number' && boxFontPt > 0) return boxFontPt * ODG_PT_TO_PX;
        let anySize = 0;
        (Array.isArray(paragraphs) ? paragraphs : []).forEach(p => {
            const px = odgParagraphFontPx(p);
            if (px && !anySize) anySize = px;
        });
        return anySize || ODG_FALLBACK_FONT_PX;
    }

    const METRIC_COMPATIBLE_WEB_FONTS = {
        'calibri': ['Carlito'],
        'cambria': ['Caladea'],
        'arial': ['Arimo'],
        'liberation sans': ['Arimo'],
        'helvetica': ['Arimo'],
        'times new roman': ['Tinos'],
        'times': ['Tinos'],
        'liberation serif': ['Tinos'],
        'courier new': ['Cousine'],
        'courier': ['Cousine'],
        'liberation mono': ['Cousine'],
        'georgia': ['Gelasio'],
        'candara': ['Carlito', 'Calibri'],
        'corbel': ['Carlito', 'Calibri'],
        'trebuchet ms': ['Carlito', 'Calibri'],
        'gill sans': ['OP-GillSans-Fallback'],
        'gill sans mt': ['OP-GillSans-Fallback'],
        'gill sans nova': ['OP-GillSans-Fallback'],
        'gill sans mt condensed': ['OP-GillSans-Cond-Fallback', 'OP-GillSans-Fallback'],
        'gill sans condensed': ['OP-GillSans-Cond-Fallback', 'OP-GillSans-Fallback'],
        'segoe ui': ['Carlito', 'Calibri'],
        'constantia': ['Caladea', 'Gelasio'],
        'palatino': ['Caladea', 'Gelasio'],
        'palatino linotype': ['Caladea', 'Gelasio'],
        'book antiqua': ['Caladea', 'Gelasio'],
        'garamond': ['Caladea', 'Gelasio'],
        'comic sans ms': ['Comic Neue'],
        'lucida sans': ['Lucida Sans Unicode', 'Carlito', 'Open Sans'],
        'lucida sans typewriter': ['Inconsolata', 'Cousine', 'Lucida Console'],
        'elephant': ['Abril Fatface', 'Bodoni Moda', 'Playfair Display', 'Georgia'],
        'bodoni mt black': ['Abril Fatface', 'Bodoni Moda', 'Playfair Display', 'Georgia'],
        'bodoni mt poster': ['Abril Fatface', 'Bodoni Moda', 'Playfair Display', 'Georgia'],
        'rockwell extra bold': ['Arvo', 'Roboto Slab', 'Zilla Slab', 'Rockwell', 'Georgia'],
        'cooper black': ['Arvo', 'Roboto Slab', 'Zilla Slab', 'Rockwell', 'Georgia'],
        'gloucester mt extra condensed': ['Old Standard TT', 'EB Garamond', 'Tinos', 'Georgia'],
        'bernard mt condensed': ['Old Standard TT', 'EB Garamond', 'Tinos', 'Georgia'],
        'playbill': ['Old Standard TT', 'EB Garamond', 'Tinos', 'Georgia']
    };

    function classifyOfficeFontFallback(rawName) {
        const clean = String(rawName || '').trim().replace(/^["']+|["']+$/g, '').replace(/\s+/g, ' ').trim();
        if (!clean) return null;
        const low = clean.toLowerCase();

        const EXTRA_BOLD_RE = /\bextra\s*bold\b/i;
        const BOLD_DEMI_RE = /\b(bold|demi|semi\s*bold)\b/i;
        const HEAVY_SUFFIX_RE = /\b(ultra\s*bold|extra\s*bold|black|heavy|poster|fat)\b/i;

        // 1. Self-hosted Gill Sans family routing (ultra-bold, condensed, and standard 4-style)
        if (/^gill\s*sans\b/i.test(clean)) {
            if (/\b(?:ultra\s*bold|extra\s*bold|kayo)\b/i.test(low) && /\bcond(?:ensed)?\b/i.test(low)) {
                return {
                    fallbacks: ['OP-GillSans-Cond-Fallback', 'OP-GillSans-UltraBold-Fallback', 'Archivo Narrow', 'sans-serif'],
                    generic: 'sans-serif',
                    promoteWeight: true,
                    targetWeight: '900',
                    alwaysRouteMissing: true
                };
            }
            if (/\b(?:ultra\s*bold|extra\s*bold|kayo|black|heavy)\b/i.test(low)) {
                return {
                    fallbacks: ['OP-GillSans-UltraBold-Fallback', 'Archivo Black', 'Arial Black', 'sans-serif'],
                    generic: 'sans-serif',
                    promoteWeight: true,
                    targetWeight: EXTRA_BOLD_RE.test(clean) ? '800' : '900',
                    alwaysRouteMissing: true
                };
            }
            if (/\bcond(?:ensed)?\b/i.test(low) && !/\bext\s+condensed\b/i.test(low)) {
                return {
                    fallbacks: ['OP-GillSans-Cond-Fallback', 'OP-GillSans-Fallback', 'sans-serif'],
                    generic: 'sans-serif',
                    promoteWeight: false,
                    targetWeight: null,
                    alwaysRouteMissing: true
                };
            }
            return {
                fallbacks: ['OP-GillSans-Fallback', 'sans-serif'],
                generic: 'sans-serif',
                promoteWeight: false,
                targetWeight: null,
                alwaysRouteMissing: true
            };
        }

        // 2a. Fat Face & High-Contrast Display Serifs
        if (/^(?:elephant|bodoni\s+mt\s+black|bodoni\s+mt\s+poster)\b/i.test(low)) {
            return {
                fallbacks: ['Abril Fatface', 'Bodoni Moda', 'Playfair Display', 'Georgia', 'serif'],
                generic: 'serif',
                promoteWeight: true,
                targetWeight: '900',
                alwaysRouteMissing: false
            };
        }

        // 2b. Heavy Slab & Display Serifs
        if (
            /^(?:rockwell\s+extra\s*bold|cooper\s+black)\b/i.test(low) ||
            (/\b(?:rockwell|cooper|bodoni|bernard|clarendon|slab|serif)\b/i.test(low) && HEAVY_SUFFIX_RE.test(clean))
        ) {
            return {
                fallbacks: ['Arvo', 'Roboto Slab', 'Zilla Slab', 'Rockwell', 'Georgia', 'serif'],
                generic: 'serif',
                promoteWeight: true,
                targetWeight: EXTRA_BOLD_RE.test(clean) ? '800' : '900',
                alwaysRouteMissing: false
            };
        }

        // 2c. Condensed Display Serifs
        if (/^(?:gloucester\s+mt\s+extra\s*condensed|bernard\s+mt\s+condensed|playbill)\b/i.test(low)) {
            const isExplicitBold = /\b(?:bold|black)\b/i.test(low);
            return {
                fallbacks: ['Old Standard TT', 'EB Garamond', 'Tinos', 'Georgia', 'serif'],
                generic: 'serif',
                promoteWeight: isExplicitBold,
                targetWeight: isExplicitBold ? '700' : null,
                alwaysRouteMissing: false
            };
        }

        // 3. Condensed Heavy Display Sans
        if (
            /^(?:haettenschweiler|britannic\s+bold|impact|tw\s*cen\s*mt\s*condensed\s*extra\s*bold|tw\s*cen\s*mt\s*condensed|arial\s+narrow\s+bold|franklin\s+gothic\s+demi\s+cond)\b/i.test(low) ||
            (/\b(cond(?:ensed)?|narrow)\b/i.test(low) && HEAVY_SUFFIX_RE.test(clean))
        ) {
            return {
                fallbacks: ['Anton', 'Oswald', 'Arial Narrow', 'sans-serif'],
                generic: 'sans-serif',
                promoteWeight: true,
                targetWeight: EXTRA_BOLD_RE.test(clean) ? '800' : (BOLD_DEMI_RE.test(clean) ? '700' : '900'),
                alwaysRouteMissing: false
            };
        }

        // 4. Geometric Heavy Sans
        if (/^(?:century\s+gothic\s+bold|calibri\s+bold|segoe\s+ui\s+black)\b/i.test(low)) {
            return {
                fallbacks: ['Montserrat', 'Archivo Black', 'sans-serif'],
                generic: 'sans-serif',
                promoteWeight: true,
                targetWeight: BOLD_DEMI_RE.test(clean) && !/\bblack\b/i.test(low) ? '700' : '900',
                alwaysRouteMissing: false
            };
        }

        // 5. Humanist Heavy Sans
        if (/^(?:berlin\s+sans\s+fb\s+demi|trebuchet\s+ms\s+bold|eras\s+bold\s+itc|eras\s+ultra\s+itc)\b/i.test(low)) {
            return {
                fallbacks: ['OP-GillSans-UltraBold-Fallback', 'Montserrat', 'Archivo Black', 'sans-serif'],
                generic: 'sans-serif',
                promoteWeight: true,
                targetWeight: /\bultra\b/i.test(low) ? '900' : '700',
                alwaysRouteMissing: false
            };
        }

        // 6. Default Grotesque Heavy Sans (Arial Black, Franklin Gothic Heavy, Helvetica Black, etc.)
        if (HEAVY_SUFFIX_RE.test(clean)) {
            return {
                fallbacks: ['Archivo Black', 'Arial Black', 'sans-serif'],
                generic: 'sans-serif',
                promoteWeight: true,
                targetWeight: EXTRA_BOLD_RE.test(clean) ? '800' : '900',
                alwaysRouteMissing: false
            };
        }

        return null;
    }

    function resolveOdgFontFamilyStack(rawFont, genericFamily) {
        if (!rawFont) return '';
        const GENERIC_FAMILIES = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace']);
        const TRAILING_WEIGHT_STRETCH_RE = /(?:\s+(?:Extra\s*Condensed|Ultra\s*Condensed|Semi\s*Condensed|Ext\s*Condensed|Extra\s*Expanded|Ultra\s*Expanded|Semi\s*Expanded|Ultra\s*Bold|Extra\s*Bold|Semi\s*Bold|Demi\s*Bold|Extra\s*Light|Ultra\s*Light|ExtraCondensed|UltraCondensed|SemiCondensed|ExtraExpanded|UltraExpanded|SemiExpanded|UltraBold|ExtraBold|SemiBold|DemiBold|ExtraLight|UltraLight|Condensed|Narrow|Extended|Expanded|Bold|Black|Heavy|Light|Thin|Medium|Regular))+$/i;

        const cleanToken = (name) => String(name || '')
            .trim()
            .replace(/^["']+|["']+$/g, '')
            .replace(/["';<>\\]/g, '')
            .replace(/\s+/g, ' ')
            .trim();

        const formatCssFamily = (name) => {
            if (!name) return '';
            const low = name.toLowerCase();
            if (GENERIC_FAMILIES.has(low)) return low;
            return `'${name}'`;
        };

        const rawParts = String(rawFont).split(',').map(cleanToken).filter(Boolean);
        if (rawParts.length === 0) return '';

        const primaryLower = rawParts[0].toLowerCase();
        if (primaryLower === 'arial') {
            return "'Arial', 'Arimo', sans-serif";
        }
        if (primaryLower === 'liberation sans') {
            return "'Calibri', 'Carlito', 'Segoe UI', 'Arial', 'Arimo', sans-serif";
        }

        // Dedicated Gill Sans routing keeps exact Office font first and puts self-hosted fallback immediately after
        if (/^gill\s*sans\b/i.test(rawParts[0])) {
            const gillSpec = classifyOfficeFontFallback(rawParts[0]);
            if (gillSpec) {
                const gillStack = [];
                const gillSeen = new Set();
                let gillGeneric = '';
                const pushGill = (fam) => {
                    if (!fam) return;
                    const low = fam.toLowerCase();
                    if (GENERIC_FAMILIES.has(low)) {
                        if (!gillGeneric) gillGeneric = low;
                        return;
                    }
                    if (gillSeen.has(low)) return;
                    gillSeen.add(low);
                    gillStack.push(formatCssFamily(fam));
                };
                pushGill(rawParts[0]);
                gillSpec.fallbacks.forEach(pushGill);
                for (let i = 1; i < rawParts.length; i++) {
                    pushGill(rawParts[i]);
                }
                gillStack.push(gillGeneric || gillSpec.generic || 'sans-serif');
                return gillStack.join(', ');
            }
        }

        const stack = [];
        const seen = new Set();
        let deferredGeneric = '';

        const pushFamily = (familyName) => {
            if (!familyName) return;
            const low = familyName.toLowerCase();
            if (GENERIC_FAMILIES.has(low)) {
                if (!deferredGeneric) deferredGeneric = low;
                return;
            }
            if (seen.has(low)) return;
            seen.add(low);
            stack.push(formatCssFamily(familyName));
        };

        let strippedBase = '';
        rawParts.forEach((part, idx) => {
            pushFamily(part);
            if (idx === 0 && !GENERIC_FAMILIES.has(part.toLowerCase())) {
                const base = part.replace(TRAILING_WEIGHT_STRETCH_RE, '').trim();
                if (base && base.length >= 2 && base.toLowerCase() !== part.toLowerCase()) {
                    strippedBase = base;
                    pushFamily(base);
                }
            }
        });

        // Slot 3: Metric-compatible web fonts for exact name and stripped base name
        const lookupKeys = [rawParts[0].toLowerCase()];
        if (strippedBase) lookupKeys.push(strippedBase.toLowerCase());
        lookupKeys.forEach((key) => {
            const matches = METRIC_COMPATIBLE_WEB_FONTS[key];
            if (Array.isArray(matches)) {
                matches.forEach(pushFamily);
            }
        });

        // Slot 4: Legacy mapPublisherFont non-generic fallbacks as width safety net
        const primary = rawParts[0];
        if (!GENERIC_FAMILIES.has(primary.toLowerCase())) {
            const legacyStack = mapPublisherFont(primary, true);
            if (legacyStack) {
                legacyStack.split(',').map(cleanToken).filter(Boolean).forEach((entry) => {
                    if (!GENERIC_FAMILIES.has(entry.toLowerCase())) {
                        pushFamily(entry);
                    }
                });
            }
        }

        // Final generic fallback
        const genRaw = cleanToken(genericFamily).toLowerCase();
        const odfGenericMap = {
            roman: 'serif',
            serif: 'serif',
            swiss: 'sans-serif',
            'sans-serif': 'sans-serif',
            modern: 'monospace',
            monospace: 'monospace',
            script: 'cursive',
            cursive: 'cursive',
            decorative: 'fantasy',
            fantasy: 'fantasy'
        };
        let resolvedGeneric = odfGenericMap[genRaw] || deferredGeneric || '';
        if (!resolvedGeneric) {
            const primaryLow = primary.toLowerCase();
            if (/(courier|consolas|mono|typewriter)/.test(primaryLow)) {
                resolvedGeneric = 'monospace';
            } else if (/(script|brush|comic|hand|callig|cursive)/.test(primaryLow)) {
                resolvedGeneric = 'cursive';
            } else if (/(times|georgia|garamond|cambria|constantia|palatino|antiqua|baskerville|bookman|century schoolbook|caladea|elephant|gloucester|rockwell|cooper|bodoni|bernard|playbill|\bserif\b)/.test(primaryLow) && !/\bsans\b/.test(primaryLow)) {
                resolvedGeneric = 'serif';
            } else {
                resolvedGeneric = 'sans-serif';
            }
        }
        if (!seen.has(resolvedGeneric)) {
            seen.add(resolvedGeneric);
            stack.push(resolvedGeneric);
        }

        return stack.join(', ');
    }

    function buildDesktopPreservingFontStack(rawFont, genericFamily) {
        return resolveOdgFontFamilyStack(rawFont, genericFamily);
    }

    function resolveOdgFontWeight(runOrStyle, rawFontName) {
        if (!runOrStyle || typeof runOrStyle !== 'object') return 'normal';
        const fw = runOrStyle.fontWeight;
        if (typeof fw === 'number' && Number.isFinite(fw) && fw >= 100 && fw <= 900) {
            return String(Math.round(fw));
        }
        if (typeof fw === 'string' && fw.trim()) {
            const s = fw.trim().toLowerCase();
            if (/^\d{3}$/.test(s)) {
                const n = parseInt(s, 10);
                if (n >= 100 && n <= 900) return String(n);
            }
            if (s === 'bold') return '700';
            if (s === 'normal') return runOrStyle.bold === true ? '700' : 'normal';
        }
        return runOrStyle.bold === true ? '700' : 'normal';
    }

    const LOCAL_FONT_AVAILABILITY_CACHE = new Map();
    let _fontProbeCtx = null;

    function normalizeFontLookupKey(name) {
        return String(name || '')
            .trim()
            .replace(/^["']+|["']+$/g, '')
            .replace(/["';<>\\]/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .toLowerCase();
    }

    function isInDesktopSystemFontRegistry(fontName) {
        const key = normalizeFontLookupKey(fontName);
        if (!key || typeof window === 'undefined') return false;
        const sysSet = window._opDesktopSystemFontSet;
        if (sysSet instanceof Set) {
            if (sysSet.has(key)) return true;
            for (const entry of sysSet) {
                if (normalizeFontLookupKey(entry) === key) return true;
            }
        }
        const rawList = window._opRawDesktopSystemFonts;
        if (Array.isArray(rawList)) {
            for (let i = 0; i < rawList.length; i++) {
                if (normalizeFontLookupKey(rawList[i]) === key) return true;
            }
        }
        return false;
    }

    function clearLocalFontAvailabilityCache() {
        LOCAL_FONT_AVAILABILITY_CACHE.clear();
    }

    function isLocalDesktopFontAvailable(fontName) {
        const clean = String(fontName || '')
            .trim()
            .replace(/^["']+|["']+$/g, '')
            .replace(/["';<>\\]/g, '')
            .replace(/\s+/g, ' ')
            .trim();
        if (!clean) return false;
        const low = clean.toLowerCase();
        if (isInDesktopSystemFontRegistry(clean)) {
            return true;
        }
        if (LOCAL_FONT_AVAILABILITY_CACHE.has(low)) {
            return LOCAL_FONT_AVAILABILITY_CACHE.get(low);
        }
        if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
            return true;
        }
        try {
            if (!_fontProbeCtx) {
                const canvas = document.createElement('canvas');
                _fontProbeCtx = canvas && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
            }
            if (!_fontProbeCtx || typeof _fontProbeCtx.measureText !== 'function') {
                return true;
            }
            const sample = 'mmmmmmmmmmlliWWWM0123456789';
            const baselines = ['monospace', 'sans-serif', 'serif'];
            const probePrefixes = [''];
            if (/\b(?:ultra\s*bold|extra\s*bold|black|heavy|poster|fat)\b/i.test(clean)) {
                probePrefixes.push('900 ');
            } else if (/\b(?:bold|demi|semi\s*bold)\b/i.test(clean)) {
                probePrefixes.push('700 ');
            }
            if (/\b(?:extra\s*cond(?:ensed)?|ext\s*cond(?:ensed)?|ultra\s*cond(?:ensed)?)\b/i.test(clean)) {
                probePrefixes.push('extra-condensed ', 'condensed ');
            } else if (/\b(?:cond(?:ensed)?|narrow)\b/i.test(clean)) {
                probePrefixes.push('condensed ');
            }

            let available = false;
            for (let p = 0; p < probePrefixes.length && !available; p++) {
                const prefix = probePrefixes[p];
                for (let i = 0; i < baselines.length; i++) {
                    const base = baselines[i];
                    _fontProbeCtx.font = `${prefix}72px ${base}`;
                    const baseWidth = _fontProbeCtx.measureText(sample).width;
                    _fontProbeCtx.font = `${prefix}72px "${clean}", ${base}`;
                    const probeWidth = _fontProbeCtx.measureText(sample).width;
                    if (Math.abs(probeWidth - baseWidth) > 0.5) {
                        available = true;
                        break;
                    }
                }
            }
            LOCAL_FONT_AVAILABILITY_CACHE.set(low, available);
            return available;
        } catch (e) {
            return true;
        }
    }

    function resolveHeavySuffixedFontFallback(fontFamily, fontWeight, isInstalledOverride) {
        const GENERIC_FAMILIES = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace']);

        const rawStack = String(fontFamily || '').trim();
        const rawWeight = fontWeight != null && String(fontWeight).trim() !== '' ? String(fontWeight).trim() : 'normal';
        if (!rawStack) {
            return { fontFamily: rawStack, fontWeight: rawWeight };
        }

        const parts = rawStack.split(',').map(p => String(p || '').trim()).filter(Boolean);
        if (parts.length === 0) {
            return { fontFamily: rawStack, fontWeight: rawWeight };
        }

        const primaryClean = parts[0].replace(/^["']+|["']+$/g, '').replace(/\s+/g, ' ').trim();
        const spec = classifyOfficeFontFallback(primaryClean);
        if (!spec) {
            return { fontFamily: rawStack, fontWeight: rawWeight };
        }

        const isInstalled = (typeof isInstalledOverride === 'boolean')
            ? isInstalledOverride
            : isLocalDesktopFontAvailable(primaryClean);

        if (isInstalled) {
            return { fontFamily: rawStack, fontWeight: rawWeight };
        }

        const newStack = [];
        const seen = new Set();
        let deferredGeneric = '';
        const addToken = (tok) => {
            const cleanTok = String(tok || '').trim().replace(/^["']+|["']+$/g, '').trim();
            if (!cleanTok) return;
            const low = cleanTok.toLowerCase();
            if (GENERIC_FAMILIES.has(low)) {
                if (!deferredGeneric && low === spec.generic) {
                    deferredGeneric = low;
                }
                return;
            }
            if (spec.generic === 'serif' && (low === 'archivo black' || low === 'arial black')) {
                return;
            }
            if (seen.has(low)) return;
            seen.add(low);
            newStack.push(`'${cleanTok}'`);
        };

        addToken(primaryClean);
        spec.fallbacks.forEach(addToken);
        for (let i = 1; i < parts.length; i++) {
            addToken(parts[i]);
        }
        newStack.push(deferredGeneric || spec.generic || 'sans-serif');

        let resolvedWeight = rawWeight;
        if (spec.promoteWeight && spec.targetWeight) {
            const lowW = rawWeight.toLowerCase();
            const numW = /^\d{3}$/.test(lowW) ? parseInt(lowW, 10) : NaN;
            if (lowW === 'normal' || lowW === '400' || (Number.isFinite(numW) && numW <= 400)) {
                resolvedWeight = spec.targetWeight;
            }
        }

        return {
            fontFamily: newStack.join(', '),
            fontWeight: resolvedWeight
        };
    }

    const _warmedOpFallbackFonts = new Set();

    function warmUpOpFallbackFontsForPage(pageObj) {
        if (!pageObj || !Array.isArray(pageObj.elements)) return;
        if (typeof document === 'undefined' || !document.fonts || typeof document.fonts.load !== 'function') return;

        const LOAD_SPECS = {
            'OP-GillSans-UltraBold-Fallback': ['900 16px "OP-GillSans-UltraBold-Fallback"'],
            'OP-GillSans-Fallback': [
                '400 16px "OP-GillSans-Fallback"',
                'italic 400 16px "OP-GillSans-Fallback"',
                '700 16px "OP-GillSans-Fallback"',
                'italic 700 16px "OP-GillSans-Fallback"'
            ],
            'OP-GillSans-Cond-Fallback': [
                '400 16px "OP-GillSans-Cond-Fallback"',
                '700 16px "OP-GillSans-Cond-Fallback"'
            ]
        };

        const foundFamilies = new Set();
        for (let i = 0; i < pageObj.elements.length; i++) {
            const el = pageObj.elements[i];
            const html = el && typeof el.innerHTML === 'string' ? el.innerHTML : '';
            if (!html || !html.includes('OP-GillSans-')) continue;
            Object.keys(LOAD_SPECS).forEach((fam) => {
                if (html.includes(fam)) foundFamilies.add(fam);
            });
        }

        foundFamilies.forEach((fam) => {
            if (_warmedOpFallbackFonts.has(fam)) return;
            _warmedOpFallbackFonts.add(fam);
            LOAD_SPECS[fam].forEach((fontDesc) => {
                try {
                    const p = document.fonts.load(fontDesc);
                    if (p && typeof p.catch === 'function') p.catch(() => {});
                } catch (e) {}
            });
        });
    }

    const KNOWN_BUNDLED_WEB_FONTS = new Set([
        'abril fatface', 'acme', 'alex brush', 'anton', 'architects daughter', 'archivo black', 'arvo',
        'bangers', 'barlow', 'bebas neue', 'bitter', 'bodoni moda', 'bree serif', 'bungee', 'bungee shade',
        'cabin', 'cabin sketch', 'cairo', 'caveat', 'caveat brush', 'cinzel', 'cinzel decorative',
        'comfortaa', 'comic neue', 'concert one', 'cookie', 'courgette', 'creepster', 'crimson text',
        'dancing script', 'dm sans', 'dosis', 'eb garamond', 'exo 2', 'fira sans', 'fjalla one',
        'fredoka one', 'fredericka the great', 'gloria hallelujah', 'great vibes', 'heebo', 'hind',
        'ibm plex sans', 'inconsolata', 'indie flower', 'inter', 'josefin sans', 'kanit', 'karla',
        'lato', 'libre baskerville', 'lobster', 'lora', 'manrope', 'maven pro', 'merriweather', 'monoton',
        'montserrat', 'mukta', 'nanum gothic', 'noto sans', 'nunito', 'old standard tt', 'open sans',
        'orbitron', 'oswald', 'outfit', 'oxygen', 'pacifico', 'passion one', 'patrick hand',
        'permanent marker', 'playfair display', 'plus jakarta sans', 'poppins', 'press start 2p', 'prompt',
        'pt sans', 'pt serif', 'quicksand', 'rajdhani', 'raleway', 'righteous', 'roboto',
        'roboto condensed', 'roboto mono', 'roboto slab', 'rubik', 'sacramento', 'satisfy', 'schoolbell',
        'shadows into light', 'signika', 'slabo 27px', 'source code pro', 'source sans pro',
        'space grotesk', 'space mono', 'syne', 'teko', 'titillium web', 'ubuntu', 'varela round',
        'vollkorn', 'work sans', 'yanone kaffeesatz', 'zilla slab', 'arimo', 'caladea', 'carlito',
        'cousine', 'gelasio', 'tinos'
    ]);

    const OP_FALLBACK_FRIENDLY_LABELS = {
        'op-gillsans-ultrabold-fallback': 'Peace Sans',
        'op-gillsans-fallback': 'Gillius ADF No2',
        'op-gillsans-cond-fallback': 'Gillius ADF No2 Condensed'
    };

    function getFontFallbackStatus(fontFamilyOrStack, fontWeight, isInstalledOverride) {
        const GENERIC_KEYWORDS = new Set([
            'sans-serif', 'serif', 'monospace', 'cursive', 'fantasy',
            'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'ui-rounded',
            'inherit', 'initial', 'unset', 'auto', 'none'
        ]);
        const rawStack = String(fontFamilyOrStack || '').trim();
        const rawWeight = fontWeight != null && String(fontWeight).trim() !== '' ? String(fontWeight).trim() : 'normal';
        const emptyResult = {
            primaryName: '',
            isFallback: false,
            fallbackName: null,
            resolvedStack: rawStack,
            resolvedWeight: rawWeight,
            tooltip: ''
        };
        if (!rawStack) return emptyResult;

        const cleanTok = (tok) => String(tok || '')
            .replace(/&quot;/g, '"')
            .replace(/&#39;|&apos;/g, "'")
            .trim()
            .replace(/^["']+|["']+$/g, '')
            .replace(/["';<>\\]/g, '')
            .replace(/\s+/g, ' ')
            .trim();

        const rawTokens = rawStack.split(',').map(cleanTok).filter(Boolean);
        const concreteTokens = rawTokens.filter(tok => !GENERIC_KEYWORDS.has(tok.toLowerCase()));
        if (concreteTokens.length === 0) return emptyResult;

        const primaryName = concreteTokens[0];
        const primaryLow = primaryName.toLowerCase();

        let isAvailable = false;
        if (typeof isInstalledOverride === 'boolean') {
            isAvailable = isInstalledOverride;
        } else if (/^op-/i.test(primaryName)) {
            isAvailable = true;
        } else {
            let loadedInDocument = false;
            if (typeof document !== 'undefined' && document.fonts && typeof document.fonts.forEach === 'function') {
                try {
                    document.fonts.forEach((face) => {
                        if (!face || face.status !== 'loaded') return;
                        const fam = cleanTok(face.family).toLowerCase();
                        if (fam === primaryLow) loadedInDocument = true;
                    });
                } catch (e) {}
            }
            if (loadedInDocument) {
                isAvailable = true;
            } else if (typeof window !== 'undefined' && window.VariableFontsEngine && typeof window.VariableFontsEngine.isVariableFont === 'function' && window.VariableFontsEngine.isVariableFont(primaryName)) {
                isAvailable = true;
            } else if (KNOWN_BUNDLED_WEB_FONTS.has(primaryLow)) {
                isAvailable = true;
            } else if (isInDesktopSystemFontRegistry(primaryName)) {
                isAvailable = true;
            } else {
                isAvailable = isLocalDesktopFontAvailable(primaryName);
            }
        }

        const baseStack = (isAvailable && (primaryLow === 'arial' || primaryLow === 'liberation sans'))
            ? `'${primaryName}', 'Arimo', sans-serif`
            : resolveOdgFontFamilyStack(primaryName);
        const resolved = resolveHeavySuffixedFontFallback(baseStack, rawWeight, isAvailable);

        // Preserve any extra explicit concrete tokens from original input stack before generic
        const resolvedParts = String(resolved.fontFamily || '').split(',').map(cleanTok).filter(Boolean);
        const outTokens = [];
        const seen = new Set();
        let trailingGeneric = '';
        const pushOut = (tok) => {
            const c = cleanTok(tok);
            if (!c) return;
            const low = c.toLowerCase();
            if (GENERIC_KEYWORDS.has(low)) {
                if (!trailingGeneric) trailingGeneric = low;
                return;
            }
            if (seen.has(low)) return;
            seen.add(low);
            outTokens.push(`'${c}'`);
        };
        resolvedParts.forEach(pushOut);
        for (let i = 1; i < concreteTokens.length; i++) {
            pushOut(concreteTokens[i]);
        }
        outTokens.push(trailingGeneric || 'sans-serif');
        const resolvedStack = outTokens.join(', ');

        let fallbackName = null;
        if (!isAvailable) {
            const isRenderableFallbackCandidate = (cand, candLow) => {
                if (/^op-/i.test(cand)) return true;
                if (KNOWN_BUNDLED_WEB_FONTS.has(candLow)) return true;
                if (typeof window !== 'undefined' && window.VariableFontsEngine && typeof window.VariableFontsEngine.isVariableFont === 'function' && window.VariableFontsEngine.isVariableFont(cand)) {
                    return true;
                }
                if (isInDesktopSystemFontRegistry(cand)) return true;
                return isLocalDesktopFontAvailable(cand);
            };
            let firstNonGeneric = null;
            for (let i = 1; i < outTokens.length; i++) {
                const candidate = cleanTok(outTokens[i]);
                if (!candidate) continue;
                const candLow = candidate.toLowerCase();
                if (GENERIC_KEYWORDS.has(candLow) || candLow === primaryLow) continue;
                if (!firstNonGeneric) firstNonGeneric = OP_FALLBACK_FRIENDLY_LABELS[candLow] || candidate;
                if (isRenderableFallbackCandidate(candidate, candLow)) {
                    fallbackName = OP_FALLBACK_FRIENDLY_LABELS[candLow] || candidate;
                    break;
                }
            }
            if (!fallbackName && firstNonGeneric) {
                fallbackName = firstNonGeneric;
            }
        }

        const isFallback = Boolean(!isAvailable && fallbackName);
        const tooltip = isFallback
            ? `${primaryName} is not installed locally; rendering with ${fallbackName} fallback`
            : '';

        return {
            primaryName,
            isFallback,
            fallbackName: isFallback ? fallbackName : null,
            resolvedStack,
            resolvedWeight: resolved.fontWeight,
            tooltip
        };
    }

    function sanitizeOdgTextShadow(rawShadow) {
        if (!rawShadow || typeof rawShadow !== 'string') return '';
        const trimmed = rawShadow.trim();
        if (!trimmed || trimmed.length > 256) return '';
        if (/[;{}'"<>\\]|url\s*\(|expression\s*\(|var\s*\(|calc\s*\(|\/\*|\*\//i.test(trimmed)) {
            return '';
        }

        // Split layers on commas outside rgb()/rgba() parentheses
        const layers = [];
        let depth = 0;
        let start = 0;
        for (let i = 0; i < trimmed.length; i++) {
            const ch = trimmed[i];
            if (ch === '(') depth++;
            else if (ch === ')') {
                depth--;
                if (depth < 0) return '';
            } else if (ch === ',' && depth === 0) {
                layers.push(trimmed.slice(start, i).trim());
                start = i + 1;
            }
        }
        if (depth !== 0) return '';
        layers.push(trimmed.slice(start).trim());
        if (layers.length === 0 || layers.some(l => !l)) return '';

        const FORBIDDEN_COLOR_NAMES = new Set(['none', 'inherit', 'initial', 'unset', 'revert', 'url', 'expression', 'transparent']);
        const isSafeColorToken = (tok) => {
            if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(tok)) return true;
            if (/^rgba?\(\s*[0-9.%\s,/]+\s*\)$/i.test(tok)) return true;
            if (/^[a-zA-Z]{3,20}$/.test(tok) && !FORBIDDEN_COLOR_NAMES.has(tok.toLowerCase())) return true;
            return false;
        };

        const outLayers = [];
        for (let i = 0; i < layers.length; i++) {
            const tokens = layers[i].match(/rgba?\([^)]*\)|\S+/gi);
            if (!tokens || tokens.length < 2 || tokens.length > 4) return '';

            let color = '';
            const lengthTokens = [];
            for (let t = 0; t < tokens.length; t++) {
                const tok = tokens[t];
                const isEdge = t === 0 || t === tokens.length - 1;
                if (isEdge && !color && isSafeColorToken(tok)) {
                    color = tok;
                } else {
                    lengthTokens.push(tok);
                }
            }

            if (lengthTokens.length !== 2 && lengthTokens.length !== 3) return '';
            const parsedLens = [];
            for (let j = 0; j < lengthTokens.length; j++) {
                const lt = lengthTokens[j];
                if (!/^-?(?:\d+(?:\.\d+)?|\.\d+)(?:px)?$/i.test(lt)) return '';
                const hasPx = /px$/i.test(lt);
                const num = parseFloat(lt);
                if (!Number.isFinite(num)) return '';
                if (!hasPx && num !== 0) return '';
                if (num < -50 || num > 50) return '';
                if (j === 2 && num < 0) return '';
                parsedLens.push(num === 0 ? '0px' : `${Number(num.toFixed(2))}px`);
            }

            outLayers.push(color ? `${parsedLens.join(' ')} ${color}` : parsedLens.join(' '));
        }
        return outLayers.join(', ');
    }

    function buildOdgTextStrokeAndShadowCss(run, para, tb) {
        const sources = [run, para, tb];
        const pickFirstString = (keys) => {
            for (let s = 0; s < sources.length; s++) {
                const obj = sources[s];
                if (!obj || typeof obj !== 'object') continue;
                for (let k = 0; k < keys.length; k++) {
                    const val = obj[keys[k]];
                    if (val != null && String(val).trim() !== '') {
                        return String(val).trim();
                    }
                }
            }
            return '';
        };
        const pickFirstNumber = (keys) => {
            for (let s = 0; s < sources.length; s++) {
                const obj = sources[s];
                if (!obj || typeof obj !== 'object') continue;
                for (let k = 0; k < keys.length; k++) {
                    const val = obj[keys[k]];
                    if (val != null && val !== '' && Number.isFinite(Number(val))) {
                        return Number(val);
                    }
                }
            }
            return NaN;
        };

        const parts = [];
        const rawStrokeColor = pickFirstString(['textStrokeColor', 'strokeColor', 'stroke']);
        const safeStrokeColor = safeSvgColor(rawStrokeColor);
        if (safeStrokeColor && safeStrokeColor !== 'none' && safeStrokeColor !== 'transparent') {
            const rawWidthPx = pickFirstNumber(['textStrokeWidthPx', 'textStrokeWidth', 'strokeWidth']);
            let strokePx = 1.5;
            if (Number.isFinite(rawWidthPx) && rawWidthPx > 0) {
                if (rawWidthPx <= 0.2) {
                    strokePx = Number(Math.max(0.6, Math.min(0.8, rawWidthPx * 4)).toFixed(2));
                } else {
                    strokePx = Number(Math.max(1.0, Math.min(6.0, rawWidthPx * 1.6)).toFixed(2));
                }
            }
            parts.push(`-webkit-text-stroke: ${strokePx}px ${safeStrokeColor}`);
            parts.push('paint-order: stroke fill');
        }

        const rawShadow = pickFirstString(['textShadow', 'shadow']);
        const safeShadow = sanitizeOdgTextShadow(rawShadow);
        if (safeShadow) {
            parts.push(`text-shadow: ${safeShadow}`);
        }

        return parts.join('; ');
    }

    function parseOdgImageClipPolygonPct(imgItem) {
        const rawClip = imgItem && imgItem.clipPolygon;
        if (!rawClip) return null;

        let rawPoints = null;
        let rawVb = null;
        let explicitPxUnits = false;
        if (Array.isArray(rawClip) || typeof rawClip === 'string') {
            rawPoints = rawClip;
        } else if (typeof rawClip === 'object') {
            rawPoints = rawClip.points;
            rawVb = rawClip.viewBox;
            explicitPxUnits = String(rawClip.units || '').toLowerCase() === 'px';
        }
        if (!rawPoints) return null;

        const pts = [];
        if (Array.isArray(rawPoints)) {
            for (let i = 0; i < rawPoints.length; i++) {
                const pt = rawPoints[i];
                let x = NaN;
                let y = NaN;
                if (Array.isArray(pt) && pt.length >= 2) {
                    x = Number(pt[0]);
                    y = Number(pt[1]);
                } else if (pt && typeof pt === 'object') {
                    const xVal = pt.x != null ? pt.x : (pt.xMm != null ? pt.xMm : pt.xPt);
                    const yVal = pt.y != null ? pt.y : (pt.yMm != null ? pt.yMm : pt.yPt);
                    x = Number(xVal);
                    y = Number(yVal);
                }
                if (Number.isFinite(x) && Number.isFinite(y)) {
                    pts.push({ x, y });
                }
            }
        } else if (typeof rawPoints === 'string') {
            const nums = rawPoints.replace(/%/g, '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
            if (nums.length >= 6 && nums.length % 2 === 0 && nums.every(Number.isFinite)) {
                for (let i = 0; i < nums.length; i += 2) {
                    pts.push({ x: nums[i], y: nums[i + 1] });
                }
            }
        }
        if (pts.length < 3) return null;

        let vb = null;
        if (Array.isArray(rawVb) && rawVb.length === 4) {
            const nums = rawVb.map(Number);
            if (nums.every(Number.isFinite) && nums[2] > 0 && nums[3] > 0) {
                vb = { minX: nums[0], minY: nums[1], width: nums[2], height: nums[3] };
            }
        } else if (typeof rawVb === 'string' && rawVb.trim()) {
            const nums = rawVb.trim().split(/[\s,]+/).map(Number);
            if (nums.length === 4 && nums.every(Number.isFinite) && nums[2] > 0 && nums[3] > 0) {
                vb = { minX: nums[0], minY: nums[1], width: nums[2], height: nums[3] };
            }
        } else if (rawVb && typeof rawVb === 'object') {
            const minX = Number(rawVb.minX != null ? rawVb.minX : (rawVb.x != null ? rawVb.x : 0));
            const minY = Number(rawVb.minY != null ? rawVb.minY : (rawVb.y != null ? rawVb.y : 0));
            const width = Number(rawVb.width != null ? rawVb.width : rawVb.w);
            const height = Number(rawVb.height != null ? rawVb.height : rawVb.h);
            if (Number.isFinite(minX) && Number.isFinite(minY) && Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
                vb = { minX, minY, width, height };
            }
        }

        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (let i = 0; i < pts.length; i++) {
            const p = pts[i];
            if (p.x < minX) minX = p.x;
            if (p.x > maxX) maxX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.y > maxY) maxY = p.y;
        }

        let pctPts = null;
        if (vb) {
            pctPts = pts.map(p => ({
                x: ((p.x - vb.minX) / vb.width) * 100,
                y: ((p.y - vb.minY) / vb.height) * 100
            }));
        } else if (minX >= -0.05 && minY >= -0.05 && maxX <= 1.05 && maxY <= 1.05) {
            pctPts = pts.map(p => ({ x: p.x * 100, y: p.y * 100 }));
        } else if (!explicitPxUnits && minX >= -0.5 && minY >= -0.5 && maxX <= 100.5 && maxY <= 100.5) {
            pctPts = pts.map(p => ({ x: p.x, y: p.y }));
        } else {
            const rect = resolveOdgRectPx(imgItem);
            if (rect && rect.w > 0 && rect.h > 0 && minX >= -0.5 && minY >= -0.5 && maxX <= rect.w * 1.05 && maxY <= rect.h * 1.05) {
                pctPts = pts.map(p => ({ x: (p.x / rect.w) * 100, y: (p.y / rect.h) * 100 }));
            } else {
                const spanX = maxX - minX;
                const spanY = maxY - minY;
                pctPts = pts.map(p => ({
                    x: spanX === 0 ? 50 : ((p.x - minX) / spanX) * 100,
                    y: spanY === 0 ? 50 : ((p.y - minY) / spanY) * 100
                }));
            }
        }

        return pctPts.map(p => ({
            x: Number(Math.max(0, Math.min(100, p.x)).toFixed(2)),
            y: Number(Math.max(0, Math.min(100, p.y)).toFixed(2))
        }));
    }

    function buildOdgImageClipPathCss(imgItem) {
        const pctPts = parseOdgImageClipPolygonPct(imgItem);
        if (!pctPts || pctPts.length < 3) return null;
        return `polygon(${pctPts.map(p => `${p.x}% ${p.y}%`).join(', ')})`;
    }

    function buildOdgParagraphsHtml(paragraphs, defaultAlign, opts) {
        const list = Array.isArray(paragraphs) ? paragraphs : [];
        const baseFontPx = (opts && opts.baseFontPx > 0) ? opts.baseFontPx : computeOdgBaseFontPx(list);
        const tb = (opts && opts.textBox) ? opts.textBox : null;
        const isChainedBox = Boolean(opts && opts.isChainedBox);
        let lastFontPx = 0;
        let html = '';
        let openListTag = null;

        const closeListIfOpen = () => {
            if (openListTag) {
                html += `</${openListTag}>`;
                openListTag = null;
            }
        };

        for (let i = 0; i < list.length; i++) {
            const p = list[i] || {};
            const isList = Boolean(p.list && p.list.isList);
            const listTag = isList ? ((p.list.listType === 'ordered' || p.list.style === 'number' || p.list.ordered) ? 'ol' : 'ul') : null;

            if (isList) {
                if (openListTag && openListTag !== listTag) closeListIfOpen();
                if (!openListTag) {
                    const listPadPx = Math.max(18, odgMeasureToPx(p.marginLeftMm, p.marginLeftPt, p.marginLeftPx, 18));
                    html += `<${listTag} style="margin: 0; padding-left: ${listPadPx.toFixed(1)}px;">`;
                    openListTag = listTag;
                }
            } else {
                closeListIfOpen();
            }

            const pStyles = [];
            const mt = odgMeasureToPx(p.spaceBeforeMm, p.spaceBeforePt, p.spaceBeforePx, 0);
            const mb = odgMeasureToPx(p.spaceAfterMm, p.spaceAfterPt, p.spaceAfterPx, 0);
            const ml = isList ? 0 : odgMeasureToPx(p.marginLeftMm, p.marginLeftPt, p.marginLeftPx, 0);
            const mr = odgMeasureToPx(p.marginRightMm, p.marginRightPt, p.marginRightPx, 0);
            const ti = isList ? 0 : odgMeasureToPx(p.textIndentMm, p.textIndentPt, p.textIndentPx, 0);
            const align = normalizeOdgTextAlign(p.textAlign || defaultAlign);
            // Effective font size for this paragraph: own runs first, then the previous
            // paragraph (empty spacer lines), then the text box dominant size. Never the 16px default.
            let paraFontPx = odgParagraphFontPx(p);
            if (!paraFontPx) paraFontPx = lastFontPx || baseFontPx || ODG_FALLBACK_FONT_PX;
            lastFontPx = paraFontPx;
            const explicitLh = p.lineHeight != null ? normalizeOdgLineHeight(p.lineHeight) : '';
            const lh = explicitLh || (isChainedBox ? 'normal' : (paraFontPx >= 24 ? '1.02' : String(ODG_DEFAULT_LINE_HEIGHT)));

            pStyles.push(`margin-top: ${Math.max(0, mt).toFixed(2)}px`);
            pStyles.push(`margin-bottom: ${Math.max(0, mb).toFixed(2)}px`);
            if (ml > 0) pStyles.push(`margin-left: ${ml.toFixed(2)}px`);
            if (mr > 0) pStyles.push(`margin-right: ${mr.toFixed(2)}px`);
            if (ti !== 0) pStyles.push(`text-indent: ${ti.toFixed(2)}px`);
            if (align) pStyles.push(`text-align: ${align}`);
            pStyles.push(`font-size: ${paraFontPx.toFixed(2)}px`);
            pStyles.push(`line-height: ${lh}`);
            const rawParaFont = p.fontFamily || p.fontName;
            let paraStack = rawParaFont
                ? buildDesktopPreservingFontStack(rawParaFont, p.fontGeneric || p.genericFamily || p.fontGenericFamily)
                : '';
            const hasParaWeight = p.fontWeight != null && String(p.fontWeight).trim() !== '';
            let paraWeight = resolveOdgFontWeight(p, rawParaFont);
            let emitParaWeight = hasParaWeight || paraWeight !== 'normal';
            if (paraStack) {
                const heavyPara = resolveHeavySuffixedFontFallback(paraStack, paraWeight);
                paraStack = heavyPara.fontFamily;
                if (heavyPara.fontWeight !== paraWeight) {
                    paraWeight = heavyPara.fontWeight;
                    emitParaWeight = true;
                }
                pStyles.push(`font-family: ${paraStack}`);
            }
            if (emitParaWeight) {
                pStyles.push(`font-weight: ${paraWeight}`);
            }
            const paraStrokeShadowCss = buildOdgTextStrokeAndShadowCss(null, p, tb);
            if (paraStrokeShadowCss) {
                pStyles.push(paraStrokeShadowCss);
            }

            const runs = Array.isArray(p.runs) ? p.runs : [];
            let innerHtml = '';
            let hasVisibleText = false;

            if (runs.length > 0) {
                runs.forEach(r => {
                    if (!r) return;
                    const rawTxt = r.text != null ? String(r.text) : '';
                    if (!rawTxt) return;
                    hasVisibleText = true;

                    const rStyles = [];
                    const rawRunFont = r.fontFamily || r.fontName;
                    let fontStack = rawRunFont
                        ? buildDesktopPreservingFontStack(rawRunFont, r.fontGeneric || r.genericFamily || r.fontGenericFamily || p.fontGeneric || p.genericFamily || p.fontGenericFamily)
                        : '';
                    const hasExplicitWeight = r.fontWeight != null && String(r.fontWeight).trim() !== '';
                    let resolvedWeight = resolveOdgFontWeight(r, rawRunFont);
                    let emitRunWeight = hasExplicitWeight || resolvedWeight !== 'normal';
                    const effectiveRunFontStack = fontStack || paraStack;
                    if (effectiveRunFontStack) {
                        const heavyRun = resolveHeavySuffixedFontFallback(effectiveRunFontStack, resolvedWeight);
                        if (fontStack) {
                            fontStack = heavyRun.fontFamily;
                        } else if (heavyRun.fontFamily !== effectiveRunFontStack) {
                            fontStack = heavyRun.fontFamily;
                        }
                        if (heavyRun.fontWeight !== resolvedWeight) {
                            resolvedWeight = heavyRun.fontWeight;
                            emitRunWeight = true;
                        }
                    }
                    if (fontStack) {
                        rStyles.push(`font-family: ${fontStack}`);
                    }
                    if (typeof r.fontSizePt === 'number' && r.fontSizePt > 0) {
                        rStyles.push(`font-size: ${(r.fontSizePt * ODG_PT_TO_PX).toFixed(2)}px`);
                    } else if (typeof r.fontSizePx === 'number' && r.fontSizePx > 0) {
                        rStyles.push(`font-size: ${r.fontSizePx.toFixed(2)}px`);
                    }
                    if (emitRunWeight) {
                        rStyles.push(`font-weight: ${resolvedWeight}`);
                    }
                    if (r.italic) rStyles.push('font-style: italic');

                    const decs = [];
                    if (r.underline) decs.push('underline');
                    if (r.strikethrough || r.lineThrough) decs.push('line-through');
                    if (decs.length > 0) rStyles.push(`text-decoration: ${decs.join(' ')}`);

                    if (r.color) rStyles.push(`color: ${r.color}`);
                    if (r.backgroundColor && r.backgroundColor !== 'transparent' && r.backgroundColor !== 'none') {
                        rStyles.push(`background-color: ${r.backgroundColor}`);
                    }
                    if (typeof r.letterSpacingPt === 'number' && r.letterSpacingPt !== 0) {
                        rStyles.push(`letter-spacing: ${(r.letterSpacingPt * ODG_PT_TO_PX).toFixed(2)}px`);
                    }
                    const runStrokeShadowCss = buildOdgTextStrokeAndShadowCss(r, p, tb);
                    if (runStrokeShadowCss) {
                        rStyles.push(runStrokeShadowCss);
                    }

                    const spanTag = `<span${rStyles.length ? ` style="${rStyles.join('; ')}"` : ''}>${escapeOdgTextWithSpacing(rawTxt)}</span>`;
                    const safeHref = sanitizeOdgHref(r.href);
                    if (safeHref) {
                        const linkColor = r.color || '#0563c1';
                        innerHtml += `<a href="${escapeOdgHtml(safeHref)}" target="_blank" rel="noopener noreferrer" style="color: ${linkColor}; text-decoration: underline;">${spanTag}</a>`;
                    } else {
                        innerHtml += spanTag;
                    }
                });
            } else if (p.text && !p.isEmpty) {
                hasVisibleText = true;
                innerHtml = escapeOdgTextWithSpacing(String(p.text));
            }

            if (p.isEmpty || !hasVisibleText) {
                innerHtml = '<br>';
            }

            const tagName = isList ? 'li' : 'p';
            html += `<${tagName} style="${pStyles.join('; ')};">${innerHtml}</${tagName}>`;
        }

        closeListIfOpen();
        return html;
    }

    function renderOdgTextBoxElement(tb, pageWidth, pageHeight, zValue, siblingTextBoxes, chainIdMap) {
        if (!tb) return null;
        const rect = resolveOdgRectPx(tb);
        const x = Math.max(0, rect.x);
        const y = Math.max(0, rect.y);
        const rawW = Math.max(12, rect.w);
        const h = Math.max(14, rect.h);

        const isChainedBox = Boolean(tb.chainGroupId || tb.nextTextBoxId || tb.prevTextBoxId || tb.deduplicatedContinuation);
        const paragraphs = Array.isArray(tb.paragraphs) ? tb.paragraphs : [];
        const hasText = paragraphs.some(p => p && !p.isEmpty && ((p.runs && p.runs.some(r => r && r.text)) || p.text));
        const hasBg = tb.fill !== 'none' && tb.backgroundColor && tb.backgroundColor !== 'transparent' && tb.backgroundColor !== 'none';
        const hasBorder = tb.borderColor && tb.borderColor !== 'none' && Number(tb.borderWidthPt) > 0;

        if (!isChainedBox && !hasText && !hasBg && !hasBorder && !tb.text) {
            return null;
        }

        const pad = tb.padding || {};
        const padT = odgMeasureToPx(pad.topMm, pad.topPt, pad.topPx, 0);
        const padR = odgMeasureToPx(pad.rightMm, pad.rightPt, pad.rightPx, 0);
        const padB = odgMeasureToPx(pad.bottomMm, pad.bottomPt, pad.bottomPx, 0);
        const padL = odgMeasureToPx(pad.leftMm, pad.leftPt, pad.leftPx, 0);
        const horizPad = Math.max(0, padL) + Math.max(0, padR);

        // Determine selective buffer (+7.5% capped at +28px for short italic/large-font boxes, else +3.5%)
        let hasItalic = false;
        let maxFontPx = (typeof tb.fontSizePt === 'number' && tb.fontSizePt > 0) ? (tb.fontSizePt * ODG_PT_TO_PX) : 0;
        const nonEmptyAligns = [];
        paragraphs.forEach(p => {
            if (!p) return;
            const pPx = odgParagraphFontPx(p);
            if (pPx > maxFontPx) maxFontPx = pPx;
            const runs = Array.isArray(p.runs) ? p.runs : [];
            let paraHasText = Boolean(!p.isEmpty && p.text && String(p.text).trim());
            runs.forEach(r => {
                if (!r) return;
                if (r.italic) hasItalic = true;
                const rPx = odgRunFontPx(r);
                if (rPx > maxFontPx) maxFontPx = rPx;
                if (!p.isEmpty && r.text != null && String(r.text).trim()) paraHasText = true;
            });
            if (paraHasText) {
                nonEmptyAligns.push(normalizeOdgTextAlign(p.textAlign || tb.textAlign) || 'left');
            }
        });

        const isShortDisplayBox = paragraphs.length <= 3 && (hasItalic || maxFontPx >= 16);
        const baseExtraW = isShortDisplayBox
            ? Math.min(28, Math.max(rawW * 0.075, 2))
            : Math.max(rawW * 0.035, 2);
        const targetExtraW = baseExtraW + horizPad;

        const rot = Number(tb.rotationDeg) || 0;
        let leftExtra = 0;
        let rightExtra = targetExtraW;
        if (rot === 0 && nonEmptyAligns.length > 0) {
            if (nonEmptyAligns.every(a => a === 'right')) {
                leftExtra = targetExtraW;
                rightExtra = 0;
            } else if (nonEmptyAligns.every(a => a === 'center')) {
                leftExtra = targetExtraW * 0.5;
                rightExtra = targetExtraW * 0.5;
            }
        }

        // Clamp horizontal expansion at least 4px clear of overlapping left/right sibling columns and page bounds
        let minLeft = 0;
        let maxRight = Math.max(x + rawW, pageWidth);
        if (Array.isArray(siblingTextBoxes)) {
            siblingTextBoxes.forEach(other => {
                if (!other || other === tb) return;
                const o = resolveOdgRectPx(other);
                if (!(o.w > 0) || !(o.h > 0)) return;
                const verticalOverlap = o.y < (y + h) && (o.y + o.h) > y;
                if (!verticalOverlap) return;
                if (o.x >= x + rawW * 0.5) {
                    maxRight = Math.min(maxRight, o.x - 4);
                } else if ((o.x + o.w) <= x + rawW * 0.5) {
                    minLeft = Math.max(minLeft, o.x + o.w + 4);
                }
            });
        }

        const availLeft = Math.max(0, x - minLeft);
        const availRight = Math.max(0, maxRight - (x + rawW));
        const actualLeftShift = rot === 0 ? Math.min(leftExtra, availLeft) : 0;
        const actualRightGrow = Math.min(rightExtra, availRight);
        const boxLeft = x - actualLeftShift;
        const w = Math.max(Math.min(rawW, Math.max(24, pageWidth - boxLeft)), rawW + actualLeftShift + actualRightGrow);

        const vAlignRaw = String(tb.verticalAlign || '').toLowerCase();
        const isVerticalCell = !isChainedBox && (vAlignRaw === 'middle' || vAlignRaw === 'center' || vAlignRaw === 'bottom');
        const vAlignCss = vAlignRaw === 'center' ? 'middle' : vAlignRaw;

        const contentStyles = [];
        if (hasBg) contentStyles.push(`background-color: ${tb.backgroundColor}`);
        if (hasBorder) {
            const bw = Math.max(0.75, Number(tb.borderWidthPt) * ODG_PT_TO_PX);
            contentStyles.push(`border: ${bw.toFixed(2)}px solid ${tb.borderColor}`);
            contentStyles.push('box-sizing: border-box');
        }
        if (isVerticalCell) {
            contentStyles.push('display: table; table-layout: fixed; width: 100%; height: 100%');
        }

        const baseFontPx = computeOdgBaseFontPx(paragraphs, tb.fontSizePt);
        const boxDefaultLineHeight = isChainedBox ? 'normal' : String(ODG_DEFAULT_LINE_HEIGHT);

        const editStyles = [
            'outline: none',
            'word-wrap: break-word',
            'overflow-wrap: break-word',
            'box-sizing: border-box',
            `padding: ${padT.toFixed(1)}px ${padR.toFixed(1)}px ${padB.toFixed(1)}px ${padL.toFixed(1)}px`,
            'width: 100%',
            `font-size: ${baseFontPx.toFixed(2)}px`,
            `line-height: ${boxDefaultLineHeight}`
        ];
        if (isVerticalCell) {
            editStyles.push(`display: table-cell; vertical-align: ${vAlignCss}; height: 100%`);
        } else {
            editStyles.push('display: block; height: 100%');
        }
        if (isChainedBox) {
            editStyles.push('overflow: hidden');
        }

        const plainStyles = [`font-size: ${baseFontPx.toFixed(2)}px`, `line-height: ${boxDefaultLineHeight}`];
        const rawTbFont = tb.fontFamily || tb.fontName;
        let tbStack = rawTbFont
            ? buildDesktopPreservingFontStack(rawTbFont, tb.fontGeneric || tb.genericFamily || tb.fontGenericFamily)
            : '';
        const hasTbWeight = tb.fontWeight != null && String(tb.fontWeight).trim() !== '';
        let tbWeight = resolveOdgFontWeight(tb, rawTbFont);
        let emitTbWeight = hasTbWeight || tbWeight !== 'normal';
        if (tbStack) {
            const heavyTb = resolveHeavySuffixedFontFallback(tbStack, tbWeight);
            tbStack = heavyTb.fontFamily;
            if (heavyTb.fontWeight !== tbWeight) {
                tbWeight = heavyTb.fontWeight;
                emitTbWeight = true;
            }
            plainStyles.push(`font-family: ${tbStack}`);
        }
        if (emitTbWeight) {
            plainStyles.push(`font-weight: ${tbWeight}`);
        }
        const tbStrokeShadowCss = buildOdgTextStrokeAndShadowCss(null, null, tb);
        if (tbStrokeShadowCss) {
            plainStyles.push(tbStrokeShadowCss);
        }
        const plainP = plainStyles.join('; ');
        const bodyHtml = tb.deduplicatedContinuation === true
            ? ''
            : (paragraphs.length > 0
                ? buildOdgParagraphsHtml(paragraphs, tb.textAlign, { baseFontPx, textBox: tb, isChainedBox })
                : (tb.text ? `<p style="margin: 0; ${plainP};">${escapeOdgTextWithSpacing(String(tb.text))}</p>` : `<p style="margin: 0; ${plainP};"><br></p>`));

        const filterAttrs = {};
        if (tb.chainNextName) filterAttrs['data-odg-chain-next'] = String(tb.chainNextName);

        let mappedBoxId = '';
        if (isChainedBox) {
            filterAttrs['data-odg-linked-chain'] = 'true';
            const rawTbId = (tb.id != null && String(tb.id).trim() !== '') ? String(tb.id).trim() : '';
            if (rawTbId && chainIdMap && chainIdMap.has(rawTbId)) {
                mappedBoxId = chainIdMap.get(rawTbId);
            }
            if (tb.nextTextBoxId != null && chainIdMap) {
                const mappedNext = chainIdMap.get(String(tb.nextTextBoxId).trim());
                if (mappedNext) filterAttrs['data-next-box'] = mappedNext;
            }
            if (tb.prevTextBoxId != null && chainIdMap) {
                const mappedPrev = chainIdMap.get(String(tb.prevTextBoxId).trim());
                if (mappedPrev) filterAttrs['data-prev-box'] = mappedPrev;
            }
            const isChainHead = (tb.chainOrder === 0 || (!tb.prevTextBoxId && Boolean(tb.nextTextBoxId))) && !tb.deduplicatedContinuation;
            if (isChainHead && filterAttrs['data-next-box']) {
                filterAttrs['data-needs-initial-flow'] = 'true';
            }
        }

        const result = {
            left: `${boxLeft.toFixed(2)}px`,
            top: `${y.toFixed(2)}px`,
            width: `${w.toFixed(2)}px`,
            height: `${h.toFixed(2)}px`,
            transform: rot !== 0 ? `rotate(${rot}deg)` : 'none',
            zIndex: String(zValue),
            type: isChainedBox ? 'text' : 'box',
            shrinkOverflow: false,
            growFit: false,
            innerHTML: `<div style="${editStyles.join('; ')};" contenteditable="true" spellcheck="false" data-spellcheck="false" data-odg-textbox="true">${bodyHtml}</div>`,
            contentCssText: contentStyles.length ? (contentStyles.join('; ') + ';') : '',
            clipPath: '',
            bg: hasBg ? tb.backgroundColor : '',
            cropMode: false,
            filterAttributes: Object.keys(filterAttrs).length ? filterAttrs : undefined
        };
        if (mappedBoxId) {
            result.id = mappedBoxId;
        }
        return result;
    }

    function renderOdgImageElement(img, imagesMap, zValue) {
        if (!img) return { el: null, unsupported: true };
        const info = imagesMap && img.href ? imagesMap[img.href] : null;
        if (!info || info.supported === false || !info.dataUri) {
            return { el: null, unsupported: true, reason: (info && info.reason) || 'unsupported_or_missing_image' };
        }
        const rect = resolveOdgRectPx(img);
        const w = Math.max(1, rect.w);
        const h = Math.max(1, rect.h);
        const rot = Number(img.rotationDeg) || 0;
        const hasOpacity = typeof img.opacity === 'number' && img.opacity >= 0 && img.opacity < 1;

        const pctPts = parseOdgImageClipPolygonPct(img);
        const safeClipStroke = safeSvgColor(img.clipStrokeColor);
        const rawClipStrokeW = img.clipStrokeWidthPx != null
            ? Number(img.clipStrokeWidthPx)
            : (img.clipStrokeWidthPt != null ? Number(img.clipStrokeWidthPt) * ODG_PT_TO_PX : 0);

        if (pctPts && pctPts.length >= 3 && safeClipStroke && safeClipStroke !== 'none' && safeClipStroke !== 'transparent' && Number.isFinite(rawClipStrokeW) && rawClipStrokeW > 0) {
            const vbW = Number(w.toFixed(2));
            const vbH = Number(h.toFixed(2));
            const ptsAttr = pctPts.map(p => {
                const px = Number(((p.x / 100) * vbW).toFixed(2));
                const py = Number(((p.y / 100) * vbH).toFixed(2));
                return `${px},${py}`;
            }).join(' ');
            const clipId = `op_odg_imgclip_${++_odgClipSeq}`;
            const safeDataUri = escapeOdgHtml(String(info.dataUri));
            const strokeW = Number(Math.max(0.5, rawClipStrokeW).toFixed(2));
            const opStyle = hasOpacity ? ` opacity:${Math.max(0, img.opacity)};` : '';
            const unifiedSvg = `<svg viewBox="0 0 ${vbW} ${vbH}" preserveAspectRatio="none" style="width:100%; height:100%; overflow:visible; display:block;${opStyle}"><defs><clipPath id="${clipId}"><polygon points="${ptsAttr}"/></clipPath></defs><image href="${safeDataUri}" x="0" y="0" width="${vbW}" height="${vbH}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${clipId})"/><polygon class="shape-path" points="${ptsAttr}" fill="none" stroke="${safeClipStroke}" stroke-width="${strokeW}" stroke-linejoin="miter" vector-effect="non-scaling-stroke"/></svg>`;

            return {
                unsupported: false,
                el: {
                    left: `${rect.x.toFixed(2)}px`,
                    top: `${rect.y.toFixed(2)}px`,
                    width: `${w.toFixed(2)}px`,
                    height: `${h.toFixed(2)}px`,
                    transform: rot !== 0 ? `rotate(${rot}deg)` : 'none',
                    zIndex: String(zValue),
                    type: 'shape',
                    innerHTML: unifiedSvg,
                    clipPath: '',
                    bg: '',
                    cropMode: false,
                    filterAttributes: {
                        'data-odg-href': String(img.href || ''),
                        'data-odg-clipped-outlined': 'true'
                    }
                }
            };
        }

        const imgStyle = {
            width: '100%',
            height: '100%',
            top: '0px',
            left: '0px',
            position: 'absolute',
            objectFit: 'fill'
        };
        if (hasOpacity) imgStyle.opacity = String(img.opacity);
        const clipPoly = buildOdgImageClipPathCss(img);
        if (clipPoly) {
            imgStyle.clipPath = clipPoly;
            imgStyle.webkitClipPath = clipPoly;
        }

        return {
            unsupported: false,
            el: {
                left: `${rect.x.toFixed(2)}px`,
                top: `${rect.y.toFixed(2)}px`,
                width: `${w.toFixed(2)}px`,
                height: `${h.toFixed(2)}px`,
                transform: rot !== 0 ? `rotate(${rot}deg)` : 'none',
                zIndex: String(zValue),
                type: 'image',
                isImage: true,
                innerHTML: '',
                imgSrc: info.dataUri,
                altText: img.name || img.href || 'Imported image',
                clipPath: '',
                bg: '',
                cropMode: false,
                imgStyle,
                imgOpacity: hasOpacity ? String(img.opacity) : undefined,
                filterAttributes: {
                    'data-odg-href': String(img.href || '')
                }
            }
        };
    }

    function normalizeOdgPointsToViewBox(rawPoints, viewBoxStr) {
        const pts = (Array.isArray(rawPoints) ? rawPoints : []).map(pt => {
            if (Array.isArray(pt)) {
                return { x: Number(pt[0]) || 0, y: Number(pt[1]) || 0 };
            }
            const xVal = pt && (pt.x != null ? pt.x : (pt.xMm != null ? pt.xMm : pt.xPt));
            const yVal = pt && (pt.y != null ? pt.y : (pt.yMm != null ? pt.yMm : pt.yPt));
            return { x: Number(xVal) || 0, y: Number(yVal) || 0 };
        });
        if (pts.length === 0) return [];

        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        pts.forEach(p => {
            if (p.x < minX) minX = p.x;
            if (p.x > maxX) maxX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.y > maxY) maxY = p.y;
        });

        // Case 1: Already normalized in [0..1]
        if (maxX <= 1.05 && maxY <= 1.05 && minX >= -0.05 && minY >= -0.05) {
            return pts.map(p => ({ x: p.x * 100, y: p.y * 100 }));
        }

        // Case 2: Explicit SVG viewBox provided
        if (viewBoxStr) {
            const vbParts = String(viewBoxStr).trim().split(/[\s,]+/).map(Number);
            if (vbParts.length === 4 && vbParts.every(n => !isNaN(n)) && vbParts[2] > 0 && vbParts[3] > 0) {
                const [vx, vy, vw, vh] = vbParts;
                return pts.map(p => ({
                    x: ((p.x - vx) / vw) * 100,
                    y: ((p.y - vy) / vh) * 100
                }));
            }
        }

        // Case 3: Normalize directly from points bounding box into 0..100 (map zero-span axes to 50)
        const spanX = maxX - minX;
        const spanY = maxY - minY;
        return pts.map(p => ({
            x: spanX === 0 ? 50 : ((p.x - minX) / spanX) * 100,
            y: spanY === 0 ? 50 : ((p.y - minY) / spanY) * 100
        }));
    }

    function safeSvgPath(d) {
        if (d == null) return '';
        return String(d).replace(/[^0-9eE.,+\-\sMmLlHhVvCcSsQqTtAaZz]/g, '').trim();
    }

    function safeSvgPoints(pts) {
        if (pts == null) return '';
        let raw = '';
        if (Array.isArray(pts)) {
            raw = pts.map(pt => {
                if (Array.isArray(pt)) return `${Number(pt[0]) || 0},${Number(pt[1]) || 0}`;
                if (pt && typeof pt === 'object') {
                    const xVal = pt.x != null ? pt.x : (pt.xMm != null ? pt.xMm : pt.xPt);
                    const yVal = pt.y != null ? pt.y : (pt.yMm != null ? pt.yMm : pt.yPt);
                    return `${Number(xVal) || 0},${Number(yVal) || 0}`;
                }
                return String(pt);
            }).join(' ');
        } else {
            raw = String(pts);
        }
        return raw.replace(/[^0-9eE.,+\-\s]/g, '').trim();
    }

    function safeSvgColor(c) {
        if (c == null) return 'none';
        const s = String(c).trim();
        if (!s || s.toLowerCase() === 'none') return 'none';
        if (s.toLowerCase() === 'transparent') return 'transparent';
        if (/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(s)) return s;
        if (/^rgba?\(\s*[0-9.%\s,/]+\s*\)$/i.test(s)) return s;
        if (/^[a-zA-Z]+$/.test(s)) return s;
        return 'none';
    }

    function parseSvgViewBoxQuad(vb) {
        if (Array.isArray(vb) && vb.length === 4) {
            const nums = vb.map(Number);
            if (nums.every(n => !isNaN(n)) && nums[2] > 0 && nums[3] > 0) return nums;
        } else if (typeof vb === 'string' && vb.trim()) {
            const nums = vb.trim().split(/[\s,]+/).map(Number);
            if (nums.length === 4 && nums.every(n => !isNaN(n)) && nums[2] > 0 && nums[3] > 0) return nums;
        }
        return null;
    }

    function buildSvgStrokeOpacityAttrs(stroke, strokeWidth, opacity, strokeDash) {
        const parts = [];
        if (stroke !== 'none' && strokeWidth > 0) {
            parts.push(`stroke="${stroke}" stroke-width="${strokeWidth}" vector-effect="non-scaling-stroke"`);
            if (strokeDash) parts.push(`stroke-dasharray="${escapeOdgHtml(String(strokeDash))}"`);
        } else {
            parts.push('stroke="none"');
        }
        if (opacity < 1) {
            parts.push(`opacity="${opacity}"`);
        }
        return parts.join(' ');
    }

    let _odgGradSeq = 0;
    let _odgClipSeq = 0;
    let _odgShadowSeq = 0;

    function buildOdgSvgGradientDef(fillGradient, gradId) {
        if (!fillGradient || typeof fillGradient !== 'object') return null;
        const safeId = String(gradId || '').replace(/[^a-zA-Z0-9_-]/g, '');
        if (!safeId) return null;

        const startColor = safeSvgColor(fillGradient.startColor);
        const endColor = safeSvgColor(fillGradient.endColor);
        if (startColor === 'none' || startColor === 'transparent' || endColor === 'none' || endColor === 'transparent') {
            return null;
        }

        const style = String(fillGradient.style || 'linear').trim().toLowerCase();
        if (style === 'radial' || style === 'ellipsoid') {
            return `<defs><radialGradient id="${safeId}" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="${startColor}"/><stop offset="100%" stop-color="${endColor}"/></radialGradient></defs>`;
        }

        let angleDeg = 0;
        if (typeof fillGradient.angleDeg === 'number' && Number.isFinite(fillGradient.angleDeg)) {
            angleDeg = fillGradient.angleDeg;
        } else if (fillGradient.angle != null) {
            const parsedAngle = parseFloat(String(fillGradient.angle));
            if (Number.isFinite(parsedAngle)) angleDeg = parsedAngle;
        }

        const rad = (angleDeg * Math.PI) / 180;
        const dx = Math.sin(rad);
        const dy = Math.cos(rad);
        const fmtPct = (v) => (Math.abs(v - Math.round(v)) < 0.005 ? `${Math.round(v)}%` : `${v.toFixed(2)}%`);
        const x1 = fmtPct(50 - 50 * dx);
        const y1 = fmtPct(50 - 50 * dy);
        const x2 = fmtPct(50 + 50 * dx);
        const y2 = fmtPct(50 + 50 * dy);

        if (style === 'axial') {
            return `<defs><linearGradient id="${safeId}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0%" stop-color="${endColor}"/><stop offset="50%" stop-color="${startColor}"/><stop offset="100%" stop-color="${endColor}"/></linearGradient></defs>`;
        }

        return `<defs><linearGradient id="${safeId}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop offset="0%" stop-color="${startColor}"/><stop offset="100%" stop-color="${endColor}"/></linearGradient></defs>`;
    }

    function hexOrColorWithOpacity(colorStr, opacity) {
        const clean = safeSvgColor(colorStr);
        if (!clean || clean === 'none' || clean === 'transparent') return null;
        const op = Number(Math.max(0, Math.min(1, opacity)).toFixed(2));
        let m = /^#([0-9a-fA-F]{3})$/.exec(clean);
        if (m) {
            const r = parseInt(m[1][0] + m[1][0], 16);
            const g = parseInt(m[1][1] + m[1][1], 16);
            const b = parseInt(m[1][2] + m[1][2], 16);
            return `rgba(${r}, ${g}, ${b}, ${op})`;
        }
        m = /^#([0-9a-fA-F]{6})(?:[0-9a-fA-F]{2})?$/.exec(clean);
        if (m) {
            const r = parseInt(m[1].slice(0, 2), 16);
            const g = parseInt(m[1].slice(2, 4), 16);
            const b = parseInt(m[1].slice(4, 6), 16);
            return `rgba(${r}, ${g}, ${b}, ${op})`;
        }
        m = /^rgb\(\s*([^)]+)\s*\)$/i.exec(clean);
        if (m) {
            const parts = m[1].split(/[,\s/]+/).filter(Boolean).slice(0, 3);
            if (parts.length === 3) {
                return `rgba(${parts.join(', ')}, ${op})`;
            }
        }
        return clean;
    }

    function buildOdgShapeShadowSvgAndStyle(shape, shapeMarkup, vbW, vbH, shadowId, vbX, vbY) {
        if (!shape || !shape.shadow || typeof shape.shadow !== 'object') return null;
        const sh = shape.shadow;
        const shType = String(sh.type || '').toLowerCase().trim();
        if (shType !== 'perspective-below' && shType !== 'drop') return null;

        const safeColor = safeSvgColor(sh.color != null ? sh.color : '#000000');
        if (!safeColor || safeColor === 'none' || safeColor === 'transparent') return null;

        const rawOp = sh.opacity != null ? Number(sh.opacity) : 0.35;
        const opacity = Number((Number.isFinite(rawOp) ? Math.max(0.05, Math.min(1, rawOp)) : 0.35).toFixed(2));
        const rawOx = sh.offsetX != null ? Number(sh.offsetX) : 2.67;
        const rawOy = sh.offsetY != null ? Number(sh.offsetY) : 2.67;
        const rawBlur = sh.blur != null ? Number(sh.blur) : 0;
        const offsetX = Number.isFinite(rawOx) ? Math.max(-60, Math.min(60, rawOx)) : 2.67;
        const offsetY = Number.isFinite(rawOy) ? Math.max(-60, Math.min(60, rawOy)) : 2.67;
        const blur = Number.isFinite(rawBlur) ? Math.max(0, Math.min(40, rawBlur)) : 0;

        if (shType === 'perspective-below') {
            const safeShadowId = String(shadowId || '').replace(/[^a-zA-Z0-9_-]/g, '');
            if (!safeShadowId) return null;
            const safeVbX = Number.isFinite(Number(vbX)) ? Number(vbX) : 0;
            const safeVbY = Number.isFinite(Number(vbY)) ? Number(vbY) : 0;
            const safeVbW = Math.max(1, Number(vbW) || 100);
            const safeVbH = Math.max(1, Number(vbH) || 100);

            const rawScaleY = sh.scaleY != null ? Number(sh.scaleY) : 0.26;
            const scaleY = Number((Number.isFinite(rawScaleY) && rawScaleY > 0 ? Math.max(0.12, Math.min(0.45, Math.abs(rawScaleY))) : 0.26).toFixed(2));
            const vbMin = Math.min(safeVbW, safeVbH);
            const blurStd = Number((blur > 0
                ? Math.max(vbMin * 0.012, Math.min(vbMin * 0.045, vbMin * (blur / 220)))
                : (vbMin * 0.02)).toFixed(2));
            const fX = Number((safeVbX - safeVbW * 0.5).toFixed(2));
            const fY = Number((safeVbY - safeVbH * 0.5).toFixed(2));
            const fW = Number((safeVbW * 2.0).toFixed(2));
            const fH = Number((safeVbH * 2.6).toFixed(2));

            const gapVb = safeVbH * 0.02 + (offsetY > 0 ? Math.min(safeVbH * 0.08, (offsetY / 100) * safeVbH) : 0);
            const ty = Number(((safeVbY + safeVbH - safeVbH * 0.04 + gapVb) - safeVbY * scaleY).toFixed(2));
            const tx = Number((Math.abs(offsetX) > 0.5 ? Math.max(-safeVbW * 0.12, Math.min(safeVbW * 0.12, (offsetX / 150) * safeVbW)) : 0).toFixed(2));

            const shadowGeo = String(shapeMarkup || '').replace(
                /\s+(?:fill|fill-opacity|stroke|stroke-width|stroke-dasharray|stroke-linecap|stroke-linejoin|stroke-opacity|opacity|vector-effect|class)="[^"]*"/gi,
                ''
            );

            return {
                type: 'perspective-below',
                defsHtml: `<defs><filter id="${safeShadowId}" filterUnits="userSpaceOnUse" x="${fX}" y="${fY}" width="${fW}" height="${fH}"><feGaussianBlur stdDeviation="${blurStd}"/></filter></defs>`,
                shadowGroupHtml: `<g data-op-shape-shadow="perspective-below" transform="translate(${tx} ${ty}) scale(1 ${scaleY})" fill="${safeColor}" fill-opacity="${opacity}" stroke="none" filter="url(#${safeShadowId})">${shadowGeo}</g>`,
                svgFilterStyle: ''
            };
        }

        const ox = Number(Math.max(-50, Math.min(50, offsetX)).toFixed(2));
        const oy = Number(Math.max(-50, Math.min(50, offsetY)).toFixed(2));
        const blurPx = Number(Math.max(0, Math.min(40, blur > 0 ? blur : 3)).toFixed(2));
        const rgbaColor = hexOrColorWithOpacity(safeColor, opacity) || safeColor;
        return {
            type: 'drop',
            defsHtml: '',
            shadowGroupHtml: '',
            svgFilterStyle: `filter: drop-shadow(${ox}px ${oy}px ${blurPx}px ${rgbaColor});`
        };
    }

    function resolveOdgShapeShadowParts(shape, shapeMarkup, vbW, vbH, pageIdx, shapeIdx, vbX, vbY) {
        if (!shape || !shape.shadow || typeof shape.shadow !== 'object') {
            return { defsHtml: '', groupHtml: '', svgStyle: '' };
        }
        const shadowId = `op_odg_shd_${Number(pageIdx) || 0}_${Number(shapeIdx) || 0}_${++_odgShadowSeq}`;
        const shInfo = buildOdgShapeShadowSvgAndStyle(shape, shapeMarkup, vbW, vbH, shadowId, vbX, vbY);
        if (!shInfo) {
            return { defsHtml: '', groupHtml: '', svgStyle: '' };
        }
        return {
            defsHtml: shInfo.defsHtml || '',
            groupHtml: shInfo.shadowGroupHtml || '',
            svgStyle: shInfo.svgFilterStyle ? ` ${shInfo.svgFilterStyle}` : ''
        };
    }

    function renderOdgShapeElement(shape, zValue, pageIdx, shapeIdx) {
        if (!shape) return null;
        const rect = resolveOdgRectPx(shape);
        const kind = String(shape.kind || shape.shapeType || shape.type || 'rect').toLowerCase();

        // 1. Composite multi-child SVG vector clipart group (shape.type === 'compositeSvg')
        if (kind === 'compositesvg' && Array.isArray(shape.children) && shape.children.length > 0) {
            const boxX = rect.x;
            const boxY = rect.y;
            const boxW = Math.max(2, rect.w);
            const boxH = Math.max(2, rect.h);
            const parsedW = parseFloat(shape.width);
            const parsedH = parseFloat(shape.height);
            const vbW = Math.max((!isNaN(parsedW) && parsedW > 0) ? parsedW : boxW, 1);
            const vbH = Math.max((!isNaN(parsedH) && parsedH > 0) ? parsedH : boxH, 1);

            const childPieces = [];
            shape.children.forEach(child => {
                if (!child) return;
                const fill = safeSvgColor(child.fill != null ? child.fill : (child.fillColor != null ? child.fillColor : 'none'));
                const stroke = safeSvgColor(child.stroke != null ? child.stroke : (child.strokeColor != null ? child.strokeColor : 'none'));
                const strokeWidth = Number(child.strokeWidth != null ? child.strokeWidth : (child.strokeWidthPt != null ? Number(child.strokeWidthPt) * ODG_PT_TO_PX : 0)) || 0;
                const rawOp = child.opacity != null ? Number(child.opacity) : 1;
                const opacity = isNaN(rawOp) ? 1 : Math.max(0, Math.min(1, rawOp));

                if (fill === 'none' && (stroke === 'none' || strokeWidth <= 0)) {
                    return;
                }

                const strokeAttrs = buildSvgStrokeOpacityAttrs(stroke, strokeWidth, opacity, child.strokeDash);
                const tag = String(child.tag || '').toLowerCase();

                if (tag === 'path' && child.d) {
                    const cleanD = safeSvgPath(child.d);
                    if (!cleanD) return;
                    const vbQuad = parseSvgViewBoxQuad(child.viewBox) || [0, 0, Math.max(Number(child.w) || 1, 1), Math.max(Number(child.h) || 1, 1)];
                    const [cVbX, cVbY, cVbW, cVbH] = vbQuad;
                    const sx = cVbW > 0 ? ((Number(child.w) || 0) / cVbW) : 1;
                    const sy = cVbH > 0 ? ((Number(child.h) || 0) / cVbH) : 1;
                    const tx = (Number(child.dx) || 0) - cVbX * sx;
                    const ty = (Number(child.dy) || 0) - cVbY * sy;
                    childPieces.push(`<g transform="translate(${tx.toFixed(3)} ${ty.toFixed(3)}) scale(${sx.toFixed(6)} ${sy.toFixed(6)})"><path d="${cleanD}" fill="${fill}" ${strokeAttrs}/></g>`);
                } else if ((tag === 'polygon' || tag === 'polyline') && child.points) {
                    const cleanPts = safeSvgPoints(child.points);
                    if (!cleanPts) return;
                    const vbQuad = parseSvgViewBoxQuad(child.viewBox);
                    if (vbQuad) {
                        const [cVbX, cVbY, cVbW, cVbH] = vbQuad;
                        const sx = cVbW > 0 ? ((Number(child.w) || 0) / cVbW) : 1;
                        const sy = cVbH > 0 ? ((Number(child.h) || 0) / cVbH) : 1;
                        const tx = (Number(child.dx) || 0) - cVbX * sx;
                        const ty = (Number(child.dy) || 0) - cVbY * sy;
                        childPieces.push(`<g transform="translate(${tx.toFixed(3)} ${ty.toFixed(3)}) scale(${sx.toFixed(6)} ${sy.toFixed(6)})"><${tag} points="${cleanPts}" fill="${fill}" ${strokeAttrs}/></g>`);
                    } else {
                        childPieces.push(`<${tag} points="${cleanPts}" fill="${fill}" ${strokeAttrs}/>`);
                    }
                } else if (tag === 'line') {
                    const x1 = Number(child.x1) || 0;
                    const y1 = Number(child.y1) || 0;
                    const x2 = Number(child.x2) || 0;
                    const y2 = Number(child.y2) || 0;
                    childPieces.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${strokeAttrs}/>`);
                } else if (tag === 'rect') {
                    const dx = Number(child.dx) || 0;
                    const dy = Number(child.dy) || 0;
                    const cw = Number(child.w) || 0;
                    const ch = Number(child.h) || 0;
                    const rx = Number(child.rx) || 0;
                    const ry = Number(child.ry) || 0;
                    childPieces.push(`<rect x="${dx}" y="${dy}" width="${cw}" height="${ch}" rx="${rx}" ry="${ry}" fill="${fill}" ${strokeAttrs}/>`);
                } else if (tag === 'ellipse' || tag === 'circle') {
                    const cw = Number(child.w) || 0;
                    const ch = Number(child.h) || 0;
                    const cx = (Number(child.dx) || 0) + cw / 2;
                    const cy = (Number(child.dy) || 0) + ch / 2;
                    childPieces.push(`<ellipse cx="${cx}" cy="${cy}" rx="${cw / 2}" ry="${ch / 2}" fill="${fill}" ${strokeAttrs}/>`);
                }
            });

            if (childPieces.length === 0) return null;

            const groupOp = (typeof shape.opacity === 'number' && shape.opacity < 1) ? `opacity: ${Math.max(0, shape.opacity)};` : '';
            const rot = Number(shape.rotationDeg) || 0;
            const inner = `<svg preserveAspectRatio="none" viewBox="0 0 ${vbW} ${vbH}" style="width:100%; height:100%; overflow:visible; position:absolute; top:0; left:0; pointer-events:none; ${groupOp}">${childPieces.join('')}</svg>`;

            return {
                left: `${boxX.toFixed(2)}px`,
                top: `${boxY.toFixed(2)}px`,
                width: `${boxW.toFixed(2)}px`,
                height: `${boxH.toFixed(2)}px`,
                transform: rot !== 0 ? `rotate(${rot}deg)` : 'none',
                zIndex: String(zValue),
                type: 'shape',
                innerHTML: inner,
                clipPath: '',
                bg: '',
                cropMode: false,
                filterAttributes: { 'data-composite-svg': 'true' }
            };
        }

        // 2. Standalone SVG path shape (shape.type === 'path' with shape.d or shape.subpaths)
        const hasPathD = typeof shape.d === 'string' && shape.d.trim().length > 0;
        const hasSubpaths = Array.isArray(shape.subpaths) && shape.subpaths.length > 0;
        if (kind === 'path' && (hasPathD || hasSubpaths)) {
            const boxX = rect.x;
            const boxY = rect.y;
            const boxW = Math.max(2, rect.w);
            const boxH = Math.max(2, rect.h);
            const parsedW = parseFloat(shape.width);
            const parsedH = parseFloat(shape.height);
            const fallbackVbW = Math.max((!isNaN(parsedW) && parsedW > 0) ? parsedW : boxW, 1);
            const fallbackVbH = Math.max((!isNaN(parsedH) && parsedH > 0) ? parsedH : boxH, 1);
            const [vbX, vbY, vbW, vbH] = parseSvgViewBoxQuad(shape.viewBox) || [0, 0, fallbackVbW, fallbackVbH];

            const rawFill = (shape.fillColor && shape.fillColor !== 'none')
                ? shape.fillColor
                : ((shape.fill && shape.fill !== 'none' && shape.fill !== 'solid' && shape.fill !== 'gradient')
                    ? shape.fill
                    : ((shape.backgroundColor && shape.backgroundColor !== 'none' && shape.fill !== 'none') ? shape.backgroundColor : 'none'));
            let fill = safeSvgColor(rawFill);
            let gradDefsHtml = '';
            if (shape.fill !== 'none' && shape.fillGradient && typeof shape.fillGradient === 'object') {
                const gradId = `op_odg_grad_${Number(pageIdx) || 0}_${Number(shapeIdx) || 0}_${++_odgGradSeq}`;
                const defHtml = buildOdgSvgGradientDef(shape.fillGradient, gradId);
                if (defHtml) {
                    gradDefsHtml = defHtml;
                    fill = `url(#${gradId})`;
                }
            }
            const rawStroke = (shape.stroke && shape.stroke !== 'none')
                ? shape.stroke
                : ((shape.strokeColor && shape.strokeColor !== 'none') ? shape.strokeColor : 'none');
            const stroke = safeSvgColor(rawStroke);
            const strokeWidth = shape.strokeWidth != null
                ? (Number(shape.strokeWidth) || 0)
                : (shape.strokeWidthPt != null ? Math.max(0.75, Number(shape.strokeWidthPt) * ODG_PT_TO_PX) : (stroke !== 'none' ? 1.5 : 0));
            const rawOp = shape.opacity != null ? Number(shape.opacity) : 1;
            const opacity = isNaN(rawOp) ? 1 : Math.max(0, Math.min(1, rawOp));

            const hasEmbeddedParas = Array.isArray(shape.paragraphs) && shape.paragraphs.length > 0 && shape.paragraphs.some(p => p && !p.isEmpty);
            const pathPieces = [];

            if (hasSubpaths) {
                shape.subpaths.forEach(sp => {
                    if (!sp || typeof sp.d !== 'string') return;
                    const cleanD = safeSvgPath(sp.d);
                    if (!cleanD) return;
                    const useParentGrad = gradDefsHtml && (sp.fill == null || sp.fill === 'gradient');
                    const spFill = useParentGrad ? fill : safeSvgColor(sp.fill != null ? sp.fill : fill);
                    const spStroke = safeSvgColor(sp.stroke != null ? sp.stroke : stroke);
                    const spStrokeW = sp.strokeWidth != null ? (Number(sp.strokeWidth) || 0) : strokeWidth;
                    const rawSpOp = sp.opacity != null ? Number(sp.opacity) : opacity;
                    const spOpacity = isNaN(rawSpOp) ? opacity : Math.max(0, Math.min(1, rawSpOp));
                    if (spFill === 'none' && (spStroke === 'none' || spStrokeW <= 0)) return;
                    const spDash = sp.strokeDash != null ? sp.strokeDash : shape.strokeDash;
                    const spStrokeAttrs = buildSvgStrokeOpacityAttrs(spStroke, spStrokeW, spOpacity, spDash);
                    pathPieces.push(`<path d="${cleanD}" fill="${spFill}" ${spStrokeAttrs} stroke-linejoin="round" stroke-linecap="round"/>`);
                });
                if (pathPieces.length === 0 && !hasEmbeddedParas && !shape.text) {
                    return null;
                }
            } else {
                const cleanD = safeSvgPath(shape.d);
                if (!cleanD) return null;
                if (fill === 'none' && (stroke === 'none' || strokeWidth <= 0) && !hasEmbeddedParas && !shape.text) {
                    return null;
                }
                const strokeAttrs = buildSvgStrokeOpacityAttrs(stroke, strokeWidth, opacity, shape.strokeDash);
                const roundAttrs = (stroke !== 'none' && strokeWidth > 0) ? ' stroke-linejoin="round" stroke-linecap="round"' : '';
                pathPieces.push(`<path d="${cleanD}" fill="${fill}" ${strokeAttrs}${roundAttrs}/>`);
            }

            const flipParts = [];
            if (shape.flipX) flipParts.push(`translate(${(vbX * 2 + vbW).toFixed(4)} 0) scale(-1 1)`);
            if (shape.flipY) flipParts.push(`translate(0 ${(vbY * 2 + vbH).toFixed(4)}) scale(1 -1)`);
            const svgBody = flipParts.length > 0 ? `<g transform="${flipParts.join(' ')}">${pathPieces.join('')}</g>` : pathPieces.join('');

            const rot = Number(shape.rotationDeg) || 0;
            const shParts = resolveOdgShapeShadowParts(shape, svgBody, vbW, vbH, pageIdx, shapeIdx, vbX, vbY);
            let inner = `<svg preserveAspectRatio="none" viewBox="${vbX} ${vbY} ${vbW} ${vbH}" style="width:100%; height:100%; overflow:visible; position:absolute; top:0; left:0; pointer-events:none;${shParts.svgStyle}">${gradDefsHtml}${shParts.defsHtml}${shParts.groupHtml}${svgBody}</svg>`;

            if (hasEmbeddedParas) {
                inner += `<div style="position:relative; width:100%; height:100%; display:table; table-layout:fixed; padding:4px; box-sizing:border-box; z-index:2;"><div style="display:table-cell; vertical-align:middle; text-align:center; outline:none; user-select:text; -webkit-user-select:text; cursor:text;" contenteditable="true" spellcheck="false">${buildOdgParagraphsHtml(shape.paragraphs, 'center')}</div></div>`;
            } else if (shape.text) {
                inner += `<div style="position:relative; width:100%; height:100%; display:table; table-layout:fixed; padding:4px; box-sizing:border-box; z-index:2;"><div style="display:table-cell; vertical-align:middle; text-align:center; outline:none; user-select:text; -webkit-user-select:text; cursor:text;" contenteditable="true" spellcheck="false">${escapeOdgTextWithSpacing(shape.text)}</div></div>`;
            }

            return {
                left: `${boxX.toFixed(2)}px`,
                top: `${boxY.toFixed(2)}px`,
                width: `${boxW.toFixed(2)}px`,
                height: `${boxH.toFixed(2)}px`,
                transform: rot !== 0 ? `rotate(${rot}deg)` : 'none',
                zIndex: String(zValue),
                type: 'shape',
                innerHTML: inner,
                clipPath: '',
                bg: '',
                cropMode: false
            };
        }

        const strokeColor = (shape.strokeColor && shape.strokeColor !== 'none') ? shape.strokeColor : '';
        const strokeWidthPx = shape.strokeWidthPt != null ? Math.max(0.75, Number(shape.strokeWidthPt) * ODG_PT_TO_PX) : (strokeColor ? 1.5 : 0);
        const fillColor = (shape.fill === 'none' || shape.fillColor === 'none' || !shape.fillColor) ? 'none' : shape.fillColor;
        const bgOrFill = (fillColor !== 'none') ? fillColor : ((shape.backgroundColor && shape.backgroundColor !== 'none' && shape.fill !== 'none') ? shape.backgroundColor : 'none');

        let gradDefsHtml = '';
        let effectiveFill = bgOrFill;
        if (kind !== 'line' && shape.fill !== 'none' && shape.fillGradient && typeof shape.fillGradient === 'object') {
            const gradId = `op_odg_grad_${Number(pageIdx) || 0}_${Number(shapeIdx) || 0}_${++_odgGradSeq}`;
            const defHtml = buildOdgSvgGradientDef(shape.fillGradient, gradId);
            if (defHtml) {
                gradDefsHtml = defHtml;
                effectiveFill = `url(#${gradId})`;
            }
        }

        if (effectiveFill === 'none' && !strokeColor && !shape.d && !shape.svgPath && !shape.text && !(Array.isArray(shape.paragraphs) && shape.paragraphs.length)) {
            return null;
        }

        const minLineBox = Math.max(strokeWidthPx + 4, 6);
        let boxX = rect.x;
        let boxY = rect.y;
        let boxW = rect.w;
        let boxH = rect.h;

        let svgViewBox = '0 0 100 100';
        let shapeGeo = '';
        let matchedAutoShape = null;

        // Milestone 3B: Bridge standard MS-ODRAW / simple preset shapes into Parametric AutoShapes
        const hasComplexCustomGeo = !!(
            shape.isCustomPath ||
            shape.hasCustomVertices ||
            shape.clipPolygon ||
            shape.flipX ||
            shape.flipY ||
            (Array.isArray(shape.subpaths) && shape.subpaths.length > 1) ||
            kind === 'polygon' ||
            kind === 'polyline'
        );
        if (!hasComplexCustomGeo && typeof window !== 'undefined' && window.AutoShapes && typeof window.AutoShapes.fromMsospt === 'function') {
            const rawMsospt = shape.msospt != null ? shape.msospt : shape.escherMsospt;
            if (rawMsospt != null) {
                const adjList = Array.isArray(shape.escherAdjusts) ? shape.escherAdjusts : (Array.isArray(shape.adjusts) ? shape.adjusts : null);
                matchedAutoShape = window.AutoShapes.fromMsospt(rawMsospt, adjList);
            } else if (!shape.d && !shape.svgPath) {
                if (kind === 'ellipse' || kind === 'circle') {
                    matchedAutoShape = window.AutoShapes.fromMsospt(3, null);
                } else if (kind === 'rectangle' || kind === 'rect' || kind === 'round-rectangle') {
                    const maxCornerR = Math.min(Math.max(2, boxW) / 2, Math.max(2, boxH) / 2);
                    let rxTest = shape.rx != null ? Number(shape.rx)
                        : (shape.cornerRadiusPx != null ? Number(shape.cornerRadiusPx)
                            : (shape.rxPt != null ? Number(shape.rxPt) * ODG_PT_TO_PX : 0));
                    if (Number.isFinite(rxTest) && rxTest > 0.5 && maxCornerR > 0) {
                        const rNorm = Math.max(0, Math.min(1, rxTest / maxCornerR));
                        matchedAutoShape = { shapeId: 'rounded-rect', msospt: 2, adjusts: [Number(rNorm.toFixed(4))] };
                    } else {
                        matchedAutoShape = window.AutoShapes.fromMsospt(1, null);
                    }
                }
            }
        }

        const autoSpec = matchedAutoShape ? window.AutoShapes.getShape(matchedAutoShape.shapeId) : null;
        if (matchedAutoShape && autoSpec && !autoSpec.isConnector) {
            boxW = Math.max(2, boxW);
            boxH = Math.max(2, boxH);
            const rot = Number(shape.rotationDeg) || 0;
            const opStyle = (typeof shape.opacity === 'number' && shape.opacity < 1) ? `opacity: ${shape.opacity};` : '';
            const strokeAttr = strokeColor || 'none';
            const swAttr = strokeColor ? Number(strokeWidthPx.toFixed(2)) : 0;
            const dashAttrVal = shape.strokeDash ? String(shape.strokeDash) : '';
            const shParts = resolveOdgShapeShadowParts(shape, '', boxW, boxH, pageIdx, shapeIdx, 0, 0);
            let innerSvg = window.AutoShapes.buildSvgMarkup(autoSpec, boxW, boxH, matchedAutoShape.adjusts, {
                fill: autoSpec.isOpenLine ? 'none' : effectiveFill,
                stroke: strokeAttr,
                strokeWidth: swAttr,
                dasharray: dashAttrVal,
                defsHtml: gradDefsHtml + (shParts && shParts.defsHtml ? shParts.defsHtml : '')
            });
            if (opStyle || (shParts && shParts.svgStyle)) {
                innerSvg = innerSvg.replace(
                    'position:absolute; top:0; left:0;',
                    `position:absolute; top:0; left:0; ${opStyle}${shParts ? shParts.svgStyle : ''}`
                );
            }
            let inner = innerSvg;
            if (Array.isArray(shape.paragraphs) && shape.paragraphs.length > 0 && shape.paragraphs.some(p => p && !p.isEmpty)) {
                inner += `<div class="shape-text" style="position:relative; width:100%; height:100%; display:table; table-layout:fixed; padding:4px; box-sizing:border-box; z-index:2;"><div style="display:table-cell; vertical-align:middle; text-align:center; outline:none;" contenteditable="true" spellcheck="false">${buildOdgParagraphsHtml(shape.paragraphs, 'center')}</div></div>`;
            } else if (shape.text) {
                inner += `<div class="shape-text" style="position:relative; width:100%; height:100%; display:table; table-layout:fixed; padding:4px; box-sizing:border-box; z-index:2;"><div style="display:table-cell; vertical-align:middle; text-align:center; outline:none;" contenteditable="true" spellcheck="false">${escapeOdgTextWithSpacing(shape.text)}</div></div>`;
            }
            const fAttrs = {
                'data-shape-id': matchedAutoShape.shapeId,
                'data-shape-msospt': String(matchedAutoShape.msospt),
                'data-shape-adjusts': JSON.stringify(matchedAutoShape.adjusts)
            };
            if (dashAttrVal) {
                const dashNums = dashAttrVal.split(/[\s,]+/).map(Number).filter(Number.isFinite);
                if (dashNums.length >= 4) fAttrs['data-shape-dash'] = 'dash-dot';
                else if (dashNums.length >= 2) fAttrs['data-shape-dash'] = (dashNums[0] <= dashNums[1] * 0.75) ? 'dotted' : 'dashed';
                else fAttrs['data-shape-dash'] = 'dashed';
            }
            return {
                left: `${boxX.toFixed(2)}px`,
                top: `${boxY.toFixed(2)}px`,
                width: `${boxW.toFixed(2)}px`,
                height: `${boxH.toFixed(2)}px`,
                transform: rot !== 0 ? `rotate(${rot}deg)` : 'none',
                zIndex: String(zValue),
                type: 'shape',
                innerHTML: inner,
                clipPath: '',
                bg: '',
                cropMode: false,
                filterAttributes: fAttrs
            };
        }

        if (kind === 'line') {
            if (boxH < minLineBox) {
                boxY -= (minLineBox - boxH) / 2;
                boxH = minLineBox;
            }
            if (boxW < minLineBox) {
                boxX -= (minLineBox - boxW) / 2;
                boxW = minLineBox;
            }
            let normLine = null;
            if (Array.isArray(shape.points) && shape.points.length >= 2) {
                normLine = normalizeOdgPointsToViewBox([shape.points[0], shape.points[shape.points.length - 1]], shape.viewBox);
            } else if (shape.x1 != null || shape.y1 != null || shape.x2 != null || shape.y2 != null ||
                       shape.x1Mm != null || shape.y1Mm != null || shape.x2Mm != null || shape.y2Mm != null ||
                       shape.x1Pt != null || shape.y1Pt != null || shape.x2Pt != null || shape.y2Pt != null) {
                const lx1 = shape.x1 != null ? shape.x1 : (shape.x1Mm != null ? shape.x1Mm : (shape.x1Pt != null ? shape.x1Pt : 0));
                const ly1 = shape.y1 != null ? shape.y1 : (shape.y1Mm != null ? shape.y1Mm : (shape.y1Pt != null ? shape.y1Pt : 0));
                const lx2 = shape.x2 != null ? shape.x2 : (shape.x2Mm != null ? shape.x2Mm : (shape.x2Pt != null ? shape.x2Pt : (rect.w < 2 ? 0 : 1)));
                const ly2 = shape.y2 != null ? shape.y2 : (shape.y2Mm != null ? shape.y2Mm : (shape.y2Pt != null ? shape.y2Pt : (rect.h < 2 ? 0 : 1)));
                normLine = normalizeOdgPointsToViewBox([{ x: lx1, y: ly1 }, { x: lx2, y: ly2 }], shape.viewBox);
            }
            const x1 = normLine ? normLine[0].x : (rect.w < 2 ? 50 : 0);
            const y1 = normLine ? normLine[0].y : (rect.h < 2 ? 50 : 0);
            const x2 = normLine ? normLine[1].x : (rect.w < 2 ? 50 : 100);
            const y2 = normLine ? normLine[1].y : (rect.h < 2 ? 50 : 100);
            shapeGeo = `<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" />`;
        } else {
            boxW = Math.max(2, boxW);
            boxH = Math.max(2, boxH);
            if (kind === 'ellipse' || kind === 'circle') {
                shapeGeo = '<ellipse cx="50" cy="50" rx="50" ry="50" />';
            } else if ((kind === 'polygon' || kind === 'polyline') && Array.isArray(shape.points) && shape.points.length > 0) {
                const normPts = normalizeOdgPointsToViewBox(shape.points, shape.viewBox);
                const pts = normPts.map(p => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
                shapeGeo = `<${kind} points="${pts}" />`;
            } else if ((shape.d || shape.svgPath)) {
                const rawPath = String(shape.d || shape.svgPath);
                if (shape.viewBox) svgViewBox = String(shape.viewBox);
                else svgViewBox = `0 0 ${Math.max(1, boxW).toFixed(2)} ${Math.max(1, boxH).toFixed(2)}`;
                shapeGeo = `<path d="${escapeOdgHtml(rawPath)}" />`;
            } else {
                const maxCornerR = Math.min(boxW / 2, boxH / 2);
                let rxPx = shape.rx != null ? Number(shape.rx)
                    : (shape.cornerRadiusPx != null ? Number(shape.cornerRadiusPx)
                        : (shape.rxPt != null ? Number(shape.rxPt) * ODG_PT_TO_PX : NaN));
                let ryPx = shape.ry != null ? Number(shape.ry)
                    : (shape.cornerRadiusPx != null ? Number(shape.cornerRadiusPx)
                        : (shape.ryPt != null ? Number(shape.ryPt) * ODG_PT_TO_PX : NaN));
                if (!Number.isFinite(rxPx) || rxPx < 0) rxPx = Number.isFinite(ryPx) && ryPx >= 0 ? ryPx : 0;
                if (!Number.isFinite(ryPx) || ryPx < 0) ryPx = rxPx;
                rxPx = Math.min(maxCornerR, Math.max(0, rxPx));
                ryPx = Math.min(maxCornerR, Math.max(0, ryPx));
                if (rxPx > 0 || ryPx > 0) {
                    svgViewBox = `0 0 ${boxW.toFixed(2)} ${boxH.toFixed(2)}`;
                    shapeGeo = `<rect x="0" y="0" width="${boxW.toFixed(2)}" height="${boxH.toFixed(2)}" rx="${rxPx.toFixed(2)}" ry="${ryPx.toFixed(2)}" />`;
                } else {
                    shapeGeo = '<rect x="0" y="0" width="100" height="100" />';
                }
            }
        }

        const dashAttr = shape.strokeDash ? ` stroke-dasharray="${escapeOdgHtml(String(shape.strokeDash))}"` : '';
        const opStyle = (typeof shape.opacity === 'number' && shape.opacity < 1) ? `opacity: ${shape.opacity};` : '';
        const rot = Number(shape.rotationDeg) || 0;

        const [sVbX, sVbY, sVbW, sVbH] = parseSvgViewBoxQuad(svgViewBox) || [0, 0, 100, 100];
        const shParts = resolveOdgShapeShadowParts(shape, shapeGeo, sVbW, sVbH, pageIdx, shapeIdx, sVbX, sVbY);

        let inner = `<svg preserveAspectRatio="none" viewBox="${escapeOdgHtml(svgViewBox)}" style="width:100%; height:100%; overflow:visible; position:absolute; top:0; left:0; ${opStyle}${shParts.svgStyle}">${gradDefsHtml}${shParts.defsHtml}${shParts.groupHtml}<g class="shape-path" vector-effect="non-scaling-stroke" fill="${escapeOdgHtml(effectiveFill)}" stroke="${escapeOdgHtml(strokeColor || 'none')}" stroke-width="${strokeColor ? strokeWidthPx.toFixed(2) : 0}"${dashAttr}>${shapeGeo}</g></svg>`;

        if (Array.isArray(shape.paragraphs) && shape.paragraphs.length > 0 && shape.paragraphs.some(p => p && !p.isEmpty)) {
            inner += `<div style="position:relative; width:100%; height:100%; display:table; table-layout:fixed; padding:4px; box-sizing:border-box;"><div style="display:table-cell; vertical-align:middle; text-align:center; outline:none;" contenteditable="true" spellcheck="false">${buildOdgParagraphsHtml(shape.paragraphs, 'center')}</div></div>`;
        } else if (shape.text) {
            inner += `<div style="position:relative; width:100%; height:100%; display:table; table-layout:fixed; padding:4px; box-sizing:border-box;"><div style="display:table-cell; vertical-align:middle; text-align:center; outline:none;" contenteditable="true" spellcheck="false">${escapeOdgTextWithSpacing(shape.text)}</div></div>`;
        }

        return {
            left: `${boxX.toFixed(2)}px`,
            top: `${boxY.toFixed(2)}px`,
            width: `${boxW.toFixed(2)}px`,
            height: `${boxH.toFixed(2)}px`,
            transform: rot !== 0 ? `rotate(${rot}deg)` : 'none',
            zIndex: String(zValue),
            type: 'shape',
            innerHTML: inner,
            clipPath: '',
            bg: '',
            cropMode: false
        };
    }

    function resolveOdgCellBorderCss(sideVal, hasExplicitBorderInfo, fallbackCss = '1px solid #999999') {
        if (sideVal === null || sideVal === undefined || sideVal === '') {
            return hasExplicitBorderInfo ? 'none' : fallbackCss;
        }
        if (sideVal === false) return 'none';
        if (typeof sideVal === 'number') {
            if (!Number.isFinite(sideVal) || sideVal <= 0) return 'none';
            return `${sideVal.toFixed(2)}px solid #000000`;
        }
        if (typeof sideVal === 'object') {
            if (sideVal.css != null) {
                return resolveOdgCellBorderCss(sideVal.css, hasExplicitBorderInfo, fallbackCss);
            }
            const st = String(sideVal.style != null ? sideVal.style : 'solid').trim().toLowerCase();
            if (st === 'none' || st === 'hidden') return 'none';
            if (sideVal.widthPt != null && Number(sideVal.widthPt) <= 0) return 'none';
            if (sideVal.widthPx != null && Number(sideVal.widthPx) <= 0) return 'none';
            let wStr = '';
            if (sideVal.widthPx != null && Number.isFinite(Number(sideVal.widthPx))) {
                wStr = `${Number(sideVal.widthPx)}px`;
            } else if (sideVal.widthPt != null && Number.isFinite(Number(sideVal.widthPt))) {
                wStr = `${Number(sideVal.widthPt)}pt`;
            } else if (sideVal.width != null) {
                const rawW = String(sideVal.width).trim().toLowerCase();
                if (!rawW || /^0(?:\.0+)?(?:px|pt|cm|mm|in|em|rem|%)?$/.test(rawW)) return 'none';
                wStr = rawW;
            } else {
                wStr = '1px';
            }
            const col = String(sideVal.color != null ? sideVal.color : '#000000').trim();
            if (!col || col.toLowerCase() === 'none' || col.toLowerCase() === 'transparent') return 'none';
            return `${wStr} ${st || 'solid'} ${col}`;
        }

        const rawStr = String(sideVal).trim();
        if (!rawStr) return hasExplicitBorderInfo ? 'none' : fallbackCss;
        const low = rawStr.toLowerCase();
        if (low === 'none' || low === 'hidden' || /^0(?:\.0+)?(?:px|pt|cm|mm|in|em|rem|%)?$/.test(low)) {
            return 'none';
        }
        if (/\b(?:none|hidden)\b/i.test(low)) return 'none';
        if (/^0(?:\.0+)?(?:px|pt|cm|mm|in|em|rem|%)?(?:\s|$)/i.test(low)) return 'none';
        return rawStr;
    }

    function renderOdgTableElement(tbl, zValue) {
        if (!tbl || !Array.isArray(tbl.rows) || tbl.rows.length === 0) return null;
        const rect = resolveOdgRectPx(tbl);
        const w = Math.max(40, rect.w);
        const h = Math.max(20, rect.h);

        let colgroupHtml = '';
        if (Array.isArray(tbl.colWidthsMm) && tbl.colWidthsMm.length > 0) {
            const totalMm = tbl.colWidthsMm.reduce((a, b) => a + (Number(b) || 0), 0) || 1;
            colgroupHtml = '<colgroup>' + tbl.colWidthsMm.map(cw => `<col style="width:${(((Number(cw) || 0) / totalMm) * 100).toFixed(2)}%">`).join('') + '</colgroup>';
        }

        const hasServerBorderMeta =
            Object.prototype.hasOwnProperty.call(tbl, 'borderless') ||
            Object.prototype.hasOwnProperty.call(tbl, 'borderColor') ||
            Object.prototype.hasOwnProperty.call(tbl, 'borderWidthPt');

        const hasTableExplicitBorder = Boolean(
            hasServerBorderMeta ||
            tbl.borderless ||
            tbl.hasExplicitBorders ||
            tbl.hasExplicitBorderInfo ||
            tbl.border != null ||
            tbl.borders != null
        );
        let anyCellExplicitBorder = hasTableExplicitBorder;
        if (!anyCellExplicitBorder) {
            for (let rIdx = 0; rIdx < tbl.rows.length && !anyCellExplicitBorder; rIdx++) {
                const cells = Array.isArray(tbl.rows[rIdx] && tbl.rows[rIdx].cells) ? tbl.rows[rIdx].cells : [];
                for (let cIdx = 0; cIdx < cells.length; cIdx++) {
                    const c = cells[cIdx];
                    if (!c || c.covered) continue;
                    if (c.borderless || c.hasExplicitBorder || c.hasExplicitBorders ||
                        c.border != null || c.borders != null ||
                        c.borderTop != null || c.borderRight != null ||
                        c.borderBottom != null || c.borderLeft != null) {
                        anyCellExplicitBorder = true;
                        break;
                    }
                }
            }
        }

        let totalCells = 0;
        let allCellsBorderless = true;
        let rowsHtml = '';
        tbl.rows.forEach(row => {
            const rowH = row && row.heightMm ? ` style="height:${(row.heightMm * ODG_MM_TO_PX).toFixed(1)}px"` : '';
            rowsHtml += `<tr${rowH}>`;
            const cells = Array.isArray(row && row.cells) ? row.cells : [];
            cells.forEach(cell => {
                if (!cell || cell.covered) return;
                totalCells++;
                const cs = [];
                const cellHasExplicit = Boolean(
                    tbl.borderless ||
                    anyCellExplicitBorder ||
                    cell.borderless ||
                    cell.hasExplicitBorder ||
                    cell.hasExplicitBorders
                );
                let bTop, bRight, bBottom, bLeft;
                if (tbl.borderless === true || cell.borderless === true) {
                    bTop = bRight = bBottom = bLeft = 'none';
                } else {
                    const cellBordersObj = (cell.borders && typeof cell.borders === 'object') ? cell.borders : null;
                    const tblBordersObj = (tbl.borders && typeof tbl.borders === 'object') ? tbl.borders : null;
                    const pickSide = (directVal, objKey) => {
                        if (directVal != null) return directVal;
                        if (cellBordersObj && cellBordersObj[objKey] != null) return cellBordersObj[objKey];
                        if (cell.border != null) return cell.border;
                        if (tblBordersObj && tblBordersObj[objKey] != null) return tblBordersObj[objKey];
                        if (tbl.border != null) return tbl.border;
                        return undefined;
                    };
                    bTop = resolveOdgCellBorderCss(pickSide(cell.borderTop, 'top'), cellHasExplicit);
                    bRight = resolveOdgCellBorderCss(pickSide(cell.borderRight, 'right'), cellHasExplicit);
                    bBottom = resolveOdgCellBorderCss(pickSide(cell.borderBottom, 'bottom'), cellHasExplicit);
                    bLeft = resolveOdgCellBorderCss(pickSide(cell.borderLeft, 'left'), cellHasExplicit);
                }

                if (bTop !== 'none' || bRight !== 'none' || bBottom !== 'none' || bLeft !== 'none') {
                    allCellsBorderless = false;
                }

                if (bTop === bRight && bRight === bBottom && bBottom === bLeft) {
                    cs.push(`border: ${escapeOdgHtml(bTop)}`);
                } else {
                    cs.push(`border-top: ${escapeOdgHtml(bTop)}`);
                    cs.push(`border-right: ${escapeOdgHtml(bRight)}`);
                    cs.push(`border-bottom: ${escapeOdgHtml(bBottom)}`);
                    cs.push(`border-left: ${escapeOdgHtml(bLeft)}`);
                }

                cs.push('padding: 4px 6px');
                if (cell.backgroundColor && cell.backgroundColor !== 'none' && cell.backgroundColor !== 'transparent') {
                    cs.push(`background-color: ${cell.backgroundColor}`);
                }
                if (cell.verticalAlign) cs.push(`vertical-align: ${cell.verticalAlign}`);
                const spanAttrs = [];
                if (cell.colSpan > 1) spanAttrs.push(` colspan="${Number(cell.colSpan)}"`);
                if (cell.rowSpan > 1) spanAttrs.push(` rowspan="${Number(cell.rowSpan)}"`);
                const cellInner = Array.isArray(cell.paragraphs) && cell.paragraphs.length > 0
                    ? buildOdgParagraphsHtml(cell.paragraphs, cell.textAlign)
                    : (cell.text ? escapeOdgTextWithSpacing(cell.text) : '<br>');
                rowsHtml += `<td${spanAttrs.join('')} contenteditable="true" spellcheck="false" data-spellcheck="false" style="${cs.join('; ')};">${cellInner}</td>`;
            });
            rowsHtml += '</tr>';
        });

        const isBorderlessTable = Boolean(tbl.borderless) || (totalCells > 0 && allCellsBorderless);
        const tableAttr = isBorderlessTable ? ' data-borderless-table="true"' : '';
        const tableBorderCss = ' border:none;';
        const rot = Number(tbl.rotationDeg) || 0;
        const result = {
            left: `${rect.x.toFixed(2)}px`,
            top: `${rect.y.toFixed(2)}px`,
            width: `${w.toFixed(2)}px`,
            height: `${h.toFixed(2)}px`,
            transform: rot !== 0 ? `rotate(${rot}deg)` : 'none',
            zIndex: String(zValue),
            type: 'table',
            innerHTML: `<table${tableAttr} style="width:100%; height:100%; border-spacing:0; table-layout:fixed; border-collapse:collapse;${tableBorderCss}">${colgroupHtml}<tbody>${rowsHtml}</tbody></table>`,
            clipPath: '',
            bg: '',
            cropMode: false
        };
        if (isBorderlessTable) {
            result.contentCssText = 'border: none;';
            result.filterAttributes = { 'data-borderless-table': 'true' };
        }
        return result;
    }

    function applyAutoTextWrapMarks(pageObj) {
        if (!pageObj || !Array.isArray(pageObj.elements)) return;
        const pageW = parseFloat(pageObj.width) || 794;
        const pageH = parseFloat(pageObj.height) || 1123;
        const pageArea = pageW * pageH;

        const textBoxes = pageObj.elements.filter(el => {
            if (!el || (el.type !== 'box' && el.type !== 'text')) return false;
            const fa = el.filterAttributes;
            if (fa && (fa['data-odg-linked-chain'] === 'true' || fa['data-next-box'] || fa['data-prev-box'])) {
                return true;
            }
            const pCount = ((el.innerHTML || '').match(/<(p|li|div|br)\b/gi) || []).length;
            const plainLen = (el.innerHTML || '').replace(/<[^>]+>/g, '').trim().length;
            return pCount >= 2 || plainLen >= 60;
        });
        if (textBoxes.length === 0) return;

        pageObj.elements.forEach(imgEl => {
            if (!imgEl || (!imgEl.isImage && imgEl.type !== 'image')) return;
            const ix = parseFloat(imgEl.left) || 0;
            const iy = parseFloat(imgEl.top) || 0;
            const iw = parseFloat(imgEl.width) || 0;
            const ih = parseFloat(imgEl.height) || 0;
            const imgArea = iw * ih;
            // Skip 1-4px decorative hairlines and full-page backdrops (>=60% of page area)
            if (iw <= 4 || ih <= 4 || imgArea < 100) return;
            if (iw >= pageW * 0.92 && ih >= pageH * 0.92) return;
            if (imgArea >= 0.60 * pageArea) return;

            const intersectsTextBox = textBoxes.some(tb => {
                const bx = parseFloat(tb.left) || 0;
                const by = parseFloat(tb.top) || 0;
                const bw = parseFloat(tb.width) || 0;
                const bh = parseFloat(tb.height) || 0;
                const ox = Math.min(ix + iw, bx + bw) - Math.max(ix, bx);
                const oy = Math.min(iy + ih, by + bh) - Math.max(iy, by);
                return ox > 4 && oy > 4;
            });

            if (intersectsTextBox) {
                imgEl.filterAttributes = imgEl.filterAttributes || {};
                imgEl.filterAttributes['data-wrap-around'] = 'true';
            }
        });
    }

    // Imported ODG text boxes hide proofing underlines until the user actually edits them.
    // SpellCheckEngine skips editables marked data-spellcheck="false", so toggle ONLY
    // data-spellcheck on focus/blur while keeping native browser spellcheck="false" always.
    function setOdgTextBoxSpellcheck(editable, enabled) {
        if (!editable || !editable.setAttribute) return;
        const val = enabled ? 'true' : 'false';
        const ec = editable.closest ? editable.closest('.element-content') : null;
        if (ec && ec.getAttribute('spellcheck') !== 'false') {
            ec.setAttribute('spellcheck', 'false');
        }
        const needsNativeFix = editable.getAttribute('spellcheck') !== 'false';
        const needsDataUpdate = editable.getAttribute('data-spellcheck') !== val;
        if (!needsNativeFix && !needsDataUpdate) return;
        editable.setAttribute('spellcheck', 'false');
        editable.setAttribute('data-spellcheck', val);
        if (window.SpellCheckEngine && typeof window.SpellCheckEngine.trigger === 'function') {
            window.SpellCheckEngine.trigger(50);
        }
    }

    function normalizeOdgSpellcheck(rootEl) {
        if (!rootEl || !rootEl.querySelectorAll) return;
        rootEl.querySelectorAll('[data-odg-textbox="true"]').forEach(ed => {
            if (document.activeElement !== ed) setOdgTextBoxSpellcheck(ed, false);
        });
    }

    if (typeof document !== 'undefined' && !window._odgSpellcheckFocusBound) {
        window._odgSpellcheckFocusBound = true;
        document.addEventListener('focusin', function(e) {
            const ed = e.target && e.target.closest ? e.target.closest('[data-odg-textbox="true"]') : null;
            if (ed) setOdgTextBoxSpellcheck(ed, true);
        }, true);
        document.addEventListener('focusout', function(e) {
            const ed = e.target && e.target.closest ? e.target.closest('[data-odg-textbox="true"]') : null;
            if (ed) setOdgTextBoxSpellcheck(ed, false);
        }, true);
    }

    function refreshPageTextWrap(containerEl) {
        if (typeof window !== 'undefined' && window.TextWrapEngine && typeof window.TextWrapEngine.refreshPageTextWrap === 'function') {
            return window.TextWrapEngine.refreshPageTextWrap(containerEl);
        }
        const root = containerEl || document.getElementById('paper');
        if (!root || !root.querySelectorAll) return;

        normalizeOdgSpellcheck(root);

        root.querySelectorAll('.op-wrap-spacer').forEach(sp => {
            const p = sp.parentNode;
            sp.remove();
            if (p && p.normalize) p.normalize();
        });

        const isLinkedTextElement = (el) => Boolean(
            el && (
                el.getAttribute('data-odg-linked-chain') === 'true' ||
                el.getAttribute('data-next-box') ||
                el.getAttribute('data-prev-box')
            )
        );

        const wrappedImgs = Array.from(root.querySelectorAll('.pub-element[data-wrap-around="true"]'));
        const textEls = Array.from(root.querySelectorAll('.pub-element[data-type="box"], .pub-element[data-type="text"]'));
        if (textEls.length === 0) return;
        const hasLinkedTextEls = textEls.some(isLinkedTextElement);

        const pageW = parseFloat(root.style.width) || root.clientWidth || 794;
        const pageH = parseFloat(root.style.height) || root.clientHeight || 1123;
        const pageArea = pageW * pageH;

        // Sort strictly top-to-bottom so upper floats reflow lines before lower images measure overlap
        const resolveDimPx = (styleVal, offsetVal, pageSpan) => {
            const s = String(styleVal || '').trim();
            if (s.endsWith('%')) {
                if (offsetVal > 0) return offsetVal;
                const pct = parseFloat(s);
                return !isNaN(pct) ? (pct / 100) * pageSpan : 0;
            }
            const parsed = parseFloat(s);
            return (!isNaN(parsed) && parsed > 0) ? parsed : (offsetVal || 0);
        };

        const toObstacleRect = (el, idx) => ({
            el,
            idx,
            isImageObstacle: true,
            x: String(el.style.left || '').trim().endsWith('%') ? (el.offsetLeft || 0) : (parseFloat(el.style.left) || el.offsetLeft || 0),
            y: String(el.style.top || '').trim().endsWith('%') ? (el.offsetTop || 0) : (parseFloat(el.style.top) || el.offsetTop || 0),
            w: resolveDimPx(el.style.width, el.offsetWidth, pageW),
            h: resolveDimPx(el.style.height, el.offsetHeight, pageH)
        });

        const sortedImgs = wrappedImgs
            .filter(el => {
                if (!el) return false;
                if (el.dataset && (el.dataset.isBackdrop === 'true' || el.dataset.wrapAround === 'false')) return false;
                if (el.style && el.style.width === '100%' && el.style.height === '100%') return false;
                return true;
            })
            .map((el, idx) => toObstacleRect(el, idx))
            .filter(item => {
                if (item.w <= 4 || item.h <= 4) return false;
                if (item.w >= pageW * 0.85 && item.h >= pageH * 0.85) return false;
                return (item.w * item.h) < 0.60 * pageArea;
            })
            .sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));

        if (sortedImgs.length === 0 && !hasLinkedTextEls) return;

        const getElementZIndex = (el) => {
            if (!el) return 0;
            const inlineZ = (el.style && el.style.zIndex !== '' && el.style.zIndex != null) ? parseFloat(el.style.zIndex) : NaN;
            if (!isNaN(inlineZ)) return inlineZ;
            const cs = window.getComputedStyle ? window.getComputedStyle(el) : null;
            const compZ = cs && cs.zIndex && cs.zIndex !== 'auto' ? parseFloat(cs.zIndex) : NaN;
            return !isNaN(compZ) ? compZ : 0;
        };

        const isTransparentPaint = (val) => {
            const s = String(val || '').trim().toLowerCase();
            if (!s || s === 'none' || s === 'transparent' || s === 'initial' || s === 'inherit') return true;
            const rgba = s.match(/^rgba?\(\s*[\d.]+\s*[,\s]\s*[\d.]+\s*[,\s]\s*[\d.]+\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/);
            if (rgba && rgba[1] !== undefined) {
                const alpha = rgba[1].endsWith('%') ? parseFloat(rgba[1]) / 100 : parseFloat(rgba[1]);
                if (!isNaN(alpha) && alpha <= 0.02) return true;
            }
            return false;
        };

        const isWhitePaperPaint = (val) => {
            const s = String(val || '').trim().toLowerCase().replace(/\s+/g, '');
            return s === '#fff' || s === '#ffffff' || s === 'white' || s === 'rgb(255,255,255)';
        };

        const isOpaqueForegroundElement = (el) => {
            if (!el) return false;
            const ec = el.querySelector ? el.querySelector('.element-content') : null;
            const nodesToCheck = ec ? [el, ec] : [el];
            for (let i = 0; i < nodesToCheck.length; i++) {
                const node = nodesToCheck[i];
                if (node.style && (!isTransparentPaint(node.style.backgroundColor) || !isTransparentPaint(node.style.background))) {
                    return true;
                }
                const cs = window.getComputedStyle ? window.getComputedStyle(node) : null;
                if (cs && !isTransparentPaint(cs.backgroundColor)) return true;
            }
            if (el.querySelectorAll) {
                const isPlainShape = el.getAttribute && el.getAttribute('data-type') === 'shape' && (!el.textContent || !el.textContent.trim());
                const svgShapes = el.querySelectorAll('svg g, svg path, svg rect, svg polygon, svg circle, svg ellipse');
                for (let i = 0; i < svgShapes.length; i++) {
                    const shape = svgShapes[i];
                    const fillAttr = shape.getAttribute ? shape.getAttribute('fill') : '';
                    const fillStyle = shape.style ? shape.style.fill : '';
                    const validAttr = fillAttr && !isTransparentPaint(fillAttr) && !(isPlainShape && isWhitePaperPaint(fillAttr));
                    const validStyle = fillStyle && !isTransparentPaint(fillStyle) && !(isPlainShape && isWhitePaperPaint(fillStyle));
                    if (validAttr || validStyle) {
                        return true;
                    }
                }
            }
            return false;
        };

        const isAdjacentWrappedImgCaption = (cand) => {
            if (!cand || !cand.el || sortedImgs.length === 0) return false;
            const elType = cand.el.getAttribute ? cand.el.getAttribute('data-type') : '';
            if (elType !== 'box' && elType !== 'text') return false;
            if (cand.h > Math.max(96, pageH * 0.14) || cand.w > pageW * 0.65) return false;
            const txtLen = cand.el.textContent ? cand.el.textContent.trim().length : 0;
            if (txtLen === 0 || txtLen > 260) return false;
            return sortedImgs.some(img => {
                const gapX = Math.max(0, img.x - (cand.x + cand.w), cand.x - (img.x + img.w));
                const gapY = Math.max(0, img.y - (cand.y + cand.h), cand.y - (img.y + img.h));
                const hOverlap = Math.min(img.x + img.w, cand.x + cand.w) - Math.max(img.x, cand.x);
                const vOverlap = Math.min(img.y + img.h, cand.y + cand.h) - Math.max(img.y, cand.y);
                return (gapY <= 12 && hOverlap > 4) || (gapX <= 12 && vOverlap > 4);
            });
        };

        const wrapImgElSet = new Set(sortedImgs.map(item => item.el));
        const foregroundNonImgCandidates = hasLinkedTextEls
            ? Array.from(root.querySelectorAll('.pub-element'))
                .filter(el => {
                    if (!el || wrapImgElSet.has(el) || isLinkedTextElement(el)) return false;
                    if (el.dataset && (el.dataset.isBackdrop === 'true' || el.dataset.wrapAround === 'false')) return false;
                    if (el.getAttribute('data-is-theme') === 'true') return false;
                    if (el.style && el.style.width === '100%' && el.style.height === '100%') return false;
                    return true;
                })
                .map((el, idx) => {
                    const rect = toObstacleRect(el, sortedImgs.length + idx);
                    rect.isImageObstacle = false;
                    rect.zIndex = getElementZIndex(el);
                    return rect;
                })
                .filter(item => {
                    if (item.w <= 4 || item.h <= 4) return false;
                    if (item.w >= pageW * 0.85 && item.h >= pageH * 0.85) return false;
                    if ((item.w * item.h) >= 0.85 * pageArea) return false;
                    return isOpaqueForegroundElement(item.el) || isAdjacentWrappedImgCaption(item);
                })
            : [];

        const linkedWrapState = new Map();
        const appendLinkedSpacer = (st, editable, imgEl, imgIdx, cssText) => {
            const spacer = document.createElement('span');
            spacer.className = 'op-wrap-spacer';
            spacer.setAttribute('contenteditable', 'false');
            spacer.setAttribute('aria-hidden', 'true');
            spacer.setAttribute('data-op-wrap-spacer', String(imgEl.id || imgIdx));
            spacer.style.cssText = cssText;

            // Keep linked spacers ordered top-to-bottom at editable start so flowTextBoxes preserves float stacking
            if (st.lastSpacer && st.lastSpacer.parentNode === editable) {
                editable.insertBefore(spacer, st.lastSpacer.nextSibling);
            } else {
                editable.insertBefore(spacer, editable.firstChild);
            }
            st.lastSpacer = spacer;
        };

        const insertLinkedWrapSpacer = (editable, imgEl, imgIdx, side, spacerW, relTop, relBottom, overlapW, colWidth, usableColH) => {
            let st = linkedWrapState.get(editable);
            if (!st) {
                st = { leftBottom: 0, rightBottom: 0, lastSpacer: null };
                linkedWrapState.set(editable, st);
            }

            const maxBottomPx = Math.max(4, Math.floor((usableColH || relBottom) - 4));
            const spansFullColumn = colWidth > 0 && overlapW >= colWidth * 0.82;
            const fullAnchorTop = Math.max(st.leftBottom, st.rightBottom);
            const fullTopGap = Math.max(0, Math.floor(relTop - fullAnchorTop));

            if (spansFullColumn && fullTopGap <= 16) {
                const clampedFullBottom = Math.min(relBottom, maxBottomPx);
                const remainingFullH = maxBottomPx - fullAnchorTop;
                if (remainingFullH < 8 || clampedFullBottom <= fullAnchorTop + 2) return;
                const fullSpacerH = Math.min(Math.max(8, Math.ceil(clampedFullBottom - fullAnchorTop)), remainingFullH);
                appendLinkedSpacer(
                    st,
                    editable,
                    imgEl,
                    imgIdx,
                    `display:block; float:left; clear:both; width:100%; height:${fullSpacerH}px; pointer-events:none; user-select:none;`
                );
                st.leftBottom = fullAnchorTop + fullSpacerH;
                st.rightBottom = fullAnchorTop + fullSpacerH;
                return;
            }

            const anchorTop = side === 'left' ? st.leftBottom : st.rightBottom;
            // Clamp partial-width floats inside usableColH - 4 so stacked floats (e.g., image + caption) never exceed clientHeight
            const clampedBottom = Math.min(relBottom, maxBottomPx);
            const remainingH = maxBottomPx - anchorTop;
            if (remainingH < 8 || clampedBottom <= anchorTop + 2) return;
            const topGap = Math.max(0, Math.floor(relTop - anchorTop));
            const spacerH = Math.min(Math.max(8, Math.ceil(clampedBottom - anchorTop)), remainingH);
            const shapeRule = topGap > 4 ? ` shape-outside:inset(${topGap}px 0 0 0);` : '';
            appendLinkedSpacer(
                st,
                editable,
                imgEl,
                imgIdx,
                `display:block; float:${side}; clear:${side}; width:${spacerW}px; height:${spacerH}px;${shapeRule} pointer-events:none; user-select:none;`
            );
            if (side === 'left') st.leftBottom = anchorTop + spacerH;
            else st.rightBottom = anchorTop + spacerH;
        };

        const computeAndInsertSpacerForPair = (obstacle, tbEl, isLinkedBox) => {
            const editable = tbEl.querySelector('[contenteditable="true"]');
            if (!editable) return;
            if (!isLinkedBox && editable.textContent.trim().length < 25) return;

            const { el: imgEl, idx: imgIdx, x: ix, y: iy, w: iw, h: ih, isImageObstacle } = obstacle;
            const bx = parseFloat(tbEl.style.left) || tbEl.offsetLeft || 0;
            const by = parseFloat(tbEl.style.top) || tbEl.offsetTop || 0;
            const bw = parseFloat(tbEl.style.width) || tbEl.offsetWidth || 0;
            const nominalBh = parseFloat(tbEl.style.height) || tbEl.offsetHeight || 0;
            const bh = isLinkedBox ? nominalBh : Math.max(nominalBh, editable.scrollHeight || 0);

            const ox1 = Math.max(ix, bx);
            const oy1 = Math.max(iy, by);
            const ox2 = Math.min(ix + iw, bx + bw);
            const oy2 = Math.min(iy + ih, by + bh);
            const overlapW = ox2 - ox1;
            const overlapH = oy2 - oy1;
            if (isImageObstacle) {
                if (overlapW <= 4 || overlapH <= 4) return;
            } else {
                if (overlapW < 12 || overlapH < 8) return;
            }

            const cs = window.getComputedStyle ? window.getComputedStyle(editable) : null;
            const padTop = cs ? (parseFloat(cs.paddingTop) || 0) : 0;
            const padBottom = cs ? (parseFloat(cs.paddingBottom) || 0) : 0;
            const padLeft = cs ? (parseFloat(cs.paddingLeft) || 0) : 0;
            const padRight = cs ? (parseFloat(cs.paddingRight) || 0) : 0;
            const usableColH = Math.max(24, nominalBh - padTop - padBottom);

            const relLeft = ox1 - bx;
            const relRight = ox2 - bx;
            const distFromLeft = Math.max(0, relLeft);
            const distFromRight = Math.max(0, bw - relRight);
            const side = distFromLeft <= distFromRight ? 'left' : 'right';

            const wrapGap = 8;
            let spacerW = side === 'left'
                ? (relRight - padLeft + wrapGap)
                : ((bw - relLeft) - padRight + wrapGap);
            spacerW = Math.max(16, Math.min(Math.max(24, bw - 32), Math.ceil(spacerW)));

            const relTop = Math.max(0, oy1 - by - padTop);
            const relBottom = Math.max(relTop + 16, oy2 - by - padTop + 4);

            if (isLinkedBox) {
                insertLinkedWrapSpacer(editable, imgEl, imgIdx, side, spacerW, relTop, relBottom, overlapW, bw, usableColH);
                return;
            }

            const editRect = editable.getBoundingClientRect();
            const scaleY = (editable.offsetHeight > 0 && editRect.height > 0)
                ? (editRect.height / editable.offsetHeight)
                : 1;
            const getBlockBounds = (b) => {
                if (editRect && editRect.height > 0 && b.getBoundingClientRect) {
                    const br = b.getBoundingClientRect();
                    return {
                        top: (br.top - editRect.top) / scaleY - padTop,
                        bottom: (br.bottom - editRect.top) / scaleY - padTop
                    };
                }
                return { top: b.offsetTop || 0, bottom: (b.offsetTop || 0) + (b.offsetHeight || 0) };
            };

            const blocks = Array.from(editable.querySelectorAll('p, div, li, h1, h2, h3, h4, h5, h6'));
            let targetBlock = null;
            let targetBounds = null;
            if (relTop > 8) {
                for (let bi = 0; bi < blocks.length; bi++) {
                    const bounds = getBlockBounds(blocks[bi]);
                    if (bounds.bottom > relTop + 2 && bounds.top < relBottom) {
                        targetBlock = blocks[bi];
                        targetBounds = bounds;
                        break;
                    }
                }
                // No live block currently reaches this lower image band; do not misplace a float at box top
                if (!targetBlock) return;
            }

            const spacer = document.createElement('span');
            spacer.className = 'op-wrap-spacer';
            spacer.setAttribute('contenteditable', 'false');
            spacer.setAttribute('aria-hidden', 'true');
            spacer.setAttribute('data-op-wrap-spacer', String(imgEl.id || imgIdx));

            let insertedAtLine = false;
            let insertedLineTop = 0;
            if (targetBlock) {
                const bTop = targetBounds ? targetBounds.top : (targetBlock.offsetTop || 0);
                insertedLineTop = bTop;
                if (relTop - bTop > 8 && typeof document.createRange === 'function') {
                    const walker = document.createTreeWalker(targetBlock, NodeFilter.SHOW_TEXT, null);
                    const targetViewportY = editRect.top + ((padTop + relTop) * scaleY);
                    let node;
                    while ((node = walker.nextNode()) && !insertedAtLine) {
                        const txt = node.nodeValue || '';
                        const len = txt.length;
                        if (!len) continue;
                        const range = document.createRange();
                        for (let idx = 0; idx < len; idx++) {
                            if (idx > 0 && !/\s/.test(txt[idx - 1])) continue;
                            range.setStart(node, idx);
                            range.setEnd(node, Math.min(len, idx + 1));
                            const rect = range.getBoundingClientRect();
                            // Trigger on the first word of the first visual line whose bottom enters image top - 4px
                            if (rect && rect.height > 0 && rect.bottom > targetViewportY - 4) {
                                const rest = node.splitText(idx);
                                node.parentNode.insertBefore(spacer, rest);
                                insertedLineTop = (rect.top - editRect.top) / scaleY - padTop;
                                insertedAtLine = true;
                                break;
                            }
                        }
                    }
                }
                if (!insertedAtLine) {
                    targetBlock.insertBefore(spacer, targetBlock.firstChild);
                }
            } else {
                editable.insertBefore(spacer, editable.firstChild);
            }

            // Height must cover from the actual DOM insertion Y down to relBottom so the float reaches the bottom edge
            const anchorTop = insertedAtLine
                ? Math.min(relTop, insertedLineTop)
                : (targetBlock && targetBounds ? targetBounds.top : 0);
            const spacerH = Math.max(16, Math.ceil(relBottom - anchorTop));
            spacer.style.cssText = `display:block; float:${side}; width:${spacerW}px; height:${spacerH}px; pointer-events:none; user-select:none;`;
        };

        textEls.forEach(tbEl => {
            if (isLinkedTextElement(tbEl)) {
                const tbZ = getElementZIndex(tbEl);
                const obstaclesForTb = sortedImgs
                    .concat(foregroundNonImgCandidates.filter(cand => cand.el !== tbEl && cand.zIndex > tbZ))
                    .sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));
                obstaclesForTb.forEach(obs => computeAndInsertSpacerForPair(obs, tbEl, true));
            } else {
                sortedImgs.forEach(obs => computeAndInsertSpacerForPair(obs, tbEl, false));
            }
        });

        // Prevent ODG imported boxes from clipping final wrapped lines if cascading floats pushed text slightly taller
        textEls.forEach(tbEl => {
            if (tbEl.getAttribute('data-odg-linked-chain') === 'true' || tbEl.getAttribute('data-next-box') || tbEl.getAttribute('data-prev-box')) return;
            const editable = tbEl.querySelector('[contenteditable="true"][data-odg-textbox="true"]');
            if (!editable) return;
            const curH = parseFloat(tbEl.style.height) || tbEl.offsetHeight || 0;
            const by = parseFloat(tbEl.style.top) || tbEl.offsetTop || 0;
            const maxAllowedH = Math.max(curH, pageH - by - 8);
            const neededH = Math.ceil((editable.scrollHeight || 0) + 4);
            if (curH > 0 && neededH > curH + 4 && neededH <= maxAllowedH) {
                tbEl.style.height = `${neededH}px`;
            }
        });
    }

    function bakeTextWrapAcrossPages(pages) {
        if (!Array.isArray(pages) || pages.length === 0 || !document.body) return;
        const measurer = document.createElement('div');
        measurer.style.cssText = 'position:fixed; left:-20000px; top:0; visibility:hidden; pointer-events:none; margin:0; padding:0;';
        document.body.appendChild(measurer);

        try {
            pages.forEach(page => {
                if (!page || !Array.isArray(page.elements)) return;
                const hasWrapped = page.elements.some(e => e && e.filterAttributes && e.filterAttributes['data-wrap-around'] === 'true');
                if (!hasWrapped) return;

                measurer.innerHTML = '';
                measurer.style.width = page.width || '794px';
                measurer.style.height = page.height || '1123px';

                const domMap = [];
                page.elements.forEach((elData, idx) => {
                    if (!elData) return;
                    const elDiv = document.createElement('div');
                    elDiv.className = 'pub-element';
                    if (elData.type) elDiv.setAttribute('data-type', elData.type);
                    if (elData.filterAttributes) {
                        for (const [k, v] of Object.entries(elData.filterAttributes)) {
                            elDiv.setAttribute(k, v);
                        }
                    }
                    elDiv.style.cssText = `position:absolute; left:${elData.left}; top:${elData.top}; width:${elData.width}; height:${elData.height}; z-index:${elData.zIndex || 1};`;
                    const content = document.createElement('div');
                    content.className = 'element-content';
                    if (elData.contentCssText) content.style.cssText = elData.contentCssText;
                    if (elData.innerHTML) content.innerHTML = elData.innerHTML;
                    elDiv.appendChild(content);
                    measurer.appendChild(elDiv);
                    domMap.push({ idx, elDiv, content });
                });

                refreshPageTextWrap(measurer);

                domMap.forEach(({ idx, elDiv, content }) => {
                    const targetData = page.elements[idx];
                    if (targetData && (targetData.type === 'box' || targetData.type === 'text')) {
                        const isLinked = !!(targetData.filterAttributes && (targetData.filterAttributes['data-odg-linked-chain'] === 'true' || targetData.filterAttributes['data-next-box'] || targetData.filterAttributes['data-prev-box']));
                        targetData.innerHTML = content.innerHTML;
                        if (!isLinked && elDiv.style.height) targetData.height = elDiv.style.height;
                    }
                });
            });
        } finally {
            measurer.remove();
        }
    }

    function buildOdgChainIdMap(textBoxes, origPageIndex, importToken) {
        const map = new Map();
        if (!Array.isArray(textBoxes) || textBoxes.length === 0) return map;
        const pageIdxTag = Number.isFinite(Number(origPageIndex)) ? Number(origPageIndex) : 0;
        textBoxes.forEach((tb, idx) => {
            if (!tb) return;
            const isChained = Boolean(tb.chainGroupId || tb.nextTextBoxId || tb.prevTextBoxId || tb.deduplicatedContinuation);
            if (!isChained) return;
            const rawId = (tb.id != null && String(tb.id).trim() !== '') ? String(tb.id).trim() : `idx_${idx}`;
            const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '_');
            map.set(rawId, `pub-odg-${importToken}-p${pageIdxTag}-${safeId}`);
        });
        return map;
    }

    async function buildOdgV2PageData(sp, dataImages, pdfDoc, origPageIndex) {
        const dims = snapOdgPageDimensions(sp);
        const pageWidth = dims.width;
        const pageHeight = dims.height;
        const pageTextBoxes = Array.isArray(sp.textBoxes) ? sp.textBoxes : [];
        const chainImportToken = (sp && sp._importToken) ? String(sp._importToken) : `c${++_odgImportChainTokenSeq}`;
        const chainIdMap = buildOdgChainIdMap(pageTextBoxes, origPageIndex, chainImportToken);

        let needsHybridFallback = sp.hasComplexVectors === true;
        const imagesPlacement = Array.isArray(sp.images) ? sp.images : [];
        if (!needsHybridFallback) {
            for (const imgPl of imagesPlacement) {
                const info = dataImages && imgPl && imgPl.href ? dataImages[imgPl.href] : null;
                if (!info || info.supported === false || !info.dataUri) {
                    needsHybridFallback = true;
                    break;
                }
            }
        }

        const elements = [];

        if (needsHybridFallback && pdfDoc) {
            const pdfPageNum = Math.min(pdfDoc.numPages, Math.max(1, (Number(origPageIndex) || 0) + 1));
            const pdfPage = await pdfDoc.getPage(pdfPageNum);
            const vp = pdfPage.getViewport({ scale: 2.0 });
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            canvas.width = vp.width;
            canvas.height = vp.height;
            ctx.fillText = () => {};
            ctx.strokeText = () => {};
            await pdfPage.render({ canvasContext: ctx, viewport: vp }).promise;
            const backdropDataUrl = canvas.toDataURL('image/png');

            elements.push({
                left: '0px',
                top: '0px',
                width: '100%',
                height: '100%',
                transform: 'none',
                zIndex: '1',
                type: 'image',
                isImage: true,
                wrapAround: false,
                innerHTML: '',
                imgSrc: backdropDataUrl,
                clipPath: '',
                bg: '',
                cropMode: false,
                filterAttributes: {
                    'data-is-backdrop': 'true',
                    'data-wrap-around': 'false'
                },
                imgStyle: {
                    width: '100%',
                    height: '100%',
                    top: '0px',
                    left: '0px',
                    position: 'absolute',
                    objectFit: 'fill',
                    pointerEvents: 'none'
                }
            });

            const overlayItems = [];
            pageTextBoxes.forEach((tb, idx) => {
                overlayItems.push({ kind: 'textBox', item: tb, z: Number(tb && tb.zIndex) || (idx + 2) });
            });
            (Array.isArray(sp.tables) ? sp.tables : []).forEach((tbl, idx) => {
                overlayItems.push({ kind: 'table', item: tbl, z: Number(tbl && tbl.zIndex) || (idx + 2) });
            });
            overlayItems.sort((a, b) => a.z - b.z);

            overlayItems.forEach((entry, idx) => {
                const zOut = Math.max(2, idx + 2);
                const rendered = entry.kind === 'table'
                    ? renderOdgTableElement(entry.item, zOut)
                    : renderOdgTextBoxElement(entry.item, pageWidth, pageHeight, zOut, pageTextBoxes, chainIdMap);
                if (rendered) elements.push(rendered);
            });
        } else {
            const rawItems = [];
            (Array.isArray(sp.shapes) ? sp.shapes : []).forEach((sh, i) => {
                rawItems.push({ kind: 'shape', item: sh, z: Number(sh && sh.zIndex), order: rawItems.length + i });
            });
            (Array.isArray(sp.customShapes) ? sp.customShapes : []).forEach((sh, i) => {
                rawItems.push({ kind: 'shape', item: sh, z: Number(sh && sh.zIndex), order: rawItems.length + i });
            });
            imagesPlacement.forEach((im, i) => {
                rawItems.push({ kind: 'image', item: im, z: Number(im && im.zIndex), order: rawItems.length + i });
            });
            (Array.isArray(sp.tables) ? sp.tables : []).forEach((tbl, i) => {
                rawItems.push({ kind: 'table', item: tbl, z: Number(tbl && tbl.zIndex), order: rawItems.length + i });
            });
            pageTextBoxes.forEach((tb, i) => {
                rawItems.push({ kind: 'textBox', item: tb, z: Number(tb && tb.zIndex), order: rawItems.length + i });
            });

            rawItems.sort((a, b) => {
                const az = isNaN(a.z) ? a.order : a.z;
                const bz = isNaN(b.z) ? b.order : b.z;
                return az !== bz ? az - bz : a.order - b.order;
            });

            rawItems.forEach((entry, idx) => {
                const zOut = idx + 1;
                let rendered = null;
                if (entry.kind === 'image') {
                    rendered = renderOdgImageElement(entry.item, dataImages, zOut).el;
                } else if (entry.kind === 'shape') {
                    rendered = renderOdgShapeElement(entry.item, zOut, origPageIndex, idx);
                } else if (entry.kind === 'table') {
                    rendered = renderOdgTableElement(entry.item, zOut);
                } else {
                    rendered = renderOdgTextBoxElement(entry.item, pageWidth, pageHeight, zOut, pageTextBoxes, chainIdMap);
                }
                if (rendered) elements.push(rendered);
            });
        }

        const bgCol = (sp.backgroundColor && sp.backgroundColor !== 'none' && sp.backgroundColor !== 'transparent')
            ? sp.backgroundColor
            : '#ffffff';

        const rawMmW = (typeof sp.widthMm === 'number' && sp.widthMm > 0) ? sp.widthMm : (pageWidth / ODG_MM_TO_PX);
        const rawMmH = (typeof sp.heightMm === 'number' && sp.heightMm > 0) ? sp.heightMm : (pageHeight / ODG_MM_TO_PX);
        const detectedFormat = detectStandardPageSize(rawMmW, rawMmH);

        const pageObj = {
            id: Date.now() + (Number(origPageIndex) || 0) + 1,
            width: `${pageWidth}px`,
            height: `${pageHeight}px`,
            format: detectedFormat,
            background: bgCol,
            elements,
            header: '',
            footer: '',
            borderStyle: 'none',
            thumb: ''
        };
        applyAutoTextWrapMarks(pageObj);
        warmUpOpFallbackFontsForPage(pageObj);
        return pageObj;
    }

    return {
        mapPublisherFont,
        sanitizePublisherText,
        deduplicateAndExtractShadows,
        reconstructPublisherElements,
        processPdfPage,
        parseLibmspubSvg,
        sanitizeLegacyOpubData,
        buildOdgV2PageData,
        renderOdgTableElement,
        snapOdgPageDimensions,
        detectStandardPageSize,
        detectImportedMarginPreset,
        buildOdgSvgGradientDef,
        buildOdgShapeShadowSvgAndStyle,
        sanitizeOdgTextShadow,
        buildOdgTextStrokeAndShadowCss,
        buildOdgImageClipPathCss,
        isLocalDesktopFontAvailable,
        clearLocalFontAvailabilityCache,
        resolveOdgFontFamilyStack,
        resolveHeavySuffixedFontFallback,
        getFontFallbackStatus,
        isDuplicateOdgStoryPage,
        applyAutoTextWrapMarks,
        refreshPageTextWrap,
        bakeTextWrapAcrossPages,
        WINDOWS_KEY_SVG_DATA_URL
    };
})();

function resetImportedDocumentUiState() {
    if (typeof deselect === 'function') {
        try { deselect(); } catch (e) {}
    } else if (typeof state !== 'undefined' && state) {
        state.selectedEl = null;
        state.lastRange = null;
    }
    if (typeof window !== 'undefined' && typeof window.resetActiveFontPickerLabels === 'function') {
        window.resetActiveFontPickerLabels('Segoe UI');
    } else if (typeof window !== 'undefined' && typeof window.renderActiveFontPickerLabel === 'function') {
        ['ribbon-font-label', 'float-font-label', 'ctx-font-label-text', 'ctx-font-label-wa'].forEach((id) => {
            const lbl = typeof document !== 'undefined' ? document.getElementById(id) : null;
            if (lbl) window.renderActiveFontPickerLabel(lbl, 'Segoe UI');
        });
        if (typeof window.hideOpFontFallbackTooltip === 'function') window.hideOpFontFallbackTooltip();
    }
    if (typeof window !== 'undefined' && typeof window.updateDocumentFontsSection === 'function') {
        window.updateDocumentFontsSection(true);
    }
}

function uploadAndConvertPub(file) {
    if (typeof DashboardSystem !== 'undefined' && DashboardSystem && typeof DashboardSystem.close === 'function') {
        try { DashboardSystem.close(); } catch (e) {}
    }
    
    // --- 1. PROGRESS BAR ---
    const progressHtml = `
            <style>
                #convert-doodle-wrap-pub {
                    width: 248px;
                    max-width: 100%;
                    height: 138px;
                    margin: 0 auto 12px auto;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    overflow: hidden;
                    border-radius: 10px;
                }
                #convert-doodle-pub {
                    max-width: 100%;
                    max-height: 100%;
                    width: auto;
                    height: auto;
                    object-fit: contain;
                    display: block;
                    border-radius: 10px;
                    transition: opacity 0.2s ease, transform 0.2s ease;
                }
                #convert-status-pub {
                    margin: 0 0 14px 0;
                    min-height: 36px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-weight: bold;
                    line-height: 1.3;
                    transition: opacity 0.2s ease, transform 0.2s ease;
                }
                #convert-doodle-pub.is-rolling-out,
                #convert-status-pub.is-rolling-out {
                    opacity: 0;
                    transform: translateY(-4px);
                }
                #convert-doodle-pub.is-rolling-in,
                #convert-status-pub.is-rolling-in {
                    opacity: 0;
                    transform: translateY(4px);
                }
            </style>
            <div style="text-align:center; padding: 10px;">
                <div id="convert-doodle-wrap-pub">
                    <img id="convert-doodle-pub" src="ui/pub/1.webp?v=5.33.0" alt="" />
                </div>
                <p id="convert-status-pub">Processing Publisher Document...</p>
                <div style="display:flex; align-items:center; gap:10px; width:100%;">
                    <div style="flex:1; background:var(--ui-border, #e5e7eb); border-radius:10px; overflow:hidden; height:10px;">
                        <div id="convert-progress-pub" style="width:0%; height:100%; background:var(--ui-theme-color, #007670); transition: width 0.3s;"></div>
                    </div>
                    <span id="convert-percent-pub" style="min-width:38px; text-align:right; font-size:13px; font-weight:700; font-variant-numeric:tabular-nums; color:var(--ui-theme-color, #007670);">0%</span>
                </div>
            </div>
        `;
        
        DialogSystem.show('Processing...', progressHtml, null, true);
        const newConfirm = document.getElementById('custom-dialog-confirm');
        if (newConfirm) newConfirm.style.display = 'none';

        let currentPubProgress = 0;
        const setPubProgress = (pct) => {
            const clamped = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
            currentPubProgress = clamped;
            const pb = document.getElementById('convert-progress-pub');
            if (pb) pb.style.width = clamped + '%';
            const pc = document.getElementById('convert-percent-pub');
            if (pc) pc.textContent = clamped + '%';
        };

        const PUB_WAIT_STATUS_STEPS = [
            { text: "Bravely entering the .pub labyrinth...", img: "ui/pub/1.webp?v=5.33.0" },
            { text: "Untangling Microsoft's secret layout...", img: "ui/pub/2.webp?v=5.33.0" },
            { text: "Wrestling stubborn paragraphs into submission...", img: "ui/pub/3.webp?v=5.33.0" },
            { text: "Checking if Comic Sans survived the journey...", img: "ui/pub/4.webp?v=5.33.0" },
            { text: "Performing emergency layout surgery...", img: "ui/pub/5.webp?v=5.33.0" },
            { text: "Negotiating a ceasefire with Clippy...", img: "ui/pub/6.webp?v=5.33.0" },
            { text: "Sweeping stray margin crumbs off the virtual pasteboard...", img: "ui/pub/7.webp?v=5.33.0" },
            { text: "Calibrating virtual typography rulers...", img: "ui/pub/8.webp?v=5.33.0" },
            { text: "Convincing stray margins to respect boundaries...", img: "ui/pub/9.webp?v=5.33.0" },
            { text: "Translating ancient pasteboard coordinates...", img: "ui/pub/10.webp?v=5.33.0" },
            { text: "Inspecting line spacing with a tiny loupe...", img: "ui/pub/11.webp?v=5.33.0" },
            { text: "Rounding up runaway text frames...", img: "ui/pub/12.webp?v=5.33.0" }
        ];

        // Preload doodle webp frames so transitions swap cleanly without flash
        PUB_WAIT_STATUS_STEPS.forEach((step) => {
            const preImg = new Image();
            preImg.src = step.img;
        });

        clearInterval(window.convertIntervalPub);
        clearInterval(window.convertPubWaitInterval);
        clearTimeout(window.convertPubWaitFadeTimer);

        let waitTickerStarted = false;
        let waitFinished = false;

        const stopPubWaitTicker = (finalText) => {
            waitFinished = true;
            clearInterval(window.convertIntervalPub);
            clearInterval(window.convertPubWaitInterval);
            clearTimeout(window.convertPubWaitFadeTimer);
            const doodleEl = document.getElementById('convert-doodle-pub');
            if (doodleEl) doodleEl.classList.remove('is-rolling-out', 'is-rolling-in');
            const statusEl = document.getElementById('convert-status-pub');
            if (statusEl) {
                statusEl.classList.remove('is-rolling-out', 'is-rolling-in');
                if (typeof finalText === 'string') {
                    statusEl.innerText = finalText;
                }
            }
        };

        const startPubWaitTicker = () => {
            if (waitTickerStarted || waitFinished) return;
            waitTickerStarted = true;

            const restPool = PUB_WAIT_STATUS_STEPS.slice(2);
            for (let i = restPool.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                const tmp = restPool[i];
                restPool[i] = restPool[j];
                restPool[j] = tmp;
            }
            const queue = [
                PUB_WAIT_STATUS_STEPS[0],
                PUB_WAIT_STATUS_STEPS[1],
                ...restPool
            ];
            let msgIdx = 0;

            const showRolledStep = (step, immediate) => {
                const statusEl = document.getElementById('convert-status-pub');
                const doodleEl = document.getElementById('convert-doodle-pub');
                if (!statusEl || waitFinished) {
                    stopPubWaitTicker();
                    return;
                }
                if (immediate) {
                    statusEl.classList.remove('is-rolling-out', 'is-rolling-in');
                    statusEl.innerText = step.text;
                    if (doodleEl) {
                        doodleEl.classList.remove('is-rolling-out', 'is-rolling-in');
                        doodleEl.src = step.img;
                    }
                    return;
                }
                statusEl.classList.remove('is-rolling-in');
                statusEl.classList.add('is-rolling-out');
                if (doodleEl) {
                    doodleEl.classList.remove('is-rolling-in');
                    doodleEl.classList.add('is-rolling-out');
                }
                clearTimeout(window.convertPubWaitFadeTimer);
                window.convertPubWaitFadeTimer = setTimeout(() => {
                    const liveEl = document.getElementById('convert-status-pub');
                    const liveDoodle = document.getElementById('convert-doodle-pub');
                    if (!liveEl || waitFinished) return;
                    liveEl.classList.remove('is-rolling-out');
                    liveEl.classList.add('is-rolling-in');
                    liveEl.innerText = step.text;
                    if (liveDoodle) {
                        liveDoodle.classList.remove('is-rolling-out');
                        liveDoodle.classList.add('is-rolling-in');
                        liveDoodle.src = step.img;
                    }
                    requestAnimationFrame(() => {
                        if (!waitFinished) {
                            if (liveEl) liveEl.classList.remove('is-rolling-in');
                            if (liveDoodle) liveDoodle.classList.remove('is-rolling-in');
                        }
                    });
                }, 180);
            };

            showRolledStep(queue[0], true);

            window.convertPubWaitInterval = setInterval(() => {
                if (waitFinished || !document.getElementById('convert-status-pub')) {
                    stopPubWaitTicker();
                    return;
                }
                msgIdx = (msgIdx + 1) % queue.length;
                showRolledStep(queue[msgIdx], false);
            }, 2700);

            let fakeProgress = 40;
            clearInterval(window.convertIntervalPub);
            window.convertIntervalPub = setInterval(() => {
                if (waitFinished || !document.getElementById('convert-progress-pub')) {
                    clearInterval(window.convertIntervalPub);
                    return;
                }
                if (fakeProgress < 75) {
                    fakeProgress += 1;
                    setPubProgress(fakeProgress);
                }
            }, 800);
        };

        // --- 3. EXECUTE CONVERSION ---
        const formData = new FormData();
        formData.append('pubFile', file); 

        const xhr = new XMLHttpRequest();
        const pubEndpoint = window.OPENPUB_SERVER_URL
            ? `${window.OPENPUB_SERVER_URL.replace(/\/$/, '')}/api/convert-pub`
            : 'https://tank-til-wisdom-helicopter.trycloudflare.com/api/convert-pub';
        xhr.open('POST', pubEndpoint, true); 

        xhr.upload.onprogress = function(e) {
            if (e.lengthComputable) {
                const percentComplete = (e.loaded / e.total) * 40; 
                setPubProgress(percentComplete);
                
                if (percentComplete >= 40) {
                    startPubWaitTicker();
                }
            }
        };

        xhr.upload.onload = function() {
            if (currentPubProgress < 40) {
                setPubProgress(40);
            }
            startPubWaitTicker();
        };

        xhr.onload = async function() {
            stopPubWaitTicker();
            
            if (xhr.status === 200) {
                setPubProgress(85);
                const statusText = document.getElementById('convert-status-pub');
                if (statusText) statusText.innerText = "Processing Mapping...";
                
                try {
                    const data = JSON.parse(xhr.responseText);
                    const hasOdgV2Payload = Boolean(data && Number(data.odgVersion) >= 2 && data.odgStatus === 'ok' && Array.isArray(data.structuredPages) && data.structuredPages.length > 0);
                    let opPages = [];
                    let keptOdgPages = [];

                    if (hasOdgV2Payload) {
                        const rawPages = data.structuredPages;
                        const keptPages = [];
                        rawPages.forEach((sp, idx) => {
                            const origIdx = (sp && typeof sp.pageIndex === 'number') ? sp.pageIndex : idx;
                            if (window.OpenPubImporter.isDuplicateOdgStoryPage(sp, data)) {
                                console.info(`[OpenPubImporter ODG v2] Skipping duplicate linked-story overflow pageIndex=${origIdx} (matches pageIndex=${sp.duplicateTextOfPageIndex != null ? sp.duplicateTextOfPageIndex : 'duplicateStoryPages'}).`);
                                return;
                            }
                            keptPages.push({ sp, origIdx });
                        });
                        if (keptPages.length === 0 && rawPages.length > 0) {
                            const firstIdx = typeof rawPages[0].pageIndex === 'number' ? rawPages[0].pageIndex : 0;
                            keptPages.push({ sp: rawPages[0], origIdx: firstIdx });
                        }
                        if (keptPages.length > 0) {
                            keptOdgPages = keptPages.map(k => k.sp);
                        }

                        const needsPdfFallback = keptPages.some(({ sp }) => {
                            if (sp.hasComplexVectors === true) return true;
                            const imgs = Array.isArray(sp.images) ? sp.images : [];
                            return imgs.some(im => {
                                const info = data.images && im && im.href ? data.images[im.href] : null;
                                return !info || info.supported === false || !info.dataUri;
                            });
                        });

                        let pdfDoc = null;
                        if (needsPdfFallback && data.pdfData) {
                            const binaryString = window.atob(data.pdfData);
                            const binaryLen = binaryString.length;
                            const bytes = new Uint8Array(binaryLen);
                            for (let i = 0; i < binaryLen; i++) {
                                bytes[i] = binaryString.charCodeAt(i);
                            }
                            pdfDoc = await pdfjsLib.getDocument({ data: bytes }).promise;
                        }

                        for (let k = 0; k < keptPages.length; k++) {
                            const { sp, origIdx } = keptPages[k];
                            const status = document.getElementById('convert-status-pub');
                            if (status) status.innerText = `Assembling Native Layout (Page ${k + 1} of ${keptPages.length})...`;
                            setPubProgress(85 + Math.round(((k + 1) / keptPages.length) * 13));
                            const pageObj = await window.OpenPubImporter.buildOdgV2PageData(sp, data.images || {}, pdfDoc, origIdx);
                            pageObj.id = Date.now() + k + 1;
                            opPages.push(pageObj);
                        }
                    } else {
                        if (data && Number(data.odgVersion) >= 2 && data.odgStatus && data.odgStatus !== 'ok') {
                            console.info(`[OpenPubImporter ODG v2] Falling back to PDF pipeline (odgStatus=${data.odgStatus}${data.odgError ? `: ${data.odgError}` : ''}).`);
                        }
                        const binaryString = window.atob(data.pdfData);
                        const binaryLen = binaryString.length;
                        const bytes = new Uint8Array(binaryLen);
                        for (let i = 0; i < binaryLen; i++) {
                            bytes[i] = binaryString.charCodeAt(i);
                        }

                        const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
                        let hasImages = false;
                        const ops = pdfjsLib.OPS || { paintJpegXObject: 82, paintImageXObject: 85, paintImageMaskXObject: 83 };
                        const imageOps = [ops.paintJpegXObject, ops.paintImageXObject, ops.paintImageMaskXObject];

                        for (let i = 1; i <= pdf.numPages; i++) {
                            const page = await pdf.getPage(i);
                            const opList = await page.getOperatorList();
                            if (opList.fnArray.some(op => imageOps.includes(op))) {
                                hasImages = true; break; 
                            }
                        }

                        for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
                            const page = await pdf.getPage(pageNum);
                            const viewport = page.getViewport({ scale: 1.0 });
                            const ratio = 96 / 72;
                            
                            const pageWidth = Math.round(viewport.width * ratio);
                            const pageHeight = Math.round(viewport.height * ratio);

                            const status = document.getElementById('convert-status-pub');
                            if (status) status.innerText = `Extracting Editable Text (Page ${pageNum})...`;
                            setPubProgress(85 + Math.round((pageNum / pdf.numPages) * 13));

                            const pageResult = await window.OpenPubImporter.processPdfPage(page, pageNum, {
                                isPublisher: true,
                                hasImages,
                                structuredPage: (data.structuredPages && data.structuredPages[pageNum - 1]) || null
                            });
                            const elements = pageResult.elements;

                            const pdfPageFmt = (window.OpenPubImporter && typeof window.OpenPubImporter.detectStandardPageSize === 'function')
                                ? window.OpenPubImporter.detectStandardPageSize(pageWidth / (96 / 25.4), pageHeight / (96 / 25.4))
                                : 'Custom';
                            opPages.push({
                                id: Date.now() + pageNum,
                                width: `${pageWidth}px`, height: `${pageHeight}px`,
                                format: pdfPageFmt,
                                background: "#ffffff", elements: elements,
                                header: "", footer: "", borderStyle: "none", thumb: ""
                            });
                        }
                    }

                    setPubProgress(100);
                    setTimeout(() => {
                        if (typeof window.notifyDesktopNewDocument === 'function') {
                            window.notifyDesktopNewDocument(true);
                        }
                        if (hasOdgV2Payload && window.OpenPubImporter && typeof window.OpenPubImporter.bakeTextWrapAcrossPages === 'function') {
                            window.OpenPubImporter.bakeTextWrapAcrossPages(opPages);
                        }
                        document.getElementById('doc-title').innerText = data.title || 'Untitled Publication';
                        state.pages = opPages;
                        state.hasMasterPage = false;
                        state.headersVisible = false;
                        state.showHeaderFooterOnFirstPage = true;
                        state.pageNumberFormat = 'page-n-of-total';
                        state.fontScheme = null;
                        state.history = [];
                        state.historyIndex = -1;
                        state.currentPageIndex = 0;
                        state.isSpreadMode = Boolean(data && data.twoPageSpread && opPages.length >= 2);
                        state.coverPageAlone = (data && typeof data.coverPageAlone === 'boolean') ? data.coverPageAlone : true;

                        const firstPage = opPages[0] || null;
                        const p0W = parseFloat(firstPage && firstPage.width) || 794;
                        const p0H = parseFloat(firstPage && firstPage.height) || 1123;
                        const detectedFormat = (firstPage && firstPage.format) ||
                            ((window.OpenPubImporter && typeof window.OpenPubImporter.detectStandardPageSize === 'function')
                                ? window.OpenPubImporter.detectStandardPageSize(p0W / (96 / 25.4), p0H / (96 / 25.4))
                                : 'A4');
                        state.format = detectedFormat;
                        if (firstPage && !firstPage.format) firstPage.format = detectedFormat;

                        const detectedMarginPreset = (window.OpenPubImporter && typeof window.OpenPubImporter.detectImportedMarginPreset === 'function')
                            ? window.OpenPubImporter.detectImportedMarginPreset(keptOdgPages.length > 0 ? keptOdgPages : opPages, p0W, p0H, opPages)
                            : 'normal';
                        const marginInchesMap = { none: 0, narrow: 0.25, normal: 0.5, wide: 1.0 };
                        const marginIn = marginInchesMap[detectedMarginPreset] != null ? marginInchesMap[detectedMarginPreset] : 0.5;
                        const activeDpi = state.dpi || 96;
                        const marginPx = Math.round(marginIn * activeDpi);
                        state.margins = { top: marginPx, right: marginPx, bottom: marginPx, left: marginPx };
                        state.marginsDpi = activeDpi;
                        state.marginPreset = detectedMarginPreset;

                        renderPage(state.pages[0]);
                        resetImportedDocumentUiState();
                        if (typeof window.syncSpreadRibbonUI === 'function') window.syncSpreadRibbonUI();
                        if (typeof window.setPageFormatIcon === 'function') window.setPageFormatIcon(detectedFormat);
                        if (typeof window.syncMarginGuideOverlay === 'function') window.syncMarginGuideOverlay();
                        
                        updateSidebar();
                        if(typeof updateThumbnails === 'function') updateThumbnails();
                        if(typeof pushHistory === 'function') pushHistory(); 
                        DialogSystem.close(); 
                    }, 500);

                } catch(err) {
                    console.error(err);
                    DialogSystem.close();
                    DialogSystem.alert('Error', "Failed to assemble layout from the Publisher document.");
                }
            } else {
                DialogSystem.close();
                DialogSystem.alert('Error', "I don't understand, I cannot process this Publisher file.");
            }
        };

        xhr.onerror = function() {
            stopPubWaitTicker();
            DialogSystem.close();
            DialogSystem.alert('Error', "Could not reach the conversion server.");
        };

        xhr.send(formData);
}

/* =========================================================================
   PDF DOCUMENT IMPORT ENGINE (v5.17.0)
   ========================================================================= */
function openPdfDocument(file) {
    if (typeof DashboardSystem !== 'undefined' && DashboardSystem && typeof DashboardSystem.close === 'function') {
        try { DashboardSystem.close(); } catch (e) {}
    }

    // --- 1. THE PRE-FLIGHT MODAL ---
    const promptHtml = `
        <style>
            .op-import-modal { font-family: 'Segoe UI', sans-serif; color: #334155; width: 100%; box-sizing: border-box; }
            .op-import-modal p { margin-top: 0; font-size: 13px; margin-bottom: 12px; font-weight: 500; }
            .op-import-card { display: block; padding: 10px; border: 2px solid #e2e8f0; border-radius: 8px; margin-bottom: 10px; cursor: pointer; transition: all 0.2s ease; background: #ffffff; width: 100%; box-sizing: border-box; }
            .op-import-card:hover { border-color: #94a3b8; background: #f8fafc; }
            .op-import-card:has(input:checked) { border-color: #0ea5e9; background: #f0f9ff; }
            .op-import-card.safe-mode { border-color: #fde68a; background: #fffbeb; }
            .op-import-card.safe-mode:hover { border-color: #fcd34d; background: #fef3c7; }
            .op-import-card.safe-mode:has(input:checked) { border-color: #f59e0b; background: #fef3c7; }
            .op-card-header { display: flex; align-items: center; gap: 8px; margin-bottom: 4px; }
            .op-import-card input[type="radio"] { width: 16px; height: 16px; margin: 0; cursor: pointer; accent-color: #0ea5e9; }
            .op-import-card.safe-mode input[type="radio"] { accent-color: #d97706; }
            .op-import-icon { display: flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 6px; font-size: 13px; }
            .icon-edit { background: #e0f2fe; color: #0284c7; }
            .icon-safe { background: #fef3c7; color: #d97706; }
            .op-import-title { font-weight: 600; font-size: 13px; color: #0f172a; }
            .title-safe { color: #92400e; }
            .op-import-desc { font-size: 11.5px; color: #64748b; line-height: 1.4; margin-left: 24px; display: block; white-space: normal; }
            .desc-safe { color: #92400e; }
            .op-import-actions { display: flex; gap: 8px; margin-top: 15px; width: 100%; box-sizing: border-box; }
            .op-btn { flex: 1; padding: 8px 0; border-radius: 6px; font-weight: 600; font-size: 12.5px; cursor: pointer; transition: all 0.2s; border: none; text-align: center; }
            .op-btn-cancel { background: #f1f5f9; color: #475569; }
            .op-btn-cancel:hover { background: #e2e8f0; color: #0f172a; }
            .op-btn-start { background: #0ea5e9; color: white; }
            .op-btn-start:hover { background: #0284c7; }
        </style>

        <div class="op-import-modal">
            <p>Select how to process this PDF document:</p>
            <label class="op-import-card">
                <div class="op-card-header">
                    <input type="radio" name="importModePdf" id="mode-editable-pdf" value="editable" checked>
                    <div class="op-import-icon icon-edit"><i class="fas fa-file-signature"></i></div>
                    <span class="op-import-title">Editable Text Mode</span>
                </div>
                <span class="op-import-desc">Extracts text, fonts, colors, and layout as editable canvas elements. Best for documents you need to edit.</span>
            </label>

            <label class="op-import-card safe-mode">
                <div class="op-card-header">
                    <input type="radio" name="importModePdf" id="mode-image-pdf" value="image">
                    <div class="op-import-icon icon-safe"><i class="fas fa-file-image"></i></div>
                    <span class="op-import-title title-safe">Flattened Image Mode</span>
                </div>
                <span class="op-import-desc desc-safe">Converts pages to high-res, uneditable images with 100% accurate visual layout.</span>
            </label>

            <div class="op-import-actions">
                <button id="btn-cancel-pdf" class="op-btn op-btn-cancel">Cancel</button>
                <button id="btn-start-pdf" class="op-btn op-btn-start"><i class="fas fa-file-pdf" style="margin-right:6px;"></i>Open PDF</button>
            </div>
        </div>
    `;

    DialogSystem.show('Import PDF Document', promptHtml, null, true);

    setTimeout(() => {
        const dialogContent = document.getElementById('custom-dialog-content');
        if (dialogContent && dialogContent.parentElement) {
            dialogContent.parentElement.style.width = '520px';
            dialogContent.parentElement.style.maxWidth = '95vw';
        }
    }, 10);

    const defaultConfirm = document.getElementById('custom-dialog-confirm');
    if (defaultConfirm) defaultConfirm.style.display = 'none';

    document.getElementById('btn-cancel-pdf').onclick = () => DialogSystem.close();

    document.getElementById('btn-start-pdf').onclick = () => {
        const isImageMode = document.getElementById('mode-image-pdf').checked;

        // --- 2. PROGRESS MODAL ---
        const progressHtml = `
            <div style="text-align:center; padding: 10px;">
                <p id="convert-status-pdf" style="margin-bottom:15px; font-weight:bold;">Reading PDF Document...</p>
                <div style="width:100%; background:#eee; border-radius:10px; overflow:hidden; height:10px;">
                    <div id="convert-progress-pdf" style="width:15%; height:100%; background:var(--selection, #0ea5e9); transition: width 0.3s;"></div>
                </div>
            </div>
        `;

        DialogSystem.show('Processing PDF...', progressHtml, null, true);
        const newConfirm = document.getElementById('custom-dialog-confirm');
        if (newConfirm) newConfirm.style.display = 'none';

        // --- 3. LOCAL EXTRACTION ENGINE ---
        const reader = new FileReader();
        reader.onprogress = (evt) => {
            if (evt.lengthComputable) {
                const pct = Math.round((evt.loaded / evt.total) * 30);
                const pb = document.getElementById('convert-progress-pdf');
                if (pb) pb.style.width = pct + '%';
            }
        };

        reader.onload = async function(evt) {
            try {
                const pb = document.getElementById('convert-progress-pdf');
                if (pb) pb.style.width = '35%';
                const statusText = document.getElementById('convert-status-pdf');
                if (statusText) statusText.innerText = "Analyzing PDF Structure...";

                const bytes = new Uint8Array(evt.target.result);
                if (typeof pdfjsLib === 'undefined') {
                    throw new Error("PDF processing engine (pdfjsLib) is not loaded.");
                }

                const pdf = await pdfjsLib.getDocument({ data: bytes }).promise;
                let opPages = [];
                let hasImages = false;
                const ops = pdfjsLib.OPS || { paintJpegXObject: 82, paintImageXObject: 85, paintImageMaskXObject: 83 };
                const imageOps = [ops.paintJpegXObject, ops.paintImageXObject, ops.paintImageMaskXObject].filter(Boolean);

                for (let i = 1; i <= pdf.numPages; i++) {
                    const p = await pdf.getPage(i);
                    const opList = await p.getOperatorList();
                    if (opList && Array.isArray(opList.fnArray) && opList.fnArray.some(op => imageOps.includes(op))) {
                        hasImages = true;
                        break;
                    }
                }

                for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
                    const page = await pdf.getPage(pageNum);
                    const viewport = page.getViewport({ scale: 1.0 });
                    const ratio = 96 / 72;

                    const pageWidth = Math.round(viewport.width * ratio);
                    const pageHeight = Math.round(viewport.height * ratio);

                    let elements = [];

                    if (isImageMode) {
                        if (statusText) statusText.innerText = `Rendering High-Res Image (Page ${pageNum} of ${pdf.numPages})...`;

                        const viewportImg = page.getViewport({ scale: 2.5 });
                        const canvas = document.createElement('canvas');
                        const ctx = canvas.getContext('2d');
                        canvas.width = viewportImg.width;
                        canvas.height = viewportImg.height;
                        await page.render({ canvasContext: ctx, viewport: viewportImg }).promise;

                        const imgDataUrl = canvas.toDataURL('image/jpeg', 0.95);

                        elements.push({
                            left: "0px", top: "0px", width: "100%", height: "100%",
                            transform: "none", zIndex: "1", type: "box",
                            innerHTML: "", imgSrc: imgDataUrl, clipPath: "", bg: "", cropMode: false,
                            imgStyle: { width: "100%", height: "100%", position: "absolute", pointerEvents: "none" },
                            scaleX: "1", scaleY: "1"
                        });
                    } else {
                        if (statusText) statusText.innerText = `Extracting Editable Text (Page ${pageNum} of ${pdf.numPages})...`;

                        const pageResult = await window.OpenPubImporter.processPdfPage(page, pageNum, {
                            isPublisher: false,
                            nativePdf: true,
                            hasImages,
                            structuredPage: null
                        });
                        elements = pageResult.elements || [];
                    }

                    opPages.push({
                        id: Date.now() + pageNum,
                        width: `${pageWidth}px`, height: `${pageHeight}px`,
                        background: "#ffffff", elements: elements,
                        header: "", footer: "", borderStyle: "none", thumb: ""
                    });

                    if (pb) {
                        const pageProgress = 35 + Math.round((pageNum / pdf.numPages) * 60);
                        pb.style.width = pageProgress + '%';
                    }
                }

                if (pb) pb.style.width = '100%';
                setTimeout(() => {
                    if (typeof window.notifyDesktopNewDocument === 'function') {
                        window.notifyDesktopNewDocument(true);
                    }
                    const docTitle = file.name ? file.name.replace(/\.[^/.]+$/, "") : "Imported_PDF";
                    const titleEl = document.getElementById('doc-title');
                    if (titleEl) titleEl.innerText = docTitle;
                    state.pages = opPages;
                    state.hasMasterPage = false;
                    state.headersVisible = false;
                    state.showHeaderFooterOnFirstPage = true;
                    state.pageNumberFormat = 'page-n-of-total';
                    state.fontScheme = null;
                    state.history = [];
                    state.historyIndex = -1;
                    state.currentPageIndex = 0;
                    renderPage(state.pages[0]);
                    resetImportedDocumentUiState();

                    updateSidebar();
                    if (typeof updateThumbnails === 'function') updateThumbnails();
                    if (typeof pushHistory === 'function') pushHistory();
                    DialogSystem.close();

                    if (typeof window.showToastNotification === 'function') {
                        window.showToastNotification(`Opened PDF: ${docTitle} (${opPages.length} ${opPages.length === 1 ? 'page' : 'pages'})`, 'fa-file-pdf');
                    }
                }, 400);

            } catch (err) {
                console.error("PDF processing error:", err);
                DialogSystem.close();
                DialogSystem.alert('Error', "Failed to assemble layout from the PDF document: " + (err.message || err));
            }
        };

        reader.onerror = function() {
            DialogSystem.close();
            DialogSystem.alert('Error', "Could not read the selected PDF file.");
        };

        reader.readAsArrayBuffer(file);
    };
}
window.openPdfDocument = openPdfDocument;
window.uploadAndConvertPdf = openPdfDocument;

window.handleFileUpload = function(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const fileName = file.name.toLowerCase();
    if (fileName.endsWith('.pdf')) {
        if (typeof openPdfDocument === 'function') openPdfDocument(file);
    } else if (fileName.endsWith('.pub') || fileName.endsWith('.pubx')) {
        if (typeof uploadAndConvertPub === 'function') uploadAndConvertPub(file);
    } else if (fileName.endsWith('.doc') || fileName.endsWith('.docx')) {
        if (typeof uploadAndConvertDoc === 'function') uploadAndConvertDoc(file);
    } else if (window.OP_TIFF && window.OP_TIFF.isTiffFile(file)) {
        window.OP_TIFF.handleFileOpen(file);
    } else if (window.OP_TIFF && typeof window.OP_TIFF.isTiffFileOrMagic === 'function') {
        window.OP_TIFF.isTiffFileOrMagic(file).then((isTiff) => {
            if (isTiff) window.OP_TIFF.handleFileOpen(file);
        });
    }
    e.target.value = '';
};

// ==========================================
// FILE OPEN & INSERTION LOGIC
// ==========================================

// --- STANDARD FILE OPEN MENU ---
const fileOpenEl = document.getElementById('file-open');
if (fileOpenEl) {
    fileOpenEl.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;

        if (typeof DashboardSystem !== 'undefined' && DashboardSystem && typeof DashboardSystem.close === 'function') {
            try { DashboardSystem.close(); } catch (err) {}
        }

        const fileName = file.name.toLowerCase();

        // 1. Handle PDF Documents (.pdf)
        if (fileName.endsWith('.pdf')) {
            if (typeof openPdfDocument === 'function') openPdfDocument(file);
            e.target.value = '';
            return;
        }

        // 2. Handle Publisher Files
        if (fileName.endsWith('.pub') || fileName.endsWith('.pubx')) {
            if (typeof uploadAndConvertPub === 'function') uploadAndConvertPub(file);
            e.target.value = ''; 
            return;
        }

        // 3. Handle Word Documents
        if (fileName.endsWith('.doc') || fileName.endsWith('.docx')) {
            if (typeof uploadAndConvertDoc === 'function') uploadAndConvertDoc(file);
            e.target.value = ''; 
            return;
        }

        // 4. Handle TIFF Images (.tif, .tiff)
        if (window.OP_TIFF && window.OP_TIFF.isTiffFile(file)) {
            window.OP_TIFF.handleFileOpen(file);
            e.target.value = '';
            return;
        }

        // 5. Handle OpenPublisher Native Files (.json or .opub)
        if (fileName.endsWith('.json') || fileName.endsWith('.opub')) {
            const reader = new FileReader();
            window._pendingOpenedOpubName = file.name;
            reader.onload = window.handlePublisherFileLoad;
            reader.readAsText(file);
            e.target.value = ''; 
            return;
        }

        // 6. Fallback magic-byte check for extensionless TIFF files
        if (window.OP_TIFF && typeof window.OP_TIFF.isTiffFileOrMagic === 'function') {
            window.OP_TIFF.isTiffFileOrMagic(file).then((isTiff) => {
                if (isTiff) window.OP_TIFF.handleFileOpen(file);
            });
        }
        e.target.value = '';
    });
}


// --- INSERT FILE (TEXT) MENU ---
document.getElementById('insert-file-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if(!file) return;

    if (!state.selectedEl) {
        if(typeof DialogSystem !== 'undefined') {
            DialogSystem.show('Insert File', 'Please select a text box first to insert the file contents into.');
        } else {
            alert('Please select a text box first to insert the file contents into.');
        }
        e.target.value = '';
        return;
    }

    const reader = new FileReader();
    reader.onload = (evt) => {
        try {
            const data = JSON.parse(evt.target.result);
            let combinedText = '';
            if (data.pages && Array.isArray(data.pages)) {
                data.pages.forEach(page => {
                    if (page.elements && Array.isArray(page.elements)) {
                        page.elements.forEach(el => {
                            // Strictly only process generic boxes (which text boxes are)
                            if (el.type !== 'box' && el.type !== 'text' && el.type !== undefined) return;
                            if (el.isImage || el.isImageFallback) return;
                            if (!el.innerHTML) return;

                            const temp = document.createElement('div');
                            temp.innerHTML = el.innerHTML;
                            
                            // Text boxes are characterized by having a contenteditable region
                            const editableNode = temp.querySelector('[contenteditable="true"]');
                            if (!editableNode) return; // If it's not editable, it's not a text box (e.g. a grouped shape)

                            // WordArt sometimes sneaks in if it was editable, filter it out
                            if (temp.querySelector('.wa-text') || temp.querySelector('svg')) return;

                            // Scrape ONLY the pure text/html content, leaving behind the layout wrappers
                            let cleanHTML = editableNode.innerHTML.trim();
                            const isPlaceholder = (typeof window.isDefaultTextPlaceholder === 'function')
                                ? window.isDefaultTextPlaceholder(editableNode)
                                : (cleanHTML === 'Click to edit text');
                            if (cleanHTML && !isPlaceholder && cleanHTML !== '<br>') {
                                // Add a paragraph break between distinct text boxes
                                combinedText += cleanHTML + '<br><br>';
                            }
                        });
                    }
                });
            }
            
            if (combinedText) {
                const contentNode = state.selectedEl.querySelector('.element-content');
                // The target element's editable area is inside element-content > div
                const targetEditableNode = contentNode ? (contentNode.querySelector('[contenteditable="true"]') || contentNode) : null;
                
                if (targetEditableNode) {
                    targetEditableNode.innerHTML += combinedText;
                    if(typeof saveState === 'function') saveState();
                    if(typeof pushHistory === 'function') pushHistory();
                    if(typeof DialogSystem !== 'undefined') {
                        DialogSystem.show('Insert File', 'Text successfully imported from the document and poured into your selected box.');
                    }
                } else {
                    if(typeof DialogSystem !== 'undefined') {
                        DialogSystem.show('Insert File', 'Could not insert text into the selected element.');
                    }
                }
            } else {
                if(typeof DialogSystem !== 'undefined') {
                    DialogSystem.show('Insert File', 'No text found in the selected document to import.');
                }
            }
        } catch(err) {
            console.error(err);
            if(typeof DialogSystem !== 'undefined') {
                DialogSystem.show('Error', 'Failed to read or parse the file. Ensure it is a valid OpenPublisher document.');
            }
        }
        e.target.value = '';
    };
    reader.readAsText(file);
});
