import { expect, test } from 'bun:test';
import {
  outputArgs,
  statePullArgs,
  statePushFromStdinArgs,
  varFileArgs,
} from '@libs/infra-shared-ts/tofu-command';

const PATHS = { tofuDir: '/tofu', cacheDir: '/cache' };

// regression: tofu-output-without-backend-vars
test('reading foundation outputs passes the backend variables', () => {
  const target = { stack: 'foundation' as const, env: 'dev' };
  const args = outputArgs(PATHS, target);
  expect(args).toContain('output');
  expect(args).toContain('-json');
  for (const file of varFileArgs(PATHS, target)) expect(args).toContain(file);
});

test('pulling and pushing foundation state passes the backend variables', () => {
  const target = { stack: 'foundation' as const, env: 'prd' };
  const files = varFileArgs(PATHS, target);
  expect(files.length).toBeGreaterThan(0);
  const pull = statePullArgs(PATHS, target);
  const push = statePushFromStdinArgs(PATHS, target);
  expect(pull.slice(1, 3)).toEqual(['state', 'pull']);
  expect(push.slice(1, 3)).toEqual(['state', 'push']);
  expect(push.at(-1)).toBe('-');
  for (const file of files) {
    expect(pull).toContain(file);
    expect(push).toContain(file);
  }
});
