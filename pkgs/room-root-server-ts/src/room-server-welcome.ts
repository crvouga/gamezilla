import type { RoomConnection } from '@pkgs/room-root-shared-ts/room-server-types';
import type { RoomStorage } from '@pkgs/room-root-shared-ts/server-core-storage';
import type { RoomActor } from '@pkgs/room-root-shared-ts/types';
import { hasAuthority, readsHistory } from './room-server-connections';
import { sendConnectionWelcome } from './room-server-fanout';

type WelcomeView = Parameters<typeof sendConnectionWelcome>[0]['view'];

export type WelcomePorts = {
  readonly connections: ReadonlyMap<string, RoomConnection>;
  readonly storage: RoomStorage;
  readonly topic: string;
  readonly getRoster: () => readonly RoomActor[];
  readonly tip: () => Promise<number>;
  readonly view: (connection: RoomConnection) => WelcomeView;
};

export async function welcomeConnection(
  ports: WelcomePorts,
  connectionId: string,
  fromSeq: number
): Promise<void> {
  const conn = ports.connections.get(connectionId);
  if (conn === undefined) return;
  await sendConnectionWelcome({
    connection: conn,
    storage: ports.storage,
    topic: ports.topic,
    fromSeq,
    available: () => readsHistory(conn, hasAuthority(ports.connections)),
    roster: ports.getRoster(),
    tip: ports.tip,
    view: ports.view(conn),
  });
}

export async function welcomeDependentConnections(
  connections: ReadonlyMap<string, RoomConnection>,
  welcome: (connectionId: string) => Promise<void>
): Promise<void> {
  for (const conn of connections.values())
    if (conn.view.mode === 'dependent' || conn.view.mode === 'dependent-read')
      await welcome(conn.id);
}
