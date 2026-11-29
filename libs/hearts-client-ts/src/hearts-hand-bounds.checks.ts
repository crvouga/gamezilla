/** Bounds shared by the browser journey and literal geometry regressions. */
type Bounds = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
};
export function assertHeartsHandBounds(
  cards: readonly Bounds[],
  viewport: { width: number; height: number }
) {
  for (const card of cards) {
    if (
      card.left < 0 ||
      card.top < 0 ||
      card.right > viewport.width ||
      card.bottom > viewport.height
    )
      throw new Error('Hearts hand extends outside the viewport');
    if (card.width < 44 || card.height < 44)
      throw new Error('Hearts card target is smaller than 44px');
  }
  for (const [index, card] of cards.entries()) {
    for (const other of cards.slice(index + 1)) {
      if (
        card.left < other.right &&
        card.right > other.left &&
        card.top < other.bottom &&
        card.bottom > other.top
      )
        throw new Error('Hearts cards overlap');
    }
  }
}

/** Initial deal, including the action and context, before any focus or click. */
export function assertHeartsPassingBounds(
  cards: readonly Bounds[],
  context: Bounds,
  action: Bounds,
  viewport: { width: number; height: number }
) {
  if (cards.length !== 13)
    throw new Error('Expected the complete 13-card deal');
  assertHeartsHandBounds(cards, viewport);
  assertHeartsHandBounds([context], viewport);
  assertHeartsContextBounds(context);
  assertHeartsHandBounds([action], viewport);
}

/** Uses the canvas document, with settled fonts, without scrolling any locator. */
export async function checkInitialHeartsDeal(canvas: HTMLElement) {
  const doc = canvas.ownerDocument;
  const view = doc.defaultView;
  if (!view) throw new Error('Hearts canvas has no viewport');
  await doc.fonts.ready;
  const board = canvas.querySelector<HTMLElement>(
    '[data-component="CardTable"]'
  );
  const hand = board?.querySelector('[role="toolbar"]');
  const context =
    board?.querySelector('[data-testid="game-session-board-table-toggle"]') ??
    board?.querySelector('[role="group"]');
  const action = board?.querySelector(
    '[data-testid="game-session-board-pass"]'
  );
  if (!board || !hand || !context || !action)
    throw new Error('Initial Hearts deal is missing its hand, context or pass');
  for (
    let node: HTMLElement | null = hand as HTMLElement;
    node;
    node = node.parentElement
  ) {
    if (node.scrollTop !== 0 || node.scrollLeft !== 0)
      throw new Error(
        'Initial Hearts deal was scrolled before its bounds check'
      );
  }
  // regression: hearts-seat-fact-wrap-separator
  for (const fact of board.querySelectorAll('section > span > span')) {
    const separator = view.getComputedStyle(fact, '::before').content;
    if (separator !== 'none' && separator !== 'normal')
      throw new Error(
        'Hearts facts must not start a wrapped line with a separator'
      );
  }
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

/** Each card faces its owner across the corresponding edge of the trick. */
export function assertHeartsSeatRow(seat: Bounds, slot: Bounds, side: string) {
  const horizontal = slot.left < seat.right && slot.right > seat.left;
  const vertical = slot.top < seat.bottom && slot.bottom > seat.top;
  const aligned =
    (side === 'top' && horizontal && seat.bottom <= slot.top) ||
    (side === 'bottom' && horizontal && slot.bottom <= seat.top) ||
    (side === 'left' && vertical && seat.right <= slot.left) ||
    (side === 'right' && vertical && slot.right <= seat.left);
  if (!aligned)
    throw new Error('Hearts trick card is not facing its named player');
}

export function checkHeartsSeatRows(canvas: HTMLElement) {
  const board = canvas.querySelector<HTMLElement>(
    '[data-component="CardTable"]'
  );
  const context = board?.querySelector<HTMLElement>('[role="group"]');
  if (!board || !context) throw new Error('Missing Hearts table');
  assertHeartsContextBounds(context.getBoundingClientRect());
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

/** A seat's plate, and what it draws on it: the person, each tag, each fact. */
export type HeartsSeatBounds = {
  readonly position: string;
  readonly plate: Bounds;
  readonly parts: readonly Bounds[];
};

/** Half a pixel: a box laid out on a fraction never counts as outside. */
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

/**
 * Every seat is whole on the felt, holds all it draws, and lies over no
 * other seat nor anything in the `middle` of the table (the trick's cards,
 * the tag on the card that took it, the places of a pass).
 */
export function assertHeartsSeatBounds(
  felt: Bounds,
  seats: readonly HeartsSeatBounds[],
  middle: readonly Bounds[]
) {
  for (const [index, seat] of seats.entries()) {
    if (!inside(seat.plate, felt))
      throw new Error(`Hearts ${seat.position} seat leaves the felt`);
    if (seat.parts.some((part) => !inside(part, seat.plate)))
      throw new Error(`Hearts ${seat.position} seat draws outside its plate`);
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

/** The felt of a 360px phone: narrower, a side seat cannot hold a fact whole. */
const SMALLEST_SEATED_FELT = 352;

const drawn = (element: Element): boolean => {
  const box = element.getBoundingClientRect();
  return box.width > 1 && box.height > 1;
};
const boxes = (felt: Element, selector: string): Bounds[] =>
  [...felt.querySelectorAll(selector)]
    .filter(drawn)
    .map((element) => element.getBoundingClientRect());

/** The seats as drawn, read without scrolling; a folded table has none. */
export function checkHeartsSeats(canvas: HTMLElement) {
  const felt = canvas.querySelector<HTMLElement>('[data-table-felt]');
  if (!felt || !drawn(felt)) return;
  const bounds = felt.getBoundingClientRect();
  if (bounds.width < SMALLEST_SEATED_FELT) return;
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

/** The phone table must leave space for the full hand and its pass action. */
export function assertHeartsContextBounds(context: Bounds) {
  if (context.width < 416 && context.height > 256)
    throw new Error('Hearts phone context crowds the hand');
}
