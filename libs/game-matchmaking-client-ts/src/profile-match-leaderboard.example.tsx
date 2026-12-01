import type { JSX } from '@solidjs/web';
import { ProfileMatchLeaderboardView } from './profile-match-leaderboard-view';

const names = (person: string) => person;

export function PopulatedMatchLeaderboard(): JSX.Element {
  return (
    <ProfileMatchLeaderboardView
      state={{
        kind: 'ready',
        notice: null,
        values: {
          games: [
            {
              id: 'game-a',
              name: 'Chess',
              entries: [
                { person: 'mika', rank: 1, wins: 3, games: 5 },
                { person: 'juniper', rank: 2, wins: 2, games: 5 },
              ],
            },
            {
              id: 'game-b',
              name: 'Connect Four',
              entries: [
                { person: 'mika', rank: 1, wins: 3, games: 4 },
                { person: 'avery', rank: 2, wins: 0, games: 4 },
              ],
            },
            {
              id: 'game-c',
              name: 'Battleship',
              entries: [
                { person: 'mika', rank: 1, wins: 1, games: 3 },
                { person: 'sasha', rank: 1, wins: 1, games: 3 },
              ],
            },
          ],
          entries: [
            { person: 'mika', rank: 1, wins: 7, games: 12 },
            { person: 'juniper', rank: 2, wins: 2, games: 5 },
            { person: 'sasha', rank: 3, wins: 1, games: 3 },
            { person: 'avery', rank: 4, wins: 0, games: 4 },
          ],
        },
      }}
      myId="mika"
      name={names}
      onRetry={() => undefined}
    />
  );
}
export function EmptyMatchLeaderboard(): JSX.Element {
  return (
    <ProfileMatchLeaderboardView
      state={{
        kind: 'ready',
        notice: null,
        values: { entries: [], games: [] },
      }}
      myId="mika"
      name={names}
      onRetry={() => undefined}
    />
  );
}
