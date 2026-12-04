// @io-wall-ok process
import { execFileSync } from 'node:child_process';

export const SECRETS_RANGE_ENV = 'VERIFY_SECRETS_RANGE';

const DEFAULT_BASE_REF = 'origin/main';

type Git = (args: readonly string[]) => string | undefined;

function refOverride(value: string | undefined): string | undefined {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? undefined : trimmed;
}

export function secretsScanRange(
  env: NodeJS.ProcessEnv,
  git: Git = wallGit
): string {
  const isPullRequest =
    (env['GH_EVENT'] ?? env['GITHUB_EVENT_NAME']) === 'pull_request';
  const prHead = isPullRequest ? refOverride(env['PR_HEAD']) : undefined;
  const prBase = isPullRequest ? refOverride(env['PR_BASE']) : undefined;
  const head = prHead ?? git(['rev-parse', 'HEAD']);
  if (head === undefined) throw new Error('secrets scan: no HEAD commit');
  const base = git(['merge-base', prBase ?? DEFAULT_BASE_REF, head]);
  if (base === undefined || base === head) return `${head}~1..${head}`;
  return `${base}..${head}`;
}

function wallGit(args: readonly string[]): string | undefined {
  try {
    const out = execFileSync('git', [...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return out === '' ? undefined : out;
  } catch {
    return undefined;
  }
}
