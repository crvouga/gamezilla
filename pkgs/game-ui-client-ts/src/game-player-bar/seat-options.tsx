import { ChevronDownIcon } from '@pkgs/ui-root-client-ts/icons';
import { createScreenSlot } from '@pkgs/ui-root-client-ts/screen-slot';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { type Accessor, createSignal, createUniqueId, Show } from 'solid-js';
import styles from '../game-ui.module.css';
import seat from './game-player-bar.module.css';

export type SeatOptionsState = {
  readonly id: string;
  readonly open: Accessor<boolean>;
  readonly toggle: () => void;
  readonly present: Accessor<boolean>;
  readonly content: Accessor<JSX.Element>;
};

export function useSeatOptions(read: Accessor<JSX.Element>): SeatOptionsState {
  const slot = createScreenSlot(read);
  const [open, setOpen] = createSignal(false);
  return {
    id: createUniqueId(),
    open,
    toggle: () => setOpen(!open()),
    present: slot.present,
    content: slot.content,
  };
}

/**
 * The one trailing control of a compact seat: a short pill that says what
 * it does (`label`, e.g. "Change") beside a chevron, opening its choices
 * below. The same pill on every size, small enough that the seat's holder
 * ("Bot (medium)") keeps the room to be read whole on a phone.
 */
export function SeatOptionsToggle(props: {
  state: SeatOptionsState;
  label: JSX.Element;
  dataSet?: ComponentDataSet | undefined;
}): JSX.Element {
  const cue = useUiCue();
  return (
    <SdkButton
      type="button"
      class={`${seat['seatToggle']} clickable clickableTint rounded-full`}
      aria-expanded={props.state.open() ? 'true' : 'false'}
      aria-controls={props.state.id}
      onClick={() => {
        cue(props.state.open() ? 'collapse' : 'expand');
        props.state.toggle();
      }}
      {...dataAttrs({ component: 'GamePlayerOptionsToggle', ...props.dataSet })}
    >
      <span class={`${seat['seatToggleLabel']} text textFootnote`}>
        {props.label}
      </span>
      <span
        class={styles['chevron']}
        data-open={String(props.state.open())}
        aria-hidden="true"
      >
        <ChevronDownIcon size="sm" />
      </span>
    </SdkButton>
  );
}

/** The seat's choices, under its row while open. */
export function SeatOptions(props: { state: SeatOptionsState }): JSX.Element {
  return (
    <Show when={props.state.present() && props.state.open()}>
      <div id={props.state.id} class={seat['seatOptions']}>
        {props.state.content()}
      </div>
    </Show>
  );
}
