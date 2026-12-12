import { afterEach, expect, test } from 'bun:test';
import {
  type AttemptFigure,
  PuzzlePackStageScreenView,
  type PuzzlePackStageScreenViewProps,
} from '@libs/game-puzzle-client-ts/puzzle-pack-stage-screen-view';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { StageProviders } from './puzzle-stage-providers';

afterEach(cleanup);

type Screen = PuzzlePackStageScreenViewProps['place']['screen'];

function mount(
  width: number,
  place: Screen,
  overrides: Partial<PuzzlePackStageScreenViewProps> = {}
): void {
  renderWithI18n(() => (
    <StageProviders width={width}>
      <PuzzlePackStageScreenView
        status="ready"
        place={{ screen: place }}
        onOpen={() => undefined}
        attempt={{
          id: 'attempt-1',
          sourceId: 'revision-1',
          packRevisionId: 'pack-1',
          title: 'Two crates',
          difficulty: 'Easy',
          description: 'Push each of the two crates onto its own goal.',
        }}
        pack={{ title: 'Warehouse basics', position: 3, total: 4 }}
        playtest={false}
        saving={false}
        changeError={null}
        complete={false}
        rulesChanged={false}
        unopenable={false}
        player={<span data-testid="player">board</span>}
        controls={<span data-testid="controls">Undo Redo Restart</span>}
        wayOn={<span data-testid="way-on">Pack overview</span>}
        keptPositions={<span data-testid="kept">Saved positions</span>}
        onRetryChange={() => undefined}
        onReturnToLibrary={() => undefined}
        {...overrides}
      />
    </StageProviders>
  ));
}

const figures = (list: readonly AttemptFigure[]) => ({ figures: list });

function follows(a: Element, b: Element): boolean {
  return (
    (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
  );
}

// regression: puzzle-controls-below-info-card
for (const width of [390, 1440]) {
  test(`at ${width}px the stage holds the board, its commands and one control onward`, () => {
    const opened: Screen[] = [];
    mount(width, 'attempt', { onOpen: (place) => opened.push(place.screen) });
    const controls = screen.getByTestId('controls');
    const onward = screen.getByTestId('content-open-progress');
    expect(follows(screen.getByTestId('player'), controls)).toBe(true);
    expect(follows(controls, onward)).toBe(true);
    const actions = controls.closest('[data-component="GameActions"]');
    expect(actions).not.toBe(null);
    expect(actions?.contains(onward)).toBe(true);
    for (const elsewhere of [
      'puzzle-attempt-panel',
      'puzzle-attempt-pack-place',
      'puzzle-attempt-figures',
      'content-attempt-complete',
      'way-on',
      'kept',
    ])
      expect(screen.queryByTestId(elsewhere)).toBeNull();
    expect(onward.textContent).toBe('Progress');
    expect(onward.getAttribute('data-variant')).toBe('outline');
    fireEvent.click(onward);
    expect(opened).toEqual(['progress']);
    const root = screen.getByTestId('content-attempt');
    expect(root.getAttribute('data-place')).toBe('attempt');
    expect(root.getAttribute('data-screen')).toBe('puzzle-pack-stage');
  });
}

test('the stage has one status line: the save', () => {
  mount(390, 'attempt');
  const save = screen.getAllByTestId('content-position-save-status');
  expect(save).toHaveLength(1);
  const [status] = save;
  expect(status?.getAttribute('role')).toBe('status');
  expect(status?.textContent).toBe('Progress saved on this device.');
  expect(
    follows(present(status, 'save status'), screen.getByTestId('player'))
  ).toBe(true);
  cleanup();
  mount(390, 'attempt', { saving: true });
  expect(screen.getByTestId('content-position-save-status').textContent).toBe(
    'Saving your position…'
  );
});

test('once solved, the control onward is the one filled command', () => {
  mount(390, 'attempt', { complete: true });
  const onward = screen.getByTestId('content-open-progress');
  expect(onward.textContent).toBe('What next');
  expect(onward.getAttribute('data-variant')).toBe('solid');
  expect(onward.getAttribute('data-complete')).toBe('true');
  expect(
    document.querySelectorAll('[data-component="Button"][data-variant="solid"]')
  ).toHaveLength(1);
});

// regression: puzzle-attempt-rule-at-bottom
for (const width of [390, 1440]) {
  test(`at ${width}px the stage spends no room on instructions above the board`, () => {
    mount(width, 'attempt');
    expect(screen.queryByTestId('puzzle-attempt-rule')).toBeNull();
    expect(screen.getByTestId('content-attempt').textContent).not.toContain(
      'Push each of the two crates'
    );
  });
}

test("a phone keeps the puzzle's own title beside its difficulty", () => {
  mount(390, 'attempt');
  const heading = document.querySelector('[data-component="GameHeading"]');
  expect(heading?.getAttribute('data-keep-title')).toBe('true');
  expect(heading?.textContent).toContain('Two crates');
});

// regression: puzzle-panel-leads-with-sync
for (const width of [390, 1440]) {
  test(`at ${width}px the progress panel is headed by the pack's place, the save status after`, () => {
    mount(width, 'progress');
    const panel = screen.getByTestId('puzzle-attempt-panel');
    const heading = panel.querySelector('h2');
    expect(heading?.textContent).toBe('Puzzle 3 of 4 in Warehouse basics');
    expect(
      heading?.contains(screen.getByTestId('puzzle-attempt-pack-place'))
    ).toBe(true);
    expect(panel.textContent).not.toContain('This puzzle');
    const save = screen.getByTestId('content-position-save-status');
    expect(follows(present(heading, 'panel heading'), save)).toBe(true);
    expect(save.className).toContain('textCaption');
    expect(screen.queryByTestId('player')).toBeNull();
    expect(screen.queryByTestId('controls')).toBeNull();
    expect(screen.queryByTestId('content-open-progress')).toBeNull();
    const root = screen.getByTestId('content-attempt');
    expect(root.getAttribute('data-place')).toBe('progress');
    expect(root.getAttribute('data-attemptid')).toBe('attempt-1');
    expect(root.getAttribute('data-screen')).toBe('puzzle-pack-stage-progress');
  });
}

// regression: puzzle-panel-mostly-filler
for (const width of [390, 1440]) {
  test(`at ${width}px the panel shows the pack's progress and way on over one short save line`, () => {
    mount(width, 'progress');
    const panel = screen.getByTestId('puzzle-attempt-panel');
    const track = screen.getByTestId('puzzle-attempt-pack-track');
    expect(panel.contains(track)).toBe(true);
    const bar = track.querySelector('[role="progressbar"]');
    expect(bar?.getAttribute('aria-label')).toBe('Puzzle 3 of 4');
    expect(bar?.getAttribute('aria-valuenow')).toBe('0.75');
    const wayOn = screen.getByTestId('way-on');
    expect(
      screen.getByTestId('puzzle-attempt-pack-actions').contains(wayOn)
    ).toBe(true);
    expect(follows(track, wayOn)).toBe(true);
    const save = screen.getByTestId('content-position-save-status');
    expect(follows(wayOn, save)).toBe(true);
    expect(save.textContent).toBe('Progress saved on this device.');
    expect(follows(panel, screen.getByTestId('kept'))).toBe(true);
    expect(
      screen
        .getByTestId('content-attempt-progress')
        .contains(screen.getByTestId('kept'))
    ).toBe(true);
  });
}

test('a puzzle on its own has no pack card: "This puzzle", and no way on', () => {
  mount(390, 'progress', { pack: null });
  const panel = screen.getByTestId('puzzle-attempt-panel');
  expect(panel.querySelector('h2')?.textContent).toBe('This puzzle');
  expect(screen.queryByTestId('puzzle-attempt-pack-track')).toBeNull();
  expect(screen.queryByTestId('puzzle-attempt-pack-actions')).toBeNull();
  cleanup();
  mount(390, 'progress', { pack: null, playtest: true });
  expect(
    screen
      .getByTestId('puzzle-attempt-pack-actions')
      .contains(screen.getByTestId('way-on'))
  ).toBe(true);
});

// regression: numberlink-progress-card-empty
test("the progress panel shows the game's own figures for the attempt", () => {
  mount(
    1440,
    'progress',
    figures([
      { key: 'connectedPairs', label: 'Connected pairs', value: '2' },
      { key: 'coveredCells', label: 'Covered cells', value: '13' },
    ])
  );
  const panel = screen.getByTestId('puzzle-attempt-panel');
  const strip = screen.getByTestId('puzzle-attempt-figures');
  expect(panel.contains(strip)).toBe(true);
  expect(strip.getAttribute('data-component')).toBe('MetricStrip');
  expect(
    [...strip.querySelectorAll('dt')].map((term) => term.textContent)
  ).toEqual(['Connected pairs', 'Covered cells']);
  expect(strip.textContent).toContain('2');
  expect(strip.textContent).toContain('13');
  expect(follows(screen.getByTestId('puzzle-attempt-pack-track'), strip)).toBe(
    true
  );
  cleanup();
  mount(1440, 'progress');
  expect(screen.queryByTestId('puzzle-attempt-figures')).toBeNull();
});

// regression: puzzle-saved-completion-journey-copy
// regression: puzzle-saved-completion-confused-with-current-board
test('saved completion is a record on the progress screen, apart from the board being played', () => {
  mount(390, 'progress', { complete: true });
  const record = screen.getByTestId('content-attempt-complete');
  expect(record.textContent).toContain('Completion saved');
  expect(record.textContent).toContain('You can keep playing');
  expect(screen.getByTestId('puzzle-attempt-panel').contains(record)).toBe(
    true
  );
  cleanup();
  mount(390, 'attempt', { complete: true });
  expect(screen.queryByTestId('content-attempt-complete')).toBeNull();
  expect(screen.getByTestId('player').textContent).toBe('board');
  expect(screen.getByTestId('puzzle-solved-title').textContent).toBe(
    'Puzzle solved!'
  );
});

// regression: puzzle-solved-save-said-twice
test('a saved completion shows one save status and a completion notice', () => {
  mount(390, 'progress', { complete: true });
  const record = screen.getByTestId('content-attempt-complete');
  const save = screen.getByTestId('content-position-save-status');
  expect(screen.getByRole('status')).toBe(save);
  expect(save.textContent).toBe('Progress saved on this device.');
  expect(screen.getAllByText('Progress saved on this device.')).toHaveLength(1);
  expect(record.textContent).toBe(
    'Completion savedYou can keep playing or choose another puzzle.'
  );
});

test('a completed puzzle still being saved shows one pending save status', () => {
  mount(390, 'progress', { complete: true, saving: true });
  const record = screen.getByTestId('content-attempt-complete');
  const save = screen.getByTestId('content-position-save-status');
  expect(screen.getByRole('status')).toBe(save);
  expect(save.textContent).toBe('Saving your position…');
  expect(record.textContent).toBe('Puzzle solved');
  expect(screen.getAllByText('Saving your position…')).toHaveLength(1);
});

test('the save status stays mounted when a refused save makes the puzzle unfinished', () => {
  const [complete, setComplete] = createSignal(true);
  const [saving, setSaving] = createSignal(true);
  const [changeError, setChangeError] = createSignal<string | null>(null);
  mount(390, 'progress', {
    get complete() {
      return complete();
    },
    get saving() {
      return saving();
    },
    get changeError() {
      return changeError();
    },
  });
  expect(screen.getByTestId('content-attempt-complete')).toBeDefined();
  const save = screen.getByTestId('content-position-save-status');
  expect(screen.getByRole('status')).toBe(save);
  expect(save.textContent).toBe('Saving your position…');

  setComplete(false);
  setSaving(false);
  setChangeError('The change was not saved.');
  flush();

  expect(screen.getByRole('status') === save).toBe(true);
  expect(screen.getByTestId('content-position-save-status') === save).toBe(
    true
  );
  expect(save.textContent).toBe(
    'Your previous position is still saved on this device.'
  );
  expect(screen.queryByTestId('content-attempt-complete')).toBeNull();
  expect(
    screen.getAllByText('Your previous position is still saved on this device.')
  ).toHaveLength(1);

  setChangeError(null);
  flush();

  expect(screen.getByRole('status') === save).toBe(true);
  expect(save.textContent).toBe('Progress saved on this device.');
});

// regression: puzzle-refused-move-claimed-saved
test('a change that was not saved and rules this app lacks are said on both screens', () => {
  for (const place of ['attempt', 'progress'] as const) {
    let retried = 0;
    mount(390, place, {
      changeError: 'The change was not saved.',
      rulesChanged: true,
      confirms: <span data-testid="confirms" />,
      onRetryChange: () => {
        retried += 1;
      },
    });
    expect(screen.getByTestId('content-position-save-status').textContent).toBe(
      'Your previous position is still saved on this device.'
    );
    expect(screen.getByText('Your change was not saved')).toBeDefined();
    expect(screen.getByText('The change was not saved.')).toBeDefined();
    expect(screen.getByTestId('content-attempt-rules-changed')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: /try again|retry/i }));
    expect(retried).toBe(1);
    expect(
      screen
        .getByTestId('content-attempt')
        .contains(screen.getByTestId('confirms'))
    ).toBe(false);
    cleanup();
  }
});

test('loading, gone and missing are states of their own, each with a way on', () => {
  mount(390, 'attempt', { status: 'loading' });
  expect(document.querySelector('[data-component="LoadingState"]')).not.toBe(
    null
  );
  expect(screen.queryByTestId('content-attempt')).toBeNull();
  cleanup();
  let returned = 0;
  for (const [status, title] of [
    ['gone', 'This attempt is no longer here'],
    ['missing', 'This puzzle has not reached this device'],
  ] as const) {
    mount(390, 'attempt', {
      status,
      onReturnToLibrary: () => {
        returned += 1;
      },
    });
    expect(screen.getByText(title)).toBeDefined();
    expect(screen.queryByTestId('content-attempt')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Return to puzzles' }));
    cleanup();
  }
  expect(returned).toBe(2);
});

test('a position that cannot be opened points at Progress for another one', () => {
  mount(390, 'attempt', { unopenable: true });
  expect(screen.queryByTestId('player')).toBeNull();
  expect(
    screen.getByText(/Choose another kept continuation under Progress/)
  ).toBeDefined();
  cleanup();
  mount(390, 'attempt', { unopenable: true, unreadable: true });
  expect(screen.getByText(/This puzzle cannot be opened\./)).toBeDefined();
});

for (const width of [390, 1440]) {
  test(`at ${width}px the stage shows its pack place on the header and its figures right above the board`, () => {
    mount(
      width,
      'attempt',
      figures([
        { key: 'moves', label: 'Moves', value: '12' },
        { key: 'pushes', label: 'Pushes', value: '3' },
      ])
    );
    const heading = document.querySelector('[data-component="GameHeading"]');
    expect(
      heading?.contains(screen.getByTestId('puzzle-attempt-position'))
    ).toBe(true);
    expect(screen.getByTestId('puzzle-attempt-position').textContent).toBe(
      '3 of 4'
    );
    const line = screen.getByTestId('puzzle-attempt-status-figures');
    expect(line.textContent).toBe('Moves 12 · Pushes 3');
    const player = screen.getByTestId('player');
    expect(follows(line, player)).toBe(true);
    expect(follows(player, screen.getByTestId('controls'))).toBe(true);
    expect(screen.queryByTestId('puzzle-attempt-figures')).toBeNull();
  });
}

test('a puzzle on its own has no pack place, and a board that draws its figures says them once', () => {
  mount(390, 'attempt', { pack: null, ...figures([]) });
  expect(screen.queryByTestId('puzzle-attempt-position')).toBeNull();
  expect(screen.queryByTestId('puzzle-attempt-status-figures')).toBeNull();
  cleanup();
  mount(390, 'attempt', {
    figuresPlacement: 'board',
    ...figures([{ key: 'moves', label: 'Moves', value: '12' }]),
  });
  expect(screen.getAllByTestId('puzzle-attempt-status-figures')).toHaveLength(
    1
  );
});

test('the stage draws no difficulty or saved line; the progress place says the difficulty', () => {
  mount(390, 'attempt');
  const stage = screen.getByTestId('content-attempt');
  expect(stage.textContent).not.toContain('Easy');
  const save = screen.getByTestId('content-position-save-status');
  expect(save.closest('[data-component="VisuallyHidden"]')).not.toBe(null);
  expect(save.textContent).toBe('Progress saved on this device.');
  cleanup();
  mount(390, 'attempt', { saving: true });
  expect(
    screen
      .getByTestId('content-position-save-status')
      .closest('[data-component="VisuallyHidden"]')
  ).not.toBe(null);
  cleanup();
  mount(390, 'progress');
  expect(screen.getByTestId('puzzle-attempt-difficulty').textContent).toBe(
    'Easy'
  );
});
