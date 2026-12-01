import type { RoomActor } from '@pkgs/room-root-shared-ts/types';
import {
  type AvatarSizeName,
  avatarPixels,
  avatarSizePx,
} from '@pkgs/ui-root-client-ts/avatar';
import { AvatarGroup } from '@pkgs/ui-root-client-ts/avatar-group';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { componentDataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';

import { ParticipantColorRing } from '../participant-color-ring/index';

export type PresenceStripProps = {
  /** Flat per-client roster (same order as the server snapshot). */
  clients: readonly RoomActor[];
  colorForParticipant: (participantId: string) => string;
  renderAvatar: (actor: RoomActor, size: AvatarSizeName) => JSX.Element;
  size?: AvatarSizeName;
  maxVisible?: number;
  onPress?: () => void;
  dataSet?: ComponentDataSet;
};

/**
 * Presence strip: one face per connected client, ringed in participant color.
 */
export function PresenceStrip(props: PresenceStripProps): JSX.Element {
  const ringSize = () => avatarSizePx(props.size ?? 'sm') + 4;
  return (
    <AvatarGroup
      size={avatarPixels(ringSize())}
      maxVisible={props.maxVisible ?? 5}
      onClick={props.onPress}
      {...componentDataAttrs('PresenceStrip', props.dataSet)}
    >
      <For each={props.clients}>
        {(client) => (
          <ParticipantColorRing
            color={props.colorForParticipant(client.id)}
            size={ringSize()}
            borderWidth={2}
          >
            {props.renderAvatar(client, props.size ?? 'sm')}
          </ParticipantColorRing>
        )}
      </For>
    </AvatarGroup>
  );
}
