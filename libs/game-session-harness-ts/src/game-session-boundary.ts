import {
  DEVICE_ID_KEY,
  SESSION_TOKEN_KEY,
} from '@libs/auth-shared-ts/auth-storage-keys';
import { confirmGameSessionChoice } from '@libs/game-session-client-ts/confirm-game-session-choice';
import type { GameSessionChoice } from '@libs/game-session-shared-ts/game-session-choice';
import { ChangeGameSession } from '@libs/game-session-shared-ts/game-session-commands';
import { ensureActor, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { answerOfRoomCommand } from '@libs/spaces-harness-ts/room-command-probe';
import { roomHistoryDisclosed } from '@libs/spaces-harness-ts/room-history-observation';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import { createTurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { readGameSessionIdentity } from './game-session-identity';

type Reply = { readonly reason: string; readonly disclosed: boolean };
const replies = new WeakMap<ProductHarness, Map<string, Reply>>();

function rememberReply(s: ProductHarness, actor: string, reply: Reply): void {
  let actors = replies.get(s);
  if (actors === undefined) {
    actors = new Map();
    replies.set(s, actors);
  }
  actors.set(actor, reply);
}

async function disconnectedReason(
  timers: Timers,
  clock: Clock,
  choice?: GameSessionChoice
): Promise<string> {
  try {
    await confirmGameSessionChoice(
      {
        room: undefined,
        timers,
        clock,
        mayRunLocally: () => false,
        pending: new Set(),
        rules: createTurnGames([]),
        actor: '',
      },
      choice ?? {
        operation: 'create',
        mode: 'vs-human',
        gameId: null,
        revision: 0,
      }
    );
  } catch (failure) {
    if (!(failure instanceof Error)) throw failure;
    return failure.message;
  }
  throw new Error('A disconnected game choice was unexpectedly confirmed');
}

type ModifiedDevice = Awaited<ReturnType<ProductHarness['harness']['client']>>;

function modifiedRoomNode(s: ProductHarness, env: ModifiedDevice) {
  if (env.room === undefined)
    throw new Error('modified device has no room transport');
  return { ...s.harness.roomNode, createTransport: env.room };
}

type BoundaryNode = ReturnType<typeof modifiedRoomNode>;

type BoundaryAttempt = {
  readonly s: ProductHarness;
  readonly actor: string;
  readonly spaceId: string;
  readonly env: ModifiedDevice;
  readonly node: BoundaryNode;
  readonly identity: string;
  readonly installId: string;
  readonly sessionToken: string | null;
};

async function modifiedInstallId(
  s: ProductHarness,
  actor: string,
  env: ModifiedDevice
): Promise<string> {
  const installId =
    (await s.actors.get(actor)?.deviceId()) ??
    env.secureStorage.getValue(DEVICE_ID_KEY);
  if (installId === null)
    throw new Error('modified device has no install identity');
  return installId;
}

async function sendBoundaryChoice(
  attempt: BoundaryAttempt,
  choice: GameSessionChoice
): Promise<void> {
  const { s, actor, env } = attempt;
  const answer = await answerOfRoomCommand(attempt.node, {
    spaceId: attempt.spaceId,
    identity: attempt.identity,
    installId: attempt.installId,
    sessionToken: attempt.sessionToken,
    payload: ChangeGameSession(choice),
    commandId: env.createId(),
    nowMs: s.harness.clock.now(),
    clock: env.clock,
    timers: env.timers,
  });
  const reason =
    answer.kind === 'committed'
      ? ''
      : 'reason' in answer.error
        ? (answer.error.reason ?? answer.error.type)
        : answer.error.type;
  rememberReply(s, actor, { reason, disclosed: true });
}

async function probeBoundaryDisclosure(
  attempt: BoundaryAttempt
): Promise<void> {
  const { s, actor, env } = attempt;
  const transport = attempt.node.createTransport({
    topic: `space:${attempt.spaceId}`,
    module: 'space',
    identity: attempt.identity,
    installId: attempt.installId,
    clientId: env.createId(),
    apiUrl: '',
    clock: env.clock,
    timers: env.timers,
    random: env.random,
    getSessionToken: () => attempt.sessionToken,
  });
  try {
    const disclosed = await roomHistoryDisclosed(transport, env.timers);
    rememberReply(s, actor, {
      reason: disclosed ? '' : 'not in the space',
      disclosed,
    });
  } finally {
    transport.destroy();
  }
}

async function recordBoundaryFailure(
  attempt: BoundaryAttempt,
  cause: unknown,
  choice: GameSessionChoice | undefined
): Promise<void> {
  const { s, actor, env } = attempt;
  if (
    cause instanceof Error &&
    cause.message === 'harness room: server unreachable'
  ) {
    rememberReply(s, actor, {
      reason: await disconnectedReason(env.timers, env.clock, choice),
      disclosed: false,
    });
    return;
  }
  if (!(cause instanceof Error) || cause.message !== 'not in the space')
    throw cause;
  rememberReply(s, actor, { reason: cause.message, disclosed: false });
}

export const attemptGameSessionBoundary = scenarioAction({
  name: 'attemptGameSessionBoundary',
  act: async (
    s,
    actor: string,
    args: { spaceId: string; choice?: GameSessionChoice }
  ) => {
    await ensureActor(s, actor);
    const env = await s.harness.client(actor);
    const node = modifiedRoomNode(s, env);
    const identity = await readGameSessionIdentity(s, actor);
    const installId = await modifiedInstallId(s, actor, env);
    const device = s.actors.get(actor);
    const sessionToken =
      (device !== undefined ? await device.sessionToken() : null) ??
      env.secureStorage.getValue(SESSION_TOKEN_KEY);
    const attempt: BoundaryAttempt = {
      s,
      actor,
      spaceId: args.spaceId,
      env,
      node,
      identity,
      installId,
      sessionToken,
    };
    try {
      if (args.choice !== undefined) {
        await sendBoundaryChoice(attempt, args.choice);
        return;
      }
      await probeBoundaryDisclosure(attempt);
    } catch (cause) {
      await recordBoundaryFailure(attempt, cause, args.choice);
    }
  },
});

export function readGameSessionBoundary(
  s: ProductHarness,
  actor: string
): Reply | null {
  return replies.get(s)?.get(actor) ?? null;
}
