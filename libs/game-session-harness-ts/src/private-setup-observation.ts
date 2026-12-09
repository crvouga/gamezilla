import { SESSION_TOKEN_KEY } from '@libs/auth-shared-ts/auth-storage-keys';
import { ensureActor, pollUntil } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { actorLocalSql } from '@libs/harness-ts/identity';
import {
  parseServerToClientWire,
  ROOM_WIRE_KIND,
  WIRE_VERSION,
} from '@pkgs/room-root-shared-ts/wire';
import sql, { raw } from '@pkgs/sql-root-shared-ts/sql';
import { mapSqlPerTable } from '@pkgs/sql-root-shared-ts/sql-batches';
import { readGameSessionIdentity } from './game-session-identity';

export async function roomHistorySentTo(
  s: ProductHarness,
  actor: string,
  spaceId: string
): Promise<string> {
  await ensureActor(s, actor);
  const env = await s.harness.client(actor);
  if (env.room === undefined) throw new Error(`${actor} has no room transport`);
  const device = s.actors.get(actor);
  const installId = await device?.deviceId();
  if (!installId) throw new Error(`${actor} has no install identity`);
  const sessionToken =
    (device !== undefined ? await device.sessionToken() : null) ??
    env.secureStorage.getValue(SESSION_TOKEN_KEY);
  const transport = env.room({
    topic: `space:${spaceId}`,
    module: 'space',
    identity: await readGameSessionIdentity(s, actor),
    installId,
    clientId: env.createId(),
    apiUrl: '',
    clock: env.clock,
    timers: env.timers,
    random: env.random,
    getSessionToken: () => sessionToken,
  });
  const frames: string[] = [];
  let welcomed = false;
  const unsubscribe = transport.subscribe((received) => {
    frames.push(JSON.stringify(received));
    if (parseServerToClientWire(received)?.kind === ROOM_WIRE_KIND.welcome)
      welcomed = true;
  });
  try {
    await transport.connect();
    transport.sendJson({
      v: WIRE_VERSION,
      kind: ROOM_WIRE_KIND.sync,
      fromSeq: 0,
    });
    await pollUntil(
      s,
      async () => {
        await s.harness.drainServerFetch();
        return welcomed ? true : null;
      },
      {
        maxMs: 3000,
        stepMs: 10,
        description: `${actor} receives the space's room history`,
        actor,
      }
    );
    return frames.join('\n');
  } finally {
    unsubscribe();
    transport.destroy();
  }
}

export async function deviceRowsOf(
  s: ProductHarness,
  actor: string
): Promise<string> {
  const db = actorLocalSql(s, actor);
  if (db === null) return '';
  const tables = await db.query(sql<{ name: string }>`
    SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`);
  const perTable = await mapSqlPerTable(tables, (table) =>
    db.query(
      sql<Record<string, unknown>>`SELECT * FROM ${raw(`"${table.name}"`)}`
    )
  );
  return JSON.stringify(perTable.flat());
}
