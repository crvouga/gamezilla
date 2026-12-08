import { describe, expect, test } from 'bun:test';
import {
  applyOptimisticGame,
  applyOptimisticSearch,
  computeOptimisticMove,
  createOptimisticMatchmaking,
  isOptimisticGameSettled,
  isOptimisticSearchSettled,
} from '@libs/game-matchmaking-client-ts/optimistic-matchmaking';
import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import {
  createTurnGames,
  type GameRules,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { createRoot, flush } from 'solid-js';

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

const FIXTURE_RULES: GameRules = {
  id: 'fixture',
  recognizes: (fen) => fen.startsWith('turn:'),
  initial: () => 'turn:white:0',
  replay: () => 'turn:white:0',
  legal: () => ['step', 'win'],
  canWin: () => true,
  moves: () => [],
  play(_fen, action, pgn) {
    if (action === 'win')
      return {
        position: 'turn:black:win',
        history: `${pgn} win`.trim(),
        turn: 'black',
        label: 'win',
        winner: 'white',
        reason: 'finished',
      };
    if (action === 'step')
      return {
        position: 'turn:black:1',
        history: `${pgn} step`.trim(),
        turn: 'black',
        label: 'step',
        winner: null,
        reason: null,
      };
    return null;
  },
};

describe('optimistic search overlays', () => {
  test('starting a search shows waiting immediately and hands off when server confirms or matches', () => {
    const previous = makeGame({ id: 'old-game', outcome: 'white' });
    const pending = {
      kind: 'searching' as const,
      token: 1,
      requestId: 'req-1',
      timeControl: 'fixture/5+0',
      joinedAtMs: 5_000,
      previousGameId: 'old-game',
    };

    expect(applyOptimisticSearch(null, previous, pending)).toEqual({
      search_id: 'pending:req-1',
      standing: 'waiting',
      time_control: 'fixture/5+0',
      joined_at_ms: 5_000,
    });
    expect(isOptimisticSearchSettled(null, previous, pending)).toBe(false);

    const serverSearch = {
      search_id: 'srv-1',
      standing: 'waiting',
      time_control: 'fixture/5+0',
      joined_at_ms: 5_100,
    };
    expect(isOptimisticSearchSettled(serverSearch, previous, pending)).toBe(
      true
    );
    expect(applyOptimisticSearch(serverSearch, previous, pending)).toEqual(
      serverSearch
    );

    const matched = makeGame({ id: 'new-game', outcome: 'ongoing' });
    expect(isOptimisticSearchSettled(null, matched, pending)).toBe(true);
    expect(applyOptimisticSearch(null, matched, pending)).toBeNull();
  });

  test('stopping a search hides waiting immediately until server clears or another search starts', () => {
    const serverSearch = {
      search_id: 'srv-1',
      standing: 'waiting',
      time_control: 'fixture/5+0',
      joined_at_ms: 5_000,
    };
    const stopping = {
      kind: 'stopping' as const,
      token: 2,
      stoppedSearchId: 'srv-1',
    };

    expect(isOptimisticSearchSettled(serverSearch, null, stopping)).toBe(false);
    expect(applyOptimisticSearch(serverSearch, null, stopping)).toBeNull();

    expect(isOptimisticSearchSettled(null, null, stopping)).toBe(true);
    expect(applyOptimisticSearch(null, null, stopping)).toBeNull();

    const newerSearch = { ...serverSearch, search_id: 'srv-2' };
    expect(isOptimisticSearchSettled(newerSearch, null, stopping)).toBe(true);
    expect(applyOptimisticSearch(newerSearch, null, stopping)).toEqual(
      newerSearch
    );
  });
});

describe('optimistic search reconciliation guards', () => {
  test('reconciling and replacedSearchId prevent premature settling on stale server rows', () => {
    const staleSearch = {
      search_id: 'srv-1',
      standing: 'waiting',
      time_control: 'fixture/5+0',
      joined_at_ms: 5_000,
    };
    const stoppingPending = {
      kind: 'stopping' as const,
      token: 2,
      stoppedSearchId: null,
      reconciling: true,
    };
    expect(isOptimisticSearchSettled(null, null, stoppingPending)).toBe(false);
    expect(
      applyOptimisticSearch(staleSearch, null, stoppingPending)
    ).toBeNull();

    const restarting = {
      kind: 'searching' as const,
      token: 3,
      requestId: 'req-2',
      timeControl: 'fixture/5+0',
      joinedAtMs: 6_000,
      previousGameId: null,
      replacedSearchId: 'srv-1',
      reconciling: false,
    };
    expect(isOptimisticSearchSettled(staleSearch, null, restarting)).toBe(
      false
    );
    expect(
      applyOptimisticSearch(staleSearch, null, restarting)?.search_id
    ).toBe('pending:req-2');

    const freshSearch = { ...staleSearch, search_id: 'srv-2' };
    expect(isOptimisticSearchSettled(freshSearch, null, restarting)).toBe(true);
    expect(applyOptimisticSearch(freshSearch, null, restarting)).toEqual(
      freshSearch
    );
  });
});

describe('optimistic offer patches', () => {
  test('draw and rematch offers apply immediately for 2-seat and 4-seat games and settle on sync', () => {
    const game2 = makeGame();
    const offer2 = {
      kind: 'offer-draw' as const,
      token: 1,
      gameId: 'game-1',
      baseRevision: 0,
      actorId: 'alice',
    };
    const patched2 = applyOptimisticGame(game2, offer2);
    expect(patched2?.draw_offer_by).toBe('alice');
    expect(isOptimisticGameSettled(game2, offer2)).toBe(false);
    expect(
      isOptimisticGameSettled({ ...game2, draw_offer_by: 'alice' }, offer2)
    ).toBe(true);

    const game4 = makeGame({
      red_id: 'carol',
      blue_id: 'dave',
      outcome: 'white',
      rematch_offer_by: 'bob',
      rematch_votes: JSON.stringify(['bob']),
    });
    const offer4 = {
      kind: 'offer-rematch' as const,
      token: 2,
      gameId: 'game-1',
      actorId: 'alice',
    };
    const patched4 = applyOptimisticGame(game4, offer4);
    expect(patched4?.rematch_offer_by).toBe('bob');
    expect(patched4?.rematch_votes).toBe(JSON.stringify(['bob', 'alice']));
    expect(isOptimisticGameSettled(game4, offer4)).toBe(false);
    expect(
      isOptimisticGameSettled(
        { ...game4, rematch_votes: JSON.stringify(['bob', 'alice']) },
        offer4
      )
    ).toBe(true);

    const decline = {
      kind: 'decline-rematch' as const,
      token: 3,
      gameId: 'game-1',
      actorId: 'alice',
    };
    const declined = applyOptimisticGame(game4, decline);
    expect(declined?.rematch_offer_by).toBe('');
    expect(declined?.rematch_votes).toBeNull();
  });
});

describe('optimistic private setup patch', () => {
  test('private setup marks own readiness when waiting on others without prematurely opening play', () => {
    const waitingBoth = makeGame({ setup_ready: '' });
    const patch = {
      kind: 'setup' as const,
      token: 1,
      gameId: 'game-1',
      side: 'white' as const,
    };
    expect(applyOptimisticGame(waitingBoth, patch)?.setup_ready).toBe('white');

    const lastToChoose = makeGame({ setup_ready: 'black' });
    expect(applyOptimisticGame(lastToChoose, patch)?.setup_ready).toBe('black');
  });
});

describe('optimistic moves and token ordering', () => {
  test('computes optimistic non-terminal turn moves and holds terminal outcome until rated server confirmation', () => {
    const rules = createTurnGames([{ rules: FIXTURE_RULES, capabilities: {} }]);
    const game = makeGame();

    const moved = computeOptimisticMove(
      game,
      { actorId: 'alice', uci: 'step', nowMs: 2_000 },
      rules
    );
    expect(moved?.fen).toBe('turn:black:1');
    expect(moved?.turn).toBe('bob');
    expect(moved?.outcome).toBe('ongoing');

    const winning = computeOptimisticMove(
      game,
      { actorId: 'alice', uci: 'win', nowMs: 2_000 },
      rules
    );
    expect(winning?.fen).toBe('turn:black:win');
    expect(winning?.outcome).toBe('ongoing');
    expect(winning?.turn).toBe('');

    const illegal = computeOptimisticMove(
      game,
      { actorId: 'alice', uci: 'bad', nowMs: 2_000 },
      rules
    );
    expect(illegal).toBeNull();
  });

  test('monotonic search tokens prevent stale rollbacks from overwriting newer user intent', () => {
    const created = createRoot((dispose) => ({
      state: createOptimisticMatchmaking(),
      dispose,
    }));
    const { state, dispose } = created;
    try {
      const t1 = state.startSearch({
        requestId: 'r1',
        timeControl: 'fixture/5+0',
        joinedAtMs: 1000,
        previousGameId: null,
      });
      const t2 = state.stopSearch(null);
      flush();
      expect(state.search()?.kind).toBe('stopping');
      state.clearSearch(t1);
      flush();
      expect(state.search()?.kind).toBe('stopping');
      state.clearSearch(t2);
      flush();
      expect(state.search()).toBeNull();
    } finally {
      dispose();
    }
  });
});
