// Keeps ARIA validation state and error descriptions synchronized with native
// :user-invalid (with a lightweight fallback for older browsers) and announces
// field errors politely after user interaction.

let initialized = false;

export function initFormValidation() {
  if (initialized || typeof document === 'undefined') {
    return;
  }
  initialized = true;

  const supportsUserInvalid =
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('selector(:user-invalid)');

  const linkError = (el, shown) => {
    const errorId = el.dataset?.error;
    if (!errorId) return;
    const ids = (el.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) {
      el.setAttribute('aria-describedby', ids.join(' '));
    } else {
      el.removeAttribute('aria-describedby');
    }
  };

  const announcer = document.createElement('div');
  announcer.setAttribute('aria-live', 'polite');
  announcer.className = 'visually-hidden';
  document.body.append(announcer);

  let announceTimer;
  let announcedField;
  const dirtyState = new WeakMap();
  const flagged = new WeakSet();
  const announced = new WeakSet();

  const spokenText = (node) => {
    const copy = node.cloneNode(true);
    copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
    copy.querySelectorAll('[role="img"][aria-label]').forEach((n) => {
      n.replaceWith(`${n.getAttribute('aria-label')}: `);
    });
    return copy.textContent.replace(/\s+/g, ' ').trim();
  };

  const announceError = (el) => {
    const error = document.getElementById(el.dataset.error);
    if (!error) return;
    const label = el.labels?.[0] ? `${spokenText(el.labels[0])}: ` : '';
    clearTimeout(announceTimer);
    announcer.textContent = '';
    announcedField = el;
    announceTimer = setTimeout(() => {
      announcer.textContent = label + spokenText(error);
    }, 500);
  };

  const isFieldInvalid = (el) => {
    if (supportsUserInvalid) {
      return el.matches(':user-invalid');
    }
    const state = dirtyState.get(el);
    if (!state || !state.hasInteracted || !state.hasBlurred) {
      return false;
    }
    return !el.validity.valid;
  };

  const syncAria = (el, shouldAnnounce = false) => {
    if (!el.matches?.('input, select, textarea') || !el.dataset?.error) return;
    const invalid = isFieldInvalid(el);

    if (!supportsUserInvalid && dirtyState.get(el)?.hasBlurred && dirtyState.get(el)?.hasInteracted) {
      el.classList.toggle('user-invalid-fallback', invalid);
      el.classList.toggle('user-valid-fallback', !invalid);
    }

    if (invalid) {
      if (shouldAnnounce && !announced.has(el)) {
        announceError(el);
        announced.add(el);
      }
      el.setAttribute('aria-invalid', 'true');
      linkError(el, true);
      flagged.add(el);
    } else if (flagged.has(el) || el.getAttribute('aria-invalid') !== 'true') {
      el.setAttribute('aria-invalid', 'false');
      linkError(el, false);
      flagged.delete(el);
      announced.delete(el);
      if (announcedField === el) {
        clearTimeout(announceTimer);
        announcer.textContent = '';
      }
    }
  };

  document.querySelectorAll('input, select, textarea').forEach((el) => syncAria(el));

  document.addEventListener(
    'blur',
    (e) => {
      if (!supportsUserInvalid && e.target.matches?.('input, select, textarea')) {
        const state = dirtyState.get(e.target) || { hasInteracted: false, hasBlurred: false };
        state.hasBlurred = true;
        dirtyState.set(e.target, state);
      }
      syncAria(e.target, true);
    },
    true
  );

  document.addEventListener('input', (e) => {
    if (!supportsUserInvalid && e.target.matches?.('input, select, textarea')) {
      const state = dirtyState.get(e.target) || { hasInteracted: false, hasBlurred: false };
      state.hasInteracted = true;
      dirtyState.set(e.target, state);
    }
    if (e.target.hasAttribute?.('aria-invalid') || !supportsUserInvalid) {
      syncAria(e.target);
    }
  });

  document.addEventListener(
    'change',
    (e) => {
      if (!supportsUserInvalid && e.target.matches?.('input, select, textarea')) {
        const state = dirtyState.get(e.target) || { hasInteracted: false, hasBlurred: false };
        state.hasInteracted = true;
        dirtyState.set(e.target, state);
      }
      syncAria(e.target, true);
    },
    true
  );

  document.addEventListener(
    'invalid',
    (e) => {
      if (!supportsUserInvalid) {
        dirtyState.set(e.target, { hasInteracted: true, hasBlurred: true });
      }
      announced.add(e.target);
      syncAria(e.target);
    },
    true
  );

  document.addEventListener(
    'reset',
    (e) => {
      clearTimeout(announceTimer);
      announcer.textContent = '';
      const form = e.target;
      setTimeout(() => {
        if (!form.elements) return;
        for (const el of form.elements) {
          dirtyState.delete(el);
          el.classList?.remove('user-invalid-fallback', 'user-valid-fallback');
          syncAria(el);
        }
      });
    },
    true
  );
}
