import type {
  LiveKind,
  OnlineNowFilter,
} from '@libs/observatory-shared-ts/live-session';
import type { OnlineNowEntry } from '@libs/observatory-shared-ts/online-now-query';
import { readOnlineSessions, type SessionReader } from './live-session-reads';
import { onlineNowEntries } from './online-now-entries';
import type { SyntheticPopulationPort } from './ports';
import { fitIntoResult } from './result-bounds';

const SHOWN: Readonly<Record<OnlineNowFilter, (kind: LiveKind) => boolean>> = {
  everyone: () => true,
  people: (kind) => kind === 'person',
  synthetic: (kind) => kind === 'synthetic',
};

export async function listOnlineNow(
  db: SessionReader,
  population: Pick<SyntheticPopulationPort, 'syntheticUsersOf'>,
  read: { readonly nowMs: number; readonly filter: OnlineNowFilter }
): Promise<OnlineNowEntry[]> {
  const rows = await readOnlineSessions(db, read.nowMs);
  const entries = await onlineNowEntries(db, population, rows);
  return fitIntoResult(
    entries.filter((entry) => SHOWN[read.filter](entry.kind))
  );
}
