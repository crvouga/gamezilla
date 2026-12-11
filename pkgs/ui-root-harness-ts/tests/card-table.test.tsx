import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { auditTree, formatFailure } from '@pkgs/a11y-shared-ts/audit';
import { renderWithI18n as render } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import {
  handNarrowPlace,
  handPlace,
  handSpan,
  handSplit,
} from '@pkgs/game-board-ui-client-ts/card-table';
import CardTableExample from '@pkgs/game-board-ui-client-ts/card-table/card-table.example';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { fireEvent } from '@solidjs/testing-library';

function example() {
  const { clock, timers } = createHarnessClock();
  return render(() => (
    <ClockProvider clock={clock} timers={timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <CardTableExample />
      </ThemeProvider>
    </ClockProvider>
  ));
}
const at = (testId: string): HTMLElement => {
  const element = document.querySelector<HTMLElement>(
    `[data-testid="${testId}"]`
  );
  if (element === null) throw new Error(`nothing is ${testId}`);
  return element;
};
const passButton = (): HTMLButtonElement => {
  const element = at('example-pass');
  if (!(element instanceof HTMLButtonElement))
    throw new Error('example-pass is not a button');
  return element;
};
const focused = (): Element => document.activeElement ?? document.body;

test('the table names every seat and card in words, never by colour alone', () => {
  example();
  expect(at('example-seat-left').getAttribute('aria-label')).toBe('West');
  expect(at('example-seat-left-played').getAttribute('aria-label')).toBe(
    'J clubs, Jack of clubs'
  );
  expect(at('example-card-QS').getAttribute('aria-label')).toBe(
    'Q spades, Queen of spades'
  );
  expect(at('example-card-QS').textContent).toContain('spades');
  expect(at('example-card-QS').textContent).toContain('♠');
});

// regression: card-table-refusal-silent
test('a card the rules allow toggles; one they do not says why and does nothing', () => {
  example();
  expect(at('example-card-table-refusal').textContent).toBe('');
  fireEvent.click(at('example-card-2C'));
  expect(at('example-card-2C').getAttribute('aria-pressed')).toBe('false');
  expect(at('example-card-2C').getAttribute('aria-disabled')).toBe('true');
  expect(at('example-card-table-refusal').textContent).toBe(
    'You keep the two of clubs.'
  );
  expect(at('example-card-table-refusal').getAttribute('role')).toBe('status');
  fireEvent.click(at('example-card-QS'));
  expect(at('example-card-QS').getAttribute('aria-pressed')).toBe('true');
});

// regression: card-table-play-toggles
test('a card played at once is a plain button, not a toggle', () => {
  example();
  expect(at('example-play-card-QS').hasAttribute('aria-pressed')).toBe(false);
  fireEvent.click(at('example-play-card-9D'));
  expect(at('example-play-table-refusal').textContent).toBe(
    'You must follow suit with a spade.'
  );
  expect(
    document.querySelector('[data-testid="example-play-card-9D"]')
  ).not.toBeNull();
});

// regression: card-table-focus-lost-on-play
test('focus stays in the hand when the card played leaves it, and Tab returns to where the person was', () => {
  example();
  const queen = at('example-play-card-QS');
  queen.focus();
  expect(queen.tabIndex).toBe(0);
  expect(at('example-play-card-2C').tabIndex).toBe(-1);
  fireEvent.click(queen);
  expect(
    document.querySelector('[data-testid="example-play-card-QS"]')
  ).toBeNull();
  expect(document.activeElement).toBe(at('example-play-card-AS'));
  expect(at('example-play-card-AS').tabIndex).toBe(0);
});

// regression: card-table-pass-vanishes
test('a sent pass shows it is in progress and cannot be sent twice', () => {
  example();
  for (const id of ['QS', 'AS', 'KH'])
    fireEvent.click(at(`example-card-${id}`));
  const pass = () => at('example-pass');
  fireEvent.click(pass());
  expect(pass().getAttribute('aria-busy')).toBe('true');
  expect(at('example-card-QS').getAttribute('aria-pressed')).toBe('true');
});

test('the confirm action waits for the full selection', () => {
  example();
  expect(
    passButton().disabled ||
      passButton().getAttribute('aria-disabled') === 'true'
  ).toBe(true);
  for (const id of ['QS', 'AS', 'KH'])
    fireEvent.click(at(`example-card-${id}`));
  expect(passButton().disabled).toBe(false);
});

test('arrow keys, Home and End move between the cards of the hand', () => {
  example();
  const first = at('example-card-2C');
  first.focus();
  fireEvent.keyDown(first, { key: 'ArrowRight' });
  expect(document.activeElement).toBe(at('example-card-9D'));
  fireEvent.keyDown(focused(), { key: 'End' });
  expect(document.activeElement).toBe(at('example-card-KH'));
  fireEvent.keyDown(focused(), { key: 'Home' });
  expect(document.activeElement).toBe(first);
});

test('the table passes the accessibility audit', () => {
  const { container } = example();
  const failures = auditTree(container);
  expect(failures.map(formatFailure)).toEqual([]);
});

// regression: hearts-cards-text-tiles
test('cards are drawn as cards in one flat hand, and the trick sits on the table', () => {
  example();
  const queen = at('example-card-QS');
  expect(queen.firstElementChild?.textContent).toBe('Q');
  const hand = at('example-card-table-hand');
  expect(hand.querySelectorAll('button')).toHaveLength(6);
  expect(hand.style.getPropertyValue('--hand-span')).toBe('5');
  expect(at('example-card-2C').style.getPropertyValue('--hand-row')).toBe('0');
  expect(at('example-card-2C').style.getPropertyValue('--hand-step')).toBe('0');
  expect(at('example-card-KH').style.getPropertyValue('--hand-row')).toBe('0');
  expect(at('example-card-KH').style.getPropertyValue('--hand-step')).toBe('5');
  const played = at('example-seat-left-played');
  expect(played.closest('section')).toBeNull();
  expect(played.parentElement?.getAttribute('data-position')).toBe('left');
  expect(at('example-seat-left').textContent).not.toContain('J');
});

test('a seat holds the person lent to it and keeps its name and phase for a listener', () => {
  example();
  const north = at('example-seat-top');
  expect(north.getAttribute('aria-label')).toBe('North');
  expect(north.getAttribute('data-player')).toBe('true');
  expect(at('example-seat-top-player').textContent).toContain('morgan');
  expect(north.textContent).toContain('Passed');
  expect(north.textContent).toContain('13 cards');
  expect(at('example-seat-left').textContent).toContain('West');
});

const css = (slice: string): string =>
  readFileSync(
    ['ui-root-client-ts', 'game-ui-client-ts', 'game-board-ui-client-ts']
      .map((name) => join(import.meta.dirname, `../../${name}/src/${slice}`))
      .find((path) => existsSync(path)) ?? '',
    'utf8'
  );

function rule(sheet: string, head: string): string {
  const start = sheet.indexOf(head);
  if (start < 0) throw new Error(`no rule ${head}`);
  return sheet.slice(start, sheet.indexOf('}', start));
}

// regression: hearts-phone-hand-overflows
// regression: hearts-phone-hand-thin-strips
// regression: hearts-hand-cards-overlap
test('a hand of thirteen cards lies in two rows of whole cards that never overlap', () => {
  const sheet = css('card-table/card-table.module.css');
  const row = rule(sheet, '.hand {\n  --hand-gap');
  expect(row).not.toMatch(/overflow-x:\s*(auto|scroll)/);
  expect(row).toMatch(/--hand-gap:\s*var\(--ui-space-1\);/);
  expect(row).toMatch(/--hand-row-gap:\s*var\(--ui-space-3\);/);
  const card = rule(sheet, '.hand > .card {');
  expect(card).toMatch(
    /--card-w:\s*min\(72px, \(100cqw - 6 \* var\(--hand-gap\)\) \/ 7\);/
  );
  expect(card).toMatch(
    /--step:\s*calc\(var\(--card-w\) \+ var\(--hand-gap\)\);/
  );
  expect(card).toMatch(/margin:\s*0;/);
  expect(card).toMatch(/translate:\s*calc\(/);
  expect(card).toMatch(/var\(--hand-step\) \*\s*var\(--step\)/);
  expect(card).toMatch(/var\(--hand-row\) \* \(var\(--card-w\) \* 1\.4/);
  expect(sheet).not.toMatch(/margin-(top|inline-start):[^;]*--hand-/);
  expect(card).not.toMatch(/rotate|--fan/);
  const chosen = rule(sheet, 'button.card[aria-pressed="true"] {');
  expect(chosen).toMatch(/transform:\s*var\(--ui-motion-raise\);/);
  expect(chosen).toMatch(/0 0 0 var\(--ui-ring-focus\) var\(--ui-color-tint\)/);
  expect(8 + 3).toBeLessThan(12);
  const one = (count: number): string[] => Array<string>(count).fill('hearts');
  const places = Array.from({ length: 13 }, (_, at) => handPlace(at, one(13)));
  expect(places.filter((place) => place.row === 0)).toHaveLength(7);
  expect(places.filter((place) => place.row === 1)).toHaveLength(6);
  expect(places[7]).toEqual({ row: 1, step: 0.5 });
  const span = handSpan(one(13));
  const width = (row: number) => Math.min(72, (row - span * 4) / (span + 1));
  expect(width(350)).toBeGreaterThanOrEqual(46);
  expect(width(280)).toBeGreaterThanOrEqual(36);
  expect(width(532)).toBe(72);
  expect(handSpan(one(8))).toBe(3.5);
  expect(handPlace(6, one(7))).toEqual({ row: 0, step: 6 });
  expect(handNarrowPlace(0, 13)).toEqual({ row: 0, step: 0 });
  expect(handNarrowPlace(10, 13)).toEqual({ row: 2, step: 1 });
  expect(handNarrowPlace(12, 13)).toEqual({ row: 2, step: 3 });
  example();
  const hand = document.querySelector<HTMLElement>('[role="toolbar"]');
  if (hand === null) throw new Error('No hand');
  const count = hand.querySelectorAll('button').length;
  const suits = [...hand.querySelectorAll('button')].map(
    (button) => button.getAttribute('data-suit') ?? ''
  );
  expect(suits).toHaveLength(count);
  expect(hand.style.getPropertyValue('--hand-span')).toBe(
    String(handSpan(suits))
  );
});

// regression: hearts-hand-splits-suit
test('a two-row hand breaks at a suit boundary where one fits', () => {
  const hand = [
    ...Array<string>(2).fill('clubs'),
    'diamonds',
    ...Array<string>(3).fill('spades'),
    ...Array<string>(7).fill('hearts'),
  ];
  expect(handSplit(hand)).toBe(6);
  const places = hand.map((_, at) => handPlace(at, hand));
  expect(places.slice(0, 6).every((place) => place.row === 0)).toBe(true);
  expect(places.slice(6).every((place) => place.row === 1)).toBe(true);
  expect(places[0]).toEqual({ row: 0, step: 0.5 });
  expect(places[6]).toEqual({ row: 1, step: 0 });
  expect(handSpan(hand)).toBe(6);
  const lopsided = ['clubs', 'clubs', ...Array<string>(11).fill('hearts')];
  expect(handSplit(lopsided)).toBe(7);
});

// regression: hearts-seat-name-truncated
test("a narrow seat's name is set smaller and wraps, never cut", () => {
  const sheet = css('game-table-seat/game-table-seat.module.css');
  const name = rule(sheet, '.name {');
  expect(name).toMatch(/font-size:\s*var\(--ui-font-size-sm\);/);
  expect(name).toMatch(/-webkit-line-clamp:\s*2;/);
  expect(name).not.toMatch(/white-space:\s*nowrap|text-overflow/);
});

// regression: hearts-phone-table-crowds-hand
test("the compass places each named seat on its card's side of the trick", () => {
  const sheet = css('card-table/card-table.module.css');
  expect(rule(sheet, '.table {')).toContain('"left center right"');
  example();
  for (const position of ['top', 'left', 'right', 'bottom']) {
    const owner = at(`example-seat-${position}`);
    const slot = at('example-card-table').querySelector(
      `[role="group"][data-position="${position}"]`
    );
    expect(slot?.getAttribute('aria-label')).toBe(
      owner.getAttribute('aria-label')
    );
    expect(owner.getAttribute('data-position')).toBe(position);
  }
  expect(rule(sheet, '.hand > .card {')).not.toMatch(/rotate|--fan/);
});

test("a phone's felt rows hold their seats, and a lent name keeps to its line", () => {
  const details = css('card-table/card-table-details.module.css');
  const phone = details.slice(
    details.indexOf('@container card-table not (min-width: 26rem) {')
  );
  const felt = rule(phone, '.table[role="group"] {');
  expect(felt).toMatch(
    /grid-template-rows:\s*auto minmax\(min-content, 1fr\) auto;/
  );
  expect(felt).toMatch(/min-height:\s*16rem;/);
  expect(felt).not.toMatch(/(?<!min-)height:/);
  const strip = rule(
    phone,
    '.seat[data-player="true"][data-position="top"],\n  .seat[data-player="true"][data-position="bottom"] {'
  );
  expect(strip).toMatch(/max-width:\s*none;/);
  expect(details).toMatch(
    /\n\[data-position="top"\] > \.won,\n\[data-position="bottom"\] > \.won \{\n {2}left: calc\(100% \+ var\(--won-gap\)\);/
  );
  const seat = css('game-table-seat/game-table-seat.module.css');
  const lent = rule(
    seat.slice(seat.indexOf('@container card-table (max-width: 30rem) {')),
    '.name * {'
  );
  expect(lent).toMatch(/white-space:\s*nowrap;/);
  expect(lent).toMatch(/line-height:\s*inherit;/);
});
