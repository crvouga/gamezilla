import type { JSX } from '@solidjs/web';
import { createMemo, Show } from 'solid-js';

export type SwapTextProps = {
  children: JSX.Element;
};

/**
 * `SwapText` -- words that are replaced where they stand. Centred or
 * end-aligned words start somewhere else whenever their length changes, so
 * editing them in place moves them; a fresh run of text simply takes the
 * place of the last one. Put it inside the block that holds the words (and
 * any live region), never around it.
 *
 * @example
 * ```tsx
 * <P align="center" role="status"><SwapText>{message()}</SwapText></P>
 * ```
 */
export function SwapText(props: SwapTextProps): JSX.Element {
  const words = createMemo(() => ({ text: props.children }));
  return (
    <Show when={words()} keyed>
      {(shown) => <span>{shown.text}</span>}
    </Show>
  );
}
