import { afterEach, expect, test } from 'bun:test';
import { LAST_LOCAL_ACCOUNT_ID_KEY } from '@libs/auth-shared-ts/auth-storage-keys';
import { useContentAttempts } from '@libs/game-puzzle-client-ts/use-content-attempts';
import { SecureStorageStoreProvider } from '@pkgs/secure-storage-root-client-ts/solid';
import { createInMemorySecureStorage } from '@pkgs/secure-storage-root-shared-ts/impl-memory';
import { createSecureStorageStore } from '@pkgs/secure-storage-root-shared-ts/secure-storage-store';
import { cleanup, render } from '@solidjs/testing-library';
import { slowLocalEngine } from './slow-local-engine';

afterEach(cleanup);

test('a synced completion counts when its original attempt is outside the local cache', () => {
  const owner = '22222222-2222-4222-8222-222222222222';
  const store = createSecureStorageStore(createInMemorySecureStorage());
  store.setValue(LAST_LOCAL_ACCOUNT_ID_KEY, owner);
  const completion = {
    id: 'done',
    owner_id: owner,
    attempt_id: 'uncached-attempt',
    puzzle_revision_id: 'first-puzzle',
    puzzle_id: 'first',
    position_id: 'solved-position',
    statistics: '{}',
    deleted_at: null,
  };
  const local = slowLocalEngine({
    puzzle_content_attempts: [
      {
        id: 'current-attempt',
        owner_id: owner,
        game_id: 'pile',
        activity_order: 1,
        updated_at: '',
        deleted_at: null,
      },
    ],
    puzzle_content_positions: [
      {
        id: 'current-position',
        attempt_id: 'current-attempt',
        owner_id: owner,
        deleted_at: null,
      },
    ],
    puzzle_content_completions: [
      completion,
      { ...completion, id: 'other-owner', owner_id: 'someone-else' },
      { ...completion, id: 'deleted', deleted_at: '2026-01-01' },
    ],
  });
  let read: ReturnType<typeof useContentAttempts> | undefined;
  function Probe() {
    read = useContentAttempts(() => 'pile');
    return null;
  }
  render(() => (
    <SecureStorageStoreProvider value={store}>
      <local.Provider>
        <Probe />
      </local.Provider>
    </SecureStorageStoreProvider>
  ));
  local.answer();
  expect(read?.library().completions).toEqual([completion]);
});
