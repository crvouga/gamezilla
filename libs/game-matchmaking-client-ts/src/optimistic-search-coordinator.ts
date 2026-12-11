import { opponentSearchId } from '@libs/game-matchmaking-search-shared-ts/search-config';
import { findNewOpponentMutation } from '@libs/game-matchmaking-shared-ts/find-new-opponent-mutation';
import { findOpponentMutation } from '@libs/game-matchmaking-shared-ts/find-opponent-mutation';
import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import { stopFindingOpponentMutation } from '@libs/game-matchmaking-shared-ts/stop-finding-opponent-mutation';
import type { Mutation } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type {
  ActiveSearchSession,
  OptimisticMatchmaking,
  OptimisticSearchRow,
  SearchSessionState,
} from './optimistic-matchmaking';

export type OptimisticCommandPort = {
  readonly send: <A>(mutation: Mutation<A>, args: A) => Promise<void>;
  readonly spaceId: () => string;
  readonly requestId: () => string;
  readonly online: () => boolean;
  readonly now: () => number;
  readonly refresh: () => Promise<void>;
  readonly clearError?: (() => void) | undefined;
  readonly optimistic: OptimisticMatchmaking | undefined;
};

export type OptimisticReadPort = {
  readonly myId: () => string;
  readonly rawGame: () => MultiplayerGame | null;
  readonly rawSearch: () => OptimisticSearchRow | null;
};

type SearchingGoal = {
  readonly kind: 'searching';
  readonly token: number;
  readonly mode: 'find' | 'new-opponent';
  readonly timeControl: string;
  readonly gameId: string | null;
  readonly requestId: string;
  readonly previousGameId: string | null;
  readonly reads: OptimisticReadPort;
  readonly commands: OptimisticCommandPort;
  readonly deferred: PromiseWithResolvers<void>;
};

type StoppingGoal = {
  readonly kind: 'stopping';
  readonly token: number;
  readonly reads: OptimisticReadPort;
  readonly commands: OptimisticCommandPort;
  readonly deferred: PromiseWithResolvers<void>;
};

type SearchGoal = SearchingGoal | StoppingGoal;

type CoordinatorQueue = {
  desired: SearchGoal | null;
  inFlightToken: number | null;
  running: boolean;
};

const MAX_RECONCILE_STEPS = 128;
const queues = new WeakMap<OptimisticMatchmaking, CoordinatorQueue>();

function queueFor(optimistic: OptimisticMatchmaking): CoordinatorQueue {
  const existing = queues.get(optimistic);
  if (existing !== undefined) return existing;
  const created: CoordinatorQueue = {
    desired: null,
    inFlightToken: null,
    running: false,
  };
  queues.set(optimistic, created);
  return created;
}

function isSuperseded(queue: CoordinatorQueue, goal: SearchGoal): boolean {
  return queue.desired !== null && queue.desired.token !== goal.token;
}

function liveWaitingRaw(
  session: SearchSessionState,
  reads: OptimisticReadPort
): OptimisticSearchRow | null {
  const raw = reads.rawSearch();
  if (raw?.standing !== 'waiting') return null;
  return raw.search_id === session.lastStoppedId ? null : raw;
}

function liveActiveSession(
  active: ActiveSearchSession | null,
  reads: OptimisticReadPort
): ActiveSearchSession | null {
  if (active === null) return null;
  const raw = reads.rawSearch();
  if (raw !== null && raw.search_id === active.expectedSearchId) {
    return raw.standing === 'waiting' ? active : null;
  }
  const game = reads.rawGame();
  if (
    game !== null &&
    game.outcome === 'ongoing' &&
    game.id !== active.previousGameId
  ) {
    return null;
  }
  return active;
}

function finishSuperseded(goal: SearchGoal, clearFailure: boolean): boolean {
  if (clearFailure) goal.commands.clearError?.();
  goal.deferred.resolve();
  return false;
}

function failGoal(
  optimistic: OptimisticMatchmaking,
  queue: CoordinatorQueue,
  goal: SearchGoal,
  error: unknown
): boolean {
  if (isSuperseded(queue, goal)) return finishSuperseded(goal, true);
  optimistic.clearSearch(goal.token);
  queue.desired = null;
  goal.deferred.reject(error);
  return true;
}

function matchedNewGame(
  reads: OptimisticReadPort,
  previousGameId: string | null
): boolean {
  const game = reads.rawGame();
  return (
    game !== null && game.outcome === 'ongoing' && game.id !== previousGameId
  );
}

function stopTargetAfterRefresh(
  session: SearchSessionState,
  reads: OptimisticReadPort,
  tracked: ActiveSearchSession
): { readonly searchId: string | null } {
  const after = reads.rawSearch();
  if (after !== null && after.search_id !== session.lastStoppedId) {
    if (after.standing === 'waiting') return { searchId: after.search_id };
    session.active = null;
    return { searchId: null };
  }
  if (matchedNewGame(reads, tracked.previousGameId)) {
    session.active = null;
    return { searchId: null };
  }
  return { searchId: tracked.expectedSearchId };
}

async function resolveStopTarget(
  session: SearchSessionState,
  queue: CoordinatorQueue,
  goal: SearchGoal
): Promise<'superseded' | { readonly searchId: string | null }> {
  const waiting = liveWaitingRaw(session, goal.reads);
  if (waiting !== null) return { searchId: waiting.search_id };
  const tracked = liveActiveSession(session.active, goal.reads);
  if (tracked !== null) {
    await goal.commands.refresh();
    if (isSuperseded(queue, goal)) return 'superseded';
    return stopTargetAfterRefresh(session, goal.reads, tracked);
  }
  if (session.hadActivity) return { searchId: null };
  return { searchId: goal.reads.rawSearch()?.search_id ?? 'no-search' };
}

async function stopServerSearch(
  session: SearchSessionState,
  goal: SearchGoal,
  searchId: string
): Promise<void> {
  await goal.commands.send(stopFindingOpponentMutation, {
    searchId,
    requestId: goal.commands.requestId(),
  });
  session.hadActivity = true;
  session.active = null;
  session.lastStoppedId = searchId;
  if (goal.reads.rawSearch()?.standing === 'waiting') {
    await goal.commands.refresh();
  }
}

async function runStoppingStep(
  optimistic: OptimisticMatchmaking,
  queue: CoordinatorQueue,
  goal: StoppingGoal
): Promise<boolean> {
  const session = optimistic.searchSession;
  const resolved = await resolveStopTarget(session, queue, goal);
  if (resolved === 'superseded') return finishSuperseded(goal, false);
  if (resolved.searchId !== null) {
    try {
      await stopServerSearch(session, goal, resolved.searchId);
    } catch (error) {
      return failGoal(optimistic, queue, goal, error);
    }
  }
  if (isSuperseded(queue, goal)) return finishSuperseded(goal, false);
  optimistic.finishSearchReconcile(goal.token, {
    stoppedSearchId: resolved.searchId ?? session.lastStoppedId,
  });
  queue.desired = null;
  goal.deferred.resolve();
  return true;
}

async function stopMismatchedSearch(
  optimistic: OptimisticMatchmaking,
  queue: CoordinatorQueue,
  goal: SearchingGoal
): Promise<'proceed' | 'superseded' | 'failed'> {
  const session = optimistic.searchSession;
  const resolved = await resolveStopTarget(session, queue, goal);
  if (resolved === 'superseded') return 'superseded';
  if (resolved.searchId === null) return 'proceed';
  try {
    await stopServerSearch(session, goal, resolved.searchId);
    return isSuperseded(queue, goal) ? 'superseded' : 'proceed';
  } catch (error) {
    return failGoal(optimistic, queue, goal, error) ? 'failed' : 'superseded';
  }
}

async function refreshStaleWaiting(
  queue: CoordinatorQueue,
  goal: SearchingGoal
): Promise<'proceed' | 'superseded'> {
  if (goal.reads.rawSearch()?.standing !== 'waiting') return 'proceed';
  await goal.commands.refresh();
  return isSuperseded(queue, goal) ? 'superseded' : 'proceed';
}

async function clearPriorSearchForBegin(
  optimistic: OptimisticMatchmaking,
  queue: CoordinatorQueue,
  goal: SearchingGoal
): Promise<'proceed' | 'reuse' | 'superseded' | 'failed'> {
  const session = optimistic.searchSession;
  const waiting = liveWaitingRaw(session, goal.reads);
  const tracked = liveActiveSession(session.active, goal.reads);
  if (waiting === null && tracked === null) {
    return refreshStaleWaiting(queue, goal);
  }
  const existingControl = waiting?.time_control ?? tracked?.timeControl ?? null;
  if (goal.mode === 'find' && existingControl === goal.timeControl) {
    return 'reuse';
  }
  return stopMismatchedSearch(optimistic, queue, goal);
}

async function sendStartMutation(goal: SearchingGoal): Promise<void> {
  if (goal.mode === 'new-opponent') {
    await goal.commands.send(findNewOpponentMutation, {
      spaceId: goal.commands.spaceId(),
      gameId: goal.gameId ?? 'no-game',
      requestId: goal.requestId,
    });
    return;
  }
  await goal.commands.send(findOpponentMutation, {
    spaceId: goal.commands.spaceId(),
    timeControl: goal.timeControl,
    requestId: goal.requestId,
  });
}

async function runSearchingStep(
  optimistic: OptimisticMatchmaking,
  queue: CoordinatorQueue,
  goal: SearchingGoal
): Promise<boolean> {
  const session = optimistic.searchSession;
  session.hadActivity = true;
  const preparation = await clearPriorSearchForBegin(optimistic, queue, goal);
  if (preparation === 'failed') return true;
  if (preparation === 'superseded') return finishSuperseded(goal, false);
  if (preparation === 'reuse') {
    if (isSuperseded(queue, goal)) return finishSuperseded(goal, false);
    optimistic.finishSearchReconcile(goal.token, {
      replacedSearchId: session.lastStoppedId,
    });
    queue.desired = null;
    goal.deferred.resolve();
    return true;
  }
  try {
    await sendStartMutation(goal);
  } catch (error) {
    return failGoal(optimistic, queue, goal, error);
  }
  session.active = {
    expectedSearchId: opponentSearchId(goal.reads.myId(), goal.requestId),
    timeControl: goal.timeControl,
    previousGameId: goal.previousGameId,
  };
  if (isSuperseded(queue, goal)) return finishSuperseded(goal, false);
  optimistic.finishSearchReconcile(goal.token, {
    replacedSearchId: session.lastStoppedId,
  });
  queue.desired = null;
  goal.deferred.resolve();
  return true;
}

async function drainSearchGoals(
  optimistic: OptimisticMatchmaking,
  queue: CoordinatorQueue
): Promise<void> {
  queue.running = true;
  try {
    for (let step = 0; step < MAX_RECONCILE_STEPS; step += 1) {
      const goal = queue.desired;
      if (goal === null) break;
      queue.inFlightToken = goal.token;
      const done =
        goal.kind === 'searching'
          ? await runSearchingStep(optimistic, queue, goal)
          : await runStoppingStep(optimistic, queue, goal);
      queue.inFlightToken = null;
      if (done) break;
    }
  } finally {
    queue.inFlightToken = null;
    queue.running = false;
  }
}

function enqueueSearchGoal(
  optimistic: OptimisticMatchmaking,
  goal: SearchGoal
): Promise<void> {
  const queue = queueFor(optimistic);
  const previous = queue.desired;
  queue.desired = goal;
  if (previous !== null && queue.inFlightToken !== previous.token) {
    previous.deferred.resolve();
  }
  if (!queue.running) void drainSearchGoals(optimistic, queue);
  return goal.deferred.promise;
}

function replacedSearchIdForBegin(
  optimistic: OptimisticMatchmaking,
  reads: OptimisticReadPort
): string | null {
  const current = optimistic.search();
  if (current?.kind === 'stopping' && current.stoppedSearchId !== null) {
    return current.stoppedSearchId;
  }
  if (optimistic.searchSession.lastStoppedId !== null) {
    return optimistic.searchSession.lastStoppedId;
  }
  const raw = reads.rawSearch();
  return raw?.standing === 'waiting' && queueFor(optimistic).running
    ? raw.search_id
    : null;
}

export async function runOptimisticBegin(
  reads: OptimisticReadPort,
  commands: OptimisticCommandPort,
  input: { readonly timeControl: string; readonly requestId: string }
): Promise<void> {
  const optimistic = commands.optimistic;
  if (optimistic === undefined || !commands.online()) {
    await commands.send(findOpponentMutation, {
      spaceId: commands.spaceId(),
      timeControl: input.timeControl,
      requestId: input.requestId,
    });
    return;
  }
  const previousGameId = reads.rawGame()?.id ?? null;
  const token = optimistic.startSearch({
    requestId: input.requestId,
    timeControl: input.timeControl,
    joinedAtMs: commands.now(),
    previousGameId,
    replacedSearchId: replacedSearchIdForBegin(optimistic, reads),
    reconciling: true,
  });
  await enqueueSearchGoal(optimistic, {
    kind: 'searching',
    token,
    mode: 'find',
    timeControl: input.timeControl,
    gameId: null,
    requestId: input.requestId,
    previousGameId,
    reads,
    commands,
    deferred: Promise.withResolvers<void>(),
  });
}

export async function runOptimisticStop(
  reads: OptimisticReadPort,
  commands: OptimisticCommandPort
): Promise<void> {
  const optimistic = commands.optimistic;
  const raw = reads.rawSearch();
  if (optimistic === undefined || !commands.online()) {
    await commands.send(stopFindingOpponentMutation, {
      searchId: raw?.search_id ?? 'no-search',
      requestId: commands.requestId(),
    });
    return;
  }
  const waiting = liveWaitingRaw(optimistic.searchSession, reads);
  const stoppedSearchId =
    waiting?.search_id ??
    optimistic.searchSession.active?.expectedSearchId ??
    null;
  const token = optimistic.stopSearch(stoppedSearchId, { reconciling: true });
  await enqueueSearchGoal(optimistic, {
    kind: 'stopping',
    token,
    reads,
    commands,
    deferred: Promise.withResolvers<void>(),
  });
}

export async function runOptimisticNewOpponent(
  reads: OptimisticReadPort,
  commands: OptimisticCommandPort
): Promise<void> {
  const raw = reads.rawGame();
  const requestId = commands.requestId();
  const optimistic = commands.optimistic;
  if (
    optimistic === undefined ||
    !commands.online() ||
    raw === null ||
    raw.time_control === null
  ) {
    await commands.send(findNewOpponentMutation, {
      spaceId: commands.spaceId(),
      gameId: raw?.id ?? 'no-game',
      requestId,
    });
    return;
  }
  const token = optimistic.startSearch({
    requestId,
    timeControl: raw.time_control,
    joinedAtMs: commands.now(),
    previousGameId: raw.id,
    replacedSearchId: replacedSearchIdForBegin(optimistic, reads),
    reconciling: true,
  });
  await enqueueSearchGoal(optimistic, {
    kind: 'searching',
    token,
    mode: 'new-opponent',
    timeControl: raw.time_control,
    gameId: raw.id,
    requestId,
    previousGameId: raw.id,
    reads,
    commands,
    deferred: Promise.withResolvers<void>(),
  });
}
