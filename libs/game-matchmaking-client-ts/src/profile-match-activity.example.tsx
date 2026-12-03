import type { JSX } from '@solidjs/web';
import {
  type MatchActivityState,
  ProfileMatchActivityView,
} from './profile-match-activity-view';

export const POPULATED_ACTIVITY: MatchActivityState = {
  kind: 'ready',
  notice: null,
  values: {
    finished: 12,
    won: 7,
    drawn: 2,
    recent: [
      {
        game: 'Chess',
        motif: 'checkered',
        result: 'won',
        started: '2026-11-30T07:00:00Z',
      },
      {
        game: 'Connect Four',
        motif: 'discs',
        result: 'draw',
        started: '2026-11-29T15:00:00Z',
      },
      {
        game: 'Battleship',
        motif: 'fleet',
        result: 'lost',
        started: '2026-11-28T13:00:00Z',
      },
      {
        game: 'Chess',
        motif: 'checkered',
        result: 'lost',
        started: '2026-11-27T07:00:00Z',
      },
      {
        game: 'Connect Four',
        motif: 'discs',
        result: 'won',
        started: '2026-11-26T13:00:00Z',
      },
    ],
  },
};
export const EMPTY_ACTIVITY: MatchActivityState = {
  kind: 'ready',
  notice: null,
  values: { finished: 0, won: 0, drawn: 0, recent: [] },
};
export const OFFLINE_ACTIVITY: MatchActivityState =
  POPULATED_ACTIVITY.kind === 'ready'
    ? {
        ...POPULATED_ACTIVITY,
        notice: { kind: 'offline', validatedAt: '2026-11-30T07:30:00Z' },
      }
    : POPULATED_ACTIVITY;

export function PopulatedMatchActivity(): JSX.Element {
  return (
    <ProfileMatchActivityView
      state={POPULATED_ACTIVITY}
      onRetry={() => undefined}
    />
  );
}
export function EmptyMatchActivity(): JSX.Element {
  return (
    <ProfileMatchActivityView
      state={EMPTY_ACTIVITY}
      onRetry={() => undefined}
    />
  );
}
