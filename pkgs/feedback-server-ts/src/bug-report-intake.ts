import type { Clock } from '@pkgs/clock-shared-ts/types';
import {
  attachmentName,
  attachmentType,
  DAILY_BUG_REPORT_LIMIT,
  type DailyBugReportLimit,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS,
  MAX_SCREENSHOT_BYTES,
  MAX_SCREENSHOTS,
  pictureType,
  readBugReportSubmission,
} from '@pkgs/feedback-shared-ts/bug-report';
import type {
  Attachment,
  AttachmentFile,
  BugReport,
  BugReportFiles,
  BugReportStore,
  BugReportSubmission,
  Screenshot,
} from '@pkgs/feedback-shared-ts/types';
import { isRecord } from './json-records';

export const DAILY_BUG_REPORT_CEILING = 500;

export type IntakeOptions = {
  readonly store: BugReportStore;
  readonly clock: Clock;
  readonly reportsUrl: string;
  readonly onFailure?: (error: unknown) => void;
};

export type IntakeOutcome =
  | { readonly status: 200 | 201; readonly id: string }
  | { readonly status: 400 | 409 | 429 | 503; readonly error: string };

type Picture = { readonly contentType: string; readonly bytes: Uint8Array };

const JSON_TYPE = 'application/json';
const STORED_ATTACHMENT_TYPE = 'application/octet-stream';

async function readPictures(form: FormData): Promise<readonly Picture[]> {
  const files = form.getAll('screenshot');
  if (files.length > MAX_SCREENSHOTS) throw new Error('Too many screenshots');
  const pictures: Picture[] = [];
  for (const file of files) {
    if (typeof file === 'string' || file.size > MAX_SCREENSHOT_BYTES)
      throw new Error('Invalid screenshot');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const contentType = pictureType(bytes);
    if (contentType === null) throw new Error('Invalid screenshot');
    pictures.push({ contentType, bytes });
  }
  return pictures;
}

async function readAttachments(
  form: FormData
): Promise<readonly AttachmentFile[]> {
  const files = form.getAll('attachment');
  if (files.length > MAX_ATTACHMENTS) throw new Error('Too many attachments');
  const attachments: AttachmentFile[] = [];
  for (const file of files) {
    if (typeof file === 'string' || file.size > MAX_ATTACHMENT_BYTES)
      throw new Error('Invalid attachment');
    attachments.push({
      name: attachmentName(file.name),
      contentType: attachmentType(file.type),
      bytes: new Uint8Array(await file.arrayBuffer()),
    });
  }
  return attachments;
}

async function readSubmission(
  form: FormData
): Promise<{ submission: BugReportSubmission; files: BugReportFiles }> {
  const report = form.get('report');
  if (typeof report !== 'string') throw new Error('Missing bug report');
  return {
    submission: readBugReportSubmission(JSON.parse(report)),
    files: {
      pictures: await readPictures(form),
      attachments: await readAttachments(form),
    },
  };
}

async function keptSender(
  store: BugReportStore,
  id: string
): Promise<string | null> {
  const kept = await store.attachments.get(id, 'report.json');
  if (!kept) return null;
  const keptReport: unknown = JSON.parse(await new Response(kept.body).text());
  const reporterId = isRecord(keptReport)
    ? keptReport['reporterId']
    : undefined;
  if (typeof reporterId !== 'string')
    throw new Error('Kept bug report has no reporter');
  return reporterId;
}

async function alreadyReceived(
  store: BugReportStore,
  submission: BugReportSubmission
): Promise<IntakeOutcome | null> {
  const sender = (await store.records.find(submission.id))?.reporterId ?? null;
  if (sender === submission.reporterId)
    return { status: 200, id: submission.id };
  const used = sender ?? (await keptSender(store, submission.id));
  return used !== null && used !== submission.reporterId
    ? { status: 409, error: 'Bug report id already used' }
    : null;
}

async function storePictures(
  options: IntakeOptions,
  id: string,
  pictures: readonly Picture[]
): Promise<readonly Screenshot[]> {
  const screenshots: Screenshot[] = [];
  for (const [index, picture] of pictures.entries()) {
    await options.store.attachments.put(
      id,
      `screenshots/${index + 1}`,
      picture.bytes,
      picture.contentType
    );
    screenshots.push({
      contentType: picture.contentType,
      size: picture.bytes.byteLength,
      url: `${options.reportsUrl}/${id}/screenshots/${index + 1}`,
    });
  }
  return screenshots;
}

async function storeAttachments(
  options: IntakeOptions,
  id: string,
  files: readonly AttachmentFile[]
): Promise<readonly Attachment[]> {
  const attachments: Attachment[] = [];
  for (const [index, file] of files.entries()) {
    await options.store.attachments.put(
      id,
      `attachments/${index + 1}`,
      file.bytes,
      STORED_ATTACHMENT_TYPE
    );
    attachments.push({
      name: file.name,
      contentType: file.contentType,
      size: file.bytes.byteLength,
      url: `${options.reportsUrl}/${id}/attachments/${index + 1}`,
    });
  }
  return attachments;
}

async function overLimit(
  options: IntakeOptions,
  reporterId: string,
  limit: DailyBugReportLimit
): Promise<IntakeOutcome | null> {
  if (limit === null) return null;
  const day = new Date(options.clock.now()).toISOString().slice(0, 10);
  const counted = await options.store.records.countOnDay(day, reporterId);
  if (limit === 'unknown' && counted.fromDevice >= DAILY_BUG_REPORT_LIMIT)
    return { status: 503, error: 'Bug report sender cannot be checked now' };
  if (limit !== 'unknown' && counted.fromDevice >= limit)
    return { status: 429, error: 'Daily bug report limit reached' };
  if (counted.total >= DAILY_BUG_REPORT_CEILING)
    return { status: 503, error: 'Bug reports cannot be received right now' };
  return null;
}

async function receive(
  options: IntakeOptions,
  submission: BugReportSubmission,
  files: BugReportFiles,
  limit: DailyBugReportLimit
): Promise<IntakeOutcome> {
  const received = await alreadyReceived(options.store, submission);
  if (received) return received;
  const refused = await overLimit(options, submission.reporterId, limit);
  if (refused) return refused;
  const report: BugReport = {
    ...submission,
    screenshots: await storePictures(options, submission.id, files.pictures),
    attachments: await storeAttachments(
      options,
      submission.id,
      files.attachments
    ),
  };
  await options.store.attachments.put(
    report.id,
    'report.json',
    new TextEncoder().encode(JSON.stringify(report)),
    JSON_TYPE
  );
  await options.store.records.record(report);
  return { status: 201, id: report.id };
}

export function createBugReportIntake(options: IntakeOptions) {
  const receiving = new Map<string, Promise<IntakeOutcome>>();
  return async (
    form: FormData,
    dailyLimit: DailyBugReportLimit = DAILY_BUG_REPORT_LIMIT
  ): Promise<IntakeOutcome> => {
    let input: Awaited<ReturnType<typeof readSubmission>>;
    try {
      input = await readSubmission(form);
    } catch {
      return { status: 400, error: 'Invalid bug report' };
    }
    const { id } = input.submission;
    const inFlight = receiving.get(id);
    if (inFlight) return inFlight;
    const outcome = receive(options, input.submission, input.files, dailyLimit)
      .catch((error: unknown): IntakeOutcome => {
        options.onFailure?.(error);
        return {
          status: 503,
          error: 'Bug reports cannot be received right now',
        };
      })
      .finally(() => receiving.delete(id));
    receiving.set(id, outcome);
    return outcome;
  };
}
