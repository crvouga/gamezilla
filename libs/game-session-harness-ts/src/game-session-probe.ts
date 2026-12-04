import type { GameSessions } from '@libs/game-session-shared-ts/game-session-state';
import { actorUi } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { bringToFront } from '@libs/harness-ts/observations';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { isGameSessionProbe } from './game-session-probe-shape';

export type GameSessionProbe = GameSessions & {
  readonly myId: string;
  readonly members: readonly string[];
  readonly mySide: GameSide | null;
  readonly waiting: boolean;
  readonly privateSetup: {
    readonly arranged: string;
    readonly own: string | null;
  } | null;
  readonly ownHand: string | null;
  readonly ownCommitment: string | null;
  readonly away: Readonly<Record<string, number>>;
  readonly error: string;
  readonly connected: boolean;
  readonly settled: number;
  readonly displayFen: string;
  readonly reviewPly: number;
  readonly live: boolean;
  readonly gates: Readonly<Record<string, boolean>>;
  readonly receipt: {
    readonly request: string;
    readonly reason: string;
    readonly pending: boolean;
  };
};

function parseProbe(raw: string): GameSessionProbe {
  const value: unknown = JSON.parse(raw.replace(/​/g, ''));
  if (!isGameSessionProbe(value))
    throw new Error('game-session-debug has an unexpected probe shape');
  return value;
}

export async function readGameSessionProbe(
  s: ProductHarness,
  actor: string
): Promise<GameSessionProbe | null> {
  const ui = await actorUi(s, actor);
  await bringToFront(s, actor);
  try {
    const raw = await ui.get('game-session-debug').text();
    return raw === null || raw.trim() === '' ? null : parseProbe(raw);
  } catch (cause) {
    if (cause instanceof Error && cause.name === 'ElementNotFoundError')
      return null;
    throw cause;
  }
}

export async function gameSessionView(s: ProductHarness, actor: string) {
  const probe = await readGameSessionProbe(s, actor);
  if (probe === null) throw new Error(`${actor} sees no game session`);
  return probe;
}
