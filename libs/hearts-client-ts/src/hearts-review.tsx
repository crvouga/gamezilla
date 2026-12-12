import {
  decodeHearts,
  encodeHearts,
  seatAfter,
  sideOfSeat,
} from '@libs/hearts-shared-ts/hearts-position';
import {
  currentTrick,
  trickWinner,
} from '@libs/hearts-shared-ts/hearts-tricks';
import { t } from '@lingui/core/macro';
import type { GamePlayerName } from '@pkgs/turn-game-shared-ts/game-frame';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Text } from '@pkgs/ui-root-client-ts/text';
import { createMemo, createSignal, Show } from 'solid-js';
import { cardName, heartsSeatName } from './hearts-copy';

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
  const summary = () => {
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
  };
  return {
    reviewing,
    shown,
    summary,
    index,
    count,
    cursor,
    setCursor,
    trickVisible,
  };
}

export function TrickReview(props: {
  review: ReturnType<typeof useTrickReview>;
}) {
  return (
    <Show when={props.review.count() > 0}>
      <StackVertical
        gap="sm"
        width="full"
        maxWidth="form"
        self="center"
        paddingX="xs"
      >
        <Button
          size="sm"
          variant={props.review.reviewing() ? 'solid' : 'outline'}
          title={props.review.reviewing() ? t`Back to table` : t`Review tricks`}
          onClick={() =>
            props.review.setCursor(
              props.review.reviewing() ? 0 : props.review.count() * 4
            )
          }
        />
        <Show when={props.review.reviewing()}>
          <StackHorizontal gap="xs" align="center">
            <Button
              size="sm"
              variant="outline"
              flex={1}
              title={t`Previous`}
              disabled={props.review.index() <= 1}
              onClick={() =>
                props.review.setCursor((props.review.index() - 1) * 4)
              }
            />
            <Text variant="label">{t`Trick ${props.review.index()} of ${props.review.count()}`}</Text>
            <Button
              size="sm"
              variant="outline"
              flex={1}
              title={t`Next`}
              disabled={props.review.index() >= props.review.count()}
              onClick={() =>
                props.review.setCursor((props.review.index() + 1) * 4)
              }
            />
          </StackHorizontal>
          <Text aria-live="polite">{props.review.summary()}</Text>
          <ReplayButton review={props.review} />
        </Show>
      </StackVertical>
    </Show>
  );
}

function ReplayButton(props: { review: ReturnType<typeof useTrickReview> }) {
  return (
    <Button
      size="sm"
      variant="outline"
      title={props.review.cursor() % 4 === 0 ? t`Replay trick` : t`Next card`}
      onClick={() =>
        props.review.setCursor(
          props.review.cursor() % 4 === 0
            ? props.review.cursor() - 3
            : props.review.cursor() + 1
        )
      }
    />
  );
}
