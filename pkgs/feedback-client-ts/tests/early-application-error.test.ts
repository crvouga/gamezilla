// @io-wall-ok timers
import { afterEach, expect, test } from 'bun:test';
import { bugReportsOf } from '@pkgs/feedback-client-ts/request-bug-report';
import { bootBrowserBugReports } from '@pkgs/feedback-client-ts/wall';

const teardown: { dispose: () => void } = { dispose: () => undefined };

afterEach(() => {
  teardown.dispose();
  teardown.dispose = () => undefined;
  for (const el of document.querySelectorAll(
    '[data-component="BugReportHost"]'
  ))
    el.remove();
});

async function waitForBugReports(): Promise<
  NonNullable<ReturnType<typeof bugReportsOf>>
> {
  for (let attempt = 0; attempt < 200; attempt++) {
    const mounted = bugReportsOf(document);
    if (mounted !== null) return mounted;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(
    'bug reports did not mount after early applicationErrorEvent'
  );
}

function readReportJson(body: RequestInit['body']): string {
  if (!(body instanceof FormData)) return '';
  const entry = body.get('report');
  return typeof entry === 'string' ? entry : '';
}

test('early applicationErrorEvent before feedback boot is buffered and recorded in bug reports', async () => {
  let submittedJson = '';
  teardown.dispose = bootBrowserBugReports({
    build: 'test-build',
    endpoint: 'https://api.example/api/bug-reports',
    applicationErrorEvent: 'product-crash',
    http: {
      fetch: async (_input, init) => {
        submittedJson = readReportJson(init?.body);
        return new Response(JSON.stringify({ id: 'report-1' }), {
          status: 201,
          headers: { 'content-type': 'application/json' },
        });
      },
    },
    startApplication: async () => {
      document.dispatchEvent(
        new CustomEvent('product-crash', {
          detail: new Error('SpaceModule is not loaded yet'),
        })
      );
    },
  });

  const reports = await waitForBugReports();
  await reports.controller.ready;
  await reports.controller.open();
  reports.controller.describe('Crashed on boot');
  await reports.controller.send();

  expect(submittedJson).toContain('SpaceModule is not loaded yet');
  expect(submittedJson).toContain('"kind":"trouble"');
});
