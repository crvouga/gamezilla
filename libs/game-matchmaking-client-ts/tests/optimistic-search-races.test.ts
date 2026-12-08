import { describe, expect, mock, test } from 'bun:test';
import {
  type OptimisticCommandPort,
  type OptimisticReadPort,
  runOptimisticBegin,
  runOptimisticStop,
} from '@libs/game-matchmaking-client-ts/optimistic-commands';
import {
  applyOptimisticSearch,
  createOptimisticMatchmaking,
  isOptimisticSearchSettled,
  type OptimisticSearchRow,
} from '@libs/game-matchmaking-client-ts/optimistic-matchmaking';
import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import { createEffect, createRoot, createSignal, flush } from 'solid-js';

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

function searchRow(
  id: string,
  standing: string,
  timeControl = 'fixture/5+0'
): OptimisticSearchRow {
  return {
    search_id: id,
    standing,
    time_control: timeControl,
    joined_at_ms: 5_000,
  };
}

function readTimeControl(args: unknown): string {
  if (
    typeof args === 'object' &&
    args !== null &&
    'timeControl' in args &&
    typeof args.timeControl === 'string'
  ) {
    return args.timeControl;
  }
  return 'fixture/5+0';
}

type RaceOptions = {
  readonly initialSearch?: OptimisticSearchRow | null;
  readonly clearError?: () => void;
  readonly gates?: PromiseWithResolvers<void>[];
  readonly failFind?: boolean;
  readonly matchOnFind?: boolean;
  readonly syncOnFind?: boolean;
};

type RaceServerState = {
  search: OptimisticSearchRow | null;
  seq: number;
  readonly calls: string[];
};

type RaceContext = {
  readonly state: RaceServerState;
  readonly options: RaceOptions;
  readonly rawSearch: () => OptimisticSearchRow | null;
  readonly setRawGame: (game: MultiplayerGame | null) => void;
  readonly syncLocal: () => void;
};

async function handleFindCall(ctx: RaceContext, args: unknown): Promise<void> {
  if (ctx.rawSearch()?.standing === 'waiting')
    throw new Error('You are already looking for an opponent.');
  const gate = ctx.options.gates?.shift();
  if (gate !== undefined) await gate.promise;
  if (ctx.options.failFind === true) throw new Error('Pool paused');
  if (ctx.options.matchOnFind === true) {
    ctx.state.search = searchRow('srv-matched', 'matched');
    ctx.setRawGame(makeGame({ id: 'matched-1', outcome: 'ongoing' }));
    return;
  }
  ctx.state.search = searchRow(
    `srv-${++ctx.state.seq}`,
    'waiting',
    readTimeControl(args)
  );
  if (ctx.options.syncOnFind === true) ctx.syncLocal();
}

async function handleStopCall(ctx: RaceContext): Promise<void> {
  if (ctx.rawSearch()?.standing !== 'waiting')
    throw new Error('You have no opponent search to stop.');
  const gate = ctx.options.gates?.shift();
  if (gate !== undefined) await gate.promise;
  ctx.state.search = ctx.state.search
    ? { ...ctx.state.search, standing: 'ended' }
    : null;
}

function attachReconcile(
  rawSearch: () => OptimisticSearchRow | null,
  rawGame: () => MultiplayerGame | null,
  optimistic: ReturnType<typeof createOptimisticMatchmaking>
): void {
  createEffect(
    () => {
      const current = optimistic.search();
      return isOptimisticSearchSettled(rawSearch(), rawGame(), current)
        ? (current?.token ?? null)
        : null;
    },
    (token) => {
      if (token !== null) optimistic.settleSearch(token);
    }
  );
}

function createRaceHarness(options: RaceOptions) {
  return createRoot((dispose) => {
    const state: RaceServerState = {
      search: options.initialSearch ?? null,
      seq: 0,
      calls: [],
    };
    const [rawGame, setRawGame] = createSignal<MultiplayerGame | null>(null);
    const [rawSearch, setRawSearch] = createSignal<OptimisticSearchRow | null>(
      state.search
    );
    const optimistic = createOptimisticMatchmaking();
    attachReconcile(rawSearch, rawGame, optimistic);
    const syncLocal = (): void => {
      setRawSearch(state.search);
      flush();
    };
    const ctx: RaceContext = {
      state,
      options,
      rawSearch,
      setRawGame,
      syncLocal,
    };
    let reqSeq = 0;
    const reads: OptimisticReadPort = {
      myId: () => 'alice',
      rawGame,
      rawSearch,
    };
    const commands: OptimisticCommandPort = {
      send: (mutation, args) => {
        state.calls.push(mutation.name);
        return mutation.name === 'findChessOpponent'
          ? handleFindCall(ctx, args)
          : handleStopCall(ctx);
      },
      spaceId: () => 'space-1',
      requestId: () => `req-${++reqSeq}`,
      online: () => true,
      now: () => 5_000,
      refresh: async () => syncLocal(),
      clearError: options.clearError,
      optimistic,
    };
    return {
      reads,
      commands,
      optimistic,
      calls: state.calls,
      syncLocal,
      search: () =>
        applyOptimisticSearch(rawSearch(), rawGame(), optimistic.search()),
      game: () => rawGame(),
      dispose,
    };
  });
}

describe('optimistic Stop-then-Find reconciliation', () => {
  test('Stop then immediate Find waits for Stop and local sync without flickering or CHESS_ALREADY_LOOKING', async () => {
    const stopGate = Promise.withResolvers<void>();
    const findGate = Promise.withResolvers<void>();
    const h = createRaceHarness({
      initialSearch: searchRow('srv-initial', 'waiting'),
      gates: [stopGate, findGate],
    });
    const observed: Array<string | null> = [];
    try {
      const stopTask = runOptimisticStop(h.reads, h.commands);
      flush();
      observed.push(h.search()?.standing ?? null);

      const beginTask = runOptimisticBegin(h.reads, h.commands, {
        timeControl: 'fixture/5+0',
        requestId: 'req-2',
      });
      flush();
      observed.push(h.search()?.standing ?? null);

      stopGate.resolve();
      await stopTask;
      flush();
      observed.push(h.search()?.standing ?? null);

      findGate.resolve();
      await beginTask;
      h.syncLocal();
      observed.push(h.search()?.standing ?? null);

      expect(h.calls).toEqual([
        'stopFindingChessOpponent',
        'findChessOpponent',
      ]);
      expect(observed).toEqual([null, 'waiting', 'waiting', 'waiting']);
      expect(h.search()?.search_id).toBe('srv-1');
      expect(h.optimistic.search()).toBeNull();
    } finally {
      h.dispose();
    }
  });
});

describe('optimistic Find-Stop reconciliation', () => {
  test('rapid Find then Stop with reconciliation never flickers back to waiting while Stop cancels', async () => {
    const beginGate = Promise.withResolvers<void>();
    const stopGate = Promise.withResolvers<void>();
    const h = createRaceHarness({
      gates: [beginGate, stopGate],
      syncOnFind: true,
    });
    try {
      const beginTask = runOptimisticBegin(h.reads, h.commands, {
        timeControl: 'fixture/5+0',
        requestId: 'req-10',
      });
      flush();
      expect(h.search()?.standing).toBe('waiting');

      const stopTask = runOptimisticStop(h.reads, h.commands);
      flush();
      expect(h.search()).toBeNull();

      beginGate.resolve();
      await beginTask;
      flush();
      expect(h.search()).toBeNull();

      stopGate.resolve();
      await stopTask;
      flush();
      expect(h.calls).toEqual([
        'findChessOpponent',
        'stopFindingChessOpponent',
      ]);
      expect(h.search()?.standing).toBe('ended');
      expect(h.optimistic.search()).toBeNull();
    } finally {
      h.dispose();
    }
  });
});

describe('optimistic Find-Stop-Find while first Find is in flight', () => {
  test('same clock reuses the in-flight search without CHESS_ALREADY_LOOKING', async () => {
    const beginGate = Promise.withResolvers<void>();
    const h = createRaceHarness({ gates: [beginGate] });
    try {
      const first = runOptimisticBegin(h.reads, h.commands, {
        timeControl: 'fixture/5+0',
        requestId: 'req-20',
      });
      flush();
      const stop = runOptimisticStop(h.reads, h.commands);
      flush();
      const second = runOptimisticBegin(h.reads, h.commands, {
        timeControl: 'fixture/5+0',
        requestId: 'req-21',
      });
      flush();
      expect(h.search()?.standing).toBe('waiting');

      beginGate.resolve();
      await Promise.all([first, stop, second]);
      h.syncLocal();
      expect(h.search()?.standing).toBe('waiting');
      expect(h.optimistic.search()).toBeNull();
      expect(h.calls).toEqual(['findChessOpponent']);
    } finally {
      h.dispose();
    }
  });

  test('different clock stops the first search before starting the new one', async () => {
    const firstGate = Promise.withResolvers<void>();
    const h = createRaceHarness({ gates: [firstGate] });
    try {
      const first = runOptimisticBegin(h.reads, h.commands, {
        timeControl: 'fixture/5+0',
        requestId: 'req-tc-1',
      });
      flush();
      const stop = runOptimisticStop(h.reads, h.commands);
      flush();
      const second = runOptimisticBegin(h.reads, h.commands, {
        timeControl: 'fixture/3+0',
        requestId: 'req-tc-2',
      });
      flush();
      expect(h.search()?.time_control).toBe('fixture/3+0');

      firstGate.resolve();
      await Promise.all([first, stop, second]);
      h.syncLocal();
      expect(h.calls).toEqual([
        'findChessOpponent',
        'stopFindingChessOpponent',
        'findChessOpponent',
      ]);
      expect(h.search()?.time_control).toBe('fixture/3+0');
      expect(h.optimistic.search()).toBeNull();
    } finally {
      h.dispose();
    }
  });
});

describe('optimistic superseded failure and immediate match handling', () => {
  test('failed Find superseded by Stop clears stale errors without sending a no-search Stop', async () => {
    const firstGate = Promise.withResolvers<void>();
    const clearError = mock(() => undefined);
    const h = createRaceHarness({
      gates: [firstGate],
      failFind: true,
      clearError,
    });
    try {
      const first = runOptimisticBegin(h.reads, h.commands, {
        timeControl: 'fixture/5+0',
        requestId: 'req-fail-1',
      });
      flush();
      const stop = runOptimisticStop(h.reads, h.commands);
      flush();

      firstGate.resolve();
      await Promise.all([first, stop]);
      flush();
      expect(h.calls).toEqual(['findChessOpponent']);
      expect(clearError).toHaveBeenCalledTimes(1);
      expect(h.search()).toBeNull();
      expect(h.optimistic.search()).toBeNull();
    } finally {
      h.dispose();
    }
  });

  test('Stop queued behind an in-flight Find that already matched skips stopFindingChessOpponent', async () => {
    const firstGate = Promise.withResolvers<void>();
    const h = createRaceHarness({ gates: [firstGate], matchOnFind: true });
    try {
      const first = runOptimisticBegin(h.reads, h.commands, {
        timeControl: 'fixture/5+0',
        requestId: 'req-match-1',
      });
      flush();
      const stop = runOptimisticStop(h.reads, h.commands);
      flush();

      firstGate.resolve();
      await Promise.all([first, stop]);
      flush();
      expect(h.calls).toEqual(['findChessOpponent']);
      expect(h.game()?.id).toBe('matched-1');
      expect(h.optimistic.search()).toBeNull();
    } finally {
      h.dispose();
    }
  });
});

describe('optimistic repeated start-stop storm', () => {
  test('repeated Find-Stop-Find-Stop-Find toggles settle cleanly without errors or flicker', async () => {
    const gates = [
      Promise.withResolvers<void>(),
      Promise.withResolvers<void>(),
    ];
    const h = createRaceHarness({ gates });
    try {
      const t1 = runOptimisticBegin(h.reads, h.commands, {
        timeControl: 'fixture/5+0',
        requestId: 'storm-1',
      });
      flush();
      const t2 = runOptimisticStop(h.reads, h.commands);
      flush();
      const t3 = runOptimisticBegin(h.reads, h.commands, {
        timeControl: 'fixture/5+0',
        requestId: 'storm-2',
      });
      flush();
      const t4 = runOptimisticStop(h.reads, h.commands);
      flush();
      expect(h.search()).toBeNull();

      for (const gate of gates) gate.resolve();
      await Promise.all([t1, t2, t3, t4]);
      flush();
      expect(h.search()?.standing).toBe('ended');

      const t5 = runOptimisticBegin(h.reads, h.commands, {
        timeControl: 'fixture/5+0',
        requestId: 'storm-3',
      });
      flush();
      expect(h.search()?.standing).toBe('waiting');
      await t5;
      h.syncLocal();
      expect(h.search()?.standing).toBe('waiting');
      expect(h.optimistic.search()).toBeNull();
      expect(h.calls).toEqual([
        'findChessOpponent',
        'stopFindingChessOpponent',
        'findChessOpponent',
      ]);
    } finally {
      h.dispose();
    }
  });
});
