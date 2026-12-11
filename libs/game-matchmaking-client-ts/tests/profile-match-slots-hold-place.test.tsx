import { afterEach, expect, test } from 'bun:test';
import { createMultiplayerLinkClient } from '@libs/game-matchmaking-client-ts/multiplayer-link-client';
import { useProfileScreenSlots } from '@libs/profile-client-ts/profile-screen-slots';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { cleanup, within } from '@solidjs/testing-library';
import { flush } from 'solid-js';

afterEach(cleanup);

function SlotsUnderTest() {
  const slots = useProfileScreenSlots();
  return (
    <div data-waits-in-order>
      {slots.matchActivity?.()}
      {slots.leaderboard?.()}
    </div>
  );
}

// regression: layout-shift-profile-match-slots-pop-in
test('the profile match sections hold their place while their code and rules download', () => {
  const rulesNeverArrive = (): Promise<TurnGames> =>
    new Promise<TurnGames>(() => undefined);
  const client = createMultiplayerLinkClient(rulesNeverArrive);
  const { container } = renderWithI18n(() =>
    client.chrome?.({
      get children() {
        return <SlotsUnderTest />;
      },
    })
  );
  flush();
  const view = within(container);
  expect(view.getByText('Match stats')).toBeDefined();
  expect(view.getByText('Recent match activity')).toBeDefined();
  expect(view.getByTestId('profile-match-leaderboard')).toBeDefined();
});
