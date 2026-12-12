import type { CDPSession } from '@playwright/test';

export type TraceEvent = {
  name: string;
  ph: string;
  pid: number;
  tid: number;
  ts: number;
  dur?: number;
  tdur?: number;
  args?: {
    name?: string;
    data?: {
      functionName?: string;
      url?: string;
      startTime?: number;
      cpuProfile?: {
        nodes?: {
          id: number;
          callFrame: {
            functionName?: string;
            url?: string;
            lineNumber?: number;
          };
        }[];
        samples?: number[];
      };
      timeDeltas?: number[];
    };
  };
  id?: string;
};

export type LongTaskBreakdown = {
  wallMs: number;
  threadMs: number | null;
  events: [string, number][];
  selfTime: [string, number][];
};

const TOP = 12;
const round = (ms: number) => Math.round(ms * 10) / 10;

function eventLabel(event: TraceEvent): string {
  const data = event.args?.data;
  if (event.name === 'FunctionCall' && data)
    return `FunctionCall ${data.functionName ?? ''} ${(data.url ?? '').split('/').pop() ?? ''}`;
  return event.name;
}

function top(totals: Map<string, number>): [string, number][] {
  return [...totals]
    .sort((a, b) => b[1] - a[1])
    .slice(0, TOP)
    .map(([name, micros]) => [name, round(micros / 1000)]);
}

function frameLabel(frame: {
  functionName?: string;
  url?: string;
  lineNumber?: number;
}): string {
  const name = frame.functionName || '(anonymous)';
  const file = frame.url ? frame.url.split('/').pop() : undefined;
  return file ? `${name} ${file}:${(frame.lineNumber ?? 0) + 1}` : name;
}

type TraceData = NonNullable<NonNullable<TraceEvent['args']>['data']>;

type CpuProfileState = {
  pid: number;
  tid: number;
  time: number;
  frames: Map<number, string>;
  samples: { ts: number; frame: string }[];
};

function startCpuProfile(
  event: TraceEvent,
  startTime: number
): CpuProfileState {
  return {
    pid: event.pid,
    tid: event.tid,
    time: startTime,
    frames: new Map(),
    samples: [],
  };
}

function appendProfileChunk(profile: CpuProfileState, data: TraceData): void {
  for (const node of data.cpuProfile?.nodes ?? []) {
    profile.frames.set(node.id, frameLabel(node.callFrame));
  }
  const ids = data.cpuProfile?.samples ?? [];
  ids.forEach((id, index) => {
    profile.time += data.timeDeltas?.[index] ?? 0;
    profile.samples.push({
      ts: profile.time,
      frame: profile.frames.get(id) ?? `node ${id}`,
    });
  });
}

function cpuSamples(events: readonly TraceEvent[]) {
  const profiles = new Map<string, CpuProfileState>();
  for (const event of events) {
    const key = `${event.pid}:${event.id ?? ''}`;
    const data = event.args?.data;
    if (event.name === 'Profile' && data?.startTime !== undefined)
      profiles.set(key, startCpuProfile(event, data.startTime));
    if (event.name !== 'ProfileChunk' || !data) continue;
    const profile = profiles.get(key);
    if (profile) appendProfileChunk(profile, data);
  }
  return [...profiles.values()];
}

export function summarizeLongTasks(
  events: readonly TraceEvent[],
  minimumMs = 50
): LongTaskBreakdown[] {
  const mainThreads = new Set(
    events
      .filter(
        (event) =>
          event.ph === 'M' &&
          event.name === 'thread_name' &&
          event.args?.name === 'CrRendererMain'
      )
      .map((event) => `${event.pid}:${event.tid}`)
  );
  const onMain = (event: TraceEvent) =>
    mainThreads.has(`${event.pid}:${event.tid}`);
  const tasks = events.filter(
    (event) =>
      onMain(event) &&
      event.ph === 'X' &&
      (event.name === 'RunTask' ||
        event.name === 'ThreadControllerImpl::RunTask') &&
      (event.dur ?? 0) >= minimumMs * 1000
  );
  const profiles = cpuSamples(events);
  return tasks.map((task) => ({
    wallMs: round((task.dur ?? 0) / 1000),
    threadMs: task.tdur === undefined ? null : round(task.tdur / 1000),
    events: top(nestedEvents(task, events)),
    selfTime: top(sampledSelfTime(task, profiles)),
  }));
}

function within(task: TraceEvent, event: TraceEvent): boolean {
  return (
    event !== task &&
    event.pid === task.pid &&
    event.tid === task.tid &&
    event.ph === 'X' &&
    event.ts >= task.ts &&
    event.ts + (event.dur ?? 0) <= task.ts + (task.dur ?? 0)
  );
}

function nestedEvents(task: TraceEvent, events: readonly TraceEvent[]) {
  const totals = new Map<string, number>();
  for (const event of events) {
    if (!within(task, event)) continue;
    const label = eventLabel(event);
    totals.set(label, (totals.get(label) ?? 0) + (event.dur ?? 0));
  }
  return totals;
}

function sampledSelfTime(
  task: TraceEvent,
  profiles: ReturnType<typeof cpuSamples>
) {
  const start = task.ts;
  const end = task.ts + (task.dur ?? 0);
  const self = new Map<string, number>();
  for (const profile of profiles) {
    if (profile.pid !== task.pid) continue;
    let previous: number | undefined;
    for (const sample of profile.samples) {
      if (sample.ts >= start && sample.ts <= end && previous !== undefined)
        self.set(
          sample.frame,
          (self.get(sample.frame) ?? 0) + (sample.ts - previous)
        );
      previous = sample.ts;
    }
  }
  return self;
}

const CATEGORIES = [
  'toplevel',
  'devtools.timeline',
  'disabled-by-default-devtools.timeline',
  'v8',
  'v8.execute',
  'disabled-by-default-v8.gc',
  'disabled-by-default-v8.cpu_profiler',
  'blink.user_timing',
];

function hasFieldOfType(
  value: object,
  field: string,
  type: 'string' | 'number'
): boolean {
  return typeof Reflect.get(value, field) === type;
}

function isTraceEvent(value: unknown): value is TraceEvent {
  return (
    typeof value === 'object' &&
    value !== null &&
    hasFieldOfType(value, 'name', 'string') &&
    hasFieldOfType(value, 'ph', 'string') &&
    hasFieldOfType(value, 'pid', 'number') &&
    hasFieldOfType(value, 'tid', 'number') &&
    hasFieldOfType(value, 'ts', 'number')
  );
}

export async function traceWindow(
  cdp: CDPSession,
  run: () => Promise<void>
): Promise<TraceEvent[]> {
  const events: TraceEvent[] = [];
  const collect = (payload: { value: unknown[] }) => {
    events.push(...payload.value.filter(isTraceEvent));
  };
  cdp.on('Tracing.dataCollected', collect);
  const complete = new Promise<void>((resolve) => {
    cdp.once('Tracing.tracingComplete', () => resolve());
  });
  await cdp.send('Tracing.start', {
    transferMode: 'ReportEvents',
    traceConfig: { includedCategories: CATEGORIES },
  });
  try {
    await run();
  } finally {
    await cdp.send('Tracing.end');
    await complete;
    cdp.off('Tracing.dataCollected', collect);
  }
  return events;
}
