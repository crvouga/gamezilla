import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadFactoryConfig } from './factory-config';
import { fakeDeps, fakeWorld } from './factory-fake';
import { addIssue } from './factory-fake-state';
import { next } from './factory-next';
import {
  detectMeteredEnvKeys,
  detectPlatform,
  inferVendor,
  METERED_API_KEY_ENV_VARS,
} from './factory-provenance';
import { init } from './factory-status';

const ROOT = join(import.meta.dirname, '../../..');

function factoryScriptFiles(): readonly string[] {
  const dir = join(ROOT, 'libs/tools-harness-ts/scripts');
  return readdirSync(dir)
    .filter((name) => name.startsWith('factory') && name.endsWith('.ts'))
    .filter((name) => !name.endsWith('.test.ts'))
    .map((name) => join(dir, name));
}

test('imports zero AI SDK packages in tools-harness-ts or factory scripts', () => {
  const manifest = readFileSync(
    join(ROOT, 'libs/tools-harness-ts/package.json'),
    'utf8'
  );
  for (const sdk of [
    '@anthropic-ai/sdk',
    'openai',
    '@google/genai',
    '@google/generative-ai',
    '"ai"',
  ])
    expect(manifest).not.toContain(sdk);
  const importPattern =
    /(?:^|\n)\s*(?:import|from)\s+['"](?:@anthropic-ai\/|openai|@google\/gen|ai(?:['"/]))/;
  for (const file of factoryScriptFiles()) {
    const content = readFileSync(file, 'utf8');
    expect(content).not.toMatch(importPattern);
  }
});

test('makes zero direct model endpoint requests or hostname dependencies in factory scripts or workflows', () => {
  const endpoints = [
    'api.anthropic.com',
    'api.openai.com',
    'generativelanguage.googleapis.com',
    'openrouter.ai',
  ];
  for (const file of factoryScriptFiles()) {
    const content = readFileSync(file, 'utf8');
    for (const endpoint of endpoints) expect(content).not.toContain(endpoint);
    expect(content).not.toMatch(/\bhostname\b/);
  }
  const workflowsDir = join(ROOT, '.github/workflows');
  for (const name of readdirSync(workflowsDir)) {
    if (!name.startsWith('factory-')) continue;
    const workflow = readFileSync(join(workflowsDir, name), 'utf8');
    for (const endpoint of endpoints) expect(workflow).not.toContain(endpoint);
  }
});

test('uses subscription quota budgets and flags metered platforms without dollar or token caps', () => {
  const configText = readFileSync(
    join(ROOT, 'libs/tools-harness-ts/factory/config.json'),
    'utf8'
  );
  const instructionsText = readFileSync(
    join(ROOT, 'libs/tools-harness-ts/factory/instructions.json'),
    'utf8'
  );
  for (const forbidden of [
    /\bdollars?\b/i,
    /\btokens?\b/i,
    /\$[0-9]/,
    /spendCap|budgetUsd|maxCost/i,
  ]) {
    expect(configText).not.toMatch(forbidden);
    expect(instructionsText).not.toMatch(forbidden);
  }
  const config = loadFactoryConfig(ROOT);
  expect(Object.keys(config.quotaBudgets)).toEqual([
    'claude',
    'codex',
    'gemini',
  ]);
  expect(config.platforms['t3code']?.allowed).toBe(true);
  expect(config.platforms['paradev']?.allowed).toBe(true);
  expect(config.platforms['orca']?.allowed).toBe(true);
  expect(config.platforms['super.engineering']?.allowed).toBe(true);
  expect(config.platforms['cursor-automations']?.allowed).toBe(false);
  expect(config.platforms['github-copilot-coding-agent']?.allowed).toBe(false);
});

test('rejects metered API key env vars and flagged metered platforms at runtime', async () => {
  const detected = detectMeteredEnvKeys({
    ANTHROPIC_API_KEY: 'sk-ant-test',
    OPENAI_API_KEY: '',
  });
  expect(detected).toEqual(['ANTHROPIC_API_KEY']);
  expect(detectPlatform({ T3_ACP_MCP_NODE: '/bin/node' })).toBe('t3code');
  expect(detectPlatform({ PARADEV_WORKSPACE: 'ws-1' })).toBe('paradev');
  expect(detectPlatform({ ORCA_SESSION: 'orc-1' })).toBe('orca');
  expect(inferVendor('codex', 'gpt-5')).toBe('openai');
  expect(inferVendor('gemini', 'gemini-2.5-pro')).toBe('google');

  const world = fakeWorld();
  addIssue(world.state, { number: 1, title: 'work' });
  const envBlocked = await next(
    fakeDeps(world, { meteredEnvKeys: [METERED_API_KEY_ENV_VARS[0]] }),
    'worker'
  );
  expect(envBlocked.code).toBe(1);
  expect(envBlocked.message).toContain('subscription-only policy violation');

  const platformBlocked = await next(
    fakeDeps(world, { platform: 'cursor-automations' }),
    'worker'
  );
  expect(platformBlocked.code).toBe(1);
  expect(platformBlocked.message).toContain('flagged');

  const initBlocked = await init(
    fakeDeps(world, { meteredEnvKeys: ['OPENAI_API_KEY'] })
  );
  expect(initBlocked.code).toBe(1);
  expect(initBlocked.message).toContain('OPENAI_API_KEY');
});
