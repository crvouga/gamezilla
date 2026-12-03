import type { ScenarioContext } from '@pkgs/gherkin-shared-ts/registry';
import { setWorld } from '@pkgs/gherkin-shared-ts/registry';
import type { OpenHarnessOptions } from './mode';
import type { OpenHarness } from './open-harness';

export type HarnessWorld = {
  readonly s: OpenHarness;
  readonly ctx: ScenarioContext;
  readonly memo: Map<string, unknown>;
  readonly calls: string[];
};

const ARG_PREVIEW_MAX = 60;

function preview(value: unknown): string {
  if (typeof value === 'function') {
    const source = value.name.length > 0 ? value.name : value.toString();
    return source.replace(/\s+/g, ' ').slice(0, ARG_PREVIEW_MAX);
  }
  const text = JSON.stringify(value);
  return text.length > ARG_PREVIEW_MAX
    ? `${text.slice(0, ARG_PREVIEW_MAX)}…`
    : text;
}

function nameOf(fn: unknown): string {
  if (typeof fn !== 'function') return String(fn);
  return fn.name.length > 0 ? fn.name : preview(fn);
}

export function recordingRun(s: OpenHarness, calls: string[]): OpenHarness {
  const recorded: OpenHarness = {
    ...s,
    apply: (action, ...args) => {
      calls.push(
        `apply ${(action as { readonly name: string }).name}(${args.map(preview).join(', ')})`
      );
      return s.apply(action, ...args);
    },
    read: (read, ...args) => {
      calls.push(`read ${nameOf(read)}(${args.map(preview).join(', ')})`);
      return s.read(read, ...args);
    },
    until: (read, opts) => {
      const detail = [
        opts?.maxMs === undefined ? '' : `maxMs: ${String(opts.maxMs)}`,
        opts?.pred === undefined ? '' : `pred: ${preview(opts.pred)}`,
      ]
        .filter((part) => part.length > 0)
        .join(', ');
      calls.push(
        `until ${nameOf(read)}${detail.length > 0 ? ` { ${detail} }` : ''}`
      );
      return s.until(read, opts);
    },
    never: (read, opts) => {
      calls.push(`never ${nameOf(read)} { forMs: ${String(opts.forMs)} }`);
      return s.never(read, opts);
    },
    advanceTime: (ms) => {
      calls.push(`advanceTime(${String(ms)})`);
      return s.advanceTime(ms);
    },
    [Symbol.asyncDispose]: () => s[Symbol.asyncDispose](),
  };
  return recorded;
}

export function signedInAccountKey(actor: string): string {
  return `signed-in-account:${actor}`;
}

function guestKey(actor: string): string {
  return `guest:${actor}`;
}

export function rememberGuest(
  w: Pick<HarnessWorld, 'memo'>,
  actor: string
): void {
  w.memo.set(guestKey(actor), true);
}

export function isScenarioGuest(
  w: Pick<HarnessWorld, 'memo'>,
  actor: string
): boolean {
  return w.memo.get(guestKey(actor)) === true;
}

const STEP_KIND_KEY = 'scenario-step-kind';

export function settingUp(w: HarnessWorld): boolean {
  return w.memo.get(STEP_KIND_KEY) === 'Given';
}

export function remember<T>(w: HarnessWorld, key: string, value: T): T {
  w.memo.set(key, value);
  return value;
}

export function recall(w: HarnessWorld, key: string): unknown {
  if (!w.memo.has(key)) {
    throw new Error(`no earlier step remembered "${key}"`);
  }
  return w.memo.get(key);
}

export type OpenPackageHarness = (
  options?: OpenHarnessOptions
) => Promise<OpenHarness>;

export function useHarnessWorld(
  openHarness: OpenPackageHarness,
  extend: (world: HarnessWorld) => object = () => ({}),
  matches?: (ctx: ScenarioContext) => boolean
): void {
  setWorld<HarnessWorld>({
    ...(matches === undefined ? {} : { matches }),
    create: async (ctx) => {
      const calls: string[] = [];
      const opened = await openHarness();
      const world: HarnessWorld = {
        s: recordingRun(opened, calls),
        ctx,
        memo: new Map(),
        calls,
      };
      return { ...world, ...extend(world) };
    },
    dispose: (w) => w.s[Symbol.asyncDispose](),
    calls: (w) => w.calls,
    record: (w, step, fn) => {
      const keyword = step.keyword.trim();
      if (['Given', 'When', 'Then'].includes(keyword))
        w.memo.set(STEP_KIND_KEY, keyword);
      return fn();
    },
  });
}
