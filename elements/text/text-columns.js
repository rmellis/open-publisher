/* OpenPublisher Publisher-Style Multi-Column Text Boxes (GitHub Issue #26)
 * - Per text box column count, spacing, sequential/balanced flow and divider line
 * - Config persisted on .pub-element as data-col-* attributes (serialized via core/history.js allowlist)
 * - CSS multicol is applied inline on the editable child so Export HTML renders native selectable columns
 * - html2canvas ignores CSS multicol, so bakeMultiColumnBoxesForCanvas() pre-rasterizes column boxes
 *   through an SVG foreignObject at high DPI (Print/PDF, Export Image, Email, Save as Picture, 3D Flatten)
 */
(function initOpenPublisherTextColumns(global) {
    'use strict';

    if (global.TextColumnsEngine && global.TextColumnsEngine._initialized) return;

    const MIN_COLS = 1;
    const MAX_COLS = 12;
    const MAX_GAP_PX = 200;
    const DEFAULT_GAP_PX = 12;
    const DEFAULT_RULE_COLOR = '#cbd5e1';
    const RULE_STYLES = ['solid', 'dashed', 'dotted'];

    const ATTR = {
        count: 'data-col-count',
        gap: 'data-col-gap',
        fill: 'data-col-fill',
        rule: 'data-col-rule',
        ruleStyle: 'data-col-rule-style',
        ruleWidth: 'data-col-rule-width',
        ruleColor: 'data-col-rule-color',
        restore: 'data-col-restore'
    };

    const SPACER_SELECTOR = '.op-wrap-spacer, [data-op-wrap-spacer]';
    const RULES_LAYER_CLASS = 'op-col-rules-layer';
    const RULES_LAYER_SELECTOR = ':scope > .op-col-rules-layer[data-op-col-rules="1"]';

    // -------------------------------------------------------------------------
    // Small helpers
    // -------------------------------------------------------------------------

    function clampInt(v, min, max, fallback) {
        const n = parseInt(v, 10);
        if (isNaN(n)) return fallback;
        return Math.min(max, Math.max(min, n));
    }

    function clampNum(v, min, max, fallback) {
        const n = parseFloat(v);
        if (isNaN(n)) return fallback;
        return Math.min(max, Math.max(min, n));
    }

    function rgbToHex(str) {
        const m = String(str || '').match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i);
        if (!m) return null;
        const to2 = (n) => ('0' + Math.max(0, Math.min(255, parseInt(n, 10))).toString(16)).slice(-2);
        return '#' + to2(m[1]) + to2(m[2]) + to2(m[3]);
    }

    function normalizeColor(c) {
        const s = String(c || '').trim();
        if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
        if (/^#[0-9a-f]{3}$/i.test(s)) {
            return ('#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3]).toLowerCase();
        }
        const fromRgb = rgbToHex(s);
        return fromRgb || DEFAULT_RULE_COLOR;
    }

    function escapeAttr(str) {
        return String(str === null || str === undefined ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    function getState() {
        return (typeof state !== 'undefined') ? state : null;
    }

    function resolvePubEl(el) {
        if (!el) return null;
        if (el.classList && el.classList.contains('pub-element')) return el;
        return (el.closest ? el.closest('.pub-element') : null);
    }

    function getEditable(el) {
        const box = resolvePubEl(el);
        if (!box) return null;
        return box.querySelector('.element-content > [contenteditable="true"]') ||
            box.querySelector('[contenteditable="true"]') ||
            box.querySelector('.element-content > .text-content') ||
            box.querySelector('.text-content') ||
            null;
    }

    function isLinked(box) {
        return !!(box && box.getAttribute && (
            box.hasAttribute('data-next-box') ||
            box.hasAttribute('data-prev-box') ||
            box.getAttribute('data-odg-linked-chain') === 'true'
        ));
    }

    function isSupportedBox(box) {
        if (!box || !box.classList || !box.classList.contains('pub-element')) return false;
        if (box.classList.contains('op-hf-box') || box.getAttribute('data-hf-locked') === 'true') return false;
        if (box.querySelector('table, .wa-text, .progress-bar-widget')) return false;
        const type = box.getAttribute('data-type');
        if (type && type !== 'text' && type !== 'box') return false;
        return !!getEditable(box);
    }

    function notify(message, icon) {
        if (typeof global.showToastNotification === 'function') {
            global.showToastNotification(message, icon || 'fa-info-circle');
        }
    }

    // -------------------------------------------------------------------------
    // Unit-aware helpers (internal px <-> active ruler units)
    // -------------------------------------------------------------------------

    function getUnitContext() {
        const st = getState();
        const ucs = global.UnitConversionService || null;
        let unit = (ucs && typeof ucs.getActiveUnit === 'function')
            ? ucs.getActiveUnit()
            : ((st && (st.unit || st.rulerUnit)) ? (st.unit || st.rulerUnit) : 'cm');
        if (ucs && typeof ucs.normalizeUnit === 'function') unit = ucs.normalizeUnit(unit);
        let dpi = 96;
        if (st) {
            const pageDpi = (st.pages && st.pages[st.currentPageIndex]) ? parseInt(st.pages[st.currentPageIndex].dpi, 10) : NaN;
            dpi = pageDpi || parseInt(st.dpi, 10) || 96;
        }
        return { unit: unit, dpi: dpi, ucs: ucs };
    }

    function pxToUnit(px) {
        const c = getUnitContext();
        if (!c.ucs) return Math.round(px);
        return c.ucs.formatValue(c.ucs.fromPixels(px, c.unit, c.dpi), c.unit);
    }

    function unitToPx(val) {
        const c = getUnitContext();
        if (!c.ucs) return Math.round(parseFloat(val) || 0);
        return c.ucs.toPixels(val, c.unit, c.dpi);
    }

    function unitStep(unit) {
        if (unit === 'in') return 0.05;
        if (unit === 'cm') return 0.1;
        if (unit === 'mm') return 0.5;
        if (unit === 'pt') return 1;
        return 1;
    }

    // -------------------------------------------------------------------------
    // Config read / normalize
    // -------------------------------------------------------------------------

    function defaultConfig() {
        return {
            count: 1,
            gapPx: DEFAULT_GAP_PX,
            fill: 'auto',
            ruleEnabled: false,
            ruleStyle: 'solid',
            ruleWidth: 1,
            ruleColor: DEFAULT_RULE_COLOR
        };
    }

    function normalizeConfig(raw) {
        const base = defaultConfig();
        const src = raw || {};
        const cfg = {
            count: clampInt(src.count, MIN_COLS, MAX_COLS, base.count),
            gapPx: clampNum(src.gapPx, 0, MAX_GAP_PX, base.gapPx),
            fill: (src.fill === 'balance') ? 'balance' : 'auto',
            ruleEnabled: !!src.ruleEnabled,
            ruleStyle: RULE_STYLES.indexOf(src.ruleStyle) !== -1 ? src.ruleStyle : base.ruleStyle,
            ruleWidth: clampInt(src.ruleWidth, 1, 6, base.ruleWidth),
            ruleColor: normalizeColor(src.ruleColor)
        };
        cfg.gapPx = Math.round(cfg.gapPx * 100) / 100;
        return cfg;
    }

    function getConfig(el) {
        const box = resolvePubEl(el) || ((el && el.nodeType === 1) ? el : null);
        const cfg = defaultConfig();
        if (!box) return cfg;

        if (box.hasAttribute(ATTR.count)) {
            cfg.count = clampInt(box.getAttribute(ATTR.count), MIN_COLS, MAX_COLS, 1);
            cfg.gapPx = clampNum(box.getAttribute(ATTR.gap), 0, MAX_GAP_PX, DEFAULT_GAP_PX);
            cfg.fill = box.getAttribute(ATTR.fill) === 'balance' ? 'balance' : 'auto';
            cfg.ruleEnabled = box.getAttribute(ATTR.rule) === '1';
            const rs = box.getAttribute(ATTR.ruleStyle);
            cfg.ruleStyle = RULE_STYLES.indexOf(rs) !== -1 ? rs : 'solid';
            cfg.ruleWidth = clampInt(box.getAttribute(ATTR.ruleWidth), 1, 6, 1);
            cfg.ruleColor = normalizeColor(box.getAttribute(ATTR.ruleColor));
            return cfg;
        }

        // Legacy fallback: columns written inline by the old Columns dialog (or computed on the editable)
        const ed = getEditable(box) || (box.querySelector ? box.querySelector('[contenteditable], .text-content, .element-content > div') : null);
        if (!ed) return cfg;
        let cs = null;
        try { cs = global.getComputedStyle ? global.getComputedStyle(ed) : null; } catch (_) { cs = null; }
        const inlineCount = parseInt(ed.style.columnCount, 10);
        const compCount = cs ? parseInt(cs.columnCount, 10) : NaN;
        const count = !isNaN(inlineCount) ? inlineCount : (!isNaN(compCount) ? compCount : 1);
        cfg.count = clampInt(count, MIN_COLS, MAX_COLS, 1);
        if (cfg.count > 1) {
            const gapRaw = parseFloat(ed.style.columnGap || (cs ? cs.columnGap : ''));
            if (!isNaN(gapRaw)) cfg.gapPx = clampNum(gapRaw, 0, MAX_GAP_PX, DEFAULT_GAP_PX);
            const fillRaw = ed.style.columnFill || (cs ? cs.columnFill : '');
            cfg.fill = fillRaw === 'balance' ? 'balance' : (fillRaw === 'auto' ? 'auto' : 'balance');
            if (cs) {
                const rStyle = cs.columnRuleStyle;
                const rWidth = parseFloat(cs.columnRuleWidth);
                if (rStyle && rStyle !== 'none' && rWidth > 0) {
                    cfg.ruleEnabled = true;
                    cfg.ruleStyle = RULE_STYLES.indexOf(rStyle) !== -1 ? rStyle : 'solid';
                    cfg.ruleWidth = clampInt(Math.round(rWidth), 1, 6, 1);
                    cfg.ruleColor = normalizeColor(cs.columnRuleColor);
                }
            }
        }
        return cfg;
    }

    // -------------------------------------------------------------------------
    // Apply
    // -------------------------------------------------------------------------

    function stripWrapSpacers(ed) {
        if (!ed || !ed.querySelectorAll) return;
        const nodes = ed.querySelectorAll(SPACER_SELECTOR);
        nodes.forEach(function (sp) {
            const p = sp.parentNode;
            sp.remove();
            if (p && p.normalize) p.normalize();
        });
        if (ed.removeAttribute) ed.removeAttribute('data-op-wrap-sig');
        if (ed.normalize) ed.normalize();
    }

    function clearColumnStyles(ed) {
        ['column-count', 'column-gap', 'column-fill', 'column-rule'].forEach(function (p) {
            ed.style.removeProperty(p);
        });
    }

    function rememberOriginalLayout(box, ed) {
        if (box.hasAttribute(ATTR.restore)) return;
        const snap = {
            h: ed.style.height || '',
            bs: ed.style.boxSizing || '',
            ov: ed.style.overflow || '',
            d: ed.style.display || ''
        };
        try { box.setAttribute(ATTR.restore, JSON.stringify(snap)); } catch (_) {}
    }

    function restoreOriginalLayout(box, ed) {
        let snap = null;
        try { snap = JSON.parse(box.getAttribute(ATTR.restore) || 'null'); } catch (_) { snap = null; }
        if (!snap) return;
        const setOrClear = function (prop, val) {
            if (val) ed.style.setProperty(prop, val);
            else ed.style.removeProperty(prop);
        };
        setOrClear('height', snap.h);
        setOrClear('box-sizing', snap.bs);
        setOrClear('overflow', snap.ov);
        setOrClear('display', snap.d);
    }

    function removeColumnDividers(container) {
        if (!container || !container.children) return;
        for (let i = container.children.length - 1; i >= 0; i--) {
            const ch = container.children[i];
            if (ch && ch.classList && ch.classList.contains(RULES_LAYER_CLASS)) {
                ch.remove();
            }
        }
        try { delete container._opColRuleSig; } catch (_) {}
    }

    function computeDividerGeometry(hostEl, contentEl, ed, relativeToContentPaddingBox) {
        if (!ed) return null;
        const csContent = (contentEl && global.getComputedStyle) ? global.getComputedStyle(contentEl) : null;
        const csEd = (ed && global.getComputedStyle) ? global.getComputedStyle(ed) : null;

        const cBdrL = csContent ? (parseFloat(csContent.borderLeftWidth) || 0) : 0;
        const cBdrT = csContent ? (parseFloat(csContent.borderTopWidth) || 0) : 0;
        const cPadL = csContent ? (parseFloat(csContent.paddingLeft) || 0) : 0;
        const cPadR = csContent ? (parseFloat(csContent.paddingRight) || 0) : 0;
        const cPadT = csContent ? (parseFloat(csContent.paddingTop) || 0) : 0;
        const cPadB = csContent ? (parseFloat(csContent.paddingBottom) || 0) : 0;

        const eBdrL = csEd ? (parseFloat(csEd.borderLeftWidth) || 0) : 0;
        const eBdrR = csEd ? (parseFloat(csEd.borderRightWidth) || 0) : 0;
        const eBdrT = csEd ? (parseFloat(csEd.borderTopWidth) || 0) : 0;
        const eBdrB = csEd ? (parseFloat(csEd.borderBottomWidth) || 0) : 0;
        const ePadL = csEd ? (parseFloat(csEd.paddingLeft) || 0) : 0;
        const ePadR = csEd ? (parseFloat(csEd.paddingRight) || 0) : 0;
        const ePadT = csEd ? (parseFloat(csEd.paddingTop) || 0) : 0;
        const ePadB = csEd ? (parseFloat(csEd.paddingBottom) || 0) : 0;

        const hostW = (hostEl && (hostEl.offsetWidth || parseFloat(hostEl.style && hostEl.style.width))) || 0;
        const hostH = (hostEl && (hostEl.offsetHeight || parseFloat(hostEl.style && hostEl.style.height))) || 0;

        if (relativeToContentPaddingBox && contentEl) {
            const boxW = Math.max(0, contentEl.clientWidth || contentEl.offsetWidth || hostW);
            const boxH = Math.max(0, contentEl.clientHeight || contentEl.offsetHeight || hostH);
            if (ed === contentEl) {
                return {
                    innerLeft: cPadL,
                    innerTop: cPadT,
                    innerW: Math.max(0, boxW - cPadL - cPadR),
                    innerH: Math.max(0, boxH - cPadT - cPadB)
                };
            }
            const edDim = measureBorderBoxPx(ed, boxW, boxH);
            const edOffL = (ed.offsetParent === contentEl) ? ed.offsetLeft : cPadL;
            const edOffT = (ed.offsetParent === contentEl) ? ed.offsetTop : cPadT;
            return {
                innerLeft: edOffL + eBdrL + ePadL,
                innerTop: edOffT + eBdrT + ePadT,
                innerW: Math.max(0, edDim.w - eBdrL - eBdrR - ePadL - ePadR),
                innerH: Math.max(0, edDim.h - eBdrT - eBdrB - ePadT - ePadB)
            };
        }

        const edDim = measureBorderBoxPx(ed, hostW, hostH);
        const edW = ed.offsetWidth || edDim.w;
        const edH = ed.offsetHeight || edDim.h;
        let baseLeft = 0;
        let baseTop = 0;

        if (!contentEl || ed === contentEl) {
            if (contentEl && hostEl && contentEl !== hostEl && contentEl.offsetParent === hostEl) {
                baseLeft = contentEl.offsetLeft;
                baseTop = contentEl.offsetTop;
            }
        } else {
            const cOffL = (hostEl && contentEl.offsetParent === hostEl) ? contentEl.offsetLeft : 0;
            const cOffT = (hostEl && contentEl.offsetParent === hostEl) ? contentEl.offsetTop : 0;
            if (ed.offsetParent === contentEl) {
                baseLeft = cOffL + cBdrL + ed.offsetLeft;
                baseTop = cOffT + cBdrT + ed.offsetTop;
            } else if (hostEl && ed.offsetParent === hostEl) {
                baseLeft = ed.offsetLeft;
                baseTop = ed.offsetTop;
            } else {
                baseLeft = cOffL + cBdrL + cPadL;
                baseTop = cOffT + cBdrT + cPadT;
            }
        }

        return {
            innerLeft: baseLeft + eBdrL + ePadL,
            innerTop: baseTop + eBdrT + ePadT,
            innerW: Math.max(0, edW - eBdrL - eBdrR - ePadL - ePadR),
            innerH: Math.max(0, edH - eBdrT - eBdrB - ePadT - ePadB)
        };
    }

    function buildDividerLayerElement(doc, geom, cfg) {
        if (!geom || !cfg || cfg.count < 2 || !cfg.ruleEnabled) return null;
        if (!(geom.innerW > 0) || !(geom.innerH > 0)) return null;

        const n = cfg.count;
        const totalGaps = (n - 1) * cfg.gapPx;
        const colW = Math.max(0, (geom.innerW - totalGaps) / n);
        const effGap = (colW === 0 && n > 1) ? (geom.innerW / (n - 1)) : cfg.gapPx;
        const ruleW = cfg.ruleWidth;

        const layer = doc.createElement('div');
        layer.className = RULES_LAYER_CLASS;
        layer.setAttribute('data-op-col-rules', '1');
        layer.setAttribute('aria-hidden', 'true');
        layer.style.cssText = 'position:absolute; inset:0; pointer-events:none; user-select:none; -webkit-user-select:none; overflow:hidden; z-index:2;';

        for (let k = 1; k < n; k++) {
            const centerX = geom.innerLeft + (k * colW) + ((k - 0.5) * effGap);
            const leftPx = centerX - (ruleW / 2);
            const line = doc.createElement('div');
            line.className = 'op-col-rule-line';
            line.setAttribute('aria-hidden', 'true');
            line.style.cssText =
                'position:absolute;' +
                ' top:' + geom.innerTop.toFixed(2) + 'px;' +
                ' left:' + leftPx.toFixed(2) + 'px;' +
                ' width:0;' +
                ' height:' + geom.innerH.toFixed(2) + 'px;' +
                ' border-left:' + ruleW + 'px ' + cfg.ruleStyle + ' ' + cfg.ruleColor + ';' +
                ' box-sizing:border-box;' +
                ' pointer-events:none;' +
                ' user-select:none;' +
                ' -webkit-user-select:none;' +
                ' -webkit-print-color-adjust:exact;' +
                ' print-color-adjust:exact;';
            layer.appendChild(line);
        }
        return layer;
    }

    function renderColumnDividers(el, force) {
        const box = resolvePubEl(el) || el;
        if (!box || box.nodeType !== 1) return false;
        const ed = getEditable(box) || box.querySelector('[contenteditable], .text-content, .element-content > div');
        if (!ed) {
            removeColumnDividers(box);
            return false;
        }
        const cfg = getConfig(box);
        if (cfg.count <= 1 || !cfg.ruleEnabled) {
            removeColumnDividers(box);
            return false;
        }

        // Preserve rule metadata on legacy boxes before disabling native CSS column-rule
        if (!box.hasAttribute(ATTR.count)) {
            box.setAttribute(ATTR.count, String(cfg.count));
            box.setAttribute(ATTR.gap, String(cfg.gapPx));
            box.setAttribute(ATTR.fill, cfg.fill);
            box.setAttribute(ATTR.rule, '1');
            box.setAttribute(ATTR.ruleStyle, cfg.ruleStyle);
            box.setAttribute(ATTR.ruleWidth, String(cfg.ruleWidth));
            box.setAttribute(ATTR.ruleColor, cfg.ruleColor);
        }

        // Disable native CSS column-rule so lines never double-draw once columns 2..N fill
        ed.style.setProperty('column-rule', 'none');

        const contentEl = box.querySelector('.element-content') ||
            ((ed.parentElement && ed.parentElement !== box) ? ed.parentElement : box);
        const geom = computeDividerGeometry(box, contentEl, ed, false);
        if (!geom || !(geom.innerW > 0) || !(geom.innerH > 0)) {
            removeColumnDividers(box);
            return false;
        }

        const sig = [
            cfg.count, cfg.gapPx, cfg.ruleStyle, cfg.ruleWidth, cfg.ruleColor,
            geom.innerLeft.toFixed(2), geom.innerTop.toFixed(2),
            geom.innerW.toFixed(2), geom.innerH.toFixed(2)
        ].join('|');

        let existing = null;
        try { existing = box.querySelector(RULES_LAYER_SELECTOR); } catch (_) {
            existing = Array.from(box.children || []).find(function (c) {
                return c && c.classList && c.classList.contains(RULES_LAYER_CLASS);
            }) || null;
        }
        if (!force && existing && box._opColRuleSig === sig) {
            return true;
        }

        removeColumnDividers(box);
        const layer = buildDividerLayerElement(box.ownerDocument || document, geom, cfg);
        if (!layer) return false;
        box.appendChild(layer);
        box._opColRuleSig = sig;
        return true;
    }

    function syncDividersInContainer(container) {
        if (!container || !container.querySelectorAll) return 0;
        const seen = new Set();
        const boxes = [];
        const addBox = function (b) {
            if (!b || b.nodeType !== 1 || seen.has(b)) return;
            seen.add(b);
            boxes.push(b);
        };
        if (container.hasAttribute && container.hasAttribute(ATTR.count)) addBox(container);
        container.querySelectorAll('[' + ATTR.count + ']').forEach(addBox);
        container.querySelectorAll('[contenteditable], .text-content').forEach(function (ed) {
            const host = (ed.closest && ed.closest('.pub-element')) || ed.parentElement;
            if (host && columnCountOf(ed, host) > 1) addBox(host);
        });

        let synced = 0;
        boxes.forEach(function (box) {
            const ed = getEditable(box) || box.querySelector('[contenteditable], .text-content, .element-content > div');
            if (!ed) return;
            const cfg = getConfig(box);
            if (cfg.count > 1) {
                ed.style.setProperty('display', 'block');
                ed.style.setProperty('box-sizing', 'border-box');
                ed.style.setProperty('height', '100%');
                ed.style.setProperty('overflow', 'hidden');
                ed.style.setProperty('column-count', String(cfg.count));
                ed.style.setProperty('column-gap', cfg.gapPx + 'px');
                ed.style.setProperty('column-fill', isLinked(box) ? 'auto' : cfg.fill);
                ed.style.setProperty('column-rule', 'none');
                if (renderColumnDividers(box, true)) synced++;
            } else {
                removeColumnDividers(box);
            }
        });
        return synced;
    }

    function apply(el, config, opts) {
        const options = opts || {};
        const commit = options.commitHistory !== false;
        const box = resolvePubEl(el);
        if (!box || !isSupportedBox(box)) return false;
        if (box.getAttribute('data-locked') === 'true') return false;
        const ed = getEditable(box);
        if (!ed) return false;

        const prev = getConfig(box);
        const cfg = normalizeConfig(Object.assign({}, prev, config || {}));
        const linked = isLinked(box);
        const content = box.querySelector('.element-content');

        if (cfg.count > 1) {
            rememberOriginalLayout(box, ed);

            // Clear any vertical-alignment / flex layout that would silently disable CSS multicol
            if (content) {
                if (content.style.display === 'table' || content.style.display === 'flex') content.style.removeProperty('display');
                content.style.removeProperty('table-layout');
            }
            ed.style.removeProperty('vertical-align');
            ed.style.removeProperty('flex-direction');
            ed.style.removeProperty('justify-content');
            ed.style.removeProperty('align-items');
            ed.style.setProperty('display', 'block');
            ed.style.setProperty('box-sizing', 'border-box');
            ed.style.setProperty('height', '100%');
            ed.style.setProperty('overflow', 'hidden');

            ed.style.setProperty('column-count', String(cfg.count));
            ed.style.setProperty('column-gap', cfg.gapPx + 'px');
            ed.style.setProperty('column-fill', linked ? 'auto' : cfg.fill);
            // Native CSS column-rule is disabled so explicit full-height dividers never double-draw
            ed.style.setProperty('column-rule', 'none');

            box.setAttribute(ATTR.count, String(cfg.count));
            box.setAttribute(ATTR.gap, String(cfg.gapPx));
            box.setAttribute(ATTR.fill, cfg.fill);
            box.setAttribute(ATTR.rule, cfg.ruleEnabled ? '1' : '0');
            box.setAttribute(ATTR.ruleStyle, cfg.ruleStyle);
            box.setAttribute(ATTR.ruleWidth, String(cfg.ruleWidth));
            box.setAttribute(ATTR.ruleColor, cfg.ruleColor);

            stripWrapSpacers(ed);
            renderColumnDividers(box, true);
            observeBox(box);
        } else {
            clearColumnStyles(ed);
            restoreOriginalLayout(box, ed);
            removeColumnDividers(box);
            Object.keys(ATTR).forEach(function (k) { box.removeAttribute(ATTR[k]); });
            if (!linked && box.getAttribute('data-text-overflow') === 'true') {
                box.removeAttribute('data-text-overflow');
            }
        }

        if (linked && typeof global.flowTextBoxes === 'function') {
            try { global.flowTextBoxes(box); } catch (err) { console.warn('[TextColumns] flowTextBoxes failed:', err); }
        }

        if (cfg.count > 1) updateOverflowIndicator(box);

        if (global.TextWrapEngine && typeof global.TextWrapEngine.refreshPageTextWrap === 'function') {
            const paperEl = document.getElementById('paper');
            if (paperEl) {
                try { global.TextWrapEngine.refreshPageTextWrap(paperEl); } catch (_) {}
            }
        }

        const st = getState();
        if (st && st.selectedEl === box && global.ContextRibbonSystem && typeof global.ContextRibbonSystem.updateTabs === 'function') {
            try { global.ContextRibbonSystem.updateTabs(box, true); } catch (_) {}
        }
        syncRibbonUI(box);

        if (typeof global.renderSelectionOverlays === 'function') {
            try { global.renderSelectionOverlays(); } catch (_) {}
        }
        if (typeof global.updateThumbnails === 'function') {
            try { global.updateThumbnails(); } catch (_) {}
        }
        if (commit && typeof global.pushHistory === 'function') {
            global.pushHistory();
        }
        return true;
    }

    function setCount(el, n) {
        const box = resolvePubEl(el || (getState() && getState().selectedEl));
        if (!box) return false;
        return apply(box, { count: n });
    }

    // -------------------------------------------------------------------------
    // Overflow state, resize + typing refresh
    // -------------------------------------------------------------------------

    function updateOverflowIndicator(el) {
        const box = resolvePubEl(el);
        if (!box) return false;
        if (isLinked(box)) return false; // linked story engine owns this flag
        const ed = getEditable(box);
        if (!ed) return false;
        const cfg = getConfig(box);
        if (cfg.count <= 1) return false;
        const overflowing = (ed.scrollWidth > ed.clientWidth + 1) || (ed.scrollHeight > ed.clientHeight + 1);
        if (overflowing) {
            if (box.getAttribute('data-text-overflow') !== 'true') box.setAttribute('data-text-overflow', 'true');
        } else if (box.hasAttribute('data-text-overflow')) {
            box.removeAttribute('data-text-overflow');
        }
        return overflowing;
    }

    const pendingChecks = new Set();
    let checkRaf = 0;

    function scheduleOverflowCheck(box) {
        if (!box) return;
        pendingChecks.add(box);
        if (checkRaf) return;
        const raf = global.requestAnimationFrame || function (cb) { return setTimeout(cb, 16); };
        checkRaf = raf(function () {
            checkRaf = 0;
            const items = Array.from(pendingChecks);
            pendingChecks.clear();
            items.forEach(function (b) {
                if (b && b.isConnected) {
                    updateOverflowIndicator(b);
                    renderColumnDividers(b, false);
                }
            });
        });
    }

    const resizeObserver = (typeof ResizeObserver !== 'undefined')
        ? new ResizeObserver(function (entries) {
            entries.forEach(function (en) {
                const box = resolvePubEl(en.target) || en.target;
                scheduleOverflowCheck(box);
            });
        })
        : null;
    const styleObserver = (typeof MutationObserver !== 'undefined')
        ? new MutationObserver(function (mutations) {
            mutations.forEach(function (m) {
                const box = resolvePubEl(m.target);
                if (box) scheduleOverflowCheck(box);
            });
        })
        : null;
    const observed = new WeakSet();

    function observeBox(box) {
        if (!box || observed.has(box)) return;
        observed.add(box);
        const content = box.querySelector('.element-content');
        const ed = getEditable(box);
        if (resizeObserver) {
            resizeObserver.observe(box);
            if (ed && ed !== box) resizeObserver.observe(ed);
        }
        if (styleObserver) {
            const attrOpts = {
                attributes: true,
                attributeFilter: ['style', 'dir', ATTR.count, ATTR.gap, ATTR.rule, ATTR.ruleStyle, ATTR.ruleWidth, ATTR.ruleColor]
            };
            styleObserver.observe(box, attrOpts);
            if (content && content !== box) styleObserver.observe(content, { attributes: true, attributeFilter: ['style', 'dir'] });
            if (ed && ed !== box && ed !== content) styleObserver.observe(ed, { attributes: true, attributeFilter: ['style', 'dir'] });
        }
    }

    function scanAndObserve(root) {
        const scope = root || document.getElementById('paper');
        if (!scope || !scope.querySelectorAll) return 0;
        const boxes = scope.querySelectorAll('.pub-element[' + ATTR.count + ']');
        boxes.forEach(function (b) {
            observeBox(b);
            renderColumnDividers(b, false);
            scheduleOverflowCheck(b);
        });
        return boxes.length;
    }

    document.addEventListener('input', function (e) {
        const t = e.target;
        if (!t || !t.closest) return;
        const box = t.closest('.pub-element[' + ATTR.count + ']');
        if (box) scheduleOverflowCheck(box);
    }, true);

    function initObservers() {
        const paperEl = document.getElementById('paper');
        if (!paperEl) return;
        scanAndObserve(paperEl);
        if (typeof MutationObserver !== 'undefined') {
            const mo = new MutationObserver(function () { scanAndObserve(paperEl); });
            mo.observe(paperEl, { childList: true });
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initObservers);
    } else {
        initObservers();
    }

    // -------------------------------------------------------------------------
    // Grow Box to Fit support (balanced natural height of a multi-column editable)
    // -------------------------------------------------------------------------

    function measureBalancedHeight(el) {
        const box = resolvePubEl(el);
        const ed = getEditable(box);
        if (!ed) return 0;
        const props = ['height', 'column-fill', 'overflow'];
        const saved = props.map(function (p) {
            return { p: p, v: ed.style.getPropertyValue(p), pr: ed.style.getPropertyPriority(p) };
        });
        let h = 0;
        try {
            ed.style.setProperty('height', 'auto');
            ed.style.setProperty('column-fill', 'balance');
            ed.style.setProperty('overflow', 'visible');
            h = ed.offsetHeight || 0;
        } finally {
            saved.forEach(function (s) {
                if (s.v) ed.style.setProperty(s.p, s.v, s.pr);
                else ed.style.removeProperty(s.p);
            });
        }
        return h;
    }

    // -------------------------------------------------------------------------
    // Ribbon sync
    // -------------------------------------------------------------------------

    function syncRibbonUI(el) {
        const btn = document.getElementById('btn-textbox-columns');
        if (!btn) return;
        const box = resolvePubEl(el);
        const cfg = (box && isSupportedBox(box)) ? getConfig(box) : null;
        const active = !!(cfg && cfg.count > 1);
        btn.classList.toggle('active-tool', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    }

    // -------------------------------------------------------------------------
    // Dropdown (Publisher style: One / Two / Three / More Columns...)
    // -------------------------------------------------------------------------

    function columnIconSvg(n) {
        const gap = 1.6;
        const innerX = 5;
        const innerW = 14;
        const colW = (innerW - gap * (n - 1)) / n;
        let s = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">';
        s += '<rect x="2.5" y="3.5" width="19" height="17" rx="2" stroke="currentColor" stroke-width="1.5"/>';
        for (let i = 0; i < n; i++) {
            const x = innerX + i * (colW + gap);
            for (let l = 0; l < 4; l++) {
                const y = 7.2 + l * 3.2;
                s += '<line x1="' + x.toFixed(2) + '" y1="' + y.toFixed(1) + '" x2="' + (x + colW).toFixed(2) + '" y2="' + y.toFixed(1) + '" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>';
            }
        }
        return s + '</svg>';
    }

    let activeDropdown = null;
    let dropdownCleanup = null;

    function closeDropdown() {
        if (dropdownCleanup) { dropdownCleanup(); dropdownCleanup = null; }
        if (activeDropdown && activeDropdown.parentNode) activeDropdown.parentNode.removeChild(activeDropdown);
        activeDropdown = null;
    }

    function getTargetBox() {
        const st = getState();
        const box = st ? resolvePubEl(st.selectedEl) : null;
        return (box && isSupportedBox(box)) ? box : null;
    }

    function toggleDropdown(anchorBtn) {
        if (activeDropdown) {
            closeDropdown();
            return;
        }
        const box = getTargetBox();
        if (!box) {
            notify('Please select a text box first.');
            return;
        }
        const cfg = getConfig(box);

        const items = [
            { n: 1, label: 'One Column' },
            { n: 2, label: 'Two Columns' },
            { n: 3, label: 'Three Columns' }
        ];
        const menu = document.createElement('div');
        menu.className = 'op-col-dropdown';
        menu.setAttribute('role', 'menu');
        menu.innerHTML = items.map(function (it) {
            const active = cfg.count === it.n;
            return '<button type="button" class="op-col-dd-item' + (active ? ' active' : '') + '" role="menuitemradio" aria-checked="' + (active ? 'true' : 'false') + '" data-cols="' + it.n + '">' +
                '<span class="op-col-dd-icon">' + columnIconSvg(it.n) + '</span>' +
                '<span class="op-col-dd-label">' + it.label + '</span>' +
                '<i class="fas fa-check op-col-dd-check"></i>' +
                '</button>';
        }).join('') +
            '<div class="op-col-dd-divider"></div>' +
            '<button type="button" class="op-col-dd-item' + (cfg.count > 3 ? ' active' : '') + '" role="menuitem" data-action="more">' +
            '<span class="op-col-dd-icon"><i class="fas fa-columns"></i></span>' +
            '<span class="op-col-dd-label">More Columns...</span>' +
            '<i class="fas fa-check op-col-dd-check"></i>' +
            '</button>';
        document.body.appendChild(menu);
        activeDropdown = menu;

        const rect = anchorBtn && anchorBtn.getBoundingClientRect ? anchorBtn.getBoundingClientRect() : { left: 20, right: 120, bottom: 80, top: 40 };
        const mw = menu.offsetWidth || 190;
        const mh = menu.offsetHeight || 160;
        const isRtl = (document.documentElement.getAttribute('dir') === 'rtl');
        let left = isRtl ? (rect.right - mw) : rect.left;
        let top = rect.bottom + 2;
        left = Math.max(6, Math.min(left, global.innerWidth - mw - 6));
        if (top + mh > global.innerHeight - 6) top = Math.max(6, rect.top - mh - 2);
        menu.style.left = left + 'px';
        menu.style.top = top + 'px';

        menu.addEventListener('mousedown', function (e) { e.stopPropagation(); });
        menu.addEventListener('click', function (e) {
            e.stopPropagation();
            const btn = e.target.closest ? e.target.closest('.op-col-dd-item') : null;
            if (!btn) return;
            const action = btn.getAttribute('data-action');
            closeDropdown();
            if (action === 'more') {
                openMoreColumnsModal(box);
            } else {
                setCount(box, parseInt(btn.getAttribute('data-cols'), 10) || 1);
            }
        });

        const onDocDown = function (e) {
            if (activeDropdown && !activeDropdown.contains(e.target) && !(anchorBtn && anchorBtn.contains && anchorBtn.contains(e.target))) {
                closeDropdown();
            }
        };
        const onKey = function (e) {
            if (e.key === 'Escape') { closeDropdown(); }
        };
        const onResize = function () { closeDropdown(); };
        document.addEventListener('mousedown', onDocDown, true);
        document.addEventListener('keydown', onKey, true);
        global.addEventListener('resize', onResize);
        dropdownCleanup = function () {
            document.removeEventListener('mousedown', onDocDown, true);
            document.removeEventListener('keydown', onKey, true);
            global.removeEventListener('resize', onResize);
        };
    }

    // -------------------------------------------------------------------------
    // More Columns... modal (controls + live wireframe preview)
    // -------------------------------------------------------------------------

    function buildPreviewHtml(vals, boxW) {
        const n = vals.count;
        const innerW = 176;
        const rows = 12;
        let gutter = 0;
        if (vals.gapPx > 0) {
            gutter = Math.round((vals.gapPx / Math.max(60, boxW)) * innerW);
            gutter = Math.max(1, Math.min(40, gutter));
        }
        if (n > 1) {
            const maxGutter = Math.max(0, (innerW - 4 * n) / (n - 1));
            gutter = Math.min(gutter, Math.floor(maxGutter));
        } else {
            gutter = 0;
        }
        const colW = (innerW - gutter * (n - 1)) / n;
        const totalLines = Math.max(1, Math.round(n * rows * 0.7));
        const lineCounts = [];
        if (vals.fill === 'balance') {
            const per = Math.ceil(totalLines / n);
            let remaining = totalLines;
            for (let i = 0; i < n; i++) {
                const c = Math.min(per, remaining);
                lineCounts.push(c);
                remaining -= c;
            }
        } else {
            let remaining = totalLines;
            for (let i = 0; i < n; i++) {
                const c = Math.min(rows, remaining);
                lineCounts.push(c);
                remaining -= c;
            }
        }

        let html = '';
        for (let i = 0; i < n; i++) {
            const left = i * (colW + gutter);
            let bars = '';
            for (let l = 0; l < lineCounts[i]; l++) {
                const w = (l % 5 === 4) ? 62 : 100;
                bars += '<span class="op-col-pv-bar" style="width:' + w + '%"></span>';
            }
            html += '<div class="op-col-pv-col" style="left:' + left.toFixed(2) + 'px;width:' + colW.toFixed(2) + 'px">' + bars + '</div>';
            if (vals.ruleEnabled && i > 0) {
                const rx = left - (gutter / 2);
                html += '<div class="op-col-pv-rule" style="left:' + rx.toFixed(2) + 'px;border-left:' + vals.ruleWidth + 'px ' + vals.ruleStyle + ' ' + escapeAttr(vals.ruleColor) + '"></div>';
            }
        }
        return html;
    }

    function openMoreColumnsModal(el) {
        const st = getState();
        const box = resolvePubEl(el || (st && st.selectedEl));
        if (!box || !isSupportedBox(box)) {
            if (typeof global.DialogSystem !== 'undefined') {
                global.DialogSystem.alert('Text Columns', 'Please select a text box first.');
            }
            return;
        }
        if (typeof global.DialogSystem === 'undefined') return;

        const cfg = getConfig(box);
        const linked = isLinked(box);
        const uc = getUnitContext();
        const initialCount = cfg.count > 1 ? cfg.count : 2;
        const boxW = parseFloat(box.style.width) || box.offsetWidth || 200;
        const maxGapUnit = pxToUnit(MAX_GAP_PX);
        const gapStep = unitStep(uc.unit);
        const gapDecimals = uc.unit === 'px' ? 0 : (uc.unit === 'mm' ? 1 : 2);

        const buildSpinnerHtml = function (spinnerId, inputId, val, inputMode, extraClass) {
            return '<div class="modern-spinner op-col-spinner' + (extraClass ? (' ' + extraClass) : '') + '" id="' + spinnerId + '">' +
                '<input type="text" id="' + inputId + '" value="' + escapeAttr(val) + '" inputmode="' + inputMode + '" autocomplete="off">' +
                '<div class="spin-btns">' +
                '<div role="button" tabindex="0" data-spin="up" aria-label="Increase"><i class="fas fa-chevron-up"></i></div>' +
                '<div role="button" tabindex="0" data-spin="down" aria-label="Decrease"><i class="fas fa-chevron-down"></i></div>' +
                '</div>' +
                '</div>';
        };

        const html = '' +
            '<div class="op-col-modal">' +
            '  <div class="op-col-left">' +
            '    <div class="op-col-row">' +
            '      <label for="op-col-count">Number of columns:</label>' +
            '      ' + buildSpinnerHtml('op-col-count-spinner', 'op-col-count', initialCount, 'numeric', '') +
            '    </div>' +
            '    <div class="op-col-chips" id="op-col-chips">' +
            [1, 2, 3, 4, 5, 6].map(function (n) { return '<button type="button" class="op-col-chip" data-cols="' + n + '">' + n + '</button>'; }).join('') +
            '    </div>' +
            '    <div class="op-col-row" id="op-col-gap-row">' +
            '      <label for="op-col-gap">Spacing:</label>' +
            '      <div class="op-col-gap-wrap">' + buildSpinnerHtml('op-col-gap-spinner', 'op-col-gap', pxToUnit(cfg.gapPx), 'decimal', 'op-col-gap-spinner') + '<span class="op-col-unit">' + escapeAttr(uc.unit) + '</span></div>' +
            '    </div>' +
            '    <div class="op-col-group" id="op-col-flow-group">' +
            '      <div class="op-col-group-title">Column flow:</div>' +
            '      <label class="op-col-radio"><input type="radio" name="op-col-fill" value="auto"><span>Fill sequentially (Publisher)</span></label>' +
            '      <label class="op-col-radio"><input type="radio" name="op-col-fill" value="balance"><span>Balance columns</span></label>' +
            '      <div class="op-col-note" id="op-col-linked-note"' + (linked ? '' : ' hidden') + '>Linked text boxes always fill sequentially.</div>' +
            '    </div>' +
            '    <div class="op-col-group" id="op-col-rule-group">' +
            '      <label class="op-col-check"><input type="checkbox" id="op-col-rule-on"><span>Line between columns</span></label>' +
            '      <div class="op-col-rule-opts" id="op-col-rule-opts">' +
            '        <div class="op-col-row">' +
            '          <span class="op-col-sub">Style</span>' +
            '          <div class="op-col-seg" id="op-col-rule-style">' +
            '            <button type="button" data-rs="solid">Solid</button>' +
            '            <button type="button" data-rs="dashed">Dashed</button>' +
            '            <button type="button" data-rs="dotted">Dotted</button>' +
            '          </div>' +
            '        </div>' +
            '        <div class="op-col-row">' +
            '          <label class="op-col-sub" for="op-col-rule-width">Width</label>' +
            '          <div class="op-col-gap-wrap">' + buildSpinnerHtml('op-col-rule-width-spinner', 'op-col-rule-width', cfg.ruleWidth, 'numeric', '') + '<span class="op-col-unit">px</span></div>' +
            '        </div>' +
            '        <div class="op-col-row">' +
            '          <span class="op-col-sub">Color</span>' +
            '          <div role="button" tabindex="0" class="modern-select op-col-color-select" id="op-col-rule-color-btn" aria-label="Color">' +
            '            <span class="op-col-color-inner">' +
            '              <span class="op-col-color-chip" id="op-col-rule-color-chip" style="background:' + escapeAttr(cfg.ruleColor) + ';"></span>' +
            '              <span class="op-col-color-hex" id="op-col-rule-color-hex">' + escapeAttr(cfg.ruleColor.toUpperCase()) + '</span>' +
            '            </span>' +
            '            <div class="arrow-box"><i class="fas fa-chevron-down" style="font-size:10px;"></i></div>' +
            '          </div>' +
            '        </div>' +
            '      </div>' +
            '    </div>' +
            '  </div>' +
            '  <div class="op-col-right">' +
            '    <div class="op-col-preview-label">Preview</div>' +
            '    <div class="op-col-preview"><div class="op-col-preview-page" id="op-col-preview-box"></div></div>' +
            '  </div>' +
            '</div>';

        let selectedRuleStyle = cfg.ruleStyle;
        let selectedRuleColor = cfg.ruleColor;

        const closeColorPicker = function () {
            if (global.CustomColorPicker && global.CustomColorPicker.isOpen && typeof global.CustomColorPicker.close === 'function') {
                global.CustomColorPicker.close();
            }
        };

        const setSpinnerDisabled = function (spinnerId, inputId, disabled) {
            const sp = document.getElementById(spinnerId);
            const inp = document.getElementById(inputId);
            if (inp) inp.disabled = !!disabled;
            if (sp) {
                sp.classList.toggle('is-disabled', !!disabled);
                sp.querySelectorAll('.spin-btns > div').forEach(function (b) {
                    b.setAttribute('tabindex', disabled ? '-1' : '0');
                    b.setAttribute('aria-disabled', disabled ? 'true' : 'false');
                });
            }
        };

        const readVals = function () {
            const countEl = document.getElementById('op-col-count');
            const gapEl = document.getElementById('op-col-gap');
            const fillEl = document.querySelector('input[name="op-col-fill"]:checked');
            const ruleOn = document.getElementById('op-col-rule-on');
            const ruleW = document.getElementById('op-col-rule-width');
            const count = clampInt(countEl ? countEl.value : initialCount, MIN_COLS, MAX_COLS, initialCount);
            const gapUnitVal = gapEl ? parseFloat(gapEl.value) : NaN;
            const gapPx = isNaN(gapUnitVal) ? cfg.gapPx : clampNum(unitToPx(gapUnitVal), 0, MAX_GAP_PX, cfg.gapPx);
            return normalizeConfig({
                count: count,
                gapPx: gapPx,
                fill: linked ? 'auto' : (fillEl ? fillEl.value : 'auto'),
                ruleEnabled: !!(ruleOn && ruleOn.checked),
                ruleStyle: selectedRuleStyle,
                ruleWidth: ruleW ? ruleW.value : cfg.ruleWidth,
                ruleColor: selectedRuleColor
            });
        };

        const refresh = function () {
            const vals = readVals();
            const previewBox = document.getElementById('op-col-preview-box');
            if (previewBox) previewBox.innerHTML = buildPreviewHtml(vals, boxW);
            const multi = vals.count > 1;
            const modal = document.querySelector('.op-col-modal');
            if (modal) modal.classList.toggle('op-col-single', !multi);
            setSpinnerDisabled('op-col-gap-spinner', 'op-col-gap', !multi);
            const ruleOn = document.getElementById('op-col-rule-on');
            if (ruleOn) ruleOn.disabled = !multi;
            document.querySelectorAll('input[name="op-col-fill"]').forEach(function (r) {
                r.disabled = !multi || (linked && r.value === 'balance');
            });
            const ruleActive = multi && !!(ruleOn && ruleOn.checked);
            setSpinnerDisabled('op-col-rule-width-spinner', 'op-col-rule-width', !ruleActive);
            const colorBtn = document.getElementById('op-col-rule-color-btn');
            if (colorBtn) {
                colorBtn.classList.toggle('is-disabled', !ruleActive);
                colorBtn.setAttribute('aria-disabled', ruleActive ? 'false' : 'true');
                colorBtn.setAttribute('tabindex', ruleActive ? '0' : '-1');
            }
            if (!ruleActive) closeColorPicker();
            document.querySelectorAll('#op-col-rule-style button').forEach(function (b) {
                b.disabled = !ruleActive;
                b.classList.toggle('active', b.getAttribute('data-rs') === selectedRuleStyle);
            });
            const rg = document.getElementById('op-col-rule-opts');
            if (rg) rg.classList.toggle('op-col-disabled', !ruleActive);
            document.querySelectorAll('#op-col-chips .op-col-chip').forEach(function (c) {
                c.classList.toggle('active', parseInt(c.getAttribute('data-cols'), 10) === vals.count);
            });
        };

        global.DialogSystem.show('Text Columns', html, function () {
            closeColorPicker();
            const vals = readVals();
            apply(box, vals, { commitHistory: true });
        }, false, 'OK');

        // Dismiss custom color picker cleanly when the Text Columns modal is closed or canceled
        const prevCancelHook = global._dialogCancelHook;
        global._dialogCancelHook = function () {
            closeColorPicker();
            if (typeof prevCancelHook === 'function') prevCancelHook();
        };

        const bindModernSpinner = function (spinnerId, inputId, opts) {
            const sp = document.getElementById(spinnerId);
            const inp = document.getElementById(inputId);
            if (!sp || !inp) return;
            const formatNum = function (n) {
                const clamped = Math.min(opts.max, Math.max(opts.min, n));
                if (opts.decimals <= 0) return String(Math.round(clamped));
                return String(parseFloat(clamped.toFixed(opts.decimals)));
            };
            const applyDelta = function (dir) {
                if (inp.disabled) return;
                const parsed = parseFloat(inp.value);
                const cur = isNaN(parsed) ? opts.fallback : parsed;
                const next = cur + dir * opts.step;
                inp.value = formatNum(next);
                refresh();
            };
            inp.addEventListener('input', refresh);
            inp.addEventListener('change', function () {
                const parsed = parseFloat(inp.value);
                inp.value = formatNum(isNaN(parsed) ? opts.fallback : parsed);
                refresh();
            });
            inp.addEventListener('blur', function () {
                const parsed = parseFloat(inp.value);
                inp.value = formatNum(isNaN(parsed) ? opts.fallback : parsed);
                refresh();
            });
            inp.addEventListener('keydown', function (e) {
                if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    applyDelta(1);
                } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    applyDelta(-1);
                }
            });
            sp.addEventListener('wheel', function (e) {
                if (inp.disabled) return;
                e.preventDefault();
                applyDelta(e.deltaY < 0 ? 1 : -1);
            }, { passive: false });
            sp.querySelectorAll('.spin-btns > div').forEach(function (btn) {
                const dir = btn.getAttribute('data-spin') === 'up' ? 1 : -1;
                btn.addEventListener('click', function (e) {
                    e.preventDefault();
                    e.stopPropagation();
                    applyDelta(dir);
                });
                btn.addEventListener('keydown', function (e) {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        e.stopPropagation();
                        applyDelta(dir);
                    }
                });
            });
        };

        // Initialize control values & wire handlers
        const fillVal = linked ? 'auto' : cfg.fill;
        document.querySelectorAll('input[name="op-col-fill"]').forEach(function (r) {
            r.checked = (r.value === fillVal);
            r.addEventListener('change', refresh);
        });
        const ruleOn = document.getElementById('op-col-rule-on');
        if (ruleOn) {
            ruleOn.checked = !!cfg.ruleEnabled && cfg.count > 1;
            ruleOn.addEventListener('change', refresh);
        }

        bindModernSpinner('op-col-count-spinner', 'op-col-count', {
            min: MIN_COLS,
            max: MAX_COLS,
            step: 1,
            decimals: 0,
            fallback: initialCount
        });
        bindModernSpinner('op-col-gap-spinner', 'op-col-gap', {
            min: 0,
            max: maxGapUnit,
            step: gapStep,
            decimals: gapDecimals,
            fallback: pxToUnit(cfg.gapPx)
        });
        bindModernSpinner('op-col-rule-width-spinner', 'op-col-rule-width', {
            min: 1,
            max: 6,
            step: 1,
            decimals: 0,
            fallback: cfg.ruleWidth
        });

        const countEl = document.getElementById('op-col-count');
        document.querySelectorAll('#op-col-chips .op-col-chip').forEach(function (c) {
            c.addEventListener('click', function () {
                if (countEl) countEl.value = c.getAttribute('data-cols');
                refresh();
            });
        });
        document.querySelectorAll('#op-col-rule-style button').forEach(function (b) {
            b.addEventListener('click', function () {
                selectedRuleStyle = b.getAttribute('data-rs') || 'solid';
                refresh();
            });
        });

        const colorBtn = document.getElementById('op-col-rule-color-btn');
        const colorChip = document.getElementById('op-col-rule-color-chip');
        const colorHex = document.getElementById('op-col-rule-color-hex');
        if (colorBtn) {
            const openColorPicker = function (e) {
                if (e) { e.preventDefault(); e.stopPropagation(); }
                if (colorBtn.classList.contains('is-disabled')) return;
                if (global.CustomColorPicker && typeof global.CustomColorPicker.open === 'function') {
                    global.CustomColorPicker.open(colorBtn, selectedRuleColor, function (chosenColor) {
                        selectedRuleColor = normalizeColor(chosenColor);
                        if (colorChip) colorChip.style.backgroundColor = selectedRuleColor;
                        if (colorHex) colorHex.textContent = selectedRuleColor.toUpperCase();
                        refresh();
                    });
                }
            };
            colorBtn.addEventListener('click', openColorPicker);
            colorBtn.addEventListener('keydown', function (e) {
                if (e.key === 'Enter' || e.key === ' ') openColorPicker(e);
            });
        }
        refresh();
        if (countEl) { countEl.focus(); countEl.select(); }
    }

    // -------------------------------------------------------------------------
    // 384 DPI pre-bake for html2canvas (which ignores CSS multicol)
    // -------------------------------------------------------------------------

    const GENERIC_FAMILIES = new Set(['serif', 'sans-serif', 'monospace', 'cursive', 'fantasy', 'system-ui', 'ui-serif', 'ui-sans-serif', 'ui-monospace', 'ui-rounded', 'emoji', 'math', 'fangsong', 'inherit', 'initial', 'unset']);
    const rawBlocksCache = new Map();
    const textCache = new Map();
    const dataUriCache = new Map();

    function withTimeout(promise, ms) {
        return Promise.race([
            promise,
            new Promise(function (_, rej) { setTimeout(function () { rej(new Error('timeout')); }, ms); })
        ]);
    }

    async function fetchTextCached(url) {
        if (textCache.has(url)) return textCache.get(url);
        let text = '';
        try {
            const res = await withTimeout(fetch(url), 5000);
            if (res.ok) text = await res.text();
        } catch (_) { text = ''; }
        textCache.set(url, text);
        return text;
    }

    async function fetchDataUri(url) {
        if (dataUriCache.has(url)) return dataUriCache.get(url);
        let out = '';
        try {
            const res = await withTimeout(fetch(url), 5000);
            if (res.ok) {
                const blob = await res.blob();
                out = await new Promise(function (resolve) {
                    const fr = new FileReader();
                    fr.onload = function () { resolve(String(fr.result || '')); };
                    fr.onerror = function () { resolve(''); };
                    fr.readAsDataURL(blob);
                });
            }
        } catch (_) { out = ''; }
        dataUriCache.set(url, out);
        return out;
    }

    function splitFontFaceBlocks(css) {
        return String(css || '').match(/@font-face\s*\{[^}]*\}/g) || [];
    }

    function blockFamily(block) {
        const m = block.match(/font-family\s*:\s*['"]?([^;'"]+)['"]?\s*;?/i);
        return m ? m[1].trim().toLowerCase() : '';
    }

    function normalizeFontFaceBlock(block, baseHref) {
        let out = String(block || '');
        // Force font-display: block so Firefox never paints a fallback OS font
        // on the first rasterization frame of a data:image/svg+xml image.
        if (/font-display\s*:/i.test(out)) {
            out = out.replace(/font-display\s*:\s*[^;}]+;?/gi, 'font-display: block;');
        } else {
            out = out.replace(/\}\s*$/, ' font-display: block; }');
        }
        // Resolve relative url(...) entries (e.g. assets/fonts/fallbacks/*.otf)
        // against the stylesheet base URL so they can be fetched and base64-inlined.
        const base = baseHref || (document && document.baseURI) || global.location.href;
        out = out.replace(/url\(\s*(['"]?)([^)'"\s]+)\1\s*\)/gi, function (full, q, rawUrl) {
            if (!rawUrl || /^(?:data:|blob:|https?:)/i.test(rawUrl)) return full;
            try {
                const abs = new URL(rawUrl, base).href;
                return 'url("' + abs + '")';
            } catch (_) {
                return full;
            }
        });
        return out;
    }

    function googleHrefMentionsFamily(href, family) {
        if (!href || !family) return false;
        let decoded = '';
        try { decoded = decodeURIComponent(String(href)).replace(/\+/g, ' ').toLowerCase(); } catch (_) {
            decoded = String(href).replace(/\+/g, ' ').toLowerCase();
        }
        const target = String(family).trim().toLowerCase();
        if (!target) return false;
        const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp('(?:[?&]family=|\\|)' + escaped + '(?:[:&|]|$)', 'i').test(decoded);
    }

    function unicodeRangeCovers(rangeStr, cps) {
        if (!rangeStr) return true;
        const ranges = [];
        rangeStr.split(',').forEach(function (t) {
            const m = t.trim().match(/^U\+([0-9A-F?]+)(?:-([0-9A-F]+))?$/i);
            if (!m) return;
            if (m[1].indexOf('?') !== -1) {
                ranges.push([parseInt(m[1].replace(/\?/g, '0'), 16), parseInt(m[1].replace(/\?/g, 'F'), 16)]);
            } else {
                const a = parseInt(m[1], 16);
                ranges.push([a, m[2] ? parseInt(m[2], 16) : a]);
            }
        });
        if (!ranges.length) return true;
        for (const cp of cps) {
            for (let i = 0; i < ranges.length; i++) {
                if (cp >= ranges[i][0] && cp <= ranges[i][1]) return true;
            }
        }
        return false;
    }

    async function blocksFromStyleSheets(family) {
        const famLower = family.toLowerCase();
        const blocks = [];
        const sheets = Array.from(document.styleSheets || []);
        for (let i = 0; i < sheets.length; i++) {
            const sh = sheets[i];
            let rules = null;
            try { rules = sh.cssRules; } catch (_) { rules = null; }
            if (rules) {
                const baseHref = sh.href || document.baseURI;
                Array.from(rules).forEach(function (r) {
                    if (r && r.type === 5 && blockFamily(r.cssText) === famLower) {
                        blocks.push(normalizeFontFaceBlock(r.cssText, baseHref));
                    }
                });
            } else if (sh.href && /fonts\.googleapis\.com/i.test(sh.href) && googleHrefMentionsFamily(sh.href, family)) {
                const text = await fetchTextCached(sh.href);
                splitFontFaceBlocks(text).forEach(function (b) {
                    if (blockFamily(b) === famLower) {
                        blocks.push(normalizeFontFaceBlock(b, sh.href));
                    }
                });
            }
        }
        return blocks;
    }

    function isLoadedDocumentWebFont(family) {
        if (!document.fonts || typeof document.fonts.forEach !== 'function') return false;
        const target = String(family || '').trim().toLowerCase();
        let found = false;
        try {
            document.fonts.forEach(function (ff) {
                if (found || !ff || !ff.family) return;
                const clean = String(ff.family).replace(/^["']|["']$/g, '').trim().toLowerCase();
                if (clean === target && (ff.status === 'loaded' || ff.status === 'loading')) found = true;
            });
        } catch (_) {}
        return found;
    }

    async function getRawFontBlocks(family, preferVariable) {
        const key = family.toLowerCase() + (preferVariable ? '|vf' : '|std');
        if (rawBlocksCache.has(key)) return rawBlocksCache.get(key);
        let blocks = [];
        const VF = global.VariableFontsEngine;
        let vfDef = null;
        try {
            if (VF && typeof VF.getFontDef === 'function') {
                vfDef = VF.getFontDef(family);
            }
        } catch (_) { vfDef = null; }

        // 1. Custom user-uploaded fonts always take priority
        if (vfDef && vfDef.isCustom && vfDef.dataUri) {
            blocks.push(normalizeFontFaceBlock(
                '@font-face { font-family: "' + vfDef.family + '"; src: url("' + vfDef.dataUri + '") format("' + (vfDef.format || 'truetype') + '"); font-weight: 1 1000; font-stretch: 25% 200%; font-style: oblique -20deg 20deg; font-display: block; }',
                document.baseURI
            ));
        }

        // 2. If variable axes are actively used on this box, fetch the variable font CSS first
        if (!blocks.length && preferVariable && vfDef && VF && typeof VF.buildGoogleFontsURL === 'function') {
            try {
                const url = VF.buildGoogleFontsURL(vfDef.family, vfDef, false);
                if (url) {
                    const raw = splitFontFaceBlocks(await fetchTextCached(url));
                    blocks = raw.map(function (b) { return normalizeFontFaceBlock(b, url); });
                }
            } catch (_) { blocks = []; }
        }

        // 3. Match the exact @font-face rules loaded in document stylesheets (preserves exact live metrics)
        if (!blocks.length) {
            try { blocks = await blocksFromStyleSheets(family); } catch (_) { blocks = []; }
        }

        // 4. Fallback to VariableFontsEngine URL if the family was not in index.html sheets
        if (!blocks.length && vfDef && VF && typeof VF.buildGoogleFontsURL === 'function') {
            try {
                const url = VF.buildGoogleFontsURL(vfDef.family, vfDef, false);
                if (url) {
                    const raw = splitFontFaceBlocks(await fetchTextCached(url));
                    blocks = raw.map(function (b) { return normalizeFontFaceBlock(b, url); });
                }
            } catch (_) { blocks = []; }
        }

        // 5. Fallback for dynamically loaded Google Fonts present in document.fonts
        if (!blocks.length && isLoadedDocumentWebFont(family)) {
            try {
                const encoded = encodeURIComponent(family.trim()).replace(/%20/g, '+');
                const gfUrl = 'https://fonts.googleapis.com/css2?family=' + encoded + ':ital,wght@0,400;0,700;1,400;1,700&display=block';
                const raw = splitFontFaceBlocks(await fetchTextCached(gfUrl));
                blocks = raw.filter(function (b) { return blockFamily(b) === family.toLowerCase(); })
                    .map(function (b) { return normalizeFontFaceBlock(b, gfUrl); });
            } catch (_) { blocks = []; }
        }

        rawBlocksCache.set(key, blocks);
        return blocks;
    }

    async function inlineRemoteUrls(css) {
        const matches = css.match(/url\(\s*['"]?(https?:\/\/[^)'"\s]+)['"]?\s*\)/g) || [];
        const urls = Array.from(new Set(matches.map(function (s) {
            return s.replace(/^url\(\s*['"]?/, '').replace(/['"]?\s*\)$/, '');
        })));
        if (!urls.length) return css;
        const resolved = await Promise.all(urls.map(function (u) {
            return fetchDataUri(u).then(function (data) { return { url: u, data: data }; });
        }));
        for (let i = 0; i < resolved.length; i++) {
            if (resolved[i].data) css = css.split(resolved[i].url).join(resolved[i].data);
        }
        return css;
    }

    async function buildFontFaceCss(families, cps, variableFamilies) {
        const vfSet = variableFamilies || new Set();
        const kept = [];
        for (let i = 0; i < families.length; i++) {
            const fam = families[i];
            const blocks = await getRawFontBlocks(fam, vfSet.has(fam.toLowerCase()));
            blocks.forEach(function (b) {
                const rm = b.match(/unicode-range\s*:\s*([^;}]+)/i);
                if (unicodeRangeCovers(rm ? rm[1] : '', cps)) kept.push(b);
            });
        }
        if (!kept.length) return '';
        const inlined = await inlineRemoteUrls(kept.join('\n'));
        return inlined.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    }

    function collectFamilies(rootEl, vfFamiliesOut) {
        const set = new Set();
        const nodes = [rootEl].concat(Array.from(rootEl.querySelectorAll('*')));
        nodes.forEach(function (n) {
            if (!n || n.nodeType !== 1) return;
            let ff = '';
            let fvs = '';
            try {
                const cs = global.getComputedStyle(n);
                ff = cs.fontFamily || '';
                fvs = cs.fontVariationSettings || '';
            } catch (_) { ff = ''; fvs = ''; }
            const hasVf = !!(
                (fvs && fvs !== 'normal') ||
                n.hasAttribute('data-vf-axes') ||
                n.hasAttribute('data-vf-font') ||
                (n.classList && n.classList.contains('op-vf-span'))
            );
            ff.split(',').forEach(function (part, idx) {
                const f = part.trim().replace(/^["']|["']$/g, '');
                if (f && !GENERIC_FAMILIES.has(f.toLowerCase())) {
                    set.add(f);
                    if (hasVf && idx === 0 && vfFamiliesOut) vfFamiliesOut.add(f.toLowerCase());
                }
            });
        });
        return Array.from(set);
    }

    function collectCodePoints(rootEl, outSet) {
        const txt = rootEl.textContent || '';
        for (const ch of txt) outSet.add(ch.codePointAt(0));
        return outSet;
    }

    function columnCountOf(ed, host) {
        const inl = parseInt(ed.style.columnCount, 10);
        if (!isNaN(inl) && inl > 1) return inl;
        if (host && host.getAttribute) {
            const a = parseInt(host.getAttribute(ATTR.count), 10);
            if (!isNaN(a) && a > 1) return a;
        }
        try {
            const c = parseInt(global.getComputedStyle(ed).columnCount, 10);
            if (!isNaN(c) && c > 1) return c;
        } catch (_) {}
        return 1;
    }

    function collectBakeTargets(container) {
        const out = [];
        const seenContent = new Set();

        const tryAdd = function (ed, hostHint) {
            if (!ed || ed.nodeType !== 1) return;
            if (ed.closest && ed.closest('[data-op-col-baked="1"]')) return;
            const host = hostHint || (ed.closest ? (ed.closest('.pub-element') || ed.closest('[' + ATTR.count + ']')) : null);
            if (host && (host.getAttribute('data-op-col-baked') === '1' || host.querySelector('.op-col-baked-img'))) return;
            if (columnCountOf(ed, host) <= 1) return;

            let contentEl = ed.closest ? ed.closest('.element-content') : null;
            if (!contentEl) {
                contentEl = (ed.parentElement && ed.parentElement !== container) ? ed.parentElement : ed;
            }
            if (!contentEl || seenContent.has(contentEl)) return;
            if (contentEl.getAttribute('data-op-col-baked') === '1' || contentEl.querySelector('.op-col-baked-img')) return;

            seenContent.add(contentEl);
            out.push({ host: host || contentEl, contentEl: contentEl, ed: ed });
        };

        // 1. Standard text boxes across live clones (.pub-element, contenteditable="true"),
        //    Print/PDF (contenteditable="false"), Email Snapshot (plain divs + contenteditable="false"),
        //    and 3D Flatten (bare .element-content clone).
        const candidates = [];
        if (container.matches && container.matches('[contenteditable], .text-content')) {
            candidates.push(container);
        }
        container.querySelectorAll('[contenteditable], .text-content').forEach(function (n) {
            candidates.push(n);
        });
        candidates.forEach(function (ed) { tryAdd(ed, null); });

        // 2. Fallback for any element carrying data-col-count without contenteditable/.text-content
        const colHosts = [];
        if (container.hasAttribute && container.hasAttribute(ATTR.count)) colHosts.push(container);
        container.querySelectorAll('[' + ATTR.count + ']').forEach(function (h) { colHosts.push(h); });
        colHosts.forEach(function (h) {
            const ed = h.querySelector('.element-content > [contenteditable], [contenteditable], .element-content > .text-content, .text-content, .element-content > div');
            if (ed) tryAdd(ed, h);
        });

        return out;
    }

    const CLONE_PROPS = [
        'font-family', 'font-size', 'font-weight', 'font-stretch', 'font-style', 'font-variant',
        'font-variation-settings', 'font-optical-sizing', 'font-kerning', 'font-feature-settings',
        'font-synthesis-weight', 'font-synthesis-style', 'text-rendering',
        'line-height', 'letter-spacing', 'word-spacing', 'color', 'text-align', 'text-align-last', 'text-justify',
        'text-decoration-line', 'text-decoration-style', 'text-decoration-color', 'text-decoration-thickness',
        'text-underline-offset', 'text-decoration-skip-ink',
        'text-transform', 'text-shadow', 'text-indent', 'direction', 'unicode-bidi',
        'white-space', 'word-break', 'overflow-wrap', 'line-break', 'hyphens', 'tab-size',
        'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
        'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
        'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width',
        'border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style',
        'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
        'border-radius', 'box-sizing', 'vertical-align', 'display', 'list-style-type', 'list-style-position',
        'column-span', 'break-inside', 'break-before', 'break-after', 'orphans', 'widows',
        'background-color', 'background-image', 'background-clip', '-webkit-background-clip',
        '-webkit-text-stroke', '-webkit-text-fill-color', 'opacity'
    ];

    function createLineHeightProbe() {
        const cache = new Map();
        let probeEl = null;

        function sampleTextForNode(el) {
            // Check direct text nodes for any non-ASCII character so Arabic/CJK/Thai fallback metrics match
            let nonAscii = '';
            for (let n = el.firstChild; n; n = n.nextSibling) {
                if (n.nodeType !== 3 || !n.nodeValue) continue;
                const m = n.nodeValue.match(/[^\x00-\x7F]/);
                if (m) { nonAscii = m[0]; break; }
            }
            return nonAscii ? ('Hg' + nonAscii) : 'Hg';
        }

        function measureNormal(el, cs) {
            const sample = sampleTextForNode(el);
            const ff = cs.getPropertyValue('font-family') || '';
            const fs = cs.getPropertyValue('font-size') || '16px';
            const fw = cs.getPropertyValue('font-weight') || '400';
            const fst = cs.getPropertyValue('font-style') || 'normal';
            const fstr = cs.getPropertyValue('font-stretch') || 'normal';
            const fvs = cs.getPropertyValue('font-variation-settings') || 'normal';
            const fos = cs.getPropertyValue('font-optical-sizing') || 'auto';
            const key = ff + '|' + fs + '|' + fw + '|' + fst + '|' + fstr + '|' + fvs + '|' + fos + '|' + sample;
            if (cache.has(key)) return cache.get(key);

            let measured = '';
            try {
                if (!probeEl) {
                    probeEl = document.createElement('div');
                    probeEl.setAttribute('aria-hidden', 'true');
                    probeEl.style.cssText = 'position:fixed; left:-99999px; top:0; width:auto; height:auto; visibility:hidden; pointer-events:none; margin:0; padding:0; border:0; line-height:normal; white-space:pre; display:block;';
                    document.body.appendChild(probeEl);
                }
                probeEl.style.fontFamily = ff;
                probeEl.style.fontSize = fs;
                probeEl.style.fontWeight = fw;
                probeEl.style.fontStyle = fst;
                probeEl.style.fontStretch = fstr;
                probeEl.style.fontVariationSettings = fvs;
                probeEl.style.fontOpticalSizing = fos;
                // Measure 20 lines to capture exact browser line stride without single-line rounding drift
                const LINES = 20;
                const rows = [];
                for (let k = 0; k < LINES; k++) rows.push(sample);
                probeEl.textContent = rows.join('\n');
                const h = probeEl.getBoundingClientRect().height;
                if (h > 0 && Number.isFinite(h)) {
                    measured = (h / LINES).toFixed(3) + 'px';
                }
            } catch (_) {
                measured = '';
            }
            cache.set(key, measured);
            return measured;
        }

        function destroy() {
            if (probeEl && probeEl.parentNode) {
                try { probeEl.parentNode.removeChild(probeEl); } catch (_) {}
            }
            probeEl = null;
            cache.clear();
        }

        return { measureNormal: measureNormal, destroy: destroy };
    }

    function buildStyledClone(srcRoot, lhProbe) {
        const clone = srcRoot.cloneNode(true);
        const origList = [srcRoot].concat(Array.from(srcRoot.querySelectorAll('*')));
        const cloneList = [clone].concat(Array.from(clone.querySelectorAll('*')));
        const map = new Map();
        for (let i = 0; i < cloneList.length; i++) {
            const c = cloneList[i];
            const o = origList[i];
            if (!o || o.nodeType !== 1) continue;
            map.set(o, c);
            const tag = o.tagName ? o.tagName.toUpperCase() : '';
            if (tag === 'BR' || tag === 'WBR') {
                c.removeAttribute('id');
                continue;
            }
            const cs = global.getComputedStyle(o);
            for (let p = 0; p < CLONE_PROPS.length; p++) {
                const prop = CLONE_PROPS[p];
                let v = cs.getPropertyValue(prop);
                if (prop === 'line-height' && (!v || v === 'normal' || isNaN(parseFloat(v))) && lhProbe) {
                    const resolved = lhProbe.measureNormal(o, cs);
                    if (resolved) v = resolved;
                }
                if (v) c.style.setProperty(prop, v);
            }
            if (cs.columnCount && cs.columnCount !== 'auto') {
                c.style.setProperty('column-count', cs.columnCount);
                c.style.setProperty('column-gap', cs.columnGap);
                c.style.setProperty('column-fill', cs.columnFill);
                c.style.setProperty('column-rule-style', cs.columnRuleStyle);
                c.style.setProperty('column-rule-width', cs.columnRuleWidth);
                c.style.setProperty('column-rule-color', cs.columnRuleColor);
            }
            c.removeAttribute('contenteditable');
            c.removeAttribute('spellcheck');
            c.removeAttribute('id');
        }
        return { clone: clone, map: map };
    }

    function measureBorderBoxPx(el, fallbackW, fallbackH) {
        let w = 0;
        let h = 0;
        try {
            const cs = global.getComputedStyle(el);
            const cw = parseFloat(cs.width);
            const ch = parseFloat(cs.height);
            if (Number.isFinite(cw) && cw > 0 && Number.isFinite(ch) && ch > 0) {
                if (cs.boxSizing === 'border-box') {
                    w = cw;
                    h = ch;
                } else {
                    const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
                    const padY = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
                    const bdrX = (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0);
                    const bdrY = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
                    w = cw + padX + bdrX;
                    h = ch + padY + bdrY;
                }
            }
        } catch (_) {}
        if (!(w > 0)) w = el.offsetWidth || fallbackW;
        if (!(h > 0)) h = el.offsetHeight || fallbackH;
        return { w: Math.max(1, w), h: Math.max(1, h) };
    }

    async function bakeOne(target, scale, fontCss, lhProbe) {
        const host = target.host;
        const contentEl = target.contentEl;
        const ed = target.ed;

        const boxW = Math.max(10, Math.round(contentEl.clientWidth || contentEl.offsetWidth || host.offsetWidth || parseFloat(host.style.width) || 200));
        const boxH = Math.max(10, Math.round(contentEl.clientHeight || contentEl.offsetHeight || host.offsetHeight || parseFloat(host.style.height) || 100));

        const built = buildStyledClone(contentEl, lhProbe);
        const root = built.clone;
        root.style.setProperty('box-sizing', 'border-box');
        root.style.setProperty('width', boxW + 'px');
        root.style.setProperty('height', boxH + 'px');
        root.style.setProperty('margin', '0');
        root.style.setProperty('position', 'relative');
        root.style.setProperty('overflow', 'hidden');
        root.style.setProperty('background', 'transparent');
        root.style.setProperty('opacity', '1');
        root.style.setProperty('border', 'none');
        root.style.setProperty('box-shadow', 'none');
        root.style.setProperty('outline', 'none');
        root.style.removeProperty('transform');
        root.style.removeProperty('filter');

        const edClone = built.map.get(ed);
        if (edClone && edClone !== root) {
            const edDim = measureBorderBoxPx(ed, boxW, boxH);
            edClone.style.setProperty('box-sizing', 'border-box');
            edClone.style.setProperty('width', edDim.w.toFixed(2) + 'px');
            edClone.style.setProperty('height', edDim.h.toFixed(2) + 'px');
            edClone.style.setProperty('overflow', 'hidden');
        }

        // Render explicit full-height column dividers across empty and populated columns alike
        // and disable native CSS column-rule so lines never double-draw inside SVG foreignObject.
        removeColumnDividers(root);
        const bakeCfg = getConfig(host);
        if (edClone) {
            edClone.style.setProperty('column-rule', 'none');
            edClone.style.removeProperty('column-rule-style');
            edClone.style.removeProperty('column-rule-width');
            edClone.style.removeProperty('column-rule-color');
        }
        if (bakeCfg.count > 1 && bakeCfg.ruleEnabled) {
            const bakeGeom = computeDividerGeometry(host, contentEl, ed, true);
            const bakeLayer = buildDividerLayerElement(root.ownerDocument || document, bakeGeom, bakeCfg);
            if (bakeLayer) root.appendChild(bakeLayer);
        }

        const baseResetCss = '*, *::before, *::after { box-sizing: border-box; }';
        const styleBlock = '<style>' + baseResetCss + (fontCss ? '\n' + fontCss : '') + '</style>';
        const xhtml = new XMLSerializer().serializeToString(root);
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + boxW + '" height="' + boxH + '" viewBox="0 0 ' + boxW + ' ' + boxH + '">' +
            '<foreignObject x="0" y="0" width="' + boxW + '" height="' + boxH + '">' +
            '<div xmlns="http://www.w3.org/1999/xhtml" style="width:' + boxW + 'px;height:' + boxH + 'px;margin:0;padding:0;overflow:hidden;">' +
            styleBlock +
            xhtml +
            '</div></foreignObject></svg>';

        // Keep full 4x integer scale for tall A4 boxes (e.g. 794x1123 -> 3176x4492) while staying safely under GPU limits
        const MAX_EDGE = 6144;
        const MAX_AREA = 20000000;
        const maxDim = Math.max(boxW, boxH);
        let effScale = (maxDim * scale > MAX_EDGE) ? Math.max(1, MAX_EDGE / maxDim) : scale;
        if (boxW * effScale * boxH * effScale > MAX_AREA) {
            effScale = Math.max(1, Math.min(effScale, Math.sqrt(MAX_AREA / (boxW * boxH))));
        }

        const img = new Image();
        await new Promise(function (resolve, reject) {
            const t = setTimeout(function () { reject(new Error('column svg timeout')); }, 6000);
            img.onload = function () { clearTimeout(t); resolve(); };
            img.onerror = function (err) { clearTimeout(t); reject(err || new Error('column svg error')); };
            img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
        });
        if (typeof img.decode === 'function') {
            try { await img.decode(); } catch (_) {}
        }
        if (fontCss && typeof global.requestAnimationFrame === 'function') {
            await new Promise(function (resolve) { global.requestAnimationFrame(function () { resolve(); }); });
        }

        const cvs = document.createElement('canvas');
        cvs.width = Math.max(1, Math.round(boxW * effScale));
        cvs.height = Math.max(1, Math.round(boxH * effScale));
        const ctx = cvs.getContext('2d');
        if (!ctx) throw new Error('no 2d context');
        ctx.drawImage(img, 0, 0, cvs.width, cvs.height);
        const pngUrl = cvs.toDataURL('image/png');

        const outImg = document.createElement('img');
        outImg.className = 'op-col-baked-img';
        outImg.src = pngUrl;
        outImg.style.cssText = 'position:absolute; top:0; left:0; width:' + boxW + 'px; height:' + boxH + 'px; max-width:none; max-height:none; object-fit:fill; pointer-events:none; border:none; outline:none; display:block;';
        await new Promise(function (resolve) {
            if (outImg.complete) return resolve();
            outImg.onload = resolve;
            outImg.onerror = resolve;
            setTimeout(resolve, 600);
        });

        contentEl.innerHTML = '';
        contentEl.appendChild(outImg);
        if (!contentEl.style.position || contentEl.style.position === 'static') {
            contentEl.style.position = 'relative';
        }
        // Dividers are now baked into outImg; remove any sibling overlay so lines never double-draw
        removeColumnDividers(host);
        if (contentEl.parentElement && contentEl.parentElement !== host) {
            removeColumnDividers(contentEl.parentElement);
        }
        host.setAttribute('data-op-col-baked', '1');
        if (contentEl !== host) contentEl.setAttribute('data-op-col-baked', '1');
        return true;
    }

    async function bakeMultiColumnBoxesForCanvas(container, scaleMultiplier) {
        if (!container || typeof container.querySelectorAll !== 'function') return 0;
        const scale = Math.max(1.5, Math.min(4, parseFloat(scaleMultiplier) || 2));
        const targets = collectBakeTargets(container);
        if (!targets.length) return 0;

        if (document.fonts && document.fonts.ready) {
            try { await withTimeout(document.fonts.ready, 1500); } catch (_) {}
        }

        const famSet = new Set();
        const vfFams = new Set();
        const cps = new Set([32]);
        targets.forEach(function (t) {
            collectFamilies(t.contentEl, vfFams).forEach(function (f) { famSet.add(f); });
            collectCodePoints(t.contentEl, cps);
        });
        let fontCss = '';
        try { fontCss = await buildFontFaceCss(Array.from(famSet), cps, vfFams); } catch (err) {
            console.warn('[TextColumns] font embedding skipped:', err);
        }

        const lhProbe = createLineHeightProbe();
        let baked = 0;
        try {
            for (let i = 0; i < targets.length; i++) {
                try {
                    if (await bakeOne(targets[i], scale, fontCss, lhProbe)) baked++;
                } catch (err) {
                    console.warn('[TextColumns] column bake skipped for element:', err);
                }
            }
        } finally {
            lhProbe.destroy();
        }
        return baked;
    }

    // -------------------------------------------------------------------------
    // Public API
    // -------------------------------------------------------------------------

    global.TextColumnsEngine = {
        _initialized: true,
        MAX_COLUMNS: MAX_COLS,
        getEditable: getEditable,
        getConfig: getConfig,
        apply: apply,
        setCount: setCount,
        isSupportedBox: isSupportedBox,
        toggleDropdown: toggleDropdown,
        closeDropdown: closeDropdown,
        openMoreColumnsModal: openMoreColumnsModal,
        updateOverflowIndicator: updateOverflowIndicator,
        scanAndObserve: scanAndObserve,
        measureBalancedHeight: measureBalancedHeight,
        syncRibbonUI: syncRibbonUI,
        renderColumnDividers: renderColumnDividers,
        syncDividersInContainer: syncDividersInContainer,
        pxToUnit: pxToUnit,
        unitToPx: unitToPx,
        bakeMultiColumnBoxesForCanvas: bakeMultiColumnBoxesForCanvas
    };
})(window);
