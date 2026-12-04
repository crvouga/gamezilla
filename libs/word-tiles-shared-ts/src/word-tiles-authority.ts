import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  formatAction,
  type PlacedLetter,
  type Proposal,
  type PublicAction,
  parseProposal,
} from './word-tiles-action';
import {
  decodeHidden,
  drawInto,
  encodeHidden,
  exchangeTiles,
  type HiddenState,
  takeFromRack,
} from './word-tiles-hidden';
import type { Lexicon } from './word-tiles-lexicon';
import { evaluatePlacement, unknownWords } from './word-tiles-placement';
import { playAction } from './word-tiles-play';
import { decodePosition, type WordTilesPosition } from './word-tiles-position';
import { RULESET } from './word-tiles-ruleset';
import { rackValue, tileOf } from './word-tiles-tiles';

export type Resolution =
  | { readonly ok: true; readonly action: string; readonly hidden: string }
  | { readonly ok: false; readonly refusal: string };

function refuse(refusal: string): Resolution {
  return { ok: false, refusal };
}

function rackValues(hidden: HiddenState): readonly number[] {
  return hidden.racks.map(rackValue);
}

function owns(hidden: HiddenState, seat: number, tiles: readonly number[]) {
  const rack = new Set(hidden.racks[seat]);
  return tiles.every((tile) => rack.has(tile));
}

function placedLetters(proposal: Extract<Proposal, { kind: 'place' }>) {
  return proposal.tiles.map(
    (t): PlacedLetter => ({
      cell: t.cell,
      letter: t.assigned ?? present(tileOf(t.tile), 'tileOf(t.tile)').symbol,
      blank: t.assigned !== null,
    })
  );
}

function decided(
  position: WordTilesPosition,
  action: PublicAction,
  hidden: HiddenState
): Resolution {
  for (const end of [null, rackValues(hidden)]) {
    const recorded: PublicAction = { ...action, end };
    if (playAction(position, recorded) !== null)
      return {
        ok: true,
        action: formatAction(recorded),
        hidden: encodeHidden(hidden),
      };
  }
  throw new Error('the authority recorded an action its rules refuse');
}

function agrees(position: WordTilesPosition, hidden: HiddenState): boolean {
  return (
    hidden.bag.length === position.bag &&
    hidden.racks.every((rack, seat) => rack.length === position.racks[seat])
  );
}

function resolvePlacement(
  position: WordTilesPosition,
  proposal: Extract<Proposal, { kind: 'place' }>,
  hidden: HiddenState,
  lexicon: Lexicon
): Resolution {
  const seat = position.turn;
  const tiles = proposal.tiles.map((t) => t.tile);
  if (!owns(hidden, seat, tiles)) return refuse('not your tiles');
  const placed = placedLetters(proposal);
  const evaluation = evaluatePlacement(position.board, placed);
  if (!evaluation.ok) return refuse(evaluation.refusal);
  const unknown = unknownWords(evaluation.score, lexicon.has);
  if (unknown.length > 0)
    return refuse(`not in the word list: ${unknown.join(', ')}`);
  const placedHidden = takeFromRack(hidden, seat, tiles);
  const next = drawInto(
    { ...placedHidden, board: [...placedHidden.board, ...tiles] },
    seat,
    tiles.length
  );
  return decided(
    position,
    {
      kind: 'place',
      placed: [...placed].sort((a, b) => a.cell - b.cell),
      end: null,
    },
    next
  );
}

function resolveExchange(
  position: WordTilesPosition,
  proposal: Extract<Proposal, { kind: 'exchange' }>,
  hidden: HiddenState
): Resolution {
  const seat = position.turn;
  if (hidden.bag.length < RULESET.exchangeMinimumBag)
    return refuse('too few tiles in the bag to exchange');
  if (proposal.tiles.length === 0 || !owns(hidden, seat, proposal.tiles))
    return refuse('not your tiles');
  return decided(
    position,
    { kind: 'exchange', count: proposal.tiles.length, end: null },
    exchangeTiles(hidden, seat, proposal.tiles)
  );
}

function resolveMove(
  position: WordTilesPosition,
  proposal: Proposal,
  hidden: HiddenState,
  lexicon: Lexicon
): Resolution {
  if (proposal.kind === 'pass')
    return decided(position, { kind: 'pass', end: null }, hidden);
  if (proposal.kind === 'exchange')
    return resolveExchange(position, proposal, hidden);
  return resolvePlacement(position, proposal, hidden, lexicon);
}

export function resolveProposal(
  positionText: string,
  proposalText: string,
  hiddenText: string,
  lexicon: Lexicon
): Resolution {
  const position = decodePosition(positionText);
  if (position === null) throw new Error('unreadable position');
  if (lexicon.identity.key !== position.lexicon)
    throw new Error('the lexicon is not the one the game pins');
  const hidden = decodeHidden(hiddenText, position.seats);
  if (hidden === null || !agrees(position, hidden))
    throw new Error('unreadable hidden state');
  if (position.ended !== null) return refuse('the game is over');
  const proposal = parseProposal(proposalText);
  if (proposal === null) return refuse('not a move');
  return resolveMove(position, proposal, hidden, lexicon);
}
