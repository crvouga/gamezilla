import { expect, test } from 'bun:test';
import { HeartsBoard } from '@libs/hearts-client-ts/hearts-board';
import { heartsRules } from '@libs/hearts-shared-ts/hearts-rules';
import {
  type UiCue,
  UiCueProvider,
} from '@pkgs/ui-root-client-ts/theme-context';
import { flush } from 'solid-js';
import { renderBoard } from './render';

function passingTable(listen: boolean) {
  const heard: UiCue[] = [];
  const board = () => (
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
      testId="cue"
      onAction={() => undefined}
    />
  );
  const view = renderBoard(() =>
    listen ? (
      <UiCueProvider value={(cue) => heard.push(cue)}>{board()}</UiCueProvider>
    ) : (
      board()
    )
  );
  flush();
  const felt = view.container.querySelector<HTMLElement>(
    '[data-hearts-viewport]'
  );
  const card =
    view.container.querySelector<HTMLButtonElement>('button[data-card]');
  if (!felt || !card) throw new Error('Missing playable hand or table');
  felt.getBoundingClientRect = () => new DOMRect(10, 20, 390, 250);
  card.setPointerCapture = () => undefined;
  return { card, heard };
}

function contact(target: HTMLElement, type: string, [x, y]: [number, number]) {
  target.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      button: 0,
      buttons: type === 'pointerup' ? 0 : 1,
      clientX: x,
      clientY: y,
      pointerId: 1,
      isPrimary: true,
    })
  );
  flush();
}

function dropOnFelt(card: HTMLElement): void {
  contact(card, 'pointerdown', [30, 400]);
  contact(card, 'pointermove', [40, 220]);
  contact(card, 'pointerup', [40, 220]);
}

test('a card dragged onto the felt is chosen for the pass with choose, once', () => {
  const { card, heard } = passingTable(true);
  dropOnFelt(card);
  expect(card.getAttribute('aria-pressed')).toBe('true');
  expect(heard).toEqual(['choose']);
});

test('a chosen card dragged onto the felt again changes nothing and sounds nothing', () => {
  const { card, heard } = passingTable(true);
  dropOnFelt(card);
  dropOnFelt(card);
  expect(card.getAttribute('aria-pressed')).toBe('true');
  expect(heard).toEqual(['choose']);
});

test('a card let go outside the felt returns unchosen and sounds nothing', () => {
  const { card, heard } = passingTable(true);
  contact(card, 'pointerdown', [30, 400]);
  contact(card, 'pointermove', [40, 600]);
  contact(card, 'pointerup', [40, 600]);
  expect(card.getAttribute('aria-pressed')).toBe('false');
  expect(heard).toEqual([]);
});

test('without a sound theme the drag still chooses the card', () => {
  const { card, heard } = passingTable(false);
  dropOnFelt(card);
  expect(card.getAttribute('aria-pressed')).toBe('true');
  expect(heard).toEqual([]);
});
