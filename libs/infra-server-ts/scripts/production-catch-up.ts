// @io-wall-ok clock timers filesystem process environment
import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import {
  type CatchUpPorts,
  catchUpSummary,
  type MainHead,
  type ReleaseRun,
  reconcileProduction,
} from '../src/production-catch-up.ts';
import {
  parseRelation,
  type RecordedDeployment,
  retryRead,
} from '../src/promotion.ts';
import { cloudflare, productTargets, required } from './rollback.ts';

const RELEASE_WORKFLOW = 'deploy.yml';

function gh(args: readonly string[]): string {
  const result = spawnSync('gh', [...args], { encoding: 'utf8' });
  if (result.status !== 0)
    throw new Error(
      `gh ${args.slice(0, 3).join(' ')} failed: ${result.stderr}`
    );
  return result.stdout.trim();
}

function jsonLines<T>(text: string): readonly T[] {
  return text
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as T);
}

function githubPorts(repository: string): Omit<CatchUpPorts, 'deployments'> {
  return {
    mainHead: async () =>
      JSON.parse(
        gh([
          'api',
          `repos/${repository}/commits/main`,
          '--jq',
          '{sha: .sha, committedAt: .commit.committer.date}',
        ])
      ) as MainHead,
    relation: async (liveCommit, head) =>
      parseRelation(
        gh([
          'api',
          `repos/${repository}/compare/${liveCommit}...${head}`,
          '--jq',
          '.status',
        ])
      ),
    releaseRuns: async () =>
      jsonLines<ReleaseRun>(
        gh([
          'api',
          '-X',
          'GET',
          `repos/${repository}/actions/workflows/${RELEASE_WORKFLOW}/runs`,
          '-f',
          'branch=main',
          '-f',
          'per_page=100',
          '--jq',
          '.workflow_runs[] | {headSha: .head_sha, status, createdAt: .created_at, rollback: (.display_title | test("rollback"))} | tojson',
        ])
      ),
    dispatchRelease: async () => {
      gh([
        'api',
        '-X',
        'POST',
        `repos/${repository}/actions/workflows/${RELEASE_WORKFLOW}/dispatches`,
        '-f',
        'ref=main',
      ]);
    },
    nowMs: Date.now(),
  };
}

function withReadRetries(ports: CatchUpPorts): CatchUpPorts {
  const sleep = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));
  return {
    ...ports,
    deployments: () => retryRead(ports.deployments, sleep),
    mainHead: () => retryRead(ports.mainHead, sleep),
    relation: (liveCommit, head) =>
      retryRead(() => ports.relation(liveCommit, head), sleep),
    releaseRuns: () => retryRead(ports.releaseRuns, sleep),
  };
}

async function main(): Promise<number> {
  const envFile = new URL(
    '../../infra-shared-ts/tofu/envs/prd.tfvars.json',
    import.meta.url
  );
  const { workerName } = productTargets(
    readFileSync(envFile, 'utf8'),
    required('PRODUCT_IDENTITY_JSON')
  );
  const call = cloudflare(required('CLOUDFLARE_API_TOKEN'));
  const deploymentsPath = `/accounts/${required('CLOUDFLARE_ACCOUNT_ID')}/workers/scripts/${workerName}/deployments`;
  const outcome = await reconcileProduction(
    withReadRetries({
      ...githubPorts(required('GITHUB_REPOSITORY')),
      deployments: async () =>
        (
          (await call('GET', deploymentsPath)) as {
            readonly deployments?: readonly RecordedDeployment[];
          }
        ).deployments ?? [],
    })
  );
  const summary = catchUpSummary(outcome);
  console.log(summary);
  const stepSummary = process.env['GITHUB_STEP_SUMMARY'];
  if (stepSummary) appendFileSync(stepSummary, `${summary}\n`);
  return outcome.decision.kind === 'refuse' ? 1 : 0;
}

if (import.meta.main) process.exit(await main());
