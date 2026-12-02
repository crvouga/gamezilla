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
  const seatBoxes = [...context.children]
    .map(
      (child) =>
        `${child.localName}${child.getAttribute('data-position') ?? ''} ${describe(child.getBoundingClientRect())} [${[...child.children].map((inner) => `${inner.localName} ${describe(inner.getBoundingClientRect())}`).join('; ')}]`
    )
    .join(', ');
  assertHeartsContextBounds(context.getBoundingClientRect(), seatBoxes);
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

export function assertHeartsContextBounds(context: Bounds, seats = '') {
  if (context.width < 416 && context.height > 256)
    throw new Error(
      `Hearts phone context crowds the hand: ${describe(context)}; seats ${seats}`
    );
}
