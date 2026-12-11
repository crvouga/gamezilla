import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { swipeBackdropOpacity } from '@pkgs/ui-root-shared-ts/escape-dismiss-stack';
import type { JSX } from '@solidjs/web';
import { ModalDismissContext } from '../modal-title-id/index';
import { useSwipeDismiss } from '../presence';
import styles from './modal-backdrop.module.css';

export type ModalBackdropProps = {
  /** Fired on click outside the content (when `dismissOnBackdrop`). */
  onClick: () => void;
  /** When `false`, clicks on the scrim are ignored. Default `true`. */
  dismissOnBackdrop?: boolean | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
  edge?: 'side' | 'bottom' | undefined;
  children?: JSX.Element | undefined;
};

/**
 * `ModalBackdrop` -- semi-transparent scrim that dismisses on click outside.
 *
 * The centering layer is pointer-transparent
 * (`.boxNone`) so clicks beside the content reach the scrim; the scrim itself
 * is a non-focusable, `aria-hidden` layer -- keyboard users dismiss with
 * Escape through the surrounding {@link FocusTrap}.
 *
 * The scrim fades in over 200ms (`.scrimEnter`) and out over 150ms as the
 * modal closes; the content keeps the
 * 16px modal margin (`MODAL_CONTENT_MARGIN_STEP`, `p-4`) from every edge.
 *
 * Relies on a sized ancestor (the {@link ModalRoot} focus trap fills the
 * surface layer) so this fill expands to the viewport.
 */
export function ModalBackdrop(props: ModalBackdropProps): JSX.Element {
  const dismissible = (): boolean => props.dismissOnBackdrop ?? true;
  const onScrimClick = (): void => {
    if (dismissible()) props.onClick();
  };
  const swipe = useSwipeDismiss({
    directions: () => (props.edge === 'side' ? ['right'] : ['down']),
    enabled: dismissible,
    onDismiss: () => props.onClick(),
  });
  const scrimStyle = (): JSX.CSSProperties =>
    swipe.swiping()
      ? { opacity: String(swipeBackdropOpacity(swipe.progress())) }
      : {};
  return (
    <ModalDismissContext value={swipe}>
      <div
        ref={swipe.ref}
        class="box flex-1 w-full h-full"
        {...dataAttrs({ component: 'ModalBackdrop', ...props.dataSet })}
      >
        <div
          class="box scrimEnter absolute inset-0 bg-scrim"
          data-component="ModalScrim"
          aria-hidden="true"
          style={scrimStyle()}
          {...swipe.attrs()}
          onClick={onScrimClick}
        />
        <div
          class={[
            props.edge === 'side'
              ? 'box flex-1 w-full h-full items-end'
              : props.edge === 'bottom'
                ? (styles['bottom'] ?? '')
                : (styles['center'] ?? ''),
            { boxNone: true },
          ]}
        >
          {props.children}
        </div>
      </div>
    </ModalDismissContext>
  );
}
