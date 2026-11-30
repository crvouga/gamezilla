/** @jsxImportSource @solidjs/web */
import type { JSX } from '@solidjs/web';
import { ModalRoot } from '../modal-root/index';

/** Full-viewport task surface. Focus stays inside until recovery dismisses it. */
export function BlockingSurface(props: {
  visible: boolean;
  label: string;
  onRequestClose: () => void;
  children: JSX.Element;
}): JSX.Element {
  return (
    <ModalRoot
      visible={props.visible}
      label={props.label}
      onRequestClose={props.onRequestClose}
      dataSet={{ component: 'BlockingSurface' }}
    >
      {/* The surface scrolls when its content outgrows the screen; with
          nothing focusable inside (a loading state), the scroller itself
          takes keyboard focus so it can still be scrolled, as ScrollView's
          does. */}
      <div class="box absolute inset-0 bg-bg overflow-auto p-6" tabindex={0}>
        {props.children}
      </div>
    </ModalRoot>
  );
}
