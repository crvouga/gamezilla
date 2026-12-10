import type {
  BugReportSubject,
  BugReportSubmission,
  DebugEvent,
  DebugEventKind,
  Diagnostic,
  ScreenBox,
} from './types';

export const MAX_DESCRIPTION_LENGTH = 4000;
export const MAX_SCREENSHOTS = 4;
export const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;
export const SCREENSHOT_TYPE = /^image\/(png|jpeg|webp)$/;
export const MAX_ATTACHMENTS = 4;
export const MAX_ATTACHMENT_MB = 25;
export const MAX_ATTACHMENT_BYTES = MAX_ATTACHMENT_MB * 1024 * 1024;
export const MAX_VIDEO_SOURCE_BYTES = 250 * 1024 * 1024;
export const MAX_ATTACHMENT_NAME_LENGTH = 120;
export const UNKNOWN_ATTACHMENT_TYPE = 'application/octet-stream';
const VIDEO_EXTENSION = /\.(mp4|mov|webm|m4v|mkv|avi|ogv|3gp)$/i;
const MEDIA_TYPE =
  /^[a-z0-9][a-z0-9!#$&^_.+-]{0,63}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,63}$/;
export type BugReporterTrust = 'guest' | 'member' | 'developer';

export const DAILY_BUG_REPORT_LIMITS = {
  guest: 20,
  member: 100,
  developer: null,
} as const satisfies Readonly<Record<BugReporterTrust, number | null>>;

export const DAILY_BUG_REPORT_LIMIT = DAILY_BUG_REPORT_LIMITS.guest;

export type DailyBugReportLimit = number | null | 'unknown';

export const DAILY_BUG_REPORT_LIMIT_PATH =
  '/api/feedback/daily-bug-report-limit';

export function readDailyBugReportLimit(value: unknown): number | null {
  const limit: unknown =
    typeof value === 'object' && value !== null
      ? Reflect.get(value, 'limit')
      : undefined;
  if (limit === null) return null;
  return typeof limit === 'number' && Number.isInteger(limit) && limit >= 0
    ? limit
    : DAILY_BUG_REPORT_LIMIT;
}

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];

function holds(bytes: Uint8Array, mark: readonly number[], at = 0): boolean {
  return mark.every((byte, index) => bytes[at + index] === byte);
}

export function pictureType(bytes: Uint8Array): string | null {
  if (holds(bytes, PNG)) return 'image/png';
  if (holds(bytes, JPEG)) return 'image/jpeg';
  return holds(bytes, RIFF) && holds(bytes, WEBP, 8) ? 'image/webp' : null;
}
export function attachmentName(claimed: string): string {
  const name = Array.from(claimed.split(/[\\/]/).pop() ?? '')
    .filter((character) => character >= ' ' && character !== '\u007f')
    .join('')
    .trim();
  return name === '' ? 'file' : name.slice(0, MAX_ATTACHMENT_NAME_LENGTH);
}

export function attachmentType(claimed: string): string {
  const type = claimed.split(';')[0]?.trim().toLowerCase() ?? '';
  return MEDIA_TYPE.test(type) ? type : UNKNOWN_ATTACHMENT_TYPE;
}

export function isVideoAttachment(contentType: string, name: string): boolean {
  const type = attachmentType(contentType);
  if (type.startsWith('video/')) return true;
  return (
    type === UNKNOWN_ATTACHMENT_TYPE &&
    VIDEO_EXTENSION.test(attachmentName(name))
  );
}

export const BUG_REPORT_ID =
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const MAX_DEBUG_EVENTS = 300;
export const MAX_SUBJECT_TEST_IDS = 12;
const MAX_SUBJECT_TEXT = 200;
export const MAX_SUBJECT_SELECTION = 1000;
const MAX_SCREEN_PX = 100_000;
const MAX_DEBUG_DETAILS = 20;
const EVENT_KINDS: readonly DebugEventKind[] = [
  'navigation',
  'choice',
  'trouble',
  'connection',
];

function isEventKind(value: unknown): value is DebugEventKind {
  return EVENT_KINDS.some((kind) => kind === value);
}

export function isDescribed(description: string): boolean {
  const length = description.trim().length;
  return length > 0 && length <= MAX_DESCRIPTION_LENGTH;
}

export function bugReportTitle(description: string): string {
  const line = description.trim().split('\n')[0]?.trim() ?? '';
  return line.length > 80 ? `${line.slice(0, 79)}…` : line;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function record(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) throw new Error('Invalid bug report');
  return value;
}

function text(value: unknown, max: number): string {
  if (typeof value !== 'string' || value.length > max)
    throw new Error('Invalid bug report text');
  return value;
}

function instant(value: unknown): string {
  const at = text(value, 40);
  if (Number.isNaN(Date.parse(at))) throw new Error('Invalid bug report time');
  return at;
}

function readEvents(value: unknown): readonly DebugEvent[] {
  if (!Array.isArray(value) || value.length > MAX_DEBUG_EVENTS)
    throw new Error('Invalid debug events');
  return value.map((entry: unknown) => {
    const event = record(entry);
    const kind = event['kind'];
    if (!isEventKind(kind)) throw new Error('Invalid debug event');
    return { at: instant(event['at']), kind, text: text(event['text'], 4000) };
  });
}

function readDetails(value: unknown): readonly Diagnostic[] {
  if (!Array.isArray(value) || value.length > MAX_DEBUG_DETAILS)
    throw new Error('Invalid debug details');
  return value.map((entry: unknown): Diagnostic => {
    const detail = record(entry);
    const name = text(detail['name'], 80);
    return detail['status'] === 'available'
      ? { name, status: 'available', value: detail['value'] ?? null }
      : {
          name,
          status: 'unavailable',
          reason: text(detail['reason'] ?? 'Unavailable', 200),
        };
  });
}

function maybeText(value: unknown, max: number): string | null {
  return value === null || value === undefined ? null : text(value, max);
}

function px(value: unknown): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    Math.abs(value) > MAX_SCREEN_PX
  )
    throw new Error('Invalid bug report subject');
  return value;
}

function readBox(value: unknown): ScreenBox {
  const box = record(value);
  return {
    x: px(box['x']),
    y: px(box['y']),
    width: px(box['width']),
    height: px(box['height']),
  };
}

function readSubject(value: unknown): BugReportSubject {
  const subject = record(value);
  const testIds = subject['testIds'];
  if (!Array.isArray(testIds) || testIds.length > MAX_SUBJECT_TEST_IDS)
    throw new Error('Invalid bug report subject');
  const viewport = record(subject['viewport']);
  const pointer =
    subject['pointer'] === null || subject['pointer'] === undefined
      ? null
      : record(subject['pointer']);
  return {
    testIds: testIds.map((id: unknown) => text(id, MAX_SUBJECT_TEXT)),
    component: maybeText(subject['component'], MAX_SUBJECT_TEXT),
    screen: maybeText(subject['screen'], MAX_SUBJECT_TEXT),
    name: maybeText(subject['name'], MAX_SUBJECT_TEXT),
    role: maybeText(subject['role'], MAX_SUBJECT_TEXT),
    box: readBox(subject['box']),
    viewport: { width: px(viewport['width']), height: px(viewport['height']) },
    pointer: pointer && { x: px(pointer['x']), y: px(pointer['y']) },
    selectedText: maybeText(subject['selectedText'], MAX_SUBJECT_SELECTION),
  };
}

export function readBugReportSubmission(value: unknown): BugReportSubmission {
  const input = record(value);
  const id = text(input['id'], 36);
  const reporterId = text(input['reporterId'], 36);
  const description = text(input['description'], MAX_DESCRIPTION_LENGTH * 2);
  if (
    input['schema'] !== 'bug-report/v1' ||
    !BUG_REPORT_ID.test(id) ||
    !BUG_REPORT_ID.test(reporterId) ||
    !isDescribed(description)
  )
    throw new Error('Invalid bug report');
  const debugInfo = record(input['debugInfo']);
  return {
    schema: 'bug-report/v1',
    id,
    reporterId,
    description: description.trim(),
    createdAt: instant(input['createdAt']),
    debugInfo: {
      events: readEvents(debugInfo['events']),
      details: readDetails(debugInfo['details']),
    },
    ...(input['subject'] === undefined || input['subject'] === null
      ? {}
      : { subject: readSubject(input['subject']) }),
  };
}
