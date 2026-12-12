import type {
  GameCommandContext,
  GameOwnRoom,
} from '@libs/spaces-shared-ts/game';
import { activeGameId, gameRoomMembers } from '@libs/spaces-shared-ts/game';
import { createAttrNamespace } from '@pkgs/attribute-shared-ts/attribute';
import { createMessageNamespace } from '@pkgs/message-shared-ts/message';
import { createMessageRouter } from '@pkgs/message-shared-ts/router';
import {
  type HandleResult,
  ROOM_ERROR_TYPE,
  type RoomState,
} from '@pkgs/room-root-shared-ts/types';
import { z } from 'zod';
import {
  delivered,
  frameSchema,
  readDepot,
  relayIssue,
  relayWalk,
  type Seat,
  shifts,
  startFrame,
  stepRelay,
} from './relay-rules';
import { SOKOBAN_DIRECTIONS } from './sokoban-types';

const rows = z
  .array(z.string().max(20))
  .max(20)
  .refine((value) => relayIssue(value) === null);
const level = z
  .number()
  .int()
  .min(-1)
  .max(shifts.length - 1);
const revision = z.number().int().nonnegative();
const player = z.string().min(1).nullable();
const historyLimit = 64;
export const runSchema = z.object({
  revision,
  players: z.tuple([player, player]),
  level,
  custom: rows.nullable(),
  frame: frameSchema,
  history: z.array(frameSchema).max(historyLimit),
  solved: z.array(level),
});
export const changeSchema = z
  .object({
    revision,
    action: z.discriminatedUnion('type', [
      z
        .object({
          type: z.literal('join'),
          seat: z.union([z.literal(0), z.literal(1)]),
        })
        .strict(),
      z.object({ type: z.literal('leave') }).strict(),
      z
        .object({
          type: z.literal('move'),
          direction: z.enum(SOKOBAN_DIRECTIONS),
        })
        .strict(),
      z
        .object({
          type: z.literal('walk'),
          target: z.number().int().min(0).max(399),
        })
        .strict(),
      z.object({ type: z.literal('undo') }).strict(),
      z.object({ type: z.literal('reset') }).strict(),
      z.object({ type: z.literal('select'), level }).strict(),
      z.object({ type: z.literal('publish'), rows }).strict(),
    ]),
  })
  .strict();
export type RelayRun = z.infer<typeof runSchema>;
export type RelayChange = z.infer<typeof changeSchema>;
export type RelayAction = RelayChange['action'];

export function freshRun(): RelayRun {
  return {
    revision: 0,
    players: [null, null],
    level: 0,
    custom: null,
    frame: startFrame(readDepot(shiftRows(0))),
    history: [],
    solved: [],
  };
}

export function relayRows(run: RelayRun) {
  return run.level === -1 && run.custom ? run.custom : shiftRows(run.level);
}
function restart(run: RelayRun) {
  return { ...run, frame: startFrame(readDepot(relayRows(run))), history: [] };
}

function move(
  run: RelayRun,
  seat: Seat,
  action: Extract<RelayAction, { type: 'move' | 'walk' }>
) {
  const board = readDepot(relayRows(run));
  const frame =
    action.type === 'walk'
      ? relayWalk(board, run.frame, seat, action.target)
      : stepRelay(board, run.frame, seat, action.direction);
  if (!frame) return null;
  const complete = delivered(board, frame) === frame.boxes.length;
  const solved =
    complete && !run.solved.includes(run.level)
      ? [...run.solved, run.level]
      : run.solved;
  return {
    ...run,
    frame,
    solved,
    history: [...run.history.slice(1 - historyLimit), run.frame],
  };
}

function play(
  run: RelayRun,
  seat: Seat,
  action: Exclude<RelayAction, { type: 'join' | 'leave' }>
) {
  switch (action.type) {
    case 'select':
      return action.level === -1 && !run.custom
        ? null
        : restart({ ...run, level: action.level });
    case 'publish':
      return restart({
        ...run,
        level: -1,
        custom: action.rows,
        solved: run.solved.filter((n) => n !== -1),
      });
    case 'reset':
      return restart(run);
    case 'walk':
    case 'move':
      return move(run, seat, action);
    case 'undo': {
      const frame = run.history.at(-1);
      return frame
        ? { ...run, frame, history: run.history.slice(0, -1) }
        : null;
    }
  }
}

export function advanceRelay(
  before: RelayRun,
  identity: string,
  change: RelayChange
): RelayRun | null {
  if (change.revision !== before.revision) return null;
  const run: RelayRun = {
    ...before,
    revision: before.revision + 1,
    players: [...before.players],
  };
  const { action } = change;
  const seat = run.players.indexOf(identity);
  if (action.type === 'join') {
    if (run.players[action.seat] !== null) return null;
    if (seat >= 0) run.players[seat] = null;
    run.players[action.seat] = identity;
    return run;
  }
  if (seat !== 0 && seat !== 1) return null;
  if (action.type !== 'leave') return play(run, seat, action);
  run.players[seat] = null;
  return run;
}
const attr = createAttrNamespace('sokoban', 'relay').json(
  'run',
  (value) => runSchema.safeParse(value).data ?? freshRun()
);
const commands = createMessageNamespace('sokoban-relay-cmd');
const events = createMessageNamespace('sokoban-relay-evt');
export const ChangeRelay = commands(
  'change',
  (value): value is RelayChange => changeSchema.safeParse(value).success
);
const event = changeSchema.extend({ identity: z.string().min(1) });
const Changed = events(
  'changed',
  (value): value is z.infer<typeof event> => event.safeParse(value).success
);

export function roomRelay(state: RoomState) {
  const run = attr.from(state);
  const seats = gameRoomMembers(state);
  for (const index of [0, 1] as const) {
    const id = run.players[index];
    if (id !== null && !Object.hasOwn(seats, id)) run.players[index] = null;
  }
  return run;
}

const commandRouter = createMessageRouter<
  RoomState,
  GameCommandContext,
  HandleResult
>(commands).on(ChangeRelay, (state, ctx, msg) => {
  const seats = gameRoomMembers(state);
  if (
    activeGameId(state) !== 'sokoban' ||
    !Object.hasOwn(seats, ctx.identity) ||
    !advanceRelay(roomRelay(state), ctx.identity, msg.payload)
  ) {
    return {
      ok: false,
      error: {
        type: ROOM_ERROR_TYPE.conflict,
        reason: 'Unavailable relay action',
      },
    };
  }
  return {
    ok: true,
    events: [Changed({ identity: ctx.identity, ...msg.payload })],
  };
});
const eventRouter = createMessageRouter<RoomState, void, RoomState>(events).on(
  Changed,
  (state, _ctx, msg) => {
    const next = advanceRelay(
      roomRelay(state),
      msg.payload.identity,
      msg.payload
    );
    return next ? { ...state, ...attr(next) } : state;
  }
);
export const relayRoom: GameOwnRoom = {
  commandRouters: [{ namespace: commands, router: commandRouter }],
  eventRouters: [{ namespace: events, router: eventRouter }],
};

function shiftRows(index: number): string[] {
  return [...(shifts[index] ?? shifts[0])];
}
