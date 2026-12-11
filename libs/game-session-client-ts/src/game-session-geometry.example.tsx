import { expect, userEvent, waitFor, within } from 'storybook/test';
import { textLineTops } from './game-frame-table.example';

const MAX_DOM_DEPTH = 10_000;

function ancestorElements(element: HTMLElement): HTMLElement[] {
  const ancestors: HTMLElement[] = [];
  let parent = element.parentElement;
  for (let depth = 0; depth < MAX_DOM_DEPTH; depth++) {
    if (parent === null) return ancestors;
    ancestors.push(parent);
    parent = parent.parentElement;
  }
  throw new Error('The board is nested deeper than the layout check reads');
}

export async function expectBoardFirst(
  canvasElement: HTMLElement,
  terminal = false
) {
  const canvas = within(canvasElement);
  const board = await canvas.findByTestId('game-session-board');
  const view = canvasElement.ownerDocument.defaultView;
  if (!view) throw new Error('The board needs a browser viewport');
  await expect(view.scrollY).toBe(0);
  for (const ancestor of ancestorElements(board))
    await expect(ancestor.scrollTop).toBe(0);
  await canvasElement.ownerDocument.fonts.ready;
  if (view.innerWidth >= 880) {
    const region = board.closest('[data-game-board]');
    if (!region) throw new Error('The rack needs a board region');
    await waitFor(() =>
      expect(board.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        region.getBoundingClientRect().bottom
      )
    );
  }
  const box = board.getBoundingClientRect();
  await expect(box.width).toBeGreaterThan(
    view.innerWidth < 880 ? 320 : Math.max(319, view.innerHeight - 384)
  );
  await expect(box.left).toBeGreaterThanOrEqual(0);
  await expect(box.right).toBeLessThanOrEqual(view.innerWidth);
  await expect(box.top).toBeLessThan(
    terminal ? 440 : view.innerWidth < 880 ? 420 : 280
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

export async function expectFourSeatRail(seats: HTMLElement[]) {
  const boxes = seats.map((seat) => seat.getBoundingClientRect());
  const [first, second, third, fourth] = boxes;
  if (!first || !second || !third || !fourth)
    throw new Error('Four seats are required');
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
