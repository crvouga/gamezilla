import { pushEscapeDismissHandler } from '@pkgs/ui-root-shared-ts/escape-dismiss-stack';
import {
  collectTabbable,
  nextTabStop,
} from '@pkgs/ui-root-shared-ts/focus-trap-logic';
import type { JSX } from '@solidjs/web';
import { Dialog, DialogContent } from '@ui-sdk/solid/dialog';
import {
  createEffect,
  createMemo,
  createRenderEffect,
  flush,
  untrack,
} from 'solid-js';
import { moveFocus } from '../move-focus';

export type FocusTrapProps = {
  /** When true, trap Tab focus inside the subtree. */
  active: boolean;
  /** Move focus into the trap on activate. Default `true`. */
  autoFocus?: boolean | undefined;
  /** Restore focus to the prior element on deactivate. Default `true`. */
  returnFocus?: boolean | undefined;
  /** Escape while this trap is the innermost active overlay. */
  onEscape?: (() => void) | undefined;
  /** Accessible name for the dialog host. */
  label?: string | undefined;
  /** Id of the element naming the dialog (`aria-labelledby`, wins over `label`). */
  labelledBy?: string | undefined;
  children?: JSX.Element | undefined;
};

const COVER_HOST_CLASS = 'absolute inset-0 flex-1';

function focusInto(host: HTMLElement): void {
  if (host.contains(document.activeElement) && document.activeElement !== host)
    return;
  const asked = host.querySelector('[autofocus]');
  moveFocus(asked instanceof HTMLElement ? asked : host);
}

function focusIsLeftBehind(host: HTMLElement): boolean {
  const focused = document.activeElement;
  return (
    focused === null || focused === document.body || host.contains(focused)
  );
}

function useTrapLifecycle(props: FocusTrapProps, host: () => HTMLElement) {
  const active = createMemo(() => props.active);
  let returnFocus = true;
  createRenderEffect(
    () => props.returnFocus ?? true,
    (value) => {
      returnFocus = value;
    }
  );
  createEffect(
    () => (active() ? untrack(() => props.autoFocus ?? true) : undefined),
    (autoFocus) => {
      if (autoFocus === undefined) return undefined;
      const el = host();
      const previous =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      if (autoFocus) focusInto(el);

      const onKeyDown = (ev: KeyboardEvent) => {
        if (ev.key !== 'Tab') return;
        const target = nextTabStop(
          collectTabbable(el),
          document.activeElement,
          ev.shiftKey
        );
        if (target === null) return;
        ev.preventDefault();
        target.focus();
      };
      el.addEventListener('keydown', onKeyDown);
      return () => {
        el.removeEventListener('keydown', onKeyDown);
        if (returnFocus && focusIsLeftBehind(el)) moveFocus(previous);
      };
    }
  );

  createEffect(
    () => (active() ? props.onEscape : undefined),
    (onEscape) =>
      onEscape === undefined
        ? undefined
        : pushEscapeDismissHandler(onEscape, () => {
            try {
              return host().isConnected;
            } catch {
              return false;
            }
          })
  );
}

/**
 * DOM focus trap. Traps Tab within the subtree, moves focus in on activate,
 * restores it on deactivate, and dismisses via Escape (innermost trap wins)
 * when `onEscape` is set. The host exposes dialog semantics
 * (`role="dialog"`, `aria-modal`).
 */
export function FocusTrap(props: FocusTrapProps): JSX.Element {
  let hostEl: HTMLElement | undefined;
  const host = (): HTMLElement => {
    if (hostEl === undefined) throw new Error('FocusTrap host not mounted');
    return hostEl;
  };
  useTrapLifecycle(props, host);
  return (
    <Dialog
      defaultOpen
      modal={false}
      dismissible={false}
      onOpenChange={(open, details) => {
        if (open) return;
        if (!props.active || props.onEscape === undefined) {
          details.cancel();
          return;
        }
        props.onEscape();
        flush();
        if (hostEl?.isConnected) details.cancel();
      }}
    >
      <DialogContent
        inline
        initialFocus="none"
        finalFocus="none"
        class={`box outline-none ${COVER_HOST_CLASS}`}
        data-component="FocusTrap"
        ref={(el) => {
          hostEl = el;
        }}
        aria-modal="true"
        aria-label={props.label}
        aria-labelledby={props.labelledBy}
        tabindex={-1}
      >
        {props.children}
      </DialogContent>
    </Dialog>
  );
}
