// word-count.js
(function() {
    'use strict';

    let lastText = null;
    let lastEl = null;

    let WORD_TOKEN_RE;
    try {
        WORD_TOKEN_RE = new RegExp("[\\p{L}\\p{N}]+(?:['’\\-][\\p{L}\\p{N}]+)*", 'gu');
    } catch (_) {
        WORD_TOKEN_RE = /[A-Za-z0-9\u00C0-\u024F\u0600-\u06FF]+(?:['’-][A-Za-z0-9\u00C0-\u024F\u0600-\u06FF]+)*/g;
    }

    function countWordsUnicode(text) {
        if (!text || !text.trim()) return 0;
        const m = text.match(WORD_TOKEN_RE);
        return m ? m.length : 0;
    }

    function computeStats(text) {
        const str = String(text || '');
        const trimmed = str.trim();
        const words = countWordsUnicode(str);
        const charsNoSpaces = str.replace(/\s+/g, '').length;
        const charsWithSpaces = str.length;
        const paragraphs = trimmed === '' ? 0 : str.split(/\n+/).filter(p => p.trim().length > 0).length;
        const lines = trimmed === '' ? 0 : str.split('\n').filter(l => l.trim().length > 0).length;
        return { words, charsNoSpaces, charsWithSpaces, paragraphs, lines };
    }

    function extractDomElementText(el) {
        if (!el || !el.querySelector) return '';
        const elType = (el.getAttribute && el.getAttribute('data-type') || '').toLowerCase();
        if (elType === 'image' || elType === 'emoji' || elType === 'beta-wordart') return '';

        if (elType === 'table') {
            const cells = el.querySelectorAll('td, th');
            const parts = [];
            cells.forEach(c => {
                const t = (c.innerText || c.textContent || '').trim();
                if (t) parts.push(t);
            });
            return parts.join('\n');
        }

        if (elType === 'shape') {
            const shapeText = el.querySelector('.shape-text');
            return shapeText ? (shapeText.innerText || shapeText.textContent || '') : '';
        }

        const editables = el.querySelectorAll('.text-content, [contenteditable="true"]:not(.wa-text)');
        if (editables.length > 0) {
            const seen = new Set();
            const parts = [];
            editables.forEach(node => {
                if (seen.has(node)) return;
                let p = node.parentElement;
                while (p && p !== el) {
                    if (seen.has(p)) return;
                    p = p.parentElement;
                }
                seen.add(node);
                const t = (node.innerText || node.textContent || '');
                if (t.trim()) parts.push(t);
            });
            return parts.join('\n');
        }

        if (el.classList && el.classList.contains('el-text')) {
            return el.innerText || '';
        }
        return '';
    }

    function extractSerializedElementText(el) {
        if (!el || el.isBorder || el.isImage || el.imgSrc) return '';
        const elType = String(el.type || '').toLowerCase();
        if (elType === 'image' || elType === 'emoji' || elType === 'beta-wordart') return '';
        if (!el.innerHTML) return '';

        const temp = document.createElement('div');
        temp.innerHTML = el.innerHTML;

        if (elType === 'table') {
            const cells = temp.querySelectorAll('td, th');
            const parts = [];
            cells.forEach(c => {
                const t = (c.textContent || '').trim();
                if (t) parts.push(t);
            });
            return parts.join('\n');
        }

        if (elType === 'shape') {
            const shapeText = temp.querySelector('.shape-text');
            return shapeText ? (shapeText.textContent || '') : '';
        }

        temp.querySelectorAll('svg, style, script, noscript, .wa-text').forEach(n => n.remove());
        temp.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
        temp.querySelectorAll('p, div, li, h1, h2, h3, h4, h5, h6, tr').forEach(blk => {
            blk.appendChild(document.createTextNode('\n'));
        });
        return (temp.textContent || '').replace(/\n{3,}/g, '\n\n');
    }

    function getSelectedElementsExpanded() {
        if (typeof state === 'undefined') return [];
        const list = [];
        if (Array.isArray(state.multiSelected) && state.multiSelected.length > 0) {
            state.multiSelected.forEach(el => { if (el && el.isConnected) list.push(el); });
        } else if (state.selectedEl && state.selectedEl.isConnected) {
            list.push(state.selectedEl);
        }
        if (list.length === 1 && list[0].getAttribute && list[0].getAttribute('data-group-id')) {
            const gid = list[0].getAttribute('data-group-id');
            const paper = document.getElementById('paper');
            if (paper && gid) {
                paper.querySelectorAll(`.pub-element[data-group-id="${gid}"]`).forEach(member => {
                    if (!list.includes(member)) list.push(member);
                });
            }
        }
        return list;
    }

    function isTextBearingElement(el) {
        if (!el || !el.querySelector) return false;
        const elType = (el.getAttribute && el.getAttribute('data-type') || '').toLowerCase();
        if (elType === 'table') return true;
        if (elType === 'shape') return !!el.querySelector('.shape-text');
        return (el.querySelector('.text-content') !== null) ||
               (el.querySelector('[contenteditable="true"]:not(.wa-text)') !== null) ||
               (el.classList && el.classList.contains('el-text'));
    }

    function updateWordCount() {
        if (typeof state === 'undefined' || (typeof document !== 'undefined' && document.hidden)) return;

        const statusSpan = document.getElementById('word-count-status');
        if (!statusSpan) return;

        const selEls = getSelectedElementsExpanded();
        if (selEls.length === 0) {
            if (lastEl !== null) {
                statusSpan.style.display = 'none';
                lastEl = null;
                lastText = null;
            }
            return;
        }

        const hasTextTarget = selEls.some(isTextBearingElement);
        if (!hasTextTarget) {
            if (lastEl !== null) {
                statusSpan.style.display = 'none';
                lastEl = null;
                lastText = null;
            }
            return;
        }

        const text = selEls.map(extractDomElementText).filter(Boolean).join('\n');
        const sigEl = selEls.length === 1 ? selEls[0] : selEls.length;
        if (lastEl === sigEl && lastText === text) return;

        lastEl = sigEl;
        lastText = text;

        const words = countWordsUnicode(text);
        statusSpan.innerText = words === 1 ? '1 Word' : (words + ' Words');
        statusSpan.style.display = 'inline';
    }

    document.addEventListener('input', (e) => {
        if (e.target && e.target.isContentEditable) updateWordCount();
    }, true);
    setInterval(updateWordCount, 500);

    window.showWordCountModal = function() {
        if (typeof state !== 'undefined' && typeof serializeCurrentPage === 'function' && Array.isArray(state.pages)) {
            state.pages[state.currentPageIndex] = serializeCurrentPage();
        }

        const selEls = getSelectedElementsExpanded();
        const selText = selEls.map(extractDomElementText).filter(Boolean).join('\n');
        const hasSelection = selEls.some(isTextBearingElement);
        const selStats = hasSelection ? computeStats(selText) : null;

        const pages = (typeof state !== 'undefined' && Array.isArray(state.pages)) ? state.pages : [];
        const curIdx = (typeof state !== 'undefined' && typeof state.currentPageIndex === 'number') ? state.currentPageIndex : 0;

        const pageParts = [];
        if (pages[curIdx] && Array.isArray(pages[curIdx].elements)) {
            pages[curIdx].elements.forEach(el => {
                const t = extractSerializedElementText(el);
                if (t && t.trim()) pageParts.push(t);
            });
        }
        const pageStats = computeStats(pageParts.join('\n'));

        const docParts = [];
        pages.forEach(p => {
            if (!p || !Array.isArray(p.elements)) return;
            p.elements.forEach(el => {
                const t = extractSerializedElementText(el);
                if (t && t.trim()) docParts.push(t);
            });
        });
        const docStats = computeStats(docParts.join('\n'));

        const colHead = hasSelection
            ? `<th>Metric</th><th class="wc-val">Selection</th><th class="wc-val">Current Page</th><th class="wc-val">All Pages (${pages.length})</th>`
            : `<th>Metric</th><th class="wc-val">Current Page</th><th class="wc-val">All Pages (${pages.length})</th>`;

        const buildRow = (label, key) => {
            if (hasSelection) {
                return `<tr><td>${label}</td><td class="wc-val">${selStats[key]}</td><td class="wc-val">${pageStats[key]}</td><td class="wc-val">${docStats[key]}</td></tr>`;
            }
            return `<tr><td>${label}</td><td class="wc-val">${pageStats[key]}</td><td class="wc-val">${docStats[key]}</td></tr>`;
        };

        const html = `
            <div class="op-wc-modal-wrap">
                <table class="wc-table">
                    <thead><tr>${colHead}</tr></thead>
                    <tbody>
                        ${buildRow('Words', 'words')}
                        ${buildRow('Characters (no spaces)', 'charsNoSpaces')}
                        ${buildRow('Characters (with spaces)', 'charsWithSpaces')}
                        ${buildRow('Paragraphs', 'paragraphs')}
                        ${buildRow('Lines', 'lines')}
                    </tbody>
                </table>
            </div>
        `;
        if (typeof DialogSystem !== 'undefined') DialogSystem.show('Word Count', html, null, true, 'Close');
    };
})();
