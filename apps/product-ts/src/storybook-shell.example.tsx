import { STORY_SIGNED_IN_IDENTITY } from '@libs/app-root-client-ts/account-face-story.example';
import { AppBarView } from '@libs/app-root-client-ts/app-bar-view';
import { AppHeaderGlobalMenuView } from '@libs/app-root-client-ts/app-header-global-menu-view';
import {
  StoryAppStatus,
  storyConnectionCause,
  storyConnectivityStatus,
} from '@libs/app-root-client-ts/app-status-story.example';
import { AppTabBarView } from '@libs/app-root-client-ts/app-tab-bar-view';
import { STORY_APP_TABS } from '@libs/app-root-client-ts/app-tabs-story.example';
import type { ConnectionCause } from '@libs/app-root-client-ts/connection-cause';
import { StorySpaceBarDestinations } from '@libs/app-root-client-ts/space-bar-destinations.example';
import {
  StorySpaceFrame,
  StorySpaceSession,
  type StoryViewpoint,
  storyViewpointOf,
} from '@libs/spaces-client-ts/space-screen-chrome-story.example';
import { SpacesScreenView } from '@libs/spaces-client-ts/spaces-screen-view';
import { LOBBY_SPACES } from '@libs/spaces-client-ts/spaces-story.example';
import { LiveSpacePill } from '@pkgs/ui-root-client-ts/app-bar';
import { AppFrame } from '@pkgs/ui-root-client-ts/app-frame';
import {
  AppFrameChromeProvider,
  useAppFrameLiveSpace,
  usePublishLiveSpace,
} from '@pkgs/ui-root-client-ts/app-frame-chrome';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import type { JSX } from '@solidjs/web';
import { createSignal, Match, Show, Switch, untrack } from 'solid-js';
import { FORCE_REMOUNT } from 'storybook/internal/core-events';
import { addons } from 'storybook/preview-api';
import { fn } from 'storybook/test';
import { type StoryRoute, storyRoute } from './storybook-route';

const STORY_UNREAD_NOTIFICATIONS = 3;

function GlobalTrailing(props: {
  readonly cause: ConnectionCause;
}): JSX.Element {
  return (
    <StackHorizontal align="center" gap="sm">
      <StoryAppStatus cause={props.cause} />
      <AppHeaderGlobalMenuView
        identity={STORY_SIGNED_IN_IDENTITY}
        connectivity={storyConnectivityStatus(props.cause)}
        onNavigate={fn()}
      />
    </StackHorizontal>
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

function MinimizableSpace(props: {
  readonly viewpoint: StoryViewpoint;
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
        viewpoint={props.viewpoint}
        title={props.title}
        onMinimize={() => setMinimized(true)}
      >
        {props.children}
      </StorySpaceFrame>
    </Show>
  );
}

function RouteBody(props: {
  readonly viewpoint: StoryViewpoint;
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
          viewpoint={props.viewpoint}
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
  readonly viewpoint: StoryViewpoint;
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
        />
      }
    >
      <RouteBody
        route={props.route}
        storyId={props.id}
        viewpoint={props.viewpoint}
      >
        {screen}
      </RouteBody>
    </AppFrame>
  );
}

export function StoryProductShell(props: {
  readonly spaceViewpoint?: unknown;
  readonly story: () => JSX.Element;
  readonly id: string;
  readonly route?: StoryRoute;
  readonly args?: unknown;
}): JSX.Element {
  const cause = untrack(() => storyConnectionCause(props.args));
  const admin = untrack(
    () =>
      props.id.startsWith('screens-admin-') ||
      props.id.startsWith('screens-puzzles-import')
  );
  const route = storyRoute(props.id, props.route);
  const viewpoint = () => storyViewpointOf(props.spaceViewpoint);
  const Frame = () => (
    <StoryFrame
      viewpoint={viewpoint()}
      id={props.id}
      admin={admin}
      story={props.story}
      route={route}
    />
  );
  return (
    <AppFrameChromeProvider
      screenNavigation={!admin}
      globalStatus={admin ? undefined : <StoryAppStatus cause={cause} />}
      notifications={
        admin ? undefined : (
          <StorySpaceBarDestinations unread={STORY_UNREAD_NOTIFICATIONS} />
        )
      }
      globalTrailing={admin ? undefined : <GlobalTrailing cause={cause} />}
    >
      <Show when={route.spaceBody === 'shell'} fallback={<Frame />}>
        <StorySpaceSession viewpoint={viewpoint()}>
          <Frame />
        </StorySpaceSession>
      </Show>
    </AppFrameChromeProvider>
  );
}
