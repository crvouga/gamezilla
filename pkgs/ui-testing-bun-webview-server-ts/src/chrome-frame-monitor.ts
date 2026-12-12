export const FROZEN_FRAME_MS = 100;
export const LAGGING_FRAME_MS = 50;
export const MAIN_THREAD_FRAME_BINDING = '__reportMainThreadFrame';
const MAIN_THREAD_FRAMES_GLOBAL = '__mainThreadFrames';

export type FrameScript = {
  readonly invoker: string;
  readonly invokerType: string;
  readonly sourceURL: string;
  readonly sourceFunctionName: string;
  readonly sourceCharPosition: number;
  readonly durationMs: number;
  readonly forcedLayoutMs: number;
};

export type LongFrame = {
  readonly entryType: string;
  readonly url: string;
  readonly visibility: string;
  readonly atMs: number;
  readonly durationMs: number;
  readonly blockingMs: number;
  readonly renderMs: number;
  readonly scripts: readonly FrameScript[];
};

type MonitoredPage = object & {
  readonly PerformanceObserver?: typeof PerformanceObserver;
  readonly location: { readonly href: string };
  readonly document: { readonly visibilityState: string };
};

function wholeMs(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(value)
    : -1;
}

function frameText(value: unknown): string {
  return typeof value === 'string' ? value.slice(0, 300) : '';
}

function frameScriptOf(script: unknown): FrameScript {
  const field = (key: string): unknown =>
    typeof script === 'object' && script !== null
      ? Reflect.get(script, key)
      : undefined;
  return {
    invoker: frameText(field('invoker')),
    invokerType: frameText(field('invokerType')),
    sourceURL: frameText(field('sourceURL')),
    sourceFunctionName: frameText(field('sourceFunctionName')),
    sourceCharPosition: wholeMs(field('sourceCharPosition')),
    durationMs: wholeMs(field('duration')),
    forcedLayoutMs: wholeMs(field('forcedStyleAndLayoutDuration')),
  };
}

function describeFrameEntry(
  entry: PerformanceEntry,
  page: MonitoredPage
): LongFrame {
  const end = entry.startTime + entry.duration;
  const renderStart = wholeMs(Reflect.get(entry, 'renderStart'));
  const scripts: unknown = Reflect.get(entry, 'scripts');
  return {
    entryType: entry.entryType,
    url: page.location.href,
    visibility: page.document.visibilityState,
    atMs: wholeMs(entry.startTime),
    durationMs: wholeMs(entry.duration),
    blockingMs: wholeMs(Reflect.get(entry, 'blockingDuration')),
    renderMs: renderStart > 0 ? wholeMs(end - renderStart) : -1,
    scripts: (Array.isArray(scripts) ? scripts : [])
      .map(frameScriptOf)
      .sort((a, b) => b.durationMs - a.durationMs)
      .slice(0, 5),
  };
}

function installFrameMonitor(
  page: MonitoredPage,
  binding: string,
  stateName: string,
  laggingMs: number
): void {
  if (Reflect.has(page, stateName)) return;
  const state = { type: '', lagging: 0, worstMs: 0 };
  Object.defineProperty(page, stateName, { value: state });
  const Observer = page.PerformanceObserver;
  const supported = Observer?.supportedEntryTypes ?? [];
  const type = ['long-animation-frame', 'longtask'].find((name) =>
    supported.includes(name)
  );
  if (Observer === undefined || type === undefined) return;
  state.type = type;
  new Observer((list) => {
    for (const entry of list.getEntries()) {
      if (entry.duration < laggingMs) continue;
      state.lagging++;
      state.worstMs = Math.max(state.worstMs, entry.duration);
      const report: unknown = Reflect.get(page, binding);
      if (typeof report === 'function')
        report(JSON.stringify(describeFrameEntry(entry, page)));
    }
  }).observe({ type, buffered: true });
}

const INJECTED = [
  wholeMs,
  frameText,
  frameScriptOf,
  describeFrameEntry,
  installFrameMonitor,
];

export function frameMonitorScript(): string {
  const args = [
    JSON.stringify(MAIN_THREAD_FRAME_BINDING),
    JSON.stringify(MAIN_THREAD_FRAMES_GLOBAL),
    String(LAGGING_FRAME_MS),
  ].join(', ');
  return [
    '(() => {',
    ...INJECTED.map((helper) => helper.toString()),
    `installFrameMonitor(globalThis, ${args});`,
    '})()',
  ].join('\n');
}

export const READ_FRAME_MONITOR_SCRIPT = `globalThis[${JSON.stringify(MAIN_THREAD_FRAMES_GLOBAL)}]?.type ?? null`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFrameScript(value: unknown): value is FrameScript {
  return (
    isRecord(value) &&
    ['invoker', 'invokerType', 'sourceURL', 'sourceFunctionName'].every(
      (key) => typeof value[key] === 'string'
    ) &&
    ['sourceCharPosition', 'durationMs', 'forcedLayoutMs'].every(
      (key) => typeof value[key] === 'number'
    )
  );
}

export function isLongFrame(value: unknown): value is LongFrame {
  return (
    isRecord(value) &&
    ['entryType', 'url', 'visibility'].every(
      (key) => typeof value[key] === 'string'
    ) &&
    ['atMs', 'durationMs', 'blockingMs', 'renderMs'].every(
      (key) => typeof value[key] === 'number'
    ) &&
    Array.isArray(value['scripts']) &&
    value['scripts'].every(isFrameScript)
  );
}

function scriptLine(script: FrameScript): string {
  const source =
    script.sourceURL === ''
      ? '(no source)'
      : script.sourceCharPosition >= 0
        ? `${script.sourceURL}:${String(script.sourceCharPosition)}`
        : script.sourceURL;
  const forced =
    script.forcedLayoutMs > 0
      ? `, forced layout ${String(script.forcedLayoutMs)} ms`
      : '';
  const name = script.sourceFunctionName || '(anonymous)';
  return `    script ${String(script.durationMs)} ms${forced}: ${script.invokerType} ${script.invoker} -> ${name} at ${source}`;
}

export function describeLongFrame(frame: LongFrame): string {
  const parts = [
    frame.blockingMs >= 0 ? `blocking ${String(frame.blockingMs)} ms` : null,
    frame.renderMs >= 0 ? `rendering ${String(frame.renderMs)} ms` : null,
  ].filter((part) => part !== null);
  return [
    `  ${frame.entryType} of ${String(frame.durationMs)} ms at ${String(frame.atMs)} ms on ${frame.url} (${frame.visibility})`,
    ...(parts.length > 0 ? [`    ${parts.join('; ')}`] : []),
    ...(frame.scripts.length > 0
      ? frame.scripts.map(scriptLine)
      : ['    no script attribution: rendering, style, layout or GC']),
  ].join('\n');
}
