// --- SERIALIZER & RENDER (v5.7.0) ---
function renderPage(pageData) {
    if (window.is3DViewActive && typeof window.exit3DView === 'function') {
        window.exit3DView();
    }
    let resolvedPageIdx = (typeof state !== 'undefined' && typeof state.currentPageIndex === 'number') ? state.currentPageIndex : 0;
    if (typeof pageData === 'number' && typeof state !== 'undefined' && state.pages && state.pages[pageData]) {
        resolvedPageIdx = pageData;
        pageData = state.pages[pageData];
    } else if (!pageData && typeof state !== 'undefined' && state.pages && state.pages[resolvedPageIdx]) {
        pageData = state.pages[resolvedPageIdx];
    } else if (pageData && typeof state !== 'undefined' && Array.isArray(state.pages)) {
        const foundIdx = state.pages.indexOf(pageData);
        if (foundIdx >= 0) resolvedPageIdx = foundIdx;
    }
    if (!pageData) return;
    deselect();
    const pageDpi = (pageData && pageData.dpi) || (typeof state !== 'undefined' && state.dpi) || 96;
    if (typeof state !== 'undefined') state.dpi = pageDpi;
    if (typeof window.updateDpiDisplay === 'function') window.updateDpiDisplay(pageDpi);

    const normalizePageOrientationDims = (pg) => {
        if (!pg) return;
        if (pg.orientation) {
            let curW = parseFloat(pg.width) || 794;
            let curH = parseFloat(pg.height) || 1123;
            if (pg.orientation === 'landscape' && curW < curH) {
                pg.width = Math.max(curW, curH) + 'px';
                pg.height = Math.min(curW, curH) + 'px';
            } else if (pg.orientation === 'portrait' && curW > curH) {
                pg.width = Math.min(curW, curH) + 'px';
                pg.height = Math.max(curW, curH) + 'px';
            }
        } else {
            pg.orientation = (parseFloat(pg.width) >= parseFloat(pg.height || '1123')) ? 'landscape' : 'portrait';
        }
        if (pg.id) {
            if (!window._orientedPagesRegistry) window._orientedPagesRegistry = new Set();
            window._orientedPagesRegistry.add(pg.id);
        }
    };

    const spreadGroup = (typeof state !== 'undefined' && state.isSpreadMode && typeof window.getDocumentSpreadForPageIndex === 'function')
        ? window.getDocumentSpreadForPageIndex(resolvedPageIdx, state.pages, !!state.hasMasterPage, state.coverPageAlone !== false)
        : null;
    const isPaired = !!(spreadGroup && !spreadGroup.isMaster && !spreadGroup.isSolo &&
        spreadGroup.leftIndex !== null && spreadGroup.rightIndex !== null &&
        state.pages[spreadGroup.leftIndex] && state.pages[spreadGroup.rightIndex]);

    let leftIdx = resolvedPageIdx;
    let rightIdx = null;
    let leftPage = pageData;
    let rightPage = null;
    let leftW = parseFloat(pageData.width) || 794;
    let leftH = parseFloat(pageData.height || '1123') || 1123;
    let rightW = 0;
    let rightH = 0;

    if (isPaired) {
        leftIdx = spreadGroup.leftIndex;
        rightIdx = spreadGroup.rightIndex;
        leftPage = state.pages[leftIdx];
        rightPage = state.pages[rightIdx];
        normalizePageOrientationDims(leftPage);
        normalizePageOrientationDims(rightPage);
        leftW = parseFloat(leftPage.width) || 794;
        leftH = parseFloat(leftPage.height || '1123') || 1123;
        rightW = parseFloat(rightPage.width) || leftW;
        rightH = parseFloat(rightPage.height || '1123') || leftH;

        paper.style.width = (leftW + rightW) + 'px';
        paper.style.height = Math.max(leftH, rightH) + 'px';
        paper.dataset.spreadPaired = 'true';
        paper.dataset.spreadLeftIndex = String(leftIdx);
        paper.dataset.spreadRightIndex = String(rightIdx);
        paper.dataset.spreadSplitX = String(leftW);
        paper.dataset.activeSpreadSide = (resolvedPageIdx === rightIdx ? 'right' : 'left');
    } else {
        normalizePageOrientationDims(pageData);
        leftW = parseFloat(pageData.width) || 794;
        leftH = parseFloat(pageData.height || '1123') || 1123;
        paper.style.width = pageData.width;
        paper.style.height = pageData.height;
        delete paper.dataset.spreadPaired;
        delete paper.dataset.spreadLeftIndex;
        delete paper.dataset.spreadRightIndex;
        delete paper.dataset.spreadSplitX;
        delete paper.dataset.activeSpreadSide;
    }

    if (isPaired || pageData.ignoreBackground) {
        paper.style.background = '#ffffff';
        paper.removeAttribute('data-theme-saved');
        ['id', 'name', 'type', 'c1', 'c2', 'url', 'sat', 'bri', 'con', 'hue', 'tex', 'size'].forEach(attr => {
            paper.removeAttribute(`data-theme-${attr}`);
        });
        const existingTheme = paper.querySelector('[data-is-theme="true"]');
        if (existingTheme) existingTheme.remove();
        if (typeof window.resetThemeStudioUI === 'function' && !isPaired) {
            window.resetThemeStudioUI();
        }
    }
    if (!pageData.ignoreBackground) {
        if (!isPaired) {
            paper.style.background = pageData.background || '#ffffff';
        }
        if (pageData.themeSettings && pageData.themeSettings.saved) {
            const ts = pageData.themeSettings;
            paper.setAttribute('data-theme-saved', 'true');
            if (ts.id) paper.setAttribute('data-theme-id', ts.id);
            if (ts.name) paper.setAttribute('data-theme-name', ts.name);
            if (ts.type) paper.setAttribute('data-theme-type', ts.type);
            if (ts.c1) paper.setAttribute('data-theme-c1', ts.c1);
            if (ts.c2) paper.setAttribute('data-theme-c2', ts.c2);
            if (ts.url) paper.setAttribute('data-theme-url', ts.url);
            if (ts.sat !== undefined) paper.setAttribute('data-theme-sat', ts.sat);
            if (ts.bri !== undefined) paper.setAttribute('data-theme-bri', ts.bri);
            if (ts.con !== undefined) paper.setAttribute('data-theme-con', ts.con);
            if (ts.hue !== undefined) paper.setAttribute('data-theme-hue', ts.hue);
            if (ts.tex !== undefined) paper.setAttribute('data-theme-tex', ts.tex);
            if (ts.size !== undefined) paper.setAttribute('data-theme-size', ts.size);
        } else if (!isPaired) {
            paper.removeAttribute('data-theme-saved');
            ['id', 'name', 'type', 'c1', 'c2', 'url', 'sat', 'bri', 'con', 'hue', 'tex', 'size'].forEach(attr => {
                paper.removeAttribute(`data-theme-${attr}`);
            });
            const existingTheme = paper.querySelector('[data-is-theme="true"]');
            if (existingTheme) existingTheme.remove();
            if (typeof window.resetThemeStudioUI === 'function') {
                window.resetThemeStudioUI();
            }
        }
    }
    if (typeof window.setPageFormatIcon === 'function') {
        let w = parseFloat(pageData.width) || 794;
        let h = parseFloat(pageData.height || '1123') || 1123;
        
        let fmt = pageData.format || (typeof state !== 'undefined' && state.format);
        if (!fmt || fmt === 'Custom') {
            if (window.UnitConversionService && window.UnitConversionService.detectFormat) {
                fmt = window.UnitConversionService.detectFormat(w, h, pageDpi);
            } else {
                let shortEdge = Math.min(w, h);
                let longEdge = Math.max(w, h);
                
                if (Math.abs(w - h) <= 10) fmt = 'Square';
                else if (shortEdge >= 1100) fmt = 'A3';
                else if (shortEdge >= 1000) fmt = 'Tabloid';
                else if (shortEdge >= 810 && longEdge > 1100) fmt = 'Legal';
                else if (shortEdge > 800) fmt = 'Letter';
                else if (shortEdge < 400 && longEdge < 450) fmt = 'BusinessCard';
                else if (shortEdge < 600) fmt = 'A5';
                else fmt = 'A4';
            }
        }
        if (typeof state !== 'undefined') state.format = fmt;
        pageData.format = fmt;
        
        window.setPageFormatIcon(fmt);
    }
    if (typeof window.updateCardSheetRibbonVisibility === 'function') {
        window.updateCardSheetRibbonVisibility();
    }
    
    if (isPaired) {
        paper.classList.add('is-spread');
    } else {
        paper.classList.remove('is-spread');
    }
    const borderEl = paper.querySelector('.page-border-container');
    if (isPaired) {
        if (borderEl) {
            borderEl.setAttribute('data-style', 'none');
            borderEl.removeAttribute('data-master-inherited');
        }
        setPageBorder('none', false);
    } else {
        const resolvedBorder = (typeof window.resolveEffectivePageBorderStyle === 'function')
            ? window.resolveEffectivePageBorderStyle(pageData, resolvedPageIdx, state.pages)
            : { style: pageData.borderStyle || 'none', isMasterInherited: false };
        if (borderEl) {
            borderEl.setAttribute('data-style', resolvedBorder.style);
        }
        setPageBorder(resolvedBorder.style, false);
        if (borderEl) {
            if (resolvedBorder.isMasterInherited) {
                borderEl.setAttribute('data-master-inherited', 'true');
            } else {
                borderEl.removeAttribute('data-master-inherited');
            }
        }
    }

    const structural = paper.querySelectorAll('.margin-guides, .page-border-container, .page-header, .page-footer');
    paper.innerHTML = '';
    structural.forEach(el => paper.appendChild(el));

    if (isPaired) {
        const appendSpreadHalfBackdropLayer = (pg, idx, side, offsetX, halfW, halfH) => {
            const halfLayer = document.createElement('div');
            halfLayer.className = `spread-half-layer spread-half-${side} ${idx === resolvedPageIdx ? 'active-spread-half-outline' : ''}`;
            halfLayer.setAttribute('data-spread-chrome', 'true');
            halfLayer.setAttribute('data-page-index', String(idx));
            const bgColor = pg.ignoreBackground ? '#ffffff' : (pg.background || '#ffffff');
            halfLayer.style.cssText = `position:absolute; left:${offsetX}px; top:0px; width:${halfW}px; height:${halfH}px; background:${bgColor}; pointer-events:none; z-index:0; overflow:hidden; box-sizing:border-box;`;

            if (!pg.ignoreBackground && pg.themeSettings && pg.themeSettings.saved) {
                const ts = pg.themeSettings;
                const themeContainer = document.createElement('div');
                themeContainer.className = 'op-theme-container';
                themeContainer.setAttribute('data-spread-chrome', 'true');
                themeContainer.style.cssText = 'position:absolute; inset:0; width:100%; height:100%; pointer-events:none; z-index:0;';
                const bgDiv = document.createElement('div');
                bgDiv.className = 'op-theme-bg';
                bgDiv.style.cssText = 'position:absolute; inset:0; width:100%; height:100%;';
                if (ts.type === 'gradient' && ts.c1 && ts.c2) {
                    bgDiv.style.background = `linear-gradient(135deg, ${ts.c1}, ${ts.c2})`;
                } else if (ts.c1) {
                    bgDiv.style.backgroundColor = ts.c1;
                }
                themeContainer.appendChild(bgDiv);
                if (ts.type === 'texture' && ts.url) {
                    const texDiv = document.createElement('div');
                    texDiv.className = 'op-theme-tex';
                    texDiv.style.cssText = `position:absolute; inset:0; width:100%; height:100%; background-repeat:repeat; opacity:${(parseFloat(ts.tex) || 100) / 100};`;
                    texDiv.style.backgroundImage = `url('${ts.url}')`;
                    themeContainer.appendChild(texDiv);
                }
                const sat = ts.sat !== undefined ? ts.sat : 100;
                const bri = ts.bri !== undefined ? ts.bri : 100;
                const con = ts.con !== undefined ? ts.con : 100;
                const hue = ts.hue !== undefined ? ts.hue : 0;
                themeContainer.style.filter = `saturate(${sat}%) brightness(${bri}%) contrast(${con}%) hue-rotate(${hue}deg)`;
                halfLayer.appendChild(themeContainer);
            }

            if (typeof window.resolveEffectivePageBorderStyle === 'function' && typeof window.createSingleRegionBorderNode === 'function') {
                const resBorder = window.resolveEffectivePageBorderStyle(pg, idx, state.pages);
                if (resBorder && resBorder.style && resBorder.style !== 'none') {
                    const bNode = window.createSingleRegionBorderNode(resBorder.style, halfW, halfH, 0);
                    if (bNode) {
                        bNode.setAttribute('data-spread-chrome', 'true');
                        bNode.style.zIndex = '1';
                        halfLayer.appendChild(bNode);
                    }
                }
            }
            if (pg.borderWrapperHtml) {
                halfLayer.insertAdjacentHTML('beforeend', pg.borderWrapperHtml);
            }
            paper.appendChild(halfLayer);
        };
        appendSpreadHalfBackdropLayer(leftPage, leftIdx, 'left', 0, leftW, leftH);
        appendSpreadHalfBackdropLayer(rightPage, rightIdx, 'right', leftW, rightW, rightH);
    } else if (pageData.borderWrapperHtml) {
        paper.insertAdjacentHTML('beforeend', pageData.borderWrapperHtml);
    }

    if (window.MasterHeaderFooterEngine && typeof window.MasterHeaderFooterEngine.renderHeaderFooterOnPaper === 'function') {
        window.MasterHeaderFooterEngine.renderHeaderFooterOnPaper(paper, pageData, resolvedPageIdx);
    } else {
        let renderHeader = pageData.header;
        let renderFooter = pageData.footer;
        let isHeaderEditable = true;
        if (state.hasMasterPage && state.currentPageIndex !== 0 && state.pages[0] && !pageData.ignoreMasterPage) {
            renderHeader = state.pages[0].header;
            renderFooter = state.pages[0].footer;
            isHeaderEditable = false;
        }
        const headerEl = paper.querySelector('.page-header');
        const footerEl = paper.querySelector('.page-footer');
        if (headerEl) {
            headerEl.innerHTML = renderHeader || '';
            headerEl.setAttribute('contenteditable', isHeaderEditable ? 'true' : 'false');
        }
        if (footerEl) {
            footerEl.innerHTML = renderFooter || '';
            footerEl.setAttribute('contenteditable', isHeaderEditable ? 'true' : 'false');
        }
    }

    const marginGuides = paper.querySelector('.margin-guides');
    if (marginGuides) {
        if (!state.margins) {
            const isEnvelope = ['DL', 'C6', 'C5', 'C4', 'US10'].includes(pageData && pageData.format) || (typeof state !== 'undefined' && ['DL', 'C6', 'C5', 'C4', 'US10'].includes(state.format));
            const isCard = (pageData && (pageData.format === 'BusinessCard' || (parseFloat(pageData.width) <= 360 && parseFloat(pageData.height) <= 260))) || (typeof state !== 'undefined' && state.format === 'BusinessCard');
            const defaultMarginInches = isCard ? 0.125 : (isEnvelope ? 0.25 : 0.5);
            state.margins = {
                top: Math.round(defaultMarginInches * pageDpi),
                right: Math.round(defaultMarginInches * pageDpi),
                bottom: Math.round(defaultMarginInches * pageDpi),
                left: Math.round(defaultMarginInches * pageDpi)
            };
            state.marginsDpi = pageDpi;
        } else if (state.marginsDpi && state.marginsDpi !== pageDpi && state.marginsDpi > 0) {
            const ratio = pageDpi / state.marginsDpi;
            state.margins = {
                top: Math.round(state.margins.top * ratio),
                right: Math.round(state.margins.right * ratio),
                bottom: Math.round(state.margins.bottom * ratio),
                left: Math.round(state.margins.left * ratio)
            };
            state.marginsDpi = pageDpi;
        } else if (!state.marginsDpi) {
            state.marginsDpi = pageDpi;
        }

        const m = state.margins;
        marginGuides.style.inset = 'auto';
        marginGuides.style.top = m.top + 'px';
        marginGuides.style.right = m.right + 'px';
        marginGuides.style.bottom = m.bottom + 'px';
        marginGuides.style.left = m.left + 'px';
    }
    if (window.MasterHeaderFooterEngine && typeof window.MasterHeaderFooterEngine.syncHeaderFooterGeometry === 'function') {
        window.MasterHeaderFooterEngine.syncHeaderFooterGeometry(paper);
    }

    let elementsToRender = [];
    if (isPaired) {
        if (state.hasMasterPage && state.pages[0] && Array.isArray(state.pages[0].elements)) {
            if (!leftPage.ignoreMasterPage) {
                elementsToRender = elementsToRender.concat(
                    state.pages[0].elements.map(e => Object.assign({}, e, { _isMaster: true, _spreadOffsetX: 0 }))
                );
            }
            if (!rightPage.ignoreMasterPage) {
                elementsToRender = elementsToRender.concat(
                    state.pages[0].elements.map(e => Object.assign({}, e, { _isMaster: true, _spreadOffsetX: leftW }))
                );
            }
        }
        elementsToRender = elementsToRender.concat(
            (leftPage.elements || []).map(e => Object.assign({}, e, { _isMaster: false, _spreadPageIndex: leftIdx, _spreadOffsetX: 0 }))
        );
        elementsToRender = elementsToRender.concat(
            (rightPage.elements || []).map(e => Object.assign({}, e, { _isMaster: false, _spreadPageIndex: rightIdx, _spreadOffsetX: leftW }))
        );
    } else {
        if (state.hasMasterPage && resolvedPageIdx !== 0 && state.pages[0] && !pageData.ignoreMasterPage) {
            elementsToRender = state.pages[0].elements.map(e => Object.assign({}, e, { _isMaster: true, _spreadOffsetX: 0 }));
        }
        elementsToRender = elementsToRender.concat(
            (pageData.elements || []).map(e => Object.assign({}, e, { _isMaster: false, _spreadOffsetX: 0 }))
        );
    }

    // Filter out legacy orphaned theme containers or empty ghost boxes
    elementsToRender = elementsToRender.filter(data => {
        const isTheme = data.type === 'box' && data.innerHTML && data.innerHTML.includes('op-theme-container');
        const isLinkedFlow = !!(data.filterAttributes && (data.filterAttributes['data-next-box'] || data.filterAttributes['data-prev-box']));
        const isGhost = data.type === 'box' && !isLinkedFlow && (!data.innerHTML || data.innerHTML.trim() === '') && !data.bg && !data.bgImage && !data.imgSrc && !data.clipPath;
        return !isTheme && !isGhost;
    });

    if (typeof window.beginPageLayerRender === 'function') window.beginPageLayerRender();
    try {
    elementsToRender.forEach(data => {
        const el = document.createElement('div');
        el.className = 'pub-element';
        if (data.id) el.id = data.id;
        else el.id = 'pub-el-' + Math.random().toString(36).substr(2, 9);
        if (data.id === 'native-border-art-border') {
            const existingBorder = paper.querySelector('#native-border-art-border');
            if (existingBorder) existingBorder.remove();
        }
        if (data.id === 'native-border-art-border' || data.id === 'native-blueprint-border' || data.isBorder || (data.filterAttributes && data.filterAttributes['data-is-border'] === 'true')) {
            el.setAttribute('data-is-border', 'true');
            el.style.pointerEvents = 'none';
        }
        if (data._isMaster) {
            el.classList.add('master-page-element');
            el.style.pointerEvents = 'none';
        }
        if (data.innerHTML && data.innerHTML.includes('spread-fold-line')) {
            el.classList.add('ignore-selection');
            el.style.pointerEvents = 'none';
        }
        if (typeof data._spreadPageIndex === 'number') {
            el.setAttribute('data-spread-page-index', String(data._spreadPageIndex));
        }
        const renderLeft = (data._spreadOffsetX)
            ? (((parseFloat(data.left) || 0) + data._spreadOffsetX) + 'px')
            : data.left;
        el.style.left = renderLeft;
        el.style.top = data.top;
        el.style.width = data.width;
        el.style.height = data.height;
        el.style.transform = data.transform || 'none';
        el.style.zIndex = (data.zIndex !== undefined && data.zIndex !== null && data.zIndex !== '') ? data.zIndex : 10;
        if (data.overflow) el.style.overflow = data.overflow;
        if (data.type) el.setAttribute('data-type', data.type);
        if (data.textboxStyle) el.setAttribute('data-textbox-style', data.textboxStyle);
        if (data.chartConfig) {
            el.setAttribute('data-chart-config', typeof data.chartConfig === 'string' ? data.chartConfig : JSON.stringify(data.chartConfig));
        }
        if (data.arrowStyle) el.setAttribute('data-arrow-style', data.arrowStyle);
        if (data.arrowHead) {
            el.setAttribute('data-arrow-head', data.arrowHead);
            el.setAttribute('data-arrow-head-px', data.arrowHead);
            el.setAttribute('data-arrow-head-length', data.arrowHead);
        }
        if (data.arrowStrokeWidth) el.setAttribute('data-arrow-stroke-width', data.arrowStrokeWidth);
        
        // Restore all filter and configuration attributes onto el
        if (data.filterAttributes) {
            for (const [attrName, attrVal] of Object.entries(data.filterAttributes)) {
                el.setAttribute(attrName, attrVal);
            }
        }

        // Restore scale attributes
        const sX = data.scaleX || "1";
        const sY = data.scaleY || "1";
        el.setAttribute('data-scaleX', sX);
        el.setAttribute('data-scaleY', sY);
        if (data.shrinkOverflow) el.setAttribute('data-shrink-overflow', 'true');
        if (data.isLocked || el.getAttribute('data-locked') === 'true') {
            el.setAttribute('data-locked', 'true');
            el.classList.add('is-locked');
            el.style.cursor = 'default';
        }

        let inner = '';
        let finalFilter = '';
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
            if (finalFilter.includes('drop-shadow')) {
                el.style.overflow = 'visible';
            }

            let imgFilter = finalFilter;
            // Drop-shadow belongs on the .element-content wrapper so that when the image has rounded corners
            // or clip-path, the drop-shadow is rendered based on the image's alpha channel and is not clipped by img's own clip-path.
            if (imgFilter.includes('drop-shadow')) {
                imgFilter = imgFilter.replace(/drop-shadow\((?:[^)(]+|\([^)(]*\))*\)/g, '').trim();
                if (!imgFilter) imgFilter = 'none';
            }

            let styleStr = `width:${s.width||'100%'}; height:${s.height||'100%'}; top:${s.top||0}; left:${s.left||0}; position:${s.position||'absolute'}; filter:${imgFilter}; max-width:${s.maxWidth||'none'}; max-height:${s.maxHeight||'none'}; object-fit:${s.objectFit||data.objectFit||'fill'};`;
            
            // Restore opacity: prioritize s.opacity, fallback to data-filter-transparency
            if (s.opacity !== undefined && s.opacity !== '' && s.opacity !== null) {
                styleStr += ` opacity:${s.opacity};`;
            } else if (data.imgOpacity !== undefined && data.imgOpacity !== '' && data.imgOpacity !== null) {
                styleStr += ` opacity:${data.imgOpacity};`;
            } else if (data.filterAttributes && data.filterAttributes['data-filter-transparency']) {
                const tVal = parseFloat(data.filterAttributes['data-filter-transparency']) || 0;
                styleStr += ` opacity:${1 - (tVal / 100)};`;
            }

            if (s.transform) {
                styleStr += ` transform:${s.transform};`;
            }
            if (s.border && s.border !== 'none') {
                styleStr += ` border:${s.border}; box-sizing:${s.boxSizing || 'border-box'}; -webkit-print-color-adjust:exact; print-color-adjust:exact;`;
            } else if (s.boxSizing) {
                styleStr += ` box-sizing:${s.boxSizing};`;
            }
            if (s.boxShadow && s.boxShadow !== 'none') {
                styleStr += ` box-shadow:${s.boxShadow};`;
            }
            const effectiveClipPath = s.clipPath || data.clipPath;
            if (effectiveClipPath && effectiveClipPath !== 'none') {
                styleStr += ` clip-path:${effectiveClipPath}; -webkit-clip-path:${effectiveClipPath};`;
            }
            const effectiveBorderRadius = s.borderRadius || data.borderRadius || (data.filterAttributes && data.filterAttributes['data-rounded-corners']);
            let roundedAttr = '';
            if (effectiveBorderRadius && effectiveBorderRadius !== 'none') {
                styleStr += ` border-radius:${effectiveBorderRadius};`;
                el.setAttribute('data-rounded-corners', effectiveBorderRadius);
                el.style.borderRadius = effectiveBorderRadius;
                roundedAttr = ` data-rounded-corners="${effectiveBorderRadius}"`;
            }
            const altAttr = data.altText ? ` alt="${data.altText.replace(/"/g, '&quot;')}"` : ' alt=""';
            inner = `<img src="${data.imgSrc}" style="${styleStr}"${altAttr}${roundedAttr}>`;
        } else if (data.clipPath && !data.innerHTML) {
            inner = `<div style="width:100%; height:100%; background:${data.bg}; clip-path:${data.clipPath}"></div>`;
        } else {
            inner = data.innerHTML || '';
        }
        
        // Disable browser native spellcheck on load so only in-app proofing renders
        inner = inner.replace(/spellcheck="true"/g, 'spellcheck="false"');
        inner = inner.replace(/contenteditable="true"(?!\s+spellcheck)/g, 'contenteditable="true" spellcheck="false"');
        
        let css = data.contentCssText || `transform: scale(${sX}, ${sY});`;
        if (data.imgSrc && finalFilter && finalFilter.includes('drop-shadow') && !css.includes('drop-shadow')) {
            const dsMatches = finalFilter.match(/drop-shadow\((?:[^)(]+|\([^)(]*\))*\)/g);
            if (dsMatches) {
                const dsStr = dsMatches.join(' ');
                if (css.includes('filter:')) {
                    css = css.replace(/filter:\s*([^;]+)/, `filter: $1 ${dsStr}`);
                } else {
                    css += ` filter: ${dsStr};`;
                }
            }
        }
        let d3d = '';
        if (data.rx3d) d3d += ` data-3d-rx="${data.rx3d}"`;
        if (data.ry3d) d3d += ` data-3d-ry="${data.ry3d}"`;
        if (data.rz3d) d3d += ` data-3d-rz="${data.rz3d}"`;
        if (data.p3d) d3d += ` data-3d-p="${data.p3d}"`;

        const safeCss = String(css || '').replace(/"/g, '&quot;');
        el.innerHTML = `
            <div class="element-content" style="${safeCss}"${d3d}>${inner}</div>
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

        const hydratedSelectedCells = el.querySelectorAll('.op-selected-cell');
        if (hydratedSelectedCells.length > 0) {
            hydratedSelectedCells.forEach(c => c.classList.remove('op-selected-cell'));
        }
        const hydratedInnerTable = el.querySelector('table');
        if (hydratedInnerTable) {
            if (hydratedInnerTable.getAttribute('data-borderless-table') === 'true' && el.getAttribute('data-borderless-table') !== 'true') {
                el.setAttribute('data-borderless-table', 'true');
            } else if (el.getAttribute('data-borderless-table') === 'true' && hydratedInnerTable.getAttribute('data-borderless-table') !== 'true') {
                hydratedInnerTable.setAttribute('data-borderless-table', 'true');
            }
        }

        if (data.imgSrc) {
            const effectiveRadius = (data.imgStyle && data.imgStyle.borderRadius) || data.borderRadius || (data.filterAttributes && data.filterAttributes['data-rounded-corners']);
            const effectiveClip = (data.imgStyle && data.imgStyle.clipPath) || data.clipPath;
            const cEl = el.querySelector('.element-content');
            if (effectiveRadius && effectiveRadius !== 'none') {
                el.style.borderRadius = effectiveRadius;
                if (cEl) {
                    cEl.style.borderRadius = effectiveRadius;
                    cEl.style.clipPath = '';
                    cEl.style.webkitClipPath = '';
                    cEl.style.overflow = 'visible';
                }
                el.style.overflow = 'visible';
            } else if (effectiveClip && effectiveClip !== 'none') {
                if (cEl) {
                    const hasShadow = (data.contentCssText && data.contentCssText.includes('drop-shadow')) || (data.filter && data.filter.includes('drop-shadow')) || (data.imgStyle && data.imgStyle.filter && data.imgStyle.filter.includes('drop-shadow'));
                    if (hasShadow) {
                        cEl.style.clipPath = '';
                        cEl.style.webkitClipPath = '';
                        cEl.style.overflow = 'visible';
                        el.style.overflow = 'visible';
                    } else {
                        cEl.style.clipPath = effectiveClip;
                        cEl.style.webkitClipPath = effectiveClip;
                        cEl.style.overflow = 'hidden';
                    }
                }
            }
        }

        if ((data.contentCssText && data.contentCssText.includes('drop-shadow')) || (data.filter && data.filter.includes('drop-shadow')) || (data.imgStyle && data.imgStyle.filter && data.imgStyle.filter.includes('drop-shadow'))) {
            el.style.overflow = 'visible';
            const cEl = el.querySelector('.element-content');
            if (cEl) {
                cEl.style.overflow = 'visible';
                const childImg = el.querySelector('img');
                if (childImg) {
                    cEl.style.clipPath = '';
                    cEl.style.webkitClipPath = '';
                }
            }
        }

        const isLinkedFlowEl = !!(
            el.getAttribute('data-odg-linked-chain') === 'true' ||
            el.getAttribute('data-next-box') ||
            el.getAttribute('data-prev-box')
        );
        if (data.cropMode) el.classList.add('cropping');
        if (data.shrinkOverflow && !isLinkedFlowEl) applyShrinkOverflow(el);
        if (data.growFit && !isLinkedFlowEl) applyGrowFit(el);
        if (data.type === 'emoji') applyEmojiStretch(el.querySelector('.element-content'));
        if (data.type === 'smart-arrow' && typeof window.refreshSmartArrow === 'function') window.refreshSmartArrow(el);
        if (el.hasAttribute('data-shape-id') && typeof window.refreshAutoShape === 'function') window.refreshAutoShape(el);
        if (data.pictureFrame || (data.filterAttributes && data.filterAttributes['data-picture-frame'])) {
            const pfVal = data.pictureFrame || data.filterAttributes['data-picture-frame'];
            el.setAttribute('data-picture-frame', pfVal);
            el.classList.add('has-picture-frame');
            if (data.frameOrigW) el.setAttribute('data-frame-orig-w', data.frameOrigW);
            if (data.frameOrigH) el.setAttribute('data-frame-orig-h', data.frameOrigH);
            if (data.frameOrigX) el.setAttribute('data-frame-orig-x', data.frameOrigX);
            if (data.frameOrigY) el.setAttribute('data-frame-orig-y', data.frameOrigY);
        }
        paper.appendChild(el);
        if (data.animSrc) {
            const restoredFrame = Number.isFinite(Number(data.animFrame)) ? Math.max(0, Math.floor(Number(data.animFrame))) : 0;
            if (el.dataset) {
                el.dataset.animSrc = data.animSrc;
                el.dataset.animFrame = String(restoredFrame);
            }
            const restoredImg = el.querySelector('.element-content img') || el.querySelector('img');
            if (restoredImg && restoredImg.dataset) {
                restoredImg.dataset.animSrc = data.animSrc;
                restoredImg.dataset.animFrame = String(restoredFrame);
            }
        }
        if ((data.animSrc || data.imgSrc || data.type === 'image') && window.OpenPubAnimFramePicker && typeof window.OpenPubAnimFramePicker.attachIfAnimated === 'function') {
            window.OpenPubAnimFramePicker.attachIfAnimated(el);
        }
        if (el.hasAttribute('data-picture-frame') && window.PictureFrameEngine) {
            window.PictureFrameEngine.refreshElement(el);
        }
        if (data.type === 'progress-bar' && window.ProgressBarEngine) {
            if (typeof window.ProgressBarEngine.initElement === 'function') window.ProgressBarEngine.initElement(el);
            else if (typeof window.ProgressBarEngine.rebindAll === 'function') window.ProgressBarEngine.rebindAll(paper);
        }
    });
    } finally {
        if (typeof window.endPageLayerRender === 'function') window.endPageLayerRender();
        else if (typeof window.normalizeCanvasLayers === 'function') window.normalizeCanvasLayers({ silent: true });
    }
    if (typeof window.initChartElements === 'function') window.initChartElements();
    if (window.ProgressBarEngine && typeof window.ProgressBarEngine.rebindAll === 'function') window.ProgressBarEngine.rebindAll(paper);
    if (window.AdvertisementEngine && typeof window.AdvertisementEngine.init === 'function') window.AdvertisementEngine.init();
    if (typeof window.ensureTemplateElementsEditable === 'function') window.ensureTemplateElementsEditable(paper);
    if (typeof window.initTextFlowLinks === 'function') window.initTextFlowLinks(paper);
    if (window.AutoShapes && typeof window.AutoShapes.updateConnectedConnectors === 'function') {
        window.AutoShapes.updateConnectedConnectors(null);
    }
    if (window.OpenPubImporter && typeof window.OpenPubImporter.refreshPageTextWrap === 'function') {
        window.OpenPubImporter.refreshPageTextWrap(paper);
    }
    if (window.TextWrapEngine && typeof window.TextWrapEngine.syncUI === 'function') {
        window.TextWrapEngine.syncUI(state.selectedEl);
    }
    if (paper && paper.querySelector && paper.querySelector('.pub-element[data-needs-initial-flow="true"]')) {
        const triggerInitialLinkedFlow = () => {
            if (typeof window.runInitialOdgLinkedFlow === 'function') {
                window.runInitialOdgLinkedFlow(paper, pageData);
            }
        };
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(triggerInitialLinkedFlow);
        } else if (typeof setTimeout === 'function') {
            setTimeout(triggerInitialLinkedFlow, 0);
        } else {
            triggerInitialLinkedFlow();
        }
        if (typeof document !== 'undefined' && document.fonts && document.fonts.ready && document.fonts.status !== 'loaded' && typeof document.fonts.ready.then === 'function') {
            const chainHeadIds = Array.from(paper.querySelectorAll('.pub-element[data-needs-initial-flow="true"]'))
                .map(el => el && el.id)
                .filter(Boolean);
            document.fonts.ready.then(() => {
                if (typeof paper.contains !== 'function' || typeof window.flowTextBoxes !== 'function') return;
                let reflowed = false;
                chainHeadIds.forEach(hid => {
                    const hEl = Array.from(paper.querySelectorAll('.pub-element')).find(n => n.id === hid);
                    if (hEl && paper.contains(hEl)) {
                        window.flowTextBoxes(hEl);
                        reflowed = true;
                    }
                });
                if (reflowed && typeof window.commitInitialOdgFlowState === 'function') {
                    window.commitInitialOdgFlowState(paper, pageData);
                }
            }).catch(() => {});
        }
    }
    
    toggleHeaderFooter(state.headersVisible, true);
    if (window.MasterHeaderFooterEngine && typeof window.MasterHeaderFooterEngine.updateAllPageNumbers === 'function') {
        window.MasterHeaderFooterEngine.updateAllPageNumbers();
    } else {
        document.getElementById('page-count-status').innerText = `Page ${state.currentPageIndex + 1} of ${state.pages.length}`;
        updatePageNumbers();
    }
    if (typeof window.updateDpiDisplay === 'function') window.updateDpiDisplay(pageDpi);
    updateSidebar();
    scheduleEmojiMigrate();
    if (typeof state !== 'undefined' && state.viewMode === 'multipage' && typeof updateMultiPageView === 'function') {
        updateMultiPageView(state.zoom);
    }
    if (typeof window.syncRulers === 'function') window.syncRulers();
    if (typeof window.syncMarginGuideOverlay === 'function') window.syncMarginGuideOverlay();
    if (typeof window.syncHandleScaling === 'function') window.syncHandleScaling(state.zoom);
    if (typeof window.upgradeAllCanvasWordArt === 'function') window.upgradeAllCanvasWordArt(paper);
    if (typeof window.updateIgnoreThemeButtonUI === 'function') window.updateIgnoreThemeButtonUI();
    if (!isPaired && pageData.themeSettings && pageData.themeSettings.saved && !pageData.ignoreBackground) {
        if (typeof window.restoreThemeFromSave === 'function') {
            window.restoreThemeFromSave();
        }
    }
    if (typeof window.WatermarkEngine !== 'undefined' && typeof window.WatermarkEngine.renderWatermarkOnCanvas === 'function') {
        window.WatermarkEngine.renderWatermarkOnCanvas();
    }
    if (typeof window.SpellCheckEngine !== 'undefined') window.SpellCheckEngine.trigger(100);
    if (typeof window.clearWrapperPourArtifacts === 'function') {
        window.clearWrapperPourArtifacts(paper);
    } else if (paper && paper.classList) {
        paper.classList.remove('paper-pouring');
    }
    if (window.VariableFontsEngine && typeof window.VariableFontsEngine.ensureDocumentFontsLoaded === 'function') {
        const fontPages = isPaired ? [leftPage, rightPage] : [pageData];
        Promise.resolve(window.VariableFontsEngine.ensureDocumentFontsLoaded(fontPages))
            .then((loadedAny) => {
                if (!loadedAny) return;
                if (typeof window.forceRepaint === 'function') window.forceRepaint();
                if (typeof window.initTextFlowLinks === 'function') window.initTextFlowLinks(paper);
    if (window.AutoShapes && typeof window.AutoShapes.updateConnectedConnectors === 'function') {
        window.AutoShapes.updateConnectedConnectors(null);
    }
                if (typeof window.upgradeAllCanvasWordArt === 'function') window.upgradeAllCanvasWordArt(paper);
                if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
                if (window.VariableFontsEngine && typeof window.VariableFontsEngine.syncRibbonUI === 'function') {
                    window.VariableFontsEngine.syncRibbonUI();
                }
            })
            .catch(() => {});
    }
}

window.commitInitialOdgFlowState = function(targetPaper, targetPageData) {
    if (!targetPaper) return;
    const currIdx = (typeof state !== 'undefined' && typeof state.currentPageIndex === 'number') ? state.currentPageIndex : 0;
    const activePageObj = (typeof state !== 'undefined' && Array.isArray(state.pages) && state.pages[currIdx])
        ? state.pages[currIdx]
        : targetPageData;

    if (typeof serializeCurrentPage === 'function' && typeof state !== 'undefined' && Array.isArray(state.pages) && state.pages[currIdx]) {
        try {
            state.pages[currIdx] = serializeCurrentPage();
        } catch (e) {}
    } else if (activePageObj && Array.isArray(activePageObj.elements)) {
        const domEls = Array.from(targetPaper.querySelectorAll('.pub-element'));
        domEls.forEach(domEl => {
            if (!domEl.id) return;
            const match = activePageObj.elements.find(item => item && item.id === domEl.id);
            if (!match) return;
            const ec = domEl.querySelector('.element-content');
            if (ec) {
                match.innerHTML = ec.innerHTML;
                match.contentCssText = ec.style ? ec.style.cssText : match.contentCssText;
            }
            if (match.filterAttributes) delete match.filterAttributes['data-needs-initial-flow'];
        });
    }

    if (typeof updateSidebar === 'function') {
        try { updateSidebar(); } catch (e) {}
    }
    if (typeof window.updateThumbnails === 'function') {
        try { window.updateThumbnails(); } catch (e) {}
    }
};

window.runInitialOdgLinkedFlow = function(targetPaper, targetPageData) {
    if (!targetPaper || typeof window === 'undefined') return false;
    const heads = Array.from(targetPaper.querySelectorAll('.pub-element[data-needs-initial-flow="true"]'));
    if (heads.length === 0) return false;
    const currIdx = (typeof state !== 'undefined' && typeof state.currentPageIndex === 'number') ? state.currentPageIndex : 0;
    const activePageObj = (typeof state !== 'undefined' && Array.isArray(state.pages) && state.pages[currIdx])
        ? state.pages[currIdx]
        : targetPageData;

    heads.forEach(headEl => {
        if (typeof targetPaper.contains === 'function' && !targetPaper.contains(headEl)) return;
        headEl.removeAttribute('data-needs-initial-flow');
        if (activePageObj && Array.isArray(activePageObj.elements) && headEl.id) {
            const match = activePageObj.elements.find(item => item && item.id === headEl.id);
            if (match && match.filterAttributes) {
                delete match.filterAttributes['data-needs-initial-flow'];
            }
        }
        if (typeof window.flowTextBoxes === 'function') {
            try { window.flowTextBoxes(headEl); } catch (e) {}
        }
    });

    window.commitInitialOdgFlowState(targetPaper, targetPageData);
    return true;
};

// --- HISTORY MANAGEMENT ---


// --- PAGE MANAGEMENT ---
function addNewPage() {
    if(state.pages.length > 0) {
        state.pages[state.currentPageIndex] = serializeCurrentPage();
    }

    let defaultW = '794px';
    let defaultH = '1123px';
    let resolvedFormat = null;

    // Inherit from current page if one exists
    if (state.pages.length > 0) {
        defaultW = state.pages[state.currentPageIndex].width || defaultW;
        defaultH = state.pages[state.currentPageIndex].height || defaultH;
    } else {
        // First page: honor the saved Default Paper Size preference (File -> Options), falling back to regional detection
        const ucsSvc = window.UnitConversionService;
        const curDpi = state.dpi || 96;
        resolvedFormat = (ucsSvc && typeof ucsSvc.getDefaultPaperSize === 'function') ? ucsSvc.getDefaultPaperSize() : 'A4';

        const standardSizes96 = {
            'A4': { w: '794px', h: '1123px' },
            'Letter': { w: '816px', h: '1056px' },
            'A2': { w: '1587px', h: '2245px' },
            'A3': { w: '1123px', h: '1587px' },
            'A5': { w: '559px', h: '794px' },
            'Legal': { w: '816px', h: '1344px' },
            'Tabloid': { w: '1056px', h: '1632px' },
            'DL': { w: '831px', h: '416px' },
            'C6': { w: '612px', h: '431px' },
            'C5': { w: '866px', h: '612px' },
            'C4': { w: '866px', h: '1225px' },
            'US10': { w: '912px', h: '396px' },
            'BusinessCard': { w: '336px', h: '192px' },
            'Square': { w: '794px', h: '794px' }
        };
        if (curDpi === 96 && standardSizes96[resolvedFormat]) {
            defaultW = standardSizes96[resolvedFormat].w;
            defaultH = standardSizes96[resolvedFormat].h;
        } else if (ucsSvc && typeof ucsSvc.getPresetDimensions === 'function') {
            const prefDims = ucsSvc.getPresetDimensions(resolvedFormat, 'px', curDpi);
            defaultW = prefDims.widthPx + 'px';
            defaultH = prefDims.heightPx + 'px';
        }

        // If the paper element was already explicitly sized (e.g. by Dashboard setPageSize), respect that over defaults
        const paperElem = document.getElementById('paper');
        let hasExplicitPaperSize = false;
        if (paperElem && paperElem.style.width && paperElem.style.height) {
            hasExplicitPaperSize = true;
            defaultW = paperElem.style.width;
            defaultH = paperElem.style.height;
            if (typeof window.isPaperPairedSpread === 'function' && window.isPaperPairedSpread(paperElem)) {
                const splitX = parseFloat(paperElem.dataset.spreadSplitX);
                defaultW = (splitX > 0 ? splitX : (parseInt(defaultW, 10) / 2)) + 'px';
            }
            resolvedFormat = state.format
                || ((ucsSvc && typeof ucsSvc.detectFormat === 'function') ? ucsSvc.detectFormat(parseFloat(defaultW), parseFloat(defaultH), curDpi) : null)
                || 'A4';
        }

        if (!hasExplicitPaperSize) {
            state.format = resolvedFormat;
            const isEnvelopePreset = ['DL', 'C6', 'C5', 'C4', 'US10'].includes(resolvedFormat);
            const defaultMarginInches = (resolvedFormat === 'BusinessCard') ? 0.125 : (isEnvelopePreset ? 0.25 : 0.5);
            state.margins = {
                top: Math.round(defaultMarginInches * curDpi),
                right: Math.round(defaultMarginInches * curDpi),
                bottom: Math.round(defaultMarginInches * curDpi),
                left: Math.round(defaultMarginInches * curDpi)
            };
            state.marginsDpi = curDpi;
            if (typeof window.setPageFormatIcon === 'function') window.setPageFormatIcon(resolvedFormat);
        }
    }

    let pageW = defaultW;
    let initialElements = [];

    const prevPaperW = parseFloat(paper.style.width) || 0;
    const isLand = parseFloat(pageW) >= parseFloat(defaultH);
    const newPage = {
        id: Date.now(),
        orientation: isLand ? 'landscape' : 'portrait',
        width: pageW, height: defaultH,
        dpi: (state.pages.length > 0 && state.pages[state.currentPageIndex] && state.pages[state.currentPageIndex].dpi) ? state.pages[state.currentPageIndex].dpi : (state.dpi || 96),
        format: (state.pages.length > 0 && state.pages[state.currentPageIndex] && state.pages[state.currentPageIndex].format) ? state.pages[state.currentPageIndex].format : (resolvedFormat || state.format || 'A4'),
        background: '#ffffff',
        header: '', 
        footer: '',
        borderStyle: 'none',
        elements: initialElements
    };
    
    state.pages.push(newPage);
    state.currentPageIndex = state.pages.length - 1;
    renderPage(newPage);
    updateSidebar();
    const nextPaperW = parseFloat(paper.style.width) || 0;
    if (Math.abs(nextPaperW - prevPaperW) > 10 && typeof window.returnToPage === 'function') {
        window.returnToPage(true);
    }
    
    setTimeout(() => {
        updateThumbnails();
        pushHistory(); 
    }, 50);
}

window.getBookletPadCount = function() {
    const pages = (typeof state !== 'undefined' && state && Array.isArray(state.pages)) ? state.pages : [];
    const hasMaster = !!(typeof state !== 'undefined' && state && state.hasMasterPage);
    const docPages = (hasMaster && pages.length > 0) ? Math.max(0, pages.length - 1) : pages.length;
    if (docPages === 0) return 4;
    return (4 - (docPages % 4)) % 4;
};

window.addMultiplePages = function(count) {
    const n = Math.max(1, Math.min(40, parseInt(count, 10) || 1));
    if (n === 1) {
        addNewPage();
        return;
    }

    if (state.pages.length > 0 && typeof serializeCurrentPage === 'function') {
        state.pages[state.currentPageIndex] = serializeCurrentPage();
    }

    let defaultW = '794px';
    let defaultH = '1123px';
    let inheritPage = null;

    if (state.pages.length > 0) {
        const activePage = state.pages[state.currentPageIndex];
        if (state.hasMasterPage && state.currentPageIndex === 0 && state.pages.length > 1) {
            inheritPage = state.pages[state.pages.length - 1];
        } else {
            inheritPage = activePage || state.pages[state.pages.length - 1];
        }
        if (inheritPage) {
            defaultW = inheritPage.width || defaultW;
            defaultH = inheritPage.height || defaultH;
        }
    } else {
        const paperElem = document.getElementById('paper');
        if (paperElem && paperElem.style.width && paperElem.style.height) {
            defaultW = paperElem.style.width;
            defaultH = paperElem.style.height;
            if (typeof window.isPaperPairedSpread === 'function' && window.isPaperPairedSpread(paperElem)) {
                const splitX = parseFloat(paperElem.dataset.spreadSplitX);
                defaultW = (splitX > 0 ? splitX : (parseInt(defaultW, 10) / 2)) + 'px';
            }
        }
    }

    const prevPaperW = (typeof paper !== 'undefined' && paper) ? (parseFloat(paper.style.width) || 0) : 0;
    const isLand = parseFloat(defaultW) >= parseFloat(defaultH);
    const inheritDpi = (inheritPage && inheritPage.dpi) ? inheritPage.dpi : (state.dpi || 96);
    const inheritFormat = (inheritPage && inheritPage.format) ? inheritPage.format : (state.format || 'A4');
    const baseId = Date.now();
    const firstNewIdx = state.pages.length;

    for (let i = 0; i < n; i++) {
        state.pages.push({
            id: baseId + i,
            orientation: isLand ? 'landscape' : 'portrait',
            width: defaultW,
            height: defaultH,
            dpi: inheritDpi,
            format: inheritFormat,
            background: '#ffffff',
            header: '',
            footer: '',
            borderStyle: 'none',
            elements: []
        });
    }

    state.currentPageIndex = firstNewIdx;
    renderPage(state.pages[firstNewIdx]);
    updateSidebar();
    const nextPaperW = (typeof paper !== 'undefined' && paper) ? (parseFloat(paper.style.width) || 0) : 0;
    if (Math.abs(nextPaperW - prevPaperW) > 10 && typeof window.returnToPage === 'function') {
        window.returnToPage(true);
    }

    setTimeout(() => {
        updateThumbnails();
        pushHistory();
    }, 50);
};

window.closeAddPageMenu = function() {
    const existing = document.getElementById('op-add-page-menu');
    if (existing && existing.parentNode) {
        existing.parentNode.removeChild(existing);
    }
    const splitBtn = document.getElementById('add-page-split-btn');
    if (splitBtn) {
        splitBtn.setAttribute('aria-expanded', 'false');
        splitBtn.classList.remove('active');
    }
    if (window._opAddPageMenuDocDown) {
        document.removeEventListener('mousedown', window._opAddPageMenuDocDown, true);
        window._opAddPageMenuDocDown = null;
    }
    if (window._opAddPageMenuKeyDown) {
        document.removeEventListener('keydown', window._opAddPageMenuKeyDown, true);
        window._opAddPageMenuKeyDown = null;
    }
};

window.toggleAddPageMenu = function(triggerBtn, evt) {
    if (evt) {
        evt.preventDefault();
        evt.stopPropagation();
    }
    const existing = document.getElementById('op-add-page-menu');
    if (existing) {
        window.closeAddPageMenu();
        return;
    }

    const tr = (key, params) => {
        if (window.OPI18n && typeof window.OPI18n.t === 'function') {
            return window.OPI18n.t(key, params);
        }
        let out = String(key || '');
        if (Array.isArray(params)) {
            params.forEach((v, idx) => {
                out = out.replace(new RegExp('\\{' + idx + '\\}', 'g'), String(v));
            });
        }
        return out;
    };

    const pages = (typeof state !== 'undefined' && state && Array.isArray(state.pages)) ? state.pages : [];
    const hasMaster = !!(typeof state !== 'undefined' && state && state.hasMasterPage);
    const docPages = (hasMaster && pages.length > 0) ? Math.max(0, pages.length - 1) : pages.length;
    const padCount = window.getBookletPadCount();
    const targetMultiple = docPages + padCount;

    const menu = document.createElement('div');
    menu.id = 'op-add-page-menu';
    menu.className = 'op-add-page-menu';
    menu.setAttribute('role', 'menu');

    const items = [
        { icon: 'fa-file-medical', label: tr('Add 1 Page'), action: () => addNewPage() },
        { icon: 'fa-columns', label: tr('Add 2 Pages (Facing Spread)'), action: () => window.addMultiplePages(2) },
        { icon: 'fa-book-open', label: tr('Add 4 Pages (Booklet Sheet)'), action: () => window.addMultiplePages(4) }
    ];

    items.forEach(item => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'op-add-page-menu-item';
        btn.setAttribute('role', 'menuitem');
        btn.innerHTML = `<i class="fas ${item.icon}" aria-hidden="true"></i><span></span>`;
        btn.querySelector('span').textContent = item.label;
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            window.closeAddPageMenu();
            item.action();
        });
        menu.appendChild(btn);
    });

    if (padCount > 0) {
        const divider = document.createElement('div');
        divider.className = 'op-add-page-menu-divider';
        menu.appendChild(divider);

        const padBtn = document.createElement('button');
        padBtn.type = 'button';
        padBtn.className = 'op-add-page-menu-item op-add-page-menu-pad';
        padBtn.setAttribute('role', 'menuitem');
        padBtn.innerHTML = `<i class="fas fa-magic" aria-hidden="true"></i><span></span>`;
        padBtn.querySelector('span').textContent = tr('Pad to {0} Pages (+{1})', [targetMultiple, padCount]);
        padBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            window.closeAddPageMenu();
            window.addMultiplePages(padCount);
        });
        menu.appendChild(padBtn);
    }

    document.body.appendChild(menu);

    const anchorEl = (triggerBtn && triggerBtn.closest && triggerBtn.closest('.page-add-split-group')) || triggerBtn;
    const rect = anchorEl ? anchorEl.getBoundingClientRect() : { left: 10, right: 200, top: window.innerHeight - 60, bottom: window.innerHeight - 20 };
    const menuRect = menu.getBoundingClientRect();
    const isRtl = document.documentElement.dir === 'rtl';

    let left = isRtl ? (rect.right - menuRect.width) : rect.left;
    left = Math.max(8, Math.min(left, window.innerWidth - menuRect.width - 8));
    let top = rect.top - menuRect.height - 6;
    if (top < 8) {
        top = Math.min(window.innerHeight - menuRect.height - 8, rect.bottom + 6);
    }

    menu.style.left = Math.round(left) + 'px';
    menu.style.top = Math.round(top) + 'px';

    if (triggerBtn) {
        triggerBtn.setAttribute('aria-expanded', 'true');
        triggerBtn.classList.add('active');
    }

    window._opAddPageMenuDocDown = (e) => {
        if (!menu.contains(e.target) && (!triggerBtn || !triggerBtn.contains(e.target))) {
            window.closeAddPageMenu();
        }
    };
    window._opAddPageMenuKeyDown = (e) => {
        if (e.key === 'Escape') {
            e.preventDefault();
            window.closeAddPageMenu();
        }
    };
    document.addEventListener('mousedown', window._opAddPageMenuDocDown, true);
    document.addEventListener('keydown', window._opAddPageMenuKeyDown, true);
};

function addMasterPage() {
    if (state.hasMasterPage) {
        switchPage(0);
        return;
    }

    if (state.pages.length > 0) {
        state.pages[state.currentPageIndex] = serializeCurrentPage();
    }

    // Ensure pre-master state is recorded in history before modifying pages
    if (typeof window.flushHistory === 'function') {
        window.flushHistory();
    }
    if (state.history.length === 0) {
        if (typeof window.originalPushHistory === 'function') window.originalPushHistory();
        else if (typeof pushHistory === 'function') pushHistory();
    }

    // Inherit page dimensions, format, dpi, and orientation from the active/existing document page
    const refPage = (state.pages && state.pages.length > 0)
        ? (state.pages[state.currentPageIndex] || state.pages[0])
        : null;

    let targetFormat = (refPage && refPage.format) || (typeof state !== 'undefined' && state.format) || null;
    let targetDpi = (refPage && refPage.dpi) || (typeof state !== 'undefined' && state.dpi) || 96;
    let targetOrientation = (refPage && refPage.orientation) || null;
    let defaultW = null;
    let defaultH = null;

    if (refPage && refPage.width && refPage.height) {
        defaultW = refPage.width;
        defaultH = refPage.height;
    } else {
        const paperElem = document.getElementById('paper');
        if (paperElem && paperElem.style.width && paperElem.style.height) {
            defaultW = paperElem.style.width;
            defaultH = paperElem.style.height;
            if (typeof window.isPaperPairedSpread === 'function' && window.isPaperPairedSpread(paperElem)) {
                const splitX = parseFloat(paperElem.dataset.spreadSplitX);
                defaultW = (splitX > 0 ? splitX : (parseInt(defaultW, 10) / 2)) + 'px';
            }
        }
    }

    const standardSizes96 = {
        'A4': { w: '794px', h: '1123px' },
        'Letter': { w: '816px', h: '1056px' },
        'A2': { w: '1587px', h: '2245px' },
        'A3': { w: '1123px', h: '1587px' },
        'A5': { w: '559px', h: '794px' },
        'Legal': { w: '816px', h: '1344px' },
        'Tabloid': { w: '1056px', h: '1632px' },
        'DL': { w: '831px', h: '416px' },
        'C6': { w: '612px', h: '431px' },
        'C5': { w: '866px', h: '612px' },
        'C4': { w: '866px', h: '1225px' },
        'US10': { w: '912px', h: '396px' },
        'BusinessCard': { w: '336px', h: '192px' },
        'Square': { w: '794px', h: '794px' }
    };

    if (!defaultW || !defaultH) {
        if (targetFormat && standardSizes96[targetFormat]) {
            defaultW = standardSizes96[targetFormat].w;
            defaultH = standardSizes96[targetFormat].h;
            if (targetOrientation === 'landscape') {
                const maxD = Math.max(parseFloat(defaultW), parseFloat(defaultH)) + 'px';
                const minD = Math.min(parseFloat(defaultW), parseFloat(defaultH)) + 'px';
                defaultW = maxD;
                defaultH = minD;
            }
        } else {
            const ucsSvc = window.UnitConversionService;
            let prefFormat = (ucsSvc && typeof ucsSvc.getDefaultPaperSize === 'function') ? ucsSvc.getDefaultPaperSize() : 'A4';
            if (!standardSizes96[prefFormat]) prefFormat = 'A4';
            targetFormat = prefFormat;
            const prefDpi = parseFloat(targetDpi) || 96;
            if (ucsSvc && typeof ucsSvc.getPresetDimensions === 'function' && Math.round(prefDpi) !== 96) {
                const prefDims = ucsSvc.getPresetDimensions(prefFormat, 'px', prefDpi);
                defaultW = prefDims.widthPx + 'px';
                defaultH = prefDims.heightPx + 'px';
            } else {
                defaultW = standardSizes96[prefFormat].w;
                defaultH = standardSizes96[prefFormat].h;
            }
        }
    }

    if (!targetOrientation) {
        targetOrientation = parseFloat(defaultW) >= parseFloat(defaultH) ? 'landscape' : 'portrait';
    }
    if (!targetFormat || targetFormat === 'Custom') {
        if (window.UnitConversionService && window.UnitConversionService.detectFormat) {
            targetFormat = window.UnitConversionService.detectFormat(parseFloat(defaultW), parseFloat(defaultH), targetDpi);
        } else {
            let w = parseFloat(defaultW);
            let h = parseFloat(defaultH);
            let shortEdge = Math.min(w, h);
            let longEdge = Math.max(w, h);
            if (Math.abs(w - h) <= 10) targetFormat = 'Square';
            else if (shortEdge >= 1100) targetFormat = 'A3';
            else if (shortEdge >= 1000) targetFormat = 'Tabloid';
            else if (shortEdge >= 810 && longEdge > 1100) targetFormat = 'Legal';
            else if (shortEdge > 800) targetFormat = 'Letter';
            else if (shortEdge < 400 && longEdge < 450) targetFormat = 'BusinessCard';
            else if (shortEdge < 600) targetFormat = 'A5';
            else targetFormat = 'A4';
        }
    }

    let pageW = defaultW;

    const isMasterLand = targetOrientation === 'landscape' || (parseFloat(pageW) >= parseFloat(defaultH));
    const newPage = {
        id: Date.now() + '-master',
        orientation: isMasterLand ? 'landscape' : 'portrait',
        width: pageW,
        height: defaultH,
        dpi: targetDpi,
        format: targetFormat,
        background: '#ffffff',
        header: '', 
        footer: '',
        borderStyle: 'none',
        elements: []
    };
    
    state.hasMasterPage = true;
    state.headersVisible = true;
    state.pages.unshift(newPage);
    state.currentPageIndex = 0;
    if (typeof state !== 'undefined') state.format = targetFormat;
    
    renderPage(newPage);
    updateSidebar();
    if (window.MasterHeaderFooterEngine && typeof window.MasterHeaderFooterEngine.syncMasterPageVisualMode === 'function') {
        window.MasterHeaderFooterEngine.syncMasterPageVisualMode(true);
    }
    
    // Immediately record Master Page state in history
    if (typeof window.originalPushHistory === 'function') {
        window.originalPushHistory();
    } else if (typeof pushHistory === 'function') {
        pushHistory();
    }
    if (typeof window.syncLastSavedHistory === 'function') window.syncLastSavedHistory();
    
    setTimeout(() => {
        updateThumbnails();
    }, 50);
}

function removeMasterPage(skipConfirm = false) {
    if (!state.hasMasterPage) return;
    const doRemove = () => {
        state.hasMasterPage = false;
        if (state.pages.length > 1) {
            state.pages.splice(0, 1);
            let nextIdx = state.currentPageIndex > 0 ? state.currentPageIndex - 1 : 0;
            if (nextIdx >= state.pages.length) nextIdx = state.pages.length - 1;
            state.currentPageIndex = nextIdx;
        } else {
            state.currentPageIndex = 0;
            if (state.pages[0] && state.pages[0].id && String(state.pages[0].id).includes('master')) {
                state.pages[0].id = Date.now();
            }
        }
        state.headersVisible = false;
        if (typeof toggleHeaderFooter === 'function') {
            toggleHeaderFooter(false, true);
        }
        renderPage(state.pages[state.currentPageIndex]);
        updateSidebar();
        if (window.MasterHeaderFooterEngine && typeof window.MasterHeaderFooterEngine.syncMasterPageVisualMode === 'function') {
            window.MasterHeaderFooterEngine.syncMasterPageVisualMode(false);
        }
        if (typeof window.originalPushHistory === 'function') window.originalPushHistory();
        else if (typeof pushHistory === 'function') pushHistory();
        if (typeof window.syncLastSavedHistory === 'function') window.syncLastSavedHistory();
        setTimeout(() => {
            if (typeof updateThumbnails === 'function') updateThumbnails();
            if (typeof generateAllThumbnails === 'function') generateAllThumbnails();
        }, 100);
    };

    if (skipConfirm) {
        doRemove();
    } else {
        if (typeof DialogSystem !== 'undefined') {
            DialogSystem.show('Remove Master Page', '<p>Are you sure you want to remove the Master Page? Its repeated headers, footers, and elements will be removed from all pages.</p>', doRemove);
        } else {
            doRemove();
        }
    }
}
window.removeMasterPage = removeMasterPage;

window.setActiveSpreadHalf = function(targetPageIndex) {
    if (typeof state === 'undefined' || !Array.isArray(state.pages)) return;
    if (!window.isPaperPairedSpread || !window.isPaperPairedSpread(paper)) {
        state.currentPageIndex = targetPageIndex;
        return;
    }
    const leftIdx = parseInt(paper.dataset.spreadLeftIndex, 10);
    const rightIdx = parseInt(paper.dataset.spreadRightIndex, 10);
    if (targetPageIndex !== leftIdx && targetPageIndex !== rightIdx) return;

    if (state.currentPageIndex !== targetPageIndex && !window._preservingTextLinkOnPageSwitch && typeof deselect === 'function') {
        deselect();
    }
    state.currentPageIndex = targetPageIndex;
    paper.dataset.activeSpreadSide = (targetPageIndex === rightIdx ? 'right' : 'left');

    paper.querySelectorAll('.spread-half-layer').forEach(layer => {
        const layerIdx = parseInt(layer.getAttribute('data-page-index'), 10);
        layer.classList.toggle('active-spread-half-outline', layerIdx === targetPageIndex);
    });

    const sb = document.getElementById('sidebar');
    if (sb) {
        sb.querySelectorAll('.spread-thumb-half').forEach(h => {
            const hIdx = parseInt(h.getAttribute('data-page-index'), 10);
            h.classList.toggle('active-half', hIdx === targetPageIndex);
        });
    }

    const activePg = state.pages[targetPageIndex];
    if (activePg) {
        if (activePg.dpi) state.dpi = activePg.dpi;
        if (activePg.format) state.format = activePg.format;
        if (typeof window.setPageFormatIcon === 'function' && state.format) window.setPageFormatIcon(state.format);
        if (typeof window.updateDpiDisplay === 'function' && state.dpi) window.updateDpiDisplay(state.dpi);
    }
    if (window.MasterHeaderFooterEngine && typeof window.MasterHeaderFooterEngine.updateAllPageNumbers === 'function') {
        window.MasterHeaderFooterEngine.updateAllPageNumbers();
    }
};

function switchPage(newIndex) {
    if (window.is3DViewActive && typeof window.exit3DView === 'function') {
        window.exit3DView();
    }
    if (newIndex < 0 || !state.pages || newIndex >= state.pages.length) return;
    if (newIndex === state.currentPageIndex) return;
    const preserveTextLink = !!(window.isLinkingTextBox && (window.linkingSourceBox || window.linkingSourceId));
    if (preserveTextLink && window.linkingSourceBox && typeof window.ensureFlowBoxId === 'function') {
        window.linkingSourceId = window.ensureFlowBoxId(window.linkingSourceBox);
    }
    // Save current page or spread halves
    state.pages[state.currentPageIndex] = serializeCurrentPage();

    if (typeof state !== 'undefined' && state.isSpreadMode && typeof window.isPaperPairedSpread === 'function' && window.isPaperPairedSpread(paper)) {
        const leftIdx = parseInt(paper.dataset.spreadLeftIndex, 10);
        const rightIdx = parseInt(paper.dataset.spreadRightIndex, 10);
        if (newIndex === leftIdx || newIndex === rightIdx) {
            window.setActiveSpreadHalf(newIndex);
            return;
        }
    }

    const prevPaperW = parseFloat(paper.style.width) || 0;
    state.currentPageIndex = newIndex;
    
    if (state.pages[newIndex]._needsRender) {
        state.pages[newIndex]._needsRender = false;
    }
    
    window._preservingTextLinkOnPageSwitch = preserveTextLink;
    try {
        renderPage(state.pages[newIndex]);
        updateSidebar();
    } finally {
        window._preservingTextLinkOnPageSwitch = false;
    }

    const nextPaperW = parseFloat(paper.style.width) || 0;
    if (Math.abs(nextPaperW - prevPaperW) > 10 && typeof window.returnToPage === 'function') {
        window.returnToPage(true);
    }

    if (preserveTextLink && typeof window.syncTextBoxLinkingUI === 'function') {
        window.syncTextBoxLinkingUI();
    }
}

function deletePage(index, event) {
    if (event && typeof event.stopPropagation === 'function') {
        event.stopPropagation();
    }
    
    if (state.hasMasterPage && index === 0) {
        removeMasterPage();
        return;
    }
    
    DialogSystem.show('Delete Page', '<p>Are you sure you want to permanently delete this page?</p>', () => {
        if (typeof serializeCurrentPage === 'function' && state.pages[state.currentPageIndex]) {
            state.pages[state.currentPageIndex] = serializeCurrentPage();
        }
        const prevPaperW = parseFloat(paper.style.width) || 0;
        state.pages.splice(index, 1);
        if(state.pages.length === 0) {
            addNewPage();
        } else {
            if (state.currentPageIndex > index) {
                state.currentPageIndex -= 1;
            }
            if(state.currentPageIndex >= state.pages.length) {
                state.currentPageIndex = state.pages.length - 1;
            }
            renderPage(state.pages[state.currentPageIndex]);
            updateSidebar();
            const nextPaperW = parseFloat(paper.style.width) || 0;
            if (Math.abs(nextPaperW - prevPaperW) > 10 && typeof window.returnToPage === 'function') {
                window.returnToPage(true);
            }
            if (typeof window.originalPushHistory === 'function') window.originalPushHistory();
            else pushHistory();
        }
    });
}

function handleNewDocument() {
    const activeDpi = (typeof state !== 'undefined' && state.dpi) ? state.dpi : 96;
    const activeUnit = (window.UnitConversionService && typeof window.UnitConversionService.getActiveUnit === 'function')
        ? window.UnitConversionService.getActiveUnit()
        : ((typeof state !== 'undefined' && (state.unit || state.rulerUnit)) ? (state.unit || state.rulerUnit) : 'cm');

    const ucs = window.UnitConversionService || {
        toPixels: (v, u, d) => Math.round(parseFloat(v) || 0),
        fromPixels: (v, u, d) => parseFloat(v) || 0,
        convert: (v) => parseFloat(v) || 0,
        formatValue: (v) => parseFloat(v) || 0,
        getPresetDimensions: () => ({ width: 8.27, height: 11.69, widthPx: 794, heightPx: 1123 })
    };

    let defaultPreset = (window.UnitConversionService && typeof window.UnitConversionService.getDefaultPaperSize === 'function')
        ? window.UnitConversionService.getDefaultPaperSize()
        : 'A4';

    let currentPreset = defaultPreset;
    const initDims = ucs.getPresetDimensions(defaultPreset, activeUnit, activeDpi);
    const initOrient = initDims.widthPx >= initDims.heightPx ? 'landscape' : 'portrait';

    const formHtml = `
        <div style="margin-bottom:12px;">
            <label style="font-weight:600; font-size:12px; color:var(--ui-theme-dark); display:block; margin-bottom:6px;">Page Format:</label>
            <div style="display:flex; flex-wrap:wrap; gap:6px;">
                <button type="button" class="btn-secondary newdoc-preset-btn ${defaultPreset === 'A4' ? 'active' : ''}" data-preset="A4" style="padding:4px 8px; font-size:12px;">A4</button>
                <button type="button" class="btn-secondary newdoc-preset-btn ${defaultPreset === 'Letter' ? 'active' : ''}" data-preset="Letter" style="padding:4px 8px; font-size:12px;">Letter</button>
                <button type="button" class="btn-secondary newdoc-preset-btn ${defaultPreset === 'A2' ? 'active' : ''}" data-preset="A2" style="padding:4px 8px; font-size:12px;">A2</button>
                <button type="button" class="btn-secondary newdoc-preset-btn ${defaultPreset === 'A3' ? 'active' : ''}" data-preset="A3" style="padding:4px 8px; font-size:12px;">A3</button>
                <button type="button" class="btn-secondary newdoc-preset-btn ${defaultPreset === 'A5' ? 'active' : ''}" data-preset="A5" style="padding:4px 8px; font-size:12px;">A5</button>
                <button type="button" class="btn-secondary newdoc-preset-btn ${defaultPreset === 'Legal' ? 'active' : ''}" data-preset="Legal" style="padding:4px 8px; font-size:12px;">Legal</button>
                <button type="button" class="btn-secondary newdoc-preset-btn ${defaultPreset === 'Tabloid' ? 'active' : ''}" data-preset="Tabloid" style="padding:4px 8px; font-size:12px;">Tabloid</button>
                <button type="button" class="btn-secondary newdoc-preset-btn ${defaultPreset === 'DL' ? 'active' : ''}" data-preset="DL" style="padding:4px 8px; font-size:12px;">DL</button>
                <button type="button" class="btn-secondary newdoc-preset-btn ${defaultPreset === 'C6' ? 'active' : ''}" data-preset="C6" style="padding:4px 8px; font-size:12px;">C6</button>
                <button type="button" class="btn-secondary newdoc-preset-btn ${defaultPreset === 'C5' ? 'active' : ''}" data-preset="C5" style="padding:4px 8px; font-size:12px;">C5</button>
                <button type="button" class="btn-secondary newdoc-preset-btn ${defaultPreset === 'C4' ? 'active' : ''}" data-preset="C4" style="padding:4px 8px; font-size:12px;">C4</button>
                <button type="button" class="btn-secondary newdoc-preset-btn ${defaultPreset === 'US10' ? 'active' : ''}" data-preset="US10" style="padding:4px 8px; font-size:12px;">US #10</button>
                <button type="button" class="btn-secondary newdoc-preset-btn ${defaultPreset === 'BusinessCard' ? 'active' : ''}" data-preset="BusinessCard" style="padding:4px 8px; font-size:12px;">Business Card</button>
                <button type="button" class="btn-secondary newdoc-preset-btn ${defaultPreset === 'Square' ? 'active' : ''}" data-preset="Square" style="padding:4px 8px; font-size:12px;">Square</button>
            </div>
        </div>
        <div style="margin-bottom:12px;">
            <label style="font-weight:600; font-size:12px; color:var(--ui-theme-dark); display:block; margin-bottom:6px;">Orientation:</label>
            <div style="display:flex; gap:10px;">
                <button type="button" id="newdoc-orient-portrait" class="btn-secondary newdoc-orient-btn ${initOrient === 'portrait' ? 'active' : ''}" data-orient="portrait" style="flex:1; padding:6px; font-size:12px; display:flex; align-items:center; justify-content:center; gap:6px;">
                    <i class="far fa-file"></i> Portrait
                </button>
                <button type="button" id="newdoc-orient-landscape" class="btn-secondary newdoc-orient-btn ${initOrient === 'landscape' ? 'active' : ''}" data-orient="landscape" style="flex:1; padding:6px; font-size:12px; display:flex; align-items:center; justify-content:center; gap:6px;">
                    <i class="far fa-file" style="transform:rotate(90deg);"></i> Landscape
                </button>
            </div>
        </div>
        <div style="display:flex; gap:12px; margin-bottom:12px;">
            <div style="flex:1;">
                <label style="font-weight:600; font-size:12px; color:var(--ui-theme-dark); display:block; margin-bottom:4px;">Units:</label>
                <select id="newdoc-dialog-unit" style="width:100%; padding:6px;">
                    <option value="cm" ${activeUnit === 'cm' ? 'selected' : ''}>Centimeters (cm)</option>
                    <option value="in" ${activeUnit === 'in' ? 'selected' : ''}>Inches (in)</option>
                    <option value="mm" ${activeUnit === 'mm' ? 'selected' : ''}>Millimeters (mm)</option>
                    <option value="pt" ${activeUnit === 'pt' ? 'selected' : ''}>Points (pt)</option>
                    <option value="px" ${activeUnit === 'px' ? 'selected' : ''}>Pixels (px)</option>
                </select>
            </div>
            <div style="flex:1;">
                <label style="font-weight:600; font-size:12px; color:var(--ui-theme-dark); display:block; margin-bottom:4px;">DPI (Resolution):</label>
                <select id="newdoc-dialog-dpi-select" style="width:100%; padding:6px;">
                    <option value="72" ${activeDpi === 72 ? 'selected' : ''}>72 DPI (Draft/Screen)</option>
                    <option value="96" ${activeDpi === 96 ? 'selected' : ''}>96 DPI (Web/CSS / Default)</option>
                    <option value="140" ${activeDpi === 140 ? 'selected' : ''}>140 DPI</option>
                    <option value="150" ${activeDpi === 150 ? 'selected' : ''}>150 DPI (Medium Print)</option>
                    <option value="300" ${activeDpi === 300 ? 'selected' : ''}>300 DPI (High-Res Print)</option>
                    <option value="custom" ${![72, 96, 140, 150, 300].includes(activeDpi) ? 'selected' : ''}>Custom...</option>
                </select>
            </div>
        </div>
        <div id="newdoc-dialog-dpi-custom-group" style="display:${![72, 96, 140, 150, 300].includes(activeDpi) ? 'block' : 'none'}; margin-bottom:12px;">
            <label style="font-weight:600; font-size:12px; color:var(--ui-theme-dark); display:block; margin-bottom:4px;">Custom DPI:</label>
            <input type="number" id="newdoc-dialog-dpi-custom" value="${activeDpi}" min="10" max="2400" style="width:100%; padding:6px;">
        </div>
        <div style="display:flex; gap:12px; margin-bottom:12px;">
            <div class="input-group" style="flex:1; margin-bottom:0;">
                <label id="newdoc-width-label">Width (${activeUnit}):</label>
                <input type="number" step="any" id="newdoc-dialog-width" value="${initDims.width}">
            </div>
            <div class="input-group" style="flex:1; margin-bottom:0;">
                <label id="newdoc-height-label">Height (${activeUnit}):</label>
                <input type="number" step="any" id="newdoc-dialog-height" value="${initDims.height}">
            </div>
        </div>
        <div id="newdoc-canvas-preview" style="background:#e8f4f2; border:1px solid #b2dfdb; border-radius:6px; padding:8px 12px; font-size:12px; color:#004d40; text-align:center;">
            Resulting Canvas: <strong id="newdoc-preview-text">${initDims.widthPx} &times; ${initDims.heightPx} px (${activeDpi} DPI, ${initOrient === 'landscape' ? 'Landscape' : 'Portrait'})</strong>
        </div>
    `;

    DialogSystem.show('New Document', formHtml, () => {
        const u = document.getElementById('newdoc-dialog-unit').value;
        const selDpi = document.getElementById('newdoc-dialog-dpi-select').value;
        const customDpiVal = parseInt(document.getElementById('newdoc-dialog-dpi-custom').value) || 96;
        const d = (selDpi === 'custom') ? Math.max(10, customDpiVal) : (parseInt(selDpi) || 96);
        
        const wVal = parseFloat(document.getElementById('newdoc-dialog-width').value) || 0;
        const hVal = parseFloat(document.getElementById('newdoc-dialog-height').value) || 0;

        if (wVal && hVal && window.UnitConversionService) {
            const finalW = window.UnitConversionService.toPixels(wVal, u, d);
            const finalH = window.UnitConversionService.toPixels(hVal, u, d);
            const isLand = finalW >= finalH;

            state.pages = [];
            state.hasMasterPage = false;
            state.headersVisible = false;
            state.showHeaderFooterOnFirstPage = true;
            state.pageNumberFormat = 'page-n-of-total';
            state.fontScheme = null;
            if (typeof window.resetDocumentWatermark === 'function') window.resetDocumentWatermark(); else delete state.watermark;
            state.history = [];
            state.historyIndex = -1;
            state.dpi = d;
            if (window.UnitConversionService && typeof window.UnitConversionService.setActiveUnit === 'function') {
                window.UnitConversionService.setActiveUnit(u, { persist: true, recordHistory: false });
            } else {
                state.unit = u;
                state.rulerUnit = u;
            }
            const titleEl = document.getElementById('doc-title');
            if (titleEl) {
                titleEl.innerText = (window.OPI18n && typeof window.OPI18n.getDefaultDocumentTitle === 'function')
                    ? window.OPI18n.getDefaultDocumentTitle(1)
                    : 'Publication1';
            }
            if (typeof window.notifyDesktopNewDocument === 'function') {
                window.notifyDesktopNewDocument(true);
            } else {
                window._wrapperBoundTitle = null;
                window._wrapperHasSavedOnDisk = false;
                window._userManuallyRenamedTitle = false;
                if (typeof state !== 'undefined' && state) {
                    state._wrapperBoundTitle = null;
                    state._wrapperHasSavedOnDisk = false;
                }
            }

            let pageW = finalW + 'px';
            let pageH = finalH + 'px';
            paper.style.width = pageW;
            paper.style.height = pageH;

            const detectedFmt = (window.UnitConversionService && window.UnitConversionService.detectFormat)
                ? window.UnitConversionService.detectFormat(finalW, finalH, d)
                : (currentPreset || 'A4');
            const chosenFmt = currentPreset || detectedFmt;
            state.format = chosenFmt;

            const isCard = chosenFmt === 'BusinessCard' || (finalW <= 360 && finalH <= 260);
            const defaultMarginInches = isCard ? 0.125 : 0.5;
            state.margins = {
                top: Math.round(defaultMarginInches * d),
                right: Math.round(defaultMarginInches * d),
                bottom: Math.round(defaultMarginInches * d),
                left: Math.round(defaultMarginInches * d)
            };
            state.marginsDpi = d;

            const newPage = {
                id: Date.now(),
                orientation: isLand ? 'landscape' : 'portrait',
                width: pageW,
                height: pageH,
                dpi: d,
                format: chosenFmt,
                background: '#ffffff',
                header: '',
                footer: '',
                borderStyle: 'none',
                elements: []
            };

            state.pages.push(newPage);
            state.currentPageIndex = 0;
            if (window.MasterHeaderFooterEngine) {
                if (typeof window.MasterHeaderFooterEngine.syncFontSchemeRibbonUI === 'function') {
                    window.MasterHeaderFooterEngine.syncFontSchemeRibbonUI();
                }
                if (typeof window.MasterHeaderFooterEngine.syncMasterPageVisualMode === 'function') {
                    window.MasterHeaderFooterEngine.syncMasterPageVisualMode(false);
                }
            }
            state.documentPassword = null;
            if (typeof window.updateProtectionIndicator === 'function') window.updateProtectionIndicator();
            renderPage(newPage);
            updateSidebar();
            if (typeof window.syncMarginGuideOverlay === 'function') window.syncMarginGuideOverlay();
            if (typeof window.setPageFormatIcon === 'function') {
                window.setPageFormatIcon(chosenFmt);
            }
            if (typeof window.focusPage === 'function') {
                window.focusPage(0);
            }
            
            setTimeout(() => {
                if (typeof updateThumbnails === 'function') updateThumbnails();
                pushHistory();
            }, 50);
        }
    }, false, 'Create Document');

    setTimeout(() => {
        let currentUnit = activeUnit;
        let currentOrient = initOrient;
        currentPreset = defaultPreset;

        const getDialogDpi = () => {
            const sel = document.getElementById('newdoc-dialog-dpi-select');
            if (sel && sel.value === 'custom') {
                const cust = document.getElementById('newdoc-dialog-dpi-custom');
                return Math.max(10, parseInt(cust ? cust.value : 96) || 96);
            }
            return parseInt(sel ? sel.value : 96) || 96;
        };

        const updatePreview = () => {
            if (!window.UnitConversionService) return;
            const u = document.getElementById('newdoc-dialog-unit').value;
            const d = getDialogDpi();
            const wVal = parseFloat(document.getElementById('newdoc-dialog-width').value) || 0;
            const hVal = parseFloat(document.getElementById('newdoc-dialog-height').value) || 0;
            const wPx = window.UnitConversionService.toPixels(wVal, u, d);
            const hPx = window.UnitConversionService.toPixels(hVal, u, d);
            const orientLabel = (wPx >= hPx) ? 'Landscape' : 'Portrait';
            const prevText = document.getElementById('newdoc-preview-text');
            if (prevText) {
                prevText.innerHTML = `${wPx} &times; ${hPx} px (${d} DPI, ${orientLabel})`;
            }
        };

        // Orientation buttons
        const orientBtns = document.querySelectorAll('.newdoc-orient-btn');
        orientBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const orient = btn.getAttribute('data-orient');
                if (orient === currentOrient) return;
                currentOrient = orient;
                orientBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');

                // Swap width and height
                const wEl = document.getElementById('newdoc-dialog-width');
                const hEl = document.getElementById('newdoc-dialog-height');
                const oldW = wEl.value;
                wEl.value = hEl.value;
                hEl.value = oldW;
                updatePreview();
            });
        });

        // Units dropdown
        const unitSelect = document.getElementById('newdoc-dialog-unit');
        if (unitSelect) {
            unitSelect.addEventListener('change', function() {
                const nextUnit = this.value;
                const d = getDialogDpi();
                const wEl = document.getElementById('newdoc-dialog-width');
                const hEl = document.getElementById('newdoc-dialog-height');
                const curW = parseFloat(wEl.value) || 0;
                const curH = parseFloat(hEl.value) || 0;

                if (window.UnitConversionService) {
                    const convW = window.UnitConversionService.convert(curW, currentUnit, nextUnit, d);
                    const convH = window.UnitConversionService.convert(curH, currentUnit, nextUnit, d);
                    wEl.value = window.UnitConversionService.formatValue(convW, nextUnit);
                    hEl.value = window.UnitConversionService.formatValue(convH, nextUnit);
                }
                currentUnit = nextUnit;
                document.getElementById('newdoc-width-label').innerText = `Width (${nextUnit}):`;
                document.getElementById('newdoc-height-label').innerText = `Height (${nextUnit}):`;
                updatePreview();
            });
        }

        // DPI dropdown
        const dpiSelect = document.getElementById('newdoc-dialog-dpi-select');
        const customDpiGroup = document.getElementById('newdoc-dialog-dpi-custom-group');
        if (dpiSelect) {
            dpiSelect.addEventListener('change', function() {
                if (this.value === 'custom') {
                    if (customDpiGroup) customDpiGroup.style.display = 'block';
                } else {
                    if (customDpiGroup) customDpiGroup.style.display = 'none';
                }
                updatePreview();
            });
        }

        const customDpiInput = document.getElementById('newdoc-dialog-dpi-custom');
        if (customDpiInput) customDpiInput.addEventListener('input', updatePreview);

        const wInput = document.getElementById('newdoc-dialog-width');
        const hInput = document.getElementById('newdoc-dialog-height');
        if (wInput) wInput.addEventListener('input', updatePreview);
        if (hInput) hInput.addEventListener('input', updatePreview);

        // Preset buttons
        const presetBtns = document.querySelectorAll('.newdoc-preset-btn');
        presetBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const presetKey = btn.getAttribute('data-preset');
                currentPreset = presetKey;
                presetBtns.forEach(b => b.classList.remove('active'));
                btn.classList.add('active');

                const u = document.getElementById('newdoc-dialog-unit').value;
                const d = getDialogDpi();
                if (window.UnitConversionService) {
                    const dims = window.UnitConversionService.getPresetDimensions(presetKey, u, d);
                    if (currentOrient === 'landscape') {
                        wInput.value = dims.height;
                        hInput.value = dims.width;
                    } else {
                        wInput.value = dims.width;
                        hInput.value = dims.height;
                    }
                }
                updatePreview();
            });
        });

        updatePreview();
    }, 0);
}

function renderThumbnailHTML(pageData, pageIndex, targetThumbWidth = 100) {
    if (!pageData) return document.createElement('div');
    const pW = parseFloat(pageData.width) || 794;
    const pH = parseFloat(pageData.height) || 1123;
    const thumbW = Number(targetThumbWidth) > 0 ? Number(targetThumbWidth) : 100;
    const scale = thumbW / pW;

    const outerWrapper = document.createElement('div');
    outerWrapper.style.cssText = `transform: scale(${scale}); transform-origin: top left; width: ${pW}px; height: ${pH}px; pointer-events: none;`;

    const innerWrapper = document.createElement('div');
    innerWrapper.style.cssText = `position: relative; width: ${pW}px; height: ${pH}px; background: ${pageData.background || '#ffffff'}; overflow: hidden; transform-origin: top left; pointer-events: none;`;

    // 1. Natively render Theme Background if present on this page
    if (pageData.themeSettings && pageData.themeSettings.saved && !pageData.ignoreBackground) {
        const ts = pageData.themeSettings;
        const themeContainer = document.createElement('div');
        themeContainer.className = 'op-theme-container';
        themeContainer.style.cssText = 'position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 0;';

        const bgDiv = document.createElement('div');
        bgDiv.className = 'op-theme-bg';
        bgDiv.style.cssText = 'position: absolute; inset: 0; width: 100%; height: 100%;';

        if (ts.type === 'gradient' && ts.c1 && ts.c2) {
            bgDiv.style.background = `linear-gradient(135deg, ${ts.c1}, ${ts.c2})`;
        } else if (ts.c1) {
            bgDiv.style.backgroundColor = ts.c1;
        }
        themeContainer.appendChild(bgDiv);

        if (ts.type === 'texture' && ts.url) {
            const texDiv = document.createElement('div');
            texDiv.className = 'op-theme-tex';
            texDiv.style.cssText = `position: absolute; inset: 0; width: 100%; height: 100%; background-repeat: repeat; opacity: ${(parseFloat(ts.tex) || 100) / 100};`;
            texDiv.style.backgroundImage = `url('${ts.url}')`;
            themeContainer.appendChild(texDiv);
        }

        const sat = ts.sat !== undefined ? ts.sat : 100;
        const bri = ts.bri !== undefined ? ts.bri : 100;
        const con = ts.con !== undefined ? ts.con : 100;
        const hue = ts.hue !== undefined ? ts.hue : 0;
        themeContainer.style.filter = `saturate(${sat}%) brightness(${bri}%) contrast(${con}%) hue-rotate(${hue}deg)`;

        innerWrapper.appendChild(themeContainer);
    }

    // 2. Render Page Elements (including master page elements if applicable)
    let elementsToRender = [];
    if (typeof pageIndex === 'number' && pageIndex > 0 && state.hasMasterPage && state.pages && state.pages[0] && !pageData.ignoreMasterPage) {
        elementsToRender = (state.pages[0].elements || []).map(e => Object.assign({}, e, { _isMaster: true }));
    }
    if (pageData.elements && pageData.elements.length > 0) {
        elementsToRender = elementsToRender.concat(pageData.elements);
    }

    if (elementsToRender.length > 0) {
        elementsToRender.forEach(data => {
            // Skip orphaned theme containers or empty ghost boxes
            if (data.type === 'box' && (!data.innerHTML || data.innerHTML.includes('op-theme-container')) && !data.bg && !data.bgImage && !data.imgSrc && !data.clipPath) {
                return;
            }

            const sX = data.scaleX || "1";
            const sY = data.scaleY || "1";
            
            const elBox = document.createElement('div');
            elBox.className = 'pub-thumb-element';
            if (data.id) elBox.setAttribute('data-target-id', data.id);
            const zVal = (data.zIndex !== undefined && data.zIndex !== null && data.zIndex !== '') ? data.zIndex : 10;
            elBox.style.cssText = `position: absolute; left: ${data.left}; top: ${data.top}; width: ${data.width}; height: ${data.height}; transform: ${data.transform || 'none'}; z-index: ${zVal};`;
            
            const scaleBox = document.createElement('div');
            scaleBox.className = 'pub-thumb-scalebox';
            scaleBox.style.cssText = `transform: scale(${sX}, ${sY}); width: 100%; height: 100%; overflow: hidden; position: relative; transform-origin: center center; outline: none; border: none;`;
            if (data.contentCssText) scaleBox.style.cssText += ' ' + data.contentCssText;

            if (data.type !== 'beta-wordart' && data.imgSrc && data.imgSrc !== '') {
                const thumbImg = document.createElement('img');
                const s = data.imgStyle || {};
                let thumbImgCss = `width: ${s.width||'100%'}; height: ${s.height||'100%'}; top: ${s.top||0}; left: ${s.left||0}; position: ${s.position||'absolute'}; filter: ${s.filter||'none'}; display: block; pointer-events: none; object-fit: ${(s.objectFit === 'contain') ? 'contain' : (s.objectFit || data.objectFit || 'fill')};`;
                
                if (s.opacity !== undefined && s.opacity !== '' && s.opacity !== null) {
                    thumbImgCss += ` opacity: ${s.opacity} !important;`;
                } else if (data.imgOpacity !== undefined && data.imgOpacity !== '' && data.imgOpacity !== null) {
                    thumbImgCss += ` opacity: ${data.imgOpacity} !important;`;
                } else if (data.filterAttributes && data.filterAttributes['data-filter-transparency']) {
                    const tVal = parseFloat(data.filterAttributes['data-filter-transparency']) || 0;
                    thumbImgCss += ` opacity: ${1 - (tVal / 100)} !important;`;
                }

                const effectiveClip = s.clipPath || data.clipPath;
                if (effectiveClip && effectiveClip !== 'none') {
                    thumbImgCss += ` clip-path: ${effectiveClip}; -webkit-clip-path: ${effectiveClip};`;
                }
                const effectiveRadius = s.borderRadius || data.borderRadius || (data.filterAttributes && data.filterAttributes['data-rounded-corners']);
                if (effectiveRadius && effectiveRadius !== 'none') {
                    thumbImgCss += ` border-radius: ${effectiveRadius};`;
                    scaleBox.style.borderRadius = effectiveRadius;
                    scaleBox.style.overflow = 'hidden';
                    scaleBox.style.clipPath = `inset(0 round ${effectiveRadius})`;
                }
                thumbImg.style.cssText = thumbImgCss;
                if (window.OPImagePool && typeof window.OPImagePool.getThumbnailSrc === 'function') {
                    const cachedThumb = window.OPImagePool.getThumbnailSrc(data.imgSrc, 240, (readyThumbUrl) => {
                        if (readyThumbUrl && thumbImg && thumbImg.isConnected) {
                            thumbImg.src = readyThumbUrl;
                            thumbImg.style.background = '';
                        }
                    });
                    if (cachedThumb) {
                        thumbImg.src = cachedThumb;
                    } else {
                        thumbImg.style.background = 'rgba(148, 163, 184, 0.18)';
                    }
                } else {
                    thumbImg.src = data.imgSrc;
                }
                if (data.altText) thumbImg.alt = data.altText;
                scaleBox.appendChild(thumbImg);

                const frameAttr = data.pictureFrame || (data.filterAttributes && data.filterAttributes['data-picture-frame']) || (data.innerHTML && data.innerHTML.includes('data-picture-frame') ? (data.innerHTML.match(/data-picture-frame="([^"]+)"/) || [])[1] : null);
                if (frameAttr && window.PictureFrameEngine) {
                    const frameParts = frameAttr.split(':');
                    const fId = frameParts[0] || 'oak_wood';
                    const fWidth = parseInt(frameParts[1]) || 24;
                    const mId = frameParts[2] || 'none';
                    const mWidth = parseInt(frameParts[3]) || 0;
                    const fShadow = frameParts[4] === '1';
                    const numW = parseFloat(data.width) || 300;
                    const numH = parseFloat(data.height) || 200;
                    const totalInset = fWidth + (mId !== 'none' ? mWidth : 0);

                    if (thumbImg && (!s.left || s.left === '0px' || s.left === 0) && totalInset > 0) {
                        thumbImg.style.left = totalInset + 'px';
                        thumbImg.style.top = totalInset + 'px';
                        thumbImg.style.width = Math.max(10, numW - 2 * totalInset) + 'px';
                        thumbImg.style.height = Math.max(10, numH - 2 * totalInset) + 'px';
                    }

                    const frameOverlay = document.createElement('div');
                    frameOverlay.className = 'element-picture-frame';
                    frameOverlay.style.cssText = 'position: absolute; inset: 0; pointer-events: none; z-index: 5; overflow: visible;';
                    frameOverlay.innerHTML = window.PictureFrameEngine.generateFrameSVG(fId, numW, numH, fWidth, mId, mWidth, fShadow);
                    scaleBox.appendChild(frameOverlay);
                }

            } else if (data.clipPath && !data.innerHTML) {
                const clipDiv = document.createElement('div');
                clipDiv.style.cssText = `width: 100%; height: 100%; background: ${data.bg}; clip-path: ${data.clipPath}`;
                scaleBox.appendChild(clipDiv);
            } else {
                scaleBox.innerHTML = (data.innerHTML || '').replace(/contenteditable="true"/g, 'contenteditable="false"');
                if (data.bgImage) {
                    const childDiv = scaleBox.querySelector('div');
                    if (childDiv) childDiv.style.backgroundImage = data.bgImage;
                }
                // Update page number spans in thumbnails
                if (data.type === 'page-number' && typeof pageIndex === 'number') {
                    const metrics = window.MasterHeaderFooterEngine
                        ? window.MasterHeaderFooterEngine.getDocumentPageMetrics(pageIndex)
                        : { isMaster: false, docPageNum: pageIndex + 1, totalDocPages: state.pages.length };
                    const curSpan = scaleBox.querySelector('.pn-current');
                    const totSpan = scaleBox.querySelector('.pn-total');
                    if (curSpan) curSpan.textContent = metrics.isMaster ? '#' : metrics.docPageNum;
                    if (totSpan) totSpan.textContent = metrics.totalDocPages;
                    const fmt = data.pnFormat || (data.attrs && data.attrs['data-pn-format']);
                    if (fmt && window.MasterHeaderFooterEngine && scaleBox.firstElementChild) {
                        scaleBox.firstElementChild.textContent = window.MasterHeaderFooterEngine.formatPageNumberText(metrics.docPageNum, metrics.totalDocPages, fmt);
                    }
                }
            }
            
            elBox.appendChild(scaleBox);
            innerWrapper.appendChild(elBox);
        });
    }

    if (window.MasterHeaderFooterEngine && typeof pageIndex === 'number' && state.pages && state.pages[pageIndex]) {
        const thumbPage = state.pages[pageIndex];
        const metrics = window.MasterHeaderFooterEngine.getDocumentPageMetrics(pageIndex);
        const hfHtml = window.MasterHeaderFooterEngine.buildExportHeaderFooterHtml(thumbPage, pageIndex, metrics.docPageNum, metrics.totalDocPages);
        if (hfHtml) {
            const hfLayer = document.createElement('div');
            hfLayer.style.cssText = 'position:absolute; inset:0; pointer-events:none; overflow:hidden;';
            hfLayer.innerHTML = hfHtml;
            innerWrapper.appendChild(hfLayer);
        }
    }

    outerWrapper.appendChild(innerWrapper);
    return outerWrapper;
}

function updateSidebar() {
    const sb = document.getElementById('sidebar');
    const addSplitGroup = sb.querySelector('.page-add-split-group');
    const masterBtn = sb.querySelector('#master-page-btn');
    const btns = Array.from(sb.querySelectorAll('.page-add-btn'));
    sb.innerHTML = '';
    
    // Re-inject toggle button if cleared
    if(!sb.querySelector('.sidebar-collapse-btn')) {
         const t = document.createElement('div');
         t.className = 'sidebar-collapse-btn';
         t.innerHTML = '<i class="fas fa-angle-double-left"></i>';
         t.onclick = () => toggleSidebar(true);
         sb.appendChild(t);
    } else {
         sb.appendChild(sb.querySelector('.sidebar-collapse-btn'));
    }

    const buildSingleSidebarContainer = (p, i, labelText, delTitle) => {
        const div = document.createElement('div');
        div.className = `page-thumb-container ${i === state.currentPageIndex ? 'active' : ''}`;
        div.onclick = () => {
            if (typeof state !== 'undefined' && state.viewMode === 'multipage') {
                if (typeof window.selectMultiPageSlot === 'function') {
                    window.selectMultiPageSlot(i);
                } else {
                    state.currentPageIndex = i;
                    updateSidebar();
                }
            } else {
                switchPage(i);
            }
        };
        div.ondblclick = () => {
            if (typeof window.openPageInSingleMode === 'function') {
                window.openPageInSingleMode(i);
            } else {
                switchPage(i);
                if (typeof fitToPage === 'function') fitToPage();
            }
        };
        div.oncontextmenu = (e) => {
            e.preventDefault();
            e.stopPropagation();
            showMinimapContextMenu(e, i);
        };

        const pW = parseFloat(p.width) || 794;
        const pH = parseFloat(p.height) || 1123;
        const thumbHeight = pH * (100 / pW);
        const pDpi = parseFloat(p.dpi) || (typeof state !== 'undefined' && parseFloat(state.dpi)) || 96;
        const pW_Inches = (pW / pDpi).toFixed(1);
        const pH_Inches = (pH / pDpi).toFixed(1);
        const sizeText = `<span style="position: absolute; top: 2px; right: 2px; background: rgba(0,0,0,0.5); color: white; padding: 2px 4px; border-radius: 3px; font-size: 8px;">${pW_Inches} x ${pH_Inches} in</span>`;

        div.innerHTML = `
            <div class="page-del-btn" onclick="deletePage(${i}, event)" title="${delTitle}"><i class="fas fa-times"></i></div>
            <div class="page-thumb" id="thumb-${i}" data-thumb-width="100" style="height: ${thumbHeight}px;">
                ${sizeText}
            </div>
            <small>${labelText}</small>
            ${p.note ? `<div style="font-size: 10px; color: var(--ui-theme-color); text-align: center; word-break: break-word; line-height: 1.1; margin-top: 2px; font-weight: bold;">${p.note.replace(/</g, '&lt;')}</div>` : ''}
        `;

        const thumbContainer = div.querySelector('.page-thumb');
        if (p._needsRender) {
            thumbContainer.innerHTML = `<div style="display:flex; justify-content:center; align-items:center; height:100%; color:var(--ui-theme-color); font-size: 24px;"><i class="fas fa-circle-notch fa-spin"></i></div>`;
        } else {
            const thumbNode = renderThumbnailHTML(p, i, 100);
            thumbContainer.appendChild(thumbNode);
        }
        return div;
    };

    const buildSpreadHalfSlot = (pageIdx, side, isSolo) => {
        if (pageIdx === null || !state.pages[pageIdx]) return null;
        const p = state.pages[pageIdx];
        const pW = parseFloat(p.width) || 794;
        const pH = parseFloat(p.height) || 1123;
        const halfW = isSolo ? 84 : 74;
        const thumbHeight = pH * (halfW / pW);
        const pDpi = parseFloat(p.dpi) || (typeof state !== 'undefined' && parseFloat(state.dpi)) || 96;
        const pW_Inches = (pW / pDpi).toFixed(1);
        const pH_Inches = (pH / pDpi).toFixed(1);
        const isActiveHalf = pageIdx === state.currentPageIndex;

        const half = document.createElement('div');
        const sideCls = isSolo ? 'spread-half-solo is-solo-half' : `spread-half-${side} is-paired-half`;
        half.className = `spread-thumb-half ${sideCls} ${isActiveHalf ? 'active-half' : ''}`;
        half.setAttribute('data-page-index', String(pageIdx));
        half.title = `Page ${state.hasMasterPage ? pageIdx : pageIdx + 1} (${pW_Inches} x ${pH_Inches} in)`;
        half.onclick = (e) => {
            e.stopPropagation();
            if (typeof state !== 'undefined' && state.viewMode === 'multipage') {
                if (typeof window.selectMultiPageSlot === 'function') {
                    window.selectMultiPageSlot(pageIdx);
                } else {
                    state.currentPageIndex = pageIdx;
                    updateSidebar();
                }
            } else {
                switchPage(pageIdx);
            }
        };
        half.ondblclick = (e) => {
            e.stopPropagation();
            if (typeof window.openPageInSingleMode === 'function') {
                window.openPageInSingleMode(pageIdx);
            } else {
                switchPage(pageIdx);
                if (typeof fitToPage === 'function') fitToPage();
            }
        };
        half.oncontextmenu = (e) => {
            e.preventDefault();
            e.stopPropagation();
            showMinimapContextMenu(e, pageIdx);
        };

        half.innerHTML = `
            <div class="page-del-btn spread-del-btn" onclick="deletePage(${pageIdx}, event)" title="Delete Page"><i class="fas fa-times"></i></div>
            <div class="page-thumb" id="thumb-${pageIdx}" data-thumb-width="${halfW}" style="width: ${halfW}px; height: ${thumbHeight}px;"></div>
        `;

        const thumbContainer = half.querySelector('.page-thumb');
        if (p._needsRender) {
            thumbContainer.innerHTML = `<div style="display:flex; justify-content:center; align-items:center; height:100%; color:var(--ui-theme-color); font-size: 18px;"><i class="fas fa-circle-notch fa-spin"></i></div>`;
        } else {
            const thumbNode = renderThumbnailHTML(p, pageIdx, halfW);
            thumbContainer.appendChild(thumbNode);
        }
        return half;
    };

    if (typeof state !== 'undefined' && state.isSpreadMode && typeof window.getDocumentSpreadGroups === 'function') {
        const groups = window.getDocumentSpreadGroups(state.pages, !!state.hasMasterPage, state.coverPageAlone !== false);
        groups.forEach(g => {
            if (g.isMaster && state.pages[0]) {
                sb.appendChild(buildSingleSidebarContainer(state.pages[0], 0, 'Master Page', 'Remove Master Page'));
                return;
            }
            const container = document.createElement('div');
            const isGroupActive = (g.leftIndex === state.currentPageIndex || g.rightIndex === state.currentPageIndex);
            container.className = `page-thumb-container spread-thumb-container ${isGroupActive ? 'active' : ''}`;
            const defaultTargetIdx = (isGroupActive ? state.currentPageIndex : (g.rightIndex !== null ? g.rightIndex : g.leftIndex));
            container.onclick = () => {
                if (defaultTargetIdx === null || defaultTargetIdx === undefined) return;
                if (state.viewMode === 'multipage') {
                    if (typeof window.selectMultiPageSlot === 'function') window.selectMultiPageSlot(defaultTargetIdx);
                } else {
                    switchPage(defaultTargetIdx);
                }
            };

            const row = document.createElement('div');
            if (g.isSolo) {
                const soloIdx = g.rightIndex !== null ? g.rightIndex : g.leftIndex;
                row.className = 'spread-thumb-row spread-solo';
                const soloSlot = buildSpreadHalfSlot(soloIdx, g.rightIndex !== null ? 'right' : 'left', true);
                if (soloSlot) row.appendChild(soloSlot);
            } else {
                row.className = 'spread-thumb-row spread-paired';
                const leftSlot = buildSpreadHalfSlot(g.leftIndex, 'left', false);
                const rightSlot = buildSpreadHalfSlot(g.rightIndex, 'right', false);
                if (leftSlot) row.appendChild(leftSlot);
                const spine = document.createElement('div');
                spine.className = 'spread-thumb-spine';
                row.appendChild(spine);
                if (rightSlot) row.appendChild(rightSlot);
            }
            container.appendChild(row);

            const lbl = document.createElement('small');
            lbl.textContent = g.label;
            container.appendChild(lbl);

            const notes = [];
            if (g.leftIndex !== null && state.pages[g.leftIndex] && state.pages[g.leftIndex].note) {
                notes.push(state.pages[g.leftIndex].note);
            }
            if (g.rightIndex !== null && state.pages[g.rightIndex] && state.pages[g.rightIndex].note) {
                notes.push(state.pages[g.rightIndex].note);
            }
            if (notes.length > 0) {
                const noteDiv = document.createElement('div');
                noteDiv.style.cssText = 'font-size: 10px; color: var(--ui-theme-color); text-align: center; word-break: break-word; line-height: 1.1; margin-top: 2px; font-weight: bold;';
                noteDiv.textContent = notes.join(' | ');
                container.appendChild(noteDiv);
            }

            sb.appendChild(container);
        });
    } else {
        state.pages.forEach((p, i) => {
            let labelText = `Page ${i + 1}`;
            let delTitle = 'Delete Page';
            if (state.hasMasterPage) {
                if (i === 0) {
                    labelText = 'Master Page';
                    delTitle = 'Remove Master Page';
                } else {
                    labelText = `Page ${i}`;
                }
            }
            sb.appendChild(buildSingleSidebarContainer(p, i, labelText, delTitle));
        });
    }

    const wrapper = document.createElement('div');
    wrapper.className = 'add-page-btns-wrapper';
    if (addSplitGroup) {
        wrapper.appendChild(addSplitGroup);
    } else if (btns.length > 0) {
        wrapper.appendChild(btns[0]);
    }
    const targetMasterBtn = masterBtn || (btns.length > 1 ? btns[1] : null);
    if (targetMasterBtn) {
        if (state.hasMasterPage) {
            targetMasterBtn.innerHTML = '<i class="fas fa-arrow-right"></i> Master';
        } else {
            targetMasterBtn.innerHTML = '<i class="fas fa-plus"></i> Master';
        }
        wrapper.appendChild(targetMasterBtn);
    }
    sb.appendChild(wrapper);
}

const _queuedThumbIndices = new Set();
let _thumbRafId = 0;

function scheduleThumbnailGenerate(index) {
    if (typeof index === 'number' && !Number.isNaN(index)) {
        _queuedThumbIndices.add(index);
    }
    if (_thumbRafId) return;
    const flush = () => {
        _thumbRafId = 0;
        if (typeof state !== 'undefined' && (state.dragMode || state.cropMode)) {
            _thumbRafId = requestAnimationFrame(flush);
            return;
        }
        const indices = Array.from(_queuedThumbIndices);
        _queuedThumbIndices.clear();
        indices.forEach((idx) => generateThumbnail(idx));
    };
    if (typeof requestAnimationFrame === 'function') {
        _thumbRafId = requestAnimationFrame(flush);
    } else {
        _thumbRafId = setTimeout(flush, 16);
    }
}
window.scheduleThumbnailGenerate = scheduleThumbnailGenerate;

function updateThumbnails() {
    // Keep it fast: serialize the current page/spread and coalesce thumbnail updates into one rAF
    if (typeof serializeCurrentPage === 'function' && state.pages && state.pages[state.currentPageIndex]) {
        state.pages[state.currentPageIndex] = serializeCurrentPage();
    }
    const paperEl = (typeof document !== 'undefined') ? document.getElementById('paper') : null;
    if (typeof window.isPaperPairedSpread === 'function' && window.isPaperPairedSpread(paperEl)) {
        const leftIdx = parseInt(paperEl.dataset.spreadLeftIndex, 10);
        const rightIdx = parseInt(paperEl.dataset.spreadRightIndex, 10);
        if (!Number.isNaN(leftIdx)) scheduleThumbnailGenerate(leftIdx);
        if (!Number.isNaN(rightIdx) && rightIdx !== leftIdx) scheduleThumbnailGenerate(rightIdx);
        return;
    }
    scheduleThumbnailGenerate(state.currentPageIndex);
}

function generateThumbnail(index) {
    _queuedThumbIndices.delete(index);
    const pageData = state.pages[index];
    if (!pageData) return;
    const thumbEl = document.getElementById(`thumb-${index}`);
    if (thumbEl) {
        const thumbW = parseFloat(thumbEl.getAttribute('data-thumb-width')) || 100;
        thumbEl.innerHTML = '';
        thumbEl.appendChild(renderThumbnailHTML(pageData, index, thumbW));
    }
}

// generateAllThumbnails is essentially a no-op now, because updateSidebar already renders everything synchronously
function generateAllThumbnails() {
    updateSidebar();
}

/**
 * Shared 1-or-2-page insertion allocator for Fun tab puzzle generators.
 * Reuses the active page only when it is non-master and empty; otherwise creates
 * dedicated new individual page(s) so existing puzzles and Answer Keys are never
 * overwritten or lost.
 */
window.insertTwoPagePuzzleIntoDocument = function(options) {
    if (typeof state === 'undefined' || !Array.isArray(state.pages)) return null;
    const opts = options || {};
    const needsAnswerKey = !!opts.needsAnswerKey;
    const renderPuzzleOnCurrentPage = opts.renderPuzzleOnCurrentPage;
    const renderAnswerKeyOnCurrentPage = opts.renderAnswerKeyOnCurrentPage;

    const makeBlankPage = (basePage) => {
        const ref = basePage || {};
        return {
            id: Date.now() + Math.floor(Math.random() * 100000),
            orientation: ref.orientation || 'portrait',
            ignoreMasterPage: false,
            ignoreBackground: false,
            width: ref.width || '794px',
            height: ref.height || '1123px',
            dpi: ref.dpi || state.dpi || 96,
            format: ref.format || state.format || 'A4',
            background: '#ffffff',
            header: '',
            footer: '',
            borderStyle: 'none',
            elements: []
        };
    };

    let currIdx = (typeof state.currentPageIndex === 'number') ? state.currentPageIndex : 0;
    if (currIdx < 0 || currIdx >= state.pages.length) currIdx = 0;

    if (typeof serializeCurrentPage === 'function') {
        state.pages[currIdx] = serializeCurrentPage();
    }

    const currPage = state.pages[currIdx];
    const isCurrMaster = !!(state.hasMasterPage && currIdx === 0);
    const isCurrEmpty = !!(currPage && Array.isArray(currPage.elements) && currPage.elements.length === 0);

    let puzzlePageIdx = currIdx;
    if (isCurrMaster || !isCurrEmpty) {
        // Current page already contains content (or is Master Page): append a fresh page for this puzzle
        state.pages.push(makeBlankPage(currPage));
        puzzlePageIdx = state.pages.length - 1;
        if (typeof window.switchPage === 'function') {
            window.switchPage(puzzlePageIdx);
        } else {
            state.currentPageIndex = puzzlePageIdx;
            if (typeof renderPage === 'function') renderPage(state.pages[puzzlePageIdx]);
        }
    }

    const primaryEl = (typeof renderPuzzleOnCurrentPage === 'function')
        ? renderPuzzleOnCurrentPage(puzzlePageIdx)
        : null;

    if (typeof serializeCurrentPage === 'function') {
        state.pages[puzzlePageIdx] = serializeCurrentPage();
    }

    let answerPageIdx = null;
    if (needsAnswerKey && typeof renderAnswerKeyOnCurrentPage === 'function') {
        const targetIdx = puzzlePageIdx + 1;
        const existingNext = state.pages[targetIdx];
        const isNextEmpty = !!(existingNext && Array.isArray(existingNext.elements) && existingNext.elements.length === 0);

        if (!isNextEmpty) {
            state.pages.splice(targetIdx, 0, makeBlankPage(state.pages[puzzlePageIdx]));
        }

        if (typeof window.switchPage === 'function') {
            window.switchPage(targetIdx);
        } else {
            state.currentPageIndex = targetIdx;
            if (typeof renderPage === 'function') renderPage(state.pages[targetIdx]);
        }

        renderAnswerKeyOnCurrentPage(targetIdx);
        if (typeof serializeCurrentPage === 'function') {
            state.pages[targetIdx] = serializeCurrentPage();
        }

        if (typeof window.switchPage === 'function') {
            window.switchPage(puzzlePageIdx);
        }
        answerPageIdx = targetIdx;
    }

    if (typeof updateThumbnails === 'function') updateThumbnails();
    if (typeof updateSidebar === 'function') updateSidebar();

    return {
        primaryEl,
        puzzlePageNumber: puzzlePageIdx + 1,
        answerPageNumber: answerPageIdx !== null ? answerPageIdx + 1 : null
    };
};

/**
 * Multi-page batch allocator for multi-card / multi-ticket generators (Bingo & Raffle).
 * Reuses the active page only when reuseEmptyCurrentPage is true and it is a non-master empty page;
 * builds serialized elements for all sheets without switching pages on every iteration, then renders
 * the first page of the new batch once and refreshes thumbnails/sidebar cleanly.
 */
window.insertMultiPageBatchIntoDocument = function(options) {
    if (typeof state === 'undefined' || !Array.isArray(state.pages)) return null;
    const opts = options || {};
    const pageBuilders = Array.isArray(opts.pageBuilders) ? opts.pageBuilders : [];
    if (pageBuilders.length === 0) return null;
    const reuseEmpty = opts.reuseEmptyCurrentPage !== false;

    const makeBlankPage = (basePage) => {
        const ref = basePage || {};
        return {
            id: Date.now() + Math.floor(Math.random() * 1000000),
            orientation: ref.orientation || 'portrait',
            ignoreMasterPage: false,
            ignoreBackground: false,
            width: ref.width || '794px',
            height: ref.height || '1123px',
            dpi: ref.dpi || state.dpi || 96,
            format: ref.format || state.format || 'A4',
            background: '#ffffff',
            header: '',
            footer: '',
            borderStyle: 'none',
            elements: []
        };
    };

    let currIdx = (typeof state.currentPageIndex === 'number') ? state.currentPageIndex : 0;
    if (currIdx < 0 || currIdx >= state.pages.length) currIdx = 0;

    if (typeof serializeCurrentPage === 'function') {
        state.pages[currIdx] = serializeCurrentPage();
    }

    const currPage = state.pages[currIdx];
    const isCurrMaster = !!(state.hasMasterPage && currIdx === 0);
    const isCurrEmpty = !!(currPage && Array.isArray(currPage.elements) && currPage.elements.length === 0);

    let startPageIdx = currIdx;
    let endPageIdx = currIdx;

    for (let i = 0; i < pageBuilders.length; i++) {
        let targetIdx;
        if (i === 0 && reuseEmpty && !isCurrMaster && isCurrEmpty) {
            targetIdx = currIdx;
        } else {
            state.pages.push(makeBlankPage(currPage));
            targetIdx = state.pages.length - 1;
        }
        if (i === 0) startPageIdx = targetIdx;
        endPageIdx = targetIdx;

        const builder = pageBuilders[i];
        const built = (typeof builder === 'function') ? (builder(targetIdx, state.pages[targetIdx]) || []) : [];
        state.pages[targetIdx].elements = Array.isArray(built) ? built : [];
    }

    state.currentPageIndex = startPageIdx;
    if (typeof renderPage === 'function') renderPage(state.pages[startPageIdx]);
    if (typeof updateThumbnails === 'function') updateThumbnails();
    if (typeof updateSidebar === 'function') updateSidebar();

    return {
        startPageIdx,
        endPageIdx,
        startPageNumber: startPageIdx + 1,
        endPageNumber: endPageIdx + 1,
        pagesCount: pageBuilders.length
    };
};
