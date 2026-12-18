// Minimal history-backed layer router (FLOW-2). The app's overlays — settings,
// settings drills, note sheets — form a stack; browser back closes the top
// layer, forward re-opens it, and the #g= crew link never leaves the URL
// (spec F10). The rules that keep history and UI from drifting:
//   - UI open paths call push(key) AFTER opening.
//   - UI close affordances call requestClose(), which drives history.back();
//     the actual closing always happens in the popstate reconcile.
//   - Openers/closers registered per key prefix must be idempotent.
// Pure stack math is exported for node tests; createRouter takes any
// history-like object so tests can drive it without a browser.

// Deepest-shared-prefix diff: which layers close (top first) and open
// (bottom first) to get from one stack to another.
// The artist-notes sheet key carries the OCCURRENCE (which set an artist
// who plays twice you opened). The payload is tagged with \u0001 — a control
// character no artist name can hold (the festival validator rejects them) —
// so a name that happens to look like JSON can never be mistaken for one.
// Untagged keys are legacy plain names and still restore (2026-08-29).
const NOTES_KEY = 'sheet:notes:';
const TAG = '\u0001';
export function encodeNotesKey(artist, occ = null) {
  return `${NOTES_KEY}${TAG}${JSON.stringify({ v: 1, artist, occ: occ || null })}`;
}
export function decodeNotesKey(key) {
  if (!key.startsWith(NOTES_KEY)) return null;
  const rest = key.slice(NOTES_KEY.length);
  if (!rest.startsWith(TAG)) return { artist: rest, occ: null };
  try {
    const p = JSON.parse(rest.slice(TAG.length));
    if (p && p.v === 1 && typeof p.artist === 'string') return { artist: p.artist, occ: p.occ || null };
  } catch { /* fall through */ }
  return null;
}

export function diffStacks(from, to) {
  let i = 0;
  while (i < from.length && i < to.length && from[i] === to[i]) i++;
  return { toClose: from.slice(i).reverse(), toOpen: to.slice(i) };
}

export function createRouter(hist) {
  const kinds = []; // { prefix, open(key), close(key) }
  let stack = [];
  let navigating = false;

  const kindOf = (key) => kinds.find((k) => key.startsWith(k.prefix));

  function reconcile(target) {
    navigating = true;
    try {
      const { toClose, toOpen } = diffStacks(stack, target);
      // Openers/closers are guarded individually: a stale layer key from an
      // old history entry (e.g. forward-nav into an abandoned crew's layers)
      // must never take the whole app down — worst case that one layer
      // silently doesn't open and the safety nets (hashchange -> boot) land.
      for (const key of toClose) {
        stack.pop();
        try { kindOf(key)?.close(key); } catch (e) { console.warn('layer close failed:', key, e); }
      }
      for (const key of toOpen) {
        stack.push(key);
        try { kindOf(key)?.open(key); } catch (e) { console.warn('layer open failed:', key, e); }
      }
    } finally { navigating = false; }
  }

  return {
    registerKind(prefix, open, close) { kinds.push({ prefix, open, close }); },

    // Record a layer the UI just opened. A sheet opened over a sheet swaps it
    // instead of stacking (the UI open path already closed the old one), and
    // so does a sheet opened from a full-screen file (`view:`): its thread
    // takes its place, and Back from there is the wall. The one thing that
    // stands ON a sheet is a file opened from its thread: Back returns to it.
    push(key) {
      if (navigating) return;
      const top = stack[stack.length - 1];
      if (top === key) return;
      const swaps = top && (top.startsWith('view:') || (top.startsWith('sheet:') && !key.startsWith('view:')));
      if (swaps) {
        stack[stack.length - 1] = key;
        hist.replaceState({ layers: [...stack] }, '');
      } else {
        stack.push(key);
        hist.pushState({ layers: [...stack] }, '');
      }
    },

    // Returns false when there is nothing to close (caller falls back to a
    // direct close so a desynced stack can never trap the user).
    requestClose() {
      if (navigating || !stack.length) return false;
      hist.back();
      return true;
    },

    onPopState(state) { reconcile((state && state.layers) || []); },

    // A fresh boot resets the model; the caller resets the DOM.
    reset() { stack = []; },

    // Re-open layers captured before a refresh (spec F10: refresh restores
    // the same surface or its nearest parent).
    restore(layers) { if (Array.isArray(layers) && layers.length) reconcile(layers); },

    depth() { return stack.length; },
    top() { return stack[stack.length - 1] || null; },
    current() { return [...stack]; },
  };
}

// The app's singleton, bound to real browser history. Guarded so node tests
// can import the module's pure parts.
export const router = typeof window !== 'undefined' ? createRouter(window.history) : null;
