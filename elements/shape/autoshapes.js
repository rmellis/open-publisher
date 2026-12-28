// OpenPublisher Parametric AutoShapes Engine (Milestone 1)
// Pixel-space SVG path builders, aspect-ratio-safe geometry, and yellow-diamond adjust handles.
(function installOpenPublisherAutoShapes() {
    'use strict';

    const CATEGORIES = [
        'Lines',
        'Basic Shapes',
        'Block Arrows',
        'Flowchart',
        'Stars & Banners',
        'Callouts'
    ];

    const RECENT_STORAGE_KEY = 'op_recent_shapes';
    const DEFAULT_STYLE_STORAGE_KEY = 'op_default_shape_style';
    const MAX_RECENT_SHAPES = 10;

    function clamp(val, min, max) {
        if (!Number.isFinite(val)) return min;
        return Math.max(min, Math.min(max, val));
    }

    function n(val) {
        if (!Number.isFinite(val)) return '0';
        return Number(val.toFixed(2)).toString();
    }

    function pt(x, y) {
        return `${n(x)},${n(y)}`;
    }

    function polyD(points, closed = true) {
        if (!points || points.length === 0) return '';
        let d = `M ${pt(points[0][0], points[0][1])}`;
        for (let i = 1; i < points.length; i++) {
            d += ` L ${pt(points[i][0], points[i][1])}`;
        }
        return closed ? `${d} Z` : d;
    }

    function rectD(x, y, w, h) {
        return `M ${pt(x, y)} H ${n(x + w)} V ${n(y + h)} H ${n(x)} Z`;
    }

    function roundedRectD(x, y, w, h, rx, ry) {
        const rxC = clamp(rx, 0, w / 2);
        const ryC = clamp(ry !== undefined ? ry : rx, 0, h / 2);
        if (rxC <= 0.05 || ryC <= 0.05) return rectD(x, y, w, h);
        const x1 = x;
        const y1 = y;
        const x2 = x + w;
        const y2 = y + h;
        return [
            `M ${pt(x1 + rxC, y1)}`,
            `H ${n(x2 - rxC)}`,
            `A ${n(rxC)},${n(ryC)} 0 0 1 ${pt(x2, y1 + ryC)}`,
            `V ${n(y2 - ryC)}`,
            `A ${n(rxC)},${n(ryC)} 0 0 1 ${pt(x2 - rxC, y2)}`,
            `H ${n(x1 + rxC)}`,
            `A ${n(rxC)},${n(ryC)} 0 0 1 ${pt(x1, y2 - ryC)}`,
            `V ${n(y1 + ryC)}`,
            `A ${n(rxC)},${n(ryC)} 0 0 1 ${pt(x1 + rxC, y1)}`,
            'Z'
        ].join(' ');
    }

    function ellipseD(cx, cy, rx, ry) {
        const rxc = Math.max(0.5, rx);
        const ryc = Math.max(0.5, ry);
        return `M ${pt(cx, cy - ryc)} A ${n(rxc)},${n(ryc)} 0 1 0 ${pt(cx, cy + ryc)} A ${n(rxc)},${n(ryc)} 0 1 0 ${pt(cx, cy - ryc)} Z`;
    }

    function ellipseHoleCCWD(cx, cy, rx, ry) {
        const rxc = Math.max(0.5, rx);
        const ryc = Math.max(0.5, ry);
        return `M ${pt(cx, cy - ryc)} A ${n(rxc)},${n(ryc)} 0 1 1 ${pt(cx, cy + ryc)} A ${n(rxc)},${n(ryc)} 0 1 1 ${pt(cx, cy - ryc)} Z`;
    }

    function regularPolygonD(w, h, sides, startAngleRad = -Math.PI / 2) {
        const cx = w / 2;
        const cy = h / 2;
        const rx = w / 2;
        const ry = h / 2;
        const pts = [];
        for (let i = 0; i < sides; i++) {
            const a = startAngleRad + (i * 2 * Math.PI) / sides;
            pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
        }
        return polyD(pts, true);
    }

    function starD(w, h, pointsCount, innerRatio) {
        const cx = w / 2;
        const cy = h / 2;
        const rx = w / 2;
        const ry = h / 2;
        const ir = clamp(innerRatio, 0.08, 0.92);
        const pts = [];
        const total = pointsCount * 2;
        for (let i = 0; i < total; i++) {
            const a = -Math.PI / 2 + (i * Math.PI) / pointsCount;
            const mult = (i % 2 === 0) ? 1 : ir;
            pts.push([cx + rx * mult * Math.cos(a), cy + ry * mult * Math.sin(a)]);
        }
        return polyD(pts, true);
    }

    function angleToEllipsePoint(cx, cy, rx, ry, deg) {
        const rad = (deg * Math.PI) / 180;
        return { x: cx + rx * Math.cos(rad), y: cy + ry * Math.sin(rad), rad };
    }

    function normalizeAngleDeg(deg) {
        let d = deg % 360;
        if (d > 180) d -= 360;
        if (d <= -180) d += 360;
        return d;
    }

    function sweepDeltaDeg(startDeg, endDeg) {
        let diff = (endDeg - startDeg) % 360;
        if (diff <= 0) diff += 360;
        return diff;
    }

    function projectPointOntoAngle(lx, ly, w, h) {
        const cx = w / 2;
        const cy = h / 2;
        const rx = Math.max(1, w / 2);
        const ry = Math.max(1, h / 2);
        const rad = Math.atan2((ly - cy) / ry, (lx - cx) / rx);
        return Math.round((rad * 180) / Math.PI);
    }

    function openArrowheadD(tipX, tipY, ux, uy, len, halfSpread) {
        const bx = tipX - ux * len;
        const by = tipY - uy * len;
        const px = -uy * halfSpread;
        const py = ux * halfSpread;
        return `M ${pt(bx + px, by + py)} L ${pt(tipX, tipY)} L ${pt(bx - px, by - py)}`;
    }

    // Scale a normalized 0..100 SVG path string cleanly into 0..w x 0..h
    function scalePath100(segments, w, h) {
        const sx = w / 100;
        const sy = h / 100;
        return segments.map(seg => {
            const cmd = seg[0];
            if (cmd === 'M' || cmd === 'L') {
                return `${cmd} ${pt(seg[1] * sx, seg[2] * sy)}`;
            }
            if (cmd === 'C') {
                return `C ${pt(seg[1] * sx, seg[2] * sy)} ${pt(seg[3] * sx, seg[4] * sy)} ${pt(seg[5] * sx, seg[6] * sy)}`;
            }
            if (cmd === 'Q') {
                return `Q ${pt(seg[1] * sx, seg[2] * sy)} ${pt(seg[3] * sx, seg[4] * sy)}`;
            }
            if (cmd === 'A') {
                return `A ${pt(seg[1] * sx, seg[2] * sy)} ${seg[3]} ${seg[4]} ${seg[5]} ${pt(seg[6] * sx, seg[7] * sy)}`;
            }
            if (cmd === 'Z') return 'Z';
            return '';
        }).join(' ');
    }

    function makeBlockArrowSpec(id, name, msospt, dir, defaultSize) {
        return {
            id,
            name,
            category: 'Block Arrows',
            msospt,
            defaults: [0.25, 0.35],
            defaultSize,
            build(w, h, adj) {
                const shaftInset = clamp(adj[0], 0.04, 0.46);
                const headLenRatio = clamp(adj[1], 0.08, 0.92);
                if (dir === 'right' || dir === 'left') {
                    const hl = clamp(headLenRatio * w, 6, Math.max(8, w - 4));
                    const sy1 = shaftInset * h;
                    const sy2 = h - sy1;
                    let d;
                    let hx;
                    if (dir === 'right') {
                        hx = w - hl;
                        d = polyD([[0, sy1], [hx, sy1], [hx, 0], [w, h / 2], [hx, h], [hx, sy2], [0, sy2]]);
                        return { path: d, textRect: { x: 4, y: sy1, w: Math.max(10, hx - 4), h: sy2 - sy1 } };
                    } else {
                        hx = hl;
                        d = polyD([[w, sy1], [hx, sy1], [hx, 0], [0, h / 2], [hx, h], [hx, sy2], [w, sy2]]);
                        return { path: d, textRect: { x: hx, y: sy1, w: Math.max(10, w - hx - 4), h: sy2 - sy1 } };
                    }
                } else {
                    const hl = clamp(headLenRatio * h, 6, Math.max(8, h - 4));
                    const sx1 = shaftInset * w;
                    const sx2 = w - sx1;
                    let d;
                    let hy;
                    if (dir === 'down') {
                        hy = h - hl;
                        d = polyD([[sx1, 0], [sx2, 0], [sx2, hy], [w, hy], [w / 2, h], [0, hy], [sx1, hy]]);
                        return { path: d, textRect: { x: sx1, y: 4, w: sx2 - sx1, h: Math.max(10, hy - 4) } };
                    } else {
                        hy = hl;
                        d = polyD([[sx1, h], [sx2, h], [sx2, hy], [w, hy], [w / 2, 0], [0, hy], [sx1, hy]]);
                        return { path: d, textRect: { x: sx1, y: hy, w: sx2 - sx1, h: Math.max(10, h - hy - 4) } };
                    }
                }
            },
            getHandles(w, h, adj) {
                const shaftInset = clamp(adj[0], 0.04, 0.46);
                const headLenRatio = clamp(adj[1], 0.08, 0.92);
                if (dir === 'right') {
                    const hx = w - headLenRatio * w;
                    return [
                        { x: 0, y: shaftInset * h, cursor: 'ns-resize', label: 'Shaft Thickness' },
                        { x: hx, y: h / 2, cursor: 'ew-resize', label: 'Head Length' }
                    ];
                }
                if (dir === 'left') {
                    const hx = headLenRatio * w;
                    return [
                        { x: w, y: shaftInset * h, cursor: 'ns-resize', label: 'Shaft Thickness' },
                        { x: hx, y: h / 2, cursor: 'ew-resize', label: 'Head Length' }
                    ];
                }
                if (dir === 'down') {
                    const hy = h - headLenRatio * h;
                    return [
                        { x: shaftInset * w, y: 0, cursor: 'ew-resize', label: 'Shaft Thickness' },
                        { x: w / 2, y: hy, cursor: 'ns-resize', label: 'Head Length' }
                    ];
                }
                const hy = headLenRatio * h;
                return [
                    { x: shaftInset * w, y: h, cursor: 'ew-resize', label: 'Shaft Thickness' },
                    { x: w / 2, y: hy, cursor: 'ns-resize', label: 'Head Length' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const next = adj.slice();
                if (dir === 'right' || dir === 'left') {
                    if (idx === 0) next[0] = clamp(ly / Math.max(1, h), 0.04, 0.46);
                    else next[1] = clamp((dir === 'right' ? (w - lx) : lx) / Math.max(1, w), 0.08, 0.92);
                } else {
                    if (idx === 0) next[0] = clamp(lx / Math.max(1, w), 0.04, 0.46);
                    else next[1] = clamp((dir === 'down' ? (h - ly) : ly) / Math.max(1, h), 0.08, 0.92);
                }
                return next;
            }
        };
    }

    function makeStarSpec(id, name, pointsCount, defaultInnerRatio) {
        return {
            id,
            name,
            category: 'Stars & Banners',
            defaults: [defaultInnerRatio],
            defaultSize: { w: 120, h: 120 },
            build(w, h, adj) {
                const ir = clamp(adj[0], 0.08, 0.92);
                return {
                    path: starD(w, h, pointsCount, ir),
                    textRect: { x: w * 0.25, y: h * 0.28, w: w * 0.5, h: h * 0.44 }
                };
            },
            getHandles(w, h, adj) {
                const ir = clamp(adj[0], 0.08, 0.92);
                const a = -Math.PI / 2 + Math.PI / pointsCount;
                return [{
                    x: w / 2 + (w / 2) * ir * Math.cos(a),
                    y: h / 2 + (h / 2) * ir * Math.sin(a),
                    cursor: 'move',
                    label: 'Point Depth'
                }];
            },
            applyHandle(idx, lx, ly, w, h) {
                const dx = (lx - w / 2) / Math.max(1, w / 2);
                const dy = (ly - h / 2) / Math.max(1, h / 2);
                const r = Math.sqrt(dx * dx + dy * dy);
                return [clamp(r, 0.08, 0.92)];
            }
        };
    }

    function calloutAnchorOnRect(w, h, cx, cy, tx, ty) {
        const dx = tx - cx;
        const dy = ty - cy;
        if (Math.abs(dy) >= Math.abs(dx) * (h / Math.max(1, w))) {
            return dy >= 0 ? 'bottom' : 'top';
        }
        return dx >= 0 ? 'right' : 'left';
    }

    function parseEndpointAttr(raw, defX, defY) {
        if (raw && typeof raw === 'string') {
            const parts = raw.split(',').map(v => parseFloat(v));
            if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
                return [clamp(parts[0], 0, 1), clamp(parts[1], 0, 1)];
            }
        }
        return [defX, defY];
    }

    function parseConnRefAttr(raw) {
        if (!raw || typeof raw !== 'string') return null;
        const idx = raw.lastIndexOf(':');
        if (idx <= 0) return null;
        const uid = raw.slice(0, idx);
        const side = raw.slice(idx + 1);
        if (!uid || !['top', 'right', 'bottom', 'left'].includes(side)) return null;
        return { uid, side };
    }

    function buildArrowheadGeometry(tipX, tipY, dirX, dirY, style, strokeWidth, strokeColor) {
        if (!style || style === 'none') return { inset: 0, extra: null };
        const mag = Math.hypot(dirX, dirY) || 1;
        const ux = dirX / mag;
        const uy = dirY / mag;
        const px = -uy;
        const py = ux;
        const sw = Math.max(1, parseFloat(strokeWidth) || 2);
        const headLen = clamp(sw * 3.2 + 6, 9, 34);
        const halfW = headLen * 0.48;
        const col = strokeColor && strokeColor !== 'none' && strokeColor !== 'transparent' ? strokeColor : '#2C3E50';

        if (style === 'triangle') {
            const bx = tipX - ux * headLen;
            const by = tipY - uy * headLen;
            const w1x = bx + px * halfW;
            const w1y = by + py * halfW;
            const w2x = bx - px * halfW;
            const w2y = by - py * halfW;
            return {
                inset: headLen * 0.72,
                extra: {
                    d: polyD([[tipX, tipY], [w1x, w1y], [w2x, w2y]]),
                    fill: col,
                    stroke: 'none',
                    strokeWidth: '0'
                }
            };
        }
        if (style === 'diamond') {
            const midX = tipX - ux * (headLen * 0.55);
            const midY = tipY - uy * (headLen * 0.55);
            const backX = tipX - ux * (headLen * 1.1);
            const backY = tipY - uy * (headLen * 1.1);
            const s1x = midX + px * (halfW * 0.85);
            const s1y = midY + py * (halfW * 0.85);
            const s2x = midX - px * (halfW * 0.85);
            const s2y = midY - py * (halfW * 0.85);
            return {
                inset: headLen * 0.85,
                extra: {
                    d: polyD([[tipX, tipY], [s1x, s1y], [backX, backY], [s2x, s2y]]),
                    fill: col,
                    stroke: 'none',
                    strokeWidth: '0'
                }
            };
        }
        if (style === 'circle') {
            const r = headLen * 0.32;
            const cx = tipX - ux * r;
            const cy = tipY - uy * r;
            return {
                inset: r * 1.4,
                extra: {
                    d: ellipseD(cx, cy, r, r),
                    fill: col,
                    stroke: 'none',
                    strokeWidth: '0'
                }
            };
        }
        if (style === 'open') {
            const bx = tipX - ux * (headLen * 0.85);
            const by = tipY - uy * (headLen * 0.85);
            const w1x = bx + px * (halfW * 0.95);
            const w1y = by + py * (halfW * 0.95);
            const w2x = bx - px * (halfW * 0.95);
            const w2y = by - py * (halfW * 0.95);
            const innerTipX = tipX - ux * (sw * 0.35);
            const innerTipY = tipY - uy * (sw * 0.35);
            return {
                inset: sw * 0.55,
                extra: {
                    d: `M ${pt(w1x, w1y)} L ${pt(innerTipX, innerTipY)} L ${pt(w2x, w2y)}`,
                    fill: 'none',
                    linecap: 'round',
                    linejoin: 'round'
                }
            };
        }
        return { inset: 0, extra: null };
    }

    function resolveConnectorSideMode(sideStart, sideEnd, dx, dy) {
        if (sideStart === 'left' || sideStart === 'right') return 'h';
        if (sideStart === 'top' || sideStart === 'bottom') return 'v';
        if (sideEnd === 'left' || sideEnd === 'right') return 'h';
        if (sideEnd === 'top' || sideEnd === 'bottom') return 'v';
        return Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v';
    }

    function buildConnectorShape(spec, w, h, adjusts, ctx) {
        const c = ctx || {};
        const defP1 = (spec.defaultEndpoints && spec.defaultEndpoints[0]) || [0, 0.5];
        const defP2 = (spec.defaultEndpoints && spec.defaultEndpoints[1]) || [1, 0.5];
        const p1Norm = Array.isArray(c.p1) ? c.p1 : defP1;
        const p2Norm = Array.isArray(c.p2) ? c.p2 : defP2;
        const x1 = clamp(p1Norm[0], 0, 1) * w;
        const y1 = clamp(p1Norm[1], 0, 1) * h;
        const x2 = clamp(p2Norm[0], 0, 1) * w;
        const y2 = clamp(p2Norm[1], 0, 1) * h;

        const sw = Math.max(1, parseFloat(c.strokeWidth) || 3);
        const sCol = c.strokeColor || '#2C3E50';
        const defArr = spec.defaultArrows || ['none', 'none'];
        const startArr = c.startArrow !== undefined ? c.startArrow : defArr[0];
        const endArr = c.endArrow !== undefined ? c.endArrow : defArr[1];

        const dx = x2 - x1;
        const dy = y2 - y1;
        const totalDist = Math.hypot(dx, dy);

        let sx = 1;
        let sy = 0;
        let ex = 1;
        let ey = 0;
        let mode = 'straight';
        let bendVal = 0.5;
        let axisMode = resolveConnectorSideMode(c.connStartSide, c.connEndSide, dx, dy);

        if (spec.id === 'line-elbow') {
            mode = 'elbow';
            bendVal = clamp((adjusts && adjusts[0] !== undefined) ? adjusts[0] : 0.5, 0.05, 0.95);
            if (axisMode === 'h') {
                const bx = x1 + dx * bendVal;
                const sdx = bx - x1;
                const edx = x2 - bx;
                sx = Math.abs(sdx) > 0.5 ? Math.sign(sdx) : (Math.abs(dx) > 0.5 ? Math.sign(dx) : 1);
                sy = Math.abs(sdx) > 0.5 ? 0 : (Math.abs(dy) > 0.5 ? Math.sign(dy) : 0);
                ex = Math.abs(edx) > 0.5 ? Math.sign(edx) : (Math.abs(dy) > 0.5 ? 0 : 1);
                ey = Math.abs(edx) > 0.5 ? 0 : (Math.abs(dy) > 0.5 ? Math.sign(dy) : 0);
            } else {
                const by = y1 + dy * bendVal;
                const sdy = by - y1;
                const edy = y2 - by;
                sx = Math.abs(sdy) > 0.5 ? 0 : (Math.abs(dx) > 0.5 ? Math.sign(dx) : 1);
                sy = Math.abs(sdy) > 0.5 ? Math.sign(sdy) : 0;
                ex = Math.abs(edy) > 0.5 ? 0 : (Math.abs(dx) > 0.5 ? Math.sign(dx) : 1);
                ey = Math.abs(edy) > 0.5 ? Math.sign(edy) : 0;
            }
        } else if (spec.id === 'line-curved') {
            mode = 'curved';
            bendVal = clamp((adjusts && adjusts[0] !== undefined) ? adjusts[0] : 0.5, 0.15, 0.85);
            if (axisMode === 'h') {
                const sign = Math.abs(dx) > 0.5 ? Math.sign(dx) : 1;
                sx = sign; sy = 0; ex = sign; ey = 0;
            } else {
                const sign = Math.abs(dy) > 0.5 ? Math.sign(dy) : 1;
                sx = 0; sy = sign; ex = 0; ey = sign;
            }
        } else {
            if (totalDist > 0.01) {
                sx = dx / totalDist;
                sy = dy / totalDist;
                ex = sx;
                ey = sy;
            }
        }

        const startHead = buildArrowheadGeometry(x1, y1, -sx, -sy, startArr, sw, sCol);
        const endHead = buildArrowheadGeometry(x2, y2, ex, ey, endArr, sw, sCol);

        const maxInsetRatio = totalDist > 1 ? Math.min(1, (totalDist * 0.42) / Math.max(1, startHead.inset + endHead.inset)) : 0;
        const inset1 = Math.min(startHead.inset, startHead.inset * maxInsetRatio);
        const inset2 = Math.min(endHead.inset, endHead.inset * maxInsetRatio);

        const lx1 = x1 + sx * inset1;
        const ly1 = y1 + sy * inset1;
        const lx2 = x2 - ex * inset2;
        const ly2 = y2 - ey * inset2;

        let mainPath = '';
        if (mode === 'elbow') {
            if (axisMode === 'h') {
                const bx = x1 + dx * bendVal;
                mainPath = `M ${pt(lx1, ly1)} H ${n(bx)} V ${n(y2)} H ${n(lx2)}`;
            } else {
                const by = y1 + dy * bendVal;
                mainPath = `M ${pt(lx1, ly1)} V ${n(by)} H ${n(x2)} V ${n(ly2)}`;
            }
        } else if (mode === 'curved') {
            if (axisMode === 'h') {
                const cx = x1 + dx * bendVal;
                mainPath = `M ${pt(lx1, ly1)} C ${pt(cx, ly1)} ${pt(cx, ly2)} ${pt(lx2, ly2)}`;
            } else {
                const cy = y1 + dy * bendVal;
                mainPath = `M ${pt(lx1, ly1)} C ${pt(lx1, cy)} ${pt(lx2, cy)} ${pt(lx2, ly2)}`;
            }
        } else {
            mainPath = `M ${pt(lx1, ly1)} L ${pt(lx2, ly2)}`;
        }

        const extras = [];
        if (startHead.extra) extras.push(startHead.extra);
        if (endHead.extra) extras.push(endHead.extra);

        return {
            path: mainPath,
            extraPaths: extras,
            textRect: { x: 0, y: 0, w, h }
        };
    }

    // Core Shape Definitions
    const SHAPE_LIST = [
        // ================= 1. LINES (Smart Connectors) =================
        {
            id: 'line-straight',
            name: 'Straight Line',
            category: 'Lines',
            msospt: 20,
            isOpenLine: true,
            isConnector: true,
            defaultArrows: ['none', 'none'],
            defaultEndpoints: [[0, 0.5], [1, 0.5]],
            defaults: [],
            defaultSize: { w: 160, h: 40 },
            build(w, h, adj, ctx) {
                return buildConnectorShape(this, w, h, adj, ctx);
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'line-arrow',
            name: 'Single Arrow Line',
            category: 'Lines',
            msospt: 20,
            isOpenLine: true,
            isConnector: true,
            defaultArrows: ['none', 'triangle'],
            defaultEndpoints: [[0, 0.5], [1, 0.5]],
            defaults: [],
            defaultSize: { w: 160, h: 40 },
            build(w, h, adj, ctx) {
                return buildConnectorShape(this, w, h, adj, ctx);
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'line-double-arrow',
            name: 'Double Arrow Line',
            category: 'Lines',
            msospt: 20,
            isOpenLine: true,
            isConnector: true,
            defaultArrows: ['triangle', 'triangle'],
            defaultEndpoints: [[0, 0.5], [1, 0.5]],
            defaults: [],
            defaultSize: { w: 160, h: 40 },
            build(w, h, adj, ctx) {
                return buildConnectorShape(this, w, h, adj, ctx);
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'line-diagonal',
            name: 'Diagonal Line',
            category: 'Lines',
            msospt: 20,
            isOpenLine: true,
            isConnector: true,
            defaultArrows: ['none', 'none'],
            defaultEndpoints: [[0, 0], [1, 1]],
            defaults: [],
            defaultSize: { w: 140, h: 100 },
            build(w, h, adj, ctx) {
                return buildConnectorShape(this, w, h, adj, ctx);
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'line-elbow',
            name: 'Elbow Connector',
            category: 'Lines',
            msospt: 34,
            isOpenLine: true,
            isConnector: true,
            defaultArrows: ['none', 'none'],
            defaultEndpoints: [[0, 0], [1, 1]],
            defaults: [0.5],
            defaultSize: { w: 140, h: 100 },
            build(w, h, adj, ctx) {
                return buildConnectorShape(this, w, h, adj, ctx);
            },
            getHandles(w, h, adj, ctx) {
                const c = ctx || {};
                const p1 = Array.isArray(c.p1) ? c.p1 : [0, 0];
                const p2 = Array.isArray(c.p2) ? c.p2 : [1, 1];
                const x1 = p1[0] * w, y1 = p1[1] * h;
                const x2 = p2[0] * w, y2 = p2[1] * h;
                const t = clamp(adj[0], 0.05, 0.95);
                const axisMode = resolveConnectorSideMode(c.connStartSide, c.connEndSide, x2 - x1, y2 - y1);
                if (axisMode === 'h') {
                    return [{ x: x1 + (x2 - x1) * t, y: (y1 + y2) / 2, cursor: 'ew-resize', label: 'Bend Position' }];
                }
                return [{ x: (x1 + x2) / 2, y: y1 + (y2 - y1) * t, cursor: 'ns-resize', label: 'Bend Position' }];
            },
            applyHandle(idx, lx, ly, w, h, adj, ctx) {
                const c = ctx || {};
                const p1 = Array.isArray(c.p1) ? c.p1 : [0, 0];
                const p2 = Array.isArray(c.p2) ? c.p2 : [1, 1];
                const x1 = p1[0] * w, y1 = p1[1] * h;
                const x2 = p2[0] * w, y2 = p2[1] * h;
                const axisMode = resolveConnectorSideMode(c.connStartSide, c.connEndSide, x2 - x1, y2 - y1);
                if (axisMode === 'h') {
                    const span = x2 - x1;
                    if (Math.abs(span) < 1) return [0.5];
                    return [clamp((lx - x1) / span, 0.05, 0.95)];
                }
                const spanY = y2 - y1;
                if (Math.abs(spanY) < 1) return [0.5];
                return [clamp((ly - y1) / spanY, 0.05, 0.95)];
            }
        },
        {
            id: 'line-curved',
            name: 'Curved Connector',
            category: 'Lines',
            msospt: 38,
            isOpenLine: true,
            isConnector: true,
            defaultArrows: ['none', 'none'],
            defaultEndpoints: [[0, 0], [1, 1]],
            defaults: [0.5],
            defaultSize: { w: 140, h: 100 },
            build(w, h, adj, ctx) {
                return buildConnectorShape(this, w, h, adj, ctx);
            },
            getHandles(w, h, adj, ctx) {
                const c = ctx || {};
                const p1 = Array.isArray(c.p1) ? c.p1 : [0, 0];
                const p2 = Array.isArray(c.p2) ? c.p2 : [1, 1];
                const x1 = p1[0] * w, y1 = p1[1] * h;
                const x2 = p2[0] * w, y2 = p2[1] * h;
                const t = clamp(adj[0], 0.15, 0.85);
                const axisMode = resolveConnectorSideMode(c.connStartSide, c.connEndSide, x2 - x1, y2 - y1);
                if (axisMode === 'h') {
                    return [{ x: x1 + (x2 - x1) * t, y: (y1 + y2) / 2, cursor: 'ew-resize', label: 'Curve Offset' }];
                }
                return [{ x: (x1 + x2) / 2, y: y1 + (y2 - y1) * t, cursor: 'ns-resize', label: 'Curve Offset' }];
            },
            applyHandle(idx, lx, ly, w, h, adj, ctx) {
                const c = ctx || {};
                const p1 = Array.isArray(c.p1) ? c.p1 : [0, 0];
                const p2 = Array.isArray(c.p2) ? c.p2 : [1, 1];
                const x1 = p1[0] * w, y1 = p1[1] * h;
                const x2 = p2[0] * w, y2 = p2[1] * h;
                const axisMode = resolveConnectorSideMode(c.connStartSide, c.connEndSide, x2 - x1, y2 - y1);
                if (axisMode === 'h') {
                    const span = x2 - x1;
                    if (Math.abs(span) < 1) return [0.5];
                    return [clamp((lx - x1) / span, 0.15, 0.85)];
                }
                const spanY = y2 - y1;
                if (Math.abs(spanY) < 1) return [0.5];
                return [clamp((ly - y1) / spanY, 0.15, 0.85)];
            }
        },

        // ================= 2. BASIC SHAPES =================
        {
            id: 'rect',
            name: 'Rectangle',
            category: 'Basic Shapes',
            msospt: 1,
            defaults: [],
            defaultSize: { w: 140, h: 100 },
            build(w, h) {
                return { path: rectD(0, 0, w, h), textRect: { x: 8, y: 6, w: Math.max(10, w - 16), h: Math.max(10, h - 12) } };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'rounded-rect',
            name: 'Rounded Rectangle',
            category: 'Basic Shapes',
            msospt: 5,
            defaults: [0.25],
            defaultSize: { w: 140, h: 100 },
            build(w, h, adj) {
                const maxR = Math.min(w, h) / 2;
                const r = clamp(adj[0], 0, 1) * maxR;
                const pad = Math.max(6, Math.round(r * 0.35));
                return {
                    path: roundedRectD(0, 0, w, h, r, r),
                    textRect: { x: pad, y: Math.min(pad, h * 0.2), w: Math.max(10, w - pad * 2), h: Math.max(10, h - pad * 2) }
                };
            },
            getHandles(w, h, adj) {
                const maxR = Math.min(w, h) / 2;
                const r = clamp(adj[0], 0, 1) * maxR;
                return [{ x: r, y: 0, cursor: 'ew-resize', label: 'Corner Radius' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                const maxR = Math.max(1, Math.min(w, h) / 2);
                return [clamp(lx / maxR, 0, 1)];
            }
        },
        {
            id: 'snip-single-rect',
            name: 'Snip Single Corner Rectangle',
            category: 'Basic Shapes',
            defaults: [0.2],
            defaultSize: { w: 140, h: 100 },
            build(w, h, adj) {
                const s = clamp(adj[0], 0, 0.5) * Math.min(w, h);
                const trY = Math.min(Math.max(4, h - 10), Math.max(6, s * 0.4));
                return {
                    path: polyD([[0, 0], [w - s, 0], [w, s], [w, h], [0, h]]),
                    textRect: { x: 8, y: trY, w: Math.max(8, w - 16), h: Math.max(6, h - trY - 6) }
                };
            },
            getHandles(w, h, adj) {
                const s = clamp(adj[0], 0, 0.5) * Math.min(w, h);
                return [{ x: w - s, y: 0, cursor: 'ew-resize', label: 'Snip Size' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                const minD = Math.max(1, Math.min(w, h));
                return [clamp((w - lx) / minD, 0, 0.5)];
            }
        },
        {
            id: 'snip-same-side-rect',
            name: 'Snip Same Side Corner Rectangle',
            category: 'Basic Shapes',
            defaults: [0.2],
            defaultSize: { w: 140, h: 100 },
            build(w, h, adj) {
                const s = clamp(adj[0], 0, 0.5) * Math.min(w, h);
                const trY = Math.min(Math.max(4, h - 10), Math.max(6, s * 0.5));
                return {
                    path: polyD([[s, 0], [w - s, 0], [w, s], [w, h], [0, h], [0, s]]),
                    textRect: { x: 8, y: trY, w: Math.max(8, w - 16), h: Math.max(6, h - trY - 6) }
                };
            },
            getHandles(w, h, adj) {
                const s = clamp(adj[0], 0, 0.5) * Math.min(w, h);
                return [{ x: s, y: 0, cursor: 'ew-resize', label: 'Snip Size' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                const minD = Math.max(1, Math.min(w, h));
                return [clamp(lx / minD, 0, 0.5)];
            }
        },
        {
            id: 'snip-diagonal-rect',
            name: 'Snip Diagonal Corner Rectangle',
            category: 'Basic Shapes',
            defaults: [0.2, 0.2],
            defaultSize: { w: 140, h: 100 },
            build(w, h, adj) {
                const minD = Math.min(w, h);
                const s1 = clamp(adj[0], 0, 0.5) * minD;
                const s2 = clamp(adj[1], 0, 0.5) * minD;
                const trX = Math.min(Math.max(4, w - 12), Math.max(8, s1 * 0.5));
                const trR = Math.max(8, s2 * 0.5);
                return {
                    path: polyD([[s1, 0], [w, 0], [w, h - s2], [w - s2, h], [0, h], [0, s1]]),
                    textRect: { x: trX, y: 8, w: Math.max(8, w - trX - trR), h: Math.max(8, h - 16) }
                };
            },
            getHandles(w, h, adj) {
                const minD = Math.min(w, h);
                return [
                    { x: clamp(adj[0], 0, 0.5) * minD, y: 0, cursor: 'ew-resize', label: 'Top-Left Snip' },
                    { x: w - clamp(adj[1], 0, 0.5) * minD, y: h, cursor: 'ew-resize', label: 'Bottom-Right Snip' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const minD = Math.max(1, Math.min(w, h));
                const next = adj.slice();
                if (idx === 0) next[0] = clamp(lx / minD, 0, 0.5);
                else next[1] = clamp((w - lx) / minD, 0, 0.5);
                return next;
            }
        },
        {
            id: 'snip-round-rect',
            name: 'Snip and Round Single Corner',
            category: 'Basic Shapes',
            defaults: [0.22, 0.22],
            defaultSize: { w: 140, h: 100 },
            build(w, h, adj) {
                const minD = Math.min(w, h);
                const r = clamp(adj[0], 0, 0.5) * minD;
                const s = clamp(adj[1], 0, 0.5) * minD;
                const d = [
                    `M ${pt(r, 0)}`,
                    `H ${n(w - s)}`,
                    `L ${pt(w, s)}`,
                    `V ${n(h)}`,
                    `H 0`,
                    `V ${n(r)}`,
                    r > 0.05 ? `A ${n(r)},${n(r)} 0 0 1 ${pt(r, 0)}` : `L ${pt(0, 0)}`,
                    'Z'
                ].join(' ');
                return { path: d, textRect: { x: 8, y: 8, w: Math.max(10, w - 16), h: Math.max(10, h - 16) } };
            },
            getHandles(w, h, adj) {
                const minD = Math.min(w, h);
                return [
                    { x: clamp(adj[0], 0, 0.5) * minD, y: 0, cursor: 'ew-resize', label: 'Round Corner' },
                    { x: w - clamp(adj[1], 0, 0.5) * minD, y: 0, cursor: 'ew-resize', label: 'Snip Corner' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const minD = Math.max(1, Math.min(w, h));
                const next = adj.slice();
                if (idx === 0) next[0] = clamp(lx / minD, 0, 0.5);
                else next[1] = clamp((w - lx) / minD, 0, 0.5);
                return next;
            }
        },
        {
            id: 'oval',
            name: 'Oval',
            category: 'Basic Shapes',
            msospt: 3,
            defaults: [],
            defaultSize: { w: 120, h: 120 },
            build(w, h) {
                return {
                    path: ellipseD(w / 2, h / 2, w / 2, h / 2),
                    textRect: { x: w * 0.16, y: h * 0.16, w: w * 0.68, h: h * 0.68 }
                };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'triangle-iso',
            name: 'Isosceles Triangle',
            category: 'Basic Shapes',
            msospt: 7,
            defaults: [0.5],
            defaultSize: { w: 120, h: 110 },
            build(w, h, adj) {
                const ax = clamp(adj[0], 0, 1) * w;
                return {
                    path: polyD([[ax, 0], [w, h], [0, h]]),
                    textRect: { x: w * 0.25, y: h * 0.45, w: w * 0.5, h: h * 0.48 }
                };
            },
            getHandles(w, h, adj) {
                return [{ x: clamp(adj[0], 0, 1) * w, y: 0, cursor: 'ew-resize', label: 'Apex Position' }];
            },
            applyHandle(idx, lx, ly, w) {
                return [clamp(lx / Math.max(1, w), 0, 1)];
            }
        },
        {
            id: 'triangle-right',
            name: 'Right Triangle',
            category: 'Basic Shapes',
            msospt: 6,
            defaults: [],
            defaultSize: { w: 120, h: 110 },
            build(w, h) {
                return {
                    path: polyD([[0, 0], [w, h], [0, h]]),
                    textRect: { x: 8, y: h * 0.48, w: w * 0.48, h: h * 0.45 }
                };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'parallelogram',
            name: 'Parallelogram',
            category: 'Basic Shapes',
            msospt: 7,
            defaults: [0.2],
            defaultSize: { w: 150, h: 100 },
            build(w, h, adj) {
                const sk = clamp(adj[0], 0, 0.5) * w;
                return {
                    path: polyD([[sk, 0], [w, 0], [w - sk, h], [0, h]]),
                    textRect: { x: sk + 6, y: 8, w: Math.max(12, w - 2 * sk - 12), h: Math.max(12, h - 16) }
                };
            },
            getHandles(w, h, adj) {
                return [{ x: clamp(adj[0], 0, 0.5) * w, y: 0, cursor: 'ew-resize', label: 'Slant Angle' }];
            },
            applyHandle(idx, lx, ly, w) {
                return [clamp(lx / Math.max(1, w), 0, 0.5)];
            }
        },
        {
            id: 'trapezoid',
            name: 'Trapezoid',
            category: 'Basic Shapes',
            msospt: 8,
            defaults: [0.2],
            defaultSize: { w: 150, h: 100 },
            build(w, h, adj) {
                const inset = clamp(adj[0], 0, 0.48) * w;
                return {
                    path: polyD([[inset, 0], [w - inset, 0], [w, h], [0, h]]),
                    textRect: { x: inset + 4, y: 8, w: Math.max(12, w - 2 * inset - 8), h: Math.max(12, h - 16) }
                };
            },
            getHandles(w, h, adj) {
                return [{ x: clamp(adj[0], 0, 0.48) * w, y: 0, cursor: 'ew-resize', label: 'Top Width' }];
            },
            applyHandle(idx, lx, ly, w) {
                return [clamp(lx / Math.max(1, w), 0, 0.48)];
            }
        },
        {
            id: 'diamond',
            name: 'Diamond',
            category: 'Basic Shapes',
            msospt: 4,
            defaults: [],
            defaultSize: { w: 120, h: 120 },
            build(w, h) {
                return {
                    path: polyD([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]),
                    textRect: { x: w * 0.25, y: h * 0.25, w: w * 0.5, h: h * 0.5 }
                };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'pentagon-regular',
            name: 'Regular Pentagon',
            category: 'Basic Shapes',
            msospt: 56,
            defaults: [],
            defaultSize: { w: 120, h: 120 },
            build(w, h) {
                return {
                    path: regularPolygonD(w, h, 5),
                    textRect: { x: w * 0.22, y: h * 0.28, w: w * 0.56, h: h * 0.5 }
                };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'hexagon',
            name: 'Hexagon',
            category: 'Basic Shapes',
            msospt: 9,
            defaults: [0.22],
            defaultSize: { w: 130, h: 115 },
            build(w, h, adj) {
                const inset = clamp(adj[0], 0, 0.48) * w;
                return {
                    path: polyD([[inset, 0], [w - inset, 0], [w, h / 2], [w - inset, h], [inset, h], [0, h / 2]]),
                    textRect: { x: inset, y: 8, w: Math.max(12, w - 2 * inset), h: Math.max(12, h - 16) }
                };
            },
            getHandles(w, h, adj) {
                return [{ x: clamp(adj[0], 0, 0.48) * w, y: 0, cursor: 'ew-resize', label: 'Side Angle' }];
            },
            applyHandle(idx, lx, ly, w) {
                return [clamp(lx / Math.max(1, w), 0, 0.48)];
            }
        },
        {
            id: 'octagon',
            name: 'Octagon',
            category: 'Basic Shapes',
            msospt: 10,
            defaults: [0.29],
            defaultSize: { w: 120, h: 120 },
            build(w, h, adj) {
                const b = clamp(adj[0], 0, 0.48) * Math.min(w, h);
                return {
                    path: polyD([[b, 0], [w - b, 0], [w, b], [w, h - b], [w - b, h], [b, h], [0, h - b], [0, b]]),
                    textRect: { x: b * 0.7, y: b * 0.7, w: Math.max(12, w - b * 1.4), h: Math.max(12, h - b * 1.4) }
                };
            },
            getHandles(w, h, adj) {
                const b = clamp(adj[0], 0, 0.48) * Math.min(w, h);
                return [{ x: b, y: 0, cursor: 'ew-resize', label: 'Corner Bevel' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                return [clamp(lx / Math.max(1, Math.min(w, h)), 0, 0.48)];
            }
        },
        {
            id: 'cross',
            name: 'Cross',
            category: 'Basic Shapes',
            msospt: 11,
            defaults: [0.28],
            defaultSize: { w: 120, h: 120 },
            build(w, h, adj) {
                const d = clamp(adj[0], 0.05, 0.48) * Math.min(w, h);
                return {
                    path: polyD([
                        [d, 0], [w - d, 0], [w - d, d], [w, d],
                        [w, h - d], [w - d, h - d], [w - d, h], [d, h],
                        [d, h - d], [0, h - d], [0, d], [d, d]
                    ]),
                    textRect: { x: d, y: d, w: Math.max(10, w - 2 * d), h: Math.max(10, h - 2 * d) }
                };
            },
            getHandles(w, h, adj) {
                return [{ x: clamp(adj[0], 0.05, 0.48) * Math.min(w, h), y: 0, cursor: 'ew-resize', label: 'Arm Thickness' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                return [clamp(lx / Math.max(1, Math.min(w, h)), 0.05, 0.48)];
            }
        },
        {
            id: 'frame',
            name: 'Frame',
            category: 'Basic Shapes',
            defaults: [0.16],
            defaultSize: { w: 140, h: 100 },
            build(w, h, adj) {
                const t = clamp(adj[0], 0.04, 0.46) * Math.min(w, h);
                const outer = rectD(0, 0, w, h);
                const inner = `M ${pt(t, t)} V ${n(h - t)} H ${n(w - t)} V ${n(t)} Z`;
                return {
                    path: `${outer} ${inner}`,
                    fillRule: 'evenodd',
                    textRect: { x: t, y: t, w: Math.max(10, w - 2 * t), h: Math.max(10, h - 2 * t) }
                };
            },
            getHandles(w, h, adj) {
                const t = clamp(adj[0], 0.04, 0.46) * Math.min(w, h);
                return [{ x: t, y: t, cursor: 'nwse-resize', label: 'Frame Thickness' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                const minD = Math.max(1, Math.min(w, h));
                return [clamp(Math.min(lx, ly) / minD, 0.04, 0.46)];
            }
        },
        {
            id: 'donut',
            name: 'Donut',
            category: 'Basic Shapes',
            msospt: 23,
            defaults: [0.24],
            defaultSize: { w: 120, h: 120 },
            build(w, h, adj) {
                const t = clamp(adj[0], 0.05, 0.46) * Math.min(w, h);
                const rx1 = w / 2;
                const ry1 = h / 2;
                const rx2 = Math.max(2, rx1 - t);
                const ry2 = Math.max(2, ry1 - t);
                return {
                    path: `${ellipseD(rx1, ry1, rx1, ry1)} ${ellipseHoleCCWD(rx1, ry1, rx2, ry2)}`,
                    fillRule: 'evenodd',
                    textRect: { x: w * 0.25, y: h * 0.25, w: w * 0.5, h: h * 0.5 }
                };
            },
            getHandles(w, h, adj) {
                const t = clamp(adj[0], 0.05, 0.46) * Math.min(w, h);
                return [{ x: t, y: h / 2, cursor: 'ew-resize', label: 'Ring Thickness' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                const minD = Math.max(1, Math.min(w, h));
                return [clamp(lx / minD, 0.05, 0.46)];
            }
        },
        {
            id: 'block-arc',
            name: 'Block Arc',
            category: 'Basic Shapes',
            msospt: 95,
            defaults: [-180, 0, 0.5],
            defaultSize: { w: 120, h: 120 },
            build(w, h, adj) {
                const sDeg = Number.isFinite(adj[0]) ? adj[0] : -180;
                const eDeg = Number.isFinite(adj[1]) ? adj[1] : 0;
                const ir = clamp(adj[2], 0.1, 0.9);
                const cx = w / 2;
                const cy = h / 2;
                const rxo = w / 2;
                const ryo = h / 2;
                const rxi = rxo * ir;
                const ryi = ryo * ir;
                const delta = sweepDeltaDeg(sDeg, eDeg);
                const largeArc = delta > 180 ? 1 : 0;
                const p1o = angleToEllipsePoint(cx, cy, rxo, ryo, sDeg);
                const p2o = angleToEllipsePoint(cx, cy, rxo, ryo, eDeg);
                const p2i = angleToEllipsePoint(cx, cy, rxi, ryi, eDeg);
                const p1i = angleToEllipsePoint(cx, cy, rxi, ryi, sDeg);
                const d = [
                    `M ${pt(p1o.x, p1o.y)}`,
                    `A ${n(rxo)},${n(ryo)} 0 ${largeArc} 1 ${pt(p2o.x, p2o.y)}`,
                    `L ${pt(p2i.x, p2i.y)}`,
                    `A ${n(rxi)},${n(ryi)} 0 ${largeArc} 0 ${pt(p1i.x, p1i.y)}`,
                    'Z'
                ].join(' ');
                return { path: d, textRect: { x: w * 0.22, y: h * 0.22, w: w * 0.56, h: h * 0.56 } };
            },
            getHandles(w, h, adj) {
                const sDeg = Number.isFinite(adj[0]) ? adj[0] : -180;
                const eDeg = Number.isFinite(adj[1]) ? adj[1] : 0;
                const ir = clamp(adj[2], 0.1, 0.9);
                const cx = w / 2;
                const cy = h / 2;
                const p1 = angleToEllipsePoint(cx, cy, w / 2, h / 2, sDeg);
                const p2 = angleToEllipsePoint(cx, cy, w / 2, h / 2, eDeg);
                const midDeg = sDeg + sweepDeltaDeg(sDeg, eDeg) / 2;
                const p3 = angleToEllipsePoint(cx, cy, (w / 2) * ir, (h / 2) * ir, midDeg);
                return [
                    { x: p1.x, y: p1.y, cursor: 'move', label: 'Start Angle' },
                    { x: p2.x, y: p2.y, cursor: 'move', label: 'End Angle' },
                    { x: p3.x, y: p3.y, cursor: 'move', label: 'Arc Thickness' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const next = adj.slice();
                if (idx === 0 || idx === 1) {
                    next[idx] = projectPointOntoAngle(lx, ly, w, h);
                } else {
                    const dx = (lx - w / 2) / Math.max(1, w / 2);
                    const dy = (ly - h / 2) / Math.max(1, h / 2);
                    next[2] = clamp(Math.sqrt(dx * dx + dy * dy), 0.1, 0.9);
                }
                return next;
            }
        },
        {
            id: 'line-arc',
            name: 'Curved Arc',
            category: 'Basic Shapes',
            msospt: 19,
            isOpenLine: true,
            defaults: [-90, 0],
            defaultSize: { w: 120, h: 120 },
            build(w, h, adj) {
                const sDeg = Number.isFinite(adj[0]) ? adj[0] : -90;
                const eDeg = Number.isFinite(adj[1]) ? adj[1] : 0;
                const cx = w / 2;
                const cy = h / 2;
                const rx = Math.max(2, w / 2);
                const ry = Math.max(2, h / 2);
                const p1 = angleToEllipsePoint(cx, cy, rx, ry, sDeg);
                const p2 = angleToEllipsePoint(cx, cy, rx, ry, eDeg);
                const delta = sweepDeltaDeg(sDeg, eDeg);
                const largeArc = delta > 180 ? 1 : 0;
                return {
                    path: `M ${pt(p1.x, p1.y)} A ${n(rx)},${n(ry)} 0 ${largeArc} 1 ${pt(p2.x, p2.y)}`,
                    textRect: { x: w * 0.15, y: h * 0.15, w: w * 0.7, h: h * 0.7 }
                };
            },
            getHandles(w, h, adj) {
                const sDeg = Number.isFinite(adj[0]) ? adj[0] : -90;
                const eDeg = Number.isFinite(adj[1]) ? adj[1] : 0;
                const cx = w / 2;
                const cy = h / 2;
                const rx = Math.max(2, w / 2);
                const ry = Math.max(2, h / 2);
                const p1 = angleToEllipsePoint(cx, cy, rx, ry, sDeg);
                const p2 = angleToEllipsePoint(cx, cy, rx, ry, eDeg);
                return [
                    { x: p1.x, y: p1.y, cursor: 'move', label: 'Start Angle' },
                    { x: p2.x, y: p2.y, cursor: 'move', label: 'End Angle' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const next = adj.slice();
                next[idx] = projectPointOntoAngle(lx, ly, w, h);
                return next;
            }
        },
        {
            id: 'pie',
            name: 'Pie',
            category: 'Basic Shapes',
            defaults: [-90, 180],
            defaultSize: { w: 120, h: 120 },
            build(w, h, adj) {
                const sDeg = Number.isFinite(adj[0]) ? adj[0] : -90;
                const eDeg = Number.isFinite(adj[1]) ? adj[1] : 180;
                const cx = w / 2;
                const cy = h / 2;
                const rx = w / 2;
                const ry = h / 2;
                const p1 = angleToEllipsePoint(cx, cy, rx, ry, sDeg);
                const p2 = angleToEllipsePoint(cx, cy, rx, ry, eDeg);
                const largeArc = sweepDeltaDeg(sDeg, eDeg) > 180 ? 1 : 0;
                return {
                    path: `M ${pt(cx, cy)} L ${pt(p1.x, p1.y)} A ${n(rx)},${n(ry)} 0 ${largeArc} 1 ${pt(p2.x, p2.y)} Z`,
                    textRect: { x: w * 0.2, y: h * 0.2, w: w * 0.6, h: h * 0.6 }
                };
            },
            getHandles(w, h, adj) {
                const cx = w / 2;
                const cy = h / 2;
                const p1 = angleToEllipsePoint(cx, cy, w / 2, h / 2, Number.isFinite(adj[0]) ? adj[0] : -90);
                const p2 = angleToEllipsePoint(cx, cy, w / 2, h / 2, Number.isFinite(adj[1]) ? adj[1] : 180);
                return [
                    { x: p1.x, y: p1.y, cursor: 'move', label: 'Start Angle' },
                    { x: p2.x, y: p2.y, cursor: 'move', label: 'End Angle' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const next = adj.slice();
                next[idx] = projectPointOntoAngle(lx, ly, w, h);
                return next;
            }
        },
        {
            id: 'chord',
            name: 'Chord',
            category: 'Basic Shapes',
            defaults: [-135, 45],
            defaultSize: { w: 120, h: 120 },
            build(w, h, adj) {
                const sDeg = Number.isFinite(adj[0]) ? adj[0] : -135;
                const eDeg = Number.isFinite(adj[1]) ? adj[1] : 45;
                const cx = w / 2;
                const cy = h / 2;
                const rx = w / 2;
                const ry = h / 2;
                const p1 = angleToEllipsePoint(cx, cy, rx, ry, sDeg);
                const p2 = angleToEllipsePoint(cx, cy, rx, ry, eDeg);
                const largeArc = sweepDeltaDeg(sDeg, eDeg) > 180 ? 1 : 0;
                return {
                    path: `M ${pt(p1.x, p1.y)} A ${n(rx)},${n(ry)} 0 ${largeArc} 1 ${pt(p2.x, p2.y)} Z`,
                    textRect: { x: w * 0.2, y: h * 0.2, w: w * 0.6, h: h * 0.6 }
                };
            },
            getHandles(w, h, adj) {
                const cx = w / 2;
                const cy = h / 2;
                const p1 = angleToEllipsePoint(cx, cy, w / 2, h / 2, Number.isFinite(adj[0]) ? adj[0] : -135);
                const p2 = angleToEllipsePoint(cx, cy, w / 2, h / 2, Number.isFinite(adj[1]) ? adj[1] : 45);
                return [
                    { x: p1.x, y: p1.y, cursor: 'move', label: 'Start Angle' },
                    { x: p2.x, y: p2.y, cursor: 'move', label: 'End Angle' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const next = adj.slice();
                next[idx] = projectPointOntoAngle(lx, ly, w, h);
                return next;
            }
        },
        {
            id: 'half-frame',
            name: 'Half Frame',
            category: 'Basic Shapes',
            defaults: [0.25, 0.25],
            defaultSize: { w: 140, h: 100 },
            build(w, h, adj) {
                const bh = clamp(adj[0], 0.05, 0.8) * h;
                const bw = clamp(adj[1], 0.05, 0.8) * w;
                return {
                    path: polyD([[0, 0], [w, 0], [w - bw * 0.35, bh], [bw, bh], [bw, h - bh * 0.35], [0, h]]),
                    textRect: { x: bw, y: bh, w: Math.max(10, w - bw), h: Math.max(10, h - bh) }
                };
            },
            getHandles(w, h, adj) {
                const bh = clamp(adj[0], 0.05, 0.8) * h;
                const bw = clamp(adj[1], 0.05, 0.8) * w;
                return [
                    { x: w / 2, y: bh, cursor: 'ns-resize', label: 'Top Bar Height' },
                    { x: bw, y: h / 2, cursor: 'ew-resize', label: 'Left Bar Width' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const next = adj.slice();
                if (idx === 0) next[0] = clamp(ly / Math.max(1, h), 0.05, 0.8);
                else next[1] = clamp(lx / Math.max(1, w), 0.05, 0.8);
                return next;
            }
        },
        {
            id: 'l-shape',
            name: 'L-Shape',
            category: 'Basic Shapes',
            defaults: [0.28, 0.28],
            defaultSize: { w: 120, h: 120 },
            build(w, h, adj) {
                const sw = clamp(adj[0], 0.05, 0.85) * w;
                const sh = clamp(adj[1], 0.05, 0.85) * h;
                const armH = clamp(sh, 4, h);
                return {
                    path: polyD([[0, 0], [sw, 0], [sw, h - sh], [w, h - sh], [w, h], [0, h]]),
                    textRect: { x: 4, y: Math.max(0, h - armH), w: Math.max(8, w - 8), h: armH }
                };
            },
            getHandles(w, h, adj) {
                const sw = clamp(adj[0], 0.05, 0.85) * w;
                const sh = clamp(adj[1], 0.05, 0.85) * h;
                return [
                    { x: sw, y: 0, cursor: 'ew-resize', label: 'Vertical Arm Width' },
                    { x: w, y: h - sh, cursor: 'ns-resize', label: 'Bottom Arm Height' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const next = adj.slice();
                if (idx === 0) next[0] = clamp(lx / Math.max(1, w), 0.05, 0.85);
                else next[1] = clamp((h - ly) / Math.max(1, h), 0.05, 0.85);
                return next;
            }
        },
        {
            id: 'diagonal-stripe',
            name: 'Diagonal Stripe',
            category: 'Basic Shapes',
            defaults: [0.35],
            defaultSize: { w: 120, h: 120 },
            build(w, h, adj) {
                const k = clamp(adj[0], 0.08, 0.9);
                return {
                    path: polyD([[0, k * h], [k * w, 0], [w, 0], [0, h]]),
                    textRect: { x: w * 0.12, y: h * 0.12, w: w * 0.4, h: h * 0.4 }
                };
            },
            getHandles(w, h, adj) {
                const k = clamp(adj[0], 0.08, 0.9);
                return [{ x: k * w, y: 0, cursor: 'ew-resize', label: 'Stripe Offset' }];
            },
            applyHandle(idx, lx, ly, w) {
                return [clamp(lx / Math.max(1, w), 0.08, 0.9)];
            }
        },
        {
            id: 'folded-corner',
            name: 'Folded Corner',
            category: 'Basic Shapes',
            msospt: 65,
            defaults: [0.2],
            defaultSize: { w: 130, h: 110 },
            build(w, h, adj) {
                const f = clamp(adj[0], 0.05, 0.45) * Math.min(w, h);
                const mainD = polyD([[0, 0], [w, 0], [w, h - f], [w - f, h], [0, h]]);
                const foldFlap = polyD([[w, h - f], [w - f, h], [w - f * 0.82, h - f * 0.82]]);
                return {
                    path: mainD,
                    extraPaths: [
                        { d: foldFlap, fill: 'rgba(0,0,0,0.16)', stroke: 'none', overlay: 'shade' },
                        { d: foldFlap, fill: 'none', linejoin: 'round' }
                    ],
                    textRect: { x: 8, y: 8, w: Math.max(10, w - 16), h: Math.max(10, h - f - 8) }
                };
            },
            getHandles(w, h, adj) {
                const f = clamp(adj[0], 0.05, 0.45) * Math.min(w, h);
                return [{ x: w - f, y: h, cursor: 'ew-resize', label: 'Fold Size' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                return [clamp((w - lx) / Math.max(1, Math.min(w, h)), 0.05, 0.45)];
            }
        },
        {
            id: 'bevel',
            name: 'Bevel',
            category: 'Basic Shapes',
            msospt: 84,
            defaults: [0.15],
            defaultSize: { w: 140, h: 100 },
            build(w, h, adj) {
                const b = clamp(adj[0], 0.04, 0.42) * Math.min(w, h);
                return {
                    path: rectD(0, 0, w, h),
                    extraPaths: [
                        { d: polyD([[0, 0], [w, 0], [w - b, b], [b, b]]), fill: 'rgba(255,255,255,0.28)', stroke: 'none', overlay: 'shade' },
                        { d: polyD([[0, 0], [b, b], [b, h - b], [0, h]]), fill: 'rgba(255,255,255,0.16)', stroke: 'none', overlay: 'shade' },
                        { d: polyD([[w, 0], [w, h], [w - b, h - b], [w - b, b]]), fill: 'rgba(0,0,0,0.18)', stroke: 'none', overlay: 'shade' },
                        { d: polyD([[0, h], [b, h - b], [w - b, h - b], [w, h]]), fill: 'rgba(0,0,0,0.28)', stroke: 'none', overlay: 'shade' },
                        { d: `${rectD(b, b, Math.max(1, w - 2 * b), Math.max(1, h - 2 * b))} M 0,0 L ${pt(b, b)} M ${pt(w, 0)} L ${pt(w - b, b)} M ${pt(0, h)} L ${pt(b, h - b)} M ${pt(w, h)} L ${pt(w - b, h - b)}`, fill: 'none', linejoin: 'round' }
                    ],
                    textRect: { x: b, y: b, w: Math.max(10, w - 2 * b), h: Math.max(10, h - 2 * b) }
                };
            },
            getHandles(w, h, adj) {
                const b = clamp(adj[0], 0.04, 0.42) * Math.min(w, h);
                return [{ x: b, y: b, cursor: 'nwse-resize', label: 'Bevel Width' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                const minD = Math.max(1, Math.min(w, h));
                return [clamp(Math.min(lx, ly) / minD, 0.04, 0.42)];
            }
        },
        {
            id: 'plaque',
            name: 'Plaque',
            category: 'Basic Shapes',
            msospt: 21,
            defaults: [0.16],
            defaultSize: { w: 150, h: 100 },
            build(w, h, adj) {
                const r = clamp(adj[0], 0.04, 0.45) * Math.min(w, h);
                const d = [
                    `M ${pt(r, 0)}`,
                    `H ${n(w - r)}`,
                    `A ${n(r)},${n(r)} 0 0 0 ${pt(w, r)}`,
                    `V ${n(h - r)}`,
                    `A ${n(r)},${n(r)} 0 0 0 ${pt(w - r, h)}`,
                    `H ${n(r)}`,
                    `A ${n(r)},${n(r)} 0 0 0 ${pt(0, h - r)}`,
                    `V ${n(r)}`,
                    `A ${n(r)},${n(r)} 0 0 0 ${pt(r, 0)}`,
                    'Z'
                ].join(' ');
                return { path: d, textRect: { x: r, y: 8, w: Math.max(12, w - 2 * r), h: Math.max(12, h - 16) } };
            },
            getHandles(w, h, adj) {
                return [{ x: clamp(adj[0], 0.04, 0.45) * Math.min(w, h), y: 0, cursor: 'ew-resize', label: 'Notch Radius' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                return [clamp(lx / Math.max(1, Math.min(w, h)), 0.04, 0.45)];
            }
        },
        {
            id: 'can',
            name: 'Can (Cylinder)',
            category: 'Basic Shapes',
            msospt: 22,
            defaults: [0.16],
            defaultSize: { w: 100, h: 140 },
            build(w, h, adj) {
                const capRatio = clamp(adj[0], 0.06, 0.38);
                const rx = w / 2;
                const ry = clamp(capRatio * h * 0.5, 4, h * 0.25);
                const bodyD = [
                    `M ${pt(0, ry)}`,
                    `A ${n(rx)},${n(ry)} 0 0 1 ${pt(w, ry)}`,
                    `V ${n(h - ry)}`,
                    `A ${n(rx)},${n(ry)} 0 0 1 ${pt(0, h - ry)}`,
                    'Z'
                ].join(' ');
                const capOvalD = `M ${pt(0, ry)} A ${n(rx)},${n(ry)} 0 1 1 ${pt(w, ry)} A ${n(rx)},${n(ry)} 0 1 1 ${pt(0, ry)} Z`;
                const rimD = `M ${pt(0, ry)} A ${n(rx)},${n(ry)} 0 0 0 ${pt(w, ry)}`;
                return {
                    path: bodyD,
                    extraPaths: [
                        { d: capOvalD, fill: 'rgba(255,255,255,0.24)', stroke: 'none', overlay: 'shade' },
                        { d: rimD, fill: 'none' }
                    ],
                    textRect: { x: 8, y: ry * 2 + 4, w: Math.max(10, w - 16), h: Math.max(10, h - ry * 3 - 8) }
                };
            },
            getHandles(w, h, adj) {
                const ry = clamp(clamp(adj[0], 0.06, 0.38) * h * 0.5, 4, h * 0.25);
                return [{ x: w / 2, y: ry * 2, cursor: 'ns-resize', label: 'Cylinder Cap Depth' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                return [clamp(ly / Math.max(1, h), 0.06, 0.38)];
            }
        },
        {
            id: 'cube',
            name: 'Cube',
            category: 'Basic Shapes',
            msospt: 16,
            defaults: [0.24],
            defaultSize: { w: 120, h: 120 },
            build(w, h, adj) {
                const d = clamp(adj[0], 0.05, 0.45) * Math.min(w, h);
                const outline = polyD([[0, d], [d, 0], [w, 0], [w, h - d], [w - d, h], [0, h]]);
                const topFace = polyD([[0, d], [d, 0], [w, 0], [w - d, d]]);
                const rightFace = polyD([[w - d, d], [w, 0], [w, h - d], [w - d, h]]);
                const innerLines = `M ${pt(0, d)} H ${n(w - d)} V ${n(h)} M ${pt(w - d, d)} L ${pt(w, 0)}`;
                return {
                    path: outline,
                    extraPaths: [
                        { d: topFace, fill: 'rgba(255,255,255,0.22)', stroke: 'none', overlay: 'shade' },
                        { d: rightFace, fill: 'rgba(0,0,0,0.18)', stroke: 'none', overlay: 'shade' },
                        { d: innerLines, fill: 'none', linejoin: 'round' }
                    ],
                    textRect: { x: 6, y: d + 4, w: Math.max(10, w - d - 12), h: Math.max(10, h - d - 8) }
                };
            },
            getHandles(w, h, adj) {
                const d = clamp(adj[0], 0.05, 0.45) * Math.min(w, h);
                return [{ x: d, y: d, cursor: 'nwse-resize', label: '3D Depth' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                const minD = Math.max(1, Math.min(w, h));
                return [clamp(Math.min(lx, ly) / minD, 0.05, 0.45)];
            }
        },
        {
            id: 'moon',
            name: 'Moon',
            category: 'Basic Shapes',
            msospt: 184,
            defaults: [0.45],
            defaultSize: { w: 100, h: 120 },
            build(w, h, adj) {
                const c = clamp(adj[0], 0.08, 0.92);
                const innerRx = Math.max(2, w * (1 - c * 0.92));
                const outerRx = w;
                const ry = h / 2;
                const sweep = 0;
                const d = `M ${pt(w, 0)} A ${n(outerRx)},${n(ry)} 0 0 0 ${pt(w, h)} C ${pt(w - innerRx * 0.9, h * 0.85)} ${pt(w - innerRx * 0.9, h * 0.15)} ${pt(w, 0)} Z`;
                return { path: d, textRect: { x: w * 0.15, y: h * 0.25, w: w * 0.45, h: h * 0.5 } };
            },
            getHandles(w, h, adj) {
                const c = clamp(adj[0], 0.08, 0.92);
                const innerRx = w * (1 - c * 0.92);
                return [{ x: Math.max(4, w - innerRx * 0.68), y: h / 2, cursor: 'ew-resize', label: 'Crescent Width' }];
            },
            applyHandle(idx, lx, ly, w) {
                const innerRx = (w - lx) / 0.68;
                const c = (1 - innerRx / Math.max(1, w)) / 0.92;
                return [clamp(c, 0.08, 0.92)];
            }
        },
        {
            id: 'heart',
            name: 'Heart',
            category: 'Basic Shapes',
            msospt: 74,
            defaults: [],
            defaultSize: { w: 120, h: 115 },
            build(w, h) {
                const d = scalePath100([
                    ['M', 50, 92],
                    ['C', 8, 62, 2, 26, 25, 12],
                    ['C', 38, 4, 48, 16, 50, 28],
                    ['C', 52, 16, 62, 4, 75, 12],
                    ['C', 98, 26, 92, 62, 50, 92],
                    ['Z']
                ], w, h);
                return { path: d, textRect: { x: w * 0.22, y: h * 0.24, w: w * 0.56, h: h * 0.42 } };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'lightning',
            name: 'Lightning Bolt',
            category: 'Basic Shapes',
            msospt: 73,
            defaults: [],
            defaultSize: { w: 110, h: 130 },
            build(w, h) {
                const pts = [[0.4, 0], [0.85, 0.28], [0.64, 0.36], [0.95, 0.62], [0.7, 0.68], [1, 1], [0.32, 0.62], [0.54, 0.54], [0.15, 0.32], [0.36, 0.24], [0, 0.14]]
                    .map(([px, py]) => [px * w, py * h]);
                return { path: polyD([[0.42 * w, 0], [0.88 * w, 0.32 * h], [0.64 * w, 0.38 * h], [0.96 * w, 0.66 * h], [0.72 * w, 0.72 * h], [w, h], [0.3 * w, 0.62 * h], [0.52 * w, 0.55 * h], [0.12 * w, 0.34 * h], [0.36 * w, 0.27 * h], [0, 0.12 * h]]), textRect: { x: w * 0.3, y: h * 0.3, w: w * 0.4, h: h * 0.35 } };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'sun',
            name: 'Sun',
            category: 'Basic Shapes',
            msospt: 183,
            defaults: [0.24],
            defaultSize: { w: 120, h: 120 },
            build(w, h, adj) {
                const depth = clamp(adj[0], 0.08, 0.42);
                const cx = w / 2;
                const cy = h / 2;
                const rx = w / 2;
                const ry = h / 2;
                const ir = 1 - depth;
                const rayPts = [];
                const rays = 8;
                for (let i = 0; i < rays * 2; i++) {
                    const a = -Math.PI / 2 + (i * Math.PI) / rays;
                    const mult = i % 2 === 0 ? 1 : ir;
                    rayPts.push([cx + rx * mult * Math.cos(a), cy + ry * mult * Math.sin(a)]);
                }
                const coreRx = rx * (ir - 0.08);
                const coreRy = ry * (ir - 0.08);
                return {
                    path: polyD(rayPts),
                    extraPaths: [{ d: ellipseD(cx, cy, coreRx, coreRy), fill: 'none' }],
                    textRect: { x: cx - coreRx * 0.7, y: cy - coreRy * 0.7, w: coreRx * 1.4, h: coreRy * 1.4 }
                };
            },
            getHandles(w, h, adj) {
                const depth = clamp(adj[0], 0.08, 0.42);
                return [{ x: w / 2, y: depth * (h / 2), cursor: 'ns-resize', label: 'Ray Depth' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                const dist = Math.abs(ly - h / 2) / Math.max(1, h / 2);
                return [clamp(1 - dist, 0.08, 0.42)];
            }
        },
        {
            id: 'cloud',
            name: 'Cloud',
            category: 'Basic Shapes',
            msospt: 179,
            defaults: [],
            defaultSize: { w: 150, h: 100 },
            build(w, h) {
                const d = scalePath100([
                    ['M', 22, 42],
                    ['C', 18, 20, 42, 8, 56, 22],
                    ['C', 68, 8, 92, 18, 86, 40],
                    ['C', 100, 44, 98, 72, 82, 74],
                    ['C', 80, 92, 54, 94, 46, 80],
                    ['C', 32, 92, 12, 84, 16, 68],
                    ['C', 2, 64, 4, 42, 22, 42],
                    ['Z']
                ], w, h);
                return { path: d, textRect: { x: w * 0.18, y: h * 0.28, w: w * 0.64, h: h * 0.46 } };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'teardrop',
            name: 'Teardrop',
            category: 'Basic Shapes',
            defaults: [0.5],
            defaultSize: { w: 110, h: 120 },
            build(w, h, adj) {
                const t = clamp(adj[0], 0.15, 1.35);
                const r = Math.min(w, h) * 0.36;
                const cx = w * 0.44;
                const cy = h * 0.56;
                const tipX = clamp(cx + r * (0.85 + t * 0.9), cx + r + 2, w);
                const tipY = clamp(cy - r * (0.85 + t * 0.9), 0, cy - r * 0.4);
                const d = [
                    `M ${pt(tipX, tipY)}`,
                    `C ${pt(cx + r * 0.95, cy - r * 0.2)} ${pt(cx + r, cy + r * 0.2)} ${pt(cx + r, cy)}`,
                    `A ${n(r)},${n(r)} 0 1 1 ${pt(cx, cy - r)}`,
                    `C ${pt(cx + r * 0.35, cy - r)} ${pt(tipX - r * 0.3, tipY + r * 0.25)} ${pt(tipX, tipY)}`,
                    'Z'
                ].join(' ');
                return { path: d, textRect: { x: cx - r * 0.7, y: cy - r * 0.7, w: r * 1.4, h: r * 1.4 } };
            },
            getHandles(w, h, adj) {
                const t = clamp(adj[0], 0.15, 1.35);
                const r = Math.min(w, h) * 0.36;
                const cx = w * 0.44;
                const cy = h * 0.56;
                return [{
                    x: clamp(cx + r * (0.85 + t * 0.9), cx + r + 2, w),
                    y: clamp(cy - r * (0.85 + t * 0.9), 0, cy - r * 0.4),
                    cursor: 'nesw-resize',
                    label: 'Point Projection'
                }];
            },
            applyHandle(idx, lx, ly, w, h) {
                const r = Math.max(4, Math.min(w, h) * 0.36);
                const cx = w * 0.44;
                const proj = ((lx - cx) / r - 0.85) / 0.9;
                return [clamp(proj, 0.15, 1.35)];
            }
        },
        {
            id: 'smiley',
            name: 'Smiley Face',
            category: 'Basic Shapes',
            msospt: 96,
            defaults: [0.6],
            defaultSize: { w: 120, h: 120 },
            build(w, h, adj) {
                const smile = clamp(adj[0], -1, 1);
                const cx = w / 2;
                const cy = h / 2;
                const rx = w / 2;
                const ry = h / 2;
                const eyeL = ellipseD(w * 0.34, h * 0.36, Math.max(2, w * 0.055), Math.max(2, h * 0.065));
                const eyeR = ellipseD(w * 0.66, h * 0.36, Math.max(2, w * 0.055), Math.max(2, h * 0.065));
                const mouthMidY = h * (0.68 + smile * 0.18);
                const mouthBaseY = h * 0.68;
                const mouthD = `M ${pt(w * 0.27, mouthBaseY)} Q ${pt(cx, mouthMidY)} ${pt(w * 0.73, mouthBaseY)}`;
                return {
                    path: ellipseD(cx, cy, rx, ry),
                    extraPaths: [
                        { d: eyeL, fill: 'rgba(0,0,0,0.22)', stroke: 'none', overlay: 'shade' },
                        { d: eyeR, fill: 'rgba(0,0,0,0.22)', stroke: 'none', overlay: 'shade' },
                        { d: eyeL, fill: 'none' },
                        { d: eyeR, fill: 'none' },
                        { d: mouthD, fill: 'none', linecap: 'round' }
                    ],
                    textRect: { x: w * 0.2, y: h * 0.2, w: w * 0.6, h: h * 0.6 }
                };
            },
            getHandles(w, h, adj) {
                const smile = clamp(adj[0], -1, 1);
                return [{ x: w / 2, y: h * (0.68 + smile * 0.09), cursor: 'ns-resize', label: 'Smile Expression' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                const ratio = (ly / Math.max(1, h) - 0.68) / 0.09;
                return [clamp(ratio, -1, 1)];
            }
        },
        {
            id: 'no-symbol',
            name: 'No Symbol',
            category: 'Basic Shapes',
            msospt: 57,
            defaults: [0.14],
            defaultSize: { w: 120, h: 120 },
            build(w, h, adj) {
                const t = clamp(adj[0], 0.06, 0.28) * Math.min(w, h);
                const cx = w / 2;
                const cy = h / 2;
                const rx = w / 2;
                const ry = h / 2;
                const irx = Math.max(4, rx - t);
                const iry = Math.max(4, ry - t);
                const bandHalf = t * 0.45;
                // Ring outer + two semicircular D cutouts rotated -45 deg cleanly in SVG
                const ang = Math.PI / 4;
                const dx = irx * Math.cos(ang);
                const dy = iry * Math.sin(ang);
                const nx = -Math.sin(ang) * bandHalf;
                const ny = Math.cos(ang) * bandHalf;
                const hole1 = `M ${pt(cx - dx + nx, cy - dy + ny)} A ${n(irx)},${n(iry)} 0 0 1 ${pt(cx + dx + nx, cy + dy + ny)} Z`;
                const hole2 = `M ${pt(cx + dx - nx, cy + dy - ny)} A ${n(irx)},${n(iry)} 0 0 1 ${pt(cx - dx - nx, cy - dy - ny)} Z`;
                return {
                    path: `${ellipseD(cx, cy, rx, ry)} ${hole1} ${hole2}`,
                    fillRule: 'evenodd',
                    textRect: { x: cx - irx * 0.7, y: cy - iry * 0.7, w: irx * 1.4, h: iry * 1.4 }
                };
            },
            getHandles(w, h, adj) {
                const t = clamp(adj[0], 0.06, 0.28) * Math.min(w, h);
                return [{ x: t, y: h / 2, cursor: 'ew-resize', label: 'Ring Thickness' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                return [clamp(lx / Math.max(1, Math.min(w, h)), 0.06, 0.28)];
            }
        },
        {
            id: 'left-bracket',
            name: 'Left Bracket',
            category: 'Basic Shapes',
            msospt: 85,
            isOpenLine: true,
            defaults: [0.12],
            defaultSize: { w: 40, h: 130 },
            build(w, h, adj) {
                const cap = clamp(adj[0], 0.02, 0.4) * h;
                return {
                    path: `M ${pt(w, 0)} Q ${pt(0, 0)} ${pt(0, cap)} V ${n(h - cap)} Q ${pt(0, h)} ${pt(w, h)}`,
                    textRect: { x: 4, y: cap, w: Math.max(8, w - 8), h: Math.max(12, h - 2 * cap) }
                };
            },
            getHandles(w, h, adj) {
                return [{ x: 0, y: clamp(adj[0], 0.02, 0.4) * h, cursor: 'ns-resize', label: 'Cap Curve' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                return [clamp(ly / Math.max(1, h), 0.02, 0.4)];
            }
        },
        {
            id: 'right-bracket',
            name: 'Right Bracket',
            category: 'Basic Shapes',
            msospt: 86,
            isOpenLine: true,
            defaults: [0.12],
            defaultSize: { w: 40, h: 130 },
            build(w, h, adj) {
                const cap = clamp(adj[0], 0.02, 0.4) * h;
                return {
                    path: `M ${pt(0, 0)} Q ${pt(w, 0)} ${pt(w, cap)} V ${n(h - cap)} Q ${pt(w, h)} ${pt(0, h)}`,
                    textRect: { x: 4, y: cap, w: Math.max(8, w - 8), h: Math.max(12, h - 2 * cap) }
                };
            },
            getHandles(w, h, adj) {
                return [{ x: w, y: clamp(adj[0], 0.02, 0.4) * h, cursor: 'ns-resize', label: 'Cap Curve' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                return [clamp(ly / Math.max(1, h), 0.02, 0.4)];
            }
        },
        {
            id: 'left-brace',
            name: 'Left Brace',
            category: 'Basic Shapes',
            msospt: 87,
            isOpenLine: true,
            defaults: [0.12],
            defaultSize: { w: 45, h: 130 },
            build(w, h, adj) {
                const c = clamp(adj[0], 0.03, 0.35) * h;
                const midX = w * 0.5;
                const midY = h * 0.5;
                const d = [
                    `M ${pt(w, 0)}`,
                    `Q ${pt(midX, 0)} ${pt(midX, c)}`,
                    `V ${n(Math.max(c, midY - c))}`,
                    `Q ${pt(midX, midY)} ${pt(0, midY)}`,
                    `Q ${pt(midX, midY)} ${pt(midX, Math.min(h - c, midY + c))}`,
                    `V ${n(h - c)}`,
                    `Q ${pt(midX, h)} ${pt(w, h)}`
                ].join(' ');
                return { path: d, textRect: { x: 4, y: c, w: Math.max(8, w - 8), h: Math.max(12, h - 2 * c) } };
            },
            getHandles(w, h, adj) {
                return [{ x: w * 0.5, y: clamp(adj[0], 0.03, 0.35) * h, cursor: 'ns-resize', label: 'Brace Curl' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                return [clamp(ly / Math.max(1, h), 0.03, 0.35)];
            }
        },
        {
            id: 'right-brace',
            name: 'Right Brace',
            category: 'Basic Shapes',
            msospt: 88,
            isOpenLine: true,
            defaults: [0.12],
            defaultSize: { w: 45, h: 130 },
            build(w, h, adj) {
                const c = clamp(adj[0], 0.03, 0.35) * h;
                const midX = w * 0.5;
                const midY = h * 0.5;
                const d = [
                    `M ${pt(0, 0)}`,
                    `Q ${pt(midX, 0)} ${pt(midX, c)}`,
                    `V ${n(Math.max(c, midY - c))}`,
                    `Q ${pt(midX, midY)} ${pt(w, midY)}`,
                    `Q ${pt(midX, midY)} ${pt(midX, Math.min(h - c, midY + c))}`,
                    `V ${n(h - c)}`,
                    `Q ${pt(midX, h)} ${pt(0, h)}`
                ].join(' ');
                return { path: d, textRect: { x: 4, y: c, w: Math.max(8, w - 8), h: Math.max(12, h - 2 * c) } };
            },
            getHandles(w, h, adj) {
                return [{ x: w * 0.5, y: clamp(adj[0], 0.03, 0.35) * h, cursor: 'ns-resize', label: 'Brace Curl' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                return [clamp(ly / Math.max(1, h), 0.03, 0.35)];
            }
        },

        // ================= 3. BLOCK ARROWS =================
        makeBlockArrowSpec('right-arrow', 'Right Arrow', 13, 'right', { w: 160, h: 90 }),
        makeBlockArrowSpec('left-arrow', 'Left Arrow', 66, 'left', { w: 160, h: 90 }),
        makeBlockArrowSpec('up-arrow', 'Up Arrow', 68, 'up', { w: 90, h: 160 }),
        makeBlockArrowSpec('down-arrow', 'Down Arrow', 67, 'down', { w: 90, h: 160 }),
        {
            id: 'left-right-arrow',
            name: 'Left-Right Arrow',
            category: 'Block Arrows',
            msospt: 69,
            defaults: [0.25, 0.25],
            defaultSize: { w: 170, h: 80 },
            build(w, h, adj) {
                const sy1 = clamp(adj[0], 0.04, 0.46) * h;
                const sy2 = h - sy1;
                const hl = clamp(clamp(adj[1], 0.06, 0.45) * w, 6, w * 0.45);
                return {
                    path: polyD([[0, h / 2], [hl, 0], [hl, sy1], [w - hl, sy1], [w - hl, 0], [w, h / 2], [w - hl, h], [w - hl, sy2], [hl, sy2], [hl, h]]),
                    textRect: { x: hl, y: sy1, w: Math.max(10, w - 2 * hl), h: Math.max(10, sy2 - sy1) }
                };
            },
            getHandles(w, h, adj) {
                const sy1 = clamp(adj[0], 0.04, 0.46) * h;
                const hl = clamp(adj[1], 0.06, 0.45) * w;
                return [
                    { x: w / 2, y: sy1, cursor: 'ns-resize', label: 'Shaft Thickness' },
                    { x: hl, y: 0, cursor: 'ew-resize', label: 'Head Length' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const next = adj.slice();
                if (idx === 0) next[0] = clamp(ly / Math.max(1, h), 0.04, 0.46);
                else next[1] = clamp(lx / Math.max(1, w), 0.06, 0.45);
                return next;
            }
        },
        {
            id: 'up-down-arrow',
            name: 'Up-Down Arrow',
            category: 'Block Arrows',
            msospt: 70,
            defaults: [0.25, 0.25],
            defaultSize: { w: 80, h: 170 },
            build(w, h, adj) {
                const sx1 = clamp(adj[0], 0.04, 0.46) * w;
                const sx2 = w - sx1;
                const hl = clamp(clamp(adj[1], 0.06, 0.45) * h, 6, h * 0.45);
                return {
                    path: polyD([[w / 2, 0], [w, hl], [sx2, hl], [sx2, h - hl], [w, h - hl], [w / 2, h], [0, h - hl], [sx1, h - hl], [sx1, hl], [0, hl]]),
                    textRect: { x: sx1, y: hl, w: Math.max(10, sx2 - sx1), h: Math.max(10, h - 2 * hl) }
                };
            },
            getHandles(w, h, adj) {
                const sx1 = clamp(adj[0], 0.04, 0.46) * w;
                const hl = clamp(adj[1], 0.06, 0.45) * h;
                return [
                    { x: sx1, y: h / 2, cursor: 'ew-resize', label: 'Shaft Thickness' },
                    { x: 0, y: hl, cursor: 'ns-resize', label: 'Head Length' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const next = adj.slice();
                if (idx === 0) next[0] = clamp(lx / Math.max(1, w), 0.04, 0.46);
                else next[1] = clamp(ly / Math.max(1, h), 0.06, 0.45);
                return next;
            }
        },
        {
            id: 'quad-arrow',
            name: 'Quad Arrow',
            category: 'Block Arrows',
            msospt: 76,
            defaults: [0.14, 0.26, 0.22],
            defaultSize: { w: 140, h: 140 },
            build(w, h, adj) {
                const minD = Math.min(w, h);
                const sh = clamp(adj[0], 0.05, 0.24) * minD;
                const hw = clamp(adj[1], adj[0] + 0.02, 0.42) * minD;
                const hl = clamp(adj[2], 0.08, 0.42) * minD;
                const cx = w / 2;
                const cy = h / 2;
                return {
                    path: polyD([
                        [cx, 0], [cx + hw, hl], [cx + sh, hl],
                        [cx + sh, cy - sh], [w - hl, cy - sh], [w - hl, cy - hw],
                        [w, cy], [w - hl, cy + hw], [w - hl, cy + sh],
                        [cx + sh, cy + sh], [cx + sh, h - hl], [cx + hw, h - hl],
                        [cx, h], [cx - hw, h - hl], [cx - sh, h - hl],
                        [cx - sh, cy + sh], [hl, cy + sh], [hl, cy + hw],
                        [0, cy], [hl, cy - hw], [hl, cy - sh],
                        [cx - sh, cy - sh], [cx - sh, hl], [cx - hw, hl]
                    ]),
                    textRect: { x: cx - sh, y: cy - sh, w: sh * 2, h: sh * 2 }
                };
            },
            getHandles(w, h, adj) {
                const minD = Math.min(w, h);
                const sh = clamp(adj[0], 0.05, 0.24) * minD;
                const hw = clamp(adj[1], adj[0] + 0.02, 0.42) * minD;
                const hl = clamp(adj[2], 0.08, 0.42) * minD;
                return [
                    { x: w / 2 - sh, y: h / 2 - sh, cursor: 'nwse-resize', label: 'Shaft Thickness' },
                    { x: w / 2 - hw, y: hl, cursor: 'ew-resize', label: 'Head Width' },
                    { x: w / 2, y: hl, cursor: 'ns-resize', label: 'Head Length' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const minD = Math.max(1, Math.min(w, h));
                const next = adj.slice();
                if (idx === 0) next[0] = clamp((w / 2 - lx) / minD, 0.05, Math.min(0.24, next[1] - 0.02));
                else if (idx === 1) next[1] = clamp((w / 2 - lx) / minD, next[0] + 0.02, 0.42);
                else next[2] = clamp(ly / minD, 0.08, 0.42);
                return next;
            }
        },
        {
            id: 'left-right-up-arrow',
            name: 'Left-Right-Up Arrow',
            category: 'Block Arrows',
            msospt: 182,
            defaults: [0.14, 0.26, 0.22],
            defaultSize: { w: 140, h: 120 },
            build(w, h, adj) {
                const minD = Math.min(w, h);
                const sh = clamp(adj[0], 0.05, 0.24) * minD;
                const hw = clamp(adj[1], adj[0] + 0.02, 0.42) * minD;
                const hl = clamp(adj[2], 0.08, 0.42) * minD;
                const cx = w / 2;
                const cy = h - hw;
                return {
                    path: polyD([
                        [cx, 0], [cx + hw, hl], [cx + sh, hl],
                        [cx + sh, cy - sh], [w - hl, cy - sh], [w - hl, cy - hw],
                        [w, cy], [w - hl, h], [w - hl, cy + sh],
                        [hl, cy + sh], [hl, h], [0, cy],
                        [hl, cy - hw], [hl, cy - sh],
                        [cx - sh, cy - sh], [cx - sh, hl], [cx - hw, hl]
                    ]),
                    textRect: { x: cx - sh, y: cy - sh, w: sh * 2, h: sh * 2 }
                };
            },
            getHandles(w, h, adj) {
                const minD = Math.min(w, h);
                const sh = clamp(adj[0], 0.05, 0.24) * minD;
                const hw = clamp(adj[1], adj[0] + 0.02, 0.42) * minD;
                const hl = clamp(adj[2], 0.08, 0.42) * minD;
                return [
                    { x: w / 2 - sh, y: hl, cursor: 'ew-resize', label: 'Shaft Width' },
                    { x: w / 2 - hw, y: hl, cursor: 'ew-resize', label: 'Head Width' },
                    { x: w / 2, y: hl, cursor: 'ns-resize', label: 'Head Length' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const minD = Math.max(1, Math.min(w, h));
                const next = adj.slice();
                if (idx === 0) next[0] = clamp((w / 2 - lx) / minD, 0.05, Math.min(0.24, next[1] - 0.02));
                else if (idx === 1) next[1] = clamp((w / 2 - lx) / minD, next[0] + 0.02, 0.42);
                else next[2] = clamp(ly / minD, 0.08, 0.42);
                return next;
            }
        },
        {
            id: 'bent-arrow',
            name: 'Bent Arrow',
            category: 'Block Arrows',
            msospt: 91,
            defaults: [0.24, 0.28],
            defaultSize: { w: 140, h: 120 },
            build(w, h, adj) {
                const st = clamp(adj[0], 0.08, 0.42) * Math.min(w, h);
                const hl = clamp(adj[1], 0.12, 0.5) * w;
                const headWing = Math.min(h * 0.46, st * 0.8);
                const cy = headWing + st / 2;
                const d = [
                    `M 0,${n(h)}`,
                    `V ${n(cy + st / 2)}`,
                    `Q ${pt(0, cy - st / 2)} ${pt(st, cy - st / 2)}`,
                    `H ${n(w - hl)}`,
                    `V 0`,
                    `L ${pt(w, cy)}`,
                    `L ${pt(w - hl, cy + headWing + st / 2)}`,
                    `V ${n(cy + st / 2)}`,
                    `H ${n(st)}`,
                    `V ${n(h)}`,
                    'Z'
                ].join(' ');
                return { path: d, textRect: { x: st, y: cy - st / 2, w: Math.max(10, w - hl - st), h: st } };
            },
            getHandles(w, h, adj) {
                const st = clamp(adj[0], 0.08, 0.42) * Math.min(w, h);
                const hl = clamp(adj[1], 0.12, 0.5) * w;
                const cy = Math.min(h * 0.46, st * 0.8) + st / 2;
                return [
                    { x: st, y: h, cursor: 'ew-resize', label: 'Shaft Thickness' },
                    { x: w - hl, y: cy, cursor: 'ew-resize', label: 'Head Length' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const next = adj.slice();
                if (idx === 0) next[0] = clamp(lx / Math.max(1, Math.min(w, h)), 0.08, 0.42);
                else next[1] = clamp((w - lx) / Math.max(1, w), 0.12, 0.5);
                return next;
            }
        },
        {
            id: 'uturn-arrow',
            name: 'U-Turn Arrow',
            category: 'Block Arrows',
            msospt: 101,
            defaults: [0.22, 0.26],
            defaultSize: { w: 140, h: 120 },
            build(w, h, adj) {
                const st = clamp(adj[0], 0.08, 0.36) * Math.min(w, h);
                const hl = clamp(adj[1], 0.12, 0.45) * h;
                const outerR = Math.max(st + 4, Math.min(w / 2, h * 0.45));
                const innerR = Math.max(2, outerR - st);
                const rightX = w - st * 0.6;
                const tipX = rightX - st / 2;
                const tipWing = st * 0.45;
                const d = [
                    `M 0,${n(h)}`,
                    `V ${n(outerR)}`,
                    `A ${n(outerR)},${n(outerR)} 0 0 1 ${pt(outerR * 2, outerR)}`,
                    `V ${n(h - hl)}`,
                    `H ${n(Math.min(w, outerR * 2 + tipWing))}`,
                    `L ${pt(outerR * 2 - st / 2, h)}`,
                    `L ${pt(Math.max(st, outerR * 2 - st - tipWing), h - hl)}`,
                    `H ${n(outerR * 2 - st)}`,
                    `V ${n(outerR)}`,
                    `A ${n(innerR)},${n(innerR)} 0 0 0 ${pt(st, outerR)}`,
                    `V ${n(h)}`,
                    'Z'
                ].join(' ');
                return { path: d, textRect: { x: st, y: outerR * 0.3, w: Math.max(10, outerR * 1.4), h: st } };
            },
            getHandles(w, h, adj) {
                const st = clamp(adj[0], 0.08, 0.36) * Math.min(w, h);
                const hl = clamp(adj[1], 0.12, 0.45) * h;
                return [
                    { x: st, y: h, cursor: 'ew-resize', label: 'Shaft Thickness' },
                    { x: Math.min(w, Math.min(w / 2, h * 0.45) * 2), y: h - hl, cursor: 'ns-resize', label: 'Head Length' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const next = adj.slice();
                if (idx === 0) next[0] = clamp(lx / Math.max(1, Math.min(w, h)), 0.08, 0.36);
                else next[1] = clamp((h - ly) / Math.max(1, h), 0.12, 0.45);
                return next;
            }
        },
        {
            id: 'striped-right-arrow',
            name: 'Striped Right Arrow',
            category: 'Block Arrows',
            msospt: 93,
            defaults: [0.25, 0.35],
            defaultSize: { w: 160, h: 90 },
            build(w, h, adj) {
                const sy1 = clamp(adj[0], 0.04, 0.46) * h;
                const sy2 = h - sy1;
                const hl = clamp(clamp(adj[1], 0.1, 0.78) * w, 8, w * 0.78);
                const s1 = w * 0.05;
                const s2 = w * 0.09;
                const s3 = w * 0.15;
                const s4 = w * 0.19;
                const hx = w - hl;
                const main = polyD([[s4, sy1], [hx, sy1], [hx, 0], [w, h / 2], [hx, h], [hx, sy2], [s4, sy2]]);
                const st1 = rectD(0, sy1, s1, sy2 - sy1);
                const st2 = rectD(s2, sy1, s3 - s2, sy2 - sy1);
                return {
                    path: `${st1} ${st2} ${main}`,
                    textRect: { x: s4, y: sy1, w: Math.max(10, hx - s4), h: sy2 - sy1 }
                };
            },
            getHandles(w, h, adj) {
                const sy1 = clamp(adj[0], 0.04, 0.46) * h;
                const hx = w - clamp(adj[1], 0.1, 0.78) * w;
                return [
                    { x: w * 0.3, y: sy1, cursor: 'ns-resize', label: 'Shaft Thickness' },
                    { x: hx, y: h / 2, cursor: 'ew-resize', label: 'Head Length' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const next = adj.slice();
                if (idx === 0) next[0] = clamp(ly / Math.max(1, h), 0.04, 0.46);
                else next[1] = clamp((w - lx) / Math.max(1, w), 0.1, 0.78);
                return next;
            }
        },
        {
            id: 'notched-right-arrow',
            name: 'Notched Right Arrow',
            category: 'Block Arrows',
            msospt: 94,
            defaults: [0.25, 0.35],
            defaultSize: { w: 160, h: 90 },
            build(w, h, adj) {
                const sy1 = clamp(adj[0], 0.04, 0.46) * h;
                const sy2 = h - sy1;
                const hl = clamp(clamp(adj[1], 0.1, 0.78) * w, 8, w * 0.78);
                const hx = w - hl;
                const notch = Math.min(hx * 0.45, (sy2 - sy1) * 0.5);
                return {
                    path: polyD([[0, sy1], [hx, sy1], [hx, 0], [w, h / 2], [hx, h], [hx, sy2], [0, sy2], [notch, h / 2]]),
                    textRect: { x: notch + 4, y: sy1, w: Math.max(10, hx - notch - 4), h: sy2 - sy1 }
                };
            },
            getHandles(w, h, adj) {
                const sy1 = clamp(adj[0], 0.04, 0.46) * h;
                const hx = w - clamp(adj[1], 0.1, 0.78) * w;
                return [
                    { x: w * 0.3, y: sy1, cursor: 'ns-resize', label: 'Shaft Thickness' },
                    { x: hx, y: h / 2, cursor: 'ew-resize', label: 'Head Length' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const next = adj.slice();
                if (idx === 0) next[0] = clamp(ly / Math.max(1, h), 0.04, 0.46);
                else next[1] = clamp((w - lx) / Math.max(1, w), 0.1, 0.78);
                return next;
            }
        },
        {
            id: 'home-plate',
            name: 'Pentagon Arrow',
            category: 'Block Arrows',
            msospt: 15,
            defaults: [0.25],
            defaultSize: { w: 150, h: 90 },
            build(w, h, adj) {
                const tip = clamp(adj[0], 0.05, 0.9) * w;
                const shoulderX = w - tip;
                return {
                    path: polyD([[0, 0], [shoulderX, 0], [w, h / 2], [shoulderX, h], [0, h]]),
                    textRect: { x: 8, y: 8, w: Math.max(12, shoulderX - 10), h: Math.max(12, h - 16) }
                };
            },
            getHandles(w, h, adj) {
                const shoulderX = w - clamp(adj[0], 0.05, 0.9) * w;
                return [{ x: shoulderX, y: 0, cursor: 'ew-resize', label: 'Tip Depth' }];
            },
            applyHandle(idx, lx, ly, w) {
                return [clamp((w - lx) / Math.max(1, w), 0.05, 0.9)];
            }
        },
        {
            id: 'chevron',
            name: 'Chevron',
            category: 'Block Arrows',
            msospt: 55,
            defaults: [0.28],
            defaultSize: { w: 150, h: 90 },
            build(w, h, adj) {
                const tip = clamp(adj[0], 0.05, 0.82) * w;
                return {
                    path: polyD([[0, 0], [w - tip, 0], [w, h / 2], [w - tip, h], [0, h], [tip, h / 2]]),
                    textRect: { x: tip, y: 8, w: Math.max(10, w - 2 * tip), h: Math.max(12, h - 16) }
                };
            },
            getHandles(w, h, adj) {
                const tip = clamp(adj[0], 0.05, 0.82) * w;
                return [{ x: tip, y: h / 2, cursor: 'ew-resize', label: 'Chevron Depth' }];
            },
            applyHandle(idx, lx, ly, w) {
                return [clamp(lx / Math.max(1, w), 0.05, 0.82)];
            }
        },
        {
            id: 'right-arrow-callout',
            name: 'Right Arrow Callout',
            category: 'Block Arrows',
            msospt: 77,
            defaults: [0.62, 0.22],
            defaultSize: { w: 170, h: 110 },
            build(w, h, adj) {
                const boxW = clamp(adj[0], 0.25, 0.85) * w;
                const shHalf = clamp(adj[1], 0.06, 0.4) * h;
                const cy = h / 2;
                const headWing = Math.min(h * 0.45, shHalf * 1.85);
                const headX = Math.max(boxW + 4, w - (w - boxW) * 0.45);
                return {
                    path: polyD([
                        [0, 0], [boxW, 0], [boxW, cy - shHalf],
                        [headX, cy - shHalf], [headX, cy - headWing],
                        [w, cy],
                        [headX, cy + headWing], [headX, cy + shHalf],
                        [boxW, cy + shHalf], [boxW, h], [0, h]
                    ]),
                    textRect: { x: 8, y: 8, w: Math.max(12, boxW - 16), h: Math.max(12, h - 16) }
                };
            },
            getHandles(w, h, adj) {
                const boxW = clamp(adj[0], 0.25, 0.85) * w;
                const shHalf = clamp(adj[1], 0.06, 0.4) * h;
                return [
                    { x: boxW, y: 0, cursor: 'ew-resize', label: 'Callout Box Width' },
                    { x: (boxW + w) / 2, y: h / 2 - shHalf, cursor: 'ns-resize', label: 'Arrow Shaft Thickness' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const next = adj.slice();
                if (idx === 0) next[0] = clamp(lx / Math.max(1, w), 0.25, 0.85);
                else next[1] = clamp((h / 2 - ly) / Math.max(1, h), 0.06, 0.4);
                return next;
            }
        },
        {
            id: 'curved-right-arrow',
            name: 'Curved Right Arrow',
            category: 'Block Arrows',
            msospt: 102,
            defaults: [0.22, 0.30],
            defaultSize: { w: 140, h: 120 },
            build(w, h, adj) {
                const minD = Math.min(w, h);
                const band = clamp(adj[0], 0.10, 0.34) * minD;
                const hl = Math.min(clamp(adj[1], 0.16, 0.44) * minD, w * 0.45);
                const headBaseX = Math.max(8, w - hl);
                const flare = Math.min(band * 0.52, Math.max(4, h * 0.14));
                const headHalfH = Math.min(band * 0.5 + flare, h * 0.31);
                const effBand = Math.min(band, headHalfH * 1.45);
                const tipY = h - headHalfH;
                const headTopY = h - 2 * headHalfH;
                const innerY = Math.max(4, tipY - effBand / 2);
                const outerY = Math.min(h - 1, tipY + effBand / 2);
                const bandX = Math.min(effBand, headBaseX * 0.55);
                const rxOuter = headBaseX;
                const ryOuter = outerY;
                const rxInner = Math.max(2, headBaseX - bandX);
                const ryInner = Math.max(2, innerY);
                const d = [
                    'M 0,0',
                    `A ${n(rxOuter)},${n(ryOuter)} 0 0 0 ${pt(headBaseX, outerY)}`,
                    `L ${pt(headBaseX, h)}`,
                    `L ${pt(w, tipY)}`,
                    `L ${pt(headBaseX, headTopY)}`,
                    `L ${pt(headBaseX, innerY)}`,
                    `A ${n(rxInner)},${n(ryInner)} 0 0 1 ${pt(bandX, 0)}`,
                    'Z'
                ].join(' ');
                return {
                    path: d,
                    textRect: {
                        x: bandX + Math.max(2, (rxInner) * 0.25),
                        y: Math.max(4, innerY * 0.45),
                        w: Math.max(10, headBaseX - bandX * 1.4),
                        h: Math.max(10, effBand)
                    }
                };
            },
            getHandles(w, h, adj) {
                const minD = Math.min(w, h);
                const band = clamp(adj[0], 0.10, 0.34) * minD;
                const hl = Math.min(clamp(adj[1], 0.16, 0.44) * minD, w * 0.45);
                const headBaseX = Math.max(8, w - hl);
                const flare = Math.min(band * 0.52, Math.max(4, h * 0.14));
                const headHalfH = Math.min(band * 0.5 + flare, h * 0.31);
                const effBand = Math.min(band, headHalfH * 1.45);
                const bandX = Math.min(effBand, headBaseX * 0.55);
                return [
                    { x: bandX, y: 0, cursor: 'ew-resize', label: 'Ribbon Thickness' },
                    { x: headBaseX, y: h - headHalfH, cursor: 'ew-resize', label: 'Head Size' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const minD = Math.max(1, Math.min(w, h));
                const next = adj.slice();
                if (idx === 0) next[0] = clamp(lx / minD, 0.10, 0.34);
                else next[1] = clamp((w - lx) / minD, 0.16, 0.44);
                return next;
            }
        },

        // ================= 4. FLOWCHART =================
        {
            id: 'fc-process',
            name: 'Flowchart: Process',
            category: 'Flowchart',
            defaults: [],
            defaultSize: { w: 140, h: 90 },
            build(w, h) { return { path: rectD(0, 0, w, h), textRect: { x: 8, y: 6, w: w - 16, h: h - 12 } }; },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'fc-alt-process',
            name: 'Flowchart: Alternate Process',
            category: 'Flowchart',
            msospt: 176,
            defaults: [],
            defaultSize: { w: 140, h: 90 },
            build(w, h) {
                const r = Math.min(w, h) * 0.18;
                return { path: roundedRectD(0, 0, w, h, r, r), textRect: { x: 10, y: 8, w: w - 20, h: h - 16 } };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'fc-decision',
            name: 'Flowchart: Decision',
            category: 'Flowchart',
            defaults: [],
            defaultSize: { w: 140, h: 100 },
            build(w, h) {
                return {
                    path: polyD([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]),
                    textRect: { x: w * 0.25, y: h * 0.25, w: w * 0.5, h: h * 0.5 }
                };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'fc-data',
            name: 'Flowchart: Data',
            category: 'Flowchart',
            defaults: [],
            defaultSize: { w: 150, h: 90 },
            build(w, h) {
                const sk = w * 0.18;
                return {
                    path: polyD([[sk, 0], [w, 0], [w - sk, h], [0, h]]),
                    textRect: { x: sk + 6, y: 8, w: w - 2 * sk - 12, h: h - 16 }
                };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'fc-predefined',
            name: 'Flowchart: Predefined Process',
            category: 'Flowchart',
            defaults: [],
            defaultSize: { w: 140, h: 90 },
            build(w, h) {
                const s = Math.max(10, w * 0.13);
                return {
                    path: rectD(0, 0, w, h),
                    extraPaths: [{ d: `M ${pt(s, 0)} V ${n(h)} M ${pt(w - s, 0)} V ${n(h)}`, fill: 'none' }],
                    textRect: { x: s + 4, y: 6, w: Math.max(10, w - 2 * s - 8), h: h - 12 }
                };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'fc-internal-storage',
            name: 'Flowchart: Internal Storage',
            category: 'Flowchart',
            defaults: [],
            defaultSize: { w: 140, h: 95 },
            build(w, h) {
                const sx = Math.max(10, w * 0.14);
                const sy = Math.max(10, h * 0.18);
                return {
                    path: rectD(0, 0, w, h),
                    extraPaths: [{ d: `M ${pt(sx, 0)} V ${n(h)} M ${pt(0, sy)} H ${n(w)}`, fill: 'none' }],
                    textRect: { x: sx + 4, y: sy + 4, w: Math.max(10, w - sx - 8), h: Math.max(10, h - sy - 8) }
                };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'fc-document',
            name: 'Flowchart: Document',
            category: 'Flowchart',
            defaults: [],
            defaultSize: { w: 140, h: 100 },
            build(w, h) {
                const base = h * 0.84;
                const amp = h * 0.16;
                const d = `M 0,0 H ${n(w)} V ${n(base)} Q ${pt(w * 0.75, base - amp)} ${pt(w * 0.5, base)} T ${pt(0, base)} Z`;
                return { path: d, textRect: { x: 8, y: 8, w: w - 16, h: base - 16 } };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'fc-multidocument',
            name: 'Flowchart: Multidocument',
            category: 'Flowchart',
            defaults: [],
            defaultSize: { w: 145, h: 105 },
            build(w, h) {
                const dx = Math.max(6, w * 0.08);
                const dy = Math.max(6, h * 0.09);
                const fw = w - 2 * dx;
                const fh = h - 2 * dy;
                const docPath = (ox, oy) => {
                    const base = oy + fh * 0.85;
                    const amp = fh * 0.14;
                    return `M ${pt(ox, oy)} H ${n(ox + fw)} V ${n(base)} Q ${pt(ox + fw * 0.75, base - amp)} ${pt(ox + fw * 0.5, base)} T ${pt(ox, base)} Z`;
                };
                return {
                    path: docPath(0, 2 * dy),
                    extraPaths: [
                        { d: `M ${pt(dx, 2 * dy)} V ${n(dy)} H ${n(dx + fw)} V ${n(dy + fh * 0.85)} H ${n(fw)}`, fill: 'none', linejoin: 'round' },
                        { d: `M ${pt(2 * dx, dy)} V 0 H ${n(w)} V ${n(fh * 0.85)} H ${n(dx + fw)}`, fill: 'none', linejoin: 'round' }
                    ],
                    textRect: { x: 6, y: 2 * dy + 4, w: fw - 12, h: fh * 0.72 }
                };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'fc-terminator',
            name: 'Flowchart: Terminator',
            category: 'Flowchart',
            defaults: [],
            defaultSize: { w: 140, h: 70 },
            build(w, h) {
                const r = h / 2;
                return { path: roundedRectD(0, 0, w, h, r, r), textRect: { x: r * 0.6, y: 6, w: Math.max(12, w - r * 1.2), h: h - 12 } };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'fc-preparation',
            name: 'Flowchart: Preparation',
            category: 'Flowchart',
            defaults: [],
            defaultSize: { w: 140, h: 90 },
            build(w, h) {
                const inset = w * 0.18;
                return {
                    path: polyD([[inset, 0], [w - inset, 0], [w, h / 2], [w - inset, h], [inset, h], [0, h / 2]]),
                    textRect: { x: inset, y: 8, w: w - 2 * inset, h: h - 16 }
                };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'fc-manual-input',
            name: 'Flowchart: Manual Input',
            category: 'Flowchart',
            defaults: [],
            defaultSize: { w: 140, h: 95 },
            build(w, h) {
                return {
                    path: polyD([[0, h * 0.24], [w, 0], [w, h], [0, h]]),
                    textRect: { x: 8, y: h * 0.28, w: w - 16, h: h * 0.64 }
                };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'fc-manual-op',
            name: 'Flowchart: Manual Operation',
            category: 'Flowchart',
            defaults: [],
            defaultSize: { w: 140, h: 95 },
            build(w, h) {
                const inset = w * 0.16;
                return {
                    path: polyD([[0, 0], [w, 0], [w - inset, h], [inset, h]]),
                    textRect: { x: inset + 4, y: 8, w: w - 2 * inset - 8, h: h - 16 }
                };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'fc-connector',
            name: 'Flowchart: Connector',
            category: 'Flowchart',
            msospt: 120,
            defaults: [],
            defaultSize: { w: 90, h: 90 },
            build(w, h) {
                return {
                    path: ellipseD(w / 2, h / 2, w / 2, h / 2),
                    textRect: { x: w * 0.18, y: h * 0.18, w: w * 0.64, h: h * 0.64 }
                };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'fc-offpage',
            name: 'Flowchart: Off-Page Connector',
            category: 'Flowchart',
            defaults: [],
            defaultSize: { w: 100, h: 100 },
            build(w, h) {
                return {
                    path: polyD([[0, 0], [w, 0], [w, h * 0.68], [w / 2, h], [0, h * 0.68]]),
                    textRect: { x: 8, y: 8, w: w - 16, h: h * 0.6 }
                };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'fc-delay',
            name: 'Flowchart: Delay',
            category: 'Flowchart',
            defaults: [],
            defaultSize: { w: 140, h: 90 },
            build(w, h) {
                const rx = Math.min(w * 0.5, h * 0.5);
                const xEdge = w - rx;
                return {
                    path: `M 0,0 H ${n(xEdge)} A ${n(rx)},${n(h / 2)} 0 0 1 ${pt(xEdge, h)} H 0 Z`,
                    textRect: { x: 8, y: 8, w: Math.max(12, w - rx * 0.5 - 12), h: h - 16 }
                };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'fc-database',
            name: 'Flowchart: Magnetic Disk',
            category: 'Flowchart',
            defaults: [],
            defaultSize: { w: 100, h: 120 },
            build(w, h) {
                const rx = w / 2;
                const ry = h * 0.14;
                const body = `M ${pt(0, ry)} A ${n(rx)},${n(ry)} 0 0 1 ${pt(w, ry)} V ${n(h - ry)} A ${n(rx)},${n(ry)} 0 0 1 ${pt(0, h - ry)} Z`;
                const rim = `M ${pt(0, ry)} A ${n(rx)},${n(ry)} 0 0 0 ${pt(w, ry)} M ${pt(0, ry * 2)} A ${n(rx)},${n(ry)} 0 0 0 ${pt(w, ry * 2)} M ${pt(0, ry * 3)} A ${n(rx)},${n(ry)} 0 0 0 ${pt(w, ry * 3)}`;
                return {
                    path: body,
                    extraPaths: [{ d: rim, fill: 'none' }],
                    textRect: { x: 8, y: ry * 3.4, w: w - 16, h: Math.max(12, h - ry * 4.6) }
                };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'fc-merge',
            name: 'Flowchart: Merge',
            category: 'Flowchart',
            defaults: [],
            defaultSize: { w: 120, h: 100 },
            build(w, h) {
                return { path: polyD([[0, 0], [w, 0], [w / 2, h]]), textRect: { x: w * 0.25, y: 6, w: w * 0.5, h: h * 0.45 } };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'fc-extract',
            name: 'Flowchart: Extract',
            category: 'Flowchart',
            defaults: [],
            defaultSize: { w: 120, h: 100 },
            build(w, h) {
                return { path: polyD([[w / 2, 0], [w, h], [0, h]]), textRect: { x: w * 0.25, y: h * 0.45, w: w * 0.5, h: h * 0.45 } };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'fc-or',
            name: 'Flowchart: Or',
            category: 'Flowchart',
            defaults: [],
            defaultSize: { w: 100, h: 100 },
            build(w, h) {
                return {
                    path: ellipseD(w / 2, h / 2, w / 2, h / 2),
                    extraPaths: [{ d: `M ${pt(w / 2, 0)} V ${n(h)} M ${pt(0, h / 2)} H ${n(w)}`, fill: 'none' }],
                    textRect: { x: w * 0.2, y: h * 0.2, w: w * 0.6, h: h * 0.6 }
                };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'fc-summing',
            name: 'Flowchart: Summing Junction',
            category: 'Flowchart',
            defaults: [],
            defaultSize: { w: 100, h: 100 },
            build(w, h) {
                const dx = (w / 2) * Math.SQRT1_2;
                const dy = (h / 2) * Math.SQRT1_2;
                const cx = w / 2;
                const cy = h / 2;
                return {
                    path: ellipseD(cx, cy, w / 2, h / 2),
                    extraPaths: [{
                        d: `M ${pt(cx - dx, cy - dy)} L ${pt(cx + dx, cy + dy)} M ${pt(cx + dx, cy - dy)} L ${pt(cx - dx, cy + dy)}`,
                        fill: 'none'
                    }],
                    textRect: { x: w * 0.2, y: h * 0.2, w: w * 0.6, h: h * 0.6 }
                };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },

        // ================= 5. STARS & BANNERS =================
        makeStarSpec('star-4', '4-Point Star', 4, 0.28),
        makeStarSpec('star-5', '5-Point Star', 5, 0.38),
        makeStarSpec('star-6', '6-Point Star', 6, 0.5),
        makeStarSpec('star-8', '8-Point Star', 8, 0.42),
        makeStarSpec('star-10', '10-Point Star', 10, 0.46),
        makeStarSpec('star-12', '12-Point Star', 12, 0.55),
        makeStarSpec('star-16', '16-Point Star', 16, 0.64),
        makeStarSpec('star-24', '24-Point Star', 24, 0.72),
        makeStarSpec('star-32', '32-Point Star', 32, 0.78),
        {
            id: 'explosion-1',
            name: 'Explosion 1',
            category: 'Stars & Banners',
            defaults: [],
            defaultSize: { w: 130, h: 120 },
            build(w, h) {
                const raw = [
                    [50, 12], [60, 2], [62, 18], [78, 6], [74, 24], [95, 22], [82, 40], [98, 52],
                    [80, 62], [94, 80], [74, 78], [76, 96], [58, 82], [48, 98], [40, 82], [22, 95],
                    [26, 76], [4, 78], [18, 58], [2, 46], [20, 38], [8, 18], [28, 22], [32, 4]
                ];
                return {
                    path: polyD(raw.map(([x, y]) => [x * w / 100, y * h / 100])),
                    textRect: { x: w * 0.24, y: h * 0.26, w: w * 0.52, h: h * 0.48 }
                };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'explosion-2',
            name: 'Explosion 2',
            category: 'Stars & Banners',
            defaults: [],
            defaultSize: { w: 130, h: 120 },
            build(w, h) {
                const raw = [
                    [50, 14], [58, 2], [64, 16], [76, 4], [74, 20], [92, 14], [82, 32], [98, 36],
                    [84, 50], [98, 66], [80, 68], [86, 88], [66, 80], [64, 98], [50, 84], [36, 98],
                    [34, 80], [14, 88], [20, 68], [2, 66], [16, 50], [2, 36], [18, 32], [8, 14], [26, 20], [24, 4], [36, 16], [42, 2]
                ];
                return {
                    path: polyD(raw.map(([x, y]) => [x * w / 100, y * h / 100])),
                    textRect: { x: w * 0.24, y: h * 0.26, w: w * 0.52, h: h * 0.48 }
                };
            },
            getHandles() { return []; },
            applyHandle(idx, lx, ly, w, h, adj) { return adj; }
        },
        {
            id: 'ribbon-up',
            name: 'Up Ribbon Banner',
            category: 'Stars & Banners',
            defaults: [0.18, 0.16],
            defaultSize: { w: 170, h: 90 },
            build(w, h, adj) {
                const wing = clamp(adj[0], 0.08, 0.35) * w;
                const drop = clamp(adj[1], 0.04, 0.38) * h;
                const foldW = Math.max(4, wing * 0.38);
                const centerBottom = h - drop;
                const body = polyD([[wing - foldW, 0], [w - (wing - foldW), 0], [w - (wing - foldW), centerBottom], [wing - foldW, centerBottom]]);
                const wingL = polyD([[0, drop], [wing, drop], [wing, h], [0, h], [wing * 0.42, drop + (h - drop) / 2]]);
                const wingR = polyD([[w - wing, drop], [w, drop], [w - wing * 0.42, drop + (h - drop) / 2], [w, h], [w - wing, h]]);
                const flapL = polyD([[wing - foldW, centerBottom], [wing, centerBottom], [wing, h]]);
                const flapR = polyD([[w - wing, centerBottom], [w - (wing - foldW), centerBottom], [w - wing, h]]);
                return {
                    path: `${wingL} ${wingR} ${flapL} ${flapR} ${body}`,
                    extraPaths: [
                        { d: `${flapL} ${flapR}`, fill: 'rgba(0,0,0,0.22)', stroke: 'none', overlay: 'shade' }
                    ],
                    textRect: { x: wing - foldW + 4, y: 4, w: Math.max(12, w - 2 * (wing - foldW) - 8), h: Math.max(12, centerBottom - 8) }
                };
            },
            getHandles(w, h, adj) {
                const wing = clamp(adj[0], 0.08, 0.35) * w;
                const drop = clamp(adj[1], 0.04, 0.38) * h;
                return [
                    { x: wing, y: h, cursor: 'ew-resize', label: 'Banner Wing Width' },
                    { x: w / 2, y: h - drop, cursor: 'ns-resize', label: 'Ribbon Lift' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const next = adj.slice();
                if (idx === 0) next[0] = clamp(lx / Math.max(1, w), 0.08, 0.35);
                else next[1] = clamp((h - ly) / Math.max(1, h), 0.04, 0.38);
                return next;
            }
        },
        {
            id: 'ribbon-down',
            name: 'Down Ribbon Banner',
            category: 'Stars & Banners',
            defaults: [0.18, 0.16],
            defaultSize: { w: 170, h: 90 },
            build(w, h, adj) {
                const wing = clamp(adj[0], 0.08, 0.35) * w;
                const drop = clamp(adj[1], 0.04, 0.38) * h;
                const foldW = Math.max(4, wing * 0.38);
                const body = polyD([[wing - foldW, drop], [w - (wing - foldW), drop], [w - (wing - foldW), h], [wing - foldW, h]]);
                const wingL = polyD([[0, 0], [wing, 0], [wing, h - drop], [0, h - drop], [wing * 0.42, (h - drop) / 2]]);
                const wingR = polyD([[w - wing, 0], [w, 0], [w - wing * 0.42, (h - drop) / 2], [w, h - drop], [w - wing, h - drop]]);
                const flapL = polyD([[wing - foldW, drop], [wing, drop], [wing, 0]]);
                const flapR = polyD([[w - wing, drop], [w - (wing - foldW), drop], [w - wing, 0]]);
                return {
                    path: `${wingL} ${wingR} ${flapL} ${flapR} ${body}`,
                    extraPaths: [
                        { d: `${flapL} ${flapR}`, fill: 'rgba(0,0,0,0.22)', stroke: 'none', overlay: 'shade' }
                    ],
                    textRect: { x: wing - foldW + 4, y: drop + 4, w: Math.max(12, w - 2 * (wing - foldW) - 8), h: Math.max(12, h - drop - 8) }
                };
            },
            getHandles(w, h, adj) {
                const wing = clamp(adj[0], 0.08, 0.35) * w;
                const drop = clamp(adj[1], 0.04, 0.38) * h;
                return [
                    { x: wing, y: 0, cursor: 'ew-resize', label: 'Banner Wing Width' },
                    { x: w / 2, y: drop, cursor: 'ns-resize', label: 'Ribbon Drop' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const next = adj.slice();
                if (idx === 0) next[0] = clamp(lx / Math.max(1, w), 0.08, 0.35);
                else next[1] = clamp(ly / Math.max(1, h), 0.04, 0.38);
                return next;
            }
        },
        {
            id: 'ribbon-curved-up',
            name: 'Curved Up Ribbon',
            category: 'Stars & Banners',
            defaults: [0.18, 0.16],
            defaultSize: { w: 170, h: 95 },
            build(w, h, adj) {
                const wing = clamp(adj[0], 0.08, 0.34) * w;
                const lift = clamp(adj[1], 0.04, 0.34) * h;
                const foldW = Math.max(4, wing * 0.35);
                const xL = wing - foldW;
                const xR = w - xL;
                const centerH = h - lift;
                const body = `M ${pt(xL, lift * 0.4)} Q ${pt(w / 2, -lift * 0.4)} ${pt(xR, lift * 0.4)} V ${n(centerH)} Q ${pt(w / 2, centerH - lift * 0.7)} ${pt(xL, centerH)} Z`;
                const wingL = polyD([[0, lift], [wing, lift], [wing, h], [0, h], [wing * 0.42, (lift + h) / 2]]);
                const wingR = polyD([[w - wing, lift], [w, lift], [w - wing * 0.42, (lift + h) / 2], [w, h], [w - wing, h]]);
                const flapL = polyD([[xL, centerH], [wing, centerH], [wing, h]]);
                const flapR = polyD([[w - wing, centerH], [xR, centerH], [w - wing, h]]);
                return {
                    path: `${wingL} ${wingR} ${flapL} ${flapR} ${body}`,
                    extraPaths: [{ d: `${flapL} ${flapR}`, fill: 'rgba(0,0,0,0.22)', stroke: 'none', overlay: 'shade' }],
                    textRect: { x: xL + 4, y: lift * 0.5, w: Math.max(12, xR - xL - 8), h: Math.max(12, centerH - lift * 0.8) }
                };
            },
            getHandles(w, h, adj) {
                const wing = clamp(adj[0], 0.08, 0.34) * w;
                const lift = clamp(adj[1], 0.04, 0.34) * h;
                return [
                    { x: wing, y: h, cursor: 'ew-resize', label: 'Wing Width' },
                    { x: w / 2, y: h - lift, cursor: 'ns-resize', label: 'Curve Height' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const next = adj.slice();
                if (idx === 0) next[0] = clamp(lx / Math.max(1, w), 0.08, 0.34);
                else next[1] = clamp((h - ly) / Math.max(1, h), 0.04, 0.34);
                return next;
            }
        },
        {
            id: 'ribbon-curved-down',
            name: 'Curved Down Ribbon',
            category: 'Stars & Banners',
            defaults: [0.18, 0.16],
            defaultSize: { w: 170, h: 95 },
            build(w, h, adj) {
                const wing = clamp(adj[0], 0.08, 0.34) * w;
                const drop = clamp(adj[1], 0.04, 0.34) * h;
                const foldW = Math.max(4, wing * 0.35);
                const xL = wing - foldW;
                const xR = w - xL;
                const body = `M ${pt(xL, drop)} Q ${pt(w / 2, drop + drop * 0.7)} ${pt(xR, drop)} V ${n(h - drop * 0.4)} Q ${pt(w / 2, h + drop * 0.35)} ${pt(xL, h - drop * 0.4)} Z`;
                const wingL = polyD([[0, 0], [wing, 0], [wing, h - drop], [0, h - drop], [wing * 0.42, (h - drop) / 2]]);
                const wingR = polyD([[w - wing, 0], [w, 0], [w - wing * 0.42, (h - drop) / 2], [w, h - drop], [w - wing, h - drop]]);
                const flapL = polyD([[xL, drop], [wing, drop], [wing, 0]]);
                const flapR = polyD([[w - wing, drop], [xR, drop], [w - wing, 0]]);
                const trY = clamp(drop + 4, 4, Math.max(4, h - 12));
                const trH = Math.max(6, h - trY - drop * 0.6 - 4);
                return {
                    path: `${wingL} ${wingR} ${flapL} ${flapR} ${body}`,
                    extraPaths: [{ d: `${flapL} ${flapR}`, fill: 'rgba(0,0,0,0.22)', stroke: 'none', overlay: 'shade' }],
                    textRect: { x: xL + 4, y: trY, w: Math.max(12, xR - xL - 8), h: trH }
                };
            },
            getHandles(w, h, adj) {
                const wing = clamp(adj[0], 0.08, 0.34) * w;
                const drop = clamp(adj[1], 0.04, 0.34) * h;
                return [
                    { x: wing, y: 0, cursor: 'ew-resize', label: 'Wing Width' },
                    { x: w / 2, y: drop, cursor: 'ns-resize', label: 'Curve Depth' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const next = adj.slice();
                if (idx === 0) next[0] = clamp(lx / Math.max(1, w), 0.08, 0.34);
                else next[1] = clamp(ly / Math.max(1, h), 0.04, 0.34);
                return next;
            }
        },
        {
            id: 'scroll-vertical',
            name: 'Vertical Scroll',
            category: 'Stars & Banners',
            defaults: [0.13],
            defaultSize: { w: 120, h: 140 },
            build(w, h, adj) {
                const curl = clamp(adj[0], 0.06, 0.24) * Math.min(w, h);
                const r = curl / 2;
                const main = [
                    `M ${pt(curl, 0)}`,
                    `H ${n(w - r)}`,
                    `A ${n(r)},${n(r)} 0 0 1 ${pt(w, r)}`,
                    `A ${n(r)},${n(r)} 0 0 1 ${pt(w - r, curl)}`,
                    `H ${n(w - curl)}`,
                    `V ${n(h - curl)}`,
                    `H ${n(w - curl * 0.5)}`,
                    `A ${n(r)},${n(r)} 0 0 1 ${pt(w - curl * 0.5, h)}`,
                    `H ${n(r)}`,
                    `A ${n(r)},${n(r)} 0 0 1 ${pt(0, h - r)}`,
                    `A ${n(r)},${n(r)} 0 0 1 ${pt(r, h - curl)}`,
                    `H ${n(curl)}`,
                    `V ${n(r)}`,
                    `A ${n(r)},${n(r)} 0 0 1 ${pt(curl, 0)}`,
                    'Z'
                ].join(' ');
                const topShade = `M ${pt(w - curl, 0)} H ${n(w - r)} A ${n(r)},${n(r)} 0 0 1 ${pt(w - r, curl)} H ${n(w - curl)} Z`;
                const botShade = `M ${pt(r, h - curl)} H ${n(curl)} V ${n(h)} H ${n(r)} A ${n(r)},${n(r)} 0 0 1 ${pt(r, h - curl)} Z`;
                return {
                    path: main,
                    extraPaths: [
                        { d: `${topShade} ${botShade}`, fill: 'rgba(0,0,0,0.18)', stroke: 'none', overlay: 'shade' },
                        { d: `M ${pt(curl, curl)} H ${n(w - curl)} M ${pt(curl, h - curl)} H ${n(w - curl)}`, fill: 'none' }
                    ],
                    textRect: { x: curl + 4, y: curl + 4, w: Math.max(12, w - 2 * curl - 8), h: Math.max(12, h - 2 * curl - 8) }
                };
            },
            getHandles(w, h, adj) {
                const curl = clamp(adj[0], 0.06, 0.24) * Math.min(w, h);
                return [{ x: curl, y: curl, cursor: 'nwse-resize', label: 'Scroll Curl Size' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                return [clamp(Math.min(lx, ly) / Math.max(1, Math.min(w, h)), 0.06, 0.24)];
            }
        },
        {
            id: 'scroll-horizontal',
            name: 'Horizontal Scroll',
            category: 'Stars & Banners',
            defaults: [0.13],
            defaultSize: { w: 160, h: 110 },
            build(w, h, adj) {
                const curl = clamp(adj[0], 0.06, 0.24) * Math.min(w, h);
                const r = curl / 2;
                const main = [
                    `M ${pt(0, curl)}`,
                    `A ${n(r)},${n(r)} 0 0 1 ${pt(r, 0)}`,
                    `A ${n(r)},${n(r)} 0 0 1 ${pt(curl, r)}`,
                    `V ${n(curl)}`,
                    `H ${n(w - curl)}`,
                    `V ${n(r)}`,
                    `A ${n(r)},${n(r)} 0 0 1 ${pt(w - r, 0)}`,
                    `A ${n(r)},${n(r)} 0 0 1 ${pt(w, r)}`,
                    `V ${n(h - curl)}`,
                    `A ${n(r)},${n(r)} 0 0 1 ${pt(w - r, h)}`,
                    `H ${n(curl)}`,
                    `V ${n(h - r)}`,
                    `A ${n(r)},${n(r)} 0 0 1 ${pt(r, h)}`,
                    `A ${n(r)},${n(r)} 0 0 1 ${pt(0, h - r)}`,
                    'Z'
                ].join(' ');
                const shadeL = `M ${pt(0, curl)} A ${n(r)},${n(r)} 0 0 1 ${pt(curl, curl)} V ${n(h - curl)} A ${n(r)},${n(r)} 0 0 1 ${pt(0, h - r)} Z`;
                return {
                    path: main,
                    extraPaths: [
                        { d: shadeL, fill: 'rgba(0,0,0,0.16)', stroke: 'none', overlay: 'shade' },
                        { d: `M ${pt(curl, curl)} V ${n(h - curl)} M ${pt(w - curl, curl)} V ${n(h - curl)}`, fill: 'none' }
                    ],
                    textRect: { x: curl + 4, y: curl + 4, w: Math.max(12, w - 2 * curl - 8), h: Math.max(12, h - 2 * curl - 8) }
                };
            },
            getHandles(w, h, adj) {
                const curl = clamp(adj[0], 0.06, 0.24) * Math.min(w, h);
                return [{ x: curl, y: curl, cursor: 'nwse-resize', label: 'Scroll Curl Size' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                return [clamp(Math.min(lx, ly) / Math.max(1, Math.min(w, h)), 0.06, 0.24)];
            }
        },
        {
            id: 'wave',
            name: 'Wave',
            category: 'Stars & Banners',
            defaults: [0.12, 0],
            defaultSize: { w: 160, h: 90 },
            build(w, h, adj) {
                const amp = clamp(adj[0], 0, 0.24) * h;
                const sh = clamp(adj[1], -0.25, 0.25) * w;
                const topX1 = Math.max(0, sh);
                const topX2 = Math.min(w, w + sh);
                const botX1 = Math.max(0, -sh);
                const botX2 = Math.min(w, w - sh);
                const yTop = amp;
                const yBot = h - amp;
                const d = [
                    `M ${pt(topX1, yTop)}`,
                    `C ${pt(topX1 + (topX2 - topX1) * 0.35, -amp * 0.6)} ${pt(topX1 + (topX2 - topX1) * 0.65, amp * 2.2)} ${pt(topX2, yTop)}`,
                    `L ${pt(botX2, yBot)}`,
                    `C ${pt(botX1 + (botX2 - botX1) * 0.65, h + amp * 0.6)} ${pt(botX1 + (botX2 - botX1) * 0.35, h - amp * 2.2)} ${pt(botX1, yBot)}`,
                    'Z'
                ].join(' ');
                return { path: d, textRect: { x: w * 0.12, y: amp * 1.1, w: w * 0.76, h: Math.max(12, h - amp * 2.2) } };
            },
            getHandles(w, h, adj) {
                const amp = clamp(adj[0], 0, 0.24) * h;
                const sh = clamp(adj[1], -0.25, 0.25) * w;
                return [
                    { x: w / 2, y: amp, cursor: 'ns-resize', label: 'Wave Height' },
                    { x: Math.max(0, Math.min(w, w / 2 + sh)), y: 0, cursor: 'ew-resize', label: 'Horizontal Slant' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const next = adj.slice();
                if (idx === 0) next[0] = clamp(ly / Math.max(1, h), 0, 0.24);
                else next[1] = clamp((lx - w / 2) / Math.max(1, w), -0.25, 0.25);
                return next;
            }
        },
        {
            id: 'double-wave',
            name: 'Double Wave',
            category: 'Stars & Banners',
            defaults: [0.1, 0],
            defaultSize: { w: 160, h: 90 },
            build(w, h, adj) {
                const amp = clamp(adj[0], 0, 0.22) * h;
                const sh = clamp(adj[1], -0.25, 0.25) * w;
                const xL = Math.max(0, sh);
                const xR = Math.min(w, w + sh);
                const bxL = Math.max(0, -sh);
                const bxR = Math.min(w, w - sh);
                const spanT = xR - xL;
                const spanB = bxR - bxL;
                const yT = amp;
                const yB = h - amp;
                const d = [
                    `M ${pt(xL, yT)}`,
                    `Q ${pt(xL + spanT * 0.125, yT - amp)} ${pt(xL + spanT * 0.25, yT)}`,
                    `T ${pt(xL + spanT * 0.5, yT)}`,
                    `T ${pt(xL + spanT * 0.75, yT)}`,
                    `T ${pt(xR, yT)}`,
                    `L ${pt(bxR, yB)}`,
                    `Q ${pt(bxL + spanB * 0.875, yB + amp)} ${pt(bxL + spanB * 0.75, yB)}`,
                    `T ${pt(bxL + spanB * 0.5, yB)}`,
                    `T ${pt(bxL + spanB * 0.25, yB)}`,
                    `T ${pt(bxL, yB)}`,
                    'Z'
                ].join(' ');
                return { path: d, textRect: { x: w * 0.12, y: amp * 1.1, w: w * 0.76, h: Math.max(12, h - amp * 2.2) } };
            },
            getHandles(w, h, adj) {
                const amp = clamp(adj[0], 0, 0.22) * h;
                const sh = clamp(adj[1], -0.25, 0.25) * w;
                return [
                    { x: w / 2, y: amp, cursor: 'ns-resize', label: 'Wave Height' },
                    { x: Math.max(0, Math.min(w, w / 2 + sh)), y: 0, cursor: 'ew-resize', label: 'Horizontal Slant' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const next = adj.slice();
                if (idx === 0) next[0] = clamp(ly / Math.max(1, h), 0, 0.22);
                else next[1] = clamp((lx - w / 2) / Math.max(1, w), -0.25, 0.25);
                return next;
            }
        },

        // ================= 6. CALLOUTS =================
        {
            id: 'callout-rect',
            name: 'Rectangular Callout',
            category: 'Callouts',
            defaults: [0.25, 1.28],
            defaultSize: { w: 160, h: 100 },
            build(w, h, adj) {
                const tx = clamp(adj[0], -1.5, 2.5) * w;
                const ty = clamp(adj[1], -1.5, 2.5) * h;
                const side = calloutAnchorOnRect(w, h, w / 2, h / 2, tx, ty);
                const bw = clamp(w * 0.16, 10, 26);
                const bh = clamp(h * 0.2, 10, 24);
                let d;
                if (side === 'bottom') {
                    const bx = clamp(w * 0.42, bw, w - bw);
                    d = polyD([[0, 0], [w, 0], [w, h], [Math.min(w - 4, bx + bw / 2), h], [tx, ty], [Math.max(4, bx - bw / 2), h], [0, h]]);
                } else if (side === 'top') {
                    const bx = clamp(w * 0.42, bw, w - bw);
                    d = polyD([[0, 0], [Math.max(4, bx - bw / 2), 0], [tx, ty], [Math.min(w - 4, bx + bw / 2), 0], [w, 0], [w, h], [0, h]]);
                } else if (side === 'right') {
                    const by = clamp(h * 0.48, bh, h - bh);
                    d = polyD([[0, 0], [w, 0], [w, Math.max(4, by - bh / 2)], [tx, ty], [w, Math.min(h - 4, by + bh / 2)], [w, h], [0, h]]);
                } else {
                    const by = clamp(h * 0.48, bh, h - bh);
                    d = polyD([[0, 0], [w, 0], [w, h], [0, h], [0, Math.min(h - 4, by + bh / 2)], [tx, ty], [0, Math.max(4, by - bh / 2)]]);
                }
                return { path: d, textRect: { x: 8, y: 8, w: w - 16, h: h - 16 } };
            },
            getHandles(w, h, adj) {
                return [{ x: clamp(adj[0], -1.5, 2.5) * w, y: clamp(adj[1], -1.5, 2.5) * h, cursor: 'move', label: 'Callout Tail Tip' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                return [clamp(lx / Math.max(1, w), -1.5, 2.5), clamp(ly / Math.max(1, h), -1.5, 2.5)];
            }
        },
        {
            id: 'callout-rounded',
            name: 'Rounded Rectangular Callout',
            category: 'Callouts',
            defaults: [0.22, 0.25, 1.28],
            defaultSize: { w: 160, h: 100 },
            build(w, h, adj) {
                const maxR = Math.min(w, h) / 2;
                const r = clamp(adj[0], 0, 1) * Math.min(maxR, Math.min(w, h) * 0.42);
                const tx = clamp(adj[1], -1.5, 2.5) * w;
                const ty = clamp(adj[2], -1.5, 2.5) * h;
                const side = calloutAnchorOnRect(w, h, w / 2, h / 2, tx, ty);
                const bw = clamp(w * 0.16, 10, 24);
                const bh = clamp(h * 0.2, 10, 22);
                const bx = clamp(w * 0.42, r + bw / 2 + 2, w - r - bw / 2 - 2);
                const by = clamp(h * 0.48, r + bh / 2 + 2, h - r - bh / 2 - 2);
                const segs = [`M ${pt(r, 0)}`];
                if (side === 'top') {
                    segs.push(`H ${n(Math.max(r, bx - bw / 2))} L ${pt(tx, ty)} L ${pt(Math.min(w - r, bx + bw / 2), 0)}`);
                }
                segs.push(`H ${n(w - r)}`);
                if (r > 0.1) segs.push(`A ${n(r)},${n(r)} 0 0 1 ${pt(w, r)}`);
                if (side === 'right') {
                    segs.push(`V ${n(Math.max(r, by - bh / 2))} L ${pt(tx, ty)} L ${pt(w, Math.min(h - r, by + bh / 2))}`);
                }
                segs.push(`V ${n(h - r)}`);
                if (r > 0.1) segs.push(`A ${n(r)},${n(r)} 0 0 1 ${pt(w - r, h)}`);
                if (side === 'bottom') {
                    segs.push(`H ${n(Math.min(w - r, bx + bw / 2))} L ${pt(tx, ty)} L ${pt(Math.max(r, bx - bw / 2), h)}`);
                }
                segs.push(`H ${n(r)}`);
                if (r > 0.1) segs.push(`A ${n(r)},${n(r)} 0 0 1 ${pt(0, h - r)}`);
                if (side === 'left') {
                    segs.push(`V ${n(Math.min(h - r, by + bh / 2))} L ${pt(tx, ty)} L ${pt(0, Math.max(r, by - bh / 2))}`);
                }
                segs.push(`V ${n(r)}`);
                if (r > 0.1) segs.push(`A ${n(r)},${n(r)} 0 0 1 ${pt(r, 0)}`);
                segs.push('Z');
                const trX = clamp(r * 0.6, 8, Math.max(8, w * 0.4));
                return { path: segs.join(' '), textRect: { x: trX, y: 8, w: Math.max(8, w - trX * 2), h: Math.max(8, h - 16) } };
            },
            getHandles(w, h, adj) {
                const maxR = Math.min(w, h) * 0.42;
                const r = clamp(adj[0], 0, 1) * maxR;
                return [
                    { x: r, y: 0, cursor: 'ew-resize', label: 'Corner Radius' },
                    { x: clamp(adj[1], -1.5, 2.5) * w, y: clamp(adj[2], -1.5, 2.5) * h, cursor: 'move', label: 'Callout Tail Tip' }
                ];
            },
            applyHandle(idx, lx, ly, w, h, adj) {
                const next = adj.slice();
                if (idx === 0) {
                    const maxR = Math.max(1, Math.min(w, h) * 0.42);
                    next[0] = clamp(lx / maxR, 0, 1);
                } else {
                    next[1] = clamp(lx / Math.max(1, w), -1.5, 2.5);
                    next[2] = clamp(ly / Math.max(1, h), -1.5, 2.5);
                }
                return next;
            }
        },
        {
            id: 'callout-oval',
            name: 'Oval Callout',
            category: 'Callouts',
            defaults: [0.25, 1.28],
            defaultSize: { w: 160, h: 100 },
            build(w, h, adj) {
                const tx = clamp(adj[0], -1.5, 2.5) * w;
                const ty = clamp(adj[1], -1.5, 2.5) * h;
                const cx = w / 2;
                const cy = h / 2;
                const rx = w / 2;
                const ry = h / 2;
                const baseAngle = Math.atan2((ty - cy) / Math.max(1, ry), (tx - cx) / Math.max(1, rx));
                const spread = 0.22;
                const a1 = baseAngle - spread;
                const a2 = baseAngle + spread;
                const p1 = { x: cx + rx * Math.cos(a1), y: cy + ry * Math.sin(a1) };
                const p2 = { x: cx + rx * Math.cos(a2), y: cy + ry * Math.sin(a2) };
                const distNorm = Math.hypot((tx - cx) / Math.max(1, rx), (ty - cy) / Math.max(1, ry));
                if (distNorm <= 1.02) {
                    return { path: ellipseD(cx, cy, rx, ry), textRect: { x: w * 0.16, y: h * 0.16, w: w * 0.68, h: h * 0.68 } };
                }
                const d = `M ${pt(p2.x, p2.y)} A ${n(rx)},${n(ry)} 0 1 1 ${pt(p1.x, p1.y)} L ${pt(tx, ty)} Z`;
                return { path: d, textRect: { x: w * 0.16, y: h * 0.16, w: w * 0.68, h: h * 0.68 } };
            },
            getHandles(w, h, adj) {
                return [{ x: clamp(adj[0], -1.5, 2.5) * w, y: clamp(adj[1], -1.5, 2.5) * h, cursor: 'move', label: 'Callout Tail Tip' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                return [clamp(lx / Math.max(1, w), -1.5, 2.5), clamp(ly / Math.max(1, h), -1.5, 2.5)];
            }
        },
        {
            id: 'callout-cloud',
            name: 'Cloud Callout',
            category: 'Callouts',
            defaults: [0.22, 1.3],
            defaultSize: { w: 165, h: 105 },
            build(w, h, adj) {
                const tx = clamp(adj[0], -1.5, 2.5) * w;
                const ty = clamp(adj[1], -1.5, 2.5) * h;
                const body = scalePath100([
                    ['M', 22, 42],
                    ['C', 18, 20, 42, 8, 56, 22],
                    ['C', 68, 8, 92, 18, 86, 40],
                    ['C', 100, 44, 98, 72, 82, 74],
                    ['C', 80, 92, 54, 94, 46, 80],
                    ['C', 32, 92, 12, 84, 16, 68],
                    ['C', 2, 64, 4, 42, 22, 42],
                    ['Z']
                ], w, h);
                const cx = w / 2;
                const cy = h / 2;
                const ang = Math.atan2(ty - cy, tx - cx);
                const startX = cx + (w * 0.42) * Math.cos(ang);
                const startY = cy + (h * 0.42) * Math.sin(ang);
                const minD = Math.min(w, h);
                const b1 = ellipseD(startX + (tx - startX) * 0.28, startY + (ty - startY) * 0.28, Math.max(5, minD * 0.085), Math.max(4, minD * 0.07));
                const b2 = ellipseD(startX + (tx - startX) * 0.62, startY + (ty - startY) * 0.62, Math.max(3.5, minD * 0.055), Math.max(3, minD * 0.048));
                const b3 = ellipseD(tx, ty, Math.max(2.5, minD * 0.032), Math.max(2.5, minD * 0.03));
                return {
                    path: `${body} ${b1} ${b2} ${b3}`,
                    textRect: { x: w * 0.18, y: h * 0.25, w: w * 0.64, h: h * 0.48 }
                };
            },
            getHandles(w, h, adj) {
                return [{ x: clamp(adj[0], -1.5, 2.5) * w, y: clamp(adj[1], -1.5, 2.5) * h, cursor: 'move', label: 'Thought Bubble Tip' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                return [clamp(lx / Math.max(1, w), -1.5, 2.5), clamp(ly / Math.max(1, h), -1.5, 2.5)];
            }
        },
        {
            id: 'callout-line-1',
            name: 'Line Callout 1',
            category: 'Callouts',
            defaults: [-0.22, 1.25],
            defaultSize: { w: 150, h: 90 },
            build(w, h, adj) {
                const tx = clamp(adj[0], -1.5, 2.5) * w;
                const ty = clamp(adj[1], -1.5, 2.5) * h;
                const ax = tx >= w / 2 ? w : 0;
                const ay = clamp(h * 0.35, 8, h - 8);
                const kneeX = ax + (tx - ax) * 0.45;
                const leaderD = `M ${pt(ax, ay)} L ${pt(kneeX, ay)} L ${pt(tx, ty)}`;
                return {
                    path: rectD(0, 0, w, h),
                    extraPaths: [{ d: leaderD, fill: 'none', linejoin: 'round', linecap: 'round' }],
                    textRect: { x: 8, y: 8, w: w - 16, h: h - 16 }
                };
            },
            getHandles(w, h, adj) {
                return [{ x: clamp(adj[0], -1.5, 2.5) * w, y: clamp(adj[1], -1.5, 2.5) * h, cursor: 'move', label: 'Leader Tip' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                return [clamp(lx / Math.max(1, w), -1.5, 2.5), clamp(ly / Math.max(1, h), -1.5, 2.5)];
            }
        },
        {
            id: 'callout-line-2',
            name: 'Line Callout 2 (Accent Bar)',
            category: 'Callouts',
            defaults: [-0.22, 1.25],
            defaultSize: { w: 150, h: 90 },
            build(w, h, adj) {
                const tx = clamp(adj[0], -1.5, 2.5) * w;
                const ty = clamp(adj[1], -1.5, 2.5) * h;
                const onRight = tx > w / 2;
                const barX = onRight ? w : 0;
                const ay = h * 0.3;
                const kneeX = barX + (tx - barX) * 0.42;
                return {
                    path: rectD(0, 0, w, h),
                    extraPaths: [
                        { d: `M ${pt(barX, 0)} V ${n(h)} M ${pt(barX, ay)} L ${pt(kneeX, ay)} L ${pt(tx, ty)}`, fill: 'none', linecap: 'round', linejoin: 'round' }
                    ],
                    textRect: { x: 10, y: 8, w: w - 20, h: h - 16 }
                };
            },
            getHandles(w, h, adj) {
                return [{ x: clamp(adj[0], -1.5, 2.5) * w, y: clamp(adj[1], -1.5, 2.5) * h, cursor: 'move', label: 'Leader Tip' }];
            },
            applyHandle(idx, lx, ly, w, h) {
                return [clamp(lx / Math.max(1, w), -1.5, 2.5), clamp(ly / Math.max(1, h), -1.5, 2.5)];
            }
        }
    ];

    const SHAPE_MAP = new Map();
    SHAPE_LIST.forEach(s => SHAPE_MAP.set(s.id, s));

    function getShape(id) {
        return SHAPE_MAP.get(id) || null;
    }

    function getAllShapes() {
        return SHAPE_LIST.slice();
    }

    function getShapesByCategory(cat) {
        return SHAPE_LIST.filter(s => s.category === cat);
    }

    function resolveSchemeColor(slotIdx, fallback) {
        try {
            if (typeof colorSchemes !== 'undefined' && typeof state !== 'undefined' && state.currentScheme && colorSchemes[state.currentScheme]) {
                const c = colorSchemes[state.currentScheme][slotIdx];
                if (c) return c;
            }
            if (typeof getComputedStyle === 'function' && document.documentElement) {
                const cs = getComputedStyle(document.documentElement);
                const val = cs.getPropertyValue(slotIdx === 0 ? '--ui-theme-dark' : '--ui-theme-color').trim();
                if (val) return val;
            }
        } catch (_) {}
        return fallback;
    }

    function parseAdjusts(raw, defaults) {
        const base = Array.isArray(defaults) ? defaults.slice() : [];
        if (!raw) return base;
        try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                return base.map((def, i) => (typeof parsed[i] === 'number' && Number.isFinite(parsed[i])) ? parsed[i] : def);
            }
        } catch (_) {}
        return base;
    }

    function getAdjusts(el) {
        if (!el || !el.getAttribute) return [];
        const shape = getShape(el.getAttribute('data-shape-id'));
        if (!shape) return [];
        return parseAdjusts(el.getAttribute('data-shape-adjusts'), shape.defaults);
    }

    function setAdjusts(el, adjusts) {
        if (!el || !el.setAttribute) return;
        const rounded = (Array.isArray(adjusts) ? adjusts : []).map(v => Number.isFinite(v) ? Number(v.toFixed(4)) : 0);
        el.setAttribute('data-shape-adjusts', JSON.stringify(rounded));
    }

    function buildInnerPathsMarkup(spec, w, h, adjusts, isOpenLine, ctx) {
        const res = spec.build(w, h, adjusts, ctx);
        if (!res || !res.path) return '';
        let out = `<path d="${res.path}"`;
        if (res.fillRule) out += ` fill-rule="${res.fillRule}"`;
        if (isOpenLine) out += ` fill="none" stroke-linecap="round" stroke-linejoin="round"`;
        out += ` />`;

        if (Array.isArray(res.extraPaths)) {
            for (let i = 0; i < res.extraPaths.length; i++) {
                const ep = res.extraPaths[i];
                if (!ep || !ep.d) continue;
                out += `<path d="${ep.d}"`;
                if (ep.fill !== undefined) out += ` fill="${ep.fill}"`;
                if (ep.stroke !== undefined) out += ` stroke="${ep.stroke}"`;
                if (ep.strokeWidth !== undefined) out += ` stroke-width="${ep.strokeWidth}"`;
                if (ep.fillRule) out += ` fill-rule="${ep.fillRule}"`;
                if (ep.linecap) out += ` stroke-linecap="${ep.linecap}"`;
                if (ep.linejoin) out += ` stroke-linejoin="${ep.linejoin}"`;
                if (ep.overlay) out += ` data-shape-overlay="${ep.overlay}"`;
                out += ` />`;
            }
        }
        return out;
    }

    function buildSvgMarkup(spec, w, h, adjusts, styleOpts) {
        const opts = styleOpts || {};
        const fill = opts.fill !== undefined ? opts.fill : (spec.isOpenLine ? 'none' : '#3498DB');
        const stroke = opts.stroke !== undefined ? opts.stroke : '#2C3E50';
        const strokeWidth = opts.strokeWidth !== undefined ? opts.strokeWidth : (spec.isOpenLine ? '3' : '2');
        const extraAttrs = [];
        if (opts.dasharray) extraAttrs.push(`stroke-dasharray="${opts.dasharray}"`);
        if (opts.linecap) extraAttrs.push(`stroke-linecap="${opts.linecap}"`);
        extraAttrs.push(`stroke-linejoin="${opts.linejoin || 'round'}"`);
        extraAttrs.push(`stroke-miterlimit="4"`);
        const defsHtml = opts.defsHtml || '';
        const ctx = spec.isConnector ? {
            p1: opts.p1,
            p2: opts.p2,
            startArrow: opts.startArrow,
            endArrow: opts.endArrow,
            connStartSide: opts.connStartSide,
            connEndSide: opts.connEndSide,
            strokeWidth: parseFloat(strokeWidth) || 3,
            strokeColor: stroke
        } : undefined;
        const innerPaths = buildInnerPathsMarkup(spec, w, h, adjusts, !!spec.isOpenLine, ctx);
        return `<svg xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none" viewBox="0 0 ${n(w)} ${n(h)}" style="width:100%; height:100%; overflow:visible; position:absolute; top:0; left:0;">${defsHtml}<g class="shape-path" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" ${extraAttrs.join(' ')}>${innerPaths}</g></svg>`;
    }

    function buildPreviewSvg(shape, size) {
        const s = size || 100;
        const ar = shape.defaultSize ? (shape.defaultSize.w / Math.max(1, shape.defaultSize.h)) : 1;
        let pw = 84;
        let ph = 84;
        if (ar > 1.05) ph = Math.max(24, Math.round(pw / ar));
        else if (ar < 0.95) pw = Math.max(24, Math.round(ph * ar));
        const ox = (s - pw) / 2;
        const oy = (s - ph) / 2;
        const swNum = shape.isOpenLine ? 3.5 : 2.2;
        const ctx = shape.isConnector ? {
            p1: shape.defaultEndpoints ? shape.defaultEndpoints[0] : [0, 0.5],
            p2: shape.defaultEndpoints ? shape.defaultEndpoints[1] : [1, 0.5],
            startArrow: shape.defaultArrows ? shape.defaultArrows[0] : 'none',
            endArrow: shape.defaultArrows ? shape.defaultArrows[1] : 'none',
            strokeWidth: swNum,
            strokeColor: 'var(--ui-theme-dark)'
        } : undefined;
        const res = shape.build(pw, ph, shape.defaults || [], ctx);
        const gFill = shape.isOpenLine ? 'none' : 'var(--ui-theme-color)';
        let inner = `<g transform="translate(${n(ox)},${n(oy)})">`;
        inner += `<path d="${res.path}"${res.fillRule ? ` fill-rule="${res.fillRule}"` : ''}${shape.isOpenLine ? ' fill="none" stroke-linecap="round" stroke-linejoin="round"' : ''} />`;
        if (Array.isArray(res.extraPaths)) {
            res.extraPaths.forEach(ep => {
                if (!ep || !ep.d || ep.overlay === 'shade') return;
                inner += `<path d="${ep.d}"${ep.fill !== undefined ? ` fill="${ep.fill}"` : ''}${ep.stroke !== undefined ? ` stroke="${ep.stroke}"` : ''}${ep.strokeWidth !== undefined ? ` stroke-width="${ep.strokeWidth}"` : ''} />`;
            });
        }
        inner += `</g>`;
        return `<svg class="shape-preview-vector" viewBox="0 0 ${s} ${s}" style="width:100%; height:100%; overflow:visible;"><g class="shape-path" fill="${gFill}" stroke="var(--ui-theme-dark)" stroke-width="${swNum}">${inner}</g></svg>`;
    }

    function getRecentIds() {
        try {
            const raw = localStorage.getItem(RECENT_STORAGE_KEY);
            if (!raw) return [];
            const arr = JSON.parse(raw);
            if (Array.isArray(arr)) {
                return arr.filter(id => SHAPE_MAP.has(id)).slice(0, MAX_RECENT_SHAPES);
            }
        } catch (_) {}
        return [];
    }

    function recordRecentId(id) {
        if (!SHAPE_MAP.has(id)) return;
        const list = getRecentIds().filter(x => x !== id);
        list.unshift(id);
        try {
            localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(list.slice(0, MAX_RECENT_SHAPES)));
        } catch (_) {}
    }

    function getElementConnectorCtx(el, spec, strokeColor, strokeWidth) {
        if (!spec || !spec.isConnector || !el || !el.getAttribute) return undefined;
        const defP1 = (spec.defaultEndpoints && spec.defaultEndpoints[0]) || [0, 0.5];
        const defP2 = (spec.defaultEndpoints && spec.defaultEndpoints[1]) || [1, 0.5];
        const defArr = spec.defaultArrows || ['none', 'none'];
        const p1 = parseEndpointAttr(el.getAttribute('data-shape-p1'), defP1[0], defP1[1]);
        const p2 = parseEndpointAttr(el.getAttribute('data-shape-p2'), defP2[0], defP2[1]);
        const startArrow = el.getAttribute('data-shape-start-arrow') || defArr[0];
        const endArrow = el.getAttribute('data-shape-end-arrow') || defArr[1];
        const cStart = parseConnRefAttr(el.getAttribute('data-shape-conn-start'));
        const cEnd = parseConnRefAttr(el.getAttribute('data-shape-conn-end'));
        return {
            p1,
            p2,
            startArrow,
            endArrow,
            connStartSide: cStart ? cStart.side : null,
            connEndSide: cEnd ? cEnd.side : null,
            strokeWidth: Math.max(1, parseFloat(strokeWidth) || 3),
            strokeColor: strokeColor || '#2C3E50'
        };
    }

    function refresh(el, overrideW, overrideH) {
        if (!el || !el.getAttribute) return false;
        const shapeId = el.getAttribute('data-shape-id');
        if (!shapeId) return false;
        const spec = getShape(shapeId);
        if (!spec) return false;

        if (spec.isConnector) {
            if (el.getAttribute('data-shape-connector') !== '1') {
                el.setAttribute('data-shape-connector', '1');
            }
            if (!el.hasAttribute('data-shape-p1')) {
                const dp1 = (spec.defaultEndpoints && spec.defaultEndpoints[0]) || [0, 0.5];
                el.setAttribute('data-shape-p1', `${dp1[0]},${dp1[1]}`);
            }
            if (!el.hasAttribute('data-shape-p2')) {
                const dp2 = (spec.defaultEndpoints && spec.defaultEndpoints[1]) || [1, 0.5];
                el.setAttribute('data-shape-p2', `${dp2[0]},${dp2[1]}`);
            }
            if (!el.hasAttribute('data-shape-start-arrow')) {
                el.setAttribute('data-shape-start-arrow', (spec.defaultArrows && spec.defaultArrows[0]) || 'none');
            }
            if (!el.hasAttribute('data-shape-end-arrow')) {
                el.setAttribute('data-shape-end-arrow', (spec.defaultArrows && spec.defaultArrows[1]) || 'none');
            }
        }

        const w = Math.max(4, (overrideW !== undefined && overrideW !== null) ? parseFloat(overrideW) : (parseFloat(el.style.width) || el.offsetWidth || spec.defaultSize.w));
        const h = Math.max(4, (overrideH !== undefined && overrideH !== null) ? parseFloat(overrideH) : (parseFloat(el.style.height) || el.offsetHeight || spec.defaultSize.h));
        const adjusts = parseAdjusts(el.getAttribute('data-shape-adjusts'), spec.defaults);

        const content = el.querySelector('.element-content') || el;
        let svg = content.querySelector('svg');
        if (!svg) {
            const fill = spec.isOpenLine ? 'none' : resolveSchemeColor(3, '#3498DB');
            const stroke = resolveSchemeColor(0, '#2C3E50');
            const cCtx = getElementConnectorCtx(el, spec, stroke, spec.isOpenLine ? '3' : '2');
            content.insertAdjacentHTML('afterbegin', buildSvgMarkup(spec, w, h, adjusts, Object.assign({ fill, stroke }, cCtx || {})));
            return true;
        }

        const shapeGroup = svg.querySelector('.shape-path') || svg.querySelector('g');
        const fill = shapeGroup ? (shapeGroup.getAttribute('fill') || (spec.isOpenLine ? 'none' : resolveSchemeColor(3, '#3498DB'))) : (spec.isOpenLine ? 'none' : '#3498DB');
        const stroke = shapeGroup ? (shapeGroup.getAttribute('stroke') || resolveSchemeColor(0, '#2C3E50')) : '#2C3E50';
        const strokeWidth = shapeGroup ? (shapeGroup.getAttribute('stroke-width') || (spec.isOpenLine ? '3' : '2')) : (spec.isOpenLine ? '3' : '2');
        const dasharray = shapeGroup ? shapeGroup.getAttribute('stroke-dasharray') : null;
        const linecap = shapeGroup ? shapeGroup.getAttribute('stroke-linecap') : null;
        const linejoin = shapeGroup ? shapeGroup.getAttribute('stroke-linejoin') : null;

        svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        svg.setAttribute('preserveAspectRatio', 'none');
        svg.setAttribute('viewBox', `0 0 ${n(w)} ${n(h)}`);
        svg.removeAttribute('vector-effect');
        svg.querySelectorAll('[vector-effect]').forEach(node => node.removeAttribute('vector-effect'));

        const connCtx = getElementConnectorCtx(el, spec, stroke, strokeWidth);
        const innerMarkup = buildInnerPathsMarkup(spec, w, h, adjusts, !!spec.isOpenLine, connCtx);
        if (shapeGroup) {
            shapeGroup.removeAttribute('vector-effect');
            shapeGroup.setAttribute('fill', spec.isOpenLine ? 'none' : fill);
            shapeGroup.setAttribute('stroke', stroke);
            shapeGroup.setAttribute('stroke-width', strokeWidth);
            if (dasharray) shapeGroup.setAttribute('stroke-dasharray', dasharray);
            else shapeGroup.removeAttribute('stroke-dasharray');
            if (linecap) shapeGroup.setAttribute('stroke-linecap', linecap);
            shapeGroup.setAttribute('stroke-linejoin', linejoin || 'round');
            if (!shapeGroup.hasAttribute('stroke-miterlimit')) {
                shapeGroup.setAttribute('stroke-miterlimit', '4');
            }
            shapeGroup.innerHTML = innerMarkup;
        } else {
            const defs = svg.querySelector('defs');
            const defsHtml = defs ? defs.outerHTML : '';
            svg.innerHTML = `${defsHtml}<g class="shape-path" fill="${spec.isOpenLine ? 'none' : fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-miterlimit="4">${innerMarkup}</g>`;
        }

        syncShapeTextBounds(el, w, h);
        return true;
    }

    function getTextRect(el, overrideW, overrideH) {
        if (!el || !el.getAttribute) return null;
        const shapeId = el.getAttribute('data-shape-id');
        if (!shapeId) return null;
        const spec = getShape(shapeId);
        if (!spec || spec.isOpenLine) return null;
        const w = Math.max(8, (overrideW !== undefined && overrideW !== null) ? parseFloat(overrideW) : (parseFloat(el.style.width) || el.offsetWidth || spec.defaultSize.w));
        const h = Math.max(8, (overrideH !== undefined && overrideH !== null) ? parseFloat(overrideH) : (parseFloat(el.style.height) || el.offsetHeight || spec.defaultSize.h));
        const adjusts = parseAdjusts(el.getAttribute('data-shape-adjusts'), spec.defaults);
        const built = spec.build(w, h, adjusts);
        const raw = (built && built.textRect) ? built.textRect : { x: w * 0.12, y: h * 0.12, w: w * 0.76, h: h * 0.76 };
        const rx = clamp(Number.isFinite(raw.x) ? raw.x : 0, 0, Math.max(0, w - 4));
        const ry = clamp(Number.isFinite(raw.y) ? raw.y : 0, 0, Math.max(0, h - 4));
        const rw = clamp(Number.isFinite(raw.w) ? raw.w : w - rx, 4, Math.max(4, w - rx));
        const rh = clamp(Number.isFinite(raw.h) ? raw.h : h - ry, 4, Math.max(4, h - ry));
        return { x: rx, y: ry, w: rw, h: rh };
    }

    function syncShapeTextBounds(el, overrideW, overrideH) {
        if (!el || !el.querySelector) return false;
        const shapeText = el.querySelector('.element-content > .shape-text') || el.querySelector('.shape-text');
        if (!shapeText) return false;
        const tr = getTextRect(el, overrideW, overrideH);
        if (!tr) return false;
        shapeText.style.position = 'absolute';
        shapeText.style.inset = 'auto';
        shapeText.style.left = n(tr.x) + 'px';
        shapeText.style.top = n(tr.y) + 'px';
        shapeText.style.width = n(tr.w) + 'px';
        shapeText.style.height = n(tr.h) + 'px';
        shapeText.style.boxSizing = 'border-box';
        shapeText.style.display = 'flex';
        shapeText.style.alignItems = 'center';
        shapeText.style.justifyContent = 'center';
        shapeText.style.flexDirection = 'column';
        shapeText.style.overflow = 'hidden';
        shapeText.style.wordBreak = 'break-word';
        shapeText.style.overflowWrap = 'anywhere';
        if (!shapeText.style.padding) {
            shapeText.style.padding = '4px 6px';
        }
        return true;
    }

    // -------------------------------------------------------------------------
    // Parametric Adjust Slider Specs & Unified Shape Styling Helpers
    // -------------------------------------------------------------------------
    const ADJUST_SPEC_DEFS = {
        'line-elbow': [{ adjustIndex: 0, handleIndex: 0, label: 'Bend Position', shortLabel: 'Bend', min: 0.05, max: 0.95, unit: '%' }],
        'line-curved': [{ adjustIndex: 0, handleIndex: 0, label: 'Curve Offset', shortLabel: 'Curve', min: 0.15, max: 0.85, unit: '%' }],
        'line-arc': [
            { adjustIndex: 0, handleIndex: 0, label: 'Start Angle', shortLabel: 'Start', min: -180, max: 180, unit: 'deg' },
            { adjustIndex: 1, handleIndex: 1, label: 'End Angle', shortLabel: 'End', min: -180, max: 180, unit: 'deg' }
        ],
        'rounded-rect': [{ adjustIndex: 0, handleIndex: 0, label: 'Corner Radius', shortLabel: 'Corner', min: 0, max: 1, unit: '%' }],
        'snip-single-rect': [{ adjustIndex: 0, handleIndex: 0, label: 'Snip Size', shortLabel: 'Snip', min: 0, max: 0.5, unit: '%' }],
        'snip-same-side-rect': [{ adjustIndex: 0, handleIndex: 0, label: 'Snip Size', shortLabel: 'Snip', min: 0, max: 0.5, unit: '%' }],
        'snip-diagonal-rect': [
            { adjustIndex: 0, handleIndex: 0, label: 'Top-Left Snip', shortLabel: 'Top-Left', min: 0, max: 0.5, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Bottom-Right Snip', shortLabel: 'Bot-Right', min: 0, max: 0.5, unit: '%' }
        ],
        'snip-round-rect': [
            { adjustIndex: 0, handleIndex: 0, label: 'Round Corner', shortLabel: 'Round', min: 0, max: 0.5, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Snip Corner', shortLabel: 'Snip', min: 0, max: 0.5, unit: '%' }
        ],
        'triangle-iso': [{ adjustIndex: 0, handleIndex: 0, label: 'Apex Position', shortLabel: 'Apex', min: 0, max: 1, unit: '%' }],
        'parallelogram': [{ adjustIndex: 0, handleIndex: 0, label: 'Slant Angle', shortLabel: 'Slant', min: 0, max: 0.5, unit: '%' }],
        'trapezoid': [{ adjustIndex: 0, handleIndex: 0, label: 'Top Width', shortLabel: 'Top', min: 0, max: 0.48, unit: '%' }],
        'hexagon': [{ adjustIndex: 0, handleIndex: 0, label: 'Side Angle', shortLabel: 'Angle', min: 0, max: 0.48, unit: '%' }],
        'octagon': [{ adjustIndex: 0, handleIndex: 0, label: 'Corner Bevel', shortLabel: 'Bevel', min: 0, max: 0.48, unit: '%' }],
        'cross': [{ adjustIndex: 0, handleIndex: 0, label: 'Arm Thickness', shortLabel: 'Arm', min: 0.05, max: 0.48, unit: '%' }],
        'frame': [{ adjustIndex: 0, handleIndex: 0, label: 'Frame Thickness', shortLabel: 'Frame', min: 0.04, max: 0.46, unit: '%' }],
        'donut': [{ adjustIndex: 0, handleIndex: 0, label: 'Ring Thickness', shortLabel: 'Ring', min: 0.05, max: 0.46, unit: '%' }],
        'block-arc': [
            { adjustIndex: 0, handleIndex: 0, label: 'Start Angle', shortLabel: 'Start', min: -180, max: 180, unit: 'deg' },
            { adjustIndex: 1, handleIndex: 1, label: 'End Angle', shortLabel: 'End', min: -180, max: 180, unit: 'deg' },
            { adjustIndex: 2, handleIndex: 2, label: 'Arc Thickness', shortLabel: 'Thickness', min: 0.1, max: 0.9, unit: '%' }
        ],
        'pie': [
            { adjustIndex: 0, handleIndex: 0, label: 'Start Angle', shortLabel: 'Start', min: -180, max: 180, unit: 'deg' },
            { adjustIndex: 1, handleIndex: 1, label: 'End Angle', shortLabel: 'End', min: -180, max: 180, unit: 'deg' }
        ],
        'chord': [
            { adjustIndex: 0, handleIndex: 0, label: 'Start Angle', shortLabel: 'Start', min: -180, max: 180, unit: 'deg' },
            { adjustIndex: 1, handleIndex: 1, label: 'End Angle', shortLabel: 'End', min: -180, max: 180, unit: 'deg' }
        ],
        'half-frame': [
            { adjustIndex: 0, handleIndex: 0, label: 'Top Bar Height', shortLabel: 'Top Bar', min: 0.05, max: 0.8, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Left Bar Width', shortLabel: 'Left Bar', min: 0.05, max: 0.8, unit: '%' }
        ],
        'l-shape': [
            { adjustIndex: 0, handleIndex: 0, label: 'Vertical Arm Width', shortLabel: 'Vert Arm', min: 0.05, max: 0.85, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Bottom Arm Height', shortLabel: 'Bot Arm', min: 0.05, max: 0.85, unit: '%' }
        ],
        'diagonal-stripe': [{ adjustIndex: 0, handleIndex: 0, label: 'Stripe Offset', shortLabel: 'Stripe', min: 0.08, max: 0.9, unit: '%' }],
        'folded-corner': [{ adjustIndex: 0, handleIndex: 0, label: 'Fold Size', shortLabel: 'Fold', min: 0.05, max: 0.45, unit: '%' }],
        'bevel': [{ adjustIndex: 0, handleIndex: 0, label: 'Bevel Width', shortLabel: 'Bevel', min: 0.04, max: 0.42, unit: '%' }],
        'plaque': [{ adjustIndex: 0, handleIndex: 0, label: 'Notch Radius', shortLabel: 'Notch', min: 0.04, max: 0.45, unit: '%' }],
        'can': [{ adjustIndex: 0, handleIndex: 0, label: 'Cylinder Cap Depth', shortLabel: 'Cap', min: 0.06, max: 0.38, unit: '%' }],
        'cube': [{ adjustIndex: 0, handleIndex: 0, label: '3D Depth', shortLabel: 'Depth', min: 0.05, max: 0.45, unit: '%' }],
        'moon': [{ adjustIndex: 0, handleIndex: 0, label: 'Crescent Width', shortLabel: 'Crescent', min: 0.08, max: 0.92, unit: '%' }],
        'sun': [{ adjustIndex: 0, handleIndex: 0, label: 'Ray Depth', shortLabel: 'Rays', min: 0.08, max: 0.42, unit: '%' }],
        'teardrop': [{ adjustIndex: 0, handleIndex: 0, label: 'Point Projection', shortLabel: 'Point', min: 0.15, max: 1.35, unit: '%' }],
        'smiley': [{ adjustIndex: 0, handleIndex: 0, label: 'Smile Expression', shortLabel: 'Smile', min: -1, max: 1, unit: '%' }],
        'no-symbol': [{ adjustIndex: 0, handleIndex: 0, label: 'Ring Thickness', shortLabel: 'Ring', min: 0.06, max: 0.28, unit: '%' }],
        'left-bracket': [{ adjustIndex: 0, handleIndex: 0, label: 'Cap Curve', shortLabel: 'Curve', min: 0.02, max: 0.4, unit: '%' }],
        'right-bracket': [{ adjustIndex: 0, handleIndex: 0, label: 'Cap Curve', shortLabel: 'Curve', min: 0.02, max: 0.4, unit: '%' }],
        'left-brace': [{ adjustIndex: 0, handleIndex: 0, label: 'Brace Curl', shortLabel: 'Curl', min: 0.03, max: 0.35, unit: '%' }],
        'right-brace': [{ adjustIndex: 0, handleIndex: 0, label: 'Brace Curl', shortLabel: 'Curl', min: 0.03, max: 0.35, unit: '%' }],
        'right-arrow': [
            { adjustIndex: 0, handleIndex: 0, label: 'Shaft Thickness', shortLabel: 'Shaft', min: 0.04, max: 0.46, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Head Length', shortLabel: 'Head', min: 0.08, max: 0.92, unit: '%' }
        ],
        'left-arrow': [
            { adjustIndex: 0, handleIndex: 0, label: 'Shaft Thickness', shortLabel: 'Shaft', min: 0.04, max: 0.46, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Head Length', shortLabel: 'Head', min: 0.08, max: 0.92, unit: '%' }
        ],
        'up-arrow': [
            { adjustIndex: 0, handleIndex: 0, label: 'Shaft Thickness', shortLabel: 'Shaft', min: 0.04, max: 0.46, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Head Length', shortLabel: 'Head', min: 0.08, max: 0.92, unit: '%' }
        ],
        'down-arrow': [
            { adjustIndex: 0, handleIndex: 0, label: 'Shaft Thickness', shortLabel: 'Shaft', min: 0.04, max: 0.46, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Head Length', shortLabel: 'Head', min: 0.08, max: 0.92, unit: '%' }
        ],
        'left-right-arrow': [
            { adjustIndex: 0, handleIndex: 0, label: 'Shaft Thickness', shortLabel: 'Shaft', min: 0.04, max: 0.46, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Head Length', shortLabel: 'Head', min: 0.06, max: 0.45, unit: '%' }
        ],
        'up-down-arrow': [
            { adjustIndex: 0, handleIndex: 0, label: 'Shaft Thickness', shortLabel: 'Shaft', min: 0.04, max: 0.46, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Head Length', shortLabel: 'Head', min: 0.06, max: 0.45, unit: '%' }
        ],
        'quad-arrow': [
            { adjustIndex: 0, handleIndex: 0, label: 'Shaft Thickness', shortLabel: 'Shaft', min: 0.05, max: 0.24, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Head Width', shortLabel: 'Head W', min: 0.08, max: 0.42, unit: '%' },
            { adjustIndex: 2, handleIndex: 2, label: 'Head Length', shortLabel: 'Head L', min: 0.08, max: 0.42, unit: '%' }
        ],
        'left-right-up-arrow': [
            { adjustIndex: 0, handleIndex: 0, label: 'Shaft Width', shortLabel: 'Shaft', min: 0.05, max: 0.24, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Head Width', shortLabel: 'Head W', min: 0.08, max: 0.42, unit: '%' },
            { adjustIndex: 2, handleIndex: 2, label: 'Head Length', shortLabel: 'Head L', min: 0.08, max: 0.42, unit: '%' }
        ],
        'bent-arrow': [
            { adjustIndex: 0, handleIndex: 0, label: 'Shaft Thickness', shortLabel: 'Shaft', min: 0.08, max: 0.42, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Head Length', shortLabel: 'Head', min: 0.12, max: 0.5, unit: '%' }
        ],
        'uturn-arrow': [
            { adjustIndex: 0, handleIndex: 0, label: 'Shaft Thickness', shortLabel: 'Shaft', min: 0.08, max: 0.36, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Head Length', shortLabel: 'Head', min: 0.12, max: 0.45, unit: '%' }
        ],
        'striped-right-arrow': [
            { adjustIndex: 0, handleIndex: 0, label: 'Shaft Thickness', shortLabel: 'Shaft', min: 0.04, max: 0.46, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Head Length', shortLabel: 'Head', min: 0.1, max: 0.78, unit: '%' }
        ],
        'notched-right-arrow': [
            { adjustIndex: 0, handleIndex: 0, label: 'Shaft Thickness', shortLabel: 'Shaft', min: 0.04, max: 0.46, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Head Length', shortLabel: 'Head', min: 0.1, max: 0.78, unit: '%' }
        ],
        'home-plate': [{ adjustIndex: 0, handleIndex: 0, label: 'Tip Depth', shortLabel: 'Tip', min: 0.05, max: 0.9, unit: '%' }],
        'chevron': [{ adjustIndex: 0, handleIndex: 0, label: 'Chevron Depth', shortLabel: 'Depth', min: 0.05, max: 0.82, unit: '%' }],
        'right-arrow-callout': [
            { adjustIndex: 0, handleIndex: 0, label: 'Callout Box Width', shortLabel: 'Box', min: 0.25, max: 0.85, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Arrow Shaft Thickness', shortLabel: 'Shaft', min: 0.06, max: 0.4, unit: '%' }
        ],
        'curved-right-arrow': [
            { adjustIndex: 0, handleIndex: 0, label: 'Ribbon Thickness', shortLabel: 'Ribbon', min: 0.10, max: 0.34, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Head Size', shortLabel: 'Head', min: 0.16, max: 0.44, unit: '%' }
        ],
        'ribbon-up': [
            { adjustIndex: 0, handleIndex: 0, label: 'Banner Wing Width', shortLabel: 'Wing', min: 0.08, max: 0.35, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Ribbon Lift', shortLabel: 'Lift', min: 0.04, max: 0.38, unit: '%' }
        ],
        'ribbon-down': [
            { adjustIndex: 0, handleIndex: 0, label: 'Banner Wing Width', shortLabel: 'Wing', min: 0.08, max: 0.35, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Ribbon Drop', shortLabel: 'Drop', min: 0.04, max: 0.38, unit: '%' }
        ],
        'ribbon-curved-up': [
            { adjustIndex: 0, handleIndex: 0, label: 'Wing Width', shortLabel: 'Wing', min: 0.08, max: 0.34, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Curve Height', shortLabel: 'Curve', min: 0.04, max: 0.34, unit: '%' }
        ],
        'ribbon-curved-down': [
            { adjustIndex: 0, handleIndex: 0, label: 'Wing Width', shortLabel: 'Wing', min: 0.08, max: 0.34, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Curve Depth', shortLabel: 'Curve', min: 0.04, max: 0.34, unit: '%' }
        ],
        'scroll-vertical': [{ adjustIndex: 0, handleIndex: 0, label: 'Scroll Curl Size', shortLabel: 'Curl', min: 0.06, max: 0.24, unit: '%' }],
        'scroll-horizontal': [{ adjustIndex: 0, handleIndex: 0, label: 'Scroll Curl Size', shortLabel: 'Curl', min: 0.06, max: 0.24, unit: '%' }],
        'wave': [
            { adjustIndex: 0, handleIndex: 0, label: 'Wave Height', shortLabel: 'Height', min: 0, max: 0.24, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Horizontal Slant', shortLabel: 'Slant', min: -0.25, max: 0.25, unit: '%' }
        ],
        'double-wave': [
            { adjustIndex: 0, handleIndex: 0, label: 'Wave Height', shortLabel: 'Height', min: 0, max: 0.22, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Horizontal Slant', shortLabel: 'Slant', min: -0.25, max: 0.25, unit: '%' }
        ],
        'callout-rect': [
            { adjustIndex: 0, handleIndex: 0, label: 'Tail X', shortLabel: 'Tail X', min: -1.5, max: 2.5, unit: '%' },
            { adjustIndex: 1, handleIndex: 0, label: 'Tail Y', shortLabel: 'Tail Y', min: -1.5, max: 2.5, unit: '%' }
        ],
        'callout-rounded': [
            { adjustIndex: 0, handleIndex: 0, label: 'Corner Radius', shortLabel: 'Corner', min: 0, max: 1, unit: '%' },
            { adjustIndex: 1, handleIndex: 1, label: 'Tail X', shortLabel: 'Tail X', min: -1.5, max: 2.5, unit: '%' },
            { adjustIndex: 2, handleIndex: 1, label: 'Tail Y', shortLabel: 'Tail Y', min: -1.5, max: 2.5, unit: '%' }
        ],
        'callout-oval': [
            { adjustIndex: 0, handleIndex: 0, label: 'Tail X', shortLabel: 'Tail X', min: -1.5, max: 2.5, unit: '%' },
            { adjustIndex: 1, handleIndex: 0, label: 'Tail Y', shortLabel: 'Tail Y', min: -1.5, max: 2.5, unit: '%' }
        ],
        'callout-cloud': [
            { adjustIndex: 0, handleIndex: 0, label: 'Tail X', shortLabel: 'Tail X', min: -1.5, max: 2.5, unit: '%' },
            { adjustIndex: 1, handleIndex: 0, label: 'Tail Y', shortLabel: 'Tail Y', min: -1.5, max: 2.5, unit: '%' }
        ],
        'callout-line-1': [
            { adjustIndex: 0, handleIndex: 0, label: 'Tail X', shortLabel: 'Tail X', min: -1.5, max: 2.5, unit: '%' },
            { adjustIndex: 1, handleIndex: 0, label: 'Tail Y', shortLabel: 'Tail Y', min: -1.5, max: 2.5, unit: '%' }
        ],
        'callout-line-2': [
            { adjustIndex: 0, handleIndex: 0, label: 'Tail X', shortLabel: 'Tail X', min: -1.5, max: 2.5, unit: '%' },
            { adjustIndex: 1, handleIndex: 0, label: 'Tail Y', shortLabel: 'Tail Y', min: -1.5, max: 2.5, unit: '%' }
        ]
    };

    function getAdjustSpecs(el) {
        if (!el || !el.getAttribute) return [];
        const shapeId = el.getAttribute('data-shape-id');
        if (!shapeId) return [];
        const shape = getShape(shapeId);
        if (!shape || !Array.isArray(shape.defaults) || shape.defaults.length === 0) return [];

        const curAdj = parseAdjusts(el.getAttribute('data-shape-adjusts'), shape.defaults);
        let defs = ADJUST_SPEC_DEFS[shapeId];
        if (!defs && shapeId.startsWith('star-')) {
            defs = [{ adjustIndex: 0, handleIndex: 0, label: 'Point Depth', shortLabel: 'Depth', min: 0.08, max: 0.92, unit: '%' }];
        }
        if (!defs) {
            const handles = getHandlesForElement(el);
            if (!handles.length) return [];
            defs = handles.map((h, i) => ({
                adjustIndex: Math.min(i, shape.defaults.length - 1),
                handleIndex: i,
                label: h.label || 'Adjust',
                shortLabel: (h.label || 'Adjust').split(' ')[0],
                min: 0,
                max: 1,
                unit: '%'
            }));
        }

        return defs.map((d, idx) => {
            const aIdx = d.adjustIndex;
            const defVal = shape.defaults[aIdx] !== undefined ? shape.defaults[aIdx] : d.min;
            const rawVal = curAdj[aIdx] !== undefined ? curAdj[aIdx] : defVal;
            return {
                index: idx,
                handleIndex: d.handleIndex,
                adjustIndex: aIdx,
                label: d.label,
                shortLabel: d.shortLabel || d.label,
                min: d.min,
                max: d.max,
                value: clamp(rawVal, d.min, d.max),
                defaultValue: clamp(defVal, d.min, d.max),
                unit: d.unit || '%'
            };
        });
    }

    function setAdjustValue(el, specIndex, rawVal) {
        if (!el || !el.getAttribute) return false;
        const specs = getAdjustSpecs(el);
        const sIdx = parseInt(specIndex, 10);
        if (Number.isNaN(sIdx) || sIdx < 0 || sIdx >= specs.length) return false;
        const item = specs[sIdx];
        const shapeId = el.getAttribute('data-shape-id');
        const shape = getShape(shapeId);
        if (!shape) return false;

        const curAdj = parseAdjusts(el.getAttribute('data-shape-adjusts'), shape.defaults);
        let nextVal = clamp(parseFloat(rawVal), item.min, item.max);
        if (!Number.isFinite(nextVal)) nextVal = item.defaultValue;

        if (shapeId === 'quad-arrow' || shapeId === 'left-right-up-arrow') {
            if (item.adjustIndex === 0) {
                curAdj[0] = nextVal;
                if (curAdj[1] < nextVal + 0.02) {
                    curAdj[1] = clamp(nextVal + 0.02, 0.08, 0.42);
                }
            } else if (item.adjustIndex === 1) {
                curAdj[1] = clamp(nextVal, curAdj[0] + 0.02, 0.42);
            } else {
                curAdj[item.adjustIndex] = nextVal;
            }
        } else {
            curAdj[item.adjustIndex] = nextVal;
        }

        setAdjusts(el, curAdj);
        refresh(el);
        if (typeof window.updateShapeAdjustOverlay === 'function') {
            window.updateShapeAdjustOverlay(null, el);
        }
        return true;
    }

    function resetAdjustSpec(el, specIndex) {
        const specs = getAdjustSpecs(el);
        const sIdx = parseInt(specIndex, 10);
        if (Number.isNaN(sIdx) || sIdx < 0 || sIdx >= specs.length) return false;
        return setAdjustValue(el, sIdx, specs[sIdx].defaultValue);
    }

    function colorStringToHex(col, fallbackHex) {
        const fb = fallbackHex || '#3498db';
        if (!col) return fb;
        const raw = String(col).trim();
        if (!raw || raw === 'none' || raw === 'transparent' || raw.startsWith('url(')) return fb;
        if (/^#[0-9a-f]{6}$/i.test(raw)) return raw.toLowerCase();
        if (/^#[0-9a-f]{3}$/i.test(raw)) {
            return ('#' + raw[1] + raw[1] + raw[2] + raw[2] + raw[3] + raw[3]).toLowerCase();
        }
        const rgbMatch = raw.match(/rgba?\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
        if (rgbMatch) {
            const toH = (v) => Math.max(0, Math.min(255, parseInt(v, 10) || 0)).toString(16).padStart(2, '0');
            return '#' + toH(rgbMatch[1]) + toH(rgbMatch[2]) + toH(rgbMatch[3]);
        }
        if (typeof document !== 'undefined' && document.createElement) {
            try {
                const probe = document.createElement('span');
                probe.style.color = raw;
                if (probe.style.color) {
                    const m = probe.style.color.match(/rgba?\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
                    if (m) {
                        const toH = (v) => Math.max(0, Math.min(255, parseInt(v, 10) || 0)).toString(16).padStart(2, '0');
                        return '#' + toH(m[1]) + toH(m[2]) + toH(m[3]);
                    }
                }
            } catch (_) {}
        }
        return fb;
    }

    function getShapeSvgTargets(el) {
        if (!el || !el.querySelector) return null;
        const content = el.querySelector('.element-content') || el;
        const svg = content.querySelector('svg');
        if (!svg) return null;
        const shapeId = el.getAttribute('data-shape-id');
        const spec = shapeId ? getShape(shapeId) : null;
        const group = svg.querySelector('g.shape-path') || svg.querySelector('.shape-path');
        const primitives = Array.from(svg.querySelectorAll('path, rect, circle, ellipse, polygon, polyline, line')).filter(node => {
            if (node.closest('defs') || node.closest('marker')) return false;
            if (node.getAttribute('data-shape-overlay') === 'shade') return false;
            return true;
        });
        const isOpenLine = !!(
            (spec && spec.isOpenLine) ||
            el.getAttribute('data-open-line') === 'true' ||
            (primitives.length > 0 && primitives.every(p => {
                const tag = p.tagName.toLowerCase();
                return tag === 'line' || tag === 'polyline';
            }))
        );
        return { svg, group, primitives, spec, isOpenLine };
    }

    function computeDashArray(mode, strokeWidth) {
        const sw = Math.max(1, parseFloat(strokeWidth) || 2);
        if (mode === 'dashed') {
            const dash = Math.round(Math.max(8, sw * 3.2));
            const gap = Math.round(Math.max(5, sw * 2));
            return `${dash} ${gap}`;
        }
        if (mode === 'dotted') {
            const dot = Math.round(Math.max(2, sw));
            const gap = Math.round(Math.max(4, sw * 2));
            return `${dot} ${gap}`;
        }
        if (mode === 'dash-dot') {
            const dash = Math.round(Math.max(8, sw * 3.2));
            const gap = Math.round(Math.max(4, sw * 1.8));
            const dot = Math.round(Math.max(2, sw));
            return `${dash} ${gap} ${dot} ${gap}`;
        }
        return '';
    }

    function detectDashMode(el, dashAttr) {
        const stored = el && el.getAttribute ? el.getAttribute('data-shape-dash') : '';
        if (stored === 'solid' || stored === 'dashed' || stored === 'dotted' || stored === 'dash-dot') return stored;
        const raw = (dashAttr || '').trim();
        if (!raw || raw === 'none') return 'solid';
        const parts = raw.split(/[\s,]+/).map(v => parseFloat(v)).filter(Number.isFinite);
        if (parts.length >= 4) {
            return 'dash-dot';
        }
        if (parts.length >= 2) {
            return (parts[0] <= parts[1] * 0.75) ? 'dotted' : 'dashed';
        }
        if (parts.length === 1) {
            return parts[0] <= 3 ? 'dotted' : 'dashed';
        }
        return 'dashed';
    }

    function getShapeStyleState(el) {
        const targets = getShapeSvgTargets(el);
        if (!targets) {
            return {
                isOpenLine: false,
                fill: '#3498db',
                fillHex: '#3498db',
                fillIsNone: false,
                fillIsGradient: false,
                stroke: '#2c3e50',
                strokeHex: '#2c3e50',
                strokeIsNone: false,
                strokeWidth: 2,
                dashMode: 'solid'
            };
        }
        const primary = targets.group || targets.primitives[0] || targets.svg;
        const rawFill = (primary.getAttribute('fill') || (targets.primitives[0] && targets.primitives[0].getAttribute('fill')) || '').trim();
        const rawStroke = (primary.getAttribute('stroke') || (targets.primitives[0] && targets.primitives[0].getAttribute('stroke')) || '').trim();
        const rawSw = primary.getAttribute('stroke-width') || (targets.primitives[0] && targets.primitives[0].getAttribute('stroke-width'));
        const rawDash = primary.getAttribute('stroke-dasharray') || (targets.primitives[0] && targets.primitives[0].getAttribute('stroke-dasharray')) || '';

        const fillIsGradient = rawFill.startsWith('url(');
        const fillIsNone = targets.isOpenLine || !rawFill || rawFill === 'none' || rawFill === 'transparent';
        const strokeIsNone = !rawStroke || rawStroke === 'none' || rawStroke === 'transparent';
        let strokeWidth = strokeIsNone ? 0 : (parseFloat(rawSw) || 0);
        if (!strokeIsNone && (rawSw === null || rawSw === '')) {
            strokeWidth = targets.isOpenLine ? 3 : 2;
        }
        if (strokeWidth <= 0) {
            strokeWidth = 0;
        }

        return {
            isOpenLine: targets.isOpenLine,
            fill: rawFill || 'none',
            fillHex: fillIsNone ? (el.dataset.prevShapeFill || '#3498db') : (fillIsGradient ? '#3498db' : colorStringToHex(rawFill, '#3498db')),
            fillIsNone,
            fillIsGradient,
            stroke: rawStroke || 'none',
            strokeHex: strokeIsNone ? (el.dataset.prevShapeStroke || '#2c3e50') : colorStringToHex(rawStroke, '#2c3e50'),
            strokeIsNone: strokeIsNone || strokeWidth === 0,
            strokeWidth: Math.round(strokeWidth),
            dashMode: detectDashMode(el, rawDash)
        };
    }

    function clearChildStrokeOverrides(group, clearDash) {
        if (!group || !group.querySelectorAll) return;
        group.querySelectorAll('g, path, rect, circle, ellipse, polygon, polyline, line').forEach(child => {
            if (child.getAttribute('data-shape-overlay') === 'shade') return;
            const cStroke = (child.getAttribute('stroke') || '').trim().toLowerCase();
            if (cStroke === 'none') return;
            if (child.hasAttribute('stroke-width')) child.removeAttribute('stroke-width');
            if (clearDash && child.hasAttribute('stroke-dasharray')) child.removeAttribute('stroke-dasharray');
            if (child.tagName.toLowerCase() === 'g' && cStroke) child.removeAttribute('stroke');
        });
    }

    function setShapeFill(el, colorOrNone) {
        const targets = getShapeSvgTargets(el);
        if (!targets || targets.isOpenLine) return false;

        const isNone = !colorOrNone || colorOrNone === 'none' || colorOrNone === 'transparent';
        const curState = getShapeStyleState(el);
        if (isNone && !curState.fillIsNone && !curState.fillIsGradient && curState.fillHex) {
            el.dataset.prevShapeFill = curState.fillHex;
        }
        const nextFill = isNone ? 'none' : String(colorOrNone);
        if (!isNone && !nextFill.startsWith('url(')) {
            el.dataset.prevShapeFill = colorStringToHex(nextFill, '#3498db');
        }

        if (targets.group) {
            targets.group.setAttribute('fill', nextFill);
            // Strip stale fill="transparent" / fill="none" from legacy nested wrapper <g> nodes (e.g. old makeHollow saves)
            targets.group.querySelectorAll('g').forEach(subG => {
                if (subG.getAttribute('data-shape-overlay') === 'shade') return;
                const gf = (subG.getAttribute('fill') || '').trim().toLowerCase();
                if (gf === 'transparent' || gf === 'none' || gf) {
                    subG.removeAttribute('fill');
                }
            });
            const bodyPrims = Array.from(targets.group.querySelectorAll('path, rect, circle, ellipse, polygon')).filter(child => {
                return child.getAttribute('data-shape-overlay') !== 'shade';
            });
            const hasFilledSibling = bodyPrims.some(child => {
                const cf = (child.getAttribute('fill') || '').trim().toLowerCase();
                return cf !== 'none';
            });
            // Preserve shade overlays and multi-path inner detail strokes (fill="none" when sibling filled bodies exist);
            // repair single-path legacy shapes (e.g. saved wireframe Cube) that had fill="none" on their sole body path
            bodyPrims.forEach(child => {
                const cf = (child.getAttribute('fill') || '').trim().toLowerCase();
                if (cf === 'none') {
                    if (!hasFilledSibling && bodyPrims.length === 1) {
                        child.removeAttribute('fill');
                    }
                    return;
                }
                if (cf) child.removeAttribute('fill');
            });
        } else {
            targets.primitives.forEach(p => {
                const tag = p.tagName.toLowerCase();
                if (tag === 'line' || tag === 'polyline') return;
                const cf = (p.getAttribute('fill') || '').trim();
                if (cf === 'none' && targets.primitives.length > 1) return;
                p.setAttribute('fill', nextFill);
            });
        }

        el.removeAttribute('data-scheme-fill');
        return true;
    }

    function setShapeOutline(el, colorOrNone) {
        const targets = getShapeSvgTargets(el);
        if (!targets) return false;

        const isNone = !colorOrNone || colorOrNone === 'none' || colorOrNone === 'transparent';
        const curState = getShapeStyleState(el);
        if (isNone) {
            if (!curState.strokeIsNone && curState.strokeHex) {
                el.dataset.prevShapeStroke = curState.strokeHex;
            }
            if (curState.strokeWidth > 0) {
                el.dataset.prevShapeStrokeWidth = String(curState.strokeWidth);
            }
            if (targets.group) {
                targets.group.setAttribute('stroke', 'none');
                targets.group.setAttribute('stroke-width', '0');
                clearChildStrokeOverrides(targets.group, false);
            } else {
                targets.primitives.forEach(p => {
                    p.setAttribute('stroke', 'none');
                    p.setAttribute('stroke-width', '0');
                });
            }
            el.removeAttribute('data-scheme-stroke');
            return true;
        }

        const nextStroke = String(colorOrNone);
        el.dataset.prevShapeStroke = colorStringToHex(nextStroke, '#2c3e50');
        let nextWidth = curState.strokeWidth;
        if (nextWidth <= 0) {
            nextWidth = parseFloat(el.dataset.prevShapeStrokeWidth) || (targets.isOpenLine ? 3 : 2);
        }
        el.dataset.prevShapeStrokeWidth = String(nextWidth);

        if (targets.group) {
            targets.group.setAttribute('stroke', nextStroke);
            targets.group.setAttribute('stroke-width', String(nextWidth));
            if (curState.dashMode !== 'solid') {
                targets.group.setAttribute('stroke-dasharray', computeDashArray(curState.dashMode, nextWidth));
            }
            clearChildStrokeOverrides(targets.group, false);
        } else {
            targets.primitives.forEach(p => {
                p.setAttribute('stroke', nextStroke);
                p.setAttribute('stroke-width', String(nextWidth));
                if (curState.dashMode !== 'solid') {
                    p.setAttribute('stroke-dasharray', computeDashArray(curState.dashMode, nextWidth));
                }
            });
        }

        el.removeAttribute('data-scheme-stroke');
        if (isConnectorElement(el)) refresh(el);
        return true;
    }

    function setShapeStrokeWidth(el, widthPx) {
        const targets = getShapeSvgTargets(el);
        if (!targets) return false;

        const nextW = Math.max(0, Math.min(72, Math.round(parseFloat(widthPx) || 0)));
        const curState = getShapeStyleState(el);

        if (nextW === 0) {
            if (!curState.strokeIsNone && curState.strokeHex) {
                el.dataset.prevShapeStroke = curState.strokeHex;
            }
            if (targets.group) {
                targets.group.setAttribute('stroke-width', '0');
                targets.group.setAttribute('stroke', 'none');
                clearChildStrokeOverrides(targets.group, true);
            } else {
                targets.primitives.forEach(p => {
                    p.setAttribute('stroke-width', '0');
                    p.setAttribute('stroke', 'none');
                });
            }
            return true;
        }

        const strokeColor = curState.strokeIsNone
            ? (el.dataset.prevShapeStroke || resolveSchemeColor(0, '#2C3E50'))
            : curState.stroke;
        el.dataset.prevShapeStrokeWidth = String(nextW);
        if (strokeColor && strokeColor !== 'none' && strokeColor !== 'transparent') {
            el.dataset.prevShapeStroke = colorStringToHex(strokeColor, '#2c3e50');
        }

        const dashStr = computeDashArray(curState.dashMode, nextW);
        if (targets.group) {
            targets.group.setAttribute('stroke', strokeColor);
            targets.group.setAttribute('stroke-width', String(nextW));
            if (dashStr) targets.group.setAttribute('stroke-dasharray', dashStr);
            else targets.group.removeAttribute('stroke-dasharray');
            clearChildStrokeOverrides(targets.group, true);
        } else {
            targets.primitives.forEach(p => {
                p.setAttribute('stroke', strokeColor);
                p.setAttribute('stroke-width', String(nextW));
                if (dashStr) p.setAttribute('stroke-dasharray', dashStr);
                else p.removeAttribute('stroke-dasharray');
            });
        }

        if (isConnectorElement(el)) refresh(el);
        return true;
    }

    function setShapeDash(el, mode) {
        const targets = getShapeSvgTargets(el);
        if (!targets) return false;

        const cleanMode = (mode === 'dashed' || mode === 'dotted' || mode === 'dash-dot') ? mode : 'solid';
        el.setAttribute('data-shape-dash', cleanMode);
        const curState = getShapeStyleState(el);

        let width = curState.strokeWidth;
        if (cleanMode !== 'solid' && width <= 0) {
            width = parseFloat(el.dataset.prevShapeStrokeWidth) || (targets.isOpenLine ? 3 : 2);
            setShapeStrokeWidth(el, width);
        }

        const dashStr = computeDashArray(cleanMode, Math.max(1, width));
        if (targets.group) {
            if (dashStr) {
                targets.group.setAttribute('stroke-dasharray', dashStr);
            } else {
                targets.group.removeAttribute('stroke-dasharray');
            }
            clearChildStrokeOverrides(targets.group, true);
        } else {
            targets.primitives.forEach(p => {
                if (dashStr) {
                    p.setAttribute('stroke-dasharray', dashStr);
                } else {
                    p.removeAttribute('stroke-dasharray');
                }
            });
        }
        return true;
    }

    function isConnectorElement(el) {
        if (!el || !el.getAttribute) return false;
        if (el.getAttribute('data-shape-connector') === '1') return true;
        const sid = el.getAttribute('data-shape-id');
        const sp = sid ? getShape(sid) : null;
        return !!(sp && sp.isConnector);
    }

    function ensureElementUid(el) {
        if (!el || !el.getAttribute) return '';
        let uid = el.getAttribute('data-el-uid');
        if (uid) return uid;
        uid = 'op_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
        el.setAttribute('data-el-uid', uid);
        return uid;
    }

    function getElementRotationDeg(el) {
        const t = (el && el.style && el.style.transform) ? el.style.transform : '';
        const m = t.match(/rotate\(([-\d.]+)deg\)/);
        return m ? (parseFloat(m[1]) || 0) : 0;
    }

    function getElementAnchorPoints(el) {
        if (!el || !el.getAttribute) return [];
        const uid = ensureElementUid(el);
        const l = parseFloat(el.style.left) || el.offsetLeft || 0;
        const t = parseFloat(el.style.top) || el.offsetTop || 0;
        const w = parseFloat(el.style.width) || el.offsetWidth || 100;
        const h = parseFloat(el.style.height) || el.offsetHeight || 100;
        const cx = l + w / 2;
        const cy = t + h / 2;
        const rad = getElementRotationDeg(el) * (Math.PI / 180);
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const rotPt = (lx, ly) => ({
            x: cx + lx * cos - ly * sin,
            y: cy + lx * sin + ly * cos
        });
        const topP = rotPt(0, -h / 2);
        const rightP = rotPt(w / 2, 0);
        const botP = rotPt(0, h / 2);
        const leftP = rotPt(-w / 2, 0);
        return [
            { uid, side: 'top', x: topP.x, y: topP.y, el },
            { uid, side: 'right', x: rightP.x, y: rightP.y, el },
            { uid, side: 'bottom', x: botP.x, y: botP.y, el },
            { uid, side: 'left', x: leftP.x, y: leftP.y, el }
        ];
    }

    function getEligibleConnectorTargets(excludeEl) {
        const paper = document.getElementById('paper');
        if (!paper) return [];
        return Array.from(paper.querySelectorAll('.pub-element')).filter(cand => {
            if (!cand || cand === excludeEl) return false;
            if (cand.getAttribute('data-locked') === 'true' || cand.getAttribute('data-hf-locked') === 'true') return false;
            if (cand.getAttribute('data-is-theme') === 'true' || cand.getAttribute('data-is-border') === 'true') return false;
            if (cand.id === 'native-border-art-border' || cand.id === 'native-blueprint-border') return false;
            if (cand.classList && cand.classList.contains('op-hf-box')) return false;
            if (isConnectorElement(cand)) return false;
            return true;
        });
    }

    function findSnapAnchor(paperX, paperY, excludeEl, zoom) {
        const z = (parseFloat(zoom) > 0) ? parseFloat(zoom) : 1;
        const snapR = 14 / z;
        const hoverR = 22 / z;
        const targets = getEligibleConnectorTargets(excludeEl);
        const visibleAnchors = [];
        let bestAnchor = null;
        let bestDist = snapR;

        targets.forEach(tEl => {
            const l = parseFloat(tEl.style.left) || tEl.offsetLeft || 0;
            const t = parseFloat(tEl.style.top) || tEl.offsetTop || 0;
            const w = parseFloat(tEl.style.width) || tEl.offsetWidth || 100;
            const h = parseFloat(tEl.style.height) || tEl.offsetHeight || 100;
            const anchors = getElementAnchorPoints(tEl);
            const padBox = Math.max(hoverR, 28);
            const inBox = (paperX >= l - padBox && paperX <= l + w + padBox && paperY >= t - padBox && paperY <= t + h + padBox);
            let nearAnyAnchor = false;
            anchors.forEach(a => {
                const d = Math.hypot(paperX - a.x, paperY - a.y);
                if (d <= hoverR + 12 / z) nearAnyAnchor = true;
                if (d <= bestDist) {
                    bestDist = d;
                    bestAnchor = a;
                }
            });
            if (inBox || nearAnyAnchor) {
                anchors.forEach(a => visibleAnchors.push(a));
            }
        });

        return { snapped: bestAnchor, visible: visibleAnchors };
    }

    function renderSnapAnchorsOverlay(paperX, paperY, excludeEl, zoom) {
        const paper = document.getElementById('paper');
        if (!paper) return null;
        const res = findSnapAnchor(paperX, paperY, excludeEl, zoom);
        let layer = document.getElementById('op-conn-anchors-layer');
        if (!res.visible.length) {
            if (layer) layer.remove();
            return null;
        }
        if (!layer) {
            layer = document.createElement('div');
            layer.id = 'op-conn-anchors-layer';
            paper.appendChild(layer);
        }
        layer.innerHTML = '';
        res.visible.forEach(a => {
            const dot = document.createElement('div');
            const isSnap = res.snapped && res.snapped.uid === a.uid && res.snapped.side === a.side;
            dot.className = 'shape-conn-anchor' + (isSnap ? ' is-snapped' : '');
            dot.style.left = n(a.x) + 'px';
            dot.style.top = n(a.y) + 'px';
            layer.appendChild(dot);
        });
        return res.snapped;
    }

    function clearSnapAnchorsOverlay() {
        const layer = document.getElementById('op-conn-anchors-layer');
        if (layer) layer.remove();
    }

    function getConnectorEndpointsLocal(el, overrideW, overrideH) {
        if (!el || !el.getAttribute) return { x1: 0, y1: 0, x2: 100, y2: 0 };
        const shapeId = el.getAttribute('data-shape-id');
        const spec = shapeId ? getShape(shapeId) : null;
        const w = Math.max(4, (overrideW !== undefined && overrideW !== null) ? parseFloat(overrideW) : (parseFloat(el.style.width) || el.offsetWidth || (spec && spec.defaultSize ? spec.defaultSize.w : 120)));
        const h = Math.max(4, (overrideH !== undefined && overrideH !== null) ? parseFloat(overrideH) : (parseFloat(el.style.height) || el.offsetHeight || (spec && spec.defaultSize ? spec.defaultSize.h : 40)));
        const dp1 = (spec && spec.defaultEndpoints && spec.defaultEndpoints[0]) || [0, 0.5];
        const dp2 = (spec && spec.defaultEndpoints && spec.defaultEndpoints[1]) || [1, 0.5];
        const p1 = parseEndpointAttr(el.getAttribute('data-shape-p1'), dp1[0], dp1[1]);
        const p2 = parseEndpointAttr(el.getAttribute('data-shape-p2'), dp2[0], dp2[1]);
        return {
            x1: p1[0] * w,
            y1: p1[1] * h,
            x2: p2[0] * w,
            y2: p2[1] * h
        };
    }

    function getConnectorEndpointsWorld(el) {
        const l = parseFloat(el.style.left) || el.offsetLeft || 0;
        const t = parseFloat(el.style.top) || el.offsetTop || 0;
        const loc = getConnectorEndpointsLocal(el);
        return {
            wx1: l + loc.x1,
            wy1: t + loc.y1,
            wx2: l + loc.x2,
            wy2: t + loc.y2
        };
    }

    function setConnectorEndpointsWorld(el, wx1, wy1, wx2, wy2) {
        if (!el || !el.style) return false;
        const sw = Math.max(1, getShapeStyleState(el).strokeWidth || 3);
        const pad = Math.max(10, Math.ceil(sw * 1.5 + 4));
        const rawMinX = Math.min(wx1, wx2);
        const rawMaxX = Math.max(wx1, wx2);
        const rawMinY = Math.min(wy1, wy2);
        const rawMaxY = Math.max(wy1, wy2);

        const spanW = rawMaxX - rawMinX;
        const spanH = rawMaxY - rawMinY;
        const boxW = Math.max(18, spanW + pad * 2);
        const boxH = Math.max(18, spanH + pad * 2);
        const cx = (rawMinX + rawMaxX) / 2;
        const cy = (rawMinY + rawMaxY) / 2;
        const boxL = cx - boxW / 2;
        const boxT = cy - boxH / 2;

        const nx1 = clamp((wx1 - boxL) / boxW, 0, 1);
        const ny1 = clamp((wy1 - boxT) / boxH, 0, 1);
        const nx2 = clamp((wx2 - boxL) / boxW, 0, 1);
        const ny2 = clamp((wy2 - boxT) / boxH, 0, 1);

        el.style.left = n(boxL) + 'px';
        el.style.top = n(boxT) + 'px';
        el.style.width = n(boxW) + 'px';
        el.style.height = n(boxH) + 'px';
        el.style.transform = 'none';
        el.setAttribute('data-scaleX', '1');
        el.setAttribute('data-scaleY', '1');
        el.setAttribute('data-shape-connector', '1');
        el.setAttribute('data-shape-p1', `${nx1.toFixed(4)},${ny1.toFixed(4)}`);
        el.setAttribute('data-shape-p2', `${nx2.toFixed(4)},${ny2.toFixed(4)}`);
        refresh(el, boxW, boxH);
        return true;
    }

    function bindConnectorEndpoint(connEl, which, anchorObj) {
        if (!connEl || !connEl.setAttribute) return;
        const attr = which === 'start' ? 'data-shape-conn-start' : 'data-shape-conn-end';
        if (anchorObj && anchorObj.el && anchorObj.side) {
            const uid = ensureElementUid(anchorObj.el);
            connEl.setAttribute(attr, `${uid}:${anchorObj.side}`);
        } else {
            connEl.removeAttribute(attr);
        }
    }

    function getConnectorArrowheads(el) {
        if (!el || !el.getAttribute) return { start: 'none', end: 'none' };
        const shapeId = el.getAttribute('data-shape-id');
        const spec = shapeId ? getShape(shapeId) : null;
        const defArr = (spec && spec.defaultArrows) || ['none', 'none'];
        return {
            start: el.getAttribute('data-shape-start-arrow') || defArr[0],
            end: el.getAttribute('data-shape-end-arrow') || defArr[1]
        };
    }

    function setConnectorArrowhead(el, which, style) {
        if (!el || !el.setAttribute) return false;
        const valid = ['none', 'open', 'triangle', 'diamond', 'circle'];
        const clean = valid.includes(style) ? style : 'none';
        el.setAttribute(which === 'start' ? 'data-shape-start-arrow' : 'data-shape-end-arrow', clean);
        el.setAttribute('data-shape-connector', '1');
        refresh(el);
        return true;
    }

    // -------------------------------------------------------------------------
    // Milestone 3B: MS-ODRAW (msospt) Live-Handle Bridge for Imported .pub Shapes
    // -------------------------------------------------------------------------
    const MSOSPT_TO_AUTOSHAPE = {
        1: 'rect',
        2: 'rounded-rect',
        3: 'oval',
        4: 'diamond',
        5: 'triangle-iso',
        6: 'triangle-right',
        7: 'parallelogram',
        8: 'trapezoid',
        9: 'hexagon',
        10: 'octagon',
        11: 'cross',
        12: 'star-5',
        13: 'right-arrow',
        15: 'home-plate',
        16: 'cube',
        19: 'line-arc',
        20: 'line-straight',
        21: 'plaque',
        22: 'can',
        23: 'donut',
        32: 'line-straight',
        34: 'line-elbow',
        38: 'line-curved',
        55: 'chevron',
        56: 'pentagon-regular',
        57: 'no-symbol',
        58: 'star-4',
        59: 'star-8',
        60: 'star-16',
        61: 'star-24',
        62: 'star-32',
        65: 'folded-corner',
        66: 'left-arrow',
        67: 'down-arrow',
        68: 'up-arrow',
        69: 'left-right-arrow',
        70: 'up-down-arrow',
        73: 'lightning',
        74: 'heart',
        76: 'quad-arrow',
        77: 'right-arrow-callout',
        84: 'bevel',
        85: 'left-bracket',
        86: 'right-bracket',
        87: 'left-brace',
        88: 'right-brace',
        91: 'bent-arrow',
        93: 'striped-right-arrow',
        94: 'notched-right-arrow',
        95: 'block-arc',
        96: 'smiley',
        101: 'uturn-arrow',
        102: 'curved-right-arrow',
        106: 'callout-cloud',
        109: 'fc-process',
        110: 'fc-decision',
        111: 'fc-data',
        112: 'fc-predefined',
        113: 'fc-internal-storage',
        114: 'fc-document',
        115: 'fc-multidocument',
        116: 'fc-terminator',
        117: 'fc-preparation',
        118: 'fc-manual-input',
        119: 'fc-manual-op',
        120: 'fc-connector',
        121: 'fc-offpage',
        135: 'fc-delay',
        176: 'fc-alt-process',
        179: 'cloud',
        182: 'left-right-up-arrow',
        183: 'sun',
        184: 'moon'
    };

    function clampEscherValueForSpec(shapeId, defIdx, rawVal, fallback) {
        const defs = ADJUST_SPEC_DEFS[shapeId] || (shapeId.startsWith('star-') ? [{ adjustIndex: 0, min: 0.08, max: 0.92, unit: '%' }] : []);
        const sd = defs.find(x => x.adjustIndex === defIdx);
        if (!sd) return fallback;
        return clamp(rawVal, sd.min, sd.max);
    }

    function normalizeEscherAdjusts(shapeId, spec, escherAdjusts) {
        const out = spec.defaults.slice();
        if (!out.length || !Array.isArray(escherAdjusts) || escherAdjusts.length === 0) return out;
        const vals = escherAdjusts.map(v => Number(v));

        if (shapeId === 'rounded-rect') {
            if (Number.isFinite(vals[0])) {
                const norm = Math.abs(vals[0]) <= 1.2 ? vals[0] : (vals[0] <= 10800 ? vals[0] / 10800 : vals[0] / 21600);
                out[0] = clamp(norm, 0, 1);
            }
            return out;
        }
        if (shapeId === 'block-arc' || shapeId === 'line-arc' || shapeId === 'pie' || shapeId === 'chord') {
            for (let i = 0; i < Math.min(2, out.length); i++) {
                if (Number.isFinite(vals[i])) {
                    let deg = Math.abs(vals[i]) > 360 ? (vals[i] / 65536) : vals[i];
                    deg = ((deg + 180) % 360 + 360) % 360 - 180;
                    out[i] = Number(deg.toFixed(2));
                }
            }
            if (shapeId === 'block-arc' && Number.isFinite(vals[2])) {
                const norm = Math.abs(vals[2]) <= 1.2 ? vals[2] : (vals[2] / 10800);
                out[2] = clamp(1 - norm, 0.1, 0.9);
            }
            return out;
        }
        if (shapeId.startsWith('star-')) {
            if (Number.isFinite(vals[0])) {
                const norm = Math.abs(vals[0]) <= 1.2 ? vals[0] : (vals[0] / 10800);
                out[0] = clamp(norm, 0.08, 0.92);
            }
            return out;
        }
        if (shapeId === 'smiley') {
            if (Number.isFinite(vals[0])) {
                const norm = (vals[0] >= -1 && vals[0] <= 1) ? vals[0] : clamp((vals[0] - 16500) / 2500, -1, 1);
                out[0] = clamp(norm, -1, 1);
            }
            return out;
        }

        for (let i = 0; i < out.length; i++) {
            const rv = vals[i];
            if (!Number.isFinite(rv)) continue;
            const norm = (rv >= -1.5 && rv <= 2.5) ? rv : (rv / 21600);
            out[i] = clampEscherValueForSpec(shapeId, i, norm, out[i]);
        }
        return out;
    }

    function fromMsospt(msospt, escherAdjusts) {
        const idNum = parseInt(msospt, 10);
        if (!Number.isFinite(idNum) || idNum <= 0 || idNum === 100) return null;
        const shapeId = MSOSPT_TO_AUTOSHAPE[idNum];
        if (!shapeId) return null;
        const spec = getShape(shapeId);
        if (!spec) return null;
        const adjusts = normalizeEscherAdjusts(shapeId, spec, escherAdjusts);
        return {
            shapeId: spec.id,
            msospt: idNum,
            adjusts
        };
    }

    function resolveBoundAnchorCoords(refAttr, paper) {
        const ref = parseConnRefAttr(refAttr);
        if (!ref || !paper) return null;
        const target = paper.querySelector(`.pub-element[data-el-uid="${ref.uid}"]`);
        if (!target) return { missing: true, uid: ref.uid };
        const pts = getElementAnchorPoints(target);
        const match = pts.find(p => p.side === ref.side);
        return match ? { x: match.x, y: match.y, uid: ref.uid, target } : null;
    }

    function updateConnectedConnectors(movedEls) {
        const paper = document.getElementById('paper');
        if (!paper) return 0;
        const movedUids = new Set();
        if (movedEls) {
            const list = Array.isArray(movedEls) ? movedEls : [movedEls];
            list.forEach(m => {
                if (m && m.getAttribute) {
                    const u = m.getAttribute('data-el-uid');
                    if (u) movedUids.add(u);
                }
            });
            if (movedUids.size === 0) return 0;
        }
        let updated = 0;
        paper.querySelectorAll('.pub-element[data-shape-connector="1"]').forEach(conn => {
            const sAttr = conn.getAttribute('data-shape-conn-start');
            const eAttr = conn.getAttribute('data-shape-conn-end');
            if (!sAttr && !eAttr) return;

            const sInfo = sAttr ? resolveBoundAnchorCoords(sAttr, paper) : null;
            const eInfo = eAttr ? resolveBoundAnchorCoords(eAttr, paper) : null;
            if (sInfo && sInfo.missing) conn.removeAttribute('data-shape-conn-start');
            if (eInfo && eInfo.missing) conn.removeAttribute('data-shape-conn-end');

            if (movedEls) {
                const hitsStart = sInfo && !sInfo.missing && movedUids.has(sInfo.uid);
                const hitsEnd = eInfo && !eInfo.missing && movedUids.has(eInfo.uid);
                if (!hitsStart && !hitsEnd) return;
            }

            const cur = getConnectorEndpointsWorld(conn);
            const wx1 = (sInfo && !sInfo.missing) ? sInfo.x : cur.wx1;
            const wy1 = (sInfo && !sInfo.missing) ? sInfo.y : cur.wy1;
            const wx2 = (eInfo && !eInfo.missing) ? eInfo.x : cur.wx2;
            const wy2 = (eInfo && !eInfo.missing) ? eInfo.y : cur.wy2;

            if (Math.abs(wx1 - cur.wx1) > 0.05 || Math.abs(wy1 - cur.wy1) > 0.05 || Math.abs(wx2 - cur.wx2) > 0.05 || Math.abs(wy2 - cur.wy2) > 0.05) {
                setConnectorEndpointsWorld(conn, wx1, wy1, wx2, wy2);
                updated++;
            }
        });
        if (updated > 0 && typeof window.renderSelectionOverlays === 'function' && typeof state !== 'undefined' && state.selectedEl && isConnectorElement(state.selectedEl)) {
            window.renderSelectionOverlays();
        }
        return updated;
    }

    function getHandlesForElement(el, overrideW, overrideH) {
        if (!el || !el.getAttribute) return [];
        const shapeId = el.getAttribute('data-shape-id');
        if (!shapeId) return [];
        const spec = getShape(shapeId);
        if (!spec || typeof spec.getHandles !== 'function') return [];
        const w = Math.max(4, (overrideW !== undefined && overrideW !== null) ? parseFloat(overrideW) : (parseFloat(el.style.width) || el.offsetWidth || spec.defaultSize.w));
        const h = Math.max(4, (overrideH !== undefined && overrideH !== null) ? parseFloat(overrideH) : (parseFloat(el.style.height) || el.offsetHeight || spec.defaultSize.h));
        const adjusts = parseAdjusts(el.getAttribute('data-shape-adjusts'), spec.defaults);
        const connCtx = spec.isConnector ? getElementConnectorCtx(el, spec) : undefined;
        return spec.getHandles(w, h, adjusts, connCtx) || [];
    }

    function applyHandleForElement(el, handleIndex, lx, ly, overrideW, overrideH) {
        if (!el || !el.getAttribute) return [];
        const shapeId = el.getAttribute('data-shape-id');
        if (!shapeId) return [];
        const spec = getShape(shapeId);
        if (!spec || typeof spec.applyHandle !== 'function') return [];
        const w = Math.max(4, (overrideW !== undefined && overrideW !== null) ? parseFloat(overrideW) : (parseFloat(el.style.width) || el.offsetWidth || spec.defaultSize.w));
        const h = Math.max(4, (overrideH !== undefined && overrideH !== null) ? parseFloat(overrideH) : (parseFloat(el.style.height) || el.offsetHeight || spec.defaultSize.h));
        const curAdj = parseAdjusts(el.getAttribute('data-shape-adjusts'), spec.defaults);
        const connCtx = spec.isConnector ? getElementConnectorCtx(el, spec) : undefined;
        const nextAdj = spec.applyHandle(handleIndex, lx, ly, w, h, curAdj, connCtx) || curAdj;
        setAdjusts(el, nextAdj);
        refresh(el, w, h);
        return nextAdj;
    }

    function resetHandleToDefault(el, handleIndex) {
        if (!el || !el.getAttribute) return [];
        const shapeId = el.getAttribute('data-shape-id');
        const spec = getShape(shapeId);
        if (!spec) return [];
        const curAdj = parseAdjusts(el.getAttribute('data-shape-adjusts'), spec.defaults);
        const idx = parseInt(handleIndex, 10);
        if (!Number.isNaN(idx) && idx >= 0 && idx < spec.defaults.length) {
            curAdj[idx] = spec.defaults[idx];
            if (shapeId.startsWith('callout-') && idx === (spec.defaults.length - 2 || 0) && spec.defaults.length >= 2) {
                // Resetting callout 2D tail tip handle resets both tail X and Y
                curAdj[spec.defaults.length - 2] = spec.defaults[spec.defaults.length - 2];
                curAdj[spec.defaults.length - 1] = spec.defaults[spec.defaults.length - 1];
            }
        }
        setAdjusts(el, curAdj);
        refresh(el);
        return curAdj;
    }

    function getDefaultShapeStyle() {
        try {
            const raw = localStorage.getItem(DEFAULT_STYLE_STORAGE_KEY);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') return parsed;
        } catch (_) {}
        return null;
    }

    function saveDefaultShapeStyle(el) {
        if (!el || !el.getAttribute) return null;
        const st = getShapeStyleState(el);
        const content = el.querySelector('.element-content') || el;
        const rawOp = content && content.style && content.style.opacity !== '' ? parseFloat(content.style.opacity) : 1;
        const opacity = Number.isFinite(rawOp) ? clamp(rawOp, 0, 1) : 1;
        const schemeFillAttr = el.getAttribute('data-scheme-fill');
        const schemeStrokeAttr = el.getAttribute('data-scheme-stroke');
        const payload = {
            fill: st.fillIsNone ? 'none' : (st.fillIsGradient ? st.fillHex : st.fill),
            fillIsNone: !!st.fillIsNone,
            stroke: st.strokeIsNone ? 'none' : st.stroke,
            strokeIsNone: !!st.strokeIsNone,
            strokeWidth: Number.isFinite(st.strokeWidth) ? st.strokeWidth : 2,
            dashMode: st.dashMode || 'solid',
            opacity: opacity,
            schemeFill: (schemeFillAttr !== null && schemeFillAttr !== '' && schemeFillAttr !== 'none') ? schemeFillAttr : null,
            schemeStroke: (schemeStrokeAttr !== null && schemeStrokeAttr !== '' && schemeStrokeAttr !== 'none') ? schemeStrokeAttr : null
        };
        try {
            localStorage.setItem(DEFAULT_STYLE_STORAGE_KEY, JSON.stringify(payload));
        } catch (_) {}
        if (typeof state !== 'undefined') {
            state.defaultShapeStyle = payload;
        }
        return payload;
    }

    function applyDefaultShapeStyleToElement(el, isOpenLine) {
        const def = getDefaultShapeStyle();
        if (!def || !el) return false;
        const content = el.querySelector('.element-content') || el;

        if (!isOpenLine) {
            if (def.fillIsNone) {
                setShapeFill(el, 'none');
            } else if (def.schemeFill) {
                el.setAttribute('data-scheme-fill', String(def.schemeFill));
            } else if (def.fill) {
                setShapeFill(el, def.fill);
            }
        } else {
            el.removeAttribute('data-scheme-fill');
        }

        if (def.strokeIsNone || def.strokeWidth === 0) {
            if (isOpenLine) {
                const lineCol = def.stroke && def.stroke !== 'none' ? def.stroke : resolveSchemeColor(0, '#2C3E50');
                setShapeOutline(el, lineCol);
                setShapeStrokeWidth(el, Math.max(2, def.strokeWidth || 3));
            } else {
                setShapeOutline(el, 'none');
            }
        } else {
            if (def.schemeStroke) {
                el.setAttribute('data-scheme-stroke', String(def.schemeStroke));
                setShapeStrokeWidth(el, Math.max(1, def.strokeWidth || 2));
            } else if (def.stroke) {
                setShapeOutline(el, def.stroke);
                setShapeStrokeWidth(el, Math.max(1, def.strokeWidth || 2));
            }
        }

        if (def.dashMode) {
            setShapeDash(el, def.dashMode);
        }
        if (content && Number.isFinite(def.opacity) && def.opacity < 1) {
            content.style.opacity = String(def.opacity);
        }
        return true;
    }

    function applyFlipScaleOptions(el, opts) {
        if (!el || !opts) return;
        const sx = opts.scaleX === -1 ? -1 : 1;
        const sy = opts.scaleY === -1 ? -1 : 1;
        el.setAttribute('data-scaleX', String(sx));
        el.setAttribute('data-scaleY', String(sy));
        if (sx === -1 || sy === -1) {
            const content = el.querySelector('.element-content');
            if (content) {
                content.style.transform = `scale(${sx}, ${sy})`;
            }
        }
    }

    function insertShape(shapeId, opts) {
        const spec = getShape(shapeId);
        if (!spec) return null;
        const options = opts || {};
        const w = options.width || (spec.defaultSize ? spec.defaultSize.w : 120);
        const h = options.height || (spec.defaultSize ? spec.defaultSize.h : 100);
        const adjusts = Array.isArray(options.adjusts) ? options.adjusts.slice() : spec.defaults.slice();

        const hasSavedDef = !options.fill && !options.stroke && options.strokeWidth === undefined ? getDefaultShapeStyle() : null;
        const fill = options.fill || (spec.isOpenLine ? 'none' : resolveSchemeColor(3, '#3498DB'));
        const stroke = options.stroke || resolveSchemeColor(0, '#2C3E50');
        const strokeWidth = options.strokeWidth !== undefined ? options.strokeWidth : (spec.isOpenLine ? 3 : 2);
        const defArr = spec.defaultArrows || ['none', 'none'];
        const startArrow = options.startArrow || defArr[0];
        const endArrow = options.endArrow || defArr[1];
        const svgMarkup = buildSvgMarkup(spec, w, h, adjusts, {
            fill,
            stroke,
            strokeWidth,
            p1: options.p1,
            p2: options.p2,
            startArrow,
            endArrow,
            connStartSide: options.connStart ? options.connStart.side : null,
            connEndSide: options.connEnd ? options.connEnd.side : null
        });

        if (typeof window.createWrapper !== 'function') return null;
        const el = window.createWrapper(svgMarkup);
        if (!el) return null;

        el.setAttribute('data-type', 'shape');
        el.setAttribute('data-shape-id', spec.id);
        if (spec.msospt !== undefined) {
            el.setAttribute('data-shape-msospt', String(spec.msospt));
        }
        setAdjusts(el, adjusts);
        if (spec.isOpenLine) {
            el.removeAttribute('data-scheme-fill');
            el.setAttribute('data-scheme-stroke', '0');
        } else {
            el.setAttribute('data-scheme-fill', '3');
            el.setAttribute('data-scheme-stroke', '0');
        }
        el.style.width = w + 'px';
        el.style.height = h + 'px';

        if (typeof options.left === 'number') el.style.left = Math.round(options.left) + 'px';
        if (typeof options.top === 'number') el.style.top = Math.round(options.top) + 'px';

        if (spec.isConnector) {
            el.setAttribute('data-shape-connector', '1');
            el.setAttribute('data-shape-start-arrow', startArrow);
            el.setAttribute('data-shape-end-arrow', endArrow);
            if (options.p1World && options.p2World) {
                setConnectorEndpointsWorld(el, options.p1World.x, options.p1World.y, options.p2World.x, options.p2World.y);
            } else {
                const dp1 = options.p1 || (spec.defaultEndpoints && spec.defaultEndpoints[0]) || [0, 0.5];
                const dp2 = options.p2 || (spec.defaultEndpoints && spec.defaultEndpoints[1]) || [1, 0.5];
                el.setAttribute('data-shape-p1', `${Number(dp1[0]).toFixed(4)},${Number(dp1[1]).toFixed(4)}`);
                el.setAttribute('data-shape-p2', `${Number(dp2[0]).toFixed(4)},${Number(dp2[1]).toFixed(4)}`);
            }
            if (options.connStart) bindConnectorEndpoint(el, 'start', options.connStart);
            if (options.connEnd) bindConnectorEndpoint(el, 'end', options.connEnd);
        } else {
            applyFlipScaleOptions(el, options);
        }

        if (hasSavedDef) {
            applyDefaultShapeStyleToElement(el, !!spec.isOpenLine);
        }

        if (typeof window.applySingleElementScheme === 'function' && typeof state !== 'undefined' && state.currentScheme) {
            window.applySingleElementScheme(el, state.currentScheme);
        }
        if (spec.isConnector) refresh(el);

        recordRecentId(spec.id);

        if (typeof window.selectElement === 'function') {
            window.selectElement(el);
        }
        if (typeof window.renderSelectionOverlays === 'function') {
            window.renderSelectionOverlays();
        }
        if (typeof window.ContextRibbonSystem !== 'undefined' && typeof window.ContextRibbonSystem.updateTabs === 'function') {
            window.ContextRibbonSystem.updateTabs(el);
        }
        if (typeof window.updateThumbnails === 'function') {
            window.updateThumbnails();
        }
        if (typeof window.pushHistory === 'function') {
            window.pushHistory();
        }

        return el;
    }

    function changeShape(el, newShapeId) {
        if (!el || !el.getAttribute) return false;
        if (el.getAttribute('data-type') !== 'shape') return false;
        const newSpec = getShape(newShapeId);
        if (!newSpec) return false;

        const prevShapeId = el.getAttribute('data-shape-id');
        const prevSpec = prevShapeId ? getShape(prevShapeId) : null;
        const wasOpenLine = !!(prevSpec && prevSpec.isOpenLine) || getShapeStyleState(el).isOpenLine;
        const styleBefore = getShapeStyleState(el);

        // Clean any legacy CSS clip-path shape node if present so SVG takes over cleanly
        const content = el.querySelector('.element-content') || el;
        let svg = content.querySelector('svg');
        if (!svg) {
            const fill = newSpec.isOpenLine ? 'none' : (styleBefore.fillIsNone ? resolveSchemeColor(3, '#3498DB') : styleBefore.fill);
            const stroke = styleBefore.strokeIsNone ? resolveSchemeColor(0, '#2C3E50') : styleBefore.stroke;
            const sw = styleBefore.strokeWidth > 0 ? styleBefore.strokeWidth : (newSpec.isOpenLine ? 3 : 2);
            const w = Math.max(4, parseFloat(el.style.width) || el.offsetWidth || newSpec.defaultSize.w);
            const h = Math.max(4, parseFloat(el.style.height) || el.offsetHeight || newSpec.defaultSize.h);
            content.querySelectorAll('div[style*="clip-path"]').forEach(d => d.remove());
            content.insertAdjacentHTML('afterbegin', buildSvgMarkup(newSpec, w, h, newSpec.defaults, { fill, stroke, strokeWidth: sw }));
            svg = content.querySelector('svg');
        }

        // Preserve <defs> (gradients/patterns), fill, stroke, width, dash, scheme attributes, opacity, filter, transforms, .shape-text
        if (wasOpenLine && !newSpec.isOpenLine && styleBefore.fillIsNone) {
            const restoredFill = el.dataset.prevShapeFill || resolveSchemeColor(3, '#3498DB');
            const shapeGroup = svg && (svg.querySelector('.shape-path') || svg.querySelector('g'));
            if (shapeGroup) shapeGroup.setAttribute('fill', restoredFill);
            if (!el.hasAttribute('data-scheme-fill') && !el.dataset.prevShapeFill) {
                el.setAttribute('data-scheme-fill', '3');
            }
        } else if (!wasOpenLine && newSpec.isOpenLine) {
            if (!styleBefore.fillIsNone && !styleBefore.fillIsGradient && styleBefore.fillHex) {
                el.dataset.prevShapeFill = styleBefore.fillHex;
            }
            if (styleBefore.strokeIsNone || styleBefore.strokeWidth <= 0) {
                setShapeOutline(el, el.dataset.prevShapeStroke || resolveSchemeColor(0, '#2C3E50'));
                setShapeStrokeWidth(el, Math.max(2, styleBefore.strokeWidth || 3));
            }
        }

        // Ensure SVG group carries unified primitives attributes before refresh() rebuilds inner paths
        const shapeGroup = svg && (svg.querySelector('.shape-path') || svg.querySelector('g'));
        if (shapeGroup && !svg.querySelector('.shape-path')) {
            shapeGroup.classList.add('shape-path');
        }
        if (shapeGroup && !shapeGroup.getAttribute('stroke') && !styleBefore.strokeIsNone) {
            shapeGroup.setAttribute('stroke', styleBefore.stroke);
            shapeGroup.setAttribute('stroke-width', String(styleBefore.strokeWidth || 2));
        }

        el.setAttribute('data-shape-id', newSpec.id);
        if (newSpec.msospt !== undefined) {
            el.setAttribute('data-shape-msospt', String(newSpec.msospt));
        } else {
            el.removeAttribute('data-shape-msospt');
        }
        setAdjusts(el, newSpec.defaults);
        el._activeShapeAdjustSpecIdx = 0;

        if (newSpec.isConnector) {
            el.setAttribute('data-shape-connector', '1');
            if (!el.hasAttribute('data-shape-p1')) {
                const dp1 = (newSpec.defaultEndpoints && newSpec.defaultEndpoints[0]) || [0, 0.5];
                el.setAttribute('data-shape-p1', `${dp1[0]},${dp1[1]}`);
            }
            if (!el.hasAttribute('data-shape-p2')) {
                const dp2 = (newSpec.defaultEndpoints && newSpec.defaultEndpoints[1]) || [1, 0.5];
                el.setAttribute('data-shape-p2', `${dp2[0]},${dp2[1]}`);
            }
            const curS = el.getAttribute('data-shape-start-arrow') || 'none';
            const curE = el.getAttribute('data-shape-end-arrow') || 'none';
            if (!(prevSpec && prevSpec.isConnector) || (curS === 'none' && curE === 'none')) {
                const defArr = newSpec.defaultArrows || ['none', 'none'];
                el.setAttribute('data-shape-start-arrow', defArr[0]);
                el.setAttribute('data-shape-end-arrow', defArr[1]);
            }
        } else {
            el.removeAttribute('data-shape-connector');
            el.removeAttribute('data-shape-p1');
            el.removeAttribute('data-shape-p2');
            el.removeAttribute('data-shape-conn-start');
            el.removeAttribute('data-shape-conn-end');
            el.removeAttribute('data-shape-start-arrow');
            el.removeAttribute('data-shape-end-arrow');
        }

        refresh(el);
        if (styleBefore.dashMode && styleBefore.dashMode !== 'solid') {
            setShapeDash(el, styleBefore.dashMode);
        }

        if (!newSpec.isOpenLine && typeof window.applySingleElementScheme === 'function' && typeof state !== 'undefined' && state.currentScheme) {
            window.applySingleElementScheme(el, state.currentScheme);
        }

        recordRecentId(newSpec.id);

        if (typeof window.renderSelectionOverlays === 'function') {
            window.renderSelectionOverlays();
        }
        if (typeof window.ContextRibbonSystem !== 'undefined' && typeof window.ContextRibbonSystem.updateTabs === 'function') {
            window.ContextRibbonSystem.updateTabs(el);
        }
        if (typeof window.updateThumbnails === 'function') {
            window.updateThumbnails();
        }
        if (typeof window.pushHistory === 'function') {
            window.pushHistory();
        }
        return true;
    }

    function resolveCssVarToken(rawVal, computedStyle, fallbackColor) {
        if (!rawVal || !String(rawVal).includes('var(')) return rawVal;
        const m = String(rawVal).match(/var\(\s*(--[a-zA-Z0-9_-]+)/);
        if (m && computedStyle) {
            const resolved = computedStyle.getPropertyValue(m[1]).trim();
            if (resolved && !resolved.includes('var(')) return resolved;
        }
        if (String(rawVal).includes('--ui-theme-dark')) return resolveSchemeColor(0, fallbackColor || '#2C3E50');
        return resolveSchemeColor(3, fallbackColor || '#3498DB');
    }

    async function bakeAutoShapeForPrint(targetEl, scaleFactor = 4.0) {
        if (!targetEl || !targetEl.querySelector) return null;
        const existingImg = targetEl.querySelector('img.autoshape-baked-img');
        if (existingImg) return { img: existingImg, restore() {} };

        const wrapper = targetEl.hasAttribute('data-shape-id')
            ? targetEl
            : (targetEl.closest('[data-shape-id]') || targetEl);
        if (!wrapper || !wrapper.hasAttribute('data-shape-id')) return null;

        const contentDiv = wrapper.querySelector('.element-content') || wrapper;
        const svg = contentDiv.querySelector('svg');
        if (!svg) return null;

        const shapeId = wrapper.getAttribute('data-shape-id') || '';
        const spec = getShape(shapeId);
        let w = parseFloat(wrapper.style.width) || wrapper.offsetWidth || 0;
        let h = parseFloat(wrapper.style.height) || wrapper.offsetHeight || 0;
        if ((!w || !h) && svg.getAttribute('viewBox')) {
            const vb = svg.getAttribute('viewBox').trim().split(/[\s,]+/);
            if (vb.length >= 4) {
                w = w || parseFloat(vb[2]) || 120;
                h = h || parseFloat(vb[3]) || 100;
            }
        }
        w = Math.max(4, w || (spec && spec.defaultSize ? spec.defaultSize.w : 120));
        h = Math.max(4, h || (spec && spec.defaultSize ? spec.defaultSize.h : 100));

        const doc = wrapper.ownerDocument || document;
        const win = doc.defaultView || window;
        let computed = null;
        try {
            computed = win.getComputedStyle(wrapper);
        } catch (_) {}

        const st = getShapeStyleState(wrapper);
        const sw = st.strokeIsNone ? 0 : Math.max(0, st.strokeWidth);
        const hasStroke = !st.strokeIsNone && sw > 0;

        let filterStr = '';
        if (contentDiv.style && contentDiv.style.filter) filterStr = contentDiv.style.filter;
        if (!filterStr && wrapper.style && wrapper.style.filter) filterStr = wrapper.style.filter;
        if (!filterStr && svg.style && svg.style.filter) filterStr = svg.style.filter;
        if (!filterStr && computed && computed.filter && computed.filter !== 'none') filterStr = computed.filter;

        let shadowColor = '';
        let shadowOx = 0;
        let shadowOy = 0;
        let shadowBlur = 0;
        let hasShadow = false;
        if (filterStr && filterStr.includes('drop-shadow')) {
            const m = filterStr.match(/drop-shadow\(\s*(?:(rgba?\([^)]+\)|#[0-9a-fA-F]{3,8}|[a-z]+)\s+)?([-\d.]+)px\s+([-\d.]+)px(?:\s+([-\d.]+)px)?(?:\s+(rgba?\([^)]+\)|#[0-9a-fA-F]{3,8}|[a-z]+))?\s*\)/i);
            if (m) {
                shadowColor = m[1] || m[5] || 'rgba(0,0,0,0.45)';
                shadowOx = parseFloat(m[2]) || 0;
                shadowOy = parseFloat(m[3]) || 0;
                shadowBlur = m[4] !== undefined ? parseFloat(m[4]) : 0;
                hasShadow = true;
            }
        }

        let minX = 0;
        let minY = 0;
        let maxX = w;
        let maxY = h;
        if (shapeId.startsWith('callout-') && spec) {
            const adjs = parseAdjusts(wrapper.getAttribute('data-shape-adjusts'), spec.defaults);
            if (adjs.length >= 2) {
                const tx = clamp(adjs[adjs.length - 2], -1.5, 2.5) * w;
                const ty = clamp(adjs[adjs.length - 1], -1.5, 2.5) * h;
                minX = Math.min(minX, tx);
                minY = Math.min(minY, ty);
                maxX = Math.max(maxX, tx);
                maxY = Math.max(maxY, ty);
            }
        }

        const isConn = wrapper.getAttribute('data-shape-connector') === '1' || (spec && spec.isConnector);
        const arrowPad = isConn ? Math.ceil(sw * 3.8 + 12) : 0;
        const strokePad = hasStroke ? Math.ceil(sw * 2.2 + 8) : 4;
        const shadowPad = hasShadow ? Math.ceil(shadowBlur * 3.5 + Math.max(Math.abs(shadowOx), Math.abs(shadowOy)) + strokePad + 16) : 0;
        const pad = Math.max(strokePad, shadowPad, arrowPad);

        const vx = Math.floor(minX - pad);
        const vy = Math.floor(minY - pad);
        const vw = Math.max(16, Math.ceil((maxX - minX) + pad * 2));
        const vh = Math.max(16, Math.ceil((maxY - minY) + pad * 2));

        const baseScale = (scaleFactor && !isNaN(scaleFactor)) ? parseFloat(scaleFactor) : 4.0;
        const effScale = Math.max(1, Math.min(baseScale, 4096 / Math.max(vw, vh)));
        const targetW = Math.max(16, Math.round(vw * effScale));
        const targetH = Math.max(16, Math.round(vh * effScale));

        const clonedSvg = svg.cloneNode(true);
        clonedSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        clonedSvg.setAttribute('viewBox', `${vx} ${vy} ${vw} ${vh}`);
        clonedSvg.setAttribute('width', String(targetW));
        clonedSvg.setAttribute('height', String(targetH));
        clonedSvg.setAttribute('preserveAspectRatio', 'none');
        clonedSvg.removeAttribute('style');
        clonedSvg.removeAttribute('vector-effect');
        clonedSvg.querySelectorAll('[vector-effect]').forEach(elNode => elNode.removeAttribute('vector-effect'));
        clonedSvg.querySelectorAll('[fill], [stroke]').forEach(elNode => {
            const fAttr = elNode.getAttribute('fill');
            if (fAttr && fAttr.includes('var(')) {
                elNode.setAttribute('fill', resolveCssVarToken(fAttr, computed, '#3498DB'));
            }
            const sAttr = elNode.getAttribute('stroke');
            if (sAttr && sAttr.includes('var(')) {
                elNode.setAttribute('stroke', resolveCssVarToken(sAttr, computed, '#2C3E50'));
            }
        });

        let svgText = '';
        try {
            svgText = new XMLSerializer().serializeToString(clonedSvg);
        } catch (err) {
            console.warn('[AutoShapes] SVG serialize failed in bakeAutoShapeForPrint:', err);
            return null;
        }
        const svgDataUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText);

        const loadedImg = await new Promise((resolve) => {
            const probe = new Image();
            probe.onload = () => resolve(probe);
            probe.onerror = () => resolve(null);
            probe.src = svgDataUrl;
        });
        if (!loadedImg) return null;

        const canvas = doc.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;

        if (hasShadow && (shadowBlur > 0 || shadowOx !== 0 || shadowOy !== 0)) {
            const off = doc.createElement('canvas');
            off.width = targetW;
            off.height = targetH;
            const octx = off.getContext('2d');
            if (octx) {
                octx.drawImage(loadedImg, 0, 0, targetW, targetH);
                ctx.save();
                ctx.filter = `drop-shadow(${shadowOx * effScale}px ${shadowOy * effScale}px ${shadowBlur * effScale}px ${shadowColor})`;
                ctx.drawImage(off, 0, 0);
                ctx.restore();
            } else {
                ctx.drawImage(loadedImg, 0, 0, targetW, targetH);
            }
        } else {
            ctx.drawImage(loadedImg, 0, 0, targetW, targetH);
        }

        const pngUrl = canvas.toDataURL('image/png');
        const img = doc.createElement('img');
        img.className = 'autoshape-baked-img';
        img.src = pngUrl;
        img.alt = spec ? spec.name : 'AutoShape';
        img.setAttribute('data-shape-id', shapeId);
        img.style.cssText = `position: absolute !important; left: ${vx}px !important; top: ${vy}px !important; width: ${vw}px !important; height: ${vh}px !important; max-width: none !important; max-height: none !important; object-fit: fill !important; display: block !important; pointer-events: none !important; z-index: 0 !important; filter: none !important;`;

        const origSvgDisplay = svg.style.display;
        const origWrapperOverflow = wrapper.style.overflow;
        const origContentOverflow = contentDiv.style.overflow;
        const origContentFilter = contentDiv.style.filter;
        const origWrapperFilter = wrapper.style.filter;
        const origTargetFilter = wrapper.getAttribute('data-target-filter');

        wrapper.style.overflow = 'visible';
        contentDiv.style.overflow = 'visible';
        contentDiv.style.filter = 'none';
        wrapper.style.filter = 'none';
        wrapper.removeAttribute('data-target-filter');
        svg.style.display = 'none';
        contentDiv.insertBefore(img, contentDiv.firstChild);

        const restore = () => {
            if (img && img.parentNode) img.parentNode.removeChild(img);
            svg.style.display = origSvgDisplay;
            wrapper.style.overflow = origWrapperOverflow;
            contentDiv.style.overflow = origContentOverflow;
            contentDiv.style.filter = origContentFilter;
            wrapper.style.filter = origWrapperFilter;
            if (origTargetFilter !== null) wrapper.setAttribute('data-target-filter', origTargetFilter);
        };

        return { img, restore };
    }

    function changeShapeToLegacy(el, legacyShape) {
        if (!el || !el.getAttribute || !legacyShape || !legacyShape.markup) return false;
        if (el.getAttribute('data-type') !== 'shape') return false;
        const styleBefore = getShapeStyleState(el);
        const content = el.querySelector('.element-content') || el;
        let svg = content.querySelector('svg');
        const fill = legacyShape.initialFill !== undefined
            ? legacyShape.initialFill
            : (styleBefore.fillIsNone ? (el.dataset.prevShapeFill || resolveSchemeColor(3, '#3498DB')) : styleBefore.fill);
        const stroke = styleBefore.strokeIsNone ? (legacyShape.initialStrokeWidth ? resolveSchemeColor(0, '#2C3E50') : 'none') : styleBefore.stroke;
        const sw = stroke === 'none' ? 0 : (legacyShape.initialStrokeWidth !== undefined ? legacyShape.initialStrokeWidth : (styleBefore.strokeWidth || 2));
        const dashStr = computeDashArray(styleBefore.dashMode, Math.max(1, sw));

        el.removeAttribute('data-shape-id');
        el.removeAttribute('data-shape-adjusts');
        el.removeAttribute('data-shape-msospt');
        if (legacyShape.name) el.setAttribute('data-shape-name', String(legacyShape.name));
        else el.removeAttribute('data-shape-name');
        if (legacyShape.category) el.setAttribute('data-shape-category', String(legacyShape.category));
        else el.removeAttribute('data-shape-category');
        if (fill === 'none' || fill === 'transparent') {
            el.removeAttribute('data-scheme-fill');
        }
        el._activeShapeAdjustSpecIdx = 0;

        if (!svg) {
            content.querySelectorAll('div[style*="clip-path"]').forEach(d => d.remove());
            const svgString = `<svg preserveAspectRatio="none" viewBox="0 0 100 100" style="width:100%; height:100%; overflow:visible; position:absolute; top:0; left:0;"><g class="shape-path" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" stroke-miterlimit="4"${dashStr ? ` stroke-dasharray="${dashStr}"` : ''}>${legacyShape.markup}</g></svg>`;
            content.insertAdjacentHTML('afterbegin', svgString);
        } else {
            svg.setAttribute('preserveAspectRatio', 'none');
            svg.setAttribute('viewBox', '0 0 100 100');
            let shapeGroup = svg.querySelector('.shape-path') || svg.querySelector('g');
            if (!shapeGroup) {
                const defs = svg.querySelector('defs');
                const defsHtml = defs ? defs.outerHTML : '';
                svg.innerHTML = `${defsHtml}<g class="shape-path" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round" stroke-miterlimit="4"${dashStr ? ` stroke-dasharray="${dashStr}"` : ''}>${legacyShape.markup}</g>`;
            } else {
                shapeGroup.classList.add('shape-path');
                shapeGroup.removeAttribute('vector-effect');
                shapeGroup.setAttribute('fill', fill);
                shapeGroup.setAttribute('stroke', stroke);
                shapeGroup.setAttribute('stroke-width', String(sw));
                shapeGroup.setAttribute('stroke-linejoin', 'round');
                shapeGroup.setAttribute('stroke-miterlimit', '4');
                if (dashStr) shapeGroup.setAttribute('stroke-dasharray', dashStr);
                else shapeGroup.removeAttribute('stroke-dasharray');
                shapeGroup.innerHTML = legacyShape.markup;
            }
        }

        if (typeof window.applySingleElementScheme === 'function' && typeof state !== 'undefined' && state.currentScheme) {
            window.applySingleElementScheme(el, state.currentScheme);
        }
        if (typeof window.renderSelectionOverlays === 'function') {
            window.renderSelectionOverlays();
        }
        if (typeof window.ContextRibbonSystem !== 'undefined' && typeof window.ContextRibbonSystem.updateTabs === 'function') {
            window.ContextRibbonSystem.updateTabs(el);
        }
        if (typeof window.updateThumbnails === 'function') {
            window.updateThumbnails();
        }
        if (typeof window.pushHistory === 'function') {
            window.pushHistory();
        }
        return true;
    }

    function resolveCssVarToken(rawVal, computedStyle, fallbackColor, rootComputedStyle) {
        if (!rawVal || !String(rawVal).includes('var(')) return rawVal;
        const m = String(rawVal).match(/var\(\s*(--[a-zA-Z0-9_-]+)/);
        if (m) {
            if (computedStyle) {
                const resolved = computedStyle.getPropertyValue(m[1]).trim();
                if (resolved && !resolved.includes('var(')) return resolved;
            }
            if (rootComputedStyle) {
                const rootResolved = rootComputedStyle.getPropertyValue(m[1]).trim();
                if (rootResolved && !rootResolved.includes('var(')) return rootResolved;
            }
        }
        if (String(rawVal).includes('--ui-theme-dark')) return resolveSchemeColor(0, fallbackColor || '#2C3E50');
        return resolveSchemeColor(3, fallbackColor || '#3498DB');
    }

    function encodeUtf8Base64(str) {
        try {
            if (typeof TextEncoder === 'function') {
                const bytes = new TextEncoder().encode(str);
                let bin = '';
                for (let i = 0; i < bytes.length; i++) {
                    bin += String.fromCharCode(bytes[i]);
                }
                return btoa(bin);
            }
        } catch (_) {}
        return btoa(unescape(encodeURIComponent(str)));
    }

    function buildBakedSvgData(targetEl, scaleFactor = 4.0) {
        if (!targetEl || !targetEl.querySelector) return null;

        const wrapper = targetEl.hasAttribute('data-shape-id')
            ? targetEl
            : (targetEl.closest('[data-shape-id]') || targetEl);
        if (!wrapper || !wrapper.hasAttribute('data-shape-id')) return null;

        const contentDiv = wrapper.querySelector('.element-content') || wrapper;
        const svg = contentDiv.querySelector('svg');
        if (!svg) return null;

        const shapeId = wrapper.getAttribute('data-shape-id') || '';
        const spec = getShape(shapeId);
        let w = parseFloat(wrapper.style && wrapper.style.width) || wrapper.offsetWidth || 0;
        let h = parseFloat(wrapper.style && wrapper.style.height) || wrapper.offsetHeight || 0;
        if ((!w || !h) && svg.getAttribute('viewBox')) {
            const vb = svg.getAttribute('viewBox').trim().split(/[\s,]+/);
            if (vb.length >= 4) {
                w = w || parseFloat(vb[2]) || 120;
                h = h || parseFloat(vb[3]) || 100;
            }
        }
        w = Math.max(4, w || (spec && spec.defaultSize ? spec.defaultSize.w : 120));
        h = Math.max(4, h || (spec && spec.defaultSize ? spec.defaultSize.h : 100));

        const doc = wrapper.ownerDocument || document;
        const win = doc.defaultView || (typeof window !== 'undefined' ? window : null);
        let computed = null;
        let rootComputed = null;
        try {
            if (win && typeof win.getComputedStyle === 'function') {
                computed = win.getComputedStyle(wrapper);
                if (doc.documentElement) rootComputed = win.getComputedStyle(doc.documentElement);
            }
        } catch (_) {}

        const st = getShapeStyleState(wrapper);
        const sw = st.strokeIsNone ? 0 : Math.max(0, st.strokeWidth);
        const hasStroke = !st.strokeIsNone && sw > 0;

        let filterStr = '';
        if (contentDiv.style && contentDiv.style.filter) filterStr = contentDiv.style.filter;
        if (!filterStr && wrapper.style && wrapper.style.filter) filterStr = wrapper.style.filter;
        if (!filterStr && svg.style && svg.style.filter) filterStr = svg.style.filter;
        if (!filterStr && computed && computed.filter && computed.filter !== 'none') filterStr = computed.filter;

        let shadowColor = '';
        let shadowOx = 0;
        let shadowOy = 0;
        let shadowBlur = 0;
        let hasShadow = false;
        if (filterStr && filterStr.includes('drop-shadow')) {
            const m = filterStr.match(/drop-shadow\(\s*(?:(rgba?\([^)]+\)|#[0-9a-fA-F]{3,8}|[a-z]+)\s+)?([-\d.]+)px\s+([-\d.]+)px(?:\s+([-\d.]+)px)?(?:\s+(rgba?\([^)]+\)|#[0-9a-fA-F]{3,8}|[a-z]+))?\s*\)/i);
            if (m) {
                shadowColor = m[1] || m[5] || 'rgba(0,0,0,0.45)';
                shadowOx = parseFloat(m[2]) || 0;
                shadowOy = parseFloat(m[3]) || 0;
                shadowBlur = m[4] !== undefined ? parseFloat(m[4]) : 0;
                hasShadow = true;
            }
        }

        let minX = 0;
        let minY = 0;
        let maxX = w;
        let maxY = h;
        if (shapeId.startsWith('callout-') && spec) {
            const adjs = parseAdjusts(wrapper.getAttribute('data-shape-adjusts'), spec.defaults);
            if (adjs.length >= 2) {
                const tx = clamp(adjs[adjs.length - 2], -1.5, 2.5) * w;
                const ty = clamp(adjs[adjs.length - 1], -1.5, 2.5) * h;
                minX = Math.min(minX, tx);
                minY = Math.min(minY, ty);
                maxX = Math.max(maxX, tx);
                maxY = Math.max(maxY, ty);
            }
        }

        const isConn = wrapper.getAttribute('data-shape-connector') === '1' || (spec && spec.isConnector);
        const arrowPad = isConn ? Math.ceil(sw * 3.8 + 12) : 0;
        const strokePad = hasStroke ? Math.ceil(sw * 2.2 + 8) : 4;
        const shadowPad = hasShadow ? Math.ceil(shadowBlur * 3.5 + Math.max(Math.abs(shadowOx), Math.abs(shadowOy)) + strokePad + 16) : 0;
        const pad = Math.max(strokePad, shadowPad, arrowPad);

        const vx = Math.floor(minX - pad);
        const vy = Math.floor(minY - pad);
        const vw = Math.max(16, Math.ceil((maxX - minX) + pad * 2));
        const vh = Math.max(16, Math.ceil((maxY - minY) + pad * 2));

        const baseScale = (scaleFactor && !isNaN(scaleFactor)) ? parseFloat(scaleFactor) : 4.0;
        const effScale = Math.max(1, Math.min(baseScale, 4096 / Math.max(vw, vh)));
        const targetW = Math.max(16, Math.round(vw * effScale));
        const targetH = Math.max(16, Math.round(vh * effScale));

        const clonedSvg = svg.cloneNode(true);
        clonedSvg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        clonedSvg.setAttribute('viewBox', `${vx} ${vy} ${vw} ${vh}`);
        clonedSvg.setAttribute('width', String(targetW));
        clonedSvg.setAttribute('height', String(targetH));
        clonedSvg.setAttribute('preserveAspectRatio', 'none');
        clonedSvg.removeAttribute('style');
        clonedSvg.removeAttribute('vector-effect');
        clonedSvg.querySelectorAll('[vector-effect]').forEach(elNode => elNode.removeAttribute('vector-effect'));
        clonedSvg.querySelectorAll('[style]').forEach(elNode => {
            const stAttr = elNode.getAttribute('style') || '';
            if (/vector-effect/i.test(stAttr)) {
                const cleanedStyle = stAttr.replace(/vector-effect\s*:\s*[^;]+;?/gi, '').trim();
                if (cleanedStyle) elNode.setAttribute('style', cleanedStyle);
                else elNode.removeAttribute('style');
            }
        });
        const grp = clonedSvg.querySelector('.shape-path') || clonedSvg.querySelector('g');
        if (grp) {
            if (!grp.getAttribute('stroke-linejoin')) grp.setAttribute('stroke-linejoin', 'round');
            if (!grp.getAttribute('stroke-miterlimit')) grp.setAttribute('stroke-miterlimit', '4');
        }
        clonedSvg.querySelectorAll('[fill], [stroke]').forEach(elNode => {
            const fAttr = elNode.getAttribute('fill');
            if (fAttr && fAttr.includes('var(')) {
                elNode.setAttribute('fill', resolveCssVarToken(fAttr, computed, '#3498DB', rootComputed));
            }
            const sAttr = elNode.getAttribute('stroke');
            if (sAttr && sAttr.includes('var(')) {
                elNode.setAttribute('stroke', resolveCssVarToken(sAttr, computed, '#2C3E50', rootComputed));
            }
        });

        let svgText = '';
        try {
            if (typeof XMLSerializer === 'function') {
                svgText = new XMLSerializer().serializeToString(clonedSvg);
            } else {
                svgText = clonedSvg.outerHTML || '';
            }
        } catch (err) {
            console.warn('[AutoShapes] SVG serialize failed in bakeAutoShapeForPrint:', err);
            return null;
        }
        svgText = svgText.replace(/\s+vector-effect\s*=\s*(["'])[^"']*\1/gi, '');
        return {
            svgText,
            vx,
            vy,
            vw,
            vh,
            effScale,
            targetW,
            targetH,
            hasShadow,
            shadowColor,
            shadowOx,
            shadowOy,
            shadowBlur,
            shapeId,
            spec,
            wrapper,
            contentDiv,
            svg
        };
    }

    async function bakeAutoShapeForPrint(targetEl, scaleFactor = 4.0) {
        if (!targetEl || !targetEl.querySelector) return null;
        const existingImg = targetEl.querySelector('img.autoshape-baked-img');
        if (existingImg) return { img: existingImg, restore() {} };

        const data = buildBakedSvgData(targetEl, scaleFactor);
        if (!data) return null;

        const {
            svgText, vx, vy, vw, vh, effScale, targetW, targetH,
            hasShadow, shadowColor, shadowOx, shadowOy, shadowBlur,
            shapeId, spec, wrapper, contentDiv, svg
        } = data;

        const doc = wrapper.ownerDocument || document;
        const svgDataUrl = 'data:image/svg+xml;base64,' + encodeUtf8Base64(svgText);

        const loadedImg = await new Promise((resolve) => {
            const probe = new Image();
            probe.onload = () => resolve(probe);
            probe.onerror = () => resolve(null);
            probe.src = svgDataUrl;
        });
        if (!loadedImg) return null;

        const canvas = doc.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return null;

        if (hasShadow && (shadowBlur > 0 || shadowOx !== 0 || shadowOy !== 0)) {
            const off = doc.createElement('canvas');
            off.width = targetW;
            off.height = targetH;
            const octx = off.getContext('2d');
            if (octx) {
                octx.drawImage(loadedImg, 0, 0, targetW, targetH);
                ctx.save();
                ctx.filter = `drop-shadow(${shadowOx * effScale}px ${shadowOy * effScale}px ${shadowBlur * effScale}px ${shadowColor})`;
                ctx.drawImage(off, 0, 0);
                ctx.restore();
            } else {
                ctx.drawImage(loadedImg, 0, 0, targetW, targetH);
            }
        } else {
            ctx.drawImage(loadedImg, 0, 0, targetW, targetH);
        }

        const pngUrl = canvas.toDataURL('image/png');
        const img = doc.createElement('img');
        img.className = 'autoshape-baked-img';
        img.src = pngUrl;
        img.alt = spec ? spec.name : 'AutoShape';
        img.setAttribute('data-shape-id', shapeId);
        img.style.cssText = `position: absolute !important; left: ${vx}px !important; top: ${vy}px !important; width: ${vw}px !important; height: ${vh}px !important; max-width: none !important; max-height: none !important; object-fit: fill !important; display: block !important; pointer-events: none !important; z-index: 0 !important; filter: none !important;`;

        const origSvgDisplay = svg.style.display;
        const origWrapperOverflow = wrapper.style.overflow;
        const origContentOverflow = contentDiv.style.overflow;
        const origContentFilter = contentDiv.style.filter;
        const origWrapperFilter = wrapper.style.filter;
        const origTargetFilter = wrapper.getAttribute('data-target-filter');

        wrapper.style.overflow = 'visible';
        contentDiv.style.overflow = 'visible';
        contentDiv.style.filter = 'none';
        wrapper.style.filter = 'none';
        wrapper.removeAttribute('data-target-filter');
        svg.style.display = 'none';
        contentDiv.insertBefore(img, contentDiv.firstChild);

        const restore = () => {
            if (img && img.parentNode) img.parentNode.removeChild(img);
            svg.style.display = origSvgDisplay;
            wrapper.style.overflow = origWrapperOverflow;
            contentDiv.style.overflow = origContentOverflow;
            contentDiv.style.filter = origContentFilter;
            wrapper.style.filter = origWrapperFilter;
            if (origTargetFilter !== null) wrapper.setAttribute('data-target-filter', origTargetFilter);
        };

        return { img, restore };
    }

    window.AutoShapes = {
        CATEGORIES,
        getShape,
        getAllShapes,
        getShapesByCategory,
        getAdjusts,
        setAdjusts,
        getAdjustSpecs,
        setAdjustValue,
        resetAdjustSpec,
        getHandlesForElement,
        applyHandleForElement,
        resetHandleToDefault,
        isConnectorElement,
        ensureElementUid,
        getElementAnchorPoints,
        findSnapAnchor,
        renderSnapAnchorsOverlay,
        clearSnapAnchorsOverlay,
        getConnectorEndpointsLocal,
        getConnectorEndpointsWorld,
        setConnectorEndpointsWorld,
        bindConnectorEndpoint,
        getConnectorArrowheads,
        setConnectorArrowhead,
        updateConnectedConnectors,
        getTextRect,
        syncShapeTextBounds,
        getShapeStyleState,
        setShapeFill,
        setShapeOutline,
        setShapeStrokeWidth,
        setShapeDash,
        getDefaultShapeStyle,
        saveDefaultShapeStyle,
        applyDefaultShapeStyleToElement,
        buildSvgMarkup,
        buildPreviewSvg,
        getRecentIds,
        recordRecentId,
        insertShape,
        changeShape,
        changeShapeToLegacy,
        fromMsospt,
        buildBakedSvgData,
        bakeForPrint: bakeAutoShapeForPrint,
        isDrawingMode: function() {
            return !!(window.ShapeDrawMode && typeof window.ShapeDrawMode.isActive === 'function' && window.ShapeDrawMode.isActive());
        },
        refresh
    };
    window.refreshAutoShape = refresh;
    window.bakeAutoShapeForPrint = bakeAutoShapeForPrint;
    window.setShapeFill = setShapeFill;
    window.setShapeOutline = setShapeOutline;
    window.setShapeStrokeWidth = setShapeStrokeWidth;
    window.setShapeDash = setShapeDash;
})();
