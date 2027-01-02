/* OpenPublisher i18n & RTL UI Localization Engine (GitHub Issue #19)
 * Hybrid Auto-Translation Architecture:
 * - Explicit data-i18n / data-i18n-title / data-i18n-placeholder / data-i18n-aria bindings
 * - Lossless WeakMap-backed UI text-node & attribute auto-translation with <br> multi-line support
 * - Dynamic pattern matching ("Page {0} of {1}", "{0} Elements Selected", etc.)
 * - Micro-batched MutationObserver for dynamically mounted modals, menus, sidebars, and toasts
 * - Strict canvas, font-picker, contenteditable, and NW.js desktop wrapper safe-zones
 */
(function initOpenPublisherI18n() {
    'use strict';

    if (window.OPI18n && window.OPI18n._initialized) return;

    const STORAGE_KEY = 'op_language';
    const DEFAULT_LOCALE = 'en';
    const ISSUE_URL = 'https://github.com/rmellis/open-publisher/issues';

    const FALLBACK_MANIFEST = {
        defaultLocale: 'en',
        storageKey: STORAGE_KEY,
        issueUrl: ISSUE_URL,
        repoUrl: 'https://github.com/rmellis/open-publisher',
        locales: [
            {
                code: 'en',
                nativeName: 'English',
                englishName: 'English',
                dir: 'ltr',
                status: 'complete',
                contributors: ['OpenPublisher Team']
            },
            {
                code: 'ar',
                nativeName: 'العربية',
                englishName: 'Arabic',
                dir: 'rtl',
                status: 'community',
                contributors: ['@Mohammed-OMAN2026', 'OpenPublisher Community']
            },
            {
                code: 'fil',
                nativeName: 'Filipino',
                englishName: 'Tagalog',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'de',
                nativeName: 'Deutsch',
                englishName: 'German',
                dir: 'ltr',
                status: 'community',
                contributors: ['@frankreibold', 'OpenPublisher Community']
            },
            {
                code: 'ja',
                nativeName: '日本語',
                englishName: 'Japanese',
                dir: 'ltr',
                status: 'community',
                contributors: ['@astraym66', 'OpenPublisher Community']
            },
            {
                code: 'es',
                nativeName: 'Español',
                englishName: 'Spanish',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'th',
                nativeName: 'ภาษาไทย',
                englishName: 'Thai',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'pt',
                nativeName: 'Português',
                englishName: 'Portuguese',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'it',
                nativeName: 'Italiano',
                englishName: 'Italian',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'fr',
                nativeName: 'Français',
                englishName: 'French',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'uk',
                nativeName: 'Українська',
                englishName: 'Ukrainian',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'nl',
                nativeName: 'Nederlands',
                englishName: 'Dutch',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'id',
                nativeName: 'Bahasa Indonesia',
                englishName: 'Indonesian',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'pl',
                nativeName: 'Polski',
                englishName: 'Polish',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'hi',
                nativeName: 'हिन्दी',
                englishName: 'Hindi',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'zh-cn',
                nativeName: '简体中文',
                englishName: 'Simplified Chinese',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'ro',
                nativeName: 'Română',
                englishName: 'Romanian',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'tr',
                nativeName: 'Türkçe',
                englishName: 'Turkish',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'da',
                nativeName: 'Dansk',
                englishName: 'Danish',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'el',
                nativeName: 'Ελληνικά',
                englishName: 'Greek',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'km',
                nativeName: 'ខ្មែរ',
                englishName: 'Khmer',
                dir: 'ltr',
                status: 'community',
                contributors: ['@brotac61-ops', 'OpenPublisher Community']
            },
            {
                code: 'ms',
                nativeName: 'Bahasa Melayu',
                englishName: 'Malay',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'cs',
                nativeName: 'Čeština',
                englishName: 'Czech',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'hu',
                nativeName: 'Magyar',
                englishName: 'Hungarian',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'sv',
                nativeName: 'Svenska',
                englishName: 'Swedish',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'sr',
                nativeName: 'Srpski',
                englishName: 'Serbian',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'ko',
                nativeName: '한국어',
                englishName: 'Korean',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'zh-tw',
                nativeName: '繁體中文',
                englishName: 'Traditional Chinese',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'vi',
                nativeName: 'Tiếng Việt',
                englishName: 'Vietnamese',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'nb',
                nativeName: 'Norsk',
                englishName: 'Norwegian',
                dir: 'ltr',
                status: 'community',
                contributors: ['OpenPublisher Community']
            },
            {
                code: 'ca',
                nativeName: 'Català',
                englishName: 'Catalan',
                dir: 'ltr',
                status: 'community',
                contributors: ['@cristinamartisala-design', 'OpenPublisher Community']
            }
        ]
    };

    const BUILTIN_EN_UI = {
        'lang.modal_title': 'Language & Region',
        'lang.modal_subtitle': 'Choose the display language for menus, toolbars, and dialogs. Your document canvas and page geometry always stay intact.',
        'lang.auto_option': 'Auto (Browser Default)',
        'lang.auto_detected': 'Detected: {0}',
        'lang.current_badge': 'Active',
        'lang.rtl_badge': 'RTL',
        'lang.contributors_prefix': 'Contributors: {0}',
        'lang.github_link': 'Help translate on GitHub',
        'lang.search_placeholder': 'Search languages...',
        'lang.no_matches': 'No matching languages found',
        'lang.clear_search': 'Clear search',
        'lang.count_tooltip': '{0} languages available',
        'lang.help_tooltip': 'Language & Region Help',
        'lang.button_label': 'Language',
        'lang.status_tooltip': 'Change Display Language',
        'lang.close': 'Done',
        'help.nav_forward': 'Forward',
        'ribbon.picture_placeholder': 'Placeholder',
        'doc.default_title': 'Publication{0}',
        'lang.request_card_title': 'Request a Language',
        'lang.request_card_subtitle': "Don't see yours? Let us know",
        'lang.request_modal_title': 'Request a New Language',
        'lang.request_modal_subtitle': 'Pick or type the language you would like to see in OpenPublisher. No GitHub account required.',
        'lang.request_input_label': 'Language',
        'lang.request_input_placeholder': 'Type or choose a language (e.g. Malay, Czech, Swedish)...',
        'lang.request_notes_label': 'Optional Notes',
        'lang.request_notes_placeholder': 'Script/region preference, or let us know if you would like to help review...',
        'lang.request_submit_github': 'Request on GitHub',
        'lang.request_submit_email': 'No GitHub? Email info@openpublisher.app',
        'lang.request_validation': 'Please enter or select a language name first.'
    };

    // Strict Safe-Zone Exclusions: NEVER translate or observe text inside user canvas, font lists, or editable content
    const SAFE_ZONE_SELECTOR = [
        '#paper',
        '#viewport',
        '.pub-element',
        '#doc-title',
        '#coord-display',
        '#splash-console',
        '#font-preloader',
        '#op-ribbon-font-list',
        '#op-float-font-list',
        '#ribbon-font-list',
        '#float-font-list',
        '#ribbon-font-label',
        '#float-font-label',
        '#ctx-font-label-text',
        '#ctx-font-label-wa',
        '.font-item',
        '[contenteditable="true"]',
        '[data-no-i18n]',
        '.notranslate',
        'script',
        'style',
        'code',
        'pre',
        'svg',
        'template',
        'noscript'
    ].join(', ');

    const SAFE_TAG_NAMES = new Set([
        'SCRIPT', 'STYLE', 'CODE', 'PRE', 'SVG', 'TEMPLATE', 'NOSCRIPT'
    ]);
    // Form controls whose attributes (placeholder, title, aria-label) SHOULD translate,
    // while their inner text nodes and .value MUST NEVER be read or modified.
    const TEXT_PROTECTED_TAG_NAMES = new Set(['TEXTAREA', 'INPUT']);

    const TRANSLATABLE_ATTRS = [
        { attr: 'title', explicitAttr: 'data-i18n-title' },
        { attr: 'placeholder', explicitAttr: 'data-i18n-placeholder' },
        { attr: 'aria-label', explicitAttr: 'data-i18n-aria' },
        { attr: 'label', explicitAttr: 'data-i18n-label', tagName: 'OPTGROUP' }
    ];

    // Lossless original English WeakMaps
    const textRecordMap = new WeakMap(); // Text -> { orig: string, applied: string }
    const brPairRecordMap = new WeakMap(); // Element -> { nodes, brs, origs, applied }
    const richRecordMap = new WeakMap(); // Element -> { key, origNodes, inlineShells, appliedLocale, appliedTranslation }
    const attrRecordMap = new WeakMap(); // Element -> { [attr]: { orig: string, applied: string } }

    const RICH_CONTAINER_TAGS = new Set(['P', 'LI', 'DD', 'TD', 'TH', 'DIV', 'LABEL', 'SPAN']);
    const RICH_INLINE_TAGS = new Set(['STRONG', 'B', 'EM', 'CODE', 'KBD', 'MARK', 'SMALL', 'SPAN', 'A']);

    const localeCache = new Map(); // code -> compiled locale bundle
    let manifestData = FALLBACK_MANIFEST;
    let savedPreference = 'auto';
    let activeLocaleCode = DEFAULT_LOCALE;
    let isApplyingDom = false;
    let observer = null;
    let pendingRoots = new Set();
    let pendingFullBody = false;
    let flushScheduled = false;
    let initialDomReady = false;
    let bootPromise = null;
    let hostBridgeDetected = false;
    let modalDragOffset = { x: 0, y: 0 };
    let activeModalDragCleanup = null;
    let closeModalDragOffset = { x: 0, y: 0 };
    let activeCloseModalDragCleanup = null;
    const changeListeners = new Set();

    // Exact inventory of desktop wrapper UI strings synced via OP_SYNC_WRAPPER_STRINGS
    const WRAPPER_SYNC_KEYS = [
        // 1. OpenPublisher App Menu & Preferences
        'About OpenPublisher',
        'Settings...',
        'Language...',
        'Toggle Dark Mode',
        'Preferences',
        'macOS Style Theme',
        'Windows Style Theme',
        'Open Application Data Folder',
        // 2. File Menu
        'File',
        'New Blank Publication',
        'Templates Gallery...',
        'Dashboard',
        'Open Publication...',
        'Open Recent',
        'Clear Recent History',
        'No Recent Publications',
        'Show in Finder',
        'Show in File Explorer',
        'Close Window',
        'Save',
        'Save As...',
        'Save as Template...',
        'Document Info',
        'Info',
        'Properties',
        'Protect Document',
        'Export',
        'Export as PDF...',
        'Export as XPS...',
        'Export as HTML...',
        'Export as Image (PNG/JPG)...',
        'Pack & Go...',
        'Email Page...',
        'Print...',
        'Booklet Print...',
        'Backup Manager...',
        'Previous Versions...',
        // 3. Edit Menu
        'Edit',
        'Undo',
        'Redo',
        'Cut',
        'Copy',
        'Paste',
        'Delete',
        'Select All',
        'Arrange',
        'Bring to Front',
        'Bring Forward',
        'Send Backward',
        'Send to Back',
        'Group / Ungroup',
        'Align',
        'Size & Position...',
        'Clipboard Scrapbook...',
        // 4. Insert Menu
        'Insert',
        'Text Box',
        'Styled Text Box',
        'Picture...',
        'Picture Placeholder',
        'Insert File...',
        'Shapes (AutoShapes)',
        'Arrows & Connectors',
        'WordArt (Beta)',
        'WordArt (Legacy)',
        'Clip Art',
        'Emojis',
        'Table',
        'Styled Table Templates',
        'Graphics & Page Elements',
        'Page Parts...',
        'Borders',
        'Border Art',
        'Progress Bar...',
        'Chart...',
        'Watermark...',
        'Marketing',
        'Ads...',
        'Coupons...',
        'QR Code...',
        'Text & References',
        'Header & Footer',
        'Page Number',
        'Business Info',
        'Symbol...',
        'Table of Contents...',
        'Insert Footnote',
        'Insert Endnote',
        'Puzzles & Games',
        'Word Search Studio...',
        'Crossword Builder...',
        'Codebreaker Grid...',
        'Cryptogram Frames...',
        'Connect the Dots...',
        'Bingo & Raffle...',
        'AI Studio',
        'AI Layout Assistant...',
        'AI Image...',
        'AI Vector...',
        // 5. Page Design Menu
        'Page Design',
        'Page Setup',
        'Margins',
        'Orientation',
        'Page Size',
        'Layout',
        'Guides',
        'Font Schemes...',
        'Theme Studio',
        'Remove Theme',
        'Remove Border',
        'Picture Tools',
        'Edit Picture',
        'Recolor',
        'Corrections',
        'Picture Frame...',
        'Crop',
        'Shape Crop',
        'Image Fit: Fill',
        'Image Fit: Fit',
        'Image Fit: Stretch',
        'Compress Pictures',
        'Reset Picture',
        'Table Tools',
        'Table Styles',
        'CSS Colors & Style',
        'Shading',
        // 6. Review Menu
        'Review',
        'Spelling',
        'Proofing Options...',
        'Thesaurus',
        'Word Count',
        'Design Checker',
        'Accessibility Checker',
        'Inspect Document',
        'Color Proofing',
        'Writing Analysis',
        'Readability',
        'Style',
        'Tone',
        'Keywords',
        'Statistics',
        'Focus Mode',
        // 7. View Menu
        'View',
        'Single Page',
        'Multi-Page',
        'Spreads Mode',
        'Cover Page Solo',
        'Zoom',
        'Zoom In',
        'Zoom Out',
        'Actual Size (100%)',
        'Fit to Page',
        'Fit to Width',
        'Show & Guides',
        'Snap To',
        'Bounds',
        'Paragraph Blocks',
        'Rulers',
        'Grid',
        'Baselines',
        'Scratch Area',
        'Classic Drag',
        'Dimensions',
        '3D View (Topology Inspector)',
        'Graphics Manager',
        'Selection Pane',
        'Presentation Preview',
        'Classroom Broadcast...',
        'Quick Actions Palette',
        'Export & Print Queue',
        // 8. Window Menu
        'Window',
        'Minimize',
        'Zoom / Maximize',
        'Pin on Top (Always on Top)',
        'Detached Panels',
        'Debug HUD',
        'IPC Sniffer & Console',
        'Backup Manager',
        'Previous Versions',
        'Bring All to Front',
        // 9. Help Menu
        'Help',
        'OpenPublisher Help',
        'Knowledge Base',
        'Clippy Assistant',
        'Developer Tools',
        'App DevTools',
        'View DevTools',
        'Restart in Safe Mode...',
        'First Run Wizard...',
        // Tray & Cross-Platform Menu Items
        'Hide to Tray',
        'Show Window',
        'Save Publication',
        'Recent Publications',
        'Presentation Preview...',
        'Export & Print Queue...',
        'Exit OpenPublisher',
        'Toggle Full Screen',
        'Symbols & Special Characters',
        'Header / Footer Toggle',
        'Clipboard Scrapbook',
        // Wrapper Chrome, Recent Files, Window Controls & Tooltips
        'Recent Files',
        'Recent Documents',
        'No recent files',
        'Clear History',
        'Close',
        'Maximize',
        'Switch to Windows Style',
        'Switch to Mac Style',
        'Export & Print Queue Monitor',
        'Broadcast to Classroom (Wi-Fi)',
        'No active document saved yet',
        'Pin window on top (Always on Top)',
        'Unpin window (Currently floating on top)',
        // Unsaved Changes Close Confirmation & OS Notifications
        'Unsaved Changes',
        'You have unsaved changes in this document.',
        'Do you want to save them before exiting?',
        "Don't Save",
        'Cancel',
        'Export Complete',
        'Your publication has been saved.',
        // v5.30.x Features Exposed to macOS Menu Bar
        'Multi-Column Text...',
        'Wrap Text',
        'Save as Picture...',
        // Detached & Docked Desktop Panels (Shared Controls)
        'Pop Out into Separate Window',
        'Dock into Main Window',
        'Dock back into OpenPublisher (Esc)',
        'Refresh',
        'Open Folder',
        'Page',
        'Pages',
        'page',
        'pages',
        'Size',
        'Unknown date',
        'Main window connection unavailable.',
        'Active Publication',
        'Untitled Publication',
        // Previous Versions Panel
        'version',
        'versions',
        'Active Document:',
        'None (Unsaved)',
        'None (Unsaved Document)',
        'Current document has not been saved to disk',
        'Only show current document',
        'Search version snapshots...',
        'Refresh versions list',
        'Take Snapshot',
        'Create a version snapshot of current document now',
        'Create a version snapshot of current document',
        'Save the document first before taking snapshots',
        'Open Versions Folder in File Explorer',
        'No previous version snapshots found.',
        'Snapshots are automatically created every 15 minutes when working on saved documents.',
        'Snapshot Time',
        'Document Title',
        'Age',
        'Just now',
        '1 min ago',
        'mins ago',
        '1 hour ago',
        'hours ago',
        'Yesterday',
        'days ago',
        'Select a version snapshot to preview or restore.',
        'Select a version snapshot to preview, restore, or open as copy.',
        'No snapshots available.',
        'Open as Copy',
        'Restore...',
        'Overwrite currently open document with this version',
        'Cannot overwrite: no document currently open',
        'Restore Previous Version?',
        'Restoring will overwrite your active publication file on disk:',
        'Snapshot to restore:',
        'Any unsaved changes in your current workspace will be replaced.',
        'Overwrite & Restore',
        'Snapshot file not found.',
        'You have unsaved changes in your current publication. Opening a copy of this version will replace your current working session. Do you want to proceed?',
        'Version Loaded as Copy',
        'Loaded snapshot as an independent copy. Use Save As to save it to disk.',
        'Could not read version file:',
        'Document Restored',
        'Could not restore version:',
        'Are you sure you want to permanently delete this snapshot?',
        'Could not delete snapshot:',
        'Are you sure you want to clear all previous versions for this document? This action cannot be undone.',
        'Are you sure you want to clear all previous versions across all projects? This action cannot be undone.',
        'Could not clear version history:',
        'No active document open to restore over. Use "Open as Copy" instead.',
        'Snapshot Created',
        'Manual version snapshot recorded.',
        '(Copy of Version)',
        // Export & Print Queue Monitor Panel
        'Connected',
        'Close Queue',
        'Ready',
        'Export PDF',
        'Export high-resolution vector PDF to Documents/OpenPublisher_Exports',
        'Export PNG',
        'Export publication page as PNG image',
        'Print',
        'Send publication to native Windows printer spooler',
        'Send publication to printer',
        'Active Jobs',
        'Completed',
        'Pipeline Priority',
        'NORMAL',
        'ABOVE_NORMAL',
        'Queue State',
        'IDLE',
        'PROCESSING',
        'All',
        'Active',
        'Open Export Folder',
        'Open Documents/OpenPublisher_Exports in Windows File Explorer',
        'Clear completed export records from list',
        'No active or queued exports',
        'Click "Export PDF" or "Export PNG" above to start background rendering.',
        'Export Artifact',
        'PDF Print Engine',
        'Print Spooler',
        'Preparing Publication in Print Engine...',
        'Spooling to',
        'Print Engine (Save as PDF)',
        'Vector Spool',
        'Spool Output',
        'Print Dialog Ready',
        'Sent to Print Spooler',
        'Rendering Page',
        'Export Completed',
        'Cancelled',
        'Open File',
        'Show in Folder',
        'Output:',
        'macOS CUPS Print Subsystem',
        'Windows Print Subsystem',
        'Linux CUPS Print Subsystem',
        'Output Directory:',
        'Process:',
        'OpenPublisher Node Pipeline',
        // Document Presentation Preview Panel
        'Document Presentation Preview',
        'Live sync connected',
        'Toggle Slide / Fullscreen Mode (F11)',
        'Close Preview',
        'of',
        'Fit Page',
        'Fit Entire Page in Window',
        'Fit Width',
        'Fit Page Width',
        'Zoom Out (-)',
        'Zoom In (+)',
        'Backdrop:',
        'Dark Slate Backdrop',
        'Pitch Black (Presentation)',
        'Light Paper Backdrop',
        'Transparency Checkerboard',
        'Live Sync',
        'Automatically update preview when changes occur in editor',
        'Manually request live canvas from OpenPublisher',
        'Connecting to OpenPublisher Live Canvas...',
        'Exit Presentation Mode (Esc / F11)',
        'Connected to Live Document Canvas',
        'Live Synced:',
        'Scale:',
        // Backup Manager Panel
        'backup',
        'backups',
        'Search backups...',
        'Refresh backup list',
        'Open Backup Folder in File Explorer',
        'No Backups Found',
        'Backups are automatically preserved in your system recovery folder each time you save an existing publication.',
        'No backups matching',
        'Publication Name',
        'Date Modified',
        'Select a backup to view details.',
        'Select a backup from the list to preview or open.',
        'No backups found.',
        'Delete Backup',
        'Open as Backup',
        'Backup file not found.',
        'You have unsaved changes in your current publication. Opening this backup will replace current changes in the editor. Do you want to proceed?',
        '(Backup)',
        'Backup Loaded',
        'Could not read backup file:',
        'Are you sure you want to permanently delete this backup?',
        'Could not delete backup:'
    ];

    function normalizePhraseKey(raw) {
        if (raw === null || raw === undefined) return '';
        return String(raw)
            .replace(/\u00A0/g, ' ')
            .replace(/\s*\u2014\s*/g, ' - ')
            .replace(/\s+/g, ' ')
            .trim();
    }

    function escapeRegExp(str) {
        return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    function flattenPhrasesObject(phrasesObj) {
        const exact = new Map();
        const lower = new Map();
        if (!phrasesObj || typeof phrasesObj !== 'object') {
            return { exact, lower };
        }
        const ingest = (k, v) => {
            if (typeof v !== 'string') return;
            const normK = normalizePhraseKey(k);
            const normV = v.replace(/\s*\u2014\s*/g, ' - ').trim();
            if (!normK || !normV) return;
            exact.set(normK, normV);
            const lk = normK.toLowerCase();
            if (!lower.has(lk)) lower.set(lk, normV);
        };
        Object.keys(phrasesObj).forEach((key) => {
            if (key === '_comment' || key === '_meta') return;
            const val = phrasesObj[key];
            if (typeof val === 'string') {
                ingest(key, val);
            } else if (val && typeof val === 'object' && !Array.isArray(val)) {
                Object.keys(val).forEach((subKey) => {
                    ingest(subKey, val[subKey]);
                });
            }
        });
        return { exact, lower };
    }

    function compilePatternRules(patternsObj) {
        const rules = [];
        if (!patternsObj || typeof patternsObj !== 'object') return rules;
        Object.keys(patternsObj).forEach((tmplKey) => {
            const targetTemplate = patternsObj[tmplKey];
            if (typeof targetTemplate !== 'string' || !targetTemplate.trim()) return;
            const normTmpl = normalizePhraseKey(tmplKey);
            if (!normTmpl || !/\{\d+\}/.test(normTmpl)) return;

            const slotOrder = [];
            const parts = normTmpl.split(/(\{\d+\})/g);
            let regexStr = '^';
            for (let i = 0; i < parts.length; i++) {
                const part = parts[i];
                if (!part) continue;
                const m = part.match(/^\{(\d+)\}$/);
                if (m) {
                    slotOrder.push(Number(m[1]));
                    const isLast = (i === parts.length - 1 || parts.slice(i + 1).every(p => !p));
                    regexStr += isLast ? '(.+)' : '(.+?)';
                } else {
                    regexStr += escapeRegExp(part).replace(/\\ /g, '\\s+');
                }
            }
            regexStr += '$';
            try {
                rules.push({
                    key: normTmpl,
                    regex: new RegExp(regexStr, 'i'),
                    slotOrder,
                    template: targetTemplate
                });
            } catch (_) {}
        });
        return rules;
    }

    function compileLocaleBundle(code, rawJson) {
        const data = (rawJson && typeof rawJson === 'object') ? rawJson : {};
        const ui = Object.assign({}, code === 'en' ? BUILTIN_EN_UI : {}, data.ui || {});
        const { exact, lower } = flattenPhrasesObject(data.phrases || {});
        const patterns = compilePatternRules(data.patterns || {});
        return {
            code,
            meta: data._meta || {},
            ui,
            exact,
            lower,
            patterns
        };
    }

    function interpolateParams(template, params) {
        if (!params || typeof template !== 'string') return template;
        return template.replace(/\{(\w+)\}/g, (full, token) => {
            if (Array.isArray(params)) {
                const idx = Number(token);
                return (Number.isInteger(idx) && params[idx] !== undefined) ? String(params[idx]) : full;
            }
            if (typeof params === 'object' && params[token] !== undefined) {
                return String(params[token]);
            }
            return full;
        });
    }

    function isDesktopWrapperEnvironment() {
        if (typeof window === 'undefined') return false;
        if (
            hostBridgeDetected ||
            window.__OP_DESKTOP_CLIENT__ ||
            window.__OP_HOST_WRAPPER__ ||
            window._isDesktopClient ||
            window._desktopBridgeActive ||
            window.OP_Desktop_API ||
            window._opBridgeActive ||
            (window.desktopIPC && window.desktopIPC.isDesktop) ||
            (Array.isArray(window.__OP_HOST_LANGUAGES__) && window.__OP_HOST_LANGUAGES__.length > 0) ||
            (typeof window.__OP_HOST_LOCALE__ === 'string' && window.__OP_HOST_LOCALE__.trim().length > 0)
        ) {
            return true;
        }
        if (typeof window.isDesktopApp === 'function') {
            try { if (window.isDesktopApp()) return true; } catch (_) {}
        }
        if (typeof navigator !== 'undefined' && navigator.userAgent) {
            if (/OpenPublisher|nwjs|nw\.js|node-webkit|Electron/i.test(navigator.userAgent)) {
                return true;
            }
        }
        return false;
    }

    const LOCALE_ALIASES = {
        tl: 'fil',
        in: 'id',
        gr: 'el',
        km: 'km',
        'km-kh': 'km',
        ms: 'ms',
        'ms-my': 'ms',
        'ms-sg': 'ms',
        'ms-bn': 'ms',
        zsm: 'ms',
        cs: 'cs',
        'cs-cz': 'cs',
        hu: 'hu',
        'hu-hu': 'hu',
        sv: 'sv',
        'sv-se': 'sv',
        'sv-fi': 'sv',
        sr: 'sr',
        'sr-rs': 'sr',
        'sr-latn': 'sr',
        'sr-latn-rs': 'sr',
        'sr-me': 'sr',
        'sr-ba': 'sr',
        ko: 'ko',
        'ko-kr': 'ko',
        'zh-tw': 'zh-tw',
        'zh-hk': 'zh-tw',
        'zh-mo': 'zh-tw',
        'zh-hant': 'zh-tw',
        'zh-hant-tw': 'zh-tw',
        'zh-hant-hk': 'zh-tw',
        vi: 'vi',
        'vi-vn': 'vi',
        nb: 'nb',
        'nb-no': 'nb',
        no: 'nb',
        'no-no': 'nb',
        nn: 'nb',
        'nn-no': 'nb',
        ca: 'ca',
        'ca-es': 'ca',
        'ca-ad': 'ca',
        'ca-fr': 'ca',
        'ca-it': 'ca',
        'ca-valencia': 'ca',
        val: 'ca',
        zh: 'zh-cn',
        'zh-cn': 'zh-cn',
        'zh-sg': 'zh-cn',
        'zh-hans': 'zh-cn',
        'zh-hans-cn': 'zh-cn',
        'zh-hans-sg': 'zh-cn'
    };

    function getLocaleInfo(code) {
        const list = (manifestData && Array.isArray(manifestData.locales)) ? manifestData.locales : FALLBACK_MANIFEST.locales;
        return list.find(l => l.code === code) || null;
    }

    function resolveLocaleCodeAlias(code) {
        const clean = String(code || '').trim().toLowerCase().replace(/_/g, '-');
        if (!clean) return null;
        if (clean === 'zh-tw' || clean === 'zh-hk' || clean === 'zh-mo' || clean.startsWith('zh-hant')) {
            return getLocaleInfo('zh-tw') ? 'zh-tw' : null;
        }
        if (clean === 'ko-kp' || clean.startsWith('ko-kp-')) {
            return null;
        }
        if (getLocaleInfo(clean)) return clean;
        if (LOCALE_ALIASES[clean] && getLocaleInfo(LOCALE_ALIASES[clean])) return LOCALE_ALIASES[clean];
        const primary = clean.split('-')[0];
        if (primary) {
            if (getLocaleInfo(primary)) return primary;
            if (LOCALE_ALIASES[primary] && getLocaleInfo(LOCALE_ALIASES[primary])) return LOCALE_ALIASES[primary];
        }
        return null;
    }

    function normalizeHostLocaleList(input) {
        const out = [];
        const add = (val) => {
            if (typeof val !== 'string') return;
            const trimmed = val.trim();
            if (trimmed && !out.includes(trimmed)) out.push(trimmed);
        };
        if (Array.isArray(input)) {
            input.forEach(add);
        } else if (typeof input === 'string') {
            add(input);
        } else if (input && typeof input === 'object') {
            if (Array.isArray(input.languages)) input.languages.forEach(add);
            if (typeof input.locale === 'string') add(input.locale);
            if (typeof input.lang === 'string') add(input.lang);
        }
        return out;
    }

    function detectBrowserLocale() {
        const candidates = [];
        if (typeof window !== 'undefined') {
            if (Array.isArray(window.__OP_HOST_LANGUAGES__)) {
                for (let i = 0; i < window.__OP_HOST_LANGUAGES__.length; i++) {
                    if (typeof window.__OP_HOST_LANGUAGES__[i] === 'string' && window.__OP_HOST_LANGUAGES__[i].trim()) {
                        candidates.push(window.__OP_HOST_LANGUAGES__[i].trim());
                    }
                }
            }
            if (typeof window.__OP_HOST_LOCALE__ === 'string' && window.__OP_HOST_LOCALE__.trim()) {
                candidates.push(window.__OP_HOST_LOCALE__.trim());
            }
        }
        if (typeof navigator !== 'undefined') {
            if (Array.isArray(navigator.languages)) candidates.push(...navigator.languages);
            if (navigator.language) candidates.push(navigator.language);
            if (navigator.userLanguage) candidates.push(navigator.userLanguage);
        }
        for (let i = 0; i < candidates.length; i++) {
            const matched = resolveLocaleCodeAlias(candidates[i]);
            if (matched) return matched;
        }
        return (manifestData && manifestData.defaultLocale) || DEFAULT_LOCALE;
    }

    function pushWrapperStrings(force = false) {
        if (!force && !isDesktopWrapperEnvironment()) {
            return null;
        }
        const strings = {};
        for (let i = 0; i < WRAPPER_SYNC_KEYS.length; i++) {
            const key = WRAPPER_SYNC_KEYS[i];
            strings[key] = translateKeyOrPhrase(key);
        }
        const payload = {
            type: 'OP_SYNC_WRAPPER_STRINGS',
            lang: activeLocaleCode,
            dir: getDirection(),
            strings
        };
        try {
            console.log('OP_IPC:' + JSON.stringify(payload));
        } catch (_) {}
        return payload;
    }

    async function applyHostLocale(langs) {
        hostBridgeDetected = true;
        const normalized = normalizeHostLocaleList(langs);
        if (normalized.length > 0 && typeof window !== 'undefined') {
            window.__OP_HOST_LANGUAGES__ = normalized;
            window.__OP_HOST_LOCALE__ = normalized[0];
        }

        if (bootPromise) {
            try { await bootPromise; } catch (_) {}
        }

        renderOpenLanguageModalIfVisible();

        if (savedPreference === 'auto') {
            const nextEffective = resolveEffectiveLocale('auto');
            if (initialDomReady) {
                if (nextEffective !== activeLocaleCode) {
                    return await applyLanguageChoice('auto', { persist: false });
                }
                pushWrapperStrings(true);
            }
        } else if (initialDomReady) {
            pushWrapperStrings(true);
        }

        return activeLocaleCode;
    }

    function emitDesktopCloseConfirm(action) {
        const payload = { type: 'OP_CONFIRM_CLOSE', action };
        try {
            console.log('OP_IPC:' + JSON.stringify(payload));
        } catch (_) {}
        return payload;
    }

    function isDocumentDirtyForDesktopClose(options) {
        if (typeof options === 'boolean') return options;
        if (options && typeof options.forceDirty === 'boolean') return options.forceDirty;

        try {
            const dash = document.getElementById('dashboard-overlay');
            const isDashOpen = !!(dash && window.getComputedStyle(dash).display !== 'none');

            if (typeof window.state !== 'undefined' && window.state && Array.isArray(window.state.pages)) {
                if (typeof window.serializeCurrentPage === 'function' && !isDashOpen) {
                    try {
                        window.state.pages[window.state.currentPageIndex] = window.serializeCurrentPage();
                    } catch (_) {}
                }

                let hasContent = false;
                for (let i = 0; i < window.state.pages.length; i++) {
                    const p = window.state.pages[i];
                    if (!p) continue;
                    if (Array.isArray(p.elements) && p.elements.length > 0) { hasContent = true; break; }
                    if (Array.isArray(p.layers) && p.layers.length > 0) { hasContent = true; break; }
                }
                if (!hasContent) {
                    const paper = document.getElementById('paper');
                    if (paper && paper.querySelector('.pub-element:not(.master-page-element)')) {
                        hasContent = true;
                    }
                }
                if (!hasContent) return false;

                if (window._lastSavedData !== undefined && window._lastSavedData !== null) {
                    return JSON.stringify(window.state.pages) !== window._lastSavedData;
                }
                if (Array.isArray(window.state.history) && window.state.historyIndex > 0) {
                    return true;
                }
            }

            const titleEl = document.getElementById('doc-title');
            if (titleEl && / \*$/.test(String(titleEl.innerText || titleEl.textContent || ''))) {
                return true;
            }
            const dirtyStyle = document.getElementById('doc-dirty-style');
            if (dirtyStyle && String(dirtyStyle.textContent || '').includes('(*)')) {
                return true;
            }
        } catch (_) {}

        return false;
    }

    function wireDesktopCloseModalDrag(card, header) {
        if (activeCloseModalDragCleanup) {
            activeCloseModalDragCleanup();
            activeCloseModalDragCleanup = null;
        }
        if (!card || !header) return;

        closeModalDragOffset = { x: 0, y: 0 };
        card.style.transform = 'translate(0px, 0px)';

        let dragging = false;
        let activePointerId = null;
        let startX = 0;
        let startY = 0;
        let baseOffsetX = 0;
        let baseOffsetY = 0;
        let minDx = -Infinity;
        let maxDx = Infinity;
        let minDy = -Infinity;
        let maxDy = Infinity;

        const onPointerMove = (e) => {
            if (!dragging) return;
            if (activePointerId !== null && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
            e.preventDefault();
            const rawX = baseOffsetX + (e.clientX - startX);
            const rawY = baseOffsetY + (e.clientY - startY);
            const clampedX = Math.max(minDx, Math.min(maxDx, rawX));
            const clampedY = Math.max(minDy, Math.min(maxDy, rawY));
            closeModalDragOffset.x = clampedX;
            closeModalDragOffset.y = clampedY;
            card.style.transform = `translate(${clampedX}px, ${clampedY}px)`;
        };

        const stopDrag = (e) => {
            if (!dragging) return;
            if (activePointerId !== null && e && e.pointerId !== undefined && e.pointerId !== activePointerId) return;
            dragging = false;
            activePointerId = null;
            window.removeEventListener('pointermove', onPointerMove);
            window.removeEventListener('pointerup', stopDrag);
            window.removeEventListener('pointercancel', stopDrag);
            document.removeEventListener('mousemove', onPointerMove);
            document.removeEventListener('mouseup', stopDrag);
        };

        const startDrag = (e) => {
            if (e.button !== undefined && e.button !== 0) return;
            if (e.target && e.target.closest && e.target.closest('.op-dialog-header-actions, .custom-dialog-close, button, input, a')) return;
            e.preventDefault();
            const rect = card.getBoundingClientRect();
            const baseLeft = rect.left - closeModalDragOffset.x;
            const baseTop = rect.top - closeModalDragOffset.y;
            const margin = 8;
            const vw = window.innerWidth || document.documentElement.clientWidth || 1024;
            const vh = window.innerHeight || document.documentElement.clientHeight || 768;
            minDx = Math.min(0, margin - baseLeft);
            maxDx = Math.max(0, (vw - margin) - (baseLeft + rect.width));
            minDy = Math.min(0, margin - baseTop);
            maxDy = Math.max(0, (vh - margin) - (baseTop + rect.height));

            dragging = true;
            activePointerId = (e.pointerId !== undefined) ? e.pointerId : null;
            startX = e.clientX;
            startY = e.clientY;
            baseOffsetX = closeModalDragOffset.x;
            baseOffsetY = closeModalDragOffset.y;

            if (activePointerId !== null) {
                window.addEventListener('pointermove', onPointerMove);
                window.addEventListener('pointerup', stopDrag);
                window.addEventListener('pointercancel', stopDrag);
            } else {
                document.addEventListener('mousemove', onPointerMove);
                document.addEventListener('mouseup', stopDrag);
            }
        };

        const usePointer = typeof window !== 'undefined' && 'PointerEvent' in window;
        if (usePointer) {
            header.addEventListener('pointerdown', startDrag);
        } else {
            header.addEventListener('mousedown', startDrag);
        }

        activeCloseModalDragCleanup = () => {
            stopDrag();
            if (usePointer) {
                header.removeEventListener('pointerdown', startDrag);
            } else {
                header.removeEventListener('mousedown', startDrag);
            }
        };
    }

    function closeDesktopCloseModal(action) {
        if (activeCloseModalDragCleanup) {
            activeCloseModalDragCleanup();
            activeCloseModalDragCleanup = null;
        }
        closeModalDragOffset = { x: 0, y: 0 };
        const overlay = document.getElementById('op-desktop-close-overlay');
        if (overlay) {
            overlay.style.display = 'none';
            if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        }
        if (action) {
            emitDesktopCloseConfirm(action);
        }
    }

    function handleDesktopCloseRequest(options) {
        hostBridgeDetected = true;
        const isDirty = isDocumentDirtyForDesktopClose(options);
        if (!isDirty) {
            emitDesktopCloseConfirm('close');
            return { dirty: false, action: 'close' };
        }

        const existing = document.getElementById('op-desktop-close-overlay');
        if (existing && existing.style.display !== 'none') {
            const saveBtn = existing.querySelector('#op-desktop-close-save');
            if (saveBtn) { try { saveBtn.focus(); } catch (_) {} }
            return { dirty: true, action: 'pending' };
        }

        const titleTxt = translateKeyOrPhrase('Unsaved Changes');
        const closeTxt = translateKeyOrPhrase('Close');
        const headlineTxt = translateKeyOrPhrase('You have unsaved changes in this document.');
        const bodyTxt = translateKeyOrPhrase('Do you want to save them before exiting?');
        const saveTxt = translateKeyOrPhrase('Save');
        const dontSaveTxt = translateKeyOrPhrase("Don't Save");
        const cancelTxt = translateKeyOrPhrase('Cancel');

        const overlay = document.createElement('div');
        overlay.id = 'op-desktop-close-overlay';
        overlay.className = 'op-desktop-close-overlay';
        overlay.setAttribute('data-html2canvas-ignore', 'true');
        overlay.setAttribute('data-no-i18n', 'true');
        overlay.innerHTML = `
            <div class="op-desktop-close-card" id="op-desktop-close-dialog" role="alertdialog" aria-modal="true" aria-labelledby="op-desktop-close-title" aria-describedby="op-desktop-close-desc">
                <div class="op-desktop-close-header" id="op-desktop-close-header">
                    <h3 class="op-desktop-close-title" id="op-desktop-close-title">${escapeHtml(titleTxt)}</h3>
                    <div class="op-dialog-header-actions">
                        <button type="button" class="custom-dialog-close op-desktop-close-x" id="op-desktop-close-x" title="${escapeHtml(closeTxt)}" aria-label="${escapeHtml(closeTxt)}">
                            <i class="fas fa-times" aria-hidden="true"></i>
                        </button>
                    </div>
                </div>
                <div class="op-desktop-close-body" id="op-desktop-close-desc">
                    <div class="op-desktop-close-headline">${escapeHtml(headlineTxt)}</div>
                    <div class="op-desktop-close-message">${escapeHtml(bodyTxt)}</div>
                </div>
                <div class="op-desktop-close-footer">
                    <button type="button" class="op-desktop-close-btn op-desktop-close-btn-cancel" id="op-desktop-close-cancel">${escapeHtml(cancelTxt)}</button>
                    <button type="button" class="op-desktop-close-btn op-desktop-close-btn-danger" id="op-desktop-close-dont-save">${escapeHtml(dontSaveTxt)}</button>
                    <button type="button" class="op-desktop-close-btn op-desktop-close-btn-primary" id="op-desktop-close-save">${escapeHtml(saveTxt)}</button>
                </div>
            </div>
        `;

        overlay.addEventListener('mousedown', (e) => {
            if (e.target === overlay) {
                const box = overlay.querySelector('#op-desktop-close-dialog');
                if (box && typeof window.triggerModalPulse === 'function') {
                    window.triggerModalPulse(box);
                }
            }
        });

        document.body.appendChild(overlay);

        const card = overlay.querySelector('#op-desktop-close-dialog');
        const header = overlay.querySelector('#op-desktop-close-header');
        wireDesktopCloseModalDrag(card, header);

        const btnX = overlay.querySelector('#op-desktop-close-x');
        const btnCancel = overlay.querySelector('#op-desktop-close-cancel');
        const btnDontSave = overlay.querySelector('#op-desktop-close-dont-save');
        const btnSave = overlay.querySelector('#op-desktop-close-save');

        if (btnX) btnX.onclick = () => closeDesktopCloseModal('cancel');
        if (btnCancel) btnCancel.onclick = () => closeDesktopCloseModal('cancel');
        if (btnDontSave) btnDontSave.onclick = () => closeDesktopCloseModal('close');
        if (btnSave) {
            btnSave.onclick = () => {
                closeDesktopCloseModal('save_and_close');
                if (options && options.triggerWebSave === true && typeof window.saveDocument === 'function') {
                    try { window.saveDocument(); } catch (_) {}
                }
            };
            try { btnSave.focus(); } catch (_) {}
        }

        return { dirty: true, action: 'pending' };
    }

    function readSavedPreference() {
        try {
            const val = localStorage.getItem(STORAGE_KEY);
            if (!val || val === 'auto') return 'auto';
            const resolved = resolveLocaleCodeAlias(val);
            if (resolved && getLocaleInfo(resolved)) return resolved;
        } catch (_) {}
        return 'auto';
    }

    function resolveEffectiveLocale(pref) {
        if (pref && pref !== 'auto' && getLocaleInfo(pref)) {
            return pref;
        }
        return detectBrowserLocale();
    }

    async function fetchJsonSafe(relPath) {
        try {
            const res = await fetch(relPath, { cache: 'no-cache' });
            if (!res.ok) return null;
            return await res.json();
        } catch (_) {
            return null;
        }
    }

    async function loadManifest() {
        const loaded = await fetchJsonSafe('./locales/manifest.json');
        if (loaded && Array.isArray(loaded.locales) && loaded.locales.length > 0) {
            manifestData = loaded;
        }
        return manifestData;
    }

    async function ensureLocaleLoaded(code) {
        const cleanCode = String(code || DEFAULT_LOCALE).toLowerCase();
        if (localeCache.has(cleanCode)) return localeCache.get(cleanCode);
        const raw = await fetchJsonSafe(`./locales/${cleanCode}.json`);
        const compiled = compileLocaleBundle(cleanCode, raw || {});
        localeCache.set(cleanCode, compiled);
        return compiled;
    }

    function lookupPhraseTranslation(rawEnglishText) {
        const norm = normalizePhraseKey(rawEnglishText);
        if (!norm) return null;

        if (activeLocaleCode === DEFAULT_LOCALE) {
            return null;
        }

        const activeBundle = localeCache.get(activeLocaleCode);
        if (!activeBundle) return null;

        if (activeBundle.ui[norm]) return activeBundle.ui[norm];
        if (activeBundle.exact.has(norm)) return activeBundle.exact.get(norm);

        const lowerKey = norm.toLowerCase();
        if (activeBundle.lower.has(lowerKey)) return activeBundle.lower.get(lowerKey);

        for (let i = 0; i < activeBundle.patterns.length; i++) {
            const rule = activeBundle.patterns[i];
            const m = norm.match(rule.regex);
            if (m) {
                const slotValues = [];
                for (let j = 0; j < rule.slotOrder.length; j++) {
                    slotValues[rule.slotOrder[j]] = m[j + 1];
                }
                return interpolateParams(rule.template, slotValues);
            }
        }

        return null;
    }

    function translateKeyOrPhrase(keyOrText, params, fallback) {
        if (keyOrText === null || keyOrText === undefined) return '';
        const rawKey = String(keyOrText);
        const activeBundle = localeCache.get(activeLocaleCode);
        const enBundle = localeCache.get(DEFAULT_LOCALE);

        let resolved = null;

        if (activeBundle && activeBundle.ui[rawKey] !== undefined) {
            resolved = activeBundle.ui[rawKey];
        } else if (activeLocaleCode !== DEFAULT_LOCALE) {
            resolved = lookupPhraseTranslation(rawKey);
        }

        if (resolved === null || resolved === undefined) {
            if (enBundle && enBundle.ui[rawKey] !== undefined) {
                resolved = enBundle.ui[rawKey];
            } else if (BUILTIN_EN_UI[rawKey] !== undefined) {
                resolved = BUILTIN_EN_UI[rawKey];
            } else if (enBundle) {
                const norm = normalizePhraseKey(rawKey);
                if (enBundle.exact.has(norm)) resolved = enBundle.exact.get(norm);
                else if (enBundle.lower.has(norm.toLowerCase())) resolved = enBundle.lower.get(norm.toLowerCase());
            }
        }

        if (resolved === null || resolved === undefined) {
            resolved = (fallback !== undefined && fallback !== null) ? String(fallback) : rawKey;
        }

        return interpolateParams(resolved, params);
    }

    function isNodeInSafeZone(node) {
        if (!node) return true;
        const el = (node.nodeType === 1) ? node : node.parentElement;
        if (!el) return true;
        if (SAFE_TAG_NAMES.has(el.tagName)) return true;
        if (node.nodeType === 3 && TEXT_PROTECTED_TAG_NAMES.has(el.tagName)) return true;
        if (el.isContentEditable) return true;
        if (typeof el.closest === 'function' && el.closest(SAFE_ZONE_SELECTOR)) return true;
        return false;
    }

    function preserveOuterWhitespace(origRaw, translatedTrimmed) {
        const leadMatch = origRaw.match(/^\s*/);
        const trailMatch = origRaw.match(/\s*$/);
        const lead = leadMatch ? leadMatch[0] : '';
        const trail = trailMatch ? trailMatch[0] : '';
        return lead + translatedTrimmed + trail;
    }

    function splitTranslationAcrossLines(translated, lineCount) {
        const clean = String(translated || '').trim();
        const n = Math.max(1, lineCount || 2);
        if (!clean) return Array(n).fill('');
        if (clean.includes('\n')) {
            const rawLines = clean.split(/\n+/).map(s => s.trim()).filter(Boolean);
            const out = [];
            for (let i = 0; i < n; i++) {
                if (i < n - 1) out.push(rawLines[i] || '');
                else out.push(rawLines.slice(i).join(' '));
            }
            return out;
        }
        const words = clean.split(/\s+/).filter(Boolean);
        if (words.length <= 1 || n === 1) {
            return [clean].concat(Array(n - 1).fill(''));
        }
        if (words.length <= n) {
            return words.concat(Array(n - words.length).fill(''));
        }
        const out = [];
        let cursor = 0;
        for (let lineIdx = 0; lineIdx < n; lineIdx++) {
            const remainingLines = n - lineIdx;
            const remainingWords = words.length - cursor;
            const take = (lineIdx === n - 1) ? remainingWords : Math.max(1, Math.round(remainingWords / remainingLines));
            out.push(words.slice(cursor, cursor + take).join(' '));
            cursor += take;
        }
        return out;
    }

    function tryProcessBrPairElement(el, handledTextNodes) {
        if (!el || TEXT_PROTECTED_TAG_NAMES.has(el.tagName) || !el.childNodes || el.childNodes.length < 3 || el.childNodes.length > 10) return;

        let rec = brPairRecordMap.get(el);
        const hasValidExistingRec = Boolean(
            rec &&
            rec.nodes.length >= 2 &&
            rec.brs.length === rec.nodes.length - 1 &&
            rec.nodes.every(n => n && n.parentNode === el) &&
            rec.brs.every(b => b && b.parentNode === el)
        );

        let textNodes;
        let brNodes;

        if (hasValidExistingRec) {
            textNodes = rec.nodes;
            brNodes = rec.brs;
            for (let i = 0; i < textNodes.length; i++) {
                if (textNodes[i].nodeValue !== rec.applied[i]) {
                    rec.origs[i] = textNodes[i].nodeValue;
                }
            }
        } else {
            // Detect elements containing [optional leading icon(s)] + Text + (<br> + Text)+ + [optional trailing icon(s)]
            textNodes = [];
            brNodes = [];
            let seenFirstText = false;
            let seenTrailingIcon = false;

            for (let i = 0; i < el.childNodes.length; i++) {
                const child = el.childNodes[i];
                if (child.nodeType === 8) continue;
                if (child.nodeType === 1) {
                    if (child.tagName === 'BR' && seenFirstText && !seenTrailingIcon && brNodes.length === textNodes.length - 1) {
                        brNodes.push(child);
                        continue;
                    }
                    if (child.tagName === 'I' || child.tagName === 'IMG' || child.tagName === 'SVG') {
                        if (seenFirstText) {
                            seenTrailingIcon = true;
                        }
                        continue;
                    }
                    return;
                }
                if (child.nodeType === 3) {
                    const trimmed = child.nodeValue.trim();
                    if (!trimmed) continue;
                    if (seenTrailingIcon) return;
                    if (!seenFirstText) {
                        seenFirstText = true;
                        textNodes.push(child);
                    } else if (brNodes.length === textNodes.length) {
                        textNodes.push(child);
                    } else {
                        return;
                    }
                }
            }

            if (textNodes.length < 2 || brNodes.length !== textNodes.length - 1) return;

            rec = {
                nodes: textNodes.slice(),
                brs: brNodes.slice(),
                origs: textNodes.map(n => n.nodeValue),
                applied: textNodes.map(n => n.nodeValue)
            };
            brPairRecordMap.set(el, rec);
        }

        const restoreOriginalBrLines = () => {
            for (let i = 0; i < textNodes.length; i++) {
                if (textNodes[i].nodeValue !== rec.origs[i]) textNodes[i].nodeValue = rec.origs[i];
                rec.applied[i] = rec.origs[i];
                handledTextNodes.add(textNodes[i]);
            }
            brNodes.forEach((brEl) => {
                if (brEl.dataset && brEl.dataset.i18nBrHidden === '1') {
                    brEl.style.display = '';
                    delete brEl.dataset.i18nBrHidden;
                }
            });
        };

        if (activeLocaleCode === DEFAULT_LOCALE) {
            restoreOriginalBrLines();
            return;
        }

        const combinedKey = normalizePhraseKey(rec.origs.join(' '));
        const tr = lookupPhraseTranslation(combinedKey);
        if (!tr) {
            restoreOriginalBrLines();
            return;
        }

        const lines = splitTranslationAcrossLines(tr, textNodes.length);
        for (let i = 0; i < textNodes.length; i++) {
            const lineTxt = lines[i] || '';
            const nextVal = lineTxt ? preserveOuterWhitespace(rec.origs[i], lineTxt) : '';
            if (textNodes[i].nodeValue !== nextVal) textNodes[i].nodeValue = nextVal;
            rec.applied[i] = nextVal;
            handledTextNodes.add(textNodes[i]);
            if (i > 0) {
                const brEl = brNodes[i - 1];
                if (!lineTxt) {
                    brEl.style.display = 'none';
                    if (brEl.dataset) brEl.dataset.i18nBrHidden = '1';
                } else if (brEl.dataset && brEl.dataset.i18nBrHidden === '1') {
                    brEl.style.display = '';
                    delete brEl.dataset.i18nBrHidden;
                }
            }
        }
    }

    function processTextNode(textNode, handledTextNodes) {
        if (!textNode || handledTextNodes.has(textNode)) return;
        const currentVal = textNode.nodeValue;
        if (!currentVal && !textRecordMap.has(textNode)) return;

        let rec = textRecordMap.get(textNode);
        if (!rec) {
            if (!currentVal || !currentVal.trim()) return;
            rec = { orig: currentVal, applied: currentVal };
            textRecordMap.set(textNode, rec);
        } else if (currentVal !== rec.applied) {
            // App dynamically changed this text node in JS; update stored English baseline
            rec.orig = currentVal;
        }

        if (activeLocaleCode === DEFAULT_LOCALE) {
            if (textNode.nodeValue !== rec.orig) {
                textNode.nodeValue = rec.orig;
            }
            rec.applied = rec.orig;
            return;
        }

        const tr = lookupPhraseTranslation(rec.orig);
        if (tr) {
            const formatted = preserveOuterWhitespace(rec.orig, tr);
            if (textNode.nodeValue !== formatted) {
                textNode.nodeValue = formatted;
            }
            rec.applied = formatted;
        } else if (textNode.nodeValue !== rec.orig) {
            textNode.nodeValue = rec.orig;
            rec.applied = rec.orig;
        }
    }

    function markDescendantTextNodesHandled(el, handledTextNodes) {
        if (!el || !handledTextNodes) return;
        const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
        let n = w.nextNode();
        while (n) {
            handledTextNodes.add(n);
            n = w.nextNode();
        }
    }

    function tryProcessInlineRichElement(el, handledTextNodes) {
        if (!el || el.nodeType !== 1) return;
        if (TEXT_PROTECTED_TAG_NAMES.has(el.tagName)) return;
        if (!RICH_CONTAINER_TAGS.has(el.tagName)) return;
        if (el.hasAttribute('data-i18n') || el.hasAttribute('data-no-i18n')) return;

        let rec = richRecordMap.get(el);
        if (!rec) {
            if (!el.childNodes || el.childNodes.length < 2) return;
            let hasDirectText = false;
            const inlineShells = [];
            const origNodes = [];
            let rawSerialized = '';

            for (let i = 0; i < el.childNodes.length; i++) {
                const child = el.childNodes[i];
                if (child.nodeType === 8) continue;
                if (child.nodeType === 3) {
                    const val = child.nodeValue || '';
                    if (val.trim().length > 0) hasDirectText = true;
                    rawSerialized += val;
                    origNodes.push(child.cloneNode(true));
                } else if (child.nodeType === 1) {
                    if (!RICH_INLINE_TAGS.has(child.tagName)) return;
                    if (child.children && child.children.length > 0) return;
                    if (child.hasAttribute('data-no-i18n') || child.classList.contains('notranslate')) return;
                    if (child.classList && (child.classList.contains('fas') || child.classList.contains('far') || child.classList.contains('fab') || child.classList.contains('fa'))) return;
                    const idx = inlineShells.length;
                    inlineShells.push(child.cloneNode(false));
                    origNodes.push(child.cloneNode(true));
                    const rawInner = child.textContent || '';
                    const lead = /^\s/.test(rawInner) ? ' ' : '';
                    const trail = /\s$/.test(rawInner) ? ' ' : '';
                    rawSerialized += `${lead}<${idx}>${normalizePhraseKey(rawInner)}</${idx}>${trail}`;
                } else {
                    return;
                }
            }

            if (!hasDirectText || inlineShells.length === 0) return;
            const canonicalKey = normalizePhraseKey(rawSerialized);
            if (!canonicalKey) return;

            rec = {
                key: canonicalKey,
                origNodes,
                inlineShells,
                appliedLocale: DEFAULT_LOCALE,
                appliedTranslation: null
            };
            richRecordMap.set(el, rec);
        }

        const restoreOriginalRichNodes = () => {
            if (rec.appliedLocale !== DEFAULT_LOCALE) {
                const frag = document.createDocumentFragment();
                for (let i = 0; i < rec.origNodes.length; i++) {
                    frag.appendChild(rec.origNodes[i].cloneNode(true));
                }
                el.textContent = '';
                el.appendChild(frag);
                rec.appliedLocale = DEFAULT_LOCALE;
                rec.appliedTranslation = null;
            }
            markDescendantTextNodesHandled(el, handledTextNodes);
        };

        if (activeLocaleCode === DEFAULT_LOCALE) {
            restoreOriginalRichNodes();
            return;
        }

        const tr = lookupPhraseTranslation(rec.key);
        if (!tr) {
            restoreOriginalRichNodes();
            return;
        }

        if (rec.appliedLocale === activeLocaleCode && rec.appliedTranslation === tr) {
            markDescendantTextNodesHandled(el, handledTextNodes);
            return;
        }

        const frag = document.createDocumentFragment();
        const tagRe = /<(\d+)>([\s\S]*?)<\/\1>/g;
        let lastIdx = 0;
        let match;
        while ((match = tagRe.exec(tr)) !== null) {
            if (match.index > lastIdx) {
                const plainChunk = tr.slice(lastIdx, match.index).replace(/<\/?\d+>/g, '');
                if (plainChunk) frag.appendChild(document.createTextNode(plainChunk));
            }
            const slotIdx = Number(match[1]);
            const innerText = match[2].replace(/<\/?\d+>/g, '');
            const shell = rec.inlineShells[slotIdx];
            if (shell) {
                const inlineEl = shell.cloneNode(false);
                inlineEl.textContent = innerText;
                frag.appendChild(inlineEl);
            } else if (innerText) {
                frag.appendChild(document.createTextNode(innerText));
            }
            lastIdx = tagRe.lastIndex;
        }
        if (lastIdx < tr.length) {
            const tail = tr.slice(lastIdx).replace(/<\/?\d+>/g, '');
            if (tail) frag.appendChild(document.createTextNode(tail));
        }

        el.textContent = '';
        el.appendChild(frag);
        rec.appliedLocale = activeLocaleCode;
        rec.appliedTranslation = tr;
        markDescendantTextNodesHandled(el, handledTextNodes);
    }

    function processElementAttributes(el, handledTextNodes) {
        if (!el || el.nodeType !== 1) return;

        // 1. Explicit data-i18n text binding (only for leaf elements without child element icons)
        if (el.hasAttribute('data-i18n')) {
            const key = el.getAttribute('data-i18n');
            if (key && el.children.length === 0 && el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') {
                if (!el.hasAttribute('data-i18n-orig-text')) {
                    el.setAttribute('data-i18n-orig-text', el.textContent || '');
                }
                const origTxt = el.getAttribute('data-i18n-orig-text') || key;
                const nextTxt = translateKeyOrPhrase(key, null, origTxt);
                if (el.textContent !== nextTxt) el.textContent = nextTxt;
                markDescendantTextNodesHandled(el, handledTextNodes);
            }
        }

        // 2. Attributes: title, placeholder, aria-label (both explicit data-i18n-* and automatic)
        let recObj = attrRecordMap.get(el);
        for (let i = 0; i < TRANSLATABLE_ATTRS.length; i++) {
            const { attr, explicitAttr, tagName } = TRANSLATABLE_ATTRS[i];
            if (tagName && el.tagName !== tagName) continue;
            const explicitKey = el.getAttribute(explicitAttr);
            const hasNative = el.hasAttribute(attr);
            if (!explicitKey && !hasNative) continue;

            const currentVal = el.getAttribute(attr) || '';
            if (!recObj) {
                recObj = {};
                attrRecordMap.set(el, recObj);
            }
            let rec = recObj[attr];
            if (!rec) {
                rec = { orig: currentVal, applied: currentVal };
                recObj[attr] = rec;
            } else if (currentVal !== rec.applied) {
                rec.orig = currentVal;
            }

            let nextVal = rec.orig;
            if (explicitKey) {
                nextVal = translateKeyOrPhrase(explicitKey, null, rec.orig || explicitKey);
            } else if (activeLocaleCode !== DEFAULT_LOCALE && rec.orig && rec.orig.trim()) {
                const tr = lookupPhraseTranslation(rec.orig);
                if (tr) nextVal = tr;
            }

            if (nextVal && el.getAttribute(attr) !== nextVal) {
                el.setAttribute(attr, nextVal);
            }
            rec.applied = nextVal;
        }
    }

    function translateSubtree(root) {
        if (!root || isApplyingDom) return;
        if (root.nodeType === 3) {
            if (isNodeInSafeZone(root)) return;
            isApplyingDom = true;
            try {
                processTextNode(root, new Set());
            } finally {
                isApplyingDom = false;
            }
            return;
        }

        if (root.nodeType !== 1 && root !== document.body) return;
        if (root.nodeType === 1 && isNodeInSafeZone(root)) return;

        isApplyingDom = true;
        try {
            const handledTextNodes = new Set();

            if (root.nodeType === 1) {
                processElementAttributes(root, handledTextNodes);
                tryProcessInlineRichElement(root, handledTextNodes);
                tryProcessBrPairElement(root, handledTextNodes);
            }

            const elWalker = document.createTreeWalker(
                root,
                NodeFilter.SHOW_ELEMENT,
                {
                    acceptNode(node) {
                        if (SAFE_TAG_NAMES.has(node.tagName)) return NodeFilter.FILTER_REJECT;
                        if (node.isContentEditable) return NodeFilter.FILTER_REJECT;
                        if (node.matches && node.matches(SAFE_ZONE_SELECTOR)) return NodeFilter.FILTER_REJECT;
                        return NodeFilter.FILTER_ACCEPT;
                    }
                }
            );

            let currEl = elWalker.nextNode();
            while (currEl) {
                processElementAttributes(currEl, handledTextNodes);
                tryProcessInlineRichElement(currEl, handledTextNodes);
                tryProcessBrPairElement(currEl, handledTextNodes);
                currEl = elWalker.nextNode();
            }

            const txtWalker = document.createTreeWalker(
                root,
                NodeFilter.SHOW_TEXT,
                {
                    acceptNode(node) {
                        if (handledTextNodes.has(node)) return NodeFilter.FILTER_REJECT;
                        if (isNodeInSafeZone(node)) return NodeFilter.FILTER_REJECT;
                        return NodeFilter.FILTER_ACCEPT;
                    }
                }
            );

            let currTxt = txtWalker.nextNode();
            while (currTxt) {
                processTextNode(currTxt, handledTextNodes);
                currTxt = txtWalker.nextNode();
            }
        } finally {
            isApplyingDom = false;
        }
    }

    function scheduleObserverFlush() {
        if (flushScheduled) return;
        flushScheduled = true;
        const runFlush = () => {
            flushScheduled = false;
            if (!document.body) {
                pendingRoots.clear();
                pendingFullBody = false;
                return;
            }
            if (pendingFullBody) {
                pendingRoots.clear();
                pendingFullBody = false;
                translateSubtree(document.body);
                return;
            }
            const roots = Array.from(pendingRoots);
            pendingRoots.clear();
            for (let i = 0; i < roots.length; i++) {
                const r = roots[i];
                if (r && r.isConnected) {
                    translateSubtree(r);
                }
            }
        };
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(runFlush);
        } else {
            setTimeout(runFlush, 16);
        }
    }

    function startMutationObserver() {
        if (observer || typeof MutationObserver === 'undefined' || !document.body) return;
        observer = new MutationObserver((mutations) => {
            if (isApplyingDom || activeLocaleCode === DEFAULT_LOCALE) return;

            for (let i = 0; i < mutations.length; i++) {
                const m = mutations[i];
                if (m.type === 'childList') {
                    if (isNodeInSafeZone(m.target)) continue;
                    for (let j = 0; j < m.addedNodes.length; j++) {
                        const added = m.addedNodes[j];
                        if (!added || (added.nodeType !== 1 && added.nodeType !== 3)) continue;
                        if (isNodeInSafeZone(added)) continue;
                        pendingRoots.add(added);
                    }
                } else if (m.type === 'characterData') {
                    const tNode = m.target;
                    if (!tNode || isNodeInSafeZone(tNode)) continue;
                    const rec = textRecordMap.get(tNode);
                    if (rec && tNode.nodeValue === rec.applied) continue;
                    pendingRoots.add(tNode);
                } else if (m.type === 'attributes') {
                    const el = m.target;
                    if (!el || el.nodeType !== 1 || isNodeInSafeZone(el)) continue;
                    const recObj = attrRecordMap.get(el);
                    const rec = recObj && recObj[m.attributeName];
                    if (rec && el.getAttribute(m.attributeName) === rec.applied) continue;
                    pendingRoots.add(el);
                }
            }

            if (pendingRoots.size > 25) {
                pendingFullBody = true;
            }
            if (pendingRoots.size > 0 || pendingFullBody) {
                scheduleObserverFlush();
            }
        });

        observer.observe(document.body, {
            childList: true,
            subtree: true,
            characterData: true,
            attributes: true,
            attributeFilter: ['title', 'placeholder', 'aria-label']
        });
    }

    function syncRtlCoordDisplayPosition() {
        const coord = document.getElementById('coord-display');
        if (!coord) return;
        const isRtl = document.documentElement && document.documentElement.getAttribute('dir') === 'rtl';
        if (!isRtl) {
            coord.classList.remove('op-rtl-coord-dock-left');
            coord.style.removeProperty('--op-rtl-coord-top');
            return;
        }
        const titleBar = document.querySelector('.title-bar');
        const ribbonTabs = document.querySelector('.ribbon-tabs');
        const fileTab = document.querySelector('.ribbon-tabs .file-tab, .ribbon-tabs .tab');
        const isDesktop = isDesktopWrapperEnvironment();

        if (isDesktop) {
            if (document.documentElement) document.documentElement.classList.add('is-desktop-app');
            if (document.body) document.body.classList.add('is-desktop-app');
            if (ribbonTabs) {
                const rRect = ribbonTabs.getBoundingClientRect();
                const cRect = coord.getBoundingClientRect();
                const cH = cRect.height || 16;
                if (rRect.height > 0) {
                    const topPx = Math.round(rRect.top + Math.max(0, (rRect.height - cH) / 2));
                    coord.style.setProperty('--op-rtl-coord-top', topPx + 'px');
                }
            }
            coord.classList.add('op-rtl-coord-dock-left');
            return;
        }

        if (!ribbonTabs || !fileTab) return;

        const cRect = coord.getBoundingClientRect();
        const tRect = titleBar ? titleBar.getBoundingClientRect() : null;
        const fRect = fileTab.getBoundingClientRect();
        if (cRect.width === 0 || cRect.height === 0 || fRect.width === 0) return;

        const overlapsFileTab = !(cRect.right <= fRect.left - 4 || cRect.left >= fRect.right + 4 || cRect.bottom <= fRect.top || cRect.top >= fRect.bottom);
        const droppedBelowTitleBar = tRect ? (cRect.bottom > tRect.bottom + 4) : false;

        if (overlapsFileTab || (droppedBelowTitleBar && cRect.right > window.innerWidth * 0.5)) {
            if (document.documentElement) document.documentElement.classList.add('is-desktop-app');
            if (document.body) document.body.classList.add('is-desktop-app');
            const rRect = ribbonTabs.getBoundingClientRect();
            const topPx = Math.round(rRect.top + Math.max(0, (rRect.height - cRect.height) / 2));
            coord.style.setProperty('--op-rtl-coord-top', topPx + 'px');
            coord.classList.add('op-rtl-coord-dock-left');
        }
    }

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('resize', () => {
            if (document.documentElement && document.documentElement.getAttribute('dir') === 'rtl') {
                syncRtlCoordDisplayPosition();
            }
        }, { passive: true });
    }

    function applyDocumentDirectionAndLang(code) {
        const info = getLocaleInfo(code) || { code: DEFAULT_LOCALE, dir: 'ltr' };
        const dir = info.dir === 'rtl' ? 'rtl' : 'ltr';
        const htmlEl = document.documentElement;
        if (htmlEl) {
            htmlEl.setAttribute('lang', info.code);
            htmlEl.setAttribute('dir', dir);
        }
        if (info.code === 'km' && typeof document !== 'undefined' && document.head && !document.getElementById('op-font-khmer')) {
            const khmerLink = document.createElement('link');
            khmerLink.id = 'op-font-khmer';
            khmerLink.rel = 'stylesheet';
            khmerLink.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+Khmer:wght@400;500;600;700&display=swap';
            document.head.appendChild(khmerLink);
        }
        if (info.code === 'ko' && typeof document !== 'undefined' && document.head && !document.getElementById('op-font-korean')) {
            const koreanLink = document.createElement('link');
            koreanLink.id = 'op-font-korean';
            koreanLink.rel = 'stylesheet';
            koreanLink.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;600;700&display=swap';
            document.head.appendChild(koreanLink);
        }
        if (info.code === 'zh-tw' && typeof document !== 'undefined' && document.head && !document.getElementById('op-font-zh-tw')) {
            const zhTwLink = document.createElement('link');
            zhTwLink.id = 'op-font-zh-tw';
            zhTwLink.rel = 'stylesheet';
            zhTwLink.href = 'https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;600;700&display=swap';
            document.head.appendChild(zhTwLink);
        }
        if (document.body) {
            document.body.classList.toggle('op-rtl', dir === 'rtl');
        }
        syncLanguageTriggerBadges();
        if (typeof window.syncWorkspaceLayout === 'function') {
            try { window.syncWorkspaceLayout(); } catch (_) {}
        }
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(syncRtlCoordDisplayPosition);
        }
        setTimeout(syncRtlCoordDisplayPosition, 650);
        if (typeof window.refreshRibbonScrollArrows === 'function') {
            try { window.refreshRibbonScrollArrows(true); } catch (_) {}
        } else {
            document.querySelectorAll('.ribbon-toolbar').forEach((tb) => { tb.scrollLeft = 0; });
        }
        // In RTL, inspector sidebars dock on the left; convert any narrow-screen right margin on #viewport to left margin
        const vp = document.getElementById('viewport');
        if (vp) {
            if (dir === 'rtl' && vp.style.marginRight && vp.style.marginRight !== '0px') {
                const mr = vp.style.marginRight;
                vp.style.setProperty('margin-right', '0px', 'important');
                vp.style.setProperty('margin-left', mr, 'important');
            } else if (dir !== 'rtl' && vp.style.marginLeft && vp.style.marginLeft !== '0px') {
                vp.style.removeProperty('margin-left');
                if (typeof window.syncWorkspaceLayout === 'function') {
                    try { window.syncWorkspaceLayout(); } catch (_) {}
                }
            }
        }
    }

    const KNOWN_DEFAULT_DOC_TITLE_TEMPLATES = [
        'Publication{0}',
        'Publikation{0}',
        'Publicación{0}',
        '文書{0}',
        'Publikasyon{0}',
        'المنشور {0}',
        'สิ่งพิมพ์{0}',
        'Publicação{0}',
        'Pubblicazione{0}',
        'Composition{0}',
        'Публікація{0}',
        'Publicatie{0}',
        'Publikasi{0}',
        'Publikacja{0}',
        'प्रकाशन{0}',
        '出版物{0}',
        'Publicație{0}',
        'Yayın{0}',
        'Δημοσίευση{0}',
        'ឯកសារបោះពុម្ព{0}',
        'Penerbitan{0}',
        'Publikace{0}',
        'Kiadvány{0}',
        'Publikacija{0}',
        '출판물{0}',
        'Ấn phẩm{0}',
        'Publikasjon{0}',
        'Publicació{0}'
    ];

    function escapeRegexLiteral(str) {
        return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    function getDefaultDocumentTitle(num = 1) {
        const n = (Number.isFinite(Number(num)) && Number(num) >= 1) ? Math.floor(Number(num)) : 1;
        const translated = translateKeyOrPhrase('doc.default_title', [n]);
        if (translated && translated !== 'doc.default_title') {
            return translated;
        }
        return `Publication${n}`;
    }

    function parseDefaultDocumentTitle(rawTitle) {
        const clean = String(rawTitle || '').replace(/ \*$/, '').trim();
        if (!clean) return null;

        const templates = new Set(KNOWN_DEFAULT_DOC_TITLE_TEMPLATES);
        localeCache.forEach((locData) => {
            if (locData && locData.ui && typeof locData.ui['doc.default_title'] === 'string') {
                templates.add(locData.ui['doc.default_title']);
            }
        });

        for (const tpl of templates) {
            const idx = tpl.indexOf('{0}');
            if (idx === -1) continue;
            const prefix = tpl.slice(0, idx);
            const suffix = tpl.slice(idx + 3);
            const prefixRegex = prefix.endsWith(' ')
                ? escapeRegexLiteral(prefix.slice(0, -1)) + '\\s*'
                : escapeRegexLiteral(prefix);
            const suffixRegex = escapeRegexLiteral(suffix);
            const re = new RegExp(`^${prefixRegex}(\\d+)${suffixRegex}$`);
            const match = clean.match(re);
            if (match) {
                const parsedNum = parseInt(match[1], 10);
                if (Number.isFinite(parsedNum) && parsedNum >= 1) {
                    return { num: parsedNum, clean };
                }
            }
        }
        return null;
    }

    function isDefaultDocumentTitle(rawTitle) {
        return !!parseDefaultDocumentTitle(rawTitle);
    }

    function syncDefaultDocumentTitle() {
        const titleEl = document.getElementById('doc-title');
        if (!titleEl) return false;
        if (document.activeElement === titleEl) return false;
        if (
            window._wrapperHasSavedOnDisk ||
            window._userManuallyRenamedTitle ||
            window._wrapperBoundTitle ||
            (window.state && (window.state._wrapperHasSavedOnDisk || window.state._wrapperBoundTitle))
        ) {
            return false;
        }

        const raw = String(titleEl.innerText || titleEl.textContent || '');
        const hasDirtyStar = / \*$/.test(raw);
        const parsed = parseDefaultDocumentTitle(raw);
        if (!parsed) return false;

        const nextTitle = getDefaultDocumentTitle(parsed.num) + (hasDirtyStar ? ' *' : '');
        if (raw !== nextTitle) {
            titleEl.innerText = nextTitle;
        }
        return true;
    }

    function syncLanguageTriggerBadges() {
        const rawCode = String(activeLocaleCode || DEFAULT_LOCALE).trim().toLowerCase();
        const badge = (rawCode === 'zh-cn' || rawCode === 'zh-tw')
            ? rawCode.toUpperCase()
            : rawCode.split('-')[0].toUpperCase();
        const codeBadge = document.getElementById('status-lang-code');
        if (codeBadge) {
            codeBadge.textContent = badge;
        }
        const dashBadge = document.getElementById('dashboard-lang-code');
        if (dashBadge) {
            dashBadge.textContent = badge;
        }
    }

    async function applyLanguageChoice(pref, opts = {}) {
        const rawPref = (pref === 'auto' || !pref) ? 'auto' : String(pref).trim().toLowerCase();
        const cleanPref = rawPref === 'auto'
            ? 'auto'
            : (resolveLocaleCodeAlias(rawPref) || rawPref);
        if (cleanPref !== 'auto' && !getLocaleInfo(cleanPref)) {
            return activeLocaleCode;
        }

        savedPreference = cleanPref;
        if (opts.persist !== false) {
            try { localStorage.setItem(STORAGE_KEY, savedPreference); } catch (_) {}
        }

        const nextEffective = resolveEffectiveLocale(savedPreference);
        await ensureLocaleLoaded(DEFAULT_LOCALE);
        if (nextEffective !== DEFAULT_LOCALE) {
            await ensureLocaleLoaded(nextEffective);
        }

        activeLocaleCode = nextEffective;
        applyDocumentDirectionAndLang(activeLocaleCode);
        syncDefaultDocumentTitle();

        if (document.body) {
            translateSubtree(document.body);
            startMutationObserver();
        }

        const refreshRibbon = () => {
            if (typeof window.refreshRibbonScrollArrows === 'function') {
                try { window.refreshRibbonScrollArrows(true); } catch (_) {}
            } else {
                document.querySelectorAll('.ribbon-toolbar').forEach((tb) => { tb.scrollLeft = 0; });
            }
        };
        refreshRibbon();
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(refreshRibbon);
        }

        renderOpenLanguageModalIfVisible();
        pushWrapperStrings();

        changeListeners.forEach((fn) => {
            try { fn({ preference: savedPreference, locale: activeLocaleCode, dir: getDirection() }); } catch (_) {}
        });

        return activeLocaleCode;
    }

    function getDirection() {
        const info = getLocaleInfo(activeLocaleCode);
        return (info && info.dir === 'rtl') ? 'rtl' : 'ltr';
    }

    function escapeHtml(str) {
        return String(str === null || str === undefined ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function buildFlagStar(cx, cy, outerR, innerR, rotDeg, fill) {
        const pts = [];
        const startRad = ((rotDeg - 90) * Math.PI) / 180;
        for (let i = 0; i < 10; i++) {
            const r = (i % 2 === 0) ? outerR : innerR;
            const a = startRad + (i * Math.PI) / 5;
            pts.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`);
        }
        return `<polygon points="${pts.join(' ')}" fill="${fill}"/>`;
    }

    function buildRadialLines(cx, cy, r1, r2, count, stroke, strokeWidth, linecap) {
        const lines = [];
        for (let i = 0; i < count; i++) {
            const a = (i * 2 * Math.PI) / count;
            const x1 = (cx + r1 * Math.cos(a)).toFixed(2);
            const y1 = (cy + r1 * Math.sin(a)).toFixed(2);
            const x2 = (cx + r2 * Math.cos(a)).toFixed(2);
            const y2 = (cy + r2 * Math.sin(a)).toFixed(2);
            lines.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${strokeWidth}"${linecap ? ` stroke-linecap="${linecap}"` : ''}/>`);
        }
        return lines.join('');
    }

    const LOCALE_FLAG_ARTWORK = {
        en: () => [
            '<defs>',
            '<clipPath id="op-flag-en-us"><polygon points="0,0 36,0 0,36"/></clipPath>',
            '<clipPath id="op-flag-en-gb"><polygon points="36,36 36,0 0,36"/></clipPath>',
            '</defs>',
            '<g clip-path="url(#op-flag-en-us)">',
            '<rect width="36" height="36" fill="#FFFFFF"/>',
            '<rect x="0" y="0" width="36" height="2.77" fill="#B22234"/>',
            '<rect x="0" y="5.54" width="36" height="2.77" fill="#B22234"/>',
            '<rect x="0" y="11.08" width="36" height="2.77" fill="#B22234"/>',
            '<rect x="0" y="16.62" width="36" height="2.77" fill="#B22234"/>',
            '<rect x="0" y="22.15" width="36" height="2.77" fill="#B22234"/>',
            '<rect x="0" y="27.69" width="36" height="2.77" fill="#B22234"/>',
            '<rect x="0" y="33.23" width="36" height="2.77" fill="#B22234"/>',
            '<rect x="0" y="0" width="19.2" height="19.38" fill="#3C3B6E"/>',
            buildFlagStar(10.5, 5.6, 1.05, 0.44, 0, '#FFFFFF'),
            buildFlagStar(14.3, 5.6, 1.05, 0.44, 0, '#FFFFFF'),
            buildFlagStar(7.0, 8.6, 1.05, 0.44, 0, '#FFFFFF'),
            buildFlagStar(10.8, 8.6, 1.05, 0.44, 0, '#FFFFFF'),
            buildFlagStar(14.6, 8.6, 1.05, 0.44, 0, '#FFFFFF'),
            buildFlagStar(5.2, 11.6, 1.05, 0.44, 0, '#FFFFFF'),
            buildFlagStar(9.0, 11.6, 1.05, 0.44, 0, '#FFFFFF'),
            buildFlagStar(12.8, 11.6, 1.05, 0.44, 0, '#FFFFFF'),
            buildFlagStar(16.5, 11.6, 1.05, 0.44, 0, '#FFFFFF'),
            buildFlagStar(7.0, 14.7, 1.05, 0.44, 0, '#FFFFFF'),
            buildFlagStar(10.8, 14.7, 1.05, 0.44, 0, '#FFFFFF'),
            buildFlagStar(14.6, 14.7, 1.05, 0.44, 0, '#FFFFFF'),
            buildFlagStar(5.2, 17.6, 1.05, 0.44, 0, '#FFFFFF'),
            buildFlagStar(9.0, 17.6, 1.05, 0.44, 0, '#FFFFFF'),
            '</g>',
            '<g clip-path="url(#op-flag-en-gb)">',
            '<rect width="36" height="36" fill="#012169"/>',
            '<path d="M0,0 L36,36 M36,0 L0,36" stroke="#FFFFFF" stroke-width="6.5"/>',
            '<path d="M0,0 L36,36 M36,0 L0,36" stroke="#C8102E" stroke-width="2.6"/>',
            '<path d="M18,0 V36 M0,18 H36" stroke="#FFFFFF" stroke-width="10"/>',
            '<path d="M18,0 V36 M0,18 H36" stroke="#C8102E" stroke-width="6"/>',
            '</g>',
            '<line x1="0" y1="36" x2="36" y2="0" stroke="#FFFFFF" stroke-width="1.15"/>'
        ].join(''),
        ar: () => [
            '<rect width="36" height="36" fill="#006C35"/>',
            '<g fill="none" stroke="#FFFFFF" stroke-linecap="round" stroke-linejoin="round">',
            '<path d="M8.5,16.8 H27.5" stroke-width="1.35"/>',
            '<path d="M9.8,16.6 V12.4 M12.2,16.6 V13.6 M14.8,16.6 V12.1 M17.5,16.6 V13.2 M20.2,16.6 V12.0 M22.8,16.6 V13.4 M25.4,16.6 V12.3 M27.2,16.6 V13.8" stroke-width="1.15"/>',
            '<path d="M11.0,14.5 C12.0,13.6 13.4,13.6 14.2,14.6 M16.1,14.4 C17.1,13.5 18.6,13.5 19.4,14.5 M21.4,14.4 C22.5,13.5 24.0,13.5 24.8,14.5" stroke-width="1.05"/>',
            '</g>',
            '<circle cx="11.2" cy="11.6" r="0.65" fill="#FFFFFF"/>',
            '<circle cx="16.2" cy="11.5" r="0.65" fill="#FFFFFF"/>',
            '<circle cx="21.5" cy="11.4" r="0.65" fill="#FFFFFF"/>',
            '<circle cx="24.2" cy="11.7" r="0.65" fill="#FFFFFF"/>',
            '<path d="M26.2,22.9 C20.8,23.5 14.0,23.3 8.0,22.2 C13.8,22.0 20.8,22.0 26.2,21.7 Z" fill="#FFFFFF"/>',
            '<rect x="25.2" y="20.6" width="1.2" height="3.6" rx="0.4" fill="#FFFFFF"/>',
            '<rect x="26.1" y="21.7" width="2.8" height="1.4" rx="0.5" fill="#FFFFFF"/>'
        ].join(''),
        fil: () => [
            '<rect x="0" y="0" width="36" height="18" fill="#0038A8"/>',
            '<rect x="0" y="18" width="36" height="18" fill="#CE1126"/>',
            '<polygon points="0,1 19.5,18 0,35" fill="#FFFFFF"/>',
            buildRadialLines(7.3, 18, 2.3, 4.5, 8, '#FCD116', '1.15', 'round'),
            '<circle cx="7.3" cy="18" r="2.55" fill="#FCD116"/>',
            buildFlagStar(4.3, 9.0, 1.45, 0.6, 0, '#FCD116'),
            buildFlagStar(4.3, 27.0, 1.45, 0.6, 0, '#FCD116'),
            buildFlagStar(15.2, 18.0, 1.45, 0.6, 0, '#FCD116')
        ].join(''),
        de: () => [
            '<rect x="0" y="0" width="36" height="12" fill="#111111"/>',
            '<rect x="0" y="12" width="36" height="12" fill="#DD0000"/>',
            '<rect x="0" y="24" width="36" height="12" fill="#FFCE00"/>'
        ].join(''),
        ja: () => [
            '<rect width="36" height="36" fill="#FFFFFF"/>',
            '<circle cx="18" cy="18" r="8.2" fill="#BC002D"/>'
        ].join(''),
        es: () => [
            '<rect x="0" y="0" width="36" height="9.5" fill="#AA151B"/>',
            '<rect x="0" y="9.5" width="36" height="17" fill="#F1BF00"/>',
            '<rect x="0" y="26.5" width="36" height="9.5" fill="#AA151B"/>',
            '<rect x="9.1" y="14.5" width="1.15" height="6.8" rx="0.3" fill="#C60B1E"/>',
            '<rect x="14.75" y="14.5" width="1.15" height="6.8" rx="0.3" fill="#C60B1E"/>',
            '<path d="M10.6,14.6 H14.4 V18.8 C14.4,20.3 13.5,21.2 12.5,21.5 C11.5,21.2 10.6,20.3 10.6,18.8 Z" fill="#AA151B" stroke="#7A0F14" stroke-width="0.45"/>',
            '<rect x="12.5" y="14.9" width="1.65" height="2.7" fill="#F1BF00"/>',
            '<rect x="10.85" y="17.8" width="1.65" height="2.6" fill="#F1BF00"/>',
            '<circle cx="12.5" cy="17.8" r="0.85" fill="#0039F0"/>',
            '<path d="M10.7,14.1 L11.4,12.5 L12.5,13.4 L13.6,12.5 L14.3,14.1 Z" fill="#AA151B"/>'
        ].join(''),
        th: () => [
            '<rect x="0" y="0" width="36" height="6" fill="#A51931"/>',
            '<rect x="0" y="6" width="36" height="6" fill="#F4F5F8"/>',
            '<rect x="0" y="12" width="36" height="12" fill="#2D2A4A"/>',
            '<rect x="0" y="24" width="36" height="6" fill="#F4F5F8"/>',
            '<rect x="0" y="30" width="36" height="6" fill="#A51931"/>'
        ].join(''),
        pt: () => [
            '<defs>',
            '<clipPath id="op-flag-pt-br"><polygon points="0,0 36,0 0,36"/></clipPath>',
            '<clipPath id="op-flag-pt-br-globe"><circle cx="12.2" cy="12.2" r="4.05"/></clipPath>',
            '<clipPath id="op-flag-pt-pt"><polygon points="36,36 36,0 0,36"/></clipPath>',
            '</defs>',
            '<g clip-path="url(#op-flag-pt-br)">',
            '<rect width="36" height="36" fill="#009C3B"/>',
            '<polygon points="12.2,5.2 21.7,12.2 12.2,19.2 2.7,12.2" fill="#FFDF00"/>',
            '<circle cx="12.2" cy="12.2" r="4.05" fill="#002776"/>',
            '<g clip-path="url(#op-flag-pt-br-globe)">',
            '<path d="M7.6,11.3 Q12.3,10.2 16.8,13.4" fill="none" stroke="#FFFFFF" stroke-width="1.25"/>',
            '<circle cx="10.8" cy="13.5" r="0.38" fill="#FFFFFF"/>',
            '<circle cx="12.4" cy="14.2" r="0.38" fill="#FFFFFF"/>',
            '<circle cx="13.9" cy="13.6" r="0.38" fill="#FFFFFF"/>',
            '</g>',
            '</g>',
            '<g clip-path="url(#op-flag-pt-pt)">',
            '<rect x="0" y="0" width="23.0" height="36" fill="#006600"/>',
            '<rect x="23.0" y="0" width="13.0" height="36" fill="#FF0000"/>',
            '<circle cx="23.0" cy="23.2" r="4.5" fill="#FFCC00"/>',
            '<circle cx="23.0" cy="23.2" r="3.65" fill="none" stroke="#B8860B" stroke-width="0.5"/>',
            '<path d="M20.9,20.5 H25.1 V24.0 C25.1,25.2 24.2,26.1 23.0,26.5 C21.8,26.1 20.9,25.2 20.9,24.0 Z" fill="#D52B1E"/>',
            '<path d="M21.7,21.3 H24.3 V23.7 C24.3,24.6 23.7,25.2 23.0,25.5 C22.3,25.2 21.7,24.6 21.7,23.7 Z" fill="#FFFFFF"/>',
            '<circle cx="23.0" cy="23.3" r="0.42" fill="#0038A8"/>',
            '<circle cx="23.0" cy="22.2" r="0.35" fill="#0038A8"/>',
            '<circle cx="23.0" cy="24.4" r="0.35" fill="#0038A8"/>',
            '<circle cx="22.2" cy="23.3" r="0.35" fill="#0038A8"/>',
            '<circle cx="23.8" cy="23.3" r="0.35" fill="#0038A8"/>',
            '</g>',
            '<line x1="0" y1="36" x2="36" y2="0" stroke="#FFFFFF" stroke-width="1.15"/>'
        ].join(''),
        it: () => [
            '<rect x="0" y="0" width="12" height="36" fill="#009246"/>',
            '<rect x="12" y="0" width="12" height="36" fill="#FFFFFF"/>',
            '<rect x="24" y="0" width="12" height="36" fill="#CE2B37"/>'
        ].join(''),
        fr: () => [
            '<rect x="0" y="0" width="12" height="36" fill="#002395"/>',
            '<rect x="12" y="0" width="12" height="36" fill="#FFFFFF"/>',
            '<rect x="24" y="0" width="12" height="36" fill="#ED2939"/>'
        ].join(''),
        uk: () => [
            '<rect x="0" y="0" width="36" height="18" fill="#0057B7"/>',
            '<rect x="0" y="18" width="36" height="18" fill="#FFD700"/>'
        ].join(''),
        nl: () => [
            '<rect x="0" y="0" width="36" height="12" fill="#AE1C28"/>',
            '<rect x="0" y="12" width="36" height="12" fill="#FFFFFF"/>',
            '<rect x="0" y="24" width="36" height="12" fill="#21468B"/>'
        ].join(''),
        id: () => [
            '<rect x="0" y="0" width="36" height="18" fill="#CE1126"/>',
            '<rect x="0" y="18" width="36" height="18" fill="#FFFFFF"/>'
        ].join(''),
        pl: () => [
            '<rect x="0" y="0" width="36" height="18" fill="#FFFFFF"/>',
            '<rect x="0" y="18" width="36" height="18" fill="#DC143C"/>'
        ].join(''),
        hi: () => [
            '<rect x="0" y="0" width="36" height="12" fill="#FF9933"/>',
            '<rect x="0" y="12" width="36" height="12" fill="#FFFFFF"/>',
            '<rect x="0" y="24" width="36" height="12" fill="#138808"/>',
            '<circle cx="18" cy="18" r="4.3" fill="none" stroke="#000080" stroke-width="0.9"/>',
            buildRadialLines(18, 18, 0.7, 4.1, 12, '#000080', '0.55'),
            '<circle cx="18" cy="18" r="0.85" fill="#000080"/>'
        ].join(''),
        'zh-cn': () => [
            '<rect width="36" height="36" fill="#EE1C25"/>',
            buildFlagStar(11.0, 13.5, 4.2, 1.65, 0, '#FFFF00'),
            buildFlagStar(18.5, 8.5, 1.45, 0.58, 24, '#FFFF00'),
            buildFlagStar(21.2, 11.8, 1.45, 0.58, 45, '#FFFF00'),
            buildFlagStar(21.2, 16.0, 1.45, 0.58, 0, '#FFFF00'),
            buildFlagStar(18.5, 19.2, 1.45, 0.58, 20, '#FFFF00')
        ].join(''),
        ro: () => [
            '<rect x="0" y="0" width="12" height="36" fill="#002B7F"/>',
            '<rect x="12" y="0" width="12" height="36" fill="#FCD116"/>',
            '<rect x="24" y="0" width="12" height="36" fill="#CE1126"/>'
        ].join(''),
        tr: () => [
            '<rect width="36" height="36" fill="#E30A17"/>',
            '<circle cx="15.4" cy="18" r="7.2" fill="#FFFFFF"/>',
            '<circle cx="17.4" cy="18" r="5.7" fill="#E30A17"/>',
            buildFlagStar(23.6, 18.0, 3.1, 1.22, -18, '#FFFFFF')
        ].join(''),
        da: () => [
            '<rect width="36" height="36" fill="#C8102E"/>',
            '<rect x="11.5" y="0" width="4" height="36" fill="#FFFFFF"/>',
            '<rect x="0" y="16" width="36" height="4" fill="#FFFFFF"/>'
        ].join(''),
        el: () => [
            '<rect width="36" height="36" fill="#0D5EAF"/>',
            '<rect x="0" y="4" width="36" height="4" fill="#FFFFFF"/>',
            '<rect x="0" y="12" width="36" height="4" fill="#FFFFFF"/>',
            '<rect x="0" y="20" width="36" height="4" fill="#FFFFFF"/>',
            '<rect x="0" y="28" width="36" height="4" fill="#FFFFFF"/>',
            '<rect x="0" y="0" width="20" height="20" fill="#0D5EAF"/>',
            '<rect x="8" y="0" width="4" height="20" fill="#FFFFFF"/>',
            '<rect x="0" y="8" width="20" height="4" fill="#FFFFFF"/>'
        ].join(''),
        km: () => [
            '<rect x="0" y="0" width="36" height="9.5" fill="#032EA1"/>',
            '<rect x="0" y="9.5" width="36" height="17" fill="#E00025"/>',
            '<rect x="0" y="26.5" width="36" height="9.5" fill="#032EA1"/>',
            '<g fill="#FFFFFF">',
            '<rect x="10" y="22.4" width="16" height="1.6" rx="0.25"/>',
            '<rect x="11" y="20.7" width="14" height="1.8" rx="0.2"/>',
            '<rect x="11.8" y="18.2" width="12.4" height="2.6" rx="0.2"/>',
            '<path d="M18 11.9 L19.1 14.0 L19.5 18.4 L16.5 18.4 L16.9 14.0 Z"/>',
            '<path d="M13.6 13.7 L14.5 15.4 L14.9 18.4 L12.3 18.4 L12.7 15.4 Z"/>',
            '<path d="M22.4 13.7 L23.3 15.4 L23.7 18.4 L21.1 18.4 L21.5 15.4 Z"/>',
            '</g>',
            '<g stroke="#CBD5E1" stroke-width="0.45" fill="none">',
            '<line x1="11.2" y1="22.3" x2="24.8" y2="22.3"/>',
            '<line x1="12.0" y1="20.6" x2="24.0" y2="20.6"/>',
            '<line x1="14.9" y1="18.3" x2="21.1" y2="18.3"/>',
            '<rect x="17.35" y="19.3" width="1.3" height="2.8" fill="#CBD5E1" stroke="none"/>',
            '</g>'
        ].join(''),
        ms: () => {
            const stripes = ['<rect width="36" height="36" fill="#FFFFFF"/>'];
            const sh = 36 / 14;
            for (let i = 0; i < 14; i += 2) {
                stripes.push(`<rect x="0" y="${(i * sh).toFixed(2)}" width="36" height="${(sh + 0.08).toFixed(2)}" fill="#CC0001"/>`);
            }
            const starPts = [];
            const sx = 15.0, sy = 11.2, outerR = 2.85, innerR = 1.25;
            for (let i = 0; i < 28; i++) {
                const a = (i * Math.PI) / 14 - Math.PI / 2;
                const r = (i % 2 === 0) ? outerR : innerR;
                starPts.push(`${(sx + r * Math.cos(a)).toFixed(2)},${(sy + r * Math.sin(a)).toFixed(2)}`);
            }
            stripes.push(
                '<rect x="0" y="0" width="20.5" height="19.5" fill="#010066"/>',
                '<circle cx="10.2" cy="11.2" r="3.75" fill="#FFCC00"/>',
                '<circle cx="11.45" cy="11.2" r="3.05" fill="#010066"/>',
                `<polygon points="${starPts.join(' ')}" fill="#FFCC00"/>`
            );
            return stripes.join('');
        },
        cs: () => [
            '<rect x="0" y="0" width="36" height="18" fill="#FFFFFF"/>',
            '<rect x="0" y="18" width="36" height="18" fill="#D7141A"/>',
            '<polygon points="0,0 18,18 0,36" fill="#11457E"/>'
        ].join(''),
        hu: () => [
            '<rect x="0" y="0" width="36" height="12" fill="#CD2A3E"/>',
            '<rect x="0" y="12" width="36" height="12" fill="#FFFFFF"/>',
            '<rect x="0" y="24" width="36" height="12" fill="#436F4D"/>'
        ].join(''),
        sv: () => [
            '<rect width="36" height="36" fill="#006AA7"/>',
            '<rect x="10.8" y="0" width="5.4" height="36" fill="#FECC02"/>',
            '<rect x="0" y="15.3" width="36" height="5.4" fill="#FECC02"/>'
        ].join(''),
        sr: () => [
            '<rect x="0" y="0" width="36" height="12" fill="#C6363C"/>',
            '<rect x="0" y="12" width="36" height="12" fill="#0C4076"/>',
            '<rect x="0" y="24" width="36" height="12" fill="#FFFFFF"/>',
            '<g transform="translate(13.5,18)">',
            '<path d="M-2.8,-4.5 L-1.6,-6.2 L0,-5.1 L1.6,-6.2 L2.8,-4.5 L2.4,-3.4 L-2.4,-3.4 Z" fill="#F4C300" stroke="#9A7200" stroke-width="0.3"/>',
            '<path d="M-3.5,-3.3 H3.5 V1.2 C3.5,4.1 1.6,5.6 0,6.3 C-1.6,5.6 -3.5,4.1 -3.5,1.2 Z" fill="#C6363C" stroke="#F4C300" stroke-width="0.55"/>',
            '<path d="M-2.2,-1.7 L-0.7,-2.2 L0,-1.0 L0.7,-2.2 L2.2,-1.7 L1.7,0.4 L2.3,2.2 L0.8,2.6 L0,4.5 L-0.8,2.6 L-2.3,2.2 L-1.7,0.4 Z" fill="#FFFFFF"/>',
            '<rect x="-1.1" y="-0.2" width="2.2" height="2.4" rx="0.4" fill="#C6363C"/>',
            '<rect x="-0.95" y="0.7" width="1.9" height="0.55" fill="#FFFFFF"/>',
            '<rect x="-0.27" y="0.0" width="0.55" height="2.0" fill="#FFFFFF"/>',
            '</g>'
        ].join(''),
        ko: () => {
            const bar = (x, y, w, h, broken) => {
                if (!broken) return `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="#000000"/>`;
                const seg = (w - 0.9) / 2;
                return `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${seg.toFixed(2)}" height="${h.toFixed(2)}" fill="#000000"/>` +
                    `<rect x="${(x + seg + 0.9).toFixed(2)}" y="${y.toFixed(2)}" width="${seg.toFixed(2)}" height="${h.toFixed(2)}" fill="#000000"/>`;
            };
            const trigram = (cx, cy, deg, pattern) => {
                const w = 6.2, h = 1.05, gap = 0.65;
                const bars = pattern.map((brk, idx) => bar(-w / 2, (idx - 1) * (h + gap) - h / 2, w, h, brk)).join('');
                return `<g transform="translate(${cx},${cy}) rotate(${deg})">${bars}</g>`;
            };
            return [
                '<rect width="36" height="36" fill="#FFFFFF"/>',
                '<g transform="translate(18,18) rotate(-34)">',
                '<circle cx="0" cy="0" r="7.2" fill="#0047A0"/>',
                '<path d="M-7.2,0 A7.2,7.2 0 0,1 7.2,0 A3.6,3.6 0 0,1 0,0 A3.6,3.6 0 0,0 -7.2,0 Z" fill="#CD2E3A"/>',
                '<circle cx="-3.6" cy="0" r="3.6" fill="#CD2E3A"/>',
                '<circle cx="3.6" cy="0" r="3.6" fill="#0047A0"/>',
                '</g>',
                trigram(9.1, 10.6, -50, [false, false, false]),
                trigram(26.9, 10.6, 50, [true, false, true]),
                trigram(9.1, 25.4, 50, [false, true, false]),
                trigram(26.9, 25.4, -50, [true, true, true])
            ].join('');
        },
        'zh-tw': () => {
            const pts = [];
            const cx = 10.5, cy = 10.5, outerR = 5.4, innerR = 2.8;
            for (let i = 0; i < 24; i++) {
                const a = (i * Math.PI) / 12 - Math.PI / 2;
                const r = (i % 2 === 0) ? outerR : innerR;
                pts.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`);
            }
            return [
                '<rect width="36" height="36" fill="#FE0000"/>',
                '<rect x="0" y="0" width="19" height="19" fill="#000095"/>',
                `<polygon points="${pts.join(' ')}" fill="#FFFFFF"/>`,
                '<circle cx="10.5" cy="10.5" r="2.95" fill="#000095"/>',
                '<circle cx="10.5" cy="10.5" r="2.4" fill="#FFFFFF"/>'
            ].join('');
        },
        vi: () => [
            '<rect width="36" height="36" fill="#DA251D"/>',
            buildFlagStar(18, 18, 8.2, 3.15, 0, '#FFFF00')
        ].join(''),
        nb: () => [
            '<rect width="36" height="36" fill="#BA0C2F"/>',
            '<rect x="9.6" y="0" width="7.8" height="36" fill="#FFFFFF"/>',
            '<rect x="0" y="14.1" width="36" height="7.8" fill="#FFFFFF"/>',
            '<rect x="11.5" y="0" width="4" height="36" fill="#00205B"/>',
            '<rect x="0" y="16" width="36" height="4" fill="#00205B"/>'
        ].join(''),
        ca: () => [
            '<rect width="36" height="36" fill="#FCDD09"/>',
            '<rect x="0" y="4" width="36" height="4" fill="#DA121A"/>',
            '<rect x="0" y="12" width="36" height="4" fill="#DA121A"/>',
            '<rect x="0" y="20" width="36" height="4" fill="#DA121A"/>',
            '<rect x="0" y="28" width="36" height="4" fill="#DA121A"/>'
        ].join('')
    };

    function getLocaleFlagBallHtml(code) {
        const normalized = String(code || '').trim().toLowerCase();
        const renderFlag = LOCALE_FLAG_ARTWORK[normalized];
        if (!renderFlag) {
            return `<span class="op-lang-code-fallback">${escapeHtml(String(code || '').split('-')[0].toUpperCase())}</span>`;
        }
        const safeCode = normalized.replace(/[^a-z0-9_-]/g, '');
        return [
            `<svg class="op-lang-flag-svg" viewBox="0 0 36 36" width="34" height="34" aria-hidden="true" focusable="false">`,
            `<defs>`,
            `<clipPath id="op-flag-clip-${safeCode}"><circle cx="18" cy="18" r="17"/></clipPath>`,
            `<radialGradient id="op-flag-gloss-${safeCode}" cx="32%" cy="25%" r="72%">`,
            `<stop offset="0%" stop-color="#ffffff" stop-opacity="0.34"/>`,
            `<stop offset="42%" stop-color="#ffffff" stop-opacity="0.07"/>`,
            `<stop offset="72%" stop-color="#000000" stop-opacity="0"/>`,
            `<stop offset="100%" stop-color="#000000" stop-opacity="0.20"/>`,
            `</radialGradient>`,
            `</defs>`,
            `<g clip-path="url(#op-flag-clip-${safeCode})">`,
            renderFlag(),
            `<rect x="0" y="0" width="36" height="36" fill="url(#op-flag-gloss-${safeCode})"/>`,
            `</g>`,
            `<circle cx="18" cy="18" r="17" class="op-lang-flag-rim" fill="none" stroke-width="1"/>`,
            `</svg>`
        ].join('');
    }

    let modalSearchQuery = '';

    function getNamedContributors(loc) {
        if (!loc || !Array.isArray(loc.contributors)) return [];
        return loc.contributors.filter((name) => {
            const clean = String(name || '').trim();
            if (!clean) return false;
            return !/^openpublisher community\b/i.test(clean);
        });
    }

    function filterLanguageEntries(locales, query, autoInfo) {
        const q = String(query || '').trim().toLowerCase();
        const filteredLocales = !q
            ? locales.slice()
            : locales.filter((loc) => {
                const haystack = [
                    loc.code || '',
                    loc.nativeName || '',
                    loc.englishName || '',
                    Array.isArray(loc.contributors) ? loc.contributors.join(' ') : ''
                ].join(' ').toLowerCase();
                return haystack.includes(q);
            });

        let showAuto = true;
        if (q) {
            const autoHaystack = [
                'auto',
                autoInfo.autoTitle || '',
                autoInfo.autoSub || '',
                autoInfo.detectedCode || '',
                autoInfo.detectedNative || '',
                autoInfo.detectedEnglish || ''
            ].join(' ').toLowerCase();
            showAuto = autoHaystack.includes(q);
        }

        return { filteredLocales, showAuto };
    }

    const REQUESTABLE_WORLD_LANGUAGES = [
        'Greek (Ελληνικά)',
        'Malay (Bahasa Melayu)',
        'Czech (Čeština)',
        'Hungarian (Magyar)',
        'Swedish (Svenska)',
        'Serbian (Srpski)',
        'Korean (한국어)',
        'Vietnamese (Tiếng Việt)',
        'Traditional Chinese (繁體中文)',
        'Norwegian (Norsk)',
        'Finnish (Suomi)',
        'Bulgarian (Български)',
        'Croatian (Hrvatski)',
        'Slovak (Slovenčina)',
        'Slovenian (Slovenščina)',
        'Lithuanian (Lietuvių)',
        'Latvian (Latviešu)',
        'Estonian (Eesti)',
        'Catalan (Català)',
        'Hebrew (עברית)',
        'Persian (فارسی)',
        'Urdu (اردو)',
        'Bengali (বাংলা)',
        'Tamil (தமிழ்)',
        'Telugu (తెలుగు)',
        'Marathi (मराठी)',
        'Gujarati (ગુજરાતી)',
        'Punjabi (ਪੰਜਾਬੀ)',
        'Kannada (ಕನ್ನಡ)',
        'Malayalam (മലയാളം)',
        'Swahili (Kiswahili)',
        'Afrikaans',
        'Amharic (አማርኛ)',
        'Khmer (ខ្មែរ)',
        'Lao (ລາວ)',
        'Burmese (မြန်မာ)',
        'Mongolian (Монгол)',
        'Nepali (नेपाली)',
        'Sinhala (සිංහල)',
        'Georgian (ქართული)',
        'Armenian (Հայերեն)',
        'Azerbaijani (Azərbaycan)',
        'Kazakh (Қазақша)',
        'Uzbek (O\'zbek)',
        'Albanian (Shqip)',
        'Bosnian (Bosanski)',
        'Macedonian (Македонски)',
        'Icelandic (Íslenska)',
        'Irish (Gaeilge)',
        'Welsh (Cymraeg)',
        'Scottish Gaelic (Gàidhlig)',
        'Basque (Euskara)',
        'Galician (Galego)',
        'Maltese (Malti)',
        'Luxembourgish (Lëtzebuergesch)',
        'Esperanto',
        'Cantonese (粵語)',
        'Cebuano',
        'Javanese (Basa Jawa)',
        'Hausa',
        'Yoruba',
        'Zulu (isiZulu)',
        'Somali (Soomaali)',
        'Pashto (پښتو)',
        'Kurdish (Kurdî)'
    ];

    function getRequestableLanguageSuggestions() {
        const locales = (manifestData && Array.isArray(manifestData.locales))
            ? manifestData.locales
            : FALLBACK_MANIFEST.locales;
        const existingEnglish = new Set(
            locales
                .map((loc) => String((loc && loc.englishName) || '').trim().toLowerCase())
                .filter(Boolean)
        );
        return REQUESTABLE_WORLD_LANGUAGES.filter((entry) => {
            const eng = String(entry).split('(')[0].trim().toLowerCase();
            if (!eng || existingEnglish.has(eng)) return false;
            if (eng === 'russian') return false;
            return true;
        });
    }

    function buildLanguageRequestUrls(lang, notes) {
        const cleanLang = String(lang || '').trim();
        const cleanNotes = String(notes || '').trim();
        const browserLocale = (typeof navigator !== 'undefined' && navigator.language)
            ? navigator.language
            : 'unknown';
        const isDesktop = !!(
            window.OP_Desktop_API ||
            window.nw ||
            (typeof navigator !== 'undefined' && navigator.userAgent && /nwjs|electron/i.test(navigator.userAgent))
        );
        const platform = isDesktop ? 'Desktop App' : 'Web Browser';
        const bodyLines = [
            `Requested Language: ${cleanLang}`
        ];
        if (cleanNotes) {
            bodyLines.push(`Notes: ${cleanNotes}`);
        }
        bodyLines.push(`Detected Browser Locale: ${browserLocale}`);
        bodyLines.push(`Platform: ${platform}`);
        const body = bodyLines.join('\n');

        const githubUrl = `https://github.com/rmellis/open-publisher/issues/new?labels=enhancement&title=${encodeURIComponent('[Language Request] ' + cleanLang)}&body=${encodeURIComponent(body)}`;
        const emailUrl = `mailto:info@openpublisher.app?subject=${encodeURIComponent('OpenPublisher Language Request: ' + cleanLang)}&body=${encodeURIComponent(body)}`;
        return { githubUrl, emailUrl, body };
    }

    function buildLanguageRequestCardHtml(opts) {
        const isEmptyState = !!(opts && opts.isEmptyState);
        const prefill = (opts && opts.prefill) ? String(opts.prefill).trim() : '';
        const titleTxt = translateKeyOrPhrase('lang.request_card_title');
        const subtitleTxt = translateKeyOrPhrase('lang.request_card_subtitle');
        return `
            <button type="button"
                class="op-lang-option-card op-lang-request-card${isEmptyState ? ' op-lang-request-card-empty' : ''}"
                data-lang-request="true"
                data-lang-prefill="${escapeHtml(prefill)}">
                <div class="op-lang-option-icon op-lang-request-icon" aria-hidden="true"><i class="fas fa-plus"></i></div>
                <div class="op-lang-option-body">
                    <div class="op-lang-option-title-row">
                        <span class="op-lang-option-name">${escapeHtml(titleTxt)}</span>
                    </div>
                    <div class="op-lang-option-en">${escapeHtml(subtitleTxt)}</div>
                </div>
            </button>
        `;
    }

    function closeLanguageRequestDialog() {
        const reqOverlay = document.getElementById('op-lang-request-overlay');
        if (reqOverlay) {
            if (typeof reqOverlay._cleanupCombobox === 'function') {
                try { reqOverlay._cleanupCombobox(); } catch (_) {}
                reqOverlay._cleanupCombobox = null;
            }
            reqOverlay._closeComboboxPopup = null;
            reqOverlay.style.display = 'none';
            reqOverlay.innerHTML = '';
        }
    }

    function openLanguageRequestDialog(prefillQuery) {
        const prefill = String(prefillQuery || '').trim();
        let reqOverlay = document.getElementById('op-lang-request-overlay');
        if (!reqOverlay) {
            reqOverlay = document.createElement('div');
            reqOverlay.id = 'op-lang-request-overlay';
            reqOverlay.className = 'op-lang-request-overlay';
            reqOverlay.setAttribute('data-html2canvas-ignore', 'true');
            reqOverlay.setAttribute('data-no-i18n', 'true');
            reqOverlay.addEventListener('mousedown', (e) => {
                if (e.target === reqOverlay) closeLanguageRequestDialog();
            });
            document.body.appendChild(reqOverlay);
        }

        const titleTxt = translateKeyOrPhrase('lang.request_modal_title');
        const subtitleTxt = translateKeyOrPhrase('lang.request_modal_subtitle');
        const inputLabel = translateKeyOrPhrase('lang.request_input_label');
        const inputPlaceholder = translateKeyOrPhrase('lang.request_input_placeholder');
        const notesLabel = translateKeyOrPhrase('lang.request_notes_label');
        const notesPlaceholder = translateKeyOrPhrase('lang.request_notes_placeholder');
        const githubBtnTxt = translateKeyOrPhrase('lang.request_submit_github');
        const emailBtnTxt = translateKeyOrPhrase('lang.request_submit_email');
        const validationTxt = translateKeyOrPhrase('lang.request_validation');
        const closeTxt = translateKeyOrPhrase('Close');

        if (typeof reqOverlay._cleanupCombobox === 'function') {
            try { reqOverlay._cleanupCombobox(); } catch (_) {}
            reqOverlay._cleanupCombobox = null;
        }

        const allSuggestions = getRequestableLanguageSuggestions();

        reqOverlay.innerHTML = `
            <div class="op-lang-modal-card op-lang-request-dialog" role="dialog" aria-modal="true" aria-labelledby="op-lang-request-heading" data-no-i18n="true" style="transform: translate(0px, 0px);">
                <div class="op-lang-modal-header op-lang-request-header">
                    <div class="op-lang-modal-title-wrap">
                        <span class="op-lang-modal-globe"><i class="fas fa-language"></i></span>
                        <h3 id="op-lang-request-heading" class="op-lang-modal-title">${escapeHtml(titleTxt)}</h3>
                    </div>
                    <div class="op-dialog-header-actions">
                        <button type="button" class="custom-dialog-close op-lang-request-close-x" title="${escapeHtml(closeTxt)}" aria-label="${escapeHtml(closeTxt)}">
                            <i class="fas fa-times"></i>
                        </button>
                    </div>
                </div>
                <div class="op-lang-request-body">
                    <p class="op-lang-modal-subtitle">${escapeHtml(subtitleTxt)}</p>
                    <div class="op-lang-request-field">
                        <label class="op-lang-request-label" for="op-lang-request-input">${escapeHtml(inputLabel)}</label>
                        <div class="op-lang-request-combobox" id="op-lang-request-combobox">
                            <div class="op-lang-request-select-box" id="op-lang-request-select-box">
                                <input type="text"
                                    id="op-lang-request-input"
                                    class="op-lang-request-input"
                                    role="combobox"
                                    aria-autocomplete="list"
                                    aria-expanded="false"
                                    aria-controls="op-lang-request-listbox"
                                    value="${escapeHtml(prefill)}"
                                    placeholder="${escapeHtml(inputPlaceholder)}"
                                    autocomplete="off" />
                                <button type="button"
                                    id="op-lang-request-toggle"
                                    class="arrow-box op-lang-request-arrow-box"
                                    tabindex="-1"
                                    aria-label="${escapeHtml(inputLabel)}">
                                    <i class="fas fa-chevron-down" aria-hidden="true"></i>
                                </button>
                            </div>
                            <div id="op-lang-request-listbox" class="op-lang-request-listbox" role="listbox" style="display: none;"></div>
                        </div>
                    </div>
                    <div class="op-lang-request-field">
                        <label class="op-lang-request-label" for="op-lang-request-notes">${escapeHtml(notesLabel)}</label>
                        <textarea id="op-lang-request-notes"
                            class="op-lang-request-textarea"
                            rows="3"
                            placeholder="${escapeHtml(notesPlaceholder)}"></textarea>
                    </div>
                    <div id="op-lang-request-error" class="op-lang-request-error" role="alert" style="display: none;"></div>
                </div>
                <div class="op-lang-modal-footer op-lang-request-footer">
                    <button type="button" id="op-lang-request-github-btn" class="btn-primary op-lang-request-github-btn">
                        <i class="fab fa-github" aria-hidden="true"></i>
                        <span>${escapeHtml(githubBtnTxt)}</span>
                    </button>
                    <button type="button" id="op-lang-request-email-btn" class="op-lang-request-email-btn">
                        <i class="fas fa-envelope" aria-hidden="true"></i>
                        <span>${escapeHtml(emailBtnTxt)}</span>
                    </button>
                </div>
            </div>
        `;

        reqOverlay.style.display = 'flex';

        const dialogBox = reqOverlay.querySelector('.op-lang-request-dialog');
        const headerEl = reqOverlay.querySelector('.op-lang-request-header');
        if (dialogBox && headerEl && typeof DialogSystem !== 'undefined' && typeof DialogSystem.makeDraggable === 'function') {
            DialogSystem.makeDraggable(dialogBox, headerEl);
        }

        const closeX = reqOverlay.querySelector('.op-lang-request-close-x');
        const comboboxEl = reqOverlay.querySelector('#op-lang-request-combobox');
        const langInput = reqOverlay.querySelector('#op-lang-request-input');
        const toggleBtn = reqOverlay.querySelector('#op-lang-request-toggle');
        const listboxEl = reqOverlay.querySelector('#op-lang-request-listbox');
        const notesInput = reqOverlay.querySelector('#op-lang-request-notes');
        const errorEl = reqOverlay.querySelector('#op-lang-request-error');
        const githubBtn = reqOverlay.querySelector('#op-lang-request-github-btn');
        const emailBtn = reqOverlay.querySelector('#op-lang-request-email-btn');

        if (closeX) {
            closeX.addEventListener('click', closeLanguageRequestDialog);
        }

        const clearError = () => {
            if (errorEl) {
                errorEl.style.display = 'none';
                errorEl.textContent = '';
            }
        };

        let activeIndex = -1;
        let currentVisibleItems = [];
        let suppressNextFocusOpen = false;

        const isPopupOpen = () => Boolean(listboxEl && listboxEl.style.display !== 'none');

        const closePopup = () => {
            if (listboxEl) listboxEl.style.display = 'none';
            if (comboboxEl) comboboxEl.classList.remove('is-open');
            if (langInput) langInput.setAttribute('aria-expanded', 'false');
            activeIndex = -1;
        };

        reqOverlay._closeComboboxPopup = closePopup;

        const updateActiveOptionHighlight = () => {
            if (!listboxEl) return;
            const opts = listboxEl.querySelectorAll('.op-lang-request-option');
            opts.forEach((optEl, idx) => {
                const isAct = (idx === activeIndex);
                const isSel = optEl.classList.contains('is-selected');
                optEl.classList.toggle('is-active', isAct);
                optEl.setAttribute('aria-selected', (isAct || isSel) ? 'true' : 'false');
                if (isAct && typeof optEl.scrollIntoView === 'function') {
                    optEl.scrollIntoView({ block: 'nearest' });
                }
            });
        };

        const renderListboxOptions = (items) => {
            if (!listboxEl) return;
            currentVisibleItems = items;
            activeIndex = -1;
            const currentValLower = langInput ? String(langInput.value || '').trim().toLowerCase() : '';
            listboxEl.innerHTML = items.map((item) => {
                const isSelected = (currentValLower !== '' && item.toLowerCase() === currentValLower);
                const match = item.match(/^(.+?)\s*\((.+)\)$/);
                const mainHtml = match
                    ? `<span class="op-lang-req-opt-main">${escapeHtml(match[1].trim())}</span> <span class="op-lang-req-opt-native">(${escapeHtml(match[2].trim())})</span>`
                    : `<span class="op-lang-req-opt-main">${escapeHtml(item)}</span>`;
                return `<div class="op-lang-request-option${isSelected ? ' is-selected' : ''}" role="option" aria-selected="${isSelected ? 'true' : 'false'}" data-value="${escapeHtml(item)}"><span class="op-lang-req-opt-text">${mainHtml}</span><i class="fas fa-check op-lang-req-opt-check" aria-hidden="true"></i></div>`;
            }).join('');
        };

        const openPopup = (forceFullIfExactOrEmpty) => {
            if (!listboxEl) return;
            const query = langInput ? String(langInput.value || '').trim().toLowerCase() : '';
            const matchesExact = query !== '' && allSuggestions.some((s) => s.toLowerCase() === query);
            const items = (!query || (forceFullIfExactOrEmpty && matchesExact))
                ? allSuggestions
                : allSuggestions.filter((s) => s.toLowerCase().includes(query));

            if (!items.length) {
                closePopup();
                return;
            }
            renderListboxOptions(items);
            listboxEl.style.display = 'block';
            if (comboboxEl) comboboxEl.classList.add('is-open');
            if (langInput) langInput.setAttribute('aria-expanded', 'true');
            const selectedEl = listboxEl.querySelector('.op-lang-request-option.is-selected');
            if (selectedEl && typeof selectedEl.scrollIntoView === 'function') {
                selectedEl.scrollIntoView({ block: 'nearest' });
            }
        };

        const selectOptionValue = (val) => {
            if (langInput) langInput.value = val;
            clearError();
            closePopup();
            if (langInput && typeof langInput.focus === 'function') {
                suppressNextFocusOpen = true;
                try { langInput.focus(); } catch (_) {}
                suppressNextFocusOpen = false;
            }
        };

        if (listboxEl) {
            listboxEl.addEventListener('mousedown', (e) => {
                const optEl = e.target && e.target.closest ? e.target.closest('.op-lang-request-option') : null;
                if (optEl) {
                    e.preventDefault();
                }
            });
            listboxEl.addEventListener('click', (e) => {
                const optEl = e.target && e.target.closest ? e.target.closest('.op-lang-request-option') : null;
                if (!optEl) return;
                const val = optEl.getAttribute('data-value') || '';
                if (val) selectOptionValue(val);
            });
        }

        if (toggleBtn) {
            toggleBtn.addEventListener('mousedown', (e) => {
                e.preventDefault();
            });
            toggleBtn.addEventListener('click', () => {
                if (isPopupOpen()) {
                    closePopup();
                } else {
                    openPopup(true);
                }
                if (langInput && typeof langInput.focus === 'function') {
                    suppressNextFocusOpen = true;
                    try { langInput.focus(); } catch (_) {}
                    suppressNextFocusOpen = false;
                }
            });
        }

        const onOutsideMouseDown = (e) => {
            if (!isPopupOpen()) return;
            if (comboboxEl && comboboxEl.contains(e.target)) return;
            closePopup();
        };
        document.addEventListener('mousedown', onOutsideMouseDown);
        reqOverlay._cleanupCombobox = () => {
            document.removeEventListener('mousedown', onOutsideMouseDown);
        };

        const readValidatedInput = () => {
            const langVal = langInput ? String(langInput.value || '').trim() : '';
            const notesVal = notesInput ? String(notesInput.value || '').trim() : '';
            if (!langVal) {
                if (errorEl) {
                    errorEl.textContent = validationTxt;
                    errorEl.style.display = 'block';
                }
                if (langInput && typeof langInput.focus === 'function') {
                    suppressNextFocusOpen = true;
                    try { langInput.focus(); } catch (_) {}
                    suppressNextFocusOpen = false;
                }
                return null;
            }
            clearError();
            return { langVal, notesVal };
        };

        if (langInput) {
            langInput.addEventListener('input', () => {
                clearError();
                openPopup(false);
            });
            langInput.addEventListener('focus', () => {
                if (suppressNextFocusOpen) return;
                openPopup(true);
            });
            langInput.addEventListener('click', () => {
                if (!isPopupOpen()) openPopup(true);
            });
            langInput.addEventListener('keydown', (e) => {
                if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    if (!isPopupOpen()) {
                        openPopup(true);
                    }
                    if (currentVisibleItems.length > 0) {
                        activeIndex = (activeIndex + 1) % currentVisibleItems.length;
                        updateActiveOptionHighlight();
                    }
                    return;
                }
                if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    if (!isPopupOpen()) {
                        openPopup(true);
                    }
                    if (currentVisibleItems.length > 0) {
                        activeIndex = (activeIndex <= 0) ? (currentVisibleItems.length - 1) : (activeIndex - 1);
                        updateActiveOptionHighlight();
                    }
                    return;
                }
                if (e.key === 'Escape') {
                    if (isPopupOpen()) {
                        e.preventDefault();
                        e.stopPropagation();
                        closePopup();
                    }
                    return;
                }
                if (e.key === 'Enter') {
                    if (isPopupOpen() && activeIndex >= 0 && activeIndex < currentVisibleItems.length) {
                        e.preventDefault();
                        selectOptionValue(currentVisibleItems[activeIndex]);
                        return;
                    }
                    if (githubBtn) {
                        e.preventDefault();
                        githubBtn.click();
                    }
                }
            });
            if (typeof langInput.focus === 'function') {
                setTimeout(() => {
                    suppressNextFocusOpen = true;
                    try { langInput.focus(); } catch (_) {}
                    suppressNextFocusOpen = false;
                }, 0);
            }
        }

        if (githubBtn) {
            githubBtn.addEventListener('click', () => {
                const vals = readValidatedInput();
                if (!vals) return;
                const { githubUrl } = buildLanguageRequestUrls(vals.langVal, vals.notesVal);
                try {
                    window.open(githubUrl, '_blank', 'noopener,noreferrer');
                } catch (_) {}
                closeLanguageRequestDialog();
            });
        }

        if (emailBtn) {
            emailBtn.addEventListener('click', () => {
                const vals = readValidatedInput();
                if (!vals) return;
                const { emailUrl } = buildLanguageRequestUrls(vals.langVal, vals.notesVal);
                try {
                    const a = document.createElement('a');
                    a.href = emailUrl;
                    a.style.display = 'none';
                    document.body.appendChild(a);
                    a.click();
                    if (typeof a.remove === 'function') a.remove();
                    else if (a.parentNode) a.parentNode.removeChild(a);
                } catch (_) {}
                closeLanguageRequestDialog();
            });
        }
    }

    function buildLanguageModalCardsHtml(filteredLocales, opts) {
        const { isAutoSelected, activeBadgeTxt, rtlTxt, noMatchesTxt, showAuto } = opts;
        const trimmedSearch = String(modalSearchQuery || '').trim();
        if (!filteredLocales.length) {
            if (showAuto) return '';
            return `
                <div class="op-lang-empty-state" role="status">
                    <i class="fas fa-search" aria-hidden="true"></i>
                    <span>${escapeHtml(noMatchesTxt)}</span>
                </div>
                ${buildLanguageRequestCardHtml({ isEmptyState: true, prefill: trimmedSearch })}
            `;
        }

        const cardsHtml = filteredLocales.map((loc) => {
            const isSelected = (savedPreference === loc.code);
            const isEffective = (!isSelected && isAutoSelected && activeLocaleCode === loc.code);
            const hasDistinctEnglish = loc.englishName && loc.nativeName !== loc.englishName;
            const fullContribTooltip = Array.isArray(loc.contributors) && loc.contributors.length > 0
                ? translateKeyOrPhrase('lang.contributors_prefix', [loc.contributors.join(', ')])
                : '';
            const namedContributors = getNamedContributors(loc);
            const namedContribText = namedContributors.join(', ');
            const isRtlLoc = (loc.dir === 'rtl');

            return `
                <button type="button"
                    class="op-lang-option-card ${isSelected ? 'selected' : ''} ${isEffective ? 'effective' : ''}"
                    data-lang-choice="${escapeHtml(loc.code)}"
                    ${fullContribTooltip ? `title="${escapeHtml(fullContribTooltip)}"` : ''}
                    aria-pressed="${isSelected ? 'true' : 'false'}">
                    <div class="op-lang-option-icon op-lang-flag-ball" data-no-i18n="true">${getLocaleFlagBallHtml(loc.code)}</div>
                    <div class="op-lang-option-body">
                        <div class="op-lang-option-title-row">
                            <span class="op-lang-option-name" data-no-i18n="true">${escapeHtml(loc.nativeName)}</span>
                            ${isRtlLoc ? `<span class="op-lang-badge dir">${escapeHtml(rtlTxt)}</span>` : ''}
                            ${isEffective ? `<span class="op-lang-badge active">${escapeHtml(activeBadgeTxt)}</span>` : ''}
                        </div>
                        ${hasDistinctEnglish ? `<div class="op-lang-option-en" data-no-i18n="true">${escapeHtml(loc.englishName)}</div>` : ''}
                        ${namedContribText ? `<div class="op-lang-option-contrib" data-no-i18n="true">${escapeHtml(namedContribText)}</div>` : ''}
                    </div>
                    ${isSelected ? `<div class="op-lang-option-check" aria-hidden="true"><i class="fas fa-check-circle"></i></div>` : ''}
                </button>
            `;
        }).join('');

        return trimmedSearch
            ? cardsHtml
            : cardsHtml + buildLanguageRequestCardHtml({ isEmptyState: false, prefill: '' });
    }

    function getLanguageModalContext() {
        const locales = (manifestData && Array.isArray(manifestData.locales)) ? manifestData.locales : FALLBACK_MANIFEST.locales;
        const detectedCode = detectBrowserLocale();
        const detectedInfo = getLocaleInfo(detectedCode) || locales[0];
        const detectedDisplay = detectedInfo
            ? (detectedInfo.nativeName === detectedInfo.englishName
                ? detectedInfo.nativeName
                : `${detectedInfo.nativeName} (${detectedInfo.englishName})`)
            : detectedCode.toUpperCase();

        const autoTitle = translateKeyOrPhrase('lang.auto_option');
        const autoSub = translateKeyOrPhrase('lang.auto_detected', [detectedDisplay]);
        const isAutoSelected = (savedPreference === 'auto');

        return {
            locales,
            localeCount: locales.length,
            detectedCode,
            detectedInfo,
            detectedDisplay,
            titleTxt: translateKeyOrPhrase('lang.modal_title'),
            subtitleTxt: translateKeyOrPhrase('lang.modal_subtitle'),
            autoTitle,
            autoSub,
            activeBadgeTxt: translateKeyOrPhrase('lang.current_badge'),
            rtlTxt: translateKeyOrPhrase('lang.rtl_badge'),
            githubLinkTxt: translateKeyOrPhrase('lang.github_link'),
            searchPlaceholder: translateKeyOrPhrase('lang.search_placeholder'),
            noMatchesTxt: translateKeyOrPhrase('lang.no_matches'),
            clearSearchTxt: translateKeyOrPhrase('lang.clear_search'),
            countTooltip: translateKeyOrPhrase('lang.count_tooltip', [locales.length]),
            helpTooltip: translateKeyOrPhrase('lang.help_tooltip'),
            closeTxt: translateKeyOrPhrase('lang.close'),
            issueHref: (manifestData && manifestData.issueUrl) || ISSUE_URL,
            isAutoSelected
        };
    }

    function buildLanguageModalInnerHtml() {
        const ctx = getLanguageModalContext();
        const { filteredLocales, showAuto } = filterLanguageEntries(ctx.locales, modalSearchQuery, {
            autoTitle: ctx.autoTitle,
            autoSub: ctx.autoSub,
            detectedCode: ctx.detectedCode,
            detectedNative: ctx.detectedInfo ? ctx.detectedInfo.nativeName : '',
            detectedEnglish: ctx.detectedInfo ? ctx.detectedInfo.englishName : ''
        });

        const gridHtml = buildLanguageModalCardsHtml(filteredLocales, {
            isAutoSelected: ctx.isAutoSelected,
            activeBadgeTxt: ctx.activeBadgeTxt,
            rtlTxt: ctx.rtlTxt,
            noMatchesTxt: ctx.noMatchesTxt,
            showAuto
        });

        return `
            <div class="op-lang-modal-card" role="dialog" aria-modal="true" aria-labelledby="op-lang-modal-heading" data-no-i18n="true" style="transform: translate(${modalDragOffset.x}px, ${modalDragOffset.y}px);">
                <div class="op-lang-modal-header">
                    <div class="op-lang-modal-title-wrap">
                        <span class="op-lang-modal-globe"><i class="fas fa-globe"></i></span>
                        <h3 id="op-lang-modal-heading" class="op-lang-modal-title">${escapeHtml(ctx.titleTxt)}</h3>
                        <span class="op-lang-modal-count" title="${escapeHtml(ctx.countTooltip)}" aria-label="${escapeHtml(ctx.countTooltip)}" data-no-i18n="true">${ctx.localeCount}</span>
                    </div>
                    <div class="op-dialog-header-actions">
                        <button type="button" class="custom-dialog-close op-modal-help-btn op-lang-help-btn" title="${escapeHtml(ctx.helpTooltip)}" aria-label="${escapeHtml(ctx.helpTooltip)}">
                            <i class="fas fa-question"></i>
                        </button>
                        <button type="button" class="custom-dialog-close op-lang-close-x" title="${escapeHtml(translateKeyOrPhrase('Close'))}" aria-label="${escapeHtml(translateKeyOrPhrase('Close'))}">
                            <i class="fas fa-times"></i>
                        </button>
                    </div>
                </div>
                <div class="op-lang-modal-body">
                    <p class="op-lang-modal-subtitle">${escapeHtml(ctx.subtitleTxt)}</p>
                    <div class="op-lang-top-controls">
                        <div class="op-lang-search-wrap">
                            <i class="fas fa-search op-lang-search-icon" aria-hidden="true"></i>
                            <input type="text"
                                id="op-lang-search-input"
                                class="op-lang-search-input"
                                value="${escapeHtml(modalSearchQuery)}"
                                placeholder="${escapeHtml(ctx.searchPlaceholder)}"
                                aria-label="${escapeHtml(ctx.searchPlaceholder)}"
                                autocomplete="off"
                                spellcheck="false" />
                            <button type="button"
                                class="op-lang-search-clear"
                                style="display: ${modalSearchQuery ? 'inline-flex' : 'none'};"
                                aria-label="${escapeHtml(ctx.clearSearchTxt)}"
                                title="${escapeHtml(ctx.clearSearchTxt)}">
                                &times;
                            </button>
                        </div>
                        <button type="button"
                            class="op-lang-auto-row ${ctx.isAutoSelected ? 'selected' : ''}"
                            data-lang-choice="auto"
                            style="display: ${showAuto ? 'flex' : 'none'};"
                            aria-pressed="${ctx.isAutoSelected ? 'true' : 'false'}">
                            <span class="op-lang-option-icon op-lang-auto-icon" aria-hidden="true"><i class="fas fa-magic"></i></span>
                            <span class="op-lang-auto-text">
                                <span class="op-lang-option-name">${escapeHtml(ctx.autoTitle)}</span>
                                <span class="op-lang-auto-detected" data-no-i18n="true">${escapeHtml(ctx.autoSub)}</span>
                            </span>
                            ${ctx.isAutoSelected ? `<span class="op-lang-option-check" aria-hidden="true"><i class="fas fa-check-circle"></i></span>` : ''}
                        </button>
                    </div>
                    <div class="op-lang-grid" id="op-lang-grid">
                        ${gridHtml}
                    </div>
                </div>
                <div class="op-lang-modal-footer">
                    <a href="${escapeHtml(ctx.issueHref)}" target="_blank" rel="noopener noreferrer" class="op-lang-github-link">
                        <i class="fab fa-github" aria-hidden="true"></i>
                        <span>${escapeHtml(ctx.githubLinkTxt)}</span>
                    </a>
                    <button type="button" class="btn-primary op-lang-done-btn">${escapeHtml(ctx.closeTxt)}</button>
                </div>
            </div>
        `;
    }

    function wireLanguageChoiceButtons(root) {
        if (!root) return;
        root.querySelectorAll('[data-lang-choice]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const choice = btn.getAttribute('data-lang-choice') || 'auto';
                applyLanguageChoice(choice, { persist: true });
            });
        });
        root.querySelectorAll('[data-lang-request="true"]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const prefill = btn.getAttribute('data-lang-prefill') || '';
                openLanguageRequestDialog(prefill);
            });
        });
    }

    function refreshLanguageModalFilter(overlay) {
        if (!overlay) return;
        const ctx = getLanguageModalContext();
        const { filteredLocales, showAuto } = filterLanguageEntries(ctx.locales, modalSearchQuery, {
            autoTitle: ctx.autoTitle,
            autoSub: ctx.autoSub,
            detectedCode: ctx.detectedCode,
            detectedNative: ctx.detectedInfo ? ctx.detectedInfo.nativeName : '',
            detectedEnglish: ctx.detectedInfo ? ctx.detectedInfo.englishName : ''
        });

        const clearBtn = overlay.querySelector('.op-lang-search-clear');
        if (clearBtn) {
            clearBtn.style.display = modalSearchQuery ? 'inline-flex' : 'none';
        }
        const autoRow = overlay.querySelector('.op-lang-auto-row');
        if (autoRow) {
            autoRow.style.display = showAuto ? 'flex' : 'none';
        }
        const grid = overlay.querySelector('#op-lang-grid');
        if (grid) {
            grid.innerHTML = buildLanguageModalCardsHtml(filteredLocales, {
                isAutoSelected: ctx.isAutoSelected,
                activeBadgeTxt: ctx.activeBadgeTxt,
                rtlTxt: ctx.rtlTxt,
                noMatchesTxt: ctx.noMatchesTxt,
                showAuto
            });
            grid.scrollTop = 0;
            wireLanguageChoiceButtons(grid);
        }
    }

    function wireLanguageModalDrag(card, header) {
        if (activeModalDragCleanup) {
            activeModalDragCleanup();
            activeModalDragCleanup = null;
        }
        if (!card || !header) return;

        card.style.transform = `translate(${modalDragOffset.x}px, ${modalDragOffset.y}px)`;

        let dragging = false;
        let startX = 0;
        let startY = 0;
        let baseOffsetX = modalDragOffset.x;
        let baseOffsetY = modalDragOffset.y;
        let minDx = -Infinity;
        let maxDx = Infinity;
        let minDy = -Infinity;
        let maxDy = Infinity;

        const onMouseMove = (e) => {
            if (!dragging) return;
            e.preventDefault();
            const rawX = baseOffsetX + (e.clientX - startX);
            const rawY = baseOffsetY + (e.clientY - startY);
            const clampedX = Math.max(minDx, Math.min(maxDx, rawX));
            const clampedY = Math.max(minDy, Math.min(maxDy, rawY));
            modalDragOffset.x = clampedX;
            modalDragOffset.y = clampedY;
            card.style.transform = `translate(${clampedX}px, ${clampedY}px)`;
        };

        const stopDrag = () => {
            if (!dragging) return;
            dragging = false;
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', stopDrag);
        };

        const onMouseDown = (e) => {
            if (e.button !== 0) return;
            if (e.target && e.target.closest && e.target.closest('.op-dialog-header-actions, .custom-dialog-close, .op-modal-help-btn, button, input, a')) return;
            e.preventDefault();
            const rect = card.getBoundingClientRect();
            // Compute un-translated centered rect bounds so clamping matches viewport with 8px margin
            const baseLeft = rect.left - modalDragOffset.x;
            const baseTop = rect.top - modalDragOffset.y;
            const margin = 8;
            const vw = window.innerWidth || document.documentElement.clientWidth || 1024;
            const vh = window.innerHeight || document.documentElement.clientHeight || 768;
            minDx = Math.min(0, margin - baseLeft);
            maxDx = Math.max(0, (vw - margin) - (baseLeft + rect.width));
            minDy = Math.min(0, margin - baseTop);
            maxDy = Math.max(0, (vh - margin) - (baseTop + rect.height));

            dragging = true;
            startX = e.clientX;
            startY = e.clientY;
            baseOffsetX = modalDragOffset.x;
            baseOffsetY = modalDragOffset.y;
            document.addEventListener('mousemove', onMouseMove);
            document.addEventListener('mouseup', stopDrag);
        };

        header.addEventListener('mousedown', onMouseDown);
        activeModalDragCleanup = () => {
            stopDrag();
            header.removeEventListener('mousedown', onMouseDown);
        };
    }

    function wireLanguageModalEvents(overlay) {
        if (!overlay) return;
        const close = () => closeLanguageModal();
        const closeX = overlay.querySelector('.op-lang-close-x');
        const helpBtn = overlay.querySelector('.op-lang-help-btn');
        const doneBtn = overlay.querySelector('.op-lang-done-btn');
        if (closeX) closeX.onclick = close;
        if (doneBtn) doneBtn.onclick = close;
        if (helpBtn) {
            helpBtn.onclick = (e) => {
                if (e) e.stopPropagation();
                if (window.OpenPublisherHelp && typeof window.OpenPublisherHelp.open === 'function') {
                    window.OpenPublisherHelp.open('language-region');
                }
            };
        }

        const card = overlay.querySelector('.op-lang-modal-card');
        const header = overlay.querySelector('.op-lang-modal-header');
        wireLanguageModalDrag(card, header);

        wireLanguageChoiceButtons(overlay);

        const searchInput = overlay.querySelector('#op-lang-search-input');
        const clearBtn = overlay.querySelector('.op-lang-search-clear');

        if (searchInput) {
            searchInput.addEventListener('input', () => {
                modalSearchQuery = searchInput.value;
                refreshLanguageModalFilter(overlay);
            });
            searchInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    const visibleCards = overlay.querySelectorAll('#op-lang-grid .op-lang-option-card[data-lang-choice]');
                    if (visibleCards.length === 1) {
                        e.preventDefault();
                        const choice = visibleCards[0].getAttribute('data-lang-choice');
                        if (choice) applyLanguageChoice(choice, { persist: true });
                    } else if (visibleCards.length === 0) {
                        const autoRow = overlay.querySelector('.op-lang-auto-row');
                        if (autoRow && autoRow.style.display !== 'none') {
                            e.preventDefault();
                            applyLanguageChoice('auto', { persist: true });
                        }
                    }
                } else if (e.key === 'Escape') {
                    if (modalSearchQuery) {
                        e.preventDefault();
                        e.stopPropagation();
                        modalSearchQuery = '';
                        searchInput.value = '';
                        refreshLanguageModalFilter(overlay);
                    }
                }
            });
        }

        if (clearBtn && searchInput) {
            clearBtn.addEventListener('click', () => {
                modalSearchQuery = '';
                searchInput.value = '';
                refreshLanguageModalFilter(overlay);
                searchInput.focus();
            });
        }
    }

    function renderOpenLanguageModalIfVisible() {
        const overlay = document.getElementById('op-language-modal-overlay');
        if (!overlay || overlay.style.display === 'none') return;

        const prevGrid = overlay.querySelector('#op-lang-grid');
        const prevScrollTop = prevGrid ? prevGrid.scrollTop : 0;
        const prevInput = overlay.querySelector('#op-lang-search-input');
        const hadInputFocus = !!(prevInput && document.activeElement === prevInput);
        const selStart = hadInputFocus ? prevInput.selectionStart : null;
        const selEnd = hadInputFocus ? prevInput.selectionEnd : null;

        overlay.innerHTML = buildLanguageModalInnerHtml();
        wireLanguageModalEvents(overlay);

        const nextGrid = overlay.querySelector('#op-lang-grid');
        if (nextGrid) nextGrid.scrollTop = prevScrollTop;

        if (hadInputFocus) {
            const nextInput = overlay.querySelector('#op-lang-search-input');
            if (nextInput) {
                nextInput.focus();
                if (typeof selStart === 'number' && typeof selEnd === 'number') {
                    try { nextInput.setSelectionRange(selStart, selEnd); } catch (_) {}
                }
            }
        }
    }

    async function showLanguageModal() {
        await loadManifest();
        await ensureLocaleLoaded(DEFAULT_LOCALE);
        if (activeLocaleCode !== DEFAULT_LOCALE) {
            await ensureLocaleLoaded(activeLocaleCode);
        }

        let overlay = document.getElementById('op-language-modal-overlay');
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.id = 'op-language-modal-overlay';
            overlay.className = 'op-lang-modal-overlay';
            overlay.setAttribute('data-html2canvas-ignore', 'true');
            overlay.setAttribute('data-no-i18n', 'true');
            overlay.addEventListener('mousedown', (e) => {
                if (e.target === overlay) closeLanguageModal();
            });
            document.body.appendChild(overlay);
        }

        modalDragOffset = { x: 0, y: 0 };
        modalSearchQuery = '';
        overlay.innerHTML = buildLanguageModalInnerHtml();
        overlay.style.display = 'flex';
        wireLanguageModalEvents(overlay);
    }

    function closeLanguageModal() {
        closeLanguageRequestDialog();
        if (activeModalDragCleanup) {
            activeModalDragCleanup();
            activeModalDragCleanup = null;
        }
        modalSearchQuery = '';
        const overlay = document.getElementById('op-language-modal-overlay');
        if (overlay) overlay.style.display = 'none';
    }

    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            const closeOverlay = document.getElementById('op-desktop-close-overlay');
            if (closeOverlay && closeOverlay.style.display !== 'none') {
                e.preventDefault();
                e.stopPropagation();
                closeDesktopCloseModal('cancel');
                return;
            }
            const reqOverlay = document.getElementById('op-lang-request-overlay');
            if (reqOverlay && reqOverlay.style.display !== 'none') {
                const reqListbox = reqOverlay.querySelector('#op-lang-request-listbox');
                if (reqListbox && reqListbox.style.display !== 'none') {
                    e.preventDefault();
                    e.stopPropagation();
                    if (typeof reqOverlay._closeComboboxPopup === 'function') {
                        reqOverlay._closeComboboxPopup();
                    } else {
                        reqListbox.style.display = 'none';
                        const cb = reqOverlay.querySelector('#op-lang-request-combobox');
                        if (cb) cb.classList.remove('is-open');
                        const inp = reqOverlay.querySelector('#op-lang-request-input');
                        if (inp) inp.setAttribute('aria-expanded', 'false');
                    }
                    return;
                }
                e.preventDefault();
                e.stopPropagation();
                closeLanguageRequestDialog();
                return;
            }
            if (document.getElementById('op-universal-help-overlay') || document.getElementById('sp-help-overlay')) return;
            const overlay = document.getElementById('op-language-modal-overlay');
            if (overlay && overlay.style.display !== 'none') {
                e.stopPropagation();
                if (modalSearchQuery) {
                    const searchInput = overlay.querySelector('#op-lang-search-input');
                    modalSearchQuery = '';
                    if (searchInput) {
                        searchInput.value = '';
                        searchInput.focus();
                    }
                    refreshLanguageModalFilter(overlay);
                } else {
                    closeLanguageModal();
                }
            }
        }
    });

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('message', (e) => {
            const data = e && e.data;
            if (!data || typeof data !== 'object') return;
            if (data.type === 'OP_REQUEST_CLOSE') {
                handleDesktopCloseRequest(data.options || data);
            } else if (data.type === 'OP_APPLY_HOST_LOCALE') {
                applyHostLocale(data.languages || data.locale || data.payload);
            }
        });
    }

    function bootI18nAfterLoad() {
        if (bootPromise) return bootPromise;
        bootPromise = (async () => {
            if (initialDomReady) return;
            initialDomReady = true;

            await loadManifest();
            savedPreference = readSavedPreference();
            const targetCode = resolveEffectiveLocale(savedPreference);

            await ensureLocaleLoaded(DEFAULT_LOCALE);
            if (targetCode !== DEFAULT_LOCALE) {
                await ensureLocaleLoaded(targetCode);
            }

            // Wait until NW.js desktop wrapper contentload & 500ms initBridge finish scanning English ribbon group labels
            const settleDelayMs = isDesktopWrapperEnvironment() ? 650 : 60;
            if (targetCode !== DEFAULT_LOCALE) {
                await new Promise((resolve) => setTimeout(resolve, settleDelayMs));
            }

            // Re-resolve in case window.__OP_HOST_LANGUAGES__ arrived during settle delay while savedPreference === 'auto'
            const finalCode = resolveEffectiveLocale(savedPreference);
            if (finalCode !== DEFAULT_LOCALE) {
                await ensureLocaleLoaded(finalCode);
            }

            activeLocaleCode = finalCode;
            applyDocumentDirectionAndLang(activeLocaleCode);
            syncDefaultDocumentTitle();

            if (document.body) {
                if (activeLocaleCode !== DEFAULT_LOCALE) {
                    translateSubtree(document.body);
                    if (typeof window.refreshRibbonScrollArrows === 'function') {
                        requestAnimationFrame(() => {
                            try { window.refreshRibbonScrollArrows(true); } catch (_) {}
                        });
                    }
                }
                startMutationObserver();
            }

            pushWrapperStrings();
        })();
        return bootPromise;
    }

    if (document.readyState === 'complete') {
        bootI18nAfterLoad();
    } else {
        window.addEventListener('load', bootI18nAfterLoad, { once: true });
    }

    const OPI18n = {
        _initialized: true,
        STORAGE_KEY,
        WRAPPER_SYNC_KEYS: WRAPPER_SYNC_KEYS.slice(),
        getPreference: () => savedPreference,
        getLocale: () => activeLocaleCode,
        getDirection,
        isRTL: () => getDirection() === 'rtl',
        getManifest: () => manifestData,
        detectBrowserLocale,
        applyHostLocale,
        pushWrapperStrings,
        handleDesktopCloseRequest,
        setLanguage: (codeOrAuto) => applyLanguageChoice(codeOrAuto, { persist: true }),
        translateSubtree,
        normalizePhraseKey,
        t: translateKeyOrPhrase,
        openModal: showLanguageModal,
        closeModal: closeLanguageModal,
        openLanguageRequestDialog,
        buildLanguageRequestUrls,
        getLocaleFlagBallHtml,
        syncRtlLayout: syncRtlCoordDisplayPosition,
        getDefaultDocumentTitle,
        isDefaultDocumentTitle,
        syncDefaultDocumentTitle,
        onChange: (cb) => {
            if (typeof cb === 'function') {
                changeListeners.add(cb);
                return () => changeListeners.delete(cb);
            }
            return () => {};
        }
    };

    window.OPI18n = OPI18n;
    window.t = translateKeyOrPhrase;
    window.showLanguageModal = showLanguageModal;
    window.opApplyHostLocale = applyHostLocale;
    window.opHandleDesktopCloseRequest = handleDesktopCloseRequest;
})();
