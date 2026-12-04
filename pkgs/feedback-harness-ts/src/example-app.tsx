import { present } from '@pkgs/assert-root-shared-ts/present';
import { browserDetails } from '@pkgs/feedback-client-ts/browser-details';
import { mountBugReports } from '@pkgs/feedback-client-ts/mount-bug-reports';
import type { BrowserPort } from '@pkgs/feedback-client-ts/ports';
import {
  bugReportsOf,
  requestBugReport,
} from '@pkgs/feedback-client-ts/request-bug-report';
import { ShakeSetting } from '@pkgs/feedback-client-ts/shake-setting';
import { BugReportStorage } from '@pkgs/feedback-client-ts/storage';
import { registerFeedbackContext } from '@pkgs/feedback-shared-ts/context';
import type { DiagnosticProvider } from '@pkgs/feedback-shared-ts/types';
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
import { ObjectStoreImplInMemory } from '@pkgs/object-store-root-shared-ts/impl-in-memory';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { render } from '@solidjs/web';
import { createExamplePhone } from './example-phone';
import { createExampleTeam, EXAMPLE_ORIGIN } from './example-team';

export type ApplicationCondition =
  | 'working'
  | 'loading'
  | 'crashed'
  | 'cannot-sign-in';

export const EXAMPLE_VERSION = 'example-1.4.0';
export const EXAMPLE_TROUBLE = 'The hint could not be shown';
export const EXAMPLE_ACCOUNT = 'account-alice';
const EXAMPLE_LOCAL_ID = 'local-alice';
const TROUBLE_EVENT = 'example-trouble';
const FAILURES: Partial<Record<ApplicationCondition, string>> = {
  crashed: 'The app crashed while starting',
  'cannot-sign-in': 'Signing in failed',
};

const ROW_PX = 48;

function rowLayout() {
  let nextRow = 0;
  function placed<T extends HTMLElement>(node: T): T {
    const box = new DOMRect(16, 16 + nextRow * ROW_PX, 240, 40);
    nextRow += 1;
    node.getBoundingClientRect = () => box;
    return node;
  }
  function control(tag: string, testid: string, text: string): HTMLElement {
    const node = placed(document.createElement(tag));
    node.dataset['testid'] = testid;
    node.textContent = text;
    return node;
  }
  return {
    placed,
    control,
    restart(): void {
      nextRow = 0;
    },
  };
}

type Layout = ReturnType<typeof rowLayout>;

const exampleBrowser: BrowserPort = {
  writeText: () => Promise.resolve(true),
  readText: () => Promise.resolve(null),
  edit: () => true,
  insertText: () => true,
  copyImage: () => Promise.resolve(true),
  saveImage: () => undefined,
  openInNewTab: () => undefined,
  search: () => undefined,
  follow: () => undefined,
  history: () => ({ back: false, forward: false }),
  back: () => undefined,
  forward: () => undefined,
  reload: () => undefined,
  print: () => undefined,
  pageUrl: () => `${EXAMPLE_ORIGIN}/`,
};

function providersOf(
  phone: ReturnType<typeof createExamplePhone>
): DiagnosticProvider[] {
  return [
    ...browserDetails(window, EXAMPLE_VERSION),
    {
      name: 'connection',
      collect: () => ({ online: phone.connection.online() }),
    },
  ];
}

function reportOffer(layout: Layout): HTMLElement {
  const button = layout.control('button', 'example-report-bug', 'Report a bug');
  button.addEventListener('click', () => requestBugReport(document));
  return button;
}

function workingScreen(layout: Layout): HTMLElement[] {
  const note = layout.placed(document.createElement('input'));
  note.dataset['testid'] = 'example-note';
  note.setAttribute('aria-label', 'Note');
  const settings = document.createElement('section');
  const bugReports = bugReportsOf(document);
  if (bugReports)
    render(
      () => (
        <ThemeProvider>
          <ShakeSetting shake={bugReports.shake} />
        </ThemeProvider>
      ),
      settings
    );
  return [
    layout.control('button', 'example-settings', 'Settings'),
    note,
    settings,
    reportOffer(layout),
  ];
}

function startApplication(
  main: HTMLElement,
  condition: ApplicationCondition,
  layout: Layout
): void {
  const failure = FAILURES[condition];
  if (condition === 'working') main.append(...workingScreen(layout));
  else if (failure === undefined)
    main.append(layout.control('p', 'example-loading', 'Loading…'));
  else {
    document.dispatchEvent(
      new CustomEvent(TROUBLE_EVENT, { detail: new Error(failure) })
    );
    main.append(
      layout.control('p', 'example-failure', failure),
      reportOffer(layout)
    );
  }
}

type AppParts = {
  readonly team: ReturnType<typeof createExampleTeam>;
  readonly phone: ReturnType<typeof createExamplePhone>;
  readonly device: ObjectStoreImplInMemory;
};

function mountApp(
  session: Session,
  parts: AppParts,
  host: HTMLElement
): ReturnType<typeof mountBugReports> {
  const { clock, timers, createId } = session.ports;
  return mountBugReports({
    window,
    document,
    host,
    endpoint: `${EXAMPLE_ORIGIN}/api/bug-reports`,
    http: parts.team.http,
    store: parts.device,
    clock,
    timers,
    createId,
    screenshot: parts.phone.screenshot,
    connection: parts.phone.connection,
    motion: parts.phone.motion(),
    providers: providersOf(parts.phone),
    applicationErrorEvent: TROUBLE_EVENT,
    browser: exampleBrowser,
  });
}

function registerVisitContexts(hasAccount: () => boolean): () => void {
  const forgetVisit = registerFeedbackContext({
    name: 'session',
    collect: () => ({ sessionId: 'example-visit', userId: EXAMPLE_LOCAL_ID }),
  });
  const forgetAccount = registerFeedbackContext({
    name: 'account',
    collect: () => (hasAccount() ? { id: EXAMPLE_ACCOUNT } : {}),
  });
  return () => {
    forgetVisit();
    forgetAccount();
  };
}

type Mounted = ReturnType<typeof mountBugReports>;

function createAppLifecycle(
  session: Session,
  team: ReturnType<typeof createExampleTeam>,
  phone: ReturnType<typeof createExamplePhone>,
  layout: Layout
) {
  let device = new ObjectStoreImplInMemory();
  let condition: ApplicationCondition = 'working';
  let mounted: Mounted | null = null;
  let nodes: HTMLElement[] = [];
  function close(): void {
    mounted?.dispose();
    mounted = null;
    for (const node of nodes) node.remove();
    nodes = [];
  }
  async function settle(): Promise<void> {
    await mounted?.ready;
    await session.waitForIdle();
    await mounted?.controller.settled();
    await session.waitForIdle();
  }
  async function boot(next: ApplicationCondition = condition): Promise<void> {
    close();
    condition = next;
    layout.restart();
    const host = document.createElement('aside');
    const main = document.createElement('main');
    document.body.append(host, main);
    nodes = [host, main];
    mounted = mountApp(session, { team, phone, device }, host);
    startApplication(main, condition, layout);
    await settle();
  }
  return {
    boot,
    settle,
    close,
    surface: (): HTMLElement => present(nodes[1], 'the open app surface'),
    draft: () => new BugReportStorage(device, () => '').loadDraft(),
    newDevice(): Promise<void> {
      device = new ObjectStoreImplInMemory();
      return boot();
    },
  };
}

export function createExampleApp(session: Session) {
  const team = createExampleTeam(session.ports.clock);
  const phone = createExamplePhone(session);
  const lifecycle = createAppLifecycle(session, team, phone, rowLayout());
  let guest = true;
  const forgetContexts = registerVisitContexts(() => !guest);
  return {
    team,
    phone,
    boot: lifecycle.boot,
    settle: lifecycle.settle,
    close(): void {
      lifecycle.close();
      forgetContexts();
    },
    reopen: () => lifecycle.boot(),
    surface: lifecycle.surface,
    draft: lifecycle.draft,
    useAnotherDevice: lifecycle.newDevice,
    setGuest(next: boolean): void {
      guest = next;
    },
    runIntoTrouble(): void {
      document.dispatchEvent(
        new CustomEvent(TROUBLE_EVENT, { detail: new Error(EXAMPLE_TROUBLE) })
      );
    },
  };
}

export type ExampleApp = ReturnType<typeof createExampleApp>;
