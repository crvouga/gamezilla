import type { IsolatedWorker } from '@pkgs/os-server-ts/wall-isolated-worker';
import type { BrowserCall } from '@pkgs/ui-testing-bun-webview-server-ts/remote-browser-driver';

export type WorkerRequest = {
  readonly id: number;
  readonly call?: BrowserCall;
};

export type WorkerOutcome =
  | { readonly reply: Readonly<Record<string, unknown>> }
  | { readonly fail: string };

export type ScriptedWorker = {
  readonly process: IsolatedWorker;
  readonly terminated: () => boolean;
  readonly disconnected: () => number;
};

function isWorkerRequest(value: unknown): value is WorkerRequest {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'number' &&
    (!('call' in value) ||
      value.call === undefined ||
      typeof value.call === 'object')
  );
}

export function scriptedWorker(
  answer: (request: WorkerRequest) => WorkerOutcome
): ScriptedWorker {
  let reply: (value: unknown) => void = () => {};
  let error: (message: string) => void = () => {};
  let terminated = false;
  let disconnected = 0;
  const process: IsolatedWorker = {
    post: (raw) => {
      if (!isWorkerRequest(raw)) return;
      const outcome = answer(raw);
      if ('fail' in outcome) error(outcome.fail);
      else reply({ id: raw.id, ...outcome.reply });
    },
    subscribe: (listener) => {
      reply = listener;
      return () => {
        disconnected++;
      };
    },
    onError: (listener) => {
      error = listener;
      return () => {
        disconnected++;
      };
    },
    terminate: () => {
      terminated = true;
    },
  };
  return {
    process,
    terminated: () => terminated,
    disconnected: () => disconnected,
  };
}

export function okReply(call: BrowserCall | undefined): WorkerOutcome {
  return {
    reply: {
      value: call?.method === 'text' ? 'A real disc' : true,
      network: ['{"event":"request","url":"https://api.example/api/health"}'],
    },
  };
}
