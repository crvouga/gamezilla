import { present } from '@pkgs/assert-root-shared-ts/present';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { OwnerRequest } from '@pkgs/matchmaking-root-shared-ts/identity';
import type {
  JoinResult,
  LeaveResult,
  UpdateFormulasResult,
} from '@pkgs/matchmaking-root-shared-ts/types';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';
import sql, { bulk, join } from '@pkgs/sql-root-shared-ts/sql';
import { parseJsonValue } from './matchmaker-internals';
import { isRecord } from './wire-values';

export type OwnerRow = {
  readonly current_id: string | null;
  readonly available: boolean | number;
};

function readOwnerRow(
  tx: SqlTx,
  ownerId: string
): Promise<readonly OwnerRow[]> {
  return tx.query(sql<OwnerRow>`
    SELECT current_id, available FROM matchmaking_owners WHERE id = ${ownerId}`);
}

export async function lockOwner(
  tx: SqlTx,
  ownerId: string,
  iso: string
): Promise<OwnerRow> {
  assert.nonEmptyString(ownerId, 'matchmaking: ownerId required');
  const existing = await readOwnerRow(tx, ownerId);
  if (existing[0] !== undefined) return existing[0];
  const inserted = await tx.query(sql<OwnerRow>`
    INSERT INTO matchmaking_owners (id, current_id, available, created_at, updated_at, deleted_at)
    VALUES (${ownerId}, ${null}, ${true}, ${iso}, ${iso}, ${null})
    ON CONFLICT (id) DO NOTHING
    RETURNING current_id, available`);
  if (inserted[0] !== undefined) return inserted[0];
  const rows = await readOwnerRow(tx, ownerId);
  assert.defined(rows[0], 'matchmaking: owner lookup did not return a row');
  return rows[0];
}

export async function lockOwners(
  tx: SqlTx,
  owners: readonly string[],
  iso: string
): Promise<void> {
  const sorted = [...new Set(owners)].sort();
  if (sorted.length === 0) return;
  if (sorted.length === 1) {
    await lockOwner(tx, present(sorted[0], 'sorted[0]'), iso);
    return;
  }
  const existing = await tx.query(sql<{ readonly id: string }>`
    SELECT id FROM matchmaking_owners WHERE id IN (${join(sorted)})`);
  const found = new Set(existing.map((row) => row.id));
  const missing = sorted.filter((owner) => !found.has(owner));
  if (missing.length === 0) return;
  await tx.query(sql<{ readonly id: string }>`
    INSERT INTO matchmaking_owners (id, current_id, available, created_at, updated_at, deleted_at)
    VALUES ${bulk(missing.map((owner) => [owner, null, true, iso, iso, null]))}
    ON CONFLICT (id) DO NOTHING
    RETURNING id`);
}

export function isJoinResult(value: unknown): value is JoinResult {
  if (!isRecord(value)) return false;
  const { participantId, outcome } = value;
  return (
    (participantId === null || typeof participantId === 'string') &&
    (outcome === 'started' ||
      outcome === 'already_waiting' ||
      outcome === 'unavailable')
  );
}

export function isLeaveResult(value: unknown): value is LeaveResult {
  if (!isRecord(value)) return false;
  const { removed } = value;
  return typeof removed === 'boolean';
}

export function isUpdateFormulasResult(
  value: unknown
): value is UpdateFormulasResult {
  if (!isRecord(value)) return false;
  const { updated } = value;
  return typeof updated === 'boolean';
}

export async function readReceipt<T>(
  tx: SqlTx,
  input: OwnerRequest,
  kind: string,
  isResult: (value: unknown) => value is T
): Promise<T | undefined> {
  assert.nonEmptyString(input.requestId, 'matchmaking: requestId required');
  const rows = await tx.query(sql<{ kind: string; result: unknown }>`
    SELECT kind, result FROM matchmaking_requests
    WHERE owner_id = ${input.ownerId} AND request_id = ${input.requestId}`);
  const row = rows[0];
  if (row === undefined) return undefined;
  assert.ok(
    row.kind === kind,
    'matchmaking: requestId belongs to a different command'
  );
  const result = parseJsonValue(row.result);
  assert.ok(
    isResult(result),
    'matchmaking: stored receipt has an unexpected shape',
    { kind }
  );
  return result;
}

export async function writeReceipt(
  tx: SqlTx,
  args: {
    readonly input: OwnerRequest;
    readonly kind: string;
    readonly result: unknown;
    readonly iso: string;
  }
): Promise<void> {
  await tx.run(sql<void>`
    INSERT INTO matchmaking_requests (id, owner_id, request_id, kind, result, created_at, updated_at, deleted_at)
    VALUES (${JSON.stringify([args.input.ownerId, args.input.requestId])}, ${args.input.ownerId},
      ${args.input.requestId}, ${args.kind}, ${JSON.stringify(args.result)}, ${args.iso}, ${args.iso}, ${null})`);
}

export async function changeAvailability(
  tx: SqlTx,
  args: {
    readonly ownerId: string;
    readonly available: boolean;
    readonly nowMs: number;
  }
): Promise<void> {
  const iso = new Date(args.nowMs).toISOString();
  assert.nonEmptyString(args.ownerId, 'matchmaking: ownerId required');
  await tx.run(sql<void>`INSERT INTO matchmaking_owners (id, current_id, available, created_at, updated_at, deleted_at)
    VALUES (${args.ownerId}, ${null}, ${args.available}, ${iso}, ${iso}, ${null})
    ON CONFLICT (id) DO UPDATE SET available = excluded.available, updated_at = excluded.updated_at`);
  if (args.available) return;
  await tx.run(sql<void>`UPDATE matchmaking_waiting SET deleted_at = ${iso}, updated_at = ${iso}, ended_at = ${args.nowMs}
    WHERE owner_id = ${args.ownerId} AND deleted_at IS NULL`);
}

export async function changeAvailabilities(
  tx: SqlTx,
  args: {
    readonly ownerIds: readonly string[];
    readonly available: boolean;
    readonly nowMs: number;
  }
): Promise<void> {
  const owners = [...new Set(args.ownerIds)].sort();
  if (owners.length === 0) return;
  const iso = new Date(args.nowMs).toISOString();
  await lockOwners(tx, owners, iso);
  await tx.run(sql<void>`UPDATE matchmaking_owners SET available = ${args.available}, updated_at = ${iso}
    WHERE id IN (${join(owners)})`);
  if (args.available) return;
  await tx.run(sql<void>`UPDATE matchmaking_waiting SET deleted_at = ${iso}, updated_at = ${iso}, ended_at = ${args.nowMs}
    WHERE owner_id IN (${join(owners)}) AND deleted_at IS NULL`);
}

export async function changeRestriction(
  tx: SqlTx,
  args: {
    readonly ownerA: string;
    readonly ownerB: string;
    readonly restricted: boolean;
    readonly nowMs: number;
  }
): Promise<void> {
  const iso = new Date(args.nowMs).toISOString();
  const owners = [args.ownerA, args.ownerB].sort();
  const ownerA = present(owners[0], 'owners[0]');
  const ownerB = present(owners[1], 'owners[1]');
  await lockOwners(tx, owners, iso);
  await tx.run(sql<void>`
    INSERT INTO matchmaking_restrictions (id, owner_a, owner_b, restricted, created_at, updated_at, deleted_at)
    VALUES (${JSON.stringify(owners)}, ${ownerA}, ${ownerB}, ${args.restricted}, ${iso}, ${iso}, ${null})
    ON CONFLICT (id) DO UPDATE SET restricted = excluded.restricted, updated_at = excluded.updated_at`);
}
