import { useSyncEngine } from '@pkgs/sync-engine-client-ts/sync-engine-context';
import type { JSX } from '@solidjs/web';
import { ContentConnectionStatusView } from './content-connection-status-view';
import { isTransientConnectionError } from './content-sync-error';

/** The content screens' connection status, wired to the sync engine. */
export function ContentConnectionStatus(props: {
  children: JSX.Element;
}): JSX.Element {
  const engine = useSyncEngine();
  const lastError = (): string | null => {
    const error = engine.status().lastError;
    // One missed request while play continues is not unsynced work.
    return isTransientConnectionError(error) ? null : error;
  };
  return (
    <ContentConnectionStatusView
      online={engine.status().online}
      lastError={lastError()}
      onReconnect={() => {
        void engine.connect();
      }}
    >
      {props.children}
    </ContentConnectionStatusView>
  );
}
