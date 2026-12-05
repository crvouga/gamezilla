import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BREW_ENV,
  brewUpgradeCommand,
  miseInstallCommand,
  miseUpgradeCommand,
} from './install-system';

// regression: install-system-tui-prompt
test('upgrades do not ask for confirmation the terminal UI cannot deliver', () => {
  expect(miseUpgradeCommand(['gh', 'bun'])).toEqual([
    'mise',
    'upgrade',
    '--bump',
    '--yes',
    'gh',
    'bun',
  ]);
  expect(miseInstallCommand()).toEqual(['mise', 'install', '--yes']);
  expect(brewUpgradeCommand('gh')).toEqual(['brew', 'upgrade', '--yes', 'gh']);
  expect(BREW_ENV['NONINTERACTIVE']).toBe('1');
  expect(BREW_ENV['HOMEBREW_NO_ASK']).toBe('1');
});

test('system install does not refresh agent skills', () => {
  const source = readFileSync(
    join(import.meta.dirname, 'install-system.ts'),
    'utf8'
  );
  expect(source).not.toContain('bunx');
  expect(source).not.toContain('skills');
  expect(source).not.toContain('graphify-install');
});
