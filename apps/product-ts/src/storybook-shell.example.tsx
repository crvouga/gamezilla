import { STORY_SIGNED_IN_IDENTITY } from '@libs/app-root-client-ts/account-face-story.example';
import { AppBarView } from '@libs/app-root-client-ts/app-bar-view';
import { AppHeaderGlobalMenuView } from '@libs/app-root-client-ts/app-header-global-menu-view';
import { AppTabBarView } from '@libs/app-root-client-ts/app-tab-bar-view';
import { STORY_APP_TABS } from '@libs/app-root-client-ts/app-tabs-story.example';
import { SpaceControlSession } from '@libs/spaces-client-ts/space-device-control-bar';
import { StorySpaceFrame } from '@libs/spaces-client-ts/space-screen-chrome-story.example';
import { SpacesScreenView } from '@libs/spaces-client-ts/spaces-screen-view';
import { LOBBY_SPACES } from '@libs/spaces-client-ts/spaces-story.example';
import { LiveSpacePill } from '@pkgs/ui-root-client-ts/app-bar';
import { AppFrame } from '@pkgs/ui-root-client-ts/app-frame';
import {
  AppFrameChromeProvider,
  useAppFrameLiveSpace,
  usePublishLiveSpace,
} from '@pkgs/ui-root-client-ts/app-frame-chrome';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { createSignal, Match, Show, Switch, untrack } from 'solid-js';
import { FORCE_REMOUNT } from 'storybook/internal/core-events';
import { addons } from 'storybook/preview-api';
import { fn } from 'storybook/test';
import { type StoryRoute, storyRoute } from './storybook-route';

function AccountMenu(): JSX.Element {
  return (
    <AppHeaderGlobalMenuView
      identity={STORY_SIGNED_IN_IDENTITY}
      connectivity="online"
      onNavigate={fn()}
    />
  );
}

function PublishLiveSpace(props: { readonly pill: JSX.Element }): JSX.Element {
  usePublishLiveSpace(props.pill);
  return null;
}

function MinimizedLobby(props: {
  readonly title: string;
  readonly onOpen: () => void;
}): JSX.Element {
  const mode = useLayoutMode();
  const pill = (placement: 'bar' | 'dock'): JSX.Element => (
    <LiveSpacePill
      title={props.title}
      detail="your turn"
      label={`Return to ${props.title}, your turn`}
      placement={placement}
      testId="space-miniplayer"
      onOpen={props.onOpen}
    />
  );
  return (
    <StackVertical grow>
      <StackVertical grow>
        <SpacesScreenView
          status="ready"
          hostedCount={2}
          spaces={LOBBY_SPACES}
          onStartSpace={fn(() => Promise.resolve())}
          onOpenSpace={fn()}
        />
      </StackVertical>
      <Show
        when={mode() === 'compact'}
        fallback={<PublishLiveSpace pill={pill('bar')} />}
      >
        <AppTabBarView
          tabs={STORY_APP_TABS}
          pathname="/"
          onSelect={fn()}
          dock={pill('dock')}
        />
      </Show>
    </StackVertical>
  );
}

function guestDevice(device: unknown) {
  return (
    device === 'guest' || device === 'guestMirror' || device === 'hostOffline'
  );
}

function StoryDevice(props: {
  readonly device: unknown;
  readonly children: JSX.Element;
}): JSX.Element {
  const [claimed, setClaimed] = createSignal(false);
  const mirror = () =>
    props.device === 'mirror' || props.device === 'guestMirror';
  return (
    <SpaceControlSession
      role={guestDevice(props.device) ? 'guest' : 'host'}
      hostName={guestDevice(props.device) ? 'jordan_plays' : 'avery'}
      online
      following={mirror() && !claimed()}
      hostOffline={props.device === 'hostOffline'}
      offlineGuests={props.device === 'guestOffline' ? 'robin_42' : ''}
      onTakeControl={() => setClaimed(true)}
    >
      {props.children}
    </SpaceControlSession>
  );
}

function MinimizableSpace(props: {
  readonly device: unknown;
  readonly title: string | undefined;
  readonly storyId: string;
  readonly children: JSX.Element;
}): JSX.Element {
  const [minimized, setMinimized] = createSignal(false);
  return (
    <Show
      when={!minimized()}
      fallback={
        <MinimizedLobby
          title={props.title ?? 'Chess'}
          onOpen={() =>
            addons.getChannel().emit(FORCE_REMOUNT, { storyId: props.storyId })
          }
        />
      }
    >
      <StorySpaceFrame
        guest={guestDevice(props.device)}
        multipleDevices={
          props.device === 'mirror' ||
          props.device === 'guestMirror' ||
          props.device === 'control'
        }
        disconnected={props.device === 'hostOffline'}
        title={props.title}
        onMinimize={() => setMinimized(true)}
      >
        {props.children}
      </StorySpaceFrame>
    </Show>
  );
}

function RouteBody(props: {
  readonly device: unknown;
  readonly route: StoryRoute;
  readonly storyId: string;
  readonly children: JSX.Element;
}): JSX.Element {
  const mode = useLayoutMode();
  const liveSpace = useAppFrameLiveSpace();
  return (
    <Switch
      fallback={
        <StackVertical grow>
          <StackVertical grow>{props.children}</StackVertical>
          <Show when={props.route.tab && mode() === 'compact'}>
            <AppTabBarView
              tabs={STORY_APP_TABS}
              pathname={props.route.pathname}
              onSelect={fn()}
              dock={liveSpace()}
            />
          </Show>
        </StackVertical>
      }
    >
      <Match when={props.route.spaceBody === 'shell'}>
        <MinimizableSpace
          device={props.device}
          title={props.route.spaceTitle}
          storyId={props.storyId}
        >
          {props.children}
        </MinimizableSpace>
      </Match>
      <Match when={props.route.spaceBody === 'story'}>{props.children}</Match>
    </Switch>
  );
}

function StoryFrame(props: {
  readonly device: unknown;
  readonly story: () => JSX.Element;
  readonly id: string;
  readonly route: StoryRoute;
  readonly admin: boolean;
}): JSX.Element {
  const screen = untrack(() => props.story());
  if (untrack(() => props.admin)) return <AppFrame>{screen}</AppFrame>;
  return (
    <AppFrame
      header={
        <AppBarView
          tabs={STORY_APP_TABS}
          pathname={props.route.pathname}
          onSelect={fn()}
          trailing={<AccountMenu />}
        />
      }
    >
      <RouteBody route={props.route} storyId={props.id} device={props.device}>
        {screen}
      </RouteBody>
    </AppFrame>
  );
}

export function StoryProductShell(props: {
  readonly spaceDevice?: unknown;
  readonly story: () => JSX.Element;
  readonly id: string;
  readonly route?: StoryRoute;
}): JSX.Element {
  const admin = untrack(
    () =>
      props.id.startsWith('screens-admin-') ||
      props.id.startsWith('screens-puzzles-import')
  );
  const route = storyRoute(props.id, props.route);
  const Frame = () => (
    <StoryFrame
      device={props.spaceDevice}
      id={props.id}
      admin={admin}
      story={props.story}
      route={route}
    />
  );
  return (
    <AppFrameChromeProvider
      screenNavigation={!admin}
      globalTrailing={admin ? undefined : <AccountMenu />}
    >
      <Show when={route.spaceBody === 'shell'} fallback={<Frame />}>
        <StoryDevice device={props.spaceDevice}>
          <Frame />
        </StoryDevice>
      </Show>
    </AppFrameChromeProvider>
  );
}
