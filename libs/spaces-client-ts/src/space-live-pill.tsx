import { Handles } from '@libs/test-ids-shared-ts/handles';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import { LiveSpacePill } from '@pkgs/ui-root-client-ts/live-space-pill';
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
 * there, reopening it on press. Hidden once the space has ended (`ended_at`).
 */
export function SpaceLivePill(props: SpaceLivePillProps): JSX.Element {
  const { t } = useLingui();
  const router = useRouter();
  const endedAt = useSpaceColumn(() => props.spaceId, SpaceField.endedAt);
  const title = useSpaceDisplayTitle(() => props.spaceId);
  const people = useOpenSpacePeople(() => props.spaceId);
  // Treat only real timestamps as ended (empty/undefined → still live).
  const live = createMemo((): boolean => {
    const current = endedAt();
    return current === null || current.length === 0;
  });
  // A device out of touch with the space (a guest who stepped out) gives
  // no number; the pill then just says the space is live.
  const detail = (): string => {
    const count = people().length;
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
