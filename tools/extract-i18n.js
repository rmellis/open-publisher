#!/usr/bin/env node
/* OpenPublisher Zero-Dependency i18n String Extractor & Diff Utility (GitHub Issue #19)
 *
 * Usage:
 *   node tools/extract-i18n.js
 *     Scans index.html, 404.html, and all UI/modal/extension JS files to generate locales/en.json.
 *
 *   node tools/extract-i18n.js --diff locales/ar.json [--json]
 *     Lists English keys present in locales/en.json that are missing from the target locale file.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const EN_LOCALE_PATH = path.join(ROOT_DIR, 'locales', 'en.json');

const SKIP_FILES = new Set([
    'script_backup.js',
    'clipart-data.js',
    'count_templates.js',
    'sw.js',
    'tools/extract-i18n.js',
    'tools/proofing/dictionary.js',
    'elements/clipart/emoji-data.js',
    'elements/templates/multipage-templates.js',
    'elements/advertisement/advertisement.js',
    'extensions/geo-defense.js',
    'i18n/i18n.js'
]);

const SKIP_DIRS = new Set([
    '.git',
    'node_modules',
    'locales',
    'assets',
    'lib'
]);

const BASE_UI_KEYS = {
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

const BASE_PATTERNS = {
    'Page {0} of {1}': 'Page {0} of {1}',
    '{0} of {1}': '{0} of {1}',
    'Replaced {0} occurrence': 'Replaced {0} occurrence',
    'Replaced {0} occurrences': 'Replaced {0} occurrences',
    'Page {0}': 'Page {0}',
    'Pages {0}-{1} of {2}': 'Pages {0}-{1} of {2}',
    'Pages {0} - {1}': 'Pages {0} - {1}',
    'Spread ({0}-{1}) of {2}': 'Spread ({0}-{1}) of {2}',
    '{0} Pages': '{0} Pages',
    '{0} Layers': '{0} Layers',
    '{0} DPI': '{0} DPI',
    '{0} Elements Selected': '{0} Elements Selected',
    '{0} items selected': '{0} items selected',
    '{0} words': '{0} words',
    '{0} Words': '{0} Words',
    '{0} characters': '{0} characters',
    '{0} chars (ready)': '{0} chars (ready)',
    '{0} chars': '{0} chars',
    'Wait {0}s': 'Wait {0}s',
    'Multi-Select: On ({0})': 'Multi-Select: On ({0})',
    'Free Online Desktop Publishing Tool • {0}': 'Free Online Desktop Publishing Tool • {0}',
    'Copy static link to {0}': 'Copy static link to {0}',
    'Document Resolution: {0} DPI (Click to Resize / Change DPI)': 'Document Resolution: {0} DPI (Click to Resize / Change DPI)',
    'Bold / Font Weight: {0} ({1})': 'Bold / Font Weight: {0} ({1})',
    'Fallback: {0}': 'Fallback: {0}',
    '{0} is not installed locally': '{0} is not installed locally',
    'Assembling Page {0} of {1}...': 'Assembling Page {0} of {1}...',
    'Rendering Page {0} of {1}...': 'Rendering Page {0} of {1}...',
    'Exporting page {0} of {1}...': 'Exporting page {0} of {1}...',
    'Preparing Vector PDF Page {0} of {1}...': 'Preparing Vector PDF Page {0} of {1}...',
    'Applying colored paper print assist on page {0}...': 'Applying colored paper print assist on page {0}...',
    'Colored Paper Print Assist is active ({0} - {1}).': 'Colored Paper Print Assist is active ({0} - {1}).',
    'Multi-Page TIFF ({0} pages)': 'Multi-Page TIFF ({0} pages)',
    'Add all {0} pages after current page': 'Add all {0} pages after current page',
    'Add all {0} pages to publication': 'Add all {0} pages to publication',
    'Open all {0} pages as pages': 'Open all {0} pages as pages',
    'Add all {0} pages to current publication': 'Add all {0} pages to current publication',
    'Decoding TIFF page {0} of {1}...': 'Decoding TIFF page {0} of {1}...',
    'Imported {0} TIFF pages': 'Imported {0} TIFF pages',
    '• {0} × {1} mm (portrait) • Units: {2} • Scheme:': '• {0} × {1} mm (portrait) • Units: {2} • Scheme:',
    '• {0} × {1} mm (landscape) • Units: {2} • Scheme:': '• {0} × {1} mm (landscape) • Units: {2} • Scheme:',
    'Please wait {0} second before generating again (20s cooldown).': 'Please wait {0} second before generating again (20s cooldown).',
    'Please wait {0} seconds before generating again (20s cooldown).': 'Please wait {0} seconds before generating again (20s cooldown).',
    'Worker node {0}/{1} busy (503) - rolling over to next node...': 'Worker node {0}/{1} busy (503) - rolling over to next node...',
    'Worker node {0}/{1} busy (503) - rolling over...': 'Worker node {0}/{1} busy (503) - rolling over...',
    'Connecting to AI worker ({0}/{1})...': 'Connecting to AI worker ({0}/{1})...',
    'Applied {0} element(s), {1} page change(s), {2} command(s).': 'Applied {0} element(s), {1} page change(s), {2} command(s).',
    'Prompt is too short. Please enter at least {0} characters describing what to create or change.': 'Prompt is too short. Please enter at least {0} characters describing what to create or change.',
    'No symbols found matching "{0}"': 'No symbols found matching "{0}"',
    'Text contrast ratio is {0}:1 (minimum {1}:1).': 'Text contrast ratio is {0}:1 (minimum {1}:1).',
    'Large text contrast ratio is {0}:1 (minimum {1}:1).': 'Large text contrast ratio is {0}:1 (minimum {1}:1).',
    'Heading jumps from H{0} to H{1}.': 'Heading jumps from H{0} to H{1}.',
    '{0} Issues Found': '{0} Issues Found',
    'Reset Ignored ({0})': 'Reset Ignored ({0})',
    'Effective print resolution is {0} DPI (recommended 150+ DPI).': 'Effective print resolution is {0} DPI (recommended 150+ DPI).',
    'Scanned {0} page with no preflight warnings.': 'Scanned {0} page with no preflight warnings.',
    'Scanned {0} pages with no preflight warnings.': 'Scanned {0} pages with no preflight warnings.',
    '{0} Error': '{0} Error',
    '{0} Errors': '{0} Errors',
    '{0} Warning': '{0} Warning',
    '{0} Warnings': '{0} Warnings',
    '{0} Info': '{0} Info',
    '{0} item found': '{0} item found',
    '{0} items found': '{0} items found',
    'All Pages ({0})': 'All Pages ({0})',
    'Long Sentences Detected ({0})': 'Long Sentences Detected ({0})',
    'Conciseness Suggestions ({0})': 'Conciseness Suggestions ({0})',
    'Passive Voice Detected ({0})': 'Passive Voice Detected ({0})',
    'Complexity & Jargon ({0})': 'Complexity & Jargon ({0})',
    'No synonyms found for "{0}".': 'No synonyms found for "{0}".',
    '"{0}" copied to clipboard! (Highlight a word in your text to auto-replace it)': '"{0}" copied to clipboard! (Highlight a word in your text to auto-replace it)',
    'Locate on Page {0}': 'Locate on Page {0}',
    '{0} min {1} sec': '{0} min {1} sec',
    '{0} sec': '{0} sec',
    'Changed text color from {0} to {1} (Contrast: {2}:1)': 'Changed text color from {0} to {1} (Contrast: {2}:1)',
    'Added Page Title (H1) to Page {0}': 'Added Page Title (H1) to Page {0}',
    'Set Alt Text: "{0}"': 'Set Alt Text: "{0}"',
    'All Issues Fixed ({0})': 'All Issues Fixed ({0})',
    '{0} Issue Remaining': '{0} Issue Remaining',
    '{0} Issues Remaining': '{0} Issues Remaining',
    '{0} Fixed': '{0} Fixed',
    'Results for {0}:': 'Results for {0}:',
    'Select Style Preset ({0} Professional Styles)': 'Select Style Preset ({0} Professional Styles)',
    'Tip: {0}px': 'Tip: {0}px',
    'Image Fit: {0} (click to cycle Fill / Fit / Stretch)': 'Image Fit: {0} (click to cycle Fill / Fit / Stretch)',
    '{0} ({1}) - Click to change color': '{0} ({1}) - Click to change color',
    '{0} pages -> {1} landscape sheet': '{0} pages -> {1} landscape sheet',
    '{0} pages -> {1} landscape sheets': '{0} pages -> {1} landscape sheets',
    '{0} blank back page padded automatically on print only; your document is not modified.': '{0} blank back page padded automatically on print only; your document is not modified.',
    '{0} blank back pages padded automatically on print only; your document is not modified.': '{0} blank back pages padded automatically on print only; your document is not modified.',
    'Blank (Page {0})': 'Blank (Page {0})',
    'Sheet {0} - Front': 'Sheet {0} - Front',
    'Sheet {0} - Back': 'Sheet {0} - Back',
    'Auto-detected: {0}': 'Auto-detected: {0}',
    'Pad to {0} Pages (+{1})': 'Pad to {0} Pages (+{1})',
    'Auto (Region Default - {0})': 'Auto (Region Default - {0})',
    'Resolving {0} image assets': 'Resolving {0} image assets',
    'Decoding {0} WordArt objects': 'Decoding {0} WordArt objects',
    'Importing {0} layout elements': 'Importing {0} layout elements',
    'Error opening file: {0}': 'Error opening file: {0}',
    'Imported {0} pages ({1} text boxes, {2} tables, {3} images, {4} shapes)': 'Imported {0} pages ({1} text boxes, {2} tables, {3} images, {4} shapes)',
    'Rendering High-Res Image (Page {0})...': 'Rendering High-Res Image (Page {0})...',
    'Extracting Editable Text (Page {0})...': 'Extracting Editable Text (Page {0})...',
    '{0} rows x {1} columns': '{0} rows x {1} columns',
    'Previewing first {0} of {1} rows': 'Previewing first {0} of {1} rows',
    'Inserting {0} rows x {1} columns': 'Inserting {0} rows x {1} columns',
    'Imported table ({0} rows x {1} columns)': 'Imported table ({0} rows x {1} columns)',
    'Fits on current page ({0})': 'Fits on current page ({0})',
    'Auto-fitted ({0}%) to {1}': 'Auto-fitted ({0}%) to {1}',
    'Exceeds {0} page': 'Exceeds {0} page',
    'Inserted 3D paper net ({0} x {1} mm)': 'Inserted 3D paper net ({0} x {1} mm)',
    'Updated 3D paper net ({0} x {1} mm)': 'Updated 3D paper net ({0} x {1} mm)',
    '{0}-Fold': '{0}-Fold',
    'Vector SVG - {0}-Fold': 'Vector SVG - {0}-Fold',
    'Vector SVG - {0} Steps': 'Vector SVG - {0} Steps',
    '{0} Cells - Pure Vector SVG (800 x 800)': '{0} Cells - Pure Vector SVG (800 x 800)',
    'Maze inserted! Answer Key created on Page {0}.': 'Maze inserted! Answer Key created on Page {0}.',
    'Vector SVG - {0} - {1} Clues': 'Vector SVG - {0} - {1} Clues',
    'Vector SVG - {0} ({1} Puzzles)': 'Vector SVG - {0} ({1} Puzzles)',
    'Vector SVG - {0} - {1} Cages': 'Vector SVG - {0} - {1} Cages',
    'Vector SVG - {0}': 'Vector SVG - {0}',
    'Pure Vector SVG ({0} x {1})': 'Pure Vector SVG ({0} x {1})',
    'Puzzle #{0}': 'Puzzle #{0}',
    'Puzzle inserted! Answer Key created on Page {0}.': 'Puzzle inserted! Answer Key created on Page {0}.',
    '{0} Teams': '{0} Teams',
    'Round {0}': 'Round {0}',
    'Winners R{0}': 'Winners R{0}',
    'Losers R{0}': 'Losers R{0}',
    'Blank ({0} Slots)': 'Blank ({0} Slots)',
    '{0} / {1} ({2} BYE)': '{0} / {1} ({2} BYE)',
    '{0} / {1}': '{0} / {1}',
    'Vector SVG - {0} Teams - {1} Matches': 'Vector SVG - {0} Teams - {1} Matches'
};

const HTML_ENTITIES = {
    '&amp;': '&',
    '&quot;': '"',
    '&#39;': "'",
    '&apos;': "'",
    '&lt;': '<',
    '&gt;': '>',
    '&nbsp;': ' ',
    '&times;': '×',
    '&bull;': '•',
    '&copy;': '©',
    '&ndash;': '-',
    '&mdash;': ' - ',
    '&rarr;': '→',
    '&larr;': '←'
};

function decodeEntities(str) {
    if (!str) return '';
    return str
        .replace(/&(amp|quot|#39|apos|lt|gt|nbsp|times|bull|copy|ndash|mdash|rarr|larr);/gi, (m) => {
            const lower = m.toLowerCase();
            return HTML_ENTITIES[lower] !== undefined ? HTML_ENTITIES[lower] : m;
        })
        .replace(/&#(\d+);/g, (_, dec) => {
            const code = parseInt(dec, 10);
            if (code === 8212) return ' - ';
            return Number.isFinite(code) ? String.fromCodePoint(code) : '';
        })
        .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
            const code = parseInt(hex, 16);
            if (code === 0x2014) return ' - ';
            return Number.isFinite(code) ? String.fromCodePoint(code) : '';
        });
}

function normalizePhraseKey(raw) {
    if (raw === null || raw === undefined) return '';
    return decodeEntities(String(raw))
        .replace(/\u00A0/g, ' ')
        .replace(/\s*\u2014\s*/g, ' - ')
        .replace(/\s+/g, ' ')
        .trim();
}

function walkRepoFiles(dir, relPrefix, out) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
        const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
        if (entry.isDirectory()) {
            if (SKIP_DIRS.has(entry.name)) continue;
            walkRepoFiles(path.join(dir, entry.name), rel, out);
        } else if (entry.isFile()) {
            if (SKIP_FILES.has(rel)) continue;
            if (rel.endsWith('.js') || rel === 'index.html' || rel === '404.html') {
                out.push(rel);
            }
        }
    }
}

function harvestKnownFontNames() {
    const fonts = new Set([
        'arial', 'arial black', 'calibri', 'cambria', 'candara', 'century gothic',
        'comic sans ms', 'consolas', 'constantia', 'corbel', 'courier new', 'franklin gothic medium',
        'garamond', 'georgia', 'helvetica', 'impact', 'lucida console', 'lucida sans unicode',
        'microsoft sans serif', 'palatino linotype', 'segoe print', 'segoe script', 'segoe ui',
        'sylfaen', 'tahoma', 'times new roman', 'trebuchet ms', 'verdana', 'chalkboard',
        'inter', 'roboto', 'open sans', 'comfortaa', 'cairo', 'noto sans arabic', 'afacad flux'
    ]);

    const fontFiles = [
        path.join(ROOT_DIR, 'elements', 'text', 'text.js'),
        path.join(ROOT_DIR, 'extensions', 'variable-fonts-engine.js')
    ];

    for (const fp of fontFiles) {
        if (!fs.existsSync(fp)) continue;
        const src = fs.readFileSync(fp, 'utf8');
        const listMatch = src.match(/const\s+fontList\s*=\s*\[([\s\S]*?)\];/);
        if (listMatch) {
            const qRe = /['"]([^'"]+)['"]/g;
            let m;
            while ((m = qRe.exec(listMatch[1])) !== null) {
                fonts.add(m[1].trim().toLowerCase());
            }
        }
        const famRe = /\bfamily\s*:\s*['"]([^'"]+)['"]/g;
        let fm;
        while ((fm = famRe.exec(src)) !== null) {
            fonts.add(fm[1].trim().toLowerCase());
        }
    }
    return fonts;
}

function categorizeSourceFile(relPath) {
    if (relPath === 'index.html' || relPath === 'ui/menus.js' || relPath === 'ui/sidebar-context.js' || relPath === 'ui/themes.js') {
        return 'ribbon_and_menus';
    }
    if (relPath === 'ui/dashboard.js' || relPath === '404.html' || relPath.startsWith('elements/templates/')) {
        return 'dashboard';
    }
    if (relPath.startsWith('ui/sidebar/') || relPath === 'tools/proofing/word-count.js') {
        return 'sidebars_and_status';
    }
    if (relPath.startsWith('ui/modals/') || relPath === 'ui/ui.js' || relPath.startsWith('ui/components/')) {
        return 'dialogs_and_modals';
    }
    return 'extensions_and_tools';
}

function isValidUiPhrase(raw, knownFonts) {
    const s = normalizePhraseKey(raw);
    const isIndexedRich = /<\d+>[\s\S]*?<\/\d+>/.test(s);
    const maxLen = isIndexedRich ? 600 : 300;
    if (!s || s.length < 2 || s.length > maxLen) return false;

    const plainForCheck = isIndexedRich ? s.replace(/<\/?\d+>/g, '') : s;

    // Must contain at least two ASCII letters
    const letterCount = (plainForCheck.match(/[A-Za-z]/g) || []).length;
    if (letterCount < 2) return false;

    const lower = plainForCheck.toLowerCase();

    // Known font names & sample pangrams
    if (knownFonts.has(lower)) return false;
    if (lower.includes('quick brown fox') || lower.includes('lorem ipsum')) return false;
    if (lower === 'publication1') return false;

    // URLs, paths, MIME types, data URIs, selectors, IDs
    if (/^(https?:|mailto:|data:|blob:|file:|\/|\.\.?\/)/i.test(s)) return false;
    if (/\.(js|css|html|json|webp|png|jpg|jpeg|svg|woff2?|ttf|otf|exe|dmg|deb|rpm|pkg|appimage)(\?|$)/i.test(s)) return false;
    if (/^(image|application|text|audio|video|font)\/[a-z0-9.+-]+$/i.test(s)) return false;
    if (/^[#.][a-zA-Z0-9_-]+(\s+[#.>~+a-zA-Z0-9_:\[\]="*^$-]+)*$/.test(s)) return false;

    // Console logs, developer diagnostics, code snippets, CSS rules
    if (/^\[[A-Za-z0-9 _-]+\]/.test(s)) return false;
    if (/^>\s*System/i.test(s)) return false;
    if (/[{}]/.test(s)) return false;
    if (/;/.test(s) && (/:/.test(s) || !/\([^()]*;\s+[a-z][^()]*\)/.test(s))) return false;
    if (/\$\{|\b(?:function\s+[a-zA-Z_$(]|(?:const|let|var)\s+[a-zA-Z_$]\w*\s*=|typeof\s+[a-zA-Z_$]|window\.|document\.|state\.|localStorage\.|querySelector|getElementById|addEventListener|classList|setAttribute|getAttribute|parseFloat|parseInt)\b/.test(s)) return false;
    if (/===|!==|=>|\|\||&&/.test(s)) return false;
    if (/\b(?:px|em|rem|vh|vw|deg|ms|s)\s*!important\b/i.test(s)) return false;
    if (/^(?:display|position|margin|padding|border|background|color|width|height|font-size|font-family|line-height|z-index|transform|transition|opacity|overflow|flex|grid|align-items|justify-content|box-shadow|text-align|cursor|pointer-events|user-select|white-space)\s*:/i.test(s)) return false;
    if (/(?:var\(--|rgba?\(|hsla?\(|calc\(|color-mix\(|cubic-bezier\()/i.test(s)) return false;
    if (/^#[0-9a-f]{3,8}$/i.test(s)) return false;

    // FontAwesome / CSS class lists or camelCase / snake_case identifiers
    if (/^(?:fa[srldb]?|fa-[a-z0-9-]+|op-[a-z0-9-]+|vf-[a-z0-9-]+|pub-[a-z0-9-]+|cm-[a-z0-9-]+|mz-[a-z0-9-]+|sm-[a-z0-9-]+|tb-[a-z0-9-]+|tool-btn|custom-dialog|btn-primary|btn-secondary)(?:\s+[a-z0-9_-]+)*$/i.test(s)) return false;
    if (!/\s/.test(s)) {
        if (lower === 'minutes') return true;
        // Single token: keep only TitleCase or ALLCAPS human words (e.g. "File", "Home", "Ready", "OK", "TOC", "Placement:", "Hex:")
        if (/^[a-z]/.test(s)) return false; // camelCase or lowercase identifier/tag/event
        const sNoTrailColon = s.endsWith(':') ? s.slice(0, -1) : s;
        if (!sNoTrailColon || /[_0-9/\\:@#$%^&*=+<>|]/.test(sNoTrailColon) && !/^(?:A3|A4|A5|B5|H1|H2|H3|3D|2D)$/.test(sNoTrailColon)) return false;
        if (/^[A-Z][a-z]+[A-Z]/.test(sNoTrailColon) && sNoTrailColon !== 'WordArt' && sNoTrailColon !== 'OpenPublisher' && sNoTrailColon !== 'YouTube' && sNoTrailColon !== 'GitHub' && sNoTrailColon !== 'FreeBSD' && sNoTrailColon !== 'JavaScript' && sNoTrailColon !== 'AutoRecover' && sNoTrailColon !== 'SmartScreen' && sNoTrailColon !== 'AppImage' && sNoTrailColon !== 'LibreOffice') {
            return false; // PascalCase internal symbol
        }
    }

    // Pure dimensions, coordinates, ratios, versions
    if (/^\d+(\.\d+)?\s*(?:x|×)\s*\d+/i.test(s)) return false;
    if (/^X:\s*\d+/i.test(s)) return false;
    if (/^v?\d+\.\d+(\.\d+)?$/i.test(s)) return false;
    if (/^\d+(\.\d+)?\s*(?:px|pt|mm|cm|in|%|dpi|mb|kb|gb|deg|°)$/i.test(s)) return false;

    // SVG path commands (e.g. "M 0 0 H 100 V 100 Z")
    if (/^[MLHVCSQTAZmlhvcsqtaz0-9.,\s-]+$/.test(s) && /\d/.test(s)) return false;

    // HTML fragments or tag leftovers (allowing only indexed <0>...</0> markers in rich sentences)
    if (plainForCheck.includes('<') || /<\/?[a-z][^>]*>/i.test(plainForCheck)) return false;
    if (/^[a-z-]+=["']/i.test(plainForCheck)) return false;
    if (/["']\s*>$/.test(plainForCheck)) return false;
    if (/^\s*=/.test(plainForCheck)) return false;

    // CSS shorthand spacing/box values (e.g. "0 0 6px 0", "0 auto")
    if (/^\d+(?:\.\d+)?(?:px|em|rem|%)?(?:\s+(?:\d+(?:\.\d+)?(?:px|em|rem|%)?|auto))+$/.test(s)) return false;

    // Multi-token lowercase hyphenated CSS class lists (e.g. "font-weight-split float-fw-split")
    if (/^[a-z][a-z0-9]*(?:-[a-z0-9]+)+(?:\s+[a-z][a-z0-9]*(?:-[a-z0-9]+)+)+$/.test(s)) return false;

    // CSS font-family stack strings (e.g. "'Calibri', 'Segoe UI', Arial, sans-serif", "Georgia, serif")
    if (/^(?:['"]?[A-Za-z0-9 .-]+['"]?\s*,\s*)+(?:sans-serif|serif|monospace|cursive|fantasy|system-ui)$/i.test(s)) return false;

    // Version-pinned footers & contributor handle lines
    if (/^@[a-z0-9_-]+\s*-/i.test(s)) return false;
    if (/\bv\d+\.\d+\.\d+\b/i.test(s)) return false;

    // Raw placeholder / sample template data & orphan inline fragments
    if (/^\d{1,2}:\d{2}\s*(?:AM|PM)$/i.test(s)) return false;
    const SAMPLE_DATA_BLACKLIST = new Set([
        '1 cup (228g)',
        'alice',
        'bob',
        'john',
        'anderson, sarah',
        'miller, james',
        '123 main st.',
        'phone: 555-1234',
        'call: 555-0198',
        'aa bb gg 123',
        '- jane doe, customer',
        '"absolutely fantastic service!"',
        'the',
        'off next to',
        'these parametric axes are marked hidden in the opentype',
        'table because the font normally drives them internally. direct edits may reduce typographic fidelity.',
        'let you format interior gridlines independently from the outer perimeter.',
        "(from a business card to a giant poster), have transparent backgrounds, and let you recolor individual shapes using openpublisher's"
    ]);
    if (SAMPLE_DATA_BLACKLIST.has(lower)) return false;

    // Internal storage keys, CSS custom properties, event/action tokens, SQL/DOM/CSS fragments
    if (/^--[a-z0-9-]+$/i.test(s)) return false;
    if (/^(?:opub_|op_|vf_|ctx_|data-|aria-)/i.test(s)) return false;
    if (/^[A-Z0-9]+_[A-Z0-9_]+$/.test(s)) return false; // SCREAMING_SNAKE_CASE constants
    if (/^[a-z0-9_.-]+\s*=\s*/i.test(s)) return false;

    // Reject broken inline-tag clause fragments or unbalanced parentheses/brackets
    if (/^[.;:!?)}\]/]/.test(s)) return false;
    if (/^,/.test(s)) return false;
    if (/[([]$/.test(s)) return false;
    const openParens = (s.match(/\(/g) || []).length;
    const closeParens = (s.match(/\)/g) || []).length;
    if (openParens !== closeParens) return false;
    const openBrackets = (s.match(/\[/g) || []).length;
    const closeBrackets = (s.match(/\]/g) || []).length;
    if (openBrackets !== closeBrackets) return false;
    const strippedInches = s.replace(/(?<=\d)"/g, '');
    if (((strippedInches.match(/"/g) || []).length % 2) !== 0) return false;

    // Reject mid-sentence lowercase continuation fragments split by inline <b>/<code> tags (e.g. "and repeating", "or click")
    // Preserve concise Title Case UI buttons like "Snap To", "Zoom In", "Fit To", "Go To".
    if (/^(?:and|or|to|with|for|from|in|on|at|by|of|as|into|while|so|that|which|than)\b/.test(s)) return false;
    if (/\b(?:and|or|the|a|an|with|of|for)$/.test(s)) return false;
    if (/\b(?:to|in)$/.test(s) && s.split(/\s+/).length >= 4) return false;

    return true;
}

function extractFromHtmlChunk(html, addCandidate) {
    if (!html) return;

    let cleaned = html
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
        .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
        .replace(/<div[^>]*\bid=["'](?:doc-title|splash-console|font-preloader)["'][^>]*>[\s\S]*?<\/div>/gi, ' ')
        .replace(/<div\b[^>]*\bclass=["'][^"']*\bop-help-lang-chips\b[^"']*["'][^>]*>[\s\S]*?<\/div>/gi, ' ');

    // 1. Extract title, placeholder, aria-label attributes
    const attrRe = /\b(?:title|placeholder|aria-label)\s*=\s*(?:"([^"]+)"|'([^']+)')/gi;
    let am;
    while ((am = attrRe.exec(cleaned)) !== null) {
        const val = am[1] !== undefined ? am[1] : am[2];
        if (val && !val.includes('${')) addCandidate(val);
    }

    // 1.5. Extract indexed inline-tag rich sentences (<0>...</0>) matching i18n/i18n.js tryProcessInlineRichElement()
    const richInlineSingleRe = /<(strong|b|em|code|kbd|mark|small|span|a)\b([^>]*)>([^<]*)<\/\1>/gi;
    ['p', 'li', 'dd', 'td', 'th', 'label', 'div', 'span'].forEach((tagName) => {
        const richContainerRe = new RegExp(`<${tagName}\\b([^>]*)>((?:(?!<${tagName}\\b)[\\s\\S])*?)<\\/${tagName}>`, 'gi');
        let rm;
        while ((rm = richContainerRe.exec(cleaned)) !== null) {
            const containerAttrs = rm[1] || '';
            const innerHtml = rm[2] || '';
            if (!innerHtml || innerHtml.includes('${')) continue;
            if (/\bdata-(?:i18n|no-i18n)\b/i.test(containerAttrs)) continue;
            if (!/<(?:strong|b|em|code|kbd|mark|small|span|a)\b/i.test(innerHtml)) continue;

            let idx = 0;
            let hasInvalidInline = false;
            richInlineSingleRe.lastIndex = 0;
            const serializedRaw = innerHtml.replace(richInlineSingleRe, (full, tag, attrs, text) => {
                if (/\bdata-no-i18n\b/i.test(attrs) || /\bclass\s*=\s*["'][^"']*\b(?:notranslate|fas|far|fab|fa)\b/i.test(attrs)) {
                    hasInvalidInline = true;
                    return full;
                }
                const cur = idx++;
                const lead = /^\s/.test(text) ? ' ' : '';
                const trail = /\s$/.test(text) ? ' ' : '';
                return `${lead}<${cur}>${normalizePhraseKey(text)}</${cur}>${trail}`;
            });
            if (hasInvalidInline || idx === 0) continue;

            // Ensure no other HTML tags remain inside this container (allow literal -> arrows)
            const outsideMarkers = serializedRaw.replace(/<\/?\d+>/g, '');
            if (/<\/?[a-zA-Z!/?]/.test(outsideMarkers)) continue;

            // Require non-empty direct text outside the inline tags
            const directTextOnly = serializedRaw.replace(/<(\d+)>[\s\S]*?<\/\1>/g, ' ').trim();
            if (!directTextOnly) continue;

            addCandidate(serializedRaw);
        }
    });

    // 2. Extract multi-line <br> button/span labels as joined single phrases (2 to 5 lines) and mask them so orphan half-lines aren't added separately
    const brMultiRe = />((?:[^<>]{1,120}?<br\s*\/?>){1,4}[^<>]{1,120}?)</gi;
    cleaned = cleaned.replace(brMultiRe, (full, inner) => {
        if (inner.includes('${')) return '><';
        const parts = inner.split(/<br\s*\/?>/i).map(p => p.trim()).filter(Boolean);
        if (parts.length >= 2 && parts.every(p => /[A-Za-z]/.test(p))) {
            addCandidate(parts.join(' '));
            return '><';
        }
        return full;
    });

    // 3. Extract text nodes between tags (and trailing text after the final closing tag in HTML fragments)
    const textRe = />([^<>]+)(?=<|$)/g;
    let tm;
    while ((tm = textRe.exec(cleaned)) !== null) {
        const raw = tm[1];
        if (!raw || raw.includes('${')) continue;
        addCandidate(raw);
    }
}

function canStartRegexLiteral(jsSource, slashIdx) {
    let j = slashIdx - 1;
    while (j >= 0 && /\s/.test(jsSource[j])) j--;
    if (j < 0) return true;
    const prev = jsSource[j];
    if ('(,=:[!&|?{};~^+-*%<>'.includes(prev)) return true;
    if (/[A-Za-z0-9_$]/.test(prev)) {
        let start = j;
        while (start > 0 && /[A-Za-z0-9_$]/.test(jsSource[start - 1])) start--;
        const word = jsSource.slice(start, j + 1);
        return /^(?:return|case|in|of|typeof|void|delete|throw|new|else|do|yield|await)$/.test(word);
    }
    return false;
}

function skipRegexLiteral(jsSource, startIdx) {
    const len = jsSource.length;
    let i = startIdx + 1;
    let inCharClass = false;
    while (i < len) {
        const c = jsSource[i];
        if (c === '\\') { i += 2; continue; }
        if (c === '\n' || c === '\r') return startIdx + 1;
        if (c === '[') { inCharClass = true; i++; continue; }
        if (c === ']' && inCharClass) { inCharClass = false; i++; continue; }
        if (c === '/' && !inCharClass) {
            i++;
            while (i < len && /[a-z]/i.test(jsSource[i])) i++;
            return i;
        }
        i++;
    }
    return startIdx + 1;
}

function extractStringLiteralsFromJs(jsSource) {
    // Returns { plainStrings: Array<{value, prevContext}>, templateHtmlChunks: string[] }
    const plainStrings = [];
    const templateChunks = [];
    const len = jsSource.length;
    let i = 0;

    const getPrevContext = (pos) => {
        const start = Math.max(0, pos - 65);
        return jsSource.slice(start, pos);
    };

    while (i < len) {
        const ch = jsSource[i];
        const next = jsSource[i + 1];

        // Line comment
        if (ch === '/' && next === '/') {
            i += 2;
            while (i < len && jsSource[i] !== '\n') i++;
            continue;
        }
        // Block comment
        if (ch === '/' && next === '*') {
            i += 2;
            while (i < len && !(jsSource[i] === '*' && jsSource[i + 1] === '/')) i++;
            i += 2;
            continue;
        }
        // Regex literal (prevents quotes/backticks inside /.../ from desynchronizing string scanning)
        if (ch === '/' && next !== '/' && next !== '*' && canStartRegexLiteral(jsSource, i)) {
            i = skipRegexLiteral(jsSource, i);
            continue;
        }
        // Single or double quoted string
        if (ch === "'" || ch === '"') {
            const quote = ch;
            const prevCtx = getPrevContext(i);
            i++;
            let buf = '';
            while (i < len) {
                const c = jsSource[i];
                if (c === '\\') {
                    const esc = jsSource[i + 1];
                    if (esc === 'n') buf += ' ';
                    else if (esc === 't') buf += ' ';
                    else if (esc !== undefined) buf += esc;
                    i += 2;
                    continue;
                }
                if (c === quote || c === '\n' || c === '\r') {
                    i++;
                    break;
                }
                buf += c;
                i++;
            }
            if (buf) {
                plainStrings.push({ value: buf, prevContext: prevCtx });
                if (/<\/[a-z][a-z0-9-]*>/i.test(buf) || /<(?:input|img|hr)\b[^>]*>/i.test(buf)) {
                    templateChunks.push(buf);
                }
            }
            continue;
        }
        // Template literal `...` (handles nested ${ ... } blocks cleanly)
        if (ch === '`') {
            const prevCtx = getPrevContext(i);
            i++;
            let staticBuf = '';
            let hasExpr = false;
            while (i < len) {
                const c = jsSource[i];
                if (c === '\\') {
                    const esc = jsSource[i + 1];
                    if (esc !== undefined) staticBuf += esc;
                    i += 2;
                    continue;
                }
                if (c === '$' && jsSource[i + 1] === '{') {
                    hasExpr = true;
                    staticBuf += '${EXPR}';
                    i += 2;
                    const exprStart = i;
                    let braceDepth = 1;
                    while (i < len && braceDepth > 0) {
                        const bc = jsSource[i];
                        if (bc === '\\') { i += 2; continue; }
                        if (bc === '/' && jsSource[i + 1] === '/') {
                            i += 2;
                            while (i < len && jsSource[i] !== '\n') i++;
                            continue;
                        }
                        if (bc === '/' && jsSource[i + 1] === '*') {
                            i += 2;
                            while (i < len && !(jsSource[i] === '*' && jsSource[i + 1] === '/')) i++;
                            i += 2;
                            continue;
                        }
                        if (bc === '/' && jsSource[i + 1] !== '/' && jsSource[i + 1] !== '*' && canStartRegexLiteral(jsSource, i)) {
                            i = skipRegexLiteral(jsSource, i);
                            continue;
                        }
                        if (bc === "'" || bc === '"') {
                            const innerQ = bc;
                            i++;
                            while (i < len) {
                                if (jsSource[i] === '\\') { i += 2; continue; }
                                if (jsSource[i] === innerQ) { i++; break; }
                                i++;
                            }
                            continue;
                        }
                        if (bc === '`') {
                            i++;
                            let tplSubDepth = 0;
                            while (i < len) {
                                const tc = jsSource[i];
                                if (tc === '\\') { i += 2; continue; }
                                if (tc === '$' && jsSource[i + 1] === '{') {
                                    tplSubDepth++;
                                    i += 2;
                                    continue;
                                }
                                if (tc === '{' && tplSubDepth > 0) {
                                    tplSubDepth++;
                                    i++;
                                    continue;
                                }
                                if (tc === '}' && tplSubDepth > 0) {
                                    tplSubDepth--;
                                    i++;
                                    continue;
                                }
                                if (tc === '`' && tplSubDepth === 0) {
                                    i++;
                                    break;
                                }
                                i++;
                            }
                            continue;
                        }
                        if (bc === '{') braceDepth++;
                        else if (bc === '}') braceDepth--;
                        i++;
                    }
                    const exprEnd = braceDepth === 0 ? i - 1 : i;
                    if (exprEnd > exprStart) {
                        const nested = extractStringLiteralsFromJs(jsSource.slice(exprStart, exprEnd));
                        for (const item of nested.plainStrings) plainStrings.push(item);
                        for (const chunk of nested.templateChunks) templateChunks.push(chunk);
                    }
                    continue;
                }
                if (c === '`') {
                    i++;
                    break;
                }
                staticBuf += c;
                i++;
            }
            if (staticBuf.includes('<') && staticBuf.includes('>')) {
                templateChunks.push(staticBuf);
            } else if (!hasExpr && staticBuf) {
                plainStrings.push({ value: staticBuf, prevContext: prevCtx });
            }
            continue;
        }
        i++;
    }

    return { plainStrings, templateChunks };
}

function extractFromJsFile(jsSource, addCandidate) {
    const { plainStrings, templateChunks } = extractStringLiteralsFromJs(jsSource);

    // 1. Extract UI text & attributes from HTML template literals inside JS
    for (const chunk of templateChunks) {
        extractFromHtmlChunk(chunk, addCandidate);
    }

    // 2. Extract targeted UI string literals based on preceding JS call/property context
    const uiContextRe = /(?:\bDialogSystem\s*\.\s*(?:show|alert|confirm)\s*\(\s*$|\b(?:buildItem|buildItemRaw|buildFlyoutItem)\s*\(\s*$|\b(?:OPI18n\.t|window\.t|\bt|\btr)\s*\(\s*$|\bshowStatus\s*\(\s*['"][^'"]+['"]\s*,\s*$|\.(?:innerText|textContent|title|placeholder)\s*=\s*$|\?\s*$|\b(?:label|shortLabel|title|heading|subtitle|tooltip|placeholder|confirmText|cancelText|emptyText|btnText|statusText|groupLabel|tabLabel|headerTitle|reason)\s*:\s*$)/;

    for (const item of plainStrings) {
        const ctx = item.prevContext;
        // Skip console.*, querySelector*, getElement*, setAttribute('class'|'id'|'style'|'data-*'), addEventListener
        if (/\bconsole\s*\.\s*(?:log|warn|error|info|debug)\s*\([^)]*$/.test(ctx)) continue;
        if (/\b(?:querySelector|querySelectorAll|getElementById|getElementsByClassName|closest|matches|addEventListener|removeEventListener|createElement|getAttribute|hasAttribute|removeAttribute|classList\.(?:add|remove|toggle|contains))\s*\(\s*$/.test(ctx)) continue;

        if (uiContextRe.test(ctx)) {
            addCandidate(item.value);
        } else if (/\bsetAttribute\s*\(\s*['"](?:title|placeholder|aria-label)['"]\s*,\s*$/.test(ctx)) {
            addCandidate(item.value);
        }
    }

    // 3. Extract explicit UI preset arrays (e.g. AI Studio IMAGE_PRESETS / VECTOR_PRESETS)
    const presetArrRe = /\bconst\s+(?:IMAGE_PRESETS|VECTOR_PRESETS)\s*=\s*\[([\s\S]*?)\];/g;
    let pm;
    while ((pm = presetArrRe.exec(jsSource)) !== null) {
        const qRe = /['"]([^'"]+)['"]/g;
        let qm;
        while ((qm = qRe.exec(pm[1])) !== null) {
            addCandidate(qm[1]);
        }
    }

    // 4. Extract Page Design Color Scheme names from core/core.js (const colorSchemes = { ... };)
    const schemeObjRe = /\bconst\s+colorSchemes\s*=\s*\{([\s\S]*?)\};/g;
    let sm;
    while ((sm = schemeObjRe.exec(jsSource)) !== null) {
        const keyRe = /['"]([^'"]+)['"]\s*:\s*\[/g;
        let km;
        while ((km = keyRe.exec(sm[1])) !== null) {
            addCandidate(km[1]);
        }
    }

    // 5. Extract Parametric AutoShapes categories, display names, and helper factories
    if (jsSource.includes('installOpenPublisherAutoShapes')) {
        const catArrMatch = jsSource.match(/\bconst\s+CATEGORIES\s*=\s*\[([\s\S]*?)\];/);
        if (catArrMatch) {
            const qRe = /['"]([^'"]+)['"]/g;
            let qm;
            while ((qm = qRe.exec(catArrMatch[1])) !== null) addCandidate(qm[1]);
        }
        const shapePropRe = /\b(?:name|category|shortLabel)\s*:\s*['"]([^'"]+)['"]/g;
        let spm;
        while ((spm = shapePropRe.exec(jsSource)) !== null) addCandidate(spm[1]);

        const factoryRe = /\bmake(?:BlockArrow|Star)Spec\s*\(\s*['"][^'"]+['"]\s*,\s*['"]([^'"]+)['"]/g;
        let fm;
        while ((fm = factoryRe.exec(jsSource)) !== null) addCandidate(fm[1]);
    }

    // 6. Extract Wrap Text mode metadata from layout/text-wrap.js (const MODE_META = [ ... ];)
    const wrapModeMetaRe = /\bconst\s+MODE_META\s*=\s*\[([\s\S]*?)\];/g;
    let wm;
    while ((wm = wrapModeMetaRe.exec(jsSource)) !== null) {
        const metaPropRe = /\b(?:label|desc)\s*:\s*['"]([^'"]+)['"]/g;
        let dm;
        while ((dm = metaPropRe.exec(wm[1])) !== null) {
            addCandidate(dm[1]);
        }
    }
}

function flattenPhrases(phrasesObj) {
    const map = new Map();
    if (!phrasesObj || typeof phrasesObj !== 'object') return map;
    for (const k of Object.keys(phrasesObj)) {
        if (k === '_comment' || k === '_meta') continue;
        const val = phrasesObj[k];
        if (typeof val === 'string') {
            map.set(normalizePhraseKey(k), val);
        } else if (val && typeof val === 'object' && !Array.isArray(val)) {
            for (const subK of Object.keys(val)) {
                if (typeof val[subK] === 'string') {
                    map.set(normalizePhraseKey(subK), val[subK]);
                }
            }
        }
    }
    return map;
}

function runDiffMode(targetRelPath, jsonOnly) {
    if (!fs.existsSync(EN_LOCALE_PATH)) {
        console.error(`Error: ${EN_LOCALE_PATH} does not exist. Run "node tools/extract-i18n.js" first.`);
        process.exit(1);
    }
    const targetAbs = path.resolve(ROOT_DIR, targetRelPath);
    if (!fs.existsSync(targetAbs)) {
        console.error(`Error: Target locale file not found: ${targetAbs}`);
        process.exit(1);
    }

    const enJson = JSON.parse(fs.readFileSync(EN_LOCALE_PATH, 'utf8'));
    const targetJson = JSON.parse(fs.readFileSync(targetAbs, 'utf8'));

    const missingUi = {};
    const enUi = enJson.ui || {};
    const targetUi = targetJson.ui || {};
    for (const k of Object.keys(enUi)) {
        if (targetUi[k] === undefined || targetUi[k] === '') {
            missingUi[k] = enUi[k];
        }
    }

    const missingPatterns = {};
    const enPatterns = enJson.patterns || {};
    const targetPatterns = targetJson.patterns || {};
    for (const k of Object.keys(enPatterns)) {
        if (targetPatterns[k] === undefined || targetPatterns[k] === '') {
            missingPatterns[k] = enPatterns[k];
        }
    }

    const targetPhrasesFlat = flattenPhrases(targetJson.phrases || {});
    const missingPhrases = {};
    let totalEnPhrases = 0;
    let missingPhraseCount = 0;

    const enPhrases = enJson.phrases || {};
    for (const groupName of Object.keys(enPhrases)) {
        const groupObj = enPhrases[groupName];
        if (!groupObj || typeof groupObj !== 'object') continue;
        for (const phraseKey of Object.keys(groupObj)) {
            totalEnPhrases++;
            const norm = normalizePhraseKey(phraseKey);
            if (!targetPhrasesFlat.has(norm) || targetPhrasesFlat.get(norm) === '') {
                if (!missingPhrases[groupName]) missingPhrases[groupName] = {};
                missingPhrases[groupName][phraseKey] = groupObj[phraseKey];
                missingPhraseCount++;
            }
        }
    }

    const report = {
        targetLocale: targetRelPath,
        summary: {
            totalUiKeys: Object.keys(enUi).length,
            missingUiKeys: Object.keys(missingUi).length,
            totalPatternKeys: Object.keys(enPatterns).length,
            missingPatternKeys: Object.keys(missingPatterns).length,
            totalPhraseKeys: totalEnPhrases,
            missingPhraseKeys: missingPhraseCount
        },
        missing: {
            ui: missingUi,
            patterns: missingPatterns,
            phrases: missingPhrases
        }
    };

    if (jsonOnly) {
        console.log(JSON.stringify(report, null, 2));
        return;
    }

    console.log(`=== OpenPublisher i18n Diff: locales/en.json vs ${targetRelPath} ===`);
    console.log(`UI keys missing      : ${report.summary.missingUiKeys} / ${report.summary.totalUiKeys}`);
    console.log(`Pattern keys missing : ${report.summary.missingPatternKeys} / ${report.summary.totalPatternKeys}`);
    console.log(`Phrase keys missing  : ${report.summary.missingPhraseKeys} / ${report.summary.totalPhraseKeys}`);
    console.log('');
    console.log(JSON.stringify(report.missing, null, 2));
}

function runExtraction() {
    const knownFonts = harvestKnownFontNames();
    const files = [];
    walkRepoFiles(ROOT_DIR, '', files);
    files.sort();

    const groups = {
        ribbon_and_menus: new Map(),
        dashboard: new Map(),
        sidebars_and_status: new Map(),
        dialogs_and_modals: new Map(),
        extensions_and_tools: new Map(),
        desktop_wrapper: new Map()
    };
    const globalSeen = new Set();

    // Seed core ribbon/status phrases first so they always live in their primary group
    for (const rel of files) {
        const abs = path.join(ROOT_DIR, rel);
        const src = fs.readFileSync(abs, 'utf8');
        const groupName = categorizeSourceFile(rel);
        const groupMap = groups[groupName];

        const addCandidate = (rawStr) => {
            if (!isValidUiPhrase(rawStr, knownFonts)) return;
            const clean = normalizePhraseKey(rawStr);
            if (!clean || globalSeen.has(clean)) return;
            globalSeen.add(clean);
            groupMap.set(clean, clean);
        };

        if (rel.endsWith('.html')) {
            extractFromHtmlChunk(src, addCandidate);
        } else if (rel.endsWith('.js')) {
            extractFromJsFile(src, addCandidate);
        }
    }

    // Also extract Dashboard template category names from elements/templates/template-index.json
    const templateIndexPath = path.join(ROOT_DIR, 'elements', 'templates', 'template-index.json');
    if (fs.existsSync(templateIndexPath)) {
        try {
            const templateIndex = JSON.parse(fs.readFileSync(templateIndexPath, 'utf8'));
            if (templateIndex && typeof templateIndex === 'object' && !Array.isArray(templateIndex)) {
                for (const catName of Object.keys(templateIndex)) {
                    if (!isValidUiPhrase(catName, knownFonts)) continue;
                    const clean = normalizePhraseKey(catName);
                    if (!clean || globalSeen.has(clean)) continue;
                    globalSeen.add(clean);
                    groups.dashboard.set(clean, clean);
                }
            }
        } catch (_) {}
    }

    // Seed runtime-composed AI Studio status messages & fallbacks that use template interpolation
    const DYNAMIC_EXTENSION_PHRASES = [
        'Unable to generate AI layout.',
        'Unable to generate AI image.',
        'Unable to generate AI vector.',
        'Scalable Vector SVG added to canvas.',
        '<0>FLUX.1 Notice:</0> Daily GPU quota reached (503). Automatically fell back to generating a scalable vector SVG graphic!',
        '<0>Done:</0> AI Image generated and set as page background.',
        '<0>Done:</0> AI Image generated and added as transparent PNG cutout.',
        '<0>Done:</0> AI Image generated and added to canvas.'
    ];
    for (const phrase of DYNAMIC_EXTENSION_PHRASES) {
        const clean = normalizePhraseKey(phrase);
        if (clean && !globalSeen.has(clean)) {
            globalSeen.add(clean);
            groups.extensions_and_tools.set(clean, clean);
        }
    }

    // Seed desktop-wrapper-injected ribbon labels, Clippy assistant UI, and classic/non-brand UI Theme names
    const PRESERVED_RIBBON_PHRASES = [
        'Scrapbook',
        'Clipboard',
        'Clippy',
        'Summon Microsoft Agent Assistant (Clippy)',
        'Tell me a tip',
        'Animate',
        'Mute Sound',
        'Unmute Sound',
        'Silence Tips',
        'Resume Tips',
        'Regular Size',
        'Medium Size',
        'Double Size',
        'CRT Filter',
        'About Clippy',
        'Hide Clippy',
        'Publisher / Classic (Teal)',
        'OneDrive / Ocean (Blue)',
        'Sunset (Orange)',
        'Midnight Dark',
        'Forest Green'
    ];
    for (const phrase of PRESERVED_RIBBON_PHRASES) {
        const clean = normalizePhraseKey(phrase);
        if (clean && !globalSeen.has(clean)) {
            globalSeen.add(clean);
            groups.ribbon_and_menus.set(clean, clean);
        }
    }

    // Auto-extract unique parenthetical color descriptors (and Classic modifier) from UI_THEMES in ui/themes.js
    const themesJsPath = path.join(ROOT_DIR, 'ui', 'themes.js');
    if (fs.existsSync(themesJsPath)) {
        try {
            const themesSrc = fs.readFileSync(themesJsPath, 'utf8');
            const uiThemesMatch = themesSrc.match(/\bconst\s+UI_THEMES\s*=\s*\{([\s\S]*?)\};/);
            if (uiThemesMatch) {
                const fullTranslatedThemes = new Set([
                    'Publisher / Classic (Teal)',
                    'OneDrive / Ocean (Blue)',
                    'Sunset (Orange)',
                    'Midnight Dark',
                    'Forest Green'
                ]);
                const themeKeyRe = /['"]([^'"]+)['"]\s*:\s*\{/g;
                let tkm;
                while ((tkm = themeKeyRe.exec(uiThemesMatch[1])) !== null) {
                    const themeKey = tkm[1];
                    if (fullTranslatedThemes.has(themeKey)) continue;
                    const pm = themeKey.match(/^(.+?)\s+\(([^()]+)\)$/);
                    if (!pm) continue;
                    const candidates = [];
                    if (pm[1].endsWith(' Classic')) candidates.push('Classic');
                    candidates.push(pm[2].trim());
                    for (const desc of candidates) {
                        const clean = normalizePhraseKey(desc);
                        if (clean && !globalSeen.has(clean)) {
                            globalSeen.add(clean);
                            groups.ribbon_and_menus.set(clean, clean);
                        }
                    }
                }
            }
        } catch (_) {}
    }

    // Auto-extract Progress Bar preset names, categories, and modal action labels
    const progressBarJsPath = path.join(ROOT_DIR, 'elements', 'progress-bar', 'progress-bar.js');
    if (fs.existsSync(progressBarJsPath)) {
        try {
            const pbSrc = fs.readFileSync(progressBarJsPath, 'utf8');
            const pbExtras = ['Insert Progress Bar', 'Edit Progress Bar', 'Insert Bar', 'Apply Changes'];
            const pbArrMatch = pbSrc.match(/\bconst\s+PROGRESS_BAR_STYLES\s*=\s*\[([\s\S]*?)\n\s*\];/);
            if (pbArrMatch) {
                const body = pbArrMatch[1];
                const nameRe = /\bname\s*:\s*'([^']+)'/g;
                let nm;
                while ((nm = nameRe.exec(body)) !== null) pbExtras.push(nm[1]);
                const catRe = /\bcategory\s*:\s*'([^']+)'/g;
                let cm;
                while ((cm = catRe.exec(body)) !== null) pbExtras.push(cm[1]);
            }
            for (const item of pbExtras) {
                const clean = normalizePhraseKey(item);
                if (clean && !globalSeen.has(clean)) {
                    globalSeen.add(clean);
                    groups.dialogs_and_modals.set(clean, clean);
                }
            }
        } catch (_) {}
    }

    // Ensure dynamic selection-overlay strings from Smart Arrow / Quick Actions are always present
    const overlayExtras = [
        'Tip:',
        'Width:',
        'Lock in Place',
        'Duplicate Element (Ctrl+D)',
        'Delete Element (Del)',
        'Group Objects (Ctrl+Shift+G)'
    ];
    for (const item of overlayExtras) {
        const clean = normalizePhraseKey(item);
        if (clean && !globalSeen.has(clean)) {
            globalSeen.add(clean);
            groups.extensions_and_tools.set(clean, clean);
        }
    }

    // Seed desktop wrapper UI strings (native macOS/desktop menu bar, tray menu,
    // topbar controls/tooltips, Recent Files popup, unsaved-changes close modal,
    // OS notifications, and v5.30.x menu items) for OP_SYNC_WRAPPER_STRINGS.
    const WRAPPER_BRIDGE_STRINGS = [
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
    for (const item of WRAPPER_BRIDGE_STRINGS) {
        const clean = normalizePhraseKey(item);
        if (clean && !globalSeen.has(clean)) {
            globalSeen.add(clean);
            groups.desktop_wrapper.set(clean, clean);
        }
    }

    // Preserve any existing custom ui/patterns if locales/en.json already exists
    let existingUi = {};
    let existingPatterns = {};
    if (fs.existsSync(EN_LOCALE_PATH)) {
        try {
            const prev = JSON.parse(fs.readFileSync(EN_LOCALE_PATH, 'utf8'));
            if (prev && typeof prev.ui === 'object') existingUi = prev.ui;
            if (prev && typeof prev.patterns === 'object') existingPatterns = prev.patterns;
        } catch (_) {}
    }

    const mergedUi = Object.assign({}, BASE_UI_KEYS);
    const mergedPatterns = Object.assign({}, existingPatterns, BASE_PATTERNS);

    const sortedPhrases = {};
    let totalCount = 0;
    for (const gName of Object.keys(groups)) {
        const entries = Array.from(groups[gName].keys()).sort((a, b) => a.localeCompare(b, 'en'));
        const obj = {};
        for (const k of entries) {
            obj[k] = k;
            totalCount++;
        }
        sortedPhrases[gName] = obj;
    }

    const output = {
        _meta: {
            code: 'en',
            nativeName: 'English',
            englishName: 'English',
            dir: 'ltr',
            description: 'OpenPublisher English base locale generated by tools/extract-i18n.js. Translate values while keeping keys unchanged.'
        },
        ui: mergedUi,
        patterns: mergedPatterns,
        phrases: sortedPhrases
    };

    fs.mkdirSync(path.dirname(EN_LOCALE_PATH), { recursive: true });
    fs.writeFileSync(EN_LOCALE_PATH, JSON.stringify(output, null, 2) + '\n', 'utf8');

    console.log(`[extract-i18n] Scanned ${files.length} files.`);
    console.log(`[extract-i18n] Wrote ${EN_LOCALE_PATH}:`);
    console.log(`  - ui keys      : ${Object.keys(mergedUi).length}`);
    console.log(`  - pattern keys : ${Object.keys(mergedPatterns).length}`);
    console.log(`  - phrase keys  : ${totalCount}`);
    for (const gName of Object.keys(sortedPhrases)) {
        console.log(`      * ${gName}: ${Object.keys(sortedPhrases[gName]).length}`);
    }
}

const args = process.argv.slice(2);
const diffIdx = args.indexOf('--diff');
if (diffIdx !== -1) {
    const targetFile = args[diffIdx + 1];
    if (!targetFile) {
        console.error('Usage: node tools/extract-i18n.js --diff <locales/lang.json> [--json]');
        process.exit(1);
    }
    runDiffMode(targetFile, args.includes('--json'));
} else {
    runExtraction();
}
