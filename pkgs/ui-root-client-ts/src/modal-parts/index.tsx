import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { Button } from '../button/index';
import type { ButtonIntent, ButtonVariant } from '../button-face';
import { useModalTitleId } from '../modal-title-id/index';
import type { UiCueChoice } from '../theme-context/index';
import { useLayoutMode } from '../use-layout-mode';

export type ModalHeaderProps = {
  title: JSX.Element;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

/** Title area; stamps the surface title id so the dialog is named by it. */
export function ModalHeader(props: ModalHeaderProps): JSX.Element {
  const titleId = useModalTitleId();
  return (
    <div
      class="box mb-3"
      {...dataAttrs({ component: 'ModalHeader', ...props.dataSet })}
    >
      <h2 class="text textSubtitle text-text" id={titleId}>
        {props.title}
      </h2>
    </div>
  );
}

export type ModalBodyProps = {
  /** Plain copy; takes precedence over `children`. */
  message?: JSX.Element | undefined;
  /**
   * What the decision is about (a person's full handle), on its own line
   * above `message`, so a long name never crowds the title.
   */
  subject?: JSX.Element | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
  children?: JSX.Element | undefined;
};

export function ModalBody(props: ModalBodyProps): JSX.Element {
  const hasMessage = (): boolean =>
    props.message !== undefined && props.message !== null;
  return (
    <div
      class="box mb-4"
      {...dataAttrs({ component: 'ModalBody', ...props.dataSet })}
    >
      <Show when={props.subject}>
        {(subject) => (
          <p class="text textBodyBold text-text mb-1">{subject()}</p>
        )}
      </Show>
      <Show when={hasMessage()} fallback={props.children}>
        <p class="text textBody text-text-secondary">{props.message}</p>
      </Show>
    </div>
  );
}

export type ModalFooterProps = {
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
  children?: JSX.Element | undefined;
};

/**
 * Actions at the bottom of a modal, primary first in reading and tab order.
 * Compact: a column of full-width actions, primary on top, where a thumb
 * reaches. Wide: one right-aligned row with the primary action on the far
 * right, the desktop dialog convention.
 */
export function ModalFooter(props: ModalFooterProps): JSX.Element {
  const mode = useLayoutMode();
  return (
    <div
      class={[
        'box gap-2 mt-2',
        {
          'flex-col items-stretch': mode() !== 'wide',
          'flex-row-reverse flex-wrap items-center justify-start':
            mode() === 'wide',
        },
      ]}
      {...dataAttrs({ component: 'ModalFooter', ...props.dataSet })}
    >
      {props.children}
    </div>
  );
}

export type ModalButtonVariant = 'default' | 'cancel' | 'destructive';

export type ModalButtonProps = {
  agentConfirm?: string | undefined;
  label: JSX.Element;
  /** `default` → solid primary, `destructive` → solid danger, `cancel` → ghost neutral. */
  variant?: ModalButtonVariant | undefined;
  onClick: () => void;
  /** The sound cue a press plays; defaults to the variant's cue. */
  cue?: UiCueChoice | undefined;
  disabled?: boolean | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

const MODAL_BUTTON_CUE: Record<ModalButtonVariant, UiCueChoice | undefined> = {
  default: 'confirm',
  destructive: undefined,
  cancel: 'cancel',
};

const MODAL_BUTTON_FACE: Record<
  ModalButtonVariant,
  { intent: ButtonIntent; variant: ButtonVariant }
> = {
  default: { intent: 'primary', variant: 'solid' },
  destructive: { intent: 'danger', variant: 'solid' },
  cancel: { intent: 'neutral', variant: 'ghost' },
};

/** Action button used inside {@link ModalFooter}; backed by {@link Button}. */
export function ModalButton(props: ModalButtonProps): JSX.Element {
  const face = () => MODAL_BUTTON_FACE[props.variant ?? 'default'];
  return (
    <Button
      title={props.label}
      agentConfirm={props.agentConfirm}
      intent={face().intent}
      variant={face().variant}
      cue={props.cue ?? MODAL_BUTTON_CUE[props.variant ?? 'default']}
      size="md"
      onClick={() => props.onClick()}
      disabled={props.disabled ?? false}
      dataSet={{ component: 'ModalButton', ...props.dataSet }}
    />
  );
}
