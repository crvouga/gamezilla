import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { DebugBuffer } from '@pkgs/feedback-shared-ts/debug-buffer';

const CONTROL =
  'button, a, summary, select, input, textarea, [contenteditable], [role="button"], [role="link"], [role="menuitem"], [role="tab"], [role="option"], [role="switch"], [role="checkbox"], [role="radio"]';
const PRIVATE = '[data-feedback-root], [data-feedback-private]';
const PRESSED_INPUT = /^(button|submit|reset|checkbox|radio)$/;

function typedInto(control: Element): boolean {
  if (control.matches('textarea, select, [contenteditable]')) return true;
  return (
    control.matches('input') &&
    !PRESSED_INPUT.test(control.getAttribute('type') ?? 'text')
  );
}

export function choiceText(target: EventTarget | null): string | null {
  if (!(target instanceof Element) || target.closest(PRIVATE)) return null;
  const control = target.closest(CONTROL);
  if (!control) return null;
  const testId = control.getAttribute('data-testid');
  const mark = testId ? ` [${testId}]` : '';
  const named = control.getAttribute('aria-label')?.trim();
  if (typedInto(control))
    return `Chose a field${named ? ` "${named}"` : ''}${mark}`;
  const label = (
    named === undefined || named === '' ? control.textContent : named
  )
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return `Chose "${label}"${mark}`;
}

export function troubleText(trouble: unknown): string {
  if (trouble instanceof Error)
    return `${trouble.name}: ${trouble.message}\n${trouble.stack ?? ''}`.trim();
  if (typeof trouble === 'string') return trouble;
  try {
    const text = JSON.stringify(trouble) as string | undefined;
    return text ?? String(trouble);
  } catch {
    return String(trouble);
  }
}

function surfacedTrouble(where: string, trouble: unknown): string {
  return trouble === undefined || trouble === null
    ? `${where} with no details`
    : troubleText(trouble);
}

const LOADED_ELEMENT = {
  script: 'a script',
  img: 'an image',
  link: 'a stylesheet or preload',
  audio: 'an audio file',
  video: 'a video file',
  source: 'a media file',
} as const;

function loadFailure(
  window: Window,
  target: EventTarget | null
): string | null {
  if (!(target instanceof Element)) return null;
  const tag = target.localName;
  if (!(tag in LOADED_ELEMENT)) return null;
  const kind = LOADED_ELEMENT[tag as keyof typeof LOADED_ELEMENT];
  const address = target.getAttribute('src') ?? target.getAttribute('href');
  if (address === null) return `Failed to load ${kind}`;
  try {
    const url = new URL(address, window.location.href);
    return `Failed to load ${kind}: ${url.origin}${url.pathname}`;
  } catch {
    return `Failed to load ${kind}: an address that could not be read`;
  }
}

function uncaughtError(
  window: Window,
  trouble: (text: string) => void
): EventListener {
  return (event) => {
    const failedLoad = loadFailure(window, event.target);
    if (failedLoad !== null) {
      trouble(failedLoad);
      return;
    }
    const failure = event as ErrorEvent;
    trouble(
      surfacedTrouble('An uncaught error', failure.error ?? failure.message)
    );
  };
}

const TRACE = /^[0-9a-f]{2}-([0-9a-f]{32})-/;

function requestLabel(
  window: Window,
  input: RequestInfo | URL,
  init: RequestInit | undefined
): string {
  const request = typeof input === 'object' && 'url' in input ? input : null;
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  const address =
    request?.url ?? (typeof input === 'string' ? input : (input as URL).href);
  try {
    const url = new URL(address, window.location.href);
    return `${method} ${url.origin}${url.pathname}`;
  } catch {
    return `${method} an address that could not be read`;
  }
}

function recordFailedRequests(window: Window, debug: DebugBuffer): () => void {
  const original = window.fetch;
  let last = '';
  const failed = (text: string): void => {
    if (text === last) return;
    last = text;
    debug.record('trouble', text);
  };
  const recording: typeof window.fetch = async (input, init) => {
    const label = requestLabel(window, input, init);
    try {
      const response = await original.call(window, input, init);
      if (!response.ok) {
        const trace = TRACE.exec(response.headers.get('traceparent') ?? '');
        failed(
          `Request failed: ${label} answered ${response.status}${trace ? ` (trace ${trace[1]})` : ''}`
        );
      }
      return response;
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError'))
        failed(
          `Request failed: ${label} never answered (${troubleText(error).split('\n')[0]})`
        );
      throw error;
    }
  };
  window.fetch = recording;
  return () => {
    if (window.fetch === recording) window.fetch = original;
  };
}

function recordReportedErrors(window: Window, debug: DebugBuffer): () => void {
  const console = (window as Window & { console: Console }).console;
  const original = console.error;
  const recording = (...parts: unknown[]): void => {
    debug.record(
      'trouble',
      `Error reported: ${parts.map(troubleText).join(' ')}`
    );
    original.apply(console, parts);
  };
  console.error = recording;
  return () => {
    if (console.error === recording) console.error = original;
  };
}

type Recording = {
  readonly window: Window;
  readonly document: Document;
  readonly debug: DebugBuffer;
  readonly timers: Timers;
  readonly applicationErrorEvent?: string;
  readonly onKeep?: () => void;
};

type Listener = [EventTarget, string, EventListener];

function troubleListeners(
  options: Recording,
  trouble: (text: string) => void
): Listener[] {
  const { window, document, applicationErrorEvent } = options;
  const surfaced =
    (where: string, read: (event: Event) => unknown): EventListener =>
    (event) =>
      trouble(surfacedTrouble(where, read(event)));
  return [
    [window, 'error', uncaughtError(window, trouble)],
    [
      window,
      'unhandledrejection',
      surfaced(
        'An unhandled rejection',
        (event) => (event as PromiseRejectionEvent).reason
      ),
    ],
    ...(applicationErrorEvent
      ? [
          [
            document,
            applicationErrorEvent,
            surfaced(
              'A failure the app caught',
              (event) => (event as CustomEvent<unknown>).detail
            ),
          ] as Listener,
        ]
      : []),
  ];
}

function listeners(options: Recording): Listener[] {
  const { window, document, debug } = options;
  let path = window.location.pathname;
  debug.record('navigation', `Opened the app at ${path}`);
  const moved = (): void => {
    if (window.location.pathname === path) return;
    path = window.location.pathname;
    debug.record('navigation', `Went to ${path}`);
  };
  const trouble = (text: string): void => {
    moved();
    debug.record('trouble', text);
    options.onKeep?.();
  };
  return [
    [
      document,
      'click',
      (event) => {
        moved();
        const text = choiceText(event.target);
        if (text) debug.record('choice', text);
        options.timers.setTimeout(moved, 0);
      },
    ],
    [window, 'popstate', moved],
    [window, 'hashchange', moved],
    [window, 'offline', () => debug.record('connection', 'Went offline')],
    [window, 'online', () => debug.record('connection', 'Came back online')],
    [
      document,
      'visibilitychange',
      () => {
        const hidden = document.visibilityState === 'hidden';
        debug.record(
          'navigation',
          hidden ? 'Left the app' : 'Came back to the app'
        );
        if (hidden) options.onKeep?.();
      },
    ],
    ...troubleListeners(options, trouble),
  ];
}

export function installDebugRecording(options: Recording): () => void {
  const installed = listeners(options);
  for (const [target, type, listener] of installed)
    target.addEventListener(type, listener, true);
  const restore = [
    recordFailedRequests(options.window, options.debug),
    recordReportedErrors(options.window, options.debug),
  ];
  return () => {
    for (const [target, type, listener] of installed)
      target.removeEventListener(type, listener, true);
    for (const undo of restore) undo();
  };
}
