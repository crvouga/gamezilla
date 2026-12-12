import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { packageSpecs } from '@libs/harness-ts/spec-sources';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import { parseChecked } from './checked-shape';
import { SECRETS_RANGE_ENV } from './secrets-scan-range';
import { MAX_CONTRACT_PARTS, REPO_ROOT } from './spec-constants';
import { packageDirs, readManifest } from './spec-manifests';
import { specPartProblems } from './spec-part-problems';
import {
  loadRootScripts,
  loadTasks,
  PACKAGE_TURBO,
  readText,
  SPEC_FINGERPRINT,
  SPEC_MANIFEST,
  VERIFY_LEAVES,
} from './turbo-task-graph';

test('spec ownership caches the exact commit range it verifies', () => {
  expect(
    loadTasks()['@libs/tools-harness-ts#ci:spec-ownership']?.env
  ).toContain(SECRETS_RANGE_ENV);
});

function turboCiRunTaskArgs(script: string): string[] {
  const marker = 'turbo-ci-run.ts';
  const idx = script.indexOf(marker);
  expect(idx).toBeGreaterThanOrEqual(0);
  return script
    .slice(idx + marker.length)
    .trim()
    .split(/\s+/);
}

// regression: friends-spec-task-budget
test('slow spec suites split into independently cached parts that all gate Verification', () => {
  expectSpecParts('libs/friends-harness-ts', 19, ['friends', 'spaces']);
  expectSpecParts('pkgs/sync-engine-harness-ts', 4, ['sync-engine']);
  // regression: chess-spec-task-budget
  expectSpecParts('libs/chess-root-harness-ts', 10, ['chess']);
  // regression: games-spec-parts-exceed-capacity-pole
  expectSpecParts('libs/games-harness-ts', 168, ['games']);
});

// regression: ci-chess-board-omits-inherited-spec-inputs
test('every spec package retains its inherited runner and exact source inputs', () => {
  expect(loadTasks()['@libs/tools-harness-ts#ci:specs']?.inputs).toContain(
    '$TURBO_ROOT$/turbo.json'
  );
  for (const dir of packageDirs()) {
    const { specParts, specDomains } = readManifest(dir);
    if (specParts === undefined) continue;
    expect(Number.isSafeInteger(specParts)).toBe(true);
    expectSpecParts(dir, specParts, specDomains ?? []);
  }
});

function specPartFiles(
  dir: string,
  input: string
): readonly string[] | undefined {
  if (existsSync(join(REPO_ROOT, dir, input))) {
    const fingerprint = parseChecked(
      SPEC_FINGERPRINT,
      readText(`${dir}/${input}`),
      `${dir}/${input}`
    );
    return Object.keys(fingerprint.files);
  }
  return undefined;
}

function expectSpecParts(
  dir: string,
  count: number,
  domains: readonly string[]
): void {
  const manifest = parseChecked(
    SPEC_MANIFEST,
    readText(`${dir}/package.json`),
    `${dir}/package.json`
  );
  expect(manifest.specParts).toBe(count);
  expect(specPartProblems(dir, manifest)).toEqual([]);
  const tasks = loadTasks();
  const packageTasks = parseChecked(
    PACKAGE_TURBO,
    readText(`${dir}/turbo.json`),
    `${dir}/turbo.json`
  ).tasks;
  const covered = new Set<string>();
  let missingFingerprint = false;
  for (let part = 0; part < count; part++) {
    const task = `test:spec:${String(part)}`;
    expect(VERIFY_LEAVES).toContain(task);
    expect(tasks[task]?.outputs).toEqual([
      `.cache/harness-report/part-${String(part)}/**`,
    ]);
    expect(packageTasks[task]?.inputs).toContain('$TURBO_EXTENDS$');
    const input = `.cache/spec-inputs/part-${String(part)}.json`;
    expect(tasks[task]?.inputs).toContain(input);
    const files = specPartFiles(dir, input);
    if (files === undefined) missingFingerprint = true;
    else for (const path of files) covered.add(path);
  }
  if (missingFingerprint) {
    for (const path of packageSpecs(join(REPO_ROOT, dir), REPO_ROOT))
      covered.add(slashPath(relative(REPO_ROOT, path)));
  }
  for (const domain of domains)
    expect(
      [...covered].some((path) => path.startsWith(`specs/${domain}/`))
    ).toBe(true);
}

describe('turbo verify/deploy graph invariants', () => {
  test('numbered contract tasks inherit the contract inputs', () => {
    const contract = loadTasks()['test:contract'];
    for (let index = 0; index < MAX_CONTRACT_PARTS; index += 1) {
      const name = `test:contract:${String(index)}`;
      expect(loadTasks()[name], name).toEqual(contract);
    }
  });

  test('local runners go through turbo-ci-run', () => {
    const scripts = loadRootScripts();
    for (const profile of ['release', 'nightly'])
      expect(scripts[profile === 'release' ? 'verify' : 'verify-nightly']).toBe(
        `VERIFY_PROFILE=${profile} bun run libs/secrets-server-ts/scripts/secrets-run.ts --fixture --isolated -- bun run libs/tools-harness-ts/scripts/verify-local.ts`
      );
    expect(scripts['deploy:local']).toBe('turbo run //#task:deploy:local --');
    expect(scripts['task:deploy:local']).toBe(
      'bun run apps/product-ts/scripts/release.ts'
    );
    expect(loadTasks()['//#task:deploy:local']?.dependsOn).toBeUndefined();
    expect(loadTasks()['//#task:deploy:local']?.cache).toBe(false);
    expect(turboCiRunTaskArgs(scripts['health:local'] ?? '')).toEqual([
      'health',
    ]);
    expect(scripts).not.toHaveProperty('deploy:dev');
    expect(scripts).not.toHaveProperty('deploy:prd');
    expect(scripts['health:prd']).toContain('health:local');
  });
});
