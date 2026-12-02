import type { GameSessionFrameModel } from '@libs/game-session-client-ts/use-game-session-screen';
import {
  type GameSession,
  type GameSessionSide,
  newGameSession,
} from '@libs/game-session-shared-ts/game-session-state';
import { ModerationProvider } from '@libs/moderation-client-ts/moderation-context';
import { shippedModerationRules } from '@libs/moderation-shared-ts/moderation-rules';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { SyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-port';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import { TurnGamesProvider } from '@pkgs/turn-game-client-ts/turn-games-context';
import { boardOnly, fixedPlayers } from '@pkgs/turn-game-shared-ts/game-frame';
import type { GamePresentation } from '@pkgs/turn-game-shared-ts/game-presentation';
import type {
  GamePositionRules,
  TurnGames,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import type { JSX } from '@solidjs/web';
import { type Accessor, createSignal, flush } from 'solid-js';

function notUsedByPendingFrame(): never {
  throw new Error('not used by the pending frame fixture');
}

function pendingGame(): GameSession {
  return {
    ...newGameSession({
      id: 'pending-frame',
      creator: 'alice',
      position: 'fixture:4',
    }),
    status: 'active',
    black: { kind: 'local', person: '' },
  };
}

function pendingModel(
  state: Pick<
    GameSessionFrameModel,
    'current' | 'submitting' | 'mySide' | 'connected' | 'waiting' | 'canSubmit'
  >,
  error: Accessor<string>
) {
  return {
    ...state,
    error,
    canPlay: () => true,
    movesWait: () => false,
    myId: () => 'alice',
    sharedAvailable: () => false,
    canCancel: () => false,
    awaySince: () => null,
  };
}

export function pendingFrameModel() {
  const initial = pendingGame();
  const [current, setCurrent] = createSignal(initial);
  const [submitting, setSubmitting] = createSignal(false);
  const [mySide, setMySide] = createSignal<GameSessionSide | null>('white');
  const [error, setError] = createSignal('');
  const [connected, setConnected] = createSignal(true);
  const [waiting, setWaiting] = createSignal(false);
  const [canSubmit, setCanSubmit] = createSignal(true);
  const model = pendingModel(
    {
      current,
      submitting,
      mySide,
      connected,
      waiting,
      canSubmit,
    },
    error
  );
  const setConnection = (
    state: 'online' | 'waiting' | 'offline-local' | 'needed'
  ) => {
    setConnected(state === 'online');
    setWaiting(state === 'waiting');
    setCanSubmit(state !== 'needed');
    flush();
  };
  const submit = async (completion: Promise<void>) => {
    setError('');
    setSubmitting(true);
    flush();
    try {
      await completion;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Refused');
    } finally {
      setSubmitting(false);
      flush();
    }
  };
  return {
    initial,
    model,
    setCurrent: (game: GameSession) => {
      setCurrent(game);
      flush();
    },
    setMySide: (side: GameSessionSide | null) => {
      setMySide(side);
      flush();
    },
    setConnection,
    submit,
  };
}

const engine: SyncEngine = {
  db: {
    connect: notUsedByPendingFrame,
    disconnect: notUsedByPendingFrame,
    query: notUsedByPendingFrame,
    run: notUsedByPendingFrame,
    transaction: notUsedByPendingFrame,
    prepare: notUsedByPendingFrame,
  },
  watch: () => ({
    getSnapshot: () => [],
    getHydrated: () => true,
    subscribe: () => () => undefined,
  }),
  openQuery: notUsedByPendingFrame,
  connect: async () => undefined,
  disconnect: async () => undefined,
  clearLocalData: async () => undefined,
  waitForFirstSync: async () => undefined,
  refreshQueries: async () => undefined,
  subscribeQuery: notUsedByPendingFrame,
  subscribeQueries: notUsedByPendingFrame,
  status: {
    getSnapshot: () => INITIAL_SYNC_STATUS,
    subscribe: () => () => undefined,
  },
  mutationOutcome: notUsedByPendingFrame,
  mutationFeedback: notUsedByPendingFrame,
  listRejections: async () => [],
  unheardRefusals: notUsedByPendingFrame,
  pendingMutationCount: async () => 0,
  wakeUploads: () => undefined,
  notifyLocalMutation: () => undefined,
  ensurePush: () => undefined,
  registerMutationDrain: notUsedByPendingFrame,
};
const pendingPosition: GamePositionRules = {
  id: 'fixture',
  initial: notUsedByPendingFrame,
  recognizes: notUsedByPendingFrame,
};
const rules: TurnGames = {
  games: [],
  forPosition: () => pendingPosition,
  byId: notUsedByPendingFrame,
  turnsForPosition: () => undefined,
  simulation: () => undefined,
  forControl: notUsedByPendingFrame,
  offers: () => false,
  capability: () => undefined,
};
const presentation: GamePresentation<JSX.Element> = {
  id: 'fixture',
  name: () => 'Reference game',
  canFlip: true,
  Board: () => null,
  sideLabel: (side) => side,
  endingDescription: (reason) => reason,
  endingLabel: (reason) => reason,
  frame: {
    drawOffers: true,
    players: fixedPlayers(2),
    options: [],
    seats: {
      look: () => ({ color: 1, mark: 'Pawn' }),
      stat: () => null,
      facts: () => [],
      out: () => false,
    },
    createBoard: boardOnly(() => null),
    turnStatus: (_, viewer) =>
      viewer === 'white' ? 'Your turn.' : 'White to move.',
    result: () => ({ scoreLabel: null, standings: [] }),
  },
};

export function renderPendingFrame(children: () => JSX.Element) {
  return renderWithI18n(() => (
    <ThemeProvider>
      <ModerationProvider rules={shippedModerationRules()}>
        <SyncEngineProvider value={engine}>
          <TurnGamesProvider rules={rules} presentations={[presentation]}>
            {children()}
          </TurnGamesProvider>
        </SyncEngineProvider>
      </ModerationProvider>
    </ThemeProvider>
  ));
}
