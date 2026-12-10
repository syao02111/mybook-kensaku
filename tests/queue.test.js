import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createQueue } from '../js/lib/queue.js';

function fakeClock() {
  let t = 0;
  return { now: () => t, sleep: async (ms) => { t += ms; } };
}

test('順番に実行し、前の実行から間をあける', async () => {
  const clock = fakeClock();
  const q = createQueue({ intervalMs: 1100, ...clock });
  const starts = [];
  const job = (v) => async () => { starts.push(clock.now()); return v; };
  const results = await Promise.all([q.add(job('a')), q.add(job('b')), q.add(job('c'))]);
  assert.deepEqual(results, ['a', 'b', 'c']);
  assert.deepEqual(starts, [0, 1100, 2200]);
});
test('途中で失敗しても、次の仕事は進む', async () => {
  const q = createQueue({ intervalMs: 10, ...fakeClock() });
  const bad = q.add(async () => { throw new Error('x'); });
  const good = q.add(async () => 'ok');
  await assert.rejects(bad);
  assert.equal(await good, 'ok');
});
