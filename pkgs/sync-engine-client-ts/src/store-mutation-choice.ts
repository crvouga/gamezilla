import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import sql from '@pkgs/sql-root-shared-ts/sql';

export type StoredMutationChoice = {
  readonly id: string;
  readonly name: string;
  readonly args: unknown;
  readonly clientId: string;
  readonly seq?: number | undefined;
  readonly optimisticWrites: boolean;
  readonly originTraceparent: string | null;
  readonly originSessionId: string | null;
  readonly originBuildSha: string | null;
  readonly createdAt: string;
  readonly deletedAt: string | null;
};

export async function storeMutationChoice(
  tx: SqlClient,
  choice: StoredMutationChoice
): Promise<void> {
  const seqExpr =
    choice.seq === undefined
      ? sql`(SELECT COALESCE(MAX(seq), 0) + 1 FROM sync_engine_mutations WHERE client_id = ${choice.clientId})`
      : sql`${choice.seq}`;
  await tx.run(sql`
    INSERT INTO sync_engine_mutations (
      id, name, args, client_id, seq, origin_traceparent,
      origin_session_id, origin_build_sha, optimistic_writes,
      created_at, updated_at, deleted_at
    ) VALUES (
      ${choice.id}, ${choice.name}, ${JSON.stringify(choice.args)},
      ${choice.clientId}, ${seqExpr}, ${choice.originTraceparent},
      ${choice.originSessionId}, ${choice.originBuildSha}, ${choice.optimisticWrites ? 1 : 0},
      ${choice.createdAt}, ${choice.createdAt}, ${choice.deletedAt}
    )
  `);
}

export async function storeLocalRefusal(
  tx: SqlClient,
  choice: StoredMutationChoice,
  failure: {
    readonly code: string;
    readonly message: string;
    readonly meta: Readonly<Record<string, unknown>> | undefined;
  }
): Promise<void> {
  await storeMutationChoice(tx, choice);
  await tx.run(sql`
    INSERT INTO sync_engine_write_rejections (
      id, mutation_id, client_id, code, message, meta,
      created_at, updated_at, deleted_at, acknowledged
    ) VALUES (
      ${`local:${choice.id}`}, ${choice.id}, ${choice.clientId},
      ${failure.code}, ${failure.message}, ${failure.meta === undefined ? null : JSON.stringify(failure.meta)},
      ${choice.createdAt}, ${choice.createdAt}, ${null}, ${0}
    )
  `);
}
