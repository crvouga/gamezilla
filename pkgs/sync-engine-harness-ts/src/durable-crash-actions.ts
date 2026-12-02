import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import type { JsonValue } from '@pkgs/harness-root-shared-ts/json';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { z } from 'zod';
import { appendedTokens, appendNoteToken } from './append-note-mutation';
import type {
  CrashMoment,
  DurableBoundary,
  DurableCrash,
} from './durable-crash-points';
import { HarnessProcessDied } from './durable-crash-points';
import type { SyncHarness } from './scenario-system';

export type DurableWriteOutcome =
  | 'acknowledged'
  | 'refused'
  | 'died'
  | 'notMade';

const outcomesByRun = new WeakMap<object, Map<string, DurableWriteOutcome>>();

const queuedAppendArgsSchema = z.object({ token: z.string() });

function outcomes(s: SyncHarness): Map<string, DurableWriteOutcome> {
  let found = outcomesByRun.get(s);
  if (found === undefined) {
    found = new Map();
    outcomesByRun.set(s, found);
  }
  return found;
}

export const trackDurableBoundaries = defineAction({
  name: 'trackDurableBoundaries',
  act: (s: SyncHarness, clientId: string) => {
    s.runtime.kernel.durableCrashPoints.track(clientId);
  },
});

export const armDurableCrash = defineAction({
  name: 'armDurableCrash',
  act: (s: SyncHarness, clientId: string, at: number, when: CrashMoment) => {
    s.runtime.kernel.durableCrashPoints.arm(clientId, { at, when });
  },
});

export const durableAppend = defineAction({
  name: 'durableAppend',
  act: async (
    s: SyncHarness,
    clientId: string,
    noteId: string,
    token: string
  ) => {
    const client = s.clients.get(clientId);
    if (client === undefined) {
      outcomes(s).set(token, 'notMade');
      return;
    }
    try {
      const result = await client.mutate(appendNoteToken, {
        id: noteId,
        token,
      });
      outcomes(s).set(token, result.ok ? 'acknowledged' : 'refused');
    } catch (error) {
      if (!(error instanceof HarnessProcessDied)) throw error;
      outcomes(s).set(token, 'died');
    }
  },
});

export function durableWriteOutcomes(
  s: SyncHarness
): Record<string, DurableWriteOutcome> {
  return Object.fromEntries(outcomes(s));
}

export function durableBoundaries(
  s: SyncHarness,
  clientId: string
): DurableBoundary[] {
  return [...s.runtime.kernel.durableCrashPoints.boundaries(clientId)];
}

export function durableCrashes(s: SyncHarness): DurableCrash[] {
  return [...s.runtime.kernel.durableCrashPoints.crashes()];
}

export function diedAtBoundary(s: SyncHarness, clientId: string): boolean {
  return s.runtime.kernel.durableCrashPoints
    .crashes()
    .some((crash) => crash.clientId === clientId);
}

export function clientAlive(s: SyncHarness, clientId: string): boolean {
  return s.clients.has(clientId);
}

export type StoredWork = {
  readonly present: boolean;
  readonly shown: readonly string[];
  readonly queued: readonly string[];
};

export async function storedWork(
  s: SyncHarness,
  clientId: string,
  noteId: string
): Promise<StoredWork & Record<string, JsonValue>> {
  const db =
    s.clients.get(clientId)?.dbBundle.serial ??
    s.runtime.kernel.metas.get(clientId)?.lastDbBundle?.serial;
  if (db === undefined) return { present: false, shown: [], queued: [] };
  const tables = new Set(
    (
      await db.query(sql<{ name: string }>`
        SELECT name FROM sqlite_master WHERE type = 'table'
      `)
    ).map((row) => row.name)
  );
  const notes = tables.has('notes')
    ? await db.query(sql<{ body: string }>`
        SELECT body FROM notes WHERE id = ${noteId} AND deleted_at IS NULL
      `)
    : [];
  const pending = tables.has('sync_engine_mutations')
    ? await db.query(sql<{ name: string; args: string }>`
        SELECT name, args FROM sync_engine_mutations
        WHERE deleted_at IS NULL
        ORDER BY seq ASC
      `)
    : [];
  const queued = pending
    .filter((row) => row.name === appendNoteToken.name)
    .map((row) => queuedAppendArgsSchema.parse(JSON.parse(row.args)).token);
  return {
    present: notes[0] !== undefined,
    shown: appendedTokens(notes[0]?.body ?? ''),
    queued,
  };
}
