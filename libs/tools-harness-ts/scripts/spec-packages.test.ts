import { describe, expect, test } from 'bun:test';
import { MAX_SPEC_PARTS, MODELS_RUNNER } from './spec-constants';
import { liveObjectivePaths } from './spec-live';
import { modelTaskProblems } from './spec-model-tasks';
import { importedSteps, specPackages } from './spec-packages';
import { specPartProblems } from './spec-part-problems';

const RUNNER = 'bun run ../../libs/harness-ts/scripts/test-spec.ts';

describe('specPartProblems', () => {
  test('a suite split into exactly its parts is clean', () => {
    expect(
      specPartProblems('libs/a', {
        specParts: 2,
        scripts: {
          'test:spec': RUNNER,
          'test:spec:0': `${RUNNER} --part 0/2`,
          'test:spec:1': `${RUNNER} --part 1/2`,
        },
      })
    ).toEqual([]);
  });

  test('a package without test:spec needs no parts', () => {
    expect(
      specPartProblems('libs/a', { scripts: { test: 'bun test' } })
    ).toEqual([]);
  });

  test('a suite without specParts would never gate', () => {
    expect(
      specPartProblems('libs/a', { scripts: { 'test:spec': RUNNER } })
    ).toEqual([
      `libs/a/package.json: specParts must be an integer from 1 to ${String(MAX_SPEC_PARTS)} — bun verify runs the suite as test:spec:0 … test:spec:<specParts - 1>`,
    ]);
  });

  test('missing, stray and mis-numbered parts are named', () => {
    expect(
      specPartProblems('libs/a', {
        specParts: 2,
        scripts: {
          'test:spec': RUNNER,
          'test:spec:0': `${RUNNER} --part 0/3`,
          'test:spec:2': `${RUNNER} --part 2/2`,
        },
      })
    ).toEqual([
      `libs/a/package.json: "test:spec:0" must be "${RUNNER} --part 0/2"`,
      'libs/a/package.json: "test:spec:2" is past specParts (2) — delete it',
      `libs/a/package.json: "test:spec:1" is missing — "${RUNNER} --part 1/2"`,
    ]);
  });
});

const MODEL_PKG = {
  dir: 'libs/a',
  name: '@libs/a',
  models: ['specs/a/door.qnt', 'specs/b/lock.qnt'],
};
const MODEL_SCRIPTS = { 'verify:models': MODELS_RUNNER };
const MODEL_INPUTS = [
  '$TURBO_EXTENDS$',
  '$TURBO_ROOT$/specs/a/*.qnt',
  '$TURBO_ROOT$/specs/b/*.qnt',
];

describe('modelTaskProblems', () => {
  test("a package verifying its models, hashing only their domains' models, is clean", () => {
    expect(modelTaskProblems(MODEL_PKG, MODEL_SCRIPTS, MODEL_INPUTS)).toEqual(
      []
    );
  });

  test('a package with models must verify them', () => {
    expect(modelTaskProblems(MODEL_PKG, {}, MODEL_INPUTS)).toEqual([
      `libs/a/package.json: "verify:models" must be "${MODELS_RUNNER}" — it has Quint models to verify`,
    ]);
  });

  test('a package without models has no models verification', () => {
    expect(
      modelTaskProblems({ ...MODEL_PKG, models: [] }, MODEL_SCRIPTS, undefined)
    ).toEqual([
      'libs/a/package.json: "verify:models" verifies no Quint models — delete it',
    ]);
    expect(
      modelTaskProblems({ ...MODEL_PKG, models: [] }, {}, undefined)
    ).toEqual([]);
  });
});

describe('modelTaskProblems', () => {
  test('a split models verification has every part, each hashing the models, and no whole verification', () => {
    const part = (index: number) =>
      `${MODELS_RUNNER} --part ${String(index)}/2`;
    const split = { 'verify:models:0': part(0), 'verify:models:1': part(1) };
    const parts = { count: 2, inputsOf: () => MODEL_INPUTS };
    expect(modelTaskProblems(MODEL_PKG, split, undefined, parts)).toEqual([]);
    expect(
      modelTaskProblems(
        MODEL_PKG,
        {
          ...split,
          'verify:models': MODELS_RUNNER,
          'verify:models:2': part(2),
        },
        undefined,
        parts
      )
    ).toEqual([
      'libs/a/package.json: "verify:models" would verify every model again — the 2 parts replace it; delete it',
      'libs/a/package.json: "verify:models:2" is past modelParts (2) — delete it',
    ]);
    expect(
      modelTaskProblems(MODEL_PKG, { 'verify:models:0': part(0) }, undefined, {
        count: 2,
        inputsOf: (task) =>
          task === 'verify:models:0' ? MODEL_INPUTS : MODEL_INPUTS.slice(0, 2),
      })
    ).toEqual([
      `libs/a/package.json: "verify:models:1" must be "${part(1)}"`,
      'libs/a/turbo.json: verify:models:1 inputs must include "$TURBO_ROOT$/specs/b/*.qnt" so a model change re-verifies @libs/a',
    ]);
    expect(
      modelTaskProblems(MODEL_PKG, split, undefined, { ...parts, count: 3 })
    ).toEqual([
      "libs/a/package.json: modelParts must be an integer from 2 to 2 — a part holds at least one of the package's 2 models",
    ]);
    expect(
      modelTaskProblems(
        MODEL_PKG,
        { ...MODEL_SCRIPTS, 'verify:models:0': part(0) },
        MODEL_INPUTS,
        { count: undefined, inputsOf: () => MODEL_INPUTS }
      )
    ).toEqual([
      'libs/a/package.json: "verify:models:0" is a part of no split — declare modelParts or delete it',
    ]);
  });
});

describe('modelTaskProblems', () => {
  test('proof groups partition one model and a stray phase names its part', () => {
    const one = { ...MODEL_PKG, models: ['specs/a/door.qnt'] };
    const inputsOf = () => ['$TURBO_ROOT$/specs/a/*.qnt'];
    const grouped = {
      'verify:models:0': `${MODELS_RUNNER} --phase 1/3`,
      'verify:models:1': `${MODELS_RUNNER} --phase 0,2/3`,
    };
    expect(
      modelTaskProblems(one, grouped, undefined, {
        count: undefined,
        proofParts: 3,
        proofGroups: ['1', '0,2'],
        inputsOf,
      })
    ).toEqual([]);
    expect(
      modelTaskProblems(
        one,
        { ...grouped, 'verify:models:2': `${MODELS_RUNNER} --phase 0/3` },
        undefined,
        {
          count: undefined,
          proofParts: 3,
          proofGroups: ['1', '0,2'],
          inputsOf,
        }
      )[0]
    ).toContain('past 2 proof groups');
    expect(
      modelTaskProblems(
        MODEL_PKG,
        { 'verify:models:1:0': `${MODELS_RUNNER}` },
        undefined,
        {
          count: 2,
          inputsOf: () => MODEL_INPUTS,
        }
      )
    ).toEqual([
      'libs/a/package.json: "verify:models:1:0" is a phase of no split — declare phaseParts or delete it',
      `libs/a/package.json: "verify:models:0" must be "${MODELS_RUNNER} --part 0/2"`,
      `libs/a/package.json: "verify:models:1" must be "${MODELS_RUNNER} --part 1/2"`,
    ]);
  });

  test("the task must hash every domain's models, or an edit is served stale", () => {
    expect(
      modelTaskProblems(MODEL_PKG, MODEL_SCRIPTS, MODEL_INPUTS.slice(0, 2))
    ).toEqual([
      'libs/a/turbo.json: verify:models inputs must include "$TURBO_ROOT$/specs/b/*.qnt" so a model change re-verifies @libs/a',
    ]);
  });
});

const packages = specPackages();

function inDomain(path: string, domains: readonly string[]): boolean {
  return domains.some((domain) => path.startsWith(`specs/${domain}/`));
}

describe('specPackages', () => {
  // regression: nested-journey-step-discovery
  test('the live runner discovers Numberlink steps imported by its shared journey entry', () => {
    const live = packages.find((pkg) => pkg.name === '@apps/product-ts');
    if (live === undefined)
      throw new Error('The live journey runner must exist');
    const borrowed = [...importedSteps(live, packages).values()].flat();
    expect(borrowed.map((step) => step.text)).toContain(
      'Alice authors, playtests and publishes a Numberlink pack from a fresh device'
    );
    expect(live.problems).toEqual([]);
  });

  // regression: db-framework-contract-spec-discovery
  test('database index features remain bound after retiring the protocol models', () => {
    expect(packages.map((pkg) => pkg.name)).not.toContain(
      '@pkgs/db-schema-root-harness-ts'
    );
    const models = packages.flatMap((pkg) => pkg.models);
    expect(models).not.toContain(
      'specs/db-schema/reconciliation-transaction.qnt'
    );
    expect(models).not.toContain('specs/db-schema/rebuild-recovery.qnt');
    expect(models).not.toContain('specs/db-indexes/index-reconciliation.qnt');
    const indexing = packages.find(
      (pkg) => pkg.name === '@pkgs/db-indexes-root-harness-ts'
    );
    expect(indexing?.models).toEqual([]);
    expect(indexing?.features).toHaveLength(6);
    expect(indexing?.definitions.length).toBeGreaterThan(0);
    expect(indexing?.problems).toEqual([]);
  });
});

describe('specPackages', () => {
  test('decision tables and structures come from the harness domains', () => {
    for (const pkg of packages) {
      for (const path of pkg.decisions) {
        expect(path.endsWith('.dmn') && inDomain(path, pkg.specDomains)).toBe(
          true
        );
      }
      for (const path of pkg.structures) {
        expect(path.endsWith('.als') && inDomain(path, pkg.specDomains)).toBe(
          true
        );
      }
    }
  });

  test('objectives come from harness and live domains alike', () => {
    const liveFiles = new Set(liveObjectivePaths());
    for (const pkg of packages) {
      const borrowsLive = pkg.liveDomains.length > 0;
      for (const path of pkg.objectives) {
        const owned =
          path.endsWith('.openslo.yaml') && inDomain(path, pkg.domains);
        const borrowed = borrowsLive && liveFiles.has(path);
        expect(owned || borrowed).toBe(true);
      }
    }
  });
});
