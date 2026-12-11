import type { ClientTransport } from '@pkgs/room-root-shared-ts/transport';
import type { ServerToClientWire } from '@pkgs/room-root-shared-ts/wire';

export function queueTransport() {
  let receive = (_raw: unknown): void => {};
  const sent: unknown[] = [];
  const transport: ClientTransport = {
    isConnected: true,
    connect: () => {},
    sendJson: (raw) => {
      sent.push(raw);
    },
    subscribe: (handler) => {
      receive = handler;
      return () => {
        receive = () => {};
      };
    },
    onHandlers: () => () => {},
    destroy: () => {},
  };
  return {
    transport,
    sent,
    deliver: (raw: ServerToClientWire) => receive(raw),
    welcome: () =>
      receive({ v: 1, kind: 'welcome', fromSeq: 2, lastSeq: 2, entries: [] }),
    acknowledge: (commandId: string) =>
      receive({ v: 1, kind: 'committed', commandId, entries: [] }),
  };
}
