import type { HarnessGame } from '@libs/game-session-harness-ts/harness-game';
import {
  isSimulationHarnessGame,
  isTurnHarnessGame,
} from '@libs/game-session-harness-ts/harness-game';
import type { GameSessionInput } from '@libs/game-session-shared-ts/game-session-choice';
import { EndLocalGameSessionOnTime } from '@libs/game-session-shared-ts/game-session-commands';
import { GameSessionsAttr } from '@libs/game-session-shared-ts/game-session-state';
import {
  capabilityOf,
  spacePresenceOf,
} from '@libs/permissions-shared-ts/people';
import {
  OperationRefused,
  type ServerCase,
  type ServerOperation,
} from '@libs/permissions-shared-ts/server';
import {
  memberIdOf,
  SPACE_ID,
  seedPlaceInSpace,
} from '@libs/spaces-harness-ts/space-decision-world';
import { spaceUserEntityId } from '@libs/spaces-shared-ts/participation-ids';
import { ApplySpaceMembership } from '@libs/spaces-shared-ts/space-service-command';
import sql from '@pkgs/sql-root-shared-ts/sql';
import {
  type BotDifficulty,
  GAME_SIDES,
  type GameSide,
  gameSides,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { present } from '../present-value';
import {
  choice,
  createDecisionRoom,
  decisionClientId,
  decisionConnection,
  type RoomWorld,
  sendDecisionMessage,
  settleDecisionConnection,
  watchDecisionRoom,
} from './game-session-decision-room';
import { performSimulationControlDecision } from './game-session-decision-simulation';

const PEER = 'another-participant';
const RUN_ON_DEVICE = 'run a game session on their device';

function readyFor(w: RoomWorld, side: GameSide): GameSessionInput {
  const setup = isTurnHarnessGame(w.game)
    ? w.game.fixtures.setups?.[side]
    : undefined;
  return { operation: 'ready', ...(setup === undefined ? {} : { setup }) };
}

function peerForSide(side: GameSide) {
  return side === 'black' ? PEER : `${PEER}-${side}`;
}

async function fillExtraSides(w: RoomWorld) {
  for (const side of gameSides(w.game.shared.registration.rules).slice(2)) {
    const person = peerForSide(side);
    await w.node.services.send(
      `space:${SPACE_ID}`,
      w.nextId(),
      ApplySpaceMembership({ memberId: person, change: 'joined' })
    );
    await choice(w, person, { operation: 'claim', side });
    await choice(w, person, readyFor(w, side));
  }
}
async function joinMember(w: RoomWorld, memberId: string): Promise<void> {
  await w.node.services.send(
    `space:${SPACE_ID}`,
    w.nextId(),
    ApplySpaceMembership({ memberId, change: 'joined' })
  );
}

async function joinParticipants(w: RoomWorld, actor: string): Promise<void> {
  await joinMember(w, w.host);
  await joinMember(w, PEER);
  if (spacePresenceOf(w.c.input) === 'guest') await joinMember(w, actor);
}

function botSetupRequested(w: RoomWorld, capability: string): boolean {
  return (
    capability === 'configure a game session bot' ||
    (capability === 'configure a game session' && !isTurnHarnessGame(w.game))
  );
}

async function claimAndReadyPeerSides(w: RoomWorld): Promise<void> {
  await choice(w, PEER, { operation: 'claim', side: 'black' });
  await choice(w, PEER, readyFor(w, 'black'));
  await fillExtraSides(w);
}

async function readyWhiteHost(w: RoomWorld): Promise<void> {
  await choice(w, w.host, readyFor(w, 'white'));
}

async function playOpponents(w: RoomWorld, actor: string): Promise<void> {
  const guest = spacePresenceOf(w.c.input) === 'guest';
  if (guest) {
    await choice(w, w.host, { operation: 'open', side: 'white' });
    await choice(w, actor, { operation: 'claim', side: 'white' });
  }
  await choice(w, PEER, { operation: 'claim', side: 'black' });
  await fillExtraSides(w);
  await choice(w, PEER, readyFor(w, 'black'));
  await choice(w, guest ? actor : w.host, readyFor(w, 'white'));
  await choice(w, w.host, { operation: 'start' });
}

async function prepare(w: RoomWorld, capability: string): Promise<void> {
  const actor = memberIdOf(w.c);
  await joinParticipants(w, actor);
  if (capability === 'create a game session') return;
  await choice(w, w.host, {
    operation: 'create',
    mode: botSetupRequested(w, capability) ? 'vs-bot' : 'vs-human',
    game: w.game.shared.id,
  });
  if (capability === 'join a game session' && actor === w.host)
    await choice(w, w.host, { operation: 'release', side: 'white' });
  if (capability === 'start a game session') {
    await claimAndReadyPeerSides(w);
    await readyWhiteHost(w);
    return;
  }
  if (capability !== 'play a game session') return;
  await playOpponents(w, actor);
}

function botDifficultiesOf(game: HarnessGame): readonly BotDifficulty[] {
  const capabilities = isTurnHarnessGame(game)
    ? game.shared.turnGame.capabilities
    : game.shared.capabilities;
  return capabilities['vs-bot']?.bots.difficulties ?? [];
}

function offers(game: HarnessGame, capability: string): boolean {
  if (capability === RUN_ON_DEVICE)
    return game.shared.registration.rules.setup === undefined;
  return (
    capability !== 'configure a game session bot' ||
    botDifficultiesOf(game).length > 0
  );
}

async function runOnDevice(w: RoomWorld, actor: string): Promise<void> {
  await settleDecisionConnection(w, actor);
  const state = w.node.inspect(`space:${SPACE_ID}`)?.committedState;
  const game =
    state === undefined ? null : GameSessionsAttr.from(state).current;
  await sendDecisionMessage(
    w,
    actor,
    EndLocalGameSessionOnTime({
      gameId: present(game?.id, 'game?.id'),
      ply: 0,
      side: 'white',
      at: w.c.nowMs,
    })
  );
}

type InputBuilder = (game: HarnessGame) => GameSessionInput | null;

const INPUT_BUILDERS = new Map<string, InputBuilder>([
  [
    'create a game session',
    (game) => ({ operation: 'create', mode: 'vs-human', game: game.shared.id }),
  ],
  [
    'configure a game session',
    (game) =>
      isTurnHarnessGame(game)
        ? { operation: 'clock', minutes: 5, increment: 2 }
        : { operation: 'difficulty', side: 'black', difficulty: 'easy' },
  ],
  [
    'invite a game session participant',
    () => ({ operation: 'invite', side: 'black', person: PEER }),
  ],
  [
    'configure a game session bot',
    (game) => ({
      operation: 'difficulty',
      side: 'black',
      difficulty: present(
        botDifficultiesOf(game)[0],
        'botDifficultiesOf(game)[0]'
      ),
    }),
  ],
  ['start a game session', () => ({ operation: 'start' })],
  ['cancel a game session', () => ({ operation: 'cancel' })],
  ['join a game session', () => ({ operation: 'claim', side: 'black' })],
  ['play a game session', (game) => firstMoveInput(game)],
  ['watch a game session', () => null],
  [RUN_ON_DEVICE, () => null],
]);

function firstMoveInput(game: HarnessGame): GameSessionInput | null {
  if (!isTurnHarnessGame(game)) return null;
  const move = game.fixtures.firstSideVictory[0];
  if (move === undefined) throw new Error(`${game.label} has no first move`);
  return { operation: 'move', uci: move, ply: 0 };
}

function inputFor(
  game: HarnessGame,
  capability: string
): GameSessionInput | null {
  const build = INPUT_BUILDERS.get(capability);
  if (build === undefined) throw new Error(`no operation for ${capability}`);
  return build(game);
}

export async function seedGameSessionDecision(c: ServerCase): Promise<void> {
  await seedPlaceInSpace(c);
  const at = new Date(c.nowMs).toISOString();
  for (const side of GAME_SIDES.slice(1)) {
    const person = peerForSide(side);
    await c.db.run(
      sql`INSERT INTO spaces_users (id, space_id, user_id, created_at, updated_at, joined, participation_revision) VALUES (${spaceUserEntityId(SPACE_ID, person)}, ${SPACE_ID}, ${person}, ${at}, ${at}, ${true}, ${0})`
    );
  }
}
async function performFor(game: HarnessGame, c: ServerCase): Promise<void> {
  if (isTurnHarnessGame(game)) await game.shared.turnGame.rules.prepare?.();
  const w = createDecisionRoom(game, c);
  try {
    await decisionConnection(w, w.host).connect();
    const capability = capabilityOf(c.input);
    await prepare(w, capability);
    if (capability === 'play a game session' && isSimulationHarnessGame(game)) {
      await performSimulationControlDecision({
        game,
        node: w.node,
        clock: w.clock,
        timers: w.timers,
        nextId: w.nextId,
        host: w.host,
        peer: PEER,
        topic: `space:${SPACE_ID}`,
        actor: memberIdOf(c),
        deviceOf: (identity) => ({
          clientId: decisionClientId(identity),
          transport: decisionConnection(w, identity),
        }),
      });
      return;
    }
    if (capability === RUN_ON_DEVICE) {
      await runOnDevice(w, memberIdOf(c));
      return;
    }
    const input = inputFor(game, capability);
    if (input !== null) await choice(w, memberIdOf(c), input);
    else await watchDecisionRoom(w);
  } finally {
    for (const transport of w.connections.values()) transport.destroy();
    w.node.dispose();
  }
}

type GamePerformer = (game: HarnessGame, c: ServerCase) => Promise<void>;

async function answerOf(
  game: HarnessGame,
  c: ServerCase,
  perform: GamePerformer
): Promise<{ game: HarnessGame; refusal: OperationRefused | null }> {
  try {
    await perform(game, c);
    return { game, refusal: null };
  } catch (cause) {
    if (!(cause instanceof OperationRefused)) throw cause;
    return { game, refusal: cause };
  }
}

function sameAnswerForEveryGame(
  games: readonly HarnessGame[],
  perform: GamePerformer
): ServerOperation {
  return async (c) => {
    const capability = capabilityOf(c.input);
    const answers = [];
    for (const game of games.filter((each) => offers(each, capability)))
      answers.push(await answerOf(game, c, perform));
    const [first, ...others] = answers;
    if (first === undefined) throw new Error('No game offers game sessions');
    for (const other of others)
      if (other.refusal?.message !== first.refusal?.message)
        throw new Error(
          `${first.game.label} answers "${first.refusal?.message ?? 'yes'}" but ${other.game.label} answers "${other.refusal?.message ?? 'yes'}" to ${capability}`
        );
    if (first.refusal !== null) throw first.refusal;
  };
}

export function performGameSessionDecision(
  games: readonly HarnessGame[]
): ServerOperation {
  return sameAnswerForEveryGame(games, performFor);
}

async function callOffAsParticipant(
  game: HarnessGame,
  c: ServerCase
): Promise<void> {
  if (isTurnHarnessGame(game)) await game.shared.turnGame.rules.prepare?.();
  const w = createDecisionRoom(game, c);
  try {
    await decisionConnection(w, w.host).connect();
    const actor = memberIdOf(c);
    await joinParticipants(w, actor);
    await choice(w, w.host, {
      operation: 'create',
      mode: 'vs-human',
      game: w.game.shared.id,
    });
    await choice(w, actor, { operation: 'claim', side: 'black' });
    await fillExtraSides(w);
    await choice(w, actor, readyFor(w, 'black'));
    await readyWhiteHost(w);
    await choice(w, w.host, { operation: 'start' });
    await choice(w, actor, { operation: 'cancel' });
  } finally {
    for (const transport of w.connections.values()) transport.destroy();
    w.node.dispose();
  }
}

export function performParticipantCallOff(
  games: readonly HarnessGame[]
): ServerOperation {
  return sameAnswerForEveryGame(games, callOffAsParticipant);
}
