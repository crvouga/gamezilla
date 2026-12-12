import { useCan } from '@libs/permissions-client-ts/use-can';
import type { AppPermission } from '@libs/permissions-shared-ts/permission-catalog';
import type { Accessor } from 'solid-js';

import { useSpacePresence } from './public-use-space-presence';
import { useSpaceAdmissionsInFlight } from './space-admissions-in-flight';

type Viewer = {
  readonly known: boolean;
  readonly role: 'host' | 'guest' | null;
};

function useSpaceViewer(spaceId: string | Accessor<string>): Accessor<Viewer> {
  const presence = useSpacePresence(spaceId);
  const admissions = useSpaceAdmissionsInFlight();
  return () => {
    const current = presence();
    if (current.status !== 'loading')
      return { known: true, role: current.role };
    const id = typeof spaceId === 'string' ? spaceId : spaceId();
    return admissions?.startedHere(id) === true
      ? { known: true, role: 'host' }
      : { known: false, role: null };
  };
}

export function useSpaceRoleKnown(
  spaceId: string | Accessor<string>
): Accessor<boolean> {
  const viewer = useSpaceViewer(spaceId);
  return () => viewer().known;
}

export function useSpaceCan(
  spaceId: string | Accessor<string>,
  permission: AppPermission
): Accessor<boolean> {
  const viewer = useSpaceViewer(spaceId);
  return useCan(permission, () => ({ spacePresence: viewer().role }));
}
