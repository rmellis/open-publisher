/**
 * OpenPublisher - 3D Perspective & Warp Studio (v5.32.11)
 * Beginner-friendly, zero-dependency projective 3D tilt and 4-corner perspective warp studio
 * for pictures, powered by a WebGL1 inverse-homography fragment shader with automatic
 * Canvas2D projective mesh fallback, source-space SDF rounded corners, optional 3D card edge,
 * soft drop shadow, and session non-destructive re-editing.
 */
(function(window) {
    'use strict';

    const STAGE_W = 516;
    const STAGE_H = 420;
    const MAX_BAKE_DIM = 1600;
    const MIN_BAKE_DIM = 600;
    const MAX_SESSION_ORIG_CACHE = 24;

    // Session-scoped LRU cache for original unwarped images (prevents OPImagePool pruning from dropping active warp originals)
    const _sessionOrigMap = new Map();
    let _sessionOrigSeq = 0;

    function tr(text) {
        if (window.OPI18n && typeof window.OPI18n.t === 'function') {
            return window.OPI18n.t(text);
        }
        return text;
    }

    function storeOriginalImage(src) {
        if (!src) return '';
        let id = '';
        if (window.OPImagePool && typeof window.OPImagePool.intern === 'function') {
            try {
                id = window.OPImagePool.intern(src) || '';
            } catch (_) {}
        }
        if (!id || id === src) {
            for (const [k, v] of _sessionOrigMap.entries()) {
                if (v === src) return k;
            }
            id = 'opwarp://orig-' + (++_sessionOrigSeq) + '-' + Date.now().toString(36);
        }
        if (_sessionOrigMap.has(id)) _sessionOrigMap.delete(id);
        _sessionOrigMap.set(id, src);
        while (_sessionOrigMap.size > MAX_SESSION_ORIG_CACHE) {
            const oldestKey = _sessionOrigMap.keys().next().value;
            _sessionOrigMap.delete(oldestKey);
        }
        return id;
    }

    function resolveOriginalImage(id) {
        if (!id) return '';
        if (_sessionOrigMap.has(id)) {
            const val = _sessionOrigMap.get(id);
            _sessionOrigMap.delete(id);
            _sessionOrigMap.set(id, val);
            return val;
        }
        if (window.OPImagePool && typeof window.OPImagePool.resolve === 'function') {
            try {
                const resolved = window.OPImagePool.resolve(id);
                if (resolved && resolved !== id) return resolved;
            } catch (_) {}
        }
        return '';
    }

    // =========================================================================
    // 1. EXACT PROJECTIVE HOMOGRAPHY & 3D TILT MATH
    // =========================================================================

    function solveLinear8x8(A, b) {
        const n = 8;
        const M = A.map((row, i) => row.concat([b[i]]));
        for (let col = 0; col < n; col++) {
            let maxRow = col;
            let maxVal = Math.abs(M[col][col]);
            for (let row = col + 1; row < n; row++) {
                const val = Math.abs(M[row][col]);
                if (val > maxVal) {
                    maxVal = val;
                    maxRow = row;
                }
            }
            if (maxVal < 1e-10) return null;
            if (maxRow !== col) {
                const tmp = M[col];
                M[col] = M[maxRow];
                M[maxRow] = tmp;
            }
            const pivot = M[col][col];
            for (let j = col; j <= n; j++) M[col][j] /= pivot;
            for (let row = 0; row < n; row++) {
                if (row === col) continue;
                const factor = M[row][col];
                if (Math.abs(factor) < 1e-12) continue;
                for (let j = col; j <= n; j++) {
                    M[row][j] -= factor * M[col][j];
                }
            }
        }
        return M.map(row => row[n]);
    }

    // Maps unit square [(0,0), (1,0), (1,1), (0,1)] -> [TL, TR, BR, BL]
    function computeUnitSquareToQuad(quad) {
        const src = [[0, 0], [1, 0], [1, 1], [0, 1]];
        const A = [];
        const b = [];
        for (let i = 0; i < 4; i++) {
            const u = src[i][0];
            const v = src[i][1];
            const x = quad[i].x;
            const y = quad[i].y;
            A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]);
            b.push(x);
            A.push([0, 0, 0, u, v, 1, -u * y, -v * y]);
            b.push(y);
        }
        const h = solveLinear8x8(A, b);
        if (!h) return null;
        return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
    }

    function invert3x3(m) {
        const a = m[0], b = m[1], c = m[2];
        const d = m[3], e = m[4], f = m[5];
        const g = m[6], h = m[7], i = m[8];
        const A = e * i - f * h;
        const B = -(d * i - f * g);
        const C = d * h - e * g;
        const D = -(b * i - c * h);
        const E = a * i - c * g;
        const F = -(a * h - b * g);
        const G = b * f - c * e;
        const H = -(a * f - c * d);
        const I = a * e - b * d;
        const det = a * A + b * B + c * C;
        if (Math.abs(det) < 1e-12) return null;
        const invDet = 1 / det;
        return [
            A * invDet, D * invDet, G * invDet,
            B * invDet, E * invDet, H * invDet,
            C * invDet, F * invDet, I * invDet
        ];
    }

    function applyHomography(H, u, v) {
        const w = H[6] * u + H[7] * v + H[8];
        if (Math.abs(w) < 1e-9) return { x: 0, y: 0 };
        return {
            x: (H[0] * u + H[1] * v + H[2]) / w,
            y: (H[3] * u + H[4] * v + H[5]) / w
        };
    }

    function isConvexQuad(pts, minArea = 225) {
        if (!pts || pts.length !== 4) return false;
        let area2 = 0;
        let sign = 0;
        for (let i = 0; i < 4; i++) {
            const p0 = pts[i];
            const p1 = pts[(i + 1) % 4];
            const p2 = pts[(i + 2) % 4];
            area2 += p0.x * p1.y - p1.x * p0.y;
            const dx1 = p1.x - p0.x;
            const dy1 = p1.y - p0.y;
            const dx2 = p2.x - p1.x;
            const dy2 = p2.y - p1.y;
            const cross = dx1 * dy2 - dy1 * dx2;
            if (Math.abs(cross) < 1e-3) return false;
            const s = cross > 0 ? 1 : -1;
            if (sign === 0) sign = s;
            else if (sign !== s) return false;
        }
        // Require positive clockwise winding in screen space (TL -> TR -> BR -> BL) and non-degenerate area
        return sign > 0 && Math.abs(area2) * 0.5 >= minArea;
    }

    function getFlatStageQuad(imgAspect, stageW, stageH) {
        const maxW = stageW * 0.68;
        const maxH = stageH * 0.68;
        let w = maxW;
        let h = w / imgAspect;
        if (h > maxH) {
            h = maxH;
            w = h * imgAspect;
        }
        const left = (stageW - w) / 2;
        const top = (stageH - h) / 2;
        return [
            { x: left, y: top },
            { x: left + w, y: top },
            { x: left + w, y: top + h },
            { x: left, y: top + h }
        ];
    }

    // Computes projected 4 corners [TL, TR, BR, BL] in stage coordinates from 3D angles + depth
    function computeTiltStageQuad(imgAspect, yawDeg, pitchDeg, rollDeg, depthPct, stageW, stageH) {
        const flat = getFlatStageQuad(imgAspect, stageW, stageH);
        const flatW = flat[1].x - flat[0].x;
        const flatH = flat[2].y - flat[1].y;
        const halfW = flatW / 2;
        const halfH = flatH / 2;
        const maxDim = Math.max(flatW, flatH);

        const yaw = (yawDeg * Math.PI) / 180;
        const pitch = (pitchDeg * Math.PI) / 180;
        const roll = (rollDeg * Math.PI) / 180;

        const cy = Math.cos(yaw), sy = Math.sin(yaw);
        const cx = Math.cos(pitch), sx = Math.sin(pitch);
        const cz = Math.cos(roll), sz = Math.sin(roll);

        const clampedDepth = Math.max(20, Math.min(100, depthPct));
        const camDist = maxDim * (4.35 - (clampedDepth / 100) * 3.0);

        const localCorners = [
            { x: -halfW, y: -halfH, z: 0 },
            { x: halfW, y: -halfH, z: 0 },
            { x: halfW, y: halfH, z: 0 },
            { x: -halfW, y: halfH, z: 0 }
        ];

        const proj = localCorners.map(pt => {
            // 1. rotateY(yaw)
            const x1 = pt.x * cy + pt.z * sy;
            const y1 = pt.y;
            const z1 = -pt.x * sy + pt.z * cy;
            // 2. rotateX(pitch)
            const x2 = x1;
            const y2 = y1 * cx - z1 * sx;
            const z2 = y1 * sx + z1 * cx;
            // 3. rotateZ(roll)
            const x3 = x2 * cz - y2 * sz;
            const y3 = x2 * sz + y2 * cz;
            const z3 = z2;

            const denom = Math.max(maxDim * 0.35, camDist - z3);
            const scale = camDist / denom;
            return { x: x3 * scale, y: y3 * scale, z: z3 };
        });

        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const p of proj) {
            if (p.x < minX) minX = p.x;
            if (p.x > maxX) maxX = p.x;
            if (p.y < minY) minY = p.y;
            if (p.y > maxY) maxY = p.y;
        }
        const bw = Math.max(1, maxX - minX);
        const bh = Math.max(1, maxY - minY);
        const fitW = stageW * 0.78;
        const fitH = stageH * 0.78;
        const fitScale = Math.min(1.0, fitW / bw, fitH / bh);

        const centerX = (minX + maxX) / 2;
        const centerY = (minY + maxY) / 2;
        const stageCX = stageW / 2;
        const stageCY = stageH / 2;

        return proj.map(p => ({
            x: stageCX + (p.x - centerX) * fitScale,
            y: stageCY + (p.y - centerY) * fitScale
        }));
    }

    // Build perimeter points of a rounded rectangle in UV [0..1] space and project through H
    function buildProjectedRoundedPolygon(H, radiusPx, srcW, srcH) {
        const r = Math.max(0, Math.min(radiusPx, Math.min(srcW, srcH) * 0.48));
        const ptsUV = [];
        if (r < 0.5) {
            ptsUV.push([0, 0], [1, 0], [1, 1], [0, 1]);
        } else {
            const rx = r / srcW;
            const ry = r / srcH;
            const segs = 10;
            const corners = [
                { cx: rx, cy: ry, a0: Math.PI, a1: Math.PI * 1.5 },
                { cx: 1 - rx, cy: ry, a0: Math.PI * 1.5, a1: Math.PI * 2 },
                { cx: 1 - rx, cy: 1 - ry, a0: 0, a1: Math.PI * 0.5 },
                { cx: rx, cy: 1 - ry, a0: Math.PI * 0.5, a1: Math.PI }
            ];
            for (const c of corners) {
                for (let i = 0; i <= segs; i++) {
                    const a = c.a0 + ((c.a1 - c.a0) * i) / segs;
                    ptsUV.push([c.cx + rx * Math.cos(a), c.cy + ry * Math.sin(a)]);
                }
            }
        }
        return ptsUV.map(([u, v]) => applyHomography(H, u, v));
    }

    function tracePolygon(ctx, pts, ox = 0, oy = 0) {
        if (!pts || pts.length < 3) return;
        ctx.beginPath();
        ctx.moveTo(pts[0].x + ox, pts[0].y + oy);
        for (let i = 1; i < pts.length; i++) {
            ctx.lineTo(pts[i].x + ox, pts[i].y + oy);
        }
        ctx.closePath();
    }

    // =========================================================================
    // 2. WEBGL1 INVERSE-HOMOGRAPHY RENDERER + CANVAS2D FALLBACK
    // =========================================================================

    const VERT_SRC = `
        attribute vec2 aPos;
        uniform vec2 uResolution;
        varying vec2 vPixelPos;
        void main() {
            vec2 clip = vec2(aPos.x * 2.0 - 1.0, 1.0 - aPos.y * 2.0);
            vPixelPos = aPos * uResolution;
            gl_Position = vec4(clip, 0.0, 1.0);
        }
    `;

    const FRAG_SRC = `
        precision highp float;
        uniform sampler2D uTex;
        uniform mat3 uInvH;
        uniform vec2 uSrcSize;
        uniform float uRadius;
        varying vec2 vPixelPos;

        void main() {
            vec3 p = uInvH * vec3(vPixelPos, 1.0);
            if (p.z <= 0.00001) {
                gl_FragColor = vec4(0.0);
                return;
            }
            vec2 uv = p.xy / p.z;
            if (uv.x < -0.05 || uv.x > 1.05 || uv.y < -0.05 || uv.y > 1.05) {
                gl_FragColor = vec4(0.0);
                return;
            }

            // Analytical per-pixel Jacobian for crisp anti-aliased edges without WebGL extensions
            vec3 px1 = p + uInvH[0];
            vec3 py1 = p + uInvH[1];
            vec2 uvX = px1.xy / max(0.00001, px1.z);
            vec2 uvY = py1.xy / max(0.00001, py1.z);
            vec2 duv = max(vec2(0.00002), abs(uvX - uv) + abs(uvY - uv));

            float r = clamp(uRadius, 0.0, min(uSrcSize.x, uSrcSize.y) * 0.48);
            vec2 q = (uv - 0.5) * uSrcSize;
            vec2 b = 0.5 * uSrcSize - vec2(r);
            vec2 d = abs(q) - b;
            float sdf = length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r;
            float aa = max(0.75, length(duv * uSrcSize) * 0.65);
            float mask = 1.0 - smoothstep(-aa, aa, sdf);

            if (mask <= 0.001) {
                gl_FragColor = vec4(0.0);
                return;
            }

            vec4 texCol = texture2D(uTex, clamp(uv, 0.0, 1.0));
            float outA = texCol.a * mask;
            gl_FragColor = vec4(texCol.rgb * outA, outA);
        }
    `;

    function createWebGLWarpRenderer() {
        const canvas = document.createElement('canvas');
        const gl = canvas.getContext('webgl', {
            alpha: true,
            antialias: true,
            premultipliedAlpha: true,
            preserveDrawingBuffer: true
        }) || canvas.getContext('experimental-webgl', {
            alpha: true,
            antialias: true,
            premultipliedAlpha: true,
            preserveDrawingBuffer: true
        });
        if (!gl) return null;

        try {
            if (gl.isContextLost && gl.isContextLost()) return null;
            if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
                return null;
            }
        } catch (_) {
            return null;
        }

        function compile(type, src) {
            const sh = gl.createShader(type);
            gl.shaderSource(sh, src);
            gl.compileShader(sh);
            if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
                gl.deleteShader(sh);
                return null;
            }
            return sh;
        }

        const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
        const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
        if (!vs || !fs) return null;

        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
            gl.deleteProgram(prog);
            return null;
        }

        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([
            0, 0, 1, 0, 0, 1,
            0, 1, 1, 0, 1, 1
        ]), gl.STATIC_DRAW);

        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

        const locs = {
            aPos: gl.getAttribLocation(prog, 'aPos'),
            uResolution: gl.getUniformLocation(prog, 'uResolution'),
            uInvH: gl.getUniformLocation(prog, 'uInvH'),
            uSrcSize: gl.getUniformLocation(prog, 'uSrcSize'),
            uRadius: gl.getUniformLocation(prog, 'uRadius'),
            uTex: gl.getUniformLocation(prog, 'uTex')
        };

        let uploadedImg = null;

        return {
            canvas,
            _failed: false,
            _verified: false,
            uploadImage(imgEl) {
                if (!imgEl || (gl.isContextLost && gl.isContextLost())) return false;
                if (uploadedImg === imgEl) return true;
                try {
                    while (gl.getError() !== gl.NO_ERROR) {}
                    gl.bindTexture(gl.TEXTURE_2D, tex);
                    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
                    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
                    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, imgEl);
                    const err = gl.getError();
                    if (err !== gl.NO_ERROR) {
                        uploadedImg = null;
                        return false;
                    }
                    uploadedImg = imgEl;
                    return true;
                } catch (_) {
                    uploadedImg = null;
                    return false;
                }
            },
            render(outW, outH, invH, srcW, srcH, radiusPx) {
                if (gl.isContextLost && gl.isContextLost()) return null;
                try {
                    while (gl.getError() !== gl.NO_ERROR) {}
                    if (canvas.width !== outW || canvas.height !== outH) {
                        canvas.width = outW;
                        canvas.height = outH;
                    }
                    gl.viewport(0, 0, outW, outH);
                    gl.clearColor(0, 0, 0, 0);
                    gl.clear(gl.COLOR_BUFFER_BIT);
                    gl.useProgram(prog);
                    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
                    gl.enableVertexAttribArray(locs.aPos);
                    gl.vertexAttribPointer(locs.aPos, 2, gl.FLOAT, false, 0, 0);

                    gl.activeTexture(gl.TEXTURE0);
                    gl.bindTexture(gl.TEXTURE_2D, tex);
                    gl.uniform1i(locs.uTex, 0);
                    gl.uniform2f(locs.uResolution, outW, outH);
                    gl.uniform2f(locs.uSrcSize, srcW, srcH);
                    gl.uniform1f(locs.uRadius, radiusPx);

                    // Column-major transpose for WebGL1 uniformMatrix3fv
                    const colMajor = new Float32Array([
                        invH[0], invH[3], invH[6],
                        invH[1], invH[4], invH[7],
                        invH[2], invH[5], invH[8]
                    ]);
                    gl.uniformMatrix3fv(locs.uInvH, false, colMajor);
                    gl.drawArrays(gl.TRIANGLES, 0, 6);
                    gl.flush();
                    const err = gl.getError();
                    if (err !== gl.NO_ERROR) return null;
                    return canvas;
                } catch (_) {
                    return null;
                }
            },
            destroy() {
                try {
                    gl.deleteTexture(tex);
                    gl.deleteBuffer(buf);
                    gl.deleteProgram(prog);
                    gl.deleteShader(vs);
                    gl.deleteShader(fs);
                    const ext = gl.getExtension('WEBGL_lose_context');
                    if (ext) ext.loseContext();
                } catch (_) {}
            }
        };
    }

    // Subdivided projective triangle mesh fallback when WebGL1 is unavailable
    function drawTexturedTriangle(ctx, img, sx0, sy0, sx1, sy1, sx2, sy2, dx0, dy0, dx1, dy1, dx2, dy2) {
        const denom = (sx0 * (sy1 - sy2) + sx1 * (sy2 - sy0) + sx2 * (sy0 - sy1));
        if (Math.abs(denom) < 1e-6) return;
        const m11 = (dx0 * (sy1 - sy2) + dx1 * (sy2 - sy0) + dx2 * (sy0 - sy1)) / denom;
        const m12 = (dx0 * (sx2 - sx1) + dx1 * (sx0 - sx2) + dx2 * (sx1 - sx0)) / denom;
        const m13 = (dx0 * (sx1 * sy2 - sx2 * sy1) + dx1 * (sx2 * sy0 - sx0 * sy2) + dx2 * (sx0 * sy1 - sx1 * sy0)) / denom;
        const m21 = (dy0 * (sy1 - sy2) + dy1 * (sy2 - sy0) + dy2 * (sy0 - sy1)) / denom;
        const m22 = (dy0 * (sx2 - sx1) + dy1 * (sx0 - sx2) + dy2 * (sx1 - sx0)) / denom;
        const m23 = (dy0 * (sx1 * sy2 - sx2 * sy1) + dy1 * (sx2 * sy0 - sx0 * sy2) + dy2 * (sx0 * sy1 - sx1 * sy0)) / denom;

        // Tiny outward expansion from triangle centroid eliminates sub-pixel hairline seams
        const cx = (dx0 + dx1 + dx2) / 3;
        const cy = (dy0 + dy1 + dy2) / 3;
        const expand = (px, py) => {
            const vx = px - cx;
            const vy = py - cy;
            const len = Math.hypot(vx, vy) || 1;
            return [px + (vx / len) * 0.45, py + (vy / len) * 0.45];
        };
        const [e0x, e0y] = expand(dx0, dy0);
        const [e1x, e1y] = expand(dx1, dy1);
        const [e2x, e2y] = expand(dx2, dy2);

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(e0x, e0y);
        ctx.lineTo(e1x, e1y);
        ctx.lineTo(e2x, e2y);
        ctx.closePath();
        ctx.clip();
        ctx.setTransform(m11, m21, m12, m22, m13, m23);
        ctx.drawImage(img, 0, 0);
        ctx.restore();
    }

    function renderProjectiveMesh2D(ctx, img, H, polyPts, subdiv = 16) {
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        ctx.save();
        if (polyPts && polyPts.length >= 3) {
            tracePolygon(ctx, polyPts);
            ctx.clip();
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        for (let gy = 0; gy < subdiv; gy++) {
            const v0 = gy / subdiv;
            const v1 = (gy + 1) / subdiv;
            for (let gx = 0; gx < subdiv; gx++) {
                const u0 = gx / subdiv;
                const u1 = (gx + 1) / subdiv;
                const p00 = applyHomography(H, u0, v0);
                const p10 = applyHomography(H, u1, v0);
                const p11 = applyHomography(H, u1, v1);
                const p01 = applyHomography(H, u0, v1);
                drawTexturedTriangle(
                    ctx, img,
                    u0 * iw, v0 * ih, u1 * iw, v0 * ih, u1 * iw, v1 * ih,
                    p00.x, p00.y, p10.x, p10.y, p11.x, p11.y
                );
                drawTexturedTriangle(
                    ctx, img,
                    u0 * iw, v0 * ih, u1 * iw, v1 * ih, u0 * iw, v1 * ih,
                    p00.x, p00.y, p11.x, p11.y, p01.x, p01.y
                );
            }
        }
        ctx.restore();
    }

    // Compute subtle 3D extrusion direction based on angle or quad perspective taper
    function getExtrusionVector(quad, mode, yawDeg, pitchDeg, unitScale) {
        const thickness = Math.max(4, Math.min(18, Math.round(7.5 * unitScale)));
        let dirX = 0;
        let dirY = 1;
        if (mode === 'tilt') {
            if (Math.abs(yawDeg) > 1.5 || Math.abs(pitchDeg) > 1.5) {
                dirX = yawDeg < 0 ? 0.85 : (yawDeg > 0 ? -0.85 : 0);
                dirY = pitchDeg >= 0 ? 0.65 : -0.45;
                if (Math.abs(yawDeg) <= 1.5) dirX = 0.25;
            }
        } else {
            const leftH = Math.hypot(quad[3].x - quad[0].x, quad[3].y - quad[0].y);
            const rightH = Math.hypot(quad[2].x - quad[1].x, quad[2].y - quad[1].y);
            const topW = Math.hypot(quad[1].x - quad[0].x, quad[1].y - quad[0].y);
            const botW = Math.hypot(quad[2].x - quad[3].x, quad[2].y - quad[3].y);
            dirX = rightH >= leftH ? 0.8 : -0.8;
            dirY = botW >= topW ? 0.65 : -0.5;
        }
        const len = Math.hypot(dirX, dirY) || 1;
        return {
            x: (dirX / len) * thickness,
            y: (dirY / len) * thickness
        };
    }

    function ensureScratchCanvas(holder, key, w, h) {
        if (!holder[key]) {
            holder[key] = document.createElement('canvas');
        }
        const c = holder[key];
        if (c.width !== w || c.height !== h) {
            c.width = w;
            c.height = h;
        }
        return c;
    }

    function disposeScratchPool(pool) {
        if (!pool) return;
        for (const key of ['frontCanvas', 'cardCanvas', 'tintCanvas']) {
            if (pool[key]) {
                try {
                    pool[key].width = 0;
                    pool[key].height = 0;
                } catch (_) {}
                pool[key] = null;
            }
        }
    }

    function hasVisibleQuadPixels(ctx, outW, outH, H) {
        const samples = [0.25, 0.5, 0.75];
        try {
            for (const v of samples) {
                for (const u of samples) {
                    const pt = applyHomography(H, u, v);
                    const px = Math.round(pt.x);
                    const py = Math.round(pt.y);
                    if (px < 0 || py < 0 || px >= outW || py >= outH) continue;
                    const alpha = ctx.getImageData(px, py, 1, 1).data[3];
                    if (alpha > 0) return true;
                }
            }
            return false;
        } catch (_) {
            // If pixel reads are blocked by browser policy, do not falsely reject rendered output
            return true;
        }
    }

    function checkCanvasHasVisiblePixels(canvas) {
        if (!canvas || canvas.width <= 0 || canvas.height <= 0) return false;
        try {
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (!ctx) return true;
            const steps = [0.15, 0.35, 0.5, 0.65, 0.85];
            for (const fy of steps) {
                const y = Math.min(canvas.height - 1, Math.max(0, Math.floor(canvas.height * fy)));
                for (const fx of steps) {
                    const x = Math.min(canvas.width - 1, Math.max(0, Math.floor(canvas.width * fx)));
                    if (ctx.getImageData(x, y, 1, 1).data[3] > 0) return true;
                }
            }
            return false;
        } catch (_) {
            return true;
        }
    }

    function trimCanvasToAlphaBounds(srcCanvas, marginPx = 2, alphaThreshold = 4) {
        const w = srcCanvas.width;
        const h = srcCanvas.height;
        if (w <= 0 || h <= 0) {
            return { canvas: srcCanvas, width: w, height: h, trimmed: false, empty: true };
        }
        const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
        if (!srcCtx) {
            return { canvas: srcCanvas, width: w, height: h, trimmed: false, empty: false };
        }
        let data;
        try {
            data = srcCtx.getImageData(0, 0, w, h).data;
        } catch (_) {
            return { canvas: srcCanvas, width: w, height: h, trimmed: false, empty: false };
        }
        let minX = w, minY = h, maxX = -1, maxY = -1;
        for (let y = 0; y < h; y++) {
            const rowOffset = y * w * 4;
            for (let x = 0; x < w; x++) {
                if (data[rowOffset + x * 4 + 3] >= alphaThreshold) {
                    if (x < minX) minX = x;
                    if (x > maxX) maxX = x;
                    if (y < minY) minY = y;
                    if (y > maxY) maxY = y;
                }
            }
        }
        if (maxX < minX || maxY < minY) {
            return { canvas: srcCanvas, width: w, height: h, trimmed: false, empty: true };
        }
        const x0 = Math.max(0, minX - marginPx);
        const y0 = Math.max(0, minY - marginPx);
        const x1 = Math.min(w - 1, maxX + marginPx);
        const y1 = Math.min(h - 1, maxY + marginPx);
        const cropW = Math.max(1, x1 - x0 + 1);
        const cropH = Math.max(1, y1 - y0 + 1);

        const outCanvas = document.createElement('canvas');
        outCanvas.width = cropW;
        outCanvas.height = cropH;
        const outCtx = outCanvas.getContext('2d');
        outCtx.drawImage(srcCanvas, x0, y0, cropW, cropH, 0, 0, cropW, cropH);
        return { canvas: outCanvas, width: cropW, height: cropH, trimmed: true, empty: false };
    }

    function setWarpDropShadow(el, contentEl, enabled, opts) {
        if (!el || !contentEl) return;
        const rawFilter = String(contentEl.style.filter || '');
        const strippedFilter = rawFilter
            .replace(/drop-shadow\((?:[^)(]+|\([^)(]*\))*\)/gi, '')
            .replace(/\bnone\b/gi, '')
            .replace(/\s+/g, ' ')
            .trim();

        if (enabled) {
            const scale = (opts && opts.pxPerStageUnit) ? opts.pxPerStageUnit : 1;
            const mode = (opts && opts.mode) || 'tilt';
            const yaw = (opts && Number.isFinite(opts.yaw)) ? opts.yaw : 0;
            const extrudeX = (opts && Number.isFinite(opts.extrudeStageX)) ? opts.extrudeStageX : 0;
            const extrudeY = (opts && Number.isFinite(opts.extrudeStageY)) ? opts.extrudeStageY : 0;

            const shOffX = Math.round(((mode === 'tilt' ? -yaw * 0.14 : 4) * scale) + extrudeX * scale * 0.55);
            const shOffY = Math.round((11 * scale) + Math.max(0, extrudeY * scale * 0.55));
            const blur = Math.max(5, Math.round(10 * scale));
            const dropStr = `drop-shadow(${shOffX}px ${shOffY}px ${blur}px rgba(15, 23, 42, 0.34))`;

            contentEl.style.filter = strippedFilter ? (strippedFilter + ' ' + dropStr) : dropStr;
            el.style.overflow = 'visible';
            contentEl.style.overflow = 'visible';
            el.setAttribute('data-warp-shadow', '1');
        } else {
            if (el.getAttribute('data-warp-shadow') === '1') {
                contentEl.style.filter = strippedFilter;
                el.removeAttribute('data-warp-shadow');
            }
        }
    }

    function renderCompositeWarp(ctx, outW, outH, img, quad, opts, glRenderer, scratchPool = null) {
        ctx.clearRect(0, 0, outW, outH);
        const H = computeUnitSquareToQuad(quad);
        if (!H) return;
        const invH = invert3x3(H);
        if (!invH) return;

        const iw = img.naturalWidth || img.width || 400;
        const ih = img.naturalHeight || img.height || 300;
        const minNative = Math.max(1, Math.min(iw, ih));
        const srcNormW = (iw / minNative) * 400;
        const srcNormH = (ih / minNative) * 400;
        const radiusPx = Math.max(0, Math.min(40, opts.radius || 0));

        const scaleUnit = opts.unitScale || 1;
        const extrude = opts.cardEdge
            ? getExtrusionVector(quad, opts.mode, opts.yaw, opts.pitch, scaleUnit)
            : { x: 0, y: 0 };

        const ownScratch = !scratchPool;
        const pool = scratchPool || {};

        try {
            // 1. Render warped front face first so exact source RGBA transparency + SDF rounded corners drive all downstream passes
            const frontCanvas = ensureScratchCanvas(pool, 'frontCanvas', outW, outH);
            const frontCtx = frontCanvas.getContext('2d', { willReadFrequently: true });
            frontCtx.clearRect(0, 0, outW, outH);

            let renderedViaWebGL = false;
            if (glRenderer && !glRenderer._failed) {
                try {
                    const uploaded = glRenderer.uploadImage(img);
                    const glCanvas = uploaded ? glRenderer.render(outW, outH, invH, srcNormW, srcNormH, radiusPx) : null;
                    if (glCanvas) {
                        frontCtx.drawImage(glCanvas, 0, 0);
                        const shouldProbe = !glRenderer._verified || Boolean(opts.verifyPixels);
                        if (shouldProbe && opts.sourceHasVisiblePixels !== false) {
                            if (hasVisibleQuadPixels(frontCtx, outW, outH, H)) {
                                glRenderer._verified = true;
                                renderedViaWebGL = true;
                            } else {
                                glRenderer._failed = true;
                                renderedViaWebGL = false;
                            }
                        } else {
                            renderedViaWebGL = true;
                        }
                    } else {
                        glRenderer._failed = true;
                    }
                } catch (_) {
                    glRenderer._failed = true;
                    renderedViaWebGL = false;
                }
            }

            if (!renderedViaWebGL) {
                frontCtx.clearRect(0, 0, outW, outH);
                const polyPts = buildProjectedRoundedPolygon(H, radiusPx, srcNormW, srcNormH);
                renderProjectiveMesh2D(frontCtx, img, H, polyPts, 16);
            }

            // 2. Build cardCanvas (alpha-masked extruded 3D card edge + front face)
            const cardCanvas = ensureScratchCanvas(pool, 'cardCanvas', outW, outH);
            const cardCtx = cardCanvas.getContext('2d');
            cardCtx.clearRect(0, 0, outW, outH);

            if (opts.cardEdge) {
                const tintCanvas = ensureScratchCanvas(pool, 'tintCanvas', outW, outH);
                const tintCtx = tintCanvas.getContext('2d');
                const steps = Math.max(6, Math.min(18, Math.ceil(Math.hypot(extrude.x, extrude.y))));

                const drawTintedSilhouette = (fillStyle, ox, oy) => {
                    tintCtx.globalCompositeOperation = 'source-over';
                    tintCtx.clearRect(0, 0, outW, outH);
                    tintCtx.drawImage(frontCanvas, 0, 0);
                    tintCtx.globalCompositeOperation = 'source-in';
                    tintCtx.fillStyle = fillStyle;
                    tintCtx.fillRect(0, 0, outW, outH);
                    tintCtx.globalCompositeOperation = 'source-over';
                    cardCtx.drawImage(tintCanvas, ox, oy);
                };

                for (let s = steps; s >= 1; s--) {
                    const t = s / steps;
                    const ox = extrude.x * t;
                    const oy = extrude.y * t;
                    const shade = Math.round(28 + (1 - t) * 48);
                    drawTintedSilhouette(`rgb(${shade}, ${shade + 9}, ${shade + 22})`, ox, oy);
                }

                // Subtle lighter bevel highlight near the front rim, masked strictly by frontCanvas alpha
                const bevelShade = Math.min(255, 76 + 40);
                drawTintedSilhouette(
                    `rgb(${bevelShade}, ${Math.min(255, bevelShade + 10)}, ${Math.min(255, bevelShade + 22)})`,
                    extrude.x * 0.14,
                    extrude.y * 0.14
                );
            }

            cardCtx.drawImage(frontCanvas, 0, 0);

            // 3. Composite cardCanvas onto target ctx (preview renders alpha-aware shadow; bake keeps PNG shadow-free for native CSS drop-shadow)
            if (opts.dropShadow && opts.includeShadowInCanvas !== false) {
                const blurPx = Math.max(8, Math.round(18 * scaleUnit));
                const shOffX = Math.round(((opts.mode === 'tilt' ? -opts.yaw * 0.14 : 4) * scaleUnit) + extrude.x * 0.55);
                const shOffY = Math.round((11 * scaleUnit) + Math.max(0, extrude.y * 0.55));
                ctx.save();
                ctx.shadowColor = 'rgba(15, 23, 42, 0.34)';
                ctx.shadowBlur = blurPx;
                ctx.shadowOffsetX = shOffX;
                ctx.shadowOffsetY = shOffY;
                ctx.drawImage(cardCanvas, 0, 0);
                ctx.shadowColor = 'transparent';
                ctx.shadowBlur = 0;
                ctx.shadowOffsetX = 0;
                ctx.shadowOffsetY = 0;
                ctx.drawImage(cardCanvas, 0, 0);
                ctx.restore();
            } else {
                ctx.drawImage(cardCanvas, 0, 0);
            }
        } finally {
            if (ownScratch) {
                disposeScratchPool(pool);
            }
        }
    }

    // =========================================================================
    // 3. PRESETS CATALOG
    // =========================================================================

    const PRESETS = [
        {
            id: 'flat',
            label: 'Flat',
            yaw: 0, pitch: 0, roll: 0, depth: 60,
            radius: 0, cardEdge: false, dropShadow: false,
            icon: '<rect x="6" y="7" width="24" height="16" rx="1.5" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.8"/>'
        },
        {
            id: 'showcase-left',
            label: 'Showcase Left',
            yaw: -24, pitch: 6, roll: -2, depth: 65,
            radius: 12, cardEdge: false, dropShadow: true,
            icon: '<polygon points="6,9 29,5 28,24 7,22" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'
        },
        {
            id: 'showcase-right',
            label: 'Showcase Right',
            yaw: 24, pitch: 6, roll: 2, depth: 65,
            radius: 12, cardEdge: false, dropShadow: true,
            icon: '<polygon points="7,5 30,9 29,22 8,24" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'
        },
        {
            id: 'tabletop',
            label: 'Tabletop',
            yaw: 0, pitch: 34, roll: 0, depth: 70,
            radius: 0, cardEdge: false, dropShadow: true,
            icon: '<polygon points="9,8 27,8 32,23 4,23" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>'
        },
        {
            id: 'standing-card',
            label: 'Standing Card',
            yaw: -30, pitch: -8, roll: 3, depth: 60,
            radius: 8, cardEdge: true, dropShadow: true,
            icon: '<polygon points="9,6 28,8 27,25 8,23" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><polyline points="28,8 30,9.5 29,26 27,25" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>'
        },
        {
            id: 'dramatic-3d',
            label: 'Dramatic 3D',
            yaw: 28, pitch: 18, roll: -8, depth: 80,
            radius: 10, cardEdge: true, dropShadow: true,
            icon: '<polygon points="7,5 30,10 26,25 5,20" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><polyline points="5,20 7,22.5 28,27 26,25" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>'
        }
    ];

    // =========================================================================
    // 4. TARGET IMAGE VALIDATION & NON-DESTRUCTIVE APPLY
    // =========================================================================

    function resolveTargetPicture(targetEl) {
        const el = targetEl || (typeof state !== 'undefined' ? state.selectedEl : null);
        if (!el || !el.classList || !el.classList.contains('pub-element')) return null;

        const elType = (el.getAttribute('data-type') || '').toLowerCase();
        const disallowedTypes = new Set([
            'text', 'box', 'table', 'chart', 'progress-bar', 'advertisement',
            'shape', 'smart-arrow', 'wordart', 'beta-wordart', 'page-number'
        ]);
        if (disallowedTypes.has(elType) ||
            el.classList.contains('has-advertisement') ||
            el.hasAttribute('data-ad-preset') ||
            el.hasAttribute('data-chart-config') ||
            el.querySelector('.progress-bar-widget, table, .beta-wa-img, .wa-text')) {
            return null;
        }

        const img = (typeof window.getElementContentImage === 'function')
            ? window.getElementContentImage(el)
            : Array.from(el.querySelectorAll('img')).find(n => !n.closest('.element-border-art, .border-art-wrapper, #native-border-art-border'));
        if (!img || !img.src) return null;
        return { el, img };
    }

    function loadImageElement(src) {
        return new Promise((resolve, reject) => {
            const im = new Image();
            if (!/^data:|^blob:/i.test(src)) {
                im.crossOrigin = 'anonymous';
            }
            im.onload = () => resolve(im);
            im.onerror = () => reject(new Error('Failed to load image for 3D Perspective & Warp.'));
            im.src = src;
        });
    }

    // =========================================================================
    // 5. SCOPED MODAL STYLES (LIGHT, DARK, BRIGHT THEME & RTL AWARE)
    // =========================================================================

    function ensureStudioStyles() {
        if (document.getElementById('op-perspective-warp-style')) return;
        const style = document.createElement('style');
        style.id = 'op-perspective-warp-style';
        style.textContent = `
            #op-perspective-warp-overlay {
                position: fixed;
                inset: 0;
                z-index: 1000010;
                background: rgba(0, 0, 0, 0.15);
                display: flex;
                align-items: center;
                justify-content: center;
                padding: 14px;
                box-sizing: border-box;
                font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
            }
            .op-pw-card {
                width: 880px;
                max-width: 95vw;
                max-height: 90vh;
                background: var(--ui-surface-bg, #ffffff);
                color: var(--ui-text-main, #0f172a);
                border: 1px solid var(--ui-border, #cbd5e1);
                border-radius: 12px;
                box-shadow: 0 22px 54px rgba(0, 0, 0, 0.34);
                display: flex;
                flex-direction: column;
                overflow: hidden;
                box-sizing: border-box;
            }
            .op-pw-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 10px 14px 10px 20px;
                background: linear-gradient(135deg, var(--ui-theme-color, #0f766e), var(--ui-theme-dark, #0b5a54));
                color: #ffffff;
                cursor: default;
                user-select: none;
                flex-shrink: 0;
            }
            .op-pw-header:active { cursor: default; }
            .op-pw-header-actions {
                display: flex;
                align-items: center;
                gap: 6px;
                flex-shrink: 0;
            }
            .op-pw-header-actions .custom-dialog-close {
                width: 34px;
                height: 34px;
                font-size: 17px;
                border-radius: 8px;
            }
            .op-pw-help-icon-btn:hover {
                background: rgba(255, 255, 255, 0.25) !important;
            }
            .op-pw-body {
                display: flex;
                gap: 14px;
                padding: 14px;
                overflow: auto;
                min-height: 0;
                flex: 1;
                box-sizing: border-box;
            }
            .op-pw-stage-col {
                flex: 1 1 520px;
                min-width: 300px;
                display: flex;
                flex-direction: column;
                gap: 8px;
            }
            .op-pw-stage-wrap {
                position: relative;
                width: 100%;
                aspect-ratio: 516 / 420;
                max-height: 440px;
                border-radius: 10px;
                border: 1px solid var(--ui-border, #cbd5e1);
                overflow: hidden;
                background-color: #f1f5f9;
                background-image:
                    linear-gradient(45deg, #e2e8f0 25%, transparent 25%),
                    linear-gradient(-45deg, #e2e8f0 25%, transparent 25%),
                    linear-gradient(45deg, transparent 75%, #e2e8f0 75%),
                    linear-gradient(-45deg, transparent 75%, #e2e8f0 75%);
                background-size: 20px 20px;
                background-position: 0 0, 0 10px, 10px -10px, -10px 0;
                user-select: none;
                touch-action: none;
            }
            .op-pw-stage-canvas {
                width: 100%;
                height: 100%;
                display: block;
            }
            .op-pw-stage-svg {
                position: absolute;
                inset: 0;
                width: 100%;
                height: 100%;
                pointer-events: none;
            }
            .op-pw-stage-bar {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 10px;
                font-size: 11.5px;
                color: var(--ui-text-muted, #64748b);
                padding: 0 2px;
            }
            .op-pw-stage-hint {
                display: inline-flex;
                align-items: center;
                gap: 6px;
            }
            .op-pw-corner-pin {
                position: absolute;
                width: 22px;
                height: 22px;
                margin-left: -11px;
                margin-top: -11px;
                border-radius: 50%;
                background: #ffffff;
                border: 3px solid var(--ui-theme-color, #007670);
                box-shadow: 0 2px 8px rgba(15, 23, 42, 0.35);
                cursor: grab;
                display: flex;
                align-items: center;
                justify-content: center;
                box-sizing: border-box;
                transition: transform 0.1s ease, box-shadow 0.12s ease;
                z-index: 4;
            }
            .op-pw-corner-pin::after {
                content: '';
                width: 6px;
                height: 6px;
                border-radius: 50%;
                background: var(--ui-theme-color, #007670);
            }
            .op-pw-corner-pin:hover {
                transform: scale(1.16);
                box-shadow: 0 3px 12px rgba(0, 118, 112, 0.45);
            }
            .op-pw-corner-pin.dragging {
                cursor: grabbing;
                transform: scale(1.22);
            }
            .op-pw-pin-tag {
                position: absolute;
                top: -20px;
                left: 50%;
                transform: translateX(-50%);
                font-size: 9.5px;
                font-weight: 700;
                padding: 1px 5px;
                border-radius: 4px;
                background: rgba(15, 23, 42, 0.84);
                color: #ffffff;
                pointer-events: none;
                white-space: nowrap;
            }
            .op-pw-controls-col {
                flex: 0 0 310px;
                width: 310px;
                display: flex;
                flex-direction: column;
                gap: 9px;
                overflow-y: auto;
                padding-inline-end: 2px;
                box-sizing: border-box;
            }
            .op-pw-section {
                background: var(--ui-panel-bg, #f8fafc);
                border: 1px solid var(--ui-border, #e2e8f0);
                border-radius: 9px;
                padding: 9px 11px;
                box-sizing: border-box;
            }
            .op-pw-section-title {
                font-size: 11px;
                font-weight: 700;
                text-transform: uppercase;
                letter-spacing: 0.45px;
                color: var(--ui-text-muted, #475569);
                margin-bottom: 7px;
                display: flex;
                align-items: center;
                gap: 6px;
            }
            .op-pw-preset-grid {
                display: grid;
                grid-template-columns: repeat(3, 1fr);
                gap: 6px;
            }
            .op-pw-preset-btn {
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                gap: 2px;
                padding: 5px 4px;
                border-radius: 7px;
                border: 1.5px solid var(--ui-border, #cbd5e1);
                background: var(--ui-surface-bg, #ffffff);
                color: var(--ui-text-main, #0f172a);
                font-size: 10.5px;
                font-weight: 600;
                cursor: pointer;
                text-align: center;
                line-height: 1.15;
                outline: none;
                transition: border-color 0.14s ease, background 0.14s ease, transform 0.1s ease;
            }
            .op-pw-preset-btn:hover {
                border-color: var(--ui-theme-color, #007670);
                transform: translateY(-1px);
            }
            #op-perspective-warp-overlay .op-pw-preset-btn.active {
                border: 1.5px solid var(--ui-theme-color, #007670) !important;
                background: rgba(0, 118, 112, 0.11) !important;
                color: var(--ui-theme-color, #007670) !important;
            }
            .op-pw-tabs {
                display: flex;
                background: var(--ui-border, #e2e8f0);
                border-radius: 7px;
                padding: 3px;
                gap: 3px;
                margin-bottom: 8px;
            }
            .op-pw-tab-btn {
                flex: 1;
                border: none;
                background: transparent;
                color: var(--ui-text-muted, #475569);
                font-size: 12px;
                font-weight: 700;
                padding: 5px 8px;
                border-radius: 5px;
                cursor: pointer;
                transition: background 0.14s ease, color 0.14s ease;
            }
            .op-pw-tab-btn.active {
                background: var(--ui-surface-bg, #ffffff);
                color: var(--ui-theme-color, #007670);
                box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
            }
            .op-pw-slider-row {
                margin-bottom: 6px;
            }
            .op-pw-slider-row:last-child { margin-bottom: 0; }
            .op-pw-slider-head {
                display: flex;
                align-items: center;
                justify-content: space-between;
                font-size: 12px;
                font-weight: 600;
                margin-bottom: 4px;
            }
            .op-pw-val-badge {
                font-size: 11px;
                font-weight: 700;
                font-variant-numeric: tabular-nums;
                padding: 1px 6px;
                border-radius: 4px;
                background: var(--ui-surface-bg, #ffffff);
                border: 1px solid var(--ui-border, #cbd5e1);
                color: var(--ui-text-main, #0f172a);
            }
            .op-pw-slider {
                width: 100%;
                accent-color: var(--ui-theme-color, #007670);
                cursor: pointer;
                margin: 0;
            }
            .op-pw-tip {
                font-size: 11.5px;
                line-height: 1.45;
                color: var(--ui-text-muted, #475569);
                background: var(--ui-surface-bg, #ffffff);
                border: 1px dashed var(--ui-border, #cbd5e1);
                border-radius: 6px;
                padding: 8px 9px;
                margin-bottom: 10px;
            }
            .op-pw-check-row {
                display: flex;
                align-items: center;
                gap: 8px;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                margin-top: 7px;
                user-select: none;
            }
            .op-pw-check-row input {
                accent-color: var(--ui-theme-color, #007670);
                cursor: pointer;
                width: 15px;
                height: 15px;
                margin: 0;
            }
            .op-pw-footer {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 10px;
                padding: 11px 16px;
                background: var(--ui-panel-bg, #f8fafc);
                border-top: 1px solid var(--ui-border, #e2e8f0);
                flex-shrink: 0;
            }
            .op-pw-footer-right {
                display: flex;
                align-items: center;
                gap: 8px;
            }
            .op-pw-btn {
                padding: 7px 14px;
                border-radius: 7px;
                font-size: 12.5px;
                font-weight: 600;
                cursor: pointer;
                border: 1px solid var(--ui-border, #cbd5e1);
                background: var(--ui-surface-bg, #ffffff);
                color: var(--ui-text-main, #0f172a);
                transition: background 0.14s ease, border-color 0.14s ease, opacity 0.14s ease;
            }
            .op-pw-btn:hover {
                border-color: var(--ui-theme-color, #007670);
            }
            .op-pw-btn-primary {
                background: var(--ui-theme-color, #007670);
                border-color: var(--ui-theme-color, #007670);
                color: #ffffff;
            }
            .op-pw-btn-primary:hover {
                filter: brightness(1.07);
            }
            body.dark-mode .op-pw-card {
                background: #1e293b;
                color: #f1f5f9;
                border-color: #334155;
            }
            body.dark-mode .op-pw-stage-wrap {
                background-color: #0f172a;
                background-image:
                    linear-gradient(45deg, #1e293b 25%, transparent 25%),
                    linear-gradient(-45deg, #1e293b 25%, transparent 25%),
                    linear-gradient(45deg, transparent 75%, #1e293b 75%),
                    linear-gradient(-45deg, transparent 75%, #1e293b 75%);
                border-color: #334155;
            }
            body.dark-mode .op-pw-section,
            body.dark-mode .op-pw-footer {
                background: #162032;
                border-color: #334155;
            }
            body.dark-mode .op-pw-preset-btn,
            body.dark-mode .op-pw-val-badge,
            body.dark-mode .op-pw-tip,
            body.dark-mode .op-pw-btn {
                background: #1e293b;
                color: #e2e8f0;
                border-color: #334155;
            }
            body.dark-mode .op-pw-tabs {
                background: #0f172a;
            }
            body.dark-mode .op-pw-tab-btn.active {
                background: #1e293b;
                color: #5eead4;
            }
            body.dark-mode .op-pw-section-title,
            body.dark-mode .op-pw-stage-bar,
            body.dark-mode .op-pw-tip {
                color: #94a3b8;
            }
            body.dark-mode .op-pw-btn-primary {
                background: var(--ui-theme-color, #0d9488);
                border-color: var(--ui-theme-color, #0d9488);
                color: #ffffff;
            }
            body.bright-theme .op-pw-header,
            body.bright-theme .op-pw-header .custom-dialog-close,
            body.bright-theme .op-pw-btn-primary {
                color: #111111 !important;
            }
            body.bright-theme .op-pw-help-icon-btn:hover,
            body.dark-mode.bright-theme .op-pw-help-icon-btn:hover,
            body.bright-theme .op-pw-header .custom-dialog-close:hover {
                background: rgba(0, 0, 0, 0.14) !important;
                color: #000000 !important;
            }
            @media (max-width: 780px) {
                .op-pw-body {
                    flex-direction: column;
                }
                .op-pw-controls-col {
                    flex: none;
                    width: 100%;
                }
            }
        `;
        document.head.appendChild(style);
    }

    // =========================================================================
    // 6. MAIN MODAL ENTRY POINT
    // =========================================================================

    window.showPerspectiveWarpModal = async function(targetEl = null) {
        const resolved = resolveTargetPicture(targetEl);
        if (!resolved) {
            if (typeof DialogSystem !== 'undefined' && typeof DialogSystem.alert === 'function') {
                DialogSystem.alert('3D Perspective & Warp', 'Please select a picture on the canvas first.');
            }
            return;
        }

        const { el, img } = resolved;
        ensureStudioStyles();

        // Remove any existing instance cleanly
        const existing = document.getElementById('op-perspective-warp-overlay');
        if (existing) existing.remove();

        // Load original unwarped image if re-editing in the same session; otherwise use current img.src
        const savedOrigId = el.getAttribute('data-warp-orig-id') || '';
        const resolvedOrigSrc = savedOrigId ? resolveOriginalImage(savedOrigId) : '';
        const isReEditWithOrig = !!resolvedOrigSrc;
        const sourceSrc = isReEditWithOrig ? resolvedOrigSrc : img.src;

        let savedConfig = null;
        if (isReEditWithOrig) {
            const rawCfg = el.getAttribute('data-warp-config');
            if (rawCfg) {
                try { savedConfig = JSON.parse(rawCfg); } catch (_) { savedConfig = null; }
            }
        }

        let sourceImg;
        try {
            sourceImg = await loadImageElement(sourceSrc);
            if (typeof sourceImg.decode === 'function') {
                try { await sourceImg.decode(); } catch (_) {}
            }
        } catch (err) {
            if (typeof DialogSystem !== 'undefined' && typeof DialogSystem.alert === 'function') {
                DialogSystem.alert('3D Perspective & Warp', 'Could not load the selected picture for perspective warping.');
            }
            return;
        }

        const origNatW = sourceImg.naturalWidth || sourceImg.width || 400;
        const origNatH = sourceImg.naturalHeight || sourceImg.height || 300;
        const imgAspect = origNatW / Math.max(1, origNatH);

        // Pre-rasterize onto a local same-origin canvas once so WebGL texImage2D and Canvas2D work reliably in Firefox/Safari with CORS & SVG images
        let sourceBitmapCanvas = null;
        let renderSource = sourceImg;
        let sourceHasVisiblePixels = true;
        try {
            const maxCap = Math.min(2048, Math.max(origNatW, origNatH));
            const capScale = maxCap / Math.max(1, origNatW, origNatH);
            const bmpW = Math.max(1, Math.round(origNatW * capScale));
            const bmpH = Math.max(1, Math.round(origNatH * capScale));
            const bmp = document.createElement('canvas');
            bmp.width = bmpW;
            bmp.height = bmpH;
            const bmpCtx = bmp.getContext('2d', { willReadFrequently: true });
            if (bmpCtx) {
                bmpCtx.imageSmoothingEnabled = true;
                bmpCtx.imageSmoothingQuality = 'high';
                bmpCtx.drawImage(sourceImg, 0, 0, bmpW, bmpH);
                sourceBitmapCanvas = bmp;
                renderSource = bmp;
                sourceHasVisiblePixels = checkCanvasHasVisiblePixels(bmp);
            }
        } catch (_) {
            sourceBitmapCanvas = null;
            renderSource = sourceImg;
            sourceHasVisiblePixels = true;
        }

        const origElW = (isReEditWithOrig && parseFloat(el.getAttribute('data-warp-orig-w'))) || parseFloat(el.style.width) || el.offsetWidth || 300;
        const origElH = (isReEditWithOrig && parseFloat(el.getAttribute('data-warp-orig-h'))) || parseFloat(el.style.height) || el.offsetHeight || Math.round(origElW / imgAspect);

        // Initial studio state
        const studioState = {
            mode: (savedConfig && savedConfig.mode === 'corners') ? 'corners' : 'tilt',
            preset: (savedConfig && typeof savedConfig.preset === 'string') ? savedConfig.preset : 'flat',
            yaw: (savedConfig && Number.isFinite(savedConfig.yaw)) ? savedConfig.yaw : 0,
            pitch: (savedConfig && Number.isFinite(savedConfig.pitch)) ? savedConfig.pitch : 0,
            roll: (savedConfig && Number.isFinite(savedConfig.roll)) ? savedConfig.roll : 0,
            depth: (savedConfig && Number.isFinite(savedConfig.depth)) ? savedConfig.depth : 60,
            corners: null,
            mirror: Boolean(savedConfig && savedConfig.mirror),
            showGrid: savedConfig && typeof savedConfig.showGrid === 'boolean' ? savedConfig.showGrid : true,
            radius: (savedConfig && Number.isFinite(savedConfig.radius)) ? savedConfig.radius : 0,
            cardEdge: Boolean(savedConfig && savedConfig.cardEdge),
            dropShadow: Boolean(savedConfig && savedConfig.dropShadow)
        };

        if (savedConfig && Array.isArray(savedConfig.corners) && savedConfig.corners.length === 4 &&
            savedConfig.corners.every(p => p && Number.isFinite(p.x) && Number.isFinite(p.y)) &&
            isConvexQuad(savedConfig.corners)) {
            studioState.corners = savedConfig.corners.map(p => ({ x: p.x, y: p.y }));
        } else {
            studioState.corners = computeTiltStageQuad(imgAspect, studioState.yaw, studioState.pitch, studioState.roll, studioState.depth, STAGE_W, STAGE_H);
        }

        const presetButtonsHtml = PRESETS.map(p => `
            <button type="button" class="op-pw-preset-btn${studioState.preset === p.id ? ' active' : ''}" data-preset="${p.id}">
                <svg viewBox="0 0 36 30" width="34" height="28" aria-hidden="true">${p.icon}</svg>
                <span>${tr(p.label)}</span>
            </button>
        `).join('');

        const overlay = document.createElement('div');
        overlay.id = 'op-perspective-warp-overlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-label', tr('3D Perspective & Warp'));

        overlay.innerHTML = `
            <div class="op-pw-card" id="op-pw-card" style="transform: translate(0px, 0px);">
                <div class="op-pw-header" id="op-pw-header">
                    <div style="display:flex; align-items:center; gap:10px;">
                        <i class="fas fa-cube" style="font-size:17px;" aria-hidden="true"></i>
                        <div>
                            <div style="font-size:15px; font-weight:700; line-height:1.25;">${tr('3D Perspective & Warp')}</div>
                            <div style="font-size:11px; opacity:0.88; line-height:1.3;">${tr('Drag inside preview to tilt in 3D, or drag any corner pin.')}</div>
                        </div>
                    </div>
                    <div class="op-pw-header-actions">
                        <button type="button" class="custom-dialog-close op-pw-help-icon-btn" id="op-pw-help-btn" title="${tr('3D Perspective & Warp Help')}" aria-label="${tr('3D Perspective & Warp Help')}"><i class="fas fa-question"></i></button>
                        <button type="button" class="custom-dialog-close" id="op-pw-close-btn" title="${tr('Close')}" aria-label="${tr('Close')}"><i class="fas fa-times"></i></button>
                    </div>
                </div>
                <div class="op-pw-body">
                    <div class="op-pw-stage-col">
                        <div class="op-pw-stage-wrap" id="op-pw-stage-wrap">
                            <canvas class="op-pw-stage-canvas" id="op-pw-stage-canvas" width="${STAGE_W}" height="${STAGE_H}"></canvas>
                            <svg class="op-pw-stage-svg" id="op-pw-stage-svg" viewBox="0 0 ${STAGE_W} ${STAGE_H}" preserveAspectRatio="none"></svg>
                            <div class="op-pw-corner-pin" data-corner="0" title="${tr('Top-Left Corner')}"><span class="op-pw-pin-tag">TL</span></div>
                            <div class="op-pw-corner-pin" data-corner="1" title="${tr('Top-Right Corner')}"><span class="op-pw-pin-tag">TR</span></div>
                            <div class="op-pw-corner-pin" data-corner="2" title="${tr('Bottom-Right Corner')}"><span class="op-pw-pin-tag">BR</span></div>
                            <div class="op-pw-corner-pin" data-corner="3" title="${tr('Bottom-Left Corner')}"><span class="op-pw-pin-tag">BL</span></div>
                        </div>
                        <div class="op-pw-stage-bar">
                            <span class="op-pw-stage-hint" id="op-pw-stage-hint"><i class="fas fa-hand-pointer" aria-hidden="true"></i> <span>${tr('Drag inside preview to tilt in 3D, or drag any corner pin.')}</span></span>
                            <label class="op-pw-check-row" style="margin-top:0; font-size:11.5px;">
                                <input type="checkbox" id="op-pw-show-grid-top" ${studioState.showGrid ? 'checked' : ''}>
                                <span>${tr('Show Grid')}</span>
                            </label>
                        </div>
                    </div>

                    <div class="op-pw-controls-col">
                        <div class="op-pw-section">
                            <div class="op-pw-section-title"><i class="fas fa-magic" aria-hidden="true"></i> <span>${tr('Quick 3D Presets')}</span></div>
                            <div class="op-pw-preset-grid" id="op-pw-preset-grid">${presetButtonsHtml}</div>
                        </div>

                        <div class="op-pw-section">
                            <div class="op-pw-tabs" role="tablist">
                                <button type="button" class="op-pw-tab-btn${studioState.mode === 'tilt' ? ' active' : ''}" id="op-pw-tab-tilt" role="tab" aria-selected="${studioState.mode === 'tilt'}">${tr('3D Tilt')}</button>
                                <button type="button" class="op-pw-tab-btn${studioState.mode === 'corners' ? ' active' : ''}" id="op-pw-tab-corners" role="tab" aria-selected="${studioState.mode === 'corners'}">${tr('4-Corner Pin')}</button>
                            </div>

                            <div id="op-pw-panel-tilt" style="display:${studioState.mode === 'tilt' ? 'block' : 'none'};">
                                <div class="op-pw-slider-row">
                                    <div class="op-pw-slider-head">
                                        <label for="op-pw-yaw">${tr('Tilt Left / Right')}</label>
                                        <span class="op-pw-val-badge" id="op-pw-yaw-val">${studioState.yaw}&deg;</span>
                                    </div>
                                    <input type="range" class="op-pw-slider" id="op-pw-yaw" min="-55" max="55" step="1" value="${studioState.yaw}" title="${tr('Double-click to reset')}">
                                </div>
                                <div class="op-pw-slider-row">
                                    <div class="op-pw-slider-head">
                                        <label for="op-pw-pitch">${tr('Tilt Up / Down')}</label>
                                        <span class="op-pw-val-badge" id="op-pw-pitch-val">${studioState.pitch}&deg;</span>
                                    </div>
                                    <input type="range" class="op-pw-slider" id="op-pw-pitch" min="-55" max="55" step="1" value="${studioState.pitch}" title="${tr('Double-click to reset')}">
                                </div>
                                <div class="op-pw-slider-row">
                                    <div class="op-pw-slider-head">
                                        <label for="op-pw-roll">${tr('Roll')}</label>
                                        <span class="op-pw-val-badge" id="op-pw-roll-val">${studioState.roll}&deg;</span>
                                    </div>
                                    <input type="range" class="op-pw-slider" id="op-pw-roll" min="-45" max="45" step="1" value="${studioState.roll}" title="${tr('Double-click to reset')}">
                                </div>
                                <div class="op-pw-slider-row">
                                    <div class="op-pw-slider-head">
                                        <label for="op-pw-depth">${tr('Perspective Depth')}</label>
                                        <span class="op-pw-val-badge" id="op-pw-depth-val">${studioState.depth}%</span>
                                    </div>
                                    <input type="range" class="op-pw-slider" id="op-pw-depth" min="20" max="100" step="1" value="${studioState.depth}" title="${tr('Double-click to reset')}">
                                </div>
                            </div>

                            <div id="op-pw-panel-corners" style="display:${studioState.mode === 'corners' ? 'block' : 'none'};">
                                <div class="op-pw-tip">${tr('Drag any corner handle on the preview to stretch or fit your image onto a screen, frame, or angle.')}</div>
                                <label class="op-pw-check-row">
                                    <input type="checkbox" id="op-pw-mirror" ${studioState.mirror ? 'checked' : ''}>
                                    <span>${tr('Mirror Perspective')}</span>
                                </label>
                                <label class="op-pw-check-row">
                                    <input type="checkbox" id="op-pw-show-grid-tab" ${studioState.showGrid ? 'checked' : ''}>
                                    <span>${tr('Show Grid')}</span>
                                </label>
                            </div>
                        </div>

                        <div class="op-pw-section">
                            <div class="op-pw-section-title"><i class="fas fa-sliders-h" aria-hidden="true"></i> <span>${tr('Finishing Polish')}</span></div>
                            <div class="op-pw-slider-row">
                                <div class="op-pw-slider-head">
                                    <label for="op-pw-radius">${tr('Rounded Corners')}</label>
                                    <span class="op-pw-val-badge" id="op-pw-radius-val">${studioState.radius}px</span>
                                </div>
                                <input type="range" class="op-pw-slider" id="op-pw-radius" min="0" max="40" step="1" value="${studioState.radius}" title="${tr('Double-click to reset')}">
                            </div>
                            <label class="op-pw-check-row">
                                <input type="checkbox" id="op-pw-edge" ${studioState.cardEdge ? 'checked' : ''}>
                                <span>${tr('3D Card Edge')}</span>
                            </label>
                            <label class="op-pw-check-row">
                                <input type="checkbox" id="op-pw-shadow" ${studioState.dropShadow ? 'checked' : ''}>
                                <span>${tr('Soft Drop Shadow')}</span>
                            </label>
                        </div>
                    </div>
                </div>
                <div class="op-pw-footer">
                    <button type="button" class="op-pw-btn" id="op-pw-reset-btn">${tr('Reset to Original')}</button>
                    <div class="op-pw-footer-right">
                        <button type="button" class="op-pw-btn" id="op-pw-cancel-btn">${tr('Cancel')}</button>
                        <button type="button" class="op-pw-btn op-pw-btn-primary" id="op-pw-apply-btn">${tr('Apply Perspective')}</button>
                    </div>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        const cardEl = overlay.querySelector('#op-pw-card');
        const headerEl = overlay.querySelector('#op-pw-header');
        if (typeof DialogSystem !== 'undefined' && typeof DialogSystem.makeDraggable === 'function') {
            DialogSystem.makeDraggable(cardEl, headerEl);
        }

        const stageWrap = overlay.querySelector('#op-pw-stage-wrap');
        const stageCanvas = overlay.querySelector('#op-pw-stage-canvas');
        const stageCtx = stageCanvas.getContext('2d');
        const stageSvg = overlay.querySelector('#op-pw-stage-svg');
        const pinEls = Array.from(overlay.querySelectorAll('.op-pw-corner-pin'));

        const yawEl = overlay.querySelector('#op-pw-yaw');
        const pitchEl = overlay.querySelector('#op-pw-pitch');
        const rollEl = overlay.querySelector('#op-pw-roll');
        const depthEl = overlay.querySelector('#op-pw-depth');
        const radiusEl = overlay.querySelector('#op-pw-radius');
        const edgeEl = overlay.querySelector('#op-pw-edge');
        const shadowEl = overlay.querySelector('#op-pw-shadow');
        const mirrorEl = overlay.querySelector('#op-pw-mirror');
        const gridTopEl = overlay.querySelector('#op-pw-show-grid-top');
        const gridTabEl = overlay.querySelector('#op-pw-show-grid-tab');

        const yawVal = overlay.querySelector('#op-pw-yaw-val');
        const pitchVal = overlay.querySelector('#op-pw-pitch-val');
        const rollVal = overlay.querySelector('#op-pw-roll-val');
        const depthVal = overlay.querySelector('#op-pw-depth-val');
        const radiusVal = overlay.querySelector('#op-pw-radius-val');

        const tabTiltBtn = overlay.querySelector('#op-pw-tab-tilt');
        const tabCornersBtn = overlay.querySelector('#op-pw-tab-corners');
        const panelTilt = overlay.querySelector('#op-pw-panel-tilt');
        const panelCorners = overlay.querySelector('#op-pw-panel-corners');
        const presetBtns = Array.from(overlay.querySelectorAll('.op-pw-preset-btn'));

        // Initialize WebGL1 renderer (automatically falls back to Canvas2D mesh if unavailable)
        let glRenderer = null;
        try {
            glRenderer = createWebGLWarpRenderer();
        } catch (_) {
            glRenderer = null;
        }

        let rafPending = false;

        function syncControlUI() {
            yawEl.value = String(studioState.yaw);
            pitchEl.value = String(studioState.pitch);
            rollEl.value = String(studioState.roll);
            depthEl.value = String(studioState.depth);
            radiusEl.value = String(studioState.radius);
            edgeEl.checked = studioState.cardEdge;
            shadowEl.checked = studioState.dropShadow;
            mirrorEl.checked = studioState.mirror;
            gridTopEl.checked = studioState.showGrid;
            gridTabEl.checked = studioState.showGrid;

            yawVal.textContent = studioState.yaw + '\u00B0';
            pitchVal.textContent = studioState.pitch + '\u00B0';
            rollVal.textContent = studioState.roll + '\u00B0';
            depthVal.textContent = studioState.depth + '%';
            radiusVal.textContent = studioState.radius + 'px';

            const isTilt = studioState.mode === 'tilt';
            tabTiltBtn.classList.toggle('active', isTilt);
            tabTiltBtn.setAttribute('aria-selected', String(isTilt));
            tabCornersBtn.classList.toggle('active', !isTilt);
            tabCornersBtn.setAttribute('aria-selected', String(!isTilt));
            panelTilt.style.display = isTilt ? 'block' : 'none';
            panelCorners.style.display = isTilt ? 'none' : 'block';

            presetBtns.forEach(btn => {
                btn.classList.toggle('active', btn.dataset.preset === studioState.preset);
            });
        }

        function drawOverlayGridAndPins() {
            const q = studioState.corners;
            pinEls.forEach((pin, i) => {
                pin.style.left = ((q[i].x / STAGE_W) * 100).toFixed(3) + '%';
                pin.style.top = ((q[i].y / STAGE_H) * 100).toFixed(3) + '%';
            });

            if (!studioState.showGrid) {
                stageSvg.innerHTML = '';
                return;
            }

            const H = computeUnitSquareToQuad(q);
            if (!H) {
                stageSvg.innerHTML = '';
                return;
            }

            const lines = [];
            const steps = [0, 1 / 3, 2 / 3, 1];
            for (const t of steps) {
                const isOuter = (t === 0 || t === 1);
                const stroke = isOuter ? 'rgba(0, 118, 112, 0.88)' : 'rgba(255, 255, 255, 0.72)';
                const sw = isOuter ? 1.8 : 1.1;
                const dash = isOuter ? '' : ' stroke-dasharray="4 3"';

                const v0 = applyHomography(H, t, 0);
                const v1 = applyHomography(H, t, 1);
                lines.push(`<line x1="${v0.x.toFixed(1)}" y1="${v0.y.toFixed(1)}" x2="${v1.x.toFixed(1)}" y2="${v1.y.toFixed(1)}" stroke="${stroke}" stroke-width="${sw}"${dash}/>`);

                const h0 = applyHomography(H, 0, t);
                const h1 = applyHomography(H, 1, t);
                lines.push(`<line x1="${h0.x.toFixed(1)}" y1="${h0.y.toFixed(1)}" x2="${h1.x.toFixed(1)}" y2="${h1.y.toFixed(1)}" stroke="${stroke}" stroke-width="${sw}"${dash}/>`);
            }
            stageSvg.innerHTML = lines.join('');
        }

        const previewScratchPool = {};

        function renderPreviewNow() {
            rafPending = false;
            renderCompositeWarp(stageCtx, STAGE_W, STAGE_H, renderSource, studioState.corners, {
                mode: studioState.mode,
                yaw: studioState.yaw,
                pitch: studioState.pitch,
                radius: studioState.radius,
                cardEdge: studioState.cardEdge,
                dropShadow: studioState.dropShadow,
                includeShadowInCanvas: true,
                sourceHasVisiblePixels: sourceHasVisiblePixels,
                unitScale: 1
            }, glRenderer, previewScratchPool);
            drawOverlayGridAndPins();
        }

        function scheduleRender() {
            if (rafPending) return;
            rafPending = true;
            requestAnimationFrame(renderPreviewNow);
        }

        function recomputeFromTilt() {
            studioState.corners = computeTiltStageQuad(
                imgAspect,
                studioState.yaw,
                studioState.pitch,
                studioState.roll,
                studioState.depth,
                STAGE_W,
                STAGE_H
            );
            scheduleRender();
        }

        function setMode(nextMode) {
            studioState.mode = nextMode;
            if (nextMode === 'tilt') {
                recomputeFromTilt();
            }
            syncControlUI();
            scheduleRender();
        }

        function applyPreset(presetId) {
            const p = PRESETS.find(item => item.id === presetId);
            if (!p) return;
            studioState.mode = 'tilt';
            studioState.preset = p.id;
            studioState.yaw = p.yaw;
            studioState.pitch = p.pitch;
            studioState.roll = p.roll;
            studioState.depth = p.depth;
            studioState.radius = p.radius;
            studioState.cardEdge = p.cardEdge;
            studioState.dropShadow = p.dropShadow;
            syncControlUI();
            recomputeFromTilt();
        }

        // Preset buttons
        presetBtns.forEach(btn => {
            btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
        });

        // Mode tabs
        tabTiltBtn.addEventListener('click', () => setMode('tilt'));
        tabCornersBtn.addEventListener('click', () => setMode('corners'));

        // Sliders + double-click reset per axis
        function bindTiltSlider(inputEl, prop, defaultVal) {
            inputEl.addEventListener('input', () => {
                studioState.mode = 'tilt';
                studioState.preset = '';
                studioState[prop] = parseInt(inputEl.value, 10) || 0;
                syncControlUI();
                recomputeFromTilt();
            });
            inputEl.addEventListener('dblclick', () => {
                studioState.mode = 'tilt';
                studioState.preset = '';
                studioState[prop] = defaultVal;
                syncControlUI();
                recomputeFromTilt();
            });
        }
        bindTiltSlider(yawEl, 'yaw', 0);
        bindTiltSlider(pitchEl, 'pitch', 0);
        bindTiltSlider(rollEl, 'roll', 0);
        bindTiltSlider(depthEl, 'depth', 60);

        radiusEl.addEventListener('input', () => {
            studioState.radius = parseInt(radiusEl.value, 10) || 0;
            syncControlUI();
            scheduleRender();
        });
        radiusEl.addEventListener('dblclick', () => {
            studioState.radius = 0;
            syncControlUI();
            scheduleRender();
        });

        edgeEl.addEventListener('change', () => {
            studioState.cardEdge = edgeEl.checked;
            scheduleRender();
        });
        shadowEl.addEventListener('change', () => {
            studioState.dropShadow = shadowEl.checked;
            scheduleRender();
        });
        mirrorEl.addEventListener('change', () => {
            studioState.mirror = mirrorEl.checked;
        });

        function onGridToggle(checked) {
            studioState.showGrid = checked;
            gridTopEl.checked = checked;
            gridTabEl.checked = checked;
            drawOverlayGridAndPins();
        }
        gridTopEl.addEventListener('change', () => onGridToggle(gridTopEl.checked));
        gridTabEl.addEventListener('change', () => onGridToggle(gridTabEl.checked));

        // Interactive dragging: Corner Pins (4-Corner Pin mode) OR Preview Canvas (3D Tilt mode)
        let activePinIdx = -1;
        let tiltDrag = null;

        function clientToStage(clientX, clientY) {
            const rect = stageWrap.getBoundingClientRect();
            return {
                x: Math.max(14, Math.min(STAGE_W - 14, ((clientX - rect.left) / rect.width) * STAGE_W)),
                y: Math.max(14, Math.min(STAGE_H - 14, ((clientY - rect.top) / rect.height) * STAGE_H))
            };
        }

        function onPointerMove(e) {
            if (activePinIdx >= 0) {
                const pt = clientToStage(e.clientX, e.clientY);
                const prev = studioState.corners[activePinIdx];
                const dx = pt.x - prev.x;
                const dy = pt.y - prev.y;

                const next = studioState.corners.map(c => ({ x: c.x, y: c.y }));
                next[activePinIdx] = { x: pt.x, y: pt.y };

                if (studioState.mirror) {
                    // Symmetrically mirror opposite edge corner along dominant axis (Photoshop-style perspective)
                    const hPair = [1, 0, 3, 2][activePinIdx];
                    const vPair = [3, 2, 1, 0][activePinIdx];
                    if (Math.abs(dx) >= Math.abs(dy)) {
                        next[hPair].x = Math.max(14, Math.min(STAGE_W - 14, next[hPair].x - dx));
                        next[hPair].y = Math.max(14, Math.min(STAGE_H - 14, next[hPair].y + dy));
                    } else {
                        next[vPair].x = Math.max(14, Math.min(STAGE_W - 14, next[vPair].x + dx));
                        next[vPair].y = Math.max(14, Math.min(STAGE_H - 14, next[vPair].y - dy));
                    }
                }

                if (isConvexQuad(next, 600)) {
                    studioState.corners = next;
                    studioState.preset = '';
                    scheduleRender();
                }
                return;
            }
            if (tiltDrag) {
                const ddx = e.clientX - tiltDrag.startX;
                const ddy = e.clientY - tiltDrag.startY;
                studioState.yaw = Math.max(-55, Math.min(55, Math.round(tiltDrag.startYaw + ddx * 0.25)));
                studioState.pitch = Math.max(-55, Math.min(55, Math.round(tiltDrag.startPitch + ddy * 0.25)));
                studioState.preset = '';
                syncControlUI();
                recomputeFromTilt();
            }
        }

        function onPointerUp() {
            if (activePinIdx >= 0) {
                pinEls[activePinIdx].classList.remove('dragging');
                activePinIdx = -1;
            }
            tiltDrag = null;
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerUp);
        }

        pinEls.forEach(pin => {
            pin.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                e.stopPropagation();
                activePinIdx = parseInt(pin.dataset.corner, 10);
                pin.classList.add('dragging');
                if (studioState.mode !== 'corners') {
                    studioState.mode = 'corners';
                    studioState.preset = '';
                    syncControlUI();
                }
                window.addEventListener('pointermove', onPointerMove);
                window.addEventListener('pointerup', onPointerUp);
            });
        });

        stageWrap.addEventListener('pointerdown', (e) => {
            if (e.target && e.target.closest && e.target.closest('.op-pw-corner-pin')) return;
            if (studioState.mode !== 'tilt') return;
            e.preventDefault();
            tiltDrag = {
                startX: e.clientX,
                startY: e.clientY,
                startYaw: studioState.yaw,
                startPitch: studioState.pitch
            };
            window.addEventListener('pointermove', onPointerMove);
            window.addEventListener('pointerup', onPointerUp);
        });

        // Clean close helper
        function closeStudio() {
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', onPointerUp);
            document.removeEventListener('keydown', onKeyDown);
            disposeScratchPool(previewScratchPool);
            if (sourceBitmapCanvas) {
                try {
                    sourceBitmapCanvas.width = 0;
                    sourceBitmapCanvas.height = 0;
                } catch (_) {}
                sourceBitmapCanvas = null;
            }
            if (glRenderer) {
                glRenderer.destroy();
                glRenderer = null;
            }
            overlay.remove();
        }

        function onKeyDown(e) {
            if (e.key === 'Escape') {
                e.preventDefault();
                closeStudio();
            }
        }
        document.addEventListener('keydown', onKeyDown);

        overlay.querySelector('#op-pw-close-btn').addEventListener('click', closeStudio);
        overlay.querySelector('#op-pw-cancel-btn').addEventListener('click', closeStudio);
        overlay.querySelector('#op-pw-help-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            if (window.OpenPublisherHelp && typeof window.OpenPublisherHelp.open === 'function') {
                window.OpenPublisherHelp.open('perspective-warp');
            }
        });

        overlay.querySelector('#op-pw-reset-btn').addEventListener('click', () => {
            applyPreset('flat');
        });

        // Check whether current state is completely flat with zero finishing effects
        function isEffectivelyFlat() {
            if (studioState.radius > 0 || studioState.cardEdge || studioState.dropShadow) return false;
            if (studioState.mode === 'tilt') {
                return studioState.yaw === 0 && studioState.pitch === 0 && studioState.roll === 0;
            }
            const flat = getFlatStageQuad(imgAspect, STAGE_W, STAGE_H);
            return studioState.corners.every((p, i) => Math.hypot(p.x - flat[i].x, p.y - flat[i].y) < 1.5);
        }

        // High-resolution bake and canvas apply
        overlay.querySelector('#op-pw-apply-btn').addEventListener('click', () => {
            const curLeft = parseFloat(el.style.left) || el.offsetLeft || 0;
            const curTop = parseFloat(el.style.top) || el.offsetTop || 0;
            const curW = parseFloat(el.style.width) || el.offsetWidth || origElW;
            const curH = parseFloat(el.style.height) || el.offsetHeight || origElH;
            const centerX = curLeft + curW / 2;
            const centerY = curTop + curH / 2;

            const contentEl = el.querySelector('.element-content');

            // Clear legacy CSS 3D attributes to avoid double-transforms
            if (contentEl) {
                contentEl.removeAttribute('data-3d-rx');
                contentEl.removeAttribute('data-3d-ry');
                contentEl.removeAttribute('data-3d-rz');
                contentEl.removeAttribute('data-3d-p');
                if (contentEl.style.transform && contentEl.style.transform.includes('perspective')) {
                    contentEl.style.transform = '';
                }
            }

            if (isEffectivelyFlat()) {
                // Restore original unwarped image cleanly
                img.src = sourceSrc;
                img.style.width = '100%';
                img.style.height = '100%';
                img.style.top = '0px';
                img.style.left = '0px';
                img.style.objectFit = 'fill';
                el.style.width = Math.round(origElW) + 'px';
                el.style.height = Math.round(origElH) + 'px';
                el.style.left = Math.round(centerX - origElW / 2) + 'px';
                el.style.top = Math.round(centerY - origElH / 2) + 'px';
                setWarpDropShadow(el, contentEl, false);
                el.removeAttribute('data-warp-orig-id');
                el.removeAttribute('data-warp-orig-w');
                el.removeAttribute('data-warp-orig-h');
                el.removeAttribute('data-warp-config');
                el.setAttribute('data-aspect-ratio', String(origElW / Math.max(1, origElH)));
            } else {
                // Save original image reference in session pool before baking
                const origPoolId = savedOrigId && resolvedOrigSrc ? savedOrigId : storeOriginalImage(sourceSrc);

                // Compute tight bounding box in stage coords using ONLY optional 3D Card Edge extrusion (no shadow padding)
                const flat = getFlatStageQuad(imgAspect, STAGE_W, STAGE_H);
                const flatStageW = Math.max(1, flat[1].x - flat[0].x);
                const flatStageH = Math.max(1, flat[2].y - flat[1].y);

                let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
                for (const p of studioState.corners) {
                    if (p.x < minX) minX = p.x;
                    if (p.x > maxX) maxX = p.x;
                    if (p.y < minY) minY = p.y;
                    if (p.y > maxY) maxY = p.y;
                }

                const extrudeStage = studioState.cardEdge
                    ? getExtrusionVector(studioState.corners, studioState.mode, studioState.yaw, studioState.pitch, 1)
                    : { x: 0, y: 0 };

                const padL = Math.max(4, Math.ceil(Math.max(0, -extrudeStage.x)) + 4);
                const padR = Math.max(4, Math.ceil(Math.max(0, extrudeStage.x)) + 4);
                const padT = Math.max(4, Math.ceil(Math.max(0, -extrudeStage.y)) + 4);
                const padB = Math.max(4, Math.ceil(Math.max(0, extrudeStage.y)) + 4);

                const boxX = minX - padL;
                const boxY = minY - padT;
                const boxW = Math.max(10, (maxX - minX) + padL + padR);
                const boxH = Math.max(10, (maxY - minY) + padT + padB);

                // Map stage box proportionally to canvas display size relative to original unwarped size
                const pxPerStageUnit = ((origElW / flatStageW) + (origElH / flatStageH)) / 2;
                const estDisplayW = Math.max(40, Math.round(boxW * pxPerStageUnit));
                const estDisplayH = Math.max(40, Math.round(boxH * pxPerStageUnit));

                // Target 2x supersampled bake resolution capped cleanly at MAX_BAKE_DIM (1600px)
                const desiredMax = Math.max(MIN_BAKE_DIM, Math.min(MAX_BAKE_DIM, Math.round(Math.max(estDisplayW, estDisplayH) * 2)));
                const bakeScale = desiredMax / Math.max(boxW, boxH);
                const bakeW = Math.max(2, Math.round(boxW * bakeScale));
                const bakeH = Math.max(2, Math.round(boxH * bakeScale));

                const bakeQuad = studioState.corners.map(p => ({
                    x: (p.x - boxX) * bakeScale,
                    y: (p.y - boxY) * bakeScale
                }));

                const bakeCanvas = document.createElement('canvas');
                bakeCanvas.width = bakeW;
                bakeCanvas.height = bakeH;
                const bakeCtx = bakeCanvas.getContext('2d', { willReadFrequently: true });

                const bakeOpts = {
                    mode: studioState.mode,
                    yaw: studioState.yaw,
                    pitch: studioState.pitch,
                    radius: studioState.radius,
                    cardEdge: studioState.cardEdge,
                    dropShadow: false,
                    includeShadowInCanvas: false,
                    verifyPixels: true,
                    sourceHasVisiblePixels: sourceHasVisiblePixels,
                    unitScale: bakeScale
                };

                renderCompositeWarp(bakeCtx, bakeW, bakeH, renderSource, bakeQuad, bakeOpts, glRenderer);

                let trimmed = trimCanvasToAlphaBounds(bakeCanvas, 2, 4);
                if (trimmed.empty && sourceHasVisiblePixels) {
                    // Safety net: if WebGL bake ever yields an empty buffer, re-bake cleanly with Canvas2D mesh
                    if (glRenderer) glRenderer._failed = true;
                    renderCompositeWarp(bakeCtx, bakeW, bakeH, renderSource, bakeQuad, bakeOpts, null);
                    trimmed = trimCanvasToAlphaBounds(bakeCanvas, 2, 4);
                }
                const bakedDataUrl = trimmed.canvas.toDataURL('image/png');
                const newDisplayW = Math.max(24, Math.round((trimmed.width / bakeScale) * pxPerStageUnit));
                const newDisplayH = Math.max(24, Math.round((trimmed.height / bakeScale) * pxPerStageUnit));

                if (trimmed.canvas && trimmed.canvas !== bakeCanvas) {
                    trimmed.canvas.width = 0;
                    trimmed.canvas.height = 0;
                }
                bakeCanvas.width = 0;
                bakeCanvas.height = 0;

                img.src = bakedDataUrl;
                img.style.width = '100%';
                img.style.height = '100%';
                img.style.top = '0px';
                img.style.left = '0px';
                img.style.objectFit = 'fill';
                img.style.borderRadius = '';
                img.style.clipPath = 'none';
                img.style.webkitClipPath = 'none';

                el.style.width = newDisplayW + 'px';
                el.style.height = newDisplayH + 'px';
                el.style.left = Math.round(centerX - newDisplayW / 2) + 'px';
                el.style.top = Math.round(centerY - newDisplayH / 2) + 'px';
                el.setAttribute('data-aspect-ratio', String(newDisplayW / Math.max(1, newDisplayH)));

                setWarpDropShadow(el, contentEl, studioState.dropShadow, {
                    mode: studioState.mode,
                    yaw: studioState.yaw,
                    pxPerStageUnit: pxPerStageUnit,
                    extrudeStageX: extrudeStage.x,
                    extrudeStageY: extrudeStage.y
                });

                el.setAttribute('data-warp-orig-id', origPoolId);
                el.setAttribute('data-warp-orig-w', String(Math.round(origElW)));
                el.setAttribute('data-warp-orig-h', String(Math.round(origElH)));
                el.setAttribute('data-warp-config', JSON.stringify({
                    mode: studioState.mode,
                    preset: studioState.preset,
                    yaw: studioState.yaw,
                    pitch: studioState.pitch,
                    roll: studioState.roll,
                    depth: studioState.depth,
                    corners: studioState.corners.map(c => ({
                        x: Math.round(c.x * 10) / 10,
                        y: Math.round(c.y * 10) / 10
                    })),
                    mirror: studioState.mirror,
                    showGrid: studioState.showGrid,
                    radius: studioState.radius,
                    cardEdge: studioState.cardEdge,
                    dropShadow: studioState.dropShadow
                }));
            }

            const paperEl = document.getElementById('paper');
            if (window.TextWrapEngine && typeof window.TextWrapEngine.scheduleRefresh === 'function' && paperEl) {
                window.TextWrapEngine.scheduleRefresh(paperEl, { immediate: true });
            }
            if (typeof window.renderSelectionOverlays === 'function') {
                window.renderSelectionOverlays();
            }
            if (typeof updateThumbnails === 'function') {
                updateThumbnails();
            }
            if (typeof pushHistory === 'function') {
                pushHistory(true);
            }
            closeStudio();
        });

        // Initial draw
        syncControlUI();
        renderPreviewNow();
    };
})(window);
