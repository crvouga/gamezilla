import { describe, expect, test } from 'bun:test';
import {
  createFaultController,
  type Fault,
  faulty,
} from '@pkgs/matchmaking-formal-harness-ts/fault-client';
import {
  ENGINES,
  joinInput,
  type Lobby,
  openLobby,
} from '@pkgs/matchmaking-formal-harness-ts/lobby';
import {
  gameRows,
  matchedRows,
  recordGame,
  truthy,
  waitingRows,
} from '@pkgs/matchmaking-formal-harness-ts/lobby-rows';
import type { MatchmakingHarnessBackend } from '@pkgs/matchmaking-root-harness-ts/api';

type Controller = ReturnType<typeof createFaultController>;

async function lobbyWithTwoWaiting(
  backend: MatchmakingHarnessBackend
): Promise<{ readonly lobby: Lobby; readonly controller: Controller }> {
  const controller = createFaultController();
  const lobby = await openLobby(backend, {
    replicas: 1,
    wrap: faulty(controller),
    onFormed: recordGame,
  });
  const [replica] = lobby.replicas;
  if (replica === undefined) throw new Error('no replica');
  await replica.join(joinInput('alice', 'a1'));
  await replica.join(joinInput('bob', 'b1'));
  return { lobby, controller };
}

async function tickOnce(lobby: Lobby): Promise<void> {
  const [replica] = lobby.replicas;
  if (replica === undefined) throw new Error('no replica');
  await replica.tick();
}

type Snapshot = {
  readonly matched: number;
  readonly liveWaiting: number;
  readonly games: number;
};

async function snapshot(lobby: Lobby): Promise<Snapshot> {
  const waiting = await waitingRows(lobby.store);
  return {
    matched: (await matchedRows(lobby.store)).length,
    liveWaiting: waiting.filter((row) => truthy(row.live)).length,
    games: (await gameRows(lobby.store)).length,
  };
}

const NOTHING: Snapshot = { matched: 0, liveWaiting: 2, games: 0 };
const WHOLE: Snapshot = { matched: 2, liveWaiting: 0, games: 1 };

async function statementsInCleanTick(
  backend: MatchmakingHarnessBackend
): Promise<number> {
  const { lobby, controller } = await lobbyWithTwoWaiting(backend);
  try {
    controller.arm({ kind: 'none' });
    await tickOnce(lobby);
    expect(await snapshot(lobby)).toEqual(WHOLE);
    return controller.statements.length;
  } finally {
    await lobby.close();
  }
}

async function crashThenRedeliver(
  backend: MatchmakingHarnessBackend,
  fault: Fault
): Promise<{ readonly afterCrash: Snapshot; readonly afterRetry: Snapshot }> {
  const { lobby, controller } = await lobbyWithTwoWaiting(backend);
  try {
    controller.arm(fault);
    await tickOnce(lobby).catch(() => undefined);
    controller.disarm();
    const afterCrash = await snapshot(lobby);
    await tickOnce(lobby);
    return { afterCrash, afterRetry: await snapshot(lobby) };
  } finally {
    await lobby.close();
  }
}

describe('a crash at any statement of a match pass never leaves a half-created match', () => {
  for (const backend of ENGINES) {
    test(`${backend}: every statement, then the redelivered tick finishes the match once`, async () => {
      const total = await statementsInCleanTick(backend);
      expect(total).toBeGreaterThan(6);
      const faults: Fault[] = [{ kind: 'ambiguous-commit' }];
      for (let at = 1; at <= total; at += 1) {
        faults.push({ kind: 'fail', at }, { kind: 'lose-connection', at });
      }
      for (const fault of faults) {
        const { afterCrash, afterRetry } = await crashThenRedeliver(
          backend,
          fault
        );
        expect({ fault, whole: [NOTHING, WHOLE] }).toEqual({
          fault,
          whole: expect.arrayContaining([afterCrash]),
        });
        expect({ fault, afterRetry }).toEqual({ fault, afterRetry: WHOLE });
      }
    }, 240_000);
  }
});
