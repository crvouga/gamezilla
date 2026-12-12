import { expect, test } from 'bun:test';
import { AddOne, TakeOne } from '@pkgs/room-root-harness-ts/game-room';
import { ROOM_ERROR_TYPE } from '@pkgs/room-root-shared-ts/types';
import { ROOM_WIRE_KIND, WIRE_VERSION } from '@pkgs/room-root-shared-ts/wire';
import { committed, openClient, tallyEntry, welcome } from './client-rig';

// regression: room-overlapping-command-results
test('a refused choice and an overlapping accepted choice receive separate server results', async () => {
  const rig = await openClient();
  rig.transport.deliver(welcome([]));
  const first=rig.room.command(TakeOne({}));
  const second=rig.room.command(AddOne({}));
  const refused=first.id;
  const accepted=second.id;
  expect(refused).not.toBeNull();
  expect(accepted).not.toBeNull();
  if (refused === null || accepted === null)
    throw new Error('commands could not be dispatched');
  const error = {
    type: ROOM_ERROR_TYPE.unauthorized,
    reason: 'turned away',
  } as const;
  rig.transport.deliver({
    v: WIRE_VERSION,
    kind: ROOM_WIRE_KIND.rejected,
    commandId: refused,
    error,
  });
  rig.transport.deliver(
    committed([tallyEntry(1, 'alice', 1)], accepted ?? undefined)
  );
  expect(await first.wait()).toEqual({kind:'refused',source:'server',error});
  const result=await second.wait();
  expect(result).toEqual({kind:'committed',entries:[tallyEntry(1,'alice',1)],throughSeq:1});
  rig.transport.deliver(committed([], accepted));
  expect(await second.wait()).toBe(result);
  rig.room.close();
});
