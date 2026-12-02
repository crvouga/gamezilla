import { admitCataloguePuzzle } from '@libs/game-puzzle-shared-ts/puzzle-catalogue';
import type { PuzzleMoveJudgement } from '@libs/game-puzzle-shared-ts/puzzle-judge';
import { judgePuzzleAction } from '@libs/game-puzzle-shared-ts/puzzle-judge';
import type { PuzzleGame } from '@libs/game-puzzle-shared-ts/puzzle-setup';
import {
  positionAt,
  positionTrail,
  setupPuzzle,
} from '@libs/game-puzzle-shared-ts/puzzle-setup';
import type { PuzzleRecord } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { puzzleLineLayout } from '@pkgs/turn-game-shared-ts/game-puzzles';
import type { GameRules } from '@pkgs/turn-game-shared-ts/game-rules';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { GameLaw } from './game-rules-laws';
import { law, must } from './game-rules-laws';
import type { TurnHarnessGame } from './harness-game';
import type { PuzzleFixture, PuzzleFixtureMove } from './known-puzzles';
import { steppedIndices } from './stepped-indices';

function puzzlesOf(game: TurnHarnessGame) {
  const puzzles = game.shared.turnGame.capabilities.puzzles;
  const known = game.fixtures.puzzles;
  if (puzzles === undefined || known === undefined) return null;
  const puzzleGame: PuzzleGame = { rules: game.shared.turnGame.rules, puzzles };
  return { puzzleGame, known };
}

export function rulesTrail(
  rules: GameRules,
  record: PuzzleRecord
): readonly string[] {
  const trail = [record.position];
  for (const action of record.line) {
    const played = rules.play(trail.at(-1) ?? '', action, '', []);
    if (played === null) break;
    trail.push(played.position);
  }
  return trail;
}

function judged(
  puzzleGame: PuzzleGame,
  fixture: PuzzleFixture,
  move: PuzzleFixtureMove
): PuzzleMoveJudgement {
  return judgePuzzleAction({
    game: puzzleGame,
    position: rulesTrail(puzzleGame.rules, fixture.record)[move.at] ?? '',
    line: fixture.record.line,
    idx: move.at,
    solverSide: fixture.solverSide,
    action: move.action,
  });
}

const kindOf = (verdict: PuzzleMoveJudgement) =>
  verdict.kind === 'correct' ? `correct (${verdict.via})` : verdict.kind;

function catalogueKey(game: TurnHarnessGame, record: PuzzleRecord): string {
  const admission = admitCataloguePuzzle(
    createTurnGames([game.shared.turnGame]),
    { record, source: { url: null, tags: [] } }
  );
  if (!admission.ok) throw new Error(admission.detail);
  return admission.row.position_key;
}

function puzzleOffering(
  game: TurnHarnessGame,
  others: readonly TurnHarnessGame[]
): readonly TurnHarnessGame[] {
  return others.filter(
    (other) =>
      other.shared.id !== game.shared.id &&
      other.shared.turnGame.capabilities.puzzles !== undefined
  );
}

function filedUnder(
  record: PuzzleRecord,
  namespace: string,
  tag: string
): PuzzleRecord {
  return { ...record, id: `${namespace}${tag}` };
}

function ownPuzzlesLaw(
  game: TurnHarnessGame,
  puzzleGame: PuzzleGame,
  known: readonly PuzzleFixture[]
): GameLaw {
  return law(
    game,
    'each known puzzle is one of its own puzzles, in its own namespace',
    () => {
      const unprefixed = game.shared.turnGame.unprefixedNamespace === true;
      const namespace = puzzleGame.puzzles.namespace;
      must(
        namespace === (unprefixed ? '' : `${game.shared.id}/`),
        `its puzzle namespace is "${namespace}"`
      );
      for (const { record } of known) {
        const verdict = puzzleGame.puzzles.content.validate(record);
        must(
          verdict.ok,
          `its own known puzzle ${record.id} is refused: ${verdict.ok ? '' : `${verdict.reason}: ${verdict.detail}`}`
        );
      }
    }
  );
}

function othersRefusedLaw(
  game: TurnHarnessGame,
  puzzleGame: PuzzleGame,
  others: readonly TurnHarnessGame[]
): GameLaw {
  return law(
    game,
    "its content validation refuses every other game's known puzzle",
    () => {
      const namespace = puzzleGame.puzzles.namespace;
      for (const other of puzzleOffering(game, others))
        for (const [index, { record }] of (
          other.fixtures.puzzles ?? []
        ).entries()) {
          const filed = filedUnder(
            record,
            namespace,
            `from-${other.shared.id}-${index}`
          );
          must(
            !puzzleGame.puzzles.content.validate(filed).ok,
            `it accepts ${other.label}'s known puzzle ${record.id} as its own`
          );
        }
    }
  );
}

function recognisedLaw(
  game: TurnHarnessGame,
  known: readonly PuzzleFixture[],
  others: readonly TurnHarnessGame[]
): GameLaw {
  return law(game, 'a known puzzle is recognised by its own game alone', () => {
    const rules = game.shared.turnGame.rules;
    for (const { record } of known) {
      must(
        rules.recognizes(record.position),
        `${record.id}'s position is not recognised`
      );
      for (const other of others)
        if (other.shared.id !== game.shared.id)
          must(
            !other.shared.turnGame.rules.recognizes(record.position),
            `${other.label} claims ${record.id}'s position`
          );
    }
  });
}

function admissionLaw(
  game: TurnHarnessGame,
  known: readonly PuzzleFixture[],
  others: readonly TurnHarnessGame[]
): GameLaw {
  return law(
    game,
    'the catalogue admits each known puzzle into its own namespace alone',
    () => {
      const offering = puzzleOffering(game, others);
      const games = createTurnGames([
        game.shared.turnGame,
        ...offering.map((other) => other.shared.turnGame),
      ]);
      for (const { record } of known) {
        const own = admitCataloguePuzzle(games, {
          record,
          source: { url: null, tags: [] },
        });
        must(
          own.ok && own.row.id === record.id,
          `${record.id} is not admitted as itself: ${own.ok ? own.row.id : own.detail}`
        );
        for (const other of offering) {
          const namespace =
            other.shared.turnGame.capabilities.puzzles?.namespace ?? '';
          const filed = filedUnder(record, namespace, `from-${game.shared.id}`);
          must(
            !admitCataloguePuzzle(games, {
              record: filed,
              source: { url: null, tags: [] },
            }).ok,
            `${record.id} is admitted into ${other.label}'s namespace`
          );
        }
      }
    }
  );
}

function duplicatesLaw(
  game: TurnHarnessGame,
  known: readonly PuzzleFixture[]
): GameLaw {
  return law(
    game,
    'duplicates of a known puzzle share one catalogue key, and different puzzles do not',
    () => {
      const keys = new Map<string, string>();
      for (const { record } of known) {
        const key = catalogueKey(game, record);
        must(
          catalogueKey(game, { ...record, id: `${record.id}x` }) === key,
          `a copy of ${record.id} under another id is not its duplicate`
        );
        const same = keys.get(key);
        must(
          same === undefined,
          `${String(same)} and ${record.id} share the key ${key}`
        );
        keys.set(key, record.id);
      }
    }
  );
}

export function gamePuzzleContentLaws(
  game: TurnHarnessGame,
  others: readonly TurnHarnessGame[]
): readonly GameLaw[] {
  const of = puzzlesOf(game);
  if (of === null) return [];
  return [
    ownPuzzlesLaw(game, of.puzzleGame, of.known),
    othersRefusedLaw(game, of.puzzleGame, others),
    recognisedLaw(game, of.known, others),
    admissionLaw(game, of.known, others),
    duplicatesLaw(game, of.known),
  ];
}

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

function namesCells(
  puzzleGame: PuzzleGame,
  position: string,
  action: string
): void {
  const marks = puzzleGame.puzzles.marks(position, action);
  must(marks !== null, `${action} names no cells`);
  if (marks === null) return;
  must(
    puzzleGame.puzzles.isCell(marks.to),
    `${action} ends on ${marks.to}, not a cell`
  );
  if (marks.from !== null)
    must(
      puzzleGame.puzzles.isCell(marks.from),
      `${action} starts on ${marks.from}, not a cell`
    );
}

export function gamePuzzlePlaybackLaws(
  game: TurnHarnessGame
): readonly GameLaw[] {
  const of = puzzlesOf(game);
  if (of === null) return [];
  const { puzzleGame, known } = of;
  const layout = puzzleLineLayout(puzzleGame.puzzles);
  return [
    law(game, 'the line replays as its rules play it', () => {
      for (const { record } of known) {
        const trail = rulesTrail(puzzleGame.rules, record);
        const replayed = positionTrail(
          puzzleGame,
          record.position,
          record.line,
          record.line.length
        );
        must(
          JSON.stringify(replayed) === JSON.stringify(trail.slice(1)),
          `${record.id} replays to other positions`
        );
        must(
          positionAt(puzzleGame, record.position, record.line, layout.start) ===
            trail[layout.start],
          `${record.id} is not set up at its setup move`
        );
      }
    }),
    law(
      game,
      'a hint, a wrong move and a suggestion name cells of its board',
      () => {
        for (const fixture of known) {
          const trail = rulesTrail(puzzleGame.rules, fixture.record);
          for (const [index, action] of fixture.solution.entries())
            namesCells(
              puzzleGame,
              trail[layout.start + layout.solverStep * index] ?? '',
              action
            );
          namesCells(
            puzzleGame,
            trail[fixture.wrongMove.at] ?? '',
            fixture.wrongMove.action
          );
        }
        for (const junk of ['', 'not a cell at all'])
          must(
            !puzzleGame.puzzles.isCell(junk),
            `"${junk}" is taken for a cell`
          );
      }
    ),
  ];
}

export function gamePuzzleLaws(
  game: TurnHarnessGame,
  others: readonly TurnHarnessGame[]
): readonly GameLaw[] {
  return [
    ...gamePuzzleContentLaws(game, others),
    ...gamePuzzleJudgeLaws(game),
    ...gamePuzzlePlaybackLaws(game),
  ];
}
