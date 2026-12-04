import { afterEach, expect, test } from 'bun:test';
import { HttpNetworkError } from '@pkgs/http-client-shared-ts/http-network-error';
import { measureApiRequests } from '@pkgs/observability-root-client-ts/experience-requests';
import {
  createExperienceRecorder,
  installExperience,
} from '@pkgs/observability-root-shared-ts/experience-metrics';

const API = 'https://api.example';
const releases: (() => void)[] = [];
afterEach(() => {
  for (const release of releases.splice(0)) release();
});

function recorded(): string[] {
  const outcomes: string[] = [];
  releases.push(
    installExperience(
      createExperienceRecorder({
        os: 'desktop',
        now: () => 0,
        metric: (_value, dimensions) => {
          outcomes.push(dimensions['app.outcome'] ?? '');
          return true;
        },
      })
    )
  );
  return outcomes;
}

function answering(status: number) {
  return () => Promise.resolve(new Response(null, { status }));
}

test('answers and server failures from the app count; others do not', async () => {
  const outcomes = recorded();
  const online = { apiOrigin: API, online: () => true };
  await measureApiRequests(answering(204), online)(`${API}/api/query`);
  await measureApiRequests(answering(403), online)('/api/mutations');
  await measureApiRequests(answering(502), online)(`${API}/api/query`);
  await measureApiRequests(answering(500), online)('https://cdn.other/a.mp3');
  await measureApiRequests(
    answering(500),
    online
  )(`${API}/api/observability/v1/metrics`);
  expect(outcomes).toEqual(['good', 'good', 'bad']);
});

test('a request that never reached the app counts only while online', async () => {
  const outcomes = recorded();
  let online = true;
  const failing = measureApiRequests(
    () => Promise.reject(new HttpNetworkError('unreachable')),
    { apiOrigin: API, online: () => online }
  );
  await expect(failing(`${API}/api/query`)).rejects.toThrow('unreachable');
  online = false;
  await expect(failing(`${API}/api/query`)).rejects.toThrow('unreachable');
  const aborted = new AbortController();
  aborted.abort();
  online = true;
  await expect(
    failing(`${API}/api/query`, { signal: aborted.signal })
  ).rejects.toThrow('unreachable');
  expect(outcomes).toEqual(['bad']);
});
