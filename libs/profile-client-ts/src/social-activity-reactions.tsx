import type { ActivityFeedItem } from '@libs/profile-shared-ts/social-result-queries';
import {
  REACTION_EMOJIS,
  type ReactionEmoji,
} from '@libs/profile-shared-ts/social-types';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { HeartIcon } from '@pkgs/ui-root-client-ts/icons';
import { Popover } from '@pkgs/ui-root-client-ts/popover';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { createSignal, For } from 'solid-js';

const REACTION_GLYPH: Readonly<Record<ReactionEmoji, string>> = {
  heart: '❤️',
  fire: '🔥',
  clap: '👏',
  trophy: '🏆',
  gg: 'GG',
};

function reactionCountOf(item: ActivityFeedItem, emoji: ReactionEmoji): number {
  return item.reactions.find((r) => r.emoji === emoji)?.count ?? 0;
}

function reactionLabel(emoji: ReactionEmoji, count: number): string {
  return count > 0
    ? `${REACTION_GLYPH[emoji]} ${String(count)}`
    : REACTION_GLYPH[emoji];
}

export function activeReactionsFor(
  item: ActivityFeedItem
): readonly ReactionEmoji[] {
  return REACTION_EMOJIS.filter(
    (emoji) => item.myReaction === emoji || reactionCountOf(item, emoji) > 0
  );
}

function ReactionOptionButton(props: {
  readonly item: ActivityFeedItem;
  readonly emoji: ReactionEmoji;
  readonly inactiveVariant: 'ghost' | 'outline';
  readonly onSelect: (emoji: ReactionEmoji) => void;
}): JSX.Element {
  const active = () => props.item.myReaction === props.emoji;
  const label = () =>
    reactionLabel(props.emoji, reactionCountOf(props.item, props.emoji));
  return (
    <Button
      title={label()}
      size="sm"
      variant={active() ? 'solid' : props.inactiveVariant}
      intent={active() ? 'primary' : 'neutral'}
      aria-pressed={active()}
      onClick={() => props.onSelect(props.emoji)}
    />
  );
}

export function ActivityReactionPicker(props: {
  readonly item: ActivityFeedItem;
  readonly ownerId: string;
  readonly onToggleReaction: (
    targetKey: string,
    targetOwnerId: string,
    emoji: ReactionEmoji
  ) => void;
}): JSX.Element {
  const { t } = useLingui();
  const [open, setOpen] = createSignal(false);
  return (
    <Popover
      label={t`Add reaction`}
      size="sm"
      placement="bottom-end"
      open={open()}
      onOpenChange={setOpen}
      trigger={(trigger) => (
        <Button
          title={t`React`}
          size="sm"
          variant="ghost"
          intent="neutral"
          icon={HeartIcon}
          aria-haspopup={trigger['aria-haspopup']}
          aria-expanded={trigger['aria-expanded']}
          onClick={trigger.onPress}
          dataSet={{ testid: `activity-react-${props.item.id}` }}
        />
      )}
    >
      <StackHorizontal wrap gap="xs">
        <For each={REACTION_EMOJIS}>
          {(emoji) => (
            <ReactionOptionButton
              item={props.item}
              emoji={emoji}
              inactiveVariant="ghost"
              onSelect={(chosen) => {
                props.onToggleReaction(
                  props.item.targetKey,
                  props.ownerId,
                  chosen
                );
                setOpen(false);
              }}
            />
          )}
        </For>
      </StackHorizontal>
    </Popover>
  );
}

export function ActiveReactionsRow(props: {
  readonly item: ActivityFeedItem;
  readonly ownerId: string;
  readonly activeEmojis: readonly ReactionEmoji[];
  readonly onToggleReaction: (
    targetKey: string,
    targetOwnerId: string,
    emoji: ReactionEmoji
  ) => void;
}): JSX.Element {
  return (
    <StackHorizontal wrap gap="xs">
      <For each={props.activeEmojis}>
        {(emoji) => (
          <ReactionOptionButton
            item={props.item}
            emoji={emoji}
            inactiveVariant="outline"
            onSelect={(chosen) =>
              props.onToggleReaction(
                props.item.targetKey,
                props.ownerId,
                chosen
              )
            }
          />
        )}
      </For>
    </StackHorizontal>
  );
}
