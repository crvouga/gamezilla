import { afterEach, expect, test } from 'bun:test';
import { SpaceDetailPhases } from '@libs/spaces-client-ts/space-detail-phases';
import type { SpacePresence } from '@libs/spaces-shared-ts/resolve-space-presence';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import { cleanup, render } from '@solidjs/testing-library';
import fc from 'fast-check';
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
      stopped={<div data-testid="stopped" />}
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

test('the join prompt and the stopped screen replace the stage only when the viewer is not in the space', () => {
  const { view, show } = mountPhases();
  show({ status: 'join', stopped: false, role: null });
  expect(view.queryByTestId('stage')).toBeNull();
  expect(view.queryByTestId('join')).not.toBeNull();
  show({ status: 'join', stopped: true, role: null });
  expect(view.queryByTestId('join')).toBeNull();
  expect(view.queryByTestId('stopped')).not.toBeNull();
});

const presences: fc.Arbitrary<SpacePresence> = fc.oneof(
  fc.constant<SpacePresence>({ status: 'loading' }),
  fc.constant<SpacePresence>({ status: 'active', role: 'host' }),
  fc.constant<SpacePresence>({ status: 'active', role: 'guest' }),
  fc.constant<SpacePresence>({ status: 'join', stopped: false, role: null }),
  fc.constant<SpacePresence>({ status: 'join', stopped: true, role: null })
);

test('whatever order presence changes in, the stage is one set of rows for as long as the viewer is not on the join or stopped screen', async () => {
  await assertProperty(
    'the stage node survives every run of loading and active presence',
    fc.property(
      fc.array(presences, { minLength: 1, maxLength: 12 }),
      (steps) => {
        const { view, show } = mountPhases();
        try {
          let held: HTMLElement | null = null;
          for (const step of steps) {
            show(step);
            const stage = view.queryByTestId('stage');
            if (step.status === 'join') {
              expect(stage).toBeNull();
              held = null;
              continue;
            }
            expect(stage).not.toBeNull();
            expect(stage?.getAttribute('data-live')).toBe(
              step.status === 'active' ? 'yes' : 'no'
            );
            if (held !== null) expect(stage).toBe(held);
            held = stage;
          }
        } finally {
          cleanup();
        }
      }
    )
  );
});
