import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { DebugBuffer } from '@pkgs/feedback-shared-ts/debug-buffer';
import type {
  DebugEvent,
  DiagnosticProvider,
} from '@pkgs/feedback-shared-ts/types';
import type { BugReportNotice } from './copy';
import type { ConnectionPort, ScreenshotPort } from './ports';
import type { SendBugReport } from './sender';
import type { BugReportStorage, Draft } from './storage';

const MAX_KEPT_EVENTS = 300;

export type BugReportPhase = 'draft' | 'sending' | 'done';

export type BugReportState = {
  readonly open: boolean;
  readonly phase: BugReportPhase;
  readonly description: string;
  readonly screenshots: readonly {
    readonly id: string;
    readonly url: string | null;
  }[];
  readonly attachments: readonly {
    readonly id: string;
    readonly name: string;
    readonly size: number;
  }[];
  readonly adding: number;
  readonly notice: BugReportNotice | null;
  readonly waiting: number;
};

export type BugReportControllerOptions = {
  readonly storage: BugReportStorage;
  readonly send: SendBugReport;
  readonly screenshot: ScreenshotPort;
  readonly connection: ConnectionPort;
  readonly debug: DebugBuffer;
  readonly providers: () => readonly DiagnosticProvider[];
  readonly clock: Clock;
  readonly timers: Timers;
  readonly createId: () => string;
};

export const INITIAL_BUG_REPORT_STATE: BugReportState = {
  open: false,
  phase: 'draft',
  description: '',
  screenshots: [],
  attachments: [],
  adding: 0,
  notice: null,
  waiting: 0,
};

export function hasStartedDraft(draft: Draft): boolean {
  return (
    draft.description.trim() !== '' ||
    draft.screenshotRemoved === true ||
    draft.attachments.length > 0 ||
    draft.screenshots.some((screenshot) => !screenshot.auto)
  );
}

export function withDeadline<T>(
  work: Promise<T>,
  timers: Timers,
  ms: number,
  late: T
): Promise<T> {
  return new Promise((resolve) => {
    const handle = timers.setTimeout(() => resolve(late), ms);
    const finish = (value: T): void => {
      timers.clearTimeout(handle);
      resolve(value);
    };
    work.then(finish, () => finish(late));
  });
}

export function mergeEvents(
  kept: readonly DebugEvent[],
  fresh: readonly DebugEvent[]
): readonly DebugEvent[] {
  const first = fresh[0]?.at;
  const before = first ? kept.filter((event) => event.at < first) : kept;
  return [...before, ...fresh].slice(-MAX_KEPT_EVENTS);
}
