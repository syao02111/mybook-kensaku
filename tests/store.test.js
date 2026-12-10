import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, nextToBuy } from '../js/lib/store.js';

function memory(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m };
}
const vol = (no, released = true) => ({ no, released, title: `A(${no})`, cover: '', salesDate: null });
const work = { key: 'manga:A', title: 'A', kind: 'manga', volumes: [vol(1), vol(2), vol(3), vol(4, false)], latest: 3, next: vol(4, false) };

test('壊れた記録は初期の状態に戻し、中身を退避する', () => {
  const s = memory({ mybook_v1: '{壊れている' });
  const store = createStore(s);
  assert.deepEqual(store.listWorks(), []);
  assert.equal(s.getItem('mybook_broken'), '{壊れている');
});
test('作品を入れて、持っている巻を切り替える', () => {
  const store = createStore(memory());
  store.saveWork(work);
  store.toggleOwned('manga:A', 2);
  assert.deepEqual(store.getWork('manga:A').owned, [2]);
  store.toggleOwned('manga:A', 2);
  assert.deepEqual(store.getWork('manga:A').owned, []);
});
test('作品の情報を入れ直しても、持っている巻は残る', () => {
  const store = createStore(memory());
  store.saveWork(work);
  store.setOwned('manga:A', [1]);
  store.saveWork({ ...work, latest: 4 });
  assert.deepEqual(store.getWork('manga:A').owned, [1]);
  assert.equal(store.getWork('manga:A').latest, 4);
});
test('◯巻まで持っている', () => {
  const store = createStore(memory());
  store.saveWork(work);
  store.setOwned('manga:A', [5]);
  store.ownedUpTo('manga:A', 3);
  assert.deepEqual(store.getWork('manga:A').owned, [1, 2, 3, 5]);
});
test('漫画と小説を別々に数える', () => {
  const store = createStore(memory());
  store.saveWork(work);
  store.saveWork({ ...work, key: 'novel:A', kind: 'novel' });
  store.ownedUpTo('manga:A', 3);
  store.ownedUpTo('novel:A', 1);
  assert.deepEqual(store.totals(), { manga: 3, novel: 1 });
});
test('書き出して読み込むと元に戻る', () => {
  const a = createStore(memory());
  a.saveWork(work);
  a.ownedUpTo('manga:A', 2);
  const text = a.exportJSON();
  const b = createStore(memory());
  b.importJSON(text);
  assert.deepEqual(b.getWork('manga:A').owned, [1, 2]);
});
test('おかしなファイルの読み込みは断る', () => {
  const store = createStore(memory());
  assert.throws(() => store.importJSON('{"hello":1}'));
});
test('次に買う巻は、発売済みで持っていない一番若い巻', () => {
  assert.equal(nextToBuy(work, [1, 3]), 2);
  assert.equal(nextToBuy(work, [1, 2, 3]), null);
});
