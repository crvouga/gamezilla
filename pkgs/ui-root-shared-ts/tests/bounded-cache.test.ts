import { expect, test } from 'bun:test';
import { createBoundedCache } from '@pkgs/ui-root-shared-ts/bounded-cache';

test('the least recently used entry is evicted first and reported', () => {
  const evicted: string[] = [];
  const cache = createBoundedCache<string, number>(2, (key) => {
    evicted.push(key);
  });
  cache.set('a', 1);
  cache.set('b', 2);
  expect(cache.get('a')).toBe(1);
  cache.set('c', 3);
  expect(evicted).toEqual(['b']);
  expect(cache.keys()).toEqual(['a', 'c']);
});

test('peek reads without refreshing recency', () => {
  const cache = createBoundedCache<string, number>(2);
  cache.set('a', 1);
  cache.set('b', 2);
  expect(cache.peek('a')).toBe(1);
  cache.set('c', 3);
  expect(cache.has('a')).toBe(false);
});

test('a capacity below one is refused', () => {
  expect(() => createBoundedCache(0)).toThrow(RangeError);
  expect(() => createBoundedCache(1.5)).toThrow(RangeError);
});

type Step = {
  readonly op: 'set' | 'get' | 'delete';
  readonly key: number;
};

const OPS = ['set', 'get', 'delete'] as const;
const KEYS = [0, 1, 2, 3];

function everyScript(length: number): Step[][] {
  let scripts: Step[][] = [[]];
  for (let depth = 0; depth < length; depth++) {
    scripts = scripts.flatMap((shorter) =>
      OPS.flatMap((op) => KEYS.map((key) => [...shorter, { op, key }]))
    );
  }
  return scripts;
}

function applyToModel(
  model: readonly number[],
  step: Step,
  capacity: number
): readonly number[] {
  const without = model.filter((key) => key !== step.key);
  if (step.op === 'delete') return without;
  if (step.op === 'get')
    return model.includes(step.key) ? [...without, step.key] : model;
  return [...without, step.key].slice(-capacity);
}

function runStep(
  cache: ReturnType<typeof createBoundedCache<number, number>>,
  model: readonly number[],
  step: Step
): void {
  if (step.op === 'set') cache.set(step.key, step.key);
  if (step.op === 'delete') cache.delete(step.key);
  if (step.op === 'get') {
    expect(cache.get(step.key)).toBe(
      model.includes(step.key) ? step.key : undefined
    );
  }
}

function checkScript(capacity: number, script: readonly Step[]): void {
  const cache = createBoundedCache<number, number>(capacity);
  let model: readonly number[] = [];
  for (const step of script) {
    runStep(cache, model, step);
    model = applyToModel(model, step, capacity);
    expect(cache.keys()).toEqual([...model]);
    expect(cache.size()).toBeLessThanOrEqual(capacity);
  }
}

test('over every script of up to four operations the cache holds exactly the most recently used keys within capacity', () => {
  for (const capacity of [1, 2, 3]) {
    for (let length = 0; length <= 4; length++) {
      for (const script of everyScript(length)) checkScript(capacity, script);
    }
  }
});
