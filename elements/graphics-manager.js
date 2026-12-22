window.GraphicsManager = {
    toggleSidebar: function() {
        const sidebar = document.getElementById('op-graphics-sidebar');
        if (sidebar) {
            if (sidebar.classList.contains('visible')) {
                sidebar.classList.remove('visible');
            } else {
                if (typeof window.retractOtherSidebars === 'function') {
                    window.retractOtherSidebars('op-graphics-sidebar');
                } else {
                    document.getElementById('op-table-sidebar')?.classList.remove('visible');
                    document.getElementById('op-image-sidebar')?.classList.remove('visible');
                    document.getElementById('op-wordart-sidebar')?.classList.remove('visible');
                    document.getElementById('op-a11y-sidebar')?.classList.remove('visible');
                    document.getElementById('op-design-checker-sidebar')?.classList.remove('visible');
                    document.getElementById('op-dimensions-sidebar')?.classList.remove('visible');
                }
                sidebar.classList.add('visible');
                this.scanImages();
            }
        }
    },

    getElementUid: function(el) {
        if (!el) return '';
        return el.uid || (el.filterAttributes && el.filterAttributes['data-el-uid']) || el.id || '';
    },

    scanImages: function() {
        if (typeof serializeCurrentPage === 'function' && typeof state !== 'undefined' && state.pages) {
            state.pages[state.currentPageIndex] = serializeCurrentPage();
        }

        const imagesList = [];

        if (typeof state !== 'undefined' && Array.isArray(state.pages)) {
            for (let i = 0; i < state.pages.length; i++) {
                const p = state.pages[i];
                if (!p || !Array.isArray(p.elements)) continue;

                p.elements.forEach((el, index) => {
                    if (el && (el.imgSrc || el.type === 'image' || (el.type === 'shape' && el.imgSrc))) {
                        imagesList.push({
                            pageIndex: i,
                            elementIndex: index,
                            uid: this.getElementUid(el),
                            src: el.imgSrc || '',
                            element: el
                        });
                    }
                });
            }
        }
        this.renderList(imagesList);
    },

    formatBytes: function(bytes, decimals = 2) {
        if (!+bytes) return '0 Bytes';
        const k = 1024;
        const dm = decimals < 0 ? 0 : decimals;
        const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return `${parseFloat((bytes / Math.pow(k, i)).toFixed(dm))} ${sizes[i]}`;
    },

    _findSerializedElement: function(pageIndex, elementIndex, elUid) {
        const page = (typeof state !== 'undefined' && state.pages) ? state.pages[pageIndex] : null;
        if (!page || !Array.isArray(page.elements)) return null;
        if (elUid) {
            const match = page.elements.find(el => el && this.getElementUid(el) === elUid);
            if (match) return match;
        }
        return page.elements[elementIndex] || null;
    },

    _findLiveDomElement: function(pageIndex, elementIndex, elUid) {
        const paper = document.getElementById('paper');
        if (!paper) return null;
        const isLivePage = (typeof state !== 'undefined' && (
            state.currentPageIndex === pageIndex ||
            (paper.dataset && (
                parseInt(paper.dataset.spreadLeftIndex, 10) === pageIndex ||
                parseInt(paper.dataset.spreadRightIndex, 10) === pageIndex
            ))
        ));
        if (!isLivePage) return null;

        if (elUid && typeof window.findElementOnPaperByRef === 'function') {
            const found = window.findElementOnPaperByRef(elUid);
            if (found) return found;
        }
        const els = paper.querySelectorAll('.pub-element:not(.master-page-element)');
        return els[elementIndex] || null;
    },

    updateLinkedImage: function(pageIndex, elementIndex, elUid) {
        const elData = this._findSerializedElement(pageIndex, elementIndex, elUid);
        if (!elData) return;

        const isEmbedded = !elData.imgSrc || elData.imgSrc.startsWith('data:');

        if (!isEmbedded) {
            let url = elData.imgSrc;
            const qIdx = url.indexOf('?');
            if (qIdx !== -1) {
                url = url.substring(0, qIdx);
            }

            const newUrl = url + '?t=' + Date.now();
            elData.imgSrc = newUrl;

            const domEl = this._findLiveDomElement(pageIndex, elementIndex, elUid);
            if (domEl) {
                const img = domEl.querySelector('img');
                if (img) img.src = newUrl;
            }

            if (typeof updateThumbnails === 'function') updateThumbnails();
            if (typeof pushHistory === 'function') pushHistory();
            this.scanImages();
            return;
        }

        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/*,.tif,.tiff,image/tiff';
        input.onchange = (e) => {
            if (e.target.files && e.target.files[0]) {
                const picked = e.target.files[0];
                const applyNewUrl = (newUrl) => {
                    elData.imgSrc = newUrl;

                    const domEl = this._findLiveDomElement(pageIndex, elementIndex, elUid);
                    if (domEl) {
                        const img = domEl.querySelector('img');
                        if (img) {
                            img.src = newUrl;
                            if (typeof window.applyProportionalCoverFit === 'function') {
                                window.applyProportionalCoverFit(domEl, img);
                            }
                        }
                    }

                    if (typeof updateThumbnails === 'function') updateThumbnails();
                    if (typeof pushHistory === 'function') pushHistory();
                    this.scanImages();
                };
                if (window.OP_TIFF && window.OP_TIFF.isTiffFile(picked)) {
                    window.OP_TIFF.decodeFileToDataUrl(picked, applyNewUrl);
                } else {
                    const reader = new FileReader();
                    reader.onload = (evt) => applyNewUrl(evt.target.result);
                    reader.readAsDataURL(picked);
                }
            }
        };
        input.click();
    },

    renderList: function(imagesList) {
        const container = document.getElementById('graphics-manager-results');
        if (!container) return;

        if (imagesList.length === 0) {
            container.innerHTML = '<div class="op-inspector-empty"><i class="fas fa-image op-inspector-empty-icon op-icon-muted"></i><p>No graphics found in this document.</p></div>';
            return;
        }

        container.innerHTML = `<div class="op-inspector-toolbar"><span>Total Graphics: <strong style="color:var(--ui-text)">${imagesList.length}</strong></span><button type="button" class="op-inspector-rescan-btn" onclick="window.GraphicsManager.scanImages()"><i class="fas fa-sync-alt"></i> Refresh</button></div>`;

        const listDiv = document.createElement('div');
        listDiv.className = 'graphics-manager-list';

        imagesList.forEach((item, idx) => {
            const safeUid = String(item.uid || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
            const card = document.createElement('div');
            card.className = 'graphics-card';
            card.onclick = () => this.goToFileManagerImage(item.pageIndex, item.elementIndex, item.uid);

            const thumbContainer = document.createElement('div');
            thumbContainer.className = 'graphics-card-thumb';

            const img = document.createElement('img');
            img.src = item.src;
            thumbContainer.appendChild(img);

            const details = document.createElement('div');
            details.className = 'graphics-card-details';

            const isEmbedded = !item.src || item.src.startsWith('data:');
            const typeBadge = isEmbedded
                ? `<span class="op-gm-badge op-gm-badge-embedded"><i class="fas fa-file-archive"></i> Embedded</span>`
                : `<span class="op-gm-badge op-gm-badge-linked"><i class="fas fa-link"></i> Linked</span>`;

            const updateBtnHtml = `<div class="op-issue-card-actions" style="margin-top:8px;">
                <button type="button" class="op-issue-btn op-issue-btn-secondary" onclick="event.stopPropagation(); window.GraphicsManager.goToFileManagerImage(${item.pageIndex}, ${item.elementIndex}, '${safeUid}')"><i class="fas fa-crosshairs"></i> Locate</button>
                <button type="button" class="op-issue-btn op-issue-btn-primary" onclick="event.stopPropagation(); window.GraphicsManager.updateLinkedImage(${item.pageIndex}, ${item.elementIndex}, '${safeUid}')"><i class="fas fa-sync-alt"></i> Update Image</button>
            </div>`;

            details.innerHTML = `
                <div class="graphics-card-page">Page ${item.pageIndex + 1}</div>
                <div style="margin-bottom:4px;">${typeBadge}</div>
                <div id="res-${idx}" class="graphics-card-meta"><i class="fas fa-spinner fa-spin"></i> Measuring...</div>
                <div id="size-${idx}" class="graphics-card-meta"><i class="fas fa-spinner fa-spin"></i> Calculating...</div>
                ${updateBtnHtml}
            `;

            card.appendChild(thumbContainer);
            card.appendChild(details);
            listDiv.appendChild(card);

            const tempImg = new Image();
            tempImg.onload = function() {
                const resEl = document.getElementById(`res-${idx}`);
                if (resEl) resEl.innerHTML = `<i class="fas fa-crop-alt"></i> ${this.naturalWidth || this.width} x ${this.naturalHeight || this.height} px`;
            };
            tempImg.onerror = function() {
                const resEl = document.getElementById(`res-${idx}`);
                if (resEl) resEl.innerHTML = `<i class="fas fa-exclamation-triangle" style="color:var(--ui-danger, #dc2626)"></i> Error`;
            };
            tempImg.src = item.src;

            if (isEmbedded) {
                const base64str = item.src ? item.src.split(',')[1] : '';
                if (base64str) {
                    const sizeBytes = Math.floor(base64str.length * 0.75);
                    setTimeout(() => {
                        const sizeEl = document.getElementById(`size-${idx}`);
                        if (sizeEl) sizeEl.innerHTML = `<i class="fas fa-hdd"></i> ${window.GraphicsManager.formatBytes(sizeBytes)}`;
                    }, 50);
                } else {
                    const sizeEl = document.getElementById(`size-${idx}`);
                    if (sizeEl) sizeEl.innerHTML = `<i class="fas fa-hdd"></i> Unknown`;
                }
            } else {
                fetch(item.src, { method: 'HEAD', mode: 'cors' })
                    .then(response => {
                        const size = response.headers.get('content-length');
                        const sizeEl = document.getElementById(`size-${idx}`);
                        if (sizeEl) {
                            sizeEl.innerHTML = size
                                ? `<i class="fas fa-hdd"></i> ${window.GraphicsManager.formatBytes(size)}`
                                : `<i class="fas fa-hdd"></i> Unknown`;
                        }
                    })
                    .catch(() => {
                        const sizeEl = document.getElementById(`size-${idx}`);
                        if (sizeEl) sizeEl.innerHTML = `<i class="fas fa-hdd"></i> Blocked (CORS/Network)`;
                    });
            }
        });

        container.appendChild(listDiv);
    },

    goToFileManagerImage: function(pageIndex, elementIndex, elUid) {
        if (elUid && typeof window.highlightIssueElement === 'function') {
            window.highlightIssueElement(elUid, pageIndex, { closeDialog: false });
            return;
        }
        const focusByIndex = () => {
            const paper = document.getElementById('paper');
            if (!paper) return;
            const els = paper.querySelectorAll('.pub-element:not(.master-page-element)');
            const el = els[elementIndex];
            if (el && typeof window.highlightIssueElement === 'function') {
                window.highlightIssueElement(el, pageIndex, { closeDialog: false });
            } else if (el && typeof selectElement === 'function') {
                selectElement(el, { stopPropagation: function() {} });
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        };

        if (typeof state !== 'undefined' && state.currentPageIndex !== pageIndex && typeof switchPage === 'function') {
            switchPage(pageIndex);
            setTimeout(focusByIndex, 150);
        } else {
            focusByIndex();
        }
    }
};
