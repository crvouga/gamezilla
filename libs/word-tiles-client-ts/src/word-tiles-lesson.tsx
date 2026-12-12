import type { PuzzlePlayerProps } from '@libs/game-puzzle-client-ts/puzzle-content-client';
import {
  type GameLesson,
  puzzleLessonStep,
} from '@libs/how-to-play-client-ts/lesson';
import { parseCell } from '@libs/word-tiles-shared-ts/word-tiles-board';
import { DEFAULT_LEXICON_KEY } from '@libs/word-tiles-shared-ts/word-tiles-lexicon';
import { EMPTY_BOARD } from '@libs/word-tiles-shared-ts/word-tiles-position';
import {
  encodePuzzle,
  INITIAL_WORD_TILES_PUZZLE_STATE,
  wordTilesPuzzleContent,
} from '@libs/word-tiles-shared-ts/word-tiles-puzzle';
import { INITIAL_RELAY } from '@libs/word-tiles-shared-ts/word-tiles-relay';
import { RULESET } from '@libs/word-tiles-shared-ts/word-tiles-ruleset';
import { wordTilesSeedPacks } from '@libs/word-tiles-shared-ts/word-tiles-seed-packs';
import { WORD_TILES_STARTER } from '@libs/word-tiles-shared-ts/word-tiles-starter';
import { t } from '@lingui/core/macro';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { useWordTilesLexicon } from './use-word-tiles-lexicon';

const WordTilesPuzzlePlayerView = deferredComponent(
  () => import('./word-tiles-puzzle-player-view'),
  'WordTilesPuzzlePlayerView'
);

function Placement(props: PuzzlePlayerProps & { onLeave: () => void }) {
  const lexicon = useWordTilesLexicon(() => DEFAULT_LEXICON_KEY);
  return (
    <WordTilesPuzzlePlayerView
      {...props}
      lexicon={lexicon.state()}
      onRetryLexicon={lexicon.retry}
      onReturnToLibrary={props.onLeave}
    />
  );
}

const rules = wordTilesPuzzleContent.rules;

function boardWith(start: string, word: string): string {
  const cells = EMPTY_BOARD.split('');
  const origin = parseCell(start) ?? 0;
  for (let index = 0; index < word.length; index++)
    cells[origin + index] = word.charAt(index);
  return cells.join('');
}

const crossWordDefinition = encodePuzzle({
  ruleset: RULESET.id,
  lexicon: DEFAULT_LEXICON_KEY,
  board: boardWith('g8', 'CAT'),
  rack: 'OPENART',
  target: 8,
});

function fromDefinition(
  id: string,
  definition: string,
  copy: Pick<
    GameLesson[number],
    'objective' | 'title' | 'explanation' | 'prompt' | 'challenge' | 'success'
  >,
  initial = INITIAL_WORD_TILES_PUZZLE_STATE
) {
  return puzzleLessonStep(rules, Placement, {
    id,
    definition,
    ...copy,
    initial: () => initial,
    reachedGoal: (state) => rules.complete(definition, state),
  });
}

function placement(
  id: string,
  copy: Pick<
    GameLesson[number],
    'objective' | 'title' | 'explanation' | 'prompt' | 'challenge' | 'success'
  >
) {
  const puzzle = WORD_TILES_STARTER.puzzles.find((entry) => entry.id === id);
  if (!puzzle) throw new Error(`Unknown starter puzzle: ${id}`);
  return fromDefinition(id, puzzle.definition, copy);
}

export const wordTilesLesson: GameLesson = [
  placement('first-word', {
    objective: () => t`Build an opening word across the centre.`,
    title: () => t`Cross the centre star`,
    explanation: () =>
      t`Every game begins with a word placed across the centre star square, which doubles the score of that opening word.`,
    prompt: () =>
      t`Make a word worth 10 across the star. Try C on G8, A on H8 and T on I8, then choose Play word.`,
    success: () => t`The centre doubled your opening word's score.`,
  }),
  placement('make-it-longer', {
    objective: () => t`Score with tiles already on the board.`,
    title: () => t`Extend a word`,
    explanation: () =>
      t`Every new play must connect to tiles already on the board. You score the full value of the extended word, though bonus squares only trigger when first covered.`,
    prompt: () =>
      t`Extend CAT for at least 8 points. Try S on J8, then play your word.`,
    success: () =>
      t`Your new tile joined the word already on the board. Only newly covered bonus squares count.`,
  }),
  placement('letter-bonus', {
    objective: () => t`Place a high-value tile on a letter bonus square.`,
    title: () => t`Use a letter bonus`,
    explanation: () =>
      t`Letter bonus squares multiply the tile placed on them before any word multipliers are applied, making them strongest with high-point letters.`,
    prompt: () =>
      t`Score at least 60 across the centre. Try Z on F8, O on G8, and O on H8 so Z lands on the bonus square.`,
    success: () =>
      t`Landing high-value letters like Z on a letter multiplier multiplies their score before word bonuses apply.`,
  }),
  placement('blank-tile', {
    objective: () => t`Assign any letter to a blank wildcard tile.`,
    title: () => t`Play a blank tile`,
    explanation: () =>
      t`A blank tile can stand in for any letter you choose. It contributes zero letter points itself, but lets you complete words and reach bonus squares.`,
    prompt: () =>
      t`Extend HOUSE for 8 points using your blank tile. Place the blank on K8, choose D to spell HOUSED, then play your word.`,
    success: () =>
      t`A blank tile stands in for any letter you pick—it scores zero itself, but unlocks high-scoring extensions.`,
  }),
  fromDefinition('cross-a-word', crossWordDefinition, {
    objective: () => t`Build a vertical word branching off an existing tile.`,
    title: () => t`Cross an existing word`,
    explanation: () =>
      t`You can intersect an existing word at right angles using one of its letters as an anchor, opening up fresh lanes and bonus squares.`,
    challenge: () =>
      t`Build a vertical word using one of CAT’s letters to score at least 8 points.`,
    prompt: () =>
      t`Build CAPE downward from the C on G8: place A on G9, P on G10, and E on G11, then choose Play word.`,
    success: () =>
      t`Crossing an existing word lets you branch into open bonus squares anywhere on the board.`,
  }),
  placement('all-seven', {
    objective: () => t`Play all seven rack tiles in one turn for a bonus.`,
    title: () => t`Play all seven tiles`,
    explanation: () =>
      t`Using every tile from your seven-tile rack in a single turn earns a large bingo bonus on top of the normal word score.`,
    challenge: () =>
      t`Use every tile in your rack across the centre star to score at least 70 points.`,
    prompt: () =>
      t`Spell RETAINS across D8 through J8 (R on D8, E on E8, T on F8, A on G8, I on H8, N on I8, S on J8) for the full-rack bonus.`,
    success: () =>
      t`Using all seven tiles in a single turn awards a huge bingo bonus on top of the word score.`,
  }),

  fromDefinition(
    'relay-hooks',
    wordTilesSeedPacks[0]?.puzzles[0]?.definition ?? '',
    {
      objective: () => t`Plan a sequence across three racks.`,
      title: () => t`Three-rack relay`,
      explanation: () =>
        t`Play one word per rack. Unused tiles leave with the rack. Look ahead and leave an opening for a letter you know is coming.`,
      challenge: () =>
        t`Score at least 21 points in three plays. Try extending your first word on the last turn.`,
      prompt: () =>
        t`Play CAT across G8–I8. Add O and E below T to make TOE. Finally add S on J8 to make CATS.`,
      success: () =>
        t`You scored the opening letters again by building on them. Each bonus square counts only when first covered.`,
    },
    INITIAL_RELAY
  ),
];
