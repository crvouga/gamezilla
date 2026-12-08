import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { DebugBuffer } from '@pkgs/feedback-shared-ts/debug-buffer';
import { collectDiagnostics } from '@pkgs/feedback-shared-ts/diagnostics';
import type {
  BugReportSubject,
  DebugEvent,
  DiagnosticProvider,
  ScreenshotFile,
} from '@pkgs/feedback-shared-ts/types';
import type { BugReportNotice } from './copy';
import type {
  ConnectionPort,
  ScreenshotPort,
  VideoCompressionPort,
} from './ports';
import type { SendBugReport } from './sender';
import type { BugReportStorage, Draft, KeptBugReport } from './storage';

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
  readonly compressing: boolean;
  readonly notice: BugReportNotice | null;
  readonly waiting: number;
};

export type BugReportControllerOptions = {
  readonly storage: BugReportStorage;
  readonly send: SendBugReport;
  readonly screenshot: ScreenshotPort;
  readonly compressVideo?: VideoCompressionPort | undefined;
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
  compressing: false,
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

export type ActiveScreenshotCapture = {
  readonly promise: Promise<ScreenshotFile | null>;
  readonly abort: () => void;
};

export function startScreenshotCapture(args: {
  readonly screenshot: ScreenshotPort;
  readonly timers: Timers;
  readonly deadlineMs: number;
  readonly highlight?: BugReportSubject['box'] | undefined;
}): ActiveScreenshotCapture {
  const controller = new AbortController();
  let taking: Promise<ScreenshotFile | null>;
  try {
    taking = Promise.resolve(
      args.screenshot.capture({
        ...(args.highlight ? { highlight: args.highlight } : {}),
        signal: controller.signal,
      })
    );
  } catch {
    return { promise: Promise.resolve(null), abort: () => undefined };
  }
  const promise = new Promise<ScreenshotFile | null>((resolve) => {
    const handle = args.timers.setTimeout(() => {
      controller.abort();
      resolve(null);
    }, args.deadlineMs);
    const finish = (value: ScreenshotFile | null): void => {
      args.timers.clearTimeout(handle);
      resolve(value);
    };
    taking.then(finish, () => finish(null));
  });
  return { promise, abort: () => controller.abort() };
}

export class DraftSaveDebounce {
  private dirty = false;
  private timer: unknown = null;

  constructor(
    private readonly timers: Timers,
    private readonly delayMs: number,
    private readonly onFlush: () => void
  ) {}

  schedule(): void {
    this.dirty = true;
    this.clearTimer();
    this.timer = this.timers.setTimeout(() => {
      this.timer = null;
      this.flush();
    }, this.delayMs);
  }

  flush(): void {
    this.clearTimer();
    if (!this.dirty) return;
    this.dirty = false;
    this.onFlush();
  }

  cancel(): void {
    this.clearTimer();
    this.dirty = false;
  }

  private clearTimer(): void {
    if (this.timer === null) return;
    this.timers.clearTimeout(this.timer);
    this.timer = null;
  }
}

export function mergeEvents(
  kept: readonly DebugEvent[],
  fresh: readonly DebugEvent[]
): readonly DebugEvent[] {
  const first = fresh[0]?.at;
  const before = first ? kept.filter((event) => event.at < first) : kept;
  return [...before, ...fresh].slice(-MAX_KEPT_EVENTS);
}

export async function buildDraftPayload(
  options: BugReportControllerOptions,
  draft: Draft,
  detailsDeadlineMs: number
): Promise<KeptBugReport> {
  const { storage, clock, timers, providers, debug } = options;
  const pictures = [];
  for (const screenshot of draft.screenshots) {
    const picture = await storage.readPicture(screenshot);
    if (picture) pictures.push(picture);
  }
  const attachments = [];
  for (const attachment of draft.attachments) {
    const file = await storage.readAttachment(attachment);
    if (file) attachments.push(file);
  }
  return {
    submission: {
      schema: 'bug-report/v1',
      id: draft.reportId,
      reporterId: await storage.reporterId(),
      description: draft.description.trim(),
      createdAt: new Date(clock.now()).toISOString(),
      debugInfo: {
        events: mergeEvents(draft.events, debug.snapshot()),
        details: await collectDiagnostics(
          providers(),
          timers,
          detailsDeadlineMs
        ),
      },
      ...(draft.subject ? { subject: draft.subject } : {}),
    },
    files: { pictures, attachments },
  };
}
