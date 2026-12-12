import { Handles } from '@libs/test-ids-shared-ts/handles';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import type {
  SpaceActivityPill,
  SpacePerson as SpaceShellPerson,
  SpaceViewerCan,
} from '@pkgs/space-ui-client-ts/space-types';
import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';
import { fn } from 'storybook/test';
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
  readonly multipleDevices?: boolean;
  readonly controllerAbsent?: boolean | undefined;
  readonly disconnected?: boolean;
  readonly guest?: boolean;
  readonly spaceName?: string;
  readonly title?: string | undefined;
  readonly onMinimize?: (() => void) | undefined;
  readonly people?: readonly SpaceShellPerson[] | undefined;
  readonly hostOffline?: boolean | undefined;
  readonly status?: SpaceDetailStatus | undefined;
  readonly activity?: SpaceActivityPill | null | undefined;
  readonly children: JSX.Element;
};

function storyDevices(
  props: StoryFrameProps,
  here: boolean,
  following: boolean
): SpaceMemberRow['devices'] {
  if (props.disconnected) return null;
  if (!here) return { here, count: 1, controller: 'other' };
  return {
    here,
    count: props.multipleDevices ? 2 : 1,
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
  if (props.disconnected && props.guest) return [];
  const people = props.people ?? STORY_SPACE_CHROME.people;
  return people.flatMap((person): SpaceMemberRow[] => {
    const member = MEMBERS.find((row) => row.actor.id === person.id);
    if (!member) return [];
    const here = !!person.you;
    const host = props.people
      ? !!person.host
      : person.id === (props.guest ? JORDAN.id : AVERY.id);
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

export function StorySpaceFrame(props: StoryFrameProps): JSX.Element {
  const session = useSpaceSessionStatus();
  const [peopleOpen, setPeopleOpen] = createSignal(false);
  const value: SpaceScreenChromeValue = {
    ...STORY_SPACE_CHROME,
    onMembers: () => setPeopleOpen(true),
    ...(props.guest ? { runsRoom: false, onStop: undefined } : {}),
    spaceName: props.spaceName ?? STORY_SPACE_CHROME.spaceName,
    title: props.title ?? STORY_SPACE_CHROME.title,
    onMinimize: props.onMinimize ?? STORY_SPACE_CHROME.onMinimize,
    get people() {
      return props.people ?? STORY_SPACE_CHROME.people;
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
          guest={!!props.guest}
          presenceOnly={!!session?.readOnly}
          members={storyMembers(props, !!session?.following)}
          onClose={() => setPeopleOpen(false)}
        />
      </Show>
    </SpaceScreenChromeValueProvider>
  );
}

export function storyViewerCan(guest: boolean): SpaceViewerCan {
  return { chooseGame: !guest, setUpGame: !guest, managePeople: !guest };
}
