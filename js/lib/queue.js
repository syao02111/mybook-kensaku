// 楽天への問い合わせを順番待ちにして、間をあけて1つずつ行う

const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createQueue({ intervalMs, now = Date.now, sleep = realSleep }) {
  let chain = Promise.resolve();
  let lastStart = -Infinity;
  return {
    add(fn) {
      const run = chain.then(async () => {
        const wait = lastStart + intervalMs - now();
        if (wait > 0) await sleep(wait);
        lastStart = now();
        return fn();
      });
      chain = run.catch(() => {});
      return run;
    },
  };
}
