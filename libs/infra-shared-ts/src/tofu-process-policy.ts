import { z } from 'zod';
import { type Target, type TofuPaths, varFileArgs } from './tofu-command';

export function mayPrintToolStdout(
  operation: string,
  capture: boolean
): boolean {
  return !capture && !['show', 'output', 'state'].includes(operation);
}

export function toolDeadline(operation: string) {
  return operation === 'apply'
    ? {}
    : { timeout: 180_000, killSignal: 'SIGINT' as const };
}

const LOCK_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function stateUnlockArgs(
  lockId: string,
  paths: TofuPaths,
  target: Target
): readonly string[] {
  if (!LOCK_ID.test(lockId))
    throw new Error('Supply the exact abandoned OpenTofu lock UUID');
  return ['force-unlock', '-force', ...varFileArgs(paths, target), lockId];
}

export function repositoryUnlockArgs(
  lockId: string,
  paths: TofuPaths
): readonly string[] {
  return stateUnlockArgs(lockId, paths, { stack: 'bootstrap', env: null });
}

const HOSTED_JOB_LIMIT_MS = 6 * 60 * 60 * 1000;
const LOCK_AGE_MARGIN_MS = 60 * 60 * 1000;

export function stateLockKey(target: Target): string {
  return `${target.stack}/${target.env ?? 'global'}.tfstate.tflock`;
}

const LockInfo = z.looseObject({
  ID: z.string(),
  Who: z.string(),
  Created: z.string(),
});

function lockInfoOf(lockObject: string): z.infer<typeof LockInfo> | null {
  let json: unknown;
  try {
    json = JSON.parse(lockObject);
  } catch {
    return null;
  }
  const parsed = LockInfo.safeParse(json);
  return parsed.success ? parsed.data : null;
}

function isHostedRunnerLock(info: z.infer<typeof LockInfo>): boolean {
  return LOCK_ID.test(info.ID) && info.Who.startsWith('runner@');
}

export function abandonedLockId(lockObject: string, now: Date): string | null {
  const info = lockInfoOf(lockObject);
  if (info === null || !isHostedRunnerLock(info)) return null;
  const created = Date.parse(info.Created);
  if (Number.isNaN(created)) return null;
  const age = now.getTime() - created;
  return age > HOSTED_JOB_LIMIT_MS + LOCK_AGE_MARGIN_MS ? info.ID : null;
}
