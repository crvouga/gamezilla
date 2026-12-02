import {
  type LiveActivity,
  type LiveFrame,
  type LiveHeartbeat,
  type LiveHeartbeatAnswer,
  type LiveKind,
  type LivePlace,
  liveActivitySchema,
  livePlaceSchema,
  type OnlineNowFilter,
} from '@libs/observatory-shared-ts/live-session';
import { ProfileReadRepository } from '@libs/profile-shared-ts/read-profile';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { SqlClient } from '@pkgs/sql-client-root-shared-ts/interface';
import { heartbeatTransaction } from './heartbeat-transaction';
import {
  type LiveDevice,
  type LiveSessionRow,
  LiveSessions,
} from './live-sessions';
import type { ObservatoryPorts } from './ports';

export type OnlineNowEntry = {
  readonly sessionId: string;
  readonly kind: LiveKind;
  readonly syntheticUserId: string | null;
  readonly paused: boolean;
  readonly username: string;
  readonly avatarConfig: string | null;
  readonly accountId: string;
  readonly place: LivePlace;
  readonly activity: LiveActivity;
  readonly game: string | null;
  readonly heartbeatAtMs: number;
};

export type LiveWatchView =
  | {
      readonly online: true;
      readonly entry: OnlineNowEntry;
      readonly frame: LiveFrame | null;
    }
  | { readonly online: false };

const SHOWN: Readonly<Record<OnlineNowFilter, (kind: LiveKind) => boolean>> = {
  everyone: () => true,
  people: (kind) => kind === 'person',
  synthetic: (kind) => kind === 'synthetic',
};

export class UserObservatory {
  constructor(
    private readonly db: SqlClient,
    private readonly ports: ObservatoryPorts
  ) {}

  private async entries(
    rows: readonly LiveSessionRow[]
  ): Promise<OnlineNowEntry[]> {
    const accounts = [...new Set(rows.map((row) => row.account_id))];
    const cards = await new ProfileReadRepository(this.db).readCardsByIds(
      accounts
    );
    const byId = new Map(cards.map((card) => [card.userId, card]));
    const synthetic = await this.ports.population.syntheticUsersOf(
      this.db,
      accounts
    );
    return rows.map((row) => {
      const user = synthetic.get(row.account_id) ?? null;
      return {
        sessionId: row.id,
        kind: user === null ? 'person' : 'synthetic',
        syntheticUserId: user?.id ?? null,
        paused: user?.paused ?? false,
        username: byId.get(row.account_id)?.username ?? '',
        avatarConfig: byId.get(row.account_id)?.avatarConfig ?? null,
        accountId: row.account_id,
        place: livePlaceSchema.parse(row.place),
        activity: liveActivitySchema.parse(row.activity),
        game: row.game,
        heartbeatAtMs: new Date(row.heartbeat_at).getTime(),
      };
    });
  }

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
    if (sessionId !== null) await this.ports.frameChanged(sessionId);
    return sessionId !== null;
  }

  async onlineNow(filter: OnlineNowFilter): Promise<OnlineNowEntry[]> {
    const rows = await new LiveSessions(this.db, this.ports).onlineNow();
    return (await this.entries(rows)).filter((entry) =>
      SHOWN[filter](entry.kind)
    );
  }

  async watch(sessionId: string, watcherId: string): Promise<LiveWatchView> {
    const result = await this.db.transaction(async (tx) => {
      const sessions = new LiveSessions(tx, this.ports);
      const session = await sessions.session(sessionId);
      if (session === null) return null;
      const started = await sessions.watch({
        accountId: session.account_id,
        deviceId: session.device_id,
      });
      if (started)
        await this.ports.population.recordWatchStarted(tx, {
          actorId: watcherId,
          sessionId,
          watchedAccountId: session.account_id,
        });
      return { session, started };
    });
    if (result === null) return { online: false };
    if (result.started) await this.ports.wakeAccount(result.session.account_id);
    const [entry] = await this.entries([result.session]);
    const frame =
      result.session.frame === null || result.session.frame_at === null
        ? null
        : {
            html: result.session.frame,
            capturedAtMs: new Date(result.session.frame_at).getTime(),
          };
    return { online: true, entry: present(entry, 'entry'), frame };
  }
}
