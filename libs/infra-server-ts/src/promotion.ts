// @io-wall-ok locale
export type CommitRelation = 'ahead' | 'identical' | 'behind' | 'diverged';

export type PromotionDecision =
  | { readonly kind: 'promote' }
  | { readonly kind: 'skip'; readonly reason: 'identical' | 'superseded' }
  | { readonly kind: 'refuse'; readonly reason: string };

export type LiveRelease = {
  readonly versionId: string | undefined;
  readonly commit: string | undefined;
};

export const COMMIT_SHA = /^[0-9a-f]{40}$/;

const RELATIONS: readonly string[] = [
  'ahead',
  'identical',
  'behind',
  'diverged',
];

export function parseRelation(status: unknown): CommitRelation {
  if (typeof status === 'string' && RELATIONS.includes(status)) {
    return status as CommitRelation;
  }
  throw new Error(`unknown commit relation '${String(status)}'`);
}

export function decidePromotion(
  liveCommit: string | undefined,
  relation: CommitRelation | undefined
): PromotionDecision {
  if (liveCommit === undefined) return { kind: 'promote' };
  switch (relation) {
    case 'ahead':
      return { kind: 'promote' };
    case 'identical':
      return { kind: 'skip', reason: 'identical' };
    case 'behind':
      return { kind: 'skip', reason: 'superseded' };
    case 'diverged':
      return {
        kind: 'refuse',
        reason: `candidate and live commit ${liveCommit} have diverged`,
      };
    default:
      return {
        kind: 'refuse',
        reason: `could not order the candidate against live commit ${liveCommit}`,
      };
  }
}

export function commitOf(
  ...messages: readonly (string | undefined)[]
): string | undefined {
  return messages.find((message) => message && COMMIT_SHA.test(message));
}

export function promotionMessage(commit: string): string {
  return commit;
}

export function rollbackMessage(commit: string): string {
  return `rollback: ${commit} failed its smoke check`;
}

const ROLLBACK_MESSAGE = /^rollback\b/i;

export function isRollbackMessage(message: string | undefined): boolean {
  return ROLLBACK_MESSAGE.test(message ?? '');
}

export type RecordedDeployment = {
  readonly created_on: string;
  readonly versions: readonly {
    readonly version_id: string;
    readonly percentage: number;
  }[];
  readonly annotations?: Readonly<Record<string, string>> | undefined;
};

const DEPLOYMENT_MESSAGE = 'workers/message';

function leadingVersion(deployment: RecordedDeployment): string | undefined {
  return [...deployment.versions].sort((a, b) => b.percentage - a.percentage)[0]
    ?.version_id;
}

export function liveRelease(
  deployments: readonly RecordedDeployment[]
): LiveRelease {
  const newestFirst = [...deployments].sort((a, b) =>
    b.created_on.localeCompare(a.created_on)
  );
  const versionId = newestFirst[0] && leadingVersion(newestFirst[0]);
  if (versionId === undefined) return { versionId, commit: undefined };
  const releasing = newestFirst.find(
    (deployment) =>
      leadingVersion(deployment) === versionId &&
      commitOf(deployment.annotations?.[DEPLOYMENT_MESSAGE]) !== undefined
  );
  return {
    versionId,
    commit: commitOf(releasing?.annotations?.[DEPLOYMENT_MESSAGE]),
  };
}

export function parseCrons(wranglerToml: string): readonly string[] {
  const section = /^\[triggers\]\s*$([\s\S]*?)(?=^\[|(?![\s\S]))/m.exec(
    wranglerToml
  )?.[1];
  if (section === undefined) return [];
  const list = /^\s*crons\s*=\s*\[([^\]]*)\]/m.exec(section)?.[1];
  if (list === undefined) return [];
  const crons = JSON.parse(`[${list}]`) as unknown;
  if (
    !Array.isArray(crons) ||
    !crons.every((cron) => typeof cron === 'string' && cron.trim() !== '')
  ) {
    throw new Error('wrangler.toml [triggers] crons must be non-empty strings');
  }
  return crons as string[];
}

export function sameCrons(
  live: readonly string[],
  declared: readonly string[]
): boolean {
  const left = [...new Set(live)].sort();
  const right = [...new Set(declared)].sort();
  return (
    left.length === right.length &&
    left.every((cron, index) => cron === right[index])
  );
}

export const READ_ATTEMPTS = 3;
export const READ_RETRY_WAIT_MS = 500;

export async function retryRead<T>(
  read: () => Promise<T>,
  sleep: (ms: number) => Promise<void>
): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await read();
    } catch (error) {
      if (attempt === READ_ATTEMPTS) throw error;
      await sleep(READ_RETRY_WAIT_MS * attempt);
    }
  }
}
