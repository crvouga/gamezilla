import { BILLING_TABLES } from '@libs/billing-shared-ts/tables';
import { scopedApplicationLayer } from '@libs/permissions-harness-ts/application';
import type { CaseInput } from '@libs/permissions-shared-ts/people';
import { identityFor, personOf } from '@libs/permissions-shared-ts/people';
import type { ServerCase } from '@libs/permissions-shared-ts/server';
import {
  replayOperation,
  serverEnforcementLayer,
} from '@libs/permissions-shared-ts/server';
import { deleteActivityPostMutation } from '@libs/profile-shared-ts/activity-mutations';
import { PROFILE_TABLES } from '@libs/profile-shared-ts/tables';
import { bindDecisions } from '@pkgs/dmn-shared-ts/registry';
import sql from '@pkgs/sql-root-shared-ts/sql';

const POST_ID = 'decision-post';

function authorOf(input: CaseInput): string {
  return input['is it their post'] === 'yes'
    ? identityFor(personOf(input)).actorId
    : 'someone-else';
}

async function seedPost(c: ServerCase): Promise<void> {
  await c.db.run(sql`
    INSERT INTO profile_activity_posts (
      id, author_id, body, kind, game_id, visibility, created_at, updated_at, deleted_at
    ) VALUES (
      ${POST_ID}, ${authorOf(c.input)}, ${'Hello'}, ${'status'}, ${null},
      ${'everyone'}, ${'2026-09-19T08:00:00.000Z'}, ${'2026-09-19T08:00:00.000Z'}, ${null}
    )
  `);
}

const deletePost = replayOperation(deleteActivityPostMutation, () => ({
  id: POST_ID,
}));

bindDecisions({
  spec: 'activity-ownership',
  layers: {
    'application decision': scopedApplicationLayer((input) => ({
      activityAuthorId: authorOf(input),
    })),
    'server enforcement': serverEnforcementLayer({
      tables: [...PROFILE_TABLES, ...BILLING_TABLES],
      seed: seedPost,
      operationFor: () => deletePost,
    }),
  },
});
