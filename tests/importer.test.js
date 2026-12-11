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

test('取り込みを始めると、本の情報を取る前に仮の行が本棚に入る', async () => {
  const { enqueueImport, placeholderKey } = await import('../js/lib/importer.js');
  const store = createStore(memStorage());
  enqueueImport(store, [{ title: '薬屋のひとりごと', volumes: [1, 2] }]);
  const p = store.getWork(placeholderKey('薬屋のひとりごと'));
  assert.equal(p.kind, 'wait');
  assert.deepEqual(p.owned, [1, 2]);
  assert.deepEqual(store.getSetting('importQueue', []), [{ title: '薬屋のひとりごと', volumes: [1, 2] }]);
});

test('何回かに分けて貼っても、待ち行列と仮の行に巻を足していく', async () => {
  const { enqueueImport, placeholderKey } = await import('../js/lib/importer.js');
  const store = createStore(memStorage());
  enqueueImport(store, [{ title: 'A', volumes: [1] }]);
  enqueueImport(store, [{ title: 'A', volumes: [2] }, { title: 'B', volumes: [1] }]);
  assert.deepEqual(store.getSetting('importQueue', []), [{ title: 'A', volumes: [1, 2] }, { title: 'B', volumes: [1] }]);
  assert.deepEqual(store.getWork(placeholderKey('A')).owned, [1, 2]);
});

test('本の情報が取れたら、仮の行を本物の作品に入れ替える', async () => {
  const { enqueueImport, placeholderKey } = await import('../js/lib/importer.js');
  const store = createStore(memStorage());
  enqueueImport(store, [{ title: 'A', volumes: [1, 2] }]);
  await runImportQueue({ store, find: async (t) => work(t), sleep: async () => {} });
  assert.equal(store.hasWork(placeholderKey('A')), false);
  assert.deepEqual(store.getWork('manga:A').owned, [1, 2]);
});

test('見つからなかった作品は、仮の行に印を付けて巻の記録を残す', async () => {
  const { enqueueImport, placeholderKey } = await import('../js/lib/importer.js');
  const store = createStore(memStorage());
  enqueueImport(store, [{ title: 'X', volumes: [3] }]);
  await runImportQueue({ store, find: async () => null, sleep: async () => {} });
  const p = store.getWork(placeholderKey('X'));
  assert.equal(p.notFound, true);
  assert.deepEqual(p.owned, [3]);
});

test('仮の行は漫画・小説の冊数に数えない', async () => {
  const { enqueueImport } = await import('../js/lib/importer.js');
  const store = createStore(memStorage());
  enqueueImport(store, [{ title: 'A', volumes: [1, 2] }]);
  assert.deepEqual(store.totals(), { manga: 0, novel: 0, wait: 2 });
});
