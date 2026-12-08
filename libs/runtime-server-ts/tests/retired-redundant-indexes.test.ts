import { expect, test } from 'bun:test';
import { RETIRED_DECLARED_INDEX_NAMES } from '@libs/runtime-server-ts/reconcile-postgres';
import { appSchema } from '@libs/runtime-shared-ts/app-schema';
import { indexFingerprintName } from '@pkgs/db-schema-root-shared-ts/index-fingerprint';

const REDUNDANT_DECLARED_INDEXES: readonly (readonly [
  string,
  readonly string[],
])[] = [
  ['chess_puzzle_rating_events', ['owner_id', 'at']],
  ['chess_puzzles', ['rating', 'popularity', 'nb_plays']],
  ['puzzle_content_attempts', ['owner_id', 'game_id', 'activity_order']],
  ['puzzle_content_documents', ['owner_id']],
  ['puzzle_content_drafts', ['document_id']],
  ['puzzle_content_drafts', ['owner_id']],
  ['puzzle_content_positions', ['owner_id']],
  ['puzzle_content_publications', ['game_id', 'published_at']],
  ['spaces', ['host_member_id']],
  ['spaces', ['host_account_id']],
];

test('retires every declared index that is prefix-covered by an automatic index', () => {
  const { indexes } = appSchema.snapshot();
  for (const [table, columns] of REDUNDANT_DECLARED_INDEXES) {
    const fingerprint = indexFingerprintName(table, columns);
    expect(RETIRED_DECLARED_INDEX_NAMES).toContain(fingerprint);
    expect(indexes).not.toContainEqual([table, ...columns]);
  }
});
