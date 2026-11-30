import type { MonitorState, Transition } from './checkpoint';
import type { Action, Property, Read } from './effect';
import type { Step } from './recording';
import type { ActionSlice, SystemCore as System } from './registry';
import type { Rng } from './rng';
import type { Session } from './runtime-types';

export type RandomActionsOptions<S> = {
  readonly actions?: ActionSlice<S>;
  readonly steps?: number;
  readonly budgetMs?: number;
  readonly stopOnViolation?: boolean;
  readonly time?: {
    readonly weight: number;
    readonly minMs: number;
    readonly maxMs: number;
  };
};

export type RandomActionsReport = {
  readonly count: number;
  readonly steps: readonly Step[];
  readonly transitions: readonly Transition[];
  readonly args: unknown;
  readonly coverage: {
    readonly states: ReadonlySet<string>;
    readonly actions: Readonly<Record<string, number>>;
  };
  readonly violations: readonly { readonly error: string }[];
};

type ApplyRest<A extends unknown[]> = A | [];

export type Run<S> = {
  readonly apply: <A extends unknown[]>(
    action: Action<S, A>,
    ...args: NoInfer<ApplyRest<A>>
  ) => Promise<void>;
  readonly read: <T, A extends unknown[]>(
    read: Read<S, A, T>,
    ...args: A
  ) => Promise<T>;
  readonly assert: (p: Property<S>) => Promise<void>;
  readonly advanceTime: (ms: number) => Promise<void>;
  readonly until: <T>(
    read: Read<S, [], T>,
    opts?: {
      readonly maxMs?: number;
      readonly stepMs?: number;
      readonly pred?: (t: T) => boolean;
    }
  ) => Promise<T>;
  readonly never: <T>(
    read: Read<S, [], T>,
    opts: {
      readonly forMs: number;
      readonly stepMs?: number;
      readonly pred?: (t: T) => boolean;
    }
  ) => Promise<void>;
  readonly randomActions: (
    opts?: RandomActionsOptions<S>
  ) => Promise<RandomActionsReport>;
  readonly [Symbol.asyncDispose]: () => Promise<void>;
};

export type RunInternal<S> = {
  readonly surface: S;
  readonly session: Session;
  readonly system: System<S, unknown>;
  readonly systemName: string;
  readonly args: unknown;
  readonly runtimeName: string;
  readonly monitors: MonitorState[];
  readonly transitions: Transition[];
  readonly steps: Step[];
  rng: Rng;
  step: number;
};

const runInternals = new WeakMap<object, RunInternal<unknown>>();

export function setRunInternal<S>(s: Run<S>, internal: RunInternal<S>): void {
  runInternals.set(s as object, internal as RunInternal<unknown>);
}

export function getRunInternal<S>(s: Run<S>): RunInternal<S> {
  const internal = runInternals.get(s as object);
  if (internal === undefined) {
    throw new Error('getRunInternal: run is not registered');
  }
  return internal as RunInternal<S>;
}
