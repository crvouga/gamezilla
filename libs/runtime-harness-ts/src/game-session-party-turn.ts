import type { PlayableGame } from '@libs/game-session-harness-ts/harness-game';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import type { PublicGameSession } from './game-session-party-journey';
import { check, JOURNEY_WAIT_MS, tap } from './journey-gestures';

const PUBLIC_SESSION_FIELD_TESTS: Readonly<
  Record<string, (value: unknown) => boolean>
> = {
  position: (value) => typeof value === 'string',
  status: (value) => typeof value === 'string',
  turn: (value) => typeof value === 'string',
  outcome: (value) => typeof value === 'string',
  canMove: (value) => typeof value === 'boolean',
  ply: (value) => Number.isInteger(value),
};

function isPublicGameSession(value: unknown): value is PublicGameSession {
  if (typeof value !== 'object' || value === null) return false;
  const fields: Readonly<Record<string, unknown>> = { ...value };
  return Object.entries(PUBLIC_SESSION_FIELD_TESTS).every(([name, accepts]) =>
    accepts(fields[name])
  );
}

export async function readPublicGameSession(
  ui: Driver
): Promise<PublicGameSession> {
  const raw = await ui.get('game-session-public').attribute('data-state');
  check(raw !== null, 'The game session has no public board state');
  const value: unknown = JSON.parse(raw);
  check(isPublicGameSession(value), 'The public game session is incomplete');
  return value;
}

export function partyMoveContext(view: PublicGameSession | null): string {
  return JSON.stringify(
    view === null
      ? null
      : {
          position: view.position.slice(-400),
          status: view.status.slice(0, 32),
          turn: view.turn.slice(0, 16),
          outcome: view.outcome.slice(0, 80),
          ply: view.ply,
          canMove: view.canMove,
        }
  );
}

async function moveFailure(
  ui: Driver,
  view: PublicGameSession,
  action: string,
  cause: unknown
): Promise<Error> {
  const latest = await readPublicGameSession(ui).catch(() => null);
  return new Error(
    `Party action ${action.slice(0, 80)}; chosen ${partyMoveContext(view)}; latest ${partyMoveContext(latest)}`,
    { cause }
  );
}

async function performObservedMove(
  ui: Driver,
  game: PlayableGame,
  view: PublicGameSession,
  action: string
): Promise<void> {
  try {
    await game.shared.automation.turns.perform(
      ui,
      'game-session-board',
      action
    );
  } catch (cause) {
    throw await moveFailure(ui, view, action, cause);
  }
}

async function failRejectedMove(
  ui: Driver,
  view: PublicGameSession,
  action: string,
  cause: unknown
): Promise<void> {
  const error = ui.get('game-session-error');
  if (await error.isVisible())
    throw await moveFailure(
      ui,
      view,
      action,
      new Error(`Party move rejected: ${await error.text()}`, { cause })
    );
}

const MOVE_ATTEMPTS = 3;
const MOVE_SETTLE_MS = 5_000;

export type PartyTurnProgress = {
  returnedLiveAt: number | null;
  attempted: {
    readonly chosen: PublicGameSession;
    readonly action: string;
  } | null;
};

async function replacedBoard(
  ui: Driver,
  chosen: PublicGameSession
): Promise<PublicGameSession | null> {
  const latest = await readPublicGameSession(ui).catch(() => null);
  return latest !== null &&
    latest.ply === chosen.ply &&
    latest.canMove &&
    latest.position !== chosen.position
    ? latest
    : null;
}

async function playOnSettledBoard(
  ui: Driver,
  game: PlayableGame,
  shown: PublicGameSession,
  progress: PartyTurnProgress
): Promise<void> {
  let view = shown;
  for (let attempt = 1; attempt <= MOVE_ATTEMPTS; attempt += 1) {
    const action = game.shared.automation.turns.choose(
      view.position,
      () => 0.25,
      null
    );
    check(
      action !== null,
      'The active participant has no automated legal action'
    );
    const last = attempt === MOVE_ATTEMPTS;
    const accepted = ui.get(`game-session-review-move-${view.ply + 1}`);
    progress.attempted = { chosen: view, action };
    let performed = false;
    try {
      await performObservedMove(ui, game, view, action);
      performed = true;
      await accepted.expect.visible({
        timeoutMs: last ? JOURNEY_WAIT_MS : MOVE_SETTLE_MS,
      });
      return;
    } catch (error) {
      await failRejectedMove(ui, view, action, error);
      const replaced = last ? null : await replacedBoard(ui, view);
      if (replaced !== null) {
        view = replaced;
        continue;
      }
      if (!performed) throw error;
      if (last) throw await moveFailure(ui, view, action, error);
      try {
        await accepted.expect.visible({ timeoutMs: JOURNEY_WAIT_MS });
      } catch (cause) {
        throw await moveFailure(ui, view, action, cause);
      }
      return;
    }
  }
}

export async function playGameSessionPartyTurn(
  ui: Driver,
  game: PlayableGame,
  expected: PublicGameSession,
  progress: PartyTurnProgress
): Promise<number> {
  progress.attempted = null;
  if (expected.ply > 0)
    await ui
      .get(`game-session-review-move-${expected.ply}`)
      .expect.visible({ timeoutMs: JOURNEY_WAIT_MS });
  let view = await readPublicGameSession(ui);
  if (view.status === 'completed' || view.turn !== expected.turn)
    return view.ply;
  check(view.status === 'active', 'The party game never started');
  if (!view.canMove && progress.returnedLiveAt !== view.ply) {
    if (await ui.get('game-session-back-to-live').isVisible())
      await tap(ui, 'game-session-back-to-live');
    progress.returnedLiveAt = view.ply;
    view = await readPublicGameSession(ui);
  }
  if (
    view.status === 'completed' ||
    view.turn !== expected.turn ||
    !view.canMove
  )
    return view.ply;
  await playOnSettledBoard(ui, game, view, progress);
  return view.ply + 1;
}
