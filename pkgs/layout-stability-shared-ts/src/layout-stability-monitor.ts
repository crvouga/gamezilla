import type {
  LayoutRect,
  LayoutShiftSource,
  LayoutShiftViolation,
  LayoutStabilityMonitor,
  LayoutStabilityReading,
} from './layout-stability';
import {
  LAYOUT_STABILITY_BINDING,
  LAYOUT_STABILITY_GLOBAL,
} from './layout-stability';

const SESSION_GAP_MS = 1_000;
const SESSION_LIMIT_MS = 5_000;

export type LayoutShiftSession = {
  value: number;
  firstAt: number;
  lastAt: number;
  worst: number;
};

export function createLayoutShiftSession(): LayoutShiftSession {
  return { value: 0, firstAt: 0, lastAt: 0, worst: 0 };
}

export function addToLayoutShiftSession(
  session: LayoutShiftSession,
  value: number,
  atMs: number
): void {
  const continues =
    session.value > 0 &&
    atMs - session.lastAt < SESSION_GAP_MS &&
    atMs - session.firstAt < SESSION_LIMIT_MS;
  session.value = continues ? session.value + value : value;
  if (!continues) session.firstAt = atMs;
  session.lastAt = atMs;
  session.worst = Math.max(session.worst, session.value);
}

export type MonitoredWindow = Window & typeof globalThis;

type MonitorState = {
  readonly window: MonitoredWindow;
  readonly session: LayoutShiftSession;
  readonly violations: LayoutShiftViolation[];
  readonly listeners: ((violation: LayoutShiftViolation) => void)[];
  observer: PerformanceObserver | null;
  unmeasured: string | null;
  shifts: number;
  trigger: string | null;
};

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

function describeLayoutElement(node: unknown): string {
  const start =
    node instanceof Element
      ? node
      : node instanceof Node
        ? node.parentElement
        : null;
  if (start === null) return 'a removed node';
  const names: string[] = [];
  let current: Element | null = start;
  for (let depth = 0; depth < 5 && current !== null; depth++) {
    const component = current.getAttribute('data-component');
    const testId = current.getAttribute('data-testid');
    names.unshift(
      `${current.tagName.toLowerCase()}${component === null ? '' : `[${component}]`}${testId === null ? '' : `#${testId}`}`
    );
    current = current.parentElement;
  }
  return names.join(' > ');
}

function layoutRectOf(value: unknown): LayoutRect {
  if (value instanceof DOMRectReadOnly)
    return { x: value.x, y: value.y, width: value.width, height: value.height };
  return { x: 0, y: 0, width: 0, height: 0 };
}

function layoutShiftSourcesOf(entry: object): readonly LayoutShiftSource[] {
  const sources: unknown = Reflect.get(entry, 'sources');
  if (!Array.isArray(sources)) return [];
  return sources.filter(isObject).map((source) => ({
    element: describeLayoutElement(Reflect.get(source, 'node')),
    previous: layoutRectOf(Reflect.get(source, 'previousRect')),
    current: layoutRectOf(Reflect.get(source, 'currentRect')),
  }));
}

function layoutDocumentState(window: MonitoredWindow): string {
  const { document } = window;
  const screen = document
    .querySelector('[data-screen]')
    ?.getAttribute('data-screen');
  return [
    `screen ${screen ?? 'none'}`,
    document.readyState,
    document.visibilityState,
    window.navigator.onLine ? 'online' : 'offline',
    `${String(window.innerWidth)}x${String(window.innerHeight)}`,
  ].join(', ');
}

function recordLayoutShift(state: MonitorState, entry: PerformanceEntry): void {
  const value: unknown = Reflect.get(entry, 'value');
  if (typeof value !== 'number' || value <= 0) return;
  if (Reflect.get(entry, 'hadRecentInput') === true) return;
  state.shifts += 1;
  addToLayoutShiftSession(state.session, value, entry.startTime);
  if (state.violations.length >= 50) return;
  const violation: LayoutShiftViolation = {
    value,
    atMs: entry.startTime,
    url: state.window.location.href,
    state: layoutDocumentState(state.window),
    trigger: state.trigger,
    sources: layoutShiftSourcesOf(entry),
  };
  state.violations.push(violation);
  for (const listener of state.listeners) listener(violation);
}

function drainLayoutShifts(state: MonitorState): void {
  for (const entry of state.observer?.takeRecords() ?? [])
    recordLayoutShift(state, entry);
}

function noteDroppedLayoutShifts(state: MonitorState, options: unknown): void {
  if (typeof options !== 'object' || options === null) return;
  const dropped: unknown = Reflect.get(options, 'droppedEntriesCount');
  if (typeof dropped === 'number' && dropped > 0)
    state.unmeasured = `the browser dropped ${String(dropped)} layout-shift entries before they were observed`;
}

function observeLayoutShifts(state: MonitorState): void {
  const Observer = state.window.PerformanceObserver;
  if (Observer?.supportedEntryTypes?.includes('layout-shift') !== true) {
    state.unmeasured = 'this browser does not report layout-shift entries';
    return;
  }
  try {
    const observer = new Observer((list, _observer, options?: unknown) => {
      noteDroppedLayoutShifts(state, options);
      for (const entry of list.getEntries()) recordLayoutShift(state, entry);
    });
    observer.observe({ type: 'layout-shift', buffered: true });
    state.observer = observer;
  } catch (error) {
    state.unmeasured = `observing layout shifts failed: ${String(error)}`;
  }
}

function trackLayoutTriggers(state: MonitorState): void {
  for (const type of [
    'pointerdown',
    'keydown',
    'popstate',
    'resize',
    'online',
    'offline',
  ])
    state.window.addEventListener(
      type,
      (event) => {
        state.trigger = `${type} at ${String(Math.round(event.timeStamp))} ms`;
      },
      { capture: true, passive: true }
    );
}

function startLayoutPageVisit(session: LayoutShiftSession): void {
  session.value = 0;
  session.firstAt = 0;
  session.lastAt = 0;
}

function trackLayoutPageLifecycle(state: MonitorState): void {
  const drain = (): void => drainLayoutShifts(state);
  state.window.addEventListener('pagehide', drain, { capture: true });
  state.window.document.addEventListener('visibilitychange', drain, {
    capture: true,
  });
  state.window.addEventListener(
    'pageshow',
    (event) => {
      if (event.persisted) startLayoutPageVisit(state.session);
    },
    { capture: true }
  );
}

function readLayoutStability(state: MonitorState): LayoutStabilityReading {
  drainLayoutShifts(state);
  const documentId = `${state.window.location.href}@${String(state.window.performance.timeOrigin)}`;
  if (state.unmeasured !== null)
    return { status: 'unmeasured', documentId, reason: state.unmeasured };
  return {
    status: 'measured',
    documentId,
    cumulative: state.session.worst,
    shifts: state.shifts,
    violations: [...state.violations],
  };
}

function createLayoutStabilityMonitor(
  window: MonitoredWindow
): LayoutStabilityMonitor {
  const state: MonitorState = {
    window,
    session: createLayoutShiftSession(),
    violations: [],
    listeners: [],
    observer: null,
    unmeasured: null,
    shifts: 0,
    trigger: null,
  };
  observeLayoutShifts(state);
  trackLayoutTriggers(state);
  trackLayoutPageLifecycle(state);
  return Object.freeze({
    read: () => readLayoutStability(state),
    subscribe: (listener: (violation: LayoutShiftViolation) => void) => {
      for (const violation of state.violations) listener(violation);
      state.listeners.push(listener);
    },
  });
}

function isLayoutStabilityMonitor(
  value: unknown
): value is LayoutStabilityMonitor {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof Reflect.get(value, 'read') === 'function' &&
    typeof Reflect.get(value, 'subscribe') === 'function'
  );
}

export function installLayoutStabilityMonitor(
  window: MonitoredWindow,
  name: string
): LayoutStabilityMonitor {
  const installed: unknown = Reflect.get(window, name);
  if (isLayoutStabilityMonitor(installed)) return installed;
  const monitor = createLayoutStabilityMonitor(window);
  Object.defineProperty(window, name, {
    value: monitor,
    writable: false,
    configurable: false,
    enumerable: false,
  });
  return monitor;
}

function reportLayoutStability(
  window: MonitoredWindow,
  monitor: LayoutStabilityMonitor,
  binding: string
): void {
  const report: unknown = Reflect.get(window, binding);
  if (typeof report !== 'function') return;
  monitor.subscribe((violation) => {
    report(JSON.stringify(violation));
  });
}

const INJECTED = [
  createLayoutShiftSession,
  addToLayoutShiftSession,
  isObject,
  describeLayoutElement,
  layoutRectOf,
  layoutShiftSourcesOf,
  layoutDocumentState,
  recordLayoutShift,
  drainLayoutShifts,
  noteDroppedLayoutShifts,
  observeLayoutShifts,
  trackLayoutTriggers,
  startLayoutPageVisit,
  trackLayoutPageLifecycle,
  readLayoutStability,
  createLayoutStabilityMonitor,
  isLayoutStabilityMonitor,
  installLayoutStabilityMonitor,
  reportLayoutStability,
] as const;

export function layoutStabilityScript(): string {
  const name = JSON.stringify(LAYOUT_STABILITY_GLOBAL);
  const binding = JSON.stringify(LAYOUT_STABILITY_BINDING);
  return [
    '(() => {',
    `const SESSION_GAP_MS = ${String(SESSION_GAP_MS)}, SESSION_LIMIT_MS = ${String(SESSION_LIMIT_MS)};`,
    ...INJECTED.map((helper) => helper.toString()),
    `reportLayoutStability(window, installLayoutStabilityMonitor(window, ${name}), ${binding});`,
    '})()',
  ].join('\n');
}

export const READ_LAYOUT_STABILITY_SCRIPT = `new Promise((resolve) => {
  const read = () => resolve(globalThis[${JSON.stringify(LAYOUT_STABILITY_GLOBAL)}]?.read() ?? null);
  const limit = setTimeout(read, 250);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    clearTimeout(limit);
    read();
  }));
})`;
