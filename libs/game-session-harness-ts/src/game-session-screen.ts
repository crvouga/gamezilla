import type { GameSessionInput } from '@libs/game-session-shared-ts/game-session-choice';
import {
  gameSessionActiveParticipant,
  gameSessionTimeLeft,
} from '@libs/game-session-shared-ts/game-session-state';
import type { ProductHarness } from '@libs/harness-ts/harness';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { readGameSessionBoundary } from './game-session-boundary';
import type { GameSessionProbe } from './game-session-probe';
import { readGameSessionProbe } from './game-session-probe';

export type GameSessionAction = GameSessionInput;

export type GameSessionSeatShown = {
  readonly kind: 'person' | 'bot' | 'local' | 'invitation' | 'open' | 'closed';
  readonly person: string;
};

export type GameSessionShown = {
  readonly id: string;
  readonly revision: number;
  readonly status: 'configuring' | 'active' | 'completed' | 'cancelled';
  readonly white: GameSessionSeatShown;
  readonly black: GameSessionSeatShown;
  readonly red: GameSessionSeatShown;
  readonly blue: GameSessionSeatShown;
  readonly sides: readonly GameSide[];
  readonly outcomeReason: string;
  readonly drawAcceptedBy: readonly string[];
  readonly ready: readonly GameSide[];
  readonly turn: GameSide;
  readonly outcome: string;
  readonly moves: readonly { readonly uci: string; readonly san: string }[];
};

export type GameSessionScreen = {
  readonly me: string;
  readonly mySide: GameSide | null;
  readonly current: GameSessionShown | null;
  readonly position: string;
  readonly error: string;
  readonly connected: boolean;
};

function shown(probe: GameSessionProbe): GameSessionScreen {
  const game = probe.current;
  return {
    me: probe.myId,
    mySide: probe.mySide,
    current:
      game === null
        ? null
        : {
            id: game.id,
            revision: game.revision,
            status: game.status,
            white: { kind: game.white.kind, person: game.white.person },
            black: { kind: game.black.kind, person: game.black.person },
            red: { kind: game.red.kind, person: game.red.person },
            blue: { kind: game.blue.kind, person: game.blue.person },
            sides: [...game.sides],
            outcomeReason: game.outcomeReason,
            drawAcceptedBy: [...game.drawAcceptedBy],
            ready: [...game.ready],
            turn: game.turn,
            outcome: game.outcome,
            moves: game.moves.map(({ uci, san }) => ({ uci, san })),
          },
    position: probe.displayFen,
    error: probe.error,
    connected: probe.connected,
  };
}

export async function readGameSessionScreen(
  s: ProductHarness,
  actor: string
): Promise<GameSessionScreen | null> {
  const probe = await readGameSessionProbe(s, actor);
  return probe === null ? null : shown(probe);
}

export async function readGameSessionRefusal(
  s: ProductHarness,
  actor: string
): Promise<string | null> {
  return (
    (await readGameSessionProbe(s, actor))?.error ??
    readGameSessionBoundary(s, actor)?.reason ??
    null
  );
}

export async function inActiveGameSession(
  s: ProductHarness,
  actor: string
): Promise<boolean> {
  const probe = await readGameSessionProbe(s, actor);
  return probe !== null && gameSessionActiveParticipant(probe, probe.myId);
}

export async function gameSessionTimeLeftMs(
  s: ProductHarness,
  actor: string
): Promise<number> {
  const game = (await readGameSessionProbe(s, actor))?.current;
  if (game === null || game === undefined)
    throw new Error(`${actor} sees no Game Session`);
  return gameSessionTimeLeft(game, game.turn, s.harness.clock.now());
}
