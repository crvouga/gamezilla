import { expect, userEvent, within } from 'storybook/test';
import { assertClear } from './word-tiles-geometry.example';

function queriesOf(element: HTMLElement) {
  return within(element);
}
type Queries = ReturnType<typeof queriesOf>;

export function boardViewButton(
  canvasElement: HTMLElement
): HTMLElement | null {
  return within(canvasElement).queryByRole('button', {
    name: 'Board tools: zoom and find a square',
  });
}

export async function boardViewTools(
  canvasElement: HTMLElement
): Promise<Queries> {
  const button = boardViewButton(canvasElement);
  if (!button) return queriesOf(canvasElement);
  await assertClear(button);
  await userEvent.click(button);
  const dialog = await within(canvasElement.ownerDocument.body).findByRole(
    'dialog',
    { name: 'Board tools' }
  );
  return queriesOf(dialog);
}

export async function closeBoardView(
  canvasElement: HTMLElement
): Promise<void> {
  const body = within(canvasElement.ownerDocument.body);
  if (!body.queryByRole('dialog', { name: 'Board tools' })) return;
  await userEvent.keyboard('{Escape}');
  await expect(
    body.queryByRole('dialog', { name: 'Board tools' })
  ).not.toBeInTheDocument();
  await expect(boardViewButton(canvasElement)).toHaveFocus();
}

export async function enlargeBoard(canvasElement: HTMLElement): Promise<void> {
  const tools = await boardViewTools(canvasElement);
  const enlarge = tools.getByRole('button', { name: 'Enlarge board' });
  if (enlarge.getAttribute('aria-pressed') === 'true')
    return closeBoardView(canvasElement);
  await userEvent.click(enlarge);
  await expect(
    within(canvasElement.ownerDocument.body).queryByRole('dialog', {
      name: 'Board tools',
    })
  ).not.toBeInTheDocument();
}
