// @io-wall-ok timers
import {
  isLayoutShiftViolation,
  isLayoutStabilityReading,
  LAYOUT_STABILITY_BINDING,
  type LayoutShiftViolation,
  type LayoutStabilityReading,
  layoutStabilityProblems,
} from '@pkgs/layout-stability-shared-ts/layout-stability';
import {
  layoutStabilityScript,
  READ_LAYOUT_STABILITY_SCRIPT,
} from '@pkgs/layout-stability-shared-ts/layout-stability-monitor';
import type { Browser, BrowserContext, Frame, Page } from '@playwright/test';
import { connectPlayInput } from './play-input-bridge';
import { readScriptlessFrame } from './scriptless-frame';

const READ_LIMIT_MS = 5_000;

export type LayoutStabilityTracker = {
  readonly settle: () => Promise<void>;
  readonly measured: () => number;
  readonly problems: () => readonly string[];
  readonly violations: () => readonly LayoutShiftViolation[];
};

type TrackerState = {
  readonly contexts: Set<BrowserContext>;
  readonly measured: Set<string>;
  readonly violations: Map<string, LayoutShiftViolation>;
  readonly failures: string[];
};

function isStorybookOwnPage(url: URL): boolean {
  if (url.hostname !== '127.0.0.1') return false;
  if (url.pathname === '/iframe.html')
    return url.searchParams.get('viewMode') === 'docs';
  return (
    url.pathname === '/' &&
    /^\/(?:story|docs)\//.test(url.searchParams.get('path') ?? '')
  );
}

export function isLayoutGoverned(url: string): boolean {
  return !URL.canParse(url) || !isStorybookOwnPage(new URL(url));
}

function keep(state: TrackerState, violation: LayoutShiftViolation): void {
  if (!isLayoutGoverned(violation.url)) return;
  state.violations.set(
    `${violation.url}|${String(violation.atMs)}|${String(violation.value)}`,
    violation
  );
}

function receive(state: TrackerState, report: unknown): void {
  const parsed: unknown =
    typeof report === 'string' ? JSON.parse(report) : undefined;
  if (isLayoutShiftViolation(parsed)) keep(state, parsed);
  else state.failures.push('  a document reported a malformed layout shift');
}

async function readFrame(frame: Frame): Promise<unknown> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error('the page did not answer')),
      READ_LIMIT_MS
    );
  });
  try {
    return await Promise.race([
      frame.evaluate(READ_LAYOUT_STABILITY_SCRIPT),
      late,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function keepReading(
  state: TrackerState,
  reading: LayoutStabilityReading
): void {
  state.measured.add(reading.documentId);
  if (reading.status === 'measured')
    for (const violation of reading.violations) keep(state, violation);
  state.failures.push(
    ...layoutStabilityProblems([
      reading.status === 'measured'
        ? {
            ...reading,
            shifts: reading.shifts - reading.violations.length,
            violations: [],
          }
        : reading,
    ])
  );
}

async function settleFrame(state: TrackerState, frame: Frame): Promise<void> {
  const url = frame.url();
  if (!isLayoutGoverned(url)) return;
  try {
    const reading =
      (await readScriptlessFrame(frame)) ?? (await readFrame(frame));
    if (frame.isDetached()) return;
    if (isLayoutStabilityReading(reading)) keepReading(state, reading);
    else
      state.failures.push(`  ${url} has no layout stability instrumentation`);
  } catch (error) {
    if (!frame.isDetached())
      state.failures.push(`  ${url} could not be measured: ${String(error)}`);
  }
}

async function settlePage(state: TrackerState, page: Page): Promise<void> {
  if (page.isClosed()) return;
  await Promise.all(page.frames().map((frame) => settleFrame(state, frame)));
}

async function settleContext(
  state: TrackerState,
  context: BrowserContext
): Promise<void> {
  await Promise.all(context.pages().map((page) => settlePage(state, page)));
}

function settleBeforePageCloses(tracker: () => TrackerState, page: Page): void {
  const close = page.close.bind(page);
  page.close = async (options) => {
    await settlePage(tracker(), page);
    await close(options);
  };
}

async function instrumentContext(
  tracker: () => TrackerState,
  context: BrowserContext
): Promise<void> {
  tracker().contexts.add(context);
  await context.exposeBinding(
    LAYOUT_STABILITY_BINDING,
    (_source, report: unknown) => receive(tracker(), report)
  );
  await context.addInitScript({ content: layoutStabilityScript() });
  await connectPlayInput(context);
  context.on('page', (page) => settleBeforePageCloses(tracker, page));
  const close = context.close.bind(context);
  context.close = async (options) => {
    await settleContext(tracker(), context);
    tracker().contexts.delete(context);
    await close(options);
  };
}

function emptyState(): TrackerState {
  return {
    contexts: new Set(),
    measured: new Set(),
    violations: new Map(),
    failures: [],
  };
}

export function trackBrowserLayout(browser: Browser): {
  readonly begin: () => LayoutStabilityTracker;
} {
  let state = emptyState();
  const tracker = () => state;
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (options) => {
    const context = await newContext(options);
    await instrumentContext(tracker, context);
    return context;
  };
  return {
    begin: () => {
      const test = emptyState();
      for (const context of state.contexts) test.contexts.add(context);
      state = test;
      return {
        settle: async () => {
          await Promise.all(
            [...test.contexts].map((context) => settleContext(test, context))
          );
        },
        measured: () => test.measured.size,
        violations: () => [...test.violations.values()],
        problems: () => [
          ...layoutStabilityProblems([
            {
              status: 'measured',
              documentId: 'test',
              cumulative: 0,
              shifts: test.violations.size,
              violations: [...test.violations.values()],
            },
          ]),
          ...new Set(test.failures),
        ],
      };
    },
  };
}
