import type { ProductHarness } from '@libs/harness-ts/harness';
import { multiplayerRefusalCode } from './multiplayer-commands';
import { opponentSearchPresentation } from './multiplayer-presentation';
import { present } from './present-value';

const identities = new WeakMap<ProductHarness, Map<string, number>>();
const REASONS: Readonly<Record<string, string>> = {
  OFFLINE: 'connection needed',
  CHESS_ALREADY_LOOKING: 'already seeking',
  CHESS_NO_SEARCH: 'no search',
  limit_reached: 'finish first',
};

type Presentation = Awaited<ReturnType<typeof opponentSearchPresentation>>;

function playNumberOf(ids: ReadonlyMap<string, number>, view: Presentation) {
  if (view.gameId === null) return 0;
  return present(ids.get(view.gameId), 'ids.get(view.gameId)');
}

function clockChoiceShownOf(view: Presentation): boolean {
  return (
    view.clockChoices.length > 0 ||
    view.whiteClock !== null ||
    view.blackClock !== null ||
    view.clockDetail !== null
  );
}

function opponentRatingOf(view: Presentation): string {
  return /\((\d+\??)\)\s*$/.exec(view.opponent ?? '')?.[1] ?? '';
}

function oppositeSidesOf(view: Presentation): boolean {
  return (
    view.nearSide !== null &&
    view.farSide !== null &&
    view.nearSide !== view.farSide &&
    view.nearPlayer !== view.farPlayer
  );
}

async function refusalOf(
  s: ProductHarness,
  person: string,
  view: Presentation
): Promise<string> {
  const code = await multiplayerRefusalCode(s, person);
  if (code !== null) return REASONS[code] ?? code;
  return view.error?.includes('needs a connection') === true
    ? 'connection needed'
    : '';
}

export async function opponentSearchObservation(
  s: ProductHarness,
  people: readonly string[]
) {
  const ids = identities.get(s) ?? new Map<string, number>();
  identities.set(s, ids);
  const seeking = new Map<string, boolean>();
  const playNumber = new Map<string, number>();
  const clockChoiceShown = new Map<string, boolean>();
  const opponentRating = new Map<string, string>();
  const oppositeSides = new Map<string, boolean>();
  const refusal = new Map<string, string>();
  for (const person of people) {
    const view = await opponentSearchPresentation(s, person);
    if (view.gameId !== null && !ids.has(view.gameId))
      ids.set(view.gameId, ids.size + 1);
    seeking.set(person, view.seeking);
    playNumber.set(person, playNumberOf(ids, view));
    clockChoiceShown.set(person, clockChoiceShownOf(view));
    opponentRating.set(person, opponentRatingOf(view));
    oppositeSides.set(person, oppositeSidesOf(view));
    refusal.set(person, await refusalOf(s, person, view));
  }
  return {
    seeking,
    playNumber,
    clockChoiceShown,
    opponentRating,
    oppositeSides,
    refusal,
  };
}
