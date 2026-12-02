import { afterEach, expect, test } from 'bun:test';
import { ContentAttemptControls } from '@libs/game-puzzle-client-ts/content-attempt-controls';
import type { ContentAttemptRestartTools } from '@libs/game-puzzle-client-ts/content-attempt-restart';
import { ContentDraftPlaytest } from '@libs/game-puzzle-client-ts/content-draft-playtest';
import {
  type ContentGame,
  ContentGameProvider,
} from '@libs/game-puzzle-client-ts/content-game-context';
import type { useContentAttemptChange } from '@libs/game-puzzle-client-ts/use-content-attempt-change';
import type { useContentDraftSave } from '@libs/game-puzzle-client-ts/use-content-draft-save';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { MutationClient } from '@pkgs/sync-engine-client-ts/create-mutation-client';
import { MutationClientContext } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import type { PuzzleRules } from '@pkgs/turn-game-shared-ts/puzzle-content';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { IdProvider } from '@pkgs/uuid-client-ts/solid';
import { cleanup, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal } from 'solid-js';

afterEach(cleanup);

function unused(): never {
  throw new Error('these tests never run puzzle rules');
}

const MUTATIONS_NOT_RUN: MutationClient = {
  query: unused,
  mutate: unused,
  drain: unused,
};

const RULES_NOT_RUN: PuzzleRules = {
  validateDefinition: unused,
  initial: unused,
  validateState: unused,
  apply: unused,
  complete: unused,
};

function game(readable?: (definition: string) => boolean): ContentGame {
  return {
    id: 'puzzle-game',
    title: 'Puzzle game',
    content: { rules: RULES_NOT_RUN, rulesVersion: 1, history: 'snapshots' },
    client: {
      Player: () => null,
      frame: { stats: {}, turnStatus: () => null },
      authoring: {
        initialDefinition: () => '{}',
        Editor: () => null,
        readable,
      },
    },
    catalog: { byId: () => undefined },
    section: 'play',
    open: () => undefined,
    back: () => undefined,
  };
}

function mount(value: ContentGame, ui: () => JSX.Element): void {
  const time = createHarnessClock();
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <MutationClientContext value={MUTATIONS_NOT_RUN}>
          <IdProvider createId={() => 'id'} random={() => 0.5}>
            <ContentGameProvider value={value}>{ui()}</ContentGameProvider>
          </IdProvider>
        </MutationClientContext>
      </ThemeProvider>
    </ClockProvider>
  ));
}

function disabled(testId: string): boolean {
  const button = screen.getByTestId(testId);
  return (
    button.hasAttribute('disabled') ||
    button.getAttribute('aria-disabled') === 'true'
  );
}

const restart: ContentAttemptRestartTools = {
  ask: () => undefined,
  asking: () => false,
  close: () => undefined,
  restart: async () => undefined,
  created: createSignal<string | null>(null)[0],
  open: () => undefined,
  playAgain: async () => undefined,
};
const writer: ReturnType<typeof useContentAttemptChange> = {
  expected: () => null,
  pending: () => false,
  error: createSignal<string | null>(null)[0],
  execute: () => undefined,
  retry: () => undefined,
};

// regression: puzzle-unreadable-content-keeps-commands
test('unreadable puzzle content disables Undo, Redo and Restart', () => {
  mount(game(), () => (
    <ContentAttemptControls
      writer={writer}
      restart={restart}
      progress={{ complete: false, canUndo: true, canRedo: true }}
      unreadable
    />
  ));
  expect(disabled('content-undo')).toBe(true);
  expect(disabled('content-redo')).toBe(true);
  expect(disabled('content-restart')).toBe(true);
});

test('readable content with an unopenable position keeps Restart', () => {
  mount(game(), () => (
    <ContentAttemptControls
      writer={writer}
      restart={restart}
      progress={null}
      unreadable={false}
    />
  ));
  expect(disabled('content-undo')).toBe(true);
  expect(disabled('content-restart')).toBe(false);
});

function draftWriter(
  definition: string
): ReturnType<typeof useContentDraftSave> {
  return {
    body: createSignal({
      title: 'Draft',
      description: '',
      difficulty: '',
      definition,
    })[0],
    draftId: createSignal('draft-1')[0],
    saving: createSignal(false)[0],
    dirty: createSignal(false)[0],
    error: createSignal<string | null>(null)[0],
    change: () => undefined,
    save: async () => undefined,
    adopt: () => undefined,
  };
}

test('a draft its editor cannot read cannot be playtested', () => {
  mount(
    game((definition) => definition !== 'unreadable'),
    () => (
      <ContentDraftPlaytest
        documentId="document-1"
        writer={draftWriter('unreadable')}
        next
        disabled={false}
        attemptId={null}
        onStarted={() => undefined}
      />
    )
  );
  expect(disabled('content-start-playtest')).toBe(true);
});

test('a game without a readability check keeps playtesting available', () => {
  mount(game(), () => (
    <ContentDraftPlaytest
      documentId="document-1"
      writer={draftWriter('unreadable')}
      next
      disabled={false}
      attemptId={null}
      onStarted={() => undefined}
    />
  ));
  expect(disabled('content-start-playtest')).toBe(false);
});
