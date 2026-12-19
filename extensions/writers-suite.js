(function installWritersSuite() {
    'use strict';

    const tr = (s) => (typeof window.t === 'function' ? window.t(s) : s);

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // Fallback ribbon injection only if static #ribbon-review buttons are absent
    const reviewRibbon = document.getElementById('ribbon-review');
    if (reviewRibbon && !document.getElementById('focus-mode-btn')) {
        const analysisGroup = document.createElement('div');
        analysisGroup.className = 'group';
        analysisGroup.innerHTML = `<div class="tool-btn" onclick="window.WritersSuite.openAnalyzer('readability')"><i class="fas fa-glasses"></i>Readability</div>
            <div class="tool-btn" onclick="window.WritersSuite.openAnalyzer('style')"><i class="fas fa-pen-fancy"></i>Style</div>
            <div class="tool-btn" onclick="window.WritersSuite.openAnalyzer('tone')"><i class="fas fa-theater-masks"></i>Tone</div>
            <div class="tool-btn" onclick="window.WritersSuite.openAnalyzer('keywords')"><i class="fas fa-key"></i>Keywords</div>
            <div class="tool-btn" onclick="window.WritersSuite.openAnalyzer('statistics')"><i class="fas fa-chart-bar"></i>Statistics</div>
            <div class="group-label">Analysis Suite</div>`;

        const focusGroup = document.createElement('div');
        focusGroup.className = 'group';
        focusGroup.innerHTML = `<div class="tool-btn" id="focus-mode-btn" onclick="window.WritersSuite.toggleFocusMode()"><i class="fas fa-expand"></i>Focus Mode</div>
            <div class="group-label">Environment</div>`;

        reviewRibbon.appendChild(analysisGroup);
        reviewRibbon.appendChild(focusGroup);
    }

    // Unicode-aware word tokenization with safe fallback
    let UNICODE_WORD_RE;
    let UNICODE_LETTER_RE;
    try {
        UNICODE_WORD_RE = new RegExp("[\\p{L}\\p{N}]+(?:['’\\-][\\p{L}\\p{N}]+)*", 'gu');
        UNICODE_LETTER_RE = new RegExp('\\p{L}', 'gu');
    } catch (_) {
        UNICODE_WORD_RE = /[A-Za-z0-9\u00C0-\u024F\u0600-\u06FF]+(?:['’-][A-Za-z0-9\u00C0-\u024F\u0600-\u06FF]+)*/g;
        UNICODE_LETTER_RE = /[A-Za-z\u00C0-\u024F\u0600-\u06FF]/g;
    }

    const ENGLISH_STOP_WORDS = new Set([
        'the', 'is', 'at', 'which', 'and', 'on', 'a', 'an', 'in', 'of', 'to', 'for', 'with',
        'it', 'as', 'be', 'are', 'that', 'this', 'from', 'by', 'or', 'you', 'your', 'we', 'our',
        'will', 'can', 'was', 'were', 'been', 'have', 'has', 'had', 'not', 'but', 'they', 'their',
        'them', 'its', 'all', 'about', 'into', 'more', 'also', 'than', 'then', 'when', 'what',
        'where', 'who', 'how', 'out', 'one', 'two', 'may', 'new', 'use', 'used', 'using'
    ]);

    const ARABIC_STOP_WORDS = new Set([
        'في', 'من', 'إلى', 'الى', 'على', 'عن', 'مع', 'هذا', 'هذه', 'هؤلاء', 'التي', 'الذي',
        'الذين', 'اللواتي', 'كان', 'كانت', 'يكون', 'تكون', 'أن', 'ان', 'إن', 'لا', 'ما', 'لم',
        'لن', 'قد', 'هل', 'هو', 'هي', 'هم', 'هن', 'نحن', 'أنت', 'انت', 'أنتم', 'أنا', 'انا',
        'كل', 'بعض', 'بعد', 'قبل', 'بين', 'عند', 'أو', 'او', 'ثم', 'لكن', 'حتى', 'إذا', 'اذا',
        'كما', 'أي', 'اي', 'ذلك', 'تلك', 'هناك', 'هنا', 'حيث', 'منذ', 'خلال', 'حول', 'دون',
        'غير', 'مثل', 'فوق', 'تحت', 'أمام', 'امام', 'وراء', 'ضد', 'نحو', 'عبر', 'لدى', 'إلا', 'الا'
    ]);

    const CONCISE_RULES = [
        { bad: 'in order to', good: 'to' },
        { bad: 'due to the fact that', good: 'because' },
        { bad: 'at this point in time', good: 'now' },
        { bad: 'a large number of', good: 'many' },
        { bad: 'make a decision', good: 'decide' },
        { bad: 'for the purpose of', good: 'for' },
        { bad: 'in the event that', good: 'if' },
        { bad: 'utilize', good: 'use' },
        { bad: 'absolutely essential', good: 'essential' },
        { bad: 'in close proximity to', good: 'near' },
        { bad: 'has the ability to', good: 'can' },
        { bad: 'on a daily basis', good: 'daily' },
        { bad: 'prior to', good: 'before' },
        { bad: 'subsequent to', good: 'after' }
    ];

    const TONE_MARKERS = {
        Urgent: ['now', 'hurry', 'alert', 'important', 'immediately', 'urgent', 'deadline', 'asap', 'quick', 'today', 'critical'],
        Enthusiastic: ['great', 'amazing', 'excited', 'fantastic', 'awesome', 'love', 'thrilled', 'wonderful', 'perfect', 'delighted'],
        Professional: ['sincerely', 'regarding', 'ensure', 'facilitate', 'furthermore', 'accordingly', 'therefore', 'analysis', 'recommend', 'strategy'],
        Casual: ['hey', 'cool', 'stuff', 'totally', 'yeah', 'okay', 'like', 'super', 'awesome', 'folks', 'chat']
    };

    const POS_WORDS = new Set([
        'good', 'great', 'awesome', 'excellent', 'happy', 'positive', 'success', 'benefit', 'love',
        'best', 'win', 'amazing', 'perfect', 'beautiful', 'glad', 'joy', 'smile', 'helpful', 'clear',
        'strong', 'reliable', 'easy', 'improve', 'improved', 'welcome', 'thank', 'thanks'
    ]);

    const NEG_WORDS = new Set([
        'bad', 'terrible', 'awful', 'negative', 'fail', 'failed', 'loss', 'sad', 'hate', 'worst',
        'problem', 'error', 'wrong', 'angry', 'upset', 'poor', 'issue', 'broken', 'difficult',
        'delay', 'delayed', 'warning', 'risk', 'danger', 'confused'
    ]);

    function tokenizeWords(text) {
        if (!text) return [];
        const matches = text.match(UNICODE_WORD_RE);
        return matches ? matches : [];
    }

    function splitSentences(text) {
        if (!text) return [];
        return text
            .split(/[.!?\u061F\u06D4\n]+/)
            .map(s => s.trim())
            .filter(s => tokenizeWords(s).length > 0);
    }

    function isPrimarilyNonLatin(text) {
        if (!text) return false;
        const allLetters = text.match(UNICODE_LETTER_RE);
        if (!allLetters || allLetters.length === 0) return false;
        let latinCount = 0;
        for (let i = 0; i < allLetters.length; i++) {
            const code = allLetters[i].charCodeAt(0);
            if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) {
                latinCount++;
            }
        }
        return (latinCount / allLetters.length) < 0.4;
    }

    function extractTextFromDomElement(domEl) {
        if (!domEl) return '';
        const elType = (domEl.getAttribute && domEl.getAttribute('data-type') || '').toLowerCase();
        if (elType === 'image' || elType === 'emoji' || elType === 'beta-wordart') return '';

        if (elType === 'table') {
            const cells = domEl.querySelectorAll('td, th');
            const parts = [];
            cells.forEach(c => {
                const t = (c.innerText || c.textContent || '').trim();
                if (t) parts.push(t);
            });
            return parts.join('\n');
        }

        if (elType === 'shape') {
            const shapeText = domEl.querySelector('.shape-text');
            return shapeText ? (shapeText.innerText || shapeText.textContent || '').trim() : '';
        }

        const editables = domEl.querySelectorAll('[contenteditable="true"]:not(.wa-text)');
        if (editables.length > 0) {
            const parts = [];
            editables.forEach(ed => {
                if (ed.closest && ed.closest('svg')) return;
                const t = (ed.innerText || ed.textContent || '').trim();
                if (t) parts.push(t);
            });
            return parts.join('\n');
        }

        const content = domEl.querySelector('.element-content') || domEl;
        const clone = content.cloneNode(true);
        clone.querySelectorAll('svg, style, script, noscript').forEach(n => n.remove());
        return (clone.innerText || clone.textContent || '').trim();
    }

    function extractTextFromSerializedElement(el) {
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
            return shapeText ? (shapeText.textContent || '').trim() : '';
        }

        temp.querySelectorAll('svg, style, script, noscript, .wa-text').forEach(n => n.remove());
        // Preserve block boundaries as newlines for paragraph/sentence counting
        temp.querySelectorAll('br').forEach(br => br.replaceWith('\n'));
        temp.querySelectorAll('p, div, li, h1, h2, h3, h4, h5, h6, tr').forEach(blk => {
            blk.appendChild(document.createTextNode('\n'));
        });
        return (temp.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
    }

    function getSelectionElements() {
        if (typeof state === 'undefined') return [];
        const raw = [];
        if (Array.isArray(state.multiSelected) && state.multiSelected.length > 0) {
            state.multiSelected.forEach(el => { if (el && el.isConnected) raw.push(el); });
        } else if (state.selectedEl && state.selectedEl.isConnected) {
            raw.push(state.selectedEl);
        }
        // Expand flat Object Groups if a grouped item is selected solo
        const seen = new Set(raw);
        if (raw.length === 1 && raw[0].getAttribute && raw[0].getAttribute('data-group-id')) {
            const gid = raw[0].getAttribute('data-group-id');
            const paper = document.getElementById('paper');
            if (paper && gid) {
                paper.querySelectorAll(`.pub-element[data-group-id="${gid}"]`).forEach(member => {
                    if (!seen.has(member)) {
                        seen.add(member);
                        raw.push(member);
                    }
                });
            }
        }
        return raw;
    }

    function ensureAnalyzerSidebar() {
        let panel = document.getElementById('op-writing-analyzer-sidebar');
        if (panel) return panel;
        const workspace = document.querySelector('.workspace') || document.body;
        if (!workspace) return null;

        panel = document.createElement('div');
        panel.id = 'op-writing-analyzer-sidebar';
        panel.className = 'sidebar-panel op-sidebar';
        panel.innerHTML = `<div class="op-sidebar-header">
                <span class="op-sidebar-title">Writing Analyzer</span>
                <div class="op-sidebar-top-btns">
                    <button type="button" class="op-sidebar-header-btn op-sidebar-help-btn op-modal-help-btn" title="Writer's Suite &amp; Proofing Help" aria-label="Writer's Suite &amp; Proofing Help" onclick="if(window.OpenPublisherHelp) window.OpenPublisherHelp.open('writers-suite')"><i class="fas fa-question"></i></button>
                    <button type="button" class="op-sidebar-header-btn op-sidebar-close-btn custom-dialog-close" title="Close" aria-label="Close" onclick="document.getElementById('op-writing-analyzer-sidebar').classList.remove('visible')"><i class="fas fa-times"></i></button>
                </div>
            </div>
            <div class="op-wa-controls">
                <div class="op-wa-scope-bar" role="group" aria-label="Analysis Scope">
                    <button type="button" class="op-wa-scope-btn" data-scope="selection" onclick="window.WritersSuite.setScope('selection')">Selection</button>
                    <button type="button" class="op-wa-scope-btn" data-scope="page" onclick="window.WritersSuite.setScope('page')">Page</button>
                    <button type="button" class="op-wa-scope-btn" data-scope="all" onclick="window.WritersSuite.setScope('all')">All Pages</button>
                    <button type="button" class="op-wa-refresh-btn" title="Refresh Analysis" aria-label="Refresh Analysis" onclick="window.WritersSuite.refresh()"><i class="fas fa-sync-alt"></i></button>
                </div>
                <div class="op-wa-tab-bar" role="tablist" aria-label="Analysis Categories">
                    <button type="button" class="op-wa-tab-btn" role="tab" data-tab="readability" onclick="window.WritersSuite.setTab('readability')">Readability</button>
                    <button type="button" class="op-wa-tab-btn" role="tab" data-tab="style" onclick="window.WritersSuite.setTab('style')">Style</button>
                    <button type="button" class="op-wa-tab-btn" role="tab" data-tab="tone" onclick="window.WritersSuite.setTab('tone')">Tone</button>
                    <button type="button" class="op-wa-tab-btn" role="tab" data-tab="keywords" onclick="window.WritersSuite.setTab('keywords')">Keywords</button>
                    <button type="button" class="op-wa-tab-btn" role="tab" data-tab="statistics" onclick="window.WritersSuite.setTab('statistics')">Statistics</button>
                </div>
            </div>
            <div id="op-writing-analyzer-results" class="op-inspector-body"></div>
        `;
        workspace.appendChild(panel);
        return panel;
    }

    const LEGACY_TAB_MAP = {
        readability: 'readability',
        grade: 'readability',
        readTime: 'readability',
        time: 'readability',
        cadence: 'readability',
        style: 'style',
        concise: 'style',
        passive: 'style',
        jargon: 'style',
        tone: 'tone',
        sentiment: 'tone',
        keywords: 'keywords',
        seo: 'keywords',
        repetition: 'keywords',
        echoes: 'keywords',
        statistics: 'statistics',
        stats: 'statistics'
    };

    window.WritersSuite = {
        isFocusMode: false,
        activeTab: 'readability',
        activeScope: 'page',

        toggleFocusMode: function() {
            this.isFocusMode = !this.isFocusMode;
            const btn = document.getElementById('focus-mode-btn');

            if (this.isFocusMode) {
                document.body.classList.add('focus-mode');
                if (btn) btn.classList.add('active-tool');
                const statusEl = document.getElementById('status-msg');
                if (statusEl) {
                    statusEl.innerText = tr('Focus Mode Active - click outside the page or press Esc to exit');
                }
            } else {
                document.body.classList.remove('focus-mode');
                if (btn) btn.classList.remove('active-tool');
                const statusEl = document.getElementById('status-msg');
                if (statusEl) {
                    statusEl.innerText = tr('Ready');
                }
            }
        },

        openAnalyzer: function(tabName) {
            const panel = ensureAnalyzerSidebar();
            if (!panel) return;
            const mappedTab = LEGACY_TAB_MAP[tabName] || this.activeTab || 'readability';
            const wasVisible = panel.classList.contains('visible');
            this.activeTab = mappedTab;

            if (!wasVisible) {
                const selEls = getSelectionElements();
                const selHasText = selEls.some(el => extractTextFromDomElement(el).length > 0);
                this.activeScope = selHasText ? 'selection' : 'page';

                if (typeof window.retractOtherSidebars === 'function') {
                    window.retractOtherSidebars('op-writing-analyzer-sidebar');
                } else {
                    document.querySelectorAll('.sidebar-panel.visible, .op-sidebar.visible').forEach(p => {
                        if (p.id !== 'op-writing-analyzer-sidebar') p.classList.remove('visible');
                    });
                }
                panel.classList.add('visible');
            }
            this.refresh();
        },

        toggleSidebar: function(tabName) {
            const panel = ensureAnalyzerSidebar();
            if (!panel) return;
            if (panel.classList.contains('visible') && (!tabName || LEGACY_TAB_MAP[tabName] === this.activeTab)) {
                panel.classList.remove('visible');
            } else {
                this.openAnalyzer(tabName || this.activeTab);
            }
        },

        setScope: function(scope) {
            if (scope !== 'selection' && scope !== 'page' && scope !== 'all') return;
            this.activeScope = scope;
            this.refresh();
        },

        setTab: function(tab) {
            const mapped = LEGACY_TAB_MAP[tab] || 'readability';
            this.activeTab = mapped;
            this.refresh();
        },

        analyzeText: function(type) {
            this.openAnalyzer(LEGACY_TAB_MAP[type] || 'readability');
        },

        getSelectedText: function() {
            const selEls = getSelectionElements();
            const texts = selEls.map(el => extractTextFromDomElement(el)).filter(Boolean);
            return texts.length > 0 ? texts.join('\n\n') : null;
        },

        collectTextEntries: function(scope) {
            const entries = [];
            const curPageIdx = (typeof state !== 'undefined' && typeof state.currentPageIndex === 'number') ? state.currentPageIndex : 0;

            if (scope === 'selection') {
                const selEls = getSelectionElements();
                selEls.forEach(domEl => {
                    const txt = extractTextFromDomElement(domEl);
                    if (!txt) return;
                    const uid = (typeof window.ensureElementUid === 'function') ? window.ensureElementUid(domEl) : (domEl.getAttribute('data-el-uid') || domEl.id || '');
                    entries.push({
                        text: txt,
                        pageIndex: curPageIdx,
                        uid: uid,
                        elType: (domEl.getAttribute('data-type') || 'text').toLowerCase()
                    });
                });
                return entries;
            }

            if (typeof serializeCurrentPage === 'function' && typeof state !== 'undefined' && Array.isArray(state.pages)) {
                state.pages[state.currentPageIndex] = serializeCurrentPage();
            }

            const pages = (typeof state !== 'undefined' && Array.isArray(state.pages)) ? state.pages : [];
            const startIdx = scope === 'all' ? 0 : curPageIdx;
            const endIdx = scope === 'all' ? pages.length : Math.min(pages.length, curPageIdx + 1);

            for (let i = startIdx; i < endIdx; i++) {
                const p = pages[i];
                if (!p || !Array.isArray(p.elements)) continue;
                p.elements.forEach((el, idx) => {
                    const txt = extractTextFromSerializedElement(el);
                    if (!txt) return;
                    const uid = el.uid || (el.filterAttributes && el.filterAttributes['data-el-uid']) || el.id || `wa-p${i}-e${idx}`;
                    entries.push({
                        text: txt,
                        pageIndex: i,
                        uid: uid,
                        elType: String(el.type || 'text').toLowerCase()
                    });
                });
            }
            return entries;
        },

        locateEntry: function(uid, pageIndex) {
            if (uid && typeof window.highlightIssueElement === 'function') {
                window.highlightIssueElement(uid, pageIndex, { closeDialog: false });
            }
        },

        countSyllables: function(word) {
            const w = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
            if (!w) return 0;
            if (w.length <= 3) return 1;
            const trimmed = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
            const syllables = trimmed.match(/[aeiouy]{1,2}/g);
            return syllables ? syllables.length : 1;
        },

        syncHeaderButtons: function() {
            const panel = document.getElementById('op-writing-analyzer-sidebar');
            if (!panel) return;
            panel.querySelectorAll('.op-wa-scope-btn').forEach(btn => {
                const isAct = btn.getAttribute('data-scope') === this.activeScope;
                btn.classList.toggle('active', isAct);
                btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
            });
            panel.querySelectorAll('.op-wa-tab-btn').forEach(btn => {
                const isAct = btn.getAttribute('data-tab') === this.activeTab;
                btn.classList.toggle('active', isAct);
                btn.setAttribute('aria-selected', isAct ? 'true' : 'false');
            });
        },

        refresh: function() {
            const panel = ensureAnalyzerSidebar();
            if (!panel) return;
            this.syncHeaderButtons();

            const container = document.getElementById('op-writing-analyzer-results');
            if (!container) return;

            const entries = this.collectTextEntries(this.activeScope);
            const combinedText = entries.map(e => e.text).join('\n\n').trim();
            const words = tokenizeWords(combinedText);

            if (!combinedText || words.length === 0) {
                const emptyTitle = this.activeScope === 'selection'
                    ? tr('No Text Selected')
                    : tr('No Text Found');
                const emptyDesc = this.activeScope === 'selection'
                    ? tr('Select a text box, shape with text, or table, or switch scope to Page or All Pages.')
                    : tr('Add text to your publication and click Refresh to analyze it.');
                container.innerHTML = `
                    <div class="op-inspector-empty">
                        <i class="fas fa-align-left op-inspector-empty-icon op-icon-muted"></i>
                        <h3>${emptyTitle}</h3>
                        <p>${emptyDesc}</p>
                        ${this.activeScope === 'selection' ? `<button type="button" class="op-issue-btn op-issue-btn-primary" style="margin-top:12px; width:auto; padding:6px 14px;" onclick="window.WritersSuite.setScope('page')">Analyze Current Page</button>` : ''}
                    </div>
                `;
                return;
            }

            const nonLatin = isPrimarilyNonLatin(combinedText);
            let html = '';

            if (this.activeTab === 'readability') {
                html = this.renderReadabilityTab(combinedText, words, entries, nonLatin);
            } else if (this.activeTab === 'style') {
                html = this.renderStyleTab(combinedText, words, entries, nonLatin);
            } else if (this.activeTab === 'tone') {
                html = this.renderToneTab(combinedText, words, nonLatin);
            } else if (this.activeTab === 'keywords') {
                html = this.renderKeywordsTab(combinedText, words, nonLatin);
            } else {
                html = this.renderStatisticsTab(combinedText, words, entries);
            }

            container.innerHTML = html;
        },

        _formatDuration: function(wordCount, wpm) {
            const minsFloat = wordCount / wpm;
            const mins = Math.floor(minsFloat);
            const secs = Math.round((minsFloat - mins) * 60);
            if (mins === 0 && secs < 10) return tr('Less than 10 seconds');
            if (mins === 0) return `${secs} ${tr('sec')}`;
            return `${mins} ${tr('min')} ${secs} ${tr('sec')}`;
        },

        renderReadabilityTab: function(text, words, entries, nonLatin) {
            const sentences = splitSentences(text);
            const sentCount = Math.max(1, sentences.length);
            const readTimeStr = this._formatDuration(words.length, 238);
            const speakTimeStr = this._formatDuration(words.length, 130);

            let gradeCard = '';
            if (nonLatin) {
                gradeCard = `
                    <div class="op-wa-card op-wa-accent-info">
                        <div class="op-wa-card-title">Flesch-Kincaid Grade Level</div>
                        <div class="op-wa-metric-sub">English Only</div>
                        <div class="op-wa-card-desc">Flesch-Kincaid grade level uses English syllable rules and is not applicable to Arabic or non-Latin scripts. Reading time and sentence cadence below work for all languages.</div>
                    </div>
                `;
            } else {
                const latinWords = words.filter(w => /[A-Za-z]/.test(w));
                const wCount = Math.max(1, latinWords.length);
                const syllables = latinWords.reduce((acc, w) => acc + this.countSyllables(w), 0);
                let grade = 0.39 * (wCount / sentCount) + 11.8 * (syllables / wCount) - 15.59;
                grade = Math.max(0, Math.round(grade * 10) / 10);
                let interp = tr('Easily understood by an average 11-year-old student.');
                let accent = 'op-wa-accent-good';
                if (grade > 8 && grade <= 12) {
                    interp = tr('Understood by most high school students.');
                    accent = 'op-wa-accent-warn';
                } else if (grade > 12) {
                    interp = tr('College-level reading. May be difficult for a general audience.');
                    accent = 'op-wa-accent-bad';
                }
                gradeCard = `
                    <div class="op-wa-card ${accent}">
                        <div class="op-wa-card-title">Flesch-Kincaid Grade Level</div>
                        <div class="op-wa-metric">${grade}</div>
                        <div class="op-wa-card-desc">${interp}</div>
                    </div>
                `;
            }

            const timeCard = `
                <div class="op-wa-stat-grid">
                    <div class="op-wa-stat-box">
                        <div class="op-wa-stat-label">Reading Time</div>
                        <div class="op-wa-stat-val">${escapeHtml(readTimeStr)}</div>
                        <div class="op-wa-stat-hint">238 WPM</div>
                    </div>
                    <div class="op-wa-stat-box">
                        <div class="op-wa-stat-label">Speaking Time</div>
                        <div class="op-wa-stat-val">${escapeHtml(speakTimeStr)}</div>
                        <div class="op-wa-stat-hint">130 WPM</div>
                    </div>
                </div>
            `;

            const avgLen = Math.round((words.length / sentCount) * 10) / 10;
            const longSentences = [];
            entries.forEach(entry => {
                const eSents = splitSentences(entry.text);
                eSents.forEach(s => {
                    const wc = tokenizeWords(s).length;
                    if (wc > 25) {
                        longSentences.push({
                            preview: s.length > 68 ? (s.slice(0, 68) + '...') : s,
                            wc: wc,
                            pageIndex: entry.pageIndex,
                            uid: entry.uid
                        });
                    }
                });
            });

            let cadenceCard = `
                <div class="op-wa-card">
                    <div class="op-wa-card-title">Sentence Cadence</div>
                    <div class="op-wa-metric-sm">${avgLen} <span class="op-wa-unit">words/sentence average</span></div>
                    <div class="op-wa-card-desc">Varying sentence length keeps readers engaged. 15-20 words per sentence is ideal for publication copy.</div>
                </div>
            `;

            if (longSentences.length > 0) {
                const itemsHtml = longSentences.slice(0, 10).map(item => {
                    const safeUid = escapeHtml(item.uid).replace(/'/g, "\\'");
                    return `
                        <div class="op-wa-match-row">
                            <div class="op-wa-match-body">
                                <span class="op-wa-match-snippet">"${escapeHtml(item.preview)}"</span>
                                <span class="op-issue-page-pill">Page ${item.pageIndex + 1}</span>
                            </div>
                            <div class="op-wa-match-footer">
                                <span class="op-wa-match-meta">${item.wc} Words</span>
                                <button type="button" class="op-issue-btn op-issue-btn-secondary op-wa-locate-mini" onclick="window.WritersSuite.locateEntry('${safeUid}', ${item.pageIndex})"><i class="fas fa-crosshairs"></i> Locate</button>
                            </div>
                        </div>
                    `;
                }).join('');
                cadenceCard += `
                    <div class="op-wa-card op-wa-accent-warn">
                        <div class="op-wa-card-title">Long Sentences Detected (${longSentences.length})</div>
                        <div class="op-wa-card-desc">These sentences exceed 25 words. Consider splitting them for clarity:</div>
                        <div class="op-wa-match-list">${itemsHtml}</div>
                    </div>
                `;
            }

            return gradeCard + timeCard + cadenceCard;
        },

        renderStyleTab: function(text, words, entries, nonLatin) {
            let html = '';
            if (nonLatin) {
                html += `
                    <div class="op-wa-heuristic-note">
                        <i class="fas fa-info-circle"></i>
                        <span>English-heuristic rules apply to English phrases. Long-word detection adapts to Unicode length.</span>
                    </div>
                `;
            }

            // 1. Conciseness
            const conciseHits = [];
            entries.forEach(entry => {
                const lower = entry.text.toLowerCase();
                CONCISE_RULES.forEach(rule => {
                    if (lower.includes(rule.bad)) {
                        conciseHits.push({
                            bad: rule.bad,
                            good: rule.good,
                            pageIndex: entry.pageIndex,
                            uid: entry.uid
                        });
                    }
                });
            });

            if (conciseHits.length === 0) {
                html += `
                    <div class="op-wa-card op-wa-accent-good">
                        <div class="op-wa-card-title">Conciseness</div>
                        <div class="op-wa-card-desc">No wordy filler phrases detected. Your copy is direct and concise.</div>
                    </div>
                `;
            } else {
                const rows = conciseHits.slice(0, 12).map(hit => {
                    const safeUid = escapeHtml(hit.uid).replace(/'/g, "\\'");
                    return `
                        <div class="op-wa-match-row">
                            <div class="op-wa-match-body">
                                <span><strong class="op-wa-bad">"${escapeHtml(hit.bad)}"</strong> -> <strong class="op-wa-good">"${escapeHtml(hit.good)}"</strong></span>
                                <span class="op-issue-page-pill">Page ${hit.pageIndex + 1}</span>
                            </div>
                            <div class="op-wa-match-footer">
                                <button type="button" class="op-issue-btn op-issue-btn-secondary op-wa-locate-mini" onclick="window.WritersSuite.locateEntry('${safeUid}', ${hit.pageIndex})"><i class="fas fa-crosshairs"></i> Locate</button>
                            </div>
                        </div>
                    `;
                }).join('');
                html += `
                    <div class="op-wa-card op-wa-accent-warn">
                        <div class="op-wa-card-title">Conciseness Suggestions (${conciseHits.length})</div>
                        <div class="op-wa-match-list">${rows}</div>
                    </div>
                `;
            }

            // 2. Passive Voice
            const passiveRegex = /\b(am|are|is|was|were|be|been|being)\s+([a-z]+(ed|en|wn|t))\b/gi;
            const passiveHits = [];
            entries.forEach(entry => {
                passiveRegex.lastIndex = 0;
                let m;
                const seenLocal = new Set();
                while ((m = passiveRegex.exec(entry.text)) !== null) {
                    const phrase = m[0].toLowerCase();
                    if (!seenLocal.has(phrase)) {
                        seenLocal.add(phrase);
                        passiveHits.push({ phrase: phrase, pageIndex: entry.pageIndex, uid: entry.uid });
                    }
                }
            });

            if (passiveHits.length === 0) {
                html += `
                    <div class="op-wa-card op-wa-accent-good">
                        <div class="op-wa-card-title">Passive Voice</div>
                        <div class="op-wa-card-desc">No passive voice constructions detected. Your writing is active and direct.</div>
                    </div>
                `;
            } else {
                const rows = passiveHits.slice(0, 12).map(hit => {
                    const safeUid = escapeHtml(hit.uid).replace(/'/g, "\\'");
                    return `
                        <div class="op-wa-match-row">
                            <div class="op-wa-match-body">
                                <strong class="op-wa-bad">"${escapeHtml(hit.phrase)}"</strong>
                                <span class="op-issue-page-pill">Page ${hit.pageIndex + 1}</span>
                            </div>
                            <div class="op-wa-match-footer">
                                <button type="button" class="op-issue-btn op-issue-btn-secondary op-wa-locate-mini" onclick="window.WritersSuite.locateEntry('${safeUid}', ${hit.pageIndex})"><i class="fas fa-crosshairs"></i> Locate</button>
                            </div>
                        </div>
                    `;
                }).join('');
                html += `
                    <div class="op-wa-card op-wa-accent-bad">
                        <div class="op-wa-card-title">Passive Voice Detected (${passiveHits.length})</div>
                        <div class="op-wa-card-desc">Consider rewriting these phrases into active voice:</div>
                        <div class="op-wa-match-list">${rows}</div>
                    </div>
                `;
            }

            // 3. Complex / Long Words (Jargon)
            const complexMap = new Map();
            entries.forEach(entry => {
                const eWords = tokenizeWords(entry.text);
                eWords.forEach(w => {
                    const isLatinWord = /^[A-Za-z]+$/.test(w);
                    const isComplex = isLatinWord ? (this.countSyllables(w) >= 4) : (w.length >= 10);
                    if (isComplex) {
                        const key = w.toLowerCase();
                        if (!complexMap.has(key)) {
                            complexMap.set(key, { word: w, pageIndex: entry.pageIndex, uid: entry.uid });
                        }
                    }
                });
            });

            if (complexMap.size === 0) {
                html += `
                    <div class="op-wa-card op-wa-accent-good">
                        <div class="op-wa-card-title">Accessible Vocabulary</div>
                        <div class="op-wa-card-desc">No overly complex words detected.</div>
                    </div>
                `;
            } else {
                const tags = Array.from(complexMap.values()).slice(0, 18).map(item => {
                    const safeUid = escapeHtml(item.uid).replace(/'/g, "\\'");
                    return `<button type="button" class="word-tag warning op-wa-tag-btn" title="Locate on Page ${item.pageIndex + 1}" onclick="window.WritersSuite.locateEntry('${safeUid}', ${item.pageIndex})">${escapeHtml(item.word)}</button>`;
                }).join('');
                html += `
                    <div class="op-wa-card op-wa-accent-warn">
                        <div class="op-wa-card-title">Complexity &amp; Jargon (${complexMap.size})</div>
                        <div class="op-wa-card-desc">Click any flagged word to jump to its text box:</div>
                        <div class="op-wa-tag-cloud">${tags}</div>
                    </div>
                `;
            }

            return html;
        },

        renderToneTab: function(text, words, nonLatin) {
            let html = '';
            if (nonLatin) {
                html += `
                    <div class="op-wa-heuristic-note">
                        <i class="fas fa-info-circle"></i>
                        <span>Tone and sentiment dictionaries currently match English keywords.</span>
                    </div>
                `;
            }

            const scores = { Urgent: 0, Enthusiastic: 0, Professional: 0, Casual: 0 };
            let posCount = 0;
            let negCount = 0;

            words.forEach(raw => {
                const clean = raw.toLowerCase().replace(/[^a-z]/g, '');
                if (!clean) return;
                for (const [tone, list] of Object.entries(TONE_MARKERS)) {
                    if (list.includes(clean)) scores[tone]++;
                }
                if (POS_WORDS.has(clean)) posCount++;
                if (NEG_WORDS.has(clean)) negCount++;
            });

            const toneLabels = {
                Urgent: tr('Urgent'),
                Enthusiastic: tr('Enthusiastic'),
                Professional: tr('Professional'),
                Casual: tr('Casual')
            };

            let dominantTone = tr('Neutral / Objective');
            let maxScore = 0;
            for (const [tone, score] of Object.entries(scores)) {
                if (score > maxScore) {
                    maxScore = score;
                    dominantTone = toneLabels[tone] || tone;
                }
            }

            let breakdownHtml = '<div class="op-wa-breakdown">';
            if (maxScore === 0) {
                breakdownHtml += '<div class="op-wa-card-desc">No strong emotional or formal markers detected.</div>';
            } else {
                for (const [tone, score] of Object.entries(scores)) {
                    if (score > 0) {
                        const pct = Math.min(100, Math.round((score / maxScore) * 100));
                        breakdownHtml += `
                            <div class="op-wa-bar-row">
                                <div class="op-wa-bar-label"><span>${escapeHtml(toneLabels[tone] || tone)}</span><strong>${score}</strong></div>
                                <div class="op-wa-bar-track"><div class="op-wa-bar-fill" style="width:${pct}%"></div></div>
                            </div>
                        `;
                    }
                }
            }
            breakdownHtml += '</div>';

            let sentiment = tr('Neutral');
            let sentAccent = 'op-wa-accent-info';
            if (posCount > negCount + 1) {
                sentiment = tr('Positive');
                sentAccent = 'op-wa-accent-good';
            } else if (negCount > posCount + 1) {
                sentiment = tr('Negative');
                sentAccent = 'op-wa-accent-bad';
            }

            html += `
                <div class="op-wa-card">
                    <div class="op-wa-card-title">Dominant Tone</div>
                    <div class="op-wa-metric-sm">${dominantTone}</div>
                    <div class="op-wa-card-desc">Based on keyword frequency and phrasing markers.</div>
                    ${breakdownHtml}
                </div>
                <div class="op-wa-card ${sentAccent}">
                    <div class="op-wa-card-title">Emotional Sentiment</div>
                    <div class="op-wa-metric-sm">${sentiment}</div>
                    <div class="op-wa-card-desc">Positive markers: <strong>${posCount}</strong> | Negative markers: <strong>${negCount}</strong></div>
                </div>
            `;
            return html;
        },

        renderKeywordsTab: function(text, words, nonLatin) {
            const totalWords = Math.max(1, words.length);
            const kwFreq = new Map();
            const echoFreq = new Map();

            words.forEach(raw => {
                const w = raw.toLowerCase();
                if (/^\d+$/.test(w)) return;
                const isArabic = /[\u0600-\u06FF]/.test(w);
                if (ENGLISH_STOP_WORDS.has(w) || ARABIC_STOP_WORDS.has(w)) return;

                const minKwLen = isArabic ? 2 : 3;
                if (w.length >= minKwLen) {
                    kwFreq.set(w, (kwFreq.get(w) || 0) + 1);
                }
                const minEchoLen = isArabic ? 3 : 4;
                if (w.length >= minEchoLen) {
                    echoFreq.set(w, (echoFreq.get(w) || 0) + 1);
                }
            });

            const topKeywords = Array.from(kwFreq.entries())
                .sort((a, b) => b[1] - a[1])
                .slice(0, 8);

            const topEchoes = Array.from(echoFreq.entries())
                .filter(([, count]) => count > 1)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 10);

            let kwHtml = '';
            if (topKeywords.length === 0) {
                kwHtml = `<div class="op-wa-card"><div class="op-wa-card-title">Top Keywords</div><div class="op-wa-card-desc">Not enough text to determine prominent keywords.</div></div>`;
            } else {
                const rows = topKeywords.map(([word, count]) => {
                    const density = ((count / totalWords) * 100).toFixed(1);
                    return `
                        <div class="op-wa-kw-row">
                            <span class="op-wa-kw-word">${escapeHtml(word)}</span>
                            <span class="op-wa-kw-meta">${count}x (${density}%)</span>
                        </div>
                    `;
                }).join('');
                kwHtml = `
                    <div class="op-wa-card">
                        <div class="op-wa-card-title">Top Keywords</div>
                        <div class="op-wa-card-desc">Core topics and keyword density across the active scope:</div>
                        <div class="op-wa-kw-list">${rows}</div>
                    </div>
                `;
            }

            let echoHtml = '';
            if (topEchoes.length === 0) {
                echoHtml = `
                    <div class="op-wa-card op-wa-accent-good">
                        <div class="op-wa-card-title">Word Echoes</div>
                        <div class="op-wa-card-desc">No significant word repetition detected.</div>
                    </div>
                `;
            } else {
                const tags = topEchoes.map(([w, count]) => `<span class="word-tag">${escapeHtml(w)} (${count})</span>`).join('');
                echoHtml = `
                    <div class="op-wa-card">
                        <div class="op-wa-card-title">Most Repeated Words</div>
                        <div class="op-wa-card-desc">Consider using the Thesaurus to diversify frequently repeated words:</div>
                        <div class="op-wa-tag-cloud">${tags}</div>
                    </div>
                `;
            }

            return kwHtml + echoHtml;
        },

        renderStatisticsTab: function(text, words, entries) {
            const charsAll = text.length;
            const charsNoSpace = text.replace(/\s+/g, '').length;
            const sentences = splitSentences(text);
            const sentCount = sentences.length;
            const paragraphs = text.split(/\n+/).map(p => p.trim()).filter(Boolean).length;
            const avgWordLen = words.length > 0
                ? (words.reduce((acc, w) => acc + w.length, 0) / words.length).toFixed(1)
                : '0.0';
            const avgSentLen = sentCount > 0 ? (words.length / sentCount).toFixed(1) : '0.0';

            return `
                <div class="op-wa-stat-grid">
                    <div class="op-wa-stat-box"><div class="op-wa-stat-label">Words</div><div class="op-wa-stat-val">${words.length}</div></div>
                    <div class="op-wa-stat-box"><div class="op-wa-stat-label">Text Elements</div><div class="op-wa-stat-val">${entries.length}</div></div>
                    <div class="op-wa-stat-box"><div class="op-wa-stat-label">Chars (With Spaces)</div><div class="op-wa-stat-val">${charsAll}</div></div>
                    <div class="op-wa-stat-box"><div class="op-wa-stat-label">Chars (No Spaces)</div><div class="op-wa-stat-val">${charsNoSpace}</div></div>
                    <div class="op-wa-stat-box"><div class="op-wa-stat-label">Sentences</div><div class="op-wa-stat-val">${sentCount}</div></div>
                    <div class="op-wa-stat-box"><div class="op-wa-stat-label">Paragraphs</div><div class="op-wa-stat-val">${paragraphs}</div></div>
                    <div class="op-wa-stat-box"><div class="op-wa-stat-label">Avg. Word Length</div><div class="op-wa-stat-val">${avgWordLen}</div></div>
                    <div class="op-wa-stat-box"><div class="op-wa-stat-label">Avg. Sentence Length</div><div class="op-wa-stat-val">${avgSentLen}</div></div>
                </div>
            `;
        }
    };

    // Focus Mode exit listeners (click empty viewport or press Escape)
    const viewportEl = document.getElementById('viewport');
    if (viewportEl) {
        viewportEl.addEventListener('mousedown', (e) => {
            if (window.WritersSuite && window.WritersSuite.isFocusMode) {
                if (e.target.id === 'viewport' || e.target.classList.contains('viewport')) {
                    window.WritersSuite.toggleFocusMode();
                }
            }
        });
    }
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && window.WritersSuite && window.WritersSuite.isFocusMode) {
            window.WritersSuite.toggleFocusMode();
        }
    });

    ensureAnalyzerSidebar();
})();


(function installThesaurusSidebar() {
    document.getElementById('op-thesaurus-sidebar')?.remove();

    const panel = document.createElement('div');
    panel.id = 'op-thesaurus-sidebar';
    panel.className = 'sidebar-panel op-sidebar';
    panel.innerHTML = `<div class="op-sidebar-header">
            <span class="op-sidebar-title">Thesaurus</span>
            <div class="op-sidebar-top-btns">
                <button type="button" class="op-sidebar-header-btn op-sidebar-help-btn op-modal-help-btn" title="Writer's Suite &amp; Proofing Help" aria-label="Writer's Suite &amp; Proofing Help" onclick="if(window.OpenPublisherHelp) window.OpenPublisherHelp.open('writers-suite')"><i class="fas fa-question"></i></button>
                <button type="button" class="op-sidebar-header-btn op-sidebar-close-btn custom-dialog-close" title="Close" aria-label="Close" onclick="document.getElementById('op-thesaurus-sidebar').classList.remove('visible')"><i class="fas fa-times"></i></button>
            </div>
        </div>
        <div class="op-thesaurus-search-row">
            <input type="text" id="thesaurus-search-input" class="op-thesaurus-input" placeholder="Search a word..." autocomplete="off">
            <button type="button" onclick="window.ThesaurusTool.search()" class="op-inspector-primary-btn op-thesaurus-search-btn" title="Search"><i class="fas fa-search"></i></button>
        </div>
        <div id="thesaurus-results" class="op-thesaurus-results">
            <p class="op-thesaurus-placeholder">Search for a word to find synonyms.</p>
        </div>
    `;
    const workspace = document.querySelector('.workspace') || document.body;
    if (workspace) workspace.appendChild(panel);

    setTimeout(() => {
        const input = document.getElementById('thesaurus-search-input');
        if (input) {
            input.addEventListener('keydown', function(e) {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    if (window.ThesaurusTool) window.ThesaurusTool.search();
                }
            });
        }
    }, 100);
})();
