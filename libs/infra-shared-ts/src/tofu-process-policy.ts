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

export function abandonedLockId(lockObject: string, now: Date): string | null {
  let info: unknown;
  try {
    info = JSON.parse(lockObject);
  } catch {
    return null;
  }
  if (typeof info !== 'object' || info === null) return null;
  const { ID, Who, Created } = info as Record<string, unknown>;
  if (typeof ID !== 'string' || !LOCK_ID.test(ID)) return null;
  if (typeof Who !== 'string' || !Who.startsWith('runner@')) return null;
  if (typeof Created !== 'string') return null;
  const created = Date.parse(Created);
  if (Number.isNaN(created)) return null;
  const age = now.getTime() - created;
  return age > HOSTED_JOB_LIMIT_MS + LOCK_AGE_MARGIN_MS ? ID : null;
}
