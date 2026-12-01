import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SIMULATED_ENGINES } from '@pkgs/db-schema-root-harness-ts/reconcile-world';
import {
  FORMAL_ROOT,
  LEAN_VERSION,
  REPO_ROOT,
} from '@pkgs/db-schema-root-harness-ts/toolchain';
import { ENGINE_CAPS } from '@pkgs/db-schema-root-shared-ts/dialect-caps';
import { capture } from '@pkgs/os-server-ts/command';

function trackedSources(): readonly string[] {
  const listed = capture(
    'git',
    [
      'ls-files',
      '-z',
      '--cached',
      '--others',
      '--exclude-standard',
      '--',
      '*.ts',
      '*.tsx',
    ],
    {
      cwd: REPO_ROOT,
    }
  );
  return listed.stdout
    .split('\0')
    .filter((path) => path.length > 0)
    .filter((path) => !/(^|\/)(tests?|node_modules|\.cache)\//.test(path))
    .filter((path) => !/\.test\.tsx?$|\.d\.ts$/.test(path));
}

const SCHEMA_CHANGING =
  /\b(ALTER\s+TABLE|CREATE\s+(UNIQUE\s+)?(TABLE|INDEX)|DROP\s+(TABLE|INDEX|COLUMN|VIEW|TYPE)|TRUNCATE\s+TABLE|RENAME\s+(TO|COLUMN))\b/i;

const APPROVED_SCHEMA_SQL: Readonly<Record<string, string>> = {
  'pkgs/db-schema-postgres-shared-ts/src/emit.ts':
    'the closed Postgres emitter',
  'pkgs/db-schema-sqlite-shared-ts/src/emit.ts': 'the closed SQLite emitter',
  'pkgs/db-schema-root-shared-ts/src/contract-suite.ts':
    'contract examples that seed legacy data',
  'pkgs/sync-engine-client-ts/src/local-schema-migrate.ts':
    'the only local cache wipe; cache tables are re-hydrated from the server',
  'pkgs/db-indexes-postgres-shared-ts/src/render-ddl.ts':
    'automatic index management (own lifecycle, not covered by this assurance case)',
  'pkgs/db-indexes-sqlite-shared-ts/src/create-sqlite-port.ts':
    'automatic index management (own lifecycle, not covered by this assurance case)',
  'libs/chess-puzzle-server-ts/src/defer-indexes.ts':
    'known exception: drops indexes during a catalogue load; not covered',
  'libs/db-server-ts/src/postgres-ping-source.ts':
    'known exception: ownership repair; not covered',
  'pkgs/kv-postgres-shared-ts/src/postgres-storage-knobs.ts':
    'known exception: storage parameters and SET UNLOGGED; not covered',
  'pkgs/sql-client-postgres-server-ts/src/impl-mockingbird-postgres.ts':
    'emulator plumbing',
  'pkgs/sql-client-root-harness-ts/src/toy-kv.ts': 'harness fixture',
  'pkgs/sql-client-root-shared-ts/src/postgres.ts':
    'test database reset helper',
  'pkgs/sync-engine-harness-ts/src/client-factory-parts.ts': 'harness fixture',
};

describe('the repository cannot casually bypass the reconciliation guarantees', () => {
  const sources = trackedSources();

  test('no source outside the approved emitters writes schema-changing SQL', () => {
    const offenders = sources.filter(
      (path) =>
        !(path in APPROVED_SCHEMA_SQL) &&
        SCHEMA_CHANGING.test(readFileSync(join(REPO_ROOT, path), 'utf8'))
    );
    expect(offenders).toEqual([]);
  });

  test('every approved exception still contains schema-changing SQL, so the list only shrinks', () => {
    const stale = Object.keys(APPROVED_SCHEMA_SQL).filter(
      (path) =>
        !sources.includes(path) ||
        !SCHEMA_CHANGING.test(readFileSync(join(REPO_ROOT, path), 'utf8'))
    );
    expect(stale).toEqual([]);
  });

  const importers = (needle: RegExp): readonly string[] =>
    sources.filter((path) =>
      needle.test(readFileSync(join(REPO_ROOT, path), 'utf8'))
    );

  test('only the planners can seal a plan', () => {
    expect(
      importers(/\bsealPlan\b/)
        .filter((p) => !p.endsWith('/sealed-plan.ts'))
        .sort()
    ).toEqual([
      'pkgs/db-schema-root-shared-ts/src/plan-client.ts',
      'pkgs/db-schema-root-shared-ts/src/plan-server.ts',
    ]);
  });

  test('only the drivers execute a plan and only the emitters render one', () => {
    expect(
      importers(/\bassertSealedPlan\b/)
        .filter((p) => !p.endsWith('/sealed-plan.ts'))
        .sort()
    ).toEqual([
      'pkgs/db-schema-postgres-shared-ts/src/driver.ts',
      'pkgs/db-schema-sqlite-shared-ts/src/driver.ts',
    ]);
    expect(
      importers(/\bemitServerOperation\b/)
        .filter((p) => !p.endsWith('/emit.ts'))
        .sort()
    ).toEqual(['pkgs/db-schema-postgres-shared-ts/src/driver.ts']);
    expect(
      importers(/\bemitClientOperation\b/)
        .filter((p) => !p.endsWith('/emit.ts'))
        .sort()
    ).toEqual([
      'pkgs/db-schema-sqlite-shared-ts/src/driver.ts',
      'pkgs/db-schema-sqlite-shared-ts/src/emit-sqlite-create.ts',
    ]);
  });

  test('the family exposes no force flag, override or destructive option', () => {
    const family = sources.filter((path) =>
      /^pkgs\/db-schema-(root|postgres|sqlite)-(shared|server)-ts\/src\//.test(
        path
      )
    );
    const hatch =
      /\b(force|allowDestructive|allowDrop|dangerouslyAllow|skipValidation|skipSeal|bypass(Seal|Safety)?|unsafeMode)\b/i;
    expect(
      family.filter((p) => hatch.test(readFileSync(join(REPO_ROOT, p), 'utf8')))
    ).toEqual([]);
  });

  test('every engine with a capability model is covered by deterministic simulation', () => {
    expect(Object.keys(ENGINE_CAPS).sort()).toEqual(
      [...SIMULATED_ENGINES].sort()
    );
  });

  test('the verification itself cannot be silently weakened', () => {
    const cfg = readFileSync(join(FORMAL_ROOT, 'tla', 'safe.cfg'), 'utf8');
    for (const name of [
      'TypeOK',
      'LockedStable',
      'ExclusiveLock',
      'AllDeployedSupported',
      'NoDowngrade',
      'ApplyOnce',
      'QueuedSyncable',
      'ColsMonotone',
      'CellsMonotone',
      'ClientColsMonotone',
      'AtomicVisibility',
      'Converges',
    ])
      expect(cfg).toContain(name);
    expect(cfg).toContain('ReadUnderLock = TRUE');
    expect(cfg).toContain('DeployGuard = TRUE');
    expect(cfg).toContain('AllowDrop = FALSE');
    expect(cfg).toMatch(/MaxCrashes = [2-9]/);
    const toolchain = readFileSync(
      join(FORMAL_ROOT, 'lean', 'lean-toolchain'),
      'utf8'
    ).trim();
    expect(toolchain).toBe(`leanprover/lean4:v${LEAN_VERSION}`);
    const pins = readFileSync(
      join(REPO_ROOT, 'pkgs', 'db-schema-root-harness-ts', 'mise.toml'),
      'utf8'
    );
    expect(pins).toContain(`version = "${LEAN_VERSION}"`);
    const manifest = JSON.parse(
      readFileSync(
        join(REPO_ROOT, 'pkgs', 'db-schema-root-harness-ts', 'package.json'),
        'utf8'
      )
    ) as { scripts: Record<string, string> };
    expect(manifest.scripts['test']).toBe('bun test tests');
  });
});
