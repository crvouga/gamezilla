import { expect, test } from 'bun:test';
import type { ClientEnv } from '@libs/app-env-client-ts/client-env';
import { bootBrowserObservability } from '@libs/app-root-client-ts/boot-browser-observability';

// regression: observability-sdk-in-startup-chunk
test('booting observability names the session at once and leaves the telemetry SDK to the caller to start', () => {
  const ids: string[] = [];
  const starts: (() => void)[] = [];
  const env = {
    createId: () => {
      ids.push(`id-${String(ids.length)}`);
      return ids.at(-1);
    },
  } as unknown as ClientEnv;
  bootBrowserObservability({
    env,
    offline: undefined as never,
    timeOriginMs: 0,
    monotonicNow: () => 0,
    startWhen: (start) => starts.push(start),
  });
  expect(ids).toEqual(['id-0']);
  expect(starts).toHaveLength(1);
  expect((window as unknown as { __obs: () => string }).__obs()).toContain(
    'session.id=id-0'
  );
});
