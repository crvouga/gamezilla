import { admitCataloguePuzzle } from '@libs/game-puzzle-shared-ts/puzzle-catalogue';
import type { PuzzleGame } from '@libs/game-puzzle-shared-ts/puzzle-setup';
import type { PuzzleRecord } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import type { GameLaw } from './game-law-framework';
import { law, must } from './game-law-framework';
import { puzzlesOf } from './game-puzzle-trails';
import type { TurnHarnessGame } from './harness-game';
import type { PuzzleFixture } from './known-puzzles';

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
