/** @jsxImportSource @solidjs/web */

import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';

export type FadeSwitchProps = {
  stateKey: string;
  children: JSX.Element;
  dataSet?: ComponentDataSet | undefined;
};

type Swap = { readonly key: string; readonly count: number };

/**
 * `FadeSwitch` -- fades its content in over 150ms each time `stateKey`
 * changes (a sign-in step, a menu screen), so a swap reads as a step rather
 * than a jump. The first paint does not fade; reduced motion swaps at once.
 * The key is also exposed as `data-state-key` for specs.
 *
 * Successive swaps alternate between two identical keyframes
 * (`data-swap="odd"` / `"even"`) so the fade restarts without remounting the
 * content.
 */
export function FadeSwitch(props: FadeSwitchProps): JSX.Element {
  const swap = createMemo((prev: Swap | undefined): Swap => {
    const key = props.stateKey;
    if (prev === undefined) return { key, count: 0 };
    return prev.key === key ? prev : { key, count: prev.count + 1 };
  });
  const parity = (): 'odd' | 'even' | undefined => {
    const count = swap().count;
    if (count === 0) return undefined;
    return count % 2 === 1 ? 'odd' : 'even';
  };
  return (
    <div
      class="box fadeSwitch flex-1 min-h-0"
      data-swap={parity()}
      {...dataAttrs({
        component: 'FadeSwitch',
        'state-key': props.stateKey,
        ...props.dataSet,
      })}
    >
      {props.children}
    </div>
  );
}
