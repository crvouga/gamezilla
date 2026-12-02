import { afterEach, expect, test } from 'bun:test';
import { metrics } from '@opentelemetry/api';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { installSyncPerformance } from '@pkgs/observability-root-shared-ts/metric-contract';
import { createSyncHttpClient } from '@pkgs/sync-engine-client-ts/sync-http-client';
import { recordingMeterProvider } from './recording-meter';

afterEach(() => metrics.disable());
const mutation = {
  id: 'write',
  name: 'save',
  args: '{}',
  clientId: 'client',
  seq: 1,
  createdAt: '2026-10-30T00:00:00.000Z',
  originTraceparent: null,
};
const applied = { mutationId: 'write', status: 'applied' };
const valid = { ok: true, serverTimeMs: 1, ackSeq: 1, verdicts: [applied] };

for (const [body, outcome] of [
  [null, 'bad'],
  [{}, 'bad'],
  [{ ...valid, verdicts: [] }, 'bad'],
  [{ ...valid, verdicts: [applied, applied] }, 'bad'],
  [{ ...valid, verdicts: [{ mutationId: 'other', status: 'applied' }] }, 'bad'],
  [valid, 'good'],
  [
    {
      ...valid,
      verdicts: [
        {
          mutationId: 'write',
          status: 'rejected',
          code: 'DENIED',
          message: 'Not allowed',
        },
      ],
    },
    'good',
  ],
] as const) {
  test(`HTTP timing classifies ${JSON.stringify(body)} without changing the response`, async () => {
    const outcomes: string[] = [];
    metrics.setGlobalMeterProvider(
      recordingMeterProvider((name, attrs) => {
        if (name === 'sync.work.target')
          outcomes.push(present(attrs['app.outcome'], "attrs['app.outcome']"));
      })
    );
    const { clock, timers } = createHarnessClock({ startMs: 0 });
    const stop = installSyncPerformance(clock.now);
    const client = createSyncHttpClient({
      getBaseUrl: () => 'https://sync.test',
      fetchFn: async () => Response.json(body),
      auth: {
        getAccountId: () => null,
        getDeviceId: () => 'client',
        getSessionToken: () => null,
      },
      now: clock.now,
      timers,
    });
    try {
      const received: unknown = await client.postMutations([mutation]);
      expect(received).toEqual(body);
      expect(outcomes).toEqual([outcome, outcome, outcome]);
    } finally {
      stop();
    }
  });
}
