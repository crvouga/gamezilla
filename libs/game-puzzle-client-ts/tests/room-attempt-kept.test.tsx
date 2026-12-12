import { afterEach, expect, test } from 'bun:test';
import { useRoomAttemptKept } from '@libs/game-puzzle-client-ts/use-room-attempt-kept';
import type { PuzzlePlayStatus } from '@libs/game-puzzle-shared-ts/play-attr';
import type { GameScreenHistory } from '@libs/spaces-client-ts/game-screen-history';
import {
  SpaceOpenRoomsStoreProvider,
  useSpaceOpenRooms,
} from '@libs/spaces-client-ts/space-open-rooms-store';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { cleanup } from '@solidjs/testing-library';
import { type Accessor, createSignal, flush, Show } from 'solid-js';

afterEach(cleanup);

function renderPuzzleMode(first: PuzzlePlayStatus = 'solving') {
  const [inMode, setInMode] = createSignal(true);
  const [status, setStatus] = createSignal<PuzzlePlayStatus>(first);
  const kept: { current: Accessor<boolean> } = { current: () => false };
  const history: { current: GameScreenHistory | null } = { current: null };
  function Mode() {
    kept.current = useRoomAttemptKept({
      attempt: () => 'attempt-1',
      status,
      playedHere: () => true,
    });
    return <span>{String(kept.current())}</span>;
  }
  function Space() {
    const shared = useSpaceOpenRooms().history;
    history.current = shared;
    shared.visit('', 'game', 'puzzles');
    return (
      <Show when={inMode()}>
        <Mode />
      </Show>
    );
  }
  renderWithI18n(() => (
    <SpaceOpenRoomsStoreProvider>
      <Space />
    </SpaceOpenRoomsStoreProvider>
  ));
  flush();
  const leave = (): void => {
    setInMode(false);
    history.current?.visit('', 'game', 'choices');
    flush();
  };
  const comeBack = (): void => {
    history.current?.visit('', 'game', 'puzzles');
    setInMode(true);
    flush();
  };
  return { kept: () => kept.current(), setStatus, leave, comeBack };
}

test('a puzzle that finishes while the person is in the mode stays shown', () => {
  const mode = renderPuzzleMode();
  mode.setStatus('solved');
  flush();
  expect(mode.kept()).toBe(true);
});

test('a finished puzzle left behind is not resumed on coming back', () => {
  const mode = renderPuzzleMode();
  mode.setStatus('solved');
  flush();
  mode.leave();
  mode.comeBack();
  expect(mode.kept()).toBe(false);
});

test('an unfinished puzzle is still theirs on coming back', () => {
  const mode = renderPuzzleMode();
  mode.leave();
  mode.comeBack();
  expect(mode.kept()).toBe(true);
});

test('a puzzle that ended while the person was away shows how it ended', () => {
  const mode = renderPuzzleMode();
  mode.leave();
  mode.setStatus('revealed');
  mode.comeBack();
  expect(mode.kept()).toBe(true);
});

test('the app reopening on a finished puzzle keeps it until the mode is left', () => {
  const mode = renderPuzzleMode('solved');
  expect(mode.kept()).toBe(true);
  mode.leave();
  mode.comeBack();
  expect(mode.kept()).toBe(false);
});
