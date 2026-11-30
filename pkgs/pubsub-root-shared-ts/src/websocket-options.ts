import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { Logger } from '@pkgs/logger-shared-ts/logger';

export type PubSubSocket = Pick<
  WebSocket,
  'send' | 'close' | 'addEventListener' | 'readyState'
>;

export type WebSocketPubSubOptions = {
  readonly url: string;
  readonly auth: () => Promise<{
    readonly password: string;
    readonly topics?: readonly string[] | undefined;
  }>;
  readonly connect: (url: string, protocols: string[]) => PubSubSocket;
  readonly timers: Timers;
  readonly random: () => number;
  readonly logger: Logger;
};
