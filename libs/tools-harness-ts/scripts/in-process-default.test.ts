import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { harnessHost, resolveHarnessMode } from '@libs/harness-ts/mode';
import { jsonRecordField } from './json-fields';
import { GATE_TEST_SCRIPTS } from './test-scripts';

const root = join(import.meta.dirname, '../../..');

test('the product harness defaults to the in-process host', () => {
  for (const env of [
    {},
    { HARNESS_MODE: 'fast' },
    { HARNESS_MODE: 'mem' },
    { HARNESS_MODE: '  ' },
  ]) {
    expect(harnessHost(resolveHarnessMode(undefined, env))).toBe('in-process');
  }
});

test('a live browser requires an explicit launcher and cannot leak into ordinary tests', () => {
  for (const mode of ['real', 'stack'] as const) {
    expect(() => resolveHarnessMode({ mode }, {})).toThrow('test:');
    expect(() => resolveHarnessMode(undefined, { HARNESS_MODE: mode })).toThrow(
      'test:'
    );
  }
  const stack = {
    HARNESS_MODE: 'stack',
    LOCALHOST_STACK_MANIFEST: 'stack.json',
  };
  expect(harnessHost(resolveHarnessMode(undefined, stack))).toBe('bun-webview');
  expect(harnessHost(resolveHarnessMode({ mode: 'fast' }, stack))).toBe(
    'in-process'
  );
  for (const mode of ['real', 'max']) {
    const env = {
      HARNESS_MODE: mode,
      HARNESS_PRELOAD: 'real-stack-preload.ts',
    };
    expect(harnessHost(resolveHarnessMode(undefined, env))).toBe('bun-webview');
  }
});

const liveCommand =
  /\bHARNESS_MODE\s*=\s*["']?(?:real|max|stack)\b|\btest[:-](?:stack|max)\b|\bplaywright\s+test\b/;
const ordinary = new Set<string>(GATE_TEST_SCRIPTS);

test('ordinary test scripts leave browser integration to explicit live suites', () => {
  const packages = new Bun.Glob('{apps,libs,pkgs}/*/package.json');
  const violations: string[] = [];
  for (const file of ['package.json', ...packages.scanSync({ cwd: root })]) {
    const manifest: unknown = JSON.parse(
      readFileSync(join(root, file), 'utf8')
    );
    for (const [name, script] of Object.entries(
      jsonRecordField(manifest, 'scripts') ?? {}
    )) {
      if (!ordinary.has(name) && !/^test:(unit|contract|spec)(:|$)/.test(name))
        continue;
      if (typeof script === 'string' && liveCommand.test(script))
        violations.push(file + '#' + name);
    }
  }
  expect(violations).toEqual([]);
});

test('CI never selects a live host across an entire verification lane', () => {
  for (const file of [
    'verify-pr.yml',
    'verify-full.yml',
    'verify-nightly.yml',
    'deploy.yml',
  ]) {
    const source = readFileSync(join(root, '.github/workflows', file), 'utf8');
    expect(source, file).not.toMatch(/\bHARNESS_MODE\s*[:=]/);
  }
});
