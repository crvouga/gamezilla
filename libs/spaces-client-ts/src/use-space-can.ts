import { useCan } from '@libs/permissions-client-ts/use-can';
import type { AppPermission } from '@libs/permissions-shared-ts/permission-catalog';
import type { Accessor } from 'solid-js';

import { useSpacePresence } from './public-use-space-presence';

export function useSpaceCan(
  spaceId: string | Accessor<string>,
  permission: AppPermission
): Accessor<boolean> {
  const presence = useSpacePresence(spaceId);
  return useCan(permission, () => {
    const current = presence();
    return {
      spacePresence: current.status === 'loading' ? null : current.role,
    };
  });
}
