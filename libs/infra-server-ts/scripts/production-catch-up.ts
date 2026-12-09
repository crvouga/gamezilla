// @io-wall-ok clock timers filesystem process environment
import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { deploymentsOf } from '../src/cloudflare-wire.ts';
import {
  type CatchUpPorts,
  catchUpSummary,
  isMainHead,
  isReleaseRun,
  type MainHead,
  reconcileProduction,
} from '../src/production-catch-up.ts';
import { parseRelation, retryRead } from '../src/promotion.ts';
import { type Guard, parseShape } from '../src/wire-shape.ts';
import { cloudflare, productTargets, required } from './rollback.ts';
import { writeLine } from './stdout-line.ts';

const RELEASE_WORKFLOW = 'deploy.yml';

function gh(args: readonly string[]): string {
  const result = spawnSync('gh', [...args], { encoding: 'utf8' });
  if (result.status !== 0)
    throw new Error(
      `gh ${args.slice(0, 3).join(' ')} failed: ${result.stderr}`
    );
  return result.stdout.trim();
}

function jsonLines<T>(
  output: string,
  guard: Guard<T>,
  what: string
): readonly T[] {
  return output
    .split('\n')
    .filter((line) => line.trim().length > 0)
    .map((line) => parseShape(guard, JSON.parse(line), what));
}

function isFactoryPaused(repository: string): boolean {
  return (
    Number(
      gh([
        'api',
        `repos/${repository}/issues?state=open&labels=factory-paused&per_page=100`,
        '--jq',
        '[.[] | select(.pull_request | not)] | length',
      ])
    ) > 0
  );
}

function githubPorts(repository: string): Omit<CatchUpPorts, 'deployments'> {
  return {
    mainHead: async (): Promise<MainHead> =>
      parseShape(
        isMainHead,
        JSON.parse(
          gh([
            'api',
            `repos/${repository}/commits/main`,
            '--jq',
            '{sha: .sha, committedAt: .commit.committer.date}',
          ])
        ),
        'GitHub main commit'
      ),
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
      jsonLines(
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
        ]),
        isReleaseRun,
        'GitHub release run'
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
    factoryPaused: async () => isFactoryPaused(repository),
    nowMs: Date.now(),
  };
}

function withReadRetries(ports: CatchUpPorts): CatchUpPorts {
  const sleep = (ms: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, ms));
  const readPaused = ports.factoryPaused;
  return {
    ...ports,
    deployments: () => retryRead(ports.deployments, sleep),
    mainHead: () => retryRead(ports.mainHead, sleep),
    relation: (liveCommit, head) =>
      retryRead(() => ports.relation(liveCommit, head), sleep),
    releaseRuns: () => retryRead(ports.releaseRuns, sleep),
    ...(readPaused === undefined
      ? {}
      : { factoryPaused: () => retryRead(readPaused, sleep) }),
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
        deploymentsOf(await call('GET', deploymentsPath)),
    })
  );
  const summary = catchUpSummary(outcome);
  writeLine(summary);
  const stepSummary = process.env['GITHUB_STEP_SUMMARY'];
  if (stepSummary) appendFileSync(stepSummary, `${summary}\n`);
  return outcome.decision.kind === 'refuse' ? 1 : 0;
}

if (import.meta.main) process.exit(await main());
