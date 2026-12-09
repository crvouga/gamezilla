import { Handles } from '@libs/test-ids-shared-ts/handles';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { LiveSpacePill } from '@pkgs/ui-root-client-ts/app-bar';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';
import { openSpaceDetail } from './space-routes';
import { useOpenSpacePeople } from './use-open-space-presence';
import { SpaceField, useSpaceColumn } from './use-space-column';
import { useSpaceDisplayTitle } from './use-space-display-title';

export type SpaceLivePillProps = {
  spaceId: string;
  /** `bar` in the app bar; `dock` above a phone's tab bar. */
  placement: 'bar' | 'dock';
};

/**
 * One minimized space as its live pill: its name and how many people are
 * there, reopening it on press. Hidden once the space has stopped (`stopped_at`).
 */
export function SpaceLivePill(props: SpaceLivePillProps): JSX.Element {
  const { t } = useLingui();
  const router = useRouter();
  const stoppedAt = useSpaceColumn(() => props.spaceId, SpaceField.stoppedAt);
  const title = useSpaceDisplayTitle(() => props.spaceId);
  const presence = useOpenSpacePeople(() => props.spaceId);
  const live = createMemo((): boolean => {
    if (stoppedAt.isLoading() || presence.isLoading()) return false;
    const current = stoppedAt.value();
    return current === null || current.length === 0;
  });
  const detail = (): string => {
    const count = presence.people().length;
    return count > 0 ? t`${count} here` : t`live`;
  };
  return (
    <Show when={live()}>
      <LiveSpacePill
        title={title()}
        detail={detail()}
        label={t`Return to ${title()}, ${detail()}`}
        placement={props.placement}
        testId={Handles.spaceMiniplayerOpen(props.spaceId)}
        onOpen={() => openSpaceDetail(router, props.spaceId)}
      />
    </Show>
  );
}
