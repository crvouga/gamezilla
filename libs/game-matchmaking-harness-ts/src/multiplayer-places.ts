import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import { actorUi, pollUntil } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { playerIdOf } from '@libs/harness-ts/identity';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import sql from '@pkgs/sql-root-shared-ts/sql';

export const MULTIPLAYER_SCREEN = 'multiplayer-screen';

export type MultiplayerSheet = 'commands' | 'moves';

export type MultiplayerOpenedPlace = 'home' | MultiplayerSheet;

const CLOSE: Readonly<Record<MultiplayerSheet, string>> = {
  commands: 'multiplayer-commands-close',
  moves: 'multiplayer-moves-close',
};

const WAYS: Readonly<Record<MultiplayerSheet, readonly (readonly string[])[]>> =
  {
    commands: [['multiplayer-open-commands']],
    moves: [
      ['multiplayer-open-moves'],
      ['multiplayer-all-moves'],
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
  'multiplayer-guide',
]);

const KEPT: ReadonlySet<string> = new Set([
  'multiplayer-game-record',
  'multiplayer-final-position',
  'multiplayer-moves',
]);

export function multiplayerPlaceHolding(
  testId: string
): MultiplayerOpenedPlace | null {
  if (HUB.has(testId) || testId.startsWith('multiplayer-time-control-'))
    return 'home';
  if (testId === 'multiplayer-rating-change') return null;
  if (testId.startsWith('multiplayer-rating-')) return 'home';
  if (COMMANDS.has(testId)) return 'commands';
  if (
    KEPT.has(testId) ||
    testId.startsWith('multiplayer-copy-') ||
    testId.startsWith('multiplayer-review-')
  )
    return 'moves';
  return null;
}

async function stageShown(
  s: ProductHarness,
  actor: string
): Promise<string | null> {
  const screen = (await actorUi(s, actor)).get(MULTIPLAYER_SCREEN);
  if (!(await screen.isVisible())) return null;
  return screen.attribute('data-stage');
}

async function shows(
  s: ProductHarness,
  actor: string,
  testId: string,
  shown: boolean
): Promise<void> {
  const ui = await actorUi(s, actor);
  await pollUntil(
    s,
    async () => ((await ui.get(testId).isVisible()) === shown ? true : null),
    {
      maxMs: 5000,
      stepMs: 1,
      description: `${testId} ${shown ? 'shown' : 'gone'} for ${actor}`,
    }
  );
}

async function sheetShown(
  s: ProductHarness,
  actor: string
): Promise<MultiplayerSheet | null> {
  const ui = await actorUi(s, actor);
  for (const sheet of ['commands', 'moves'] as const)
    if (await ui.get(CLOSE[sheet]).isVisible()) return sheet;
  return null;
}

export async function multiplayerPlaceShown(
  s: ProductHarness,
  actor: string
): Promise<string | null> {
  return (await sheetShown(s, actor)) ?? (await stageShown(s, actor));
}

export async function returnToMultiplayerHome(
  s: ProductHarness,
  actor: string
): Promise<void> {
  const sheet = await sheetShown(s, actor);
  if (sheet === null) return;
  await (await actorUi(s, actor)).get(CLOSE[sheet]).tap();
  await shows(s, actor, CLOSE[sheet], false);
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
    if (!(await ui.get(row).isVisible())) return false;
    try {
      if (press === 'enter') await ui.get(row).key('enter');
      else await ui.get(row).tap();
    } catch (error) {
      if (error instanceof Error)
        error.message += `; afterwards ${await describeMatchedGame(s, actor)}`;
      throw error;
    }
  }
  return true;
}

export async function describeMatchedGame(
  s: ProductHarness,
  actor: string
): Promise<string> {
  try {
    const stage = await stageShown(s, actor);
    const screen =
      stage === null ? 'off finding an opponent' : `stage=${stage}`;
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

async function openSetup(
  s: ProductHarness,
  actor: string
): Promise<'shown' | 'opened' | 'unreachable'> {
  const stage = await stageShown(s, actor);
  if (stage === 'idle') return 'shown';
  if (stage !== 'finished') return 'unreachable';
  await returnToMultiplayerHome(s, actor);
  const ui = await actorUi(s, actor);
  if (await ui.get('game-result-close').isVisible()) {
    await ui.get('game-result-close').tap();
    await shows(s, actor, 'game-result-close', false);
  }
  await ui.get(Handles.navBack).tap();
  await pollUntil(
    s,
    async () => ((await stageShown(s, actor)) === 'finished' ? null : true),
    { maxMs: 5000, stepMs: 1, description: `${actor} putting the result away` }
  );
  return (await stageShown(s, actor)) === 'idle' ? 'shown' : 'unreachable';
}

async function openSheet(
  s: ProductHarness,
  actor: string,
  sheet: MultiplayerSheet,
  press: MultiplayerPress
): Promise<'shown' | 'opened' | 'unreachable'> {
  const shown = await sheetShown(s, actor);
  if (shown === sheet) return 'shown';
  await returnToMultiplayerHome(s, actor);
  const ui = await actorUi(s, actor);
  for (const way of WAYS[sheet]) {
    if (!(await ui.get(way[0] ?? '').isVisible())) continue;
    if (!(await follow(s, actor, way, press))) continue;
    await shows(s, actor, CLOSE[sheet], true);
    return 'opened';
  }
  return 'unreachable';
}

export async function openMultiplayerPlace(
  s: ProductHarness,
  actor: string,
  place: MultiplayerOpenedPlace,
  press: MultiplayerPress = 'tap'
): Promise<'shown' | 'opened' | 'unreachable'> {
  if (place === 'commands' || place === 'moves')
    return openSheet(s, actor, place, press);
  return openSetup(s, actor);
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
