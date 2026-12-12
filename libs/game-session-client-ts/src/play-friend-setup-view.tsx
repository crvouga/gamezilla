import { GameActionButton } from '@pkgs/game-ui-client-ts/game-action-button';
import { GameModeCard } from '@pkgs/game-ui-client-ts/game-lobby';
import { GameSeatSwatch } from '@pkgs/game-ui-client-ts/game-seat-swatch';
import { GameActions } from '@pkgs/game-ui-client-ts/game-section';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Badge, HostBadge } from '@pkgs/ui-root-client-ts/badge';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { LockIcon, SlidersHorizontalIcon } from '@pkgs/ui-root-client-ts/icons';
import { TimeControlArt } from '@pkgs/ui-root-client-ts/illustration';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { For, Match, Show, Switch } from 'solid-js';
import {
  FrameHolderAvatar,
  FrameHolderName,
  FramePersonName,
} from './game-frame-people';
import { FrameLobbyPage } from './game-frame-shell';
import {
  type FrameFillSeat,
  FrameStartView,
} from './game-frame-start-line-view';
import { FrameClockWords } from './game-frame-status-view';
import type {
  FrameOptions,
  FrameSetup,
  FrameSetupSeat,
} from './game-frame-view-types';
import type { FramePlaceProps } from './game-session-screen-view';

type Props = FramePlaceProps;

const SEAT_AVATAR_SIZE = 'lg';

function showsReadiness(seat: FrameSetupSeat): boolean {
  const kind = seat.holder.kind;
  return kind === 'person' || kind === 'local';
}

function SeatTags(props: { readonly seat: FrameSetupSeat }): JSX.Element {
  return (
    <>
      <Show when={props.seat.host}>
        <HostBadge
          size="sm"
          dataSet={{ testid: `game-session-${props.seat.side}-host` }}
        />
      </Show>
      <Show when={props.seat.visiting}>
        <Badge
          intent="info"
          size="sm"
          label={<Trans>You · guest</Trans>}
          dataSet={{ testid: `game-session-${props.seat.side}-you` }}
        />
      </Show>
    </>
  );
}

function SeatFacts(props: { readonly seat: FrameSetupSeat }): JSX.Element {
  return (
    <StackHorizontal gap="sm" align="center" wrap>
      <StackHorizontal gap="sm" align="center">
        <GameSeatSwatch look={props.seat.swatch} />
        <Text variant="caption" lines={1}>
          {props.seat.sideLabel}
        </Text>
      </StackHorizontal>
      <Show when={props.seat.clock}>
        {(clock) => (
          <Text
            variant="caption"
            testId={`game-session-${props.seat.side}-clock`}
          >
            · {clock().value}
          </Text>
        )}
      </Show>
    </StackHorizontal>
  );
}

function SeatState(props: { readonly seat: FrameSetupSeat }): JSX.Element {
  const kind = () => props.seat.holder.kind;
  return (
    <Switch>
      <Match when={showsReadiness(props.seat) && props.seat.ready}>
        <Badge intent="success" tone="solid" label={<Trans>Ready</Trans>} />
      </Match>
      <Match when={showsReadiness(props.seat)}>
        <Badge intent="neutral" label={<Trans>Not ready</Trans>} />
      </Match>
      <Match when={kind() === 'invitation'}>
        <Badge
          intent="warning"
          label={<Trans>Invited</Trans>}
          dataSet={{ testid: `game-session-${props.seat.side}-invited` }}
        />
      </Match>
      <Match when={kind() === 'open'}>
        <Badge intent="brand" label={<Trans>Open</Trans>} />
      </Match>
      <Match when={kind() === 'bot'}>
        <Badge intent="neutral" label={<Trans>Bot</Trans>} />
      </Match>
    </Switch>
  );
}

export function seatOpens(seat: FrameSetupSeat): boolean {
  return (
    seat.choices !== null ||
    seat.canSit ||
    seat.canLeave ||
    seat.invitation?.canAnswer === true ||
    seat.invitation?.canRevoke === true
  );
}

function SeatRow(
  props: Props & {
    readonly seat: FrameSetupSeat;
    readonly versus: boolean;
  }
): JSX.Element {
  const side = () => props.seat.side;
  return (
    <MenuRow
      leading={
        <FrameHolderAvatar
          holder={props.seat.holder}
          plainName={props.seat.plainName}
          size={SEAT_AVATAR_SIZE}
          setup
          people={props.people}
        />
      }
      title={
        <StackHorizontal gap="sm" align="center">
          <Show when={props.versus}>
            <Text variant="inherit" tone="secondary">
              <Trans>vs</Trans>
            </Text>
          </Show>
          <Text
            variant="inherit"
            lines={1}
            testId={`game-session-${side()}-person`}
          >
            <FrameHolderName
              holder={props.seat.holder}
              plainName={props.seat.plainName}
              people={props.people}
            />
          </Text>
          <StackHorizontal gap="sm" align="center">
            <SeatTags seat={props.seat} />
          </StackHorizontal>
        </StackHorizontal>
      }
      caption={<SeatFacts seat={props.seat} />}
      value={<SeatState seat={props.seat} />}
      onClick={
        seatOpens(props.seat)
          ? () => props.onOpen({ screen: 'seat', side: side() })
          : undefined
      }
      dataSet={{
        testid: seatOpens(props.seat)
          ? `game-session-${side()}-choices`
          : `game-session-${side()}`,
      }}
    />
  );
}

function OwnInvitation(
  props: Props & { readonly seat: FrameSetupSeat }
): JSX.Element {
  const side = () => props.seat.side;
  return (
    <Show when={props.seat.invitation?.mine ? props.seat.invitation : null}>
      {(invitation) => (
        <Notice tone="info">
          <StackVertical gap="md">
            <P role="status" testId={`game-session-${side()}-invitation`}>
              <FramePersonName
                person={invitation().inviter}
                plainName={invitation().inviterName}
                people={props.people}
                bold
              />{' '}
              <Trans>invites you to play {props.seat.sideLabel}.</Trans>
            </P>
          </StackVertical>
        </Notice>
      )}
    </Show>
  );
}

function InvitationAnswer(
  props: Props & { readonly setup: FrameSetup }
): JSX.Element {
  const seat = () =>
    props.setup.seats.find(
      (each) =>
        each.invitation?.mine === true && each.invitation.canAnswer === true
    );
  return (
    <Show when={seat()}>
      {(own) => (
        <GameActions sizing="fill">
          <GameActionButton
            title={<Trans>Accept</Trans>}
            variant="solid"
            size="lg"
            dataSet={{ testid: `game-session-${own().side}-accept` }}
            operation={() =>
              props.onChoose({ operation: 'accept', side: own().side })
            }
          />
          <GameActionButton
            title={<Trans>Decline</Trans>}
            size="lg"
            dataSet={{ testid: `game-session-${own().side}-decline` }}
            operation={() =>
              props.onChoose({ operation: 'decline', side: own().side })
            }
          />
        </GameActions>
      )}
    </Show>
  );
}

function optionsSummary(options: FrameOptions): string {
  return options.groups
    .map((group) => {
      if (group.kind === 'count') return String(group.read(options.position));
      const value = group.read(options.position);
      return (
        group.options.find((choice) => choice.value === value)?.label() ?? value
      );
    })
    .join(' · ');
}

type FriendSetupProps = Props & { readonly setup: FrameSetup };

function PrivateSetupStatus(props: {
  readonly complete: boolean;
}): JSX.Element {
  return (
    <Text
      variant="inherit"
      role="status"
      dataSet={{ testid: 'game-session-setup-status' }}
    >
      <Show
        when={props.complete}
        fallback={
          <Trans>
            <VisuallyHidden>Your private setup is </VisuallyHidden>
            incomplete<VisuallyHidden>.</VisuallyHidden>
          </Trans>
        }
      >
        <Trans>
          <VisuallyHidden>Your private setup is </VisuallyHidden>
          complete<VisuallyHidden>.</VisuallyHidden>
        </Trans>
      </Show>
    </Text>
  );
}

function PrivateSetupRow(props: FriendSetupProps): JSX.Element {
  return (
    <Show when={props.setup.privateSetup}>
      {(own) => (
        <MenuRow
          leading={<LockIcon size="md" />}
          title={<Trans>Your private setup</Trans>}
          caption={<Trans>Only you see it</Trans>}
          value={<PrivateSetupStatus complete={own().complete} />}
          onClick={() => props.onOpen({ screen: 'private-setup' })}
          dataSet={{ testid: 'game-session-setup-open' }}
        />
      )}
    </Show>
  );
}

function AgreedRows(
  props: Props & { readonly setup: FrameSetup }
): JSX.Element {
  const options = () => props.setup.options;
  const rules = (): FrameOptions | null => {
    const shown = options();
    return shown !== null && (shown.groups.length > 0 || shown.players !== null)
      ? shown
      : null;
  };
  return (
    <Show when={rules() !== null || props.setup.privateSetup !== null}>
      <MenuSection title={<Trans>Game</Trans>}>
        <Show when={rules()}>
          {(shown) => (
            <MenuRow
              leading={<SlidersHorizontalIcon size="md" />}
              iconTone="info"
              title={<Trans>Options</Trans>}
              value={optionsSummary(shown())}
              onClick={() => props.onOpen({ screen: 'options' })}
              dataSet={{ testid: 'game-session-rules' }}
            />
          )}
        </Show>
        <PrivateSetupRow {...props} />
      </MenuSection>
    </Show>
  );
}

function seated(seats: readonly FrameSetupSeat[]): boolean {
  return seats.some((seat) => seat.own);
}

function ClockRow(props: Props & { readonly setup: FrameSetup }): JSX.Element {
  return (
    <Show when={props.setup.options?.clock}>
      {(clock) => (
        <MenuSection>
          <MenuRow
            leading={<TimeControlArt />}
            title={
              <FrameClockWords
                minutes={clock().minutes}
                increment={clock().increment}
              />
            }
            caption={<Trans>Clock and sides</Trans>}
            onClick={() => props.onOpen({ screen: 'clock' })}
            dataSet={{ testid: 'game-session-options' }}
          />
        </MenuSection>
      )}
    </Show>
  );
}

function seatedCount(seats: readonly FrameSetupSeat[]): number {
  return seats.filter((seat) => {
    const kind = seat.holder.kind;
    return kind === 'person' || kind === 'bot' || kind === 'local';
  }).length;
}

function LobbyMode(props: Props & { readonly setup: FrameSetup }): JSX.Element {
  return (
    <GameModeCard
      eyebrow={
        <>
          <Trans>Play with friends</Trans>
          {'\u00a0· '}
          <Text variant="inherit" testId="game-session-unrated">
            <Trans>Unrated</Trans>
          </Text>
          <Show when={props.setup.options?.clock == null}>
            {'\u00a0· '}
            <FrameClockWords
              minutes={props.status?.minutes ?? 0}
              increment={props.status?.increment ?? 0}
            />
          </Show>
        </>
      }
      title={props.title}
      summary={props.goal}
      dataSet={{ testid: 'game-session-mode' }}
    />
  );
}

function fillSeatOf(
  props: Props & { readonly setup: FrameSetup }
): FrameFillSeat | undefined {
  const reason = props.setup.start.reason?.kind;
  if (reason !== 'open-seats' && reason !== 'incomplete') return undefined;
  const seat = props.setup.seats.find(
    (each) =>
      each.choices !== null &&
      (each.holder.kind === 'open' || each.holder.kind === 'closed')
  );
  const choices = seat?.choices;
  if (seat === undefined || choices == null) return undefined;
  return {
    invite: choices.invitees !== null,
    onOpen: () => props.onOpen({ screen: 'seat', side: seat.side }),
  };
}

function FriendTakeSeat(props: FriendSetupProps): JSX.Element {
  return (
    <>
      <InvitationAnswer {...props} setup={props.setup} />
      <Show when={props.setup.takeSeat}>
        {(side) => (
          <GameActionButton
            title={<Trans>Take a seat</Trans>}
            variant="solid"
            size="lg"
            dataSet={{ testid: 'game-session-take-seat' }}
            operation={() =>
              props.onChoose({ operation: 'claim', side: side() })
            }
          />
        )}
      </Show>
    </>
  );
}

function FriendStartDock(props: FriendSetupProps): JSX.Element {
  return (
    <FrameStartView
      start={props.setup.start}
      watching={
        props.setup.start.readiness === null &&
        props.setup.takeSeat === null &&
        !props.setup.seats.some((seat) => seat.invitation?.mine === true)
      }
      invitedTo={
        props.setup.seats.find((seat) => seat.invitation?.mine === true)
          ?.sideLabel
      }
      onChoose={props.onChoose}
      onReady={props.onReady}
      fillSeat={fillSeatOf(props)}
      offline={props.connection === 'needed'}
      onArrange={
        props.setup.privateSetup === null
          ? undefined
          : () => props.onOpen({ screen: 'private-setup' })
      }
      seat={<FriendTakeSeat {...props} />}
    />
  );
}

function FriendSeatsSection(props: FriendSetupProps): JSX.Element {
  return (
    <MenuSection
      title={
        <Trans>
          Players · {seatedCount(props.setup.seats)} of{' '}
          {props.setup.seats.length}
        </Trans>
      }
      dataSet={{ testid: 'game-session-setup-seats' }}
    >
      <For keyed={false} each={props.setup.seats}>
        {(seat) => (
          <SeatRow
            {...props}
            seat={seat()}
            versus={seated(props.setup.seats) && !seat().own}
          />
        )}
      </For>
    </MenuSection>
  );
}

export function PlayFriendSetupPlace(props: FriendSetupProps): JSX.Element {
  return (
    <FrameLobbyPage
      {...props}
      screenId="vs-human-setup"
      dock={<FriendStartDock {...props} />}
    >
      {props.otherGame}
      <LobbyMode {...props} />
      <ClockRow {...props} />
      <FriendSeatsSection {...props} />
      <AgreedRows {...props} />
      <Show when={props.play.canCancel}>
        <GameActions sizing="fill">
          <Button
            title={<Trans>Cancel game</Trans>}
            variant="ghost"
            intent="danger"
            size="md"
            onClick={() => props.onConfirm('cancel')}
            dataSet={{ testid: 'game-session-cancel' }}
          />
        </GameActions>
      </Show>
      <For each={props.setup.seats}>
        {(seat) => <OwnInvitation {...props} seat={seat} />}
      </For>
      <Show
        when={
          props.setup.seats.some((seat) => seat.invitation?.mine === true)
            ? null
            : props.setup.viewerNotice
        }
      >
        {(text) => (
          <P tone="secondary" testId="game-session-viewer">
            {text()}
          </P>
        )}
      </Show>
    </FrameLobbyPage>
  );
}
