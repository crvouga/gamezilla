import { expect, test } from 'bun:test';
import { signInWithGoogle } from '@libs/harness-ts/auth-actions';
import { openConformanceHarness as openHarness } from './conformance-world';
import { present } from './present-value';

// regression: game-history-inline-query-limit
test('the composed session queries remain available to a second signed-in player', async () => {
  await using s = await openHarness();
  await s.apply(signInWithGoogle, 'alice');
  await s.apply(signInWithGoogle, 'bob');
  const replies = await s.read(async (world) => {
    const env = await world.harness.client('bob');
    const token = await present(
      world.actors.get('bob'),
      "world.actors.get('bob')"
    ).sessionToken();
    const device = await present(
      world.actors.get('bob'),
      "world.actors.get('bob')"
    ).deviceId();
    return Promise.all(
      world.harness.composition.app.sessionQueries.map(async (name) => {
        const response = await env.server(`${env.serverUrl}/api/query`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${token}`,
            'x-anon-id': present(device, 'device'),
            'x-sync-protocol': '4',
          },
          body: JSON.stringify({ queries: [{ name, params: {} }] }),
        });
        return { name, status: response.status, body: await response.text() };
      })
    );
  });
  expect(replies.filter((r) => r.status !== 200)).toEqual([]);
}, 120_000);
