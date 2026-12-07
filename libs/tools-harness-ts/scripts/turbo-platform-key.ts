// @io-wall-ok filesystem process platform
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeSpecInputs } from '@libs/harness-ts/spec-inputs';
import { capture } from '@pkgs/os-server-ts/command';
import { isRecord } from './json-narrow';
import { writeHostKey } from './package-hosts';

const REPO_ROOT = join(import.meta.dirname, '../../..');

type PlatformKeyMode = 'runtime' | 'pr' | 'verify-plan';

export function writePlatformCacheKey(
  root = REPO_ROOT,
  mode: PlatformKeyMode = 'runtime'
): void {
  writeHostKey(root);
  const key = {
    platform: process.platform,
    arch: process.arch,
    bun: Bun.version,
    chrome:
      mode === 'runtime'
        ? visualBrowserVersion(root)
        : chromeVersionFromManifest(
            readFileSync(join(root, 'mise.toml'), 'utf8')
          ),
  };
  writeFileSync(
    join(root, 'turbo-platform-key.json'),
    `${JSON.stringify(key, null, 2)}\n`
  );
  if (mode !== 'pr') writeSpecInputs(root);
}

export function chromeVersionFromManifest(tomlText: string): string | null {
  const parsed: unknown = Bun.TOML.parse(tomlText);
  if (!isRecord(parsed) || !isRecord(parsed['tools'])) return null;
  const chrome = parsed['tools']['http:chrome-for-testing'];
  if (!isRecord(chrome) || typeof chrome['version'] !== 'string') return null;
  return `Google Chrome for Testing ${chrome['version']}`;
}

function visualBrowserVersion(root: string): string | null {
  const result = capture(
    process.execPath,
    ['run', join(root, 'apps/product-ts/scripts/browser-version.ts')],
    { cwd: root }
  );
  if (result.status !== 0)
    throw new Error(`Cannot fingerprint visual renderer: ${result.stderr}`);
  return (
    chromeFingerprint(JSON.parse(result.stdout)) ??
    chromeVersionFromManifest(readFileSync(join(root, 'mise.toml'), 'utf8'))
  );
}

function chromeFingerprint(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || !('chrome' in value))
    throw new Error('Invalid visual renderer fingerprint.');
  const chrome: unknown = value.chrome;
  if (chrome === null || typeof chrome === 'string') return chrome;
  throw new Error('Invalid visual renderer fingerprint.');
}
