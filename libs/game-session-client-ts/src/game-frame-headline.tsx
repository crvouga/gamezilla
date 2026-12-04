import { t } from '@lingui/core/macro';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { formatOrdinal } from '@pkgs/game-ui-client-ts/game-ordinal';
import type { GameStanding } from '@pkgs/turn-game-shared-ts/game-frame';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { sideNames } from './side-names';

export type FrameHeadline =
  | { readonly kind: 'draw' }
  | { readonly kind: 'you-win' }
  | { readonly kind: 'you-placed'; readonly place: number }
  | { readonly kind: 'you-lost' }
  | { readonly kind: 'won'; readonly winners: readonly GameSide[] };

export function frameHeadline(
  standings: readonly GameStanding[],
  viewer: GameSide | null
): FrameHeadline {
  const winners = standings
    .filter((standing) => standing.place === 1)
    .map((standing) => standing.side);
  if (standings.length > 1 && winners.length === standings.length)
    return { kind: 'draw' };
  const own = standings.find((standing) => standing.side === viewer);
  if (own === undefined) return { kind: 'won', winners };
  if (own.place === 1) return { kind: 'you-win' };
  return standings.length === 2
    ? { kind: 'you-lost' }
    : { kind: 'you-placed', place: own.place };
}

export function frameHeadlineText(
  headline: FrameHeadline,
  nameOf: (side: GameSide) => string,
  locale: string
): string {
  if (headline.kind === 'draw') return t`The game was drawn`;
  if (headline.kind === 'you-win') return t`You won`;
  if (headline.kind === 'you-lost') return t`You lost`;
  if (headline.kind === 'you-placed') {
    const place = formatOrdinal(headline.place, locale);
    return t`You came ${place}`;
  }
  if (headline.winners.length === 1) {
    const name = nameOf(present(headline.winners[0], 'headline.winners[0]'));
    return t`${name} won`;
  }
  const names = sideNames(headline.winners.map(nameOf));
  return t`${names} won`;
}

export type FrameStandingRow = {
  readonly id: GameSide;
  readonly place: number;
  readonly name: string;
  readonly score: string | null;
  readonly you: boolean;
  readonly testId: string;
};

export function frameStandingRows(
  standings: readonly GameStanding[],
  viewer: GameSide | null,
  nameOf: (side: GameSide) => string
): readonly FrameStandingRow[] {
  return [...standings]
    .sort((a, b) => a.place - b.place)
    .map((standing) => ({
      id: standing.side,
      place: standing.place,
      name: nameOf(standing.side),
      score: standing.score,
      you: standing.side === viewer,
      testId: `game-session-standing-${standing.side}`,
    }));
}
