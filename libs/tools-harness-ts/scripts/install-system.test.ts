import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { optionalOf, requireRecord, requireString } from './checked-json';
import {
  BREW_ENV,
  brewUpgradeCommand,
  miseInstallCommand,
  miseUpgradeCommand,
} from './install-system';

// regression: install-system-tui-prompt
test('upgrades do not ask for confirmation the terminal UI cannot deliver', () => {
  expect(miseUpgradeCommand(['infisical', 'bun'])).toEqual([
    'mise',
    'upgrade',
    '--bump',
    '--yes',
    'infisical',
    'bun',
  ]);
  expect(miseInstallCommand()).toEqual(['mise', 'install', '--yes']);
  expect(brewUpgradeCommand('infisical')).toEqual([
    'brew',
    'upgrade',
    '--yes',
    'infisical',
  ]);
  expect(BREW_ENV['NONINTERACTIVE']).toBe('1');
  expect(BREW_ENV['HOMEBREW_NO_ASK']).toBe('1');
});

// regression: mise-infisical-asset-pinned-to-one-platform
test('the Infisical CLI names its release asset per platform', () => {
  const tools = requireRecord(
    requireRecord(
      Bun.TOML.parse(
        readFileSync(join(import.meta.dirname, '../../../mise.toml'), 'utf8')
      ),
      'mise.toml'
    )['tools'],
    'mise.toml tools'
  );
  const infisical = requireRecord(tools['infisical'], 'mise.toml infisical');
  expect(infisical['asset_pattern']).toBeUndefined();
  const platforms = optionalOf(infisical['platforms'], (value) =>
    requireRecord(value, 'mise.toml infisical platforms')
  );
  expect(
    Object.fromEntries(
      Object.entries(platforms ?? {}).map(([platform, entry]) => [
        platform,
        requireString(
          requireRecord(entry, `infisical ${platform}`)['asset_pattern'],
          `infisical ${platform} asset_pattern`
        ),
      ])
    )
  ).toEqual({
    'macos-arm64': 'cli_{{ version }}_darwin_arm64.tar.gz',
    'macos-x64': 'cli_{{ version }}_darwin_amd64.tar.gz',
    'linux-arm64': 'cli_{{ version }}_linux_arm64.tar.gz',
    'linux-x64': 'cli_{{ version }}_linux_amd64.tar.gz',
    'windows-x64': 'cli_{{ version }}_windows_amd64.zip',
    'windows-arm64': 'cli_{{ version }}_windows_arm64.zip',
  });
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
