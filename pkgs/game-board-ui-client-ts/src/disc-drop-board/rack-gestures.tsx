import type { JSX } from '@solidjs/web';
import { createEffect, createSignal } from 'solid-js';
import styles from './disc-drop-board.module.css';
import type { DiscDropBoardProps } from './index';

type RackViewportProps = {
  board: DiscDropBoardProps;
  enabled: boolean;
  preview: (column: number | null) => void;
  commit: (column: number) => void;
  children: JSX.Element;
};

function rackColumnAt(frame: HTMLElement, event: PointerEvent) {
  const node = frame.ownerDocument
    .elementFromPoint(event.clientX, event.clientY)
    ?.closest<HTMLElement>('[data-column]');
  return node && frame.contains(node) ? Number(node.dataset['column']) : null;
}

function verticalSwipe(start: PointerEvent, event: PointerEvent) {
  const dy = Math.abs(event.clientY - start.clientY);
  return dy > 12 && dy > 2 * Math.abs(event.clientX - start.clientX);
}

function startAim(
  frame: HTMLElement,
  props: RackViewportProps,
  start: PointerEvent
) {
  const column = rackColumnAt(frame, start);
  if (column === null) return;
  const cells = props.board.cells;
  const abort = new AbortController();
  const options = { signal: abort.signal };
  const cancel = () => {
    abort.abort();
    delete frame.dataset['aiming'];
    props.preview(null);
  };
  frame.dataset['aiming'] = 'true';
  props.preview(column);
  const target =
    start.target instanceof Element
      ? start.target.closest('[data-column]')
      : null;
  (target ?? frame).setPointerCapture(start.pointerId);
  frame.addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerId !== start.pointerId) return;
      if (verticalSwipe(start, event)) {
        cancel();
        return;
      }
      props.preview(rackColumnAt(frame, event) ?? -1);
    },
    options
  );
  frame.addEventListener(
    'pointerup',
    (event) => {
      if (event.pointerId !== start.pointerId) return;
      cancel();
      if (
        cells !== props.board.cells ||
        !props.enabled ||
        verticalSwipe(start, event)
      )
        return;
      const final = rackColumnAt(frame, event);
      if (final === null) return;
      if (event.pointerType === 'mouse') props.preview(final);
      props.commit(final);
    },
    options
  );
  bindCancellation(frame, cancel, options);
  return cancel;
}

function bindCancellation(
  frame: HTMLElement,
  cancel: () => void,
  options: AddEventListenerOptions
) {
  const win = frame.ownerDocument.defaultView;
  frame.addEventListener('pointercancel', cancel, options);
  frame.addEventListener('lostpointercapture', cancel, options);
  win?.addEventListener('blur', cancel, options);
  win?.addEventListener('pointerdown', cancel, { ...options, capture: true });
  win?.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape' || event.composedPath().includes(frame))
        cancel();
    },
    options
  );
}

function bindRack(frame: HTMLElement, props: RackViewportProps) {
  const abort = new AbortController();
  const { signal } = abort;
  let cancel: (() => void) | undefined;
  frame.addEventListener(
    'pointerdown',
    (event) => {
      if (!event.isTrusted || !event.isPrimary || event.button !== 0) return;
      cancel = startAim(frame, props, event);
    },
    { signal }
  );
  frame.addEventListener(
    'click',
    (event) => {
      if (event.isTrusted && event.detail > 0) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    { signal, capture: true }
  );
  return () => {
    cancel?.();
    abort.abort();
  };
}

export function RackViewport(props: RackViewportProps): JSX.Element {
  const [frame, setFrame] = createSignal<HTMLDivElement>();
  createEffect(
    () => (props.enabled ? frame() : undefined),
    (element) => (element ? bindRack(element, props) : undefined)
  );
  return (
    <div
      ref={setFrame}
      data-gestures={props.enabled ? 'true' : undefined}
      class={styles['viewport']}
    >
      {props.children}
    </div>
  );
}
