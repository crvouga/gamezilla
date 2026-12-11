import { expect, test } from 'bun:test';
import { SwapText } from '@pkgs/ui-root-client-ts/swap-text';
import { screen } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { renderUi } from './render';

test('new words are a new run of text inside the same block', () => {
  const [words, setWords] = createSignal('Your turn');
  renderUi(() => (
    <p data-testid="status" role="status">
      <SwapText>{words()}</SwapText>
    </p>
  ));
  const block = screen.getByTestId('status');
  const first = block.firstElementChild;
  expect(block).toHaveTextContent('Your turn');
  setWords('Waiting for a longer name');
  flush();
  expect(screen.getByTestId('status')).toBe(block);
  expect(block).toHaveTextContent('Waiting for a longer name');
  expect(block.firstElementChild).not.toBe(first);
});

test('the same words keep their run', () => {
  const [words, setWords] = createSignal('Your turn');
  renderUi(() => (
    <p data-testid="status">
      <SwapText>{words()}</SwapText>
    </p>
  ));
  const first = screen.getByTestId('status').firstElementChild;
  setWords('Your turn');
  flush();
  expect(screen.getByTestId('status').firstElementChild).toBe(first);
});
