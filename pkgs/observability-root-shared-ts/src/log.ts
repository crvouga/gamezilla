// @io-wall-ok dynamic
import { context } from '@opentelemetry/api';
import { type LogRecord, logs, SeverityNumber } from '@opentelemetry/api-logs';
import { ATTR } from './attributes';
import type { DiagnosticLog } from './diagnostic-log';
import { diagnosticAttributes, recordDiagnosticSpan } from './diagnostic-log';
import { addEvent, EVENT } from './events';
import { allowlistedAttributes } from './redaction';
import { activeSpan } from './span';

export type LogSeverity = 'debug' | 'info' | 'warn' | 'error';

export type CorrelatedLogEvent = DiagnosticLog;

const LOG_EVENT_BRIDGE = Symbol.for('@pkgs/observability.log-event');

export function installLogEventBridge(): void {
  Reflect.set(globalThis, LOG_EVENT_BRIDGE, recordLogEvent);
}

export function installStructuredLogBridge(): void {
  Reflect.set(globalThis, LOG_EVENT_BRIDGE, recordStructuredLog);
}

export function recordStructuredLog(event: CorrelatedLogEvent): boolean {
  recordLogEvent(event);
  const severity = {
    debug: SeverityNumber.DEBUG,
    info: SeverityNumber.INFO,
    warn: SeverityNumber.WARN,
    error: SeverityNumber.ERROR,
  };
  return emitLog(() => ({
    context: context.active(),
    severityNumber: severity[event.severity],
    severityText: event.severity.toUpperCase(),
    attributes: diagnosticAttributes(event),
  }));
}

export function recordStructuredError(
  error: Error,
  loggerName: string,
  source = context.active()
): boolean {
  return emitLog(() => ({
    context: source,
    severityNumber: SeverityNumber.ERROR,
    severityText: 'ERROR',
    attributes: allowlistedAttributes({
      [ATTR.APP_LOG_NAME]: loggerName,
      [ATTR.EXCEPTION_TYPE]: error.name,
      [ATTR.EXCEPTION_MESSAGE]: error.message,
      [ATTR.EXCEPTION_STACKTRACE]: error.stack,
    }),
  }));
}

function emitLog(buildRecord: () => LogRecord): boolean {
  try {
    logs.getLogger('@pkgs/observability').emit(buildRecord());
    return true;
  } catch {
    return false;
  }
}

export function recordLogEvent(event: CorrelatedLogEvent): void {
  recordDiagnosticSpan(event);
  const span = activeSpan();
  if (span === undefined) return;
  const attributes = diagnosticAttributes(event);
  addEvent(span, EVENT.LOG_EMITTED, {
    ...attributes,
    [ATTR.APP_LOG_SEVERITY]: event.severity,
    [ATTR.APP_LOG_MESSAGE]: String(attributes[ATTR.APP_LOG_MESSAGE] ?? ''),
    [ATTR.APP_LOG_NAME]: String(attributes[ATTR.APP_LOG_NAME] ?? ''),
  });
}
