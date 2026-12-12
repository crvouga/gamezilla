import { PERMISSION } from '@libs/permissions-shared-ts/permission-catalog';
import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';

import { spaceIdArgs, stopSpace } from './space-mutation-helpers';
import { requireSpacePermission } from './space-permission';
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

export const endSpaceMutation = defineMutation({
  name: 'endSpace',
  args: stopSpaceMutation.args,
  run: stopSpaceMutation.run,
});
