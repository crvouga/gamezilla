import { decideResourceGrant } from '@libs/permissions-shared-ts/decide-resource-grant';
import type { SpacePresenceRole } from '@libs/permissions-shared-ts/permission-catalog';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { SpaceDeviceControlAttr } from '@libs/spaces-device-shared-ts/space-device-state';
import { isViewingSpaceClient } from '@libs/spaces-device-shared-ts/space-presence-client-id';
import { SpaceMembersRoomAttr } from '@libs/spaces-shared-ts/space-members-messages';
import type { Message } from '@pkgs/message-shared-ts/message';
import type { LiveRoomPorts } from '@pkgs/room-root-shared-ts/runtime';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import type { MatchSimulationControl as ControlProof } from './simulation-match-input';

export const MATCH_CONTROL_REFRESH_MS = 250;

function roomPresence(
  state: RoomState,
  identity: string
): SpacePresenceRole | null {
  if (!Object.hasOwn(SpaceMembersRoomAttr.seats.from(state), identity))
    return null;
  return SpaceMembersRoomAttr.hostMemberId.from(state) === identity
    ? 'host'
    : 'guest';
}

function mayControl(state: RoomState, identity: string): boolean {
  return decideResourceGrant({
    actorId: identity,
    key: PERMISSION.gameMultiplayerControl,
    scope: { spacePresence: roomPresence(state, identity) },
  }).allowed;
}

function owns(
  state: RoomState,
  identity: string,
  proof: ControlProof
): boolean {
  const control = SpaceDeviceControlAttr.controls.from(state)[identity];
  return (
    !SpaceMembersRoomAttr.stopped.from(state) &&
    mayControl(state, identity) &&
    isViewingSpaceClient(proof.clientId) &&
    control?.clientId === proof.clientId &&
    control.token === proof.token &&
    SpaceDeviceControlAttr.roster
      .from(state)
      .some(
        (actor) => actor.id === identity && actor.clientId === proof.clientId
      )
  );
}

function sameControl(
  previous: ControlProof | undefined,
  next: ControlProof
): boolean {
  return (
    previous?.token === next.token &&
    previous.clientId === next.clientId &&
    previous.spaceId === next.spaceId
  );
}

export class MatchSimulationControl {
  private readonly tracked = new Map<string, ControlProof>();
  private timer: unknown;
  private disposed = false;
  private refreshing = false;

  constructor(
    private readonly ports: LiveRoomPorts<Message>,
    private readonly reset: () => void
  ) {}

  private async valid(identity: string, proof: ControlProof): Promise<boolean> {
    if (this.ports.readRoom === undefined) return false;
    try {
      return owns(
        await this.ports.readRoom(`space:${proof.spaceId}`),
        identity,
        proof
      );
    } catch {
      return false;
    }
  }

  async accept(identity: string, proof: ControlProof): Promise<boolean> {
    const valid = await this.valid(identity, proof);
    if (this.disposed) return false;
    const previous = this.tracked.get(identity);
    if (!valid) {
      if (sameControl(previous, proof)) {
        this.tracked.delete(identity);
        this.reset();
      }
      return false;
    }
    if (previous !== undefined && !sameControl(previous, proof)) this.reset();
    this.tracked.set(identity, proof);
    this.schedule();
    return true;
  }

  private schedule(): void {
    if (this.disposed || this.timer !== undefined || this.tracked.size === 0)
      return;
    this.timer = this.ports.timers.setInterval(() => {
      void this.refresh();
    }, MATCH_CONTROL_REFRESH_MS);
  }

  private async refresh(): Promise<void> {
    if (this.refreshing || this.disposed) return;
    this.refreshing = true;
    const checked = await Promise.all(
      [...this.tracked].map(async ([identity, proof]) => ({
        identity,
        proof,
        valid: await this.valid(identity, proof),
      }))
    );
    this.ports.enqueue(() => {
      this.refreshing = false;
      if (this.disposed) return;
      let changed = false;
      for (const { identity, proof, valid } of checked) {
        if (valid || !sameControl(this.tracked.get(identity), proof)) continue;
        this.tracked.delete(identity);
        changed = true;
      }
      if (changed) this.reset();
      if (this.tracked.size === 0) this.clear();
    });
  }

  clear(): void {
    if (this.timer !== undefined) this.ports.timers.clearInterval(this.timer);
    this.timer = undefined;
    this.tracked.clear();
  }

  dispose(): void {
    this.disposed = true;
    this.clear();
  }
}
