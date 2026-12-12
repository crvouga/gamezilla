import {
  packCompletionsOnDevice,
  packProgressOnDevice,
  shippedEditions,
} from '@libs/game-puzzle-harness-ts/content-game-reads';
import { openLibraryEntry } from '@libs/game-puzzle-harness-ts/content-screen-places';
import { mountContentExample } from '@libs/game-puzzle-harness-ts/mount-content-example';
import { disconnectContentDevice } from '@libs/game-puzzle-harness-ts/offline-actions';
import { storedText } from '@libs/moderation-shared-ts/user-written';
import { sokobanStarterPack } from '@libs/sokoban-shared-ts/sokoban-starter-pack';
import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import { fireEvent } from '@solidjs/testing-library';
import { completeOnScreen } from './sokoban-play';
import {
  clickWhenReady,
  closePlay,
  devicePlay,
  screensOf,
  type View,
  waitFor,
} from './sokoban-screen';
import type { SokobanHarness } from './sokoban-system';

export async function starterEditions(s: SokobanHarness, clientId: string) {
  const pack = await packProgressOnDevice(
    s,
    clientId,
    sokobanStarterPack.title
  );
  if (!pack) throw new Error('Sokoban ships no starter pack');
  return pack.items;
}

export async function starterCount(
  s: SokobanHarness,
  clientId: string
): Promise<number> {
  await waitForPack(s, clientId, sokobanStarterPack.title);
  const pack = await packProgressOnDevice(
    s,
    clientId,
    sokobanStarterPack.title
  );
  return pack?.total ?? 0;
}

async function waitForPack(s: SokobanHarness, clientId: string, title: string) {
  await waitFor(s, async () =>
    (await shippedEditions(s, clientId)).revisions.some(
      (entry) => entry.kind === 'pack' && storedText(entry.title) === title
    )
  );
  const pack = (await shippedEditions(s, clientId)).revisions.find(
    (entry) => entry.kind === 'pack' && storedText(entry.title) === title
  );
  if (!pack) throw new Error(`Sokoban ships no pack called ${title}`);
  return pack;
}

async function waitForPackPuzzles(
  s: SokobanHarness,
  clientId: string,
  title: string
): Promise<void> {
  await waitFor(s, async () => {
    const progress = await packProgressOnDevice(s, clientId, title);
    return progress !== null && progress.items.length === progress.total;
  });
}

async function openPack(
  s: SokobanHarness,
  clientId: string,
  title = sokobanStarterPack.title
): Promise<View> {
  const pack = await waitForPack(s, clientId, title);
  const view = await mountContentExample(s, clientId);
  await openLibraryEntry(
    (ready) => waitFor(s, ready),
    view,
    `content-bundled-${pack.document_id}`
  );
  await waitFor(s, () => view.queryByTestId('content-pack-puzzles') !== null);

  await waitForPackPuzzles(s, clientId, title);
  return view;
}

async function syncShippedPacks(
  s: SokobanHarness,
  clientId: string
): Promise<void> {
  for (const title of s.game.packs?.(s.content).map((pack) => pack.title) ??
    []) {
    closePlay(s, clientId);
    const view = await openPack(s, clientId, title);
    view.unmount();
  }
}

export const takeShippedPacksOffline = defineAction({
  name: 'takeShippedPacksOffline',
  act: async (s: SokobanHarness, clientId: string) => {
    await syncShippedPacks(s, clientId);
    disconnectContentDevice(s, clientId);
  },
});

async function enterAttempt(
  s: SokobanHarness,
  clientId: string,
  view: View
): Promise<void> {
  await waitFor(s, () => view.queryByTestId('sokoban-board') !== null);
  const attemptId = view
    .getByTestId('content-attempt')
    .getAttribute('data-attemptid');
  if (attemptId === null)
    throw new Error('The attempt screen names no attempt');
  screensOf(s, clientId).play = { view, attemptId };
  s.playSelections.set(clientId, { attemptId, positionId: '' });
}

async function startStarter(
  s: SokobanHarness,
  clientId: string,
  index: number
): Promise<void> {
  const view = await openPack(s, clientId);
  closePlay(s, clientId);
  const puzzle = (await starterEditions(s, clientId))[index];
  if (puzzle === undefined) throw new Error(`No starter puzzle ${index}`);
  fireEvent.click(view.getByTestId(`content-pack-puzzle-${puzzle.revisionId}`));
  await enterAttempt(s, clientId, view);
}

export const startStarterPuzzle = defineAction({
  name: 'startStarterPuzzle',
  act: startStarter,
});

export const continueStarterPack = defineAction({
  name: 'continueStarterPack',
  act: async (s: SokobanHarness, clientId: string) => {
    const view = await openPack(s, clientId);
    const next = view.queryByTestId('content-pack-next');
    screensOf(s, clientId).told = next === null ? 'no-unfinished-puzzle' : null;
    if (next === null) {
      view.unmount();
      return;
    }
    closePlay(s, clientId);
    fireEvent.click(next);
    await enterAttempt(s, clientId, view);
  },
});

export const completeStarterPuzzle = defineAction({
  name: 'completeStarterPuzzle',
  act: async (s: SokobanHarness, clientId: string, index: number) => {
    await startStarter(s, clientId, index);
    await completeOnScreen(s, clientId);
  },
});

export async function playingStarter(
  s: SokobanHarness,
  clientId: string
): Promise<number> {
  const attemptId = screensOf(s, clientId).play?.attemptId;
  const attempt = (await devicePlay(s, clientId)).attempts.find(
    (entry) => entry.id === attemptId
  );
  return (await starterEditions(s, clientId)).findIndex(
    (puzzle) => puzzle.revisionId === attempt?.source_id
  );
}

export async function offeredStarter(
  s: SokobanHarness,
  clientId: string
): Promise<number> {
  const view = screensOf(s, clientId).play?.view;
  const onward = view?.queryByTestId('content-open-progress') ?? null;
  if (onward !== null) fireEvent.click(onward);
  const offer = view?.queryByTestId('content-next-puzzle')?.textContent ?? '';
  const board = view?.queryByTestId('content-return-board') ?? null;
  if (onward !== null && board !== null) fireEvent.click(board);
  return (await starterEditions(s, clientId)).findIndex(
    (puzzle) => offer === `Next puzzle: ${puzzle.title}`
  );
}

export async function completedStarters(
  s: SokobanHarness,
  clientId: string
): Promise<ReadonlySet<number>> {
  const done = await packCompletionsOnDevice(
    s,
    clientId,
    sokobanStarterPack.title
  );
  return new Set(done.flatMap((yes, index) => (yes ? [index] : [])));
}

export const startWarehousePuzzle = defineAction({
  name: 'startWarehousePuzzle',
  act: async (
    s: SokobanHarness,
    clientId: string,
    packTitle: string,
    title: string
  ) => {
    closePlay(s, clientId);
    const view = await openPack(s, clientId, packTitle);
    const pack = await packProgressOnDevice(s, clientId, packTitle);
    const puzzle = pack?.items.find(
      (entry) => storedText(entry.title) === title
    );
    if (!puzzle) throw new Error(`No puzzle ${title} in ${packTitle}`);
    await clickWhenReady(s, view, `content-pack-puzzle-${puzzle.revisionId}`);
    await enterAttempt(s, clientId, view);
  },
});

export const SOKOBAN_STARTER_ACTIONS = [
  startStarterPuzzle,
  startWarehousePuzzle,
  continueStarterPack,
  completeStarterPuzzle,
] as const;
