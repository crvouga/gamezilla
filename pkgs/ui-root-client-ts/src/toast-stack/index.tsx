import { t } from '@lingui/core/macro';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import { type JSX, Portal } from '@solidjs/web';
import {
  type Accessor,
  children,
  createContext,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  Show,
  untrack,
  useContext,
} from 'solid-js';
import { useAppFrameDockedPill } from '../app-frame-chrome/index';
import { CloseIconButton } from '../close-icon-button/index';
import { useContainedPortalHost } from '../overlay-portal/index';
import { createPresence, endingStyleAttr, useSwipeDismiss } from '../presence';
import styles from './toast-stack.module.css';

export type ToastPlacement =
  | 'dialog'
  | 'top'
  | 'bottom'
  | 'above-commands'
  | 'above-actions';

export type ToastStackProps = {
  /**
   * The alerts showing now (`Notice`s, a compact `ErrorState`): what comes
   * and goes (the connection, the host away, a refused change). Empty
   * draws nothing.
   */
  children?: JSX.Element | undefined;
  /**
   * Where the stack floats on a phone: `bottom` (default), above the
   * screen's own bottom chrome, clear of a page's title and its content's
   * head; `above-commands`, above a game's command bar; `above-actions`,
   * above a tab bar and a floating command (a lobby's New space) or a
   * lobby's docked commands; `top`, under the top bar; `dialog`, at the
   * bottom safe area so the dialog's header stays usable. Wide windows put
   * alerts at the right edge and keep the game's command bar clear.
   */
  placement?: ToastPlacement | undefined;
  /**
   * The alerts last exactly as long as their cause (no connection, the host
   * offline) and are the page's only word on it: no close, so the reason
   * never disappears while it still holds.
   */
  persistent?: boolean | undefined;
  /**
   * On phones, where a stack spans the page, hold its height in the page's
   * flow at the call site, so the alert lies above the page's head instead
   * of over it. The room is there from the alert's first frame and goes
   * when it leaves.
   */
  reserve?: boolean | undefined;
  dataSet?: ComponentDataSet | undefined;
};

function hostedPlacement(
  placement: ToastPlacement
): 'top' | 'dialog' | 'bottom' {
  return placement === 'top' || placement === 'dialog' ? placement : 'bottom';
}

function toastHost(
  placement: ToastPlacement,
  root: HTMLElement | undefined
): HTMLElement {
  const anchor = hostedPlacement(placement);
  const parent = root ?? document.body;
  const found = parent.querySelector<HTMLElement>(
    `[data-toast-host="${anchor}"]`
  );
  if (found !== null) return found;
  const host = document.createElement('div');
  host.className = styles['host'] ?? '';
  host.dataset['toastHost'] = anchor;
  host.dataset['placement'] = anchor;
  parent.append(host);
  return host;
}

function portalStart(stack: HTMLElement): ChildNode {
  const marker = stack.previousSibling;
  return marker === null || marker instanceof Element ? stack : marker;
}

function holdPlace(stack: Element | undefined): void {
  const host = stack?.parentElement;
  if (!(stack instanceof HTMLElement) || host == null) return;
  const others = [...host.children].filter(
    (other) => other !== stack && !other.hasAttribute('data-toast-place')
  );
  if (others.length === 0) {
    for (const place of host.querySelectorAll(':scope > [data-toast-place]'))
      place.remove();
    return;
  }
  if (stack.nextElementSibling === null) return;
  const place = document.createElement('div');
  place.dataset['toastPlace'] = '';
  place.style.height = `${String(stack.offsetHeight)}px`;
  portalStart(stack).before(place);
}

function stackBottom(stack: HTMLElement): number {
  const host = stack.parentElement;
  const top = host ? host.getBoundingClientRect().top : 0;
  return top + stack.offsetTop + stack.offsetHeight;
}

function ToastReserve(props: {
  readonly when: boolean;
  readonly stack: Accessor<HTMLElement | undefined>;
}): JSX.Element {
  return (
    <Show when={props.when}>
      <ReserveRoom stack={props.stack} />
    </Show>
  );
}

function ReserveRoom(props: {
  readonly stack: Accessor<HTMLElement | undefined>;
}): JSX.Element {
  const [spacer, setSpacer] = createSignal<HTMLElement>();
  const [height, setHeight] = createSignal(0);
  createEffect(
    () => ({ stack: props.stack(), spacer: spacer() }),
    ({ stack, spacer: room }) => {
      if (stack === undefined || room === undefined) return undefined;
      const measure = (): void => {
        const top = room.getBoundingClientRect().top;
        setHeight(Math.max(0, Math.ceil(stackBottom(stack) - top)));
      };
      measure();
      if (typeof ResizeObserver === 'undefined') return undefined;
      const observer = new ResizeObserver(measure);
      for (const element of [stack, stack.parentElement, room.parentElement])
        if (element !== null) observer.observe(element);
      return () => observer.disconnect();
    }
  );
  return (
    <div
      ref={setSpacer}
      class={styles['reserve']}
      aria-hidden="true"
      style={{ height: `${String(height())}px` }}
      {...dataAttrs({ component: 'ToastStackReserve' })}
    />
  );
}

function alertsKey(nodes: readonly unknown[]): string {
  return nodes
    .map((node) => (node instanceof Node ? (node.textContent ?? '') : ''))
    .join('\n');
}

/**
 * `ToastStack` -- the one place a temporary alert shows: floating cards
 * over the screen, outside the page's flow, so the page (a game board above
 * all) never moves or resizes when an alert comes or goes. Stacks with the same
 * anchor (the top, the bottom, over a dialog) share one host, so two alerts
 * at once follow each other and never lie over each other. Each alert keeps
 * its own words, tone and way forward (a `Notice`'s action, an
 * `ErrorState`'s retry); the stack's close puts the alerts away until one
 * changes; an alert that dismisses itself (a `Notice` with `onDismiss`)
 * takes the stack's close away, so one alert never shows two. Above every
 * dialog's scrim. An outcome that ends a phase (a game
 * over) is a dialog instead; a control's own result stays on the control.
 *
 * @example
 * ```tsx
 * <ToastStack>
 *   <Show when={hostAway()}><Notice tone="info">…</Notice></Show>
 * </ToastStack>
 * ```
 */
export function ToastStack(props: ToastStackProps): JSX.Element {
  const nested = useContext(InStack);
  const ownDismissal = createAlertDismissalClaims();
  return (
    <Show when={!nested} fallback={props.children}>
      <InStack value={true}>
        <AlertDismissalContext value={ownDismissal}>
          <StackBody {...props} ownDismissal={ownDismissal} />
        </AlertDismissalContext>
      </InStack>
    </Show>
  );
}

const InStack = createContext(false);

export function useInToastStack(): boolean {
  return useContext(InStack);
}

type AlertDismissalClaims = {
  readonly claimed: Accessor<boolean>;
  readonly claim: (onDismiss?: () => void) => () => void;
  readonly dismissAll: () => void;
};

function createAlertDismissalClaims(): AlertDismissalClaims {
  const [count, setCount] = createSignal(0);
  const handlers = new Set<() => void>();
  return {
    claimed: () => count() > 0,
    claim: (onDismiss) => {
      setCount((current) => current + 1);
      if (onDismiss !== undefined) handlers.add(onDismiss);
      return () => {
        setCount((current) => current - 1);
        if (onDismiss !== undefined) handlers.delete(onDismiss);
      };
    },
    dismissAll: () => {
      for (const handler of [...handlers]) handler();
    },
  };
}

const AlertDismissalContext = createContext<AlertDismissalClaims | null>(null);

export function useClaimAlertDismissal(
  hasOwnDismissal: Accessor<boolean>,
  onDismiss?: () => void
): void {
  const claims = useContext(AlertDismissalContext);
  createEffect(hasOwnDismissal, (own) =>
    own ? claims?.claim(onDismiss) : undefined
  );
}

function useToastSwipe(
  props: ToastStackProps & { readonly ownDismissal: AlertDismissalClaims },
  dismissFallback: () => void
) {
  return useSwipeDismiss({
    directions: () =>
      props.placement === 'top'
        ? ['up', 'left', 'right']
        : ['down', 'left', 'right'],
    enabled: () => props.persistent !== true,
    fadeElement: true,
    config: { fallbackSpanPx: 160, minDismissPx: 56 },
    onDismiss: () => {
      if (props.ownDismissal.claimed()) props.ownDismissal.dismissAll();
      else dismissFallback();
    },
  });
}

function createHeldPlace(mounted: Accessor<boolean>) {
  const [stack, setStack] = createSignal<HTMLElement>();
  const placed = createMemo(() => {
    const standing = mounted();
    if (standing) onCleanup(() => holdPlace(untrack(stack)));
    return standing;
  });
  return {
    mounted: placed,
    stack,
    ref: (element: HTMLElement): void => {
      setStack(element);
    },
  };
}

function createHeldAlerts(alerts: () => JSX.Element) {
  const resolved = children(() => alerts());
  const nodes = createMemo(() =>
    resolved.toArray().filter((node) => node !== null && node !== undefined)
  );
  const held = createMemo((prev: readonly unknown[] | undefined) =>
    nodes().length > 0 ? nodes() : (prev ?? [])
  );
  const key = createMemo(() => alertsKey(nodes()));
  return { nodes, held, key };
}

function StackBody(
  props: ToastStackProps & { readonly ownDismissal: AlertDismissalClaims }
): JSX.Element {
  const alerts = createHeldAlerts(() => props.children);
  const { nodes, held, key } = alerts;
  const [dismissed, setDismissed] = createSignal<string | null>(null);
  createEffect(key, (now) => {
    if (now !== untrack(dismissed)) setDismissed(null);
  });
  const shown = (): boolean => nodes().length > 0 && dismissed() !== key();
  const presence = createPresence(shown);
  const containedPortalHost = useContainedPortalHost();
  const dockedPill = useAppFrameDockedPill();
  const swipe = useToastSwipe(props, () => setDismissed(key()));
  const place = createHeldPlace(presence.mounted);
  return (
    <Show when={place.mounted()}>
      <ToastReserve when={props.reserve === true} stack={place.stack} />
      <Portal
        mount={toastHost(props.placement ?? 'bottom', containedPortalHost())}
      >
        <div
          class={styles['stack']}
          role="region"
          aria-label={t`Alerts`}
          aria-live="polite"
          data-placement={props.placement ?? 'bottom'}
          data-docked-pill={dockedPill() ? '' : undefined}
          {...dataAttrs({ component: 'ToastStack', ...props.dataSet })}
          ref={(element) => {
            presence.ref(element);
            place.ref(element);
          }}
          data-ending-style={endingStyleAttr(presence.ending())}
          inert={presence.ending()}
        >
          <div
            ref={swipe.ref}
            class={styles['item']}
            style={swipe.style()}
            {...swipe.attrs()}
          >
            {held()}
            <Show
              when={props.persistent !== true && !props.ownDismissal.claimed()}
            >
              <span class={styles['close']}>
                <CloseIconButton
                  onClick={() => setDismissed(key())}
                  dataSet={{ testid: 'toast-dismiss' }}
                />
              </span>
            </Show>
          </div>
        </div>
      </Portal>
    </Show>
  );
}
