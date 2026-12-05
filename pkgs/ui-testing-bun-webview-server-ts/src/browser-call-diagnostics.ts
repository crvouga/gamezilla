import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { BunWebView } from '@pkgs/ui-testing-bun-webview-shared-ts/bun-webview-host';

type OperationName = string | (() => string);
type View = BunWebView & Pick<Bun.WebView, 'url' | 'loading'>;
export type TraceBrowserCall = (
  call: () => Promise<unknown>,
  report: (operation: string) => void
) => Promise<unknown>;
type Observe = (name: OperationName) => (outcome: string) => void;

type CallTrace = {
  readonly start: number;
  readonly report: (operation: string) => void;
  count: number;
  slow: boolean;
  latest: () => void;
};

const SLOW_CALL_MS = 5_000;

function driverLocations(stack: Error): string {
  const frames = (stack.stack ?? '').matchAll(
    /[/\\]ui-testing-bun-webview-shared-ts[/\\]src[/\\]([a-z-]+\.ts:\d+):\d+/g
  );
  const location = Array.from(frames, (frame) => frame[1])
    .slice(0, 3)
    .join(' ← ');
  return location ? ` at ${location}` : '';
}

type Observation = {
  readonly index: number;
  readonly offset: number;
  readonly stack: Error;
  outcome: string;
};

function observedOperation(
  name: OperationName,
  observation: Observation
): string {
  const label = typeof name === 'string' ? name : name();
  const { index, offset, outcome, stack } = observation;
  return `${label} #${index} (+${offset}ms) ${outcome}${driverLocations(stack)}`;
}

function beginObservation(
  trace: CallTrace,
  clock: Clock,
  name: OperationName
): (outcome: string) => void {
  const index = ++trace.count;
  const observation: Observation = {
    index,
    offset: clock.now() - trace.start,
    stack: new Error('browser call observation'),
    outcome: 'pending',
  };
  trace.latest = () => trace.report(observedOperation(name, observation));
  if (trace.slow) trace.latest();
  return (result) => {
    observation.outcome = result;
    if (trace.slow && index === trace.count) trace.latest();
  };
}

function createCallTracker(clock: Clock, timers: Timers) {
  let observe: Observe | undefined;

  const traceCall: TraceBrowserCall = async (call, report) => {
    const trace: CallTrace = {
      start: clock.now(),
      report,
      count: 0,
      slow: false,
      latest: () => undefined,
    };
    observe = (name) => beginObservation(trace, clock, name);
    const timer = timers.setTimeout(() => {
      trace.slow = true;
      trace.latest();
    }, SLOW_CALL_MS);
    try {
      return await call();
    } finally {
      timers.clearTimeout(timer);
      observe = undefined;
      trace.slow = false;
    }
  };

  function watch<T>(name: OperationName, call: () => Promise<T>): Promise<T> {
    const finish = observe?.(name);
    const answer = call();
    if (finish)
      void answer.then(
        () => finish('returned'),
        () => finish('rejected')
      );
    return answer;
  }

  return { traceCall, watch };
}

function diagnosedView(
  native: View,
  window: 'opener' | 'popup',
  watch: <T>(name: OperationName, call: () => Promise<T>) => Promise<T>
): View {
  return {
    get url() {
      return native.url;
    },
    get loading() {
      return native.loading;
    },
    navigate: (url) => watch(`${window}.navigate`, () => native.navigate(url)),
    evaluate: (script) =>
      watch(`${window}.evaluate`, () => native.evaluate(script)),
    click: (...args: [string] | Parameters<BunWebView['click']>) =>
      watch(`${window}.click`, () =>
        args.length === 1 ? native.click(args[0]) : native.click(...args)
      ),
    press: (key) => native.press(key),
    close: () => native.close(),
    screenshot: () => native.screenshot(),
  };
}

export function browserCallDiagnostics(clock: Clock, timers: Timers) {
  const { traceCall, watch } = createCallTracker(clock, timers);
  const view = (native: View, window: 'opener' | 'popup'): View =>
    diagnosedView(native, window, watch);
  return { traceCall, view, watch };
}
