import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../js/lib/store.js';
import { runImportQueue } from '../js/lib/importer.js';

function memStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}
const work = (title) => ({ key: `manga:${title}`, kind: 'manga', title, volumes: [{ no: 1 }, { no: 2 }, { no: 3 }] });

test('混み合っている時は止まらずに待ってやり直し、最後まで終える', async () => {
  const store = createStore(memStorage());
  store.setSetting('importQueue', [{ title: 'A', volumes: [1, 2] }, { title: 'B', volumes: [3] }]);
  let calls = 0;
  const find = async (t) => {
    calls++;
    if (calls === 2) throw new Error('国会図書館が混み合っています。');
    return work(t);
  };
  const waits = [];
  await runImportQueue({ store, find, sleep: async (ms) => { waits.push(ms); }, waits: [1000, 2000] });
  assert.deepEqual(store.getSetting('importQueue', []), []);
  assert.deepEqual(store.getWork('manga:A').owned, [1, 2]);
  assert.deepEqual(store.getWork('manga:B').owned, [3]);
  assert.deepEqual(waits, [1000]);
});

test('通信が切れた時も待ってやり直す', async () => {
  const store = createStore(memStorage());
  store.setSetting('importQueue', [{ title: 'A', volumes: [1] }]);
  let calls = 0;
  const find = async (t) => { if (++calls < 3) throw new Error('インターネットにつながりません'); return work(t); };
  const waits = [];
  await runImportQueue({ store, find, sleep: async (ms) => { waits.push(ms); }, waits: [1000, 2000] });
  assert.deepEqual(waits, [1000, 2000]);
  assert.deepEqual(store.getWork('manga:A').owned, [1]);
});

test('見つからない作品と、予想外のエラーの作品は記録して先へ進む', async () => {
  const store = createStore(memStorage());
  store.setSetting('importQueue', [{ title: 'X', volumes: [1] }, { title: 'Y', volumes: [1] }, { title: 'A', volumes: [1] }]);
  const find = async (t) => {
    if (t === 'X') return null;
    if (t === 'Y') throw new Error('国会図書館からエラーが返りました（500）');
    return work(t);
  };
  await runImportQueue({ store, find, sleep: async () => {} });
  assert.deepEqual(store.getSetting('importNotFound', []), ['X', 'Y']);
  assert.ok(store.hasWork('manga:A'));
  assert.deepEqual(store.getSetting('importQueue', []), []);
});

test('もう持っている作品は、巻を足すだけで記録を消さない', async () => {
  const store = createStore(memStorage());
  store.saveWork(work('A'));
  store.setOwned('manga:A', [1]);
  store.setSetting('importQueue', [{ title: 'A', volumes: [2] }]);
  await runImportQueue({ store, find: async (t) => work(t), sleep: async () => {} });
  assert.deepEqual(store.getWork('manga:A').owned, [1, 2]);
});

test('進み具合を知らせる', async () => {
  const store = createStore(memStorage());
  store.setSetting('importQueue', [{ title: 'A', volumes: [1] }, { title: 'B', volumes: [1] }]);
  const seen = [];
  await runImportQueue({ store, find: async (t) => work(t), sleep: async () => {}, onProgress: (p) => seen.push(p.left) });
  assert.deepEqual(seen, [1, 0]);
});
