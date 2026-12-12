import type { Timers } from '@pkgs/clock-shared-ts/types';
import { LayoutStabilityError } from '@pkgs/layout-stability-shared-ts/layout-stability';
import type { IsolatedWorker } from '@pkgs/os-server-ts/wall-isolated-worker';
import { ElementNotFoundError } from '@pkgs/ui-testing-root-shared-ts/element-not-found-error';
import { NotImplementedError } from '@pkgs/ui-testing-root-shared-ts/not-implemented-error';
import { TimeoutError } from '@pkgs/ui-testing-root-shared-ts/timeout-error';
import { UiTestError } from '@pkgs/ui-testing-root-shared-ts/ui-test-error';
import { MainThreadFreezeError } from './chrome-frame-watch';
import {
  type BrowserCall,
  isRecord,
  runsNoPageCode,
} from './remote-browser-driver';

const BROWSER_REQUEST_MS = 90_000;

type ErrorOptions = { readonly cause?: unknown };
type UiErrorFactory = (message: string, options?: ErrorOptions) => Error;

function withReportedMessage(
  error: Error,
  message: string,
  options?: ErrorOptions
): Error {
  error.message = message;
  if (options !== undefined && 'cause' in options) error.cause = options.cause;
  return error;
}

const UI_ERRORS: ReadonlyMap<string, UiErrorFactory> = new Map<
  string,
  UiErrorFactory
>([
  [
    'ElementNotFoundError',
    (message, options) =>
      withReportedMessage(new ElementNotFoundError(''), message, options),
  ],
  [
    'NotImplementedError',
    (message, options) =>
      withReportedMessage(new NotImplementedError('', ''), message, options),
  ],
  [
    'LayoutStabilityError',
    (message, options) =>
      withReportedMessage(new LayoutStabilityError([]), message, options),
  ],
  [
    'MainThreadFreezeError',
    (message, options) =>
      withReportedMessage(new MainThreadFreezeError([]), message, options),
  ],
  [
    'TimeoutError',
    (message, options) =>
      withReportedMessage(new TimeoutError('', 0), message, options),
  ],
  [
    'UiTestError',
    (message, options) =>
      withReportedMessage(new UiTestError(''), message, options),
  ],
]);

export function reviveBrowserError(
  name: string | undefined,
  message: string,
  options?: ErrorOptions
): Error {
  const revive = name === undefined ? undefined : UI_ERRORS.get(name);
  return revive === undefined
    ? new Error(message, options)
    : revive(message, options);
}

function describeCall(call: BrowserCall): string {
  return `${call.target} ${call.path.join('/').slice(0, 240)} ${call.method.slice(0, 80)}`;
}

function callFailure(call: BrowserCall | undefined, error: Error): Error {
  if (call === undefined) return error;
  const message = `${describeCall(call)}: ${error.message}`;
  return reviveBrowserError(error.name, message, { cause: error });
}

function noAnswer(
  call: BrowserCall | undefined,
  stage: string,
  timeoutMs: number
): Error {
  return callFailure(
    call,
    new Error(
      `The isolated browser did not answer after ${timeoutMs}ms (stage: ${stage})`
    )
  );
}

type StuckCall = {
  readonly id: number;
  readonly call: string;
  readonly timeoutMs: number;
};

function stuckCallGuard() {
  let stuck: StuckCall | null = null;
  return {
    timedOut(
      id: number,
      stage: string,
      call: BrowserCall | undefined,
      timeoutMs: number
    ) {
      if (stage === 'executing' && call !== undefined)
        stuck = { id, call: describeCall(call), timeoutMs };
    },
    answered(id: number) {
      if (stuck?.id === id) stuck = null;
    },
    refusal(call: BrowserCall | undefined, timeoutMs: number): Error | null {
      if (timeoutMs <= 0)
        return noAnswer(call, 'deadline expired before sending', 0);
      if (stuck === null || call === undefined || runsNoPageCode(call))
        return null;
      return callFailure(
        call,
        new Error(
          `The isolated browser is still running ${stuck.call}, which did not answer after ${stuck.timeoutMs}ms`
        )
      );
    },
  };
}

type StuckCallGuard = ReturnType<typeof stuckCallGuard>;

type BrowserResponse = {
  readonly id: number;
  readonly value?: unknown;
  readonly error?: string | undefined;
  readonly errorName?: string | undefined;
  readonly console?: string[] | undefined;
  readonly network?: string[] | undefined;
  readonly stage?: 'opening' | 'executing' | undefined;
  readonly operation?: string | undefined;
};

type PendingReply = {
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
  readonly progress: (
    stage: 'opening' | 'executing',
    operation?: string
  ) => void;
};

type ChannelRequest<Open> = {
  readonly open?: Open;
  readonly call?: BrowserCall;
};

type ChannelState = {
  readonly pending: Map<number, PendingReply>;
  readonly guard: StuckCallGuard;
  readonly consoleLines: string[];
  readonly networkLines: string[];
  readonly timers: Timers;
  readonly post: (message: unknown) => void;
  lastId: number;
};

type TrackedRequest<Open> = {
  readonly payload: ChannelRequest<Open>;
  readonly timeoutMs: number;
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: Error) => void;
};

function textField(record: object, key: string): string | undefined {
  const value: unknown = Reflect.get(record, key);
  return typeof value === 'string' ? value : undefined;
}

function linesField(record: object, key: string): string[] | undefined {
  const value: unknown = Reflect.get(record, key);
  if (!Array.isArray(value)) return undefined;
  const lines = value.filter(
    (line): line is string => typeof line === 'string'
  );
  return lines.length === value.length ? lines : undefined;
}

function stageField(record: object): 'opening' | 'executing' | undefined {
  const value: unknown = Reflect.get(record, 'stage');
  return value === 'opening' || value === 'executing' ? value : undefined;
}

function parseBrowserResponse(raw: unknown): BrowserResponse | undefined {
  if (!isRecord(raw)) return undefined;
  const id: unknown = Reflect.get(raw, 'id');
  if (typeof id !== 'number') return undefined;
  return {
    id,
    value: Reflect.get(raw, 'value'),
    error: textField(raw, 'error'),
    errorName: textField(raw, 'errorName'),
    console: linesField(raw, 'console'),
    network: linesField(raw, 'network'),
    stage: stageField(raw),
    operation: textField(raw, 'operation'),
  };
}

function replaceLines(target: string[], lines: string[] | undefined): void {
  if (lines !== undefined) target.splice(0, target.length, ...lines);
}

function routeResponse(state: ChannelState, response: BrowserResponse): void {
  replaceLines(state.consoleLines, response.console);
  replaceLines(state.networkLines, response.network);
  const reply = state.pending.get(response.id);
  if (response.stage !== undefined) {
    reply?.progress(response.stage, response.operation);
    return;
  }
  state.guard.answered(response.id);
  state.pending.delete(response.id);
  if (response.error !== undefined)
    reply?.reject(reviveBrowserError(response.errorName, response.error));
  else reply?.resolve(response.value);
}

function serializableCall(call: BrowserCall | undefined) {
  if (call === undefined) return {};
  return {
    call: {
      ...call,
      args: call.args.slice(
        0,
        call.args.findLastIndex((value) => value !== undefined) + 1
      ),
    },
  };
}

function failPending(state: ChannelState, error: Error): void {
  for (const reply of state.pending.values()) reply.reject(error);
  state.pending.clear();
}

function trackRequest<Open>(
  state: ChannelState,
  request: TrackedRequest<Open>
): void {
  const { payload, timeoutMs } = request;
  state.lastId += 1;
  const id = state.lastId;
  let stage = 'sent';
  let operation: string | undefined;
  const timer = state.timers.setTimeout(() => {
    state.pending.delete(id);
    state.guard.timedOut(id, stage, payload.call, timeoutMs);
    request.reject(
      noAnswer(
        payload.call,
        operation ? `${stage}; ${operation}` : stage,
        timeoutMs
      )
    );
  }, timeoutMs);
  state.pending.set(id, {
    progress: (value, detail) => {
      stage = value;
      operation = detail;
    },
    resolve: (value) => {
      state.timers.clearTimeout(timer);
      request.resolve(value);
    },
    reject: (error) => {
      state.timers.clearTimeout(timer);
      request.reject(callFailure(payload.call, error));
    },
  });
  state.post({ id, ...payload, ...serializableCall(payload.call) });
}

export function browserProcessChannel<Open>(
  process: IsolatedWorker,
  timers: Timers
) {
  const state: ChannelState = {
    pending: new Map<number, PendingReply>(),
    guard: stuckCallGuard(),
    consoleLines: [],
    networkLines: [],
    timers,
    post: (message) => process.post(message),
    lastId: 0,
  };
  const unsubscribe = process.subscribe((raw) => {
    const response = parseBrowserResponse(raw);
    if (response !== undefined) routeResponse(state, response);
  });
  const unwatch = process.onError((message) =>
    failPending(state, new Error(message))
  );
  function request<T>(
    payload: ChannelRequest<Open>,
    timeoutMs?: number
  ): Promise<T>;
  function request(
    payload: ChannelRequest<Open>,
    timeoutMs = BROWSER_REQUEST_MS
  ): Promise<unknown> {
    const refusal = state.guard.refusal(payload.call, timeoutMs);
    if (refusal !== null) return Promise.reject(refusal);
    return new Promise<unknown>((resolve, reject) =>
      trackRequest(state, { payload, timeoutMs, resolve, reject })
    );
  }

  return {
    request,
    consoleLines: state.consoleLines,
    networkLines: state.networkLines,
    close: async () => {
      unsubscribe();
      unwatch();
      failPending(state, new Error('The browser closed'));
      await process.terminate();
    },
  };
}
