import { afterEach, expect, mock, test } from 'bun:test';
import {
  ContentAttemptNext,
  ContentAttemptNextButton,
} from '@libs/game-puzzle-client-ts/content-attempt-next';
import { ContentPackOverviewView } from '@libs/game-puzzle-client-ts/content-pack-overview';
import {
  PuzzlePackStageScreenView,
  type PuzzlePackStageScreenViewProps,
} from '@libs/game-puzzle-client-ts/puzzle-pack-stage-screen-view';
import type { ContentAttempt } from '@libs/game-puzzle-shared-ts/attempt-types';
import type { ContentRevision } from '@libs/game-puzzle-shared-ts/content-types';
import { markWritten } from '@libs/moderation-shared-ts/user-written';
import {
  type ContentGame,
  ContentGameProvider,
} from '@libs/puzzle-draft-client-ts/game-context';
import {
  ContentLibraryProvider,
  type ContentLibraryState,
} from '@libs/puzzle-draft-client-ts/library-context';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { SecureStorageStoreProvider } from '@pkgs/secure-storage-root-client-ts/solid';
import { createInMemorySecureStorage } from '@pkgs/secure-storage-root-shared-ts/impl-memory';
import { createSecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import type { MutationClient } from '@pkgs/sync-engine-client-ts/create-mutation-client';
import { MutationClientContext } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { SyncEngineProvider } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import { INITIAL_SYNC_STATUS } from '@pkgs/sync-engine-client-ts/sync-status';
import { IdProvider } from '@pkgs/uuid-client-ts/solid';
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import userEvent from '@testing-library/user-event';
import { createSignal, flush } from 'solid-js';
import { StageProviders } from './puzzle-stage-providers';
import { syncEngineDouble } from './sync-engine-double';

afterEach(cleanup);

function unused(): never {
  throw new Error('Unexpected fixture access');
}

const attempt: ContentAttempt = {
  id: 'solved-attempt',
  owner_id: 'player',
  game_id: 'counting',
  puzzle_id: 'first',
  source_id: 'first-edition',
  mode: 'ordinary',
  pack_revision_id: 'pack-edition',
  current_position_id: 'solved-position',
  activity_order: 1,
  rules_version: 1,
  updated_at: '',
  deleted_at: null,
};

function revision(
  documentId: string,
  kind: ContentRevision['kind'],
  definition: string
): ContentRevision {
  return {
    id: `${documentId}-edition`,
    document_id: documentId,
    owner_id: 'publisher',
    game_id: attempt.game_id,
    kind,
    edition: 1,
    title: markWritten('puzzleTitle', documentId),
    description: markWritten('puzzleDescription', ''),
    difficulty: '',
    definition,
    rules_version: 1,
    deleted_at: null,
  };
}

const first = revision('first', 'puzzle', '{}');
const next = revision('next', 'puzzle', '{}');
const pack = revision(
  'pack',
  'pack',
  JSON.stringify({
    items: [first, next].map((item) => ({
      puzzleId: item.document_id,
      revisionId: item.id,
    })),
  })
);

const library: ContentLibraryState = {
  content: () => ({
    documents: [],
    drafts: [],
    revisions: [pack, first, next],
  }),
  play: () => ({ attempts: [attempt], completions: [], positions: [] }),
  isLoading: unused,
  isFetching: unused,
  get pages() {
    return unused();
  },
};

function mount(
  content: () => JSX.Element,
  mutate: MutationClient['mutate'],
  open: ContentGame['open']
): void {
  const engine = {
    ...syncEngineDouble(),
    watch: () => ({
      getSnapshot: () => [],
      getHydrated: () => true,
      subscribe: () => () => undefined,
    }),
    status: {
      getSnapshot: () => INITIAL_SYNC_STATUS,
      subscribe: () => () => undefined,
    },
  };
  const game: ContentGame = {
    id: attempt.game_id,
    title: 'Counting',
    section: 'play',
    content: {
      get rules() {
        return unused();
      },
      rulesVersion: 1,
      history: 'snapshots',
    },
    get client() {
      return unused();
    },
    catalog: { byId: unused },
    open,
    back: unused,
  };
  const store = createSecureStorageStore(createInMemorySecureStorage());
  const mutations: MutationClient = { query: unused, mutate, drain: unused };
  let id = 0;
  renderWithI18n(() => (
    <StageProviders width={390}>
      <SyncEngineProvider value={engine}>
        <SecureStorageStoreProvider value={store}>
          <MutationClientContext value={mutations}>
            <IdProvider createId={() => `new-id-${++id}`} random={() => 0.5}>
              <ContentGameProvider value={game}>
                <ContentLibraryProvider value={library}>
                  {content()}
                </ContentLibraryProvider>
              </ContentGameProvider>
            </IdProvider>
          </MutationClientContext>
        </SecureStorageStoreProvider>
      </SyncEngineProvider>
    </StageProviders>
  ));
}

function mountSolvedPuzzle(
  place: PuzzlePackStageScreenViewProps['place'],
  mutate: MutationClient['mutate'],
  open: ContentGame['open']
): void {
  mount(
    () => (
      <PuzzlePackStageScreenView
        status="ready"
        place={place}
        onOpen={unused}
        attempt={{
          id: attempt.id,
          sourceId: first.id,
          packRevisionId: pack.id,
          title: 'First puzzle',
          difficulty: '',
          description: '',
        }}
        pack={{ title: 'Test pack', position: 1, total: 2 }}
        playtest={false}
        saving={false}
        changeError={null}
        complete
        rulesChanged={false}
        unopenable={false}
        next={<ContentAttemptNextButton attempt={attempt} complete />}
        wayOn={<ContentAttemptNext attempt={attempt} complete />}
        onRetryChange={unused}
        onReturnToLibrary={unused}
      />
    ),
    mutate,
    open
  );
}

test('the pack overview shows a retry toast only for a non-empty failure', () => {
  const [failure, setFailure] = createSignal('');
  const onRetry = mock(() => undefined);
  const puzzle = {
    puzzleId: next.document_id,
    revisionId: next.id,
    title: 'Next puzzle',
    status: 'unplayed',
    attemptId: null,
  } as const;
  renderWithI18n(() => (
    <StageProviders width={390}>
      <ContentPackOverviewView
        pack={{
          items: [puzzle],
          completedCount: 0,
          total: 1,
          complete: false,
          next: puzzle,
        }}
        loading={false}
        failure={failure()}
        onRetry={onRetry}
        onOpen={unused}
      />
    </StageProviders>
  ));

  expect(screen.queryAllByTestId('content-play-failed')).toHaveLength(0);
  expect(screen.queryAllByRole('button', { name: 'Retry' })).toHaveLength(0);

  const message = 'The local device could not save the attempt.';
  setFailure(message);
  flush();
  const notice = screen.getByTestId('content-play-failed');
  expect(notice.textContent).toContain('The puzzle was not started');
  expect(notice.textContent).toContain(message);
  fireEvent.click(within(notice).getByRole('button', { name: 'Retry' }));
  expect(onRetry).toHaveBeenCalledTimes(1);
});

test.each([
  { place: 'attempt', testId: 'content-board-next-puzzle' },
  { place: 'progress', testId: 'content-next-puzzle' },
] as const)(
  'Next puzzle on $place waits for the start and lets the player retry a failed start',
  async ({ place, testId }) => {
    type Result = Awaited<ReturnType<MutationClient['mutate']>>;
    const start = Promise.withResolvers<Result>();
    const retry = Promise.withResolvers<Result>();
    const mutate = mock<MutationClient['mutate']>(() => retry.promise);
    mutate.mockImplementationOnce(() => start.promise);
    const open = mock(() => undefined);
    mountSolvedPuzzle({ screen: place }, mutate, open);

    const button = screen.getByTestId(testId);
    expect(screen.queryByTestId('content-play-failed')).toBeNull();
    fireEvent.click(button);
    flush();
    expect(button.hasAttribute('disabled')).toBe(true);
    expect(mutate).toHaveBeenCalledTimes(1);

    const message = 'The local device could not save the attempt.';
    start.resolve({
      ok: false,
      failures: [{ rule: 'storage', code: 'WRITE_FAILED', message }],
    });
    const notice = await screen.findByTestId('content-play-failed');
    expect(notice.textContent).toContain('The puzzle was not started');
    expect(notice.textContent).toContain(message);
    expect(button.hasAttribute('disabled')).toBe(false);
    expect(open).not.toHaveBeenCalled();

    const retryButton = within(notice).getByRole('button', { name: 'Retry' });
    if (place === 'attempt') {
      const dialog = screen.getByRole('dialog', { name: 'Puzzle solved' });
      expect(dialog.contains(notice)).toBe(true);
      expect(within(dialog).getByRole('button', { name: 'Retry' })).toBe(
        retryButton
      );
      expect(dialog.contains(button)).toBe(true);
      button.focus();
      expect(document.activeElement === button).toBe(true);
      await userEvent.tab();
      expect(document.activeElement === retryButton).toBe(true);
    }
    fireEvent.click(retryButton);
    flush();
    expect(button.hasAttribute('disabled')).toBe(true);
    expect(mutate).toHaveBeenCalledTimes(2);
    expect(mutate.mock.calls[1]?.[0].name).toBe('startPuzzleAttempt');
    expect(mutate.mock.calls[1]?.[1]).toMatchObject({
      revisionId: next.id,
      packRevisionId: pack.id,
    });
    retry.resolve({ ok: true, mutationId: 'retry' });
    await waitFor(() =>
      expect(open).toHaveBeenCalledWith({
        kind: 'attempt',
        attemptId: 'new-id-3',
      })
    );
  }
);
