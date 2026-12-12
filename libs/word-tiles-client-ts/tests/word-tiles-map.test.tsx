import { expect, test } from 'bun:test';
import { WordTilesBoardView } from '@libs/word-tiles-client-ts/word-tiles-board-view';
import {
  CAT_AND_TOE,
  STORY_LEXICON,
  STORY_LEXICON_KEY,
} from '@libs/word-tiles-client-ts/word-tiles-board-view.example';
import {
  encodePosition,
  newPosition,
} from '@libs/word-tiles-shared-ts/word-tiles-position';
import { renderWithI18n as render } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { fireEvent } from '@solidjs/testing-library';

function renderMatch() {
  const { clock, timers } = createHarnessClock();
  return render(() => (
    <ClockProvider clock={clock} timers={timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <SurfaceStackProvider>
          <WordTilesBoardView
            position={encodePosition({
              ...newPosition(2, STORY_LEXICON_KEY),
              board: CAT_AND_TOE,
            })}
            orientation="white"
            interactive
            sound={false}
            syncKey={0}
            testId="board-fixture"
            setup={null}
            hand="11,0,82,98,25,77,69"
            committed={[]}
            commitment={null}
            onAction={() => {
              throw new Error('Locating must not submit a turn');
            }}
            lexicon={STORY_LEXICON}
            onRetryLexicon={() => undefined}
            random={() => 0.5}
          />
        </SurfaceStackProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
}

test('fifteen-column CAT/TOE board reaches a remote intersection by keyboard without consuming a selected tile', () => {
  const view = renderMatch();
  const rack = view.getByTestId('board-fixture-rack-11');
  fireEvent.click(rack);
  expect(
    view.getByTestId('board-fixture-rack-11').getAttribute('aria-pressed')
  ).toBe('true');
  const details = view.getByTestId('board-fixture-square-details');
  // regression: word-tiles-square-details-raw-label
  expect(details.querySelector('[aria-hidden="true"]')?.textContent).toBe(
    'h8 · A 1'
  );
  expect(
    details.querySelector('[data-component="VisuallyHidden"]')?.textContent
  ).toBe('A 1, h8, committed');
  fireEvent.keyDown(view.getByTestId('board-fixture-cell-h8'), {
    key: 'End',
    ctrlKey: true,
  });
  expect(document.activeElement).toBe(
    view.getByTestId('board-fixture-cell-o15')
  );
  expect(rack.getAttribute('aria-pressed')).toBe('true');
  expect(
    view.getByTestId('board-fixture-cell-o15').getAttribute('data-state')
  ).toBe('empty');
});
