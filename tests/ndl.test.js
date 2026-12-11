import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseNdlXml, ndlDate } from '../js/lib/ndl.js';
import { groupWorks } from '../js/lib/series.js';

const item = ({ title, volume = '', issued, isbn, series = '', ndc = '' }) => `<item>
  <title>${title}</title>
  <link>https://ndlsearch.ndl.go.jp/books/R1-${isbn}</link>
  <dc:title>${title}</dc:title>
  ${volume ? `<dcndl:volume>${volume}</dcndl:volume>` : ''}
  ${series ? `<dcndl:seriesTitle>${series}</dcndl:seriesTitle>` : ''}
  <dcterms:issued>${issued}</dcterms:issued>
  <dc:identifier xsi:type="dcndl:ISBN">${isbn}</dc:identifier>
  ${ndc ? `<dc:subject xsi:type="dcndl:NDC10">${ndc}</dc:subject>` : ''}
</item>`;
const xml = (...items) => `<?xml version="1.0"?><rss><channel>${items.join('')}</channel></rss>`;
const today = '2026-12-11';

const sample = xml(
  item({ title: '転生したらスライムだった件', volume: '33', issued: '2026.10', isbn: '978-4-06-000033-0', series: 'シリウスKC', ndc: '726.1' }),
  item({ title: '転生したらスライムだった件', volume: '１２', issued: '２０１９．７', isbn: '978-4-06-000012-0', series: 'シリウスＫＣ', ndc: '726.1' }),
  item({ title: '転生したらスライムだった件（34）', issued: '2027-02-27', isbn: '9784065468029', series: 'シリウスKC' }),
  item({ title: '紙スタ付き　転生したらスライムだった件（34）　特装版', issued: '2027-02-27', isbn: '9784065470664', series: '講談社キャラクターズA' }),
  item({ title: '転生したらスライムだった件', volume: '23', issued: '2025.12', isbn: '978-4-86-000023-0', series: 'GC NOVELS', ndc: '913.6' }),
  item({ title: '転生したらスライムだった件', volume: '16[下]', issued: '2026.9', isbn: '978-4-8-500016-0', series: 'かなで文庫 ; ふ-1-45', ndc: '913.6' }),
  item({ title: '転生したらスライムだった件クレイマンREVENGE', volume: '9', issued: '2026.8', isbn: '978-4-06-900009-0', series: 'シリウスKC', ndc: '726.1' }),
  item({ title: '転生したらスライムだった件　クレイマンREVENGE（10）', issued: '2027-01-07', isbn: '9784065464342', series: 'シリウスKC' }),
  item({ title: '転生したらスライムだった件で学ぶことわざ100', issued: '2025.1', isbn: '978-4-1-000000-0', ndc: '814.4' }),
  item({ title: 'That time I got reincarnated as a slime.', volume: '10', issued: '2021', isbn: '978-1-0-000000-0' }),
  item({ title: 'A &amp; B', volume: '1', issued: '2020.1', isbn: '978-4-0-000000-1', series: 'ジャンプコミックス' }),
);

test('発売日の書き方をそろえる', () => {
  assert.equal(ndlDate('2027-02-27'), '2027年02月27日');
  assert.equal(ndlDate('2026.10'), '2026年10月');
  assert.equal(ndlDate('２０１９．７'), '2019年07月');
  assert.equal(ndlDate('[2017]'), '2017年');
  assert.equal(ndlDate(''), '');
});

test('国会図書館の返事を本の一覧に読み替える', () => {
  const items = parseNdlXml(sample);
  const v33 = items.find((i) => i.isbn === '9784060000330');
  assert.equal(v33.title, '転生したらスライムだった件 33');
  assert.equal(v33.salesDate, '2026年10月');
  assert.equal(v33.kind, 'manga');
  assert.equal(items.find((i) => i.isbn === '9784065468029').kind, 'manga');
  assert.equal(items.find((i) => i.isbn === '9784860000230').kind, 'novel');
  assert.equal(items.find((i) => i.title === 'A & B 1').kind, 'manga');
});

test('漫画でも小説でもない本と、外国語版は入れない', () => {
  const works = groupWorks(parseNdlXml(sample), today);
  assert.ok(!works.some((w) => w.title.includes('ことわざ')));
  assert.ok(!works.some((w) => w.title.startsWith('That time')));
});

test('漫画と小説に分かれ、発売前の34巻が次巻になる', () => {
  const works = groupWorks(parseNdlXml(sample), today);
  const manga = works.find((w) => w.kind === 'manga' && w.title === '転生したらスライムだった件');
  assert.deepEqual(manga.volumes.map((v) => v.no), [12, 33, 34]);
  assert.equal(manga.latest, 33);
  assert.equal(manga.next.no, 34);
  assert.equal(manga.next.salesDate.iso, '2027-02-27');
  const novel = works.find((w) => w.kind === 'novel' && w.title === '転生したらスライムだった件');
  assert.deepEqual(novel.volumes.map((v) => v.no), [23]);
});

test('特装版と、上・下に分けた版は入れない', () => {
  const manga = groupWorks(parseNdlXml(sample), today).find((w) => w.kind === 'manga' && w.title === '転生したらスライムだった件');
  assert.equal(manga.volumes.find((v) => v.no === 34).isbn, '9784065468029');
  const novel = groupWorks(parseNdlXml(sample), today).find((w) => w.kind === 'novel' && w.title === '転生したらスライムだった件');
  assert.ok(!novel.volumes.some((v) => v.no === 16));
});

test('空白の有る無しが違っても同じ作品にまとめる', () => {
  const works = groupWorks(parseNdlXml(sample), today).filter((w) => w.title.includes('クレイマン'));
  assert.equal(works.length, 1);
  assert.deepEqual(works[0].volumes.map((v) => v.no), [9, 10]);
});
