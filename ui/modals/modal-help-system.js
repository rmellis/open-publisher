// =========================================================================
// OPEN PUBLISHER — UNIVERSAL MODAL ATTENTION PULSE & XP-STYLE [?] HELP SYSTEM
// =========================================================================
(function (global) {
    'use strict';

    function escapeHtml(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function stripHtml(html) {
        return String(html == null ? '' : html)
            .replace(/<[^>]*>/g, ' ')
            .replace(/&nbsp;/gi, ' ')
            .replace(/&amp;/gi, '&')
            .replace(/\s+/g, ' ')
            .trim();
    }

    // =========================================================================
    // 1. UNIVERSAL TEAL-GREEN MODAL ATTENTION PULSE (WINDOWS XP STYLE FLASH)
    // =========================================================================
    function triggerModalPulse(winEl) {
        if (!winEl) return;
        winEl.classList.remove('op-vf-pulse', 'op-modal-pulse');
        void winEl.offsetWidth;
        winEl.classList.add('op-modal-pulse');
    }

    function injectUniversalModalStyles() {
        if (document.getElementById('op-universal-modal-help-styles')) return;
        const style = document.createElement('style');
        style.id = 'op-universal-modal-help-styles';
        style.textContent = `
            @keyframes opUniversalModalPulse {
                0%, 100% {
                    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.34);
                }
                50% {
                    box-shadow: 0 0 0 3px var(--ui-theme-color, #007670), 0 24px 60px rgba(0, 0, 0, 0.44) !important;
                }
            }
            .op-modal-pulse {
                animation: opUniversalModalPulse 0.25s ease !important;
            }
            .op-dialog-header-actions {
                display: flex;
                align-items: center;
                gap: 6px;
                flex-shrink: 0;
                margin-left: 10px;
            }
            .custom-dialog-close.op-modal-help-btn,
            .custom-dialog.format-properties-modal .custom-dialog-close.op-modal-help-btn {
                font-size: 18px !important;
            }
            .custom-dialog-close.op-modal-help-btn:hover,
            body.dark-mode .custom-dialog-close.op-modal-help-btn:hover,
            .custom-dialog.format-properties-modal .custom-dialog-close.op-modal-help-btn:hover,
            body.dark-mode .custom-dialog.format-properties-modal .custom-dialog-close.op-modal-help-btn:hover {
                background: rgba(255, 255, 255, 0.25) !important;
                color: #ffffff !important;
            }
            body.bright-theme .custom-dialog-header .custom-dialog-close.op-modal-help-btn:hover {
                background: rgba(0, 0, 0, 0.18) !important;
                color: #111111 !important;
            }

            /* Universal XP-Style Help Modal */
            #op-universal-help-overlay {
                position: fixed;
                inset: 0;
                background: rgba(15, 23, 42, 0.28);
                z-index: 1000060;
                display: flex;
                align-items: center;
                justify-content: center;
                padding: 16px;
                box-sizing: border-box;
                font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
            }
            .op-uh-box {
                width: 660px;
                max-width: 94vw;
                height: 470px;
                max-height: 86vh;
                background: var(--ui-panel-bg, #ffffff);
                color: var(--ui-text, #1e293b);
                border: 1px solid var(--ui-border, #94a3b8);
                border-radius: 10px;
                box-shadow: 0 18px 46px rgba(0, 0, 0, 0.34);
                display: flex;
                flex-direction: column;
                overflow: hidden;
            }
            body.dark-mode .op-uh-box {
                background: #1e293b;
                color: #f8fafc;
                border-color: #334155;
            }
            .op-uh-header {
                padding: 6px 8px 6px 16px;
                background: linear-gradient(135deg, var(--ui-theme-color, #007670), var(--ui-theme-dark, #004d49));
                color: #ffffff;
                display: flex;
                align-items: center;
                justify-content: space-between;
                user-select: none;
                font-weight: 700;
                font-size: 14px;
                cursor: default;
            }
            .op-uh-header:active {
                cursor: default;
            }
            .op-uh-header .custom-dialog-close {
                width: 32px;
                height: 32px;
                font-size: 17px;
                border-radius: 8px;
                flex-shrink: 0;
            }
            .op-uh-toolbar {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 8px;
                padding: 6px 12px;
                background: var(--ui-surface-bg, #f1f5f9);
                border-bottom: 1px solid var(--ui-border, #cbd5e1);
                font-size: 12px;
            }
            body.dark-mode .op-uh-toolbar {
                background: #0f172a;
                border-color: #334155;
            }
            .op-uh-nav-btns {
                display: flex;
                align-items: center;
                gap: 5px;
            }
            .op-uh-tool-btn {
                display: inline-flex;
                align-items: center;
                gap: 5px;
                padding: 4px 10px;
                font-size: 11.5px;
                font-weight: 600;
                background: var(--ui-panel-bg, #ffffff);
                color: var(--ui-theme-dark, #004a46);
                border: 1px solid var(--ui-border, #cbd5e1);
                border-radius: 4px;
                cursor: pointer;
            }
            body.dark-mode .op-uh-tool-btn {
                background: #1e293b;
                color: #e2e8f0;
                border-color: #475569;
            }
            .op-uh-tool-btn:hover:not(:disabled) {
                border-color: var(--ui-theme-color, #007670);
                background: rgba(0, 118, 112, 0.08);
            }
            .op-uh-tool-btn:disabled {
                opacity: 0.45;
                cursor: default;
            }
            .op-uh-split {
                flex: 1;
                display: grid;
                grid-template-columns: 210px 1fr;
                min-height: 0;
            }
            .op-uh-toc {
                background: var(--ui-surface-bg, #f8fafc);
                border-right: 1px solid var(--ui-border, #cbd5e1);
                padding: 10px 8px;
                overflow-y: auto;
                display: flex;
                flex-direction: column;
                gap: 3px;
            }
            body.dark-mode .op-uh-toc {
                background: #0f172a;
                border-right-color: #334155;
            }
            .op-uh-toc-head {
                font-size: 10.5px;
                font-weight: 700;
                text-transform: uppercase;
                letter-spacing: 0.5px;
                color: var(--ui-theme-color, #007670);
                padding: 2px 6px 6px;
            }
            body.dark-mode .op-uh-toc-head {
                color: #5eead4;
            }
            .op-uh-topic-btn {
                width: 100%;
                text-align: left;
                border: 1px solid transparent;
                background: transparent;
                color: var(--ui-text, #1e293b);
                padding: 7px 9px;
                border-radius: 5px;
                font-size: 12px;
                font-weight: 500;
                cursor: pointer;
                display: flex;
                align-items: center;
                gap: 7px;
            }
            body.dark-mode .op-uh-topic-btn {
                color: #e2e8f0;
            }
            .op-uh-topic-btn i {
                color: var(--ui-theme-color, #007670);
                font-size: 11px;
                flex-shrink: 0;
            }
            body.dark-mode .op-uh-topic-btn i {
                color: #5eead4;
            }
            .op-uh-topic-btn:hover {
                background: rgba(0, 118, 112, 0.08);
            }
            .op-uh-topic-btn.active {
                background: var(--ui-theme-color, #007670);
                color: #ffffff;
                font-weight: 700;
            }
            .op-uh-topic-btn.active i {
                color: #ffffff;
            }
            body.bright-theme .op-uh-header,
            body.bright-theme .op-uh-header .custom-dialog-close,
            body.bright-theme .op-uh-topic-btn.active,
            body.bright-theme .op-uh-topic-btn.active i {
                color: #111111;
            }
            body.bright-theme .op-uh-header .custom-dialog-close:hover {
                background: rgba(0, 0, 0, 0.12);
                color: #000000;
            }
            .op-uh-pane {
                padding: 16px 20px;
                overflow-y: auto;
                font-size: 13px;
                line-height: 1.55;
            }
            .op-uh-pane h4 {
                margin: 0 0 10px;
                font-size: 16px;
                color: var(--ui-theme-color, #007670);
                border-bottom: 1px solid var(--ui-border, #e2e8f0);
                padding-bottom: 6px;
            }
            body.dark-mode .op-uh-pane h4 {
                color: #5eead4;
                border-bottom-color: #334155;
            }
            .op-uh-pane p {
                margin: 0 0 10px;
            }
            .op-uh-pane ul {
                margin: 8px 0 0;
                padding-left: 18px;
            }
            .op-uh-pane li {
                margin-bottom: 7px;
            }
            .op-uh-pane code {
                padding: 1px 5px;
                border-radius: 3px;
                font-size: 11.5px;
                background: rgba(0, 118, 112, 0.1);
                color: var(--ui-theme-dark, #004a46);
            }
            body.dark-mode .op-uh-pane code {
                background: rgba(45, 212, 191, 0.15);
                color: #5eead4;
            }
            .op-uh-pane kbd {
                display: inline-block;
                padding: 1px 6px;
                font-size: 11px;
                font-weight: 600;
                line-height: 1.35;
                font-family: inherit;
                border-radius: 4px;
                background: var(--ui-surface-bg, #f1f5f9);
                color: var(--ui-text, #1e293b);
                border: 1px solid var(--ui-border, #cbd5e1);
                box-shadow: 0 1px 0 rgba(0, 0, 0, 0.08);
            }
            body.dark-mode .op-uh-pane kbd {
                background: #0f172a;
                color: #e2e8f0;
                border-color: #475569;
            }
            html[dir="rtl"] .op-uh-pane ul {
                padding-left: 0;
                padding-right: 18px;
            }
            .op-help-lang-chips {
                display: flex;
                flex-wrap: wrap;
                gap: 6px;
                margin: 10px 0 12px;
            }
            .op-help-lang-chip {
                display: inline-flex;
                align-items: center;
                padding: 3px 9px;
                border-radius: 999px;
                font-size: 11.5px;
                font-weight: 600;
                line-height: 1.35;
                background: rgba(0, 118, 112, 0.10);
                color: var(--ui-theme-dark, #004a46);
                border: 1px solid rgba(0, 118, 112, 0.24);
            }
            body.dark-mode .op-help-lang-chip {
                background: rgba(45, 212, 191, 0.14);
                color: #99f6e4;
                border-color: rgba(45, 212, 191, 0.30);
            }
            body.bright-theme:not(.dark-mode) .op-help-lang-chip {
                background: rgba(0, 0, 0, 0.06);
                color: #111111;
                border-color: rgba(0, 0, 0, 0.18);
            }
            .op-help-callout {
                display: flex;
                align-items: flex-start;
                gap: 9px;
                padding: 9px 12px;
                margin: 10px 0 4px;
                border-radius: 6px;
                background: rgba(0, 118, 112, 0.07);
                border: 1px solid rgba(0, 118, 112, 0.18);
                border-inline-start: 3px solid var(--ui-theme-color, #007670);
                font-size: 12.5px;
                line-height: 1.5;
            }
            .op-help-callout i {
                color: var(--ui-theme-color, #007670);
                margin-top: 2px;
                flex-shrink: 0;
            }
            body.dark-mode .op-help-callout {
                background: rgba(45, 212, 191, 0.10);
                border-color: rgba(45, 212, 191, 0.22);
                border-inline-start-color: #2dd4bf;
                color: #e2e8f0;
            }
            body.dark-mode .op-help-callout i {
                color: #5eead4;
            }
            body.bright-theme:not(.dark-mode) .op-help-callout {
                background: rgba(0, 0, 0, 0.045);
                border-color: rgba(0, 0, 0, 0.14);
                border-inline-start-color: var(--ui-theme-dark, #334155);
                color: #111111;
            }
            body.bright-theme:not(.dark-mode) .op-help-callout i {
                color: #111111;
            }
            .op-uh-footer {
                padding: 9px 14px;
                border-top: 1px solid var(--ui-border, #cbd5e1);
                background: var(--ui-surface-bg, #f8fafc);
                display: flex;
                justify-content: flex-end;
            }
            body.dark-mode .op-uh-footer {
                background: #0f172a;
                border-top-color: #334155;
            }
            .op-uh-ok-btn {
                padding: 6px 18px;
                border-radius: 6px;
                border: none;
                font-weight: 700;
                font-size: 12.5px;
                background: var(--ui-theme-color, #007670);
                color: #ffffff;
                cursor: pointer;
            }
            .op-uh-ok-btn:hover {
                background: var(--ui-theme-dark, #004a46);
            }
            body.bright-theme .op-uh-ok-btn {
                color: #111111;
            }
        `;
        document.head.appendChild(style);
    }

    // Global capture-phase backdrop mousedown handler so clicking outside ANY open modal flashes its window
    function initGlobalBackdropPulseListener() {
        if (global._opUniversalBackdropPulseBound) return;
        global._opUniversalBackdropPulseBound = true;

        document.addEventListener('mousedown', function (e) {
            const t = e.target;
            if (!t || !t.classList) return;

            // 1. Standard DialogSystem overlay & dynamic .custom-dialog-overlay modals (including AI Studio)
            if (t.id === 'custom-dialog-overlay' || t.classList.contains('custom-dialog-overlay')) {
                const dlg = t.querySelector('#op-ai-dialog, #custom-dialog-box, .custom-dialog');
                if (dlg) {
                    e.stopPropagation();
                    triggerModalPulse(dlg);
                }
                return;
            }

            // 2. Universal Help Modal overlay
            if (t.id === 'op-universal-help-overlay') {
                const box = document.getElementById('op-universal-help-box');
                if (box) {
                    e.stopPropagation();
                    triggerModalPulse(box);
                }
                return;
            }

            // 3. References Engine modals (TOC, Footnotes/Endnotes, References Help, Notice)
            if (t.classList.contains('op-ref-modal-backdrop') || t.id === 'op-toc-modal-backdrop' || t.id === 'op-note-modal-backdrop') {
                const root = document.getElementById('op-references-modal-root');
                const win = root ? root.querySelector('.op-ref-modal-window') : document.querySelector('.op-ref-modal-window');
                if (win) {
                    e.stopPropagation();
                    triggerModalPulse(win);
                }
                return;
            }
            if (t.id === 'op-ref-notice-backdrop' || t.id === 'op-ref-notice-overlay') {
                const win = document.getElementById('op-ref-notice-window');
                if (win) {
                    e.stopPropagation();
                    triggerModalPulse(win);
                }
                return;
            }
            if (t.id === 'op-ref-help-overlay') {
                const box = document.getElementById('op-ref-help-box');
                if (box) {
                    e.stopPropagation();
                    triggerModalPulse(box);
                }
                return;
            }

            // 4. Variable Fonts Help & Notice overlays
            if (t.id === 'op-vf-help-overlay') {
                const box = document.getElementById('op-vf-help-box');
                if (box) {
                    e.stopPropagation();
                    triggerModalPulse(box);
                }
                return;
            }
            if (t.id === 'op-vf-notice-overlay') {
                const box = t.querySelector('.op-vf-notice-box');
                if (box) {
                    e.stopPropagation();
                    triggerModalPulse(box);
                }
                return;
            }

            // 5. Size & Position Help overlay
            if (t.id === 'sp-help-overlay') {
                const box = document.getElementById('sp-help-box');
                if (box) {
                    e.stopPropagation();
                    triggerModalPulse(box);
                }
                return;
            }

            // 6. Legacy static .modal-overlay containers (#clipart-modal, #wordart-modal, #ad-modal, #template-modal)
            if (t.classList.contains('modal-overlay')) {
                const innerModal = t.querySelector('.modal');
                if (innerModal) {
                    e.stopPropagation();
                    triggerModalPulse(innerModal);
                }
                return;
            }
        }, true);
    }

    // =========================================================================
    // 2. COMPREHENSIVE FEATURE HELP CATALOG (ALL INSERT RIBBON + APP MODALS)
    // =========================================================================
    const HELP_CATALOG = {
        'page-parts': {
            title: 'Page Parts Library Help',
            buttonTitle: 'Page Parts Library Help',
            topics: [
                {
                    id: 'overview',
                    title: 'Overview & 16 Building Blocks',
                    body: '<p>The <strong>Page Parts Library</strong> provides 16 pre-designed, modular layout building blocks that you can drop onto any page to assemble newsletters, brochures, flyers, menus, and reports in seconds:</p><ul><li><strong>Editorial &amp; Structural Blocks:</strong> <em>Sidebar</em>, <em>Pull Quote</em>, <em>Heading</em>, <em>Info Callout</em>, <em>Author Bio</em>, and <em>Review Quote</em>.</li><li><strong>Lists, Steps &amp; Retail Blocks:</strong> <em>Step (Left)</em>, <em>Step (Right)</em>, <em>Checklist Item</em>, <em>Menu Item</em>, <em>Coupon</em>, <em>Event Date</em>, and <em>Stat Callout</em>.</li><li><strong>Forms &amp; Media Blocks:</strong> <em>Contact Block</em>, <em>Photo Block</em>, and <em>Signature Line</em>.</li></ul>'
                },
                {
                    id: 'editing',
                    title: 'Editing Text & Elements',
                    body: '<p>Every Page Part is constructed from native Open Publisher elements rather than static flattened images:</p><ul><li><strong>Live Text Editing:</strong> Click inside any headline, subheading, or body frame to replace the placeholder copy with your own text and typography.</li><li><strong>Independent Moving &amp; Resizing:</strong> Drag or resize individual frames, accent bars, or containers to fit your grid and margin guides.</li></ul>'
                },
                {
                    id: 'colors',
                    title: 'Theme Colors & Styling',
                    body: '<p>Customize Page Parts to match your publication brand palette:</p><ul><li><strong>Color Schemes:</strong> Apply a global palette in <em>Page Design -&gt; Color Schemes</em> or recolor individual elements using <strong>Format Text Box</strong> and <strong>CSS Colors &amp; Style</strong>.</li><li><strong>Styled Text Boxes:</strong> Combine Page Parts with <em>Insert -&gt; Styled Text Box</em> for matching callout borders and glassmorphic panels.</li></ul>'
                },
                {
                    id: 'tips',
                    title: 'Layout & Alignment Tips',
                    body: '<p>Position Page Parts with precision across multi-page documents:</p><ul><li><strong>Snap Guides:</strong> Enable <em>Snap To -&gt; Guides &amp; Objects</em> to align Page Parts cleanly against margin guides and existing columns.</li><li><strong>Master Pages:</strong> Place recurring page headers or structural banners on the <em>Master Page</em> so they repeat automatically across your publication.</li></ul>'
                }
            ]
        },

        'templates': {
            title: 'Publication Templates Help',
            buttonTitle: 'Publication Templates Help',
            topics: [
                {
                    id: 'browsing',
                    title: 'Browsing & Filtering Templates',
                    body: '<p>Open Publisher includes a curated library of ready-to-edit <strong>Publication Templates</strong> for print and digital desktop publishing:</p><ul><li><strong>Categories:</strong> Browse templates across <em>Flyers</em>, <em>Brochures</em>, <em>Newsletters</em>, <em>Business Cards</em>, <em>Greeting Cards</em>, <em>Resumes / CVs</em>, <em>Menus</em>, <em>Certificates</em>, and <em>Posters</em>.</li><li><strong>Orientation &amp; Size Badges:</strong> Each card displays its page dimensions and orientation (Portrait or Landscape) so you know the exact print format before loading.</li></ul>'
                },
                {
                    id: 'insert-modes',
                    title: 'Start New vs. Insert into Page',
                    body: '<p>You can load a template as a fresh publication or merge template pages into an existing project:</p><ul><li><strong>Replace Current Document:</strong> Opening a template from <em>File -&gt; Templates</em> or the Start Dashboard configures the document paper size and loads all template pages.</li><li><strong>Insert Template into Page:</strong> Clicking <em>Insert -&gt; Template</em> (or right-clicking the page minimap) lets you overwrite the current page or append specific template pages without losing your other pages.</li></ul>'
                },
                {
                    id: 'customizing',
                    title: 'Editing Template Elements & Colors',
                    body: '<p>All template artwork, text frames, tables, and vector decorations are unlocked and editable:</p><ul><li><strong>CSS Color Studio:</strong> Select any template decoration or SVG element and open <strong>CSS Colors &amp; Style</strong> to recolor individual palette slots or gradients.</li><li><strong>Picture Replacement:</strong> Select any template image or picture placeholder to swap in your own photos while keeping the frame position and crop.</li></ul>'
                },
                {
                    id: 'saving-templates',
                    title: 'Saving Your Own Templates',
                    body: '<p>Turn any custom design into a reusable template:</p><ul><li><strong>Save Template Package:</strong> Use <em>File -&gt; Save Template</em> to export your layout with custom title, category metadata, and an automatic live thumbnail preview.</li><li><strong>Community Sharing:</strong> Submit exported template packages directly to the Open Publisher template gallery or store them locally for team reuse.</li></ul>'
                }
            ]
        },

        'clipart-gallery': {
            title: 'Clipart Gallery Help',
            buttonTitle: 'Clipart Gallery Help',
            topics: [
                {
                    id: 'searching',
                    title: 'Searching the Clipart Library',
                    body: '<p>The <strong>Clipart Gallery</strong> provides thousands of categorized illustrations and classic desktop-publishing graphics:</p><ul><li><strong>Instant Keyword Search:</strong> Type any keyword in the search bar (such as <code>tree</code>, <code>computer</code>, <code>school</code>, <code>award</code>, or <code>holiday</code>) to filter matching clipart immediately.</li><li><strong>Smart Lazy Loading:</strong> Thumbnails stream smoothly as you scroll so browsing large collections remains fast and responsive.</li></ul>'
                },
                {
                    id: 'inserting',
                    title: 'Selecting & Inserting Clipart',
                    body: '<p>Add clipart illustrations directly onto your active page:</p><ul><li><strong>Select &amp; Insert:</strong> Click any clipart card to highlight it and click <strong>OK</strong>, or <strong>double-click</strong> any card to insert it immediately onto the canvas.</li><li><strong>High-Resolution Delivery:</strong> Open Publisher automatically fetches the full-resolution illustration when placing it on your page.</li></ul>'
                },
                {
                    id: 'formatting',
                    title: 'Recoloring, Framing & Effects',
                    body: '<p>Once inserted, select your clipart to unlock the contextual <strong>Picture</strong> tools:</p><ul><li><strong>Recolor &amp; Filters:</strong> Apply color tints, brightness/contrast adjustments, sepia, or grayscale filters from the <em>Picture</em> tab or <em>Format Picture</em> sidebar.</li><li><strong>Picture Frames &amp; Crop to Shape:</strong> Add a decorative gallery frame or mask the clipart into a circle, star, shield, or heart silhouette.</li></ul>'
                },
                {
                    id: 'wrapping',
                    title: 'Text Wrapping & Layering',
                    body: '<p>Combine clipart illustrations smoothly with surrounding body text:</p><ul><li><strong>Text Wrap:</strong> Right-click the clipart and choose <strong>Wrap Text</strong> (or use <strong>Arrange -> Wrap Text</strong> on the ribbon) to flow nearby text around it in Square, Tight, Through, or Top and Bottom styles.</li><li><strong>Layer Order:</strong> Use <em>Front</em>, <em>Forward</em>, <em>Backward</em>, and <em>Back</em> (or the <strong>Selection Pane</strong>) to stack clipart behind or above headings.</li></ul>'
                }
            ]
        },

        'emojis': {
            title: 'Emojis & Vector Icons Help',
            buttonTitle: 'Emojis & Vector Icons Help',
            topics: [
                {
                    id: 'overview',
                    title: 'Browsing & Searching Emojis',
                    body: '<p>The <strong>Emojis</strong> gallery lets you insert crisp vector emoji graphics anywhere on your publication canvas:</p><ul><li><strong>Keyword Search:</strong> Search by name, emotion, object, or category (e.g. <code>smile</code>, <code>heart</code>, <code>star</code>, <code>party</code>, <code>food</code>, <code>flag</code>).</li><li><strong>Categorized Sections:</strong> Scroll through organized sections including Smileys &amp; People, Animals &amp; Nature, Food &amp; Drink, Activities, Travel, Objects, and Symbols.</li></ul>'
                },
                {
                    id: 'inserting',
                    title: 'Inserting & Scaling on Canvas',
                    body: '<p>Emojis are placed as dedicated movable canvas elements:</p><ul><li><strong>Quick Insert:</strong> Click any emoji card and press <strong>OK</strong> (or double-click the card) to place it on the current page.</li><li><strong>Crisp Vector Rendering:</strong> Inserted emojis use high-resolution vector artwork so they stay sharp even when scaled up for poster headlines or badges.</li></ul>'
                },
                {
                    id: 'styling',
                    title: 'Rotation, Effects & Layering',
                    body: '<p>Treat emoji graphics like any illustration object on your page:</p><ul><li><strong>Free Rotation:</strong> Drag the top rotation handle (or open <em>Size &amp; Position</em>) to tilt emojis at playful angles around titles and callouts.</li><li><strong>Drop Shadows &amp; Filters:</strong> Use the <em>Format Picture</em> and <em>Drop Shadow</em> sidebars to add depth or color shifts.</li></ul>'
                }
            ]
        },

        'wordart-legacy': {
            title: 'WordArt Gallery (Legacy) Help',
            buttonTitle: 'WordArt Gallery (Legacy) Help',
            topics: [
                {
                    id: 'overview',
                    title: '200 Classic CSS & Vector Styles',
                    body: '<p><strong>WordArt Gallery (Legacy)</strong> offers 200 live CSS and vector typography styles inspired by classic desktop publishing suites:</p><ul><li><strong>Live Preview Grid:</strong> Type your headline in the top input box to preview your custom text across all 200 styles simultaneously.</li><li><strong>Quick Insertion:</strong> Click a style card and press <strong>OK</strong>, or <strong>double-click</strong> any card to drop it onto the page immediately.</li></ul>'
                },
                {
                    id: 'editing',
                    title: 'In-Place Text Editing & Fonts',
                    body: '<p>Legacy WordArt remains live editable text on the canvas:</p><ul><li><strong>Double-Click to Edit:</strong> Double-click any Legacy WordArt element on the page to edit its wording directly or highlight text to change its font family.</li><li><strong>Variable Font Support:</strong> Apply any Variable Font (`VF`) to Legacy WordArt and fine-tune weight, width, or optical size sliders.</li></ul>'
                },
                {
                    id: 'shaping',
                    title: 'Text Shapes, Shadows & Effects',
                    body: '<p>Open the <strong>Format WordArt</strong> sidebar or contextual ribbon tab to customize your headline:</p><ul><li><strong>Text Shapes:</strong> Curve your headline along an <em>Arch Up</em>, <em>Arch Down</em>, <em>Circle</em>, or <em>Wave</em> path.</li><li><strong>Color &amp; Drop Shadows:</strong> Adjust Hue Shift, Saturation, Transparency, Letter Spacing, and 3D Shadow X/Y offsets.</li></ul>'
                }
            ]
        },

        'wordart-beta': {
            title: 'Create WordArt (Beta) Help',
            buttonTitle: 'Create WordArt Help',
            topics: [
                {
                    id: 'overview',
                    title: '500 High-Resolution WordArt Styles',
                    body: '<p><strong>Create WordArt (Beta)</strong> renders your text into 500 rich 3D, metallic, neon, chrome, bevel, and textured display styles:</p><ul><li><strong>Live Style Rendering:</strong> Enter your text in the header input box to watch the gallery cards render your custom headline live.</li><li><strong>Insert to Canvas:</strong> Select your favorite style card and click <strong>OK</strong> (or double-click the card) to generate a high-resolution transparent WordArt graphic.</li></ul>'
                },
                {
                    id: 're-editing',
                    title: 'Editing Text & Changing Styles Later',
                    body: '<p>You can update your Beta WordArt wording or switch styles at any time after insertion:</p><ul><li><strong>Floating WordArt Toolbar:</strong> Click an existing Beta WordArt element on the page to reveal its floating action bar with <strong>Edit Text</strong> and <strong>Change Style</strong> buttons.</li><li><strong>Double-Click Re-Entry:</strong> Double-clicking the WordArt reopens the studio with your current text pre-filled.</li></ul>'
                },
                {
                    id: 'effects',
                    title: 'Scaling, Color Shifts & Print Quality',
                    body: '<p>Beta WordArt graphics are rendered on a high-DPI transparent canvas:</p><ul><li><strong>Color &amp; Shadow Tuning:</strong> Open <em>Format WordArt</em> to apply Hue Shift, Saturation, Brightness, and custom drop shadows.</li><li><strong>Print &amp; PDF Ready:</strong> High-resolution rasterization ensures crisp metallic and 3D bevel edges when printing or exporting to PDF.</li></ul>'
                }
            ]
        },

        'progress-bar': {
            title: 'Progress Bar Designer Help',
            buttonTitle: 'Progress Bar Designer Help',
            topics: [
                {
                    id: 'overview',
                    title: '71 Preset Styles & Categories',
                    body: '<p>The <strong>Progress Bar Designer</strong> creates crisp vector skill bars, completion meters, and infographic gauges for resumes, CVs, dashboards, and reports:</p><ul><li><strong>71 Built-In Styles:</strong> Filter presets across <em>Modern</em>, <em>Gradient</em>, <em>Striped</em>, <em>Segmented</em>, <em>Glass &amp; Neon</em>, <em>Minimal</em>, and <em>Corporate</em> categories.</li><li><strong>Live Preview Banner:</strong> Every adjustment updates the top preview bar in real time before you insert or apply changes.</li></ul>'
                },
                {
                    id: 'percentage',
                    title: 'Setting Percentage & Interactive Adjustment',
                    body: '<p>Adjust the completion percentage inside the modal or directly on the canvas:</p><ul><li><strong>Modal Slider:</strong> Drag the <strong>Percentage (0% - 100%)</strong> slider to set the initial fill level.</li><li><strong>On-Canvas Scroll &amp; Drag:</strong> After inserting a progress bar, hover over it and scroll your mouse wheel (or drag its fill handle) to adjust the percentage live on the page.</li><li><strong>Double-Click to Re-Edit:</strong> Double-click any progress bar on the canvas to reopen the full Progress Bar Designer.</li></ul>'
                },
                {
                    id: 'customization',
                    title: 'Colors, Height, Corner Radius & Labels',
                    body: '<p>Tailor every visual detail of your progress bar:</p><ul><li><strong>Fill, Track &amp; Label Colors:</strong> Pick quick color swatches or click the rainbow custom color button to open the full <em>Custom Color Picker</em>.</li><li><strong>Bar Height &amp; Shape:</strong> Choose bar thickness (<code>12px</code> to <code>44px</code>) and corner style (<em>Pill / Rounded</em>, <em>Soft</em>, or <em>Sharp Square</em>).</li><li><strong>Percentage Label Placement:</strong> Display the percentage <em>Inside Fill</em>, <em>Right End</em>, <em>Centered</em>, or <em>Hidden</em>.</li></ul>'
                }
            ]
        },

        'charts': {
            title: 'Charts & Graphs Studio Help',
            buttonTitle: 'Charts & Graphs Studio Help',
            topics: [
                {
                    id: 'types',
                    title: '9 Vector Chart & Graph Types',
                    body: '<p>The <strong>Charts &amp; Graphs Studio</strong> generates pure vector SVG data visualizations directly on your publication page:</p><ul><li><strong>9 Chart Formats:</strong> Switch instantly between <strong>Pie Chart</strong>, <strong>Donut Chart</strong>, <strong>Vertical Column</strong>, <strong>Horizontal Bar</strong>, <strong>Line Graph</strong>, <strong>Area Chart</strong>, <strong>Semi-Circle Gauge</strong>, <strong>Stacked Column</strong>, and <strong>Radar / Spider</strong> charts.</li><li><strong>Double-Click Re-Editing:</strong> Every chart stores its underlying dataset inside the element so you can double-click any chart on the canvas to edit values or switch chart types later.</li></ul>'
                },
                {
                    id: 'data',
                    title: 'Managing Data Rows & Paste CSV / TSV',
                    body: '<p>Build your dataset manually or import spreadsheet rows:</p><ul><li><strong>Add &amp; Remove Rows:</strong> Click <strong>+ Add Row</strong> to append new data points, edit the <em>Label</em> and numeric <em>Value</em>, or click the red trash icon to remove a row.</li><li><strong>Paste CSV / TSV:</strong> Click <strong>Paste CSV / TSV</strong> in the bottom-left corner to paste two-column comma- or tab-separated spreadsheet data directly into the chart.</li><li><strong>Per-Row Color Swatches:</strong> Click any row color swatch to assign a custom brand color to that series or slice.</li></ul>'
                },
                {
                    id: 'display',
                    title: 'Chart Title, Legend & Data Labels',
                    body: '<p>Configure how readers interpret your chart:</p><ul><li><strong>Chart Title:</strong> Enter a descriptive heading in the <strong>Chart Title</strong> input at the top of the studio.</li><li><strong>Show Legend &amp; Show Data Labels:</strong> Toggle the color key legend and on-chart percentage/value labels using the checkboxes above the data table.</li></ul>'
                }
            ]
        },

        'watermark': {
            title: 'Document Watermark Studio Help',
            buttonTitle: 'Document Watermark Studio Help',
            topics: [
                {
                    id: 'modes',
                    title: 'Presets, Custom Text & Image Logo Modes',
                    body: '<p>The <strong>Document Watermark Studio</strong> stamps non-intrusive background or foreground watermarks across your publication:</p><ul><li><strong>Presets Tab:</strong> Choose one-click standard stamps including <code>DRAFT</code>, <code>CONFIDENTIAL</code>, <code>SAMPLE</code>, <code>DO NOT COPY</code>, <code>URGENT</code>, <code>PAID STAMP</code>, <code>COPY</code>, <code>PROOF</code>, and repeating <code>SECURITY TILE</code>.</li><li><strong>Custom Text Tab:</strong> Type your own watermark wording and customize its font family, color, and stamp border.</li><li><strong>Image Logo Tab:</strong> Upload a company logo, crest, or emblem image to display as a translucent page watermark.</li></ul>'
                },
                {
                    id: 'layout',
                    title: 'Opacity / Density & Watermark Scale',
                    body: '<p>Fine-tune watermark visibility in the <strong>Live Page Preview</strong>:</p><ul><li><strong>Opacity / Density:</strong> Drag the opacity slider to keep background stamps subtle (e.g. <code>10% - 20%</code>) so body text above remains effortless to read.</li><li><strong>Watermark Scale:</strong> Scale the stamp from a compact badge (<code>50%</code>) up to full-page span (<code>150%+</code>).</li></ul>'
                },
                {
                    id: 'scope',
                    title: 'Pages to Apply & Layer Placement',
                    body: '<p>Control which pages receive the watermark and how it stacks with page content:</p><ul><li><strong>Pages to Apply:</strong> Apply to <strong>All Pages</strong>, <strong>Except Cover</strong> (skips Page 1), <strong>First Only</strong> (Page 1 only), or <strong>Current</strong> (active page only).</li><li><strong>Layer Placement:</strong> Choose <strong>Behind Content</strong> (classic background watermark) or <strong>Over Content</strong> (protective foreground stamp).</li></ul>'
                }
            ]
        },

        'advertisements': {
            title: 'Advertisement & Badge Studio Help',
            buttonTitle: 'Advertisement Badge Studio Help',
            topics: [
                {
                    id: 'presets',
                    title: '50 Vector Promotional Badges & Banners',
                    body: '<p>The <strong>Advertisement &amp; Promotional Badge Studio</strong> provides 50 pure-SVG retail bursts, seals, ribbons, price tags, and promotional banners:</p><ul><li><strong>Category Filters &amp; Search:</strong> Filter by <em>Starbursts</em>, <em>Ribbons</em>, <em>Seals &amp; Stamps</em>, <em>Tags &amp; Labels</em>, and <em>Banners</em>, or search by keyword.</li><li><strong>Double-Click Re-Editing:</strong> Double-click any inserted advertisement badge on the canvas to reopen the studio with all text, colors, and offsets preserved.</li></ul>'
                },
                {
                    id: 'text-typography',
                    title: 'Headline, Subtext & Color Palettes',
                    body: '<p>Customize your promotional message with live SVG previewing:</p><ul><li><strong>Primary Headline &amp; Subtext:</strong> Type your main offer (e.g. <code>50% OFF</code>, <code>GRAND OPENING</code>) and secondary subtext, and choose from bold display font families.</li><li><strong>Curated Palettes &amp; Custom Colors:</strong> Click any two-tone palette chip or use the <strong>Custom Solid</strong> picker to match your flyer color scheme.</li></ul>'
                },
                {
                    id: 'positioning',
                    title: 'Interactive Drag Positioning & Text Condensing',
                    body: '<p>Fit long headlines neatly inside angled ribbons, starbursts, or circular seals:</p><ul><li><strong>Drag inside Live Preview:</strong> Click and drag the text directly inside the Live Preview box to nudge its X/Y position, or click <strong>Reset Position</strong> to re-center.</li><li><strong>Line Gap &amp; Text Width:</strong> Use the <strong>Line Gap</strong> slider to tighten vertical spacing between headline and subtext, and the <strong>Text Width (50% - 140%)</strong> slider to condense wide headlines horizontally so they stay inside the badge border.</li></ul>'
                }
            ]
        },

        'coupons': {
            title: 'Coupons & Tear-Offs Help',
            buttonTitle: 'Coupons & Tear-Offs Help',
            topics: [
                {
                    id: 'templates',
                    title: '12 Ready-to-Print Coupon & Ticket Templates',
                    body: '<p>The <strong>Insert Coupon / Tear-off</strong> gallery includes 12 structured promotional vouchers and event tickets:</p><ul><li><strong>Included Designs:</strong> Choose from <em>Classic Scissors Cut-Out</em>, <em>Pull-Tab Tear-Off Flyer Strip</em>, <em>Buy One Get One (BOGO)</em>, <em>Gift Certificate</em>, <em>Flash Sale Code</em>, <em>Punch Loyalty Card</em>, <em>VIP Event Pass</em>, and <em>Numbered Raffle Ticket</em>.</li><li><strong>One-Click Placement:</strong> Click any template card to insert the complete dashed-border coupon onto your page.</li></ul>'
                },
                {
                    id: 'customizing',
                    title: 'Editing Offers, Expiration Dates & Barcodes',
                    body: '<p>Every inserted coupon is fully customizable on the canvas:</p><ul><li><strong>Edit Text In-Place:</strong> Click inside the coupon to update discount amounts, promo codes, terms &amp; conditions, and expiration dates.</li><li><strong>Add QR Codes or Logos:</strong> Pair your coupon with <em>Insert -&gt; QR Code</em> or <em>Business Info</em> to embed a scannable redemption link and store address.</li></ul>'
                },
                {
                    id: 'printing',
                    title: 'Multi-Up Sheet Printing',
                    body: '<p>Print multiple coupons, vouchers, or tickets on a single sheet of paper:</p><ul><li><strong>Card Sheet Multi-Up Print:</strong> When designing standalone coupons or tickets, use <em>File -&gt; Card Sheet</em> (or <em>Print Multiple Copies per Sheet</em>) to tile 8, 10, or 12 copies per page with optional trim crop marks.</li></ul>'
                }
            ]
        },

        'qr-code': {
            title: 'QR Code Studio Help',
            buttonTitle: 'QR Code Studio Help',
            topics: [
                {
                    id: 'encoding',
                    title: '100% Offline Vector SVG & 7 Content Types',
                    body: '<p>The <strong>QR Code Studio</strong> generates pure-vector ISO/IEC 18004 SVG QR codes completely offline with zero external servers:</p><ul><li><strong>7 Payload Builders:</strong> Switch between <strong>URL</strong>, <strong>Text</strong>, <strong>Wi-Fi</strong> (WPA/WEP/Open), <strong>vCard</strong> (contact card), <strong>Email</strong>, <strong>Phone</strong>, and <strong>SMS</strong> with full UTF-8 support for international characters.</li><li><strong>Razor-Sharp Vector Output:</strong> QR codes embed as native SVG so they stay crisp at any size in 384 DPI Print and Vector PDF export, or click <strong>Download SVG</strong> to save a standalone vector file.</li></ul>'
                },
                {
                    id: 'styling',
                    title: 'Colors, Gradients, Dot/Eye Styles & Scannability Meter',
                    body: '<p>Customize your QR code to match any flyer, brochure, or poster:</p><ul><li><strong>Presets, Colors &amp; Gradients:</strong> Pick from 6 designer presets, switch between Solid or 2-stop Linear Gradients, toggle <strong>Transparent Background</strong>, and choose from 5 dot styles (Square, Rounded, Dots, Classy, Diamond) and 4 corner eye styles.</li><li><strong>Live Scannability Meter:</strong> Checks exact WCAG contrast ratio and warns if colors are too light or inverted so every printed QR scans reliably.</li></ul>'
                },
                {
                    id: 'logo-frame-edit',
                    title: 'Center Logos, Scan-Me Frames & Double-Click Re-Editing',
                    body: '<p>Brand your QR code and update it anytime:</p><ul><li><strong>Center Logo &amp; Auto-H ECC:</strong> Add one of 10 built-in vector icons or upload a custom logo image. Error correction automatically upgrades to <strong>H (30%)</strong> with a clean padded safe zone so smartphones scan reliably.</li><li><strong>Frames &amp; Captions:</strong> Wrap your QR code in a <strong>Rounded Card</strong>, <strong>Circular Badge</strong>, <strong>Bottom/Top Banner</strong> (default <code>SCAN ME</code>), or <strong>Corner Brackets</strong>.</li><li><strong>Double-Click to Edit:</strong> Double-click any QR code on your page (including older legacy QR codes) to reopen QR Code Studio with all settings pre-populated and update it in place.</li></ul>'
                }
            ]
        },

        'tables': {
            title: 'Tables & Table Styles Help',
            buttonTitle: 'Tables & Table Styles Help',
            topics: [
                {
                    id: 'creating',
                    title: 'Inserting Custom & Styled Tables',
                    body: '<p>Open Publisher provides flexible tools for creating data tables, schedules, price lists, and calendars:</p><ul><li><strong>Insert Custom Table:</strong> Specify exact <em>Rows</em> and <em>Columns</em> (up to 50x20) to drop a clean grid onto your canvas.</li><li><strong>Styled Tables Gallery:</strong> Open <strong>Styled Tables</strong> to browse pre-designed table templates with coordinated header fills, alternating row banding, and typography.</li></ul>'
                },
                {
                    id: 'editing',
                    title: 'Rows, Columns, Merging & Cell Alignment',
                    body: '<p>Click inside any table cell to reveal the contextual <strong>Table Tools (Design &amp; Layout)</strong> tabs and right-click menu:</p><ul><li><strong>Row &amp; Column Management:</strong> Insert rows above/below, insert columns left/right, delete rows/columns, or distribute row heights and column widths evenly.</li><li><strong>Merge &amp; Split Cells:</strong> Highlight multiple cells and right-click to merge them into a spanning header banner, or split an existing cell.</li><li><strong>9-Point Cell Alignment &amp; Padding:</strong> Align cell text Top/Middle/Bottom and Left/Center/Right, and adjust cell padding margins.</li></ul>'
                },
                {
                    id: 'borders-conversion',
                    title: 'Table Borders & Convert Table to Text',
                    body: '<p>Fine-tune gridlines or convert tabular data into paragraphs:</p><ul><li><strong>Table Borders:</strong> Customize border thickness (<code>px</code>), line style (Solid, Dashed, Dotted, Double), and color across the entire table or selected cells.</li><li><strong>Convert Table to Text:</strong> Turn table rows into clean plain-text lines separated by <em>Tabs</em>, <em>Commas</em>, <em>Paragraphs</em>, or a custom delimiter.</li></ul>'
                }
            ]
        },

        'cell-borders': {
            title: 'Cell Borders Help',
            buttonTitle: 'Cell Borders Help',
            topics: [
                {
                    id: 'selecting-edges',
                    title: 'Selecting Edges & Multi-Cell Grids',
                    body: '<p>Select one or more cells in your table before opening the <strong>Borders</strong> menu or clicking <strong>Custom Borders...</strong>:</p><ul><li><strong>Hold Edge Buttons Down:</strong> Click <strong>Top</strong>, <strong>Bottom</strong>, <strong>Left</strong>, <strong>Right</strong>, <strong>Inside H</strong>, or <strong>Inside V</strong> (or click any edge line directly in the preview box) to hold one or more edges selected in teal.</li><li><strong>Inside Lines:</strong> When multiple cells are selected, <strong>Inside H</strong> and <strong>Inside V</strong> let you format interior gridlines independently from the outer perimeter.</li><li><strong>Release an Edge:</strong> Click a held-down edge again to deselect it while keeping its current border formatting.</li></ul>'
                },
                {
                    id: 'styling-borders',
                    title: 'Live Line Style, Width & Custom Color',
                    body: '<p>With one or more edges held down in the preview, any formatting change updates those selected edges immediately:</p><ul><li><strong>Line Style:</strong> Choose <em>Solid</em>, <em>Dashed</em>, <em>Dotted</em>, <em>Double</em>, or <em>None</em> to update all held-down edges right away.</li><li><strong>Width:</strong> Drag the slider or enter an exact pixel thickness from <code>0</code> to <code>12 px</code>.</li><li><strong>Custom Color Picker:</strong> Click the <strong>Color</strong> swatch button to open Open Publisher\'s full color studio, or click a quick palette circle.</li></ul>'
                },
                {
                    id: 'presets-borderless',
                    title: 'Quick Presets & Borderless Layout Tables',
                    body: '<p>Apply common border layouts in one click:</p><ul><li><strong>Preview Pills:</strong> Use <strong>None</strong>, <strong>Outside</strong>, or <strong>All</strong> above the preview box to set perimeter or full-grid borders at once.</li><li><strong>Ribbon Dropdown:</strong> The <strong>Borders</strong> menu applies <em>All</em>, <em>Outside</em>, <em>Inside</em>, <em>Top</em>, <em>Bottom</em>, <em>Left</em>, <em>Right</em>, or <em>No Border</em> using the ribbon\'s width and color.</li><li><strong>Borderless Tables:</strong> Clearing every cell edge marks the table as a clean borderless layout grid while keeping subtle editor guides visible while editing.</li></ul>'
                }
            ]
        },

        'business-info': {
            title: 'Business Information Manager Help',
            buttonTitle: 'Business Information Help',
            topics: [
                {
                    id: 'profile',
                    title: 'Storing Reusable Business Profile Fields',
                    body: '<p>The <strong>Edit Business Information</strong> dialog stores your organization or personal contact profile in local storage so you can drop consistent branding into any publication:</p><ul><li><strong>Saved Fields:</strong> Store your <em>Individual Name</em>, <em>Job Title / Position</em>, <em>Organization Name</em>, <em>Street Address</em>, <em>Phone / Fax / Email</em>, <em>Tagline / Motto</em>, and <em>Company Logo</em>.</li><li><strong>Persistent Across Projects:</strong> Once saved, your business details remain available across all new documents and templates.</li></ul>'
                },
                {
                    id: 'inserting',
                    title: 'Inserting Individual Fields vs. Composite Blocks',
                    body: '<p>Click <strong>Insert -&gt; Business Info</strong> on the ribbon to insert your saved information:</p><ul><li><strong>Single Fields:</strong> Drop just your Organization Name, Phone/Email, Address, Tagline, or Logo as a standalone element.</li><li><strong>Composite Layouts:</strong> Insert a complete pre-arranged <strong>Letterhead Header</strong>, <strong>Signature Block</strong>, or <strong>Business Card Layout</strong> with one click.</li></ul>'
                }
            ]
        },

        'symbols': {
            title: 'Symbols & Special Characters Help',
            buttonTitle: 'Insert Symbol Help',
            topics: [
                {
                    id: 'browsing',
                    title: 'Typography, Currency, Math & Accented Symbols',
                    body: '<p>The <strong>Insert Symbol</strong> dialog provides one-click access to special typographic characters that are not directly visible on a standard keyboard:</p><ul><li><strong>Symbol Categories:</strong> Includes typographic punctuation (<code>&copy;</code>, <code>&reg;</code>, <code>&trade;</code>, <code>&sect;</code>, <code>&para;</code>, <code>&bull;</code>, <code>&hellip;</code>), international currency symbols (<code>&euro;</code>, <code>&pound;</code>, <code>&yen;</code>, <code>&cent;</code>), mathematical operators (<code>&plusmn;</code>, <code>&times;</code>, <code>&divide;</code>, <code>&infin;</code>, <code>&ne;</code>), fractions, and arrows.</li></ul>'
                },
                {
                    id: 'inserting',
                    title: 'Inserting at Cursor vs. New Text Box',
                    body: '<p>Click any character tile in the symbol grid to insert it immediately:</p><ul><li><strong>Active Text Cursor:</strong> If you were editing a text box or table cell before opening the dialog, the symbol is inserted directly at your caret position.</li><li><strong>Standalone Insertion:</strong> If no text box is active, Open Publisher automatically creates a new text box containing the selected symbol.</li></ul>'
                }
            ]
        },

        'ai-studio': {
            title: 'OpenPublisher AI Studio Help',
            buttonTitle: 'OpenPublisher AI Studio Help',
            topics: [
                {
                    id: 'layout-tab',
                    title: 'Tab 1: Page Layout & Command Assistant',
                    body: '<p>The <strong>Page Layout</strong> tab turns natural-language descriptions into complete multi-element desktop publishing layouts or executes app commands:</p><ul><li><strong>Full Page Generation:</strong> Describe a flyer, poster, menu, certificate, or newsletter (or click a <em>Quick ideas</em> chip) to generate coordinated headings, styled text boxes, badges, tables, and backgrounds.</li><li><strong>Clear vs. Append:</strong> Enable <em>Clear current page elements before generating layout</em> to start fresh, or leave it unchecked to add elements to your current page.</li></ul>'
                },
                {
                    id: 'image-tab',
                    title: 'Tab 2: AI Image Generator (FLUX.1 Photos & Art)',
                    body: '<p>The <strong>AI Image (Photo &amp; Art)</strong> tab generates high-resolution photographic and artistic raster visuals:</p><ul><li><strong>Style Presets:</strong> Enhance your prompt with one-click style chips such as <em>Photorealistic</em>, <em>Watercolor</em>, <em>3D Render</em>, <em>Vintage Poster</em>, or <em>Cinematic</em>.</li><li><strong>Placement &amp; Auto-Cutout:</strong> Choose <strong>Insert as Canvas Picture</strong> (with optional <strong>Transparent background</strong> auto-cutout for stickers and isolated subjects) or <strong>Set as Page Background</strong>.</li></ul>'
                },
                {
                    id: 'vector-tab',
                    title: 'Tab 3: AI Vector (Razor-Sharp Editable SVG)',
                    body: '<p>The <strong>AI Vector (Crisp SVG)</strong> tab generates scalable mathematical vector graphics with transparent backgrounds:</p><ul><li><strong>Infinite Print Sharpness:</strong> SVG graphics never pixelate at any zoom level or print size, making them ideal for logos, icons, clipart, emblems, and flat illustrations.</li><li><strong>Recolorable Paths:</strong> After inserting an AI Vector, select it and open <strong>CSS Colors &amp; Style</strong> to recolor individual vector shapes and gradients.</li></ul>'
                },
                {
                    id: 'shortcuts-undo',
                    title: 'Prompt Tips, Keyboard Shortcuts & 1-Click Undo',
                    body: '<p>Work faster inside OpenPublisher AI Studio:</p><ul><li><strong>Keyboard Shortcut:</strong> Press <code>Ctrl + Enter</code> (or <code>Cmd + Enter</code> on Mac) inside any prompt box to start generation immediately.</li><li><strong>1-Click Undo AI Action:</strong> After any generation, click the <strong>Undo AI Action</strong> button in the bottom-left corner of the studio (or press <code>Ctrl + Z</code>) to revert the entire AI step cleanly.</li></ul>'
                }
            ]
        },

        'picture-frame': {
            title: 'Picture Frame & Borders Studio Help',
            buttonTitle: 'Picture Frame & Borders Help',
            topics: [
                {
                    id: 'styles',
                    title: 'Gallery, Wood, Gold & Artistic Frame Presets',
                    body: '<p>The <strong>Picture Frame &amp; Borders</strong> studio surrounds any selected photo or clipart illustration with realistic framing:</p><ul><li><strong>Preset Materials:</strong> Choose from <em>Classic Dark Wood</em>, <em>Ornate Gold Leaf</em>, <em>Brushed Silver</em>, <em>Modern Matte Black</em>, <em>White Gallery</em>, <em>Vintage Bronze</em>, <em>Polaroid Instant</em>, and <em>Postage Stamp</em> frames.</li><li><strong>Live Thumbnail Preview:</strong> Preview your actual selected photo inside the frame as you adjust sliders.</li></ul>'
                },
                {
                    id: 'controls',
                    title: 'Frame Width, Passe-Partout Mat & 3D Shadow',
                    body: '<p>Customize frame proportions and museum mounting:</p><ul><li><strong>Frame Rail Width:</strong> Drag the thickness slider to scale the outer molding from a slim border to a deep gallery frame.</li><li><strong>Inner Mat (Passe-Partout):</strong> Add an inner bevel matboard around your picture and pick a custom mat color (ivory, white, charcoal, or brand accent).</li><li><strong>3D Wall Drop Shadow &amp; Fit Mode:</strong> Toggle realistic wall depth shadow and choose whether the frame expands <em>Outside</em> or insets <em>Inside</em> the picture bounds.</li></ul>'
                }
            ]
        },

        'format-object': {
            title: 'Format Text Box & Shape Properties Help',
            buttonTitle: 'Format Object Properties Help',
            topics: [
                {
                    id: 'fills',
                    title: 'Solid, Gradient, Pattern & Picture Fills',
                    body: '<p>The <strong>Format Text Box / Format Properties</strong> dialog controls the interior background and opacity of any selected text box or shape:</p><ul><li><strong>Fill Types:</strong> Choose <strong>No Fill (Transparent)</strong>, <strong>Solid Color</strong>, <strong>Two-Color Gradient</strong> (Linear or Radial), <strong>Geometric Pattern</strong>, or <strong>Picture Texture Fill</strong>.</li><li><strong>Fill &amp; Element Opacity:</strong> Adjust background fill transparency independently so underlying page artwork shows through while keeping text 100% crisp.</li></ul>'
                },
                {
                    id: 'borders',
                    title: 'Border Style, Thickness, Radius & Effects',
                    body: '<p>Customize the outline and container geometry:</p><ul><li><strong>Border Line:</strong> Pick border color, line style (<code>Solid</code>, <code>Dashed</code>, <code>Dotted</code>, <code>Double</code>, <code>Groove</code>), and stroke width in pixels.</li><li><strong>Rounded Corners &amp; Padding:</strong> Set corner radius (<code>px</code>) for rounded cards and adjust internal text padding margins.</li><li><strong>Apply Button:</strong> Click <strong>Apply</strong> to preview your changes live on the canvas without closing the dialog.</li></ul>'
                }
            ]
        },

        'format-background': {
            title: 'Format Page Background Help',
            buttonTitle: 'Format Background Help',
            topics: [
                {
                    id: 'background-types',
                    title: 'Solid Color, Gradient & Image (Base64) Backgrounds',
                    body: '<p>The <strong>Format Background</strong> dialog customizes the paper background of your active page:</p><ul><li><strong>Solid Color:</strong> Click the color swatch to pick any exact hex/RGB paper tint using the <em>Custom Color Picker</em>.</li><li><strong>Two-Stop Gradient:</strong> Blend between <em>Color 1</em> and <em>Color 2</em> across <strong>Top to Bottom</strong>, <strong>Left to Right</strong>, <strong>Diagonal (135 deg)</strong>, or <strong>Radial</strong> directions.</li><li><strong>Use Image (Base64):</strong> Choose a PNG, JPG, WebP, SVG, or TIFF image and pick a fit mode (<strong>Cover</strong>, <strong>Contain</strong>, <strong>Stretch</strong>, or <strong>Tile</strong>). The image is embedded directly inside your <code>.opub</code> file so it travels offline and deduplicates automatically across multi-page saves.</li></ul>'
                },
                {
                    id: 'theme-studio',
                    title: 'Advanced Textures & Theme Studio',
                    body: '<p>For patterned paper textures, parchment, geometric backdrops, or multi-page background themes:</p><ul><li><strong>Page Design -&gt; Page Background:</strong> Open the <em>Page Design</em> ribbon tab to browse rich textured backgrounds and adjust Saturation, Brightness, Contrast, Hue Shift, and Pattern Zoom in the <strong>Theme Studio</strong>.</li></ul>'
                }
            ]
        },

        'css-color-studio': {
            title: 'CSS Color, Gradient & Theme Studio Help',
            buttonTitle: 'CSS Color & Gradient Studio Help',
            topics: [
                {
                    id: 'detected-colors',
                    title: 'Recoloring Detected Element & SVG Colors',
                    body: '<p>The <strong>CSS Color, Gradient &amp; Theme Studio</strong> inspects the selected canvas element (including complex multi-layer SVGs, Page Parts, and template blocks) and lists every distinct color slot found:</p><ul><li><strong>1-to-1 Color Mapping:</strong> Click any detected color swatch to replace that specific color across all matching fills, strokes, borders, and text inside the selected element.</li></ul>'
                },
                {
                    id: 'gradients-themes',
                    title: 'Custom Gradients & Preset Color Harmonies',
                    body: '<p>Apply multi-stop gradients or coordinated color harmonies:</p><ul><li><strong>Gradient Builder:</strong> Construct custom linear or radial gradients with adjustable angle and color stops.</li><li><strong>Quick Theme Palettes:</strong> Click a curated theme palette chip to re-map all colors in the selected element simultaneously while preserving contrast ratios.</li></ul>'
                }
            ]
        },

        'line-spacing': {
            title: 'Line Spacing & Paragraph Options Help',
            buttonTitle: 'Line Spacing Options Help',
            topics: [
                {
                    id: 'line-height',
                    title: 'Line Height & Paragraph Spacing',
                    body: '<p>The <strong>Line Spacing Options</strong> dialog gives you typographic control over vertical rhythm inside text boxes:</p><ul><li><strong>Line Spacing (Multiplier):</strong> Choose standard presets (<code>1.0 Single</code>, <code>1.15</code>, <code>1.5</code>, <code>2.0 Double</code>) or dial in a custom decimal multiplier.</li><li><strong>Space Before &amp; After Paragraphs:</strong> Add clean vertical padding (in points/pixels) above or below paragraphs without inserting extra blank lines.</li></ul>'
                },
                {
                    id: 'letter-spacing',
                    title: 'Character Tracking & Letter Spacing',
                    body: '<p>Adjust horizontal character density:</p><ul><li><strong>Letter Spacing:</strong> Tighten tracking slightly for large display headlines or expand letter spacing for uppercase subheadings and captions.</li></ul>'
                }
            ]
        },

        'tabs': {
            title: 'Tab Stops & Leaders Help',
            buttonTitle: 'Tabs & Tab Leaders Help',
            topics: [
                {
                    id: 'tab-stops',
                    title: 'Setting Custom Tab Stop Positions & Alignment',
                    body: '<p>The <strong>Tabs</strong> dialog configures horizontal tab stops for menus, price lists, programs, and structured columns inside text boxes:</p><ul><li><strong>Tab Stop Position:</strong> Enter a measurement along the horizontal ruler and choose <strong>Left</strong>, <strong>Center</strong>, <strong>Right</strong>, or <strong>Decimal</strong> alignment.</li></ul>'
                },
                {
                    id: 'leaders',
                    title: 'Dot, Dash & Underline Tab Leaders',
                    body: '<p>Connect left-aligned labels to right-aligned prices or page numbers automatically:</p><ul><li><strong>Leader Styles:</strong> Select <strong>None</strong>, <strong>Dots ( . . . . . )</strong>, <strong>Dashes ( - - - - - )</strong>, or <strong>Solid Underline ( _____ )</strong> to fill the horizontal tab span cleanly.</li></ul>'
                }
            ]
        },

        'text-columns': {
            title: 'Text Columns & Linked Text Flow Help',
            buttonTitle: 'Text Columns & Flow Help',
            topics: [
                {
                    id: 'columns',
                    title: 'Multi-Column Text Boxes (1 to 12 Columns)',
                    body: '<p>Divide a single text box into newspaper-style columns, just like Microsoft Publisher:</p><ul><li><strong>Quick Menu:</strong> Select a text box, open <em>Text Box Tools</em>, and click <strong>Columns</strong> to choose <em>One Column</em>, <em>Two Columns</em>, or <em>Three Columns</em>. Choose <em>More Columns...</em> (also in the right-click menu) for up to 12 columns.</li><li><strong>Live Preview:</strong> The Text Columns dialog shows a wireframe preview of the column count, spacing, and divider line before you click OK.</li></ul>'
                },
                {
                    id: 'flow-spacing',
                    title: 'Column Flow, Spacing & Divider Lines',
                    body: '<ul><li><strong>Fill sequentially (Publisher):</strong> Text fills column 1 from top to bottom before continuing into column 2, and so on. This is the default.</li><li><strong>Balance columns:</strong> Text is spread evenly so every column ends at about the same height.</li><li><strong>Spacing:</strong> Set the gutter between columns in your document units (cm, mm, in, or px).</li><li><strong>Line between columns:</strong> Add a solid, dashed, or dotted divider with your own width and color.</li></ul>'
                },
                {
                    id: 'linked-flow',
                    title: 'Linked Text Boxes & Story Overflow',
                    body: '<p>Chain multiple text boxes across the same page or across different pages:</p><ul><li><strong>Create Text Link:</strong> When a text box overflows, click its bottom-right overflow indicator (or use <em>Text Box Tools -&gt; Create Link</em>) and click another text box to pour overflowing text into it automatically.</li><li><strong>Columns and Links:</strong> Multi-column boxes can be linked too. Linked boxes always fill sequentially, so text runs through every column of one box before pouring into the next linked box.</li><li><strong>Deleting Linked Boxes:</strong> When deleting a linked box, Open Publisher lets you preserve its text inside the remaining story chain.</li></ul>'
                },
                {
                    id: 'print-export',
                    title: 'Printing, Export & Limits',
                    body: '<p>Multi-column layout is kept everywhere:</p><ul><li><strong>Print / PDF and Images:</strong> Column boxes are pre-rendered at high resolution so printed pages, exported images, and Save as Picture match the canvas.</li><li><strong>Export HTML:</strong> Columns stay live, selectable text in the exported page.</li><li><strong>Limits:</strong> Vertical alignment (Top, Middle, Bottom) is only available for single-column boxes, and text wrapping around pictures is skipped inside multi-column boxes.</li></ul>'
                }
            ]
        },

        'crop-rotation': {
            title: 'Crop to Shape & Exact Rotation Help',
            buttonTitle: 'Crop & Rotation Help',
            topics: [
                {
                    id: 'crop-shape',
                    title: 'Masking Pictures with Crop to Shape',
                    body: '<p><strong>Crop to Shape</strong> clips any selected photograph or illustration into a clean geometric vector silhouette:</p><ul><li><strong>Available Silhouettes:</strong> Mask images into a <em>Circle / Oval</em>, <em>Rounded Rectangle</em>, <em>Diamond</em>, <em>Triangle</em>, <em>Hexagon</em>, <em>Octagon</em>, <em>Star</em>, <em>Heart</em>, or <em>Arrow</em>, or choose <em>Reset (Rectangle)</em> to restore the full unclipped frame.</li></ul>'
                },
                {
                    id: 'rotation',
                    title: 'Numerical Exact Rotation',
                    body: '<p>The <strong>Exact Rotation</strong> dialog rotates the selected element to a precise angle in degrees (<code>-360 deg</code> to <code>360 deg</code>):</p><ul><li><strong>Precision Layout:</strong> Ideal for matching angled banners, diagonal text labels, or resetting an element back to exactly <code>0 deg</code>. For full X/Y coordinates and W/H dimensions, use <strong>Size &amp; Position</strong>.</li></ul>'
                }
            ]
        },

        'page-setup': {
            title: 'Page Setup & Document Dimensions Help',
            buttonTitle: 'Page Setup & Resize Help',
            topics: [
                {
                    id: 'paper-sizes',
                    title: 'Standard Paper Formats & Presets',
                    body: '<p>The <strong>New Document / Resize Document</strong> dialog configures your publication canvas size and orientation:</p><ul><li><strong>Standard Print Presets:</strong> Choose from <em>A3</em>, <em>A4</em>, <em>A5</em>, <em>US Letter</em>, <em>US Legal</em>, <em>Tabloid (11x17")</em>, <em>Business Card (3.5x2")</em>, <em>Postcard (6x4")</em>, <em>Greeting Card</em>, and social/web formats.</li><li><strong>Orientation:</strong> Toggle between <strong>Portrait</strong> and <strong>Landscape</strong> at any time.</li></ul>'
                },
                {
                    id: 'custom-dpi',
                    title: 'Custom Dimensions, Units & Print DPI',
                    body: '<p>Define exact custom paper measurements:</p><ul><li><strong>Measurement Units:</strong> Enter dimensions in <em>Millimeters (mm)</em>, <em>Centimeters (cm)</em>, <em>Inches (in)</em>, or <em>Pixels (px)</em>.</li><li><strong>Resolution (DPI):</strong> Configure canvas scaling and print export quality across <code>96 DPI</code> (Screen), <code>150 DPI</code> (Draft Print), or <code>300 DPI</code> (Commercial High-Res Print).</li></ul>'
                }
            ]
        },

        'margins-guides': {
            title: 'Margins, Grid & Baseline Guides Help',
            buttonTitle: 'Margins & Guides Help',
            topics: [
                {
                    id: 'margins',
                    title: 'Custom Page Margins (Top, Bottom, Left, Right)',
                    body: '<p>The <strong>Custom Margins</strong> dialog defines the printable safe area inside your page edges:</p><ul><li><strong>Independent Sides:</strong> Set exact Top, Bottom, Left, and Right margin distances in your active ruler unit.</li><li><strong>Visual Margin Guides:</strong> Margin boundaries appear on screen as non-printing guide lines and work seamlessly with <em>Snap To -&gt; Guides</em>.</li></ul>'
                },
                {
                    id: 'grid-baselines',
                    title: 'Grid Intervals & Typography Baseline Guides',
                    body: '<p>The <strong>Grid and Baseline Guides</strong> dialog configures underlying layout grids:</p><ul><li><strong>Grid Spacing:</strong> Set horizontal and vertical grid intervals for modular column and card alignment.</li><li><strong>Baseline Guides:</strong> Configure horizontal baseline intervals and offsets so multi-column body text aligns across adjacent frames.</li></ul>'
                }
            ]
        },

        'card-sheet': {
            title: 'Multi-Up Card Sheet Printing Help',
            buttonTitle: 'Card Sheet Printing Help',
            topics: [
                {
                    id: 'multi-up',
                    title: 'Tiling Business Cards, Tickets & Labels per Sheet',
                    body: '<p>The <strong>Print Multiple Copies per Sheet</strong> (Card Sheet) studio tiles small-format publications (such as Business Cards, Coupons, Name Tags, or Tickets) onto a full sheet of paper:</p><ul><li><strong>Sheet Presets:</strong> Choose <strong>10-Up (2 x 5 Standard Business Card)</strong>, <strong>12-Up (2 x 6 or 3 x 4)</strong>, <strong>8-Up (2 x 4)</strong>, or define a <strong>Custom Columns x Rows</strong> grid.</li><li><strong>Target Paper Size:</strong> Output onto standard <strong>A4</strong> or <strong>US Letter</strong> sheets.</li></ul>'
                },
                {
                    id: 'crop-duplex',
                    title: 'Crop Trim Marks & Front/Back Duplex Alignment',
                    body: '<p>Prepare sheets for accurate guillotine or craft-knife trimming:</p><ul><li><strong>Print Cut / Crop Marks:</strong> Adds corner trim ticks around the outer perimeter of the tiled grid without drawing lines across the card artwork.</li><li><strong>Duplex (2-Sided) Support:</strong> Automatically mirrors back-side column placement on 2-page card designs so front and back register accurately when printed double-sided.</li></ul>'
                }
            ]
        },

        'export-template': {
            title: 'Export Template Package Help',
            buttonTitle: 'Export Template Package Help',
            topics: [
                {
                    id: 'metadata',
                    title: 'Template Title, Category & Author Metadata',
                    body: '<p>The <strong>Export Template Package</strong> studio packages your current publication as a reusable template with rich gallery metadata:</p><ul><li><strong>Template Details:</strong> Specify the <em>Template Name</em>, target <em>Category</em> (Flyer, Brochure, Newsletter, Business Card, Resume, etc.), and optional description or author credit.</li></ul>'
                },
                {
                    id: 'thumbnail',
                    title: 'Live Page Thumbnail & Package Export',
                    body: '<p>Open Publisher automatically captures a high-resolution preview thumbnail of your active page:</p><ul><li><strong>Export Package:</strong> Click <strong>Export Package</strong> to download the template bundle ready for local reuse or submission to the Open Publisher template repository.</li></ul>'
                }
            ]
        },

        'export-html-image': {
            title: 'Export as HTML, Image & Save As Help',
            buttonTitle: 'Export & Save Options Help',
            topics: [
                {
                    id: 'html-export',
                    title: 'Advanced HTML & Web Export',
                    body: '<p><strong>Advanced HTML Export</strong> converts your publication into a self-contained web document:</p><ul><li><strong>Standalone vs. Offline Assets:</strong> Choose whether to link Google Fonts and web assets or embed fonts and images inline for 100% offline viewing in any browser.</li><li><strong>Responsive &amp; Print Styles:</strong> Preserves exact page dimensions, variable font axes, and vector SVG graphics.</li></ul>'
                },
                {
                    id: 'image-export',
                    title: 'High-Resolution Image Export (PNG, JPEG, WebP)',
                    body: '<p><strong>Export as Image</strong> rasterizes your active page or all pages into crisp image files:</p><ul><li><strong>Formats &amp; Quality:</strong> Choose lossless <strong>PNG</strong>, high-efficiency <strong>WebP</strong>, or <strong>JPEG</strong> with customizable resolution scaling (1x, 2x, or 300 DPI print quality).</li></ul>'
                },
                {
                    id: 'save-as',
                    title: 'Saving .opub Project Files',
                    body: '<p><strong>Save As</strong> downloads your complete editable project as an <code>.opub</code> file:</p><ul><li><strong>100% Editable State:</strong> Preserves all pages, master pages, custom uploaded variable fonts, puzzle configurations, table styles, and metadata.</li></ul>'
                }
            ]
        },

        'protect-document': {
            title: 'Protect Document (Encryption) Help',
            buttonTitle: 'Protect Document Help',
            topics: [
                {
                    id: 'encryption',
                    title: 'Password-Protecting .opub Publications',
                    body: '<p>The <strong>Protect Document</strong> dialog secures your saved <code>.opub</code> publication files with strong browser-native encryption:</p><ul><li><strong>Set or Update Password:</strong> Enter a password and confirm it. The next time you save your project, its contents are encrypted so a password is required to open the file.</li><li><strong>Remove Protection:</strong> Leave the password fields blank (or click remove protection) and re-save to return the document to an unencrypted file.</li></ul>'
                },
                {
                    id: 'decryption',
                    title: 'Opening a Protected Document',
                    body: '<p>When opening an encrypted <code>.opub</code> file, the <strong>Protected Document</strong> prompt asks for your password:</p><ul><li><strong>Zero Server Uploads:</strong> All encryption and decryption happen 100% locally on your device inside your browser.</li></ul>'
                }
            ]
        },

        'document-info': {
            title: 'Document Info, Design Checker & Inspector Help',
            buttonTitle: 'Document Info & Preflight Help',
            topics: [
                {
                    id: 'info-checker',
                    title: 'All-Page Design Checker (Preflight Sidebar)',
                    body: '<p>Launch the live <strong>Design Checker</strong> sidebar from <strong>Review -&gt; Inspect</strong> or <strong>File -&gt; Info</strong> to preflight every page before printing or exporting:</p><ul><li><strong>Text Overflow:</strong> Checks text boxes (skipping non-terminal linked flow frames), text inside Parametric AutoShapes, and table cells across all pages.</li><li><strong>Print Image DPI &amp; Broken Images:</strong> Computes effective print DPI for raster photos (skipping vector SVGs), flags broken images separately, and warns below 150 DPI.</li><li><strong>Page Edge Clipping &amp; Scratch Area:</strong> Separates elements partially clipped past page edges from items parked in the off-page scratch area, with non-destructive <strong>Locate</strong> and <strong>Ignore</strong> controls.</li></ul>'
                },
                {
                    id: 'properties-inspector',
                    title: 'Document Properties, Accessibility & Privacy Inspector',
                    body: '<p>Inspect accessibility and scrub hidden metadata before sharing:</p><ul><li><strong>Accessibility Checker:</strong> Scans all pages for missing Alt Text (images and charts), WCAG 2.1 color contrast (normal and large text) with smart black/white auto-fix, and visual reading-order heading hierarchy.</li><li><strong>Document Inspector:</strong> Finds and safely removes document properties, off-canvas items, and empty text boxes with full Undo/Redo support.</li></ul>'
                }
            ]
        },

        'writers-suite': {
            title: "Review Tab, Writing Analyzer & Proofing Help",
            buttonTitle: "Writer's Suite & Proofing Help",
            topics: [
                {
                    id: 'word-count',
                    title: 'Word Count, Proofing & Thesaurus',
                    body: '<p>The <strong>Review -&gt; Proofing</strong> group keeps everyday copyediting fast and distraction-free:</p><ul><li><strong>Spelling &amp; Proofing Options:</strong> Toggle live spelling and grammar underlines directly from the ribbon (with automatic native browser fallback for Arabic and non-English text), or open <strong>Proofing</strong> to manage your custom dictionary, grammar rules, and AutoCorrect shortcuts.</li><li><strong>Multi-Scope Word Count:</strong> View Unicode-aware word, character, paragraph, and line counts side by side for your <em>Selection</em> (including tables, groups, and AutoShape text), <em>Current Page</em>, and <em>All Pages</em>.</li><li><strong>Thesaurus:</strong> Look up synonyms and click any chip to replace your highlighted word in place with full Undo support.</li></ul>'
                },
                {
                    id: 'readability-style',
                    title: 'Unified Writing Analyzer Sidebar',
                    body: '<p>Click any button in <strong>Review -&gt; Analysis Suite</strong> (<em>Readability</em>, <em>Style</em>, <em>Tone</em>, <em>Keywords</em>, or <em>Statistics</em>) to open the live <strong>Writing Analyzer</strong> sidebar:</p><ul><li><strong>Flexible Scope:</strong> Switch seamlessly between <em>Selection</em>, <em>Page</em>, and <em>All Pages</em> at the top of the panel.</li><li><strong>Readability &amp; Style:</strong> Measures Flesch-Kincaid Grade, reading and speaking time, sentence cadence, conciseness, passive voice, and complex words with one-click <strong>Locate</strong> buttons.</li><li><strong>Tone, Keywords &amp; Statistics:</strong> Tracks tone markers, sentiment polarity, Unicode-aware keyword density (with English and Arabic stop-word filtering), word echoes, and detailed text metrics.</li></ul>'
                }
            ]
        },

        'options': {
            title: 'Open Publisher Options Help',
            buttonTitle: 'Application Options Help',
            topics: [
                {
                    id: 'general-display',
                    title: 'General, Display & Classic Publisher Cursors',
                    body: '<p>The <strong>Options</strong> dialog configures global workspace preferences across Open Publisher:</p><ul><li><strong>Units &amp; Rulers:</strong> Choose default measurement units (Millimeters, Centimeters, Inches, or Pixels) and ruler subdivisions.</li><li><strong>Classic Drag Cursors:</strong> Toggle classic desktop-publishing move-truck and crosshair cursors, scratch area visibility, and UI theme accents.</li><li><strong>Default Font:</strong> Choose a global default Font Family and Font Size in General Options. It is saved in local storage and applied automatically to newly created documents and new text boxes unless overridden by a Page Design Font Scheme.</li></ul>'
                },
                {
                    id: 'save-proofing-ribbon',
                    title: 'Save/Recovery, Proofing & Customize Ribbon',
                    body: '<p>Tailor auto-save behavior, spellcheck, and ribbon layout:</p><ul><li><strong>Auto-Save &amp; Local Recovery:</strong> Configure automatic browser local-storage snapshots so work is recoverable after an accidental tab close or power cut.</li><li><strong>Proofing &amp; Customize Ribbon:</strong> Toggle live spellcheck underlines and show or hide individual ribbon tabs and command groups.</li></ul>'
                }
            ]
        },

        'font-schemes': {
            title: 'Document Font Schemes Help',
            buttonTitle: 'Font Schemes Help',
            topics: [
                {
                    id: 'paired-typography',
                    title: 'Choosing & Applying Font Schemes',
                    body: '<p><strong>Font Schemes</strong> give your whole publication consistent Heading and Body typography with one click:</p><ol><li>Open the <strong>Page Design</strong> tab on the ribbon and click <strong>Font Schemes</strong>.</li><li>Browse the paired font previews (each pair shows a <em>Heading Font / Body Font</em> sample).</li><li>Click any scheme to set it as the active document font pair for new text boxes and headings.</li></ol><p><strong>Updating existing text:</strong> Tick <strong>Apply to existing text</strong> at the top of the menu before choosing a scheme (or click <em>Apply Active Scheme to All Text Boxes</em> at the bottom) to restyle text boxes already on your pages.</p>'
                },
                {
                    id: 'custom-and-default-font',
                    title: 'Custom Font Schemes & Default Font',
                    body: '<p><strong>Custom Font Scheme:</strong> Choose <strong>Custom Font Scheme...</strong> at the bottom of the Font Schemes menu to name your own pair and pick any installed or web font for Headings and Body text.</p><ul><li><strong>Saving with your file:</strong> Active Font Schemes save inside <code>.opub</code> project files and restore automatically when reopened.</li><li><strong>Resetting to your Default Font:</strong> Click <em>Use Global Default</em> in the Font Schemes menu, or set your preferred global Family and Size under <em>File -&gt; Options -&gt; General -&gt; Default Font</em>.</li></ul>'
                }
            ]
        },

        'master-header-footer': {
            title: 'Master Page, Headers & Footers Help',
            buttonTitle: 'Master Page Help',
            topics: [
                {
                    id: 'master-yellow-tint',
                    title: 'Master Page & Yellow Page Tint',
                    body: '<p>The <strong>Master Page</strong> is a shared background template layer. Anything placed on the Master Page (headers, footers, page numbers, borders, or logos) repeats automatically on document pages.</p><ul><li><strong>Why does the page turn light yellow?</strong> While editing the Master Page, Open Publisher adds a soft cream-yellow tint to the canvas, dashed margin outlines, and a top <strong>Editing Master Page</strong> bar so you always know you are editing the shared template instead of normal page content.</li><li><strong>Strictly editor-only:</strong> The yellow tint, dashed boxes, labels, and top bar are editing guides only. Normal pages stay crisp white, and your yellow guides never appear in Print Preview, Desktop Print, or exported PDF/HTML files.</li></ul>'
                },
                {
                    id: 'editing-headers',
                    title: 'Headers (Top Margin)',
                    body: '<p>Follow these steps to add or edit a repeating <strong>Header</strong> at the top of your pages:</p><ol><li><strong>Enter Master Page:</strong> Click <strong>Header &amp; Footer</strong> on the <em>Insert</em> or <em>Page Design</em> ribbon tab, or double-click near the top margin of any page.</li><li><strong>Type directly inside the Header box:</strong> The top header box is anchored inside the printable top margin and spans between your left and right margins so it stays aligned cleanly across every page and cannot be accidentally dragged into the body.</li><li><strong>Select &amp; style text:</strong> Click and drag, double-click a word, or triple-click a line to select text without popups. Use the <strong>Home</strong> tab for Left, Center, or Right alignment, Font Family, Font Size, Color, Bold, Italic, Underline, and Line Spacing.</li></ol>'
                },
                {
                    id: 'editing-footers',
                    title: 'Footers (Bottom Margin)',
                    body: '<p>Follow these steps to add or edit a repeating <strong>Footer</strong> at the bottom of your pages:</p><ol><li><strong>Jump to Footer:</strong> Double-click near the bottom edge of a page, or click <strong>Header &amp; Footer</strong> and then click <strong>Go to Footer</strong> on the contextual <em>Header &amp; Footer Tools</em> tab.</li><li><strong>Edit inside the locked Footer margin zone:</strong> Like the Header, the Footer stays neatly anchored along the bottom margin and automatically widens or narrows whenever you change paper size or margins in <em>Page Design</em>.</li><li><strong>Format freely:</strong> Switch between Left, Center, Right, or 3-Zone alignment and style fonts or sizes using either the contextual tab or the <strong>Home</strong> tab.</li></ol>'
                },
                {
                    id: 'three-zone-bar',
                    title: '3-Zone Layout (Left, Center, Right)',
                    body: '<p>For newsletters, reports, and booklets where you want text on the left, middle, and right on the exact same line (for example: Title on the left, Date in the center, Page Number on the right):</p><ol><li>Click inside a Header or Footer box on the Master Page.</li><li>Press the <strong>Tab</strong> key on your keyboard, or click <strong>3-Zone</strong> in the <em>Header &amp; Footer Tools</em> tab.</li><li>The box splits into three independent zones: <strong>Left</strong> (left-aligned), <strong>Center</strong> (centered), and <strong>Right</strong> (right-aligned).</li><li>Press <strong>Tab</strong> or <strong>Shift+Tab</strong> (or click each zone directly) to move between zones without overwriting text in neighboring cells.</li></ol>'
                },
                {
                    id: 'dynamic-page-numbers',
                    title: 'Dynamic Page Numbers & Dates',
                    body: '<p>Live tokens automatically calculate the right page number on every page, print sheet, and exported PDF:</p><ol><li>Click inside a Header, Footer, or 3-Zone cell where you want the page number to appear (any text you already typed stays intact).</li><li>Choose a style from the <strong>Format</strong> dropdown on the <em>Header &amp; Footer Tools</em> tab: <code>1</code>, <code>Page 1</code>, <code>Page 1 of N</code>, or <code>1 / N</code>.</li><li>Click <strong>Insert Page Number</strong> to insert the token at your cursor, or click <strong>Date / Time</strong> to insert today\'s date.</li></ol><p><strong>Standalone Page Number Boxes:</strong> You can still insert free-floating draggable page number boxes from the <em>Insert</em> tab at any time.</p>'
                },
                {
                    id: 'first-page-closing',
                    title: 'First Page Option & Closing Master Page',
                    body: '<p>Control cover pages and return to writing your document:</p><ul><li><strong>Hide on Page 1 Covers:</strong> In the <em>Header &amp; Footer Tools</em> tab, uncheck <strong>Show Header &amp; Footer on First Page</strong> if you want a clean cover on Page 1 while keeping headers, footers, and page numbers active starting on Page 2.</li><li><strong>Close Master Page:</strong> Click the blue <strong>Close Master Page</strong> button in the top editing bar (or the <strong>Close Master Page</strong> button on the ribbon) to leave the yellow Master Page view and return to your document pages.</li></ul>'
                }
            ]
        },

        'import-documents': {
            title: 'Document & Batch Image Import Help',
            buttonTitle: 'Document Import Help',
            topics: [
                {
                    id: 'doc-pub-pdf',
                    title: 'Importing Publisher (.pub), Word (.docx) & PDF Files',
                    body: '<p>OpenPublisher can import existing desktop publishing and office documents via <em>File -&gt; Open</em>:</p><ul><li><strong>Native Editable Objects (.docx - Local / Offline):</strong> Unpacks modern Microsoft Word <code>.docx</code> files directly in your browser with zero server upload, producing independently editable text boxes, native tables (with borders, shading, and merged cells), movable images, AutoShapes, headers/footers, and multi-page pagination.</li><li><strong>Cloud Exact-Layout Text (OPUB-SRV):</strong> Converts legacy <code>.doc</code>, <code>.pub</code>, or complex Word layouts via the conversion server and extracts editable text boxes.</li><li><strong>Flattened Image Mode:</strong> Renders each page as a high-resolution image when you want a 100% locked visual snapshot of the original layout.</li></ul>'
                },
                {
                    id: 'spreadsheet-batch-images',
                    title: 'Importing Spreadsheets & Multiple Images',
                    body: '<p>Bring structured data tables and photo collections into your publication:</p><ul><li><strong>Import Spreadsheet:</strong> Converts CSV/Excel tabular data directly into a formatted Open Publisher table.</li><li><strong>Import Multiple Images:</strong> When selecting several image files at once, choose whether to arrange them in an automatic <strong>Contact Sheet Grid</strong> on the current page or place <strong>One Image per New Page</strong>.</li></ul>'
                }
            ]
        },

        'hyperlink-alt-notes': {
            title: 'Hyperlinks, Alt Text & Page Notes Help',
            buttonTitle: 'Dialog Help',
            topics: [
                {
                    id: 'hyperlinks',
                    title: 'Adding Web & Email Hyperlinks',
                    body: '<p>The <strong>Add Hyperlink</strong> dialog attaches a clickable web URL (<code>https://...</code>) or email address (<code>mailto:...</code>) to highlighted text or a selected object:</p><ul><li><strong>Export Support:</strong> Links remain clickable in <strong>Vector Text &amp; Links PDF</strong> and <strong>HTML</strong> exports (Standard Print PDF flattens pages into 384 DPI print sheets).</li></ul>'
                },
                {
                    id: 'alt-text-notes',
                    title: 'Accessibility Alt Text & Page Notes',
                    body: '<p>Enhance accessibility and editorial collaboration:</p><ul><li><strong>Alt Text:</strong> Assign descriptive alternative text to pictures, charts, and shapes so screen readers and the <em>Accessibility Checker</em> can describe visuals accurately.</li><li><strong>Page Notes &amp; Master Headers:</strong> Attach non-printing editorial reminders to any page via the page minimap, or jump to the <strong>Master Page</strong> to edit repeating headers and footers.</li></ul>'
                }
            ]
        },

        'desktop-app': {
            title: 'Desktop App & Offline Use Help',
            buttonTitle: 'Desktop App Help',
            topics: [
                {
                    id: 'packages',
                    title: 'Windows, macOS & Linux Desktop Packages',
                    body: '<p>The <strong>Download Open Publisher Desktop App</strong> modal lets you install Open Publisher as a dedicated desktop application:</p><ul><li><strong>Native Installers &amp; PWA:</strong> Download standalone packages for Windows (<code>.exe</code> / <code>.msi</code>), Linux (<code>.AppImage</code> / <code>.deb</code>), or install directly via your browser PWA prompt.</li></ul>'
                },
                {
                    id: 'privacy',
                    title: 'Local Processing & Offline Architecture',
                    body: '<p>How Open Publisher handles your files:</p><ul><li><strong>100% Local File Processing:</strong> Your <code>.opub</code> projects, PDF exports, and encrypted documents are processed locally on your device with no server uploads.</li></ul>'
                }
            ]
        },

        'text-wrap': {
            title: 'Layout & Text Wrapping Help',
            buttonTitle: 'Layout & Text Wrapping Help',
            topics: [
                {
                    id: 'accessing',
                    title: 'Accessing Wrap Text Controls',
                    body: '<p>Make body text flow naturally around pictures, placeholders, shapes, charts, WordArt, and tables:</p><ul><li><strong>Arrange Ribbon:</strong> Select any object and open <strong>Arrange -> Wrap Text</strong> on the <em>Home</em>, <em>Picture</em>, or contextual object tabs.</li><li><strong>Right-Click Menu:</strong> Right-click an object and choose <strong>Wrap Text</strong> to switch styles or open <strong>More Layout Options...</strong> for side and margin controls.</li><li><strong>Live Reflow:</strong> Dragging, resizing, rotating, nudging, or typing automatically updates surrounding text wrapping in real time.</li></ul>'
                },
                {
                    id: 'styles',
                    title: 'Wrapping Styles (Tight vs. Through)',
                    body: '<p>Choose how surrounding text interacts with the selected object:</p><ul><li><strong>None:</strong> Text ignores the object and flows behind or in front of it without shifting.</li><li><strong>Square:</strong> Text wraps cleanly around the rectangular bounding box (including rotated corners).</li><li><strong>Tight:</strong> Text follows the outer convex silhouette of AutoShapes, rounded corners, Crop-to-Shape masks, and transparent PNG cutouts.</li><li><strong>Through:</strong> Similar to Tight, but text also flows into open concave notches and indentations (such as the gaps between star rays, arrows, or irregular transparent cutouts).</li><li><strong>Top and Bottom:</strong> Keeps text strictly above and below the object with no lines along its left or right sides.</li></ul>'
                },
                {
                    id: 'sides',
                    title: 'Wrap Text Side & Column Layouts',
                    body: '<p>Control which side of the object text is allowed to flow along when overlapping a text box:</p><ul><li><strong>Both sides:</strong> Automatically wraps text down both the left and right sides when an object sits in the middle of a wide text box (with at least ~55 px of readable space on each side), and smoothly wraps along the open side when placed near an edge.</li><li><strong>Left only / Right only:</strong> Forces text to stay strictly to the left or right of the object.</li><li><strong>Largest only:</strong> Wraps text only on whichever side has more remaining horizontal space.</li><li><strong>Magazine Two-Column Tip:</strong> For multi-column layouts, you can also place a photo or callout across the gap between two side-by-side linked text boxes.</li></ul>'
                },
                {
                    id: 'margins',
                    title: 'Distance from Text Margins',
                    body: '<p>Fine-tune breathing room around your wrapped object in pixels:</p><ul><li><strong>Top, Bottom, Left &amp; Right:</strong> Adjust each side independently from <code>0 px</code> to <code>200 px</code> (default <code>8 px</code>) using the spinner buttons, arrow keys, or direct typing.</li><li><strong>Reset Defaults:</strong> Click <strong>Reset Defaults</strong> anytime to restore all four margins to <code>8 px</code> and set Wrap Text Side back to <em>Both sides</em>.</li></ul>'
                },
                {
                    id: 'edit-points',
                    title: 'Edit Wrap Points',
                    body: '<p>Reshape the exact text-wrap boundary around any picture, shape, or object manually:</p><ul><li><strong>Enter Edit Mode:</strong> Choose <strong>Edit Wrap Points</strong> from the Wrap Text dropdown, right-click menu, Format Picture sidebar, or Layout Options modal to display the dashed red wrap boundary and square vertex handles.</li><li><strong>Drag Vertices:</strong> Drag any handle inward over the object or outward into the surrounding text to customize exactly where lines break.</li><li><strong>Add or Remove Points:</strong> Click anywhere along the dashed red boundary to insert a new vertex, or double-click (or right-click) a vertex to remove it.</li><li><strong>Exit or Reset:</strong> Press <kbd>Esc</kbd> or click <strong>Done</strong> to finish editing, or choose <strong>Reset Wrap Points</strong> anytime to restore the automatic contour.</li></ul>'
                }
            ]
        },

        'language-region': {
            title: 'Language & Region Help',
            buttonTitle: 'Language & Region Help',
            topics: [
                {
                    id: 'overview',
                    title: 'Your Interface, Your Way',
                    body: '<p>Switching languages updates every menu, ribbon, sidebar, dialog, and Help guide on the spot while keeping your actual document canvas, fonts, margins, and print or PDF output 100% untouched.</p><div class="op-help-callout"><i class="fas fa-bookmark" aria-hidden="true"></i><div>Your language choice (or Auto mode) is remembered automatically the next time you open OpenPublisher.</div></div>'
                },
                {
                    id: 'auto-search',
                    title: 'Instant Switching & Smart Search',
                    body: '<p>Jump between languages in a single click without reloading your page or risking unsaved work:</p><ul><li><strong>Auto (Browser Default):</strong> Automatically detects regional browser settings (such as <code>es-MX</code>, <code>pt-BR</code>, <code>de-AT</code>, <code>ar-*</code>, or <code>zh-SG</code>) and picks the closest built-in language.</li><li><strong>Instant Switching:</strong> Clicking any card updates the entire interface live with zero reload.</li><li><strong>Quick Search Tips:</strong> Type any language name, code, or contributor to filter the grid. Press <kbd>Enter</kbd> to pick a single match, or press <kbd>Esc</kbd> to clear your search.</li></ul>'
                },
                {
                    id: 'languages-scripts',
                    title: '31 Built-In Languages & Script Craft',
                    body: '<p>OpenPublisher ships with 31 complete built-in languages tailored for natural desktop publishing:</p><div class="op-help-lang-chips" data-no-i18n="true"><span class="op-help-lang-chip">English</span><span class="op-help-lang-chip">العربية</span><span class="op-help-lang-chip">Filipino</span><span class="op-help-lang-chip">Deutsch</span><span class="op-help-lang-chip">日本語</span><span class="op-help-lang-chip">Español</span><span class="op-help-lang-chip">ภาษาไทย</span><span class="op-help-lang-chip">Português</span><span class="op-help-lang-chip">Italiano</span><span class="op-help-lang-chip">Français</span><span class="op-help-lang-chip">Українська</span><span class="op-help-lang-chip">Nederlands</span><span class="op-help-lang-chip">Bahasa Indonesia</span><span class="op-help-lang-chip">Polski</span><span class="op-help-lang-chip">हिन्दी</span><span class="op-help-lang-chip">简体中文</span><span class="op-help-lang-chip">Română</span><span class="op-help-lang-chip">Türkçe</span><span class="op-help-lang-chip">Dansk</span><span class="op-help-lang-chip">Ελληνικά</span><span class="op-help-lang-chip">ខ្មែរ</span><span class="op-help-lang-chip">Bahasa Melayu</span><span class="op-help-lang-chip">Čeština</span><span class="op-help-lang-chip">Magyar</span><span class="op-help-lang-chip">Svenska</span><span class="op-help-lang-chip">Srpski</span><span class="op-help-lang-chip">한국어</span><span class="op-help-lang-chip">繁體中文</span><span class="op-help-lang-chip">Tiếng Việt</span><span class="op-help-lang-chip">Norsk</span><span class="op-help-lang-chip">Català</span></div><ul><li><strong>Full Arabic RTL Mirroring:</strong> Flips ribbons, menus, sidebars, and dialogs right-to-left while keeping canvas geometry, rulers, and keyboard shortcuts steady in LTR.</li><li><strong>Dedicated Non-Latin Script Care:</strong> Custom UI font stacks and vertical clearance for Arabic, Thai, Khmer, Hindi (Devanagari), Korean, Japanese, Simplified &amp; Traditional Chinese, Greek, and Ukrainian Cyrillic, always isolated from your document canvas fonts.</li><li><strong>3D Country Flag Badges &amp; Familiar Terms:</strong> Crisp vector flag badges (including shared US/UK and Brazil/Portugal split flags) paired with natural desktop-publishing terminology.</li></ul>'
                },
                {
                    id: 'display-vs-proofing',
                    title: 'Display Language vs. Spellcheck Language',
                    body: '<p>Your toolbar language and your document spellcheck language work independently, so you can mix and match freely:</p><ul><li><strong>Display Language:</strong> Controlled right here in <strong>Language &amp; Region</strong> (or from the bottom status bar).</li><li><strong>Spellcheck &amp; Proofing Language:</strong> Set independently under <strong>File -&gt; Options -&gt; Language</strong>, along with default text direction for new text boxes.</li></ul><div class="op-help-callout"><i class="fas fa-lightbulb" aria-hidden="true"></i><div>For example, you can design a brochure in French or Spanish with full spellcheck while keeping all toolbars in English, or vice versa.</div></div>'
                },
                {
                    id: 'contributing',
                    title: 'Missing Your Language? Request or Contribute!',
                    body: '<p>OpenPublisher grows through community requests and translator feedback:</p><ul><li><strong>Request a New Language:</strong> Click the dashed <strong>+ Request a Language</strong> card at the end of the language grid (or whenever a search finds no match) to submit a request via GitHub or <code>info@openpublisher.app</code> with no GitHub account required.</li><li><strong>Community Translator Credit:</strong> Contributors who suggest wording improvements or help review translations are credited right on the language cards and in the About dialog.</li></ul>'
                }
            ]
        },

        'perspective-warp': {
            title: '3D Perspective & Warp Help',
            buttonTitle: '3D Perspective & Warp Help',
            topics: [
                {
                    id: 'presets',
                    title: 'Quick 3D Presets',
                    body: '<p>Transform any flat picture into an angled product showcase, floating card, or tabletop mockup in one click:</p><ul><li><strong>Showcase Left &amp; Showcase Right:</strong> Clean hero banner angles with subtle rounded corners and soft studio shadow.</li><li><strong>Tabletop, Standing Card &amp; Dramatic 3D:</strong> Bold angled perspectives with optional extruded 3D card thickness.</li><li><strong>Flat:</strong> Resets all tilt angles, corners, and finishing effects cleanly.</li></ul>'
                },
                {
                    id: 'modes',
                    title: '3D Tilt vs. 4-Corner Pin Mode',
                    body: '<p>Switch freely between two intuitive editing workflows:</p><ul><li><strong>3D Tilt Mode:</strong> Drag directly inside the live preview (or adjust <strong>Tilt Left / Right</strong>, <strong>Tilt Up / Down</strong>, <strong>Roll</strong>, and <strong>Perspective Depth</strong>) for true 3D camera projection. Double-click any slider to reset that axis.</li><li><strong>4-Corner Pin Mode:</strong> Drag the four corner pins (<code>TL</code>, <code>TR</code>, <code>BR</code>, <code>BL</code>) to fit a photo onto a screen, frame, or custom perspective. Enable <strong>Mirror Perspective</strong> to move paired edges symmetrically, and toggle <strong>Show Grid</strong> to check 3x3 converging perspective lines.</li></ul>'
                },
                {
                    id: 'polish',
                    title: 'Finishing Polish',
                    body: '<p>Add clean presentation depth right inside the warp pass:</p><ul><li><strong>Rounded Corners:</strong> Curves corners in source space so they follow the 3D angle smoothly.</li><li><strong>3D Card Edge:</strong> Adds a subtle beveled edge behind tilted cards for physical depth.</li><li><strong>Soft Drop Shadow:</strong> Adds a natural floating-card shadow with generous anti-clipped padding.</li></ul>'
                },
                {
                    id: 'non-destructive',
                    title: 'Non-Destructive Re-Editing, Print & Wrap Text',
                    body: '<p>Re-opening <strong>3D Perspective &amp; Warp</strong> on a warped picture during the same session restores the original unwarped source image and your saved angles so you can refine the perspective or click <strong>Reset to Original</strong> with zero quality loss.</p><div class="op-help-callout"><i class="fas fa-print" aria-hidden="true"></i><div>Warped pictures are baked into crisp high-resolution transparent PNGs, so Tight/Through text wrapping hugs the new tilted silhouette automatically and Standard Print and Vector PDF match your screen 1:1.</div></div>'
                }
            ]
        },

        'find-replace': {
            title: 'Find & Replace Help',
            buttonTitle: 'Find & Replace Help',
            topics: [
                {
                    id: 'search-scope',
                    title: 'Single-Page & Multi-Page Search',
                    body: '<p>Search across every unlocked text box, shape with text, linked text box chain, and table cell in your publication:</p><ul><li><strong>All pages:</strong> Enabled by default so multi-page newsletters, booklets, and brochures count and step across every page (including Master Pages) automatically. Uncheck to limit searching to the current page.</li><li><strong>Non-Destructive Highlights:</strong> Matches are highlighted via a clean floating viewport overlay without inserting extra HTML tags into your document.</li><li><strong>Match Options:</strong> Enable <strong>Match case</strong> for exact capitalization and <strong>Whole word</strong> for Unicode-aware word boundary matching across all scripts.</li></ul>'
                },
                {
                    id: 'replace-undo',
                    title: 'Replace, Replace All & Undo Safety',
                    body: '<p>Switch to the <strong>Replace</strong> tab (or press <kbd>Ctrl+H</kbd>) to update text safely while keeping inline formatting intact:</p><ul><li><strong>Replace:</strong> Replaces the active match in place (preserving bold, italic, colors, and literal symbols like <code>$25</code>) and jumps automatically to the next occurrence.</li><li><strong>Replace All:</strong> Updates every matching occurrence on the active page or across all pages in a single Undo step, reflowing linked text box chains automatically.</li><li><strong>Single-Step Undo:</strong> Press <kbd>Ctrl+Z</kbd> anytime to undo a Replace or Replace All cleanly.</li></ul>'
                },
                {
                    id: 'shortcuts',
                    title: 'Keyboard Shortcuts',
                    body: '<ul><li><kbd>Ctrl+F</kbd> / <kbd>Cmd+F</kbd>: Open Find (pre-filled with your selected canvas text if any).</li><li><kbd>Ctrl+H</kbd> / <kbd>Cmd+H</kbd>: Open Find &amp; Replace directly on the Replace tab.</li><li><kbd>Enter</kbd> / <kbd>Shift+Enter</kbd>: Jump to the next or previous match.</li><li><kbd>Esc</kbd>: Close Find &amp; Replace and clear all highlights.</li></ul>'
                }
            ]
        },

        'paper-stock-proofing': {
            title: 'Paper Stock Proofing Help',
            buttonTitle: 'Paper Stock Proofing Help',
            topics: [
                {
                    id: 'why-colored-stock',
                    title: 'Why Colored Paper Looks Different When Printed',
                    body: '<p>Standard home and office inkjet and laser printers use translucent CMYK inks and <strong>do not print white ink</strong>. Whenever you print on brown kraft paper, warm cream card, or pastel stock, the paper color shows directly through every ink layer and white areas remain bare paper.</p><div class="op-help-callout"><i class="fas fa-info-circle" aria-hidden="true"></i><div><strong>Paper Stock Proofing</strong> applies a non-destructive multiply simulation on screen so you can check readability and contrast before wasting card stock. Your saved <code>.opub</code> file colors remain 100% untouched.</div></div>'
                },
                {
                    id: 'assist-modes',
                    title: 'Choosing a Print Assist Mode',
                    body: '<p>Optionally enable print-time ink compensation (applied automatically in Standard Print and Standard Print PDF while leaving bare white paper un-inked):</p><ul><li><strong>Proof Only (Normal Print):</strong> Simulates colored paper on screen without modifying printed inks.</li><li><strong>Pastel Counter-Balance:</strong> Best for Warm Cream, Pastel Yellow, Pastel Blue, Pastel Pink, and Sage stock. Pre-balances RGB channels to counter warm or cool paper casts.</li><li><strong>Kraft High-Contrast Boost:</strong> Best for Brown Kraft and Dark Recycled Kraft. Deepens pale midtones, boosts saturation, and sharpens dark text so graphics do not turn muddy.</li><li><strong>Rich Black Ink Only:</strong> Converts inked areas into crisp high-contrast charcoal/black ink for classic rustic flyers on kraft or brightly tinted stock.</li></ul>'
                },
                {
                    id: 'practical-tips',
                    title: 'Practical Tips for Kraft & Colored Card',
                    body: '<ul><li><strong>Use bold, dark typography:</strong> Black, deep navy, forest green, and burgundy stay sharp on brown kraft paper, while light yellow, baby blue, and pale pink disappear into brown fibers.</li><li><strong>Hold to Compare (Raw Ink):</strong> Press and hold the compare button to toggle between unassisted ink and live Print Assist right on your canvas.</li><li><strong>Pure White Safety:</strong> Print Assist never prints a colored wash over white page backgrounds - white always stays bare paper so you never waste ink.</li></ul>'
                }
            ]
        },

        'spreadsheet-import': {
            title: 'Spreadsheet Import Assistant Help',
            buttonTitle: 'Spreadsheet Import Assistant Help',
            topics: [
                {
                    id: 'supported-formats',
                    title: 'Importing Excel (.xlsx / .xls), CSV & TSV Files',
                    body: '<p>Open spreadsheets directly in your browser with zero server upload via <strong>Insert -&gt; Table -&gt; Import Excel / CSV / TSV...</strong>, <strong>File -&gt; Open</strong>, or by dragging and dropping a file onto the canvas:</p><ul><li><strong>Multi-Sheet Excel Workbooks:</strong> Choose any worksheet tab from the <strong>Worksheet</strong> dropdown for <code>.xlsx</code> and <code>.xls</code> files, preserving merged cells cleanly.</li><li><strong>Smart CSV &amp; TSV Delimiters:</strong> RFC 4180 parsing handles quoted commas, escaped quotes, and multi-line cells with automatic delimiter detection (<code>,</code>, <code>Tab</code>, <code>;</code>, or <code>|</code>) plus manual override.</li></ul>'
                },
                {
                    id: 'styling-and-sizing',
                    title: 'Styling, Header Rows & Page Margin Fit',
                    body: '<ul><li><strong>First Row as Header &amp; Banded Rows:</strong> Toggle bold accent headers and alternating zebra rows with 6 built-in table color themes (<em>Publisher Teal</em>, <em>Classic Slate</em>, <em>Ocean Blue</em>, <em>Forest Green</em>, <em>Warm Amber</em>, and <em>Minimal Gray</em>).</li><li><strong>Keep Excel Colors &amp; Fonts:</strong> For styled <code>.xlsx</code> reports, keep original Excel cell shading, bold/italic formatting, and alignment, or uncheck to apply an OpenPublisher theme instead.</li><li><strong>Row Limit &amp; Fit Width to Page Margins:</strong> Trim stray blank outer rows/columns automatically, cap huge spreadsheets cleanly (<code>First 25 / 50 / 100</code>), and size the table to fit your page margins as a fully editable OpenPublisher table.</li></ul>'
                }
            ]
        },

        'paper-nets': {
            title: 'Paper Engineering & 3D Nets Help',
            buttonTitle: 'Paper Engineering & 3D Nets Help',
            topics: [
                {
                    id: 'models-and-scale',
                    title: '6 Parametric 3D Models & True-to-Scale Printing',
                    body: '<p>Build exact, print-ready unfolded die-cut templates in <strong>millimeters (<code>mm</code>)</strong> or <strong>inches (<code>in</code>)</strong>:</p><ul><li><strong>6 Craft Models:</strong> Choose from <em>Tuck-Top Box</em>, <em>Gift Envelope</em>, <em>Table Tent</em> (with upside-down back face guide so both sides read upright when folded), <em>Pyramid Tent</em>, <em>Keepsake Cube</em>, and <em>Hexagonal Box</em>.</li><li><strong>1:1 Physical Print Accuracy:</strong> Templates insert onto your page at exact physical 96 DPI scale with an optional <strong>50 mm Scale Check Bar</strong> so you can verify your printer is set to <em>100% / Actual Size</em> (not <em>Fit to Printable Area</em>).</li></ul>'
                },
                {
                    id: 'fold-simulator-and-guides',
                    title: '3D Fold Simulator, Artwork Guides & Cutting Machines',
                    body: '<ul><li><strong>Live 3D Fold Preview:</strong> Switch to <strong>3D Fold Preview</strong> to drag the <strong>Fold (0% - 100%)</strong> slider, click <strong>Animate</strong>, and drag to orbit around your assembled 3D craft before printing.</li><li><strong>Decorating &amp; Hiding Guides:</strong> Use <strong>Show Face &amp; Glue Guides</strong> and <strong>Transparent (None)</strong> panel fill to position logos, patterns, and text over each face on the canvas, then double-click the net to uncheck guides before final printing if desired.</li><li><strong>Cricut, Silhouette &amp; Re-Editing:</strong> Click <strong>Download SVG</strong> to export pure vector cut and score paths for electronic cutting machines or laser cutters, or <strong>double-click</strong> any net on the page to adjust its dimensions anytime.</li></ul>'
                }
            ]
        },

        'coloring-mandala': {
            title: 'Coloring Book & Mandala Studio Help',
            buttonTitle: 'Coloring Book & Mandala Studio Help',
            topics: [
                {
                    id: 'photo-to-coloring',
                    title: 'Converting Photos & Clipart into Coloring Pages',
                    body: '<p>Transform any uploaded photo, TIFF image, selected canvas picture, or 20 categorized built-in coloring scenes (Animals, Nature, Fantasy, and Seasonal) into clean printable outlines 100% locally in your browser:</p><ul><li><strong>6 Outline Modes:</strong> Pick <em>Clean Outlines</em> for crisp general line art, <em>Bold Kids Coloring</em> for chunky crayon-friendly edges, <em>Pencil Sketch</em> for soft graphite shading, <em>Stained Glass Mosaic</em> to overlay leaded mosaic panes, <em>Fine Ink Illustration</em> for intricate adult-coloring pen linework, or <em>Comic Halftone Ink</em> for bold outlines with dot-screen shadow shading.</li><li><strong>Live Tuning &amp; Compare:</strong> Adjust <strong>Line Detail</strong>, <strong>Line Thickness</strong>, and <strong>Speckle Cleanup</strong>, toggle <strong>Transparent Background</strong> to layer outlines over colored paper, and click <strong>Compare Original</strong> anytime.</li></ul>'
                },
                {
                    id: 'mandala-stained-glass',
                    title: 'Parametric Stained Glass & Mandala Generator',
                    body: '<ul><li><strong>12 Pure-Vector Styles &amp; Quick Presets:</strong> Pick a 1-click <strong>Quick Preset</strong> or generate infinite-resolution SVG coloring sheets across 12 engines (<em>Lotus Mandala</em>, <em>Rose Window</em>, <em>Geometric Starburst</em>, <em>Kaleidoscope Tile</em>, <em>Floral Wreath</em>, <em>Celtic Medallion</em>, <em>Solar Medallion</em>, <em>Art Deco Glass</em>, <em>Crystal Snowflake</em>, <em>Moroccan Zellige</em>, <em>Butterfly Garden</em>, and <em>Ocean Shell Ring</em>).</li><li><strong>8 Outer Frames, Seeds &amp; Re-Editing:</strong> Customize symmetry folds (<code>6-Fold</code> to <code>24-Fold</code>), ring complexity (<code>3-7</code>), 8 outer frame shapes (Circle, Square, Gothic Arch, Hexagon, Octagon, Diamond, Heart, Scalloped Medallion), and ink color, click <strong>Randomize</strong> for new designs, export via <strong>Download SVG</strong>, or <strong>double-click</strong> any inserted coloring page on the canvas to tweak it later.</li></ul>'
                }
            ]
        },

        'maze-architect': {
            title: 'Parametric Maze Architect Help',
            buttonTitle: 'Parametric Maze Architect Help',
            topics: [
                {
                    id: 'topologies-and-algorithms',
                    title: '14 Maze Topologies, Silhouette Masks & Carving Styles',
                    body: '<p>Generate 100% connected, guaranteed-solvable pure-vector SVG mazes offline in your browser:</p><ul><li><strong>4 True Graph Topologies &amp; 10 Shaped Masks:</strong> Choose <em>Classic Grid</em>, <em>Circular Polar</em> (outer rim into the central hub), <em>Hex Honeycomb</em> (6-neighbor cells), or <em>Triangular Delta</em> (3-neighbor cells), or pick from 10 connected silhouette masks (<em>Heart</em>, <em>5-Point Star</em>, <em>Diamond</em>, <em>Pine Tree</em>, <em>Castle Tower</em>, <em>Space Rocket</em>, <em>Royal Crown</em>, <em>Playful Cat</em>, <em>Butterfly</em>, and <em>Cozy House</em>).</li><li><strong>3 Carving Engines &amp; 5 Difficulty Levels:</strong> Switch between <em>Winding Corridors</em> (Recursive Backtracker), <em>Branching Labyrinth</em> (Growing Tree), and <em>Tricky Dead-Ends</em> (Randomized Prim\'s) from <em>Kids Easy</em> to <em>Master</em> with reproducible seeds.</li></ul>'
                },
                {
                    id: 'themes-styling-and-answer-key',
                    title: 'Start / Finish Themes, Wall Styles & Instant Answer Keys',
                    body: '<ul><li><strong>12 Vector Badge Pairs &amp; 4 Wall Styles:</strong> Add printable Start -&gt; Finish icons (such as <em>Mouse -&gt; Cheese</em>, <em>Bee -&gt; Flower</em>, <em>Rocket -&gt; Planet</em>, or <em>Pirate -&gt; Treasure</em>) and style walls in <em>Crisp Square</em>, <em>Smooth Rounded</em>, <em>Architectural Double</em>, or <em>Bold Kids Paths</em>.</li><li><strong>Live Solution, Answer Key Page &amp; Re-Editing:</strong> Toggle <strong>Show Solution Path</strong> live, check <strong>Create Answer Key on New Page</strong> to generate a matching solved sheet automatically, export via <strong>Download SVG</strong>, or <strong>double-click</strong> any inserted maze on the canvas to edit it later.</li></ul>'
                }
            ]
        },

        'sudoku-math': {
            title: 'Sudoku & Math Studio Help',
            buttonTitle: 'Sudoku & Math Studio Help',
            topics: [
                {
                    id: 'sudoku-variants-and-symbols',
                    title: '5 Verified Sudoku Variants, Kids Symbol Themes & Multi-Puzzle Sheets',
                    body: '<p>Create 100% offline, pure-vector logic puzzles tailored for classrooms, puzzle books, newsletters, and family activity sheets:</p><ul><li><strong>5 Grid Variants &amp; 5 Difficulty Levels:</strong> Choose <em>Kids 4x4</em>, <em>Junior 6x6</em>, <em>Classic 9x9</em>, <em>Diagonal X-Sudoku</em> (where both shaded main diagonals also contain 1-9 without repeats), or <em>Giant 16x16</em> across 5 difficulty presets from <em>Kids Easy</em> to <em>Expert</em>.</li><li><strong>6 Printable Symbol Themes &amp; Multi-Puzzle Layouts:</strong> Render grids with <em>Classic Numbers</em>, <em>Letters (A-P)</em>, <em>Geometric Shapes</em>, <em>Fruits &amp; Treats</em>, <em>Cute Animals</em>, or <em>Space Icons</em> (complete with an automatic bottom <strong>Symbol Key</strong> strip), and pack <strong>1 Large Puzzle</strong>, <strong>2 Puzzles per Sheet</strong>, or <strong>4 Mini Puzzles (2x2)</strong> onto a single page.</li></ul>'
                },
                {
                    id: 'math-squares-calcudoku-and-answers',
                    title: 'Math Crossword Squares, Calcudoku Cages & Instant Answer Keys',
                    body: '<ul><li><strong>Math Crossword Square (3x3 to 5x5):</strong> Builds exact-integer horizontal and vertical arithmetic equations evaluated left-to-right and top-to-bottom across <em>Addition</em>, <em>Add &amp; Subtract</em>, <em>Multiply &amp; Divide</em>, or <em>All Operations</em> with zero fractions or negative totals.</li><li><strong>Calcudoku Cages (4x4 to 6x6):</strong> Partitions a valid Latin square into bold polyomino cages with top-left target clues (such as <code>12x</code>, <code>7+</code>, <code>2-</code>, or <code>3÷</code>).</li><li><strong>Live Solution, Page 2 Answer Key &amp; Re-Editing:</strong> Toggle <strong>Show Solution</strong> live, keep <strong>Create Answer Key on New Page</strong> enabled to place the unsolved puzzle on Page 1 and the solved Answer Key on Page 2, export via <strong>Download SVG</strong>, or <strong>double-click</strong> any puzzle on the canvas to update it.</li></ul>'
                }
            ]
        },

        'tournament-bracket': {
            title: 'Tournament Bracket Builder Help',
            buttonTitle: 'Tournament Bracket Builder Help',
            topics: [
                {
                    id: 'formats-seeding-and-rosters',
                    title: '4 Tournament Formats, Balanced Seeding & Auto-BYEs',
                    body: '<p>Design crisp, print-ready vector brackets offline for school sports days, esports cups, trivia nights, and community competitions:</p><ul><li><strong>4 Formats &amp; Up to 32 Teams:</strong> Pick <em>Single Elimination</em>, <em>Split Championship</em> (symmetrical left/right wings converging on a grand center Final), <em>Single + 3rd Place</em> (dedicated bronze consolation match), or <em>Double Elimination</em> (Winners + Losers brackets feeding into the Grand Final, up to 16 teams).</li><li><strong>Balanced Seeding, Rosters &amp; BYEs:</strong> Paste participant names one per line, click <strong>Shuffle Seeds</strong>, pick from 5 Quick Sample Rosters, or switch on <strong>Leave Slots Blank (Printable Fill-In)</strong>. Top seeds automatically receive <em>BYE</em> pairings whenever fewer teams than slots are entered.</li></ul>'
                },
                {
                    id: 'styling-print-and-reedit',
                    title: 'Visual Styles, Connectors, Landscape / Portrait & Re-Editing',
                    body: '<ul><li><strong>4 Visual Styles &amp; 3 Connectors:</strong> Choose <em>Classic Print</em>, <em>Sports Broadcast</em>, <em>Modern Rounded</em>, or photocopier-friendly <em>Minimal Line Art</em>, paired with <em>Crisp Orthogonal</em>, <em>Rounded Elbows</em>, or <em>Smooth Curved</em> connector lines.</li><li><strong>Print Customization &amp; Re-Editing:</strong> Switch between <strong>Landscape</strong> and <strong>Portrait</strong> posters, toggle Round Headers, Seed Numbers, Score Boxes, Match Numbers, and Trophy Title Banners, export via <strong>Download SVG</strong>, or <strong>double-click</strong> any bracket on your page to edit it later.</li></ul>'
                }
            ]
        }
    };

    // Map normalized dialog titles (stripped of HTML tags) to catalog keys
    const TITLE_TO_KEY_MAP = {
        'insert page part': 'page-parts',
        'page parts': 'page-parts',
        'publication templates': 'templates',
        'insert template into page': 'templates',
        'use template': 'templates',
        'clipart gallery': 'clipart-gallery',
        'emojis': 'emojis',
        'wordart gallery (legacy)': 'wordart-legacy',
        'wordart gallery': 'wordart-legacy',
        'create wordart': 'wordart-beta',
        'insert progress bar': 'progress-bar',
        'edit progress bar': 'progress-bar',
        'insert pie chart or graph': 'charts',
        'edit chart & graph': 'charts',
        'document watermark': 'watermark',
        'advertisement & promotional badge studio': 'advertisements',
        'edit advertisement badge': 'advertisements',
        'advertisement templates': 'advertisements',
        'edit ad text': 'advertisements',
        'insert coupon / tear-off': 'coupons',
        'generate qr code': 'qr-code',
        'qr code studio': 'qr-code',
        '3d perspective & warp': 'perspective-warp',
        'find & replace': 'find-replace',
        'paper stock proofing': 'paper-stock-proofing',
        'spreadsheet import assistant': 'spreadsheet-import',
        'paper engineering & 3d nets': 'paper-nets',
        'paper engineering & 3d nets studio': 'paper-nets',
        'coloring book & mandala studio': 'coloring-mandala',
        'parametric maze architect': 'maze-architect',
        'maze architect': 'maze-architect',
        'sudoku & math puzzle studio': 'sudoku-math',
        'sudoku & math studio': 'sudoku-math',
        'sudoku & math': 'sudoku-math',
        'tournament bracket builder': 'tournament-bracket',
        'tournament bracket': 'tournament-bracket',
        'insert custom table': 'tables',
        'styled tables': 'tables',
        'table borders': 'tables',
        'cell borders': 'cell-borders',
        'convert table to text': 'tables',
        'edit business information': 'business-info',
        'insert symbol': 'symbols',
        'openpublisher ai studio': 'ai-studio',
        'picture frame & borders': 'picture-frame',
        'format text box': 'format-object',
        'format properties': 'format-object',
        'format background': 'format-background',
        'css color, gradient & theme studio': 'css-color-studio',
        'line spacing options': 'line-spacing',
        'tabs': 'tabs',
        'text columns': 'text-columns',
        'delete linked text box': 'text-columns',
        'crop to shape': 'crop-rotation',
        'exact rotation': 'crop-rotation',
        'layout & text wrapping options': 'text-wrap',
        'wrap text': 'text-wrap',
        'resize document': 'page-setup',
        'new document': 'page-setup',
        'spreads recommended': 'page-setup',
        'custom margins': 'margins-guides',
        'grid and baseline guides': 'margins-guides',
        'print multiple copies per sheet': 'card-sheet',
        'print card options': 'card-sheet',
        'card sheet printing': 'card-sheet',
        'export template package': 'export-template',
        'advanced html export': 'export-html-image',
        'export as image': 'export-html-image',
        'save as': 'export-html-image',
        'protect document': 'protect-document',
        'protected document': 'protect-document',
        'document info': 'document-info',
        'document properties': 'document-info',
        'document inspector': 'document-info',
        'word count': 'writers-suite',
        'readability score': 'writers-suite',
        'tone analyzer': 'writers-suite',
        'conciseness suggestions': 'writers-suite',
        'text statistics': 'writers-suite',
        'estimated reading time': 'writers-suite',
        'passive voice detector': 'writers-suite',
        'word echoes': 'writers-suite',
        'sentiment analysis': 'writers-suite',
        'keyword density': 'writers-suite',
        'complexity & jargon': 'writers-suite',
        'sentence cadence': 'writers-suite',
        'options': 'options',
        'import options': 'import-documents',
        'import publisher file': 'import-documents',
        'import pdf document': 'import-documents',
        'import spreadsheet': 'import-documents',
        'import multiple images': 'import-documents',
        'add hyperlink': 'hyperlink-alt-notes',
        'alt text': 'hyperlink-alt-notes',
        'add page note': 'hyperlink-alt-notes',
        'edit header/footer': 'master-header-footer',
        'custom font scheme': 'font-schemes',
        'font schemes': 'font-schemes',
        'master page': 'master-header-footer',
        'header & footer tools': 'master-header-footer',
        'download open publisher desktop app': 'desktop-app',
        'download & install': 'desktop-app',
        'install on ios': 'desktop-app',
        'language & region': 'language-region'
    };

    function resolveHelpKey(titleHtml, contentHtml) {
        const cleanTitle = stripHtml(titleHtml).toLowerCase();
        if (cleanTitle && TITLE_TO_KEY_MAP[cleanTitle]) {
            return TITLE_TO_KEY_MAP[cleanTitle];
        }
        if (contentHtml) {
            const c = String(contentHtml);
            if (c.indexOf('class="op-wrap-modal"') !== -1) return 'text-wrap';
            // Fallback detection for custom-header modals that pass title === ''
            if (!cleanTitle) {
                if (c.indexOf('id="clipart-modal-header"') !== -1) return 'clipart-gallery';
                if (c.indexOf('id="emoji-modal-header"') !== -1) return 'emojis';
                if (c.indexOf('id="legacy-wa-modal-header"') !== -1) return 'wordart-legacy';
                if (c.indexOf('id="wa-modal-header"') !== -1) return 'wordart-beta';
            }
        }
        return null;
    }

    function getEntry(helpKey) {
        return HELP_CATALOG[helpKey] || null;
    }

    function makeHelpDraggable(boxEl, handleEl) {
        if (!boxEl || !handleEl) return;
        let dragging = false;
        let startX = 0, startY = 0;
        let origLeft = 0, origTop = 0;

        handleEl.addEventListener('mousedown', function (e) {
            if (e.button !== 0) return;
            if (e.target.closest('button, .custom-dialog-close, input, select, a')) return;
            e.preventDefault();
            const rect = boxEl.getBoundingClientRect();
            boxEl.style.position = 'fixed';
            boxEl.style.margin = '0';
            boxEl.style.transform = 'none';
            boxEl.style.left = rect.left + 'px';
            boxEl.style.top = rect.top + 'px';
            startX = e.clientX;
            startY = e.clientY;
            origLeft = rect.left;
            origTop = rect.top;
            dragging = true;

            const onMove = function (ev) {
                if (!dragging) return;
                const nx = Math.max(8 - rect.width * 0.5, Math.min(window.innerWidth - 48, origLeft + (ev.clientX - startX)));
                const ny = Math.max(8, Math.min(window.innerHeight - 48, origTop + (ev.clientY - startY)));
                boxEl.style.left = nx + 'px';
                boxEl.style.top = ny + 'px';
            };
            const onUp = function () {
                dragging = false;
                window.removeEventListener('mousemove', onMove);
                window.removeEventListener('mouseup', onUp);
            };
            window.addEventListener('mousemove', onMove);
            window.addEventListener('mouseup', onUp);
        });
    }

    function openHelpModal(helpKeyOrTitle, contentHtml) {
        injectUniversalModalStyles();

        let key = helpKeyOrTitle;
        if (!HELP_CATALOG[key]) {
            key = resolveHelpKey(helpKeyOrTitle, contentHtml);
        }
        const entry = HELP_CATALOG[key];
        if (!entry || !Array.isArray(entry.topics) || entry.topics.length === 0) return;

        const existing = document.getElementById('op-universal-help-overlay');
        if (existing) existing.remove();

        const topics = entry.topics;
        const overlay = document.createElement('div');
        overlay.id = 'op-universal-help-overlay';
        overlay.innerHTML = `
            <div class="op-uh-box" id="op-universal-help-box" role="dialog" aria-modal="true" aria-label="${escapeHtml(entry.title)}">
                <div class="op-uh-header" id="op-universal-help-header" title="Drag to move">
                    <span style="display:flex;align-items:center;gap:8px;font-weight:700;font-size:13.5px;">
                        <i class="fas fa-book-open"></i> ${escapeHtml(entry.title)}
                    </span>
                    <button type="button" class="custom-dialog-close" id="op-universal-help-close-x" title="Close Help" aria-label="Close Help"><i class="fas fa-times"></i></button>
                </div>
                <div class="op-uh-toolbar">
                    <div class="op-uh-nav-btns">
                        <button type="button" class="op-uh-tool-btn" id="op-uh-back-btn" disabled><i class="fas fa-arrow-left"></i> Back</button>
                        <button type="button" class="op-uh-tool-btn" id="op-uh-fwd-btn" disabled><span data-i18n="help.nav_forward">Forward</span> <i class="fas fa-arrow-right"></i></button>
                    </div>
                    <span id="op-uh-breadcrumb" style="font-weight:600;opacity:0.85;">${escapeHtml(topics[0].title)}</span>
                </div>
                <div class="op-uh-split">
                    <div class="op-uh-toc">
                        <div class="op-uh-toc-head">Contents</div>
                        ${topics.map((t, i) => `
                            <button type="button" class="op-uh-topic-btn${i === 0 ? ' active' : ''}" data-uh-topic="${escapeHtml(t.id)}">
                                <i class="fas fa-file-alt"></i>
                                <span>${escapeHtml(t.title)}</span>
                            </button>
                        `).join('')}
                    </div>
                    <div class="op-uh-pane" id="op-uh-content-pane"></div>
                </div>
                <div class="op-uh-footer">
                    <button type="button" class="op-uh-ok-btn" id="op-uh-ok-btn">Close</button>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        const helpBox = document.getElementById('op-universal-help-box');
        const helpHeader = document.getElementById('op-universal-help-header');
        const backBtn = document.getElementById('op-uh-back-btn');
        const fwdBtn = document.getElementById('op-uh-fwd-btn');
        const crumb = document.getElementById('op-uh-breadcrumb');
        const pane = document.getElementById('op-uh-content-pane');

        makeHelpDraggable(helpBox, helpHeader);

        const hist = [topics[0].id];
        let histIdx = 0;

        function renderTopic(topicId, pushHist) {
            const topic = topics.find(t => t.id === topicId) || topics[0];
            if (pushHist && hist[histIdx] !== topic.id) {
                hist.splice(histIdx + 1);
                hist.push(topic.id);
                histIdx = hist.length - 1;
            }
            overlay.querySelectorAll('.op-uh-topic-btn').forEach(btn => {
                btn.classList.toggle('active', btn.getAttribute('data-uh-topic') === topic.id);
            });
            crumb.textContent = topic.title;
            pane.innerHTML = `<h4>${escapeHtml(topic.title)}</h4>${topic.body}`;
            pane.scrollTop = 0;
            backBtn.disabled = histIdx <= 0;
            fwdBtn.disabled = histIdx >= hist.length - 1;
        }

        renderTopic(topics[0].id, false);

        overlay.querySelectorAll('.op-uh-topic-btn').forEach(btn => {
            btn.addEventListener('click', function () {
                renderTopic(btn.getAttribute('data-uh-topic'), true);
            });
        });

        backBtn.addEventListener('click', function () {
            if (histIdx > 0) {
                histIdx--;
                renderTopic(hist[histIdx], false);
            }
        });

        fwdBtn.addEventListener('click', function () {
            if (histIdx < hist.length - 1) {
                histIdx++;
                renderTopic(hist[histIdx], false);
            }
        });

        const closeHelp = function () {
            document.removeEventListener('keydown', onEscKey, true);
            if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        };

        const onEscKey = function (ev) {
            if (ev.key === 'Escape') {
                ev.preventDefault();
                ev.stopPropagation();
                closeHelp();
            }
        };
        document.addEventListener('keydown', onEscKey, true);

        document.getElementById('op-universal-help-close-x').addEventListener('click', closeHelp);
        document.getElementById('op-uh-ok-btn').addEventListener('click', closeHelp);
    }

    // Build header actions HTML for DialogSystem.show(title, contentHtml, ...)
    function getDialogHeaderActionsHtml(titleHtml, contentHtml) {
        const key = resolveHelpKey(titleHtml, contentHtml);
        const entry = key ? getEntry(key) : null;
        if (entry) {
            const btnTitle = escapeHtml(entry.buttonTitle || entry.title || 'Help');
            return `
                <div class="op-dialog-header-actions">
                    <span role="button" tabindex="0" class="custom-dialog-close op-modal-help-btn" id="custom-dialog-help-btn" title="${btnTitle}" aria-label="${btnTitle}" onclick="event.stopPropagation(); if(window.OpenPublisherHelp) window.OpenPublisherHelp.open('${escapeHtml(key)}');"><i class="fas fa-question"></i></span>
                    <span role="button" tabindex="0" class="custom-dialog-close" id="custom-dialog-close-btn" title="Close" aria-label="Close" onclick="DialogSystem.close()"><i class="fas fa-times"></i></span>
                </div>
            `;
        }
        return `<span role="button" tabindex="0" class="custom-dialog-close" id="custom-dialog-close-btn" title="Close" aria-label="Close" onclick="DialogSystem.close()"><i class="fas fa-times"></i></span>`;
    }

    injectUniversalModalStyles();
    initGlobalBackdropPulseListener();

    global.triggerModalPulse = triggerModalPulse;
    global.OpenPublisherHelp = {
        CATALOG: HELP_CATALOG,
        resolveHelpKey: resolveHelpKey,
        getEntry: getEntry,
        open: openHelpModal,
        getDialogHeaderActionsHtml: getDialogHeaderActionsHtml,
        triggerModalPulse: triggerModalPulse
    };
})(window);
