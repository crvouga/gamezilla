import { useTimers } from '@pkgs/clock-client-ts/solid';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Badge, type BadgeSize } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { Divider } from '@pkgs/ui-root-client-ts/divider';
import {
  ClockIcon,
  CopyIcon,
  EllipsisIcon,
  Gamepad2Icon,
  LogOutIcon,
  PowerIcon,
  SquarePenIcon,
} from '@pkgs/ui-root-client-ts/icons';
import {
  type OverflowMenuAction,
  OverflowMenuButton,
} from '@pkgs/ui-root-client-ts/overflow-menu-button';
import { useRelativeTimeLabel } from '@pkgs/ui-root-client-ts/relative-time';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, onCleanup, Show } from 'solid-js';
import {
  nonEmptyCardFact,
  type SpaceCardDetailsData,
  type SpaceCardQuickActions,
} from './space-card-types';

export const SpaceCardTestIds = {
  game: (spaceId: string) => `space-lobby-game-${spaceId}`,
  startedAt: (spaceId: string) => `space-lobby-started-at-${spaceId}`,
  menu: (spaceId: string) => `space-lobby-menu-${spaceId}`,
  stop: (spaceId: string) => `space-lobby-stop-${spaceId}`,
  leave: (spaceId: string) => `space-lobby-leave-${spaceId}`,
  rename: (spaceId: string) => `space-lobby-rename-${spaceId}`,
  copyLink: (spaceId: string) => `space-lobby-copy-link-${spaceId}`,
} as const;

function SpaceStartedBadge(props: {
  readonly spaceId: string;
  readonly at: string;
  readonly size: BadgeSize;
}): JSX.Element {
  const { t } = useLingui();
  const ago = useRelativeTimeLabel(() => props.at);
  return (
    <Badge
      label={t`Started ${ago()}`}
      icon={ClockIcon}
      intent="neutral"
      size={props.size}
      dataSet={{ testid: SpaceCardTestIds.startedAt(props.spaceId) }}
    />
  );
}

/**
 * The game currently being played and when the space started, rendered as
 * scannable tags. Renders nothing when neither fact is known.
 */
export function SpaceCardFacts(props: {
  readonly space: SpaceCardDetailsData;
  readonly size: BadgeSize;
}): JSX.Element {
  const game = (): string | null => nonEmptyCardFact(props.space.gameTitle);
  const startedAt = (): string | null =>
    nonEmptyCardFact(props.space.startedAt);
  return (
    <Show when={game() !== null || startedAt() !== null}>
      <StackHorizontal wrap align="center" gap="xs">
        <Show when={game()} keyed>
          {(title) => (
            <Badge
              label={title}
              icon={Gamepad2Icon}
              intent="brand"
              size={props.size}
              dataSet={{
                testid: SpaceCardTestIds.game(props.space.spaceId),
              }}
            />
          )}
        </Show>
        <Show when={startedAt()} keyed>
          {(at) => (
            <SpaceStartedBadge
              spaceId={props.space.spaceId}
              at={at}
              size={props.size}
            />
          )}
        </Show>
      </StackHorizontal>
    </Show>
  );
}

const COPY_CONFIRM_MS = 1200;

function CopySpaceLinkButton(props: {
  readonly spaceId: string;
  readonly onCopyLink: (spaceId: string) => Promise<void> | void;
}): JSX.Element {
  const { t } = useLingui();
  const timers = useTimers();
  const [copied, setCopied] = createSignal(false);
  let timer: ReturnType<typeof timers.setTimeout> | null = null;
  onCleanup(() => {
    if (timer !== null) timers.clearTimeout(timer);
  });
  const handleCopy = (): void => {
    void Promise.resolve(props.onCopyLink(props.spaceId)).then(
      () => {
        setCopied(true);
        if (timer !== null) timers.clearTimeout(timer);
        timer = timers.setTimeout(() => setCopied(false), COPY_CONFIRM_MS);
      },
      () => {
        setCopied(false);
      }
    );
  };
  return (
    <Button
      title={copied() ? t`Copied` : t`Copy link`}
      size="sm"
      intent="neutral"
      variant="ghost"
      icon={CopyIcon}
      onClick={handleCopy}
      dataSet={{ testid: SpaceCardTestIds.copyLink(props.spaceId) }}
    />
  );
}

type CardActionFlags = {
  readonly showCopy: boolean;
  readonly showRename: boolean;
  readonly showStop: boolean;
  readonly showLeave: boolean;
  readonly any: boolean;
};

function cardActionFlags(
  space: SpaceCardDetailsData,
  actions: SpaceCardQuickActions | undefined
): CardActionFlags {
  const showCopy = actions?.onCopyLink !== undefined;
  const showRename =
    space.canRename === true && actions?.onRename !== undefined;
  const showStop = space.canStop === true && actions?.onStop !== undefined;
  const showLeave =
    !showStop && space.canLeave === true && actions?.onLeave !== undefined;
  return {
    showCopy,
    showRename,
    showStop,
    showLeave,
    any: showCopy || showRename || showStop || showLeave,
  };
}

function SpaceCardExitButton(props: {
  readonly spaceId: string;
  readonly flags: CardActionFlags;
  readonly actions?: SpaceCardQuickActions | undefined;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <>
      <Show when={props.flags.showStop}>
        <Button
          title={t`Stop`}
          aria-label={t`Stop space`}
          size="sm"
          intent="danger"
          variant="outline"
          icon={PowerIcon}
          onClick={() => props.actions?.onStop?.(props.spaceId)}
          dataSet={{ testid: SpaceCardTestIds.stop(props.spaceId) }}
        />
      </Show>
      <Show when={props.flags.showLeave}>
        <Button
          title={t`Leave`}
          aria-label={t`Leave space`}
          size="sm"
          intent="danger"
          variant="outline"
          icon={LogOutIcon}
          onClick={() => props.actions?.onLeave?.(props.spaceId)}
          dataSet={{ testid: SpaceCardTestIds.leave(props.spaceId) }}
        />
      </Show>
    </>
  );
}

/**
 * Quick-action footer for a desktop space card: Copy link and Rename on the
 * leading side, Stop or Leave on the trailing side. Sits outside the card's
 * Pressable so clicking a quick action never opens the space.
 */
export function SpaceCardActionsBar(props: {
  readonly space: SpaceCardDetailsData;
  readonly actions?: SpaceCardQuickActions | undefined;
}): JSX.Element {
  const { t } = useLingui();
  const flags = createMemo(() => cardActionFlags(props.space, props.actions));
  return (
    <Show when={flags().any}>
      <Divider />
      <StackHorizontal
        paddingX="lg"
        paddingY="sm"
        align="center"
        justify="between"
        gap="sm"
      >
        <StackHorizontal align="center" gap="xs" wrap>
          <Show when={props.actions?.onCopyLink} keyed>
            {(onCopyLink) => (
              <CopySpaceLinkButton
                spaceId={props.space.spaceId}
                onCopyLink={onCopyLink}
              />
            )}
          </Show>
          <Show when={flags().showRename}>
            <Button
              title={t`Rename`}
              size="sm"
              intent="neutral"
              variant="ghost"
              icon={SquarePenIcon}
              onClick={() => props.actions?.onRename?.(props.space.spaceId)}
              dataSet={{
                testid: SpaceCardTestIds.rename(props.space.spaceId),
              }}
            />
          </Show>
        </StackHorizontal>
        <SpaceCardExitButton
          spaceId={props.space.spaceId}
          flags={flags()}
          actions={props.actions}
        />
      </StackHorizontal>
    </Show>
  );
}

type CardMenuLabels = {
  readonly copyLink: string;
  readonly renameSpace: string;
  readonly leaveSpace: string;
  readonly stopSpace: string;
};

function buildSpaceCardMenuActions(
  spaceId: string,
  flags: CardActionFlags,
  actions: SpaceCardQuickActions | undefined,
  labels: CardMenuLabels
): readonly OverflowMenuAction[] {
  const leading: OverflowMenuAction[] = [];
  if (flags.showCopy) {
    leading.push({
      id: 'copy-link',
      label: labels.copyLink,
      icon: CopyIcon,
      onClick: () => {
        void actions?.onCopyLink?.(spaceId);
      },
      dataSet: { testid: SpaceCardTestIds.copyLink(spaceId) },
    });
  }
  if (flags.showRename) {
    leading.push({
      id: 'rename',
      label: labels.renameSpace,
      icon: SquarePenIcon,
      onClick: () => actions?.onRename?.(spaceId),
      dataSet: { testid: SpaceCardTestIds.rename(spaceId) },
    });
  }
  const exit: OverflowMenuAction[] = [];
  if (flags.showLeave) {
    exit.push({
      id: 'leave',
      label: labels.leaveSpace,
      icon: LogOutIcon,
      tone: 'destructive',
      onClick: () => actions?.onLeave?.(spaceId),
      dataSet: { testid: SpaceCardTestIds.leave(spaceId) },
    });
  }
  if (flags.showStop) {
    exit.push({
      id: 'stop',
      label: labels.stopSpace,
      icon: PowerIcon,
      tone: 'destructive',
      onClick: () => actions?.onStop?.(spaceId),
      dataSet: { testid: SpaceCardTestIds.stop(spaceId) },
    });
  }
  if (leading.length > 0 && exit.length > 0) {
    const last = leading[leading.length - 1];
    if (last !== undefined)
      leading[leading.length - 1] = { ...last, endsGroup: true };
  }
  return [...leading, ...exit];
}

/**
 * Compact overflow menu ("…") for a phone space row, offering the same
 * quick actions as {@link SpaceCardActionsBar} without crowding the row.
 */
export function SpaceCardActionsMenu(props: {
  readonly space: SpaceCardDetailsData;
  readonly actions?: SpaceCardQuickActions | undefined;
}): JSX.Element {
  const { t } = useLingui();
  const menuActions = createMemo(() =>
    buildSpaceCardMenuActions(
      props.space.spaceId,
      cardActionFlags(props.space, props.actions),
      props.actions,
      {
        copyLink: t`Copy link`,
        renameSpace: t`Rename`,
        leaveSpace: t`Leave space`,
        stopSpace: t`Stop space`,
      }
    )
  );
  return (
    <Show when={menuActions().length > 0}>
      <StackVertical paddingEnd="sm">
        <OverflowMenuButton
          aria-label={t`More`}
          icon={EllipsisIcon}
          size="sm"
          width="sm"
          actions={menuActions()}
          dataSet={{ testid: SpaceCardTestIds.menu(props.space.spaceId) }}
        />
      </StackVertical>
    </Show>
  );
}
