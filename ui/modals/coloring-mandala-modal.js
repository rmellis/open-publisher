// OpenPublisher - Coloring Book Page Converter & Stained Glass / Mandala Studio (v5.34.6)
// Two-mode 100% offline creative studio:
//   Mode A: Photo / Artwork to Coloring Book Page Converter (Clean Outlines, Bold Kids, Pencil Sketch, Stained Glass Mosaic)
//   Mode B: Parametric Stained Glass & Mandala Generator (Pure Vector SVG with 5 symmetrical styles)
// Complete with sample illustrations, Before/After compare, Download PNG/SVG, .opub persistence & double-click re-editing.

(function (window) {
    'use strict';

    const OVERLAY_ID = 'op-coloring-mandala-modal';

    function tr(str, params) {
        if (window.OPI18n && typeof window.OPI18n.t === 'function') {
            return window.OPI18n.t(str, params);
        }
        if (Array.isArray(params) && params.length) {
            return String(str).replace(/\{(\d+)\}/g, (_, idx) => {
                const v = params[parseInt(idx, 10)];
                return v !== undefined && v !== null ? String(v) : '';
            });
        }
        return str;
    }

    function escapeXml(str) {
        return String(str == null ? '' : str).replace(/[&<>"']/g, (ch) => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        }[ch]));
    }

    function clamp(v, lo, hi) {
        const n = parseFloat(v);
        if (!Number.isFinite(n)) return lo;
        return Math.max(lo, Math.min(hi, n));
    }

    function fmt(n, digits) {
        return Number(n || 0).toFixed(digits != null ? digits : 2);
    }

    function normalizeHexColor(raw, fallback) {
        const fb = fallback || '#111827';
        if (!raw) return fb;
        const s = String(raw).trim();
        if (s.toLowerCase() === 'none' || s.toLowerCase() === 'transparent') return 'none';
        if (/^#[0-9a-f]{6}$/i.test(s)) return s;
        if (/^#[0-9a-f]{3}$/i.test(s)) {
            return '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
        }
        const m = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
        if (m) {
            return '#' + [m[1], m[2], m[3]]
                .map(v => Math.max(0, Math.min(255, parseInt(v, 10) || 0)).toString(16).padStart(2, '0'))
                .join('');
        }
        return fb;
    }

    function hexToRgb(hex) {
        const clean = normalizeHexColor(hex, '#111827').replace('#', '');
        return {
            r: parseInt(clean.slice(0, 2), 16) || 17,
            g: parseInt(clean.slice(2, 4), 16) || 24,
            b: parseInt(clean.slice(4, 6), 16) || 39
        };
    }

    function mulberry32(seed) {
        let a = (parseInt(seed, 10) || 1) >>> 0;
        return function () {
            a |= 0;
            a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    // =========================================================================
    // 1. BUILT-IN SAMPLE ILLUSTRATIONS (4 CRISP LOCAL VECTOR DATA URIS)
    // =========================================================================
    function encodeSvgUri(svg) {
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }

    const SAMPLE_CATEGORIES = [
        { id: 'all', getName: () => tr('All') },
        { id: 'animals', getName: () => tr('Animals') },
        { id: 'nature', getName: () => tr('Nature') },
        { id: 'fantasy', getName: () => tr('Fantasy') },
        { id: 'seasonal', getName: () => tr('Seasonal') }
    ];

    const SAMPLE_ILLUSTRATIONS = [
        // --- ANIMALS ---
        {
            id: 'owl',
            category: 'animals',
            getName: () => tr('Cute Owl'),
            icon: 'fa-feather-alt',
            svg: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
                <rect width="640" height="640" fill="#dbeafe"/>
                <path d="M545 72 A54 54 0 1 0 545 158 A44 44 0 1 1 545 72 Z" fill="#fef08a" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <g fill="#facc15" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round">
                    <polygon points="120,86 128,108 152,108 132,122 140,144 120,130 100,144 108,122 88,108 112,108"/>
                    <polygon points="240,56 245,70 260,70 248,79 253,93 240,84 227,93 232,79 220,70 235,70"/>
                    <polygon points="410,64 415,78 430,78 418,87 423,101 410,92 397,101 402,87 390,78 405,78"/>
                </g>
                <path d="M36 474 Q220 432 420 460 Q540 478 608 448 L608 492 Q470 520 320 496 Q160 474 36 512 Z" fill="#78350f" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <ellipse cx="110" cy="442" rx="38" ry="18" transform="rotate(-24 110 442)" fill="#22c55e" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="152" cy="496" rx="34" ry="16" transform="rotate(28 152 496)" fill="#16a34a" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="525" cy="436" rx="40" ry="18" transform="rotate(18 525 436)" fill="#22c55e" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="486" cy="500" rx="34" ry="16" transform="rotate(-22 486 500)" fill="#16a34a" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="320" cy="318" rx="146" ry="166" fill="#92400e" stroke="#1e293b" stroke-width="4.5"/>
                <path d="M210 194 L182 126 L262 162 Z" fill="#78350f" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <path d="M430 194 L458 126 L378 162 Z" fill="#78350f" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <ellipse cx="188" cy="338" rx="48" ry="96" transform="rotate(14 188 338)" fill="#78350f" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="452" cy="338" rx="48" ry="96" transform="rotate(-14 452 338)" fill="#78350f" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="320" cy="370" rx="92" ry="96" fill="#fde68a" stroke="#1e293b" stroke-width="4.5"/>
                <g fill="none" stroke="#1e293b" stroke-width="5" stroke-linecap="round">
                    <path d="M256 340 Q276 364 296 340"/><path d="M300 340 Q320 364 340 340"/><path d="M344 340 Q364 364 384 340"/>
                    <path d="M270 384 Q290 408 310 384"/><path d="M330 384 Q350 408 370 384"/>
                    <path d="M294 426 Q320 450 346 426"/>
                </g>
                <circle cx="264" cy="248" r="56" fill="#fef3c7" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="376" cy="248" r="56" fill="#fef3c7" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="264" cy="248" r="38" fill="#ffffff" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="376" cy="248" r="38" fill="#ffffff" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="268" cy="248" r="20" fill="#1e293b"/>
                <circle cx="372" cy="248" r="20" fill="#1e293b"/>
                <circle cx="276" cy="238" r="7" fill="#ffffff"/>
                <circle cx="380" cy="238" r="7" fill="#ffffff"/>
                <polygon points="320,262 296,298 320,316 344,298" fill="#f59e0b" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <ellipse cx="272" cy="468" rx="22" ry="14" fill="#f59e0b" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="368" cy="468" rx="22" ry="14" fill="#f59e0b" stroke="#1e293b" stroke-width="4.5"/>
            </svg>`
        },
        {
            id: 'dinosaur',
            category: 'animals',
            getName: () => tr('Friendly Dinosaur'),
            icon: 'fa-dragon',
            svg: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
                <rect width="640" height="640" fill="#e0f2fe"/>
                <g fill="#ffffff" stroke="#1e293b" stroke-width="4.5">
                    <ellipse cx="145" cy="96" rx="54" ry="26"/><ellipse cx="188" cy="102" rx="38" ry="20"/><ellipse cx="106" cy="106" rx="36" ry="20"/>
                    <ellipse cx="475" cy="86" rx="48" ry="22"/><ellipse cx="515" cy="94" rx="34" ry="18"/>
                </g>
                <polygon points="410,460 510,200 620,460" fill="#78350f" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <path d="M472 296 Q492 318 510 292 Q528 322 548 296 L510 200 Z" fill="#dc2626" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <g stroke="#1e293b" stroke-width="4.5">
                    <circle cx="512" cy="158" r="28" fill="#cbd5e1"/><circle cx="546" cy="128" r="34" fill="#e2e8f0"/><circle cx="484" cy="136" r="22" fill="#cbd5e1"/>
                </g>
                <path d="M0 462 Q180 430 360 458 Q510 478 640 442 L640 640 L0 640 Z" fill="#86efac" stroke="#1e293b" stroke-width="4.5"/>
                <rect x="64" y="254" width="28" height="222" rx="10" fill="#92400e" stroke="#1e293b" stroke-width="4.5"/>
                <g fill="#16a34a" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round">
                    <path d="M78 260 Q14 218 16 268 Q52 276 78 260 Z"/>
                    <path d="M78 260 Q28 168 80 184 Q96 226 78 260 Z"/>
                    <path d="M78 260 Q144 176 164 224 Q124 258 78 260 Z"/>
                    <path d="M78 260 Q158 242 152 290 Q114 282 78 260 Z"/>
                </g>
                <path d="M366 420 Q470 426 520 388 Q466 476 350 472 Z" fill="#22c55e" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <ellipse cx="298" cy="410" rx="112" ry="76" fill="#22c55e" stroke="#1e293b" stroke-width="4.5"/>
                <path d="M214 398 Q206 250 236 168 Q266 156 276 196 Q254 274 268 386 Z" fill="#22c55e" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <ellipse cx="218" cy="166" rx="54" ry="38" fill="#22c55e" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="296" cy="436" rx="74" ry="38" fill="#fde047" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="344" cy="376" r="18" fill="#15803d" stroke="#1e293b" stroke-width="4"/><circle cx="294" cy="356" r="14" fill="#15803d" stroke="#1e293b" stroke-width="4"/><circle cx="378" cy="404" r="12" fill="#15803d" stroke="#1e293b" stroke-width="4"/>
                <rect x="220" y="454" width="44" height="92" rx="16" fill="#16a34a" stroke="#1e293b" stroke-width="4.5"/>
                <rect x="334" y="454" width="44" height="92" rx="16" fill="#16a34a" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="204" cy="154" r="14" fill="#ffffff" stroke="#1e293b" stroke-width="4"/><circle cx="200" cy="154" r="7" fill="#1e293b"/>
                <path d="M174 178 Q202 198 232 178" fill="none" stroke="#1e293b" stroke-width="5.5" stroke-linecap="round"/>
                <g fill="#15803d" stroke="#1e293b" stroke-width="4" stroke-linejoin="round">
                    <path d="M126 560 Q146 508 164 560 Z"/><path d="M150 560 Q176 522 192 560 Z"/>
                    <path d="M462 566 Q486 506 508 566 Z"/><path d="M492 566 Q518 524 538 566 Z"/>
                </g>
            </svg>`
        },
        {
            id: 'cat',
            category: 'animals',
            getName: () => tr('Playful Cat'),
            icon: 'fa-cat',
            svg: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
                <rect width="640" height="640" fill="#fef9c3"/>
                <rect x="52" y="46" width="536" height="396" rx="14" fill="#dbeafe" stroke="#1e293b" stroke-width="10"/>
                <line x1="320" y1="46" x2="320" y2="442" stroke="#1e293b" stroke-width="8"/>
                <line x1="52" y1="244" x2="588" y2="244" stroke="#1e293b" stroke-width="8"/>
                <rect x="24" y="442" width="592" height="44" rx="10" fill="#92400e" stroke="#1e293b" stroke-width="4.5"/>
                <rect x="24" y="486" width="592" height="154" fill="#fde68a"/>
                <path d="M372 418 Q490 426 504 334 Q514 274 470 286 Q442 296 462 346 Q468 386 382 384 Z" fill="#f97316" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <ellipse cx="292" cy="368" rx="94" ry="104" fill="#fb923c" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="292" cy="388" rx="54" ry="64" fill="#fff7ed" stroke="#1e293b" stroke-width="4.5"/>
                <polygon points="214,220 198,124 274,174" fill="#f97316" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <polygon points="370,220 386,124 310,174" fill="#f97316" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <polygon points="222,202 214,148 258,178" fill="#fda4af" stroke="#1e293b" stroke-width="4" stroke-linejoin="round"/>
                <polygon points="362,202 370,148 326,178" fill="#fda4af" stroke="#1e293b" stroke-width="4" stroke-linejoin="round"/>
                <circle cx="292" cy="236" r="88" fill="#fb923c" stroke="#1e293b" stroke-width="4.5"/>
                <g fill="#c2410c" stroke="#1e293b" stroke-width="3.5" stroke-linejoin="round">
                    <path d="M276 150 L292 184 L308 150 Z"/><path d="M250 158 L266 188 L276 156 Z"/><path d="M310 156 L320 188 L336 158 Z"/>
                </g>
                <circle cx="256" cy="230" r="22" fill="#ffffff" stroke="#1e293b" stroke-width="4.5"/><circle cx="328" cy="230" r="22" fill="#ffffff" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="260" cy="230" r="12" fill="#1e293b"/><circle cx="324" cy="230" r="12" fill="#1e293b"/>
                <polygon points="292,254 278,242 306,242" fill="#f43f5e" stroke="#1e293b" stroke-width="3.5" stroke-linejoin="round"/>
                <path d="M292 254 Q278 274 264 264 M292 254 Q306 274 320 264" fill="none" stroke="#1e293b" stroke-width="5" stroke-linecap="round"/>
                <g stroke="#1e293b" stroke-width="4" stroke-linecap="round">
                    <line x1="176" y1="234" x2="230" y2="244"/><line x1="172" y1="256" x2="228" y2="256"/><line x1="180" y1="278" x2="232" y2="268"/>
                    <line x1="408" y1="234" x2="354" y2="244"/><line x1="412" y1="256" x2="356" y2="256"/><line x1="404" y1="278" x2="352" y2="268"/>
                </g>
                <rect x="224" y="302" width="136" height="22" rx="10" fill="#dc2626" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="292" cy="332" r="14" fill="#facc15" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="254" cy="452" rx="28" ry="20" fill="#fff7ed" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="330" cy="452" rx="28" ry="20" fill="#fff7ed" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="486" cy="534" r="56" fill="#0d9488" stroke="#1e293b" stroke-width="4.5"/>
                <g fill="none" stroke="#1e293b" stroke-width="4.5">
                    <path d="M442 504 Q486 522 532 504"/><path d="M432 534 Q486 554 540 534"/><path d="M446 566 Q490 546 530 564"/>
                    <path d="M474 480 Q494 532 470 586"/>
                </g>
                <path d="M436 556 Q370 582 320 554 Q268 530 206 566" fill="none" stroke="#1e293b" stroke-width="7" stroke-linecap="round"/>
            </svg>`
        },
        {
            id: 'puppy',
            category: 'animals',
            getName: () => tr('Happy Puppy'),
            icon: 'fa-dog',
            svg: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
                <rect width="640" height="640" fill="#dbeafe"/>
                <circle cx="534" cy="98" r="46" fill="#fde047" stroke="#1e293b" stroke-width="4.5"/>
                <path d="M0 446 Q170 416 340 440 Q500 462 640 426 L640 640 L0 640 Z" fill="#86efac" stroke="#1e293b" stroke-width="4.5"/>
                <rect x="378" y="256" width="214" height="202" fill="#fde68a" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <polygon points="348,266 485,154 622,266" fill="#dc2626" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <path d="M438 458 L438 346 Q485 304 532 346 L532 458 Z" fill="#451a03" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <path d="M138 410 Q86 382 104 334 Q134 348 162 396 Z" fill="#b45309" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <ellipse cx="242" cy="402" rx="92" ry="86" fill="#d97706" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="242" cy="416" rx="52" ry="56" fill="#fef3c7" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="144" cy="264" rx="40" ry="78" transform="rotate(18 144 264)" fill="#78350f" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="338" cy="264" rx="40" ry="78" transform="rotate(-18 338 264)" fill="#78350f" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="242" cy="242" r="88" fill="#d97706" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="204" cy="226" rx="34" ry="30" fill="#78350f" stroke="#1e293b" stroke-width="4"/>
                <ellipse cx="242" cy="274" rx="48" ry="36" fill="#fef3c7" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="208" cy="224" r="18" fill="#ffffff" stroke="#1e293b" stroke-width="4"/><circle cx="276" cy="224" r="18" fill="#ffffff" stroke="#1e293b" stroke-width="4"/>
                <circle cx="210" cy="224" r="9" fill="#1e293b"/><circle cx="274" cy="224" r="9" fill="#1e293b"/>
                <ellipse cx="242" cy="256" rx="20" ry="14" fill="#1e293b"/>
                <path d="M242 270 Q226 292 212 280 M242 270 Q258 292 272 280" fill="none" stroke="#1e293b" stroke-width="5" stroke-linecap="round"/>
                <ellipse cx="242" cy="296" rx="14" ry="18" fill="#f43f5e" stroke="#1e293b" stroke-width="4"/>
                <rect x="174" y="318" width="136" height="22" rx="10" fill="#2563eb" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="242" cy="348" r="13" fill="#facc15" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="198" cy="474" rx="30" ry="20" fill="#fef3c7" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="286" cy="474" rx="30" ry="20" fill="#fef3c7" stroke="#1e293b" stroke-width="4.5"/>
                <g fill="#fff7ed" stroke="#1e293b" stroke-width="4.5">
                    <circle cx="348" cy="528" r="20"/><circle cx="348" cy="560" r="20"/>
                    <circle cx="470" cy="528" r="20"/><circle cx="470" cy="560" r="20"/>
                    <rect x="348" y="528" width="122" height="32" rx="14"/>
                </g>
                <g fill="#78350f" stroke="#1e293b" stroke-width="3.5">
                    <ellipse cx="110" cy="554" rx="18" ry="14"/>
                    <circle cx="92" cy="534" r="7"/><circle cx="106" cy="526" r="7"/><circle cx="122" cy="530" r="7"/>
                </g>
            </svg>`
        },
        {
            id: 'turtle',
            category: 'animals',
            getName: () => tr('Sea Turtle'),
            icon: 'fa-water',
            svg: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
                <rect width="640" height="640" fill="#cffafe"/>
                <path d="M0 536 Q180 508 360 534 Q520 556 640 520 L640 640 L0 640 Z" fill="#fde68a" stroke="#1e293b" stroke-width="4.5"/>
                <g fill="#16a34a" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round">
                    <path d="M58 552 Q30 462 72 396 Q98 468 78 552 Z"/>
                    <path d="M108 556 Q132 480 96 420 Q76 488 92 556 Z"/>
                    <path d="M538 548 Q514 456 558 386 Q584 460 560 548 Z"/>
                    <path d="M584 544 Q612 478 584 428 Q560 484 570 544 Z"/>
                </g>
                <path d="M424 552 L424 476 Q396 456 410 434 Q430 444 438 470 L452 426 Q476 426 468 468 Q494 452 502 474 Q482 496 466 510 L466 552 Z" fill="#f43f5e" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <g fill="#ffffff" stroke="#1e293b" stroke-width="4.5">
                    <circle cx="164" cy="140" r="22"/><circle cx="212" cy="102" r="14"/><circle cx="126" cy="196" r="12"/>
                    <circle cx="512" cy="158" r="20"/><circle cx="478" cy="112" r="13"/>
                </g>
                <g transform="rotate(-14 320 300)">
                    <ellipse cx="220" cy="212" rx="46" ry="96" transform="rotate(-42 220 212)" fill="#22c55e" stroke="#1e293b" stroke-width="4.5"/>
                    <ellipse cx="420" cy="212" rx="46" ry="96" transform="rotate(42 420 212)" fill="#22c55e" stroke="#1e293b" stroke-width="4.5"/>
                    <ellipse cx="238" cy="408" rx="34" ry="64" transform="rotate(34 238 408)" fill="#16a34a" stroke="#1e293b" stroke-width="4.5"/>
                    <ellipse cx="402" cy="408" rx="34" ry="64" transform="rotate(-34 402 408)" fill="#16a34a" stroke="#1e293b" stroke-width="4.5"/>
                    <ellipse cx="320" cy="144" rx="52" ry="56" fill="#22c55e" stroke="#1e293b" stroke-width="4.5"/>
                    <circle cx="298" cy="130" r="13" fill="#ffffff" stroke="#1e293b" stroke-width="4"/><circle cx="342" cy="130" r="13" fill="#ffffff" stroke="#1e293b" stroke-width="4"/>
                    <circle cx="298" cy="130" r="7" fill="#1e293b"/><circle cx="342" cy="130" r="7" fill="#1e293b"/>
                    <path d="M298 156 Q320 172 342 156" fill="none" stroke="#1e293b" stroke-width="5" stroke-linecap="round"/>
                    <ellipse cx="320" cy="310" rx="116" ry="136" fill="#15803d" stroke="#1e293b" stroke-width="4.5"/>
                    <ellipse cx="320" cy="310" rx="92" ry="112" fill="#84cc16" stroke="#1e293b" stroke-width="4.5"/>
                    <polygon points="320,236 364,272 364,348 320,384 276,348 276,272" fill="#16a34a" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                    <line x1="320" y1="198" x2="320" y2="236" stroke="#1e293b" stroke-width="6"/>
                    <line x1="320" y1="384" x2="320" y2="422" stroke="#1e293b" stroke-width="6"/>
                    <line x1="276" y1="272" x2="232" y2="256" stroke="#1e293b" stroke-width="6"/>
                    <line x1="364" y1="272" x2="408" y2="256" stroke="#1e293b" stroke-width="6"/>
                    <line x1="276" y1="348" x2="232" y2="364" stroke="#1e293b" stroke-width="6"/>
                    <line x1="364" y1="348" x2="408" y2="364" stroke="#1e293b" stroke-width="6"/>
                </g>
            </svg>`
        },
        // --- NATURE & COZY ---
        {
            id: 'cottage',
            category: 'nature',
            getName: () => tr('Cottage Garden'),
            icon: 'fa-home',
            svg: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
                <rect width="640" height="640" fill="#e0f2fe"/>
                <circle cx="110" cy="108" r="48" fill="#fde047" stroke="#1e293b" stroke-width="4.5"/>
                <g fill="#ffffff" stroke="#1e293b" stroke-width="4.5">
                    <ellipse cx="470" cy="96" rx="54" ry="28"/><ellipse cx="516" cy="104" rx="44" ry="24"/><ellipse cx="430" cy="108" rx="38" ry="22"/>
                </g>
                <path d="M0 442 Q180 398 360 434 Q520 462 640 416 L640 640 L0 640 Z" fill="#86efac" stroke="#1e293b" stroke-width="4.5"/>
                <path d="M276 474 Q298 552 246 640 L376 640 Q346 552 362 474 Z" fill="#fed7aa" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <rect x="424" y="138" width="44" height="92" fill="#b91c1c" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <circle cx="446" cy="112" r="18" fill="#e2e8f0" stroke="#1e293b" stroke-width="4.5"/><circle cx="468" cy="84" r="24" fill="#e2e8f0" stroke="#1e293b" stroke-width="4.5"/>
                <rect x="164" y="276" width="312" height="202" fill="#fef3c7" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <polygon points="124,284 320,136 516,284" fill="#dc2626" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <path d="M282 478 L282 374 Q320 344 358 374 L358 478 Z" fill="#92400e" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <circle cx="344" cy="426" r="7" fill="#fde047" stroke="#1e293b" stroke-width="3.5"/>
                <rect x="192" y="330" width="66" height="68" rx="6" fill="#38bdf8" stroke="#1e293b" stroke-width="4.5"/>
                <line x1="225" y1="330" x2="225" y2="398" stroke="#1e293b" stroke-width="5"/>
                <line x1="192" y1="364" x2="258" y2="364" stroke="#1e293b" stroke-width="5"/>
                <rect x="382" y="330" width="66" height="68" rx="6" fill="#38bdf8" stroke="#1e293b" stroke-width="4.5"/>
                <line x1="415" y1="330" x2="415" y2="398" stroke="#1e293b" stroke-width="5"/>
                <line x1="382" y1="364" x2="448" y2="364" stroke="#1e293b" stroke-width="5"/>
                <circle cx="320" cy="236" r="28" fill="#38bdf8" stroke="#1e293b" stroke-width="4.5"/>
                <rect x="526" y="344" width="28" height="122" fill="#78350f" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="540" cy="296" r="56" fill="#16a34a" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="504" cy="316" r="38" fill="#22c55e" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="576" cy="316" r="38" fill="#22c55e" stroke="#1e293b" stroke-width="4.5"/>
                <g stroke="#1e293b" stroke-width="4">
                    <circle cx="96" cy="524" r="22" fill="#f43f5e"/><circle cx="96" cy="524" r="9" fill="#fde047"/>
                    <circle cx="164" cy="558" r="22" fill="#a855f7"/><circle cx="164" cy="558" r="9" fill="#fde047"/>
                    <circle cx="486" cy="542" r="24" fill="#f97316"/><circle cx="486" cy="542" r="10" fill="#fef08a"/>
                    <circle cx="556" cy="574" r="20" fill="#ec4899"/><circle cx="556" cy="574" r="8" fill="#fde047"/>
                </g>
            </svg>`
        },
        {
            id: 'butterfly',
            category: 'nature',
            getName: () => tr('Vintage Butterfly'),
            icon: 'fa-spa',
            svg: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
                <rect width="640" height="640" fill="#fdf4ff"/>
                <g stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round">
                    <path d="M312 288 C240 130 74 114 68 238 C64 316 154 352 296 340 Z" fill="#f97316"/>
                    <path d="M328 288 C400 130 566 114 572 238 C576 316 486 352 344 340 Z" fill="#f97316"/>
                    <path d="M308 338 C164 356 106 462 174 522 C230 572 302 512 314 398 Z" fill="#fb923c"/>
                    <path d="M332 338 C476 356 534 462 466 522 C410 572 338 512 326 398 Z" fill="#fb923c"/>
                    <ellipse cx="168" cy="236" rx="54" ry="42" transform="rotate(-18 168 236)" fill="#fde047"/>
                    <ellipse cx="472" cy="236" rx="54" ry="42" transform="rotate(18 472 236)" fill="#fde047"/>
                    <circle cx="168" cy="236" r="22" fill="#0d9488"/>
                    <circle cx="472" cy="236" r="22" fill="#0d9488"/>
                    <circle cx="222" cy="442" r="36" fill="#fef08a"/>
                    <circle cx="418" cy="442" r="36" fill="#fef08a"/>
                    <circle cx="222" cy="442" r="16" fill="#e11d48"/>
                    <circle cx="418" cy="442" r="16" fill="#e11d48"/>
                    <circle cx="118" cy="296" r="16" fill="#ffffff"/><circle cx="522" cy="296" r="16" fill="#ffffff"/>
                    <circle cx="176" cy="492" r="14" fill="#ffffff"/><circle cx="464" cy="492" r="14" fill="#ffffff"/>
                </g>
                <ellipse cx="320" cy="356" rx="22" ry="118" fill="#1e293b"/>
                <circle cx="320" cy="218" r="26" fill="#334155" stroke="#1e293b" stroke-width="4.5"/>
                <path d="M308 196 Q278 118 232 114" fill="none" stroke="#1e293b" stroke-width="8" stroke-linecap="round"/>
                <path d="M332 196 Q362 118 408 114" fill="none" stroke="#1e293b" stroke-width="8" stroke-linecap="round"/>
                <circle cx="230" cy="114" r="11" fill="#1e293b"/>
                <circle cx="410" cy="114" r="11" fill="#1e293b"/>
            </svg>`
        },
        {
            id: 'sunflower',
            category: 'nature',
            getName: () => tr('Sunflower Bouquet'),
            icon: 'fa-sun',
            svg: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
                <rect width="640" height="640" fill="#fffbeb"/>
                <rect x="0" y="534" width="640" height="106" fill="#fed7aa" stroke="#1e293b" stroke-width="4.5"/>
                <g stroke="#1e293b" stroke-width="14" stroke-linecap="round">
                    <line x1="320" y1="186" x2="320" y2="396"/>
                    <line x1="204" y1="262" x2="292" y2="398"/>
                    <line x1="438" y1="268" x2="348" y2="398"/>
                </g>
                <g stroke="#15803d" stroke-width="7" stroke-linecap="round">
                    <line x1="320" y1="186" x2="320" y2="396"/>
                    <line x1="204" y1="262" x2="292" y2="398"/>
                    <line x1="438" y1="268" x2="348" y2="398"/>
                </g>
                <ellipse cx="196" cy="364" rx="52" ry="26" transform="rotate(24 196 364)" fill="#22c55e" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="446" cy="368" rx="52" ry="26" transform="rotate(-24 446 368)" fill="#22c55e" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="268" cy="316" rx="40" ry="20" transform="rotate(-32 268 316)" fill="#16a34a" stroke="#1e293b" stroke-width="4.5"/>
                <g fill="#facc15" stroke="#1e293b" stroke-width="4.5">
                    <ellipse cx="320" cy="108" rx="22" ry="44"/><ellipse cx="320" cy="264" rx="22" ry="44"/>
                    <ellipse cx="242" cy="186" rx="44" ry="22"/><ellipse cx="398" cy="186" rx="44" ry="22"/>
                    <ellipse cx="264" cy="130" rx="22" ry="42" transform="rotate(-45 264 130)"/>
                    <ellipse cx="376" cy="130" rx="22" ry="42" transform="rotate(45 376 130)"/>
                    <ellipse cx="264" cy="242" rx="22" ry="42" transform="rotate(45 264 242)"/>
                    <ellipse cx="376" cy="242" rx="22" ry="42" transform="rotate(-45 376 242)"/>
                </g>
                <circle cx="320" cy="186" r="54" fill="#78350f" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="320" cy="186" r="34" fill="#92400e" stroke="#1e293b" stroke-width="4"/>
                <g fill="#fde047" stroke="#1e293b" stroke-width="4.5">
                    <ellipse cx="204" cy="204" rx="18" ry="34"/><ellipse cx="204" cy="320" rx="18" ry="34"/>
                    <ellipse cx="146" cy="262" rx="34" ry="18"/><ellipse cx="262" cy="262" rx="34" ry="18"/>
                    <ellipse cx="164" cy="222" rx="18" ry="32" transform="rotate(-45 164 222)"/>
                    <ellipse cx="244" cy="222" rx="18" ry="32" transform="rotate(45 244 222)"/>
                    <ellipse cx="164" cy="302" rx="18" ry="32" transform="rotate(45 164 302)"/>
                    <ellipse cx="244" cy="302" rx="18" ry="32" transform="rotate(-45 244 302)"/>
                </g>
                <circle cx="204" cy="262" r="40" fill="#78350f" stroke="#1e293b" stroke-width="4.5"/>
                <g fill="#fde047" stroke="#1e293b" stroke-width="4.5">
                    <ellipse cx="438" cy="210" rx="18" ry="34"/><ellipse cx="438" cy="326" rx="18" ry="34"/>
                    <ellipse cx="380" cy="268" rx="34" ry="18"/><ellipse cx="496" cy="268" rx="34" ry="18"/>
                    <ellipse cx="398" cy="228" rx="18" ry="32" transform="rotate(-45 398 228)"/>
                    <ellipse cx="478" cy="228" rx="18" ry="32" transform="rotate(45 478 228)"/>
                    <ellipse cx="398" cy="308" rx="18" ry="32" transform="rotate(45 398 308)"/>
                    <ellipse cx="478" cy="308" rx="18" ry="32" transform="rotate(-45 478 308)"/>
                </g>
                <circle cx="438" cy="268" r="40" fill="#78350f" stroke="#1e293b" stroke-width="4.5"/>
                <path d="M242 396 L398 396 L422 558 Q320 584 218 558 Z" fill="#0d9488" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <rect x="234" y="382" width="172" height="24" rx="10" fill="#0f766e" stroke="#1e293b" stroke-width="4.5"/>
                <rect x="232" y="454" width="176" height="22" fill="#ccfbf1" stroke="#1e293b" stroke-width="4.5"/>
                <rect x="224" y="502" width="192" height="22" fill="#ccfbf1" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="516" cy="112" rx="12" ry="16" fill="#e0f2fe" stroke="#1e293b" stroke-width="4"/>
                <ellipse cx="530" cy="114" rx="10" ry="14" fill="#e0f2fe" stroke="#1e293b" stroke-width="4"/>
                <ellipse cx="520" cy="134" rx="22" ry="16" fill="#facc15" stroke="#1e293b" stroke-width="4.5"/>
                <rect x="514" y="118" width="8" height="32" fill="#1e293b"/>
            </svg>`
        },
        {
            id: 'mushroom',
            category: 'nature',
            getName: () => tr('Mushroom House'),
            icon: 'fa-campground',
            svg: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
                <rect width="640" height="640" fill="#ecfdf5"/>
                <path d="M0 476 Q176 446 340 468 Q500 492 640 452 L640 640 L0 640 Z" fill="#86efac" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
                <ellipse cx="298" cy="542" rx="44" ry="18" fill="#cbd5e1" stroke="#1e293b" stroke-width="5"/>
                <ellipse cx="352" cy="586" rx="52" ry="20" fill="#94a3b8" stroke="#1e293b" stroke-width="5"/>
                <path d="M186 304 Q198 486 164 512 L476 512 Q442 486 454 304 Z" fill="#fef3c7" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
                <rect x="424" y="138" width="42" height="82" rx="6" fill="#92400e" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
                <circle cx="446" cy="108" r="20" fill="#e2e8f0" stroke="#1e293b" stroke-width="5"/>
                <circle cx="470" cy="76" r="26" fill="#cbd5e1" stroke="#1e293b" stroke-width="5"/>
                <path d="M74 326 Q86 116 320 116 Q554 116 566 326 Q440 356 320 356 Q200 356 74 326 Z" fill="#dc2626" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
                <g fill="#ffffff" stroke="#1e293b" stroke-width="5">
                    <circle cx="196" cy="236" r="36"/>
                    <circle cx="324" cy="182" r="42"/>
                    <circle cx="454" cy="240" r="34"/>
                    <circle cx="272" cy="288" r="24"/>
                    <circle cx="386" cy="296" r="22"/>
                </g>
                <path d="M268 512 L268 386 Q320 340 372 386 L372 512 Z" fill="#92400e" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
                <line x1="320" y1="358" x2="320" y2="512" stroke="#1e293b" stroke-width="5" stroke-linecap="round"/>
                <circle cx="354" cy="446" r="8" fill="#facc15" stroke="#1e293b" stroke-width="4"/>
                <circle cx="222" cy="416" r="30" fill="#38bdf8" stroke="#1e293b" stroke-width="6"/>
                <circle cx="418" cy="416" r="30" fill="#38bdf8" stroke="#1e293b" stroke-width="6"/>
                <rect x="86" y="454" width="38" height="66" rx="12" fill="#fef3c7" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
                <path d="M58 462 Q105 402 152 462 Z" fill="#f97316" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
                <circle cx="105" cy="442" r="10" fill="#ffffff" stroke="#1e293b" stroke-width="4.5"/>
                <g fill="#f43f5e" stroke="#1e293b" stroke-width="4.5">
                    <circle cx="526" cy="524" r="24"/><circle cx="574" cy="552" r="21"/>
                </g>
                <circle cx="526" cy="524" r="8" fill="#fde047" stroke="#1e293b" stroke-width="2.5"/>
                <circle cx="574" cy="552" r="7" fill="#fde047" stroke="#1e293b" stroke-width="2.5"/>
            </svg>`
        },
        {
            id: 'lighthouse',
            category: 'nature',
            getName: () => tr('Lighthouse Cove'),
            icon: 'fa-broadcast-tower',
            svg: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
                <rect width="640" height="640" fill="#93c5fd"/>
                <polygon points="320,174 28,96 28,254" fill="#fef08a" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <polygon points="320,174 612,96 612,254" fill="#fef08a" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <g fill="none" stroke="#1e293b" stroke-width="7" stroke-linecap="round">
                    <path d="M110 112 Q128 96 144 114 Q160 96 178 112"/>
                    <path d="M474 96 Q492 80 508 98 Q524 80 542 96"/>
                </g>
                <rect x="0" y="470" width="640" height="170" fill="#0284c7" stroke="#1e293b" stroke-width="4.5"/>
                <path d="M0 516 Q80 492 160 516 T320 516 T480 516 T640 516 L640 554 Q560 530 480 554 T320 554 T160 554 T0 554 Z" fill="#38bdf8" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <path d="M174 494 Q244 410 320 416 Q400 410 474 494 Z" fill="#475569" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <polygon points="266,434 288,208 352,208 374,434" fill="#ffffff" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
                <polygon points="274,358 282,296 358,296 366,358" fill="#dc2626" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <polygon points="286,246 290,208 350,208 354,246" fill="#dc2626" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <rect x="272" y="192" width="96" height="18" rx="4" fill="#1e293b"/>
                <rect x="292" y="140" width="56" height="52" fill="#facc15" stroke="#1e293b" stroke-width="5"/>
                <polygon points="282,144 320,96 358,144" fill="#dc2626" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <rect x="304" y="380" width="32" height="54" rx="14" fill="#78350f" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="320" cy="326" r="14" fill="#38bdf8" stroke="#1e293b" stroke-width="4.5"/>
                <polygon points="74,480 182,480 162,512 94,512" fill="#92400e" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <polygon points="128,376 128,472 178,472" fill="#ffffff" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
                <polygon points="122,396 122,472 86,472" fill="#f97316" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <polygon points="484,488 578,488 562,516 500,516" fill="#92400e" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <polygon points="532,402 532,482 574,482" fill="#ffffff" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
            </svg>`
        },
        // --- FANTASY & SPACE ---
        {
            id: 'rocket',
            category: 'fantasy',
            getName: () => tr('Friendly Rocket'),
            icon: 'fa-rocket',
            svg: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
                <rect width="640" height="640" fill="#e0e7ff"/>
                <circle cx="122" cy="144" r="46" fill="#a855f7" stroke="#1e293b" stroke-width="5"/>
                <ellipse cx="122" cy="144" rx="82" ry="18" transform="rotate(-22 122 144)" fill="none" stroke="#1e293b" stroke-width="14"/>
                <ellipse cx="122" cy="144" rx="82" ry="18" transform="rotate(-22 122 144)" fill="none" stroke="#f59e0b" stroke-width="6"/>
                <circle cx="526" cy="482" r="54" fill="#14b8a6" stroke="#1e293b" stroke-width="5"/>
                <circle cx="508" cy="466" r="12" fill="#0f766e" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="546" cy="498" r="16" fill="#0f766e" stroke="#1e293b" stroke-width="4.5"/>
                <g fill="#facc15" stroke="#1e293b" stroke-width="5" stroke-linejoin="round">
                    <polygon points="504,100 512,122 536,122 516,136 524,158 504,144 484,158 492,136 472,122 496,122"/>
                    <polygon points="114,468 122,488 144,488 126,500 134,520 114,508 94,520 102,500 84,488 106,488"/>
                </g>
                <g transform="rotate(24 320 320)" stroke="#1e293b" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">
                    <path d="M276 474 Q320 584 364 474 Q320 512 276 474 Z" fill="#f97316"/>
                    <path d="M294 476 Q320 544 346 476 Z" fill="#fde047"/>
                    <path d="M242 356 L176 454 L256 446 Z" fill="#dc2626"/>
                    <path d="M398 356 L464 454 L384 446 Z" fill="#dc2626"/>
                    <path d="M320 96 C252 178 238 292 254 458 L386 458 C402 292 388 178 320 96 Z" fill="#ffffff"/>
                    <path d="M320 96 C284 140 266 184 258 214 L382 214 C374 184 356 140 320 96 Z" fill="#dc2626"/>
                    <rect x="252" y="424" width="136" height="36" fill="#334155"/>
                    <circle cx="320" cy="296" r="48" fill="#38bdf8"/>
                    <circle cx="320" cy="296" r="30" fill="#bae6fd" stroke-width="3.5"/>
                    <circle cx="308" cy="284" r="8" fill="#ffffff" stroke="none"/>
                </g>
            </svg>`
        },
        {
            id: 'castle',
            category: 'fantasy',
            getName: () => tr('Magical Castle'),
            icon: 'fa-chess-rook',
            svg: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
                <rect width="640" height="640" fill="#c4b5fd"/>
                <path d="M549 72 A44 44 0 1 0 549 144 A37 37 0 1 1 549 72 Z" fill="#fde047" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <g fill="#ffffff" stroke="#1e293b" stroke-width="4.5">
                    <ellipse cx="122" cy="116" rx="52" ry="24"/><ellipse cx="164" cy="124" rx="34" ry="18"/>
                </g>
                <path d="M0 508 Q180 468 320 492 Q480 518 640 478 L640 640 L0 640 Z" fill="#4ade80" stroke="#1e293b" stroke-width="4.5"/>
                <rect x="114" y="254" width="84" height="256" fill="#e2e8f0" stroke="#1e293b" stroke-width="5"/>
                <rect x="442" y="254" width="84" height="256" fill="#e2e8f0" stroke="#1e293b" stroke-width="5"/>
                <rect x="256" y="182" width="128" height="328" fill="#f1f5f9" stroke="#1e293b" stroke-width="5"/>
                <rect x="174" y="328" width="292" height="182" fill="#ffffff" stroke="#1e293b" stroke-width="5"/>
                <polygon points="98,258 156,144 214,258" fill="#6366f1" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <polygon points="426,258 484,144 542,258" fill="#6366f1" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <polygon points="236,188 320,66 404,188" fill="#4f46e5" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <polygon points="156,144 156,104 202,120" fill="#f43f5e" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <polygon points="484,144 484,104 530,120" fill="#f43f5e" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <polygon points="320,66 320,28 372,46" fill="#facc15" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <path d="M266 510 L266 410 Q320 356 374 410 L374 510 Z" fill="#78350f" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <line x1="320" y1="382" x2="320" y2="510" stroke="#1e293b" stroke-width="5"/>
                <path d="M142 332 L142 296 Q156 280 170 296 L170 332 Z" fill="#38bdf8" stroke="#1e293b" stroke-width="4.5"/>
                <path d="M470 332 L470 296 Q484 280 498 296 L498 332 Z" fill="#38bdf8" stroke="#1e293b" stroke-width="4.5"/>
                <path d="M302 276 L302 232 Q320 212 338 232 L338 276 Z" fill="#38bdf8" stroke="#1e293b" stroke-width="4.5"/>
                <rect x="188" y="310" width="28" height="22" fill="#f1f5f9" stroke="#1e293b" stroke-width="4.5"/>
                <rect x="234" y="310" width="28" height="22" fill="#f1f5f9" stroke="#1e293b" stroke-width="4.5"/>
                <rect x="378" y="310" width="28" height="22" fill="#f1f5f9" stroke="#1e293b" stroke-width="4.5"/>
                <rect x="424" y="310" width="28" height="22" fill="#f1f5f9" stroke="#1e293b" stroke-width="4.5"/>
            </svg>`
        },
        {
            id: 'dragon',
            category: 'fantasy',
            getName: () => tr('Cute Dragon'),
            icon: 'fa-fire',
            svg: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
                <rect width="640" height="640" fill="#fef3c7"/>
                <polygon points="0,490 140,264 290,490" fill="#94a3b8" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <polygon points="340,490 500,240 640,490" fill="#cbd5e1" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <path d="M0 478 Q210 448 390 474 Q520 492 640 460 L640 640 L0 640 Z" fill="#86efac" stroke="#1e293b" stroke-width="4.5"/>
                <path d="M232 334 C112 246 84 152 178 164 C166 218 202 246 254 296 Z" fill="#a855f7" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <path d="M408 334 C528 246 556 152 462 164 C474 218 438 246 386 296 Z" fill="#a855f7" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <path d="M390 440 Q518 460 554 384 Q530 510 384 494 Z" fill="#16a34a" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <polygon points="554,384 532,354 576,368" fill="#facc15" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <ellipse cx="320" cy="404" rx="108" ry="114" fill="#22c55e" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="320" cy="424" rx="64" ry="76" fill="#fde047" stroke="#1e293b" stroke-width="4.5"/>
                <g stroke="#1e293b" stroke-width="4.5">
                    <line x1="274" y1="392" x2="366" y2="392"/>
                    <line x1="264" y1="426" x2="376" y2="426"/>
                    <line x1="276" y1="460" x2="364" y2="460"/>
                </g>
                <polygon points="248,186 226,118 282,158" fill="#facc15" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <polygon points="392,186 414,118 358,158" fill="#facc15" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <circle cx="320" cy="236" r="88" fill="#22c55e" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="320" cy="272" rx="62" ry="40" fill="#4ade80" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="282" cy="216" r="22" fill="#ffffff" stroke="#1e293b" stroke-width="4.5"/><circle cx="358" cy="216" r="22" fill="#ffffff" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="286" cy="216" r="11" fill="#1e293b"/><circle cx="354" cy="216" r="11" fill="#1e293b"/>
                <circle cx="300" cy="264" r="6" fill="#1e293b"/><circle cx="340" cy="264" r="6" fill="#1e293b"/>
                <path d="M286 290 Q320 310 354 290" fill="none" stroke="#1e293b" stroke-width="5.5" stroke-linecap="round"/>
                <ellipse cx="254" cy="508" rx="36" ry="22" fill="#16a34a" stroke="#1e293b" stroke-width="4.5"/>
                <ellipse cx="386" cy="508" rx="36" ry="22" fill="#16a34a" stroke="#1e293b" stroke-width="4.5"/>
            </svg>`
        },
        {
            id: 'unicorn',
            category: 'fantasy',
            getName: () => tr('Unicorn & Rainbow'),
            icon: 'fa-rainbow',
            svg: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
                <rect width="640" height="640" fill="#bae6fd"/>
                <path d="M56 468 A264 264 0 0 1 584 468" fill="none" stroke="#ef4444" stroke-width="28"/>
                <path d="M84 468 A236 236 0 0 1 556 468" fill="none" stroke="#f59e0b" stroke-width="28"/>
                <path d="M112 468 A208 208 0 0 1 528 468" fill="none" stroke="#facc15" stroke-width="28"/>
                <path d="M140 468 A180 180 0 0 1 500 468" fill="none" stroke="#22c55e" stroke-width="28"/>
                <path d="M168 468 A152 152 0 0 1 472 468" fill="none" stroke="#3b82f6" stroke-width="28"/>
                <g fill="none" stroke="#1e293b" stroke-width="4" stroke-linecap="round">
                    <path d="M42 468 A278 278 0 0 1 598 468"/>
                    <path d="M70 468 A250 250 0 0 1 570 468"/>
                    <path d="M98 468 A222 222 0 0 1 542 468"/>
                    <path d="M126 468 A194 194 0 0 1 514 468"/>
                    <path d="M154 468 A166 166 0 0 1 486 468"/>
                    <path d="M182 468 A138 138 0 0 1 458 468"/>
                </g>
                <g fill="#ffffff" stroke="#1e293b" stroke-width="5">
                    <circle cx="88" cy="466" r="46"/><circle cx="142" cy="472" r="40"/><circle cx="552" cy="466" r="46"/><circle cx="498" cy="472" r="40"/>
                </g>
                <path d="M402 394 Q504 378 518 456 Q466 476 410 434 Z" fill="#ec4899" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
                <g fill="#ffffff" stroke="#1e293b" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">
                    <rect x="242" y="454" width="28" height="104" rx="12"/>
                    <rect x="292" y="458" width="28" height="98" rx="12"/>
                    <rect x="358" y="454" width="28" height="104" rx="12"/>
                    <rect x="404" y="450" width="28" height="94" rx="12"/>
                </g>
                <g fill="#cbd5e1" stroke="#1e293b" stroke-width="5" stroke-linejoin="round">
                    <rect x="242" y="534" width="28" height="24" rx="8"/>
                    <rect x="292" y="532" width="28" height="24" rx="8"/>
                    <rect x="358" y="534" width="28" height="24" rx="8"/>
                    <rect x="404" y="520" width="28" height="24" rx="8"/>
                </g>
                <g fill="#ffffff" stroke="#1e293b" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">
                    <ellipse cx="326" cy="414" rx="108" ry="64"/>
                    <path d="M226 392 Q212 292 252 246 L310 288 Q290 344 300 398 Z"/>
                    <ellipse cx="222" cy="244" rx="64" ry="44" transform="rotate(-14 222 244)"/>
                </g>
                <path d="M270 250 Q318 264 316 320 Q296 326 286 356 Q262 314 270 250 Z" fill="#a855f7" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
                <polygon points="222,202 184,114 248,196" fill="#facc15" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
                <polygon points="256,214 274,166 286,220" fill="#f9a8d4" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
                <circle cx="212" cy="236" r="10" fill="#1e293b"/>
                <path d="M168 258 Q186 276 208 266" fill="none" stroke="#1e293b" stroke-width="5.5" stroke-linecap="round"/>
                <g fill="#facc15" stroke="#1e293b" stroke-width="5" stroke-linejoin="round">
                    <polygon points="108,116 116,138 138,138 120,152 128,174 108,160 88,174 96,152 78,138 100,138"/>
                    <polygon points="528,128 536,150 558,150 540,164 548,186 528,172 508,186 516,164 498,150 520,150"/>
                </g>
            </svg>`
        },
        {
            id: 'pirate-ship',
            category: 'fantasy',
            getName: () => tr('Pirate Ship'),
            icon: 'fa-ship',
            svg: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
                <rect width="640" height="640" fill="#e0f2fe"/>
                <circle cx="536" cy="96" r="44" fill="#fde047" stroke="#1e293b" stroke-width="5"/>
                <rect x="308" y="88" width="18" height="318" fill="#78350f" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
                <rect x="274" y="138" width="86" height="24" rx="6" fill="#92400e" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
                <polygon points="326,88 326,126 394,106" fill="#1e293b" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
                <path d="M188 184 Q316 164 452 184 Q422 252 448 318 Q316 298 188 318 Q216 252 188 184 Z" fill="#ffffff" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
                <path d="M200 226 Q316 208 438 226 L434 268 Q316 250 198 268 Z" fill="#dc2626" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
                <path d="M234 328 Q316 314 402 328 Q386 368 400 398 Q316 384 234 398 Z" fill="#fef3c7" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
                <path d="M110 388 L534 388 L484 510 L166 510 Z" fill="#92400e" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
                <rect x="442" y="352" width="98" height="44" fill="#78350f" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
                <rect x="112" y="362" width="76" height="32" fill="#78350f" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
                <circle cx="222" cy="442" r="18" fill="#facc15" stroke="#1e293b" stroke-width="5"/>
                <circle cx="318" cy="442" r="18" fill="#facc15" stroke="#1e293b" stroke-width="5"/>
                <circle cx="414" cy="442" r="18" fill="#facc15" stroke="#1e293b" stroke-width="5"/>
                <rect x="0" y="496" width="640" height="144" fill="#0284c7" stroke="#1e293b" stroke-width="5"/>
                <path d="M0 518 Q80 488 160 518 T320 518 T480 518 T640 518 L640 568 Q560 538 480 568 T320 568 T160 568 T0 568 Z" fill="#38bdf8" stroke="#1e293b" stroke-width="5" stroke-linejoin="round"/>
            </svg>`
        },
        // --- SEASONAL & FUN ---
        {
            id: 'snowman',
            category: 'seasonal',
            getName: () => tr('Winter Snowman'),
            icon: 'fa-snowman',
            svg: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
                <rect width="640" height="640" fill="#93c5fd"/>
                <path d="M0 524 Q180 492 360 522 Q510 546 640 508 L640 640 L0 640 Z" fill="#e2e8f0" stroke="#1e293b" stroke-width="5"/>
                <polygon points="74,474 128,334 182,474" fill="#15803d" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <polygon points="88,390 128,284 168,390" fill="#16a34a" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <rect x="118" y="474" width="20" height="42" fill="#78350f" stroke="#1e293b" stroke-width="4.5"/>
                <polygon points="462,480 518,324 574,480" fill="#15803d" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <polygon points="478,386 518,274 558,386" fill="#16a34a" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <rect x="508" y="480" width="20" height="42" fill="#78350f" stroke="#1e293b" stroke-width="4.5"/>
                <line x1="238" y1="354" x2="144" y2="300" stroke="#1e293b" stroke-width="14" stroke-linecap="round"/>
                <line x1="402" y1="354" x2="496" y2="300" stroke="#1e293b" stroke-width="14" stroke-linecap="round"/>
                <circle cx="144" cy="300" r="22" fill="#dc2626" stroke="#1e293b" stroke-width="4.5"/><circle cx="496" cy="300" r="22" fill="#dc2626" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="320" cy="466" r="102" fill="#ffffff" stroke="#1e293b" stroke-width="5"/>
                <circle cx="320" cy="340" r="78" fill="#ffffff" stroke="#1e293b" stroke-width="5"/>
                <circle cx="320" cy="222" r="62" fill="#ffffff" stroke="#1e293b" stroke-width="5"/>
                <rect x="252" y="156" width="136" height="18" rx="8" fill="#1e293b"/>
                <rect x="274" y="88" width="92" height="72" rx="6" fill="#1e293b"/>
                <rect x="274" y="138" width="92" height="16" fill="#dc2626" stroke="#1e293b" stroke-width="4"/>
                <rect x="260" y="270" width="120" height="28" rx="12" fill="#dc2626" stroke="#1e293b" stroke-width="4.5"/>
                <rect x="336" y="286" width="34" height="78" rx="10" fill="#ef4444" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="298" cy="208" r="9" fill="#1e293b"/><circle cx="342" cy="208" r="9" fill="#1e293b"/>
                <polygon points="320,224 388,236 320,246" fill="#f97316" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <circle cx="320" cy="336" r="10" fill="#1e293b"/><circle cx="320" cy="376" r="10" fill="#1e293b"/><circle cx="320" cy="436" r="10" fill="#1e293b"/>
                <g fill="#ffffff" stroke="#1e293b" stroke-width="4">
                    <circle cx="90" cy="110" r="10"/><circle cx="186" cy="76" r="8"/><circle cx="446" cy="96" r="10"/><circle cx="556" cy="156" r="9"/>
                </g>
            </svg>`
        },
        {
            id: 'cake',
            category: 'seasonal',
            getName: () => tr('Birthday Cake'),
            icon: 'fa-birthday-cake',
            svg: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
                <rect width="640" height="640" fill="#fff1f2"/>
                <path d="M24 72 Q320 148 616 72" fill="none" stroke="#1e293b" stroke-width="5" stroke-linecap="round"/>
                <g stroke="#1e293b" stroke-width="5" stroke-linejoin="round">
                    <polygon points="88,88 118,142 150,98" fill="#f43f5e"/>
                    <polygon points="184,104 214,158 248,112" fill="#3b82f6"/>
                    <polygon points="286,112 320,168 354,112" fill="#facc15"/>
                    <polygon points="392,112 426,158 456,104" fill="#22c55e"/>
                    <polygon points="490,98 522,142 552,88" fill="#a855f7"/>
                </g>
                <line x1="96" y1="320" x2="112" y2="412" stroke="#1e293b" stroke-width="5" stroke-linecap="round"/>
                <line x1="544" y1="320" x2="528" y2="412" stroke="#1e293b" stroke-width="5" stroke-linecap="round"/>
                <ellipse cx="96" cy="264" rx="44" ry="56" fill="#ec4899" stroke="#1e293b" stroke-width="5"/>
                <ellipse cx="544" cy="264" rx="44" ry="56" fill="#0ea5e9" stroke="#1e293b" stroke-width="5"/>
                <g stroke="#1e293b" stroke-width="5" stroke-linejoin="round">
                    <rect x="260" y="188" width="22" height="66" rx="6" fill="#38bdf8"/>
                    <rect x="309" y="176" width="22" height="78" rx="6" fill="#f43f5e"/>
                    <rect x="358" y="188" width="22" height="66" rx="6" fill="#22c55e"/>
                    <ellipse cx="271" cy="172" rx="11" ry="18" fill="#facc15"/>
                    <ellipse cx="320" cy="160" rx="11" ry="18" fill="#facc15"/>
                    <ellipse cx="369" cy="172" rx="11" ry="18" fill="#facc15"/>
                </g>
                <g stroke="#1e293b" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">
                    <rect x="224" y="252" width="192" height="86" rx="16" fill="#fde68a"/>
                    <path d="M224 268 Q256 302 288 268 Q320 302 352 268 Q384 302 416 268 L416 252 L224 252 Z" fill="#f43f5e"/>
                    <rect x="176" y="338" width="288" height="102" rx="16" fill="#fbcfe8"/>
                    <path d="M176 356 Q212 396 248 356 Q284 396 320 356 Q356 396 392 356 Q428 396 464 356 L464 338 L176 338 Z" fill="#ffffff"/>
                    <rect x="128" y="440" width="384" height="110" rx="18" fill="#bae6fd"/>
                    <path d="M128 458 Q176 502 224 458 Q272 502 320 458 Q368 502 416 458 Q464 502 512 458 L512 440 L128 440 Z" fill="#a855f7"/>
                    <rect x="92" y="550" width="456" height="28" rx="14" fill="#94a3b8"/>
                </g>
            </svg>`
        },
        {
            id: 'balloon',
            category: 'seasonal',
            getName: () => tr('Hot Air Balloon'),
            icon: 'fa-cloud-sun',
            svg: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
                <rect width="640" height="640" fill="#e0f2fe"/>
                <g fill="#ffffff" stroke="#1e293b" stroke-width="4.5">
                    <ellipse cx="114" cy="140" rx="52" ry="26"/><ellipse cx="154" cy="148" rx="34" ry="20"/>
                    <ellipse cx="526" cy="194" rx="54" ry="26"/><ellipse cx="484" cy="202" rx="36" ry="18"/>
                </g>
                <path d="M0 510 Q160 442 320 494 Q480 540 640 468 L640 640 L0 640 Z" fill="#86efac" stroke="#1e293b" stroke-width="4.5"/>
                <path d="M0 554 Q200 508 400 552 Q530 576 640 532 L640 640 L0 640 Z" fill="#22c55e" stroke="#1e293b" stroke-width="4.5"/>
                <line x1="276" y1="398" x2="288" y2="460" stroke="#1e293b" stroke-width="6"/>
                <line x1="364" y1="398" x2="352" y2="460" stroke="#1e293b" stroke-width="6"/>
                <rect x="276" y="458" width="88" height="72" rx="12" fill="#b45309" stroke="#1e293b" stroke-width="4.5"/>
                <line x1="276" y1="482" x2="364" y2="482" stroke="#1e293b" stroke-width="4.5"/>
                <line x1="276" y1="506" x2="364" y2="506" stroke="#1e293b" stroke-width="4.5"/>
                <path d="M320 62 C192 62 140 164 166 258 C186 330 246 376 266 404 L374 404 C394 376 454 330 474 258 C500 164 448 62 320 62 Z" fill="#ef4444" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <path d="M320 62 C254 62 224 164 236 258 C244 330 278 376 292 404 L348 404 C362 376 396 330 404 258 C416 164 386 62 320 62 Z" fill="#facc15" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <path d="M320 62 C292 62 280 164 284 258 C288 330 304 376 310 404 L330 404 C336 376 352 330 356 258 C360 164 348 62 320 62 Z" fill="#3b82f6" stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round"/>
                <rect x="166" y="210" width="308" height="36" fill="#ffffff" stroke="#1e293b" stroke-width="4.5"/>
                <g fill="#f97316" stroke="#1e293b" stroke-width="4">
                    <circle cx="212" cy="228" r="11"/><circle cx="266" cy="228" r="11"/><circle cx="320" cy="228" r="11"/><circle cx="374" cy="228" r="11"/><circle cx="428" cy="228" r="11"/>
                </g>
            </svg>`
        },
        {
            id: 'train',
            category: 'seasonal',
            getName: () => tr('Steam Train'),
            icon: 'fa-train',
            svg: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
                <rect width="640" height="640" fill="#e0f2fe"/>
                <g stroke="#1e293b" stroke-width="4.5">
                    <circle cx="152" cy="144" r="34" fill="#ffffff"/>
                    <circle cx="206" cy="110" r="44" fill="#ffffff"/>
                    <circle cx="274" cy="96" r="52" fill="#e2e8f0"/>
                </g>
                <path d="M0 472 L640 472 L640 640 L0 640 Z" fill="#86efac" stroke="#1e293b" stroke-width="4.5"/>
                <rect x="0" y="518" width="640" height="22" fill="#64748b" stroke="#1e293b" stroke-width="4.5"/>
                <g fill="#78350f" stroke="#1e293b" stroke-width="4">
                    <rect x="34" y="540" width="38" height="24"/><rect x="122" y="540" width="38" height="24"/>
                    <rect x="210" y="540" width="38" height="24"/><rect x="298" y="540" width="38" height="24"/>
                    <rect x="386" y="540" width="38" height="24"/><rect x="474" y="540" width="38" height="24"/><rect x="562" y="540" width="38" height="24"/>
                </g>
                <polygon points="124,202 184,202 170,294 138,294" fill="#1e293b"/>
                <rect x="116" y="186" width="76" height="22" rx="6" fill="#dc2626" stroke="#1e293b" stroke-width="4.5"/>
                <rect x="366" y="198" width="194" height="248" rx="8" fill="#dc2626" stroke="#1e293b" stroke-width="4.5"/>
                <rect x="346" y="176" width="234" height="28" rx="10" fill="#1e293b"/>
                <rect x="404" y="232" width="118" height="92" rx="10" fill="#bae6fd" stroke="#1e293b" stroke-width="4.5"/>
                <rect x="112" y="294" width="268" height="152" rx="18" fill="#2563eb" stroke="#1e293b" stroke-width="4.5"/>
                <rect x="242" y="256" width="58" height="44" rx="16" fill="#facc15" stroke="#1e293b" stroke-width="4.5"/>
                <polygon points="112,446 46,488 124,488" fill="#1e293b"/>
                <rect x="96" y="438" width="474" height="30" rx="8" fill="#1e293b"/>
                <circle cx="176" cy="482" r="46" fill="#dc2626" stroke="#1e293b" stroke-width="10"/>
                <circle cx="176" cy="482" r="18" fill="#facc15" stroke="#1e293b" stroke-width="4"/>
                <circle cx="308" cy="482" r="46" fill="#dc2626" stroke="#1e293b" stroke-width="10"/>
                <circle cx="308" cy="482" r="18" fill="#facc15" stroke="#1e293b" stroke-width="4"/>
                <circle cx="464" cy="470" r="58" fill="#dc2626" stroke="#1e293b" stroke-width="10"/>
                <circle cx="464" cy="470" r="24" fill="#facc15" stroke="#1e293b" stroke-width="4"/>
                <rect x="176" y="472" width="290" height="18" rx="8" fill="#cbd5e1" stroke="#1e293b" stroke-width="4.5"/>
            </svg>`
        },
        {
            id: 'wreath',
            category: 'seasonal',
            getName: () => tr('Festive Wreath'),
            icon: 'fa-gift',
            svg: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640" viewBox="0 0 640 640">
                <rect width="640" height="640" fill="#fffbeb"/>
                <circle cx="320" cy="330" r="196" fill="none" stroke="#15803d" stroke-width="88"/>
                <circle cx="320" cy="330" r="240" fill="none" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="320" cy="330" r="152" fill="none" stroke="#1e293b" stroke-width="4.5"/>
                <circle cx="320" cy="330" r="196" fill="none" stroke="#22c55e" stroke-width="46" stroke-dasharray="36 18"/>
                <g fill="#dc2626" stroke="#1e293b" stroke-width="4.5">
                    <circle cx="164" cy="236" r="26"/><circle cx="476" cy="236" r="26"/>
                    <circle cx="164" cy="424" r="26"/><circle cx="476" cy="424" r="26"/>
                    <circle cx="320" cy="524" r="28"/>
                </g>
                <g fill="#facc15" stroke="#1e293b" stroke-width="4.5">
                    <circle cx="128" cy="330" r="22"/><circle cx="512" cy="330" r="22"/>
                    <circle cx="234" cy="494" r="22"/><circle cx="406" cy="494" r="22"/>
                </g>
                <g stroke="#1e293b" stroke-width="4.5" stroke-linejoin="round">
                    <path d="M276 146 L236 276 L284 252 L310 156 Z" fill="#b91c1c"/>
                    <path d="M364 146 L404 276 L356 252 L330 156 Z" fill="#b91c1c"/>
                    <ellipse cx="242" cy="130" rx="76" ry="44" transform="rotate(-18 242 130)" fill="#ef4444"/>
                    <ellipse cx="398" cy="130" rx="76" ry="44" transform="rotate(18 398 130)" fill="#ef4444"/>
                    <circle cx="320" cy="136" r="34" fill="#dc2626"/>
                </g>
            </svg>`
        }
    ];

    const PHOTO_MODES = [
        { id: 'clean-outlines', getName: () => tr('Clean Outlines'), icon: 'fa-pen-nib' },
        { id: 'bold-kids', getName: () => tr('Bold Kids Coloring'), icon: 'fa-child' },
        { id: 'pencil-sketch', getName: () => tr('Pencil Sketch'), icon: 'fa-pencil-alt' },
        { id: 'stained-glass', getName: () => tr('Stained Glass Mosaic'), icon: 'fa-th-large' },
        { id: 'fine-ink', getName: () => tr('Fine Ink Illustration'), icon: 'fa-feather' },
        { id: 'comic-halftone', getName: () => tr('Comic Halftone Ink'), icon: 'fa-braille' }
    ];

    const MANDALA_STYLES = [
        { id: 'lotus-mandala', getName: () => tr('Lotus Mandala'), icon: 'fa-spa' },
        { id: 'rose-window', getName: () => tr('Rose Window'), icon: 'fa-sun' },
        { id: 'geometric-star', getName: () => tr('Geometric Starburst'), icon: 'fa-star' },
        { id: 'kaleidoscope', getName: () => tr('Kaleidoscope Tile'), icon: 'fa-snowflake' },
        { id: 'floral-wreath', getName: () => tr('Floral Wreath'), icon: 'fa-leaf' },
        { id: 'celtic-knot', getName: () => tr('Celtic Medallion'), icon: 'fa-infinity' },
        { id: 'sunburst-aztec', getName: () => tr('Solar Medallion'), icon: 'fa-certificate' },
        { id: 'art-deco-fan', getName: () => tr('Art Deco Glass'), icon: 'fa-fan' },
        { id: 'crystal-snowflake', getName: () => tr('Crystal Snowflake'), icon: 'fa-icicles' },
        { id: 'moroccan-tile', getName: () => tr('Moroccan Zellige'), icon: 'fa-border-all' },
        { id: 'butterfly-ring', getName: () => tr('Butterfly Garden'), icon: 'fa-crow' },
        { id: 'ocean-coral', getName: () => tr('Ocean Shell Ring'), icon: 'fa-water' }
    ];

    const FOLD_OPTIONS = [6, 8, 10, 12, 16, 24];
    const FRAME_OPTIONS = [
        { id: 'circle', getLabel: () => tr('Circle') },
        { id: 'square', getLabel: () => tr('Square') },
        { id: 'gothic-arch', getLabel: () => tr('Gothic Arch') },
        { id: 'hexagon', getLabel: () => tr('Hexagon') },
        { id: 'octagon', getLabel: () => tr('Octagon') },
        { id: 'diamond', getLabel: () => tr('Diamond') },
        { id: 'heart', getLabel: () => tr('Heart') },
        { id: 'scalloped', getLabel: () => tr('Scalloped Medallion') }
    ];

    const MANDALA_PRESETS = [
        { id: 'custom', getName: () => tr('Custom'), config: null },
        {
            id: 'cathedral-rose',
            getName: () => tr('Cathedral Rose Window'),
            config: { mandalaStyle: 'rose-window', symmetryFolds: 12, ringComplexity: 5, outerFrame: 'gothic-arch', mandalaLineWeight: 2.4, mandalaShowFrameTitle: false }
        },
        {
            id: 'zen-lotus',
            getName: () => tr('Zen 16-Fold Lotus'),
            config: { mandalaStyle: 'lotus-mandala', symmetryFolds: 16, ringComplexity: 6, outerFrame: 'circle', mandalaLineWeight: 2.0, mandalaShowFrameTitle: false }
        },
        {
            id: 'art-deco-panel',
            getName: () => tr('Art Deco Glass Panel'),
            config: { mandalaStyle: 'art-deco-fan', symmetryFolds: 12, ringComplexity: 5, outerFrame: 'square', mandalaLineWeight: 2.4, mandalaShowFrameTitle: false }
        },
        {
            id: 'kids-star',
            getName: () => tr('Kids Easy 6-Fold Star'),
            config: { mandalaStyle: 'geometric-star', symmetryFolds: 6, ringComplexity: 3, outerFrame: 'scalloped', mandalaLineWeight: 3.2, mandalaShowFrameTitle: false }
        },
        {
            id: 'botanical-wreath',
            getName: () => tr('Botanical Name Wreath'),
            config: { mandalaStyle: 'floral-wreath', symmetryFolds: 10, ringComplexity: 4, outerFrame: 'circle', mandalaLineWeight: 2.0, mandalaShowFrameTitle: true }
        },
        {
            id: 'moroccan-mosaic',
            getName: () => tr('Moroccan Mosaic Tile'),
            config: { mandalaStyle: 'moroccan-tile', symmetryFolds: 12, ringComplexity: 6, outerFrame: 'octagon', mandalaLineWeight: 2.2, mandalaShowFrameTitle: false }
        },
        {
            id: 'winter-snowflake',
            getName: () => tr('Winter Crystal Snowflake'),
            config: { mandalaStyle: 'crystal-snowflake', symmetryFolds: 12, ringComplexity: 5, outerFrame: 'hexagon', mandalaLineWeight: 2.0, mandalaShowFrameTitle: false }
        }
    ];

    function normalizeConfig(raw) {
        const c = raw || {};
        return {
            studioMode: c.studioMode === 'mandala' ? 'mandala' : 'photo',
            // Photo mode
            photoAlgo: PHOTO_MODES.some(m => m.id === c.photoAlgo) ? c.photoAlgo : 'clean-outlines',
            sampleId: SAMPLE_ILLUSTRATIONS.some(s => s.id === c.sampleId) ? c.sampleId : 'owl',
            lineDetail: clamp(c.lineDetail != null ? c.lineDetail : 62, 10, 100),
            lineThickness: clamp(c.lineThickness != null ? c.lineThickness : 2, 1, 5),
            speckleCleanup: clamp(c.speckleCleanup != null ? c.speckleCleanup : 38, 0, 100),
            inkColor: normalizeHexColor(c.inkColor, '#111827'),
            transparentBg: !!c.transparentBg,
            showBorderTitle: c.showBorderTitle != null ? !!c.showBorderTitle : false,
            captionText: c.captionText != null ? String(c.captionText) : 'Color Me!',
            // Mandala mode
            mandalaStyle: MANDALA_STYLES.some(m => m.id === c.mandalaStyle) ? c.mandalaStyle : 'lotus-mandala',
            symmetryFolds: FOLD_OPTIONS.includes(parseInt(c.symmetryFolds, 10)) ? parseInt(c.symmetryFolds, 10) : 12,
            ringComplexity: Math.round(clamp(c.ringComplexity != null ? c.ringComplexity : 5, 3, 7)),
            outerFrame: FRAME_OPTIONS.some(f => f.id === c.outerFrame) ? c.outerFrame : 'circle',
            mandalaLineWeight: Number(clamp(c.mandalaLineWeight != null ? c.mandalaLineWeight : 2.2, 1.2, 4.5).toFixed(1)),
            mandalaInkColor: normalizeHexColor(c.mandalaInkColor, '#111827'),
            mandalaPaperFill: c.mandalaPaperFill === 'transparent' ? 'transparent' : 'white',
            seed: Math.max(1, Math.min(999999, parseInt(c.seed, 10) || 48271)),
            mandalaShowFrameTitle: c.mandalaShowFrameTitle != null ? !!c.mandalaShowFrameTitle : false,
            mandalaTitle: c.mandalaTitle != null ? String(c.mandalaTitle) : 'Mindful Mandala'
        };
    }

    // =========================================================================
    // 2. MODE A: 100% CLIENT-SIDE PHOTO -> COLORING PAGE CANVAS ENGINE
    // =========================================================================
    function separableBoxBlur(src, w, h, radius) {
        const r = Math.max(0, Math.round(radius));
        if (r === 0) return new Float32Array(src);
        const tmp = new Float32Array(w * h);
        const dst = new Float32Array(w * h);
        const invSpan = 1 / (r * 2 + 1);
        const wLast = w - 1;
        const hLast = h - 1;

        // Horizontal pass (fast interior loop without per-pixel clamp)
        for (let y = 0; y < h; y++) {
            const row = y * w;
            let sum = src[row] * (r + 1);
            for (let k = 1; k <= r; k++) sum += src[row + (k < w ? k : wLast)];
            for (let x = 0; x < w; x++) {
                tmp[row + x] = sum * invSpan;
                const addX = x + r + 1;
                const remX = x - r;
                sum += src[row + (addX < w ? addX : wLast)] - src[row + (remX > 0 ? remX : 0)];
            }
        }
        // Vertical pass
        for (let x = 0; x < w; x++) {
            let sum = tmp[x] * (r + 1);
            for (let k = 1; k <= r; k++) sum += tmp[(k < h ? k : hLast) * w + x];
            for (let y = 0; y < h; y++) {
                dst[y * w + x] = sum * invSpan;
                const addY = y + r + 1;
                const remY = y - r;
                sum += tmp[(addY < h ? addY : hLast) * w + x] - tmp[(remY > 0 ? remY : 0) * w + x];
            }
        }
        return dst;
    }

    function dilateDarkMask(edgeIntensity, w, h, radius) {
        const r = Math.max(0, Math.round(radius));
        if (r === 0) return edgeIntensity;
        // Separable max-filter dilation (fast O(w*h*r))
        const tmp = new Float32Array(w * h);
        const dst = new Float32Array(w * h);
        for (let y = 0; y < h; y++) {
            const row = y * w;
            for (let x = 0; x < w; x++) {
                let mx = 0;
                const x0 = Math.max(0, x - r), x1 = Math.min(w - 1, x + r);
                for (let k = x0; k <= x1; k++) {
                    const v = edgeIntensity[row + k];
                    if (v > mx) mx = v;
                }
                tmp[row + x] = mx;
            }
        }
        for (let x = 0; x < w; x++) {
            for (let y = 0; y < h; y++) {
                let mx = 0;
                const y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r);
                for (let k = y0; k <= y1; k++) {
                    const v = tmp[k * w + x];
                    if (v > mx) mx = v;
                }
                dst[y * w + x] = mx;
            }
        }
        return dst;
    }

    function suppressIsolatedSpeckles(edgeIntensity, w, h) {
        const out = new Float32Array(edgeIntensity);
        for (let y = 1; y < h - 1; y++) {
            const row = y * w;
            for (let x = 1; x < w - 1; x++) {
                const idx = row + x;
                if (edgeIntensity[idx] < 0.12) continue;
                let neighbors = 0;
                if (edgeIntensity[idx - 1] > 0.15) neighbors++;
                if (edgeIntensity[idx + 1] > 0.15) neighbors++;
                if (edgeIntensity[idx - w] > 0.15) neighbors++;
                if (edgeIntensity[idx + w] > 0.15) neighbors++;
                if (edgeIntensity[idx - w - 1] > 0.15) neighbors++;
                if (edgeIntensity[idx - w + 1] > 0.15) neighbors++;
                if (edgeIntensity[idx + w - 1] > 0.15) neighbors++;
                if (edgeIntensity[idx + w + 1] > 0.15) neighbors++;
                if (neighbors <= 1) out[idx] = 0;
            }
        }
        return out;
    }

    function computeVoronoiLeadOverlay(edgeIntensity, w, h, detail, thickness) {
        // Fast spatial-grid jittered Voronoi cells producing clean stained-glass leading lines
        const cellCountX = Math.max(6, Math.round(6 + (detail / 100) * 10));
        const cellSize = Math.max(24, w / cellCountX);
        const gxCount = Math.ceil(w / cellSize) + 2;
        const gyCount = Math.ceil(h / cellSize) + 2;
        const rng = mulberry32(918273);
        const seedsX = new Float32Array(gxCount * gyCount);
        const seedsY = new Float32Array(gxCount * gyCount);

        for (let gy = 0; gy < gyCount; gy++) {
            for (let gx = 0; gx < gxCount; gx++) {
                const id = gy * gxCount + gx;
                seedsX[id] = (gx - 0.5 + 0.18 + rng() * 0.64) * cellSize;
                seedsY[id] = (gy - 0.5 + 0.18 + rng() * 0.64) * cellSize;
            }
        }

        const leadHalfW = Math.max(1.1, 0.9 + thickness * 0.55);
        const out = new Float32Array(edgeIntensity);

        for (let y = 0; y < h; y++) {
            const gy = Math.floor(y / cellSize) + 1;
            const row = y * w;
            for (let x = 0; x < w; x++) {
                const gx = Math.floor(x / cellSize) + 1;
                let d1 = 1e9, d2 = 1e9;
                for (let oy = -1; oy <= 1; oy++) {
                    const ny = gy + oy;
                    if (ny < 0 || ny >= gyCount) continue;
                    const rowSeed = ny * gxCount;
                    for (let ox = -1; ox <= 1; ox++) {
                        const nx = gx + ox;
                        if (nx < 0 || nx >= gxCount) continue;
                        const sid = rowSeed + nx;
                        const dx = x - seedsX[sid];
                        const dy = y - seedsY[sid];
                        const dist = Math.hypot(dx, dy);
                        if (dist < d1) { d2 = d1; d1 = dist; }
                        else if (dist < d2) { d2 = dist; }
                    }
                }
                const borderGap = (d2 - d1) * 0.5;
                if (borderGap < leadHalfW) {
                    const cov = clamp(1 - (borderGap / leadHalfW) * 0.45, 0, 1);
                    if (cov > out[row + x]) out[row + x] = cov;
                }
            }
        }
        return out;
    }

    function convertImageToColoringCanvas(sourceImg, rawCfg, options) {
        const cfg = normalizeConfig(rawCfg);
        const opts = options || {};
        const maxEdge = opts.maxDimension || 1200;

        const natW = (sourceImg && (sourceImg.naturalWidth || sourceImg.width)) || 640;
        const natH = (sourceImg && (sourceImg.naturalHeight || sourceImg.height)) || 640;
        const scale = Math.min(1, maxEdge / Math.max(natW, natH));
        const w = Math.max(64, Math.round(natW * scale));
        const h = Math.max(64, Math.round(natH * scale));

        const workCanvas = document.createElement('canvas');
        workCanvas.width = w;
        workCanvas.height = h;
        const wCtx = workCanvas.getContext('2d', { willReadFrequently: true });
        wCtx.fillStyle = '#ffffff';
        wCtx.fillRect(0, 0, w, h);
        if (sourceImg) {
            wCtx.drawImage(sourceImg, 0, 0, w, h);
        }

        const imgData = wCtx.getImageData(0, 0, w, h);
        const data = imgData.data;
        const total = w * h;
        const gray = new Float32Array(total);
        for (let i = 0; i < total; i++) {
            const o = i * 4;
            gray[i] = 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2];
        }

        const algo = cfg.photoAlgo;
        const detail01 = (cfg.lineDetail - 10) / 90; // 0..1
        const cleanup01 = cfg.speckleCleanup / 100;  // 0..1
        let inkAlpha = new Float32Array(total); // 0 = paper white, 1 = full ink

        if (algo === 'pencil-sketch') {
            const blurR = Math.max(2, Math.round(3 + (1 - detail01) * 5 + cfg.lineThickness * 2.2));
            const smoothBase = cleanup01 > 0.15 ? separableBoxBlur(gray, w, h, Math.round(cleanup01 * 2)) : gray;
            const inv = new Float32Array(total);
            for (let i = 0; i < total; i++) inv[i] = 255 - smoothBase[i];
            const invBlur = separableBoxBlur(inv, w, h, blurR);

            // Color-dodge sketch formula + paper contrast curve
            const gain = 1.05 + detail01 * 0.9;
            for (let i = 0; i < total; i++) {
                const denom = Math.max(1, 255 - invBlur[i]);
                const dodged = Math.min(255, (smoothBase[i] * 256) / denom);
                let darkness = (255 - dodged) / 255;
                if (darkness < 0.04 + cleanup01 * 0.05) darkness = 0;
                else darkness = clamp(Math.pow(darkness * gain, 1.15), 0, 1);
                inkAlpha[i] = darkness;
            }
        } else {
            // Sobel gradient on Gaussian-smoothed luminance (plus RGB max-channel edge boost for colorful clipart!)
            const baseBlurR = algo === 'bold-kids'
                ? Math.max(2, Math.round(2 + cleanup01 * 3.5))
                : (algo === 'fine-ink'
                    ? Math.max(0, Math.round(cleanup01 * 1.4))
                    : Math.max(1, Math.round(1 + cleanup01 * 2.6)));
            let sm = separableBoxBlur(gray, w, h, baseBlurR);
            if (algo === 'bold-kids' || cleanup01 > 0.45) {
                sm = separableBoxBlur(sm, w, h, Math.max(1, Math.round(baseBlurR * 0.7)));
            }

            // Secondary fine-scale luminance channel for Fine Ink Illustration
            const fineSm = algo === 'fine-ink' ? separableBoxBlur(gray, w, h, Math.max(1, baseBlurR + 2)) : null;

            // Color-aware RGB + Luminance Sobel gradients so equal-luminance hue boundaries produce crisp outlines
            const rgbBlurR = Math.max(1, Math.round(Math.max(1, baseBlurR) * 0.8));
            const rCh = new Float32Array(total);
            const gCh = new Float32Array(total);
            const bCh = new Float32Array(total);
            for (let i = 0; i < total; i++) {
                const o = i * 4;
                rCh[i] = data[o];
                gCh[i] = data[o + 1];
                bCh[i] = data[o + 2];
            }
            const rSm = separableBoxBlur(rCh, w, h, rgbBlurR);
            const gSm = separableBoxBlur(gCh, w, h, rgbBlurR);
            const bSm = separableBoxBlur(bCh, w, h, rgbBlurR);

            const mag = new Float32Array(total);
            const rgbWeight = algo === 'fine-ink' ? 0.90 : 0.85;
            for (let y = 1; y < h - 1; y++) {
                const row = y * w;
                const rowUp = row - w;
                const rowDn = row + w;
                for (let x = 1; x < w - 1; x++) {
                    const idx = row + x;
                    const uL = rowUp + x - 1, uC = rowUp + x, uR = rowUp + x + 1;
                    const mLIdx = idx - 1, mRIdx = idx + 1;
                    const dL = rowDn + x - 1, dC = rowDn + x, dR = rowDn + x + 1;

                    let gx = -sm[uL] + sm[uR] - 2 * sm[mLIdx] + 2 * sm[mRIdx] - sm[dL] + sm[dR];
                    let gy = -sm[uL] - 2 * sm[uC] - sm[uR] + sm[dL] + 2 * sm[dC] + sm[dR];
                    const lumaGrad = Math.sqrt(gx * gx + gy * gy);

                    gx = -rSm[uL] + rSm[uR] - 2 * rSm[mLIdx] + 2 * rSm[mRIdx] - rSm[dL] + rSm[dR];
                    gy = -rSm[uL] - 2 * rSm[uC] - rSm[uR] + rSm[dL] + 2 * rSm[dC] + rSm[dR];
                    const rGrad = Math.sqrt(gx * gx + gy * gy) * rgbWeight;

                    gx = -gSm[uL] + gSm[uR] - 2 * gSm[mLIdx] + 2 * gSm[mRIdx] - gSm[dL] + gSm[dR];
                    gy = -gSm[uL] - 2 * gSm[uC] - gSm[uR] + gSm[dL] + 2 * gSm[dC] + gSm[dR];
                    const gGrad = Math.sqrt(gx * gx + gy * gy) * rgbWeight;

                    gx = -bSm[uL] + bSm[uR] - 2 * bSm[mLIdx] + 2 * bSm[mRIdx] - bSm[dL] + bSm[dR];
                    gy = -bSm[uL] - 2 * bSm[uC] - bSm[uR] + bSm[dL] + 2 * bSm[dC] + bSm[dR];
                    const bGrad = Math.sqrt(gx * gx + gy * gy) * rgbWeight;

                    let best = lumaGrad;
                    if (algo === 'fine-ink' && fineSm) {
                        gx = -fineSm[uL] + fineSm[uR] - 2 * fineSm[mLIdx] + 2 * fineSm[mRIdx] - fineSm[dL] + fineSm[dR];
                        gy = -fineSm[uL] - 2 * fineSm[uC] - fineSm[uR] + fineSm[dL] + 2 * fineSm[dC] + fineSm[dR];
                        const mMed = Math.sqrt(gx * gx + gy * gy) * 0.92;
                        best = Math.max(lumaGrad * 1.08, mMed);
                    }
                    if (rGrad > best) best = rGrad;
                    if (gGrad > best) best = gGrad;
                    if (bGrad > best) best = bGrad;
                    mag[idx] = best;
                }
            }

            // Threshold controlled by lineDetail (higher detail -> lower threshold)
            const loThresh = algo === 'bold-kids'
                ? (92 - detail01 * 64)
                : (algo === 'fine-ink'
                    ? (68 - detail01 * 50)
                    : (algo === 'stained-glass' ? (98 - detail01 * 62) : (88 - detail01 * 64)));
            const hiThresh = loThresh + (algo === 'bold-kids' ? 32 : (algo === 'fine-ink' ? 28 : 42));

            for (let i = 0; i < total; i++) {
                const m = mag[i];
                if (m <= loThresh) inkAlpha[i] = 0;
                else if (m >= hiThresh) inkAlpha[i] = 1;
                else {
                    const t = (m - loThresh) / Math.max(1, hiThresh - loThresh);
                    inkAlpha[i] = algo === 'fine-ink' ? clamp(Math.pow(t, 0.85), 0, 1) : t;
                }
            }

            if (cleanup01 > 0.15) {
                inkAlpha = suppressIsolatedSpeckles(inkAlpha, w, h);
            }

            const dilateR = algo === 'bold-kids'
                ? Math.max(1, Math.round(cfg.lineThickness * 0.95 + 0.5))
                : (algo === 'fine-ink'
                    ? Math.max(0, Math.round((cfg.lineThickness - 2) * 0.5))
                    : (algo === 'comic-halftone'
                        ? Math.max(1, Math.round((cfg.lineThickness - 0.5) * 0.75))
                        : Math.max(0, Math.round((cfg.lineThickness - 1) * 0.75))));
            if (dilateR > 0) {
                inkAlpha = dilateDarkMask(inkAlpha, w, h, dilateR);
            }

            if (algo === 'stained-glass') {
                inkAlpha = computeVoronoiLeadOverlay(inkAlpha, w, h, cfg.lineDetail, cfg.lineThickness);
            } else if (algo === 'comic-halftone') {
                // Subtle deterministic 45-degree comic halftone dots strictly inside mid-dark shadows
                const pitch = Math.max(5.5, 11.5 - detail01 * 4.2 + (cfg.lineThickness - 2) * 0.7);
                const halfP = pitch * 0.5;
                const shadowCutoff = 172 - cleanup01 * 34;
                const cos45 = 0.70710678;
                const sin45 = 0.70710678;
                const toneMap = separableBoxBlur(gray, w, h, Math.max(1, Math.round(pitch * 0.35)));
                for (let y = 0; y < h; y++) {
                    const row = y * w;
                    for (let x = 0; x < w; x++) {
                        const idx = row + x;
                        const lum = toneMap[idx];
                        if (lum >= shadowCutoff || inkAlpha[idx] >= 0.95) continue;
                        const darkness = clamp((shadowCutoff - lum) / Math.max(24, shadowCutoff), 0, 1);
                        const rx = x * cos45 - y * sin45;
                        const ry = x * sin45 + y * cos45;
                        const cx = ((rx % pitch) + pitch) % pitch - halfP;
                        const cy = ((ry % pitch) + pitch) % pitch - halfP;
                        const dist = Math.hypot(cx, cy);
                        const dotR = halfP * 0.78 * Math.sqrt(darkness);
                        if (dist < dotR) {
                            const cov = clamp((dotR - dist) * 1.15, 0, 0.88);
                            if (cov > inkAlpha[idx]) inkAlpha[idx] = cov;
                        }
                    }
                }
            }
        }

        // Paint final ink color onto white or transparent background
        const ink = hexToRgb(cfg.inkColor);
        const outData = wCtx.createImageData(w, h);
        const od = outData.data;
        const isTransparent = !!cfg.transparentBg;

        for (let i = 0; i < total; i++) {
            const a = clamp(inkAlpha[i], 0, 1);
            const o = i * 4;
            if (isTransparent) {
                od[o] = ink.r;
                od[o + 1] = ink.g;
                od[o + 2] = ink.b;
                od[o + 3] = Math.round(a * 255);
            } else {
                const invA = 1 - a;
                od[o] = Math.round(ink.r * a + 255 * invA);
                od[o + 1] = Math.round(ink.g * a + 255 * invA);
                od[o + 2] = Math.round(ink.b * a + 255 * invA);
                od[o + 3] = 255;
            }
        }
        wCtx.putImageData(outData, 0, 0);

        if (!cfg.showBorderTitle) {
            return workCanvas;
        }

        // Wrap cleanly in decorative coloring book border + title caption
        const pad = Math.round(Math.max(22, Math.min(w, h) * 0.055));
        const captionH = cfg.captionText.trim() ? Math.round(Math.max(44, Math.min(w, h) * 0.11)) : 0;
        const framed = document.createElement('canvas');
        framed.width = w + pad * 2;
        framed.height = h + pad * 2 + captionH;
        const fCtx = framed.getContext('2d');

        if (!isTransparent) {
            fCtx.fillStyle = '#ffffff';
            fCtx.fillRect(0, 0, framed.width, framed.height);
        }
        fCtx.drawImage(workCanvas, pad, pad);

        // Outer & inner decorative frame lines
        const strokeHex = cfg.inkColor || '#111827';
        fCtx.strokeStyle = strokeHex;
        fCtx.lineWidth = Math.max(2.5, Math.round(pad * 0.11));
        fCtx.strokeRect(pad * 0.42, pad * 0.42, framed.width - pad * 0.84, framed.height - pad * 0.84);
        fCtx.lineWidth = Math.max(1.2, Math.round(pad * 0.045));
        fCtx.strokeRect(pad * 0.68, pad * 0.68, framed.width - pad * 1.36, framed.height - pad * 1.36);

        if (captionH > 0) {
            const fontPx = Math.round(captionH * 0.56);
            fCtx.fillStyle = strokeHex;
            fCtx.font = `700 ${fontPx}px Georgia, "Segoe UI", serif`;
            fCtx.textAlign = 'center';
            fCtx.textBaseline = 'middle';
            fCtx.fillText(cfg.captionText.trim(), framed.width * 0.5, pad + h + captionH * 0.56);
        }
        return framed;
    }

    // =========================================================================
    // 3. MODE B: PARAMETRIC STAINED GLASS & MANDALA VECTOR SVG GENERATOR
    // =========================================================================
    function buildOuterFramePath(frameType, cx, cy, r) {
        if (frameType === 'square') {
            const x = cx - r, y = cy - r, s = r * 2;
            return `M ${fmt(x)} ${fmt(y)} L ${fmt(x + s)} ${fmt(y)} L ${fmt(x + s)} ${fmt(y + s)} L ${fmt(x)} ${fmt(y + s)} Z`;
        }
        if (frameType === 'hexagon') {
            const pts = [];
            for (let i = 0; i < 6; i++) {
                const a = -Math.PI / 2 + (i * Math.PI) / 3;
                pts.push(`${fmt(cx + Math.cos(a) * r)} ${fmt(cy + Math.sin(a) * r)}`);
            }
            return `M ${pts.join(' L ')} Z`;
        }
        if (frameType === 'octagon') {
            const pts = [];
            for (let i = 0; i < 8; i++) {
                const a = Math.PI / 8 + (i * Math.PI) / 4;
                pts.push(`${fmt(cx + Math.cos(a) * r)} ${fmt(cy + Math.sin(a) * r)}`);
            }
            return `M ${pts.join(' L ')} Z`;
        }
        if (frameType === 'diamond') {
            const c = r * 0.085;
            const dPts = [
                [cx - c, cy - r + c], [cx + c, cy - r + c],
                [cx + r - c, cy - c], [cx + r - c, cy + c],
                [cx + c, cy + r - c], [cx - c, cy + r - c],
                [cx - r + c, cy + c], [cx - r + c, cy - c]
            ];
            return `M ${dPts.map(p => `${fmt(p[0])} ${fmt(p[1])}`).join(' L ')} Z`;
        }
        if (frameType === 'heart') {
            // Smooth concentric heart centered cleanly around (cx, cy) so inner/outer rims never self-intersect
            const w = r * 0.96;
            const topY = cy - r * 0.40;
            const botY = cy + r * 0.94;
            const lobeTop = cy - r * 1.02;
            return `M ${fmt(cx)} ${fmt(botY)} ` +
                `C ${fmt(cx - w * 0.92)} ${fmt(cy + r * 0.42)}, ${fmt(cx - w * 1.12)} ${fmt(cy - r * 0.24)}, ${fmt(cx - w * 0.56)} ${fmt(lobeTop + r * 0.22)} ` +
                `C ${fmt(cx - w * 0.22)} ${fmt(lobeTop + r * 0.02)}, ${fmt(cx - w * 0.04)} ${fmt(topY - r * 0.06)}, ${fmt(cx)} ${fmt(topY)} ` +
                `C ${fmt(cx + w * 0.04)} ${fmt(topY - r * 0.06)}, ${fmt(cx + w * 0.22)} ${fmt(lobeTop + r * 0.02)}, ${fmt(cx + w * 0.56)} ${fmt(lobeTop + r * 0.22)} ` +
                `C ${fmt(cx + w * 1.12)} ${fmt(cy - r * 0.24)}, ${fmt(cx + w * 0.92)} ${fmt(cy + r * 0.42)}, ${fmt(cx)} ${fmt(botY)} Z`;
        }
        if (frameType === 'scalloped') {
            const lobes = 16;
            const dA = (Math.PI * 2) / lobes;
            const rVal = r * 0.92;
            const rCtrl = r * 1.08;
            const start = polar(cx, cy, rVal, -Math.PI / 2);
            let path = `M ${fmt(start[0])} ${fmt(start[1])}`;
            for (let i = 0; i < lobes; i++) {
                const aMid = -Math.PI / 2 + (i + 0.5) * dA;
                const aEnd = -Math.PI / 2 + (i + 1) * dA;
                const ctrl = polar(cx, cy, rCtrl, aMid);
                const end = polar(cx, cy, rVal, aEnd);
                path += ` Q ${fmt(ctrl[0])} ${fmt(ctrl[1])} ${fmt(end[0])} ${fmt(end[1])}`;
            }
            return path + ' Z';
        }
        if (frameType === 'gothic-arch') {
            const halfW = r * 0.86;
            const springY = cy - r * 0.08;
            const botY = cy + r * 0.96;
            const apexY = cy - r * 0.98;
            return `M ${fmt(cx - halfW)} ${fmt(botY)} L ${fmt(cx - halfW)} ${fmt(springY)} Q ${fmt(cx - halfW * 0.86)} ${fmt(apexY + r * 0.25)} ${fmt(cx)} ${fmt(apexY)} Q ${fmt(cx + halfW * 0.86)} ${fmt(apexY + r * 0.25)} ${fmt(cx + halfW)} ${fmt(springY)} L ${fmt(cx + halfW)} ${fmt(botY)} Z`;
        }
        // Default: Circle
        return `M ${fmt(cx - r)} ${fmt(cy)} A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx + r)} ${fmt(cy)} A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx - r)} ${fmt(cy)} Z`;
    }

    function polar(cx, cy, r, rad) {
        return [cx + Math.cos(rad) * r, cy + Math.sin(rad) * r];
    }

    function renderMandalaSvg(rawCfg) {
        const cfg = normalizeConfig(rawCfg);
        const rng = mulberry32(cfg.seed);
        const W = 800, H = 800;
        const hasTitle = !!(cfg.mandalaShowFrameTitle && cfg.mandalaTitle.trim());
        const cx = 400;
        const cy = hasTitle ? 378 : 400;
        const baseMaxR = hasTitle ? 312 : (cfg.mandalaShowFrameTitle ? 328 : 346);
        const maxR = (cfg.outerFrame === 'scalloped' || cfg.outerFrame === 'heart') ? Math.round(baseMaxR * 0.96) : baseMaxR;
        const folds = cfg.symmetryFolds;
        const rings = cfg.ringComplexity;
        const sw = cfg.mandalaLineWeight;
        const ink = cfg.mandalaInkColor;
        const fillBg = cfg.mandalaPaperFill === 'transparent' ? 'none' : '#ffffff';
        const step = (Math.PI * 2) / folds;

        const frameD = buildOuterFramePath(cfg.outerFrame, cx, cy, maxR);
        const clipId = `op-mandala-clip-${cfg.seed}`;
        const elements = [];

        // Ring radii spaced gracefully from center to outer edge
        const style = cfg.mandalaStyle;
        const innerStart = style === 'floral-wreath' ? maxR * 0.44 : maxR * 0.13;
        const radii = [innerStart];
        for (let i = 1; i <= rings; i++) {
            radii.push(innerStart + ((maxR - innerStart) * i) / rings);
        }

        // Helper for repeating symmetric motif around cx, cy
        const emitSymmetric = (buildOne, countOverride, angleOffset) => {
            const count = countOverride || folds;
            const off = angleOffset || 0;
            const dAng = (Math.PI * 2) / count;
            for (let i = 0; i < count; i++) {
                const a = i * dAng + off;
                elements.push(buildOne(a, dAng, i));
            }
        };

        if (style === 'lotus-mandala') {
            // Central rosette flower
            elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(innerStart * 0.42)}" fill="${fillBg}"/>`);
            emitSymmetric((a, d) => {
                const p0 = polar(cx, cy, innerStart * 0.42, a - d * 0.34);
                const tip = polar(cx, cy, innerStart * 1.05, a);
                const p1 = polar(cx, cy, innerStart * 0.42, a + d * 0.34);
                return `<path d="M ${fmt(p0[0])} ${fmt(p0[1])} Q ${fmt(tip[0])} ${fmt(tip[1])} ${fmt(p1[0])} ${fmt(p1[1])}" fill="${fillBg}"/>`;
            });
            elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(innerStart)}" fill="none"/>`);

            for (let rIdx = 0; rIdx < rings; rIdx++) {
                const r0 = radii[rIdx], r1 = radii[rIdx + 1], rMid = (r0 + r1) * 0.5;
                const motif = (rIdx + Math.floor(rng() * 3)) % 3;
                const halfOff = (rIdx % 2 === 1) ? step * 0.5 : 0;

                elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(r1)}" fill="none"/>`);

                if (motif === 0) {
                    // Pointed lotus petals with inner nested vein petal
                    emitSymmetric((a, d) => {
                        const aL = a - d * 0.46, aR = a + d * 0.46;
                        const bL = polar(cx, cy, r0, aL), bR = polar(cx, cy, r0, aR);
                        const cL = polar(cx, cy, rMid, a - d * 0.32), cR = polar(cx, cy, rMid, a + d * 0.32);
                        const tip = polar(cx, cy, r1, a);
                        const iL = polar(cx, cy, r0 + (r1 - r0) * 0.14, a - d * 0.24);
                        const iR = polar(cx, cy, r0 + (r1 - r0) * 0.14, a + d * 0.24);
                        const iTip = polar(cx, cy, r0 + (r1 - r0) * 0.74, a);
                        return `<path d="M ${fmt(bL[0])} ${fmt(bL[1])} Q ${fmt(cL[0])} ${fmt(cL[1])} ${fmt(tip[0])} ${fmt(tip[1])} Q ${fmt(cR[0])} ${fmt(cR[1])} ${fmt(bR[0])} ${fmt(bR[1])} Z" fill="${fillBg}"/>` +
                            `<path d="M ${fmt(iL[0])} ${fmt(iL[1])} Q ${fmt(iTip[0])} ${fmt(iTip[1])} ${fmt(iR[0])} ${fmt(iR[1])} Z" fill="none"/>`;
                    }, folds, halfOff);
                } else if (motif === 1) {
                    // Scalloped arches + decorative pearl beads
                    emitSymmetric((a, d) => {
                        const p0 = polar(cx, cy, r0, a - d * 0.5), p1 = polar(cx, cy, r0, a + d * 0.5);
                        const ctrl = polar(cx, cy, r1 + (r1 - r0) * 0.35, a);
                        const bead = polar(cx, cy, r0 + (r1 - r0) * 0.48, a);
                        const br = Math.max(4, Math.min(11, (r1 - r0) * 0.19));
                        return `<path d="M ${fmt(p0[0])} ${fmt(p0[1])} Q ${fmt(ctrl[0])} ${fmt(ctrl[1])} ${fmt(p1[0])} ${fmt(p1[1])}" fill="${fillBg}"/>` +
                            `<circle cx="${fmt(bead[0])}" cy="${fmt(bead[1])}" r="${fmt(br)}" fill="${fillBg}"/>`;
                    }, folds, halfOff);
                } else {
                    // Teardrop medallions alternating with radiating dividers
                    emitSymmetric((a, d) => {
                        const s0 = polar(cx, cy, r0, a - d * 0.5), s1 = polar(cx, cy, r1, a - d * 0.5);
                        const tBase = polar(cx, cy, r0 + (r1 - r0) * 0.12, a);
                        const tTip = polar(cx, cy, r1 - (r1 - r0) * 0.1, a);
                        const wL = polar(cx, cy, rMid, a - d * 0.28), wR = polar(cx, cy, rMid, a + d * 0.28);
                        return `<line x1="${fmt(s0[0])}" y1="${fmt(s0[1])}" x2="${fmt(s1[0])}" y2="${fmt(s1[1])}"/>` +
                            `<path d="M ${fmt(tBase[0])} ${fmt(tBase[1])} Q ${fmt(wL[0])} ${fmt(wL[1])} ${fmt(tTip[0])} ${fmt(tTip[1])} Q ${fmt(wR[0])} ${fmt(wR[1])} ${fmt(tBase[0])} ${fmt(tBase[1])} Z" fill="${fillBg}"/>`;
                    }, folds, halfOff);
                }
            }
        } else if (style === 'rose-window') {
            // Cathedral Gothic stained-glass rose window with bold lead ribs, lancet arches & trefoil medallions
            const leadW = fmt(sw * 1.45);
            elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(innerStart * 0.55)}" fill="${fillBg}" stroke-width="${leadW}"/>`);
            elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(innerStart)}" fill="none" stroke-width="${leadW}"/>`);

            // Radiating leaded spokes from hub to rim
            emitSymmetric((a) => {
                const p0 = polar(cx, cy, innerStart * 0.55, a);
                const p1 = polar(cx, cy, maxR, a);
                return `<line x1="${fmt(p0[0])}" y1="${fmt(p0[1])}" x2="${fmt(p1[0])}" y2="${fmt(p1[1])}" stroke-width="${leadW}"/>`;
            });

            for (let rIdx = 0; rIdx < rings; rIdx++) {
                const r0 = radii[rIdx], r1 = radii[rIdx + 1], rMid = (r0 + r1) * 0.5;
                elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(r1)}" fill="none" stroke-width="${leadW}"/>`);
                const kind = (rIdx + Math.floor(rng() * 2)) % 3;

                if (kind === 0) {
                    // Gothic pointed lancet arches in every sector
                    emitSymmetric((a, d) => {
                        const a0 = a + d * 0.08, a1 = a + d * 0.92, aMid = a + d * 0.5;
                        const bL = polar(cx, cy, r0, a0), bR = polar(cx, cy, r0, a1);
                        const sL = polar(cx, cy, r0 + (r1 - r0) * 0.55, a0);
                        const sR = polar(cx, cy, r0 + (r1 - r0) * 0.55, a1);
                        const apex = polar(cx, cy, r1 - (r1 - r0) * 0.08, aMid);
                        const oc = polar(cx, cy, r0 + (r1 - r0) * 0.42, aMid);
                        const orad = Math.max(4, Math.min((r1 - r0) * 0.22, rMid * d * 0.24));
                        return `<path d="M ${fmt(bL[0])} ${fmt(bL[1])} L ${fmt(sL[0])} ${fmt(sL[1])} Q ${fmt(sL[0])} ${fmt(apex[1])} ${fmt(apex[0])} ${fmt(apex[1])} Q ${fmt(sR[0])} ${fmt(apex[1])} ${fmt(sR[0])} ${fmt(sR[1])} L ${fmt(bR[0])} ${fmt(bR[1])}" fill="none"/>` +
                            `<circle cx="${fmt(oc[0])}" cy="${fmt(oc[1])}" r="${fmt(orad)}" fill="${fillBg}"/>`;
                    });
                } else if (kind === 1) {
                    // Quatrefoil / oculus stained-glass medallions
                    emitSymmetric((a, d) => {
                        const aMid = a + d * 0.5;
                        const c = polar(cx, cy, rMid, aMid);
                        const rad = Math.max(6, Math.min((r1 - r0) * 0.36, rMid * d * 0.35));
                        const lobeR = rad * 0.46;
                        let lobes = `<circle cx="${fmt(c[0])}" cy="${fmt(c[1])}" r="${fmt(rad)}" fill="${fillBg}"/>`;
                        for (let k = 0; k < 4; k++) {
                            const la = aMid + (k * Math.PI) / 2;
                            const lp = polar(c[0], c[1], rad * 0.44, la);
                            lobes += `<circle cx="${fmt(lp[0])}" cy="${fmt(lp[1])}" r="${fmt(lobeR)}" fill="none"/>`;
                        }
                        return lobes;
                    });
                } else {
                    // Diamond leaded tracery + secondary mullions
                    emitSymmetric((a, d) => {
                        const aMid = a + d * 0.5;
                        const pIn = polar(cx, cy, r0, aMid);
                        const pOut = polar(cx, cy, r1, aMid);
                        const pL = polar(cx, cy, rMid, a);
                        const pR = polar(cx, cy, rMid, a + d);
                        return `<path d="M ${fmt(pIn[0])} ${fmt(pIn[1])} L ${fmt(pR[0])} ${fmt(pR[1])} L ${fmt(pOut[0])} ${fmt(pOut[1])} L ${fmt(pL[0])} ${fmt(pL[1])} Z" fill="none"/>`;
                    });
                }
            }
        } else if (style === 'geometric-star') {
            // Interlocking sacred-geometry star polygons, chevrons & faceted triangles
            elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(innerStart * 0.5)}" fill="${fillBg}"/>`);
            for (let rIdx = 0; rIdx < rings; rIdx++) {
                const r0 = radii[rIdx], r1 = radii[rIdx + 1], rMid = (r0 + r1) * 0.5;
                const off = (rIdx % 2 === 1) ? step * 0.5 : 0;
                const skip = Math.max(2, Math.min(Math.floor(folds / 3), 2 + (rIdx % 2) + Math.floor(rng() * 2)));

                // Outer star polygon ring
                const starPts = [];
                for (let i = 0; i < folds; i++) {
                    const pOuter = polar(cx, cy, r1, i * step + off);
                    const pInner = polar(cx, cy, r0 + (r1 - r0) * 0.34, (i + 0.5) * step + off);
                    starPts.push(`${fmt(pOuter[0])} ${fmt(pOuter[1])}`, `${fmt(pInner[0])} ${fmt(pInner[1])}`);
                }
                elements.push(`<polygon points="${starPts.join(' ')}" fill="none"/>`);

                // Interlocking geometric chords & chevron facets
                emitSymmetric((a, d) => {
                    const pA = polar(cx, cy, r0, a);
                    const pB = polar(cx, cy, r1, a);
                    const pC = polar(cx, cy, rMid, a + d * 0.5);
                    const pD = polar(cx, cy, r0, a + d);
                    const pSkip = polar(cx, cy, r1, a + d * skip);
                    return `<line x1="${fmt(pA[0])}" y1="${fmt(pA[1])}" x2="${fmt(pB[0])}" y2="${fmt(pB[1])}"/>` +
                        `<path d="M ${fmt(pA[0])} ${fmt(pA[1])} L ${fmt(pC[0])} ${fmt(pC[1])} L ${fmt(pD[0])} ${fmt(pD[1])}" fill="none"/>` +
                        (rIdx === rings - 1 ? `<line x1="${fmt(pB[0])}" y1="${fmt(pB[1])}" x2="${fmt(pSkip[0])}" y2="${fmt(pSkip[1])}" opacity="0.85"/>` : '');
                }, folds, off);
            }
        } else if (style === 'kaleidoscope') {
            // Edge-to-edge full-frame kaleidoscope mosaic clipped cleanly to frameD
            const extR = maxR * 1.44;
            const kRings = rings + 2;
            const kRadii = [extR * 0.09];
            for (let i = 1; i <= kRings; i++) kRadii.push(extR * 0.09 + ((extR * 0.91) * i) / kRings);

            emitSymmetric((a) => {
                const p1 = polar(cx, cy, extR, a);
                return `<line x1="${cx}" y1="${cy}" x2="${fmt(p1[0])}" y2="${fmt(p1[1])}"/>`;
            });

            for (let rIdx = 0; rIdx < kRings; rIdx++) {
                const r0 = kRadii[rIdx], r1 = kRadii[rIdx + 1], rMid = (r0 + r1) * 0.5;
                const off = (rIdx % 2) * (step * 0.5);
                const variant = (rIdx + Math.floor(rng() * 3)) % 3;

                emitSymmetric((a, d) => {
                    const p00 = polar(cx, cy, r0, a);
                    const p01 = polar(cx, cy, r0, a + d);
                    const p10 = polar(cx, cy, r1, a);
                    const p11 = polar(cx, cy, r1, a + d);
                    const pM = polar(cx, cy, rMid, a + d * 0.5);
                    if (variant === 0) {
                        return `<path d="M ${fmt(p00[0])} ${fmt(p00[1])} L ${fmt(pM[0])} ${fmt(pM[1])} L ${fmt(p11[0])} ${fmt(p11[1])} M ${fmt(p01[0])} ${fmt(p01[1])} L ${fmt(pM[0])} ${fmt(pM[1])} L ${fmt(p10[0])} ${fmt(p10[1])} M ${fmt(p10[0])} ${fmt(p10[1])} L ${fmt(p11[0])} ${fmt(p11[1])}" fill="none"/>`;
                    } else if (variant === 1) {
                        const cOut = polar(cx, cy, r1, a + d * 0.5);
                        const cIn = polar(cx, cy, r0, a + d * 0.5);
                        return `<path d="M ${fmt(p00[0])} ${fmt(p00[1])} Q ${fmt(pM[0])} ${fmt(pM[1])} ${fmt(p10[0])} ${fmt(p10[1])} L ${fmt(cOut[0])} ${fmt(cOut[1])} L ${fmt(p11[0])} ${fmt(p11[1])} M ${fmt(cIn[0])} ${fmt(cIn[1])} Q ${fmt(pM[0])} ${fmt(pM[1])} ${fmt(cOut[0])} ${fmt(cOut[1])}" fill="none"/>`;
                    } else {
                        const rad = Math.max(5, Math.min((r1 - r0) * 0.34, rMid * d * 0.32));
                        return `<path d="M ${fmt(p00[0])} ${fmt(p00[1])} L ${fmt(p11[0])} ${fmt(p11[1])} M ${fmt(p01[0])} ${fmt(p01[1])} L ${fmt(p10[0])} ${fmt(p10[1])}" fill="none"/>` +
                            `<circle cx="${fmt(pM[0])}" cy="${fmt(pM[1])}" r="${fmt(rad)}" fill="${fillBg}"/>`;
                    }
                }, folds, off);
            }
        } else if (style === 'celtic-knot') {
            // Double-lined braided interlacing ribbon bands, looped triquetra arches & knotwork corner beads
            const bandW = Math.max(8, Math.min(18, (maxR / Math.max(4, rings + 2)) * 0.28));
            const ribbonFill = fillBg !== 'none' ? fillBg : '#ffffff';
            elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(innerStart * 0.52)}" fill="${fillBg}"/>`);
            elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(innerStart)}" fill="none"/>`);

            // Central interwoven star-knot
            emitSymmetric((a, d) => {
                const p0 = polar(cx, cy, innerStart * 0.52, a);
                const p1 = polar(cx, cy, innerStart * 0.98, a + d * 0.5);
                const c = polar(cx, cy, innerStart * 1.16, a + d * 0.25);
                return `<path d="M ${fmt(p0[0])} ${fmt(p0[1])} Q ${fmt(c[0])} ${fmt(c[1])} ${fmt(p1[0])} ${fmt(p1[1])}" fill="none" stroke-width="${fmt(sw * 1.1)}"/>`;
            });

            for (let rIdx = 0; rIdx < rings; rIdx++) {
                const r0 = radii[rIdx], r1 = radii[rIdx + 1], rMid = (r0 + r1) * 0.5;
                const amp = Math.max(6, (r1 - r0) * 0.32);
                const weaveVariant = (rIdx + Math.floor(rng() * 2)) % 2;

                elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(r1)}" fill="none"/>`);

                if (weaveVariant === 0) {
                    // Braided dual sine-wave interlacing ribbon pair (double-lined hollow strapwork)
                    const halfRibbon = Math.max(4, Math.min(bandW * 0.5, (r1 - r0) * 0.16));
                    const stepsPerFold = 6;
                    const totalSteps = folds * stepsPerFold;
                    const buildWaveRibbon = (phase, offsetR) => {
                        const pts = [];
                        for (let s = 0; s <= totalSteps; s++) {
                            const ang = (s / totalSteps) * Math.PI * 2;
                            const rr = rMid + Math.sin(ang * folds + phase) * amp + offsetR;
                            pts.push(polar(cx, cy, rr, ang));
                        }
                        return `M ${pts.map(p => `${fmt(p[0])} ${fmt(p[1])}`).join(' L ')} Z`;
                    };
                    // Wave A outer/inner rails
                    elements.push(`<path d="${buildWaveRibbon(0, halfRibbon)}" fill="none"/>`);
                    elements.push(`<path d="${buildWaveRibbon(0, -halfRibbon)}" fill="none"/>`);
                    // Wave B over-pass knockout + rails
                    elements.push(`<path d="${buildWaveRibbon(Math.PI, 0)}" fill="none" stroke="${ribbonFill}" stroke-width="${fmt(halfRibbon * 2 - sw * 0.4)}"/>`);
                    elements.push(`<path d="${buildWaveRibbon(Math.PI, halfRibbon)}" fill="none"/>`);
                    elements.push(`<path d="${buildWaveRibbon(Math.PI, -halfRibbon)}" fill="none"/>`);
                    // Re-weave alternating crossings over Wave B
                    emitSymmetric((a, d) => {
                        const ca = a + d * 0.25;
                        const p1 = polar(cx, cy, rMid + amp * 0.65, ca - d * 0.14);
                        const p2 = polar(cx, cy, rMid - amp * 0.65, ca + d * 0.14);
                        const bead = polar(cx, cy, rMid, a);
                        const br = Math.max(3.5, Math.min(8, (r1 - r0) * 0.14));
                        return `<line x1="${fmt(p1[0])}" y1="${fmt(p1[1])}" x2="${fmt(p2[0])}" y2="${fmt(p2[1])}" stroke="${ribbonFill}" stroke-width="${fmt(halfRibbon * 1.9)}"/>` +
                            `<circle cx="${fmt(bead[0])}" cy="${fmt(bead[1])}" r="${fmt(br)}" fill="${fillBg}"/>`;
                    });
                } else {
                    // Triquetra-inspired looped Celtic arches + corner beads
                    emitSymmetric((a, d) => {
                        const aL = a - d * 0.42, aR = a + d * 0.42;
                        const bL = polar(cx, cy, r0 + 4, aL);
                        const bR = polar(cx, cy, r0 + 4, aR);
                        const top = polar(cx, cy, r1 - 4, a);
                        const cL = polar(cx, cy, r1 + (r1 - r0) * 0.18, a - d * 0.34);
                        const cR = polar(cx, cy, r1 + (r1 - r0) * 0.18, a + d * 0.34);
                        const iL = polar(cx, cy, r0 + (r1 - r0) * 0.2, a - d * 0.22);
                        const iR = polar(cx, cy, r0 + (r1 - r0) * 0.2, a + d * 0.22);
                        const iTop = polar(cx, cy, r1 - (r1 - r0) * 0.22, a);
                        const bead = polar(cx, cy, r0 + (r1 - r0) * 0.5, a + d * 0.5);
                        const br = Math.max(4, Math.min(9, (r1 - r0) * 0.15));
                        return `<path d="M ${fmt(bL[0])} ${fmt(bL[1])} Q ${fmt(cL[0])} ${fmt(cL[1])} ${fmt(top[0])} ${fmt(top[1])} Q ${fmt(cR[0])} ${fmt(cR[1])} ${fmt(bR[0])} ${fmt(bR[1])}" fill="none"/>` +
                            `<path d="M ${fmt(iL[0])} ${fmt(iL[1])} Q ${fmt(iTop[0])} ${fmt(iTop[1])} ${fmt(iR[0])} ${fmt(iR[1])} Z" fill="${fillBg}"/>` +
                            `<circle cx="${fmt(bead[0])}" cy="${fmt(bead[1])}" r="${fmt(br)}" fill="${fillBg}"/>`;
                    });
                }
            }
        } else if (style === 'sunburst-aztec') {
            // Central radiant sun core surrounded by alternating straight rays, wavy flames & stepped fretwork bands
            const coreR = maxR * 0.21;
            elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(coreR)}" fill="${fillBg}" stroke-width="${fmt(sw * 1.25)}"/>`);
            elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(coreR * 0.72)}" fill="none"/>`);
            elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(coreR * 0.32)}" fill="${fillBg}"/>`);
            emitSymmetric((a, d) => {
                const p0 = polar(cx, cy, coreR * 0.32, a);
                const p1 = polar(cx, cy, coreR * 0.72, a);
                const p2 = polar(cx, cy, coreR * 0.52, a + d * 0.5);
                return `<line x1="${fmt(p0[0])}" y1="${fmt(p0[1])}" x2="${fmt(p1[0])}" y2="${fmt(p1[1])}"/>` +
                    `<circle cx="${fmt(p2[0])}" cy="${fmt(p2[1])}" r="${fmt(Math.max(3, coreR * 0.08))}" fill="${fillBg}"/>`;
            });

            const sunRadii = [coreR];
            for (let i = 1; i <= rings; i++) {
                sunRadii.push(coreR + ((maxR - coreR) * i) / rings);
            }

            for (let rIdx = 0; rIdx < rings; rIdx++) {
                const r0 = sunRadii[rIdx], r1 = sunRadii[rIdx + 1], rMid = (r0 + r1) * 0.5;
                const bandType = (rIdx + Math.floor(rng() * 2)) % 3;
                elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(r1)}" fill="none"/>`);

                if (bandType === 0) {
                    // Alternating sharp triangular sun rays & sinusoidal flame tongues
                    emitSymmetric((a, d, idx) => {
                        if (idx % 2 === 0) {
                            const bL = polar(cx, cy, r0, a - d * 0.42);
                            const bR = polar(cx, cy, r0, a + d * 0.42);
                            const tip = polar(cx, cy, r1 - 2, a);
                            const mid = polar(cx, cy, r0, a);
                            return `<path d="M ${fmt(bL[0])} ${fmt(bL[1])} L ${fmt(tip[0])} ${fmt(tip[1])} L ${fmt(bR[0])} ${fmt(bR[1])} Z" fill="${fillBg}"/>` +
                                `<line x1="${fmt(mid[0])}" y1="${fmt(mid[1])}" x2="${fmt(tip[0])}" y2="${fmt(tip[1])}"/>`;
                        } else {
                            const bL = polar(cx, cy, r0, a - d * 0.34);
                            const bR = polar(cx, cy, r0, a + d * 0.34);
                            const c1L = polar(cx, cy, r0 + (r1 - r0) * 0.38, a - d * 0.52);
                            const c2L = polar(cx, cy, r0 + (r1 - r0) * 0.68, a + d * 0.16);
                            const c1R = polar(cx, cy, r0 + (r1 - r0) * 0.38, a + d * 0.18);
                            const c2R = polar(cx, cy, r0 + (r1 - r0) * 0.68, a + d * 0.52);
                            const tip = polar(cx, cy, r1 - 2, a);
                            return `<path d="M ${fmt(bL[0])} ${fmt(bL[1])} C ${fmt(c1L[0])} ${fmt(c1L[1])}, ${fmt(c2L[0])} ${fmt(c2L[1])}, ${fmt(tip[0])} ${fmt(tip[1])} C ${fmt(c2R[0])} ${fmt(c2R[1])}, ${fmt(c1R[0])} ${fmt(c1R[1])}, ${fmt(bR[0])} ${fmt(bR[1])} Z" fill="${fillBg}"/>`;
                        }
                    });
                } else if (bandType === 1) {
                    // Stepped Aztec fretwork & nested chevrons
                    emitSymmetric((a, d) => {
                        const p0 = polar(cx, cy, r0, a);
                        const p1 = polar(cx, cy, rMid, a + d * 0.12);
                        const p2 = polar(cx, cy, rMid, a + d * 0.38);
                        const p3 = polar(cx, cy, r1 - (r1 - r0) * 0.14, a + d * 0.38);
                        const p4 = polar(cx, cy, r1 - (r1 - r0) * 0.14, a + d * 0.62);
                        const p5 = polar(cx, cy, rMid, a + d * 0.62);
                        const p6 = polar(cx, cy, rMid, a + d * 0.88);
                        const p7 = polar(cx, cy, r0, a + d);
                        const dot = polar(cx, cy, r0 + (r1 - r0) * 0.28, a + d * 0.5);
                        return `<path d="M ${fmt(p0[0])} ${fmt(p0[1])} L ${fmt(p1[0])} ${fmt(p1[1])} L ${fmt(p2[0])} ${fmt(p2[1])} L ${fmt(p3[0])} ${fmt(p3[1])} L ${fmt(p4[0])} ${fmt(p4[1])} L ${fmt(p5[0])} ${fmt(p5[1])} L ${fmt(p6[0])} ${fmt(p6[1])} L ${fmt(p7[0])} ${fmt(p7[1])}" fill="none"/>` +
                            `<circle cx="${fmt(dot[0])}" cy="${fmt(dot[1])}" r="${fmt(Math.max(3.5, (r1 - r0) * 0.11))}" fill="${fillBg}"/>`;
                    });
                } else {
                    // Bold double-chevron solar triangles
                    emitSymmetric((a, d) => {
                        const a0 = a, a1 = a + d * 0.5, a2 = a + d;
                        const p0 = polar(cx, cy, r0, a0);
                        const pPeak = polar(cx, cy, r1, a1);
                        const p2 = polar(cx, cy, r0, a2);
                        const i0 = polar(cx, cy, r0 + (r1 - r0) * 0.16, a0 + d * 0.18);
                        const iPeak = polar(cx, cy, r1 - (r1 - r0) * 0.24, a1);
                        const i2 = polar(cx, cy, r0 + (r1 - r0) * 0.16, a2 - d * 0.18);
                        return `<path d="M ${fmt(p0[0])} ${fmt(p0[1])} L ${fmt(pPeak[0])} ${fmt(pPeak[1])} L ${fmt(p2[0])} ${fmt(p2[1])}" fill="none"/>` +
                            `<path d="M ${fmt(i0[0])} ${fmt(i0[1])} L ${fmt(iPeak[0])} ${fmt(iPeak[1])} L ${fmt(i2[0])} ${fmt(i2[1])} Z" fill="${fillBg}"/>`;
                    });
                }
            }
        } else if (style === 'art-deco-fan') {
            // Gatsby-style concentric overlapping fan scallops, stepped sunburst arches & leaded diamond ribs
            const leadW = fmt(sw * 1.2);
            elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(innerStart * 0.5)}" fill="${fillBg}" stroke-width="${leadW}"/>`);
            elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(innerStart)}" fill="none" stroke-width="${leadW}"/>`);

            const extR = maxR * 1.38;
            const dRadii = [innerStart];
            const dRings = rings + 1;
            for (let i = 1; i <= dRings; i++) dRadii.push(innerStart + ((extR - innerStart) * i) / dRings);

            for (let rIdx = 0; rIdx < dRings; rIdx++) {
                const r0 = dRadii[rIdx], r1 = dRadii[rIdx + 1], rMid = (r0 + r1) * 0.5;
                const off = (rIdx % 2 === 1) ? step * 0.5 : 0;
                const mode = (rIdx + Math.floor(rng() * 2)) % 3;

                if (mode === 0) {
                    // Overlapping Gatsby fan scallops with 3 nested curved ribs + radiating spokes
                    emitSymmetric((a, d) => {
                        const base = polar(cx, cy, r0, a);
                        const aL = a - d * 0.5, aR = a + d * 0.5;
                        const pL = polar(cx, cy, rMid, aL);
                        const pR = polar(cx, cy, rMid, aR);
                        const cOut = polar(cx, cy, r1 + (r1 - r0) * 0.28, a);
                        let s = `<path d="M ${fmt(base[0])} ${fmt(base[1])} L ${fmt(pL[0])} ${fmt(pL[1])} Q ${fmt(cOut[0])} ${fmt(cOut[1])} ${fmt(pR[0])} ${fmt(pR[1])} Z" fill="${fillBg}" stroke-width="${leadW}"/>`;
                        for (let k = 1; k <= 3; k++) {
                            const frac = k / 4;
                            const kL = polar(cx, cy, r0 + (rMid - r0) * frac, a - d * 0.5 * frac);
                            const kR = polar(cx, cy, r0 + (rMid - r0) * frac, a + d * 0.5 * frac);
                            const kC = polar(cx, cy, r0 + (r1 - r0) * (frac * 1.15), a);
                            s += `<path d="M ${fmt(kL[0])} ${fmt(kL[1])} Q ${fmt(kC[0])} ${fmt(kC[1])} ${fmt(kR[0])} ${fmt(kR[1])}" fill="none"/>`;
                        }
                        for (let ray = -2; ray <= 2; ray++) {
                            const ra = a + d * 0.18 * ray;
                            const rEnd = polar(cx, cy, r0 + (r1 - r0) * (1 - Math.abs(ray) * 0.14), ra);
                            s += `<line x1="${fmt(base[0])}" y1="${fmt(base[1])}" x2="${fmt(rEnd[0])}" y2="${fmt(rEnd[1])}"/>`;
                        }
                        return s;
                    }, folds, off);
                } else if (mode === 1) {
                    // Stepped skyscraper Deco arches & crisp diamond leaded mullions
                    elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(r1)}" fill="none" stroke-width="${leadW}"/>`);
                    emitSymmetric((a, d) => {
                        const p0 = polar(cx, cy, r0, a - d * 0.44);
                        const p1 = polar(cx, cy, r0 + (r1 - r0) * 0.45, a - d * 0.44);
                        const p2 = polar(cx, cy, r0 + (r1 - r0) * 0.45, a - d * 0.24);
                        const p3 = polar(cx, cy, r0 + (r1 - r0) * 0.78, a - d * 0.24);
                        const pTop = polar(cx, cy, r1 - 2, a);
                        const p4 = polar(cx, cy, r0 + (r1 - r0) * 0.78, a + d * 0.24);
                        const p5 = polar(cx, cy, r0 + (r1 - r0) * 0.45, a + d * 0.24);
                        const p6 = polar(cx, cy, r0 + (r1 - r0) * 0.45, a + d * 0.44);
                        const p7 = polar(cx, cy, r0, a + d * 0.44);
                        const cDia = polar(cx, cy, rMid, a);
                        const dL = polar(cx, cy, rMid, a - d * 0.12);
                        const dR = polar(cx, cy, rMid, a + d * 0.12);
                        const dIn = polar(cx, cy, r0 + (r1 - r0) * 0.2, a);
                        const dOut = polar(cx, cy, r0 + (r1 - r0) * 0.74, a);
                        return `<path d="M ${fmt(p0[0])} ${fmt(p0[1])} L ${fmt(p1[0])} ${fmt(p1[1])} L ${fmt(p2[0])} ${fmt(p2[1])} L ${fmt(p3[0])} ${fmt(p3[1])} L ${fmt(pTop[0])} ${fmt(pTop[1])} L ${fmt(p4[0])} ${fmt(p4[1])} L ${fmt(p5[0])} ${fmt(p5[1])} L ${fmt(p6[0])} ${fmt(p6[1])} L ${fmt(p7[0])} ${fmt(p7[1])}" fill="${fillBg}"/>` +
                            `<path d="M ${fmt(dIn[0])} ${fmt(dIn[1])} L ${fmt(dR[0])} ${fmt(dR[1])} L ${fmt(dOut[0])} ${fmt(dOut[1])} L ${fmt(dL[0])} ${fmt(dL[1])} Z" fill="none"/>`;
                    }, folds, off);
                } else {
                    // Crisp Art Deco geometric chevron ribs + double border rails
                    elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(r1)}" fill="none" stroke-width="${leadW}"/>`);
                    elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(r1 - 8)}" fill="none"/>`);
                    emitSymmetric((a, d) => {
                        const s0 = polar(cx, cy, r0, a);
                        const s1 = polar(cx, cy, r1, a);
                        const cL = polar(cx, cy, rMid, a + d * 0.25);
                        const cR = polar(cx, cy, rMid, a + d * 0.75);
                        const mIn = polar(cx, cy, r0, a + d * 0.5);
                        const mOut = polar(cx, cy, r1 - 8, a + d * 0.5);
                        return `<line x1="${fmt(s0[0])}" y1="${fmt(s0[1])}" x2="${fmt(s1[0])}" y2="${fmt(s1[1])}"/>` +
                            `<path d="M ${fmt(mIn[0])} ${fmt(mIn[1])} L ${fmt(cL[0])} ${fmt(cL[1])} L ${fmt(mOut[0])} ${fmt(mOut[1])} L ${fmt(cR[0])} ${fmt(cR[1])} Z" fill="${fillBg}"/>`;
                    }, folds, off);
                }
            }
        } else if (style === 'crystal-snowflake') {
            // Delicate radial crystalline arms with multi-tiered branching chevron needles & ice prism plates
            const coreR = maxR * 0.15;
            const hexPts = [];
            for (let i = 0; i < folds; i++) {
                const p = polar(cx, cy, coreR, i * step);
                hexPts.push(`${fmt(p[0])} ${fmt(p[1])}`);
            }
            elements.push(`<polygon points="${hexPts.join(' ')}" fill="${fillBg}" stroke-width="${fmt(sw * 1.2)}"/>`);
            elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(coreR * 0.45)}" fill="${fillBg}"/>`);

            const branchTiers = Math.max(2, rings);
            const armHalfW = Math.max(4, Math.min(11, (maxR * 0.032)));
            const seedShift = 0.04 + rng() * 0.08;

            emitSymmetric((a, d) => {
                let s = '';
                const pBaseL = polar(cx, cy, coreR * 0.92, a - d * 0.10);
                const pBaseR = polar(cx, cy, coreR * 0.92, a + d * 0.10);
                const pTip = polar(cx, cy, maxR * 0.94, a);
                const pSpine0 = polar(cx, cy, coreR * 0.45, a);
                // Hollow faceted main crystal spine
                s += `<path d="M ${fmt(pBaseL[0])} ${fmt(pBaseL[1])} L ${fmt(pTip[0])} ${fmt(pTip[1])} L ${fmt(pBaseR[0])} ${fmt(pBaseR[1])} Z" fill="${fillBg}"/>`;
                s += `<line x1="${fmt(pSpine0[0])}" y1="${fmt(pSpine0[1])}" x2="${fmt(pTip[0])}" y2="${fmt(pTip[1])}"/>`;

                // Multi-tiered chevron crystal needles & diamond ice plates along each arm
                for (let t = 1; t <= branchTiers; t++) {
                    const frac = 0.24 + (t / (branchTiers + 0.6)) * 0.66;
                    const rNode = maxR * frac;
                    const branchLen = maxR * (0.28 - frac * 0.14 + seedShift * (t % 2 === 0 ? 1 : -0.3));
                    const node = polar(cx, cy, rNode, a);
                    const bAng = Math.min(d * 0.44, 0.56);

                    for (const side of [-1, 1]) {
                        const tipB = polar(node[0], node[1], branchLen, a + side * bAng);
                        const wA = polar(node[0], node[1], branchLen * 0.46, a + side * (bAng * 0.68));
                        const wB = polar(node[0], node[1], branchLen * 0.46, a + side * (bAng * 1.26));
                        s += `<path d="M ${fmt(node[0])} ${fmt(node[1])} L ${fmt(wA[0])} ${fmt(wA[1])} L ${fmt(tipB[0])} ${fmt(tipB[1])} L ${fmt(wB[0])} ${fmt(wB[1])} Z" fill="${fillBg}"/>`;
                    }

                    // Diamond prism plate centered on the arm junction
                    const pr = Math.max(6, Math.min(18, armHalfW * (1.7 - frac * 0.6)));
                    const pIn = polar(cx, cy, rNode - pr, a);
                    const pOut = polar(cx, cy, rNode + pr, a);
                    const pL = polar(node[0], node[1], pr * 0.72, a - Math.PI / 2);
                    const pR = polar(node[0], node[1], pr * 0.72, a + Math.PI / 2);
                    s += `<path d="M ${fmt(pIn[0])} ${fmt(pIn[1])} L ${fmt(pR[0])} ${fmt(pR[1])} L ${fmt(pOut[0])} ${fmt(pOut[1])} L ${fmt(pL[0])} ${fmt(pL[1])} Z" fill="${fillBg}"/>`;
                }

                // Star-prism tip crystal
                const tipC = polar(cx, cy, maxR * 0.90, a);
                const tipR = Math.max(8, maxR * 0.042);
                const tPts = [];
                for (let k = 0; k < 6; k++) {
                    const tp = polar(tipC[0], tipC[1], tipR, a + (k * Math.PI) / 3);
                    tPts.push(`${fmt(tp[0])} ${fmt(tp[1])}`);
                }
                s += `<polygon points="${tPts.join(' ')}" fill="${fillBg}"/>`;

                // Secondary shorter intermediate crystalline spear
                const subA = a + d * 0.5;
                const subTip = polar(cx, cy, maxR * (0.48 + (rings - 3) * 0.05), subA);
                const subL = polar(cx, cy, maxR * 0.34, subA - d * 0.14);
                const subR = polar(cx, cy, maxR * 0.34, subA + d * 0.14);
                const subBase = polar(cx, cy, coreR, subA);
                s += `<path d="M ${fmt(subBase[0])} ${fmt(subBase[1])} L ${fmt(subL[0])} ${fmt(subL[1])} L ${fmt(subTip[0])} ${fmt(subTip[1])} L ${fmt(subR[0])} ${fmt(subR[1])} Z" fill="${fillBg}"/>`;
                return s;
            });
        } else if (style === 'moroccan-tile') {
            // Islamic-inspired Zellige geometric tilework: multi-point stars, interlocking kites & nested rosettes
            const extR = maxR * 1.44;
            const zRings = rings + 2;
            const zRadii = [extR * 0.10];
            for (let i = 1; i <= zRings; i++) zRadii.push(extR * 0.10 + ((extR * 0.90) * i) / zRings);

            // Central multi-point Islamic star rosette
            const starPts = [];
            for (let i = 0; i < folds; i++) {
                const pO = polar(cx, cy, zRadii[0] * 1.15, i * step);
                const pI = polar(cx, cy, zRadii[0] * 0.56, (i + 0.5) * step);
                starPts.push(`${fmt(pO[0])} ${fmt(pO[1])}`, `${fmt(pI[0])} ${fmt(pI[1])}`);
            }
            elements.push(`<polygon points="${starPts.join(' ')}" fill="${fillBg}"/>`);

            for (let rIdx = 0; rIdx < zRings; rIdx++) {
                const r0 = zRadii[rIdx], r1 = zRadii[rIdx + 1], rMid = (r0 + r1) * 0.5;
                const off = (rIdx % 2 === 1) ? step * 0.5 : 0;
                const pat = (rIdx + Math.floor(rng() * 2)) % 3;

                if (pat === 0) {
                    // Interlocking Zellige kite-and-cross tessellation cells
                    emitSymmetric((a, d) => {
                        const pIn = polar(cx, cy, r0, a);
                        const pL = polar(cx, cy, r0 + (r1 - r0) * 0.42, a - d * 0.34);
                        const pR = polar(cx, cy, r0 + (r1 - r0) * 0.42, a + d * 0.34);
                        const pOut = polar(cx, cy, r1, a);
                        const pNext = polar(cx, cy, rMid, a + d * 0.5);
                        const pNextOut = polar(cx, cy, r1, a + d * 0.5);
                        const pNextIn = polar(cx, cy, r0, a + d * 0.5);
                        return `<path d="M ${fmt(pIn[0])} ${fmt(pIn[1])} L ${fmt(pR[0])} ${fmt(pR[1])} L ${fmt(pOut[0])} ${fmt(pOut[1])} L ${fmt(pL[0])} ${fmt(pL[1])} Z" fill="${fillBg}"/>` +
                            `<path d="M ${fmt(pR[0])} ${fmt(pR[1])} L ${fmt(pNext[0])} ${fmt(pNext[1])} M ${fmt(pNextIn[0])} ${fmt(pNextIn[1])} L ${fmt(pNextOut[0])} ${fmt(pNextOut[1])}" fill="none"/>`;
                    }, folds, off);
                } else if (pat === 1) {
                    // Nested 8-point rosette stars centered in each ring cell
                    const polyOuter = [];
                    for (let i = 0; i < folds; i++) {
                        const po = polar(cx, cy, r1, i * step + off);
                        polyOuter.push(`${fmt(po[0])} ${fmt(po[1])}`);
                    }
                    elements.push(`<polygon points="${polyOuter.join(' ')}" fill="none"/>`);
                    emitSymmetric((a, d) => {
                        const c = polar(cx, cy, rMid, a + d * 0.5);
                        const sR = Math.max(7, Math.min((r1 - r0) * 0.42, rMid * d * 0.38));
                        const pts = [];
                        for (let k = 0; k < 8; k++) {
                            const ka = a + (k * Math.PI) / 4;
                            const po = polar(c[0], c[1], sR, ka);
                            const pi = polar(c[0], c[1], sR * 0.48, ka + Math.PI / 8);
                            pts.push(`${fmt(po[0])} ${fmt(po[1])}`, `${fmt(pi[0])} ${fmt(pi[1])}`);
                        }
                        const s0 = polar(cx, cy, r0, a);
                        const s1 = polar(cx, cy, r1, a);
                        return `<line x1="${fmt(s0[0])}" y1="${fmt(s0[1])}" x2="${fmt(s1[0])}" y2="${fmt(s1[1])}"/>` +
                            `<polygon points="${pts.join(' ')}" fill="${fillBg}"/>`;
                    }, folds, off);
                } else {
                    // Interlaced polygonal star-grid chords
                    emitSymmetric((a, d) => {
                        const a0 = a, a1 = a + d;
                        const p00 = polar(cx, cy, r0, a0);
                        const p01 = polar(cx, cy, r0, a1);
                        const p10 = polar(cx, cy, r1, a0);
                        const p11 = polar(cx, cy, r1, a1);
                        const qL = polar(cx, cy, rMid, a0 + d * 0.25);
                        const qR = polar(cx, cy, rMid, a0 + d * 0.75);
                        const mIn = polar(cx, cy, r0, a0 + d * 0.5);
                        const mOut = polar(cx, cy, r1, a0 + d * 0.5);
                        return `<path d="M ${fmt(p00[0])} ${fmt(p00[1])} L ${fmt(qL[0])} ${fmt(qL[1])} L ${fmt(p10[0])} ${fmt(p10[1])} L ${fmt(mOut[0])} ${fmt(mOut[1])} L ${fmt(p11[0])} ${fmt(p11[1])} L ${fmt(qR[0])} ${fmt(qR[1])} L ${fmt(p01[0])} ${fmt(p01[1])}" fill="none"/>` +
                            `<path d="M ${fmt(mIn[0])} ${fmt(mIn[1])} L ${fmt(qL[0])} ${fmt(qL[1])} L ${fmt(mOut[0])} ${fmt(mOut[1])} L ${fmt(qR[0])} ${fmt(qR[1])} Z" fill="${fillBg}"/>`;
                    }, folds, off);
                }
            }
        } else if (style === 'butterfly-ring') {
            // Radial garland of symmetrical detailed butterflies alternating with curling vines, leaves & open blossoms
            elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(innerStart * 0.52)}" fill="${fillBg}"/>`);
            // Central blossom
            emitSymmetric((a, d) => {
                const pC = polar(cx, cy, innerStart * 0.85, a);
                const pR = Math.max(8, Math.min(18, innerStart * d * 0.36));
                return `<circle cx="${fmt(pC[0])}" cy="${fmt(pC[1])}" r="${fmt(pR)}" fill="${fillBg}"/>`;
            });
            elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(innerStart * 0.52)}" fill="${fillBg}"/>`);

            const bRings = Math.max(1, Math.min(2, rings >= 6 ? 2 : 1));
            const outerBandR = bRings === 2 ? maxR * 0.76 : maxR * 0.64;
            const vineR = maxR * 0.36;

            // Delicate decorative vine guide rings
            elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(vineR)}" fill="none"/>`);
            elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(maxR * 0.91)}" fill="none" stroke-dasharray="${fmt(sw * 2.5)} ${fmt(sw * 2)}"/>`);

            // Inner botanical vine & blossoms
            emitSymmetric((a, d) => {
                const p0 = polar(cx, cy, innerStart * 1.15, a);
                const p1 = polar(cx, cy, vineR, a + d * 0.5);
                const c = polar(cx, cy, (innerStart + vineR) * 0.55, a + d * 0.15);
                const fl = polar(cx, cy, vineR, a);
                const flR = Math.max(7, Math.min(16, vineR * d * 0.25));
                let s = `<path d="M ${fmt(p0[0])} ${fmt(p0[1])} Q ${fmt(c[0])} ${fmt(c[1])} ${fmt(p1[0])} ${fmt(p1[1])}" fill="none"/>`;
                for (let p = 0; p < 5; p++) {
                    const pa = a + (p * Math.PI * 2) / 5;
                    const pp = polar(fl[0], fl[1], flR * 0.65, pa);
                    s += `<circle cx="${fmt(pp[0])}" cy="${fmt(pp[1])}" r="${fmt(flR * 0.48)}" fill="${fillBg}"/>`;
                }
                s += `<circle cx="${fmt(fl[0])}" cy="${fmt(fl[1])}" r="${fmt(flR * 0.32)}" fill="${fillBg}"/>`;
                return s;
            });

            // Helper to render one symmetrical detailed butterfly oriented radially at (rPos, ang)
            const buildButterfly = (rPos, ang, scalePx) => {
                const deg = (ang * 180) / Math.PI + 90;
                const pos = polar(cx, cy, rPos, ang);
                const s = scalePx;
                return `<g transform="translate(${fmt(pos[0])} ${fmt(pos[1])}) rotate(${fmt(deg)})">` +
                    // Upper wings
                    `<path d="M 0 ${fmt(-s * 0.15)} C ${fmt(-s * 0.55)} ${fmt(-s * 0.95)}, ${fmt(-s * 1.18)} ${fmt(-s * 0.55)}, ${fmt(-s * 0.88)} ${fmt(s * 0.08)} C ${fmt(-s * 0.64)} ${fmt(s * 0.28)}, ${fmt(-s * 0.22)} ${fmt(s * 0.14)}, 0 ${fmt(s * 0.08)} Z" fill="${fillBg}"/>` +
                    `<path d="M 0 ${fmt(-s * 0.15)} C ${fmt(s * 0.55)} ${fmt(-s * 0.95)}, ${fmt(s * 1.18)} ${fmt(-s * 0.55)}, ${fmt(s * 0.88)} ${fmt(s * 0.08)} C ${fmt(s * 0.64)} ${fmt(s * 0.28)}, ${fmt(s * 0.22)} ${fmt(s * 0.14)}, 0 ${fmt(s * 0.08)} Z" fill="${fillBg}"/>` +
                    // Lower wings
                    `<path d="M 0 ${fmt(s * 0.08)} C ${fmt(-s * 0.78)} ${fmt(s * 0.16)}, ${fmt(-s * 0.72)} ${fmt(s * 0.84)}, ${fmt(-s * 0.22)} ${fmt(s * 0.72)} C ${fmt(-s * 0.06)} ${fmt(s * 0.66)}, 0 ${fmt(s * 0.42)}, 0 ${fmt(s * 0.24)} Z" fill="${fillBg}"/>` +
                    `<path d="M 0 ${fmt(s * 0.08)} C ${fmt(s * 0.78)} ${fmt(s * 0.16)}, ${fmt(s * 0.72)} ${fmt(s * 0.84)}, ${fmt(s * 0.22)} ${fmt(s * 0.72)} C ${fmt(s * 0.06)} ${fmt(s * 0.66)}, 0 ${fmt(s * 0.42)}, 0 ${fmt(s * 0.24)} Z" fill="${fillBg}"/>` +
                    // Inner wing teardrop markings
                    `<ellipse cx="${fmt(-s * 0.52)}" cy="${fmt(-s * 0.26)}" rx="${fmt(s * 0.22)}" ry="${fmt(s * 0.14)}" transform="rotate(-24 ${fmt(-s * 0.52)} ${fmt(-s * 0.26)})" fill="none"/>` +
                    `<ellipse cx="${fmt(s * 0.52)}" cy="${fmt(-s * 0.26)}" rx="${fmt(s * 0.22)}" ry="${fmt(s * 0.14)}" transform="rotate(24 ${fmt(s * 0.52)} ${fmt(-s * 0.26)})" fill="none"/>` +
                    `<circle cx="${fmt(-s * 0.34)}" cy="${fmt(s * 0.42)}" r="${fmt(s * 0.13)}" fill="none"/>` +
                    `<circle cx="${fmt(s * 0.34)}" cy="${fmt(s * 0.42)}" r="${fmt(s * 0.13)}" fill="none"/>` +
                    // Body & curled antennae
                    `<ellipse cx="0" cy="${fmt(s * 0.12)}" rx="${fmt(s * 0.09)}" ry="${fmt(s * 0.38)}" fill="${fillBg}"/>` +
                    `<circle cx="0" cy="${fmt(-s * 0.32)}" r="${fmt(s * 0.11)}" fill="${fillBg}"/>` +
                    `<path d="M ${fmt(-s * 0.05)} ${fmt(-s * 0.42)} Q ${fmt(-s * 0.22)} ${fmt(-s * 0.74)} ${fmt(-s * 0.38)} ${fmt(-s * 0.68)}" fill="none"/>` +
                    `<path d="M ${fmt(s * 0.05)} ${fmt(-s * 0.42)} Q ${fmt(s * 0.22)} ${fmt(-s * 0.74)} ${fmt(s * 0.38)} ${fmt(-s * 0.68)}" fill="none"/>` +
                    `</g>`;
            };

            const bfCount = Math.max(6, Math.min(12, folds));
            const bfStep = (Math.PI * 2) / bfCount;
            const bfSize = Math.max(24, Math.min(54, (outerBandR * bfStep) * 0.36));
            const rngTilt = (rng() - 0.5) * 0.12;

            emitSymmetric((a, d) => {
                let s = buildButterfly(outerBandR, a + rngTilt, bfSize);
                // Alternating floral sprig + curling vine between butterflies
                const midA = a + d * 0.5;
                const stem0 = polar(cx, cy, vineR, midA);
                const stem1 = polar(cx, cy, maxR * 0.84, midA);
                const cS = polar(cx, cy, outerBandR, midA + d * 0.14);
                const lf1 = polar(cx, cy, outerBandR * 0.88, midA - d * 0.16);
                const lf2 = polar(cx, cy, outerBandR * 1.02, midA + d * 0.16);
                s += `<path d="M ${fmt(stem0[0])} ${fmt(stem0[1])} Q ${fmt(cS[0])} ${fmt(cS[1])} ${fmt(stem1[0])} ${fmt(stem1[1])}" fill="none"/>`;
                s += `<path d="M ${fmt(cS[0])} ${fmt(cS[1])} Q ${fmt(lf1[0])} ${fmt(lf1[1])} ${fmt(stem1[0])} ${fmt(stem1[1])} Q ${fmt(lf2[0])} ${fmt(lf2[1])} ${fmt(cS[0])} ${fmt(cS[1])} Z" fill="${fillBg}"/>`;
                s += `<circle cx="${fmt(stem1[0])}" cy="${fmt(stem1[1])}" r="${fmt(Math.max(6, bfSize * 0.22))}" fill="${fillBg}"/>`;
                return s;
            }, bfCount, 0);

            if (bRings === 2) {
                emitSymmetric((a) => buildButterfly(maxR * 0.46, a, bfSize * 0.58), Math.max(6, Math.floor(bfCount / 2)), bfStep * 0.5);
            }
        } else if (style === 'ocean-coral') {
            // Coastal medallion: ribbed scallop shells, curling wave crests, five-point sea stars & pearl bubble rings
            // Central 5-point starfish medallion
            const starR = maxR * 0.17;
            const starPts = [];
            for (let i = 0; i < 5; i++) {
                const aOut = -Math.PI / 2 + (i * Math.PI * 2) / 5;
                const aIn = aOut + Math.PI / 5;
                const pO = polar(cx, cy, starR, aOut);
                const pI = polar(cx, cy, starR * 0.42, aIn);
                starPts.push(`${fmt(pO[0])} ${fmt(pO[1])}`, `${fmt(pI[0])} ${fmt(pI[1])}`);
            }
            elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(starR * 1.15)}" fill="${fillBg}"/>`);
            elements.push(`<polygon points="${starPts.join(' ')}" fill="${fillBg}"/>`);
            elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(starR * 0.24)}" fill="${fillBg}"/>`);

            const oceanRadii = [starR * 1.18];
            for (let i = 1; i <= rings; i++) {
                oceanRadii.push(starR * 1.18 + ((maxR - starR * 1.18) * i) / rings);
            }

            for (let rIdx = 0; rIdx < rings; rIdx++) {
                const r0 = oceanRadii[rIdx], r1 = oceanRadii[rIdx + 1], rMid = (r0 + r1) * 0.5;
                const kind = (rIdx + Math.floor(rng() * 2)) % 3;
                const off = (rIdx % 2 === 1) ? step * 0.5 : 0;

                if (kind === 0) {
                    // Ribbed scallop shells radiating outward
                    elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(r1)}" fill="none"/>`);
                    emitSymmetric((a, d) => {
                        const hinge = polar(cx, cy, r0 + 4, a);
                        const edgeL = polar(cx, cy, r1 - (r1 - r0) * 0.22, a - d * 0.42);
                        const edgeR = polar(cx, cy, r1 - (r1 - r0) * 0.22, a + d * 0.42);
                        const cOut = polar(cx, cy, r1 + (r1 - r0) * 0.22, a);
                        let s = `<path d="M ${fmt(hinge[0])} ${fmt(hinge[1])} L ${fmt(edgeL[0])} ${fmt(edgeL[1])} Q ${fmt(cOut[0])} ${fmt(cOut[1])} ${fmt(edgeR[0])} ${fmt(edgeR[1])} Z" fill="${fillBg}"/>`;
                        for (let rib = -2; rib <= 2; rib++) {
                            const ra = a + d * 0.14 * rib;
                            const rTip = polar(cx, cy, r1 - (r1 - r0) * (0.06 + Math.abs(rib) * 0.05), ra);
                            s += `<line x1="${fmt(hinge[0])}" y1="${fmt(hinge[1])}" x2="${fmt(rTip[0])}" y2="${fmt(rTip[1])}" stroke-width="${fmt(sw * 0.78)}"/>`;
                        }
                        return s;
                    }, folds, off);
                } else if (kind === 1) {
                    // Curling ocean wave crests + floating pearl bubbles
                    elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(r0)}" fill="none"/>`);
                    emitSymmetric((a, d) => {
                        const p0 = polar(cx, cy, r0, a);
                        const pCrest = polar(cx, cy, r1 - (r1 - r0) * 0.14, a + d * 0.42);
                        const pCurl = polar(cx, cy, rMid, a + d * 0.26);
                        const c1 = polar(cx, cy, r1 + (r1 - r0) * 0.12, a + d * 0.15);
                        const pEnd = polar(cx, cy, r0, a + d);
                        const b1 = polar(cx, cy, rMid + (r1 - r0) * 0.16, a + d * 0.76);
                        const b2 = polar(cx, cy, rMid - (r1 - r0) * 0.14, a + d * 0.84);
                        const br = Math.max(4, Math.min(10, (r1 - r0) * 0.17));
                        return `<path d="M ${fmt(p0[0])} ${fmt(p0[1])} Q ${fmt(c1[0])} ${fmt(c1[1])} ${fmt(pCrest[0])} ${fmt(pCrest[1])} Q ${fmt(pCurl[0])} ${fmt(pCurl[1])} ${fmt(pEnd[0])} ${fmt(pEnd[1])}" fill="none"/>` +
                            `<circle cx="${fmt(b1[0])}" cy="${fmt(b1[1])}" r="${fmt(br)}" fill="${fillBg}"/>` +
                            `<circle cx="${fmt(b2[0])}" cy="${fmt(b2[1])}" r="${fmt(br * 0.65)}" fill="${fillBg}"/>`;
                    }, folds, off);
                } else {
                    // Alternating mini sea stars & concentric pearl bubbles
                    elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(r1)}" fill="none"/>`);
                    emitSymmetric((a, d, idx) => {
                        const c = polar(cx, cy, rMid, a);
                        const rad = Math.max(7, Math.min((r1 - r0) * 0.38, rMid * d * 0.34));
                        if (idx % 2 === 0) {
                            const pts = [];
                            for (let k = 0; k < 5; k++) {
                                const ka = a + (k * Math.PI * 2) / 5;
                                const po = polar(c[0], c[1], rad, ka);
                                const pi = polar(c[0], c[1], rad * 0.42, ka + Math.PI / 5);
                                pts.push(`${fmt(po[0])} ${fmt(po[1])}`, `${fmt(pi[0])} ${fmt(pi[1])}`);
                            }
                            return `<polygon points="${pts.join(' ')}" fill="${fillBg}"/>`;
                        } else {
                            return `<circle cx="${fmt(c[0])}" cy="${fmt(c[1])}" r="${fmt(rad * 0.86)}" fill="${fillBg}"/>` +
                                `<circle cx="${fmt(c[0])}" cy="${fmt(c[1])}" r="${fmt(rad * 0.46)}" fill="none"/>`;
                        }
                    }, folds, off);
                }
            }
        } else {
            // 'floral-wreath': Open-center botanical coloring wreath (leaves, blossoms, berries & vines)
            const rInner = maxR * 0.45;
            const rMid = maxR * 0.68;
            const rOuter = maxR * 0.90;

            // Delicate inner & outer vine rings
            elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(rInner)}" fill="none" stroke-dasharray="${fmt(sw * 2.5)} ${fmt(sw * 2)}"/>`);
            elements.push(`<circle cx="${cx}" cy="${cy}" r="${fmt(rMid)}" fill="none"/>`);

            // Layered symmetrical botanical rings driven by ringComplexity
            const leafPairs = Math.max(1, Math.min(3, rings - 2));
            emitSymmetric((a, d) => {
                let s = '';
                // Sweeping botanical leaves alternating inward & outward
                for (let lp = 0; lp < leafPairs; lp++) {
                    const frac = (lp + 0.5) / leafPairs;
                    const baseR = rInner + (rOuter - rInner) * (0.22 + frac * 0.52);
                    const leafLen = (rOuter - rInner) * (0.28 + rng() * 0.14);
                    const aLeaf = a + d * (0.18 + lp * 0.14);
                    const pBase = polar(cx, cy, baseR, aLeaf);
                    const pTipOut = polar(cx, cy, Math.min(maxR - 8, baseR + leafLen), aLeaf + d * 0.24);
                    const c1 = polar(cx, cy, baseR + leafLen * 0.52, aLeaf + d * 0.02);
                    const c2 = polar(cx, cy, baseR + leafLen * 0.52, aLeaf + d * 0.36);
                    s += `<path d="M ${fmt(pBase[0])} ${fmt(pBase[1])} Q ${fmt(c1[0])} ${fmt(c1[1])} ${fmt(pTipOut[0])} ${fmt(pTipOut[1])} Q ${fmt(c2[0])} ${fmt(c2[1])} ${fmt(pBase[0])} ${fmt(pBase[1])} Z" fill="${fillBg}"/>`;
                    s += `<line x1="${fmt(pBase[0])}" y1="${fmt(pBase[1])}" x2="${fmt(pTipOut[0])}" y2="${fmt(pTipOut[1])}" stroke-width="${fmt(sw * 0.65)}"/>`;

                    // Mirror inner leaf
                    const pTipIn = polar(cx, cy, Math.max(rInner + 6, baseR - leafLen * 0.72), aLeaf - d * 0.22);
                    const ci1 = polar(cx, cy, baseR - leafLen * 0.36, aLeaf - d * 0.02);
                    const ci2 = polar(cx, cy, baseR - leafLen * 0.36, aLeaf - d * 0.34);
                    s += `<path d="M ${fmt(pBase[0])} ${fmt(pBase[1])} Q ${fmt(ci1[0])} ${fmt(ci1[1])} ${fmt(pTipIn[0])} ${fmt(pTipIn[1])} Q ${fmt(ci2[0])} ${fmt(ci2[1])} ${fmt(pBase[0])} ${fmt(pBase[1])} Z" fill="${fillBg}"/>`;
                }

                // 5-petal blossom centered along the wreath vine
                const fC = polar(cx, cy, rMid, a);
                const fRad = Math.max(12, Math.min(28, (rMid * d) * 0.34));
                for (let p = 0; p < 5; p++) {
                    const pa = a + (p * Math.PI * 2) / 5;
                    const pc = polar(fC[0], fC[1], fRad * 0.68, pa);
                    s += `<circle cx="${fmt(pc[0])}" cy="${fmt(pc[1])}" r="${fmt(fRad * 0.48)}" fill="${fillBg}"/>`;
                }
                s += `<circle cx="${fmt(fC[0])}" cy="${fmt(fC[1])}" r="${fmt(fRad * 0.34)}" fill="${fillBg}"/>`;

                // Berry cluster midway between blossoms
                const bA = a + d * 0.5;
                const b1 = polar(cx, cy, rMid + 14, bA);
                const b2 = polar(cx, cy, rMid - 14, bA + d * 0.06);
                const b3 = polar(cx, cy, rMid + 4, bA - d * 0.08);
                s += `<circle cx="${fmt(b1[0])}" cy="${fmt(b1[1])}" r="7" fill="${fillBg}"/>`;
                s += `<circle cx="${fmt(b2[0])}" cy="${fmt(b2[1])}" r="6" fill="${fillBg}"/>`;
                s += `<circle cx="${fmt(b3[0])}" cy="${fmt(b3[1])}" r="5.5" fill="${fillBg}"/>`;
                return s;
            });
        }

        const svgParts = [
            `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
            `<defs><clipPath id="${clipId}"><path d="${frameD}"/></clipPath></defs>`
        ];

        if (fillBg !== 'none') {
            svgParts.push(`<rect width="${W}" height="${H}" fill="${fillBg}"/>`);
        }

        // Clipped symmetrical artwork inside outer frame
        svgParts.push(`<g clip-path="url(#${clipId})" stroke="${escapeXml(ink)}" stroke-width="${fmt(sw)}" stroke-linecap="round" stroke-linejoin="round" fill="none">`);
        svgParts.push(elements.join(''));
        svgParts.push(`</g>`);

        // Crisp double outer frame contour
        svgParts.push(`<path d="${frameD}" fill="none" stroke="${escapeXml(ink)}" stroke-width="${fmt(sw * 1.45)}" stroke-linejoin="round"/>`);
        const innerRimD = buildOuterFramePath(cfg.outerFrame, cx, cy, maxR + 9);
        svgParts.push(`<path d="${innerRimD}" fill="none" stroke="${escapeXml(ink)}" stroke-width="${fmt(sw * 0.8)}" stroke-linejoin="round"/>`);

        // Optional Decorative Page Frame & Title Caption
        if (cfg.mandalaShowFrameTitle) {
            svgParts.push(`<rect x="18" y="18" width="${W - 36}" height="${H - 36}" rx="12" fill="none" stroke="${escapeXml(ink)}" stroke-width="${fmt(Math.max(2, sw * 1.15))}"/>`);
            svgParts.push(`<rect x="28" y="28" width="${W - 56}" height="${H - 56}" rx="8" fill="none" stroke="${escapeXml(ink)}" stroke-width="${fmt(Math.max(1, sw * 0.55))}"/>`);
            if (hasTitle) {
                svgParts.push(`<text x="${cx}" y="752" text-anchor="middle" font-family="Georgia, 'Segoe UI', serif" font-size="30" font-weight="700" fill="${escapeXml(ink)}">${escapeXml(cfg.mandalaTitle.trim())}</text>`);
            }
        }

        svgParts.push(`</svg>`);
        return svgParts.join('');
    }

    // =========================================================================
    // 4. CANVAS INSERTION, IN-PLACE UPDATE, DOWNLOAD & DOUBLE-CLICK RE-EDITING
    // =========================================================================
    function getSelectedCanvasImageSrc() {
        const sel = window.state && window.state.selectedEl;
        if (!sel || !sel.querySelector) return null;
        if (sel.getAttribute('data-coloring-studio') === 'true') return null;
        const img = sel.querySelector('img');
        if (img && img.src && !img.src.includes('placeholder')) return img.src;
        return null;
    }

    function insertOrUpdateOnCanvas(cfg, dataUri, natW, natH, editEl) {
        const paper = document.getElementById('paper');
        const paperW = paper ? (parseFloat(paper.style.width) || paper.offsetWidth || 794) : 794;
        const paperH = paper ? (parseFloat(paper.style.height) || paper.offsetHeight || 1123) : 1123;
        const mLeft = (window.state && window.state.margins && Number.isFinite(window.state.margins.left)) ? window.state.margins.left : 48;
        const mTop = (window.state && window.state.margins && Number.isFinite(window.state.margins.top)) ? window.state.margins.top : 48;

        const maxW = Math.max(240, paperW - mLeft * 2);
        const maxH = Math.max(240, paperH - mTop * 2);
        const ratio = (natW || 800) / Math.max(1, natH || 800);

        let targetW = maxW;
        let targetH = Math.round(targetW / ratio);
        if (targetH > maxH) {
            targetH = maxH;
            targetW = Math.round(targetH * ratio);
        }

        const serializedCfg = JSON.stringify(cfg);

        if (editEl && editEl.parentNode) {
            const img = editEl.querySelector('img');
            if (img) {
                img.src = dataUri;
                img.style.objectFit = 'contain';
            }
            editEl.setAttribute('data-coloring-studio', 'true');
            editEl.setAttribute('data-coloring-config', serializedCfg);
            editEl.setAttribute('data-aspect-ratio', ratio.toFixed(6));

            if (typeof window.selectElement === 'function') window.selectElement(editEl);
            if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
            if (typeof window.pushHistory === 'function') window.pushHistory();
            const st = document.getElementById('status-msg');
            if (st) st.innerText = tr('Updated coloring page');
            return editEl;
        }

        if (typeof window.createWrapper !== 'function') return null;
        const altLabel = cfg.studioMode === 'mandala' ? 'Mandala Coloring Page' : 'Coloring Page';
        const imgHtml = `<img src="${dataUri}" alt="${altLabel}" style="width:100%; height:100%; top:0px; left:0px; position:absolute; object-fit:contain; max-width:none; max-height:none; pointer-events:none;">`;
        const wrapper = window.createWrapper(imgHtml, 'image');
        wrapper.setAttribute('data-type', 'image');
        wrapper.setAttribute('data-coloring-studio', 'true');
        wrapper.setAttribute('data-coloring-config', serializedCfg);
        wrapper.setAttribute('data-aspect-ratio', ratio.toFixed(6));
        wrapper.style.width = `${targetW}px`;
        wrapper.style.height = `${targetH}px`;
        wrapper.style.left = `${Math.max(16, Math.round((paperW - targetW) / 2))}px`;
        wrapper.style.top = `${Math.max(16, Math.round((paperH - targetH) / 2))}px`;

        if (typeof window.selectElement === 'function') {
            try { window.selectElement(wrapper); } catch (_) {}
        }
        if (typeof window.updateThumbnails === 'function') {
            try { window.updateThumbnails(); } catch (_) {}
        }
        if (window.state && Array.isArray(window.state.history) && window.state.history.length > 0) {
            window.state.history.pop();
            window.state.historyIndex--;
        }
        if (typeof window.pushHistory === 'function') {
            window.pushHistory();
        }
        const st = document.getElementById('status-msg');
        if (st) st.innerText = tr('Inserted coloring page');
        return wrapper;
    }

    function installCanvasHandlers() {
        if (window._coloringMandalaCanvasHandlersInstalled) return;
        window._coloringMandalaCanvasHandlersInstalled = true;

        document.addEventListener('dblclick', function (e) {
            const el = e.target && e.target.closest ? e.target.closest('#paper .pub-element[data-coloring-studio="true"]') : null;
            if (!el) return;
            if (el.getAttribute('data-locked') === 'true') return;
            if (el.getAttribute('data-master-element') === 'true' && !(window.state && window.state.isEditingMaster)) return;
            e.preventDefault();
            e.stopPropagation();
            if (typeof window.selectElement === 'function') window.selectElement(el);
            showModal(el);
        }, true);
    }

    // =========================================================================
    // 5. FUN TAB STUDIO MODAL UI (EXACT HOUSE STYLE)
    // =========================================================================
    function makeModalDraggable(boxEl, handleEl) {
        if (!boxEl || !handleEl) return () => {};
        handleEl.style.cursor = 'default';
        handleEl.style.userSelect = 'none';
        let dragState = null;

        const onMouseDown = (e) => {
            if (e.button !== 0) return;
            if (e.target && e.target.closest('button, input, select, textarea, a')) return;
            const rect = boxEl.getBoundingClientRect();
            boxEl.style.position = 'fixed';
            boxEl.style.left = rect.left + 'px';
            boxEl.style.top = rect.top + 'px';
            boxEl.style.margin = '0';
            dragState = { startX: e.clientX, startY: e.clientY, origLeft: rect.left, origTop: rect.top };
            e.preventDefault();
        };
        const onMouseMove = (e) => {
            if (!dragState) return;
            const maxLeft = Math.max(0, window.innerWidth - 120);
            const maxTop = Math.max(0, window.innerHeight - 60);
            boxEl.style.left = Math.max(-boxEl.offsetWidth + 120, Math.min(maxLeft, dragState.origLeft + (e.clientX - dragState.startX))) + 'px';
            boxEl.style.top = Math.max(0, Math.min(maxTop, dragState.origTop + (e.clientY - dragState.startY))) + 'px';
        };
        const onMouseUp = () => { dragState = null; };

        handleEl.addEventListener('mousedown', onMouseDown);
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);

        return () => {
            handleEl.removeEventListener('mousedown', onMouseDown);
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
        };
    }

    function enhanceSelectControls(rootEl) {
        const selects = rootEl.querySelectorAll('select.cm-select');
        const controllers = [];

        const closeAll = (exceptMenu) => {
            document.querySelectorAll('.cm-select-menu.open').forEach(menu => {
                if (menu !== exceptMenu) menu.classList.remove('open');
            });
            rootEl.querySelectorAll('.cm-modern-select.open').forEach(btn => {
                if (!exceptMenu || btn._cmMenu !== exceptMenu) btn.classList.remove('open');
            });
        };

        selects.forEach(sel => {
            sel.style.display = 'none';
            const wrapper = document.createElement('div');
            wrapper.className = 'cm-select-wrap';
            sel.parentNode.insertBefore(wrapper, sel);
            wrapper.appendChild(sel);

            const trigger = document.createElement('div');
            trigger.className = 'modern-select cm-modern-select';
            trigger.setAttribute('tabindex', '0');
            trigger.setAttribute('role', 'combobox');
            trigger.setAttribute('aria-expanded', 'false');

            const labelSpan = document.createElement('span');
            labelSpan.className = 'cm-select-label';
            const arrowBox = document.createElement('div');
            arrowBox.className = 'arrow-box';
            arrowBox.innerHTML = '<i class="fas fa-chevron-down" style="font-size:10px;"></i>';
            trigger.appendChild(labelSpan);
            trigger.appendChild(arrowBox);
            wrapper.appendChild(trigger);

            const menu = document.createElement('div');
            menu.className = 'cm-select-menu';
            document.body.appendChild(menu);
            trigger._cmMenu = menu;

            const syncLabel = () => {
                const opt = sel.options[sel.selectedIndex] || sel.options[0];
                labelSpan.textContent = opt ? opt.textContent : '';
                menu.querySelectorAll('.cm-select-option').forEach(o => {
                    o.classList.toggle('active', o.dataset.value === sel.value);
                });
            };

            const rebuild = () => {
                menu.innerHTML = '';
                Array.from(sel.options).forEach(opt => {
                    const item = document.createElement('div');
                    item.className = 'cm-select-option';
                    item.dataset.value = opt.value;
                    item.textContent = opt.textContent;
                    item.addEventListener('mousedown', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (sel.value !== opt.value) {
                            sel.value = opt.value;
                            sel.dispatchEvent(new Event('change', { bubbles: true }));
                        }
                        syncLabel();
                        closeAll(null);
                    });
                    menu.appendChild(item);
                });
                syncLabel();
            };

            const openMenu = () => {
                closeAll(menu);
                const rect = trigger.getBoundingClientRect();
                const vw = window.innerWidth || 1280;
                const menuW = Math.max(140, rect.width);
                menu.style.minWidth = menuW + 'px';
                menu.style.left = Math.max(8, Math.min(rect.left, vw - menuW - 8)) + 'px';
                const estH = Math.min(230, menu.children.length * 31 + 10);
                menu.style.top = (window.innerHeight - rect.bottom < estH && rect.top > estH)
                    ? Math.max(8, rect.top - estH - 4) + 'px'
                    : (rect.bottom + 4) + 'px';
                menu.classList.add('open');
                trigger.classList.add('open');
                trigger.setAttribute('aria-expanded', 'true');
            };

            trigger.addEventListener('mousedown', e => e.stopPropagation());
            trigger.addEventListener('click', (e) => {
                e.stopPropagation();
                if (menu.classList.contains('open')) closeAll(null);
                else openMenu();
            });
            trigger.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); trigger.click(); }
                else if (e.key === 'Escape') closeAll(null);
            });

            sel.addEventListener('change', syncLabel);
            rebuild();
            controllers.push({ sel, menu, syncLabel });
        });

        const onDocDown = () => closeAll(null);
        document.addEventListener('mousedown', onDocDown);

        return {
            closeAll: () => closeAll(null),
            syncAll: () => controllers.forEach(c => c.syncLabel()),
            destroy: () => {
                document.removeEventListener('mousedown', onDocDown);
                controllers.forEach(c => { if (c.menu && c.menu.parentNode) c.menu.remove(); });
            }
        };
    }

    function loadImageFromSrc(src) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => resolve(img);
            img.onerror = () => reject(new Error('Image load failed'));
            img.src = src;
        });
    }

    function showModal(arg) {
        const editEl = (arg && arg.nodeType === 1) ? arg : (arg && arg.editEl ? arg.editEl : null);
        const existing = document.getElementById(OVERLAY_ID);
        if (existing) existing.remove();

        let saved = null;
        if (editEl && editEl.getAttribute('data-coloring-config')) {
            try { saved = JSON.parse(editEl.getAttribute('data-coloring-config')); } catch (_) {}
        }

        let cfg = normalizeConfig(saved || {});
        const selectedCanvasImgSrc = getSelectedCanvasImageSrc();
        let activeSourceImg = null;
        let activeSourceSrc = selectedCanvasImgSrc || encodeSvgUri(SAMPLE_ILLUSTRATIONS.find(s => s.id === cfg.sampleId).svg);
        let comparingOriginal = false;
        let renderDebounceTimer = null;

        const overlay = document.createElement('div');
        overlay.id = OVERLAY_ID;
        overlay.className = 'cm-modal-overlay';
        overlay.setAttribute('data-html2canvas-ignore', 'true');
        overlay.setAttribute('data-no-i18n', 'true');

        let activeSampleCategory = 'all';

        const categoryPillsHtml = SAMPLE_CATEGORIES.map(c => `
            <button type="button" class="cm-cat-pill${c.id === 'all' ? ' active' : ''}" data-cat="${c.id}">
                ${escapeXml(c.getName())}
            </button>
        `).join('');

        const sampleChipsHtml = SAMPLE_ILLUSTRATIONS.map(s => `
            <button type="button" class="cm-chip-btn${(!selectedCanvasImgSrc && cfg.sampleId === s.id) ? ' active' : ''}" data-sample="${s.id}" data-cat="${s.category}">
                <i class="fas ${s.icon}" aria-hidden="true"></i>
                <span>${escapeXml(s.getName())}</span>
            </button>
        `).join('');

        const photoAlgoHtml = PHOTO_MODES.map(m => `
            <button type="button" class="cm-algo-tile${cfg.photoAlgo === m.id ? ' active' : ''}" data-algo="${m.id}">
                <i class="fas ${m.icon}" aria-hidden="true"></i>
                <span>${escapeXml(m.getName())}</span>
            </button>
        `).join('');

        const mandalaPresetOptionsHtml = MANDALA_PRESETS.map(p =>
            `<option value="${p.id}">${escapeXml(p.getName())}</option>`
        ).join('');

        const mandalaStyleHtml = MANDALA_STYLES.map(m => `
            <button type="button" class="cm-style-tile${cfg.mandalaStyle === m.id ? ' active' : ''}" data-mstyle="${m.id}">
                <i class="fas ${m.icon}" aria-hidden="true"></i>
                <span>${escapeXml(m.getName())}</span>
            </button>
        `).join('');

        const foldOptionsHtml = FOLD_OPTIONS.map(n =>
            `<option value="${n}"${cfg.symmetryFolds === n ? ' selected' : ''}>${escapeXml(tr('{0}-Fold', [n]))}</option>`
        ).join('');

        const frameOptionsHtml = FRAME_OPTIONS.map(f =>
            `<option value="${f.id}"${cfg.outerFrame === f.id ? ' selected' : ''}>${escapeXml(f.getLabel())}</option>`
        ).join('');

        overlay.innerHTML = `
            <style>
                .cm-modal-overlay {
                    position: fixed; inset: 0; background: rgba(0, 0, 0, 0.14);
                    z-index: 1000010; display: flex; align-items: center; justify-content: center;
                    padding: 14px; box-sizing: border-box;
                    font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
                }
                .cm-modal-overlay * { box-sizing: border-box; }
                .cm-modal-box {
                    width: 920px; max-width: calc(100vw - 24px); max-height: 92vh;
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #1e293b);
                    border-radius: 10px; box-shadow: 0 20px 55px rgba(0, 0, 0, 0.34);
                    border: 1px solid var(--ui-border, #cbd5e1);
                    display: flex; flex-direction: column; overflow: hidden;
                }
                .cm-modal-header {
                    padding: 10px 14px 10px 20px;
                    background: linear-gradient(135deg, var(--ui-theme-color, #0f766e), var(--ui-theme-dark, #0b5a54));
                    color: #ffffff; display: flex; align-items: center; justify-content: space-between;
                    cursor: default; user-select: none; min-height: 48px;
                }
                .cm-header-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
                .cm-header-actions .custom-dialog-close {
                    width: 34px; height: 34px; font-size: 17px; border-radius: 8px; cursor: pointer;
                }
                .cm-help-btn:hover,
                body.dark-mode .cm-help-btn:hover { background: rgba(255, 255, 255, 0.25) !important; }

                .cm-modal-body {
                    display: grid; grid-template-columns: 356px 1fr; flex: 1; min-height: 0; overflow: hidden;
                }
                .cm-controls-pane {
                    padding: 12px 14px; border-inline-end: 1px solid var(--ui-border, #e2e8f0);
                    overflow-y: auto; display: flex; flex-direction: column; gap: 10px;
                    background: var(--ui-surface-bg, #f8fafc);
                }
                body.dark-mode .cm-controls-pane { background: #0f172a; border-color: #334155; }

                .cm-mode-tabs {
                    display: grid; grid-template-columns: 1fr 1fr; gap: 6px;
                }
                .cm-mode-btn {
                    padding: 7px 8px; border-radius: 7px; border: 1.5px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #334155);
                    font-family: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer;
                    display: flex; align-items: center; justify-content: center; gap: 6px;
                }
                body.dark-mode .cm-mode-btn { background: #1e293b; color: #cbd5e1; border-color: #475569; }
                .cm-mode-btn.active,
                body.dark-mode .cm-mode-btn.active {
                    background: var(--ui-theme-color, #007670); border-color: var(--ui-theme-color, #007670);
                    color: #ffffff; font-weight: 700;
                }

                .cm-pane { display: none; flex-direction: column; gap: 9px; }
                .cm-pane.active { display: flex; }

                .cm-field-label {
                    display: flex; align-items: center; justify-content: space-between;
                    font-size: 11px; font-weight: 700; text-transform: uppercase;
                    letter-spacing: 0.45px; color: var(--ui-theme-dark, #0f766e); margin-bottom: 4px;
                }
                body.dark-mode .cm-field-label { color: #5eead4; }

                .cm-source-row { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-bottom: 6px; }
                .cm-action-btn {
                    padding: 6px 8px; border-radius: 6px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #1e293b);
                    font-family: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer;
                    display: inline-flex; align-items: center; justify-content: center; gap: 5px;
                }
                body.dark-mode .cm-action-btn { background: #1e293b; color: #f1f5f9; border-color: #475569; }
                .cm-action-btn:hover:not(:disabled) { border-color: var(--ui-theme-color, #007670); }
                .cm-action-btn:disabled { opacity: 0.45; cursor: not-allowed; }

                .cm-cat-bar {
                    display: flex; align-items: center; gap: 4px; margin-bottom: 5px; flex-wrap: wrap;
                }
                .cm-cat-pill {
                    padding: 3px 8px; border-radius: 999px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #475569);
                    font-family: inherit; font-size: 10.5px; font-weight: 600; cursor: pointer;
                    line-height: 1.25;
                }
                body.dark-mode .cm-cat-pill { background: #1e293b; color: #cbd5e1; border-color: #475569; }
                .cm-cat-pill.active,
                body.dark-mode .cm-cat-pill.active {
                    background: var(--ui-theme-color, #007670); border-color: var(--ui-theme-color, #007670);
                    color: #ffffff; font-weight: 700;
                }
                .cm-samples-grid {
                    display: grid; grid-template-columns: 1fr 1fr; gap: 5px;
                    max-height: 112px; overflow-y: auto; padding-inline-end: 2px;
                }
                .cm-chip-btn {
                    padding: 5px 7px; border-radius: 6px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #334155);
                    font-family: inherit; font-size: 11px; font-weight: 600; cursor: pointer;
                    display: flex; align-items: center; gap: 5px; min-width: 0;
                }
                .cm-chip-btn span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
                body.dark-mode .cm-chip-btn { background: #1e293b; color: #e2e8f0; border-color: #475569; }
                .cm-chip-btn i { color: var(--ui-theme-color, #007670); flex-shrink: 0; }
                body.dark-mode .cm-chip-btn i { color: #5eead4; }
                .cm-chip-btn.active {
                    border-color: var(--ui-theme-color, #007670);
                    background: rgba(0, 118, 112, 0.11);
                    color: var(--ui-theme-dark, #0b5a54);
                    font-weight: 700;
                }
                body.dark-mode .cm-chip-btn.active {
                    background: rgba(45, 212, 191, 0.16); color: #5eead4;
                }

                .cm-algo-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px; }
                .cm-style-grid {
                    display: grid; grid-template-columns: repeat(3, 1fr); gap: 5px;
                    max-height: 132px; overflow-y: auto; padding-inline-end: 2px;
                }
                .cm-algo-tile, .cm-style-tile {
                    padding: 6px 5px; border-radius: 7px; border: 1.5px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #334155);
                    font-family: inherit; font-size: 10.5px; font-weight: 600; cursor: pointer;
                    display: flex; flex-direction: column; align-items: center; justify-content: center;
                    gap: 3px; text-align: center; line-height: 1.18;
                }
                body.dark-mode .cm-algo-tile, body.dark-mode .cm-style-tile {
                    background: #1e293b; color: #e2e8f0; border-color: #475569;
                }
                .cm-algo-tile i, .cm-style-tile i { font-size: 14px; color: var(--ui-theme-color, #007670); }
                body.dark-mode .cm-algo-tile i, body.dark-mode .cm-style-tile i { color: #5eead4; }
                .cm-algo-tile.active, .cm-style-tile.active,
                body.dark-mode .cm-algo-tile.active, body.dark-mode .cm-style-tile.active {
                    background: var(--ui-theme-color, #007670); border-color: var(--ui-theme-color, #007670);
                    color: #ffffff; font-weight: 700;
                }
                .cm-algo-tile.active i, .cm-style-tile.active i,
                body.dark-mode .cm-algo-tile.active i, body.dark-mode .cm-style-tile.active i { color: #ffffff; }

                .cm-slider-row { display: flex; flex-direction: column; gap: 2px; }
                .cm-slider-head {
                    display: flex; justify-content: space-between; font-size: 11.5px; font-weight: 600;
                    color: var(--ui-text, #334155);
                }
                body.dark-mode .cm-slider-head { color: #cbd5e1; }
                .cm-range { width: 100%; accent-color: var(--ui-theme-color, #007670); cursor: pointer; margin: 0; }

                .cm-row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
                .cm-input {
                    width: 100%; border-radius: 6px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #0f172a);
                    padding: 5px 8px; font-size: 12px; font-family: inherit; outline: none;
                }
                body.dark-mode .cm-input { background: #1e293b; color: #f8fafc; border-color: #475569; }
                .cm-input:focus { border-color: var(--ui-theme-color, #007670); }

                .cm-select-wrap { position: relative; width: 100%; }
                .cm-modern-select {
                    width: 100%; min-width: 0; height: 30px; padding: 0 0 0 9px;
                    border-radius: 6px; font-size: 12px; justify-content: space-between;
                    border: 1px solid var(--ui-border, #cbd5e1); background: var(--ui-panel-bg, #ffffff);
                    color: var(--ui-text, #0f172a); cursor: pointer;
                }
                body.dark-mode .cm-modern-select { background: #1e293b; color: #f1f5f9; border-color: #475569; }
                .cm-modern-select span { color: var(--ui-text, #0f172a) !important; padding-left: 0; }
                body.dark-mode .cm-modern-select span { color: #f1f5f9 !important; filter: none !important; }
                .cm-select-label { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: start; }
                .cm-modern-select .arrow-box {
                    height: 100%; width: 28px; display: flex; align-items: center; justify-content: center;
                    background: var(--ui-theme-color, #007670); color: #ffffff;
                    border-top-right-radius: 5px; border-bottom-right-radius: 5px; flex-shrink: 0;
                }
                html[dir="rtl"] .cm-modern-select { padding: 0 9px 0 0; }
                html[dir="rtl"] .cm-modern-select .arrow-box { border-radius: 5px 0 0 5px; }
                .cm-select-menu {
                    position: fixed; z-index: 1000060; display: none; flex-direction: column;
                    background: var(--ui-panel-bg, #ffffff); border: 1px solid var(--ui-border, #cbd5e1);
                    border-radius: 7px; box-shadow: 0 10px 26px rgba(0, 0, 0, 0.22);
                    padding: 4px; max-height: 230px; overflow-y: auto;
                }
                body.dark-mode .cm-select-menu { background: #1e293b; border-color: #475569; }
                .cm-select-menu.open { display: flex; }
                .cm-select-option {
                    padding: 6px 10px; font-size: 12px; border-radius: 5px; cursor: pointer;
                    color: var(--ui-text, #1e293b); white-space: nowrap;
                }
                body.dark-mode .cm-select-option { color: #f8fafc; }
                .cm-select-option:hover { background: rgba(0, 118, 112, 0.12); }
                .cm-select-option.active { background: var(--ui-theme-color, #007670); color: #ffffff; font-weight: 700; }

                .cm-color-chip {
                    display: flex; align-items: center; justify-content: space-between; gap: 6px;
                    height: 30px; padding: 0 8px; border-radius: 6px;
                    border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #1e293b);
                    font-size: 11.5px; font-weight: 600; cursor: pointer; width: 100%;
                }
                body.dark-mode .cm-color-chip { background: #1e293b; color: #e2e8f0; border-color: #475569; }
                .cm-swatch-box { width: 16px; height: 16px; border-radius: 4px; border: 1px solid rgba(0,0,0,0.25); flex-shrink: 0; }

                .cm-check-label {
                    display: flex; align-items: center; gap: 7px; font-size: 12px; cursor: pointer;
                    color: var(--ui-text, #1e293b); user-select: none;
                }
                body.dark-mode .cm-check-label { color: #e2e8f0; }
                .cm-check-label input { accent-color: var(--ui-theme-color, #007670); cursor: pointer; margin: 0; }

                .cm-seed-row {
                    display: flex; align-items: center; gap: 6px;
                }
                .cm-seed-pill {
                    flex: 1; padding: 5px 9px; border-radius: 6px;
                    border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #334155);
                    font-size: 11.5px; font-weight: 700; font-family: Consolas, monospace;
                }
                body.dark-mode .cm-seed-pill { background: #1e293b; color: #cbd5e1; border-color: #475569; }

                /* Right Preview Pane */
                .cm-preview-pane {
                    display: flex; flex-direction: column; min-height: 0; padding: 12px 14px;
                    background: var(--ui-panel-bg, #ffffff);
                }
                body.dark-mode .cm-preview-pane { background: #111827; }
                .cm-preview-card {
                    flex: 1; min-height: 0; display: flex; flex-direction: column;
                    border-radius: 10px; border: 1px solid var(--ui-border, #e2e8f0);
                    background: #f8fafc; overflow: hidden;
                }
                body.dark-mode .cm-preview-card { background: #1e293b; border-color: #334155; }
                .cm-preview-toolbar {
                    display: flex; align-items: center; justify-content: space-between; gap: 8px;
                    padding: 8px 12px; border-bottom: 1px solid var(--ui-border, #e2e8f0);
                    background: var(--ui-panel-bg, #ffffff); flex-wrap: wrap;
                }
                body.dark-mode .cm-preview-toolbar { background: #0f172a; border-bottom-color: #334155; }
                .cm-tool-pill {
                    padding: 5px 11px; border-radius: 999px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-surface-bg, #f8fafc); color: var(--ui-text, #1e293b);
                    font-family: inherit; font-size: 11.5px; font-weight: 700; cursor: pointer;
                    display: inline-flex; align-items: center; gap: 6px;
                }
                body.dark-mode .cm-tool-pill { background: #1e293b; color: #f8fafc; border-color: #475569; }
                .cm-tool-pill.active {
                    background: var(--ui-theme-color, #007670); border-color: var(--ui-theme-color, #007670); color: #ffffff;
                }
                .cm-badge {
                    display: inline-flex; align-items: center; gap: 5px;
                    padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700;
                    background: rgba(0, 118, 112, 0.12); color: var(--ui-theme-dark, #0b5a54);
                }
                body.dark-mode .cm-badge { background: rgba(45, 212, 191, 0.16); color: #5eead4; }

                .cm-stage-host {
                    flex: 1; min-height: 360px; display: flex; align-items: center; justify-content: center;
                    padding: 14px; overflow: hidden;
                    background-image: linear-gradient(45deg, rgba(148,163,184,0.12) 25%, transparent 25%),
                        linear-gradient(-45deg, rgba(148,163,184,0.12) 25%, transparent 25%),
                        linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.12) 75%),
                        linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.12) 75%);
                    background-size: 16px 16px;
                    background-position: 0 0, 0 8px, 8px -8px, -8px 0;
                }
                .cm-stage-host img, .cm-stage-host canvas, .cm-stage-host svg {
                    max-width: 100%; max-height: 390px; width: auto; height: auto;
                    border-radius: 6px; box-shadow: 0 6px 20px rgba(15, 23, 42, 0.14);
                }
                .cm-status-bar {
                    padding: 7px 12px; border-top: 1px solid var(--ui-border, #e2e8f0);
                    background: var(--ui-panel-bg, #ffffff); font-size: 11.5px; color: #475569;
                    display: flex; align-items: center; justify-content: space-between;
                }
                body.dark-mode .cm-status-bar { background: #0f172a; border-top-color: #334155; color: #94a3b8; }

                .cm-modal-footer {
                    padding: 12px 20px; border-top: 1px solid var(--ui-border, #e2e8f0);
                    display: flex; align-items: center; justify-content: space-between; gap: 10px;
                    background: var(--ui-panel-bg, #ffffff);
                }
                body.dark-mode .cm-modal-footer { background: #111827; border-top-color: #334155; }
                .cm-footer-right { display: flex; align-items: center; gap: 8px; }
                .cm-btn-secondary {
                    padding: 7px 16px; border-radius: 20px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: transparent; color: var(--ui-text, #1e293b); font-family: inherit;
                    font-size: 12.5px; font-weight: 600; cursor: pointer;
                    display: inline-flex; align-items: center; gap: 6px;
                }
                body.dark-mode .cm-btn-secondary { color: #e2e8f0; border-color: #475569; }
                .cm-btn-secondary:hover { border-color: var(--ui-theme-color, #007670); }
                .cm-btn-primary {
                    padding: 7px 20px; border-radius: 20px; border: none;
                    background: var(--ui-theme-color, #007670); color: #ffffff; font-family: inherit;
                    font-size: 12.5px; font-weight: 700; cursor: pointer;
                    display: inline-flex; align-items: center; gap: 7px;
                }
                .cm-btn-primary:hover { background: var(--ui-theme-dark, #0b5a54); }

                body.bright-theme .cm-modal-header,
                body.bright-theme .cm-modal-header .custom-dialog-close,
                body.bright-theme .cm-mode-btn.active,
                body.bright-theme .cm-cat-pill.active,
                body.bright-theme .cm-algo-tile.active,
                body.bright-theme .cm-algo-tile.active i,
                body.bright-theme .cm-style-tile.active,
                body.bright-theme .cm-style-tile.active i,
                body.bright-theme .cm-tool-pill.active,
                body.bright-theme .cm-btn-primary,
                body.bright-theme .cm-modern-select .arrow-box,
                body.bright-theme .cm-select-option.active {
                    color: #111111 !important;
                }
                body.bright-theme .cm-help-btn:hover,
                body.bright-theme .cm-modal-header .custom-dialog-close:hover {
                    background: rgba(0, 0, 0, 0.14) !important;
                    color: #000000 !important;
                }

                @media (max-width: 820px) {
                    .cm-modal-body { grid-template-columns: 1fr; overflow-y: auto; }
                    .cm-controls-pane { border-inline-end: none; border-bottom: 1px solid var(--ui-border, #e2e8f0); }
                }
            </style>

            <div class="cm-modal-box" id="cm-modal-box" role="dialog" aria-modal="true" aria-labelledby="cm-modal-title">
                <div class="cm-modal-header" id="cm-modal-header" title="${escapeXml(tr('Drag to move'))}">
                    <div id="cm-modal-title" style="display:flex; align-items:center; gap:10px;">
                        <i class="fas fa-palette" style="font-size:17px;" aria-hidden="true"></i>
                        <div>
                            <div style="font-size:15px; font-weight:700;">${escapeXml(tr('Coloring Book & Mandala Studio'))}</div>
                            <div style="font-size:11px; opacity:0.88;">${escapeXml(tr('Convert photos into printable coloring pages or craft vector stained glass & mandalas'))}</div>
                        </div>
                    </div>
                    <div class="cm-header-actions">
                        <button type="button" class="custom-dialog-close cm-help-btn" id="cm-help-btn" data-help-topic="coloring-mandala" title="${escapeXml(tr('Coloring Book & Mandala Studio Help'))}" aria-label="${escapeXml(tr('Coloring Book & Mandala Studio Help'))}">
                            <i class="fas fa-question" aria-hidden="true"></i>
                        </button>
                        <button type="button" class="custom-dialog-close" id="cm-close-x" title="${escapeXml(tr('Close'))}" aria-label="${escapeXml(tr('Close'))}">
                            <i class="fas fa-times" aria-hidden="true"></i>
                        </button>
                    </div>
                </div>

                <div class="cm-modal-body">
                    <div class="cm-controls-pane">
                        <div class="cm-mode-tabs" role="tablist">
                            <button type="button" class="cm-mode-btn${cfg.studioMode === 'photo' ? ' active' : ''}" id="cm-mode-photo" data-studio-mode="photo">
                                <i class="fas fa-image" aria-hidden="true"></i>
                                <span>${escapeXml(tr('Photo to Coloring Page'))}</span>
                            </button>
                            <button type="button" class="cm-mode-btn${cfg.studioMode === 'mandala' ? ' active' : ''}" id="cm-mode-mandala" data-studio-mode="mandala">
                                <i class="fas fa-dharmachakra" aria-hidden="true"></i>
                                <span>${escapeXml(tr('Stained Glass & Mandala'))}</span>
                            </button>
                        </div>

                        <!-- MODE A: PHOTO TO COLORING PAGE -->
                        <div class="cm-pane${cfg.studioMode === 'photo' ? ' active' : ''}" id="cm-pane-photo">
                            <div>
                                <div class="cm-field-label"><span>${escapeXml(tr('Source Image'))}</span></div>
                                <div class="cm-source-row">
                                    <button type="button" class="cm-action-btn" id="cm-upload-btn">
                                        <i class="fas fa-upload" aria-hidden="true"></i>
                                        <span>${escapeXml(tr('Upload Image...'))}</span>
                                    </button>
                                    <button type="button" class="cm-action-btn" id="cm-use-selected-btn"${selectedCanvasImgSrc ? '' : ' disabled'}>
                                        <i class="fas fa-object-group" aria-hidden="true"></i>
                                        <span>${escapeXml(tr('Use Selected Image'))}</span>
                                    </button>
                                </div>
                                <input type="file" id="cm-file-input" style="display:none;" accept="image/*,.tif,.tiff,image/tiff">
                                <div class="cm-cat-bar" id="cm-cat-bar">${categoryPillsHtml}</div>
                                <div class="cm-samples-grid" id="cm-samples-grid">${sampleChipsHtml}</div>
                            </div>

                            <div>
                                <div class="cm-field-label"><span>${escapeXml(tr('Outline Style'))}</span></div>
                                <div class="cm-algo-grid" id="cm-algo-grid">${photoAlgoHtml}</div>
                            </div>

                            <div class="cm-slider-row">
                                <div class="cm-slider-head"><span>${escapeXml(tr('Line Detail'))}</span><span id="cm-val-detail">${cfg.lineDetail}%</span></div>
                                <input type="range" class="cm-range" id="cm-rng-detail" min="10" max="100" value="${cfg.lineDetail}">
                            </div>
                            <div class="cm-slider-row">
                                <div class="cm-slider-head"><span>${escapeXml(tr('Line Thickness'))}</span><span id="cm-val-thick">${cfg.lineThickness}</span></div>
                                <input type="range" class="cm-range" id="cm-rng-thick" min="1" max="5" step="1" value="${cfg.lineThickness}">
                            </div>
                            <div class="cm-slider-row">
                                <div class="cm-slider-head"><span>${escapeXml(tr('Speckle Cleanup'))}</span><span id="cm-val-clean">${cfg.speckleCleanup}%</span></div>
                                <input type="range" class="cm-range" id="cm-rng-clean" min="0" max="100" value="${cfg.speckleCleanup}">
                            </div>

                            <div class="cm-row-2" style="align-items:center;">
                                <button type="button" class="cm-color-chip" id="cm-photo-ink-chip">
                                    <span>${escapeXml(tr('Ink Color'))}</span>
                                    <span class="cm-swatch-box" id="cm-swatch-photo-ink" style="background:${escapeXml(cfg.inkColor)};"></span>
                                </button>
                                <label class="cm-check-label">
                                    <input type="checkbox" id="cm-chk-trans-bg"${cfg.transparentBg ? ' checked' : ''}>
                                    <span>${escapeXml(tr('Transparent Background'))}</span>
                                </label>
                            </div>

                            <label class="cm-check-label">
                                <input type="checkbox" id="cm-chk-border-title"${cfg.showBorderTitle ? ' checked' : ''}>
                                <span>${escapeXml(tr('Decorative Border & Title'))}</span>
                            </label>
                            <input type="text" class="cm-input" id="cm-caption-input" value="${escapeXml(cfg.captionText)}" placeholder="${escapeXml(tr('Color Me!'))}"${cfg.showBorderTitle ? '' : ' style="display:none;"'}>
                        </div>

                        <!-- MODE B: STAINED GLASS & MANDALA -->
                        <div class="cm-pane${cfg.studioMode === 'mandala' ? ' active' : ''}" id="cm-pane-mandala">
                            <div>
                                <div class="cm-field-label"><span>${escapeXml(tr('Quick Preset'))}</span></div>
                                <select id="cm-sel-preset" class="cm-select">${mandalaPresetOptionsHtml}</select>
                            </div>

                            <div>
                                <div class="cm-field-label"><span>${escapeXml(tr('Symmetrical Style'))}</span></div>
                                <div class="cm-style-grid" id="cm-style-grid">${mandalaStyleHtml}</div>
                            </div>

                            <div class="cm-row-2">
                                <div>
                                    <div class="cm-field-label"><span>${escapeXml(tr('Symmetry Folds'))}</span></div>
                                    <select id="cm-sel-folds" class="cm-select">${foldOptionsHtml}</select>
                                </div>
                                <div>
                                    <div class="cm-field-label"><span>${escapeXml(tr('Outer Frame'))}</span></div>
                                    <select id="cm-sel-frame" class="cm-select">${frameOptionsHtml}</select>
                                </div>
                            </div>

                            <div class="cm-slider-row">
                                <div class="cm-slider-head"><span>${escapeXml(tr('Ring Complexity'))}</span><span id="cm-val-rings">${cfg.ringComplexity}</span></div>
                                <input type="range" class="cm-range" id="cm-rng-rings" min="3" max="7" step="1" value="${cfg.ringComplexity}">
                            </div>
                            <div class="cm-slider-row">
                                <div class="cm-slider-head"><span>${escapeXml(tr('Line Weight'))}</span><span id="cm-val-lw">${cfg.mandalaLineWeight} px</span></div>
                                <input type="range" class="cm-range" id="cm-rng-lw" min="1.2" max="4.5" step="0.1" value="${cfg.mandalaLineWeight}">
                            </div>

                            <div class="cm-row-2">
                                <div>
                                    <div class="cm-field-label"><span>${escapeXml(tr('Ink Color'))}</span></div>
                                    <button type="button" class="cm-color-chip" id="cm-mandala-ink-chip">
                                        <span>${escapeXml(tr('Ink'))}</span>
                                        <span class="cm-swatch-box" id="cm-swatch-mandala-ink" style="background:${escapeXml(cfg.mandalaInkColor)};"></span>
                                    </button>
                                </div>
                                <div>
                                    <div class="cm-field-label"><span>${escapeXml(tr('Paper Fill'))}</span></div>
                                    <select id="cm-sel-paperfill" class="cm-select">
                                        <option value="white"${cfg.mandalaPaperFill === 'white' ? ' selected' : ''}>${escapeXml(tr('White'))}</option>
                                        <option value="transparent"${cfg.mandalaPaperFill === 'transparent' ? ' selected' : ''}>${escapeXml(tr('Transparent'))}</option>
                                    </select>
                                </div>
                            </div>

                            <div>
                                <div class="cm-field-label"><span>${escapeXml(tr('Pattern Seed'))}</span></div>
                                <div class="cm-seed-row">
                                    <span class="cm-seed-pill" id="cm-seed-readout">#${cfg.seed}</span>
                                    <button type="button" class="cm-action-btn" id="cm-seed-rand-btn">
                                        <i class="fas fa-dice" aria-hidden="true"></i>
                                        <span>${escapeXml(tr('Randomize'))}</span>
                                    </button>
                                </div>
                            </div>

                            <label class="cm-check-label">
                                <input type="checkbox" id="cm-chk-m-frame"${cfg.mandalaShowFrameTitle ? ' checked' : ''}>
                                <span>${escapeXml(tr('Show Decorative Frame & Title'))}</span>
                            </label>
                            <input type="text" class="cm-input" id="cm-m-title-input" value="${escapeXml(cfg.mandalaTitle)}" placeholder="${escapeXml(tr('Mindful Mandala'))}"${cfg.mandalaShowFrameTitle ? '' : ' style="display:none;"'}>
                        </div>
                    </div>

                    <div class="cm-preview-pane">
                        <div class="cm-preview-card">
                            <div class="cm-preview-toolbar">
                                <div style="display:flex; align-items:center; gap:6px;">
                                    <button type="button" class="cm-tool-pill" id="cm-compare-btn" style="${cfg.studioMode === 'photo' ? '' : 'display:none;'}">
                                        <i class="fas fa-columns" aria-hidden="true"></i>
                                        <span>${escapeXml(tr('Compare Original'))}</span>
                                    </button>
                                    <button type="button" class="cm-tool-pill" id="cm-toolbar-rand-btn" style="${cfg.studioMode === 'mandala' ? '' : 'display:none;'}">
                                        <i class="fas fa-dice" aria-hidden="true"></i>
                                        <span>${escapeXml(tr('Randomize'))}</span>
                                    </button>
                                </div>
                                <span class="cm-badge" id="cm-output-badge"></span>
                            </div>

                            <div class="cm-stage-host" id="cm-stage-host"></div>

                            <div class="cm-status-bar">
                                <span id="cm-status-left"></span>
                                <span id="cm-status-right"></span>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="cm-modal-footer">
                    <button type="button" class="cm-btn-secondary" id="cm-download-btn">
                        <i class="fas fa-download" aria-hidden="true"></i>
                        <span id="cm-download-label">${escapeXml(cfg.studioMode === 'mandala' ? tr('Download SVG') : tr('Download PNG'))}</span>
                    </button>
                    <div class="cm-footer-right">
                        <button type="button" class="cm-btn-secondary" id="cm-cancel-btn">${escapeXml(tr('Cancel'))}</button>
                        <button type="button" class="cm-btn-primary" id="cm-insert-btn">
                            <i class="fas fa-check" aria-hidden="true"></i>
                            <span>${escapeXml(editEl ? tr('Update Coloring Page') : tr('Insert Coloring Page'))}</span>
                        </button>
                    </div>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        const modalBox = overlay.querySelector('#cm-modal-box');
        const headerEl = overlay.querySelector('#cm-modal-header');
        const teardownDrag = makeModalDraggable(modalBox, headerEl);
        const selectCtrl = enhanceSelectControls(overlay);

        const stageHost = overlay.querySelector('#cm-stage-host');
        const outputBadge = overlay.querySelector('#cm-output-badge');
        const statusLeft = overlay.querySelector('#cm-status-left');
        const statusRight = overlay.querySelector('#cm-status-right');
        const compareBtn = overlay.querySelector('#cm-compare-btn');
        const toolbarRandBtn = overlay.querySelector('#cm-toolbar-rand-btn');
        const downloadLabel = overlay.querySelector('#cm-download-label');

        function renderPreviewNow() {
            if (cfg.studioMode === 'mandala') {
                const svg = renderMandalaSvg(cfg);
                stageHost.innerHTML = svg;
                outputBadge.textContent = tr('Vector SVG - {0}-Fold', [cfg.symmetryFolds]);
                statusLeft.textContent = tr('Pure Vector SVG (800 x 800)');
                statusRight.textContent = `${tr('Seed')} #${cfg.seed}`;
                downloadLabel.textContent = tr('Download SVG');
                return;
            }

            downloadLabel.textContent = tr('Download PNG');
            if (!activeSourceImg) {
                stageHost.innerHTML = `<div style="color:#64748b; font-size:13px;">${escapeXml(tr('Loading image...'))}</div>`;
                return;
            }

            const algoObj = PHOTO_MODES.find(m => m.id === cfg.photoAlgo) || PHOTO_MODES[0];
            outputBadge.textContent = algoObj.getName();
            statusLeft.textContent = `${activeSourceImg.naturalWidth || activeSourceImg.width} x ${activeSourceImg.naturalHeight || activeSourceImg.height} px`;
            statusRight.textContent = comparingOriginal ? tr('Showing Original') : tr('Coloring Outlines');

            if (comparingOriginal) {
                const orig = document.createElement('img');
                orig.src = activeSourceSrc;
                stageHost.innerHTML = '';
                stageHost.appendChild(orig);
            } else {
                const previewCanvas = convertImageToColoringCanvas(activeSourceImg, cfg, { maxDimension: 580 });
                stageHost.innerHTML = '';
                stageHost.appendChild(previewCanvas);
            }
        }

        function schedulePreview() {
            if (cfg.studioMode === 'mandala') {
                renderPreviewNow();
                return;
            }
            if (renderDebounceTimer) clearTimeout(renderDebounceTimer);
            renderDebounceTimer = setTimeout(renderPreviewNow, 30);
        }

        async function loadSourceAndRender(src) {
            activeSourceSrc = src;
            try {
                activeSourceImg = await loadImageFromSrc(src);
                renderPreviewNow();
            } catch (err) {
                console.warn('[ColoringMandalaStudio] Could not load source image:', err);
            }
        }

        function switchStudioMode(mode) {
            cfg.studioMode = mode === 'mandala' ? 'mandala' : 'photo';
            comparingOriginal = false;
            compareBtn.classList.remove('active');
            overlay.querySelector('#cm-mode-photo').classList.toggle('active', cfg.studioMode === 'photo');
            overlay.querySelector('#cm-mode-mandala').classList.toggle('active', cfg.studioMode === 'mandala');
            overlay.querySelector('#cm-pane-photo').classList.toggle('active', cfg.studioMode === 'photo');
            overlay.querySelector('#cm-pane-mandala').classList.toggle('active', cfg.studioMode === 'mandala');
            compareBtn.style.display = cfg.studioMode === 'photo' ? '' : 'none';
            toolbarRandBtn.style.display = cfg.studioMode === 'mandala' ? '' : 'none';
            renderPreviewNow();
        }

        overlay.querySelector('#cm-mode-photo').addEventListener('click', () => switchStudioMode('photo'));
        overlay.querySelector('#cm-mode-mandala').addEventListener('click', () => switchStudioMode('mandala'));

        // Mode A: Upload & Samples & Selected Canvas Image
        const fileInput = overlay.querySelector('#cm-file-input');
        overlay.querySelector('#cm-upload-btn').addEventListener('click', () => {
            fileInput.value = '';
            fileInput.click();
        });
        fileInput.addEventListener('change', (e) => {
            const file = e.target.files && e.target.files[0];
            if (!file) return;
            overlay.querySelectorAll('#cm-samples-grid .cm-chip-btn').forEach(b => b.classList.remove('active'));
            const lower = (file.name || '').toLowerCase();
            if ((lower.endsWith('.tif') || lower.endsWith('.tiff')) && window.OP_TIFF && typeof window.OP_TIFF.decodeFileToDataUrl === 'function') {
                window.OP_TIFF.decodeFileToDataUrl(file, (url) => {
                    if (url) loadSourceAndRender(url);
                });
                return;
            }
            const reader = new FileReader();
            reader.onload = (ev) => {
                if (ev.target && ev.target.result) loadSourceAndRender(ev.target.result);
            };
            reader.readAsDataURL(file);
        });

        overlay.querySelector('#cm-use-selected-btn').addEventListener('click', () => {
            if (!selectedCanvasImgSrc) return;
            overlay.querySelectorAll('#cm-samples-grid .cm-chip-btn').forEach(b => b.classList.remove('active'));
            loadSourceAndRender(selectedCanvasImgSrc);
        });

        overlay.querySelectorAll('#cm-cat-bar .cm-cat-pill').forEach(pill => {
            pill.addEventListener('click', () => {
                activeSampleCategory = pill.getAttribute('data-cat') || 'all';
                overlay.querySelectorAll('#cm-cat-bar .cm-cat-pill').forEach(p => p.classList.toggle('active', p === pill));
                overlay.querySelectorAll('#cm-samples-grid .cm-chip-btn').forEach(btn => {
                    const cat = btn.getAttribute('data-cat');
                    btn.style.display = (activeSampleCategory === 'all' || cat === activeSampleCategory) ? '' : 'none';
                });
            });
        });

        overlay.querySelectorAll('#cm-samples-grid .cm-chip-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const sid = btn.getAttribute('data-sample');
                const sample = SAMPLE_ILLUSTRATIONS.find(s => s.id === sid);
                if (!sample) return;
                cfg.sampleId = sid;
                overlay.querySelectorAll('#cm-samples-grid .cm-chip-btn').forEach(b => b.classList.toggle('active', b === btn));
                loadSourceAndRender(encodeSvgUri(sample.svg));
            });
        });

        overlay.querySelectorAll('#cm-algo-grid .cm-algo-tile').forEach(btn => {
            btn.addEventListener('click', () => {
                cfg.photoAlgo = btn.getAttribute('data-algo') || 'clean-outlines';
                overlay.querySelectorAll('#cm-algo-grid .cm-algo-tile').forEach(b => b.classList.toggle('active', b === btn));
                schedulePreview();
            });
        });

        overlay.querySelector('#cm-rng-detail').addEventListener('input', (e) => {
            cfg.lineDetail = clamp(e.target.value, 10, 100);
            overlay.querySelector('#cm-val-detail').textContent = `${cfg.lineDetail}%`;
            schedulePreview();
        });
        overlay.querySelector('#cm-rng-thick').addEventListener('input', (e) => {
            cfg.lineThickness = clamp(e.target.value, 1, 5);
            overlay.querySelector('#cm-val-thick').textContent = String(cfg.lineThickness);
            schedulePreview();
        });
        overlay.querySelector('#cm-rng-clean').addEventListener('input', (e) => {
            cfg.speckleCleanup = clamp(e.target.value, 0, 100);
            overlay.querySelector('#cm-val-clean').textContent = `${cfg.speckleCleanup}%`;
            schedulePreview();
        });

        overlay.querySelector('#cm-chk-trans-bg').addEventListener('change', (e) => {
            cfg.transparentBg = !!e.target.checked;
            schedulePreview();
        });
        const captionInp = overlay.querySelector('#cm-caption-input');
        overlay.querySelector('#cm-chk-border-title').addEventListener('change', (e) => {
            cfg.showBorderTitle = !!e.target.checked;
            captionInp.style.display = cfg.showBorderTitle ? '' : 'none';
            schedulePreview();
        });
        captionInp.addEventListener('input', () => {
            cfg.captionText = captionInp.value;
            schedulePreview();
        });

        compareBtn.addEventListener('click', () => {
            comparingOriginal = !comparingOriginal;
            compareBtn.classList.toggle('active', comparingOriginal);
            renderPreviewNow();
        });

        // Mode B: Mandala presets & controls
        const presetSel = overlay.querySelector('#cm-sel-preset');
        const markPresetCustom = () => {
            if (presetSel && presetSel.value !== 'custom') {
                presetSel.value = 'custom';
                selectCtrl.syncAll();
            }
        };

        if (presetSel) {
            presetSel.addEventListener('change', (e) => {
                const pid = e.target.value;
                const preset = MANDALA_PRESETS.find(p => p.id === pid);
                if (!preset || !preset.config) return;
                Object.assign(cfg, preset.config);
                overlay.querySelectorAll('#cm-style-grid .cm-style-tile').forEach(b => {
                    b.classList.toggle('active', b.getAttribute('data-mstyle') === cfg.mandalaStyle);
                });
                const fSel = overlay.querySelector('#cm-sel-folds');
                if (fSel) fSel.value = String(cfg.symmetryFolds);
                const frSel = overlay.querySelector('#cm-sel-frame');
                if (frSel) frSel.value = cfg.outerFrame;
                const rRng = overlay.querySelector('#cm-rng-rings');
                if (rRng) rRng.value = String(cfg.ringComplexity);
                const rVal = overlay.querySelector('#cm-val-rings');
                if (rVal) rVal.textContent = String(cfg.ringComplexity);
                const lwRng = overlay.querySelector('#cm-rng-lw');
                if (lwRng) lwRng.value = String(cfg.mandalaLineWeight);
                const lwVal = overlay.querySelector('#cm-val-lw');
                if (lwVal) lwVal.textContent = `${cfg.mandalaLineWeight} px`;
                const mFrameChk = overlay.querySelector('#cm-chk-m-frame');
                if (mFrameChk) mFrameChk.checked = !!cfg.mandalaShowFrameTitle;
                if (mTitleInp) mTitleInp.style.display = cfg.mandalaShowFrameTitle ? '' : 'none';
                selectCtrl.syncAll();
                renderPreviewNow();
            });
        }

        overlay.querySelectorAll('#cm-style-grid .cm-style-tile').forEach(btn => {
            btn.addEventListener('click', () => {
                cfg.mandalaStyle = btn.getAttribute('data-mstyle') || 'lotus-mandala';
                overlay.querySelectorAll('#cm-style-grid .cm-style-tile').forEach(b => b.classList.toggle('active', b === btn));
                markPresetCustom();
                renderPreviewNow();
            });
        });
        overlay.querySelector('#cm-sel-folds').addEventListener('change', (e) => {
            cfg.symmetryFolds = parseInt(e.target.value, 10) || 12;
            markPresetCustom();
            renderPreviewNow();
        });
        overlay.querySelector('#cm-sel-frame').addEventListener('change', (e) => {
            cfg.outerFrame = e.target.value || 'circle';
            markPresetCustom();
            renderPreviewNow();
        });
        overlay.querySelector('#cm-rng-rings').addEventListener('input', (e) => {
            cfg.ringComplexity = Math.round(clamp(e.target.value, 3, 7));
            overlay.querySelector('#cm-val-rings').textContent = String(cfg.ringComplexity);
            markPresetCustom();
            renderPreviewNow();
        });
        overlay.querySelector('#cm-rng-lw').addEventListener('input', (e) => {
            cfg.mandalaLineWeight = Number(clamp(e.target.value, 1.2, 4.5).toFixed(1));
            overlay.querySelector('#cm-val-lw').textContent = `${cfg.mandalaLineWeight} px`;
            markPresetCustom();
            renderPreviewNow();
        });
        overlay.querySelector('#cm-sel-paperfill').addEventListener('change', (e) => {
            cfg.mandalaPaperFill = e.target.value === 'transparent' ? 'transparent' : 'white';
            markPresetCustom();
            renderPreviewNow();
        });

        const randomizeSeed = () => {
            cfg.seed = Math.floor(10000 + Math.random() * 899999);
            overlay.querySelector('#cm-seed-readout').textContent = `#${cfg.seed}`;
            renderPreviewNow();
        };
        overlay.querySelector('#cm-seed-rand-btn').addEventListener('click', randomizeSeed);
        toolbarRandBtn.addEventListener('click', randomizeSeed);

        const mTitleInp = overlay.querySelector('#cm-m-title-input');
        overlay.querySelector('#cm-chk-m-frame').addEventListener('change', (e) => {
            cfg.mandalaShowFrameTitle = !!e.target.checked;
            mTitleInp.style.display = cfg.mandalaShowFrameTitle ? '' : 'none';
            markPresetCustom();
            renderPreviewNow();
        });
        mTitleInp.addEventListener('input', () => {
            cfg.mandalaTitle = mTitleInp.value;
            renderPreviewNow();
        });

        // Color Pickers (CustomColorPicker)
        const bindColorChip = (chipId, swatchId, key) => {
            const chip = overlay.querySelector(chipId);
            const swEl = overlay.querySelector(swatchId);
            if (!chip) return;
            chip.addEventListener('click', (e) => {
                e.stopPropagation();
                selectCtrl.closeAll();
                const initCol = cfg[key] || '#111827';
                const applyCol = (picked) => {
                    const clean = normalizeHexColor(picked, initCol);
                    cfg[key] = clean === 'none' ? '#111827' : clean;
                    if (swEl) swEl.style.background = cfg[key];
                    schedulePreview();
                };
                if (window.CustomColorPicker && typeof window.CustomColorPicker.open === 'function') {
                    window.CustomColorPicker.open(chip, initCol, applyCol);
                } else {
                    const inp = document.createElement('input');
                    inp.type = 'color';
                    inp.value = initCol;
                    inp.addEventListener('input', () => applyCol(inp.value));
                    inp.click();
                }
            });
        };
        bindColorChip('#cm-photo-ink-chip', '#cm-swatch-photo-ink', 'inkColor');
        bindColorChip('#cm-mandala-ink-chip', '#cm-swatch-mandala-ink', 'mandalaInkColor');

        // Help, Close & XP Attention Flash
        overlay.querySelector('#cm-help-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            selectCtrl.closeAll();
            if (window.OpenPublisherHelp && typeof window.OpenPublisherHelp.open === 'function') {
                window.OpenPublisherHelp.open('coloring-mandala');
            }
        });

        let onKeyDown = null;
        const closeModal = () => {
            if (renderDebounceTimer) clearTimeout(renderDebounceTimer);
            teardownDrag();
            selectCtrl.destroy();
            if (window.CustomColorPicker && window.CustomColorPicker.isOpen && typeof window.CustomColorPicker.close === 'function') {
                window.CustomColorPicker.close();
            }
            if (onKeyDown) document.removeEventListener('keydown', onKeyDown);
            overlay.remove();
        };
        onKeyDown = (e) => {
            if (e.key !== 'Escape') return;
            if (window.CustomColorPicker && window.CustomColorPicker.isOpen && typeof window.CustomColorPicker.close === 'function') {
                window.CustomColorPicker.close();
                return;
            }
            const helpOverlay = document.getElementById('op-universal-help-overlay');
            if (helpOverlay && helpOverlay.style.display !== 'none') return;
            e.preventDefault();
            closeModal();
        };
        document.addEventListener('keydown', onKeyDown);

        overlay.querySelector('#cm-close-x').addEventListener('click', closeModal);
        overlay.querySelector('#cm-cancel-btn').addEventListener('click', closeModal);
        overlay.addEventListener('mousedown', (e) => {
            if (window.CustomColorPicker && window.CustomColorPicker.isOpen) return;
            if (e.target === overlay) {
                if (typeof window.triggerModalPulse === 'function') window.triggerModalPulse(modalBox);
                else if (typeof window.triggerModalAttentionFlash === 'function') window.triggerModalAttentionFlash(modalBox);
            }
        });

        // Download SVG / PNG
        overlay.querySelector('#cm-download-btn').addEventListener('click', () => {
            if (cfg.studioMode === 'mandala') {
                const svg = renderMandalaSvg(cfg);
                const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `openpublisher-${cfg.mandalaStyle}-${cfg.symmetryFolds}fold-${cfg.seed}.svg`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(() => URL.revokeObjectURL(url), 1500);
            } else if (activeSourceImg) {
                const hiRes = convertImageToColoringCanvas(activeSourceImg, cfg, { maxDimension: 1200 });
                const a = document.createElement('a');
                a.href = hiRes.toDataURL('image/png');
                a.download = `openpublisher-coloring-${cfg.photoAlgo}.png`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
            }
        });

        // Insert / Update Coloring Page on #paper
        overlay.querySelector('#cm-insert-btn').addEventListener('click', () => {
            const finalCfg = Object.assign({}, cfg);
            if (finalCfg.studioMode === 'mandala') {
                const svg = renderMandalaSvg(finalCfg);
                const uri = encodeSvgUri(svg);
                closeModal();
                insertOrUpdateOnCanvas(finalCfg, uri, 800, 800, editEl);
            } else if (activeSourceImg) {
                const hiRes = convertImageToColoringCanvas(activeSourceImg, finalCfg, { maxDimension: 1200 });
                const pngUri = hiRes.toDataURL('image/png');
                const nw = hiRes.width, nh = hiRes.height;
                closeModal();
                insertOrUpdateOnCanvas(finalCfg, pngUri, nw, nh, editEl);
            }
        });

        selectCtrl.syncAll();
        if (cfg.studioMode === 'mandala') {
            renderPreviewNow();
            // Preload sample image quietly so switching to Photo mode is instant
            loadImageFromSrc(activeSourceSrc).then(img => { activeSourceImg = img; }).catch(() => {});
        } else {
            loadSourceAndRender(activeSourceSrc);
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', installCanvasHandlers);
    } else {
        installCanvasHandlers();
    }

    window.ColoringMandalaStudio = {
        showModal,
        convertImageToColoringCanvas,
        renderMandalaSvg
    };
})(window);
