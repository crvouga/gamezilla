import { describe, expect, mock, test } from 'bun:test';
import {
  SpaceLauncher,
  type SpaceLauncherAction,
} from '@pkgs/space-ui-client-ts/space-launcher';
import { fireEvent, screen } from '@solidjs/testing-library';
import { renderUi } from './render';
import { GUEST, HOST_ROLE } from './space-test-fixtures';

function hoistedAWatchingGuestSeesOnePlayerIn() {
  renderUi(() => (
    <SpaceLauncher
      role={GUEST}
      hostName="bob"
      present={1}
      games={[
        {
          key: 'chess',
          name: 'Chess',
          motif: 'checkered',
          players: { counts: [2], bots: true },
        },
        {
          key: 'hearts',
          name: 'Hearts',
          motif: 'cards',
          players: { counts: [4], bots: true },
        },
      ]}
    />
  ));
  expect(screen.getByText('1 player + 1 bot')).toBeDefined();
  expect(screen.getByText('1 player + 3 bots')).toBeDefined();
}

function hoistedAGuestSuggestsAGameThatFits() {
  const onSuggest = mock();
  renderUi(() => (
    <SpaceLauncher
      role={GUEST}
      hostName="bob"
      present={2}
      lookingAt="b"
      games={[
        {
          key: 'a',
          name: 'Alpha',
          motif: 'cards',
          players: { counts: [4], bots: true },
        },
        {
          key: 'b',
          name: 'Beta',
          motif: 'trails',
          players: { counts: [2], bots: false },
        },
      ]}
      onSuggest={onSuggest}
    />
  ));
  expect(screen.getByText('bob is choosing a game')).toBeDefined();
  expect(screen.getByText('bob is looking')).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: /Alpha/ }));
  expect(onSuggest).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: /Beta/ }));
  expect(onSuggest).toHaveBeenCalledWith('b');
}

function hoistedTheHostPicksAnyGameMorePeople() {
  const onChoose = mock();
  renderUi(() => (
    <SpaceLauncher
      role={HOST_ROLE}
      hostName="bob"
      present={3}
      games={[
        {
          key: 'duel',
          name: 'Duel',
          motif: 'checkered',
          players: { counts: [2], bots: false },
          testId: 'tile-duel',
        },
        {
          key: 'solo',
          name: 'Alone',
          motif: 'paths',
          players: { counts: [1], bots: false },
        },
        {
          key: 'four',
          name: 'Four',
          motif: 'cards',
          players: { counts: [4], bots: false },
        },
      ]}
      onChoose={onChoose}
    />
  ));
  const duel = screen.getByTestId('tile-duel');
  expect(duel.getAttribute('data-dimmed')).toBe('false');
  expect(duel.textContent).toBe('Duel2 players · 1 watching');
  const four = screen.getByRole('button', { name: /Four/ });
  expect(four.getAttribute('data-dimmed')).toBe('true');
  expect(four.textContent).toBe('FourNeeds 4');
  for (const name of [/Duel/, /Alone/, /Four/]) {
    const tile = screen.getByRole('button', { name });
    expect(tile.getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(tile);
  }
  expect(onChoose.mock.calls).toEqual([['duel'], ['solo'], ['four']]);
}

function hoistedWhereGuestsCannotSuggestTheirTilesOnly() {
  const view = renderUi(() => (
    <SpaceLauncher
      role={GUEST}
      hostName=""
      present={2}
      testIds={{ status: 'status' }}
      games={[
        {
          key: 'b',
          name: 'Beta',
          motif: 'trails',
          players: { counts: [2], bots: false },
        },
      ]}
    />
  ));
  expect(screen.getByTestId('status').textContent).toBe(
    'The host is choosing a game'
  );
  expect(view.container.textContent).not.toMatch(/suggest/i);
  expect(
    screen.getByRole('button', { name: /Beta/ }).getAttribute('aria-disabled')
  ).toBe('true');
}

function hoistedHostSeesQuickAndRecentActionsAndLaunchesThem() {
  const onAction = mock<(action: SpaceLauncherAction) => void>();
  renderUi(() => (
    <SpaceLauncher
      role={HOST_ROLE}
      hostName="bob"
      present={1}
      games={[
        {
          key: 'chess',
          name: 'Chess',
          motif: 'checkered',
          players: { counts: [2], bots: true },
        },
      ]}
      quickActions={[
        {
          key: 'chess:puzzle',
          gameKey: 'chess',
          screen: 'puzzle',
          title: 'Play Chess puzzles',
          caption: 'Rated puzzles',
          motif: 'checkered',
          testId: 'quick-chess-puzzle',
        },
      ]}
      recentActions={[
        {
          key: 'chess:matchmaking',
          gameKey: 'chess',
          screen: 'matchmaking',
          title: 'Chess matchmaking',
          caption: 'Find an opponent',
          motif: 'checkered',
          testId: 'recent-chess-matchmaking',
        },
      ]}
      onAction={onAction}
    />
  ));
  expect(screen.getByText('Quick actions')).toBeDefined();
  expect(screen.getByText('Recent actions')).toBeDefined();
  fireEvent.click(screen.getByTestId('quick-chess-puzzle'));
  fireEvent.click(screen.getByTestId('recent-chess-matchmaking'));
  expect(onAction.mock.calls.map(([call]) => call.key)).toEqual([
    'chess:puzzle',
    'chess:matchmaking',
  ]);
}

function hoistedGuestDoesNotSeeQuickOrRecentActions() {
  renderUi(() => (
    <SpaceLauncher
      role={GUEST}
      hostName="bob"
      present={2}
      games={[
        {
          key: 'chess',
          name: 'Chess',
          motif: 'checkered',
          players: { counts: [2], bots: true },
        },
      ]}
      quickActions={[
        {
          key: 'chess:puzzle',
          gameKey: 'chess',
          screen: 'puzzle',
          title: 'Play Chess puzzles',
          motif: 'checkered',
        },
      ]}
      recentActions={[
        {
          key: 'chess:matchmaking',
          gameKey: 'chess',
          screen: 'matchmaking',
          title: 'Chess matchmaking',
          motif: 'checkered',
        },
      ]}
    />
  ));
  expect(screen.queryByText('Quick actions')).toBeNull();
  expect(screen.queryByText('Recent actions')).toBeNull();
}

describe('SpaceLauncher', () => {
  // regression: space-launcher-singular-human
  test(
    'a watching guest sees one player in the host’s bot-filled games',
    hoistedAWatchingGuestSeesOnePlayerIn
  );

  test(
    'a guest suggests a game that fits; one too few are here for cannot be suggested',
    hoistedAGuestSuggestsAGameThatFits
  );

  test(
    'the host picks any game; more people than seats watch, too few is dimmed',
    hoistedTheHostPicksAnyGameMorePeople
  );

  test(
    'where guests cannot suggest, their tiles only show and nothing offers it',
    hoistedWhereGuestsCannotSuggestTheirTilesOnly
  );

  test(
    'the host sees quick actions and recent actions and clicking them triggers onAction',
    hoistedHostSeesQuickAndRecentActionsAndLaunchesThem
  );

  test(
    'guests do not see host quick actions or recent actions',
    hoistedGuestDoesNotSeeQuickOrRecentActions
  );
});
