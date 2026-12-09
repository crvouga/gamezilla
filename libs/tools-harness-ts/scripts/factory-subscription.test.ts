import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadFactoryConfig } from './factory-config';
import { repairThreadTitle, threadTitle } from './factory-context';
import { fakeDeps, fakeWorld } from './factory-fake';
import { addIssue } from './factory-fake-state';
import { next } from './factory-next';
import {
  detectMeteredEnvKeys,
  detectPlatform,
  inferVendor,
  METERED_API_KEY_ENV_VARS,
  resolveProvenance,
} from './factory-provenance';
import { quotaBudgetKey } from './factory-queue';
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
  expect(resolveProvenance(new Map(), { CLAUDECODE: '1' }).cli).toBe('claude');
  expect(resolveProvenance(new Map(), { CODEX_THREAD_ID: 't-1' }).cli).toBe(
    'codex'
  );
  expect(resolveProvenance(new Map(), { ANTIGRAVITY_SESSION: 'a-1' }).cli).toBe(
    'antigravity'
  );
  expect(
    quotaBudgetKey({
      cli: 'antigravity',
      model: 'gemini-4-neon',
      vendor: 'unknown',
    })
  ).toBe('gemini');
  expect(
    quotaBudgetKey({
      cli: 'claude',
      model: 'claude-sonnet-5-5',
      vendor: 'anthropic',
    })
  ).toBe('claude');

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

test('enforces per-vendor quotaBudgets maxActiveClaims while allowing other vendors', async () => {
  const world = fakeWorld();
  addIssue(world.state, { number: 31, title: 'first' });
  addIssue(world.state, { number: 32, title: 'second' });
  addIssue(world.state, { number: 33, title: 'third' });
  expect((await next(fakeDeps(world), 'worker')).code).toBe(0);
  expect((await next(fakeDeps(world), 'worker')).code).toBe(0);
  const capped = await next(fakeDeps(world), 'worker');
  expect(capped).toMatchObject({
    code: 2,
    data: {
      idle: true,
      paused: false,
      quotaLimited: true,
      budgetKey: 'claude',
      activeClaims: 2,
      maxActiveClaims: 2,
    },
  });
  const otherVendor = await next(
    fakeDeps(world, {
      login: 'owner',
      platform: 't3code',
      cli: 'codex',
      model: 'gpt-6.2-sol',
      vendor: 'openai',
    }),
    'worker'
  );
  expect(otherVendor.code).toBe(0);
  expect(otherVendor.data['number']).toBe(33);
  expect(
    threadTitle(
      'fix #1988',
      'Bug report: Avoid popups triggered from navigation'
    )
  ).toBe('Factory · fix #1988 · Avoid popups triggered from navigation');
  expect(
    repairThreadTitle(1981, 2, 3, 'SLO failing in prd: Saves rarely lag')
  ).toBe('Factory · repair PR #1981 (r2/3) · SLO (prd): Saves rarely lag');
});

test('enforces global maxActiveClaims across vendors and unknown provenance', async () => {
  const world = fakeWorld();
  const base = fakeDeps(world);
  const config = { ...base.config, maxActiveClaims: 2 };
  addIssue(world.state, { number: 41, title: 'first' });
  addIssue(world.state, { number: 42, title: 'second' });
  addIssue(world.state, { number: 43, title: 'third' });
  expect((await next(fakeDeps(world, { config }), 'worker')).code).toBe(0);
  expect(
    (
      await next(
        fakeDeps(world, {
          config,
          cli: 'codex',
          model: 'gpt-6.2-sol',
          vendor: 'openai',
        }),
        'worker'
      )
    ).code
  ).toBe(0);
  const capped = await next(
    fakeDeps(world, {
      config,
      cli: 'unknown',
      model: 'unknown',
      vendor: 'unknown',
    }),
    'worker'
  );
  expect(capped).toMatchObject({
    code: 2,
    data: {
      idle: true,
      paused: false,
      capacityFull: true,
      activeClaims: 2,
      maxActiveClaims: 2,
    },
  });
});
