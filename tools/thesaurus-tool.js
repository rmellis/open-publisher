(function installThesaurusTool() {
    'use strict';

    let savedRange = null;
    let savedEditable = null;
    let searchSeq = 0;

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function fetchJson(url) {
        return fetch(url).then(res => {
            if (!res.ok) throw new Error('HTTP ' + res.status);
            return res.json();
        });
    }

    function getEditableHost(node) {
        if (!node) return null;
        const el = node.nodeType === 3 ? node.parentElement : node;
        if (!el || !el.closest) return null;
        const paper = document.getElementById('paper');
        if (!paper || !paper.contains(el)) return null;
        return el.closest('[contenteditable="true"], .editable-text, .op-table-cell, .wa-text-container, .shape-text');
    }

    function captureActiveEditorRange() {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0 && !sel.isCollapsed) {
            const r = sel.getRangeAt(0);
            const host = getEditableHost(r.commonAncestorContainer);
            if (host) {
                savedRange = r.cloneRange();
                savedEditable = host;
                return savedRange;
            }
        }
        if (window.TextSelectionKeeper && typeof window.TextSelectionKeeper.getSavedRange === 'function') {
            const keeperRange = window.TextSelectionKeeper.getSavedRange();
            if (keeperRange && !keeperRange.collapsed) {
                const host = getEditableHost(keeperRange.commonAncestorContainer);
                if (host) {
                    savedRange = keeperRange.cloneRange();
                    savedEditable = host;
                    return savedRange;
                }
            }
        }
        return null;
    }

    function getRestorableRange() {
        const live = captureActiveEditorRange();
        if (live) return { range: live, editable: savedEditable };
        if (savedRange && savedEditable && savedEditable.isConnected &&
            savedRange.startContainer && savedRange.startContainer.isConnected &&
            savedRange.endContainer && savedRange.endContainer.isConnected) {
            return { range: savedRange, editable: savedEditable };
        }
        return null;
    }

    document.addEventListener('selectionchange', () => {
        captureActiveEditorRange();
    });

    function buildChipSection(titleText, words, chipClass, onChipClick, onChipLookup) {
        if (!Array.isArray(words) || words.length === 0) return null;
        const section = document.createElement('div');
        section.className = 'op-thesaurus-section';

        const heading = document.createElement('div');
        heading.className = 'op-thesaurus-section-title';
        heading.textContent = titleText;
        section.appendChild(heading);

        const wrap = document.createElement('div');
        wrap.className = 'op-thesaurus-chip-grid';

        words.forEach(w => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'op-thesaurus-chip' + (chipClass ? (' ' + chipClass) : '');
            btn.textContent = w;
            btn.title = 'Click to replace selected text (Shift+Click to look up)';
            btn.addEventListener('mousedown', (e) => {
                e.preventDefault();
            });
            btn.addEventListener('click', (e) => {
                if (e.shiftKey) {
                    onChipLookup(w);
                } else {
                    onChipClick(w);
                }
            });
            wrap.appendChild(btn);
        });

        section.appendChild(wrap);
        return section;
    }

    window.ThesaurusTool = {
        toggleSidebar: function() {
            const sidebar = document.getElementById('op-thesaurus-sidebar');
            if (!sidebar) return;

            if (sidebar.classList.contains('visible')) {
                sidebar.classList.remove('visible');
                return;
            }

            const captured = captureActiveEditorRange();
            const selectedWord = captured ? captured.toString().trim() : (window.getSelection() ? window.getSelection().toString().trim() : '');

            if (typeof window.retractOtherSidebars === 'function') {
                window.retractOtherSidebars('op-thesaurus-sidebar');
            } else {
                document.getElementById('op-table-sidebar')?.classList.remove('visible');
                document.getElementById('op-image-sidebar')?.classList.remove('visible');
                document.getElementById('op-wordart-sidebar')?.classList.remove('visible');
                document.getElementById('op-a11y-sidebar')?.classList.remove('visible');
                document.getElementById('op-design-checker-sidebar')?.classList.remove('visible');
                document.getElementById('op-writing-analyzer-sidebar')?.classList.remove('visible');
                document.getElementById('op-graphics-sidebar')?.classList.remove('visible');
                document.getElementById('op-dimensions-sidebar')?.classList.remove('visible');
            }
            sidebar.classList.add('visible');

            const input = document.getElementById('thesaurus-search-input');
            if (selectedWord && !/\s/.test(selectedWord) && input) {
                input.value = selectedWord;
                this.search();
            } else if (input) {
                input.focus();
            }
        },

        lookupWord: function(word) {
            const input = document.getElementById('thesaurus-search-input');
            if (input && word) {
                input.value = String(word).trim();
                this.search();
            }
        },

        search: function() {
            const input = document.getElementById('thesaurus-search-input');
            const resultsContainer = document.getElementById('thesaurus-results');
            if (!input || !resultsContainer) return;

            const word = input.value.trim();
            if (!word) return;

            const currentSeq = ++searchSeq;
            const safeWord = escapeHtml(word);
            const encoded = encodeURIComponent(word);
            const lowerQuery = word.toLowerCase();

            resultsContainer.innerHTML = '<div class="op-thesaurus-status"><i class="fas fa-circle-notch fa-spin"></i> Searching...</div>';

            const reqs = [
                fetchJson(`https://api.datamuse.com/words?rel_syn=${encoded}&max=25`),
                fetchJson(`https://api.datamuse.com/words?ml=${encoded}&md=p&max=30`),
                fetchJson(`https://api.datamuse.com/words?rel_ant=${encoded}&max=12`),
                fetchJson(`https://api.dictionaryapi.dev/api/v2/entries/en/${encoded}`)
            ];

            Promise.allSettled(reqs).then((settled) => {
                if (currentSeq !== searchSeq) return;

                const synData = (settled[0].status === 'fulfilled' && Array.isArray(settled[0].value)) ? settled[0].value : [];
                const mlData = (settled[1].status === 'fulfilled' && Array.isArray(settled[1].value)) ? settled[1].value : [];
                const antData = (settled[2].status === 'fulfilled' && Array.isArray(settled[2].value)) ? settled[2].value : [];
                const dictData = (settled[3].status === 'fulfilled' && Array.isArray(settled[3].value)) ? settled[3].value : [];

                const allFailed = settled.every(r => r.status === 'rejected');
                if (allFailed) {
                    resultsContainer.innerHTML = '<div class="op-thesaurus-error">Failed to load thesaurus data.</div>';
                    return;
                }

                // Extract primary definition + curated synonyms & antonyms from Free Dictionary API
                let primaryPos = '';
                let primaryDef = '';
                const dictSyns = [];
                const dictAnts = [];

                dictData.forEach(entry => {
                    if (!entry || !Array.isArray(entry.meanings)) return;
                    entry.meanings.forEach(meaning => {
                        if (!meaning) return;
                        if (!primaryDef && Array.isArray(meaning.definitions) && meaning.definitions.length > 0 && meaning.definitions[0].definition) {
                            primaryPos = String(meaning.partOfSpeech || '').trim();
                            primaryDef = String(meaning.definitions[0].definition || '').trim();
                        }
                        if (Array.isArray(meaning.synonyms)) {
                            meaning.synonyms.forEach(s => { if (s) dictSyns.push(String(s).trim()); });
                        }
                        if (Array.isArray(meaning.antonyms)) {
                            meaning.antonyms.forEach(a => { if (a) dictAnts.push(String(a).trim()); });
                        }
                        if (Array.isArray(meaning.definitions)) {
                            meaning.definitions.forEach(d => {
                                if (d && Array.isArray(d.synonyms)) d.synonyms.forEach(s => { if (s) dictSyns.push(String(s).trim()); });
                                if (d && Array.isArray(d.antonyms)) d.antonyms.forEach(a => { if (a) dictAnts.push(String(a).trim()); });
                            });
                        }
                    });
                });

                const seen = new Set([lowerQuery]);
                const addUnique = (arr, rawWord, limit) => {
                    if (!rawWord || arr.length >= limit) return;
                    const clean = String(rawWord).trim();
                    const low = clean.toLowerCase();
                    if (!clean || seen.has(low)) return;
                    seen.add(low);
                    arr.push(clean);
                };

                const synonyms = [];
                synData.forEach(item => { if (item && item.word) addUnique(synonyms, item.word, 20); });
                dictSyns.forEach(s => addUnique(synonyms, s, 20));

                const similarWords = [];
                mlData.forEach(item => { if (item && item.word) addUnique(similarWords, item.word, 22); });

                const antSeen = new Set([lowerQuery]);
                const antonyms = [];
                const addUniqueAnt = (rawWord) => {
                    if (!rawWord || antonyms.length >= 12) return;
                    const clean = String(rawWord).trim();
                    const low = clean.toLowerCase();
                    if (!clean || antSeen.has(low)) return;
                    antSeen.add(low);
                    antonyms.push(clean);
                };
                dictAnts.forEach(addUniqueAnt);
                antData.forEach(item => { if (item && item.word) addUniqueAnt(item.word); });

                if (!primaryDef && synonyms.length === 0 && similarWords.length === 0 && antonyms.length === 0) {
                    resultsContainer.innerHTML = `<div class="op-thesaurus-status">No synonyms found for "${safeWord}".</div>`;
                    return;
                }

                resultsContainer.innerHTML = '';

                if (primaryDef) {
                    const defBox = document.createElement('div');
                    defBox.className = 'op-thesaurus-def-box';
                    const head = document.createElement('div');
                    head.className = 'op-thesaurus-def-head';
                    const wordStrong = document.createElement('strong');
                    wordStrong.textContent = word;
                    head.appendChild(wordStrong);
                    if (primaryPos) {
                        const posBadge = document.createElement('span');
                        posBadge.className = 'op-thesaurus-pos-badge';
                        posBadge.textContent = primaryPos;
                        head.appendChild(posBadge);
                    }
                    const defP = document.createElement('div');
                    defP.className = 'op-thesaurus-def-text';
                    defP.textContent = primaryDef;
                    defBox.appendChild(head);
                    defBox.appendChild(defP);
                    resultsContainer.appendChild(defBox);
                } else {
                    const header = document.createElement('div');
                    header.className = 'op-thesaurus-header-note';
                    header.innerHTML = `Results for <strong>${safeWord}</strong>:`;
                    resultsContainer.appendChild(header);
                }

                const onReplace = (w) => this.replaceWord(w);
                const onLookup = (w) => this.lookupWord(w);

                const tr = (s) => (typeof window.t === 'function' ? window.t(s) : s);
                const synSec = buildChipSection(tr('Synonyms'), synonyms, '', onReplace, onLookup);
                if (synSec) resultsContainer.appendChild(synSec);

                const simSec = buildChipSection(tr('Similar Words'), similarWords, 'op-thesaurus-chip-similar', onReplace, onLookup);
                if (simSec) resultsContainer.appendChild(simSec);

                const antSec = buildChipSection(tr('Antonyms'), antonyms, 'op-thesaurus-chip-antonym', onReplace, onLookup);
                if (antSec) resultsContainer.appendChild(antSec);

                const hint = document.createElement('div');
                hint.className = 'op-thesaurus-tip';
                hint.textContent = 'Click a word to replace selection, or Shift+Click to look it up.';
                resultsContainer.appendChild(hint);
            });
        },

        replaceWord: function(newWord) {
            if (!newWord) return;
            let replacement = String(newWord);
            const target = getRestorableRange();

            if (target && target.range && target.editable) {
                const { range, editable } = target;
                const originalText = range.toString();
                if (originalText.length > 0) {
                    if (originalText === originalText.toUpperCase() && originalText !== originalText.toLowerCase()) {
                        replacement = replacement.toUpperCase();
                    } else {
                        const firstChar = originalText.charAt(0);
                        if (firstChar === firstChar.toUpperCase() && firstChar !== firstChar.toLowerCase()) {
                            replacement = replacement.charAt(0).toUpperCase() + replacement.slice(1);
                        }
                    }
                }

                try {
                    editable.focus({ preventScroll: true });
                } catch (_) {
                    try { editable.focus(); } catch (__) {}
                }

                const sel = window.getSelection();
                if (sel) {
                    sel.removeAllRanges();
                    sel.addRange(range);
                }

                let inserted = false;
                try {
                    inserted = document.execCommand('insertText', false, replacement);
                } catch (_) {
                    inserted = false;
                }

                if (!inserted) {
                    range.deleteContents();
                    const textNode = document.createTextNode(replacement);
                    range.insertNode(textNode);
                    const nextRange = document.createRange();
                    nextRange.setStart(textNode, 0);
                    nextRange.setEnd(textNode, textNode.length);
                    if (sel) {
                        sel.removeAllRanges();
                        sel.addRange(nextRange);
                    }
                    savedRange = nextRange.cloneRange();
                } else if (sel && sel.rangeCount > 0) {
                    const caret = sel.getRangeAt(0);
                    if (caret.startContainer && caret.startContainer.nodeType === 3 && caret.startOffset >= replacement.length) {
                        const reSel = document.createRange();
                        reSel.setStart(caret.startContainer, caret.startOffset - replacement.length);
                        reSel.setEnd(caret.startContainer, caret.startOffset);
                        sel.removeAllRanges();
                        sel.addRange(reSel);
                        savedRange = reSel.cloneRange();
                    } else {
                        savedRange = null;
                    }
                }

                editable.dispatchEvent(new Event('input', { bubbles: true }));
                if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
                if (typeof window.pushHistory === 'function') window.pushHistory();
                return;
            }

            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                navigator.clipboard.writeText(replacement).then(() => {
                    if (typeof DialogSystem !== 'undefined') {
                        DialogSystem.alert('Copied', `"${escapeHtml(replacement)}" copied to clipboard! (Highlight a word in your text to auto-replace it)`);
                    }
                }).catch(() => {});
            }
        }
    };
})();
