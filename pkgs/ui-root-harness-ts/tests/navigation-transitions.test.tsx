import { afterEach, describe, expect, test } from 'bun:test';
import {
  AppRouterProvider,
  type NavigationTransitionEvent,
  usePathname,
  useRouter,
} from '@pkgs/ui-root-client-ts/app-router';
import { interruptActiveViewTransition } from '@pkgs/ui-root-client-ts/view-transition';
import { createRouter, memoryHistory, useNavigate } from '@solidjs/router';
import { render } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { flush } from 'solid-js';

type RecordedTransition = {
  readonly direction: string | undefined;
  readonly skipped: { value: boolean };
  readonly finish: () => void;
};

function installMockViewTransition(): {
  readonly calls: RecordedTransition[];
  readonly restore: () => void;
} {
  const calls: RecordedTransition[] = [];
  const original = Object.getOwnPropertyDescriptor(
    document,
    'startViewTransition'
  );
  Object.defineProperty(document, 'startViewTransition', {
    configurable: true,
    value: (update: () => void) => {
      const direction = document.documentElement.dataset['navTransition'];
      const skipped = { value: false };
      let resolveFinished!: () => void;
      const finished = new Promise<void>((resolve) => {
        resolveFinished = resolve;
      });
      calls.push({ direction, skipped, finish: resolveFinished });
      update();
      return {
        finished,
        skipTransition: () => {
          skipped.value = true;
          resolveFinished();
        },
      };
    },
  });
  return {
    calls,
    restore: () => {
      interruptActiveViewTransition();
      if (original === undefined) {
        Reflect.deleteProperty(document, 'startViewTransition');
      } else {
        Object.defineProperty(document, 'startViewTransition', original);
      }
    },
  };
}

function mountRoutedApp(options?: {
  readonly initialPath?: string;
  readonly tabPaths?: ReadonlySet<string>;
  readonly onNavigationTransition?: (event: NavigationTransitionEvent) => void;
}) {
  const history = memoryHistory();
  if (options?.initialPath !== undefined && options.initialPath !== '/') {
    history.set({ value: options.initialPath, replace: true });
  }
  const Router = createRouter({
    history: {
      get: history.get,
      set: history.set,
      init: history.listen,
      utils: { go: history.go },
    },
    routes: [
      { path: '/', component: () => <div>Home Tab</div> },
      { path: '/games', component: () => <div>Games Tab</div> },
      { path: '/more', component: () => <div>More Screen</div> },
      { path: '/settings', component: () => <div>Settings Screen</div> },
    ],
  });
  let routerApi!: ReturnType<typeof useRouter>;
  let currentPath!: ReturnType<typeof usePathname>;
  function Capture(): JSX.Element {
    routerApi = useRouter();
    currentPath = usePathname();
    return null;
  }
  const view = render(() => (
    <Router>
      {(route) => (
        <AppRouterProvider
          tabPaths={options?.tabPaths}
          onNavigationTransition={options?.onNavigationTransition}
        >
          <Capture />
          {route.children}
        </AppRouterProvider>
      )}
    </Router>
  ));
  return {
    history,
    get router() {
      return routerApi;
    },
    get pathname() {
      return currentPath();
    },
    unmount: view.unmount,
  };
}

afterEach(() => {
  interruptActiveViewTransition();
  delete document.documentElement.dataset['reducedMotion'];
  delete document.documentElement.dataset['navTransition'];
});

describe('native iOS-style navigation transitions', () => {
  test('forward push and backward pop trigger directional view transitions and clean up', async () => {
    const mock = installMockViewTransition();
    const events: NavigationTransitionEvent[] = [];
    const app = mountRoutedApp({
      tabPaths: new Set(['/', '/games']),
      onNavigationTransition: (event) => events.push(event),
    });
    try {
      app.router.push('/more');
      flush();
      expect(app.pathname).toBe('/more');
      expect(mock.calls).toHaveLength(1);
      expect(mock.calls[0]?.direction).toBe('forward');
      expect(document.documentElement.dataset['navTransition']).toBe('forward');
      expect(events[0]?.direction).toBe('forward');
      expect(events[0]?.targetPath).toBe('/more');

      mock.calls[0]?.finish();
      await Promise.resolve();
      await Promise.resolve();
      expect(document.documentElement.dataset['navTransition']).toBeUndefined();

      app.router.back();
      flush();
      expect(app.pathname).toBe('/');
      expect(mock.calls).toHaveLength(2);
      expect(mock.calls[1]?.direction).toBe('back');
      expect(events[1]?.direction).toBe('back');
    } finally {
      app.unmount();
      mock.restore();
    }
  });

  test('tab-to-tab navigation is completely instant and never triggers a view transition', () => {
    const mock = installMockViewTransition();
    const app = mountRoutedApp({
      tabPaths: new Set(['/', '/games']),
    });
    try {
      app.router.push('/games');
      flush();
      expect(app.pathname).toBe('/games');
      expect(mock.calls).toHaveLength(0);

      app.router.back();
      flush();
      expect(app.pathname).toBe('/');
      expect(mock.calls).toHaveLength(0);
    } finally {
      app.unmount();
      mock.restore();
    }
  });

  test('replace navigation never triggers a view transition and interrupts active ones', () => {
    const mock = installMockViewTransition();
    const app = mountRoutedApp({
      tabPaths: new Set(['/', '/games']),
    });
    try {
      app.router.push('/more');
      flush();
      expect(mock.calls).toHaveLength(1);
      expect(mock.calls[0]?.skipped.value).toBe(false);

      app.router.replace('/settings');
      flush();
      expect(app.pathname).toBe('/settings');
      expect(mock.calls).toHaveLength(1);
      expect(mock.calls[0]?.skipped.value).toBe(true);
      expect(document.documentElement.dataset['navTransition']).toBeUndefined();
    } finally {
      app.unmount();
      mock.restore();
    }
  });

  test('rapid navigation interrupts in-flight transitions without blocking', () => {
    const mock = installMockViewTransition();
    const app = mountRoutedApp({
      tabPaths: new Set(['/', '/games']),
    });
    try {
      app.router.push('/more');
      flush();
      expect(mock.calls).toHaveLength(1);
      expect(mock.calls[0]?.skipped.value).toBe(false);

      app.router.push('/settings');
      flush();
      expect(app.pathname).toBe('/settings');
      expect(mock.calls).toHaveLength(2);
      expect(mock.calls[0]?.skipped.value).toBe(true);
      expect(mock.calls[1]?.direction).toBe('forward');
      expect(document.documentElement.dataset['navTransition']).toBe('forward');
    } finally {
      app.unmount();
      mock.restore();
    }
  });

  test('browser history traversal (back and forward) triggers matching transitions', async () => {
    const mock = installMockViewTransition();
    const history = memoryHistory();
    const Router = createRouter({
      history: {
        get: history.get,
        set: history.set,
        init: history.listen,
        utils: { go: history.go },
      },
      routes: [
        { path: '/', component: () => <div>Home Tab</div> },
        { path: '/games', component: () => <div>Games Tab</div> },
        { path: '/more', component: () => <div>More Screen</div> },
      ],
    });
    let routerApi!: ReturnType<typeof useRouter>;
    let currentPath!: ReturnType<typeof usePathname>;
    let rawNavigate!: ReturnType<typeof useNavigate>;
    function Capture(): JSX.Element {
      routerApi = useRouter();
      currentPath = usePathname();
      rawNavigate = useNavigate();
      return null;
    }
    const view = render(() => (
      <Router>
        {(route) => (
          <AppRouterProvider tabPaths={new Set(['/', '/games'])}>
            <Capture />
            {route.children}
          </AppRouterProvider>
        )}
      </Router>
    ));
    try {
      routerApi.push('/more');
      flush();
      expect(currentPath()).toBe('/more');
      expect(mock.calls).toHaveLength(1);
      mock.calls[0]?.finish();

      rawNavigate(-1);
      flush();
      expect(currentPath()).toBe('/');
      expect(mock.calls).toHaveLength(1);

      routerApi.push('/settings');
      flush();
      expect(currentPath()).toBe('/settings');
      expect(mock.calls).toHaveLength(2);
      expect(mock.calls[1]?.direction).toBe('forward');
      mock.calls[1]?.finish();

      routerApi.back();
      flush();
      expect(currentPath()).toBe('/');
      expect(mock.calls).toHaveLength(3);
      expect(mock.calls[2]?.direction).toBe('back');
    } finally {
      view.unmount();
      mock.restore();
    }
  });

  test('falls back to instant navigation when View Transition API is unsupported', () => {
    const original = Object.getOwnPropertyDescriptor(
      document,
      'startViewTransition'
    );
    Reflect.deleteProperty(document, 'startViewTransition');
    const app = mountRoutedApp({
      tabPaths: new Set(['/', '/games']),
    });
    try {
      app.router.push('/more');
      flush();
      expect(app.pathname).toBe('/more');
      expect(document.documentElement.dataset['navTransition']).toBeUndefined();

      app.router.back();
      flush();
      expect(app.pathname).toBe('/');
    } finally {
      app.unmount();
      if (original !== undefined) {
        Object.defineProperty(document, 'startViewTransition', original);
      }
    }
  });

  test('respects reduced motion by skipping view transitions', () => {
    const mock = installMockViewTransition();
    document.documentElement.dataset['reducedMotion'] = 'true';
    const app = mountRoutedApp({
      tabPaths: new Set(['/', '/games']),
    });
    try {
      app.router.push('/more');
      flush();
      expect(app.pathname).toBe('/more');
      expect(mock.calls).toHaveLength(0);
    } finally {
      app.unmount();
      mock.restore();
    }
  });
});
