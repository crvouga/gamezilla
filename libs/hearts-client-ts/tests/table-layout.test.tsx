import { afterEach, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HeartsBoard } from '@libs/hearts-client-ts/hearts-board';
import {
  heartsFrame,
  heartsOutline,
} from '@libs/hearts-client-ts/hearts-frame';
import { heartsRules } from '@libs/hearts-shared-ts/hearts-rules';
import type { GameBoardProps } from '@pkgs/turn-game-shared-ts/game-presentation';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { byTestId, renderBoard } from './render';

afterEach(cleanup);

const HAND = '2C3C4C5C6C2H3H4H5H6H7H8H9H';

function board(overrides: Partial<GameBoardProps> = {}) {
  return renderBoard(() => (
    <HeartsBoard
      position={heartsRules.initial()}
      orientation="white"
      interactive
      sound={false}
      syncKey={0}
      setup={null}
      hand={HAND}
      committed={[]}
      commitment={null}
      testId="hearts"
      onAction={() => undefined}
      {...overrides}
    />
  ));
}

// regression: hearts-seat-facts-shown-twice
test("the players' strips name their seat; the table alone says each seat's cards and score", () => {
  const position = heartsRules.initial();
  expect(heartsFrame.seats.stat(position, 'black')).toBeNull();
  expect(heartsFrame.seats.facts(position, 'black', [])).toEqual(['West']);
  expect(heartsFrame.seats.facts(position, 'white', ['white'])).toEqual([
    'South',
  ]);
  board();
  const west = byTestId('hearts-seat-black').textContent ?? '';
  expect(west).toContain('13 cards');
  expect(west).toContain('Score 0');
  expect(west).toContain('Choosing');
});

// regression: hearts-turn-line-shown-twice
test('the table keeps its sentence for a listener and leaves the eye to the turn line', () => {
  board();
  const center = byTestId('hearts-center');
  expect(center.textContent).toContain(
    'Pass three cards to the left, to West.'
  );
  expect(center.getAttribute('aria-live')).toBe('polite');
  expect(center.getAttribute('data-spoken-only')).toBe('true');
  cleanup();
  board({ hand: null });
  expect(byTestId('hearts-center').getAttribute('data-spoken-only')).toBe(
    'false'
  );
});

// regression: hearts-pass-pending-unlabelled
test('a pass being sent keeps its words beside the spinner', () => {
  board();
  for (const card of ['2C', '3C', '4C'])
    fireEvent.click(byTestId(`hearts-card-${card}`));
  fireEvent.click(byTestId('hearts-pass'));
  const pass = byTestId('hearts-pass');
  expect(pass.getAttribute('aria-busy')).toBe('true');
  expect(pass.textContent).toContain('Passing your cards…');
});

// regression: hearts-table-tall-while-passing
test('while cards are passed the seats hold no room for a played card', () => {
  board();
  expect(byTestId('hearts-seat-black').getAttribute('data-trick')).toBe(
    'false'
  );
});

// regression: hearts-pass-status-contradicts
test('a pass on its way locks the hand and the line never asks to choose again', () => {
  board();
  expect(byTestId('hearts-center').textContent).not.toContain('Choose');
  for (const card of ['2C', '3C', '4C'])
    fireEvent.click(byTestId(`hearts-card-${card}`));
  fireEvent.click(byTestId('hearts-pass'));
  for (const card of ['2C', '3C', '4C']) {
    expect(byTestId(`hearts-card-${card}`).getAttribute('aria-pressed')).toBe(
      'true'
    );
    expect(byTestId(`hearts-card-${card}`).getAttribute('aria-disabled')).toBe(
      'true'
    );
  }
  expect(byTestId('hearts-card-5C').getAttribute('aria-disabled')).toBe('true');
  expect(byTestId('hearts-center').textContent).not.toContain('Choose');
});

// regression: hearts-hand-greyed-while-passing
test('a pass on its way keeps the hand at full contrast; only a refused card dims', () => {
  board();
  for (const card of ['2C', '3C', '4C'])
    fireEvent.click(byTestId(`hearts-card-${card}`));
  fireEvent.click(byTestId('hearts-pass'));
  expect(byTestId('hearts-card-5C').getAttribute('aria-disabled')).toBe('true');
  expect(byTestId('hearts-card-5C').getAttribute('data-refused')).toBe('false');
});

// regression: hearts-phone-hand-slivers
// regression: hearts-phone-hand-overlapping-rows
test('thirteen cards sit in two rows, every corner in view, each named by its suit', () => {
  board();
  const hand = byTestId('hearts-hand');
  expect(hand.getAttribute('data-crowded')).toBe('true');
  expect(hand.style.getPropertyValue('--hand-span')).toBe('6');
  const cards = [...hand.querySelectorAll('button')];
  expect(cards).toHaveLength(13);
  expect(cards.every((card) => card.parentElement === hand)).toBe(true);
  expect(
    cards.map((card) =>
      (card as HTMLElement).style.getPropertyValue('--hand-row')
    )
  ).toEqual(['0', '0', '0', '0', '0', '0', '0', '1', '1', '1', '1', '1', '1']);
  expect(byTestId('hearts-card-2H').textContent).toContain('hearts');
  expect(byTestId('hearts-card-2H').textContent).toContain('♥');
});

// regression: hearts-pass-pending-primary
test('the count chosen sits beside the Pass button, which goes quiet once sent', () => {
  board();
  const action = () => byTestId('hearts-pass');
  expect(action().textContent).toContain('Pass to West');
  expect(action().parentElement?.textContent).toContain('0 of 3 chosen');
  for (const card of ['2C', '3C', '4C'])
    fireEvent.click(byTestId(`hearts-card-${card}`));
  expect(action().parentElement?.textContent).toContain('3 of 3 chosen');
  expect(action().getAttribute('data-variant')).toBe('solid');
  fireEvent.click(action());
  expect(action().getAttribute('data-variant')).toBe('ghost');
  expect(action().getAttribute('aria-busy')).toBe('true');
});

// regression: hearts-pass-centre-empty
test('the middle of the table shows where the pass goes and the cards chosen', () => {
  board();
  const table = byTestId('hearts');
  expect(table.textContent).toContain('Passing to West, on your left');
  fireEvent.click(byTestId('hearts-card-2C'));
  const placed = table.querySelectorAll('[data-filled="true"]');
  expect(placed).toHaveLength(1);
  expect(placed[0]?.textContent).toContain('♣');
});

test('the passing order of the four deals, the one under way marked', () => {
  expect(heartsFrame.outline).toBe(heartsOutline);
  expect(heartsOutline(heartsRules.initial())).toEqual([
    { label: 'Deal 1', detail: 'Pass left', current: true },
    { label: 'Deal 2', detail: 'Pass right', current: false },
    { label: 'Deal 3', detail: 'Pass across', current: false },
    { label: 'Deal 4', detail: 'No passing', current: false },
  ]);
});

// regression: hearts-story-pass-already-sent
test('the pass-three-cards story stops before passing; another story sends the pass', () => {
  const stories = readFileSync(
    join(import.meta.dirname, '../src/hearts-board.stories.tsx'),
    'utf8'
  );
  const story = (name: string): string => {
    const start = stories.indexOf(`export const ${name}: Story = {`);
    if (start < 0) throw new Error(`no story ${name}`);
    return stories.slice(start, stories.indexOf('\n};\n', start));
  };
  const ready = story('PassThreeCards');
  expect(ready).toContain('chooseThree(canvasElement)');
  expect(ready).not.toContain('userEvent.click');
  expect(ready).toContain("toHaveAttribute('data-variant', 'solid')");
  expect(ready).toContain('not.toHaveBeenCalled()');
  const sending = story('PassSending');
  expect(sending).toContain("findByTestId('game-session-board-pass')");
  expect(sending).toContain('toHaveBeenCalledWith(writeCards(PASSED))');
});
