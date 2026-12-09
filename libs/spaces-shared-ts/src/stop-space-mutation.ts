import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';

import {
  requireSpacePermission,
  spaceIdArgs,
  stopSpace,
} from './space-mutation-helpers';
export const stopSpaceMutation = defineMutation({
  name: 'stopSpace',
  args: spaceIdArgs,
  async run({ tx, env }, { spaceId }) {
    await requireSpacePermission(tx, env, {
      spaceId,
      permission: PERMISSION.spacesStop,
      message: 'Only the host can stop this space.',
    });
    await stopSpace(tx, env, spaceId);
  },
});

/**
 * The name older clients queued this mutation under (a stopped space used to
 * be an "ended" one). Kept so a mutation they queued before updating still
 * runs; new code calls `stopSpace`.
 */
export const endSpaceMutation = defineMutation({
  name: 'endSpace',
  args: stopSpaceMutation.args,
  run: stopSpaceMutation.run,
});
