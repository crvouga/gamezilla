import { expect, test } from 'bun:test';
import { judgePuzzleAction } from '@libs/game-puzzle-shared-ts/puzzle-judge';
import { present } from '../../present-value';
import { forEveryTurnGame } from '../game-suite';
import { puzzleCase } from './puzzle-room';

forEveryTurnGame(import.meta.path, (game) => {
  const c = puzzleCase(game);
  // regression: puzzle-stored-mate-continues
  test('a rules win ends play even when the matching stored move has another reply', () => {
    expect(c.known.length).toBeGreaterThan(0);
    for (const fixture of c.known) {
      const idx = fixture.record.line.length - 1;
      const action = present(
        fixture.record.line[idx],
        'fixture.record.line[idx]'
      );
      const position = present(c.trail(fixture)[idx], 'c.trail(fixture)[idx]');
      const played = c.rules.play(position, action, '', []);
      expect(played).not.toBeNull();
      const wins = present(played, 'played').winner === fixture.solverSide;
      const continued = [...fixture.record.line, 'unreachable-reply'];
      const judgement = judgePuzzleAction({
        game: c.puzzleGame,
        position,
        line: continued,
        idx,
        solverSide: fixture.solverSide,
        action,
      });
      expect(judgement).toMatchObject({
        kind: 'correct',
        via: wins ? 'win' : 'line',
        ends: wins,
        line: wins ? fixture.record.line : continued,
      });
    }
  });
});
