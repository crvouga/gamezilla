import { describe, expect, mock, test } from 'bun:test';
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
import { createRouter, memoryHistory } from '@solidjs/router';
import { render } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';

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
        <AppRouterProvider>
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

test('push, replace, query updates, and back bypass browser view transitions', () => {
  const start = mock(() => undefined);
  Object.defineProperty(document, 'startViewTransition', {
    configurable: true,
    value: start,
  });
  const app = mountRouterApp();
  try {
    app.router().push('/more');
    flush();
    expect(app.pathname()).toBe('/more');
    app.router().replace('/more/account');
    flush();
    expect(app.pathname()).toBe('/more/account');
    app.navState().set('chess');
    flush();
    expect(app.navState().value()).toBe('chess');
    app.router().back();
    flush();
    expect(app.pathname()).toBe('/');
    expect(start).not.toHaveBeenCalled();
  } finally {
    app.view.unmount();
    Reflect.deleteProperty(document, 'startViewTransition');
  }
});

describe('navigation scroll preservation and guards', () => {
  test('preserves scroll memory on back navigation and forgets on forward push', () => {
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
    const [blocked, setBlocked] = createSignal(true);
    const app = mountRouterApp({ blocked });

    app.router().push('/more');
    expect(app.pathname()).toBe('/');

    setBlocked(false);
    flush();
    app.router().push('/more');
    flush();
    expect(app.pathname()).toBe('/more');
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
