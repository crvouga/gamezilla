import { describe, expect, mock, test } from 'bun:test';
import {
  SpaceActionBar,
  SpaceInGameTemplate,
} from '@pkgs/space-ui-client-ts/space-in-game-template';
import { SpacePeopleRow } from '@pkgs/space-ui-client-ts/space-people-row';
import type {
  SpaceGame,
  SpaceGamePlay,
} from '@pkgs/space-ui-client-ts/space-types';
import { fireEvent, screen, within } from '@solidjs/testing-library';
import { renderUi } from './render';
import { action, GUEST, ME, OTHER, people } from './space-test-fixtures';

function hoistedEachCellSaysItsBadgesInWords() {
  const onPerson = mock();
  renderUi(() => (
    <SpacePeopleRow
      people={people}
      phase="settingUp"
      onPerson={onPerson}
      onInvite={() => {}}
    />
  ));
  const you = screen.getByRole('button', {
    name: 'You, Guest, Not ready, Muted',
  });
  expect(you.getAttribute('aria-haspopup')).toBe('menu');
  fireEvent.click(you);
  expect(onPerson).toHaveBeenCalledWith('me', expect.any(HTMLElement));
  expect(
    screen.getByRole('button', { name: 'bob, Host, Setting up' })
  ).toBeDefined();
  expect(screen.getByRole('button', { name: 'Invite' })).toBeDefined();
  const host = document.querySelector(
    '[data-person="bob"] [data-component="Avatar"]'
  );
  expect(host?.getAttribute('data-accent-ring')).toBe('true');
}

function hoistedInGamePlayerRingsTheTurnBadge() {
  renderUi(() => (
    <SpacePeopleRow
      people={people}
      phase="inGame"
      seat={(person) =>
        person.id === 'bob'
          ? { color: 'player1', turn: true, data: { value: '10:00' } }
          : { color: 'player2' }
      }
      onPerson={() => {}}
      onInvite={() => {}}
    />
  ));
  expect(screen.queryByRole('button', { name: 'Invite' })).toBeNull();
  const bob = document.querySelector('[data-person="bob"]');
  expect(bob?.getAttribute('data-status')).toBe('turn');
  expect(
    bob
      ?.querySelector('[data-component="Avatar"]')
      ?.getAttribute('data-seat-color')
  ).toBe('player1');
  expect(bob?.textContent).toContain('10:00');
}

function hoistedOneToThreeActionsOrOneWaiting() {
  const first = renderUi(() => (
    <SpaceActionBar
      actions={[action('a'), action('b'), action('c'), action('d')]}
    />
  ));
  expect(
    document.querySelectorAll('[data-component="SpaceActionBar"] button')
  ).toHaveLength(3);
  first.unmount();
  renderUi(() => <SpaceActionBar actions={[]} waiting="bob is thinking" />);
  const actions = screen.getByRole('group', { name: 'Game actions' });
  expect(within(actions).getByRole('status')).toHaveTextContent(
    'bob is thinking'
  );
}

function hoistedFillsTheStageWithTheGameStatus() {
  renderUi(() => (
    <SpaceInGameTemplate
      game={GAME}
      role={GUEST}
      people={[ME, OTHER]}
      spaceName="bob's space"
      onBack={() => {}}
      onLeave={() => {}}
      onMembers={() => {}}
      onMinimize={() => {}}
      onPersonAction={() => {}}
    />
  ));
  expect(screen.getByRole('heading', { name: 'Your move' })).toBeDefined();
  expect(screen.getByTestId('board')).toBeDefined();
  expect(
    screen.getByRole('button', { name: 'resign' }).getAttribute('data-face')
  ).toBe('danger-outline');
  expect(
    screen.getByRole('button', { name: 'play' }).getAttribute('data-face')
  ).toBe('primary');
  expect(screen.queryByRole('button', { name: 'Invite' })).toBeNull();
}

describe('SpacePeopleRow', () => {
  test(
    'each cell says its badges in words and opens its menu',
    hoistedEachCellSaysItsBadgesInWords
  );

  test(
    'in game: player rings, the turn badge, no Invite',
    hoistedInGamePlayerRingsTheTurnBadge
  );
});

describe('SpaceActionBar', () => {
  // regression: space-waiting-status-with-page-announcer
  test(
    'one to three actions, or one waiting line',
    hoistedOneToThreeActionsOrOneWaiting
  );
});

const GAME: SpaceGame & { play: SpaceGamePlay } = {
  key: 'g',
  name: 'Any Game',
  motif: 'trails',
  tagline: 'Any line',
  players: { counts: [2], bots: false },
  setup: { settings: [] },
  play: {
    status: 'Your move',
    board: <div data-testid="board" />,
    actions: [
      action('resign', 'destructive'),
      action('play', undefined, 'primary'),
    ],
  },
};

describe('SpaceInGameTemplate', () => {
  test(
    'fills the stage with the game: status, board, action bar',
    hoistedFillsTheStageWithTheGameStatus
  );
});
