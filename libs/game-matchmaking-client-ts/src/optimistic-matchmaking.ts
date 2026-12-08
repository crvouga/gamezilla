import { playMultiplayerMove } from '@libs/game-matchmaking-shared-ts/game';
import type {
  MultiplayerGame,
  MultiplayerSide,
} from '@libs/game-matchmaking-shared-ts/game-state';
import {
  awaitingSetups,
  setupReadySides,
} from '@libs/game-matchmaking-shared-ts/game-state';
import {
  multiplayerSides,
  multiplayerVotes,
} from '@libs/game-matchmaking-shared-ts/multiplayer-roster';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { type Accessor, createSignal } from 'solid-js';

export type OptimisticSearchRow = {
  readonly search_id: string;
  readonly standing: string;
  readonly time_control: string | null;
  readonly joined_at_ms: number | null;
};

export type OptimisticSearch =
  | {
      readonly kind: 'searching';
      readonly token: number;
      readonly requestId: string;
      readonly timeControl: string;
      readonly joinedAtMs: number;
      readonly previousGameId: string | null;
      readonly replacedSearchId?: string | null | undefined;
      readonly reconciling?: boolean | undefined;
    }
  | {
      readonly kind: 'stopping';
      readonly token: number;
      readonly stoppedSearchId: string | null;
      readonly reconciling?: boolean | undefined;
    };

export type ActiveSearchSession = {
  readonly expectedSearchId: string;
  readonly timeControl: string;
  readonly previousGameId: string | null;
};

export type SearchSessionState = {
  active: ActiveSearchSession | null;
  lastStoppedId: string | null;
  hadActivity: boolean;
};

export type OptimisticGamePatch =
  | {
      readonly kind: 'move';
      readonly token: number;
      readonly gameId: string;
      readonly baseRevision: number;
      readonly next: MultiplayerGame;
    }
  | {
      readonly kind: 'offer-draw';
      readonly token: number;
      readonly gameId: string;
      readonly baseRevision: number;
      readonly actorId: string;
    }
  | {
      readonly kind: 'decline-draw';
      readonly token: number;
      readonly gameId: string;
      readonly baseRevision: number;
      readonly actorId: string;
    }
  | {
      readonly kind: 'offer-rematch';
      readonly token: number;
      readonly gameId: string;
      readonly actorId: string;
    }
  | {
      readonly kind: 'decline-rematch';
      readonly token: number;
      readonly gameId: string;
      readonly actorId: string;
    }
  | {
      readonly kind: 'setup';
      readonly token: number;
      readonly gameId: string;
      readonly side: MultiplayerSide;
    };

function isNewOngoingGame(
  rawGame: MultiplayerGame | null,
  previousGameId: string | null
): boolean {
  return (
    rawGame !== null &&
    rawGame.outcome === 'ongoing' &&
    rawGame.id !== previousGameId
  );
}

export function isOptimisticSearchSettled(
  rawSearch: OptimisticSearchRow | null,
  rawGame: MultiplayerGame | null,
  optimistic: OptimisticSearch | null
): boolean {
  if (optimistic === null || optimistic.reconciling === true) return false;
  if (optimistic.kind === 'searching') {
    if (
      rawSearch?.standing === 'waiting' &&
      rawSearch.search_id !== optimistic.replacedSearchId
    ) {
      return true;
    }
    return isNewOngoingGame(rawGame, optimistic.previousGameId);
  }
  if (rawSearch?.standing !== 'waiting') return true;
  return (
    optimistic.stoppedSearchId !== null &&
    rawSearch.search_id !== optimistic.stoppedSearchId
  );
}

export function applyOptimisticSearch(
  rawSearch: OptimisticSearchRow | null,
  rawGame: MultiplayerGame | null,
  optimistic: OptimisticSearch | null
): OptimisticSearchRow | null {
  if (optimistic === null) return rawSearch;
  if (isOptimisticSearchSettled(rawSearch, rawGame, optimistic)) {
    return optimistic.kind === 'searching' &&
      rawSearch?.standing !== 'waiting' &&
      rawGame?.outcome === 'ongoing'
      ? null
      : rawSearch;
  }
  if (optimistic.kind === 'stopping') return null;
  if (isNewOngoingGame(rawGame, optimistic.previousGameId)) return null;
  return {
    search_id: `pending:${optimistic.requestId}`,
    standing: 'waiting',
    time_control: optimistic.timeControl,
    joined_at_ms: optimistic.joinedAtMs,
  };
}

function hasActorVote(
  game: MultiplayerGame,
  offerBy: string | null,
  votes: string | null | undefined,
  actorId: string
): boolean {
  if (multiplayerSides(game).length > 2) {
    return Boolean(offerBy) && multiplayerVotes(game, votes).includes(actorId);
  }
  return offerBy === actorId;
}

function isDrawPatchSettled(
  rawGame: MultiplayerGame,
  patch: Extract<OptimisticGamePatch, { kind: 'offer-draw' | 'decline-draw' }>
): boolean {
  if (rawGame.outcome !== 'ongoing' || rawGame.revision > patch.baseRevision)
    return true;
  if (patch.kind === 'decline-draw') return !rawGame.draw_offer_by;
  return hasActorVote(
    rawGame,
    rawGame.draw_offer_by,
    rawGame.draw_votes,
    patch.actorId
  );
}

function isRematchPatchSettled(
  rawGame: MultiplayerGame,
  patch: Extract<
    OptimisticGamePatch,
    { kind: 'offer-rematch' | 'decline-rematch' }
  >
): boolean {
  if (patch.kind === 'decline-rematch') return !rawGame.rematch_offer_by;
  return hasActorVote(
    rawGame,
    rawGame.rematch_offer_by,
    rawGame.rematch_votes,
    patch.actorId
  );
}

function isPatchSettledForGame(
  rawGame: MultiplayerGame,
  patch: OptimisticGamePatch
): boolean {
  switch (patch.kind) {
    case 'move':
      return (
        rawGame.revision > patch.baseRevision || rawGame.outcome !== 'ongoing'
      );
    case 'offer-draw':
    case 'decline-draw':
      return isDrawPatchSettled(rawGame, patch);
    case 'offer-rematch':
    case 'decline-rematch':
      return isRematchPatchSettled(rawGame, patch);
    case 'setup':
      return (
        rawGame.outcome !== 'ongoing' ||
        setupReadySides(rawGame).includes(patch.side)
      );
  }
}

export function isOptimisticGameSettled(
  rawGame: MultiplayerGame | null,
  patch: OptimisticGamePatch | null
): boolean {
  if (patch === null) return false;
  if (rawGame === null || rawGame.id !== patch.gameId) return true;
  return isPatchSettledForGame(rawGame, patch);
}

function withOfferVote(
  game: MultiplayerGame,
  field: 'draw' | 'rematch',
  actorId: string
): MultiplayerGame {
  const offerKey = field === 'draw' ? 'draw_offer_by' : 'rematch_offer_by';
  const votesKey = field === 'draw' ? 'draw_votes' : 'rematch_votes';
  if (multiplayerSides(game).length > 2) {
    const prior = game[offerKey] ? multiplayerVotes(game, game[votesKey]) : [];
    const votes = [...new Set([...prior, actorId])];
    return {
      ...game,
      [offerKey]: game[offerKey] || actorId,
      [votesKey]: JSON.stringify(votes),
    };
  }
  return { ...game, [offerKey]: actorId };
}

function withSetupReady(
  game: MultiplayerGame,
  side: MultiplayerSide
): MultiplayerGame {
  const ready = setupReadySides(game);
  if (ready.includes(side)) return game;
  const next = [...ready, side];
  if (next.length >= multiplayerSides(game).length) return game;
  return { ...game, setup_ready: next.join(',') };
}

export function applyOptimisticGame(
  rawGame: MultiplayerGame | null,
  patch: OptimisticGamePatch | null
): MultiplayerGame | null {
  if (rawGame === null || patch === null) return rawGame;
  if (isOptimisticGameSettled(rawGame, patch)) return rawGame;
  if (patch.kind === 'move') return patch.next;
  if (patch.kind === 'offer-draw')
    return withOfferVote(rawGame, 'draw', patch.actorId);
  if (patch.kind === 'decline-draw')
    return { ...rawGame, draw_offer_by: '', draw_votes: null };
  if (patch.kind === 'offer-rematch')
    return withOfferVote(rawGame, 'rematch', patch.actorId);
  if (patch.kind === 'decline-rematch')
    return { ...rawGame, rematch_offer_by: '', rematch_votes: null };
  return withSetupReady(rawGame, patch.side);
}

export function computeOptimisticMove(
  game: MultiplayerGame,
  input: {
    readonly actorId: string;
    readonly uci: string;
    readonly nowMs: number;
  },
  rules: TurnGames
): MultiplayerGame | null {
  const turns = rules.turnsForPosition(game.fen);
  if (turns === undefined || turns.hands !== undefined) return null;
  if (rules.forPosition(game.fen).setup !== undefined) return null;
  if (awaitingSetups(game)) return null;
  try {
    const moved = playMultiplayerMove(
      game,
      {
        actorId: input.actorId,
        revision: game.revision,
        uci: input.uci,
        nowMs: input.nowMs,
      },
      rules
    ).game;
    return moved.outcome === 'ongoing'
      ? moved
      : { ...moved, outcome: 'ongoing', reason: null, turn: '' };
  } catch {
    return null;
  }
}

export type SearchReconcileUpdate = {
  readonly replacedSearchId?: string | null;
  readonly stoppedSearchId?: string | null;
};

export type OptimisticMatchmaking = {
  readonly search: Accessor<OptimisticSearch | null>;
  readonly game: Accessor<OptimisticGamePatch | null>;
  readonly searchSession: SearchSessionState;
  readonly currentSearchToken: () => number;
  readonly startSearch: (input: {
    readonly requestId: string;
    readonly timeControl: string;
    readonly joinedAtMs: number;
    readonly previousGameId: string | null;
    readonly replacedSearchId?: string | null;
    readonly reconciling?: boolean;
  }) => number;
  readonly stopSearch: (
    stoppedSearchId: string | null,
    options?: { readonly reconciling?: boolean }
  ) => number;
  readonly finishSearchReconcile: (
    token: number,
    update?: SearchReconcileUpdate
  ) => void;
  readonly clearSearch: (token: number) => void;
  readonly settleSearch: (token?: number) => void;
  readonly applyGame: (
    patch:
      | Omit<Extract<OptimisticGamePatch, { kind: 'move' }>, 'token'>
      | Omit<
          Extract<OptimisticGamePatch, { kind: 'offer-draw' | 'decline-draw' }>,
          'token'
        >
      | Omit<
          Extract<
            OptimisticGamePatch,
            { kind: 'offer-rematch' | 'decline-rematch' }
          >,
          'token'
        >
      | Omit<Extract<OptimisticGamePatch, { kind: 'setup' }>, 'token'>
  ) => number;
  readonly clearGame: (token: number) => void;
  readonly settleGame: () => void;
};

function reconciledSearch(
  current: OptimisticSearch | null,
  token: number,
  update?: SearchReconcileUpdate
): OptimisticSearch | null {
  if (current === null || current.token !== token) return current;
  if (current.kind === 'searching') {
    return {
      ...current,
      reconciling: false,
      replacedSearchId:
        update?.replacedSearchId !== undefined
          ? update.replacedSearchId
          : current.replacedSearchId,
    };
  }
  return {
    ...current,
    reconciling: false,
    stoppedSearchId:
      update?.stoppedSearchId !== undefined
        ? update.stoppedSearchId
        : current.stoppedSearchId,
  };
}

export function createOptimisticMatchmaking(): OptimisticMatchmaking {
  const [search, setSearch] = createSignal<OptimisticSearch | null>(null);
  const [game, setGame] = createSignal<OptimisticGamePatch | null>(null);
  const searchSession: SearchSessionState = {
    active: null,
    lastStoppedId: null,
    hadActivity: false,
  };
  let searchSeq = 0;
  let gameSeq = 0;
  return {
    search,
    game,
    searchSession,
    currentSearchToken: () => searchSeq,
    startSearch: (input) => {
      const token = ++searchSeq;
      setSearch({ kind: 'searching', token, ...input });
      return token;
    },
    stopSearch: (stoppedSearchId, options) => {
      const token = ++searchSeq;
      setSearch({
        kind: 'stopping',
        token,
        stoppedSearchId,
        reconciling: options?.reconciling,
      });
      return token;
    },
    finishSearchReconcile: (token, update) => {
      setSearch((current) => reconciledSearch(current, token, update));
    },
    clearSearch: (token) => {
      setSearch((current) => (current?.token === token ? null : current));
    },
    settleSearch: (token) => {
      setSearch((current) => {
        if (current === null) return null;
        if (token !== undefined && current.token !== token) return current;
        if (current.kind === 'searching' && current.reconciling !== true) {
          searchSession.active = null;
        }
        return null;
      });
    },
    applyGame: (patch) => {
      const token = ++gameSeq;
      setGame({ ...patch, token });
      return token;
    },
    clearGame: (token) => {
      setGame((current) => (current?.token === token ? null : current));
    },
    settleGame: () => setGame(null),
  };
}
