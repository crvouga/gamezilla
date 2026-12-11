import { Handles } from '@libs/test-ids-shared-ts/handles';
import type {
  SpaceActivityPill,
  SpacePerson as SpaceShellPerson,
} from '@pkgs/space-ui-client-ts/space-types';
import type { JSX } from '@solidjs/web';
import { fn } from 'storybook/test';
import {
  type SpaceDetailStatus,
  type SpaceScreenChromeValue,
  SpaceScreenChromeValueProvider,
} from './space-screen-chrome';
import { SpaceScreenFrame } from './space-screen-frame';
import { AVERY, HOSTED_SPACE, JORDAN, MORGAN } from './spaces-story.example';

export const STORY_SPACE_CHROME: SpaceScreenChromeValue = {
  spaceId: HOSTED_SPACE.spaceId,
  spaceName: HOSTED_SPACE.title,
  title: 'Chess',
  role: 'host',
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

export function StorySpaceFrame(props: {
  readonly guest?: boolean;
  readonly spaceName?: string;
  readonly title?: string | undefined;
  readonly onMinimize?: (() => void) | undefined;
  readonly people?: readonly SpaceShellPerson[] | undefined;
  readonly hostOffline?: boolean | undefined;
  readonly status?: SpaceDetailStatus | undefined;
  readonly activity?: SpaceActivityPill | null | undefined;
  readonly children: JSX.Element;
}): JSX.Element {
  const value: SpaceScreenChromeValue = {
    ...STORY_SPACE_CHROME,
    ...(props.guest ? { role: 'guest' as const, onStop: undefined } : {}),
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
    </SpaceScreenChromeValueProvider>
  );
}
