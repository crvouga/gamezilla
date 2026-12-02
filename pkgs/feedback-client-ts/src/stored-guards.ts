import type {
  BugReportSubject,
  BugReportSubmission,
  DebugEvent,
  DebugEventKind,
  Diagnostic,
} from '@pkgs/feedback-shared-ts/types';

/** Accepts or refuses one field of a value that arrived from outside the app. */
export type Check = (value: unknown) => boolean;

/** Whether `value` is an object whose named fields each pass their check. */
export function hasFields(
  value: unknown,
  checks: Readonly<Record<string, Check>>
): value is Readonly<Record<string, unknown>> {
  if (typeof value !== 'object' || value === null) return false;
  const fields: Readonly<Record<string, unknown>> = { ...value };
  return Object.entries(checks).every(([key, check]) => check(fields[key]));
}

export function isText(value: unknown): value is string {
  return typeof value === 'string';
}

export function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

export function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function orNull(check: Check): Check {
  return (value) => value === null || check(value);
}

export function optional(check: Check): Check {
  return (value) => value === undefined || check(value);
}

export function listOf(check: Check): Check {
  return (value) => Array.isArray(value) && value.every((item) => check(item));
}

export function oneOf(options: readonly unknown[]): Check {
  return (value) => options.includes(value);
}

const isPoint: Check = (value) =>
  hasFields(value, { x: isNumber, y: isNumber });

const isSize: Check = (value) =>
  hasFields(value, { width: isNumber, height: isNumber });

const isBox: Check = (value) =>
  hasFields(value, {
    x: isNumber,
    y: isNumber,
    width: isNumber,
    height: isNumber,
  });

/** A bug report subject as the client describes it; every field is always present. */
export function isBugReportSubject(value: unknown): value is BugReportSubject {
  return hasFields(value, {
    testIds: listOf(isText),
    component: orNull(isText),
    screen: orNull(isText),
    name: orNull(isText),
    role: orNull(isText),
    box: isBox,
    viewport: isSize,
    pointer: orNull(isPoint),
    selectedText: orNull(isText),
  });
}

const EVENT_KINDS: readonly DebugEventKind[] = [
  'navigation',
  'choice',
  'trouble',
  'connection',
];

export function isDebugEvent(value: unknown): value is DebugEvent {
  return hasFields(value, {
    at: isText,
    kind: oneOf(EVENT_KINDS),
    text: isText,
  });
}

export function isDebugEventList(
  value: unknown
): value is readonly DebugEvent[] {
  return listOf(isDebugEvent)(value);
}

export function isDiagnostic(value: unknown): value is Diagnostic {
  if (!hasFields(value, { name: isText })) return false;
  return (
    value['status'] === 'available' ||
    (value['status'] === 'unavailable' && isText(value['reason']))
  );
}

export function isBugReportSubmission(
  value: unknown
): value is BugReportSubmission {
  return hasFields(value, {
    schema: (text) => text === 'bug-report/v1',
    id: isText,
    reporterId: isText,
    description: isText,
    createdAt: isText,
    debugInfo: (info) =>
      hasFields(info, {
        events: listOf(isDebugEvent),
        details: listOf(isDiagnostic),
      }),
    subject: optional(isBugReportSubject),
  });
}

export function isKeptAttachmentList(
  value: unknown
): value is readonly { readonly name: string; readonly contentType: string }[] {
  return listOf((item) =>
    hasFields(item, { name: isText, contentType: isText })
  )(value);
}
