// @io-wall-ok — live health: the environment's database backups at PlanetScale.
/**
 * `specs/runtime/data-copies.feature`. Asks PlanetScale, with the account's
 * service token (a shared secret the environment imports, never pushed to a
 * Worker), for the live branch's successful backups and passes when one
 * started within the freshness window (`FRESH_BACKUP_WINDOW_MS`, 26 hours:
 * a day plus room for a late scheduled backup).
 */

import { expect } from 'bun:test';
import {
  databaseOf,
  FRESH_BACKUP_WINDOW_MS,
  freshBackup,
  recentBackups,
} from '@libs/infra-shared-ts/planetscale-backups';
import { wallClock } from '@pkgs/clock-shared-ts/wall';
import { Then } from './define';
import { liveSecret } from './live-secrets';

Then(
  'a complete copy of everything the app keeps was taken within the last day',
  async (w) => {
    const at = databaseOf(w.env);
    const nowMs = wallClock.now();
    const backups = await recentBackups({
      fetch: (input, init) => w.http.fetch(input, init),
      token: {
        id: await liveSecret(w, 'PLANETSCALE_SERVICE_TOKEN_ID'),
        token: await liveSecret(w, 'PLANETSCALE_SERVICE_TOKEN'),
      },
      at,
      nowMs,
    });
    const fresh = freshBackup(backups, nowMs);
    expect(
      fresh?.id ?? null,
      `${at.database}: no successful backup started in the last ${String(FRESH_BACKUP_WINDOW_MS / 3_600_000)} hours (found ${String(backups.length)}: ${backups.map((b) => `${b.id} ${b.state}`).join(', ') || 'none'})`
    ).not.toBeNull();
  }
);
