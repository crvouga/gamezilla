import { expect, test } from 'bun:test';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import {
  ChangeLesson,
  ChooseLesson,
  CLASSROOM_SCREEN,
  ClassroomBoard,
  classroomCommands,
  classroomEvents,
  createGamesCommandRouter,
  createGamesEventReducer,
  GAME_HOME_SCREEN,
  GamesRoomAttr,
  gamesCmdNs,
  gamesEvtNs,
  SelectGame,
  ShowGameScreen,
} from '@libs/spaces-shared-ts/games';
import { createSpaceRoomAuthorizer } from '@libs/spaces-shared-ts/space-room-authorize';
import { createComposedMessageRouter } from '@pkgs/message-shared-ts/router';
import {
  type HandleResult,
  ROOM_ERROR_TYPE,
  type RoomState,
} from '@pkgs/room-root-shared-ts/types';

const FIRST = {
  id: 'alpha',
  commandRouters: [],
  eventRouters: [],
  recoverEffects: () => [],
};
const SECOND = {
  id: 'beta',
  commandRouters: [],
  eventRouters: [],
  recoverEffects: () => [],
};
const GAMES = [FIRST, SECOND] as const;

type ActorContext = {
  identity: string;
  ts: number;
  commandId: string;
  random: () => number;
  authority: boolean;
};

function classroomRouters() {
  const gamesCmd = createGamesCommandRouter(GAMES);
  const gamesEvt = createGamesEventReducer();
  const classroomCmd = classroomCommands(GamesRoomAttr.selected.from);
  const commands = createComposedMessageRouter<
    RoomState,
    ActorContext,
    HandleResult
  >([classroomCmd, { namespace: gamesCmdNs, router: gamesCmd }]);
  const events = createComposedMessageRouter<RoomState, void, RoomState>([
    classroomEvents,
    { namespace: gamesEvtNs, router: gamesEvt },
  ]);
  return {
    commands,
    events,
    authorize: createSpaceRoomAuthorizer(GAMES),
  };
}

type WiredRoom = ReturnType<typeof classroomRouters>;
type RoomBox = { state: RoomState; seq: number };

function freshRoom(): RoomBox {
  return { state: {}, seq: 0 };
}

type Delivery = {
  identity: string;
  grants: readonly string[];
  msg: Parameters<WiredRoom['commands']['dispatch']>[2];
};

async function post(wired: WiredRoom, room: RoomBox, delivery: Delivery) {
  room.seq += 1;
  const commandId = `cmd-${room.seq}`;
  const verdict = await wired.authorize(
    delivery.identity,
    'space:room-1',
    { id: commandId, ts: room.seq * 1000, payload: delivery.msg },
    delivery.grants
  );
  if (!verdict.ok) return { ok: false as const, reason: verdict.reason };
  const result = wired.commands.dispatch(
    room.state,
    {
      identity: delivery.identity,
      ts: room.seq * 1000,
      commandId,
      random: () => 0.5,
      authority: true,
    },
    delivery.msg,
    () => ({
      ok: false,
      error: { type: ROOM_ERROR_TYPE.invalidCommand, reason: 'unhandled' },
    })
  );
  if (!result.ok)
    return {
      ok: false as const,
      reason: 'reason' in result.error ? result.error.reason : undefined,
    };
  for (const event of result.events)
    room.state = wired.events.dispatch(
      room.state,
      undefined,
      event,
      () => room.state
    );
  return { ok: true as const, commandId };
}

function createClassroomRoom() {
  const wired = classroomRouters();
  const room = freshRoom();
  return {
    send: (
      identity: string,
      grants: readonly string[],
      msg: Parameters<WiredRoom['commands']['dispatch']>[2]
    ) => post(wired, room, { identity, grants, msg }),
    state: () => room.state,
  };
}

const HOST_GRANTS = [
  PERMISSION.spacesParticipate,
  PERMISSION.spacesSelectGame,
  PERMISSION.spacesShowScreen,
  PERMISSION.spacesRunRoom,
  PERMISSION.spacesLeadClassroom,
];
const GUEST_GRANTS = [PERMISSION.spacesParticipate];

async function openRoom() {
  const room = createClassroomRoom();
  expect(
    await room.send('host', HOST_GRANTS, SelectGame({ game: FIRST.id }))
  ).toMatchObject({ ok: true });
  expect(
    await room.send(
      'guest',
      GUEST_GRANTS,
      ShowGameScreen({ screen: CLASSROOM_SCREEN })
    )
  ).toEqual({ ok: false, reason: 'only the host leads the classroom' });
  expect(
    await room.send(
      'host',
      HOST_GRANTS,
      ShowGameScreen({ screen: CLASSROOM_SCREEN })
    )
  ).toMatchObject({ ok: true });
  expect(GamesRoomAttr.screen.from(room.state())).toBe(CLASSROOM_SCREEN);
  expect(ClassroomBoard.from(room.state())).toBeNull();
  expect(
    await room.send(
      'guest',
      GUEST_GRANTS,
      ChooseLesson({ game: FIRST.id, lesson: 'advance-a-pawn', run: null })
    )
  ).toEqual({ ok: false, reason: 'only the host leads the classroom' });
  expect(
    await room.send(
      'guest',
      GUEST_GRANTS,
      ShowGameScreen({ screen: GAME_HOME_SCREEN })
    )
  ).toEqual({
    ok: false,
    reason: 'only the host changes what the space shows',
  });
  const chosen = await room.send(
    'host',
    HOST_GRANTS,
    ChooseLesson({ game: FIRST.id, lesson: 'fork-two-pieces', run: null })
  );
  expect(chosen.ok).toBe(true);
  return room;
}

type ClassroomRoom = ReturnType<typeof createClassroomRoom>;

async function expectGuestCannotHint(room: ClassroomRoom, run: string) {
  expect(
    await room.send(
      'guest',
      GUEST_GRANTS,
      ChangeLesson({
        game: FIRST.id,
        run,
        after: 0,
        change: { kind: 'hint' },
      })
    )
  ).toEqual({ ok: false, reason: 'only the host leads the classroom' });
}

async function expectHostMarksMistake(room: ClassroomRoom, run: string) {
  expect(
    await room.send(
      'host',
      HOST_GRANTS,
      ChangeLesson({
        game: FIRST.id,
        run,
        after: 0,
        change: { kind: 'refused', action: 'g5e6' },
      })
    )
  ).toMatchObject({ ok: true });
  expect(ClassroomBoard.from(room.state())).toMatchObject({
    lesson: 'fork-two-pieces',
    retries: 1,
    refused: true,
    wrongAction: 'g5e6',
    hint: false,
  });
  expect(
    await room.send(
      'host',
      HOST_GRANTS,
      ChangeLesson({
        game: FIRST.id,
        run,
        after: 0,
        change: { kind: 'hint' },
      })
    )
  ).toMatchObject({ ok: true });
  expect(ClassroomBoard.from(room.state())?.hint).toBe(true);
}

async function expectHostDrivesLesson(room: ClassroomRoom, run: string) {
  await expectGuestCannotHint(room, run);
  await expectHostMarksMistake(room, run);
  expect(
    await room.send(
      'host',
      HOST_GRANTS,
      ChangeLesson({
        game: FIRST.id,
        run,
        after: 0,
        change: { kind: 'move', action: 'g5f7' },
      })
    )
  ).toMatchObject({ ok: true });
  expect(ClassroomBoard.from(room.state())).toMatchObject({
    moves: ['g5f7'],
    refused: false,
    wrongAction: null,
  });
}

test('only the host can open, drive, and close the shared classroom; guests are blocked', async () => {
  const room = await openRoom();
  const run = ClassroomBoard.from(room.state())?.run ?? '';
  expect(run).toBeTruthy();
  await expectHostDrivesLesson(room, run);
  await expectStaleMoveAndClose(room, run);
});

async function expectStaleMoveAndClose(
  room: ReturnType<typeof createClassroomRoom>,
  run: string
) {
  expect(
    await room.send(
      'host',
      HOST_GRANTS,
      ChangeLesson({
        game: FIRST.id,
        run,
        after: 0,
        change: { kind: 'move', action: 'f7h8' },
      })
    )
  ).toEqual({ ok: false, reason: 'the classroom has moved on' });
  expect(
    await room.send(
      'host',
      HOST_GRANTS,
      ChooseLesson({ game: FIRST.id, lesson: null, run })
    )
  ).toMatchObject({ ok: true });
  expect(ClassroomBoard.from(room.state())).toBeNull();
  expect(
    await room.send(
      'host',
      HOST_GRANTS,
      ShowGameScreen({ screen: GAME_HOME_SCREEN })
    )
  ).toMatchObject({ ok: true });
  expect(GamesRoomAttr.screen.from(room.state())).toBe(GAME_HOME_SCREEN);
}

test('switching games clears the classroom board', async () => {
  const room = createClassroomRoom();
  await room.send('host', HOST_GRANTS, SelectGame({ game: FIRST.id }));
  await room.send(
    'host',
    HOST_GRANTS,
    ShowGameScreen({ screen: CLASSROOM_SCREEN })
  );
  await room.send(
    'host',
    HOST_GRANTS,
    ChooseLesson({ game: FIRST.id, lesson: 'advance-a-pawn', run: null })
  );
  expect(ClassroomBoard.from(room.state())?.lesson).toBe('advance-a-pawn');
  await room.send('host', HOST_GRANTS, SelectGame({ game: SECOND.id }));
  expect(GamesRoomAttr.selected.from(room.state())).toBe(SECOND.id);
  expect(GamesRoomAttr.screen.from(room.state())).toBe(GAME_HOME_SCREEN);
  expect(ClassroomBoard.from(room.state())).toBeNull();
});

// regression: classroom-stuck-after-host-transfer
test('a new host leads and closes a classroom the previous host opened', async () => {
  const room = await openRoom();
  const run = ClassroomBoard.from(room.state())?.run ?? '';
  expect(
    await room.send(
      'host',
      GUEST_GRANTS,
      ChooseLesson({ game: FIRST.id, lesson: null, run })
    )
  ).toEqual({ ok: false, reason: 'only the host leads the classroom' });
  expect(
    await room.send(
      'guest',
      HOST_GRANTS,
      ChooseLesson({ game: FIRST.id, lesson: 'advance-a-pawn', run })
    )
  ).toMatchObject({ ok: true });
  expect(ClassroomBoard.from(room.state())?.lesson).toBe('advance-a-pawn');
  expect(
    await room.send(
      'guest',
      HOST_GRANTS,
      ShowGameScreen({ screen: GAME_HOME_SCREEN })
    )
  ).toMatchObject({ ok: true });
  expect(GamesRoomAttr.screen.from(room.state())).toBe(GAME_HOME_SCREEN);
});

// regression: space-screen-change-unguarded
test('only the host changes the screen the space shows', async () => {
  const room = createClassroomRoom();
  await room.send('host', HOST_GRANTS, SelectGame({ game: FIRST.id }));
  expect(
    await room.send(
      'guest',
      GUEST_GRANTS,
      ShowGameScreen({ screen: 'puzzles' })
    )
  ).toEqual({
    ok: false,
    reason: 'only the host changes what the space shows',
  });
  expect(GamesRoomAttr.screen.from(room.state())).toBe(GAME_HOME_SCREEN);
  expect(
    await room.send('host', HOST_GRANTS, ShowGameScreen({ screen: 'puzzles' }))
  ).toMatchObject({ ok: true });
  expect(GamesRoomAttr.screen.from(room.state())).toBe('puzzles');
});
