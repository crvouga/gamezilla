import { afterEach, expect, test } from 'bun:test';
import { ContentAttemptControls } from '@libs/game-puzzle-client-ts/content-attempt-controls';
import { useContentAttemptRestart } from '@libs/game-puzzle-client-ts/content-attempt-restart';
import type { AttemptLibrary } from '@libs/game-puzzle-shared-ts/attempt-library';
import { ContentDraftPlaytest } from '@libs/puzzle-builder-client-ts/content-draft-playtest';
import {
  type ContentGame,
  ContentGameProvider,
} from '@libs/puzzle-draft-client-ts/game-context';
import {
  ContentLibraryProvider,
  type ContentLibraryState,
} from '@libs/puzzle-draft-client-ts/library-context';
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
import { ToastProvider } from '@pkgs/ui-root-client-ts/toaster';
import { IdProvider } from '@pkgs/uuid-client-ts/solid';
import { cleanup, fireEvent, screen, waitFor } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, flush, type SourceAccessor } from 'solid-js';

afterEach(cleanup);

function unusedMember(): never {
  throw new Error('This test does not read this part of the fixture');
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

function mount(
  value: ContentGame,
  ui: () => JSX.Element,
  options?: {
    mutations: MutationClient;
    play: ContentLibraryState['play'];
    createId: () => string;
  }
): void {
  const time = createHarnessClock();
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <ToastProvider>
          <MutationClientContext value={options?.mutations ?? MUTATIONS}>
            <IdProvider
              createId={options?.createId ?? (() => 'id')}
              random={() => 0.5}
            >
              <ContentGameProvider value={value}>
                <ContentLibraryProvider
                  value={{
                    content: LIBRARY.content,
                    play: options?.play ?? LIBRARY.play,
                    isLoading: LIBRARY.isLoading,
                    isFetching: LIBRARY.isFetching,
                    get pages() {
                      return unusedMember();
                    },
                  }}
                >
                  {ui()}
                </ContentLibraryProvider>
              </ContentGameProvider>
            </IdProvider>
          </MutationClientContext>
        </ToastProvider>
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
  replaying: unusedAccessor(),
  playAgain: unusedMember,
};

const solvedAttempt = {
  id: 'solved',
  owner_id: 'alice',
  game_id: 'puzzle-game',
  puzzle_id: 'puzzle',
  source_id: 'edition',
  mode: 'ordinary' as const,
  pack_revision_id: null,
  current_position_id: 'solved-position',
  activity_order: 1,
  rules_version: 1,
  updated_at: '',
  deleted_at: null,
};

test('Play again opens the new attempt after the local reads show its board', async () => {
  const opened: unknown[] = [];
  const [play, setPlay] = createSignal<AttemptLibrary>({
    attempts: [solvedAttempt],
    positions: [],
    completions: [],
  });
  let id = 0;
  let controls: ReturnType<typeof useContentAttemptRestart> | undefined;
  mount(
    { ...game(), open: (subject) => opened.push(subject) },
    () => {
      controls = useContentAttemptRestart(() => solvedAttempt);
      return null;
    },
    {
      play,
      createId: () => String(++id),
      mutations: {
        ...MUTATIONS,
        mutate: async () => ({ ok: true, mutationId: 'restart' }),
      },
    }
  );
  await controls?.playAgain();
  flush();
  expect(opened).toEqual([]);
  setPlay((rows) => ({
    ...rows,
    attempts: [
      ...rows.attempts,
      { ...solvedAttempt, id: '1', current_position_id: '2' },
    ],
  }));
  flush();
  expect(opened).toEqual([]);
  setPlay((rows) => ({
    ...rows,
    positions: [
      {
        id: '2',
        attempt_id: '1',
        owner_id: 'alice',
        parent_id: null,
        history: '{}',
        conflicted: false,
        deleted_at: null,
      },
    ],
  }));
  flush();
  expect(opened).toEqual([{ kind: 'attempt', attemptId: '1' }]);
});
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

test('a playtest that could not start says so in a toast, whose retry starts it again', async () => {
  let calls = 0;
  const started: string[] = [];
  mount(
    game(),
    () => (
      <ContentDraftPlaytest
        documentId="document-1"
        writer={draftWriter('{}')}
        next
        disabled={false}
        attemptId={null}
        onStarted={(id) => started.push(id)}
      />
    ),
    {
      play: unusedMember,
      createId: () => 'id',
      mutations: {
        ...MUTATIONS,
        mutate: async () => {
          calls += 1;
          return calls === 1
            ? { ok: false, mutationId: 'playtest', failures: [] }
            : { ok: true, mutationId: 'playtest' };
        },
      },
    }
  );
  fireEvent.click(screen.getByTestId('content-start-playtest'));
  await waitFor(() =>
    expect(screen.getByTestId('toast').textContent).toContain(
      "Couldn't start the playtest"
    )
  );
  expect(screen.getByTestId('content-start-playtest').textContent).toBe(
    'Start playtest'
  );
  fireEvent.click(screen.getByTestId('toast-retry'));
  await waitFor(() => expect(started).toEqual(['id']));
  expect(screen.queryByTestId('toast')).toBeNull();
});
