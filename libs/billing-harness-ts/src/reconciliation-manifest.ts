// @io-wall-ok filesystem

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RECONCILIATION_TLA_DIR, type Simulation } from './reconciliation-tlc';

const CHECK_KINDS = ['safety', 'liveness', 'mutant'] as const;
const CHECK_ROLES = ['mutant', 'witness'] as const;
const CHECK_EXPECTATIONS = ['pass', 'violation'] as const;

export type ManifestCheck = {
  readonly id: string;
  readonly config: string;
  readonly kind: (typeof CHECK_KINDS)[number];
  readonly properties: readonly string[];
  readonly violates?: string;
  readonly violationMessage?: string;
  readonly role?: (typeof CHECK_ROLES)[number];
  readonly expect: (typeof CHECK_EXPECTATIONS)[number];
};

export type ReconciliationManifest = {
  readonly checks: readonly ManifestCheck[];
  readonly nightly: readonly ManifestCheck[];
  readonly conformance: {
    readonly witnesses: readonly string[];
    readonly simulation: Simulation;
  };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number';
}

function isArrayOf<Item>(
  value: unknown,
  guard: (item: unknown) => item is Item
): value is readonly Item[] {
  return Array.isArray(value) && value.every(guard);
}

function isOneOf<Option extends string>(
  options: readonly Option[],
  value: unknown
): value is Option {
  return options.some((option) => option === value);
}

function isOptional(
  value: unknown,
  guard: (item: unknown) => boolean
): boolean {
  return value === undefined || guard(value);
}

function isManifestCheck(value: unknown): value is ManifestCheck {
  return (
    isRecord(value) &&
    isString(value['id']) &&
    isString(value['config']) &&
    isOneOf(CHECK_KINDS, value['kind']) &&
    isArrayOf(value['properties'], isString) &&
    isOptional(value['violates'], isString) &&
    isOptional(value['violationMessage'], isString) &&
    isOptional(value['role'], (role) => isOneOf(CHECK_ROLES, role)) &&
    isOneOf(CHECK_EXPECTATIONS, value['expect'])
  );
}

function isSimulation(value: unknown): value is Simulation {
  return (
    isRecord(value) &&
    isString(value['config']) &&
    isNumber(value['traces']) &&
    isNumber(value['depth']) &&
    isNumber(value['seed'])
  );
}

function isConformance(
  value: unknown
): value is ReconciliationManifest['conformance'] {
  return (
    isRecord(value) &&
    isArrayOf(value['witnesses'], isString) &&
    isSimulation(value['simulation'])
  );
}

export function isReconciliationManifest(
  value: unknown
): value is ReconciliationManifest {
  return (
    isRecord(value) &&
    isArrayOf(value['checks'], isManifestCheck) &&
    isArrayOf(value['nightly'], isManifestCheck) &&
    isConformance(value['conformance'])
  );
}

export function readReconciliationManifest(): ReconciliationManifest {
  const parsed: unknown = JSON.parse(
    readFileSync(join(RECONCILIATION_TLA_DIR, 'manifest.json'), 'utf8')
  );
  if (!isReconciliationManifest(parsed))
    throw new Error(
      'formal/tla/manifest.json does not match the reconciliation manifest shape'
    );
  return parsed;
}
