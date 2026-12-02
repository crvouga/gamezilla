import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import { ModerationProvider } from '@libs/moderation-client-ts/moderation-context';
import { shippedModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import type { Sql } from '@pkgs/sql-root-shared-ts/sql';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import { TurnGamesProvider } from '@pkgs/turn-game-client-ts/turn-games-context';
import {
  boardOnly,
  fixedPlayers,
  type GameFrame,
} from '@pkgs/turn-game-shared-ts/game-frame';
import type { GamePresentation } from '@pkgs/turn-game-shared-ts/game-presentation';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import type { JSX } from '@solidjs/web';
import { fakeSyncEngine } from './fake-sync-engine';
import { fixtureTurnGames } from './fixture-turn-games';

export const MATCH: MultiplayerGame = {
  id: 'match',
  white_id: 'alice',
  black_id: 'bob',
  fen: 'fixture:live',
  pgn: '',
  revision: 2,
  turn: 'alice',
  outcome: 'ongoing',
  reason: null,
  time_control: null,
  white_ms: null,
  black_ms: null,
  clock_at_ms: null,
  paused_at_ms: null,
  draw_offer_by: null,
  rematch_offer_by: null,
  rematch_of: null,
  white_rating: null,
  black_rating: null,
  white_rating_diff: null,
  black_rating_diff: null,
  setup_ready: null,
};

export const VIEWER = {
  myId: 'alice',
  participant: true,
  opponentName: 'Bob',
  opponentRating: '1500',
};

type Profiles = Readonly<Record<string, string | null | undefined>>;

const engine = (profiles: Profiles) =>
  Object.assign(
    fakeSyncEngine({
      subscribeQuery: () => ({
        unsubscribe: () => undefined,
        waitForFirstSync: async () => undefined,
      }),
      status: {
        getSnapshot: () => INITIAL_SYNC_STATUS,
        subscribe: () => () => undefined,
      },
    }),
    {
      watch: (query: Sql<Record<string, unknown>>) => ({
        getSnapshot: () => {
          const id = query.values[0];
          const username = typeof id === 'string' ? profiles[id] : undefined;
          if (username === undefined) return [];
          return [
            {
              id,
              username: username ?? '',
              deleted_at: username === null ? '2026-11-26T21:44:20Z' : null,
            },
          ];
        },
        getHydrated: () => true,
        subscribe: () => () => undefined,
      }),
    }
  );

export function frameFixture(
  overrides: Partial<GameFrame<JSX.Element>> = {},
  seats: Partial<GameFrame<JSX.Element>['seats']> = {}
): GameFrame<JSX.Element> {
  return {
    drawOffers: true,
    players: fixedPlayers(2),
    options: [],
    seats: {
      look: () => ({ color: 1, mark: 'Pawn' }),
      stat: () => null,
      facts: () => [],
      out: () => false,
      ...seats,
    },
    createBoard: boardOnly(() => null),
    turnStatus: () => null,
    result: () => ({ scoreLabel: null, standings: [] }),
    ...overrides,
  };
}

export function presentationOf(
  frame: GameFrame<JSX.Element>
): GamePresentation<JSX.Element> {
  return {
    id: 'fixture',
    name: () => 'Fleet',
    canFlip: true,
    Board: () => null,
    sideLabel: (side) => side,
    frame,
    endingDescription: (reason) => reason,
    endingLabel: (reason) => reason,
  };
}

export function renderMatchFrame(
  frame: GameFrame<JSX.Element>,
  children: () => JSX.Element,
  profiles: Profiles = {}
) {
  const presentation = presentationOf(frame);
  const rules = fixtureTurnGames();
  return renderWithI18n(() => (
    <ThemeProvider>
      <ModerationProvider rules={shippedModerationRules()}>
        <SyncEngineProvider value={engine(profiles)}>
          <TurnGamesProvider rules={rules} presentations={[presentation]}>
            {children()}
          </TurnGamesProvider>
        </SyncEngineProvider>
      </ModerationProvider>
    </ThemeProvider>
  ));
}
