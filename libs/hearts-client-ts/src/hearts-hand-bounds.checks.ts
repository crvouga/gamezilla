type Bounds = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
};

type Viewport = { width: number; height: number };

const MAX_ANCESTOR_DEPTH = 512;

function extendsOutside(card: Bounds, viewport: Viewport): boolean {
  return (
    card.left < 0 ||
    card.top < 0 ||
    card.right > viewport.width ||
    card.bottom > viewport.height
  );
}

function isBelowTouchTarget(card: Bounds): boolean {
  return card.width < 44 || card.height < 44;
}

function rectanglesOverlap(card: Bounds, other: Bounds): boolean {
  return (
    card.left < other.right &&
    card.right > other.left &&
    card.top < other.bottom &&
    card.bottom > other.top
  );
}

function assertNoCardOverlaps(cards: readonly Bounds[]): void {
  for (const [index, card] of cards.entries()) {
    for (const other of cards.slice(index + 1)) {
      if (rectanglesOverlap(card, other))
        throw new Error('Hearts cards overlap');
    }
  }
}

export function assertHeartsHandBounds(
  cards: readonly Bounds[],
  viewport: Viewport
) {
  for (const card of cards) {
    if (extendsOutside(card, viewport))
      throw new Error('Hearts hand extends outside the viewport');
    if (isBelowTouchTarget(card))
      throw new Error('Hearts card target is smaller than 44px');
  }
  assertNoCardOverlaps(cards);
}

export function assertHeartsPassingBounds(
  cards: readonly Bounds[],
  context: Bounds,
  action: Bounds,
  viewport: Viewport
) {
  if (cards.length !== 13)
    throw new Error('Expected the complete 13-card deal');
  assertHeartsHandBounds(cards, viewport);
  assertHeartsHandBounds([context], viewport);
  assertHeartsContextBounds(context, viewport.height);
  assertHeartsHandBounds([action], viewport);
}

type InitialDeal = {
  readonly board: HTMLElement;
  readonly hand: HTMLElement;
  readonly context: HTMLElement;
  readonly action: HTMLElement;
};

function initialDealParts(canvas: HTMLElement): InitialDeal {
  const board = canvas.querySelector<HTMLElement>(
    '[data-component="CardTable"]'
  );
  const hand = board?.querySelector<HTMLElement>('[role="toolbar"]');
  const context =
    board?.querySelector<HTMLElement>(
      '[data-testid="game-session-board-table-toggle"]'
    ) ?? board?.querySelector<HTMLElement>('[role="group"]');
  const action = board?.querySelector<HTMLElement>(
    '[data-testid="game-session-board-pass"]'
  );
  if (!board || !hand || !context || !action)
    throw new Error('Initial Hearts deal is missing its hand, context or pass');
  return { board, hand, context, action };
}

function assertUnscrolledToRoot(hand: HTMLElement): void {
  let node: HTMLElement | null = hand;
  for (let depth = 0; depth < MAX_ANCESTOR_DEPTH; depth++) {
    if (node === null) return;
    if (node.scrollTop !== 0 || node.scrollLeft !== 0)
      throw new Error(
        'Initial Hearts deal was scrolled before its bounds check'
      );
    node = node.parentElement;
  }
  throw new Error('Hearts hand is nested deeper than the scroll check reads');
}

function assertFactsStartWithoutSeparator(board: HTMLElement, view: Window) {
  for (const fact of board.querySelectorAll('section > span > span')) {
    const separator = view.getComputedStyle(fact, '::before').content;
    if (separator !== 'none' && separator !== 'normal')
      throw new Error(
        'Hearts facts must not start a wrapped line with a separator'
      );
  }
}

export async function checkInitialHeartsDeal(canvas: HTMLElement) {
  const doc = canvas.ownerDocument;
  const view = doc.defaultView;
  if (!view) throw new Error('Hearts canvas has no viewport');
  await doc.fonts.ready;
  const { board, hand, context, action } = initialDealParts(canvas);
  assertUnscrolledToRoot(hand);
  assertFactsStartWithoutSeparator(board, view);
  checkHeartsSeats(canvas);
  assertHeartsPassingBounds(
    [...hand.querySelectorAll('button')].map((card) =>
      card.getBoundingClientRect()
    ),
    context.getBoundingClientRect(),
    action.getBoundingClientRect(),
    { width: view.innerWidth, height: view.innerHeight }
  );
}

type FacingCheck = (seat: Bounds, slot: Bounds) => boolean;

const alignedHorizontally = (seat: Bounds, slot: Bounds): boolean =>
  slot.left < seat.right && slot.right > seat.left;
const alignedVertically = (seat: Bounds, slot: Bounds): boolean =>
  slot.top < seat.bottom && slot.bottom > seat.top;

const FACING_CHECKS = new Map<string, FacingCheck>([
  [
    'top',
    (seat, slot) => alignedHorizontally(seat, slot) && seat.bottom <= slot.top,
  ],
  [
    'bottom',
    (seat, slot) => alignedHorizontally(seat, slot) && slot.bottom <= seat.top,
  ],
  [
    'left',
    (seat, slot) => alignedVertically(seat, slot) && seat.right <= slot.left,
  ],
  [
    'right',
    (seat, slot) => alignedVertically(seat, slot) && slot.right <= seat.left,
  ],
]);

function isFacing(side: string, seat: Bounds, slot: Bounds): boolean {
  return FACING_CHECKS.get(side)?.(seat, slot) === true;
}

export function assertHeartsSeatRow(seat: Bounds, slot: Bounds, side: string) {
  if (!isFacing(side, seat, slot))
    throw new Error('Hearts trick card is not facing its named player');
}

export function checkHeartsSeatRows(canvas: HTMLElement) {
  const board = canvas.querySelector<HTMLElement>(
    '[data-component="CardTable"]'
  );
  const context = board?.querySelector<HTMLElement>('[role="group"]');
  if (!board || !context) throw new Error('Missing Hearts table');
  const seatBoxes = [...context.children]
    .map(
      (child) =>
        `${child.localName}${child.getAttribute('data-position') ?? ''} ${describe(child.getBoundingClientRect())} [${[...child.children].map((inner) => `${inner.localName} ${describe(inner.getBoundingClientRect())}`).join('; ')}]`
    )
    .join(', ');
  assertHeartsContextBounds(
    context.getBoundingClientRect(),
    canvas.ownerDocument.defaultView?.innerHeight,
    seatBoxes
  );
  checkHeartsSeats(canvas);
  for (const seat of board.querySelectorAll('section[data-position]')) {
    const slot = board.querySelector(
      `span[data-position="${seat.getAttribute('data-position')}"]`
    );
    if (!slot) throw new Error('Missing named trick place');
    assertHeartsSeatRow(
      seat.getBoundingClientRect(),
      slot.getBoundingClientRect(),
      seat.getAttribute('data-position') ?? ''
    );
  }
}

export type HeartsSeatBounds = {
  readonly position: string;
  readonly plate: Bounds;
  readonly parts: readonly Bounds[];
};

const SLACK = 0.5;
const inside = (inner: Bounds, outer: Bounds): boolean =>
  inner.left >= outer.left - SLACK &&
  inner.top >= outer.top - SLACK &&
  inner.right <= outer.right + SLACK &&
  inner.bottom <= outer.bottom + SLACK;
const overlaps = (a: Bounds, b: Bounds): boolean =>
  a.left < b.right - SLACK &&
  a.right > b.left + SLACK &&
  a.top < b.bottom - SLACK &&
  a.bottom > b.top + SLACK;

const describe = (bounds: Bounds): string =>
  `${String(Math.round(bounds.width))}x${String(Math.round(bounds.height))} at ${String(Math.round(bounds.left))},${String(Math.round(bounds.top))}`;

export function assertHeartsSeatBounds(
  felt: Bounds,
  seats: readonly HeartsSeatBounds[],
  middle: readonly Bounds[]
) {
  for (const [index, seat] of seats.entries()) {
    if (!inside(seat.plate, felt))
      throw new Error(`Hearts ${seat.position} seat leaves the felt`);
    const outside = seat.parts.find((part) => !inside(part, seat.plate));
    if (outside)
      throw new Error(
        `Hearts ${seat.position} seat draws outside its plate: ${describe(outside)} in ${describe(seat.plate)}`
      );
    if (middle.some((item) => overlaps(item, seat.plate)))
      throw new Error(`Hearts ${seat.position} seat covers the trick`);
    const under = seats
      .slice(index + 1)
      .find((other) => overlaps(seat.plate, other.plate));
    if (under)
      throw new Error(
        `Hearts ${seat.position} and ${under.position} seats overlap`
      );
  }
}

const drawn = (element: Element): boolean => {
  const box = element.getBoundingClientRect();
  return box.width > 1 && box.height > 1;
};
const boxes = (felt: Element, selector: string): Bounds[] =>
  [...felt.querySelectorAll(selector)]
    .filter(drawn)
    .map((element) => element.getBoundingClientRect());

export function checkHeartsSeats(canvas: HTMLElement) {
  const felt = canvas.querySelector<HTMLElement>('[data-table-felt]');
  if (!felt || !drawn(felt)) return;
  const bounds = felt.getBoundingClientRect();
  const seats = [...felt.querySelectorAll('section[data-position]')].map(
    (seat) => ({
      position: seat.getAttribute('data-position') ?? '',
      plate: seat.getBoundingClientRect(),
      parts: boxes(
        seat,
        '[data-component="GameTableSeat"], [data-component="Badge"], :scope > span > span'
      ),
    })
  );
  assertHeartsSeatBounds(
    bounds,
    seats,
    boxes(
      felt,
      'span[data-position], span[data-position] > [aria-hidden="true"], [data-pass-tray]'
    )
  );
}

/** A phone's table may grow with its screen, never past two fifths of it. */
export function assertHeartsContextBounds(
  context: Bounds,
  viewportHeight = 0,
  seats = ''
) {
  if (
    context.width < 416 &&
    context.height > Math.max(256, viewportHeight * 0.4)
  )
    throw new Error(
      `Hearts phone context crowds the hand: ${describe(context)}; seats ${seats}`
    );
}
