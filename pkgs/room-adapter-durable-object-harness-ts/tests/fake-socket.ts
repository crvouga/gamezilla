export type SocketClose = {
  readonly code?: number | undefined;
  readonly reason?: string | undefined;
};

type HibernatableSocket = WebSocket & {
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
};

/** A hibernated WebSocket whose attachment, sent frames and closes are recorded. */
export function fakeHibernatableSocket(
  attachment: unknown,
  sent: unknown[] = [],
  closed: SocketClose[] = []
): WebSocket {
  const socket: HibernatableSocket = {
    binaryType: 'blob',
    bufferedAmount: 0,
    extensions: '',
    onclose: null,
    onerror: null,
    onmessage: null,
    onopen: null,
    protocol: '',
    readyState: 3,
    url: '',
    CONNECTING: 0,
    OPEN: 1,
    CLOSING: 2,
    CLOSED: 3,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
    close: (code, reason) => {
      closed.push({ code, reason });
    },
    send: (raw) => {
      sent.push(JSON.parse(String(raw)));
    },
    deserializeAttachment: () => attachment,
    serializeAttachment: () => undefined,
  };
  return socket;
}
