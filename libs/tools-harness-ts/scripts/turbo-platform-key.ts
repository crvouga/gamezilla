// @io-wall-ok filesystem process platform
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeSpecInputs } from '@libs/harness-ts/spec-inputs';
import { capture } from '@pkgs/os-server-ts/command';
import { writeHostKey } from './package-hosts';

const REPO_ROOT = join(import.meta.dirname, '../../..');

export function writePlatformCacheKey(): void {
  writeHostKey(REPO_ROOT);
  const key = {
    platform: process.platform,
    arch: process.arch,
    bun: Bun.version,
    chrome: visualBrowserVersion(),
  };
  writeFileSync(
    join(REPO_ROOT, 'turbo-platform-key.json'),
    `${JSON.stringify(key, null, 2)}\n`
  );
  writeSpecInputs(REPO_ROOT);
}

function visualBrowserVersion(): string | null {
  const result = capture(
    process.execPath,
    ['run', join(REPO_ROOT, 'apps/product-ts/scripts/browser-version.ts')],
    { cwd: REPO_ROOT }
  );
  if (result.status !== 0)
    throw new Error(`Cannot fingerprint visual renderer: ${result.stderr}`);
  return chromeFingerprint(JSON.parse(result.stdout));
}

function chromeFingerprint(value: unknown): string | null {
  if (typeof value !== 'object' || value === null || !('chrome' in value))
    throw new Error('Invalid visual renderer fingerprint.');
  const chrome: unknown = value.chrome;
  if (chrome === null || typeof chrome === 'string') return chrome;
  throw new Error('Invalid visual renderer fingerprint.');
}
