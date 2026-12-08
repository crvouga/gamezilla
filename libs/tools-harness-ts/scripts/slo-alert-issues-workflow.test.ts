import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import {
  arrayOf,
  checked,
  isAny,
  isString,
  objectOf,
  optional,
  recordOf,
} from './checked-shape';

const ROOT = resolve(import.meta.dir, '../../..');
const WORKFLOW_PATH = '.github/workflows/slo-alert-issues.yml';
const WALK_LIMIT = 500;
const ENTRY = 'libs/observability-server-ts/scripts/slo-alert-issues.ts';

const source = readFileSync(join(ROOT, WORKFLOW_PATH), 'utf8');
const step = objectOf({
  uses: optional(isString),
  run: optional(isString),
  with: optional(recordOf(isAny)),
  env: optional(recordOf(isString)),
});
const workflow = checked(
  objectOf({
    on: objectOf({
      repository_dispatch: objectOf({ types: arrayOf(isString) }),
    }),
    permissions: recordOf(isString),
    concurrency: objectOf({ group: isString }),
    jobs: recordOf(
      objectOf({
        if: optional(isString),
        permissions: recordOf(isString),
        steps: arrayOf(step),
      })
    ),
  }),
  Bun.YAML.parse(source),
  WORKFLOW_PATH
);
const job = workflow.jobs['slo-alert-issues'];

function sparsePaths(): readonly string[] {
  const checkout = job?.steps.find((entry) =>
    entry.uses?.startsWith('actions/checkout@')
  );
  const listed = checkout?.with?.['sparse-checkout'];
  return typeof listed === 'string'
    ? listed.split('\n').filter((line) => line.trim() !== '')
    : [];
}

function resolveImport(from: string, specifier: string): string | null {
  const paths: Readonly<Record<string, string>> = {
    '@pkgs/clock-shared-ts/': 'pkgs/clock-shared-ts/src/',
  };
  const mapped = Object.entries(paths).find(([prefix]) =>
    specifier.startsWith(prefix)
  );
  const base = mapped
    ? specifier.replace(mapped[0], mapped[1])
    : specifier.startsWith('.')
      ? join(dirname(from), specifier)
      : null;
  if (base === null) return null;
  return existsSync(join(ROOT, `${base}.ts`)) ? `${base}.ts` : null;
}

function importsOf(file: string): readonly string[] {
  const text = readFileSync(join(ROOT, file), 'utf8');
  return [
    ...text.matchAll(/^import (?:type )?[^;]*? from '([^']+)';/gms),
  ].flatMap((match) => {
    const found = resolveImport(file, match[1] ?? '');
    return found === null ? [] : [found];
  });
}

function closure(entry: string): ReadonlySet<string> {
  const seen = new Set<string>();
  const pending = [entry];
  for (let step = 0; step < WALK_LIMIT; step++) {
    const file = pending.pop();
    if (file === undefined) return seen;
    if (!seen.has(file)) {
      seen.add(file);
      pending.push(...importsOf(file));
    }
  }
  throw new Error(`the import walk of ${entry} did not finish`);
}

test('the workflow runs only for the Grafana alert dispatch event', () => {
  expect(workflow.on.repository_dispatch.types).toEqual(['grafana-alert']);
  expect(job?.if).toBe("github.event.action == 'grafana-alert'");
});

test('the workflow can write issues and nothing else beyond reading its script', () => {
  expect(workflow.permissions).toEqual({ contents: 'read' });
  expect(job?.permissions).toEqual({ contents: 'read', issues: 'write' });
});

test('one environment and objective is handled at a time, in order', () => {
  expect(workflow.concurrency.group).toContain('labels.environment');
  expect(workflow.concurrency.group).toContain('labels.slo');
  expect(source).toMatch(/cancel-in-progress: false\n\s+queue: max/);
});

test('every action is pinned to a full commit', () => {
  const used = (job?.steps ?? []).flatMap((entry) =>
    entry.uses === undefined ? [] : [entry.uses]
  );
  expect(used.length).toBeGreaterThan(0);
  for (const action of used) expect(action).toMatch(/@[0-9a-f]{40}( |$)/);
});

test('the dispatch payload is never interpolated into a shell or an environment', () => {
  for (const entry of job?.steps ?? []) {
    expect(entry.run ?? '').not.toContain('${{');
    for (const value of Object.values(entry.env ?? {}))
      expect(value).not.toContain('client_payload');
  }
  expect(job?.steps.at(-1)?.run).toBe(`bun ${ENTRY}`);
});

test('the sparse checkout holds every file the script imports and nothing else of the repo', () => {
  const files = new Set(sparsePaths());
  const needed = [...closure(ENTRY)].filter(
    (file) => !file.startsWith('pkgs/clock-shared-ts/src/')
  );
  for (const file of needed) expect(files.has(file)).toBe(true);
  expect(files.has('pkgs/clock-shared-ts/src/')).toBe(true);
  expect(files.has('tsconfig.paths.json')).toBe(true);
  const extra = [...files].filter(
    (file) =>
      !needed.includes(file) &&
      !file.endsWith('/') &&
      !file.startsWith('tsconfig') &&
      file !== 'mise.toml'
  );
  expect(extra).toEqual([]);
});
