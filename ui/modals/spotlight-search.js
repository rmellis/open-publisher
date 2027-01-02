/**
 * OpenPublisher - Apple Spotlight-Style Quick Tool & Command Search (v5.34.5)
 * Instant (<5ms) command palette (Ctrl+K / Cmd+K) with frosted-glass Light, Dark,
 * Bright-Theme, and RTL styling, live 30-language ribbon DOM auto-discovery,
 * curated tool/studio/page-size/page registry, category chips, fuzzy highlighting,
 * and persistent Recent commands.
 */
(function(window) {
    'use strict';

    const BACKDROP_ID = 'op-spotlight-backdrop';
    const DIALOG_ID = 'op-spotlight-dialog';
    const STYLE_ID = 'op-spotlight-style';
    const TRIGGER_ID = 'op-spotlight-trigger';
    const RECENT_KEY = 'opub_spotlight_recent';
    const MAX_RECENTS = 6;
    const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');

    let _isOpen = false;
    let _activeCategory = 'all';
    let _activeIndex = 0;
    let _renderedItems = [];
    let _indexedCommands = [];
    let _previousFocusEl = null;
    let _keydownBound = false;
    let _langBound = false;

    function tr(text) {
        if (window.OPI18n && typeof window.OPI18n.t === 'function') {
            return window.OPI18n.t(text);
        }
        return text;
    }

    function trf(pattern, ...args) {
        let out = tr(pattern);
        for (let i = 0; i < args.length; i++) {
            out = out.split('{' + i + '}').join(String(args[i]));
        }
        return out;
    }

    function escapeHtml(str) {
        return String(str === undefined || str === null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function formatShortcut(sc) {
        if (!sc) return '';
        if (!IS_MAC) return sc;
        return sc
            .replace(/Ctrl\+/gi, '⌘')
            .replace(/Shift\+/gi, '⇧')
            .replace(/Alt\+/gi, '⌥');
    }

    function loadRecents() {
        try {
            const raw = localStorage.getItem(RECENT_KEY);
            if (!raw) return [];
            const arr = JSON.parse(raw);
            return Array.isArray(arr) ? arr.filter(x => typeof x === 'string') : [];
        } catch (_) {
            return [];
        }
    }

    function recordRecent(id) {
        if (!id || id.startsWith('page:')) return;
        try {
            const list = loadRecents().filter(x => x !== id);
            list.unshift(id);
            localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, MAX_RECENTS)));
        } catch (_) {}
    }

    function dismissDashboardIfOpen() {
        const dash = document.getElementById('dashboard-overlay');
        if (dash && dash.style.display && dash.style.display !== 'none') {
            if (window.DashboardSystem && typeof window.DashboardSystem.hide === 'function') {
                window.DashboardSystem.hide();
            } else {
                dash.style.display = 'none';
            }
        }
    }

    function clickRibbonBtn(idOrSelector, fallbackTab) {
        dismissDashboardIfOpen();
        const el = idOrSelector.startsWith('#') || idOrSelector.startsWith('.') || idOrSelector.includes('[')
            ? document.querySelector(idOrSelector)
            : document.getElementById(idOrSelector);
        if (el) {
            if (fallbackTab && typeof window.switchTab === 'function') {
                window.switchTab(fallbackTab);
            }
            setTimeout(() => el.click(), 30);
            return true;
        }
        return false;
    }

    function applyPageSizeWithFeedback(formatKey) {
        dismissDashboardIfOpen();
        if (typeof window.setPageSize === 'function') {
            window.setPageSize(formatKey);
        }
        if (typeof window.showToast === 'function') {
            window.showToast(formatKey, 'info');
        }
    }

    function getCategoryDefs() {
        const cats = [
            { id: 'all', text: tr('All') },
            { id: 'tools', text: tr('Tools') },
            { id: 'fun', text: tr('Fun Studios') },
            { id: 'sizes', text: tr('Page Sizes') },
            { id: 'file', text: tr('File & Export') },
            { id: 'view', text: tr('View & Settings') }
        ];
        if (typeof state !== 'undefined' && Array.isArray(state.pages) && state.pages.length > 1) {
            cats.push({ id: 'pages', text: tr('Pages') });
        }
        return cats;
    }

    const SUGGESTED_IDS = [
        'export-pdf',
        'templates',
        'find-replace',
        'qr-studio',
        'perspective-warp',
        'paper-stock',
        'fun-paper-nets',
        'fun-coloring',
        'fun-maze',
        'fun-sudoku',
        'fun-bracket',
        'language-region'
    ];

    function buildCuratedCommands() {
        return [
            // --- 11 FUN TAB STUDIOS ---
            {
                id: 'fun-paper-nets', name: 'Paper Nets & Boxes', sub: 'Fun Studios', cat: 'fun', icon: 'fas fa-box-open',
                ribbonId: 'btn-fun-papernets',
                keys: 'paper engineering 3d nets box boxes fold origami net packaging envelope gift tent cube pyramid cut score die-cut craft',
                run: () => { dismissDashboardIfOpen(); if (window.PaperNetsStudio) window.PaperNetsStudio.showModal(); }
            },
            {
                id: 'fun-coloring', name: 'Coloring & Mandalas', sub: 'Fun Studios', cat: 'fun', icon: 'fas fa-palette',
                ribbonId: 'btn-fun-coloring',
                keys: 'coloring book colouring mandala mandalas stained glass line art photo sketch outline kids art craft',
                run: () => { dismissDashboardIfOpen(); if (window.ColoringMandalaStudio) window.ColoringMandalaStudio.showModal(); }
            },
            {
                id: 'fun-maze', name: 'Maze Architect', sub: 'Fun Studios', cat: 'fun', icon: 'fas fa-route',
                ribbonId: 'btn-fun-maze',
                keys: 'maze labyrinth puzzle path solver polar hex grid silhouette kids game',
                run: () => { dismissDashboardIfOpen(); if (window.MazeArchitectStudio) window.MazeArchitectStudio.showModal(); }
            },
            {
                id: 'fun-sudoku', name: 'Sudoku & Math', sub: 'Fun Studios', cat: 'fun', icon: 'fas fa-border-all',
                ribbonId: 'btn-fun-sudoku',
                keys: 'sudoku calcudoku kenken math maths arithmetic logic puzzle grid kids numbers square',
                run: () => { dismissDashboardIfOpen(); if (window.SudokuMathStudio) window.SudokuMathStudio.showModal(); }
            },
            {
                id: 'fun-bracket', name: 'Tournament Bracket', sub: 'Fun Studios', cat: 'fun', icon: 'fas fa-trophy',
                ribbonId: 'btn-fun-bracket',
                keys: 'bracket tournament cup elimination sports esports championship playoffs fixture schedule',
                run: () => { dismissDashboardIfOpen(); if (window.TournamentBracketStudio) window.TournamentBracketStudio.showModal(); }
            },
            {
                id: 'fun-wordsearch', name: 'Word Search Studio', sub: 'Fun Studios', cat: 'fun', icon: 'fas fa-search',
                ribbonId: 'btn-fun-wordsearch',
                keys: 'word search wordsearch puzzle worksheet classroom hidden words',
                run: () => { dismissDashboardIfOpen(); if (window.WordSearchStudio) window.WordSearchStudio.showModal(); }
            },
            {
                id: 'fun-crossword', name: 'Crossword Builder', sub: 'Fun Studios', cat: 'fun', icon: 'fas fa-th',
                ribbonId: 'btn-fun-crossword',
                keys: 'crossword criss-cross clues puzzle worksheet vocabulary',
                run: () => { dismissDashboardIfOpen(); if (window.CrosswordStudio) window.CrosswordStudio.showModal(); }
            },
            {
                id: 'fun-codebreaker', name: 'Codebreaker Grid', sub: 'Fun Studios', cat: 'fun', icon: 'fas fa-key',
                ribbonId: 'btn-fun-codebreaker',
                keys: 'codebreaker cipher secret code puzzle numbers letters',
                run: () => { dismissDashboardIfOpen(); if (window.CodebreakerStudio) window.CodebreakerStudio.showModal(); }
            },
            {
                id: 'fun-cryptogram', name: 'Cryptogram Frames', sub: 'Fun Studios', cat: 'fun', icon: 'fas fa-user-secret',
                ribbonId: 'btn-fun-cryptogram',
                keys: 'cryptogram pigpen braille morse substitution cipher secret message puzzle',
                run: () => { dismissDashboardIfOpen(); if (window.CryptogramStudio) window.CryptogramStudio.showModal(); }
            },
            {
                id: 'fun-dottodot', name: 'Connect the Dots', sub: 'Fun Studios', cat: 'fun', icon: 'fas fa-circle-nodes',
                ribbonId: 'btn-fun-dottodot',
                keys: 'connect the dots dot to dot join numbers drawing puzzle kids',
                run: () => { dismissDashboardIfOpen(); if (window.DotToDotStudio) window.DotToDotStudio.showModal(); }
            },
            {
                id: 'fun-bingoraffle', name: 'Bingo & Raffle', sub: 'Fun Studios', cat: 'fun', icon: 'fas fa-ticket-alt',
                ribbonId: 'btn-fun-bingoraffle',
                keys: 'bingo raffle tickets caller sheet numbers lottery event fundraiser',
                run: () => { dismissDashboardIfOpen(); if (window.BingoRaffleStudio) window.BingoRaffleStudio.showModal(); }
            },

            // --- 14 BUILT-IN PAGE SIZES & ENVELOPES ---
            {
                id: 'size-a2', name: 'A2', sub: '420 x 594mm', cat: 'sizes', icon: 'far fa-file-alt',
                keys: 'page size paper format iso poster large a2 420x594',
                run: () => applyPageSizeWithFeedback('A2')
            },
            {
                id: 'size-a3', name: 'A3', sub: '297 x 420mm', cat: 'sizes', icon: 'far fa-file-alt',
                keys: 'page size paper format iso poster a3 297x420',
                run: () => applyPageSizeWithFeedback('A3')
            },
            {
                id: 'size-a4', name: 'A4', sub: '210 x 297mm', cat: 'sizes', icon: 'far fa-file-alt',
                keys: 'page size paper format iso standard a4 210x297',
                run: () => applyPageSizeWithFeedback('A4')
            },
            {
                id: 'size-a5', name: 'A5', sub: '148 x 210mm', cat: 'sizes', icon: 'far fa-file-alt',
                keys: 'page size paper format iso flyer leaflet a5 148x210',
                run: () => applyPageSizeWithFeedback('A5')
            },
            {
                id: 'size-letter', name: 'Letter', sub: '8.5 x 11"', cat: 'sizes', icon: 'far fa-file-alt',
                keys: 'page size paper format us letter 8.5x11 american standard',
                run: () => applyPageSizeWithFeedback('Letter')
            },
            {
                id: 'size-legal', name: 'Legal', sub: '8.5 x 14"', cat: 'sizes', icon: 'far fa-file-alt',
                keys: 'page size paper format us legal 8.5x14',
                run: () => applyPageSizeWithFeedback('Legal')
            },
            {
                id: 'size-tabloid', name: 'Tabloid', sub: '11 x 17"', cat: 'sizes', icon: 'far fa-file-alt',
                keys: 'page size paper format us tabloid ledger 11x17 poster',
                run: () => applyPageSizeWithFeedback('Tabloid')
            },
            {
                id: 'size-businesscard', name: 'Business Card', sub: '3.5 x 2"', cat: 'sizes', icon: 'far fa-address-card',
                keys: 'page size paper format business card 10-up 10up visiting card 3.5x2',
                run: () => applyPageSizeWithFeedback('BusinessCard')
            },
            {
                id: 'size-square', name: 'Square', sub: '210 x 210mm', cat: 'sizes', icon: 'far fa-square',
                keys: 'page size paper format square instagram social 210x210',
                run: () => applyPageSizeWithFeedback('Square')
            },
            {
                id: 'size-dl', name: 'DL', sub: '220 x 110mm', cat: 'sizes', icon: 'far fa-envelope',
                keys: 'dl envelope envelopes mail mailing letter 220x110 page size paper format',
                run: () => applyPageSizeWithFeedback('DL')
            },
            {
                id: 'size-c6', name: 'C6', sub: '162 x 114mm', cat: 'sizes', icon: 'far fa-envelope',
                keys: 'c6 envelope envelopes mail card greeting 162x114 page size paper format',
                run: () => applyPageSizeWithFeedback('C6')
            },
            {
                id: 'size-c5', name: 'C5', sub: '229 x 162mm', cat: 'sizes', icon: 'far fa-envelope',
                keys: 'c5 envelope envelopes mail a5 229x162 page size paper format',
                run: () => applyPageSizeWithFeedback('C5')
            },
            {
                id: 'size-c4', name: 'C4', sub: '229 x 324mm', cat: 'sizes', icon: 'far fa-envelope',
                keys: 'c4 envelope envelopes mail pocket a4 229x324 page size paper format',
                run: () => applyPageSizeWithFeedback('C4')
            },
            {
                id: 'size-us10', name: 'US #10', sub: '9.5 x 4.125"', cat: 'sizes', icon: 'far fa-envelope',
                keys: 'us10 us #10 number 10 envelope envelopes mail american business 9.5x4.125 page size paper format',
                run: () => applyPageSizeWithFeedback('US10')
            },
            {
                id: 'size-custom', name: 'Custom Size...', sub: 'Page Sizes', cat: 'sizes', icon: 'fas fa-expand-arrows-alt',
                keys: 'resize custom dimensions width height dpi mm cm inches page setup',
                run: () => { dismissDashboardIfOpen(); if (typeof window.changeSize === 'function') window.changeSize(); }
            },

            // --- FILE & EXPORT ---
            {
                id: 'file-new', name: 'New', sub: 'File & Export', cat: 'file', icon: 'fas fa-file',
                keys: 'new document blank publication create file',
                run: () => { dismissDashboardIfOpen(); if (typeof window.handleNewDocument === 'function') window.handleNewDocument(); }
            },
            {
                id: 'file-open', name: 'Open', sub: 'File & Export', cat: 'file', icon: 'fas fa-folder-open',
                keys: 'open import load pub docx pdf xlsx csv tsv tiff opub file',
                run: () => { dismissDashboardIfOpen(); if (typeof window.openDocument === 'function') window.openDocument(); }
            },
            {
                id: 'templates', name: 'Templates', sub: 'File & Export', cat: 'file', icon: 'fas fa-layer-group',
                keys: 'templates gallery 280 flyers posters brochures newsletters resumes menus invitations certificates',
                run: () => { dismissDashboardIfOpen(); if (typeof window.showTemplateModal === 'function') window.showTemplateModal(); }
            },
            {
                id: 'dashboard', name: 'Dashboard', sub: 'File & Export', cat: 'file', icon: 'fas fa-th-large',
                keys: 'start screen home dashboard recent documents welcome',
                run: () => { if (window.DashboardSystem) window.DashboardSystem.show(); }
            },
            {
                id: 'file-save', name: 'Save', sub: 'File & Export', cat: 'file', icon: 'fas fa-save', sc: 'Ctrl+S',
                keys: 'save opub document file backup',
                run: () => { dismissDashboardIfOpen(); if (typeof window.saveDocument === 'function') window.saveDocument(); }
            },
            {
                id: 'file-save-as', name: 'Save As', sub: 'File & Export', cat: 'file', icon: 'fas fa-save',
                keys: 'save as copy rename opub file',
                run: () => { dismissDashboardIfOpen(); if (typeof window.saveDocumentAs === 'function') window.saveDocumentAs(); else if (typeof window.saveDocument === 'function') window.saveDocument(); }
            },
            {
                id: 'export-pdf', name: 'Export PDF', sub: 'File & Export', cat: 'file', icon: 'fas fa-file-pdf',
                keys: 'export pdf vector text clickable links save as pdf 384 dpi print',
                run: () => { dismissDashboardIfOpen(); if (typeof window.exportNativePDF === 'function') window.exportNativePDF(); }
            },
            {
                id: 'file-print', name: 'Print', sub: 'File & Export', cat: 'file', icon: 'fas fa-print', sc: 'Ctrl+P',
                keys: 'print printer paper physical output 384 dpi',
                run: () => { dismissDashboardIfOpen(); if (typeof window.printFullDocument === 'function') window.printFullDocument(); }
            },
            {
                id: 'file-booklet', name: 'Booklet', sub: 'File & Export', cat: 'file', icon: 'fas fa-book-open',
                ribbonId: 'ribbon-booklet-btn',
                keys: 'booklet saddle stitch imposition fold duplex magazine print',
                run: () => { dismissDashboardIfOpen(); if (typeof window.showBookletPrintInfoModal === 'function') window.showBookletPrintInfoModal(); else if (typeof window.printBooklet === 'function') window.printBooklet(); }
            },
            {
                id: 'file-card-sheet', name: 'Card Sheet', sub: 'File & Export', cat: 'file', icon: 'fas fa-th-large',
                ribbonId: 'ribbon-card-sheet-btn',
                keys: '10-up 10up card sheet business cards labels avery multi-up crop marks print',
                run: () => { dismissDashboardIfOpen(); if (typeof window.printCardSheet === 'function') window.printCardSheet(); else if (typeof window.showCardSheetModal === 'function') window.showCardSheetModal(); }
            },
            {
                id: 'export-html', name: 'Export HTML', sub: 'File & Export', cat: 'file', icon: 'fas fa-code',
                keys: 'export html web page email newsletter responsive save as html',
                run: () => { dismissDashboardIfOpen(); if (typeof window.showExportHTMLModal === 'function') window.showExportHTMLModal(); }
            },
            {
                id: 'export-image', name: 'Export Image', sub: 'File & Export', cat: 'file', icon: 'fas fa-image',
                keys: 'export image png jpeg jpg webp snapshot picture',
                run: () => { dismissDashboardIfOpen(); if (typeof window.showExportImageModal === 'function') window.showExportImageModal(); }
            },
            {
                id: 'export-email', name: 'Email Page', sub: 'File & Export', cat: 'file', icon: 'fas fa-envelope-open-text',
                keys: 'email eml share mail newsletter',
                run: () => { dismissDashboardIfOpen(); if (typeof window.shareCurrentPageEmail === 'function') window.shareCurrentPageEmail(); }
            },
            {
                id: 'export-xps', name: 'Export XPS', sub: 'File & Export', cat: 'file', icon: 'fas fa-file-alt',
                keys: 'export xps windows oxps document',
                run: () => { dismissDashboardIfOpen(); if (typeof window.exportXPS === 'function') window.exportXPS(); }
            },
            {
                id: 'pack-and-go', name: 'Pack & Go', sub: 'File & Export', cat: 'file', icon: 'fas fa-archive',
                keys: 'pack and go zip archive commercial print shop bundle fonts assets',
                run: () => { dismissDashboardIfOpen(); if (typeof window.packAndGo === 'function') window.packAndGo(); }
            },
            {
                id: 'import-spreadsheet', name: 'Import Excel / CSV / TSV', sub: 'File & Export', cat: 'file', icon: 'fas fa-file-excel',
                keys: 'spreadsheet excel xlsx xls csv tsv table import data',
                run: () => { dismissDashboardIfOpen(); if (window.SpreadsheetImportAssistant && typeof window.SpreadsheetImportAssistant.triggerFilePicker === 'function') window.SpreadsheetImportAssistant.triggerFilePicker(); }
            },

            // --- CORE TOOLS & DESIGN ---
            {
                id: 'find-replace', name: 'Find & Replace', sub: 'Tools', cat: 'tools', icon: 'fas fa-search', sc: 'Ctrl+H',
                keys: 'find search replace text word ctrl+f ctrl+h',
                run: () => { dismissDashboardIfOpen(); if (typeof window.openReplaceDialog === 'function') window.openReplaceDialog(); else if (typeof window.openFindDialog === 'function') window.openFindDialog(); }
            },
            {
                id: 'text-box', name: 'Text Box', sub: 'Tools', cat: 'tools', icon: 'fas fa-font', sc: 'T',
                keys: 'insert text box frame typography paragraph write',
                run: () => { dismissDashboardIfOpen(); if (typeof window.addTextBox === 'function') window.addTextBox(); }
            },
            {
                id: 'styled-text-box', name: 'Styled Text Box', sub: 'Tools', cat: 'tools', icon: 'fas fa-quote-left',
                ribbonId: 'btn-insert-styled-textbox',
                keys: 'styled text box callout quote card preset frame',
                run: () => clickRibbonBtn('btn-insert-styled-textbox', 'insert')
            },
            {
                id: 'wordart-beta', name: 'WordArt (BETA)', sub: 'Tools', cat: 'tools', icon: 'fas fa-wand-magic-sparkles',
                ribbonId: 'beta-wa-ribbon-btn',
                keys: 'wordart 3d curved neon metallic headline display text',
                run: () => { dismissDashboardIfOpen(); if (typeof window.showBetaWordArtModal === 'function') window.showBetaWordArtModal(); else if (typeof window.showWordArtModal === 'function') window.showWordArtModal(); }
            },
            {
                id: 'wordart-legacy', name: 'WordArt (LEGACY)', sub: 'Tools', cat: 'tools', icon: 'fas fa-heading',
                keys: 'wordart classic legacy retro headline text',
                run: () => { dismissDashboardIfOpen(); if (typeof window.showWordArtModal === 'function') window.showWordArtModal(); }
            },
            {
                id: 'variable-fonts', name: 'Variable Fonts', sub: 'Tools', cat: 'tools', icon: 'fas fa-sliders-h',
                keys: 'variable fonts vf opentype axes weight width optical slant typography custom font',
                run: () => { dismissDashboardIfOpen(); if (typeof window.showVariableFontsModal === 'function') window.showVariableFontsModal(); }
            },
            {
                id: 'insert-picture', name: 'Picture', sub: 'Tools', cat: 'tools', icon: 'fas fa-image',
                keys: 'insert picture photo image upload png jpg webp svg tiff',
                run: () => { dismissDashboardIfOpen(); if (typeof window.triggerUpload === 'function') window.triggerUpload(); }
            },
            {
                id: 'insert-placeholder', name: 'Picture Placeholder', sub: 'Tools', cat: 'tools', icon: 'far fa-image',
                keys: 'placeholder image frame photo box',
                run: () => { dismissDashboardIfOpen(); if (typeof window.addPicturePlaceholder === 'function') window.addPicturePlaceholder(); }
            },
            {
                id: 'shapes', name: 'Shapes', sub: 'Tools', cat: 'tools', icon: 'fas fa-shapes',
                keys: 'autoshapes vector shapes rectangle circle star polygon callout banner',
                run: () => clickRibbonBtn('#ribbon-insert [onclick*="toggleShapeMenu"]', 'insert')
            },
            {
                id: 'smart-arrows', name: 'Arrows', sub: 'Tools', cat: 'tools', icon: 'fas fa-long-arrow-alt-right',
                ribbonId: 'smart-arrows-btn',
                keys: 'smart arrows block arrow curved connector chevron pointer',
                run: () => clickRibbonBtn('smart-arrows-btn', 'insert')
            },
            {
                id: 'wrap-text', name: 'Wrap Text', sub: 'Tools', cat: 'tools', icon: 'fas fa-align-justify',
                ribbonId: 'ribbon-home-wrap-btn',
                keys: 'wrap text square tight through contours around image shape',
                run: () => clickRibbonBtn('ribbon-home-wrap-btn', 'home')
            },
            {
                id: 'multi-column', name: 'Columns', sub: 'Tools', cat: 'tools', icon: 'fas fa-columns',
                keys: 'multi-column columns text box newsletter magazine layout gutter divider',
                run: () => {
                    dismissDashboardIfOpen();
                    if (window.ContextMenuActions && typeof window.ContextMenuActions.formatTextBoxColumns === 'function') {
                        window.ContextMenuActions.formatTextBoxColumns();
                    } else if (typeof window.showTextBoxColumnsModal === 'function') {
                        window.showTextBoxColumnsModal();
                    } else {
                        clickRibbonBtn('#ribbon-home [onclick*="Columns"], #ribbon-design [onclick*="Columns"]', 'home');
                    }
                }
            },
            {
                id: 'table', name: 'Table', sub: 'Tools', cat: 'tools', icon: 'fas fa-table',
                keys: 'insert table grid rows columns spreadsheet schedule pricing',
                run: () => clickRibbonBtn('#ribbon-insert [onclick*="toggleTableMenu"]', 'insert')
            },
            {
                id: 'qr-studio', name: 'QR Code', sub: 'Tools', cat: 'tools', icon: 'fas fa-qrcode',
                keys: 'qr code studio vector svg scan wifi vcard url barcode',
                run: () => { dismissDashboardIfOpen(); if (typeof window.showQRCodeModal === 'function') window.showQRCodeModal(); }
            },
            {
                id: 'perspective-warp', name: '3D Perspective', sub: 'Tools', cat: 'tools', icon: 'fas fa-cube',
                keys: '3d perspective warp studio picture tilt skew corner pin mockup card shadow',
                run: () => { dismissDashboardIfOpen(); if (typeof window.showPerspectiveWarpModal === 'function') window.showPerspectiveWarpModal(); }
            },
            {
                id: 'clipart', name: 'Clipart', sub: 'Tools', cat: 'tools', icon: 'fas fa-icons',
                keys: 'clipart illustrations graphics stickers transparent png',
                run: () => { dismissDashboardIfOpen(); if (typeof window.showWebClipartModal === 'function') window.showWebClipartModal(); }
            },
            {
                id: 'emojis', name: 'Emojis', sub: 'Tools', cat: 'tools', icon: 'far fa-smile',
                keys: 'emoji emojis twemoji icons smiley',
                run: () => { dismissDashboardIfOpen(); if (typeof window.showClipartModal === 'function') window.showClipartModal(); }
            },
            {
                id: 'symbols', name: 'Symbol', sub: 'Tools', cat: 'tools', icon: 'fas fa-omega',
                keys: 'symbol special characters unicode copyright trademark arrow math',
                run: () => { dismissDashboardIfOpen(); if (typeof window.showSymbolModal === 'function') window.showSymbolModal(); }
            },
            {
                id: 'chart', name: 'Chart', sub: 'Tools', cat: 'tools', icon: 'fas fa-chart-pie',
                ribbonId: 'chart-btn',
                keys: 'chart graph pie bar column line donut radar data visualization',
                run: () => { dismissDashboardIfOpen(); if (typeof window.showChartModal === 'function') window.showChartModal(); }
            },
            {
                id: 'progress-bar', name: 'Progress Bar', sub: 'Tools', cat: 'tools', icon: 'fas fa-tasks',
                ribbonId: 'progress-bar-btn',
                keys: 'progress bar kpi skill meter tracker',
                run: () => { dismissDashboardIfOpen(); if (typeof window.showProgressBarModal === 'function') window.showProgressBarModal(); else if (window.ProgressBarEngine) window.ProgressBarEngine.showModal(); }
            },
            {
                id: 'ad-badges', name: 'Ads', sub: 'Tools', cat: 'tools', icon: 'fas fa-certificate',
                keys: 'ad badge starburst ribbon discount seal promo sticker',
                run: () => { dismissDashboardIfOpen(); if (typeof window.showAdModal === 'function') window.showAdModal(); }
            },
            {
                id: 'coupons', name: 'Coupons', sub: 'Tools', cat: 'tools', icon: 'fas fa-cut',
                keys: 'coupon voucher ticket tear-off promo discount',
                run: () => { dismissDashboardIfOpen(); if (typeof window.showCouponModal === 'function') window.showCouponModal(); }
            },
            {
                id: 'page-parts', name: 'Page Parts', sub: 'Tools', cat: 'tools', icon: 'fas fa-puzzle-piece',
                keys: 'page parts building blocks sidebar pull quote callout checklist bio',
                run: () => { dismissDashboardIfOpen(); if (typeof window.showPagePartsModal === 'function') window.showPagePartsModal(); }
            },
            {
                id: 'page-borders', name: 'Borders', sub: 'Tools', cat: 'tools', icon: 'far fa-square',
                keys: 'page border frame decorative certificate ornate',
                run: () => clickRibbonBtn('#ribbon-design [onclick*="toggleBorderMenu"]', 'design')
            },
            {
                id: 'border-art', name: 'Border Art', sub: 'Tools', cat: 'tools', icon: 'fas fa-border-style',
                ribbonId: 'border-art-btn',
                keys: 'border art clipart frame decorative hearts stars flowers',
                run: () => clickRibbonBtn('border-art-btn', 'insert')
            },
            {
                id: 'watermark', name: 'Watermark', sub: 'Tools', cat: 'tools', icon: 'fas fa-tint',
                ribbonId: 'ribbon-watermark-btn',
                keys: 'watermark draft confidential copy proof stamp background',
                run: () => { dismissDashboardIfOpen(); if (window.WatermarkEngine) window.WatermarkEngine.showModal(); }
            },
            {
                id: 'theme-studio', name: 'Theme Studio', sub: 'Tools', cat: 'tools', icon: 'fas fa-swatchbook',
                keys: 'theme studio page background textures gradient colors 700',
                run: () => { dismissDashboardIfOpen(); if (window.ThemeStudio && typeof window.ThemeStudio.openModal === 'function') window.ThemeStudio.openModal(); else if (typeof window.openThemeStudio === 'function') window.openThemeStudio(); else clickRibbonBtn('#ribbon-design [onclick*="ThemeStudio"], #ribbon-design [onclick*="themeStudio"]', 'design'); }
            },
            {
                id: 'format-background', name: 'Format Background', sub: 'Tools', cat: 'tools', icon: 'fas fa-fill-drip',
                keys: 'format background page color gradient image base64 wallpaper',
                run: () => { dismissDashboardIfOpen(); if (window.ContextMenuActions && typeof window.ContextMenuActions.formatBackground === 'function') window.ContextMenuActions.formatBackground(); }
            },
            {
                id: 'header-footer', name: 'Header & Footer', sub: 'Tools', cat: 'tools', icon: 'fas fa-window-maximize',
                ribbonId: 'ribbon-design-hf-btn',
                keys: 'header footer running title page numbers',
                run: () => { dismissDashboardIfOpen(); if (typeof window.toggleHeaderFooter === 'function') window.toggleHeaderFooter(); }
            },
            {
                id: 'master-pages', name: 'Master Page', sub: 'Tools', cat: 'tools', icon: 'fas fa-clone',
                keys: 'master page template repeating header footer background',
                run: () => { dismissDashboardIfOpen(); if (typeof window.addMasterPage === 'function') window.addMasterPage(); }
            },
            {
                id: 'ai-layout', name: 'AI Layout Assistant', sub: 'Tools', cat: 'tools', icon: 'fas fa-sparkles',
                ribbonId: 'ribbon-home-ai-btn',
                keys: 'ai studio layout assistant generate prompt design magic',
                run: () => { dismissDashboardIfOpen(); if (window.AIAssistant) window.AIAssistant.showModal('layout'); }
            },
            {
                id: 'ai-image', name: 'AI Image', sub: 'Tools', cat: 'tools', icon: 'fas fa-wand-magic-sparkles',
                ribbonId: 'ribbon-home-ai-img-btn',
                keys: 'ai image generator flux illustration photo artwork',
                run: () => { dismissDashboardIfOpen(); if (window.AIAssistant) window.AIAssistant.showModal('image'); }
            },
            {
                id: 'ai-vector', name: 'AI Vector', sub: 'Tools', cat: 'tools', icon: 'fas fa-bezier-curve',
                ribbonId: 'ribbon-home-ai-vec-btn',
                keys: 'ai vector svg logo icon emblem illustration',
                run: () => { dismissDashboardIfOpen(); if (window.AIAssistant) window.AIAssistant.showModal('vector'); }
            },
            {
                id: 'size-position', name: 'Size & Position', sub: 'Tools', cat: 'tools', icon: 'fas fa-ruler-combined',
                keys: 'size position coordinates width height rotation exact transform',
                run: () => { dismissDashboardIfOpen(); if (typeof window.showSizePositionModal === 'function') window.showSizePositionModal(); }
            },
            {
                id: 'undo', name: 'Undo', sub: 'Tools', cat: 'tools', icon: 'fas fa-undo', sc: 'Ctrl+Z',
                keys: 'undo revert previous step history',
                run: () => { dismissDashboardIfOpen(); if (typeof window.undo === 'function') window.undo(); }
            },
            {
                id: 'redo', name: 'Redo', sub: 'Tools', cat: 'tools', icon: 'fas fa-redo', sc: 'Ctrl+Y',
                keys: 'redo repeat forward history',
                run: () => { dismissDashboardIfOpen(); if (typeof window.redo === 'function') window.redo(); }
            },

            // --- VIEW, PROOFING & SETTINGS ---
            {
                id: 'paper-stock', name: 'Paper Stock', sub: 'View & Settings', cat: 'view', icon: 'fas fa-scroll',
                ribbonId: 'view-paper-stock-btn',
                keys: 'colored paper stock proofing kraft brown pastel cream print assist preview',
                run: () => { dismissDashboardIfOpen(); if (typeof window.openPaperStockModal === 'function') window.openPaperStockModal(); }
            },
            {
                id: 'spreads-mode', name: 'Spreads', sub: 'View & Settings', cat: 'view', icon: 'fas fa-book-open',
                ribbonId: 'spread-mode-btn',
                keys: 'spreads two-page facing pages booklet view',
                run: () => { dismissDashboardIfOpen(); if (typeof window.toggleSpreadMode === 'function') window.toggleSpreadMode(); }
            },
            {
                id: 'multi-page-view', name: 'Multi-Page', sub: 'View & Settings', cat: 'view', icon: 'fas fa-th',
                ribbonId: 'ribbon-view-multi',
                keys: 'multi-page overview all pages grid view',
                run: () => { dismissDashboardIfOpen(); if (typeof window.setViewMode === 'function') window.setViewMode('multipage'); }
            },
            {
                id: 'view-3d', name: '3D View', sub: 'View & Settings', cat: 'view', icon: 'fas fa-cube',
                ribbonId: 'btn-ribbon-3dview',
                keys: '3d view topology layers inspect depth',
                run: () => { dismissDashboardIfOpen(); if (typeof window.toggle3DView === 'function') window.toggle3DView(); }
            },
            {
                id: 'writing-analyzer', name: 'Readability', sub: 'View & Settings', cat: 'view', icon: 'fas fa-feather-alt',
                keys: 'writing analyzer readability tone style conciseness grammar writers suite',
                run: () => { dismissDashboardIfOpen(); if (window.WritersSuite && typeof window.WritersSuite.openAnalyzer === 'function') window.WritersSuite.openAnalyzer('readability'); }
            },
            {
                id: 'focus-mode', name: 'Focus Mode', sub: 'View & Settings', cat: 'view', icon: 'fas fa-eye',
                ribbonId: 'focus-mode-btn',
                keys: 'focus mode distraction free zen writing',
                run: () => { dismissDashboardIfOpen(); if (window.WritersSuite && typeof window.WritersSuite.toggleFocusMode === 'function') window.WritersSuite.toggleFocusMode(); }
            },
            {
                id: 'design-checker', name: 'Design Checker', sub: 'View & Settings', cat: 'view', icon: 'fas fa-check-double',
                keys: 'design checker preflight warnings print dpi overflow audit',
                run: () => { dismissDashboardIfOpen(); if (typeof window.runDesignChecker === 'function') window.runDesignChecker(); }
            },
            {
                id: 'accessibility-checker', name: 'Accessibility', sub: 'View & Settings', cat: 'view', icon: 'fas fa-universal-access',
                keys: 'accessibility checker wcag contrast alt text headings scanner a11y',
                run: () => { dismissDashboardIfOpen(); if (window.AccessibilityScanner && typeof window.AccessibilityScanner.toggleSidebar === 'function') window.AccessibilityScanner.toggleSidebar(); }
            },
            {
                id: 'document-inspector', name: 'Inspect Doc', sub: 'View & Settings', cat: 'view', icon: 'fas fa-user-shield',
                keys: 'document inspector privacy metadata strip author clean',
                run: () => { dismissDashboardIfOpen(); if (typeof window.showDocumentInspectorModal === 'function') window.showDocumentInspectorModal(); }
            },
            {
                id: 'protect-document', name: 'Protect Document', sub: 'View & Settings', cat: 'view', icon: 'fas fa-lock',
                keys: 'protect document password encrypt aes security lock',
                run: () => { dismissDashboardIfOpen(); if (typeof window.showProtectDocumentModal === 'function') window.showProtectDocumentModal(); }
            },
            {
                id: 'language-region', name: 'Language & Region', sub: 'View & Settings', cat: 'view', icon: 'fas fa-globe',
                ribbonId: 'ribbon-language-btn',
                keys: 'language region 30 languages translate rtl arabic locale switch',
                run: () => { if (typeof window.showLanguageModal === 'function') window.showLanguageModal(); }
            },
            {
                id: 'dark-mode', name: 'Toggle Dark Mode', sub: 'View & Settings', cat: 'view', icon: 'fas fa-moon',
                keys: 'dark mode light mode theme appearance night studio',
                run: () => { if (typeof window.toggleDarkMode === 'function') window.toggleDarkMode(); }
            },
            {
                id: 'knowledge-base', name: 'Knowledge Base', sub: 'View & Settings', cat: 'view', icon: 'fas fa-book',
                keys: 'knowledge base help docs guides tutorials manual documentation',
                run: () => { if (typeof window.showKnowledgeBase === 'function') window.showKnowledgeBase(); }
            },
            {
                id: 'options', name: 'Options', sub: 'View & Settings', cat: 'view', icon: 'fas fa-cog',
                keys: 'options settings preferences units cm inches mm dpi proofing default paper',
                run: () => { if (typeof window.showOptionsModal === 'function') window.showOptionsModal(); }
            },
            {
                id: 'selection-pane', name: 'Selection Pane', sub: 'View & Settings', cat: 'view', icon: 'fas fa-layer-group',
                keys: 'selection pane layers z-index hide lock reorder objects',
                run: () => { dismissDashboardIfOpen(); if (typeof window.toggleSelectionPane === 'function') window.toggleSelectionPane(); }
            },
            {
                id: 'dimensions-pane', name: 'Dimensions', sub: 'View & Settings', cat: 'view', icon: 'fas fa-ruler',
                ribbonId: 'ribbon-view-dim-pane',
                keys: 'dimensions sidebar width height position measurements',
                run: () => { dismissDashboardIfOpen(); if (typeof window.toggleDimensionsPane === 'function') window.toggleDimensionsPane(); }
            },
            {
                id: 'zoom-100', name: '100%', sub: 'View & Settings', cat: 'view', icon: 'fas fa-search-plus', sc: 'F9',
                keys: 'zoom 100 actual size reset zoom f9',
                run: () => { dismissDashboardIfOpen(); if (typeof window.setZoom === 'function') window.setZoom(1.0); }
            },
            {
                id: 'zoom-fit-page', name: 'Fit Page', sub: 'View & Settings', cat: 'view', icon: 'fas fa-compress-arrows-alt', sc: 'Ctrl+Shift+L',
                keys: 'whole page fit page zoom view center',
                run: () => { dismissDashboardIfOpen(); if (typeof window.fitToPage === 'function') window.fitToPage(); }
            },
            {
                id: 'toggle-rulers', name: 'Rulers', sub: 'View & Settings', cat: 'view', icon: 'fas fa-ruler-horizontal',
                keys: 'show hide rulers guides measurements',
                run: () => { dismissDashboardIfOpen(); if (typeof window.toggleRulers === 'function') window.toggleRulers(); }
            },
            {
                id: 'toggle-grid', name: 'Grid', sub: 'View & Settings', cat: 'view', icon: 'fas fa-border-all',
                keys: 'show hide grid snap lines',
                run: () => { dismissDashboardIfOpen(); if (typeof window.toggleGrid === 'function') window.toggleGrid(); }
            },
            {
                id: 'toggle-baselines', name: 'Baselines', sub: 'View & Settings', cat: 'view', icon: 'fas fa-align-left',
                keys: 'show hide baselines typography grid guides',
                run: () => { dismissDashboardIfOpen(); if (typeof window.toggleBaselines === 'function') window.toggleBaselines(); }
            }
        ];
    }

    function extractBtnText(node) {
        if (!node) return '';
        let out = '';
        const walk = (n) => {
            if (!n) return;
            if (n.nodeType === 3) {
                out += n.nodeValue || '';
                return;
            }
            if (n.nodeType !== 1) return;
            const tag = n.tagName;
            if (tag === 'BR') {
                out += ' ';
                return;
            }
            if (tag === 'I' || tag === 'SVG' || tag === 'STYLE' || tag === 'SCRIPT' || tag === 'KBD') {
                return;
            }
            for (let c = n.firstChild; c; c = c.nextSibling) {
                walk(c);
            }
            if (tag === 'DIV' || tag === 'P' || tag === 'SPAN') {
                out += ' ';
            }
        };
        walk(node);
        return out.replace(/\s+/g, ' ').trim();
    }

    function extractBtnIconHtml(btn) {
        if (!btn) return null;
        const imgEl = btn.querySelector('img');
        if (imgEl && imgEl.getAttribute('src')) {
            const src = imgEl.getAttribute('src');
            const styleAttr = imgEl.getAttribute('style') || '';
            const hasHueFilter = styleAttr.includes('--ui-theme-hue-shift') || imgEl.classList.contains('op-ai-btn-img');
            const cls = hasHueFilter ? 'op-sp-row-img op-sp-theme-img' : 'op-sp-row-img';
            return { html: `<img class="${cls}" src="${escapeHtml(src)}" alt="">`, hasImg: true };
        }
        const svgEl = btn.querySelector('svg');
        if (svgEl) {
            const clone = svgEl.cloneNode(true);
            clone.setAttribute('width', '20');
            clone.setAttribute('height', '20');
            clone.style.width = '20px';
            clone.style.height = '20px';
            clone.style.display = 'block';
            clone.style.color = 'currentColor';
            clone.removeAttribute('id');
            const rootFill = (clone.getAttribute('fill') || '').trim().toLowerCase();
            if (rootFill && rootFill !== 'none' && rootFill !== 'transparent') clone.setAttribute('fill', 'currentColor');
            const rootStroke = (clone.getAttribute('stroke') || '').trim().toLowerCase();
            if (rootStroke && rootStroke !== 'none' && rootStroke !== 'transparent') clone.setAttribute('stroke', 'currentColor');
            clone.querySelectorAll('[fill]').forEach(el => {
                const v = (el.getAttribute('fill') || '').trim().toLowerCase();
                if (v && v !== 'none' && v !== 'transparent') el.setAttribute('fill', 'currentColor');
            });
            clone.querySelectorAll('[stroke]').forEach(el => {
                const v = (el.getAttribute('stroke') || '').trim().toLowerCase();
                if (v && v !== 'none' && v !== 'transparent') el.setAttribute('stroke', 'currentColor');
            });
            return { html: clone.outerHTML, hasImg: false };
        }
        const iconEl = btn.querySelector('i');
        if (iconEl && iconEl.className && iconEl.className.trim()) {
            return { html: `<i class="${escapeHtml(iconEl.className.trim())}"></i>`, hasImg: false };
        }
        return null;
    }

    function collectLiveRibbonMetadata() {
        const byId = new Map();
        const extraCommands = [];
        const tabLabels = {};

        const tabKeyMap = {
            'ribbon-file': { tabKey: 'file', cat: 'file' },
            'ribbon-home': { tabKey: 'home', cat: 'tools' },
            'ribbon-insert': { tabKey: 'insert', cat: 'tools' },
            'ribbon-design': { tabKey: 'design', cat: 'tools' },
            'ribbon-review': { tabKey: 'review', cat: 'view' },
            'ribbon-view': { tabKey: 'view', cat: 'view' },
            'ribbon-picture': { tabKey: 'picture', cat: 'tools' },
            'ribbon-fun': { tabKey: 'fun', cat: 'fun' }
        };

        document.querySelectorAll('.ribbon-tabs .tab').forEach(tabEl => {
            const oc = tabEl.getAttribute('onclick') || '';
            const m = oc.match(/switchTab\(\s*['"]([^'"]+)['"]\s*\)/);
            if (m) tabLabels[m[1]] = extractBtnText(tabEl);
        });

        const seenNames = new Set();
        Object.keys(tabKeyMap).forEach(ribbonId => {
            const toolbar = document.getElementById(ribbonId);
            if (!toolbar) return;
            const info = tabKeyMap[ribbonId];
            const liveTabLabel = tabLabels[info.tabKey] || info.tabKey;

            toolbar.querySelectorAll('.tool-btn').forEach((btn, idx) => {
                const rawText = extractBtnText(btn);
                const rawTitle = (btn.getAttribute('title') || '').replace(/\s+/g, ' ').trim();
                if (!rawText) return;

                const iconData = extractBtnIconHtml(btn);
                const iconEl = btn.querySelector('i');
                const iconClass = iconEl ? iconEl.className : 'fas fa-bolt';
                const btnId = btn.id || '';
                const onclickStr = btn.getAttribute('onclick') || '';

                const meta = {
                    btn,
                    btnId,
                    onclickStr,
                    liveText: rawText,
                    liveTitle: rawTitle,
                    liveTabLabel,
                    tabKey: info.tabKey,
                    cat: info.cat,
                    icon: iconClass,
                    iconHtml: iconData ? iconData.html : `<i class="${escapeHtml(iconClass)}"></i>`,
                    iconHasImg: !!(iconData && iconData.hasImg)
                };
                if (btnId) byId.set(btnId, meta);
                const lowerText = rawText.toLowerCase();
                if (!seenNames.has(info.tabKey + '|' + lowerText)) {
                    seenNames.add(info.tabKey + '|' + lowerText);
                    extraCommands.push(meta);
                }
            });
        });

        return { byId, extraCommands };
    }

    const CURATED_ONCLICK_HINTS = {
        'wordart-legacy': 'showWordArtModal',
        'wordart-beta': 'showBetaWordArtModal',
        'templates': 'showTemplateModal',
        'dashboard': 'DashboardSystem.show',
        'file-new': 'handleNewDocument',
        'file-open': 'openDocument',
        'file-save': 'saveDocument()',
        'file-save-as': 'saveDocumentAs',
        'export-pdf': 'exportNativePDF',
        'file-print': 'printFullDocument',
        'export-html': 'showExportHTMLModal',
        'export-image': 'showExportImageModal',
        'export-email': 'shareCurrentPageEmail',
        'export-xps': 'exportXPS',
        'pack-and-go': 'packAndGo',
        'find-replace': 'openReplaceDialog',
        'text-box': 'addTextBox',
        'variable-fonts': 'showVariableFontsModal',
        'insert-picture': 'triggerUpload',
        'insert-placeholder': 'addPicturePlaceholder',
        'shapes': 'toggleShapeMenu',
        'table': 'toggleTableMenu',
        'qr-studio': 'showQRCodeModal',
        'perspective-warp': 'showPerspectiveWarpModal',
        'clipart': 'showWebClipartModal',
        'emojis': 'showClipartModal',
        'symbols': 'showSymbolModal',
        'ad-badges': 'showAdModal',
        'coupons': 'showCouponModal',
        'page-parts': 'showPagePartsModal',
        'page-borders': 'toggleBorderMenu',
        'theme-studio': 'ThemeStudio',
        'master-pages': 'addMasterPage',
        'size-position': 'showSizePositionModal',
        'design-checker': 'runDesignChecker',
        'accessibility-checker': 'AccessibilityScanner',
        'document-inspector': 'showDocumentInspectorModal',
        'protect-document': 'showProtectDocumentModal',
        'knowledge-base': 'showKnowledgeBase',
        'options': 'showOptionsModal',
        'selection-pane': 'toggleSelectionPane',
        'toggle-rulers': 'toggleRulers',
        'toggle-grid': 'toggleGrid',
        'toggle-baselines': 'toggleBaselines'
    };

    function buildLiveCommandIndex() {
        const curated = buildCuratedCommands();
        const { byId, extraCommands } = collectLiveRibbonMetadata();
        const matchedBtns = new Set();
        const items = [];

        for (let i = 0; i < curated.length; i++) {
            const c = curated[i];
            const translatedName = tr(c.name);
            let liveLabel = translatedName;
            let liveExtra = '';
            let matchedMeta = null;
            let subText = c.cat === 'sizes'
                ? (c.sub + (c.keys.includes('envelope') ? ' · ' + tr('Envelope') : ''))
                : tr(c.sub);

            if (c.ribbonId && byId.has(c.ribbonId)) {
                matchedMeta = byId.get(c.ribbonId);
            } else {
                const ocHint = CURATED_ONCLICK_HINTS[c.id];
                if (ocHint) {
                    matchedMeta = extraCommands.find(m => m.onclickStr && m.onclickStr.includes(ocHint)) || null;
                }
                if (!matchedMeta) {
                    const normTr = translatedName.toLowerCase();
                    const normEn = c.name.toLowerCase();
                    for (let j = 0; j < extraCommands.length; j++) {
                        const m = extraCommands[j];
                        const lt = m.liveText.toLowerCase();
                        if (lt === normTr || lt === normEn) {
                            matchedMeta = m;
                            break;
                        }
                    }
                }
            }

            if (matchedMeta) {
                matchedBtns.add(matchedMeta.btn);
                if (c.ribbonId && matchedMeta.liveText) liveLabel = matchedMeta.liveText;
                liveExtra = [matchedMeta.liveText, matchedMeta.liveTitle, matchedMeta.liveTabLabel].filter(Boolean).join(' ');
            }

            const iconHtml = (matchedMeta && matchedMeta.iconHtml)
                ? matchedMeta.iconHtml
                : `<i class="${escapeHtml(c.icon)}"></i>`;
            const iconHasImg = !!(matchedMeta && matchedMeta.iconHasImg);

            items.push({
                id: c.id,
                displayTitle: liveLabel,
                englishName: c.name,
                subtitle: subText,
                cat: c.cat,
                icon: c.icon,
                iconHtml,
                iconHasImg,
                shortcut: formatShortcut(c.sc || ''),
                searchPrimary: (liveLabel + ' ' + translatedName + ' ' + c.name).toLowerCase(),
                searchExtra: (c.keys + ' ' + c.sub + ' ' + subText + ' ' + liveExtra).toLowerCase(),
                run: c.run
            });
        }

        // Auto-discover any remaining visible ribbon buttons in the user's live language (deduplicated by title)
        const existingTitles = new Set(items.map(it => it.displayTitle.toLowerCase()));
        for (let i = 0; i < extraCommands.length; i++) {
            const m = extraCommands[i];
            if (matchedBtns.has(m.btn)) continue;
            if (m.btn.style && m.btn.style.display === 'none') continue;
            if (!m.btn.getAttribute('onclick')) continue;
            const normLive = m.liveText.toLowerCase();
            if (existingTitles.has(normLive)) continue;
            existingTitles.add(normLive);
            const autoId = 'ribbon:' + m.tabKey + ':' + i;
            items.push({
                id: autoId,
                displayTitle: m.liveText,
                englishName: m.liveText,
                subtitle: m.liveTabLabel,
                cat: m.cat,
                icon: m.icon,
                iconHtml: m.iconHtml,
                iconHasImg: m.iconHasImg,
                shortcut: '',
                searchPrimary: m.liveText.toLowerCase(),
                searchExtra: (m.liveTitle + ' ' + m.liveTabLabel).toLowerCase(),
                run: () => {
                    dismissDashboardIfOpen();
                    if (typeof window.switchTab === 'function') window.switchTab(m.tabKey);
                    setTimeout(() => m.btn.click(), 30);
                }
            });
        }

        // Live document pages when multi-page
        if (typeof state !== 'undefined' && Array.isArray(state.pages) && state.pages.length > 1) {
            const hasMaster = !!state.hasMasterPage;
            for (let pIdx = 0; pIdx < state.pages.length; pIdx++) {
                const isMaster = hasMaster && pIdx === 0;
                const displayNum = hasMaster ? pIdx : (pIdx + 1);
                const pageTitle = isMaster ? tr('Master Page') : trf('Page {0}', displayNum);
                let engAlias = 'page ' + displayNum + ' p' + displayNum;
                if (isMaster) engAlias = 'master page 0';
                const targetIdx = pIdx;
                const pIcon = isMaster ? 'fas fa-clone' : 'far fa-file';
                items.push({
                    id: 'page:' + pIdx,
                    displayTitle: pageTitle,
                    englishName: engAlias,
                    subtitle: tr('Jump to page'),
                    cat: 'pages',
                    icon: pIcon,
                    iconHtml: `<i class="${pIcon}"></i>`,
                    iconHasImg: false,
                    shortcut: '',
                    searchPrimary: (pageTitle + ' ' + engAlias).toLowerCase(),
                    searchExtra: ('jump go to switch page ' + displayNum).toLowerCase(),
                    run: () => {
                        dismissDashboardIfOpen();
                        if (typeof window.switchPage === 'function') window.switchPage(targetIdx);
                    }
                });
            }
        }

        return items;
    }

    function fuzzySubsequenceScore(query, target) {
        let qi = 0;
        let gaps = 0;
        let consecutive = 0;
        let maxConsec = 0;
        let firstIdx = -1;
        for (let ti = 0; ti < target.length && qi < query.length; ti++) {
            if (target[ti] === query[qi]) {
                if (firstIdx === -1) firstIdx = ti;
                qi++;
                consecutive++;
                if (consecutive > maxConsec) maxConsec = consecutive;
            } else if (firstIdx !== -1) {
                gaps++;
                consecutive = 0;
            }
        }
        if (qi < query.length) return 0;
        return Math.max(40, 220 + maxConsec * 18 - gaps * 4 - firstIdx * 2);
    }

    function scoreItem(item, rawQuery, recentOrder) {
        const q = rawQuery.trim().toLowerCase();
        if (!q) return 1;

        const title = item.displayTitle.toLowerCase();
        const primary = item.searchPrimary;
        const extra = item.searchExtra;
        let score = 0;

        if (title === q || item.englishName.toLowerCase() === q) {
            score = 1400;
        } else if (title.startsWith(q)) {
            score = 1050;
        } else if (primary.startsWith(q)) {
            score = 960;
        } else {
            const words = title.split(/[\s\-_/&().]+/).filter(Boolean);
            if (words.some(w => w.startsWith(q))) {
                score = 800;
            } else if (title.includes(q)) {
                score = 620;
            } else if (primary.includes(q)) {
                score = 540;
            } else {
                const tokens = q.split(/\s+/).filter(Boolean);
                const combined = primary + ' ' + extra;
                if (tokens.length > 1 && tokens.every(t => combined.includes(t))) {
                    score = 480;
                } else if (extra.includes(q)) {
                    score = 360;
                } else {
                    const fz = fuzzySubsequenceScore(q.replace(/\s+/g, ''), title);
                    if (fz > 0) score = fz;
                    else {
                        const fzPrim = fuzzySubsequenceScore(q.replace(/\s+/g, ''), primary);
                        if (fzPrim > 0) score = Math.round(fzPrim * 0.85);
                    }
                }
            }
        }

        if (score > 0 && recentOrder.has(item.id)) {
            score += (MAX_RECENTS - recentOrder.get(item.id)) * 8;
        }
        return score;
    }

    function highlightMatch(text, rawQuery) {
        const q = rawQuery.trim();
        if (!q) return escapeHtml(text);

        const lowerText = text.toLowerCase();
        const lowerQ = q.toLowerCase();

        // 1. Direct substring highlight (cleanest visual match)
        const idx = lowerText.indexOf(lowerQ);
        if (idx !== -1) {
            return (
                escapeHtml(text.slice(0, idx)) +
                '<mark class="op-sp-hl">' +
                escapeHtml(text.slice(idx, idx + q.length)) +
                '</mark>' +
                escapeHtml(text.slice(idx + q.length))
            );
        }

        // 2. Multi-token highlight or fuzzy subsequence character highlight
        const compactQ = lowerQ.replace(/\s+/g, '');
        const matchedIdx = new Set();
        let qi = 0;
        for (let ti = 0; ti < lowerText.length && qi < compactQ.length; ti++) {
            if (lowerText[ti] === compactQ[qi]) {
                matchedIdx.add(ti);
                qi++;
            }
        }
        if (qi < compactQ.length) return escapeHtml(text);

        let out = '';
        let inMark = false;
        for (let i = 0; i < text.length; i++) {
            const hit = matchedIdx.has(i);
            if (hit && !inMark) {
                out += '<mark class="op-sp-hl">';
                inMark = true;
            } else if (!hit && inMark) {
                out += '</mark>';
                inMark = false;
            }
            out += escapeHtml(text[i]);
        }
        if (inMark) out += '</mark>';
        return out;
    }

    function ensureStyles() {
        if (document.getElementById(STYLE_ID)) return;
        const style = document.createElement('style');
        style.id = STYLE_ID;
        style.textContent = `
            /* Ribbon-tabs Spotlight Trigger Pill (right-aligned on Web; clears A4 + X/Y coords on Desktop App) */
            .ribbon-tabs {
                align-items: center;
            }
            #${TRIGGER_ID} {
                margin-inline-start: auto;
                margin-inline-end: 12px;
                display: inline-flex;
                align-items: center;
                gap: 7px;
                height: 24px;
                padding: 0 7px 0 10px;
                border-radius: 999px;
                background: rgba(255, 255, 255, 0.16);
                border: 1px solid rgba(255, 255, 255, 0.28);
                color: #ffffff;
                font-family: inherit;
                font-size: 12px;
                font-weight: 500;
                line-height: 1;
                cursor: pointer;
                flex-shrink: 0;
                user-select: none;
                transition: background 0.15s ease, border-color 0.15s ease, transform 0.12s ease;
                white-space: nowrap;
            }
            #${TRIGGER_ID}:hover {
                background: rgba(255, 255, 255, 0.27);
                border-color: rgba(255, 255, 255, 0.44);
            }
            #${TRIGGER_ID}:active {
                transform: scale(0.97);
            }
            #${TRIGGER_ID} .op-sp-trigger-icon {
                font-size: 11px;
                opacity: 0.92;
            }
            #${TRIGGER_ID} .op-sp-kbd {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                padding: 2px 5px;
                border-radius: 5px;
                background: rgba(0, 0, 0, 0.22);
                border: 1px solid rgba(255, 255, 255, 0.2);
                font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
                font-size: 10px;
                font-weight: 600;
                color: #ffffff;
                letter-spacing: 0.02em;
            }
            body.bright-theme #${TRIGGER_ID} {
                background: rgba(0, 0, 0, 0.08);
                border-color: rgba(0, 0, 0, 0.22);
                color: #111111;
            }
            body.bright-theme #${TRIGGER_ID}:hover {
                background: rgba(0, 0, 0, 0.15);
                border-color: rgba(0, 0, 0, 0.34);
            }
            body.bright-theme #${TRIGGER_ID} .op-sp-kbd {
                background: rgba(0, 0, 0, 0.12);
                border-color: rgba(0, 0, 0, 0.2);
                color: #111111;
            }
            html[dir="rtl"] #${TRIGGER_ID} {
                padding: 0 10px 0 7px;
            }
            /* Web App: keep A4 format indicator neatly beside the right-aligned trigger pill */
            @media (min-width: 991px) {
                body:not(.is-desktop-app) #op-format-indicator {
                    right: 196px;
                }
                html[dir="rtl"] body:not(.is-desktop-app) #op-format-indicator {
                    right: auto !important;
                    left: 204px !important;
                }
            }
            /* Desktop App: keep A4 & X/Y coordinates in their native right corner; sit trigger cleanly to their left */
            body.is-desktop-app #${TRIGGER_ID} {
                margin-inline-end: 194px;
            }
            @media (max-width: 1180px) {
                #${TRIGGER_ID} .op-sp-kbd {
                    display: none;
                }
                body:not(.is-desktop-app) #op-format-indicator {
                    right: 150px;
                }
                html[dir="rtl"] body:not(.is-desktop-app) #op-format-indicator {
                    right: auto !important;
                    left: 156px !important;
                }
            }
            @media (max-width: 980px) {
                #${TRIGGER_ID} {
                    width: 26px;
                    height: 24px;
                    padding: 0;
                    justify-content: center;
                }
                #${TRIGGER_ID} .op-sp-trigger-text,
                #${TRIGGER_ID} .op-sp-kbd {
                    display: none;
                }
            }

            /* Spotlight Backdrop (very light veil so frosted glass sees the real canvas behind it) */
            #${BACKDROP_ID} {
                position: fixed;
                inset: 0;
                z-index: 1000010;
                background: rgba(15, 23, 42, 0.16);
                opacity: 0;
                transition: opacity 150ms ease;
                pointer-events: auto;
            }
            #${BACKDROP_ID}.is-open {
                opacity: 1;
            }
            body.dark-mode #${BACKDROP_ID} {
                background: rgba(0, 0, 0, 0.42);
            }

            /* Floating Centered Branded Teal-Header Frosted-Glass Spotlight Palette */
            #${DIALOG_ID} {
                position: fixed;
                top: 13vh;
                left: 50%;
                width: min(620px, calc(100vw - 32px));
                max-height: min(72vh, 560px);
                transform: translateX(-50%) scale(0.97);
                opacity: 0;
                z-index: 1000011;
                display: flex;
                flex-direction: column;
                border-radius: 16px;
                overflow: hidden;
                background: linear-gradient(180deg, rgba(250, 253, 252, 0.88) 0%, rgba(242, 249, 248, 0.84) 100%);
                backdrop-filter: blur(32px) saturate(185%);
                -webkit-backdrop-filter: blur(32px) saturate(185%);
                border: 1px solid var(--ui-theme-color, #007670);
                box-shadow:
                    0 28px 72px rgba(0, 38, 36, 0.26),
                    0 8px 22px rgba(15, 23, 42, 0.12),
                    inset 0 -1px 0 rgba(255, 255, 255, 0.5);
                color: #111827;
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                transition: transform 150ms cubic-bezier(0.2, 0.9, 0.2, 1), opacity 150ms ease;
                text-align: start;
            }
            #${DIALOG_ID}.is-open {
                transform: translateX(-50%) scale(1);
                opacity: 1;
            }
            #${DIALOG_ID}.is-dragged {
                transform: none !important;
            }
            #${DIALOG_ID}.is-dragging {
                transition: none !important;
                user-select: none;
            }
            @media (prefers-reduced-motion: reduce) {
                #${BACKDROP_ID}, #${DIALOG_ID} {
                    transition: none !important;
                }
            }

            body.dark-mode #${DIALOG_ID} {
                background: linear-gradient(180deg, rgba(24, 30, 35, 0.86) 0%, rgba(17, 22, 26, 0.82) 100%);
                border: 1px solid var(--ui-theme-color, #14b8a6);
                box-shadow:
                    0 30px 76px rgba(0, 0, 0, 0.65),
                    0 8px 24px rgba(0, 0, 0, 0.35),
                    inset 0 -1px 0 rgba(255, 255, 255, 0.08);
                color: #f1f5f9;
            }
            body.dark-mode.dark-ui-theme #${DIALOG_ID} {
                border: 1px solid rgba(224, 224, 224, 0.45);
            }
            body.bright-theme #${DIALOG_ID} {
                border: 1px solid var(--ui-theme-dark, #b45309);
            }

            /* Branded Teal Top Header Band with Inset Glass Search Box (draggable handle) */
            .op-sp-search-bar {
                display: flex;
                align-items: center;
                padding: 14px 15px;
                background: linear-gradient(
                    180deg,
                    color-mix(in srgb, var(--ui-theme-color, #007670) 90%, #003b38) 0%,
                    color-mix(in srgb, var(--ui-theme-dark, #005a55) 92%, #002b28) 100%
                );
                border-bottom: 1px solid color-mix(in srgb, var(--ui-theme-dark, #004a46) 65%, rgba(0, 0, 0, 0.25));
                box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.22);
                flex-shrink: 0;
                cursor: grab;
                user-select: none;
                touch-action: none;
            }
            #${DIALOG_ID}.is-dragging .op-sp-search-bar {
                cursor: grabbing;
            }
            body.dark-mode .op-sp-search-bar {
                background: linear-gradient(
                    180deg,
                    color-mix(in srgb, var(--ui-theme-color, #007670) 82%, #061b1a) 0%,
                    color-mix(in srgb, var(--ui-theme-dark, #005a55) 86%, #041312) 100%
                );
                border-bottom-color: rgba(255, 255, 255, 0.12);
            }
            body.bright-theme .op-sp-search-bar {
                background: linear-gradient(
                    180deg,
                    color-mix(in srgb, var(--ui-theme-color, #facc15) 95%, #ffffff) 0%,
                    var(--ui-theme-color, #facc15) 100%
                );
                border-bottom-color: rgba(0, 0, 0, 0.14);
                box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.45);
            }
            body.dark-mode.dark-ui-theme .op-sp-search-bar {
                background: linear-gradient(180deg, rgba(46, 52, 60, 0.96) 0%, rgba(32, 37, 44, 0.96) 100%);
                border-bottom-color: rgba(255, 255, 255, 0.12);
            }

            .op-sp-search-box {
                display: flex;
                align-items: center;
                gap: 10px;
                width: 100%;
                padding: 7px 10px 7px 12px;
                border-radius: 10px;
                background: rgba(255, 255, 255, 0.14);
                border: 1px solid rgba(255, 255, 255, 0.28);
                box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14);
                transition: background 0.14s ease, border-color 0.14s ease;
            }
            .op-sp-search-box:focus-within {
                background: rgba(255, 255, 255, 0.18);
                border-color: rgba(255, 255, 255, 0.50);
            }
            html[dir="rtl"] .op-sp-search-box {
                padding: 7px 12px 7px 10px;
            }
            body.bright-theme .op-sp-search-box {
                background: rgba(0, 0, 0, 0.08);
                border-color: rgba(0, 0, 0, 0.22);
                box-shadow: none;
            }
            body.bright-theme .op-sp-search-box:focus-within {
                background: rgba(0, 0, 0, 0.11);
                border-color: rgba(0, 0, 0, 0.36);
            }

            .op-sp-search-icon {
                font-size: 16px;
                color: rgba(255, 255, 255, 0.90);
                flex-shrink: 0;
            }
            body.bright-theme .op-sp-search-icon {
                color: #111111;
            }
            .op-sp-input {
                flex: 1;
                min-width: 0;
                border: none !important;
                outline: none !important;
                background: transparent !important;
                color: #ffffff !important;
                caret-color: #ffffff;
                font-size: 15.5px;
                font-weight: 450;
                line-height: 1.35;
                padding: 2px 0;
                box-shadow: none !important;
                cursor: text;
                user-select: text;
            }
            .op-sp-input::placeholder {
                color: rgba(255, 255, 255, 0.74);
                opacity: 1;
            }
            body.bright-theme .op-sp-input {
                color: #111111 !important;
                caret-color: #111111;
            }
            body.bright-theme .op-sp-input::placeholder {
                color: rgba(17, 17, 17, 0.62);
            }
            .op-sp-count-pill {
                display: inline-flex;
                align-items: center;
                padding: 3px 8px;
                border-radius: 7px;
                font-size: 11px;
                font-weight: 600;
                background: rgba(255, 255, 255, 0.13);
                border: 1px solid rgba(255, 255, 255, 0.24);
                color: rgba(255, 255, 255, 0.94);
                flex-shrink: 0;
            }
            body.bright-theme .op-sp-count-pill {
                background: rgba(0, 0, 0, 0.09);
                border-color: rgba(0, 0, 0, 0.20);
                color: #111111;
            }
            .op-sp-clear-btn {
                width: 22px;
                height: 22px;
                border-radius: 50%;
                border: none;
                background: rgba(255, 255, 255, 0.18);
                color: #ffffff;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                cursor: pointer;
                font-size: 13px;
                flex-shrink: 0;
                transition: background 0.12s ease;
            }
            .op-sp-clear-btn:hover {
                background: rgba(255, 255, 255, 0.30);
                color: #ffffff;
            }
            body.bright-theme .op-sp-clear-btn {
                background: rgba(0, 0, 0, 0.12);
                color: #111111;
            }
            body.bright-theme .op-sp-clear-btn:hover {
                background: rgba(0, 0, 0, 0.22);
                color: #000000;
            }
            .op-sp-esc-badge {
                padding: 3px 8px;
                border-radius: 7px;
                font-size: 11px;
                font-weight: 600;
                font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
                background: rgba(255, 255, 255, 0.13);
                border: 1px solid rgba(255, 255, 255, 0.26);
                color: rgba(255, 255, 255, 0.95);
                cursor: pointer;
                flex-shrink: 0;
                user-select: none;
                transition: background 0.12s ease;
            }
            .op-sp-esc-badge:hover {
                background: rgba(255, 255, 255, 0.24);
            }
            body.bright-theme .op-sp-esc-badge {
                background: rgba(0, 0, 0, 0.09);
                border-color: rgba(0, 0, 0, 0.22);
                color: #111111;
            }
            body.bright-theme .op-sp-esc-badge:hover {
                background: rgba(0, 0, 0, 0.16);
            }

            /* Soft Teal-Tinted Category Filter Chips */
            .op-sp-cats {
                display: flex;
                align-items: center;
                gap: 7px;
                padding: 10px 15px;
                overflow-x: auto;
                scrollbar-width: none;
                border-bottom: 1px solid color-mix(in srgb, var(--ui-theme-color, #007670) 14%, rgba(15, 23, 42, 0.06));
                flex-shrink: 0;
            }
            .op-sp-cats::-webkit-scrollbar {
                display: none;
            }
            body.dark-mode .op-sp-cats {
                border-bottom-color: rgba(255, 255, 255, 0.09);
            }
            .op-sp-cat-chip {
                padding: 4px 12px;
                border-radius: 999px;
                border: 1px solid color-mix(in srgb, var(--ui-theme-color, #007670) 24%, rgba(15, 23, 42, 0.08));
                background: color-mix(in srgb, var(--ui-theme-color, #007670) 7%, rgba(255, 255, 255, 0.72));
                color: #1e293b;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
                white-space: nowrap;
                flex-shrink: 0;
                transition: background 0.12s ease, color 0.12s ease, border-color 0.12s ease;
            }
            .op-sp-cat-chip:hover {
                background: color-mix(in srgb, var(--ui-theme-color, #007670) 14%, rgba(255, 255, 255, 0.85));
                border-color: color-mix(in srgb, var(--ui-theme-color, #007670) 40%, transparent);
            }
            .op-sp-cat-chip.is-active {
                background: var(--ui-theme-color, #007670);
                border-color: var(--ui-theme-color, #007670);
                color: #ffffff;
            }
            body.dark-mode .op-sp-cat-chip {
                border-color: color-mix(in srgb, var(--ui-theme-color, #14b8a6) 28%, rgba(255, 255, 255, 0.12));
                background: color-mix(in srgb, var(--ui-theme-color, #14b8a6) 10%, rgba(255, 255, 255, 0.05));
                color: #e2e8f0;
            }
            body.dark-mode .op-sp-cat-chip:hover {
                background: color-mix(in srgb, var(--ui-theme-color, #14b8a6) 18%, rgba(255, 255, 255, 0.09));
            }
            body.dark-mode .op-sp-cat-chip.is-active {
                background: var(--ui-theme-color, #007670);
                border-color: var(--ui-theme-color, #007670);
                color: #ffffff;
            }
            body.bright-theme .op-sp-cat-chip {
                border-color: rgba(0, 0, 0, 0.16);
                background: rgba(255, 255, 255, 0.72);
                color: #111111;
            }
            body.bright-theme .op-sp-cat-chip.is-active {
                background: var(--ui-theme-color, #facc15);
                border-color: rgba(0, 0, 0, 0.28);
                color: #111111 !important;
            }
            body.dark-mode.dark-ui-theme .op-sp-cat-chip {
                border-color: rgba(255, 255, 255, 0.16);
                background: rgba(255, 255, 255, 0.06);
                color: #e2e8f0;
            }
            body.dark-mode.dark-ui-theme .op-sp-cat-chip.is-active {
                background: #e0e0e0;
                border-color: #e0e0e0;
                color: #111827 !important;
            }

            /* Scrollable Results List */
            .op-sp-results {
                flex: 1;
                overflow-y: auto;
                padding: 8px 10px;
                overscroll-behavior: contain;
                scrollbar-width: thin;
                scrollbar-color: color-mix(in srgb, var(--ui-theme-color, #007670) 35%, transparent) transparent;
            }
            .op-sp-section-label {
                padding: 6px 10px 5px;
                font-size: 11px;
                font-weight: 700;
                letter-spacing: 0.05em;
                text-transform: uppercase;
                color: #64748b;
                user-select: none;
            }
            body.dark-mode .op-sp-section-label {
                color: #94a3b8;
            }
            .op-sp-row {
                position: relative;
                display: flex;
                align-items: center;
                gap: 13px;
                padding-block: 8px;
                padding-inline: 16px 12px;
                border-radius: 11px;
                cursor: pointer;
                transition: background 0.1s ease;
                user-select: none;
            }
            .op-sp-row:hover {
                background: color-mix(in srgb, var(--ui-theme-color, #007670) 6%, rgba(255, 255, 255, 0.45));
            }
            body.dark-mode .op-sp-row:hover {
                background: rgba(255, 255, 255, 0.06);
            }
            .op-sp-row.is-active {
                background: color-mix(in srgb, var(--ui-theme-color, #007670) 13%, rgba(255, 255, 255, 0.55));
            }
            .op-sp-row.is-active::before {
                content: '';
                position: absolute;
                inset-inline-start: 4px;
                top: 50%;
                transform: translateY(-50%);
                width: 4px;
                height: 26px;
                border-radius: 999px;
                background: var(--ui-theme-color, #007670);
            }
            body.dark-mode .op-sp-row.is-active {
                background: color-mix(in srgb, var(--ui-theme-color, #007670) 24%, rgba(255, 255, 255, 0.07));
            }
            body.dark-mode .op-sp-row.is-active::before {
                background: color-mix(in srgb, var(--ui-theme-color, #007670) 72%, #ffffff);
            }
            body.bright-theme .op-sp-row.is-active {
                background: color-mix(in srgb, var(--ui-theme-color, #facc15) 36%, rgba(255, 255, 255, 0.45));
            }
            body.bright-theme .op-sp-row.is-active::before {
                background: #111111;
            }
            body.dark-mode.dark-ui-theme .op-sp-row.is-active {
                background: rgba(224, 224, 224, 0.14);
            }
            body.dark-mode.dark-ui-theme .op-sp-row.is-active::before {
                background: #e0e0e0;
            }

            /* Borderless Floating Uniform Theme Icons (zero square box, zero hover flicker) */
            .op-sp-row-icon {
                width: 30px;
                height: 30px;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                font-size: 19px;
                flex-shrink: 0;
                background: transparent;
                border: none;
                color: var(--ui-theme-color, #007670);
            }
            .op-sp-row-icon i,
            .op-sp-row-icon svg {
                color: inherit !important;
            }
            body.dark-mode .op-sp-row-icon {
                color: color-mix(in srgb, var(--ui-theme-color, #007670) 72%, #ffffff);
            }
            body.bright-theme .op-sp-row-icon {
                color: var(--ui-theme-dark, #111111);
            }
            body.dark-mode.dark-ui-theme .op-sp-row-icon {
                color: #e0e0e0;
            }
            .op-sp-row-img {
                width: 22px;
                height: 22px;
                object-fit: contain;
                display: block;
                pointer-events: none;
            }
            .op-sp-row-img.op-sp-theme-img {
                filter: hue-rotate(var(--ui-theme-hue-shift, 0deg)) grayscale(var(--ui-theme-grayscale, 0%));
            }
            body.dark-mode .op-sp-row-img.op-sp-theme-img {
                filter: hue-rotate(var(--ui-theme-hue-shift, 0deg)) grayscale(var(--ui-theme-grayscale, 0%)) brightness(1.25);
            }
            body.dark-mode.dark-ui-theme .op-sp-row-img {
                filter: grayscale(100%) brightness(1.8);
            }

            .op-sp-row-body {
                flex: 1;
                min-width: 0;
                display: flex;
                flex-direction: column;
                gap: 1px;
            }
            .op-sp-row-title {
                font-size: 13.5px;
                font-weight: 600;
                color: #0f172a;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }
            body.dark-mode .op-sp-row-title {
                color: #f8fafc;
            }
            .op-sp-row-sub {
                font-size: 11.5px;
                color: #64748b;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }
            body.dark-mode .op-sp-row-sub {
                color: #94a3b8;
            }
            body.bright-theme .op-sp-row.is-active .op-sp-row-title,
            body.bright-theme .op-sp-row.is-active .op-sp-row-sub {
                color: #111111;
            }

            .op-sp-hl {
                background: color-mix(in srgb, var(--ui-theme-color, #007670) 22%, transparent);
                color: inherit;
                border-radius: 3px;
                padding: 0 1px;
                font-weight: 700;
            }
            body.bright-theme .op-sp-hl {
                background: color-mix(in srgb, var(--ui-theme-color, #facc15) 65%, transparent);
                color: #111111;
            }
            body.dark-mode .op-sp-hl {
                background: color-mix(in srgb, var(--ui-theme-color, #14b8a6) 42%, transparent);
                color: #ffffff;
            }
            body.dark-mode.dark-ui-theme .op-sp-hl {
                background: rgba(224, 224, 224, 0.32);
                color: #ffffff;
            }

            .op-sp-row-kbd {
                padding: 2px 8px;
                border-radius: 6px;
                font-size: 11px;
                font-weight: 600;
                font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
                background: color-mix(in srgb, var(--ui-theme-color, #007670) 7%, rgba(255, 255, 255, 0.72));
                border: 1px solid color-mix(in srgb, var(--ui-theme-color, #007670) 24%, rgba(15, 23, 42, 0.08));
                color: #334155;
                flex-shrink: 0;
            }
            body.dark-mode .op-sp-row-kbd {
                background: rgba(255, 255, 255, 0.08);
                border-color: rgba(255, 255, 255, 0.15);
                color: #cbd5e1;
            }
            body.bright-theme .op-sp-row.is-active .op-sp-row-kbd {
                background: rgba(0, 0, 0, 0.1);
                border-color: rgba(0, 0, 0, 0.22);
                color: #111111;
            }

            .op-sp-empty {
                padding: 36px 20px;
                text-align: center;
                color: #64748b;
            }
            .op-sp-empty i {
                font-size: 26px;
                margin-bottom: 10px;
                opacity: 0.45;
                display: block;
            }
            .op-sp-empty-title {
                font-size: 14px;
                font-weight: 600;
                color: #334155;
                margin-bottom: 4px;
            }
            body.dark-mode .op-sp-empty-title {
                color: #e2e8f0;
            }
            .op-sp-empty-sub {
                font-size: 12px;
                color: #64748b;
            }
            body.dark-mode .op-sp-empty-sub {
                color: #94a3b8;
            }

            /* Minimal Footer Hint Bar */
            .op-sp-footer {
                display: flex;
                align-items: center;
                justify-content: space-between;
                flex-wrap: wrap;
                gap: 8px;
                padding: 8px 16px;
                border-top: 1px solid rgba(15, 23, 42, 0.08);
                background: rgba(15, 23, 42, 0.025);
                font-size: 11.5px;
                color: #64748b;
                flex-shrink: 0;
                user-select: none;
            }
            body.dark-mode .op-sp-footer {
                border-top-color: rgba(255, 255, 255, 0.08);
                background: rgba(255, 255, 255, 0.03);
                color: #94a3b8;
            }
            .op-sp-hints {
                display: flex;
                align-items: center;
                flex-wrap: wrap;
                gap: 10px;
            }
            .op-sp-hint kbd {
                display: inline-block;
                padding: 1px 5px;
                border-radius: 4px;
                background: rgba(15, 23, 42, 0.07);
                border: 1px solid rgba(15, 23, 42, 0.13);
                font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
                font-size: 10.5px;
                font-weight: 600;
                color: inherit;
                margin-inline-end: 3px;
            }
            body.dark-mode .op-sp-hint kbd {
                background: rgba(255, 255, 255, 0.09);
                border-color: rgba(255, 255, 255, 0.16);
            }
        `;
        document.head.appendChild(style);
    }

    function syncTriggerLabel() {
        const btn = document.getElementById(TRIGGER_ID);
        if (!btn) return;
        const textEl = btn.querySelector('.op-sp-trigger-text');
        if (textEl) textEl.textContent = tr('Search tools...');
        const kbdEl = btn.querySelector('.op-sp-kbd');
        if (kbdEl) kbdEl.textContent = IS_MAC ? '⌘K' : 'Ctrl+K';
        btn.setAttribute('title', tr('Quick Tool & Command Search') + ' (' + (IS_MAC ? '⌘K' : 'Ctrl+K') + ')');
        btn.setAttribute('aria-label', tr('Quick Tool & Command Search'));
    }

    function renderCategories() {
        const catsEl = document.getElementById('op-sp-cats');
        if (!catsEl) return;
        const defs = getCategoryDefs();
        if (!defs.some(c => c.id === _activeCategory)) {
            _activeCategory = 'all';
        }
        catsEl.innerHTML = defs.map(c => (
            `<button type="button" class="op-sp-cat-chip${c.id === _activeCategory ? ' is-active' : ''}" data-cat="${c.id}">${escapeHtml(c.text)}</button>`
        )).join('');
        catsEl.querySelectorAll('.op-sp-cat-chip').forEach(chip => {
            chip.addEventListener('click', () => {
                _activeCategory = chip.getAttribute('data-cat') || 'all';
                _activeIndex = 0;
                renderCategories();
                renderResults();
                const input = document.getElementById('op-sp-input');
                if (input) input.focus();
            });
        });
    }

    function renderResults() {
        const input = document.getElementById('op-sp-input');
        const listEl = document.getElementById('op-sp-results');
        const countEl = document.getElementById('op-sp-count');
        const clearBtn = document.getElementById('op-sp-clear');
        if (!listEl) return;

        const query = input ? input.value : '';
        const trimmed = query.trim();
        if (clearBtn) clearBtn.style.display = trimmed ? 'inline-flex' : 'none';

        const recentIds = loadRecents();
        const recentOrder = new Map();
        recentIds.forEach((id, idx) => recentOrder.set(id, idx));

        const pool = _activeCategory === 'all'
            ? _indexedCommands
            : _indexedCommands.filter(item => item.cat === _activeCategory);

        const sections = [];
        const flat = [];

        if (!trimmed) {
            if (_activeCategory === 'all') {
                const byId = new Map(_indexedCommands.map(it => [it.id, it]));
                const recentItems = recentIds.map(id => byId.get(id)).filter(Boolean);
                if (recentItems.length > 0) {
                    sections.push({ heading: tr('Recent'), items: recentItems });
                }
                const recentSet = new Set(recentItems.map(it => it.id));
                const suggestedItems = SUGGESTED_IDS
                    .map(id => byId.get(id))
                    .filter(it => it && !recentSet.has(it.id));
                if (suggestedItems.length > 0) {
                    sections.push({ heading: tr('Suggested'), items: suggestedItems });
                }
            } else {
                const defs = getCategoryDefs();
                const curDef = defs.find(d => d.id === _activeCategory);
                sections.push({ heading: curDef ? curDef.text : '', items: pool.slice(0, 40) });
            }
        } else {
            const scored = [];
            for (let i = 0; i < pool.length; i++) {
                const s = scoreItem(pool[i], trimmed, recentOrder);
                if (s > 0) scored.push({ item: pool[i], score: s });
            }
            scored.sort((a, b) => b.score - a.score || a.item.displayTitle.localeCompare(b.item.displayTitle));
            const top = scored.slice(0, 32).map(x => x.item);
            if (top.length > 0) {
                sections.push({ heading: '', items: top });
            }
        }

        sections.forEach(sec => sec.items.forEach(it => flat.push(it)));
        _renderedItems = flat;
        if (_activeIndex >= flat.length) _activeIndex = Math.max(0, flat.length - 1);
        if (_activeIndex < 0 && flat.length > 0) _activeIndex = 0;

        if (countEl) {
            countEl.textContent = String(flat.length);
            countEl.style.display = flat.length > 0 ? 'inline-flex' : 'none';
        }

        if (flat.length === 0) {
            listEl.innerHTML = `
                <div class="op-sp-empty">
                    <i class="fas fa-search"></i>
                    <div class="op-sp-empty-title">${escapeHtml(tr('No matching tools found'))}</div>
                    <div class="op-sp-empty-sub">${escapeHtml(tr('Try searching for a studio, page size, export, or tool name.'))}</div>
                </div>
            `;
            return;
        }

        let html = '';
        let flatIdx = 0;
        for (let s = 0; s < sections.length; s++) {
            const sec = sections[s];
            if (sec.heading) {
                html += `<div class="op-sp-section-label">${escapeHtml(sec.heading)}</div>`;
            }
            for (let i = 0; i < sec.items.length; i++) {
                const item = sec.items[i];
                const isAct = flatIdx === _activeIndex;
                const iconHtml = item.iconHtml || `<i class="${escapeHtml(item.icon)}"></i>`;
                const imgCls = item.iconHasImg ? ' has-img' : '';
                html += `
                    <div class="op-sp-row${isAct ? ' is-active' : ''}" role="option" aria-selected="${isAct ? 'true' : 'false'}" data-idx="${flatIdx}" data-cmd-id="${escapeHtml(item.id)}">
                        <div class="op-sp-row-icon${imgCls}">${iconHtml}</div>
                        <div class="op-sp-row-body">
                            <div class="op-sp-row-title">${highlightMatch(item.displayTitle, trimmed)}</div>
                            <div class="op-sp-row-sub">${escapeHtml(item.subtitle)}</div>
                        </div>
                        ${item.shortcut ? `<span class="op-sp-row-kbd">${escapeHtml(item.shortcut)}</span>` : ''}
                    </div>
                `;
                flatIdx++;
            }
        }

        listEl.innerHTML = html;
        listEl.querySelectorAll('.op-sp-row').forEach(row => {
            row.addEventListener('mouseenter', () => {
                const idx = parseInt(row.getAttribute('data-idx'), 10);
                if (!Number.isNaN(idx) && idx !== _activeIndex) {
                    setActiveIndex(idx, false);
                }
            });
            row.addEventListener('click', () => {
                const idx = parseInt(row.getAttribute('data-idx'), 10);
                if (!Number.isNaN(idx)) executeIndex(idx);
            });
        });
    }

    function setActiveIndex(nextIdx, scrollIntoViewFlag) {
        if (_renderedItems.length === 0) return;
        const wrapped = ((nextIdx % _renderedItems.length) + _renderedItems.length) % _renderedItems.length;
        _activeIndex = wrapped;
        const listEl = document.getElementById('op-sp-results');
        if (!listEl) return;
        const rows = listEl.querySelectorAll('.op-sp-row');
        rows.forEach(r => {
            const idx = parseInt(r.getAttribute('data-idx'), 10);
            const active = idx === _activeIndex;
            r.classList.toggle('is-active', active);
            r.setAttribute('aria-selected', active ? 'true' : 'false');
            if (active && scrollIntoViewFlag) {
                r.scrollIntoView({ block: 'nearest' });
            }
        });
    }

    function executeIndex(idx) {
        const item = _renderedItems[idx];
        if (!item) return;
        recordRecent(item.id);
        close(false);
        try {
            if (typeof item.run === 'function') item.run();
        } catch (err) {
            console.warn('[OPSpotlightSearch] Command execution error:', item.id, err);
        }
    }

    function cycleCategory(delta) {
        const defs = getCategoryDefs();
        const curIdx = defs.findIndex(d => d.id === _activeCategory);
        const nextIdx = (((curIdx === -1 ? 0 : curIdx) + delta) % defs.length + defs.length) % defs.length;
        _activeCategory = defs[nextIdx].id;
        _activeIndex = 0;
        renderCategories();
        renderResults();
    }

    function handleDialogKeydown(e) {
        if (!_isOpen) return;
        if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            close(true);
            return;
        }
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            e.stopPropagation();
            setActiveIndex(_activeIndex + 1, true);
            return;
        }
        if (e.key === 'ArrowUp') {
            e.preventDefault();
            e.stopPropagation();
            setActiveIndex(_activeIndex - 1, true);
            return;
        }
        if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            executeIndex(_activeIndex);
            return;
        }
        if (e.key === 'Tab') {
            e.preventDefault();
            e.stopPropagation();
            cycleCategory(e.shiftKey ? -1 : 1);
        }
    }

    function open(initialQuery) {
        ensureStyles();
        if (_isOpen) {
            const existingInput = document.getElementById('op-sp-input');
            if (existingInput) {
                if (typeof initialQuery === 'string') {
                    existingInput.value = initialQuery;
                    renderResults();
                }
                existingInput.focus();
                existingInput.select();
            }
            return;
        }

        _previousFocusEl = document.activeElement;
        _isOpen = true;
        _activeCategory = 'all';
        _activeIndex = 0;
        _indexedCommands = buildLiveCommandIndex();

        const backdrop = document.createElement('div');
        backdrop.id = BACKDROP_ID;
        backdrop.setAttribute('data-html2canvas-ignore', 'true');
        backdrop.setAttribute('data-no-i18n', 'true');
        backdrop.addEventListener('mousedown', (e) => {
            if (e.target === backdrop) close(true);
        });

        const dialog = document.createElement('div');
        dialog.id = DIALOG_ID;
        dialog.setAttribute('role', 'dialog');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-label', tr('Quick Tool & Command Search'));
        dialog.setAttribute('data-html2canvas-ignore', 'true');
        dialog.setAttribute('data-no-i18n', 'true');

        dialog.innerHTML = `
            <div class="op-sp-search-bar">
                <div class="op-sp-search-box">
                    <i class="fas fa-search op-sp-search-icon" aria-hidden="true"></i>
                    <input type="text" id="op-sp-input" class="op-sp-input" autocomplete="off" spellcheck="false" placeholder="${escapeHtml(tr('Search tools, studios, page sizes, or pages...'))}" aria-label="${escapeHtml(tr('Quick Tool & Command Search'))}">
                    <span id="op-sp-count" class="op-sp-count-pill"></span>
                    <button type="button" id="op-sp-clear" class="op-sp-clear-btn" style="display:none;" title="${escapeHtml(tr('Clear search'))}" aria-label="${escapeHtml(tr('Clear search'))}">&times;</button>
                    <span id="op-sp-esc" class="op-sp-esc-badge" title="${escapeHtml(tr('Close'))}">Esc</span>
                </div>
            </div>
            <div id="op-sp-cats" class="op-sp-cats" role="tablist"></div>
            <div id="op-sp-results" class="op-sp-results" role="listbox"></div>
            <div class="op-sp-footer">
                <div class="op-sp-hints">
                    <span class="op-sp-hint"><kbd>&uarr;&darr;</kbd>${escapeHtml(tr('Navigate'))}</span>
                    <span class="op-sp-hint"><kbd>Enter</kbd>${escapeHtml(tr('Open'))}</span>
                    <span class="op-sp-hint"><kbd>Tab</kbd>${escapeHtml(tr('Category'))}</span>
                    <span class="op-sp-hint"><kbd>Esc</kbd>${escapeHtml(tr('Close'))}</span>
                </div>
            </div>
        `;

        document.body.appendChild(backdrop);
        document.body.appendChild(dialog);

        const input = document.getElementById('op-sp-input');
        const clearBtn = document.getElementById('op-sp-clear');
        const escBadge = document.getElementById('op-sp-esc');
        const searchBar = dialog.querySelector('.op-sp-search-bar');

        if (searchBar) {
            let dragActive = false;
            let startClientX = 0;
            let startClientY = 0;
            let startLeft = 0;
            let startTop = 0;
            let activePointerId = null;

            const isInteractiveTarget = (target) => {
                if (!target || typeof target.closest !== 'function') return false;
                return Boolean(target.closest('input, button, #op-sp-esc'));
            };

            const onPointerMove = (e) => {
                if (!dragActive) return;
                if (activePointerId !== null && e.pointerId !== activePointerId) return;
                const dx = e.clientX - startClientX;
                const dy = e.clientY - startClientY;
                const rect = dialog.getBoundingClientRect();
                const vw = window.innerWidth || 1280;
                const vh = window.innerHeight || 720;
                const minLeft = Math.min(8, -(rect.width - 100));
                const maxLeft = Math.max(8, vw - 100);
                const minTop = 8;
                const maxTop = Math.max(8, vh - 68);
                const nextLeft = Math.max(minLeft, Math.min(maxLeft, startLeft + dx));
                const nextTop = Math.max(minTop, Math.min(maxTop, startTop + dy));
                dialog.style.left = nextLeft + 'px';
                dialog.style.top = nextTop + 'px';
            };

            const stopDrag = () => {
                if (!dragActive) return;
                dragActive = false;
                activePointerId = null;
                dialog.classList.remove('is-dragging');
                window.removeEventListener('pointermove', onPointerMove);
                window.removeEventListener('pointerup', stopDrag);
                window.removeEventListener('pointercancel', stopDrag);
            };

            searchBar.addEventListener('pointerdown', (e) => {
                if (e.button !== 0 || isInteractiveTarget(e.target)) return;
                const rect = dialog.getBoundingClientRect();
                dragActive = true;
                activePointerId = e.pointerId;
                startClientX = e.clientX;
                startClientY = e.clientY;
                startLeft = rect.left;
                startTop = rect.top;
                dialog.classList.add('is-dragged', 'is-dragging');
                dialog.style.left = startLeft + 'px';
                dialog.style.top = startTop + 'px';
                window.addEventListener('pointermove', onPointerMove);
                window.addEventListener('pointerup', stopDrag);
                window.addEventListener('pointercancel', stopDrag);
                e.preventDefault();
            });

            searchBar.addEventListener('dblclick', (e) => {
                if (isInteractiveTarget(e.target)) return;
                stopDrag();
                dialog.classList.remove('is-dragged');
                dialog.style.left = '';
                dialog.style.top = '';
            });

            dialog._opStopDrag = stopDrag;
        }

        if (typeof initialQuery === 'string' && initialQuery) {
            input.value = initialQuery;
        }

        input.addEventListener('input', () => {
            _activeIndex = 0;
            renderResults();
        });
        dialog.addEventListener('keydown', handleDialogKeydown);

        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                input.value = '';
                _activeIndex = 0;
                renderResults();
                input.focus();
            });
        }
        if (escBadge) {
            escBadge.addEventListener('click', () => close(true));
        }

        renderCategories();
        renderResults();

        requestAnimationFrame(() => {
            backdrop.classList.add('is-open');
            dialog.classList.add('is-open');
            input.focus();
            input.select();
        });
    }

    function close(restoreFocus) {
        if (!_isOpen) return;
        _isOpen = false;
        const backdrop = document.getElementById(BACKDROP_ID);
        const dialog = document.getElementById(DIALOG_ID);
        if (dialog && typeof dialog._opStopDrag === 'function') {
            dialog._opStopDrag();
        }
        if (backdrop) backdrop.remove();
        if (dialog) dialog.remove();

        if (restoreFocus && _previousFocusEl && typeof _previousFocusEl.focus === 'function' && document.contains(_previousFocusEl)) {
            try { _previousFocusEl.focus(); } catch (_) {}
        }
        _previousFocusEl = null;
    }

    function toggle() {
        if (_isOpen) close(true);
        else open();
    }

    function init() {
        ensureStyles();
        syncTriggerLabel();

        if (!_keydownBound) {
            _keydownBound = true;
            window.addEventListener('keydown', (e) => {
                if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && String(e.key || '').toLowerCase() === 'k') {
                    e.preventDefault();
                    e.stopPropagation();
                    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
                    toggle();
                } else if (_isOpen && e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
                    close(true);
                }
            }, true);
        }

        if (!_langBound) {
            _langBound = true;
            window.addEventListener('op:language-changed', () => {
                syncTriggerLabel();
                if (_isOpen) {
                    _indexedCommands = buildLiveCommandIndex();
                    renderCategories();
                    renderResults();
                }
            });
        }
    }

    init();
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            ensureStyles();
            syncTriggerLabel();
        });
    }

    window.OPSpotlightSearch = {
        open,
        close,
        toggle,
        isOpen: () => _isOpen,
        getCommands: () => buildLiveCommandIndex(),
        syncTriggerLabel
    };
})(window);
