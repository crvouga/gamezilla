import type { DurableObjectInstanceState } from '@pkgs/room-adapter-durable-object-shared-ts/types';
import {
  PING_FRAME_TEXT,
  PONG_FRAME_TEXT,
} from '@pkgs/room-root-shared-ts/wire';

declare const WebSocketRequestResponsePair:
  | (new (
      request: string,
      response: string
    ) => unknown)
  | undefined;

export function installPingAutoResponse(ctx: DurableObjectInstanceState): void {
  if (typeof WebSocketRequestResponsePair === 'undefined') return;
  ctx.setWebSocketAutoResponse?.(
    new WebSocketRequestResponsePair(PING_FRAME_TEXT, PONG_FRAME_TEXT)
  );
}
