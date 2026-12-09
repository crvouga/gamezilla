import { Handles } from '@libs/test-ids-shared-ts/handles';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { Collapsible } from '@pkgs/ui-root-client-ts/collapsible';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import type { SpaceCardData } from './space-card-view';
import { SpacesList } from './spaces-list';
import { useStoppedSpaces } from './use-stopped-spaces';

export function StoppedSpacesView(props: {
  readonly spaces: readonly SpaceCardData[];
  readonly onOpenSpace: (spaceId: string) => void;
}): JSX.Element {
  const { t } = useLingui();
  const count = (): number => props.spaces.length;
  return (
    <Show when={count() > 0}>
      <Collapsible
        title={t`Stopped spaces (${count()})`}
        dataSet={{ testid: Handles.spacesStopped }}
      >
        <SpacesList spaces={props.spaces} onOpenSpace={props.onOpenSpace} />
      </Collapsible>
    </Show>
  );
}

export function StoppedSpacesSection(props: {
  readonly onOpenSpace: (spaceId: string) => void;
}): JSX.Element {
  const spaces = useStoppedSpaces();
  return (
    <StoppedSpacesView spaces={spaces()} onOpenSpace={props.onOpenSpace} />
  );
}
