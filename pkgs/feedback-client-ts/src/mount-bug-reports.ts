import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import { feedbackContextProviders } from '@pkgs/feedback-shared-ts/context';
import { createDebugBuffer } from '@pkgs/feedback-shared-ts/debug-buffer';
import type { DiagnosticProvider } from '@pkgs/feedback-shared-ts/types';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import { renderBugReportSurface } from './bug-report-surface';
import { installContextMenu } from './context-menu';
import { BugReportController } from './controller';
import { installDebugRecording } from './debug-recording';
import type {
  BrowserPort,
  ConnectionPort,
  MotionPort,
  ScreenshotPort,
} from './ports';
import {
  BUG_REPORT_REQUEST_EVENT,
  registerBugReports,
  requestedSubject,
} from './request-bug-report';
import { createBugReportSender } from './sender';
import { ShakeControl } from './shake';
import { BugReportStorage, type ShakePreferenceStore } from './storage';
import { installThreeFingerPress } from './three-finger-press';

export type MountBugReportsOptions = {
  readonly window: Window;
  readonly document: Document;
  readonly host: HTMLElement;
  readonly endpoint: string;
  readonly http: HttpClient;
  readonly store: ObjectStore;
  readonly clock: Clock;
  readonly timers: Timers;
  readonly createId: () => string;
  readonly screenshot: ScreenshotPort;
  readonly connection: ConnectionPort;
  readonly motion: MotionPort;
  readonly providers: readonly DiagnosticProvider[];
  readonly applicationErrorEvent?: string;
  readonly browser?: BrowserPort;
  readonly shakePreference?: ShakePreferenceStore;
};

function shortcut(open: () => void): (event: Event) => void {
  return (event) => {
    if (!(event instanceof KeyboardEvent)) return;
    if (
      !(event.ctrlKey || event.metaKey) ||
      !event.shiftKey ||
      event.code !== 'KeyB'
    )
      return;
    event.preventDefault();
    open();
  };
}

function listenForRequests(
  document: Document,
  onRequest: (event: Event) => void,
  onShortcut: (event: Event) => void
): () => void {
  document.addEventListener(BUG_REPORT_REQUEST_EVENT, onRequest);
  document.addEventListener('keydown', onShortcut);
  return () => {
    document.removeEventListener(BUG_REPORT_REQUEST_EVENT, onRequest);
    document.removeEventListener('keydown', onShortcut);
  };
}

function rearmShakeOnGesture(
  document: Document,
  shake: ShakeControl
): () => void {
  const onGesture = (): void => {
    if (shake.state() === 'needs-permission') void shake.rearm();
  };
  document.addEventListener('click', onGesture, { capture: true });
  return () => {
    document.removeEventListener('click', onGesture, { capture: true });
  };
}

function flushWhenOnline(
  connection: ConnectionPort,
  controller: BugReportController
): () => void {
  return connection.subscribe(() => {
    if (connection.online()) void controller.flush();
  });
}

function createController(
  options: MountBugReportsOptions,
  storage: BugReportStorage,
  debug: ReturnType<typeof createDebugBuffer>
): BugReportController {
  return new BugReportController({
    storage,
    send: createBugReportSender(options),
    screenshot: options.screenshot,
    connection: options.connection,
    debug,
    providers: () => [...options.providers, ...feedbackContextProviders()],
    clock: options.clock,
    timers: options.timers,
    createId: options.createId,
  });
}

function installRuntime(args: {
  readonly options: MountBugReportsOptions;
  readonly storage: BugReportStorage;
  readonly debug: ReturnType<typeof createDebugBuffer>;
  readonly controller: BugReportController;
  readonly shake: ShakeControl;
  readonly open: () => void;
}): readonly (() => void)[] {
  const { options, storage, debug, controller, shake, open } = args;
  const { window, document, timers } = options;
  const onRequest = (event: Event): void =>
    void controller.open(requestedSubject(event));
  const contextMenu =
    options.browser &&
    installContextMenu({
      document,
      browser: options.browser,
      onReport: (subject) => void controller.open(subject),
    });
  return [
    listenForRequests(document, onRequest, shortcut(open)),
    installThreeFingerPress({ target: document, timers, onPress: open }),
    installDebugRecording({
      window,
      document,
      debug,
      timers,
      onKeep: () => void storage.saveTrail(debug.snapshot()),
      ...(options.applicationErrorEvent
        ? { applicationErrorEvent: options.applicationErrorEvent }
        : {}),
    }),
    flushWhenOnline(options.connection, controller),
    rearmShakeOnGesture(document, shake),
    registerBugReports(document, { controller, shake }),
    renderBugReportSurface(options.host, controller, {
      ...options,
      contextMenu,
    }),
    () => contextMenu?.dispose(),
  ];
}

export function mountBugReports(options: MountBugReportsOptions) {
  const debug = createDebugBuffer({ clock: options.clock });
  const storage = new BugReportStorage(
    options.store,
    options.createId,
    options.shakePreference
  );
  const controller = createController(options, storage, debug);
  const open = (): void => void controller.open();
  const shake = new ShakeControl({
    motion: options.motion,
    storage,
    clock: options.clock,
    onShake: open,
  });
  const restored = storage.loadTrail().then(debug.restore, () => undefined);
  const cleanups = installRuntime({
    options,
    storage,
    debug,
    controller,
    shake,
    open,
  });
  return {
    controller,
    shake,
    debug,
    ready: Promise.all([controller.ready, shake.ready, restored]).then(
      () => undefined
    ),
    dispose(): void {
      for (const cleanup of cleanups) cleanup();
      controller.dispose();
      shake.dispose();
    },
  };
}
