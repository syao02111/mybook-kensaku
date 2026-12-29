import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listReleases, inMonth, monthGrid, shiftMonth, daysUntil } from '../js/lib/calendar.js';
import { parseSalesDate } from '../js/lib/date.js';

const vol = (no, paper, ebook) => ({ no, salesDate: parseSalesDate(paper), ebookDate: parseSalesDate(ebook) });
const work = (title, kind, owned, ...volumes) => ({ key: `${kind}:${title}`, title, kind, owned, volumes });
const TODAY = '2026-12-29';
const names = (list) => list.map((r) => `${r.title}${r.no}`);

test('今月の本を、発売済みもこれからの物も、日付の順に集める', () => {
  const works = [
    work('B', 'novel', [1], vol(1, '2020年1月1日'), vol(2, '2026年12月31日')),
    work('A', 'manga', [1, 2], vol(1, '2026年11月30日'), vol(2, '2026年12月1日'), vol(3, '2027年1月1日')),
  ];
  const m = inMonth(listReleases(works, TODAY), '2026-12');
  assert.deepEqual(names(m), ['A2', 'B2']);
  assert.deepEqual(m.map((r) => [r.released, r.owned]), [[true, true], [false, false]]);
});
test('電子の日付があれば電子で判断する', () => {
  const r = listReleases([work('A', 'manga', [], vol(1, '2026年12月25日', '2027年1月8日'))], TODAY);
  assert.deepEqual(names(inMonth(r, '2026-12')), []);
  assert.equal(inMonth(r, '2027-01')[0].source, '電子');
});
test('発売日の当日は発売済みになる', () => {
  const r = listReleases([work('A', 'manga', [], vol(1, '2026年12月29日'))], TODAY);
  assert.equal(r[0].released, true);
});
test('日にちが未定の本は月の最後に並べ、年しか分からない本は12月に入れない', () => {
  const r = listReleases([
    work('A', 'manga', [], vol(1, '2026年12月')), work('B', 'manga', [], vol(1, '2026年')), work('C', 'manga', [], vol(1, '2026年12月31日')),
  ], TODAY);
  assert.deepEqual(names(inMonth(r, '2026-12')), ['C1', 'A1']);
});
test('取り込み待ちの仮の行と、日付の無い巻は入れない', () => {
  const r = listReleases([work('A', 'wait', [1]), work('B', 'manga', [], vol(1, null))], TODAY);
  assert.deepEqual(r, []);
});
test('カレンダーは日曜から始まり、7日ずつに分ける', () => {
  const w = monthGrid('2027-01'); // 1月1日は金曜
  assert.deepEqual(w[0], [null, null, null, null, null, '2027-01-01', '2027-01-02']);
  assert.ok(w.every((x) => x.length === 7));
  assert.equal(w.flat().filter(Boolean).length, 31);
  assert.equal(monthGrid('2028-02').flat().filter(Boolean).length, 29);
});
test('月の移動は年をまたぐ', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2027-01', -1), '2026-12');
});
test('発売までの日数を数える', () => {
  assert.equal(daysUntil('2027-01-01', TODAY), 3);
});
