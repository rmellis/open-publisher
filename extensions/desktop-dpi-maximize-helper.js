// OpenPublisher Desktop High-DPI / Compact-Screen Maximize Helper (v5.26.29)
(function() {
    'use strict';

    const STORAGE_KEY = 'op_dpi_max_unlocked_v1';
    const CARD_ID = 'op-dpi-max-helper';
    const CHROME_OVERHEAD_PX = 44;
    const POLL_INTERVAL_MS = 500;
    const MAX_POLL_ATTEMPTS = 20;
    const INITIAL_SHOW_DELAY_MS = 800;
    const SUCCESS_DISMISS_MS = 2800;
    const FADE_OUT_MS = 260;

    const STUCK_TITLE = 'Unlock Maximize Button';
    const STUCK_BODY = 'Display scaling opened this window slightly too tall for the Maximize button. Drag the bottom edge or a corner slightly inward once to fix it permanently, or double-click the top bar to maximize.';
    const SUCCESS_TITLE = 'Maximize Button Unlocked';
    const SUCCESS_BODY = 'You can now maximize and resize normally.';

    let pollTimer = null;
    let pollAttempts = 0;
    let showDelayTimer = null;
    let successTimer = null;
    let removeTimer = null;

    let listenersAttached = false;
    let bodyObserver = null;
    let wasStuckThisSession = false;
    let unlockedLocally = false;
    let inSuccessState = false;

    function isUnlocked() {
        try {
            return localStorage.getItem(STORAGE_KEY) === 'true';
        } catch (e) {
            return false;
        }
    }

    function markUnlocked() {
        try {
            localStorage.setItem(STORAGE_KEY, 'true');
        } catch (e) {}
    }

    function clearUnlocked() {
        try {
            localStorage.removeItem(STORAGE_KEY);
        } catch (e) {}
    }

    function isDesktopReady() {
        return Boolean(typeof window !== 'undefined' && window.desktopIPC && window.desktopIPC.isDesktop === true);
    }

    function isMaximized() {
        return Boolean(typeof document !== 'undefined' && document.body && document.body.classList.contains('maximized'));
    }

    function hasAvailHeight() {
        return Boolean(typeof window !== 'undefined' && window.screen && window.screen.availHeight > 0);
    }

    function isStuck() {
        return !isMaximized() && hasAvailHeight() && (window.innerHeight + CHROME_OVERHEAD_PX) >= window.screen.availHeight;
    }

    function isUnstuckUnmaximized() {
        return !isMaximized() && hasAvailHeight() && (window.innerHeight + CHROME_OVERHEAD_PX) < window.screen.availHeight;
    }

    function clearTimer(id) {
        if (id !== null) {
            clearTimeout(id);
        }
        return null;
    }

    function clearPollTimer() {
        if (pollTimer !== null) {
            clearInterval(pollTimer);
            pollTimer = null;
        }
    }

    function disconnectListeners() {
        if (listenersAttached && typeof window !== 'undefined') {
            window.removeEventListener('resize', onResize, { passive: true });
            listenersAttached = false;
        }
        if (bodyObserver) {
            bodyObserver.disconnect();
            bodyObserver = null;
        }
    }

    function scheduleFrame(fn) {
        if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
            window.requestAnimationFrame(fn);
        } else {
            setTimeout(fn, 16);
        }
    }

    function removeCardImmediately() {
        removeTimer = clearTimer(removeTimer);
        if (typeof document === 'undefined') return;
        const card = document.getElementById(CARD_ID);
        if (card && card.parentNode) {
            card.parentNode.removeChild(card);
        }
    }

    function fadeOutAndRemove(onRemoved) {
        removeTimer = clearTimer(removeTimer);
        if (typeof document === 'undefined') return;
        const card = document.getElementById(CARD_ID);
        if (!card) {
            if (typeof onRemoved === 'function') onRemoved();
            return;
        }
        card.classList.remove('op-dpi-helper-visible');
        removeTimer = setTimeout(() => {
            removeTimer = null;
            const current = document.getElementById(CARD_ID);
            if (current && current.parentNode) {
                current.parentNode.removeChild(current);
            }
            if (typeof onRemoved === 'function') onRemoved();
        }, FADE_OUT_MS);
    }

    function createCardElement() {
        const card = document.createElement('div');
        card.id = CARD_ID;
        card.setAttribute('role', 'status');
        card.setAttribute('aria-live', 'polite');

        const row = document.createElement('div');
        row.className = 'op-dpi-helper-row';

        const iconWrap = document.createElement('div');
        iconWrap.className = 'op-dpi-helper-icon';
        const icon = document.createElement('i');
        icon.className = 'fas fa-window-maximize';
        icon.setAttribute('aria-hidden', 'true');
        iconWrap.appendChild(icon);

        const content = document.createElement('div');
        content.className = 'op-dpi-helper-content';

        const title = document.createElement('div');
        title.className = 'op-dpi-helper-title';
        title.textContent = STUCK_TITLE;

        const body = document.createElement('div');
        body.className = 'op-dpi-helper-body';
        body.textContent = STUCK_BODY;

        const actions = document.createElement('div');
        actions.className = 'op-dpi-helper-actions';

        const gotItBtn = document.createElement('button');
        gotItBtn.type = 'button';
        gotItBtn.className = 'op-dpi-helper-gotit';
        gotItBtn.textContent = 'Got it';
        gotItBtn.addEventListener('click', dismissPermanently);
        actions.appendChild(gotItBtn);

        content.appendChild(title);
        content.appendChild(body);
        content.appendChild(actions);

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'op-dpi-helper-close';
        closeBtn.setAttribute('aria-label', 'Dismiss notification');
        closeBtn.setAttribute('title', 'Dismiss');
        closeBtn.innerHTML = '&times;';
        closeBtn.addEventListener('click', dismissPermanently);

        row.appendChild(iconWrap);
        row.appendChild(content);
        row.appendChild(closeBtn);
        card.appendChild(row);

        return card;
    }

    function ensureCardMountedAndVisible() {
        if (typeof document === 'undefined' || !document.body) return null;
        removeTimer = clearTimer(removeTimer);

        let card = document.getElementById(CARD_ID);
        if (!card) {
            card = createCardElement();
            document.body.appendChild(card);
            // Force layout before adding visible class so slide-in transition runs
            void card.offsetWidth;
            scheduleFrame(() => {
                const current = document.getElementById(CARD_ID);
                if (current) {
                    current.classList.add('op-dpi-helper-visible');
                }
            });
        } else {
            card.classList.add('op-dpi-helper-visible');
        }
        return card;
    }

    function dismissPermanently() {
        showDelayTimer = clearTimer(showDelayTimer);
        successTimer = clearTimer(successTimer);
        unlockedLocally = true;
        inSuccessState = false;
        markUnlocked();
        clearPollTimer();
        disconnectListeners();
        fadeOutAndRemove();
    }

    function hideTemporarily() {
        showDelayTimer = clearTimer(showDelayTimer);
        if (typeof document === 'undefined') return;
        if (document.getElementById(CARD_ID)) {
            fadeOutAndRemove();
        }
    }

    function showSuccessAndAutoClose() {
        showDelayTimer = clearTimer(showDelayTimer);
        removeTimer = clearTimer(removeTimer);
        unlockedLocally = true;
        inSuccessState = true;
        markUnlocked();
        clearPollTimer();
        disconnectListeners();

        const card = ensureCardMountedAndVisible();
        if (!card) {
            inSuccessState = false;
            return;
        }

        card.classList.add('op-dpi-helper-success');
        const icon = card.querySelector('.op-dpi-helper-icon i');
        if (icon) {
            icon.className = 'fas fa-check-circle';
        }
        const title = card.querySelector('.op-dpi-helper-title');
        if (title) {
            title.textContent = SUCCESS_TITLE;
        }
        const body = card.querySelector('.op-dpi-helper-body');
        if (body) {
            body.textContent = SUCCESS_BODY;
        }

        successTimer = clearTimer(successTimer);
        successTimer = setTimeout(() => {
            successTimer = null;
            fadeOutAndRemove(() => {
                inSuccessState = false;
            });
        }, SUCCESS_DISMISS_MS);
    }

    function evaluateState(allowInitialDelay) {
        if (inSuccessState || unlockedLocally || isUnlocked() || !isDesktopReady()) {
            return;
        }
        if (typeof document === 'undefined' || !document.body) {
            return;
        }

        if (isMaximized()) {
            hideTemporarily();
            return;
        }

        if (wasStuckThisSession && isUnstuckUnmaximized()) {
            showSuccessAndAutoClose();
            return;
        }

        if (isStuck()) {
            wasStuckThisSession = true;
            const existing = document.getElementById(CARD_ID);
            if (existing) {
                removeTimer = clearTimer(removeTimer);
                existing.classList.add('op-dpi-helper-visible');
                return;
            }
            if (allowInitialDelay) {
                if (showDelayTimer === null) {
                    showDelayTimer = setTimeout(() => {
                        showDelayTimer = null;
                        if (!inSuccessState && !unlockedLocally && !isUnlocked() && isStuck()) {
                            ensureCardMountedAndVisible();
                        }
                    }, INITIAL_SHOW_DELAY_MS);
                }
            } else {
                ensureCardMountedAndVisible();
            }
        }
    }

    function onResize() {
        evaluateState(false);
    }

    function onBodyClassMutation() {
        evaluateState(false);
    }

    function attachListeners() {
        if (listenersAttached) return;
        if (typeof window !== 'undefined') {
            window.addEventListener('resize', onResize, { passive: true });
            listenersAttached = true;
        }
        if (typeof MutationObserver === 'function' && typeof document !== 'undefined' && document.body && !bodyObserver) {
            bodyObserver = new MutationObserver(onBodyClassMutation);
            bodyObserver.observe(document.body, {
                attributes: true,
                attributeFilter: ['class']
            });
        }
    }

    function startDetection(allowInitialDelay) {
        if (isUnlocked()) return;

        if (isDesktopReady()) {
            attachListeners();
            evaluateState(allowInitialDelay);
            return;
        }

        clearPollTimer();
        pollAttempts = 0;
        pollTimer = setInterval(() => {
            if (isUnlocked() || unlockedLocally) {
                clearPollTimer();
                return;
            }
            pollAttempts += 1;
            if (isDesktopReady()) {
                clearPollTimer();
                attachListeners();
                evaluateState(allowInitialDelay);
                return;
            }
            if (pollAttempts >= MAX_POLL_ATTEMPTS) {
                clearPollTimer();
            }
        }, POLL_INTERVAL_MS);
    }

    window._resetDpiMaximizeHelper = function() {
        clearPollTimer();
        showDelayTimer = clearTimer(showDelayTimer);
        successTimer = clearTimer(successTimer);
        removeCardImmediately();
        disconnectListeners();
        clearUnlocked();
        wasStuckThisSession = false;
        unlockedLocally = false;
        inSuccessState = false;
        pollAttempts = 0;
        startDetection(false);
    };

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', function onReady() {
                document.removeEventListener('DOMContentLoaded', onReady);
                startDetection(true);
            });
        } else {
            startDetection(true);
        }
    }
})();
