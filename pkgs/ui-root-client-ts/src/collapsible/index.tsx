/** @jsxImportSource @solidjs/web */

import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import {
  CollapsiblePanel,
  CollapsibleTrigger,
  Collapsible as Disclosure,
} from '@ui-sdk/solid/collapsible';
import { createSignal, Show, untrack } from 'solid-js';
import { ChevronRightIcon } from '../icons';

export type CollapsibleProps = {
  title: string;
  defaultOpen?: boolean | undefined;
  renderIcon?: ((isOpen: boolean) => JSX.Element) | undefined;
  dataSet?: ComponentDataSet | undefined;
  children?: JSX.Element | undefined;
};

/**
 * `Collapsible` -- disclosure row that toggles its body (`aria-expanded`).
 * The chevron turns and the body fades in and out (`.disclosurePanel`).
 */
export function Collapsible(props: CollapsibleProps): JSX.Element {
  // `defaultOpen` seeds the state once; the row owns it from then on.
  const [isOpen, setIsOpen] = createSignal(
    untrack(() => props.defaultOpen ?? false)
  );
  return (
    <Disclosure
      open={isOpen()}
      onOpenChange={setIsOpen}
      class="box"
      {...dataAttrs({ component: 'Collapsible', ...props.dataSet })}
    >
      <CollapsibleTrigger
        class="clickable clickableTint flex-row items-center gap-2 py-2"
        type="button"
      >
        <Show
          when={props.renderIcon}
          fallback={
            <span
              class="box inline-flex disclosureChevron"
              style={{
                transform: isOpen() ? 'rotate(90deg)' : 'rotate(0deg)',
              }}
            >
              <ChevronRightIcon size={16} />
            </span>
          }
        >
          {(render) => <>{render()(isOpen())}</>}
        </Show>
        <p class="text textBodyBold">{props.title}</p>
      </CollapsibleTrigger>
      <CollapsiblePanel class="box disclosurePanel ml-6 mb-2">
        {props.children}
      </CollapsiblePanel>
    </Disclosure>
  );
}
