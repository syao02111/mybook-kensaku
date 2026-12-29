import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../js/lib/store.js';
import { runRefreshQueue, rollForward } from '../js/lib/refresher.js';
import { parseSalesDate } from '../js/lib/date.js';

function memStorage() {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
}
const work = (t) => ({ key: `manga:${t}`, kind: 'manga', title: t, volumes: [], latest: 1, next: null });
function setup(...titles) {
  const store = createStore(memStorage());
  for (const t of titles) store.saveWork(work(t));
  store.setSetting('refreshQueue', titles.map((t) => `manga:${t}`));
  return store;
}

test('混雑や通信切れでは止まらず、待ってやり直す', async () => {
  const store = setup('A', 'B');
  let n = 0;
  const waits = [];
  const refresh = async (w) => {
    n++;
    if (n === 1) throw new Error('国会図書館が混み合っています');
    if (n === 2) throw new Error('インターネットにつながりません');
    return { ...w, latest: 9 };
  };
  const failed = await runRefreshQueue({ store, refresh, sleep: async (ms) => { waits.push(ms); }, waits: [10, 20] });
  assert.equal(failed, 0);
  assert.deepEqual(waits, [10, 20]);
  assert.equal(store.getWork('manga:A').latest, 9);
  assert.equal(store.getWork('manga:B').latest, 9);
  assert.deepEqual(store.getSetting('refreshQueue'), []);
});
test('ほかのエラーの作品は数えて先へ進み、記録は残す', async () => {
  const store = setup('A', 'B');
  const refresh = async (w) => { if (w.title === 'A') throw new Error('500'); return { ...w, latest: 9 }; };
  assert.equal(await runRefreshQueue({ store, refresh, sleep: async () => {} }), 1);
  assert.equal(store.getWork('manga:A').latest, 1);
  assert.equal(store.getWork('manga:B').latest, 9);
});
test('待っている間に本棚から外した作品は、戻さずに飛ばす', async () => {
  const store = setup('A');
  const refresh = async (w) => { store.removeWork(w.key); return w; };
  await runRefreshQueue({ store, refresh, sleep: async () => {} });
  assert.equal(store.hasWork('manga:A'), false);
});
test('発売日を過ぎた次巻を発売済みに切り替え、持っている巻は残す', () => {
  const store = createStore(memStorage());
  const v = (no, s, released) => ({ no, salesDate: parseSalesDate(s), ebookDate: null, released, cover: '' });
  const vols = [v(1, '2026年1月1日', true), v(2, '2026年12月28日', false), v(3, '2027年2月1日', false)];
  store.saveWork({ ...work('A'), volumes: vols, latest: 1, next: vols[1] });
  store.setOwned('manga:A', [1]);
  assert.equal(rollForward(store, '2026-12-29'), true);
  const w = store.getWork('manga:A');
  assert.deepEqual([w.latest, w.next.no, w.owned], [2, 3, [1]]);
  assert.equal(rollForward(store, '2026-12-29'), false);
});
