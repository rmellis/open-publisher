(function initDocumentInspector() {
    function isEmptyTextBoxElement(el) {
        if (!el || el.isBorder || el.isImage || el.isImageFallback || el.imgSrc) return false;
        const attrs = el.filterAttributes || {};
        if (attrs['data-next-box'] || attrs['data-prev-box'] || attrs['data-toc-box'] || attrs['data-footnote-box'] || attrs['data-endnote-box']) {
            return false;
        }
        const elType = String(el.type || 'box').toLowerCase();
        if (elType !== 'text' && elType !== 'box') return false;
        const html = String(el.innerHTML || '');
        if (/(<img|<svg|<canvas|<table)\b/i.test(html)) return false;
        const textContent = html
            .replace(/<[^>]*>?/gm, '')
            .replace(/&nbsp;/gi, ' ')
            .replace(/&#160;/g, ' ')
            .trim();
        return textContent === '';
    }

    function isOffCanvasElement(el, pageObj) {
        if (!el || el.isBorder) return false;
        const attrs = el.filterAttributes || {};
        if (attrs['data-is-border'] === 'true' || attrs['data-is-theme'] === 'true' || attrs['data-spread-chrome'] === 'true') {
            return false;
        }
        const left = parseFloat(el.left) || 0;
        const top = parseFloat(el.top) || 0;
        const width = parseFloat(el.width) || 0;
        const height = parseFloat(el.height) || 0;
        const pWidth = parseFloat(pageObj && pageObj.width) || 794;
        const pHeight = parseFloat(pageObj && pageObj.height) || 1123;
        if (width <= 0 || height <= 0) return false;

        let minX = left;
        let maxX = left + width;
        let minY = top;
        let maxY = top + height;
        if (el.transform && typeof el.transform === 'string') {
            const m = el.transform.match(/rotate\(\s*([-+]?[\d.]+)\s*deg\s*\)/i);
            if (m) {
                const rad = (parseFloat(m[1]) || 0) * (Math.PI / 180);
                const cos = Math.abs(Math.cos(rad));
                const sin = Math.abs(Math.sin(rad));
                const cx = left + width / 2;
                const cy = top + height / 2;
                const rx = (width / 2) * cos + (height / 2) * sin;
                const ry = (width / 2) * sin + (height / 2) * cos;
                minX = cx - rx;
                maxX = cx + rx;
                minY = cy - ry;
                maxY = cy + ry;
            }
        }
        return (maxX <= 0 || minX >= pWidth || maxY <= 0 || minY >= pHeight);
    }

    function refreshCurrentPageView() {
        if (typeof state === 'undefined' || !Array.isArray(state.pages)) return;
        const idx = state.currentPageIndex;
        if (state.pages[idx]) {
            if (typeof window.renderPage === 'function') {
                window.renderPage(state.pages[idx]);
            } else if (typeof renderPage === 'function') {
                renderPage(state.pages[idx]);
            }
        }
        if (typeof window.updateSidebar === 'function') window.updateSidebar();
        else if (typeof updateSidebar === 'function') updateSidebar();
        if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
        else if (typeof updateThumbnails === 'function') updateThumbnails();
        if (typeof window.renderSelectionOverlays === 'function') window.renderSelectionOverlays();
    }

    window.runDocumentInspector = function() {
        const resultsContainer = document.getElementById('inspector-results');
        if (!resultsContainer) return;

        // 1. Check Document Properties
        const props = (typeof state !== 'undefined' && state.documentProperties) ? state.documentProperties : {};
        const hasProps = Boolean(props.author || props.company || props.subject || props.keywords);

        // 2. Serialize active page and scan all state.pages
        if (typeof serializeCurrentPage === 'function' && typeof state !== 'undefined' && state.pages) {
            state.pages[state.currentPageIndex] = serializeCurrentPage();
        }

        let offCanvasCount = 0;
        let emptyTextCount = 0;

        if (typeof state !== 'undefined' && Array.isArray(state.pages)) {
            for (const p of state.pages) {
                if (!p || !Array.isArray(p.elements)) continue;
                for (const el of p.elements) {
                    if (isEmptyTextBoxElement(el)) emptyTextCount++;
                    if (isOffCanvasElement(el, p)) offCanvasCount++;
                }
            }
        }

        const buildResultItem = (title, count, icon, onRemove) => {
            const statusHtml = count > 0
                ? '<span class="op-doc-inspector-status op-status-found">Found</span>'
                : '<span class="op-doc-inspector-status op-status-clean">Clean</span>';

            const removeBtn = count > 0
                ? `<button type="button" class="op-doc-inspector-remove-btn" onclick="${onRemove}">Remove All</button>`
                : '';

            const subCount = (count > 0 && title !== 'Document Properties')
                ? `<span class="op-doc-inspector-sub">${count} ${count === 1 ? 'item found' : 'items found'}</span>`
                : '';

            return `
                <div class="op-doc-inspector-row">
                    <div class="op-doc-inspector-meta">
                        <i class="${icon} op-doc-inspector-icon"></i>
                        <div class="op-doc-inspector-labels">
                            <span class="op-doc-inspector-title">${title}</span>
                            ${subCount}
                        </div>
                    </div>
                    <div class="op-doc-inspector-actions">
                        ${statusHtml}
                        ${removeBtn}
                    </div>
                </div>
            `;
        };

        resultsContainer.innerHTML =
            buildResultItem('Document Properties', hasProps ? 1 : 0, 'fas fa-list-alt', 'removeInspectorProperties()') +
            buildResultItem('Off-Canvas Elements', offCanvasCount, 'fas fa-border-none', 'removeInspectorOffCanvas()') +
            buildResultItem('Empty Text Boxes', emptyTextCount, 'fas fa-comment-slash', 'removeInspectorEmptyText()');
    };

    window.showDocumentInspectorModal = function() {
        const html = `
        <div class="op-doc-inspector-modal">
            <p class="op-doc-inspector-intro">The Document Inspector searches your document for hidden data, personal information, and properties. Click 'Inspect' to scan the document.</p>
            
            <div id="inspector-results" class="op-doc-inspector-list"></div>

            <div class="op-doc-inspector-footer">
                <button type="button" id="btn-run-inspector" class="op-inspector-primary-btn" onclick="runDocumentInspector()">
                    Inspect
                </button>
            </div>
        </div>
        `;

        if (typeof DialogSystem !== 'undefined') {
            DialogSystem.show('Document Inspector', html, null, true);
        }
    };

    window.removeInspectorProperties = function() {
        if (typeof state === 'undefined') return;
        if (typeof pushHistory === 'function') pushHistory();
        state.documentProperties = { author: '', company: '', subject: '', keywords: '' };
        if (typeof pushHistory === 'function') pushHistory();
        window.runDocumentInspector();
    };

    window.removeInspectorOffCanvas = function() {
        if (typeof state === 'undefined' || !Array.isArray(state.pages)) return;
        if (typeof serializeCurrentPage === 'function') {
            state.pages[state.currentPageIndex] = serializeCurrentPage();
        }
        if (typeof pushHistory === 'function') pushHistory();

        for (let i = 0; i < state.pages.length; i++) {
            const p = state.pages[i];
            if (!p || !Array.isArray(p.elements)) continue;
            p.elements = p.elements.filter(el => !isOffCanvasElement(el, p));
        }

        refreshCurrentPageView();
        if (typeof pushHistory === 'function') pushHistory();
        window.runDocumentInspector();
    };

    window.removeInspectorEmptyText = function() {
        if (typeof state === 'undefined' || !Array.isArray(state.pages)) return;
        if (typeof serializeCurrentPage === 'function') {
            state.pages[state.currentPageIndex] = serializeCurrentPage();
        }
        if (typeof pushHistory === 'function') pushHistory();

        for (let i = 0; i < state.pages.length; i++) {
            const p = state.pages[i];
            if (!p || !Array.isArray(p.elements)) continue;
            p.elements = p.elements.filter(el => !isEmptyTextBoxElement(el));
        }

        refreshCurrentPageView();
        if (typeof pushHistory === 'function') pushHistory();
        window.runDocumentInspector();
    };
})();
