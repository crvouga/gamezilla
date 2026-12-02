import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import {
  recordReleasedProviderToken,
  registerProviderTokenRevocationConsumer,
} from '@libs/auth-shared-ts/provider-token-revocation';
import type { ProviderTokenRevocation } from '@pkgs/auth-root-shared-ts/auth-provider-module';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { OutboxConsumerRegistry } from '@pkgs/outbox-shared-ts/define-consumer';
import { drainOutbox } from '@pkgs/outbox-shared-ts/drain';
import { reconcileOutbox } from '@pkgs/outbox-shared-ts/reconcile';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { SqlClientImplBunSqlite } from '@pkgs/sql-client-sqlite-root-server-ts/impl-bun-sqlite';
import fc from 'fast-check';

const RETRY_GAP_MS = 60 * 60_000;

function outagesFor(failures: number): ProviderTokenRevocation[] {
  return Array.from(
    { length: failures },
    (): ProviderTokenRevocation => 'unavailable'
  );
}

async function openRevocations(outcomes: readonly ProviderTokenRevocation[]) {
  const db: SqlClient = SqlClientImplBunSqlite.open(':memory:');
  await db.connect();
  await reconcileOutbox(db);
  const { clock } = createHarnessClock({ startMs: Date.UTC(2026, 0, 1) });
  let nextId = 0;
  const createId = () => `id-${String(++nextId)}`;
  const attempts: string[] = [];
  const registry = new OutboxConsumerRegistry();
  registerProviderTokenRevocationConsumer(registry, {
    revokeProviderToken: async (released) => {
      attempts.push(`${released.provider}:${released.refreshToken}`);
      return outcomes[attempts.length - 1] ?? 'revoked';
    },
  });
  const release = recordReleasedProviderToken({ clock, createId });
  return {
    db,
    clock,
    attempts,
    release: () =>
      db.transaction((tx) =>
        release({ provider: 'google', refreshToken: 'google-refresh' }, tx)
      ),
    drain: () => drainOutbox({ db, clock, createId, registry }),
  };
}

describe('a provider token released by removing a sign-in method is revoked until the provider confirms', () => {
  let h: Awaited<ReturnType<typeof openRevocations>> | undefined;

  beforeEach(() => {
    h = undefined;
  });

  afterEach(async () => {
    await h?.db.disconnect();
  });

  // regression: unlink-provider-revocation-tried-once
  test('a provider that cannot be reached when the method is removed is asked again later', async () => {
    h = await openRevocations(['unavailable']);
    await h.release();

    expect((await h.drain()).processed).toBe(0);
    h.clock.advance(RETRY_GAP_MS);
    expect((await h.drain()).processed).toBe(1);

    expect(h.attempts).toEqual([
      'google:google-refresh',
      'google:google-refresh',
    ]);
  });

  test('a token the provider refuses is not asked about again', async () => {
    h = await openRevocations(['rejected']);
    await h.release();

    expect((await h.drain()).processed).toBe(1);
    h.clock.advance(RETRY_GAP_MS);
    expect((await h.drain()).processed).toBe(0);
    expect(h.attempts).toEqual(['google:google-refresh']);
  });

  test('however long the provider stays unreachable, the token is revoked once it answers', async () => {
    await assertProperty(
      'released tokens are revoked after any outage',
      fc.asyncProperty(fc.integer({ min: 0, max: 20 }), async (failures) => {
        const run = await openRevocations(outagesFor(failures));
        try {
          await run.release();
          for (let round = 0; round <= failures; round++) {
            await run.drain();
            run.clock.advance(RETRY_GAP_MS);
          }
          expect(run.attempts.length).toBe(failures + 1);
          expect((await run.drain()).processed).toBe(0);
          expect(run.attempts.length).toBe(failures + 1);
        } finally {
          await run.db.disconnect();
        }
      })
    );
  });
});
