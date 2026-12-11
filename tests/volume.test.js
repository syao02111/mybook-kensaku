import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseVolume, baseTitle } from '../js/lib/volume.js';

test('括弧の巻番号を読む', () => {
  assert.equal(parseVolume('転生したらスライムだった件（27）'), 27);
  assert.equal(parseVolume('転生したらスライムだった件(3)'), 3);
});
test('全角数字と「巻」を読む', () => {
  assert.equal(parseVolume('転生したらスライムだった件 ２巻'), 2);
  assert.equal(parseVolume('第3巻 なにか'), 3);
});
test('題名の終わりの数字を読む', () => {
  assert.equal(parseVolume('本好きの下剋上 第三部「領主の養女1」'), 1);
  assert.equal(parseVolume('ダンジョン飯 14'), 14);
});
test('レーベルの括弧は巻番号として読まない', () => {
  assert.equal(parseVolume('転生したらスライムだった件（27） （シリウスKC）'), 27);
});
test('8.5巻のような巻番号と、丸数字を読む', () => {
  assert.equal(parseVolume('転生したらスライムだった件 : 公式設定資料集 8.5'), 8.5);
  assert.equal(parseVolume('とある時空の物語⑰'), 17);
  assert.equal(baseTitle('とある時空の物語⑰'), 'とある時空の物語');
});
test('巻番号が無ければ null', () => {
  assert.equal(parseVolume('ある短編集'), null);
});
test('元の題名を取り出す', () => {
  assert.equal(baseTitle('転生したらスライムだった件（27）'), '転生したらスライムだった件');
  assert.equal(baseTitle('転生したらスライムだった件（27） （シリウスKC）'), '転生したらスライムだった件');
  assert.equal(baseTitle('転生したらスライムだった件 ２巻'), '転生したらスライムだった件');
  assert.equal(baseTitle('ダンジョン飯 14'), 'ダンジョン飯');
});
