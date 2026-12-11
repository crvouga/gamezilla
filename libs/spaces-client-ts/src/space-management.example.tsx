import type { JSX } from '@solidjs/web';
import { createSignal } from 'solid-js';
import {
  SPACE_SETTINGS_HOME,
  type SpaceManagementPage,
} from './space-management-context';
import { SpaceManagementView } from './space-management-view';
import {
  SpaceMemberRosterView,
  type SpaceMemberRosterViewProps,
} from './space-member-roster-view';
import {
  SpaceSharingPanel,
  type SpaceSharingPanelProps,
} from './space-sharing-panel';
import { AVERY, HOSTED_SPACE, JORDAN, MEMBERS } from './spaces-story.example';

export type SharingExampleProps = SpaceSharingPanelProps & {
  readonly onClose: () => void;
};

export function SharingExample(props: SharingExampleProps): JSX.Element {
  const [page, navigate] = createSignal<SpaceManagementPage>({
    area: 'people',
    tab: 'sharing',
  });
  return (
    <SpaceManagementView
      page={page()}
      onNavigate={(next) => navigate(next)}
      onClose={() => props.onClose()}
      spaceName={HOSTED_SPACE.title}
      people={<SpaceMemberRosterView members={MEMBERS} />}
      sharing={<SpaceSharingPanel {...props} />}
    />
  );
}

export function PeopleExample(
  props: SpaceMemberRosterViewProps & {
    readonly onClose: () => void;
    readonly settings?: boolean;
    readonly guest?: boolean;
    readonly presenceOnly?: boolean;
    readonly onRename?: (() => void) | undefined;
  }
): JSX.Element {
  const manages = () => props.settings === true && props.guest !== true;
  const [page, navigate] = createSignal<SpaceManagementPage>(
    (): SpaceManagementPage =>
      props.settings
        ? SPACE_SETTINGS_HOME[manages() ? 'manager' : 'member']
        : { area: 'people', tab: 'people' }
  );
  return (
    <SpaceManagementView
      page={page()}
      onNavigate={(next) => navigate(next)}
      onClose={() => props.onClose()}
      spaceName={HOSTED_SPACE.title}
      onRename={props.onRename}
      canManage={manages()}
      presenceOnly={props.presenceOnly}
      people={
        <SpaceMemberRosterView
          {...props}
          onRemove={
            props.presenceOnly || props.guest ? undefined : props.onRemove
          }
          onShare={
            props.presenceOnly
              ? undefined
              : () => {
                  props.onShare?.();
                  navigate({ area: page().area, tab: 'sharing' });
                }
          }
        />
      }
      sharing={
        <SpaceSharingPanel
          canManage={manages()}
          peopleStatus="ready"
          people={[AVERY, JORDAN]}
          hostId={AVERY.id}
          viewerId={manages() ? AVERY.id : JORDAN.id}
          onRemovePerson={(person) => props.onRemove?.(person)}
          onCopyLink={() => Promise.resolve()}
        />
      }
    />
  );
}
