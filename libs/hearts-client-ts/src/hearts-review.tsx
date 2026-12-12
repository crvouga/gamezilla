import {
  decodeHearts,
  encodeHearts,
  seatAfter,
  sideOfSeat,
} from '@libs/hearts-shared-ts/hearts-position';
import {
  currentTrick,
  tricksOf,
  trickWinner,
} from '@libs/hearts-shared-ts/hearts-tricks';
import { t } from '@lingui/core/macro';
import type { GamePlayerName } from '@pkgs/turn-game-shared-ts/game-frame';
import { createMemo, createSignal } from 'solid-js';
import { cardName, heartsSeatName } from './hearts-copy';
import { tableCard } from './hearts-table-view';

export function useTrickReview(read: () => string, nameOf: GamePlayerName) {
  const position = createMemo(() => decodeHearts(read()));
  const count = () => Math.floor((position()?.plays.length ?? 0) / 4);
  const [cursor, setCursor] = createSignal(() => {
    position();
    return 0;
  });
  const reviewing = () => cursor() > 0;
  const trickVisible = () =>
    reviewing() || position()?.phase === 'play' || count() > 0;
  const index = () => Math.ceil(cursor() / 4);
  const shown = createMemo(() => {
    const live = position();
    if (!live || !reviewing() || cursor() === live.plays.length) return read();
    return encodeHearts({
      ...live,
      phase: 'play',
      plays: live.plays.slice(0, cursor()),
      ...(live.phase === 'done' ? { scores: [0, 0, 0, 0], last: null } : {}),
    });
  });
  const winners = createMemo(() =>
    reviewing() ? winningCards(read(), index(), stepLabel()) : []
  );
  function stepLabel() {
    return cursor() % 4 === 0 ? t`Replay trick` : t`Next card`;
  }
  function step() {
    setCursor(cursor() % 4 === 0 ? cursor() - 3 : cursor() + 1);
  }
  function inspect(id: string) {
    const number = winners().findIndex((card) => card.id === id) + 1;
    if (number === index()) step();
    else if (number) setCursor(number * 4);
  }
  const pile = () =>
    count()
      ? {
          count: count(),
          open: reviewing(),
          label: reviewing() ? t`Back to table` : t`Review tricks`,
          toggle: () => setCursor(reviewing() ? 0 : count() * 4),
          step,
          stepLabel: stepLabel(),
          summary: reviewing()
            ? t`Trick ${index()} of ${count()} · ${summary(shown, nameOf)}`
            : '',
          hint: reviewing()
            ? t`Tap the winning card again to replay, then tap to reveal each card.`
            : '',
        }
      : undefined;
  return { reviewing, shown, winners, inspect, pile, trickVisible };
}

function summary(shown: () => string, nameOf: GamePlayerName) {
  const deal = decodeHearts(shown());
  const trick = deal && currentTrick(deal);
  const card = trick?.cards.at(-1);
  if (!trick || !card) return '';
  const who = (side: ReturnType<typeof sideOfSeat>) =>
    nameOf(side) ?? heartsSeatName(side);
  const player = who(
    sideOfSeat(seatAfter(trick.leader, trick.cards.length - 1))
  );
  const winner = who(sideOfSeat(trickWinner(trick)));
  const played = cardName(card);
  return trick.cards.length === 4
    ? t`${player} played ${played}. ${winner} won.`
    : t`${player} played ${played}. ${winner} is ahead.`;
}

function winningCards(text: string, index: number, stepLabel: string) {
  const live = decodeHearts(text);
  if (!live) return [];
  const count = Math.floor(live.plays.length / 4);
  return tricksOf(live)
    .slice(0, count)
    .flatMap((trick, i) => {
      const card = trick.cards[(trickWinner(trick) - trick.leader + 4) % 4];
      if (!card) return [];
      const number = i + 1;
      const label = t`Trick ${number} of ${count}`;
      return [
        {
          ...tableCard(card),
          enabled: true,
          selected: number === index,
          points: {
            mark: String(number),
            label: number === index ? label + ', ' + stepLabel : label,
          },
        },
      ];
    });
}
