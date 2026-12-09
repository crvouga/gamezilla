import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { ModalBody, ModalButton, ModalFooter } from '../modal-parts/index';
import { ResponsiveSurface } from '../responsive-surface/index';

export type ConfirmationModalProps = {
  visible: boolean;
  title: JSX.Element;
  message: JSX.Element;
  confirmLabel?: JSX.Element | undefined;
  cancelLabel?: JSX.Element | undefined;
  variant?: 'default' | 'destructive' | undefined;
  /** DOM `data-*` identifiers for the confirm button. */
  confirmDataSet?: ComponentDataSet | undefined;
  /** DOM `data-*` identifiers for the cancel button. */
  cancelDataSet?: ComponentDataSet | undefined;
  /** Runs once and the dialog is done: for work that can fail, use `MutationModal`. */
  onConfirm: () => void;
  onCancel: () => void;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

/**
 * `ConfirmationModal` -- ready-made confirm/cancel dialog for a choice that
 * cannot fail (discard a draft, keep or leave). A confirm that runs work
 * which can fail or take a while is a `MutationModal`, whose wait and outcome
 * are dialogs of their own; this one never changes what it shows.
 *
 * Always a centered modal via {@link ResponsiveSurface} `presentation="modal"`
 * (never a bottom sheet), including on compact layouts.
 *
 * @example
 * ```tsx
 * <ConfirmationModal
 *   visible={show()}
 *   title="Delete item?"
 *   message="This action cannot be undone."
 *   variant="destructive"
 *   onConfirm={handleDelete}
 *   onCancel={() => setShow(false)}
 * />
 * ```
 */
export function ConfirmationModal(props: ConfirmationModalProps): JSX.Element {
  const { t } = useLingui();
  const handleConfirm = (): void => {
    props.onConfirm();
  };
  return (
    <ResponsiveSurface
      visible={props.visible}
      onClose={() => props.onCancel()}
      closable
      title={props.title}
      presentation="modal"
      size="small"
      inset
      dataSet={{ component: 'ConfirmationModal', ...props.dataSet }}
    >
      <ModalBody message={props.message} />
      <ModalFooter>
        <ModalButton
          label={props.confirmLabel ?? t`Confirm`}
          agentConfirm={
            typeof props.title === 'string'
              ? props.title
              : t`Confirm this action`
          }
          variant={props.variant === 'destructive' ? 'destructive' : 'default'}
          onClick={handleConfirm}
          dataSet={{ action: 'confirm', ...props.confirmDataSet }}
        />
        <ModalButton
          label={props.cancelLabel ?? t`Cancel`}
          variant="cancel"
          onClick={() => props.onCancel()}
          dataSet={{ action: 'cancel', ...props.cancelDataSet }}
        />
      </ModalFooter>
    </ResponsiveSurface>
  );
}
