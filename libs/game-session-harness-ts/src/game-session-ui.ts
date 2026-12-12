import type {
  GameSessionChoice,
  GameSessionInput,
} from '@libs/game-session-shared-ts/game-session-choice';
import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { bringToFront, partitioned } from '@libs/harness-ts/observations';
import {
  deviceControlExplanation,
  deviceControlStatus,
} from '@libs/spaces-harness-ts/space-device-control-ui';
import { readGameSessionProbe } from './game-session-probe';
import { harnessGameAt, knownSetupAt } from './harness-game-of';
import { keepsOwnPrivateSetup } from './own-private-setups';
import { dealKnownHandsOnStart } from './room-draws';

export async function gameSessionReference(s: ProductHarness, actor: string) {
  const probe = await readGameSessionProbe(s, actor);
  if (probe === null) throw new Error(`${actor} sees no Game Session screen`);
  return {
    gameId: probe.current?.id ?? null,
    revision: probe.current?.revision ?? 0,
  };
}

const SYNC_WAIT_MS = 2000;

async function awaitOnlineSpace(
  s: ProductHarness,
  actor: string
): Promise<void> {
  const probe = await readGameSessionProbe(s, actor);
  if (probe?.current == null || probe.connected) return;
  if (partitioned(s).some((pair) => pair.split('|').includes(actor))) return;
  const game = harnessGameAt(s, probe.current.fen);
  if (
    game.shared.registration.rules.setup === undefined &&
    game.shared.turnGame?.rules.hands === undefined
  )
    return;
  for (let waited = 0; waited < SYNC_WAIT_MS; waited += 100) {
    await s.session.advanceTime(100);
    await s.harness.drainServerFetch();
    if ((await readGameSessionProbe(s, actor))?.connected === true) return;
  }
}

export async function sendGameSessionChoice(
  s: ProductHarness,
  actor: string,
  choice: GameSessionChoice
): Promise<string> {
  await awaitOnlineSpace(s, actor);
  await dealKnownHandsOnStart(s, actor, choice.operation);
  const ui = await actorUi(s, actor);
  await bringToFront(s, actor);
  const raw = JSON.stringify(choice);
  await ui.get('game-session-command-input').clear();
  await ui.get('game-session-command-input').input(raw);
  await ui.get('game-session-command-send').key('enter');
  return waitGameSessionChoice(s, actor, raw);
}

export async function waitGameSessionChoice(
  s: ProductHarness,
  actor: string,
  raw: string
): Promise<string> {
  const control = await deviceControlStatus(s, actor);
  if (control === 'following' || control === 'offline') {
    const explanation = await deviceControlExplanation(s, actor);
    if (explanation === null)
      throw new Error(`${actor}'s disabled game controls have no explanation`);
    return explanation;
  }
  for (let turn = 0; turn < 1_000; turn += 1) {
    const probe = await readGameSessionProbe(s, actor);
    if(turn===999) console.log("DEBUGGAME",control,raw,JSON.stringify(probe)?.slice(-800));
    if (probe?.receipt.request === raw && !probe.receipt.pending)
      return probe.receipt.reason;
    if (probe?.receipt.request === raw && probe.waiting) return '';
    await s.session.advanceTime(0);
    await s.harness.drainServerFetch();
  }
  throw new Error(
    `${actor}'s game choice was never confirmed at the same instant`
  );
}

export async function withKnownSetup(
  s: ProductHarness,
  actor: string,
  input: GameSessionInput
): Promise<GameSessionInput> {
  if (input.operation !== 'ready' || input.setup !== undefined) return input;
  const probe = await readGameSessionProbe(s, actor);
  if (probe?.current == null || probe.mySide === null) return input;
  const setup = keepsOwnPrivateSetup(s, actor)
    ? probe.privateSetup?.arranged || undefined
    : knownSetupAt(s, probe.current.fen, probe.mySide);
  return setup === undefined ? input : { ...input, setup };
}

export async function chooseGameSession(
  s: ProductHarness,
  actor: string,
  input: GameSessionInput
): Promise<string> {
  return sendGameSessionChoice(s, actor, {
    ...(await withKnownSetup(s, actor, input)),
    ...(await gameSessionReference(s, actor)),
  });
}

export async function configureGameSession(
  s: ProductHarness,
  actor: string,
  input: GameSessionInput
): Promise<void> {
  const reason = await chooseGameSession(s, actor, input);
  if (reason !== '')
    throw new Error(`could not establish ${input.operation}: ${reason}`);
}

export async function waitGameSessionSettled(
  s: ProductHarness,
  actor: string,
  before: number
): Promise<string> {
  for (let turn = 0; turn < 1_000; turn += 1) {
    const probe = await readGameSessionProbe(s, actor);
    if (probe !== null && probe.settled > before) return probe.error;
    if (probe?.waiting === true) return '';
    await s.session.advanceTime(0);
    await s.harness.drainServerFetch();
  }
  throw new Error(`${actor}'s game operation never settled`);
}

export const attemptGameSession = scenarioAction({
  name: 'attemptGameSession',
  act: async (s, actor: string, input: GameSessionInput) => {
    await chooseGameSession(s, actor, input);
  },
});

export const configureGameSessionChoice = scenarioAction({
  name: 'configureGameSessionChoice',
  act: configureGameSession,
});

export const attemptGameSessionChoice = scenarioAction({
  name: 'attemptGameSessionChoice',
  act: async (s, actor: string, choice: GameSessionChoice) => {
    const { gameId, revision } = choice;
    await sendGameSessionChoice(s, actor, {
      ...(await withKnownSetup(s, actor, choice)),
      gameId,
      revision,
    });
  },
});
