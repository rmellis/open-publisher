window.DesignChecker = {
    issues: [],
    ignoredKeys: new Set(),
    _imageProbeCache: new Map(), // src -> { status: 'ok'|'error'|'pending', w, h }
    _scanSeq: 0,

    ensureSidebar: function() {
        let sidebar = document.getElementById('op-design-checker-sidebar');
        if (sidebar) return sidebar;
        const workspace = document.querySelector('.workspace') || document.body;
        if (!workspace) return null;
        sidebar = document.createElement('div');
        sidebar.id = 'op-design-checker-sidebar';
        sidebar.className = 'sidebar-panel op-sidebar';
        sidebar.innerHTML = `<div class="op-sidebar-header">
                <span class="op-sidebar-title">Design Checker</span>
                <div class="op-sidebar-top-btns">
                    <button type="button" class="op-sidebar-header-btn op-sidebar-help-btn op-modal-help-btn" title="Document Info &amp; Preflight Help" aria-label="Document Info &amp; Preflight Help" onclick="if(window.OpenPublisherHelp) window.OpenPublisherHelp.open('document-info')"><i class="fas fa-question"></i></button>
                    <button type="button" class="op-sidebar-header-btn op-sidebar-close-btn custom-dialog-close" title="Close" aria-label="Close" onclick="document.getElementById('op-design-checker-sidebar').classList.remove('visible')"><i class="fas fa-times"></i></button>
                </div>
            </div>
            <div id="design-checker-sidebar-results" class="op-inspector-body"></div>
        `;
        workspace.appendChild(sidebar);
        return sidebar;
    },

    openSidebar: function() {
        const sidebar = this.ensureSidebar();
        if (!sidebar) return;
        if (typeof DialogSystem !== 'undefined' && typeof DialogSystem.close === 'function') {
            const dlg = document.getElementById('custom-dialog-overlay');
            if (dlg && dlg.style.display && dlg.style.display !== 'none') {
                DialogSystem.close();
            }
        }
        if (typeof window.retractOtherSidebars === 'function') {
            window.retractOtherSidebars('op-design-checker-sidebar');
        } else {
            document.querySelectorAll('.sidebar-panel.visible, .op-sidebar.visible').forEach(p => {
                if (p.id !== 'op-design-checker-sidebar') p.classList.remove('visible');
            });
        }
        sidebar.classList.add('visible');
        this.scanDocument();
    },

    toggleSidebar: function() {
        const sidebar = this.ensureSidebar();
        if (!sidebar) return;
        if (sidebar.classList.contains('visible')) {
            sidebar.classList.remove('visible');
        } else {
            this.openSidebar();
        }
    },

    isSvgSource: function(src) {
        if (!src || typeof src !== 'string') return false;
        const s = src.trim().toLowerCase();
        if (s.startsWith('data:image/svg+xml')) return true;
        const clean = s.split('#')[0].split('?')[0];
        return clean.endsWith('.svg');
    },

    getRotationDegrees: function(transformStr) {
        if (!transformStr || typeof transformStr !== 'string') return 0;
        const m = transformStr.match(/rotate\(\s*([-+]?[\d.]+)\s*deg\s*\)/i);
        return m ? (parseFloat(m[1]) || 0) : 0;
    },

    getRotatedBounds: function(left, top, width, height, rotDeg) {
        if (!rotDeg || Math.abs(rotDeg % 360) < 0.01) {
            return { minX: left, minY: top, maxX: left + width, maxY: top + height };
        }
        const rad = (rotDeg * Math.PI) / 180;
        const cos = Math.abs(Math.cos(rad));
        const sin = Math.abs(Math.sin(rad));
        const hw = width / 2;
        const hh = height / 2;
        const cx = left + hw;
        const cy = top + hh;
        const rx = hw * cos + hh * sin;
        const ry = hw * sin + hh * cos;
        return { minX: cx - rx, minY: cy - ry, maxX: cx + rx, maxY: cy + ry };
    },

    getElementUid: function(el, pageIndex, elIndex) {
        if (!el) return `dc-p${pageIndex}-e${elIndex}`;
        return el.uid || (el.filterAttributes && el.filterAttributes['data-el-uid']) || el.id || `dc-p${pageIndex}-e${elIndex}`;
    },

    makeIssueKey: function(code, pageIndex, uid) {
        return `${code}::${pageIndex}::${uid || 'page'}`;
    },

    isIgnoredStructuralElement: function(el) {
        if (!el) return true;
        if (el.isBorder) return true;
        if (el.id === 'native-border-art-border' || el.id === 'native-blueprint-border') return true;
        const attrs = el.filterAttributes || {};
        if (attrs['data-is-border'] === 'true' || attrs['data-is-theme'] === 'true' || attrs['data-spread-chrome'] === 'true') {
            return true;
        }
        return false;
    },

    computeEffectiveDpi: function(natW, natH, boxW, boxH, pageDpi, imgStyle, objectFitRaw) {
        if (!natW || !natH || !boxW || !boxH) return null;
        const dpi = (Number.isFinite(pageDpi) && pageDpi > 0) ? pageDpi : 96;
        const style = imgStyle || {};
        const fit = String(objectFitRaw || style.objectFit || 'fill').trim().toLowerCase();

        // Detect explicit crop scaling where <img> is wider/taller than its container box
        let effBoxW = boxW;
        let effBoxH = boxH;
        const parseDim = (val, ref) => {
            if (!val || typeof val !== 'string') return null;
            const s = val.trim().toLowerCase();
            if (s.endsWith('%')) {
                const pct = parseFloat(s);
                return Number.isFinite(pct) && pct > 0 ? (ref * pct / 100) : null;
            }
            if (s.endsWith('px')) {
                const px = parseFloat(s);
                return Number.isFinite(px) && px > 0 ? px : null;
            }
            return null;
        };
        const styleW = parseDim(style.width, boxW);
        const styleH = parseDim(style.height, boxH);
        const isCroppedOversize = Boolean((styleW && styleW > boxW + 2) || (styleH && styleH > boxH + 2));

        if (isCroppedOversize) {
            if (styleW) effBoxW = styleW;
            if (styleH) effBoxH = styleH;
        } else if (fit === 'cover') {
            const coverScale = Math.max(boxW / natW, boxH / natH);
            if (coverScale > 0) return dpi / coverScale;
        } else if (fit === 'contain') {
            const containScale = Math.min(boxW / natW, boxH / natH);
            if (containScale > 0) return dpi / containScale;
        } else if (fit === 'scale-down') {
            const scaleDown = Math.min(1, boxW / natW, boxH / natH);
            if (scaleDown > 0) return dpi / scaleDown;
        } else if (fit === 'none') {
            return dpi;
        }

        const physW = effBoxW / dpi;
        const physH = effBoxH / dpi;
        if (physW <= 0 || physH <= 0) return null;
        return Math.min(natW / physW, natH / physH);
    },

    _getMeasureStage: function() {
        let stage = document.getElementById('op-preflight-measure-stage');
        if (stage && stage.isConnected) return stage;
        if (!document.body) return null;
        stage = document.createElement('div');
        stage.id = 'op-preflight-measure-stage';
        stage.setAttribute('aria-hidden', 'true');
        stage.style.cssText = 'position:fixed; left:-19999px; top:0; width:0; height:0; overflow:hidden; visibility:hidden; pointer-events:none;';
        document.body.appendChild(stage);
        return stage;
    },

    checkLiveTextOverflow: function(domEl, elType) {
        if (!domEl) return false;
        if (elType === 'text') {
            const contentDiv = domEl.querySelector('.element-content [contenteditable="true"]') || domEl.querySelector('.element-content');
            if (!contentDiv) return false;
            return (contentDiv.scrollHeight > contentDiv.clientHeight + 2) || (contentDiv.scrollWidth > contentDiv.clientWidth + 2);
        }
        if (elType === 'shape') {
            const shapeText = domEl.querySelector('.shape-text');
            if (!shapeText || !(shapeText.textContent || '').trim()) return false;
            return (shapeText.scrollHeight > shapeText.clientHeight + 2) || (shapeText.scrollWidth > shapeText.clientWidth + 2);
        }
        if (elType === 'table') {
            const content = domEl.querySelector('.element-content');
            if (content) {
                if (content.scrollHeight > content.clientHeight + 2 || content.scrollWidth > content.clientWidth + 2) {
                    return true;
                }
                const cells = content.querySelectorAll('td, th');
                for (let c = 0; c < cells.length; c++) {
                    if (cells[c].scrollHeight > cells[c].clientHeight + 2) {
                        return true;
                    }
                }
            }
        }
        return false;
    },

    checkSerializedTextOverflow: function(el, elType) {
        if (!el || !el.innerHTML) return false;
        const w = parseFloat(el.width) || 0;
        const h = parseFloat(el.height) || 0;
        if (w <= 0 || h <= 0) return false;

        const stage = this._getMeasureStage();
        if (!stage) return false;

        const host = document.createElement('div');
        host.className = 'pub-element';
        host.style.cssText = `position:absolute; left:0; top:0; width:${w}px; height:${h}px; box-sizing:border-box; overflow:hidden;`;

        const content = document.createElement('div');
        content.className = 'element-content';
        content.style.cssText = el.contentCssText || 'width:100%; height:100%; box-sizing:border-box;';
        if (!content.style.width) content.style.width = '100%';
        if (!content.style.height) content.style.height = '100%';
        content.innerHTML = el.innerHTML;
        host.appendChild(content);
        stage.appendChild(host);

        let isOverflow = false;
        try {
            isOverflow = this.checkLiveTextOverflow(host, elType);
        } finally {
            host.remove();
        }
        return isOverflow;
    },

    probeImageAsync: function(src, scanSeq) {
        if (!src || this.isSvgSource(src)) return null;
        const cached = this._imageProbeCache.get(src);
        if (cached) return cached;

        const entry = { status: 'pending', w: 0, h: 0 };
        this._imageProbeCache.set(src, entry);

        const img = new Image();
        img.onload = () => {
            entry.status = (img.naturalWidth > 0 && img.naturalHeight > 0) ? 'ok' : 'error';
            entry.w = img.naturalWidth || 0;
            entry.h = img.naturalHeight || 0;
            const sidebar = document.getElementById('op-design-checker-sidebar');
            if (sidebar && sidebar.classList.contains('visible') && this._scanSeq === scanSeq) {
                this.scanDocument(true);
            }
        };
        img.onerror = () => {
            entry.status = 'error';
            entry.w = 0;
            entry.h = 0;
            const sidebar = document.getElementById('op-design-checker-sidebar');
            if (sidebar && sidebar.classList.contains('visible') && this._scanSeq === scanSeq) {
                this.scanDocument(true);
            }
        };
        img.src = src;
        return entry;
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
            window.highlightIssueElement(issue.uid, issue.pageIndex, { closeDialog: false });
        } else if (typeof state !== 'undefined' && state.currentPageIndex !== issue.pageIndex && typeof window.switchPage === 'function') {
            window.switchPage(issue.pageIndex);
        }
    },

    scanDocument: function(fromAsyncProbe) {
        const seq = fromAsyncProbe ? this._scanSeq : ++this._scanSeq;

        if (!fromAsyncProbe && typeof serializeCurrentPage === 'function' && typeof state !== 'undefined' && state.pages) {
            state.pages[state.currentPageIndex] = serializeCurrentPage();
        }

        const results = [];
        let issueIdCounter = 0;
        let pendingImageCount = 0;

        if (typeof state === 'undefined' || !Array.isArray(state.pages)) {
            this.issues = [];
            this.renderSidebar(0);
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

        const pushIssue = (spec) => {
            const key = this.makeIssueKey(spec.code, spec.pageIndex, spec.uid);
            if (this.ignoredKeys.has(key)) return;
            results.push(Object.assign({ id: issueIdCounter++, key: key }, spec));
        };

        for (let i = 0; i < state.pages.length; i++) {
            const p = state.pages[i];
            if (!p || !Array.isArray(p.elements)) continue;
            const pWidth = parseFloat(p.width) || 794;
            const pHeight = parseFloat(p.height) || 1123;
            const pageDpi = parseFloat(p.dpi) || (state && parseFloat(state.dpi)) || 96;

            const isLivePage = Boolean(
                paper && (
                    i === state.currentPageIndex ||
                    (paper.dataset && (
                        parseInt(paper.dataset.spreadLeftIndex, 10) === i ||
                        parseInt(paper.dataset.spreadRightIndex, 10) === i
                    ))
                )
            );

            p.elements.forEach((el, elIdx) => {
                if (this.isIgnoredStructuralElement(el)) return;
                const uid = this.getElementUid(el, i, elIdx);
                const elType = (el.type || '').toLowerCase();
                const attrs = el.filterAttributes || {};
                const liveEl = isLivePage ? (liveMap.get(uid) || liveMap.get(el.id) || null) : null;

                // 1. Text Overflow (Text Boxes, Parametric AutoShape .shape-text, Tables)
                const isNonTerminalLinked = Boolean(attrs['data-next-box']);
                if ((elType === 'text' && !isNonTerminalLinked) || elType === 'shape' || elType === 'table') {
                    const hasOverflow = liveEl
                        ? this.checkLiveTextOverflow(liveEl, elType)
                        : this.checkSerializedTextOverflow(el, elType);
                    if (hasOverflow) {
                        const tr = (s) => (typeof window.t === 'function' ? window.t(s) : s);
                        const overflowDesc = elType === 'table'
                            ? tr('A table cell has text that overflows its visible bounds.')
                            : (elType === 'shape'
                                ? tr('Text inside this shape overflows its inner text area.')
                                : tr('A text box has content that is cut off and not fully visible.'));
                        pushIssue({
                            code: 'text-overflow',
                            pageIndex: i,
                            uid: uid,
                            severity: 'warning',
                            type: tr('Text Overflow'),
                            icon: 'fa-text-height',
                            desc: overflowDesc
                        });
                    }
                }

                // 2. Low-Res & Broken Raster Images (skip SVGs and emojis)
                const hasImg = Boolean((elType === 'image' || el.isImage || el.imgSrc) && elType !== 'emoji' && elType !== 'beta-wordart');
                if (hasImg) {
                    const liveImg = liveEl ? liveEl.querySelector('img') : null;
                    const src = (liveImg && liveImg.getAttribute('src')) || (liveImg && liveImg.src) || el.imgSrc || '';
                    if (src && !this.isSvgSource(src)) {
                        const boxW = parseFloat(el.width) || (liveEl ? liveEl.offsetWidth : 0) || 0;
                        const boxH = parseFloat(el.height) || (liveEl ? liveEl.offsetHeight : 0) || 0;
                        let natW = 0;
                        let natH = 0;
                        let isBroken = false;
                        let isPending = false;

                        if (liveImg) {
                            if (liveImg.complete) {
                                if (liveImg.naturalWidth === 0 || liveImg.naturalHeight === 0) {
                                    isBroken = true;
                                } else {
                                    natW = liveImg.naturalWidth;
                                    natH = liveImg.naturalHeight;
                                    this._imageProbeCache.set(src, { status: 'ok', w: natW, h: natH });
                                }
                            } else {
                                isPending = true;
                                this.probeImageAsync(src, seq);
                            }
                        } else {
                            const probe = this.probeImageAsync(src, seq);
                            if (probe) {
                                if (probe.status === 'ok') {
                                    natW = probe.w;
                                    natH = probe.h;
                                } else if (probe.status === 'error') {
                                    isBroken = true;
                                } else {
                                    isPending = true;
                                }
                            }
                        }

                        if (isPending) {
                            pendingImageCount++;
                        } else if (isBroken) {
                            const tr = (s) => (typeof window.t === 'function' ? window.t(s) : s);
                            pushIssue({
                                code: 'broken-image',
                                pageIndex: i,
                                uid: uid,
                                severity: 'error',
                                type: tr('Broken Image'),
                                icon: 'fa-unlink',
                                desc: tr('An image failed to load and may appear blank when printed or exported.')
                            });
                        } else if (natW > 0 && natH > 0 && boxW > 0 && boxH > 0) {
                            const tr = (s) => (typeof window.t === 'function' ? window.t(s) : s);
                            const objFit = (liveImg && (liveImg.style.objectFit || window.getComputedStyle(liveImg).objectFit)) || el.objectFit || (el.imgStyle && el.imgStyle.objectFit) || 'fill';
                            const effDpi = this.computeEffectiveDpi(natW, natH, boxW, boxH, pageDpi, el.imgStyle, objFit);
                            if (effDpi !== null && Number.isFinite(effDpi)) {
                                const roundedDpi = Math.max(1, Math.round(effDpi));
                                if (roundedDpi < 100) {
                                    pushIssue({
                                        code: 'very-low-res-image',
                                        pageIndex: i,
                                        uid: uid,
                                        severity: 'error',
                                        type: tr('Very Low-Res Image'),
                                        icon: 'fa-image',
                                        desc: `Effective print resolution is ${roundedDpi} DPI (recommended 150+ DPI).`
                                    });
                                } else if (roundedDpi < 150) {
                                    pushIssue({
                                        code: 'low-res-image',
                                        pageIndex: i,
                                        uid: uid,
                                        severity: 'warning',
                                        type: tr('Low-Res Image'),
                                        icon: 'fa-image',
                                        desc: `Effective print resolution is ${roundedDpi} DPI (recommended 150+ DPI).`
                                    });
                                }
                            }
                        }
                    }
                }

                // 3. Off-Page (Scratch Area) vs Partially Clipped at Page Edge (Document Coords + Rotation)
                const left = parseFloat(el.left) || 0;
                const top = parseFloat(el.top) || 0;
                const width = parseFloat(el.width) || 0;
                const height = parseFloat(el.height) || 0;
                if (width > 0 && height > 0) {
                    const rotDeg = this.getRotationDegrees(el.transform);
                    const b = this.getRotatedBounds(left, top, width, height, rotDeg);
                    const completelyOutside = (b.maxX <= 0 || b.minX >= pWidth || b.maxY <= 0 || b.minY >= pHeight);
                    const tr = (s) => (typeof window.t === 'function' ? window.t(s) : s);
                    if (completelyOutside) {
                        pushIssue({
                            code: 'scratch-area-object',
                            pageIndex: i,
                            uid: uid,
                            severity: 'info',
                            type: tr('Scratch Area (Off-Page)'),
                            icon: 'fa-object-ungroup',
                            desc: tr('An object sits outside the page in the scratch area and will not print.')
                        });
                    } else if (b.minX < -4 || b.maxX > pWidth + 4 || b.minY < -4 || b.maxY > pHeight + 4) {
                        pushIssue({
                            code: 'edge-clipped-object',
                            pageIndex: i,
                            uid: uid,
                            severity: 'warning',
                            type: tr('Partially Clipped at Page Edge'),
                            icon: 'fa-crop-alt',
                            desc: tr('An object extends past the page edge by more than 4px and may be clipped when exported.')
                        });
                    }
                }
            });
        }

        // Sort: errors first, then warnings, then info, then page order
        const sevRank = { error: 0, warning: 1, info: 2 };
        results.sort((a, b) => (sevRank[a.severity] - sevRank[b.severity]) || (a.pageIndex - b.pageIndex));

        this.issues = results;
        this.renderSidebar(pendingImageCount);
    },

    renderSidebar: function(pendingImageCount) {
        const container = document.getElementById('design-checker-sidebar-results');
        if (!container) return;

        const ignoredCount = this.ignoredKeys.size;
        const pageCount = (typeof state !== 'undefined' && Array.isArray(state.pages)) ? state.pages.length : 1;

        const toolbarHtml = `
            <div class="op-inspector-toolbar">
                <button type="button" class="op-inspector-rescan-btn" onclick="window.DesignChecker.scanDocument()">
                    <i class="fas fa-sync-alt"></i> Re-scan
                </button>
                ${ignoredCount > 0 ? `<button type="button" class="op-inspector-reset-btn" onclick="window.DesignChecker.resetIgnored()">Reset Ignored (${ignoredCount})</button>` : ''}
            </div>
        `;

        const pendingBanner = pendingImageCount > 0
            ? `<div class="op-inspector-pending"><i class="fas fa-spinner fa-spin"></i> Measuring image resolution across pages...</div>`
            : '';

        if (this.issues.length === 0) {
            container.innerHTML = toolbarHtml + pendingBanner + `
                <div class="op-inspector-empty">
                    <i class="fas fa-check-circle op-inspector-empty-icon"></i>
                    <h3>No Design Issues Found</h3>
                    <p>Scanned ${pageCount} ${pageCount === 1 ? 'page' : 'pages'} with no preflight warnings.</p>
                </div>
            `;
            return;
        }

        const errCount = this.issues.filter(x => x.severity === 'error').length;
        const warnCount = this.issues.filter(x => x.severity === 'warning').length;
        const infoCount = this.issues.filter(x => x.severity === 'info').length;

        const pillsHtml = `
            <div class="op-inspector-counts">
                ${errCount > 0 ? `<span class="op-count-pill op-sev-error"><i class="fas fa-times-circle"></i> ${errCount} ${errCount === 1 ? 'Error' : 'Errors'}</span>` : ''}
                ${warnCount > 0 ? `<span class="op-count-pill op-sev-warning"><i class="fas fa-exclamation-triangle"></i> ${warnCount} ${warnCount === 1 ? 'Warning' : 'Warnings'}</span>` : ''}
                ${infoCount > 0 ? `<span class="op-count-pill op-sev-info"><i class="fas fa-info-circle"></i> ${infoCount} Info</span>` : ''}
            </div>
        `;

        let cardsHtml = '';
        this.issues.forEach(issue => {
            const sevClass = issue.severity === 'error'
                ? 'op-sev-error'
                : (issue.severity === 'info' ? 'op-sev-info' : 'op-sev-warning');
            cardsHtml += `
                <div class="op-issue-card ${sevClass}">
                    <div class="op-issue-card-header">
                        <span class="op-issue-card-title"><i class="fas ${issue.icon}"></i> ${issue.type}</span>
                        <span class="op-issue-page-pill">Page ${issue.pageIndex + 1}</span>
                    </div>
                    <div class="op-issue-card-desc">${issue.desc}</div>
                    <div class="op-issue-card-actions">
                        <button type="button" class="op-issue-btn op-issue-btn-primary" onclick="window.DesignChecker.locateIssue(${issue.id})" title="Locate Element">
                            <i class="fas fa-crosshairs"></i> Locate
                        </button>
                        <button type="button" class="op-issue-btn op-issue-btn-ghost" onclick="window.DesignChecker.ignoreIssue(${issue.id})" title="Ignore this issue">
                            <i class="fas fa-eye-slash"></i> Ignore
                        </button>
                    </div>
                </div>
            `;
        });

        container.innerHTML = toolbarHtml + pendingBanner + pillsHtml + cardsHtml;
    }
};

window.runDesignChecker = function() {
    if (window.DesignChecker && typeof window.DesignChecker.openSidebar === 'function') {
        window.DesignChecker.openSidebar();
    }
};
