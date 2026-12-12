import { expect, test } from 'bun:test';
import { createQuoridorBoard } from '@libs/quoridor-client-ts/quoridor-board';
import {
  encodeQuoridor,
  newQuoridor,
  playQuoridor,
} from '@libs/quoridor-shared-ts/quoridor';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { renderWithI18n as render } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { fireEvent } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';

function mountBoard(mode: 'classic' | 'hill') {
  const { clock, timers } = createHarnessClock();
  const [game, setGame] = createSignal(newQuoridor(mode));
  const [syncKey, setSyncKey] = createSignal(0);
  const actions: string[] = [];
  const view = render(() => (
    <ClockProvider clock={clock} timers={timers}>
      <ThemeProvider>
        {createQuoridorBoard({
          get position() {
            return encodeQuoridor(game());
          },
          get syncKey() {
            return syncKey();
          },
          orientation: 'white',
          interactive: true,
          sound: false,
          setup: null,
          hand: null,
          committed: [],
          commitment: null,
          testId: 'lifecycle',
          onAction: (action) => actions.push(action),
        }).Board()}
      </ThemeProvider>
    </ClockProvider>
  ));
  fireEvent.click(view.getByTestId('lifecycle-coordinates'));
  const anchor = () => view.getByTestId('lifecycle-action-d4h');
  fireEvent.click(view.getByTestId('lifecycle-mode-h'));
  fireEvent.focus(anchor());
  fireEvent.click(anchor());
  return {
    view,
    anchor,
    actions,
    setSyncKey,
    advance: () =>
      setGame(
        present(playQuoridor(game(), 'e2'), "playQuoridor(game(), 'e2')")
      ),
  };
}

// regression: quoridor-escape-preview-cancel
test('Escape on a selected wall anchor cancels without spending a wall in both variants', () => {
  for (const mode of ['classic', 'hill'] as const) {
    const { view, anchor, actions } = mountBoard(mode);
    fireEvent.keyDown(anchor(), { key: 'Escape' });
    expect(view.queryByTestId('lifecycle-wall-commit')).toBeNull();
    expect(anchor().getAttribute('data-preview-edge-top')).toBe('false');
    expect(actions).toEqual([]);
    view.unmount();
  }
});

// regression: quoridor-stale-preview-on-position-change
test('an incoming move clears both the selected and focused wall preview', () => {
  for (const mode of ['classic', 'hill'] as const) {
    const { view, advance } = mountBoard(mode);
    advance();
    flush();
    expect(view.queryByTestId('lifecycle-wall-commit')).toBeNull();
    expect(
      view
        .getByTestId('lifecycle-action-d4')
        .getAttribute('data-preview-edge-top')
    ).toBe('false');
    expect(view.getByTestId('lifecycle-wall-status').textContent).not.toContain(
      'Preview only'
    );
    view.unmount();
  }
});

// regression: quoridor-stale-preview-on-reset
test('a host reset clears the proposed wall even when the position is unchanged', () => {
  for (const mode of ['classic', 'hill'] as const) {
    const { view, anchor, setSyncKey } = mountBoard(mode);
    setSyncKey(1);
    flush();
    expect(view.queryByTestId('lifecycle-wall-commit')).toBeNull();
    expect(anchor().getAttribute('data-preview-edge-top')).toBe('false');
    view.unmount();
  }
});

// regression: quoridor-mode-switch-loses-keyboard-focus
test('changing wall orientation preserves the focused tool button in both variants', () => {
  for (const mode of ['classic', 'hill'] as const) {
    const { view } = mountBoard(mode);
    const vertical = view.getByTestId('lifecycle-mode-v');
    vertical.focus();
    fireEvent.click(vertical);
    expect(view.getByTestId('lifecycle-mode-v')).toBe(vertical);
    expect(vertical.ownerDocument.activeElement).toBe(vertical);
    expect(vertical.getAttribute('aria-pressed')).toBe('true');
    expect(
      view
        .getByTestId('lifecycle-action-d4v')
        .getAttribute('data-preview-edge-right')
    ).toBe('true');
    view.unmount();
  }
});

test('wall history restores anchors and directions locally and commits only the final plan', () => {
  for (const mode of ['classic', 'hill'] as const) {
    const { view, anchor, actions } = mountBoard(mode);
    expect(view.queryByTestId('compare-routes')).toBeNull();
    fireEvent.keyDown(anchor(), { key: 'r' });
    const vertical = view.getByTestId('lifecycle-action-d4v');
    expect(vertical.getAttribute('data-preview-edge-right')).toBe('true');
    fireEvent.click(view.getByTestId('lifecycle-action-d5v'));
    fireEvent.keyDown(vertical, { key: 'Backspace' });
    expect(vertical.getAttribute('data-preview-edge-right')).toBe('true');
    fireEvent.click(view.getByTestId('lifecycle-wall-undo'));
    expect(anchor().getAttribute('data-preview-edge-top')).toBe('true');
    expect(view.queryByTestId('lifecycle-wall-undo')).toBeNull();
    expect(actions).toEqual([]);
    fireEvent.click(view.getByTestId('lifecycle-wall-commit'));
    expect(actions).toEqual(['d4h']);
    view.unmount();
  }
});
