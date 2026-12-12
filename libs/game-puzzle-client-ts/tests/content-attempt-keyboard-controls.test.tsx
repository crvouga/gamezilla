import { afterEach, expect, test } from 'bun:test';
import { ContentAttemptControls } from '@libs/game-puzzle-client-ts/content-attempt-controls';
import { PuzzlePackStageScreenView } from '@libs/game-puzzle-client-ts/puzzle-pack-stage-screen-view';
import {
  type ContentGame,
  ContentGameProvider,
} from '@libs/puzzle-draft-client-ts/game-context';
import { eventConstructor } from '@pkgs/bun-test-solid-client-ts/native-event';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { GameCues } from '@pkgs/turn-game-shared-ts/game-cue';
import type {
  PuzzleContent,
  PuzzleRules,
} from '@pkgs/turn-game-shared-ts/puzzle-content';
import type { PuzzleContentCatalog } from '@pkgs/turn-game-shared-ts/puzzle-content-catalog';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { createMemo, createSignal, flush, type SourceAccessor } from 'solid-js';

const originalMatchMedia = window.matchMedia;

function setKeyboardDevice(keyboard: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: keyboard,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
}

afterEach(() => {
  cleanup();
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: originalMatchMedia,
  });
});

function unusedMember(): never {
  throw new Error('Unused fixture member');
}

function unusedAccessor<T>(): SourceAccessor<T> {
  return createMemo<T>(() => unusedMember());
}

function constant<T>(value: T): SourceAccessor<T> {
  return createMemo(() => value);
}

const CONTENT: PuzzleContent = {
  get rules(): PuzzleRules {
    return unusedMember();
  },
  rulesVersion: 1,
  history: 'snapshots',
};

const CATALOG: PuzzleContentCatalog = { byId: unusedMember };

function createGame(): ContentGame {
  return {
    id: 'puzzle-game',
    title: 'Puzzle game',
    content: CONTENT,
    client: {
      get cues(): GameCues {
        return unusedMember();
      },
      Player: unusedMember,
      frame: { stats: {}, turnStatus: unusedMember },
    },
    catalog: CATALOG,
    section: 'play',
    open: () => undefined,
    back: () => undefined,
  };
}

type ControlsProps = Parameters<typeof ContentAttemptControls>[0];

const TEST_ATTEMPT = {
  id: 'attempt-1',
  sourceId: 'revision-1',
  packRevisionId: 'pack-1',
  title: 'Dock 03',
  difficulty: 'Easy',
  description: 'Push crates onto goals.',
} as const;

const TEST_PACK = {
  title: 'Receiving dock',
  position: 3,
  total: 64,
} as const;

function createStageDoubles() {
  const executed: string[] = [];
  let restarts = 0;
  const writer: ControlsProps['writer'] = {
    expected: unusedAccessor(),
    pending: constant(false),
    error: unusedAccessor(),
    execute: (action) => {
      executed.push(action.kind);
    },
    retry: unusedMember,
  };
  const restart: ControlsProps['restart'] = {
    ask: () => {
      restarts += 1;
    },
    asking: constant(false),
    close: () => undefined,
    restart: async () => undefined,
    created: constant<string | null>(null),
    open: () => undefined,
    replaying: constant(false),
    playAgain: async () => undefined,
  };
  return { executed, restarts: () => restarts, writer, restart };
}

function mountStage(options?: {
  keyboard?: boolean;
  canUndo?: boolean;
  canRedo?: boolean;
}) {
  setKeyboardDevice(options?.keyboard ?? true);
  const time = createHarnessClock();
  const opened: string[] = [];
  const doubles = createStageDoubles();
  const [canUndo, setCanUndo] = createSignal(options?.canUndo ?? true);
  const [canRedo, setCanRedo] = createSignal(options?.canRedo ?? true);

  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 1440, height: 844 }}>
        <ContentGameProvider value={createGame()}>
          <PuzzlePackStageScreenView
            status="ready"
            place={{ screen: 'attempt' }}
            onOpen={(place) => opened.push(place.screen)}
            attempt={TEST_ATTEMPT}
            pack={TEST_PACK}
            playtest={false}
            saving={false}
            changeError={null}
            complete={false}
            rulesChanged={false}
            unopenable={false}
            player={<div data-testid="player">board</div>}
            controls={
              <ContentAttemptControls
                writer={doubles.writer}
                restart={doubles.restart}
                progress={{
                  complete: false,
                  canUndo: canUndo(),
                  canRedo: canRedo(),
                }}
                unreadable={false}
              />
            }
            onRetryChange={() => undefined}
            onReturnToLibrary={() => undefined}
          />
        </ContentGameProvider>
      </ThemeProvider>
    </ClockProvider>
  ));

  return {
    time,
    executed: doubles.executed,
    restarts: doubles.restarts,
    opened,
    setCanUndo,
    setCanRedo,
  };
}

test('keyboard devices hide colocated keycaps by default and show them only while a modifier key is held; touch devices never show them', () => {
  mountStage({ keyboard: true });
  const expected = [
    ['content-undo', 'Z'],
    ['content-redo', 'Y'],
    ['content-restart', 'R'],
    ['content-open-progress', 'P'],
  ] as const;

  for (const [testId, key] of expected) {
    const button = screen.getByTestId(testId);
    expect(button.querySelector('kbd')).toBeNull();
    expect(button.getAttribute('aria-keyshortcuts')).toContain(key);
  }

  fireEvent.keyDown(document.body, { key: 'Shift', shiftKey: true });
  for (const [testId] of expected) {
    expect(screen.getByTestId(testId).querySelector('kbd')).toBeNull();
  }
  fireEvent.keyUp(document.body, { key: 'Shift', shiftKey: false });

  fireEvent.keyDown(document.body, { key: 'Meta', metaKey: true });
  for (const [testId, key] of expected) {
    const kbd = screen.getByTestId(testId).querySelector('kbd');
    expect(kbd).not.toBeNull();
    expect(kbd?.getAttribute('data-key-hint')).toBe(key);
    expect(kbd?.getAttribute('aria-hidden')).toBe('true');
  }

  fireEvent.keyUp(document.body, { key: 'Meta', metaKey: false });
  for (const [testId] of expected) {
    expect(screen.getByTestId(testId).querySelector('kbd')).toBeNull();
  }

  fireEvent.keyDown(document.body, { key: 'Alt', altKey: true });
  for (const [testId, key] of expected) {
    expect(
      screen
        .getByTestId(testId)
        .querySelector('kbd')
        ?.getAttribute('data-key-hint')
    ).toBe(key);
  }

  const WindowEvent = eventConstructor(window);
  window.dispatchEvent(new WindowEvent('blur'));
  for (const [testId] of expected) {
    expect(screen.getByTestId(testId).querySelector('kbd')).toBeNull();
  }

  cleanup();
  mountStage({ keyboard: false });
  fireEvent.keyDown(document.body, { key: 'Meta', metaKey: true });
  for (const [testId] of expected) {
    expect(screen.getByTestId(testId).querySelector('kbd')).toBeNull();
  }
  fireEvent.keyUp(document.body, { key: 'Meta', metaKey: false });
});

test('changing history availability keeps both command icons mounted', () => {
  const stage = mountStage({ canUndo: true, canRedo: true });
  const icon = () => screen.getByTestId('content-undo').querySelector('svg');
  const redoIcon = () =>
    screen.getByTestId('content-redo').querySelector('svg');
  const redoBefore = redoIcon();
  expect(redoBefore).not.toBeNull();
  const before = icon();
  expect(before).not.toBeNull();
  stage.setCanRedo(false);
  flush();
  expect(screen.getByTestId('content-redo').hasAttribute('disabled')).toBe(
    true
  );
  expect(icon() === before).toBe(true);
  expect(redoIcon() === redoBefore).toBe(true);
});

test('keyboard shortcuts activate Undo, Redo, Restart, and Progress and put each button into its active state', () => {
  const stage = mountStage({ keyboard: true });

  const undo = screen.getByTestId('content-undo');
  fireEvent.keyDown(document.body, { key: 'z' });
  expect(stage.executed).toEqual(['undo']);
  expect(undo.getAttribute('data-pressed')).toBe('true');
  fireEvent.keyUp(document.body, { key: 'z' });
  stage.time.clock.advance(200);
  expect(undo.getAttribute('data-pressed')).not.toBe('true');

  const redo = screen.getByTestId('content-redo');
  fireEvent.keyDown(document.body, { key: 'y' });
  expect(stage.executed).toEqual(['undo', 'redo']);
  expect(redo.getAttribute('data-pressed')).toBe('true');
  fireEvent.keyUp(document.body, { key: 'y' });
  stage.time.clock.advance(200);
  expect(redo.getAttribute('data-pressed')).not.toBe('true');

  const restart = screen.getByTestId('content-restart');
  fireEvent.keyDown(document.body, { key: 'r' });
  expect(stage.restarts()).toBe(1);
  expect(restart.getAttribute('data-pressed')).toBe('true');
  fireEvent.keyUp(document.body, { key: 'r' });
  stage.time.clock.advance(200);
  expect(restart.getAttribute('data-pressed')).not.toBe('true');

  const progress = screen.getByTestId('content-open-progress');
  fireEvent.keyDown(document.body, { key: 'p' });
  expect(stage.opened).toEqual(['progress']);
  expect(progress.getAttribute('data-pressed')).toBe('true');
  fireEvent.keyUp(document.body, { key: 'p' });
  stage.time.clock.advance(200);
  expect(progress.getAttribute('data-pressed')).not.toBe('true');
});

test('modifier browser shortcuts, disabled controls, inputs, and open dialogs do not trigger puzzle command shortcuts', () => {
  const stage = mountStage({ keyboard: true, canUndo: false, canRedo: true });
  flush();

  fireEvent.keyDown(document.body, { key: 'z' });
  expect(stage.executed).toEqual([]);
  expect(
    screen.getByTestId('content-undo').getAttribute('data-pressed')
  ).not.toBe('true');

  fireEvent.keyDown(document.body, { key: 'r', ctrlKey: true });
  fireEvent.keyDown(document.body, { key: 'r', metaKey: true });
  expect(stage.restarts()).toBe(0);

  const input = document.createElement('input');
  document.body.appendChild(input);
  try {
    fireEvent.keyDown(input, { key: 'r' });
    fireEvent.keyDown(input, { key: 'y' });
    expect(stage.restarts()).toBe(0);
    expect(stage.executed).toEqual([]);
  } finally {
    input.remove();
  }

  const dialog = document.createElement('div');
  dialog.setAttribute('role', 'dialog');
  document.body.appendChild(dialog);
  try {
    fireEvent.keyDown(dialog, { key: 'r' });
    fireEvent.keyDown(dialog, { key: 'y' });
    expect(stage.restarts()).toBe(0);
    expect(stage.executed).toEqual([]);
  } finally {
    dialog.remove();
  }
});

test('alternate undo/redo shortcuts work and release active state even when undo becomes disabled', () => {
  const stage = mountStage({ keyboard: true, canUndo: true, canRedo: true });
  const undo = screen.getByTestId('content-undo');

  fireEvent.keyDown(document.body, { key: 'u' });
  stage.setCanUndo(false);
  flush();
  expect(stage.executed).toEqual(['undo']);
  expect(undo.getAttribute('data-pressed')).toBe('true');
  fireEvent.keyUp(document.body, { key: 'u' });
  stage.time.clock.advance(200);
  expect(undo.getAttribute('data-pressed')).not.toBe('true');

  const redo = screen.getByTestId('content-redo');
  fireEvent.keyDown(document.body, { key: 'Z', shiftKey: true });
  expect(stage.executed).toEqual(['undo', 'redo']);
  expect(redo.getAttribute('data-pressed')).toBe('true');
  fireEvent.keyUp(document.body, { key: 'Z', shiftKey: true });
  stage.time.clock.advance(200);
  expect(redo.getAttribute('data-pressed')).not.toBe('true');
});
