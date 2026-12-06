import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { ContentScreen } from '@pkgs/ui-root-client-ts/content-screen';
import { EmptyState } from '@pkgs/ui-root-client-ts/empty-state';
import { GamesArt } from '@pkgs/ui-root-client-ts/illustration';

import type { JSX } from '@solidjs/web';

export type SpaceEndedScreenViewProps = {
  readonly title: string;
  readonly hostName: string;
  readonly onBackToSpaces: () => void;
};

/** Presentational screen shown when a visited space has ended, offering a return path to Spaces. */
export function SpaceEndedScreenView(
  props: SpaceEndedScreenViewProps
): JSX.Element {
  const { t } = useLingui();
  const body = (): string => {
    const label = props.title;
    const username = props.hostName;
    return username.length > 0 ? t`${label}, hosted by ${username}` : label;
  };
  return (
    <ContentScreen
      screenId="space-ended"
      breadcrumbs={[
        { name: <Trans>Spaces</Trans>, href: '/' },
        { name: <Trans>This space has ended</Trans> },
      ]}
      width="full"
      titlePlacement="content"
      dataSet={{ testid: Handles.spaceEnded }}
    >
      <EmptyState
        pageHeading
        icon={GamesArt}
        title={<Trans>This space has ended</Trans>}
        body={body()}
        action={{
          label: <Trans>Back to Spaces</Trans>,
          onClick: () => props.onBackToSpaces(),
          dataSet: { testid: Handles.spaceEndedBack },
        }}
      />
    </ContentScreen>
  );
}
