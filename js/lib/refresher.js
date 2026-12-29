// 新刊の確認：待ち行列（refreshQueue）を、止まらずに最後まで進める
import { mergeWork } from './series.js';
import { RETRY, DEFAULT_WAITS } from './importer.js';

/** @returns {Promise<number>} 情報を取れなかった作品の数 */
export async function runRefreshQueue({ store, refresh, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), waits = DEFAULT_WAITS, onProgress = () => {} }) {
  let fails = 0;
  let failed = 0;
  for (;;) {
    const queue = store.getSetting('refreshQueue', []);
    if (!queue.length) return failed;
    const key = queue[0];
    const w = store.getWork(key);
    if (w) {
      try {
        const fresh = await refresh(w);
        if (store.hasWork(key)) store.saveWork(fresh); // 待つ間に外された作品は戻さない
      } catch (err) {
        const msg = err?.message ?? '';
        if (/鍵/.test(msg)) throw err;
        if (RETRY.test(msg)) {
          const ms = waits[Math.min(fails++, waits.length - 1)];
          onProgress({ left: queue.length, waitingMs: ms });
          await sleep(ms);
          continue;
        }
        failed++;
      }
    }
    fails = 0;
    const rest = store.getSetting('refreshQueue', []).filter((k) => k !== key);
    store.setSetting('refreshQueue', rest);
    onProgress({ left: rest.length });
  }
}

/** 発売日を過ぎた巻を発売済みに切り替える。変わった作品があれば true */
export function rollForward(store, today) {
  let changed = false;
  for (const w of store.listWorks()) {
    if (w.kind === 'wait') continue;
    const n = mergeWork(w, w, today);
    if (n.latest === w.latest && (n.next?.no ?? null) === (w.next?.no ?? null)) continue;
    store.saveWork(n);
    changed = true;
  }
  return changed;
}
