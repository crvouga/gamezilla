import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import {
  isDescribed,
  MAX_DESCRIPTION_LENGTH,
  pictureType,
} from '@pkgs/feedback-shared-ts/bug-report';
import type { DebugBuffer } from '@pkgs/feedback-shared-ts/debug-buffer';
import { collectDiagnostics } from '@pkgs/feedback-shared-ts/diagnostics';
import type {
  BugReportSubject,
  DiagnosticProvider,
  ScreenshotFile,
} from '@pkgs/feedback-shared-ts/types';
import { mergeEvents, withDeadline } from './controller-support';
import type { BugReportNotice } from './copy';
import { addToDraft, type ChosenFile } from './draft-files';
import type { ConnectionPort, ScreenshotPort } from './ports';
import { RetrySchedule } from './retry-schedule';
import type { SendBugReport, SendOutcome } from './sender';
import type { BugReportStorage, Draft, KeptBugReport } from './storage';

export type BugReportPhase = 'draft' | 'sending' | 'done';

type SendAttempt = {
  readonly outcome: SendOutcome | 'offline';
  readonly keptAs: string | null;
};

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

export const SCREENSHOT_DEADLINE_MS = 2500;
const DETAILS_DEADLINE_MS = 1500;
export const RETRY_MS = 60_000;
export const MAX_RETRY_MS = 30 * 60_000;
const LIMIT_RETRY_MS = 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

const INITIAL: BugReportState = {
  open: false,
  phase: 'draft',
  description: '',
  screenshots: [],
  attachments: [],
  adding: 0,
  notice: null,
  waiting: 0,
};

function hasStarted(draft: Draft): boolean {
  return (
    draft.description.trim() !== '' ||
    draft.screenshotRemoved === true ||
    draft.attachments.length > 0 ||
    draft.screenshots.some((screenshot) => !screenshot.auto)
  );
}

export class BugReportController {
  private current = INITIAL;
  private draft: Draft | null = null;
  private readonly urls = new Map<string, string | null>();
  private readonly listeners = new Set<() => void>();
  private queue: Promise<unknown> = Promise.resolve();
  private sending: Promise<void> | null = null;
  private capturing: Promise<void> | null = null;
  private flushing: Promise<void> | null = null;
  private saveQueued = false;
  private pendingOpen = false;
  private readonly retry: RetrySchedule;
  private retryMs = RETRY_MS;
  private held: 'later' | 'limit' | null = null;
  private disposed = false;
  readonly ready: Promise<void>;

  constructor(private readonly options: BugReportControllerOptions) {
    this.retry = new RetrySchedule(options.timers, () => void this.flush());
    this.ready = this.enqueue(() => this.load());
  }

  readonly state = (): BugReportState => this.current;

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private set(change: Partial<BugReportState>): void {
    this.current = { ...this.current, ...change };
    for (const listener of this.listeners) listener();
  }

  private enqueue<Result>(
    work: () => Promise<Result>
  ): Promise<Result | undefined> {
    const next = this.queue.then(work).catch(() => undefined);
    this.queue = next;
    return next;
  }

  private async load(): Promise<void> {
    const { storage } = this.options;
    this.draft = await storage.loadDraft();
    this.set({
      description: this.draft.description,
      screenshots: await this.views(),
      attachments: this.attachmentViews(),
      waiting: (await storage.waitingIds()).length,
    });
    void this.flush();
  }

  private attachmentViews(): BugReportState['attachments'] {
    return (this.draft?.attachments ?? []).map(({ id, name, size }) => ({
      id,
      name,
      size,
    }));
  }

  private cachedViews(): BugReportState['screenshots'] {
    return (this.draft?.screenshots ?? []).map(({ id }) => ({
      id,
      url: this.urls.get(id) ?? null,
    }));
  }

  private async views(): Promise<BugReportState['screenshots']> {
    const views = [];
    for (const { id } of this.draft?.screenshots ?? []) {
      if (!this.urls.has(id))
        this.urls.set(id, await this.options.storage.pictureUrl(id));
      views.push({ id, url: this.urls.get(id) ?? null });
    }
    return views;
  }

  private saveSoon(): void {
    if (this.saveQueued) return;
    this.saveQueued = true;
    void this.enqueue(async () => {
      this.saveQueued = false;
      if (this.draft) await this.options.storage.saveDraft(this.draft);
    });
  }

  private captureScreenshot(draft: Draft): Promise<ScreenshotFile | null> {
    const { screenshot, timers } = this.options;
    const highlight = draft.subject?.box;
    return withDeadline(
      Promise.resolve().then(() =>
        screenshot.capture(highlight ? { highlight } : undefined)
      ),
      timers,
      SCREENSHOT_DEADLINE_MS,
      null
    ).catch(() => null);
  }

  private async attachScreenshot(
    draft: Draft,
    file: ScreenshotFile | null
  ): Promise<void> {
    const { storage } = this.options;
    const contentType = file ? pictureType(file.bytes) : null;
    if (!file || contentType === null || this.draft !== draft) return;
    const id = this.options.createId();
    await storage.putPicture(id, { contentType, bytes: file.bytes });
    draft.screenshots = [{ id, contentType, auto: true }, ...draft.screenshots];
    await storage.saveDraft(draft);
    this.set({ screenshots: await this.views() });
  }

  private beginScreenshot(draft: Draft): void {
    const taking = this.captureScreenshot(draft);
    this.set({ adding: this.current.adding + 1 });
    const attached = taking
      .then((file) => this.enqueue(() => this.attachScreenshot(draft, file)))
      .finally(() => {
        this.set({ adding: this.current.adding - 1 });
        if (this.capturing === attached) this.capturing = null;
      });
    this.capturing = attached;
  }

  readonly open = (subject?: BugReportSubject): Promise<void> => {
    if (this.current.open || this.disposed) return Promise.resolve();
    if (this.current.phase === 'sending') {
      this.set({ open: true });
      return Promise.resolve();
    }
    const draft = this.draft;
    if (!draft) {
      this.pendingOpen = true;
      this.set({ open: true });
      return this.enqueue(() => this.openDraft(subject, true));
    }
    const started = hasStarted(draft);
    const stale = started ? [] : draft.screenshots.map(({ id }) => id);
    if (!started) this.startFreshDraft(draft, subject);
    this.set({
      open: true,
      phase: 'draft',
      notice: null,
      description: draft.description,
      screenshots: started ? this.cachedViews() : [],
      attachments: this.attachmentViews(),
    });
    return this.enqueue(() => this.finishOpen(draft, started, stale));
  };

  private async finishOpen(
    draft: Draft,
    started: boolean,
    stale: readonly string[]
  ): Promise<void> {
    const { storage } = this.options;
    if (this.draft !== draft || this.disposed) return;
    if (started) {
      const views = await this.views();
      if (this.draft === draft && this.current.open)
        this.set({ screenshots: views });
    }
    for (const id of stale) await storage.deletePicture(id);
    await storage.saveDraft(draft);
  }

  private async openDraft(
    subject?: BugReportSubject,
    fromPending = false
  ): Promise<void> {
    const draft = this.draft;
    if (fromPending) {
      if (!this.pendingOpen) return;
      this.pendingOpen = false;
    } else if (this.current.open) {
      return;
    }
    if (!draft || this.disposed) return;
    if (this.current.phase === 'sending') {
      this.set({ open: true });
      return;
    }
    const started = hasStarted(draft);
    const stale = started ? [] : draft.screenshots.map(({ id }) => id);
    if (!started) this.startFreshDraft(draft, subject);
    this.set({
      open: true,
      phase: 'draft',
      notice: null,
      description: draft.description,
      screenshots: started ? this.cachedViews() : [],
      attachments: this.attachmentViews(),
    });
    await this.finishOpen(draft, started, stale);
  }

  private startFreshDraft(draft: Draft, subject?: BugReportSubject): void {
    draft.screenshots = [];
    draft.events = this.options.debug.snapshot();
    if (subject) draft.subject = subject;
    else delete draft.subject;
    this.beginScreenshot(draft);
  }

  readonly close = (): void => {
    this.pendingOpen = false;
    if (this.current.phase === 'done')
      this.set({ open: false, phase: 'draft', notice: null });
    else this.set({ open: false });
  };

  readonly describe = (description: string): void => {
    if (!this.draft || this.current.phase !== 'draft') return;
    this.draft.description = description.slice(0, MAX_DESCRIPTION_LENGTH);
    this.set({
      description: this.draft.description,
      notice: this.current.notice === 'describe' ? null : this.current.notice,
    });
    this.saveSoon();
  };

  readonly discard = (): Promise<void> => {
    const draft = this.draft;
    if (!draft || this.current.phase !== 'draft') return Promise.resolve();
    return this.enqueue(async () => {
      this.draft = await this.options.storage.clearDraft(draft);
      this.urls.clear();
      this.set({
        open: false,
        description: '',
        screenshots: [],
        attachments: [],
        notice: null,
      });
    });
  };

  readonly addFiles = (files: readonly ChosenFile[]): Promise<void> => {
    const draft = this.draft;
    if (!draft || this.current.phase !== 'draft' || files.length === 0)
      return Promise.resolve();
    this.set({ adding: this.current.adding + files.length, notice: null });
    return this.enqueue(async () => {
      for (const file of files) {
        try {
          if (this.draft === draft) await this.addFile(draft, file);
        } catch {
          this.refuse('failed');
        } finally {
          this.set({ adding: this.current.adding - 1 });
        }
      }
    });
  };

  private refuse(notice: BugReportNotice): void {
    if (this.current.notice === null) this.set({ notice });
  }

  private async addFile(draft: Draft, file: ChosenFile): Promise<void> {
    const outcome = await addToDraft(
      {
        storage: this.options.storage,
        createId: this.options.createId,
        capturing: this.capturing !== null,
      },
      draft,
      file
    );
    if ('refused' in outcome) {
      this.refuse(outcome.refused);
      return;
    }
    this.set(
      outcome.added === 'screenshot'
        ? { screenshots: await this.views() }
        : { attachments: this.attachmentViews() }
    );
  }

  readonly removeScreenshot = (id: string): void => {
    const draft = this.draft;
    if (!draft || this.current.phase !== 'draft') return;
    draft.screenshots = draft.screenshots.filter((entry) => entry.id !== id);
    draft.screenshotRemoved = true;
    this.set({
      screenshots: this.current.screenshots.filter((entry) => entry.id !== id),
      notice: null,
    });
    void this.enqueue(async () => {
      await this.options.storage.deletePicture(id);
      if (this.draft === draft) await this.options.storage.saveDraft(draft);
    });
  };

  readonly removeAttachment = (id: string): void => {
    const draft = this.draft;
    if (!draft || this.current.phase !== 'draft') return;
    draft.attachments = draft.attachments.filter((entry) => entry.id !== id);
    this.set({ attachments: this.attachmentViews(), notice: null });
    void this.enqueue(async () => {
      await this.options.storage.deleteAttachment(id);
      if (this.draft === draft) await this.options.storage.saveDraft(draft);
    });
  };

  readonly send = (): Promise<void> => {
    if (this.sending !== null) return this.sending;
    if (!this.draft || this.current.phase !== 'draft') return Promise.resolve();
    if (!isDescribed(this.draft.description)) {
      this.set({ notice: 'describe' });
      return Promise.resolve();
    }
    this.set({ phase: 'sending', notice: null });
    this.sending = this.deliver(this.draft).finally(() => {
      this.sending = null;
    });
    return this.sending;
  };

  private async payload(draft: Draft): Promise<KeptBugReport> {
    const { storage, clock, timers, providers, debug } = this.options;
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
            DETAILS_DEADLINE_MS
          ),
        },
        ...(draft.subject ? { subject: draft.subject } : {}),
      },
      files: { pictures, attachments },
    };
  }

  private async deliver(draft: Draft): Promise<void> {
    await this.capturing;
    const ready = await this.enqueue(() => this.payload(draft));
    if (!ready) {
      this.set({ phase: 'draft', notice: 'failed' });
      return;
    }
    const attempt: SendAttempt = this.options.connection.online()
      ? await this.sendInTurn(ready)
      : { outcome: 'offline', keptAs: null };
    await this.enqueue(() => this.settle(draft, ready, attempt));
  }

  private async sendInTurn(report: KeptBugReport): Promise<SendAttempt> {
    if (this.current.waiting > 0) await this.flush();
    if (this.current.waiting > 0 && this.held !== null)
      return { outcome: this.held, keptAs: null };
    const keptAs = await this.options.storage.keep(report).catch(() => null);
    if (keptAs === null) return { outcome: 'failed', keptAs };
    return {
      outcome: await this.options.send(report.submission, report.files),
      keptAs,
    };
  }

  private async settle(
    draft: Draft,
    report: KeptBugReport,
    { outcome, keptAs }: SendAttempt
  ): Promise<void> {
    const { storage } = this.options;
    const delivered = outcome === 'sent' || outcome === 'failed';
    if (delivered && keptAs !== null) await storage.dropWaiting(keptAs);
    if (outcome === 'failed') {
      this.set({
        phase: 'draft',
        notice: outcome,
        waiting: (await storage.waitingIds()).length,
      });
      return;
    }
    if (!delivered && keptAs === null) {
      try {
        await storage.keep(report);
      } catch {
        this.set({ phase: 'draft', notice: 'failed' });
        return;
      }
    }
    this.draft = await storage.clearDraft(draft);
    this.urls.clear();
    this.set({
      phase: 'done',
      notice: outcome,
      description: '',
      screenshots: [],
      attachments: [],
      waiting: (await storage.waitingIds()).length,
    });
    if (outcome === 'limit') this.retryMs = this.untilLimitStartsAgain();
    this.retrySoon();
  }

  private untilLimitStartsAgain(): number {
    const sinceMidnight = this.options.clock.now() % DAY_MS;
    return sinceMidnight < LIMIT_RETRY_MS
      ? LIMIT_RETRY_MS
      : DAY_MS - sinceMidnight;
  }

  private retrySoon(): void {
    if (this.disposed || this.current.waiting === 0) return;
    this.retry.arm(this.retryMs);
  }

  readonly flush = (): Promise<void> => {
    this.flushing ??= this.sendWaiting()
      .catch(() => undefined)
      .finally(() => {
        this.flushing = null;
        this.retrySoon();
      });
    return this.flushing;
  };

  private async sendWaiting(): Promise<void> {
    const { storage, connection } = this.options;
    let next = RETRY_MS;
    this.held = null;
    for (const id of await storage.waitingIds()) {
      if (this.disposed || !connection.online()) break;
      const outcome = await this.sendKept(id);
      if (outcome === 'limit' || outcome === 'later') {
        this.held = outcome;
        next = this.retryDelayAfter(outcome);
        break;
      }
      await storage.dropWaiting(id);
    }
    this.retryMs = next;
    this.set({ waiting: (await storage.waitingIds()).length });
  }

  private async sendKept(id: string): Promise<SendOutcome> {
    const { storage, send } = this.options;
    const kept = await storage.readWaiting(id);
    return kept ? send(kept.submission, kept.files) : 'failed';
  }

  private retryDelayAfter(outcome: 'limit' | 'later'): number {
    return outcome === 'limit'
      ? this.untilLimitStartsAgain()
      : Math.min(this.retryMs * 2, MAX_RETRY_MS);
  }

  async settled(): Promise<void> {
    await this.queue;
    await this.sending;
    await this.capturing;
    await this.flushing;
    await this.queue;
  }

  dispose(): void {
    this.disposed = true;
    this.retry.cancel();
    this.listeners.clear();
  }
}
