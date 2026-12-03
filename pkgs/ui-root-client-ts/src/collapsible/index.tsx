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
import { useUiCue } from '../theme-context/index';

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
  const cue = useUiCue();
  const [isOpen, setIsOpen] = createSignal(
    untrack(() => props.defaultOpen ?? false)
  );
  return (
    <Disclosure
      open={isOpen()}
      onOpenChange={(next) => {
        cue(next ? 'expand' : 'collapse');
        setIsOpen(next);
      }}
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
              <ChevronRightIcon size="sm" />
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
