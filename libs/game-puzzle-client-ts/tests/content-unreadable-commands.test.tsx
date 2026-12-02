import { afterEach, expect, test } from 'bun:test';
import { ContentAttemptControls } from '@libs/game-puzzle-client-ts/content-attempt-controls';
import { ContentDraftPlaytest } from '@libs/game-puzzle-client-ts/content-draft-playtest';
import {
  type ContentGame,
  ContentGameProvider,
} from '@libs/game-puzzle-client-ts/content-game-context';
import {
  ContentLibraryProvider,
  type ContentLibraryState,
} from '@libs/game-puzzle-client-ts/content-library-context';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { MutationClient } from '@pkgs/sync-engine-client-ts/create-mutation-client';
import { MutationClientContext } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import type { GameCues } from '@pkgs/turn-game-shared-ts/game-cue';
import type {
  PuzzleContent,
  PuzzleRules,
} from '@pkgs/turn-game-shared-ts/puzzle-content';
import type { PuzzleContentCatalog } from '@pkgs/turn-game-shared-ts/puzzle-content-catalog';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { IdProvider } from '@pkgs/uuid-client-ts/solid';
import { cleanup, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createMemo, type SourceAccessor } from 'solid-js';

afterEach(cleanup);

/** A member this test never reads; reaching it fails loudly. */
function unusedMember(): never {
  throw new Error('This test does not read this part of the fixture');
}

/** A reactive member this test never reads; reading it fails loudly. */
function unusedAccessor<T>(): SourceAccessor<T> {
  return createMemo<T>(() => unusedMember());
}

/** A reactive member that always holds the given value. */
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

const MUTATIONS: MutationClient = {
  query: unusedMember,
  mutate: unusedMember,
  drain: unusedMember,
};

const LIBRARY: ContentLibraryState = {
  content: unusedMember,
  play: unusedMember,
  isLoading: unusedMember,
  isFetching: unusedMember,
  get pages(): ContentLibraryState['pages'] {
    return unusedMember();
  },
};

function game(readable?: (definition: string) => boolean): ContentGame {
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
      authoring: {
        initialDefinition: () => '{}',
        Editor: () => null,
        readable,
      },
    },
    catalog: CATALOG,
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
        <MutationClientContext value={MUTATIONS}>
          <IdProvider createId={() => 'id'} random={() => 0.5}>
            <ContentGameProvider value={value}>
              <ContentLibraryProvider value={LIBRARY}>
                {ui()}
              </ContentLibraryProvider>
            </ContentGameProvider>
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

type ControlsProps = Parameters<typeof ContentAttemptControls>[0];
type PlaytestProps = Parameters<typeof ContentDraftPlaytest>[0];

const restart: ControlsProps['restart'] = {
  ask: () => undefined,
  asking: unusedAccessor(),
  close: unusedMember,
  restart: unusedMember,
  created: constant<string | null>(null),
  open: unusedMember,
  playAgain: unusedMember,
};
const writer: ControlsProps['writer'] = {
  expected: unusedAccessor(),
  pending: constant(false),
  error: unusedAccessor(),
  execute: () => undefined,
  retry: unusedMember,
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

function draftWriter(definition: string): PlaytestProps['writer'] {
  return {
    body: constant({
      title: 'Draft',
      description: '',
      difficulty: '',
      definition,
    }),
    save: async () => undefined,
    dirty: constant(false),
    draftId: constant('draft-1'),
    saving: unusedAccessor(),
    error: unusedAccessor(),
    change: unusedMember,
    adopt: unusedMember,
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
