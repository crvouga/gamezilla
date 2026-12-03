import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { FormulaWire } from './formula-wire';
import { assertFormula, assertWireFormula } from './formula-wire';
import {
  MATCHMAKING_MAX_GROUP_SIZE,
  MATCHMAKING_MIN_GROUP_SIZE,
  MATCHMAKING_PAYLOAD_LIMITS,
} from './payload-limits';
import type { DistanceFormula } from './types';

export const MAX_FORMULAS_PER_PARTICIPANT = 8;

export type InsertJoinAttrs = {
  readonly groupSize: number;
  readonly metadata: Record<string, unknown> | null;
};

export function resolveGroupSize(
  value: number | undefined,
  label: string
): number {
  if (value === undefined) return MATCHMAKING_MIN_GROUP_SIZE;
  assert.ok(Number.isInteger(value), `${label}: groupSize must be an integer`, {
    groupSize: value,
  });
  assert.ok(
    value >= MATCHMAKING_MIN_GROUP_SIZE && value <= MATCHMAKING_MAX_GROUP_SIZE,
    `${label}: groupSize must be between ${String(MATCHMAKING_MIN_GROUP_SIZE)} and ${String(MATCHMAKING_MAX_GROUP_SIZE)}`,
    { groupSize: value }
  );
  return value;
}

const METADATA_UTF8 = new TextEncoder();

export function resolveMetadata(
  value: Record<string, unknown> | null | undefined,
  label: string
): Record<string, unknown> | null {
  if (value === undefined || value === null) return null;
  assert.record(value, `${label}: metadata must be a plain object or null`);
  const encoded = JSON.stringify(value);
  const bytes = METADATA_UTF8.encode(encoded).length;
  assert.ok(
    bytes <= MATCHMAKING_PAYLOAD_LIMITS.maxMetadataBytes,
    `${label}: metadata JSON must be at most ${String(MATCHMAKING_PAYLOAD_LIMITS.maxMetadataBytes)} bytes (UTF-8)`,
    { bytes }
  );
  return value;
}

export function resolveJoinAttrs(
  input: {
    readonly groupSize?: number;
    readonly metadata?: Record<string, unknown> | null;
  },
  label: string
): InsertJoinAttrs {
  return {
    groupSize: resolveGroupSize(input.groupSize, label),
    metadata: resolveMetadata(input.metadata, label),
  };
}

function assertFormulasShape(
  formulas: readonly unknown[] | undefined,
  label: string
): asserts formulas is readonly unknown[] {
  assert.array(formulas, `${label}: formulas must be an array`);
  assert.ok(formulas.length > 0, `${label}: formulas must be non-empty`);
  assert.ok(
    formulas.length <= MAX_FORMULAS_PER_PARTICIPANT,
    `${label}: formulas must contain at most ${String(MAX_FORMULAS_PER_PARTICIPANT)} entries`,
    { count: formulas.length }
  );
}

export function assertDistanceFormulasInput(
  formulas: readonly DistanceFormula[] | undefined,
  label: string
): asserts formulas is readonly DistanceFormula[] {
  assertFormulasShape(formulas, label);
  for (let i = 0; i < formulas.length; i += 1) {
    const itemLabel = `${label}: formulas[${String(i)}]`;
    const formula: DistanceFormula | undefined = formulas[i];
    assert.defined(formula, `${itemLabel}: formula required`);
    assertFormula(formula, itemLabel);
  }
}

export function assertWireFormulasInput(
  formulas: readonly FormulaWire[] | undefined,
  label: string
): asserts formulas is readonly FormulaWire[] {
  assertFormulasShape(formulas, label);
  for (let i = 0; i < formulas.length; i += 1) {
    const itemLabel = `${label}: formulas[${String(i)}]`;
    const wire: FormulaWire | undefined = formulas[i];
    assert.defined(wire, `${itemLabel}: formula required`);
    assertWireFormula(wire, itemLabel);
  }
}
