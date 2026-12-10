import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kindOf } from '../js/lib/kind.js';
import { groupWorks } from '../js/lib/series.js';

const item = (title, genre, salesDate, extra = {}) => ({
  title, booksGenreId: genre, salesDate, largeImageUrl: `https://img/${title}`, itemUrl: 'u', isbn: title, ...extra,
});

test('ジャンル番号で漫画と小説を見分ける', () => {
  assert.equal(kindOf({ booksGenreId: '001001006' }), 'manga');
  assert.equal(kindOf({ booksGenreId: '001017005' }), 'novel');
  assert.equal(kindOf({ booksGenreId: '001004008' }), 'novel');
  assert.equal(kindOf({ booksGenreId: '001001006/001017005' }), 'manga');
  assert.equal(kindOf({ booksGenreId: '001005' }), null);
});
test('size だけでも見分ける', () => {
  assert.equal(kindOf({ size: 'コミック' }), 'manga');
  assert.equal(kindOf({ size: '文庫' }), 'novel');
});

const today = '2026-12-10';
const items = [
  item('転生したらスライムだった件（1）', '001001', '2015年10月09日'),
  item('転生したらスライムだった件（27）', '001001', '2026年09月09日'),
  item('転生したらスライムだった件（28）', '001001', '2027年03月09日'),
  item('転生したらスライムだった件 1', '001017', '2014年05月30日'),
  item('転生したらスライムだった件 22', '001017', '2026年08月28日'),
  item('転生したらスライムだった件【分冊版】（120）', '001001', '2026年01月01日'),
];

test('漫画と小説は別の作品に分かれる', () => {
  const works = groupWorks(items, today);
  assert.equal(works.length, 2);
  const manga = works.find((w) => w.kind === 'manga');
  const novel = works.find((w) => w.kind === 'novel');
  assert.equal(manga.title, '転生したらスライムだった件');
  assert.deepEqual(manga.volumes.map((v) => v.no), [1, 27, 28]);
  assert.deepEqual(novel.volumes.map((v) => v.no), [1, 22]);
});
test('発売前の巻が次巻、発売済みの最大が最新刊になる', () => {
  const manga = groupWorks(items, today).find((w) => w.kind === 'manga');
  assert.equal(manga.latest, 27);
  assert.equal(manga.next.no, 28);
  assert.equal(manga.next.salesDate.iso, '2027-03-09');
  const novel = groupWorks(items, today).find((w) => w.kind === 'novel');
  assert.equal(novel.next, null);
});
test('分冊版は除かれる', () => {
  const manga = groupWorks(items, today).find((w) => w.kind === 'manga');
  assert.ok(!manga.volumes.some((v) => v.no === 120));
});
test('巻番号が無い本は1巻として扱う', () => {
  const [w] = groupWorks([item('ある短編集', '001001', '2020年01月01日')], today);
  assert.deepEqual(w.volumes.map((v) => v.no), [1]);
});
test('前に取った巻と新しく取った巻を合わせる', async () => {
  const { mergeWork } = await import('../js/lib/series.js');
  const old = groupWorks([item('A（1）', '001001', '2020年01月01日'), item('A（2）', '001001', '2026年12月20日')], '2026-12-01')[0];
  const fresh = groupWorks([item('A（2）', '001001', '2026年12月20日'), item('A（3）', '001001', '2027年03月01日')], today)[0];
  const w = mergeWork(old, fresh, today);
  assert.deepEqual(w.volumes.map((v) => v.no), [1, 2, 3]);
  assert.equal(w.latest, 1);
  assert.equal(w.next.no, 2);
});
test('同じ巻が重なったら表紙のある方を残す', () => {
  const [w] = groupWorks([
    item('A（1）', '001001', '2020年01月01日', { largeImageUrl: '' }),
    item('A（1）', '001001', '2020年01月01日', { largeImageUrl: 'https://x/a.jpg' }),
  ], today);
  assert.equal(w.volumes.length, 1);
  assert.equal(w.volumes[0].cover, 'https://x/a.jpg');
});
