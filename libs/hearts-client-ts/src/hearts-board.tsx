import {
  type Card,
  isCard,
  parseCards,
  writeCards,
} from '@libs/hearts-shared-ts/hearts-cards';
import {
  decodeHearts,
  passDirection,
} from '@libs/hearts-shared-ts/hearts-position';
import { t } from '@lingui/core/macro';
import {
  CardTable,
  type CardTableAction,
  type CardTablePass,
} from '@pkgs/game-board-ui-client-ts/card-table';
import { useGameTableSeat } from '@pkgs/game-ui-client-ts/game-table-seat';
import { createHeartsInput } from '@pkgs/hearts-board-client-ts/input';
import type { GamePlayerName } from '@pkgs/turn-game-shared-ts/game-frame';
import type { GameBoardProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import {
  GAME_SIDES,
  type GameSide,
} from '@pkgs/turn-game-shared-ts/game-rules';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal } from 'solid-js';
import { passActionTo, passHeadingTo, passWaiting } from './hearts-copy';
import {
  handCards,
  heartsWaiting,
  passRecipient,
  tableCard,
  tableCenter,
  tableSeats,
} from './hearts-table-view';

function useSeatPlayers():
  | { content: (side: GameSide) => JSX.Element; nameOf: GamePlayerName }
  | undefined {
  const lend = useGameTableSeat();
  if (lend === undefined) return undefined;
  const players = new Map(
    GAME_SIDES.map((side) => [side, lend(side)] as const)
  );
  return {
    content: (side) => players.get(side)?.content,
    nameOf: (side) => players.get(side)?.name ?? null,
  };
}

function directionOf(position: string) {
  return passDirection(decodeHearts(position)?.deal ?? 1);
}

function isPassing(position: string): boolean {
  return decodeHearts(position)?.phase === 'pass';
}

function passShown(
  props: GameBoardProps,
  chosen: readonly Card[],
  recipient: string | null
): CardTablePass | undefined {
  if (props.hand === null) return undefined;
  const cards =
    props.commitment === null ? chosen : (parseCards(props.commitment) ?? []);
  return {
    label: passHeadingTo(
      directionOf(props.position),
      props.commitment !== null,
      recipient
    ),
    size: 3,
    cards: cards.map((card) => tableCard(card)),
  };
}

function passControl(
  props: GameBoardProps,
  pass: PassState,
  onSend: () => void
): CardTableAction | undefined {
  const open = props.interactive || pass.sending;
  if (
    !isPassing(props.position) ||
    props.hand === null ||
    props.commitment !== null ||
    !open
  )
    return undefined;
  return passButton(props, pass, onSend);
}

function boardCenter(
  props: GameBoardProps,
  sending: boolean,
  awaitingHand: boolean,
  nameOf: GamePlayerName
): string {
  if (sending) return t`Passing your cards…`;
  if (awaitingHand) return t`Your cards are on their way.`;
  return tableCenter(
    props,
    props.hand === null ? null : props.orientation,
    nameOf,
    true
  );
}

function recipientOf(
  props: GameBoardProps,
  players: ReturnType<typeof useSeatPlayers>
): string | null {
  if (props.hand === null) return null;
  return passRecipient(
    props.position,
    props.orientation,
    (side) => players?.nameOf(side) ?? null
  );
}

type PassState = {
  readonly chosen: readonly Card[];
  readonly sending: boolean;
  readonly recipient: string | null;
};

function passButton(
  props: GameBoardProps,
  pass: PassState,
  onActivate: () => void
): CardTableAction {
  const { chosen, sending } = pass;
  return {
    label: sending
      ? t`Passing your cards…`
      : passActionTo(directionOf(props.position), pass.recipient),
    status:
      chosen.length === 3 && !sending
        ? t`3 of 3 chosen. Unselect a card to choose another.`
        : t`${chosen.length} of 3 chosen`,
    enabled: chosen.length === 3,
    pending: sending,
    testId: `${props.testId}-pass`,
    onActivate,
  };
}

function handInstruction(
  props: GameBoardProps,
  passing: boolean
): string | undefined {
  if (passing) return props.commitment === null ? undefined : passWaiting();
  return props.interactive && props.hand !== null
    ? t`Your turn. Play any card.`
    : undefined;
}

function togglePassCard(cards: readonly Card[], card: Card): readonly Card[] {
  if (cards.includes(card)) return cards.filter((other) => other !== card);
  return cards.length < 3 ? [...cards, card] : cards;
}

function usePassSelection(props: GameBoardProps) {
  const position = createMemo(() => props.position);
  const commitment = createMemo(() => props.commitment);
  const syncKey = createMemo(() => props.syncKey);
  const [selected, setSelected] = createSignal<readonly Card[]>(() => {
    position();
    commitment();
    return [];
  });
  const [sending, setSending] = createSignal(() => {
    position();
    commitment();
    syncKey();
    return false;
  });
  const held = createMemo(() => parseCards(props.hand ?? '') ?? []);
  const chosen = createMemo(() =>
    selected().filter((card) => held().includes(card))
  );
  const choose = (card: string): void => {
    if (!props.interactive || sending()) return;
    if (!isPassing(props.position)) {
      props.onAction(card);
      return;
    }
    if (isCard(card)) setSelected((now) => togglePassCard(now, card));
  };
  return { chosen, choose, sending, setSending };
}

/**
 * The Hearts table: four seats around the trick, the viewer nearest, and
 * the viewer's own hand. While passing, three cards are chosen and passed
 * together; while playing, a card the rules allow is played at once, and
 * one they refuse says why. A watcher sees the table and no hand.
 */
export function HeartsBoard(props: GameBoardProps): JSX.Element {
  const input = createHeartsInput();
  const { chosen, choose, sending, setSending } = usePassSelection(props);
  const players = useSeatPlayers();
  const nameOf = (side: GameSide) => players?.nameOf(side) ?? null;
  const seats = createMemo(() => tableSeats(props, players?.content));
  const hand = createMemo(() =>
    handCards(props, chosen()).map((card) =>
      sending() ? { ...card, enabled: false } : card
    )
  );
  const awaitingHand = () => props.interactive && props.hand === null;
  return (
    <CardTable
      hearts={{ input, zoom: t`Zoom table`, fit: t`Fit table` }}
      label={t`Hearts table`}
      tableSummary={t`Players and scores`}
      testId={props.testId}
      seats={seats()}
      center={boardCenter(props, sending(), awaitingHand(), nameOf)}
      centerSpokenOnly={!awaitingHand()}
      trick={decodeHearts(props.position)?.phase === 'play'}
      pass={
        isPassing(props.position)
          ? passShown(props, chosen(), recipientOf(props, players))
          : undefined
      }
      hand={hand()}
      handLabel={t`Your hand`}
      handInstruction={handInstruction(props, isPassing(props.position))}
      handWaiting={heartsWaiting(props, nameOf)}
      cardTestId={(id) => `${props.testId}-card-${id}`}
      onCard={choose}
      action={passControl(
        props,
        {
          chosen: chosen(),
          sending: sending(),
          recipient: recipientOf(props, players),
        },
        () => {
          setSending(true);
          props.onAction(writeCards(chosen()));
        }
      )}
      dataSet={{ position: props.position }}
    />
  );
}
