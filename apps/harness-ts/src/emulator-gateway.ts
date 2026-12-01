// @io-wall-ok random platform

import {
  HARNESS_EMULATOR_DASHBOARD_PATH,
  type HarnessEmulator,
} from '@libs/harness-ts/emulators';

const WORKER_URL = '/emulator-gateway-sw.js';
const PREFIX = '/__emulators';

type EmulatorRequest = {
  readonly type: 'harness-emulator-request';
  readonly page: string;
  readonly emulator: string;
  readonly method: string;
  readonly path: string;
  readonly headers: readonly (readonly [string, string])[];
  readonly body: ArrayBuffer | null;
};

export type EmulatorGateway = {
  dashboardUrl(emulator: string): string | null;
  dispose(): void;
};

function isEmulatorRequest(data: unknown): data is EmulatorRequest {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as { type?: unknown }).type === 'harness-emulator-request'
  );
}

const NO_GATEWAY: EmulatorGateway = {
  dashboardUrl: () => null,
  dispose: () => undefined,
};

export function openEmulatorGateway(
  emulators: () => readonly HarnessEmulator[]
): EmulatorGateway {
  if (!('serviceWorker' in navigator)) return NO_GATEWAY;
  const page = crypto.randomUUID();
  const answer = async (request: EmulatorRequest, port: MessagePort) => {
    const emulator = emulators().find((each) => each.id === request.emulator);
    if (emulator === undefined) {
      port.postMessage({ status: 404, headers: [], body: null });
      return;
    }
    try {
      const response = await emulator.fetch(
        `${emulator.origin}${request.path}`,
        {
          method: request.method,
          headers: request.headers.map(([name, value]) => [name, value]),
          ...(request.body === null ? {} : { body: request.body }),
        }
      );
      const body = await response.arrayBuffer();
      port.postMessage(
        { status: response.status, headers: [...response.headers], body },
        [body]
      );
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      port.postMessage({
        status: 502,
        headers: [['content-type', 'text/plain; charset=utf-8']],
        body: new TextEncoder().encode(text).buffer,
      });
    }
  };
  const onMessage = (event: MessageEvent): void => {
    const port = event.ports[0];
    if (!isEmulatorRequest(event.data) || port === undefined) return;
    if (event.data.page !== page) return;
    void answer(event.data, port);
  };
  navigator.serviceWorker.addEventListener('message', onMessage);
  void navigator.serviceWorker.register(WORKER_URL).catch(() => undefined);
  return {
    dashboardUrl: (emulator) =>
      `${PREFIX}/${page}/${encodeURIComponent(emulator)}${HARNESS_EMULATOR_DASHBOARD_PATH}`,
    dispose: () => {
      navigator.serviceWorker.removeEventListener('message', onMessage);
    },
  };
}
