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

// regression: battleship-submitting-shot-loses-feedback
test('while the frame submits J10 the firing line stays and the cells are not offered for inspection', () => {
  const [interactive, setInteractive] = createSignal(true);
  const [syncKey, reset] = createSignal(0);
  const actions: string[] = [];
  const view = renderBoard(() => (
    <BattleshipBoard
      position={encodeBattleshipPosition([])}
      orientation="white"
      interactive={interactive()}
      sound={false}
      syncKey={syncKey()}
      setup={fleet}
      hand={null}
      committed={[]}
      commitment={null}
      testId="sending"
      onAction={(cell) => {
        actions.push(cell);
        setInteractive(false);
      }}
    />
  ));
  fireEvent.click(byTestId('sending-target-j10'));
  view.clock.advance(LOCK_ON_MS);
  flush();
  expect(actions).toEqual(['j10']);
  expect(byTestId('sending-firing').textContent).toContain('Firing at J10');
  expect(document.body.textContent).not.toContain('Shots so far');
  setInteractive(true);
  reset(1);
  flush();
  expect(document.querySelector('[data-testid="sending-firing"]')).toBeNull();
  expect(byTestId('sending-hint').textContent).toContain('Tap a cell to fire');
});

test('a viewer who cannot act, with no shot pending, still inspects', () => {
  renderBoard(() => (
    <BattleshipBoard
      position={encodeBattleshipPosition(['a1:miss'])}
      orientation="white"
      interactive={false}
      sound={false}
      syncKey={0}
      setup={fleet}
      hand={null}
      committed={[]}
      commitment={null}
      testId="waiting"
      onAction={() => undefined}
    />
  ));
  fireEvent.click(byTestId('waiting-view-target'));
  expect(document.querySelector('[data-testid="waiting-area-0"]')).toBeNull();
  expect(
    byTestId('waiting-target-grid').querySelectorAll('[data-cell]')
  ).toHaveLength(100);
  expect(document.body.textContent).toContain('Shots so far');
  expect(
    document.querySelector('[data-testid="waiting-confirmation"]')
  ).toBeNull();
});
