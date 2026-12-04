import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  BINDING_KINDS,
  type BindingKind,
  bindingProblems,
  contextEntryProblem,
  specsRootEntryProblem,
} from './spec-kinds';

const DMN: BindingKind = present(
  BINDING_KINDS.find((k) => k.field === 'decisions'),
  'the decision binding kind'
);

describe('specs/ layout', () => {
  test('the root holds contexts and the declared whole-product specs', () => {
    for (const name of [
      'ubiquitous-language.yml',
      'conformance.yaml',
      'product.machine.json',
      'journeys.yaml',
    ]) {
      expect(specsRootEntryProblem(name, false)).toBeNull();
    }
    expect(specsRootEntryProblem('README.md', false)).toContain(
      'specs/README.md: specs/ holds only <context>/ directories'
    );
    expect(specsRootEntryProblem('billing', true)).toBeNull();
    expect(specsRootEntryProblem('notes.txt', false)).toContain(
      'specs/notes.txt: specs/ holds only <context>/ directories'
    );
  });

  test('a context holds only spec kinds that run, flat', () => {
    for (const name of [
      'ubiquitous-language.yml',
      'a.feature',
      'a.qnt',
      'access.dmn',
      'spaces.als',
      'note-delivery.openslo.yaml',
    ]) {
      expect(contextEntryProblem('billing', name, false)).toBeNull();
    }
    expect(contextEntryProblem('billing', 'nested', true)).toBe(
      'specs/billing/nested/: specs/billing/ is flat — no nested directories'
    );
    expect(contextEntryProblem('billing', 'README.md', false)).toContain(
      'a context holds only'
    );
    expect(contextEntryProblem('billing', 'other.yaml', false)).toContain(
      'a context holds only'
    );
  });

  test('grammars and schemas are refused until a runner verifies them', () => {
    for (const name of ['query.ebnf', 'invoice.schema.json']) {
      expect(contextEntryProblem('billing', name, false)).toContain(
        'no runner verifications'
      );
    }
  });
});

describe('bindingProblems', () => {
  const binding = (path: string, stem: string) => ({
    path,
    text: `bindDecision({ spec: '${stem}', decide: () => 'yes' });`,
  });

  test('one binding per spec with an entry is clean', () => {
    expect(
      bindingProblems({
        dir: 'libs/billing-harness-ts',
        kind: DMN,
        specs: ['specs/billing/access.dmn'],
        files: [
          {
            path: 'libs/billing-harness-ts/tests/dmn/billing.ts',
            text: "import './access.binding';",
          },
          binding(
            'libs/billing-harness-ts/tests/dmn/access.binding.ts',
            'access'
          ),
        ],
        hasEntry: true,
      })
    ).toEqual([]);
  });

  test('a missing entry, a missing, doubled or stray binding are named', () => {
    const problems = bindingProblems({
      dir: 'libs/billing-harness-ts',
      kind: DMN,
      specs: ['specs/billing/access.dmn', 'specs/billing/refunds.dmn'],
      files: [
        binding('libs/billing-harness-ts/tests/dmn/a.binding.ts', 'refunds'),
        binding('libs/billing-harness-ts/tests/dmn/b.binding.ts', 'refunds'),
        binding('libs/billing-harness-ts/tests/dmn/c.binding.ts', 'gone'),
      ],
      hasEntry: false,
    });
    expect(problems).toEqual([
      'libs/billing-harness-ts: runs decision tables (*.dmn) but has no tests/dmn/index.ts loading their bindings',
      "specs/billing/access.dmn: no binding — add libs/billing-harness-ts/tests/dmn/access.binding.ts with spec: 'access' (tests/dmn/index.ts loads every *.binding.ts)",
      'specs/billing/refunds.dmn: bound more than once (libs/billing-harness-ts/tests/dmn/a.binding.ts, libs/billing-harness-ts/tests/dmn/b.binding.ts)',
      'libs/billing-harness-ts/tests/dmn/c.binding.ts: binds decision table "gone", which is not a specs/<domain>/gone.dmn this package runs',
    ]);
  });

  test('two specs of one package sharing a name are refused', () => {
    expect(
      bindingProblems({
        dir: 'libs/a',
        kind: DMN,
        specs: ['specs/a/access.dmn', 'specs/b/access.dmn'],
        files: [binding('libs/a/tests/dmn/access.binding.ts', 'access')],
        hasEntry: true,
      })
    ).toContainEqual(
      'specs/a/access.dmn, specs/b/access.dmn: decision tables of one package share the name "access" — a binding names one'
    );
  });
});
