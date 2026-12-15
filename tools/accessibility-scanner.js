window.AccessibilityScanner = {
    issues: [],
    ignoredKeys: new Set(),

    toggleSidebar: function() {
        const sidebar = document.getElementById('op-a11y-sidebar');
        if (sidebar) {
            if (sidebar.classList.contains('visible')) {
                sidebar.classList.remove('visible');
            } else {
                if (typeof window.retractOtherSidebars === 'function') {
                    window.retractOtherSidebars('op-a11y-sidebar');
                } else {
                    document.getElementById('op-table-sidebar')?.classList.remove('visible');
                    document.getElementById('op-image-sidebar')?.classList.remove('visible');
                    document.getElementById('op-wordart-sidebar')?.classList.remove('visible');
                    document.getElementById('op-dimensions-sidebar')?.classList.remove('visible');
                    document.getElementById('op-design-checker-sidebar')?.classList.remove('visible');
                    document.getElementById('op-writing-analyzer-sidebar')?.classList.remove('visible');
                }
                sidebar.classList.add('visible');
                this.scanDocument();
            }
        }
    },

    _colorProbe: null,

    _getColorProbe: function() {
        if (this._colorProbe && this._colorProbe.isConnected) return this._colorProbe;
        if (!document.body) return null;
        const probe = document.createElement('div');
        probe.id = 'op-a11y-color-probe';
        probe.setAttribute('aria-hidden', 'true');
        probe.style.cssText = 'position:fixed; left:-9999px; top:-9999px; width:1px; height:1px; pointer-events:none; visibility:hidden; contain:strict;';
        document.body.appendChild(probe);
        this._colorProbe = probe;
        return probe;
    },

    escapeHtml: function(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },

    luminance: function(r, g, b) {
        const a = [r, g, b].map(function(v) {
            v /= 255;
            return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        });
        return a[0] * 0.2126 + a[1] * 0.7152 + a[2] * 0.0722;
    },

    contrastRatio: function(rgb1, rgb2) {
        const lum1 = this.luminance(rgb1[0], rgb1[1], rgb1[2]);
        const lum2 = this.luminance(rgb2[0], rgb2[1], rgb2[2]);
        const brightest = Math.max(lum1, lum2);
        const darkest = Math.min(lum1, lum2);
        return (brightest + 0.05) / (darkest + 0.05);
    },

    compositeOver: function(fgRgba, bgRgb) {
        if (!fgRgba) return bgRgb ? [bgRgb[0], bgRgb[1], bgRgb[2]] : [255, 255, 255];
        const a = (fgRgba.length >= 4 && Number.isFinite(fgRgba[3])) ? Math.max(0, Math.min(1, fgRgba[3])) : 1;
        const bg = bgRgb || [255, 255, 255];
        return [
            Math.round(fgRgba[0] * a + bg[0] * (1 - a)),
            Math.round(fgRgba[1] * a + bg[1] * (1 - a)),
            Math.round(fgRgba[2] * a + bg[2] * (1 - a))
        ];
    },

    parseColorRgba: function(colorStr) {
        if (!colorStr || typeof colorStr !== 'string') return null;
        const trimmed = colorStr.trim();
        if (!trimmed) return null;
        const lower = trimmed.toLowerCase();
        if (lower === 'transparent' || lower === 'none' || lower === 'inherit' || lower === 'initial' || lower === 'unset') {
            return lower === 'transparent' ? [0, 0, 0, 0] : null;
        }
        if (lower.includes('gradient(')) {
            const stops = trimmed.match(/(rgba?\([^)]+\)|hsla?\([^)]+\)|#[0-9a-f]{3,8}|var\([^)]+\))/gi);
            if (stops && stops.length > 0) {
                const parsedStops = stops.map(s => this.parseColorRgba(s)).filter(Boolean);
                if (parsedStops.length > 0) {
                    const avg = [0, 0, 0, 0];
                    parsedStops.forEach(c => {
                        avg[0] += c[0];
                        avg[1] += c[1];
                        avg[2] += c[2];
                        avg[3] += (c[3] !== undefined ? c[3] : 1);
                    });
                    return [
                        Math.round(avg[0] / parsedStops.length),
                        Math.round(avg[1] / parsedStops.length),
                        Math.round(avg[2] / parsedStops.length),
                        avg[3] / parsedStops.length
                    ];
                }
            }
            return null;
        }
        const probe = this._getColorProbe();
        if (!probe) return null;
        probe.style.color = '';
        probe.style.color = trimmed;
        if (!probe.style.color) return null;
        const computed = window.getComputedStyle(probe).color;
        if (!computed) return null;
        const m = computed.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)/i);
        if (m) {
            return [
                Math.round(parseFloat(m[1])),
                Math.round(parseFloat(m[2])),
                Math.round(parseFloat(m[3])),
                m[4] !== undefined ? parseFloat(m[4]) : 1
            ];
        }
        return null;
    },

    parseColor: function(colorStr, fallbackBg) {
        const rgba = this.parseColorRgba(colorStr);
        if (!rgba) return fallbackBg ? [fallbackBg[0], fallbackBg[1], fallbackBg[2]] : null;
        return this.compositeOver(rgba, fallbackBg || [255, 255, 255]);
    },

    rgbToHex: function(rgb) {
        if (!rgb || rgb.length < 3) return '#000000';
        const toHex = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
        return '#' + toHex(rgb[0]) + toHex(rgb[1]) + toHex(rgb[2]);
    },

    parseCssDeclaration: function(cssText, propName) {
        if (!cssText || typeof cssText !== 'string') return '';
        const probe = this._getColorProbe();
        if (!probe) return '';
        const prev = probe.style.cssText;
        probe.style.cssText = cssText;
        const val = probe.style.getPropertyValue(propName) || '';
        probe.style.cssText = prev;
        return val.trim();
    },

    resolvePageBackgroundRgb: function(pageObj, pageIndex) {
        const paper = document.getElementById('paper');
        if (pageObj && pageObj.themeSettings && pageObj.themeSettings.saved) {
            const c1 = this.parseColorRgba(pageObj.themeSettings.c1);
            const c2 = this.parseColorRgba(pageObj.themeSettings.c2);
            if (c1 && c2 && c1[3] > 0.05 && c2[3] > 0.05) {
                return [
                    Math.round((c1[0] + c2[0]) / 2),
                    Math.round((c1[1] + c2[1]) / 2),
                    Math.round((c1[2] + c2[2]) / 2)
                ];
            }
            if (c1 && c1[3] > 0.05) return this.compositeOver(c1, [255, 255, 255]);
        }
        if (paper && typeof state !== 'undefined' && state.currentPageIndex === pageIndex) {
            const themeEl = paper.querySelector('.op-theme-container');
            if (themeEl) {
                const tStyle = window.getComputedStyle(themeEl);
                const tBgImg = tStyle.backgroundImage;
                if (tBgImg && tBgImg !== 'none' && tBgImg.includes('gradient(')) {
                    const gRgba = this.parseColorRgba(tBgImg);
                    if (gRgba && gRgba[3] > 0.05) return this.compositeOver(gRgba, [255, 255, 255]);
                }
                const tBgCol = this.parseColorRgba(tStyle.backgroundColor);
                if (tBgCol && tBgCol[3] > 0.05) return this.compositeOver(tBgCol, [255, 255, 255]);
            }
        }
        if (pageObj && pageObj.background) {
            const bgRgba = this.parseColorRgba(pageObj.background);
            if (bgRgba && bgRgba[3] > 0.05) {
                return this.compositeOver(bgRgba, [255, 255, 255]);
            }
        }
        return [255, 255, 255];
    },

    decodeSvgDataUri: function(src) {
        if (!src || typeof src !== 'string') return '';
        const trimmed = src.trim();
        if (!/^data:image\/svg\+xml/i.test(trimmed)) return '';
        const commaIdx = trimmed.indexOf(',');
        if (commaIdx === -1) return '';
        const header = trimmed.slice(0, commaIdx).toLowerCase();
        const payload = trimmed.slice(commaIdx + 1);
        try {
            if (header.includes(';base64')) {
                const bin = atob(payload.replace(/\s+/g, ''));
                try {
                    return decodeURIComponent(escape(bin));
                } catch (_) {
                    return bin;
                }
            }
            return decodeURIComponent(payload);
        } catch (_) {
            return '';
        }
    },

    extractFillFromSvgRoot: function(svgRoot, useComputed) {
        if (!svgRoot) return null;
        const prims = svgRoot.querySelectorAll('path, polygon, rect, ellipse, circle');
        for (let i = 0; i < prims.length; i++) {
            const p = prims[i];
            if (p.getAttribute('data-shape-overlay') === 'shade') continue;
            if (p.closest && p.closest('defs, clipPath, mask, marker')) continue;
            let fill = (p.style && p.style.fill) || p.getAttribute('fill') || '';
            if ((!fill || fill === 'inherit') && useComputed && typeof window.getComputedStyle === 'function') {
                const comp = window.getComputedStyle(p);
                if (comp && comp.fill) fill = comp.fill;
            }
            if (!fill) {
                const gAncestor = p.closest && p.closest('g[fill]');
                if (gAncestor) fill = gAncestor.getAttribute('fill') || '';
            }
            if (!fill) continue;
            const lowerFill = fill.trim().toLowerCase();
            if (lowerFill === 'none' || lowerFill === 'transparent') continue;
            if (lowerFill.startsWith('url(')) {
                const idMatch = fill.match(/url\(\s*['"]?#([^'")]+)['"]?\s*\)/i);
                if (idMatch && svgRoot.querySelector) {
                    const grad = svgRoot.querySelector('#' + CSS.escape(idMatch[1]));
                    if (grad) {
                        const stops = grad.querySelectorAll('stop');
                        if (stops.length > 0) {
                            const stopCol = stops[0].getAttribute('stop-color') || (stops[0].style && stops[0].style.stopColor);
                            const gRgba = this.parseColorRgba(stopCol);
                            if (gRgba && gRgba[3] > 0.05) return gRgba;
                        }
                    }
                }
                continue;
            }
            const rgba = this.parseColorRgba(fill);
            if (rgba && rgba[3] > 0.05) {
                const fillOp = parseFloat(p.getAttribute('fill-opacity') || (p.style && p.style.fillOpacity) || '1');
                const elOp = parseFloat(p.getAttribute('opacity') || (p.style && p.style.opacity) || '1');
                const mult = (Number.isFinite(fillOp) ? fillOp : 1) * (Number.isFinite(elOp) ? elOp : 1);
                if (rgba[3] * mult > 0.05) {
                    return [rgba[0], rgba[1], rgba[2], Math.min(1, rgba[3] * mult)];
                }
            }
        }
        const stops = svgRoot.querySelectorAll('defs linearGradient stop, defs radialGradient stop');
        if (stops.length > 0) {
            const firstStop = stops[0].getAttribute('stop-color') || (stops[0].style && stops[0].style.stopColor);
            const rgba = this.parseColorRgba(firstStop);
            if (rgba && rgba[3] > 0.05) return rgba;
        }
        return null;
    },

    resolveShapeFillRgba: function(el, tempDiv, liveEl) {
        if (el && el.bg) {
            const fromBg = this.parseColorRgba(el.bg);
            if (fromBg && fromBg[3] > 0.05) return fromBg;
        }
        // 1. Live DOM inline <svg> (supports computed CSS fills)
        if (liveEl) {
            const liveSvg = liveEl.querySelector('.element-content svg') || liveEl.querySelector('svg');
            if (liveSvg) {
                const liveRgba = this.extractFillFromSvgRoot(liveSvg, true);
                if (liveRgba && liveRgba[3] > 0.05) return liveRgba;
            }
        }
        // 2. Serialized inline <svg>
        if (tempDiv) {
            const svg = tempDiv.querySelector('svg');
            if (svg) {
                const serRgba = this.extractFillFromSvgRoot(svg, false);
                if (serRgba && serRgba[3] > 0.05) return serRgba;
            }
        }
        // 3. Imported .pub / clipart SVG stored as data:image/svg+xml in imgSrc or <img>
        const svgSrc = (el && el.imgSrc) || (tempDiv && tempDiv.querySelector('img') && tempDiv.querySelector('img').getAttribute('src')) || '';
        if (svgSrc && /^data:image\/svg\+xml/i.test(svgSrc.trim())) {
            const markup = this.decodeSvgDataUri(svgSrc);
            if (markup) {
                const holder = document.createElement('div');
                holder.innerHTML = markup;
                const parsedSvg = holder.querySelector('svg');
                if (parsedSvg) {
                    const uriRgba = this.extractFillFromSvgRoot(parsedSvg, false);
                    if (uriRgba && uriRgba[3] > 0.05) return uriRgba;
                }
            }
        }
        return null;
    },

    resolveElementBackgroundRgb: function(el, elIndex, pageElements, pageBgRgb, tempDiv, liveMap) {
        let baseBg = pageBgRgb || [255, 255, 255];

        const elLeft = parseFloat(el.left) || 0;
        const elTop = parseFloat(el.top) || 0;
        const elW = parseFloat(el.width) || 0;
        const elH = parseFloat(el.height) || 0;
        const cx = elLeft + elW / 2;
        const cy = elTop + elH / 2;
        const elZ = parseInt(el.zIndex, 10) || 0;

        if (Array.isArray(pageElements) && elW > 0 && elH > 0) {
            const behind = [];
            for (let j = 0; j < pageElements.length; j++) {
                if (j === elIndex) continue;
                const other = pageElements[j];
                if (!other || other.isBorder) continue;
                const oZ = parseInt(other.zIndex, 10) || 0;
                if (oZ > elZ || (oZ === elZ && j > elIndex)) continue;
                const oL = parseFloat(other.left) || 0;
                const oT = parseFloat(other.top) || 0;
                const oW = parseFloat(other.width) || 0;
                const oH = parseFloat(other.height) || 0;
                if (cx >= oL && cx <= oL + oW && cy >= oT && cy <= oT + oH) {
                    behind.push({ other, z: oZ, idx: j });
                }
            }
            behind.sort((a, b) => (a.z - b.z) || (a.idx - b.idx));
            for (let k = 0; k < behind.length; k++) {
                const o = behind[k].other;
                const oUid = o.uid || (o.filterAttributes && o.filterAttributes['data-el-uid']) || o.id || '';
                const oLive = (liveMap && oUid) ? (liveMap.get(oUid) || null) : null;
                let oRgba = null;
                if (o.bg) oRgba = this.parseColorRgba(o.bg);
                if (!oRgba && o.contentCssText) {
                    const bgCol = this.parseCssDeclaration(o.contentCssText, 'background-color') || this.parseCssDeclaration(o.contentCssText, 'background');
                    if (bgCol) oRgba = this.parseColorRgba(bgCol);
                }
                if (!oRgba && (o.type === 'shape' || (o.innerHTML && o.innerHTML.includes('<svg')) || (o.imgSrc && /^data:image\/svg\+xml/i.test(o.imgSrc.trim())))) {
                    const oDiv = o.innerHTML ? document.createElement('div') : null;
                    if (oDiv) oDiv.innerHTML = o.innerHTML;
                    oRgba = this.resolveShapeFillRgba(o, oDiv, oLive);
                }
                if (oRgba && oRgba[3] > 0.05) {
                    baseBg = this.compositeOver(oRgba, baseBg);
                }
            }
        }

        const elUid = el.uid || (el.filterAttributes && el.filterAttributes['data-el-uid']) || el.id || '';
        const selfLive = (liveMap && elUid) ? (liveMap.get(elUid) || null) : null;
        let ownRgba = null;
        if (el.type === 'shape') {
            ownRgba = this.resolveShapeFillRgba(el, tempDiv, selfLive);
        }
        if (!ownRgba && el.bg) {
            ownRgba = this.parseColorRgba(el.bg);
        }
        if (!ownRgba && el.contentCssText) {
            const bgCol = this.parseCssDeclaration(el.contentCssText, 'background-color') || this.parseCssDeclaration(el.contentCssText, 'background');
            if (bgCol) ownRgba = this.parseColorRgba(bgCol);
        }
        if (ownRgba && ownRgba[3] > 0.05) {
            baseBg = this.compositeOver(ownRgba, baseBg);
        }

        if (tempDiv) {
            const editable = tempDiv.querySelector('[contenteditable="true"], .shape-text');
            if (editable && editable.style) {
                const innerBg = editable.style.backgroundColor || editable.style.background;
                if (innerBg) {
                    const innerRgba = this.parseColorRgba(innerBg);
                    if (innerRgba && innerRgba[3] > 0.05) {
                        baseBg = this.compositeOver(innerRgba, baseBg);
                    }
                }
            }
        }
        return baseBg;
    },

    parseFontSizePx: function(sizeStr, inheritedPx) {
        const base = inheritedPx || 16;
        if (!sizeStr) return base;
        const s = String(sizeStr).trim().toLowerCase();
        const m = s.match(/^([\d.]+)\s*(px|pt|em|rem|%)?$/);
        if (!m) return base;
        const val = parseFloat(m[1]);
        if (!Number.isFinite(val) || val <= 0) return base;
        const unit = m[2] || 'px';
        if (unit === 'pt') return val * (96 / 72);
        if (unit === 'em' || unit === 'rem') return val * base;
        if (unit === '%') return (val / 100) * base;
        return val;
    },

    isBoldWeight: function(weightStr, tagName, inheritedBold) {
        if (tagName === 'B' || tagName === 'STRONG' || tagName === 'H1' || tagName === 'H2' || tagName === 'H3' || tagName === 'TH') {
            if (!weightStr) return true;
        }
        if (!weightStr) return !!inheritedBold;
        const s = String(weightStr).trim().toLowerCase();
        if (s === 'bold' || s === 'bolder') return true;
        if (s === 'normal' || s === 'lighter') return false;
        const n = parseInt(s, 10);
        if (Number.isFinite(n)) return n >= 700;
        return !!inheritedBold;
    },

    collectTextRuns: function(rootNode, baseColorStr, baseBgRgb, baseSizePx, baseBold) {
        const runs = [];
        const self = this;

        function walk(node, curColorStr, curBgRgb, curSizePx, curBold) {
            if (!node) return;
            if (node.nodeType === 3) {
                const txt = (node.textContent || '').trim();
                if (txt.length > 0) {
                    runs.push({
                        text: txt,
                        colorStr: curColorStr,
                        bgRgb: curBgRgb,
                        fontSizePx: curSizePx,
                        isBold: curBold
                    });
                }
                return;
            }
            if (node.nodeType !== 1) return;
            const tag = (node.tagName || '').toUpperCase();
            if (tag === 'SVG' || tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT') return;
            if (node.style && (node.style.display === 'none' || node.style.visibility === 'hidden')) return;

            let nextColor = curColorStr;
            let nextBg = curBgRgb;
            let nextSize = curSizePx;
            let nextBold = curBold;

            if (tag === 'H1' && !node.style.fontSize) nextSize = Math.max(curSizePx, 28);
            else if (tag === 'H2' && !node.style.fontSize) nextSize = Math.max(curSizePx, 22);
            else if (tag === 'H3' && !node.style.fontSize) nextSize = Math.max(curSizePx, 19);

            if (node.getAttribute && node.getAttribute('color')) {
                nextColor = node.getAttribute('color');
            }
            if (node.style) {
                if (node.style.color) nextColor = node.style.color;
                if (node.style.backgroundColor || node.style.background) {
                    const bgRgba = self.parseColorRgba(node.style.backgroundColor || node.style.background);
                    if (bgRgba && bgRgba[3] > 0.05) {
                        nextBg = self.compositeOver(bgRgba, curBgRgb);
                    }
                }
                if (node.style.fontSize) {
                    nextSize = self.parseFontSizePx(node.style.fontSize, curSizePx);
                }
                nextBold = self.isBoldWeight(node.style.fontWeight, tag, curBold);
            } else {
                nextBold = self.isBoldWeight('', tag, curBold);
            }

            const children = node.childNodes;
            for (let i = 0; i < children.length; i++) {
                walk(children[i], nextColor, nextBg, nextSize, nextBold);
            }
        }

        walk(rootNode, baseColorStr || '#000000', baseBgRgb || [255, 255, 255], baseSizePx || 16, !!baseBold);
        return runs;
    },

    getOptimalTextColorForBg: function(bgRgb) {
        const blackRatio = this.contrastRatio([0, 0, 0], bgRgb);
        const whiteRatio = this.contrastRatio([255, 255, 255], bgRgb);
        return whiteRatio >= blackRatio ? '#ffffff' : '#000000';
    },

    getElementUid: function(el, pageIndex, elIndex) {
        if (!el) return `p${pageIndex}-e${elIndex}`;
        return el.uid || (el.filterAttributes && el.filterAttributes['data-el-uid']) || el.id || `p${pageIndex}-e${elIndex}`;
    },

    makeIssueKey: function(type, pageIndex, uid, extra) {
        return `${type}::${pageIndex}::${uid || 'page'}${extra ? '::' + extra : ''}`;
    },

    ignoreIssue: function(issueId) {
        const issue = this.issues.find(i => i.id === issueId);
        if (!issue) return;
        this.ignoredKeys.add(issue.key);
        this.issues = this.issues.filter(i => i.id !== issueId);
        this.renderSidebar();
    },

    resetIgnored: function() {
        this.ignoredKeys.clear();
        this.scanDocument();
    },

    locateIssue: function(issueId) {
        const issue = this.issues.find(i => i.id === issueId);
        if (!issue) return;
        if (issue.uid && typeof window.highlightIssueElement === 'function') {
            window.highlightIssueElement(issue.uid, issue.pageIndex, { closeDialog: false, durationMs: 2500 });
        } else if (typeof state !== 'undefined' && state.currentPageIndex !== issue.pageIndex && typeof window.switchPage === 'function') {
            window.switchPage(issue.pageIndex);
        }
    },

    scanDocument: function() {
        if (typeof serializeCurrentPage === 'function' && typeof state !== 'undefined' && state.pages) {
            state.pages[state.currentPageIndex] = serializeCurrentPage();
        }

        this.issues = [];
        let issueIdCounter = 0;
        const isRtl = document.documentElement && document.documentElement.dir === 'rtl';

        if (typeof state === 'undefined' || !Array.isArray(state.pages)) {
            this.renderSidebar();
            return;
        }

        const paper = document.getElementById('paper');
        const liveMap = new Map();
        if (paper) {
            paper.querySelectorAll('.pub-element:not(.master-page-element)').forEach(node => {
                const uid = node.getAttribute('data-el-uid');
                if (uid) liveMap.set(uid, node);
                if (node.id && !liveMap.has(node.id)) liveMap.set(node.id, node);
            });
        }

        for (let i = 0; i < state.pages.length; i++) {
            const p = state.pages[i];
            if (!p || !Array.isArray(p.elements)) continue;

            const isLivePage = Boolean(
                paper && (
                    i === state.currentPageIndex ||
                    (paper.dataset && (
                        parseInt(paper.dataset.spreadLeftIndex, 10) === i ||
                        parseInt(paper.dataset.spreadRightIndex, 10) === i
                    ))
                )
            );
            const pageLiveMap = isLivePage ? liveMap : null;

            const pageBgRgb = this.resolvePageBackgroundRgb(p, i);
            const headingEntries = [];

            p.elements.forEach((el, index) => {
                if (!el || el.isBorder) return;
                const uid = this.getElementUid(el, i, index);
                const elType = (el.type || '').toLowerCase();

                // Rule 1: Missing Alt Text on images and charts
                const needsAlt = Boolean(el.imgSrc || elType === 'image' || elType === 'chart');
                if (needsAlt && elType !== 'emoji') {
                    const altVal = (el.altText || (el.filterAttributes && (el.filterAttributes['data-alt'] || el.filterAttributes['aria-label'])) || '').trim();
                    if (!altVal) {
                        const key = this.makeIssueKey('altText', i, uid);
                        if (!this.ignoredKeys.has(key)) {
                            this.issues.push({
                                id: issueIdCounter++,
                                key: key,
                                status: 'open',
                                type: 'altText',
                                pageIndex: i,
                                elIndex: index,
                                uid: uid,
                                fixable: true,
                                title: 'Missing Alt Text',
                                desc: elType === 'chart'
                                    ? 'A chart on this page is missing alternative text for screen readers.'
                                    : 'An image on this page is missing alternative text.',
                                icon: elType === 'chart' ? 'fa-chart-bar' : 'fa-image',
                                severity: 'error'
                            });
                        }
                    }
                }

                // Rule 2 & 3: Contrast & Heading Hierarchy on elements with real text
                if (el.innerHTML && elType !== 'image' && elType !== 'emoji') {
                    const tempDiv = document.createElement('div');
                    tempDiv.innerHTML = el.innerHTML;

                    let textRoot = tempDiv;
                    if (elType === 'shape') {
                        const shapeTextNode = tempDiv.querySelector('.shape-text');
                        if (!shapeTextNode) textRoot = null;
                        else textRoot = shapeTextNode;
                    }

                    if (textRoot) {
                        const baseFgStr = this.parseCssDeclaration(el.contentCssText, 'color') || '#000000';
                        const baseSizePx = this.parseFontSizePx(this.parseCssDeclaration(el.contentCssText, 'font-size'), 16);
                        const baseBold = this.isBoldWeight(this.parseCssDeclaration(el.contentCssText, 'font-weight'), '', false);
                        const resolvedBgRgb = this.resolveElementBackgroundRgb(el, index, p.elements, pageBgRgb, tempDiv, pageLiveMap);

                        const runs = this.collectTextRuns(textRoot, baseFgStr, resolvedBgRgb, baseSizePx, baseBold);
                        let worstRun = null;

                        for (let r = 0; r < runs.length; r++) {
                            const run = runs[r];
                            const fgRgb = this.parseColor(run.colorStr, run.bgRgb);
                            if (!fgRgb || !run.bgRgb) continue;
                            const isLarge = run.fontSizePx >= 24 || (run.fontSizePx >= 18.67 && run.isBold);
                            const minReq = isLarge ? 3.0 : 4.5;
                            const ratio = this.contrastRatio(fgRgb, run.bgRgb);
                            if (ratio < minReq) {
                                if (!worstRun || ratio < worstRun.ratio) {
                                    worstRun = {
                                        ratio: ratio,
                                        minReq: minReq,
                                        isLarge: isLarge,
                                        fgRgb: fgRgb,
                                        bgRgb: run.bgRgb
                                    };
                                }
                            }
                        }

                        if (worstRun) {
                            const key = this.makeIssueKey('contrast', i, uid);
                            if (!this.ignoredKeys.has(key)) {
                                const ratioStr = worstRun.ratio.toFixed(2);
                                const reqStr = worstRun.minReq.toFixed(1);
                                this.issues.push({
                                    id: issueIdCounter++,
                                    key: key,
                                    status: 'open',
                                    type: 'contrast',
                                    pageIndex: i,
                                    elIndex: index,
                                    uid: uid,
                                    fixable: true,
                                    fgRgb: worstRun.fgRgb,
                                    bgRgb: worstRun.bgRgb,
                                    title: 'Low Color Contrast',
                                    desc: worstRun.isLarge
                                        ? `Large text contrast ratio is ${ratioStr}:1 (minimum ${reqStr}:1).`
                                        : `Text contrast ratio is ${ratioStr}:1 (minimum ${reqStr}:1).`,
                                    icon: 'fa-adjust',
                                    severity: 'warning'
                                });
                            }
                        }

                        const headings = textRoot.querySelectorAll('h1, h2, h3, h4, h5, h6');
                        if (headings.length > 0) {
                            const elTop = parseFloat(el.top) || 0;
                            const elLeft = parseFloat(el.left) || 0;
                            headings.forEach((h, hIdx) => {
                                if (!(h.textContent || '').trim()) return;
                                headingEntries.push({
                                    level: parseInt(h.tagName.substring(1), 10),
                                    top: elTop,
                                    left: elLeft,
                                    elIndex: index,
                                    hIdx: hIdx,
                                    uid: uid
                                });
                            });
                        }
                    }
                }
            });

            headingEntries.sort((a, b) => {
                const bandA = Math.round(a.top / 16);
                const bandB = Math.round(b.top / 16);
                if (bandA !== bandB) return bandA - bandB;
                if (a.left !== b.left) return isRtl ? (b.left - a.left) : (a.left - b.left);
                if (a.elIndex !== b.elIndex) return a.elIndex - b.elIndex;
                return a.hIdx - b.hIdx;
            });

            let pageHasH1 = false;
            let prevLevel = 0;
            headingEntries.forEach((entry) => {
                if (entry.level === 1) pageHasH1 = true;
                if (prevLevel !== 0 && entry.level > prevLevel + 1) {
                    const key = this.makeIssueKey('headingJump', i, entry.uid, `H${prevLevel}-H${entry.level}`);
                    if (!this.ignoredKeys.has(key)) {
                        this.issues.push({
                            id: issueIdCounter++,
                            key: key,
                            status: 'open',
                            type: 'headingJump',
                            pageIndex: i,
                            elIndex: entry.elIndex,
                            uid: entry.uid,
                            fixable: false,
                            title: 'Illogical Heading Structure',
                            desc: `Heading jumps from H${prevLevel} to H${entry.level}.`,
                            icon: 'fa-heading',
                            severity: 'warning'
                        });
                    }
                }
                prevLevel = entry.level;
            });

            if (headingEntries.length > 0 && !pageHasH1) {
                const key = this.makeIssueKey('missingH1', i, 'page');
                if (!this.ignoredKeys.has(key)) {
                    this.issues.push({
                        id: issueIdCounter++,
                        key: key,
                        status: 'open',
                        type: 'missingH1',
                        pageIndex: i,
                        elIndex: -1,
                        uid: '',
                        fixable: true,
                        pageBgRgb: pageBgRgb,
                        title: 'Missing Page Title (H1)',
                        desc: 'This page has headings but no primary H1 heading.',
                        icon: 'fa-heading',
                        severity: 'error'
                    });
                }
            }
        }

        this.renderSidebar();
    },

    renderSidebar: function() {
        const container = document.getElementById('a11y-results-container');
        if (!container) return;

        const ignoredCount = this.ignoredKeys.size;
        const toolbarHtml = `
            <div class="op-inspector-toolbar">
                <button type="button" class="op-inspector-rescan-btn" onclick="window.AccessibilityScanner.scanDocument()">
                    <i class="fas fa-sync-alt"></i> Re-scan
                </button>
                ${ignoredCount > 0 ? `<button type="button" class="op-inspector-reset-btn" onclick="window.AccessibilityScanner.resetIgnored()">Reset Ignored (${ignoredCount})</button>` : ''}
            </div>
        `;

        if (this.issues.length === 0) {
            container.innerHTML = toolbarHtml + `
                <div class="op-inspector-empty">
                    <i class="fas fa-check-circle op-inspector-empty-icon"></i>
                    <h3>Accessibility Good!</h3>
                    <p>No major issues found on any pages.</p>
                </div>
            `;
            return;
        }

        const openCount = this.issues.filter(i => i.status !== 'fixed').length;
        const fixedCount = this.issues.filter(i => i.status === 'fixed').length;

        let summaryHtml = '';
        if (openCount === 0 && fixedCount > 0) {
            summaryHtml = `
                <div class="op-inspector-counts">
                    <span class="op-count-pill op-sev-fixed"><i class="fas fa-check-circle"></i> All Issues Fixed (${fixedCount})</span>
                </div>
            `;
        } else if (fixedCount > 0) {
            summaryHtml = `
                <div class="op-inspector-counts">
                    <span class="op-count-pill op-sev-error"><i class="fas fa-exclamation-triangle"></i> ${openCount} ${openCount === 1 ? 'Issue Remaining' : 'Issues Remaining'}</span>
                    <span class="op-count-pill op-sev-fixed"><i class="fas fa-check-circle"></i> ${fixedCount} Fixed</span>
                </div>
            `;
        } else {
            summaryHtml = `
                <div class="op-inspector-summary op-severity-error">
                    <i class="fas fa-exclamation-triangle"></i> ${openCount} Issues Found
                </div>
            `;
        }

        let html = toolbarHtml + summaryHtml;

        this.issues.forEach(issue => {
            if (issue.status === 'fixed') {
                const locateBtn = issue.uid
                    ? `<button type="button" class="op-issue-btn op-issue-btn-secondary" onclick="window.AccessibilityScanner.locateIssue(${issue.id})" title="Locate Element"><i class="fas fa-crosshairs"></i> Locate</button>`
                    : '';
                const undoBtn = issue.undoPayload
                    ? `<button type="button" class="op-issue-btn op-issue-btn-undo" onclick="window.AccessibilityScanner.undoFix(${issue.id})" title="Undo this fix"><i class="fas fa-undo"></i> Undo</button>`
                    : '';
                html += `
                    <div class="op-issue-card op-sev-fixed">
                        <div class="op-issue-card-header">
                            <span class="op-issue-card-title"><i class="fas fa-check-circle"></i> ${issue.title}</span>
                            <span class="op-issue-fixed-pill"><i class="fas fa-check"></i> Fixed</span>
                        </div>
                        <div class="op-issue-card-desc">${this.escapeHtml(issue.fixSummary || '')}</div>
                        <div class="op-issue-card-actions">
                            ${locateBtn}
                            ${undoBtn}
                        </div>
                    </div>
                `;
                return;
            }

            const sevClass = issue.severity === 'error' ? 'op-sev-error' : 'op-sev-warning';
            const locateBtn = issue.uid
                ? `<button type="button" class="op-issue-btn op-issue-btn-secondary" onclick="window.AccessibilityScanner.locateIssue(${issue.id})" title="Locate Element"><i class="fas fa-crosshairs"></i> Locate</button>`
                : '';
            const fixBtn = issue.fixable
                ? `<button type="button" class="op-issue-btn op-issue-btn-primary" onclick="window.AccessibilityScanner.fixIssue(${issue.id})"><i class="fas fa-wrench"></i> Fix</button>`
                : '';
            const ignoreBtn = `<button type="button" class="op-issue-btn op-issue-btn-ghost" onclick="window.AccessibilityScanner.ignoreIssue(${issue.id})" title="Ignore this issue"><i class="fas fa-eye-slash"></i> Ignore</button>`;

            html += `
                <div class="op-issue-card ${sevClass}">
                    <div class="op-issue-card-header">
                        <span class="op-issue-card-title"><i class="fas ${issue.icon}"></i> ${issue.title}</span>
                        <span class="op-issue-page-pill">Page ${issue.pageIndex + 1}</span>
                    </div>
                    <div class="op-issue-card-desc">${issue.desc}</div>
                    <div class="op-issue-card-actions">
                        ${locateBtn}
                        ${fixBtn}
                        ${ignoreBtn}
                    </div>
                </div>
            `;
        });

        container.innerHTML = html;
    },

    fixIssue: function(issueId) {
        const issue = this.issues.find(i => i.id === issueId);
        if (!issue || issue.status === 'fixed') return;

        const runFixOnElement = (targetEl) => {
            if (issue.type === 'altText') {
                if (!targetEl || !window.ContextMenuActions || !ContextMenuActions.setAltText) return;
                const img = targetEl.querySelector('img');
                const undoSnap = {
                    kind: 'altText',
                    pageIndex: issue.pageIndex,
                    uid: issue.uid,
                    hadImg: !!img,
                    prevImgAlt: img ? (img.getAttribute('alt')) : null,
                    prevDataAlt: targetEl.getAttribute('data-alt'),
                    prevAriaLabel: targetEl.getAttribute('aria-label')
                };
                ContextMenuActions.setAltText({
                    skipAutoRescan: true,
                    onSave: (nextAlt) => {
                        if (nextAlt && nextAlt.trim()) {
                            issue.status = 'fixed';
                            issue.undoPayload = undoSnap;
                            issue.fixSummary = `Set Alt Text: "${nextAlt.trim()}"`;
                            if (typeof window.highlightIssueElement === 'function') {
                                window.highlightIssueElement(issue.uid, issue.pageIndex, { closeDialog: false, durationMs: 2500 });
                            }
                            this.renderSidebar();
                        }
                    }
                });
            } else if (issue.type === 'contrast') {
                if (!targetEl) return;
                const bgRgb = issue.bgRgb || [255, 255, 255];
                const beforeHex = this.rgbToHex(issue.fgRgb || [255, 255, 255]);
                const bestColor = this.getOptimalTextColorForBg(bgRgb);
                const bestRgb = bestColor === '#ffffff' ? [255, 255, 255] : [0, 0, 0];
                const newRatio = this.contrastRatio(bestRgb, bgRgb).toFixed(1);

                const content = targetEl.querySelector('.element-content');
                const shapeText = targetEl.querySelector('.shape-text');
                if (!content && !shapeText) return;

                const undoSnap = {
                    kind: 'contrast',
                    pageIndex: issue.pageIndex,
                    uid: issue.uid,
                    prevContentColor: content ? content.style.color : '',
                    prevInnerHTML: content ? content.innerHTML : '',
                    prevShapeTextColor: shapeText ? shapeText.style.color : '',
                    prevShapeTextHTML: shapeText ? shapeText.innerHTML : ''
                };

                if (shapeText) {
                    shapeText.style.color = bestColor;
                    shapeText.querySelectorAll('span, p, div, h1, h2, h3, h4, h5, h6, a, li, font').forEach(node => {
                        node.style.color = bestColor;
                        if (node.tagName === 'FONT') node.setAttribute('color', bestColor);
                    });
                } else if (content) {
                    content.style.color = bestColor;
                    content.querySelectorAll('[contenteditable="true"], span, p, div, h1, h2, h3, h4, h5, h6, a, li, td, th, font').forEach(node => {
                        if (node.closest && node.closest('svg')) return;
                        node.style.color = bestColor;
                        if (node.tagName === 'FONT') node.setAttribute('color', bestColor);
                    });
                }

                if (typeof updateThumbnails === 'function') updateThumbnails();
                if (window.pushHistory) pushHistory();

                issue.status = 'fixed';
                issue.undoPayload = undoSnap;
                issue.fixSummary = `Changed text color from ${beforeHex} to ${bestColor} (Contrast: ${newRatio}:1)`;
                this.renderSidebar();
            } else if (issue.type === 'missingH1') {
                DialogSystem.show('Auto-Fix Missing Title', '<div style="display:flex; align-items:center; gap:20px;"><i class="fas fa-magic fa-2x" style="color:var(--ui-theme-color);"></i><div style="line-height:1.4; font-size:14px;">This page is missing an H1 title. Would you like to automatically insert a new Page Title for screen readers?</div></div>', () => {
                    const pageBg = issue.pageBgRgb || [255, 255, 255];
                    let resolvedColor = this.parseColor('var(--ui-theme-dark)', pageBg);
                    let hexColor = resolvedColor ? this.rgbToHex(resolvedColor) : '#0f766e';
                    if (!resolvedColor || this.contrastRatio(resolvedColor, pageBg) < 4.5) {
                        hexColor = this.getOptimalTextColorForBg(pageBg);
                    }
                    const tb = addTextBox();
                    const content = tb && (tb.querySelector('.element-content [contenteditable="true"]') || tb.querySelector('.element-content > div'));
                    if (content) {
                        content.style.color = hexColor;
                        content.innerHTML = `<h1 style="margin:0; font-family:var(--pub-font, Arial); color:${hexColor};">Page Title</h1>`;
                    }
                    let insertedUid = '';
                    if (tb) {
                        tb.style.width = '400px';
                        tb.style.height = '60px';
                        tb.style.left = '50px';
                        tb.style.top = '50px';
                        insertedUid = (typeof window.ensureElementUid === 'function') ? window.ensureElementUid(tb) : (tb.getAttribute('data-el-uid') || tb.id || '');
                    }
                    if (typeof updateThumbnails === 'function') updateThumbnails();
                    if (window.pushHistory) pushHistory();

                    issue.status = 'fixed';
                    issue.uid = insertedUid;
                    issue.undoPayload = {
                        kind: 'missingH1',
                        pageIndex: issue.pageIndex,
                        insertedUid: insertedUid
                    };
                    issue.fixSummary = `Added Page Title (H1) to Page ${issue.pageIndex + 1}`;
                    if (insertedUid && typeof window.highlightIssueElement === 'function') {
                        window.highlightIssueElement(insertedUid, issue.pageIndex, { closeDialog: false, durationMs: 2500 });
                    }
                    this.renderSidebar();
                });
            }
        };

        if (issue.type === 'missingH1') {
            if (typeof state !== 'undefined' && state.currentPageIndex !== issue.pageIndex && typeof window.switchPage === 'function') {
                window.switchPage(issue.pageIndex);
                setTimeout(() => runFixOnElement(null), 120);
            } else {
                runFixOnElement(null);
            }
            return;
        }

        if (typeof window.highlightIssueElement === 'function') {
            const res = window.highlightIssueElement(issue.uid, issue.pageIndex, { closeDialog: false, durationMs: 2500 });
            if (res && typeof res.then === 'function') {
                res.then(el => runFixOnElement(el));
            } else {
                runFixOnElement(res);
            }
        }
    },

    undoFix: function(issueId) {
        const issue = this.issues.find(i => i.id === issueId);
        if (!issue || issue.status !== 'fixed' || !issue.undoPayload) return;
        const snap = issue.undoPayload;

        const performUndo = () => {
            if (snap.kind === 'missingH1') {
                const target = snap.insertedUid && typeof window.findElementOnPaperByRef === 'function'
                    ? window.findElementOnPaperByRef(snap.insertedUid)
                    : null;
                if (target) {
                    if (typeof state !== 'undefined' && state.selectedEl === target && typeof window.deselect === 'function') {
                        window.deselect();
                    }
                    target.remove();
                }
                issue.uid = '';
            } else if (snap.kind === 'contrast') {
                const target = typeof window.findElementOnPaperByRef === 'function'
                    ? window.findElementOnPaperByRef(snap.uid)
                    : null;
                if (target) {
                    const content = target.querySelector('.element-content');
                    if (content && snap.prevInnerHTML !== undefined) {
                        content.style.color = snap.prevContentColor || '';
                        content.innerHTML = snap.prevInnerHTML;
                    } else {
                        const shapeText = target.querySelector('.shape-text');
                        if (shapeText) {
                            shapeText.style.color = snap.prevShapeTextColor || '';
                            if (snap.prevShapeTextHTML !== undefined) shapeText.innerHTML = snap.prevShapeTextHTML;
                        }
                    }
                    if (typeof window.highlightIssueElement === 'function') {
                        window.highlightIssueElement(target, snap.pageIndex, { closeDialog: false, durationMs: 1800 });
                    }
                }
            } else if (snap.kind === 'altText') {
                const target = typeof window.findElementOnPaperByRef === 'function'
                    ? window.findElementOnPaperByRef(snap.uid)
                    : null;
                if (target) {
                    const img = target.querySelector('img');
                    if (img) {
                        if (snap.prevImgAlt === null || snap.prevImgAlt === undefined) img.removeAttribute('alt');
                        else img.setAttribute('alt', snap.prevImgAlt);
                    }
                    if (snap.prevDataAlt === null || snap.prevDataAlt === undefined) target.removeAttribute('data-alt');
                    else target.setAttribute('data-alt', snap.prevDataAlt);
                    if (snap.prevAriaLabel === null || snap.prevAriaLabel === undefined) target.removeAttribute('aria-label');
                    else target.setAttribute('aria-label', snap.prevAriaLabel);
                    if (typeof window.highlightIssueElement === 'function') {
                        window.highlightIssueElement(target, snap.pageIndex, { closeDialog: false, durationMs: 1800 });
                    }
                }
            }

            issue.status = 'open';
            issue.fixSummary = '';
            issue.undoPayload = null;
            if (typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
            if (typeof updateThumbnails === 'function') updateThumbnails();
            if (window.pushHistory) pushHistory();
            this.renderSidebar();
        };

        if (typeof state !== 'undefined' && state.currentPageIndex !== snap.pageIndex && typeof window.switchPage === 'function') {
            window.switchPage(snap.pageIndex);
            setTimeout(performUndo, 120);
        } else {
            performUndo();
        }
    }
};
