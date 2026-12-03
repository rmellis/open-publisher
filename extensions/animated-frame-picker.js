// Open Publisher Animated Image Frame Picker
// Freezes animated .gif, .webp, and .apng images to a static PNG frame and provides an inline hover frame scrubber.
(function () {
    'use strict';

    const MAX_CACHE_ENTRIES = 24;
    const MAX_FRAMES_PER_ENTRY = 60;

    const _metaCache = new Map();
    const _inflightInspect = new Map();
    const _renderSeq = new WeakMap();
    let _thumbDebounceTimer = null;

    function isCandidateAnimatedSrc(src) {
        if (!src || typeof src !== 'string') return false;
        const s = src.trim();
        if (!s) return false;
        if (/^data:image\/(gif|webp|png|apng)(?:[;,]|$)/i.test(s)) return true;
        if (/^data:/i.test(s)) return false;
        const cleanPath = s.split('#')[0].split('?')[0];
        return /\.(gif|webp|png|apng)$/i.test(cleanPath);
    }

    function detectMimeFromSrc(src) {
        if (!src || typeof src !== 'string') return '';
        const s = src.trim();
        const dataMatch = s.match(/^data:(image\/[a-z0-9.+-]+)(?:[;,]|$)/i);
        if (dataMatch) {
            const mime = dataMatch[1].toLowerCase();
            if (mime === 'image/apng') return 'image/png';
            if (mime === 'image/gif' || mime === 'image/webp' || mime === 'image/png') return mime;
            return mime;
        }
        const cleanPath = s.split('#')[0].split('?')[0].toLowerCase();
        if (cleanPath.endsWith('.gif')) return 'image/gif';
        if (cleanPath.endsWith('.webp')) return 'image/webp';
        if (cleanPath.endsWith('.png') || cleanPath.endsWith('.apng')) return 'image/png';
        return '';
    }

    function decodeBase64ToUint8Array(b64) {
        const cleanB64 = String(b64 || '').replace(/\s+/g, '');
        if (typeof atob === 'function') {
            const bin = atob(cleanB64);
            const out = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) {
                out[i] = bin.charCodeAt(i);
            }
            return out;
        }
        if (typeof Buffer !== 'undefined') {
            return new Uint8Array(Buffer.from(cleanB64, 'base64'));
        }
        throw new Error('Base64 decoder unavailable');
    }

    async function srcToUint8Array(src) {
        if (!src || typeof src !== 'string') throw new Error('Empty image source');
        const trimmed = src.trim();
        if (/^data:/i.test(trimmed)) {
            const commaIdx = trimmed.indexOf(',');
            if (commaIdx === -1) throw new Error('Malformed data URI');
            const header = trimmed.slice(0, commaIdx);
            const payload = trimmed.slice(commaIdx + 1);
            if (/;base64/i.test(header)) {
                return decodeBase64ToUint8Array(payload);
            }
            const decodedText = decodeURIComponent(payload);
            const bytes = new Uint8Array(decodedText.length);
            for (let i = 0; i < decodedText.length; i++) {
                bytes[i] = decodedText.charCodeAt(i) & 0xff;
            }
            return bytes;
        }
        if (typeof fetch !== 'function') {
            throw new Error('fetch unavailable for non-data URI');
        }
        const resp = await fetch(trimmed);
        if (!resp || !resp.ok) {
            throw new Error('Failed to fetch image bytes');
        }
        const buf = await resp.arrayBuffer();
        return new Uint8Array(buf);
    }

    function closeDecoderSafe(dec) {
        if (dec && typeof dec.close === 'function') {
            try { dec.close(); } catch (e) {}
        }
    }

    function setMetaCacheEntry(key, entry) {
        if (_metaCache.has(key)) {
            _metaCache.delete(key);
        }
        _metaCache.set(key, entry);
        while (_metaCache.size > MAX_CACHE_ENTRIES) {
            const oldestKey = _metaCache.keys().next().value;
            const oldestEntry = _metaCache.get(oldestKey);
            _metaCache.delete(oldestKey);
            if (oldestEntry && oldestEntry.decoder) {
                closeDecoderSafe(oldestEntry.decoder);
                oldestEntry.decoder = null;
            }
        }
    }

    function getMetaCacheEntry(key) {
        if (!_metaCache.has(key)) return null;
        const entry = _metaCache.get(key);
        _metaCache.delete(key);
        _metaCache.set(key, entry);
        return entry;
    }

    async function createDecoderForEntry(bytes, mimeType) {
        const DecoderCtor = typeof window !== 'undefined' ? window.ImageDecoder : null;
        if (typeof DecoderCtor !== 'function') return null;
        if (typeof DecoderCtor.isTypeSupported === 'function') {
            const supported = await DecoderCtor.isTypeSupported(mimeType);
            if (!supported) return null;
        }
        const decoder = new DecoderCtor({ data: bytes, type: mimeType });
        if (decoder.tracks && decoder.tracks.ready) {
            await decoder.tracks.ready;
        }
        return decoder;
    }

    async function inspectAnimatedSource(src) {
        if (!src || typeof src !== 'string') return null;
        const cached = getMetaCacheEntry(src);
        if (cached) return cached;
        if (_inflightInspect.has(src)) {
            return _inflightInspect.get(src);
        }

        const task = (async () => {
            const mimeType = detectMimeFromSrc(src);
            if (!mimeType) {
                return { isAnimated: false, frameCount: 1, mimeType: '' };
            }
            const DecoderCtor = typeof window !== 'undefined' ? window.ImageDecoder : null;
            if (typeof DecoderCtor !== 'function') {
                return { isAnimated: false, unsupportedDecoder: true, frameCount: 1, mimeType };
            }

            let decoder = null;
            try {
                const bytes = await srcToUint8Array(src);
                decoder = await createDecoderForEntry(bytes, mimeType);
                if (!decoder) {
                    return { isAnimated: false, unsupportedDecoder: true, frameCount: 1, mimeType };
                }
                const track = decoder.tracks && decoder.tracks.selectedTrack;
                const frameCount = Number((track && track.frameCount) || 0);
                if (!frameCount || frameCount <= 1) {
                    closeDecoderSafe(decoder);
                    decoder = null;
                    const staticEntry = {
                        isAnimated: false,
                        frameCount: frameCount || 1,
                        mimeType
                    };
                    setMetaCacheEntry(src, staticEntry);
                    return staticEntry;
                }

                const entry = {
                    isAnimated: true,
                    frameCount,
                    mimeType,
                    bytes,
                    decoder,
                    frameDataUrls: new Map()
                };
                setMetaCacheEntry(src, entry);
                return entry;
            } catch (e) {
                closeDecoderSafe(decoder);
                return { isAnimated: false, error: true, frameCount: 1, mimeType };
            } finally {
                _inflightInspect.delete(src);
            }
        })();

        _inflightInspect.set(src, task);
        return task;
    }

    function scheduleThumbnailRefresh() {
        if (typeof window === 'undefined' || typeof window.updateThumbnails !== 'function') return;
        if (_thumbDebounceTimer) clearTimeout(_thumbDebounceTimer);
        _thumbDebounceTimer = setTimeout(() => {
            _thumbDebounceTimer = null;
            try {
                if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
            } catch (e) {}
        }, 60);
    }

    function commitHistoryChange() {
        scheduleThumbnailRefresh();
        if (typeof window !== 'undefined' && typeof window.pushHistory === 'function') {
            try { window.pushHistory(); } catch (e) {}
        }
    }

    function resolveImageFromPubEl(pubEl) {
        if (!pubEl || typeof pubEl.querySelector !== 'function') return null;
        return pubEl.querySelector('.element-content img') || pubEl.querySelector('img');
    }

    function syncBarDisplay(bar, frameIndex, frameCount) {
        if (!bar) return;
        const slider = bar.querySelector('.op-anim-frame-slider');
        const label = bar.querySelector('.op-anim-frame-label');
        const safeCount = Math.max(1, Number(frameCount) || 1);
        const clamped = Math.max(0, Math.min(Math.floor(Number(frameIndex) || 0), safeCount - 1));
        if (slider) {
            slider.min = '0';
            slider.max = String(safeCount - 1);
            slider.value = String(clamped);
        }
        if (label) {
            label.textContent = `${clamped + 1} / ${safeCount}`;
        }
    }

    function stopBarEventPropagation(e) {
        if (e && typeof e.stopPropagation === 'function') {
            e.stopPropagation();
        }
    }

    function ensureScrubberBar(pubEl, frameCount, currentFrame) {
        if (!pubEl || typeof document === 'undefined') return null;
        let bar = typeof pubEl.querySelector === 'function' ? pubEl.querySelector('.op-anim-frame-bar') : null;
        if (!bar) {
            bar = document.createElement('div');
            bar.className = 'op-anim-frame-bar';
            if (typeof bar.setAttribute === 'function') {
                bar.setAttribute('data-op-ui-overlay', 'true');
            }

            const slider = document.createElement('input');
            slider.type = 'range';
            slider.className = 'op-anim-frame-slider';
            slider.step = '1';
            if (typeof slider.setAttribute === 'function') {
                slider.setAttribute('aria-label', 'Animation frame');
            }

            const label = document.createElement('span');
            label.className = 'op-anim-frame-label';

            bar.appendChild(slider);
            bar.appendChild(label);

            ['mousedown', 'pointerdown', 'click', 'dblclick'].forEach((evtName) => {
                bar.addEventListener(evtName, stopBarEventPropagation);
            });
            ['mousedown', 'pointerdown'].forEach((evtName) => {
                slider.addEventListener(evtName, stopBarEventPropagation);
            });

            slider.addEventListener('input', () => {
                if (bar.classList) bar.classList.add('is-scrubbing');
                const val = Math.max(0, parseInt(slider.value, 10) || 0);
                const total = parseInt((pubEl.dataset && pubEl.dataset.animFrames) || String(frameCount), 10) || frameCount;
                syncBarDisplay(bar, val, total);
                renderFrameToElement(pubEl, val, { commit: false });
            });

            slider.addEventListener('change', async () => {
                if (bar.classList) bar.classList.remove('is-scrubbing');
                const val = Math.max(0, parseInt(slider.value, 10) || 0);
                const total = parseInt((pubEl.dataset && pubEl.dataset.animFrames) || String(frameCount), 10) || frameCount;
                syncBarDisplay(bar, val, total);
                await renderFrameToElement(pubEl, val, { commit: false });
                commitHistoryChange();
            });

            slider.addEventListener('pointerup', () => {
                if (bar.classList) bar.classList.remove('is-scrubbing');
            });
            slider.addEventListener('blur', () => {
                if (bar.classList) bar.classList.remove('is-scrubbing');
            });

            pubEl.appendChild(bar);
        }

        syncBarDisplay(bar, currentFrame, frameCount);
        return bar;
    }

    function removeScrubberBar(pubEl) {
        if (!pubEl || typeof pubEl.querySelector !== 'function') return;
        const bar = pubEl.querySelector('.op-anim-frame-bar');
        if (bar && typeof bar.remove === 'function') {
            bar.remove();
        } else if (bar && bar.parentElement && typeof bar.parentElement.removeChild === 'function') {
            bar.parentElement.removeChild(bar);
        }
    }

    async function decodeFrameToPngDataUrl(meta, frameIndex, fallbackImg) {
        if (meta.frameDataUrls && meta.frameDataUrls.has(frameIndex)) {
            return meta.frameDataUrls.get(frameIndex);
        }

        let decoded = null;
        try {
            if (!meta.decoder) {
                meta.decoder = await createDecoderForEntry(meta.bytes, meta.mimeType);
            }
            decoded = await meta.decoder.decode({ frameIndex });
        } catch (err) {
            closeDecoderSafe(meta.decoder);
            meta.decoder = await createDecoderForEntry(meta.bytes, meta.mimeType);
            if (!meta.decoder) throw err;
            decoded = await meta.decoder.decode({ frameIndex });
        }

        const frame = decoded && decoded.image ? decoded.image : decoded;
        if (!frame) throw new Error('ImageDecoder returned empty frame');

        let pngUrl = '';
        try {
            const w = Math.max(1, Number(frame.displayWidth || frame.codedWidth || (fallbackImg && fallbackImg.naturalWidth) || 1));
            const h = Math.max(1, Number(frame.displayHeight || frame.codedHeight || (fallbackImg && fallbackImg.naturalHeight) || 1));
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('2D context unavailable');
            ctx.drawImage(frame, 0, 0, w, h);
            pngUrl = canvas.toDataURL('image/png');
        } finally {
            if (frame && typeof frame.close === 'function') {
                try { frame.close(); } catch (e) {}
            }
        }

        if (meta.frameDataUrls) {
            if (meta.frameDataUrls.size >= MAX_FRAMES_PER_ENTRY) {
                const oldestFrame = meta.frameDataUrls.keys().next().value;
                meta.frameDataUrls.delete(oldestFrame);
            }
            meta.frameDataUrls.set(frameIndex, pngUrl);
        }
        return pngUrl;
    }

    async function renderFrameToElement(pubEl, frameIndex, opts) {
        if (!pubEl) return false;
        const img = resolveImageFromPubEl(pubEl);
        if (!img) return false;

        const animSrc = (pubEl.dataset && pubEl.dataset.animSrc)
            || (img.dataset && img.dataset.animSrc)
            || (typeof img.getAttribute === 'function' ? img.getAttribute('src') : '')
            || img.src
            || '';
        if (!animSrc) return false;

        const meta = await inspectAnimatedSource(animSrc);
        if (!meta || !meta.isAnimated || meta.frameCount <= 1) {
            return false;
        }

        const idx = Math.max(0, Math.min(Math.floor(Number(frameIndex) || 0), meta.frameCount - 1));
        const nextSeq = (_renderSeq.get(pubEl) || 0) + 1;
        _renderSeq.set(pubEl, nextSeq);

        if (pubEl.dataset) {
            pubEl.dataset.animSrc = animSrc;
            pubEl.dataset.animFrame = String(idx);
            pubEl.dataset.animFrames = String(meta.frameCount);
        }
        if (img.dataset) {
            img.dataset.animSrc = animSrc;
            img.dataset.animFrame = String(idx);
            img.dataset.animChecked = 'animated';
            img.dataset.animCheckedSrc = animSrc;
        }

        let pngUrl = '';
        try {
            pngUrl = await decodeFrameToPngDataUrl(meta, idx, img);
        } catch (e) {
            return false;
        }

        if (_renderSeq.get(pubEl) !== nextSeq) {
            return false;
        }

        img.src = pngUrl;
        const bar = ensureScrubberBar(pubEl, meta.frameCount, idx);
        syncBarDisplay(bar, idx, meta.frameCount);

        if (opts && opts.commit) {
            commitHistoryChange();
        }
        return true;
    }

    function freezeGifFallbackFrameZero(pubEl, img, sourceUri) {
        if (!pubEl || !img || typeof document === 'undefined') return false;
        const drawNow = () => {
            try {
                const w = Number(img.naturalWidth || img.width || 0);
                const h = Number(img.naturalHeight || img.height || 0);
                if (!w || !h) return false;
                const canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d');
                if (!ctx) return false;
                ctx.drawImage(img, 0, 0, w, h);
                const pngUrl = canvas.toDataURL('image/png');
                if (pubEl.dataset) {
                    pubEl.dataset.animSrc = sourceUri;
                    pubEl.dataset.animFrame = '0';
                }
                if (img.dataset) {
                    img.dataset.animSrc = sourceUri;
                    img.dataset.animFrame = '0';
                    img.dataset.animChecked = 'fallback-frozen';
                    img.dataset.animCheckedSrc = sourceUri;
                }
                img.src = pngUrl;
                return true;
            } catch (e) {
                return false;
            }
        };

        if (img.complete && (img.naturalWidth || img.width)) {
            return drawNow();
        }
        if (typeof img.addEventListener === 'function') {
            img.addEventListener('load', () => {
                if (img.dataset && img.dataset.animChecked === 'fallback-frozen') return;
                drawNow();
            }, { once: true });
        }
        return false;
    }

    async function attachIfAnimated(pubEl) {
        if (!pubEl) return false;
        const elType = typeof pubEl.getAttribute === 'function' ? pubEl.getAttribute('data-type') : '';
        if (elType === 'beta-wordart') return false;

        const img = resolveImageFromPubEl(pubEl);
        if (!img) return false;
        if (img.classList && img.classList.contains('beta-wa-img')) return false;

        const currentImgSrc = (typeof img.getAttribute === 'function' ? img.getAttribute('src') : '') || img.src || '';
        const savedAnimSrc = (pubEl.dataset && pubEl.dataset.animSrc) || (img.dataset && img.dataset.animSrc) || '';
        const sourceUri = savedAnimSrc || currentImgSrc;
        if (!sourceUri) return false;

        if (!savedAnimSrc && img.dataset && img.dataset.animChecked === 'static' && img.dataset.animCheckedSrc === sourceUri) {
            return false;
        }

        if (!isCandidateAnimatedSrc(sourceUri)) {
            if (img.dataset) {
                img.dataset.animChecked = 'static';
                img.dataset.animCheckedSrc = sourceUri;
            }
            return false;
        }

        const meta = await inspectAnimatedSource(sourceUri);
        if (meta && meta.unsupportedDecoder) {
            if (meta.mimeType === 'image/gif' && currentImgSrc === sourceUri) {
                freezeGifFallbackFrameZero(pubEl, img, sourceUri);
            }
            return false;
        }

        if (!meta || !meta.isAnimated || meta.frameCount <= 1) {
            if (img.dataset) {
                img.dataset.animChecked = 'static';
                img.dataset.animCheckedSrc = sourceUri;
            }
            if (pubEl.dataset) {
                delete pubEl.dataset.animFrames;
            }
            removeScrubberBar(pubEl);
            return false;
        }

        const rawSavedFrame = parseInt((pubEl.dataset && pubEl.dataset.animFrame) || (img.dataset && img.dataset.animFrame) || '0', 10);
        const targetFrame = Number.isFinite(rawSavedFrame) && rawSavedFrame >= 0
            ? Math.min(rawSavedFrame, meta.frameCount - 1)
            : 0;

        if (pubEl.dataset) {
            pubEl.dataset.animSrc = sourceUri;
            pubEl.dataset.animFrame = String(targetFrame);
            pubEl.dataset.animFrames = String(meta.frameCount);
        }
        if (img.dataset) {
            img.dataset.animSrc = sourceUri;
            img.dataset.animFrame = String(targetFrame);
            img.dataset.animChecked = 'animated';
            img.dataset.animCheckedSrc = sourceUri;
        }

        ensureScrubberBar(pubEl, meta.frameCount, targetFrame);

        if (!currentImgSrc || currentImgSrc === sourceUri) {
            const ok = await renderFrameToElement(pubEl, targetFrame, { commit: false });
            if (ok) scheduleThumbnailRefresh();
            return ok;
        }
        return true;
    }

    function scanContainer(root) {
        const container = root || (typeof document !== 'undefined' ? document.getElementById('paper') : null);
        if (!container || typeof container.querySelectorAll !== 'function') return Promise.resolve([]);
        const els = Array.from(container.querySelectorAll('.pub-element'));
        return Promise.all(els.map((el) => attachIfAnimated(el)));
    }

    function handleMutations(mutations) {
        if (!Array.isArray(mutations)) return;
        const targets = new Set();
        for (const m of mutations) {
            if (!m) continue;
            if (m.type === 'childList' && m.addedNodes) {
                for (let i = 0; i < m.addedNodes.length; i++) {
                    const node = m.addedNodes[i];
                    if (!node || node.nodeType !== 1) continue;
                    if (node.classList && node.classList.contains('pub-element')) {
                        targets.add(node);
                    } else if (typeof node.querySelectorAll === 'function') {
                        node.querySelectorAll('.pub-element').forEach((childEl) => targets.add(childEl));
                        const owner = typeof node.closest === 'function' ? node.closest('.pub-element') : null;
                        if (owner) targets.add(owner);
                    }
                }
            } else if (m.type === 'attributes' && m.target && m.target.tagName === 'IMG') {
                const owner = typeof m.target.closest === 'function' ? m.target.closest('.pub-element') : null;
                if (owner) {
                    const currentSrc = (typeof m.target.getAttribute === 'function' ? m.target.getAttribute('src') : '') || m.target.src || '';
                    if (m.target.dataset && m.target.dataset.animChecked === 'animated' && currentSrc.startsWith('data:image/png') && m.target.dataset.animSrc && currentSrc !== m.target.dataset.animSrc) {
                        continue;
                    }
                    targets.add(owner);
                }
            }
        }
        targets.forEach((pubEl) => {
            attachIfAnimated(pubEl);
        });
    }

    function initPaperObserver() {
        if (typeof window === 'undefined' || typeof document === 'undefined') return null;
        const paperEl = document.getElementById('paper');
        if (!paperEl || typeof MutationObserver !== 'function') return null;
        if (window._opAnimFramePickerObserved === paperEl) return window._opAnimFramePickerObserver || null;

        if (window._opAnimFramePickerObserver && typeof window._opAnimFramePickerObserver.disconnect === 'function') {
            window._opAnimFramePickerObserver.disconnect();
        }

        const observer = new MutationObserver(handleMutations);
        observer.observe(paperEl, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ['src']
        });
        window._opAnimFramePickerObserved = paperEl;
        window._opAnimFramePickerObserver = observer;
        scanContainer(paperEl);
        return observer;
    }

    function clearCache() {
        for (const entry of _metaCache.values()) {
            if (entry && entry.decoder) closeDecoderSafe(entry.decoder);
        }
        _metaCache.clear();
        _inflightInspect.clear();
    }

    if (typeof window !== 'undefined') {
        window.OpenPubAnimFramePicker = {
            isCandidateAnimatedSrc,
            detectMimeFromSrc,
            inspectAnimatedSource,
            renderFrameToElement,
            attachIfAnimated,
            scanContainer,
            initPaperObserver,
            clearCache
        };

        if (typeof document !== 'undefined') {
            if (document.readyState === 'loading' && typeof document.addEventListener === 'function') {
                document.addEventListener('DOMContentLoaded', () => initPaperObserver(), { once: true });
            } else {
                initPaperObserver();
            }
        }
    }
})();
