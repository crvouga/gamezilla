import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  CHROME_FOR_TESTING_TOOL,
  chromeForTestingBinary,
} from '@pkgs/ui-testing-bun-webview-server-ts/chrome-for-testing';
import { checked, isAny, isString, objectOf, recordOf } from './checked-shape';

const ROOT = join(import.meta.dirname, '../../..');

test('the pinned Chrome is found inside its archive on every runner OS', () => {
  expect(chromeForTestingBinary('/m/cft', 'linux')).toBe(
    join('/m/cft', 'chrome')
  );
  expect(chromeForTestingBinary('/m/cft', 'darwin')).toBe(
    join(
      '/m/cft',
      'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'
    )
  );
  expect(chromeForTestingBinary('/m/cft', 'win32')).toBe(
    join('/m/cft', 'chrome.exe')
  );
});

test('mise pins one Chrome for Testing build for every runner platform', () => {
  const { tools } = checked(
    objectOf({ tools: recordOf(isAny) }),
    Bun.TOML.parse(readFileSync(join(ROOT, 'mise.toml'), 'utf8')),
    'mise.toml'
  );
  const chrome = checked(
    objectOf({ platforms: recordOf(objectOf({ url: isString })) }),
    present(tools[CHROME_FOR_TESTING_TOOL], 'tools[CHROME_FOR_TESTING_TOOL]'),
    'the pinned Chrome for Testing tool'
  );
  const builds = {
    'linux-x64': 'linux64',
    'macos-arm64': 'mac-arm64',
    'macos-x64': 'mac-x64',
    'windows-x64': 'win64',
  };
  expect(Object.keys(chrome.platforms).sort()).toEqual(
    Object.keys(builds).sort()
  );
  for (const [platform, build] of Object.entries(builds))
    expect(
      present(chrome.platforms[platform], 'chrome.platforms[platform]').url
    ).toBe(
      `https://storage.googleapis.com/chrome-for-testing-public/{{version}}/${build}/chrome-${build}.zip`
    );
});

test('both Storybook checks launch the pinned renderer on clean runners', () => {
  for (const config of ['playwright', 'mcp']) {
    const source = readFileSync(
      join(ROOT, 'pkgs/ui-root-harness-ts/storybook', config + '.config.ts'),
      'utf8'
    );
    expect(source).toContain("import { executablePath } from './renderer'");
    expect(source).toContain('launchOptions: { executablePath }');
  }
});
