import { expect, test } from 'bun:test';
import {
  BattleshipBoard,
  LOCK_ON_MS,
} from '@libs/battleship-client-ts/battleship-board';
import { encodeBattleshipPosition } from '@libs/battleship-shared-ts/battleship-position';
import { fireEvent } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { byTestId, renderBoard } from './render';

const fleet =
  'fleet:carrier@a1h;battleship@a3h;cruiser@a5h;submarine@a7h;destroyer@a9h';

// regression: battleship-pending-shot-has-no-feedback
test('J10 submission shows a busy action until the existing refusal reset permits retry', () => {
  const [syncKey, reset] = createSignal(0);
  const actions: string[] = [];
  const view = renderBoard(() => (
    <BattleshipBoard
      position={encodeBattleshipPosition([])}
      orientation="white"
      interactive
      sound={false}
      syncKey={syncKey()}
      setup={fleet}
      hand={null}
      committed={[]}
      commitment={null}
      testId="feedback"
      onAction={(cell) => actions.push(cell)}
    />
  ));
  fireEvent.click(byTestId('feedback-target-j10'));
  view.clock.advance(LOCK_ON_MS);
  flush();
  expect(byTestId('feedback-firing').textContent).toContain('Firing at J10');
  fireEvent.click(byTestId('feedback-target-i10'));
  view.clock.advance(LOCK_ON_MS);
  flush();
  expect(byTestId('feedback-firing').textContent).toContain('Firing at J10');
  expect(actions).toEqual(['j10']);
  reset(1);
  flush();
  expect(byTestId('feedback-hint').textContent).toContain('Tap a cell to fire');
  fireEvent.click(byTestId('feedback-target-j10'));
  view.clock.advance(LOCK_ON_MS);
  expect(actions).toEqual(['j10', 'j10']);
});

// regression: battleship-spectator-asked-to-aim
test('a spectator inspects Red waters without being told to aim or fire', () => {
  const actions: string[] = [];
  renderBoard(() => (
    <BattleshipBoard
      position={encodeBattleshipPosition(['f10:hit', 'a2:miss'])}
      orientation="white"
      interactive={false}
      sound={false}
      syncKey={0}
      setup={null}
      hand={null}
      committed={[]}
      commitment={null}
      testId="watch"
      onAction={(cell) => actions.push(cell)}
    />
  ));
  fireEvent.click(byTestId('watch-view-target'));
  expect(document.querySelector('[data-testid="watch-area-9"]')).toBeNull();
  expect(document.body.textContent).toContain('Shots so far');
  expect(document.body.textContent).not.toMatch(/Choose a (cell|region)/);
  expect(byTestId('watch-target-f10').getAttribute('aria-label')).toContain(
    'hit'
  );
  fireEvent.click(byTestId('watch-target-f10'));
  expect(actions).toEqual([]);
  expect(
    document.querySelector('[data-testid="watch-confirmation"]')
  ).toBeNull();
});
