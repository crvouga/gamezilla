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

type PendingConnection = 'online' | 'waiting' | 'offline-local' | 'needed';

function pendingGame(): GameSession {
  const game = newGameSession({
    id: 'pending-frame',
    creator: 'alice',
    position: 'fixture:4',
  });
  return {
    ...game,
    status: 'active',
    black: { kind: 'local', person: '' },
  };
}

function pendingSignals(initial: GameSession) {
  const [current, setCurrent] = createSignal(initial);
  const [submitting, setSubmitting] = createSignal(false);
  const [mySide, setMySide] = createSignal<GameSessionSide | null>('white');
  const [error, setError] = createSignal('');
  const [connected, setConnected] = createSignal(true);
  const [waiting, setWaiting] = createSignal(false);
  const [canSubmit, setCanSubmit] = createSignal(true);
  return {
    current,
    setCurrent,
    submitting,
    setSubmitting,
    mySide,
    setMySide,
    error,
    setError,
    connected,
    setConnected,
    waiting,
    setWaiting,
    canSubmit,
    setCanSubmit,
  };
}

type PendingSignals = ReturnType<typeof pendingSignals>;

function pendingModel(
  signals: PendingSignals
): GameSessionFrameModel & { readonly error: Accessor<string> } {
  return {
    current: signals.current,
    submitting: signals.submitting,
    mySide: signals.mySide,
    error: signals.error,
    connected: signals.connected,
    waiting: signals.waiting,
    canSubmit: signals.canSubmit,
    canPlay: () => true,
    movesWait: () => false,
    myId: () => 'alice',
    sharedAvailable: () => false,
    canCancel: () => false,
    awaySince: () => null,
  };
}

function pendingConnection(signals: PendingSignals) {
  return (state: PendingConnection): void => {
    signals.setConnected(state === 'online');
    signals.setWaiting(state === 'waiting');
    signals.setCanSubmit(state !== 'needed');
    flush();
  };
}

function pendingSubmit(signals: PendingSignals) {
  return async (completion: Promise<void>): Promise<void> => {
    signals.setError('');
    signals.setSubmitting(true);
    flush();
    try {
      await completion;
    } catch (cause) {
      signals.setError(cause instanceof Error ? cause.message : 'Refused');
    } finally {
      signals.setSubmitting(false);
      flush();
    }
  };
}

export function pendingFrameModel() {
  const initial = pendingGame();
  const signals = pendingSignals(initial);
  return {
    initial,
    model: pendingModel(signals),
    setCurrent: (game: GameSession) => {
      signals.setCurrent(game);
      flush();
    },
    setMySide: (side: GameSessionSide | null) => {
      signals.setMySide(side);
      flush();
    },
    setConnection: pendingConnection(signals),
    submit: pendingSubmit(signals),
  };
}

function unusedMember(): never {
  throw new Error('sync engine member is not used by this test');
}

type PendingDb = SyncEngine['db'];

function unusedDb(): PendingDb {
  const client: PendingDb = {
    connect: async () => undefined,
    disconnect: async () => undefined,
    query: async () => [],
    run: async () => ({ changes: 1, lastInsertRowid: 0 }),
    transaction: (body) => body(client),
    prepare: unusedMember,
  };
  return client;
}

function pendingSyncEngine(): SyncEngine {
  return {
    db: unusedDb(),
    watch: () => ({
      getSnapshot: () => [],
      getHydrated: () => true,
      subscribe: () => () => undefined,
    }),
    openQuery: unusedMember,
    connect: async () => undefined,
    disconnect: async () => undefined,
    clearLocalData: async () => undefined,
    waitForFirstSync: async () => undefined,
    refreshQueries: async () => undefined,
    subscribeQuery: unusedMember,
    subscribeQueries: unusedMember,
    status: {
      getSnapshot: () => INITIAL_SYNC_STATUS,
      subscribe: () => () => undefined,
    },
    mutationOutcome: unusedMember,
    mutationFeedback: unusedMember,
    listRejections: unusedMember,
    unheardRefusals: unusedMember,
    pendingMutationCount: unusedMember,
    wakeUploads: () => undefined,
    notifyLocalMutation: () => undefined,
    ensurePush: () => undefined,
    openOperation: unusedMember,
    blobs: { put: unusedMember },
    cancelUnacceptedMutation: unusedMember,
    registerMutationDrain: unusedMember,
  };
}

const engine = pendingSyncEngine();

const fixturePosition: GamePositionRules = {
  id: 'fixture',
  recognizes: () => true,
  initial: () => 'fixture:4',
};

const rules: TurnGames = {
  games: [],
  forPosition: () => fixturePosition,
  byId: () => fixturePosition,
  turnsForPosition: () => undefined,
  simulation: () => undefined,
  forControl: () => fixturePosition,
  offers: () => false,
  capability: () => undefined,
};

const presentation: GamePresentation<JSX.Element> = {
  id: 'fixture',
  name: () => 'Reference game',
  canFlip: true,
  cues: () => [],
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
