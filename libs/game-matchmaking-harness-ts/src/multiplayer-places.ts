import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import { actorUi, pollUntil } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { playerIdOf } from '@libs/harness-ts/identity';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import sql from '@pkgs/sql-root-shared-ts/sql';

export const MULTIPLAYER_SCREEN = 'multiplayer-screen';

export type MultiplayerOpenedPlace =
  | 'home'
  | 'time-control'
  | 'ratings'
  | 'guide'
  | 'commands'
  | 'moves';

const HOME_OF: Readonly<Record<string, string>> = {
  loading: 'status',
  unavailable: 'status',
  denied: 'status',
  idle: 'home',
  searching: 'searching',
  setup: 'private-setup',
  playing: 'stage',
  finished: 'result',
};

const WAYS: Readonly<
  Record<MultiplayerOpenedPlace, readonly (readonly string[])[]>
> = {
  home: [['multiplayer-open-find']],
  'time-control': [
    ['multiplayer-open-time-control'],
    ['multiplayer-open-find', 'multiplayer-open-time-control'],
  ],
  ratings: [['multiplayer-open-ratings']],
  guide: [
    ['multiplayer-open-guide'],
    ['multiplayer-open-find', 'multiplayer-open-guide'],
  ],
  commands: [['multiplayer-open-commands']],
  moves: [
    ['multiplayer-open-moves'],
    ['multiplayer-open-commands', 'multiplayer-open-moves'],
  ],
};

const COMMANDS: ReadonlySet<string> = new Set([
  'multiplayer-offer-draw',
  'multiplayer-flip-board',
  'multiplayer-abort',
  'multiplayer-resign',
]);

const HUB: ReadonlySet<string> = new Set([
  'multiplayer-find',
  'multiplayer-find-conditions',
  'multiplayer-find-space',
]);

const KEPT: ReadonlySet<string> = new Set([
  'multiplayer-game-record',
  'multiplayer-final-position',
  'multiplayer-moves',
]);

export function multiplayerPlaceHolding(
  testId: string
): MultiplayerOpenedPlace | null {
  if (HUB.has(testId)) return 'home';
  if (testId.startsWith('multiplayer-time-control-')) return 'time-control';
  if (testId === 'multiplayer-rating-change') return null;
  if (testId.startsWith('multiplayer-rating-')) return 'ratings';
  if (testId === 'multiplayer-guide') return 'guide';
  if (COMMANDS.has(testId)) return 'commands';
  if (
    KEPT.has(testId) ||
    testId.startsWith('multiplayer-copy-') ||
    testId.startsWith('multiplayer-review-')
  )
    return 'moves';
  return null;
}

type Shown = { readonly stage: string | null; readonly place: string | null };

async function shown(s: ProductHarness, actor: string): Promise<Shown | null> {
  const screen = (await actorUi(s, actor)).get(MULTIPLAYER_SCREEN);
  if (!(await screen.isVisible())) return null;
  return {
    stage: await screen.attribute('data-stage'),
    place: await screen.attribute('data-place'),
  };
}

const atHome = (at: Shown): boolean =>
  at.stage !== null && HOME_OF[at.stage] === at.place;

export async function multiplayerPlaceShown(
  s: ProductHarness,
  actor: string
): Promise<string | null> {
  return (await shown(s, actor))?.place ?? null;
}

async function moved(
  s: ProductHarness,
  actor: string,
  from: string | null
): Promise<void> {
  await pollUntil(
    s,
    async () =>
      (await multiplayerPlaceShown(s, actor)) === from ? null : true,
    {
      maxMs: 5000,
      stepMs: 1,
      description: `${actor} leaving ${from ?? 'nowhere'}`,
    }
  );
}

export async function leaveMultiplayerPlace(
  s: ProductHarness,
  actor: string
): Promise<void> {
  const at = await shown(s, actor);
  if (at === null || atHome(at)) return;
  const back =
    at.place === 'commands' ? 'multiplayer-commands-close' : Handles.navBack;
  await (await actorUi(s, actor)).get(back).tap();
  await moved(s, actor, at.place);
}

export async function returnToMultiplayerHome(
  s: ProductHarness,
  actor: string
): Promise<void> {
  for (let step = 0; step < 3; step++) {
    const at = await shown(s, actor);
    if (at === null || atHome(at)) return;
    await leaveMultiplayerPlace(s, actor);
  }
}

export type MultiplayerPress = 'tap' | 'enter';

async function follow(
  s: ProductHarness,
  actor: string,
  way: readonly string[],
  press: MultiplayerPress
): Promise<boolean> {
  const ui = await actorUi(s, actor);
  for (const row of way) {
    const from = await multiplayerPlaceShown(s, actor);
    if (!(await ui.get(row).isVisible())) return false;
    try {
      if (press === 'enter') await ui.get(row).key('enter');
      else await ui.get(row).tap();
    } catch (error) {
      if (error instanceof Error)
        error.message += `; afterwards ${await describeMatchedGame(s, actor)}`;
      throw error;
    }
    await moved(s, actor, from);
  }
  return true;
}

export async function describeMatchedGame(
  s: ProductHarness,
  actor: string
): Promise<string> {
  try {
    const at = await shown(s, actor);
    const screen =
      at === null
        ? 'off finding an opponent'
        : `stage=${String(at.stage)} place=${String(at.place)}`;
    const owner = await playerIdOf(s, actor);
    if (owner === null) return `${screen}; no player`;
    type Row = Pick<
      MultiplayerGame,
      'outcome' | 'reason' | 'revision' | 'clock_at_ms'
    >;
    const [game] = await s.harness.serverSql.sqlClient.query(sql<Row>`
      SELECT g.outcome, g.reason, g.revision, g.clock_at_ms
      FROM chess_multiplayer_games AS g
      JOIN chess_multiplayer_players AS p ON p.game_id = g.id
      WHERE p.owner_id = ${owner} AND g.deleted_at IS NULL
      ORDER BY g.clock_at_ms DESC LIMIT 1
    `);
    if (game === undefined) return `${screen}; no matched game on the server`;
    const since =
      game.clock_at_ms === null
        ? 'no wait'
        : `${String(s.harness.clock.now() - game.clock_at_ms)}ms since its wait began`;
    return `${screen}; server game ${game.outcome} (${String(game.reason)}) at revision ${String(game.revision)}, ${since}`;
  } catch (cause) {
    return `unreadable (${String(cause)})`;
  }
}

async function openFromHere(
  s: ProductHarness,
  actor: string,
  place: MultiplayerOpenedPlace,
  press: MultiplayerPress
): Promise<boolean> {
  const ui = await actorUi(s, actor);
  for (const way of WAYS[place]) {
    if (!(await ui.get(way[0] ?? '').isVisible())) continue;
    if (await follow(s, actor, way, press)) return true;
    await returnToMultiplayerHome(s, actor);
  }
  return false;
}

export async function openMultiplayerPlace(
  s: ProductHarness,
  actor: string,
  place: MultiplayerOpenedPlace,
  press: MultiplayerPress = 'tap'
): Promise<'shown' | 'opened' | 'unreachable'> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const at = await shown(s, actor);
    if (at === null) return 'unreachable';
    if (at.place === place) return attempt === 0 ? 'shown' : 'opened';
    if (await openFromHere(s, actor, place, press)) return 'opened';
    const here = await shown(s, actor);
    if (here === null || atHome(here)) return 'unreachable';
    await leaveMultiplayerPlace(s, actor);
  }
  return 'unreachable';
}

export async function onMultiplayerPlace<T>(
  s: ProductHarness,
  actor: string,
  place: MultiplayerOpenedPlace | null,
  read: () => Promise<T>
): Promise<T> {
  if (place === null) return read();
  const how = await openMultiplayerPlace(s, actor, place);
  try {
    return await read();
  } finally {
    if (how === 'opened') await returnToMultiplayerHome(s, actor);
  }
}

export async function showMultiplayerMoveList(
  s: ProductHarness,
  actor: string
): Promise<boolean> {
  return (await openMultiplayerPlace(s, actor, 'moves')) === 'opened';
}

export async function tapMultiplayerControl(
  s: ProductHarness,
  actor: string,
  testId: string
): Promise<void> {
  const ui = await actorUi(s, actor);
  const place = multiplayerPlaceHolding(testId);
  if (place !== null && !(await ui.get(testId).isVisible()))
    await openMultiplayerPlace(s, actor, place);
  await ui.get(testId).tap();
}
