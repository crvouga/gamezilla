import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { withSlowReadProbe } from '@pkgs/ui-testing-bun-webview-server-ts/slow-read-probe';

test('a stalled renderer read probes once and retains its own verdict', async () => {
  const time = createHarnessClock();
  const result = Promise.withResolvers<boolean>();
  let probes = 0;
  const read = withSlowReadProbe(
    () => result.promise,
    () => {
      probes++;
      return Promise.resolve();
    },
    time.timers
  );
  const pending = read('visible');
  time.clock.advance(4_999);
  expect(probes).toBe(0);
  time.clock.advance(10_000);
  expect(probes).toBe(1);
  result.resolve(false);
  expect(await pending).toBe(false);
});

test('a completed renderer read cancels its probe', async () => {
  const time = createHarnessClock();
  let probes = 0;
  const read = withSlowReadProbe(
    () => Promise.resolve(true),
    () => {
      probes++;
      return Promise.resolve();
    },
    time.timers
  );
  expect(await read('visible')).toBe(true);
  time.clock.advance(10_000);
  expect(probes).toBe(0);
});
