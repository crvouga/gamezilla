import { actorUi } from '@libs/harness-ts/actor-ui';
import type { HarnessActor, ProductHarness } from '@libs/harness-ts/harness';
import { bringToFront } from '@libs/harness-ts/observations';
import { onMultiplayerPlace } from './multiplayer-places';

const SEAT_IDS = ['multiplayer-seat-near', 'multiplayer-seat-far'] as const;

async function wonBy(
  ui: HarnessActor['ui'],
  side: string
): Promise<string | undefined> {
  let won: string | undefined;
  for (const seatId of SEAT_IDS) {
    const seat = ui.get(seatId);
    if ((await seat.attribute('data-side')) !== side) continue;
    const name = ((await seat.text()) ?? '')
      .toLowerCase()
      .match(/(alice|bob)/)?.[1];
    if (name !== undefined) won = `${name} won`;
  }
  return won;
}

async function resultOf(
  ui: HarnessActor['ui'],
  outcome: string | null,
  announcement: string
): Promise<string> {
  if (outcome === 'ongoing') return 'unfinished';
  if (outcome === 'aborted' && announcement.includes('aborted'))
    return 'aborted';
  if (
    (outcome === 'white' || outcome === 'black') &&
    /\b(won|lost)\b/.test(announcement)
  )
    return (await wonBy(ui, outcome)) ?? 'missing';
  return 'missing';
}

export async function multiplayerEndingView(s: ProductHarness, actor: string) {
  await bringToFront(s, actor);
  const ui = await actorUi(s, actor);
  const board = ui.get('multiplayer-game');
  const outcome = await board.attribute('data-outcome');
  const announcement =
    outcome === 'ongoing'
      ? ''
      : ((await ui.get('multiplayer-announcement').text()) ?? '');
  const result = await resultOf(ui, outcome, announcement);
  const gameId = await board.attribute('data-game-id');
  const position = await board.attribute('data-shown-position');
  const leaving = await onMultiplayerPlace(s, actor, 'commands', async () => ({
    abortOffered: await ui.get('multiplayer-abort').isVisible(),
    resignOffered: await ui.get('multiplayer-resign').isVisible(),
  }));
  return { result, gameId, position, ...leaving };
}

export async function multiplayerEndings(s: ProductHarness) {
  const people = ['alice', 'bob'] as const;
  const views = [];
  for (const person of people)
    views.push([person, await multiplayerEndingView(s, person)] as const);
  return {
    resultShown: new Map(views.map(([person, view]) => [person, view.result])),
    abortOffered: new Set(
      views.filter(([, view]) => view.abortOffered).map(([person]) => person)
    ),
    resignOffered: new Set(
      views.filter(([, view]) => view.resignOffered).map(([person]) => person)
    ),
  };
}
