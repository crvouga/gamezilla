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
