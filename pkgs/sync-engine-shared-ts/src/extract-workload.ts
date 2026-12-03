import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { fingerprintSql } from '@pkgs/db-indexes-root-shared-ts/fingerprint';
import { assertIndexableWorkload } from '@pkgs/db-indexes-root-shared-ts/indexability';
import type { SchemaIndex } from '@pkgs/db-indexes-root-shared-ts/schema-coverage';
import type {
  WorkloadManifest,
  WorkloadQuery,
  WorkloadStatement,
} from '@pkgs/db-indexes-root-shared-ts/types';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { classify, selectSourceTables } from './classify';
import { resolveQueryStubParams } from './define-query';
import type { QueryContract, QueryCtx, QueryRegistry } from './queries-types';
import { isResultQuery } from './queries-types';

export type WorkloadRunners = Readonly<
  Record<
    string,
    {
      readonly run: (ctx: QueryCtx, params: unknown) => Promise<unknown>;
    }
  >
>;

export type EnvFixture = {
  readonly actorId: string;
  readonly deviceId: string;
  readonly accountId: string | null;
  readonly isAnon: boolean;
};

const DEFAULT_ENV: EnvFixture = {
  actorId: 'actor_workload',
  deviceId: 'device_workload',
  accountId: null,
  isAnon: false,
};

async function stubParams(query: QueryContract): Promise<unknown> {
  return resolveQueryStubParams(query);
}

type WorkloadTarget = {
  readonly run: (ctx: QueryCtx, params: unknown) => Promise<unknown>;
  readonly hydrates: (captured: readonly Sql<unknown>[]) => readonly string[];
};

function workloadTarget(
  query: QueryContract,
  runners: WorkloadRunners | undefined
): WorkloadTarget | null {
  if (!isResultQuery(query)) {
    return {
      run: (ctx, params) => query.run(ctx, params),
      hydrates: () => query.hydrates,
    };
  }
  const runner = runners?.[query.name];
  if (runner === undefined) return null;
  return {
    run: (ctx, params) => runner.run(ctx, params),
    hydrates: (captured) => [
      ...new Set([
        ...query.sources,
        ...captured.flatMap((statement) => selectSourceTables(statement) ?? []),
      ]),
    ],
  };
}

function capturingCtx(env: EnvFixture): {
  readonly ctx: QueryCtx;
  readonly captured: Sql<unknown>[];
} {
  const captured: Sql<unknown>[] = [];
  const ctx: QueryCtx = {
    db: {
      query: async (q) => {
        captured.push(q);
        return [];
      },
    },
    env: {
      actorId: env.actorId,
      deviceId: env.deviceId,
      accountId: env.accountId,
      isAnon: env.isAnon,
      now: () => new Date(0),
    },
  };
  return { ctx, captured };
}

function fingerprintsOf(captured: readonly Sql<unknown>[]): string[] {
  return captured.map((q) => fingerprintSql(q.sql));
}

export async function extractWorkload(
  registry: QueryRegistry,
  envFixtures?: readonly EnvFixture[],
  runners?: WorkloadRunners
): Promise<WorkloadManifest> {
  assert.ok(registry !== undefined, 'registry required');
  const fixtures =
    envFixtures !== undefined && envFixtures.length > 0
      ? envFixtures
      : [DEFAULT_ENV];
  assert.ok(fixtures.length >= 1, 'at least one env fixture');

  const names = Object.keys(registry).sort();
  const queries: WorkloadQuery[] = [];

  for (let ni = 0; ni < names.length; ni++) {
    const name = names[ni]!;
    const query = registry[name];
    assert.ok(query !== undefined, `query ${name} missing`);
    const target = workloadTarget(query, runners);
    if (target === null) continue;
    const params = await stubParams(query);

    const runs: {
      readonly fps: string[];
      readonly captured: Sql<unknown>[];
    }[] = [];
    for (let fi = 0; fi < fixtures.length; fi++) {
      const { ctx, captured } = capturingCtx(fixtures[fi]!);
      await target.run(ctx, params);
      runs.push({ fps: fingerprintsOf(captured), captured });
    }

    const primary = runs[0]!;
    if (primary.captured.length === 0) {
      throw new Error(
        `extractWorkload: query "${name}" captured zero statements`
      );
    }
    for (let ri = 1; ri < runs.length; ri++) {
      const other = runs[ri]!;
      if (JSON.stringify(other.fps) !== JSON.stringify(primary.fps)) {
        throw new Error(
          `extractWorkload: query "${name}" fingerprint divergence across env fixtures (conditional SQL is disallowed)`
        );
      }
    }

    for (let ci = 0; ci < primary.captured.length; ci++) {
      const q = primary.captured[ci]!;
      const classified = classify(q);
      assert.ok(
        classified.kind === 'read',
        `extractWorkload: query "${name}" stmt ${String(ci)} must be a read`,
        { kind: classified.kind }
      );
      const fp = fingerprintSql(q.sql);
      assert.ok(
        fp.length === 64,
        `extractWorkload: query "${name}" stmt ${String(ci)} fingerprint`
      );
    }

    const statements: WorkloadStatement[] = primary.captured.map(
      (q, index) => ({
        index,
        sql: q.sql,
        text: q.text,
        fingerprint: fingerprintSql(q.sql),
        weight: 1,
      })
    );
    for (let si = 0; si < statements.length; si++) {
      assert.ok(
        statements[si]!.index === si,
        `extractWorkload: query "${name}" statement index must be contiguous 0..n-1`
      );
    }

    const hydrates = target.hydrates(primary.captured);
    assert.ok(
      hydrates.length > 0,
      `extractWorkload: query "${name}" hydrates empty after run`
    );

    queries.push({
      name,
      hydrates: [...hydrates],
      statements,
    });
  }

  return { version: 1, queries };
}

export async function extractQueryTables(
  registry: QueryRegistry,
  envFixtures?: readonly EnvFixture[],
  runners?: WorkloadRunners
): Promise<ReadonlyMap<string, readonly string[]>> {
  const manifest = await extractWorkload(registry, envFixtures, runners);
  const out = new Map<string, readonly string[]>();
  for (const query of manifest.queries) {
    const tables = new Set<string>(query.hydrates);
    for (const statement of query.statements) {
      const classified = classify({
        sql: statement.sql,
        text: statement.text,
        params: [],
      } as unknown as Sql<unknown>);
      if (classified.kind !== 'read') continue;
      for (const table of classified.tables) tables.add(table);
    }
    out.set(query.name, [...tables].sort());
  }
  return out;
}

export type AssertQueryRegistryIndexableOpts = {
  readonly schemaIndexes: readonly SchemaIndex[];
  readonly catalogTables: ReadonlySet<string>;
  readonly envFixtures?: readonly EnvFixture[];
  readonly runners?: WorkloadRunners;
};

export async function assertQueryRegistryIndexable(
  registry: QueryRegistry,
  opts: AssertQueryRegistryIndexableOpts
): Promise<void> {
  assert.ok(registry !== undefined, 'registry required');
  assert.ok(opts !== undefined, 'opts required');
  assert.ok(Array.isArray(opts.schemaIndexes), 'schemaIndexes array');
  assert.ok(opts.catalogTables !== undefined, 'catalogTables required');
  const manifest = await extractWorkload(
    registry,
    opts.envFixtures,
    opts.runners
  );
  assertIndexableWorkload({
    manifest,
    schemaIndexes: opts.schemaIndexes,
    catalogTables: opts.catalogTables,
  });
}
