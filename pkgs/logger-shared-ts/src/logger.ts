// @io-wall-ok dynamic
export type LogLevel = 'debug' | 'info' | 'warn' | 'error' | 'silent';

const LOG_EVENT_BRIDGE = Symbol.for('@pkgs/observability.log-event');
const DEFAULT_LOG_LEVEL = Symbol.for(
  '@pkgs/logger-shared-ts.default-log-level'
);

type CorrelatedLogRecorder = (event: {
  readonly severity: Exclude<LogLevel, 'silent'>;
  readonly message: string;
  readonly loggerName: string;
  readonly context?: Readonly<Record<string, unknown>>;
}) => void;

function isCorrelatedLogRecorder(
  value: unknown
): value is CorrelatedLogRecorder {
  return typeof value === 'function';
}

function recordCorrelatedLog(
  event: Parameters<CorrelatedLogRecorder>[0]
): void {
  const recorder: unknown = Reflect.get(globalThis, LOG_EVENT_BRIDGE);
  if (isCorrelatedLogRecorder(recorder)) {
    recorder(event);
  }
}

export interface Logger {
  debug(msg: string, context?: Record<string, unknown>): void;
  info(msg: string, context?: Record<string, unknown>): void;
  warn(msg: string, context?: Record<string, unknown>): void;
  error(msg: string, context?: Record<string, unknown>): void;
  child(bindings: Record<string, unknown>): Logger;
}

export type LogSink = {
  debug(payload: string): void;
  info(payload: string): void;
  warn(payload: string): void;
  error(payload: string): void;
};

const LEVEL_VALUE: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
  silent: 4,
};

export interface CreateLoggerOptions {
  name: string;
  level?: LogLevel;
  now: () => number;
  readonly sink?: LogSink;
}

function isLogLevel(value: unknown): value is LogLevel {
  return typeof value === 'string' && Object.hasOwn(LEVEL_VALUE, value);
}

function readDefaultLogLevel(): LogLevel {
  const stored: unknown = Reflect.get(globalThis, DEFAULT_LOG_LEVEL);
  return isLogLevel(stored) ? stored : 'debug';
}

export function setDefaultLogLevel(level: LogLevel): void {
  Reflect.set(globalThis, DEFAULT_LOG_LEVEL, level);
}

export function createLogger(options: CreateLoggerOptions): Logger {
  return new ScopedLogger({
    name: options.name,
    level: options.level ?? readDefaultLogLevel(),
    bindings: {},
    now: options.now,
    sink: options.sink ?? console,
  });
}

export function createNoopLogger(): Logger {
  return createLogger({ name: 'noop', level: 'silent', now: () => 0 });
}

type BuildLoggerOptions = {
  readonly name: string;
  readonly level: LogLevel;
  readonly bindings: Record<string, unknown>;
  readonly now: () => number;
  readonly sink: LogSink;
};

class ScopedLogger implements Logger {
  private readonly options: BuildLoggerOptions;
  private readonly threshold: number;

  constructor(options: BuildLoggerOptions) {
    this.options = options;
    this.threshold = LEVEL_VALUE[options.level];
  }

  readonly debug = (msg: string, context?: Record<string, unknown>): void =>
    this.emit('debug', msg, context);

  readonly info = (msg: string, context?: Record<string, unknown>): void =>
    this.emit('info', msg, context);

  readonly warn = (msg: string, context?: Record<string, unknown>): void =>
    this.emit('warn', msg, context);

  readonly error = (msg: string, context?: Record<string, unknown>): void =>
    this.emit('error', msg, context);

  readonly child = (bindings: Record<string, unknown>): Logger =>
    new ScopedLogger({
      ...this.options,
      bindings: { ...this.options.bindings, ...bindings },
    });

  private emit(
    lvl: Exclude<LogLevel, 'silent'>,
    msg: string,
    context?: Record<string, unknown>
  ): void {
    if (LEVEL_VALUE[lvl] < this.threshold) return;

    const error = context?.['error'] ?? this.options.bindings['error'];
    recordCorrelatedLog({
      severity: lvl,
      message: msg,
      loggerName: this.options.name,
      ...(error instanceof Error || typeof error === 'string'
        ? { context: { error } }
        : {}),
    });

    const entry = {
      level: lvl,
      time: new Date(this.options.now()).toISOString(),
      name: this.options.name,
      msg,
      ...this.options.bindings,
      ...context,
    };

    writeEntry(this.options.sink, lvl, JSON.stringify(entry));
  }
}

function writeEntry(
  sink: LogSink,
  lvl: Exclude<LogLevel, 'silent'>,
  payload: string
): void {
  switch (lvl) {
    case 'debug':
      sink.debug(payload);
      return;
    case 'info':
      sink.info(payload);
      return;
    case 'warn':
      sink.warn(payload);
      return;
    case 'error':
      sink.error(payload);
  }
}
