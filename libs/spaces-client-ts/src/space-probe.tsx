import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

/**
 * One observation for the harness, outside the visible interface: hidden
 * from everyone (`hidden`, `aria-hidden`), readable by its test id.
 */
export function SpaceProbe(props: {
  readonly testId: string;
  /** The observation can be told yet; defaults to yes. */
  readonly known?: boolean | undefined;
  readonly children: JSX.Element;
}): JSX.Element {
  return (
    <Show when={props.known ?? true}>
      <StackVertical hidden aria-hidden>
        <Text testId={props.testId}>{props.children}</Text>
      </StackVertical>
    </Show>
  );
}
