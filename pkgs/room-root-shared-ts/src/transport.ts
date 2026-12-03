export type ClientTransportHandlers = {
  onOpen?: () => void;
  onClose?: () => void;
  onError?: (err: unknown) => void;
};

export interface ClientTransport {
  readonly isConnected: boolean;
  connect(): void | Promise<void>;
  sendJson(payload: unknown): void;
  subscribe(handler: (raw: unknown) => void): () => void;
  onHandlers(h: ClientTransportHandlers): () => void;
  destroy(): void;
  probeLiveness?(): void;
  reconnect?(): void;
}
