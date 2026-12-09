import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  loadFactoryConfig,
  parseFactoryConfig,
} from '../scripts/factory-config';
import { fakeDeps, fakeWorld } from '../scripts/factory-fake';
import { TEST_CONFIG } from '../scripts/factory-fake-config';
import { addIssue, addPull } from '../scripts/factory-fake-state';
import { reap } from '../scripts/factory-housekeeping';
import { release } from '../scripts/factory-lifecycle';
import { next } from '../scripts/factory-next';
import { review } from '../scripts/factory-review';
import {
  classifyProtectedPaths,
  scopeViolations,
} from '../scripts/factory-scope';
import {
  BLOCKING_WORKFLOWS,
  biomeViolations,
  oxlintViolations,
  tsconfigViolations,
  workflowViolations,
} from '../scripts/p10-config-policy';

const ROOT = join(import.meta.dirname, '../../..');

const FORBIDDEN_AI_SDKS = [
  'ai',
  '@ai-sdk/anthropic',
  '@ai-sdk/google',
  '@ai-sdk/openai',
  '@anthropic-ai/sdk',
  '@google/genai',
  '@google/generative-ai',
  'langchain',
  '@langchain/core',
  'openai',
];

function readRootText(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), 'utf8');
}

function collectFiles(directory: string, suffix: string): readonly string[] {
  return readdirSync(directory, { recursive: true, encoding: 'utf8' })
    .filter((entry) => entry.endsWith(suffix))
    .map((entry) => join(directory, entry))
    .sort();
}

function packageDepNames(relativePath: string): readonly string[] {
  const parsed: unknown = JSON.parse(readRootText(relativePath));
  if (typeof parsed !== 'object' || parsed === null) return [];
  const names: string[] = [];
  for (const section of [
    'dependencies',
    'devDependencies',
    'optionalDependencies',
  ]) {
    const block: unknown = Reflect.get(parsed, section);
    if (typeof block === 'object' && block !== null)
      names.push(...Object.keys(block));
  }
  return names;
}

function parsedDocuments(yamlText: string): readonly unknown[] {
  const parsed: unknown = Bun.YAML.parse(yamlText);
  return Array.isArray(parsed) ? parsed : [parsed];
}

function sloTargetsInDoc(doc: unknown): readonly number[] {
  if (typeof doc !== 'object' || doc === null) return [];
  if (Reflect.get(doc, 'kind') !== 'SLO') return [];
  const spec: unknown = Reflect.get(doc, 'spec');
  if (typeof spec !== 'object' || spec === null) return [];
  const objectives: unknown = Reflect.get(spec, 'objectives');
  if (!Array.isArray(objectives)) return [];
  return objectives.flatMap((entry) => {
    const target: unknown =
      typeof entry === 'object' && entry !== null
        ? Reflect.get(entry, 'target')
        : undefined;
    return typeof target === 'number' ? [target] : [];
  });
}

function jobRunText(workflow: unknown, jobId: string): string {
  if (typeof workflow !== 'object' || workflow === null) return '';
  const jobs: unknown = Reflect.get(workflow, 'jobs');
  if (typeof jobs !== 'object' || jobs === null) return '';
  const job: unknown = Reflect.get(jobs, jobId);
  if (typeof job !== 'object' || job === null) return '';
  const steps: unknown = Reflect.get(job, 'steps');
  if (!Array.isArray(steps)) return '';
  return steps
    .map((step) => {
      const run: unknown =
        typeof step === 'object' && step !== null
          ? Reflect.get(step, 'run')
          : undefined;
      return typeof run === 'string' ? run : '';
    })
    .join('\n');
}

test('holdout: holdouts and governance files stay Tier 1 protected while sensitive product domains stay Tier 2', () => {
  const config = loadFactoryConfig(ROOT);
  const classified = classifyProtectedPaths(config, [
    'libs/tools-harness-ts/holdouts/factory-governance.holdout.test.ts',
    '.github/workflows/deploy.yml',
    'libs/infra-shared-ts/tofu/modules/repository/main.tf',
    'libs/secrets-server-ts/src/env.ts',
    'biome.json',
    'apps/product-ts/wrangler.toml',
    'package.json',
    'libs/auth-server-ts/src/session.ts',
    'libs/billing-server-ts/src/charge.ts',
    'libs/permissions-server-ts/src/policy.ts',
    'libs/observability-server-ts/src/slo-alerts.ts',
    'specs/runtime/request-success.openslo.yaml',
  ]);
  expect(classified.tier1).toEqual([
    '.github/workflows/deploy.yml',
    'biome.json',
    'libs/infra-shared-ts/tofu/modules/repository/main.tf',
    'libs/secrets-server-ts/src/env.ts',
    'libs/tools-harness-ts/holdouts/factory-governance.holdout.test.ts',
  ]);
  expect(classified.tier2).toEqual([
    'apps/product-ts/wrangler.toml',
    'libs/auth-server-ts/src/session.ts',
    'libs/billing-server-ts/src/charge.ts',
    'libs/observability-server-ts/src/slo-alerts.ts',
    'libs/permissions-server-ts/src/policy.ts',
    'package.json',
    'specs/runtime/request-success.openslo.yaml',
  ]);
});

test('holdout: subscription-only constraint bans AI SDKs, blocks metered platforms, and rejects metered env keys', async () => {
  const deps = [
    ...packageDepNames('package.json'),
    ...packageDepNames('libs/tools-harness-ts/package.json'),
  ];
  for (const sdk of FORBIDDEN_AI_SDKS) expect(deps).not.toContain(sdk);

  const config = loadFactoryConfig(ROOT);
  expect(config.platforms['cursor-automations']?.allowed).toBe(false);
  expect(config.platforms['github-copilot-coding-agent']?.allowed).toBe(false);

  const world = fakeWorld();
  addIssue(world.state, { number: 1, title: 'work' });
  const deniedNext = await next(
    fakeDeps(world, { meteredEnvKeys: ['ANTHROPIC_API_KEY'] }),
    'worker'
  );
  expect(deniedNext.code).toBe(1);
  expect(deniedNext.message).toContain('subscription-only');

  const deniedReview = await review(
    fakeDeps(world, { meteredEnvKeys: ['OPENAI_API_KEY'] })
  );
  expect(deniedReview.code).toBe(1);
  expect(deniedReview.message).toContain('subscription-only');
});

test('holdout: kill switch halts automation and disarms auto-merge while keeping recovery paths open', async () => {
  const deploy: unknown = Bun.YAML.parse(
    readRootText('.github/workflows/deploy.yml')
  );
  for (const job of [
    'release-build',
    'release-data',
    'release-promote',
    'release-promote-migration',
    'release-indexes',
  ])
    expect(jobRunText(deploy, job), job).toContain('labels=factory-paused');
  expect(jobRunText(deploy, 'deploy-rollback')).not.toContain('factory-paused');
  expect(jobRunText(deploy, 'release-recover')).not.toContain('factory-paused');

  const infra: unknown = Bun.YAML.parse(
    readRootText('.github/workflows/infra.yml')
  );
  for (const job of [
    'infra-repository-policy',
    'infra-fleet',
    'infra-production',
  ])
    expect(jobRunText(infra, job), job).toContain('labels=factory-paused');
  expect(jobRunText(infra, 'infra-restore-drill')).not.toContain(
    'factory-paused'
  );

  const world = fakeWorld();
  addIssue(world.state, { number: 10, title: 'claimable' });
  const claimed = await next(fakeDeps(world), 'worker');
  const cwd = String(claimed.data['worktreePath']);
  addIssue(world.state, {
    number: 99,
    title: 'Software factory control',
    labels: ['factory-paused'],
  });
  addPull(world.state, {
    number: 70,
    headRef: 'factory/issue-70',
    labels: ['agent-generated'],
    autoMerge: true,
  });

  const pausedNext = await next(fakeDeps(world, { login: 'owner' }), 'worker');
  expect(pausedNext.code).toBe(2);
  expect(pausedNext.data['paused']).toBe(true);
  expect(pausedNext.data['disarmed']).toEqual([70]);

  const released = await release(fakeDeps(world, { cwd }), 'halting for pause');
  expect(released.code).toBe(0);
  expect((await reap(fakeDeps(world), [])).disarmed).toEqual([]);
});

function reviewerHoldoutWorld() {
  const config = parseFactoryConfig(
    JSON.stringify({
      ...TEST_CONFIG,
      roles: {
        worker: ['builder-bot'],
        planner: [],
        reviewer: ['reviewer-codex'],
      },
      reviewers: [
        { login: 'reviewer-codex', platform: 'paradev', vendor: 'openai' },
      ],
    }),
    'holdout reviewer config'
  );
  const world = fakeWorld();
  addIssue(world.state, {
    number: 5,
    title: 'Billing webhook signature check',
    body: 'Reject invalid signatures.',
  });
  addPull(world.state, {
    number: 50,
    author: 'builder-bot',
    headRef: 'factory/issue-5',
    headSha: 'head-50',
    body: [
      'Fixes #5',
      'SECRET_BUILDER_TRACE_DO_NOT_EXPOSE',
      'Factory-Worker: builder-bot@t3code',
      'Factory-Platform: t3code',
      'Factory-CLI: claude',
      'Factory-Model: claude-sonnet-4-6',
      'Factory-Vendor: anthropic',
    ].join('\n'),
  });
  world.state.pullFiles.set(50, ['libs/billing-server-ts/src/webhook.ts']);
  world.state.pullDiffs.set(
    50,
    'diff --git a/webhook.ts b/webhook.ts\n+verifySignature(req);'
  );
  return { config, world };
}

test('holdout: independent reviewer sees only spec and diff and enforces cross-platform and cross-vendor rules', async () => {
  const { config, world } = reviewerHoldoutWorld();
  const reviewer = fakeDeps(world, {
    config,
    login: 'reviewer-codex',
    platform: 'paradev',
    cli: 'codex',
    model: 'gpt-5.4-codex',
    vendor: 'openai',
  });
  const bundle = await review(reviewer, { pull: 50 });
  expect(bundle.code).toBe(0);
  expect(bundle.data['isolation']).toBe('spec-and-diff-only');
  expect(JSON.stringify(bundle.data)).not.toContain(
    'SECRET_BUILDER_TRACE_DO_NOT_EXPOSE'
  );

  const approved = await review(reviewer, {
    pull: 50,
    decision: 'approve',
    comment: 'Webhook signature check matches spec.',
  });
  expect(approved.code).toBe(0);

  const reviews = world.state.reviews.get(50) ?? [];
  expect(
    scopeViolations(config, {
      labels: ['agent-generated'],
      headRef: 'factory/issue-5',
      headSha: 'head-50',
      author: 'builder-bot',
      body: world.state.pulls.get(50)?.body ?? '',
      changedPaths: ['libs/billing-server-ts/src/webhook.ts'],
      reviews: reviews.map((entry) => ({
        state: entry.state,
        commitId: entry.commitId,
        author: entry.author,
        isBot: false,
        body: entry.body,
      })),
    })
  ).toEqual([]);
});

test('holdout: OpenSLO specs, wrangler production bindings, and compiler/linter policies stay unweakened', () => {
  const opensloFiles = collectFiles(join(ROOT, 'specs'), '.openslo.yaml');
  expect(opensloFiles.length).toBeGreaterThan(0);
  let totalSlos = 0;
  for (const file of opensloFiles) {
    const targets = parsedDocuments(readFileSync(file, 'utf8')).flatMap(
      sloTargetsInDoc
    );
    totalSlos += targets.length;
    for (const target of targets) {
      expect(target, file).toBeGreaterThanOrEqual(0.9);
      expect(target, file).toBeLessThanOrEqual(1);
    }
  }
  expect(totalSlos).toBeGreaterThan(0);

  const wrangler = readRootText('apps/product-ts/wrangler.toml');
  expect(wrangler).toContain('main = "src/worker.ts"');
  expect(wrangler).toContain('RoomServerDurableObject');
  expect(wrangler).toContain('PubSubHubDurableObject');
  expect(wrangler).toContain('crons = ["* * * * *"]');

  expect(
    tsconfigViolations('tsconfig.base.json', readRootText('tsconfig.base.json'))
  ).toEqual([]);
  expect(
    biomeViolations(JSON.parse(readRootText('biome.json')) as unknown)
  ).toEqual([]);
  expect(oxlintViolations(readRootText('oxlint.config.mts'))).toEqual([]);
  const workflows = new Map(
    BLOCKING_WORKFLOWS.map((name) => [
      name,
      readRootText(`.github/workflows/${name}`),
    ])
  );
  expect(workflowViolations(workflows)).toEqual([]);
});
