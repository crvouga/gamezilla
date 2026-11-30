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
      <div class="box absolute inset-0 bg-bg overflow-auto p-6">
        {props.children}
      </div>
    </ModalRoot>
  );
}
