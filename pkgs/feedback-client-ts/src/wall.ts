// @io-wall-ok timers network

import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import type { BrowserBugReportsOptions, EarlyErrorRecord } from './wall-boot';

const BUG_REPORT_REQUEST_EVENT = 'bug-report:open';
export const FEEDBACK_READY_EVENT = 'feedback:app-usable';
const FALLBACK_BOOT_MS = 5000;

type EarlyBuffers = {
  readonly errors: EarlyErrorRecord[];
  readonly rejections: { readonly reason: unknown }[];
  readonly requests: Event[];
};

function createBootTrigger(
  options: BrowserBugReportsOptions & { readonly http: HttpClient },
  host: HTMLElement,
  buffers: EarlyBuffers,
  early: AbortController
): () => void {
  let started = false;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  const loadNow = (): void => {
    if (started) return;
    started = true;
    early.abort();
    if (fallbackTimer !== null) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    void import('./wall-boot').then(({ mountBrowserBugReports }) =>
      mountBrowserBugReports(options, host, {
        errors: buffers.errors.splice(0),
        rejections: buffers.rejections.splice(0),
        requests: buffers.requests.splice(0),
      })
    );
  };
  fallbackTimer = setTimeout(loadNow, FALLBACK_BOOT_MS);
  return loadNow;
}

function attachEarlyListeners(args: {
  readonly win: EventTarget;
  readonly doc: EventTarget;
  readonly buffers: EarlyBuffers;
  readonly signal: AbortSignal;
  readonly loadNow: () => void;
}): void {
  const { win, doc, buffers, signal, loadNow } = args;
  win.addEventListener(
    'error',
    (event: Event) => {
      if (event instanceof ErrorEvent) {
        const error: unknown = event.error;
        buffers.errors.push({
          message: event.message,
          filename: event.filename,
          lineno: event.lineno,
          colno: event.colno,
          error,
        });
      }
      loadNow();
    },
    { signal }
  );
  win.addEventListener(
    'unhandledrejection',
    (event: Event) => {
      const reason: unknown =
        'reason' in event ? Reflect.get(event, 'reason') : undefined;
      buffers.rejections.push({ reason });
      loadNow();
    },
    { signal }
  );
  win.addEventListener('contextmenu', loadNow, { once: true, signal });
  doc.addEventListener(FEEDBACK_READY_EVENT, loadNow, { once: true, signal });
  doc.addEventListener(
    BUG_REPORT_REQUEST_EVENT,
    (event: Event) => {
      buffers.requests.push(event);
      loadNow();
    },
    { signal }
  );
}

export function bootBrowserBugReports(options: BrowserBugReportsOptions): void {
  const host = document.createElement('aside');
  host.setAttribute('data-component', 'BugReportHost');
  host.setAttribute('data-feedback-root', '');
  document.body.append(host);

  const http: HttpClient = options.http ?? {
    fetch: (input, init) => fetch(input, init),
  };
  const buffers: EarlyBuffers = { errors: [], rejections: [], requests: [] };
  const early = new AbortController();
  const loadNow = createBootTrigger({ ...options, http }, host, buffers, early);
  attachEarlyListeners({
    win: window,
    doc: document,
    buffers,
    signal: early.signal,
    loadNow,
  });

  const failed = (error: unknown): void => {
    window.dispatchEvent(new ErrorEvent('error', { error }));
  };
  try {
    void options.startApplication().catch(failed);
  } catch (error) {
    failed(error);
  }
}
