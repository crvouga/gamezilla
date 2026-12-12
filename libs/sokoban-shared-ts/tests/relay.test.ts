import { expect, test } from 'bun:test';
import { gameRoomFixture } from '@libs/spaces-shared-ts/game-room.example';
import type { RoomState } from '@pkgs/room-root-shared-ts/types';
import {
  ChangeRelay,
  changeSchema,
  type RelayAction,
  roomRelay,
} from '../src/relay-room';
import {
  delivered,
  readDepot,
  relayIssue,
  shifts,
  startFrame,
  stepRelay,
} from '../src/relay-rules';
import { sokobanGameShared } from '../src/sokoban-game';
import type { SokobanDirection } from '../src/sokoban-types';

const solutions = [
  'rrrRRR',
  'rRrrr',
  'RRrrrrr',
  'rRR',
  'rrRR',
  'Rrr',
  'RRrrrrRRDRRR',
  'dUURDRRRuuRURD',
  'RRDDDDRrULDUrdldr',
  'RURRDRRRDRULLLLDDDRLUUUULLDDDDRRRRR',
];
const directions: Record<string, SokobanDirection> = {
  r: 'right',
  l: 'left',
  d: 'down',
  u: 'up',
};
test('every shift has a verified two-worker solution', () => {
  expect(solutions).toHaveLength(shifts.length);
  shifts.forEach((rows, index) => {
    expect(relayIssue(rows)).toBeNull();
    const board = readDepot(rows);
    let frame = startFrame(board);
    for (const key of solutions[index] ?? '') {
      const dir = directions[key.toLowerCase()];
      if (!dir) throw new Error(key);
      const next = stepRelay(
        board,
        frame,
        key === key.toUpperCase() ? 1 : 0,
        dir
      );
      if (!next) throw new Error('Blocked in shift ' + index);
      expect(new Set([...next.bots, ...next.boxes]).size).toBe(
        next.boxes.length + 2
      );
      frame = next;
    }
    expect(delivered(board, frame)).toBe(frame.boxes.length);
  });
});
test('blocks unassisted heavy pushes, occupied exits, edges and locked doors', () => {
  for (const rows of [
    ['1H.2', '    '],
    ['1$02', '   .', '  0 '],
    ['1D$.', '2k  '],
    ['1|$.', '2!  '],
    ['12$.', '    '],
  ]) {
    const board = readDepot(rows);
    const frame = startFrame(board);
    if (rows[0] === '1$02') frame.bots[1] = board.floor.lastIndexOf('0');
    expect(stepRelay(board, frame, 0, 'right')).toBeNull();
    expect(stepRelay(board, frame, 0, 'left')).toBeNull();
    expect(frame.moves).toBe(0);
  }
});
test('a switch cannot be released under a gate occupant', () => {
  const board = readDepot(['1|$.', '2!  ']);
  const held = stepRelay(board, startFrame(board), 1, 'right');
  const gate = held && stepRelay(board, held, 0, 'right');
  if (!gate) throw new Error('gate should be open');
  expect(stepRelay(board, gate, 1, 'left')).toBeNull();
});
test('rejects invalid workshop payloads before dispatch', () => {
  for (const rows of [
    ['1$', '2.'],
    ['1$2', ' .'],
    ['11$2', '   .'],
    ['12$?', '   .'],
    ['12$0', '   .'],
    ['12$!', '   .'],
    ['12$D', '   .'],
    ['12$$', '   .'],
  ]) {
    expect(
      changeSchema.safeParse({ revision: 0, action: { type: 'publish', rows } })
        .success
    ).toBe(false);
  }
});
function clients() {
  const fixture = () => gameRoomFixture(sokobanGameShared, ['a', 'b', 'guest']);
  const room = gameRoomFixture(sokobanGameShared, ['a', 'b', 'guest'], true);
  const devices = [fixture(), fixture()];
  const copies: RoomState[] = devices.map((device) => device.initial);
  let server: RoomState = room.initial;
  const events: Parameters<typeof room.reduce>[1][] = [];
  let serial = 0;
  const read = () => roomRelay(server);
  function send(id: string, action: RelayAction, revision = read().revision) {
    const payload = ChangeRelay({ revision, action });
    const result = room.decide(
      server,
      room.envelope(id, payload, ++serial),
      id
    );
    if (!result.ok) return false;
    for (const event of result.events) {
      events.push(structuredClone(event));
      server = room.reduce(server, event);
      devices.forEach((device, i) => {
        copies[i] = device.reduce(copies[i] ?? {}, structuredClone(event));
        expect(copies[i]).toEqual(server);
      });
    }
    return true;
  }
  return {
    send,
    read,
    replay: () => {
      const viewer = fixture();
      return roomRelay(events.reduce(viewer.reduce, viewer.initial));
    },
    rejoin: () => {
      copies[1] = structuredClone(server);
      devices[1] = fixture();
    },
  };
}
test('two room replicas converge across rejoin, spectator refusal, stale writes, undo and restart', () => {
  const { send, read, rejoin } = clients();
  expect(send('a', { type: 'join', seat: 0 })).toBe(true);
  expect(send('guest', { type: 'join', seat: 0 })).toBe(false);
  expect(send('b', { type: 'join', seat: 1 })).toBe(true);
  const right = { type: 'move', direction: 'right' } as const;
  expect(send('guest', right)).toBe(false);
  expect(send('b', right, 1)).toBe(false);
  expect(send('b', { type: 'publish', rows: [...shifts[2]] })).toBe(true);
  expect(send('b', right)).toBe(true);
  expect(send('b', right)).toBe(true);
  expect(read().frame.keys).toBe(1);
  rejoin();
  expect(send('a', right)).toBe(true);
  expect(read().frame.keys).toBe(0);
  expect(send('b', { type: 'undo' })).toBe(true);
  expect(read().frame.keys).toBe(1);
  expect(send('a', { type: 'reset' })).toBe(true);
  expect(read().frame.used).toEqual([]);
  expect(read().custom).toEqual([...shifts[2]]);
  expect(send('a', { type: 'select', level: 5 })).toBe(true);
  for (const id of ['b', 'a', 'a']) expect(send(id, right)).toBe(true);
  expect(read().solved).toEqual([5]);
  expect(send('a', right)).toBe(false);
  expect(send('a', { type: 'leave' })).toBe(true);
  expect(send('b', { type: 'join', seat: 0 })).toBe(true);
  expect(read().players).toEqual(['b', null]);
});

test('a routed walk is one shared undo and cannot cross a crate or reuse a stale revision', () => {
  const { send, read, rejoin } = clients();
  expect(send('a', { type: 'join', seat: 0 })).toBe(true);
  expect(send('b', { type: 'join', seat: 1 })).toBe(true);
  expect(
    send('a', { type: 'publish', rows: ['1 $ .', '     ', '2    '] })
  ).toBe(true);
  const initial = read();
  expect(send('a', { type: 'walk', target: 2 })).toBe(false);
  expect(send('a', { type: 'walk', target: 3 })).toBe(true);
  expect(read().frame.moves).toBe(5);
  expect(read().frame.boxes).toEqual(initial.frame.boxes);
  rejoin();
  expect(send('b', { type: 'walk', target: 13 }, initial.revision)).toBe(false);
  expect(send('b', { type: 'undo' })).toBe(true);
  expect(read().frame).toEqual(initial.frame);
});

test('replaying shared pushes and reset cannot edit the live room or earlier frames', () => {
  const { send, read, replay } = clients();
  expect(send('a', { type: 'join', seat: 0 })).toBe(true);
  expect(send('b', { type: 'join', seat: 1 })).toBe(true);
  const move = { type: 'move', direction: 'right' } as const;
  expect(send('a', move)).toBe(true);
  expect(send('a', move)).toBe(true);
  const pushed = structuredClone(read());
  const recorded = replay();
  expect(recorded).toEqual(pushed);
  expect(read()).toEqual(pushed);
  expect(send('b', { type: 'undo' })).toBe(true);
  expect(replay()).toEqual(read());
  expect(send('a', { type: 'reset' })).toBe(true);
  expect(replay()).toEqual(read());
  expect(read().frame.moves).toBe(0);
  expect(recorded).toEqual(pushed);
});
