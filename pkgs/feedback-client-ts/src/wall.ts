// @io-wall-ok timers network

import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import type { BrowserBugReportsOptions, EarlyErrorRecord } from './wall-boot';

const BUG_REPORT_REQUEST_EVENT = 'bug-report:open';
export const FEEDBACK_READY_EVENT = 'feedback:app-usable';
const FALLBACK_BOOT_MS = 5000;

type EarlyBuffers = {
  readonly errors: EarlyErrorRecord[];
  readonly rejections: { readonly reason: unknown }[];
  readonly applicationErrors: unknown[];
  readonly requests: Event[];
};

function createBootTrigger(
  options: BrowserBugReportsOptions & { readonly http: HttpClient },
  host: HTMLElement,
  buffers: EarlyBuffers,
  early: AbortController
): { readonly loadNow: () => void; readonly dispose: () => void } {
  let started = false;
  let disposed = false;
  let mounted: { readonly dispose: () => void } | null = null;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  const clearFallback = (): void => {
    if (fallbackTimer !== null) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
  };
  const loadNow = (): void => {
    if (started || disposed) return;
    started = true;
    early.abort();
    clearFallback();
    void import('./wall-boot').then(({ mountBrowserBugReports }) => {
      if (disposed) return;
      mounted = mountBrowserBugReports(options, host, {
        errors: buffers.errors.splice(0),
        rejections: buffers.rejections.splice(0),
        applicationErrors: buffers.applicationErrors.splice(0),
        requests: buffers.requests.splice(0),
      });
    });
  };
  fallbackTimer = setTimeout(loadNow, FALLBACK_BOOT_MS);
  return {
    loadNow,
    dispose: () => {
      disposed = true;
      early.abort();
      clearFallback();
      mounted?.dispose();
      mounted = null;
      host.remove();
    },
  };
}

function attachEarlyListeners(args: {
  readonly win: EventTarget;
  readonly doc: EventTarget;
  readonly applicationErrorEvent?: string;
  readonly buffers: EarlyBuffers;
  readonly signal: AbortSignal;
  readonly loadNow: () => void;
}): void {
  const { win, doc, applicationErrorEvent, buffers, signal, loadNow } = args;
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
  if (applicationErrorEvent !== undefined) {
    doc.addEventListener(
      applicationErrorEvent,
      (event: Event) => {
        const detail: unknown =
          event instanceof CustomEvent ? event.detail : undefined;
        buffers.applicationErrors.push(detail);
        loadNow();
      },
      { signal }
    );
  }
  doc.addEventListener(
    BUG_REPORT_REQUEST_EVENT,
    (event: Event) => {
      buffers.requests.push(event);
      loadNow();
    },
    { signal }
  );
}

export function bootBrowserBugReports(
  options: BrowserBugReportsOptions
): () => void {
  const host = document.createElement('aside');
  host.setAttribute('data-component', 'BugReportHost');
  host.setAttribute('data-feedback-root', '');
  document.body.append(host);

  const http: HttpClient = options.http ?? {
    fetch: (input, init) => fetch(input, init),
  };
  const buffers: EarlyBuffers = {
    errors: [],
    rejections: [],
    applicationErrors: [],
    requests: [],
  };
  const early = new AbortController();
  const trigger = createBootTrigger({ ...options, http }, host, buffers, early);
  attachEarlyListeners({
    win: window,
    doc: document,
    ...(options.applicationErrorEvent !== undefined
      ? { applicationErrorEvent: options.applicationErrorEvent }
      : {}),
    buffers,
    signal: early.signal,
    loadNow: trigger.loadNow,
  });

  const failed = (error: unknown): void => {
    window.dispatchEvent(new ErrorEvent('error', { error }));
  };
  try {
    void options.startApplication().catch(failed);
  } catch (error) {
    failed(error);
  }
  return trigger.dispose;
}
