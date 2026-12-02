import { describe, expect, test } from 'bun:test';
import { isEqual } from '@pkgs/equal-shared-ts/is-equal';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import { arbJsonValue } from '@pkgs/property-shared-ts/json';
import fc from 'fast-check';

// The walks below use an explicit task stack instead of recursion. `expand`
// turns one task into the tasks it needs, returned in the order they must run.
// The runner pushes them so the first one runs next and everything a task
// schedules runs before the tasks after it, so a trailing `finish` task runs
// only after all of its children have been placed.
const STEP_LIMIT = Number.MAX_SAFE_INTEGER;

function runTasks<T>(root: T, expand: (task: T) => readonly T[]): void {
  const pending: T[] = [root];
  for (let step = 0; step < STEP_LIMIT; step++) {
    const task = pending.pop();
    if (task === undefined) return;
    pending.push(...[...expand(task)].reverse());
  }
  throw new RangeError(`test walk exceeded ${STEP_LIMIT} steps`);
}

function byKey(a: [string, unknown], b: [string, unknown]): number {
  if (a[0] === b[0]) return 0;
  return a[0] < b[0] ? -1 : 1;
}

type Entry = { readonly label: string; readonly value: unknown };

// Canonical JSON text: sorted keys, no whitespace.

type CanonicalTask =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'value'; readonly value: unknown };

function canonical(v: unknown): string {
  const out: string[] = [];
  runTasks<CanonicalTask>({ kind: 'value', value: v }, (task) => {
    if (task.kind === 'text') {
      out.push(task.text);
      return [];
    }
    return canonicalTasks(task.value);
  });
  return out.join('');
}

function canonicalTasks(v: unknown): readonly CanonicalTask[] {
  if (v === null || typeof v !== 'object') {
    return [{ kind: 'text', text: JSON.stringify(v) }];
  }
  if (Array.isArray(v)) {
    return wrapEntries(
      v.map((value): Entry => ({ label: '', value })),
      '[',
      ']'
    );
  }
  const entries = Object.entries(v)
    .sort(byKey)
    .map(
      ([key, value]): Entry => ({ label: `${JSON.stringify(key)}:`, value })
    );
  return wrapEntries(entries, '{', '}');
}

function wrapEntries(
  entries: readonly Entry[],
  open: string,
  close: string
): CanonicalTask[] {
  const tasks: CanonicalTask[] = [{ kind: 'text', text: open }];
  entries.forEach(({ label, value }, i) => {
    if (i > 0) tasks.push({ kind: 'text', text: ',' });
    tasks.push({ kind: 'text', text: label }, { kind: 'value', value });
  });
  tasks.push({ kind: 'text', text: close });
  return tasks;
}

// Structural copies: a copy task hands its copy to `place`, and a finish task
// runs once the copies of its children have been placed.

type Place = (copy: unknown) => void;
type Store = (
  target: Record<string, unknown>,
  key: string,
  value: unknown
) => void;

type CopyTask =
  | { readonly kind: 'copy'; readonly source: unknown; readonly place: Place }
  | { readonly kind: 'finish'; readonly run: () => void };

function defineStore(
  target: Record<string, unknown>,
  key: string,
  value: unknown
): void {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function assignStore(
  target: Record<string, unknown>,
  key: string,
  value: unknown
): void {
  target[key] = value;
}

function runCopy(
  source: unknown,
  expandSource: (source: unknown, place: Place) => readonly CopyTask[]
): unknown {
  let result: unknown = undefined;
  const root: CopyTask = {
    kind: 'copy',
    source,
    place: (copy) => {
      result = copy;
    },
  };
  runTasks<CopyTask>(root, (task) => {
    if (task.kind === 'finish') {
      task.run();
      return [];
    }
    return expandSource(task.source, task.place);
  });
  return result;
}

function childCopyTask(source: unknown, place: Place): CopyTask {
  return { kind: 'copy', source, place };
}

function arrayCopyTasks(source: readonly unknown[], place: Place): CopyTask[] {
  const items: unknown[] = [];
  place(items);
  const tasks: CopyTask[] = [];
  for (let i = 0; i < source.length; i++) {
    tasks.push(
      childCopyTask(source[i], (copy) => {
        items[i] = copy;
      })
    );
  }
  return tasks;
}

function objectCopyTasks(
  source: object,
  place: Place,
  store: Store
): CopyTask[] {
  const out: Record<string, unknown> = {};
  place(out);
  const tasks: CopyTask[] = [];
  for (const [key, child] of Object.entries(source).reverse()) {
    store(out, key, undefined);
    tasks.push(
      childCopyTask(child, (copy) => {
        store(out, key, copy);
      })
    );
  }
  return tasks;
}

function reversedCopy(v: unknown): unknown {
  return runCopy(v, reversedCopyTasks);
}

function reversedCopyTasks(source: unknown, place: Place): CopyTask[] {
  if (source === null || typeof source !== 'object') {
    place(source);
    return [];
  }
  if (Array.isArray(source)) return arrayCopyTasks(source, place);
  return objectCopyTasks(source, place, defineStore);
}

function cloneRich(v: unknown): unknown {
  return runCopy(v, cloneTasks);
}

function cloneTasks(source: unknown, place: Place): CopyTask[] {
  if (source === null || typeof source !== 'object') {
    place(source);
    return [];
  }
  if (Array.isArray(source)) return arrayCopyTasks(source, place);
  if (source instanceof Date) {
    place(new Date(source.getTime()));
    return [];
  }
  if (source instanceof RegExp) {
    place(new RegExp(source.source, source.flags));
    return [];
  }
  if (source instanceof Map) return mapCopyTasks(source, place);
  if (source instanceof Set) return setCopyTasks(source, place);
  return objectCopyTasks(source, place, assignStore);
}

function mapCopyTasks(source: Map<unknown, unknown>, place: Place): CopyTask[] {
  const out = new Map<unknown, unknown>();
  place(out);
  const tasks: CopyTask[] = [];
  for (const [key, child] of source) {
    out.set(key, undefined);
    tasks.push(
      childCopyTask(child, (copy) => {
        out.set(key, copy);
      })
    );
  }
  return tasks;
}

function setCopyTasks(source: Set<unknown>, place: Place): CopyTask[] {
  const items: unknown[] = [];
  const tasks: CopyTask[] = [];
  let i = 0;
  for (const child of source) {
    const index = i++;
    tasks.push(
      childCopyTask(child, (copy) => {
        items[index] = copy;
      })
    );
  }
  tasks.push({ kind: 'finish', run: () => place(new Set(items)) });
  return tasks;
}

const arbSmallJson = arbJsonValue(2).filter((v) => canonical(v).length < 60);

const arbJsonPair = fc.oneof(
  arbJsonValue().map((a) => [a, reversedCopy(a)] as const),
  fc.tuple(arbSmallJson, arbSmallJson),
  fc.tuple(arbJsonValue(), arbSmallJson, arbSmallJson).map(
    ([a, l1, l2]) =>
      [
        { a, l: l1 },
        { l: l2, a: reversedCopy(a) },
      ] as const
  )
);

const { rich: arbRich } = fc.letrec<{ rich: unknown }>((tie) => ({
  rich: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    fc.constantFrom(null, undefined, 0, -0, Number.NaN, 1, 'a', 1n, true),
    fc.integer({ min: 0, max: 3 }).map((t) => new Date(t)),
    fc
      .constantFrom('a', 'b')
      .chain((src) =>
        fc.constantFrom('', 'g').map((flags) => new RegExp(src, flags))
      ),
    fc.array(tie('rich'), { maxLength: 3 }),
    fc.dictionary(fc.constantFrom('a', 'b', 'c'), tie('rich'), { maxKeys: 3 }),
    fc
      .array(fc.tuple(fc.constantFrom('k', 'l', 1), tie('rich')), {
        maxLength: 3,
      })
      .map((es) => new Map(es)),
    fc
      .array(fc.constantFrom(1, 2, 'x', null), { maxLength: 3 })
      .map((xs) => new Set(xs))
  ),
}));

function positionMap<T>(xs: readonly T[]): Map<T, { i: number }> {
  return new Map(xs.map((x, i) => [x, { i }] as const));
}

function lookupMap<T>(
  keys: readonly T[],
  xs: readonly T[]
): Map<T, { i: number }> {
  return new Map(keys.map((x) => [x, { i: xs.indexOf(x) }] as const));
}

describe('isEqual properties', () => {
  test('agrees with the sorted-key JSON oracle on JSON values', () => {
    assertProperty(
      'json oracle',
      fc.property(arbJsonPair, ([a, b]) => {
        expect(isEqual(a, b)).toBe(canonical(a) === canonical(b));
      })
    );
  });

  test('reflexive: a value equals itself and its structural clone', () => {
    assertProperty(
      'reflexivity',
      fc.property(arbRich, (v) => {
        expect(isEqual(v, v)).toBe(true);
        expect(isEqual(v, cloneRich(v))).toBe(true);
      })
    );
  });

  test('symmetric on arbitrary rich pairs', () => {
    assertProperty(
      'symmetry',
      fc.property(arbRich, arbRich, (a, b) => {
        expect(isEqual(a, b)).toBe(isEqual(b, a));
      })
    );
  });

  test('transitive through a clone', () => {
    assertProperty(
      'transitivity',
      fc.property(arbRich, arbRich, (a, b) => {
        const c = cloneRich(b);
        if (isEqual(a, b)) expect(isEqual(a, c)).toBe(true);
      })
    );
  });

  test('Set / Map equality ignores insertion order', () => {
    assertProperty(
      'collection order independence',
      fc.property(
        fc.uniqueArray(fc.oneof(fc.integer({ max: 5 }), fc.string()), {
          maxLength: 6,
        }),
        (xs) => {
          const rev = [...xs].reverse();
          expect(isEqual(new Set(xs), new Set(rev))).toBe(true);
          const m1 = positionMap(xs);
          const m2 = lookupMap(rev, xs);
          expect(isEqual(m1, m2)).toBe(true);
        }
      )
    );
  });
});
