import { decodePayload } from './payload';
import { PubSubClosedError } from './pubsub-closed-error';
import { PubSubPublishError } from './pubsub-publish-error';
import type { PubSubSocket, WebSocketPubSubOptions } from './websocket-options';

/** One hibernating Durable Object connection per topic. */
export class WebSocketChannel {
  private socket: PubSubSocket | null = null;
  private timer: unknown;
  private deadline: unknown;
  private stopped = false;
  private attempt = 0;
  private opening: Promise<void> | null = null;
  private refuse: ((error: Error) => void) | null = null;
  private withheld = false;

  constructor(
    private readonly topic: string,
    private readonly options: WebSocketPubSubOptions,
    private readonly onData: (data: unknown) => void,
    private readonly onStatus: () => void
  ) {}

  ready(): boolean {
    return this.withheld || this.socket?.readyState === 1;
  }

  async publish(payload: string): Promise<void> {
    await this.open();
    if (this.stopped) throw new PubSubClosedError();
    if (this.withheld || this.socket?.readyState !== 1)
      throw new PubSubPublishError('This session cannot publish to the topic');
    this.socket.send(payload);
  }

  open(): Promise<void> {
    this.opening ??= this.connect().finally(() => {
      this.opening = null;
    });
    return this.opening;
  }

  private async connect(): Promise<void> {
    if (this.stopped) throw new PubSubClosedError();
    if (this.socket?.readyState === 1 || this.withheld) return;
    try {
      const auth = await this.options.auth();
      if (this.stopped) throw new PubSubClosedError();
      if (auth.topics !== undefined && !auth.topics.includes(this.topic)) {
        this.withheld = true;
        this.onStatus();
        return;
      }
      const url = new URL(this.options.url);
      url.searchParams.set('topic', this.topic);
      const socket = this.options.connect(url.href, [
        'pubsub',
        `auth.${auth.password}`,
      ]);
      this.socket = socket;
      await this.listen(socket);
    } catch (error) {
      if (!this.stopped) this.options.logger.warn('Realtime connection failed; reconnecting');
      this.reconnect();
      throw error;
    }
  }

  private listen(socket: PubSubSocket): Promise<void> {
    return new Promise((resolve, reject) => {
      this.refuse = reject;
      socket.addEventListener('open', () => {
        this.options.timers.clearTimeout(this.deadline);
        this.refuse = null;
        this.attempt = 0;
        this.onStatus();
        resolve();
      });
      socket.addEventListener('message', (event) => {
        if (this.stopped || this.socket !== socket) return;
        if (typeof event.data !== 'string') return;
        const value = decodePayload(event.data, this.options.logger);
        if (value !== undefined) this.onData(value);
      });
      const lost = () => {
        if (this.socket !== socket) return;
        this.options.timers.clearTimeout(this.deadline);
        this.socket = null;
        this.refuse = null;
        reject(new PubSubPublishError('Realtime connection closed'));
        this.onStatus();
        this.reconnect();
      };
      socket.addEventListener('close', lost);
      socket.addEventListener('error', () => {
        socket.close();
        lost();
      });
      this.deadline = this.options.timers.setTimeout(() => {
        socket.close();
        lost();
      }, 10_000);
    });
  }

  private reconnect(): void {
    if (this.stopped || this.timer !== undefined) return;
    const ceiling = Math.min(30_000, 500 * 2 ** Math.min(this.attempt++, 6));
    this.timer = this.options.timers.setTimeout(
      () => {
        this.timer = undefined;
        void this.open().catch(() => undefined);
      },
      Math.max(1, Math.floor(this.options.random() * ceiling))
    );
  }

  close(): void {
    if (this.stopped) return;
    this.stopped = true;
    this.options.timers.clearTimeout(this.timer);
    this.options.timers.clearTimeout(this.deadline);
    this.refuse?.(new PubSubClosedError());
    this.socket?.close();
    this.socket = null;
  }
}
