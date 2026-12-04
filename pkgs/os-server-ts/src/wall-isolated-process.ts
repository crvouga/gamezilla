// @io-wall-ok process
import { type ChildProcess, fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { IsolatedWorker } from './wall-isolated-worker';

type Serializable = Parameters<ChildProcess['send']>[0];
function isSerializable(value: unknown): value is Serializable {
  switch (typeof value) {
    case 'string':
    case 'number':
    case 'boolean':
    case 'bigint':
      return true;
    case 'object':
      return value !== null;
    default:
      return false;
  }
}
function assertSerializable(value: unknown): Serializable {
  if (!isSerializable(value)) {
    throw new TypeError(
      `Cannot post a ${value === null ? 'null' : typeof value} value to the isolated process`
    );
  }
  return value;
}
export function createIsolatedProcess(moduleUrl: URL): IsolatedWorker {
  const child = fork(fileURLToPath(moduleUrl), [], {
    execPath: process.execPath,
    execArgv: [],
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
  });
  const exited = new Promise<void>((resolve) =>
    child.once('close', () => resolve())
  );
  return {
    post: (value) => {
      child.send(assertSerializable(value));
    },
    subscribe: (listener) => {
      child.on('message', listener);
      return () => {
        child.off('message', listener);
      };
    },
    onError: (listener) => {
      const error = (cause: Error) => listener(cause.message);
      const exit = (code: number | null, signal: string | null) =>
        listener(
          `The isolated process exited (code=${String(code)}, signal=${signal ?? 'none'})`
        );
      child.on('error', error);
      child.on('exit', exit);
      return () => {
        child.off('error', error);
        child.off('exit', exit);
      };
    },
    terminate: async () => {
      if (child.connected) child.disconnect();
      child.kill('SIGTERM');
      await exited;
    },
  };
}
