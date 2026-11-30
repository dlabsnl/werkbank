// node ui/active.test.js — active.js is a plain browser script, so evaluate it (same realm, so deepStrictEqual works).
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');

const { activeOrder } = vm.runInThisContext(`${fs.readFileSync(`${__dirname}/active.js`, 'utf8')}; ({ activeOrder })`);

/** @param {string} id @param {{ waiting?: boolean, attnAt?: number, working?: boolean, asleep?: boolean }} [o] */
const t = (id, o = {}) => ({ id, waiting: false, working: false, asleep: false, ...o });

// waiting first (longest waiting on top, asleep ones too), then working, then the ones used last; never used: left out
assert.deepStrictEqual(activeOrder([
  t('shell'), t('used', {}), t('busy', { working: true }), t('late', { waiting: true, attnAt: 300 }),
  t('early', { waiting: true, attnAt: 100, asleep: true }), t('old', {}), t('sleeper', { asleep: true }),
], ['used', 'sleeper', 'old', 'busy'], 10), ['early', 'late', 'busy', 'used', 'old']);

// working ones in the order they were used, the never used ones after them in sidebar order
assert.deepStrictEqual(activeOrder([t('a', { working: true }), t('b', { working: true }), t('c', { working: true })], ['c', 'a'], 10),
  ['c', 'a', 'b']);

// at most max, waiting ones never pushed out by the others
assert.deepStrictEqual(activeOrder([t('u1'), t('u2'), t('w', { waiting: true, attnAt: 5 })], ['u1', 'u2'], 2), ['w', 'u1']);

// all (Infinity): every one that waits, works or was used
assert.deepStrictEqual(activeOrder([t('a'), t('b', { working: true })], ['a'], Infinity), ['b', 'a']);

// nothing waits, works or was used: empty
assert.deepStrictEqual(activeOrder([t('a'), t('b')], [], 10), []);

console.log('active.js: all passed');
