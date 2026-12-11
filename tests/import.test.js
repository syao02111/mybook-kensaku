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
test('「1-17巻」「1〜17巻」のまとめた書き方は、1巻から17巻までとして読む', () => {
  const r = parseShelfText('薬屋のひとりごと 1-3巻\nダンジョン飯 1〜2巻\n転スラ 2～3\n');
  assert.deepEqual(r.entries, [
    { title: '薬屋のひとりごと', volumes: [1, 2, 3] },
    { title: 'ダンジョン飯', volumes: [1, 2] },
    { title: '転スラ', volumes: [2, 3] },
  ]);
});
test('行の頭の【…】は作品名から外す', () => {
  const r = parseShelfText('【電子限定特典付き】薬屋のひとりごと 5巻\n薬屋のひとりごと 6巻');
  assert.deepEqual(r.entries, [{ title: '薬屋のひとりごと', volumes: [5, 6] }]);
});
