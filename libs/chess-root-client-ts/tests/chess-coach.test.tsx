import { describe, expect, test } from 'bun:test';
import { chessTurnGame } from '@libs/chess-game-shared-ts/chess-game';
import { i18n } from '@lingui/core';
import type { MoveVerdict } from '@pkgs/turn-game-shared-ts/game-coach';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { chessCoach } from '../src/chess-coach';

i18n.loadAndActivate({ locale: 'en', messages: {} });

const SCHOLARS_MATE = ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'];

function reviewed(
  actions: readonly string[],
  viewer: GameSide | null,
  from = 0
): MoveVerdict[] {
  const { rules } = chessTurnGame;
  const reviewer = chessCoach.review({
    moves: rules.moves(rules.initial(), '', actions),
    viewer,
    from,
  });
  const verdicts: MoveVerdict[] = [];
  for (let left = reviewer.total; left > 0; left -= 1) {
    const verdict = reviewer.next();
    if (verdict !== null) verdicts.push(verdict);
  }
  return verdicts;
}

const LIVE_WORDS = 100;
const REVIEW_WORDS = 130;

describe('the chess coach on a game', () => {
  test('names the mistake, the cost of it and the move that was better', () => {
    const slip = reviewed(SCHOLARS_MATE, 'black')[5];
    expect(slip?.grade).toBe('blunder');
    expect(slip?.mood).toBe('alarmed');
    expect(slip?.message).toContain('This walks into checkmate next move.');
    expect(slip?.better).not.toBeNull();
    expect(slip?.message).toContain(String(slip?.better?.label));
  });

  test("sees a chance in the opponent's mistake, and names no side to a watcher", () => {
    const slip = reviewed(SCHOLARS_MATE, 'white')[5];
    expect(slip?.mood).toBe('surprised');
    expect(slip?.message).toBe(
      "This walks into checkmate next move. That's your chance."
    );
    expect(reviewed(SCHOLARS_MATE, null)[5]?.message).not.toContain('your');
  });

  test('speaks of every move, never twice the same, and of the mate as a mate', () => {
    const verdicts = reviewed(SCHOLARS_MATE, 'white');
    expect(verdicts.map((verdict) => verdict.ply)).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ]);
    const words = verdicts.map((verdict) => verdict.message);
    expect(words).not.toContain('');
    expect(new Set(words).size).toBe(words.length);
    for (const said of words)
      expect(said.length).toBeLessThanOrEqual(REVIEW_WORDS);
    expect(words.at(-1)).toBe('Checkmate. A clean finish.');
  });

  test('can look at the last two moves alone, under their own numbers', () => {
    const verdicts = reviewed(SCHOLARS_MATE, 'white', 5);
    expect(verdicts.map((verdict) => verdict.ply)).toEqual([6, 7]);
    expect(verdicts[0]?.side).toBe('black');
  });
});

describe('what is worth saying during a game', () => {
  test('a slip is a critique, and the same slip by the bot is a chance', () => {
    const own = reviewed(SCHOLARS_MATE, 'black')[5]?.remarks[0];
    expect(own).toMatchObject({ tone: 'critique', mood: 'alarmed' });
    const theirs = reviewed(SCHOLARS_MATE, 'white')[5]?.remarks[0];
    expect(theirs).toMatchObject({ tone: 'guide', topic: 'gift mate' });
  });

  test('an everyday move is worth no words', () => {
    const quiet = reviewed(['e2e4', 'e7e5', 'd2d3'], 'white');
    expect(quiet.at(-1)?.remarks).toEqual([]);
  });

  test('every line fits the bubble', () => {
    const { rules } = chessTurnGame;
    const positions = rules
      .moves(rules.initial(), '', SCHOLARS_MATE)
      .map((move) => move.before);
    const said = [
      chessCoach.greet({}),
      ...reviewed(SCHOLARS_MATE, 'white').flatMap(({ remarks }) => remarks),
      ...reviewed(SCHOLARS_MATE, 'black').flatMap(({ remarks }) => remarks),
      ...positions.flatMap((position) => [
        ...chessCoach.watch(position),
        chessCoach.outlook(position, 'white'),
        chessCoach.outlook(position, 'black'),
      ]),
    ].flatMap(({ lines, repeatLines }) => [...lines, ...(repeatLines ?? [])]);
    expect(said.length).toBeGreaterThan(20);
    for (const line of said)
      expect(line.length).toBeLessThanOrEqual(LIVE_WORDS);
  });

  test('greets a habit from the last game by name', () => {
    const [plain] = chessCoach.greet({}).lines;
    const reminded = chessCoach.greet({ 'slip loose piece': 2 }).lines[0];
    expect(reminded).toContain('unguarded last time');
    expect(reminded).not.toBe(plain);
  });
});

describe('the chess coach on a finished game', () => {
  const story = (viewer: GameSide, outcome: 'won' | 'lost') =>
    chessCoach.recap({
      id: 'game',
      viewer,
      outcome,
      verdicts: reviewed(SCHOLARS_MATE, viewer),
    });

  test('tells the loser where it turned and what to try', () => {
    const { message, mood } = story('black', 'lost');
    expect(mood).toBe('kind');
    expect(message).toContain('It turned on move 3, with Nf6.');
    expect(message).toContain('Next time: keep an escape square');
  });

  test('is glad for the winner', () => {
    const { message, mood } = story('white', 'won');
    expect(['pleased', 'delighted']).toContain(mood);
    expect(message).not.toContain('Next time: keep an escape square');
  });
});

describe('the chess coach on a position', () => {
  const beforeMate =
    'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';

  test('a hint starts with the idea, then the piece, then the move', () => {
    const hint = chessCoach.suggest(beforeMate);
    expect(hint?.action).toBe('h5f7');
    expect(hint?.steps).toEqual([
      "There's a checkmate on the board. Find it!",
      'Look at your queen on h5.',
      "Try Qxf7#. It's checkmate.",
    ]);
  });

  test('warns of a piece left to be taken, and is quiet when all is well', () => {
    const loose =
      'rnbqkb1r/pppp1ppp/5n2/4p1B1/3PP3/8/PPP2PPP/RN1QKBNR w KQkq - 0 3';
    expect(chessCoach.watch(loose)).toEqual([]);
    expect(
      chessCoach.watch('4k3/8/8/8/3r4/8/8/K2N4 w - - 0 1')[0]?.lines[0]
    ).toContain('Your knight on d1');
  });

  test('has nothing to suggest once the game is over', () => {
    expect(
      chessCoach.suggest(
        'r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4'
      )
    ).toBeNull();
  });
});
