import { OtherRefusedChanges } from '@libs/app-env-client-ts/refused-change-notice';
import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { JSX } from '@solidjs/web';
import { SyncScreenView } from './sync-screen-view';
import { useSyncStatus } from './sync-status-context';

/** `/more/sync`: wires `SyncScreenView` to the sync engine. */
export function SyncScreen(): JSX.Element {
  const status = useSyncStatus();
  const engine = useSyncEngine();
  return (
    <SyncScreenView
      status={status()}
      refusedChanges={<OtherRefusedChanges />}
      onRetry={() => {
        void engine.refreshQueries();
      }}
    />
  );
}
