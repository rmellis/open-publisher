// ==========================================
// DASHBOARD (START SCREEN) SYSTEM
// ==========================================

const RecentFilesStore = (function() {
    const DB_NAME = 'OpenPublisherRecentDB';
    const DB_VERSION = 2;
    const META_STORE = 'recent_meta';
    const PAYLOAD_STORE = 'recent_payloads';
    const LEGACY_V1_STORE = 'recent_files';
    const MAX_ITEMS = 12;
    const LEGACY_LS_KEY = 'op_recent_files';
    const MAX_SYNC_IMG_LEN = 50000;
    const MAX_CACHED_THUMB_LEN = 120000;
    const THUMB_MAX_EDGE = 240;
    const THUMB_TIMEOUT_MS = 2500;
    const DATA_IMG_URI_RE = /data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/g;

    let _dbPromise = null;
    let _migrationPromise = null;

    function sortNewestFirst(items) {
        return items.sort((a, b) => {
            const ta = Date.parse(a && a.lastModified) || 0;
            const tb = Date.parse(b && b.lastModified) || 0;
            return tb - ta;
        });
    }

    function sortOldestFirst(items) {
        return items.sort((a, b) => {
            const ta = Date.parse(a && a.lastModified) || 0;
            const tb = Date.parse(b && b.lastModified) || 0;
            return ta - tb;
        });
    }

    function readLegacyLocalStorage() {
        try {
            const raw = localStorage.getItem(LEGACY_LS_KEY);
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            return [];
        }
    }

    function writeLegacyLocalStorage(items) {
        try {
            localStorage.setItem(LEGACY_LS_KEY, JSON.stringify(items.slice(0, MAX_ITEMS)));
        } catch (e) {
            console.warn('[RecentFilesStore] Failed to save to localStorage fallback:', e);
        }
    }

    function getCachedThumbSync(dataUrl) {
        if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return null;
        try {
            if (window.OPImagePool && typeof window.OPImagePool.getThumbnailSrc === 'function') {
                const candidate = window.OPImagePool.getThumbnailSrc(dataUrl, THUMB_MAX_EDGE);
                if (typeof candidate === 'string' && candidate.length > 0 && candidate.length < MAX_CACHED_THUMB_LEN && candidate.length < dataUrl.length) {
                    return candidate;
                }
            }
        } catch (e) {}
        return null;
    }

    function buildLightweightPreviewMeta(opubData, resolvedThumbMap) {
        const result = {
            isEncrypted: false,
            format: '',
            hasMasterPage: false,
            previewPage: null,
            masterElements: null,
            needsEnrich: false,
            largeUrls: []
        };
        if (!opubData || typeof opubData !== 'object') return result;

        result.format = opubData.format || '';
        if (opubData.encrypted) {
            result.isEncrypted = true;
            return result;
        }

        const pages = Array.isArray(opubData.pages) ? opubData.pages : [];
        const hasMasterPage = Boolean(opubData.hasMasterPage && pages.length > 1);
        const assetsMap = (opubData.assets && typeof opubData.assets === 'object') ? opubData.assets : null;
        const hydrateSinglePage = (p) => (
            (p && assetsMap && window.OPImagePool && typeof window.OPImagePool.unpackPageWithAssets === 'function')
                ? window.OPImagePool.unpackPageWithAssets(p, assetsMap)
                : p
        );
        const rawPreviewPage = hydrateSinglePage(hasMasterPage ? pages[1] : (pages[0] || null));
        if (!rawPreviewPage || typeof rawPreviewPage !== 'object') return result;

        result.hasMasterPage = hasMasterPage;
        if (!result.format && rawPreviewPage.format) {
            result.format = rawPreviewPage.format;
        }

        const seenLarge = new Set();
        const resolveUri = (uri) => {
            if (typeof uri !== 'string' || uri.length <= MAX_SYNC_IMG_LEN) return uri;
            if (resolvedThumbMap && resolvedThumbMap.has(uri)) {
                return resolvedThumbMap.get(uri);
            }
            const cached = getCachedThumbSync(uri);
            if (cached) return cached;
            result.needsEnrich = true;
            if (!seenLarge.has(uri)) {
                seenLarge.add(uri);
                result.largeUrls.push(uri);
            }
            return '';
        };

        const sanitizeStringField = (val) => {
            if (typeof val !== 'string' || val.length <= MAX_SYNC_IMG_LEN) return val;
            if (val.startsWith('data:image/')) {
                return resolveUri(val);
            }
            if (val.indexOf('data:image/') !== -1) {
                return val.replace(DATA_IMG_URI_RE, (match) => {
                    if (match.length <= MAX_SYNC_IMG_LEN) return match;
                    return resolveUri(match);
                });
            }
            return val;
        };

        const cloneLightElement = (el) => {
            if (!el || typeof el !== 'object') return el;
            const out = Object.assign({}, el);
            if (out.imgSrc) {
                // Strip duplicate innerHTML on image elements when imgSrc is present
                if (typeof out.innerHTML === 'string' && out.innerHTML.length > 0) {
                    out.innerHTML = '';
                }
                out.imgSrc = sanitizeStringField(out.imgSrc);
            }
            if (out.animSrc) {
                out.animSrc = sanitizeStringField(out.animSrc);
            }
            if (out.bgImage) {
                out.bgImage = sanitizeStringField(out.bgImage);
            }
            if (typeof out.contentCssText === 'string' && out.contentCssText.length > MAX_SYNC_IMG_LEN) {
                out.contentCssText = sanitizeStringField(out.contentCssText);
            }
            if (typeof out.innerHTML === 'string' && out.innerHTML.length > MAX_SYNC_IMG_LEN) {
                out.innerHTML = sanitizeStringField(out.innerHTML);
            }
            return out;
        };

        const lightPage = Object.assign({}, rawPreviewPage);
        if (typeof lightPage.background === 'string' && lightPage.background.length > MAX_SYNC_IMG_LEN) {
            lightPage.background = sanitizeStringField(lightPage.background) || '#ffffff';
        }
        if (lightPage.themeSettings && typeof lightPage.themeSettings === 'object') {
            const ts = Object.assign({}, lightPage.themeSettings);
            if (typeof ts.url === 'string' && ts.url.length > MAX_SYNC_IMG_LEN) {
                ts.url = sanitizeStringField(ts.url);
            }
            lightPage.themeSettings = ts;
        }
        lightPage.elements = Array.isArray(rawPreviewPage.elements)
            ? rawPreviewPage.elements.map(cloneLightElement)
            : [];
        result.previewPage = lightPage;

        if (hasMasterPage && !rawPreviewPage.ignoreMasterPage && pages[0] && Array.isArray(pages[0].elements) && pages[0].elements.length > 0) {
            const hydratedMaster = hydrateSinglePage(pages[0]);
            result.masterElements = Array.isArray(hydratedMaster && hydratedMaster.elements)
                ? hydratedMaster.elements.map(cloneLightElement)
                : [];
        }

        return result;
    }

    function downscaleDataUrl(dataUrl, maxEdge, timeoutMs) {
        return new Promise((resolve) => {
            if (typeof document === 'undefined' || typeof Image === 'undefined' || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
                resolve('');
                return;
            }
            let settled = false;
            const finish = (val) => {
                if (settled) return;
                settled = true;
                clearTimeout(timer);
                resolve(val || '');
            };
            const timer = setTimeout(() => finish(''), timeoutMs || THUMB_TIMEOUT_MS);
            try {
                const img = new Image();
                img.onload = () => {
                    try {
                        const natW = img.naturalWidth || img.width || 0;
                        const natH = img.naturalHeight || img.height || 0;
                        if (!natW || !natH) { finish(''); return; }
                        const scale = Math.min(1, (maxEdge || THUMB_MAX_EDGE) / Math.max(natW, natH));
                        const w = Math.max(1, Math.round(natW * scale));
                        const h = Math.max(1, Math.round(natH * scale));
                        const canvas = document.createElement('canvas');
                        canvas.width = w;
                        canvas.height = h;
                        const ctx = canvas.getContext('2d');
                        if (!ctx) { finish(''); return; }
                        ctx.drawImage(img, 0, 0, w, h);
                        const isAlpha = /^data:image\/(png|webp|gif)/i.test(dataUrl);
                        const out = isAlpha
                            ? canvas.toDataURL('image/png')
                            : canvas.toDataURL('image/jpeg', 0.78);
                        finish((out && out.length < dataUrl.length) ? out : '');
                    } catch (e) {
                        finish('');
                    }
                };
                img.onerror = () => finish('');
                img.src = dataUrl;
            } catch (e) {
                finish('');
            }
        });
    }

    function openDB() {
        if (typeof indexedDB === 'undefined') {
            return Promise.resolve(null);
        }
        if (_dbPromise) return _dbPromise;

        _dbPromise = new Promise((resolve) => {
            try {
                const req = indexedDB.open(DB_NAME, DB_VERSION);
                req.onupgradeneeded = (event) => {
                    const db = event.target.result;
                    if (!db.objectStoreNames.contains(META_STORE)) {
                        db.createObjectStore(META_STORE, { keyPath: 'name' });
                    }
                    if (!db.objectStoreNames.contains(PAYLOAD_STORE)) {
                        db.createObjectStore(PAYLOAD_STORE, { keyPath: 'name' });
                    }
                };
                req.onsuccess = (event) => {
                    const db = event.target.result;
                    db.onclose = () => { _dbPromise = null; };
                    db.onversionchange = () => {
                        try { db.close(); } catch (e) {}
                        _dbPromise = null;
                    };
                    resolve(db);
                };
                req.onerror = () => {
                    console.warn('[RecentFilesStore] IndexedDB open error:', req.error);
                    _dbPromise = null;
                    resolve(null);
                };
                req.onblocked = () => {
                    console.warn('[RecentFilesStore] IndexedDB open blocked by another tab');
                    _dbPromise = null;
                    resolve(null);
                };
            } catch (e) {
                console.warn('[RecentFilesStore] IndexedDB open threw:', e);
                _dbPromise = null;
                resolve(null);
            }
        });
        return _dbPromise;
    }

    function txPut(db, storeName, record) {
        return new Promise((resolve, reject) => {
            try {
                const tx = db.transaction(storeName, 'readwrite');
                tx.objectStore(storeName).put(record);
                tx.oncomplete = () => resolve();
                tx.onerror = () => {
                    const err = tx.error || new Error('IndexedDB transaction error on ' + storeName);
                    console.warn('[RecentFilesStore] tx.onerror (' + storeName + '):', err);
                    reject(err);
                };
                tx.onabort = () => {
                    const err = tx.error || new Error('IndexedDB transaction aborted on ' + storeName);
                    console.warn('[RecentFilesStore] tx.onabort (' + storeName + '):', err);
                    reject(err);
                };
            } catch (e) {
                console.warn('[RecentFilesStore] txPut threw (' + storeName + '):', e);
                reject(e);
            }
        });
    }

    function txDelete(db, storeName, key) {
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(storeName, 'readwrite');
                tx.objectStore(storeName).delete(key);
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => {
                    console.warn('[RecentFilesStore] txDelete error (' + storeName + '):', tx.error);
                    resolve(false);
                };
                tx.onabort = () => {
                    console.warn('[RecentFilesStore] txDelete abort (' + storeName + '):', tx.error);
                    resolve(false);
                };
            } catch (e) {
                console.warn('[RecentFilesStore] txDelete threw (' + storeName + '):', e);
                resolve(false);
            }
        });
    }

    function txGet(db, storeName, key) {
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(storeName, 'readonly');
                const req = tx.objectStore(storeName).get(key);
                req.onsuccess = () => resolve(req.result || null);
                req.onerror = () => {
                    console.warn('[RecentFilesStore] txGet error (' + storeName + '):', req.error);
                    resolve(null);
                };
                tx.onabort = () => {
                    console.warn('[RecentFilesStore] txGet abort (' + storeName + '):', tx.error);
                    resolve(null);
                };
            } catch (e) {
                console.warn('[RecentFilesStore] txGet threw (' + storeName + '):', e);
                resolve(null);
            }
        });
    }

    function txGetAll(db, storeName) {
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(storeName, 'readonly');
                const req = tx.objectStore(storeName).getAll();
                req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
                req.onerror = () => {
                    console.warn('[RecentFilesStore] txGetAll error (' + storeName + '):', req.error);
                    resolve([]);
                };
                tx.onabort = () => {
                    console.warn('[RecentFilesStore] txGetAll abort (' + storeName + '):', tx.error);
                    resolve([]);
                };
            } catch (e) {
                console.warn('[RecentFilesStore] txGetAll threw (' + storeName + '):', e);
                resolve([]);
            }
        });
    }

    function makeMetaRecord(entry, light, payloadBytes, hasPayload) {
        return {
            name: entry.name,
            lastModified: entry.lastModified || new Date().toISOString(),
            pageSize: entry.pageSize || 'Custom',
            thumbnail: entry.thumbnail || '',
            isEncrypted: Boolean(light && light.isEncrypted),
            format: (light && light.format) || '',
            payloadBytes: payloadBytes || 0,
            hasPayload: Boolean(hasPayload),
            previewPage: (light && light.previewPage) || null,
            hasMasterPage: Boolean(light && light.hasMasterPage),
            masterElements: (light && light.masterElements) || null
        };
    }

    async function writeEntryV2(db, entry, opubData) {
        let payloadBlob = null;
        if (opubData && typeof opubData === 'object') {
            try {
                const jsonStr = JSON.stringify(opubData);
                payloadBlob = new Blob([jsonStr], { type: 'application/json' });
            } catch (serErr) {
                console.warn('[RecentFilesStore] Failed to serialize payload blob:', serErr);
                payloadBlob = null;
            }
        }

        const light = buildLightweightPreviewMeta(opubData);
        const metaRec = makeMetaRecord(entry, light, payloadBlob ? payloadBlob.size : 0, Boolean(payloadBlob));

        // 1. Write lightweight meta record first (tiny, < 150 KB, commits quickly)
        await txPut(db, META_STORE, metaRec);

        // 2. Prune both stores to MAX_ITEMS newest using ONLY recent_meta (never recent_payloads.getAll())
        const allMeta = sortNewestFirst(await txGetAll(db, META_STORE));
        if (allMeta.length > MAX_ITEMS) {
            const staleRows = allMeta.slice(MAX_ITEMS);
            for (const stale of staleRows) {
                if (stale && stale.name && stale.name !== entry.name) {
                    await txDelete(db, META_STORE, stale.name);
                    await txDelete(db, PAYLOAD_STORE, stale.name);
                }
            }
        }

        // 3. Write UTF-8 Blob payload with automatic quota recovery (evict oldest payloads up to 3x)
        if (payloadBlob) {
            const payloadRec = {
                name: entry.name,
                blob: payloadBlob,
                sizeBytes: payloadBlob.size
            };
            let storedPayload = false;
            const maxAttempts = 4; // 1 initial + up to 3 eviction retries
            for (let attempt = 0; attempt < maxAttempts; attempt++) {
                try {
                    await txPut(db, PAYLOAD_STORE, payloadRec);
                    storedPayload = true;
                    break;
                } catch (err) {
                    console.warn('[RecentFilesStore] Payload write failed (attempt ' + (attempt + 1) + '):', err);
                    if (attempt >= maxAttempts - 1) break;

                    const candidates = sortOldestFirst(
                        (await txGetAll(db, META_STORE)).filter((m) => m && m.name !== entry.name && m.hasPayload !== false)
                    );
                    if (!candidates.length) break;

                    const victim = candidates[0];
                    console.warn('[RecentFilesStore] Evicting oldest cached payload to reclaim quota:', victim.name);
                    await txDelete(db, PAYLOAD_STORE, victim.name);
                    victim.hasPayload = false;
                    victim.payloadBytes = 0;
                    try { await txPut(db, META_STORE, victim); } catch (e) {}
                }
            }

            if (!storedPayload) {
                console.warn('[RecentFilesStore] Keeping metadata card without cached payload due to storage quota:', entry.name);
                metaRec.hasPayload = false;
                metaRec.payloadBytes = 0;
                try { await txPut(db, META_STORE, metaRec); } catch (e) {}
            }
        }

        // 4. Non-blocking background downscale pass for oversized Page 1 images
        if (light.needsEnrich && light.largeUrls.length > 0) {
            enrichMetaThumbnails(entry.name, opubData, metaRec.lastModified, light.largeUrls);
        }
    }

    function enrichMetaThumbnails(name, opubData, expectedLastModified, largeUrls) {
        if (!name || !opubData || !Array.isArray(largeUrls) || !largeUrls.length) return;
        Promise.resolve().then(async () => {
            try {
                const resolvedMap = new Map();
                for (const url of largeUrls) {
                    const small = await downscaleDataUrl(url, THUMB_MAX_EDGE, THUMB_TIMEOUT_MS);
                    if (small) resolvedMap.set(url, small);
                }
                if (resolvedMap.size === 0) return;

                const db = await openDB();
                if (!db) return;
                const currentMeta = await txGet(db, META_STORE, name);
                if (!currentMeta) return;
                if (expectedLastModified && currentMeta.lastModified !== expectedLastModified) return;

                const enriched = buildLightweightPreviewMeta(opubData, resolvedMap);
                currentMeta.previewPage = enriched.previewPage;
                currentMeta.masterElements = enriched.masterElements;
                currentMeta.hasMasterPage = enriched.hasMasterPage;
                await txPut(db, META_STORE, currentMeta);

                if (typeof document !== 'undefined' && document.body && document.body.classList.contains('dashboard-open') && window.DashboardSystem && typeof window.DashboardSystem.loadRecentFiles === 'function') {
                    window.DashboardSystem.loadRecentFiles();
                }
            } catch (e) {
                console.warn('[RecentFilesStore] Background thumbnail enrichment skipped:', e);
            }
        });
    }

    function migrateLegacyIfNeeded() {
        if (_migrationPromise) return _migrationPromise;
        _migrationPromise = (async () => {
            const db = await openDB();
            if (!db) return;

            // 1. Migrate legacy v1 IndexedDB store (recent_files) -> v2 (recent_meta + recent_payloads)
            if (db.objectStoreNames.contains(LEGACY_V1_STORE)) {
                const v1Rows = await txGetAll(db, LEGACY_V1_STORE);
                if (v1Rows.length > 0) {
                    const sortedV1 = sortNewestFirst(v1Rows).slice(0, MAX_ITEMS);
                    for (const row of sortedV1) {
                        if (!row || typeof row !== 'object') continue;
                        const cleanName = String(row.name || '').trim();
                        if (!cleanName) continue;
                        try {
                            await writeEntryV2(db, {
                                name: cleanName,
                                thumbnail: row.thumbnail || '',
                                lastModified: row.lastModified || new Date().toISOString(),
                                pageSize: row.pageSize || 'Custom'
                            }, row.data || null);
                        } catch (migErr) {
                            console.warn('[RecentFilesStore] v1 row migration failed for ' + cleanName + ':', migErr);
                        }
                    }
                    // Clear legacy v1 store after migration completes
                    await new Promise((resolve) => {
                        try {
                            const tx = db.transaction(LEGACY_V1_STORE, 'readwrite');
                            tx.objectStore(LEGACY_V1_STORE).clear();
                            tx.oncomplete = () => resolve();
                            tx.onerror = () => {
                                console.warn('[RecentFilesStore] Clearing legacy v1 store failed:', tx.error);
                                resolve();
                            };
                            tx.onabort = () => {
                                console.warn('[RecentFilesStore] Clearing legacy v1 store aborted:', tx.error);
                                resolve();
                            };
                        } catch (e) {
                            resolve();
                        }
                    });
                }
            }

            // 2. Migrate legacy localStorage (op_recent_files) -> v2 stores
            const legacyItems = readLegacyLocalStorage();
            if (legacyItems.length > 0) {
                let migratedAny = false;
                const sortedLs = sortNewestFirst(legacyItems).slice(0, MAX_ITEMS);
                for (const item of sortedLs) {
                    if (!item || typeof item !== 'object') continue;
                    const cleanName = String(item.name || '').trim();
                    if (!cleanName) continue;
                    try {
                        await writeEntryV2(db, {
                            name: cleanName,
                            thumbnail: item.thumbnail || '',
                            lastModified: item.lastModified || new Date().toISOString(),
                            pageSize: item.pageSize || 'Custom'
                        }, item.data || null);
                        migratedAny = true;
                    } catch (lsErr) {
                        console.warn('[RecentFilesStore] localStorage row migration failed for ' + cleanName + ':', lsErr);
                    }
                }
                if (migratedAny) {
                    try { localStorage.removeItem(LEGACY_LS_KEY); } catch (e) {}
                }
            }
        })();
        return _migrationPromise;
    }

    async function getAllMeta() {
        await migrateLegacyIfNeeded();
        const db = await openDB();
        if (!db) {
            return sortNewestFirst(readLegacyLocalStorage()).slice(0, MAX_ITEMS);
        }
        const rows = await txGetAll(db, META_STORE);
        return sortNewestFirst(rows).slice(0, MAX_ITEMS);
    }

    async function getPayload(name) {
        if (!name) return null;
        await migrateLegacyIfNeeded();
        const db = await openDB();
        if (!db) {
            const match = readLegacyLocalStorage().find((f) => f && f.name === name);
            return (match && match.data) ? match.data : null;
        }
        const row = await txGet(db, PAYLOAD_STORE, name);
        if (!row) return null;
        try {
            if (row.blob && typeof row.blob.text === 'function') {
                const txt = await row.blob.text();
                return JSON.parse(txt);
            }
            if (row.blob && typeof FileReader !== 'undefined') {
                const txt = await new Promise((resolve, reject) => {
                    const fr = new FileReader();
                    fr.onload = () => resolve(fr.result);
                    fr.onerror = () => reject(fr.error);
                    fr.readAsText(row.blob);
                });
                return JSON.parse(txt);
            }
            if (row.data) return row.data;
        } catch (e) {
            console.warn('[RecentFilesStore] Failed to read/parse payload blob for ' + name + ':', e);
        }
        return null;
    }

    async function upsert(entry, opubData) {
        const docPayload = (opubData !== undefined) ? opubData : (entry ? entry.data : null);
        await migrateLegacyIfNeeded();
        const db = await openDB();
        if (!db) {
            const fallbackEntry = {
                name: entry.name,
                thumbnail: entry.thumbnail || '',
                lastModified: entry.lastModified || new Date().toISOString(),
                pageSize: entry.pageSize || 'Custom',
                data: docPayload
            };
            const items = readLegacyLocalStorage().filter((f) => f && f.name !== fallbackEntry.name);
            items.unshift(fallbackEntry);
            writeLegacyLocalStorage(sortNewestFirst(items).slice(0, MAX_ITEMS));
            return;
        }
        await writeEntryV2(db, entry, docPayload);
    }

    async function remove(name) {
        if (!name) return;
        await migrateLegacyIfNeeded();
        const db = await openDB();
        if (!db) {
            const items = readLegacyLocalStorage().filter((f) => f && f.name !== name);
            writeLegacyLocalStorage(items);
            return;
        }
        await txDelete(db, META_STORE, name);
        await txDelete(db, PAYLOAD_STORE, name);
    }

    return {
        getAll: getAllMeta,
        getAllMeta,
        getPayload,
        upsert,
        remove,
        buildLightweightPreviewMeta
    };
})();

window.DashboardSystem = {
    initialized: false,
    templateData: null,
    _recentRenderGen: 0,
    
    init: function() {
        if (this.initialized) return;
        this.initialized = true;
        
        // Tab switching logic
        document.querySelectorAll('.dashboard-nav-item[data-tab]').forEach(tab => {
            tab.addEventListener('click', (e) => {
                if (tab.classList.contains('disabled')) return;
                
                // Remove active from all tabs
                document.querySelectorAll('.dashboard-nav-item').forEach(t => t.classList.remove('active'));
                tab.classList.add('active');
                
                // Hide all panes
                document.querySelectorAll('.dashboard-tab-pane').forEach(p => p.classList.remove('active'));
                
                // Show target pane
                const targetId = tab.getAttribute('data-tab');
                document.getElementById(targetId).classList.add('active');
                
                // Refresh recent files list whenever user opens the Recent tab
                if (targetId === 'dashboard-tab-recent') {
                    this.loadRecentFiles();
                }

                // Handle category specific view if triggered from nav
                if (tab.hasAttribute('data-category')) {
                    this.renderCategoryGrid(tab.getAttribute('data-category'));
                }
            });
        });
        
        // Search Logic
        const searchBox = document.querySelector('.dashboard-search');
        const searchInput = document.getElementById('dashboard-search-input');
        
        if (searchBox && searchInput) {
            searchBox.addEventListener('click', (e) => {
                if (document.activeElement !== searchInput) {
                    searchInput.focus();
                }
            });
            searchBox.addEventListener('mousedown', (e) => {
                // Prevent drag header or grab behavior from stealing focus
                e.stopPropagation();
            });
        }

        if (searchInput) {
            searchInput.addEventListener('input', (e) => {
                const query = e.target.value.toLowerCase();
                this.handleSearch(query);
            });
            
            searchInput.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') {
                    if (searchInput.value) {
                        searchInput.value = '';
                        this.handleSearch('');
                    }
                }
            });
        }

        // Global hotkey support: When dashboard is open, typing printable characters focuses the search bar
        document.addEventListener('keydown', (e) => {
            if (!document.body.classList.contains('dashboard-open')) return;
            const input = document.getElementById('dashboard-search-input');
            if (!input) return;
            
            // If already focused on an input or textarea, let it handle the event
            if (document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA')) {
                return;
            }
            
            // Check if any modal dialog is currently visible
            const dialogBox = document.getElementById('custom-dialog-box');
            if (dialogBox && dialogBox.style.display !== 'none') return;
            
            // Ignore shortcut modifiers
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            
            // Printable single-character keys redirect focus cleanly to the search bar
            if (e.key && e.key.length === 1) {
                input.focus();
            }
        });
        
        // Setup dragging for the dashboard modal
        const dashboardOverlay = document.getElementById('dashboard-overlay');
        const dashboardHeader = dashboardOverlay.querySelector('.dashboard-header');
        
        if (dashboardHeader) {
            let isDraggingDashboard = false;
            let dragStartX, dragStartY, initialLeft, initialTop;
            
            dashboardHeader.style.cursor = 'default';
            dashboardHeader.style.userSelect = 'none';
            
            dashboardHeader.addEventListener('mousedown', (e) => {
                if (window.innerWidth <= 768) return;
                if (e.target.closest('button, input, .dashboard-search, .custom-dialog-close, .dashboard-skip-btn')) return;
                isDraggingDashboard = true;
                dashboardHeader.style.cursor = 'default';
                dragStartX = e.clientX;
                dragStartY = e.clientY;
                
                const rect = dashboardOverlay.getBoundingClientRect();
                initialLeft = rect.left;
                initialTop = rect.top;
                
                dashboardOverlay.style.transition = 'none';
                dashboardOverlay.style.margin = '0'; // clear potential auto margins
            });

            document.addEventListener('mousemove', (e) => {
                if (!isDraggingDashboard) return;
                e.preventDefault();
                const dx = e.clientX - dragStartX;
                const dy = e.clientY - dragStartY;
                dashboardOverlay.style.left = (initialLeft + dx) + 'px';
                dashboardOverlay.style.top = (initialTop + dy) + 'px';
            });

            document.addEventListener('mouseup', () => {
                if (isDraggingDashboard) {
                    isDraggingDashboard = false;
                    dashboardHeader.style.cursor = 'default';
                    dashboardOverlay.style.transition = 'opacity 0.3s ease';
                }
            });
        }
        
        this.loadTemplates();
        this.loadRecentFiles();
        
        // Setup initial scroll grids (Blank and Featured)
        document.querySelectorAll('.dashboard-grid-container').forEach(container => {
            this.setupGridScroll(container);
        });
    },
    
    open: function() {
        this.show();
    },
    
    show: function() {
        if (window._documentLoadingActive || window._pendingStartupPublication) {
            return;
        }
        if (this._hideTimer) {
            clearTimeout(this._hideTimer);
            this._hideTimer = null;
        }
        if (this._showTimer) {
            clearTimeout(this._showTimer);
            this._showTimer = null;
        }

        document.body.classList.add('dashboard-open');
        const ft = document.getElementById('float-toolbar');
        if (ft) ft.style.display = 'none';
        const wa = document.getElementById('wa-float-toolbar');
        if (wa) wa.style.display = 'none';

        // Reset any card titles that may have been left in 'Opening...' state
        document.querySelectorAll('.dashboard-template-card').forEach(card => {
            const titleEl = card.querySelector('.dashboard-template-title');
            if (titleEl && card.dataset.templateName) {
                titleEl.textContent = card.dataset.templateName;
            }
        });

        const overlay = document.getElementById('dashboard-overlay');
        if (!overlay) return;
        overlay.style.display = 'flex';
        if (window.innerWidth <= 768) {
            overlay.style.left = '0px';
            overlay.style.top = '0px';
            overlay.style.margin = '0px';
        }
        // Small delay to allow display:flex to apply before setting opacity for transition
        this._showTimer = setTimeout(() => {
            this._showTimer = null;
            if (window._documentLoadingActive || window._pendingStartupPublication || !document.body.classList.contains('dashboard-open')) {
                return;
            }
            overlay.style.opacity = '1';
            const searchInput = document.getElementById('dashboard-search-input');
            if (searchInput && window.innerWidth > 768) {
                searchInput.focus();
            }
        }, 50);
        
        if (!this.initialized) {
            this.init();
        } else {
            this.loadRecentFiles();
        }
    },
    
    hide: function(immediate) {
        if (this._showTimer) {
            clearTimeout(this._showTimer);
            this._showTimer = null;
        }
        if (this._hideTimer) {
            clearTimeout(this._hideTimer);
            this._hideTimer = null;
        }
        document.body.classList.remove('dashboard-open');
        if (typeof window.syncMarginGuideOverlay === 'function') window.syncMarginGuideOverlay();
        if (typeof window.syncGridGuideOverlay === 'function') window.syncGridGuideOverlay();
        const overlay = document.getElementById('dashboard-overlay');
        if (!overlay) return;
        overlay.style.opacity = '0';
        if (immediate) {
            overlay.style.display = 'none';
        } else {
            this._hideTimer = setTimeout(() => {
                overlay.style.display = 'none';
                this._hideTimer = null;
            }, 300);
        }
    },
    
    close: function(options) {
        const suppressBlank = Boolean(
            (options && options.suppressBlank) ||
            window._documentLoadingActive ||
            window._pendingStartupPublication
        );
        this.hide(suppressBlank);
        if (suppressBlank) {
            return;
        }
        if (typeof state === 'undefined' || !state.pages || state.pages.length === 0) {
            this.startBlank();
        } else {
            if (typeof renderPage === 'function' && state.pages[state.currentPageIndex || 0]) {
                renderPage(state.pages[state.currentPageIndex || 0]);
            }
            if (typeof updateSidebar === 'function') {
                updateSidebar();
            }
            if (typeof updateThumbnails === 'function') {
                updateThumbnails();
            }
        }
    },
    
    startBlank: function(size) {
        if (!size || size === 'default' || size === 'auto') {
            size = (window.UnitConversionService && typeof window.UnitConversionService.getDefaultPaperSize === 'function')
                ? window.UnitConversionService.getDefaultPaperSize()
                : 'A4';
        }
        this.hide();
        
        // Clear state
        state.pages = [];
        state.hasMasterPage = false;
        state.headersVisible = false;
        state.showHeaderFooterOnFirstPage = true;
        state.pageNumberFormat = 'page-n-of-total';
        state.fontScheme = null;
        if (typeof window.resetDocumentWatermark === 'function') window.resetDocumentWatermark(); else delete state.watermark;
        state.history = [];
        state.historyIndex = -1;
        state.currentPageIndex = 0;
        if (window.MasterHeaderFooterEngine) {
            if (typeof window.MasterHeaderFooterEngine.syncFontSchemeRibbonUI === 'function') window.MasterHeaderFooterEngine.syncFontSchemeRibbonUI();
            if (typeof window.MasterHeaderFooterEngine.syncMasterPageVisualMode === 'function') window.MasterHeaderFooterEngine.syncMasterPageVisualMode(false);
        }
        const titleEl = document.getElementById('doc-title');
        if (titleEl) {
            titleEl.innerText = (window.OPI18n && typeof window.OPI18n.getDefaultDocumentTitle === 'function')
                ? window.OPI18n.getDefaultDocumentTitle(1)
                : 'Publication1';
        }
        if (typeof window.notifyDesktopNewDocument === 'function') {
            window.notifyDesktopNewDocument(true);
        } else {
            window._wrapperBoundTitle = null;
            window._wrapperHasSavedOnDisk = false;
            window._userManuallyRenamedTitle = false;
            if (typeof state !== 'undefined' && state) {
                state._wrapperBoundTitle = null;
                state._wrapperHasSavedOnDisk = false;
            }
        }
        
        if (size === 'Custom') {
            changeSize(); // Native function
        } else {
            setPageSize(size);
            addNewPage();
            if (typeof window.focusPage === 'function') {
                window.focusPage(0);
            }
        }
    },
    
    loadTemplates: function() {
        const url = (typeof window.getTemplateAssetUrl === 'function')
            ? window.getTemplateAssetUrl('elements/templates/template-index.json')
            : (window.location && window.location.protocol === 'file:' ? 'elements/templates/template-index.json' : 'elements/templates/template-index.json?v=5.32.13');
        fetch(url)
            .then(res => res.json())
            .then(data => {
                this.templateData = data;
                this.renderFeatured();
                this.renderMultiPageTemplates();
                this.renderCategoriesRows();
                this.populateCategoriesNav();
            })
            .catch(err => console.error("Dashboard failed to load templates:", err));
    },
    
    lazyObserver: null,
    getLazyObserver: function() {
        if (this.lazyObserver) return this.lazyObserver;
        if (typeof window === 'undefined' || !('IntersectionObserver' in window)) return null;
        this.lazyObserver = new IntersectionObserver((entries, observer) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    const previewEl = entry.target;
                    observer.unobserve(previewEl);
                    DashboardSystem.loadTemplatePreview(previewEl);
                }
            });
        }, {
            root: null,
            rootMargin: '120px 180px'
        });
        return this.lazyObserver;
    },

    loadTemplatePreview: function(previewContainer) {
        if (!previewContainer || previewContainer.dataset.loaded === 'true') return;
        previewContainer.dataset.loaded = 'true';

        const img = previewContainer.querySelector('img[data-src]');
        const spinner = previewContainer.querySelector('.dashboard-preview-spinner');
        if (!img) return;

        const src = img.dataset.src;
        if (!src) return;

        img.onload = () => {
            if (spinner) spinner.style.display = 'none';
            img.style.opacity = '1';
        };

        img.onerror = () => {
            if (spinner) spinner.style.display = 'none';
            const file = img.dataset.file;
            const w = parseInt(img.dataset.w) || 794;
            const h = parseInt(img.dataset.h) || 1123;
            const sizeLabel = img.dataset.sizeLabel || '';
            const isExpanded = img.dataset.isExpanded === 'true';
            DashboardSystem.renderDynamicFallback(previewContainer, file, w, h, sizeLabel, isExpanded);
        };

        img.src = src;
    },

    createTemplateCard: function(t, isExpanded = false) {
        const div = document.createElement('div');
        div.className = 'dashboard-template-card';
        div.dataset.templateName = t.name;

        const isMobile = window.innerWidth <= 768;
        const baseCardW = isMobile 
            ? (isExpanded ? Math.max(130, Math.floor((Math.min(window.innerWidth, 500) - 36) / 2)) : 155)
            : 200;

        const w = t.width || 794;
        const h = t.height || 1123;
        const scale = baseCardW / w;
        const cardHeight = Math.round(h * scale);

        let sizeLabel = t.format || '';
        if (!sizeLabel) {
            if (typeof window.getPageSizeLabel === 'function') {
                sizeLabel = window.getPageSizeLabel(w, h);
            } else {
                sizeLabel = (w > h) ? 'Landscape' : 'A4';
            }
        }
        if (sizeLabel && /^a\d+$/i.test(sizeLabel)) {
            sizeLabel = sizeLabel.toUpperCase();
        }
        const sizeBadge = `<div class="dashboard-template-badge">${sizeLabel}</div>`;
        const pagesCount = (typeof t.pages === 'number' && t.pages > 1) ? t.pages : 1;
        const pagesBadge = pagesCount > 1 ? `<div class="dashboard-template-pages-badge">${pagesCount} Pages</div>` : '';

        // Check if pre-rendered WebP thumbnail is available
        const thumbFile = t.thumbnail || t.file.replace(/\.opub$/, '.webp');
        const thumbUrl = (typeof window.getTemplateAssetUrl === 'function')
            ? window.getTemplateAssetUrl(`elements/templates/thumbnails/${thumbFile}`)
            : (window.location && window.location.protocol === 'file:' 
                ? `elements/templates/thumbnails/${thumbFile}` 
                : `elements/templates/thumbnails/${thumbFile}?v=5.32.13`);

        div.innerHTML = `
            <div class="dashboard-template-preview" style="height:${cardHeight}px; background:var(--ruler-bg, #f4f4f4); position:relative; overflow:hidden; display:flex; align-items:center; justify-content:center;">
                <div class="dashboard-preview-spinner"><i class="fas fa-circle-notch fa-spin"></i></div>
                <img data-src="${thumbUrl}" loading="lazy" decoding="async" width="${Math.round(w)}" height="${Math.round(h)}" data-file="${t.file}" data-w="${w}" data-h="${h}" data-size-label="${sizeLabel}" data-pages="${pagesCount}" data-is-expanded="${isExpanded}" alt="${t.name}" style="width:100%; height:100%; object-fit:contain; display:block; opacity:0; transition:opacity 0.25s ease;">
                <button type="button" class="dashboard-template-link-btn" title="Copy static link" aria-label="Copy static link to ${t.name}"><i class="fas fa-link"></i></button>
                ${pagesBadge}
                ${sizeBadge}
            </div>
            <div class="dashboard-template-title">${t.name}</div>
        `;

        const linkBtn = div.querySelector('.dashboard-template-link-btn');
        if (linkBtn) {
            linkBtn.onclick = (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (typeof window.copyTemplateStaticLink === 'function') {
                    window.copyTemplateStaticLink(t, null, linkBtn);
                }
            };
        }

        const previewEl = div.querySelector('.dashboard-template-preview');
        const observer = this.getLazyObserver();
        if (observer && previewEl) {
            observer.observe(previewEl);
        } else if (previewEl) {
            this.loadTemplatePreview(previewEl);
        }

        // Load project on-demand ONLY when the user clicks!
        div.onclick = () => {
            const fileUrl = (typeof window.getTemplateAssetUrl === 'function')
                ? window.getTemplateAssetUrl(`elements/templates/files/${t.file}`)
                : (window.location && window.location.protocol === 'file:' ? `elements/templates/files/${t.file}` : `elements/templates/files/${t.file}?v=5.32.13`);
            
            const titleEl = div.querySelector('.dashboard-template-title');
            const origTitle = t.name;
            if (titleEl) titleEl.textContent = 'Opening...';

            fetch(fileUrl)
                .then(res => res.json())
                .then(opubData => {
                    this.hide();
                    if (typeof window.handlePublisherFileLoad === 'function') {
                        window._opSuppressRecentOnNextLoad = true;
                        window.handlePublisherFileLoad(opubData);
                    } else if (typeof loadTemplate === 'function') {
                        loadTemplate(opubData);
                    }
                })
                .catch(err => {
                    console.error("Failed to load template project:", err);
                    if (titleEl) titleEl.textContent = origTitle;
                })
                .finally(() => {
                    // Reset card title after overlay transition completes
                    setTimeout(() => {
                        if (titleEl) titleEl.textContent = origTitle;
                    }, 350);
                });
        };
        
        return div;
    },

    renderDynamicFallback: function(previewContainer, fileName, defaultW, defaultH, sizeLabel, isExpanded) {
        if (!previewContainer) return;
        const fileUrl = (typeof window.getTemplateAssetUrl === 'function')
            ? window.getTemplateAssetUrl(`elements/templates/files/${fileName}`)
            : (window.location && window.location.protocol === 'file:' ? `elements/templates/files/${fileName}` : `elements/templates/files/${fileName}?v=5.32.13`);

        fetch(fileUrl)
            .then(res => res.json())
            .then(opubData => {
                let page = (window.OpenPublisherMultiPageTemplates && typeof window.OpenPublisherMultiPageTemplates.getPreviewPage === 'function')
                    ? window.OpenPublisherMultiPageTemplates.getPreviewPage(opubData)
                    : ((opubData.hasMasterPage && Array.isArray(opubData.pages) && opubData.pages.length > 1) ? opubData.pages[1] : opubData.pages[0]);
                if (page && opubData && opubData.assets && window.OPImagePool && typeof window.OPImagePool.unpackPageWithAssets === 'function') {
                    page = window.OPImagePool.unpackPageWithAssets(page, opubData.assets);
                }
                const docPageCount = (window.OpenPublisherMultiPageTemplates && typeof window.OpenPublisherMultiPageTemplates.getDocumentPageCount === 'function')
                    ? window.OpenPublisherMultiPageTemplates.getDocumentPageCount(opubData)
                    : (Array.isArray(opubData.pages) ? Math.max(1, opubData.pages.length - (opubData.hasMasterPage ? 1 : 0)) : 1);
                let previewHTML = '';
                if (page && Array.isArray(page.elements)) {
                    page.elements.forEach(el => {
                        const inner = el.innerHTML || (el.imgSrc ? `<img src="${el.imgSrc}" style="width:100%;height:100%;object-fit:${(el.imgStyle && el.imgStyle.objectFit) || el.objectFit || 'contain'};display:block;">` : '');
                        previewHTML += `<div style="position:absolute; top:${el.top}; left:${el.left}; width:${el.width}; height:${el.height}; z-index:${el.zIndex}; transform:${el.transform || 'none'};">${inner}</div>`;
                    });
                }

                const w = parseInt(page.width) || defaultW || 794;
                const h = parseInt(page.height) || defaultH || 1123;
                const isMobile = window.innerWidth <= 768;
                const baseCardW = isMobile 
                    ? (isExpanded ? Math.max(130, Math.floor((Math.min(window.innerWidth, 500) - 36) / 2)) : 155)
                    : 200;
                const scale = baseCardW / w;
                const cardHeight = Math.round(h * scale);

                let badge = sizeLabel;
                if (!badge) {
                    if (typeof window.getPageSizeLabel === 'function') {
                        badge = window.getPageSizeLabel(w, h);
                    } else {
                        badge = `${w}x${h}`;
                    }
                }
                if (badge && /^a\d+$/i.test(badge)) {
                    badge = badge.toUpperCase();
                }

                const pagesBadge = docPageCount > 1 ? `<div class="dashboard-template-pages-badge">${docPageCount} Pages</div>` : '';
                const existingLinkBtn = previewContainer.querySelector('.dashboard-template-link-btn');
                previewContainer.style.height = `${cardHeight}px`;
                previewContainer.innerHTML = `
                    <div style="
                        width: ${page.width}; 
                        height: ${page.height}; 
                        background: ${page.background}; 
                        transform: scale(${scale}); 
                        transform-origin: 0 0; 
                        overflow: hidden; 
                        position: absolute; 
                        top: 0; left: 0;
                        pointer-events: none;
                    ">
                        ${previewHTML}
                    </div>
                    ${pagesBadge}
                    <div class="dashboard-template-badge">${badge}</div>
                `;
                if (existingLinkBtn) {
                    previewContainer.appendChild(existingLinkBtn);
                }
            })
            .catch(err => {
                previewContainer.innerHTML = `<div style="display:flex;align-items:center;justify-content:center;color:#999;font-size:0.75rem;height:100%;">Preview Unavailable</div>`;
            });
    },

    setupGridScroll: function(gridWrapper) {
        if (gridWrapper.dataset.scrollSetup) return;
        gridWrapper.dataset.scrollSetup = "true";
        
        const grid = gridWrapper.querySelector('.dashboard-template-grid, .dashboard-blank-grid');
        const leftBtn = gridWrapper.querySelector('.dashboard-scroll-left');
        const rightBtn = gridWrapper.querySelector('.dashboard-scroll-right');
        if (!grid || !leftBtn || !rightBtn) return;
        
        const updateButtons = () => {
            if (grid.scrollLeft > 0) {
                leftBtn.classList.add('visible');
            } else {
                leftBtn.classList.remove('visible');
            }
            if (grid.scrollLeft + grid.clientWidth < grid.scrollWidth - 1) {
                rightBtn.classList.add('visible');
            } else {
                rightBtn.classList.remove('visible');
            }
        };
        
        grid.addEventListener('scroll', updateButtons);
        // Timeout to allow layout to settle before checking scrollWidth
        setTimeout(updateButtons, 100);
        window.addEventListener('resize', updateButtons);
        
        leftBtn.addEventListener('click', () => {
            grid.scrollBy({ left: -300, behavior: 'smooth' });
        });
        rightBtn.addEventListener('click', () => {
            grid.scrollBy({ left: 300, behavior: 'smooth' });
        });
        
        // Touch / Drag to scroll
        let isDown = false;
        let startX;
        let scrollLeft;
        
        grid.addEventListener('mousedown', (e) => {
            // Prevent drag if clicking on a card or button that should handle its own event
            isDown = true;
            grid.style.cursor = 'grabbing';
            startX = e.pageX - grid.offsetLeft;
            scrollLeft = grid.scrollLeft;
        });
        grid.addEventListener('mouseleave', () => {
            isDown = false;
            grid.style.cursor = 'default';
        });
        grid.addEventListener('mouseup', () => {
            isDown = false;
            grid.style.cursor = 'default';
        });
        grid.addEventListener('mousemove', (e) => {
            if (!isDown) return;
            e.preventDefault();
            const x = e.pageX - grid.offsetLeft;
            const walk = (x - startX) * 2; // Scroll fast multiplier
            grid.scrollLeft = scrollLeft - walk;
        });
    },
    
    sortPortraitBeforeLandscape: function(templates) {
        if (!Array.isArray(templates)) return [];
        const portraitOrSquare = [];
        const landscape = [];
        templates.forEach(t => {
            if (!t) return;
            const w = Number(t.width) || 794;
            const h = Number(t.height) || 1123;
            if (w > h) {
                landscape.push(t);
            } else {
                portraitOrSquare.push(t);
            }
        });
        return portraitOrSquare.concat(landscape);
    },

    renderFeatured: function() {
        const featuredContainer = document.getElementById('dashboard-featured-grid');
        if (!featuredContainer || !this.templateData) return;
        featuredContainer.innerHTML = '';

        // Curated hand-picked featured templates: the best of the premium collection
        const featured = [
            { name: "New Year's Eve 2027 Gala (A4 / UK)",         file: 'posters_nye_2027_gala_uk.opub',            category: 'Posters' },
            { name: "New Year's Eve 2027 Countdown (Letter / US)",file: 'posters_nye_2027_countdown_us.opub',       category: 'Posters' },
            { name: 'Winter Wonderland Workshop',             file: 'flyers_winter_wonderland_workshop.opub', category: 'Flyers' },
            { name: 'Back To School',                         file: 'posters_back_to_school.opub',            category: 'Posters' },
            { name: 'Dear Santa Letter',                      file: 'letterheads_dear_santa.opub',             category: 'Letterheads' },
            { name: 'Your Elf is Back Letter',                file: 'letterheads_your_elf_is_back.opub',       category: 'Letterheads' },
            { name: 'Gardening Club Event Flyer',             file: 'flyers_gardening_club.opub',              category: 'Flyers' },
            { name: 'After School Art Club Flyer',            file: 'flyers_after_school_art_club.opub',       category: 'Flyers' },
            { name: 'After School IT Club Flyer',             file: 'flyers_it_club.opub',                     category: 'Flyers' },
            { name: 'Electrician Services Flyer',             file: 'flyers_electrician.opub',                 category: 'Flyers' },
            { name: 'Auto Repair & Service Flyer',            file: 'flyers_auto_repair.opub',                 category: 'Flyers' },
            { name: 'Music Lessons Academy Flyer',            file: 'flyers_music_lessons.opub',               category: 'Flyers' },
            { name: 'Dog Groomer Flyer',                      file: 'flyers_dog_groomer.opub',                 category: 'Flyers' },
            { name: 'Exploring Abstract Concepts Flyer',      file: 'flyers_exploring_abstract_concepts.opub', category: 'Flyers' },
            { name: 'Executive Summary',                      file: 'reports_executive_summary.opub',         category: 'Reports' },
            { name: 'Black Tie Gala',                         file: 'invitations_black_tie_gala.opub',         category: 'Invitations' },
            { name: 'Nightclub Event',                        file: 'flyers_nightclub_event.opub',             category: 'Flyers' },
            { name: 'Creative Director',                      file: 'resumes_creative_director.opub',          category: 'Resumes' },
            { name: 'Gaming Magazine',                        file: 'magazines_gaming_cover.opub',             category: 'Magazines' },
            { name: 'Yacht Charter',                          file: 'brochures_yacht_charter.opub',            category: 'Brochures' },
            { name: "Santa's Official Nice List Certificate", file: 'certificates_santa_nice_list.opub',       category: 'Certificates' },
            { name: 'Gold Excellence Award',                  file: 'certificates_excellence_gold.opub',       category: 'Certificates' },
        ];

        const resolved = featured.map(item => {
            const catTemplates = this.templateData[item.category];
            const template = catTemplates
                ? catTemplates.find(t => t.file === item.file)
                : null;
            return template || { name: item.name, file: item.file };
        });

        this.sortPortraitBeforeLandscape(resolved).forEach(t => {
            featuredContainer.appendChild(this.createTemplateCard(t));
        });
    },

    renderMultiPageTemplates: function() {
        const section = document.getElementById('dashboard-multipage-section');
        const grid = document.getElementById('dashboard-multipage-grid');
        if (!section || !grid || !this.templateData) return;

        grid.innerHTML = '';
        const seenFiles = new Set();
        const multiPageTemplates = [];

        Object.keys(this.templateData).forEach(cat => {
            const list = this.templateData[cat];
            if (!Array.isArray(list)) return;
            list.forEach(t => {
                if (t && typeof t.pages === 'number' && t.pages > 1 && t.file && !seenFiles.has(t.file)) {
                    seenFiles.add(t.file);
                    multiPageTemplates.push(t);
                }
            });
        });

        if (multiPageTemplates.length === 0) {
            section.style.display = 'none';
            return;
        }

        section.style.display = '';
        this.sortPortraitBeforeLandscape(multiPageTemplates).forEach(t => {
            grid.appendChild(this.createTemplateCard(t));
        });

        const gridContainer = grid.closest('.dashboard-grid-container');
        if (gridContainer) {
            this.setupGridScroll(gridContainer);
        }
        setTimeout(() => window.dispatchEvent(new Event('resize')), 120);
    },

    
    renderCategoriesRows: function() {
        const container = document.getElementById('dashboard-categories-container');
        if (!container || !this.templateData) return;
        container.innerHTML = '';
        
        const cats = Object.keys(this.templateData);
        cats.forEach(cat => {
            const templates = this.templateData[cat];
            if (!templates || templates.length === 0) return;
            
            const section = document.createElement('div');
            section.className = 'dashboard-section';
            
            const header = document.createElement('div');
            header.className = 'dashboard-section-title';
            header.innerHTML = `<span>${cat}</span> <a onclick="DashboardSystem.openCategory('${cat}')">See all &rarr;</a>`;
            
            const gridContainer = document.createElement('div');
            gridContainer.className = 'dashboard-grid-container';
            
            const leftBtn = document.createElement('div');
            leftBtn.className = 'dashboard-scroll-btn dashboard-scroll-left';
            leftBtn.innerHTML = '<i class="fas fa-chevron-left"></i>';
            
            const rightBtn = document.createElement('div');
            rightBtn.className = 'dashboard-scroll-btn dashboard-scroll-right';
            rightBtn.innerHTML = '<i class="fas fa-chevron-right"></i>';
            
            const grid = document.createElement('div');
            grid.className = 'dashboard-template-grid';
            
            // Show up to 10 in the row for better scrolling demo, with landscape cards grouped at far right
            const max = Math.min(templates.length, 10);
            const orderedTemplates = this.sortPortraitBeforeLandscape(templates.slice(0, max));
            orderedTemplates.forEach(t => {
                grid.appendChild(this.createTemplateCard(t));
            });
            
            gridContainer.appendChild(leftBtn);
            gridContainer.appendChild(grid);
            gridContainer.appendChild(rightBtn);
            
            section.appendChild(header);
            section.appendChild(gridContainer);
            container.appendChild(section);
            
            // Setup scrolling functionality
            DashboardSystem.setupGridScroll(gridContainer);
        });
    },
    
    populateCategoriesNav: function() {
        const navContainer = document.getElementById('dashboard-nav-categories');
        if (!navContainer || !this.templateData) return;
        navContainer.innerHTML = '';
        
        const cats = Object.keys(this.templateData);
        cats.forEach(cat => {
            const item = document.createElement('div');
            item.className = 'dashboard-nav-item';
            item.setAttribute('data-tab', 'dashboard-tab-category');
            item.setAttribute('data-category', cat);
            // We use standard icon for all, but could map if needed
            item.innerHTML = `<i class="far fa-file-alt"></i> ${cat}`;
            
            item.addEventListener('click', (e) => {
                document.querySelectorAll('.dashboard-nav-item').forEach(t => t.classList.remove('active'));
                item.classList.add('active');
                
                document.querySelectorAll('.dashboard-tab-pane').forEach(p => p.classList.remove('active'));
                document.getElementById('dashboard-tab-category').classList.add('active');
                
                this.renderCategoryGrid(cat);
            });
            
            navContainer.appendChild(item);
        });
    },
    
    openCategory: function(catName) {
        // Find the nav item and click it
        const navItem = document.querySelector(`.dashboard-nav-item[data-category="${catName}"]`);
        if (navItem) {
            navItem.click();
        } else {
            // Fallback
            document.querySelectorAll('.dashboard-tab-pane').forEach(p => p.classList.remove('active'));
            document.getElementById('dashboard-tab-category').classList.add('active');
            this.renderCategoryGrid(catName);
        }
    },
    
    renderCategoryGrid: function(catName) {
        const titleEl = document.getElementById('dashboard-category-title');
        const gridEl = document.getElementById('dashboard-category-grid');
        
        if (!titleEl || !gridEl || !this.templateData) return;
        
        titleEl.textContent = catName;
        gridEl.innerHTML = '';
        
        const templates = this.templateData[catName] || [];
        templates.forEach(t => {
            gridEl.appendChild(this.createTemplateCard(t, true));
        });
    },
    
    handleSearch: function(query) {
        // If query is empty, go back to New tab without losing search input focus
        if (!query.trim()) {
            const wasFocused = (document.activeElement === document.getElementById('dashboard-search-input'));
            document.querySelectorAll('.dashboard-nav-item').forEach(t => t.classList.remove('active'));
            const newTab = document.getElementById('nav-tab-new');
            if (newTab) newTab.classList.add('active');
            document.querySelectorAll('.dashboard-tab-pane').forEach(p => p.classList.remove('active'));
            const newPane = document.getElementById('dashboard-tab-new');
            if (newPane) newPane.classList.add('active');
            if (wasFocused) {
                const input = document.getElementById('dashboard-search-input');
                if (input && document.activeElement !== input) input.focus();
            }
            return;
        }
        
        if (!this.templateData) return;
        
        // Deselect all tabs
        document.querySelectorAll('.dashboard-nav-item').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.dashboard-tab-pane').forEach(p => p.classList.remove('active'));
        
        // Show Search pane
        const searchPane = document.getElementById('dashboard-tab-search');
        searchPane.classList.add('active');
        
        const titleEl = document.getElementById('dashboard-search-title');
        const gridEl = document.getElementById('dashboard-search-grid');
        
        titleEl.textContent = `Search Results for "${query}"`;
        gridEl.innerHTML = '';
        
        let found = 0;
        Object.keys(this.templateData).forEach(cat => {
            this.templateData[cat].forEach(t => {
                if (t.name.toLowerCase().includes(query) || cat.toLowerCase().includes(query)) {
                    gridEl.appendChild(this.createTemplateCard(t, true));
                    found++;
                }
            });
        });
        
        if (found === 0) {
            gridEl.innerHTML = `<div style="grid-column: 1/-1; padding: 40px; text-align: center; color: var(--ui-text-muted);">No templates found matching "${query}"</div>`;
        }
    },
    
    _escapeHtml: function(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },

    loadRecentFiles: async function() {
        const recentContainer = document.getElementById('dashboard-recent-grid');
        if (!recentContainer) return;

        const renderGen = ++this._recentRenderGen;

        let recentFiles = [];
        try {
            recentFiles = await RecentFilesStore.getAllMeta();
        } catch (e) {
            console.warn('[RecentFilesStore] Failed to load recent files metadata:', e);
        }

        // Discard stale async reads if a newer loadRecentFiles() call started
        if (renderGen !== this._recentRenderGen) return;

        if (!recentFiles || recentFiles.length === 0) {
            recentContainer.innerHTML = `
                <div class="dashboard-recent-empty" style="grid-column: 1/-1;">
                    <i class="far fa-folder-open"></i>
                    <div>No recent files yet.</div>
                    <div style="font-size: 0.9rem; margin-top: 5px;">Create a new document or open an existing one to see it here.</div>
                </div>
            `;
            return;
        }

        recentContainer.innerHTML = '';

        const isMobile = window.innerWidth <= 768;
        const baseCardW = isMobile ? 155 : 200;

        recentFiles.forEach(file => {
            const date = new Date(file.lastModified);
            const dateStr = isNaN(date.getTime())
                ? ''
                : (date.toLocaleDateString() + ' ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));

            const card = document.createElement('div');
            card.className = 'dashboard-template-card';

            // Support v2 lightweight metadata records AND legacy localStorage fallback records with inline file.data
            const legacyData = (file && file.data && typeof file.data === 'object') ? file.data : null;
            const isEncrypted = Boolean((file && file.isEncrypted) || (legacyData && legacyData.encrypted));
            let previewPage = (!isEncrypted && file && file.previewPage && typeof file.previewPage === 'object')
                ? file.previewPage
                : null;
            let masterElements = (!isEncrypted && file && Array.isArray(file.masterElements))
                ? file.masterElements
                : null;
            let hasMaster = Boolean(file && file.hasMasterPage);

            if (!previewPage && !isEncrypted && legacyData && Array.isArray(legacyData.pages)) {
                const legacyPages = legacyData.pages;
                hasMaster = Boolean(legacyData.hasMasterPage && legacyPages.length > 1);
                previewPage = hasMaster ? legacyPages[1] : (legacyPages[0] || null);
                if (hasMaster && previewPage && !previewPage.ignoreMasterPage && legacyPages[0] && Array.isArray(legacyPages[0].elements)) {
                    masterElements = legacyPages[0].elements;
                }
            }

            const pW = (previewPage && parseFloat(previewPage.width)) || 794;
            const pH = (previewPage && parseFloat(previewPage.height)) || 1123;
            const rawCardH = Math.round(pH * (baseCardW / pW));
            const cardHeight = Math.max(110, Math.min(290, rawCardH));
            const fitScale = Math.min(baseCardW / pW, cardHeight / pH);
            const stageW = Math.max(1, Math.round(pW * fitScale));
            const stageH = Math.max(1, Math.round(pH * fitScale));

            const previewEl = document.createElement('div');
            previewEl.className = 'dashboard-template-preview';
            previewEl.style.height = `${cardHeight}px`;
            previewEl.style.display = 'flex';
            previewEl.style.alignItems = 'center';
            previewEl.style.justifyContent = 'center';
            previewEl.style.background = 'var(--ruler-bg, #f4f4f4)';
            previewEl.style.position = 'relative';
            previewEl.style.overflow = 'hidden';

            let renderedThumb = false;
            if (!isEncrypted && previewPage && typeof window.renderThumbnailHTML === 'function') {
                try {
                    // Merge only this Recent document's own Master Page elements (never state.pages[0])
                    let previewPageForThumb = previewPage;
                    if (hasMaster && !previewPage.ignoreMasterPage && Array.isArray(masterElements) && masterElements.length > 0) {
                        const ownMasterEls = masterElements.map(e => Object.assign({}, e, { _isMaster: true }));
                        previewPageForThumb = Object.assign({}, previewPage, {
                            elements: ownMasterEls.concat(previewPage.elements || [])
                        });
                    }
                    if (file && file.data && file.data.assets && window.OPImagePool && typeof window.OPImagePool.unpackPageWithAssets === 'function') {
                        previewPageForThumb = window.OPImagePool.unpackPageWithAssets(previewPageForThumb, file.data.assets);
                    }

                    // Pass pageIndex = null so renderThumbnailHTML never reads the currently open document's Master Page or headers/footers
                    const thumbEl = window.renderThumbnailHTML(previewPageForThumb, null, stageW);
                    if (thumbEl) {
                        const stage = document.createElement('div');
                        stage.className = 'dashboard-recent-thumb-stage';
                        stage.style.cssText = `width:${stageW}px; height:${stageH}px; position:relative; overflow:hidden; flex-shrink:0; pointer-events:none; user-select:none; background:${previewPage.background || '#ffffff'};`;
                        thumbEl.style.position = 'absolute';
                        thumbEl.style.top = '0';
                        thumbEl.style.left = '0';
                        stage.appendChild(thumbEl);
                        previewEl.appendChild(stage);
                        renderedThumb = true;
                    }
                } catch (thumbErr) {
                    renderedThumb = false;
                }
            }

            if (!renderedThumb) {
                if (isEncrypted) {
                    previewEl.innerHTML = `<div class="dashboard-recent-fallback"><i class="fas fa-lock"></i></div>`;
                } else if (file.thumbnail) {
                    previewEl.style.backgroundImage = `url('${file.thumbnail}')`;
                    previewEl.style.backgroundSize = 'cover';
                } else {
                    previewEl.innerHTML = `<div class="dashboard-recent-fallback"><i class="far fa-file-alt"></i></div>`;
                }
            }

            if (file.pageSize) {
                const badgeEl = document.createElement('div');
                badgeEl.className = 'dashboard-template-badge';
                badgeEl.textContent = String(file.pageSize);
                previewEl.appendChild(badgeEl);
            }

            const titleEl = document.createElement('div');
            titleEl.className = 'dashboard-template-title';
            titleEl.textContent = String(file.name || 'Untitled.opub');
            titleEl.title = String(file.name || '');

            const dateEl = document.createElement('div');
            dateEl.style.cssText = 'font-size: 0.75rem; color: var(--ui-text-muted); margin-top: 2px;';
            dateEl.textContent = dateStr;

            card.appendChild(previewEl);
            card.appendChild(titleEl);
            card.appendChild(dateEl);

            card.onclick = async () => {
                this.hide();
                let docData = (file && file.data && typeof file.data === 'object') ? file.data : null;
                if (!docData) {
                    try {
                        docData = await RecentFilesStore.getPayload(file.name);
                    } catch (loadErr) {
                        console.warn('[RecentFilesStore] Failed to load recent payload:', loadErr);
                        docData = null;
                    }
                }

                if (!docData) {
                    if (typeof DialogSystem !== 'undefined' && typeof DialogSystem.alert === 'function') {
                        DialogSystem.alert(
                            'File Not Cached Locally',
                            `The cached copy of "${file.name}" is no longer available in browser storage. Please open it directly using File -> Open.`
                        );
                    } else {
                        alert(`The cached copy of "${file.name}" is no longer available. Please open it directly using File -> Open.`);
                    }
                    return;
                }

                if (typeof window.handlePublisherFileLoad === 'function') {
                    window._opSuppressRecentOnNextLoad = true;
                    window._pendingOpenedOpubName = file.name;
                    window.handlePublisherFileLoad(docData);
                } else {
                    // Fallback direct load
                    state.pages = [];
                    state.history = [];
                    state.historyIndex = -1;
                    
                    let fileData = docData || {};
                    if (fileData && fileData.assets && window.OPImagePool && typeof window.OPImagePool.unpackOpubAssets === 'function') {
                        fileData = window.OPImagePool.unpackOpubAssets(fileData);
                    }
                    state.dpi = fileData.dpi || (fileData.pages && fileData.pages[0] && fileData.pages[0].dpi) || 96;
                    const savedGlobalUnit = (window.UnitConversionService && typeof window.UnitConversionService.getSavedUnit === 'function')
                        ? window.UnitConversionService.getSavedUnit()
                        : null;
                    const resolvedUnit = savedGlobalUnit || ((fileData.rulerUnit && fileData.rulerUnitExplicit) ? fileData.rulerUnit : (fileData.unit || 'cm'));
                    state.unit = resolvedUnit;
                    state.format = fileData.format || (fileData.pages && fileData.pages[0] && fileData.pages[0].format) || (file.pageSize !== 'Custom' ? file.pageSize : null) || null;
                    state.margins = fileData.margins;
                    state.marginsDpi = fileData.marginsDpi || state.dpi;
                    state.hasMasterPage = fileData.hasMasterPage || false;
                    state.headersVisible = typeof fileData.headersVisible === 'boolean' ? fileData.headersVisible : (state.hasMasterPage || false);
                    state.isSpreadMode = !!fileData.isSpreadMode;
                    state.coverPageAlone = (typeof fileData.coverPageAlone === 'boolean') ? fileData.coverPageAlone : true;
                    state.rulerOriginX = fileData.rulerOriginX || 0;
                    state.rulerOriginY = fileData.rulerOriginY || 0;
                    state.rulerUnit = resolvedUnit;
                    state._userExplicitRulerUnit = !!(savedGlobalUnit || fileData.rulerUnitExplicit);
                    if (window.DimensionControlService && typeof window.DimensionControlService.sync === 'function') {
                        window.DimensionControlService.sync(null, true);
                    }
                    state.documentProperties = fileData.documentProperties || { author: '', company: '', subject: '', keywords: '' };

                    state.pages = JSON.parse(JSON.stringify(fileData.pages || []));
                    if (typeof window.normalizeLegacySpreadPagesOnLoad === 'function') {
                        state.pages = window.normalizeLegacySpreadPagesOnLoad(state.pages, state.isSpreadMode, !!state.hasMasterPage, fileData.spreadModelVersion);
                    }
                    if (typeof window.syncSpreadRibbonUI === 'function') window.syncSpreadRibbonUI();
                    if (window.MasterHeaderFooterEngine && typeof window.MasterHeaderFooterEngine.migrateLoadedDocument === 'function') {
                        window.MasterHeaderFooterEngine.migrateLoadedDocument(fileData);
                    }
                    const initialIdx = (state.hasMasterPage && state.pages.length > 1) ? 1 : 0;
                    state.currentPageIndex = initialIdx;
                    if (window.VariableFontsEngine && typeof window.VariableFontsEngine.restoreFromOpub === 'function') {
                        Promise.resolve(window.VariableFontsEngine.restoreFromOpub(fileData.variableFonts || null, fileData)).catch(() => false);
                    }
                    renderPage(state.pages[initialIdx]);
                    updateSidebar();
                }
            };

            recentContainer.appendChild(card);
        });
    },

    // Call this whenever a file is saved or opened to update the recent list
    addToRecent: function(name, opubData, thumbDataUrl, pageSizeLabel) {
        if (typeof name === 'object' && name !== null && !opubData) {
            opubData = name;
            name = opubData.title || 'Untitled';
        }
        const cleanName = String(name || 'Untitled').trim() || 'Untitled';
        const explicitSizeLabel = (pageSizeLabel && pageSizeLabel !== 'Custom')
            ? pageSizeLabel
            : ((opubData && opubData.format) || (typeof state !== 'undefined' && state.format) || pageSizeLabel || 'Custom');

        const entry = {
            name: cleanName,
            thumbnail: thumbDataUrl || '',
            lastModified: new Date().toISOString(),
            pageSize: explicitSizeLabel
        };

        return RecentFilesStore.upsert(entry, opubData)
            .then(() => this.loadRecentFiles())
            .catch((e) => {
                console.warn('[RecentFilesStore] Failed to save to recent files:', e);
            });
    },

    removeFromRecent: function(name) {
        if (!name) return Promise.resolve();
        return RecentFilesStore.remove(name)
            .then(() => this.loadRecentFiles())
            .catch((e) => {
                console.warn('[RecentFilesStore] Failed to remove recent file:', e);
            });
    },

    _buildLightweightPreviewMeta: RecentFilesStore.buildLightweightPreviewMeta
};
