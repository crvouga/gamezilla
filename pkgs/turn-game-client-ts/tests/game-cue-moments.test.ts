import { expect, test } from 'bun:test';
import {
  countdownCue,
  endingArrival,
  type GameCueMoment,
  IDLE_MOMENT,
  lifecycleCues,
  momentCues,
  positionTransition,
} from '@pkgs/turn-game-client-ts/game-cue-moments';
import type { GameCues } from '@pkgs/turn-game-shared-ts/game-cue';

const playing: GameCueMoment = {
  ...IDLE_MOMENT,
  gameId: 'g1',
  phase: 'playing',
  position: 'p0',
  viewerToMove: true,
};

const none = (): GameCues | undefined => undefined;

test('a moment seen alone is silent: nothing changed yet', () => {
  expect(momentCues(playing, playing, none)).toEqual([]);
});

test('a position change the viewer made hands the game their own move', () => {
  const after = {
    ...playing,
    position: 'p1',
    action: 'a',
    viewerToMove: false,
  };
  expect(positionTransition(playing, after)).toEqual({
    before: 'p0',
    after: 'p1',
    action: 'a',
    mover: 'viewer',
  });
});

test("an opponent's move, a watcher's view and a game without turns each name their mover", () => {
  const opponent = { ...playing, viewerToMove: false };
  const watcher = { ...playing, watching: true, viewerToMove: null };
  const solo = { ...playing, viewerToMove: null };
  const after = (before: GameCueMoment) => ({ ...before, position: 'p1' });
  expect(positionTransition(opponent, after(opponent))?.mover).toBe('opponent');
  expect(positionTransition(watcher, after(watcher))?.mover).toBe('watcher');
  expect(positionTransition(solo, after(solo))?.mover).toBe('viewer');
});

test('the cues a game declares for a transition play before the lifecycle cues', () => {
  const cues: GameCues = (transition) =>
    transition.mover === 'opponent' ? ['capture'] : ['move'];
  const before = { ...playing, viewerToMove: false };
  const after = { ...before, position: 'p1', viewerToMove: true };
  expect(momentCues(before, after, () => cues)).toEqual([
    'capture',
    'your-turn',
  ]);
});

test('a board that owns its sound declares no table cues, the framework keeps its own', () => {
  const before = { ...playing, viewerToMove: false };
  const after = { ...before, position: 'p1', viewerToMove: true };
  expect(momentCues(before, after, () => 'board-owned')).toEqual(['your-turn']);
});

test('opening a game part-way, or one that is over, makes no move cue', () => {
  const finished = {
    ...playing,
    phase: 'over' as const,
    ending: 'win' as const,
  };
  expect(positionTransition(IDLE_MOMENT, playing)).toBeNull();
  expect(
    positionTransition(finished, { ...finished, position: 'p1' })
  ).toBeNull();
  expect(lifecycleCues(IDLE_MOMENT, finished)).toEqual([]);
  expect(lifecycleCues(IDLE_MOMENT, playing)).toEqual([]);
});

test('a position change in another game is not a move', () => {
  expect(
    positionTransition(playing, { ...playing, gameId: 'g2', position: 'x' })
  ).toBeNull();
});

test('a game starts when the table has been set, once', () => {
  const preparing = { ...playing, phase: 'preparing' as const };
  expect(lifecycleCues(preparing, preparing)).toEqual([]);
  expect(lifecycleCues(preparing, playing)).toEqual(['game-start']);
  expect(lifecycleCues(playing, playing)).toEqual([]);
});

test('the last seconds of a countdown tick, the final one sounds apart, the rest are silent', () => {
  expect([6, 5, 4, 3, 2, 1, 0].map(countdownCue)).toEqual([
    null,
    'countdown-tick',
    'countdown-tick',
    'countdown-tick',
    'countdown-tick',
    'countdown-final',
    null,
  ]);
});

test('a rematch is a new game that starts after the old one ended', () => {
  const over = { ...playing, phase: 'over' as const, ending: 'draw' as const };
  expect(lifecycleCues(over, { ...playing, gameId: 'g2' })).toEqual([
    'game-start',
  ]);
});

test('the turn reaching the viewer is heard, the viewer passing it is not', () => {
  const waiting = { ...playing, viewerToMove: false };
  expect(lifecycleCues(waiting, playing)).toEqual(['your-turn']);
  expect(lifecycleCues(playing, waiting)).toEqual([]);
  expect(lifecycleCues({ ...waiting, viewerToMove: null }, playing)).toEqual(
    []
  );
});

test.each([
  ['win'],
  ['lose'],
  ['draw'],
  ['resign'],
  ['time-expired'],
  ['game-end'],
] as const)(
  'a game that ends for the viewer in %s sounds that ending once',
  (ending) => {
    const over = { ...playing, phase: 'over' as const, ending };
    expect(lifecycleCues(playing, over)).toEqual([ending]);
    expect(lifecycleCues(over, over)).toEqual([]);
  }
);

test('a game stopped with no result sounds no ending', () => {
  expect(lifecycleCues(playing, { ...playing, phase: 'over' })).toEqual([]);
});

test('an opponent leaving and returning, and a watcher arriving, are heard while the game is under way', () => {
  const away = { ...playing, opponentAway: true };
  expect(lifecycleCues(playing, away)).toEqual(['opponent-left']);
  expect(lifecycleCues(away, playing)).toEqual(['opponent-joined']);
  expect(lifecycleCues(playing, { ...playing, watchers: 1 })).toEqual([
    'spectator-joined',
  ]);
  expect(lifecycleCues({ ...playing, watchers: 1 }, playing)).toEqual([]);
  const over = { ...playing, phase: 'over' as const };
  expect(lifecycleCues(over, { ...over, opponentAway: true })).toEqual([]);
});

test('a draw offer and a rematch offer made to the viewer are heard when they arrive', () => {
  expect(lifecycleCues(playing, { ...playing, drawOffered: true })).toEqual([
    'draw-offer',
  ]);
  expect(
    lifecycleCues(
      { ...playing, drawOffered: true },
      { ...playing, drawOffered: true }
    )
  ).toEqual([]);
  expect(lifecycleCues(playing, { ...playing, rematchOffered: true })).toEqual([
    'rematch',
  ]);
});

test('the move that ends the game is an arrival from the position before it', () => {
  const finished: GameCueMoment = {
    ...playing,
    position: 'p1',
    phase: 'over',
    ending: 'win',
  };
  expect(endingArrival(playing, finished)).toEqual({
    before: 'p0',
    after: 'p1',
  });
});

test('a move that leaves the game on, or an ending without a move, is no arrival', () => {
  expect(endingArrival(playing, { ...playing, position: 'p1' })).toBeNull();
  expect(
    endingArrival(playing, { ...playing, phase: 'over', ending: 'resign' })
  ).toBeNull();
});
