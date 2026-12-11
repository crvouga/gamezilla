import type { LocalizedString } from '@pkgs/i18n-shared-ts/localized-string';
import type { RoomActor } from '@pkgs/room-root-shared-ts/types';
import type { AvatarSizeName } from '@pkgs/ui-root-client-ts/avatar';
import { List, ListItem } from '@pkgs/ui-root-client-ts/list';
import { StatusDot } from '@pkgs/ui-root-client-ts/status-dot';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { componentDataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';

import { ParticipantColorRing } from '../participant-color-ring/index';

export type PresenceRosterRow = {
  readonly client: RoomActor;
  readonly title: JSX.Element;
  readonly subtitle?: LocalizedString;
  readonly isYou?: boolean;
  readonly isThisTab?: boolean;
  readonly isHost?: boolean;
  readonly idle?: boolean;
  readonly offline?: boolean;
  readonly badges?: JSX.Element;
  readonly dataSet?: Record<string, string> | undefined;
};

export type PresenceRosterListProps = {
  rows: readonly PresenceRosterRow[];
  colorForParticipant: (participantId: string) => string;
  renderAvatar: (actor: RoomActor, size: AvatarSizeName) => JSX.Element;
  dataSet?: ComponentDataSet;
};

/**
 * Roster list: one row per connected client.
 */
export function PresenceRosterList(
  props: PresenceRosterListProps
): JSX.Element {
  return (
    <List {...componentDataAttrs('PresenceRosterList', props.dataSet)}>
      <For each={props.rows}>
        {(row) => (
          <ListItem
            title={row.title}
            {...(row.subtitle !== undefined ? { subtitle: row.subtitle } : {})}
            leading={
              <div class="box flex-row gap-2 items-center">
                <ParticipantColorRing
                  color={props.colorForParticipant(row.client.id)}
                  size={40}
                  borderWidth={2}
                >
                  {props.renderAvatar(row.client, 'sm')}
                </ParticipantColorRing>
                <StatusDot
                  status={
                    row.offline ? 'offline' : row.idle ? 'warning' : 'online'
                  }
                  size="sm"
                />
              </div>
            }
            trailing={row.badges}
            {...(row.dataSet !== undefined ? { dataSet: row.dataSet } : {})}
          />
        )}
      </For>
    </List>
  );
}
