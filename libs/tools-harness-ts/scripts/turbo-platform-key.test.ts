import { expect, test } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import {
  chromeVersionFromManifest,
  writePlatformCacheKey,
} from './turbo-platform-key';

test('chromeVersionFromManifest extracts Chrome for Testing version from mise.toml', () => {
  const toml = readFileSync(
    join(import.meta.dirname, '../../../mise.toml'),
    'utf8'
  );
  expect(chromeVersionFromManifest(toml)).toMatch(
    /^Google Chrome for Testing \d+\.\d+\.\d+\.\d+$/
  );
  expect(chromeVersionFromManifest('[tools]\nbun = "1.4.3"\n')).toBeNull();
});

test('writePlatformCacheKey skips spec input generation during PR stage', () => {
  const root = mkdtempSync(join(tmpdir(), 'platform-key-'));
  try {
    mkdirSync(join(root, 'libs/demo'), { recursive: true });
    writeFileSync(
      join(root, 'mise.toml'),
      '[tools."http:chrome-for-testing"]\nversion = "154.0.8037.92"\n'
    );
    writePlatformCacheKey(root, true);
    const written: unknown = JSON.parse(
      readFileSync(join(root, 'turbo-platform-key.json'), 'utf8')
    );
    expect(written).toMatchObject({
      chrome: 'Google Chrome for Testing 154.0.8037.92',
    });
    expect(existsSync(join(root, 'libs/demo/.spec-inputs.json'))).toBe(false);
  } finally {
    removeTree(root, { whenLocked: 'leave' });
  }
});
