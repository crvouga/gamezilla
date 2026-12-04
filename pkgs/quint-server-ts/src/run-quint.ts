// @io-wall-ok network filesystem process platform

import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { connect } from 'node:net';
import { join, resolve } from 'node:path';
import {
  verificationTimeLimitsEnabled,
  wallDeadline,
} from '@pkgs/quint-shared-ts/wall';
import { apalacheServerArgs, freePort } from './apalache';

export type QuintRun = {
  readonly code: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly timedOut: boolean;
  readonly output: string;
  readonly stdout: string;
};

type RunCommand = (file: string, args: readonly string[]) => void;

const runQuietly: RunCommand = (file, args) => {
  execFileSync(file, args, { stdio: 'ignore', windowsHide: true });
};

export function killGroup(
  pid: number | undefined,
  platform: NodeJS.Platform = process.platform,
  run: RunCommand = runQuietly
): void {
  if (pid === undefined) return;
  if (platform === 'win32')
    stopTree(pid, platform, () =>
      run('taskkill', ['/PID', String(pid), '/T', '/F'])
    );
  else stopTree(pid, platform, () => process.kill(-pid, 'SIGKILL'));
}

function stopTree(
  pid: number,
  platform: NodeJS.Platform,
  stop: () => void
): void {
  try {
    stop();
  } catch (error) {
    if (!hasExited(platform, error))
      throw new Error(`could not stop process group ${String(pid)}`, {
        cause: error,
      });
  }
}

function hasExited(platform: NodeJS.Platform, error: unknown): boolean {
  return platform === 'win32' || errorCode(error) === 'ESRCH';
}

function errorCode(error: unknown): unknown {
  return typeof error === 'object' && error !== null && 'code' in error
    ? error.code
    : undefined;
}

const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

function guardGroups(pids: () => readonly (number | undefined)[]): () => void {
  const killAll = () => {
    for (const pid of pids()) killGroup(pid);
  };
  const listeners = new Map<string, (signal: NodeJS.Signals) => void>();
  const release = () => {
    for (const [event, listener] of listeners)
      process.removeListener(event, listener);
  };
  const onSignal = (signal: NodeJS.Signals) => {
    killAll();
    release();
    process.kill(process.pid, signal);
  };
  listeners.set('exit', killAll);
  for (const signal of SIGNALS) listeners.set(signal, onSignal);
  for (const [event, listener] of listeners) process.once(event, listener);
  return release;
}

type Spawned = ReturnType<typeof spawn>;

function spawnTree(
  executable: string,
  args: readonly string[],
  cwd: string,
  env: Record<string, string>
): Spawned {
  return spawn(executable, args, {
    cwd,
    env,
    detached: process.platform !== 'win32',
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function closed(child: Spawned): Promise<void> {
  return new Promise((resolve) => {
    if (child.pid === undefined) return resolve();
    if (child.exitCode !== null || child.signalCode !== null) {
      if (child.stdout?.closed !== false && child.stderr?.closed !== false)
        return resolve();
    }
    child.once('close', () => resolve());
    child.once('error', () => resolve());
  });
}

export function showsServerLog(args: readonly string[]): boolean {
  const at = args.indexOf('--verbosity');
  return at < 0 || Number(args[at + 1]) >= 2;
}

const SERVER_START_MS = 60_000;
const PROBE_RETRY_MS = 100;
const PROBE_ATTEMPT_LIMIT = 1_000_000;

type Listening = {
  readonly listening: Promise<boolean>;
  readonly stop: () => void;
};

function serverListening(
  server: Spawned,
  port: number,
  limitMs: number
): Listening {
  let settle: (result: boolean) => void = () => {};
  const settled = new Promise<boolean>((resolve) => {
    settle = resolve;
  });
  const onExit = () => settle(false);
  const cancelLimit = wallDeadline(limitMs, onExit);
  server.once('exit', onExit);
  server.once('error', onExit);
  let finished = false;
  const listening = Promise.race([
    settled,
    acceptsConnections(port, () => finished),
  ]).finally(() => {
    finished = true;
    cancelLimit();
    server.removeListener('exit', onExit);
    server.removeListener('error', onExit);
  });
  return { listening, stop: onExit };
}

async function acceptsConnections(
  port: number,
  isFinished: () => boolean
): Promise<boolean> {
  for (
    let attempt = 0;
    attempt < PROBE_ATTEMPT_LIMIT && !isFinished();
    attempt++
  ) {
    if (await connectOnce(port)) return true;
    await pause(PROBE_RETRY_MS);
  }
  return false;
}

function connectOnce(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: '127.0.0.1', port });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
  });
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => {
    wallDeadline(ms, () => resolve());
  });
}

type Collector = {
  readonly chunks: string[];
  readonly stdout: string[];
};

function collect(
  child: Spawned,
  into: Collector,
  options: { readonly stdout: boolean; readonly shown: boolean }
): void {
  child.stdout?.on('data', (chunk: Buffer) => {
    if (options.stdout) into.stdout.push(chunk.toString());
    if (options.shown) into.chunks.push(chunk.toString());
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    if (options.shown) into.chunks.push(chunk.toString());
  });
}

async function startServer(input: {
  readonly apalacheHome: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env: Record<string, string>;
  readonly temporary: string;
  readonly into: Collector;
  readonly started: (server: Spawned, stop: () => void) => void;
}): Promise<number | null> {
  const port = await freePort();
  const server = spawnTree(
    'java',
    apalacheServerArgs({
      home: input.apalacheHome,
      port,
      env: input.env,
      tmpdir: mkdtempSync(join(input.temporary, 'SANY')),
    }),
    input.cwd,
    input.env
  );
  server.once('error', (error) => input.into.chunks.push(String(error)));
  const shown = showsServerLog(input.args);
  const startup: string[] = [];
  let ready = false;
  const receive = (chunk: Buffer) => {
    if (shown) input.into.chunks.push(chunk.toString());
    else if (!ready) startup.push(chunk.toString());
  };
  server.stdout?.on('data', receive);
  server.stderr?.on('data', receive);
  const wait = serverListening(server, port, SERVER_START_MS);
  input.started(server, wait.stop);
  if (await wait.listening) {
    ready = true;
    startup.length = 0;
    return port;
  }
  killGroup(server.pid);
  await closed(server);
  input.into.chunks.push(...startup);
  input.into.chunks.push(
    `\nquint: the Apalache server on port ${String(port)} did not accept connections (exit code ${String(server.exitCode ?? 'none')}, signal ${server.signalCode ?? 'none'})\n`
  );
  return null;
}

function runToExit(
  quint: Spawned,
  into: Collector,
  onExit: () => void
): Promise<{ code: number | null; signal: NodeJS.Signals | null }> {
  collect(quint, into, { stdout: true, shown: true });
  return new Promise((resolve) => {
    quint.once('error', (error) => {
      into.chunks.push(String(error));
      resolve({ code: null, signal: null });
    });
    quint.once('exit', (code, signal) => {
      onExit();
      resolve({ code, signal });
    });
  });
}

type RunInput = {
  readonly executable?: string;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env: Record<string, string>;
  readonly timeoutMs: number;
  readonly apalacheHome?: string;
};

type RunState = {
  timedOut: boolean;
  child?: Spawned;
  server?: Spawned;
  stopWaiting: () => void;
};

type RunContext = {
  readonly env: Record<string, string>;
  readonly temporary: string;
  readonly into: Collector;
  readonly state: RunState;
};

export async function runQuint(input: RunInput): Promise<QuintRun> {
  const timeoutMs = verificationTimeLimitsEnabled(input.env)
    ? input.timeoutMs
    : Number.POSITIVE_INFINITY;
  const temporary = join(resolve(input.cwd), 'tmp');
  mkdirSync(temporary, { recursive: true });
  const context: RunContext = {
    env: temporaryEnvironment(input.env, temporary),
    temporary,
    into: { chunks: [], stdout: [] },
    state: { timedOut: false, stopWaiting: () => {} },
  };
  const { state } = context;
  const release = guardGroups(() => [state.child?.pid, state.server?.pid]);
  const cancel = wallDeadline(timeoutMs, () => {
    state.timedOut = true;
    killRun(state);
    state.stopWaiting();
  });
  try {
    return await executeRun(input, context);
  } finally {
    cancel();
    killRun(state);
    release();
  }
}

function temporaryEnvironment(
  env: Record<string, string>,
  temporary: string
): Record<string, string> {
  return {
    ...env,
    TMPDIR: temporary,
    TEMP: temporary,
    TMP: temporary,
    JAVA_TOOL_OPTIONS: `${env['JAVA_TOOL_OPTIONS'] ?? ''} -Xss8m -Djava.io.tmpdir=${JSON.stringify(temporary)}`,
  };
}

function killRun(state: RunState): void {
  killGroup(state.child?.pid);
  killGroup(state.server?.pid);
}

function resultOf(
  context: RunContext,
  code: number | null,
  signal: NodeJS.Signals | null = null
): QuintRun {
  return {
    code,
    signal,
    timedOut: context.state.timedOut,
    output: context.into.chunks.join(''),
    stdout: context.into.stdout.join(''),
  };
}

async function executeRun(
  input: RunInput,
  context: RunContext
): Promise<QuintRun> {
  const { state, into } = context;
  let args = input.args;
  if (input.apalacheHome !== undefined) {
    const port = await startServer({
      ...input,
      apalacheHome: input.apalacheHome,
      env: context.env,
      temporary: context.temporary,
      into,
      started: (started, stop) => {
        state.server = started;
        state.stopWaiting = stop;
        if (state.timedOut) stop();
      },
    });
    if (port === null) return resultOf(context, state.timedOut ? null : 1);
    args = [...args, '--server-endpoint', `127.0.0.1:${String(port)}`];
  }
  if (state.timedOut) return resultOf(context, null);
  const child = spawnTree(
    input.executable ?? process.execPath,
    args,
    input.cwd,
    context.env
  );
  state.child = child;
  const exit = await runToExit(child, into, () => killRun(state));
  await closed(child);
  if (state.server !== undefined) await closed(state.server);
  return resultOf(context, exit.code, exit.signal);
}
