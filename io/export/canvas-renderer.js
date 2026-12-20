window.bakeSVGFiltersForHtml2Canvas = async function(clone, original) {
    const origImages = original.querySelectorAll('img');
    const cloneImages = clone.querySelectorAll('img');
    
    for (let i = 0; i < cloneImages.length; i++) {
        const cImg = cloneImages[i];
        const oImg = origImages[i];
        if (!oImg) continue;
        
        const comp = window.getComputedStyle(oImg);
        let filter = comp.filter !== 'none' ? comp.filter : oImg.style.filter;
        let opacity = comp.opacity !== '1' ? comp.opacity : oImg.style.opacity;
        
        if (!filter || filter === 'none') {
            const inner = oImg.closest('.element-content');
            if (inner) {
                const iComp = window.getComputedStyle(inner);
                if (iComp.filter && iComp.filter !== 'none') filter = iComp.filter;
            }
        }
        let clipPath = (comp.clipPath && comp.clipPath !== 'none') ? comp.clipPath : (oImg.style.clipPath || oImg.style.webkitClipPath || '');
        if (!clipPath && (comp.borderRadius && comp.borderRadius !== '0px' && comp.borderRadius !== 'none')) {
            clipPath = `inset(0 round ${comp.borderRadius})`;
        }
        const origObjectFit = (oImg.style.objectFit || comp.objectFit || 'fill').toString().trim().toLowerCase() || 'fill';
        const origObjectPosition = (oImg.style.objectPosition || comp.objectPosition || '50% 50%').toString().trim() || '50% 50%';
        
        const isSvgImg = !!(oImg.src && (oImg.src.startsWith('data:image/svg+xml') || oImg.src.includes('.svg')));
        if (isSvgImg || (filter && filter !== 'none') || (opacity && opacity !== '1') || (clipPath && clipPath !== 'none')) {
            let finalSrc = oImg.src;
            try {
                let isSvg = false;
                let svgText = null;

                if (finalSrc.includes('.svg') && !finalSrc.startsWith('data:')) {
                    try {
                        let fetchSrc = finalSrc;
                        fetchSrc += (fetchSrc.includes('?') ? '&' : '?') + 'corsbuster=' + Date.now();
                        const svgRes = await fetch(fetchSrc, { mode: 'cors' });
                        if (svgRes.ok) {
                            svgText = await svgRes.text();
                            isSvg = true;
                        }
                    } catch (fetchErr) {
                        console.warn("Could not fetch SVG for dimension normalization (SSL/CORS). Proceeding to direct bake.", fetchErr);
                    }
                } else if (finalSrc.startsWith('data:image/svg+xml')) {
                    const parts = finalSrc.split(',');
                    if (finalSrc.includes(';base64,')) {
                        svgText = decodeURIComponent(escape(atob(parts[1])));
                    } else {
                        svgText = decodeURIComponent(parts[1]);
                    }
                    isSvg = true;
                }

                if (isSvg && svgText) {
                    // Preserve natural aspect ratio for non-fill SVG images
                    svgText = svgText.replace(/\bpreserveAspectRatio\s*=\s*["'][^"']*["']/gi, '');
                    const parAttr = (origObjectFit === 'fill' || oImg.hasAttribute('data-emoji-char')) ? ' preserveAspectRatio="none"' : '';
                    svgText = svgText.replace(/<svg/i, `<svg${parAttr} width="100%" height="100%"`);
                    finalSrc = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svgText)))}`;
                }
            } catch (e) {
                console.warn("Failed to inject SVG filters:", e);
            }

            // Force proxy for external URLs to guarantee CORS headers and bypass local SSL cert issues
            if (finalSrc && finalSrc.startsWith('http') && !finalSrc.includes('wsrv.nl')) {
                let cleanUrl = finalSrc.replace(/^https?:\/\//, '');
                if (cleanUrl.includes('acr.floydcraft')) cleanUrl = 'http://' + cleanUrl;
                finalSrc = `https://wsrv.nl/?url=${encodeURIComponent(cleanUrl)}`;
            }

            // Fallback for raster images (PNG/JPG) using canvas baking
            let displayW = (origObjectFit !== 'fill')
                ? (oImg.offsetWidth || parseFloat(comp.width) || oImg.naturalWidth || 300)
                : (oImg.naturalWidth || parseFloat(comp.width) || 300);
            let displayH = (origObjectFit !== 'fill')
                ? (oImg.offsetHeight || parseFloat(comp.height) || oImg.naturalHeight || 300)
                : (oImg.naturalHeight || parseFloat(comp.height) || 300);

            // PREVENT OUT-OF-MEMORY (OOM): Cap the baking resolution to prevent huge canvases for high-res images
            const maxDim = 2000;
            if (displayW > maxDim || displayH > maxDim) {
                const ratio = Math.min(maxDim / displayW, maxDim / displayH);
                displayW = Math.round(displayW * ratio);
                displayH = Math.round(displayH * ratio);
            }

            try {
                const baked = await window.bakeImageForPrint(finalSrc, displayW, displayH, {
                    filter: filter !== 'none' ? filter : '',
                    opacity: opacity !== '1' ? opacity : '1',
                    clipPath: clipPath || '',
                    imgStyle: { width: '100%', height: '100%', objectFit: origObjectFit, objectPosition: origObjectPosition }
                });
                
                const bakedSrc = typeof baked === 'string' ? baked : baked.src;
                
                await new Promise(r => {
                    cImg.onload = r;
                    cImg.onerror = r;
                    cImg.src = bakedSrc;
                });
                
                cImg.style.filter = 'none';
                cImg.style.opacity = '1';
                cImg.style.clipPath = 'none';
                cImg.style.webkitClipPath = 'none';
                cImg.style.borderRadius = '0px';
            } catch (e) {
                console.warn('Export bake failed, fallback to style', e);
                cImg.src = finalSrc;
                cImg.style.filter = filter !== 'none' ? filter : '';
                cImg.style.opacity = opacity !== '1' ? opacity : '1';
            }
        }

        setTimeout(() => {
            const input = document.getElementById('doc-protect-pw');
            if (input) input.focus();
        }, 100);
    }
};


window.capturePageAsCanvasWithFilters = async function(paper, scaleMultiplier) {
    if (window.is3DViewActive && typeof window.exit3DView === 'function') {
        window.exit3DView();
    }
    const clone = paper.cloneNode(true);
    
    // Strip UI elements from the clone before capturing
    clone.querySelectorAll('.margin-guides, .resize-handle, .rotate-handle, .rotate-stick, .selection-box, .op-dynamic-print-style, .element-quick-actions, .emoji-skin-tone-actions, #selection-overlay-container, .selected-overlay, .pb-drag-handle, #pb-float-toolbar, .no-print, .op-toc-update-badge').forEach(el => el.remove());

    const stagingArea = document.createElement('div');
    stagingArea.style.cssText = 'position: fixed; top: -10000px; left: -10000px; z-index: -100; overflow: visible; display: block; opacity: 0.01; pointer-events: none;';
    
    clone.style.width = paper.style.width;
    clone.style.height = paper.style.height;
    clone.style.margin = '0';
    clone.style.boxShadow = 'none';
    clone.style.transform = 'none';
    clone.style.opacity = '1';
    
    stagingArea.appendChild(clone);
    document.body.appendChild(stagingArea);

    // High-resolution Smart Arrow print baking for canvas capture
    const arrowTargets = Array.from(clone.querySelectorAll('[data-type="smart-arrow"], .pub-element[data-type="smart-arrow"], svg.smart-arrow-svg'));
    const smartArrows = Array.from(new Set(arrowTargets.map(el => (el.classList && el.classList.contains('smart-arrow-svg')) ? (el.closest('[data-type="smart-arrow"]') || el.closest('.pub-element') || el) : el)));
    smartArrows.forEach(arrowEl => {
        if (typeof window.bakeSmartArrowForPrint === 'function') {
            window.bakeSmartArrowForPrint(arrowEl, Math.max(3.0, (scaleMultiplier || 2) * 1.5));
        }
    });

    // High-resolution Parametric AutoShape baking for canvas capture
    if (typeof window.bakeAutoShapeForPrint === 'function') {
        const autoShapeTargets = Array.from(clone.querySelectorAll('.pub-element[data-shape-id]'));
        for (const shapeEl of autoShapeTargets) {
            try {
                await window.bakeAutoShapeForPrint(shapeEl, Math.max(3.0, (scaleMultiplier || 2) * 1.5));
            } catch (e) {}
        }
    }

    // Hoist custom WordArt colors onto .wa-text with !important before baking
    clone.querySelectorAll('.wa-text').forEach(wa => {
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

    // High-resolution Legacy WordArt print baking for canvas export (v5.11.11)
    const legacyWordArtTargets = Array.from(clone.querySelectorAll('.wa-wrapper, .wa-text')).map(el => el.closest('.pub-element') || el.closest('.element-content') || el);
    const uniqueLegacyWordArts = Array.from(new Set(legacyWordArtTargets)).filter(el => {
        return el && el.querySelector && el.querySelector('.wa-text') && !el.querySelector('img.wa-baked-img');
    });
    for (const waEl of uniqueLegacyWordArts) {
        if (typeof window.bakeLegacyWordArtForPrint === 'function') {
            try {
                await window.bakeLegacyWordArtForPrint(waEl, Math.max(3.0, (scaleMultiplier || 2) * 1.5));
            } catch (e) {
                console.warn('[Canvas Renderer] Failed to bake Legacy WordArt:', e);
            }
        }
    }

    if (typeof flattenWaTextForPrint === 'function') {
        clone.querySelectorAll('.wa-text').forEach(node => flattenWaTextForPrint(node));
    }

    // Vector Advertisement Print Overflow Allowance (v5.19.1)
    if (typeof window.prepareAdvertisementsForPrint === 'function') {
        await window.prepareAdvertisementsForPrint(clone, (scaleMultiplier || 2) * 1.5);
    } else if (window.AdvertisementEngine && typeof window.AdvertisementEngine.prepareForPrint === 'function') {
        await window.AdvertisementEngine.prepareForPrint(clone, (scaleMultiplier || 2) * 1.5);
    }

    // Bake Theme Background (saturation, brightness, texture) for html2canvas export
    const themeContainer = clone.querySelector('.op-theme-container');
    if (themeContainer && typeof window.bakeThemeBackgroundForPrint === 'function') {
        const curPage = (typeof state !== 'undefined' && state.pages && state.pages[state.currentPageIndex]) || {};
        let tSettings = curPage.themeSettings;
        if (!tSettings || !tSettings.saved) {
            tSettings = {
                saved: paper.getAttribute('data-theme-saved') === 'true',
                id: paper.getAttribute('data-theme-id') || '',
                type: paper.getAttribute('data-theme-type') || 'color',
                c1: paper.getAttribute('data-theme-c1') || '#ffffff',
                c2: paper.getAttribute('data-theme-c2') || '',
                url: paper.getAttribute('data-theme-url') || '',
                sat: paper.getAttribute('data-theme-sat') || '100',
                bri: paper.getAttribute('data-theme-bri') || '100',
                con: paper.getAttribute('data-theme-con') || '100',
                hue: paper.getAttribute('data-theme-hue') || '0',
                tex: paper.getAttribute('data-theme-tex') || '100',
                size: paper.getAttribute('data-theme-size') || '100'
            };
        }
        if (tSettings.saved && !curPage.ignoreBackground) {
            const pW = parseFloat(paper.style.width) || paper.offsetWidth || 794;
            const pH = parseFloat(paper.style.height) || paper.offsetHeight || 1123;
            try {
                const bakedUrl = await window.bakeThemeBackgroundForPrint(tSettings, pW, pH);
                if (bakedUrl) {
                    themeContainer.innerHTML = `<img class="op-theme-baked-bg" src="${bakedUrl}" style="position:absolute; top:0; left:0; width:100%; height:100%; object-fit:fill; display:block; border:none; outline:none; margin:0; padding:0;">`;
                    themeContainer.style.filter = 'none';
                    themeContainer.style.webkitFilter = 'none';
                }
            } catch (err) {
                console.warn('[Export] Failed to bake theme background for image export:', err);
            }
        } else if (curPage.ignoreBackground) {
            themeContainer.remove();
        }
    }

    await window.bakeSVGFiltersForHtml2Canvas(clone, paper);

    const curPageForExport = state.pages[state.currentPageIndex];
    const exportBg = (typeof window.sanitizeH2cBackgroundColor === 'function')
        ? window.sanitizeH2cBackgroundColor(curPageForExport?.background || '#ffffff', !!(curPageForExport?.themeSettings?.saved))
        : null;

    if (typeof window.normalizeTextBackgroundsForPrint === 'function') {
        window.normalizeTextBackgroundsForPrint(clone);
    }

    // ✨ PROGRESS BAR STRIPE NORMALIZATION FOR EXPORT (v5.17.0) ✨
    // html2canvas fails to parse CSS repeating-linear-gradient(), causing striped bars to render empty.
    if (window.ProgressBarEngine && typeof window.ProgressBarEngine.createStripePatternDataURL === 'function') {
        clone.querySelectorAll('.pb-fill, .pb-pip, [style*="repeating-linear-gradient"]').forEach(el => {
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

    if (typeof window.bakeElementShadowUnderlays === 'function') {
        window.bakeElementShadowUnderlays(clone, paper, scaleMultiplier || 2);
    }

    if (window.TextColumnsEngine && typeof window.TextColumnsEngine.bakeMultiColumnBoxesForCanvas === 'function') {
        await window.TextColumnsEngine.bakeMultiColumnBoxesForCanvas(clone, scaleMultiplier || 2);
    }

    if (window.VariableFontsEngine && typeof window.VariableFontsEngine.bakeVariableFontElementsForCanvas === 'function') {
        await window.VariableFontsEngine.bakeVariableFontElementsForCanvas(clone, scaleMultiplier || 2);
    }

    if (typeof window.normalizeObjectFitImagesForPrint === 'function') {
        await window.normalizeObjectFitImagesForPrint(clone, scaleMultiplier || 2);
    }

    const canvas = await html2canvas(clone, { 
        scale: scaleMultiplier, 
        useCORS: true, 
        backgroundColor: exportBg,
        logging: false
    });
    
    stagingArea.remove();
    return canvas;
};

window.renderPaperToCanvas = window.capturePageAsCanvasWithFilters;


window.shareCurrentPageEmail = async function() {
    if (typeof DialogSystem !== 'undefined') {
        const progressHtml = `
            <div style="text-align:center; padding: 10px;">
                <p style="margin-bottom:15px; font-weight:bold;">Generating email attachment...</p>
                <div style="width:100%; background:#eee; border-radius:10px; overflow:hidden; height:10px;">
                    <div style="width:50%; height:100%; background:var(--ui-theme-color); transition: width 0.3s; animation: indeterminate 1.5s infinite linear;"></div>
                </div>
                <style>@keyframes indeterminate { 0% { width: 0%; margin-left: 0%; } 50% { width: 50%; margin-left: 25%; } 100% { width: 0%; margin-left: 100%; } }</style>
            </div>
        `;
        DialogSystem.show('Share via Email', progressHtml, null, true);
        
        setTimeout(() => {
            if (document.getElementById('custom-dialog-confirm')) document.getElementById('custom-dialog-confirm').style.display = 'none';
            if (document.getElementById('custom-dialog-cancel')) document.getElementById('custom-dialog-cancel').style.display = 'none';
        }, 10);
    }

    try {
        if(typeof deselect === 'function') deselect();
        await new Promise(r => setTimeout(r, 100));

        const paper = document.getElementById('paper');
        if (!paper) throw new Error("Could not find current page.");

        const canvas = await window.capturePageAsCanvasWithFilters(paper, 2);
        const imgDataUrl = canvas.toDataURL('image/jpeg', 0.85);
        const base64Data = imgDataUrl.split(',')[1];
        
        const pW = parseFloat(paper.style.width) || 794;
        const docTitle = (document.getElementById('doc-title').innerText || 'Publication').replace(/[^a-zA-Z0-9 -]/g, '');

        const emlContent = `To: \r\nSubject: ${docTitle}\r\nMIME-Version: 1.0\r\nContent-Type: multipart/related; boundary="boundary-op-email"\r\n\r\n--boundary-op-email\r\nContent-Type: text/html; charset="utf-8"\r\n\r\n<!DOCTYPE html>\r\n<html>\r\n<body style="background:#f0f0f0; padding:20px;">\r\n<table width="100%" cellpadding="0" cellspacing="0" border="0">\r\n    <tr>\r\n        <td align="center">\r\n            <img src="cid:pageimage" width="${pW}" style="display:block; max-width:100%; height:auto; border:0; box-shadow: 0 4px 15px rgba(0,0,0,0.1);" />\r\n        </td>\r\n    </tr>\r\n</table>\r\n<div style="text-align:center; margin-top:30px; font-family:sans-serif; font-size:12px; color:#888;">\r\n    Created with <a href="https://openpublisher.app" style="color:#0ea5e9;">Open Publisher</a>\r\n</div>\r\n</body>\r\n</html>\r\n\r\n--boundary-op-email\r\nContent-Type: image/jpeg; name="page.jpg"\r\nContent-Transfer-Encoding: base64\r\nContent-ID: <pageimage>\r\nContent-Disposition: inline; filename="page.jpg"\r\n\r\n${base64Data}\r\n--boundary-op-email--`;

        const blob = new Blob([emlContent], { type: 'message/rfc822' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${docTitle}.eml`;
        a.click();
        URL.revokeObjectURL(url);

        if (typeof DialogSystem !== 'undefined') DialogSystem.close();

    } catch(err) {
        if (typeof DialogSystem !== 'undefined') {
            DialogSystem.close();
            setTimeout(() => DialogSystem.alert('Error', 'Failed to generate email: ' + err), 300);
        }

        setTimeout(() => {
            const input = document.getElementById('doc-protect-pw');
            if (input) input.focus();
        }, 100);
    }
};
