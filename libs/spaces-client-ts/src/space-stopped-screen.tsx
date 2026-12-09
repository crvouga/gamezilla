import { useBreadcrumbNav } from '@pkgs/ui-root-client-ts/use-breadcrumb-nav';
import type { JSX } from '@solidjs/web';
import { SpaceStoppedScreenView } from './space-stopped-screen-view';
import { useSpaceDisplayTitle } from './use-space-display-title';
import { useSpaceHostMembershipDisplay } from './use-space-host-membership-display';
import { useSpacePerson } from './use-space-people';

export type SpaceStoppedScreenProps = {
  spaceId: string;
};

/** Terminal screen after a space stops: wires `SpaceStoppedScreenView`. */
export function SpaceStoppedScreen(
  props: SpaceStoppedScreenProps
): JSX.Element {
  const nav = useBreadcrumbNav();
  const title = useSpaceDisplayTitle(() => props.spaceId);
  const host = useSpaceHostMembershipDisplay(() => props.spaceId);
  const hostPerson = useSpacePerson(() => {
    const id = host()?.profileId;
    return id !== undefined && id.length > 0 ? id : null;
  });
  return (
    <SpaceStoppedScreenView
      title={title()}
      hostName={hostPerson()?.name ?? ''}
      onBackToSpaces={nav('/')}
    />
  );
}
