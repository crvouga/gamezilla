import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { renderAvatarSvg } from '@libs/profile-client-ts/avatar-style';
import {
  parseAvatarConfig,
  resolveAvatarSeed,
} from '@libs/profile-shared-ts/avatar-config';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { SpacePersonCapability } from '@pkgs/space-ui-client-ts/space-person-actions';
import {
  type SpaceShellTestIds,
  useSpaceSessionStatus,
} from '@pkgs/space-ui-client-ts/space-shell';
import type {
  SpaceActivityPill,
  SpacePerson as SpaceShellPerson,
} from '@pkgs/space-ui-client-ts/space-types';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createContext,
  createMemo,
  getOwner,
  runWithOwner,
  Show,
  useContext,
} from 'solid-js';
import { spaceBackName } from './space-back-name';
import { SpaceHostOfflineNotice } from './space-connection-notice';
import { SpaceDeviceControlProvider } from './space-device-control-bar';
import type { SpacePerson } from './space-person-view';
import { useSpacePresenceFaces } from './space-presence-strip';
import { SpaceRefusedChangeNotice } from './space-refused-change-notice';
import {
  type SpaceOverlays,
  SpaceScreenOverlays,
  useSpaceOverlays,
} from './space-screen-overlays';
import { spaceScreenPeople } from './space-screen-people';
import { useSpaceSessionUi } from './space-session-ui-context';
import {
  useSpacesNavBack,
  useSpacesNavBackLabel,
  useSpacesNavPlace,
  useSpacesNavTitle,
} from './spaces-nav-context';
import { useIdleMemberIds } from './use-idle-members';
import { useSpaceActivityPill } from './use-space-activity-pill';
import { useSpaceCan } from './use-space-can';
import { useSpaceDisplayTitle } from './use-space-display-title';
import { useSpaceFeed } from './use-space-feed';
import { useSpaceFeedWords } from './use-space-feed-words';
import { useSpaceHostMembershipDisplay } from './use-space-host-membership-display';
import { useSpacePerson } from './use-space-people';

const PEOPLE_ROW_FACE = 48;

export type SpaceDetailStatus = 'loading' | 'ready';

export type SpaceScreenChromeValue = {
  readonly spaceId: string;
  readonly spaceName: string;
  readonly title: string;
  readonly runsRoom: boolean;
  readonly hostName: string;
  readonly people: readonly SpaceShellPerson[];
  readonly hostOffline: boolean;
  readonly status: SpaceDetailStatus;
  readonly onBack: () => void;
  readonly backLabel: string | undefined;
  readonly backDisabled?: boolean | undefined;
  readonly onMembers: () => void;
  readonly onActivity?: (() => void) | undefined;
  readonly activity?: SpaceActivityPill | null | undefined;
  readonly onSettings: (() => void) | undefined;
  readonly onLeave: (() => void) | undefined;
  readonly onStop: (() => void) | undefined;
  readonly onMinimize: () => void;
  readonly onPersonAction: (personId: string, action: string) => void;
  readonly personCapabilities: readonly SpacePersonCapability[];
  readonly testIds: SpaceShellTestIds;
};

const SpaceScreenChromeContext = createContext<SpaceScreenChromeValue | null>(
  null
);

const SpaceLiveNoticeContext = createContext(false);

function usePeople(
  spaceId: Accessor<string>
): Accessor<readonly SpaceShellPerson[]> {
  const faces = useSpacePresenceFaces(spaceId);
  const host = useSpaceHostMembershipDisplay(spaceId);
  const myId = useMyId();
  const idle = useIdleMemberIds();
  const art = new Map<string, string>();
  const svg = (person: SpacePerson): string | undefined => {
    const config = parseAvatarConfig(person.avatarConfig);
    if (config === null) return undefined;
    const key = `${person.id}\n${person.avatarConfig ?? ''}`;
    const cached = art.get(key);
    if (cached !== undefined) return cached;
    const rendered = renderAvatarSvg(
      { ...config, seed: resolveAvatarSeed(config, person.id) },
      PEOPLE_ROW_FACE
    );
    if (rendered !== undefined) art.set(key, rendered);
    return rendered;
  };
  return createMemo(() =>
    spaceScreenPeople({
      faces: faces().map((face) => ({
        id: face.actor.id,
        name: face.person?.name ?? null,
        svg: face.person === null ? undefined : svg(face.person),
      })),
      hostId: host()?.profileId ?? null,
      myId: myId(),
      idle: idle(),
    })
  );
}

function useLazy<T>(create: () => Accessor<T>): Accessor<T> {
  const owner = getOwner();
  let made: Accessor<T> | undefined;
  return () => {
    made ??= runWithOwner(owner, create);
    if (made === undefined) throw new Error('useLazy: owner disposed');
    return made();
  };
}

function useBack(title: Accessor<string>) {
  const { t } = useLingui();
  const sessionUi = useSpaceSessionUi();
  const registered = useSpacesNavBack();
  const label = useSpacesNavBackLabel();
  const place = useSpacesNavPlace();
  const session = useSpaceSessionStatus();
  const name = createMemo(() =>
    spaceBackName({
      place: place(),
      hasBack: registered() !== null,
      backLabel: label(),
      room: title(),
    })
  );
  return {
    onBack: (): void => (registered() ?? sessionUi.onPressHome)(),
    label: (): string | undefined => {
      if (registered() === null) return undefined;
      const where = name();
      return where === undefined ? t`Back` : t`Back to ${where}`;
    },
    disabled: (): boolean =>
      registered() !== null && (session?.readOnly ?? false),
    testId: (): string =>
      registered() === null ? Handles.spaceBackToSpaces : Handles.navBack,
  };
}

function usePersonAction(
  people: Accessor<readonly SpaceShellPerson[]>,
  overlays: SpaceOverlays
): (personId: string, action: string) => void {
  return (personId, action) => {
    if (action === 'inviteFriend') overlays.openSharing();
    if (action === 'seeDetails' || action === 'seeMyDetails')
      overlays.openMembers();
    if (action !== 'removeFromSpace') return;
    const person = people().find((each) => each.id === personId);
    if (person === undefined) return;
    overlays.setRemoving({
      id: person.id,
      name: person.name,
      avatarConfig: null,
      bot: false,
    });
  };
}

export type SpaceScreenChromeProviderProps = {
  readonly checkingHost?: boolean;
  readonly hostOffline: boolean;
  readonly status: SpaceDetailStatus;
  readonly children: JSX.Element;
};

function useSpaceChromeSources() {
  const sessionUi = useSpaceSessionUi();
  const spaceId = (): string => sessionUi.spaceId;
  const title = useSpaceDisplayTitle(spaceId);
  const canStop = useSpaceCan(spaceId, PERMISSION.spacesStop);
  const canManage = useSpaceCan(spaceId, PERMISSION.spacesManageMembers);
  const host = useSpaceHostMembershipDisplay(spaceId);
  const hostPerson = useSpacePerson(() => host()?.profileId ?? null);
  const people = useLazy(() => usePeople(spaceId));
  const back = useBack(title);
  const screenTitle = useSpacesNavTitle();
  const place = useSpacesNavPlace();
  const overlays = useSpaceOverlays();
  const canLeave = useSpaceCan(spaceId, PERMISSION.spacesLeave);
  const runsRoom = useSpaceCan(spaceId, PERMISSION.spacesRunRoom);
  const items = useSpaceFeed();
  const describe = useSpaceFeedWords(items);
  const activity = useSpaceActivityPill({ items, describe });
  return {
    feed: { items, describe },
    activity,
    sessionUi,
    spaceId,
    title,
    canStop,
    canManage,
    hostPerson,
    people,
    back,
    screenTitle,
    place,
    overlays,
    canLeave,
    runsRoom,
  };
}

type SpaceChromeSources = ReturnType<typeof useSpaceChromeSources>;

function chromeTestIds(backTestId: string) {
  return {
    back: backTestId,
    title: Handles.spaceTitle,
    people: Handles.spaceMembersButton,
    activity: Handles.spaceActivityButton,
    settings: Handles.spaceSettings,
    minimize: Handles.spaceClose,
    name: Handles.spaceName,
    leave: Handles.spaceLeave,
    stop: Handles.spaceStop,
  };
}

function spaceChromeValue(
  sources: SpaceChromeSources,
  props: SpaceScreenChromeProviderProps
): SpaceScreenChromeValue {
  const { sessionUi, spaceId, title, canStop, canManage, hostPerson, people } =
    sources;
  const { back, screenTitle, place, overlays, canLeave } = sources;
  return {
    get spaceId() {
      return spaceId();
    },
    get spaceName() {
      return title();
    },
    get title() {
      return screenTitle() ?? place() ?? title();
    },
    get runsRoom() {
      return sources.runsRoom();
    },
    get hostName() {
      return hostPerson()?.name ?? '';
    },
    get people() {
      return people();
    },
    get hostOffline() {
      return props.hostOffline;
    },
    get status() {
      return props.status;
    },
    onBack: back.onBack,
    get backLabel() {
      return back.label();
    },
    get backDisabled() {
      return back.disabled();
    },
    onMembers: overlays.openMembers,
    onActivity: overlays.openActivity,
    get activity() {
      return sources.activity();
    },
    onSettings: () => overlays.openSettings(canManage()),
    get onLeave() {
      return canLeave() ? sessionUi.onRequestLeave : undefined;
    },
    get onStop() {
      return canStop() ? sessionUi.onRequestStop : undefined;
    },
    onMinimize: () => sessionUi.onPressHome(),
    onPersonAction: usePersonAction(people, overlays),
    personCapabilities: [],
    get testIds() {
      return chromeTestIds(back.testId());
    },
  };
}

/**
 * Provides {@link useSpaceScreenChrome} to every screen in an active space,
 * and owns everything it opens (`./space-screen-overlays`).
 */
export function SpaceScreenChromeProvider(
  props: SpaceScreenChromeProviderProps
): JSX.Element {
  const sources = useSpaceChromeSources();
  const value = spaceChromeValue(sources, props);
  return (
    <SpaceScreenChromeContext value={value}>
      <SpaceLiveNoticeContext value={true}>
        <SpaceDeviceControlProvider
          runsRoom={value.runsRoom}
          hostName={value.hostName}
          hostOffline={value.hostOffline}
          checking={props.status === 'loading' || props.checkingHost === true}
        >
          {props.children}
          <SpaceScreenOverlays
            spaceId={sources.spaceId()}
            spaceName={sources.title()}
            canManage={sources.canManage()}
            overlays={sources.overlays}
            feed={sources.feed}
          />
        </SpaceDeviceControlProvider>
      </SpaceLiveNoticeContext>
    </SpaceScreenChromeContext>
  );
}

/**
 * Provides a ready-made chrome value: for stories and tests of a screen
 * that reads {@link useSpaceScreenChrome}, without a live space.
 */
export function SpaceScreenChromeValueProvider(props: {
  readonly value: SpaceScreenChromeValue;
  readonly children: JSX.Element;
}): JSX.Element {
  return (
    <SpaceScreenChromeContext value={props.value}>
      {props.children}
    </SpaceScreenChromeContext>
  );
}

export function useSpaceScreenChrome(): SpaceScreenChromeValue {
  const value = useContext(SpaceScreenChromeContext);
  if (value === null) {
    throw new Error(
      'useSpaceScreenChrome must be used within SpaceScreenChromeProvider'
    );
  }
  return value;
}

/**
 * The shell's `notice`: a refused change to the space, and, for a guest,
 * that the host has gone offline. Renders nothing while there is neither.
 */
export function SpaceScreenNotice(): JSX.Element {
  const chrome = useSpaceScreenChrome();
  const live = useContext(SpaceLiveNoticeContext);
  return (
    <>
      <Show when={!live && chrome.hostOffline && !chrome.runsRoom}>
        <SpaceHostOfflineNotice />
      </Show>
      <Show when={live}>
        <SpaceRefusedChangeNotice />
      </Show>
    </>
  );
}
