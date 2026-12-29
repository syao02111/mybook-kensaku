// 本棚の取り込み：端末に残した「待ち行列」を、止まらずに最後まで進める
// 混み合い・通信切れの時は待ってやり直す。アプリを開き直しても行列は残るので続きから進む。

import { compactTitle } from './series.js';

export const RETRY = /混み合って|インターネット/;
export const DEFAULT_WAITS = [60_000, 120_000, 300_000, 600_000];

/** 本の情報を取る前に本棚へ置く「仮の行」の鍵 */
export const placeholderKey = (title) => `wait:${compactTitle(title)}`;

/** 待ち行列に足し、仮の行を本棚に置く（押したらすぐ本棚に出る） */
export function enqueueImport(store, entries) {
  const queue = store.getSetting('importQueue', []).map((x) => ({ ...x }));
  for (const e of entries) {
    const same = queue.find((x) => x.title === e.title);
    if (same) same.volumes = [...new Set([...same.volumes, ...e.volumes])].sort((a, b) => a - b);
    else queue.push({ title: e.title, volumes: [...e.volumes] });
    const key = placeholderKey(e.title);
    if (!store.hasWork(key)) store.saveWork({ key, kind: 'wait', title: e.title, volumes: [] });
    store.setOwned(key, [...store.getWork(key).owned, ...e.volumes]);
  }
  store.setSetting('importQueue', queue);
}

/**
 * @param {{store: any, find: (title: string, maxOwned: number) => Promise<any>,
 *   sleep?: (ms: number) => Promise<void>, waits?: number[],
 *   onProgress?: (p: {left: number, waitingMs?: number}) => void}} o
 */
export async function runImportQueue({ store, find, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), waits = DEFAULT_WAITS, onProgress = () => {} }) {
  let fails = 0;
  for (;;) {
    const queue = store.getSetting('importQueue', []);
    if (!queue.length) return;
    const e = queue[0];
    let found = null;
    try {
      found = await find(e.title, Math.max(...e.volumes));
    } catch (err) {
      if (RETRY.test(err?.message ?? '')) {
        const ms = waits[Math.min(fails, waits.length - 1)];
        fails++;
        onProgress({ left: queue.length, waitingMs: ms });
        await sleep(ms);
        continue;
      }
    }
    fails = 0;
    const pkey = placeholderKey(e.title);
    const held = store.getWork(pkey)?.owned ?? [];
    if (found) {
      if (!store.hasWork(found.key)) store.saveWork(found);
      store.setOwned(found.key, [...(store.getWork(found.key).owned ?? []), ...held, ...e.volumes]);
      if (store.hasWork(pkey)) store.removeWork(pkey);
    } else {
      store.setSetting('importNotFound', [...store.getSetting('importNotFound', []), e.title]);
      if (store.hasWork(pkey)) store.saveWork({ ...store.getWork(pkey), notFound: true });
    }
    const rest = store.getSetting('importQueue', []).filter((x) => x.title !== e.title);
    store.setSetting('importQueue', rest);
    onProgress({ left: rest.length });
  }
}
