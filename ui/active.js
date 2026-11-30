// Which terminals the Active section of the sidebar lists (sidebar.js), as a plain function so it is tested on its
// own (active.test.js).

/**
 * The ones waiting for you first, the longest waiting on top (asleep ones too: they still wait); then the ones
 * working; then the ones you used last. Asleep ones only in the first part. At most `max`.
 * @param {{ id: string, waiting: boolean, attnAt?: number, working: boolean, asleep: boolean }[]} terms in sidebar order
 * @param {string[]} recent terminal ids, most recently used first
 * @param {number} max
 * @returns {string[]}
 */
function activeOrder(terms, recent, max) {
  const rank = (/** @type {string} */ id) => { const i = recent.indexOf(id); return i < 0 ? recent.length : i; };
  const byUse = (/** @type {{ id: string }} */ a, /** @type {{ id: string }} */ b) => rank(a.id) - rank(b.id);
  const waiting = terms.filter((t) => t.waiting).sort((a, b) => (a.attnAt ?? 0) - (b.attnAt ?? 0));
  const awake = terms.filter((t) => !t.waiting && !t.asleep);
  const working = awake.filter((t) => t.working).sort(byUse);
  const used = awake.filter((t) => !t.working && recent.includes(t.id)).sort(byUse);
  return [...waiting, ...working, ...used].slice(0, max).map((t) => t.id);
}
