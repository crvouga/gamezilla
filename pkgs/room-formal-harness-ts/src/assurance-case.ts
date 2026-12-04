// @io-wall-ok filesystem
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FORMAL_DIR, PACKAGE_ROOT } from './formal-tools';
import {
  anyOf,
  type Guard,
  list,
  literal,
  oneOf,
  optional,
  parseWith,
  shape,
  text,
} from './json-guard';
import { required } from './required';

export const CLASSIFICATIONS = [
  'machine-checked-proof',
  'bounded-model-checking',
  'runtime-enforced',
  'empirical',
  'external-assumption',
  'unverified',
] as const;

export type Classification = (typeof CLASSIFICATIONS)[number];

export type TestRole =
  | 'dst'
  | 'property'
  | 'differential'
  | 'conformance'
  | 'integration'
  | 'negative'
  | 'mutation'
  | 'budget'
  | 'unit';

export type Evidence =
  | {
      readonly kind: 'lean-theorem';
      readonly name: string;
      readonly classification: 'machine-checked-proof';
    }
  | {
      readonly kind: 'tla-property';
      readonly check: string;
      readonly name: string;
      readonly classification: 'bounded-model-checking';
    }
  | {
      readonly kind: 'tla-mutant';
      readonly check: string;
      readonly classification: 'bounded-model-checking';
    }
  | {
      readonly kind: 'runtime';
      readonly file: string;
      readonly symbol: string;
      readonly classification: 'runtime-enforced';
    }
  | {
      readonly kind: 'test';
      readonly role: TestRole;
      readonly file: string;
      readonly name: string;
      readonly classification: 'empirical';
    }
  | {
      readonly kind: 'assumption';
      readonly id: string;
      readonly classification: 'external-assumption';
    }
  | {
      readonly kind: 'unverified';
      readonly note: string;
      readonly classification: 'unverified';
    };

export type Invariant = {
  readonly id: string;
  readonly area: string;
  readonly statement: string;
  readonly claim: Classification;
  readonly evidence: readonly Evidence[];
  readonly limitations: readonly string[];
};

export type AssuranceCase = {
  readonly version: 1;
  readonly invariants: readonly Invariant[];
  readonly assumptions: readonly {
    readonly id: string;
    readonly statement: string;
  }[];
  readonly threats: readonly {
    readonly id: string;
    readonly threat: string;
    readonly control: 'prevented' | 'mitigated' | 'detectable' | 'out-of-scope';
    readonly invariants: readonly string[];
    readonly note: string;
  }[];
  readonly trustedComputingBase: readonly string[];
  readonly refinement: readonly {
    readonly from: string;
    readonly to: string;
    readonly mechanism: string;
    readonly classification: Classification;
  }[];
};

const classificationGuard: Guard<Classification> = oneOf(CLASSIFICATIONS);

const evidenceGuard: Guard<Evidence> = anyOf<Evidence>(
  shape({
    kind: literal('lean-theorem'),
    name: text,
    classification: literal('machine-checked-proof'),
  }),
  shape({
    kind: literal('tla-property'),
    check: text,
    name: text,
    classification: literal('bounded-model-checking'),
  }),
  shape({
    kind: literal('tla-mutant'),
    check: text,
    classification: literal('bounded-model-checking'),
  }),
  shape({
    kind: literal('runtime'),
    file: text,
    symbol: text,
    classification: literal('runtime-enforced'),
  }),
  shape({
    kind: literal('test'),
    role: oneOf<TestRole>([
      'dst',
      'property',
      'differential',
      'conformance',
      'integration',
      'negative',
      'mutation',
      'budget',
      'unit',
    ]),
    file: text,
    name: text,
    classification: literal('empirical'),
  }),
  shape({
    kind: literal('assumption'),
    id: text,
    classification: literal('external-assumption'),
  }),
  shape({
    kind: literal('unverified'),
    note: text,
    classification: literal('unverified'),
  })
);

const invariantGuard: Guard<Invariant> = shape({
  id: text,
  area: text,
  statement: text,
  claim: classificationGuard,
  evidence: list(evidenceGuard),
  limitations: list(text),
});

const assuranceCaseGuard: Guard<AssuranceCase> = shape({
  version: literal(1),
  invariants: list(invariantGuard),
  assumptions: list(shape({ id: text, statement: text })),
  threats: list(
    shape({
      id: text,
      threat: text,
      control: oneOf<AssuranceCase['threats'][number]['control']>([
        'prevented',
        'mitigated',
        'detectable',
        'out-of-scope',
      ]),
      invariants: list(text),
      note: text,
    })
  ),
  trustedComputingBase: list(text),
  refinement: list(
    shape({
      from: text,
      to: text,
      mechanism: text,
      classification: classificationGuard,
    })
  ),
});

export const REQUIRED_INVARIANTS: readonly string[] = [
  'AUTHORITY-INTEGRITY',
  'MATCH-SERVER-AUTHORITY',
  'SPACE-HOST-AUTHORITY',
  'GAME-RULE-VALIDITY',
  'STATE-CONSISTENCY',
  'ATOMIC-TRANSITIONS',
  'DETERMINISTIC-EXECUTION',
  'IDEMPOTENT-EFFECTS',
  'MESSAGE-ORDERING',
  'PARTICIPANT-ISOLATION',
  'INFORMATION-CONFIDENTIALITY',
  'PERSISTENCE-DURABILITY',
  'SYNCHRONIZATION',
  'RECOVERY-RECONNECTION',
  'OFFLINE-OPERATION',
  'LIFECYCLE',
  'RESULT-INTEGRITY',
  'RESOURCE-BOUNDS',
  'PROTOCOL-COMPATIBILITY',
  'ADAPTER-CONTRACT',
  'LIVENESS',
];

const STRENGTH: readonly Classification[] = [
  'machine-checked-proof',
  'bounded-model-checking',
  'runtime-enforced',
  'empirical',
  'external-assumption',
  'unverified',
];

const KIND_CLASSIFICATION: Readonly<Record<Evidence['kind'], Classification>> =
  {
    'lean-theorem': 'machine-checked-proof',
    'tla-property': 'bounded-model-checking',
    'tla-mutant': 'bounded-model-checking',
    runtime: 'runtime-enforced',
    test: 'empirical',
    assumption: 'external-assumption',
    unverified: 'unverified',
  };

export const ASSURANCE_CASE_PATH = join(FORMAL_DIR, 'assurance-case.json');
const REPO_ROOT = join(PACKAGE_ROOT, '../..');

export function loadAssuranceCase(
  path: string = ASSURANCE_CASE_PATH
): AssuranceCase {
  return parseWith(
    assuranceCaseGuard,
    JSON.parse(readFileSync(path, 'utf8')),
    path
  );
}

export function strongest(evidence: readonly Evidence[]): Classification {
  const best = evidence.reduce(
    (rank, item) => Math.min(rank, STRENGTH.indexOf(item.classification)),
    STRENGTH.length - 1
  );
  return required(STRENGTH[best], 'the strongest classification');
}

export type SourceReader = {
  readonly exists: (path: string) => boolean;
  readonly read: (path: string) => string;
};

export const wallSource: SourceReader = {
  exists: (path) => existsSync(join(REPO_ROOT, path)),
  read: (path) => readFileSync(join(REPO_ROOT, path), 'utf8'),
};

export type TlaCheck = {
  readonly id: string;
  readonly kind: string;
  readonly properties?: readonly string[];
  readonly violates?: string;
};

export const tlaCheckGuard: Guard<TlaCheck> = shape({
  id: text,
  kind: text,
  properties: optional(list(text)),
  violates: optional(text),
});

export type Context = {
  readonly source: SourceReader;
  readonly leanTheorems: ReadonlySet<string>;
  readonly leanSource: string;
  readonly tlaSource: string;
  readonly tlaChecks: ReadonlyMap<string, TlaCheck>;
};

type Problems = readonly string[];

function checkTlaProperty(
  id: string,
  item: Extract<Evidence, { kind: 'tla-property' }>,
  context: Context
): Problems {
  const check = context.tlaChecks.get(item.check);
  if (check === undefined) return [`${id}: no TLC check ${item.check}`];
  if (check.kind === 'mutant')
    return [`${id}: ${item.check} is a mutant, not a passing check`];
  const problems: string[] = [];
  if (!check.properties?.includes(item.name))
    problems.push(`${id}: check ${item.check} does not verify ${item.name}`);
  if (!new RegExp(`^${item.name}\\b`, 'm').test(context.tlaSource))
    problems.push(`${id}: room.tla does not define ${item.name}`);
  return problems;
}

function checkTlaMutant(
  id: string,
  item: Extract<Evidence, { kind: 'tla-mutant' }>,
  context: Context
): Problems {
  const check = context.tlaChecks.get(item.check);
  return check?.kind === 'mutant'
    ? []
    : [`${id}: ${item.check} is not a TLC mutant check`];
}

function checkFileMention(
  id: string,
  mention: { file: string; needle: string; label: string },
  context: Context
): Problems {
  if (!context.source.exists(mention.file))
    return [`${id}: missing ${mention.file}`];
  return context.source.read(mention.file).includes(mention.needle)
    ? []
    : [`${id}: ${mention.file} has no ${mention.label} ${mention.needle}`];
}

function checkLeanTheorem(
  id: string,
  item: Extract<Evidence, { kind: 'lean-theorem' }>,
  context: Context
): Problems {
  const statedName = item.name.replace(/^roomproofs\./, '');
  return [
    ...(context.leanTheorems.has(item.name)
      ? []
      : [`${id}: manifest has no Lean theorem ${item.name}`]),
    ...(new RegExp(`theorem\\s+${statedName}\\b`).test(context.leanSource)
      ? []
      : [`${id}: Lean sources do not state ${item.name}`]),
  ];
}

function checkAssumption(
  id: string,
  item: Extract<Evidence, { kind: 'assumption' }>,
  assumptions: ReadonlySet<string>
): Problems {
  return assumptions.has(item.id)
    ? []
    : [`${id}: unknown assumption ${item.id}`];
}

function checkUnverified(
  invariant: Invariant,
  item: Extract<Evidence, { kind: 'unverified' }>
): Problems {
  return invariant.limitations.some((limit) => limit.includes(item.note))
    ? []
    : [`${invariant.id}: unverified note must be a stated limitation`];
}

function kindProblems(
  invariant: Invariant,
  item: Evidence,
  context: Context,
  assumptions: ReadonlySet<string>
): Problems {
  const id = invariant.id;
  switch (item.kind) {
    case 'lean-theorem':
      return checkLeanTheorem(id, item, context);
    case 'tla-property':
      return checkTlaProperty(id, item, context);
    case 'tla-mutant':
      return checkTlaMutant(id, item, context);
    case 'runtime':
      return checkFileMention(
        id,
        { file: item.file, needle: item.symbol, label: 'symbol' },
        context
      );
    case 'test':
      return checkFileMention(
        id,
        { file: item.file, needle: item.name, label: 'test named' },
        context
      );
    case 'assumption':
      return checkAssumption(id, item, assumptions);
    case 'unverified':
      return checkUnverified(invariant, item);
  }
}

function checkEvidence(
  invariant: Invariant,
  item: Evidence,
  context: Context,
  assumptions: ReadonlySet<string>
): Problems {
  const classified: Problems =
    item.classification === KIND_CLASSIFICATION[item.kind]
      ? []
      : [
          `${invariant.id}: ${item.kind} evidence cannot be ${item.classification}`,
        ];
  return [
    ...classified,
    ...kindProblems(invariant, item, context, assumptions),
  ];
}

function invariantProblems(
  assurance: AssuranceCase,
  context: Context
): { readonly problems: Problems; readonly cited: ReadonlySet<string> } {
  const problems: string[] = [];
  const ids = assurance.invariants.map((invariant) => invariant.id);
  if (new Set(ids).size !== ids.length)
    problems.push('duplicate invariant ids');
  for (const required of REQUIRED_INVARIANTS)
    if (!ids.includes(required)) problems.push(`missing invariant ${required}`);
  const assumptions = new Set(assurance.assumptions.map((a) => a.id));
  const cited = new Set<string>();
  for (const invariant of assurance.invariants) {
    if (invariant.statement.trim().length === 0)
      problems.push(`${invariant.id}: empty statement`);
    if (invariant.evidence.length === 0)
      problems.push(`${invariant.id}: no evidence`);
    if (invariant.claim !== strongest(invariant.evidence))
      problems.push(
        `${invariant.id}: claims ${invariant.claim} but the strongest evidence is ${strongest(invariant.evidence)}`
      );
    for (const item of invariant.evidence) {
      if (item.kind === 'assumption') cited.add(item.id);
      problems.push(...checkEvidence(invariant, item, context, assumptions));
    }
  }
  return { problems, cited };
}

export function assuranceViolations(
  assurance: AssuranceCase,
  context: Context
): Problems {
  const { problems, cited } = invariantProblems(assurance, context);
  const ids = new Set(assurance.invariants.map((invariant) => invariant.id));
  const dangling = assurance.assumptions
    .filter((assumption) => !cited.has(assumption.id))
    .map((assumption) => `assumption ${assumption.id} supports no invariant`);
  const threats = assurance.threats.flatMap((threat) =>
    threat.invariants
      .filter((id) => !ids.has(id))
      .map((id) => `threat ${threat.id} cites unknown invariant ${id}`)
  );
  return [
    ...problems,
    ...dangling,
    ...threats,
    ...(assurance.trustedComputingBase.length === 0
      ? ['empty trusted computing base']
      : []),
  ];
}
