import { ListEndLoader } from '@pkgs/ui-root-client-ts/list-end-loader';
import type { JSX } from '@solidjs/web';
import { type Accessor, Show } from 'solid-js';

/**
 * The end of a paged list: a spinner while another page waits or is still
 * arriving, nothing once the last page is in.
 */
export function ContentLoadMore(props: {
  page: { hasMore: Accessor<boolean>; more: () => void };
  /** How many rows the list shows now; a new count asks for the page after. */
  loadedCount: number;
  /** More is still arriving from the server although no page is known to wait. */
  syncing?: boolean | undefined;
  label: string;
  testId?: string;
}): JSX.Element {
  return (
    <Show when={props.page.hasMore() || props.syncing === true}>
      <ListEndLoader
        loadedCount={props.loadedCount}
        onReach={() => props.page.more()}
        label={props.label}
        dataSet={
          props.testId === undefined ? undefined : { testid: props.testId }
        }
      />
    </Show>
  );
}
