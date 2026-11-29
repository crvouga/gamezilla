/**
 * `createHeldValue` -- the last value a surface was opened for, kept after
 * the value clears. A screen that opens a dialog for a selection (a person
 * to remove, a game action to confirm) renders the dialog from the held
 * value with `visible={value() != null}`, so on close it fades out still
 * showing what it was about instead of vanishing with the selection.
 *
 * @example
 * ```tsx
 * const held = createHeldValue(removing);
 * <Show when={held()} keyed>
 *   {(person) => <RemovePersonModal visible={removing() !== null} person={person} />}
 * </Show>
 * ```
 */

import { type Accessor, createSignal } from 'solid-js';

export function createHeldValue<T>(
  value: Accessor<T | null | undefined>
): Accessor<T | undefined> {
  const [held] = createSignal<T | undefined>((prev) => value() ?? prev);
  return held;
}
