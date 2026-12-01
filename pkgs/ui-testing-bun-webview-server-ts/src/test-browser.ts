// @io-wall-ok filesystem process environment platform

import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, win32 } from 'node:path';

export type TestEngine = 'webkit' | 'chrome';

export type TestBrowser =
  | { readonly engine: TestEngine }
  | { readonly engine: null; readonly reason: string };

const CHROME_NAMES = [
  'google-chrome-stable',
  'google-chrome',
  'chromium-browser',
  'chromium',
  'brave-browser',
  'microsoft-edge',
  'chrome',
] as const;

function standardChromePaths(): readonly string[] {
  const mac = 'Google Chrome.app/Contents/MacOS/Google Chrome';
  return [
    join('/Applications', mac),
    join(homedir(), 'Applications', mac),
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/snap/bin/chromium',
  ];
}

function windowsChromePaths(env: NodeJS.ProcessEnv): readonly string[] {
  const roots = [
    env['ProgramFiles'],
    env['ProgramFiles(x86)'],
    env['LOCALAPPDATA'],
  ].filter((root): root is string => root !== undefined && root !== '');
  return roots.map((root) =>
    win32.join(root, 'Google', 'Chrome', 'Application', 'chrome.exe')
  );
}

export type ChromeHost = {
  readonly env: NodeJS.ProcessEnv;
  readonly platform: NodeJS.Platform;
  readonly which: (name: string) => string | null;
  readonly exists: (path: string) => boolean;
};

const HOST: ChromeHost = {
  env: process.env,
  platform: process.platform,
  which: (name) => Bun.which(name),
  exists: existsSync,
};

export function findChrome(host: ChromeHost = HOST): string | null {
  const explicit = host.env['BUN_CHROME_PATH'];
  if (explicit !== undefined && explicit !== '') return explicit;
  if (host.platform === 'win32') {
    const installed = windowsChromePaths(host.env).find(host.exists);
    if (installed !== undefined) return installed;
  }
  for (const name of CHROME_NAMES) {
    const found = host.which(name);
    if (found !== null) return found;
  }
  return standardChromePaths().find((path) => host.exists(path)) ?? null;
}

type RunVersion = (
  argv: readonly string[],
  env?: NodeJS.ProcessEnv
) => { readonly exitCode: number; readonly stdout: string };

const runVersion: RunVersion = (argv, env) => {
  const result = Bun.spawnSync([...argv], {
    stdout: 'pipe',
    stderr: 'ignore',
    ...(env === undefined ? {} : { env }),
  });
  return { exitCode: result.exitCode, stdout: result.stdout.toString() };
};

const WINDOWS_VERSION_COMMAND =
  '$v = (Get-Item -LiteralPath $env:CHROME_VERSION_PATH).VersionInfo; "$($v.ProductName) $($v.ProductVersion)"';

export function chromeVersion(
  path: string,
  platform: NodeJS.Platform = process.platform,
  run: RunVersion = runVersion
): string | null {
  const result =
    platform === 'win32'
      ? run(
          [
            'powershell.exe',
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            WINDOWS_VERSION_COMMAND,
          ],
          { ...process.env, CHROME_VERSION_PATH: path }
        )
      : run([path, '--version']);
  if (result.exitCode !== 0) return null;
  const line = result.stdout.trim();
  return line === '' ? null : line;
}

export function resolveTestBrowser(): TestBrowser {
  if (process.platform === 'darwin') return { engine: 'webkit' };
  if (findChrome() !== null) return { engine: 'chrome' };
  const reason =
    'no Chrome-family browser found (set BUN_CHROME_PATH or install google-chrome)';
  if (process.env['CI'] !== undefined && process.env['CI'] !== '') {
    throw new Error(`spec: ${reason}; CI must run browser tests in a browser`);
  }
  return { engine: null, reason };
}
