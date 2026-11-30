import { actorUi, pollUntil } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { Handles } from '@libs/test-ids-shared-ts/handles';

const WAIT_MS = 15_000;
const POLL_MS = 100;

export const FEED_SETTING_ROW = {
  'feed-target': 'chess-puzzle-feed-row-target',
  'feed-history': 'chess-puzzle-feed-row-history',
  'feed-themes': Handles.chessPuzzleFeedThemeTrigger,
  'feed-advance': 'chess-puzzle-feed-row-advance',
} as const;

export type FeedSettingPlace = keyof typeof FEED_SETTING_ROW;

const LINE_OPEN = 'chess-puzzle-line-open';

export type PuzzlePlaceSeen = {
  readonly stage: string;
  readonly place: string;
};

export async function readPuzzlePlace(
  s: ProductHarness,
  actorId: string
): Promise<PuzzlePlaceSeen | null> {
  const ui = await actorUi(s, actorId);
  const shell = ui.get(Handles.chessPuzzlePlayScreen);
  if (!(await shell.isVisible())) return null;
  const stage = await shell.attribute('data-stage');
  const place = await shell.attribute('data-place');
  return stage === null || place === null ? null : { stage, place };
}

function isFeedPlace(place: string): boolean {
  return place === 'feed' || place.startsWith('feed-');
}

function isHomePlace(place: string): boolean {
  return place === 'status' || place === 'play' || place === 'result';
}

async function waitPlace(
  s: ProductHarness,
  actorId: string,
  wanted: (seen: PuzzlePlaceSeen) => boolean,
  description: string
): Promise<PuzzlePlaceSeen> {
  return pollUntil(
    s,
    async () => {
      const seen = await readPuzzlePlace(s, actorId);
      return seen !== null && wanted(seen) ? seen : null;
    },
    { maxMs: WAIT_MS, stepMs: POLL_MS, description }
  );
}

async function stepBack(
  s: ProductHarness,
  actorId: string,
  from: PuzzlePlaceSeen
): Promise<PuzzlePlaceSeen> {
  const ui = await actorUi(s, actorId);
  await ui.get(Handles.navBack).tap({ timeoutMs: WAIT_MS });
  return waitPlace(
    s,
    actorId,
    (seen) => seen.place !== from.place || seen.stage !== from.stage,
    `back from ${from.place}`
  );
}

export async function showPuzzleHome(
  s: ProductHarness,
  actorId: string
): Promise<PuzzlePlaceSeen | null> {
  let seen = await readPuzzlePlace(s, actorId);
  for (let steps = 0; steps < 3; steps += 1) {
    if (seen === null || isHomePlace(seen.place)) return seen;
    seen = await stepBack(s, actorId, seen);
  }
  return seen;
}

export async function openPuzzleLine(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  const here = await readPuzzlePlace(s, actorId);
  if (here?.place === 'line') return;
  const home = await showPuzzleHome(s, actorId);
  const ui = await actorUi(s, actorId);
  const way =
    home?.place === 'result' ? Handles.chessPuzzleSummaryClose : LINE_OPEN;
  await ui.get(way).tap({ timeoutMs: WAIT_MS });
  await waitPlace(s, actorId, (seen) => seen.place === 'line', 'the line');
}

export async function openPuzzleFeed(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  let here = await readPuzzlePlace(s, actorId);
  if (here?.place === 'feed') return;
  if (here !== null && isFeedPlace(here.place)) {
    await stepBack(s, actorId, here);
    return;
  }
  here = await showPuzzleHome(s, actorId);
  const ui = await actorUi(s, actorId);
  await ui.get(Handles.chessPuzzleFeedSummary).tap({ timeoutMs: WAIT_MS });
  await waitPlace(s, actorId, (seen) => seen.place === 'feed', 'the settings');
}

export async function isPuzzleFeedOpen(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const here = await readPuzzlePlace(s, actorId);
  return here !== null && isFeedPlace(here.place);
}

export async function openFeedSetting(
  s: ProductHarness,
  actorId: string,
  setting: FeedSettingPlace
): Promise<void> {
  const here = await readPuzzlePlace(s, actorId);
  if (here?.place === setting) return;
  await openPuzzleFeed(s, actorId);
  const ui = await actorUi(s, actorId);
  await ui.get(FEED_SETTING_ROW[setting]).tap({ timeoutMs: WAIT_MS });
  await waitPlace(s, actorId, (seen) => seen.place === setting, setting);
}

export async function waitPuzzleFeedHub(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  await waitPlace(s, actorId, (seen) => seen.place === 'feed', 'the settings');
}

export async function waitPuzzleFeedClosed(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  await pollUntil(
    s,
    async () => ((await isPuzzleFeedOpen(s, actorId)) ? null : true),
    { maxMs: WAIT_MS, stepMs: POLL_MS, description: 'the settings closed' }
  );
}

export async function leavePuzzleFeedUnsaved(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  if (!(await isPuzzleFeedOpen(s, actorId))) return;
  await openPuzzleFeed(s, actorId);
  const ui = await actorUi(s, actorId);
  await ui.get(Handles.navBack).tap({ timeoutMs: WAIT_MS });
  await waitPuzzleFeedClosed(s, actorId);
}
