// @io-wall-ok clock filesystem environment

import type { ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { NAMESPACE } from '@libs/product-identity-shared-ts/product-identity';
import { spawnOwned as spawn } from '@pkgs/dev-owner-server-ts/dev-owner-spawn';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import { waitForHttp } from './free-port';
import { localProcessEnv } from './local-process-env';
import {
  expectChildExit,
  observeChildFailures,
  waitForChildDiagnostics,
} from './process-observability';

export const REPO_ROOT = join(import.meta.dir, '../../..');
const PRODUCT_DEV_ARGS = [
  'run',
  '--cwd',
  'apps/product-ts',
  'vite',
  '--',
  '--host',
  '127.0.0.1',
] as const;
const PRODUCT_VITE_BIN = join(
  REPO_ROOT,
  'apps/product-ts/node_modules/vite/bin/vite.js'
);

const childLog = createLogger({
  name: 'localhost-stack:child',
  now: () => Date.now(),
});

function waitForChildExit(child: ChildProcess): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  child.once('error', reject);
  child.once('exit', (code, signal) => {
    if (code === 0) {
      resolve();
      return;
    }
    reject(
      new Error(
        `child exited with ${signal === null ? `code ${String(code)}` : signal}`
      )
    );
  });
  return promise;
}

export async function stopChild(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) {
    await waitForChildDiagnostics(child);
    return;
  }
  expectChildExit(child);
  const exited = waitForChildExit(child).catch(() => undefined);
  try {
    child.kill('SIGTERM');
  } catch (error) {
    childLog.warn('child could not be signalled', { error: String(error) });
  }
  await exited;
  await waitForChildDiagnostics(child);
}

export function browserTestOutput(
  options: {
    readonly frozen: boolean;
    readonly testHooks: boolean;
    readonly dataDir: string;
  },
  useNode: boolean
): string | null {
  return options.frozen && options.testHooks && useNode
    ? join(options.dataDir, 'browser-test-build')
    : null;
}

export async function startWeb(args: {
  readonly dataDir: string;
  readonly instanceId: string;
  readonly origin: string;
  readonly apiOrigin: string;
  readonly frozen: boolean;
  readonly testHooks: boolean;
}): Promise<ChildProcess> {
  const useNode = existsSync(PRODUCT_VITE_BIN);
  const cwd = useNode ? join(REPO_ROOT, 'apps/product-ts') : REPO_ROOT;
  const env = {
    ...localProcessEnv(process.env),
    LOCALHOST_STACK: '1',
    VITE_PORT: new URL(args.origin).port,
    VITE_API_URL: args.apiOrigin,
    VITE_LOCAL_PREVIEW_API_ORIGIN: args.apiOrigin,
    ...(args.frozen ? { PRODUCT_DEV_FROZEN: '1' } : {}),
    ...(args.testHooks ? { VITE_TEST_HOOKS: '1' } : {}),
  };
  const output = browserTestOutput(args, useNode);
  if (output !== null) {
    const build = spawn(
      'node',
      [PRODUCT_VITE_BIN, 'build', '--logLevel', 'warn', '--outDir', output],
      { cwd, env, stdio: 'inherit' }
    );
    await waitForChildExit(build);
  }
  const command = output !== null ? ['preview', '--outDir', output] : [];
  const child = spawn(
    useNode ? 'node' : 'bun',
    useNode
      ? [PRODUCT_VITE_BIN, ...command, '--host', '127.0.0.1']
      : [...PRODUCT_DEV_ARGS],
    { cwd, env, stdio: ['inherit', 'inherit', 'pipe'] }
  );
  observeChildFailures(child, args, `${NAMESPACE}-web`);
  try {
    await waitForHttp(`${args.origin}/`);
  } catch (error) {
    await stopChild(child);
    throw error;
  }
  return child;
}
