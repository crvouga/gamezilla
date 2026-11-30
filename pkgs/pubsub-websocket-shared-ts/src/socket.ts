/** What a pub/sub connection hears from its socket. */
export type SocketHandlers = {
  readonly onOpen: () => void;
  readonly onMessage: (raw: string) => void;
  /** Closed or failed; either way this socket is finished. */
  readonly onClose: () => void;
};

export type SocketConnection = {
  send(raw: string): void;
  close(): void;
};

/** Opens one WebSocket. Injected, so tests run the adapter in process. */
export type OpenSocket = (
  url: string,
  handlers: SocketHandlers
) => SocketConnection;

type WebSocketConstructor = new (
  url: string
) => {
  send(data: string): void;
  close(code?: number): void;
  addEventListener(
    type: 'open' | 'message' | 'close' | 'error',
    listener: (event: { readonly data?: unknown }) => void
  ): void;
};

/**
 * The platform's `WebSocket` (browsers, Bun, Workers). Text frames only:
 * the hub never sends binary.
 */
export function platformSocket(
  WebSocketImpl: WebSocketConstructor
): OpenSocket {
  return (url, handlers) => {
    const ws = new WebSocketImpl(url);
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      handlers.onClose();
    };
    ws.addEventListener('open', () => handlers.onOpen());
    ws.addEventListener('message', (event) => {
      if (typeof event.data === 'string') handlers.onMessage(event.data);
    });
    ws.addEventListener('close', finish);
    ws.addEventListener('error', finish);
    return {
      send: (raw) => ws.send(raw),
      close: () => {
        finished = true;
        ws.close(1000);
      },
    };
  };
}
