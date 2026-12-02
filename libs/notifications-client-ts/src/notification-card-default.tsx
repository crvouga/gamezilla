import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import type { Notification } from '@libs/notifications-shared-ts/notification';
import type {
  NotificationAction,
  NotificationCardActions,
} from '@libs/notifications-shared-ts/notification-action';
import { notificationTimeCritical } from '@libs/notifications-shared-ts/notifications-sections';
import { DeviceAvatar } from '@libs/profile-client-ts/device-avatar';
import { parseAvatarConfig } from '@libs/profile-shared-ts/avatar-config';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Avatar } from '@pkgs/ui-root-client-ts/avatar';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { Icon } from '@pkgs/ui-root-client-ts/icon';
import { ClockIcon } from '@pkgs/ui-root-client-ts/icons';
import { Pressable } from '@pkgs/ui-root-client-ts/pressable';
import { useRelativeTimeLabel } from '@pkgs/ui-root-client-ts/relative-time';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { StatusDot } from '@pkgs/ui-root-client-ts/status-dot';
import { P } from '@pkgs/ui-root-client-ts/text';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createMemo, For, Show } from 'solid-js';

import { InboxCardMenu } from './inbox-card-menu';
import {
  NotificationActionButton,
  primaryNotificationActionId,
} from './notification-action-button';
import { displayNotification } from './notification-display';

const LEADING_SIZE = 'md';

const UNREAD_DOT_SIZE = 'sm';

function cardState(unread: boolean): ComponentDataSet {
  return { 'inbox-state': unread ? 'waiting' : 'opened' };
}

function DefaultLeading(props: {
  readonly interaction: Notification;
}): JSX.Element {
  return (
    <Show
      when={props.interaction.avatar}
      keyed
      fallback={<Avatar size={LEADING_SIZE} />}
    >
      {(avatar) => (
        <DeviceAvatar
          avatarConfig={parseAvatarConfig(avatar.avatarConfig ?? null)}
          seedFallback={avatar.fallbackLabel.replace(/^@/, '')}
          name={avatar.fallbackLabel}
          size={LEADING_SIZE}
        />
      )}
    </Show>
  );
}

function metaLine(parts: readonly (string | undefined)[]): string {
  return parts
    .filter((part): part is string => part !== undefined && part.length > 0)
    .join(' · ');
}

function CardTitle(props: {
  readonly title: string;
  readonly inactive: boolean;
}): JSX.Element {
  return (
    <P variant="body" tone={props.inactive ? 'secondary' : undefined} lines={3}>
      {props.title}
    </P>
  );
}

function TimeCriticalLine(props: { readonly text: string }): JSX.Element {
  return (
    <StackHorizontal
      align="center"
      gap="xs"
      dataSet={{ 'inbox-urgency': 'time-critical' }}
    >
      <Icon icon={ClockIcon} size="sm" tone="warning" />
      <P variant="label" tone="warning" lines={2}>
        {props.text}
      </P>
    </StackHorizontal>
  );
}

function CardMeta(props: { readonly interaction: Notification }): JSX.Element {
  const relative = useRelativeTimeLabel(() => props.interaction.createdAt);
  const meta = createMemo(() =>
    metaLine([relative(), props.interaction.subtitle])
  );
  return (
    <P variant="caption" testId="notification-card-meta">
      {meta()}
    </P>
  );
}

function InteractionRowText(props: {
  readonly interaction: Notification;
  readonly inactive: boolean;
  readonly showMeta: boolean;
}): JSX.Element {
  const body = (): string | undefined =>
    props.interaction.body !== undefined && props.interaction.body.length > 0
      ? props.interaction.body
      : undefined;
  return (
    <StackVertical grow>
      <CardTitle title={props.interaction.title} inactive={props.inactive} />
      <Show when={props.showMeta}>
        <CardMeta interaction={props.interaction} />
      </Show>
      <Show when={body()} keyed>
        {(text) => (
          <Show
            when={notificationTimeCritical(props.interaction)}
            fallback={
              <P variant="caption" lines={2}>
                {text}
              </P>
            }
          >
            <TimeCriticalLine text={text} />
          </Show>
        )}
      </Show>
    </StackVertical>
  );
}

function CardHeadline(props: {
  readonly interaction: Notification;
  readonly inactive: boolean;
  readonly showMeta: boolean;
  readonly onOpen: (() => void) | undefined;
  readonly testId: string | undefined;
  readonly dataSet: ComponentDataSet | undefined;
}): JSX.Element {
  return (
    <Show
      when={props.onOpen}
      keyed
      fallback={
        <InteractionRowText
          interaction={props.interaction}
          inactive={props.inactive}
          showMeta={props.showMeta}
        />
      }
    >
      {(open) => (
        <Pressable
          direction="horizontal"
          align="start"
          grow
          shape="control"
          onPress={open}
          testId={props.testId}
          dataSet={props.dataSet}
        >
          <InteractionRowText
            interaction={props.interaction}
            inactive={props.inactive}
            showMeta={props.showMeta}
          />
        </Pressable>
      )}
    </Show>
  );
}

function UnavailableAnswer(props: { readonly reason: string }): JSX.Element {
  return (
    <StackVertical>
      <Badge
        label={props.reason}
        intent="neutral"
        dataSet={{ 'inbox-answer': 'unavailable' }}
      />
    </StackVertical>
  );
}

function everyAnswerUnavailable(
  actions: readonly NotificationAction[]
): boolean {
  return (
    actions.length > 0 && actions.every((action) => action.disabled === true)
  );
}

function CardAnswers(props: {
  readonly interaction: Notification;
  readonly actions: NotificationCardActions;
  readonly inline: readonly NotificationAction[];
  readonly actionTestID?:
    | ((action: NotificationAction) => string | undefined)
    | undefined;
}): JSX.Element {
  const primaryId = createMemo(() =>
    props.interaction.category === 'action_required'
      ? primaryNotificationActionId(props.inline)
      : undefined
  );
  return (
    <For each={props.inline}>
      {(action) => (
        <Show
          when={action.disabled === true ? action.disabledReason : undefined}
          keyed
          fallback={
            <NotificationActionButton
              interaction={props.interaction}
              action={action}
              actions={props.actions}
              emphasis={action.id === primaryId() ? 'primary' : 'secondary'}
              testID={props.actionTestID?.(action)}
            />
          }
        >
          {(reason) => <UnavailableAnswer reason={reason} />}
        </Show>
      )}
    </For>
  );
}

function CardOpenAnswer(props: {
  readonly label: string | undefined;
  readonly onOpen: (() => void) | undefined;
}): JSX.Element {
  return (
    <Show when={props.onOpen} keyed>
      {(open) => (
        <Show when={props.label} keyed>
          {(label) => (
            <Button
              title={label}
              size="sm"
              intent="neutral"
              variant="outline"
              onClick={open}
            />
          )}
        </Show>
      )}
    </Show>
  );
}

function CardMenu(props: {
  readonly interaction: Notification;
  readonly actions: NotificationCardActions;
  readonly cardTestID: string | undefined;
}): JSX.Element {
  return (
    <Show when={props.cardTestID} keyed>
      {(cardTestID) => (
        <StackVertical>
          <InboxCardMenu
            cardTestId={cardTestID}
            onArchive={() => {
              void props.actions.archive(props.interaction.id);
            }}
          />
        </StackVertical>
      )}
    </Show>
  );
}

function openStepLabel(
  inline: readonly NotificationAction[],
  openLabel: string | undefined
): string | undefined {
  return inline.length === 0 ? openLabel : undefined;
}

function hasAnswerRow(
  inline: readonly NotificationAction[],
  openLabel: string | undefined,
  onOpen: (() => void) | undefined
): boolean {
  return (
    inline.length > 0 ||
    (openStepLabel(inline, openLabel) !== undefined && onOpen !== undefined)
  );
}

function CardActionsRow(props: {
  readonly interaction: Notification;
  readonly actions: NotificationCardActions;
  readonly inline: readonly NotificationAction[];
  readonly openLabel: string | undefined;
  readonly onOpen: (() => void) | undefined;
  readonly actionTestID?:
    | ((action: NotificationAction) => string | undefined)
    | undefined;
  readonly beside?: boolean | undefined;
  readonly trailing?: JSX.Element | undefined;
}): JSX.Element {
  return (
    <Show when={hasAnswerRow(props.inline, props.openLabel, props.onOpen)}>
      <StackHorizontal align="center" gap="sm" wrap={props.beside !== true}>
        <CardAnswers
          interaction={props.interaction}
          actions={props.actions}
          inline={props.inline}
          actionTestID={props.actionTestID}
        />
        <CardOpenAnswer
          label={openStepLabel(props.inline, props.openLabel)}
          onOpen={props.onOpen}
        />
        {props.trailing}
      </StackHorizontal>
    </Show>
  );
}

function UnreadGutter(props: { readonly unread: boolean }): JSX.Element {
  const { t } = useLingui();
  return (
    <StackVertical paddingTop="md">
      <Show
        when={props.unread}
        fallback={<StatusDot color="transparent" size={UNREAD_DOT_SIZE} />}
      >
        <StatusDot
          status="unread"
          size={UNREAD_DOT_SIZE}
          label={t`Unread`}
          dataSet={{ 'inbox-unread': 'true' }}
        />
      </Show>
    </StackVertical>
  );
}

function CardBody(props: {
  readonly wide: boolean;
  readonly headline: () => JSX.Element;
  readonly answers: (beside: boolean) => JSX.Element;
  readonly menu: () => JSX.Element;
}): JSX.Element {
  return (
    <Show
      when={props.wide}
      fallback={
        <StackVertical grow shrink gap="sm">
          <StackHorizontal align="start" gap="md">
            {props.headline()}
            {props.menu()}
          </StackHorizontal>
          {props.answers(false)}
        </StackVertical>
      }
    >
      <StackVertical grow shrink>
        {props.headline()}
      </StackVertical>
      {props.answers(true)}
      {props.menu()}
    </Show>
  );
}

export type NotificationCardDefaultProps = {
  readonly interaction: Notification;
  readonly actions: NotificationCardActions;
  /** Opens the deep-link / profile when the card's words are pressed. */
  readonly onOpen?: (() => void) | undefined;
  /**
   * What pressing the card's words does instead of {@link onOpen}, for a sub
   * that handles its own cards (a decision dialog, say).
   */
  readonly onPress?: (() => void) | undefined;
  /**
   * When false, hides published action buttons.
   * Defaults to true.
   */
  readonly showInlineActions?: boolean | undefined;
  readonly leading?: JSX.Element | undefined;
  readonly actionTestID?:
    | ((action: NotificationAction) => string | undefined)
    | undefined;
  /** Addresses the card; also gives it the "…" menu with Archive. */
  readonly testID?: string | undefined;
  /**
   * The explicit next step's label on a card that waits on the person but
   * shows no answers ("Respond"). Defaults to "Open" for such a card.
   */
  readonly openLabel?: string | undefined;
};

/**
 * The inbox's card for one notification, in one compact anatomy: the face;
 * a column whose words wrap (and open the notification) — the title, led
 * by the accent unread dot while it waits on the person, then one caption
 * line saying when and what ("1h ago · Space invite"; on a phone, at the end
 * of the answers' row when the card has answers) — and, beneath on a
 * phone or beside the words on a desktop, the card's answers (the main answer as the solid pill, other choices as
 * outlines, an unavailable answer as its reason in a neutral tag) or, when
 * it waits on the person without answers of its own, one explicit Open
 * pill; and a quiet "…" menu holding Archive at the top trailing corner. A card
 * whose every answer is unavailable (a full space) is plainly inactive:
 * its words drop to the secondary ink and lose their unread dot and
 * weight. The words take the width left beside the fixed-size menu, so
 * a long title wraps instead of pushing a control off the edge.
 *
 * A card with no answers of its own is pressed by its `testID`; a card with
 * answers is addressed by `testID` and opened by `${testID}-open`.
 */
type CardMode = ReturnType<typeof useLayoutMode>;

/** What the card's parts read: its props, the moderated copy and the layout. */
type CardView = {
  readonly props: NotificationCardDefaultProps;
  readonly shown: () => Notification;
  readonly inline: () => readonly NotificationAction[];
  readonly inactive: () => boolean;
  readonly open: () => (() => void) | undefined;
  readonly idOnWords: () => boolean;
  readonly wordsTestId: () => string | undefined;
  readonly openLabel: () => string | undefined;
  readonly state: () => ComponentDataSet | undefined;
  readonly mode: CardMode;
  readonly metaOnAnswers: () => boolean;
};

function cardView(
  props: NotificationCardDefaultProps,
  moderation: ReturnType<typeof useModeration>,
  mode: CardMode,
  defaultOpenLabel: () => string
): CardView {
  const shown = createMemo(() =>
    displayNotification(moderation(), props.interaction)
  );
  const inline = createMemo((): readonly NotificationAction[] =>
    (props.showInlineActions ?? true) ? props.interaction.actions : []
  );
  const inactive = (): boolean => everyAnswerUnavailable(inline());
  const open = (): (() => void) | undefined => props.onPress ?? props.onOpen;
  const idOnWords = (): boolean =>
    open() !== undefined && inline().length === 0;
  const wordsTestId = (): string | undefined => {
    if (props.testID === undefined || open() === undefined) return undefined;
    return idOnWords() ? props.testID : `${props.testID}-open`;
  };
  const openLabel = (): string | undefined =>
    props.interaction.category === 'action_required'
      ? (props.openLabel ?? defaultOpenLabel())
      : undefined;
  const state = (): ComponentDataSet | undefined =>
    props.testID === undefined
      ? undefined
      : cardState(props.interaction.isUnread);
  const metaOnAnswers = (): boolean =>
    mode() !== 'wide' && hasAnswerRow(inline(), openLabel(), open());
  return {
    props,
    shown,
    inline,
    inactive,
    open,
    idOnWords,
    wordsTestId,
    openLabel,
    state,
    mode,
    metaOnAnswers,
  };
}

function cardHeadline(view: CardView): JSX.Element {
  return (
    <CardHeadline
      interaction={view.shown()}
      inactive={view.inactive()}
      showMeta={!view.metaOnAnswers()}
      onOpen={view.open()}
      testId={view.wordsTestId()}
      dataSet={view.idOnWords() ? view.state() : undefined}
    />
  );
}

function cardMenu(props: NotificationCardDefaultProps): JSX.Element {
  return (
    <CardMenu
      interaction={props.interaction}
      actions={props.actions}
      cardTestID={props.testID}
    />
  );
}

function cardAnswers(view: CardView, beside: boolean): JSX.Element {
  return (
    <CardActionsRow
      interaction={view.props.interaction}
      actions={view.props.actions}
      inline={view.inline()}
      openLabel={view.openLabel()}
      onOpen={view.open()}
      actionTestID={view.props.actionTestID}
      beside={beside}
      trailing={
        <Show when={view.metaOnAnswers()}>
          <CardMeta interaction={view.shown()} />
        </Show>
      }
    />
  );
}

export function NotificationCardDefault(
  props: NotificationCardDefaultProps
): JSX.Element {
  const { t } = useLingui();
  const view = cardView(props, useModeration(), useLayoutMode(), () => t`Open`);

  return (
    <StackHorizontal
      align={view.mode() === 'wide' ? 'center' : 'start'}
      gap="md"
      paddingY="md"
      testId={view.idOnWords() ? undefined : props.testID}
      dataSet={view.idOnWords() ? undefined : view.state()}
    >
      <UnreadGutter unread={view.shown().isUnread && !view.inactive()} />
      {props.leading ?? <DefaultLeading interaction={view.shown()} />}
      <CardBody
        wide={view.mode() === 'wide'}
        headline={() => cardHeadline(view)}
        answers={(beside) => cardAnswers(view, beside)}
        menu={() => cardMenu(props)}
      />
    </StackHorizontal>
  );
}
