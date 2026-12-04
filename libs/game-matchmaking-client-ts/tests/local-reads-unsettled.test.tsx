import { afterEach, expect, test } from 'bun:test';
import { ModerationProvider } from '@libs/moderation-client-ts/moderation-context';
import { shippedModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { TurnGamesProvider } from '@pkgs/turn-game-client-ts/turn-games-context';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { IdProvider } from '@pkgs/uuid-client-ts/solid';
import { cleanup } from '@solidjs/testing-library';
import { useMultiplayerHand } from '../src/use-multiplayer-hand';
import { useMultiplayerPrivateSetup } from '../src/use-multiplayer-private-setup';
import { useShownName } from '../src/use-shown-name';
import { slowLocalEngine } from './slow-local-engine';

afterEach(cleanup);

test('a shown name is empty until the profile read answers, never the Player fallback', () => {
  const local = slowLocalEngine(() => [
    { id: 'bob', username: 'bob_atlas', deleted_at: null },
  ]);
  let name: () => string = () => {
    throw new Error('Not mounted');
  };
  const Probe = () => {
    name = useShownName(() => 'bob');
    return null;
  };
  renderWithI18n(() => (
    <ModerationProvider rules={shippedModerationRules()}>
      <local.Provider>
        <Probe />
      </local.Provider>
    </ModerationProvider>
  ));
  expect(name()).toBe('');
  local.answer();
  expect(name()).toBe('bob_atlas');
});

test('a private hand is loading and unknown until the hand read answers', () => {
  const local = slowLocalEngine(() => [{ hand: 'stone,paper' }]);
  let read: ReturnType<typeof useMultiplayerHand> | undefined;
  const Probe = () => {
    read = useMultiplayerHand(
      () => null,
      () => 'alice'
    );
    return null;
  };
  renderWithI18n(() => (
    <local.Provider>
      <Probe />
    </local.Provider>
  ));
  expect(read?.isLoading()).toBe(true);
  expect(read?.hand()).toBeNull();
  local.answer();
  expect(read?.isLoading()).toBe(false);
  expect(read?.hand()).toBe('stone,paper');
});

test('a private setup is loading, unknown and not choosable until the setup read answers', () => {
  const local = slowLocalEngine(() => [{ setup: 'back-rank' }]);
  let read: ReturnType<typeof useMultiplayerPrivateSetup> | undefined;
  const Probe = () => {
    read = useMultiplayerPrivateSetup(
      () => null,
      () => 'alice'
    );
    return null;
  };
  renderWithI18n(() => (
    <TurnGamesProvider rules={createTurnGames([])} presentations={[]}>
      <IdProvider createId={() => 'id'} random={() => 0.5}>
        <local.Provider>
          <Probe />
        </local.Provider>
      </IdProvider>
    </TurnGamesProvider>
  ));
  expect(read?.isLoading()).toBe(true);
  expect(read?.own()).toBeNull();
  local.answer();
  expect(read?.isLoading()).toBe(false);
  expect(read?.own()).toBe('back-rank');
});
