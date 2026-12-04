import { expect, test } from 'bun:test';
import {
  createPlayedAction,
  useContentAttemptCues,
} from '@libs/game-puzzle-client-ts/use-content-attempt-cues';
import { GameCuePortProvider } from '@pkgs/turn-game-client-ts/game-cue-port';
import type { GameCue, GameCues } from '@pkgs/turn-game-shared-ts/game-cue';
import { render } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';

type Shown = Parameters<typeof useContentAttemptCues>[0]['shown'];

const opened = {
  attemptId: 'a1',
  definition: 'd1',
  read: true,
  state: 's0',
  complete: false,
} as const;

function attempt(cues: GameCues | undefined) {
  const heard: GameCue[] = [];
  const played = createPlayedAction();
  const [shown, setShown] = createSignal<ReturnType<Shown>>(opened);
  function Probe(): JSX.Element {
    useContentAttemptCues({ shown, played, cues });
    return null;
  }
  render(() => (
    <GameCuePortProvider port={{ play: (cue) => heard.push(cue) }}>
      <Probe />
    </GameCuePortProvider>
  ));
  return {
    heard,
    played,
    show: (next: Partial<ReturnType<Shown>>) => {
      setShown({ ...shown(), ...next });
      flush();
    },
  };
}

test('an action the person played sounds the cues the game declares for it', () => {
  const probe = attempt(({ action, mover }) =>
    action === 'push' && mover === 'viewer' ? ['push'] : ['move']
  );
  probe.played.note('push');
  probe.show({ state: 's1' });
  expect(probe.heard).toEqual(['push']);
});

test('the cues of a played action are given the definition of the puzzle', () => {
  const probe = attempt(({ definition }) =>
    definition === 'd1' ? ['crate-home'] : []
  );
  probe.played.note('push');
  probe.show({ state: 's1' });
  expect(probe.heard).toEqual(['crate-home']);
});

test('a position change nobody played, such as a restart, sounds nothing', () => {
  const probe = attempt(() => ['move']);
  probe.show({ state: 's1' });
  probe.show({ state: 's0' });
  expect(probe.heard).toEqual([]);
});

test('finishing an attempt sounds it solved once, after the move that finished it', () => {
  const probe = attempt(() => ['crate-home']);
  probe.played.note('push');
  probe.show({ state: 's1', complete: true });
  probe.show({ state: 's1', complete: true });
  expect(probe.heard).toEqual(['crate-home', 'puzzle-solved']);
});

test('opening an attempt, or one already solved, is silent', () => {
  const probe = attempt(() => ['move']);
  probe.show({ read: false, state: undefined });
  probe.show({ read: true, state: 's9', complete: true });
  expect(probe.heard).toEqual([]);
});

test('a game whose cues are not declared as a function is heard only when it is solved', () => {
  const probe = attempt('board-owned');
  probe.show({ state: 's1' });
  probe.show({ state: 's2', complete: true });
  expect(probe.heard).toEqual(['puzzle-solved']);
});

test('finishing the last puzzle of a pack plays pack-completed instead of puzzle-solved', () => {
  const probe = attempt(() => ['pair-connected']);
  probe.played.note('connect');
  probe.show({ state: 's1', complete: true, packComplete: true });
  expect(probe.heard).toEqual(['pair-connected', 'pack-completed']);
});
