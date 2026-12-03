export type Diagnostic =
  | {
      readonly name: string;
      readonly status: 'available';
      readonly value: unknown;
    }
  | {
      readonly name: string;
      readonly status: 'unavailable';
      readonly reason: string;
    };

export type DiagnosticProvider = {
  readonly name: string;
  collect(signal: AbortSignal): unknown;
};

export type DebugEventKind = 'navigation' | 'choice' | 'trouble' | 'connection';

export type DebugEvent = {
  readonly at: string;
  readonly kind: DebugEventKind;
  readonly text: string;
};

export type DebugInfo = {
  readonly events: readonly DebugEvent[];
  readonly details: readonly Diagnostic[];
};

export type ScreenshotFile = {
  readonly contentType: string;
  readonly bytes: Uint8Array;
};

export type AttachmentFile = {
  readonly name: string;
  readonly contentType: string;
  readonly bytes: Uint8Array;
};

export type BugReportFiles = {
  readonly pictures: readonly ScreenshotFile[];
  readonly attachments: readonly AttachmentFile[];
};

export type Attachment = {
  readonly name: string;
  readonly contentType: string;
  readonly size: number;
  readonly url: string;
};

export type Screenshot = {
  readonly contentType: string;
  readonly size: number;
  readonly url: string;
};

export type ScreenBox = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export type BugReportSubject = {
  readonly testIds: readonly string[];
  readonly component: string | null;
  readonly screen: string | null;
  readonly name: string | null;
  readonly role: string | null;
  readonly box: ScreenBox;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly pointer: { readonly x: number; readonly y: number } | null;
  readonly selectedText: string | null;
};

export type BugReportSubmission = {
  readonly schema: 'bug-report/v1';
  readonly id: string;
  readonly reporterId: string;
  readonly description: string;
  readonly createdAt: string;
  readonly debugInfo: DebugInfo;
  readonly subject?: BugReportSubject;
};

export type BugReport = BugReportSubmission & {
  readonly screenshots: readonly Screenshot[];
  readonly attachments: readonly Attachment[];
};

export type CreatedIssue = {
  readonly id: string;
  readonly url?: string;
  readonly location?: string;
};

export type ReceivedBugReport = {
  readonly reporterId: string;
  readonly issue: CreatedIssue;
};

export type DailyBugReports = {
  readonly fromDevice: number;
  readonly total: number;
};

export type BugReportRecords = {
  find(id: string): Promise<ReceivedBugReport | null>;
  countOnDay(day: string, reporterId: string): Promise<DailyBugReports>;
  record(report: BugReport): Promise<CreatedIssue>;
  check(): Promise<void>;
};

export type BugReportAttachment = {
  readonly contentType: string;
  readonly body: ReadableStream<Uint8Array>;
  readonly size: number;
};

export type BugReportAttachments = {
  put(
    id: string,
    name: string,
    bytes: Uint8Array,
    contentType: string
  ): Promise<void>;
  get(id: string, name: string): Promise<BugReportAttachment | null>;
  check(): Promise<void>;
};

export type BugReportStore = {
  readonly records: BugReportRecords;
  readonly attachments: BugReportAttachments;
};
