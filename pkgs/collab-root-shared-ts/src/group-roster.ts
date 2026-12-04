import { present } from '@pkgs/assert-root-shared-ts/present';
import type { RoomActor } from '@pkgs/room-root-shared-ts/types';

export type ParticipantPresence = {
  readonly id: string;
  readonly clients: readonly RoomActor[];
  readonly clientCount: number;
  readonly isYou: boolean;
};

export function groupRosterByParticipant(
  roster: readonly RoomActor[],
  selfClientId: string | null
): readonly ParticipantPresence[] {
  const order: string[] = [];
  const byId = new Map<string, RoomActor[]>();
  for (const client of roster) {
    const existing = byId.get(client.id);
    if (existing === undefined) {
      order.push(client.id);
      byId.set(client.id, [client]);
    } else {
      existing.push(client);
    }
  }
  return order.map((id) => {
    const clients = present(byId.get(id), 'byId.get(id)');
    const isYou =
      selfClientId !== null && clients.some((c) => c.clientId === selfClientId);
    return {
      id,
      clients,
      clientCount: clients.length,
      isYou,
    };
  });
}
