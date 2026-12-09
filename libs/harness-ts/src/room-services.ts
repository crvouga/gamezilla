import type { EnvTime } from '@libs/sub-shared-ts/sync';
import type { AuthProviderModule } from '@pkgs/auth-root-shared-ts/auth-provider-module';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { Session } from '@pkgs/harness-root-shared-ts/runtime-types';
import type { RoomServicePort } from '@pkgs/room-root-shared-ts/room-service';
import type { SecretStore } from '@pkgs/secret-store-shared-ts/interface';
import type { HarnessComposition, HarnessRoomNode } from './composition';
import { noRoomNode } from './composition';
import { harnessRoomGateway } from './room-gateway';
import type { HarnessSql } from './sql-types';

function buildRoomServerEnv(args: {
  readonly session: Session;
  readonly seed: bigint;
  readonly timers: Timers;
}): EnvTime {
  const { session, seed, timers } = args;
  return {
    clock: session.ports.clock,
    timers,
    createId: session.ports.createId,
    random: session.ports.random,
    seed,
  };
}
export function createHarnessRooms(args: {
  readonly session: Session;
  readonly composition: HarnessComposition;
  readonly seed: bigint;
  readonly timers: Timers;
  readonly serverSql: HarnessSql;
  readonly auth?: AuthProviderModule | undefined;
  readonly secrets?: SecretStore | undefined;
  readonly serverRooms?: RoomServicePort | undefined;
}) {
  const { session, composition, seed, timers, serverSql, auth, secrets } = args;
  if (args.serverRooms !== undefined) {
    return {
      roomNode: { ...noRoomNode(composition.name), services: args.serverRooms },
      rooms: args.serverRooms,
    };
  }
  const rooms: RoomServicePort = {
    setAvailability: (topic, available) =>
      roomNode.services.setAvailability(topic, available),
    read: (topic) => roomNode.services.read(topic),
    send: (topic, id, payload) => roomNode.services.send(topic, id, payload),
    eraseIdentity: (topic, identity, replacement) =>
      roomNode.services.eraseIdentity(topic, identity, replacement),
    disconnect: (topic, identity) =>
      roomNode.services.disconnect(topic, identity),
  };
  const roomNode: HarnessRoomNode =
    composition.roomNode?.(
      buildRoomServerEnv({ session, seed, timers }),
      harnessRoomGateway({
        composition,
        serverSql,
        clock: session.ports.clock,
        createId: session.ports.createId,
        rooms,
        ...(auth === undefined ? {} : { auth }),
        ...(secrets === undefined ? {} : { secrets }),
      })
    ) ?? noRoomNode(composition.name);
  return { roomNode, rooms };
}
