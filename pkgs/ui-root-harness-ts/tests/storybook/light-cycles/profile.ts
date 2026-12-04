// @io-wall-ok clock timers network
import type { CDPSession, Page, TestInfo } from '@playwright/test';
import { logEvidence } from './summary';

type TraceEvent = {
  name: string;
  ph: string;
  dur?: number;
  tid: number;
};

type CallFrame = {
  functionName: string;
  url: string;
  lineNumber: number;
  columnNumber: number;
};

type ProfileNode = { id: number; callFrame: CallFrame; children?: number[] };

type Profile = {
  nodes: ProfileNode[];
  samples: number[];
  timeDeltas: number[];
};

type Attribution = {
  self: Map<string, number>;
  total: Map<string, number>;
  callers: Map<string, Map<string, number>>;
};

const MAIN_THREAD_WORK = [
  'FunctionCall',
  'EventDispatch',
  'FireAnimationFrame',
  'TimerFire',
  'RunMicrotasks',
  'UpdateLayoutTree',
  'Layout',
  'PrePaint',
  'Paint',
  'Layerize',
  'UpdateLayer',
  'Commit',
  'MajorGC',
  'MinorGC',
  'ParseHTML',
];

const MAX_STACK_DEPTH = 10_000;
const CALLER_PATH_FRAMES = 8;

const LIMITS =
  'Diagnostic only: tracing and sampling add overhead, so this window is separate from the measured sustained window and its absolute times are not comparable with it. Timeline totals can nest (a FunctionCall contains its callees); compare categories, not sums. Under CPU throttling, suspended time is sampled as (program), so (program) is mostly throttle, not work.';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isNumberArray(value: unknown): value is number[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'number')
  );
}

function isCallFrame(value: unknown): value is CallFrame {
  return (
    isRecord(value) &&
    typeof value['functionName'] === 'string' &&
    typeof value['url'] === 'string' &&
    typeof value['lineNumber'] === 'number' &&
    typeof value['columnNumber'] === 'number'
  );
}

function isProfileNode(value: unknown): value is ProfileNode {
  return (
    isRecord(value) &&
    typeof value['id'] === 'number' &&
    isCallFrame(value['callFrame']) &&
    (value['children'] === undefined || isNumberArray(value['children']))
  );
}

function isProfile(value: unknown): value is Profile {
  return (
    isRecord(value) &&
    Array.isArray(value['nodes']) &&
    value['nodes'].every(isProfileNode) &&
    isNumberArray(value['samples']) &&
    isNumberArray(value['timeDeltas'])
  );
}

function isTraceEvent(value: unknown): value is TraceEvent {
  return (
    isRecord(value) &&
    typeof value['name'] === 'string' &&
    typeof value['ph'] === 'string' &&
    typeof value['tid'] === 'number' &&
    (value['dur'] === undefined || typeof value['dur'] === 'number')
  );
}

function traceEventsOf(value: unknown): TraceEvent[] {
  if (!Array.isArray(value) || !value.every(isTraceEvent))
    throw new Error('Tracing data is not a list of trace events');
  return value;
}

function profileOf(result: unknown): Profile {
  const profile = isRecord(result) ? result['profile'] : undefined;
  if (!isProfile(profile)) throw new Error('Profiler.stop returned no profile');
  return profile;
}

function frameKey(frame: CallFrame): string {
  const file = frame.url.split('/').pop()?.split('?')[0] ?? '';
  return `${frame.functionName || '(anonymous)'} ${file}:${frame.lineNumber + 1}:${frame.columnNumber + 1}`;
}

function sortedDesc(entries: Iterable<[string, number]>): [string, number][] {
  return [...entries].sort((a, b) => b[1] - a[1]);
}

function parentIndex(profile: Profile): Map<number, number> {
  const parent = new Map<number, number>();
  for (const node of profile.nodes)
    for (const child of node.children ?? []) parent.set(child, node.id);
  return parent;
}

function stackOf(leafId: number, parent: Map<number, number>): number[] {
  const ids: number[] = [];
  let at: number | undefined = leafId;
  for (let depth = 0; depth < MAX_STACK_DEPTH && at !== undefined; depth++) {
    ids.push(at);
    at = parent.get(at);
  }
  return ids;
}

function framesOf(
  leafId: number,
  nodes: Map<number, ProfileNode>,
  parent: Map<number, number>
): CallFrame[] {
  const frames: CallFrame[] = [];
  for (const id of stackOf(leafId, parent)) {
    const frame = nodes.get(id)?.callFrame;
    if (!frame) break;
    frames.push(frame);
  }
  return frames;
}

function addSample(
  out: Attribution,
  leaf: CallFrame,
  frames: CallFrame[],
  ms: number
): void {
  const key = frameKey(leaf);
  out.self.set(key, (out.self.get(key) ?? 0) + ms);
  const keys = frames.map(frameKey);
  for (const each of new Set(keys))
    out.total.set(each, (out.total.get(each) ?? 0) + ms);
  const path = keys.slice(1, CALLER_PATH_FRAMES).join(' < ');
  const byPath = out.callers.get(key) ?? new Map<string, number>();
  byPath.set(path, (byPath.get(path) ?? 0) + ms);
  out.callers.set(key, byPath);
}

function attribute(profile: Profile): Attribution {
  const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
  const parent = parentIndex(profile);
  const out: Attribution = {
    self: new Map(),
    total: new Map(),
    callers: new Map(),
  };
  profile.samples.forEach((id, index) => {
    const leaf = nodes.get(id);
    if (!leaf) return;
    addSample(
      out,
      leaf.callFrame,
      framesOf(id, nodes, parent),
      (profile.timeDeltas[index] ?? 0) / 1000
    );
  });
  return out;
}

function round(entries: [string, number][]): Record<string, number> {
  return Object.fromEntries(
    entries.map(([name, ms]) => [name, Math.round(ms * 10) / 10])
  );
}

function timelineTotals(events: TraceEvent[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const event of events)
    if (event.ph === 'X' && event.dur && MAIN_THREAD_WORK.includes(event.name))
      totals.set(event.name, (totals.get(event.name) ?? 0) + event.dur / 1000);
  return totals;
}

function hottestFrames(self: Map<string, number>): [string, number][] {
  return sortedDesc(self)
    .filter(([key]) => !key.startsWith('('))
    .slice(0, 8);
}

async function excerpts(
  page: Page,
  frames: (readonly [string, CallFrame])[]
): Promise<Record<string, string>> {
  return page.evaluate(async (list) => {
    const texts = new Map<string, string>();
    const out: Record<string, string> = {};
    for (const [key, frame] of list) {
      if (!frame.url.startsWith(location.origin)) continue;
      if (!texts.has(frame.url))
        texts.set(frame.url, await (await fetch(frame.url)).text());
      const line = texts.get(frame.url)?.split('\n')[frame.lineNumber] ?? '';
      out[key] = line.slice(
        Math.max(0, frame.columnNumber - 120),
        frame.columnNumber + 360
      );
    }
    return out;
  }, frames);
}

async function record(
  page: Page,
  cdp: CDPSession,
  ticks: number
): Promise<{ events: TraceEvent[]; profile: Profile; windowMs: number }> {
  const events: TraceEvent[] = [];
  cdp.on('Tracing.dataCollected', (event) => {
    events.push(...traceEventsOf(event.value));
  });
  const complete = new Promise<void>((resolve) =>
    cdp.once('Tracing.tracingComplete', () => resolve())
  );
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 250 });
  await cdp.send('Profiler.start');
  await cdp.send('Tracing.start', {
    categories: 'devtools.timeline,disabled-by-default-devtools.timeline',
    transferMode: 'ReportEvents',
  });
  const windowMs = await page.evaluate(async (count) => {
    const root = document.querySelector('#storybook-root');
    if (!root) throw new Error('Missing story root');
    const start = performance.now();
    for (let tick = 0; tick < count; tick++) {
      root.dispatchEvent(
        new CustomEvent('advance-story-time', { detail: 1000 / 30 })
      );
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );
    }
    return performance.now() - start;
  }, ticks);
  await cdp.send('Tracing.end');
  await complete;
  const profile = profileOf(await cdp.send('Profiler.stop'));
  await cdp.send('Profiler.disable');
  return { events, profile, windowMs };
}

type MotionReportInput = {
  title: string;
  ticks: number;
  windowMs: number;
  totals: Map<string, number>;
  attribution: Attribution;
  hottest: [string, number][];
  sources: Record<string, string>;
};

function motionReport(input: MotionReportInput) {
  const { self, total, callers } = input.attribution;
  return {
    test: input.title,
    ticks: input.ticks,
    windowMs: Math.round(input.windowMs),
    timelineMs: round([...input.totals]),
    selfTimeMs: round(sortedDesc(self).slice(0, 40)),
    totalTimeMs: round(sortedDesc(total).slice(0, 40)),
    hottest: input.hottest.map(([key, ms]) => ({
      key,
      selfMs: Math.round(ms * 10) / 10,
      callers: round(
        sortedDesc(callers.get(key) ?? new Map<string, number>()).slice(0, 4)
      ),
      source: input.sources[key] ?? null,
    })),
    limits: LIMITS,
  };
}

export async function profileMotion(
  page: Page,
  cdp: CDPSession,
  info: TestInfo,
  ticks: number
): Promise<void> {
  const { events, profile, windowMs } = await record(page, cdp, ticks);
  const totals = timelineTotals(events);
  const attribution = attribute(profile);
  const hottest = hottestFrames(attribution.self);
  const frames = new Map(
    profile.nodes.map((node) => [frameKey(node.callFrame), node.callFrame])
  );
  const sources = await excerpts(
    page,
    hottest.flatMap(([key]) => {
      const frame = frames.get(key);
      return frame ? [[key, frame] as const] : [];
    })
  );
  logEvidence('PROFILE', {
    test: info.title,
    windowMs: Math.round(windowMs),
    timelineMs: round([...totals]),
    selfTimeMs: round(
      sortedDesc(attribution.self)
        .filter(([key]) => !key.startsWith('('))
        .slice(0, 12)
    ),
  });
  await info.attach('main-thread-profile.json', {
    body: JSON.stringify(
      motionReport({
        title: info.title,
        ticks,
        windowMs,
        totals,
        attribution,
        hottest,
        sources,
      }),
      null,
      2
    ),
    contentType: 'application/json',
  });
}
