import type {
  ReplayDrawPlan,
  ReplayPlan,
} from '@pkgs/quint-server-ts/trace-runs';
import { isJsonRecord } from '../src/json-shapes';
import type { PlannedModel } from './spec-parts';

function isNumber(value: unknown): value is number {
  return typeof value === 'number';
}

function isNumberList(value: unknown): value is readonly number[] {
  return Array.isArray(value) && value.every(isNumber);
}

function isBooleanRecord(value: unknown): boolean {
  return (
    isJsonRecord(value) &&
    Object.values(value).every((entry) => typeof entry === 'boolean')
  );
}

function isDrawPlan(value: unknown): value is ReplayDrawPlan {
  return (
    isJsonRecord(value) &&
    typeof value['seed'] === 'string' &&
    isNumber(value['traces']) &&
    isNumberList(value['cover']) &&
    isNumberList(value['replayed']) &&
    isNumber(value['regressions']) &&
    typeof value['determinism'] === 'boolean' &&
    isNumber(value['variants'])
  );
}

function isInstance(value: unknown): boolean {
  return (
    isJsonRecord(value) &&
    isBooleanRecord(value['parameters']) &&
    isDrawPlan(value['plan'])
  );
}

function isInstancePlan(value: unknown): boolean {
  return (
    isJsonRecord(value) &&
    typeof value['seed'] === 'string' &&
    Array.isArray(value['instances']) &&
    value['instances'].every(isInstance)
  );
}

export function isReplayPlan(value: unknown): value is ReplayPlan {
  return isDrawPlan(value) || isInstancePlan(value);
}

export function isPlannedModel(value: unknown): value is PlannedModel {
  if (!isJsonRecord(value)) return false;
  const cost: unknown = value['nightlyReplayCost'];
  return isReplayPlan(value) && (cost === undefined || isNumber(cost));
}
