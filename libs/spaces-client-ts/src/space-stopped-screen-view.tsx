import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { SpaceShell } from '@pkgs/space-ui-client-ts/space-shell';
import { useSetAppFrameHeader } from '@pkgs/ui-root-client-ts/app-frame-chrome';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { GamesArt } from '@pkgs/ui-root-client-ts/illustration';

import type { JSX } from '@solidjs/web';

export type SpaceStoppedScreenViewProps = {
  readonly title: string;
  readonly hostName: string;
  readonly onBackToSpaces: () => void;
};

/**
 * Presentational screen shown when a visited space has stopped: the space's
 * own top bar (back and the space's name) over a body that says it stopped
 * and offers the way back to Spaces. A stopped space is never deleted; it
 * stays listed for its host under "Stopped spaces".
 */
export function SpaceStoppedScreenView(
  props: SpaceStoppedScreenViewProps
): JSX.Element {
  const { t } = useLingui();
  useSetAppFrameHeader(false);
  const body = (): string => {
    const label = props.title;
    const username = props.hostName;
    return username.length > 0 ? t`${label}, hosted by ${username}` : label;
  };
  return (
    <SpaceShell
      spaceName={props.title}
      role="guest"
      onBack={() => props.onBackToSpaces()}
      backLabel={t`Back to Spaces`}
      nameAs="context"
      testIds={{ back: Handles.spaceBackToSpaces, name: Handles.spaceName }}
      dataSet={{ testid: Handles.spaceStopped, screen: 'space-stopped' }}
    >
      <EmptyState
        pageHeading
        icon={GamesArt}
        title={<Trans>This space has stopped</Trans>}
        body={body()}
        action={{
          label: <Trans>Back to Spaces</Trans>,
          onClick: () => props.onBackToSpaces(),
          dataSet: { testid: Handles.spaceStoppedBack },
        }}
      />
    </SpaceShell>
  );
}
