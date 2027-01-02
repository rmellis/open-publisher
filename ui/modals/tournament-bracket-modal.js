// OpenPublisher - Tournament Bracket Builder Studio (v5.34.6)
// 100% offline pure-vector SVG Tournament Bracket generator:
//   - 4 Formats: Single Elimination, Split Championship, Single + 3rd Place, Double Elimination
//   - 4 Sizes: 4, 8, 16, 32 teams with standard balanced seeding, auto-BYEs, Shuffle & 5 quick sample rosters
//   - 4 Visual Styles & 3 Connector Line Styles, Landscape / Portrait layouts, Score Boxes, Seed Badges, Trophy Banner
// Complete with Download SVG, proportional canvas insertion, .opub persistence & double-click re-editing.

(function (window) {
    'use strict';

    const OVERLAY_ID = 'op-tournament-bracket-modal';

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

    function shuffleInPlace(arr, rng) {
        for (let i = arr.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            const tmp = arr[i];
            arr[i] = arr[j];
            arr[j] = tmp;
        }
        return arr;
    }

    function encodeSvgDataUri(svg) {
        return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    }

    function truncateLabel(text, maxChars) {
        const s = String(text || '').trim();
        if (!s) return '';
        const cap = Math.max(4, Math.floor(maxChars || 16));
        if (s.length <= cap) return s;
        return s.slice(0, Math.max(3, cap - 1)).trimEnd() + '...';
    }

    // =========================================================================
    // 1. CATALOG DEFINITIONS, SAMPLE ROSTERS & NORMALIZED CONFIGURATION
    // =========================================================================
    const BRACKET_FORMATS = [
        { id: 'single', icon: 'fa-sitemap', getName: () => tr('Single Elimination') },
        { id: 'split', icon: 'fa-arrows-alt-h', getName: () => tr('Split Championship') },
        { id: 'consolation', icon: 'fa-medal', getName: () => tr('Single + 3rd Place') },
        { id: 'double', icon: 'fa-layer-group', getName: () => tr('Double Elimination') }
    ];

    const BRACKET_SIZES = [4, 8, 16, 32];

    const VISUAL_STYLES = [
        { id: 'classic', getName: () => tr('Classic Print') },
        { id: 'broadcast', getName: () => tr('Sports Broadcast') },
        { id: 'rounded', getName: () => tr('Modern Rounded') },
        { id: 'ink-saver', getName: () => tr('Minimal Line Art') }
    ];

    const CONNECTOR_STYLES = [
        { id: 'orthogonal', getName: () => tr('Crisp Orthogonal') },
        { id: 'rounded-elbow', getName: () => tr('Rounded Elbows') },
        { id: 'bezier', getName: () => tr('Smooth Curved') }
    ];

    const ORIENTATIONS = [
        { id: 'landscape', getName: () => tr('Landscape') },
        { id: 'portrait', getName: () => tr('Portrait') }
    ];

    const SAMPLE_ROSTERS = [
        {
            id: 'blank',
            getName: () => tr('Blank Printable'),
            title: 'Annual Championship Bracket',
            subtitle: 'Date / Venue',
            teams: []
        },
        {
            id: 'sports',
            getName: () => tr('School Sports Day'),
            title: 'School Sports Day Championship',
            subtitle: 'Main Field - All Houses',
            teams: [
                'Red Falcons', 'Blue Tigers', 'Gold Eagles', 'Green Wolves',
                'Silver Sharks', 'Purple Bears', 'Orange Lions', 'Teal Dolphins',
                'Crimson Hawks', 'Cobalt Panthers', 'Amber Foxes', 'Emerald Stags',
                'Indigo Owls', 'Coral Mustangs', 'Jade Cougars', 'Bronze Cobras',
                'Ruby Hornets', 'Navy Otters', 'Ochre Badgers', 'Mint Pelicans',
                'Scarlet Rams', 'Azure Lynx', 'Copper Bisons', 'Lime Cheetahs',
                'Maroon Ravens', 'Sky Orcas', 'Topaz Griffins', 'Olive Beavers',
                'Rose Flamingos', 'Slate Huskies', 'Saffron Condors', 'Cyan Barracudas'
            ]
        },
        {
            id: 'esports',
            getName: () => tr('Esports Championship'),
            title: 'Esports Invitational Finals',
            subtitle: 'Grand Arena - Best of 3',
            teams: [
                'Nova Pulse', 'Apex Vipers', 'Quantum Drift', 'Cyber Hawks',
                'Solar Flare', 'Frost Byte', 'Neon Titans', 'Shadow Fox',
                'Hyperion GG', 'Pixel Forge', 'Omega Rift', 'Cobalt Surge',
                'Vortex Nine', 'Laser Lynx', 'Turbo Sparks', 'Iron Phoenix',
                'Starlight Crew', 'Zero Latency', 'Glitch Squad', 'Prism Esports',
                'Pulse Wave', 'Echo Knights', 'Vector Prime', 'Nebula Core',
                'Aegis Guild', 'Zenith Rush', 'Binary Storm', 'Volt Breakers',
                'Mirage Five', 'Orbit Legends', 'Fusion Edge', 'Photon Strikers'
            ]
        },
        {
            id: 'trivia',
            getName: () => tr('Office Trivia Cup'),
            title: 'Annual Office Trivia Cup',
            subtitle: 'Friday Social - Conference Hall',
            teams: [
                'Quiz Whizzes', 'Coffee Coders', 'Pixel Pushers', 'Sheet Wizards',
                'Brain Trust', 'Snack Attack', 'Ctrl Alt Elite', 'Desk Ninjas',
                'Fact Checkers', 'Reply All', 'Paper Jams', 'Tea Titans',
                'Deadline Heroes', 'Smart Cookies', 'Buzzer Beaters', 'Mind Benders',
                'Wild Guesses', 'Logic Squad', 'Chart Toppers', 'Sticky Notes',
                'Lunch Bunch', 'Data Dragons', 'Quick Thinkers', 'Agenda Setters',
                'Mute Button', 'Idea Spark', 'Slide Masters', 'Cloud Surfers',
                'Sprint Stars', 'Trivia Champs', 'Copy Pasters', 'Bonus Points'
            ]
        },
        {
            id: 'bakeoff',
            getName: () => tr('Community Bake-Off'),
            title: 'Community Bake-Off Bracket',
            subtitle: 'Village Hall - Taste & Vote',
            teams: [
                'Lemon Drizzle', 'Velvet Fudge', 'Berry Tart', 'Cinnamon Swirl',
                'Honey Scone', 'Apple Crumble', 'Caramel Crunch', 'Matcha Roll',
                'Peach Cobbler', 'Pecan Pie', 'Cherry Bakewell', 'Ginger Snap',
                'Vanilla Sponge', 'Mocha Brownie', 'Apricot Danish', 'Maple Donut',
                'Almond Croissant', 'Blueberry Muffin', 'Toffee Pudding', 'Pear Galette',
                'Orange Polenta', 'Hazelnut Torte', 'Plum Strudel', 'Coconut Macaroon',
                'Spiced Carrot', 'Banana Loaf', 'Pistachio Eclair', 'Fig Focaccia',
                'Raspberry Pavlova', 'Chai Cupcake', 'Rhubarb Pie', 'Butter Brioche'
            ]
        }
    ];

    function getDefaultSampleText(rosterId, size) {
        const spec = SAMPLE_ROSTERS.find(r => r.id === rosterId) || SAMPLE_ROSTERS[1];
        if (!spec.teams.length) return '';
        return spec.teams.slice(0, size).join('\n');
    }

    function normalizeConfig(raw) {
        const c = raw || {};
        const format = BRACKET_FORMATS.some(f => f.id === c.format) ? c.format : 'single';
        const rawSize = parseInt(c.size, 10);
        const size = BRACKET_SIZES.includes(rawSize) ? rawSize : 8;
        const rosterPreset = SAMPLE_ROSTERS.some(r => r.id === c.rosterPreset) ? c.rosterPreset : 'sports';
        const blankMode = c.blankMode != null ? !!c.blankMode : (rosterPreset === 'blank');
        const teamsText = c.teamsText != null
            ? String(c.teamsText)
            : getDefaultSampleText(rosterPreset === 'blank' ? 'sports' : rosterPreset, size);

        return {
            format,
            size,
            rosterPreset,
            blankMode,
            teamsText,
            visualStyle: VISUAL_STYLES.some(v => v.id === c.visualStyle) ? c.visualStyle : 'broadcast',
            connectorStyle: CONNECTOR_STYLES.some(cs => cs.id === c.connectorStyle) ? c.connectorStyle : 'orthogonal',
            orientation: ORIENTATIONS.some(o => o.id === c.orientation) ? c.orientation : 'landscape',
            accentColor: normalizeHexColor(c.accentColor, '#007670'),
            lineColor: normalizeHexColor(c.lineColor, '#111827'),
            paperFill: c.paperFill === 'transparent' ? 'transparent' : 'white',
            showRoundHeaders: c.showRoundHeaders != null ? !!c.showRoundHeaders : true,
            showSeeds: c.showSeeds != null ? !!c.showSeeds : true,
            showScoreBoxes: c.showScoreBoxes != null ? !!c.showScoreBoxes : true,
            showMatchNumbers: c.showMatchNumbers != null ? !!c.showMatchNumbers : false,
            showBanner: c.showBanner != null ? !!c.showBanner : true,
            titleText: c.titleText != null ? String(c.titleText) : 'Annual Championship Bracket',
            subtitleText: c.subtitleText != null ? String(c.subtitleText) : 'Date / Venue',
            seed: Math.max(1, Math.min(999999, parseInt(c.seed, 10) || 40217))
        };
    }

    // =========================================================================
    // 2. STANDARD TOURNAMENT SEEDING, AUTO-BYE BALANCING & BRACKET MODEL
    // =========================================================================
    function generateSeedOrder(size) {
        let order = [1, 2];
        while (order.length < size) {
            const nextSize = order.length * 2;
            const next = [];
            for (let i = 0; i < order.length; i++) {
                const s = order[i];
                next.push(s, nextSize + 1 - s);
            }
            order = next;
        }
        return order;
    }

    function parseParticipantLines(teamsText) {
        return String(teamsText || '')
            .split(/\r?\n/)
            .map(s => s.trim())
            .filter(Boolean);
    }

    function getRoundHeaderLabel(roundIndex, totalRounds, isSplitWing) {
        const remaining = Math.pow(2, totalRounds - roundIndex);
        if (isSplitWing) {
            const fullRemaining = remaining * 2;
            if (fullRemaining === 4) return tr('Semifinals');
            if (fullRemaining === 8) return tr('Quarterfinals');
            if (fullRemaining === 16) return tr('Round of 16');
            if (fullRemaining === 32) return tr('Round of 32');
            return tr('Round {0}', [roundIndex + 1]);
        }
        if (remaining === 2) return tr('Final');
        if (remaining === 4) return tr('Semifinals');
        if (remaining === 8) return tr('Quarterfinals');
        if (remaining === 16) return tr('Round of 16');
        if (remaining === 32) return tr('Round of 32');
        return tr('Round {0}', [roundIndex + 1]);
    }

    function buildSeededFirstRoundSlots(effectiveSize, cfg) {
        const seedOrder = generateSeedOrder(effectiveSize);
        const names = cfg.blankMode ? [] : parseParticipantLines(cfg.teamsText);

        return seedOrder.map((seedNum) => {
            if (cfg.blankMode) {
                return { seed: seedNum, name: '', isBye: false, isBlank: true };
            }
            if (seedNum <= names.length) {
                return { seed: seedNum, name: names[seedNum - 1], isBye: false, isBlank: false };
            }
            return { seed: seedNum, name: tr('BYE'), isBye: true, isBlank: false };
        });
    }

    function buildBracketModel(rawCfg) {
        const cfg = normalizeConfig(rawCfg);
        const effectiveSize = (cfg.format === 'double' && cfg.size > 16) ? 16 : cfg.size;
        const slots = buildSeededFirstRoundSlots(effectiveSize, cfg);
        const roundCount = Math.round(Math.log2(effectiveSize));
        let matchCounter = 1;

        const makeEmptySlot = () => ({ seed: null, name: '', isBye: false, isBlank: true });

        if (cfg.format === 'split') {
            const wingRounds = Math.max(1, roundCount - 1);
            const halfSlots = effectiveSize / 2;
            const leftSlots = slots.slice(0, halfSlots);
            const rightSlots = slots.slice(halfSlots);

            const buildWing = (wingSlotList, prefix) => {
                const rounds = [];
                for (let r = 0; r < wingRounds; r++) {
                    const count = Math.pow(2, wingRounds - 1 - r);
                    const matches = [];
                    for (let m = 0; m < count; m++) {
                        const top = r === 0 ? wingSlotList[m * 2] : makeEmptySlot();
                        const bot = r === 0 ? wingSlotList[m * 2 + 1] : makeEmptySlot();
                        matches.push({
                            id: `${prefix}-r${r}-m${m}`,
                            matchNum: matchCounter++,
                            roundIndex: r,
                            top,
                            bottom: bot
                        });
                    }
                    rounds.push({
                        label: getRoundHeaderLabel(r, wingRounds, true),
                        matches
                    });
                }
                return rounds;
            };

            const leftRounds = buildWing(leftSlots, 'L');
            const rightRounds = buildWing(rightSlots, 'R');
            const finalMatch = {
                id: 'center-final',
                matchNum: matchCounter++,
                roundIndex: wingRounds,
                top: makeEmptySlot(),
                bottom: makeEmptySlot()
            };

            return {
                format: 'split',
                cfg,
                effectiveSize,
                totalMatches: matchCounter - 1,
                leftRounds,
                rightRounds,
                finalMatch
            };
        }

        if (cfg.format === 'double') {
            const winnersRounds = [];
            for (let r = 0; r < roundCount; r++) {
                const count = Math.pow(2, roundCount - 1 - r);
                const matches = [];
                for (let m = 0; m < count; m++) {
                    const top = r === 0 ? slots[m * 2] : makeEmptySlot();
                    const bot = r === 0 ? slots[m * 2 + 1] : makeEmptySlot();
                    matches.push({
                        id: `W-r${r}-m${m}`,
                        matchNum: matchCounter++,
                        roundIndex: r,
                        top,
                        bottom: bot
                    });
                }
                winnersRounds.push({
                    label: r === roundCount - 1 ? tr('Winners Final') : tr('Winners R{0}', [r + 1]),
                    matches
                });
            }

            const losersRoundCount = 2 * (roundCount - 1);
            const losersRounds = [];
            for (let lr = 0; lr < losersRoundCount; lr++) {
                const exp = Math.floor(lr / 2);
                const count = Math.max(1, Math.pow(2, (roundCount - 2) - exp));
                const matches = [];
                for (let m = 0; m < count; m++) {
                    matches.push({
                        id: `L-r${lr}-m${m}`,
                        matchNum: matchCounter++,
                        roundIndex: lr,
                        top: makeEmptySlot(),
                        bottom: makeEmptySlot(),
                        receivesDropDown: (lr % 2 === 1)
                    });
                }
                losersRounds.push({
                    label: lr === losersRoundCount - 1 ? tr('Losers Final') : tr('Losers R{0}', [lr + 1]),
                    matches
                });
            }

            const grandFinal = {
                id: 'grand-final',
                matchNum: matchCounter++,
                roundIndex: roundCount,
                top: makeEmptySlot(),
                bottom: makeEmptySlot()
            };

            return {
                format: 'double',
                cfg,
                effectiveSize,
                totalMatches: matchCounter - 1,
                winnersRounds,
                losersRounds,
                grandFinal
            };
        }

        // Single Elimination & Single + 3rd Place Consolation
        const rounds = [];
        for (let r = 0; r < roundCount; r++) {
            const count = Math.pow(2, roundCount - 1 - r);
            const matches = [];
            for (let m = 0; m < count; m++) {
                const top = r === 0 ? slots[m * 2] : makeEmptySlot();
                const bot = r === 0 ? slots[m * 2 + 1] : makeEmptySlot();
                matches.push({
                    id: `S-r${r}-m${m}`,
                    matchNum: matchCounter++,
                    roundIndex: r,
                    top,
                    bottom: bot
                });
            }
            rounds.push({
                label: getRoundHeaderLabel(r, roundCount, false),
                matches
            });
        }

        const thirdPlaceMatch = cfg.format === 'consolation'
            ? {
                id: 'third-place',
                matchNum: matchCounter++,
                roundIndex: roundCount - 1,
                top: makeEmptySlot(),
                bottom: makeEmptySlot()
            }
            : null;

        return {
            format: cfg.format,
            cfg,
            effectiveSize,
            totalMatches: matchCounter - 1,
            rounds,
            thirdPlaceMatch
        };
    }

    // =========================================================================
    // 3. PURE-VECTOR INLINE SVG RENDERER (4 STYLES, 3 CONNECTORS, ZERO OVERLAP)
    // =========================================================================
    function getCanvasSize(cfg) {
        return cfg.orientation === 'portrait'
            ? { W: 760, H: 1040 }
            : { W: 1040, H: 720 };
    }

    function renderTrophyIcon(cx, cy, size, color) {
        const s = size * 0.5;
        const c = escapeXml(color);
        const sw = fmt(Math.max(1.3, size * 0.08));
        return `<g transform="translate(${fmt(cx)},${fmt(cy)})" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">` +
            `<path d="M ${fmt(-s * 0.62)} ${fmt(-s * 0.72)} H ${fmt(s * 0.62)} V ${fmt(-s * 0.08)} C ${fmt(s * 0.62)} ${fmt(s * 0.34)}, ${fmt(s * 0.28)} ${fmt(s * 0.48)}, 0 ${fmt(s * 0.48)} C ${fmt(-s * 0.28)} ${fmt(s * 0.48)}, ${fmt(-s * 0.62)} ${fmt(s * 0.34)}, ${fmt(-s * 0.62)} ${fmt(-s * 0.08)} Z" fill="${c}" fill-opacity="0.16"/>` +
            `<path d="M ${fmt(-s * 0.62)} ${fmt(-s * 0.56)} H ${fmt(-s * 0.94)} C ${fmt(-s * 0.98)} ${fmt(-s * 0.08)}, ${fmt(-s * 0.80)} ${fmt(s * 0.14)}, ${fmt(-s * 0.50)} ${fmt(s * 0.14)}"/>` +
            `<path d="M ${fmt(s * 0.62)} ${fmt(-s * 0.56)} H ${fmt(s * 0.94)} C ${fmt(s * 0.98)} ${fmt(-s * 0.08)}, ${fmt(s * 0.80)} ${fmt(s * 0.14)}, ${fmt(s * 0.50)} ${fmt(s * 0.14)}"/>` +
            `<line x1="0" y1="${fmt(s * 0.48)}" x2="0" y2="${fmt(s * 0.78)}"/>` +
            `<path d="M ${fmt(-s * 0.44)} ${fmt(s * 0.78)} H ${fmt(s * 0.44)} L ${fmt(s * 0.52)} ${fmt(s * 0.94)} H ${fmt(-s * 0.52)} Z" fill="${c}" fill-opacity="0.28"/>` +
            `</g>`;
    }

    function renderConnectorPath(x1, y1, x2, y2, style, color, strokeW) {
        const c = escapeXml(color);
        const sw = fmt(strokeW || 1.45);
        if (Math.abs(y2 - y1) < 0.4) {
            return `<line x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}" stroke="${c}" stroke-width="${sw}" stroke-linecap="round"/>`;
        }
        const midX = (x1 + x2) * 0.5;
        if (style === 'bezier') {
            return `<path d="M ${fmt(x1)} ${fmt(y1)} C ${fmt(midX)} ${fmt(y1)}, ${fmt(midX)} ${fmt(y2)}, ${fmt(x2)} ${fmt(y2)}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round"/>`;
        }
        if (style === 'rounded-elbow') {
            const dx = x2 - x1;
            const dy = y2 - y1;
            const dirX = dx >= 0 ? 1 : -1;
            const dirY = dy >= 0 ? 1 : -1;
            const r = Math.min(8, Math.abs(dx) * 0.28, Math.abs(dy) * 0.42);
            if (r >= 1.2) {
                return `<path d="M ${fmt(x1)} ${fmt(y1)} H ${fmt(midX - dirX * r)} Q ${fmt(midX)} ${fmt(y1)} ${fmt(midX)} ${fmt(y1 + dirY * r)} V ${fmt(y2 - dirY * r)} Q ${fmt(midX)} ${fmt(y2)} ${fmt(midX + dirX * r)} ${fmt(y2)} H ${fmt(x2)}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
            }
        }
        return `<path d="M ${fmt(x1)} ${fmt(y1)} H ${fmt(midX)} V ${fmt(y2)} H ${fmt(x2)}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
    }

    function renderRoundHeaderPill(cx, yTop, w, h, label, cfg) {
        const accent = escapeXml(cfg.accentColor);
        const ink = escapeXml(cfg.lineColor);
        const fs = Math.max(8, Math.min(11.5, h * 0.52));
        const maxCh = Math.max(6, Math.floor((w - 8) / (fs * 0.56)));
        const txt = truncateLabel(label, maxCh);

        if (cfg.visualStyle === 'broadcast') {
            return `<g>` +
                `<rect x="${fmt(cx - w * 0.5)}" y="${fmt(yTop)}" width="${fmt(w)}" height="${fmt(h)}" rx="${fmt(h * 0.45)}" fill="${accent}"/>` +
                `<text x="${fmt(cx)}" y="${fmt(yTop + h * 0.52)}" text-anchor="middle" dominant-baseline="central" font-family="'Segoe UI', Arial, sans-serif" font-size="${fmt(fs)}" font-weight="700" fill="#ffffff">${escapeXml(txt)}</text>` +
                `</g>`;
        }
        if (cfg.visualStyle === 'rounded') {
            return `<g>` +
                `<rect x="${fmt(cx - w * 0.5)}" y="${fmt(yTop)}" width="${fmt(w)}" height="${fmt(h)}" rx="${fmt(h * 0.45)}" fill="${accent}" fill-opacity="0.14" stroke="${accent}" stroke-width="1"/>` +
                `<text x="${fmt(cx)}" y="${fmt(yTop + h * 0.52)}" text-anchor="middle" dominant-baseline="central" font-family="'Segoe UI', Arial, sans-serif" font-size="${fmt(fs)}" font-weight="700" fill="${accent}">${escapeXml(txt)}</text>` +
                `</g>`;
        }
        if (cfg.visualStyle === 'ink-saver') {
            return `<g>` +
                `<text x="${fmt(cx)}" y="${fmt(yTop + h * 0.48)}" text-anchor="middle" dominant-baseline="central" font-family="'Segoe UI', Arial, sans-serif" font-size="${fmt(fs)}" font-weight="700" fill="${ink}">${escapeXml(txt)}</text>` +
                `<line x1="${fmt(cx - w * 0.36)}" y1="${fmt(yTop + h - 1)}" x2="${fmt(cx + w * 0.36)}" y2="${fmt(yTop + h - 1)}" stroke="${ink}" stroke-width="1" stroke-opacity="0.45"/>` +
                `</g>`;
        }
        return `<g>` +
            `<rect x="${fmt(cx - w * 0.5)}" y="${fmt(yTop)}" width="${fmt(w)}" height="${fmt(h)}" rx="3" fill="${ink}" fill-opacity="0.06" stroke="${ink}" stroke-width="0.9" stroke-opacity="0.35"/>` +
            `<text x="${fmt(cx)}" y="${fmt(yTop + h * 0.52)}" text-anchor="middle" dominant-baseline="central" font-family="'Segoe UI', Arial, sans-serif" font-size="${fmt(fs)}" font-weight="700" fill="${ink}">${escapeXml(txt)}</text>` +
            `</g>`;
    }

    function renderMatchCard(match, x, y, w, h, cfg, mirrorRight) {
        const parts = [];
        const ink = escapeXml(cfg.lineColor);
        const accent = escapeXml(cfg.accentColor);
        const fillBg = cfg.paperFill === 'transparent' ? 'none' : '#ffffff';
        const style = cfg.visualStyle;
        const slotH = h * 0.5;
        const fontSize = Math.max(7.4, Math.min(12.2, slotH * 0.54));
        const seedW = cfg.showSeeds ? Math.max(15, Math.min(24, w * 0.17, slotH * 1.15)) : 0;
        const scoreW = cfg.showScoreBoxes ? Math.max(15, Math.min(24, w * 0.17, slotH * 1.15)) : 0;
        const textPad = 5;

        const renderSlotContent = (slot, sy) => {
            const cy = sy + slotH * 0.52;
            const leftEdge = mirrorRight ? (x + scoreW) : (x + seedW);
            const rightEdge = mirrorRight ? (x + w - seedW) : (x + w - scoreW);
            const availTextW = Math.max(18, rightEdge - leftEdge - textPad * 2);
            const maxChars = Math.max(4, Math.floor(availTextW / (fontSize * 0.56)));

            // Seed number badge
            if (cfg.showSeeds && slot.seed != null) {
                const sx = mirrorRight ? (x + w - seedW) : x;
                const sFont = Math.max(6.8, fontSize * 0.80);
                if (style === 'broadcast') {
                    parts.push(`<rect x="${fmt(sx + 1)}" y="${fmt(sy + 1)}" width="${fmt(seedW - 2)}" height="${fmt(slotH - 2)}" rx="2" fill="${accent}" fill-opacity="0.14"/>`);
                } else if (style !== 'ink-saver') {
                    const divX = mirrorRight ? sx : (sx + seedW);
                    parts.push(`<line x1="${fmt(divX)}" y1="${fmt(sy)}" x2="${fmt(divX)}" y2="${fmt(sy + slotH)}" stroke="${ink}" stroke-width="0.8" stroke-opacity="0.3"/>`);
                }
                parts.push(`<text x="${fmt(sx + seedW * 0.5)}" y="${fmt(cy)}" text-anchor="middle" dominant-baseline="central" font-family="'Segoe UI', Arial, sans-serif" font-size="${fmt(sFont)}" font-weight="700" fill="${style === 'broadcast' ? accent : ink}" fill-opacity="${style === 'broadcast' ? '1' : '0.68'}">${slot.seed}</text>`);
            }

            // Score box column
            if (cfg.showScoreBoxes && style !== 'ink-saver') {
                const qx = mirrorRight ? x : (x + w - scoreW);
                if (style === 'rounded' || style === 'broadcast') {
                    parts.push(`<rect x="${fmt(qx)}" y="${fmt(sy)}" width="${fmt(scoreW)}" height="${fmt(slotH)}" fill="${accent}" fill-opacity="0.07"/>`);
                }
                const divX = mirrorRight ? (qx + scoreW) : qx;
                parts.push(`<line x1="${fmt(divX)}" y1="${fmt(sy)}" x2="${fmt(divX)}" y2="${fmt(sy + slotH)}" stroke="${ink}" stroke-width="0.85" stroke-opacity="0.35"/>`);
            } else if (cfg.showScoreBoxes && style === 'ink-saver') {
                const qx = mirrorRight ? (x + 2) : (x + w - scoreW + 2);
                const boxH = Math.max(9, slotH - 5);
                parts.push(`<rect x="${fmt(qx)}" y="${fmt(sy + slotH - boxH - 2)}" width="${fmt(scoreW - 4)}" height="${fmt(boxH)}" rx="2" fill="none" stroke="${ink}" stroke-width="0.85" stroke-opacity="0.5"/>`);
            }

            // Participant / BYE label
            if (slot.name) {
                const txt = truncateLabel(slot.name, maxChars);
                const tx = mirrorRight ? (rightEdge - textPad) : (leftEdge + textPad);
                const anchor = mirrorRight ? 'end' : 'start';
                const italic = slot.isBye ? ' font-style="italic"' : '';
                const opacity = slot.isBye ? ' fill-opacity="0.56"' : '';
                const weight = slot.isBye ? '600' : '600';
                parts.push(`<text x="${fmt(tx)}" y="${fmt(cy)}" text-anchor="${anchor}" dominant-baseline="central" font-family="'Segoe UI', Arial, sans-serif" font-size="${fmt(fontSize)}" font-weight="${weight}"${italic} fill="${ink}"${opacity}>${escapeXml(txt)}</text>`);
            }
        };

        if (style === 'ink-saver') {
            // Ultra-clean horizontal write-in lines only
            const yTopLine = y + slotH - 1;
            const yBotLine = y + h - 1;
            parts.push(`<line x1="${fmt(x)}" y1="${fmt(yTopLine)}" x2="${fmt(x + w)}" y2="${fmt(yTopLine)}" stroke="${ink}" stroke-width="1.25"/>`);
            parts.push(`<line x1="${fmt(x)}" y1="${fmt(yBotLine)}" x2="${fmt(x + w)}" y2="${fmt(yBotLine)}" stroke="${ink}" stroke-width="1.25"/>`);
            // Vertical bracket close cap on the output side
            const capX = mirrorRight ? x : (x + w);
            parts.push(`<line x1="${fmt(capX)}" y1="${fmt(yTopLine)}" x2="${fmt(capX)}" y2="${fmt(yBotLine)}" stroke="${ink}" stroke-width="1.25"/>`);
            renderSlotContent(match.top, y);
            renderSlotContent(match.bottom, y + slotH);
        } else {
            const rx = style === 'rounded' ? Math.min(8, slotH * 0.36) : (style === 'broadcast' ? 5 : 2.5);
            const borderCol = style === 'broadcast' ? accent : ink;
            const borderW = style === 'broadcast' ? 1.45 : 1.2;

            parts.push(`<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}" rx="${fmt(rx)}" fill="${fillBg}" stroke="${borderCol}" stroke-width="${fmt(borderW)}"/>`);
            parts.push(`<line x1="${fmt(x)}" y1="${fmt(y + slotH)}" x2="${fmt(x + w)}" y2="${fmt(y + slotH)}" stroke="${ink}" stroke-width="0.95" stroke-opacity="0.45"/>`);
            renderSlotContent(match.top, y);
            renderSlotContent(match.bottom, y + slotH);
        }

        // Optional subtle Match Number tag (e.g. M1)
        if (cfg.showMatchNumbers && match.matchNum != null) {
            const tagFont = Math.max(6.8, Math.min(9, slotH * 0.42));
            const tagX = mirrorRight ? (x + w - 2) : (x + 2);
            const tagAnchor = mirrorRight ? 'end' : 'start';
            parts.push(`<text x="${fmt(tagX)}" y="${fmt(y - 2.5)}" text-anchor="${tagAnchor}" dominant-baseline="auto" font-family="'Segoe UI', Arial, sans-serif" font-size="${fmt(tagFont)}" font-weight="700" fill="${accent}" fill-opacity="0.82">M${match.matchNum}</text>`);
        }

        return parts.join('');
    }

    function renderChampionBox(x, y, w, h, label, cfg, showTrophy) {
        const parts = [];
        const accent = escapeXml(cfg.accentColor);
        const ink = escapeXml(cfg.lineColor);
        const fillBg = cfg.paperFill === 'transparent' ? 'none' : '#ffffff';
        const style = cfg.visualStyle;
        const cx = x + w * 0.5;

        if (showTrophy) {
            const tSize = Math.max(20, Math.min(34, h * 0.72));
            parts.push(renderTrophyIcon(cx, y - tSize * 0.62, tSize, accent));
        }

        const labelFs = Math.max(8, Math.min(11, h * 0.28));
        if (style === 'ink-saver') {
            parts.push(`<text x="${fmt(cx)}" y="${fmt(y + h * 0.28)}" text-anchor="middle" dominant-baseline="central" font-family="'Segoe UI', Arial, sans-serif" font-size="${fmt(labelFs)}" font-weight="700" fill="${accent}">${escapeXml(label)}</text>`);
            parts.push(`<line x1="${fmt(x)}" y1="${fmt(y + h - 2)}" x2="${fmt(x + w)}" y2="${fmt(y + h - 2)}" stroke="${accent}" stroke-width="2"/>`);
        } else {
            const rx = style === 'rounded' ? 8 : (style === 'broadcast' ? 6 : 3);
            const topBarH = Math.max(14, h * 0.36);
            parts.push(`<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}" rx="${fmt(rx)}" fill="${fillBg}" stroke="${accent}" stroke-width="2"/>`);
            parts.push(`<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(topBarH)}" rx="${fmt(rx)}" fill="${accent}" fill-opacity="${style === 'broadcast' ? '1' : '0.16'}"/>`);
            parts.push(`<text x="${fmt(cx)}" y="${fmt(y + topBarH * 0.52)}" text-anchor="middle" dominant-baseline="central" font-family="'Segoe UI', Arial, sans-serif" font-size="${fmt(labelFs)}" font-weight="700" fill="${style === 'broadcast' ? '#ffffff' : accent}">${escapeXml(label)}</text>`);
        }

        return parts.join('');
    }

    function renderBracketSvg(model, rawCfg) {
        const cfg = normalizeConfig(rawCfg || (model && model.cfg));
        const mdl = model || buildBracketModel(cfg);
        const { W, H } = getCanvasSize(cfg);
        const ink = escapeXml(cfg.lineColor);
        const accent = escapeXml(cfg.accentColor);
        const fillBg = cfg.paperFill === 'transparent' ? 'none' : '#ffffff';

        const parts = [];
        parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`);
        if (fillBg !== 'none') {
            parts.push(`<rect width="${W}" height="${H}" fill="${fillBg}"/>`);
        }

        const padX = 24;
        const padY = 20;
        let topCursor = padY;

        // Optional Championship Trophy & Title Banner
        if (cfg.showBanner) {
            const titleStr = (cfg.titleText || '').trim() || tr('Annual Championship Bracket');
            const subStr = (cfg.subtitleText || '').trim();
            const hasSub = subStr.length > 0;
            const bannerH = hasSub ? 64 : 46;
            const titleFs = cfg.orientation === 'portrait' ? 21 : 24;

            if (cfg.visualStyle === 'broadcast') {
                parts.push(`<rect x="${padX}" y="${topCursor}" width="${W - padX * 2}" height="${bannerH}" rx="8" fill="${accent}" fill-opacity="0.09" stroke="${accent}" stroke-width="1.2" stroke-opacity="0.35"/>`);
            }
            const titleY = topCursor + (hasSub ? 23 : bannerH * 0.5);
            const approxTitleW = Math.min(W - padX * 2 - 90, titleStr.length * titleFs * 0.54);
            parts.push(renderTrophyIcon(W * 0.5 - approxTitleW * 0.5 - 22, titleY, 24, accent));
            parts.push(renderTrophyIcon(W * 0.5 + approxTitleW * 0.5 + 22, titleY, 24, accent));
            parts.push(`<text x="${fmt(W * 0.5)}" y="${fmt(titleY)}" text-anchor="middle" dominant-baseline="central" font-family="'Segoe UI', Georgia, serif" font-size="${titleFs}" font-weight="700" fill="${ink}">${escapeXml(truncateLabel(titleStr, 54))}</text>`);
            if (hasSub) {
                parts.push(`<text x="${fmt(W * 0.5)}" y="${fmt(topCursor + 47)}" text-anchor="middle" dominant-baseline="central" font-family="'Segoe UI', Arial, sans-serif" font-size="12" font-weight="600" fill="${ink}" fill-opacity="0.68">${escapeXml(truncateLabel(subStr, 78))}</text>`);
            }
            if (cfg.visualStyle !== 'broadcast') {
                parts.push(`<line x1="${padX}" y1="${fmt(topCursor + bannerH + 4)}" x2="${W - padX}" y2="${fmt(topCursor + bannerH + 4)}" stroke="${accent}" stroke-width="1.6" stroke-opacity="0.45"/>`);
            }
            topCursor += bannerH + 14;
        }

        const bx = padX;
        const bw = W - padX * 2;
        const by = topCursor;
        const bh = Math.max(220, H - topCursor - padY);
        const connW = 1.45;

        // ---------------------------------------------------------------------
        // FORMAT A & C: SINGLE ELIMINATION & SINGLE + 3RD PLACE
        // ---------------------------------------------------------------------
        if (mdl.format === 'single' || mdl.format === 'consolation') {
            const rounds = mdl.rounds;
            const numRounds = rounds.length;
            const headerH = cfg.showRoundHeaders ? 24 : 0;
            const headerGap = cfg.showRoundHeaders ? 12 : 0;
            const gridTop = by + headerH + headerGap;
            const gridH = Math.max(180, bh - headerH - headerGap);

            const totalCols = numRounds + 0.92;
            const gapX = Math.max(16, Math.min(34, bw * 0.028));
            const boxW = (bw - gapX * numRounds) / totalCols;
            const champW = boxW * 0.92;

            const r1Count = rounds[0].matches.length;
            const r1Pitch = gridH / r1Count;
            const matchTagPad = cfg.showMatchNumbers ? 9 : 4;
            const matchH = Math.max(22, Math.min(54, r1Pitch - Math.max(matchTagPad, r1Pitch * 0.14)));

            const colX = (rIdx) => bx + rIdx * (boxW + gapX);
            const centers = [];

            for (let r = 0; r < numRounds; r++) {
                const x = colX(r);
                if (cfg.showRoundHeaders) {
                    parts.push(renderRoundHeaderPill(x + boxW * 0.5, by, boxW, headerH, rounds[r].label, cfg));
                }
                const rCenters = [];
                for (let m = 0; m < rounds[r].matches.length; m++) {
                    const cy = r === 0
                        ? (gridTop + (m + 0.5) * r1Pitch)
                        : ((centers[r - 1][m * 2] + centers[r - 1][m * 2 + 1]) * 0.5);
                    rCenters.push(cy);

                    const match = rounds[r].matches[m];
                    parts.push(renderMatchCard(match, x, cy - matchH * 0.5, boxW, matchH, cfg, false));

                    // Connectors from previous round feeders
                    if (r > 0) {
                        const prevXRight = colX(r - 1) + boxW;
                        const yTopFeed = centers[r - 1][m * 2];
                        const yBotFeed = centers[r - 1][m * 2 + 1];
                        parts.push(renderConnectorPath(prevXRight, yTopFeed, x, cy - matchH * 0.25, cfg.connectorStyle, cfg.lineColor, connW));
                        parts.push(renderConnectorPath(prevXRight, yBotFeed, x, cy + matchH * 0.25, cfg.connectorStyle, cfg.lineColor, connW));
                    }
                }
                centers.push(rCenters);
            }

            // Champion Column
            const champX = colX(numRounds);
            const finalCy = centers[numRounds - 1][0];
            const champH = Math.max(38, Math.min(54, matchH * 1.15));
            if (cfg.showRoundHeaders) {
                parts.push(renderRoundHeaderPill(champX + champW * 0.5, by, champW, headerH, tr('Champion'), cfg));
            }
            parts.push(renderConnectorPath(colX(numRounds - 1) + boxW, finalCy, champX, finalCy, cfg.connectorStyle, cfg.accentColor, connW * 1.25));
            parts.push(renderChampionBox(champX, finalCy - champH * 0.5, champW, champH, tr('Champion'), cfg, true));

            // Dedicated 3rd Place Consolation Match neatly below the Final
            if (mdl.thirdPlaceMatch) {
                const finalX = colX(numRounds - 1);
                const thirdH = Math.max(26, Math.min(48, matchH));
                const idealTop = Math.max(finalCy + matchH * 0.5 + 46, gridTop + gridH - thirdH - 26);
                const maxTop = gridTop + gridH - thirdH - 4;
                const thirdTop = Math.min(maxTop, idealTop);
                const thirdCy = thirdTop + thirdH * 0.5;
                const thirdLblH = 18;

                parts.push(renderRoundHeaderPill(finalX + boxW * 0.5, thirdTop - thirdLblH - 8, boxW, thirdLblH, tr('3rd Place Match'), cfg));
                parts.push(renderMatchCard(mdl.thirdPlaceMatch, finalX, thirdTop, boxW, thirdH, cfg, false));

                const thirdChampH = Math.max(32, Math.min(44, thirdH * 1.05));
                parts.push(renderConnectorPath(finalX + boxW, thirdCy, champX, thirdCy, cfg.connectorStyle, cfg.lineColor, connW));
                parts.push(renderChampionBox(champX, thirdCy - thirdChampH * 0.5, champW, thirdChampH, tr('3rd Place'), cfg, false));
            }
        }

        // ---------------------------------------------------------------------
        // FORMAT B: SPLIT CHAMPIONSHIP (LEFT + RIGHT WINGS -> CENTER FINALS)
        // ---------------------------------------------------------------------
        if (mdl.format === 'split') {
            const leftRounds = mdl.leftRounds;
            const rightRounds = mdl.rightRounds;
            const wingCols = leftRounds.length;
            const headerH = cfg.showRoundHeaders ? 24 : 0;
            const headerGap = cfg.showRoundHeaders ? 12 : 0;
            const gridTop = by + headerH + headerGap;
            const gridH = Math.max(180, bh - headerH - headerGap);

            const totalCols = wingCols * 2 + 1.15;
            const totalGaps = wingCols * 2;
            const gapX = Math.max(12, Math.min(26, bw * 0.022));
            const boxW = (bw - gapX * totalGaps) / totalCols;
            const centerW = boxW * 1.15;

            const r1Count = leftRounds[0].matches.length;
            const r1Pitch = gridH / r1Count;
            const matchTagPad = cfg.showMatchNumbers ? 9 : 4;
            const matchH = Math.max(24, Math.min(54, r1Pitch - Math.max(matchTagPad, r1Pitch * 0.14)));

            const leftColX = (r) => bx + r * (boxW + gapX);
            const centerX = bx + wingCols * (boxW + gapX);
            const rightColX = (r) => centerX + centerW + gapX + (wingCols - 1 - r) * (boxW + gapX);

            const leftCenters = [];
            for (let r = 0; r < wingCols; r++) {
                const x = leftColX(r);
                if (cfg.showRoundHeaders) {
                    parts.push(renderRoundHeaderPill(x + boxW * 0.5, by, boxW, headerH, leftRounds[r].label, cfg));
                }
                const rc = [];
                for (let m = 0; m < leftRounds[r].matches.length; m++) {
                    const cy = r === 0
                        ? (gridTop + (m + 0.5) * r1Pitch)
                        : ((leftCenters[r - 1][m * 2] + leftCenters[r - 1][m * 2 + 1]) * 0.5);
                    rc.push(cy);
                    parts.push(renderMatchCard(leftRounds[r].matches[m], x, cy - matchH * 0.5, boxW, matchH, cfg, false));
                    if (r > 0) {
                        const prevXRight = leftColX(r - 1) + boxW;
                        parts.push(renderConnectorPath(prevXRight, leftCenters[r - 1][m * 2], x, cy - matchH * 0.25, cfg.connectorStyle, cfg.lineColor, connW));
                        parts.push(renderConnectorPath(prevXRight, leftCenters[r - 1][m * 2 + 1], x, cy + matchH * 0.25, cfg.connectorStyle, cfg.lineColor, connW));
                    }
                }
                leftCenters.push(rc);
            }

            const rightCenters = [];
            for (let r = 0; r < wingCols; r++) {
                const x = rightColX(r);
                if (cfg.showRoundHeaders) {
                    parts.push(renderRoundHeaderPill(x + boxW * 0.5, by, boxW, headerH, rightRounds[r].label, cfg));
                }
                const rc = [];
                for (let m = 0; m < rightRounds[r].matches.length; m++) {
                    const cy = r === 0
                        ? (gridTop + (m + 0.5) * r1Pitch)
                        : ((rightCenters[r - 1][m * 2] + rightCenters[r - 1][m * 2 + 1]) * 0.5);
                    rc.push(cy);
                    parts.push(renderMatchCard(rightRounds[r].matches[m], x, cy - matchH * 0.5, boxW, matchH, cfg, true));
                    if (r > 0) {
                        const prevXLeft = rightColX(r - 1);
                        parts.push(renderConnectorPath(prevXLeft, rightCenters[r - 1][m * 2], x + boxW, cy - matchH * 0.25, cfg.connectorStyle, cfg.lineColor, connW));
                        parts.push(renderConnectorPath(prevXLeft, rightCenters[r - 1][m * 2 + 1], x + boxW, cy + matchH * 0.25, cfg.connectorStyle, cfg.lineColor, connW));
                    }
                }
                rightCenters.push(rc);
            }

            // Grand Center Finals + Champion Trophy above
            const finalCy = gridTop + gridH * 0.58;
            const finalH = Math.max(36, Math.min(54, matchH * 1.1));
            const champH = Math.max(40, Math.min(52, finalH));
            const champTop = Math.max(gridTop + 34, finalCy - finalH * 0.5 - champH - 26);

            if (cfg.showRoundHeaders) {
                parts.push(renderRoundHeaderPill(centerX + centerW * 0.5, by, centerW, headerH, tr('Final'), cfg));
            }

            const leftSfCy = leftCenters[wingCols - 1][0];
            const rightSfCy = rightCenters[wingCols - 1][0];
            parts.push(renderConnectorPath(leftColX(wingCols - 1) + boxW, leftSfCy, centerX, finalCy - finalH * 0.25, cfg.connectorStyle, cfg.lineColor, connW));
            parts.push(renderConnectorPath(rightColX(wingCols - 1), rightSfCy, centerX + centerW, finalCy + finalH * 0.25, cfg.connectorStyle, cfg.lineColor, connW));
            parts.push(renderMatchCard(mdl.finalMatch, centerX, finalCy - finalH * 0.5, centerW, finalH, cfg, false));

            // Vertical line from Final up to Champion Banner
            parts.push(`<line x1="${fmt(centerX + centerW * 0.5)}" y1="${fmt(finalCy - finalH * 0.5)}" x2="${fmt(centerX + centerW * 0.5)}" y2="${fmt(champTop + champH)}" stroke="${accent}" stroke-width="${fmt(connW * 1.25)}"/>`);
            parts.push(renderChampionBox(centerX, champTop, centerW, champH, tr('Champion'), cfg, true));
        }

        // ---------------------------------------------------------------------
        // FORMAT D: DOUBLE ELIMINATION (WINNERS TOP + LOSERS BOTTOM -> GRAND FINAL)
        // ---------------------------------------------------------------------
        if (mdl.format === 'double') {
            const wRounds = mdl.winnersRounds;
            const lRounds = mdl.losersRounds;
            const maxMainCols = Math.max(wRounds.length, lRounds.length);
            const totalCols = maxMainCols + 1.9; // main rounds + Grand Final + Champion
            const gapX = Math.max(12, Math.min(24, bw * 0.02));
            const boxW = (bw - gapX * (maxMainCols + 1)) / totalCols;
            const champW = boxW * 0.90;

            const bandGap = 20;
            const winnersBandH = (bh - bandGap) * 0.56;
            const losersBandTop = by + winnersBandH + bandGap;
            const losersBandH = (bh - bandGap) * 0.44;

            const secHeaderH = cfg.showRoundHeaders ? 20 : 14;
            const secGap = 8;

            // Subtle dashed separator between Winners and Losers brackets
            const divY = by + winnersBandH + bandGap * 0.5;
            parts.push(`<line x1="${fmt(bx)}" y1="${fmt(divY)}" x2="${fmt(bx + maxMainCols * (boxW + gapX) - gapX)}" y2="${fmt(divY)}" stroke="${ink}" stroke-width="1" stroke-opacity="0.24" stroke-dasharray="5 5"/>`);

            // Compute shared compact match height so both brackets stay balanced and never overlap
            const wGridTop = by + secHeaderH + secGap;
            const wGridH = Math.max(90, winnersBandH - secHeaderH - secGap);
            const wR1Pitch = wGridH / wRounds[0].matches.length;

            const lGridTop = losersBandTop + secHeaderH + secGap;
            const lGridH = Math.max(80, losersBandH - secHeaderH - secGap);
            const lR1Pitch = lGridH / lRounds[0].matches.length;

            const tagPad = cfg.showMatchNumbers ? 9 : 4;
            const wMatchH = Math.max(22, Math.min(46, wR1Pitch - Math.max(tagPad, wR1Pitch * 0.14)));
            const lMatchH = Math.max(22, Math.min(44, lR1Pitch - Math.max(tagPad, lR1Pitch * 0.14)));

            // Winners Bracket columns stretched neatly across maxMainCols width
            const mainSpanW = maxMainCols * boxW + (maxMainCols - 1) * gapX;
            const wStepX = wRounds.length > 1 ? (mainSpanW - boxW) / (wRounds.length - 1) : 0;
            const wColX = (r) => bx + r * wStepX;
            const wCenters = [];

            for (let r = 0; r < wRounds.length; r++) {
                const x = wColX(r);
                if (cfg.showRoundHeaders) {
                    parts.push(renderRoundHeaderPill(x + boxW * 0.5, by, boxW, secHeaderH, wRounds[r].label, cfg));
                }
                const rc = [];
                for (let m = 0; m < wRounds[r].matches.length; m++) {
                    const cy = r === 0
                        ? (wGridTop + (m + 0.5) * wR1Pitch)
                        : ((wCenters[r - 1][m * 2] + wCenters[r - 1][m * 2 + 1]) * 0.5);
                    rc.push(cy);
                    parts.push(renderMatchCard(wRounds[r].matches[m], x, cy - wMatchH * 0.5, boxW, wMatchH, cfg, false));
                    if (r > 0) {
                        const prevXRight = wColX(r - 1) + boxW;
                        parts.push(renderConnectorPath(prevXRight, wCenters[r - 1][m * 2], x, cy - wMatchH * 0.25, cfg.connectorStyle, cfg.lineColor, connW));
                        parts.push(renderConnectorPath(prevXRight, wCenters[r - 1][m * 2 + 1], x, cy + wMatchH * 0.25, cfg.connectorStyle, cfg.lineColor, connW));
                    }
                }
                wCenters.push(rc);
            }

            // Losers Bracket columns
            const lStepX = lRounds.length > 1 ? (mainSpanW - boxW) / (lRounds.length - 1) : 0;
            const lColX = (lr) => bx + lr * lStepX;
            const lCenters = [];

            for (let lr = 0; lr < lRounds.length; lr++) {
                const x = lColX(lr);
                if (cfg.showRoundHeaders) {
                    parts.push(renderRoundHeaderPill(x + boxW * 0.5, losersBandTop, boxW, secHeaderH, lRounds[lr].label, cfg));
                }
                const rc = [];
                const count = lRounds[lr].matches.length;
                for (let m = 0; m < count; m++) {
                    let cy;
                    if (lr === 0) {
                        cy = lGridTop + (m + 0.5) * lR1Pitch;
                    } else if (count === lRounds[lr - 1].matches.length) {
                        // 1-to-1 drop-down round
                        cy = lCenters[lr - 1][m];
                    } else {
                        // 2-to-1 converging round
                        cy = (lCenters[lr - 1][m * 2] + lCenters[lr - 1][m * 2 + 1]) * 0.5;
                    }
                    rc.push(cy);
                    parts.push(renderMatchCard(lRounds[lr].matches[m], x, cy - lMatchH * 0.5, boxW, lMatchH, cfg, false));
                    if (lr > 0) {
                        const prevXRight = lColX(lr - 1) + boxW;
                        if (count === lRounds[lr - 1].matches.length) {
                            parts.push(renderConnectorPath(prevXRight, lCenters[lr - 1][m], x, cy + lMatchH * 0.25, cfg.connectorStyle, cfg.lineColor, connW));
                        } else {
                            parts.push(renderConnectorPath(prevXRight, lCenters[lr - 1][m * 2], x, cy - lMatchH * 0.25, cfg.connectorStyle, cfg.lineColor, connW));
                            parts.push(renderConnectorPath(prevXRight, lCenters[lr - 1][m * 2 + 1], x, cy + lMatchH * 0.25, cfg.connectorStyle, cfg.lineColor, connW));
                        }
                    }
                }
                lCenters.push(rc);
            }

            // Grand Final + Champion on the right
            const gfX = bx + mainSpanW + gapX;
            const champX = gfX + boxW + gapX;
            const wFinalCy = wCenters[wRounds.length - 1][0];
            const lFinalCy = lCenters[lRounds.length - 1][0];
            const gfCy = (wFinalCy + lFinalCy) * 0.5;
            const gfH = Math.max(34, Math.min(50, Math.max(wMatchH, lMatchH) * 1.15));
            const champH = Math.max(38, Math.min(52, gfH * 1.1));

            if (cfg.showRoundHeaders) {
                parts.push(renderRoundHeaderPill(gfX + boxW * 0.5, by, boxW, secHeaderH, tr('Grand Final'), cfg));
                parts.push(renderRoundHeaderPill(champX + champW * 0.5, by, champW, secHeaderH, tr('Champion'), cfg));
            }

            const wFinalRight = wColX(wRounds.length - 1) + boxW;
            const lFinalRight = lColX(lRounds.length - 1) + boxW;
            parts.push(renderConnectorPath(wFinalRight, wFinalCy, gfX, gfCy - gfH * 0.25, cfg.connectorStyle, cfg.lineColor, connW));
            parts.push(renderConnectorPath(lFinalRight, lFinalCy, gfX, gfCy + gfH * 0.25, cfg.connectorStyle, cfg.lineColor, connW));
            parts.push(renderMatchCard(mdl.grandFinal, gfX, gfCy - gfH * 0.5, boxW, gfH, cfg, false));

            parts.push(renderConnectorPath(gfX + boxW, gfCy, champX, gfCy, cfg.connectorStyle, cfg.accentColor, connW * 1.25));
            parts.push(renderChampionBox(champX, gfCy - champH * 0.5, champW, champH, tr('Champion'), cfg, true));
        }

        parts.push(`</svg>`);
        return parts.join('');
    }

    // =========================================================================
    // 4. CANVAS INSERTION, PERSISTENCE & DOUBLE-CLICK RE-EDITING
    // =========================================================================
    function insertOrUpdateBracketInDocument(model, cfg, editEl) {
        const effectiveCfg = normalizeConfig(cfg);
        const svg = renderBracketSvg(model, effectiveCfg);
        const dataUri = encodeSvgDataUri(svg);
        const { W, H } = getCanvasSize(effectiveCfg);
        const aspect = W / H;
        const aspectStr = aspect.toFixed(6);

        const paper = document.getElementById('paper');
        const paperW = paper ? (parseFloat(paper.style.width) || paper.offsetWidth || 794) : 794;
        const paperH = paper ? (parseFloat(paper.style.height) || paper.offsetHeight || 1123) : 1123;
        const mLeft = (window.state && window.state.margins && Number.isFinite(window.state.margins.left)) ? window.state.margins.left : 48;
        const mTop = (window.state && window.state.margins && Number.isFinite(window.state.margins.top)) ? window.state.margins.top : 48;

        const maxW = Math.max(260, paperW - mLeft * 2);
        const maxH = Math.max(260, paperH - mTop * 2);
        const fitScale = Math.min(maxW / W, maxH / H);
        const elemW = Math.round(W * fitScale);
        const elemH = Math.round(H * fitScale);
        const serializedCfg = JSON.stringify(effectiveCfg);

        if (editEl && editEl.parentNode) {
            const img = editEl.querySelector('img');
            if (img) {
                img.src = dataUri;
                img.style.objectFit = 'contain';
            }
            const prevAspect = parseFloat(editEl.getAttribute('data-aspect-ratio')) || 1;
            if (Math.abs(prevAspect - aspect) > 0.02) {
                const curW = parseFloat(editEl.style.width) || elemW;
                editEl.style.height = `${Math.round(curW / aspect)}px`;
            }
            editEl.setAttribute('data-tournament-bracket', 'true');
            editEl.setAttribute('data-bracket-config', serializedCfg);
            editEl.setAttribute('data-aspect-ratio', aspectStr);

            if (typeof window.selectElement === 'function') window.selectElement(editEl);
            if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
            if (typeof window.updateSidebar === 'function') window.updateSidebar();
            if (typeof window.pushHistory === 'function') window.pushHistory();
            const st = document.getElementById('status-msg');
            if (st) st.innerText = tr('Updated bracket');
            if (typeof window.showToast === 'function') window.showToast(tr('Updated bracket'));
            return editEl;
        }

        if (typeof window.createWrapper !== 'function') return null;
        const imgHtml = `<img src="${dataUri}" alt="${escapeXml(tr('Tournament Bracket'))}" style="width:100%; height:100%; top:0px; left:0px; position:absolute; object-fit:contain; max-width:none; max-height:none; pointer-events:none;">`;
        const wrapper = window.createWrapper(imgHtml, 'image');
        wrapper.setAttribute('data-type', 'image');
        wrapper.setAttribute('data-tournament-bracket', 'true');
        wrapper.setAttribute('data-bracket-config', serializedCfg);
        wrapper.setAttribute('data-aspect-ratio', aspectStr);
        wrapper.style.width = `${elemW}px`;
        wrapper.style.height = `${elemH}px`;
        wrapper.style.left = `${Math.max(16, Math.round((paperW - elemW) / 2))}px`;
        wrapper.style.top = `${Math.max(16, Math.round((paperH - elemH) / 2))}px`;

        if (typeof window.selectElement === 'function') {
            try { window.selectElement(wrapper); } catch (_) {}
        }
        if (typeof window.updateThumbnails === 'function') window.updateThumbnails();
        if (typeof window.updateSidebar === 'function') window.updateSidebar();
        if (window.state && Array.isArray(window.state.history) && window.state.history.length > 0) {
            window.state.history.pop();
            window.state.historyIndex--;
        }
        if (typeof window.pushHistory === 'function') window.pushHistory();
        const st = document.getElementById('status-msg');
        if (st) st.innerText = tr('Inserted bracket');
        if (typeof window.showToast === 'function') window.showToast(tr('Inserted bracket'));
        return wrapper;
    }

    function installCanvasHandlers() {
        if (window._tournamentBracketCanvasHandlersInstalled) return;
        window._tournamentBracketCanvasHandlersInstalled = true;

        document.addEventListener('dblclick', function (e) {
            const el = e.target && e.target.closest ? e.target.closest('#paper .pub-element[data-tournament-bracket="true"]') : null;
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
        const selects = rootEl.querySelectorAll('select.tb-select');
        const controllers = [];

        const closeAll = (exceptMenu) => {
            document.querySelectorAll('.tb-select-menu.open').forEach(menu => {
                if (menu !== exceptMenu) menu.classList.remove('open');
            });
            rootEl.querySelectorAll('.tb-modern-select.open').forEach(btn => {
                if (!exceptMenu || btn._tbMenu !== exceptMenu) btn.classList.remove('open');
            });
        };

        selects.forEach(sel => {
            sel.style.display = 'none';
            const wrapper = document.createElement('div');
            wrapper.className = 'tb-select-wrap';
            sel.parentNode.insertBefore(wrapper, sel);
            wrapper.appendChild(sel);

            const trigger = document.createElement('div');
            trigger.className = 'modern-select tb-modern-select';
            trigger.setAttribute('tabindex', '0');
            trigger.setAttribute('role', 'combobox');
            trigger.setAttribute('aria-expanded', 'false');

            const labelSpan = document.createElement('span');
            labelSpan.className = 'tb-select-label';
            const arrowBox = document.createElement('div');
            arrowBox.className = 'arrow-box';
            arrowBox.innerHTML = '<i class="fas fa-chevron-down" style="font-size:10px;"></i>';
            trigger.appendChild(labelSpan);
            trigger.appendChild(arrowBox);
            wrapper.appendChild(trigger);

            const menu = document.createElement('div');
            menu.className = 'tb-select-menu';
            document.body.appendChild(menu);
            trigger._tbMenu = menu;

            const syncLabel = () => {
                const opt = sel.options[sel.selectedIndex] || sel.options[0];
                labelSpan.textContent = opt ? opt.textContent : '';
                trigger.classList.toggle('disabled', !!sel.disabled);
                menu.querySelectorAll('.tb-select-option').forEach(o => {
                    o.classList.toggle('active', o.dataset.value === sel.value);
                });
            };

            const rebuild = () => {
                menu.innerHTML = '';
                Array.from(sel.options).forEach(opt => {
                    const item = document.createElement('div');
                    item.className = 'tb-select-option';
                    item.dataset.value = opt.value;
                    item.textContent = opt.textContent;
                    item.addEventListener('mousedown', (e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (sel.disabled) return;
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
                if (sel.disabled) return;
                closeAll(menu);
                const rect = trigger.getBoundingClientRect();
                const vw = window.innerWidth || 1280;
                const menuW = Math.max(150, rect.width);
                menu.style.minWidth = menuW + 'px';
                menu.style.left = Math.max(8, Math.min(rect.left, vw - menuW - 8)) + 'px';
                const estH = Math.min(240, menu.children.length * 31 + 10);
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
                if (sel.disabled) return;
                if (menu.classList.contains('open')) closeAll(null);
                else openMenu();
            });
            trigger.addEventListener('keydown', (e) => {
                if (sel.disabled) return;
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); trigger.click(); }
                else if (e.key === 'Escape') closeAll(null);
            });

            sel.addEventListener('change', syncLabel);
            rebuild();
            controllers.push({ sel, menu, syncLabel, rebuild });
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

    function showModal(arg) {
        const editEl = (arg && arg.nodeType === 1) ? arg : (arg && arg.editEl ? arg.editEl : null);
        const existing = document.getElementById(OVERLAY_ID);
        if (existing) existing.remove();

        let saved = null;
        if (editEl && editEl.getAttribute('data-bracket-config')) {
            try { saved = JSON.parse(editEl.getAttribute('data-bracket-config')); } catch (_) {}
        }

        const cfg = normalizeConfig(saved || {});
        let activeTab = 'teams';
        let currentModel = null;

        const overlay = document.createElement('div');
        overlay.id = OVERLAY_ID;
        overlay.className = 'tb-modal-overlay';
        overlay.setAttribute('data-html2canvas-ignore', 'true');
        overlay.setAttribute('data-no-i18n', 'true');

        const formatTilesHtml = BRACKET_FORMATS.map(f => `
            <button type="button" class="tb-tile${cfg.format === f.id ? ' active' : ''}" data-format="${f.id}">
                <i class="fas ${f.icon}" aria-hidden="true"></i>
                <span>${escapeXml(f.getName())}</span>
            </button>
        `).join('');

        const sizeOptionsHtml = BRACKET_SIZES.map(n =>
            `<option value="${n}"${cfg.size === n ? ' selected' : ''}>${escapeXml(tr('{0} Teams', [n]))}</option>`
        ).join('');

        const rosterOptionsHtml = SAMPLE_ROSTERS.map(r =>
            `<option value="${r.id}"${cfg.rosterPreset === r.id ? ' selected' : ''}>${escapeXml(r.getName())}</option>`
        ).join('');

        const visualOptionsHtml = VISUAL_STYLES.map(v =>
            `<option value="${v.id}"${cfg.visualStyle === v.id ? ' selected' : ''}>${escapeXml(v.getName())}</option>`
        ).join('');

        const connOptionsHtml = CONNECTOR_STYLES.map(cs =>
            `<option value="${cs.id}"${cfg.connectorStyle === cs.id ? ' selected' : ''}>${escapeXml(cs.getName())}</option>`
        ).join('');

        const orientOptionsHtml = ORIENTATIONS.map(o =>
            `<option value="${o.id}"${cfg.orientation === o.id ? ' selected' : ''}>${escapeXml(o.getName())}</option>`
        ).join('');

        overlay.innerHTML = `
            <style>
                .tb-modal-overlay {
                    position: fixed; inset: 0; background: rgba(0, 0, 0, 0.14);
                    z-index: 1000010; display: flex; align-items: center; justify-content: center;
                    padding: 12px; box-sizing: border-box;
                    font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
                }
                .tb-modal-overlay * { box-sizing: border-box; }
                .tb-modal-box {
                    width: 940px; max-width: calc(100vw - 24px); max-height: 92vh;
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #1e293b);
                    border-radius: 10px; box-shadow: 0 20px 55px rgba(0, 0, 0, 0.34);
                    border: 1px solid var(--ui-border, #cbd5e1);
                    display: flex; flex-direction: column; overflow: hidden;
                }
                .tb-modal-header {
                    padding: 10px 14px 10px 20px;
                    background: linear-gradient(135deg, var(--ui-theme-color, #0f766e), var(--ui-theme-dark, #0b5a54));
                    color: #ffffff; display: flex; align-items: center; justify-content: space-between;
                    cursor: default; user-select: none; min-height: 48px;
                }
                .tb-header-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
                .tb-header-actions .custom-dialog-close {
                    width: 34px; height: 34px; font-size: 17px; border-radius: 8px; cursor: pointer;
                }
                .tb-help-btn:hover,
                body.dark-mode .tb-help-btn:hover { background: rgba(255, 255, 255, 0.25) !important; }

                .tb-modal-body {
                    display: grid; grid-template-columns: 356px 1fr; flex: 1; min-height: 0; overflow: hidden;
                }
                .tb-controls-pane {
                    padding: 11px 14px; border-inline-end: 1px solid var(--ui-border, #e2e8f0);
                    overflow-y: auto; display: flex; flex-direction: column; gap: 9px;
                    background: var(--ui-surface-bg, #f8fafc);
                }
                body.dark-mode .tb-controls-pane { background: #0f172a; border-color: #334155; }

                .tb-mode-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
                .tb-mode-btn {
                    padding: 6px 8px; border-radius: 7px; border: 1.5px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #334155);
                    font-family: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer;
                    display: flex; align-items: center; justify-content: center; gap: 6px;
                }
                body.dark-mode .tb-mode-btn { background: #1e293b; color: #cbd5e1; border-color: #475569; }
                .tb-mode-btn.active,
                body.dark-mode .tb-mode-btn.active {
                    background: var(--ui-theme-color, #007670); border-color: var(--ui-theme-color, #007670);
                    color: #ffffff; font-weight: 700;
                }

                .tb-subpane { display: none; flex-direction: column; gap: 9px; }
                .tb-subpane.active { display: flex; }

                .tb-field-label {
                    display: flex; align-items: center; justify-content: space-between;
                    font-size: 10.5px; font-weight: 700; text-transform: uppercase;
                    letter-spacing: 0.45px; color: var(--ui-theme-dark, #0f766e); margin-bottom: 3px;
                }
                body.dark-mode .tb-field-label { color: #5eead4; }

                .tb-format-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; }
                .tb-tile {
                    padding: 6px 5px; border-radius: 7px; border: 1.5px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #334155);
                    font-family: inherit; font-size: 10.5px; font-weight: 600; cursor: pointer;
                    display: flex; flex-direction: column; align-items: center; justify-content: center;
                    gap: 3px; text-align: center; line-height: 1.18;
                }
                body.dark-mode .tb-tile { background: #1e293b; color: #e2e8f0; border-color: #475569; }
                .tb-tile i { font-size: 13.5px; color: var(--ui-theme-color, #007670); }
                body.dark-mode .tb-tile i { color: #5eead4; }
                .tb-tile.active,
                body.dark-mode .tb-tile.active {
                    background: var(--ui-theme-color, #007670); border-color: var(--ui-theme-color, #007670);
                    color: #ffffff; font-weight: 700;
                }
                .tb-tile.active i,
                body.dark-mode .tb-tile.active i { color: #ffffff; }

                .tb-row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
                .tb-row-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; }

                .tb-select-wrap { position: relative; width: 100%; }
                .tb-modern-select {
                    width: 100%; min-width: 0; height: 29px; padding: 0 0 0 9px;
                    border-radius: 6px; font-size: 11.5px; justify-content: space-between;
                    border: 1px solid var(--ui-border, #cbd5e1); background: var(--ui-panel-bg, #ffffff);
                    color: var(--ui-text, #0f172a); cursor: pointer;
                }
                .tb-modern-select.disabled { opacity: 0.5; cursor: not-allowed; }
                body.dark-mode .tb-modern-select { background: #1e293b; color: #f1f5f9; border-color: #475569; }
                .tb-modern-select span { color: var(--ui-text, #0f172a) !important; padding-left: 0; }
                body.dark-mode .tb-modern-select span { color: #f1f5f9 !important; filter: none !important; }
                .tb-select-label { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: start; }
                .tb-modern-select .arrow-box {
                    height: 100%; width: 27px; display: flex; align-items: center; justify-content: center;
                    background: var(--ui-theme-color, #007670); color: #ffffff;
                    border-top-right-radius: 5px; border-bottom-right-radius: 5px; flex-shrink: 0;
                }
                html[dir="rtl"] .tb-modern-select { padding: 0 9px 0 0; }
                html[dir="rtl"] .tb-modern-select .arrow-box { border-radius: 5px 0 0 5px; }
                .tb-select-menu {
                    position: fixed; z-index: 1000060; display: none; flex-direction: column;
                    background: var(--ui-panel-bg, #ffffff); border: 1px solid var(--ui-border, #cbd5e1);
                    border-radius: 7px; box-shadow: 0 10px 26px rgba(0, 0, 0, 0.22);
                    padding: 4px; max-height: 240px; overflow-y: auto;
                }
                body.dark-mode .tb-select-menu { background: #1e293b; border-color: #475569; }
                .tb-select-menu.open { display: flex; }
                .tb-select-option {
                    padding: 6px 10px; font-size: 12px; border-radius: 5px; cursor: pointer;
                    color: var(--ui-text, #1e293b); white-space: nowrap;
                }
                body.dark-mode .tb-select-option { color: #f8fafc; }
                .tb-select-option:hover { background: rgba(0, 118, 112, 0.12); }
                .tb-select-option.active { background: var(--ui-theme-color, #007670); color: #ffffff; font-weight: 700; }

                .tb-textarea {
                    width: 100%; height: 128px; resize: none; border-radius: 6px;
                    border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #0f172a);
                    padding: 7px 9px; font-size: 11.5px; line-height: 1.4; font-family: inherit; outline: none;
                }
                body.dark-mode .tb-textarea { background: #1e293b; color: #f8fafc; border-color: #475569; }
                .tb-textarea:focus { border-color: var(--ui-theme-color, #007670); }
                .tb-textarea:disabled { opacity: 0.55; }

                .tb-input {
                    width: 100%; border-radius: 6px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #0f172a);
                    padding: 5px 8px; font-size: 11.5px; font-family: inherit; outline: none;
                }
                body.dark-mode .tb-input { background: #1e293b; color: #f8fafc; border-color: #475569; }
                .tb-input:focus { border-color: var(--ui-theme-color, #007670); }

                .tb-action-btn {
                    padding: 5px 9px; border-radius: 6px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #1e293b);
                    font-family: inherit; font-size: 11.5px; font-weight: 600; cursor: pointer;
                    display: inline-flex; align-items: center; justify-content: center; gap: 5px;
                }
                body.dark-mode .tb-action-btn { background: #1e293b; color: #f1f5f9; border-color: #475569; }
                .tb-action-btn:hover { border-color: var(--ui-theme-color, #007670); }

                .tb-color-chip {
                    display: flex; align-items: center; justify-content: space-between; gap: 5px;
                    height: 29px; padding: 0 8px; border-radius: 6px;
                    border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-panel-bg, #ffffff); color: var(--ui-text, #1e293b);
                    font-size: 11px; font-weight: 600; cursor: pointer; width: 100%;
                }
                body.dark-mode .tb-color-chip { background: #1e293b; color: #e2e8f0; border-color: #475569; }
                .tb-swatch-box { width: 15px; height: 15px; border-radius: 4px; border: 1px solid rgba(0,0,0,0.25); flex-shrink: 0; }

                .tb-check-label {
                    display: flex; align-items: center; gap: 7px; font-size: 11.5px; cursor: pointer;
                    color: var(--ui-text, #1e293b); user-select: none;
                }
                body.dark-mode .tb-check-label { color: #e2e8f0; }
                .tb-check-label input { accent-color: var(--ui-theme-color, #007670); cursor: pointer; margin: 0; }
                .tb-note {
                    font-size: 10.8px; color: #64748b; line-height: 1.35;
                }
                body.dark-mode .tb-note { color: #94a3b8; }

                /* Preview Pane */
                .tb-preview-pane {
                    display: flex; flex-direction: column; min-height: 0; padding: 11px 14px;
                    background: var(--ui-panel-bg, #ffffff);
                }
                body.dark-mode .tb-preview-pane { background: #111827; }
                .tb-preview-card {
                    flex: 1; min-height: 0; display: flex; flex-direction: column;
                    border-radius: 10px; border: 1px solid var(--ui-border, #e2e8f0);
                    background: #f8fafc; overflow: hidden;
                }
                body.dark-mode .tb-preview-card { background: #1e293b; border-color: #334155; }
                .tb-preview-toolbar {
                    display: flex; align-items: center; justify-content: space-between; gap: 8px;
                    padding: 8px 12px; border-bottom: 1px solid var(--ui-border, #e2e8f0);
                    background: var(--ui-panel-bg, #ffffff); flex-wrap: wrap;
                }
                body.dark-mode .tb-preview-toolbar { background: #0f172a; border-bottom-color: #334155; }
                .tb-tool-pill {
                    padding: 5px 11px; border-radius: 999px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: var(--ui-surface-bg, #f8fafc); color: var(--ui-text, #1e293b);
                    font-family: inherit; font-size: 11.5px; font-weight: 700; cursor: pointer;
                    display: inline-flex; align-items: center; gap: 6px;
                }
                body.dark-mode .tb-tool-pill { background: #1e293b; color: #f8fafc; border-color: #475569; }
                .tb-tool-pill.active,
                body.dark-mode .tb-tool-pill.active {
                    background: var(--ui-theme-color, #007670); border-color: var(--ui-theme-color, #007670); color: #ffffff;
                }
                .tb-badge {
                    display: inline-flex; align-items: center; gap: 5px;
                    padding: 3px 10px; border-radius: 999px; font-size: 11px; font-weight: 700;
                    background: rgba(0, 118, 112, 0.12); color: var(--ui-theme-dark, #0b5a54);
                }
                body.dark-mode .tb-badge { background: rgba(45, 212, 191, 0.16); color: #5eead4; }

                .tb-stage-host {
                    flex: 1; min-height: 360px; display: flex; align-items: center; justify-content: center;
                    padding: 12px; overflow: hidden;
                    background-image: linear-gradient(45deg, rgba(148,163,184,0.12) 25%, transparent 25%),
                        linear-gradient(-45deg, rgba(148,163,184,0.12) 25%, transparent 25%),
                        linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.12) 75%),
                        linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.12) 75%);
                    background-size: 16px 16px;
                    background-position: 0 0, 0 8px, 8px -8px, -8px 0;
                }
                .tb-stage-host svg {
                    max-width: 100%; max-height: 410px; width: auto; height: auto;
                    border-radius: 6px; box-shadow: 0 6px 20px rgba(15, 23, 42, 0.14);
                }
                .tb-status-bar {
                    padding: 7px 12px; border-top: 1px solid var(--ui-border, #e2e8f0);
                    background: var(--ui-panel-bg, #ffffff); font-size: 11.5px; color: #475569;
                    display: flex; align-items: center; justify-content: space-between;
                }
                body.dark-mode .tb-status-bar { background: #0f172a; border-top-color: #334155; color: #94a3b8; }

                .tb-modal-footer {
                    padding: 11px 20px; border-top: 1px solid var(--ui-border, #e2e8f0);
                    display: flex; align-items: center; justify-content: space-between; gap: 10px;
                    background: var(--ui-panel-bg, #ffffff); flex-wrap: wrap;
                }
                body.dark-mode .tb-modal-footer { background: #111827; border-top-color: #334155; }
                .tb-footer-right { display: flex; align-items: center; gap: 8px; }
                .tb-btn-secondary {
                    padding: 7px 16px; border-radius: 20px; border: 1px solid var(--ui-border, #cbd5e1);
                    background: transparent; color: var(--ui-text, #1e293b); font-family: inherit;
                    font-size: 12.5px; font-weight: 600; cursor: pointer;
                    display: inline-flex; align-items: center; gap: 6px;
                }
                body.dark-mode .tb-btn-secondary { color: #e2e8f0; border-color: #475569; }
                .tb-btn-secondary:hover { border-color: var(--ui-theme-color, #007670); }
                .tb-btn-primary {
                    padding: 7px 20px; border-radius: 20px; border: none;
                    background: var(--ui-theme-color, #007670); color: #ffffff; font-family: inherit;
                    font-size: 12.5px; font-weight: 700; cursor: pointer;
                    display: inline-flex; align-items: center; gap: 7px;
                }
                .tb-btn-primary:hover { background: var(--ui-theme-dark, #0b5a54); }

                body.bright-theme .tb-modal-header,
                body.bright-theme .tb-modal-header .custom-dialog-close,
                body.bright-theme .tb-mode-btn.active,
                body.bright-theme .tb-tile.active,
                body.bright-theme .tb-tile.active i,
                body.bright-theme .tb-tool-pill.active,
                body.bright-theme .tb-btn-primary,
                body.bright-theme .tb-modern-select .arrow-box,
                body.bright-theme .tb-select-option.active {
                    color: #111111 !important;
                }
                body.bright-theme .tb-help-btn:hover,
                body.bright-theme .tb-modal-header .custom-dialog-close:hover {
                    background: rgba(0, 0, 0, 0.14) !important;
                    color: #000000 !important;
                }

                @media (max-width: 820px) {
                    .tb-modal-body { grid-template-columns: 1fr; overflow-y: auto; }
                    .tb-controls-pane { border-inline-end: none; border-bottom: 1px solid var(--ui-border, #e2e8f0); }
                }
            </style>

            <div class="tb-modal-box" id="tb-modal-box" role="dialog" aria-modal="true" aria-labelledby="tb-modal-title">
                <div class="tb-modal-header" id="tb-modal-header" title="${escapeXml(tr('Drag to move'))}">
                    <div id="tb-modal-title" style="display:flex; align-items:center; gap:10px;">
                        <i class="fas fa-trophy" style="font-size:17px;" aria-hidden="true"></i>
                        <div>
                            <div style="font-size:15px; font-weight:700;">${escapeXml(tr('Tournament Bracket Builder'))}</div>
                            <div style="font-size:11px; opacity:0.88;">${escapeXml(tr('Create printable knockout, split championship & double elimination vector brackets'))}</div>
                        </div>
                    </div>
                    <div class="tb-header-actions">
                        <button type="button" class="custom-dialog-close tb-help-btn" id="tb-help-btn" data-help-topic="tournament-bracket" title="${escapeXml(tr('Tournament Bracket Builder Help'))}" aria-label="${escapeXml(tr('Tournament Bracket Builder Help'))}">
                            <i class="fas fa-question" aria-hidden="true"></i>
                        </button>
                        <button type="button" class="custom-dialog-close" id="tb-close-x" title="${escapeXml(tr('Close'))}" aria-label="${escapeXml(tr('Close'))}">
                            <i class="fas fa-times" aria-hidden="true"></i>
                        </button>
                    </div>
                </div>

                <div class="tb-modal-body">
                    <div class="tb-controls-pane">
                        <div class="tb-mode-tabs">
                            <button type="button" class="tb-mode-btn active" data-tab="teams">
                                <i class="fas fa-users" aria-hidden="true"></i>
                                <span>${escapeXml(tr('Structure & Teams'))}</span>
                            </button>
                            <button type="button" class="tb-mode-btn" data-tab="style">
                                <i class="fas fa-sliders-h" aria-hidden="true"></i>
                                <span>${escapeXml(tr('Style & Print Layout'))}</span>
                            </button>
                        </div>

                        <div class="tb-subpane active" id="tb-pane-teams">
                            <div>
                                <div class="tb-field-label"><span>${escapeXml(tr('Bracket Format'))}</span></div>
                                <div class="tb-format-grid" id="tb-format-grid">${formatTilesHtml}</div>
                            </div>

                            <div class="tb-row-2">
                                <div>
                                    <div class="tb-field-label"><span>${escapeXml(tr('Bracket Size'))}</span></div>
                                    <select id="tb-sel-size" class="tb-select">${sizeOptionsHtml}</select>
                                </div>
                                <div>
                                    <div class="tb-field-label"><span>${escapeXml(tr('Quick Sample Roster'))}</span></div>
                                    <select id="tb-sel-roster" class="tb-select">${rosterOptionsHtml}</select>
                                </div>
                            </div>

                            <div>
                                <div class="tb-field-label">
                                    <span>${escapeXml(tr('Participants (One per Line)'))}</span>
                                    <span id="tb-team-counter" style="font-weight:600; text-transform:none; letter-spacing:0;"></span>
                                </div>
                                <textarea class="tb-textarea" id="tb-teams-textarea" placeholder="${escapeXml(tr('Enter team or player names, one per line...'))}"${cfg.blankMode ? ' disabled' : ''}>${escapeXml(cfg.teamsText)}</textarea>
                            </div>

                            <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                                <label class="tb-check-label">
                                    <input type="checkbox" id="tb-chk-blank"${cfg.blankMode ? ' checked' : ''}>
                                    <span>${escapeXml(tr('Leave Slots Blank (Printable Fill-In)'))}</span>
                                </label>
                                <button type="button" class="tb-action-btn" id="tb-shuffle-btn">
                                    <i class="fas fa-random" aria-hidden="true"></i>
                                    <span>${escapeXml(tr('Shuffle Seeds'))}</span>
                                </button>
                            </div>

                            <div class="tb-note" id="tb-bye-note">${escapeXml(tr('Balanced tournament seeding (#1 vs #2 only meet in the Final). Missing entries automatically become BYE slots for top seeds.'))}</div>
                        </div>

                        <div class="tb-subpane" id="tb-pane-style">
                            <div class="tb-row-2">
                                <div>
                                    <div class="tb-field-label"><span>${escapeXml(tr('Visual Style'))}</span></div>
                                    <select id="tb-sel-visual" class="tb-select">${visualOptionsHtml}</select>
                                </div>
                                <div>
                                    <div class="tb-field-label"><span>${escapeXml(tr('Connector Style'))}</span></div>
                                    <select id="tb-sel-connector" class="tb-select">${connOptionsHtml}</select>
                                </div>
                            </div>

                            <div class="tb-row-2">
                                <div>
                                    <div class="tb-field-label"><span>${escapeXml(tr('Page Orientation'))}</span></div>
                                    <select id="tb-sel-orient" class="tb-select">${orientOptionsHtml}</select>
                                </div>
                                <div>
                                    <div class="tb-field-label"><span>${escapeXml(tr('Paper Fill'))}</span></div>
                                    <select id="tb-sel-paperfill" class="tb-select">
                                        <option value="white"${cfg.paperFill === 'white' ? ' selected' : ''}>${escapeXml(tr('White'))}</option>
                                        <option value="transparent"${cfg.paperFill === 'transparent' ? ' selected' : ''}>${escapeXml(tr('Transparent'))}</option>
                                    </select>
                                </div>
                            </div>

                            <div class="tb-row-2">
                                <div>
                                    <div class="tb-field-label"><span>${escapeXml(tr('Accent Color'))}</span></div>
                                    <button type="button" class="tb-color-chip" id="tb-accent-chip">
                                        <span>${escapeXml(tr('Accent'))}</span>
                                        <span class="tb-swatch-box" id="tb-swatch-accent" style="background:${escapeXml(cfg.accentColor)};"></span>
                                    </button>
                                </div>
                                <div>
                                    <div class="tb-field-label"><span>${escapeXml(tr('Line / Text Color'))}</span></div>
                                    <button type="button" class="tb-color-chip" id="tb-line-chip">
                                        <span>${escapeXml(tr('Lines'))}</span>
                                        <span class="tb-swatch-box" id="tb-swatch-line" style="background:${escapeXml(cfg.lineColor)};"></span>
                                    </button>
                                </div>
                            </div>

                            <div style="display:flex; flex-direction:column; gap:5px;">
                                <label class="tb-check-label">
                                    <input type="checkbox" id="tb-chk-headers"${cfg.showRoundHeaders ? ' checked' : ''}>
                                    <span>${escapeXml(tr('Show Round Headers'))}</span>
                                </label>
                                <label class="tb-check-label">
                                    <input type="checkbox" id="tb-chk-seeds"${cfg.showSeeds ? ' checked' : ''}>
                                    <span>${escapeXml(tr('Show Seed Numbers'))}</span>
                                </label>
                                <label class="tb-check-label">
                                    <input type="checkbox" id="tb-chk-scores"${cfg.showScoreBoxes ? ' checked' : ''}>
                                    <span>${escapeXml(tr('Show Score Boxes'))}</span>
                                </label>
                                <label class="tb-check-label">
                                    <input type="checkbox" id="tb-chk-matchnums"${cfg.showMatchNumbers ? ' checked' : ''}>
                                    <span>${escapeXml(tr('Show Match Numbers & Info Line'))}</span>
                                </label>
                                <label class="tb-check-label">
                                    <input type="checkbox" id="tb-chk-banner"${cfg.showBanner ? ' checked' : ''}>
                                    <span>${escapeXml(tr('Show Championship Trophy & Title Banner'))}</span>
                                </label>
                            </div>

                            <div id="tb-banner-inputs" style="${cfg.showBanner ? 'display:flex; flex-direction:column; gap:5px;' : 'display:none;'}">
                                <input type="text" class="tb-input" id="tb-title-input" value="${escapeXml(cfg.titleText)}" placeholder="${escapeXml(tr('Annual Championship Bracket'))}">
                                <input type="text" class="tb-input" id="tb-subtitle-input" value="${escapeXml(cfg.subtitleText)}" placeholder="${escapeXml(tr('Date / Venue'))}">
                            </div>
                        </div>
                    </div>

                    <div class="tb-preview-pane">
                        <div class="tb-preview-card">
                            <div class="tb-preview-toolbar">
                                <div style="display:flex; align-items:center; gap:6px;">
                                    <button type="button" class="tb-tool-pill${cfg.blankMode ? ' active' : ''}" id="tb-toggle-blank-btn">
                                        <i class="fas fa-pen" aria-hidden="true"></i>
                                        <span id="tb-toggle-blank-text">${escapeXml(cfg.blankMode ? tr('Fill Sample Names') : tr('Blank Fill-In'))}</span>
                                    </button>
                                    <button type="button" class="tb-tool-pill" id="tb-toolbar-shuffle-btn">
                                        <i class="fas fa-random" aria-hidden="true"></i>
                                        <span>${escapeXml(tr('Shuffle'))}</span>
                                    </button>
                                </div>
                                <span class="tb-badge" id="tb-output-badge"></span>
                            </div>

                            <div class="tb-stage-host" id="tb-stage-host"></div>

                            <div class="tb-status-bar">
                                <span id="tb-status-left"></span>
                                <span id="tb-status-right"></span>
                            </div>
                        </div>
                    </div>
                </div>

                <div class="tb-modal-footer">
                    <button type="button" class="tb-btn-secondary" id="tb-download-btn">
                        <i class="fas fa-download" aria-hidden="true"></i>
                        <span>${escapeXml(tr('Download SVG'))}</span>
                    </button>

                    <div class="tb-footer-right">
                        <button type="button" class="tb-btn-secondary" id="tb-cancel-btn">${escapeXml(tr('Cancel'))}</button>
                        <button type="button" class="tb-btn-primary" id="tb-insert-btn">
                            <i class="fas fa-check" aria-hidden="true"></i>
                            <span>${escapeXml(editEl ? tr('Update Bracket') : tr('Insert Bracket'))}</span>
                        </button>
                    </div>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        const modalBox = overlay.querySelector('#tb-modal-box');
        const headerEl = overlay.querySelector('#tb-modal-header');
        const teardownDrag = makeModalDraggable(modalBox, headerEl);
        const selectCtrl = enhanceSelectControls(overlay);

        const stageHost = overlay.querySelector('#tb-stage-host');
        const outputBadge = overlay.querySelector('#tb-output-badge');
        const statusLeft = overlay.querySelector('#tb-status-left');
        const statusRight = overlay.querySelector('#tb-status-right');
        const teamsTextarea = overlay.querySelector('#tb-teams-textarea');
        const teamCounter = overlay.querySelector('#tb-team-counter');
        const chkBlank = overlay.querySelector('#tb-chk-blank');
        const toggleBlankBtn = overlay.querySelector('#tb-toggle-blank-btn');
        const toggleBlankText = overlay.querySelector('#tb-toggle-blank-text');
        const sizeSel = overlay.querySelector('#tb-sel-size');
        const rosterSel = overlay.querySelector('#tb-sel-roster');
        const titleInp = overlay.querySelector('#tb-title-input');
        const subtitleInp = overlay.querySelector('#tb-subtitle-input');
        const bannerInputs = overlay.querySelector('#tb-banner-inputs');

        const rebuildAndRender = () => {
            currentModel = buildBracketModel(cfg);
            const svg = renderBracketSvg(currentModel, cfg);
            stageHost.innerHTML = svg;

            const { W, H } = getCanvasSize(cfg);
            const effN = currentModel.effectiveSize;
            const parsedCount = cfg.blankMode ? 0 : Math.min(effN, parseParticipantLines(cfg.teamsText).length);
            const byeCount = cfg.blankMode ? 0 : Math.max(0, effN - parsedCount);

            teamCounter.textContent = cfg.blankMode
                ? tr('Blank ({0} Slots)', [effN])
                : (byeCount > 0 ? tr('{0} / {1} ({2} BYE)', [parsedCount, effN, byeCount]) : tr('{0} / {1}', [parsedCount, effN]));

            outputBadge.textContent = tr('Vector SVG - {0} Teams - {1} Matches', [effN, currentModel.totalMatches]);
            statusLeft.textContent = tr('Pure Vector SVG ({0} x {1})', [W, H]);
            statusRight.textContent = cfg.format === 'double' && cfg.size > 16
                ? tr('Double Elimination capped to 16 Teams')
                : (BRACKET_FORMATS.find(f => f.id === cfg.format) || BRACKET_FORMATS[0]).getName();

            teamsTextarea.disabled = !!cfg.blankMode;
            chkBlank.checked = !!cfg.blankMode;
            toggleBlankBtn.classList.toggle('active', !!cfg.blankMode);
            toggleBlankText.textContent = cfg.blankMode ? tr('Fill Sample Names') : tr('Blank Fill-In');
        };

        // Top tabs
        overlay.querySelectorAll('.tb-mode-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                activeTab = btn.getAttribute('data-tab') === 'style' ? 'style' : 'teams';
                overlay.querySelectorAll('.tb-mode-btn').forEach(b => b.classList.toggle('active', b === btn));
                overlay.querySelector('#tb-pane-teams').classList.toggle('active', activeTab === 'teams');
                overlay.querySelector('#tb-pane-style').classList.toggle('active', activeTab === 'style');
            });
        });

        // Format tiles
        overlay.querySelectorAll('#tb-format-grid .tb-tile').forEach(tile => {
            tile.addEventListener('click', () => {
                cfg.format = tile.getAttribute('data-format') || 'single';
                overlay.querySelectorAll('#tb-format-grid .tb-tile').forEach(t => t.classList.toggle('active', t === tile));
                if (cfg.format === 'double' && cfg.size > 16) {
                    cfg.size = 16;
                    sizeSel.value = '16';
                    selectCtrl.syncAll();
                }
                rebuildAndRender();
            });
        });

        sizeSel.addEventListener('change', (e) => {
            const nextN = parseInt(e.target.value, 10) || 8;
            cfg.size = nextN;
            if (cfg.format === 'double' && cfg.size > 16) {
                cfg.size = 16;
                sizeSel.value = '16';
                selectCtrl.syncAll();
            }
            if (!cfg.blankMode && cfg.rosterPreset !== 'blank') {
                const presetSpec = SAMPLE_ROSTERS.find(r => r.id === cfg.rosterPreset);
                if (presetSpec && presetSpec.teams.length) {
                    const curLines = parseParticipantLines(cfg.teamsText);
                    const allFromPreset = curLines.every(l => presetSpec.teams.includes(l));
                    if (allFromPreset) {
                        cfg.teamsText = getDefaultSampleText(cfg.rosterPreset, cfg.size);
                        teamsTextarea.value = cfg.teamsText;
                    }
                }
            }
            rebuildAndRender();
        });

        rosterSel.addEventListener('change', (e) => {
            const id = e.target.value || 'sports';
            cfg.rosterPreset = id;
            const spec = SAMPLE_ROSTERS.find(r => r.id === id);
            if (id === 'blank') {
                cfg.blankMode = true;
            } else if (spec) {
                cfg.blankMode = false;
                cfg.teamsText = getDefaultSampleText(id, cfg.size);
                teamsTextarea.value = cfg.teamsText;
                cfg.titleText = spec.title;
                cfg.subtitleText = spec.subtitle;
                titleInp.value = cfg.titleText;
                subtitleInp.value = cfg.subtitleText;
            }
            rebuildAndRender();
        });

        teamsTextarea.addEventListener('input', () => {
            cfg.teamsText = teamsTextarea.value;
            rebuildAndRender();
        });

        chkBlank.addEventListener('change', () => {
            cfg.blankMode = !!chkBlank.checked;
            if (!cfg.blankMode && !parseParticipantLines(cfg.teamsText).length) {
                cfg.teamsText = getDefaultSampleText(cfg.rosterPreset === 'blank' ? 'sports' : cfg.rosterPreset, cfg.size);
                teamsTextarea.value = cfg.teamsText;
            }
            rebuildAndRender();
        });

        toggleBlankBtn.addEventListener('click', () => {
            cfg.blankMode = !cfg.blankMode;
            if (!cfg.blankMode && !parseParticipantLines(cfg.teamsText).length) {
                cfg.teamsText = getDefaultSampleText(cfg.rosterPreset === 'blank' ? 'sports' : cfg.rosterPreset, cfg.size);
                teamsTextarea.value = cfg.teamsText;
            }
            rebuildAndRender();
        });

        const doShuffleSeeds = () => {
            cfg.seed = Math.floor(10000 + Math.random() * 899999);
            if (cfg.blankMode) {
                cfg.blankMode = false;
                if (!parseParticipantLines(cfg.teamsText).length) {
                    cfg.teamsText = getDefaultSampleText(cfg.rosterPreset === 'blank' ? 'sports' : cfg.rosterPreset, cfg.size);
                }
            }
            const lines = parseParticipantLines(cfg.teamsText);
            if (lines.length > 1) {
                const rng = mulberry32(cfg.seed);
                shuffleInPlace(lines, rng);
                cfg.teamsText = lines.join('\n');
                teamsTextarea.value = cfg.teamsText;
            }
            rebuildAndRender();
        };
        overlay.querySelector('#tb-shuffle-btn').addEventListener('click', doShuffleSeeds);
        overlay.querySelector('#tb-toolbar-shuffle-btn').addEventListener('click', doShuffleSeeds);

        // Style & Print tab controls
        overlay.querySelector('#tb-sel-visual').addEventListener('change', (e) => {
            cfg.visualStyle = e.target.value || 'broadcast';
            rebuildAndRender();
        });
        overlay.querySelector('#tb-sel-connector').addEventListener('change', (e) => {
            cfg.connectorStyle = e.target.value || 'orthogonal';
            rebuildAndRender();
        });
        overlay.querySelector('#tb-sel-orient').addEventListener('change', (e) => {
            cfg.orientation = e.target.value === 'portrait' ? 'portrait' : 'landscape';
            rebuildAndRender();
        });
        overlay.querySelector('#tb-sel-paperfill').addEventListener('change', (e) => {
            cfg.paperFill = e.target.value === 'transparent' ? 'transparent' : 'white';
            rebuildAndRender();
        });

        overlay.querySelector('#tb-chk-headers').addEventListener('change', (e) => {
            cfg.showRoundHeaders = !!e.target.checked;
            rebuildAndRender();
        });
        overlay.querySelector('#tb-chk-seeds').addEventListener('change', (e) => {
            cfg.showSeeds = !!e.target.checked;
            rebuildAndRender();
        });
        overlay.querySelector('#tb-chk-scores').addEventListener('change', (e) => {
            cfg.showScoreBoxes = !!e.target.checked;
            rebuildAndRender();
        });
        overlay.querySelector('#tb-chk-matchnums').addEventListener('change', (e) => {
            cfg.showMatchNumbers = !!e.target.checked;
            rebuildAndRender();
        });
        overlay.querySelector('#tb-chk-banner').addEventListener('change', (e) => {
            cfg.showBanner = !!e.target.checked;
            bannerInputs.style.display = cfg.showBanner ? 'flex' : 'none';
            rebuildAndRender();
        });
        titleInp.addEventListener('input', () => {
            cfg.titleText = titleInp.value;
            rebuildAndRender();
        });
        subtitleInp.addEventListener('input', () => {
            cfg.subtitleText = subtitleInp.value;
            rebuildAndRender();
        });

        // CustomColorPicker chips
        const bindColorChip = (chipId, swatchId, key) => {
            const chip = overlay.querySelector(chipId);
            const swEl = overlay.querySelector(swatchId);
            if (!chip) return;
            chip.addEventListener('click', (e) => {
                e.stopPropagation();
                selectCtrl.closeAll();
                const initCol = cfg[key] || '#007670';
                const applyCol = (picked) => {
                    const clean = normalizeHexColor(picked, initCol);
                    cfg[key] = clean === 'none' ? '#111827' : clean;
                    if (swEl) swEl.style.background = cfg[key];
                    rebuildAndRender();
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
        bindColorChip('#tb-accent-chip', '#tb-swatch-accent', 'accentColor');
        bindColorChip('#tb-line-chip', '#tb-swatch-line', 'lineColor');

        // Help, Close, Escape & Attention Pulse
        overlay.querySelector('#tb-help-btn').addEventListener('click', (e) => {
            e.stopPropagation();
            selectCtrl.closeAll();
            if (window.OpenPublisherHelp && typeof window.OpenPublisherHelp.open === 'function') {
                window.OpenPublisherHelp.open('tournament-bracket');
            }
        });

        let onKeyDown = null;
        const closeModal = () => {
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

        overlay.querySelector('#tb-close-x').addEventListener('click', closeModal);
        overlay.querySelector('#tb-cancel-btn').addEventListener('click', closeModal);
        overlay.addEventListener('mousedown', (e) => {
            if (window.CustomColorPicker && window.CustomColorPicker.isOpen) return;
            if (e.target === overlay) {
                if (typeof window.triggerModalPulse === 'function') window.triggerModalPulse(modalBox);
                else if (typeof window.triggerModalAttentionFlash === 'function') window.triggerModalAttentionFlash(modalBox);
            }
        });

        // Download SVG
        overlay.querySelector('#tb-download-btn').addEventListener('click', () => {
            if (!currentModel) currentModel = buildBracketModel(cfg);
            const svg = renderBracketSvg(currentModel, cfg);
            const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `openpublisher-bracket-${cfg.format}-${currentModel.effectiveSize}teams.svg`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1500);
        });

        // Insert / Update Bracket
        overlay.querySelector('#tb-insert-btn').addEventListener('click', () => {
            if (!currentModel) currentModel = buildBracketModel(cfg);
            const modelCopy = currentModel;
            const cfgCopy = Object.assign({}, cfg);
            closeModal();
            insertOrUpdateBracketInDocument(modelCopy, cfgCopy, editEl);
        });

        selectCtrl.syncAll();
        rebuildAndRender();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', installCanvasHandlers);
    } else {
        installCanvasHandlers();
    }

    window.TournamentBracketStudio = {
        showModal,
        buildBracketModel,
        renderBracketSvg
    };
})(window);
