import type { GameSession } from '@libs/game-session-shared-ts/game-session-state';

export type FrameStartReason =
  | { readonly kind: 'open-seats'; readonly count: number }
  | { readonly kind: 'incomplete'; readonly count: number }
  | { readonly kind: 'invitations'; readonly count: number }
  | { readonly kind: 'unready'; readonly count: number };

function countOf(game: GameSession, kind: string): number {
  return game.sides.filter((side) => game[side].kind === kind).length;
}

export function frameStartReason(game: GameSession): FrameStartReason | null {
  if (game.status !== 'configuring') return null;
  const open = countOf(game, 'open');
  if (open > 0) return { kind: 'open-seats', count: open };
  const closed = countOf(game, 'closed');
  if (closed > 0) return { kind: 'incomplete', count: closed };
  const invited = countOf(game, 'invitation');
  if (invited > 0) return { kind: 'invitations', count: invited };
  const unready = game.sides.filter(
    (side) => game[side].kind === 'person' && !game.ready.includes(side)
  ).length;
  if (unready > 0) return { kind: 'unready', count: unready };
  return null;
}
