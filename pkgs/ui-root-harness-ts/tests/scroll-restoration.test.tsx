import { describe, expect, test } from 'bun:test';
import {
  AppRouterProvider,
  useRouter,
} from '@pkgs/ui-root-client-ts/app-router';
import { ScreenBodyScrollView } from '@pkgs/ui-root-client-ts/screen-body-scroll-view';
import {
  createScrollMemory,
  type ScrollMemory,
  useScrollMemory,
} from '@pkgs/ui-root-client-ts/scroll';
import { createRouter, memoryHistory } from '@solidjs/router';
import { screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import { renderUi } from './render';

describe('scroll memory', () => {
  test('remembers a position, forgets the top, and bounds the screens it keeps', () => {
    const memory = createScrollMemory(2);
    memory.remember('/a', 120);
    memory.remember('/b', 40);
    memory.remember('/c', 10);
    expect(memory.recall('/a')).toBe(0);
    expect(memory.recall('/b')).toBe(40);
    memory.remember('/b', 0);
    expect(memory.recall('/b')).toBe(0);
    memory.remember('/c', 7);
    memory.forget('/c');
    expect(memory.recall('/c')).toBe(0);
  });
});

function ListScreen(props: { readonly label: string }): JSX.Element {
  const router = useRouter();
  return (
    <>
      <ScreenBodyScrollView dataSet={{ testid: `scroller-${props.label}` }}>
        <p class="text">{props.label}</p>
      </ScreenBodyScrollView>
      <button
        class="clickable clickableTint"
        type="button"
        onClick={() => router.push(props.label === 'home' ? '/detail' : '/')}
      >
        {`open-from-${props.label}`}
      </button>
      <button
        class="clickable clickableTint"
        type="button"
        onClick={() => router.back()}
      >
        {`back-from-${props.label}`}
      </button>
    </>
  );
}

function mountApp(): ScrollMemory {
  let memory: ScrollMemory | undefined;
  function CaptureMemory(props: { children: JSX.Element }): JSX.Element {
    memory = useScrollMemory();
    return <>{props.children}</>;
  }
  const Router = createRouter({
    routes: [
      { path: '/', component: () => <ListScreen label="home" /> },
      { path: '/detail', component: () => <ListScreen label="detail" /> },
    ],
    history: memoryHistory(),
  });
  renderUi(() => (
    <Router>
      {(p) => (
        <AppRouterProvider>
          <CaptureMemory>{p.children}</CaptureMemory>
        </AppRouterProvider>
      )}
    </Router>
  ));
  if (memory === undefined) throw new Error('expected router scroll memory');
  return memory;
}

function scrollTo(testId: string, top: number): HTMLElement {
  const scroller = screen.getByTestId(testId);
  scroller.scrollTop = top;
  scroller.dispatchEvent(new Event('scroll'));
  return scroller;
}

describe('screen scroll restoration', () => {
  test('going back returns a screen to where the person left it, and a fresh push starts at the top', async () => {
    const user = userEvent.setup();
    const memory = mountApp();
    scrollTo('scroller-home', 240);
    expect(memory.recall('/')).toBe(240);

    await user.click(screen.getByText('open-from-home'));
    expect(await screen.findByTestId('scroller-detail')).toBeInTheDocument();
    expect(screen.getByTestId('scroller-detail').scrollTop).toBe(0);

    await user.click(screen.getByText('back-from-detail'));
    const restored = await screen.findByTestId('scroller-home');
    expect(restored.scrollTop).toBe(240);

    await user.click(screen.getByText('open-from-home'));
    await screen.findByTestId('scroller-detail');
    await user.click(screen.getByText('open-from-detail'));
    const fresh = await screen.findByTestId('scroller-home');
    expect(fresh.scrollTop).toBe(0);
    expect(memory.recall('/')).toBe(0);
  });

  test('leaving the top of a screen never stores a position', () => {
    const memory = mountApp();
    scrollTo('scroller-home', 0);
    expect(memory.recall('/')).toBe(0);
  });
});
