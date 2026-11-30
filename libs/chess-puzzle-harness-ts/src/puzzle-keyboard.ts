import {
  actorPage,
  keyboardElement,
  pressTab,
} from '@libs/harness-ts/actor-page';
import { actorUi, scenarioAction } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { auditTree, formatFailure } from '@pkgs/a11y-shared-ts/audit';
import { isHiddenFromAt } from '@pkgs/a11y-shared-ts/visibility';
import type { DriverKey } from '@pkgs/ui-testing-root-shared-ts/keys';
import { readPuzzleBoardProbe } from './chess-puzzle-solve-ui';

const MAX_ARROWS = 16;

async function press(
  s: ProductHarness,
  actorId: string,
  key: DriverKey
): Promise<void> {
  const ui = await actorUi(s, actorId);
  await ui.key(key);
  await s.session.waitForIdle();
}

function boardSquareUnderKeyboard(page: HTMLElement): string | null {
  const element = keyboardElement(page);
  if (element?.closest(`[data-testid="${Handles.chessPuzzleBoard}"]`) == null) {
    return null;
  }
  return element.getAttribute('data-square');
}

async function tabToBoard(s: ProductHarness, actorId: string): Promise<void> {
  const page = await actorPage(s, actorId);
  const lap = page.querySelectorAll('*').length;
  for (let presses = 0; presses <= lap; presses += 1) {
    if (boardSquareUnderKeyboard(page) !== null) return;
    await pressTab(s, page);
  }
  throw new Error(`${actorId}'s keyboard never reached the puzzle board`);
}

function arrowToward(
  at: string,
  to: string,
  orientation: 'white' | 'black'
): DriverKey {
  const flip = orientation === 'white' ? 1 : -1;
  const files = (to.charCodeAt(0) - at.charCodeAt(0)) * flip;
  const ranks = (to.charCodeAt(1) - at.charCodeAt(1)) * flip;
  if (files > 0) return 'arrowRight';
  if (files < 0) return 'arrowLeft';
  return ranks > 0 ? 'arrowUp' : 'arrowDown';
}

async function enterOnSquare(
  s: ProductHarness,
  actorId: string,
  square: string
): Promise<void> {
  const page = await actorPage(s, actorId);
  const orientation =
    (await readPuzzleBoardProbe(s, actorId))?.orientation ?? 'white';
  for (let presses = 0; presses <= MAX_ARROWS; presses += 1) {
    const at = boardSquareUnderKeyboard(page);
    if (at === null) throw new Error('the keyboard left the puzzle board');
    if (at === square) {
      await press(s, actorId, 'enter');
      return;
    }
    await press(s, actorId, arrowToward(at, square, orientation));
  }
  throw new Error(`the keyboard never reached ${square}`);
}

export const playPuzzleMoveWithKeyboard = scenarioAction({
  name: 'playPuzzleMoveWithKeyboard',
  act: async (s, actorId: string, uci: string) => {
    await tabToBoard(s, actorId);
    await enterOnSquare(s, actorId, uci.slice(0, 2));
    await enterOnSquare(s, actorId, uci.slice(2, 4));
  },
});

export type PuzzleHeard = {
  readonly words: string;
  readonly problems: readonly string[];
};

export async function readPuzzleHeard(
  s: ProductHarness,
  actorId: string
): Promise<PuzzleHeard> {
  const page = await actorPage(s, actorId);
  const region = page.querySelector(
    `[data-testid="${Handles.chessPuzzleAnnouncement}"]`
  );
  if (
    region === null ||
    isHiddenFromAt(region) ||
    region.getAttribute('role') !== 'status' ||
    region.getAttribute('aria-live') !== 'polite'
  ) {
    return { words: '', problems: ['the puzzle is not announced'] };
  }
  return {
    words: region.textContent ?? '',
    problems: auditTree(page).map(formatFailure),
  };
}

export const listenToTheApp = scenarioAction({
  name: 'listenToTheApp',
  act: async (s, actorId: string) => {
    await actorPage(s, actorId);
  },
});
