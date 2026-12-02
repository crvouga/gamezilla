// @io-wall-ok process environment
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { boundedOperation } from '@libs/infra-shared-ts/bounded-operation';
import { DRIFT_STOP_SIGNALS } from '@libs/infra-shared-ts/drift-process-policy';
import type { Stack } from '@libs/infra-shared-ts/tofu-command';
import { ENV_STACKS } from '@libs/infra-shared-ts/tofu-command';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { wallClock, wallTimers } from '@pkgs/clock-shared-ts/wall';
import { writeLine } from './stdout-line';

const SCRIPT = join(import.meta.dirname, 'tofu.ts');
const STACK_TIMEOUT_MS = 6 * 60 * 1000;
const STOP_GRACE_MS = 5_000;

export async function verifyDeclaredEnvironment(): Promise<void> {
  for (const stack of ENV_STACKS) {
    const label = `drift ${stack}/${process.env['SECRETS_ENV'] ?? 'unset'}`;
    const status = await boundedOperation(
      (signal) => runStack(stack, signal),
      wallClock,
      wallTimers,
      {
        label,
        timeoutMs: STACK_TIMEOUT_MS,
        report: (message) => writeLine(`[infra] ${message}`),
      }
    );
    if (status !== 0)
      throw new Error(
        `${label}: command bun run tofu.ts drift --stack ${stack} exited ${status}`
      );
  }
}

function signalProcessGroup(
  pid: number | undefined,
  signal: NodeJS.Signals
): void {
  try {
    process.kill(-present(pid, 'drift process id'), signal);
  } catch (error) {
    console.error(
      `[infra] could not send ${signal} to drift: ${String(error)}`
    );
  }
}

function runStack(stack: Stack, signal: AbortSignal): Promise<number> {
  const child = spawn('bun', ['run', SCRIPT, 'drift', '--stack', stack], {
    detached: true,
    env: process.env,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  let killTimer: unknown;
  const stop = () => {
    signalProcessGroup(child.pid, DRIFT_STOP_SIGNALS[0]);
    killTimer = wallTimers.setTimeout(() => {
      signalProcessGroup(child.pid, DRIFT_STOP_SIGNALS[1]);
    }, STOP_GRACE_MS);
  };
  signal.addEventListener('abort', stop, { once: true });
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code) => {
      wallTimers.clearTimeout(killTimer);
      signal.removeEventListener('abort', stop);
      process.off('SIGTERM', stop);
      process.off('SIGINT', stop);
      resolve(code ?? 1);
    });
  });
}
