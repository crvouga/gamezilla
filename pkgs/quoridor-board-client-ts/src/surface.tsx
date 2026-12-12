import type { JSX } from '@solidjs/web';
import { type Accessor, createEffect, createSignal } from 'solid-js';
import { BoardCamera } from './board-camera';
import { type BoardMove, paintMove } from './board-move';
import { BoardContacts, type BoardInput } from './contacts';
import './board.css';

export type { BoardMove } from './board-move';

export type BoardZoom = {
  readonly zoomed: Accessor<boolean>;
  readonly toggle: (cell: string) => void;
  readonly attach: (toggle: (cell: string) => void) => () => void;
  readonly report: (zoomed: boolean) => void;
};

export function createBoardZoom(): BoardZoom {
  const [zoomed, report] = createSignal(false);
  let press: ((cell: string) => void) | undefined;
  return {
    zoomed,
    report,
    toggle: (cell) => press?.(cell),
    attach(handler) {
      press = handler;
      return () => {
        if (press === handler) press = undefined;
      };
    },
  };
}

type SurfaceProps = BoardInput & {
  readonly children: JSX.Element;
  readonly zoom: BoardZoom;
  readonly revision: string;
  readonly transition: BoardMove | null;
  readonly syncKey: number;
  readonly onMagnify: () => void;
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

type BoardSession = {
  readonly camera: BoardCamera;
  readonly contacts: BoardContacts;
};

function bindWheel(
  board: HTMLElement,
  { camera, contacts }: BoardSession,
  options: AddEventListenerOptions
) {
  board.addEventListener(
    'wheel',
    (e) => {
      if (
        e.metaKey ||
        e.deltaY === 0 ||
        (camera.scale === 1 && e.deltaY > 0 && !e.ctrlKey)
      )
        return;
      e.preventDefault();
      contacts.cancel();
      const at = { x: e.clientX, y: e.clientY };
      const unit =
        e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? board.offsetHeight : 1;
      camera.move(at, at, Math.exp((-e.deltaY * unit) / 240));
    },
    { ...options, passive: false }
  );
}

function bindFitKeys(
  host: HTMLElement,
  { camera, contacts }: BoardSession,
  options: AddEventListenerOptions
) {
  host.addEventListener(
    'keydown',
    (e) => {
      if (
        e.key === 'Escape' ||
        e.key.startsWith('Arrow') ||
        e.key === 'Home' ||
        e.key === 'End'
      ) {
        contacts.cancel();
        camera.fit();
      }
    },
    options
  );
}

function connect(
  host: HTMLElement,
  board: HTMLElement,
  props: SurfaceProps,
  onZoom: (zoomed: boolean) => void
) {
  const camera = new BoardCamera(host, board, onZoom);
  const contacts = new BoardContacts(camera, props);
  const scope = new AbortController();
  const options = { signal: scope.signal, capture: true };
  bindContacts(board, contacts, options);
  const session = { camera, contacts };
  bindWheel(board, session, options);
  bindFitKeys(host, session, options);
  const detach = props.zoom.attach((cell) => {
    props.onMagnify();
    contacts.cancel();
    if (camera.scale > 1) camera.fit();
    else {
      const box = board
        .querySelector(`[data-cell="${cell}"]`)
        ?.getBoundingClientRect();
      if (box)
        camera.move(
          { x: box.left + box.width / 2, y: box.top + box.height / 2 },
          camera.center(),
          2
        );
    }
  });
  camera.resize();
  const observer =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          contacts.cancel();
          camera.resize();
        });
  observer?.observe(board);
  return {
    cancel: () => contacts.cancel(),
    dispose() {
      scope.abort();
      detach();
      contacts.cancel();
      observer?.disconnect();
    },
  };
}

/** Owns only the playable grid and its fitted viewing window. */
export function QuoridorSurface(props: SurfaceProps): JSX.Element {
  const [host, setHost] = createSignal<HTMLDivElement>();
  let controls: ReturnType<typeof connect> | undefined;
  createEffect(host, (element) => {
    const board = element?.querySelector<HTMLElement>(
      '[data-board-theme="quoridor"]'
    );
    if (!element || !board) return;
    controls = connect(element, board, props, props.zoom.report);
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
