import type { JSX } from '@solidjs/web';
import { ContentConnectionStatusView } from './content-connection-status-view';

/**
 * The content screens' connection status wrapper.
 *
 * Connection status is shown in the app header slot and Settings -> Connection
 * status / Sync rather than as floating overlay banners over puzzle screens.
 */
export function ContentConnectionStatus(props: {
  children: JSX.Element;
}): JSX.Element {
  return (
    <ContentConnectionStatusView
      online
      lastError={null}
      onReconnect={() => undefined}
    >
      {props.children}
    </ContentConnectionStatusView>
  );
}
