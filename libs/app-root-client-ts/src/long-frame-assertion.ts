import type { Assert } from '@pkgs/assert-root-shared-ts/assert';
import { hotAssert } from '@pkgs/assert-root-shared-ts/hot-asserts';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import { installDomSizeAssertion } from './dom-size-assertion';
import {
  isDocumentVisible,
  PERF_BUDGET_MS,
  monotonicPerfNow as wallNow,
} from './perf-assertions';

type FrameScript = {
  readonly invoker?: string;
  readonly invokerType?: string;
  readonly sourceURL?: string;
  readonly sourceFunctionName?: string;
  readonly sourceCharPosition?: number;
  readonly duration?: number;
  readonly forcedStyleAndLayoutDuration?: number;
};

type BlockingEntry = PerformanceEntry & {
  readonly blockingDuration?: number;
  readonly renderStart?: number;
  readonly styleAndLayoutStart?: number;
  readonly scripts?: readonly FrameScript[];
};

export type LongFrameCallback = (list: {
  getEntries(): readonly PerformanceEntry[];
}) => void;

export type LongFrameObserverClass = {
  new (
    callback: LongFrameCallback
  ): Pick<PerformanceObserver, 'observe' | 'disconnect'>;
  readonly supportedEntryTypes?: readonly string[];
};

function rounded(value: number | undefined): number | undefined {
  return value === undefined || !Number.isFinite(value)
    ? undefined
    : Math.round(value);
}

export type LongFrameDetails = {
  readonly entryType: string;
  readonly name: string;
  readonly durationMs: number;
  readonly blockingMs?: number;
  readonly renderMs?: number;
  readonly scripts: readonly {
    readonly invoker: string;
    readonly invokerType: string;
    readonly sourceURL: string;
    readonly sourceFunctionName: string;
    readonly sourceCharPosition?: number;
    readonly durationMs?: number;
    readonly forcedLayoutMs?: number;
  }[];
};

function describeLongFrame(entry: BlockingEntry): LongFrameDetails {
  const end = entry.startTime + entry.duration;
  const renderStart = entry.renderStart ?? 0;
  const blockingMs = rounded(entry.blockingDuration);
  const renderMs = renderStart > 0 ? rounded(end - renderStart) : undefined;
  const scripts = [...(entry.scripts ?? [])]
    .sort((a, b) => (b.duration ?? 0) - (a.duration ?? 0))
    .slice(0, 5)
    .map((script) => {
      const durationMs = rounded(script.duration);
      const forcedLayoutMs = rounded(script.forcedStyleAndLayoutDuration);
      return {
        invoker: script.invoker ?? '',
        invokerType: script.invokerType ?? '',
        sourceURL: script.sourceURL ?? '',
        sourceFunctionName: script.sourceFunctionName ?? '',
        ...(script.sourceCharPosition === undefined ||
        script.sourceCharPosition < 0
          ? {}
          : { sourceCharPosition: script.sourceCharPosition }),
        ...(durationMs === undefined ? {} : { durationMs }),
        ...(forcedLayoutMs === undefined ? {} : { forcedLayoutMs }),
      };
    });
  return {
    entryType: entry.entryType,
    name: entry.name,
    durationMs: Math.round(entry.duration),
    ...(blockingMs === undefined ? {} : { blockingMs }),
    ...(renderMs === undefined ? {} : { renderMs }),
    scripts,
  };
}

function longFrameEntryType(
  Observer: LongFrameObserverClass | undefined
): 'long-animation-frame' | 'longtask' | null {
  const supported = Observer?.supportedEntryTypes;
  if (!Array.isArray(supported)) return null;
  if (supported.includes('long-animation-frame')) return 'long-animation-frame';
  if (supported.includes('longtask')) return 'longtask';
  return null;
}

const lagLog = createLogger({ name: 'main-thread-lag', now: wallNow });

export function installLongTaskPerfAssertion(
  isVisible: () => boolean = isDocumentVisible,
  options: {
    readonly Observer?: LongFrameObserverClass | undefined;
    readonly onLag?: (details: LongFrameDetails) => void;
  } = {}
): () => void {
  const check: Assert = hotAssert();
  const Observer =
    'Observer' in options
      ? options.Observer
      : typeof PerformanceObserver === 'undefined'
        ? undefined
        : PerformanceObserver;
  const type = longFrameEntryType(Observer);
  if (!check.isEnabled() || Observer === undefined || type === null) {
    return () => undefined;
  }
  const onLag =
    options.onLag ??
    ((details) => lagLog.warn('Main thread lagged for a frame', details));
  const observer = new Observer((list) => {
    if (!isVisible()) return;
    const assertActive: Assert = hotAssert();
    for (const entry of list.getEntries()) {
      if (entry.duration < PERF_BUDGET_MS.laggingFrame) continue;
      const details = describeLongFrame(entry);
      assertActive.ok(
        entry.duration < PERF_BUDGET_MS.frozenFrame,
        'Main thread froze: a frame blocked it past the performance budget',
        { ...details, budgetMs: PERF_BUDGET_MS.frozenFrame }
      );
      onLag(details);
    }
  });
  observer.observe({ type, buffered: false });
  return () => observer.disconnect();
}

export function installDevPerfGuards(
  timers: Pick<Timers, 'setInterval' | 'clearInterval'>
): () => void {
  const stopFrames = installLongTaskPerfAssertion();
  const stopDom = installDomSizeAssertion(timers);
  return () => {
    stopFrames();
    stopDom();
  };
}
