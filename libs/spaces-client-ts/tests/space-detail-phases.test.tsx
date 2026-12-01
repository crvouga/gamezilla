import { afterEach, expect, test } from 'bun:test';
import { SpaceDetailPhases } from '@libs/spaces-client-ts/space-detail-phases';
import type { SpacePresence } from '@libs/spaces-shared-ts/resolve-space-presence';
import { cleanup, render } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';

afterEach(cleanup);

function mountPhases() {
  const [presence, setPresence] = createSignal<SpacePresence>({
    status: 'loading',
  });
  const view = render(() => (
    <SpaceDetailPhases
      presence={presence()}
      stage={(live) => (
        <div data-testid="stage" data-live={live() ? 'yes' : 'no'}>
          rows
        </div>
      )}
      ended={<div data-testid="ended" />}
      join={<div data-testid="join" />}
    />
  ));
  const show = (next: SpacePresence): void => {
    setPresence(next);
    flush();
  };
  return { view, show };
}

// regression: space-opening-remounts-screen
test('opening a space keeps the same rows on screen while it goes from finding out to being in it', () => {
  const { view, show } = mountPhases();
  const stage = view.getByTestId('stage');
  expect(stage.getAttribute('data-live')).toBe('no');
  show({ status: 'active', role: 'host' });
  expect(view.getByTestId('stage')).toBe(stage);
  expect(stage.getAttribute('data-live')).toBe('yes');
});

test('the join prompt and the ended screen replace the stage only when the viewer is not in the space', () => {
  const { view, show } = mountPhases();
  show({ status: 'join', ended: false, role: null });
  expect(view.queryByTestId('stage')).toBeNull();
  expect(view.queryByTestId('join')).not.toBeNull();
  show({ status: 'join', ended: true, role: null });
  expect(view.queryByTestId('join')).toBeNull();
  expect(view.queryByTestId('ended')).not.toBeNull();
});
