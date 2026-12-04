import { expect, spyOn, test } from 'bun:test';
import { SokobanPlayerView } from '@libs/sokoban-client-ts/sokoban-player';
import { MAXIMUM_BOARD } from '@libs/sokoban-client-ts/sokoban-player.example';
import { sokobanPuzzleContent } from '@libs/sokoban-shared-ts/sokoban-puzzle-content';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { createSignal, flush } from 'solid-js';

// regression: sokoban-move-reparses-unchanged-board
test('the first left move on the solved maximum board does not parse its terrain again', () => {
  const rules = sokobanPuzzleContent.rules;
  const initial = rules.initial(MAXIMUM_BOARD);
  if (!initial.accepted) throw new Error('Invalid maximum board');
  let value = initial.state;
  const states = ['r', 'r', 'l'].map((action) => {
    const next = rules.apply(MAXIMUM_BOARD, value, action);
    if (!next.accepted) throw new Error('Invalid regression move');
    value = next.state;
    return value;
  });
  const [definition, setDefinition] = createSignal(MAXIMUM_BOARD);
  const [state, setState] = createSignal(present(states[1], 'states[1]'));
  const time = createHarnessClock();
  const parse = JSON.parse;
  let boardReads = 0;
  const observed = spyOn(JSON, 'parse').mockImplementation((text, reviver) => {
    if (text === MAXIMUM_BOARD) boardReads += 1;
    return parse(text, reviver);
  });
  try {
    const view = renderWithI18n(() => (
      <ClockProvider clock={time.clock} timers={time.timers}>
        <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
          <SokobanPlayerView
            definition={definition()}
            state={state()}
            disabled={false}
            onAction={() => undefined}
            onReturnToLibrary={() => undefined}
          />
        </ThemeProvider>
      </ClockProvider>
    ));
    expect(boardReads).toBe(1);
    boardReads = 0;
    setState(present(states[2], 'states[2]'));
    flush();
    expect(view.getByTestId('sokoban-counts').getAttribute('data-moves')).toBe(
      '3'
    );
    expect(boardReads).toBe(0);
    setDefinition('{}');
    flush();
    expect(view.queryByTestId('sokoban-unreadable')).not.toBeNull();
    setDefinition(MAXIMUM_BOARD);
    flush();
    expect(view.queryByTestId('sokoban-unreadable')).toBeNull();
    expect(boardReads).toBe(1);
  } finally {
    observed.mockRestore();
  }
});

// regression: sokoban-rules-reparse-maximum-board
test('walking on the maximum board reuses its validated terrain across rules calls', () => {
  const rules = sokobanPuzzleContent.rules;
  const initial = rules.initial(MAXIMUM_BOARD);
  if (!initial.accepted) throw new Error('Invalid maximum board');
  let state = initial.state;
  for (let index = 0; index < 6; index++) {
    const pushed = rules.apply(MAXIMUM_BOARD, state, 'r');
    if (!pushed.accepted) throw new Error('Invalid approach to H2');
    state = pushed.state;
  }

  const observed = spyOn(JSON, 'parse');
  try {
    for (const action of ['l', 'r']) {
      const next = rules.apply(MAXIMUM_BOARD, state, action);
      if (!next.accepted) throw new Error('Worker could not walk');
      state = next.state;
      expect(rules.complete(MAXIMUM_BOARD, state)).toBe(false);
    }
    expect(sokobanPuzzleContent.statistics?.(MAXIMUM_BOARD, state)).toEqual({
      moves: 8,
      pushes: 6,
    });
    expect(
      observed.mock.calls.filter(([text]) => text === MAXIMUM_BOARD)
    ).toHaveLength(0);
  } finally {
    observed.mockRestore();
  }
  expect(rules.apply('{}', state, 'l').accepted).toBe(false);
});
