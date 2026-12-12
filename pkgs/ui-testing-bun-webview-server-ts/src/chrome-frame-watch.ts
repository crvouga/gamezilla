import {
  describeLongFrame,
  FROZEN_FRAME_MS,
  frameMonitorScript,
  isLongFrame,
  LAGGING_FRAME_MS,
  type LongFrame,
  MAIN_THREAD_FRAME_BINDING,
  READ_FRAME_MONITOR_SCRIPT,
} from './chrome-frame-monitor';

export type FrameSummary = {
  readonly lagging: number;
  readonly frozen: number;
  readonly worstMs: number;
  readonly worstUrl: string | null;
};

export type FrameWatch = {
  readonly problems: () => readonly string[];
  readonly summary: () => FrameSummary;
  readonly settle: () => Promise<void>;
};

export type FrameWatchedView = Pick<EventTarget, 'addEventListener'> & {
  readonly url: string;
  readonly evaluate: (script: string) => Promise<unknown>;
  readonly cdp: (
    method: string,
    params?: Record<string, unknown>
  ) => Promise<unknown>;
};

export class MainThreadFreezeError extends Error {
  override readonly name = 'MainThreadFreezeError';

  constructor(problems: readonly string[]) {
    super(
      [
        `The main thread froze: a frame blocked it for ${String(FROZEN_FRAME_MS)} ms or more`,
        ...problems,
      ].join('\n')
    );
  }
}

export function isMainThreadFreezeError(error: unknown): error is Error {
  return error instanceof Error && error.name === 'MainThreadFreezeError';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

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
  if (!isRecord(data)) return undefined;
  return data['name'] === MAIN_THREAD_FRAME_BINDING
    ? data['payload']
    : undefined;
}

function createFrameTally(appOrigin: string) {
  const problems: string[] = [];
  let lagging = 0;
  let frozen = 0;
  let worst: LongFrame | null = null;
  return {
    seen(payload: unknown): void {
      const frame = parsedJson(payload);
      if (!isLongFrame(frame)) {
        problems.push(`  not measured: unreadable frame ${String(payload)}`);
        return;
      }
      if (originOf(frame.url) !== appOrigin) return;
      if (frame.durationMs < LAGGING_FRAME_MS) return;
      lagging++;
      if (worst === null || frame.durationMs > worst.durationMs) worst = frame;
      if (frame.durationMs < FROZEN_FRAME_MS) return;
      frozen++;
      problems.push(describeLongFrame(frame));
    },
    unmeasured(reason: string): void {
      problems.push(`  not measured: ${reason}`);
    },
    problems: (): readonly string[] => [...problems],
    summary: (): FrameSummary => ({
      lagging,
      frozen,
      worstMs: worst?.durationMs ?? 0,
      worstUrl: worst?.url ?? null,
    }),
  };
}

function describeFrameSummary(summary: FrameSummary): string {
  return `main thread: worst frame ${String(summary.worstMs)} ms${summary.worstUrl === null ? '' : ` on ${summary.worstUrl}`}; ${String(summary.lagging)} lagging (>= ${String(LAGGING_FRAME_MS)} ms), ${String(summary.frozen)} frozen (>= ${String(FROZEN_FRAME_MS)} ms)`;
}

export async function watchChromeFrames(
  view: FrameWatchedView,
  appOrigin: string,
  report: (message: string) => void = () => undefined
): Promise<FrameWatch> {
  const tally = createFrameTally(appOrigin);
  view.addEventListener('Runtime.bindingCalled', (event) => {
    const payload = bindingPayload(event);
    if (payload !== undefined) tally.seen(payload);
  });
  await view.cdp('Page.enable');
  await view.cdp('Runtime.enable');
  await view.cdp('Runtime.addBinding', { name: MAIN_THREAD_FRAME_BINDING });
  await view.cdp('Page.addScriptToEvaluateOnNewDocument', {
    source: frameMonitorScript(),
  });
  let settled = false;
  return {
    problems: tally.problems,
    summary: tally.summary,
    settle: async () => {
      if (settled) return;
      settled = true;
      if (originOf(view.url) === appOrigin) {
        const type = await view
          .evaluate(READ_FRAME_MONITOR_SCRIPT)
          .catch(() => 'unreadable');
        if (type === null)
          tally.unmeasured(`${view.url} has no main-thread frame monitor`);
        else if (type === '')
          tally.unmeasured(
            `${view.url} reports neither long animation frames nor long tasks`
          );
      }
      report(describeFrameSummary(tally.summary()));
    },
  };
}

export function throwFrameProblems(watch: FrameWatch | undefined): void {
  const problems = watch?.problems() ?? [];
  if (problems.length > 0) throw new MainThreadFreezeError(problems);
}
