import { expect, test } from 'bun:test';
import { HeartsBoard } from '@libs/hearts-client-ts/hearts-board';
import { heartsRules } from '@libs/hearts-shared-ts/hearts-rules';
import { flush } from 'solid-js';
import { renderBoard } from './render';

function passing() {
  const view = renderBoard(() => (
    <HeartsBoard
      position={heartsRules.initial()}
      orientation="white"
      interactive
      sound={false}
      syncKey={0}
      setup={null}
      hand="2C3C"
      committed={[]}
      commitment={null}
      testId="gesture"
      onAction={() => {
        throw new Error('Inspecting or choosing a card must not send the pass');
      }}
    />
  ));
  flush();
  const felt = view.container.querySelector<HTMLElement>(
    '[data-hearts-viewport]'
  );
  const card =
    view.container.querySelector<HTMLButtonElement>('button[data-card]');
  if (!felt || !card) throw new Error('Missing playable hand or table');
  felt.getBoundingClientRect = () => new DOMRect(10, 20, 390, 250);
  card.setPointerCapture = () => undefined;
  return { felt, card, view };
}

function contact(
  target: HTMLElement,
  type: string,
  [x, y]: [number, number],
  id = 1
) {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1,
      clientX: x,
      clientY: y,
      pointerId: id,
      isPrimary: id === 1,
    })
  );
  flush();
}

test('a second finger cancels the pickup until release; a fresh drop selects exactly once', () => {
  const { card, felt } = passing();
  contact(card, 'pointerdown', [30, 400]);
  contact(card, 'pointermove', [40, 220]);
  contact(felt, 'pointerdown', [100, 140], 2);
  contact(felt, 'pointerup', [40, 220]);
  contact(felt, 'pointerup', [100, 140], 2);
  expect(card.getAttribute('aria-pressed')).toBe('false');
  contact(card, 'pointerdown', [30, 400]);
  contact(card, 'pointermove', [40, 220]);
  contact(card, 'pointerup', [40, 220]);
  card.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })
  );
  flush();
  expect(card.getAttribute('aria-pressed')).toBe('true');
});

// regression: hearts-focus-transfer-cancels-tap
test('tab focus moving from the first card to the second does not cancel the next tap', () => {
  const { card, view } = passing();
  const next = view.getByTestId('gesture-card-3C');
  card.focus();
  contact(next, 'pointerdown', [80, 400]);
  next.focus();
  contact(next, 'pointerup', [80, 400]);
  next.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 })
  );
  flush();
  expect(next.getAttribute('aria-pressed')).toBe('true');
});

test('pickup preserves hand layout and pointer cancellation clears the offset', () => {
  const { card } = passing();
  card.style.translate = '40px 90px';
  contact(card, 'pointerdown', [30, 400]);
  contact(card, 'pointermove', [40, 220]);
  expect(card.style.translate).toBe('40px 90px');
  expect(card.style.transform).toBe('translate(10px, -180px)');
  contact(card, 'pointercancel', [40, 220]);
  expect(card.style.transform).toBe('');
  expect(card.style.translate).toBe('40px 90px');
  expect(card.getAttribute('aria-pressed')).toBe('false');
});

test('a filled pass place returns its card without submitting', () => {
  const { card, view } = passing();
  card.click();
  flush();
  const place = view.getByRole('button', { name: /Remove .* from pass/ });
  place.click();
  flush();
  expect(card.getAttribute('aria-pressed')).toBe('false');
  expect(
    view.queryByRole('button', { name: /Remove .* from pass/ })
  ).toBeNull();
});

test('a position change mid-press cannot activate the next position', () => {
  const { card } = passing();
  const root = card.closest<HTMLElement>('[data-hearts-table]');
  if (!root) throw new Error('Missing table');
  contact(card, 'pointerdown', [40, 400]);
  root.dataset['position'] = 'another deal';
  contact(card, 'pointerup', [40, 400]);
  card.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
  flush();
  expect(card.getAttribute('aria-pressed')).toBe('false');
});
