import { expect, test } from 'bun:test';
import {
  AppRouterProvider,
  useLocalSearchParams,
  useNavigationState,
  useRouter,
} from '@pkgs/ui-root-client-ts/app-router';
import { createRouter, memoryHistory } from '@solidjs/router';
import { screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import { renderUi } from './render';

function Screens(): JSX.Element {
  const trail = useNavigationState('trail');
  const place = useNavigationState('place');
  const params = useLocalSearchParams();
  const router = useRouter();
  return (
    <>
      <p class="text">{`trail:${trail.value() ?? '-'}`}</p>
      <p class="text">{`place:${place.value() ?? '-'}`}</p>
      <p class="text">{`other:${params()['other'] ?? '-'}`}</p>
      <p class="text">{`back:${router.canGoBack() ? 'yes' : 'no'}`}</p>
      <button
        class="clickable clickableTint"
        type="button"
        onClick={() => {
          trail.set('pack');
          place.set('grid');
        }}
      >
        open
      </button>
      <button
        class="clickable clickableTint"
        type="button"
        onClick={() => trail.set(undefined)}
      >
        close
      </button>
    </>
  );
}

function mount(path: string) {
  const history = memoryHistory();
  history.set({ value: path });
  const Router = createRouter({
    routes: [{ path: '/space/:id', component: Screens }],
    history,
  });
  renderUi(() => (
    <Router>
      {(p) => <AppRouterProvider>{p.children}</AppRouterProvider>}
    </Router>
  ));
}

// regression: puzzle-pack-screen-lost-on-refresh
test('navigation state written by a screen is in the address, beside what is already there, and a refresh reads it back', async () => {
  const user = userEvent.setup();
  mount('/space/7?other=kept');
  expect(screen.getByText('trail:-')).toBeInTheDocument();
  await user.click(screen.getByText('open'));
  expect(await screen.findByText('trail:pack')).toBeInTheDocument();
  expect(screen.getByText('place:grid')).toBeInTheDocument();
  expect(screen.getByText('other:kept')).toBeInTheDocument();
  expect(screen.getByText('back:no')).toBeInTheDocument();
  await user.click(screen.getByText('close'));
  expect(await screen.findByText('trail:-')).toBeInTheDocument();
  expect(screen.getByText('place:grid')).toBeInTheDocument();
});

test('a refresh onto an address that carries navigation state opens it', () => {
  mount('/space/7?trail=pack&place=grid');
  expect(screen.getByText('trail:pack')).toBeInTheDocument();
  expect(screen.getByText('place:grid')).toBeInTheDocument();
});

test('without a router the navigation state is kept in memory', async () => {
  const user = userEvent.setup();
  function Memory(): JSX.Element {
    const trail = useNavigationState('trail');
    return (
      <>
        <p class="text">{`trail:${trail.value() ?? '-'}`}</p>
        <button
          class="clickable clickableTint"
          type="button"
          onClick={() => trail.set('pack')}
        >
          open
        </button>
      </>
    );
  }
  renderUi(() => <Memory />);
  await user.click(screen.getByText('open'));
  expect(await screen.findByText('trail:pack')).toBeInTheDocument();
});
