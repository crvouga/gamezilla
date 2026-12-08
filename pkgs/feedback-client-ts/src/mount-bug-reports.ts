import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import { feedbackContextProviders } from '@pkgs/feedback-shared-ts/context';
import { createDebugBuffer } from '@pkgs/feedback-shared-ts/debug-buffer';
import type { DiagnosticProvider } from '@pkgs/feedback-shared-ts/types';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import type { renderBugReportSurface } from './bug-report-surface';
import { type ContextMenuControl, installContextMenu } from './context-menu';
import { BugReportController } from './controller';
import { installDebugRecording } from './debug-recording';
import type { BrowserPort, ConnectionPort, ScreenshotPort } from './ports';
import {
  BUG_REPORT_REQUEST_EVENT,
  registerBugReports,
  requestedSubject,
} from './request-bug-report';
import { createBugReportSender } from './sender';
import { BugReportStorage } from './storage';
import { installThreeFingerPress } from './three-finger-press';

export type BugReportSurfaceModule = {
  readonly renderBugReportSurface: typeof renderBugReportSurface;
};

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
  readonly providers: readonly DiagnosticProvider[];
  readonly applicationErrorEvent?: string;
  readonly browser?: BrowserPort;
  readonly loadSurface?: () => Promise<BugReportSurfaceModule>;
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

function mountSurfaceWhenNeeded(args: {
  readonly options: MountBugReportsOptions;
  readonly controller: BugReportController;
  readonly contextMenu: ContextMenuControl | undefined;
}): () => void {
  const { options, controller, contextMenu } = args;
  options.host.setAttribute('data-feedback-root', '');
  let disposed = false;
  let mounting = false;
  let unmountSurface: (() => void) | null = null;
  const loadSurface =
    options.loadSurface ?? (() => import('./bug-report-surface'));
  const ensureMounted = (): void => {
    if (disposed || mounting) return;
    if (!controller.state().open && !contextMenu?.state().open) return;
    mounting = true;
    void loadSurface().then(
      ({ renderBugReportSurface }) => {
        if (disposed) return;
        unmountSurface = renderBugReportSurface(options.host, controller, {
          ...options,
          contextMenu,
        });
      },
      () => {
        mounting = false;
      }
    );
  };
  const unsubscribeController = controller.subscribe(ensureMounted);
  const unsubscribeMenu = contextMenu?.subscribe(ensureMounted);
  ensureMounted();
  return () => {
    disposed = true;
    unsubscribeController();
    unsubscribeMenu?.();
    unmountSurface?.();
    unmountSurface = null;
  };
}

function installRuntime(args: {
  readonly options: MountBugReportsOptions;
  readonly storage: BugReportStorage;
  readonly debug: ReturnType<typeof createDebugBuffer>;
  readonly controller: BugReportController;
  readonly open: () => void;
}): readonly (() => void)[] {
  const { options, storage, debug, controller, open } = args;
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
    registerBugReports(document, { controller }),
    mountSurfaceWhenNeeded({ options, controller, contextMenu }),
    () => contextMenu?.dispose(),
  ];
}

export function mountBugReports(options: MountBugReportsOptions) {
  const debug = createDebugBuffer({ clock: options.clock });
  const storage = new BugReportStorage(options.store, options.createId);
  const controller = createController(options, storage, debug);
  const open = (): void => void controller.open();
  const restored = storage.loadTrail().then(debug.restore, () => undefined);
  const cleanups = installRuntime({
    options,
    storage,
    debug,
    controller,
    open,
  });
  return {
    controller,
    debug,
    ready: Promise.all([controller.ready, restored]).then(() => undefined),
    dispose(): void {
      for (const cleanup of cleanups) cleanup();
      controller.dispose();
    },
  };
}
