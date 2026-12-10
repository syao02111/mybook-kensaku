import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseShelfText } from '../js/lib/importText.js';

test('同じ作品の行を1件にまとめる', () => {
  const r = parseShelfText('転スラ（3）\n転スラ（4）\n');
  assert.deepEqual(r.entries, [{ title: '転スラ', volumes: [3, 4] }]);
});
test('巻番号の無い行と日付の行は読み飛ばして数える', () => {
  const r = parseShelfText('本棚\n2025/03/01\nダンジョン飯 14\n既読\n');
  assert.deepEqual(r.entries, [{ title: 'ダンジョン飯', volumes: [14] }]);
  assert.equal(r.skipped, 3);
});
test('空の文字は何も返さない', () => {
  assert.deepEqual(parseShelfText('  \n'), { entries: [], skipped: 0 });
});
