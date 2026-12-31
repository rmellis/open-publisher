// OpenPublisher Core Engine (v5.17.0)
/* --- GLOBAL STATE --- */
window.ribbonScrollInterval = null;
window.startRibbonScroll = (id, amount) => {
    const el = document.getElementById(id);
    if (!el) return;
    window.ribbonScrollInterval = setInterval(() => {
        el.scrollLeft += amount;
    }, 20);
};
window.stopRibbonScroll = () => {
    clearInterval(window.ribbonScrollInterval);
};

const _initialSavedUnit = (() => {
    try {
        const raw = typeof localStorage !== 'undefined' ? localStorage.getItem('opub_ruler_unit') : null;
        if (raw && raw.trim()) {
            const u = raw.trim().toLowerCase();
            if (u === 'in' || u === 'cm' || u === 'mm' || u === 'pt' || u === 'px') return u;
        }
    } catch (_) {}
    return null;
})();

const _initialResolvedUnit = _initialSavedUnit
    || (typeof window !== 'undefined' && window.UnitConversionService && typeof window.UnitConversionService.getActiveUnit === 'function'
        ? window.UnitConversionService.getActiveUnit()
        : 'cm');

const _hasUrlUnitOverride = (() => {
    try {
        if (typeof window !== 'undefined' && window.location && window.location.search) {
            const p = new URLSearchParams(window.location.search);
            return Boolean(p.get('unit') || p.get('units'));
        }
    } catch (_) {}
    return false;
})();

let state = {
    pages: [], 
    hasMasterPage: false,
    currentPageIndex: 0,
    isSpreadMode: false,
    coverPageAlone: true,
    zoom: 1.0,
    copiedData: null,
    selectedEl: null,
    dragMode: null,
    dragData: {},
    headersVisible: false,
    showHeaderFooterOnFirstPage: true,
    pageNumberFormat: 'page-n-of-total',
    fontScheme: null,
    spellCheck: (typeof localStorage !== 'undefined' && localStorage.getItem('opub_spellcheck') === 'false') ? false : true,
    grammarCheck: (typeof localStorage !== 'undefined' && localStorage.getItem('opub_grammarcheck') === 'false') ? false : true,
    history: [],
    historyIndex: -1,
    documentPassword: null,
    cropMode: false,
    lastRange: null, 
    isProgrammaticUpdate: false,
    snap: { grid: false, guides: true, objects: true },
    isGuidesLocked: false,
    currentScheme: 'Classic',
    documentProperties: { author: '', company: '', subject: '', keywords: '' },
    dpi: 96,
    unit: _initialResolvedUnit,
    rulerUnit: _initialResolvedUnit,
    _userExplicitRulerUnit: !!_initialSavedUnit && !_hasUrlUnitOverride,
    margins: { top: 48, right: 48, bottom: 48, left: 48 },
    marginsDpi: 96,
};
window.state = state;

const colorSchemes = {
    "Classic": ["#2C3E50", "#E74C3C", "#ECF0F1", "#3498DB", "#F1C40F"],
    "Oceanic": ["#0B3C5D", "#328CC1", "#1D2731", "#D9B310", "#F5F5F5"],
    "Sunset": ["#FF5E62", "#FF9966", "#FFD275", "#2C3E50", "#FFFFFF"],
    "Forest": ["#2E4600", "#486B00", "#A2C523", "#7D4427", "#F0F3BD"],
    "Berry": ["#4A154B", "#611F69", "#E01E5A", "#2BAC76", "#FFFFFF"],
    "Monochrome": ["#000000", "#333333", "#666666", "#999999", "#CCCCCC"],
    "Pastel": ["#FFB3BA", "#FFDFBA", "#FFFFBA", "#BAFFC9", "#BAE1FF"],
    "Neon": ["#FF00FF", "#00FFFF", "#00FF00", "#FFFF00", "#111111"],
    "Corporate": ["#003366", "#006699", "#3399CC", "#66B2FF", "#E6F2FF"],
    "Earth": ["#5C4033", "#8B5A2B", "#CD853F", "#DEB887", "#F5DEB3"],
    "Cyberpunk": ["#FCEE09", "#00FFF5", "#FF003C", "#711C91", "#133E7C"],
    "Vintage": ["#3B2F2F", "#A67C00", "#FCF6BA", "#B38728", "#FBF5B7"],
    "Minimal": ["#222831", "#393E46", "#00ADB5", "#EEEEEE", "#FFFFFF"],
    "Autumn": ["#C0392B", "#D35400", "#F39C12", "#F1C40F", "#2C3E50"],
    "Spring": ["#27AE60", "#2ECC71", "#F1C40F", "#E67E22", "#E74C3C"]
};
window.colorSchemes = colorSchemes;

const paper = document.getElementById('paper');
const floatToolbar = document.getElementById('float-toolbar');

/**
 * Validates and sanitizes a CSS background string for html2canvas backgroundColor option.
 * html2canvas requires a single valid CSS color string or null (transparent).
 * Passing image URLs, gradients, or compound background shorthand throws SyntaxError.
 */
window.sanitizeH2cBackgroundColor = function(bg, hasActiveTheme) {
    if (hasActiveTheme) return null;
    if (!bg || typeof bg !== 'string') return '#ffffff';
    const trimmed = bg.trim();
    if (!trimmed) return '#ffffff';
    if (trimmed.includes('url(') || trimmed.includes('gradient')) return null;
    if (/^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(trimmed)) return trimmed;
    if (/^(rgba?|hsla?)\s*\([^)]+\)$/i.test(trimmed)) return trimmed;
    if (/^[a-zA-Z]+$/.test(trimmed)) return trimmed;
    return null;
};

/**
 * Safely finds an image element belonging directly to the content of an element,
 * ignoring any internal border-art decoration thumbnail images.
 */
window.getElementContentImage = function(el) {
    if (!el || typeof el.querySelectorAll !== 'function') return null;
    const allImgs = Array.from(el.querySelectorAll('img')).filter(
        img => !img.closest('.element-border-art, .border-art-wrapper, #native-border-art-border')
    );
    if (allImgs.length === 0) return null;
    if (el.getAttribute && el.getAttribute('data-type') === 'image') return allImgs[0];
    // Do not treat multi-image grids or composite image+text cards as single raw image elements
    if (allImgs.length > 1) return null;
    const img = allImgs[0];
    const cleanText = (el.textContent || '').replace(/@import[^;]+;/g, '').trim();
    if (cleanText.length > 0 && !(img.parentElement && img.parentElement.classList.contains('element-content'))) {
        return null;
    }
    return img;
};

/**
 * Computes canonical spread groupings from a flat list of single pages.
 * When coverPageAlone is true (default), Page 1 sits solo on the right (recto),
 * interior pages pair [2|3], [4|5], ..., and an even final back cover sits solo on the left.
 */
window.buildSpreadGroups = function(pages, coverPageAlone = true) {
    if (!Array.isArray(pages) || pages.length === 0) return [];
    const soloCover = (coverPageAlone !== false);
    const groups = [];

    if (soloCover) {
        groups.push({
            spreadIndex: 0,
            leftIndex: null,
            rightIndex: 0,
            isSolo: true,
            isMaster: false,
            label: 'Page 1'
        });
        for (let i = 1; i < pages.length; i += 2) {
            if (i + 1 < pages.length) {
                groups.push({
                    spreadIndex: groups.length,
                    leftIndex: i,
                    rightIndex: i + 1,
                    isSolo: false,
                    isMaster: false,
                    label: `Pages ${i + 1}-${i + 2}`
                });
            } else {
                groups.push({
                    spreadIndex: groups.length,
                    leftIndex: i,
                    rightIndex: null,
                    isSolo: true,
                    isMaster: false,
                    label: `Page ${i + 1}`
                });
            }
        }
        return groups;
    }

    for (let i = 0; i < pages.length; i += 2) {
        if (i + 1 < pages.length) {
            groups.push({
                spreadIndex: groups.length,
                leftIndex: i,
                rightIndex: i + 1,
                isSolo: false,
                isMaster: false,
                label: `Pages ${i + 1}-${i + 2}`
            });
        } else {
            groups.push({
                spreadIndex: groups.length,
                leftIndex: i,
                rightIndex: null,
                isSolo: true,
                isMaster: false,
                label: `Page ${i + 1}`
            });
        }
    }
    return groups;
};

/**
 * Returns the 0-based spread index containing a given single page index.
 */
window.getSpreadIndexForPage = function(pageIndex, pageCount, coverPageAlone = true) {
    const count = parseInt(pageCount, 10) || 0;
    if (count <= 0) return 0;
    const rawIdx = parseInt(pageIndex, 10) || 0;
    const idx = Math.max(0, Math.min(count - 1, rawIdx));
    if (coverPageAlone !== false) {
        return idx === 0 ? 0 : 1 + Math.floor((idx - 1) / 2);
    }
    return Math.floor(idx / 2);
};

/**
 * Master-page-aware spread groups indexing directly into state.pages.
 */
window.getDocumentSpreadGroups = function(pages, hasMasterPage, coverPageAlone = true) {
    if (!Array.isArray(pages) || pages.length === 0) return [];
    const soloCover = (coverPageAlone !== false);
    if (!hasMasterPage) {
        return window.buildSpreadGroups(pages, soloCover);
    }
    const groups = [{
        spreadIndex: -1,
        leftIndex: 0,
        rightIndex: null,
        isSolo: true,
        isMaster: true,
        label: 'Master Page'
    }];
    const contentPages = pages.slice(1);
    const contentGroups = window.buildSpreadGroups(contentPages, soloCover);
    contentGroups.forEach(g => {
        groups.push({
            spreadIndex: g.spreadIndex,
            leftIndex: g.leftIndex === null ? null : g.leftIndex + 1,
            rightIndex: g.rightIndex === null ? null : g.rightIndex + 1,
            isSolo: g.isSolo,
            isMaster: false,
            label: g.label
        });
    });
    return groups;
};

window.getDocumentSpreadForPageIndex = function(pageIndex, pages, hasMasterPage, coverPageAlone = true) {
    const groups = window.getDocumentSpreadGroups(pages, hasMasterPage, coverPageAlone);
    if (groups.length === 0) return null;
    const idx = parseInt(pageIndex, 10) || 0;
    return groups.find(g => g.leftIndex === idx || g.rightIndex === idx) || groups[0];
};

window.isPaperPairedSpread = function(paperEl) {
    const p = paperEl || (typeof document !== 'undefined' ? document.getElementById('paper') : null);
    return !!(p && p.dataset && p.dataset.spreadPaired === 'true');
};

window.isLegacyMergedSpreadList = function(pages, hasMasterPage) {
    if (!Array.isArray(pages) || pages.length === 0) return false;
    const startIdx = hasMasterPage ? 1 : 0;
    for (let i = startIdx; i < pages.length; i++) {
        const pg = pages[i];
        if (!pg) continue;
        if (pg._spreadLeftPageMeta || pg._spreadRightPageMeta !== undefined || pg.isSpread === true) return true;
    }
    return false;
};

function cloneSpreadHalfMetaPage(meta, fallbackSpread, singleW, isRightSide) {
    const src = meta || fallbackSpread || {};
    const h = src.height || (fallbackSpread && fallbackSpread.height) || '1123px';
    const orient = src.orientation || (singleW >= parseFloat(h) ? 'landscape' : 'portrait');
    const out = {
        id: (meta && meta.id) ? meta.id : ((isRightSide || !fallbackSpread || !fallbackSpread.id) ? (Date.now() + Math.random()) : fallbackSpread.id),
        orientation: orient,
        ignoreMasterPage: !!src.ignoreMasterPage,
        ignoreBackground: !!src.ignoreBackground,
        watermark: src.watermark ? JSON.parse(JSON.stringify(src.watermark)) : null,
        width: singleW + 'px',
        height: h,
        dpi: src.dpi || (fallbackSpread && fallbackSpread.dpi) || (typeof state !== 'undefined' && state.dpi ? state.dpi : 96),
        format: (src.format && src.format !== 'Custom') ? src.format : (meta ? (meta.format || undefined) : ((window.UnitConversionService && window.UnitConversionService.detectFormat) ? window.UnitConversionService.detectFormat(singleW, parseFloat(h), src.dpi || 96) : undefined)),
        background: src.background || (fallbackSpread && fallbackSpread.background) || '#ffffff',
        header: src.header || '',
        footer: src.footer || '',
        borderStyle: src.borderStyle || 'none',
        elements: []
    };
    if (src.note) out.note = src.note;
    if (src.themeSettings) out.themeSettings = JSON.parse(JSON.stringify(src.themeSettings));
    if (src.borderWrapperHtml) out.borderWrapperHtml = src.borderWrapperHtml;
    return out;
}

window.normalizeLegacySpreadPagesOnLoad = function(pages, isSpreadMode, hasMasterPage, spreadModelVersion) {
    if (!Array.isArray(pages) || pages.length === 0) return pages;
    if (Number(spreadModelVersion) >= 2) return pages;
    if (!isSpreadMode || !window.isLegacyMergedSpreadList(pages, hasMasterPage)) {
        return pages;
    }
    const out = [];
    let startIdx = 0;
    if (hasMasterPage && pages[0]) {
        const m = JSON.parse(JSON.stringify(pages[0]));
        if (m._singleOrientation || m._spreadLeftPageMeta || m._spreadRightPageMeta !== undefined) {
            const singleW = (parseFloat(m.width) || 1588) / 2;
            const singleH = m.height || '1123px';
            m.width = singleW + 'px';
            m.orientation = m._singleOrientation || (singleW >= parseFloat(singleH) ? 'landscape' : 'portrait');
            delete m._singleOrientation;
            delete m._spreadLeftPageMeta;
            delete m._spreadRightPageMeta;
        }
        m.elements = (m.elements || []).filter(el => !(el && el.innerHTML && el.innerHTML.includes('spread-fold-line')));
        out.push(m);
        startIdx = 1;
    }
    for (let i = startIdx; i < pages.length; i++) {
        const sp = pages[i];
        if (!sp) continue;
        const isMerged = !!(sp._spreadLeftPageMeta || sp._spreadRightPageMeta !== undefined || sp.isSpread === true);
        if (!isMerged) {
            const cleanSingle = JSON.parse(JSON.stringify(sp));
            delete cleanSingle._spreadLeftPageMeta;
            delete cleanSingle._spreadRightPageMeta;
            delete cleanSingle._singleOrientation;
            delete cleanSingle.isSpread;
            out.push(cleanSingle);
            continue;
        }
        const spW = parseFloat(sp.width) || 1588;
        const singleW = (sp._spreadLeftPageMeta && parseFloat(sp._spreadLeftPageMeta.width))
            ? parseFloat(sp._spreadLeftPageMeta.width)
            : (spW / 2);
        const p1 = cloneSpreadHalfMetaPage(sp._spreadLeftPageMeta, sp, singleW, false);
        delete p1.isSpread;
        const rightElemsExist = Array.isArray(sp.elements) && sp.elements.some(el => {
            if (!el || (el.innerHTML && el.innerHTML.includes('spread-fold-line'))) return false;
            return (parseFloat(el.left) || 0) >= singleW;
        });
        const hasRightHalf = sp._spreadRightPageMeta
            ? true
            : (sp.isSpread === true && (sp._spreadRightPageMeta !== null || rightElemsExist));
        const p2 = hasRightHalf
            ? cloneSpreadHalfMetaPage(sp._spreadRightPageMeta, sp, (sp._spreadRightPageMeta && parseFloat(sp._spreadRightPageMeta.width)) || singleW, true)
            : null;
        if (p2) delete p2.isSpread;
        (sp.elements || []).forEach(el => {
            if (el && el.innerHTML && el.innerHTML.includes('spread-fold-line')) return;
            const leftVal = parseFloat(el && el.left) || 0;
            if (leftVal < singleW || !p2) {
                p1.elements.push(JSON.parse(JSON.stringify(el)));
            } else {
                const moved = JSON.parse(JSON.stringify(el));
                moved.left = (leftVal - singleW) + 'px';
                p2.elements.push(moved);
            }
        });
        out.push(p1);
        if (p2) out.push(p2);
    }
    return out;
};

window.buildSpreadExportPages = function(pages, hasMasterPage, coverPageAlone = true) {
    if (!Array.isArray(pages) || pages.length === 0) return [];
    const groups = window.getDocumentSpreadGroups(pages, hasMasterPage, coverPageAlone).filter(g => !g.isMaster);
    const totalDocPages = hasMasterPage ? Math.max(1, pages.length - 1) : Math.max(1, pages.length);
    const masterPage = (hasMasterPage && pages[0]) ? pages[0] : null;
    const masterBorder = (masterPage && masterPage.borderStyle && masterPage.borderStyle !== 'none') ? masterPage.borderStyle : 'none';
    const exportSheets = [];

    const resolveSingleBorder = (pg) => {
        if (pg && pg.borderStyle && pg.borderStyle !== 'none') return pg.borderStyle;
        if (masterPage && pg && !pg.ignoreMasterPage && masterBorder !== 'none') return masterBorder;
        return 'none';
    };

    const resolveSingleBorderHtml = (pg) => {
        if (pg && pg.borderWrapperHtml) return pg.borderWrapperHtml;
        if (masterPage && pg && !pg.ignoreMasterPage && masterPage.borderWrapperHtml) return masterPage.borderWrapperHtml;
        return '';
    };

    groups.forEach(g => {
        if (g.isSolo) {
            const soloIdx = g.leftIndex !== null ? g.leftIndex : g.rightIndex;
            const src = pages[soloIdx];
            if (!src) return;
            const sheet = JSON.parse(JSON.stringify(src));
            sheet.elements = (sheet.elements || []).filter(el => !(el && el.innerHTML && el.innerHTML.includes('spread-fold-line')));
            if (sheet.ignoreBackground) {
                sheet.elements = sheet.elements.filter(el => !(el && el.innerHTML && (el.innerHTML.includes('op-theme-container') || el.innerHTML.includes('op-theme-bg'))));
            }
            if (masterPage && !src.ignoreMasterPage) {
                sheet.borderStyle = resolveSingleBorder(src);
                if (!sheet.borderWrapperHtml && masterPage.borderWrapperHtml) sheet.borderWrapperHtml = masterPage.borderWrapperHtml;
                if (!sheet.themeSettings && masterPage.themeSettings && masterPage.themeSettings.saved && !src.ignoreBackground) {
                    sheet.themeSettings = JSON.parse(JSON.stringify(masterPage.themeSettings));
                }
            }
            sheet._isSpreadExportSheet = true;
            sheet._isSpreadSoloSheet = true;
            sheet._soloDocPageNum = hasMasterPage ? soloIdx : soloIdx + 1;
            sheet._totalDocPages = totalDocPages;
            exportSheets.push(sheet);
            return;
        }

        const leftPage = pages[g.leftIndex];
        const rightPage = pages[g.rightIndex];
        if (!leftPage || !rightPage) return;

        const leftW = parseFloat(leftPage.width) || 794;
        const leftH = parseFloat(leftPage.height) || 1123;
        const rightW = parseFloat(rightPage.width) || leftW;
        const rightH = parseFloat(rightPage.height) || leftH;
        const sheetH = Math.max(leftH, rightH);
        const leftDocNum = hasMasterPage ? g.leftIndex : g.leftIndex + 1;
        const rightDocNum = hasMasterPage ? g.rightIndex : g.rightIndex + 1;

        const sheet = {
            id: leftPage.id + '_spread_' + rightPage.id,
            orientation: (leftW + rightW) >= sheetH ? 'landscape' : 'portrait',
            width: (leftW + rightW) + 'px',
            height: sheetH + 'px',
            dpi: leftPage.dpi || rightPage.dpi || (typeof state !== 'undefined' && state.dpi ? state.dpi : 96),
            format: leftPage.format || rightPage.format || (typeof state !== 'undefined' && state.format ? state.format : 'A4'),
            background: '#ffffff',
            header: '',
            footer: '',
            borderStyle: 'none',
            ignoreMasterPage: !!(leftPage.ignoreMasterPage && rightPage.ignoreMasterPage),
            ignoreBackground: true,
            elements: [],
            _isSpreadExportSheet: true,
            _isSpreadSoloSheet: false,
            _totalDocPages: totalDocPages,
            _spreadLeftPageMeta: Object.assign({}, leftPage, { width: leftW + 'px', height: leftH + 'px' }),
            _spreadRightPageMeta: Object.assign({}, rightPage, { width: rightW + 'px', height: rightH + 'px' }),
            _spreadExportHalves: {
                singleW: leftW,
                totalDocPages: totalDocPages,
                left: {
                    docPageNum: leftDocNum,
                    ignoreMasterPage: !!leftPage.ignoreMasterPage,
                    header: (masterPage && !leftPage.ignoreMasterPage ? masterPage.header : leftPage.header) || '',
                    footer: (masterPage && !leftPage.ignoreMasterPage ? masterPage.footer : leftPage.footer) || '',
                    borderStyle: resolveSingleBorder(leftPage),
                    borderWrapperHtml: resolveSingleBorderHtml(leftPage)
                },
                right: {
                    docPageNum: rightDocNum,
                    ignoreMasterPage: !!rightPage.ignoreMasterPage,
                    header: (masterPage && !rightPage.ignoreMasterPage ? masterPage.header : rightPage.header) || '',
                    footer: (masterPage && !rightPage.ignoreMasterPage ? masterPage.footer : rightPage.footer) || '',
                    borderStyle: resolveSingleBorder(rightPage),
                    borderWrapperHtml: resolveSingleBorderHtml(rightPage)
                }
            }
        };

        const addHalfBackdrop = (pg, offsetX, halfW, halfH) => {
            if (!pg.ignoreBackground && pg.themeSettings && pg.themeSettings.saved) {
                const ts = pg.themeSettings;
                let bgCss = ts.c1 || '#ffffff';
                if (ts.type === 'gradient' && ts.c1 && ts.c2) bgCss = `linear-gradient(135deg, ${ts.c1}, ${ts.c2})`;
                const filt = `saturate(${ts.sat !== undefined ? ts.sat : 100}%) brightness(${ts.bri !== undefined ? ts.bri : 100}%) contrast(${ts.con !== undefined ? ts.con : 100}%) hue-rotate(${ts.hue !== undefined ? ts.hue : 0}deg)`;
                const texHtml = (ts.type === 'texture' && ts.url)
                    ? `<div style="position:absolute;inset:0;width:100%;height:100%;background-image:url('${ts.url}');background-repeat:repeat;opacity:${(parseFloat(ts.tex) || 100) / 100};"></div>`
                    : '';
                sheet.elements.push({
                    left: offsetX + 'px',
                    top: '0px',
                    width: halfW + 'px',
                    height: halfH + 'px',
                    zIndex: -9998,
                    innerHTML: `<div style="position:relative;width:100%;height:100%;background:${bgCss};filter:${filt};">${texHtml}</div>`
                });
            } else if (!pg.ignoreBackground && pg.background && pg.background !== '#ffffff' && pg.background !== 'transparent') {
                sheet.elements.push({
                    left: offsetX + 'px',
                    top: '0px',
                    width: halfW + 'px',
                    height: halfH + 'px',
                    zIndex: -9999,
                    innerHTML: `<div style="width:100%;height:100%;background:${pg.background};"></div>`
                });
            }
        };

        addHalfBackdrop(leftPage, 0, leftW, leftH);
        addHalfBackdrop(rightPage, leftW, rightW, rightH);

        if (masterPage && Array.isArray(masterPage.elements)) {
            if (!leftPage.ignoreMasterPage) {
                masterPage.elements.forEach(el => {
                    if (el && el.innerHTML && el.innerHTML.includes('spread-fold-line')) return;
                    sheet.elements.push(JSON.parse(JSON.stringify(el)));
                });
            }
            if (!rightPage.ignoreMasterPage) {
                masterPage.elements.forEach(el => {
                    if (el && el.innerHTML && el.innerHTML.includes('spread-fold-line')) return;
                    const copy = JSON.parse(JSON.stringify(el));
                    copy.left = ((parseFloat(copy.left) || 0) + leftW) + 'px';
                    sheet.elements.push(copy);
                });
            }
        }

        (leftPage.elements || []).forEach(el => {
            if (el && el.innerHTML && el.innerHTML.includes('spread-fold-line')) return;
            sheet.elements.push(JSON.parse(JSON.stringify(el)));
        });
        (rightPage.elements || []).forEach(el => {
            if (el && el.innerHTML && el.innerHTML.includes('spread-fold-line')) return;
            const copy = JSON.parse(JSON.stringify(el));
            copy.left = ((parseFloat(copy.left) || 0) + leftW) + 'px';
            sheet.elements.push(copy);
        });

        exportSheets.push(sheet);
    });

    return exportSheets;
};



