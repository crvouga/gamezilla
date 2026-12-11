import { expect, within } from 'storybook/test';

function testIdOf(element: Element): string | undefined {
  if (element instanceof HTMLElement || element instanceof SVGElement)
    return element.dataset['testid'];
  return undefined;
}

function describe(element: Element | null): string {
  if (element === null) return 'nothing';
  return (
    testIdOf(element) ??
    element.getAttribute('aria-label') ??
    `${element.tagName.toLowerCase()} "${element.textContent.trim().slice(0, 24)}"`
  );
}

async function assertFits(element: HTMLElement, contentFits: boolean) {
  const rect = element.getBoundingClientRect();
  const doc = element.ownerDocument;
  await expect(rect.width).toBeGreaterThan(0);
  await expect(rect.top).toBeGreaterThanOrEqual(0);
  await expect(rect.bottom).toBeLessThanOrEqual(
    doc.documentElement.clientHeight
  );
  await expect(rect.left).toBeGreaterThanOrEqual(0);
  await expect(rect.right).toBeLessThanOrEqual(doc.documentElement.clientWidth);
  if (contentFits)
    await expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);
  return rect;
}

export async function assertClear(
  element: HTMLElement,
  contentFits = true
): Promise<void> {
  const rect = await assertFits(element, contentFits);
  const doc = element.ownerDocument;
  for (const x of [rect.left + 2, rect.right - 2]) {
    for (const y of [rect.top + 2, rect.bottom - 2]) {
      const hit = doc.elementFromPoint(x, y);
      await expect(
        hit === element || element.contains(hit),
        `corner ${Math.round(x)},${Math.round(y)} of ${describe(element)} is covered by ${describe(hit)}`
      ).toBe(true);
    }
  }
}

/** A round button's corners are not its own: its middle must be. */
async function assertPressable(button: HTMLElement): Promise<void> {
  const rect = await assertFits(button, true);
  const hit = button.ownerDocument.elementFromPoint(
    rect.left + rect.width / 2,
    rect.top + rect.height / 2
  );
  await expect(button.contains(hit)).toBe(true);
}

export async function assertRackClear(rack: HTMLElement): Promise<void> {
  await assertFits(rack, true);
  for (const tile of within(rack).getAllByRole('button')) {
    await assertClear(tile);
  }
}

export async function checkExchangeGeometry(
  canvasElement: HTMLElement
): Promise<void> {
  const action = within(canvasElement).getByTestId(
    'game-session-board-exchange-confirm'
  );
  await assertClear(action);
  action.scrollIntoView({ block: 'start', behavior: 'instant' });
  await assertClear(action);
}

export async function checkCatStatusGeometry(
  canvasElement: HTMLElement
): Promise<void> {
  const status = within(canvasElement).getByTestId('game-session-board-status');
  await expect(status).toHaveTextContent(
    'CAT 5 × 2 = 10 points · checked when you play'
  );
  await expect(status.scrollWidth).toBeLessThanOrEqual(status.clientWidth);
  await expect(status.scrollHeight).toBeLessThanOrEqual(status.clientHeight);
  status.scrollIntoView({ block: 'center', behavior: 'instant' });
  await assertClear(status);
  status.scrollIntoView({ block: 'start', behavior: 'instant' });
  await assertClear(status);
}

function nextFrame(element: HTMLElement): Promise<void> {
  const view = element.ownerDocument.defaultView;
  return new Promise((resolve) => {
    if (view) view.requestAnimationFrame(() => resolve());
    else resolve();
  });
}

async function settledLayout(element: HTMLElement): Promise<void> {
  let last = '';
  let still = 0;
  for (let frame = 0; frame < 30 && still < 2; frame += 1) {
    const box = element.getBoundingClientRect();
    const now = [box.top, box.bottom, box.left, box.right].join();
    still = now === last ? still + 1 : 0;
    last = now;
    await nextFrame(element);
  }
}

export async function checkInitialWordWorkspace(
  canvasElement: HTMLElement
): Promise<void> {
  const canvas = within(canvasElement);
  await settledLayout(canvas.getByTestId('game-session-board-rack'));
  const primary = canvas.getByTestId('game-session-board-submit');
  const more = canvas.getByRole('button', { name: 'More actions' });
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await expect(
    canvas.queryByTestId('game-session-board-pass')
  ).not.toBeInTheDocument();
  await assertClear(canvas.getByTestId('game-session-seat-near'));
  await assertClear(primary);
  await assertPressable(more);
  await assertRackClear(canvas.getByTestId('game-session-board-rack'));
  const viewport = canvas.getByRole('region', {
    name: 'Scrollable word board',
  });
  await assertClear(viewport, false);
  const board = viewport.getBoundingClientRect();
  await expect(board.width).toBeGreaterThanOrEqual(308);
  await expect(board.height).toBeGreaterThanOrEqual(308);
  const rack = canvas
    .getByTestId('game-session-board-rack')
    .getBoundingClientRect();
  await expect(board.top - rack.bottom).toBeLessThanOrEqual(160);
}
