import { expect, userEvent, waitFor, within } from 'storybook/test';

/** Geometry is checked before any userEvent can scroll an element into view. */
export async function expectBoardFirst(
  canvasElement: HTMLElement,
  terminal = false
) {
  const canvas = within(canvasElement);
  const board = await canvas.findByTestId('game-session-board');
  const view = canvasElement.ownerDocument.defaultView;
  if (!view) throw new Error('The board needs a browser viewport');
  await expect(view.scrollY).toBe(0);
  let parent: HTMLElement | null = board.parentElement;
  while (parent) {
    await expect(parent.scrollTop).toBe(0);
    parent = parent.parentElement;
  }
  await canvasElement.ownerDocument.fonts.ready;
  if (view.innerWidth >= 880) {
    const region = board.closest('[data-game-board]');
    if (!region) throw new Error('The rack needs a board region');
    // Observe the final row fitting in its stage while the story is still
    // untouched. Dialog transitions are compared against this fitted rack.
    await waitFor(() =>
      expect(board.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        region.getBoundingClientRect().bottom
      )
    );
  }
  const box = board.getBoundingClientRect();
  // Beside its rail a board is as wide as the window's height lets the
  // seats and the commands around it stay in view (never under 320px).
  await expect(box.width).toBeGreaterThan(
    view.innerWidth < 880 ? 320 : Math.max(319, view.innerHeight - 384)
  );
  await expect(box.left).toBeGreaterThanOrEqual(0);
  await expect(box.right).toBeLessThanOrEqual(view.innerWidth);
  // Every seat and the status line read above the board (the owner's stage
  // order), and the board still starts in the first screen's upper half.
  await expect(box.top).toBeLessThan(
    terminal ? 440 : view.innerWidth < 880 ? 380 : 280
  );
  return { canvas, view, board };
}

export async function expectTerminalVisible(canvasElement: HTMLElement) {
  const { canvas, view, board } = await expectBoardFirst(canvasElement, true);
  const headline = canvas.getByTestId('game-session-result-headline');
  const rematch = canvas.getByTestId('game-session-rematch');
  await expect(headline.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);
  await expect(rematch.getBoundingClientRect().bottom).toBeLessThan(
    view.innerHeight
  );
  // The ending is a dialog over the final board, with the next actions in
  // it; closing it gives the whole final position back, unmoved.
  const dialog = canvas.getByRole('dialog', { name: 'Game over' });
  await expect(dialog.contains(headline)).toBe(true);
  await expect(dialog.contains(rematch)).toBe(true);
  const before = board.getBoundingClientRect().toJSON();
  await userEvent.click(canvas.getByTestId('game-result-close'));
  await expect(board.getBoundingClientRect().toJSON()).toEqual(before);
  await userEvent.click(canvas.getByTestId('game-show-result'));
  await expect(board.getBoundingClientRect().toJSON()).toEqual(before);
  await expect(canvas.getAllByTestId('game-session-rematch')).toHaveLength(1);
  await expect(
    canvas.getAllByTestId('game-session-history-stats')
  ).toHaveLength(1);
}

/**
 * Four seats on a phone stand in two rows of two, every seat in view, each
 * with its readable facts.
 */
export async function expectFourSeatRail(seats: HTMLElement[]) {
  const boxes = seats.map((seat) => seat.getBoundingClientRect());
  const [first, second, third, fourth] = boxes;
  if (!first || !second || !third || !fourth)
    throw new Error('Four seats are required');
  // Rows of two: each row's seats side by side at one top, the second row
  // under the first, every seat wholly inside the window.
  for (const [left, right] of [
    [first, second],
    [third, fourth],
  ] as const) {
    await expect(right.top).toBe(left.top);
    await expect(right.left).toBeGreaterThanOrEqual(left.right);
  }
  await expect(third.top).toBeGreaterThanOrEqual(first.bottom);
  await expect(third.left).toBe(first.left);
  await expect(first.left).toBeGreaterThanOrEqual(0);
  await expect(second.right).toBeLessThanOrEqual(window.innerWidth);
  for (const seat of seats) {
    await expect(seat.getBoundingClientRect().height).toBeGreaterThanOrEqual(
      44
    );
    const labels = seat.querySelectorAll(
      '.textLabel, [data-component="GameSeatStat"]'
    );
    await expect(labels.length).toBeGreaterThan(0);
    for (const label of labels) {
      const range = label.ownerDocument.createRange();
      range.selectNodeContents(label);
      const lines = Array.from(range.getClientRects()).filter(
        (rect) => rect.width > 0 && rect.height > 0
      );
      const tops = textLineTops(label);
      await expect(
        tops.size,
        `one line for ${label.outerHTML.slice(0, 400)}: tops ${[...tops].join(', ')}`
      ).toBe(1);
      for (const rect of lines) {
        const box = seat.getBoundingClientRect();
        await expect(rect.left).toBeGreaterThanOrEqual(box.left);
        await expect(rect.right).toBeLessThanOrEqual(box.right);
      }
    }
  }
}

/**
 * The rounded tops of the lines a label's text sits on. Only text counts:
 * a block inside the label spans its whole line box, which starts above
 * the glyphs whenever the line height is taller than the face, so its top
 * is never a second line.
 */
export function textLineTops(label: Element): Set<number> {
  const doc = label.ownerDocument;
  const walker = doc.createTreeWalker(label, NodeFilter.SHOW_TEXT);
  const tops = new Set<number>();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const range = doc.createRange();
    range.selectNodeContents(node);
    for (const rect of range.getClientRects())
      if (rect.width > 0 && rect.height > 0) tops.add(Math.round(rect.top));
  }
  return tops;
}
