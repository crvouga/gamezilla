import { expect, test } from 'bun:test';
import {
  matchedEnding,
  matchedMoment,
} from '@libs/game-matchmaking-client-ts/use-matched-cues';
import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';

const game: MultiplayerGame = {
  id: 'g1',
  white_id: 'alice',
  black_id: 'bob',
  fen: 'fixture:0',
  pgn: '',
  revision: 0,
  turn: 'alice',
  outcome: 'ongoing',
  reason: null,
  time_control: null,
  white_ms: null,
  black_ms: null,
  clock_at_ms: null,
  paused_at_ms: null,
  draw_offer_by: null,
  rematch_offer_by: null,
  rematch_of: null,
  white_rating: null,
  black_rating: null,
  white_rating_diff: null,
  black_rating_diff: null,
  setup_ready: null,
};

const facts = {
  game,
  myId: 'alice',
  lastAction: null,
  simulationPosition: null,
};

const over = (outcome: MultiplayerGame['outcome'], reason: string | null) => ({
  ...game,
  outcome,
  reason,
  turn: '',
});

test.each([
  ['white', 'checkmate', 'white', 'win'],
  ['white', 'checkmate', 'black', 'lose'],
  ['white', 'resignation', 'black', 'resign'],
  ['white', 'resignation', 'white', 'win'],
  ['white', 'timeout', 'black', 'time-expired'],
  ['white', 'timeout', 'white', 'win'],
  ['draw', 'agreement', 'white', 'draw'],
  ['draw', 'agreement', null, 'game-end'],
  ['black', 'checkmate', null, 'game-end'],
  ['aborted', 'abort', 'white', null],
] as const)('%s by %s ends as %s for %s', (outcome, reason, side, expected) => {
  expect(matchedEnding(over(outcome, reason), side)).toBe(expected);
});

test('a game under way has no ending', () => {
  expect(matchedEnding(game, 'white')).toBeNull();
});

test('the turn belongs to the viewer when the game names them', () => {
  expect(matchedMoment(facts).viewerToMove).toBe(true);
  expect(matchedMoment({ ...facts, myId: 'bob' }).viewerToMove).toBe(false);
  expect(matchedMoment({ ...facts, myId: 'carol' }).watching).toBe(true);
  expect(matchedMoment({ ...facts, myId: 'carol' }).viewerToMove).toBeNull();
});

test('a game waiting on private setups is preparing, a finished one is over', () => {
  expect(matchedMoment(facts).phase).toBe('playing');
  expect(
    matchedMoment({ ...facts, game: { ...game, setup_ready: 'white' } }).phase
  ).toBe('preparing');
  expect(
    matchedMoment({ ...facts, game: over('draw', 'agreement') }).phase
  ).toBe('over');
});

test('an offer counts only when the other person made it to a participant', () => {
  const offered = { ...game, draw_offer_by: 'bob', rematch_offer_by: 'bob' };
  const moment = matchedMoment({ ...facts, game: offered });
  expect(moment.drawOffered).toBe(true);
  expect(moment.rematchOffered).toBe(true);
  const own = matchedMoment({ ...facts, myId: 'bob', game: offered });
  expect(own.drawOffered).toBe(false);
  expect(own.rematchOffered).toBe(false);
  const watching = matchedMoment({ ...facts, myId: 'carol', game: offered });
  expect(watching.drawOffered).toBe(false);
});

test('a simulation supplies the position and takes the turns away', () => {
  const moment = matchedMoment({ ...facts, simulationPosition: 'live:3' });
  expect(moment.position).toBe('live:3');
  expect(moment.viewerToMove).toBeNull();
  expect(moment.action).toBeNull();
});
