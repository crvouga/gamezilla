import type { HttpFetch } from '@pkgs/http-client-shared-ts/types';
import { z } from 'zod';
import type { EnvFile } from './env-file';
import { GLOBAL } from './global';
import { resourceNames } from './naming';

const API = 'https://api.planetscale.com/v1';

export const LIVE_BRANCH = 'main';

export type DatabaseAddress = {
  readonly organization: string;
  readonly database: string;
};

export function databaseOf(env: Pick<EnvFile, 'suffix'>): DatabaseAddress {
  return {
    organization: GLOBAL.planetscale.organization,
    database: resourceNames(GLOBAL.project, env.suffix).database,
  };
}

export type ServiceToken = { readonly id: string; readonly token: string };

export function authorization(token: ServiceToken): string {
  return `${token.id}:${token.token}`;
}

function branchPath(at: DatabaseAddress, branch: string): string {
  const part = encodeURIComponent;
  return `${API}/organizations/${part(at.organization)}/databases/${part(at.database)}/branches/${part(branch)}`;
}

export function successfulBackupsUrl(input: {
  readonly at: DatabaseAddress;
  readonly branch: string;
  readonly fromMs: number;
}): string {
  const query = new URLSearchParams({
    state: 'success',
    from: new Date(input.fromMs).toISOString(),
    per_page: '100',
  });
  return `${branchPath(input.at, input.branch)}/backups?${query.toString()}`;
}

export function branchUrl(at: DatabaseAddress, branch: string): string {
  return branchPath(at, branch);
}

export type Backup = {
  readonly id: string;
  readonly state: string;
  readonly startedAtMs: number | null;
};

const backupList = z.object({
  data: z.array(
    z.looseObject({
      id: z.string(),
      state: z.string(),
      started_at: z.string().nullish(),
    })
  ),
});

function epochMs(text: string | null | undefined): number | null {
  if (text === null || text === undefined) return null;
  const ms = Date.parse(text);
  return Number.isNaN(ms) ? null : ms;
}

export function parseBackups(json: unknown): readonly Backup[] {
  return backupList.parse(json).data.map((backup) => ({
    id: backup.id,
    state: backup.state,
    startedAtMs: epochMs(backup.started_at),
  }));
}

export const FRESH_BACKUP_WINDOW_MS = 26 * 60 * 60 * 1000;

export function freshBackup(
  backups: readonly Backup[],
  nowMs: number
): Backup | null {
  const since = nowMs - FRESH_BACKUP_WINDOW_MS;
  let newest: Backup | null = null;
  for (const backup of backups) {
    const started = backup.startedAtMs;
    if (backup.state !== 'success' || started === null) continue;
    if (started < since || started > nowMs) continue;
    if (newest === null || started > (newest.startedAtMs ?? 0)) newest = backup;
  }
  return newest;
}

async function getJson(
  send: HttpFetch,
  url: string,
  token: ServiceToken
): Promise<unknown> {
  const response = await send(url, {
    headers: {
      authorization: authorization(token),
      accept: 'application/json',
    },
  });
  const text = await response.text();
  if (!response.ok)
    throw new Error(
      `PlanetScale answered ${String(response.status)} for ${url}: ${text.slice(0, 240)}`
    );
  return JSON.parse(text) as unknown;
}

export async function recentBackups(input: {
  readonly fetch: HttpFetch;
  readonly token: ServiceToken;
  readonly at: DatabaseAddress;
  readonly nowMs: number;
}): Promise<readonly Backup[]> {
  const url = successfulBackupsUrl({
    at: input.at,
    branch: LIVE_BRANCH,
    fromMs: input.nowMs - FRESH_BACKUP_WINDOW_MS,
  });
  return parseBackups(await getJson(input.fetch, url, input.token));
}

const branchState = z.looseObject({ ready: z.boolean().nullish() });

export function parseBranchReady(json: unknown): boolean {
  return branchState.parse(json).ready === true;
}

export async function branchReady(input: {
  readonly fetch: HttpFetch;
  readonly token: ServiceToken;
  readonly at: DatabaseAddress;
  readonly branch: string;
}): Promise<boolean> {
  return parseBranchReady(
    await getJson(input.fetch, branchUrl(input.at, input.branch), input.token)
  );
}
