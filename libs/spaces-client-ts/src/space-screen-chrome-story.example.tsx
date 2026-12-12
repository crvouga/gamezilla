import { Handles } from '@libs/test-ids-shared-ts/handles';
import {
  type SpaceStoryViewpoint,
  spaceStoryViewpoint,
  spaceStoryViewpointId,
} from '@pkgs/space-ui-client-ts/fixtures/space-story-viewpoint';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import type {
  SpaceActivityPill,
  SpacePerson as SpaceShellPerson,
} from '@pkgs/space-ui-client-ts/space-types';
import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';
import { fn } from 'storybook/test';
import { SpaceControlSession } from './space-device-control-bar';
import { PeopleExample } from './space-management.example';
import type { SpaceMemberRow } from './space-member-roster-view';
import {
  type SpaceDetailStatus,
  type SpaceScreenChromeValue,
  SpaceScreenChromeValueProvider,
} from './space-screen-chrome';
import { SpaceScreenFrame } from './space-screen-frame';
import {
  AVERY,
  HOSTED_SPACE,
  JORDAN,
  MEMBERS,
  MORGAN,
} from './spaces-story.example';

export const STORY_SPACE_CHROME: SpaceScreenChromeValue = {
  spaceId: HOSTED_SPACE.spaceId,
  spaceName: HOSTED_SPACE.title,
  title: 'Chess',
  runsRoom: true,
  hostName: AVERY.name,
  people: [
    { id: AVERY.id, kind: 'person', name: AVERY.name, host: true, you: true },
    { id: JORDAN.id, kind: 'person', name: JORDAN.name },
    { id: MORGAN.id, kind: 'person', name: MORGAN.name, status: 'away' },
  ],
  hostOffline: false,
  status: 'ready',
  onBack: fn(),
  backLabel: undefined,
  onMembers: fn(),
  onActivity: fn(),
  activity: null,
  onSettings: fn(),
  onMinimize: fn(),
  onLeave: fn(),
  onStop: fn(),
  onPersonAction: fn(),
  personCapabilities: [],
  testIds: {
    back: Handles.spaceBackToSpaces,
    title: Handles.spaceTitle,
    people: Handles.spaceMembersButton,
    activity: Handles.spaceActivityButton,
    settings: Handles.spaceSettings,
    minimize: Handles.spaceClose,
    name: Handles.spaceName,
    leave: Handles.spaceLeave,
    stop: Handles.spaceStop,
  },
};

type StoryFrameProps = {
  readonly viewpoint?: SpaceStoryViewpoint | undefined;
  readonly controllerAbsent?: boolean | undefined;
  readonly spaceName?: string;
  readonly title?: string | undefined;
  readonly onMinimize?: (() => void) | undefined;
  readonly people?: readonly SpaceShellPerson[] | undefined;
  readonly hostOffline?: boolean | undefined;
  readonly status?: SpaceDetailStatus | undefined;
  readonly activity?: SpaceActivityPill | null | undefined;
  readonly children: JSX.Element;
};

const HOST_VIEWPOINT = spaceStoryViewpoint('host');

export type StoryViewpoint = SpaceStoryViewpoint;

export function storyViewpointOf(global: unknown): StoryViewpoint {
  return spaceStoryViewpoint(spaceStoryViewpointId(global));
}

function frameViewpoint(props: StoryFrameProps): SpaceStoryViewpoint {
  return props.viewpoint ?? HOST_VIEWPOINT;
}

function storyDisconnected(viewpoint: SpaceStoryViewpoint): boolean {
  return !viewpoint.online || viewpoint.hostOffline;
}

export function storyViewerPeople(
  viewpoint: SpaceStoryViewpoint
): readonly SpaceShellPerson[] {
  const you = viewpoint.seat === 'guest' ? JORDAN.id : AVERY.id;
  return STORY_SPACE_CHROME.people.map((person) => ({
    ...person,
    you: person.id === you,
  }));
}

function storyDevices(
  props: StoryFrameProps,
  here: boolean,
  following: boolean
): SpaceMemberRow['devices'] {
  const viewpoint = frameViewpoint(props);
  if (storyDisconnected(viewpoint)) return null;
  if (!here) return { here, count: 1, controller: 'other' };
  return {
    here,
    count: viewpoint.multipleDevices ? 2 : 1,
    controller: props.controllerAbsent
      ? 'absent'
      : following
        ? 'other'
        : 'here',
  };
}

function storyMembers(
  props: StoryFrameProps,
  following: boolean
): SpaceMemberRow[] {
  const viewpoint = frameViewpoint(props);
  if (storyDisconnected(viewpoint) && viewpoint.seat === 'guest') return [];
  const people = props.people ?? storyViewerPeople(viewpoint);
  return people.flatMap((person): SpaceMemberRow[] => {
    const member = MEMBERS.find((row) => row.actor.id === person.id);
    if (!member) return [];
    const here = !!person.you;
    const host = !!person.host;
    return [
      {
        ...member,
        isYou: here,
        isHost: host,
        devices: storyDevices(props, here, following),
      },
    ];
  });
}

export function storyViewerMembers(
  viewpoint: SpaceStoryViewpoint
): SpaceMemberRow[] {
  return storyMembers({ viewpoint, children: null }, viewpoint.following);
}

export function StorySpaceFrame(props: StoryFrameProps): JSX.Element {
  const session = useSpaceSessionStatus();
  const [peopleOpen, setPeopleOpen] = createSignal(false);
  const viewpoint = () => frameViewpoint(props);
  const guest = () => viewpoint().seat === 'guest';
  const value: SpaceScreenChromeValue = {
    ...STORY_SPACE_CHROME,
    onMembers: () => {
      STORY_SPACE_CHROME.onMembers();
      setPeopleOpen(true);
    },
    ...(guest() ? { runsRoom: false, onStop: undefined } : {}),
    spaceName: props.spaceName ?? STORY_SPACE_CHROME.spaceName,
    title: props.title ?? STORY_SPACE_CHROME.title,
    onMinimize: props.onMinimize ?? STORY_SPACE_CHROME.onMinimize,
    get people() {
      return props.people ?? storyViewerPeople(viewpoint());
    },
    hostOffline: props.hostOffline ?? STORY_SPACE_CHROME.hostOffline,
    status: props.status ?? STORY_SPACE_CHROME.status,
    activity: props.activity ?? STORY_SPACE_CHROME.activity,
  };
  return (
    <SpaceScreenChromeValueProvider value={value}>
      <SpaceScreenFrame>{props.children}</SpaceScreenFrame>
      <Show when={peopleOpen()}>
        <PeopleExample
          guest={guest()}
          presenceOnly={!!session?.readOnly}
          members={storyMembers(props, !!session?.following)}
          onRemove={fn()}
          onShare={fn()}
          onClose={() => setPeopleOpen(false)}
        />
      </Show>
    </SpaceScreenChromeValueProvider>
  );
}

export function StorySpaceSession(props: {
  readonly viewpoint: SpaceStoryViewpoint;
  readonly children: JSX.Element;
}): JSX.Element {
  const [claimed, setClaimed] = createSignal(false);
  return (
    <SpaceControlSession
      runsRoom={props.viewpoint.runsRoom}
      hostName={AVERY.name}
      online={props.viewpoint.online}
      following={props.viewpoint.following && !claimed()}
      hostOffline={props.viewpoint.hostOffline}
      onTakeControl={() => setClaimed(true)}
    >
      {props.children}
    </SpaceControlSession>
  );
}

export function StorySpaceViewpoint(
  props: StoryFrameProps & { readonly viewpoint: SpaceStoryViewpoint }
): JSX.Element {
  return (
    <StorySpaceSession viewpoint={props.viewpoint}>
      <StorySpaceFrame {...props} />
    </StorySpaceSession>
  );
}
