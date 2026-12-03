import type {
  LiveFrame,
  LiveHeartbeat,
  LiveHeartbeatAnswer,
} from '@libs/observatory-shared-ts/live-session';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { heartbeatTransaction } from './heartbeat-transaction';
import { type LiveDevice, LiveSessions } from './live-sessions';
import type { ObservatoryPorts } from './ports';

export class UserObservatory {
  constructor(
    private readonly db: SqlClient,
    private readonly ports: ObservatoryPorts
  ) {}

  async heartbeat(
    device: LiveDevice,
    value: LiveHeartbeat
  ): Promise<LiveHeartbeatAnswer> {
    const { changed, watched } = await heartbeatTransaction({
      db: this.db,
      ports: this.ports,
      device,
      value,
    });
    if (changed) await this.ports.presenceChanged();
    return { watched };
  }

  async end(device: LiveDevice): Promise<void> {
    const ended = await this.db.transaction((tx) =>
      new LiveSessions(tx, this.ports).end(device)
    );
    if (ended) await this.ports.presenceChanged();
  }

  async frame(device: LiveDevice, value: LiveFrame): Promise<boolean> {
    const sessionId = await this.db.transaction((tx) =>
      new LiveSessions(tx, this.ports).frame(device, value)
    );
    if (sessionId !== null) await this.ports.frameChanged();
    return sessionId !== null;
  }
}
