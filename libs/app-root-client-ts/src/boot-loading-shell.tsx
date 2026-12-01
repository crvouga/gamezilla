import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import type { JSX } from '@solidjs/web';

/** Session progress for embedded apps, account changes and screens whose code
 * has not arrived. It shows the activity indicator, revealed only once the wait
 * is no longer instant, so a quick load never flashes it. Browser openings keep
 * their interactive document until the selected route or recovery mounts. */
export function BootLoadingShell(): JSX.Element {
  return (
    <LoadingState
      caption={<Trans>Opening saved data…</Trans>}
      dataSet={{ testid: Handles.bootLoading }}
    />
  );
}
