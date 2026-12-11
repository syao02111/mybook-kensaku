import { test } from 'node:test';
import assert from 'node:assert/strict';
import { googleThumb } from '../js/lib/cover.js';

test('Google Books の返事から表紙の画像を取り出し、https にする', () => {
  const json = { items: [{ volumeInfo: { imageLinks: { smallThumbnail: 'http://books.google.com/s.jpg', thumbnail: 'http://books.google.com/books/content?id=x&printsec=frontcover&img=1&zoom=1&edge=curl&source=gbs_api' } } }] };
  assert.equal(googleThumb(json), 'https://books.google.com/books/content?id=x&printsec=frontcover&img=1&zoom=1&source=gbs_api');
});
test('表紙が無ければ空', () => {
  assert.equal(googleThumb({ items: [{ volumeInfo: {} }] }), '');
  assert.equal(googleThumb({ totalItems: 0 }), '');
  assert.equal(googleThumb(null), '');
});
