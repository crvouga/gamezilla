import { gameSessionPlace } from '@libs/game-session-harness-ts/game-session-places';
import { gameSessionStartOffered } from '@libs/game-session-harness-ts/game-session-reads';
import { readGameSessionScreen } from '@libs/game-session-harness-ts/game-session-screen';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { pongControlledPaddles } from './pong-controls-view';
import { PONG_BOARD } from './pong-view';

export type PongLocalStage = 'ready' | 'playing' | 'finished';
export type PongLocalOpponent = 'person' | 'bot';

type LiveScreen = Awaited<ReturnType<typeof readGameSessionScreen>>;
type LiveCurrent = NonNullable<NonNullable<LiveScreen>['current']>;
type LiveStatus = LiveCurrent['status'];

async function localStageOf(
  s: ProductHarness,
  actor: string,
  current: LiveCurrent | null | undefined
): Promise<'playing' | 'finished' | 'ready' | 'none' | LiveStatus> {
  const status = current?.status;
  if (status === 'active') return 'playing';
  if (status === 'completed') return 'finished';
  if (status === 'configuring' && (await gameSessionStartOffered(s, actor)))
    return 'ready';
  return status ?? 'none';
}

function localOpponentOf(current: LiveCurrent | null | undefined) {
  const kind = current?.black.kind;
  if (kind === 'local') return 'person';
  if (kind === 'person') return 'remote';
  return kind ?? '';
}

export async function pongLocalView(s: ProductHarness, actor = 'alice') {
  const screen = await readGameSessionScreen(s, actor);
  const current = screen?.current;
  const stage = await localStageOf(s, actor, current);
  const place = await gameSessionPlace(s, actor);
  return {
    localStage: stage,
    localOpponent: localOpponentOf(current),
    gameShown: current != null && place !== null && place !== 'home',
    controlledPaddles: await pongControlledPaddles(s, actor, PONG_BOARD),
  };
}
