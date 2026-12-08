import { actorUi } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { bringToFront, visible } from '@libs/harness-ts/observations';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type {
  HapticsPort,
  RecordingHaptics,
} from '@pkgs/device-shared-ts/haptics';
import { ElementNotFoundError } from '@pkgs/ui-testing-root-shared-ts/element-not-found-error';
import { readPuzzlePlace } from './puzzle-places';
import { readPuzzleBoardPosition } from './puzzle-probe';
import { stripProbe } from './puzzle-screen-shared';

export async function readPuzzleBoardPair(
  s: ProductHarness,
  first: string,
  second: string
): Promise<{ readonly first: string | null; readonly second: string | null }> {
  await bringToFront(s, first);
  const firstPosition = await readPuzzleBoardPosition(s, first);
  await bringToFront(s, second);
  const secondPosition = await readPuzzleBoardPosition(s, second);
  return { first: firstPosition, second: secondPosition };
}

export async function isPuzzleExitOffered(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  return ui.get(Handles.navBack).isVisible();
}

export async function isPuzzleScreenShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  return ui.get(Handles.chessPuzzlePlayScreen).isVisible();
}

export async function isPuzzleOfflineNoticeShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  const frame = ui.get(Handles.chessPuzzleBoardFrame);
  if (await frame.isVisible()) await frame.layout();
  return ui.get(Handles.chessPuzzleOffline).isVisible();
}

export async function isEmptyFeedShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  const frame = ui.get(Handles.chessPuzzleBoardFrame);
  if (await frame.isVisible()) await frame.layout();
  return ui.get(Handles.chessPuzzleEmptyPool).isVisible();
}

export async function isEmptyFeedForNoFailedAttempts(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  if (!(await isEmptyFeedShown(s, actorId))) return false;
  const ui = await actorUi(s, actorId);
  return ui.get(Handles.chessPuzzleEmptyPoolNoFailed).isVisible();
}

export async function isPuzzleLimitShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  const frame = ui.get(Handles.chessPuzzleBoardFrame);
  if (await frame.isVisible()) await frame.layout();
  return ui.get(Handles.chessPuzzleLimit).isVisible();
}

export async function isPuzzleLimitSignInOffered(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  if (!(await isPuzzleLimitShown(s, actorId))) return false;
  const ui = await actorUi(s, actorId);
  const action = ui.get(`${Handles.chessPuzzleLimit}-action`);
  if (!(await action.isVisible())) return false;
  return (await action.text())?.trim() === 'Sign in';
}

export async function readPuzzleControls(s: ProductHarness, actorId: string) {
  const place = await readPuzzlePlace(s, actorId);
  return {
    retryOffered: await visible(s, actorId, [Handles.chessPuzzleActionRetry]),
    moveOnOffered:
      (await visible(s, actorId, [Handles.chessPuzzleActionNext])) ||
      (await visible(s, actorId, [Handles.chessPuzzleSummaryNext])),
    resultMoveOnOffered: await visible(s, actorId, [
      Handles.chessPuzzleSummaryNext,
    ]),
    resultShown: await visible(s, actorId, [Handles.chessPuzzleSummary]),
    feedSettingsOpen:
      place !== null &&
      (place.place === 'feed' || place.place.startsWith('feed-')),
  };
}

export async function readPuzzlePrompt(
  s: ProductHarness,
  actorId: string
): Promise<string | null> {
  try {
    const ui = await actorUi(s, actorId);
    return stripProbe(await ui.get(Handles.chessPuzzleStatusLabel).text());
  } catch {
    return null;
  }
}

const MOVE_NUMBER = /^\d+(?:\.{1,3}|…)[\s\u00a0]+/;

export function moveChipText(text: string | null | undefined): string {
  return stripProbe(text).replace(MOVE_NUMBER, '');
}

export async function readPuzzleHighlightedMove(
  s: ProductHarness,
  actorId: string
): Promise<{ readonly index: number; readonly text: string } | null> {
  const ui = await actorUi(s, actorId);
  const probe = ui.get(Handles.chessPuzzleMovePlySelected);
  if (!(await probe.isVisible())) return null;
  const index = Number.parseInt(stripProbe(await probe.text()), 10);
  if (!Number.isFinite(index)) return null;
  const chip = ui.get(Handles.chessPuzzleMovePly(index));
  return { index, text: moveChipText(await chip.text()) };
}

export type ShownRatingChange = 'raised' | 'lowered' | 'unchanged' | 'unrated';

export async function readShownRatingChange(
  s: ProductHarness,
  actorId: string
): Promise<ShownRatingChange | null> {
  const ui = await actorUi(s, actorId);
  for (const handle of [
    Handles.chessPuzzleSummaryDelta,
    Handles.chessPuzzleFeedRatingChange,
  ]) {
    const node = ui.get(handle);
    if (!(await node.isVisible())) continue;
    const text = stripProbe(await node.text());
    const match = /^([+\-−])?(\d+)$/.exec(text);
    if (match === null) return text.length > 0 ? 'unrated' : null;
    if (match[2] === '0') return 'unchanged';
    return match[1] === '+' ? 'raised' : 'lowered';
  }
  const unrated = ui.get(Handles.chessPuzzleFeedUnratedLabel);
  return (await unrated.isVisible()) ? 'unrated' : null;
}

export async function isPuzzleUnratedShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  return ui.get(Handles.chessPuzzleFeedUnratedLabel).isVisible();
}

export async function isPuzzleOwnRatingShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  const node = ui.get(Handles.chessPuzzleBoardElo);
  return (await node.isVisible()) && /\d/.test(stripProbe(await node.text()));
}

export async function isPuzzleThemesShown(
  s: ProductHarness,
  actorId: string
): Promise<boolean> {
  const ui = await actorUi(s, actorId);
  const node = ui.get(Handles.chessPuzzleFeedPuzzleThemes);
  return (await node.isVisible()) && stripProbe(await node.text()).length > 0;
}

function isRecordingHaptics(haptics: HapticsPort): haptics is RecordingHaptics {
  return (
    'calls' in haptics &&
    Array.isArray(haptics.calls) &&
    'clear' in haptics &&
    typeof haptics.clear === 'function'
  );
}

export async function readDeviceHaptics(
  s: ProductHarness,
  actorId: string
): Promise<readonly string[]> {
  const actor = s.actors.get(actorId);
  if (actor !== undefined) {
    return await actor.device.hapticCalls();
  }
  const env = await s.harness.client(actorId);
  if (!isRecordingHaptics(env.haptics))
    throw new Error(`${actorId} does not record its haptics`);
  return [...env.haptics.calls];
}

export async function readPuzzleStartsLeft(
  s: ProductHarness,
  actorId: string
): Promise<number | null> {
  const ui = await actorUi(s, actorId);
  const node = ui.get('chess-puzzle-remaining-today');
  if (!(await node.isVisible())) return null;
  const text = await node.text().catch((error: unknown) => {
    if (error instanceof ElementNotFoundError) return null;
    throw error;
  });
  const match = text?.match(/^\s*(\d+)/);
  return match === null || match === undefined ? null : Number(match[1]);
}
