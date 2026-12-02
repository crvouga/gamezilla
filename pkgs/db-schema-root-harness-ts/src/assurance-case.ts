// @io-wall-ok filesystem
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  CLIENT_OPERATION_KINDS,
  SERVER_OPERATION_KINDS,
} from '@pkgs/db-schema-root-shared-ts/operations';
import { FORMAL_ROOT, REPO_ROOT } from './toolchain';

export const CLASSIFICATIONS = [
  'machine-checked-proof',
  'bounded-model-checking',
  'machine-checked-refinement',
  'runtime-enforced',
  'empirical',
  'external-assumption',
  'unverified',
] as const;

export type Classification = (typeof CLASSIFICATIONS)[number];

export const TEST_ROLES = [
  'dst',
  'property',
  'differential',
  'integration',
  'negative',
  'mutation',
  'unit',
] as const;

export type TestRole = (typeof TEST_ROLES)[number];

// The classification of each item is the claim it makes. assuranceViolations
// checks that claim against the kind of the item, so the type admits every
// classification and the check reports the mismatches.
export type Evidence =
  | {
      readonly kind: 'lean-theorem';
      readonly name: string;
      readonly classification: Classification;
    }
  | {
      readonly kind: 'tla-property';
      readonly config: string;
      readonly name: string;
      readonly bounds: string;
      readonly classification: Classification;
    }
  | {
      readonly kind: 'tla-mutation';
      readonly config: string;
      readonly name: string;
      readonly classification: Classification;
    }
  | {
      readonly kind: 'runtime';
      readonly file: string;
      readonly symbol: string;
      readonly classification: Classification;
    }
  | {
      readonly kind: 'test';
      readonly role: TestRole;
      readonly file: string;
      readonly name: string;
      readonly classification: Classification;
    }
  | {
      readonly kind: 'refinement';
      readonly file: string;
      readonly name: string;
      readonly classification: Classification;
    }
  | {
      readonly kind: 'assumption';
      readonly id: string;
      readonly classification: Classification;
    }
  | {
      readonly kind: 'unverified';
      readonly note: string;
      readonly classification: Classification;
    };

export type Invariant = {
  readonly id: string;
  readonly area: string;
  readonly statement: string;
  readonly claim: Classification;
  readonly evidence: readonly Evidence[];
  readonly limitations: readonly string[];
};

export type OperationEntry = {
  readonly kind: string;
  readonly leanOp: string;
  readonly engines: readonly ('postgres' | 'sqlite')[];
  readonly tests: readonly string[];
};

export type AssuranceCase = {
  readonly version: 1;
  readonly invariants: readonly Invariant[];
  readonly operations: readonly OperationEntry[];
  readonly assumptions: readonly {
    readonly id: string;
    readonly statement: string;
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
  'ATOMICITY',
  'BACKWARD-COMPATIBILITY',
  'DATA-PRESERVATION',
  'IDEMPOTENCY',
  'DETERMINISM',
  'CONCURRENCY',
  'CONVERGENCE',
  'FAIL-CLOSED',
  'NO-DOWNGRADE',
  'ROLLBACK-WITHOUT-DATABASE-ROLLBACK',
  'UNSAFE-OPERATIONS-UNREPRESENTABLE',
  'CROSS-DATABASE',
  'ENGINE-SEMANTICS',
];

const STRENGTH: readonly Classification[] = [
  'machine-checked-proof',
  'machine-checked-refinement',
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
    'tla-mutation': 'bounded-model-checking',
    runtime: 'runtime-enforced',
    test: 'empirical',
    refinement: 'machine-checked-refinement',
    assumption: 'external-assumption',
    unverified: 'unverified',
  };

export const ASSURANCE_CASE_PATH = join(FORMAL_ROOT, 'assurance-case.json');

type Fields = Readonly<Record<string, unknown>>;

type Parser<T> = (value: unknown, what: string) => T;

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const stringValue: Parser<string> = (value, what) => {
  if (typeof value === 'string') return value;
  throw new Error(`${what} must be a string`);
};

function oneOf<T extends string>(allowed: readonly T[]): Parser<T> {
  return (value, what) => {
    const found = allowed.find((candidate) => candidate === value);
    if (found === undefined)
      throw new Error(`${what} must be one of ${allowed.join(', ')}`);
    return found;
  };
}

function listOf<T>(item: Parser<T>): Parser<readonly T[]> {
  return (value, what) => {
    if (!Array.isArray(value)) throw new Error(`${what} must be a list`);
    return value.map((entry, at) => item(entry, `${what}[${String(at)}]`));
  };
}

function objectOf<T>(parse: (fields: Fields, what: string) => T): Parser<T> {
  return (value, what) => {
    if (!isFields(value)) throw new Error(`${what} must be an object`);
    return parse(value, what);
  };
}

function field<T>(
  fields: Fields,
  key: string,
  what: string,
  parse: Parser<T>
): T {
  return parse(fields[key], `${what}.${key}`);
}

const VERSION: Parser<1> = (value, what) => {
  if (value === 1) return 1;
  throw new Error(`${what} must be version 1`);
};

const CLASSIFICATION = oneOf(CLASSIFICATIONS);

const EVIDENCE_KINDS = [
  'lean-theorem',
  'tla-property',
  'tla-mutation',
  'runtime',
  'test',
  'refinement',
  'assumption',
  'unverified',
] as const satisfies readonly Evidence['kind'][];

function evidenceOf(fields: Fields, what: string): Evidence {
  const kind = field(fields, 'kind', what, oneOf(EVIDENCE_KINDS));
  const classification = field(fields, 'classification', what, CLASSIFICATION);
  const text = (key: string): string => field(fields, key, what, stringValue);
  switch (kind) {
    case 'lean-theorem':
      return { kind, name: text('name'), classification };
    case 'tla-property':
      return {
        kind,
        config: text('config'),
        name: text('name'),
        bounds: text('bounds'),
        classification,
      };
    case 'tla-mutation':
      return {
        kind,
        config: text('config'),
        name: text('name'),
        classification,
      };
    case 'runtime':
      return {
        kind,
        file: text('file'),
        symbol: text('symbol'),
        classification,
      };
    case 'test':
      return {
        kind,
        role: field(fields, 'role', what, oneOf(TEST_ROLES)),
        file: text('file'),
        name: text('name'),
        classification,
      };
    case 'refinement':
      return { kind, file: text('file'), name: text('name'), classification };
    case 'assumption':
      return { kind, id: text('id'), classification };
    case 'unverified':
      return { kind, note: text('note'), classification };
  }
}

const parseEvidence: Parser<Evidence> = objectOf(evidenceOf);

const invariantOf: Parser<Invariant> = objectOf((fields, what) => {
  const text = (key: string): string => field(fields, key, what, stringValue);
  return {
    id: text('id'),
    area: text('area'),
    statement: text('statement'),
    claim: field(fields, 'claim', what, CLASSIFICATION),
    evidence: field(fields, 'evidence', what, listOf(parseEvidence)),
    limitations: field(fields, 'limitations', what, listOf(stringValue)),
  };
});

const operationOf: Parser<OperationEntry> = objectOf((fields, what) => {
  const text = (key: string): string => field(fields, key, what, stringValue);
  return {
    kind: text('kind'),
    leanOp: text('leanOp'),
    engines: field(
      fields,
      'engines',
      what,
      listOf(oneOf(['postgres', 'sqlite'] as const))
    ),
    tests: field(fields, 'tests', what, listOf(stringValue)),
  };
});

const assumptionOf: Parser<AssuranceCase['assumptions'][number]> = objectOf(
  (fields, what) => ({
    id: field(fields, 'id', what, stringValue),
    statement: field(fields, 'statement', what, stringValue),
  })
);

const refinementOf: Parser<AssuranceCase['refinement'][number]> = objectOf(
  (fields, what) => ({
    from: field(fields, 'from', what, stringValue),
    to: field(fields, 'to', what, stringValue),
    mechanism: field(fields, 'mechanism', what, stringValue),
    classification: field(fields, 'classification', what, CLASSIFICATION),
  })
);

const assuranceCaseOf: Parser<AssuranceCase> = objectOf((fields, what) => ({
  version: field(fields, 'version', what, VERSION),
  invariants: field(fields, 'invariants', what, listOf(invariantOf)),
  operations: field(fields, 'operations', what, listOf(operationOf)),
  assumptions: field(fields, 'assumptions', what, listOf(assumptionOf)),
  trustedComputingBase: field(
    fields,
    'trustedComputingBase',
    what,
    listOf(stringValue)
  ),
  refinement: field(fields, 'refinement', what, listOf(refinementOf)),
}));

/** Validates untrusted JSON into an AssuranceCase, failing with the path of the first wrong field. */
export function parseAssuranceCase(value: unknown): AssuranceCase {
  return assuranceCaseOf(value, 'assurance case');
}

export function loadAssuranceCase(
  path: string = ASSURANCE_CASE_PATH
): AssuranceCase {
  return parseAssuranceCase(JSON.parse(readFileSync(path, 'utf8')));
}

export function strongest(evidence: readonly Evidence[]): Classification {
  let best = STRENGTH.length - 1;
  for (const item of evidence) {
    const rank = STRENGTH.indexOf(item.classification);
    if (rank < best) best = rank;
  }
  return present(STRENGTH[best], 'strongest classification');
}

export function leanTheorems(source: string): ReadonlySet<string> {
  return new Set(
    [...source.matchAll(/^theorem\s+([A-Za-z0-9_.']+)/gm)].map((match) =>
      present(match[1], 'theorem name')
    )
  );
}

export function leanOpConstructors(source: string): readonly string[] {
  const block =
    /inductive Op where\n([\s\S]*?)\n\nstructure/.exec(source)?.[1] ?? '';
  return [...block.matchAll(/^\s+\|\s+(\w+)/gm)].map((m) =>
    present(m[1], 'operation constructor')
  );
}

export type SourceReader = {
  readonly exists: (path: string) => boolean;
  readonly read: (path: string) => string;
};

export const wallSource: SourceReader = {
  exists: (path) => existsSync(join(REPO_ROOT, path)),
  read: (path) => readFileSync(join(REPO_ROOT, path), 'utf8'),
};

type Context = {
  readonly source: SourceReader;
  readonly leanSources: readonly string[];
  readonly tlaSource: string;
  readonly cfgs: ReadonlyMap<string, string>;
};

type Problems = readonly string[];

type EvidenceCheck<K extends Evidence['kind']> = (
  id: string,
  item: Extract<Evidence, { kind: K }>,
  context: Context
) => Problems;

const checkLean: EvidenceCheck<'lean-theorem'> = (id, item, context) => {
  const short = item.name.replace(/^DbSchema\./, '');
  return context.leanSources.some((text) => leanTheorems(text).has(short))
    ? []
    : [`${id}: no Lean theorem ${item.name}`];
};

const checkTla: EvidenceCheck<'tla-property'> = (id, item, context) => {
  const cfg = context.cfgs.get(item.config);
  const problems: string[] = [];
  if (cfg === undefined) problems.push(`${id}: no TLC config ${item.config}`);
  else if (!new RegExp(`\\b${item.name}\\b`).test(cfg))
    problems.push(`${id}: ${item.config}.cfg does not check ${item.name}`);
  if (!new RegExp(`^${item.name}\\b`, 'm').test(context.tlaSource))
    problems.push(`${id}: reconcile.tla does not define ${item.name}`);
  return problems;
};

const checkMutation: EvidenceCheck<'tla-mutation'> = (id, item, context) =>
  context.cfgs.has(item.config) ? [] : [`${id}: no TLC config ${item.config}`];

function checkFileMention(
  id: string,
  mention: {
    readonly file: string;
    readonly needle: string;
    readonly label: string;
  },
  context: Context
): Problems {
  const { file, needle, label } = mention;
  if (!context.source.exists(file)) return [`${id}: missing ${file}`];
  return context.source.read(file).includes(needle)
    ? []
    : [`${id}: ${file} has no ${label} ${needle}`];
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
    : [`${invariant.id}: unverified note must also be a stated limitation`];
}

function classificationProblems(id: string, item: Evidence): Problems {
  return item.classification === KIND_CLASSIFICATION[item.kind]
    ? []
    : [
        `${id}: ${item.kind} evidence cannot be classified ${item.classification}`,
      ];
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
      return checkLean(id, item, context);
    case 'tla-property':
      return checkTla(id, item, context);
    case 'tla-mutation':
      return checkMutation(id, item, context);
    case 'runtime':
      return checkFileMention(
        id,
        { file: item.file, needle: item.symbol, label: 'symbol' },
        context
      );
    case 'test':
    case 'refinement':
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
  return [
    ...classificationProblems(invariant.id, item),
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
  for (const required of REQUIRED_INVARIANTS) {
    if (!ids.includes(required)) problems.push(`missing invariant ${required}`);
  }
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

function operationEntryProblems(
  entry: OperationEntry,
  constructors: readonly string[],
  context: Context
): Problems {
  const problems: string[] = [];
  if (!SERVER_OPERATION_KINDS.includes(entry.kind))
    problems.push(`assurance entry for unknown operation ${entry.kind}`);
  if (!constructors.includes(entry.leanOp))
    problems.push(
      `operation ${entry.kind}: Lean has no constructor ${entry.leanOp}`
    );
  if (entry.tests.length === 0)
    problems.push(`operation ${entry.kind}: no implementation tests`);
  for (const file of entry.tests) {
    if (!context.source.exists(file))
      problems.push(`operation ${entry.kind}: missing ${file}`);
  }
  if (
    CLIENT_OPERATION_KINDS.includes(entry.kind) &&
    !entry.engines.includes('sqlite')
  )
    problems.push(
      `operation ${entry.kind} is a client operation without a sqlite entry`
    );
  return problems;
}

function operationProblems(
  assurance: AssuranceCase,
  context: Context
): Problems {
  const problems: string[] = [];
  const constructors = leanOpConstructors(
    context.leanSources.find((text) => text.includes('inductive Op where')) ??
      ''
  );
  const documented = new Set(assurance.operations.map((entry) => entry.kind));
  for (const kind of SERVER_OPERATION_KINDS) {
    if (!documented.has(kind))
      problems.push(`operation ${kind} has no assurance entry`);
  }
  for (const entry of assurance.operations)
    problems.push(...operationEntryProblems(entry, constructors, context));
  for (const constructor of constructors) {
    if (!assurance.operations.some((entry) => entry.leanOp === constructor))
      problems.push(`Lean operation ${constructor} has no assurance entry`);
  }
  return problems;
}

export function assuranceViolations(
  assurance: AssuranceCase,
  context: Context
): Problems {
  const { problems, cited } = invariantProblems(assurance, context);
  const dangling = assurance.assumptions
    .filter((assumption) => !cited.has(assumption.id))
    .map((assumption) => `assumption ${assumption.id} supports no invariant`);
  const empty =
    assurance.trustedComputingBase.length === 0
      ? ['empty trusted computing base']
      : [];
  return [
    ...problems,
    ...dangling,
    ...empty,
    ...operationProblems(assurance, context),
  ];
}
