import type { JSX } from '@solidjs/web';
import { ModalRoot } from '../modal-root/index';
import { ScrollView } from '../scroll-view/index';

/** Full-viewport task surface. Focus stays inside until recovery dismisses it. */
export function BlockingSurface(props: {
  visible: boolean;
  label: string;
  onRequestClose: () => void;
  /** The surface is waiting on a handoff that settles by itself. */
  busy?: boolean | undefined;
  children: JSX.Element;
}): JSX.Element {
  return (
    <ModalRoot
      visible={props.visible}
      label={props.label}
      onRequestClose={props.onRequestClose}
      dataSet={{ component: 'BlockingSurface' }}
    >
      <div
        class="box absolute inset-0 bg-bg"
        aria-busy={props.busy === true ? 'true' : undefined}
      >
        <ScrollView grow fill padding="xl">
          {props.children}
        </ScrollView>
      </div>
    </ModalRoot>
  );
}
