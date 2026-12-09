import { expect, test } from 'bun:test';
import { changePuzzleAttemptMutation } from '@libs/game-puzzle-shared-ts/change-attempt-mutation';
import { CONTENT_TABLES } from '@libs/game-puzzle-shared-ts/content-tables';
import { openConformanceDb } from '@libs/permissions-shared-ts/world';
import { defineTable } from '@pkgs/db-schema-root-shared-ts/define-table';
import type { SqlTx } from '@pkgs/sql-client-root-shared-ts/interface';

const billingSubscriptions = defineTable({
  domain: 'billing',
  name: 'billing_subscriptions',
  columns: {
    account_id: 'text',
    status: 'text',
    current_period_end: 'timestamp',
    cancel_at_period_end: 'boolean',
    confirmed_at: 'timestamp',
  },
});

import sql from '@pkgs/sql-root-shared-ts/sql';
import type { PuzzleContent } from '@pkgs/turn-game-shared-ts/puzzle-content';
import { createPuzzleContentCatalog } from '@pkgs/turn-game-shared-ts/puzzle-content-catalog';

async function yieldMicrotasks(steps: number): Promise<void> {
  for (let i = 0; i < steps; i += 1) {
    await Promise.resolve();
  }
}

const counterPuzzle: PuzzleContent = {
  rulesVersion: 1,
  rules: {
    validateDefinition: () => ({ valid: true, issues: [] }),
    initial: () => ({ accepted: true, state: '0' }),
    apply: (_def, state, command) => ({
      accepted: true,
      state: `${state}:${command}`,
    }),
    validateState: () => ({ valid: true, issues: [] }),
    complete: (_def, state) => state === '0:win',
  },
};

const CATALOG = createPuzzleContentCatalog([
  { id: 'counter', puzzleContent: counterPuzzle },
]);

test('changePuzzleAttempt pipelines reads and writes into at most 3 waves', async () => {
  const db = await openConformanceDb([...CONTENT_TABLES, billingSubscriptions]);
  try {
    await db.run(sql`INSERT INTO puzzle_content_revisions
      (id, document_id, owner_id, game_id, kind, edition, title, description, difficulty, definition, rules_version)
      VALUES (${'ed-1'}, ${'puz-1'}, ${'author'}, ${'counter'}, ${'puzzle'}, ${1}, ${'Test'}, ${''}, ${'easy'}, ${'def'}, ${1})`);
    await db.run(sql`INSERT INTO puzzle_content_attempts
      (id, owner_id, puzzle_id, game_id, mode, source_id, rules_version, current_position_id, activity_order)
      VALUES (${'att-1'}, ${'alice'}, ${'puz-1'}, ${'counter'}, ${'ordinary'}, ${'ed-1'}, ${1}, ${'pos-0'}, ${1})`);
    await db.run(sql`INSERT INTO puzzle_content_positions
      (id, owner_id, attempt_id, parent_id, history, conflicted)
      VALUES (${'pos-0'}, ${'alice'}, ${'att-1'}, ${null}, ${JSON.stringify({ entries: [{ action: null, state: '0' }], cursor: 0 })}, ${false})`);

    let inFlight = 0;
    let waves = 0;
    const track = async <T>(work: () => Promise<T>): Promise<T> => {
      if (inFlight === 0) waves += 1;
      inFlight += 1;
      await yieldMicrotasks(2);
      try {
        return await work();
      } finally {
        inFlight -= 1;
      }
    };
    const tx: SqlTx = {
      query: (q) => track(() => db.query(q)),
      run: (q) => track(() => db.run(q)),
    };

    const mutation = changePuzzleAttemptMutation(CATALOG);
    await mutation.run(
      {
        tx,
        env: {
          actorId: 'alice',
          accountId: 'alice',
          deviceId: 'dev-1',
          isAnon: false,
          now: () => new Date('2026-12-09T00:00:01.000Z'),
          createId: () => 'id-1',
        },
      },
      {
        attemptId: 'att-1',
        parentId: 'pos-0',
        positionId: 'pos-1',
        command: { kind: 'play', action: 'win' },
      }
    );

    expect(waves).toBeLessThanOrEqual(3);
  } finally {
    await db.disconnect();
  }
});
