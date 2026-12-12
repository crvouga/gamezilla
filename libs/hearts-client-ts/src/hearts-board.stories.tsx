import {
  BOARD_CONTROLS_EXCLUDE,
  boardArgs,
  type GameTableStory,
} from '@libs/game-session-client-ts/game-frame-table.example';
import {
  type Card,
  cardLabel,
  writeCards,
} from '@libs/hearts-shared-ts/hearts-cards';
import { twoOfClubsSeat } from '@libs/hearts-shared-ts/hearts-hidden';
import {
  encodeHearts,
  type HeartsPosition,
  INITIAL_HEARTS,
  seatAfter,
  seatOfSide,
  sideOfSeat,
} from '@libs/hearts-shared-ts/hearts-position';
import { legalCards, seatToPlay } from '@libs/hearts-shared-ts/hearts-tricks';
import {
  GAME_SIDES,
  type GameSide,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { createSignal } from 'solid-js';
import { expect, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from 'storybook-solidjs-vite';
import { HeartsBoard } from './hearts-board';
import {
  DEAL,
  heldBy,
  LEADER,
  playing,
  seatToMove,
} from './hearts-deal.example';
import {
  assertHeartsHandBounds,
  checkHeartsSeatRows,
  checkInitialHeartsDeal,
} from './hearts-hand-bounds.checks';
import {
  journeyValue,
  receivedHands,
  renderPassJourney,
} from './hearts-pass-journey.example';
import { withPreferences } from './hearts-saved-preferences';
import { renderHeartsTable } from './hearts-table.example';

const MID_TRICK = playing(18);
const TO_MOVE = seatToMove(MID_TRICK);
const WAITING = sideOfSeat(seatAfter(seatOfSide(TO_MOVE.side), 1));
const TRICK_TAKEN = playing(20);
const SOUTH_HAND = writeCards(heldBy(DEAL.hands, 0));

const meta = {
  id: 'screens-games-hearts-board',
  title: 'Screens/Space/Boards/Hearts/Table',
  component: HeartsBoard,
  tags: ['autodocs'],
  render: (args, context) => renderHeartsTable(args, context),
  parameters: {
    appRouter: true,
    controls: { exclude: [...BOARD_CONTROLS_EXCLUDE] },
  },
  args: boardArgs(encodeHearts(INITIAL_HEARTS), {
    interactive: true,
    hand: SOUTH_HAND,
  }),
} satisfies Meta<typeof HeartsBoard>;
export default meta;
type Story = StoryObj<typeof meta>;

/** The first deal opens with every seat choosing three cards to pass left. */
export const Passing: Story = {
  play: async ({ canvasElement }) => checkInitialHeartsDeal(canvasElement),
};

/**
 * The second deal: the last deal's points are added to the scores, and
 * every seat chooses three cards to pass to the right.
 */
export const SecondDealPassingRight: Story = {
  args: {
    position: encodeHearts({
      deal: 2,
      phase: 'pass',
      scores: [6, 13, 0, 7],
      lead: null,
      plays: [],
      last: [6, 13, 0, 7],
    }),
  },
};

const HOLD_LEADER = sideOfSeat(LEADER);

/**
 * The fourth deal keeps every hand: nobody passes, and whoever holds the
 * two of clubs leads the first trick straight away.
 */
export const KeepCardsDeal: Story = {
  args: {
    position: encodeHearts({
      deal: 4,
      phase: 'play',
      scores: [30, 22, 8, 18],
      lead: LEADER,
      plays: [],
      last: [4, 0, 8, 14],
    }),
    orientation: HOLD_LEADER,
    hand: writeCards(heldBy(DEAL.hands, LEADER)),
  },
  parameters: { table: { turn: HOLD_LEADER } satisfies GameTableStory },
};

/** The person has passed: their three cards stay marked while the others choose. */
export const PassedWaitingForOthers: Story = {
  args: {
    interactive: false,
    commitment: writeCards(heldBy(DEAL.hands, 0).slice(0, 3)),
    committed: ['white', 'red'],
  },
};

/** The person's turn mid-trick: cards that must follow suit are offered, the rest say why not. */
export const YourTurnToPlay: Story = {
  args: {
    position: encodeHearts(MID_TRICK.position),
    orientation: TO_MOVE.side,
    hand: TO_MOVE.hand,
  },
  parameters: { table: { turn: TO_MOVE.side } satisfies GameTableStory },
  play: async ({ canvasElement }) => {
    await canvasElement.ownerDocument.fonts.ready;
    checkHeartsSeatRows(canvasElement);
    const cards = [
      ...canvasElement.querySelectorAll<HTMLButtonElement>(
        '[role="toolbar"] button'
      ),
    ];
    const view = canvasElement.ownerDocument.defaultView;
    if (!view) throw new Error('Missing Hearts viewport');
    assertHeartsHandBounds(
      cards.map((card) => card.getBoundingClientRect()),
      { width: view.innerWidth, height: view.innerHeight }
    );
    const legal = cards.find(
      (card) => card.getAttribute('aria-disabled') === 'false'
    );
    const refused = cards.find(
      (card) => card.getAttribute('data-refused') === 'true'
    );
    if (!legal || !refused) throw new Error('Expected legal and refused cards');
    await expect(getComputedStyle(refused).backgroundColor).not.toBe(
      getComputedStyle(legal).backgroundColor
    );
    await expect(getComputedStyle(refused).boxShadow).toBe('none');
    await expect(getComputedStyle(legal).boxShadow).not.toBe('none');
    await expect(getComputedStyle(legal).filter).toBe('none');
    await expect(legal).not.toHaveAttribute('aria-pressed', 'true');
    await expect(getComputedStyle(refused).borderStyle).toBe('solid');
    await expect(refused.textContent).not.toContain('×');
    const trickCard = canvasElement.querySelector('[data-testid$="-played"]');
    const rank = trickCard?.firstElementChild;
    if (!rank) throw new Error('Expected a card on the trick');
    await expect(trickCard.querySelectorAll('svg')).toHaveLength(1);
    await expect(getComputedStyle(rank, '::after').content).toBe('none');
  },
};

/** Another seat is playing: the hand is shown but nothing can be played. */
export const WaitingForTurn: Story = {
  args: {
    position: encodeHearts(MID_TRICK.position),
    orientation: WAITING,
    hand: writeCards(heldBy(MID_TRICK.hands, seatOfSide(WAITING))),
    interactive: false,
  },
  parameters: { table: { turn: TO_MOVE.side } satisfies GameTableStory },
};

/** A trick has just been taken: who took it, and with which card, until the next lead. */
export const TrickTaken: Story = {
  args: {
    position: encodeHearts(TRICK_TAKEN.position),
    hand: writeCards(heldBy(TRICK_TAKEN.hands, 0)),
    interactive: false,
  },
  play: async ({ canvasElement }) => {
    await canvasElement.ownerDocument.fonts.ready;
    checkHeartsSeatRows(canvasElement);
  },
};

/** A seated player whose cards have not arrived is told so, not shown an empty hand. */
export const CardsOnTheirWay: Story = {
  args: { hand: null },
  play: async ({ canvasElement }) => {
    const table = canvasElement.querySelector<HTMLElement>(
      '[data-hearts-table]'
    );
    if (table === null) throw new Error('The table is missing');
    const canvas = within(table);
    for (const name of ['jordan_plays', 'robin_42']) {
      const [label, ...others] = (await canvas.findAllByText(name)).filter(
        (found) => found.getAttribute('aria-hidden') !== 'true'
      );
      await expect(others).toEqual([]);
      if (label === undefined) throw new Error(`${name} is not at the table`);
      const range = document.createRange();
      range.selectNodeContents(label);
      const lines = [...range.getClientRects()];
      await expect(lines.length).toBe(1);
      await expect(label.scrollWidth).toBeLessThanOrEqual(label.clientWidth);
    }
  },
};

/** A watcher sees the table and the trick, never a hand. */
export const Watching: Story = {
  args: {
    position: encodeHearts(MID_TRICK.position),
    hand: null,
    interactive: false,
  },
  parameters: { table: { viewer: null, turn: TO_MOVE.side } },
};

/** A score passed 100: the final scores, the lowest winning. */
export const GameOver: Story = {
  args: {
    position: encodeHearts({
      deal: 7,
      phase: 'done',
      scores: [42, 104, 38, 76],
      lead: null,
      plays: [],
      last: [0, 26, 0, 0],
    }),
    hand: null,
    interactive: false,
  },
  parameters: {
    table: {
      ending: { winner: 'red', reason: 'lowest score' },
      moves: playing(52).position.plays.map(cardLabel),
    } satisfies GameTableStory,
  },
};

const PASSED = heldBy(DEAL.hands, 0).slice(0, 3);

async function chooseThree(canvasElement: HTMLElement): Promise<void> {
  await checkInitialHeartsDeal(canvasElement);
  const canvas = within(canvasElement);
  for (const card of PASSED)
    await userEvent.click(
      await canvas.findByTestId(`game-session-board-card-${card}`)
    );
  await checkInitialHeartsDeal(canvasElement);
}

/**
 * Three cards chosen, the moment before passing: the filled Pass button
 * beside the count is ready to send them together.
 */
export const PassThreeCards: Story = {
  play: async ({ args, canvasElement }) => {
    await chooseThree(canvasElement);
    const pass = await within(canvasElement).findByTestId(
      'game-session-board-pass'
    );
    await expect(pass).toBeEnabled();
    await expect(pass).toHaveAttribute('data-variant', 'solid');
    await expect(args.onAction).not.toHaveBeenCalled();
  },
};

/** The pass sent: the hand locks and the button says the cards are on their way. */
export const PassSending: Story = {
  play: async ({ args, canvasElement }) => {
    await chooseThree(canvasElement);
    await userEvent.click(
      await within(canvasElement).findByTestId('game-session-board-pass')
    );
    await expect(args.onAction).toHaveBeenCalledWith(writeCards(PASSED));
  },
};

/** Four legal plays update the visible table and remove each played card. */
export const CompleteTrick: Story = {
  render: (args, context) => {
    const [table, setTable] = createSignal(playing(0));
    return renderHeartsTable(
      {
        ...args,
        get position() {
          return encodeHearts(table().position);
        },
        get orientation() {
          return seatToMove(table()).side;
        },
        get hand() {
          return seatToMove(table()).hand;
        },
        onAction: (action) => {
          const current = table();
          const seat = seatToPlay(current.position);
          if (seat === null) throw new Error('Nobody is to play');
          const card = legalCards(
            current.position,
            seat,
            heldBy(current.hands, seat)
          ).find((candidate) => candidate === action);
          if (card === undefined) throw new Error('Illegal story action');
          setTable({
            position: {
              ...current.position,
              plays: [...current.position.plays, card],
            },
            hands: current.hands.map((hand, index) =>
              index === seat ? hand.filter((held) => held !== card) : hand
            ),
          });
        },
      },
      context
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (let count = 0; count < 4; count++) {
      const before = playing(count);
      const seat = seatToPlay(before.position);
      if (seat === null) throw new Error('Nobody is to play');
      const card = legalCards(
        before.position,
        seat,
        heldBy(before.hands, seat)
      )[0];
      if (card === undefined) throw new Error('No legal card');
      await userEvent.click(
        await canvas.findByTestId(`game-session-board-card-${card}`)
      );
      await expect(canvas.getByTestId('game-session-board')).toHaveAttribute(
        'data-position',
        encodeHearts(playing(count + 1).position)
      );
      await expect(
        canvas.queryByTestId(`game-session-board-card-${card}`)
      ).toBeNull();
    }
    await expect(
      canvas.getByTestId('game-session-board-center')
    ).toHaveTextContent('took the trick');
  },
};

/** Acknowledged passing preserves the chosen cards and closes the action. */
export const PassAcknowledged: Story = {
  render: (args, context) => {
    const [commitment, setCommitment] = createSignal<string | null>(null);
    return renderHeartsTable(
      {
        ...args,
        get commitment() {
          return commitment();
        },
        get committed(): readonly GameSide[] {
          return commitment() === null ? [] : ['white'];
        },
        get interactive() {
          return commitment() === null;
        },
        onAction: setCommitment,
      },
      context
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await chooseThree(canvasElement);
    await userEvent.click(await canvas.findByTestId('game-session-board-pass'));
    await expect(canvas.queryByTestId('game-session-board-pass')).toBeNull();
    for (const card of PASSED) {
      await expect(
        canvas.getByTestId(`game-session-board-card-${card}`)
      ).toHaveAttribute('aria-pressed', 'true');
      await expect(
        canvas.getByTestId(`game-session-board-card-${card}`)
      ).toHaveAttribute('aria-disabled', 'true');
    }
    await expect(
      canvas.getByTestId('game-session-board-center')
    ).toHaveTextContent('Waiting for every player to pass');
  },
};

const SEAT_IDENTITIES = ['avery', 'jordan_plays', 'morgan', 'robin_42'];

async function expectFullHandInBounds(
  canvasElement: HTMLElement
): Promise<void> {
  const initial = within(canvasElement)
    .getByTestId('game-session-board-hand')
    .querySelectorAll('button');
  await expect(initial).toHaveLength(13);
  assertHeartsHandBounds(
    [...initial].map((button) => button.getBoundingClientRect()),
    { width: window.innerWidth, height: window.innerHeight }
  );
}

async function expectTableInView(canvasElement: HTMLElement): Promise<void> {
  const tableBounds = within(canvasElement)
    .getByRole('group', { name: 'Hearts table' })
    .getBoundingClientRect();
  await expect(tableBounds.top).toBeGreaterThanOrEqual(0);
  await expect(tableBounds.bottom).toBeLessThanOrEqual(window.innerHeight);
}

async function expectSeatIdentities(canvasElement: HTMLElement): Promise<void> {
  const canvas = within(canvasElement);
  for (const [index, side] of GAME_SIDES.entries()) {
    const identity = journeyValue(SEAT_IDENTITIES[index]);
    const plate = canvas.getByTestId(`game-session-board-seat-${side}`);
    await expect(plate).toHaveTextContent(identity);
    await expect(
      plate.querySelectorAll('[data-component="GameTableSeat"]')
    ).toHaveLength(1);
  }
}

async function playLegalLead(
  canvasElement: HTMLElement,
  hands: (readonly Card[])[],
  position: HeartsPosition
): Promise<HeartsPosition> {
  checkHeartsSeatRows(canvasElement);
  const seat = journeyValue(seatToPlay(position));
  await expectTableInView(canvasElement);
  const canvas = within(canvasElement);
  const buttons = canvas
    .getByTestId('game-session-board-hand')
    .querySelectorAll('button');
  await expect(buttons).toHaveLength(journeyValue(hands[seat]).length);
  assertHeartsHandBounds(
    [...buttons].map((button) => button.getBoundingClientRect()),
    { width: window.innerWidth, height: window.innerHeight }
  );
  for (const card of journeyValue(hands[seat]))
    await expect(
      canvas.getByTestId(`game-session-board-card-${card}`)
    ).toBeVisible();
  const card = journeyValue(
    legalCards(position, seat, journeyValue(hands[seat]))[0]
  );
  await userEvent.click(canvas.getByTestId(`game-session-board-card-${card}`));
  hands[seat] = journeyValue(hands[seat]).filter((held) => held !== card);
  const next: HeartsPosition = {
    ...position,
    plays: [...position.plays, card],
  };
  await expect(canvas.getByTestId('game-session-board')).toHaveAttribute(
    'data-position',
    encodeHearts(next)
  );
  await expectSeatIdentities(canvasElement);
  return next;
}

/** One uninterrupted accepted exchange and first trick, using real legal-card rules. */
export const PassThroughFirstTrick: Story = {
  render: (_args, context) => renderPassJourney(context),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expectFullHandInBounds(canvasElement);
    await chooseThree(canvasElement);
    await userEvent.click(canvas.getByTestId('game-session-board-pass'));
    const hands = receivedHands(PASSED);
    let position: HeartsPosition = {
      ...INITIAL_HEARTS,
      phase: 'play',
      lead: twoOfClubsSeat({ ...DEAL, hands }),
    };
    for (let count = 0; count < 4; count++)
      position = await playLegalLead(canvasElement, hands, position);
    await expect(
      canvas.getByTestId('game-session-board-center')
    ).toHaveTextContent('took the trick');
  },
};

/** The queen is worth thirteen in this trick, distinct from the match score. */
export const QueenTaken: Story = {
  args: {
    position: 'hearts:4:play:10,20,30,40:0:2C3C4C5CQSKSAS2S:-',
    hand: null,
    interactive: false,
  },
};

/**
 * Penalty points on cards and deal points at each seat both switched off:
 * hearts and the queen of spades carry no point marks, and seats show only
 * their scores.
 */
export const WithoutPointMarks: Story = {
  args: {
    position: encodeHearts(MID_TRICK.position),
    orientation: TO_MOVE.side,
    hand: TO_MOVE.hand,
  },
  parameters: { table: { turn: TO_MOVE.side } satisfies GameTableStory },
  render: (args, context) =>
    withPreferences({ penaltyMarks: false, dealPoints: false }, () =>
      renderHeartsTable(args, context)
    ),
};

/** With confirmation on, a tapped card is picked and its place on the table confirms. */
export const ConfirmBeforePlaying: Story = {
  args: {
    position: encodeHearts(MID_TRICK.position),
    orientation: TO_MOVE.side,
    hand: TO_MOVE.hand,
  },
  parameters: { table: { turn: TO_MOVE.side } satisfies GameTableStory },
  render: (args, context) =>
    withPreferences({ confirmPlay: true }, () =>
      renderHeartsTable(args, context)
    ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const play = await canvas.findByRole('button', { name: 'Play card' });
    await expect(play).toBeDisabled();
    const card = canvasElement.querySelector<HTMLButtonElement>(
      '[role="toolbar"] button[aria-disabled="false"]'
    );
    if (!card) throw new Error('Expected a card that can be played');
    await userEvent.click(card);
    await expect(card).toHaveAttribute('aria-pressed', 'true');
    await expect(play).toBeEnabled();
  },
};
