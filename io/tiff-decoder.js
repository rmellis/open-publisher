/* =========================================================================
   OpenPublisher Client-Side TIFF Decoder & Multi-Page Picker (io/tiff-decoder.js)
   Decodes .tif / .tiff images locally to PNG data URLs via bundled UTIF.js
   (zero external CDN requests, zero server calls).
   ========================================================================= */
(function () {
    'use strict';

    const DEFAULT_MAX_EDGE = 4096;
    const DEFAULT_THUMB_EDGE = 240;

    function tr(str) {
        if (window.OPI18n && typeof window.OPI18n.t === 'function') {
            return window.OPI18n.t(str);
        }
        return str;
    }

    function trFmt(pattern) {
        const args = Array.prototype.slice.call(arguments, 1);
        let out = tr(pattern);
        for (let i = 0; i < args.length; i++) {
            out = out.split('{' + i + '}').join(String(args[i]));
        }
        return out;
    }

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function yieldToUi() {
        return new Promise((resolve) => setTimeout(resolve, 0));
    }

    // -------------------------------------------------------------------------
    // File & Magic-Byte Detection
    // -------------------------------------------------------------------------

    function isTiffFile(file) {
        if (!file) return false;
        const name = String(file.name || '').toLowerCase();
        if (name.endsWith('.tif') || name.endsWith('.tiff')) return true;
        const type = String(file.type || '').toLowerCase();
        return type === 'image/tiff' || type === 'image/x-tiff';
    }

    function classifyMagicBytes(bytes) {
        if (!bytes || bytes.length < 4) return 'none';
        const b0 = bytes[0], b1 = bytes[1], b2 = bytes[2], b3 = bytes[3];
        // Little-endian classic TIFF: 49 49 2A 00 ("II*\0")
        if (b0 === 0x49 && b1 === 0x49 && b2 === 0x2A && b3 === 0x00) return 'tiff-le';
        // Big-endian classic TIFF: 4D 4D 00 2A ("MM\0*")
        if (b0 === 0x4D && b1 === 0x4D && b2 === 0x00 && b3 === 0x2A) return 'tiff-be';
        // BigTIFF: 49 49 2B 00 or 4D 4D 00 2B
        if ((b0 === 0x49 && b1 === 0x49 && b2 === 0x2B && b3 === 0x00) ||
            (b0 === 0x4D && b1 === 0x4D && b2 === 0x00 && b3 === 0x2B)) {
            return 'bigtiff';
        }
        return 'none';
    }

    async function sniffTiffMagic(file) {
        if (!file || typeof file.slice !== 'function') return 'none';
        try {
            const headBuf = await file.slice(0, 8).arrayBuffer();
            return classifyMagicBytes(new Uint8Array(headBuf));
        } catch (err) {
            return 'none';
        }
    }

    async function isTiffFileOrMagic(file) {
        if (!file) return false;
        if (isTiffFile(file)) return true;
        const name = String(file.name || '');
        const type = String(file.type || '').toLowerCase();
        // Only sniff ambiguous/extensionless or generic binary files
        const hasKnownNonTiffExt = /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif|pdf|opub|json|pubx?|docx?|xlsx?)$/i.test(name);
        if (hasKnownNonTiffExt) return false;
        if (type && type.startsWith('image/') && type !== 'image/tiff' && type !== 'image/x-tiff') return false;
        const magic = await sniffTiffMagic(file);
        return magic === 'tiff-le' || magic === 'tiff-be' || magic === 'bigtiff';
    }

    // -------------------------------------------------------------------------
    // Tag Parsing & Geometry Helpers
    // -------------------------------------------------------------------------

    function readTagNum(tag, fallback) {
        if (tag == null) return fallback;
        if (Array.isArray(tag) || ArrayBuffer.isView(tag)) {
            return tag.length > 0 && Number.isFinite(Number(tag[0])) ? Number(tag[0]) : fallback;
        }
        return Number.isFinite(Number(tag)) ? Number(tag) : fallback;
    }

    function readRational(tag) {
        if (tag == null) return 0;
        if (Array.isArray(tag) || ArrayBuffer.isView(tag)) {
            if (tag.length >= 2) {
                const num = Number(tag[0]);
                const den = Number(tag[1]);
                if (Number.isFinite(num) && Number.isFinite(den) && den > 0 && num > 0) {
                    return num / den;
                }
            }
            if (tag.length === 1) {
                const val = Number(tag[0]);
                return (Number.isFinite(val) && val > 0) ? val : 0;
            }
            return 0;
        }
        const n = Number(tag);
        return (Number.isFinite(n) && n > 0) ? n : 0;
    }

    function isThumbnailIfd(ifd) {
        if (!ifd) return true;
        // t254 = NewSubfileType; bit 0 (value & 1) indicates reduced-resolution preview/thumbnail
        if (ifd.t254 != null) {
            const subfile = readTagNum(ifd.t254, 0);
            if ((subfile & 1) === 1) return true;
        }
        return false;
    }

    function hasValidImageTags(ifd) {
        if (!ifd) return false;
        const w = readTagNum(ifd.t256, ifd.width || 0);
        const h = readTagNum(ifd.t257, ifd.height || 0);
        return w > 0 && h > 0;
    }

    function computeRenderGeometry(ifd, rawW, rawH, maxEdge) {
        const orientation = readTagNum(ifd.t274, 1);
        const xRes = readRational(ifd.t282);
        const yRes = readRational(ifd.t283);

        let scaleX = 1;
        let scaleY = 1;
        if (xRes > 0 && yRes > 0) {
            const ratio = xRes / yRes;
            if (Math.abs(ratio - 1) > 0.15) {
                if (ratio > 1) {
                    scaleY = Math.min(6, ratio);
                } else {
                    scaleX = Math.min(6, 1 / ratio);
                }
            }
        }

        let corrW = Math.max(1, Math.round(rawW * scaleX));
        let corrH = Math.max(1, Math.round(rawH * scaleY));

        const swapsAxes = orientation >= 5 && orientation <= 8;
        let outW = swapsAxes ? corrH : corrW;
        let outH = swapsAxes ? corrW : corrH;

        const cap = (typeof maxEdge === 'number' && maxEdge > 0) ? maxEdge : DEFAULT_MAX_EDGE;
        const longest = Math.max(outW, outH);
        let fitScale = 1;
        if (longest > cap) {
            fitScale = cap / longest;
            outW = Math.max(1, Math.round(outW * fitScale));
            outH = Math.max(1, Math.round(outH * fitScale));
            corrW = Math.max(1, Math.round(corrW * fitScale));
            corrH = Math.max(1, Math.round(corrH * fitScale));
        }

        return { orientation, corrW, corrH, outW, outH, xRes, yRes };
    }

    function drawOrientedCanvas(srcCanvas, geom) {
        const { orientation, corrW, corrH, outW, outH } = geom;
        const outCanvas = document.createElement('canvas');
        outCanvas.width = outW;
        outCanvas.height = outH;
        const ctx = outCanvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';

        ctx.save();
        switch (orientation) {
            case 2:
                ctx.translate(outW, 0);
                ctx.scale(-1, 1);
                break;
            case 3:
                ctx.translate(outW, outH);
                ctx.rotate(Math.PI);
                break;
            case 4:
                ctx.translate(0, outH);
                ctx.scale(1, -1);
                break;
            case 5:
                ctx.transform(0, 1, 1, 0, 0, 0);
                break;
            case 6:
                ctx.translate(outW, 0);
                ctx.rotate(Math.PI / 2);
                break;
            case 7:
                ctx.transform(0, -1, -1, 0, outW, outH);
                break;
            case 8:
                ctx.translate(0, outH);
                ctx.rotate(-Math.PI / 2);
                break;
            default:
                break;
        }
        ctx.drawImage(srcCanvas, 0, 0, corrW, corrH);
        ctx.restore();
        return outCanvas;
    }

    // -------------------------------------------------------------------------
    // Core Session Inspector: window.OP_TIFF.inspectTiff(file)
    // -------------------------------------------------------------------------

    async function inspectTiff(file) {
        if (!file) {
            throw new Error(tr('No TIFF file was provided.'));
        }
        const utif = window.UTIF;
        if (!utif || typeof utif.decode !== 'function' || typeof utif.decodeImage !== 'function' || typeof utif.toRGBA8 !== 'function') {
            throw new Error(tr('The built-in TIFF decoder (UTIF.js) is not loaded.'));
        }

        let buf;
        try {
            buf = await file.arrayBuffer();
        } catch (err) {
            throw new Error(tr('Could not read the selected TIFF file.'));
        }

        const bytes = new Uint8Array(buf);
        const magic = classifyMagicBytes(bytes);
        if (magic === 'bigtiff') {
            throw new Error(tr('BigTIFF (64-bit) files are not currently supported. Please convert to standard TIFF or PNG first.'));
        }
        if (magic !== 'tiff-le' && magic !== 'tiff-be') {
            throw new Error(tr('This file does not appear to be a valid TIFF image.'));
        }

        let allIfds;
        try {
            allIfds = utif.decode(buf);
        } catch (err) {
            throw new Error(tr('Could not parse this TIFF file. It may be corrupted or use an unsupported format.'));
        }

        if (!Array.isArray(allIfds) || allIfds.length === 0) {
            throw new Error(tr('No readable image pages were found inside this TIFF file.'));
        }

        // Filter out embedded thumbnail/preview IFDs (t254 bit 0 === 1) before counting pages
        const validIfds = allIfds.filter(hasValidImageTags);
        const primaryIfds = validIfds.filter((ifd) => !isThumbnailIfd(ifd));
        let pages = primaryIfds.length > 0 ? primaryIfds : (validIfds.length > 0 ? validIfds : allIfds);

        let disposed = false;
        const thumbCache = new Map();

        function decodeIfdToCanvas(index, maxEdge) {
            if (disposed || !buf) {
                throw new Error(tr('TIFF decoding session has already been closed.'));
            }
            const ifd = pages[index];
            if (!ifd) {
                throw new Error(tr('Requested TIFF page is out of range.'));
            }
            try {
                utif.decodeImage(buf, ifd);
            } catch (err) {
                throw new Error(tr('Failed to decode TIFF image data. The compression or color space may be unsupported.'));
            }
            const rawW = ifd.width || readTagNum(ifd.t256, 0);
            const rawH = ifd.height || readTagNum(ifd.t257, 0);
            if (!(rawW > 0) || !(rawH > 0)) {
                throw new Error(tr('TIFF page has invalid dimensions.'));
            }

            let rgba;
            try {
                rgba = utif.toRGBA8(ifd);
            } catch (err) {
                throw new Error(tr('Could not convert TIFF pixels to RGBA.'));
            } finally {
                // Release raw uncompressed strip buffer immediately to keep RAM low
                if (ifd && ifd.data) ifd.data = null;
            }

            const srcCanvas = document.createElement('canvas');
            srcCanvas.width = rawW;
            srcCanvas.height = rawH;
            const srcCtx = srcCanvas.getContext('2d');
            const imgData = srcCtx.createImageData(rawW, rawH);
            imgData.data.set(rgba);
            srcCtx.putImageData(imgData, 0, 0);

            const geom = computeRenderGeometry(ifd, rawW, rawH, maxEdge);
            const outCanvas = drawOrientedCanvas(srcCanvas, geom);
            srcCanvas.width = 0;
            srcCanvas.height = 0;
            return { canvas: outCanvas, width: geom.outW, height: geom.outH };
        }

        return {
            fileName: file.name || 'image.tiff',
            pageCount: pages.length,
            getPageInfo(index) {
                const ifd = pages[index];
                if (!ifd) return null;
                const rawW = ifd.width || readTagNum(ifd.t256, 0);
                const rawH = ifd.height || readTagNum(ifd.t257, 0);
                const geom = computeRenderGeometry(ifd, Math.max(1, rawW), Math.max(1, rawH), DEFAULT_MAX_EDGE);
                return {
                    width: geom.outW,
                    height: geom.outH,
                    orientation: geom.orientation,
                    xRes: geom.xRes,
                    yRes: geom.yRes
                };
            },
            async renderPage(index, opts) {
                const options = opts || {};
                const maxEdge = (typeof options.maxEdge === 'number' && options.maxEdge > 0) ? options.maxEdge : DEFAULT_MAX_EDGE;
                const rendered = decodeIfdToCanvas(index, maxEdge);
                const dataUrl = rendered.canvas.toDataURL('image/png');
                const w = rendered.width;
                const h = rendered.height;
                rendered.canvas.width = 0;
                rendered.canvas.height = 0;
                return { dataUrl, width: w, height: h, naturalWidth: w, naturalHeight: h };
            },
            async renderThumbnail(index, maxEdge) {
                const cap = (typeof maxEdge === 'number' && maxEdge > 0) ? maxEdge : DEFAULT_THUMB_EDGE;
                const key = index + ':' + cap;
                if (thumbCache.has(key)) return thumbCache.get(key);
                const rendered = decodeIfdToCanvas(index, cap);
                const dataUrl = rendered.canvas.toDataURL('image/png');
                const result = { dataUrl, width: rendered.width, height: rendered.height };
                rendered.canvas.width = 0;
                rendered.canvas.height = 0;
                thumbCache.set(key, result);
                return result;
            },
            dispose() {
                if (disposed) return;
                disposed = true;
                thumbCache.clear();
                if (Array.isArray(pages)) {
                    for (let i = 0; i < pages.length; i++) {
                        if (pages[i] && pages[i].data) pages[i].data = null;
                    }
                }
                pages = [];
                buf = null;
            }
        };
    }

    // -------------------------------------------------------------------------
    // Document State Helpers & Placement Actions
    // -------------------------------------------------------------------------

    function isBlankNewDocument() {
        if (typeof state === 'undefined' || !Array.isArray(state.pages)) return false;
        if (state.pages.length !== 1) return false;
        const paperEl = document.getElementById('paper');
        const domEls = paperEl ? paperEl.querySelectorAll('.pub-element:not(.master-page-element):not(.spread-fold-line)') : [];
        if (domEls && domEls.length > 0) return false;
        const p0 = state.pages[0];
        if (p0 && Array.isArray(p0.elements) && p0.elements.length > 0) return false;
        return true;
    }

    function isDocumentDirty() {
        if (isBlankNewDocument()) return false;
        if (typeof state !== 'undefined') {
            if (state.pages && state.pages.length > 1) return true;
            if (typeof state.historyIndex === 'number' && state.historyIndex > 0) return true;
            const paperEl = document.getElementById('paper');
            if (paperEl && paperEl.querySelector('.pub-element:not(.master-page-element):not(.spread-fold-line)')) return true;
        }
        return false;
    }

    function showErrorAlert(message) {
        const msg = message || tr('Could not open this TIFF image.');
        if (typeof DialogSystem !== 'undefined' && typeof DialogSystem.alert === 'function') {
            DialogSystem.alert(tr('TIFF Import Error'), escapeHtml(msg));
        } else {
            alert(msg);
        }
    }

    function showProgressModal(titleText, statusText, pct) {
        const html = `
            <div class="op-tiff-progress-wrap" style="text-align:center; padding: 12px 6px;">
                <p id="op-tiff-progress-status" style="margin:0 0 14px 0; font-size:13px; font-weight:600; color:var(--ui-text, #1e293b);">${escapeHtml(statusText)}</p>
                <div style="width:100%; background:var(--ui-border, #e2e8f0); border-radius:999px; overflow:hidden; height:10px;">
                    <div id="op-tiff-progress-bar" style="width:${Math.max(4, Math.min(100, pct || 8))}%; height:100%; background:var(--ui-theme-color, #007670); transition: width 0.2s ease;"></div>
                </div>
            </div>
        `;
        if (typeof DialogSystem !== 'undefined') {
            DialogSystem.show(titleText, html, null, true);
            const confirmBtn = document.getElementById('custom-dialog-confirm');
            if (confirmBtn) confirmBtn.style.display = 'none';
            const box = document.getElementById('custom-dialog-box');
            const footer = box ? box.querySelector('.custom-dialog-footer') : null;
            if (footer) footer.style.display = 'none';
        }
    }

    function updateProgressModal(statusText, pct) {
        const st = document.getElementById('op-tiff-progress-status');
        if (st) st.textContent = statusText;
        const bar = document.getElementById('op-tiff-progress-bar');
        if (bar) bar.style.width = Math.max(4, Math.min(100, pct)) + '%';
    }

    function insertDecodedImageOnCanvas(dataUrl, dropCoords) {
        if (typeof window.insertSmartImage === 'function') {
            window.insertSmartImage(dataUrl, null, dropCoords || null);
            return;
        }
        if (typeof createWrapper === 'function') {
            const el = createWrapper(`<img src="${dataUrl}">`);
            if (el) {
                el.setAttribute('data-type', 'image');
                if (typeof window.applyDefaultImageLockRatio === 'function') {
                    window.applyDefaultImageLockRatio(el);
                }
                if (window.DimensionControlService && typeof window.DimensionControlService.sync === 'function') {
                    window.DimensionControlService.sync(el, true);
                }
                if (typeof updateThumbnails === 'function') updateThumbnails();
                if (typeof pushHistory === 'function') pushHistory();
            }
        }
    }

    function swapDecodedImageIntoTarget(targetEl, dataUrl) {
        if (!targetEl) {
            insertDecodedImageOnCanvas(dataUrl, null);
            return;
        }
        const img = targetEl.querySelector('.element-content img') || targetEl.querySelector('img');
        if (!img) {
            insertDecodedImageOnCanvas(dataUrl, null);
            return;
        }
        img.src = dataUrl;
        const finishSwap = () => {
            if (typeof updateThumbnails === 'function') updateThumbnails();
            if (typeof pushHistory === 'function') pushHistory();
        };
        if (typeof window.setImageFitMode === 'function') {
            window.setImageFitMode(targetEl, 'cover', {
                img: img,
                isReplacement: true,
                onDone: finishSwap,
                skipHistory: true
            });
        } else if (typeof window.applyProportionalCoverFit === 'function') {
            window.applyProportionalCoverFit(targetEl, img, finishSwap);
        } else {
            img.removeAttribute('crossorigin');
            img.style.objectFit = 'fill';
            targetEl.removeAttribute('data-is-placeholder');
            finishSwap();
        }
    }

    function buildFittedImageElementData(dataUrl, naturalW, naturalH, pageW, pageH, altBase, marginPx) {
        const margin = (typeof marginPx === 'number' && marginPx >= 0) ? marginPx : 24;
        const maxW = Math.max(40, pageW - margin * 2);
        const maxH = Math.max(40, pageH - margin * 2);
        const natW = Math.max(1, naturalW || 300);
        const natH = Math.max(1, naturalH || 200);
        const ratio = Math.min(maxW / natW, maxH / natH);
        const finalW = Math.max(20, Math.round(natW * ratio));
        const finalH = Math.max(20, Math.round(natH * ratio));
        const posX = Math.max(0, Math.round((pageW - finalW) / 2));
        const posY = Math.max(0, Math.round((pageH - finalH) / 2));

        return {
            left: posX + 'px',
            top: posY + 'px',
            width: finalW + 'px',
            height: finalH + 'px',
            transform: 'none',
            zIndex: 10,
            type: 'image',
            imgSrc: dataUrl,
            altText: altBase || '',
            scaleX: '1',
            scaleY: '1',
            imgStyle: {
                width: '100%',
                height: '100%',
                top: '0px',
                left: '0px',
                position: 'absolute',
                objectFit: 'fill'
            }
        };
    }

    function getBasePageTemplate() {
        const paperEl = document.getElementById('paper');
        const activeIdx = (typeof state !== 'undefined' && typeof state.currentPageIndex === 'number') ? state.currentPageIndex : 0;
        const activePage = (typeof state !== 'undefined' && Array.isArray(state.pages))
            ? (state.pages[activeIdx] || state.pages[0] || null)
            : null;
        const rawW = (activePage && parseFloat(activePage.width)) || (paperEl && parseFloat(paperEl.style.width)) || 794;
        const rawH = (activePage && parseFloat(activePage.height)) || (paperEl && parseFloat(paperEl.style.height)) || 1123;
        return {
            widthPx: rawW,
            heightPx: rawH,
            shortSide: Math.min(rawW, rawH),
            longSide: Math.max(rawW, rawH),
            dpi: (activePage && activePage.dpi) || (typeof state !== 'undefined' && state.dpi) || 96,
            unit: (activePage && activePage.unit) || (typeof state !== 'undefined' && state.unit) || 'cm',
            header: (activePage && activePage.header) ? activePage.header : '',
            footer: (activePage && activePage.footer) ? activePage.footer : '',
            borderStyle: (activePage && activePage.borderStyle) ? activePage.borderStyle : 'none'
        };
    }

    async function importTiffPagesBatch(session, mode) {
        if (!session || session.pageCount < 1) return;
        const total = session.pageCount;
        const baseName = String(session.fileName || 'TIFF').replace(/\.[^/.]+$/, '');
        const baseTpl = getBasePageTemplate();
        const matchScanOrientation = (mode === 'blankDocument' || mode === 'newPublication');
        const isInsertAfterCurrent = (mode === 'afterCurrent');

        showProgressModal(
            tr('Importing TIFF Pages...'),
            trFmt('Decoding TIFF page {0} of {1}...', 1, total),
            Math.round((1 / (total + 1)) * 100)
        );
        await yieldToUi();

        try {
            if (typeof state === 'undefined') window.state = { pages: [] };
            if (!Array.isArray(state.pages)) state.pages = [];

            if (!matchScanOrientation && typeof serializeCurrentPage === 'function' &&
                state.pages.length > 0 && typeof state.currentPageIndex === 'number' && state.pages[state.currentPageIndex]) {
                state.pages[state.currentPageIndex] = serializeCurrentPage();
            }

            const newPages = [];
            for (let i = 0; i < total; i++) {
                updateProgressModal(
                    trFmt('Decoding TIFF page {0} of {1}...', i + 1, total),
                    Math.round(((i + 0.4) / total) * 95)
                );
                await yieldToUi();

                const rendered = await session.renderPage(i, { maxEdge: DEFAULT_MAX_EDGE });
                let pageW = baseTpl.widthPx;
                let pageH = baseTpl.heightPx;

                if (matchScanOrientation) {
                    const isScanLandscape = rendered.width > rendered.height;
                    pageW = isScanLandscape ? baseTpl.longSide : baseTpl.shortSide;
                    pageH = isScanLandscape ? baseTpl.shortSide : baseTpl.longSide;
                }

                const marginPx = matchScanOrientation ? 0 : 24;
                const imgElData = buildFittedImageElementData(
                    rendered.dataUrl,
                    rendered.width,
                    rendered.height,
                    pageW,
                    pageH,
                    baseName + ' - ' + (i + 1),
                    marginPx
                );

                newPages.push({
                    id: Date.now() + i + Math.random(),
                    orientation: pageW >= pageH ? 'landscape' : 'portrait',
                    width: Math.round(pageW) + 'px',
                    height: Math.round(pageH) + 'px',
                    dpi: baseTpl.dpi,
                    unit: baseTpl.unit,
                    background: '#ffffff',
                    header: matchScanOrientation ? '' : baseTpl.header,
                    footer: matchScanOrientation ? '' : baseTpl.footer,
                    borderStyle: matchScanOrientation ? 'none' : baseTpl.borderStyle,
                    elements: [imgElData],
                    thumb: ''
                });

                updateProgressModal(
                    trFmt('Decoding TIFF page {0} of {1}...', i + 1, total),
                    Math.round(((i + 1) / total) * 95)
                );
                await yieldToUi();
            }

            let targetPageIndex = 0;
            if (mode === 'newPublication') {
                if (typeof window.notifyDesktopNewDocument === 'function') {
                    window.notifyDesktopNewDocument(true);
                }
                const titleEl = document.getElementById('doc-title');
                if (titleEl) titleEl.innerText = baseName || 'Imported_TIFF';
                state.pages = newPages;
                state.hasMasterPage = false;
                state.headersVisible = false;
                state.showHeaderFooterOnFirstPage = true;
                state.fontScheme = null;
                state.history = [];
                state.historyIndex = -1;
                state.currentPageIndex = 0;
                targetPageIndex = 0;
            } else if (mode === 'blankDocument') {
                const titleEl = document.getElementById('doc-title');
                if (titleEl && window.OPI18n && typeof window.OPI18n.isDefaultDocumentTitle === 'function' && window.OPI18n.isDefaultDocumentTitle(titleEl.innerText)) {
                    titleEl.innerText = baseName || titleEl.innerText;
                }
                state.pages = newPages;
                state.currentPageIndex = 0;
                targetPageIndex = 0;
            } else if (isInsertAfterCurrent) {
                const insertIdx = Math.min(state.pages.length, (typeof state.currentPageIndex === 'number' ? state.currentPageIndex : 0) + 1);
                Array.prototype.splice.apply(state.pages, [insertIdx, 0].concat(newPages));
                state.currentPageIndex = insertIdx;
                targetPageIndex = insertIdx;
            } else {
                // Append to end of publication
                const insertIdx = state.pages.length;
                state.pages = state.pages.concat(newPages);
                state.currentPageIndex = insertIdx;
                targetPageIndex = insertIdx;
            }

            if (typeof renderPage === 'function' && state.pages[targetPageIndex]) {
                renderPage(state.pages[targetPageIndex]);
            }
            if (mode === 'newPublication' && typeof window.resetImportedDocumentUiState === 'function') {
                window.resetImportedDocumentUiState();
            }
            if (typeof updateSidebar === 'function') updateSidebar();
            if (typeof updateThumbnails === 'function') updateThumbnails();
            // Single atomic history entry so one Ctrl+Z removes all added pages cleanly
            if (typeof pushHistory === 'function') pushHistory();

            const statusMsg = document.getElementById('status-msg');
            if (statusMsg) {
                statusMsg.innerText = trFmt('Imported {0} TIFF pages', total);
            }
            if (typeof DialogSystem !== 'undefined') DialogSystem.close();
        } catch (err) {
            if (typeof DialogSystem !== 'undefined') DialogSystem.close();
            showErrorAlert(err && err.message ? err.message : tr('Failed to import TIFF pages.'));
        }
    }

    function dataUrlToPngFile(dataUrl, originalName) {
        const parts = String(dataUrl || '').split(',');
        const bstr = atob(parts[1] || '');
        const u8 = new Uint8Array(bstr.length);
        for (let i = 0; i < bstr.length; i++) u8[i] = bstr.charCodeAt(i);
        const blob = new Blob([u8], { type: 'image/png' });
        const pngName = String(originalName || 'image').replace(/\.tiff?$/i, '') + '.png';
        return new File([blob], pngName, { type: 'image/png' });
    }

    function waitForDialogIdle() {
        return new Promise((resolve) => {
            const check = () => {
                const overlay = document.getElementById('custom-dialog-overlay');
                if (!overlay || overlay.style.display === 'none' || overlay.style.display === '') {
                    resolve();
                } else {
                    setTimeout(check, 120);
                }
            };
            check();
        });
    }

    function confirmReplaceDirtyPublication(onConfirmed, onCancelled) {
        if (!isDocumentDirty()) {
            onConfirmed();
            return;
        }
        const html = `<p style="margin:0; font-size:13px; line-height:1.5; color:var(--ui-text, #1e293b);">${escapeHtml(tr('Opening as a new publication will replace your current document. Any unsaved changes will be lost. Continue?'))}</p>`;
        if (typeof DialogSystem !== 'undefined' && typeof DialogSystem.show === 'function') {
            let done = false;
            const settleCancel = () => {
                if (done) return;
                done = true;
                window._dialogCancelHook = null;
                if (typeof onCancelled === 'function') onCancelled();
            };
            DialogSystem.show(
                tr('Replace Current Publication?'),
                html,
                () => {
                    if (done) return;
                    done = true;
                    window._dialogCancelHook = null;
                    setTimeout(onConfirmed, 0);
                },
                false,
                tr('Open as New')
            );
            window._dialogCancelHook = settleCancel;
        } else if (window.confirm(tr('Opening as a new publication will replace your current document. Any unsaved changes will be lost. Continue?'))) {
            onConfirmed();
        } else if (typeof onCancelled === 'function') {
            onCancelled();
        }
    }

    // -------------------------------------------------------------------------
    // Multi-Page TIFF Picker Modal (Light & Dark Mode Parity)
    // -------------------------------------------------------------------------

    function openMultiPageModal(session, config) {
        return new Promise((resolve) => {
            const pageCount = session.pageCount;
            const context = (config && config.context) || 'canvas-active';
            let selectedIndex = 0;
            let settled = false;
            let cancelled = false;

            const finish = (choice) => {
                if (settled) return;
                settled = true;
                cancelled = true;
                window._dialogCancelHook = null;
                resolve(choice);
            };

            const fileLabel = escapeHtml(session.fileName || 'image.tiff');
            const title = trFmt('Multi-Page TIFF ({0} pages)', pageCount);
            const subtitle = tr('Select a page thumbnail below, double-click to insert immediately, or import all pages.');

            let buttonsHtml = '';
            if (context === 'canvas-active') {
                buttonsHtml = `
                    <button type="button" class="op-tiff-btn op-tiff-btn-secondary" data-tiff-action="cancel">${escapeHtml(tr('Cancel'))}</button>
                    <button type="button" class="op-tiff-btn op-tiff-btn-secondary" data-tiff-action="insert-selected">${escapeHtml(tr('Insert selected page as picture'))}</button>
                    <button type="button" class="op-tiff-btn op-tiff-btn-primary" data-tiff-action="add-after-current">${escapeHtml(trFmt('Add all {0} pages after current page', pageCount))}</button>
                `;
            } else if (context === 'target-swap') {
                buttonsHtml = `
                    <button type="button" class="op-tiff-btn op-tiff-btn-secondary" data-tiff-action="cancel">${escapeHtml(tr('Cancel'))}</button>
                    <button type="button" class="op-tiff-btn op-tiff-btn-secondary" data-tiff-action="insert-selected">${escapeHtml(tr('Insert selected page on canvas'))}</button>
                    <button type="button" class="op-tiff-btn op-tiff-btn-secondary" data-tiff-action="add-to-pub">${escapeHtml(trFmt('Add all {0} pages to publication', pageCount))}</button>
                    <button type="button" class="op-tiff-btn op-tiff-btn-primary" data-tiff-action="place-in-frame">${escapeHtml(tr('Place selected page in this frame'))}</button>
                `;
            } else if (context === 'canvas-blank') {
                buttonsHtml = `
                    <button type="button" class="op-tiff-btn op-tiff-btn-secondary" data-tiff-action="cancel">${escapeHtml(tr('Cancel'))}</button>
                    <button type="button" class="op-tiff-btn op-tiff-btn-secondary" data-tiff-action="insert-selected">${escapeHtml(tr('Insert selected page as picture'))}</button>
                    <button type="button" class="op-tiff-btn op-tiff-btn-primary" data-tiff-action="open-blank-pages">${escapeHtml(trFmt('Open all {0} pages as pages', pageCount))}</button>
                `;
            } else if (context === 'change-picture' || context === 'placeholder-dblclick') {
                buttonsHtml = `
                    <button type="button" class="op-tiff-btn op-tiff-btn-secondary" data-tiff-action="cancel">${escapeHtml(tr('Cancel'))}</button>
                    <button type="button" class="op-tiff-btn op-tiff-btn-secondary" data-tiff-action="add-to-pub">${escapeHtml(trFmt('Add all {0} pages to publication', pageCount))}</button>
                    <button type="button" class="op-tiff-btn op-tiff-btn-primary" data-tiff-action="place-in-frame">${escapeHtml(tr('Place selected page in frame'))}</button>
                `;
            } else if (context === 'insert-picture') {
                buttonsHtml = `
                    <button type="button" class="op-tiff-btn op-tiff-btn-secondary" data-tiff-action="cancel">${escapeHtml(tr('Cancel'))}</button>
                    <button type="button" class="op-tiff-btn op-tiff-btn-secondary" data-tiff-action="add-to-pub">${escapeHtml(trFmt('Add all {0} pages to publication', pageCount))}</button>
                    <button type="button" class="op-tiff-btn op-tiff-btn-primary" data-tiff-action="insert-selected">${escapeHtml(tr('Insert selected page'))}</button>
                `;
            } else if (context === 'data-url-callback') {
                buttonsHtml = `
                    <button type="button" class="op-tiff-btn op-tiff-btn-secondary" data-tiff-action="cancel">${escapeHtml(tr('Cancel'))}</button>
                    <button type="button" class="op-tiff-btn op-tiff-btn-primary" data-tiff-action="pick-data-url">${escapeHtml(tr('Use selected page'))}</button>
                `;
            } else {
                // file-open
                buttonsHtml = `
                    <button type="button" class="op-tiff-btn op-tiff-btn-secondary" data-tiff-action="cancel">${escapeHtml(tr('Cancel'))}</button>
                    <button type="button" class="op-tiff-btn op-tiff-btn-secondary" data-tiff-action="insert-selected">${escapeHtml(tr('Insert selected page as picture'))}</button>
                    <button type="button" class="op-tiff-btn op-tiff-btn-secondary" data-tiff-action="add-after-current">${escapeHtml(trFmt('Add all {0} pages to current publication', pageCount))}</button>
                    <button type="button" class="op-tiff-btn op-tiff-btn-primary" data-tiff-action="open-new-pub">${escapeHtml(tr('Open as new publication'))}</button>
                `;
            }

            const dblClickAction = (context === 'target-swap' || context === 'change-picture' || context === 'placeholder-dblclick')
                ? 'place-in-frame'
                : (context === 'data-url-callback' ? 'pick-data-url' : 'insert-selected');

            let gridCardsHtml = '';
            for (let i = 0; i < pageCount; i++) {
                const info = session.getPageInfo(i);
                const dimLabel = info ? (info.width + ' x ' + info.height) : '';
                gridCardsHtml += `
                    <button type="button" class="op-tiff-thumb-card${i === 0 ? ' is-selected' : ''}" data-page-index="${i}" title="${escapeHtml(trFmt('Page {0}', i + 1) + (dimLabel ? ' (' + dimLabel + ' px)' : ''))}">
                        <div class="op-tiff-thumb-frame">
                            <span class="op-tiff-thumb-loading"><i class="fas fa-circle-notch fa-spin"></i></span>
                            <img class="op-tiff-thumb-img" alt="${escapeHtml(trFmt('Page {0}', i + 1))}" style="display:none;" />
                            <span class="op-tiff-thumb-check" aria-hidden="true"><i class="fas fa-check"></i></span>
                        </div>
                        <span class="op-tiff-thumb-label">${escapeHtml(trFmt('Page {0}', i + 1))}</span>
                    </button>
                `;
            }

            const modalHtml = `
                <style>
                    .op-tiff-modal { font-family: 'Segoe UI', system-ui, sans-serif; color: var(--ui-text, #1e293b); width: 100%; box-sizing: border-box; }
                    .op-tiff-filebar { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; font-size: 12.5px; color: var(--ui-text-muted, #64748b); }
                    .op-tiff-filename { font-weight: 600; color: var(--ui-text, #0f172a); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 72%; }
                    .op-tiff-sub { margin: 0 0 12px 0; font-size: 12.5px; line-height: 1.45; color: var(--ui-text-muted, #64748b); }
                    .op-tiff-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 10px; max-height: 330px; overflow-y: auto; padding: 8px; border: 1px solid var(--ui-border, #e2e8f0); border-radius: 8px; background: var(--ui-surface-bg, #f8fafc); box-sizing: border-box; }
                    #custom-dialog-box .op-tiff-thumb-card { display: flex; flex-direction: column; align-items: center; gap: 6px; margin: 0; padding: 7px; border-radius: 8px; border: 2px solid transparent; box-shadow: none; background: var(--ui-panel-bg, #ffffff); cursor: pointer; transition: border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease; color: var(--ui-text, #1e293b); text-align: center; }
                    #custom-dialog-box .op-tiff-thumb-card:hover { border-color: var(--ui-border, #cbd5e1); box-shadow: none; }
                    #custom-dialog-box .op-tiff-thumb-card.is-selected { border-color: var(--ui-theme-color, #007670); box-shadow: 0 0 0 2px color-mix(in srgb, var(--ui-theme-color, #007670) 22%, transparent); }
                    .op-tiff-thumb-frame { position: relative; width: 92px; height: 112px; display: flex; align-items: center; justify-content: center; background: #ffffff; border: 1px solid var(--ui-border, #e2e8f0); border-radius: 4px; overflow: hidden; }
                    .op-tiff-thumb-img { max-width: 100%; max-height: 100%; object-fit: contain; display: block; }
                    .op-tiff-thumb-loading { font-size: 16px; color: var(--ui-text-muted, #94a3b8); }
                    .op-tiff-thumb-check { position: absolute; top: 4px; inset-inline-end: 4px; width: 18px; height: 18px; border-radius: 50%; background: var(--ui-theme-color, #007670); color: var(--ui-theme-contrast, #ffffff); display: none; align-items: center; justify-content: center; font-size: 10px; box-shadow: 0 1px 3px rgba(0,0,0,0.28); }
                    #custom-dialog-box .op-tiff-thumb-card.is-selected .op-tiff-thumb-check { display: flex; }
                    .op-tiff-thumb-label { font-size: 11.5px; font-weight: 600; color: var(--ui-text, #1e293b); }
                    .op-tiff-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 14px; }
                    #custom-dialog-box .op-tiff-btn { margin: 0; padding: 8px 13px; border-radius: 6px; font-size: 12.5px; font-weight: 600; cursor: pointer; border: 1px solid transparent; box-shadow: none; transition: filter 0.15s ease, background 0.15s ease; }
                    #custom-dialog-box .op-tiff-btn-primary { background: var(--ui-theme-color, #007670); color: var(--ui-theme-contrast, #ffffff); }
                    #custom-dialog-box .op-tiff-btn-primary:hover { filter: brightness(1.06); }
                    #custom-dialog-box .op-tiff-btn-secondary { background: var(--ui-surface-bg, #f1f5f9); color: var(--ui-text, #334155); border-color: var(--ui-border, #cbd5e1); }
                    #custom-dialog-box .op-tiff-btn-secondary:hover { filter: brightness(0.96); }
                    body.bright-theme #custom-dialog-box .op-tiff-btn-primary, body.bright-theme .op-tiff-thumb-check { color: #111111; }
                    body.dark-mode .op-tiff-filename, body.dark-mode .op-tiff-thumb-label { color: #f1f5f9; }
                    body.dark-mode .op-tiff-sub, body.dark-mode .op-tiff-filebar { color: #94a3b8; }
                    body.dark-mode .op-tiff-grid { background: #0f172a; border-color: #334155; }
                    body.dark-mode #custom-dialog-box .op-tiff-thumb-card { background: #1e293b; color: #f1f5f9; }
                    body.dark-mode #custom-dialog-box .op-tiff-thumb-card:hover { border-color: #475569; }
                    body.dark-mode .op-tiff-thumb-frame { background: #0b1120; border-color: #334155; }
                    body.dark-mode #custom-dialog-box .op-tiff-btn-secondary { background: #1e293b; color: #e2e8f0; border-color: #475569; }
                    body.dark-mode #custom-dialog-box .op-tiff-btn-secondary:hover { background: #334155; filter: none; }
                </style>
                <div class="op-tiff-modal" id="op-tiff-picker-modal">
                    <div class="op-tiff-filebar">
                        <span class="op-tiff-filename" title="${fileLabel}"><i class="fas fa-images" style="margin-inline-end:6px; color:var(--ui-theme-color, #007670);"></i>${fileLabel}</span>
                        <span id="op-tiff-selected-indicator">${escapeHtml(trFmt('Page {0} of {1}', 1, pageCount))}</span>
                    </div>
                    <p class="op-tiff-sub">${escapeHtml(subtitle)}</p>
                    <div class="op-tiff-grid" id="op-tiff-thumb-grid" role="listbox" aria-label="${escapeHtml(title)}">
                        ${gridCardsHtml}
                    </div>
                    <div class="op-tiff-actions" id="op-tiff-actions">
                        ${buttonsHtml}
                    </div>
                </div>
            `;

            DialogSystem.show(title, modalHtml, null, true);

            const box = document.getElementById('custom-dialog-box');
            if (box) {
                box.style.width = 'min(640px, 94vw)';
                box.style.maxWidth = '94vw';
            }
            const defaultConfirm = document.getElementById('custom-dialog-confirm');
            if (defaultConfirm) defaultConfirm.style.display = 'none';
            const footer = box ? box.querySelector('.custom-dialog-footer') : null;
            if (footer) footer.style.display = 'none';

            window._dialogCancelHook = () => {
                finish({ action: 'cancel', pageIndex: selectedIndex });
            };

            const grid = document.getElementById('op-tiff-thumb-grid');
            const indicator = document.getElementById('op-tiff-selected-indicator');
            const selectCard = (idx) => {
                selectedIndex = idx;
                if (grid) {
                    grid.querySelectorAll('.op-tiff-thumb-card').forEach((card) => {
                        const isMatch = parseInt(card.getAttribute('data-page-index'), 10) === idx;
                        card.classList.toggle('is-selected', isMatch);
                        card.setAttribute('aria-selected', isMatch ? 'true' : 'false');
                    });
                }
                if (indicator) {
                    indicator.textContent = trFmt('Page {0} of {1}', idx + 1, pageCount);
                }
            };

            if (grid) {
                grid.addEventListener('click', (e) => {
                    const card = e.target && e.target.closest ? e.target.closest('.op-tiff-thumb-card') : null;
                    if (!card) return;
                    const idx = parseInt(card.getAttribute('data-page-index'), 10);
                    if (!Number.isNaN(idx)) selectCard(idx);
                });
                grid.addEventListener('dblclick', (e) => {
                    const card = e.target && e.target.closest ? e.target.closest('.op-tiff-thumb-card') : null;
                    if (!card) return;
                    const idx = parseInt(card.getAttribute('data-page-index'), 10);
                    if (!Number.isNaN(idx)) {
                        selectCard(idx);
                        window._dialogCancelHook = null;
                        DialogSystem.close();
                        finish({ action: dblClickAction, pageIndex: idx });
                    }
                });
            }

            const actionsEl = document.getElementById('op-tiff-actions');
            if (actionsEl) {
                actionsEl.addEventListener('click', (e) => {
                    const btn = e.target && e.target.closest ? e.target.closest('[data-tiff-action]') : null;
                    if (!btn) return;
                    const action = btn.getAttribute('data-tiff-action');
                    window._dialogCancelHook = null;
                    DialogSystem.close();
                    finish({ action, pageIndex: selectedIndex });
                });
            }

            // Lazily render thumbnails sequentially so the modal opens instantaneously
            (async () => {
                for (let i = 0; i < pageCount; i++) {
                    if (cancelled) break;
                    try {
                        const thumb = await session.renderThumbnail(i, DEFAULT_THUMB_EDGE);
                        if (cancelled) break;
                        const card = grid ? grid.querySelector(`.op-tiff-thumb-card[data-page-index="${i}"]`) : null;
                        if (card) {
                            const img = card.querySelector('.op-tiff-thumb-img');
                            const spinner = card.querySelector('.op-tiff-thumb-loading');
                            if (img) {
                                img.src = thumb.dataUrl;
                                img.style.display = 'block';
                            }
                            if (spinner) spinner.style.display = 'none';
                        }
                    } catch (err) {
                        const card = grid ? grid.querySelector(`.op-tiff-thumb-card[data-page-index="${i}"]`) : null;
                        if (card) {
                            const spinner = card.querySelector('.op-tiff-thumb-loading');
                            if (spinner) spinner.innerHTML = '<i class="fas fa-exclamation-triangle"></i>';
                        }
                    }
                    await yieldToUi();
                }
            })();
        });
    }

    // -------------------------------------------------------------------------
    // Sequential Queue for Multi-Page TIFF Modals (Never Stack Modals)
    // -------------------------------------------------------------------------

    const modalQueue = [];
    let isQueueRunning = false;

    function enqueueModalTask(taskFn) {
        return new Promise((resolve) => {
            modalQueue.push(async () => {
                try {
                    const res = await taskFn();
                    resolve(res);
                } catch (err) {
                    console.error('[OP_TIFF] Queue task failed:', err);
                    resolve(null);
                }
            });
            if (!isQueueRunning) drainModalQueue();
        });
    }

    async function drainModalQueue() {
        if (isQueueRunning) return;
        isQueueRunning = true;
        try {
            while (modalQueue.length > 0) {
                const next = modalQueue.shift();
                await next();
            }
        } finally {
            isQueueRunning = false;
        }
    }

    // -------------------------------------------------------------------------
    // Unified Entry-Point Handlers
    // -------------------------------------------------------------------------

    async function executeMultiPageChoice(session, choice, opts) {
        const options = opts || {};
        if (!choice || !choice.action || choice.action === 'cancel') return null;

        const action = choice.action;
        const pageIndex = typeof choice.pageIndex === 'number' ? choice.pageIndex : 0;

        if (action === 'insert-selected') {
            const rendered = await session.renderPage(pageIndex, { maxEdge: DEFAULT_MAX_EDGE });
            insertDecodedImageOnCanvas(rendered.dataUrl, options.dropCoords || null);
            return rendered.dataUrl;
        }
        if (action === 'place-in-frame') {
            const rendered = await session.renderPage(pageIndex, { maxEdge: DEFAULT_MAX_EDGE });
            swapDecodedImageIntoTarget(options.targetEl, rendered.dataUrl);
            return rendered.dataUrl;
        }
        if (action === 'pick-data-url') {
            const rendered = await session.renderPage(pageIndex, { maxEdge: DEFAULT_MAX_EDGE });
            if (typeof options.onDataUrl === 'function') options.onDataUrl(rendered.dataUrl, rendered);
            return rendered.dataUrl;
        }
        if (action === 'add-after-current') {
            await importTiffPagesBatch(session, 'afterCurrent');
            return true;
        }
        if (action === 'add-to-pub') {
            await importTiffPagesBatch(session, 'appendEnd');
            return true;
        }
        if (action === 'open-blank-pages') {
            await importTiffPagesBatch(session, 'blankDocument');
            return true;
        }
        if (action === 'open-new-pub') {
            return await new Promise((resolve) => {
                confirmReplaceDirtyPublication(
                    async () => {
                        await importTiffPagesBatch(session, 'newPublication');
                        resolve(true);
                    },
                    () => resolve(null)
                );
            });
        }
        return null;
    }

    async function handleSingleTiff(file, opts) {
        const options = opts || {};
        const context = options.context || 'canvas-active';

        let session;
        try {
            session = await inspectTiff(file);
        } catch (err) {
            showErrorAlert(err && err.message ? err.message : tr('Could not open this TIFF image.'));
            return null;
        }

        // Single-page TIFF (1 real page) -> silent zero-modal path
        if (session.pageCount === 1) {
            try {
                if (context === 'file-open' && isBlankNewDocument()) {
                    await importTiffPagesBatch(session, 'blankDocument');
                    return true;
                }
                const rendered = await session.renderPage(0, { maxEdge: DEFAULT_MAX_EDGE });
                if (context === 'target-swap' || context === 'change-picture' || context === 'placeholder-dblclick') {
                    swapDecodedImageIntoTarget(options.targetEl, rendered.dataUrl);
                } else if (context === 'data-url-callback') {
                    if (typeof options.onDataUrl === 'function') options.onDataUrl(rendered.dataUrl, rendered);
                } else {
                    // canvas-active, canvas-blank, insert-picture, or file-open on an active document
                    insertDecodedImageOnCanvas(rendered.dataUrl, options.dropCoords || null);
                }
                return rendered.dataUrl;
            } catch (err) {
                showErrorAlert(err && err.message ? err.message : tr('Failed to decode TIFF image.'));
                return null;
            } finally {
                session.dispose();
            }
        }

        // Multi-page TIFF (2+ real pages) -> queue modal sequentially so modals never stack
        return enqueueModalTask(async () => {
            try {
                await waitForDialogIdle();
                const resolvedContext = (context === 'canvas-drop')
                    ? (isBlankNewDocument() ? 'canvas-blank' : 'canvas-active')
                    : context;
                const choice = await openMultiPageModal(session, { context: resolvedContext });
                return await executeMultiPageChoice(session, choice, options);
            } catch (err) {
                showErrorAlert(err && err.message ? err.message : tr('Failed to import TIFF image.'));
                return null;
            } finally {
                session.dispose();
            }
        });
    }

    function handleDropOnTarget(file, targetEl, dropCoords) {
        return handleSingleTiff(file, {
            context: 'target-swap',
            targetEl: targetEl,
            dropCoords: dropCoords || null
        });
    }

    function handleTargetReplacement(file, targetEl, opts) {
        const context = (opts && opts.context) || 'change-picture';
        return handleSingleTiff(file, {
            context: context,
            targetEl: targetEl
        });
    }

    function handleFileOpen(file) {
        if (typeof DashboardSystem !== 'undefined' && DashboardSystem && typeof DashboardSystem.close === 'function') {
            try { DashboardSystem.close(); } catch (err) {}
        }
        return handleSingleTiff(file, { context: 'file-open' });
    }

    function decodeFileToDataUrl(file, onDataUrl) {
        return handleSingleTiff(file, {
            context: 'data-url-callback',
            onDataUrl: onDataUrl
        });
    }

    async function handleMixedImageBatch(fileList, dropCoords, opts) {
        const files = Array.from(fileList || []).filter(Boolean);
        if (files.length === 0) return;

        const options = opts || {};
        const context = options.context || 'canvas-drop';

        const regularImages = [];
        const tiffFiles = [];

        for (let i = 0; i < files.length; i++) {
            const f = files[i];
            if (await isTiffFileOrMagic(f)) {
                tiffFiles.push(f);
            } else if (f.type && f.type.startsWith('image/')) {
                regularImages.push(f);
            }
        }

        // Single TIFF only
        if (tiffFiles.length === 1 && regularImages.length === 0) {
            await handleSingleTiff(tiffFiles[0], {
                context: context,
                dropCoords: dropCoords || null
            });
            return;
        }

        // Inspect TIFFs first so single-page TIFFs can flow seamlessly alongside regular images,
        // while multi-page TIFFs queue their modals cleanly after.
        const decodedSingleTiffFiles = [];
        const multiPageSessions = [];

        for (let i = 0; i < tiffFiles.length; i++) {
            const tf = tiffFiles[i];
            try {
                const session = await inspectTiff(tf);
                if (session.pageCount === 1) {
                    const rendered = await session.renderPage(0, { maxEdge: DEFAULT_MAX_EDGE });
                    session.dispose();
                    const pngFile = dataUrlToPngFile(rendered.dataUrl, tf.name);
                    decodedSingleTiffFiles.push(pngFile);
                } else {
                    multiPageSessions.push({ file: tf, session });
                }
            } catch (err) {
                showErrorAlert(err && err.message ? err.message : tr('Could not open this TIFF image.'));
            }
        }

        const combinedStandard = regularImages.concat(decodedSingleTiffFiles);
        if (combinedStandard.length > 0 && typeof window._opHandleStandardBatchImageFiles === 'function') {
            window._opHandleStandardBatchImageFiles(combinedStandard, dropCoords || null);
        } else if (combinedStandard.length === 1 && typeof window.insertSmartImage === 'function') {
            const reader = new FileReader();
            reader.onload = (evt) => window.insertSmartImage(evt.target.result, null, dropCoords || null);
            reader.readAsDataURL(combinedStandard[0]);
        }

        // Queue any multi-page TIFF modals sequentially (waiting for any batch modal to close first)
        for (let i = 0; i < multiPageSessions.length; i++) {
            const item = multiPageSessions[i];
            enqueueModalTask(async () => {
                try {
                    await waitForDialogIdle();
                    const resolvedContext = (context === 'canvas-drop')
                        ? (isBlankNewDocument() ? 'canvas-blank' : 'canvas-active')
                        : context;
                    const choice = await openMultiPageModal(item.session, { context: resolvedContext });
                    return await executeMultiPageChoice(item.session, choice, {
                        dropCoords: dropCoords || null
                    });
                } catch (err) {
                    showErrorAlert(err && err.message ? err.message : tr('Failed to import TIFF image.'));
                    return null;
                } finally {
                    item.session.dispose();
                }
            });
        }
    }

    window.OP_TIFF = {
        isTiffFile,
        sniffTiffMagic,
        isTiffFileOrMagic,
        inspectTiff,
        isBlankNewDocument,
        handleSingleTiff,
        handleDropOnTarget,
        handleTargetReplacement,
        handleFileOpen,
        decodeFileToDataUrl,
        handleMixedImageBatch
    };
})();
