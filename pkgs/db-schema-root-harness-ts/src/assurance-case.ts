// @io-wall-ok filesystem
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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

export type TestRole =
  | 'dst'
  | 'property'
  | 'differential'
  | 'integration'
  | 'negative'
  | 'mutation'
  | 'unit';

export type Evidence =
  | {
      readonly kind: 'lean-theorem';
      readonly name: string;
      readonly classification: 'machine-checked-proof';
    }
  | {
      readonly kind: 'tla-property';
      readonly config: string;
      readonly name: string;
      readonly bounds: string;
      readonly classification: 'bounded-model-checking';
    }
  | {
      readonly kind: 'tla-mutation';
      readonly config: string;
      readonly name: string;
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
      readonly kind: 'refinement';
      readonly file: string;
      readonly name: string;
      readonly classification: 'machine-checked-refinement';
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

export function leanTheorems(source: string): ReadonlySet<string> {
  return new Set(
    [...source.matchAll(/^theorem\s+([A-Za-z0-9_.']+)/gm)].map(
      (match) => match[1] as string
    )
  );
}

export function leanOpConstructors(source: string): readonly string[] {
  const block =
    /inductive Op where\n([\s\S]*?)\n\nstructure/.exec(source)?.[1] ?? '';
  return [...block.matchAll(/^\s+\|\s+(\w+)/gm)].map((m) => m[1] as string);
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
      : [
          `${id}: ${item.kind} evidence cannot be classified ${item.classification}`,
        ];
  switch (item.kind) {
    case 'lean-theorem':
      return [...classified, ...checkLean(id, item, context)];
    case 'tla-property':
      return [...classified, ...checkTla(id, item, context)];
    case 'tla-mutation':
      return [...classified, ...checkMutation(id, item, context)];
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
    case 'refinement':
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
        : [
            ...classified,
            `${id}: unverified note must also be a stated limitation`,
          ];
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
  if (!(SERVER_OPERATION_KINDS as readonly string[]).includes(entry.kind))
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
    CLIENT_OPERATION_KINDS.includes(entry.kind as never) &&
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
