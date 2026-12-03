import { type Accessor, createSignal } from 'solid-js';

export function createHeldValue<T>(
  value: Accessor<T | null | undefined>
): Accessor<T | undefined> {
  const [held] = createSignal<T | undefined>((prev) => value() ?? prev);
  return held;
}
