/**
 * Reading an environment's PlanetScale backups and branches, never changing
 * them (OpenTofu owns every change): Health's check that a fresh copy of the
 * app's data exists (`specs/runtime/data-copies.feature`), and the restore
 * drill's wait for its copy to come up (`libs/infra-server-ts/scripts/restore-drill.ts`).
 * The transport is injected; this module only builds requests and decides.
 */

import type { HttpFetch } from '@pkgs/http-client-shared-ts/types';
import { z } from 'zod';
import type { EnvFile } from './env-file';
import { GLOBAL } from './global';

const API = 'https://api.planetscale.com/v1';

/** The branch every environment's database serves from (`modules/database`). */
export const LIVE_BRANCH = 'main';

/** Where an environment's database lives, named as `modules/database` names it. */
export type DatabaseAddress = {
  readonly organization: string;
  readonly database: string;
};

export function databaseOf(env: Pick<EnvFile, 'suffix'>): DatabaseAddress {
  return {
    organization: GLOBAL.planetscale.organization,
    database: `${GLOBAL.project}-${env.suffix}-pg`,
  };
}

/** A service token (`PLANETSCALE_SERVICE_TOKEN_ID` / `PLANETSCALE_SERVICE_TOKEN`). */
export type ServiceToken = { readonly id: string; readonly token: string };

/** PlanetScale's service-token header: `<id>:<token>`. */
export function authorization(token: ServiceToken): string {
  return `${token.id}:${token.token}`;
}

function branchPath(at: DatabaseAddress, branch: string): string {
  const part = encodeURIComponent;
  return `${API}/organizations/${part(at.organization)}/databases/${part(at.database)}/branches/${part(branch)}`;
}

/** Successful backups of `branch` that started at or after `fromMs`. */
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
  /** Epoch ms; null when PlanetScale has not started it. */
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

/** The `data` of a backup list answer. Throws on any other shape. */
export function parseBackups(json: unknown): readonly Backup[] {
  return backupList.parse(json).data.map((backup) => ({
    id: backup.id,
    state: backup.state,
    startedAtMs: epochMs(backup.started_at),
  }));
}

/**
 * How recent the newest complete copy must be. The spec promises a copy
 * "within the last day"; PlanetScale's default schedule takes one every 12
 * hours, so a healthy database always has one under 12 hours old and two
 * missed in a row still leave one under 24. The extra 2 hours absorb when a
 * scheduled backup actually starts and how long it takes to succeed, so the
 * check fails when a day's backups are missing, not when one ran late.
 */
export const FRESH_BACKUP_WINDOW_MS = 26 * 60 * 60 * 1000;

/**
 * The newest backup that completed (`success`) and started within
 * {@link FRESH_BACKUP_WINDOW_MS} of `nowMs`, or null when there is none.
 * A backup still running, failed or canceled is not a copy.
 */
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

/** The successful backups of the live branch started in the freshness window. */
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

/** Whether a branch answers queries yet (`ready` on PlanetScale's branch). */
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
