import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';

/**
 * The ways on of a space screen that cannot go on (stopped, unreachable,
 * not found, offline), in its bottom bar or right under its message: side
 * by side, centred under the centred message they answer and never wider
 * than a form, so a wide window does not pin them to one edge.
 */
export function SpaceRecoveryBar(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  return (
    <StackHorizontal gap="sm" width="full" maxWidth="form" self="center">
      {props.children}
    </StackHorizontal>
  );
}
