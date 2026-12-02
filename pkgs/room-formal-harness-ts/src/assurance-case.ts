// @io-wall-ok filesystem
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FORMAL_DIR, PACKAGE_ROOT } from './formal-tools';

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
  return JSON.parse(readFileSync(path, 'utf8')) as AssuranceCase;
}

export function strongest(evidence: readonly Evidence[]): Classification {
  let best = STRENGTH.length - 1;
  for (const item of evidence) {
    const rank = STRENGTH.indexOf(item.classification);
    if (rank < best) best = rank;
  }
  return STRENGTH[best] as Classification;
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

function checkEvidence(
  invariant: Invariant,
  item: Evidence,
  context: Context,
  assumptions: ReadonlySet<string>
): Problems {
  const id = invariant.id;
  const classified: Problems =
    item.classification === KIND_CLASSIFICATION[item.kind]
      ? []
      : [`${id}: ${item.kind} evidence cannot be ${item.classification}`];
  switch (item.kind) {
    case 'lean-theorem':
      return [
        ...classified,
        ...(context.leanTheorems.has(item.name)
          ? []
          : [`${id}: manifest has no Lean theorem ${item.name}`]),
        ...(new RegExp(
          `theorem\\s+${item.name.replace(/^roomproofs\./, '')}\\b`
        ).test(context.leanSource)
          ? []
          : [`${id}: Lean sources do not state ${item.name}`]),
      ];
    case 'tla-property':
      return [...classified, ...checkTlaProperty(id, item, context)];
    case 'tla-mutant':
      return [...classified, ...checkTlaMutant(id, item, context)];
    case 'runtime':
      return [
        ...classified,
        ...checkFileMention(
          id,
          { file: item.file, needle: item.symbol, label: 'symbol' },
          context
        ),
      ];
    case 'test':
      return [
        ...classified,
        ...checkFileMention(
          id,
          { file: item.file, needle: item.name, label: 'test named' },
          context
        ),
      ];
    case 'assumption':
      return assumptions.has(item.id)
        ? classified
        : [...classified, `${id}: unknown assumption ${item.id}`];
    case 'unverified':
      return invariant.limitations.some((limit) => limit.includes(item.note))
        ? classified
        : [...classified, `${id}: unverified note must be a stated limitation`];
  }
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
