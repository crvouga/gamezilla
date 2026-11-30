// @io-wall-ok — live health: this environment's live-update hub.
/** `specs/spaces/live-updates.feature`. */

import { expect } from 'bun:test';
import { parseClientConfigRows } from '@libs/app-config-shared-ts/parse-client-config';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import { awaitApiAnswered, liveRows } from './client-config.steps';
import { eventually, Then, WARMUP_MS } from './define';
import type { LiveWorld } from './live-world';
import { wallWait } from './wall-wait';

const RETRY_MS = 5_000;

/** A device id no session belongs to: the shape the gateway expects. */
const UNKNOWN_DEVICE = '00000000-0000-4000-8000-000000000000';

/**
 * Credentials anyone could try: the stock passwords of brokers, and every
 * value the retired local broker committed to git.
 */
const WELL_KNOWN_PASSWORDS = [
  'public',
  'public12',
  'admin',
  'stack',
  'pubsub-test',
  'pubsub-test-secret',
  'local-emqx-jwt-secret-change-me',
];

function hubUrl(w: LiveWorld, path = ''): string {
  return `${w.origins.api}/api/pubsub${path}`;
}

async function statusOf(http: HttpClient, url: string): Promise<number> {
  try {
    const res = await http.fetch(url);
    await res.body?.cancel();
    return res.status;
  } catch {
    return 0;
  }
}

async function eventualStatus(
  w: LiveWorld,
  url: string,
  wanted: number
): Promise<number> {
  let last = 0;
  await eventually(
    async () => {
      last = await statusOf(w.http, url);
      return last === wanted;
    },
    { maxWaitMs: WARMUP_MS, retryMs: RETRY_MS, ...wallWait }
  );
  return last;
}

/** The live-update socket is served by this deployment, and asks who is there. */
Then('what happens in a space can reach everyone in it', async (w) => {
  expect(await eventualStatus(w, hubUrl(w), 401)).toBe(401);
});

/** The server hands a message to the hub, which accepts it. */
Then('the app can pass on what happens in a space', async (w) => {
  expect(await eventualStatus(w, hubUrl(w, '/health'), 204)).toBe(204);
});

/** Devices are told to open their live-update socket on this environment's API. */
Then(
  "people's apps follow what happens in this environment's spaces",
  async (w) => {
    await awaitApiAnswered(w);
    const expected = new URL('/api/pubsub', w.origins.api);
    expected.protocol = expected.protocol === 'https:' ? 'wss:' : 'ws:';
    const config = parseClientConfigRows(await liveRows());
    expect(config.pubsub_url).toBe(expected.toString());
  }
);

/** Only a person's own session opens a socket: a made-up one is refused. */
Then(
  'nobody can listen in on spaces or disturb them with the default password',
  async (w) => {
    const url = `${hubUrl(w)}?anonId=${UNKNOWN_DEVICE}&token=admin`;
    expect(await statusOf(w.http, url)).toBe(401);
  }
);

/** No password anyone could know opens a socket either. */
Then(
  'nobody can listen in on spaces or disturb them with a publicly known password',
  async (w) => {
    const admitted: string[] = [];
    for (const password of WELL_KNOWN_PASSWORDS) {
      const url = `${hubUrl(w)}?anonId=${UNKNOWN_DEVICE}&token=${password}`;
      if ((await statusOf(w.http, url)) !== 401) admitted.push(password);
    }
    expect(admitted).toEqual([]);
  }
);
