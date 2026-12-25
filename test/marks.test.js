// Highlighter marks and colour themes.
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../app/js/core/marks.js');

test('highlights: added ranges join, removed ranges split', () => {
  let l = M.add([], 5, 9); l = M.add(l, 20, 25); l = M.add(l, 9, 12);
  assert.deepEqual(l, [[5, 12], [20, 25]]);
  assert.deepEqual(M.add(l, 0, 30), [[0, 30]]);
  assert.deepEqual(M.remove([[0, 30]], 10, 20), [[0, 10], [20, 30]]);
  assert.deepEqual(M.remove(l, 0, 100), []);
  assert.deepEqual(M.add(l, 7, 7), l, 'an empty selection changes nothing');
  assert.ok(M.covers(l, 6, 12)); assert.ok(!M.covers(l, 6, 13));
});

test('highlights: text is always escaped, with marks around the right letters', () => {
  assert.equal(M.html('a <b> & c', [[2, 5]]), 'a <mark>&lt;b&gt;</mark> &amp; c');
  assert.equal(M.html('<img src=x>', []), '&lt;img src=x&gt;');
  assert.equal(M.html('short', [[2, 99], [200, 300]]), 'sh<mark>ort</mark>');
  assert.equal(M.html(null, null), '');
  assert.equal(M.html('one\r\ntwo three', [[4, 7]]), 'one\n<mark>two</mark> three', 'a Windows line break is one letter on screen');
});

test('colour setting: coral for old settings and for anything unknown', () => {
  const { withDefaults } = require('../app/js/core/config.js');
  assert.equal(withDefaults({}).accent, 'coral');
  assert.equal(withDefaults({ theme: 'dark' }).accent, 'coral');
  assert.equal(withDefaults({ accent: 'blue' }).accent, 'blue');
  assert.equal(withDefaults({ accent: 'x" onload="' }).accent, 'coral');
});
