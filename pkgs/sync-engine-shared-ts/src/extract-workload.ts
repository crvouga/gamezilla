import { present } from '@pkgs/assert-root-shared-ts/present';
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
      readonly allowNoStatements?: boolean;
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
  readonly allowNoStatements?: boolean;
};

type CapturedRun = {
  readonly fps: string[];
  readonly captured: Sql<unknown>[];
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
  if (runners === undefined) return null;
  const runner = present(
    runners[query.name],
    `workload runner for ${query.name}`
  );
  return {
    run: (ctx, params) => runner.run(ctx, params),
    allowNoStatements: runner.allowNoStatements === true,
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

function resolveEnvFixtures(
  envFixtures: readonly EnvFixture[] | undefined
): readonly EnvFixture[] {
  const fixtures =
    envFixtures !== undefined && envFixtures.length > 0
      ? envFixtures
      : [DEFAULT_ENV];
  assert.ok(fixtures.length >= 1, 'at least one env fixture');
  return fixtures;
}

async function captureRuns(
  target: WorkloadTarget,
  params: unknown,
  fixtures: readonly EnvFixture[]
): Promise<CapturedRun[]> {
  const runs: CapturedRun[] = [];
  for (const fixture of fixtures) {
    const { ctx, captured } = capturingCtx(fixture);
    await target.run(ctx, params);
    runs.push({ fps: fingerprintsOf(captured), captured });
  }
  return runs;
}

function assertFingerprintsAgree(
  name: string,
  primary: CapturedRun,
  others: readonly CapturedRun[]
): void {
  for (const other of others) {
    if (JSON.stringify(other.fps) !== JSON.stringify(primary.fps)) {
      throw new Error(
        `extractWorkload: query "${name}" fingerprint divergence across env fixtures (conditional SQL is disallowed)`
      );
    }
  }
}

function assertReadStatements(name: string, captured: Sql<unknown>[]): void {
  for (const [index, q] of captured.entries()) {
    const classified = classify(q);
    assert.ok(
      classified.kind === 'read',
      `extractWorkload: query "${name}" stmt ${String(index)} must be a read`,
      { kind: classified.kind }
    );
    const fp = fingerprintSql(q.sql);
    assert.ok(
      fp.length === 64,
      `extractWorkload: query "${name}" stmt ${String(index)} fingerprint`
    );
  }
}

function workloadStatementsOf(
  captured: readonly Sql<unknown>[]
): WorkloadStatement[] {
  return captured.map((q, index) => ({
    index,
    sql: q.sql,
    text: q.text,
    fingerprint: fingerprintSql(q.sql),
    weight: 1,
  }));
}

function assertContiguousIndexes(
  name: string,
  statements: readonly WorkloadStatement[]
): void {
  for (const [position, statement] of statements.entries()) {
    assert.ok(
      statement.index === position,
      `extractWorkload: query "${name}" statement index must be contiguous 0..n-1`
    );
  }
}

async function extractQueryWorkload(
  name: string,
  query: QueryContract,
  fixtures: readonly EnvFixture[],
  runners: WorkloadRunners | undefined
): Promise<WorkloadQuery | null> {
  const target = workloadTarget(query, runners);
  if (target === null) return null;
  const params = await stubParams(query);

  const runs = await captureRuns(target, params, fixtures);
  const primary = present(runs[0], `primary workload run for ${name}`);
  if (primary.captured.length === 0 && target.allowNoStatements !== true) {
    throw new Error(
      `extractWorkload: query "${name}" captured zero statements`
    );
  }
  assertFingerprintsAgree(name, primary, runs.slice(1));
  assertReadStatements(name, primary.captured);

  const statements = workloadStatementsOf(primary.captured);
  assertContiguousIndexes(name, statements);

  const hydrates = target.hydrates(primary.captured);
  assert.ok(
    hydrates.length > 0,
    `extractWorkload: query "${name}" hydrates empty after run`
  );

  return { name, hydrates: [...hydrates], statements };
}

export async function extractWorkload(
  registry: QueryRegistry,
  envFixtures?: readonly EnvFixture[],
  runners?: WorkloadRunners
): Promise<WorkloadManifest> {
  assert.ok(registry !== undefined, 'registry required');
  const fixtures = resolveEnvFixtures(envFixtures);

  const queries: WorkloadQuery[] = [];
  for (const name of Object.keys(registry).sort()) {
    const query = registry[name];
    assert.ok(query !== undefined, `query ${name} missing`);
    const workload = await extractQueryWorkload(name, query, fixtures, runners);
    if (workload !== null) queries.push(workload);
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
        text: present(
          statement.text,
          `text of statement ${String(statement.index)}`
        ),
      });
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
