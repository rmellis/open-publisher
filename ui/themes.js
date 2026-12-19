// --- THEMES & STYLES ---
window.updateIgnoreThemeButtonUI = function() {
    const btn = document.getElementById('no-bg-btn');
    if (!btn) return;
    const isIgnored = !!(typeof state !== 'undefined' && state.pages && state.pages[state.currentPageIndex] && state.pages[state.currentPageIndex].ignoreBackground);
    btn.classList.toggle('active', isIgnored);
    btn.setAttribute('aria-pressed', isIgnored ? 'true' : 'false');
    btn.title = isIgnored ? 'Theme Ignored on this page (Click to re-enable themes)' : 'Ignore Theme (Blank Page)';
};

window.toggleIgnoreTheme = function() {
    if (typeof state === 'undefined' || !state.pages || !state.pages[state.currentPageIndex]) return;
    const curPage = state.pages[state.currentPageIndex];
    
    const isCurrentlyIgnored = !!curPage.ignoreBackground;
    const willIgnore = !isCurrentlyIgnored;
    curPage.ignoreBackground = willIgnore;
    
    const paper = document.getElementById('paper');
    if (willIgnore) {
        // Toggled ON: ignore master theme and set blank page
        if (curPage.background && curPage.background !== '#ffffff') {
            curPage._previousBg = curPage.background;
        }
        curPage.background = '#ffffff';
        if (paper) {
            paper.style.background = '#ffffff';
            const theme = paper.querySelector('[data-is-theme="true"]');
            if (theme) theme.remove();
        }
        document.querySelectorAll('.theme-swatch-item').forEach(el => el.style.border = '1px solid #ccc');
    } else {
        // Toggled OFF: re-enable theme
        if (paper && paper.getAttribute('data-theme-saved') === 'true') {
            if (typeof window.restoreThemeFromSave === 'function') {
                window.restoreThemeFromSave();
            }
        } else if (curPage._previousBg) {
            curPage.background = curPage._previousBg;
            if (paper) paper.style.background = curPage._previousBg;
        }
    }
    
    if (typeof window.updateIgnoreThemeButtonUI === 'function') {
        window.updateIgnoreThemeButtonUI();
    }
    if (typeof pushHistory === 'function') pushHistory();
};
window.clearPageBackground = window.toggleIgnoreTheme;

function initThemes() {
    const container = document.getElementById('theme-group');
    
    const colors = [
        '#ffffff', '#fdf2f0', '#e8f6f3', '#fef9e7', '#f4ecf7', '#eaf2f8',
        '#ebf5fb', '#e8daef', '#d4e6f1', '#d1f2eb', '#fcf3cf', '#fadbd8',
        '#333333', '#2c3e50', '#5d6d7e', '#800000', '#1a5276', '#117864',
        'linear-gradient(to bottom right, #fff, #eee)',
        'repeating-linear-gradient(45deg, #f0f0f0, #f0f0f0 10px, #fff 10px, #fff 20px)',
        'linear-gradient(120deg, #f6d365 0%, #fda085 100%)',
        'linear-gradient(to top, #cfd9df 0%, #e2ebf0 100%)',
        'linear-gradient(to top, #30cfd0 0%, #330867 100%)',
        'radial-gradient(circle, #fff, #ccc)',
        'linear-gradient(45deg, #ff9a9e 0%, #fad0c4 99%, #fad0c4 100%)',
        'linear-gradient(to top, #a18cd1 0%, #fbc2eb 100%)',
        'linear-gradient(to right, #43e97b 0%, #38f9d7 100%)',
        'linear-gradient(to right, #fa709a 0%, #fee140 100%)',
        'linear-gradient(to top, #5f72bd 0%, #9b23ea 100%)',
        'linear-gradient(to top, #09203f 0%, #537895 100%)',
        'repeating-radial-gradient(circle, #fff, #fff 10px, #eee 10px, #eee 20px)'
    ];
    
    colors.forEach(c => {
        const swatch = document.createElement('div');
        swatch.style.width = '40px';
        swatch.style.height = '40px';
        swatch.style.background = c;
        swatch.style.display = 'inline-block';
        swatch.style.margin = '2px';
        swatch.style.border = '1px solid #ccc';
        swatch.style.cursor = 'pointer';
        swatch.style.verticalAlign = 'middle';
        swatch.style.borderRadius = '4px';
        swatch.title = "Apply Background";
        swatch.className = 'theme-swatch-item';
        swatch.onclick = () => { 
            document.querySelectorAll('.theme-swatch-item').forEach(el => el.style.border = '1px solid #ccc');
            swatch.style.border = '3px solid var(--ui-theme-color)';
            
            // Turn OFF ignoreBackground if they manually select a color
            if (state.pages[state.currentPageIndex]) {
                state.pages[state.currentPageIndex].ignoreBackground = false;
                state.pages[state.currentPageIndex].background = c;
            }
            
            const paper = document.getElementById('paper');
            if (paper) paper.style.background = c; 
            
            if (typeof window.updateIgnoreThemeButtonUI === 'function') {
                window.updateIgnoreThemeButtonUI();
            }
            
            pushHistory(); 
        };
        container.appendChild(swatch);
    });
}

// --- COLOR SCHEMES ENGINE ---
function initColorSchemes() {
    const container = document.getElementById('scheme-group');
    if (!container) return;
    
    Object.keys(colorSchemes).forEach(schemeName => {
        const colors = colorSchemes[schemeName];
        
        const swatchContainer = document.createElement('div');
        swatchContainer.className = 'scheme-swatch-container';
        swatchContainer.setAttribute('data-scheme-id', schemeName);
        swatchContainer.style.display = 'inline-block';
        swatchContainer.style.margin = '2px 6px';
        swatchContainer.style.cursor = 'pointer';
        swatchContainer.style.verticalAlign = 'top';
        swatchContainer.style.padding = '4px';
        swatchContainer.style.border = '2px solid transparent';
        swatchContainer.style.borderRadius = '6px';
        swatchContainer.style.transition = '0.2s';
        if (state.currentScheme === schemeName) {
            swatchContainer.style.border = '2px solid var(--ui-theme-color)';
            swatchContainer.style.background = 'rgba(0, 118, 112, 0.1)';
        }
        swatchContainer.title = schemeName;
        swatchContainer.onclick = () => applyColorScheme(schemeName);
        
        const bar = document.createElement('div');
        bar.style.display = 'flex';
        bar.style.width = '60px';
        bar.style.height = '24px';
        bar.style.border = '1px solid #999';
        bar.style.borderRadius = '4px';
        bar.style.overflow = 'hidden';
        
        colors.forEach(c => {
            const block = document.createElement('div');
            block.style.flex = '1';
            block.style.background = c;
            bar.appendChild(block);
        });
        
        const label = document.createElement('div');
        label.innerText = schemeName;
        label.className = 'ribbon-mini-label';
        label.style.fontSize = '9px';
        label.style.textAlign = 'center';
        label.style.marginTop = '2px';
        
        swatchContainer.appendChild(bar);
        swatchContainer.appendChild(label);
        container.appendChild(swatchContainer);
    });
}

function applyColorScheme(schemeName) {
    if (!colorSchemes[schemeName]) return;
    state.currentScheme = schemeName;
    
    // UI Feedback
    document.querySelectorAll('.scheme-swatch-container').forEach(c => {
        if (c.getAttribute('data-scheme-id') === schemeName) {
            c.style.border = '2px solid var(--ui-theme-color)';
            c.style.background = 'rgba(0, 118, 112, 0.1)';
        } else {
            c.style.border = '2px solid transparent';
            c.style.background = 'transparent';
        }
    });
    
    // Update all elements dynamically
    document.querySelectorAll('.pub-element').forEach(el => {
        applySingleElementScheme(el, schemeName);
    });

    syncSelectedFloatingColorOverlays();
    
    pushHistory();
}

function syncSelectedFloatingColorOverlays() {
    const selEl = (typeof state !== 'undefined' && state.selectedEl) ? state.selectedEl : null;
    const overlay = document.querySelector('.selected-overlay');
    if (!selEl || !overlay) return;
    if ((selEl.getAttribute('data-type') === 'smart-arrow' || selEl.querySelector('.smart-arrow-svg')) && typeof window.updateArrowTipOverlay === 'function') {
        window.updateArrowTipOverlay(overlay, selEl);
    }
    if (overlay.querySelector('.shape-control-overlay') && typeof window.updateShapeControlOverlay === 'function') {
        window.updateShapeControlOverlay(overlay, selEl);
    }
}

function applySingleElementScheme(el, schemeName) {
    if (!colorSchemes[schemeName]) return;
    const colors = colorSchemes[schemeName];
    
    const isShape = el.getAttribute('data-type') === 'shape' || el.getAttribute('data-type') === 'smart-arrow';
    const svgOuter = el.querySelector('svg .shape-path') || el.querySelector('svg g') || el.querySelector('svg');
    const content = el.querySelector('.element-content');
    const cssShape = content ? content.querySelector('div[style*="clip-path"]') : null;
    
    if (content) {
        const spans = content.querySelectorAll('span[data-scheme-text]');
        spans.forEach(span => {
            const idx = parseInt(span.getAttribute('data-scheme-text'));
            if (!isNaN(idx) && colors[idx]) span.style.color = colors[idx];
        });
        if (content.hasAttribute('data-scheme-text') || el.hasAttribute('data-scheme-text')) {
            const idx = parseInt(content.getAttribute('data-scheme-text') || el.getAttribute('data-scheme-text'));
            if (!isNaN(idx) && colors[idx]) content.style.color = colors[idx];
        }
    }
    
    if (el.hasAttribute('data-scheme-fill')) {
        const idx = parseInt(el.getAttribute('data-scheme-fill'));
        if (!isNaN(idx) && colors[idx]) {
            if (isShape && svgOuter && svgOuter.querySelector) {
                svgOuter.setAttribute('fill', colors[idx]);
                const paths = svgOuter.querySelectorAll('*');
                if (paths.length) {
                    paths.forEach(p => {
                        if (p.getAttribute('data-shape-overlay') === 'shade') return;
                        if (p.getAttribute('fill') === 'none' || p.getAttribute('fill') === 'transparent') return;
                        p.setAttribute('fill', colors[idx]);
                    });
                }
            } else if (isShape && cssShape) {
                cssShape.style.background = colors[idx];
            } else if (content) {
                content.style.background = colors[idx];
            }
        }
    }
    
    if (el.hasAttribute('data-scheme-stroke')) {
        const idx = parseInt(el.getAttribute('data-scheme-stroke'));
        if (!isNaN(idx) && colors[idx]) {
            if (isShape && svgOuter && svgOuter.querySelector) {
                svgOuter.setAttribute('stroke', colors[idx]);
                const paths = svgOuter.querySelectorAll('*');
                if (paths.length) {
                    paths.forEach(p => {
                        if (p.getAttribute('data-shape-overlay') === 'shade') return;
                        if (p.getAttribute('stroke') === 'none') return;
                        p.setAttribute('stroke', colors[idx]);
                    });
                }
            } else if (isShape && cssShape) {
                cssShape.style.border = `2px solid ${colors[idx]}`;
            } else if (content) {
                content.style.borderColor = colors[idx];
                if (!content.style.borderStyle || content.style.borderStyle === 'none') {
                    content.style.borderStyle = 'solid';
                    content.style.borderWidth = '1px';
                }
            }
        }
    }

    if (typeof state !== 'undefined' && state.selectedEl === el) {
        syncSelectedFloatingColorOverlays();
    }
}

// --- BORDERS ---
function resolveEffectivePageBorderStyle(pageData, pageIndex, pagesList) {
    const pages = Array.isArray(pagesList) ? pagesList : ((typeof state !== 'undefined' && state && Array.isArray(state.pages)) ? state.pages : []);
    const ownStyle = (pageData && pageData.borderStyle && pageData.borderStyle !== 'none') ? String(pageData.borderStyle) : '';
    if (ownStyle) {
        return { style: ownStyle, isMasterInherited: false };
    }
    const hasMaster = (typeof state !== 'undefined' && state && !!state.hasMasterPage);
    if (hasMaster && pageIndex !== 0 && pages.length > 0 && !(pageData && pageData.ignoreMasterPage)) {
        const masterStyle = (pages[0] && pages[0].borderStyle && pages[0].borderStyle !== 'none') ? String(pages[0].borderStyle) : '';
        if (masterStyle) {
            return { style: masterStyle, isMasterInherited: true };
        }
    }
    return { style: 'none', isMasterInherited: false };
}
window.resolveEffectivePageBorderStyle = resolveEffectivePageBorderStyle;

function applyPageBorderStylesToElement(div, type, bounds) {
    if (!div) return;
    if (!type) type = 'none';
    div.setAttribute('data-style', type);
    const posCss = bounds
        ? `position: absolute; left: ${bounds.left}px; top: ${bounds.top}px; width: ${bounds.width}px; height: ${bounds.height}px;`
        : 'position: absolute; inset: 0; width: 100%; height: 100%;';
    div.style.cssText = `${posCss} pointer-events: none; z-index: 2500; box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact;`;
    div.innerHTML = '';

    if (type === 'none') return;

    if (type.startsWith('fancy-')) {
        if (type === 'fancy-deco') {
            div.style.border = '15px solid #333';
            const inner = document.createElement('div');
            inner.className = 'op-page-border-inner';
            inner.style.cssText = 'position:absolute; inset:3px; border:2px dashed #333; box-sizing:border-box; pointer-events:none; -webkit-print-color-adjust:exact; print-color-adjust:exact;';
            div.appendChild(inner);
        } else if (type === 'fancy-cert') {
            div.style.border = '20px solid #d4af37';
            div.style.borderImage = 'linear-gradient(to bottom right, #b8860b, #ffd700, #b8860b) 1';
            const inner = document.createElement('div');
            inner.className = 'op-page-border-inner';
            inner.style.cssText = 'position:absolute; inset:5px; border:2px solid #b8860b; box-sizing:border-box; pointer-events:none; -webkit-print-color-adjust:exact; print-color-adjust:exact;';
            div.appendChild(inner);
        } else if (type === 'fancy-double') {
            div.style.border = 'double 10px #000';
            const inner = document.createElement('div');
            inner.className = 'op-page-border-inner';
            inner.style.cssText = 'position:absolute; inset:3px; border:double 4px #000; box-sizing:border-box; pointer-events:none; -webkit-print-color-adjust:exact; print-color-adjust:exact;';
            div.appendChild(inner);
        } else if (type === 'fancy-antique') {
            div.style.border = '10px double #5d4037';
            const c = document.createElement('div');
            c.className = 'op-page-border-inner';
            c.style.cssText = 'position:absolute; inset:5px; border: 2px solid #5d4037; border-radius: 10px; box-sizing:border-box; pointer-events:none; -webkit-print-color-adjust:exact; print-color-adjust:exact;';
            div.appendChild(c);
        } else if (type === 'fancy-modern') {
            div.style.border = '20px solid #2c3e50';
            div.style.borderBottom = '40px solid #2c3e50';
        } else if (type === 'fancy-floral') {
            div.style.border = '5px solid green';
            const tl = document.createElement('div'); tl.innerText = '🌿'; tl.style.cssText = 'position:absolute; top:-15px; left:-15px; font-size:40px; line-height:1;';
            const tr = document.createElement('div'); tr.innerText = '🌿'; tr.style.cssText = 'position:absolute; top:-15px; right:-15px; font-size:40px; line-height:1; transform:scaleX(-1);';
            const bl = document.createElement('div'); bl.innerText = '🌿'; bl.style.cssText = 'position:absolute; bottom:-15px; left:-15px; font-size:40px; line-height:1; transform:scaleY(-1);';
            const br = document.createElement('div'); br.innerText = '🌿'; br.style.cssText = 'position:absolute; bottom:-15px; right:-15px; font-size:40px; line-height:1; transform:scale(-1);';
            div.appendChild(tl); div.appendChild(tr); div.appendChild(bl); div.appendChild(br);
        }
    } else if (!type.startsWith('borderart:')) {
        div.style.border = '2px ' + type + ' #333';
    }
}
window.applyPageBorderStylesToElement = applyPageBorderStylesToElement;

function createSingleRegionBorderNode(borderStyle, w, h, leftOffset) {
    if (!borderStyle || borderStyle === 'none') return null;
    if (borderStyle.startsWith('borderart:')) {
        if (!window.BorderArtEngine) return null;
        const parts = borderStyle.split(':');
        const artId = parts[1] || 'santas';
        const preset = window.BorderArtEngine.getPresetById(artId);
        if (!preset) return null;
        const size = parseInt(parts[2], 10) || 32;
        const inset = parts[3] !== undefined ? parseInt(parts[3], 10) : 15;
        const bDiv = document.createElement('div');
        bDiv.id = 'native-border-art-border';
        bDiv.className = 'pub-element';
        bDiv.setAttribute('data-type', 'shape');
        bDiv.setAttribute('data-is-border', 'true');
        bDiv.style.cssText = `position: absolute; left: ${leftOffset || 0}px; top: 0px; width: ${w}px; height: ${h}px; z-index: 1; pointer-events: none; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important;`;
        bDiv.innerHTML = `<div class="element-content" style="width:100%; height:100%; position:absolute; inset:0; pointer-events:none;">${window.BorderArtEngine.generateTilesHTML(preset, w, h, size, inset)}</div>`;
        return bDiv;
    }

    const bDiv = document.createElement('div');
    bDiv.className = 'page-border-container';
    applyPageBorderStylesToElement(bDiv, borderStyle);
    return bDiv;
}
window.createSingleRegionBorderNode = createSingleRegionBorderNode;

function createPrintPageBorderNodes(pageData, pageIndex, pagesList, pageW, pageH) {
    const nodes = [];
    const pW = parseFloat(pageW || (pageData && pageData.width)) || 794;
    const pH = parseFloat(pageH || (pageData && pageData.height)) || 1123;

    if (pageData && (pageData._bookletHalves || pageData._spreadExportHalves)) {
        const halves = pageData._bookletHalves || pageData._spreadExportHalves;
        const halfW = parseFloat(halves.singleW) || (pW / 2);
        const defs = [
            { side: 'left', left: 0, meta: halves.left },
            { side: 'right', left: halfW, meta: halves.right }
        ];
        defs.forEach(def => {
            const halfContainer = document.createElement('div');
            halfContainer.className = `booklet-half-page booklet-half-${def.side}`;
            halfContainer.style.cssText = `position: absolute; left: ${def.left}px; top: 0px; width: ${halfW}px; height: ${pH}px; pointer-events: none; z-index: 2500; box-sizing: border-box; overflow: hidden; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important;`;
            const halfBorderStyle = (def.meta && def.meta.borderStyle && def.meta.borderStyle !== 'none') ? def.meta.borderStyle : 'none';
            if (halfBorderStyle !== 'none') {
                const innerNode = createSingleRegionBorderNode(halfBorderStyle, halfW, pH, 0);
                if (innerNode) halfContainer.appendChild(innerNode);
            }
            if (def.meta && def.meta.borderWrapperHtml) {
                halfContainer.insertAdjacentHTML('beforeend', def.meta.borderWrapperHtml);
            }
            if (halfContainer.children.length > 0) {
                nodes.push(halfContainer);
            }
        });
        return nodes;
    }

    if (pageData && (pageData._spreadLeftPageMeta || pageData._spreadRightPageMeta)) {
        const halfW = pW / 2;
        const spreadDefs = [
            { side: 'left', left: 0, meta: pageData._spreadLeftPageMeta || {} },
            { side: 'right', left: halfW, meta: pageData._spreadRightPageMeta || null }
        ];
        spreadDefs.forEach(def => {
            if (!def.meta) return;
            const resolved = resolveEffectivePageBorderStyle(def.meta, pageIndex, pagesList);
            if (resolved.style && resolved.style !== 'none') {
                const halfContainer = document.createElement('div');
                halfContainer.className = `booklet-half-page booklet-half-${def.side}`;
                halfContainer.style.cssText = `position: absolute; left: ${def.left}px; top: 0px; width: ${halfW}px; height: ${pH}px; pointer-events: none; z-index: 2500; box-sizing: border-box; overflow: hidden; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important;`;
                const innerNode = createSingleRegionBorderNode(resolved.style, halfW, pH, 0);
                if (innerNode) {
                    halfContainer.appendChild(innerNode);
                    nodes.push(halfContainer);
                }
            }
        });
        if (nodes.length > 0) return nodes;
    }

    const resolved = resolveEffectivePageBorderStyle(pageData, pageIndex, pagesList);
    if (resolved.style && resolved.style !== 'none') {
        const node = createSingleRegionBorderNode(resolved.style, pW, pH, 0);
        if (node) nodes.push(node);
    }

    if (pageData && pageData.borderWrapperHtml) {
        const wrapHost = document.createElement('div');
        wrapHost.innerHTML = pageData.borderWrapperHtml;
        Array.from(wrapHost.children).forEach(ch => nodes.push(ch));
    }

    return nodes;
}
window.createPrintPageBorderNodes = createPrintPageBorderNodes;

function setPageBorder(type, doPush = true) {
    if (!type) type = 'none';
    const div = document.getElementById('page-border');
    if (!div) return;
    div.removeAttribute('data-master-inherited');

    if (type === 'none') { 
        applyPageBorderStylesToElement(div, 'none');
        if (window.BorderArtEngine) window.BorderArtEngine.updateActiveUI(null);
        const ba = document.getElementById('native-border-art-border');
        if (ba) ba.remove();
        if (doPush) pushHistory(); 
        return; 
    }

    const oldBa = document.getElementById('native-border-art-border');
    if (oldBa && !type.startsWith('borderart:')) oldBa.remove();

    if (type.startsWith('borderart:')) {
        applyPageBorderStylesToElement(div, 'none');
        div.setAttribute('data-style', type);
        if (window.BorderArtEngine && typeof window.BorderArtEngine.renderPageBorder === 'function') {
            window.BorderArtEngine.renderPageBorder(div, type);
        }
        const b = document.getElementById('native-blueprint-border');
        if (b) b.remove();
        if (doPush) pushHistory();
        return;
    }

    applyPageBorderStylesToElement(div, type);

    const dd = document.getElementById('border-dropdown');
    if (dd) dd.style.display = 'none';
    if (doPush) pushHistory();
}


function initWordArt() {
    const grid = document.getElementById('wordart-grid');
    for(let i=1; i<=60; i++) {
        const item = document.createElement('div');
        item.className = 'gallery-item';
        item.style.height = '40px'; 
        item.innerHTML = `<div class="wa-text wa-style-${i}" style="font-size:24px;">Aa</div>`;
        item.onclick = () => {
            const el = createWrapper(`<div class="wa-wrapper"><div class="wa-text wa-style-${i}">Word Art</div></div>`);
            document.getElementById('wordart-modal').style.display = 'none';
            setTimeout(() => syncWordArt(el), 10); // NEW: Instantly format it!
        };
        grid.appendChild(item);
    }
}


const UI_THEMES = {
    'Publisher / Classic (Teal)': { primary: '#007670', dark: '#005a55', hue: '0deg', grayscale: '0%' },
    'OneDrive / Ocean (Blue)': { primary: '#0078d4', dark: '#005a9e', hue: '40deg', grayscale: '0%' },
    'Sunset (Orange)': { primary: '#ff6600', dark: '#cc5200', hue: '180deg', grayscale: '0%' },
    'Midnight Dark': { primary: '#2b2b2b', dark: '#1f1f1f', hue: '0deg', grayscale: '100%' },
    'Forest Green': { primary: '#2e7d32', dark: '#1b5e20', hue: '-45deg', grayscale: '0%' },
    'Word (Blue)': { primary: '#2b579a', dark: '#1e3f70', hue: '40deg', grayscale: '0%' },
    'Excel (Green)': { primary: '#217346', dark: '#175031', hue: '-35deg', grayscale: '0%' },
    'PowerPoint (Orange)': { primary: '#b7472a', dark: '#8f3721', hue: '195deg', grayscale: '0%' },
    'Outlook (Light Blue)': { primary: '#0072c6', dark: '#005494', hue: '30deg', grayscale: '0%' },
    'Outlook Classic (Orange)': { primary: '#e87722', dark: '#b35917', hue: '190deg', grayscale: '0%' },
    'OneNote (Purple)': { primary: '#7719aa', dark: '#521075', hue: '100deg', grayscale: '0%' },
    'Teams (Purple)': { primary: '#6264a7', dark: '#464775', hue: '65deg', grayscale: '0%' },
    'Access (Maroon)': { primary: '#a4373a', dark: '#7a292b', hue: '180deg', grayscale: '0%' },
    'SharePoint (Cyan)': { primary: '#038387', dark: '#025f61', hue: '5deg', grayscale: '0%' },
    'Visio / To Do (Navy Blue)': { primary: '#3955a3', dark: '#26396e', hue: '55deg', grayscale: '0%' },
    'Project (Dark Green)': { primary: '#31752f', dark: '#214f20', hue: '-60deg', grayscale: '0%' },
    'Forms / Sway (Teal)': { primary: '#008272', dark: '#005f53', hue: '5deg', grayscale: '0%' },
    'Planner (Green)': { primary: '#137859', dark: '#0d5740', hue: '-15deg', grayscale: '0%' },
    'Stream (Pink)': { primary: '#c5093b', dark: '#8f0529', hue: '170deg', grayscale: '0%' },
    'Loop (Purple-Blue)': { primary: '#5c40d1', dark: '#422c9c', hue: '75deg', grayscale: '0%' },
    'Twitch (Pink)': { primary: '#9146ff', dark: '#772ce8', hue: '90deg', grayscale: '0%' },
    'YouTube (Red)': { primary: '#ff0000', dark: '#cc0000', hue: '175deg', grayscale: '0%' },
    'Spotify (Green)': { primary: '#1db954', dark: '#1aa34a', hue: '-45deg', grayscale: '0%' },
    'Discord (Blurple)': { primary: '#5865f2', dark: '#4752c4', hue: '50deg', grayscale: '0%' },
    'Slack (Aubergine)': { primary: '#4a154b', dark: '#350d36', hue: '120deg', grayscale: '0%' },
    'Reddit (Orange)': { primary: '#FF4500', dark: '#CC3700', hue: '180deg', grayscale: '0%' },
    'LinkedIn (Blue)': { primary: '#0077b5', dark: '#005885', hue: '40deg', grayscale: '0%' },
    'Netflix (Red)': { primary: '#E50914', dark: '#B20710', hue: '170deg', grayscale: '0%' },
    'Dropbox (Blue)': { primary: '#0061FF', dark: '#0047BA', hue: '50deg', grayscale: '0%' },
    'GitHub (Dark)': { primary: '#24292e', dark: '#1b1f23', hue: '0deg', grayscale: '100%' },
    'WhatsApp (Green)': { primary: '#25D366', dark: '#1da851', hue: '-30deg', grayscale: '0%' },
    'Notion (Minimalist Black)': { primary: '#191919', dark: '#000000', hue: '0deg', grayscale: '100%' },
    'Stripe (Blurple)': { primary: '#635BFF', dark: '#4B45C6', hue: '60deg', grayscale: '0%' },
    'Canva (Cyan)': { primary: '#00C4CC', dark: '#00999E', hue: '10deg', grayscale: '0%' },
    'AWS (Orange)': { primary: '#FF9900', dark: '#CC7A00', hue: '190deg', grayscale: '0%' },
    'Jira (Blue)': { primary: '#0052CC', dark: '#003E99', hue: '45deg', grayscale: '0%' },
    'Asana (Coral)': { primary: '#FC636B', dark: '#D6454F', hue: '160deg', grayscale: '0%' },
    'HubSpot (Coral/Orange)': { primary: '#FF7A59', dark: '#C95D42', hue: '180deg', grayscale: '0%' },
    'Salesforce (Cloud Blue)': { primary: '#00A1E0', dark: '#00729E', hue: '40deg', grayscale: '0%' },
    'Trello (Board Blue)': { primary: '#0079BF', dark: '#005A8F', hue: '45deg', grayscale: '0%' },
    'Twilio (Red)': { primary: '#F22F46', dark: '#B32031', hue: '170deg', grayscale: '0%' },
    'Vimeo (Light Blue)': { primary: '#1AB7EA', dark: '#108BB3', hue: '35deg', grayscale: '0%' },
    'Steam (Dark Blue/Grey)': { primary: '#171A21', dark: '#0C0E12', hue: '0deg', grayscale: '100%' },
    'Android (Green)': { primary: '#3DDC84', dark: '#28A760', hue: '-45deg', grayscale: '0%' },
    'Apple Music (Pink)': { primary: '#FA243C', dark: '#C41A2D', hue: '160deg', grayscale: '0%' },
    'Behance (Blue)': { primary: '#1769FF', dark: '#1251C4', hue: '40deg', grayscale: '0%' },
    'Dribbble (Pink)': { primary: '#EA4C89', dark: '#B53969', hue: '150deg', grayscale: '0%' },
    'Evernote (Green)': { primary: '#00A82D', dark: '#007A20', hue: '-20deg', grayscale: '0%' },
    'Facebook (Blue)': { primary: '#1877F2', dark: '#115CBF', hue: '40deg', grayscale: '0%' },
    'Figma (Dark)': { primary: '#2C2D33', dark: '#1E1F24', hue: '0deg', grayscale: '100%' },
    'Firefox (Orange)': { primary: '#FF7139', dark: '#CC562A', hue: '185deg', grayscale: '0%' },
    'Flickr (Pink)': { primary: '#FF0084', dark: '#CC0069', hue: '150deg', grayscale: '0%' },
    'Foursquare (Pink)': { primary: '#F94877', dark: '#C2385C', hue: '150deg', grayscale: '0%' },
    'GitLab (Orange)': { primary: '#FC6D26', dark: '#C9551E', hue: '185deg', grayscale: '0%' },
    'Google (Blue)': { primary: '#4285F4', dark: '#3063B8', hue: '45deg', grayscale: '0%' },
    'Hulu (Green)': { primary: '#1CE783', dark: '#15AD62', hue: '-50deg', grayscale: '0%' },
    'IBM (Blue)': { primary: '#0530AD', dark: '#04227A', hue: '50deg', grayscale: '0%' },
    'Intel (Blue)': { primary: '#0071C5', dark: '#005494', hue: '40deg', grayscale: '0%' },
    'Intercom (Blue)': { primary: '#286EF1', dark: '#1E52B5', hue: '40deg', grayscale: '0%' },
    'Kickstarter (Green)': { primary: '#05CE78', dark: '#049E5C', hue: '-40deg', grayscale: '0%' },
    'Last.fm (Red)': { primary: '#D51007', dark: '#A30C05', hue: '170deg', grayscale: '0%' },
    'Lyft (Pink)': { primary: '#FF00BF', dark: '#CC0098', hue: '130deg', grayscale: '0%' },
    'Medium (Green)': { primary: '#02B875', dark: '#018A58', hue: '-20deg', grayscale: '0%' },
    'Messenger (Blue)': { primary: '#0084FF', dark: '#0064C2', hue: '35deg', grayscale: '0%' },
    'Oracle (Red)': { primary: '#F80000', dark: '#BD0000', hue: '170deg', grayscale: '0%' },
    'Patreon (Coral)': { primary: '#FF424D', dark: '#C7323A', hue: '170deg', grayscale: '0%' },
    'PayPal (Blue)': { primary: '#00457C', dark: '#00335C', hue: '40deg', grayscale: '0%' },
    'Pinterest (Red)': { primary: '#E60023', dark: '#B0001B', hue: '170deg', grayscale: '0%' },
    'Quora (Red)': { primary: '#B92B27', dark: '#8C201D', hue: '175deg', grayscale: '0%' },
    'Shopify (Green)': { primary: '#96BF48', dark: '#739437', hue: '-60deg', grayscale: '0%' },
    'Snapchat (Gold)': { primary: '#FFCC00', dark: '#CCA300', hue: '210deg', grayscale: '0%' },
    'SoundCloud (Orange)': { primary: '#FF5500', dark: '#CC4400', hue: '180deg', grayscale: '0%' },
    'Square (Gray)': { primary: '#3E4348', dark: '#2E3236', hue: '0deg', grayscale: '100%' },
    'Strava (Orange)': { primary: '#FC4C02', dark: '#C23A01', hue: '180deg', grayscale: '0%' },
    'Tesla (Red)': { primary: '#E31937', dark: '#AB1329', hue: '170deg', grayscale: '0%' },
    'TikTok (Magenta)': { primary: '#FE0050', dark: '#C2003D', hue: '160deg', grayscale: '0%' },
    'Tumblr (Dark Blue)': { primary: '#35465C', dark: '#253140', hue: '30deg', grayscale: '0%' },
    'Venmo (Blue)': { primary: '#008CFF', dark: '#006BCC', hue: '35deg', grayscale: '0%' },
    'Visa (Blue)': { primary: '#1A1F71', dark: '#12154F', hue: '50deg', grayscale: '0%' },
    'Windows 11 (Blue)': { primary: '#0078D4', dark: '#005A9E', hue: '35deg', grayscale: '0%' },
    'Xbox (Green)': { primary: '#107C10', dark: '#0C590C', hue: '-15deg', grayscale: '0%' },
    'Yahoo (Purple)': { primary: '#410093', dark: '#30006E', hue: '80deg', grayscale: '0%' },
    'Yelp (Red)': { primary: '#D32323', dark: '#9E1A1A', hue: '170deg', grayscale: '0%' },
    'Zillow (Blue)': { primary: '#006AFF', dark: '#0050C2', hue: '40deg', grayscale: '0%' },
    'Airbnb (Coral)': { primary: '#FF5A5F', dark: '#CC484C', hue: '170deg', grayscale: '0%' },
    'AMD (Red)': { primary: '#ED1C24', dark: '#BD161D', hue: '170deg', grayscale: '0%' },
    'Blogger (Orange)': { primary: '#F57D00', dark: '#C46400', hue: '185deg', grayscale: '0%' },
    'Buzzfeed (Red)': { primary: '#EE3322', dark: '#BE291B', hue: '175deg', grayscale: '0%' },
    'Cisco (Blue)': { primary: '#049FD9', dark: '#037FA6', hue: '35deg', grayscale: '0%' },
    'Dell (Blue)': { primary: '#0076CE', dark: '#005EA3', hue: '40deg', grayscale: '0%' },
    'Dominos (Blue)': { primary: '#006491', dark: '#004F73', hue: '40deg', grayscale: '0%' },
    'Duolingo (Green)': { primary: '#58CC02', dark: '#46A302', hue: '-45deg', grayscale: '0%' },
    'Etsy (Orange)': { primary: '#F1641E', dark: '#C25018', hue: '185deg', grayscale: '0%' },
    'Fitbit (Teal)': { primary: '#00B0B9', dark: '#008C94', hue: '10deg', grayscale: '0%' },
    'Garmin (Blue)': { primary: '#007CC3', dark: '#00639C', hue: '40deg', grayscale: '0%' },
    'HP (Blue)': { primary: '#0096D6', dark: '#0078AB', hue: '35deg', grayscale: '0%' },
    'IKEA (Blue)': { primary: '#0051BA', dark: '#004194', hue: '50deg', grayscale: '0%' },
    'MacOS (Aqua)': { primary: '#007AFF', dark: '#0062CC', hue: '45deg', grayscale: '0%' },
    'Nintendo (Red)': { primary: '#E60012', dark: '#B8000E', hue: '170deg', grayscale: '0%' },
    'Nokia (Blue)': { primary: '#124191', dark: '#0E3473', hue: '50deg', grayscale: '0%' },
    'PlayStation (Blue)': { primary: '#003791', dark: '#002C73', hue: '55deg', grayscale: '0%' },
    'Samsung (Blue)': { primary: '#1428A0', dark: '#102080', hue: '55deg', grayscale: '0%' },
    'Twitter (Blue)': { primary: '#1DA1F2', dark: '#1781C2', hue: '40deg', grayscale: '0%' },
    'Ubuntu (Orange)': { primary: '#E95420', dark: '#BA431A', hue: '185deg', grayscale: '0%' },
    'Zoom (Blue)': { primary: '#2D8CFF', dark: '#2470CC', hue: '45deg', grayscale: '0%' }
};

window.toggleDarkMode = function(forceState) {
    const isDark = forceState !== undefined ? forceState : !document.body.classList.contains('dark-mode');
    if (isDark) {
        document.documentElement.classList.add('dark-mode');
        document.body.classList.add('dark-mode');
        document.getElementById('dark-mode-switch').style.background = 'var(--ui-theme-color)';
        document.getElementById('dark-mode-knob').style.left = '13px';
        document.getElementById('dark-mode-icon').className = 'fas fa-moon';
        localStorage.setItem('openPublisherDarkMode', 'true');
    } else {
        document.documentElement.classList.remove('dark-mode');
        document.body.classList.remove('dark-mode');
        document.getElementById('dark-mode-switch').style.background = '#ccc';
        document.getElementById('dark-mode-knob').style.left = '1px';
        document.getElementById('dark-mode-icon').className = 'far fa-moon';
        localStorage.setItem('openPublisherDarkMode', 'false');
    }
    
    // Force rulers to immediately redraw with the new CSS theme colors
    if (typeof window.syncRulers === 'function') {
        setTimeout(window.syncRulers, 10);
    }
};

document.addEventListener('DOMContentLoaded', () => {
    const savedDarkMode = localStorage.getItem('openPublisherDarkMode');
    if (savedDarkMode === 'true') {
        setTimeout(() => window.toggleDarkMode(true), 100);
    }
});

const FULL_TRANSLATED_UI_THEMES = new Set([
    'Publisher / Classic (Teal)',
    'OneDrive / Ocean (Blue)',
    'Sunset (Orange)',
    'Midnight Dark',
    'Forest Green'
]);

function escapeUiThemeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

window.buildUiThemeLabelHtml = function(themeName) {
    const raw = String(themeName || '');
    if (FULL_TRANSLATED_UI_THEMES.has(raw)) {
        return escapeUiThemeHtml(raw);
    }
    const m = raw.match(/^(.+?)\s+\(([^()]+)\)$/);
    if (!m) {
        return `<span data-no-i18n="true">${escapeUiThemeHtml(raw)}</span>`;
    }
    const brandPart = m[1];
    const colorDesc = m[2].trim();
    if (brandPart.endsWith(' Classic')) {
        const prefix = brandPart.slice(0, -' Classic'.length);
        return `<span data-no-i18n="true">${escapeUiThemeHtml(prefix)}</span> <span class="op-theme-classic-label">Classic</span> (<span class="op-theme-color-label">${escapeUiThemeHtml(colorDesc)}</span>)`;
    }
    return `<span data-no-i18n="true">${escapeUiThemeHtml(brandPart)}</span> (<span class="op-theme-color-label">${escapeUiThemeHtml(colorDesc)}</span>)`;
};

window.renderUiThemeLabelInto = function(el, themeName) {
    if (!el) return;
    el.innerHTML = window.buildUiThemeLabelHtml(themeName);
    if (window.OPI18n && typeof window.OPI18n.translateSubtree === 'function') {
        window.OPI18n.translateSubtree(el);
    }
};

window.applyTheme = function(themeName) {
    // Legacy theme mapping
    if (themeName === 'Classic Teal' || themeName === 'Publisher (Teal)') themeName = 'Publisher / Classic (Teal)';
    if (themeName === 'Ocean Blue' || themeName === 'OneDrive (Blue)') themeName = 'OneDrive / Ocean (Blue)';
    if (themeName === 'Sunset Orange') themeName = 'Sunset (Orange)';
    if (themeName === 'Visio (Navy)' || themeName === 'To Do (Blue)') themeName = 'Visio / To Do (Navy Blue)';
    if (themeName === 'Forms (Teal)' || themeName === 'Sway (Teal)') themeName = 'Forms / Sway (Teal)';
    if (themeName === 'Twitch (Purple)') themeName = 'Twitch (Pink)';
    if (themeName === 'Forms (Teal)' || themeName === 'Sway (Teal)') themeName = 'Forms / Sway (Teal)';

    if (!UI_THEMES[themeName]) return;
    const theme = UI_THEMES[themeName];
    document.documentElement.style.setProperty('--ui-theme-color', theme.primary);
    document.documentElement.style.setProperty('--ui-theme-dark', theme.dark);
    document.documentElement.style.setProperty('--ui-theme-hue-shift', theme.hue);
    document.documentElement.style.setProperty('--ui-theme-grayscale', theme.grayscale);

    const hex = theme.primary.replace('#', '');
    const r = parseInt(hex.substr(0, 2), 16);
    const g = parseInt(hex.substr(2, 2), 16);
    const b = parseInt(hex.substr(4, 2), 16);
    const yiq = ((r * 299) + (g * 587) + (b * 114)) / 1000;
    
    // W3C recommended threshold for switching text color is 128. We use 130 to catch moderately bright colors.
    if (yiq >= 130) {
        document.documentElement.classList.add('bright-theme');
        document.documentElement.classList.remove('dark-ui-theme');
        document.body.classList.add('bright-theme');
        document.body.classList.remove('dark-ui-theme');
    } else if (yiq < 60) {
        document.documentElement.classList.remove('bright-theme');
        document.documentElement.classList.add('dark-ui-theme');
        document.body.classList.remove('bright-theme');
        document.body.classList.add('dark-ui-theme');
    } else {
        document.documentElement.classList.remove('bright-theme');
        document.documentElement.classList.remove('dark-ui-theme');
        document.body.classList.remove('bright-theme');
        document.body.classList.remove('dark-ui-theme');
    }

    localStorage.setItem('opub_ui_theme', themeName);
    
    // Update theme selectors if they exist
    const lbl = document.getElementById('ribbon-theme-label');
    if (lbl) window.renderUiThemeLabelInto(lbl, themeName);
    
    const optTheme = document.getElementById('opt-theme');
    if (optTheme) window.renderUiThemeLabelInto(optTheme, themeName);
    
    // Re-render dropdown to update selected state UI
    if (typeof window.renderThemeDropdown === 'function') {
        window.renderThemeDropdown(themeName);
    }

    // Broadcast theme change to parent window / IPC listeners (e.g., Electron, WebViews)
    try {
        window.postMessage({ type: 'OP_THEME_UPDATE', themeName: themeName, theme: theme }, '*');
    } catch(e) {}
};

window.renderThemeDropdown = function(activeTheme) {
    const themeDropdown = document.getElementById('ribbon-theme-dropdown');
    if (!themeDropdown) return;
    
    themeDropdown.innerHTML = Object.keys(UI_THEMES).map(t => {
        const isSelected = t === activeTheme;
        const circleStyle = isSelected 
            ? `width: 14px; height: 14px; border-radius: 50%; background: ${UI_THEMES[t].primary}; box-shadow: 0 0 0 1px white, 0 0 0 2px ${UI_THEMES[t].dark}; margin-right: 10px; flex-shrink: 0;`
            : `width: 14px; height: 14px; border-radius: 50%; background: ${UI_THEMES[t].primary}; margin-right: 10px; flex-shrink: 0;`;
        
        const selectedClass = isSelected ? ' theme-item-selected' : '';
        const checkIcon = isSelected ? '<span class="theme-item-check">&#10003;</span>' : '';

        const safeJsArg = t.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        const labelHtml = window.buildUiThemeLabelHtml(t);

        return `
            <div class="dropdown-item${selectedClass}" onclick="window.selectTheme('${safeJsArg}')">
                <div style="${circleStyle}"></div>
                <span class="theme-item-label" style="flex-grow: 1;">${labelHtml}</span>
                ${checkIcon}
            </div>
        `;
    }).join('');
    if (window.OPI18n && typeof window.OPI18n.translateSubtree === 'function') {
        window.OPI18n.translateSubtree(themeDropdown);
    }
};

// Apply saved theme on load
document.addEventListener('DOMContentLoaded', () => {

    const savedTheme = localStorage.getItem('opub_ui_theme');
    // Map legacy saved theme to new group name
    let activeTheme = savedTheme;
    if (activeTheme === 'Classic Teal' || activeTheme === 'Publisher (Teal)') activeTheme = 'Publisher / Classic (Teal)';
    if (activeTheme === 'Ocean Blue' || activeTheme === 'OneDrive (Blue)') activeTheme = 'OneDrive / Ocean (Blue)';
    if (activeTheme === 'Sunset Orange') activeTheme = 'Sunset (Orange)';
    if (activeTheme === 'Visio (Navy)' || activeTheme === 'To Do (Blue)') activeTheme = 'Visio / To Do (Navy Blue)';
    if (activeTheme === 'Forms (Teal)' || activeTheme === 'Sway (Teal)') activeTheme = 'Forms / Sway (Teal)';

    if (activeTheme && UI_THEMES[activeTheme]) {
        window.applyTheme(activeTheme);
    } else {
        window.applyTheme('Publisher / Classic (Teal)');
    }
});

window.toggleThemeDropdown = function(btn) {
    const m = document.getElementById('ribbon-theme-dropdown');
    const isBlock = m.style.display === 'block';
    document.querySelectorAll('.dropdown-menu').forEach(d => d.style.display = 'none');
    if (!isBlock) {
        const r = btn.getBoundingClientRect();
        const vw = window.innerWidth || document.documentElement.clientWidth;
        const vh = window.innerHeight || document.documentElement.clientHeight;
        m.style.position = 'fixed';
        m.style.zIndex = '1000050';
        m.style.display = 'block';
        const dropW = m.offsetWidth || 220;
        const spaceBelow = vh - r.bottom - 12;
        const spaceAbove = r.top - 12;
        let maxH = 400;
        let topPos = r.bottom + 5;
        if (spaceBelow < 220 && spaceAbove > spaceBelow) {
            maxH = Math.min(400, Math.max(160, spaceAbove));
            m.style.maxHeight = maxH + 'px';
            const actualH = Math.min(m.scrollHeight || maxH, maxH);
            topPos = Math.max(8, r.top - actualH - 5);
        } else {
            maxH = Math.min(400, Math.max(160, spaceBelow));
            m.style.maxHeight = maxH + 'px';
        }
        const leftPos = Math.max(8, Math.min(r.left, vw - dropW - 8));
        m.style.left = leftPos + 'px';
        m.style.top = topPos + 'px';
    }
};

window.selectTheme = function(themeName) {
    window.applyTheme(themeName);
    document.getElementById('ribbon-theme-dropdown').style.display = 'none';
};

