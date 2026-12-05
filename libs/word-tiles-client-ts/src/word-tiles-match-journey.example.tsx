import { resolveProposal } from '@libs/word-tiles-shared-ts/word-tiles-authority';
import {
  decodeHidden,
  encodeHidden,
} from '@libs/word-tiles-shared-ts/word-tiles-hidden';
import { playEncoded } from '@libs/word-tiles-shared-ts/word-tiles-play';
import {
  decodePosition,
  encodePosition,
  newPosition,
} from '@libs/word-tiles-shared-ts/word-tiles-position';
import type { WordTilesSeatCount } from '@libs/word-tiles-shared-ts/word-tiles-ruleset';
import { TILES } from '@libs/word-tiles-shared-ts/word-tiles-tiles';
import { createSignal, merge } from 'solid-js';
import type { LexiconState } from './use-word-tiles-lexicon';
import type { WordTilesBoardViewProps } from './word-tiles-board-view';
import {
  STORY_LEXICON,
  STORY_LEXICON_KEY,
} from './word-tiles-board-view.example';

const FIXTURE_RACK = [11, 0, 82, 98, 25, 77, 69];

function fixtureSeats(position: string): WordTilesSeatCount {
  const seats = decodePosition(position)?.seats;
  if (seats === undefined) throw new Error('Missing fixture seat count');
  return seats;
}

function fixtureHidden(seats: WordTilesSeatCount): string {
  const rest = TILES.map((tile) => tile.id).filter(
    (id) => !FIXTURE_RACK.includes(id)
  );
  return encodeHidden({
    racks: [
      FIXTURE_RACK,
      ...Array.from({ length: seats - 1 }, (_, index) =>
        rest.slice(index * 7, (index + 1) * 7)
      ),
    ],
    bag: rest.slice((seats - 1) * 7),
    board: [],
    rng: [1, 2, 3, 4],
  });
}

function createFixtureState(
  args: WordTilesBoardViewProps,
  seats: WordTilesSeatCount
) {
  const [hidden, setHidden] = createSignal(fixtureHidden(seats));
  const [position, setPosition] = createSignal(
    encodePosition(newPosition(seats, STORY_LEXICON_KEY))
  );
  const [hand, setHand] = createSignal(FIXTURE_RACK.join(','));
  const [interactive, setInteractive] = createSignal(true);
  const [lexicon, setLexicon] = createSignal<LexiconState>(args.lexicon);
  const [lastAction, setLastAction] = createSignal<string | null>(null);
  const [moves, setMoves] = createSignal<readonly string[]>([]);
  return {
    hidden,
    setHidden,
    position,
    setPosition,
    hand,
    setHand,
    interactive,
    setInteractive,
    lexicon,
    setLexicon,
    lastAction,
    setLastAction,
    moves,
    setMoves,
  };
}

type FixtureState = ReturnType<typeof createFixtureState>;

function applyFixtureProposal(
  state: FixtureState,
  seats: WordTilesSeatCount,
  proposal: string
): void {
  if (STORY_LEXICON.status !== 'ready')
    throw new Error('Missing fixture lexicon');
  const resolution = resolveProposal(
    state.position(),
    proposal,
    state.hidden(),
    STORY_LEXICON.lexicon
  );
  if (!resolution.ok) throw new Error(resolution.refusal);
  const next = playEncoded(state.position(), resolution.action);
  if (next === null) throw new Error('Accepted action failed replay');
  state.setHidden(resolution.hidden);
  state.setPosition(next.position);
  state.setLastAction(resolution.action);
  state.setMoves([...state.moves(), next.played.label]);
  const nextRack = decodeHidden(resolution.hidden, seats)?.racks[0];
  if (!nextRack) throw new Error('Accepted action has no local rack');
  state.setHand(nextRack.join(','));
  state.setInteractive(false);
}

export function matchJourney(args: WordTilesBoardViewProps) {
  const seats = fixtureSeats(args.position);
  const state = createFixtureState(args, seats);
  return merge(args, {
    get position() {
      return state.position();
    },
    get hand() {
      return state.hand();
    },
    get interactive() {
      return state.interactive();
    },
    get lexicon() {
      return state.lexicon();
    },
    get lastAction() {
      return state.lastAction();
    },
    get moves() {
      return state.moves();
    },
    onRetryLexicon: () => state.setLexicon(STORY_LEXICON),
    onAction: (proposal: string) =>
      applyFixtureProposal(state, seats, proposal),
  });
}
