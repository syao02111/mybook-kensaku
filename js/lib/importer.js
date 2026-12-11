// 本棚の取り込み：端末に残した「待ち行列」を、止まらずに最後まで進める
// 混み合い・通信切れの時は待ってやり直す。アプリを開き直しても行列は残るので続きから進む。

const RETRY = /混み合って|インターネット/;
const DEFAULT_WAITS = [60_000, 120_000, 300_000, 600_000];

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
    if (found) {
      if (!store.hasWork(found.key)) store.saveWork(found);
      store.setOwned(found.key, [...(store.getWork(found.key).owned ?? []), ...e.volumes]);
    } else {
      store.setSetting('importNotFound', [...store.getSetting('importNotFound', []), e.title]);
    }
    const rest = store.getSetting('importQueue', []).filter((x) => x.title !== e.title);
    store.setSetting('importQueue', rest);
    onProgress({ left: rest.length });
  }
}
