import { expect, userEvent, within } from 'storybook/test';
import { ancestorsOf } from './quoridor-ancestors';

export async function expectQuoridorWorkingArea(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const board = await canvas.findByTestId('game-session-board');
  const coordinates = canvas.queryByTestId('game-session-board-coordinates');
  if (coordinates) {
    await expectQuoridorTargetVisible(board);
    await expect(coordinates).toHaveAccessibleName('Coordinates');
    return;
  }
  const tools = canvas.getByTestId('game-session-board-tools');
  const picker = canvas.getByTestId('game-session-board-precise-target');
  const boardRect = board.getBoundingClientRect();
  await expect(tools.getBoundingClientRect().top).toBeGreaterThanOrEqual(
    boardRect.bottom
  );
  await expect(
    tools.getBoundingClientRect().top - boardRect.bottom
  ).toBeLessThanOrEqual(8);
  await expect(
    picker.getBoundingClientRect().top - tools.getBoundingClientRect().bottom
  ).toBeLessThanOrEqual(44);
  for (const element of [
    board,
    picker,
    canvas.getByRole('button', { name: 'Done' }),
    ...tools.querySelectorAll('button'),
  ])
    await expectQuoridorTargetVisible(element);
}

type DocumentView = NonNullable<Document['defaultView']>;

export async function expectQuoridorTargetVisible(element: Element) {
  const view = element.ownerDocument.defaultView;
  if (!view) throw new Error('The story requires a browser window');
  const rect = element.getBoundingClientRect();
  const failures = [
    ...sizeFailures(rect),
    ...viewportFailures(rect, view),
    ...clipFailures(element, rect, view),
  ];
  await expect(
    failures,
    `${element.getAttribute('data-testid') ?? element.tagName}: ${JSON.stringify(failures)}`
  ).toEqual([]);
}

function sizeFailures(rect: DOMRect): string[] {
  return rect.width < 44 || rect.height < 44
    ? ['target smaller than 44px']
    : [];
}

function viewportFailures(rect: DOMRect, view: DocumentView): string[] {
  const outside =
    rect.left < 0 ||
    rect.top < 0 ||
    rect.right > view.innerWidth ||
    rect.bottom > view.innerHeight;
  return outside ? ['outside initial viewport'] : [];
}

function clipFailures(
  element: Element,
  rect: DOMRect,
  view: DocumentView
): string[] {
  return ancestorsOf(element).flatMap((parent) =>
    clippingOf(parent, rect, view)
  );
}

function clippingOf(
  parent: HTMLElement,
  rect: DOMRect,
  view: DocumentView
): string[] {
  const style = view.getComputedStyle(parent);
  const bounds = parent.getBoundingClientRect();
  const failures: string[] = [];
  if (
    style.overflowX !== 'visible' &&
    (rect.left < bounds.left || rect.right > bounds.right)
  )
    failures.push('horizontally clipped');
  if (
    style.overflowY !== 'visible' &&
    (rect.top < bounds.top || rect.bottom > bounds.bottom)
  )
    failures.push(
      `vertically clipped by ${parent.dataset['component'] ?? parent.tagName}: target ${rect.top}..${rect.bottom}, ancestor ${bounds.top}..${bounds.bottom}, overflow ${style.overflowY}`
    );
  return failures;
}

export async function chooseQuoridorCoordinate(
  canvasElement: HTMLElement,
  coordinate: string
) {
  const canvas = within(canvasElement);
  await expectQuoridorWorkingArea(canvasElement);
  await userEvent.click(
    canvas.getByTestId('game-session-board-precise-target')
  );
  const document = within(canvasElement.ownerDocument.body);
  const search = document.queryByRole('searchbox');
  if (search) await userEvent.type(search, coordinate);
  const option = await document.findByTestId(
    `game-session-board-precise-${coordinate}`
  );
  await expectQuoridorTargetVisible(option);
  await userEvent.click(option);
}

export async function expectQuoridorGoalMarker(
  canvasElement: HTMLElement,
  cell: string
) {
  const goal = within(canvasElement).getByTestId(
    `game-session-board-action-${cell}`
  );
  const view = goal.ownerDocument.defaultView;
  if (!view) throw new Error('The story requires a browser window');
  await expect(goal).toHaveAttribute('data-goal', 'true');
  await expect(goal).toHaveAttribute('data-outlined', 'false');
  const plain = canvasElement.querySelector('[data-cell]:not([data-goal])');
  if (!plain) throw new Error('The board has no ordinary square');
  await expect(
    luminance(view.getComputedStyle(goal).backgroundColor)
  ).toBeGreaterThan(luminance(view.getComputedStyle(plain).backgroundColor));
}

export async function expectQuoridorCellHierarchy(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const quiet = canvas.getByTestId('game-session-board-action-a8');
  const legal = canvas.getByTestId('game-session-board-action-e2');
  const view = quiet.ownerDocument.defaultView;
  if (!view) throw new Error('The story requires a browser window');
  const style = view.getComputedStyle(quiet);
  await expect(style.borderTopWidth).toBe('0px');
  const right = canvas.getByTestId('game-session-board-action-b8');
  await expect(
    right.getBoundingClientRect().left - quiet.getBoundingClientRect().right
  ).toBeGreaterThanOrEqual(4);
  await expect(legal).toHaveTextContent('○');
  const dot = legal.querySelector('span');
  if (!dot) throw new Error('Legal destination mark missing');
  await expect(view.getComputedStyle(dot).borderTopLeftRadius).not.toBe('0px');
  await expect(
    contrastRatio(
      view.getComputedStyle(dot).backgroundColor,
      style.backgroundColor
    )
  ).toBeGreaterThanOrEqual(3);
  await expectQuoridorGoalMarker(canvasElement, 'a9');
}

export async function expectQuoridorBoardUsesColumn(
  canvasElement: HTMLElement
) {
  const view = canvasElement.ownerDocument.defaultView;
  if (!view) throw new Error('The story requires a browser window');
  if (view.innerWidth < 700 || view.innerHeight < 1000) return;
  const canvas = within(canvasElement);
  const grid = canvas.getByTestId('game-session-board');
  const board = grid.getBoundingClientRect();
  const column = grid
    .closest('[data-quoridor-surface]')
    ?.parentElement?.getBoundingClientRect();
  if (!column) throw new Error('The board column is missing');
  await expect(board.width).toBeGreaterThanOrEqual(440);
  await expect(
    Math.abs(board.left - column.left - (column.right - board.right))
  ).toBeLessThanOrEqual(2);
}

export async function expectQuoridorPawnInk(
  canvasElement: HTMLElement,
  cells: readonly string[]
) {
  const view = canvasElement.ownerDocument.defaultView;
  if (!view) throw new Error('The story requires a browser window');
  for (const cell of cells) {
    const pawn = within(canvasElement).getByTestId(
      `game-session-board-action-${cell}`
    );
    const square = paintedBackground(pawn, view);
    await expect(square, `${cell} square is opaque`).not.toMatch(
      /rgba\(.*, 0?\.\d+\)$/
    );
    const disc = pawn.querySelector('span');
    if (!disc) throw new Error(`${cell} has no pawn`);
    const face = view.getComputedStyle(disc);
    await expect(
      contrastRatio(face.backgroundColor, square),
      `${cell} pawn against its square`
    ).toBeGreaterThanOrEqual(3);
    await expect(
      contrastRatio(face.color, face.backgroundColor),
      `${cell} pawn mark`
    ).toBeGreaterThanOrEqual(4.5);
  }
}

function paintedBackground(pawn: HTMLElement, view: DocumentView): string {
  const colors = [pawn, ...ancestorsOf(pawn)].map(
    (element) => view.getComputedStyle(element).backgroundColor
  );
  return colors.find(isOpaqueColor) ?? colors[colors.length - 1] ?? '';
}

function isOpaqueColor(color: string): boolean {
  return color !== '' && !color.endsWith(', 0)');
}

function contrastRatio(first: string, second: string): number {
  const luminances = [luminance(first), luminance(second)];
  return (Math.max(...luminances) + 0.05) / (Math.min(...luminances) + 0.05);
}

function luminance(color: string): number {
  const unit = color.startsWith('color(') ? 255 : 1;
  const channels = color
    .match(/[\d.]+/g)
    ?.slice(0, 3)
    .map((channel) => Number(channel) * unit);
  if (channels?.length !== 3) throw new Error(`Unresolved color: ${color}`);
  return channels.reduce((sum, channel, index) => {
    const value = channel / 255;
    const linear =
      value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    return sum + linear * ([0.2126, 0.7152, 0.0722][index] ?? 0);
  }, 0);
}
