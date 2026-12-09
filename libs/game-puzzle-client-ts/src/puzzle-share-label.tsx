import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';

/**
 * What the share control says. `short` is for a button sharing its row with
 * another (`Retry`), where the long words would be cut.
 */
export function PuzzleShareLabel(props: {
  readonly short?: boolean | undefined;
}): JSX.Element {
  return (
    <Show
      when={props.short === true}
      fallback={<Trans>Share puzzle link</Trans>}
    >
      <Trans>Share</Trans>
    </Show>
  );
}
