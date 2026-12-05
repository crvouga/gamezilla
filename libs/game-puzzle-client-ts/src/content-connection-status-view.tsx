import type { JSX } from '@solidjs/web';

export type ContentConnectionStatusViewProps = {
  readonly children: JSX.Element;
  readonly online: boolean;
  /** Why the last sync failed while online; null when it did not. */
  readonly lastError: string | null;
  readonly onReconnect: () => void;
};

/**
 * Connection status for content screens is surfaced non-intrusively in the app
 * header and Settings -> Connection status / Sync, never as floating banners
 * over puzzle boards or authoring screens. Going offline is not an error state,
 * and available puzzles and saved work stay playable on this device without
 * obstructing gameplay.
 */
export function ContentConnectionStatusView(
  props: ContentConnectionStatusViewProps
): JSX.Element {
  return <>{props.children}</>;
}
