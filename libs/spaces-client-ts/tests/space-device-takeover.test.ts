import { expect, test } from 'bun:test';
import { useSpaceDeviceTakeover } from '@libs/spaces-client-ts/use-space-device-takeover';
import { UseSpaceDevice } from '@libs/spaces-shared-ts/space-device-control';
import type { RoomCommandResult } from '@pkgs/room-root-client-ts/room-client';
import { ROOM_ERROR_TYPE } from '@pkgs/room-root-shared-ts/types';
import { createRoot, flush } from 'solid-js';

test('takeover waits for acknowledgment and exposes a rejected request for retry', () => {
  let receive: ((result: RoomCommandResult) => void) | undefined;
  let sent = 0;
  const room = {
    dispatch: () => `claim-${String(++sent)}`,
    subscribeCommandResult: (listener: (result: RoomCommandResult) => void) => {
      receive = listener;
      return () => {
        receive = undefined;
      };
    },
  };
  const claim = UseSpaceDevice({ clientId: 'laptop', expectedToken: 'first' });
  const takeover = createRoot(() => useSpaceDeviceTakeover(() => room));
  flush();
  takeover.take(claim);
  flush();
  expect(takeover.pending()).toBe(true);
  takeover.take(claim);
  flush();
  expect(sent).toBe(1);
  receive?.({
    commandId: 'claim-1',
    ok: false,
    error: { type: ROOM_ERROR_TYPE.conflict, reason: 'control changed' },
  });
  flush();
  expect(takeover.pending()).toBe(false);
  expect(takeover.failed()).toBe(true);
  takeover.take(claim);
  flush();
  expect(takeover.failed()).toBe(false);
  receive?.({ commandId: 'claim-2', ok: true });
  flush();
  expect(takeover.pending()).toBe(false);
  expect(takeover.failed()).toBe(false);
});
