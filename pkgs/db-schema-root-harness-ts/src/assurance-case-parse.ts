// @io-wall-ok filesystem
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type AssuranceCase,
  CLASSIFICATIONS,
  type Evidence,
  type Invariant,
  type OperationEntry,
  TEST_ROLES,
} from './assurance-case';
import { FORMAL_ROOT } from './toolchain';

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
