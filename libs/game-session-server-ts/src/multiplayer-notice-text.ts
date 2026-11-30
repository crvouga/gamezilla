import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import type { MultiplayerNoticeResult } from '@libs/game-matchmaking-shared-ts/multiplayer-notices';
import type {
  GameNoticeText,
  GameSide,
} from '@pkgs/turn-game-shared-ts/game-rules';

type EndedGame = Pick<MultiplayerGame, 'reason' | 'white_ms'> &
  Partial<Pick<MultiplayerGame, 'black_ms' | 'red_ms' | 'blue_ms'>>;

export function flaggedSide(game: EndedGame): GameSide | null {
  if (
    game.reason !== 'timeout' &&
    game.reason !== 'timeout vs insufficient material'
  )
    return null;
  return (
    (['white', 'black', 'red', 'blue'] as const).find(
      (side) => game[`${side}_ms`] === 0
    ) ?? 'black'
  );
}

const REASONS: Readonly<Record<string, string>> = {
  resignation: 'By resignation.',
  'participant withdrew': 'A player left the round.',
  agreement: 'Drawn by agreement.',
  'first move missed': "The first move wasn't made in time.",
  'account deletion': 'An account was deleted.',
};

export function resultReasonText(
  game: EndedGame,
  text: GameNoticeText | undefined
): string | undefined {
  const flagged = flaggedSide(game);
  if (flagged !== null) {
    const side = text?.side(flagged) ?? 'A player';
    return game.reason === 'timeout'
      ? `${side} ran out of time.`
      : (text?.timeoutDraw?.(flagged) ??
          `${side} ran out of time, but the other side cannot win.`);
  }
  return game.reason === null
    ? undefined
    : (REASONS[game.reason] ?? text?.ending(game.reason));
}

export function resultNoticeTitle(
  result: MultiplayerNoticeResult,
  opponent: string
): string {
  if (result === 'won') return `You won your daily game against ${opponent}`;
  if (result === 'lost') return `You lost your daily game against ${opponent}`;
  if (result === 'drawn') return `Your daily game against ${opponent} is drawn`;
  return `Your daily game against ${opponent} was aborted`;
}

export function turnNoticeTitle(opponent: string): string {
  return `It's your turn in your daily game against ${opponent}`;
}

export function turnReminderTitle(opponent: string): string {
  return `You're low on time in your daily game against ${opponent}`;
}

export function turnReminderBody(left: string): string {
  return `${left} left to move.`;
}

const MINUTE_MS = 60_000;
const DAY_MINUTES = 24 * 60;

const count = (n: number, unit: string): string =>
  n === 1 ? `1 ${unit}` : `${String(n)} ${unit}s`;

export function timeLeftText(ms: number): string {
  const minutes = Math.ceil(Math.max(0, ms) / MINUTE_MS);
  if (minutes < 60) return count(minutes, 'minute');
  if (minutes < DAY_MINUTES) {
    const rest = minutes % 60;
    const hours = count(Math.floor(minutes / 60), 'hour');
    return rest === 0 ? hours : `${hours} ${count(rest, 'minute')}`;
  }
  const hours = Math.ceil(minutes / 60);
  const days = count(Math.floor(hours / 24), 'day');
  return hours % 24 === 0 ? days : `${days} ${count(hours % 24, 'hour')}`;
}
