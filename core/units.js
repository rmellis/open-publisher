// OpenPublisher - Centralized Math & Physical Unit Conversion Service
// Supports bidirectional conversions between Pixels, DPI, and physical units (Inches, Centimeters, Millimeters).

(function() {
    'use strict';

    const PRESETS = {
        'A4': { name: 'A4', widthMm: 210, heightMm: 297, widthIn: 8.2677, heightIn: 11.6929 },
        'Letter': { name: 'Letter', widthMm: 215.9, heightMm: 279.4, widthIn: 8.5, heightIn: 11.0 },
        'A2': { name: 'A2', widthMm: 420, heightMm: 594, widthIn: 16.5354, heightIn: 23.3858 },
        'A3': { name: 'A3', widthMm: 297, heightMm: 420, widthIn: 11.6929, heightIn: 16.5354 },
        'A5': { name: 'A5', widthMm: 148, heightMm: 210, widthIn: 5.8268, heightIn: 8.2677 },
        'Legal': { name: 'Legal', widthMm: 215.9, heightMm: 355.6, widthIn: 8.5, heightIn: 14.0 },
        'Tabloid': { name: 'Tabloid', widthMm: 279.4, heightMm: 431.8, widthIn: 11.0, heightIn: 17.0 },
        'DL': { name: 'DL', widthMm: 220, heightMm: 110, widthIn: 8.6614, heightIn: 4.3307 },
        'C6': { name: 'C6', widthMm: 162, heightMm: 114, widthIn: 6.3780, heightIn: 4.4882 },
        'C5': { name: 'C5', widthMm: 229, heightMm: 162, widthIn: 9.0157, heightIn: 6.3780 },
        'C4': { name: 'C4', widthMm: 229, heightMm: 324, widthIn: 9.0157, heightIn: 12.7559 },
        'US10': { name: 'US #10', widthMm: 241.3, heightMm: 104.775, widthIn: 9.5, heightIn: 4.125 },
        'BusinessCard': { name: 'Business Card', widthMm: 88.9, heightMm: 50.8, widthIn: 3.5, heightIn: 2.0 },
        'Square': { name: 'Square', widthMm: 210, heightMm: 210, widthIn: 8.2677, heightIn: 8.2677 }
    };

    const DPI_PRESETS = [72, 96, 140, 150, 300];

    const UNIT_LABELS = {
        'in': 'Inches (in)',
        'cm': 'Centimeters (cm)',
        'mm': 'Millimeters (mm)',
        'pt': 'Points (pt)',
        'px': 'Pixels (px)'
    };

    const STORAGE_KEY = 'opub_ruler_unit';
    const PAPER_SIZE_STORAGE_KEY = 'opub_default_paper_size';

    const LETTER_EXACT_LOCALES = new Set([
        'en-us', 'es-mx', 'en-ca', 'fr-ca', 'es-co', 'es-ve', 'es-cl', 'en-ph', 'es-pr', 'en-bz'
    ]);
    const LETTER_COUNTRY_CODES = new Set(['us', 'ca', 'mx', 'ph', 'pr', 'bz', 'co', 've', 'cl']);

    const US_EXACT_TIMEZONES = new Set([
        'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles',
        'America/Phoenix', 'America/Anchorage', 'America/Detroit', 'America/Boise',
        'America/Juneau', 'America/Sitka', 'America/Nome', 'America/Adak',
        'Pacific/Honolulu'
    ]);
    const OTHER_LETTER_TIMEZONES = new Set([
        'America/Toronto', 'America/Vancouver', 'America/Edmonton', 'America/Winnipeg',
        'America/Halifax', 'America/St_Johns', 'America/Regina',
        'America/Mexico_City', 'America/Monterrey', 'America/Tijuana', 'America/Cancun',
        'Asia/Manila'
    ]);

    function getCandidateLocales() {
        const raw = [];
        if (typeof navigator !== 'undefined') {
            if (navigator.language) raw.push(navigator.language);
            if (Array.isArray(navigator.languages)) {
                for (let i = 0; i < navigator.languages.length; i++) {
                    if (navigator.languages[i]) raw.push(navigator.languages[i]);
                }
            }
            if (navigator.userLanguage) raw.push(navigator.userLanguage);
        }
        const seen = new Set();
        const out = [];
        for (let i = 0; i < raw.length; i++) {
            const norm = String(raw[i]).trim().toLowerCase().replace(/_/g, '-');
            if (norm && !seen.has(norm)) {
                seen.add(norm);
                out.push(norm);
            }
        }
        return out;
    }

    function extractLocaleRegion(normLocale) {
        if (!normLocale) return null;
        const parts = normLocale.split('-');
        for (let i = 1; i < parts.length; i++) {
            if (/^[a-z]{2}$/.test(parts[i])) return parts[i];
        }
        return null;
    }

    function isUsTimezone(tz) {
        if (!tz) return false;
        return tz.startsWith('US/') ||
            US_EXACT_TIMEZONES.has(tz) ||
            tz.startsWith('America/Indiana/') ||
            tz.startsWith('America/Kentucky/') ||
            tz.startsWith('America/North_Dakota/');
    }

    function isOtherLetterTimezone(tz) {
        if (!tz) return false;
        return tz.startsWith('Canada/') || OTHER_LETTER_TIMEZONES.has(tz);
    }

    function isExplicitNonUsTimezone(tz) {
        if (!tz || isUsTimezone(tz)) return false;
        if (tz === 'UTC' || tz === 'GMT' || tz.startsWith('Etc/')) return false;
        return (
            tz.startsWith('Europe/') ||
            tz.startsWith('Australia/') ||
            tz.startsWith('Africa/') ||
            tz.startsWith('Asia/') ||
            tz.startsWith('Canada/') ||
            tz.startsWith('America/') ||
            tz.startsWith('Pacific/') ||
            tz.startsWith('Atlantic/') ||
            tz.startsWith('Indian/')
        );
    }

    function parseStrictUnitToken(val) {
        if (val === null || val === undefined) return null;
        const u = String(val).trim().toLowerCase();
        if (!u) return null;
        if (u === 'in' || u === 'inch' || u === 'inches' || u === '"') return 'in';
        if (u === 'cm' || u === 'centimeter' || u === 'centimeters') return 'cm';
        if (u === 'mm' || u === 'millimeter' || u === 'millimeters') return 'mm';
        if (u === 'pt' || u === 'point' || u === 'points') return 'pt';
        if (u === 'px' || u === 'pixel' || u === 'pixels') return 'px';
        return null;
    }

    const UnitConversionService = {
        PRESETS: PRESETS,
        DPI_PRESETS: DPI_PRESETS,
        UNIT_LABELS: UNIT_LABELS,
        STORAGE_KEY: STORAGE_KEY,
        PAPER_SIZE_STORAGE_KEY: PAPER_SIZE_STORAGE_KEY,

        normalizeUnit: function(unit) {
            if (!unit) return 'in';
            const u = String(unit).toLowerCase().trim();
            if (u === 'inch' || u === 'inches' || u === 'in' || u === '"') return 'in';
            if (u === 'cm' || u === 'centimeter' || u === 'centimeters') return 'cm';
            if (u === 'mm' || u === 'millimeter' || u === 'millimeters') return 'mm';
            if (u === 'pt' || u === 'point' || u === 'points') return 'pt';
            if (u === 'px' || u === 'pixel' || u === 'pixels') return 'px';
            return 'in';
        },

        getSavedUnit: function() {
            try {
                const saved = localStorage.getItem(STORAGE_KEY);
                if (saved && saved.trim()) return this.normalizeUnit(saved);
            } catch (_) {}
            return null;
        },

        getUrlOverrides: function() {
            const result = { paperSize: null, unit: null };
            try {
                if (typeof window === 'undefined' || !window.location || !window.location.search) {
                    return result;
                }
                const params = new URLSearchParams(window.location.search);
                const rawSize = params.get('size') || params.get('paper');
                if (rawSize) {
                    const normSize = this.normalizePaperSizePreference(rawSize);
                    if (normSize && normSize !== 'auto') {
                        result.paperSize = normSize;
                    }
                }
                const rawUnit = params.get('unit') || params.get('units');
                if (rawUnit) {
                    const normUnit = parseStrictUnitToken(rawUnit);
                    if (normUnit) {
                        result.unit = normUnit;
                    }
                }
            } catch (_) {}
            return result;
        },

        detectRegionalUnit: function() {
            try {
                const locales = getCandidateLocales();
                const tz = (typeof Intl !== 'undefined' && Intl.DateTimeFormat)
                    ? (Intl.DateTimeFormat().resolvedOptions().timeZone || '')
                    : '';

                let firstRegion = null;
                let hasUsLocale = false;
                for (let i = 0; i < locales.length; i++) {
                    const loc = locales[i];
                    const region = extractLocaleRegion(loc);
                    if (region && !firstRegion) firstRegion = region;
                    if (loc === 'en-us' || region === 'us') {
                        hasUsLocale = true;
                        break;
                    }
                }

                if (isExplicitNonUsTimezone(tz)) {
                    return 'cm';
                }

                if (hasUsLocale) {
                    return 'in';
                }

                if (isUsTimezone(tz) && (!firstRegion || firstRegion === 'us')) {
                    return 'in';
                }

                return 'cm';
            } catch (_) {
                return 'cm';
            }
        },

        getActiveUnit: function() {
            if (typeof state !== 'undefined' && state && state._userExplicitRulerUnit) {
                if (state.unit) return this.normalizeUnit(state.unit);
                if (state.rulerUnit) return this.normalizeUnit(state.rulerUnit);
            }
            const urlOverrides = this.getUrlOverrides();
            if (urlOverrides.unit) return urlOverrides.unit;
            const saved = this.getSavedUnit();
            if (saved) return saved;
            return this.detectRegionalUnit();
        },

        setActiveUnit: function(unit, opts) {
            const options = opts || {};
            const normalized = this.normalizeUnit(unit || 'cm');
            if (options.persist !== false) {
                try { localStorage.setItem(STORAGE_KEY, normalized); } catch (_) {}
            }
            if (typeof state !== 'undefined' && state) {
                state.unit = normalized;
                state.rulerUnit = normalized;
                state._userExplicitRulerUnit = true;
            }
            if (typeof window.syncRulers === 'function') {
                try { window.syncRulers(); } catch (_) {}
            }
            if (window.DimensionControlService && typeof window.DimensionControlService.sync === 'function') {
                try { window.DimensionControlService.sync(null, true); } catch (_) {}
            }
            try {
                window.dispatchEvent(new CustomEvent('op:unit-changed', { detail: { unit: normalized } }));
            } catch (_) {}
            if (options.recordHistory === true && typeof window.pushHistory === 'function') {
                try { window.pushHistory(); } catch (_) {}
            }
            return normalized;
        },

        getStepForUnit: function(unit, isShift) {
            const u = this.normalizeUnit(unit || this.getActiveUnit());
            switch (u) {
                case 'in': return isShift ? 0.25 : 0.05;
                case 'cm': return isShift ? 0.5 : 0.1;
                case 'mm': return isShift ? 5.0 : 1.0;
                case 'pt': return isShift ? 6.0 : 1.0;
                case 'px':
                default: return isShift ? 10.0 : 1.0;
            }
        },

        toPixels: function(val, unit, dpi = 96) {
            const num = parseFloat(val) || 0;
            const d = parseFloat(dpi) || 96;
            const u = this.normalizeUnit(unit);
            switch (u) {
                case 'in':
                    return Math.round(num * d);
                case 'cm':
                    return Math.round((num / 2.54) * d);
                case 'mm':
                    return Math.round((num / 25.4) * d);
                case 'pt':
                    return Math.round((num / 72) * d);
                case 'px':
                default:
                    return Math.round(num);
            }
        },

        fromPixels: function(px, unit, dpi = 96) {
            const num = parseFloat(px) || 0;
            const d = parseFloat(dpi) || 96;
            const u = this.normalizeUnit(unit);
            switch (u) {
                case 'in':
                    return num / d;
                case 'cm':
                    return (num / d) * 2.54;
                case 'mm':
                    return (num / d) * 25.4;
                case 'pt':
                    return (num / d) * 72;
                case 'px':
                default:
                    return num;
            }
        },

        convert: function(val, fromUnit, toUnit, dpi = 96) {
            const from = this.normalizeUnit(fromUnit);
            const to = this.normalizeUnit(toUnit);
            const num = parseFloat(val) || 0;
            if (from === to) return num;

            if (from === 'px') {
                return this.fromPixels(num, to, dpi);
            }
            if (to === 'px') {
                return this.toPixels(num, from, dpi);
            }

            // Physical to physical conversion
            let inVal = num;
            if (from === 'cm') inVal = num / 2.54;
            else if (from === 'mm') inVal = num / 25.4;
            else if (from === 'pt') inVal = num / 72;

            if (to === 'in') return inVal;
            if (to === 'cm') return inVal * 2.54;
            if (to === 'mm') return inVal * 25.4;
            if (to === 'pt') return inVal * 72;

            return num;
        },

        formatValue: function(val, unit) {
            const num = parseFloat(val) || 0;
            const u = this.normalizeUnit(unit);
            if (u === 'in' || u === 'cm') {
                return parseFloat(num.toFixed(2));
            }
            if (u === 'mm' || u === 'pt') {
                return parseFloat(num.toFixed(1));
            }
            return Math.round(num);
        },

        normalizePaperSizePreference: function(val) {
            if (val === null || val === undefined) return 'auto';
            const raw = String(val).trim();
            if (!raw || raw.toLowerCase() === 'auto') return 'auto';
            const compact = raw.toLowerCase().replace(/[\s_#-]+/g, '');
            const key = Object.keys(PRESETS).find(k => k.toLowerCase() === compact);
            return key || 'auto';
        },

        detectRegionalPaperSize: function() {
            try {
                const locales = getCandidateLocales();
                const tz = (typeof Intl !== 'undefined' && Intl.DateTimeFormat)
                    ? (Intl.DateTimeFormat().resolvedOptions().timeZone || '')
                    : '';

                let isLetter = false;
                let localeHasRegion = false;

                for (let i = 0; i < locales.length; i++) {
                    const loc = locales[i];
                    const region = extractLocaleRegion(loc);
                    if (region) localeHasRegion = true;
                    if (LETTER_EXACT_LOCALES.has(loc) || (region && LETTER_COUNTRY_CODES.has(region))) {
                        isLetter = true;
                        break;
                    }
                    // If the primary locale specifies a non-Letter country, stop searching fallback locales
                    if (region) break;
                }

                // When Linux/generic browsers report bare 'en' (no country subtag), treat unambiguous Letter timezones as positive signal
                if (!isLetter && !localeHasRegion && (isUsTimezone(tz) || isOtherLetterTimezone(tz))) {
                    isLetter = true;
                }

                // Explicitly non-Letter timezones override en-US browser language in UK/EU/AU/AF/Asia (except Philippines)
                if (tz.startsWith('Europe/') || tz.startsWith('Australia/') || tz.startsWith('Africa/') || (tz.startsWith('Asia/') && tz !== 'Asia/Manila')) {
                    isLetter = false;
                }

                return isLetter ? 'Letter' : 'A4';
            } catch (_) {
                return 'A4';
            }
        },

        getSavedPaperSizePreference: function() {
            let raw = null;
            try { raw = localStorage.getItem(PAPER_SIZE_STORAGE_KEY); } catch (_) {}
            return this.normalizePaperSizePreference(raw);
        },

        getDefaultPaperSize: function() {
            const urlOverrides = this.getUrlOverrides();
            if (urlOverrides.paperSize) return urlOverrides.paperSize;
            const pref = this.getSavedPaperSizePreference();
            if (pref !== 'auto') return pref;
            return this.detectRegionalPaperSize();
        },

        setDefaultPaperSize: function(pref) {
            const normalized = this.normalizePaperSizePreference(pref);
            try { localStorage.setItem(PAPER_SIZE_STORAGE_KEY, normalized); } catch (_) {}
            try {
                if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
                    window.dispatchEvent(new CustomEvent('op:default-paper-size-changed', {
                        detail: { preference: normalized, resolved: this.getDefaultPaperSize() }
                    }));
                }
            } catch (_) {}
            return normalized;
        },

        getPresetDimensions: function(formatKey, unit = 'in', dpi = 96) {
            const u = this.normalizeUnit(unit);
            const d = parseFloat(dpi) || 96;
            
            // Normalize key lookup
            const key = Object.keys(PRESETS).find(k => k.toLowerCase() === String(formatKey || '').toLowerCase()) || 'A4';
            const preset = PRESETS[key];

            let widthVal = 0;
            let heightVal = 0;

            if (u === 'in') {
                widthVal = preset.widthIn;
                heightVal = preset.heightIn;
            } else if (u === 'mm') {
                widthVal = preset.widthMm;
                heightVal = preset.heightMm;
            } else if (u === 'cm') {
                widthVal = preset.widthMm / 10;
                heightVal = preset.heightMm / 10;
            } else if (u === 'pt') {
                widthVal = preset.widthIn * 72;
                heightVal = preset.heightIn * 72;
            } else { // px
                widthVal = this.toPixels(preset.widthIn, 'in', d);
                heightVal = this.toPixels(preset.heightIn, 'in', d);
            }

            const widthPx = this.toPixels(widthVal, u, d);
            const heightPx = this.toPixels(heightVal, u, d);

            return {
                key: key,
                name: preset.name,
                unit: u,
                dpi: d,
                width: this.formatValue(widthVal, u),
                height: this.formatValue(heightVal, u),
                widthPx: widthPx,
                heightPx: heightPx
            };
        },

        detectFormat: function(w, h, dpi = 96) {
            const width = parseFloat(w) || 0;
            const height = parseFloat(h) || 0;
            if (!width || !height) return 'A4';

            if (Math.abs(width - height) <= 10) return 'Square';

            const shortEdge = Math.min(width, height);
            const longEdge = Math.max(width, height);

            const activeDpi = parseFloat(dpi) || 96;
            const dList = Array.from(new Set([activeDpi, 96, 140, 300, 150, 72]));
            for (const d of dList) {
                const tol = Math.max(16, d * 0.08);
                for (const key in PRESETS) {
                    const p = this.getPresetDimensions(key, 'px', d);
                    const pShort = Math.min(p.widthPx, p.heightPx);
                    const pLong = Math.max(p.widthPx, p.heightPx);
                    if (Math.abs(shortEdge - pShort) <= tol && Math.abs(longEdge - pLong) <= tol) {
                        return key;
                    }
                }
            }

            const shortIn = shortEdge / activeDpi;
            const longIn = longEdge / activeDpi;

            if (Math.abs(shortIn - 16.54) <= 0.6 && Math.abs(longIn - 23.39) <= 0.6) return 'A2';
            if (Math.abs(shortIn - 11.69) <= 0.6 && Math.abs(longIn - 16.54) <= 0.6) return 'A3';
            if (Math.abs(shortIn - 11.0) <= 0.6 && Math.abs(longIn - 17.0) <= 0.6) return 'Tabloid';
            if (Math.abs(shortIn - 9.02) <= 0.5 && Math.abs(longIn - 12.76) <= 0.5) return 'C4';
            if (Math.abs(shortIn - 8.5) <= 0.6 && Math.abs(longIn - 14.0) <= 0.6) return 'Legal';
            if (Math.abs(shortIn - 8.5) <= 0.6 && Math.abs(longIn - 11.0) <= 0.6) return 'Letter';
            if (Math.abs(shortIn - 8.27) <= 0.6 && Math.abs(longIn - 11.69) <= 0.6) return 'A4';
            if (Math.abs(shortIn - 6.38) <= 0.4 && Math.abs(longIn - 9.02) <= 0.4) return 'C5';
            if (Math.abs(shortIn - 5.83) <= 0.5 && Math.abs(longIn - 8.27) <= 0.5) return 'A5';
            if (Math.abs(shortIn - 4.49) <= 0.3 && Math.abs(longIn - 6.38) <= 0.3) return 'C6';
            if (Math.abs(shortIn - 4.33) <= 0.25 && Math.abs(longIn - 8.66) <= 0.3) return 'DL';
            if (Math.abs(shortIn - 4.125) <= 0.25 && Math.abs(longIn - 9.5) <= 0.3) return 'US10';
            if (shortIn <= 2.8 && longIn <= 4.2) return 'BusinessCard';

            return 'Custom';
        }
    };

    window.UnitConversionService = UnitConversionService;
    window.setActiveMeasurementUnit = function(unit, opts) {
        return UnitConversionService.setActiveUnit(unit, opts);
    };
    window.getActiveMeasurementUnit = function() {
        return UnitConversionService.getActiveUnit();
    };
})();
