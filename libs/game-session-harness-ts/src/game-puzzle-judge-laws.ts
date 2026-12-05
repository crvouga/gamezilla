import {
  type PuzzleGame,
  setupPuzzle,
} from '@libs/game-puzzle-shared-ts/puzzle-setup';
import { puzzleLineLayout } from '@pkgs/turn-game-shared-ts/game-puzzles';
import type { GameLaw } from './game-law-framework';
import { law, must } from './game-law-framework';
import { judged, kindOf, puzzlesOf, rulesTrail } from './game-puzzle-trails';
import type { TurnHarnessGame } from './harness-game';
import type { PuzzleFixture, PuzzleFixtureMove } from './known-puzzles';
import { steppedIndices } from './stepped-indices';

function solutionFollows(puzzleGame: PuzzleGame, fixture: PuzzleFixture): void {
  const { record } = fixture;
  const setup = setupPuzzle(puzzleGame, record.position, record.line);
  must(setup.kind === 'ready', `${record.id} is set up as invalid`);
  if (setup.kind !== 'ready') return;
  must(
    setup.solverSide === fixture.solverSide,
    `${record.id} is solved by ${setup.solverSide}, not ${fixture.solverSide}`
  );
  const trail = rulesTrail(puzzleGame.rules, record);
  const layout = puzzleLineLayout(puzzleGame.puzzles);
  for (const [index, action] of fixture.solution.entries()) {
    const at = layout.start + layout.solverStep * index;
    const verdict = judged(puzzleGame, fixture, { at, action });
    const last = at === record.line.length - 1;
    const followed =
      verdict.kind === 'correct' &&
      (verdict.via === 'line' || (last && verdict.via === 'win'));
    must(
      followed,
      `${record.id}: the solution's ${action} is judged ${kindOf(verdict)}`
    );
    if (verdict.kind !== 'correct') return;
    must(
      verdict.label === fixture.labels[at],
      `${record.id}: the solution's ${action} is labelled ${verdict.label}, not ${String(fixture.labels[at])}`
    );
    must(
      verdict.position === trail[at + 1],
      `${record.id}: the solution's ${action} reaches ${verdict.position}, not ${String(trail[at + 1])}`
    );
    must(
      verdict.ends === last,
      `${record.id}: the puzzle ${last ? 'goes on after' : 'ends at'} ${action}`
    );
  }
}

function legalJudged(puzzleGame: PuzzleGame, fixture: PuzzleFixture): void {
  const trail = rulesTrail(puzzleGame.rules, fixture.record);
  const layout = puzzleLineLayout(puzzleGame.puzzles);
  for (const at of steppedIndices(
    layout.start,
    fixture.record.line.length,
    layout.solverStep
  ))
    for (const action of puzzleGame.rules.legal(trail[at] ?? ''))
      must(
        judged(puzzleGame, fixture, { at, action }).kind !== 'illegal',
        `${fixture.record.id}: the legal ${action} is refused as no move`
      );
}

function wonAnotherWay(
  puzzleGame: PuzzleGame,
  fixture: PuzzleFixture,
  move: PuzzleFixtureMove
): void {
  const verdict = judged(puzzleGame, fixture, move);
  must(
    verdict.kind === 'correct' && verdict.via === 'win' && verdict.ends,
    `${fixture.record.id}: the other win ${move.action} is judged ${kindOf(verdict)}`
  );
  const line = [...fixture.record.line.slice(0, move.at), move.action];
  must(
    verdict.kind === 'correct' &&
      JSON.stringify(verdict.line) === JSON.stringify(line),
    `${fixture.record.id}: the other win does not end the line there`
  );
}

function winsOnlyByLine(puzzleGame: PuzzleGame, fixture: PuzzleFixture): void {
  const { rules } = puzzleGame;
  const layout = puzzleLineLayout(puzzleGame.puzzles);
  const trail = rulesTrail(rules, fixture.record);
  for (const [index, lineMove] of fixture.record.line.entries()) {
    if (
      index < layout.start ||
      (index - layout.start) % layout.solverStep !== 0
    )
      continue;
    const position = trail[index] ?? '';
    for (const action of rules.legal(position))
      must(
        action === lineMove ||
          rules.play(position, action, '', [])?.winner !== fixture.solverSide,
        `${fixture.record.id}: ${action} wins off the line at move ${String(index)}, but the game names no puzzle won another way`
      );
  }
}

function transposes(
  puzzleGame: PuzzleGame,
  fixture: PuzzleFixture,
  move: PuzzleFixtureMove
): void {
  const verdict = judged(puzzleGame, fixture, move);
  must(
    verdict.kind === 'correct' &&
      verdict.via === 'transposition' &&
      !verdict.ends,
    `${fixture.record.id}: the transposition ${move.action} is judged ${kindOf(verdict)}`
  );
  const line = [...fixture.record.line];
  const later = move.at + puzzleLineLayout(puzzleGame.puzzles).solverStep;
  [line[move.at], line[later]] = [line[later] ?? '', line[move.at] ?? ''];
  must(
    verdict.kind === 'correct' &&
      JSON.stringify(verdict.line) === JSON.stringify(line),
    `${fixture.record.id}: the transposition does not reorder the line`
  );
}

type TraitLaw = {
  readonly name: string;
  readonly trait: (fixture: PuzzleFixture) => PuzzleFixtureMove | undefined;
  readonly check: (fixture: PuzzleFixture, move: PuzzleFixtureMove) => void;
};

function traitLaws(
  game: TurnHarnessGame,
  known: readonly PuzzleFixture[],
  laws: readonly TraitLaw[]
): readonly GameLaw[] {
  return laws.flatMap(({ name, trait, check }) => {
    const having = known.flatMap((fixture) => {
      const move = trait(fixture);
      return move === undefined ? [] : [{ fixture, move }];
    });
    if (having.length === 0) return [];
    return [
      law(game, name, () => {
        for (const { fixture, move } of having) check(fixture, move);
      }),
    ];
  });
}

function eachFixture(
  known: readonly PuzzleFixture[],
  check: (fixture: PuzzleFixture) => void
): () => void {
  return () => {
    for (const fixture of known) check(fixture);
  };
}

function noMoveLaw(
  game: TurnHarnessGame,
  puzzleGame: PuzzleGame,
  known: readonly PuzzleFixture[]
): GameLaw {
  return law(
    game,
    "its refused move and its opponent's move are no move",
    eachFixture(known, (fixture) => {
      must(
        puzzleLineLayout(puzzleGame.puzzles).solverStep === 1 ||
          fixture.opponentMove !== undefined,
        `${fixture.record.id}: no opponent move is named`
      );
      for (const [name, move] of [
        ['refused move', fixture.refusedMove],
        ["opponent's move", fixture.opponentMove],
      ] as const) {
        if (move === undefined) continue;
        const verdict = judged(puzzleGame, fixture, move);
        must(
          verdict.kind === 'illegal',
          `${fixture.record.id}: the ${name} ${move.action} is judged ${kindOf(verdict)}`
        );
      }
    })
  );
}

function solvingLaws(
  game: TurnHarnessGame,
  puzzleGame: PuzzleGame,
  known: readonly PuzzleFixture[]
): readonly GameLaw[] {
  return [
    law(
      game,
      'following the solution solves the puzzle, each move as the line names it',
      eachFixture(known, (fixture) => solutionFollows(puzzleGame, fixture))
    ),
    law(
      game,
      'its wrong move is judged wrong',
      eachFixture(known, (fixture) => {
        const verdict = judged(puzzleGame, fixture, fixture.wrongMove);
        must(
          verdict.kind === 'wrong',
          `${fixture.record.id}: the wrong move ${fixture.wrongMove.action} is judged ${kindOf(verdict)}`
        );
      })
    ),
    noMoveLaw(game, puzzleGame, known),
    law(
      game,
      'every move its rules allow is judged, never refused',
      eachFixture(known, (fixture) => legalJudged(puzzleGame, fixture))
    ),
  ];
}

export function gamePuzzleJudgeLaws(game: TurnHarnessGame): readonly GameLaw[] {
  const of = puzzlesOf(game);
  if (of === null) return [];
  const { puzzleGame, known } = of;
  return [
    ...solvingLaws(game, puzzleGame, known),
    ...(known.some((fixture) => fixture.wonAnotherWay !== undefined)
      ? []
      : [
          law(
            game,
            'with no known puzzle won another way, its rules win each known puzzle only by its line',
            eachFixture(known, (fixture) => winsOnlyByLine(puzzleGame, fixture))
          ),
        ]),
    ...traitLaws(game, known, [
      {
        name: 'a win off the line solves the puzzle at once',
        trait: (fixture) => fixture.wonAnotherWay,
        check: (fixture, move) => wonAnotherWay(puzzleGame, fixture, move),
      },
      {
        name: 'a transposed solver move continues the reordered line',
        trait: (fixture) => fixture.transposition,
        check: (fixture, move) => transposes(puzzleGame, fixture, move),
      },
    ]),
  ];
}
