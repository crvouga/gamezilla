import {
  type LiveActivity,
  type LivePlace,
  liveActivitySchema,
  livePlaceSchema,
} from '@libs/observatory-shared-ts/live-session';
import type { OnlineNowEntry } from '@libs/observatory-shared-ts/online-now-query';
import { ProfileReadRepository } from '@libs/profile-shared-ts/read-profile';
import type { LiveSessionRow, SessionReader } from './live-session-reads';
import type { SyntheticPopulationPort } from './ports';

function placeOf(value: string): LivePlace {
  const parsed = livePlaceSchema.safeParse(value);
  return parsed.success ? parsed.data : 'other';
}

function activityOf(value: string): LiveActivity {
  const parsed = liveActivitySchema.safeParse(value);
  return parsed.success ? parsed.data : 'browsing';
}

export async function onlineNowEntries(
  db: SessionReader,
  population: Pick<SyntheticPopulationPort, 'syntheticUsersOf'>,
  rows: readonly LiveSessionRow[]
): Promise<OnlineNowEntry[]> {
  const accounts = [...new Set(rows.map((row) => row.account_id))];
  const cards = await new ProfileReadRepository(db).readCardsByIds(accounts);
  const byId = new Map(cards.map((card) => [card.userId, card]));
  const synthetic = await population.syntheticUsersOf(db, accounts);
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
      place: placeOf(row.place),
      activity: activityOf(row.activity),
      game: row.game,
      heartbeatAtMs: new Date(row.heartbeat_at).getTime(),
    };
  });
}
