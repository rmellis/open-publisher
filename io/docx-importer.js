/**
 * OpenPublisher - Native Client-Side OOXML (.docx) Editable Object Importer
 * Unpacks Microsoft Word .docx archives locally in the browser using JSZip + DOMParser
 * into independently editable OpenPublisher text boxes, tables, images, AutoShapes,
 * headers/footers, and multi-page layouts with zero server round-trips.
 */
(function(window) {
    'use strict';

    function tr(str) {
        if (window.OPI18n && typeof window.OPI18n.t === 'function') {
            return window.OPI18n.t(str);
        }
        return str;
    }

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function sanitizeHref(rawUrl) {
        const s = String(rawUrl || '').trim();
        if (!s) return '';
        if (s.startsWith('#')) return s;
        try {
            const parsed = new URL(s, 'https://example.invalid');
            const proto = (parsed.protocol || '').toLowerCase();
            if (proto === 'http:' || proto === 'https:' || proto === 'mailto:' || proto === 'tel:') {
                if (parsed.hostname === 'example.invalid' && !/^(https?:|mailto:|tel:)/i.test(s)) {
                    return '';
                }
                return s;
            }
        } catch (_) {}
        return '';
    }

    // =========================================================================
    // 1. ZIP MAGIC VALIDATION & XML / UNIT HELPERS
    // =========================================================================
    function hasZipMagicBytes(buffer) {
        if (!buffer) return false;
        const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
        return bytes.length >= 4 &&
            bytes[0] === 0x50 &&
            bytes[1] === 0x4b &&
            bytes[2] === 0x03 &&
            bytes[3] === 0x04;
    }

    async function isDocxZipFile(file) {
        if (!file || typeof file.slice !== 'function') return false;
        const name = String(file.name || '').toLowerCase();
        if (!name.endsWith('.docx')) return false;
        try {
            const head = await file.slice(0, 4).arrayBuffer();
            return hasZipMagicBytes(head);
        } catch (_) {
            return false;
        }
    }

    function twipsToPx(twips) {
        const n = parseFloat(twips);
        return Number.isFinite(n) ? (n / 15) : 0;
    }

    function halfPtToPt(hp) {
        const n = parseFloat(hp);
        return Number.isFinite(n) ? (n / 2) : 0;
    }

    function ptToPx(pt) {
        return (parseFloat(pt) || 0) * (96 / 72);
    }

    function eighthPtToPx(ep) {
        const n = parseFloat(ep);
        if (!Number.isFinite(n) || n <= 0) return 0;
        return Math.max(1, Math.round((n / 8) * (96 / 72)));
    }

    function emuToPx(emu) {
        const n = parseFloat(emu);
        return Number.isFinite(n) ? (n / 9525) : 0;
    }

    function parseXml(xmlText) {
        if (!xmlText) return null;
        const clean = String(xmlText).replace(/^\uFEFF/, '');
        const doc = new DOMParser().parseFromString(clean, 'application/xml');
        if (doc.getElementsByTagName('parsererror').length > 0) {
            return null;
        }
        return doc;
    }

    function localNameOf(node) {
        if (!node) return '';
        if (node.localName) return node.localName;
        const nn = node.nodeName || '';
        const idx = nn.indexOf(':');
        return idx >= 0 ? nn.slice(idx + 1) : nn;
    }

    function childElements(parent, matchLocalName) {
        const out = [];
        if (!parent || !parent.childNodes) return out;
        for (let i = 0; i < parent.childNodes.length; i++) {
            const c = parent.childNodes[i];
            if (c.nodeType !== 1) continue;
            if (!matchLocalName || localNameOf(c) === matchLocalName) {
                out.push(c);
            }
        }
        return out;
    }

    function firstChild(parent, matchLocalName) {
        if (!parent || !parent.childNodes) return null;
        for (let i = 0; i < parent.childNodes.length; i++) {
            const c = parent.childNodes[i];
            if (c.nodeType === 1 && localNameOf(c) === matchLocalName) return c;
        }
        return null;
    }

    function findDescendants(root, matchLocalName) {
        const out = [];
        if (!root) return out;
        const walk = (node) => {
            if (!node || !node.childNodes) return;
            for (let i = 0; i < node.childNodes.length; i++) {
                const c = node.childNodes[i];
                if (c.nodeType !== 1) continue;
                const ln = localNameOf(c);
                // Respect mc:AlternateContent -> prefer mc:Choice over mc:Fallback
                if (ln === 'AlternateContent') {
                    const choice = firstChild(c, 'Choice');
                    if (choice) walk(choice);
                    else {
                        const fb = firstChild(c, 'Fallback');
                        if (fb) walk(fb);
                    }
                    continue;
                }
                if (ln === matchLocalName) out.push(c);
                walk(c);
            }
        };
        walk(root);
        return out;
    }

    function getAttr(node, attrLocalName) {
        if (!node || !node.attributes) return null;
        for (let i = 0; i < node.attributes.length; i++) {
            const a = node.attributes[i];
            const ln = a.localName || (a.name.includes(':') ? a.name.split(':')[1] : a.name);
            if (ln === attrLocalName) return a.value;
        }
        return null;
    }

    function boolVal(node) {
        if (!node) return false;
        const v = getAttr(node, 'val');
        if (v === null || v === '') return true;
        const s = String(v).toLowerCase();
        return s !== '0' && s !== 'false' && s !== 'off' && s !== 'none';
    }

    function normalizeZipPath(baseDir, target) {
        if (!target) return '';
        let t = String(target).trim().replace(/\\/g, '/');
        if (t.startsWith('/')) return t.slice(1);
        const parts = (baseDir ? baseDir + '/' + t : t).split('/');
        const stack = [];
        for (let i = 0; i < parts.length; i++) {
            const seg = parts[i];
            if (!seg || seg === '.') continue;
            if (seg === '..') stack.pop();
            else stack.push(seg);
        }
        return stack.join('/');
    }

    // =========================================================================
    // 2. THEME COLORS, FONTS & TINT / SHADE / LUM TRANSFORMS
    // =========================================================================
    const DEFAULT_THEME_COLORS = {
        dk1: '#000000',
        lt1: '#ffffff',
        dk2: '#1f497d',
        lt2: '#eeece1',
        accent1: '#4f81bd',
        accent2: '#c0504d',
        accent3: '#9bbb59',
        accent4: '#8064a2',
        accent5: '#4bacc6',
        accent6: '#f79646',
        hlink: '#0563c1',
        folHlink: '#954f72'
    };

    const THEME_COLOR_ALIASES = {
        dark1: 'dk1',
        light1: 'lt1',
        dark2: 'dk2',
        light2: 'lt2',
        tx1: 'dk1',
        bg1: 'lt1',
        tx2: 'dk2',
        bg2: 'lt2',
        hyperlink: 'hlink',
        followedHyperlink: 'folHlink'
    };

    function normalizeHex6(raw) {
        const s = String(raw || '').trim().replace(/^#/, '');
        if (/^[0-9a-f]{6}$/i.test(s)) return '#' + s.toLowerCase();
        if (/^[0-9a-f]{3}$/i.test(s)) {
            return ('#' + s[0] + s[0] + s[1] + s[1] + s[2] + s[2]).toLowerCase();
        }
        return '';
    }

    function hexToRgb(hex) {
        const h = normalizeHex6(hex);
        if (!h) return { r: 0, g: 0, b: 0 };
        return {
            r: parseInt(h.slice(1, 3), 16),
            g: parseInt(h.slice(3, 5), 16),
            b: parseInt(h.slice(5, 7), 16)
        };
    }

    function rgbToHex(r, g, b) {
        const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
        return '#' + c(r) + c(g) + c(b);
    }

    function rgbToHsl(r, g, b) {
        r /= 255; g /= 255; b /= 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        let h = 0, s = 0;
        const l = (max + min) / 2;
        if (max !== min) {
            const d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            switch (max) {
                case r: h = (g - b) / d + (g < b ? 6 : 0); break;
                case g: h = (b - r) / d + 2; break;
                case b: h = (r - g) / d + 4; break;
            }
            h /= 6;
        }
        return { h, s, l };
    }

    function hslToRgb(h, s, l) {
        if (s === 0) {
            const v = l * 255;
            return { r: v, g: v, b: v };
        }
        const hue2rgb = (p, q, t) => {
            if (t < 0) t += 1;
            if (t > 1) t -= 1;
            if (t < 1 / 6) return p + (q - p) * 6 * t;
            if (t < 1 / 2) return q;
            if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
            return p;
        };
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        return {
            r: hue2rgb(p, q, h + 1 / 3) * 255,
            g: hue2rgb(p, q, h) * 255,
            b: hue2rgb(p, q, h - 1 / 3) * 255
        };
    }

    function applyWordTintShade(baseHex, tintHex, shadeHex) {
        let { r, g, b } = hexToRgb(baseHex);
        if (tintHex) {
            const t = parseInt(tintHex, 16);
            if (Number.isFinite(t)) {
                const ratio = t / 255;
                r = r * ratio + 255 * (1 - ratio);
                g = g * ratio + 255 * (1 - ratio);
                b = b * ratio + 255 * (1 - ratio);
            }
        }
        if (shadeHex) {
            const s = parseInt(shadeHex, 16);
            if (Number.isFinite(s)) {
                const ratio = s / 255;
                r *= ratio;
                g *= ratio;
                b *= ratio;
            }
        }
        return rgbToHex(r, g, b);
    }

    function applyDrawingColorModifiers(baseHex, clrNode) {
        if (!baseHex || !clrNode) return baseHex;
        let { r, g, b } = hexToRgb(baseHex);
        const lumModNode = firstChild(clrNode, 'lumMod');
        const lumOffNode = firstChild(clrNode, 'lumOff');
        const tintNode = firstChild(clrNode, 'tint');
        const shadeNode = firstChild(clrNode, 'shade');

        if (lumModNode || lumOffNode) {
            const hsl = rgbToHsl(r, g, b);
            if (lumModNode) {
                const m = parseFloat(getAttr(lumModNode, 'val')) / 100000;
                if (Number.isFinite(m)) hsl.l *= m;
            }
            if (lumOffNode) {
                const o = parseFloat(getAttr(lumOffNode, 'val')) / 100000;
                if (Number.isFinite(o)) hsl.l += o;
            }
            hsl.l = Math.max(0, Math.min(1, hsl.l));
            const out = hslToRgb(hsl.h, hsl.s, hsl.l);
            r = out.r; g = out.g; b = out.b;
        }
        if (tintNode) {
            const t = parseFloat(getAttr(tintNode, 'val')) / 100000;
            if (Number.isFinite(t)) {
                r = r * t + 255 * (1 - t);
                g = g * t + 255 * (1 - t);
                b = b * t + 255 * (1 - t);
            }
        }
        if (shadeNode) {
            const s = parseFloat(getAttr(shadeNode, 'val')) / 100000;
            if (Number.isFinite(s)) {
                r *= s; g *= s; b *= s;
            }
        }
        return rgbToHex(r, g, b);
    }

    function parseThemeXml(doc) {
        const colors = Object.assign({}, DEFAULT_THEME_COLORS);
        const fonts = { major: 'Calibri Light', minor: 'Calibri' };
        if (!doc) return { colors, fonts };

        const clrScheme = findDescendants(doc, 'clrScheme')[0];
        if (clrScheme) {
            Object.keys(DEFAULT_THEME_COLORS).forEach(slot => {
                const slotEl = firstChild(clrScheme, slot);
                if (!slotEl) return;
                const srgb = firstChild(slotEl, 'srgbClr');
                const sys = firstChild(slotEl, 'sysClr');
                if (srgb) {
                    const hex = normalizeHex6(getAttr(srgb, 'val'));
                    if (hex) colors[slot] = hex;
                } else if (sys) {
                    const hex = normalizeHex6(getAttr(sys, 'lastClr') || getAttr(sys, 'val'));
                    if (hex) colors[slot] = hex;
                }
            });
        }

        const fontScheme = findDescendants(doc, 'fontScheme')[0];
        if (fontScheme) {
            const major = firstChild(fontScheme, 'majorFont');
            const minor = firstChild(fontScheme, 'minorFont');
            const majLat = major && firstChild(major, 'latin');
            const minLat = minor && firstChild(minor, 'latin');
            if (majLat && getAttr(majLat, 'typeface')) fonts.major = getAttr(majLat, 'typeface');
            if (minLat && getAttr(minLat, 'typeface')) fonts.minor = getAttr(minLat, 'typeface');
        }
        return { colors, fonts };
    }

    function resolveThemeColorKey(rawKey, theme) {
        if (!rawKey) return '';
        const k = THEME_COLOR_ALIASES[rawKey] || rawKey;
        return (theme && theme.colors && theme.colors[k]) || DEFAULT_THEME_COLORS[k] || '';
    }

    function resolveWordColorAttr(node, valAttr, themeAttr, tintAttr, shadeAttr, theme) {
        if (!node) return '';
        const rawVal = getAttr(node, valAttr || 'val');
        const themeKey = getAttr(node, themeAttr || 'themeColor');
        const tint = getAttr(node, tintAttr || 'themeTint');
        const shade = getAttr(node, shadeAttr || 'themeShade');

        if (themeKey) {
            const base = resolveThemeColorKey(themeKey, theme);
            if (base) return applyWordTintShade(base, tint, shade);
        }
        if (rawVal && rawVal !== 'auto' && rawVal !== 'none' && rawVal !== 'clear') {
            return normalizeHex6(rawVal);
        }
        return '';
    }

    function resolveDrawingSolidFill(parentNode, theme) {
        if (!parentNode) return '';
        if (firstChild(parentNode, 'noFill')) return 'none';
        const solid = firstChild(parentNode, 'solidFill');
        if (!solid) return '';
        const srgb = firstChild(solid, 'srgbClr');
        if (srgb) {
            const base = normalizeHex6(getAttr(srgb, 'val'));
            return applyDrawingColorModifiers(base, srgb);
        }
        const scheme = firstChild(solid, 'schemeClr');
        if (scheme) {
            const key = getAttr(scheme, 'val');
            const base = resolveThemeColorKey(key, theme) || '#4f81bd';
            return applyDrawingColorModifiers(base, scheme);
        }
        const prst = firstChild(solid, 'prstClr');
        if (prst) {
            const val = getAttr(prst, 'val') || '';
            const map = { black: '#000000', white: '#ffffff', red: '#dc2626', blue: '#2563eb', green: '#16a34a', yellow: '#eab308', gray: '#6b7280', grey: '#6b7280' };
            return map[val.toLowerCase()] || '';
        }
        return '';
    }

    const HIGHLIGHT_COLORS = {
        yellow: '#fef08a',
        green: '#bbf7d0',
        cyan: '#a5f3fc',
        magenta: '#f5d0fe',
        blue: '#bfdbfe',
        red: '#fecaca',
        darkBlue: '#1e3a8a',
        darkCyan: '#155e75',
        darkGreen: '#166534',
        darkMagenta: '#86198f',
        darkRed: '#991b1b',
        darkYellow: '#ca8a04',
        darkGray: '#9ca3af',
        lightGray: '#e5e7eb',
        black: '#111827'
    };

    function mapFontFamilyStack(rawFont, theme) {
        let name = String(rawFont || '').trim();
        if (!name && theme && theme.fonts) name = theme.fonts.minor || 'Segoe UI';
        const clean = name.replace(/["']/g, '');
        const lower = clean.toLowerCase();
        if (lower.includes('times') || lower.includes('georgia') || lower.includes('cambria') || lower.includes('garamond') || lower.includes('serif')) {
            return `'${clean}', Georgia, 'Times New Roman', serif`;
        }
        if (lower.includes('consolas') || lower.includes('courier') || lower.includes('mono')) {
            return `'${clean}', Consolas, 'Courier New', monospace`;
        }
        return `'${clean}', 'Segoe UI', Calibri, Arial, sans-serif`;
    }

    // =========================================================================
    // 3. RELATIONSHIPS, STYLES & NUMBERING PARSERS
    // =========================================================================
    function parseRelsXml(doc, relsDir) {
        const map = {};
        if (!doc) return map;
        const rels = findDescendants(doc, 'Relationship');
        rels.forEach(r => {
            const id = getAttr(r, 'Id');
            const target = getAttr(r, 'Target') || '';
            const type = getAttr(r, 'Type') || '';
            const mode = getAttr(r, 'TargetMode') || '';
            if (!id) return;
            map[id] = {
                id,
                target,
                resolvedPath: mode.toLowerCase() === 'external' ? target : normalizeZipPath(relsDir, target),
                type,
                isExternal: mode.toLowerCase() === 'external'
            };
        });
        return map;
    }

    function extractRunProps(rPr, theme) {
        const out = {};
        if (!rPr) return out;
        const rFonts = firstChild(rPr, 'rFonts');
        if (rFonts) {
            const asciiTheme = getAttr(rFonts, 'asciiTheme') || getAttr(rFonts, 'hAnsiTheme') || '';
            if (asciiTheme.toLowerCase().includes('major')) {
                out.fontFamily = theme.fonts.major;
            } else if (asciiTheme.toLowerCase().includes('minor')) {
                out.fontFamily = theme.fonts.minor;
            } else {
                const f = getAttr(rFonts, 'ascii') || getAttr(rFonts, 'hAnsi') || getAttr(rFonts, 'cs') || getAttr(rFonts, 'eastAsia');
                if (f) out.fontFamily = f;
            }
        }
        const sz = firstChild(rPr, 'sz');
        if (sz && getAttr(sz, 'val')) {
            const pt = halfPtToPt(getAttr(sz, 'val'));
            if (pt > 0) out.fontSizePt = pt;
        }
        if (firstChild(rPr, 'b')) out.bold = boolVal(firstChild(rPr, 'b'));
        if (firstChild(rPr, 'i')) out.italic = boolVal(firstChild(rPr, 'i'));
        const u = firstChild(rPr, 'u');
        if (u) {
            const uv = (getAttr(u, 'val') || 'single').toLowerCase();
            out.underline = uv !== 'none' && uv !== 'false' && uv !== '0';
        }
        if (firstChild(rPr, 'strike') || firstChild(rPr, 'dstrike')) {
            out.strike = boolVal(firstChild(rPr, 'strike') || firstChild(rPr, 'dstrike'));
        }
        const va = firstChild(rPr, 'vertAlign');
        if (va) out.vertAlign = getAttr(va, 'val') || '';
        const caps = firstChild(rPr, 'caps');
        if (caps && boolVal(caps)) out.uppercase = true;

        const clr = firstChild(rPr, 'color');
        if (clr) {
            const c = resolveWordColorAttr(clr, 'val', 'themeColor', 'themeTint', 'themeShade', theme);
            if (c) out.color = c;
        }
        const hl = firstChild(rPr, 'highlight');
        if (hl) {
            const hv = getAttr(hl, 'val');
            if (hv && HIGHLIGHT_COLORS[hv]) out.background = HIGHLIGHT_COLORS[hv];
        }
        const shd = firstChild(rPr, 'shd');
        if (shd && !out.background) {
            const bg = resolveWordColorAttr(shd, 'fill', 'themeFill', 'themeFillTint', 'themeFillShade', theme);
            if (bg) out.background = bg;
        }
        const rStyle = firstChild(rPr, 'rStyle');
        if (rStyle && getAttr(rStyle, 'val')) out.rStyle = getAttr(rStyle, 'val');
        return out;
    }

    function parseBorderEdge(edgeEl, theme) {
        if (!edgeEl) return null;
        const val = (getAttr(edgeEl, 'val') || '').toLowerCase();
        if (!val || val === 'none' || val === 'nil') return { none: true };
        const sz = eighthPtToPx(getAttr(edgeEl, 'sz') || '4') || 1;
        const color = resolveWordColorAttr(edgeEl, 'color', 'themeColor', 'themeTint', 'themeShade', theme) || '#cbd5e1';
        let cssStyle = 'solid';
        if (val.includes('dash')) cssStyle = 'dashed';
        else if (val.includes('dot')) cssStyle = 'dotted';
        else if (val === 'double') cssStyle = 'double';
        return { widthPx: sz, style: cssStyle, color, css: `${sz}px ${cssStyle} ${color}` };
    }

    function extractParaProps(pPr, theme) {
        const out = {};
        if (!pPr) return out;
        const pStyle = firstChild(pPr, 'pStyle');
        if (pStyle && getAttr(pStyle, 'val')) out.pStyle = getAttr(pStyle, 'val');

        const jc = firstChild(pPr, 'jc');
        if (jc) {
            const v = (getAttr(jc, 'val') || '').toLowerCase();
            if (v === 'center') out.align = 'center';
            else if (v === 'right' || v === 'end') out.align = 'right';
            else if (v === 'both' || v === 'distribute') out.align = 'justify';
            else if (v === 'left' || v === 'start') out.align = 'left';
        }
        if (firstChild(pPr, 'bidi') && boolVal(firstChild(pPr, 'bidi'))) {
            out.rtl = true;
        }
        const sp = firstChild(pPr, 'spacing');
        if (sp) {
            if (getAttr(sp, 'before') !== null) out.spaceBeforePx = Math.max(0, twipsToPx(getAttr(sp, 'before')));
            if (getAttr(sp, 'after') !== null) out.spaceAfterPx = Math.max(0, twipsToPx(getAttr(sp, 'after')));
            const line = parseFloat(getAttr(sp, 'line'));
            const lineRule = (getAttr(sp, 'lineRule') || 'auto').toLowerCase();
            if (Number.isFinite(line) && line > 0) {
                if (lineRule === 'auto') {
                    out.lineHeight = Math.max(1.0, Math.min(3.0, Number((line / 240).toFixed(2))));
                } else {
                    out.lineHeightPx = Math.max(10, Math.round(twipsToPx(line)));
                }
            }
        }
        const ind = firstChild(pPr, 'ind');
        if (ind) {
            const leftTw = getAttr(ind, 'left') || getAttr(ind, 'start');
            const rightTw = getAttr(ind, 'right') || getAttr(ind, 'end');
            const hangingTw = getAttr(ind, 'hanging');
            const firstLineTw = getAttr(ind, 'firstLine');
            if (leftTw !== null) out.indentLeftPx = Math.max(0, twipsToPx(leftTw));
            if (rightTw !== null) out.indentRightPx = Math.max(0, twipsToPx(rightTw));
            if (hangingTw !== null) out.hangingPx = Math.max(0, twipsToPx(hangingTw));
            else if (firstLineTw !== null) out.firstLinePx = twipsToPx(firstLineTw);
        }
        const shd = firstChild(pPr, 'shd');
        if (shd) {
            const bg = resolveWordColorAttr(shd, 'fill', 'themeFill', 'themeFillTint', 'themeFillShade', theme);
            if (bg) out.background = bg;
        }
        const pBdr = firstChild(pPr, 'pBdr');
        if (pBdr) {
            const bot = parseBorderEdge(firstChild(pBdr, 'bottom'), theme);
            if (bot && !bot.none) out.borderBottom = bot.css;
            const leftB = parseBorderEdge(firstChild(pBdr, 'left'), theme);
            if (leftB && !leftB.none) out.borderLeft = leftB.css;
        }
        if (firstChild(pPr, 'pageBreakBefore') && boolVal(firstChild(pPr, 'pageBreakBefore'))) {
            out.pageBreakBefore = true;
        }
        if (firstChild(pPr, 'keepNext') && boolVal(firstChild(pPr, 'keepNext'))) {
            out.keepNext = true;
        }
        const numPr = firstChild(pPr, 'numPr');
        if (numPr) {
            const ilvlEl = firstChild(numPr, 'ilvl');
            const numIdEl = firstChild(numPr, 'numId');
            if (numIdEl && getAttr(numIdEl, 'val')) {
                out.numId = String(getAttr(numIdEl, 'val'));
                out.ilvl = ilvlEl && getAttr(ilvlEl, 'val') ? parseInt(getAttr(ilvlEl, 'val'), 10) || 0 : 0;
            }
        }
        const sectPr = firstChild(pPr, 'sectPr');
        if (sectPr) out.sectPr = sectPr;
        return out;
    }

    function parseTableBordersNode(bdrNode, theme) {
        const res = {};
        if (!bdrNode) return res;
        ['top', 'right', 'bottom', 'left', 'insideH', 'insideV'].forEach(side => {
            const edge = parseBorderEdge(firstChild(bdrNode, side), theme);
            if (edge) res[side] = edge;
        });
        return res;
    }

    function parseStylesXml(doc, theme) {
        const defaults = {
            rPr: { fontFamily: theme.fonts.minor || 'Calibri', fontSizePt: 11, color: '#111827' },
            pPr: { spaceAfterPx: 8, lineHeight: 1.18 }
        };
        const rawStyles = {};

        if (doc) {
            const docDef = findDescendants(doc, 'docDefaults')[0];
            if (docDef) {
                const rDef = findDescendants(docDef, 'rPrDefault')[0];
                const pDef = findDescendants(docDef, 'pPrDefault')[0];
                if (rDef) Object.assign(defaults.rPr, extractRunProps(firstChild(rDef, 'rPr'), theme));
                if (pDef) Object.assign(defaults.pPr, extractParaProps(firstChild(pDef, 'pPr'), theme));
            }

            const styleNodes = findDescendants(doc, 'style');
            styleNodes.forEach(sNode => {
                const id = getAttr(sNode, 'styleId');
                if (!id) return;
                const type = getAttr(sNode, 'type') || 'paragraph';
                const nameEl = firstChild(sNode, 'name');
                const name = (nameEl && getAttr(nameEl, 'val')) || id;
                const basedOnEl = firstChild(sNode, 'basedOn');
                const basedOn = (basedOnEl && getAttr(basedOnEl, 'val')) || '';
                const pPr = extractParaProps(firstChild(sNode, 'pPr'), theme);
                const rPr = extractRunProps(firstChild(sNode, 'rPr'), theme);

                // Built-in Word heading fallbacks if style omits explicit font-size
                const lowerName = name.toLowerCase();
                if (!rPr.fontSizePt && type === 'paragraph') {
                    if (lowerName === 'title') { rPr.fontSizePt = 26; if (rPr.bold === undefined) rPr.bold = true; }
                    else if (lowerName === 'subtitle') { rPr.fontSizePt = 14; if (!rPr.color) rPr.color = '#475569'; }
                    else if (lowerName === 'heading 1' || lowerName === 'heading1') { rPr.fontSizePt = 18; if (rPr.bold === undefined) rPr.bold = true; }
                    else if (lowerName === 'heading 2' || lowerName === 'heading2') { rPr.fontSizePt = 14; if (rPr.bold === undefined) rPr.bold = true; }
                    else if (lowerName === 'heading 3' || lowerName === 'heading3') { rPr.fontSizePt = 12.5; if (rPr.bold === undefined) rPr.bold = true; }
                }

                const tblPrNode = firstChild(sNode, 'tblPr');
                const tblBorders = tblPrNode ? parseTableBordersNode(firstChild(tblPrNode, 'tblBorders'), theme) : {};
                const cond = {};
                childElements(sNode, 'tblStylePr').forEach(tsp => {
                    const cType = getAttr(tsp, 'type');
                    if (!cType) return;
                    const tcPr = firstChild(tsp, 'tcPr');
                    const shd = tcPr && firstChild(tcPr, 'shd');
                    const fill = shd ? resolveWordColorAttr(shd, 'fill', 'themeFill', 'themeFillTint', 'themeFillShade', theme) : '';
                    cond[cType] = {
                        rPr: extractRunProps(firstChild(tsp, 'rPr'), theme),
                        fill,
                        borders: tcPr ? parseTableBordersNode(firstChild(tcPr, 'tcBorders'), theme) : {}
                    };
                });

                rawStyles[id] = { id, type, name, basedOn, pPr, rPr, tblBorders, cond };
            });
        }

        const resolvedCache = {};
        function resolveStyle(styleId, visited) {
            if (!styleId || !rawStyles[styleId]) return null;
            if (resolvedCache[styleId]) return resolvedCache[styleId];
            const seen = visited || new Set();
            if (seen.has(styleId)) return rawStyles[styleId];
            seen.add(styleId);
            const cur = rawStyles[styleId];
            const base = cur.basedOn ? resolveStyle(cur.basedOn, seen) : null;
            const merged = {
                id: cur.id,
                type: cur.type,
                name: cur.name,
                pPr: Object.assign({}, base ? base.pPr : {}, cur.pPr),
                rPr: Object.assign({}, base ? base.rPr : {}, cur.rPr),
                tblBorders: Object.assign({}, base ? base.tblBorders : {}, cur.tblBorders),
                cond: Object.assign({}, base ? base.cond : {}, cur.cond)
            };
            resolvedCache[styleId] = merged;
            return merged;
        }

        return { defaults, resolveStyle };
    }

    function parseNumberingXml(doc, theme) {
        const abstracts = {};
        const nums = {};
        if (!doc) return { getLevelSpec: () => null };

        childElements(doc.documentElement, 'abstractNum').forEach(ab => {
            const abId = getAttr(ab, 'abstractNumId');
            if (abId === null) return;
            const lvls = {};
            childElements(ab, 'lvl').forEach(lvlNode => {
                const ilvl = parseInt(getAttr(lvlNode, 'ilvl') || '0', 10) || 0;
                const numFmtEl = firstChild(lvlNode, 'numFmt');
                const lvlTextEl = firstChild(lvlNode, 'lvlText');
                const startEl = firstChild(lvlNode, 'start');
                const pPr = extractParaProps(firstChild(lvlNode, 'pPr'), theme);
                lvls[ilvl] = {
                    numFmt: (numFmtEl && getAttr(numFmtEl, 'val')) || 'bullet',
                    lvlText: (lvlTextEl && getAttr(lvlTextEl, 'val')) || '%1.',
                    start: startEl && getAttr(startEl, 'val') ? (parseInt(getAttr(startEl, 'val'), 10) || 1) : 1,
                    pPr
                };
            });
            abstracts[abId] = lvls;
        });

        childElements(doc.documentElement, 'num').forEach(nNode => {
            const nId = getAttr(nNode, 'numId');
            const abEl = firstChild(nNode, 'abstractNumId');
            if (nId !== null && abEl && getAttr(abEl, 'val') !== null) {
                nums[nId] = String(getAttr(abEl, 'val'));
            }
        });

        return {
            getLevelSpec(numId, ilvl) {
                const abId = nums[String(numId)];
                if (!abId || !abstracts[abId]) return null;
                return abstracts[abId][ilvl] || abstracts[abId][0] || null;
            }
        };
    }

    function toRoman(num) {
        const map = [[1000,'M'],[900,'CM'],[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']];
        let n = Math.max(1, Math.min(3999, Math.floor(num)));
        let out = '';
        for (let i = 0; i < map.length; i++) {
            while (n >= map[i][0]) { out += map[i][1]; n -= map[i][0]; }
        }
        return out;
    }

    function toAlpha(num) {
        let n = Math.max(1, Math.floor(num));
        let out = '';
        while (n > 0) {
            n--;
            out = String.fromCharCode(65 + (n % 26)) + out;
            n = Math.floor(n / 26);
        }
        return out;
    }

    function formatListMarker(spec, countersByLevel, ilvl) {
        if (!spec) return '•';
        const fmt = String(spec.numFmt || 'bullet').toLowerCase();
        if (fmt === 'bullet' || fmt === 'none') {
            const raw = String(spec.lvlText || '•');
            // Normalize Private Use Wingdings/Symbol bullet characters
            if (/[\uF000-\uF0FF]/.test(raw) || !raw.trim()) {
                const bullets = ['•', '◦', '▪', '•'];
                return bullets[ilvl % bullets.length];
            }
            return raw;
        }
        const formatVal = (val, f) => {
            if (f === 'lowerletter') return toAlpha(val).toLowerCase();
            if (f === 'upperletter') return toAlpha(val);
            if (f === 'lowerroman') return toRoman(val).toLowerCase();
            if (f === 'upperroman') return toRoman(val);
            return String(val);
        };
        let pattern = String(spec.lvlText || `%${ilvl + 1}.`);
        pattern = pattern.replace(/%([1-9])/g, (_, d) => {
            const lv = parseInt(d, 10) - 1;
            const cVal = countersByLevel[lv] || 1;
            return formatVal(cVal, lv === ilvl ? fmt : 'decimal');
        });
        return pattern;
    }

    // =========================================================================
    // 4. EMBEDDED MEDIA LOADER
    // =========================================================================
    const MIME_BY_EXT = {
        png: 'image/png',
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        gif: 'image/gif',
        webp: 'image/webp',
        svg: 'image/svg+xml',
        bmp: 'image/bmp'
    };

    async function loadMediaDataUri(zip, zipPath, mediaCache) {
        if (!zipPath) return null;
        if (mediaCache.has(zipPath)) return mediaCache.get(zipPath);

        const entry = zip.file(zipPath);
        if (!entry) {
            mediaCache.set(zipPath, null);
            return null;
        }
        const ext = (zipPath.split('.').pop() || '').toLowerCase();
        if (ext === 'wmf' || ext === 'emf') {
            mediaCache.set(zipPath, null);
            return null;
        }
        if ((ext === 'tif' || ext === 'tiff') && window.OP_TIFF && typeof window.OP_TIFF.decodeFileToDataUrl === 'function') {
            try {
                const u8 = await entry.async('uint8array');
                const blob = new Blob([u8], { type: 'image/tiff' });
                const fileObj = new File([blob], zipPath.split('/').pop() || 'image.tif', { type: 'image/tiff' });
                const decoded = await new Promise((resolve) => {
                    let settled = false;
                    const finish = (url) => { if (!settled) { settled = true; resolve(url || null); } };
                    setTimeout(() => finish(null), 5000);
                    window.OP_TIFF.decodeFileToDataUrl(fileObj, finish);
                });
                mediaCache.set(zipPath, decoded);
                return decoded;
            } catch (_) {
                mediaCache.set(zipPath, null);
                return null;
            }
        }
        const mime = MIME_BY_EXT[ext];
        if (!mime) {
            mediaCache.set(zipPath, null);
            return null;
        }
        try {
            const b64 = await entry.async('base64');
            const uri = `data:${mime};base64,${b64}`;
            mediaCache.set(zipPath, uri);
            return uri;
        } catch (_) {
            mediaCache.set(zipPath, null);
            return null;
        }
    }

    async function probeImageDimensions(dataUri) {
        if (!dataUri) return { w: 200, h: 150 };
        return new Promise((resolve) => {
            const img = new Image();
            img.onload = () => resolve({ w: img.naturalWidth || 200, h: img.naturalHeight || 150 });
            img.onerror = () => resolve({ w: 200, h: 150 });
            img.src = dataUri;
        });
    }

    // =========================================================================
    // 5. DRAWINGML SHAPES, FLOATING TEXTBOXES & IMAGES EXTRACTOR
    // =========================================================================
    const OOXML_SHAPE_MAP = {
        rect: 'rect',
        roundRect: 'rounded-rect',
        snip1Rect: 'snip-single-rect',
        snip2SameRect: 'snip-same-side-rect',
        snip2DiagRect: 'snip-diagonal-rect',
        snipRoundRect: 'snip-round-rect',
        ellipse: 'oval',
        triangle: 'triangle-iso',
        rtTriangle: 'triangle-right',
        parallelogram: 'parallelogram',
        trapezoid: 'trapezoid',
        diamond: 'diamond',
        pentagon: 'pentagon-regular',
        hexagon: 'hexagon',
        octagon: 'octagon',
        plus: 'cross',
        cross: 'cross',
        frame: 'frame',
        donut: 'donut',
        heart: 'heart',
        lightningBolt: 'lightning',
        sun: 'sun',
        moon: 'moon',
        cloud: 'cloud',
        cube: 'cube',
        can: 'can',
        smileyFace: 'smiley',
        noSmoking: 'no-symbol',
        foldedCorner: 'folded-corner',
        bevel: 'bevel',
        plaque: 'plaque',
        star4: 'star-4',
        star5: 'star-5',
        star6: 'star-6',
        star8: 'star-8',
        star10: 'star-10',
        star12: 'star-12',
        star16: 'star-16',
        star24: 'star-24',
        star32: 'star-32',
        rightArrow: 'right-arrow',
        leftArrow: 'left-arrow',
        upArrow: 'up-arrow',
        downArrow: 'down-arrow',
        leftRightArrow: 'left-right-arrow',
        upDownArrow: 'up-down-arrow',
        quadArrow: 'quad-arrow',
        bentArrow: 'bent-arrow',
        uturnArrow: 'uturn-arrow',
        stripedRightArrow: 'striped-right-arrow',
        notchedRightArrow: 'notched-right-arrow',
        homePlate: 'home-plate',
        chevron: 'chevron',
        wedgeRectCallout: 'callout-rect',
        wedgeRoundRectCallout: 'callout-rounded',
        wedgeEllipseCallout: 'callout-oval',
        cloudCallout: 'callout-cloud',
        line: 'line-straight',
        straightConnector1: 'line-straight'
    };

    function resolveAnchorCoords(anchorNode, boxW, boxH, sect, cursorY) {
        let left = sect.marginLeft;
        let top = cursorY;
        const posH = firstChild(anchorNode, 'positionH');
        const posV = firstChild(anchorNode, 'positionV');

        if (posH) {
            const relFrom = (getAttr(posH, 'relativeFrom') || 'column').toLowerCase();
            const baseX = (relFrom === 'page' || relFrom === 'leftmargin') ? 0 : sect.marginLeft;
            const refW = (relFrom === 'page') ? sect.pageWidth : sect.contentWidth;
            const alignEl = firstChild(posH, 'align');
            const offEl = firstChild(posH, 'posOffset');
            if (alignEl) {
                const al = (alignEl.textContent || '').trim().toLowerCase();
                if (al === 'center') left = baseX + (refW - boxW) / 2;
                else if (al === 'right' || al === 'inside' || al === 'outside') left = baseX + refW - boxW;
                else left = baseX;
            } else if (offEl) {
                left = baseX + emuToPx(offEl.textContent);
            }
        }
        if (posV) {
            const relFrom = (getAttr(posV, 'relativeFrom') || 'paragraph').toLowerCase();
            const baseY = (relFrom === 'page' || relFrom === 'topmargin') ? 0 : (relFrom === 'margin' ? sect.marginTop : cursorY);
            const refH = (relFrom === 'page') ? sect.pageHeight : (sect.contentBottom - sect.marginTop);
            const alignEl = firstChild(posV, 'align');
            const offEl = firstChild(posV, 'posOffset');
            if (alignEl) {
                const al = (alignEl.textContent || '').trim().toLowerCase();
                if (al === 'center') top = (relFrom === 'page' ? 0 : sect.marginTop) + (refH - boxH) / 2;
                else if (al === 'bottom') top = (relFrom === 'page' ? sect.pageHeight : sect.contentBottom) - boxH;
                else top = (relFrom === 'page' ? 0 : sect.marginTop);
            } else if (offEl) {
                top = baseY + emuToPx(offEl.textContent);
            }
        }

        const wrapAround = !!(firstChild(anchorNode, 'wrapSquare') || firstChild(anchorNode, 'wrapTight') || firstChild(anchorNode, 'wrapThrough'));
        const wrapTopAndBottom = !!firstChild(anchorNode, 'wrapTopAndBottom');
        const behindDoc = getAttr(anchorNode, 'behindDoc') === '1';

        left = Math.max(0, Math.min(Math.max(0, sect.pageWidth - boxW), Math.round(left)));
        top = Math.max(0, Math.min(Math.max(0, sect.pageHeight - boxH), Math.round(top)));
        return { left, top, wrapAround, wrapTopAndBottom, behindDoc };
    }

    // =========================================================================
    // 6. MAIN DOCUMENT IMPORTER PIPELINE
    // =========================================================================
    async function importDocxArrayBuffer(arrayBuffer, options) {
        const opts = options || {};
        const onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : () => {};
        const rawTitle = String(opts.title || tr('Imported Document')).replace(/\.(docx|doc)$/i, '').trim() || tr('Imported Document');

        if (!hasZipMagicBytes(arrayBuffer)) {
            const err = new Error('File is not a valid ZIP-based .docx archive.');
            err.code = 'NOT_ZIP';
            throw err;
        }
        if (typeof window.JSZip === 'undefined') {
            const err = new Error('JSZip library is not loaded.');
            err.code = 'NO_JSZIP';
            throw err;
        }

        onProgress(10, tr('Unpacking Word .docx archive...'));
        const zip = await window.JSZip.loadAsync(arrayBuffer);
        const docEntry = zip.file('word/document.xml');
        if (!docEntry) {
            const err = new Error('Missing word/document.xml inside .docx archive.');
            err.code = 'INVALID_DOCX';
            throw err;
        }

        onProgress(22, tr('Reading Word styles, theme & numbering...'));
        const [docXmlText, relsXmlText, themeXmlText, stylesXmlText, numXmlText] = await Promise.all([
            docEntry.async('string'),
            zip.file('word/_rels/document.xml.rels') ? zip.file('word/_rels/document.xml.rels').async('string') : Promise.resolve(''),
            zip.file('word/theme/theme1.xml') ? zip.file('word/theme/theme1.xml').async('string') : Promise.resolve(''),
            zip.file('word/styles.xml') ? zip.file('word/styles.xml').async('string') : Promise.resolve(''),
            zip.file('word/numbering.xml') ? zip.file('word/numbering.xml').async('string') : Promise.resolve('')
        ]);

        const docXml = parseXml(docXmlText);
        if (!docXml) {
            const err = new Error('Could not parse word/document.xml.');
            err.code = 'CORRUPT_XML';
            throw err;
        }

        const rels = parseRelsXml(parseXml(relsXmlText), 'word');
        const theme = parseThemeXml(parseXml(themeXmlText));
        const styles = parseStylesXml(parseXml(stylesXmlText), theme);
        const numbering = parseNumberingXml(parseXml(numXmlText), theme);
        const mediaCache = new Map();

        const body = findDescendants(docXml, 'body')[0];
        if (!body) {
            const err = new Error('Missing w:body in word/document.xml.');
            err.code = 'INVALID_DOCX';
            throw err;
        }

        // Hidden offscreen DOM measurement container for exact height & pagination
        const measureHost = document.createElement('div');
        measureHost.setAttribute('data-html2canvas-ignore', 'true');
        measureHost.setAttribute('aria-hidden', 'true');
        measureHost.style.cssText = 'position:fixed; left:-99999px; top:0; visibility:hidden; pointer-events:none; z-index:-1; background:#ffffff; color:#111827; box-sizing:border-box; line-height:1.25;';
        document.body.appendChild(measureHost);

        function measureHtmlBlockHeight(html, widthPx, minH) {
            measureHost.style.width = Math.max(40, Math.round(widthPx)) + 'px';
            measureHost.innerHTML = html;
            const h = Math.ceil(measureHost.scrollHeight || measureHost.offsetHeight || 24);
            return Math.max(minH || 24, h);
        }

        const stats = {
            pageCount: 0,
            textBoxes: 0,
            tables: 0,
            images: 0,
            shapes: 0,
            headersFooters: 0
        };

        try {
            // Parse section geometry helper
            async function parseSectionSpec(sectNode) {
                let pageWidth = 794;
                let pageHeight = 1123;
                if (window.UnitConversionService && typeof window.UnitConversionService.getDefaultPaperSize === 'function') {
                    const defFmt = window.UnitConversionService.getDefaultPaperSize();
                    if (defFmt === 'Letter') { pageWidth = 816; pageHeight = 1056; }
                }
                let marginTop = 72, marginRight = 72, marginBottom = 72, marginLeft = 72;
                let headerHtml = '';
                let footerHtml = '';

                if (sectNode) {
                    const pgSz = firstChild(sectNode, 'pgSz');
                    if (pgSz) {
                        const wTw = parseFloat(getAttr(pgSz, 'w'));
                        const hTw = parseFloat(getAttr(pgSz, 'h'));
                        const orient = (getAttr(pgSz, 'orient') || '').toLowerCase();
                        if (Number.isFinite(wTw) && wTw > 0) pageWidth = Math.round(twipsToPx(wTw));
                        if (Number.isFinite(hTw) && hTw > 0) pageHeight = Math.round(twipsToPx(hTw));
                        if (orient === 'landscape' && pageWidth < pageHeight) {
                            const tmp = pageWidth; pageWidth = pageHeight; pageHeight = tmp;
                        }
                    }
                    const pgMar = firstChild(sectNode, 'pgMar');
                    if (pgMar) {
                        if (getAttr(pgMar, 'top') !== null) marginTop = Math.max(20, Math.round(twipsToPx(Math.abs(parseFloat(getAttr(pgMar, 'top')) || 0))));
                        if (getAttr(pgMar, 'right') !== null) marginRight = Math.max(20, Math.round(twipsToPx(Math.abs(parseFloat(getAttr(pgMar, 'right')) || 0))));
                        if (getAttr(pgMar, 'bottom') !== null) marginBottom = Math.max(20, Math.round(twipsToPx(Math.abs(parseFloat(getAttr(pgMar, 'bottom')) || 0))));
                        if (getAttr(pgMar, 'left') !== null) marginLeft = Math.max(20, Math.round(twipsToPx(Math.abs(parseFloat(getAttr(pgMar, 'left')) || 0))));
                    }

                    const extractHfPart = async (tagName) => {
                        const refs = childElements(sectNode, tagName);
                        if (!refs.length) return '';
                        const chosen = refs.find(r => (getAttr(r, 'type') || 'default') === 'default') || refs[0];
                        const rId = getAttr(chosen, 'id');
                        const rel = rId && rels[rId];
                        if (!rel || !rel.resolvedPath || !zip.file(rel.resolvedPath)) return '';
                        const hfXml = parseXml(await zip.file(rel.resolvedPath).async('string'));
                        if (!hfXml) return '';
                        const pNodes = findDescendants(hfXml, 'p');
                        const lines = [];
                        pNodes.forEach(p => {
                            const txt = findDescendants(p, 't').map(t => t.textContent || '').join('').trim();
                            if (txt) lines.push(escapeHtml(txt));
                        });
                        return lines.join(' &bull; ');
                    };
                    headerHtml = await extractHfPart('headerReference');
                    footerHtml = await extractHfPart('footerReference');
                }

                const contentWidth = Math.max(120, pageWidth - marginLeft - marginRight);
                const contentBottom = Math.max(marginTop + 120, pageHeight - marginBottom);
                return { pageWidth, pageHeight, marginTop, marginRight, marginBottom, marginLeft, contentWidth, contentBottom, headerHtml, footerHtml };
            }

            // Collect body children and pair each range with its governing w:sectPr
            const bodyChildren = childElements(body);
            const finalSectNode = firstChild(body, 'sectPr');
            const defaultSect = await parseSectionSpec(finalSectNode);
            if (defaultSect.headerHtml || defaultSect.footerHtml) {
                stats.headersFooters++;
            }

            // List counters state: numId -> [c0, c1, ...]
            const listCounters = {};
            function nextListMarker(numId, ilvl) {
                const spec = numbering.getLevelSpec(numId, ilvl);
                if (!listCounters[numId]) listCounters[numId] = [];
                const arr = listCounters[numId];
                if (arr[ilvl] === undefined) {
                    arr[ilvl] = spec ? spec.start : 1;
                } else {
                    arr[ilvl]++;
                }
                for (let k = ilvl + 1; k < arr.length; k++) arr[k] = undefined;
                return {
                    marker: formatListMarker(spec, arr, ilvl),
                    spec
                };
            }

            // Rich Run & Paragraph HTML Serializer
            function resolveEffectiveParaAndRunProps(pNode, extraRunDefaults) {
                const directPPr = extractParaProps(firstChild(pNode, 'pPr'), theme);
                const pStyleObj = directPPr.pStyle ? styles.resolveStyle(directPPr.pStyle) : null;
                const effPPr = Object.assign({}, styles.defaults.pPr, pStyleObj ? pStyleObj.pPr : {}, directPPr);
                const baseRPr = Object.assign({}, styles.defaults.rPr, pStyleObj ? pStyleObj.rPr : {}, extraRunDefaults || {});
                return { effPPr, baseRPr, pStyleObj };
            }

            function renderRunHtml(rNode, baseRPr, activeRels) {
                const directRPr = extractRunProps(firstChild(rNode, 'rPr'), theme);
                const charStyle = directRPr.rStyle ? styles.resolveStyle(directRPr.rStyle) : null;
                const rPr = Object.assign({}, baseRPr, charStyle ? charStyle.rPr : {}, directRPr);

                let inner = '';
                let hasPageBreak = false;
                let hasSoftPageBreak = false;

                for (let i = 0; i < rNode.childNodes.length; i++) {
                    const c = rNode.childNodes[i];
                    if (c.nodeType !== 1) continue;
                    const ln = localNameOf(c);
                    if (ln === 't') {
                        let txt = escapeHtml(c.textContent || '');
                        if (getAttr(c, 'space') === 'preserve') {
                            txt = txt.replace(/^ /, '&nbsp;').replace(/ $/, '&nbsp;').replace(/ {2}/g, ' &nbsp;');
                        }
                        inner += txt;
                    } else if (ln === 'tab') {
                        inner += '&emsp;';
                    } else if (ln === 'br' || ln === 'cr') {
                        const bType = (getAttr(c, 'type') || '').toLowerCase();
                        if (bType === 'page') hasPageBreak = true;
                        else inner += '<br>';
                    } else if (ln === 'lastRenderedPageBreak') {
                        hasSoftPageBreak = true;
                    } else if (ln === 'noBreakHyphen') {
                        inner += '-';
                    } else if (ln === 'sym') {
                        const ch = getAttr(c, 'char');
                        if (ch) {
                            const code = parseInt(ch, 16);
                            if (Number.isFinite(code) && code < 0xf000) inner += escapeHtml(String.fromCodePoint(code));
                            else inner += '&bull;';
                        }
                    }
                }

                if (!inner) return { html: '', hasPageBreak, hasSoftPageBreak };

                const css = [];
                if (rPr.fontFamily) css.push(`font-family:${mapFontFamilyStack(rPr.fontFamily, theme)}`);
                if (rPr.fontSizePt) css.push(`font-size:${rPr.fontSizePt}pt`);
                if (rPr.bold) css.push('font-weight:700');
                if (rPr.italic) css.push('font-style:italic');
                const decos = [];
                if (rPr.underline) decos.push('underline');
                if (rPr.strike) decos.push('line-through');
                if (decos.length) css.push(`text-decoration:${decos.join(' ')}`);
                if (rPr.color) css.push(`color:${rPr.color}`);
                if (rPr.background) css.push(`background-color:${rPr.background}; padding:0 2px; border-radius:2px`);
                if (rPr.uppercase) css.push('text-transform:uppercase');

                let wrapped = css.length ? `<span style="${css.join(';')}">${inner}</span>` : inner;
                if (rPr.vertAlign === 'superscript') wrapped = `<sup>${wrapped}</sup>`;
                else if (rPr.vertAlign === 'subscript') wrapped = `<sub>${wrapped}</sub>`;
                return { html: wrapped, hasPageBreak, hasSoftPageBreak };
            }

            // Extract drawings (images, AutoShapes, floating textboxes) inside a paragraph
            async function extractDrawingsInParagraph(pNode, sect, cursorY, activeRels) {
                const inlineImages = [];
                const floatingElements = [];
                const inlineShapes = [];

                // 1. DrawingML w:drawing
                const drawingNodes = findDescendants(pNode, 'drawing');
                for (let dIdx = 0; dIdx < drawingNodes.length; dIdx++) {
                    const drw = drawingNodes[dIdx];
                    const anchor = firstChild(drw, 'anchor');
                    const inline = firstChild(drw, 'inline');
                    const container = anchor || inline;
                    if (!container) continue;
                    const isFloating = !!anchor;

                    const extent = firstChild(container, 'extent');
                    let boxW = extent ? Math.round(emuToPx(getAttr(extent, 'cx'))) : 0;
                    let boxH = extent ? Math.round(emuToPx(getAttr(extent, 'cy'))) : 0;

                    const docPr = firstChild(container, 'docPr');
                    const altText = (docPr && (getAttr(docPr, 'descr') || getAttr(docPr, 'title'))) || '';

                    // Check for Picture (pic:pic)
                    const pic = findDescendants(container, 'pic')[0];
                    if (pic) {
                        const blip = findDescendants(pic, 'blip')[0];
                        const rEmbed = blip && getAttr(blip, 'embed');
                        const rel = rEmbed && activeRels[rEmbed];
                        const dataUri = (rel && rel.resolvedPath) ? await loadMediaDataUri(zip, rel.resolvedPath, mediaCache) : null;
                        if (dataUri) {
                            if (boxW <= 4 || boxH <= 4) {
                                const nat = await probeImageDimensions(dataUri);
                                boxW = nat.w;
                                boxH = nat.h;
                            }
                            const maxW = isFloating ? (sect.pageWidth - 24) : sect.contentWidth;
                            const maxH = sect.contentBottom - sect.marginTop - 16;
                            if (boxW > maxW && boxW > 0) {
                                const ratio = maxW / boxW;
                                boxW = Math.round(maxW);
                                boxH = Math.max(16, Math.round(boxH * ratio));
                            }
                            if (boxH > maxH && boxH > 0) {
                                const ratio = maxH / boxH;
                                boxH = Math.round(maxH);
                                boxW = Math.max(16, Math.round(boxW * ratio));
                            }

                            const xfrm = findDescendants(pic, 'xfrm')[0];
                            const rotRaw = xfrm && parseFloat(getAttr(xfrm, 'rot'));
                            const rotDeg = Number.isFinite(rotRaw) ? Number((rotRaw / 60000).toFixed(2)) : 0;

                            if (isFloating) {
                                const pos = resolveAnchorCoords(anchor, boxW, boxH, sect, cursorY);
                                floatingElements.push({
                                    kind: 'image',
                                    left: pos.left,
                                    top: pos.top,
                                    width: boxW,
                                    height: boxH,
                                    dataUri,
                                    altText,
                                    rotDeg,
                                    wrapAround: pos.wrapAround,
                                    behindDoc: pos.behindDoc
                                });
                            } else {
                                inlineImages.push({
                                    width: boxW,
                                    height: boxH,
                                    dataUri,
                                    altText,
                                    rotDeg
                                });
                            }
                        }
                        continue;
                    }

                    // Check for WordprocessingShape (wps:wsp)
                    const wsp = findDescendants(container, 'wsp')[0];
                    if (wsp) {
                        const cNvSpPr = firstChild(wsp, 'cNvSpPr');
                        const isTextBoxFlag = cNvSpPr && getAttr(cNvSpPr, 'txBox') === '1';
                        const spPr = firstChild(wsp, 'spPr');
                        const prstGeom = spPr && firstChild(spPr, 'prstGeom');
                        const prst = (prstGeom && getAttr(prstGeom, 'prst')) || 'rect';

                        if (boxW <= 4 || boxH <= 4) {
                            const xfrmExt = spPr && firstChild(spPr, 'xfrm') && firstChild(firstChild(spPr, 'xfrm'), 'ext');
                            if (xfrmExt) {
                                boxW = Math.round(emuToPx(getAttr(xfrmExt, 'cx')));
                                boxH = Math.round(emuToPx(getAttr(xfrmExt, 'cy')));
                            }
                        }
                        boxW = Math.max(32, Math.min(sect.pageWidth - 16, boxW || 180));
                        boxH = Math.max(24, Math.min(sect.pageHeight - 16, boxH || 90));

                        const xfrm = spPr && firstChild(spPr, 'xfrm');
                        const rotRaw = xfrm && parseFloat(getAttr(xfrm, 'rot'));
                        const rotDeg = Number.isFinite(rotRaw) ? Number((rotRaw / 60000).toFixed(2)) : 0;

                        let fill = spPr ? resolveDrawingSolidFill(spPr, theme) : '';
                        const ln = spPr && firstChild(spPr, 'ln');
                        let stroke = ln ? resolveDrawingSolidFill(ln, theme) : '';
                        let strokeW = (ln && getAttr(ln, 'w')) ? Math.max(1, Math.round(emuToPx(getAttr(ln, 'w')))) : 2;
                        if (ln && firstChild(ln, 'noFill')) { stroke = 'none'; strokeW = 0; }

                        // Style matrix fallback (wps:style -> a:fillRef / a:lnRef)
                        const styleNode = firstChild(wsp, 'style');
                        if (styleNode) {
                            if (!fill) {
                                const fillRef = firstChild(styleNode, 'fillRef');
                                const idx = fillRef ? parseInt(getAttr(fillRef, 'idx') || '0', 10) : 0;
                                if (idx > 0) {
                                    const sc = firstChild(fillRef, 'schemeClr');
                                    const srgb = firstChild(fillRef, 'srgbClr');
                                    if (sc) fill = applyDrawingColorModifiers(resolveThemeColorKey(getAttr(sc, 'val'), theme) || theme.colors.accent1, sc);
                                    else if (srgb) fill = normalizeHex6(getAttr(srgb, 'val'));
                                    else fill = theme.colors.accent1;
                                }
                            }
                            if (!stroke) {
                                const lnRef = firstChild(styleNode, 'lnRef');
                                const idx = lnRef ? parseInt(getAttr(lnRef, 'idx') || '0', 10) : 0;
                                if (idx > 0) {
                                    const sc = firstChild(lnRef, 'schemeClr');
                                    if (sc) stroke = applyDrawingColorModifiers(resolveThemeColorKey(getAttr(sc, 'val'), theme) || theme.colors.dk2, sc);
                                }
                            }
                        }

                        // Inner textbox paragraphs
                        const txbxContent = findDescendants(wsp, 'txbxContent')[0];
                        let innerTextHtml = '';
                        const hasDarkFill = fill && fill !== 'none' && fill !== '#ffffff' && (hexToRgb(fill).r * 0.299 + hexToRgb(fill).g * 0.587 + hexToRgb(fill).b * 0.114) < 145;
                        if (txbxContent) {
                            const subPs = childElements(txbxContent, 'p');
                            const subHtmls = [];
                            for (let sp = 0; sp < subPs.length; sp++) {
                                const built = buildParagraphHtmlOnly(subPs[sp], activeRels, hasDarkFill ? { color: '#ffffff' } : null);
                                if (built.html) subHtmls.push(built.html);
                            }
                            innerTextHtml = subHtmls.join('');
                        }

                        const pos = isFloating
                            ? resolveAnchorCoords(anchor, boxW, boxH, sect, cursorY)
                            : { left: sect.marginLeft, top: cursorY, wrapAround: false, behindDoc: false };

                        const bodyPr = firstChild(wsp, 'bodyPr');
                        let boxPaddingCss = '8px 10px';
                        if (bodyPr) {
                            const pT = getAttr(bodyPr, 'tIns') !== null ? Math.max(2, Math.round(emuToPx(getAttr(bodyPr, 'tIns')))) : 6;
                            const pR = getAttr(bodyPr, 'rIns') !== null ? Math.max(2, Math.round(emuToPx(getAttr(bodyPr, 'rIns')))) : 10;
                            const pB = getAttr(bodyPr, 'bIns') !== null ? Math.max(2, Math.round(emuToPx(getAttr(bodyPr, 'bIns')))) : 6;
                            const pL = getAttr(bodyPr, 'lIns') !== null ? Math.max(2, Math.round(emuToPx(getAttr(bodyPr, 'lIns')))) : 10;
                            boxPaddingCss = `${pT}px ${pR}px ${pB}px ${pL}px`;
                        }

                        if (isTextBoxFlag && (prst === 'rect' || !prstGeom)) {
                            floatingElements.push({
                                kind: 'textbox',
                                left: pos.left,
                                top: pos.top,
                                width: boxW,
                                height: boxH,
                                bg: (fill && fill !== 'none') ? fill : '',
                                border: (stroke && stroke !== 'none' && strokeW > 0) ? `${strokeW}px solid ${stroke}` : '',
                                paddingCss: boxPaddingCss,
                                textColor: hasDarkFill ? '#ffffff' : '#111827',
                                innerTextHtml,
                                rotDeg,
                                wrapAround: pos.wrapAround,
                                behindDoc: pos.behindDoc
                            });
                        } else {
                            const mappedShapeId = OOXML_SHAPE_MAP[prst] || 'rect';
                            const shapeObj = {
                                kind: 'shape',
                                shapeId: mappedShapeId,
                                left: pos.left,
                                top: pos.top,
                                width: boxW,
                                height: boxH,
                                fill: fill || theme.colors.accent1 || '#4f81bd',
                                stroke: stroke || (fill === 'none' ? '#1e293b' : theme.colors.dk2 || '#1e293b'),
                                strokeWidth: stroke === 'none' ? 0 : strokeW,
                                innerTextHtml,
                                rotDeg,
                                wrapAround: pos.wrapAround,
                                behindDoc: pos.behindDoc
                            };
                            if (isFloating) floatingElements.push(shapeObj);
                            else inlineShapes.push(shapeObj);
                        }
                    }
                }

                // 2. Legacy VML fallback (w:pict -> v:shape / v:rect / v:roundrect / v:oval) ONLY when no w:drawing found
                if (drawingNodes.length === 0) {
                    const picts = childElements(pNode, 'pict');
                    for (let pIdx = 0; pIdx < picts.length; pIdx++) {
                        const pict = picts[pIdx];
                        const vShapes = ['rect', 'roundrect', 'oval', 'shape'].flatMap(t => findDescendants(pict, t));
                        for (let vs = 0; vs < vShapes.length; vs++) {
                            const vNode = vShapes[vs];
                            const styleAttr = getAttr(vNode, 'style') || '';
                            const parseCssPt = (prop, fb) => {
                                const m = styleAttr.match(new RegExp(prop + '\\s*:\\s*([\\d.]+)(pt|px|in)?', 'i'));
                                if (!m) return fb;
                                const v = parseFloat(m[1]) || fb;
                                const u = (m[2] || 'pt').toLowerCase();
                                return u === 'in' ? v * 96 : (u === 'pt' ? ptToPx(v) : v);
                            };
                            const w = Math.max(32, Math.round(parseCssPt('width', 160)));
                            const h = Math.max(24, Math.round(parseCssPt('height', 80)));
                            const l = Math.max(0, Math.min(sect.pageWidth - w, Math.round(sect.marginLeft + parseCssPt('margin-left', 0))));
                            const t = Math.max(0, Math.min(sect.pageHeight - h, Math.round(cursorY + parseCssPt('margin-top', 0))));
                            const fillCol = normalizeHex6(getAttr(vNode, 'fillcolor')) || '#ffffff';
                            const stroked = (getAttr(vNode, 'stroked') || 'true').toLowerCase() !== 'false' && getAttr(vNode, 'stroked') !== 'f';
                            const strokeCol = stroked ? (normalizeHex6(getAttr(vNode, 'strokecolor')) || '#334155') : 'none';
                            const txbx = findDescendants(vNode, 'txbxContent')[0];
                            let innerTextHtml = '';
                            if (txbx) {
                                innerTextHtml = childElements(txbx, 'p').map(sp => buildParagraphHtmlOnly(sp, activeRels, null).html).join('');
                            }
                            const ln = localNameOf(vNode);
                            const shapeId = ln === 'oval' ? 'oval' : (ln === 'roundrect' ? 'rounded-rect' : 'rect');
                            floatingElements.push({
                                kind: 'shape',
                                shapeId,
                                left: l,
                                top: t,
                                width: w,
                                height: h,
                                fill: fillCol,
                                stroke: strokeCol,
                                strokeWidth: strokeCol === 'none' ? 0 : 2,
                                innerTextHtml,
                                rotDeg: 0,
                                wrapAround: false,
                                behindDoc: false
                            });
                        }
                    }
                }

                return { inlineImages, inlineShapes, floatingElements };
            }

            function buildParagraphHtmlOnly(pNode, activeRels, extraRunDefaults) {
                const { effPPr, baseRPr } = resolveEffectiveParaAndRunProps(pNode, extraRunDefaults);
                let runsHtml = '';
                let hasPageBreak = !!effPPr.pageBreakBefore;
                let hasSoftPageBreak = false;

                const processInlineContainer = (containerNode, linkHref) => {
                    let chunk = '';
                    for (let i = 0; i < containerNode.childNodes.length; i++) {
                        const c = containerNode.childNodes[i];
                        if (c.nodeType !== 1) continue;
                        const ln = localNameOf(c);
                        if (ln === 'r') {
                            const rr = renderRunHtml(c, linkHref ? Object.assign({ color: theme.colors.hlink || '#0563c1', underline: true }, baseRPr) : baseRPr, activeRels);
                            chunk += rr.html;
                            if (rr.hasPageBreak) hasPageBreak = true;
                            if (rr.hasSoftPageBreak) hasSoftPageBreak = true;
                        } else if (ln === 'hyperlink') {
                            const rId = getAttr(c, 'id');
                            const anchorAttr = getAttr(c, 'anchor');
                            let href = '';
                            if (rId && activeRels[rId]) {
                                href = sanitizeHref(activeRels[rId].target);
                            } else if (anchorAttr) {
                                href = '#' + encodeURIComponent(anchorAttr);
                            }
                            const linkInner = processInlineContainer(c, href);
                            if (href && linkInner) {
                                chunk += `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" style="color:${theme.colors.hlink || '#0563c1'}; text-decoration:underline;">${linkInner}</a>`;
                            } else {
                                chunk += linkInner;
                            }
                        } else if (ln === 'fldSimple') {
                            const instr = getAttr(c, 'instr') || '';
                            const urlM = instr.match(/HYPERLINK\s+"([^"]+)"/i);
                            const safeUrl = urlM ? sanitizeHref(urlM[1]) : '';
                            const fldInner = processInlineContainer(c, safeUrl);
                            if (safeUrl && fldInner) {
                                chunk += `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" style="color:${theme.colors.hlink || '#0563c1'}; text-decoration:underline;">${fldInner}</a>`;
                            } else {
                                chunk += fldInner;
                            }
                        } else if (ln === 'sdt') {
                            const sdtContent = firstChild(c, 'sdtContent');
                            if (sdtContent) chunk += processInlineContainer(sdtContent, linkHref);
                        } else if (ln === 'ins' || ln === 'smartTag') {
                            chunk += processInlineContainer(c, linkHref);
                        }
                    }
                    return chunk;
                };

                runsHtml = processInlineContainer(pNode, '');

                // Numbering / Bullet prefix
                let listPrefixHtml = '';
                let listIndentPx = 0;
                if (effPPr.numId && runsHtml.trim()) {
                    const { marker, spec } = nextListMarker(effPPr.numId, effPPr.ilvl || 0);
                    const lvlIndent = (spec && spec.pPr && spec.pPr.indentLeftPx) ? spec.pPr.indentLeftPx : ((effPPr.ilvl || 0) + 1) * 26;
                    listIndentPx = Math.max(24, Math.round(effPPr.indentLeftPx !== undefined ? effPPr.indentLeftPx : lvlIndent));
                    const mFont = baseRPr.fontSizePt ? `font-size:${baseRPr.fontSizePt}pt;` : '';
                    const mCol = baseRPr.color ? `color:${baseRPr.color};` : '';
                    listPrefixHtml = `<span style="display:inline-block; min-width:18px; margin-inline-end:4px; text-indent:0; font-weight:600; ${mFont}${mCol}">${escapeHtml(marker)}</span>`;
                }

                const pCss = ['margin:0'];
                const mt = effPPr.spaceBeforePx ? Math.round(effPPr.spaceBeforePx) : 0;
                const mb = effPPr.spaceAfterPx !== undefined ? Math.round(effPPr.spaceAfterPx) : 6;
                pCss.push(`margin-top:${mt}px`);
                pCss.push(`margin-bottom:${mb}px`);
                if (effPPr.lineHeightPx) pCss.push(`line-height:${effPPr.lineHeightPx}px`);
                else if (effPPr.lineHeight) pCss.push(`line-height:${effPPr.lineHeight}`);
                if (effPPr.align) pCss.push(`text-align:${effPPr.align}`);
                if (effPPr.rtl) pCss.push('direction:rtl');

                if (listPrefixHtml) {
                    pCss.push(`padding-inline-start:${listIndentPx}px`);
                    pCss.push('text-indent:-22px');
                } else {
                    if (effPPr.indentLeftPx) pCss.push(`margin-inline-start:${Math.round(effPPr.indentLeftPx)}px`);
                    if (effPPr.indentRightPx) pCss.push(`margin-inline-end:${Math.round(effPPr.indentRightPx)}px`);
                    if (effPPr.hangingPx) pCss.push(`text-indent:-${Math.round(effPPr.hangingPx)}px`);
                    else if (effPPr.firstLinePx) pCss.push(`text-indent:${Math.round(effPPr.firstLinePx)}px`);
                }
                if (effPPr.background) {
                    pCss.push(`background-color:${effPPr.background}`);
                    pCss.push('padding:4px 8px');
                    pCss.push('border-radius:4px');
                }
                if (effPPr.borderBottom) {
                    pCss.push(`border-bottom:${effPPr.borderBottom}`);
                    pCss.push('padding-bottom:4px');
                }
                if (effPPr.borderLeft) {
                    pCss.push(`border-inline-start:${effPPr.borderLeft}`);
                    pCss.push('padding-inline-start:10px');
                }

                const isEmptyText = !runsHtml.trim();
                const defaultPt = baseRPr.fontSizePt || styles.defaults.rPr.fontSizePt || 11;
                const innerBody = isEmptyText
                    ? `<span style="font-size:${defaultPt}pt;">&nbsp;</span>`
                    : (listPrefixHtml + runsHtml);

                return {
                    html: `<div style="${pCss.join(';')}">${innerBody}</div>`,
                    isEmptyText,
                    hasPageBreak,
                    hasSoftPageBreak,
                    align: effPPr.align || 'left',
                    sectPr: effPPr.sectPr || null
                };
            }

            // Table Converter (supports gridCol widths, gridSpan colspan, vMerge rowspan, borders & shading)
            function buildTableObject(tblNode, sect) {
                const tblPr = firstChild(tblNode, 'tblPr');
                const tblStyleEl = tblPr && firstChild(tblPr, 'tblStyle');
                const tblStyleId = tblStyleEl ? getAttr(tblStyleEl, 'val') : '';
                const tblStyle = tblStyleId ? styles.resolveStyle(tblStyleId) : null;

                const directTblBorders = tblPr ? parseTableBordersNode(firstChild(tblPr, 'tblBorders'), theme) : {};
                const effTblBorders = Object.assign({}, tblStyle ? tblStyle.tblBorders : {}, directTblBorders);

                // Default subtle grid border if Word used a named table style (e.g. TableGrid) with implicit borders
                const fallbackEdge = { widthPx: 1, style: 'solid', color: '#cbd5e1', css: '1px solid #cbd5e1' };
                const hasAnyBorderAttr = Object.keys(effTblBorders).length > 0 || !!tblStyleId;
                const resolveTableEdge = (side) => {
                    const e = effTblBorders[side];
                    if (e) return e.none ? 'none' : e.css;
                    return hasAnyBorderAttr ? fallbackEdge.css : 'none';
                };

                // Column grid
                const tblGrid = firstChild(tblNode, 'tblGrid');
                const gridCols = tblGrid ? childElements(tblGrid, 'gridCol') : [];
                let colPx = gridCols.map(gc => Math.max(24, twipsToPx(getAttr(gc, 'w') || '1440')));
                const trNodes = childElements(tblNode, 'tr');
                if (trNodes.length === 0) return null;

                // Determine column count from rows if tblGrid omitted
                let numCols = colPx.length;
                trNodes.forEach(trEl => {
                    let rowSpanSum = 0;
                    childElements(trEl, 'tc').forEach(tc => {
                        const gs = firstChild(firstChild(tc, 'tcPr'), 'gridSpan');
                        rowSpanSum += gs ? Math.max(1, parseInt(getAttr(gs, 'val') || '1', 10)) : 1;
                    });
                    if (rowSpanSum > numCols) numCols = rowSpanSum;
                });
                if (numCols <= 0) numCols = 1;
                if (colPx.length < numCols) {
                    const eq = sect.contentWidth / numCols;
                    colPx = new Array(numCols).fill(eq);
                }

                // Scale table width to fit sect.contentWidth cleanly
                let totalTableW = colPx.reduce((a, b) => a + b, 0);
                const tblWNode = tblPr && firstChild(tblPr, 'tblW');
                if (tblWNode) {
                    const wType = (getAttr(tblWNode, 'type') || '').toLowerCase();
                    const wVal = parseFloat(getAttr(tblWNode, 'w'));
                    if (wType === 'pct' && Number.isFinite(wVal) && wVal > 0) {
                        totalTableW = sect.contentWidth * Math.min(1, wVal / 5000);
                    } else if (wType === 'dxa' && Number.isFinite(wVal) && wVal > 0) {
                        totalTableW = Math.min(sect.contentWidth, twipsToPx(wVal));
                    }
                }
                totalTableW = Math.max(120, Math.min(sect.contentWidth, Math.round(totalTableW || sect.contentWidth)));
                const colSum = colPx.reduce((a, b) => a + b, 0) || 1;
                const colPcts = colPx.map(w => ((w / colSum) * 100).toFixed(2) + '%');

                // Horizontal table alignment
                let tblLeft = sect.marginLeft;
                const tblJc = tblPr && firstChild(tblPr, 'jc');
                if (tblJc) {
                    const jv = (getAttr(tblJc, 'val') || '').toLowerCase();
                    if (jv === 'center') tblLeft = sect.marginLeft + Math.round((sect.contentWidth - totalTableW) / 2);
                    else if (jv === 'right' || jv === 'end') tblLeft = sect.marginLeft + (sect.contentWidth - totalTableW);
                }

                // Build 2D occupancy matrix to resolve gridSpan (colspan) + vMerge (rowspan)
                const numRows = trNodes.length;
                const grid = Array.from({ length: numRows }, () => new Array(numCols).fill(null));
                const rowSpecs = [];

                for (let r = 0; r < numRows; r++) {
                    const trEl = trNodes[r];
                    const trPr = firstChild(trEl, 'trPr');
                    const isHeaderRow = !!(trPr && firstChild(trPr, 'tblHeader'));
                    const trHeightEl = trPr && firstChild(trPr, 'trHeight');
                    const minRowH = trHeightEl ? Math.max(18, Math.round(twipsToPx(getAttr(trHeightEl, 'val') || '0'))) : 0;
                    rowSpecs.push({ isHeaderRow, minRowH, cells: [] });

                    let cCursor = 0;
                    const tcs = childElements(trEl, 'tc');
                    for (let tIdx = 0; tIdx < tcs.length; tIdx++) {
                        while (cCursor < numCols && grid[r][cCursor] && grid[r][cCursor].covered) {
                            cCursor++;
                        }
                        if (cCursor >= numCols) break;

                        const tc = tcs[tIdx];
                        const tcPr = firstChild(tc, 'tcPr');
                        const gsEl = tcPr && firstChild(tcPr, 'gridSpan');
                        const colspan = Math.min(numCols - cCursor, gsEl ? Math.max(1, parseInt(getAttr(gsEl, 'val') || '1', 10)) : 1);
                        const vmEl = tcPr && firstChild(tcPr, 'vMerge');
                        const vmVal = vmEl ? (getAttr(vmEl, 'val') || 'continue').toLowerCase() : '';

                        if (vmEl && vmVal !== 'restart' && r > 0) {
                            const above = grid[r - 1][cCursor];
                            const origin = above && (above.origin || above);
                            if (origin && !origin.covered) {
                                if (origin._lastMergedRow !== r) {
                                    origin.rowspan++;
                                    origin._lastMergedRow = r;
                                }
                                for (let k = 0; k < colspan; k++) {
                                    grid[r][cCursor + k] = { covered: true, origin };
                                }
                                cCursor += colspan;
                                continue;
                            }
                        }

                        const cellRecord = {
                            tc,
                            tcPr,
                            row: r,
                            col: cCursor,
                            colspan,
                            rowspan: 1,
                            covered: false
                        };
                        for (let k = 0; k < colspan; k++) {
                            grid[r][cCursor + k] = k === 0 ? cellRecord : { covered: true, origin: cellRecord };
                        }
                        rowSpecs[r].cells.push(cellRecord);
                        cCursor += colspan;
                    }
                }

                // Render HTML rows
                const colgroupHtml = `<colgroup>${colPcts.map(p => `<col style="width:${p};">`).join('')}</colgroup>`;
                const renderedRowHtmls = [];

                for (let r = 0; r < numRows; r++) {
                    const rs = rowSpecs[r];
                    const isFirstRow = r === 0;
                    const condFirst = (isFirstRow && tblStyle && tblStyle.cond && tblStyle.cond.firstRow) ? tblStyle.cond.firstRow : null;
                    const condBand = (!isFirstRow && (r % 2 === 1) && tblStyle && tblStyle.cond && tblStyle.cond.band1Horz) ? tblStyle.cond.band1Horz : null;

                    let cellsHtml = '';
                    for (let i = 0; i < rs.cells.length; i++) {
                        const cell = rs.cells[i];
                        const tcPr = cell.tcPr;
                        const shd = tcPr && firstChild(tcPr, 'shd');
                        let bg = shd ? resolveWordColorAttr(shd, 'fill', 'themeFill', 'themeFillTint', 'themeFillShade', theme) : '';
                        if (!bg && condFirst && condFirst.fill) bg = condFirst.fill;
                        if (!bg && condBand && condBand.fill) bg = condBand.fill;

                        const tcBorders = tcPr ? parseTableBordersNode(firstChild(tcPr, 'tcBorders'), theme) : {};
                        const edgeCss = (side, tableDefaultSide) => {
                            if (tcBorders[side]) return tcBorders[side].none ? 'none' : tcBorders[side].css;
                            if (condFirst && condFirst.borders && condFirst.borders[side]) {
                                return condFirst.borders[side].none ? 'none' : condFirst.borders[side].css;
                            }
                            return resolveTableEdge(tableDefaultSide);
                        };

                        const bTop = edgeCss('top', r === 0 ? 'top' : 'insideH');
                        const bBottom = edgeCss('bottom', (r + cell.rowspan >= numRows) ? 'bottom' : 'insideH');
                        const bLeft = edgeCss('left', cell.col === 0 ? 'left' : 'insideV');
                        const bRight = edgeCss('right', (cell.col + cell.colspan >= numCols) ? 'right' : 'insideV');

                        let padTop = 5, padBottom = 5, padLeft = 8, padRight = 8;
                        const tcMar = tcPr && firstChild(tcPr, 'tcMar');
                        if (tcMar) {
                            const readMar = (s, fb) => {
                                const m = firstChild(tcMar, s);
                                return (m && getAttr(m, 'w') !== null) ? Math.max(2, Math.round(twipsToPx(getAttr(m, 'w')))) : fb;
                            };
                            padTop = readMar('top', padTop);
                            padBottom = readMar('bottom', padBottom);
                            padLeft = readMar('left', readMar('start', padLeft));
                            padRight = readMar('right', readMar('end', padRight));
                        }

                        const vAlignEl = tcPr && firstChild(tcPr, 'vAlign');
                        const vAlignRaw = (vAlignEl && getAttr(vAlignEl, 'val')) || 'top';
                        const vAlign = vAlignRaw === 'center' ? 'middle' : (vAlignRaw === 'bottom' ? 'bottom' : 'top');

                        const extraRunDefaults = (condFirst && condFirst.rPr) ? condFirst.rPr : null;
                        const cellPs = childElements(cell.tc, 'p');
                        const cellPBlocks = cellPs.map(cp => buildParagraphHtmlOnly(cp, rels, extraRunDefaults).html).join('');

                        const tdStyle = [
                            `border-top:${bTop}`,
                            `border-bottom:${bBottom}`,
                            `border-left:${bLeft}`,
                            `border-right:${bRight}`,
                            `padding:${padTop}px ${padRight}px ${padBottom}px ${padLeft}px`,
                            `vertical-align:${vAlign}`,
                            'word-wrap:break-word',
                            'overflow-wrap:break-word',
                            'outline:none'
                        ];
                        if (bg) tdStyle.push(`background-color:${bg}`);
                        if (rs.minRowH > 0) tdStyle.push(`height:${rs.minRowH}px`);

                        const spanAttrs =
                            (cell.colspan > 1 ? ` colspan="${cell.colspan}"` : '') +
                            (cell.rowspan > 1 ? ` rowspan="${cell.rowspan}"` : '');
                        cellsHtml += `<td${spanAttrs} contenteditable="true" spellcheck="false" style="${tdStyle.join(';')}">${cellPBlocks || '&nbsp;'}</td>`;
                    }
                    renderedRowHtmls.push({
                        html: `<tr>${cellsHtml}</tr>`,
                        isHeader: rs.isHeaderRow || r === 0,
                        hasRowspan: rs.cells.some(c => c.rowspan > 1)
                    });
                }

                const wrapTableHtml = (rowHtmlList) =>
                    `<table style="width:100%; border-collapse:collapse; table-layout:fixed; font-family:${escapeHtml(mapFontFamilyStack(styles.defaults.rPr.fontFamily, theme))}; font-size:${styles.defaults.rPr.fontSizePt || 11}pt; color:#111827;">${colgroupHtml}<tbody>${rowHtmlList.join('')}</tbody></table>`;

                return {
                    left: tblLeft,
                    width: totalTableW,
                    rows: renderedRowHtmls,
                    wrapTableHtml,
                    isBorderless: !hasAnyBorderAttr
                };
            }

            // =========================================================================
            // 7. PAGE STREAM ASSEMBLY & PAGINATION
            // =========================================================================
            const pages = [];
            let curSect = defaultSect;
            let curPage = null;
            let cursorY = defaultSect.marginTop;
            let zCounter = 10;
            let paraBuffer = [];

            function detectFormatLabel(w, h) {
                if (window.UnitConversionService && typeof window.UnitConversionService.detectFormat === 'function') {
                    return window.UnitConversionService.detectFormat(w, h, 96);
                }
                const s = Math.min(w, h), l = Math.max(w, h);
                if (Math.abs(s - 816) <= 12 && Math.abs(l - 1056) <= 12) return 'Letter';
                if (Math.abs(s - 794) <= 12 && Math.abs(l - 1123) <= 12) return 'A4';
                return 'Custom';
            }

            function startNewPage(sect) {
                curSect = sect || curSect || defaultSect;
                const isLand = curSect.pageWidth >= curSect.pageHeight;
                curPage = {
                    id: Date.now() + pages.length * 17 + Math.floor(Math.random() * 1000),
                    orientation: isLand ? 'landscape' : 'portrait',
                    width: `${curSect.pageWidth}px`,
                    height: `${curSect.pageHeight}px`,
                    dpi: 96,
                    format: detectFormatLabel(curSect.pageWidth, curSect.pageHeight),
                    background: '#ffffff',
                    header: curSect.headerHtml || '',
                    footer: curSect.footerHtml || '',
                    borderStyle: 'none',
                    thumb: '',
                    elements: []
                };
                pages.push(curPage);
                cursorY = curSect.marginTop;
                zCounter = 10;
            }

            startNewPage(defaultSect);

            const defaultFontStack = escapeHtml(mapFontFamilyStack(styles.defaults.rPr.fontFamily, theme));
            const defaultFontPt = styles.defaults.rPr.fontSizePt || 11;

            function wrapTextBoxInnerHtml(paragraphsHtml) {
                return `<div contenteditable="true" spellcheck="false" style="color:#111827; padding:4px 6px; width:100%; height:100%; box-sizing:border-box; word-wrap:break-word; overflow-wrap:break-word; outline:none; font-family:${defaultFontStack}; font-size:${defaultFontPt}pt;">${paragraphsHtml}</div>`;
            }

            function flushParagraphBuffer() {
                // Trim leading/trailing blank spacer paragraphs so boxes sit tight and clean
                while (paraBuffer.length > 0 && paraBuffer[0].isEmptyText) paraBuffer.shift();
                while (paraBuffer.length > 0 && paraBuffer[paraBuffer.length - 1].isEmptyText) paraBuffer.pop();
                if (paraBuffer.length === 0) return;

                const joined = paraBuffer.map(p => p.html).join('');
                paraBuffer = [];
                const boxHtml = wrapTextBoxInnerHtml(joined);
                const measuredH = measureHtmlBlockHeight(boxHtml, curSect.contentWidth, 28) + 6;

                if (cursorY > curSect.marginTop + 4 && (cursorY + measuredH > curSect.contentBottom + 8) && curPage.elements.length > 0) {
                    startNewPage(curSect);
                }

                curPage.elements.push({
                    id: 'pub-el-docx-' + (++stats.textBoxes) + '-' + pages.length,
                    left: `${curSect.marginLeft}px`,
                    top: `${Math.round(cursorY)}px`,
                    width: `${curSect.contentWidth}px`,
                    height: `${measuredH}px`,
                    transform: 'none',
                    zIndex: String(zCounter++),
                    type: 'text',
                    innerHTML: boxHtml,
                    scaleX: '1',
                    scaleY: '1'
                });
                cursorY += measuredH + 8;
            }

            function emitImageElement(imgSpec) {
                stats.images++;
                const ratio = imgSpec.width / Math.max(1, imgSpec.height);
                const filterAttributes = {
                    'data-aspect-ratio': String(ratio)
                };
                if (imgSpec.wrapAround) filterAttributes['data-wrap-around'] = 'true';
                if (imgSpec.altText) filterAttributes['data-alt'] = imgSpec.altText;

                curPage.elements.push({
                    id: 'pub-el-docx-img-' + stats.images,
                    left: `${Math.round(imgSpec.left)}px`,
                    top: `${Math.round(imgSpec.top)}px`,
                    width: `${Math.round(imgSpec.width)}px`,
                    height: `${Math.round(imgSpec.height)}px`,
                    transform: imgSpec.rotDeg ? `rotate(${imgSpec.rotDeg}deg)` : 'none',
                    zIndex: imgSpec.behindDoc ? '3' : String(zCounter++),
                    type: 'image',
                    isImage: true,
                    imgSrc: imgSpec.dataUri,
                    altText: imgSpec.altText || '',
                    innerHTML: '',
                    imgStyle: {
                        width: '100%',
                        height: '100%',
                        top: '0px',
                        left: '0px',
                        position: 'absolute',
                        objectFit: 'fill',
                        maxWidth: 'none',
                        maxHeight: 'none'
                    },
                    filterAttributes,
                    scaleX: '1',
                    scaleY: '1'
                });
            }

            function emitShapeOrTextboxElement(item) {
                if (item.kind === 'textbox') {
                    stats.textBoxes++;
                    const bgCss = item.bg ? `background-color:${item.bg};` : '';
                    const bdrCss = item.border ? `border:${item.border};` : '';
                    const padVal = item.paddingCss || '8px 10px';
                    const colVal = item.textColor || '#111827';
                    const inner = `<div contenteditable="true" spellcheck="false" style="color:${colVal}; padding:${padVal}; width:100%; height:100%; box-sizing:border-box; word-wrap:break-word; overflow-wrap:break-word; outline:none; font-family:${defaultFontStack}; font-size:${defaultFontPt}pt; ${bgCss}${bdrCss}">${item.innerTextHtml || '&nbsp;'}</div>`;
                    const filterAttributes = item.wrapAround ? { 'data-wrap-around': 'true' } : undefined;
                    curPage.elements.push({
                        id: 'pub-el-docx-fbox-' + stats.textBoxes,
                        left: `${Math.round(item.left)}px`,
                        top: `${Math.round(item.top)}px`,
                        width: `${Math.round(item.width)}px`,
                        height: `${Math.round(item.height)}px`,
                        transform: item.rotDeg ? `rotate(${item.rotDeg}deg)` : 'none',
                        zIndex: item.behindDoc ? '4' : String(zCounter++),
                        type: 'text',
                        innerHTML: inner,
                        filterAttributes,
                        scaleX: '1',
                        scaleY: '1'
                    });
                    return;
                }

                stats.shapes++;
                const autoShapes = window.AutoShapes;
                const spec = (autoShapes && typeof autoShapes.getShape === 'function')
                    ? (autoShapes.getShape(item.shapeId) || autoShapes.getShape('rect'))
                    : null;
                const w = Math.max(24, Math.round(item.width));
                const h = Math.max(24, Math.round(item.height));

                let svgMarkup = '';
                const filterAttributes = {};
                if (spec && autoShapes && typeof autoShapes.buildSvgMarkup === 'function') {
                    const adjusts = Array.isArray(spec.defaults) ? spec.defaults.slice() : [];
                    svgMarkup = autoShapes.buildSvgMarkup(spec, w, h, adjusts, {
                        fill: spec.isOpenLine ? 'none' : item.fill,
                        stroke: item.stroke,
                        strokeWidth: item.strokeWidth
                    });
                    filterAttributes['data-shape-id'] = spec.id;
                    filterAttributes['data-shape-adjusts'] = JSON.stringify(adjusts);
                    if (spec.msospt !== undefined) filterAttributes['data-shape-msospt'] = String(spec.msospt);
                } else {
                    svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none" viewBox="0 0 100 100" style="width:100%; height:100%; overflow:visible; position:absolute; top:0; left:0;"><g class="shape-path" fill="${escapeHtml(item.fill)}" stroke="${escapeHtml(item.stroke)}" stroke-width="${item.strokeWidth}"><rect x="2" y="2" width="96" height="96" rx="12" ry="12"/></g></svg>`;
                }
                if (item.wrapAround) filterAttributes['data-wrap-around'] = 'true';

                let textOverlay = '';
                if (item.innerTextHtml && (!spec || !spec.isOpenLine)) {
                    let trBox = { x: Math.round(w * 0.08), y: Math.round(h * 0.08), w: Math.max(12, Math.round(w * 0.84)), h: Math.max(12, Math.round(h * 0.84)) };
                    if (spec && typeof spec.build === 'function') {
                        const built = spec.build(w, h, spec.defaults || []);
                        if (built && built.textRect) {
                            trBox = {
                                x: Math.round(built.textRect.x),
                                y: Math.round(built.textRect.y),
                                w: Math.max(12, Math.round(built.textRect.w)),
                                h: Math.max(12, Math.round(built.textRect.h))
                            };
                        }
                    }
                    textOverlay = `<div class="shape-text" contenteditable="true" spellcheck="false" style="position:absolute; left:${trBox.x}px; top:${trBox.y}px; width:${trBox.w}px; height:${trBox.h}px; box-sizing:border-box; display:flex; flex-direction:column; justify-content:center; align-items:center; text-align:center; padding:4px 6px; overflow:hidden; word-break:break-word; overflow-wrap:anywhere; outline:none; z-index:2; font-family:${defaultFontStack}; font-size:${defaultFontPt}pt;">${item.innerTextHtml}</div>`;
                }

                curPage.elements.push({
                    id: 'pub-el-docx-shp-' + stats.shapes,
                    left: `${Math.round(item.left)}px`,
                    top: `${Math.round(item.top)}px`,
                    width: `${w}px`,
                    height: `${h}px`,
                    transform: item.rotDeg ? `rotate(${item.rotDeg}deg)` : 'none',
                    zIndex: item.behindDoc ? '4' : String(zCounter++),
                    type: 'shape',
                    innerHTML: svgMarkup + textOverlay,
                    filterAttributes,
                    scaleX: '1',
                    scaleY: '1'
                });
            }

            // Walk body blocks (unwrapping top-level w:sdt content controls cleanly)
            const flatBlocks = [];
            const pushBodyBlocks = (nodes) => {
                nodes.forEach(n => {
                    const ln = localNameOf(n);
                    if (ln === 'p' || ln === 'tbl') flatBlocks.push(n);
                    else if (ln === 'sdt') {
                        const sc = firstChild(n, 'sdtContent');
                        if (sc) pushBodyBlocks(childElements(sc));
                    }
                });
            };
            pushBodyBlocks(bodyChildren);

            const totalBlocks = Math.max(1, flatBlocks.length);
            for (let bIdx = 0; bIdx < flatBlocks.length; bIdx++) {
                if (bIdx % 12 === 0) {
                    const pct = 35 + Math.round((bIdx / totalBlocks) * 55);
                    onProgress(pct, tr('Building editable pages & objects...'));
                }

                const node = flatBlocks[bIdx];
                const ln = localNameOf(node);

                if (ln === 'p') {
                    const pInfo = buildParagraphHtmlOnly(node, rels, null);
                    const drawings = await extractDrawingsInParagraph(node, curSect, cursorY, rels);

                    // Explicit pageBreakBefore or Word soft page break when near bottom of page
                    if ((firstChild(firstChild(node, 'pPr'), 'pageBreakBefore') && boolVal(firstChild(firstChild(node, 'pPr'), 'pageBreakBefore'))) ||
                        (pInfo.hasSoftPageBreak && !pInfo.hasPageBreak && cursorY > curSect.contentBottom - 160)) {
                        flushParagraphBuffer();
                        if (curPage.elements.length > 0) startNewPage(curSect);
                    }

                    // Emit floating anchored images / shapes on current page
                    if (drawings.floatingElements.length > 0) {
                        flushParagraphBuffer();
                        drawings.floatingElements.forEach(fe => {
                            if (fe.kind === 'image') emitImageElement(fe);
                            else emitShapeOrTextboxElement(fe);
                        });
                    }

                    // Append non-empty text (or single intentional blank line inside a running text block)
                    const hasInlineMedia = drawings.inlineImages.length > 0 || drawings.inlineShapes.length > 0;
                    if (!pInfo.isEmptyText || (paraBuffer.length > 0 && !hasInlineMedia && !pInfo.hasPageBreak)) {
                        // Check if adding this paragraph overflows current page
                        const candidateHtml = wrapTextBoxInnerHtml(paraBuffer.map(x => x.html).concat([pInfo.html]).join(''));
                        const candidateH = measureHtmlBlockHeight(candidateHtml, curSect.contentWidth, 28) + 6;
                        if (paraBuffer.length > 0 && (cursorY + candidateH > curSect.contentBottom + 6)) {
                            flushParagraphBuffer();
                            startNewPage(curSect);
                        }
                        if (!pInfo.isEmptyText || paraBuffer.length > 0) {
                            paraBuffer.push(pInfo);
                        }
                    }

                    // Inline images in flow
                    if (drawings.inlineImages.length > 0) {
                        flushParagraphBuffer();
                        for (let im = 0; im < drawings.inlineImages.length; im++) {
                            const img = drawings.inlineImages[im];
                            if (cursorY > curSect.marginTop + 4 && (cursorY + img.height > curSect.contentBottom + 8)) {
                                startNewPage(curSect);
                            }
                            let leftX = curSect.marginLeft;
                            if (pInfo.align === 'center') leftX = curSect.marginLeft + Math.round((curSect.contentWidth - img.width) / 2);
                            else if (pInfo.align === 'right') leftX = curSect.marginLeft + (curSect.contentWidth - img.width);
                            emitImageElement(Object.assign({}, img, { left: leftX, top: cursorY }));
                            cursorY += img.height + 10;
                        }
                    }

                    // Inline shapes in flow
                    if (drawings.inlineShapes.length > 0) {
                        flushParagraphBuffer();
                        for (let sh = 0; sh < drawings.inlineShapes.length; sh++) {
                            const sItem = drawings.inlineShapes[sh];
                            if (cursorY > curSect.marginTop + 4 && (cursorY + sItem.height > curSect.contentBottom + 8)) {
                                startNewPage(curSect);
                            }
                            emitShapeOrTextboxElement(Object.assign({}, sItem, { left: curSect.marginLeft, top: cursorY }));
                            cursorY += sItem.height + 10;
                        }
                    }

                    // Explicit w:br type="page" inside runs
                    if (pInfo.hasPageBreak && !(firstChild(firstChild(node, 'pPr'), 'pageBreakBefore'))) {
                        flushParagraphBuffer();
                        if (bIdx < flatBlocks.length - 1) {
                            startNewPage(curSect);
                        }
                    }

                    // Mid-document section break
                    if (pInfo.sectPr) {
                        flushParagraphBuffer();
                        const nextSect = await parseSectionSpec(pInfo.sectPr);
                        // Apply finished section's dimensions to curPage, then open next page for remaining content
                        curPage.width = `${nextSect.pageWidth}px`;
                        curPage.height = `${nextSect.pageHeight}px`;
                        curPage.orientation = nextSect.pageWidth >= nextSect.pageHeight ? 'landscape' : 'portrait';
                        if (nextSect.headerHtml) curPage.header = nextSect.headerHtml;
                        if (nextSect.footerHtml) curPage.footer = nextSect.footerHtml;
                        if (bIdx < flatBlocks.length - 1) {
                            startNewPage(defaultSect);
                        }
                    }
                } else if (ln === 'tbl') {
                    flushParagraphBuffer();
                    const tblSpec = buildTableObject(node, curSect);
                    if (!tblSpec) continue;

                    const fullHtml = tblSpec.wrapTableHtml(tblSpec.rows.map(r => r.html));
                    const fullH = measureHtmlBlockHeight(fullHtml, tblSpec.width, 36) + 4;
                    const maxPageContentH = curSect.contentBottom - curSect.marginTop;

                    // Move whole table to fresh page if it fits on one page and overflows current cursorY
                    if (cursorY > curSect.marginTop + 8 && (cursorY + fullH > curSect.contentBottom + 8) && fullH <= maxPageContentH + 20) {
                        startNewPage(curSect);
                    }

                    const canSplitCleanly = tblSpec.rows.length > 2 && !tblSpec.rows.some(r => r.hasRowspan) && (cursorY + fullH > curSect.contentBottom + 16);
                    if (!canSplitCleanly) {
                        stats.tables++;
                        curPage.elements.push({
                            id: 'pub-el-docx-tbl-' + stats.tables,
                            left: `${tblSpec.left}px`,
                            top: `${Math.round(cursorY)}px`,
                            width: `${tblSpec.width}px`,
                            height: `${fullH}px`,
                            transform: 'none',
                            zIndex: String(zCounter++),
                            type: 'table',
                            innerHTML: fullHtml,
                            filterAttributes: tblSpec.isBorderless ? { 'data-borderless-table': 'true' } : undefined,
                            scaleX: '1',
                            scaleY: '1'
                        });
                        cursorY += fullH + 12;
                    } else {
                        // Split tall multi-row tables cleanly across pages, repeating header row when marked
                        const headerRowHtml = tblSpec.rows[0].isHeader ? tblSpec.rows[0].html : '';
                        let chunkRows = [];
                        for (let rIdx = 0; rIdx < tblSpec.rows.length; rIdx++) {
                            const nextRowHtml = tblSpec.rows[rIdx].html;
                            const testRows = chunkRows.concat([nextRowHtml]);
                            const testH = measureHtmlBlockHeight(tblSpec.wrapTableHtml(testRows), tblSpec.width, 28) + 4;
                            if (chunkRows.length > 0 && (cursorY + testH > curSect.contentBottom + 6)) {
                                const emitHtml = tblSpec.wrapTableHtml(chunkRows);
                                const emitH = measureHtmlBlockHeight(emitHtml, tblSpec.width, 28) + 4;
                                stats.tables++;
                                curPage.elements.push({
                                    id: 'pub-el-docx-tbl-' + stats.tables,
                                    left: `${tblSpec.left}px`,
                                    top: `${Math.round(cursorY)}px`,
                                    width: `${tblSpec.width}px`,
                                    height: `${emitH}px`,
                                    transform: 'none',
                                    zIndex: String(zCounter++),
                                    type: 'table',
                                    innerHTML: emitHtml,
                                    filterAttributes: tblSpec.isBorderless ? { 'data-borderless-table': 'true' } : undefined,
                                    scaleX: '1',
                                    scaleY: '1'
                                });
                                startNewPage(curSect);
                                chunkRows = headerRowHtml ? [headerRowHtml, nextRowHtml] : [nextRowHtml];
                            } else {
                                chunkRows.push(nextRowHtml);
                            }
                        }
                        if (chunkRows.length > 0) {
                            const emitHtml = tblSpec.wrapTableHtml(chunkRows);
                            const emitH = measureHtmlBlockHeight(emitHtml, tblSpec.width, 28) + 4;
                            stats.tables++;
                            curPage.elements.push({
                                id: 'pub-el-docx-tbl-' + stats.tables,
                                left: `${tblSpec.left}px`,
                                top: `${Math.round(cursorY)}px`,
                                width: `${tblSpec.width}px`,
                                height: `${emitH}px`,
                                transform: 'none',
                                zIndex: String(zCounter++),
                                type: 'table',
                                innerHTML: emitHtml,
                                filterAttributes: tblSpec.isBorderless ? { 'data-borderless-table': 'true' } : undefined,
                                scaleX: '1',
                                scaleY: '1'
                            });
                            cursorY += emitH + 12;
                        }
                    }
                }
            }

            flushParagraphBuffer();

            // Remove trailing empty page if more than 1 page and last page has 0 elements
            while (pages.length > 1 && pages[pages.length - 1].elements.length === 0) {
                pages.pop();
            }

            // Ensure an empty .docx still provides 1 editable starter text box
            if (pages.length === 1 && pages[0].elements.length === 0) {
                stats.textBoxes = 1;
                pages[0].elements.push({
                    id: 'pub-el-docx-1-1',
                    left: `${defaultSect.marginLeft}px`,
                    top: `${defaultSect.marginTop}px`,
                    width: `${defaultSect.contentWidth}px`,
                    height: '60px',
                    transform: 'none',
                    zIndex: '10',
                    type: 'text',
                    innerHTML: wrapTextBoxInnerHtml('<div>&nbsp;</div>'),
                    scaleX: '1',
                    scaleY: '1'
                });
            }

            stats.pageCount = pages.length;
            onProgress(100, tr('Finished importing Word document!'));

            return {
                title: rawTitle,
                pages,
                margins: {
                    top: defaultSect.marginTop,
                    right: defaultSect.marginRight,
                    bottom: defaultSect.marginBottom,
                    left: defaultSect.marginLeft
                },
                stats
            };
        } finally {
            if (measureHost && measureHost.parentNode) {
                measureHost.parentNode.removeChild(measureHost);
            }
        }
    }

    async function importDocxFile(file, onProgress) {
        if (!file) throw new Error('No .docx file provided.');
        const buf = await file.arrayBuffer();
        return importDocxArrayBuffer(buf, {
            title: file.name || tr('Imported Document'),
            onProgress
        });
    }

    window.OpenPubDocxImporter = {
        hasZipMagicBytes,
        isDocxZipFile,
        importDocxArrayBuffer,
        importDocxFile
    };
})(window);
