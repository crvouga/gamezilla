import { afterEach, describe, expect, mock, test } from 'bun:test';
import {
  type AppRouter,
  AppRouterProvider,
  useNavigationState,
  usePathname,
  useRouter,
} from '@pkgs/ui-root-client-ts/app-router';
import { ModalContent } from '@pkgs/ui-root-client-ts/modal-content';
import { usePendingOperation } from '@pkgs/ui-root-client-ts/pending-navigation';
import { screenScrollMemory } from '@pkgs/ui-root-client-ts/scroll';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import {
  cancelActiveViewTransition,
  runShellTransition,
  runViewTransition,
  type ViewTransitionMetric,
} from '@pkgs/ui-root-client-ts/view-transition';
import { createRouter, memoryHistory } from '@solidjs/router';
import { render } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';

type DeferredTransition = {
  readonly kindAtStart: string | undefined;
  readonly skipped: () => boolean;
  readonly finish: () => void;
  readonly abort: () => void;
};

type TransitionHarness = {
  readonly calls: DeferredTransition[];
  readonly install: () => void;
  readonly restore: () => void;
};

function navTransitionAttr(): string | undefined {
  return document.documentElement.dataset['navTransition'];
}

function createTransitionHarness(): TransitionHarness {
  const calls: DeferredTransition[] = [];
  const startViewTransition = (update: () => void) => {
    const kindAtStart = navTransitionAttr();
    let skipped = false;
    let resolveFinished: () => void = () => undefined;
    let rejectFinished: (reason?: unknown) => void = () => undefined;
    let resolveReady: () => void = () => undefined;
    let rejectReady: (reason?: unknown) => void = () => undefined;
    const finished = new Promise<void>((resolve, reject) => {
      resolveFinished = resolve;
      rejectFinished = reject;
    });
    const ready = new Promise<void>((resolve, reject) => {
      resolveReady = resolve;
      rejectReady = reject;
    });
    const entry: DeferredTransition = {
      kindAtStart,
      skipped: () => skipped,
      finish: () => {
        resolveReady();
        resolveFinished();
      },
      abort: () => {
        const err = new Error('AbortError');
        rejectReady(err);
        rejectFinished(err);
      },
    };
    calls.push(entry);
    update();
    return {
      ready,
      finished,
      updateCallbackDone: Promise.resolve(),
      skipTransition: () => {
        skipped = true;
        entry.abort();
      },
    };
  };
  return {
    calls,
    install: () => {
      Object.defineProperty(document, 'startViewTransition', {
        configurable: true,
        value: startViewTransition,
      });
    },
    restore: () => {
      cancelActiveViewTransition(document);
      calls.length = 0;
      Reflect.deleteProperty(document, 'startViewTransition');
      delete document.documentElement.dataset['navTransition'];
      document.documentElement.removeAttribute('data-reduced-motion');
    },
  };
}

function flushMicrotasks(): Promise<void> {
  return Promise.resolve().then(() => Promise.resolve());
}

function TestScreen(props: { readonly label: string }): JSX.Element {
  return <div data-screen={props.label}>{props.label}</div>;
}

const TEST_ROUTES = [
  { path: '/', component: () => <TestScreen label="home" /> },
  { path: '/search', component: () => <TestScreen label="search" /> },
  { path: '/more', component: () => <TestScreen label="more" /> },
  { path: '/more/account', component: () => <TestScreen label="account" /> },
];

function mountRouterApp(options?: {
  readonly initialPath?: string;
  readonly tabPaths?: readonly string[];
  readonly onMetric?: (metric: ViewTransitionMetric) => void;
  readonly blocked?: () => boolean;
}) {
  const history = memoryHistory();
  history.set({ value: options?.initialPath ?? '/' });
  let routerRef: AppRouter | undefined;
  let pathRef: (() => string) | undefined;
  let navStateRef: ReturnType<typeof useNavigationState> | undefined;

  function Capture(): JSX.Element {
    routerRef = useRouter();
    pathRef = usePathname();
    navStateRef = useNavigationState('filter');
    if (options?.blocked !== undefined) {
      usePendingOperation(options.blocked, () => undefined);
    }
    return null;
  }

  const Router = createRouter({ history, routes: TEST_ROUTES });

  const view = render(() => (
    <Router>
      {(route) => (
        <AppRouterProvider
          transitions
          tabPaths={options?.tabPaths ?? ['/', '/search']}
          onTransitionMetric={options?.onMetric}
        >
          <Capture />
          {route.children}
        </AppRouterProvider>
      )}
    </Router>
  ));

  return {
    view,
    router: () => {
      if (routerRef === undefined) throw new Error('router not mounted');
      return routerRef;
    },
    pathname: () => {
      if (pathRef === undefined) throw new Error('pathname not mounted');
      return pathRef();
    },
    navState: () => {
      if (navStateRef === undefined) throw new Error('navState not mounted');
      return navStateRef;
    },
  };
}

const harness = createTransitionHarness();

afterEach(() => {
  harness.restore();
  mock.restore();
});

describe('view-transition direction and tabs', () => {
  test('runs forward and backward transitions and cleans up root attribute on finish', async () => {
    harness.install();
    const metrics: ViewTransitionMetric[] = [];
    const app = mountRouterApp({ onMetric: (m) => metrics.push(m) });

    app.router().push('/more');
    expect(harness.calls).toHaveLength(1);
    expect(harness.calls[0]?.kindAtStart).toBe('forward');
    expect(navTransitionAttr()).toBe('forward');
    expect(app.pathname()).toBe('/more');
    expect(metrics[0]?.started).toBe(true);
    expect(metrics[0]?.kind).toBe('forward');

    harness.calls[0]?.finish();
    await flushMicrotasks();
    expect(navTransitionAttr()).toBeUndefined();

    app.router().back();
    expect(harness.calls).toHaveLength(2);
    expect(harness.calls[1]?.kindAtStart).toBe('backward');
    expect(navTransitionAttr()).toBe('backward');
    expect(app.pathname()).toBe('/');

    harness.calls[1]?.finish();
    await flushMicrotasks();
    expect(navTransitionAttr()).toBeUndefined();
    app.view.unmount();
  });

  test('keeps tab navigation and query-param updates instant without View Transition', () => {
    harness.install();
    const app = mountRouterApp();

    app.router().push('/search');
    flush();
    expect(app.pathname()).toBe('/search');
    expect(harness.calls).toHaveLength(0);
    expect(navTransitionAttr()).toBeUndefined();

    app.navState().set('chess');
    flush();
    expect(app.navState().value()).toBe('chess');
    expect(harness.calls).toHaveLength(0);
    app.view.unmount();
  });

  test('semantic backward replace transitions backward for deep-link fallback', () => {
    harness.install();
    const app = mountRouterApp({ initialPath: '/more/account' });

    app.router().replace('/more', { transition: 'backward' });
    expect(app.pathname()).toBe('/more');
    expect(harness.calls).toHaveLength(1);
    expect(harness.calls[0]?.kindAtStart).toBe('backward');
    app.view.unmount();
  });
});

describe('view-transition interruption, reduced motion, and resilience', () => {
  test('rapid navigation skips overlapping transitions and preserves latest attribute', async () => {
    harness.install();
    const app = mountRouterApp();

    app.router().push('/more');
    app.router().push('/more/account');
    expect(harness.calls).toHaveLength(2);
    expect(harness.calls[0]?.skipped()).toBe(true);
    expect(harness.calls[1]?.skipped()).toBe(false);
    expect(navTransitionAttr()).toBe('forward');
    expect(app.pathname()).toBe('/more/account');

    await flushMicrotasks();
    expect(navTransitionAttr()).toBe('forward');

    app.router().push('/search');
    flush();
    expect(harness.calls[1]?.skipped()).toBe(true);
    expect(navTransitionAttr()).toBeUndefined();
    expect(app.pathname()).toBe('/search');
    app.view.unmount();
  });

  test('replace navigation interrupts an in-flight transition without starting another', () => {
    harness.install();
    const app = mountRouterApp();

    app.router().push('/more');
    expect(harness.calls).toHaveLength(1);
    expect(harness.calls[0]?.skipped()).toBe(false);

    app.router().replace('/more/account');
    flush();
    expect(app.pathname()).toBe('/more/account');
    expect(harness.calls).toHaveLength(1);
    expect(harness.calls[0]?.skipped()).toBe(true);
    expect(navTransitionAttr()).toBeUndefined();
    app.view.unmount();
  });
});

describe('view-transition reduced motion and fallbacks', () => {
  test('respects reduced-motion preference via attribute and media query', () => {
    harness.install();
    document.documentElement.setAttribute('data-reduced-motion', 'true');
    const app = mountRouterApp();

    app.router().push('/more');
    flush();
    expect(app.pathname()).toBe('/more');
    expect(harness.calls).toHaveLength(0);

    document.documentElement.removeAttribute('data-reduced-motion');
    const originalMatchMedia = globalThis.matchMedia;
    Object.defineProperty(globalThis, 'matchMedia', {
      configurable: true,
      value: () => ({ matches: true }),
    });
    try {
      app.router().push('/more/account');
      flush();
      expect(app.pathname()).toBe('/more/account');
      expect(harness.calls).toHaveLength(0);
    } finally {
      Object.defineProperty(globalThis, 'matchMedia', {
        configurable: true,
        value: originalMatchMedia,
      });
    }
    app.view.unmount();
  });

  test('falls back gracefully when startViewTransition is missing or throws', () => {
    let ran = 0;
    const missing = runViewTransition('forward', () => {
      ran += 1;
    });
    expect(missing.started).toBe(false);
    expect(ran).toBe(1);

    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      value: () => {
        throw new Error('InvalidStateError');
      },
    });
    const failed = runShellTransition(() => {
      ran += 1;
    });
    expect(failed.started).toBe(false);
    expect(ran).toBe(2);
    expect(navTransitionAttr()).toBeUndefined();
  });
});

describe('view-transition scroll preservation and guards', () => {
  test('preserves scroll memory on back navigation and forgets on forward push', () => {
    harness.install();
    screenScrollMemory.remember('/', 420);
    screenScrollMemory.remember('/more', 180);
    const app = mountRouterApp();

    app.router().push('/more');
    expect(screenScrollMemory.recall('/more')).toBe(0);
    expect(screenScrollMemory.recall('/')).toBe(420);

    app.router().back();
    expect(screenScrollMemory.recall('/')).toBe(420);
    app.view.unmount();
  });

  test('does not start a transition when pending-operation guard blocks navigation', () => {
    harness.install();
    const [blocked, setBlocked] = createSignal(true);
    const app = mountRouterApp({ blocked });

    app.router().push('/more');
    expect(app.pathname()).toBe('/');
    expect(harness.calls).toHaveLength(0);

    setBlocked(false);
    flush();
    app.router().push('/more');
    expect(app.pathname()).toBe('/more');
    expect(harness.calls).toHaveLength(1);
    app.view.unmount();
  });
});

describe('modal and sheet directional transitions', () => {
  test('ModalContent applies directional motion classes for bottom sheets, side drawers, and modals', () => {
    const view = render(() => (
      <ThemeProvider>
        <ModalContent edge="bottom" dataSet={{ testId: 'bottom-sheet' }}>
          <span>Bottom</span>
        </ModalContent>
        <ModalContent edge="side" dataSet={{ testId: 'side-drawer' }}>
          <span>Side</span>
        </ModalContent>
        <ModalContent dataSet={{ testId: 'center-modal' }}>
          <span>Modal</span>
        </ModalContent>
      </ThemeProvider>
    ));

    const panels = view.container.querySelectorAll(
      '[data-component="ModalContent"]'
    );
    expect(panels).toHaveLength(3);
    expect(panels[0]?.classList.contains('sheetBottomEnter')).toBe(true);
    expect(panels[1]?.classList.contains('sheetSideEnter')).toBe(true);
    expect(panels[2]?.classList.contains('dialogEnter')).toBe(true);
    view.unmount();
  });
});
