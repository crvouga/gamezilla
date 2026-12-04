import type { Actor } from '@libs/harness-ts/parameter-types';
import { ACTOR_IDS } from '@libs/harness-ts/parameter-types';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import { recall } from '@libs/harness-ts/spec-world';

const ACTOR_ID_VALUES: readonly unknown[] = Object.values(ACTOR_IDS);

function isActor(value: unknown): value is Actor {
  return ACTOR_ID_VALUES.includes(value);
}

export function recalledText(w: HarnessWorld, key: string): string {
  const value = recall(w, key);
  if (typeof value !== 'string') {
    throw new Error(`"${key}" was remembered as something other than text`);
  }
  return value;
}

export function recalledActors(
  w: HarnessWorld,
  key: string,
  fallback: readonly Actor[]
): readonly Actor[] {
  const value = w.memo.get(key);
  if (value === undefined) return fallback;
  if (!Array.isArray(value) || !value.every(isActor)) {
    throw new Error(`"${key}" was remembered as something other than actors`);
  }
  return value;
}
