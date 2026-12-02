import type { DocumentControls } from '@pkgs/ui-testing-bun-webview-server-ts/remote-browser-driver';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import { ElementNotFoundError } from '@pkgs/ui-testing-root-shared-ts/element-not-found-error';
import { type PollHarness, pollUntil } from './actor-ui';
import type { HarnessActor } from './harness';
import type { HarnessIdpProvider } from './idp';
import { harnessIdpAccountId } from './idp';
import type { ProductExtra } from './ports';

const WAIT_MS = 15_000;
const MAX_PROVIDER_STEPS = 8;

const PROVIDER_PAGE = {
  chooser: 'oauth-mock-chooser',
  account: (accountId: string) => `oauth-mock-account-${accountId}`,
  createAccount: 'oauth-mock-create-account',
  signup: 'oauth-mock-signup',
  signupName: 'oauth-mock-signup-name',
  signupEmail: 'oauth-mock-signup-email',
  signupSubmit: 'oauth-mock-signup-submit',
  signupError: 'oauth-mock-signup-error',
  consent: 'oauth-mock-consent',
  allow: 'oauth-mock-allow',
  deny: 'oauth-mock-deny',
  hideEmail: 'oauth-mock-hide-email',
  shareEmail: 'oauth-mock-share-email',
  handoff: 'oauth-mock-form-post',
  handoffContinue: 'oauth-mock-form-post-continue',
} as const;

type ProviderScreen = 'chooser' | 'signup' | 'consent' | 'handoff';

type NativeProviderPage =
  | Exclude<ProviderScreen, 'handoff'>
  | 'document not ready'
  | 'app'
  | 'API relay'
  | 'other origin'
  | 'provider return'
  | 'unknown provider page';

const SCREEN_ORDER: readonly ProviderScreen[] = [
  'chooser',
  'signup',
  'consent',
  'handoff',
];

const SCREEN_TEST_IDS: Readonly<Record<ProviderScreen, string>> = {
  chooser: PROVIDER_PAGE.chooser,
  signup: PROVIDER_PAGE.signup,
  consent: PROVIDER_PAGE.consent,
  handoff: PROVIDER_PAGE.handoff,
};

const MAX_RETURN_PASSES = 2;

export type ProviderAnswers = {
  readonly provider: HarnessIdpProvider;
  readonly email: string;
  readonly emailChoice?: 'share' | 'hide';
  readonly consent?: 'allow' | 'deny';
};

type ProviderControls = Pick<Driver, 'get'>;

// The slice of a product harness the provider walk reads: the actors'
// browsers, the session's UI and HTTP ports and what polling needs.
export type ProviderHarness = {
  readonly actors: ReadonlyMap<string, Pick<HarnessActor, 'browser' | 'ui'>>;
  readonly session: PollHarness['session'] & {
    readonly ports: PollHarness['session']['ports'] &
      Pick<ProductExtra, 'ui' | 'http'>;
  };
};

type ProviderWalk = {
  readonly s: ProviderHarness;
  readonly ui: ProviderControls;
  readonly actorId: string;
  readonly answers: ProviderAnswers;
  readonly done: (ui: ProviderControls) => Promise<boolean>;
};

function nativeProviderTab({ s, actorId, answers }: ProviderWalk) {
  const { ui, http } = s.session.ports;
  if (ui.kind !== 'bun-webview' || http.kind !== 'stack') return null;
  const browser = s.actors.get(actorId)?.browser;
  if (!browser) throw new Error(`Missing browser for ${actorId}`);
  const provider = new URL(http.idpOrigins[answers.provider]).origin;
  const app = new URL(ui.webOrigin).origin;
  const page = async (timeoutMs: number): Promise<NativeProviderPage> => {
    const doc = await browser.readyDocument(timeoutMs);
    if (!doc) return 'document not ready';
    if (doc.origin === app) return 'app';
    if (doc.origin !== provider)
      return doc.origin === http.origin ? 'API relay' : 'other origin';
    switch (doc.title.replace(String.raw`\u00b7`, '·')) {
      case 'Choose an account · OAuth Emulator':
        return 'chooser';
      case 'Create account · OAuth Emulator':
        return 'signup';
      case 'Review access · OAuth Emulator':
        return 'consent';
      case 'Continue to your app · OAuth Emulator':
        return 'provider return';
      default:
        return 'unknown provider page';
    }
  };
  return { page, controls: browser.documentControls, provider };
}

async function embeddedScreen(
  walk: ProviderWalk
): Promise<ProviderScreen | 'done' | null> {
  if (await walk.done(walk.ui)) return 'done';
  for (const screen of SCREEN_ORDER) {
    if (await walk.ui.get(SCREEN_TEST_IDS[screen]).isVisible()) return screen;
  }
  return null;
}

const PROVIDER_REGIONS = {
  'Choose an account': PROVIDER_PAGE.chooser,
  'Create your account': PROVIDER_PAGE.signup,
  'Review access': PROVIDER_PAGE.consent,
  'This sign-in expired': 'oauth-mock-error',
};

function missingElement(cause: unknown): null {
  if (cause instanceof ElementNotFoundError) return null;
  throw cause;
}

function needsRenderedForm(
  page: NativeProviderPage,
  submitted: ProviderScreen | null
) {
  return (
    page === 'unknown provider page' ||
    (page === 'signup' && submitted === 'signup')
  );
}

async function renderedProviderForm(
  ui: DocumentControls,
  origin: string,
  previous: ProviderScreen | null,
  waiting: (state: string) => null
) {
  const id = await ui.visibleRegion(origin, PROVIDER_REGIONS);
  if (id === 'oauth-mock-error')
    throw new Error('The provider reports an expired sign-in');
  const form = SCREEN_ORDER.find((screen) => SCREEN_TEST_IDS[screen] === id);
  if (!form) return waiting('unknown provider page without a visible form');
  if (form !== previous) return form;
  if (form === 'signup') {
    const error = await ui
      .get(PROVIDER_PAGE.signupError)
      .text()
      .catch(missingElement);
    if (error === 'This email already has an account. Go back to choose it.')
      throw new Error(
        'The provider rejected signup because this email already has an account'
      );
    if (error)
      throw new Error('The provider rejected the submitted signup details');
  }
  return waiting(`submitted ${form}`);
}

type ProbeResult = ProviderScreen | 'done' | 'returned' | null;

type ProviderTrace = {
  readonly observed: string[];
  reading: NativeProviderPage | null;
  returnedToApp: boolean;
  readonly waiting: (state: string) => null;
  readonly describe: () => string;
};

function createProviderTrace(
  walk: ProviderWalk,
  previous: ProviderScreen | null
): ProviderTrace {
  const observed: string[] = [];
  const trace: ProviderTrace = {
    observed,
    reading: null,
    returnedToApp: false,
    waiting: (state: string): null => {
      if (state !== observed.at(-1)) {
        observed.push(state);
        if (observed.length > 4) observed.shift();
      }
      return null;
    },
    describe: () => {
      const subject = trace.returnedToApp
        ? 'the app sign-in outcome'
        : 'a provider sign-in screen';
      const seen = observed.join(' → ') || 'none';
      return `${subject} (${walk.actorId}, ${walk.answers.provider}, last submitted: ${previous ?? 'none'}; observed: ${seen})`;
    },
  };
  return trace;
}

async function appOutcome(
  walk: ProviderWalk,
  ui: ProviderControls,
  previous: ProviderScreen | null,
  trace: ProviderTrace
): Promise<ProbeResult> {
  if (previous !== null && !trace.returnedToApp) return 'returned';
  return (await walk.done(ui)) ? 'done' : trace.waiting('app awaiting outcome');
}

async function nativeScreenMarker(
  ui: DocumentControls,
  screen: 'chooser' | 'signup' | 'consent',
  trace: ProviderTrace
): Promise<ProbeResult> {
  return (await ui.get(SCREEN_TEST_IDS[screen]).isVisible())
    ? screen
    : trace.waiting(`${screen} marker absent`);
}

type NativeTab = NonNullable<ReturnType<typeof nativeProviderTab>>;

async function probeNativeTab(
  probe: {
    readonly walk: ProviderWalk;
    readonly tab: NativeTab;
    readonly previous: ProviderScreen | null;
    readonly trace: ProviderTrace;
  },
  remainingMs: () => number
): Promise<ProbeResult> {
  const { walk, tab, previous, trace } = probe;
  if (remainingMs() === 0) return null;
  const ui = tab.controls(remainingMs);
  trace.reading = null;
  const screen = await tab.page(remainingMs());
  trace.reading = screen;
  if (screen === 'app') return appOutcome(walk, ui, previous, trace);
  if (needsRenderedForm(screen, previous))
    return renderedProviderForm(ui, tab.provider, previous, trace.waiting);
  if (screen === previous) return trace.waiting(`submitted ${screen}`);
  if (screen !== 'chooser' && screen !== 'signup' && screen !== 'consent')
    return trace.waiting(screen);
  return nativeScreenMarker(ui, screen, trace);
}

function describeProbeFailure(trace: ProviderTrace, cause: unknown): Error {
  const reading = trace.reading ?? 'native navigation metadata';
  const detail = cause instanceof Error ? cause.message : String(cause);
  return new Error(`${trace.describe()} (reading: ${reading}): ${detail}`, {
    cause,
  });
}

async function pollNativeTab(
  walk: ProviderWalk,
  tab: NonNullable<ReturnType<typeof nativeProviderTab>>,
  previous: ProviderScreen | null,
  trace: ProviderTrace
): Promise<ProviderScreen | 'done' | 'returned'> {
  const found = await pollUntil(
    walk.s,
    (remainingMs) =>
      probeNativeTab({ walk, tab, previous, trace }, remainingMs).catch(
        (cause: unknown) => {
          throw describeProbeFailure(trace, cause);
        }
      ),
    {
      maxMs: WAIT_MS,
      description: () => Promise.resolve(trace.describe()),
      ...(trace.returnedToApp && { actor: walk.actorId }),
    }
  );
  return found;
}

async function currentNativeScreen(
  walk: ProviderWalk,
  tab: NonNullable<ReturnType<typeof nativeProviderTab>>,
  previous: ProviderScreen | null
): Promise<ProviderScreen | 'done'> {
  const trace = createProviderTrace(walk, previous);
  for (let pass = 0; pass < MAX_RETURN_PASSES; pass += 1) {
    const next = await pollNativeTab(walk, tab, previous, trace);
    if (next !== 'returned') return next;
    trace.returnedToApp = true;
  }
  throw new Error(`${walk.actorId} returned to the app more than once`);
}

async function currentScreen(
  walk: ProviderWalk,
  tab: ReturnType<typeof nativeProviderTab>,
  previous: ProviderScreen | null
): Promise<ProviderScreen | 'done'> {
  if (!tab)
    return pollUntil(walk.s, () => embeddedScreen(walk), {
      maxMs: WAIT_MS,
      description: 'a provider sign-in screen',
    });
  return currentNativeScreen(walk, tab, previous);
}

async function choose(
  ui: ProviderControls,
  answers: ProviderAnswers,
  tab: ReturnType<typeof nativeProviderTab>
): Promise<void> {
  const id = harnessIdpAccountId(answers.email);
  const row = ui.get(PROVIDER_PAGE.account(id));
  const listed = tab
    ? await tab
        .controls(() => WAIT_MS)
        .exposedControl(tab.provider, PROVIDER_PAGE.account(id))
    : (await row.attribute('value').catch(missingElement)) === id;
  if (listed) {
    await row.tap({ timeoutMs: WAIT_MS });
    return;
  }
  await ui.get(PROVIDER_PAGE.createAccount).tap({ timeoutMs: WAIT_MS });
}

async function signUp(
  ui: ProviderControls,
  answers: ProviderAnswers
): Promise<void> {
  const handle = answers.email.slice(0, answers.email.indexOf('@'));
  await ui.get(PROVIDER_PAGE.signupName).input(handle);
  await ui.get(PROVIDER_PAGE.signupEmail).input(answers.email);
  await ui.get(PROVIDER_PAGE.signupSubmit).tap({ timeoutMs: WAIT_MS });
}

async function consent(
  ui: ProviderControls,
  answers: ProviderAnswers
): Promise<void> {
  if (answers.consent === 'deny') {
    await ui.get(PROVIDER_PAGE.deny).tap({ timeoutMs: WAIT_MS });
    return;
  }
  const choice =
    answers.emailChoice === 'hide'
      ? PROVIDER_PAGE.hideEmail
      : PROVIDER_PAGE.shareEmail;
  const radio = ui.get(choice);
  if (answers.emailChoice !== undefined && (await radio.isVisible())) {
    await radio.tap({ timeoutMs: WAIT_MS });
  }
  await ui.get(PROVIDER_PAGE.allow).tap({ timeoutMs: WAIT_MS });
}

async function answer(
  ui: ProviderControls,
  screen: ProviderScreen,
  answers: ProviderAnswers,
  tab: ReturnType<typeof nativeProviderTab>
): Promise<void> {
  if (screen === 'chooser') {
    await choose(ui, answers, tab);
    return;
  }
  if (screen === 'signup') {
    await signUp(ui, answers);
    return;
  }
  if (screen === 'consent') {
    await consent(ui, answers);
    return;
  }
  await ui.get(PROVIDER_PAGE.handoffContinue).tap({ timeoutMs: WAIT_MS });
}

function isInterruptedNavigation(error: unknown): error is Error {
  return (
    error instanceof Error &&
    error.message.includes('Inspected target navigated or closed')
  );
}

async function answerScreen(
  args: ProviderWalk,
  ui: ProviderControls,
  tab: ReturnType<typeof nativeProviderTab>,
  screen: ProviderScreen
): Promise<Error | null> {
  if (screen === 'handoff' && args.s.session.ports.ui.kind === 'bun-webview')
    return null;
  try {
    await answer(ui, screen, args.answers, tab);
    return null;
  } catch (error) {
    if (tab && isInterruptedNavigation(error)) return error;
    throw error;
  }
}

export async function completeProviderSignIn(
  args: ProviderWalk
): Promise<void> {
  const tab = nativeProviderTab(args);
  const ui = tab?.controls(() => WAIT_MS) ?? args.ui;
  let previous: ProviderScreen | null = null;
  let interruptedPress: Error | null = null;
  for (let step = 0; step < MAX_PROVIDER_STEPS; step += 1) {
    const screen: ProviderScreen | 'done' = await currentScreen(
      args,
      tab,
      previous
    ).catch((error: unknown) => {
      throw interruptedPress ?? error;
    });
    interruptedPress = null;
    if (screen === 'done') return;
    interruptedPress = await answerScreen(args, ui, tab, screen);
    if (tab) previous = screen;
    else
      await ui
        .get(SCREEN_TEST_IDS[screen])
        .expect.hidden({ timeoutMs: WAIT_MS });
  }
  throw new Error(
    `${args.actorId} never left the ${args.answers.provider} window`
  );
}
