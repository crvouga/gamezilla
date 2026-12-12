import { afterEach, describe, expect, mock, test } from 'bun:test';
import { MultiplayerPrivateSetupPanel } from '@libs/game-matchmaking-client-ts/multiplayer-private-setup';
import {
  type OptimisticCommandPort,
  type OptimisticReadPort,
  runOptimisticBegin,
  runOptimisticMove,
  runOptimisticNewOpponent,
  runOptimisticStop,
  sendWithGamePatch,
} from '@libs/game-matchmaking-client-ts/optimistic-commands';
import {
  applyOptimisticGame,
  applyOptimisticSearch,
  createOptimisticMatchmaking,
  type OptimisticSearchRow,
} from '@libs/game-matchmaking-client-ts/optimistic-matchmaking';
import type { MultiplayerPrivateSetup } from '@libs/game-matchmaking-client-ts/use-multiplayer-private-setup';
import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import {
  createTurnGames,
  type GameRules,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { createMemo, createRoot, createSignal, flush } from 'solid-js';
import { GAME, mountScreen } from './matchmaking-screen-fixture';
import {
  frameFixture,
  renderMatchFrame,
} from './multiplayer-presentation-fixture';

afterEach(cleanup);

function makeSetupFixture(random: () => void): MultiplayerPrivateSetup {
  return createRoot(() => ({
    has: () => true,
    side: createMemo(() => 'white' as const),
    own: () => null,
    isLoading: () => false,
    draft: createMemo(() => 'draft'),
    choosing: () => true,
    ready: () => false,
    arrange: () => undefined,
    complete: () => true,
    random,
  }));
}

function makeGame(overrides: Partial<MultiplayerGame> = {}): MultiplayerGame {
  return {
    id: 'game-1',
    white_id: 'alice',
    black_id: 'bob',
    red_id: null,
    blue_id: null,
    fen: 'turn:white:0',
    pgn: '',
    revision: 0,
    turn: 'alice',
    outcome: 'ongoing',
    reason: null,
    time_control: 'fixture/5+0',
    white_ms: 300_000,
    black_ms: 300_000,
    red_ms: null,
    blue_ms: null,
    clock_at_ms: 1_000,
    paused_at_ms: null,
    draw_offer_by: '',
    rematch_offer_by: '',
    draw_votes: null,
    rematch_votes: null,
    rematch_of: null,
    white_rating: '1500?',
    black_rating: '1500?',
    red_rating: null,
    blue_rating: null,
    white_rating_diff: null,
    black_rating_diff: null,
    red_rating_diff: null,
    blue_rating_diff: null,
    setup_ready: null,
    ...overrides,
  };
}

const TURN_RULES: GameRules = {
  id: 'fixture',
  recognizes: (fen) => fen.startsWith('turn:'),
  initial: () => 'turn:white:0',
  replay: () => 'turn:white:0',
  legal: () => ['step'],
  canWin: () => true,
  moves: () => [],
  play(_fen, action, pgn) {
    return action === 'step'
      ? {
          position: 'turn:black:1',
          history: `${pgn} step`.trim(),
          turn: 'black',
          label: 'step',
          winner: null,
          reason: null,
        }
      : null;
  },
};

function createCommandHarness(options: {
  readonly online?: boolean;
  readonly initialGame?: MultiplayerGame | null;
  readonly initialSearch?: OptimisticSearchRow | null;
  readonly send: (name: string, args: unknown) => Promise<void>;
}) {
  return createRoot((dispose) => {
    const [rawGame, setRawGame] = createSignal<MultiplayerGame | null>(
      options.initialGame ?? null
    );
    const [rawSearch, setRawSearch] = createSignal<OptimisticSearchRow | null>(
      options.initialSearch ?? null
    );
    const optimistic = createOptimisticMatchmaking();
    let seq = 0;
    const reads: OptimisticReadPort = {
      myId: () => 'alice',
      rawGame,
      rawSearch,
    };
    const commands: OptimisticCommandPort = {
      send: (mutation, args) => options.send(mutation.name, args),
      spaceId: () => 'space-1',
      requestId: () => `req-${++seq}`,
      online: () => options.online ?? true,
      now: () => 5_000,
      refresh: async () => undefined,
      optimistic,
    };
    return {
      reads,
      commands,
      optimistic,
      search: () =>
        applyOptimisticSearch(rawSearch(), rawGame(), optimistic.search()),
      game: () => applyOptimisticGame(rawGame(), optimistic.game()),
      setRawGame,
      setRawSearch,
      dispose,
    };
  });
}

describe('zero-remount menus and instant setup controls', () => {
  test('opening and closing the game menu keeps the live board mounted without remounting', () => {
    mountScreen({ stage: 'playing' });
    const boardBefore = screen.getByTestId('slot-board');
    screen.getByTestId('multiplayer-open-commands').click();
    flush();
    expect(screen.queryByTestId('multiplayer-commands-close')).not.toBeNull();
    expect(screen.getByTestId('slot-board')).toBe(boardBefore);
    screen.getByTestId('multiplayer-commands-close').click();
    flush();
    expect(screen.getByTestId('slot-board')).toBe(boardBefore);
  });

  test('opening and closing the game menu during private setup keeps the setup panel mounted', () => {
    mountScreen({
      stage: 'setup',
      props: { game: { ...GAME, leave: 'abort' } },
    });
    const setupBefore = screen.getByTestId('slot-setup');
    screen.getByTestId('multiplayer-open-commands').click();
    flush();
    expect(screen.queryByTestId('multiplayer-commands-close')).not.toBeNull();
    expect(screen.getByTestId('slot-setup')).toBe(setupBefore);
    screen.getByTestId('multiplayer-commands-close').click();
    flush();
    expect(screen.getByTestId('slot-setup')).toBe(setupBefore);
  });
});

describe('instant setup controls and confirm copy', () => {
  test('random setup applies immediately without holding a Done button state', () => {
    const time = createHarnessClock();
    const random = mock(() => undefined);
    const setup = makeSetupFixture(random);
    renderMatchFrame(frameFixture(), () => (
      <ClockProvider clock={time.clock} timers={time.timers}>
        <MultiplayerPrivateSetupPanel
          game={makeGame({ setup_ready: '' })}
          setup={setup}
          onChoose={async () => undefined}
        />
      </ClockProvider>
    ));
    const button = screen.getByTestId('multiplayer-setup-random');
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.click(button);
    expect(random).toHaveBeenCalledTimes(3);
    expect(button.textContent).toBe('Random setup');
  });

  test('confirm modal uses clear Keep playing and Game resigned copy', async () => {
    const view = mountScreen({
      stage: 'playing',
      props: { confirming: 'resign' },
    });
    expect(screen.getByTestId('multiplayer-cancel').textContent).toBe(
      'Keep playing'
    );
    screen.getByTestId('multiplayer-confirm').click();
    await Promise.resolve();
    await Promise.resolve();
    flush();
    expect(document.body.textContent).toContain('Game resigned');
    expect(document.body.textContent).not.toContain(
      'Multiplayer command accepted'
    );
    view.set({ confirming: null });
  });
});

describe('optimistic search queue transitions', () => {
  test('Find transitions immediately to searching and rolls back cleanly if server rejects', async () => {
    const deferred = Promise.withResolvers<void>();
    const h = createCommandHarness({ send: () => deferred.promise });
    try {
      expect(h.search()).toBeNull();
      const pending = runOptimisticBegin(h.reads, h.commands, {
        timeControl: 'fixture/5+0',
        requestId: 'req-1',
      }).catch(() => undefined);
      flush();
      expect(h.search()?.standing).toBe('waiting');
      expect(h.search()?.time_control).toBe('fixture/5+0');

      deferred.reject(new Error('Pool paused'));
      await pending;
      flush();
      expect(h.search()).toBeNull();
    } finally {
      h.dispose();
    }
  });

  test('Find and Stop while offline never apply optimistic transitions', async () => {
    const h = createCommandHarness({
      online: false,
      initialSearch: {
        search_id: 'srv-1',
        standing: 'waiting',
        time_control: 'fixture/5+0',
        joined_at_ms: 1_000,
      },
      send: async () => {
        throw new Error('Offline');
      },
    });
    try {
      const stopTask = runOptimisticStop(h.reads, h.commands).catch(
        () => undefined
      );
      flush();
      expect(h.search()?.standing).toBe('waiting');
      await stopTask;
      flush();
      expect(h.search()?.standing).toBe('waiting');

      h.setRawSearch(null);
      flush();
      const beginTask = runOptimisticBegin(h.reads, h.commands, {
        timeControl: 'fixture/5+0',
        requestId: 'req-off',
      }).catch(() => undefined);
      flush();
      expect(h.search()).toBeNull();
      await beginTask;
    } finally {
      h.dispose();
    }
  });
});

describe('optimistic Find-Stop race cancellation', () => {
  test('rapid Find then Stop exits immediately and cancels the server search once Find lands', async () => {
    const beginGate = Promise.withResolvers<void>();
    const calls: string[] = [];
    const h = createCommandHarness({
      send: async (name) => {
        calls.push(name);
        if (name === 'findChessOpponent') {
          await beginGate.promise;
          h.setRawSearch({
            search_id: 'srv-42',
            standing: 'waiting',
            time_control: 'fixture/5+0',
            joined_at_ms: 5_000,
          });
          flush();
          return;
        }
        h.setRawSearch(null);
        flush();
      },
    });
    try {
      const beginTask = runOptimisticBegin(h.reads, h.commands, {
        timeControl: 'fixture/5+0',
        requestId: 'req-1',
      });
      flush();
      expect(h.search()?.standing).toBe('waiting');

      const stopTask = runOptimisticStop(h.reads, h.commands);
      flush();
      expect(h.search()).toBeNull();

      beginGate.resolve();
      await Promise.all([beginTask, stopTask]);
      flush();
      expect(calls).toEqual(['findChessOpponent', 'stopFindingChessOpponent']);
      expect(h.search()).toBeNull();
    } finally {
      h.dispose();
    }
  });
});

describe('optimistic post-game and in-game commands', () => {
  test('New opponent enters searching immediately and rolls back on failure', async () => {
    const gate = Promise.withResolvers<void>();
    const h = createCommandHarness({
      initialGame: makeGame({ outcome: 'white' }),
      send: () => gate.promise,
    });
    try {
      const task = runOptimisticNewOpponent(h.reads, h.commands).catch(
        () => undefined
      );
      flush();
      expect(h.search()?.standing).toBe('waiting');
      expect(h.search()?.time_control).toBe('fixture/5+0');

      gate.reject(new Error('Refused'));
      await task;
      flush();
      expect(h.search()).toBeNull();
    } finally {
      h.dispose();
    }
  });
});

describe('optimistic in-game move and draw rollback', () => {
  test('turn move and draw offer update immediately and roll back cleanly on refusal', async () => {
    const moveGate = Promise.withResolvers<void>();
    const drawGate = Promise.withResolvers<void>();
    const rules = createTurnGames([{ rules: TURN_RULES, capabilities: {} }]);
    const h = createCommandHarness({
      initialGame: makeGame(),
      send: (name) =>
        name === 'playMultiplayerMove' ? moveGate.promise : drawGate.promise,
    });
    try {
      const moveTask = runOptimisticMove(h.reads, h.commands, rules, 'step');
      flush();
      expect(h.game()?.fen).toBe('turn:black:1');
      expect(h.game()?.turn).toBe('bob');

      moveGate.reject(new Error('Stale revision'));
      const moved = await moveTask;
      flush();
      expect(moved).toEqual({ optimisticApplied: true, ok: false });
      expect(h.game()?.fen).toBe('turn:white:0');
      expect(h.game()?.turn).toBe('alice');

      const drawTask = sendWithGamePatch(
        h.commands,
        () =>
          h.optimistic.applyGame({
            kind: 'offer-draw',
            gameId: 'game-1',
            baseRevision: 0,
            actorId: 'alice',
          }),
        () => drawGate.promise
      ).catch(() => undefined);
      flush();
      expect(h.game()?.draw_offer_by).toBe('alice');

      drawGate.reject(new Error('Draw refused'));
      await drawTask;
      flush();
      expect(h.game()?.draw_offer_by).toBe('');
    } finally {
      h.dispose();
    }
  });
});
