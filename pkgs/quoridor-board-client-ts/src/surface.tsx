import type { JSX } from '@solidjs/web';
import { createEffect, createSignal } from 'solid-js';
import { type BoardMove, paintMove } from './board-move';
import { BoardContacts, type BoardInput } from './contacts';
import './board.css';

export type { BoardMove } from './board-move';

type SurfaceProps = BoardInput & {
  readonly children: JSX.Element;
  readonly revision: string;
  readonly transition: BoardMove | null;
  readonly syncKey: number;
};

function bindContacts(
  board: HTMLElement,
  contacts: BoardContacts,
  options: AddEventListenerOptions
) {
  board.addEventListener('pointerdown', (e) => contacts.down(e), options);
  board.addEventListener('pointermove', (e) => contacts.move(e), options);
  board.addEventListener('pointerup', (e) => contacts.up(e), options);
  board.addEventListener(
    'lostpointercapture',
    (e) => contacts.lost(e),
    options
  );
  board.addEventListener('pointercancel', () => contacts.cancel(), options);
  board.ownerDocument.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape') contacts.cancel();
    },
    options
  );
  board.addEventListener(
    'touchend',
    (event) => {
      if (contacts.suppressClick && event.cancelable) event.preventDefault();
    },
    { ...options, passive: false }
  );
  board.addEventListener(
    'click',
    (e) => {
      if (e.detail && contacts.suppressClick) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    },
    options
  );
  board.ownerDocument.addEventListener(
    'pointerdown',
    (event) => {
      if (event.target instanceof Node && !board.contains(event.target))
        contacts.cancel();
    },
    options
  );
  board.ownerDocument.defaultView?.addEventListener(
    'blur',
    () => contacts.cancel(),
    { ...options, capture: false }
  );
  board.ownerDocument.addEventListener(
    'visibilitychange',
    () => contacts.cancel(),
    options
  );
}

function connect(board: HTMLElement, props: SurfaceProps) {
  const contacts = new BoardContacts(board, props);
  const scope = new AbortController();
  const options = { signal: scope.signal, capture: true };
  bindContacts(board, contacts, options);
  const observer =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          contacts.cancel();
        });
  observer?.observe(board);
  return {
    cancel: () => contacts.cancel(),
    dispose() {
      scope.abort();
      contacts.cancel();
      observer?.disconnect();
    },
  };
}

export function QuoridorSurface(props: SurfaceProps): JSX.Element {
  const [host, setHost] = createSignal<HTMLDivElement>();
  let controls: ReturnType<typeof connect> | undefined;
  createEffect(host, (element) => {
    const board = element?.querySelector<HTMLElement>(
      '[data-board-theme="quoridor"]'
    );
    if (!element || !board) return;
    controls = connect(board, props);
    return () => controls?.dispose();
  });
  createEffect(
    () => [
      props.revision,
      props.syncKey,
      props.interactive,
      props.tool,
      props.direct,
    ],
    () => controls?.cancel()
  );
  createEffect(
    () => [host(), props.transition] as const,
    ([element, move]) =>
      element && move ? paintMove(element, move) : undefined
  );
  return (
    <div
      data-component="QuoridorSurface"
      data-quoridor-surface=""
      ref={setHost}
    >
      {props.children}
    </div>
  );
}
