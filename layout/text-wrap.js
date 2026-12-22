/**
 * OpenPublisher Microsoft Publisher-Style Text Wrap Engine (Pass 1)
 *
 * Provides print-safe stacked-slice text wrapping (None, Square, Tight, Through,
 * Top and Bottom) without CSS shape-outside, full backward compatibility with
 * legacy .pub data-wrap-around="true" imports, live throttled reflow, Arrange
 * ribbon dropdown, context menu flyout, and More Layout Options modal.
 */
(function initOpenPublisherTextWrapEngine() {
    'use strict';

    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const WRAP_MODES = ['none', 'square', 'tight', 'through', 'top-bottom'];
    const WRAP_SIDES = ['auto', 'both', 'left', 'right', 'largest'];
    const DEFAULT_MARGIN = 8;
    const SLICE_HEIGHT = 10;
    const MERGE_TOLERANCE_PX = 2;
    const SPACER_SELECTOR = '.op-wrap-spacer, [data-op-wrap-spacer]';
    const ALPHA_CACHE_LIMIT = 80;

    // Cached 64x64 alpha-channel silhouettes keyed by img.src + fit rect
    const alphaProfileCache = new Map();
    const pendingAlphaProbes = new Set();
    let sharedAlphaCanvas = null;
    let sharedAlphaCtx = null;

    let rafId = 0;
    let rafPaper = null;
    let typingTimer = 0;
    let typingPaper = null;
    let isRefreshing = false;

    function tr(str) {
        return (typeof window.t === 'function') ? window.t(str) : str;
    }

    function clampNum(val, min, max, fallback) {
        const n = parseFloat(val);
        if (!Number.isFinite(n)) return fallback;
        return Math.max(min, Math.min(max, n));
    }

    function normalizeMode(raw) {
        const s = String(raw || '').trim().toLowerCase();
        return WRAP_MODES.includes(s) ? s : null;
    }

    function normalizeSide(raw) {
        const s = String(raw || '').trim().toLowerCase();
        return WRAP_SIDES.includes(s) ? s : 'auto';
    }

    function parseWrapPoints(raw) {
        if (!raw || typeof raw !== 'string') return null;
        try {
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed) || parsed.length < 3) return null;
            const clean = [];
            for (let i = 0; i < parsed.length; i++) {
                const pt = parsed[i];
                if (Array.isArray(pt) && pt.length >= 2) {
                    const x = parseFloat(pt[0]);
                    const y = parseFloat(pt[1]);
                    if (Number.isFinite(x) && Number.isFinite(y)) {
                        clean.push([x, y]);
                    }
                }
            }
            return clean.length >= 3 ? clean : null;
        } catch (_) {
            return null;
        }
    }

    function getWrapConfig(el) {
        if (!el || !el.getAttribute) {
            return {
                mode: 'none',
                side: 'auto',
                marginTop: DEFAULT_MARGIN,
                marginRight: DEFAULT_MARGIN,
                marginBottom: DEFAULT_MARGIN,
                marginLeft: DEFAULT_MARGIN,
                points: null,
                isExplicitMode: false
            };
        }
        const explicitMode = normalizeMode(el.getAttribute('data-wrap-mode'));
        const legacyAround = el.getAttribute('data-wrap-around');
        let mode = 'none';
        let isExplicitMode = false;
        if (explicitMode) {
            mode = explicitMode;
            isExplicitMode = true;
        } else if (legacyAround === 'true') {
            mode = 'square';
            isExplicitMode = false;
        } else if (legacyAround === 'false') {
            mode = 'none';
            isExplicitMode = false;
        }

        const side = normalizeSide(el.getAttribute('data-wrap-side'));
        const marginTop = clampNum(el.getAttribute('data-wrap-margin-top'), 0, 200, DEFAULT_MARGIN);
        const marginRight = clampNum(el.getAttribute('data-wrap-margin-right'), 0, 200, DEFAULT_MARGIN);
        const marginBottom = clampNum(el.getAttribute('data-wrap-margin-bottom'), 0, 200, DEFAULT_MARGIN);
        const marginLeft = clampNum(el.getAttribute('data-wrap-margin-left'), 0, 200, DEFAULT_MARGIN);
        const points = parseWrapPoints(el.getAttribute('data-wrap-points'));

        return {
            mode,
            side,
            marginTop,
            marginRight,
            marginBottom,
            marginLeft,
            points,
            isExplicitMode
        };
    }

    function setWrapConfigOnElement(el, patch) {
        if (!el || !el.setAttribute) return false;
        if (el.getAttribute('data-is-theme') === 'true' || el.getAttribute('data-is-border') === 'true') return false;
        if (el.classList && (el.classList.contains('master-page-element') || el.classList.contains('spread-fold-line'))) return false;

        const cur = getWrapConfig(el);
        const nextMode = (patch && patch.mode !== undefined) ? (normalizeMode(patch.mode) || 'none') : cur.mode;
        const nextSide = (patch && patch.side !== undefined) ? normalizeSide(patch.side) : cur.side;
        const nextTop = (patch && patch.marginTop !== undefined) ? clampNum(patch.marginTop, 0, 200, DEFAULT_MARGIN) : cur.marginTop;
        const nextRight = (patch && patch.marginRight !== undefined) ? clampNum(patch.marginRight, 0, 200, DEFAULT_MARGIN) : cur.marginRight;
        const nextBottom = (patch && patch.marginBottom !== undefined) ? clampNum(patch.marginBottom, 0, 200, DEFAULT_MARGIN) : cur.marginBottom;
        const nextLeft = (patch && patch.marginLeft !== undefined) ? clampNum(patch.marginLeft, 0, 200, DEFAULT_MARGIN) : cur.marginLeft;

        el.setAttribute('data-wrap-mode', nextMode);
        el.setAttribute('data-wrap-around', nextMode !== 'none' ? 'true' : 'false');
        el.setAttribute('data-wrap-side', nextSide);
        el.setAttribute('data-wrap-margin-top', String(Math.round(nextTop)));
        el.setAttribute('data-wrap-margin-right', String(Math.round(nextRight)));
        el.setAttribute('data-wrap-margin-bottom', String(Math.round(nextBottom)));
        el.setAttribute('data-wrap-margin-left', String(Math.round(nextLeft)));

        if (patch && patch.points !== undefined) {
            if (Array.isArray(patch.points) && patch.points.length >= 3) {
                el.setAttribute('data-wrap-points', JSON.stringify(patch.points));
            } else if (patch.points === null) {
                el.removeAttribute('data-wrap-points');
            }
        }
        return true;
    }

    function getSelectedWrapTargets() {
        const out = [];
        if (typeof state !== 'undefined' && state) {
            if (Array.isArray(state.multiSelected) && state.multiSelected.length > 0) {
                state.multiSelected.forEach(el => {
                    if (isWrappableElement(el)) out.push(el);
                });
            } else if (state.selectedEl && isWrappableElement(state.selectedEl)) {
                out.push(state.selectedEl);
            }
        }
        return out;
    }

    function isWrappableElement(el) {
        if (!el || !el.classList || !el.classList.contains('pub-element')) return false;
        if (el.getAttribute('data-is-theme') === 'true' || el.getAttribute('data-is-border') === 'true') return false;
        if (el.classList.contains('master-page-element') || el.classList.contains('op-hf-box') || el.classList.contains('spread-fold-line')) return false;
        if (el.dataset && el.dataset.isBackdrop === 'true') return false;
        return true;
    }

    function applyWrapToSelection(patch) {
        const targets = getSelectedWrapTargets();
        if (targets.length === 0) return false;
        let changed = false;
        targets.forEach(el => {
            if (setWrapConfigOnElement(el, patch)) changed = true;
        });
        if (!changed) return false;

        const paper = document.getElementById('paper');
        if (paper) refreshPageTextWrap(paper);
        syncRibbonUI(targets[0]);
        if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
        if (typeof window.pushHistory === 'function') window.pushHistory(true);
        return true;
    }

    function setWrapMode(mode) {
        const norm = normalizeMode(mode) || 'none';
        closeMenu();
        return applyWrapToSelection({ mode: norm });
    }

    function stripWrapSpacers(rootEl) {
        if (!rootEl || !rootEl.querySelectorAll) return 0;
        const nodes = rootEl.querySelectorAll(SPACER_SELECTOR);
        let removed = 0;
        nodes.forEach(sp => {
            const p = sp.parentNode;
            sp.remove();
            if (p && p.normalize) p.normalize();
            removed++;
        });
        return removed;
    }

    // -------------------------------------------------------------------------
    // Geometry & Contour Extraction (Rotation-Aware, Zero shape-outside)
    // -------------------------------------------------------------------------

    function parseRotationRad(el) {
        if (!el) return 0;
        const inlineTf = (el.style && el.style.transform) ? el.style.transform : '';
        const degMatch = inlineTf.match(/rotate\(\s*([-+]?\d*\.?\d+)\s*deg\s*\)/i);
        if (degMatch) return (parseFloat(degMatch[1]) || 0) * (Math.PI / 180);
        const radMatch = inlineTf.match(/rotate\(\s*([-+]?\d*\.?\d+)\s*rad\s*\)/i);
        if (radMatch) return parseFloat(radMatch[1]) || 0;
        if (window.getComputedStyle) {
            try {
                const compTf = window.getComputedStyle(el).transform;
                if (compTf && compTf !== 'none') {
                    const m = compTf.match(/^matrix\(\s*([-+]?\d*\.?\d+)\s*,\s*([-+]?\d*\.?\d+)/i);
                    if (m) return Math.atan2(parseFloat(m[2]) || 0, parseFloat(m[1]) || 0);
                }
            } catch (_) {}
        }
        return 0;
    }

    function getFlipSigns(el) {
        let sx = 1;
        let sy = 1;
        if (!el) return { sx, sy };
        const dsx = parseFloat(el.getAttribute('data-scaleX') || el.getAttribute('data-scalex'));
        const dsy = parseFloat(el.getAttribute('data-scaleY') || el.getAttribute('data-scaley'));
        if (Number.isFinite(dsx) && dsx < 0) sx = -1;
        if (Number.isFinite(dsy) && dsy < 0) sy = -1;
        return { sx, sy };
    }

    function resolveDimPx(styleVal, offsetVal, pageSpan) {
        const s = String(styleVal || '').trim();
        if (s.endsWith('%')) {
            if (offsetVal > 0) return offsetVal;
            const pct = parseFloat(s);
            return !isNaN(pct) ? (pct / 100) * pageSpan : 0;
        }
        const parsed = parseFloat(s);
        return (!isNaN(parsed) && parsed > 0) ? parsed : (offsetVal || 0);
    }

    function getElementBox(el, pageW, pageH) {
        const x = String(el.style.left || '').trim().endsWith('%')
            ? (el.offsetLeft || 0)
            : (parseFloat(el.style.left) || el.offsetLeft || 0);
        const y = String(el.style.top || '').trim().endsWith('%')
            ? (el.offsetTop || 0)
            : (parseFloat(el.style.top) || el.offsetTop || 0);
        const w = resolveDimPx(el.style.width, el.offsetWidth, pageW);
        const h = resolveDimPx(el.style.height, el.offsetHeight, pageH);
        const rad = parseRotationRad(el);
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const cx = x + w / 2;
        const cy = y + h / 2;
        const flips = getFlipSigns(el);
        return { x, y, w, h, cx, cy, rad, cos, sin, sx: flips.sx, sy: flips.sy };
    }

    function localNormToPage(nx, ny, box) {
        const fx = box.sx < 0 ? (1 - nx) : nx;
        const fy = box.sy < 0 ? (1 - ny) : ny;
        const dx = (fx - 0.5) * box.w;
        const dy = (fy - 0.5) * box.h;
        return [
            box.cx + dx * box.cos - dy * box.sin,
            box.cy + dx * box.sin + dy * box.cos
        ];
    }

    function getRotatedCornerPolygon(box) {
        return [
            localNormToPage(0, 0, box),
            localNormToPage(1, 0, box),
            localNormToPage(1, 1, box),
            localNormToPage(0, 1, box)
        ];
    }

    function getRotatedAABB(box) {
        const pts = getRotatedCornerPolygon(box);
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (let i = 0; i < pts.length; i++) {
            const px = pts[i][0];
            const py = pts[i][1];
            if (px < minX) minX = px;
            if (py < minY) minY = py;
            if (px > maxX) maxX = px;
            if (py > maxY) maxY = py;
        }
        return { minX, minY, maxX, maxY };
    }

    // 2D Convex Hull (Monotone Chain) for Tight mode outer envelope
    function computeConvexHull(points) {
        if (!Array.isArray(points) || points.length <= 3) return points ? points.slice() : [];
        const pts = points.slice().sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]));
        const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
        const lower = [];
        for (let i = 0; i < pts.length; i++) {
            while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], pts[i]) <= 0) {
                lower.pop();
            }
            lower.push(pts[i]);
        }
        const upper = [];
        for (let i = pts.length - 1; i >= 0; i--) {
            while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], pts[i]) <= 0) {
                upper.pop();
            }
            upper.push(pts[i]);
        }
        lower.pop();
        upper.pop();
        const hull = lower.concat(upper);
        return hull.length >= 3 ? hull : pts;
    }

    function buildEllipseNormPolygon(cx, cy, rx, ry, steps) {
        const pts = [];
        const count = steps || 32;
        for (let i = 0; i < count; i++) {
            const a = (i / count) * Math.PI * 2;
            pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
        }
        return pts;
    }

    function buildRoundedRectNormPolygon(rxNorm, ryNorm, insetT, insetR, insetB, insetL) {
        const left = clampNum(insetL, 0, 0.45, 0);
        const top = clampNum(insetT, 0, 0.45, 0);
        const right = 1 - clampNum(insetR, 0, 0.45, 0);
        const bottom = 1 - clampNum(insetB, 0, 0.45, 0);
        const maxRx = Math.max(0, (right - left) / 2);
        const maxRy = Math.max(0, (bottom - top) / 2);
        const rx = Math.min(maxRx, Math.max(0, rxNorm));
        const ry = Math.min(maxRy, Math.max(0, ryNorm));
        if (rx < 0.005 || ry < 0.005) {
            return [[left, top], [right, top], [right, bottom], [left, bottom]];
        }
        const pts = [];
        const corners = [
            { cx: right - rx, cy: top + ry, start: -Math.PI / 2, end: 0 },
            { cx: right - rx, cy: bottom - ry, start: 0, end: Math.PI / 2 },
            { cx: left + rx, cy: bottom - ry, start: Math.PI / 2, end: Math.PI },
            { cx: left + rx, cy: top + ry, start: Math.PI, end: Math.PI * 1.5 }
        ];
        const segs = 6;
        for (let c = 0; c < corners.length; c++) {
            const k = corners[c];
            for (let s = 0; s <= segs; s++) {
                const a = k.start + (k.end - k.start) * (s / segs);
                pts.push([k.cx + Math.cos(a) * rx, k.cy + Math.sin(a) * ry]);
            }
        }
        return pts;
    }

    function parseCssLengthToNorm(token, axisSize) {
        const s = String(token || '').trim();
        if (!s) return 0;
        if (s.endsWith('%')) return clampNum(parseFloat(s) / 100, 0, 1, 0);
        const px = parseFloat(s);
        if (!Number.isFinite(px) || axisSize <= 0) return 0;
        return clampNum(px / axisSize, 0, 1, 0);
    }

    function getImageFrameRelativeRect(img, box) {
        const wFrame = Math.max(1, box ? box.w : 100);
        const hFrame = Math.max(1, box ? box.h : 100);
        const parseRel = (raw, axisPx, fallback) => {
            const s = String(raw || '').trim();
            if (!s || s === 'auto') return fallback;
            if (s.endsWith('%')) {
                const v = parseFloat(s) / 100;
                return Number.isFinite(v) ? v : fallback;
            }
            const px = parseFloat(s);
            return Number.isFinite(px) ? (px / axisPx) : fallback;
        };

        let relL = parseRel(img && img.style ? img.style.left : '', wFrame, 0);
        let relT = parseRel(img && img.style ? img.style.top : '', hFrame, 0);
        let relW = parseRel(img && img.style ? img.style.width : '', wFrame, 1);
        let relH = parseRel(img && img.style ? img.style.height : '', hFrame, 1);

        // If CSS object-fit: contain or cover is used directly on a 100%x100% img, match its rendered box
        const objFit = (img && img.style && img.style.objectFit)
            ? String(img.style.objectFit).toLowerCase()
            : '';
        if ((objFit === 'contain' || objFit === 'cover') && Math.abs(relW - 1) < 0.01 && Math.abs(relH - 1) < 0.01 && img.naturalWidth > 0 && img.naturalHeight > 0) {
            const imgRatio = img.naturalWidth / img.naturalHeight;
            const frameRatio = wFrame / hFrame;
            if (Math.abs(imgRatio - frameRatio) >= 0.01) {
                if (objFit === 'contain') {
                    if (imgRatio > frameRatio) {
                        relH = frameRatio / imgRatio;
                        relT = (1 - relH) * 0.5;
                    } else {
                        relW = imgRatio / frameRatio;
                        relL = (1 - relW) * 0.5;
                    }
                } else if (objFit === 'cover') {
                    if (imgRatio > frameRatio) {
                        relW = imgRatio / frameRatio;
                        relL = -(relW - 1) * 0.5;
                    } else {
                        relH = frameRatio / imgRatio;
                        relT = -(relH - 1) * 0.5;
                    }
                }
            }
        }
        return { relL, relT, relW: Math.max(0.05, relW), relH: Math.max(0.05, relH) };
    }

    function clampNormPtsToUnit(pts) {
        if (!Array.isArray(pts)) return null;
        return pts.map(p => [
            Math.max(0, Math.min(1, p[0])),
            Math.max(0, Math.min(1, p[1]))
        ]);
    }

    function extractClipPathNormPolygon(el, box) {
        const img = (typeof window.getElementContentImage === 'function')
            ? window.getElementContentImage(el)
            : (el.querySelector ? el.querySelector('.element-content img, img') : null);
        const ec = el.querySelector ? el.querySelector('.element-content') : null;
        // Prefer .element-content / el frame clip-path first (matches visible frame); map img clip-path via img's relative rect
        const candidates = [];
        if (ec) candidates.push({ node: ec, isImgNode: false });
        candidates.push({ node: el, isImgNode: false });
        if (img) candidates.push({ node: img, isImgNode: true });

        const imgRel = img ? getImageFrameRelativeRect(img, box) : { relL: 0, relT: 0, relW: 1, relH: 1 };
        const mapCandidatePts = (pts, isImgNode) => {
            if (!pts || pts.length < 3) return null;
            if (!isImgNode) return clampNormPtsToUnit(pts);
            return clampNormPtsToUnit(pts.map(p => [
                imgRel.relL + p[0] * imgRel.relW,
                imgRel.relT + p[1] * imgRel.relH
            ]));
        };

        for (let i = 0; i < candidates.length; i++) {
            const { node, isImgNode } = candidates[i];
            if (!node) continue;
            const rawClip = (node.style && (node.style.clipPath || node.style.webkitClipPath))
                || (window.getComputedStyle ? window.getComputedStyle(node).clipPath : '');
            if (!rawClip || rawClip === 'none') continue;
            const clip = String(rawClip).trim();
            const refW = isImgNode ? (box.w * imgRel.relW) : box.w;
            const refH = isImgNode ? (box.h * imgRel.relH) : box.h;

            const polyMatch = clip.match(/^polygon\(([\s\S]+)\)$/i);
            if (polyMatch) {
                const body = polyMatch[1].replace(/^(nonzero|evenodd)\s*,\s*/i, '');
                const pairs = body.split(',');
                const pts = [];
                for (let p = 0; p < pairs.length; p++) {
                    const tokens = pairs[p].trim().split(/\s+/);
                    if (tokens.length >= 2) {
                        pts.push([
                            parseCssLengthToNorm(tokens[0], refW),
                            parseCssLengthToNorm(tokens[1], refH)
                        ]);
                    }
                }
                if (pts.length >= 3) return mapCandidatePts(pts, isImgNode);
            }

            const circleMatch = clip.match(/^circle\(([^)]+)\)$/i);
            if (circleMatch) {
                const parts = circleMatch[1].trim().split(/\s+at\s+/i);
                const rTok = (parts[0] || '50%').trim();
                let rPx = Math.min(refW, refH) * 0.5;
                if (rTok.endsWith('%')) {
                    const diag = Math.hypot(refW, refH) / Math.SQRT2;
                    rPx = (parseFloat(rTok) / 100) * diag;
                } else if (Number.isFinite(parseFloat(rTok))) {
                    rPx = parseFloat(rTok);
                }
                let cx = 0.5, cy = 0.5;
                if (parts[1]) {
                    const atToks = parts[1].trim().split(/\s+/);
                    if (atToks[0]) cx = parseCssLengthToNorm(atToks[0], refW);
                    if (atToks[1]) cy = parseCssLengthToNorm(atToks[1], refH);
                }
                const pts = buildEllipseNormPolygon(cx, cy, rPx / Math.max(1, refW), rPx / Math.max(1, refH), 36);
                return mapCandidatePts(pts, isImgNode);
            }

            const ellipseMatch = clip.match(/^ellipse\(([^)]+)\)$/i);
            if (ellipseMatch) {
                const parts = ellipseMatch[1].trim().split(/\s+at\s+/i);
                const radii = (parts[0] || '50% 50%').trim().split(/\s+/);
                const rx = parseCssLengthToNorm(radii[0] || '50%', refW);
                const ry = parseCssLengthToNorm(radii[1] || radii[0] || '50%', refH);
                let cx = 0.5, cy = 0.5;
                if (parts[1]) {
                    const atToks = parts[1].trim().split(/\s+/);
                    if (atToks[0]) cx = parseCssLengthToNorm(atToks[0], refW);
                    if (atToks[1]) cy = parseCssLengthToNorm(atToks[1], refH);
                }
                const pts = buildEllipseNormPolygon(cx, cy, rx, ry, 36);
                return mapCandidatePts(pts, isImgNode);
            }

            const insetMatch = clip.match(/^inset\(([^)]+)\)$/i);
            if (insetMatch) {
                const segs = insetMatch[1].trim().split(/\s+round\s+/i);
                const ins = (segs[0] || '0').trim().split(/\s+/);
                const iT = parseCssLengthToNorm(ins[0] || '0', refH);
                const iR = parseCssLengthToNorm(ins[1] || ins[0] || '0', refW);
                const iB = parseCssLengthToNorm(ins[2] || ins[0] || '0', refH);
                const iL = parseCssLengthToNorm(ins[3] || ins[1] || ins[0] || '0', refW);
                if (segs[1]) {
                    const rTok = segs[1].trim().split(/\s+/)[0];
                    const rx = parseCssLengthToNorm(rTok, refW);
                    const ry = parseCssLengthToNorm(rTok, refH);
                    return mapCandidatePts(buildRoundedRectNormPolygon(rx, ry, iT, iR, iB, iL), isImgNode);
                }
            }
        }

        // Fallback: data-rounded-corners or border-radius on element / .element-content / img
        const savedRc = el.getAttribute('data-rounded-corners') || (img && img.getAttribute('data-rounded-corners')) || '';
        if (savedRc && savedRc !== 'none' && savedRc !== '0' && savedRc !== '0px') {
            const firstTok = String(savedRc).trim().split(/[\s/]+/)[0];
            if (firstTok === '50%' || parseFloat(firstTok) >= Math.min(box.w, box.h) * 0.48) {
                return buildEllipseNormPolygon(0.5, 0.5, 0.5, 0.5, 36);
            }
            const rx = parseCssLengthToNorm(firstTok, box.w);
            const ry = parseCssLengthToNorm(firstTok, box.h);
            if (rx >= 0.015 || ry >= 0.015) {
                return buildRoundedRectNormPolygon(rx, ry, 0, 0, 0, 0);
            }
        }

        for (let i = 0; i < candidates.length; i++) {
            const { node } = candidates[i];
            if (!node) continue;
            const rawBr = (node.style && node.style.borderRadius)
                || (window.getComputedStyle ? window.getComputedStyle(node).borderRadius : '');
            if (!rawBr || rawBr === '0px' || rawBr === '0') continue;
            const firstTok = String(rawBr).trim().split(/[\s/]+/)[0];
            if (!firstTok || firstTok === '0px' || firstTok === '0%') continue;
            if (firstTok === '50%' || parseFloat(firstTok) >= Math.min(box.w, box.h) * 0.48) {
                return buildEllipseNormPolygon(0.5, 0.5, 0.5, 0.5, 36);
            }
            const rx = parseCssLengthToNorm(firstTok, box.w);
            const ry = parseCssLengthToNorm(firstTok, box.h);
            if (rx >= 0.015 || ry >= 0.015) {
                return buildRoundedRectNormPolygon(rx, ry, 0, 0, 0, 0);
            }
        }
        return null;
    }

    function parseSvgPathFallbackPoints(dStr) {
        const pts = [];
        if (!dStr) return pts;
        const tokens = dStr.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g);
        if (!tokens) return pts;
        let i = 0;
        let cmd = '';
        let cx = 0, cy = 0, sx = 0, sy = 0;
        const nextNum = () => (i < tokens.length && !/^[a-zA-Z]$/.test(tokens[i])) ? parseFloat(tokens[i++]) : NaN;
        while (i < tokens.length) {
            if (/^[a-zA-Z]$/.test(tokens[i])) {
                cmd = tokens[i++];
            }
            const upper = cmd.toUpperCase();
            const rel = (cmd !== upper);
            if (upper === 'Z') {
                cx = sx; cy = sy;
                continue;
            }
            if (upper === 'M' || upper === 'L' || upper === 'T') {
                const x = nextNum(); const y = nextNum();
                if (!Number.isFinite(x) || !Number.isFinite(y)) break;
                cx = rel ? cx + x : x;
                cy = rel ? cy + y : y;
                if (upper === 'M') { sx = cx; sy = cy; cmd = rel ? 'l' : 'L'; }
                pts.push([cx, cy]);
            } else if (upper === 'H') {
                const x = nextNum();
                if (!Number.isFinite(x)) break;
                cx = rel ? cx + x : x;
                pts.push([cx, cy]);
            } else if (upper === 'V') {
                const y = nextNum();
                if (!Number.isFinite(y)) break;
                cy = rel ? cy + y : y;
                pts.push([cx, cy]);
            } else if (upper === 'C') {
                const x1 = nextNum(), y1 = nextNum(), x2 = nextNum(), y2 = nextNum(), x = nextNum(), y = nextNum();
                if (!Number.isFinite(x) || !Number.isFinite(y)) break;
                const p0x = cx, p0y = cy;
                const c1x = rel ? cx + x1 : x1, c1y = rel ? cy + y1 : y1;
                const c2x = rel ? cx + x2 : x2, c2y = rel ? cy + y2 : y2;
                const ex = rel ? cx + x : x, ey = rel ? cy + y : y;
                for (let s = 1; s <= 6; s++) {
                    const t = s / 6, mt = 1 - t;
                    pts.push([
                        mt * mt * mt * p0x + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t * t * t * ex,
                        mt * mt * mt * p0y + 3 * mt * mt * t * c1y + 3 * mt * t * t * c2y + t * t * t * ey
                    ]);
                }
                cx = ex; cy = ey;
            } else if (upper === 'Q' || upper === 'S') {
                const x1 = nextNum(), y1 = nextNum(), x = nextNum(), y = nextNum();
                if (!Number.isFinite(x) || !Number.isFinite(y)) break;
                const p0x = cx, p0y = cy;
                const c1x = rel ? cx + x1 : x1, c1y = rel ? cy + y1 : y1;
                const ex = rel ? cx + x : x, ey = rel ? cy + y : y;
                for (let s = 1; s <= 4; s++) {
                    const t = s / 4, mt = 1 - t;
                    pts.push([
                        mt * mt * p0x + 2 * mt * t * c1x + t * t * ex,
                        mt * mt * p0y + 2 * mt * t * c1y + t * t * ey
                    ]);
                }
                cx = ex; cy = ey;
            } else if (upper === 'A') {
                nextNum(); nextNum(); nextNum(); nextNum(); nextNum();
                const x = nextNum(), y = nextNum();
                if (!Number.isFinite(x) || !Number.isFinite(y)) break;
                cx = rel ? cx + x : x;
                cy = rel ? cy + y : y;
                pts.push([cx, cy]);
            } else {
                break;
            }
        }
        return pts;
    }

    function extractSvgNormPolygon(el, box) {
        if (!el || !el.querySelector) return null;
        const svg = el.querySelector('.element-content svg, svg');
        if (!svg) return null;
        // Skip decorative icon SVGs inside non-shape UI widgets
        if (svg.closest && svg.closest('.element-quick-actions, .border-art-wrapper, .element-border-art')) return null;

        let vbX = 0, vbY = 0, vbW = 100, vbH = 100;
        const vbAttr = svg.getAttribute('viewBox');
        if (vbAttr) {
            const parts = vbAttr.trim().split(/[\s,]+/).map(Number);
            if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
                vbX = parts[0]; vbY = parts[1]; vbW = parts[2]; vbH = parts[3];
            }
        } else {
            const wAttr = parseFloat(svg.getAttribute('width'));
            const hAttr = parseFloat(svg.getAttribute('height'));
            if (wAttr > 0 && hAttr > 0) { vbW = wAttr; vbH = hAttr; }
            else if (box && box.w > 0 && box.h > 0) { vbW = box.w; vbH = box.h; }
        }

        // Account for preserveAspectRatio="none" vs uniform scaling
        const parAttr = String(svg.getAttribute('preserveAspectRatio') || '').trim().toLowerCase();
        const isStretchNone = parAttr.startsWith('none');
        const mapSvgPtToNorm = (sx, sy) => {
            if (isStretchNone || !box || box.w <= 0 || box.h <= 0) {
                return [(sx - vbX) / vbW, (sy - vbY) / vbH];
            }
            const scale = Math.min(box.w / vbW, box.h / vbH);
            const renderedW = vbW * scale;
            const renderedH = vbH * scale;
            const offX = (box.w - renderedW) * 0.5;
            const offY = (box.h - renderedH) * 0.5;
            return [
                (offX + (sx - vbX) * scale) / box.w,
                (offY + (sy - vbY) * scale) / box.h
            ];
        };

        const resolveEffectivePaint = (node, prop) => {
            let cur = node;
            while (cur && cur !== svg.parentNode) {
                const attr = cur.getAttribute ? cur.getAttribute(prop) : '';
                if (attr) return String(attr).trim().toLowerCase();
                if (cur.style && cur.style[prop]) return String(cur.style[prop]).trim().toLowerCase();
                cur = cur.parentNode;
            }
            if (window.getComputedStyle) {
                try {
                    const cs = window.getComputedStyle(node);
                    if (cs && cs[prop]) return String(cs[prop]).trim().toLowerCase();
                } catch (_) {}
            }
            return '';
        };

        const geoms = Array.from(svg.querySelectorAll('path, polygon, polyline, ellipse, circle, rect'));
        if (geoms.length === 0) return null;

        let svgCtmInv = null;
        if (typeof svg.getCTM === 'function') {
            try {
                const sctm = svg.getCTM();
                if (sctm && typeof sctm.inverse === 'function') svgCtmInv = sctm.inverse();
            } catch (_) {}
        }

        let bestPts = null;
        let bestSpan = -1;

        for (let i = 0; i < geoms.length; i++) {
            const g = geoms[i];
            if (g.closest && g.closest('defs, clipPath, mask, pattern, marker')) continue;
            if (g.style && (g.style.display === 'none' || g.style.visibility === 'hidden')) continue;
            if (g.getAttribute('display') === 'none' || g.getAttribute('visibility') === 'hidden') continue;

            const fill = resolveEffectivePaint(g, 'fill');
            const stroke = resolveEffectivePaint(g, 'stroke');
            const noFill = (fill === 'none' || fill === 'transparent');
            const noStroke = (!stroke || stroke === 'none' || stroke === 'transparent');
            if (noFill && noStroke) continue;

            const tag = g.tagName.toLowerCase();
            let rawPts = [];

            if (tag === 'polygon' || tag === 'polyline') {
                const nums = String(g.getAttribute('points') || '').trim().split(/[\s,]+/).map(Number);
                for (let k = 0; k + 1 < nums.length; k += 2) {
                    if (Number.isFinite(nums[k]) && Number.isFinite(nums[k + 1])) {
                        rawPts.push([nums[k], nums[k + 1]]);
                    }
                }
            } else if (tag === 'circle') {
                const cx = parseFloat(g.getAttribute('cx')) || 0;
                const cy = parseFloat(g.getAttribute('cy')) || 0;
                const r = parseFloat(g.getAttribute('r')) || 0;
                if (r > 0) {
                    for (let s = 0; s < 48; s++) {
                        const a = (s / 48) * Math.PI * 2;
                        rawPts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
                    }
                }
            } else if (tag === 'ellipse') {
                const cx = parseFloat(g.getAttribute('cx')) || 0;
                const cy = parseFloat(g.getAttribute('cy')) || 0;
                const rx = parseFloat(g.getAttribute('rx')) || 0;
                const ry = parseFloat(g.getAttribute('ry')) || 0;
                if (rx > 0 && ry > 0) {
                    for (let s = 0; s < 48; s++) {
                        const a = (s / 48) * Math.PI * 2;
                        rawPts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
                    }
                }
            } else if (tag === 'rect') {
                const x = parseFloat(g.getAttribute('x')) || 0;
                const y = parseFloat(g.getAttribute('y')) || 0;
                const w = parseFloat(g.getAttribute('width')) || 0;
                const h = parseFloat(g.getAttribute('height')) || 0;
                const rx = parseFloat(g.getAttribute('rx')) || 0;
                const ry = parseFloat(g.getAttribute('ry')) || rx;
                if (w > 0 && h > 0) {
                    if (rx > 0 || ry > 0) {
                        const rr = buildRoundedRectNormPolygon(rx / w, ry / h, 0, 0, 0, 0);
                        rawPts = rr.map(p => [x + p[0] * w, y + p[1] * h]);
                    } else {
                        rawPts = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
                    }
                }
            } else if (tag === 'path') {
                const dStr = g.getAttribute('d') || '';
                const hasCurveCmd = /[cCsSqQtTaA]/.test(dStr);
                if (!hasCurveCmd && dStr) {
                    // Exact vertices preserve sharp star tips, arrow points, and concave valleys
                    rawPts = parseSvgPathFallbackPoints(dStr);
                }
                if (rawPts.length < 3 && typeof g.getTotalLength === 'function' && typeof g.getPointAtLength === 'function') {
                    try {
                        const len = g.getTotalLength();
                        if (Number.isFinite(len) && len > 1) {
                            const samples = 96;
                            for (let s = 0; s < samples; s++) {
                                const pt = g.getPointAtLength((s / samples) * len);
                                rawPts.push([pt.x, pt.y]);
                            }
                        }
                    } catch (_) {}
                }
                if (rawPts.length < 3 && dStr) {
                    rawPts = parseSvgPathFallbackPoints(dStr);
                }
            }

            if (rawPts.length >= 3) {
                // Apply local SVG group/element transform matrix relative to root <svg> if present
                if (svgCtmInv && typeof g.getCTM === 'function') {
                    try {
                        const gctm = g.getCTM();
                        if (gctm) {
                            const rel = svgCtmInv.multiply(gctm);
                            const isIdent = Math.abs(rel.a - 1) < 1e-4 && Math.abs(rel.d - 1) < 1e-4 &&
                                Math.abs(rel.b) < 1e-4 && Math.abs(rel.c) < 1e-4 &&
                                Math.abs(rel.e) < 1e-3 && Math.abs(rel.f) < 1e-3;
                            if (!isIdent) {
                                rawPts = rawPts.map(pt => [
                                    rel.a * pt[0] + rel.c * pt[1] + rel.e,
                                    rel.b * pt[0] + rel.d * pt[1] + rel.f
                                ]);
                            }
                        }
                    } catch (_) {}
                }

                let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
                for (let p = 0; p < rawPts.length; p++) {
                    if (rawPts[p][0] < minX) minX = rawPts[p][0];
                    if (rawPts[p][0] > maxX) maxX = rawPts[p][0];
                    if (rawPts[p][1] < minY) minY = rawPts[p][1];
                    if (rawPts[p][1] > maxY) maxY = rawPts[p][1];
                }
                const span = (maxX - minX) * (maxY - minY);
                if (span > 1 && span > bestSpan) {
                    bestSpan = span;
                    bestPts = rawPts.map(pt => mapSvgPtToNorm(pt[0], pt[1]));
                }
            }
        }
        return bestPts;
    }

    function isTransparentPaint(val) {
        const s = String(val || '').trim().toLowerCase();
        if (!s || s === 'none' || s === 'transparent' || s === 'initial' || s === 'inherit') return true;
        const rgba = s.match(/^rgba?\(\s*[\d.]+\s*[,\s]\s*[\d.]+\s*[,\s]\s*[\d.]+\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/);
        if (rgba && rgba[1] !== undefined) {
            const alpha = rgba[1].endsWith('%') ? parseFloat(rgba[1]) / 100 : parseFloat(rgba[1]);
            if (!isNaN(alpha) && alpha <= 0.02) return true;
        }
        return false;
    }

    function hasOpaqueBoxBackgroundOrBorder(el) {
        if (!el) return false;
        const ec = el.querySelector ? el.querySelector('.element-content') : null;
        const nodes = ec ? [el, ec] : [el];
        for (let i = 0; i < nodes.length; i++) {
            const n = nodes[i];
            if (n.style) {
                if (!isTransparentPaint(n.style.backgroundColor)) return true;
                if (parseFloat(n.style.borderWidth) > 0 && n.style.borderStyle && n.style.borderStyle !== 'none') return true;
            }
            if (window.getComputedStyle) {
                const cs = window.getComputedStyle(n);
                if (cs && !isTransparentPaint(cs.backgroundColor)) return true;
                if (cs && parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none') return true;
            }
        }
        return false;
    }

    function isExternalHttpUrlForProxy(rawUrl) {
        if (!rawUrl || typeof rawUrl !== 'string') return false;
        const trimmed = rawUrl.trim();
        if (!/^https?:\/\//i.test(trimmed)) return false;
        if (typeof window === 'undefined' || !window.location || !/^https?:$/i.test(window.location.protocol)) {
            return false;
        }
        try {
            const parsed = new URL(trimmed);
            if (window.location.origin && window.location.origin !== 'null' && parsed.origin === window.location.origin) {
                return false;
            }
            const host = (parsed.hostname || '').toLowerCase();
            if (!host || host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]' || host.endsWith('.local')) {
                return false;
            }
            return true;
        } catch (_) {
            return false;
        }
    }

    function traceImageAlphaOnCanvas(imgObj, imgRel) {
        const SIZE = 64;
        if (!sharedAlphaCanvas) {
            sharedAlphaCanvas = document.createElement('canvas');
            sharedAlphaCanvas.width = SIZE;
            sharedAlphaCanvas.height = SIZE;
            sharedAlphaCtx = sharedAlphaCanvas.getContext('2d', { willReadFrequently: true });
        }
        if (!sharedAlphaCtx) return null;

        sharedAlphaCtx.clearRect(0, 0, SIZE, SIZE);
        sharedAlphaCtx.drawImage(
            imgObj,
            imgRel.relL * SIZE,
            imgRel.relT * SIZE,
            imgRel.relW * SIZE,
            imgRel.relH * SIZE
        );
        const data = sharedAlphaCtx.getImageData(0, 0, SIZE, SIZE).data;

        const leftEdge = [];
        const rightEdge = [];
        let transparentPixels = 0;

        for (let y = 0; y < SIZE; y++) {
            let rowMin = -1;
            let rowMax = -1;
            const rowOffset = y * SIZE * 4;
            for (let x = 0; x < SIZE; x++) {
                const a = data[rowOffset + x * 4 + 3];
                if (a > 20) {
                    if (rowMin === -1) rowMin = x;
                    rowMax = x;
                } else {
                    transparentPixels++;
                }
            }
            if (rowMin !== -1 && rowMax !== -1) {
                const ny = (y + 0.5) / SIZE;
                leftEdge.push([rowMin / SIZE, ny]);
                rightEdge.push([(rowMax + 1) / SIZE, ny]);
            }
        }

        // Only treat as shaped silhouette if meaningful alpha transparency exists (>= 4% transparent pixels)
        if (transparentPixels >= (SIZE * SIZE * 0.04) && leftEdge.length >= 3) {
            rightEdge.reverse();
            return leftEdge.concat(rightEdge);
        }
        return null;
    }

    function setAlphaCacheEntry(cacheKey, val) {
        if (alphaProfileCache.size >= ALPHA_CACHE_LIMIT) {
            const firstKey = alphaProfileCache.keys().next().value;
            alphaProfileCache.delete(firstKey);
        }
        alphaProfileCache.set(cacheKey, val);
    }

    function startAsyncCorsAlphaProbe(srcKey, cacheKey, imgRel) {
        if (pendingAlphaProbes.has(cacheKey)) return;
        pendingAlphaProbes.add(cacheKey);

        const finishWith = (val) => {
            pendingAlphaProbes.delete(cacheKey);
            setAlphaCacheEntry(cacheKey, val);
            if (val) {
                const paper = document.getElementById('paper');
                if (paper) scheduleRefresh(paper);
            }
        };

        const tryProxyFallback = () => {
            if (!isExternalHttpUrlForProxy(srcKey)) {
                finishWith(null);
                return;
            }
            const proxyImg = new Image();
            proxyImg.crossOrigin = 'anonymous';
            proxyImg.onload = () => {
                try {
                    finishWith(traceImageAlphaOnCanvas(proxyImg, imgRel));
                } catch (_) {
                    finishWith(null);
                }
            };
            proxyImg.onerror = () => finishWith(null);
            proxyImg.src = `https://wsrv.nl/?url=${encodeURIComponent(srcKey)}&output=png`;
        };

        const directImg = new Image();
        directImg.crossOrigin = 'anonymous';
        directImg.onload = () => {
            try {
                finishWith(traceImageAlphaOnCanvas(directImg, imgRel));
            } catch (_) {
                tryProxyFallback();
            }
        };
        directImg.onerror = () => tryProxyFallback();
        directImg.src = srcKey;
    }

    function extractTransparentImageNormPolygon(el, box) {
        if (!el || !el.querySelector) return null;
        if (hasOpaqueBoxBackgroundOrBorder(el)) return null;
        const img = (typeof window.getElementContentImage === 'function')
            ? window.getElementContentImage(el)
            : el.querySelector('.element-content img, img');
        if (!img || !img.complete || !(img.naturalWidth > 0 && img.naturalHeight > 0)) return null;

        const srcKey = img.currentSrc || img.src || '';
        if (!srcKey) return null;
        const imgRel = getImageFrameRelativeRect(img, box);
        const cacheKey = `${srcKey}|${imgRel.relL.toFixed(3)},${imgRel.relT.toFixed(3)},${imgRel.relW.toFixed(3)},${imgRel.relH.toFixed(3)}`;
        if (alphaProfileCache.has(cacheKey)) {
            return alphaProfileCache.get(cacheKey);
        }

        try {
            const traced = traceImageAlphaOnCanvas(img, imgRel);
            setAlphaCacheEntry(cacheKey, traced);
            return traced;
        } catch (_) {
            // Live <img> is cross-origin tainted; kick off one-time safe async CORS probe on http:/https:
            if (/^https?:\/\//i.test(srcKey) && typeof window !== 'undefined' && window.location && /^https?:$/i.test(window.location.protocol)) {
                startAsyncCorsAlphaProbe(srcKey, cacheKey, imgRel);
            } else {
                setAlphaCacheEntry(cacheKey, null);
            }
            return null;
        }
    }

    function getObstaclePagePolygon(el, box, cfg) {
        let normPts = null;
        if (cfg.points && cfg.points.length >= 3) {
            normPts = cfg.points;
        } else if (cfg.mode === 'tight' || cfg.mode === 'through') {
            normPts = extractClipPathNormPolygon(el, box)
                || extractSvgNormPolygon(el, box)
                || extractTransparentImageNormPolygon(el, box);
        }

        const pagePts = (normPts && normPts.length >= 3)
            ? normPts.map(pt => localNormToPage(pt[0], pt[1], box))
            : getRotatedCornerPolygon(box);

        if (cfg.mode === 'tight') {
            return computeConvexHull(pagePts);
        }
        return pagePts;
    }

    // Compute horizontal polygon intersections at scanline y -> [minX, maxX] or null
    function intersectPolygonHorizontal(poly, y) {
        let minX = Infinity;
        let maxX = -Infinity;
        const n = poly.length;
        for (let i = 0, j = n - 1; i < n; j = i++) {
            const xi = poly[i][0], yi = poly[i][1];
            const xj = poly[j][0], yj = poly[j][1];
            if ((yi <= y && yj > y) || (yj <= y && yi > y)) {
                const t = (y - yi) / (yj - yi);
                const ix = xi + t * (xj - xi);
                if (ix < minX) minX = ix;
                if (ix > maxX) maxX = ix;
            } else if (Math.abs(yi - y) < 0.001) {
                if (xi < minX) minX = xi;
                if (xi > maxX) maxX = xi;
            }
        }
        return (minX <= maxX && Number.isFinite(minX)) ? [minX, maxX] : null;
    }

    // Exact analytic polygon x-extent across horizontal strip [y0, y1] (captures sharp star tips and crossing edges)
    function getPolygonSpanInBand(poly, y0, y1) {
        let minX = Infinity;
        let maxX = -Infinity;
        const n = poly.length;

        for (let i = 0, j = n - 1; i < n; j = i++) {
            const x1 = poly[j][0], y1v = poly[j][1];
            const x2 = poly[i][0], y2v = poly[i][1];
            const eMinY = Math.min(y1v, y2v);
            const eMaxY = Math.max(y1v, y2v);
            if (eMaxY < y0 || eMinY > y1) continue;

            const dy = y2v - y1v;
            if (Math.abs(dy) < 1e-6) {
                if (x1 < minX) minX = x1;
                if (x1 > maxX) maxX = x1;
                if (x2 < minX) minX = x2;
                if (x2 > maxX) maxX = x2;
            } else {
                const tA = (y0 - y1v) / dy;
                const tB = (y1 - y1v) / dy;
                const tMin = Math.max(0, Math.min(tA, tB));
                const tMax = Math.min(1, Math.max(tA, tB));
                if (tMin <= tMax + 1e-6) {
                    const cx0 = x1 + tMin * (x2 - x1);
                    const cx1 = x1 + tMax * (x2 - x1);
                    if (cx0 < minX) minX = cx0;
                    if (cx0 > maxX) maxX = cx0;
                    if (cx1 < minX) minX = cx1;
                    if (cx1 > maxX) maxX = cx1;
                }
            }
        }

        const midSpan = intersectPolygonHorizontal(poly, (y0 + y1) * 0.5);
        if (midSpan) {
            if (midSpan[0] < minX) minX = midSpan[0];
            if (midSpan[1] > maxX) maxX = midSpan[1];
        }

        return (minX <= maxX && Number.isFinite(minX)) ? [minX, maxX] : null;
    }

    function buildContourBandsForObstacle(obs) {
        const cfg = obs.cfg;
        const mT = cfg.marginTop;
        const mR = cfg.marginRight;
        const mB = cfg.marginBottom;
        const mL = cfg.marginLeft;

        if (cfg.mode === 'square' || cfg.mode === 'top-bottom') {
            return [{
                y0: obs.aabb.minY - mT,
                y1: obs.aabb.maxY + mB,
                leftX: obs.aabb.minX - mL,
                rightX: obs.aabb.maxX + mR
            }];
        }

        const poly = getObstaclePagePolygon(obs.el, obs.box, cfg);
        let pMinY = Infinity, pMaxY = -Infinity, pMinX = Infinity, pMaxX = -Infinity;
        for (let i = 0; i < poly.length; i++) {
            if (poly[i][1] < pMinY) pMinY = poly[i][1];
            if (poly[i][1] > pMaxY) pMaxY = poly[i][1];
            if (poly[i][0] < pMinX) pMinX = poly[i][0];
            if (poly[i][0] > pMaxX) pMaxX = poly[i][0];
        }
        if (!Number.isFinite(pMinY) || pMaxY <= pMinY || pMaxX <= pMinX) {
            return [{
                y0: obs.aabb.minY - mT,
                y1: obs.aabb.maxY + mB,
                leftX: obs.aabb.minX - mL,
                rightX: obs.aabb.maxX + mR
            }];
        }

        const startY = Math.floor(pMinY - mT);
        const endY = Math.ceil(pMaxY + mB);
        const bands = [];

        for (let y = startY; y < endY; y += SLICE_HEIGHT) {
            const y0 = y;
            const y1 = Math.min(endY, y + SLICE_HEIGHT);
            // Sample strictly inside the polygon strip (cap top/bottom margin strips to polygon crown/base)
            let sy0, sy1;
            if (y1 <= pMinY) {
                sy0 = pMinY;
                sy1 = Math.min(pMaxY, pMinY + 2);
            } else if (y0 >= pMaxY) {
                sy0 = Math.max(pMinY, pMaxY - 2);
                sy1 = pMaxY;
            } else {
                sy0 = Math.max(pMinY, y0);
                sy1 = Math.min(pMaxY, y1);
            }
            let span = getPolygonSpanInBand(poly, sy0, sy1);
            if (!span) {
                const clampedY = Math.max(pMinY, Math.min(pMaxY, (y0 + y1) * 0.5));
                span = intersectPolygonHorizontal(poly, clampedY) || [pMinX, pMaxX];
            }
            bands.push({
                y0,
                y1,
                leftX: span[0] - mL,
                rightX: span[1] + mR
            });
        }
        return bands;
    }

    // -------------------------------------------------------------------------
    // Unified Single-Timeline Multi-Obstacle Spacer Builder (Zero shape-outside!)
    // Emits lockstep chronological bands with clear:both so multiple obstacles
    // (including Top and Bottom + Left/Right Tight/Through shapes) never shift
    // each other down due to CSS2.1 Rule 3/Rule 5 float ordering.
    // -------------------------------------------------------------------------

    function buildUnifiedSpacerSpecs(leftSegments, rightSegments, fullSegments, maxH, colWidth) {
        const maxHInt = Math.max(0, Math.floor(Number(maxH) || 0));
        if (maxHInt < 1) return [];

        const ysSet = new Set();
        const addSegYs = (arr) => {
            for (let i = 0; i < arr.length; i++) {
                const s = arr[i];
                const y0 = Math.max(0, Math.min(maxHInt, Math.round(s.y0)));
                const y1 = Math.max(0, Math.min(maxHInt, Math.round(s.y1)));
                if (y1 > y0) {
                    ysSet.add(y0);
                    ysSet.add(y1);
                }
            }
        };
        addSegYs(leftSegments);
        addSegYs(rightSegments);
        addSegYs(fullSegments);
        if (ysSet.size < 2) return [];

        const ys = Array.from(ysSet).sort((a, b) => a - b);
        const rawBands = [];

        for (let i = 0; i + 1 < ys.length; i++) {
            const y0 = ys[i];
            const y1 = ys[i + 1];
            if (y1 <= y0) continue;
            const mid = (y0 + y1) * 0.5;

            let isFull = false;
            for (let k = 0; k < fullSegments.length; k++) {
                if (fullSegments[k].y0 <= mid && fullSegments[k].y1 >= mid) {
                    isFull = true;
                    break;
                }
            }

            let lW = 0;
            let rW = 0;
            if (!isFull) {
                for (let k = 0; k < leftSegments.length; k++) {
                    const seg = leftSegments[k];
                    if (seg.y0 <= mid && seg.y1 >= mid && seg.w > lW) lW = seg.w;
                }
                for (let k = 0; k < rightSegments.length; k++) {
                    const seg = rightSegments[k];
                    if (seg.y0 <= mid && seg.y1 >= mid && seg.w > rW) rW = seg.w;
                }
                if (lW + rW >= colWidth - 18) {
                    isFull = true;
                }
            }

            if (isFull || lW > 0 || rW > 0) {
                rawBands.push({
                    y0,
                    y1,
                    fullWidth: isFull,
                    leftW: isFull ? Math.round(colWidth) : Math.round(lW),
                    rightW: isFull ? 0 : Math.round(rW)
                });
            }
        }
        if (rawBands.length === 0) return [];

        // Merge adjacent bands whose active widths differ by <= MERGE_TOLERANCE_PX
        const merged = [];
        for (let i = 0; i < rawBands.length; i++) {
            const cur = rawBands[i];
            const prev = merged.length > 0 ? merged[merged.length - 1] : null;
            if (
                prev &&
                prev.y1 === cur.y0 &&
                prev.fullWidth === cur.fullWidth &&
                Math.abs(prev.leftW - cur.leftW) <= MERGE_TOLERANCE_PX &&
                Math.abs(prev.rightW - cur.rightW) <= MERGE_TOLERANCE_PX
            ) {
                prev.y1 = cur.y1;
                prev.leftW = Math.max(prev.leftW, cur.leftW);
                prev.rightW = Math.max(prev.rightW, cur.rightW);
            } else {
                merged.push({
                    y0: cur.y0,
                    y1: cur.y1,
                    fullWidth: cur.fullWidth,
                    leftW: cur.leftW,
                    rightW: cur.rightW
                });
            }
        }

        // Emit one unified top-to-bottom sequence using exact relative gaps from cursorY,
        // strictly capping cumulative vertical float height to maxHInt so stacked spacers
        // can never push scrollHeight past clientHeight on their own.
        const specs = [];
        let cursorY = 0;
        let emittedH = 0;
        for (let i = 0; i < merged.length; i++) {
            if (emittedH >= maxHInt) break;
            const b = merged[i];
            if (b.y0 > cursorY + 1) {
                const remBeforeGap = maxHInt - emittedH;
                const gapH = Math.min(Math.round(b.y0 - cursorY), remBeforeGap);
                if (gapH > 0) {
                    specs.push({
                        side: 'left',
                        clear: specs.length === 0 ? 'none' : 'both',
                        wCss: '0px',
                        h: gapH
                    });
                    emittedH += gapH;
                }
                cursorY = b.y0;
                if (emittedH >= maxHInt) break;
            }
            const rem = maxHInt - emittedH;
            if (rem <= 0) break;
            const h = Math.min(Math.max(1, Math.round(b.y1 - b.y0)), rem);
            if (h <= 0) break;
            const clearMode = specs.length === 0 ? 'none' : 'both';
            if (b.fullWidth) {
                specs.push({ side: 'left', clear: clearMode, wCss: '100%', h });
            } else if (b.leftW > 0 && b.rightW > 0) {
                specs.push({ side: 'left', clear: clearMode, wCss: `${b.leftW}px`, h });
                specs.push({ side: 'right', clear: 'right', wCss: `${b.rightW}px`, h });
            } else if (b.leftW > 0) {
                specs.push({ side: 'left', clear: clearMode, wCss: `${b.leftW}px`, h });
            } else if (b.rightW > 0) {
                specs.push({ side: 'right', clear: clearMode, wCss: `${b.rightW}px`, h });
            }
            emittedH += h;
            cursorY = b.y1;
        }
        return specs;
    }

    function isInsideWrapSpacer(node, root) {
        let cur = node;
        while (cur && cur !== root) {
            if (cur.nodeType === 1 && ((cur.classList && cur.classList.contains('op-wrap-spacer')) || cur.hasAttribute('data-op-wrap-spacer'))) {
                return true;
            }
            cur = cur.parentNode;
        }
        return false;
    }

    function collectEditableTextNodes(editable) {
        const list = [];
        if (!editable) return list;
        const walker = document.createTreeWalker(editable, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                if (!node || !node.nodeValue || node.nodeValue.length === 0) return NodeFilter.FILTER_REJECT;
                if (isInsideWrapSpacer(node.parentNode, editable)) return NodeFilter.FILTER_REJECT;
                return NodeFilter.FILTER_ACCEPT;
            }
        });
        let cur;
        while ((cur = walker.nextNode())) {
            list.push(cur);
        }
        return list;
    }

    // Plain-text character-offset selection capture (invariant across splitText / normalize / mid-gap insertion)
    function captureEditableSelection(editable) {
        if (!editable || !window.getSelection) return null;
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) return null;
        const anchorNode = sel.anchorNode;
        const focusNode = sel.focusNode || anchorNode;
        if (!anchorNode || !editable.contains(anchorNode)) return null;

        const pointToCharOffset = (node, offset) => {
            try {
                const r = document.createRange();
                r.setStart(editable, 0);
                r.setEnd(node, offset);
                const textNodes = collectEditableTextNodes(editable);
                let total = 0;
                for (let i = 0; i < textNodes.length; i++) {
                    const tn = textNodes[i];
                    if (tn === node) {
                        return total + Math.max(0, Math.min(offset, tn.nodeValue.length));
                    }
                    const cmp = r.comparePoint(tn, 0);
                    if (cmp > 0) break;
                    const cmpEnd = r.comparePoint(tn, tn.nodeValue.length);
                    if (cmpEnd <= 0) {
                        total += tn.nodeValue.length;
                    } else {
                        // Target sits inside this text node
                        return total + Math.max(0, Math.min(offset, tn.nodeValue.length));
                    }
                }
                return total;
            } catch (_) {
                return null;
            }
        };

        const aOff = pointToCharOffset(anchorNode, sel.anchorOffset);
        const fOff = pointToCharOffset(focusNode, sel.focusOffset);
        if (aOff === null || fOff === null) return null;
        return { anchorChar: aOff, focusChar: fOff };
    }

    function restoreEditableSelection(editable, saved) {
        if (!saved || !editable || !window.getSelection) return;
        const textNodes = collectEditableTextNodes(editable);

        const charOffsetToPoint = (targetOff) => {
            let acc = 0;
            for (let i = 0; i < textNodes.length; i++) {
                const tn = textNodes[i];
                const len = tn.nodeValue.length;
                if (targetOff <= acc + len) {
                    return { node: tn, offset: Math.max(0, targetOff - acc) };
                }
                acc += len;
            }
            if (textNodes.length > 0) {
                const last = textNodes[textNodes.length - 1];
                return { node: last, offset: last.nodeValue.length };
            }
            return { node: editable, offset: editable.childNodes.length };
        };

        try {
            const a = charOffsetToPoint(saved.anchorChar);
            const f = charOffsetToPoint(saved.focusChar);
            const sel = window.getSelection();
            if (typeof sel.setBaseAndExtent === 'function') {
                sel.setBaseAndExtent(a.node, a.offset, f.node, f.offset);
            } else {
                const r = document.createRange();
                r.setStart(a.node, a.offset);
                r.setEnd(f.node, f.offset);
                sel.removeAllRanges();
                sel.addRange(r);
            }
        } catch (_) {}
    }

    function fastTextHash(str) {
        let h = 2166136261;
        const s = str || '';
        const len = s.length;
        for (let i = 0; i < len; i++) {
            h ^= s.charCodeAt(i);
            h = Math.imul(h, 16777619);
        }
        return `${len}:${(h >>> 0).toString(36)}`;
    }

    function getObstacleLocalSpanAtY(obs, localY, contentLeft, contentTop) {
        const bands = obs.bands || [];
        if (bands.length === 0) return null;
        const pageY = contentTop + localY;
        let minL = Infinity;
        let maxR = -Infinity;
        for (let i = 0; i < bands.length; i++) {
            const b = bands[i];
            if (b.y0 <= pageY + 3 && b.y1 >= pageY - 3) {
                if (b.leftX < minL) minL = b.leftX;
                if (b.rightX > maxR) maxR = b.rightX;
            }
        }
        if (!Number.isFinite(minL) || maxR <= minL) return null;
        return [minL - contentLeft, maxR - contentLeft];
    }

    // Line-by-line inline gap pass for interior obstacles ("Both sides" wrapping)
    function applyMidGapObstaclesToEditable(editable, midObstacles, contentLeft, contentTop, padLeft, padTop) {
        if (!editable || !midObstacles || midObstacles.length === 0) return 0;

        const editableRect = editable.getBoundingClientRect();
        if (!editableRect || editableRect.width <= 0 || editableRect.height <= 0) return 0;

        const zoom = (editable.offsetWidth > 0)
            ? (editableRect.width / editable.offsetWidth)
            : ((typeof state !== 'undefined' && state && state.zoom) ? state.zoom : 1);
        const safeZoom = (Number.isFinite(zoom) && zoom > 0.05) ? zoom : 1;

        const cs = window.getComputedStyle ? window.getComputedStyle(editable) : null;
        const borderLeft = cs ? (parseFloat(cs.borderLeftWidth) || 0) : 0;
        const borderTop = cs ? (parseFloat(cs.borderTopWidth) || 0) : 0;
        const originX = editableRect.left + (padLeft + borderLeft) * safeZoom;
        const originY = editableRect.top + (padTop + borderTop) * safeZoom;

        const toLocalX = (sx) => (sx - originX) / safeZoom;
        const toLocalY = (sy) => (sy - originY) / safeZoom;

        const range = document.createRange();
        const measureCharRect = (node, idx) => {
            if (!node || idx < 0 || idx >= node.nodeValue.length) return null;
            range.setStart(node, idx);
            range.setEnd(node, idx + 1);
            const r = range.getBoundingClientRect();
            if (!r || (r.width === 0 && r.height === 0)) return null;
            return {
                left: toLocalX(r.left),
                right: toLocalX(r.right),
                top: toLocalY(r.top),
                bottom: toLocalY(r.bottom)
            };
        };

        const MAX_LINES = 80;
        let totalInserted = 0;

        // Sort interior obstacles strictly top-to-bottom
        const sortedMid = midObstacles.slice().sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));

        for (let oIdx = 0; oIdx < sortedMid.length; oIdx++) {
            const obs = sortedMid[oIdx];
            const bands = obs.bands || [];
            if (bands.length === 0) continue;
            const obsLocalTop = bands[0].y0 - contentTop;
            const obsLocalBottom = bands[bands.length - 1].y1 - contentTop;
            if (obsLocalBottom <= 0) continue;

            let cursorLineBottom = -Infinity;
            let iterCount = 0;

            while (iterCount < MAX_LINES) {
                iterCount++;
                const textNodes = collectEditableTextNodes(editable);
                if (textNodes.length === 0) break;

                // 1. Find the next visual line overlapping [obsLocalTop, obsLocalBottom] at/below cursorLineBottom
                let targetLineTop = null;
                let targetLineBottom = null;
                let startNodeIdx = -1;
                let startCharIdx = -1;

                for (let nIdx = 0; nIdx < textNodes.length; nIdx++) {
                    const tn = textNodes[nIdx];
                    const len = tn.nodeValue.length;
                    range.selectNodeContents(tn);
                    const nRect = range.getBoundingClientRect();
                    if (!nRect || nRect.height === 0) continue;
                    const nTop = toLocalY(nRect.top);
                    const nBot = toLocalY(nRect.bottom);
                    if (nBot <= Math.max(obsLocalTop + 1, cursorLineBottom - 1)) continue;
                    if (nTop >= obsLocalBottom - 1) break;

                    // Binary search first char whose bottom > max(obsLocalTop + 1, cursorLineBottom - 1) and top >= cursorLineBottom - 2
                    let lo = 0;
                    let hi = len - 1;
                    let foundIdx = -1;
                    let foundRect = null;
                    const minTopGate = cursorLineBottom - 2;

                    while (lo <= hi) {
                        const mid = (lo + hi) >> 1;
                        const cr = measureCharRect(tn, mid);
                        if (!cr) {
                            // Linear nudge if whitespace collapsed at wrap boundary
                            let probe = mid + 1;
                            let probeRect = null;
                            while (probe <= hi && !probeRect) {
                                probeRect = measureCharRect(tn, probe);
                                if (!probeRect) probe++;
                            }
                            if (!probeRect) {
                                hi = mid - 1;
                                continue;
                            }
                            if (probeRect.bottom > obsLocalTop + 1 && probeRect.top >= minTopGate) {
                                foundIdx = probe;
                                foundRect = probeRect;
                                hi = mid - 1;
                            } else {
                                lo = probe + 1;
                            }
                            continue;
                        }
                        if (cr.bottom > obsLocalTop + 1 && cr.top >= minTopGate) {
                            foundIdx = mid;
                            foundRect = cr;
                            hi = mid - 1;
                        } else {
                            lo = mid + 1;
                        }
                    }

                    if (foundIdx !== -1 && foundRect && foundRect.top < obsLocalBottom - 1) {
                        targetLineTop = foundRect.top;
                        targetLineBottom = foundRect.bottom;
                        startNodeIdx = nIdx;
                        startCharIdx = foundIdx;
                        break;
                    }
                }

                if (startNodeIdx === -1 || targetLineTop === null) break;

                const lineH = Math.max(8, targetLineBottom - targetLineTop);
                const sameLineTol = Math.max(4, lineH * 0.45);
                const isOnTargetLine = (cr) => cr && Math.abs(cr.top - targetLineTop) <= sameLineTol;

                const lineMidY = (targetLineTop + targetLineBottom) * 0.5;
                const span = getObstacleLocalSpanAtY(obs, lineMidY, contentLeft, contentTop);
                if (!span || span[1] <= span[0] + 2) {
                    cursorLineBottom = targetLineBottom;
                    continue;
                }
                const obsLeft = span[0];
                const obsRight = span[1];

                // 2. Collect all text-node segments that sit on this exact visual line
                const lineSegs = [];
                let lineStartX = Infinity;
                let lineEndX = -Infinity;

                for (let nIdx = startNodeIdx; nIdx < textNodes.length; nIdx++) {
                    const tn = textNodes[nIdx];
                    const len = tn.nodeValue.length;
                    const segStart = (nIdx === startNodeIdx) ? startCharIdx : 0;

                    // Verify first visible char of this node is still on targetLineTop
                    let firstVis = segStart;
                    let firstRect = null;
                    while (firstVis < len && !firstRect) {
                        firstRect = measureCharRect(tn, firstVis);
                        if (!firstRect) firstVis++;
                    }
                    if (!firstRect || !isOnTargetLine(firstRect)) {
                        if (nIdx > startNodeIdx) break;
                        continue;
                    }

                    // Binary search last character in tn that stays on targetLineTop
                    let lo = firstVis;
                    let hi = len - 1;
                    let segEnd = firstVis;
                    let endRect = firstRect;
                    while (lo <= hi) {
                        const mid = (lo + hi) >> 1;
                        const cr = measureCharRect(tn, mid);
                        if (!cr) {
                            let probe = mid - 1;
                            let probeRect = null;
                            while (probe >= lo && !probeRect) {
                                probeRect = measureCharRect(tn, probe);
                                if (!probeRect) probe--;
                            }
                            if (probeRect && isOnTargetLine(probeRect)) {
                                segEnd = probe;
                                endRect = probeRect;
                                lo = mid + 1;
                            } else {
                                hi = mid - 1;
                            }
                            continue;
                        }
                        if (isOnTargetLine(cr)) {
                            segEnd = mid;
                            endRect = cr;
                            lo = mid + 1;
                        } else {
                            hi = mid - 1;
                        }
                    }

                    if (firstRect.left < lineStartX) lineStartX = firstRect.left;
                    if (endRect.right > lineEndX) lineEndX = endRect.right;
                    lineSegs.push({ node: tn, start: firstVis, end: segEnd, startRect: firstRect, endRect });
                    if (segEnd < len - 1) break;
                }

                if (lineSegs.length === 0 || lineEndX <= obsLeft + 1 || lineStartX >= obsRight - 1) {
                    cursorLineBottom = targetLineBottom;
                    continue;
                }

                // 3. Locate the exact segment & word boundary where right edge <= obsLeft
                let splitSeg = null;
                let splitOffset = -1;
                let breakX = lineStartX;

                // Find the segment that crosses obsLeft
                let crossingSegIdx = -1;
                for (let s = 0; s < lineSegs.length; s++) {
                    if (lineSegs[s].endRect.right > obsLeft + 1) {
                        crossingSegIdx = s;
                        break;
                    }
                }

                if (crossingSegIdx !== -1) {
                    const seg = lineSegs[crossingSegIdx];
                    const tn = seg.node;
                    const txt = tn.nodeValue;

                    if (seg.startRect.right > obsLeft) {
                        // Crossing happens at the very first char of this segment
                        if (crossingSegIdx === 0) {
                            // First word on the line already crosses obsLeft -> jump whole word to obsRight
                            splitSeg = seg;
                            splitOffset = seg.start;
                            breakX = seg.startRect.left;
                        } else {
                            // Split at end of previous segment
                            const prevSeg = lineSegs[crossingSegIdx - 1];
                            splitSeg = prevSeg;
                            splitOffset = prevSeg.end + 1;
                            breakX = prevSeg.endRect.right;
                        }
                    } else {
                        // Binary search last character in [seg.start .. seg.end] with cr.right <= obsLeft
                        let lo = seg.start;
                        let hi = seg.end;
                        let lastFit = seg.start;
                        let lastFitRect = seg.startRect;
                        while (lo <= hi) {
                            const mid = (lo + hi) >> 1;
                            const cr = measureCharRect(tn, mid);
                            if (!cr) {
                                hi = mid - 1;
                                continue;
                            }
                            if (cr.right <= obsLeft) {
                                lastFit = mid;
                                lastFitRect = cr;
                                lo = mid + 1;
                            } else {
                                hi = mid - 1;
                            }
                        }

                        // Walk back to a clean whitespace word boundary (split AFTER whitespace to preserve 100% of text)
                        let wordSplit = -1;
                        if (lastFit + 1 < txt.length && /\s/.test(txt[lastFit + 1])) {
                            wordSplit = lastFit + 2;
                        } else if (/\s/.test(txt[lastFit])) {
                            wordSplit = lastFit + 1;
                        } else {
                            for (let k = lastFit; k > seg.start; k--) {
                                if (/\s/.test(txt[k])) {
                                    wordSplit = k + 1;
                                    break;
                                }
                            }
                        }

                        if (wordSplit !== -1 && wordSplit > seg.start && wordSplit <= txt.length) {
                            splitSeg = seg;
                            splitOffset = wordSplit;
                            const prevCharRect = measureCharRect(tn, wordSplit - 1) || lastFitRect;
                            breakX = prevCharRect ? prevCharRect.right : lastFitRect.right;
                        } else if (crossingSegIdx === 0) {
                            // Single long word starts before obsLeft and has no earlier space -> push whole word past obstacle
                            splitSeg = seg;
                            splitOffset = seg.start;
                            breakX = seg.startRect.left;
                        } else {
                            const prevSeg = lineSegs[crossingSegIdx - 1];
                            splitSeg = prevSeg;
                            splitOffset = prevSeg.end + 1;
                            breakX = prevSeg.endRect.right;
                        }
                    }
                }

                if (!splitSeg || splitOffset < 0) {
                    cursorLineBottom = targetLineBottom;
                    continue;
                }

                const gapW = Math.max(4, Math.ceil(obsRight - breakX));
                const spacer = document.createElement('span');
                spacer.className = 'op-wrap-spacer op-wrap-mid-gap';
                spacer.setAttribute('contenteditable', 'false');
                spacer.setAttribute('aria-hidden', 'true');
                spacer.setAttribute('data-op-wrap-spacer', `mid-${oIdx}-${iterCount}`);
                spacer.style.cssText =
                    `display:inline-block;width:${gapW}px;height:1px;vertical-align:baseline;` +
                    'pointer-events:none;user-select:none;background:transparent;border:0;margin:0;padding:0;box-sizing:border-box;';

                const targetNode = splitSeg.node;
                const parent = targetNode.parentNode;
                if (!parent) {
                    cursorLineBottom = targetLineBottom;
                    continue;
                }

                if (splitOffset <= 0) {
                    parent.insertBefore(spacer, targetNode);
                } else if (splitOffset >= targetNode.nodeValue.length) {
                    parent.insertBefore(spacer, targetNode.nextSibling);
                } else {
                    const rightText = targetNode.splitText(splitOffset);
                    parent.insertBefore(spacer, rightText);
                }

                totalInserted++;
                cursorLineBottom = targetLineBottom;
            }
        }

        return totalInserted;
    }

    function ensureBlockFlowCompatForFlexEditable(editable) {
        if (!editable || !window.getComputedStyle) return;
        const cs = window.getComputedStyle(editable);
        if (!cs || (cs.display !== 'flex' && cs.display !== 'inline-flex')) return;
        const ownerBox = editable.closest ? editable.closest('.pub-element') : null;
        if (ownerBox && isLinkedTextElement(ownerBox)) {
            editable.style.display = 'block';
            editable.style.flexDirection = '';
            editable.style.justifyContent = '';
            return;
        }
        const parent = editable.parentElement;
        if (parent && parent.classList && parent.classList.contains('element-content')) {
            const jc = (cs.justifyContent || '').toLowerCase();
            parent.style.display = 'table';
            parent.style.tableLayout = 'fixed';
            parent.style.width = '100%';
            parent.style.height = '100%';
            editable.style.display = 'table-cell';
            if (jc.includes('center')) editable.style.verticalAlign = 'middle';
            else if (jc.includes('end')) editable.style.verticalAlign = 'bottom';
            else editable.style.verticalAlign = 'top';
            editable.style.flexDirection = '';
            editable.style.justifyContent = '';
        } else {
            editable.style.display = 'block';
        }
    }

    function applySpacerSpecsToEditable(editable, specs, midContext) {
        const safeSpecs = Array.isArray(specs) ? specs : [];
        const hasMid = Boolean(midContext && midContext.obstacles && midContext.obstacles.length > 0);
        if (safeSpecs.length > 0 || hasMid) {
            ensureBlockFlowCompatForFlexEditable(editable);
        }

        const floatSig = safeSpecs.map(sp => `${sp.side}:${sp.clear}:${sp.wCss}:${sp.h}`).join('|');
        const midSig = hasMid
            ? (
                'MID:' +
                midContext.obstacles.map(o => {
                    const bs = o.bands || [];
                    return bs.map(b => `${Math.round(b.y0 - midContext.contentTop)}:${Math.round(b.y1 - midContext.contentTop)}:${Math.round(b.leftX - midContext.contentLeft)}:${Math.round(b.rightX - midContext.contentLeft)}`).join(',');
                }).join(';') +
                ':T=' + fastTextHash(editable.textContent || '') +
                ':W=' + Math.round(midContext.colWidth)
            )
            : '';
        const newSig = midSig ? `${floatSig}||${midSig}` : floatSig;

        const existingSpacers = Array.from(editable.querySelectorAll(SPACER_SELECTOR));
        const existingSig = editable.getAttribute('data-op-wrap-sig') || '';

        if (newSig === existingSig && (hasMid ? existingSpacers.length >= safeSpecs.length : existingSpacers.length === safeSpecs.length)) {
            return false;
        }

        const savedSel = captureEditableSelection(editable);

        existingSpacers.forEach(sp => {
            const p = sp.parentNode;
            sp.remove();
            if (p && p.normalize) p.normalize();
        });
        if (editable.normalize) editable.normalize();

        if (safeSpecs.length === 0 && !hasMid) {
            editable.removeAttribute('data-op-wrap-sig');
            if (savedSel) restoreEditableSelection(editable, savedSel);
            return existingSpacers.length > 0;
        }

        if (safeSpecs.length > 0) {
            const frag = document.createDocumentFragment();
            for (let i = 0; i < safeSpecs.length; i++) {
                const sp = safeSpecs[i];
                const el = document.createElement('span');
                el.className = 'op-wrap-spacer';
                el.setAttribute('contenteditable', 'false');
                el.setAttribute('aria-hidden', 'true');
                el.setAttribute('data-op-wrap-spacer', String(i + 1));
                el.style.cssText =
                    `display:block;float:${sp.side};clear:${sp.clear};width:${sp.wCss};height:${sp.h}px;` +
                    'pointer-events:none;user-select:none;background:transparent;border:0;margin:0;padding:0;box-sizing:border-box;';
                frag.appendChild(el);
            }
            editable.insertBefore(frag, editable.firstChild);
        }

        if (hasMid) {
            applyMidGapObstaclesToEditable(
                editable,
                midContext.obstacles,
                midContext.contentLeft,
                midContext.contentTop,
                midContext.padLeft,
                midContext.padTop
            );
        }

        editable.setAttribute('data-op-wrap-sig', newSig);

        if (savedSel) restoreEditableSelection(editable, savedSel);
        return true;
    }

    // -------------------------------------------------------------------------
    // Core Page Text Wrap Engine
    // -------------------------------------------------------------------------

    function isLinkedTextElement(el) {
        return Boolean(
            el && (
                el.getAttribute('data-odg-linked-chain') === 'true' ||
                el.getAttribute('data-next-box') ||
                el.getAttribute('data-prev-box')
            )
        );
    }

    function getElementZIndex(el) {
        if (!el) return 0;
        const inlineZ = (el.style && el.style.zIndex !== '' && el.style.zIndex != null) ? parseFloat(el.style.zIndex) : NaN;
        if (!isNaN(inlineZ)) return inlineZ;
        const cs = window.getComputedStyle ? window.getComputedStyle(el) : null;
        const compZ = cs && cs.zIndex && cs.zIndex !== 'auto' ? parseFloat(cs.zIndex) : NaN;
        return !isNaN(compZ) ? compZ : 0;
    }

    function isWhitePaperPaint(val) {
        const s = String(val || '').trim().toLowerCase().replace(/\s+/g, '');
        return s === '#fff' || s === '#ffffff' || s === 'white' || s === 'rgb(255,255,255)';
    }

    function isOpaqueForegroundElement(el) {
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
                if (validAttr || validStyle) return true;
            }
        }
        return false;
    }

    function hasActiveWrapWork(root) {
        if (!root || !root.querySelector) return false;
        if (root.querySelector(SPACER_SELECTOR)) return true;
        if (root.querySelector('.pub-element[data-wrap-mode]:not([data-wrap-mode="none"])')) return true;
        if (root.querySelector('.pub-element[data-wrap-around="true"]')) return true;
        if (root.querySelector('.pub-element[data-odg-linked-chain="true"], .pub-element[data-next-box], .pub-element[data-prev-box]')) return true;
        return false;
    }

    function refreshPageTextWrap(containerEl) {
        const root = containerEl || document.getElementById('paper');
        if (!root || !root.querySelectorAll) return;
        if (isRefreshing) return;
        isRefreshing = true;

        try {
            // Preserve legacy ODG spellcheck normalization if available
            if (root.querySelectorAll) {
                root.querySelectorAll('.pub-element[data-odg-textbox="true"] [contenteditable="true"]').forEach(ed => {
                    if (ed.getAttribute('spellcheck') === 'false') {
                        ed.setAttribute('spellcheck', 'true');
                    }
                });
            }

            const textEls = Array.from(root.querySelectorAll('.pub-element[data-type="box"], .pub-element[data-type="text"]'));
            if (textEls.length === 0) {
                stripWrapSpacers(root);
                return;
            }

            const pageW = parseFloat(root.style.width) || root.clientWidth || 794;
            const pageH = parseFloat(root.style.height) || root.clientHeight || 1123;
            const isPairedSpread = (typeof window.isPaperPairedSpread === 'function')
                ? Boolean(window.isPaperPairedSpread(root))
                : Boolean(root.dataset && root.dataset.spreadSplitX);
            const spreadSplitX = isPairedSpread ? (parseFloat(root.dataset.spreadSplitX) || (pageW / 2)) : 0;
            const singlePageW = isPairedSpread ? spreadSplitX : pageW;
            const singlePageArea = singlePageW * pageH;

            // Collect explicit and legacy-marked obstacles
            const candidateEls = Array.from(root.querySelectorAll(
                '.pub-element[data-wrap-mode]:not([data-wrap-mode="none"]), .pub-element[data-wrap-around="true"]'
            ));

            const primaryObstacles = [];
            const primaryElSet = new Set();

            candidateEls.forEach((el, idx) => {
                if (!el || primaryElSet.has(el)) return;
                if (el.classList && (el.classList.contains('master-page-element') || el.classList.contains('spread-fold-line'))) return;
                if (el.getAttribute('data-is-theme') === 'true' || el.getAttribute('data-is-border') === 'true') return;
                if (el.dataset && el.dataset.isBackdrop === 'true') return;
                if (el.style && el.style.width === '100%' && el.style.height === '100%') return;

                const cfg = getWrapConfig(el);
                if (cfg.mode === 'none') return;

                const box = getElementBox(el, pageW, pageH);
                if (box.w <= 4 || box.h <= 4) return;
                // Keep backdrop protection scoped to single-page width in Spreads Mode
                if (!cfg.isExplicitMode) {
                    if (box.w >= singlePageW * 0.85 && box.h >= pageH * 0.85) return;
                    if ((box.w * box.h) >= 0.60 * singlePageArea) return;
                } else {
                    if (box.w >= singlePageW * 0.96 && box.h >= pageH * 0.96) return;
                }

                const aabb = getRotatedAABB(box);
                // Expand AABB if custom data-wrap-points extend past the element bounding box
                if (cfg.points && cfg.points.length >= 3 && (cfg.mode === 'tight' || cfg.mode === 'through')) {
                    for (let p = 0; p < cfg.points.length; p++) {
                        const pagePt = localNormToPage(cfg.points[p][0], cfg.points[p][1], box);
                        if (pagePt[0] < aabb.minX) aabb.minX = pagePt[0];
                        if (pagePt[1] < aabb.minY) aabb.minY = pagePt[1];
                        if (pagePt[0] > aabb.maxX) aabb.maxX = pagePt[0];
                        if (pagePt[1] > aabb.maxY) aabb.maxY = pagePt[1];
                    }
                }
                const obs = {
                    el,
                    idx,
                    cfg,
                    box,
                    aabb,
                    x: aabb.minX,
                    y: aabb.minY,
                    w: aabb.maxX - aabb.minX,
                    h: aabb.maxY - aabb.minY,
                    zIndex: getElementZIndex(el),
                    isLegacyImplicit: !cfg.isExplicitMode,
                    isLinkedForegroundAuto: false,
                    bands: null
                };
                obs.bands = buildContourBandsForObstacle(obs);
                primaryObstacles.push(obs);
                primaryElSet.add(el);
            });

            primaryObstacles.sort((a, b) => (a.y !== b.y ? a.y - b.y : a.x - b.x));

            // Linked text-box legacy foreground & caption heuristics (for imported .pub documents)
            const hasLinkedTextEls = textEls.some(isLinkedTextElement);
            const isAdjacentWrappedImgCaption = (cand) => {
                if (!cand || !cand.el || primaryObstacles.length === 0) return false;
                const elType = cand.el.getAttribute ? cand.el.getAttribute('data-type') : '';
                if (elType !== 'box' && elType !== 'text') return false;
                if (cand.h > Math.max(96, pageH * 0.14) || cand.w > singlePageW * 0.65) return false;
                const txtLen = cand.el.textContent ? cand.el.textContent.trim().length : 0;
                if (txtLen === 0 || txtLen > 260) return false;
                return primaryObstacles.some(img => {
                    const gapX = Math.max(0, img.x - (cand.x + cand.w), cand.x - (img.x + img.w));
                    const gapY = Math.max(0, img.y - (cand.y + cand.h), cand.y - (img.y + img.h));
                    const hOverlap = Math.min(img.x + img.w, cand.x + cand.w) - Math.max(img.x, cand.x);
                    const vOverlap = Math.min(img.y + img.h, cand.y + cand.h) - Math.max(img.y, cand.y);
                    return (gapY <= 12 && hOverlap > 4) || (gapX <= 12 && vOverlap > 4);
                });
            };

            const linkedForegroundObstacles = hasLinkedTextEls
                ? Array.from(root.querySelectorAll('.pub-element'))
                    .filter(el => {
                        if (!el || primaryElSet.has(el) || isLinkedTextElement(el)) return false;
                        if (el.dataset && (el.dataset.isBackdrop === 'true' || el.dataset.wrapAround === 'false')) return false;
                        if (normalizeMode(el.getAttribute('data-wrap-mode')) === 'none') return false;
                        if (el.getAttribute('data-is-theme') === 'true' || el.getAttribute('data-is-border') === 'true') return false;
                        if (el.classList && (el.classList.contains('master-page-element') || el.classList.contains('spread-fold-line'))) return false;
                        if (el.style && el.style.width === '100%' && el.style.height === '100%') return false;
                        return true;
                    })
                    .map((el, idx) => {
                        const box = getElementBox(el, pageW, pageH);
                        const aabb = getRotatedAABB(box);
                        const cfg = {
                            mode: 'square',
                            side: 'auto',
                            marginTop: DEFAULT_MARGIN,
                            marginRight: DEFAULT_MARGIN,
                            marginBottom: DEFAULT_MARGIN,
                            marginLeft: DEFAULT_MARGIN,
                            points: null,
                            isExplicitMode: false
                        };
                        const obs = {
                            el,
                            idx: primaryObstacles.length + idx,
                            cfg,
                            box,
                            aabb,
                            x: aabb.minX,
                            y: aabb.minY,
                            w: aabb.maxX - aabb.minX,
                            h: aabb.maxY - aabb.minY,
                            zIndex: getElementZIndex(el),
                            isLegacyImplicit: true,
                            isLinkedForegroundAuto: true,
                            bands: null
                        };
                        obs.bands = buildContourBandsForObstacle(obs);
                        return obs;
                    })
                    .filter(item => {
                        if (item.w <= 4 || item.h <= 4) return false;
                        if (item.w >= singlePageW * 0.85 && item.h >= pageH * 0.85) return false;
                        if ((item.w * item.h) >= 0.85 * singlePageArea) return false;
                        return isOpaqueForegroundElement(item.el) || isAdjacentWrappedImgCaption(item);
                    })
                : [];

            // Process every target text box
            textEls.forEach(tbEl => {
                if (!tbEl) return;
                if (tbEl.classList && (tbEl.classList.contains('master-page-element') || tbEl.classList.contains('op-hf-box'))) return;
                if (tbEl.getAttribute('data-is-theme') === 'true') return;

                const editable = tbEl.querySelector('[contenteditable="true"], .text-content');
                if (!editable) return;

                // Multi-column text boxes: single-column float spacers would corrupt column flow, so strip and skip
                const colAttr = parseInt(tbEl.getAttribute('data-col-count'), 10) || 0;
                const colInline = parseInt(editable.style && editable.style.columnCount, 10) || 0;
                if (colAttr > 1 || colInline > 1) {
                    applySpacerSpecsToEditable(editable, []);
                    return;
                }

                const isLinkedBox = isLinkedTextElement(tbEl);
                const tbZ = getElementZIndex(tbEl);

                const tbX = parseFloat(tbEl.style.left) || tbEl.offsetLeft || 0;
                const tbY = parseFloat(tbEl.style.top) || tbEl.offsetTop || 0;
                const tbW = resolveDimPx(tbEl.style.width, tbEl.offsetWidth, pageW);
                const tbH = resolveDimPx(tbEl.style.height, tbEl.offsetHeight, pageH);
                if (tbW <= 10 || tbH <= 10) {
                    applySpacerSpecsToEditable(editable, []);
                    return;
                }

                const tbStyle = window.getComputedStyle ? window.getComputedStyle(editable) : null;
                const padLeft = tbStyle ? (parseFloat(tbStyle.paddingLeft) || 0) : 0;
                const padRight = tbStyle ? (parseFloat(tbStyle.paddingRight) || 0) : 0;
                const padTop = tbStyle ? (parseFloat(tbStyle.paddingTop) || 0) : 0;
                const padBottom = tbStyle ? (parseFloat(tbStyle.paddingBottom) || 0) : 0;
                const cBorderLeft = tbStyle ? (parseFloat(tbStyle.borderLeftWidth) || 0) : 0;
                const cBorderRight = tbStyle ? (parseFloat(tbStyle.borderRightWidth) || 0) : 0;
                const cBorderTop = tbStyle ? (parseFloat(tbStyle.borderTopWidth) || 0) : 0;
                const cBorderBottom = tbStyle ? (parseFloat(tbStyle.borderBottomWidth) || 0) : 0;

                const ec = tbEl.querySelector('.element-content');
                const ecDiffers = Boolean(ec && ec !== editable);
                const ecStyle = (ec && window.getComputedStyle) ? window.getComputedStyle(ec) : null;
                const ecPadLeft = (ecDiffers && ecStyle) ? (parseFloat(ecStyle.paddingLeft) || 0) : 0;
                const ecPadRight = (ecDiffers && ecStyle) ? (parseFloat(ecStyle.paddingRight) || 0) : 0;
                const ecPadTop = (ecDiffers && ecStyle) ? (parseFloat(ecStyle.paddingTop) || 0) : 0;
                const ecPadBottom = (ecDiffers && ecStyle) ? (parseFloat(ecStyle.paddingBottom) || 0) : 0;
                const ecBorderLeft = (ecDiffers && ecStyle) ? (parseFloat(ecStyle.borderLeftWidth) || 0) : 0;
                const ecBorderRight = (ecDiffers && ecStyle) ? (parseFloat(ecStyle.borderRightWidth) || 0) : 0;
                const ecBorderTop = (ecDiffers && ecStyle) ? (parseFloat(ecStyle.borderTopWidth) || 0) : 0;
                const ecBorderBottom = (ecDiffers && ecStyle) ? (parseFloat(ecStyle.borderBottomWidth) || 0) : 0;

                const contentLeft = tbX + ecBorderLeft + ecPadLeft + cBorderLeft + padLeft;
                const contentRight = tbX + tbW - ecBorderRight - ecPadRight - cBorderRight - padRight;
                const contentTop = tbY + ecBorderTop + ecPadTop + cBorderTop + padTop;
                const innerH = tbH - ecBorderTop - ecBorderBottom - ecPadTop - ecPadBottom - cBorderTop - cBorderBottom - padTop - padBottom;
                const colWidth = Math.max(20, contentRight - contentLeft);
                const usableH = Math.max(2, Math.floor(innerH));
                const spacerMaxH = isLinkedBox ? Math.max(2, usableH - 1) : usableH;
                const contentBottom = contentTop + usableH;

                const candidateObs = primaryObstacles.slice();
                if (isLinkedBox && linkedForegroundObstacles.length > 0) {
                    linkedForegroundObstacles.forEach(item => {
                        if (item.el !== tbEl && item.zIndex > tbZ) {
                            candidateObs.push(item);
                        }
                    });
                }

                // Filter to obstacles that actually intersect this text box (and respect Spreads Mode halves)
                const activeObs = candidateObs.filter(obs => {
                    if (obs.el === tbEl) return false;
                    // Spreads isolation: ignore opposite half unless obstacle physically spans the gutter
                    if (isPairedSpread && spreadSplitX > 0) {
                        const obsLeftHalf = obs.aabb.maxX <= spreadSplitX;
                        const obsRightHalf = obs.aabb.minX >= spreadSplitX;
                        const tbLeftHalf = (tbX + tbW) <= spreadSplitX;
                        const tbRightHalf = tbX >= spreadSplitX;
                        if ((obsLeftHalf && tbRightHalf) || (obsRightHalf && tbLeftHalf)) return false;
                    }
                    // Implicit .pub linked-foreground heuristics must physically overlap the text box
                    if (obs.isLinkedForegroundAuto) {
                        const rawOvX = Math.min(tbX + tbW, obs.aabb.maxX) - Math.max(tbX, obs.aabb.minX);
                        const rawOvY = Math.min(tbY + tbH, obs.aabb.maxY) - Math.max(tbY, obs.aabb.minY);
                        if (rawOvX < 12 || rawOvY < 8) return false;
                    }
                    const cfg = obs.cfg;
                    const oLeft = obs.aabb.minX - cfg.marginLeft;
                    const oRight = obs.aabb.maxX + cfg.marginRight;
                    const oTop = obs.aabb.minY - cfg.marginTop;
                    const oBottom = obs.aabb.maxY + cfg.marginBottom;

                    const ovX = Math.min(contentRight, oRight) - Math.max(contentLeft, oLeft);
                    const ovY = Math.min(contentBottom, oBottom) - Math.max(contentTop, oTop);
                    return ovX > 4 && ovY > 4;
                });

                if (activeObs.length === 0) {
                    applySpacerSpecsToEditable(editable, []);
                    return;
                }

                // Preserve < 25 char skip ONLY when all active obstacles are legacy implicit .pub obstacles
                const hasExplicitObstacle = activeObs.some(o => !o.isLegacyImplicit);
                if (!isLinkedBox && !hasExplicitObstacle) {
                    const plainTextLen = (editable.textContent || '').trim().length;
                    if (plainTextLen < 25) {
                        applySpacerSpecsToEditable(editable, []);
                        return;
                    }
                }

                const leftSegments = [];
                const rightSegments = [];
                const fullSegments = [];
                const bothSidesObstacles = [];
                const computedTextAlign = (tbStyle && tbStyle.textAlign ? tbStyle.textAlign : 'left').toLowerCase();
                // Linked text boxes detach/reflow text across frames via flowTextBoxes(), so keep them on float spacers
                const allowInlineBothSides = !isLinkedBox && (
                    computedTextAlign === 'left' ||
                    computedTextAlign === 'start' ||
                    computedTextAlign === 'justify' ||
                    computedTextAlign === ''
                );

                activeObs.forEach(obs => {
                    const cfg = obs.cfg;
                    const oLeftFull = obs.aabb.minX - cfg.marginLeft;
                    const oRightFull = obs.aabb.maxX + cfg.marginRight;
                    const ovLeft = Math.max(contentLeft, oLeftFull);
                    const ovRight = Math.min(contentRight, oRightFull);
                    const overlapW = ovRight - ovLeft;
                    if (overlapW <= 4) return;

                    // Check true "Both sides" activation for interior obstacles with >= 55px readable space on BOTH sides
                    const availLeft = Math.max(0, oLeftFull - contentLeft);
                    const availRight = Math.max(0, contentRight - oRightFull);
                    const isBothSidesEligible = (
                        (cfg.mode === 'square' || cfg.mode === 'tight' || cfg.mode === 'through') &&
                        (cfg.side === 'both' || cfg.side === 'auto') &&
                        availLeft >= 55 &&
                        availRight >= 55
                    );
                    if (isBothSidesEligible && allowInlineBothSides) {
                        bothSidesObstacles.push(obs);
                        return;
                    }

                    // Determine effective wrap side for single-side float pass
                    let chosenSide = 'left'; // 'left' float pushes text to right; 'right' float pushes text to left; 'full' blocks entire line
                    if (cfg.mode === 'top-bottom') {
                        chosenSide = 'full';
                    } else if (cfg.side === 'left') {
                        // Text wraps on LEFT -> float blocks the RIGHT portion of the text box
                        chosenSide = 'right';
                    } else if (cfg.side === 'right') {
                        // Text wraps on RIGHT -> float blocks the LEFT portion of the text box
                        chosenSide = 'left';
                    } else if (cfg.side === 'largest' || (isBothSidesEligible && !allowInlineBothSides)) {
                        chosenSide = (availLeft >= availRight) ? 'right' : 'left';
                    } else {
                        // 'auto' / 'both' near an edge (< 55px on one side)
                        if (overlapW >= colWidth * 0.82) {
                            chosenSide = 'full';
                        } else {
                            chosenSide = (availLeft <= availRight) ? 'left' : 'right';
                        }
                    }

                    const bands = obs.bands || [];
                    for (let b = 0; b < bands.length; b++) {
                        const band = bands[b];
                        const relY0 = Math.max(0, band.y0 - contentTop);
                        const relY1 = Math.min(spacerMaxH, band.y1 - contentTop);
                        if (relY1 - relY0 < 1) continue;

                        if (chosenSide === 'full') {
                            fullSegments.push({ y0: relY0, y1: relY1 });
                        } else if (chosenSide === 'left') {
                            // Float on left: extends from contentLeft to band.rightX
                            const rawW = band.rightX - contentLeft;
                            if (rawW <= 2) continue;
                            if (rawW >= colWidth - 18) {
                                fullSegments.push({ y0: relY0, y1: relY1 });
                            } else {
                                leftSegments.push({ y0: relY0, y1: relY1, w: Math.min(colWidth, rawW) });
                            }
                        } else {
                            // Float on right: extends from band.leftX to contentRight
                            const rawW = contentRight - band.leftX;
                            if (rawW <= 2) continue;
                            if (rawW >= colWidth - 18) {
                                fullSegments.push({ y0: relY0, y1: relY1 });
                            } else {
                                rightSegments.push({ y0: relY0, y1: relY1, w: Math.min(colWidth, rawW) });
                            }
                        }
                    }
                });

                const unifiedSpecs = buildUnifiedSpacerSpecs(leftSegments, rightSegments, fullSegments, spacerMaxH, colWidth);
                const midContext = bothSidesObstacles.length > 0
                    ? { obstacles: bothSidesObstacles, contentLeft, contentTop, padLeft, padTop, colWidth }
                    : null;
                applySpacerSpecsToEditable(editable, unifiedSpecs, midContext);

                // Preserve ODG imported text-box auto-expansion if wrapping pushed text below box height
                if (tbEl.getAttribute('data-odg-textbox') === 'true' && !isLinkedBox && (unifiedSpecs.length > 0 || bothSidesObstacles.length > 0)) {
                    const neededH = editable.scrollHeight;
                    const curH = parseFloat(tbEl.style.height) || tbEl.offsetHeight || 0;
                    if (neededH > curH + 4 && neededH < pageH) {
                        const maxAllowedH = Math.max(curH, pageH - tbY - 8);
                        const newH = Math.min(neededH + 6, maxAllowedH);
                        if (newH > curH + 2) {
                            tbEl.style.height = Math.ceil(newH) + 'px';
                        }
                    }
                }
            });
        } finally {
            isRefreshing = false;
        }
    }

    function scheduleRefresh(paper, opts) {
        const target = paper || document.getElementById('paper');
        if (!target) return;
        const options = opts || {};

        if (options.immediate) {
            if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
            if (typingTimer) { clearTimeout(typingTimer); typingTimer = 0; }
            if (!options.force && !hasActiveWrapWork(target)) return;
            refreshPageTextWrap(target);
            return;
        }

        if (!options.force && !hasActiveWrapWork(target)) return;

        if (options.typing) {
            typingPaper = target;
            if (typingTimer) clearTimeout(typingTimer);
            typingTimer = setTimeout(() => {
                typingTimer = 0;
                const p = typingPaper || document.getElementById('paper');
                typingPaper = null;
                if (p && hasActiveWrapWork(p)) {
                    refreshPageTextWrap(p);
                }
            }, 120);
            return;
        }

        rafPaper = target;
        if (rafId) return;
        rafId = requestAnimationFrame(() => {
            rafId = 0;
            const p = rafPaper || document.getElementById('paper');
            rafPaper = null;
            if (p && hasActiveWrapWork(p)) {
                refreshPageTextWrap(p);
            }
        });
    }

    // -------------------------------------------------------------------------
    // Publisher-Style Wrap Text Icons, Ribbon Dropdown & Context Menu Flyout
    // -------------------------------------------------------------------------

    function getModeIconSvg(mode, size) {
        const s = size || 20;
        const common = `width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"`;
        if (mode === 'none') {
            return `<svg ${common}>
                <line x1="3" y1="5" x2="21" y2="5"></line>
                <line x1="3" y1="9.5" x2="21" y2="9.5"></line>
                <line x1="3" y1="14" x2="21" y2="14"></line>
                <line x1="3" y1="18.5" x2="21" y2="18.5"></line>
                <rect x="7" y="7" width="10" height="10" rx="1.5" fill="var(--ui-theme-color, #007670)" fill-opacity="0.28" stroke="var(--ui-theme-color, #007670)" stroke-dasharray="2.5 2"></rect>
            </svg>`;
        }
        if (mode === 'square') {
            return `<svg ${common}>
                <line x1="3" y1="4.5" x2="21" y2="4.5"></line>
                <line x1="3" y1="9" x2="6.5" y2="9"></line>
                <line x1="17.5" y1="9" x2="21" y2="9"></line>
                <line x1="3" y1="14" x2="6.5" y2="14"></line>
                <line x1="17.5" y1="14" x2="21" y2="14"></line>
                <line x1="3" y1="19" x2="21" y2="19"></line>
                <rect x="8.5" y="7.5" width="7" height="8" rx="1" fill="var(--ui-theme-color, #007670)" stroke="var(--ui-theme-color, #007670)"></rect>
            </svg>`;
        }
        if (mode === 'tight') {
            return `<svg ${common}>
                <line x1="3" y1="4.5" x2="21" y2="4.5"></line>
                <line x1="3" y1="9" x2="8.5" y2="9"></line>
                <line x1="15.5" y1="9" x2="21" y2="9"></line>
                <line x1="3" y1="14" x2="6.5" y2="14"></line>
                <line x1="17.5" y1="14" x2="21" y2="14"></line>
                <line x1="3" y1="19" x2="21" y2="19"></line>
                <polygon points="12,7 16,15.5 8,15.5" fill="var(--ui-theme-color, #007670)" stroke="var(--ui-theme-color, #007670)"></polygon>
            </svg>`;
        }
        if (mode === 'through') {
            return `<svg ${common}>
                <line x1="3" y1="4.5" x2="21" y2="4.5"></line>
                <line x1="3" y1="9" x2="7.5" y2="9"></line>
                <line x1="16.5" y1="9" x2="21" y2="9"></line>
                <line x1="3" y1="12" x2="9.5" y2="12"></line>
                <line x1="14.5" y1="12" x2="21" y2="12"></line>
                <line x1="3" y1="15" x2="7.5" y2="15"></line>
                <line x1="16.5" y1="15" x2="21" y2="15"></line>
                <line x1="3" y1="19" x2="21" y2="19"></line>
                <polygon points="9,7.5 15,7.5 12.5,12 15,16.5 9,16.5 11.5,12" fill="var(--ui-theme-color, #007670)" stroke="var(--ui-theme-color, #007670)"></polygon>
            </svg>`;
        }
        if (mode === 'top-bottom') {
            return `<svg ${common}>
                <line x1="3" y1="4.5" x2="21" y2="4.5"></line>
                <rect x="6.5" y="8" width="11" height="8" rx="1" fill="var(--ui-theme-color, #007670)" stroke="var(--ui-theme-color, #007670)"></rect>
                <line x1="3" y1="19.5" x2="21" y2="19.5"></line>
            </svg>`;
        }
        // Ribbon / trigger icon (classic Publisher text-wrap dog/frame silhouette)
        return `<svg ${common}>
            <line x1="3" y1="4.5" x2="21" y2="4.5"></line>
            <line x1="3" y1="9" x2="7" y2="9"></line>
            <line x1="17" y1="9" x2="21" y2="9"></line>
            <line x1="3" y1="13.5" x2="7" y2="13.5"></line>
            <line x1="17" y1="13.5" x2="21" y2="13.5"></line>
            <line x1="3" y1="18.5" x2="21" y2="18.5"></line>
            <path d="M9 8.5 H15 V14.5 H9 Z" fill="var(--ui-theme-color, #007670)" stroke="var(--ui-theme-color, #007670)"></path>
        </svg>`;
    }

    const MODE_META = [
        { id: 'none', label: 'None', desc: 'Do not wrap text around this object' },
        { id: 'square', label: 'Square', desc: 'Wrap text around the rectangular border' },
        { id: 'tight', label: 'Tight', desc: 'Wrap closely around the outer shape contour' },
        { id: 'through', label: 'Through', desc: 'Flow text into open notches and cutouts' },
        { id: 'top-bottom', label: 'Top and Bottom', desc: 'Keep text strictly above and below object' }
    ];

    function closeMenu() {
        const menu = document.getElementById('wrap-text-dropdown');
        if (menu) menu.style.display = 'none';
    }

    // -------------------------------------------------------------------------
    // Pass 2: Interactive "Edit Wrap Points" & "Reset Wrap Points"
    // -------------------------------------------------------------------------

    let activeWrapDragCleanup = null;

    function simplifyNormPolygon(pts, maxPts) {
        if (!Array.isArray(pts) || pts.length <= maxPts) return pts ? pts.slice() : [];
        const perpDist = (p, a, b) => {
            const dx = b[0] - a[0];
            const dy = b[1] - a[1];
            const lenSq = dx * dx + dy * dy;
            if (lenSq < 1e-10) return Math.hypot(p[0] - a[0], p[1] - a[1]);
            const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lenSq));
            return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
        };
        const dpOpen = (list, eps) => {
            if (list.length <= 2) return list;
            let maxD = -1, idx = 0;
            const end = list.length - 1;
            for (let i = 1; i < end; i++) {
                const d = perpDist(list[i], list[0], list[end]);
                if (d > maxD) { maxD = d; idx = i; }
            }
            if (maxD > eps) {
                const left = dpOpen(list.slice(0, idx + 1), eps);
                const right = dpOpen(list.slice(idx), eps);
                return left.slice(0, -1).concat(right);
            }
            return [list[0], list[end]];
        };

        // Close loop, iterate tolerance until point count sits cleanly in [8..maxPts]
        const closed = pts.concat([pts[0]]);
        let eps = 0.008;
        let simplified = pts;
        for (let iter = 0; iter < 14; iter++) {
            const out = dpOpen(closed, eps);
            out.pop();
            if (out.length >= 3) simplified = out;
            if (simplified.length <= maxPts) break;
            eps *= 1.45;
        }
        if (simplified.length > maxPts) {
            const step = simplified.length / maxPts;
            const sampled = [];
            for (let i = 0; i < maxPts; i++) {
                sampled.push(simplified[Math.floor(i * step)]);
            }
            simplified = sampled;
        }
        return simplified;
    }

    function getDefaultEditableWrapPoints(el) {
        const paper = document.getElementById('paper');
        const pageW = paper ? (parseFloat(paper.style.width) || paper.clientWidth || 794) : 794;
        const pageH = paper ? (parseFloat(paper.style.height) || paper.clientHeight || 1123) : 1123;
        const box = getElementBox(el, pageW, pageH);
        const raw = extractClipPathNormPolygon(el, box)
            || extractSvgNormPolygon(el, box)
            || extractTransparentImageNormPolygon(el, box);
        if (raw && raw.length >= 3) {
            const simp = simplifyNormPolygon(raw, 18);
            if (simp.length >= 3) {
                return simp.map(p => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]);
            }
        }
        // Clean 8-point Publisher-style control polygon (4 corners + 4 edge midpoints)
        return [
            [0, 0], [0.5, 0], [1, 0], [1, 0.5],
            [1, 1], [0.5, 1], [0, 1], [0, 0.5]
        ];
    }

    function getEditableWrapPointsForElement(el) {
        if (!el) return [];
        const cfg = getWrapConfig(el);
        if (cfg.points && cfg.points.length >= 3) {
            return cfg.points.map(p => [p[0], p[1]]);
        }
        return getDefaultEditableWrapPoints(el);
    }

    function isEditingWrapPoints(el) {
        if (typeof state === 'undefined' || !state || !state.wrapPointsEditEl) return false;
        return el ? (state.wrapPointsEditEl === el) : true;
    }

    function exitWrapPointsEdit(skipOverlayRender) {
        if (activeWrapDragCleanup) {
            try { activeWrapDragCleanup(); } catch (_) {}
            activeWrapDragCleanup = null;
        }
        const prevEl = (typeof state !== 'undefined' && state) ? state.wrapPointsEditEl : null;
        if (typeof state !== 'undefined' && state) {
            state.wrapPointsEditEl = null;
        }
        document.querySelectorAll('.pub-element.editing-wrap-points').forEach(n => n.classList.remove('editing-wrap-points'));
        if (!skipOverlayRender && typeof window.renderSelectionOverlays === 'function') {
            window.renderSelectionOverlays();
        }
        syncUI(prevEl || ((typeof state !== 'undefined' && state) ? state.selectedEl : null));
    }

    function enterWrapPointsEdit(explicitEl) {
        closeMenu();
        const target = (explicitEl && isWrappableElement(explicitEl))
            ? explicitEl
            : (getSelectedWrapTargets()[0] || null);
        if (!target) return false;

        if (typeof state !== 'undefined' && state.wrapPointsEditEl === target) {
            exitWrapPointsEdit(false);
            return false;
        }

        // Exit conflicting edit modes cleanly
        if (typeof state !== 'undefined' && state.cropMode && typeof window.toggleCrop === 'function') {
            window.toggleCrop();
        }
        if (typeof state !== 'undefined' && state.shapeEditMode && typeof window.exitShapeEditMode === 'function') {
            window.exitShapeEditMode();
        }
        if (typeof state !== 'undefined' && state.selectedEl !== target && typeof window.selectElement === 'function') {
            window.selectElement(target, { allowGroupSubselect: true });
        }

        const cfg = getWrapConfig(target);
        let didSwitchMode = false;
        if (cfg.mode === 'none' || cfg.mode === 'square') {
            setWrapConfigOnElement(target, { mode: 'through' });
            didSwitchMode = true;
        }
        if (!cfg.points) {
            const initPts = getDefaultEditableWrapPoints(target);
            target.setAttribute('data-wrap-points', JSON.stringify(initPts));
        }

        if (typeof state !== 'undefined' && state) {
            state.wrapPointsEditEl = target;
        }
        target.classList.add('editing-wrap-points');

        const paper = document.getElementById('paper');
        if (paper) refreshPageTextWrap(paper);
        if (didSwitchMode && typeof window.pushHistory === 'function') {
            window.pushHistory(true);
        }
        if (typeof window.renderSelectionOverlays === 'function') {
            window.renderSelectionOverlays();
        }
        syncUI(target);
        return true;
    }

    function toggleWrapPointsEdit(explicitEl) {
        const target = (explicitEl && isWrappableElement(explicitEl))
            ? explicitEl
            : (getSelectedWrapTargets()[0] || null);
        if (target && isEditingWrapPoints(target)) {
            exitWrapPointsEdit(false);
            return false;
        }
        return enterWrapPointsEdit(target);
    }

    function resetWrapPoints(explicitEl) {
        closeMenu();
        const targets = (explicitEl && isWrappableElement(explicitEl))
            ? [explicitEl]
            : ((typeof state !== 'undefined' && state && state.wrapPointsEditEl) ? [state.wrapPointsEditEl] : getSelectedWrapTargets());
        if (targets.length === 0) return false;

        targets.forEach(el => {
            el.removeAttribute('data-wrap-points');
        });
        const paper = document.getElementById('paper');
        if (paper) refreshPageTextWrap(paper);

        if (typeof state !== 'undefined' && state && state.wrapPointsEditEl && targets.includes(state.wrapPointsEditEl)) {
            if (typeof window.renderSelectionOverlays === 'function') {
                window.renderSelectionOverlays();
            }
        }
        syncUI(targets[0]);
        if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
        if (typeof window.pushHistory === 'function') window.pushHistory(true);
        return true;
    }

    function renderWrapPointsOverlay(overlay, el) {
        if (!overlay || !el) return;
        const old = overlay.querySelector('.op-wrap-points-overlay');
        if (old) old.remove();

        if (!isEditingWrapPoints(el)) {
            overlay.classList.remove('is-editing-wrap-points');
            return;
        }
        overlay.classList.add('is-editing-wrap-points');

        const paper = document.getElementById('paper');
        const pageW = paper ? (parseFloat(paper.style.width) || paper.clientWidth || 794) : 794;
        const pageH = paper ? (parseFloat(paper.style.height) || paper.clientHeight || 1123) : 1123;
        const box = getElementBox(el, pageW, pageH);
        const pts = getEditableWrapPointsForElement(el);
        if (pts.length < 3) return;

        const w = Math.max(1, box.w);
        const h = Math.max(1, box.h);
        const normToOverlayPx = (nx, ny) => {
            const fx = box.sx < 0 ? (1 - nx) : nx;
            const fy = box.sy < 0 ? (1 - ny) : ny;
            return [fx * w, fy * h];
        };
        const clientToNorm = (clientX, clientY) => {
            const rect = overlay.getBoundingClientRect();
            const screenCx = rect.left + rect.width * 0.5;
            const screenCy = rect.top + rect.height * 0.5;
            const zoom = (typeof state !== 'undefined' && state && state.zoom) ? state.zoom : 1;
            const vx = (clientX - screenCx) / zoom;
            const vy = (clientY - screenCy) / zoom;
            const cos = Math.cos(-box.rad);
            const sin = Math.sin(-box.rad);
            const lx = vx * cos - vy * sin;
            const ly = vx * sin + vy * cos;
            const fx = (lx / w) + 0.5;
            const fy = (ly / h) + 0.5;
            let nx = box.sx < 0 ? (1 - fx) : fx;
            let ny = box.sy < 0 ? (1 - fy) : fy;
            nx = Math.max(-0.5, Math.min(1.5, Math.round(nx * 1000) / 1000));
            ny = Math.max(-0.5, Math.min(1.5, Math.round(ny * 1000) / 1000));
            return [nx, ny];
        };

        const wrapLayer = document.createElement('div');
        wrapLayer.className = 'op-wrap-points-overlay';

        const svgNS = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(svgNS, 'svg');
        svg.setAttribute('class', 'op-wrap-points-svg');
        svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
        svg.setAttribute('preserveAspectRatio', 'none');

        const polyEl = document.createElementNS(svgNS, 'polygon');
        polyEl.setAttribute('class', 'op-wrap-boundary-line');
        svg.appendChild(polyEl);

        const edgeLines = [];
        for (let i = 0; i < pts.length; i++) {
            const line = document.createElementNS(svgNS, 'line');
            line.setAttribute('class', 'op-wrap-edge-hit');
            line.setAttribute('data-edge-idx', String(i));
            line.addEventListener('mousedown', (e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                e.stopPropagation();
                const newPt = clientToNorm(e.clientX, e.clientY);
                pts.splice(i + 1, 0, newPt);
                el.setAttribute('data-wrap-points', JSON.stringify(pts));
                if (paper) refreshPageTextWrap(paper);
                renderWrapPointsOverlay(overlay, el);
                syncUI(el);
                if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
                if (typeof window.pushHistory === 'function') window.pushHistory(true);
            });
            svg.appendChild(line);
            edgeLines.push(line);
        }

        wrapLayer.appendChild(svg);

        const handles = [];
        const syncSvgGeometry = () => {
            const pxPts = pts.map(p => normToOverlayPx(p[0], p[1]));
            polyEl.setAttribute('points', pxPts.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' '));
            for (let i = 0; i < edgeLines.length; i++) {
                const a = pxPts[i];
                const b = pxPts[(i + 1) % pxPts.length];
                edgeLines[i].setAttribute('x1', a[0].toFixed(1));
                edgeLines[i].setAttribute('y1', a[1].toFixed(1));
                edgeLines[i].setAttribute('x2', b[0].toFixed(1));
                edgeLines[i].setAttribute('y2', b[1].toFixed(1));
            }
            for (let i = 0; i < handles.length; i++) {
                const p = pxPts[i];
                handles[i].style.left = ((p[0] / w) * 100).toFixed(3) + '%';
                handles[i].style.top = ((p[1] / h) * 100).toFixed(3) + '%';
            }
        };

        const zoomScale = 1 / Math.max(0.25, ((typeof state !== 'undefined' && state && state.zoom) ? state.zoom : 1));
        for (let i = 0; i < pts.length; i++) {
            const handle = document.createElement('div');
            handle.className = 'op-wrap-point-handle';
            handle.setAttribute('data-wrap-pt-idx', String(i));
            handle.setAttribute('title', tr('Drag to reshape wrap boundary (double-click to remove point)'));
            handle.style.setProperty('--op-wrap-inv-zoom', String(zoomScale));

            handle.addEventListener('mousedown', (e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                e.stopPropagation();
                if (activeWrapDragCleanup) {
                    activeWrapDragCleanup();
                    activeWrapDragCleanup = null;
                }
                handle.classList.add('is-dragging');
                let moved = false;

                const onMove = (ev) => {
                    ev.preventDefault();
                    moved = true;
                    pts[i] = clientToNorm(ev.clientX, ev.clientY);
                    el.setAttribute('data-wrap-points', JSON.stringify(pts));
                    syncSvgGeometry();
                    scheduleRefresh(paper);
                };
                const onUp = () => {
                    cleanup();
                    if (moved) {
                        if (paper) refreshPageTextWrap(paper);
                        syncUI(el);
                        if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
                        if (typeof window.pushHistory === 'function') window.pushHistory(true);
                    }
                };
                const cleanup = () => {
                    handle.classList.remove('is-dragging');
                    window.removeEventListener('mousemove', onMove);
                    window.removeEventListener('mouseup', onUp);
                    activeWrapDragCleanup = null;
                };
                activeWrapDragCleanup = cleanup;
                window.addEventListener('mousemove', onMove);
                window.addEventListener('mouseup', onUp);
            });

            const removeVertex = (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (pts.length <= 3) return;
                pts.splice(i, 1);
                el.setAttribute('data-wrap-points', JSON.stringify(pts));
                if (paper) refreshPageTextWrap(paper);
                renderWrapPointsOverlay(overlay, el);
                syncUI(el);
                if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
                if (typeof window.pushHistory === 'function') window.pushHistory(true);
            };
            handle.addEventListener('dblclick', removeVertex);
            handle.addEventListener('contextmenu', removeVertex);

            wrapLayer.appendChild(handle);
            handles.push(handle);
        }

        // Compact bottom bar with Reset + Done actions (counter-rotated so text stays horizontal)
        const editBar = document.createElement('div');
        editBar.className = 'op-wrap-edit-bar no-print';
        const rotDeg = box.rad * (180 / Math.PI);
        editBar.style.transform = `translateX(-50%) rotate(${(-rotDeg).toFixed(2)}deg) scale(${zoomScale.toFixed(4)})`;
        editBar.innerHTML = `
            <span class="op-wrap-edit-hint">${tr('Drag points · Click edge to add · Double-click to remove')}</span>
            <button type="button" class="op-wrap-edit-bar-btn" data-wrap-bar="reset">${tr('Reset Wrap Points')}</button>
            <button type="button" class="op-wrap-edit-bar-btn op-wrap-edit-bar-done" data-wrap-bar="done">${tr('Done')}</button>
        `;
        editBar.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); });
        editBar.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); });
        const resetBarBtn = editBar.querySelector('[data-wrap-bar="reset"]');
        const doneBarBtn = editBar.querySelector('[data-wrap-bar="done"]');
        if (resetBarBtn) {
            resetBarBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                resetWrapPoints(el);
            });
        }
        if (doneBarBtn) {
            doneBarBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                exitWrapPointsEdit(false);
            });
        }
        wrapLayer.appendChild(editBar);

        syncSvgGeometry();
        overlay.appendChild(wrapLayer);
    }

    function renderDropdownContents(menu) {
        const targets = getSelectedWrapTargets();
        const hasSelection = targets.length > 0;
        const activeTarget = hasSelection ? targets[0] : null;
        const activeCfg = activeTarget ? getWrapConfig(activeTarget) : null;
        const activeMode = activeCfg ? activeCfg.mode : 'none';
        const hasCustomPts = Boolean(activeCfg && activeCfg.points && activeCfg.points.length >= 3);
        const editingNow = Boolean(activeTarget && isEditingWrapPoints(activeTarget));

        const rowsHtml = MODE_META.map(m => {
            const isActive = hasSelection && activeMode === m.id;
            const disCls = hasSelection ? '' : ' disabled';
            const actCls = isActive ? ' active' : '';
            return `
                <button type="button" class="op-wrap-menu-item${actCls}${disCls}" data-wrap-action="mode" data-wrap-mode="${m.id}" ${hasSelection ? '' : 'disabled'}>
                    <span class="op-wrap-menu-icon">${getModeIconSvg(m.id, 20)}</span>
                    <span class="op-wrap-menu-text">
                        <span class="op-wrap-menu-title">${tr(m.label)}</span>
                        <span class="op-wrap-menu-desc">${tr(m.desc)}</span>
                    </span>
                    <span class="op-wrap-menu-check">${isActive ? '<i class="fas fa-check"></i>' : ''}</span>
                </button>
            `;
        }).join('');

        const disMore = hasSelection ? '' : ' disabled';
        const resetRowHtml = hasCustomPts ? `
                <button type="button" class="op-wrap-menu-item${disMore}" data-wrap-action="reset-points" ${hasSelection ? '' : 'disabled'}>
                    <span class="op-wrap-menu-icon"><i class="fas fa-undo"></i></span>
                    <span class="op-wrap-menu-text">
                        <span class="op-wrap-menu-title">${tr('Reset Wrap Points')}</span>
                    </span>
                </button>
        ` : '';

        menu.innerHTML = `
            <div class="op-align-header">
                <span>${tr('Wrap Text')}</span>
                <span class="op-align-hint">${hasSelection ? tr(MODE_META.find(m => m.id === activeMode)?.label || 'None') : tr('Select an object')}</span>
            </div>
            <div class="op-wrap-menu-list">
                ${rowsHtml}
                <div class="op-align-divider"></div>
                <button type="button" class="op-wrap-menu-item${editingNow ? ' active' : ''}${disMore}" data-wrap-action="edit-points" ${hasSelection ? '' : 'disabled'}>
                    <span class="op-wrap-menu-icon"><i class="fas fa-bezier-curve"></i></span>
                    <span class="op-wrap-menu-text">
                        <span class="op-wrap-menu-title">${tr('Edit Wrap Points')}</span>
                    </span>
                    <span class="op-wrap-menu-check">${editingNow ? '<i class="fas fa-check"></i>' : ''}</span>
                </button>
                ${resetRowHtml}
                <button type="button" class="op-wrap-menu-item op-wrap-more-btn${disMore}" data-wrap-action="more" ${hasSelection ? '' : 'disabled'}>
                    <span class="op-wrap-menu-icon"><i class="fas fa-sliders-h"></i></span>
                    <span class="op-wrap-menu-text">
                        <span class="op-wrap-menu-title">${tr('More Layout Options...')}</span>
                    </span>
                </button>
            </div>
        `;

        menu.querySelectorAll('.op-wrap-menu-item').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (btn.disabled) return;
                const action = btn.getAttribute('data-wrap-action');
                if (action === 'mode') {
                    setWrapMode(btn.getAttribute('data-wrap-mode'));
                } else if (action === 'edit-points') {
                    toggleWrapPointsEdit(activeTarget);
                } else if (action === 'reset-points') {
                    resetWrapPoints(activeTarget);
                } else if (action === 'more') {
                    closeMenu();
                    openLayoutOptionsModal();
                }
            });
        });
    }

    function positionMenu(menu, triggerEl) {
        menu.style.display = 'block';
        menu.style.position = 'fixed';
        menu.style.zIndex = '999990';
        const mw = 264;
        menu.style.width = mw + 'px';

        const vw = window.innerWidth || 1280;
        const vh = window.innerHeight || 800;
        const isRtl = document.documentElement && document.documentElement.dir === 'rtl';

        if (triggerEl && typeof triggerEl.getBoundingClientRect === 'function') {
            const rect = triggerEl.getBoundingClientRect();
            const rawLeft = isRtl ? (rect.right - mw) : rect.left;
            const leftPos = Math.max(8, Math.min(rawLeft, vw - mw - 8));
            const topPos = Math.round(rect.bottom + 2);
            menu.style.left = leftPos + 'px';
            menu.style.top = topPos + 'px';

            const mh = menu.offsetHeight || 320;
            if (topPos + mh > vh - 8 && rect.top > mh + 8) {
                menu.style.top = Math.max(8, Math.round(rect.top - mh - 2)) + 'px';
            }
        }
    }

    function toggleMenu(triggerEl) {
        let menu = document.getElementById('wrap-text-dropdown');
        if (!menu) {
            menu = document.createElement('div');
            menu.id = 'wrap-text-dropdown';
            menu.className = 'dropdown-menu op-font-scheme-menu op-wrap-menu';
            document.body.appendChild(menu);
        }

        const wasOpen = menu.style.display === 'block' && menu._lastTriggerEl === triggerEl;
        document.querySelectorAll('.dropdown-menu').forEach(d => { d.style.display = 'none'; });
        if (wasOpen) {
            menu._lastTriggerEl = null;
            return;
        }

        menu._lastTriggerEl = triggerEl || null;
        renderDropdownContents(menu);
        positionMenu(menu, triggerEl);
    }

    function syncUI(el) {
        const target = el || ((typeof state !== 'undefined' && state) ? state.selectedEl : null);
        const wrappable = Boolean(target && isWrappableElement(target));
        const cfg = wrappable ? getWrapConfig(target) : null;
        const activeMode = cfg ? cfg.mode : 'none';
        const isWrapping = Boolean(cfg && activeMode !== 'none');
        const hasCustomPts = Boolean(cfg && cfg.points && cfg.points.length >= 3);
        const editingNow = Boolean(target && isEditingWrapPoints(target));

        // 1. Sync Ribbon Arrange buttons
        document.querySelectorAll('.op-wrap-ribbon-btn').forEach(btn => {
            btn.classList.toggle('active-tool', isWrapping);
            btn.setAttribute('aria-pressed', isWrapping ? 'true' : 'false');
        });

        // 2. Sync Floating Quick-Actions pill button
        const overlayContainer = document.getElementById('selection-overlay-container');
        if (overlayContainer) {
            const modeMeta = MODE_META.find(m => m.id === activeMode);
            const modeLabel = tr(modeMeta ? modeMeta.label : 'None');
            const pillTip = `${tr('Wrap Text')}: ${modeLabel}`;
            overlayContainer.querySelectorAll('.quick-action-wrap-text').forEach(btn => {
                btn.classList.toggle('is-active', isWrapping);
                btn.setAttribute('aria-pressed', isWrapping ? 'true' : 'false');
                btn.setAttribute('title', pillTip);
                btn.setAttribute('aria-label', pillTip);
                const qaPill = btn.closest('.element-quick-actions');
                if (qaPill && target && typeof window.updateQuickActionsPosition === 'function') {
                    window.updateQuickActionsPosition(qaPill, target);
                }
            });
        }

        // 3. Sync Format Picture sidebar Text Wrapping card
        const fpModeMeta = MODE_META.find(m => m.id === activeMode);
        const fpModeLabel = tr(fpModeMeta ? fpModeMeta.label : 'None');
        const fpCards = document.querySelectorAll('.op-fp-wrap-card');
        fpCards.forEach(card => {
            const lblEl = card.querySelector('.op-fp-wrap-mode-label');
            if (lblEl) {
                lblEl.textContent = wrappable ? fpModeLabel : tr('None');
            }
            card.querySelectorAll('.op-fp-wrap-mode-btn').forEach(btn => {
                const m = btn.getAttribute('data-wrap-mode');
                const active = wrappable && m === activeMode;
                btn.classList.toggle('active', active);
                btn.classList.toggle('is-active', active);
                btn.setAttribute('aria-pressed', active ? 'true' : 'false');
                btn.disabled = !wrappable;
            });
            const editBtn = card.querySelector('.op-fp-wrap-edit-btn');
            if (editBtn) {
                editBtn.classList.toggle('active', editingNow);
                editBtn.classList.toggle('is-active', editingNow);
                editBtn.disabled = !wrappable;
            }
            const moreBtn = card.querySelector('.op-fp-wrap-more-btn');
            if (moreBtn) moreBtn.disabled = !wrappable;
            const resetBtn = card.querySelector('.op-fp-wrap-reset-btn');
            if (resetBtn) {
                resetBtn.style.display = hasCustomPts ? '' : 'none';
                resetBtn.disabled = !wrappable;
            }
        });
    }

    function syncRibbonUI(el) {
        syncUI(el);
    }

    function getContextMenuHtml(ctxMenuSystem, targetEl) {
        if (!ctxMenuSystem || typeof ctxMenuSystem.buildItemRaw !== 'function') return '';
        const targets = targetEl && isWrappableElement(targetEl) ? [targetEl] : getSelectedWrapTargets();
        if (targets.length === 0) return '';

        const cfg = getWrapConfig(targets[0]);
        const hasCustomPts = Boolean(cfg.points && cfg.points.length >= 3);
        const editingNow = isEditingWrapPoints(targets[0]);
        const checkHtml = '<i class="fas fa-check op-align-ctx-check" style="margin-left:auto;font-size:10px;color:var(--ui-theme-color);"></i>';

        const subItems = MODE_META.map(m => {
            const mark = (cfg.mode === m.id) ? checkHtml : '';
            return ctxMenuSystem.buildItemRaw(
                tr(m.label) + mark,
                getModeIconSvg(m.id, 15),
                `if(window.TextWrapEngine) window.TextWrapEngine.setWrapMode('${m.id}')`
            );
        });
        subItems.push(ctxMenuSystem.buildDivider());
        subItems.push(ctxMenuSystem.buildItem(
            tr('Edit Wrap Points') + (editingNow ? checkHtml : ''),
            'fa-bezier-curve',
            'if(window.TextWrapEngine) window.TextWrapEngine.toggleWrapPointsEdit()'
        ));
        if (hasCustomPts) {
            subItems.push(ctxMenuSystem.buildItem(
                'Reset Wrap Points',
                'fa-undo',
                'if(window.TextWrapEngine) window.TextWrapEngine.resetWrapPoints()'
            ));
        }
        subItems.push(ctxMenuSystem.buildItem(
            'More Layout Options...',
            'fa-sliders-h',
            'if(window.TextWrapEngine) window.TextWrapEngine.openLayoutOptionsModal()'
        ));

        return ctxMenuSystem.buildFlyoutItem('Wrap Text', 'fa-align-justify', subItems.join(''));
    }

    // -------------------------------------------------------------------------
    // "More Layout Options..." Modal (Microsoft Publisher Layout / Wrapping Tab)
    // -------------------------------------------------------------------------

    function openLayoutOptionsModal(explicitTarget) {
        const targets = (explicitTarget && isWrappableElement(explicitTarget))
            ? [explicitTarget]
            : getSelectedWrapTargets();
        if (targets.length === 0) {
            if (typeof DialogSystem !== 'undefined' && DialogSystem.alert) {
                DialogSystem.alert(tr('Wrap Text'), tr('Please select an object on the page first.'));
            }
            return;
        }
        if (typeof DialogSystem === 'undefined' || typeof DialogSystem.show !== 'function') return;

        const cfg = getWrapConfig(targets[0]);
        let draftMode = cfg.mode;
        let draftSide = cfg.side;

        const ucs = window.UnitConversionService || null;
        const activeUnit = (ucs && typeof ucs.getActiveUnit === 'function')
            ? ucs.getActiveUnit()
            : ((typeof state !== 'undefined' && state && (state.unit || state.rulerUnit)) || 'cm');
        const activeDpi = (() => {
            if (typeof state !== 'undefined' && state) {
                const pd = (state.pages && state.pages[state.currentPageIndex])
                    ? parseFloat(state.pages[state.currentPageIndex].dpi)
                    : NaN;
                if (pd > 0) return pd;
                if (state.dpi) return parseFloat(state.dpi) || 96;
            }
            return 96;
        })();
        const pxToActiveUnit = (px) => {
            if (ucs && typeof ucs.fromPixels === 'function') {
                return ucs.formatValue(ucs.fromPixels(px, activeUnit, activeDpi), activeUnit);
            }
            return Math.round(px);
        };
        const parseMarginInputToPx = (raw, fallbackPx) => {
            const s = String(raw === null || raw === undefined ? '' : raw).trim();
            if (!s) return clampNum(fallbackPx, 0, 200, DEFAULT_MARGIN);
            let unit = activeUnit;
            let numStr = s;
            const um = s.match(/(cm|mm|in|inch|inches|"|pt|px)$/i);
            if (um) {
                let m = um[1].toLowerCase();
                if (m === 'inch' || m === 'inches' || m === '"') m = 'in';
                unit = m;
                numStr = s.slice(0, s.length - um[0].length).trim();
            }
            const val = parseFloat(numStr.replace(',', '.'));
            if (!Number.isFinite(val)) return clampNum(fallbackPx, 0, 200, DEFAULT_MARGIN);
            const pxVal = (ucs && typeof ucs.toPixels === 'function') ? ucs.toPixels(val, unit, activeDpi) : Math.round(val);
            return clampNum(pxVal, 0, 200, DEFAULT_MARGIN);
        };
        const unitStep = (ucs && typeof ucs.getStepForUnit === 'function')
            ? ucs.getStepForUnit(activeUnit, false)
            : (activeUnit === 'in' ? 0.05 : (activeUnit === 'cm' ? 0.1 : 1));
        const unitShiftStep = (ucs && typeof ucs.getStepForUnit === 'function')
            ? ucs.getStepForUnit(activeUnit, true)
            : unitStep * 5;
        const maxInActiveUnit = pxToActiveUnit(200);

        const presetCardsHtml = MODE_META.map(m => `
            <button type="button" class="op-wrap-preset-card${m.id === draftMode ? ' selected' : ''}" data-preset-mode="${m.id}" title="${tr(m.desc)}">
                <span class="op-wrap-preset-icon">${getModeIconSvg(m.id, 28)}</span>
                <span class="op-wrap-preset-label">${tr(m.label)}</span>
            </button>
        `).join('');

        const sideOptions = [
            { id: 'both', label: 'Both sides' },
            { id: 'left', label: 'Left only' },
            { id: 'right', label: 'Right only' },
            { id: 'largest', label: 'Largest only' }
        ];
        const normDraftSide = (draftSide === 'auto') ? 'both' : draftSide;
        const sideRadiosHtml = sideOptions.map(s => `
            <label class="op-wrap-side-option${normDraftSide === s.id ? ' selected' : ''}">
                <input type="radio" name="op-wrap-side-radio" value="${s.id}" ${normDraftSide === s.id ? 'checked' : ''}>
                <span>${tr(s.label)}</span>
            </label>
        `).join('');

        const renderMarginSpinner = (id, label, valPx) => `
            <div class="op-wrap-margin-field" data-margin-field="${id}">
                <label class="op-wrap-margin-lbl" for="${id}">${tr(label)}</label>
                <div class="op-wrap-margin-ctrl">
                    <div class="modern-spinner op-wrap-spinner">
                        <input type="text" inputmode="decimal" id="${id}" class="op-wrap-spin-input" value="${pxToActiveUnit(valPx)}" aria-label="${tr(label)} (${activeUnit})">
                        <div class="spin-btns">
                            <div class="op-wrap-spin-btn" data-spin-target="${id}" data-spin-delta="1" role="button" tabindex="-1" aria-label="Increase"><i class="fas fa-chevron-up"></i></div>
                            <div class="op-wrap-spin-btn" data-spin-target="${id}" data-spin-delta="-1" role="button" tabindex="-1" aria-label="Decrease"><i class="fas fa-chevron-down"></i></div>
                        </div>
                    </div>
                    <span class="op-wrap-unit-lbl">${activeUnit}</span>
                </div>
            </div>
        `;

        const bodyHtml = `
            <div class="op-wrap-modal">
                <div class="op-wrap-section">
                    <div class="op-wrap-section-title">${tr('Wrapping Style')}</div>
                    <div class="op-wrap-preset-grid" id="op-wrap-preset-grid">
                        ${presetCardsHtml}
                    </div>
                </div>

                <div class="op-wrap-section" id="op-wrap-side-section">
                    <div class="op-wrap-section-title">${tr('Wrap Text Side')}</div>
                    <div class="op-wrap-side-grid" id="op-wrap-side-grid">
                        ${sideRadiosHtml}
                    </div>
                </div>

                <div class="op-wrap-section" id="op-wrap-margins-section">
                    <div class="op-wrap-section-head">
                        <span class="op-wrap-section-title">${tr('Distance from Text')}</span>
                        <button type="button" class="op-wrap-reset-btn" id="op-wrap-reset-defaults">${tr('Reset Defaults')}</button>
                    </div>
                    <div class="op-wrap-margin-grid">
                        ${renderMarginSpinner('op-wrap-m-top', 'Top', cfg.marginTop)}
                        ${renderMarginSpinner('op-wrap-m-bottom', 'Bottom', cfg.marginBottom)}
                        ${renderMarginSpinner('op-wrap-m-left', 'Left', cfg.marginLeft)}
                        ${renderMarginSpinner('op-wrap-m-right', 'Right', cfg.marginRight)}
                    </div>
                </div>

                <div class="op-wrap-modal-points-row">
                    <button type="button" class="op-wrap-reset-btn op-wrap-modal-action-btn" id="op-wrap-modal-edit-pts">
                        <i class="fas fa-bezier-curve"></i> ${tr('Edit Wrap Points')}
                    </button>
                    <button type="button" class="op-wrap-reset-btn op-wrap-modal-action-btn" id="op-wrap-modal-reset-pts" ${cfg.points ? '' : 'style="display:none;"'}>
                        <i class="fas fa-undo"></i> ${tr('Reset Wrap Points')}
                    </button>
                </div>
            </div>
        `;

        DialogSystem.show(tr('Layout & Text Wrapping Options'), bodyHtml, () => {
            const topEl = document.getElementById('op-wrap-m-top');
            const bottomEl = document.getElementById('op-wrap-m-bottom');
            const leftEl = document.getElementById('op-wrap-m-left');
            const rightEl = document.getElementById('op-wrap-m-right');
            const checkedSide = document.querySelector('input[name="op-wrap-side-radio"]:checked');

            const patch = {
                mode: draftMode,
                side: checkedSide ? checkedSide.value : draftSide,
                marginTop: parseMarginInputToPx(topEl ? topEl.value : '', DEFAULT_MARGIN),
                marginBottom: parseMarginInputToPx(bottomEl ? bottomEl.value : '', DEFAULT_MARGIN),
                marginLeft: parseMarginInputToPx(leftEl ? leftEl.value : '', DEFAULT_MARGIN),
                marginRight: parseMarginInputToPx(rightEl ? rightEl.value : '', DEFAULT_MARGIN)
            };

            targets.forEach(el => setWrapConfigOnElement(el, patch));
            const paper = document.getElementById('paper');
            if (paper) refreshPageTextWrap(paper);
            syncRibbonUI(targets[0]);
            if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
            if (typeof window.pushHistory === 'function') window.pushHistory(true);
        }, true);

        const confirmBtn = document.getElementById('custom-dialog-confirm');
        if (confirmBtn) confirmBtn.textContent = tr('Apply');

        const setFieldDisabled = (id, disabled) => {
            const inp = document.getElementById(id);
            if (inp) inp.disabled = disabled;
            const field = document.querySelector(`.op-wrap-margin-field[data-margin-field="${id}"]`);
            if (field) field.classList.toggle('is-field-disabled', disabled);
        };

        const updateEnabledState = () => {
            const sideSection = document.getElementById('op-wrap-side-section');
            const marginsSection = document.getElementById('op-wrap-margins-section');
            const disableSide = (draftMode === 'none' || draftMode === 'top-bottom');
            const disableMargins = (draftMode === 'none');
            const disableSideLR = (draftMode === 'top-bottom');

            if (sideSection) {
                sideSection.classList.toggle('is-disabled', disableSide);
                sideSection.querySelectorAll('input').forEach(inp => { inp.disabled = disableSide; });
            }
            if (marginsSection) {
                marginsSection.classList.toggle('is-disabled', disableMargins);
                setFieldDisabled('op-wrap-m-top', disableMargins);
                setFieldDisabled('op-wrap-m-bottom', disableMargins);
                setFieldDisabled('op-wrap-m-left', disableMargins || disableSideLR);
                setFieldDisabled('op-wrap-m-right', disableMargins || disableSideLR);
            }
        };

        // Wire .modern-spinner interactions (click/hold repeat, ArrowUp/ArrowDown, direct typing clamp)
        let spinHoldTimeout = null;
        let spinHoldInterval = null;
        const stopSpinHold = () => {
            if (spinHoldTimeout) { clearTimeout(spinHoldTimeout); spinHoldTimeout = null; }
            if (spinHoldInterval) { clearInterval(spinHoldInterval); spinHoldInterval = null; }
        };
        const stepSpinnerInput = (inp, dir, isShift) => {
            if (!inp || inp.disabled) return;
            const curPx = parseMarginInputToPx(inp.value, DEFAULT_MARGIN);
            const curUnit = (ucs && typeof ucs.fromPixels === 'function') ? ucs.fromPixels(curPx, activeUnit, activeDpi) : curPx;
            const step = isShift ? unitShiftStep : unitStep;
            const nextUnit = clampNum(curUnit + (dir * step), 0, maxInActiveUnit, pxToActiveUnit(DEFAULT_MARGIN));
            inp.value = String(ucs ? ucs.formatValue(nextUnit, activeUnit) : Math.round(nextUnit));
        };

        const marginsSectionEl = document.getElementById('op-wrap-margins-section');
        if (marginsSectionEl) {
            marginsSectionEl.querySelectorAll('.op-wrap-spin-input').forEach(inp => {
                inp.addEventListener('keydown', (e) => {
                    if (inp.disabled) return;
                    if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        stepSpinnerInput(inp, 1, e.shiftKey);
                    } else if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        stepSpinnerInput(inp, -1, e.shiftKey);
                    }
                });
                const normalizeField = () => {
                    const pxVal = parseMarginInputToPx(inp.value, DEFAULT_MARGIN);
                    inp.value = String(pxToActiveUnit(pxVal));
                };
                inp.addEventListener('blur', normalizeField);
                inp.addEventListener('change', normalizeField);
            });

            marginsSectionEl.querySelectorAll('.op-wrap-spin-btn').forEach(btn => {
                const startHold = (e) => {
                    e.preventDefault();
                    stopSpinHold();
                    const targetId = btn.getAttribute('data-spin-target');
                    const dir = (parseInt(btn.getAttribute('data-spin-delta'), 10) || 1) >= 0 ? 1 : -1;
                    const isShift = !!e.shiftKey;
                    const inp = document.getElementById(targetId);
                    if (!inp || inp.disabled) return;
                    stepSpinnerInput(inp, dir, isShift);
                    window.addEventListener('mouseup', stopSpinHold, { once: true });
                    spinHoldTimeout = setTimeout(() => {
                        spinHoldInterval = setInterval(() => {
                            if (!inp.isConnected || inp.disabled) { stopSpinHold(); return; }
                            stepSpinnerInput(inp, dir, isShift);
                        }, 65);
                    }, 340);
                };
                btn.addEventListener('mousedown', startHold);
                btn.addEventListener('mouseup', stopSpinHold);
                btn.addEventListener('mouseleave', stopSpinHold);
            });
        }

        const presetGrid = document.getElementById('op-wrap-preset-grid');
        if (presetGrid) {
            presetGrid.querySelectorAll('.op-wrap-preset-card').forEach(card => {
                card.addEventListener('click', () => {
                    draftMode = card.getAttribute('data-preset-mode') || 'none';
                    presetGrid.querySelectorAll('.op-wrap-preset-card').forEach(c => {
                        c.classList.toggle('selected', c === card);
                    });
                    updateEnabledState();
                });
            });
        }

        const sideGrid = document.getElementById('op-wrap-side-grid');
        if (sideGrid) {
            sideGrid.querySelectorAll('input[name="op-wrap-side-radio"]').forEach(radio => {
                radio.addEventListener('change', () => {
                    draftSide = radio.value;
                    sideGrid.querySelectorAll('.op-wrap-side-option').forEach(lbl => {
                        const r = lbl.querySelector('input');
                        lbl.classList.toggle('selected', Boolean(r && r.checked));
                    });
                });
            });
        }

        const resetBtn = document.getElementById('op-wrap-reset-defaults');
        if (resetBtn) {
            resetBtn.addEventListener('click', () => {
                const defaultInUnit = pxToActiveUnit(DEFAULT_MARGIN);
                const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = String(v); };
                setVal('op-wrap-m-top', defaultInUnit);
                setVal('op-wrap-m-bottom', defaultInUnit);
                setVal('op-wrap-m-left', defaultInUnit);
                setVal('op-wrap-m-right', defaultInUnit);
                const bothRadio = document.querySelector('input[name="op-wrap-side-radio"][value="both"]');
                if (bothRadio) {
                    bothRadio.checked = true;
                    bothRadio.dispatchEvent(new Event('change'));
                }
            });
        }

        const modalEditPtsBtn = document.getElementById('op-wrap-modal-edit-pts');
        if (modalEditPtsBtn) {
            modalEditPtsBtn.addEventListener('click', () => {
                if (typeof DialogSystem !== 'undefined' && DialogSystem.close) DialogSystem.close();
                enterWrapPointsEdit(targets[0]);
            });
        }
        const modalResetPtsBtn = document.getElementById('op-wrap-modal-reset-pts');
        if (modalResetPtsBtn) {
            modalResetPtsBtn.addEventListener('click', () => {
                resetWrapPoints(targets[0]);
                modalResetPtsBtn.style.display = 'none';
            });
        }

        updateEnabledState();
    }

    // -------------------------------------------------------------------------
    // Global Event Listeners (Live Typing Debounce & Menu Close)
    // -------------------------------------------------------------------------

    document.addEventListener('input', (e) => {
        const target = e.target;
        if (!target || !target.isContentEditable) return;
        const paper = document.getElementById('paper');
        if (!paper || !paper.contains(target)) return;
        scheduleRefresh(paper, { typing: true });
    }, true);

    document.addEventListener('paste', (e) => {
        const target = e.target;
        if (!target || !target.isContentEditable) return;
        const paper = document.getElementById('paper');
        if (!paper || !paper.contains(target)) return;
        scheduleRefresh(paper, { typing: true });
    }, true);

    document.addEventListener('click', (e) => {
        const menu = document.getElementById('wrap-text-dropdown');
        if (!menu || menu.style.display !== 'block') return;
        if (menu.contains(e.target)) return;
        if (e.target && e.target.closest && e.target.closest('.op-wrap-ribbon-btn, .quick-action-wrap-text')) return;
        closeMenu();
    });

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') closeMenu();

        // Skip invisible .op-wrap-mid-gap spans when pressing Backspace or Delete inside contenteditable
        if ((e.key === 'Backspace' || e.key === 'Delete') && !e.ctrlKey && !e.metaKey && !e.altKey) {
            const target = e.target;
            if (!target || !target.isContentEditable) return;
            const paper = document.getElementById('paper');
            if (!paper || !paper.contains(target)) return;
            if (!target.querySelector || !target.querySelector('.op-wrap-mid-gap')) return;

            const sel = window.getSelection ? window.getSelection() : null;
            if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return;
            const node = sel.anchorNode;
            const offset = sel.anchorOffset;
            const isMidGap = (n) => n && n.nodeType === 1 && n.classList && n.classList.contains('op-wrap-mid-gap');

            if (e.key === 'Backspace') {
                let adj = null;
                if (node && node.nodeType === 3 && offset === 0) {
                    adj = node.previousSibling;
                } else if (node && node.nodeType === 1 && offset > 0) {
                    adj = node.childNodes[offset - 1];
                }
                if (isMidGap(adj)) {
                    let prev = adj.previousSibling;
                    while (prev && isMidGap(prev)) prev = prev.previousSibling;
                    if (prev && prev.nodeType === 3) {
                        const r = document.createRange();
                        r.setStart(prev, prev.nodeValue.length);
                        r.collapse(true);
                        sel.removeAllRanges();
                        sel.addRange(r);
                    }
                }
            } else if (e.key === 'Delete') {
                let adj = null;
                if (node && node.nodeType === 3 && offset === node.nodeValue.length) {
                    adj = node.nextSibling;
                } else if (node && node.nodeType === 1 && offset < node.childNodes.length) {
                    adj = node.childNodes[offset];
                }
                if (isMidGap(adj)) {
                    let next = adj.nextSibling;
                    while (next && isMidGap(next)) next = next.nextSibling;
                    if (next && next.nodeType === 3) {
                        const r = document.createRange();
                        r.setStart(next, 0);
                        r.collapse(true);
                        sel.removeAllRanges();
                        sel.addRange(r);
                    }
                }
            }
        }
    });

    window.addEventListener('resize', () => {
        const menu = document.getElementById('wrap-text-dropdown');
        if (menu && menu.style.display === 'block') closeMenu();
    });

    const api = {
        WRAP_MODES,
        WRAP_SIDES,
        DEFAULT_MARGIN,
        getWrapConfig,
        setWrapConfigOnElement,
        applyWrapToSelection,
        setWrapMode,
        stripWrapSpacers,
        hasActiveWrapWork,
        refreshPageTextWrap,
        scheduleRefresh,
        toggleMenu,
        closeMenu,
        syncUI,
        syncRibbonUI,
        getContextMenuHtml,
        getModeIconSvg,
        openLayoutOptionsModal,
        enterWrapPointsEdit,
        exitWrapPointsEdit,
        toggleWrapPointsEdit,
        resetWrapPoints,
        isEditingWrapPoints,
        renderWrapPointsOverlay
    };

    window.TextWrapEngine = api;
    window.toggleWrapTextMenu = toggleMenu;
})();
