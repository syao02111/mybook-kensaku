import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSalesDate } from '../js/lib/date.js';

test('日付まである発売日', () => {
  assert.deepEqual(parseSalesDate('2025年03月08日'), { iso: '2025-03-08', label: '2025年3月8日', exact: true });
});
test('上旬などはその月の最後の日として並べる', () => {
  const d = parseSalesDate('2025年03月上旬');
  assert.equal(d.iso, '2025-03-31');
  assert.equal(d.exact, false);
  assert.equal(d.label, '2025年3月上旬');
});
test('月までの発売日', () => {
  assert.equal(parseSalesDate('2024年02月').iso, '2024-02-29');
});
test('年だけ', () => {
  assert.equal(parseSalesDate('2026年頃').iso, '2026-12-31');
});
test('空なら null', () => {
  assert.equal(parseSalesDate(''), null);
  assert.equal(parseSalesDate(undefined), null);
});
