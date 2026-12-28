// OpenPublisher Print Engine (v5.23.0)
function sanitizeImageContentCssLocal(cssText, stripTransform) {
    if (typeof window !== 'undefined' && typeof window.sanitizeImageContentCssForPrint === 'function') {
        return window.sanitizeImageContentCssForPrint(cssText, stripTransform);
    }
    let cleaned = String(cssText || '');
    cleaned = cleaned.replace(/(?:^|;)\s*filter\s*:[^;]*/gi, '');
    cleaned = cleaned.replace(/(?:^|;)\s*(?:-webkit-)?clip-path\s*:[^;]*/gi, '');
    if (stripTransform) {
        cleaned = cleaned.replace(/(?:^|;)\s*transform\s*:[^;]*/gi, '');
    }
    return cleaned.replace(/^[\s;]+|[\s;]+$/g, '');
}

function ensurePrintImageContentBox(el, elDiv, img, opts) {
    if (typeof window !== 'undefined' && typeof window.createPrintImageContentBox === 'function') {
        return window.createPrintImageContentBox(el, elDiv, img, opts);
    }
    const o = opts || {};
    const contentDiv = document.createElement('div');
    contentDiv.className = 'element-content';
    const cleanedCss = sanitizeImageContentCssLocal(el && el.contentCssText, Boolean(o.hasScaleTransform));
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

(function installNativePrintHooks() {

    function shouldApplyCors(url) {
        if (!url || typeof url !== 'string') return false;
        const trimmed = url.trim();
        if (trimmed.startsWith('data:') || trimmed.startsWith('blob:') || trimmed.startsWith('file:')) return false;
        if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) return false;
        if (typeof window !== 'undefined' && window.location && window.location.origin && window.location.origin !== 'null') {
            if (trimmed.startsWith(window.location.origin)) return false;
        }
        try {
            const parsed = new URL(trimmed);
            if (typeof window !== 'undefined' && window.location && window.location.origin && window.location.origin !== 'null' && parsed.origin === window.location.origin) {
                return false;
            }
            const host = (parsed.hostname || '').toLowerCase();
            if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]') {
                return false;
            }
        } catch (_) {}
        return true;
    }
    window.shouldApplyCors = shouldApplyCors;

    function rewriteSvgIdsForPrint(html, suffix) {
        if (!html || typeof html !== 'string' || !/<svg\b/i.test(html)) return html;
        const safeSuffix = String(suffix || '').replace(/[^a-zA-Z0-9_-]/g, '');
        if (!safeSuffix) return html;

        return html.replace(/<svg\b[\s\S]*?<\/svg>/gi, (svgBlock) => {
            const declaredIds = [];
            const seen = new Set();
            const idRe = /\bid=["']([^"']+)["']/gi;
            let m;
            while ((m = idRe.exec(svgBlock)) !== null) {
                const origId = m[1];
                if (!origId || origId.endsWith(safeSuffix) || seen.has(origId)) continue;
                seen.add(origId);
                declaredIds.push(origId);
            }
            if (declaredIds.length === 0) return svgBlock;

            let updated = svgBlock;
            for (const origId of declaredIds) {
                const esc = origId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const nextId = `${origId}${safeSuffix}`;
                updated = updated.replace(new RegExp(`(\\bid=["'])${esc}(["'])`, 'g'), `$1${nextId}$2`);
                updated = updated.replace(new RegExp(`url\\(\\s*(["']?)#${esc}\\1\\s*\\)`, 'g'), `url(#${nextId})`);
                updated = updated.replace(new RegExp(`((?:xlink:)?href=["'])#${esc}(["'])`, 'g'), `$1#${nextId}$2`);
            }
            return updated;
        });
    }
    window.rewriteSvgIdsForPrint = rewriteSvgIdsForPrint;

    async function buildPrintDOM() {
        let pagesToPrint = state && state.pages ? state.pages : [];
        if ((window._isBookletPrinting || window._isMultiUpPrinting) && window._imposedSpreads) {
            pagesToPrint = window._imposedSpreads;
        }

        if (pagesToPrint && pagesToPrint.length > 0) {
            if (!window._isBookletPrinting && !window._isMultiUpPrinting && typeof serializeCurrentPage === 'function') {
                pagesToPrint[state.currentPageIndex] = serializeCurrentPage();
                if (state && state.isSpreadMode && typeof window.buildSpreadExportPages === 'function') {
                    pagesToPrint = window.buildSpreadExportPages(state.pages, !!state.hasMasterPage, state.coverPageAlone !== false);
                }
            }
        }

        if (document.fonts && document.fonts.ready) {
            try {
                await document.fonts.ready;
            } catch (e) {}
        }

        let isLandscape = false;
        // Precise Browser Detection
        const isChrome = /Chrome/.test(navigator.userAgent) && /Google Inc/.test(navigator.vendor);
        const isFirefox = navigator.userAgent.toLowerCase().indexOf('firefox') > -1;
        const browserClass = isFirefox ? 'op-ff' : (isChrome ? 'op-ch' : 'op-std');

        let pW = '794px';
        let pH = '1123px';
        
        if (pagesToPrint && pagesToPrint.length > 0) {
            const firstPage = pagesToPrint[0];
            pW = firstPage.width || '794px';
            pH = firstPage.height || '1123px';
            if (parseFloat(pW) > parseFloat(pH)) isLandscape = true;
        }

        const oldStyles = document.querySelectorAll('.op-dynamic-print-style');
        oldStyles.forEach(s => s.remove());

        const printStyle = document.createElement('style');
        printStyle.className = 'op-dynamic-print-style';
        document.head.appendChild(printStyle);
        
        printStyle.innerHTML = `
            @media print {
                @page { 
                    size: ${isLandscape ? 'landscape' : 'portrait'}; 
                    margin: 0 !important; 
                }
                
                html, body {
                    margin: 0 !important; padding: 0 !important;
                    width: 100% !important; height: 100% !important;
                    background: white !important; overflow: hidden !important;
                }
                
                body > *:not(#op-print-spooler) { display: none !important; }
                
                #op-print-spooler { 
                    display: block !important;
                    position: fixed !important;
                    top: 0 !important; left: 0 !important;
                    width: 100vw !important; height: 100vh !important;
                    background: white !important;
                }
                
                .op-print-page {
                    position: relative !important;
                    width: ${pW} !important; height: ${pH} !important;
                    background: transparent !important;
                    margin: ${isLandscape ? '0' : '0 auto'} !important;
                    overflow: visible !important; 
                    page-break-after: always !important;
                }

                .op-print-scaler {
                    position: absolute !important;
                    width: 100% !important; height: 100% !important;
                    -webkit-print-color-adjust: exact !important;
                    print-color-adjust: exact !important;
                }

                /* ✨ UNIVERSAL LANDSCAPE (UNTOUCHED) ✨ */
                ${isLandscape ? `
                .op-print-scaler {
                    top: 0 !important;
                    left: 0 !important;
                    transform: scaleX(1.02) scaleY(1.025) !important;
                    transform-origin: top left !important;
                }
                ` : `
                /* ✨ FIREFOX PORTRAIT CLASS (HEAVY DROP) ✨ */
                #op-print-spooler.op-ff .op-print-scaler {
                    /* ✨ Shoved down to 15px to clear the top crop ✨ */
                    top: 15px !important;
                    left: 1px !important;
                    transform: scale(1.025) !important;
                    transform-origin: center center !important;
                }

                /* ✨ CHROME PORTRAIT CLASS (UNTOUCHED) ✨ */
                #op-print-spooler.op-ch .op-print-scaler {
                    top: -8px !important;
                    left: 1px !important;
                    transform: scaleX(1.025) scaleY(1.035) !important;
                    transform-origin: top center !important;
                }
                `}
            }
        `;

        let printSpooler = document.getElementById('op-print-spooler');
        if (!printSpooler) {
            printSpooler = document.createElement('div');
            printSpooler.id = 'op-print-spooler';
            document.body.appendChild(printSpooler);
        }
        
        // Apply the specific browser class directly to the spooler
        printSpooler.className = browserClass;
        printSpooler.innerHTML = '';

        if (pagesToPrint) {
            for (let pageIdx = 0; pageIdx < pagesToPrint.length; pageIdx++) {
                if (typeof state !== 'undefined' && state && state.hasMasterPage && pagesToPrint === state.pages && pagesToPrint.length > 1 && pageIdx === 0) {
                    continue;
                }
                const page = pagesToPrint[pageIdx];
                let pageWrapper = document.createElement('div');
                pageWrapper.className = 'op-print-page';
                let scaler = document.createElement('div');
                scaler.className = 'op-print-scaler';
                scaler.style.background = page.background || '#ffffff';
                scaler.style.fontFamily = "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif";
                pageWrapper.appendChild(scaler);
                printSpooler.appendChild(pageWrapper);

                // Inherit Master Page elements cleanly when not ignored
                let baseElements = page.elements || [];
                if (typeof state !== 'undefined' && state && state.hasMasterPage && pageIdx > 0 && pagesToPrint === state.pages && state.pages[0] && state.pages[0].elements && !page.ignoreMasterPage) {
                    baseElements = state.pages[0].elements.concat(baseElements);
                }

                // Document Watermark Rendering
                if (window.WatermarkEngine) {
                    const wmConfig = (typeof window.WatermarkEngine.getWatermarkForPage === 'function')
                        ? window.WatermarkEngine.getWatermarkForPage(pageIdx, pagesToPrint.length, page)
                        : ((state && state.watermark && window.WatermarkEngine.shouldApplyToPage(state.watermark, pageIdx, pagesToPrint.length)) ? state.watermark : null);
                    if (wmConfig) {
                        const wmDiv = document.createElement('div');
                        wmDiv.className = 'op-print-watermark';
                        const z = (wmConfig.layer === 'front') ? 2400 : 0;
                        wmDiv.style.cssText = `position: absolute; inset: 0; pointer-events: none; z-index: ${z}; overflow: hidden;`;
                        const pwNum = parseFloat(page.width) || 794;
                        const phNum = parseFloat(page.height) || 1123;
                        wmDiv.innerHTML = window.WatermarkEngine.generateWatermarkHTML(wmConfig, pwNum, phNum, false);
                        scaler.appendChild(wmDiv);
                    }
                }

                let elementsToRender = baseElements;
                
                // Final safety check: if this page has ignoreBackground=true, forcefully strip any residual theme wrappers
                if (page.ignoreBackground) {
                    elementsToRender = elementsToRender.filter(el => !(el.innerHTML && (el.innerHTML.includes('op-theme-container') || el.innerHTML.includes('op-theme-bg'))));
                }
                
                elementsToRender.forEach((el, elIdx) => {
                    let elDiv = document.createElement('div');
                    elDiv.className = 'pub-element';
                    if (el.id) elDiv.id = el.id;
                    if (el.type) elDiv.setAttribute('data-type', el.type);
                    if (el.type === 'advertisement') elDiv.classList.add('has-advertisement');
                    if (el.filterAttributes) {
                        for (const [attrName, attrVal] of Object.entries(el.filterAttributes)) {
                            elDiv.setAttribute(attrName, attrVal);
                        }
                    }
                    if (el.arrowStyle) elDiv.setAttribute('data-arrow-style', el.arrowStyle);
                    if (el.arrowHead) {
                        elDiv.setAttribute('data-arrow-head', el.arrowHead);
                        elDiv.setAttribute('data-arrow-head-px', el.arrowHead);
                        elDiv.setAttribute('data-arrow-head-length', el.arrowHead);
                    }
                    if (el.arrowStrokeWidth) elDiv.setAttribute('data-arrow-stroke-width', el.arrowStrokeWidth);

                    elDiv.style.position = 'absolute';
                    elDiv.style.left = el.left;
                    elDiv.style.top = el.top;
                    elDiv.style.width = el.width;
                    elDiv.style.height = el.height;
                    elDiv.style.zIndex = el.zIndex;
                    elDiv.style.transform = el.transform || 'none';

                    if (el.imgSrc) {
                        let img = document.createElement('img');
                        if (typeof shouldApplyCors === 'function' && shouldApplyCors(el.imgSrc)) {
                            img.crossOrigin = 'anonymous';
                            img.setAttribute('crossorigin', 'anonymous');
                        }
                        img.src = el.imgSrc;
                        if (el.altText) img.alt = el.altText;
                        if (el.imgStyle) Object.assign(img.style, el.imgStyle);
                        img.style.display = 'block';
                        if (el.type === 'emoji') {
                            img.style.width = '100%';
                            img.style.height = '100%';
                            img.style.objectFit = 'fill';
                        }
                        elDiv.style.overflow = 'visible';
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
                        const sX = el.scaleX || "1";
                        const sY = el.scaleY || "1";
                        if (sX !== "1" || sY !== "1") {
                            img.style.transform = `scale(${sX}, ${sY})`;
                            img.style.transformOrigin = 'center center';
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

                        const contentDiv = ensurePrintImageContentBox(el, elDiv, img, {
                            filterStr: fStr,
                            clipPath: effectiveClip,
                            frameDiv,
                            hasScaleTransform: (sX !== "1" || sY !== "1")
                        });
                        elDiv.appendChild(contentDiv);
                    } else {
                        const livePaper = (typeof document !== 'undefined') ? document.getElementById('paper') : null;
                        const shadowInfo = window.extractElementShadowForPrint ? window.extractElementShadowForPrint(el, page, livePaper) : { boxShadow: '', filter: '' };
                        const brPx = window.extractBorderRadiusForPrint ? window.extractBorderRadiusForPrint(el, el.contentCssText, livePaper) : 0;
                        const elW = parseFloat(el.width) || 260;
                        const elH = parseFloat(el.height) || 100;
                        
                        let underlay = null;
                        if ((shadowInfo.boxShadow || shadowInfo.filter) && window.generateShadowUnderlayDataURL) {
                            underlay = window.generateShadowUnderlayDataURL(elW, elH, brPx, shadowInfo.boxShadow, shadowInfo.filter, 2);
                        }

                        const sX = el.scaleX || "1";
                        const sY = el.scaleY || "1";
                        let cleanHTML = el.innerHTML.replace(/contenteditable="true"/g, 'contenteditable="false"');
                        cleanHTML = rewriteSvgIdsForPrint(cleanHTML, `_opprint_${pageIdx}_${elIdx}`);
                        
                        let css = el.contentCssText || `transform: scale(${sX}, ${sY}); width:100%; height:100%; transform-origin: center center; outline: none; border: none;`;
                        css += '; overflow: visible !important;';
                        
                        let pVal = null;
                        css = css.replace(/perspective\s*\(\s*([^)]+)\s*\)/i, (match, p1) => { pVal = p1; return ''; });
                        if (pVal) { elDiv.style.perspective = pVal; elDiv.style.perspectiveOrigin = 'center'; }
                        
                        css = css.replace(/transform-style:\s*preserve-3d;?/gi, '').replace(/backface-visibility:\s*hidden;?/gi, '');
                        if (!/(?:^|;)\s*width\s*:/i.test(css)) css += '; width:100%';
                        if (!/(?:^|;)\s*height\s*:/i.test(css)) css += '; height:100%';
                        
                        let underlayHTML = '';
                        if (underlay) {
                            css = css.replace(/box-shadow:\s*[^;]+;?/gi, '').replace(/drop-shadow\((?:[^)(]+|\([^)(]*\))*\)/gi, '');
                            css += '; box-shadow: none !important;';
                            cleanHTML = cleanHTML.replace(/box-shadow:\s*[^;"]+;?/gi, 'box-shadow: none !important;');
                            cleanHTML = cleanHTML.replace(/filter:\s*[^;"]*drop-shadow\((?:[^)(]+|\([^)(]*\))*\)[^;"]*;?/gi, '');
                            underlayHTML = `<img class="op-print-shadow-underlay" src="${underlay.dataUrl}" style="position: absolute; left: -${underlay.pad}px; top: -${underlay.pad}px; width: ${underlay.totalW}px; height: ${underlay.totalH}px; pointer-events: none; z-index: 0; display: block; border: none; outline: none; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important;">`;
                        }

                        elDiv.style.overflow = 'visible';
                        elDiv.innerHTML = `${underlayHTML}<div class="element-content" style="${css}; position: relative; z-index: 1;">${cleanHTML}</div>`;
                    }
                    scaler.appendChild(elDiv);
                });

                // High-res Border Art, Booklet Halves, Spreads & CSS Page Border Print Rendering
                if (typeof window.createPrintPageBorderNodes === 'function') {
                    const borderNodes = window.createPrintPageBorderNodes(
                        page,
                        pageIdx,
                        pagesToPrint,
                        parseFloat(page.width) || 794,
                        parseFloat(page.height) || 1123
                    );
                    borderNodes.forEach(bn => {
                        if (bn.id === 'native-border-art-border' && scaler.querySelector('#native-border-art-border, .border-art-wrapper')) return;
                        if (bn.classList && bn.classList.contains('page-border-container') && scaler.querySelector('.page-border-container, #native-blueprint-border')) return;
                        scaler.appendChild(bn);
                    });
                }

                if (window.MasterHeaderFooterEngine) {
                    const isDocPagesList = (pagesToPrint === state.pages);
                    const metrics = isDocPagesList
                        ? window.MasterHeaderFooterEngine.getDocumentPageMetrics(pageIdx)
                        : { isMaster: false, docPageNum: pageIdx + 1, totalDocPages: pagesToPrint.length };
                    const hfHtml = window.MasterHeaderFooterEngine.buildExportHeaderFooterHtml(
                        page,
                        isDocPagesList ? pageIdx : -1,
                        metrics.docPageNum,
                        metrics.totalDocPages
                    );
                    if (hfHtml) scaler.insertAdjacentHTML('beforeend', hfHtml);
                    window.MasterHeaderFooterEngine.resolvePageNumberTokensInContainer(scaler, metrics.docPageNum, metrics.totalDocPages);
                }

                // ✨ HIGH-RES WORDART PRINT BAKING (Native Browser Print Spooler) ✨
                const betaWordArts = Array.from(scaler.querySelectorAll('.beta-wa-img'));
                betaWordArts.forEach(waImg => {
                    const text = waImg.getAttribute('data-beta-wa-text');
                    const styleId = parseInt(waImg.getAttribute('data-beta-wa-style'), 10);
                    if (text && styleId && typeof window.renderWordArtCanvasSync === 'function') {
                        const parentEl = waImg.closest('.pub-element') || waImg.parentElement;
                        const dispW = parentEl ? (parseFloat(parentEl.style.width) || parentEl.offsetWidth || 800) : 800;
                        const dispH = parentEl ? (parseFloat(parentEl.style.height) || parentEl.offsetHeight || 200) : 200;
                        const baseW = parentEl ? (parseFloat(parentEl.getAttribute('data-beta-wa-basew')) || 600) : 600;
                        const baseH = parentEl ? (parseFloat(parentEl.getAttribute('data-beta-wa-baseh')) || 130) : 130;
                        const targetW = Math.max(1600, Math.min(6000, Math.round(dispW * 4.0)));
                        const targetH = Math.max(600, Math.min(4500, Math.round(dispH * 4.0)));
                        const scaleX = Math.max(1.0, Math.min(12.0, targetW / baseW));
                        const scaleY = Math.max(1.0, Math.min(18.0, targetH / baseH));
                        try {
                            const highResSrc = window.renderWordArtCanvasSync(text, styleId, false, scaleX, scaleY);
                            if (highResSrc) waImg.src = highResSrc;
                        } catch (err) {
                            console.warn('[Print Engine] Failed to upscale WordArt for spooler:', err);
                        }
                    }
                });

                // ✨ HIGH-RES SMART ARROW PRINT BAKING (Native Browser Print Spooler) ✨
                const arrowTargets = Array.from(scaler.querySelectorAll('[data-type="smart-arrow"], .pub-element[data-type="smart-arrow"], svg.smart-arrow-svg'));
                const smartArrows = Array.from(new Set(arrowTargets.map(el => (el.classList && el.classList.contains('smart-arrow-svg')) ? (el.closest('[data-type="smart-arrow"]') || el.closest('.pub-element') || el) : el)));
                smartArrows.forEach(arrowEl => {
                    if (typeof window.bakeSmartArrowForPrint === 'function') {
                        window.bakeSmartArrowForPrint(arrowEl, 4.0);
                    }
                });

                // Ensure pixel-space Parametric AutoShapes & Smart Arrows scale strokes natively in browser print
                scaler.querySelectorAll('.pub-element[data-shape-id], .pub-element[data-type="smart-arrow"]').forEach(shapeEl => {
                    shapeEl.style.overflow = 'visible';
                    const contentEl = shapeEl.querySelector('.element-content');
                    if (contentEl) contentEl.style.overflow = 'visible';
                    shapeEl.querySelectorAll('[vector-effect]').forEach(node => node.removeAttribute('vector-effect'));
                });

                // ✨ HIGH-RES LEGACY WORDART PRINT BAKING (Native Browser Print Spooler) (v5.11.16) ✨
                // 1. Immediately hoist any custom text colors directly onto .wa-text with !important
                scaler.querySelectorAll('.wa-text').forEach(wa => {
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
                    wa.querySelectorAll('[style*="color"]').forEach(el => {
                        if (el.style && el.style.color) {
                            el.style.setProperty('color', el.style.color, 'important');
                            el.style.setProperty('-webkit-text-fill-color', el.style.color, 'important');
                        }
                    });
                    wa.querySelectorAll('font[color]').forEach(f => {
                        const fc = f.getAttribute('color');
                        if (fc) {
                            f.style.setProperty('color', fc, 'important');
                            f.style.setProperty('-webkit-text-fill-color', fc, 'important');
                        }
                    });
                });

                const legacyWordArtNodes = Array.from(scaler.querySelectorAll('.wa-wrapper, .wa-text')).map(el => el.closest('.pub-element') || el.closest('.element-content') || el);
                const uniqueLegacyWordArts = Array.from(new Set(legacyWordArtNodes)).filter(el => {
                    return el && el.querySelector && el.querySelector('.wa-text') && !el.querySelector('img.wa-baked-img');
                });

                // Synchronous Fast-Path: Immediately rasterize supported styles before any microtask yields
                for (const waEl of uniqueLegacyWordArts) {
                    if (typeof window.bakeLegacyWordArtForPrintSync === 'function') {
                        try {
                            window.bakeLegacyWordArtForPrintSync(waEl, 4.0);
                        } catch (e) {}
                    }
                }

                // Asynchronous Engine: High-fidelity SVG ForeignObject for complex gradients/stripes
                for (const waEl of uniqueLegacyWordArts) {
                    if (waEl.querySelector && !waEl.querySelector('img.wa-baked-img') && typeof window.bakeLegacyWordArtForPrint === 'function') {
                        try {
                            await window.bakeLegacyWordArtForPrint(waEl, 4.0);
                        } catch (e) {
                            if (typeof window.bakeLegacyWordArtForPrintSync === 'function') {
                                window.bakeLegacyWordArtForPrintSync(waEl, 4.0);
                            }
                        }
                    }
                }

                // Vector Advertisement Print Overflow Allowance (v5.19.1)
                if (typeof window.prepareAdvertisementsForPrint === 'function') {
                    await window.prepareAdvertisementsForPrint(scaler, 3.0);
                } else if (window.AdvertisementEngine && typeof window.AdvertisementEngine.prepareForPrint === 'function') {
                    await window.AdvertisementEngine.prepareForPrint(scaler, 3.0);
                }

                // ✨ NORMALIZE MULTI-LINE INLINE TEXT BACKGROUNDS (Pasted CSS / Highlights) FOR PRINT SPOOLER ✨
                if (typeof window.normalizeTextBackgroundsForPrint === 'function') {
                    window.normalizeTextBackgroundsForPrint(scaler);
                }

                // Pre-flight: Strip interactive handles and non-printable elements
                scaler.querySelectorAll('.pb-drag-handle, #pb-float-toolbar, .no-print, .op-toc-update-badge').forEach(el => el.remove());
                scaler.querySelectorAll('.pub-element[data-type="progress-bar"] .op-print-shadow-underlay, .progress-bar-widget .op-print-shadow-underlay, .pub-element[data-type="chart"] .op-print-shadow-underlay').forEach(el => el.remove());
                if (window.VariableFontsEngine && typeof window.VariableFontsEngine.getUsedVariableFontsInDocument === 'function') {
                    const usedVfs = window.VariableFontsEngine.getUsedVariableFontsInDocument();
                    await Promise.all(usedVfs.map(vf => window.VariableFontsEngine.ensureFontLoaded(vf.family)));
                }

                // ✨ UNIVERSAL IMAGE ASPECT RATIO & OBJECT-FIT NORMALIZATION FOR PRINT SPOOLER (v5.19.9) ✨
                if (typeof normalizeObjectFitImagesForPrint === 'function') {
                    await normalizeObjectFitImagesForPrint(scaler, 2);
                }

                // ✨ PROGRESS BAR STRIPE NORMALIZATION FOR PRINT SPOOLER (v5.17.0) ✨
                if (window.ProgressBarEngine && typeof window.ProgressBarEngine.createStripePatternDataURL === 'function') {
                    scaler.querySelectorAll('.pb-fill, .pb-pip, [style*="repeating-linear-gradient"]').forEach(el => {
                        const bg = el.style.backgroundImage || el.style.background || '';
                        if (bg.includes('repeating-linear-gradient')) {
                            const parsed = window.ProgressBarEngine.parseStripeGradient(bg);
                            if (parsed) {
                                const stripePng = window.ProgressBarEngine.createStripePatternDataURL(parsed.c1, parsed.c2, parsed.stripeWidth);
                                if (stripePng) {
                                    el.style.backgroundImage = `url(${stripePng})`;
                                    el.style.backgroundRepeat = 'repeat';
                                    el.style.backgroundColor = parsed.c1;
                                }
                            }
                        }
                    });
                }
            }
        }
    }

    window.buildPrintDOM = buildPrintDOM;
    window.addEventListener('beforeprint', buildPrintDOM);
    window.addEventListener('afterprint', () => {
        const spooler = document.getElementById('op-print-spooler');
        if (spooler) {
            spooler.innerHTML = '';
            spooler.className = '';
        }
    });

    // Maintain imposition state until user interaction (never wipe mid-flight during an active print job)
    const clearImpositionState = () => {
        if (window._isPrintJobRunning) return;
        window._isBookletPrinting = false;
        window._isMultiUpPrinting = false;
        window._imposedSpreads = null;
    };
    window.addEventListener('mousedown', clearImpositionState);
    window.addEventListener('keydown', clearImpositionState);
    window.addEventListener('touchstart', clearImpositionState);

    window.printFullDocumentDirect = async (isImposed = false) => {
        if (window.is3DViewActive && typeof window.exit3DView === 'function') {
            window.exit3DView();
        }
        if (!isImposed) clearImpositionState();
        
        // Build print spooler DOM and await all high-DPI baking (v5.11.16)
        if (typeof buildPrintDOM === 'function') {
            await buildPrintDOM();
        }

        if (window.OP_Desktop_API) {
            // Need to manually build and cleanup if we bypass the browser's native beforeprint/afterprint events
            await window.OP_Desktop_API.triggerCustomPrint();
            const spooler = document.getElementById('op-print-spooler');
            if (spooler) {
                spooler.innerHTML = '';
                spooler.className = '';
            }
        } else {
            window.print();
        }
    };

    window.printFullDocument = async (isBooklet = false) => {
        if (window.is3DViewActive && typeof window.exit3DView === 'function') {
            window.exit3DView();
        }
        if (!isBooklet && !window._isMultiUpPrinting) clearImpositionState();

        // Smart pre-flight detection for business-card sized documents
        if (!isBooklet && !window._isMultiUpPrinting && typeof state !== 'undefined' && state.pages && state.pages.length > 0) {
            const firstPage = state.pages[0];
            if (typeof window.isCardSizedPage === 'function' && window.isCardSizedPage(firstPage) && typeof window.showCardSheetPromptModal === 'function') {
                window.showCardSheetPromptModal();
                return;
            }
        }

        return window.printFullDocumentDirect(isBooklet || window._isMultiUpPrinting);
    };
})();


(function installPhysicalPrintEngine() {
    console.log("[Print Engine] Initializing Sandbox Iframe Print sequence v5.9.1...");

    // 1. Purge all legacy print styles and spoolers from the DOM
    document.querySelectorAll('.op-dynamic-print-style, #op-master-print-css, #op-legacy-viewport-fix, #op-legacy-ratio-fix, #op-definitive-scale-fix').forEach(e => e.remove());
    const oldSpooler = document.getElementById('op-print-spooler');
    if (oldSpooler) oldSpooler.remove();
    document.querySelectorAll('.op-print-frame').forEach(f => f.remove());

    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    const loadImageStrict = (imgEl, src) => new Promise((resolve) => {
        let settled = false;
        const done = () => {
            if (!settled) {
                settled = true;
                resolve();
            }
        };
        imgEl.onload = done;
        imgEl.onerror = done;
        if (typeof shouldApplyCors === 'function' && shouldApplyCors(src)) {
            imgEl.crossOrigin = 'anonymous';
            imgEl.setAttribute('crossorigin', 'anonymous');
        } else {
            imgEl.removeAttribute('crossorigin');
            imgEl.crossOrigin = null;
        }
        if (imgEl.complete && imgEl.naturalWidth !== undefined && imgEl.naturalWidth > 0 && imgEl.src === src) {
            done();
            return;
        }
        if (imgEl.src !== src) {
            imgEl.src = src;
        }
        if (imgEl.complete && imgEl.naturalWidth !== undefined && imgEl.naturalWidth > 0) {
            done();
            return;
        }
        setTimeout(done, 4000); // 4s safety timeout ensures print never hangs while giving adequate time for network images
    });

    const PRINT_PNG_MAX_BYTES = 6 * 1024 * 1024; // Keep lossless PNG unless single page exceeds 6 MB

    function decodeSvgBase64Utf8(b64) {
        const cleanB64 = String(b64 || '').replace(/\s+/g, '');
        const binary = atob(cleanB64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
            bytes[i] = binary.charCodeAt(i);
        }
        if (typeof TextDecoder !== 'undefined') {
            return new TextDecoder('utf-8').decode(bytes);
        }
        return decodeURIComponent(escape(binary));
    }

    function parseSvgLengthPx(raw) {
        const m = String(raw || '').trim().match(/^([0-9]*\.?[0-9]+)\s*(px|pt|pc|in|mm|cm)?$/i);
        if (!m) return NaN;
        const val = parseFloat(m[1]);
        if (!Number.isFinite(val) || val <= 0) return NaN;
        const unit = (m[2] || 'px').toLowerCase();
        if (unit === 'pt') return val * (96 / 72);
        if (unit === 'pc') return val * 16;
        if (unit === 'in') return val * 96;
        if (unit === 'mm') return val * (96 / 25.4);
        if (unit === 'cm') return val * (96 / 2.54);
        return val;
    }

    function normalizeSvgMarkupForPrint(svgText, targetW, targetH, stretchFill) {
        if (!svgText || typeof svgText !== 'string') return svgText;
        const withoutComments = svgText.replace(/<!--[\s\S]*?-->/g, '');
        const openMatch = withoutComments.match(/<svg\b([^>]*)>/i);
        if (!openMatch) return svgText;

        let attrs = openMatch[1] || '';
        const vbMatch = attrs.match(/\bviewBox\s*=\s*(['"])([^'"]*)\1/i);
        const wMatch = attrs.match(/\bwidth\s*=\s*(['"])([^'"]*)\1/i);
        const hMatch = attrs.match(/\bheight\s*=\s*(['"])([^'"]*)\1/i);

        let vbW = NaN;
        let vbH = NaN;
        if (vbMatch) {
            const vbNums = vbMatch[2].trim().split(/[\s,]+/).map(Number);
            if (vbNums.length === 4 && Number.isFinite(vbNums[2]) && vbNums[2] > 0 && Number.isFinite(vbNums[3]) && vbNums[3] > 0) {
                vbW = vbNums[2];
                vbH = vbNums[3];
            }
        }
        const origW = wMatch ? parseSvgLengthPx(wMatch[2]) : NaN;
        const origH = hMatch ? parseSvgLengthPx(hMatch[2]) : NaN;

        // Strip existing width, height, and preserveAspectRatio on the root <svg> only so Firefox never sees duplicate XML attributes
        attrs = attrs
            .replace(/\s+\bwidth\s*=\s*(['"])[^'"]*\1/gi, '')
            .replace(/\s+\bheight\s*=\s*(['"])[^'"]*\1/gi, '')
            .replace(/\s+\bpreserveAspectRatio\s*=\s*(['"])[^'"]*\1/gi, '');

        if (!/\bxmlns\s*=/i.test(attrs)) {
            attrs += ' xmlns="http://www.w3.org/2000/svg"';
        }
        if (!vbMatch && Number.isFinite(origW) && Number.isFinite(origH)) {
            vbW = origW;
            vbH = origH;
            attrs += ` viewBox="0 0 ${origW} ${origH}"`;
        }

        const boxW = (Number.isFinite(targetW) && targetW > 0) ? targetW : (Number.isFinite(vbW) ? vbW : (Number.isFinite(origW) ? origW : 100));
        const boxH = (Number.isFinite(targetH) && targetH > 0) ? targetH : (Number.isFinite(vbH) ? vbH : (Number.isFinite(origH) ? origH : 100));

        let outW = Math.max(1, Math.round(boxW));
        let outH = Math.max(1, Math.round(boxH));
        // For non-fill modes, keep root SVG dimensions proportional to viewBox so object-fit cover/contain crops cleanly without distortion
        if (!stretchFill && Number.isFinite(vbW) && Number.isFinite(vbH) && vbW > 0 && vbH > 0) {
            const ratioScale = Math.max(outW / vbW, outH / vbH, 1);
            outW = Math.max(1, Math.round(vbW * ratioScale));
            outH = Math.max(1, Math.round(vbH * ratioScale));
        }

        const parAttr = stretchFill ? ' preserveAspectRatio="none"' : ' preserveAspectRatio="xMidYMid meet"';
        const replacementTag = `<svg${attrs}${parAttr} width="${outW}" height="${outH}">`;
        return withoutComments.slice(0, openMatch.index) + replacementTag + withoutComments.slice(openMatch.index + openMatch[0].length);
    }

    function canvasToBlobAsync(canvas, type, quality) {
        return new Promise((resolve) => {
            if (!canvas || typeof canvas.toBlob !== 'function') {
                resolve(null);
                return;
            }
            try {
                canvas.toBlob((blob) => resolve(blob || null), type, quality);
            } catch (_) {
                resolve(null);
            }
        });
    }

    async function encodeCanvasForPrintSrc(canvas, pageNum) {
        const canBlobUrl = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
        let chosenBlob = null;
        let chosenFormat = 'image/png';

        const pngBlob = await canvasToBlobAsync(canvas, 'image/png');
        if (pngBlob && pngBlob.size > 0 && pngBlob.size <= PRINT_PNG_MAX_BYTES) {
            chosenBlob = pngBlob;
            chosenFormat = 'image/png';
        } else {
            const jpegBlob = await canvasToBlobAsync(canvas, 'image/jpeg', 0.95);
            if (jpegBlob && jpegBlob.size > 0 && (!pngBlob || jpegBlob.size < pngBlob.size)) {
                chosenBlob = jpegBlob;
                chosenFormat = 'image/jpeg';
                if (pngBlob && pngBlob.size > PRINT_PNG_MAX_BYTES) {
                    console.info(`[Print Engine] Page ${pageNum} PNG (${(pngBlob.size / (1024 * 1024)).toFixed(1)} MB) exceeded 6 MB cap, using 0.95 JPEG (${(jpegBlob.size / (1024 * 1024)).toFixed(1)} MB).`);
                }
            } else if (pngBlob && pngBlob.size > 0) {
                chosenBlob = pngBlob;
                chosenFormat = 'image/png';
            }
        }

        if (chosenBlob && canBlobUrl) {
            try {
                const blobUrl = URL.createObjectURL(chosenBlob);
                return { src: blobUrl, revokeUrl: blobUrl, format: chosenFormat, byteLength: chosenBlob.size };
            } catch (_) {}
        }

        let fallbackDataUrl = '';
        try {
            fallbackDataUrl = canvas.toDataURL('image/png');
            if (!fallbackDataUrl || fallbackDataUrl === 'data:,' || fallbackDataUrl.length < 32) {
                fallbackDataUrl = canvas.toDataURL('image/jpeg', 0.95);
            }
        } catch (encErr) {
            console.warn('[Print Engine] PNG encoding failed, falling back to high-quality JPEG:', encErr);
            fallbackDataUrl = canvas.toDataURL('image/jpeg', 0.95);
        }
        return { src: fallbackDataUrl, revokeUrl: null, format: fallbackDataUrl.startsWith('data:image/jpeg') ? 'image/jpeg' : 'image/png', byteLength: fallbackDataUrl.length };
    }

    const PRINT_MATH_SPACE = '\u205F';

    const flattenWaTextForPrint = (wa) => {
        if (!wa) return;
        if (wa.closest('[data-wa-print-baked="true"]') || wa.querySelector('img.wa-baked-img')) return;

        // If wa contains formatted child nodes (spans with colors, fonts, line breaks),
        // preserve child elements and do NOT wipe with textContent = ''!
        if (wa.children && wa.children.length > 0) {
            const walk = document.createTreeWalker(wa, NodeFilter.SHOW_TEXT, null, false);
            let textNode;
            while ((textNode = walk.nextNode())) {
                if (textNode.nodeValue) {
                    textNode.nodeValue = textNode.nodeValue.replace(/ /g, PRINT_MATH_SPACE);
                }
            }
            wa.style.setProperty('word-spacing', '0', 'important');
            return;
        }

        const text = (wa.innerText || wa.textContent || '').replace(/\s+/g, ' ').trim();
        wa.textContent = '';
        if (text) {
            wa.appendChild(document.createTextNode(text.split(' ').join(PRINT_MATH_SPACE)));
        }
        wa.style.setProperty('white-space', 'nowrap', 'important');
        wa.style.setProperty('word-spacing', '0', 'important');
    };

    const fixWordArtSpacesInHtml = (html) => {
        if (!html || !html.includes('wa-text')) return html;
        return html.replace(/(<[^>]*\bwa-text\b[^>]*>)([\s\S]*?)(<\/div>)/gi, (_, open, body, close) => {
            // Replace spaces with PRINT_MATH_SPACE outside of HTML tags,
            // strictly preserving all child spans, fonts, styles, and custom colors
            const tokens = body.split(/(<[^>]+>)/g);
            const fixedBody = tokens.map(token => {
                if (token.startsWith('<') && token.endsWith('>')) return token;
                return token.replace(/ /g, PRINT_MATH_SPACE);
            }).join('');
            return open + fixedBody + close;
        });
    };

    const getImageShapeClipPath = (el, page, livePaper) => {
        let shapeClip = (el.imgStyle && el.imgStyle.clipPath) ? el.imgStyle.clipPath : (el.clipPath || '');
        if ((!shapeClip || shapeClip === 'none') && (el.borderRadius || (el.imgStyle && el.imgStyle.borderRadius))) {
            const r = el.borderRadius || el.imgStyle.borderRadius;
            if (r && r !== 'none' && r !== '0px') shapeClip = `inset(0 round ${r})`;
        }
        if ((!shapeClip || shapeClip === 'none') && page === state.pages[state.currentPageIndex] && livePaper) {
            const l1 = parseFloat(el.left) || 0;
            const t1 = parseFloat(el.top) || 0;
            const liveEls = Array.from(livePaper.querySelectorAll('.pub-element'));
            const activeEl = liveEls.find(e => Math.abs((parseFloat(e.style.left) || 0) - l1) < 2 && Math.abs((parseFloat(e.style.top) || 0) - t1) < 2);
            if (activeEl) {
                const activeImg = activeEl.querySelector('img');
                if (activeImg) {
                    const comp = window.getComputedStyle(activeImg);
                    if (comp.clipPath && comp.clipPath !== 'none') shapeClip = comp.clipPath;
                    else if (activeImg.style.clipPath && activeImg.style.clipPath !== 'none') shapeClip = activeImg.style.clipPath;
                    else if (activeImg.style.webkitClipPath && activeImg.style.webkitClipPath !== 'none') shapeClip = activeImg.style.webkitClipPath;
                    else if (activeImg.style.borderRadius && activeImg.style.borderRadius !== 'none' && activeImg.style.borderRadius !== '0px') {
                        shapeClip = `inset(0 round ${activeImg.style.borderRadius})`;
                    } else if (comp.borderRadius && comp.borderRadius !== '0px' && comp.borderRadius !== 'none') {
                        shapeClip = `inset(0 round ${comp.borderRadius})`;
                    }
                }
            }
        }
        return (shapeClip && shapeClip !== 'none') ? shapeClip : '';
    };

    const applyClipPathRegion = (ctx, clipPath, w, h, scale = 1, offsetX = 0, offsetY = 0) => {
        const normalized = (clipPath || '').trim();
        if (!normalized || normalized === 'none') return;

        // 1. Inset / Rounded Corners: inset(...) or inset(... round ...)
        const insetMatch = normalized.match(/^inset\(\s*(.*?)\s*\)$/i);
        if (insetMatch) {
            const rawBody = insetMatch[1].trim();
            const roundParts = rawBody.split(/\s+round\s+/i);
            const insetsStr = roundParts[0].trim();
            const radiiStr = roundParts[1] ? roundParts[1].trim() : '';

            const parseDist = (val, total) => {
                if (!val || val === '0' || val === '0px' || val === '0%') return 0;
                const s = val.trim();
                if (s.endsWith('%')) return (parseFloat(s) / 100) * total;
                if (s.endsWith('px')) return parseFloat(s) * scale;
                return parseFloat(s) * scale;
            };

            let top = 0, right = 0, bottom = 0, left = 0;
            if (insetsStr) {
                const iTokens = insetsStr.split(/\s+/).filter(Boolean);
                if (iTokens.length === 1) {
                    top = parseDist(iTokens[0], h);
                    right = parseDist(iTokens[0], w);
                    bottom = top;
                    left = right;
                } else if (iTokens.length === 2) {
                    top = bottom = parseDist(iTokens[0], h);
                    right = left = parseDist(iTokens[1], w);
                } else if (iTokens.length === 3) {
                    top = parseDist(iTokens[0], h);
                    right = left = parseDist(iTokens[1], w);
                    bottom = parseDist(iTokens[2], h);
                } else if (iTokens.length >= 4) {
                    top = parseDist(iTokens[0], h);
                    right = parseDist(iTokens[1], w);
                    bottom = parseDist(iTokens[2], h);
                    left = parseDist(iTokens[3], w);
                }
            }

            const rectX = offsetX + left;
            const rectY = offsetY + top;
            const rectW = Math.max(0, w - left - right);
            const rectH = Math.max(0, h - top - bottom);

            let rTL = 0, rTR = 0, rBR = 0, rBL = 0;
            if (radiiStr) {
                const horizRadii = radiiStr.split('/')[0].trim();
                const rTokens = horizRadii.split(/\s+/).filter(Boolean);
                const parseR = (val) => parseDist(val, Math.min(rectW, rectH));

                if (rTokens.length === 1) {
                    rTL = rTR = rBR = rBL = parseR(rTokens[0]);
                } else if (rTokens.length === 2) {
                    rTL = rBR = parseR(rTokens[0]);
                    rTR = rBL = parseR(rTokens[1]);
                } else if (rTokens.length === 3) {
                    rTL = parseR(rTokens[0]);
                    rTR = rBL = parseR(rTokens[1]);
                    rBR = parseR(rTokens[2]);
                } else if (rTokens.length >= 4) {
                    rTL = parseR(rTokens[0]);
                    rTR = parseR(rTokens[1]);
                    rBR = parseR(rTokens[2]);
                    rBL = parseR(rTokens[3]);
                }
            }

            ctx.beginPath();
            const maxR = Math.min(rectW / 2, rectH / 2);
            rTL = Math.min(rTL, maxR);
            rTR = Math.min(rTR, maxR);
            rBR = Math.min(rBR, maxR);
            rBL = Math.min(rBL, maxR);

            if (rTL > 0 || rTR > 0 || rBR > 0 || rBL > 0) {
                if (typeof ctx.roundRect === 'function') {
                    ctx.roundRect(rectX, rectY, rectW, rectH, [rTL, rTR, rBR, rBL]);
                } else {
                    ctx.moveTo(rectX + rTL, rectY);
                    ctx.lineTo(rectX + rectW - rTR, rectY);
                    ctx.arcTo(rectX + rectW, rectY, rectX + rectW, rectY + rTR, rTR);
                    ctx.lineTo(rectX + rectW, rectY + rectH - rBR);
                    ctx.arcTo(rectX + rectW, rectY + rectH, rectX, rectY + rectH, rBR);
                    ctx.lineTo(rectX + rBL, rectY + rectH);
                    ctx.arcTo(rectX, rectY + rectH, rectX, rectY, rBL);
                    ctx.lineTo(rectX, rectY + rTL);
                    ctx.arcTo(rectX, rectY, rectX + rTL, rectY, rTL);
                }
            } else {
                ctx.rect(rectX, rectY, rectW, rectH);
            }
            ctx.closePath();
            ctx.clip();
            return;
        }

        // 2. Circle or Ellipse: circle(...) or ellipse(...)
        if (/^circle\(/i.test(normalized) || /^ellipse\(/i.test(normalized)) {
            ctx.beginPath();
            ctx.ellipse(offsetX + w / 2, offsetY + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
            ctx.closePath();
            ctx.clip();
            return;
        }

        // 3. Polygon: polygon(...)
        const polyMatch = normalized.match(/^polygon\(\s*([^)]+)\)/i);
        if (polyMatch) {
            const coords = polyMatch[1].split(/\s*,\s*/);
            ctx.beginPath();
            coords.forEach((pair, i) => {
                const nums = pair.trim().split(/\s+/).filter(Boolean);
                if (nums.length >= 2) {
                    let xVal = 0, yVal = 0;
                    if (nums[0].endsWith('%')) xVal = (parseFloat(nums[0]) / 100) * w;
                    else if (nums[0].endsWith('px')) xVal = parseFloat(nums[0]) * scale;
                    else xVal = (parseFloat(nums[0]) / 100) * w;

                    if (nums[1].endsWith('%')) yVal = (parseFloat(nums[1]) / 100) * h;
                    else if (nums[1].endsWith('px')) yVal = parseFloat(nums[1]) * scale;
                    else yVal = (parseFloat(nums[1]) / 100) * h;

                    const finalX = offsetX + xVal;
                    const finalY = offsetY + yVal;
                    if (i === 0) ctx.moveTo(finalX, finalY);
                    else ctx.lineTo(finalX, finalY);
                }
            });
            ctx.closePath();
            ctx.clip();
            return;
        }
    };

    const parseImageLayoutValue = (value, base) => {
        const raw = (value ?? '').toString().trim();
        if (!raw) return 0;
        if (raw.endsWith('%')) return (parseFloat(raw) / 100) * base;
        return parseFloat(raw) || 0;
    };

    const isDefaultFillImageLayout = (imgStyle = {}) => {
        if (!imgStyle || Object.keys(imgStyle).length === 0) return true;
        const w = (imgStyle.width || '100%').toString().trim();
        const h = (imgStyle.height || '100%').toString().trim();
        const l = (imgStyle.left || '0').toString().trim();
        const t = (imgStyle.top || '0').toString().trim();
        const leftZero = !l || l === '0' || l === '0px' || l === '0%';
        const topZero = !t || t === '0' || t === '0px' || t === '0%';
        const isWidth100 = !w || w === '100%';
        const isHeight100 = !h || h === '100%';
        return isWidth100 && isHeight100 && leftZero && topZero;
    };
    window.isDefaultFillImageLayout = isDefaultFillImageLayout;

    function parseObjectPosition(posStr) {
        let posX = 0.5;
        let posY = 0.5;
        const pos = String(posStr || '').trim();
        if (!pos) return { posX, posY };
        const parts = pos.split(/\s+/);
        if (parts.length >= 1) {
            if (parts[0] === 'left') posX = 0;
            else if (parts[0] === 'right') posX = 1;
            else if (parts[0] === 'center') posX = 0.5;
            else if (parts[0].endsWith('%')) {
                const v = parseFloat(parts[0]);
                if (Number.isFinite(v)) posX = v / 100;
            }
        }
        if (parts.length >= 2) {
            if (parts[1] === 'top') posY = 0;
            else if (parts[1] === 'bottom') posY = 1;
            else if (parts[1] === 'center') posY = 0.5;
            else if (parts[1].endsWith('%')) {
                const v = parseFloat(parts[1]);
                if (Number.isFinite(v)) posY = v / 100;
            }
        }
        return {
            posX: Math.max(0, Math.min(1, posX)),
            posY: Math.max(0, Math.min(1, posY))
        };
    }

    function computeObjectFitRects(nw, nh, dx, dy, dw, dh, objectFit = 'fill', objectPosition = '50% 50%', cssScale = 1) {
        const fitRaw = String(objectFit || 'fill').trim().toLowerCase();
        const sScale = Math.max(0.01, Number(cssScale) || 1);
        const { posX, posY } = parseObjectPosition(objectPosition);

        let effectiveFit = fitRaw || 'fill';
        if (effectiveFit === 'scale-down') {
            effectiveFit = (nw * sScale <= dw && nh * sScale <= dh) ? 'none' : 'contain';
        }

        if (!nw || !nh || !dw || !dh) {
            return { sx: 0, sy: 0, sw: nw || 1, sh: nh || 1, tx: dx, ty: dy, tw: dw || 1, th: dh || 1 };
        }

        if (effectiveFit === 'cover') {
            const rSrc = nw / nh;
            const rDst = dw / dh;
            let sw = nw;
            let sh = nh;
            if (rSrc > rDst) {
                sw = nh * rDst;
                sh = nh;
            } else {
                sw = nw;
                sh = nw / rDst;
            }
            const sx = Math.max(0, Math.min(nw - sw, (nw - sw) * posX));
            const sy = Math.max(0, Math.min(nh - sh, (nh - sh) * posY));
            return { sx, sy, sw, sh, tx: dx, ty: dy, tw: dw, th: dh };
        }

        if (effectiveFit === 'contain') {
            const scaleRatio = Math.min(dw / nw, dh / nh);
            const tw = nw * scaleRatio;
            const th = nh * scaleRatio;
            const tx = dx + (dw - tw) * posX;
            const ty = dy + (dh - th) * posY;
            return { sx: 0, sy: 0, sw: nw, sh: nh, tx, ty, tw, th };
        }

        if (effectiveFit === 'none') {
            const tw = nw * sScale;
            const th = nh * sScale;
            const tx = dx + (dw - tw) * posX;
            const ty = dy + (dh - th) * posY;
            return { sx: 0, sy: 0, sw: nw, sh: nh, tx, ty, tw, th };
        }

        return { sx: 0, sy: 0, sw: nw, sh: nh, tx: dx, ty: dy, tw: dw, th: dh };
    }
    window.computeObjectFitRects = computeObjectFitRects;

    function drawImageWithObjectFit(ctx, img, dx, dy, dw, dh, objectFit = 'fill', objectPosition = '50% 50%', cssScale = 1) {
        if (!ctx || !img) return null;
        const nw = img.naturalWidth || img.width || dw;
        const nh = img.naturalHeight || img.height || dh;
        const rects = computeObjectFitRects(nw, nh, dx, dy, dw, dh, objectFit, objectPosition, cssScale);
        ctx.save();
        ctx.beginPath();
        ctx.rect(dx, dy, dw, dh);
        ctx.clip();
        ctx.drawImage(img, rects.sx, rects.sy, rects.sw, rects.sh, rects.tx, rects.ty, rects.tw, rects.th);
        ctx.restore();
        return rects;
    }
    window.drawImageWithObjectFit = drawImageWithObjectFit;

    function drawRoundRectPath(ctx, x, y, w, h, r) {
        if (ctx.roundRect) {
            ctx.roundRect(x, y, w, h, Math.max(0, r));
        } else {
            const rad = Math.min(Math.max(0, r), w / 2, h / 2);
            ctx.moveTo(x + rad, y);
            ctx.arcTo(x + w, y, x + w, y + h, rad);
            ctx.arcTo(x + w, y + h, x, y + h, rad);
            ctx.arcTo(x, y + h, x, y, rad);
            ctx.arcTo(x, y, x + w, y, rad);
            ctx.closePath();
        }
    }

    const parseBoxShadowForPrint = (str) => {
        if (!str || str === 'none') return [];
        const shadows = [];
        const parts = [];
        let cur = '';
        let depth = 0;
        for (let i = 0; i < str.length; i++) {
            const c = str[i];
            if (c === '(') depth++;
            else if (c === ')') depth--;
            if (c === ',' && depth === 0) {
                parts.push(cur.trim());
                cur = '';
            } else {
                cur += c;
            }
        }
        if (cur.trim()) parts.push(cur.trim());
        
        for (let part of parts) {
            const isInset = part.includes('inset');
            part = part.replace(/inset/gi, '').trim();
            
            let color = 'rgba(0,0,0,0.5)';
            // Match rgb/rgba/hsl/hsla, hex colors (#fff, #123456), or valid named colors while strictly excluding CSS dimension units like px, em, rem, pt
            const colorMatch = part.match(/(rgba?\s*\([^)]+\)|hsla?\s*\([^)]+\)|#[0-9a-fA-F]{3,8}|(?<![-\d.])\b(?!px\b|em\b|rem\b|pt\b|deg\b|rad\b|turn\b|inset\b)[a-z]+\b)/i);
            if (colorMatch) {
                color = colorMatch[1];
                part = part.replace(color, '').trim();
            }
            
            const nums = part.match(/([-\d.]+)px|([-\d.]+)/g) || [];
            const parsedNums = nums.map(n => parseFloat(n) || 0);
            const ox = parsedNums[0] || 0;
            const oy = parsedNums[1] || 0;
            const blur = parsedNums[2] || 0;
            const spread = parsedNums[3] || 0;
            
            shadows.push({ isInset, color, ox, oy, blur, spread });
        }
        return shadows;
    };

    const boostGlowColorForPrint = (color) => {
        return color;
    };

    window.generateShadowUnderlayDataURL = function(w, h, borderRadiusPx, boxShadowStr, filterStr, scale = 2) {
        let shadows = parseBoxShadowForPrint(boxShadowStr);
        if (filterStr && filterStr.includes('drop-shadow')) {
            const dsMatches = filterStr.matchAll(/drop-shadow\(([^)]+)\)/g);
            for (let ds of dsMatches) {
                const parsedDs = parseBoxShadowForPrint(ds[1]).map(s => ({ ...s, isDropShadow: true }));
                shadows = shadows.concat(parsedDs);
            }
        }
        if (!shadows.length) return null;
        
        let maxBlur = 0;
        let maxSpread = 0;
        let maxOffset = 0;
        shadows.forEach(s => {
            const effectiveBlur = s.isDropShadow ? s.blur * 2 : s.blur;
            if (effectiveBlur > maxBlur) maxBlur = effectiveBlur;
            if (s.spread > maxSpread) maxSpread = s.spread;
            const off = Math.max(Math.abs(s.ox), Math.abs(s.oy));
            if (off > maxOffset) maxOffset = off;
        });
        
        const pad = Math.ceil(maxBlur * 2.5 + Math.max(0, maxSpread) + maxOffset + 14);
        const totalW = w + pad * 2;
        const totalH = h + pad * 2;
        
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(totalW * scale);
        canvas.height = Math.round(totalH * scale);
        const ctx = canvas.getContext('2d');
        ctx.scale(scale, scale);
        
        // Use an offscreen caster coordinate (+5000px) so the solid caster shape is NEVER drawn
        // onto the visible canvas area; only its blurred, authentically-tinted shadow lands on the canvas.
        const offscreenDist = 5000;
        
        shadows.forEach(s => {
            if (s.isInset) return;
            ctx.save();
            const col = boostGlowColorForPrint(s.color);
            ctx.shadowColor = col;
            // CRITICAL: In HTML5 Canvas 2D, shadowBlur, shadowOffsetX, and shadowOffsetY
            // are defined in canvas pixel units and are NOT affected by ctx.scale() (the CTM).
            // Note: CSS filter: drop-shadow uses sigma = blur, whereas CSS box-shadow and Canvas shadowBlur use sigma = blur / 2.
            const blurMultiplier = s.isDropShadow ? 2 : 1;
            ctx.shadowBlur = Math.round(s.blur * blurMultiplier * scale);
            ctx.shadowOffsetX = Math.round((offscreenDist + s.ox) * scale);
            ctx.shadowOffsetY = Math.round(s.oy * scale);
            
            const sx = pad - s.spread - offscreenDist;
            const sy = pad - s.spread;
            const sw = w + s.spread * 2;
            const sh = h + s.spread * 2;
            const sr = borderRadiusPx >= 900 ? Math.min(sw, sh) / 2 : Math.min(Math.min(sw, sh) / 2, Math.max(0, borderRadiusPx + s.spread));
            
            ctx.beginPath();
            drawRoundRectPath(ctx, sx, sy, sw, sh, sr);
            ctx.fillStyle = '#000000';
            ctx.fill();
            ctx.restore();
        });
        
        // Punch out the inner box area so background stays transparent/clean
        ctx.save();
        ctx.globalCompositeOperation = 'destination-out';
        const innerRadius = borderRadiusPx >= 900 ? Math.min(w, h) / 2 : Math.min(Math.min(w, h) / 2, Math.max(0, borderRadiusPx));
        ctx.beginPath();
        drawRoundRectPath(ctx, pad, pad, w, h, innerRadius);
        ctx.fillStyle = '#000000';
        ctx.fill();
        ctx.restore();
        
        return {
            dataUrl: canvas.toDataURL('image/png'),
            pad: pad,
            totalW: totalW,
            totalH: totalH
        };
    };

    window.extractElementShadowForPrint = function(el, page, livePaper) {
        if (!el) return { boxShadow: '', filter: '' };

        // Rectangular shadow underlay baking is strictly reserved for styled text boxes, tables, and card panels.
        // It must NEVER be applied to Smart Arrows, vector shapes, or image elements (which have their own dedicated high-res vector/image renderers).
        const elType = el.type || (el.getAttribute && el.getAttribute('data-type'));
        const isArrow = elType === 'smart-arrow' || el.arrowStyle || (el.getAttribute && el.getAttribute('data-arrow-style'));
        const isShape = elType === 'shape';
        const isImage = elType === 'image' || el.imgSrc;
        const isBetaWA = elType === 'beta-wordart' ||
            (el.getAttribute && el.getAttribute('data-type') === 'beta-wordart') ||
            (el.innerHTML && el.innerHTML.includes('beta-wa-img')) ||
            (el.querySelector && el.querySelector('.beta-wa-img')) ||
            !!el.waText;
        const isProgressBar = elType === 'progress-bar' ||
            (el.getAttribute && el.getAttribute('data-type') === 'progress-bar') ||
            (el.innerHTML && el.innerHTML.includes('progress-bar-widget')) ||
            (el.querySelector && el.querySelector('.progress-bar-widget'));
        const isChart = elType === 'chart' ||
            (el.getAttribute && el.getAttribute('data-type') === 'chart') ||
            (el.innerHTML && el.innerHTML.includes('chart-widget')) ||
            (el.querySelector && el.querySelector('.chart-widget'));
        if (isArrow || isShape || isImage || isBetaWA || isProgressBar || isChart) {
            return { boxShadow: '', filter: '' };
        }

        let shadowStr = '';
        let filterStr = '';
        
        if (el.contentCssText) {
            const bsMatch = el.contentCssText.match(/box-shadow:\s*([^;]+)/i);
            if (bsMatch && bsMatch[1] && bsMatch[1].trim() !== 'none') {
                shadowStr = bsMatch[1].trim();
            }
            const fMatch = el.contentCssText.match(/filter:\s*([^;]+)/i);
            if (fMatch && fMatch[1] && fMatch[1].includes('drop-shadow')) {
                filterStr = fMatch[1].trim();
            }
        }

        // Direct DOM element inspections
        if (el.nodeType === 1 || (typeof el.querySelector === 'function')) {
            if (!shadowStr && el.style && el.style.boxShadow && el.style.boxShadow !== 'none') {
                shadowStr = el.style.boxShadow;
            }
            const content = el.querySelector ? el.querySelector('.element-content') : null;
            if (content) {
                if (!shadowStr && content.style && content.style.boxShadow && content.style.boxShadow !== 'none') {
                    shadowStr = content.style.boxShadow;
                }
                if (!filterStr && content.style && content.style.filter && content.style.filter.includes('drop-shadow')) {
                    filterStr = content.style.filter;
                }
                if (!shadowStr || !filterStr) {
                    try {
                        const comp = window.getComputedStyle(content);
                        if (!shadowStr && comp.boxShadow && comp.boxShadow !== 'none') shadowStr = comp.boxShadow;
                        if (!filterStr && comp.filter && comp.filter.includes('drop-shadow')) filterStr = comp.filter;
                    } catch (e) {}
                }
                if (window.TextBoxStylesSystem && typeof window.TextBoxStylesSystem.getVisualBoxTarget === 'function') {
                    try {
                        const target = window.TextBoxStylesSystem.getVisualBoxTarget(el);
                        if (target && target !== content) {
                            if (!shadowStr && target.style && target.style.boxShadow && target.style.boxShadow !== 'none') {
                                shadowStr = target.style.boxShadow;
                            }
                            if (!filterStr && target.style && target.style.filter && target.style.filter.includes('drop-shadow')) {
                                filterStr = target.style.filter;
                            }
                            if (!shadowStr || !filterStr) {
                                const compT = window.getComputedStyle(target);
                                if (!shadowStr && compT.boxShadow && compT.boxShadow !== 'none') shadowStr = compT.boxShadow;
                                if (!filterStr && compT.filter && compT.filter.includes('drop-shadow')) filterStr = compT.filter;
                            }
                        }
                    } catch (e) {}
                }
                const innerTbl = el.querySelector ? el.querySelector('table') : null;
                if (innerTbl) {
                    if (!shadowStr && innerTbl.style && innerTbl.style.boxShadow && innerTbl.style.boxShadow !== 'none') {
                        shadowStr = innerTbl.style.boxShadow;
                    }
                    if (!shadowStr) {
                        try {
                            const compTbl = window.getComputedStyle(innerTbl);
                            if (compTbl.boxShadow && compTbl.boxShadow !== 'none') shadowStr = compTbl.boxShadow;
                        } catch (e) {}
                    }
                }
            }
        }

        // InnerHTML inspection for serialized or cloned boxes/tables
        if (!shadowStr && el.innerHTML) {
            const cleanInner = el.innerHTML.replace(/<[^>]+class=["'][^"']*no-print[^"']*["'][^>]*>[\s\S]*?<\/[^>]+>/gi, '');
            const bsMatch = cleanInner.match(/box-shadow:\s*([^;"]+)/i);
            if (bsMatch && bsMatch[1] && bsMatch[1].trim() !== 'none') {
                shadowStr = bsMatch[1].trim();
            }
        }
        if (!filterStr && el.innerHTML) {
            const cleanInner = el.innerHTML.replace(/<[^>]+class=["'][^"']*no-print[^"']*["'][^>]*>[\s\S]*?<\/[^>]+>/gi, '');
            const fMatch = cleanInner.match(/filter:\s*([^;"]+)/i);
            if (fMatch && fMatch[1] && fMatch[1].includes('drop-shadow')) {
                filterStr = fMatch[1].trim();
            }
        }
        
        // Preset definition check
        let styleId = el.textboxStyle;
        if (!styleId && el.getAttribute && typeof el.getAttribute === 'function') {
            styleId = el.getAttribute('data-textbox-style');
        }
        if (!styleId && el.innerHTML) {
            const m = el.innerHTML.match(/data-textbox-style="([^"]+)"/);
            if (m) styleId = m[1];
        }
        
        if ((!shadowStr && !filterStr) && livePaper) {
            const matchEl = (el.id ? livePaper.querySelector('#' + CSS.escape(el.id)) : null) ||
                Array.from(livePaper.querySelectorAll('.pub-element')).find(e => {
                    const l1 = parseFloat(el.left) || 0;
                    const t1 = parseFloat(el.top) || 0;
                    const l2 = parseFloat(e.style.left) || 0;
                    const t2 = parseFloat(e.style.top) || 0;
                    return Math.abs(l1 - l2) < 2 && Math.abs(t1 - t2) < 2;
                });
            if (matchEl) {
                if (!styleId && matchEl.getAttribute) {
                    styleId = matchEl.getAttribute('data-textbox-style');
                }
                const content = matchEl.querySelector('.element-content');
                if (content) {
                    if (content.style.boxShadow && content.style.boxShadow !== 'none') {
                        shadowStr = content.style.boxShadow;
                    }
                    if (content.style.filter && content.style.filter.includes('drop-shadow')) {
                        filterStr = content.style.filter;
                    }
                    if (!shadowStr) {
                        try {
                            const comp = window.getComputedStyle(content);
                            if (comp.boxShadow && comp.boxShadow !== 'none') shadowStr = comp.boxShadow;
                            if (comp.filter && comp.filter.includes('drop-shadow')) filterStr = comp.filter;
                        } catch (e) {}
                    }
                    if (window.TextBoxStylesSystem && typeof window.TextBoxStylesSystem.getVisualBoxTarget === 'function') {
                        try {
                            const target = window.TextBoxStylesSystem.getVisualBoxTarget(matchEl);
                            if (target && target !== content) {
                                if (!shadowStr && target.style.boxShadow && target.style.boxShadow !== 'none') {
                                    shadowStr = target.style.boxShadow;
                                }
                                if (!filterStr && target.style.filter && target.style.filter.includes('drop-shadow')) {
                                    filterStr = target.style.filter;
                                }
                                if (!shadowStr) {
                                    const compT = window.getComputedStyle(target);
                                    if (compT.boxShadow && compT.boxShadow !== 'none') shadowStr = compT.boxShadow;
                                }
                            }
                        } catch (e) {}
                    }
                }
            }
        }

        if (!shadowStr && styleId && window.TextBoxStylesSystem && typeof window.TextBoxStylesSystem.getPreset === 'function') {
            const preset = window.TextBoxStylesSystem.getPreset(styleId);
            if (preset && preset.containerStyle && preset.containerStyle.boxShadow && preset.containerStyle.boxShadow !== 'none') {
                shadowStr = preset.containerStyle.boxShadow;
            }
        }
        
        return { boxShadow: shadowStr, filter: filterStr };
    };

    function parseRadiusValueForPrint(str) {
        if (!str || typeof str !== 'string') return 0;
        const s = str.trim().toLowerCase();
        if (s === '0' || s === '0px' || s === 'none') return 0;
        if (s.includes('999') || s.includes('9999')) return 9999;
        if (s.includes('%')) {
            const pct = parseFloat(s);
            if (pct >= 50) return 9999;
        }
        const m = s.match(/([0-9]+(?:\.[0-9]+)?)\s*(?:px|%|$)/);
        if (m) {
            const v = parseFloat(m[1]);
            if (v >= 900) return 9999;
            return v || 0;
        }
        return 0;
    }

    window.extractBorderRadiusForPrint = function(el, contentCssText, livePaper) {
        if (!el && !contentCssText && !livePaper) return 0;

        // Progress bars and charts have internal component border radiuses (e.g. 999px tracks/capsules)
        // that must NEVER be extracted as the container element's card shadow radius.
        if (el) {
            const elType = el.type || (el.getAttribute && el.getAttribute('data-type'));
            const isProgressBar = elType === 'progress-bar' ||
                (el.getAttribute && el.getAttribute('data-type') === 'progress-bar') ||
                (el.innerHTML && el.innerHTML.includes('progress-bar-widget')) ||
                (el.querySelector && el.querySelector('.progress-bar-widget'));
            const isChart = elType === 'chart' ||
                (el.getAttribute && el.getAttribute('data-type') === 'chart') ||
                (el.innerHTML && el.innerHTML.includes('chart-widget')) ||
                (el.querySelector && el.querySelector('.chart-widget'));
            if (isProgressBar || isChart) {
                return 0;
            }
        }

        // 1. Check contentCssText (e.g. "border-radius: 999px;")
        if (contentCssText) {
            const brMatch = contentCssText.match(/border-radius:\s*([^;]+)/i);
            if (brMatch && brMatch[1]) {
                const r = parseRadiusValueForPrint(brMatch[1]);
                if (r > 0) return r;
            }
        }

        // 2. Direct DOM inspections (live node or cloned node in container)
        if (el && (el.nodeType === 1 || (typeof el.querySelector === 'function'))) {
            if (el.style && el.style.borderRadius) {
                const r = parseRadiusValueForPrint(el.style.borderRadius);
                if (r > 0) return r;
            }
            if (el.getAttribute && el.getAttribute('data-rounded-corners')) {
                const r = parseRadiusValueForPrint(el.getAttribute('data-rounded-corners'));
                if (r > 0) return r;
            }
            const content = el.querySelector ? el.querySelector('.element-content') : null;
            if (content) {
                if (content.style && content.style.borderRadius) {
                    const r = parseRadiusValueForPrint(content.style.borderRadius);
                    if (r > 0) return r;
                }
                try {
                    const comp = window.getComputedStyle(content);
                    if (comp.borderRadius && comp.borderRadius !== '0px') {
                        const r = parseRadiusValueForPrint(comp.borderRadius);
                        if (r > 0) return r;
                    }
                } catch (e) {}
            }
            if (window.TextBoxStylesSystem && typeof window.TextBoxStylesSystem.getVisualBoxTarget === 'function') {
                try {
                    const target = window.TextBoxStylesSystem.getVisualBoxTarget(el);
                    if (target && target !== content) {
                        if (target.style && target.style.borderRadius) {
                            const r = parseRadiusValueForPrint(target.style.borderRadius);
                            if (r > 0) return r;
                        }
                        try {
                            const comp = window.getComputedStyle(target);
                            if (comp.borderRadius && comp.borderRadius !== '0px') {
                                const r = parseRadiusValueForPrint(comp.borderRadius);
                                if (r > 0) return r;
                            }
                        } catch (e) {}
                    }
                } catch (e) {}
            }
            const tbl = el.querySelector ? el.querySelector('table') : null;
            if (tbl) {
                if (tbl.style && tbl.style.borderRadius) {
                    const r = parseRadiusValueForPrint(tbl.style.borderRadius);
                    if (r > 0) return r;
                }
                if (tbl.className && tbl.className.includes('pt-r-')) {
                    return 24;
                }
                try {
                    const comp = window.getComputedStyle(tbl);
                    if (comp.borderRadius && comp.borderRadius !== '0px') {
                        const r = parseRadiusValueForPrint(comp.borderRadius);
                        if (r > 0) return r;
                    }
                } catch (e) {}
            }
            const childWithRadius = el.querySelector ? el.querySelector('[data-rounded-corners]') : null;
            if (childWithRadius) {
                const r = parseRadiusValueForPrint(childWithRadius.getAttribute('data-rounded-corners'));
                if (r > 0) return r;
            }
            const childDiv = el.querySelector ? el.querySelector('.element-content > div') : null;
            if (childDiv && childDiv.style && childDiv.style.borderRadius) {
                const r = parseRadiusValueForPrint(childDiv.style.borderRadius);
                if (r > 0) return r;
            }
        }

        // 3. Check el object properties (for serialized elements in pages)
        if (el) {
            if (el.borderRadius) {
                const r = parseRadiusValueForPrint(el.borderRadius);
                if (r > 0) return r;
            }
            if (el.imgStyle && el.imgStyle.borderRadius) {
                const r = parseRadiusValueForPrint(el.imgStyle.borderRadius);
                if (r > 0) return r;
            }
            if (el.filterAttributes && el.filterAttributes['data-rounded-corners']) {
                const r = parseRadiusValueForPrint(el.filterAttributes['data-rounded-corners']);
                if (r > 0) return r;
            }
            if (el.clipPath) {
                const rMatch = el.clipPath.match(/round\s+([^)]+)/i);
                if (rMatch) {
                    const r = parseRadiusValueForPrint(rMatch[1]);
                    if (r > 0) return r;
                }
            }
        }

        // 4. Check el.innerHTML (covers inline styles on child containers, tables, or buttons)
        if (el && el.innerHTML) {
            const brMatches = el.innerHTML.matchAll(/border-radius:\s*([^;"]+)/gi);
            for (const m of brMatches) {
                const r = parseRadiusValueForPrint(m[1]);
                if (r > 0) return r;
            }
            if (el.innerHTML.includes('pt-r-')) {
                return 24;
            }
            const dataRcMatch = el.innerHTML.match(/data-rounded-corners="([^"]+)"/i);
            if (dataRcMatch) {
                const r = parseRadiusValueForPrint(dataRcMatch[1]);
                if (r > 0) return r;
            }
        }

        // 5. Preset definition check
        let styleId = el ? (el.textboxStyle || (el.getAttribute && el.getAttribute('data-textbox-style'))) : null;
        if (!styleId && el && el.innerHTML) {
            const m = el.innerHTML.match(/data-textbox-style="([^"]+)"/);
            if (m) styleId = m[1];
        }
        if (styleId && window.TextBoxStylesSystem && typeof window.TextBoxStylesSystem.getPreset === 'function') {
            const preset = window.TextBoxStylesSystem.getPreset(styleId);
            if (preset && preset.containerStyle && preset.containerStyle.borderRadius) {
                const r = parseRadiusValueForPrint(preset.containerStyle.borderRadius);
                if (r > 0) return r;
            }
        }

        // 6. Check livePaper fallback
        if (livePaper) {
            const matchEl = (el && el.id ? livePaper.querySelector('#' + CSS.escape(el.id)) : null) ||
                (el ? Array.from(livePaper.querySelectorAll('.pub-element')).find(e => {
                    const l1 = parseFloat(el.left) || 0;
                    const t1 = parseFloat(el.top) || 0;
                    const l2 = parseFloat(e.style.left) || 0;
                    const t2 = parseFloat(e.style.top) || 0;
                    return Math.abs(l1 - l2) < 2 && Math.abs(t1 - t2) < 2;
                }) : null);

            if (matchEl) {
                if (matchEl.style && matchEl.style.borderRadius) {
                    const r = parseRadiusValueForPrint(matchEl.style.borderRadius);
                    if (r > 0) return r;
                }
                if (matchEl.getAttribute && matchEl.getAttribute('data-rounded-corners')) {
                    const r = parseRadiusValueForPrint(matchEl.getAttribute('data-rounded-corners'));
                    if (r > 0) return r;
                }
                const content = matchEl.querySelector('.element-content');
                if (content) {
                    if (content.style && content.style.borderRadius) {
                        const r = parseRadiusValueForPrint(content.style.borderRadius);
                        if (r > 0) return r;
                    }
                    try {
                        const comp = window.getComputedStyle(content);
                        if (comp.borderRadius && comp.borderRadius !== '0px') {
                            const r = parseRadiusValueForPrint(comp.borderRadius);
                            if (r > 0) return r;
                        }
                    } catch (e) {}
                }
                if (window.TextBoxStylesSystem && typeof window.TextBoxStylesSystem.getVisualBoxTarget === 'function') {
                    try {
                        const target = window.TextBoxStylesSystem.getVisualBoxTarget(matchEl);
                        if (target && target !== content) {
                            if (target.style && target.style.borderRadius) {
                                const r = parseRadiusValueForPrint(target.style.borderRadius);
                                if (r > 0) return r;
                            }
                            try {
                                const comp = window.getComputedStyle(target);
                                if (comp.borderRadius && comp.borderRadius !== '0px') {
                                    const r = parseRadiusValueForPrint(comp.borderRadius);
                                    if (r > 0) return r;
                                }
                            } catch (e) {}
                        }
                    } catch (e) {}
                }
                const tbl = matchEl.querySelector('table');
                if (tbl) {
                    if (tbl.style && tbl.style.borderRadius) {
                        const r = parseRadiusValueForPrint(tbl.style.borderRadius);
                        if (r > 0) return r;
                    }
                    if (tbl.className && tbl.className.includes('pt-r-')) {
                        return 24;
                    }
                    try {
                        const comp = window.getComputedStyle(tbl);
                        if (comp.borderRadius && comp.borderRadius !== '0px') {
                            const r = parseRadiusValueForPrint(comp.borderRadius);
                            if (r > 0) return r;
                        }
                    } catch (e) {}
                }
            }
        }

        return 0;
    };

    window.bakeElementShadowUnderlays = function(container, livePaper, scale = 2) {
        if (!container) return;
        const elements = container.querySelectorAll('.pub-element');
        elements.forEach(el => {
            const elType = el.getAttribute('data-type');
            const isBetaWA = elType === 'beta-wordart' || (el.querySelector && el.querySelector('.beta-wa-img')) || (el.classList && el.classList.contains('wa-text')) || (el.querySelector && el.querySelector('.wa-text'));
            if (elType === 'smart-arrow' || elType === 'shape' || elType === 'image' || isBetaWA || el.hasAttribute('data-arrow-style') || el.querySelector('.smart-arrow-svg') || el.querySelector('.smart-arrow-baked-img')) {
                return;
            }
            const content = el.querySelector('.element-content');
            if (!content) return;
            if (el.querySelector('.op-print-shadow-underlay')) return;
            
            const shadowInfo = window.extractElementShadowForPrint ? window.extractElementShadowForPrint(el, null, livePaper) : { boxShadow: '', filter: '' };
            if (!shadowInfo.boxShadow && !shadowInfo.filter) return;
            
            const w = parseFloat(el.style.width) || content.offsetWidth || 260;
            const h = parseFloat(el.style.height) || content.offsetHeight || 100;
            const brPx = window.extractBorderRadiusForPrint ? window.extractBorderRadiusForPrint(el, content.style.cssText, livePaper) : 0;
            
            const underlay = window.generateShadowUnderlayDataURL ? window.generateShadowUnderlayDataURL(w, h, brPx, shadowInfo.boxShadow, shadowInfo.filter, scale) : null;
            if (underlay) {
                const glowImg = document.createElement('img');
                glowImg.className = 'op-print-shadow-underlay';
                glowImg.src = underlay.dataUrl;
                glowImg.style.cssText = `position: absolute; left: -${underlay.pad}px; top: -${underlay.pad}px; width: ${underlay.totalW}px; height: ${underlay.totalH}px; pointer-events: none; z-index: 0; display: block; border: none; outline: none; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important;`;
                content.style.position = 'relative';
                content.style.zIndex = '1';
                content.style.setProperty('box-shadow', 'none', 'important');
                if (content.style.filter && content.style.filter.includes('drop-shadow')) {
                    const cleanedFilter = content.style.filter.replace(/drop-shadow\((?:[^)(]+|\([^)(]*\))*\)/gi, '').trim();
                    content.style.filter = cleanedFilter || 'none';
                }
                if (window.TextBoxStylesSystem && typeof window.TextBoxStylesSystem.getVisualBoxTarget === 'function') {
                    try {
                        const target = window.TextBoxStylesSystem.getVisualBoxTarget(el);
                        if (target && target !== content) {
                            target.style.setProperty('box-shadow', 'none', 'important');
                            if (target.style.filter && target.style.filter.includes('drop-shadow')) {
                                const cleanedFilter = target.style.filter.replace(/drop-shadow\((?:[^)(]+|\([^)(]*\))*\)/gi, '').trim();
                                target.style.filter = cleanedFilter || 'none';
                            }
                        }
                    } catch (e) {}
                }
                const tbl = el.querySelector('table');
                if (tbl) {
                    tbl.style.setProperty('box-shadow', 'none', 'important');
                }
                el.style.overflow = 'visible';
                el.insertBefore(glowImg, content);
            }
        });
    };

    function ensureSvgExplicitDimensions(dataUri, targetW, targetH) {
        if (typeof dataUri !== 'string' || !/^data:image\/svg\+xml/i.test(dataUri)) return dataUri;
        try {
            const commaIdx = dataUri.indexOf(',');
            if (commaIdx < 0) return dataUri;
            const header = dataUri.slice(0, commaIdx);
            const payload = dataUri.slice(commaIdx + 1);
            const isBase64 = /;base64/i.test(header);
            let svgText = '';
            if (isBase64) {
                const binStr = atob(payload.replace(/\s+/g, ''));
                if (typeof TextDecoder === 'function') {
                    const bytes = new Uint8Array(binStr.length);
                    for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
                    svgText = new TextDecoder('utf-8').decode(bytes);
                } else {
                    svgText = binStr;
                }
            } else {
                try {
                    svgText = decodeURIComponent(payload);
                } catch (_) {
                    svgText = payload;
                }
            }

            const svgTagMatch = svgText.match(/<svg\b[^>]*>/i);
            if (!svgTagMatch) return dataUri;
            const openTag = svgTagMatch[0];
            const hasWidth = /\swidth\s*=\s*["'][^"']+["']/i.test(openTag);
            const hasHeight = /\sheight\s*=\s*["'][^"']+["']/i.test(openTag);
            if (hasWidth && hasHeight) return dataUri;

            const vbMatch = openTag.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
            if (!vbMatch) return dataUri;
            const vbParts = vbMatch[1].trim().split(/[\s,]+/).map(Number);
            if (vbParts.length < 4 || !(vbParts[2] > 0) || !(vbParts[3] > 0)) return dataUri;

            const vbW = vbParts[2];
            const vbH = vbParts[3];
            const refTarget = Math.max(Number(targetW) || 0, Number(targetH) || 0, 512);
            const maxVb = Math.max(vbW, vbH);
            const mult = maxVb > 0 ? Math.max(1, refTarget / maxVb) : 1;
            const outW = Math.max(1, Math.round(vbW * mult));
            const outH = Math.max(1, Math.round(vbH * mult));

            let injectAttrs = '';
            if (!hasWidth) injectAttrs += ` width="${outW}"`;
            if (!hasHeight) injectAttrs += ` height="${outH}"`;
            const patchedOpenTag = openTag.replace(/^<svg\b/i, (m) => m + injectAttrs);
            const patchedSvg = svgText.slice(0, svgTagMatch.index) + patchedOpenTag + svgText.slice(svgTagMatch.index + openTag.length);

            if (isBase64) {
                let b64;
                if (typeof TextEncoder === 'function') {
                    const bytes = new TextEncoder().encode(patchedSvg);
                    let bin = '';
                    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
                    b64 = btoa(bin);
                } else {
                    b64 = btoa(patchedSvg);
                }
                return `${header},${b64}`;
            }
            return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(patchedSvg)}`;
        } catch (_) {
            return dataUri;
        }
    }

    window.bakeImageForPrint = (src, displayW, displayH, { filter = '', opacity = '1', clipPath = '', imgStyle = {}, targetScale = 2 } = {}) => new Promise((resolve, reject) => {
        let isSettled = false;
        const safetyTimer = setTimeout(() => {
            if (!isSettled) {
                isSettled = true;
                reject(new Error("bakeImageForPrint timeout"));
            }
        }, 15000);

        const safeResolve = (val) => {
            if (!isSettled) {
                isSettled = true;
                clearTimeout(safetyTimer);
                resolve(val);
            }
        };

        const safeReject = (err) => {
            if (!isSettled) {
                isSettled = true;
                clearTimeout(safetyTimer);
                reject(err);
            }
        };

        const attemptLoad = (useCORS) => {
            const tempImg = new Image();
            const bakeScaleHint = Math.max(1.5, targetScale || 2);
            let loadSrc = ensureSvgExplicitDimensions(src, (displayW || 300) * bakeScaleHint, (displayH || 300) * bakeScaleHint);
            if (useCORS && typeof shouldApplyCors === 'function' && shouldApplyCors(loadSrc)) {
                tempImg.crossOrigin = 'anonymous';
            }
            tempImg.onload = () => {
                if (isSettled) return;
                let scale = Math.max(1.5, targetScale || 2);
                const maxBakePixels = 8000000;
                if (displayW * scale * displayH * scale > maxBakePixels) {
                    scale = Math.max(1, Math.min(2, Math.floor(Math.sqrt(maxBakePixels / (displayW * displayH)) * 10) / 10));
                }
                
                let finalFilter = (filter || '').replace(/\bnone\b/g, '').trim();
                let padX = 0, padY = 0, padW = 0, padH = 0;
                
                if (finalFilter && finalFilter.includes('blur')) {
                    finalFilter = finalFilter.replace(/blur\(([\d.]+)px\)/g, (match, p1) => `blur(${parseFloat(p1) * scale}px)`);
                }
                
                if (finalFilter && finalFilter.includes('drop-shadow')) {
                    finalFilter = finalFilter.replace(/drop-shadow\(((?:[^)(]+|\([^)(]*\))*)\)/g, (dsMatch, dsInner) => {
                        const match = dsInner.match(/([-\d.]+)px\s+([-\d.]+)px(?:\s+([-\d.]+)px)?/);
                        if (match) {
                            const sx = parseFloat(match[1]) * scale;
                            const sy = parseFloat(match[2]) * scale;
                            const blur = (match[3] ? parseFloat(match[3]) : 0) * scale;
                            const spread = Math.max(blur * 2, 20 * scale);
                            padX = Math.max(padX, sx < 0 ? Math.abs(sx) + spread : spread);
                            padY = Math.max(padY, sy < 0 ? Math.abs(sy) + spread : spread);
                            padW = Math.max(padW, Math.abs(sx) + spread * 2);
                            padH = Math.max(padH, Math.abs(sy) + spread * 2);
                            
                            const scaledInner = dsInner.replace(/([-\d.]+)px\s+([-\d.]+)px(?:\s+([-\d.]+)px)?/, 
                                (m, p1, p2, p3) => p3 ? `${parseFloat(p1)*scale}px ${parseFloat(p2)*scale}px ${parseFloat(p3)*scale}px` : `${parseFloat(p1)*scale}px ${parseFloat(p2)*scale}px`);
                            return `drop-shadow(${scaledInner})`;
                        }
                        return dsMatch;
                    });
                }

                const c = document.createElement('canvas');
                c.width = (displayW * scale) + padW;
                c.height = (displayH * scale) + padH;
                const ctx = c.getContext('2d');

                const rasterCanvas = document.createElement('canvas');
                rasterCanvas.width = displayW * scale;
                rasterCanvas.height = displayH * scale;
                const rasterCtx = rasterCanvas.getContext('2d');
                
                rasterCtx.save();
                if (clipPath) applyClipPathRegion(rasterCtx, clipPath, rasterCanvas.width, rasterCanvas.height, scale, 0, 0);

                const fit = (imgStyle && imgStyle.objectFit) || 'fill';
                const pos = (imgStyle && imgStyle.objectPosition) || '50% 50%';
                if (isDefaultFillImageLayout(imgStyle)) {
                    drawImageWithObjectFit(rasterCtx, tempImg, 0, 0, rasterCanvas.width, rasterCanvas.height, fit, pos, scale);
                } else {
                    const rawW = (imgStyle && imgStyle.width !== undefined ? String(imgStyle.width).trim() : '');
                    const rawH = (imgStyle && imgStyle.height !== undefined ? String(imgStyle.height).trim() : '');
                    const isAutoW = rawW === 'auto';
                    const isAutoH = rawH === 'auto';
                    const nw = tempImg.naturalWidth || 0;
                    const nh = tempImg.naturalHeight || 0;

                    let wCss = isAutoW ? 0 : parseImageLayoutValue(rawW, displayW);
                    let hCss = isAutoH ? 0 : parseImageLayoutValue(rawH, displayH);

                    if (isAutoW && isAutoH) {
                        wCss = nw || displayW;
                        hCss = nh || displayH;
                    } else if (isAutoW) {
                        const refH = hCss > 0 ? hCss : displayH;
                        wCss = (nw && nh) ? refH * (nw / nh) : displayW;
                    } else if (isAutoH) {
                        const refW = wCss > 0 ? wCss : displayW;
                        hCss = (nw && nh) ? refW * (nh / nw) : displayH;
                    }

                    const imgW = (wCss > 0 ? wCss : displayW) * scale;
                    const imgH = (hCss > 0 ? hCss : displayH) * scale;
                    const imgL = parseImageLayoutValue(imgStyle.left, displayW) * scale;
                    const imgT = parseImageLayoutValue(imgStyle.top, displayH) * scale;
                    drawImageWithObjectFit(rasterCtx, tempImg, imgL, imgT, imgW, imgH, fit, pos, scale);
                }
                rasterCtx.restore();

                ctx.save();
                if (clipPath && padW === 0 && padH === 0) {
                    applyClipPathRegion(ctx, clipPath, c.width, c.height, scale, 0, 0);
                }
                if (finalFilter && finalFilter !== 'none') ctx.filter = finalFilter;
                const parsedAlpha = (!opacity || isNaN(parseFloat(opacity))) ? 1.0 : parseFloat(opacity);
                ctx.globalAlpha = Math.max(0, Math.min(1, parsedAlpha));
                
                ctx.drawImage(rasterCanvas, padX, padY, displayW * scale, displayH * scale);
                ctx.restore();
                
                try {
                    safeResolve({ src: c.toDataURL('image/png'), padX, padY, padW, padH, scale });
                } catch (e) {
                    safeReject(e);
                }
            };
            tempImg.onerror = (e) => {
                if (isSettled) return;
                // If standard CORS load failed, retry once with cache-busting to bypass any stale opaque cache
                if (useCORS && typeof shouldApplyCors === 'function' && shouldApplyCors(loadSrc) && !loadSrc.includes('corsbuster=')) {
                    const busterSrc = loadSrc + (loadSrc.includes('?') ? '&' : '?') + 'corsbuster=' + Date.now();
                    const busterImg = new Image();
                    busterImg.crossOrigin = 'anonymous';
                    busterImg.onload = () => {
                        tempImg.onload.call(busterImg);
                    };
                    busterImg.onerror = (err) => {
                        safeReject(err);
                    };
                    busterImg.src = busterSrc;
                    return;
                }
                safeReject(e);
            };
            tempImg.src = loadSrc;
            if (tempImg.complete && tempImg.naturalWidth > 0) {
                tempImg.onload();
            }
        };
        attemptLoad(typeof shouldApplyCors === 'function' ? shouldApplyCors(src) : !src.startsWith('data:'));
    });

    window.bakeThemeBackgroundForPrint = async function(themeSettings, width, height) {
        if (!themeSettings || !themeSettings.saved) return null;
        const c1 = themeSettings.c1 || '#ffffff';
        const c2 = themeSettings.c2 || '';
        const type = themeSettings.type || 'color';
        const url = themeSettings.url || '';
        const sat = themeSettings.sat !== undefined ? parseFloat(themeSettings.sat) : 100;
        const bri = themeSettings.bri !== undefined ? parseFloat(themeSettings.bri) : 100;
        const con = themeSettings.con !== undefined ? parseFloat(themeSettings.con) : 100;
        const hue = themeSettings.hue !== undefined ? parseFloat(themeSettings.hue) : 0;
        const tex = themeSettings.tex !== undefined ? parseFloat(themeSettings.tex) : 100;
        const texOpacity = isNaN(tex) ? 1 : Math.max(0, Math.min(1, tex / 100));
        const sizeVal = themeSettings.size !== undefined ? parseFloat(themeSettings.size) : 100;
        const patternScale = isNaN(sizeVal) ? 1 : Math.max(0.2, Math.min(4, sizeVal / 100));

        const scale = 2;
        const targetW = Math.max(100, Math.round((parseFloat(width) || 794) * scale));
        const targetH = Math.max(100, Math.round((parseFloat(height) || 1123) * scale));

        const baseCanvas = document.createElement('canvas');
        baseCanvas.width = targetW;
        baseCanvas.height = targetH;
        const baseCtx = baseCanvas.getContext('2d');

        // 1. Draw base fill (gradient or solid)
        if (type === 'gradient' && c2) {
            const grad = baseCtx.createLinearGradient(0, 0, targetW, targetH);
            grad.addColorStop(0, c1);
            grad.addColorStop(1, c2);
            baseCtx.fillStyle = grad;
            baseCtx.fillRect(0, 0, targetW, targetH);
        } else {
            baseCtx.fillStyle = c1;
            baseCtx.fillRect(0, 0, targetW, targetH);
        }

        // 2. If textured theme, load and tile texture pattern with patternScale and texOpacity
        if (type === 'texture' && url) {
            try {
                const textureImg = new Image();
                let safeUrl = url;
                const needsProxy = safeUrl.startsWith('http') && !safeUrl.includes('wsrv.nl') && shouldApplyCors(safeUrl);
                if (needsProxy) {
                    textureImg.crossOrigin = 'Anonymous';
                    const clean = safeUrl.replace(/^https?:\/\//, '');
                    safeUrl = `https://wsrv.nl/?url=${encodeURIComponent(clean)}`;
                }
                await new Promise((resolve) => {
                    const timer = setTimeout(resolve, 2000);
                    textureImg.onload = () => { clearTimeout(timer); resolve(); };
                    textureImg.onerror = () => { clearTimeout(timer); resolve(); };
                    textureImg.src = safeUrl;
                    if (textureImg.complete && textureImg.naturalWidth > 0) {
                        clearTimeout(timer);
                        resolve();
                    }
                });

                if (textureImg.naturalWidth > 0) {
                    const tileW = Math.max(4, Math.round(textureImg.naturalWidth * patternScale * scale));
                    const tileH = Math.max(4, Math.round(textureImg.naturalHeight * patternScale * scale));

                    const tileCanvas = document.createElement('canvas');
                    tileCanvas.width = tileW;
                    tileCanvas.height = tileH;
                    const tileCtx = tileCanvas.getContext('2d');
                    tileCtx.drawImage(textureImg, 0, 0, tileW, tileH);

                    const pattern = baseCtx.createPattern(tileCanvas, 'repeat');
                    if (pattern) {
                        baseCtx.save();
                        baseCtx.globalAlpha = texOpacity;
                        baseCtx.fillStyle = pattern;
                        baseCtx.fillRect(0, 0, targetW, targetH);
                        baseCtx.restore();
                    }
                }
            } catch (texErr) {
                console.warn('[Print Engine] Texture pattern load error for bake:', texErr);
            }
        }

        // 3. Apply Saturation, Brightness, Contrast, and Hue Rotate via Canvas 2D filter
        const finalCanvas = document.createElement('canvas');
        finalCanvas.width = targetW;
        finalCanvas.height = targetH;
        const finalCtx = finalCanvas.getContext('2d');

        finalCtx.save();
        if ('filter' in finalCtx) {
            finalCtx.filter = `saturate(${sat}%) brightness(${bri}%) contrast(${con}%) hue-rotate(${hue}deg)`;
        }
        finalCtx.drawImage(baseCanvas, 0, 0);
        finalCtx.restore();

        // 4. Pixel-level fallback verification (ensures effect even if context filter was bypassed)
        if (sat !== 100 || bri !== 100 || con !== 100 || hue !== 0) {
            try {
                const sample1 = baseCtx.getImageData(Math.round(targetW / 2), Math.round(targetH / 2), 1, 1).data;
                const sample2 = finalCtx.getImageData(Math.round(targetW / 2), Math.round(targetH / 2), 1, 1).data;
                const diff = Math.abs(sample1[0] - sample2[0]) + Math.abs(sample1[1] - sample2[1]) + Math.abs(sample1[2] - sample2[2]);
                if (diff === 0) {
                    const imgData = finalCtx.getImageData(0, 0, targetW, targetH);
                    const d = imgData.data;
                    const s = sat / 100;
                    const b = bri / 100;
                    const c = con / 100;
                    const angle = (hue * Math.PI) / 180;
                    const cosA = Math.cos(angle);
                    const sinA = Math.sin(angle);
                    const m00 = 0.213 + cosA * 0.787 - sinA * 0.213;
                    const m01 = 0.715 - cosA * 0.715 - sinA * 0.715;
                    const m02 = 0.072 - cosA * 0.072 + sinA * 0.928;
                    const m10 = 0.213 - cosA * 0.213 + sinA * 0.143;
                    const m11 = 0.715 + cosA * 0.285 + sinA * 0.140;
                    const m12 = 0.072 - cosA * 0.072 - sinA * 0.283;
                    const m20 = 0.213 - cosA * 0.213 - sinA * 0.787;
                    const m21 = 0.715 - cosA * 0.715 + sinA * 0.715;
                    const m22 = 0.072 + cosA * 0.928 + sinA * 0.072;

                    const dLen = d.length;
                    for (let px = 0; px < dLen; px += 4) {
                        let r = d[px], g = d[px + 1], bl = d[px + 2];
                        if (hue !== 0) {
                            const nR = r * m00 + g * m01 + bl * m02;
                            const nG = r * m10 + g * m11 + bl * m12;
                            const nB = r * m20 + g * m21 + bl * m22;
                            r = nR; g = nG; bl = nB;
                        }
                        if (s !== 1) {
                            const lum = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
                            r = lum + (r - lum) * s;
                            g = lum + (g - lum) * s;
                            bl = lum + (bl - lum) * s;
                        }
                        if (b !== 1) {
                            r *= b; g *= b; bl *= b;
                        }
                        if (c !== 1) {
                            r = 128 + (r - 128) * c;
                            g = 128 + (g - 128) * c;
                            bl = 128 + (bl - 128) * c;
                        }
                        d[px] = Math.max(0, Math.min(255, Math.round(r)));
                        d[px + 1] = Math.max(0, Math.min(255, Math.round(g)));
                        d[px + 2] = Math.max(0, Math.min(255, Math.round(bl)));
                    }
                    finalCtx.putImageData(imgData, 0, 0);
                }
            } catch (fallbackErr) {
                console.warn('[Print Engine] Pixel fallback check skipped:', fallbackErr);
            }
        }

        return finalCanvas.toDataURL('image/jpeg', 0.95);
    };

    // ✨ NORMALIZE MULTI-LINE INLINE TEXT BACKGROUNDS (Pasted CSS / Highlights) FOR PRINT ✨
    // In html2canvas, inline box fragmentation is unsupported; multi-line inline elements
    // receive a single union bounding box, painting an oversized solid rectangle.
    // This normalizer segments inline text background elements (such as pasted Discord addresses
    // or highlighted text) at explicit <br> tags and visual line wraps into individual per-line
    // spans while strictly preserving all actual text box backgrounds, colors, and gradients.
    const isInlineTextBgCandidate = (el) => {
        if (!el || el.nodeType !== 1) return false;
        if (el.hasAttribute('data-op-line-split')) return false;
        const tag = el.tagName ? el.tagName.toUpperCase() : '';
        if (tag === 'TABLE' || tag === 'THEAD' || tag === 'TBODY' || tag === 'TFOOT' ||
            tag === 'TR' || tag === 'TH' || tag === 'TD' || tag === 'SVG' || tag === 'CANVAS' ||
            tag === 'IMG' || tag === 'HR' || tag === 'BR') {
            return false;
        }
        if (el.classList.contains('element-content') || el.classList.contains('pub-element')) {
            return false;
        }
        if (el.closest('[data-type="shape"], .border-art-wrapper, #native-border-art-border, .page-border-container, .op-theme-container, .op-theme-bg')) {
            return false;
        }
        if (el.classList.contains('wa-text') || el.closest('.wa-text, .beta-wa-img, [class*="wa-style-"]')) {
            return false;
        }

        const comp = window.getComputedStyle(el);
        const display = comp.display;
        const isInlineLevel = display === 'inline' || display === 'inline-block' ||
            tag === 'SPAN' || tag === 'MARK' || tag === 'FONT' || tag === 'A' ||
            tag === 'B' || tag === 'STRONG' || tag === 'I' || tag === 'EM' ||
            tag === 'U' || tag === 'S' || tag === 'SMALL' || tag === 'CODE' ||
            tag === 'SUB' || tag === 'SUP';
        if (!isInlineLevel) return false;

        if (el.hasAttribute('data-opub-hilite') || tag === 'MARK') return true;

        const sBg = el.style.backgroundColor || el.style.background;
        if (sBg && sBg !== 'transparent' && sBg !== 'none' && !sBg.includes('rgba(0, 0, 0, 0)')) {
            return true;
        }

        const bg = comp.backgroundColor;
        if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'rgba(0,0,0,0)') {
            return true;
        }

        return false;
    };

    const measureInlineBgMetrics = (bgEl) => {
        let scaleX = 1;
        let scaleY = 1;
        try {
            const contentEl = bgEl.closest('.element-content');
            if (contentEl && contentEl.offsetWidth > 0 && contentEl.offsetHeight > 0) {
                const cRect = contentEl.getBoundingClientRect();
                if (cRect.width > 0) scaleX = cRect.width / contentEl.offsetWidth;
                if (cRect.height > 0) scaleY = cRect.height / contentEl.offsetHeight;
            }
        } catch (e) {}

        let fontSize = 14;
        let computedLineHeight = 0;
        try {
            const bgComp = window.getComputedStyle(bgEl);
            fontSize = parseFloat(bgComp.fontSize) || 14;
            computedLineHeight = parseFloat(bgComp.lineHeight) || 0;
            if (!computedLineHeight && bgEl.parentNode && bgEl.parentNode.nodeType === 1) {
                const parentComp = window.getComputedStyle(bgEl.parentNode);
                computedLineHeight = parseFloat(parentComp.lineHeight) || 0;
            }
        } catch (e) {}

        const lineGroups = [];
        try {
            const rects = Array.from(bgEl.getClientRects());
            for (const r of rects) {
                const w = r.width / scaleX;
                const h = r.height / scaleY;
                const t = r.top / scaleY;
                if (w <= 0.5 || h <= 0.5) continue;
                let group = lineGroups.find(g => Math.abs(g.top - t) <= 2.5);
                if (!group) {
                    lineGroups.push({ top: t, height: h });
                } else if (h > group.height) {
                    group.height = h;
                }
            }
            lineGroups.sort((a, b) => a.top - b.top);
        } catch (e) {}

        let inlineHeight = 0;
        if (lineGroups.length > 0) {
            inlineHeight = lineGroups.reduce((sum, g) => sum + g.height, 0) / lineGroups.length;
        } else {
            inlineHeight = fontSize * 1.12;
        }

        let lineStride = 0;
        if (lineGroups.length >= 2) {
            const validSteps = [];
            for (let i = 0; i < lineGroups.length - 1; i++) {
                const step = lineGroups[i + 1].top - lineGroups[i].top;
                if (step >= inlineHeight * 0.6 && step <= inlineHeight * 1.75) {
                    validSteps.push(step);
                }
            }
            if (validSteps.length > 0) {
                lineStride = validSteps.reduce((sum, s) => sum + s, 0) / validSteps.length;
            }
        }
        if (!lineStride || lineStride <= 0) {
            lineStride = computedLineHeight > 0 ? computedLineHeight : (inlineHeight + 1.5);
        }

        const rawGap = lineStride - inlineHeight;
        const lineGap = Math.max(1.25, Math.min(2.0, rawGap > 0.5 ? rawGap : 1.5));

        return {
            scaleX,
            scaleY,
            inlineHeight,
            lineStride,
            lineGap,
            lineGroups
        };
    };

    const convertPreservedNewlinesToBr = (rootEl) => {
        if (!rootEl) return;
        try {
            const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, null, false);
            const textNodes = [];
            let tNode;
            while ((tNode = walker.nextNode())) {
                if (tNode.nodeValue && /[\r\n]/.test(tNode.nodeValue)) {
                    textNodes.push(tNode);
                }
            }
            for (const node of textNodes) {
                const parentEl = node.parentElement || rootEl;
                let ws = 'normal';
                try {
                    ws = window.getComputedStyle(parentEl).whiteSpace || 'normal';
                } catch (e) {}
                if (ws === 'pre' || ws === 'pre-wrap' || ws === 'pre-line' || ws === 'break-spaces') {
                    const normalized = node.nodeValue.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
                    const parts = normalized.split('\n');
                    if (parts.length > 1 && node.parentNode) {
                        const frag = document.createDocumentFragment();
                        for (let i = 0; i < parts.length; i++) {
                            if (parts[i].length > 0) {
                                frag.appendChild(document.createTextNode(parts[i]));
                            }
                            if (i < parts.length - 1) {
                                frag.appendChild(document.createElement('br'));
                            }
                        }
                        node.parentNode.replaceChild(frag, node);
                    }
                }
            }
        } catch (e) {}
    };

    const unwrapNestedBlocksToBr = (rootEl) => {
        if (!rootEl) return;
        try {
            const blockSelector = 'div, p';
            let blockEl;
            let guard = 200;
            while ((blockEl = rootEl.querySelector(blockSelector)) && guard-- > 0) {
                if (blockEl.hasAttribute('data-op-line-split')) break;
                const p = blockEl.parentNode;
                if (!p) break;

                const prev = blockEl.previousSibling;
                const hasPrevContent = prev && !(prev.nodeType === 1 && prev.tagName.toUpperCase() === 'BR') &&
                    ((prev.nodeType === 3 && prev.nodeValue && prev.nodeValue.replace(/[\s\u00a0\u200b\u200c\u200d\ufeff]+/g, '').length > 0) ||
                     (prev.nodeType === 1 && (prev.textContent.replace(/[\s\u00a0\u200b\u200c\u200d\ufeff]+/g, '').length > 0 || prev.querySelector('br, img, svg'))));
                if (hasPrevContent) {
                    p.insertBefore(document.createElement('br'), blockEl);
                }

                const lastChild = blockEl.lastChild;
                const endsWithBr = lastChild && lastChild.nodeType === 1 && lastChild.tagName.toUpperCase() === 'BR';
                const hasNextSibling = !!blockEl.nextSibling;

                while (blockEl.firstChild) {
                    p.insertBefore(blockEl.firstChild, blockEl);
                }
                if (!endsWithBr && hasNextSibling) {
                    p.insertBefore(document.createElement('br'), blockEl);
                }
                blockEl.remove();
            }
        } catch (e) {}
    };

    const splitInlineBackgroundAtBr = (bgEl, preMeasuredMetrics = null) => {
        if (!bgEl || !bgEl.parentNode) return;
        if (bgEl.hasAttribute('data-op-line-split')) return;

        const metrics = preMeasuredMetrics || measureInlineBgMetrics(bgEl);
        const { scaleX, scaleY, lineStride, lineGap, lineGroups } = metrics;

        const parent = bgEl.parentNode;
        let textAlign = 'left';
        try {
            const parentComp = window.getComputedStyle(parent);
            textAlign = parentComp.textAlign || 'left';
        } catch (e) {}

        let origRadius = '0px';
        let padLeft = 0;
        let padRight = 0;
        let noWrapMode = 'nowrap';
        try {
            const bgComp = window.getComputedStyle(bgEl);
            if (bgComp.borderRadius && bgComp.borderRadius !== '0px') {
                origRadius = bgComp.borderRadius;
            }
            const pL = parseFloat(bgComp.paddingLeft);
            const pR = parseFloat(bgComp.paddingRight);
            if (!isNaN(pL) && pL > 0) padLeft = pL;
            if (!isNaN(pR) && pR > 0) padRight = pR;
            const ws = bgComp.whiteSpace || 'normal';
            if (ws === 'pre' || ws === 'pre-wrap' || ws === 'break-spaces') {
                noWrapMode = 'pre';
            }
        } catch (e) {}

        const linesCreated = [];

        const formatLineElement = (el) => {
            if (!el || el.nodeType !== 1) return;
            el.style.display = 'block';
            el.style.width = 'fit-content';
            el.style.maxWidth = 'none';
            el.style.whiteSpace = noWrapMode;
            el.style.boxSizing = 'border-box';
            el.style.marginTop = '0px';
            el.style.marginBottom = '0px';
            el.style.paddingTop = '0px';
            el.style.paddingBottom = '0px';
            el.style.paddingLeft = padLeft + 'px';
            el.style.paddingRight = padRight + 'px';
            el.style.borderRadius = origRadius;
            el.style.lineHeight = 'inherit';
            el.setAttribute('data-op-line-split', 'true');

            try {
                el.querySelectorAll('*').forEach(child => {
                    child.setAttribute('data-op-line-split', 'true');
                });
            } catch (e) {}

            if (textAlign === 'center') {
                el.style.marginLeft = 'auto';
                el.style.marginRight = 'auto';
            } else if (textAlign === 'right' || textAlign === 'end') {
                el.style.marginLeft = 'auto';
                el.style.marginRight = '0px';
            } else {
                el.style.marginLeft = '0px';
                el.style.marginRight = 'auto';
            }

            try {
                const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null, false);
                let tNode;
                while ((tNode = walker.nextNode())) {
                    if (tNode.nodeValue) {
                        tNode.nodeValue = tNode.nodeValue.replace(/[\r\n]+/g, '');
                    }
                }
            } catch (err) {}

            linesCreated.push(el);
        };

        let br;
        let guard = 500;
        while ((br = bgEl.querySelector('br')) && guard-- > 0) {
            try {
                const range = document.createRange();
                range.setStartBefore(bgEl);
                range.setEndBefore(br);
                const fragment = range.extractContents();

                br.remove();

                const parent = bgEl.parentNode;
                if (!parent) break;

                const cleanText = (fragment.textContent || '').replace(/[\s\u00a0\u200b\u200c\u200d\ufeff]+/g, '');
                const hasContent = cleanText.length > 0 || !!fragment.querySelector('img, svg');
                if (hasContent) {
                    const lineEl = fragment.firstElementChild || fragment;
                    formatLineElement(lineEl);
                    parent.insertBefore(fragment, bgEl);
                } else {
                    const spacer = document.createElement('div');
                    spacer.style.cssText = `height: ${lineStride.toFixed(2)}px; min-height: ${lineStride.toFixed(2)}px; line-height: ${lineStride.toFixed(2)}px; display: block; margin: 0; padding: 0; width: 100%; background: transparent !important; border: none !important; pointer-events: none;`;
                    spacer.innerHTML = '&nbsp;';
                    spacer.style.color = 'transparent';
                    spacer.style.fontSize = '1px';
                    spacer.setAttribute('data-op-line-split', 'true');
                    spacer.setAttribute('data-op-line-spacer', 'true');
                    parent.insertBefore(spacer, bgEl);
                }
            } catch (err) {
                console.warn('[Print Engine] Error splitting inline text background at BR:', err);
                break;
            }
        }

        const remainingClean = (bgEl.textContent || '').replace(/[\s\u00a0\u200b\u200c\u200d\ufeff]+/g, '');
        if (remainingClean.length === 0 && !bgEl.querySelector('img, svg')) {
            bgEl.remove();
        } else {
            formatLineElement(bgEl);
        }

        // Enforce exact sub-pixel vertical stride parity (stripHeight + lineGap === lineStride)
        // and lock exact shrink-wrapped ceiling pixel widths onto each line element
        for (let k = 0; k < linesCreated.length; k++) {
            const line = linesCreated[k];
            if (!line.parentNode) continue;

            try {
                const lineRect = line.getBoundingClientRect();
                const naturalBlockH = (lineRect.height / scaleY) || lineStride;
                const targetStride = lineStride > 0 ? lineStride : naturalBlockH;
                const stripHeight = Math.max(1, targetStride - lineGap);

                const textRange = document.createRange();
                textRange.selectNodeContents(line);
                const textRect = textRange.getBoundingClientRect();
                const textW = Math.ceil((textRect.width || 0) / scaleX);

                const compL = window.getComputedStyle(line);
                const pL = parseFloat(compL.paddingLeft) || padLeft;
                const pR = parseFloat(compL.paddingRight) || padRight;
                const borderL = parseFloat(compL.borderLeftWidth) || 0;
                const borderR = parseFloat(compL.borderRightWidth) || 0;
                const totalW = textW + pL + pR + borderL + borderR;

                const rectW = Math.ceil(((lineRect.width || 0) / scaleX) || line.offsetWidth || 0);
                const finalW = (rectW > 0 && rectW <= totalW + 4) ? rectW : Math.ceil(totalW);
                if (finalW > 0) {
                    line.style.width = finalW + 'px';
                }

                line.style.height = stripHeight.toFixed(2) + 'px';
                line.style.lineHeight = stripHeight.toFixed(2) + 'px';
                line.style.marginTop = '0px';
                line.style.marginBottom = lineGap.toFixed(2) + 'px';
            } catch (e) {
                line.style.width = 'fit-content';
            }
        }

        // Verify that every empty-line gap from the unsplit editor layout is preserved between linesCreated
        if (lineGroups && lineGroups.length === linesCreated.length && linesCreated.length >= 2) {
            for (let k = 0; k < linesCreated.length - 1; k++) {
                const lineK = linesCreated[k];
                const lineNext = linesCreated[k + 1];
                if (!lineK.parentNode || !lineNext.parentNode) continue;
                try {
                    const editorStep = lineGroups[k + 1].top - lineGroups[k].top;
                    const curTopK = lineK.getBoundingClientRect().top / scaleY;
                    const curTopNext = lineNext.getBoundingClientRect().top / scaleY;
                    const currentStep = curTopNext - curTopK;
                    const missingStep = editorStep - currentStep;
                    if (missingStep >= lineStride * 0.5) {
                        const curMb = parseFloat(lineK.style.marginBottom) || lineGap;
                        lineK.style.marginBottom = (curMb + missingStep).toFixed(2) + 'px';
                    }
                } catch (e) {}
            }
        }
    };

    const splitSoftWrappedInlineBackground = (bgEl, existingMetrics = null) => {
        if (!bgEl || !bgEl.parentNode) return;
        if (bgEl.hasAttribute('data-op-line-split')) return;
        let rects;
        try {
            rects = bgEl.getClientRects();
        } catch (e) {
            return;
        }
        if (!rects || rects.length <= 1) return;

        const preMeasuredMetrics = existingMetrics || measureInlineBgMetrics(bgEl);
        const { scaleY, lineStride } = preMeasuredMetrics;

        convertPreservedNewlinesToBr(bgEl);
        unwrapNestedBlocksToBr(bgEl);

        const walker = document.createTreeWalker(bgEl, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, null, false);
        const nodes = [];
        let wNode;
        while ((wNode = walker.nextNode())) {
            if (wNode.nodeType === 3 && wNode.nodeValue && wNode.nodeValue.length > 0) {
                nodes.push(wNode);
            } else if (wNode.nodeType === 1 && wNode.tagName && wNode.tagName.toUpperCase() === 'BR') {
                nodes.push(wNode);
            }
        }

        let currentLineTop = null;
        const breakPoints = [];

        for (const node of nodes) {
            if (node.nodeType === 1) {
                currentLineTop = null;
                continue;
            }
            const textLen = node.nodeValue.length;
            for (let i = 0; i < textLen; i++) {
                const range = document.createRange();
                range.setStart(node, i);
                range.setEnd(node, i + 1);
                const r = range.getBoundingClientRect();
                if (!r || (r.width === 0 && r.height === 0)) continue;

                if (currentLineTop === null) {
                    currentLineTop = r.top;
                } else if (r.top > currentLineTop + 3) {
                    const stepPx = (r.top - currentLineTop) / (scaleY || 1);
                    const brCount = (lineStride > 0) ? Math.max(1, Math.round(stepPx / lineStride)) : 1;
                    breakPoints.push({ node: node, offset: i, count: brCount });
                    currentLineTop = r.top;
                }
            }
        }

        if (breakPoints.length === 0 && !bgEl.querySelector('br')) return;

        for (let j = breakPoints.length - 1; j >= 0; j--) {
            const bp = breakPoints[j];
            try {
                const rightText = bp.node.splitText(bp.offset);
                if (bp.node.nodeValue) {
                    bp.node.nodeValue = bp.node.nodeValue.replace(/[ \t]+$/, '');
                }
                const count = bp.count || 1;
                for (let c = 0; c < count; c++) {
                    const br = document.createElement('br');
                    bp.node.parentNode.insertBefore(br, rightText);
                }
            } catch (e) {}
        }

        splitInlineBackgroundAtBr(bgEl, preMeasuredMetrics);
    };

    const normalizeTextBackgroundsForPrint = (container) => {
        if (!container) return;

        const contentContainers = container.querySelectorAll('.element-content');
        if (contentContainers.length === 0) return;

        contentContainers.forEach(contentEl => {
            if (contentEl.closest('[data-type="shape"], .border-art-wrapper, #native-border-art-border, .page-border-container, .op-theme-container')) {
                return;
            }
            // Skip multi-column text boxes: TextColumnsEngine bakes them natively via SVG foreignObject
            // so splitting inline backgrounds into synthetic line-height blocks would distort column reflow.
            const pubHost = contentEl.closest('.pub-element');
            if (pubHost) {
                const colCountAttr = parseInt(pubHost.getAttribute('data-col-count'), 10);
                if (!isNaN(colCountAttr) && colCountAttr > 1) return;
            }
            const colChild = contentEl.querySelector('[contenteditable], .text-content');
            if (colChild) {
                const inlCol = parseInt(colChild.style && colChild.style.columnCount, 10);
                if (!isNaN(inlCol) && inlCol > 1) return;
            }

            let cScaleY = 1;
            try {
                if (contentEl.offsetHeight > 0) {
                    const cRect = contentEl.getBoundingClientRect();
                    if (cRect.height > 0) cScaleY = cRect.height / contentEl.offsetHeight;
                }
            } catch (e) {}

            const allDescendants = Array.from(contentEl.querySelectorAll('*'));
            const bgElements = allDescendants.filter(isInlineTextBgCandidate);

            bgElements.sort((a, b) => {
                let depthA = 0, pA = a;
                while ((pA = pA.parentElement)) depthA++;
                let depthB = 0, pB = b;
                while ((pB = pB.parentElement)) depthB++;
                return depthA - depthB;
            });

            // Pre-measure all candidate line groups and metrics before mutating the DOM
            const preMetricsMap = new Map();
            const preContentLineGroups = [];
            for (const bgEl of bgElements) {
                const m = measureInlineBgMetrics(bgEl);
                preMetricsMap.set(bgEl, m);
                if (m.lineGroups) {
                    for (const g of m.lineGroups) {
                        const existing = preContentLineGroups.find(cg => Math.abs(cg.top - g.top) <= 2.5);
                        if (!existing) {
                            preContentLineGroups.push({ top: g.top, height: g.height });
                        } else if (g.height > existing.height) {
                            existing.height = g.height;
                        }
                    }
                }
            }
            preContentLineGroups.sort((a, b) => a.top - b.top);

            // Pass 1: Normalize preserved newlines & nested block boundaries into <br> and split
            for (const bgEl of bgElements) {
                if (!bgEl.parentNode || bgEl.hasAttribute('data-op-line-split')) continue;
                const preMetrics = preMetricsMap.get(bgEl);
                convertPreservedNewlinesToBr(bgEl);
                unwrapNestedBlocksToBr(bgEl);
                if (bgEl.querySelector('br')) {
                    splitInlineBackgroundAtBr(bgEl, preMetrics);
                }
            }

            // Pass 2: Split any remaining soft-wrapped multi-line text backgrounds
            const remainingDescendants = Array.from(contentEl.querySelectorAll('*'));
            for (const el of remainingDescendants) {
                if (!el.parentNode || el.hasAttribute('data-op-line-split')) continue;
                if (isInlineTextBgCandidate(el)) {
                    splitSoftWrappedInlineBackground(el, preMetricsMap.get(el) || null);
                }
            }

            // Pass 3: Container-wide pre-split vertical step verification across all split/background lines
            if (preContentLineGroups.length >= 2) {
                const postLineEls = Array.from(contentEl.querySelectorAll('[data-op-line-split="true"]:not([data-op-line-spacer="true"])')).filter(el => {
                    return !el.parentElement || !el.parentElement.closest('[data-op-line-split="true"]');
                });
                if (postLineEls.length === preContentLineGroups.length) {
                    for (let k = 0; k < postLineEls.length - 1; k++) {
                        const lineK = postLineEls[k];
                        const lineNext = postLineEls[k + 1];
                        if (!lineK.parentNode || !lineNext.parentNode) continue;
                        try {
                            const editorStep = preContentLineGroups[k + 1].top - preContentLineGroups[k].top;
                            const curTopK = lineK.getBoundingClientRect().top / cScaleY;
                            const curTopNext = lineNext.getBoundingClientRect().top / cScaleY;
                            const currentStep = curTopNext - curTopK;
                            const missingStep = editorStep - currentStep;
                            const avgH = preContentLineGroups[k].height || 14;
                            if (missingStep >= avgH * 0.5) {
                                const curMb = parseFloat(lineK.style.marginBottom) || 0;
                                lineK.style.marginBottom = (curMb + missingStep).toFixed(2) + 'px';
                            }
                        } catch (e) {}
                    }
                }
            }
        });
    };

    window.normalizeTextBackgroundsForPrint = normalizeTextBackgroundsForPrint;

    // ✨ UNIVERSAL IMAGE ASPECT RATIO & OBJECT-FIT NORMALIZATION FOR PRINT & HTML2CANVAS (v5.19.9) ✨
    // html2canvas completely ignores CSS 'object-fit: cover' and 'object-fit: contain', drawing the raw source image 
    // stretched directly into the element's bounding box. For portrait photos in square/circular frames (like resume avatars),
    // this severely distorts human proportions (stretching them horizontally and compressing vertically).
    // Pre-rasterizing object-fit images onto a high-DPI canvas cropped to exact container proportions eliminates this distortion.
    async function normalizeObjectFitImagesForPrint(container, targetScale = 2) {
        if (!container) return;
        const imgs = Array.from(container.querySelectorAll('img'));
        if (!imgs.length) return;

        for (const img of imgs) {
            if (img.classList.contains('op-print-shadow-underlay') ||
                img.classList.contains('op-theme-baked-bg') ||
                img.classList.contains('wa-baked-img') ||
                img.classList.contains('op-vf-baked-img') ||
                img.classList.contains('op-col-baked-img') ||
                img.hasAttribute('data-op-crop-normalized')) {
                continue;
            }

            const fit = ((img.style.objectFit || (window.getComputedStyle ? window.getComputedStyle(img).objectFit : '') || '')).toString().trim().toLowerCase();
            const parent = img.parentElement;
            const parentRadius = parent ? (parent.style.borderRadius || (window.getComputedStyle ? window.getComputedStyle(parent).borderRadius : '')) : '';
            const isCircularAvatar = parentRadius === '50%' || parentRadius.includes('50%');

            if (fit !== 'cover' && fit !== 'contain' && fit !== 'scale-down' && fit !== 'none' && !isCircularAvatar) {
                continue;
            }

            const effectiveFit = (isCircularAvatar && (!fit || fit === 'fill')) ? 'cover' : (fit || 'cover');

            try {
                const pubEl = img.closest ? img.closest('.pub-element') : null;
                const combinedTransform = ((img.style && img.style.transform) || '') + ' ' + ((pubEl && pubEl.style && pubEl.style.transform) || '');
                const hasRotation = /rotate\(/i.test(combinedTransform);

                // Prefer unrotated layout dimensions (offsetWidth/offsetHeight or inline styles) before bounding rect
                let dw = img.offsetWidth || 0;
                let dh = img.offsetHeight || 0;

                if ((!dw || !dh) && pubEl) {
                    const boxW = pubEl.offsetWidth || parseFloat(pubEl.style.width) || parseFloat(pubEl.getAttribute('data-width')) || 0;
                    const boxH = pubEl.offsetHeight || parseFloat(pubEl.style.height) || parseFloat(pubEl.getAttribute('data-height')) || 0;
                    const imgWStr = (img.style.width || '').trim();
                    const imgHStr = (img.style.height || '').trim();
                    if (!dw && boxW > 0) {
                        dw = imgWStr.endsWith('%') ? (parseFloat(imgWStr) / 100) * boxW : (parseFloat(imgWStr) || boxW);
                    }
                    if (!dh && boxH > 0) {
                        dh = imgHStr.endsWith('%') ? (parseFloat(imgHStr) / 100) * boxH : (parseFloat(imgHStr) || boxH);
                    }
                }
                if ((!dw || !dh) && parent) {
                    dw = dw || parent.offsetWidth || parseFloat(parent.style.width) || 0;
                    dh = dh || parent.offsetHeight || parseFloat(parent.style.height) || 0;
                }
                if ((!dw || !dh) && !hasRotation && img.getBoundingClientRect) {
                    const r = img.getBoundingClientRect();
                    dw = dw || r.width || 0;
                    dh = dh || r.height || 0;
                }

                if (!dw || !dh) continue;

                const src = img.src;
                if (!src || src.startsWith('data:image/svg')) continue;

                await new Promise((resolve) => {
                    const helper = new Image();
                    if (typeof shouldApplyCors === 'function' && shouldApplyCors(src)) {
                        helper.crossOrigin = 'anonymous';
                    }

                    const processHelper = (loadedImg) => {
                        try {
                            const nw = loadedImg.naturalWidth;
                            const nh = loadedImg.naturalHeight;
                            if (!nw || !nh || !dw || !dh) { resolve(); return; }

                            const rSrc = nw / nh;
                            const rDst = dw / dh;

                            if ((effectiveFit === 'cover' || effectiveFit === 'contain') && Math.abs(rSrc - rDst) < 0.005) {
                                resolve();
                                return;
                            }

                            const pos = img.style.objectPosition || (window.getComputedStyle ? window.getComputedStyle(img).objectPosition : '') || '50% 50%';
                            const scale = targetScale || 2;
                            const cvs = document.createElement('canvas');
                            cvs.width = Math.max(1, Math.round(dw * scale));
                            cvs.height = Math.max(1, Math.round(dh * scale));
                            const ctx = cvs.getContext('2d');
                            if (ctx) {
                                ctx.imageSmoothingEnabled = true;
                                ctx.imageSmoothingQuality = 'high';
                                drawImageWithObjectFit(ctx, loadedImg, 0, 0, cvs.width, cvs.height, effectiveFit, pos, scale);
                                const croppedDataUrl = cvs.toDataURL('image/png');
                                img.src = croppedDataUrl;
                                img.style.objectFit = 'fill';
                                img.setAttribute('data-op-crop-normalized', 'true');
                                if (img.complete) {
                                    resolve();
                                } else {
                                    img.onload = () => resolve();
                                    img.onerror = () => resolve();
                                    setTimeout(resolve, 300);
                                }
                                return;
                            }
                        } catch (e) {
                            console.warn('[Print Engine] Pre-flight object-fit rasterization error:', e);
                        }
                        resolve();
                    };

                    helper.onload = () => processHelper(helper);
                    helper.onerror = () => {
                        if (typeof shouldApplyCors === 'function' && shouldApplyCors(src) && !src.includes('wsrv.nl')) {
                            const proxyHelper = new Image();
                            proxyHelper.crossOrigin = 'anonymous';
                            proxyHelper.onload = () => processHelper(proxyHelper);
                            proxyHelper.onerror = () => resolve();
                            proxyHelper.src = `https://wsrv.nl/?url=${encodeURIComponent(src)}`;
                            setTimeout(resolve, 2500);
                            return;
                        }
                        resolve();
                    };

                    helper.src = src;
                    if (helper.complete && helper.naturalWidth > 0) {
                        processHelper(helper);
                    } else {
                        setTimeout(resolve, 3000);
                    }
                });
            } catch (err) {
                console.warn('[Print Engine] Object-fit crop error for image:', err);
            }
        }
    }

    window.normalizeObjectFitImagesForPrint = normalizeObjectFitImagesForPrint;

    function buildExpandedPrintSvgForShadowedShape(svgMarkup, elW, elH) {
        if (!svgMarkup || typeof svgMarkup !== 'string') return null;
        const svgMatch = svgMarkup.match(/^<svg\b([^>]*)>([\s\S]*)<\/svg>$/i);
        if (!svgMatch) return null;

        const attrsStr = svgMatch[1] || '';
        const svgInner = svgMatch[2] || '';
        const styleMatch = attrsStr.match(/\bstyle=(["'])([\s\S]*?)\1/i);
        const styleVal = styleMatch ? styleMatch[2] : '';

        const hasPerspShadow = svgInner.includes('data-op-shape-shadow="perspective-below"')
            || /<filter\b[^>]*id="op_odg_shd_/i.test(svgInner)
            || /filter="url\(#op_odg_shd_/i.test(svgInner);
        const dropMatch = styleVal.match(/filter:\s*[^;"]*drop-shadow\(\s*(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px\s+(rgba?\([^)]+\)|#[0-9a-fA-F]{3,8}|[a-zA-Z]+)\s*\)/i);

        if (!hasPerspShadow && !dropMatch) return null;

        const w = Math.max(1, Number(elW) || 100);
        const h = Math.max(1, Number(elH) || 100);
        let padLeft = 0;
        let padRight = 0;
        let padTop = 0;
        let padBottom = 0;

        if (hasPerspShadow) {
            padLeft = Math.max(padLeft, Math.ceil(w * 0.45));
            padRight = Math.max(padRight, Math.ceil(w * 0.45));
            padTop = Math.max(padTop, Math.ceil(h * 0.35));
            padBottom = Math.max(padBottom, Math.ceil(h * 0.95));
        }

        let ox = 0;
        let oy = 0;
        let blurPx = 0;
        let dropColor = '#000000';
        if (dropMatch) {
            ox = Number(dropMatch[1]) || 0;
            oy = Number(dropMatch[2]) || 0;
            blurPx = Math.max(0, Number(dropMatch[3]) || 0);
            dropColor = dropMatch[4] || '#000000';
            const dp = Math.ceil(Math.max(Math.abs(ox), Math.abs(oy)) + blurPx * 2.5 + 12);
            padLeft = Math.max(padLeft, dp);
            padRight = Math.max(padRight, dp);
            padTop = Math.max(padTop, dp);
            padBottom = Math.max(padBottom, dp);
        }

        const totalW = Number((w + padLeft + padRight).toFixed(2));
        const totalH = Number((h + padTop + padBottom).toFixed(2));

        let cleanAttrs = attrsStr
            .replace(/\s+\bstyle=(["'])[\s\S]*?\1/gi, '')
            .replace(/\s+\b(?:width|height|x|y|overflow|xmlns)=(["'])[\s\S]*?\1/gi, '');

        let cleanInnerStyle = styleVal
            .replace(/(?:position|width|height|top|left|pointer-events|overflow)\s*:\s*[^;]+;?/gi, '');
        if (dropMatch) {
            cleanInnerStyle = cleanInnerStyle.replace(/filter:\s*[^;"]*drop-shadow\((?:[^)(]+|\([^)(]*\))*\)[^;"]*;?/gi, '');
        }
        cleanInnerStyle = cleanInnerStyle.replace(/;\s*;+/g, ';').trim();

        const innerSvg = `<svg${cleanAttrs} x="${padLeft}" y="${padTop}" width="${Number(w.toFixed(2))}" height="${Number(h.toFixed(2))}" overflow="visible"${cleanInnerStyle ? ` style="${cleanInnerStyle}"` : ''}>${svgInner}</svg>`;

        let body = innerSvg;
        if (dropMatch) {
            const stdDev = Number((blurPx / 2).toFixed(2));
            body = `<defs><filter id="op_print_ds_1" filterUnits="userSpaceOnUse" x="0" y="0" width="${totalW}" height="${totalH}"><feDropShadow dx="${ox}" dy="${oy}" stdDeviation="${stdDev}" flood-color="${dropColor}"/></filter></defs><g filter="url(#op_print_ds_1)">${innerSvg}</g>`;
        }

        const svgText = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${totalH}" viewBox="0 0 ${totalW} ${totalH}" overflow="visible">${body}</svg>`;
        return {
            svgText,
            padLeft,
            padTop,
            totalW,
            totalH,
            hasPerspShadow,
            hasDropShadow: Boolean(dropMatch)
        };
    }
    window.buildExpandedPrintSvgForShadowedShape = buildExpandedPrintSvgForShadowedShape;

    async function bakeShadowedShapeSvgsForPrint(container, targetScale = 3) {
        if (!container || typeof container.querySelectorAll !== 'function') return;
        const scale = Math.max(2, Math.min(4, Number(targetScale) || 3));
        const svgs = Array.from(container.querySelectorAll('.pub-element[data-type="shape"] svg'));
        for (const svg of svgs) {
            try {
                const pubEl = svg.closest ? svg.closest('.pub-element') : null;
                if (pubEl && pubEl.hasAttribute('data-shape-id') && (pubEl.querySelector('img.autoshape-baked-img') || svg.style.display === 'none')) {
                    continue;
                }
                const contentEl = svg.closest ? svg.closest('.element-content') : svg.parentElement;
                const elW = (pubEl && (parseFloat(pubEl.style.width) || pubEl.offsetWidth)) || svg.offsetWidth || 100;
                const elH = (pubEl && (parseFloat(pubEl.style.height) || pubEl.offsetHeight)) || svg.offsetHeight || 100;
                const info = buildExpandedPrintSvgForShadowedShape(svg.outerHTML, elW, elH);
                if (!info) continue;

                const svgDataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(info.svgText)}`;
                const loaderImg = new Image();
                await loadImageStrict(loaderImg, svgDataUri);
                if (loaderImg.complete && loaderImg.naturalWidth === 0) continue;

                const cvs = document.createElement('canvas');
                cvs.width = Math.max(1, Math.round(info.totalW * scale));
                cvs.height = Math.max(1, Math.round(info.totalH * scale));
                const ctx = cvs.getContext('2d');
                if (!ctx) continue;
                ctx.drawImage(loaderImg, 0, 0, cvs.width, cvs.height);
                const pngUri = cvs.toDataURL('image/png');

                const bakedImg = document.createElement('img');
                bakedImg.className = 'op-print-baked-shape-svg';
                bakedImg.style.cssText = `position:absolute; left:${-info.padLeft}px; top:${-info.padTop}px; width:${info.totalW}px; height:${info.totalH}px; pointer-events:none; display:block; max-width:none; max-height:none; border:none; outline:none; -webkit-print-color-adjust:exact !important; print-color-adjust:exact !important;`;
                if (pubEl) pubEl.style.overflow = 'visible';
                if (contentEl) contentEl.style.overflow = 'visible';
                if (svg.parentNode) {
                    svg.parentNode.replaceChild(bakedImg, svg);
                    await loadImageStrict(bakedImg, pngUri);
                }
            } catch (err) {
                console.warn('[Print Engine] Shadowed shape SVG print bake skipped:', err);
            }
        }
    }
    window.bakeShadowedShapeSvgsForPrint = bakeShadowedShapeSvgsForPrint;

    window.printFullDocument = async function(isBooklet = false) {
        if (window.is3DViewActive && typeof window.exit3DView === 'function') {
            window.exit3DView();
        }
        // Smart pre-flight detection for business card sized pages
        if (!isBooklet && !window._isMultiUpPrinting && typeof state !== 'undefined' && state.pages && state.pages.length > 0) {
            const firstPage = state.pages[0];
            if (typeof window.isCardSizedPage === 'function' && window.isCardSizedPage(firstPage) && typeof window.showCardSheetPromptModal === 'function') {
                window.showCardSheetPromptModal();
                return;
            }
        }
        return window.printFullDocumentDirect(isBooklet || window._isMultiUpPrinting);
    };

    window.printFullDocumentDirect = async function(isImposed = false) {
        window._isPrintJobRunning = true;
        if (window.is3DViewActive && typeof window.exit3DView === 'function') {
            window.exit3DView();
        }
        if (!isImposed) {
            window._isBookletPrinting = false;
            window._isMultiUpPrinting = false;
            window._imposedSpreads = null;
        }
        
        let pagesToPrint = typeof state !== 'undefined' && state.pages ? state.pages : [];
        if ((window._isBookletPrinting || window._isMultiUpPrinting) && window._imposedSpreads) {
            pagesToPrint = window._imposedSpreads;
        }

        // Pre-Flight: Force browser to commit layout repaints
        document.querySelectorAll('.pub-element').forEach(el => el.getBoundingClientRect());
        await sleep(100);

        if (pagesToPrint && pagesToPrint.length > 0) {
            if (state && state.cropMode && typeof window.toggleCrop === 'function') window.toggleCrop();
            if (!window._isBookletPrinting && !window._isMultiUpPrinting && typeof serializeCurrentPage === 'function') {
                pagesToPrint[state.currentPageIndex] = serializeCurrentPage();
                if (state && state.isSpreadMode && typeof window.buildSpreadExportPages === 'function') {
                    pagesToPrint = window.buildSpreadExportPages(state.pages, !!state.hasMasterPage, state.coverPageAlone !== false);
                }
            }
            pagesToPrint.forEach((page) => {
                page.elements.forEach((el) => {
                    if (el.innerHTML) el.innerHTML = fixWordArtSpacesInHtml(el.innerHTML);
                });
            });
        }

        const isMultiUp = !!(window._isMultiUpPrinting && window._imposedSpreads);
        const multiUpNote = isMultiUp 
            ? `<div id="pdf-print-subnote" style="margin-top: 15px; font-size: 12px; color: #475569; line-height: 1.45; background: #f8fafc; padding: 10px 12px; border-radius: 8px; border: 1px solid #e2e8f0; text-align: left; box-sizing: border-box; max-width: 100%;">
                <div style="display: flex; align-items: flex-start; gap: 8px;">
                    <i class="fas fa-th-large" style="color: var(--ui-theme-dark, #007670); margin-top: 2px; flex-shrink: 0;"></i>
                    <span style="flex: 1;"><b>Arranging Cards for Print:</b> Open Publisher is tiling your design across the sheet with high-resolution graphics and crop guidelines. This takes a little longer than a standard print, but is actively working...</span>
                </div>
               </div>`
            : '';

        if (typeof DialogSystem !== 'undefined') {
            DialogSystem.show(isMultiUp ? 'Preparing Card Sheet...' : 'Preparing Print Job...', `
                <div style="text-align:center; padding: 20px 10px; font-family: 'Comfortaa', 'Afacad Flux', sans-serif; width: 380px; max-width: 90vw; margin: 0 auto; box-sizing: border-box;">
                    <div style="margin-bottom: 20px; display: flex; justify-content: center;">
                        <img src="https://proxy.duckduckgo.com/iu/?u=https://i.imgur.com/ZtZYk3e.png" class="print-anim-icon" style="width: 80px; height: auto;" alt="Print Icon" />
                    </div>
                    <p id="pdf-print-status" style="margin-bottom:20px; font-size:18px; color: var(--ui-text, #000); font-weight: 400;">
                        ${isMultiUp ? 'Arranging Card Sheet...' : 'Assembling Publication...'}
                    </p>
                    <div style="width: 100%; height: 20px; border: 2px solid var(--ui-theme-dark); border-radius: 20px; padding: 2px; background: transparent; overflow: hidden; box-sizing: border-box;">
                        <div id="pdf-print-progress" style="width: 0%; height: 100%; background: var(--ui-theme-color); border-radius: 20px; transition: width 0.3s ease;"></div>
                    </div>
                    ${multiUpNote}
                </div>
                <style>
                    #custom-dialog-box:has(#pdf-print-status) { width: 420px !important; max-width: 92vw !important; }
                    #custom-dialog-header { background-color: var(--ui-theme-dark) !important; color: white !important; font-size: 20px !important; font-family: 'Comfortaa', 'Afacad Flux', sans-serif !important; }
                    #custom-dialog-close { color: white !important; opacity: 0.8; }
                    #custom-dialog-confirm { display: none !important; }
                    .print-anim-icon { mix-blend-mode: multiply; }
                    body.dark-mode .print-anim-icon { filter: invert(1) grayscale(1) contrast(100); mix-blend-mode: screen; }
                    body.dark-mode #pdf-print-subnote { background: #1e293b !important; color: #cbd5e1 !important; border-color: #334155 !important; }
                </style>
            `, null, true);
        }

        const stagingArea = document.createElement('div');
        stagingArea.id = 'pdf-print-staging';
        stagingArea.style.cssText = 'position: fixed; top: 0; left: 0; z-index: -100; overflow: visible; display: flex; align-items: flex-start; justify-content: flex-start; opacity: 0.01; pointer-events: none;';
        document.body.appendChild(stagingArea);

        const activePrintBlobUrls = [];
        const revokeActivePrintBlobUrls = () => {
            while (activePrintBlobUrls.length) {
                const u = activePrintBlobUrls.pop();
                try { URL.revokeObjectURL(u); } catch (_) {}
            }
        };

        try {
            const totalPages = pagesToPrint.length;
            const progressEl = document.getElementById('pdf-print-progress');
            const statusEl = document.getElementById('pdf-print-status');

            const livePaper = document.getElementById('paper');
            let borderHtml = '';
            let masterThemeSettings = null;
            
            if (livePaper && livePaper.getAttribute('data-theme-saved') === 'true') {
                masterThemeSettings = {
                    saved: true,
                    id: livePaper.getAttribute('data-theme-id') || '',
                    name: livePaper.getAttribute('data-theme-name') || '',
                    type: livePaper.getAttribute('data-theme-type') || 'color',
                    c1: livePaper.getAttribute('data-theme-c1') || '#ffffff',
                    c2: livePaper.getAttribute('data-theme-c2') || '',
                    url: livePaper.getAttribute('data-theme-url') || '',
                    sat: livePaper.getAttribute('data-theme-sat') || '100',
                    bri: livePaper.getAttribute('data-theme-bri') || '100',
                    con: livePaper.getAttribute('data-theme-con') || '100',
                    hue: livePaper.getAttribute('data-theme-hue') || '0',
                    tex: livePaper.getAttribute('data-theme-tex') || '100',
                    size: livePaper.getAttribute('data-theme-size') || '100'
                };
            } else if (state.pages && state.pages[0] && state.pages[0].themeSettings && state.pages[0].themeSettings.saved) {
                masterThemeSettings = state.pages[0].themeSettings;
            }

            if (livePaper) {
                const liveBorder = livePaper.querySelector('[data-is-border="true"], #native-blueprint-border, #native-border-art-border');
                if (liveBorder) borderHtml = liveBorder.outerHTML;
            }

            // Determine the Master Layout based on first printable page
            const skipMasterTemplate = !!(state.hasMasterPage && pagesToPrint === state.pages && pagesToPrint.length > 1);
            const masterPage = skipMasterTemplate ? (pagesToPrint[1] || {}) : (pagesToPrint[0] || {});
            const masterPW = parseFloat(masterPage.width) || 794;
            const masterPH = parseFloat(masterPage.height) || 1123;
            const masterIsPortrait = masterPW <= masterPH;
            
            // Resolve master DPI: check page.dpi, then state.dpi, then fallback heuristics
            let masterDpi = parseFloat(masterPage.dpi) || (typeof state !== 'undefined' && parseFloat(state.dpi)) || 0;
            if (!masterDpi || masterDpi <= 0) {
                const shortEdge = Math.min(masterPW, masterPH);
                if (shortEdge >= 2000) masterDpi = 300;
                else if (shortEdge >= 1000) masterDpi = 140;
                else masterDpi = 96;
            }

            // Convert exact canvas pixels to physical inches using document DPI
            const resolveSheetInches = (pxW, pxH, dpiVal, allowPresetSnap) => {
                const safeDpi = parseFloat(dpiVal) || 96;
                const rawWIn = pxW / safeDpi;
                const rawHIn = pxH / safeDpi;
                let wIn = rawWIn;
                let hIn = rawHIn;
                if (allowPresetSnap && typeof window.UnitConversionService !== 'undefined') {
                    const fmt = window.UnitConversionService.detectFormat(pxW, pxH, safeDpi);
                    const preset = window.UnitConversionService.PRESETS[fmt];
                    if (preset) {
                        const isPort = pxW <= pxH;
                        const pWIn = isPort ? preset.widthIn : preset.heightIn;
                        const pHIn = isPort ? preset.heightIn : preset.widthIn;
                        if (Math.abs((pWIn / pHIn) - (pxW / pxH)) < 0.02 &&
                            Math.abs(pWIn - rawWIn) <= 0.6 &&
                            Math.abs(pHIn - rawHIn) <= 0.6) {
                            wIn = pWIn;
                            hIn = pHIn;
                        }
                    }
                }
                return { wInNum: wIn, hInNum: hIn, wIn: wIn.toFixed(3), hIn: hIn.toFixed(3) };
            };

            const masterTargetIn = (masterPage && masterPage._targetSheetInches && masterPage._targetSheetInches.wIn > 0 && masterPage._targetSheetInches.hIn > 0)
                ? masterPage._targetSheetInches
                : null;
            const masterSheetDims = masterTargetIn
                ? { wInNum: masterTargetIn.wIn, hInNum: masterTargetIn.hIn, wIn: masterTargetIn.wIn.toFixed(3), hIn: masterTargetIn.hIn.toFixed(3) }
                : resolveSheetInches(masterPW, masterPH, masterDpi, !masterPage._isSpreadExportSheet);
            const widthInches = masterSheetDims.wIn;
            const heightInches = masterSheetDims.hIn;

            let iframeHTMLString = '';
            let maxSheetWidthIn = masterSheetDims.wInNum || 8.268;
            const namedPageCss = {};

            for (let i = 0; i < totalPages; i++) {
                if (state.hasMasterPage && pagesToPrint === state.pages && totalPages > 1 && i === 0) {
                    continue;
                }
                const page = pagesToPrint[i];
                if (statusEl) {
                    statusEl.innerText = isMultiUp 
                        ? `Arranging & rendering card sheet ${i + 1} of ${totalPages}...` 
                        : `Rendering page ${i + 1} of ${totalPages}...`;
                }
                if (progressEl) progressEl.style.width = `${((i) / totalPages) * 100}%`;

                const pW = parseFloat(page.width) || 794;
                const pH = parseFloat(page.height) || 1123;
                const pageDpi = parseFloat(page.dpi) || masterDpi || 96;
                const rawTargetScale = 384 / pageDpi;
                let targetScale = Math.max(1, Math.min(4, Math.round(rawTargetScale * 10) / 10));

                // DYNAMIC CANVAS PIXEL BUDGET & LARGE/TALL FORMAT NORMALIZATION
                // Allow up to ~20 MP (keeps 96 DPI A4 at full 4x / 384 DPI and spreads above 300 DPI)
                // while keeping max canvas edge <= 14000 px so ultra-tall pages stay inside GPU limits.
                const maxMegaPixels = 20;
                const totalMegaPixels = (pW * targetScale * pH * targetScale) / 1000000;
                if (totalMegaPixels > maxMegaPixels) {
                    targetScale = Math.max(0.5, Math.min(targetScale, Math.floor(Math.sqrt(19500000 / (pW * pH)) * 10) / 10));
                }
                const maxEdgePx = Math.max(pW, pH);
                if (maxEdgePx * targetScale > 14000) {
                    targetScale = Math.max(0.5, Math.min(targetScale, Math.floor((14000 / maxEdgePx) * 10) / 10));
                }
                let fallbackScale = Math.max(0.5, Math.min(targetScale, (targetScale > 3 ? 3 : (targetScale > 2 ? 2 : (targetScale > 1.5 ? 1.5 : 1)))));
                if (fallbackScale >= targetScale) {
                    fallbackScale = Math.max(0.5, Math.min(targetScale, targetScale - 0.25));
                }

                let pageWrapper = document.createElement('div');
                pageWrapper.className = 'op-print-page';
                pageWrapper.style.width = pW + 'px';
                pageWrapper.style.height = pH + 'px';
                pageWrapper.style.flexShrink = '0';
                pageWrapper.style.margin = '0';
                pageWrapper.style.position = 'relative';
                pageWrapper.style.overflow = 'hidden';
                pageWrapper.style.background = page.background || '#ffffff';
                if (livePaper && window.getComputedStyle) {
                    const liveCs = window.getComputedStyle(livePaper);
                    pageWrapper.style.fontFamily = liveCs.fontFamily || "'Segoe UI', sans-serif";
                    if (liveCs.fontSize) pageWrapper.style.fontSize = liveCs.fontSize;
                    if (liveCs.lineHeight) pageWrapper.style.lineHeight = liveCs.lineHeight;
                    if (liveCs.letterSpacing && liveCs.letterSpacing !== 'normal') pageWrapper.style.letterSpacing = liveCs.letterSpacing;
                } else {
                    pageWrapper.style.fontFamily = "'Segoe UI', sans-serif";
                }

                // Determine active theme settings for this page
                let currentThemeSettings = null;
                if (page.themeSettings && page.themeSettings.saved) {
                    currentThemeSettings = page.themeSettings;
                } else if (masterThemeSettings && masterThemeSettings.saved) {
                    currentThemeSettings = masterThemeSettings;
                }

                // If theme is active and not ignored, bake it into a physical raster image so html2canvas renders exact adjusted colors
                if (page._bookletHalves && page._bookletHalves.singleW > 0) {
                    const halves = page._bookletHalves;
                    const halfW = halves.singleW;
                    const halfSpecs = [
                        { side: halves.left, leftPx: 0 },
                        { side: halves.right, leftPx: halfW }
                    ];
                    for (const spec of halfSpecs) {
                        if (!spec.side || spec.side.isBlankPad || spec.side.ignoreBackground) continue;
                        const halfTheme = (spec.side.themeSettings && spec.side.themeSettings.saved)
                            ? spec.side.themeSettings
                            : (masterThemeSettings && masterThemeSettings.saved ? masterThemeSettings : null);
                        if (!halfTheme) continue;
                        const bakedHalfUrl = await window.bakeThemeBackgroundForPrint(halfTheme, halfW, pH);
                        if (bakedHalfUrl) {
                            const halfThemeHtml = `
                                <div class="op-theme-container op-theme-baked-wrap" style="position:absolute; top:0; left:${spec.leftPx}px; width:${halfW}px; height:${pH}px; pointer-events:none; z-index:-10;">
                                    <img class="op-theme-baked-bg" src="${bakedHalfUrl}" style="position:absolute; top:0; left:0; width:100%; height:100%; object-fit:fill; display:block; border:none; outline:none; margin:0; padding:0; -webkit-print-color-adjust:exact !important; print-color-adjust:exact !important;">
                                </div>
                            `;
                            pageWrapper.insertAdjacentHTML('afterbegin', halfThemeHtml);
                        }
                    }
                } else if (currentThemeSettings && !page.ignoreBackground) {
                    const bakedDataUrl = await window.bakeThemeBackgroundForPrint(currentThemeSettings, pW, pH);
                    if (bakedDataUrl) {
                        const pageThemeHtml = `
                            <div class="op-theme-container op-theme-baked-wrap" style="position:absolute; top:0; left:0; width:${pW}px; height:${pH}px; pointer-events:none; z-index:-10;">
                                <img class="op-theme-baked-bg" src="${bakedDataUrl}" style="position:absolute; top:0; left:0; width:100%; height:100%; object-fit:fill; display:block; border:none; outline:none; margin:0; padding:0; -webkit-print-color-adjust:exact !important; print-color-adjust:exact !important;">
                            </div>
                        `;
                        pageWrapper.insertAdjacentHTML('afterbegin', pageThemeHtml);
                    }
                }

                let elementsToRender = page.elements || [];
                let renderHeader = page.header || '';
                let renderFooter = page.footer || '';

                if (state.hasMasterPage && i > 0 && pagesToPrint === state.pages && state.pages[0] && !page.ignoreMasterPage) {
                    if (state.pages[0].elements) {
                        elementsToRender = state.pages[0].elements.concat(elementsToRender);
                    }
                    renderHeader = state.pages[0].header || '';
                    renderFooter = state.pages[0].footer || '';
                }
                
                // UNCONDITIONALLY filter out any raw unbaked theme wrappers from elementsToRender so they never occlude the baked background
                elementsToRender = elementsToRender.filter(el => !(el.innerHTML && (el.innerHTML.includes('op-theme-container') || el.innerHTML.includes('op-theme-bg'))));

                for (let elIdx = 0; elIdx < elementsToRender.length; elIdx++) {
                    const el = elementsToRender[elIdx];
                    let elDiv = document.createElement('div');
                    elDiv.className = 'pub-element';
                    if (el.id) elDiv.id = el.id;
                    if (el.type) elDiv.setAttribute('data-type', el.type);
                    if (el.type === 'advertisement') elDiv.classList.add('has-advertisement');
                    if (el.filterAttributes) {
                        for (const [attrName, attrVal] of Object.entries(el.filterAttributes)) {
                            elDiv.setAttribute(attrName, attrVal);
                        }
                    }
                    if (el.arrowStyle) elDiv.setAttribute('data-arrow-style', el.arrowStyle);
                    if (el.arrowHead) {
                        elDiv.setAttribute('data-arrow-head', el.arrowHead);
                        elDiv.setAttribute('data-arrow-head-px', el.arrowHead);
                        elDiv.setAttribute('data-arrow-head-length', el.arrowHead);
                    }
                    if (el.arrowStrokeWidth) elDiv.setAttribute('data-arrow-stroke-width', el.arrowStrokeWidth);
                    
                    elDiv.style.position = 'absolute';
                    elDiv.style.left = el.left;
                    elDiv.style.top = el.top;
                    elDiv.style.width = el.width;
                    elDiv.style.height = el.height;
                    elDiv.style.zIndex = el.zIndex;
                    elDiv.style.transform = el.transform || 'none';

                    let hueFilter = '';
                    if (el.filter && el.filter.includes('hue-rotate')) hueFilter = el.filter;
                    else if (el.style && el.style.filter && el.style.filter.includes('hue-rotate')) hueFilter = el.style.filter;
                    
                    if (!hueFilter && el.innerHTML) {
                        const match = el.innerHTML.match(/filter:\s*([^;"']*(?:hue-rotate|saturate)[^;"']*)/i);
                        if (match) hueFilter = match[1].trim();
                    }

                    if (!hueFilter && page === state.pages[state.currentPageIndex] && livePaper) {
                        const l1 = parseFloat(el.left) || 0;
                        const t1 = parseFloat(el.top) || 0;
                        const liveEls = Array.from(livePaper.querySelectorAll('.pub-element'));
                        
                        const matchEl = liveEls.find(e => {
                            const l2 = parseFloat(e.style.left) || 0;
                            const t2 = parseFloat(e.style.top) || 0;
                            return Math.abs(l1 - l2) < 2 && Math.abs(t1 - t2) < 2;
                        });
                        
                        if (matchEl) {
                            const comp = window.getComputedStyle(matchEl);
                            if (comp.filter && comp.filter !== 'none' && (comp.filter.includes('hue-rotate') || comp.filter.includes('saturate'))) {
                                hueFilter = comp.filter;
                            } else {
                                const inner = matchEl.querySelector('.element-content');
                                if (inner) {
                                    const iComp = window.getComputedStyle(inner);
                                    if (iComp.filter && iComp.filter !== 'none' && (iComp.filter.includes('hue-rotate') || iComp.filter.includes('saturate'))) {
                                        hueFilter = iComp.filter;
                                    }
                                }
                            }
                        }
                    }

                    const isSmartArrow = el.type === 'smart-arrow' || elDiv.getAttribute('data-type') === 'smart-arrow' || elDiv.hasAttribute('data-arrow-style');
                    const isEmoji = el.type === 'emoji' || elDiv.getAttribute('data-type') === 'emoji' || elDiv.hasAttribute('data-emoji');
                    if (hueFilter && hueFilter !== 'none' && (hueFilter.includes('hue-rotate') || hueFilter.includes('saturate')) && !isSmartArrow && !isEmoji) {
                        elDiv.setAttribute('data-target-filter', hueFilter);
                    }

                    if (el.imgSrc) {
                        elDiv.style.overflow = 'visible';
                        elDiv.style.contain = 'none';
                        hueFilter = '';
                        if (elDiv.hasAttribute('data-target-filter')) {
                            elDiv.removeAttribute('data-target-filter');
                        }

                        const resolveDimPx = (raw, basePx, fallbackPx) => {
                            const s = String(raw || '').trim();
                            if (s.endsWith('%')) {
                                const pct = parseFloat(s);
                                if (Number.isFinite(pct) && pct > 0) return (pct / 100) * basePx;
                            }
                            const n = parseFloat(s);
                            return (Number.isFinite(n) && n > 0) ? n : fallbackPx;
                        };
                        const svgBoxW = resolveDimPx(el.width, pW, resolveDimPx(el.imgStyle && el.imgStyle.width, pW, 400));
                        const svgBoxH = resolveDimPx(el.height, pH, resolveDimPx(el.imgStyle && el.imgStyle.height, pH, 400));
                        let finalSrc = el.imgSrc;

                        try {
                            let isSvg = false;
                            let svgText = null;

                            if (finalSrc.includes('.svg') && !finalSrc.startsWith('data:')) {
                                try {
                                    const controller = new AbortController();
                                    const timeoutId = setTimeout(() => controller.abort(), 2000);
                                    const svgRes = await fetch(finalSrc, { mode: 'cors', signal: controller.signal });
                                    clearTimeout(timeoutId);
                                    if (svgRes.ok) {
                                        svgText = await svgRes.text();
                                        isSvg = true;
                                    }
                                } catch(e) {}
                            } else if (/^data:image\/svg\+xml/i.test(finalSrc)) {
                                const b64Idx = finalSrc.toLowerCase().indexOf(';base64,');
                                if (b64Idx !== -1) {
                                    svgText = decodeSvgBase64Utf8(finalSrc.slice(b64Idx + 8));
                                } else {
                                    const commaIdx = finalSrc.indexOf(',');
                                    const rawPayload = commaIdx !== -1 ? finalSrc.slice(commaIdx + 1) : '';
                                    try { svgText = decodeURIComponent(rawPayload); } catch (_) { svgText = rawPayload; }
                                }
                                isSvg = true;
                            }

                            if (isSvg && svgText) {
                                const svgObjectFit = ((el.imgStyle && el.imgStyle.objectFit) || el.objectFit || 'fill').toString().trim().toLowerCase();
                                const svgRasterScale = Math.max(2, Math.min(4, targetScale || 2));
                                const normalizedSvg = normalizeSvgMarkupForPrint(
                                    svgText,
                                    svgBoxW * svgRasterScale,
                                    svgBoxH * svgRasterScale,
                                    Boolean(isEmoji || svgObjectFit === 'fill')
                                );
                                finalSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(normalizedSvg)}`;
                            }
                        } catch (e) { }

                        // Force proxy for external URLs to guarantee CORS headers and bypass local SSL cert issues
                        if (finalSrc && finalSrc.startsWith('http') && !finalSrc.includes('wsrv.nl') && shouldApplyCors(finalSrc)) {
                            let cleanUrl = finalSrc.replace(/^https?:\/\//, '');
                            if (cleanUrl.includes('acr.floydcraft')) cleanUrl = 'http://' + cleanUrl;
                            finalSrc = `https://wsrv.nl/?url=${encodeURIComponent(cleanUrl)}`;
                        }

                        let cropDiv = document.createElement('div');
                        cropDiv.style.width = '100%';
                        cropDiv.style.height = '100%';
                        cropDiv.style.position = 'relative';

                        const shapeClipPath = getImageShapeClipPath(el, page, livePaper);
                        if (shapeClipPath) {
                            cropDiv.style.clipPath = shapeClipPath;
                            cropDiv.style.webkitClipPath = shapeClipPath;
                            cropDiv.style.overflow = 'hidden';
                            cropDiv.style.contain = 'paint';
                        } else {
                            cropDiv.style.clipPath = 'none';
                            cropDiv.style.webkitClipPath = 'none';
                            cropDiv.style.overflow = 'visible';
                            cropDiv.style.contain = 'none';
                        }

                        const sX = el.scaleX || "1";
                        const sY = el.scaleY || "1";
                        cropDiv.style.transform = `scale(${sX}, ${sY})`;
                        cropDiv.style.transformOrigin = 'center center';

                        let img = document.createElement('img');
                        if (typeof shouldApplyCors === 'function' && shouldApplyCors(finalSrc)) {
                            img.crossOrigin = 'anonymous';
                            img.setAttribute('crossorigin', 'anonymous');
                        }
                        // Note: do not prematurely set img.src here so loadImageStrict can manage onload/onerror/src and prevent event swallowed bugs
                        const savedImgStyle = { ...(el.imgStyle || {}) };
                        if (el.imgStyle) Object.assign(img.style, el.imgStyle);
                        img.style.clipPath = 'none';
                        img.style.webkitClipPath = 'none';

                        if (isDefaultFillImageLayout(savedImgStyle)) {
                            img.style.width = '100%';
                            img.style.height = '100%';
                            img.style.objectFit = savedImgStyle.objectFit || 'fill';
                            img.style.display = 'block';
                            img.style.position = 'absolute';
                            img.style.top = '0';
                            img.style.left = '0';
                        } else {
                            img.style.position = savedImgStyle.position || 'absolute';
                            img.style.width = savedImgStyle.width || '100%';
                            img.style.height = savedImgStyle.height || '100%';
                            img.style.top = savedImgStyle.top || '0';
                            img.style.left = savedImgStyle.left || '0';
                            img.style.maxWidth = savedImgStyle.maxWidth || 'none';
                            img.style.maxHeight = savedImgStyle.maxHeight || 'none';
                            img.style.display = 'block';
                            if (savedImgStyle.objectFit) img.style.objectFit = savedImgStyle.objectFit;
                        }

                        let currentFilter = ''; let currentOpacity = '1';
                        if (el.imgStyle) {
                            if (el.imgStyle.opacity !== undefined && el.imgStyle.opacity !== '' && el.imgStyle.opacity !== null) {
                                currentOpacity = String(el.imgStyle.opacity);
                            }
                            if (el.imgStyle.filter) currentFilter = el.imgStyle.filter;
                        }
                        if (!currentFilter && el.filter) {
                            currentFilter = el.filter;
                        }
                        if (!currentFilter && el.contentCssText) {
                            const m = el.contentCssText.match(/filter:\s*([^;]+)/i);
                            if (m) currentFilter = m[1].trim();
                        }
                        if (!currentFilter && el.innerHTML) {
                            const m = el.innerHTML.match(/filter:\s*([^;"]+)/i);
                            if (m) currentFilter = m[1].trim();
                        }
                        currentFilter = (currentFilter || '').replace(/\bnone\b/g, '').trim();

                        let activeEl = null;
                        if (page === state.pages[state.currentPageIndex] && livePaper) {
                            const l1 = parseFloat(el.left) || 0;
                            const t1 = parseFloat(el.top) || 0;
                            const liveEls = Array.from(livePaper.querySelectorAll('.pub-element'));
                            activeEl = (el.id ? livePaper.querySelector('#' + CSS.escape(el.id)) : null) ||
                                liveEls.find(e => Math.abs((parseFloat(e.style.left)||0) - l1) < 2 && Math.abs((parseFloat(e.style.top)||0) - t1) < 2);
                            
                            if (activeEl) {
                                let liveFilter = '';
                                const activeImg = activeEl.querySelector('img');
                                if (activeImg) {
                                    if (isDefaultFillImageLayout(savedImgStyle)) {
                                        const liveW = activeImg.style.width;
                                        const liveH = activeImg.style.height;
                                        const liveL = activeImg.style.left;
                                        const liveT = activeImg.style.top;
                                        if (liveW && liveW !== '100%' && liveW !== 'auto') {
                                            savedImgStyle.width = liveW;
                                            savedImgStyle.height = liveH;
                                            savedImgStyle.left = liveL;
                                            savedImgStyle.top = liveT;
                                            savedImgStyle.position = activeImg.style.position || 'absolute';
                                        }
                                    }
                                    if (activeImg.style.border && !savedImgStyle.border) {
                                        savedImgStyle.border = activeImg.style.border;
                                        savedImgStyle.boxSizing = activeImg.style.boxSizing || 'border-box';
                                    }
                                    if (activeImg.style.boxShadow && !savedImgStyle.boxShadow) {
                                        savedImgStyle.boxShadow = activeImg.style.boxShadow;
                                    }
                                    if (activeImg.style.transform && /rotate\([^)]+\)/i.test(activeImg.style.transform) && (!elDiv.style.transform || elDiv.style.transform === 'none')) {
                                        const rotMatch = activeImg.style.transform.match(/rotate\([^)]+\)/i);
                                        if (rotMatch) {
                                            elDiv.style.transform = rotMatch[0];
                                            savedImgStyle.transform = activeImg.style.transform.replace(/rotate\([^)]+\)/i, '').trim();
                                            img.style.transform = savedImgStyle.transform;
                                        }
                                    }
                                    const comp = window.getComputedStyle(activeImg);
                                    if (!savedImgStyle.objectFit || savedImgStyle.objectFit === 'fill') {
                                        const liveFit = activeImg.style.objectFit || (comp.objectFit && comp.objectFit !== 'fill' ? comp.objectFit : '');
                                        if (liveFit) savedImgStyle.objectFit = liveFit;
                                    }
                                    if (!savedImgStyle.objectPosition) {
                                        const livePos = activeImg.style.objectPosition || comp.objectPosition || '';
                                        if (livePos) savedImgStyle.objectPosition = livePos;
                                    }
                                    const f1 = (comp.filter && comp.filter !== 'none') ? comp.filter : (activeImg.style.filter || '');
                                    if (f1 && f1 !== 'none') liveFilter = (liveFilter + ' ' + f1).trim();
                                    if (activeImg.style.opacity) currentOpacity = activeImg.style.opacity;
                                    else if (comp.opacity && comp.opacity !== '1') currentOpacity = comp.opacity;
                                }
                                
                                const activeContent = activeEl.querySelector('.element-content');
                                if (activeContent) {
                                    const cComp = window.getComputedStyle(activeContent);
                                    const f2 = (cComp.filter && cComp.filter !== 'none') ? cComp.filter : (activeContent.style.filter || '');
                                    if (f2 && f2 !== 'none') {
                                        if (f2.includes('drop-shadow') && liveFilter.includes('drop-shadow')) {
                                            liveFilter = liveFilter.replace(/drop-shadow\((?:[^)(]+|\([^)(]*\))*\)/g, '').trim();
                                        }
                                        liveFilter = (liveFilter + ' ' + f2).trim();
                                    }
                                }

                                const elComp = window.getComputedStyle(activeEl);
                                const f3 = (elComp.filter && elComp.filter !== 'none') ? elComp.filter : (activeEl.style.filter || '');
                                if (f3 && f3 !== 'none') {
                                    if (f3.includes('drop-shadow') && liveFilter.includes('drop-shadow')) {
                                        liveFilter = liveFilter.replace(/drop-shadow\((?:[^)(]+|\([^)(]*\))*\)/g, '').trim();
                                    }
                                    liveFilter = (liveFilter + ' ' + f3).trim();
                                }

                                liveFilter = liveFilter.replace(/\bnone\b/g, '').trim();
                                if (liveFilter) {
                                    currentFilter = liveFilter;
                                }
                            }
                        }
                        currentFilter = (currentFilter || '').replace(/\bnone\b/g, '').trim();

                        if (savedImgStyle.border && savedImgStyle.border !== 'none') {
                            img.style.border = savedImgStyle.border;
                            img.style.boxSizing = savedImgStyle.boxSizing || 'border-box';
                            img.style.webkitPrintColorAdjust = 'exact';
                            img.style.printColorAdjust = 'exact';
                        }
                        if (savedImgStyle.boxShadow && savedImgStyle.boxShadow !== 'none') {
                            img.style.boxShadow = savedImgStyle.boxShadow;
                        }

                        if (!savedImgStyle.objectFit && el.objectFit) {
                            savedImgStyle.objectFit = el.objectFit;
                        }
                        const displayW = svgBoxW;
                        const displayH = svgBoxH;
                        const hasOpacityChange = (currentOpacity !== '' && currentOpacity !== '1' && !isNaN(parseFloat(currentOpacity)) && parseFloat(currentOpacity) < 0.999);
                        const isCropped = !isDefaultFillImageLayout(savedImgStyle);
                        const isSvgImage = !!(isEmoji || (finalSrc && (finalSrc.startsWith('data:image/svg+xml') || finalSrc.includes('.svg'))));
                        const needsBake = !!(isSvgImage || isCropped || shapeClipPath || (currentFilter && currentFilter !== 'none') || hasOpacityChange);

                        if (needsBake) {
                            try {
                                const baked = await bakeImageForPrint(finalSrc, displayW, displayH, {
                                    filter: currentFilter,
                                    opacity: currentOpacity,
                                    clipPath: shapeClipPath,
                                    imgStyle: savedImgStyle,
                                    targetScale: targetScale
                                });
                                const bakedSrc = typeof baked === 'string' ? baked : baked.src;
                                await loadImageStrict(img, bakedSrc);
                                
                                if (baked && baked.padW) {
                                    const bScale = baked.scale || 2;
                                    img.style.position = 'absolute';
                                    img.style.left = '0px';
                                    img.style.top = '0px';
                                    img.style.width = `calc(100% + ${baked.padW / bScale}px)`;
                                    img.style.height = `calc(100% + ${baked.padH / bScale}px)`;
                                    img.style.marginLeft = `-${baked.padX / bScale}px`;
                                    img.style.marginTop = `-${baked.padY / bScale}px`;
                                    img.style.maxWidth = 'none';
                                    img.style.maxHeight = 'none';
                                    cropDiv.style.overflow = 'visible'; // ALLOW SHADOW TO BE SEEN
                                    cropDiv.style.contain = 'none'; // ALLOW SHADOW TO BE SEEN
                                    elDiv.style.overflow = 'visible';
                                    elDiv.style.contain = 'none';
                                } else {
                                    img.style.position = 'absolute';
                                    img.style.left = '0px';
                                    img.style.top = '0px';
                                    img.style.width = '100%';
                                    img.style.height = '100%';
                                    img.style.marginLeft = '0px';
                                    img.style.marginTop = '0px';
                                    img.style.maxWidth = 'none';
                                    img.style.maxHeight = 'none';
                                    img.style.objectFit = 'fill';
                                    if (isCropped || shapeClipPath) {
                                        cropDiv.style.overflow = 'hidden';
                                        cropDiv.style.contain = 'paint';
                                    } else {
                                        cropDiv.style.overflow = 'visible';
                                        cropDiv.style.contain = 'none';
                                    }
                                }
                                
                                img.style.filter = 'none';
                                img.style.WebkitFilter = 'none';
                                img.style.opacity = '1';
                                cropDiv.style.clipPath = 'none';
                                cropDiv.style.webkitClipPath = 'none';
                                const rMatch = shapeClipPath ? shapeClipPath.match(/round\s+([0-9]+(?:\.[0-9]+)?(?:px|%))/i) : null;
                                if (rMatch && (!baked || !baked.padW)) {
                                    cropDiv.style.borderRadius = rMatch[1];
                                }
                            } catch(e) {
                                console.warn('[Print Engine] Image bake failed, falling back to CSS clipping:', e);
                                await loadImageStrict(img, finalSrc);
                                let safeFilter = (currentFilter || '').replace(/\bnone\b/g, '').trim();
                                img.style.filter = safeFilter || 'none';
                                img.style.opacity = hasOpacityChange ? currentOpacity : '1';
                                if (isCropped || shapeClipPath) {
                                    cropDiv.style.overflow = 'hidden';
                                    cropDiv.style.contain = 'paint';
                                } else {
                                    cropDiv.style.overflow = 'visible';
                                    cropDiv.style.contain = 'none';
                                }
                                elDiv.style.overflow = 'visible';
                                elDiv.style.contain = 'none';
                                if (shapeClipPath) {
                                    cropDiv.style.clipPath = shapeClipPath;
                                    cropDiv.style.webkitClipPath = shapeClipPath;
                                    const rMatch = shapeClipPath.match(/round\s+([0-9]+(?:\.[0-9]+)?(?:px|%))/i);
                                    if (rMatch) {
                                        cropDiv.style.borderRadius = rMatch[1];
                                        img.style.borderRadius = rMatch[1];
                                    }
                                } else {
                                    cropDiv.style.clipPath = 'none';
                                    cropDiv.style.webkitClipPath = 'none';
                                }
                            }
                        } else {
                            await loadImageStrict(img, finalSrc);
                            img.style.opacity = '1';
                            if (isCropped || shapeClipPath) {
                                cropDiv.style.overflow = 'hidden';
                                cropDiv.style.contain = 'paint';
                            } else {
                                cropDiv.style.overflow = 'visible';
                                cropDiv.style.contain = 'none';
                            }
                        }
                        
                        cropDiv.appendChild(img);

                        let frameDiv = null;
                        const frameAttr = el.pictureFrame || (el.filterAttributes && el.filterAttributes['data-picture-frame']) || (typeof activeEl !== 'undefined' && activeEl && activeEl.getAttribute && activeEl.getAttribute('data-picture-frame')) || (el.innerHTML && el.innerHTML.includes('data-picture-frame') ? (el.innerHTML.match(/data-picture-frame="([^"]+)"/) || [])[1] : null);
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

                            if ((!savedImgStyle.left || savedImgStyle.left === '0px' || savedImgStyle.left === 0) && totalInset > 0) {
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

                        const contentDiv = ensurePrintImageContentBox(el, elDiv, img, {
                            childContainer: cropDiv,
                            frameDiv,
                            filterStr: currentFilter,
                            clipPath: shapeClipPath,
                            hasScaleTransform: true
                        });
                        elDiv.appendChild(contentDiv);
                        
                    } else if (el.clipPath) {
                        const sX = el.scaleX || "1";
                        const sY = el.scaleY || "1";
                        const shapeInnerDiv = document.createElement('div');
                        shapeInnerDiv.style.cssText = `width:100%; height:100%; background:${el.bg}; clip-path:${el.clipPath}; -webkit-clip-path:${el.clipPath}; transform: scale(${sX}, ${sY}); transform-origin: center center;`;
                        const contentDiv = ensurePrintImageContentBox(el, elDiv, null, {
                            childContainer: shapeInnerDiv,
                            clipPath: el.clipPath,
                            hasScaleTransform: (sX !== "1" || sY !== "1")
                        });
                        elDiv.appendChild(contentDiv);
                    } else {
                        const shadowInfo = window.extractElementShadowForPrint ? window.extractElementShadowForPrint(el, page, livePaper) : { boxShadow: '', filter: '' };
                        const brPx = window.extractBorderRadiusForPrint ? window.extractBorderRadiusForPrint(el, el.contentCssText, livePaper) : 0;
                        const elW = parseFloat(el.width) || 260;
                        const elH = parseFloat(el.height) || 100;
                        const elementScale = (masterDpi && Math.round(300 / masterDpi)) ? Math.max(1, Math.min(3, Math.round(300 / masterDpi))) : 2;

                        let underlay = null;
                        const skipRectUnderlay = elDiv.hasAttribute('data-shape-id') || el.type === 'smart-arrow' || elDiv.getAttribute('data-type') === 'smart-arrow';
                        if (!skipRectUnderlay && (shadowInfo.boxShadow || shadowInfo.filter) && window.generateShadowUnderlayDataURL) {
                            underlay = window.generateShadowUnderlayDataURL(elW, elH, brPx, shadowInfo.boxShadow, shadowInfo.filter, elementScale);
                        }

                        const sX = el.scaleX || "1";
                        const sY = el.scaleY || "1";
                        
                        const elLeft = parseFloat(el.left) || 0;
                        const elTop = parseFloat(el.top) || 0;
                        const elWidth = parseFloat(el.width) || 260;
                        const elHeight = parseFloat(el.height) || 100;

                        let cleanHTML = el.innerHTML.replace(/contenteditable="true"/g, 'contenteditable="false"');
                        cleanHTML = cleanHTML.replace(/https:\/\/(www\.transparenttextures\.com[^'"]+)/g, 'https://wsrv.nl/?url=$1');
                        cleanHTML = fixWordArtSpacesInHtml(cleanHTML);
                        if (typeof window.rewriteSvgIdsForPrint === 'function') {
                            cleanHTML = window.rewriteSvgIdsForPrint(cleanHTML, `_opprint_${i}_${elIdx}`);
                        }
                        
                        let css = el.contentCssText || `transform: scale(${sX}, ${sY}); width:100%; height:100%; transform-origin: center center; outline: none; border: none;`;
                        css += " overflow: visible !important;";
                        
                        let pVal = null;
                        css = css.replace(/perspective\s*\(\s*([^)]+)\s*\)/i, (match, p1) => { pVal = p1; return ''; });
                        
                        css = css.replace(/transform-style:\s*preserve-3d;?/gi, '').replace(/backface-visibility:\s*hidden;?/gi, '');
                        if (!/(?:^|;)\s*width\s*:/i.test(css)) css += '; width:100%';
                        if (!/(?:^|;)\s*height\s*:/i.test(css)) css += '; height:100%';

                        if (underlay) {
                            css = css.replace(/box-shadow:\s*[^;]+;?/gi, '').replace(/drop-shadow\((?:[^)(]+|\([^)(]*\))*\)/gi, '');
                            css += '; box-shadow: none !important;';
                            cleanHTML = cleanHTML.replace(/box-shadow:\s*[^;"]+;?/gi, 'box-shadow: none !important;');
                            cleanHTML = cleanHTML.replace(/filter:\s*[^;"]*drop-shadow\((?:[^)(]+|\([^)(]*\))*\)[^;"]*;?/gi, '');
                            const pad = underlay.pad;
                            elDiv.style.left = `${elLeft - pad}px`;
                            elDiv.style.top = `${elTop - pad}px`;
                            elDiv.style.width = `${elWidth + pad * 2}px`;
                            elDiv.style.height = `${elHeight + pad * 2}px`;
                            elDiv.style.overflow = 'visible';

                            let parentStyle = `position: absolute; top: ${pad}px; left: ${pad}px; width: ${elWidth}px; height: ${elHeight}px; overflow: visible !important;`;
                            if (pVal) { parentStyle += ` perspective: ${pVal}; perspective-origin: center;`; }
                            
                            const underlayHTML = `<img class="op-print-shadow-underlay" src="${underlay.dataUrl}" style="position: absolute; left: -${underlay.pad}px; top: -${underlay.pad}px; width: ${underlay.totalW}px; height: ${underlay.totalH}px; pointer-events: none; z-index: 0; display: block; border: none; outline: none; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important;">`;

                            elDiv.innerHTML = `
                                <div style="${parentStyle}">
                                    ${underlayHTML}
                                    <div class="element-content" style="${css}; position: relative; z-index: 1;">
                                        ${cleanHTML}
                                    </div>
                                </div>
                            `;
                        } else {
                            elDiv.style.left = el.left;
                            elDiv.style.top = el.top;
                            elDiv.style.width = el.width;
                            elDiv.style.height = el.height;
                            if (pVal) { elDiv.style.perspective = pVal; elDiv.style.perspectiveOrigin = 'center'; }
                            elDiv.style.overflow = 'visible';
                            elDiv.innerHTML = `
                                <div class="element-content" style="${css}; position: relative; z-index: 1;">
                                    ${cleanHTML}
                                </div>
                            `;
                        }
                    }
                    pageWrapper.appendChild(elDiv);
                }

                if (i === state.currentPageIndex && borderHtml && !pageWrapper.querySelector('#native-border-art-border, [data-is-border="true"]')) {
                    pageWrapper.insertAdjacentHTML('beforeend', borderHtml);
                }
                if (typeof window.createPrintPageBorderNodes === 'function') {
                    const borderNodes = window.createPrintPageBorderNodes(page, i, pagesToPrint, pW, pH);
                    borderNodes.forEach(bn => {
                        if (bn.id === 'native-border-art-border' && pageWrapper.querySelector('#native-border-art-border, .border-art-wrapper')) return;
                        if (bn.classList && bn.classList.contains('page-border-container') && pageWrapper.querySelector('.page-border-container, #native-blueprint-border')) return;
                        pageWrapper.appendChild(bn);
                    });
                }
                
                if (window.MasterHeaderFooterEngine) {
                    const isDocPagesList = (pagesToPrint === state.pages);
                    const metrics = isDocPagesList
                        ? window.MasterHeaderFooterEngine.getDocumentPageMetrics(i)
                        : { isMaster: false, docPageNum: i + 1, totalDocPages: totalPages };
                    const hfHtml = window.MasterHeaderFooterEngine.buildExportHeaderFooterHtml(
                        page,
                        isDocPagesList ? i : -1,
                        metrics.docPageNum,
                        metrics.totalDocPages
                    );
                    if (hfHtml) {
                        pageWrapper.insertAdjacentHTML('beforeend', hfHtml);
                    }
                    window.MasterHeaderFooterEngine.resolvePageNumberTokensInContainer(pageWrapper, metrics.docPageNum, metrics.totalDocPages);
                } else if (state.headersVisible) {
                    if (renderHeader) pageWrapper.insertAdjacentHTML('beforeend', `<div class="page-header visible" style="pointer-events:none; z-index:0;">${renderHeader}</div>`);
                    if (renderFooter) pageWrapper.insertAdjacentHTML('beforeend', `<div class="page-footer visible" style="pointer-events:none; z-index:0;">${renderFooter}</div>`);
                }

                // ✨ DOCUMENT WATERMARK RENDERING (v5.19.10 / v5.23.0 per-page support) ✨
                if (window.WatermarkEngine) {
                    const wmConfig = (typeof window.WatermarkEngine.getWatermarkForPage === 'function')
                        ? window.WatermarkEngine.getWatermarkForPage(i, totalPages, page)
                        : ((state && state.watermark && window.WatermarkEngine.shouldApplyToPage(state.watermark, i, totalPages)) ? state.watermark : null);
                    if (wmConfig) {
                        const wmDiv = document.createElement('div');
                        wmDiv.className = 'op-print-watermark';
                        const z = (wmConfig.layer === 'front') ? 2400 : 0;
                        wmDiv.style.cssText = `position: absolute; inset: 0; pointer-events: none; z-index: ${z}; overflow: hidden;`;
                        wmDiv.innerHTML = window.WatermarkEngine.generateWatermarkHTML(wmConfig, pW, pH, false);
                        pageWrapper.appendChild(wmDiv);
                    }
                }

                stagingArea.appendChild(pageWrapper);

                // Pre-flight: Immediately strip interactive UI badges/handles so baking/filters never capture them
                pageWrapper.querySelectorAll('.pb-drag-handle, #pb-float-toolbar, .no-print, .op-toc-update-badge, .margin-guides, .resize-handle, .rotate-handle, .rotate-stick, .selection-box, .element-quick-actions, .emoji-skin-tone-actions, #selection-overlay-container, .selected-overlay').forEach(el => el.remove());

                // --- TAB PRINT RESCUE MODULE ---
                // html2canvas fails spectacularly on flex-grow calculations.
                // We bake exact computed pixel widths into the inline styles to freeze the layout.
                pageWrapper.querySelectorAll('.op-tab-container').forEach(container => {
                    const children = Array.from(container.children);
                    children.forEach(child => {
                        const w = child.getBoundingClientRect().width;
                        child.style.flexGrow = '0';
                        child.style.flexShrink = '0';
                        child.style.width = `${w}px`;
                        child.style.minWidth = `${w}px`;
                        child.style.maxWidth = `${w}px`;
                        
                        // html2canvas gradient fallback
                        if (child.classList.contains('op-tab-spacer')) {
                            child.style.overflow = 'hidden';
                            child.style.whiteSpace = 'nowrap';
                            if (child.classList.contains('op-tab-leader-dotted') || child.classList.contains('op-tab-leader-dashed')) {
                                child.style.backgroundImage = 'none';
                                const char = child.classList.contains('op-tab-leader-dotted') ? '.' : '-';
                                child.innerText = char.repeat(Math.ceil(w / 6) + 2);
                                child.style.letterSpacing = child.classList.contains('op-tab-leader-dotted') ? '4px' : '2px';
                            }
                        }
                    });
                });

                                // ✨ HIGH-RES LEGACY WORDART PRINT BAKING (Physical Print & PDF Export) (v5.11.16) ✨
                // 1. Immediately hoist any custom text colors directly onto .wa-text with !important
                pageWrapper.querySelectorAll('.wa-text').forEach(wa => {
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
                    wa.querySelectorAll('[style*="color"]').forEach(el => {
                        if (el.style && el.style.color) {
                            el.style.setProperty('color', el.style.color, 'important');
                            el.style.setProperty('-webkit-text-fill-color', el.style.color, 'important');
                        }
                    });
                    wa.querySelectorAll('font[color]').forEach(f => {
                        const fc = f.getAttribute('color');
                        if (fc) {
                            f.style.setProperty('color', fc, 'important');
                            f.style.setProperty('-webkit-text-fill-color', fc, 'important');
                        }
                    });
                });

                const legacyWordArtNodes = Array.from(pageWrapper.querySelectorAll('.wa-wrapper, .wa-text')).map(el => el.closest('.pub-element') || el.closest('.element-content') || el);
                const uniqueLegacyWordArts = Array.from(new Set(legacyWordArtNodes)).filter(el => {
                    return el && el.querySelector && el.querySelector('.wa-text') && !el.querySelector('img.wa-baked-img');
                });
                if (uniqueLegacyWordArts.length > 0 && typeof window.bakeLegacyWordArtForPrint === 'function') {
                    if (statusEl) statusEl.innerText = `Baking high-resolution Legacy WordArt on page ${i + 1}...`;
                    for (const waEl of uniqueLegacyWordArts) {
                        try {
                            const bakedImg = await window.bakeLegacyWordArtForPrint(waEl, 4.0);
                            if (bakedImg && typeof loadImageStrict === 'function') {
                                await loadImageStrict(bakedImg, bakedImg.src);
                            }
                        } catch (err) {
                            console.warn('[Print Engine] Failed to bake Legacy WordArt for export:', err);
                        }
                    }
                }

                pageWrapper.querySelectorAll('.wa-text').forEach(flattenWaTextForPrint);

                // ✨ HIGH-RES WORDART PRINT BAKING (Physical Print & PDF Export) ✨
                const betaWordArts = Array.from(pageWrapper.querySelectorAll('.beta-wa-img'));
                if (betaWordArts.length > 0 && (typeof window.generateWordArtPNG === 'function' || typeof window.renderWordArtCanvasSync === 'function')) {
                    if (statusEl) statusEl.innerText = `Baking high-resolution WordArt on page ${i + 1}...`;
                    for (const waImg of betaWordArts) {
                        const text = waImg.getAttribute('data-beta-wa-text');
                        const styleId = parseInt(waImg.getAttribute('data-beta-wa-style'), 10);
                        if (text && styleId) {
                            const parentEl = waImg.closest('.pub-element') || waImg.parentElement;
                            const dispW = parentEl ? (parseFloat(parentEl.style.width) || parentEl.offsetWidth || 800) : 800;
                            const dispH = parentEl ? (parseFloat(parentEl.style.height) || parentEl.offsetHeight || 200) : 200;
                            const baseW = parentEl ? (parseFloat(parentEl.getAttribute('data-beta-wa-basew')) || 600) : 600;
                            const baseH = parentEl ? (parseFloat(parentEl.getAttribute('data-beta-wa-baseh')) || 130) : 130;
                            const targetW = Math.max(1600, Math.min(6000, Math.round(dispW * 4.0)));
                            const targetH = Math.max(600, Math.min(4500, Math.round(dispH * 4.0)));
                            const scaleX = Math.max(1.0, Math.min(12.0, targetW / baseW));
                            const scaleY = Math.max(1.0, Math.min(18.0, targetH / baseH));
                            try {
                                const renderFn = window.generateWordArtPNG || window.renderWordArtCanvasSync;
                                const highResSrc = await renderFn(text, styleId, false, scaleX, scaleY);
                                if (highResSrc) {
                                    const content = waImg.closest('.element-content') || waImg.parentElement;
                                    let waFilter = (content && content.style.filter) || (waImg && waImg.style.filter) || (parentEl && parentEl.style.filter) || '';
                                    if ((!waFilter || waFilter === 'none') && livePaper) {
                                        const l1 = parseFloat(parentEl.style.left) || 0;
                                        const t1 = parseFloat(parentEl.style.top) || 0;
                                        const liveEl = (parentEl.id ? livePaper.querySelector('#' + CSS.escape(parentEl.id)) : null) ||
                                            Array.from(livePaper.querySelectorAll('.pub-element')).find(e => Math.abs((parseFloat(e.style.left)||0) - l1) < 2 && Math.abs((parseFloat(e.style.top)||0) - t1) < 2);
                                        if (liveEl) {
                                            const liveContent = liveEl.querySelector('.element-content');
                                            if (liveContent && liveContent.style.filter) waFilter = liveContent.style.filter;
                                            else if (liveEl.style.filter) waFilter = liveEl.style.filter;
                                        }
                                    }
                                    waFilter = (waFilter || '').replace(/\bnone\b/g, '').trim();

                                    if (waFilter && waFilter.includes('drop-shadow') && typeof window.bakeImageForPrint === 'function') {
                                        const baked = await window.bakeImageForPrint(highResSrc, dispW, dispH, {
                                            filter: waFilter,
                                            targetScale: 4.0
                                        });
                                        if (baked && baked.src) {
                                            await loadImageStrict(waImg, baked.src);
                                            if (baked.padW) {
                                                const bScale = baked.scale || 4;
                                                waImg.style.position = 'absolute';
                                                waImg.style.left = '0px';
                                                waImg.style.top = '0px';
                                                waImg.style.width = `calc(100% + ${baked.padW / bScale}px)`;
                                                waImg.style.height = `calc(100% + ${baked.padH / bScale}px)`;
                                                waImg.style.marginLeft = `-${baked.padX / bScale}px`;
                                                waImg.style.marginTop = `-${baked.padY / bScale}px`;
                                                waImg.style.maxWidth = 'none';
                                                waImg.style.maxHeight = 'none';
                                                waImg.style.objectFit = 'fill';
                                            }
                                            if (content) {
                                                content.style.overflow = 'visible';
                                                content.style.contain = 'none';
                                                content.style.filter = 'none';
                                            }
                                            if (parentEl) {
                                                parentEl.style.overflow = 'visible';
                                                parentEl.style.contain = 'none';
                                            }
                                        } else {
                                            await loadImageStrict(waImg, highResSrc);
                                        }
                                    } else {
                                        await loadImageStrict(waImg, highResSrc);
                                    }
                                }
                            } catch (err) {
                                console.warn('[Print Engine] Failed to upscale WordArt for print:', err);
                            }
                        }
                    }
                }

                // ✨ HIGH-RES SMART ARROW PRINT BAKING (Physical Print & PDF Export) ✨
                const arrowTargets = Array.from(pageWrapper.querySelectorAll('[data-type="smart-arrow"], .pub-element[data-type="smart-arrow"], svg.smart-arrow-svg'));
                const printSmartArrows = Array.from(new Set(arrowTargets.map(el => (el.classList && el.classList.contains('smart-arrow-svg')) ? (el.closest('[data-type="smart-arrow"]') || el.closest('.pub-element') || el) : el)));
                if (printSmartArrows.length > 0 && typeof window.bakeSmartArrowForPrint === 'function') {
                    if (statusEl) statusEl.innerText = `Baking high-resolution Arrows on page ${i + 1}...`;
                    for (const arrowEl of printSmartArrows) {
                        try {
                            const bakedImg = window.bakeSmartArrowForPrint(arrowEl, 4.0);
                            if (bakedImg && typeof loadImageStrict === 'function') {
                                await loadImageStrict(bakedImg, bakedImg.src);
                            }
                        } catch (err) {
                            console.warn('[Print Engine] Failed to bake Smart Arrow for export:', err);
                        }
                    }
                }

                // High-resolution Parametric AutoShape baking (padded thick strokes, callout tails, connectors)
                const printAutoShapes = Array.from(pageWrapper.querySelectorAll('.pub-element[data-shape-id]'));
                if (printAutoShapes.length > 0 && typeof window.bakeAutoShapeForPrint === 'function') {
                    for (const shapeEl of printAutoShapes) {
                        try {
                            const baked = await window.bakeAutoShapeForPrint(shapeEl, Math.max(2.0, targetScale || 3.0));
                            if (baked && baked.img && typeof loadImageStrict === 'function') {
                                await loadImageStrict(baked.img, baked.img.src);
                            }
                        } catch (err) {
                            console.warn('[Print Engine] Failed to bake AutoShape for export:', err);
                        }
                    }
                }

                // Vector Advertisement Print Overflow Allowance (v5.19.1)
                if (typeof window.prepareAdvertisementsForPrint === 'function') {
                    if (statusEl) statusEl.innerText = `Baking vector advertisements on page ${i + 1}...`;
                    await window.prepareAdvertisementsForPrint(pageWrapper, targetScale || 3.0);
                } else if (window.AdvertisementEngine && typeof window.AdvertisementEngine.prepareForPrint === 'function') {
                    await window.AdvertisementEngine.prepareForPrint(pageWrapper, targetScale || 3.0);
                }

                if (statusEl) statusEl.innerText = `Applying color filters on page ${i + 1}...`;
                const filterElements = Array.from(pageWrapper.querySelectorAll('[data-target-filter]'));
                
                for (let fNode of filterElements) {
                    try {
                        const filterStr = fNode.getAttribute('data-target-filter');
                        if (!filterStr || filterStr === 'none') continue;

                        if (fNode.getAttribute('data-type') === 'smart-arrow' || fNode.hasAttribute('data-arrow-style') || fNode.querySelector('.smart-arrow-svg, .smart-arrow-baked-img') || fNode.getAttribute('data-type') === 'emoji') {
                            fNode.removeAttribute('data-target-filter');
                            continue;
                        }

                        const w = fNode.offsetWidth || parseFloat(fNode.style.width) || 300;
                        const h = fNode.offsetHeight || parseFloat(fNode.style.height) || 100;
                        
                        const clone = fNode.cloneNode(true);
                        clone.style.position = 'relative';
                        clone.style.left = '0';
                        clone.style.top = '0';
                        clone.style.transform = 'none';
                        clone.style.margin = '0';
                        
                        clone.style.filter = 'none';
                        clone.querySelectorAll('*').forEach(n => {
                            if (n.style) n.style.filter = 'none';
                        });
                        
                        const tempBox = document.createElement('div');
                        tempBox.style.cssText = `position:fixed; top:-9999px; left:-9999px; width:${w}px; height:${h}px;`;
                        tempBox.appendChild(clone);
                        document.body.appendChild(tempBox);

                        const h2cBoxPromise = html2canvas(tempBox, { 
                            scale: 2, 
                            logging: false, 
                            backgroundColor: null,
                            ignoreElements: (el) => {
                                if (el === document.head || (document.head && document.head.contains(el)) || el.tagName === 'STYLE' || el.tagName === 'LINK') return false;
                                if (el === tempBox || tempBox.contains(el)) return false;
                                if (el === document.body || el === document.documentElement || el.contains(tempBox)) return false;
                                return true;
                            }
                        });
                        const timeoutBoxPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('tempBox html2canvas timeout')), 3000));
                        const rawCanvas = await Promise.race([h2cBoxPromise, timeoutBoxPromise]);
                        tempBox.remove();

                        const bakedCanvas = document.createElement('canvas');
                        bakedCanvas.width = rawCanvas.width;
                        bakedCanvas.height = rawCanvas.height;
                        const ctx = bakedCanvas.getContext('2d');
                        ctx.filter = filterStr;
                        ctx.drawImage(rawCanvas, 0, 0);

                        fNode.innerHTML = `<img src="${bakedCanvas.toDataURL('image/png')}" style="width:100%; height:100%; object-fit:contain; pointer-events:none; border:none; outline:none; filter:none !important;">`;
                        fNode.style.filter = 'none';
                        fNode.style.WebkitFilter = 'none';
                        fNode.removeAttribute('data-target-filter');

                    } catch(e) {}
                }

                const bgUrls = [];
                pageWrapper.querySelectorAll('*').forEach(node => {
                    const bg = node.style.backgroundImage;
                    if (bg && bg !== 'none' && bg.includes('url(')) {
                        const match = bg.match(/url\(['"]?(.*?)['"]?\)/);
                        if (match && match[1] && !match[1].startsWith('data:')) bgUrls.push(match[1]);
                    }
                });

                if (bgUrls.length > 0) {
                    if (statusEl) statusEl.innerText = `Implementing textures for page ${i + 1}...`;
                    await Promise.all(bgUrls.map(url => {
                        return new Promise(resolve => {
                            let settled = false;
                            const done = () => { if (!settled) { settled = true; resolve(); } };
                            const img = new Image(); 
                            if (typeof shouldApplyCors === 'function' && shouldApplyCors(url)) {
                                img.crossOrigin = "Anonymous";
                            }
                            img.onload = done; 
                            img.onerror = done; 
                            img.src = url;
                            if (img.complete && img.naturalWidth > 0) done();
                            setTimeout(done, 2000);
                        });
                    }));
                }

                if (statusEl) {
                    statusEl.innerText = isMultiUp 
                        ? `Rendering high-res card sheet ${i + 1} of ${totalPages}...` 
                        : `Rendering page ${i + 1} of ${totalPages}...`;
                }
                await sleep(100); 

                // ✨ NORMALIZE MULTI-LINE INLINE TEXT BACKGROUNDS (Pasted CSS / Highlights) FOR PRINT ✨
                normalizeTextBackgroundsForPrint(pageWrapper);
                
                // Optimal html2canvas scale based on page DPI (target print density is ~300 DPI, computed at start of page loop)
                let h2cBg = (typeof window.sanitizeH2cBackgroundColor === 'function')
                    ? window.sanitizeH2cBackgroundColor(page.background || '#ffffff', !!currentThemeSettings)
                    : (currentThemeSettings || (page.background && (page.background.includes('gradient') || page.background.includes('url('))) ? null : '#ffffff');

                const bakedImgs = Array.from(pageWrapper.querySelectorAll('.op-theme-baked-bg'));
                for (const bImg of bakedImgs) {
                    if (!bImg.complete) {
                        await new Promise(r => { bImg.onload = r; bImg.onerror = r; setTimeout(r, 200); });
                    }
                }

                // Ensure all Border Art tiles preserve 1:1 aspect ratio, have CORS credentials, and are fully preloaded for html2canvas
                const borderArtImgs = Array.from(pageWrapper.querySelectorAll('.border-art-wrapper img, .element-border-art img'));
                if (borderArtImgs.length > 0) {
                    borderArtImgs.forEach(img => {
                        if (typeof shouldApplyCors === 'function' && shouldApplyCors(img.src)) {
                            img.crossOrigin = 'anonymous';
                            img.setAttribute('crossorigin', 'anonymous');
                        }
                        if (img.src && img.src.includes('acr.floydcraft') && !img.src.includes('fit=contain')) {
                            img.src = img.src + '&w=128&h=128&fit=contain';
                        }
                    });
                    if (statusEl) statusEl.innerText = `Preparing Border Art tiles on page ${i + 1}...`;
                    await Promise.all(borderArtImgs.map(img => {
                        if (img.complete && img.naturalWidth > 0) return Promise.resolve();
                        return new Promise(resolve => {
                            let settled = false;
                            const done = () => { if (!settled) { settled = true; resolve(); } };
                            img.onload = done;
                            img.onerror = done;
                            if (img.complete && img.naturalWidth > 0) done();
                            setTimeout(done, 2500);
                        });
                    }));
                }

                // Pre-flight: Remove interactive elements that should never appear on print (progress bar drag handles, selection handles, floating toolbars, Update TOC badge, etc.)
                pageWrapper.querySelectorAll('.pb-drag-handle, #pb-float-toolbar, .no-print, .op-toc-update-badge, .margin-guides, .resize-handle, .rotate-handle, .rotate-stick, .selection-box, .element-quick-actions, .emoji-skin-tone-actions, #selection-overlay-container, .selected-overlay').forEach(el => el.remove());

                // Strip any rogue shadow underlays accidentally placed on progress bar or chart elements
                pageWrapper.querySelectorAll('.pub-element[data-type="progress-bar"] .op-print-shadow-underlay, .progress-bar-widget .op-print-shadow-underlay, .pub-element[data-type="chart"] .op-print-shadow-underlay').forEach(el => el.remove());

                // Ensure webfonts are settled before measuring live line metrics and baking columns/variable fonts
                if (document.fonts && document.fonts.ready) {
                    try {
                        await Promise.race([document.fonts.ready, sleep(1500)]);
                    } catch (e) {}
                }

                // Pre-flight: Multi-column text boxes (html2canvas ignores CSS multicol); pre-bake at print scale before other text bakes
                if (window.TextColumnsEngine && typeof window.TextColumnsEngine.bakeMultiColumnBoxesForCanvas === 'function') {
                    await window.TextColumnsEngine.bakeMultiColumnBoxesForCanvas(pageWrapper, targetScale || 2);
                }

                // Pre-flight: High-resolution SVG/Canvas baking for variable font elements (html2canvas ignores font-variation-settings)
                if (window.VariableFontsEngine && typeof window.VariableFontsEngine.bakeVariableFontElementsForCanvas === 'function') {
                    await window.VariableFontsEngine.bakeVariableFontElementsForCanvas(pageWrapper, targetScale || 2);
                }

                // Pre-flight: Normalize progress bar repeating gradients for html2canvas
                // html2canvas fails to parse CSS repeating-linear-gradient(), causing striped bars to render empty.
                // Convert any repeating-linear-gradient backgrounds into canvas-backed seamless repeating pattern data URLs.
                if (window.ProgressBarEngine && typeof window.ProgressBarEngine.createStripePatternDataURL === 'function') {
                    pageWrapper.querySelectorAll('.pb-fill, .pb-pip, [style*="repeating-linear-gradient"]').forEach(el => {
                        const bg = el.style.backgroundImage || el.style.background || '';
                        if (bg.includes('repeating-linear-gradient')) {
                            const parsed = window.ProgressBarEngine.parseStripeGradient(bg);
                            if (parsed) {
                                const stripePng = window.ProgressBarEngine.createStripePatternDataURL(parsed.c1, parsed.c2, parsed.stripeWidth);
                                if (stripePng) {
                                    el.style.backgroundImage = `url(${stripePng})`;
                                    el.style.backgroundRepeat = 'repeat';
                                    el.style.backgroundColor = parsed.c1;
                                }
                            }
                        }
                    });
                }

                // Pre-flight: Normalize any inline SVG emojis in pageWrapper to SVG data URI <img> tags so html2canvas never stalls
                pageWrapper.querySelectorAll('.pub-element[data-type="emoji"] svg').forEach(svg => {
                    try {
                        const content = svg.closest('.element-content') || svg.parentNode;
                        const hostEl = svg.closest('.pub-element');
                        const emojiW = (hostEl && (hostEl.offsetWidth || parseFloat(hostEl.style.width))) || svg.clientWidth || 100;
                        const emojiH = (hostEl && (hostEl.offsetHeight || parseFloat(hostEl.style.height))) || svg.clientHeight || 100;
                        const svgRasterScale = Math.max(2, Math.min(4, targetScale || 2));
                        const normalizedEmojiSvg = normalizeSvgMarkupForPrint(svg.outerHTML, emojiW * svgRasterScale, emojiH * svgRasterScale, true);
                        const dataUri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(normalizedEmojiSvg)}`;
                        content.innerHTML = `<img src="${dataUri}" style="width:100%;height:100%;object-fit:fill;position:absolute;top:0;left:0;display:block;">`;
                    } catch(e) {}
                });

                // Universal pre-flight: Rasterize ANY remaining SVG <img> elements (emojis, twemojis, SVGs) into PNG canvases.
                // html2canvas drops percentage-based SVG <img> elements when scale >= 3. Rasterizing them to PNG eliminates the bug entirely.
                const pendingSvgImgs = Array.from(pageWrapper.querySelectorAll('img')).filter(img => {
                    return img.src && (img.src.startsWith('data:image/svg+xml') || img.src.includes('.svg'));
                });
                for (const sImg of pendingSvgImgs) {
                    try {
                        if (!sImg.complete || sImg.naturalWidth === 0) {
                            await new Promise(r => { sImg.onload = r; sImg.onerror = r; setTimeout(r, 1500); });
                        }
                        if (!sImg.naturalWidth || !sImg.naturalHeight) {
                            continue;
                        }
                        const hostEl = sImg.closest('.pub-element');
                        const rawStyleW = String(sImg.style.width || '');
                        const rawStyleH = String(sImg.style.height || '');
                        const stylePxW = (!rawStyleW.includes('%')) ? parseFloat(rawStyleW) : NaN;
                        const stylePxH = (!rawStyleH.includes('%')) ? parseFloat(rawStyleH) : NaN;
                        const cssW = sImg.offsetWidth || (Number.isFinite(stylePxW) && stylePxW > 0 ? stylePxW : 0) || (hostEl && (hostEl.offsetWidth || parseFloat(hostEl.style.width))) || sImg.naturalWidth || 100;
                        const cssH = sImg.offsetHeight || (Number.isFinite(stylePxH) && stylePxH > 0 ? stylePxH : 0) || (hostEl && (hostEl.offsetHeight || parseFloat(hostEl.style.height))) || sImg.naturalHeight || 100;
                        const isEmojiImg = Boolean(hostEl && hostEl.getAttribute('data-type') === 'emoji');
                        const objFit = (window.getComputedStyle ? window.getComputedStyle(sImg).objectFit : sImg.style.objectFit) || 'fill';
                        let outW = cssW * targetScale;
                        let outH = cssH * targetScale;
                        if (!isEmojiImg && objFit !== 'fill') {
                            const natScale = Math.max((cssW * targetScale) / sImg.naturalWidth, (cssH * targetScale) / sImg.naturalHeight, targetScale);
                            outW = sImg.naturalWidth * natScale;
                            outH = sImg.naturalHeight * natScale;
                        }
                        const cvs = document.createElement('canvas');
                        cvs.width = Math.max(1, Math.round(outW));
                        cvs.height = Math.max(1, Math.round(outH));
                        const ctx = cvs.getContext('2d');
                        ctx.drawImage(sImg, 0, 0, cvs.width, cvs.height);
                        const pngUri = cvs.toDataURL('image/png');
                        sImg.src = pngUri;
                        await new Promise(r => {
                            if (sImg.complete) r();
                            else { sImg.onload = r; sImg.onerror = r; setTimeout(r, 500); }
                        });
                    } catch(svgRasterErr) {
                        console.warn('[Print Engine] Pre-flight SVG rasterization fallback error:', svgRasterErr);
                    }
                }

                // ✨ UNIVERSAL IMAGE ASPECT RATIO & OBJECT-FIT NORMALIZATION FOR PRINT & HTML2CANVAS (v5.19.9) ✨
                if (typeof normalizeObjectFitImagesForPrint === 'function') {
                    if (statusEl) statusEl.innerText = `Normalizing image aspect ratios on page ${i + 1}...`;
                    await normalizeObjectFitImagesForPrint(pageWrapper, targetScale);
                }

                // Bake shadowed shape SVGs (perspective-below & drop-shadow) with generous overflow padding before html2canvas
                if (typeof bakeShadowedShapeSvgsForPrint === 'function') {
                    await bakeShadowedShapeSvgsForPrint(pageWrapper, targetScale || 3);
                }

                // Universal pre-flight: verify external <img> elements in pageWrapper have crossOrigin set for html2canvas
                pageWrapper.querySelectorAll('img').forEach(pImg => {
                    if (typeof shouldApplyCors === 'function' && shouldApplyCors(pImg.src)) {
                        pImg.crossOrigin = 'anonymous';
                        pImg.setAttribute('crossorigin', 'anonymous');
                    } else {
                        pImg.removeAttribute('crossorigin');
                        pImg.crossOrigin = null;
                    }
                });

                if (document.fonts && document.fonts.ready) {
                    try {
                        await Promise.race([document.fonts.ready, sleep(1500)]);
                    } catch (e) {}
                }

                const pageIgnoreFn = (el) => {
                    if (el && (el.id === 'op-paper-stock-overlay' || el.id === 'op-paper-stock-panel' || el.id === 'op-paper-stock-pill' || el.id === 'op-paper-stock-svg-defs' || (typeof el.getAttribute === 'function' && el.getAttribute('data-html2canvas-ignore') === 'true'))) return true;
                    if (el === document.head || (document.head && document.head.contains(el)) || el.tagName === 'STYLE' || el.tagName === 'LINK') return false;
                    if (el === pageWrapper || pageWrapper.contains(el)) return false;
                    if (el === document.body || el === document.documentElement || el.contains(pageWrapper)) return false;
                    return true;
                };

                let canvas;
                try {
                    const h2cPromise = html2canvas(pageWrapper, { 
                        scale: targetScale, useCORS: true, logging: false, backgroundColor: h2cBg, imageTimeout: 4000,
                        ignoreElements: pageIgnoreFn
                    });
                    const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error(`html2canvas scale ${targetScale} timeout`)), 25000));
                    canvas = await Promise.race([h2cPromise, timeoutPromise]);
                } catch (h2cErr) {
                    console.warn(`[Print Engine] html2canvas scale ${targetScale} failed or timed out, falling back to scale ${fallbackScale}:`, h2cErr);
                    try {
                        const fbPromise1 = html2canvas(pageWrapper, { 
                            scale: fallbackScale, useCORS: true, logging: false, backgroundColor: h2cBg, imageTimeout: 4000,
                            ignoreElements: pageIgnoreFn
                        });
                        const fbTimeout1 = new Promise((_, reject) => setTimeout(() => reject(new Error(`fallback scale ${fallbackScale} timeout`)), 20000));
                        canvas = await Promise.race([fbPromise1, fbTimeout1]);
                    } catch (fallbackErr) {
                        console.warn(`[Print Engine] html2canvas fallback scale ${fallbackScale} with bg failed, retrying with transparent background:`, fallbackErr);
                        try {
                            const fbPromise2 = html2canvas(pageWrapper, { 
                                scale: fallbackScale, useCORS: true, logging: false, backgroundColor: null, imageTimeout: 4000,
                                ignoreElements: pageIgnoreFn
                            });
                            const fbTimeout2 = new Promise((_, reject) => setTimeout(() => reject(new Error('fallback transparent timeout')), 15000));
                            canvas = await Promise.race([fbPromise2, fbTimeout2]);
                        } catch (fb2Err) {
                            console.warn('[Print Engine] html2canvas scale fallback 2 failed, attempting emergency scale 1.0 fallback:', fb2Err);
                            canvas = await html2canvas(pageWrapper, { 
                                scale: 1, useCORS: true, logging: false, backgroundColor: null, imageTimeout: 4000,
                                ignoreElements: pageIgnoreFn
                            });
                        }
                    }
                }

                if (!canvas) {
                    throw new Error(`Failed to generate raster canvas for page ${i + 1}`);
                }

                if (window.PaperStockProofing && typeof window.PaperStockProofing.isPrintAssistActive === 'function' && window.PaperStockProofing.isPrintAssistActive()) {
                    if (statusEl) {
                        const assistLabel = (window.OPI18n && typeof window.OPI18n.t === 'function')
                            ? window.OPI18n.t('Applying colored paper print assist on page {0}...').replace('{0}', String(i + 1))
                            : `Applying colored paper print assist on page ${i + 1}...`;
                        statusEl.innerText = assistLabel;
                    }
                    window.PaperStockProofing.applyPrintAssistToCanvas(canvas);
                }

                const encodedPage = await encodeCanvasForPrintSrc(canvas, i + 1);
                if (encodedPage.revokeUrl) {
                    activePrintBlobUrls.push(encodedPage.revokeUrl);
                }
                const imgData = encodedPage.src;
                const isPortrait = pW <= pH;
                const isLastPage = (i === totalPages - 1);
                const pageBreakCss = isLastPage 
                    ? 'page-break-after: avoid; break-after: avoid;' 
                    : 'page-break-after: always; break-after: page;';

                const pageTargetIn = (page && page._targetSheetInches && page._targetSheetInches.wIn > 0 && page._targetSheetInches.hIn > 0)
                    ? page._targetSheetInches
                    : null;
                const sheetDims = pageTargetIn
                    ? { wInNum: pageTargetIn.wIn, hInNum: pageTargetIn.hIn, wIn: pageTargetIn.wIn.toFixed(3), hIn: pageTargetIn.hIn.toFixed(3) }
                    : resolveSheetInches(pW, pH, pageDpi, !(page && page._isSpreadExportSheet));
                const pageWIn = sheetDims.wIn;
                const pageHIn = sheetDims.hIn;
                maxSheetWidthIn = Math.max(maxSheetWidthIn, sheetDims.wInNum);

                const differsFromMaster = Math.abs(sheetDims.wInNum - masterSheetDims.wInNum) > 0.02
                    || Math.abs(sheetDims.hInNum - masterSheetDims.hInNum) > 0.02;
                let namedPageCssProp = '';
                if ((page && page._isSpreadExportSheet) || differsFromMaster) {
                    const sheetRuleName = 'op_page_' + pageWIn.replace(/\./g, '_') + '_' + pageHIn.replace(/\./g, '_');
                    namedPageCss[sheetRuleName] = `@page ${sheetRuleName} { size: ${pageWIn}in ${pageHIn}in !important; margin: 0 !important; }`;
                    namedPageCssProp = `page: ${sheetRuleName}; `;
                }
                const imgStyle = 'position: absolute; top: 0; left: 0; width: 100% !important; height: 100% !important; object-fit: contain; display: block; border: none; outline: none; margin: 0; padding: 0; max-width: none !important;';
                iframeHTMLString += `
                    <div class="page" style="${namedPageCssProp}width: ${pageWIn}in; height: calc(${pageHIn}in - 1px); position: relative; overflow: hidden; ${pageBreakCss} background: white; margin: 0 auto; padding: 0; box-sizing: border-box; page-break-inside: avoid; break-inside: avoid; font-size: 0; line-height: 0;">
                        <img src="${imgData}" style="${imgStyle}">
                    </div>
                `;

                stagingArea.innerHTML = ''; 
            }

            if (progressEl) progressEl.style.width = '100%';
            if (statusEl) statusEl.innerText = "Launching Printer...";
            stagingArea.remove();

            const printIframe = document.createElement('iframe');
            printIframe.className = 'op-print-frame';
            
            const maxIframeWIn = maxSheetWidthIn.toFixed(3);
            // Set the iframe's internal viewport to accommodate the widest sheet across the document.
            printIframe.style.cssText = `
                position: fixed; 
                top: 0; 
                left: 0; 
                width: ${maxIframeWIn}in; 
                height: 100vh; 
                z-index: -9999; 
                opacity: 0.01; 
                pointer-events: none; 
                border: none;
            `;
            document.body.appendChild(printIframe);

            const escapePrintTitleHtml = (str) => String(str == null ? '' : str)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');

            const resolveCleanPrintDocumentTitle = () => {
                const titleEl = document.getElementById('doc-title');
                const inputEl = document.getElementById('doc-title-input');
                let raw = (titleEl && (titleEl.textContent || titleEl.innerText)) || '';
                if (!String(raw).trim() && inputEl && typeof inputEl.value === 'string') {
                    raw = inputEl.value;
                }
                const getDefaultTitle = () => {
                    try {
                        if (window.OPI18n && typeof window.OPI18n.getDefaultDocumentTitle === 'function') {
                            const locDef = window.OPI18n.getDefaultDocumentTitle(1);
                            if (locDef && String(locDef).trim()) return String(locDef).trim();
                        }
                    } catch (_) {}
                    return 'Publication1';
                };
                if (!String(raw).trim()) raw = getDefaultTitle();
                let cleaned = String(raw)
                    .replace(/[\x00-\x1F\x7F]+/g, ' ')
                    .replace(/[\r\n\t]+/g, ' ')
                    .replace(/\s+/g, ' ')
                    .trim();
                cleaned = cleaned.replace(/(?:\s*\(unsaved\)|\s*\*+)+$/i, '').trim();
                cleaned = cleaned.replace(/\.(?:opub|json)$/i, '').trim();
                cleaned = cleaned.replace(/(?:\s*\(unsaved\)|\s*\*+)+$/i, '').trim();
                cleaned = cleaned.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').replace(/[. ]+$/, '').trim();
                return cleaned || getDefaultTitle();
            };

            const printJobTitle = resolveCleanPrintDocumentTitle();
            const spreadNamedRules = Object.values(namedPageCss).join('\n                        ');
            window._spreadNamedPageCss = null;
            const hasMixedOrSpreadSheets = Object.keys(namedPageCss).length > 0;
            const iframeDoc = printIframe.contentWindow.document;
            iframeDoc.open();
            iframeDoc.write(`
                <!DOCTYPE html>
                <html>
                <head>
                    <title>${escapePrintTitleHtml(printJobTitle)}</title>
                    <style>
                        /* THE UNIFIED MASTER LAYOUT */
                        @page { 
                            size: ${widthInches}in ${heightInches}in !important; 
                            margin: 0 !important; 
                        }
                        ${spreadNamedRules}
                        html, body { 
                            margin: 0 !important; 
                            padding: 0 !important; 
                            background: white !important; 
                            -webkit-print-color-adjust: exact !important; 
                            print-color-adjust: exact !important;
                            ${hasMixedOrSpreadSheets ? 'width: 100% !important;' : `width: ${widthInches}in !important; max-width: ${widthInches}in !important; min-width: ${widthInches}in !important;`}
                            height: auto !important;
                            overflow: visible !important;
                        }
                        
                        .page {
                            page-break-inside: avoid !important;
                            break-inside: avoid !important;
                        }
                        
                        /* Stop the printer from kicking out a blank page at the end */
                        .page:last-child {
                            page-break-after: avoid !important;
                            break-after: avoid !important;
                        }
                    </style>
                </head>
                <body>
                    ${iframeHTMLString}
                </body>
                </html>
            `);
            iframeDoc.close();

            setTimeout(async () => {
                if (typeof DialogSystem !== 'undefined') DialogSystem.close();

                // Ensure all blob: page rasters inside the hidden iframe are decoded before invoking print
                const iframeImgs = Array.from(iframeDoc.querySelectorAll('img'));
                if (iframeImgs.length > 0) {
                    await Promise.all(iframeImgs.map((frameImg) => {
                        if (frameImg.complete && frameImg.naturalWidth > 0) return Promise.resolve();
                        return new Promise((res) => {
                            const done = () => res();
                            frameImg.addEventListener('load', done, { once: true });
                            frameImg.addEventListener('error', done, { once: true });
                            setTimeout(done, 1500);
                        });
                    }));
                }

                const prevParentTitle = document.title;
                let titleRestored = false;
                const restoreParentTitle = () => {
                    if (titleRestored) return;
                    titleRestored = true;
                    try {
                        if (document.title === printJobTitle) {
                            document.title = prevParentTitle;
                        }
                    } catch (_) {}
                };

                let cleanedUp = false;
                const cleanupPrintFrame = () => {
                    if (cleanedUp) return;
                    cleanedUp = true;
                    restoreParentTitle();
                    try {
                        if (printIframe.contentWindow) {
                            printIframe.contentWindow.removeEventListener('afterprint', cleanupPrintFrame);
                        }
                        window.removeEventListener('afterprint', cleanupPrintFrame);
                    } catch (_) {}
                    try { printIframe.remove(); } catch (_) {}
                    revokeActivePrintBlobUrls();
                };
                try {
                    if (printIframe.contentWindow) {
                        printIframe.contentWindow.addEventListener('afterprint', cleanupPrintFrame, { once: true });
                    }
                    window.addEventListener('afterprint', cleanupPrintFrame, { once: true });
                } catch (_) {}

                try {
                    iframeDoc.title = printJobTitle;
                    document.title = printJobTitle;
                } catch (_) {}
                
                try {
                    if (window.OP_Desktop_API) {
                        await window.OP_Desktop_API.triggerCustomPrint();
                    } else {
                        printIframe.contentWindow.focus();
                        printIframe.contentWindow.print();
                    }
                } catch (printErr) {
                    restoreParentTitle();
                    console.error("[Print Engine] Print Invocation Failed:", printErr);
                } finally {
                    window._isPrintJobRunning = false;
                }
                
                setTimeout(cleanupPrintFrame, 2000);
            }, 500);

        } catch (err) {
            window._isPrintJobRunning = false;
            console.error("[Print Engine] Assembly Failed:", err);
            revokeActivePrintBlobUrls();
            if (typeof DialogSystem !== 'undefined') DialogSystem.alert('Print Error', 'Failed to generate print file.');
            if (stagingArea) stagingArea.remove();
        }
    };

    window.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
            e.preventDefault(); 
            e.stopImmediatePropagation(); 
            window.printFullDocument();
        }
    }, true);
})();


