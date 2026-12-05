import type { CheckpointAction, Property } from './effect';
import { memoRead, popMemoFrame, pushMemoFrame, snapshotMemo } from './memo';
import type { Step } from './recording';

export class PropertyViolation extends Error {
  readonly property: string;
  readonly at: number | 'dispose';
  constructor(property: string, at: number | 'dispose', cause: unknown) {
    const msg = cause instanceof Error ? cause.message : String(cause);
    super(`PropertyViolation: ${property} at ${String(at)}: ${msg}`);
    this.name = 'PropertyViolation';
    this.property = property;
    this.at = at;
    if (cause instanceof Error) this.cause = cause;
  }
}

export type MonitorState<S> = {
  readonly property: Property<S>;
  model: unknown;
  closed: boolean;
  checks: number;
};

export type Transition = {
  readonly t: number;
  readonly before: Record<string, unknown>;
  readonly action: { readonly name: string; readonly args: readonly unknown[] };
  readonly after: Record<string, unknown>;
};

export type CheckpointResult = {
  readonly transition: Transition;
  readonly step: Step;
  readonly violations: readonly PropertyViolation[];
};

export async function bootMonitors<S>(
  properties: readonly Property<S>[],
  surface: S
): Promise<MonitorState<S>[]> {
  const monitors: MonitorState<S>[] = [];
  for (const property of properties) {
    const model =
      property.setup !== undefined ? await property.setup(surface) : undefined;
    monitors.push({ property, model, closed: false, checks: 0 });
  }
  return monitors;
}

export async function resumeMonitors<S>(
  monitors: MonitorState<S>[],
  surface: S,
  at: number,
  action: CheckpointAction = null
): Promise<PropertyViolation[]> {
  const violations: PropertyViolation[] = [];
  for (const m of monitors) {
    if (m.closed) continue;
    try {
      if (action !== null) m.checks += 1;
      const next = await m.property.check(surface, m.model, action);
      if (next !== undefined) m.model = next;
    } catch (e) {
      m.closed = true;
      violations.push(
        e instanceof PropertyViolation
          ? e
          : new PropertyViolation(m.property.name, at, e)
      );
    }
  }
  return violations;
}

export async function disposeMonitors<S>(
  monitors: MonitorState<S>[],
  surface: S
): Promise<PropertyViolation[]> {
  const violations: PropertyViolation[] = [];
  for (const m of monitors) {
    if (m.closed) continue;
    m.closed = true;
    try {
      await Promise.resolve(m.property.check(surface, m.model, null));
    } catch (e) {
      violations.push(
        e instanceof PropertyViolation
          ? e
          : new PropertyViolation(m.property.name, 'dispose', e)
      );
    }
  }
  return violations;
}

export async function checkpoint<S>(args: {
  readonly actionName: string;
  readonly applyArgs: readonly unknown[];
  readonly act: (s: S, ...a: unknown[]) => unknown | Promise<unknown>;
  readonly surface: S;
  readonly waitForIdle: () => Promise<void>;
  readonly monitors: MonitorState<S>[];
  readonly t: number;
}): Promise<CheckpointResult> {
  const before: Record<string, unknown> = {};
  await args.act(args.surface, ...args.applyArgs);
  await args.waitForIdle();
  pushMemoFrame();
  try {
    const violations = await resumeMonitors(
      args.monitors,
      args.surface,
      args.t,
      { name: args.actionName, args: args.applyArgs }
    );
    const after = snapshotMemo();
    return {
      transition: {
        t: args.t,
        before,
        action: { name: args.actionName, args: args.applyArgs },
        after,
      },
      step: { action: args.actionName, args: args.applyArgs },
      violations,
    };
  } finally {
    popMemoFrame();
  }
}

export async function assertProperty<S>(
  p: Property<S>,
  surface: S,
  step: number
): Promise<void> {
  pushMemoFrame();
  try {
    const model = p.setup !== undefined ? await p.setup(surface) : undefined;
    await p.check(surface, model, null);
  } catch (e) {
    if (e instanceof PropertyViolation) throw e;
    throw new PropertyViolation(p.name, step, e);
  } finally {
    popMemoFrame();
  }
}

export async function observeRead<S, A extends unknown[], T>(
  read: (s: S, ...args: A) => T | Promise<T>,
  surface: S,
  args: A
): Promise<T> {
  return memoRead(read, surface, args);
}
