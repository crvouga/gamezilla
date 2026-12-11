import type { Timers } from '@pkgs/clock-shared-ts/types';
import {
  describeLayoutShift,
  isLayoutShiftViolation,
  isLayoutStabilityReading,
  LAYOUT_STABILITY_BINDING,
  LayoutStabilityError,
  layoutStabilityProblems,
} from '@pkgs/layout-stability-shared-ts/layout-stability';
import {
  layoutStabilityScript,
  READ_LAYOUT_STABILITY_SCRIPT,
} from '@pkgs/layout-stability-shared-ts/layout-stability-monitor';

const READ_LIMIT_MS = 5_000;

export type LayoutWatch = {
  readonly problems: () => readonly string[];
  readonly settle: () => Promise<void>;
};

export type LayoutWatchedView = Pick<EventTarget, 'addEventListener'> & {
  readonly url: string;
  readonly evaluate: (script: string) => Promise<unknown>;
  readonly cdp: (
    method: string,
    params?: Record<string, unknown>
  ) => Promise<unknown>;
};

function originOf(url: string): string | null {
  return URL.parse(url)?.origin ?? null;
}

function parsedJson(text: unknown): unknown {
  if (typeof text !== 'string') return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function bindingPayload(event: Event): unknown {
  const data: unknown = event instanceof MessageEvent ? event.data : null;
  if (typeof data !== 'object' || data === null) return undefined;
  return Reflect.get(data, 'name') === LAYOUT_STABILITY_BINDING
    ? Reflect.get(data, 'payload')
    : undefined;
}

async function readWithin(
  view: LayoutWatchedView,
  timers: Timers
): Promise<unknown> {
  let timer: ReturnType<Timers['setTimeout']> | undefined;
  const silent = new Promise<never>((_, reject) => {
    timer = timers.setTimeout(
      () => reject(new Error(`no answer after ${String(READ_LIMIT_MS)} ms`)),
      READ_LIMIT_MS
    );
  });
  try {
    return await Promise.race([
      view.evaluate(READ_LAYOUT_STABILITY_SCRIPT),
      silent,
    ]);
  } finally {
    if (timer !== undefined) timers.clearTimeout(timer);
  }
}

async function documentProblems(
  view: LayoutWatchedView,
  timers: Timers
): Promise<readonly string[]> {
  try {
    const reading = await readWithin(view, timers);
    if (!isLayoutStabilityReading(reading))
      return [`  not measured: no layout monitor answered at ${view.url}`];
    return layoutStabilityProblems([reading]);
  } catch (error) {
    return [
      `  not measured: reading ${view.url} failed: ${error instanceof Error ? error.message : String(error)}`,
    ];
  }
}

export async function watchChromeLayout(
  view: LayoutWatchedView,
  appOrigin: string,
  timers: Timers
): Promise<LayoutWatch> {
  const problems = new Set<string>();
  view.addEventListener('Runtime.bindingCalled', (event) => {
    const payload = bindingPayload(event);
    if (payload === undefined) return;
    const violation = parsedJson(payload);
    if (!isLayoutShiftViolation(violation))
      problems.add(`  not measured: unreadable report ${String(payload)}`);
    else if (originOf(violation.url) === appOrigin)
      problems.add(describeLayoutShift(violation));
  });
  await view.cdp('Page.enable');
  await view.cdp('Runtime.enable');
  await view.cdp('Runtime.addBinding', { name: LAYOUT_STABILITY_BINDING });
  await view.cdp('Page.addScriptToEvaluateOnNewDocument', {
    source: layoutStabilityScript(),
  });
  return {
    problems: () => [...problems],
    settle: async () => {
      if (originOf(view.url) !== appOrigin) return;
      for (const problem of await documentProblems(view, timers))
        problems.add(problem);
    },
  };
}

export function unmeasuredLayout(
  reason: string,
  host: {
    readonly mustMeasure: boolean;
    readonly report: (message: string) => void;
  }
): LayoutWatch {
  const problem = `  not measured: ${reason}`;
  return {
    problems: () => (host.mustMeasure ? [problem] : []),
    settle: async () => host.report(`layout stability ${problem.trim()}`),
  };
}

export function throwLayoutProblems(watch: LayoutWatch): void {
  const problems = watch.problems();
  if (problems.length > 0) throw new LayoutStabilityError(problems);
}
