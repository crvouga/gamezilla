import { NO_GRANTS } from '@pkgs/room-root-shared-ts/room-server-types';
import type { RoomServiceReceipt } from '@pkgs/room-root-shared-ts/room-service';
import type {
  RoomActor,
  RoomCommandPayload,
  RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { changedPresence } from './room-server-connections';
import type { RoomDispatch } from './room-server-dispatch';

export type PresencePorts<S extends RoomState, Identity> = {
  readonly module: Pick<
    RoomDispatch<S, Identity>['connections'],
    'presenceCommand' | 'presentActor'
  >;
  readonly state: () => S;
  readonly authorities?: () => readonly string[];
  readonly roster: () => readonly RoomActor[];
  readonly now: () => number;
  readonly identity: Identity | string;
  readonly enqueue: <T>(work: () => Promise<T>) => Promise<T>;
  readonly inject: (
    args: {
      readonly id: string;
      readonly payload: RoomCommandPayload;
      readonly identity: Identity | string;
    },
    grants: readonly string[]
  ) => Promise<RoomServiceReceipt>;
};

export class RoomPresenceSync<S extends RoomState, Identity> {
  private key = '[]';
  private seq = 0;

  constructor(private readonly ports: PresencePorts<S, Identity>) {}

  note(): void {
    if (this.ports.module.presenceCommand === undefined) return;
    this.ports.enqueue(() => this.sync()).catch(noop);
  }

  private async sync(): Promise<void> {
    const { presentActor } = this.ports.module;
    const connected = this.ports.roster();
    const roster =
      presentActor === undefined ? connected : connected.filter(presentActor);
    const change = changedPresence(this.key, roster);
    if (change === null) return;
    const payload = this.ports.module.presenceCommand?.(
      this.ports.state(),
      change.present,
      roster,
      this.ports.authorities?.()
    );
    if (payload === null || payload === undefined) {
      this.key = change.key;
      return;
    }
    this.seq += 1;
    await this.ports.inject(
      {
        id: `presence:${String(this.ports.now())}:${String(this.seq)}`,
        payload,
        identity: this.ports.identity,
      },
      NO_GRANTS
    );
    this.key = change.key;
  }
}

function noop(): void {}
