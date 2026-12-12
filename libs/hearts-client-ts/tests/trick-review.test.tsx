import { expect, test } from 'bun:test';
import { HeartsBoard } from '@libs/hearts-client-ts/hearts-board';
import { heartsFrame } from '@libs/hearts-client-ts/hearts-frame';
import { heartsLesson } from '@libs/hearts-client-ts/hearts-lesson';
import { decodeHearts } from '@libs/hearts-shared-ts/hearts-position';
import { heartsRules } from '@libs/hearts-shared-ts/hearts-rules';
import { seatToPlay } from '@libs/hearts-shared-ts/hearts-tricks';
import { fireEvent } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { byTestId, renderBoard } from './render';

test('the lobby offers each format the shared authority accepts', () => {
  const choice = heartsFrame.options[0];
  if (choice?.kind !== 'choice') throw new Error('No format picker');
  for (const option of choice.options) {
    const text = heartsRules.configuration?.apply(
      heartsRules.initial(),
      choice.encode(option.value)
    );
    if (!text) throw new Error('Missing configured position');
    expect(choice.read(text)).toBe(option.value);
  }
});

test('review steps through completed tricks without submitting cards and returns live on an update', () => {
  const [played, setPlayed] = createSignal('2CTC4C9C5D6DAD2H');
  const sent: string[] = [];
  const view = renderBoard(() => (
    <HeartsBoard
      position={`hearts:1:play:0,0,0,0:0:${played()}:-:spot`}
      orientation="white"
      interactive
      sound={false}
      syncKey={0}
      setup={null}
      hand="QS3HAH"
      committed={[]}
      commitment={null}
      testId="review"
      onAction={(action) => sent.push(action)}
    />
  ));
  const press = (name: string) =>
    fireEvent.click(view.getByRole('button', { name }));
  const faces = () => view.container.querySelectorAll('[data-filled="true"]');
  expect(byTestId('review-card-QS').textContent).toContain('+25');
  expect(byTestId('review-card-AH').textContent).toContain('+14');
  press('Review tricks · 2');
  expect(view.queryByRole('toolbar', { name: 'Your hand' })).toBeNull();
  expect(view.container.textContent).toContain('Trick 2 of 2');
  fireEvent.click(byTestId('review-card-TC'));
  expect(byTestId('review-seat-black-played').getAttribute('data-card')).toBe(
    'TC'
  );
  press('Replay trick');
  expect(faces()).toHaveLength(1);
  press('Next card');
  expect(faces()).toHaveLength(2);
  fireEvent.click(byTestId('review-card-AD'));
  expect(faces()).toHaveLength(4);
  press('Back to table');
  expect(view.getByRole('toolbar')).toBeDefined();
  press('Review tricks');
  setPlayed(played() + '4H');
  flush();
  expect(faces()).toHaveLength(1);
  expect(view.getByRole('toolbar')).toBeDefined();
  expect(sent).toEqual([]);
});

test('the Spot challenge restores both decisions and refuses a losing follow', () => {
  const lesson = heartsLesson.find((step) => step.id === 'spot-hearts');
  if (!lesson) throw new Error('Missing Spot lesson');
  const start = lesson.initial();
  expect(lesson.play(start, 'JH', 0)).toBeNull();
  const between = lesson.play(start, 'AH', 0);
  if (!between) throw new Error('Ace should be accepted');
  expect(lesson.reachedGoal?.(between, 1)).toBe(false);
  const deal = decodeHearts(between);
  if (!deal) throw new Error('Missing second decision');
  expect(seatToPlay(deal)).toBe(0);
  expect(lesson.play(between, 'JH', 1)).toBeNull();
  const end = lesson.play(between, '8H', 1);
  if (!end) throw new Error('Eight should be accepted');
  expect(lesson.reachedGoal?.(end, 2)).toBe(true);
});

test('a spectator can replay only completed tricks and return to an unfinished trick without a hand', () => {
  const sent: string[] = [];
  const view = renderBoard(() => (
    <HeartsBoard
      position="hearts:1:play:0,0,0,0:0:2CTC4C9C5D6D:-"
      orientation="red"
      interactive={false}
      sound={false}
      syncKey={0}
      setup={null}
      hand={null}
      committed={[]}
      commitment={null}
      testId="spectator"
      onAction={(action) => sent.push(action)}
    />
  ));
  const visible = () =>
    Array.from(view.container.querySelectorAll('[data-card]'), (card) =>
      card.getAttribute('data-card')
    ).sort();
  expect(visible()).toEqual(['5D', '6D']);
  fireEvent.click(view.getByRole('button', { name: 'Review tricks' }));
  const winners = view.getByRole('toolbar', { name: 'Winning cards by trick' });
  expect(winners.querySelectorAll('button')).toHaveLength(1);
  expect(view.queryByRole('toolbar', { name: 'Your hand' })).toBeNull();
  fireEvent.click(byTestId('spectator-card-TC'));
  expect(visible()).toEqual(['2C', 'TC']);
  fireEvent.click(view.getByRole('button', { name: 'Back to table' }));
  expect(visible()).toEqual(['5D', '6D']);
  expect(view.queryByRole('toolbar')).toBeNull();
  expect(sent).toEqual([]);
});
