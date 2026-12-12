import {
  initialSpaceDeviceToken,
  SpaceDeviceControlAttr,
} from '@libs/spaces-device-shared-ts/space-device-state';
import type { Message } from '@pkgs/message-shared-ts/message';
import { assertRoomModuleName } from '@pkgs/room-root-shared-ts/types';
import type { GameDefinition } from './game';
import { GamesRoomAttr } from './games';
import { SpaceDeviceCommand } from './space-device-control';
import { SpaceMembersRoomAttr } from './space-members-messages';
import { createSpaceModule } from './space-module';

export function gameRoomFixture(
  game: GameDefinition,
  members: readonly string[],
  authority = false
) {
  const { initial, decide, reduce } = createSpaceModule(
    assertRoomModuleName('game-fixture'),
    [game],
    { now: () => 0, random: () => 0.5, authority }
  );
  const seats = Object.fromEntries(
    members.map((id) => [id, { joinedAt: new Date(0).toISOString() }])
  );
  const roster = members.map((id) => ({ id, clientId: 'device-' + id }));
  const controls = Object.fromEntries(
    roster.map(({ id, clientId }) => [
      id,
      { clientId, token: initialSpaceDeviceToken(clientId) },
    ])
  );
  function envelope(identity: string, command: Message, serial: number) {
    const clientId = 'device-' + identity;
    return {
      id: String(serial),
      ts: serial,
      clientId,
      payload: SpaceDeviceCommand({
        clientId,
        token: initialSpaceDeviceToken(clientId),
        command,
      }),
    };
  }
  return {
    decide,
    reduce,
    envelope,
    initial: {
      ...initial(),
      ...SpaceDeviceControlAttr.roster(roster),
      ...SpaceDeviceControlAttr.controls(controls),
      ...GamesRoomAttr.selected(game.id),
      ...SpaceMembersRoomAttr.seats(seats),
    },
  };
}
