import { test } from 'node:test';
import assert from 'node:assert/strict';
import { attachEbookDates, bigCover, effectiveDate } from '../js/lib/ebook.js';
import { groupWorks } from '../js/lib/series.js';

const today = '2026-12-10';
const paper = groupWorks([
  { title: 'A（1）', booksGenreId: '001001', salesDate: '2020年01月10日' },
  { title: 'A（2）', booksGenreId: '001001', salesDate: '2027年01月10日' },
], today)[0];

test('電子版の発売日を、巻番号で突き合わせて入れる', () => {
  const w = attachEbookDates(paper, [
    { title: 'A（1）', salesDate: '2020年02月01日', koboGenreId: '101904' },
    { title: 'A（2）', salesDate: '2027年02月01日', koboGenreId: '101904' },
    { title: 'Bという別作品（1）', salesDate: '2019年01月01日', koboGenreId: '101904' },
  ], today);
  assert.equal(w.volumes[0].ebookDate.iso, '2020-02-01');
  assert.equal(w.volumes[1].ebookDate.iso, '2027-02-01');
});
test('同じ題名でも、漫画の電子版の日付を小説に入れない', () => {
  const novel = groupWorks([{ title: 'A 1', booksGenreId: '001017', salesDate: '2020年01月10日' }], today)[0];
  const w = attachEbookDates(novel, [
    { title: 'A 1', salesDate: '2020年01月20日', koboGenreId: '101943' },
    { title: 'A（1）', salesDate: '2027年05月01日', koboGenreId: '101904' },
  ], today);
  assert.equal(w.volumes[0].ebookDate.iso, '2020-01-20');
  assert.equal(w.latest, 1);
});
test('漫画か小説か分からない電子版は使わない', () => {
  const w = attachEbookDates(paper, [{ title: 'A（1）', salesDate: '2030年01月01日' }], today);
  assert.equal(w.volumes[0].ebookDate, null);
});
test('使う日付は電子を先に、無ければ紙', () => {
  const v = { salesDate: { iso: '2027-01-10' }, ebookDate: null };
  assert.equal(effectiveDate(v).iso, '2027-01-10');
  assert.equal(effectiveDate(v).source, '紙');
  assert.equal(effectiveDate({ ...v, ebookDate: { iso: '2027-02-01' } }).source, '電子');
});
test('電子の発売日がまだ先なら、新刊はまだ出ていない扱い', () => {
  const w = attachEbookDates(
    groupWorks([{ title: 'A（1）', booksGenreId: '001001', salesDate: '2026年12月01日' }], today)[0],
    [{ title: 'A（1）', salesDate: '2026年12月20日', koboGenreId: '101904' }], today);
  assert.equal(w.latest, null);
  assert.equal(w.next.no, 1);
});
test('表紙を大きい画像にする', () => {
  assert.equal(bigCover('https://thumbnail.image.rakuten.co.jp/a.jpg?_ex=200x200'), 'https://thumbnail.image.rakuten.co.jp/a.jpg?_ex=400x400');
  assert.equal(bigCover(''), '');
});
