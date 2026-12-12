import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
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

function jobSteps(workflow: unknown, jobId: string): readonly unknown[] {
  if (typeof workflow !== 'object' || workflow === null) return [];
  const jobs: unknown = Reflect.get(workflow, 'jobs');
  if (typeof jobs !== 'object' || jobs === null) return [];
  const job: unknown = Reflect.get(jobs, jobId);
  if (typeof job !== 'object' || job === null) return [];
  const steps: unknown = Reflect.get(job, 'steps');
  return Array.isArray(steps) ? steps : [];
}

function stepInputString(step: unknown, key: string): string {
  const inputs: unknown =
    typeof step === 'object' && step !== null
      ? Reflect.get(step, 'with')
      : undefined;
  const value: unknown =
    typeof inputs === 'object' && inputs !== null
      ? Reflect.get(inputs, key)
      : undefined;
  return typeof value === 'string' ? value : '';
}

function jobRunText(workflow: unknown, jobId: string): string {
  return jobSteps(workflow, jobId)
    .map((step) => {
      const run: unknown =
        typeof step === 'object' && step !== null
          ? Reflect.get(step, 'run')
          : undefined;
      return typeof run === 'string' ? run : '';
    })
    .join('\n');
}

function jobSparseCheckout(workflow: unknown, jobId: string): string {
  return jobSteps(workflow, jobId)
    .map((step) => stepInputString(step, 'sparse-checkout'))
    .join('\n');
}

function jobScriptText(workflow: unknown, jobId: string): string {
  return jobSteps(workflow, jobId)
    .map((step) => stepInputString(step, 'script'))
    .join('\n');
}

test('holdout: repository bans metered AI SDK dependencies', () => {
  const deps = [
    ...packageDepNames('package.json'),
    ...packageDepNames('libs/tools-harness-ts/package.json'),
  ];
  for (const sdk of FORBIDDEN_AI_SDKS) expect(deps).not.toContain(sdk);
});

test('holdout: manual factory-paused kill switch guards automated deploys and infra while keeping recovery open', () => {
  const deploy: unknown = Bun.YAML.parse(
    readRootText('.github/workflows/deploy.yml')
  );
  for (const job of [
    'release-build',
    'release-integrity',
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
  expect(wrangler).toContain('class_name = "RoomServer"');
  expect(wrangler).toContain('class_name = "PubSubHub"');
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

test('holdout: release safety keeps readiness probing, canary rollout, sparse checkout, and safe-default feature flags', () => {
  const deploy: unknown = Bun.YAML.parse(
    readRootText('.github/workflows/deploy.yml')
  );
  for (const job of ['release-promote', 'release-recover', 'deploy-rollback']) {
    expect(jobSparseCheckout(deploy, job), job).toContain(
      'libs/infra-server-ts/src/canary.ts'
    );
  }
  for (const scriptPath of [
    'libs/infra-server-ts/scripts/rollback.ts',
    'libs/infra-server-ts/scripts/worker-deploy.ts',
  ]) {
    const source = readRootText(scriptPath);
    expect(source, scriptPath).toContain('/api/health/ready');
    expect(source, scriptPath).toContain('isReadinessBody');
    expect(source, scriptPath).not.toMatch(/['"`]\/api\/health['"`]/);
  }
  const promoteSource = readRootText('libs/infra-server-ts/scripts/promote.ts');
  const canaryIdx = promoteSource.indexOf('await maybeRunCanary(');
  const fullIdx = promoteSource.indexOf('return promoteToFull(');
  expect(canaryIdx).toBeGreaterThan(-1);
  expect(fullIdx).toBeGreaterThan(canaryIdx);

  const flagsSource = readRootText(
    'libs/app-config-shared-ts/src/feature-flags.ts'
  );
  expect(flagsSource).toContain('defaultEnabled: false');
  expect(flagsSource).toContain('rolloutPercentage: 0');
  expect(flagsSource).not.toMatch(/defaultEnabled\s*:\s*true/);
  const killedIdx = flagsSource.indexOf('flag.killed || override === false');
  const overrideIdx = flagsSource.indexOf('override === true');
  expect(killedIdx).toBeGreaterThan(-1);
  expect(overrideIdx).toBeGreaterThan(killedIdx);
});

test('holdout: factory-scope rejects CI-skip directives and judges every author', () => {
  const scope: unknown = Bun.YAML.parse(
    readRootText('.github/workflows/factory-scope.yml')
  );
  expect(typeof scope === 'object' && scope !== null).toBe(true);
  const onBlock: unknown =
    typeof scope === 'object' && scope !== null
      ? Reflect.get(scope, 'on')
      : undefined;
  expect(typeof onBlock === 'object' && onBlock !== null).toBe(true);
  if (typeof onBlock === 'object' && onBlock !== null) {
    expect(Reflect.get(onBlock, 'pull_request_target')).toBeDefined();
    expect(Reflect.get(onBlock, 'merge_group')).toBeDefined();
  }
  const script = jobScriptText(scope, 'factory-scope');
  for (const requiredToken of [
    'skip ci',
    'skip-checks',
    'merge_group',
    'allow-governance-change',
    '.github/',
    'libs/infra-',
    'libs/secrets-',
    'libs/tools-harness-ts/',
    '.tf',
    'turbo-ci-run.ts verify:ci',
    'release-integrity',
    'repos.getContent',
  ]) {
    expect(script).toContain(requiredToken);
  }
  expect(script).not.toContain('isBotAuthor');
  expect(script).not.toContain("=== 'Bot'");
  expect(script).not.toContain('[bot]');
});
