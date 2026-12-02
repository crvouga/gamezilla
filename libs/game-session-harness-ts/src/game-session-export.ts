import { downloadedExport } from '@libs/account-privacy-harness-ts/privacy-reads';
import type { GameSession } from '@libs/game-session-shared-ts/game-session-state';
import { GAME_SESSION_PRIVACY } from '@libs/game-session-sub-shared-ts/account-privacy';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { isGameSessionList } from './game-session-json';
import { isRecord } from './json-shape';

function exportedGameSessionList(detail: unknown): unknown {
  if (!isRecord(detail)) return undefined;
  const { categories } = detail;
  if (!isRecord(categories)) return undefined;
  const { [GAME_SESSION_PRIVACY.name]: category } = categories;
  if (!isRecord(category)) return undefined;
  const { gameSessions } = category;
  return gameSessions;
}

export async function readExportedGameSessions(
  s: ProductHarness,
  actor: string
): Promise<readonly GameSession[] | null> {
  const data = await downloadedExport(s, actor);
  if (data === null) return null;
  const detail: unknown = JSON.parse(data.export_detail);
  const games = exportedGameSessionList(detail);
  if (!isGameSessionList(games))
    throw new Error('The personal-data export has no Game Sessions');
  return games;
}
