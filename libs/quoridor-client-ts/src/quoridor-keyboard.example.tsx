import { expect, userEvent, within } from 'storybook/test';

export async function cancelQuoridorWallWithKeyboard(
  canvasElement: HTMLElement
) {
  const canvas = within(canvasElement);
  canvas.getByTestId('game-session-board-coordinates').focus();
  await userEvent.keyboard('{Enter}');
  await userEvent.click(canvas.getByTestId('game-session-board-mode-h'));
  const anchor = canvas.getByTestId('game-session-board-action-d4h');
  anchor.focus();
  await userEvent.keyboard('{Enter}');
  await expect(
    canvas.getByTestId('game-session-board-wall-commit')
  ).toBeEnabled();
  await expect(anchor).toHaveAttribute('data-preview-edge-top', 'true');
  await userEvent.keyboard('{Escape}');
  await expect(
    canvas.queryByTestId('game-session-board-wall-commit')
  ).not.toBeInTheDocument();
  await expect(anchor).toHaveAttribute('data-preview-edge-top', 'false');
  await expect(anchor).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  await expect(
    canvas.getByTestId('game-session-board-wall-commit')
  ).toBeEnabled();
  const vertical = canvas.getByTestId('game-session-board-mode-v');
  vertical.focus();
  await userEvent.keyboard('{Enter}');
  await expect(vertical).toHaveFocus();
  await expect(vertical).toHaveAttribute('aria-pressed', 'true');
  await expect(
    canvas.getByTestId('game-session-board-action-d4v')
  ).toHaveAttribute('data-preview-edge-right', 'true');
  await userEvent.click(canvas.getByTestId('game-session-board-wall-cancel'));
  await expect(
    canvas.queryByTestId('game-session-board-wall-commit')
  ).not.toBeInTheDocument();
}
