import { expect, test } from 'bun:test';
import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import {
  ChangeLesson,
  ChooseLesson,
  CLASSROOM_SCREEN,
  ClassroomBoard,
  ClassroomHost,
  classroomCommands,
  classroomEvents,
} from '@libs/spaces-shared-ts/classroom';
import {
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

const CHESS = {
  id: 'chess',
  commandRouters: [],
  eventRouters: [],
  recoverEffects: () => [],
};
const PONG = {
  id: 'pong',
  commandRouters: [],
  eventRouters: [],
  recoverEffects: () => [],
};
const GAMES = [CHESS, PONG] as const;

function createClassroomRoom() {
  const gamesCmd = createGamesCommandRouter(GAMES);
  const gamesEvt = createGamesEventReducer();
  const classroomCmd = classroomCommands(GamesRoomAttr.selected.from);
  const commands = createComposedMessageRouter<
    RoomState,
    {
      identity: string;
      ts: number;
      commandId: string;
      random: () => number;
      authority: boolean;
    },
    HandleResult
  >([classroomCmd, { namespace: gamesCmdNs, router: gamesCmd }]);
  const events = createComposedMessageRouter<RoomState, void, RoomState>([
    classroomEvents,
    { namespace: gamesEvtNs, router: gamesEvt },
  ]);
  const authorize = createSpaceRoomAuthorizer(GAMES);
  let state: RoomState = {};
  let seq = 0;

  async function send(
    identity: string,
    grants: readonly string[],
    msg: Parameters<typeof commands.dispatch>[2]
  ) {
    seq += 1;
    const verdict = await authorize(
      identity,
      'space:room-1',
      { id: `cmd-${seq}`, ts: seq * 1000, payload: msg },
      grants
    );
    if (!verdict.ok) return { ok: false as const, reason: verdict.reason };
    const result = commands.dispatch(
      state,
      {
        identity,
        ts: seq * 1000,
        commandId: `cmd-${seq}`,
        random: () => 0.5,
        authority: true,
      },
      msg,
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
    for (const event of result.events) {
      state = events.dispatch(state, undefined, event, () => state);
    }
    return { ok: true as const, commandId: `cmd-${seq}` };
  }

  return {
    send,
    state: () => state,
  };
}

const HOST_GRANTS = [PERMISSION.spacesLeave, PERMISSION.spacesSelectGame];
const GUEST_GRANTS = [PERMISSION.spacesLeave];

async function openRoom() {
  const room = createClassroomRoom();
  expect(
    await room.send('host', HOST_GRANTS, SelectGame({ game: 'chess' }))
  ).toMatchObject({ ok: true });

  // Guest cannot open classroom
  expect(
    await room.send(
      'guest',
      GUEST_GRANTS,
      ShowGameScreen({ screen: CLASSROOM_SCREEN })
    )
  ).toEqual({ ok: false, reason: 'only the host leads the classroom' });

  // Host opens classroom -> ClassroomHost becomes 'host', board starts at syllabus (null)
  expect(
    await room.send(
      'host',
      HOST_GRANTS,
      ShowGameScreen({ screen: CLASSROOM_SCREEN })
    )
  ).toMatchObject({ ok: true });
  expect(GamesRoomAttr.screen.from(room.state())).toBe(CLASSROOM_SCREEN);
  expect(ClassroomHost.from(room.state())).toBe('host');
  expect(ClassroomBoard.from(room.state())).toBeNull();

  // Guest cannot choose a lesson or kick the host off the classroom screen
  expect(
    await room.send(
      'guest',
      GUEST_GRANTS,
      ChooseLesson({ game: 'chess', lesson: 'advance-a-pawn', run: null })
    )
  ).toEqual({ ok: false, reason: 'only the host leads the classroom' });
  expect(
    await room.send(
      'guest',
      GUEST_GRANTS,
      ShowGameScreen({ screen: GAME_HOME_SCREEN })
    )
  ).toEqual({ ok: false, reason: 'the host leads the classroom' });

  // Host chooses a lesson, focuses, makes a wrong move, reveals hint, then plays the right move
  const chosen = await room.send(
    'host',
    HOST_GRANTS,
    ChooseLesson({ game: 'chess', lesson: 'fork-two-pieces', run: null })
  );
  expect(chosen.ok).toBe(true);
  return room;
}

test('only the host can open, drive, and close the shared classroom; guests are blocked', async () => {
  const room = await openRoom();
  const run = ClassroomBoard.from(room.state())?.run ?? '';
  expect(run).toBeTruthy();

  // Guest cannot change the lesson even with matching run
  expect(
    await room.send(
      'guest',
      GUEST_GRANTS,
      ChangeLesson({
        game: 'chess',
        run,
        after: 0,
        change: { kind: 'hint' },
      })
    )
  ).toEqual({ ok: false, reason: 'only the host leads the classroom' });

  expect(
    await room.send(
      'host',
      HOST_GRANTS,
      ChangeLesson({
        game: 'chess',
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
        game: 'chess',
        run,
        after: 0,
        change: { kind: 'hint' },
      })
    )
  ).toMatchObject({ ok: true });
  expect(ClassroomBoard.from(room.state())?.hint).toBe(true);

  expect(
    await room.send(
      'host',
      HOST_GRANTS,
      ChangeLesson({
        game: 'chess',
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

  await expectStaleMoveAndClose(room, run);
});

async function expectStaleMoveAndClose(
  room: ReturnType<typeof createClassroomRoom>,
  run: string
) {
  // Stale move count rejected
  expect(
    await room.send(
      'host',
      HOST_GRANTS,
      ChangeLesson({
        game: 'chess',
        run,
        after: 0,
        change: { kind: 'move', action: 'f7h8' },
      })
    )
  ).toEqual({ ok: false, reason: 'the classroom has moved on' });

  // Host returns to syllabus, then leaves classroom
  expect(
    await room.send(
      'host',
      HOST_GRANTS,
      ChooseLesson({ game: 'chess', lesson: null, run })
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
  expect(ClassroomHost.from(room.state())).toBeNull();
}

test('switching games clears classroom host and board state', async () => {
  const room = createClassroomRoom();
  await room.send('host', HOST_GRANTS, SelectGame({ game: 'chess' }));
  await room.send(
    'host',
    HOST_GRANTS,
    ShowGameScreen({ screen: CLASSROOM_SCREEN })
  );
  await room.send(
    'host',
    HOST_GRANTS,
    ChooseLesson({ game: 'chess', lesson: 'advance-a-pawn', run: null })
  );
  expect(ClassroomHost.from(room.state())).toBe('host');
  expect(ClassroomBoard.from(room.state())?.lesson).toBe('advance-a-pawn');

  await room.send('host', HOST_GRANTS, SelectGame({ game: 'pong' }));
  expect(GamesRoomAttr.selected.from(room.state())).toBe('pong');
  expect(GamesRoomAttr.screen.from(room.state())).toBe(GAME_HOME_SCREEN);
  expect(ClassroomHost.from(room.state())).toBeNull();
  expect(ClassroomBoard.from(room.state())).toBeNull();
});
