// 取り込み中に、画面が自動で消えないようにする（Screen Wake Lock）
// iPhone ではホーム画面に戻ると止まる決まりなので、それは避けられない。画面を開いたまま置いておけば最後まで進む。

/** @param {{wakeLock?: {request: (type: string) => Promise<{release: () => Promise<void>}>}}} nav */
export function createWakeKeeper(nav) {
  let want = false;
  let lock = null;
  async function ask() {
    try { lock = await nav.wakeLock?.request('screen') ?? null; } catch { lock = null; }
  }
  return {
    async hold() { want = true; await ask(); },
    /** 画面に戻った時に呼ぶ（裏に回ると外れてしまうため） */
    async again() { if (want) await ask(); },
    async let() {
      want = false;
      const l = lock; lock = null;
      try { await l?.release(); } catch { /* 外れていても困らない */ }
    },
  };
}
