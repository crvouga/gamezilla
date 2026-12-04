import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { FormulaWire } from '@pkgs/matchmaking-root-shared-ts/formula-wire';
import { parseJsonValue } from './matchmaker-internals';

type UnknownRecord = Record<string, unknown>;

export function isRecord(value: unknown): value is UnknownRecord {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isUnknownList(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

function isNumberField(record: UnknownRecord, key: string): boolean {
  return typeof record[key] === 'number';
}

function hasPath({ path }: UnknownRecord): boolean {
  return typeof path === 'string';
}

function hasPathAndWeight(term: UnknownRecord): boolean {
  return hasPath(term) && isNumberField(term, 'weight');
}

function hasPathAndPenalty(term: UnknownRecord): boolean {
  return hasPath(term) && isNumberField(term, 'penalty');
}

function isTermList(
  value: unknown,
  check: (term: UnknownRecord) => boolean
): boolean {
  return isUnknownList(value) && value.every((t) => isRecord(t) && check(t));
}

function isRadiusWire(value: unknown): boolean {
  return (
    isRecord(value) &&
    isNumberField(value, 'baseRadius') &&
    isNumberField(value, 'radiusGrowthPerSecond') &&
    isNumberField(value, 'maxRadius')
  );
}

function isOptionalTermList(
  value: unknown,
  check: (term: UnknownRecord) => boolean
): boolean {
  return value === undefined || isTermList(value, check);
}

function isFormulaWire(value: unknown): value is FormulaWire {
  if (!isRecord(value)) return false;
  const { numeric, categorical, partition, radius } = value;
  return (
    isTermList(numeric, hasPathAndWeight) &&
    isOptionalTermList(categorical, hasPathAndPenalty) &&
    isOptionalTermList(partition, hasPath) &&
    (radius === undefined || isRadiusWire(radius))
  );
}

function isFormulaWireList(value: unknown): value is readonly FormulaWire[] {
  return isUnknownList(value) && value.every(isFormulaWire);
}

export function parseFormulaWires(
  value: unknown,
  label: string
): readonly FormulaWire[] {
  const parsed = parseJsonValue(value);
  assert.ok(
    isFormulaWireList(parsed),
    `${label} must be a list of formula wires`
  );
  return parsed;
}

export function parseMetadataRecord(value: unknown): UnknownRecord | null {
  const parsed = parseJsonValue(value) ?? null;
  if (parsed === null) return null;
  assert.record(parsed, 'matchmaking metadata must be a JSON object');
  return parsed;
}
