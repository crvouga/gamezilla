import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import { FloatingMenu } from '@pkgs/ui-root-client-ts/floating-menu';
import type {
  FloatingMenuContent,
  FloatingMenuItemRow,
} from '@pkgs/ui-root-client-ts/floating-menu-content';
import {
  ArrowLeftRightIcon,
  CircleCheckIcon,
  CrownIcon,
  Gamepad2Icon,
  LogOutIcon,
  MicOffIcon,
  SendIcon,
  SlidersHorizontalIcon,
  Trash2Icon,
  UserIcon,
  VolumeXIcon,
  XIcon,
} from '@pkgs/ui-root-client-ts/icons';
import {
  AutomationArt,
  FriendsArt,
  GamesArt,
  RemoveArt,
} from '@pkgs/ui-root-client-ts/illustration';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';
import { spaceDataSet } from '../space-data-set';
import { useSpacePersonWords } from '../space-people-row/space-person-words';
import {
  type SpacePersonActionEntry,
  type SpacePersonActionId,
  type SpacePersonCapability,
  spacePersonActions,
} from '../space-person-actions';
import type {
  SpaceGameAction,
  SpacePerson,
  SpacePersonData,
  SpacePersonStatus,
  SpacePhase,
  SpaceViewerCan,
} from '../space-types';

const SPACE_PERSON_MENU_WIDTH = 280;

export type SpacePersonMenuProps = {
  /** The pressed entry; unset closes the menu. */
  person: SpacePerson | undefined;
  /** The pressed entry's avatar: the menu opens against it. */
  anchor: HTMLElement | null;
  can: SpaceViewerCan;
  phase: SpacePhase;
  /** The entry's status now (in game, `turn` for whoever plays). */
  status?: SpacePersonStatus | undefined;
  /** The entry's data line, said in words under the name. */
  data?: SpacePersonData | undefined;
  /** The game's actions on this entry, put first. */
  gameActions?: readonly SpaceGameAction[] | undefined;
  /** The optional space actions the product can carry out; none by default. */
  capabilities?: readonly SpacePersonCapability[] | undefined;
  /** A space action was chosen for `personId`; the menu closes after it. */
  onAction: (personId: string, action: SpacePersonActionId) => void;
  onClose: () => void;
  dataSet?: ComponentDataSet | undefined;
};

const ACTION_ICON: Readonly<Record<SpacePersonActionId, IconComponent>> = {
  readyUp: CircleCheckIcon,
  notReady: XIcon,
  muteMic: MicOffIcon,
  mute: VolumeXIcon,
  seeMyDetails: UserIcon,
  leaveSeat: LogOutIcon,
  sendMessage: SendIcon,
  seeDetails: UserIcon,
  makeHost: CrownIcon,
  removeFromSpace: Trash2Icon,
  changeDifficulty: SlidersHorizontalIcon,
  swapForPerson: ArrowLeftRightIcon,
  removeBot: Trash2Icon,
  removeSeat: Trash2Icon,
  inviteFriend: FriendsArt,
  addBot: AutomationArt,
};

function useActionLabel(): (
  id: SpacePersonActionId,
  person: SpacePerson
) => string {
  const { t } = useLingui();
  return (id, person) => {
    const labels: Readonly<Record<SpacePersonActionId, string>> = {
      readyUp: t`Ready up`,
      notReady: t`Not ready`,
      muteMic: t`Mute my mic`,
      mute: t`Mute ${person.name}`,
      seeMyDetails: t`See my details`,
      leaveSeat: t`Leave seat`,
      sendMessage: t`Send message`,
      seeDetails: t`See details`,
      makeHost: t`Make host`,
      removeFromSpace: t`Remove from space`,
      changeDifficulty: t`Change difficulty`,
      swapForPerson: t`Swap for a person`,
      removeBot: t`Remove bot`,
      removeSeat: t`Remove seat`,
      inviteFriend: t`Invite a friend`,
      addBot: t`Add bot`,
    };
    return labels[id];
  };
}

type GameEntry = Extract<SpacePersonActionEntry, { source: 'game' }>;

function gameRow(entry: GameEntry, person: SpacePerson): FloatingMenuItemRow {
  return {
    type: 'item',
    id: `game:${entry.action.id}`,
    label: entry.action.label,
    icon: person.kind === 'openSeat' ? GamesArt : Gamepad2Icon,
    tone: entry.destructive ? 'destructive' : 'default',
    disabled: entry.action.disabled === true,
    onClick: () => entry.action.onPress(),
    dataSet: spaceDataSet({ action: entry.action.id }, entry.action.testId),
  };
}

/** Shows a space member’s status and the actions available to the viewer for that member. */
export function SpacePersonMenu(props: SpacePersonMenuProps): JSX.Element {
  const { t } = useLingui();
  const words = useSpacePersonWords();
  const label = useActionLabel();
  const row = (
    entry: SpacePersonActionEntry,
    person: SpacePerson
  ): FloatingMenuItemRow => {
    if (entry.source === 'game') return gameRow(entry, person);
    return {
      type: 'item',
      id: entry.id,
      label: label(entry.id, person),
      subtitle: entry.on === undefined ? undefined : entry.on ? t`On` : t`Off`,
      icon:
        person.kind === 'openSeat' && entry.id === 'removeSeat'
          ? RemoveArt
          : ACTION_ICON[entry.id],
      tone: entry.destructive ? 'destructive' : 'default',
      onClick: () => props.onAction(person.id, entry.id),
      dataSet: { action: entry.id },
    };
  };
  const content = createMemo((): FloatingMenuContent => {
    const person = props.person;
    if (person === undefined) return { rows: [] };
    return {
      header: {
        title: words.name(person),
        subtitle: words.summary(person, props.status, props.data).join(' · '),
      },
      rows: spacePersonActions({
        pressed: person,
        can: props.can,
        phase: props.phase,
        game: props.gameActions,
        capabilities: props.capabilities,
      }).map((entry) => row(entry, person)),
    };
  });
  return (
    <FloatingMenu
      open={props.person !== undefined}
      onClose={() => props.onClose()}
      anchor={props.anchor}
      placement="bottom-start"
      width={SPACE_PERSON_MENU_WIDTH}
      content={content()}
      label={props.person === undefined ? undefined : words.name(props.person)}
      dataSet={{ component: 'SpacePersonMenu', ...props.dataSet }}
    />
  );
}
