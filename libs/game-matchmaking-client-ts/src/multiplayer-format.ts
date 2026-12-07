import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import {
  gameSides,
  type TurnGames,
} from '@pkgs/turn-game-shared-ts/game-rules';

const TENTHS_THRESHOLD_MS = 10_000;

export function clockLabel(ms: number): string {
  const seconds = Math.ceil(Math.max(0, ms) / 1000);
  return `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`;
}

export function liveClockLabel(ms: number): string {
  const left = Math.max(0, ms);
  if (left > 0 && left < TENTHS_THRESHOLD_MS) {
    const tenths = Math.ceil(left / 100);
    const whole = Math.floor(tenths / 10);
    const frac = tenths % 10;
    return `0:${String(whole).padStart(2, '0')}.${String(frac)}`;
  }
  return clockLabel(left);
}

export function liveClockStepMs(ms: number): number {
  const left = Math.max(1, ms);
  if (left <= TENTHS_THRESHOLD_MS) return ((left - 1) % 100) + 1;
  return ((left - 1) % 1000) + 1;
}

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export type DailyClockParts =
  | { readonly unit: 'days'; readonly days: number; readonly hours: number }
  | { readonly unit: 'hours'; readonly hours: number; readonly minutes: number }
  | { readonly unit: 'seconds'; readonly ms: number };

export function dailyClockParts(ms: number): DailyClockParts {
  const left = Math.max(0, ms);
  const minutes = Math.ceil(left / MINUTE_MS);
  if (minutes >= DAY_MS / MINUTE_MS) {
    const hours = Math.ceil(left / HOUR_MS);
    return { unit: 'days', days: Math.floor(hours / 24), hours: hours % 24 };
  }
  if (minutes >= 60)
    return {
      unit: 'hours',
      hours: Math.floor(minutes / 60),
      minutes: minutes % 60,
    };
  return { unit: 'seconds', ms: left };
}

export function dailyClockStepMs(ms: number): number {
  const parts = dailyClockParts(ms);
  const unit =
    parts.unit === 'days' ? HOUR_MS : parts.unit === 'hours' ? MINUTE_MS : 1000;
  return ((Math.max(1, ms) - 1) % unit) + 1;
}

export type MultiplayerMove = {
  readonly action?: string | undefined;
  readonly ply: number;
  readonly san: string;
  readonly numbering: string;
  readonly name: string;
  readonly before: string;
  readonly after: string;
};

export function multiplayerMoves(
  game: Pick<MultiplayerGame, 'fen' | 'pgn'>,
  rules: TurnGames
): readonly MultiplayerMove[] {
  const gameRules = rules.forPosition(game.fen);
  const seats = gameSides(gameRules).length;
  const turns = rules.turnsForPosition(game.fen);
  return (turns?.moves(game.fen, game.pgn, []) ?? []).map((move, index) => {
    const round = Math.floor(index / seats) + 1;
    const seat = index % seats;
    const ordinal =
      seats === 2
        ? `${round}${seat === 0 ? '.' : '...'}`
        : `${round}.${seat + 1}.`;
    return {
      action: move.action,
      ply: index + 1,
      san: move.label,
      numbering: seats === 2 && seat !== 0 ? '' : ordinal,
      name: `${ordinal} ${move.label}`,
      before: move.before,
      after: move.after,
    };
  });
}

export function positionAfter(
  moves: readonly MultiplayerMove[],
  ply: number
): string | null {
  if (ply === 0) return moves[0]?.before ?? null;
  return moves[ply - 1]?.after ?? null;
}

export function moveListText(
  game: Pick<MultiplayerGame, 'fen' | 'pgn'>,
  rules: TurnGames
): string {
  return multiplayerMoves(game, rules)
    .map((move) =>
      move.numbering === '' ? move.san : `${move.numbering} ${move.san}`
    )
    .join(' ');
}
