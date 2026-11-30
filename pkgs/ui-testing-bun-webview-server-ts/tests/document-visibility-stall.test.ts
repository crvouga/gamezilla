import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { browserCallDiagnostics } from '@pkgs/ui-testing-bun-webview-server-ts/browser-call-diagnostics';
import { chromeDocumentVisibility } from '@pkgs/ui-testing-bun-webview-server-ts/chrome-document-visibility';

/** Chrome's view, which, like Bun.WebView, refuses a second pending cdp() by throwing. */
function stallingView() {
  const reply = Promise.withResolvers<{ result: { value: boolean } }>();
  const methods: string[] = [];
  let pending = false;
  const view = {
    url: 'https://accounts.test/signin',
    title: 'Sign in',
    loading: false,
    cdp: (method: string) => {
      if (pending) throw new Error('Invalid state: a cdp() is already pending');
      pending = true;
      methods.push(method);
      return reply.promise.finally(() => {
        pending = false;
      });
    },
  };
  return {
    view,
    methods,
    answer: (value: boolean) => reply.resolve({ result: { value } }),
  };
}

// regression: browser-liveness-probe-crash
test('a document visibility read stalled past the slow-call report sends Chrome one command and keeps its verdict', async () => {
  const time = createHarnessClock();
  const diagnostics = browserCallDiagnostics(time.clock, time.timers);
  const { view, methods, answer } = stallingView();
  const read = chromeDocumentVisibility(view as never, diagnostics);
  const reports: string[] = [];
  const traced = diagnostics.traceCall(
    () => read('document.body !== null'),
    (operation) => reports.push(operation)
  );
  time.clock.advance(20_000);
  answer(true);
  expect(await traced).toBe(true);
  expect(methods).toEqual(['Runtime.evaluate']);
  expect(reports[0]).toStartWith('opener.cdp(Runtime.evaluate)');
});
