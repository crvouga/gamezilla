import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { AvatarGroup } from '@pkgs/ui-root-client-ts/avatar-group';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Card } from '@pkgs/ui-root-client-ts/card';
import { ContentScreen } from '@pkgs/ui-root-client-ts/content-screen';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import { Divider } from '@pkgs/ui-root-client-ts/divider';
import { H2 } from '@pkgs/ui-root-client-ts/heading';
import { WifiOffIcon } from '@pkgs/ui-root-client-ts/icons';
import { GamesArt } from '@pkgs/ui-root-client-ts/illustration';
import { NameText } from '@pkgs/ui-root-client-ts/name-text';
import { Notice } from '@pkgs/ui-root-client-ts/notice';
import { Spinner } from '@pkgs/ui-root-client-ts/spinner';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P, Text } from '@pkgs/ui-root-client-ts/text';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import type { JSX } from '@solidjs/web';
import { For, Match, Show, Switch } from 'solid-js';
import type { SpaceCardData } from './space-card-view';
import {
  SpaceBadgeView,
  SpaceHostPhrase,
  spaceCardOthers,
} from './space-card-view';
import { SpaceHostOfflineNotice } from './space-connection-notice';
import { SpaceJoinFooter, SpaceJoinRecoveryActions } from './space-join-footer';
import { SpaceMarkView } from './space-mark';
import type { SpacePerson } from './space-person-view';
import { SpacePersonAvatar } from './space-person-view';
import { SpaceRecoveryState } from './space-recovery-state';
import { SpacesNeedConnectionNotice } from './spaces-notices';

export type SpaceJoinStatus =
  | 'loading'
  | 'live'
  | 'unavailable'
  | 'missing'
  | 'offline';

export type SpaceJoinConnection =
  | 'ready'
  | 'loading'
  | 'offline'
  | 'host-offline';

export type SpaceJoinScreenViewProps = {
  /**
   * Custom title, or the localized "<host>'s space" fallback; null while
   * the device knows neither, so the page names what it is doing instead.
   */
  readonly title: string | null;
  readonly status: SpaceJoinStatus;
  readonly connection: SpaceJoinConnection;
  /** Joining was tried without a connection, or the device is offline. */
  readonly needsConnection: boolean;
  /** The live space's summary card; null until it is read. */
  readonly space: SpaceCardData | null;
  /** The viewer is on the space's list and may leave it. */
  readonly canLeave: boolean;
  /** An earlier join was not confirmed; Join offers to check again. */
  readonly joinPending: boolean;
  readonly joinDisabled: boolean;
  /** Joins; the button shows the wait, and a toast says if it failed. */
  readonly onJoin: () => Promise<void>;
  readonly onLeave: () => void;
  readonly onBackToSpaces: () => void;
  /** Offline: asks the server again; rejects while still offline. */
  readonly onRetry: () => Promise<void>;
};

function JoinGuestsLine(props: {
  readonly guests: readonly SpacePerson[];
  readonly viewerId?: string | undefined;
}): JSX.Element {
  const { t } = useLingui();
  const ordered = (): readonly SpacePerson[] => {
    const you = props.guests.find((guest) => guest.id === props.viewerId);
    return you === undefined
      ? props.guests
      : [you, ...props.guests.filter((guest) => guest !== you)];
  };
  const nameOf = (person: SpacePerson | undefined): string => {
    if (person === undefined) return '';
    if (person.id === props.viewerId) return t`You`;
    return person.name.trim() === '' ? t`Guest` : person.name;
  };
  const rest = (): string => {
    const list = ordered();
    if (list.length === 2) return t`and 1 other`;
    if (list.length > 2) return t`and ${list.length - 1} others`;
    return '';
  };
  return (
    <P variant="caption" lines={2} testId="space-join-guests">
      <NameText name={nameOf(ordered()[0])} />
      <Show when={rest() !== ''}> {rest()}</Show>
    </P>
  );
}

const JOIN_FACE_SIZE = 'sm';
const JOIN_FACES_SHOWN = 5;

function SpaceJoinWhoIsHere(props: {
  readonly people: readonly SpacePerson[];
}): JSX.Element {
  const { t } = useLingui();
  const count = (): string => {
    const n = props.people.length;
    return n === 1 ? t`1 person here` : t`${n} people here`;
  };
  return (
    <StackVertical gap="sm">
      <Text variant="sectionLabel" tone="secondary">
        {count()}
      </Text>
      <StackVertical gap="sm">
        <AvatarGroup
          size={JOIN_FACE_SIZE}
          maxVisible={JOIN_FACES_SHOWN}
          ringColor="surface"
        >
          <For keyed={false} each={props.people}>
            {(person) => (
              <SpacePersonAvatar person={person()} size={JOIN_FACE_SIZE} />
            )}
          </For>
        </AvatarGroup>
        <JoinGuestsLine guests={props.people} />
      </StackVertical>
    </StackVertical>
  );
}

type SpaceJoinHost = 'ready' | 'checking' | 'offline' | 'unknown';

function spaceJoinPeopleHere(
  space: SpaceCardData,
  host: SpaceJoinHost
): readonly SpacePerson[] {
  if (host !== 'ready' || !space.hostHere || space.host === null) return [];
  return [space.host, ...spaceCardOthers(space)].filter(
    (person) => person.id !== space.viewerId
  );
}

function SpaceJoinStatusTag(props: {
  readonly space: SpaceCardData;
  readonly host: SpaceJoinHost;
}): JSX.Element {
  return (
    <Switch>
      <Match when={props.host === 'ready'}>
        <SpaceBadgeView badge={props.space.badge} />
      </Match>
      <Match when={props.host === 'offline'}>
        <Badge
          label={<Trans>Host offline</Trans>}
          intent="neutral"
          dataSet={{ testid: Handles.spaceJoinHostOfflineTag }}
        />
      </Match>
    </Switch>
  );
}

function SpaceJoinInvitation(props: {
  readonly space: SpaceCardData;
  readonly host: SpaceJoinHost;
}): JSX.Element {
  const here = (): readonly SpacePerson[] =>
    spaceJoinPeopleHere(props.space, props.host);
  return (
    <Card>
      <StackVertical gap="lg">
        <StackHorizontal align="start" gap="md">
          <SpaceMarkView
            spaceId={props.space.spaceId}
            title={props.space.title}
            size="lg"
          />
          <StackHorizontal grow shrink align="start" gap="sm" minHeight="lead">
            <StackVertical grow shrink>
              <H2 size="subtitle">{props.space.title}</H2>
            </StackVertical>
            <SpaceJoinStatusTag space={props.space} host={props.host} />
          </StackHorizontal>
        </StackHorizontal>
        <StackHorizontal align="start" gap="xs">
          <Show when={props.space.host} keyed>
            {(host) => <SpacePersonAvatar person={host} size="xs" />}
          </Show>
          <StackVertical grow shrink>
            <P variant="caption" lines={2}>
              <SpaceHostPhrase space={props.space} />
            </P>
          </StackVertical>
        </StackHorizontal>
        <Show when={here().length > 0}>
          <Divider />
          <SpaceJoinWhoIsHere people={here()} />
        </Show>
      </StackVertical>
    </Card>
  );
}

function joinHostState(props: {
  readonly checkingHost: boolean;
  readonly needsConnection: boolean;
}): SpaceJoinHost {
  if (props.needsConnection) return 'unknown';
  return props.checkingHost ? 'checking' : 'ready';
}

type SpaceJoinLiveBodyProps = {
  readonly space: SpaceCardData | null;
  readonly checkingHost: boolean;
  readonly needsConnection: boolean;
  readonly joinPending: boolean;
};

function SpaceJoinLiveBody(props: SpaceJoinLiveBodyProps): JSX.Element {
  return (
    <StackVertical gap="lg">
      <StackVertical minHeight="lead">
        <Show
          when={props.checkingHost}
          fallback={
            <Show when={!props.joinPending && !props.needsConnection}>
              <P tone="secondary">
                <Trans>
                  Join to play together. You'll go straight to whatever the
                  space is doing.
                </Trans>
              </P>
            </Show>
          }
        >
          <StackHorizontal
            align="center"
            gap="sm"
            dataSet={{ testid: Handles.spaceJoinCheckingHost }}
          >
            <Spinner size="sm" decorative />
            <P role="status" tone="secondary">
              <Trans>Checking the host’s connection…</Trans>
            </P>
          </StackHorizontal>
        </Show>
      </StackVertical>
      <Show when={props.space}>
        {(space) => (
          <SpaceJoinInvitation space={space()} host={joinHostState(props)} />
        )}
      </Show>
    </StackVertical>
  );
}

type JoinRecoveryCopy = {
  readonly title: string;
  readonly body?: string | undefined;
  readonly icon?: IconComponent | undefined;
  readonly testId?: string | undefined;
};

function useJoinRecoveryCopy(): (status: SpaceJoinStatus) => JoinRecoveryCopy {
  const { t } = useLingui();
  return (status) => {
    if (status === 'loading')
      return { title: t`Opening the space…`, testId: Handles.spaceJoinOpening };
    if (status === 'unavailable')
      return {
        title: t`You can't join this space`,
        body: t`Ask the host to add you or send you the link. If they add you, look under Shared with you in Spaces.`,
        icon: GamesArt,
        testId: Handles.spaceJoinUnavailable,
      };
    if (status === 'missing')
      return {
        title: t`This space can't be found`,
        body: t`The link may be wrong, or the space may never have existed.`,
        icon: GamesArt,
        testId: Handles.spaceNotFound,
      };
    return {
      title: t`You're offline`,
      body: t`Joining someone else's space needs a connection. Your own spaces still work offline.`,
      icon: WifiOffIcon,
      testId: Handles.spacesNeedConnection,
    };
  };
}

function JoinPromptBody(props: SpaceJoinScreenViewProps): JSX.Element {
  const recovery = useJoinRecoveryCopy();
  const copy = () => recovery(props.status);
  return (
    <Show
      when={props.status === 'live'}
      fallback={
        <SpaceRecoveryState
          title={copy().title}
          body={copy().body}
          icon={copy().icon}
          testId={copy().testId}
          role={props.status === 'loading' ? 'status' : undefined}
        >
          <SpaceJoinRecoveryActions {...props} />
        </SpaceRecoveryState>
      }
    >
      <SpaceJoinLiveBody
        space={props.space}
        checkingHost={props.connection === 'loading'}
        needsConnection={props.needsConnection}
        joinPending={props.joinPending}
      />
    </Show>
  );
}

function useSpaceJoinPageTitle(
  props: SpaceJoinScreenViewProps
): () => JSX.Element {
  const copy = useJoinRecoveryCopy();
  return () => {
    if (props.status !== 'live') return copy(props.status).title;
    if (props.space === null) return props.title ?? <Trans>Join space</Trans>;
    return props.joinPending ? (
      <Trans>Check your join</Trans>
    ) : (
      <Trans>Join space</Trans>
    );
  };
}

/**
 * `/space/:id` for a space the viewer is not in, presentational: a live
 * space's summary with Join, or why it cannot be joined (not allowed, not
 * found, offline, host away). `SpaceJoinPrompt` wires it to the space.
 */
export function SpaceJoinScreenView(
  props: SpaceJoinScreenViewProps
): JSX.Element {
  const pageTitle = useSpaceJoinPageTitle(props);
  return (
    <ContentScreen
      screenId="space-join"
      dataSet={{ testid: Handles.spaceJoinPrompt }}
      breadcrumbs={[
        { name: <Trans>Spaces</Trans>, href: '/' },
        { name: pageTitle() },
      ]}
      width={props.status === 'live' ? 'prose' : 'full'}
      titlePlacement={props.status === 'live' ? 'header' : 'content'}
      footer={
        props.status === 'live' ? <SpaceJoinFooter {...props} /> : undefined
      }
    >
      <StackVertical grow gap="md">
        <ToastStack persistent>
          <Show when={props.status === 'live' && props.joinPending}>
            <Notice
              tone="warning"
              dataSet={{ testid: Handles.spaceJoinNotConfirmed }}
            >
              <Trans>
                We haven't heard back about your join. Check if you're in.
              </Trans>
            </Notice>
          </Show>
          <Show when={props.needsConnection && props.status !== 'offline'}>
            <SpacesNeedConnectionNotice />
          </Show>
          <Show
            when={
              props.status === 'live' && props.connection === 'host-offline'
            }
          >
            <SpaceHostOfflineNotice />
          </Show>
        </ToastStack>
        <Show
          when={props.status === 'live' && props.connection === 'host-offline'}
          fallback={<JoinPromptBody {...props} />}
        >
          <StackVertical gap="lg">
            <Show when={props.space}>
              {(space) => (
                <SpaceJoinInvitation space={space()} host="offline" />
              )}
            </Show>
          </StackVertical>
        </Show>
      </StackVertical>
    </ContentScreen>
  );
}
