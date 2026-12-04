// @io-wall-ok clock
/// <reference lib="webworker" />

import type { BrokerPort } from '@pkgs/sql-client-sqlite-web-shared-ts/broker-core';
import { createBrokerCore } from '@pkgs/sql-client-sqlite-web-shared-ts/broker-core';
import { createRpcIdFactory } from '@pkgs/sql-client-sqlite-web-shared-ts/rpc';

declare const self: SharedWorkerGlobalScope;

const nextPortId = createRpcIdFactory('port');

const broker = createBrokerCore(
  {
    setTimeout: (fn, ms) => self.setTimeout(fn, ms),
    clearTimeout: (id) => {
      if (typeof id === 'number') self.clearTimeout(id);
    },
    now: () => Date.now(),
  },
  (lock, gone) => {
    const locks = self.navigator.locks;
    if (locks === undefined) return false;
    void locks.request(lock, () => gone());
    return true;
  }
);

self.setInterval(() => {
  broker.tickHeartbeatReaper();
}, 5_000);

self.onconnect = (event: MessageEvent) => {
  const port = event.ports[0];
  if (port === undefined) return;
  const id = nextPortId();
  const brokerPort: BrokerPort = {
    id,
    postMessage: (message) => {
      port.postMessage(message);
    },
    close: () => {
      port.close();
    },
  };
  broker.attachPort(brokerPort);
  port.start();
  port.onmessage = (msgEvent: MessageEvent) => {
    broker.handleMessage(id, msgEvent.data);
  };
  port.onmessageerror = () => {
    broker.detachPort(id);
  };
  port.addEventListener('close', () => {
    broker.detachPort(id);
  });
};
