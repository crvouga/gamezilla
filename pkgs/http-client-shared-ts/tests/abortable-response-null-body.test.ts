import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { trackAbortableResponse } from '@pkgs/http-client-shared-ts/abortable-response';
import { createHealthOriginAvailability } from '@pkgs/http-client-shared-ts/origin-availability';
import { createOriginAwareFetch } from '@pkgs/http-client-shared-ts/origin-aware-fetch';

function response204WithStreamBody(onCancel: () => void): Response {
  const response = new Response(null, { status: 204 });
  const body = new ReadableStream<Uint8Array>({
    cancel() {
      onCancel();
    },
  });
  Object.defineProperty(response, 'body', { value: body });
  return response;
}

test('trackAbortableResponse handles a 204 response whose runtime exposes a stream body', () => {
  let released = false;
  let cancelled = false;
  const controller = new AbortController();
  const response = response204WithStreamBody(() => {
    cancelled = true;
  });

  const tracked = trackAbortableResponse(response, controller.signal, () => {
    released = true;
  });

  expect(tracked).toBe(response);
  expect(tracked.status).toBe(204);
  expect(released).toBe(true);
  expect(cancelled).toBe(true);
});

test('a 204 telemetry response with a stream body does not flip origin availability offline', async () => {
  const { clock, timers } = createHarnessClock();
  const availability = createHealthOriginAvailability({
    healthUrl: 'https://api.example.test/api/health',
    fetch: async () => Response.json({ status: 'ok' }),
    timers,
    clock,
  });
  availability.noteSuccess();
  expect(availability.getSnapshot().phase).toBe('available');

  const trackedFetch = createOriginAwareFetch({
    availability,
    fetch: async () => {
      const controller = new AbortController();
      return trackAbortableResponse(
        response204WithStreamBody(() => undefined),
        controller.signal,
        () => undefined
      );
    },
  });

  const res = await trackedFetch(
    'https://api.example.test/api/observability/v1/logs',
    { method: 'POST' }
  );

  expect(res.status).toBe(204);
  expect(availability.getSnapshot().phase).toBe('available');
});
