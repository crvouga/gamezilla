import { expect, mock, test } from 'bun:test';
import { FileDropZone } from '@pkgs/ui-root-client-ts/file-drop-zone';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { fireEvent, render } from '@solidjs/testing-library';

const VIDEO = new File(['v'], 'crash.mp4', { type: 'video/mp4' });
const PICTURE = new File(['p'], 'board.png', { type: 'image/png' });

function carrying(files: readonly File[]) {
  return {
    dataTransfer: {
      types: ['Files'],
      items: files.map((file) => ({ kind: 'file', type: file.type })),
      files,
    },
  };
}

function mounted(
  options: { accept?: readonly string[]; disabled?: boolean } = {},
  onSelect = mock((_files: readonly File[]) => undefined),
  onReject = mock((_files: readonly File[]) => undefined)
) {
  const view = render(() => (
    <ThemeProvider fixedLayout={{ width: 600, height: 400 }}>
      <FileDropZone
        label="Add files"
        dragLabel="Drop to add"
        rejectLabel="These cannot be added"
        accept={options.accept}
        disabled={options.disabled}
        onSelect={onSelect}
        onReject={onReject}
        testId="chooser"
      >
        {(open) => (
          <button type="button" onClick={open}>
            Add files
          </button>
        )}
      </FileDropZone>
    </ThemeProvider>
  ));
  const zone = view.container.querySelector<HTMLElement>(
    '[data-component="FileDropZone"]'
  );
  if (!zone) throw new Error('No drop zone');
  return { view, zone, onSelect, onReject };
}

test('files dragged over the zone show where to drop them, and dragging away stops it', async () => {
  const { view, zone } = mounted();
  expect(view.queryByText('Drop to add')).toBeNull();
  fireEvent.dragEnter(zone, carrying([VIDEO]));
  expect(await view.findByText('Drop to add')).toBeVisible();
  expect(zone).toHaveAttribute('data-dragging');
  fireEvent.dragLeave(zone, carrying([VIDEO]));
  expect(view.queryByText('Drop to add')).toBeNull();
});

test('every file dropped, of any type, reaches the screen once in the order given', () => {
  const { zone, onSelect, onReject } = mounted();
  fireEvent.dragEnter(zone, carrying([PICTURE, VIDEO]));
  fireEvent.drop(zone, carrying([PICTURE, VIDEO]));
  expect(onSelect).toHaveBeenCalledTimes(1);
  expect(onSelect).toHaveBeenCalledWith([PICTURE, VIDEO]);
  expect(onReject).not.toHaveBeenCalled();
});

test('files chosen from the chooser reach the screen like dropped ones', () => {
  const { view, onSelect } = mounted();
  const input = view.getByTestId('chooser');
  if (!(input instanceof HTMLInputElement))
    throw new Error('chooser is not an input element');
  expect(input.multiple).toBe(true);
  expect(input.hasAttribute('multiple')).toBe(true);
  expect(input.hasAttribute('hidden')).toBe(false);
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: [PICTURE, VIDEO],
  });
  fireEvent.change(input);
  expect(onSelect).toHaveBeenCalledWith([PICTURE, VIDEO]);
});

test('the same file can be added again', () => {
  const { view, onSelect } = mounted();
  const input = view.getByTestId('chooser');
  for (let round = 0; round < 2; round++) {
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [VIDEO],
    });
    fireEvent.change(input);
  }
  expect(onSelect).toHaveBeenCalledTimes(2);
});

test('files the zone will not take are named before the drop and reported after it', async () => {
  const { view, zone, onSelect, onReject } = mounted({ accept: ['image/*'] });
  fireEvent.dragEnter(zone, carrying([VIDEO]));
  expect(await view.findByText('These cannot be added')).toBeVisible();
  expect(zone).toHaveAttribute('data-drag-reject');
  fireEvent.drop(zone, carrying([VIDEO]));
  expect(onSelect).not.toHaveBeenCalled();
  expect(onReject).toHaveBeenCalledWith([VIDEO]);
});

test('a disabled zone takes nothing and shows no place to drop', () => {
  const { view, zone, onSelect } = mounted({ disabled: true });
  fireEvent.dragEnter(zone, carrying([VIDEO]));
  expect(view.queryByText('Drop to add')).toBeNull();
  fireEvent.drop(zone, carrying([VIDEO]));
  expect(onSelect).not.toHaveBeenCalled();
});
