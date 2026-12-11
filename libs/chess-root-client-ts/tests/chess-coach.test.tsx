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

describe('the chess coach on a game', () => {
  test('names the mistake, the cost of it and the move that was better', () => {
    const slip = reviewed(SCHOLARS_MATE, 'black')[5];
    expect(slip?.grade).toBe('blunder');
    expect(slip?.comment).toContain('This walks into checkmate next move.');
    expect(slip?.better).not.toBeNull();
    expect(slip?.comment).toContain(String(slip?.better?.label));
  });

  test("tells the viewer when the mistake was the opponent's", () => {
    expect(reviewed(SCHOLARS_MATE, 'white')[5]?.comment).toBe(
      'Your opponent slipped. This walks into checkmate next move.'
    );
    expect(reviewed(SCHOLARS_MATE, null)[5]?.comment).not.toContain('opponent');
  });

  test('speaks of every move, and of the mate as a mate', () => {
    const verdicts = reviewed(SCHOLARS_MATE, 'white');
    expect(verdicts.map((verdict) => verdict.ply)).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(verdicts.filter((verdict) => verdict.comment === '')).toEqual([]);
    expect(verdicts.at(-1)?.comment).toBe('Checkmate! A clean finish.');
  });

  test('can look at the last two moves alone, under their own numbers', () => {
    const verdicts = reviewed(SCHOLARS_MATE, 'white', 5);
    expect(verdicts.map((verdict) => verdict.ply)).toEqual([6, 7]);
    expect(verdicts[0]?.side).toBe('black');
  });
});

describe('the chess coach on a position', () => {
  const beforeMate =
    'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4';

  test('a hint points without giving the move away, then explains it', () => {
    const hint = chessCoach.suggest(beforeMate);
    expect(hint?.action).toBe('h5f7');
    expect(hint?.nudge).toBe("There's a checkmate on the board. Find it!");
    expect(hint?.reason).toContain("I'd play Qxf7#.");
  });

  test('warns of a piece left to be taken, and is quiet when all is well', () => {
    const loose =
      'rnbqkb1r/pppp1ppp/5n2/4p1B1/3PP3/8/PPP2PPP/RN1QKBNR w KQkq - 0 3';
    expect(chessCoach.warn(loose)).toBeNull();
    expect(chessCoach.warn('4k3/8/8/8/3r4/8/8/K2N4 w - - 0 1')).toContain(
      'your knight on d1'
    );
  });

  test('has nothing to suggest once the game is over', () => {
    expect(
      chessCoach.suggest(
        'r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4'
      )
    ).toBeNull();
  });
});
