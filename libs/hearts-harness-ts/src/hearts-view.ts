import { GAME_SESSION_BOARD } from '@libs/game-session-harness-ts/game-session-moves';
import { gameSessionSeatName } from '@libs/game-session-harness-ts/game-session-reads';
import {
  type GameSessionScreen,
  readGameSessionScreen,
} from '@libs/game-session-harness-ts/game-session-screen';
import { actorPage } from '@libs/harness-ts/actor-page';
import { actorUi } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { actorHtml, bringToFront } from '@libs/harness-ts/observations';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import {
  type HeartsTableShown,
  heartsTableShownIn,
} from './hearts-table-shown';

export type {
  HeartsCardShown,
  HeartsSeatShown,
  HeartsTableShown,
} from './hearts-table-shown';

const SIDES: readonly GameSide[] = ['white', 'black', 'red', 'blue'];

export type HeartsView = HeartsTableShown & {
  readonly screen: GameSessionScreen;
  readonly committed: readonly GameSide[];
  readonly standIns: readonly GameSide[];
  readonly told: string;
  readonly page: string;
};

async function shownText(
  s: ProductHarness,
  actor: string,
  testId: string
): Promise<string | null> {
  const node = (await actorUi(s, actor)).get(testId);
  return (await node.isVisible()) ? ((await node.text()) ?? '') : null;
}

async function badged(
  s: ProductHarness,
  actor: string,
  badge: string
): Promise<GameSide[]> {
  const shown: GameSide[] = [];
  for (const side of SIDES)
    if ((await shownText(s, actor, `game-session-${side}-${badge}`)) !== null)
      shown.push(side);
  return shown;
}

export async function heartsView(
  s: ProductHarness,
  actor: string
): Promise<HeartsView> {
  await actorUi(s, actor);
  await bringToFront(s, actor);
  const screen = await readGameSessionScreen(s, actor);
  if (screen === null) throw new Error(`${actor} sees no Hearts game`);
  const html = (await actorHtml(s, actor)) ?? '';
  return {
    ...heartsTableShownIn(html, GAME_SESSION_BOARD),
    screen,
    committed: await badged(s, actor, 'committed'),
    standIns: await badged(s, actor, 'stand-in'),
    told: (await shownText(s, actor, 'game-session-error')) ?? '',
    page: html,
  };
}

export async function heartsTrickWinnerShown(
  s: ProductHarness,
  actor: string,
  side: GameSide,
  card: string
): Promise<boolean> {
  const view = await heartsView(s, actor);
  const name = (await gameSessionSeatName(s, actor, side))?.trim() ?? '';
  const winner = view.screen.mySide === side ? 'You' : name;
  return (
    name !== '' &&
    view.seats[side]?.played === card &&
    view.center.startsWith(`${winner} took the trick with `)
  );
}

export async function heartsHeard(
  s: ProductHarness,
  actor: string
): Promise<string> {
  const page = await actorPage(s, actor);
  const regions = page.querySelectorAll(
    `[data-actor="${actor}"] [aria-live="polite"], [data-actor="${actor}"] [role="status"]`
  );
  return [...regions]
    .filter(
      (region) => region.closest('[aria-hidden="true"], [hidden]') === null
    )
    .map((region) => (region.textContent ?? '').trim())
    .filter((text) => text !== '')
    .join('\n');
}
