import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWakeKeeper } from '../js/lib/wake.js';

function fakeNav() {
  const log = [];
  return {
    log,
    wakeLock: {
      request: async (type) => {
        log.push(`request:${type}`);
        const s = { released: false, release: async () => { s.released = true; log.push('release'); } };
        return s;
      },
    },
  };
}

test('取り込み中は画面が消えないように頼み、終わったら外す', async () => {
  const nav = fakeNav();
  const w = createWakeKeeper(nav);
  await w.hold();
  await w.let();
  assert.deepEqual(nav.log, ['request:screen', 'release']);
});

test('画面に戻った時、持っている間だけもう一度頼む', async () => {
  const nav = fakeNav();
  const w = createWakeKeeper(nav);
  await w.again();               // まだ持っていない → 何もしない
  await w.hold();
  await w.again();               // 持っている → 頼み直す
  await w.let();
  await w.again();               // 外した後 → 何もしない
  assert.deepEqual(nav.log, ['request:screen', 'request:screen', 'release']);
});

test('この仕組みが無い端末や、断られた時もエラーにしない', async () => {
  await createWakeKeeper({}).hold();
  const nav = { wakeLock: { request: async () => { throw new Error('NotAllowed'); } } };
  const w = createWakeKeeper(nav);
  await w.hold();
  await w.let();
});
