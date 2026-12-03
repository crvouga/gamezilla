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

let nextRow = 0;
const ROW_PX = 48;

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

function reportOffer(): HTMLElement {
  const button = control('button', 'example-report-bug', 'Report a bug');
  button.addEventListener('click', () => requestBugReport(document));
  return button;
}

function workingScreen(): HTMLElement[] {
  const note = placed(document.createElement('input'));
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
    control('button', 'example-settings', 'Settings'),
    note,
    settings,
    reportOffer(),
  ];
}

export function createExampleApp(session: Session) {
  const { clock, timers, createId } = session.ports;
  let device = new ObjectStoreImplInMemory();
  const team = createExampleTeam(clock);
  const phone = createExamplePhone(session);
  let condition: ApplicationCondition = 'working';
  let guest = true;
  let mounted: ReturnType<typeof mountBugReports> | null = null;
  let nodes: HTMLElement[] = [];
  const forgetVisit = registerFeedbackContext({
    name: 'session',
    collect: () => ({ sessionId: 'example-visit', userId: EXAMPLE_LOCAL_ID }),
  });
  const forgetAccount = registerFeedbackContext({
    name: 'account',
    collect: () => (guest ? {} : { id: EXAMPLE_ACCOUNT }),
  });
  const providers = (): DiagnosticProvider[] => [
    ...browserDetails(window, EXAMPLE_VERSION),
    {
      name: 'connection',
      collect: () => ({ online: phone.connection.online() }),
    },
  ];
  function close(): void {
    mounted?.dispose();
    mounted = null;
    for (const node of nodes) node.remove();
    nodes = [];
  }
  function startApplication(main: HTMLElement): void {
    const failure = FAILURES[condition];
    if (condition === 'working') main.append(...workingScreen());
    else if (failure === undefined)
      main.append(control('p', 'example-loading', 'Loading…'));
    else {
      document.dispatchEvent(
        new CustomEvent(TROUBLE_EVENT, { detail: new Error(failure) })
      );
      main.append(control('p', 'example-failure', failure), reportOffer());
    }
  }
  async function boot(next: ApplicationCondition = condition): Promise<void> {
    close();
    condition = next;
    nextRow = 0;
    const host = document.createElement('aside');
    const main = document.createElement('main');
    document.body.append(host, main);
    nodes = [host, main];
    mounted = mountBugReports({
      window,
      document,
      host,
      endpoint: `${EXAMPLE_ORIGIN}/api/bug-reports`,
      http: team.http,
      store: device,
      clock,
      timers,
      createId,
      screenshot: phone.screenshot,
      connection: phone.connection,
      motion: phone.motion(),
      providers: providers(),
      applicationErrorEvent: TROUBLE_EVENT,
      browser: exampleBrowser,
    });
    startApplication(main);
    await settle();
  }
  async function settle(): Promise<void> {
    await mounted?.ready;
    await session.waitForIdle();
    await mounted?.controller.settled();
    await session.waitForIdle();
  }
  return {
    team,
    phone,
    boot,
    settle,
    close(): void {
      close();
      forgetVisit();
      forgetAccount();
    },
    reopen: () => boot(),
    surface(): HTMLElement {
      const main = nodes[1];
      if (!main) throw new Error('The app is not open');
      return main;
    },
    draft: () => new BugReportStorage(device, () => '').loadDraft(),
    useAnotherDevice(): Promise<void> {
      device = new ObjectStoreImplInMemory();
      return boot();
    },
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
