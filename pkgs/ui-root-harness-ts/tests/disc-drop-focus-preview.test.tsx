import { expect, test } from 'bun:test';
import { renderWithI18n as render } from '@pkgs/bun-test-solid-client-ts/render';
import { DiscDropBoard } from '@pkgs/game-board-ui-client-ts/disc-drop-board';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import { fireEvent } from '@solidjs/testing-library';
import fc from 'fast-check';

function setup(cells = Array.from({ length: 42 }, () => 0)) {
  return render(() => (
    <DiscDropBoard
      cells={cells}
      columns={7}
      rows={6}
      active={1}
      winning={[]}
      interactive
      label="Connect Four"
      prompt="Choose a column"
      keyboardHelp="Left/Right to choose · Enter or Space drops"
      fullColumnPrompt={(column) =>
        `Column ${column + 1} is full. Choose another column.`
      }
      testId="board"
      columnTestId={(column) => `column-${column}`}
      columnLabel={(column) => `Column ${column + 1}`}
      cellLabel={(column, row) => `${column}, ${row}`}
      onDrop={() => undefined}
    />
  ));
}

// regression: connect-four-keyboard-controls-undiscoverable
test('the board describes its keyboard controls and each column declares them', () => {
  const view = setup();
  const column = view.getByTestId('column-0');
  column.focus();
  expect(view.getByTestId('board')).toHaveAccessibleDescription(
    /Left\/Right to choose · Enter or Space drops/
  );
  expect(column).toHaveAttribute(
    'aria-keyshortcuts',
    'ArrowLeft ArrowRight Home End Enter Space'
  );
  view.unmount();
});

// regression: connect-four-pointer-leave-clears-keyboard-preview
test('leaving a hovered column restores the keyboard landing preview', () => {
  const view = setup();
  const focused = view.getByTestId('column-2');
  const hovered = view.getByTestId('column-5');
  focused.focus();
  expect(view.getByTestId('board')).toHaveAttribute('data-preview-cell', '2');
  fireEvent.pointerEnter(hovered);
  expect(view.getByTestId('board')).toHaveAttribute('data-preview-cell', '5');
  fireEvent.pointerLeave(hovered);
  expect(document.activeElement).toBe(focused);
  expect(view.getByTestId('board')).toHaveAttribute('data-preview-cell', '2');
  focused.blur();
  expect(view.getByTestId('board')).toHaveAttribute('data-preview-cell', '-1');
  view.unmount();
});

// regression: connect-four-keyboard-drop-mismatched-preview
test('keyboard activation restores its focused destination before dropping', () => {
  const view = setup();
  const focused = view.getByTestId('column-2');
  focused.focus();
  fireEvent.pointerEnter(view.getByTestId('column-5'));
  fireEvent.keyDown(focused, { key: 'Enter' });
  expect(view.getByTestId('board').getAttribute('data-preview-cell')).toBe('2');
  view.unmount();
});

// regression: connect-four-full-column-silent-feedback
test('a full-column focus explains refusal and restores the instruction on exit', () => {
  const view = setup(
    Array.from({ length: 42 }, (_, index) => (index % 7 === 0 ? 1 : 0))
  );
  const full = view.getByTestId('column-0');
  full.focus();
  expect(full).toHaveAttribute('aria-disabled', 'true');
  expect(full).toHaveAttribute(
    'aria-keyshortcuts',
    'ArrowLeft ArrowRight Home End'
  );
  expect(view.getByTestId('column-1')).toHaveAttribute(
    'aria-keyshortcuts',
    'ArrowLeft ArrowRight Home End Enter Space'
  );
  expect(view.getByTestId('board-prompt').textContent).toBe(
    'Column 1 is full. Choose another column.'
  );
  const before = view.getByTestId('board').getAttribute('data-cells');
  fireEvent.click(full);
  expect(view.getByTestId('board').getAttribute('data-cells')).toBe(before);
  full.blur();
  expect(view.getByTestId('board-prompt').textContent).toBe('Choose a column');
  view.unmount();
});

test('the landing preview restores any focused column after hover or cancellation', () => {
  assertProperty(
    'connect-four-preview-input-ownership',
    fc.property(
      fc.integer({ min: 0, max: 6 }),
      fc.integer({ min: 0, max: 6 }),
      fc.boolean(),
      fc.constantFrom('Enter', ' '),
      (focused, hovered, canceled, key) => {
        const view = setup();
        try {
          view.getByTestId(`column-${focused}`).focus();
          const pointer = view.getByTestId(`column-${hovered}`);
          fireEvent.pointerEnter(pointer);
          fireEvent.keyDown(view.getByTestId(`column-${focused}`), { key });
          expect(
            view.getByTestId('board').getAttribute('data-preview-cell')
          ).toBe(String(focused));
          fireEvent.pointerEnter(pointer);
          if (canceled) fireEvent.pointerCancel(pointer);
          else fireEvent.pointerLeave(pointer);
          expect(
            view.getByTestId('board').getAttribute('data-preview-cell')
          ).toBe(String(focused));
        } finally {
          view.unmount();
        }
      }
    )
  );
});

// regression: connect-four-keyboard-help-repeated-per-column
test('keyboard help is described once on the board, not on every column', () => {
  const view = setup();
  for (let column = 0; column < 7; column++) {
    const button = view.getByTestId(`column-${column}`);
    expect(button).not.toHaveAccessibleDescription(/Enter or Space drops/);
  }
  expect(view.getByTestId('board')).toHaveAccessibleDescription(
    /Enter or Space drops/
  );
  view.unmount();
});

// regression: connect-four-seven-tab-stops
test('the board is one Tab stop that follows the column last focused', () => {
  const view = setup();
  const stops = () =>
    Array.from({ length: 7 }, (_, column) =>
      view.getByTestId(`column-${column}`).getAttribute('tabindex')
    );
  expect(stops()).toEqual(['0', '-1', '-1', '-1', '-1', '-1', '-1']);
  view.getByTestId('column-0').focus();
  fireEvent.keyDown(view.getByTestId('column-0'), { key: 'End' });
  expect(document.activeElement).toBe(view.getByTestId('column-6'));
  expect(stops()).toEqual(['-1', '-1', '-1', '-1', '-1', '-1', '0']);
  view.unmount();
});
