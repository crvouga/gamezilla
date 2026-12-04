import { expect, test } from 'bun:test';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { browserCallDiagnostics } from '@pkgs/ui-testing-bun-webview-server-ts/browser-call-diagnostics';
import { chromeDocumentVisibility } from '@pkgs/ui-testing-bun-webview-server-ts/chrome-document-visibility';
import { crashAwareView } from '@pkgs/ui-testing-bun-webview-server-ts/chrome-renderer-crash';

function crashingView() {
  const events = new EventTarget();
  const sent: string[] = [];
  const silent = <T = never>() => new Promise<T>(() => {});
  const view = Object.assign(events, {
    url: 'https://accounts.test/authorize',
    title: 'App',
    loading: false,
    navigate: silent,
    evaluate: silent,
    click: silent,
    press: silent,
    screenshot: silent,
    close: () => {},
    cdp: <T = never>(method: string) => {
      sent.push(method);
      return silent<T>();
    },
  });
  return {
    view,
    sent,
    crash: () =>
      events.dispatchEvent(new MessageEvent('Inspector.targetCrashed')),
  };
}

// regression: crashed-renderer-hangs-page-calls
test('a document visibility read pending when the renderer crashes fails with the crash, and later reads send nothing', async () => {
  const time = createHarnessClock();
  const diagnostics = browserCallDiagnostics(time.clock, time.timers);
  const { view, sent, crash } = crashingView();
  const read = chromeDocumentVisibility(crashAwareView(view), diagnostics);
  const pending = read('document.body !== null');
  crash();
  await expect(pending).rejects.toThrow("The page's renderer crashed");
  await expect(read('document.body !== null')).rejects.toThrow(
    "The page's renderer crashed"
  );
  expect(sent).toEqual(['Runtime.evaluate']);
});

test('a page call that answers before any crash keeps its answer', async () => {
  const { view } = crashingView();
  const answering = Object.assign(view, {
    evaluate: () => Promise.resolve(true),
  });
  expect(await crashAwareView(answering).evaluate('true')).toBe(true);
});
