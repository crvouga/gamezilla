import { expect, mock, test } from 'bun:test';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { EditableBugReport } from '@pkgs/feedback-client-ts/bug-report-form.example';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { flush } from 'solid-js';

// regression: feedback-story-drops-typed-description
test('the feedback example retains each keystroke through submission', async () => {
  const describe = mock();
  const send = mock();
  const view = renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
      <EditableBugReport
        description=""
        screenshots={[]}
        attachments={[]}
        adding={0}
        phase="draft"
        notice={null}
        waiting={0}
        onDescribe={describe}
        onSend={send}
        onAddFiles={() => {}}
        onRemoveScreenshot={() => {}}
        onRemoveAttachment={() => {}}
        onDiscard={() => {}}
        onClose={() => {}}
      />
    </ThemeProvider>
  ));
  const field = view.getByRole('textbox', {
    name: 'What happened?',
  });
  if (!(field instanceof HTMLTextAreaElement))
    throw new Error('the description is not a text area');
  for (const letter of 'It froze') {
    field.value += letter;
    field.dispatchEvent(
      new InputEvent('input', { bubbles: true, data: letter })
    );
    await Promise.resolve();
    flush();
  }
  expect(field.value).toBe('It froze');
  expect(describe).toHaveBeenLastCalledWith('It froze');
  view.getByRole('button', { name: 'Send bug report' }).click();
  expect(send).toHaveBeenCalledTimes(1);
});

// regression: feedback-drop-files-onto-bug-report
test('files dropped anywhere on the draft reach the bug report together, whatever their type', async () => {
  const added =
    mock<(files: readonly { name: string; contentType: string }[]) => void>();
  const view = renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
      <EditableBugReport
        description=""
        screenshots={[]}
        attachments={[]}
        adding={0}
        phase="draft"
        notice={null}
        waiting={0}
        onDescribe={() => {}}
        onSend={() => {}}
        onAddFiles={added}
        onRemoveScreenshot={() => {}}
        onRemoveAttachment={() => {}}
        onDiscard={() => {}}
        onClose={() => {}}
      />
    </ThemeProvider>
  ));
  const zone = view.getByTestId('bug-report-drop-zone');
  const video = new File(['v'], 'froze.mp4', { type: 'video/mp4' });
  const log = new File(['l'], 'console.log', { type: '' });
  const carrying = {
    types: ['Files'],
    items: [
      { kind: 'file', type: 'video/mp4' },
      { kind: 'file', type: '' },
    ],
    files: [video, log],
  };
  const dragEnter = new Event('dragenter', { bubbles: true, cancelable: true });
  Object.defineProperty(dragEnter, 'dataTransfer', { value: carrying });
  view
    .getByRole('textbox', { name: 'What happened?' })
    .dispatchEvent(dragEnter);
  expect(zone).toHaveAttribute('data-dragging');
  expect(view.getByText('Drop to add to your bug report')).toBeVisible();
  const drop = new Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(drop, 'dataTransfer', { value: carrying });
  view.getByRole('textbox', { name: 'What happened?' }).dispatchEvent(drop);
  await Promise.resolve();
  expect(added).toHaveBeenCalledTimes(1);
  const [files = []] = added.mock.calls[0] ?? [];
  expect(files.map(({ name, contentType }) => [name, contentType])).toEqual([
    ['froze.mp4', 'video/mp4'],
    ['console.log', ''],
  ]);
});

function byTestId(testId: string): HTMLElement {
  const found = document.querySelector<HTMLElement>(
    `[data-testid="${testId}"]`
  );
  if (found === null) throw new Error(`Expected ${testId} to be rendered`);
  return found;
}

test('attachments are listed by name and size, and each can be removed', () => {
  const removed = mock();
  const { clock, timers } = createHarnessClock();
  const view = renderWithI18n(() => (
    <ClockProvider clock={clock} timers={timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <EditableBugReport
          description=""
          screenshots={[]}
          attachments={[{ id: 'video', name: 'froze.mp4', size: 3_400_000 }]}
          adding={0}
          phase="draft"
          notice="too-many-attachments"
          waiting={0}
          onDescribe={() => {}}
          onSend={() => {}}
          onAddFiles={() => {}}
          onRemoveScreenshot={() => {}}
          onRemoveAttachment={removed}
          onDiscard={() => {}}
          onClose={() => {}}
        />
      </ThemeProvider>
    </ClockProvider>
  ));
  expect(view.getByText('froze.mp4 · 3.2 MB')).toBeVisible();
  // A refusal floats over the dialog as a toast, outside the form.
  const notice = byTestId('bug-report-notice');
  expect(notice).toHaveTextContent('Remove one to add another.');
  expect(notice.closest('[data-component="ToastStack"]')).not.toBeNull();
  view.getByRole('button', { name: 'Remove froze.mp4' }).click();
  expect(removed).toHaveBeenCalledWith('video');
});

// A sent bug report is never a page of its own: the surface closes and a
// toast says so (see bug-report-surface-exit.test.tsx).
test('a sent bug report leaves no success block behind in the form', () => {
  const view = renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
      <EditableBugReport
        description=""
        screenshots={[]}
        attachments={[]}
        adding={0}
        phase="done"
        notice="sent"
        waiting={0}
        onDescribe={() => {}}
        onSend={() => {}}
        onAddFiles={() => {}}
        onRemoveScreenshot={() => {}}
        onRemoveAttachment={() => {}}
        onDiscard={() => {}}
        onClose={() => {}}
      />
    </ThemeProvider>
  ));
  expect(document.querySelector('[data-testid="bug-report-done"]')).toBeNull();
  expect(
    document.querySelector('[data-testid="bug-report-notice"]')
  ).toBeNull();
  expect(
    view.container.querySelector('[data-component="SuccessState"]')
  ).toBeNull();
  expect(view.getByTestId('bug-report-form')).toBeVisible();
});

test('the bug report file input enables multi-select and forwards all chosen files together', async () => {
  const added =
    mock<(files: readonly { name: string; contentType: string }[]) => void>();
  const view = renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
      <EditableBugReport
        description=""
        screenshots={[]}
        attachments={[]}
        adding={0}
        phase="draft"
        notice={null}
        waiting={0}
        onDescribe={() => {}}
        onSend={() => {}}
        onAddFiles={added}
        onRemoveScreenshot={() => {}}
        onRemoveAttachment={() => {}}
        onDiscard={() => {}}
        onClose={() => {}}
      />
    </ThemeProvider>
  ));
  const input = view.getByTestId('bug-report-files');
  if (!(input instanceof HTMLInputElement))
    throw new Error('bug-report-files is not an input element');
  expect(input.multiple).toBe(true);
  expect(input.hasAttribute('multiple')).toBe(true);
  const first = new File(['a'], 'screen-1.png', { type: 'image/png' });
  const second = new File(['b'], 'screen-2.png', { type: 'image/png' });
  const third = new File(['c'], 'trace.log', { type: 'text/plain' });
  Object.defineProperty(input, 'files', {
    configurable: true,
    value: [first, second, third],
  });
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await Promise.resolve();
  expect(added).toHaveBeenCalledTimes(1);
  const [files = []] = added.mock.calls[0] ?? [];
  expect(files.map(({ name }) => name)).toEqual([
    'screen-1.png',
    'screen-2.png',
    'trace.log',
  ]);
});

test('opening while a screenshot is still being captured shows an immediate loading status', () => {
  const view = renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
      <EditableBugReport
        description=""
        screenshots={[]}
        attachments={[]}
        adding={1}
        phase="draft"
        notice={null}
        waiting={0}
        onDescribe={() => {}}
        onSend={() => {}}
        onAddFiles={() => {}}
        onRemoveScreenshot={() => {}}
        onRemoveAttachment={() => {}}
        onDiscard={() => {}}
        onClose={() => {}}
      />
    </ThemeProvider>
  ));
  expect(view.getByTestId('bug-report-capturing')).toHaveTextContent(
    'Taking screenshot…'
  );
  expect(view.queryByText('No screenshot will be sent.')).toBeNull();
});

test('compressing a video shows a compressing status instead of taking screenshot', () => {
  const view = renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
      <EditableBugReport
        description=""
        screenshots={[]}
        attachments={[]}
        adding={1}
        compressing
        phase="draft"
        notice={null}
        waiting={0}
        onDescribe={() => {}}
        onSend={() => {}}
        onAddFiles={() => {}}
        onRemoveScreenshot={() => {}}
        onRemoveAttachment={() => {}}
        onDiscard={() => {}}
        onClose={() => {}}
      />
    </ThemeProvider>
  ));
  expect(view.getByTestId('bug-report-compressing')).toHaveTextContent(
    'Compressing video…'
  );
  expect(view.queryByTestId('bug-report-capturing')).toBeNull();
});
