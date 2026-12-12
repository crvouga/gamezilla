// @io-wall-ok locale
import {
  type Card,
  cardPoints,
  parseCards,
  suitOf,
} from '@libs/hearts-shared-ts/hearts-cards';
import {
  decodeHearts,
  type HeartsFormat,
  type HeartsPosition,
  passDirection,
  passTarget,
  type Seat,
  seatAfter,
  seatAt,
  seatOfSide,
  sideOfSeat,
} from '@libs/hearts-shared-ts/hearts-position';
import {
  cardRefusal,
  heartsBroken,
  lowestSeats,
  playedBy,
  seatToPlay,
  takenPoints,
  tricksOf,
  trickWinner,
} from '@libs/hearts-shared-ts/hearts-tricks';
import { plural, t } from '@lingui/core/macro';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type {
  CardTableCard,
  CardTablePosition,
  CardTableSeat,
} from '@pkgs/game-board-ui-client-ts/card-table';
import type { GamePlayerName } from '@pkgs/turn-game-shared-ts/game-frame';
import type { GameBoardProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import type { JSX } from '@solidjs/web';
import {
  cardName,
  heartsRefusal,
  heartsSeatName,
  passInstructionTo,
  passWaiting,
  rankText,
  SUIT_NAMES,
  suitName,
} from './hearts-copy';

const POSITIONS: readonly CardTablePosition[] = [
  'bottom',
  'left',
  'top',
  'right',
];

export function tableCard(card: Card): CardTableCard {
  return {
    id: card,
    rank: rankText(card),
    suit: SUIT_NAMES[suitOf(card)],
    suitName: suitName(suitOf(card)),
    label: cardName(card),
  };
}

function shownTrick(position: HeartsPosition) {
  const tricks = tricksOf(position);
  return tricks.at(-1) ?? null;
}

function trickPoints(cards: readonly Card[], format?: HeartsFormat): number {
  return cards.reduce((sum, card) => sum + cardPoints(card, format), 0);
}

export type TableView = {
  readonly dealPoints: boolean;
};

export type HandView = {
  readonly penaltyMarks: boolean;
  readonly playableFirst: boolean;
  readonly confirmPlay: boolean;
};

function seatFacts(
  position: HeartsPosition,
  seat: Seat,
  view: TableView
): string[] {
  const held =
    position.phase === 'done' ? 0 : 13 - playedBy(position, seat).length;
  const score = position.scores[seat] ?? 0;
  const taken = takenPoints(position)[seat] ?? 0;
  const facts = [
    plural(held, { one: '# card', other: '# cards' }),
    t`Score ${score}`,
  ];
  if (view.dealPoints) facts.push(t`Deal points ${taken}`);
  return facts;
}

function trickGain(cards: readonly Card[], format?: HeartsFormat): string {
  const points = trickPoints(cards, format);
  return t`This trick +${points}`;
}

function seatStatus(
  position: HeartsPosition,
  seat: Seat,
  committed: readonly string[]
): string | undefined {
  if (position.phase !== 'pass') return undefined;
  return committed.includes(sideOfSeat(seat)) ? t`Passed` : t`Choosing`;
}

export function tableSeats(
  board: Pick<
    GameBoardProps,
    'position' | 'orientation' | 'committed' | 'testId' | 'hand'
  >,
  player?: (side: GameSide) => JSX.Element | undefined,
  view: TableView = { dealPoints: true }
): readonly CardTableSeat[] {
  const position = decodeHearts(board.position);
  if (position === null) return [];
  const near = seatOfSide(board.orientation);
  const trick = shownTrick(position);
  const deciding = seatToPlay(position);
  const taker = trick?.cards.length === 4 ? trickWinner(trick) : null;
  return POSITIONS.map((place, offset) => {
    const seat = seatAfter(near, offset);
    const side = sideOfSeat(seat);
    const index = trick === null ? -1 : (seat - trick.leader + 4) % 4;
    const played = trick?.cards[index];
    const name = heartsSeatName(side);
    const facts = seatFacts(position, seat, view);
    return {
      position: place,
      name: offset === 0 && board.hand !== null ? t`${name} (you)` : name,
      facts,
      status: seatStatus(position, seat, board.committed),
      player: player?.(side),
      active:
        position.phase === 'pass'
          ? !board.committed.includes(side)
          : deciding === seat,
      played: played === undefined ? null : tableCard(played),
      won: taker === seat ? t`Took it` : undefined,
      gain:
        taker === seat && trick
          ? trickGain(trick.cards, position.format)
          : undefined,
      testId: `${board.testId}-seat-${side}`,
    };
  });
}

function passingProgress(
  committed: readonly GameSide[],
  nameOf: GamePlayerName
): string {
  if (committed.length === 0) return t`Nobody has passed yet.`;
  const names = committed.map((side) => playerName(side, nameOf));
  const last = names.at(-1) ?? '';
  if (names.length === 1) return t`${last} has passed.`;
  const head = names.slice(0, -1).join(', ');
  return t`${head} and ${last} have passed.`;
}

function namedScores(
  scores: readonly number[],
  nameOf: GamePlayerName
): string {
  return scores
    .map((score, index) => {
      const seat = present(seatAt(index), 'the seat of a score');
      const name = playerName(sideOfSeat(seat), nameOf);
      return t`${name} ${score}`;
    })
    .join(', ');
}

function finalResult(position: HeartsPosition, nameOf: GamePlayerName): string {
  const scores = namedScores(position.scores, nameOf);
  const winners = lowestSeats(position.scores).map((seat) =>
    playerName(sideOfSeat(seat), nameOf)
  );
  const last = winners.at(-1) ?? '';
  if (winners.length === 1)
    return t`The game is over. Final scores: ${scores}. ${last} wins.`;
  const head = winners.slice(0, -1).join(', ');
  return t`The game is over. Final scores: ${scores}. ${head} and ${last} win.`;
}

function lastDeal(position: HeartsPosition, nameOf: GamePlayerName): string {
  if (position.last === null || position.plays.length > 0) return '';
  const added = namedScores(position.last, nameOf);
  return t`Last deal added: ${added}.`;
}

function playerName(side: GameSide, nameOf: GamePlayerName): string {
  const name = nameOf(side)?.trim();
  return name === undefined || name === '' ? heartsSeatName(side) : name;
}

export function passRecipient(
  position: string,
  viewer: GameSide | null,
  nameOf: GamePlayerName
): string | null {
  const decoded = decodeHearts(position);
  if (viewer === null || decoded === null) return null;
  if (passDirection(decoded.deal) === 'hold') return null;
  const target = passTarget(seatOfSide(viewer), decoded.deal);
  return playerName(sideOfSeat(target), nameOf);
}

export function heartsWaiting(
  board: Pick<GameBoardProps, 'position' | 'hand' | 'orientation'>,
  nameOf: GamePlayerName
): string | undefined {
  const position = decodeHearts(board.position);
  if (board.hand === null || position?.phase !== 'play') return undefined;
  const deciding = seatToPlay(position);
  if (deciding === null || deciding === seatOfSide(board.orientation))
    return undefined;
  const next = playerName(sideOfSeat(deciding), nameOf);
  return t`Not your turn. ${next} plays next.`;
}

type CenterView = {
  readonly board: Pick<GameBoardProps, 'position' | 'commitment' | 'committed'>;
  readonly viewer: GameSide | null;
  readonly nameOf: GamePlayerName;
  readonly boardDetail: boolean;
};

type ShownTrick = NonNullable<ReturnType<typeof shownTrick>>;

function passCenter(
  view: CenterView,
  position: HeartsPosition,
  summary: string
): string {
  const progress = passingProgress(view.board.committed, view.nameOf);
  const instruction = passInstructionTo(
    passDirection(position.deal),
    passRecipient(view.board.position, view.viewer, view.nameOf)
  );
  const now =
    view.board.commitment === null
      ? `${instruction} ${progress}`
      : `${passWaiting()} ${progress}`;
  return `${summary} ${now}`.trim();
}

function trickOutcome(view: CenterView, winner: Seat, winning: Card): string {
  const taker = playerName(sideOfSeat(winner), view.nameOf);
  const named = cardName(winning);
  const card = `${named.charAt(0).toLocaleLowerCase()}${named.slice(1)}`;
  return sideOfSeat(winner) === view.viewer
    ? t`You took the trick with the ${card} and lead.`
    : t`${taker} took the trick with the ${card} and leads.`;
}

function trickWonCenter(
  view: CenterView,
  trick: ShownTrick,
  winner: Seat,
  winning: Card
): string {
  const outcome = trickOutcome(view, winner, winning);
  if (!view.boardDetail) return outcome;
  const detail = plural(
    trickPoints(trick.cards, decodeHearts(view.board.position)?.format),
    {
      one: 'This trick added # deal point.',
      other: 'This trick added # deal points.',
    }
  );
  return `${outcome} ${detail}`;
}

function leadCenter(
  view: CenterView,
  position: HeartsPosition,
  summary: string
): string {
  const deciding = seatToPlay(position);
  const next =
    deciding === null ? '' : playerName(sideOfSeat(deciding), view.nameOf);
  const broken = heartsBroken(position) ? t`Hearts are broken.` : '';
  const turn =
    deciding !== null && sideOfSeat(deciding) === view.viewer
      ? t`Your turn.`
      : t`${next} to play.`;
  return `${summary} ${turn} ${broken}`.trim();
}

function playCenter(
  view: CenterView,
  position: HeartsPosition,
  summary: string
): string {
  const trick = shownTrick(position);
  const winner = trick?.cards.length === 4 ? trickWinner(trick) : null;
  const winning =
    trick === null || winner === null
      ? undefined
      : trick.cards[(winner - trick.leader + 4) % 4];
  if (trick === null || winner === null || winning === undefined)
    return leadCenter(view, position, summary);
  return trickWonCenter(view, trick, winner, winning);
}

export function tableCenter(
  board: Pick<GameBoardProps, 'position' | 'commitment' | 'committed'>,
  viewer: GameSide | null,
  nameOf: GamePlayerName,
  boardDetail = false
): string {
  const position = decodeHearts(board.position);
  if (position === null) return '';
  if (position.phase === 'done') return finalResult(position, nameOf);
  const view: CenterView = { board, viewer, nameOf, boardDetail };
  const summary = lastDeal(position, nameOf);
  if (position.phase === 'pass') return passCenter(view, position, summary);
  return playCenter(view, position, summary);
}

function penaltyMark(card: Card, format?: HeartsFormat) {
  const points = cardPoints(card, format);
  if (points === 0) return undefined;
  return {
    mark: `+${points}`,
    label: plural(points, {
      one: '# penalty point',
      other: '# penalty points',
    }),
  };
}

export function handCards(
  board: Pick<
    GameBoardProps,
    'position' | 'hand' | 'interactive' | 'commitment' | 'orientation'
  >,
  selected: readonly string[],
  view: HandView = {
    penaltyMarks: true,
    playableFirst: true,
    confirmPlay: false,
  }
) {
  const position = decodeHearts(board.position);
  const held = parseCards(board.hand ?? '') ?? [];
  const passing = position?.phase === 'pass';
  const passed = parseCards(board.commitment ?? '') ?? [];
  const chosen = board.commitment === null ? selected : passed;
  const seat = seatOfSide(board.orientation);
  const myTurn = position?.phase === 'play' && seatToPlay(position) === seat;
  const refusal = (card: Card): string | undefined => {
    if (!myTurn) return undefined;
    const reason = cardRefusal(position, seat, held, card);
    return reason === null ? undefined : heartsRefusal(reason);
  };
  const selecting = passing || view.confirmPlay;
  const cards = held.map((card) => {
    const reason = refusal(card);
    return {
      ...tableCard(card),
      points: view.penaltyMarks
        ? penaltyMark(card, position?.format)
        : undefined,
      enabled: passing
        ? board.interactive && board.commitment === null
        : board.interactive && reason === undefined,
      selected: selecting ? chosen.includes(card) : null,
      refusal: reason,
    };
  });
  return view.playableFirst
    ? cards.sort(
        (a, b) =>
          Number(a.refusal !== undefined) - Number(b.refusal !== undefined)
      )
    : cards;
}
