import { expect, test } from 'bun:test';
import { evaluatePackageSrp, measurePackageSrpFindings } from '../src/evaluate';
import { WORKSPACE_SRP_RATCHET } from '../src/ratchet';
import type { SrpPackageInput } from '../src/rules';

function makePackage(
  overrides: Partial<SrpPackageInput> = {}
): SrpPackageInput {
  return {
    pkg: 'libs/billing-shared-ts',
    manifest: {
      name: '@libs/billing-shared-ts',
      dependencies: {},
      devDependencies: { typescript: 'catalog:', '@types/bun': 'catalog:' },
    },
    modules: [
      {
        path: 'src/a.ts',
        text: "import { b } from './b'; export const a = b;",
      },
      { path: 'src/b.ts', text: 'export const b = 1;' },
    ],
    ...overrides,
  };
}

test('rejects generic catch-all package names', () => {
  const findings = measurePackageSrpFindings(
    makePackage({
      pkg: 'libs/utils-shared-ts',
      manifest: { name: '@libs/utils-shared-ts' },
    })
  );
  expect(findings.map((entry) => entry.rule)).toContain('SRP-PKG-NAME');
});

test('rejects packages exceeding the file count ceiling', () => {
  const modules = Array.from({ length: 21 }, (_, idx) => ({
    path: `src/m${String(idx)}.ts`,
    text:
      idx === 0
        ? 'export const v0 = 0;'
        : `import { v${String(idx - 1)} } from './m${String(idx - 1)}'; export const v${String(idx)} = v${String(idx - 1)};`,
  }));
  const findings = measurePackageSrpFindings(makePackage({ modules }));
  expect(findings.map((entry) => entry.rule)).toContain('SRP-PKG-FILES');
});

test('rejects packages exceeding direct dependency fan-out', () => {
  const dependencies = Object.fromEntries(
    Array.from({ length: 19 }, (_, idx) => [
      `@pkgs/dep-${String(idx)}`,
      'workspace:*',
    ])
  );
  const findings = measurePackageSrpFindings(
    makePackage({ manifest: { name: '@libs/billing-shared-ts', dependencies } })
  );
  expect(findings.map((entry) => entry.rule)).toContain('SRP-PKG-DEPS');
});

test('rejects packages whose internal import graph fractures into 3+ disconnected islands', () => {
  const modules = [
    { path: 'src/alpha.ts', text: 'export const a = 1;' },
    { path: 'src/beta.ts', text: 'export const b = 2;' },
    { path: 'src/gamma.ts', text: 'export const c = 3;' },
    { path: 'src/delta.ts', text: 'export const d = 4;' },
  ];
  const findings = measurePackageSrpFindings(makePackage({ modules }));
  expect(findings.map((entry) => entry.rule)).toContain('SRP-PKG-COHESION');
});

test('rejects packages containing multiple distinct multi-file prefix clusters', () => {
  const modules = [
    { path: 'src/alpha-one.ts', text: 'export const a1 = 1;' },
    {
      path: 'src/alpha-two.ts',
      text: "import { a1 } from './alpha-one'; export const a2 = a1;",
    },
    {
      path: 'src/alpha-three.ts',
      text: "import { a2 } from './alpha-two'; export const a3 = a2;",
    },
    {
      path: 'src/beta-one.ts',
      text: "import { a3 } from './alpha-three'; export const b1 = a3;",
    },
    {
      path: 'src/beta-two.ts',
      text: "import { b1 } from './beta-one'; export const b2 = b1;",
    },
    {
      path: 'src/beta-three.ts',
      text: "import { b2 } from './beta-two'; export const b3 = b2;",
    },
  ];
  const findings = measurePackageSrpFindings(makePackage({ modules }));
  expect(findings.map((entry) => entry.rule)).toContain(
    'SRP-PKG-PREFIX-CLUSTER'
  );
});

test('rejects grab-bag modules with >10 runtime value exports while allowing type exports', () => {
  const valueExports = Array.from(
    { length: 11 },
    (_, idx) => `export const v${String(idx)} = ${String(idx)};`
  ).join('\n');
  const typeExports = Array.from(
    { length: 15 },
    (_, idx) => `export type T${String(idx)} = number;`
  ).join('\n');
  const bad = measurePackageSrpFindings(
    makePackage({ modules: [{ path: 'src/bag.ts', text: valueExports }] })
  );
  const good = measurePackageSrpFindings(
    makePackage({ modules: [{ path: 'src/types.ts', text: typeExports }] })
  );
  expect(bad.map((entry) => entry.rule)).toContain('SRP-MOD-EXPORTS');
  expect(good).toEqual([]);
});

test('rejects modules declaring too many @io-wall-ok capabilities', () => {
  const findings = measurePackageSrpFindings(
    makePackage({
      modules: [
        {
          path: 'src/kitchen-sink.ts',
          text: '// @io-wall-ok clock filesystem network\nexport const x = 1;',
        },
      ],
    })
  );
  expect(findings.map((entry) => entry.rule)).toContain('SRP-MOD-IO-CAPS');
});

test('rejects exported src functions that branch on a boolean control-flag parameter', () => {
  const bad = measurePackageSrpFindings(
    makePackage({
      modules: [
        {
          path: 'src/worker.ts',
          text: 'export function run(name: string, isRepair: boolean): string { if (isRepair) return `fix ${name}`; return name; }',
        },
      ],
    })
  );
  const badArrow = measurePackageSrpFindings(
    makePackage({
      modules: [
        {
          path: 'src/arrow-worker.ts',
          text: 'export const run = (name: string, isRepair: boolean): string => (isRepair ? `fix ${name}` : name);',
        },
      ],
    })
  );
  const good = measurePackageSrpFindings(
    makePackage({
      modules: [
        {
          path: 'src/worker.ts',
          text: 'export function recordStatus(name: string, active: boolean): { name: string; active: boolean } { return { name, active }; }',
        },
      ],
    })
  );
  expect(bad.map((entry) => entry.rule)).toContain('SRP-FN-BOOL-FLAG');
  expect(badArrow.map((entry) => entry.rule)).toContain('SRP-FN-BOOL-FLAG');
  expect(good).toEqual([]);
});

test('rejects wildcard re-exports as unbounded value export surfaces', () => {
  const findings = measurePackageSrpFindings(
    makePackage({
      modules: [{ path: 'src/barrel.ts', text: "export * from './a';" }],
    })
  );
  expect(findings.map((entry) => entry.rule)).toContain('SRP-MOD-EXPORTS');
});

test('enforces exact ratchet: blocks regressions and requires tightening when debt shrinks', () => {
  const target = makePackage({
    modules: [
      {
        path: 'src/a.ts',
        text: '// @io-wall-ok clock filesystem network\nexport const a = 1;',
      },
    ],
  });
  expect(
    evaluatePackageSrp({
      target,
      ratchet: { 'libs/billing-shared-ts': { 'SRP-MOD-IO-CAPS': 1 } },
    })
  ).toEqual([]);
  expect(
    evaluatePackageSrp({
      target,
      ratchet: {},
    }).length
  ).toBeGreaterThan(0);
  expect(
    evaluatePackageSrp({
      target: makePackage(),
      ratchet: { 'libs/billing-shared-ts': { 'SRP-MOD-IO-CAPS': 1 } },
    })[0]
  ).toContain('improved from ratcheted 1 to 0');
});

test('new factory-security-gate and srp-lint packages carry zero ratchet debt', () => {
  expect(
    WORKSPACE_SRP_RATCHET['libs/factory-security-gate-harness-ts']
  ).toBeUndefined();
  expect(WORKSPACE_SRP_RATCHET['libs/srp-lint-harness-ts']).toBeUndefined();
});
