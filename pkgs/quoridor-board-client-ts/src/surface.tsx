import type { JSX } from '@solidjs/web';
import { createEffect, createSignal } from 'solid-js';
import { BoardCamera } from './board-camera';
import { type BoardMove, paintMove } from './board-move';
import { BoardContacts, type BoardInput } from './contacts';
import './board.css';
import './material.css';

export type { BoardMove } from './board-move';

type SurfaceProps = BoardInput & {
  readonly children: JSX.Element;
  readonly zoomLabel: string;
  readonly fitLabel: string;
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

function wheelUnit(e: WheelEvent, board: HTMLElement): number {
  if (e.deltaMode === 1) return 16;
  if (e.deltaMode === 2) return board.offsetHeight;
  return 1;
}

/** The camera and pointer contacts that the surface's listeners drive. */
type BoardSession = {
  readonly camera: BoardCamera;
  readonly contacts: BoardContacts;
};

function bindWheel(
  board: HTMLElement,
  session: BoardSession,
  options: AddEventListenerOptions
) {
  const { camera, contacts } = session;
  board.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && !e.metaKey && camera.scale === 1) return;
      e.preventDefault();
      contacts.cancel();
      const at = { x: e.clientX, y: e.clientY };
      const unit = wheelUnit(e, board);
      if (e.ctrlKey || e.metaKey)
        camera.move(at, at, Math.exp((-e.deltaY * unit) / 240));
      else
        camera.move(
          at,
          { x: at.x - e.deltaX * unit, y: at.y - e.deltaY * unit },
          1
        );
    },
    { ...options, passive: false }
  );
}

function bindFitKeys(
  host: HTMLElement,
  session: BoardSession,
  options: AddEventListenerOptions
) {
  const { camera, contacts } = session;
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

function bindZoomControl(
  host: HTMLElement,
  session: BoardSession,
  onMagnify: () => void,
  options: AddEventListenerOptions
) {
  const { camera, contacts } = session;
  const zoom = host.querySelector<HTMLButtonElement>('[data-zoom-control]');
  zoom?.addEventListener(
    'click',
    () => {
      onMagnify();
      contacts.cancel();
      if (camera.scale > 1) camera.fit();
      else camera.move(camera.center(), camera.center(), 2);
    },
    options
  );
}

function observeBoard(
  board: HTMLElement,
  session: BoardSession
): ResizeObserver | null {
  const { camera, contacts } = session;
  const observer =
    typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(() => {
          contacts.cancel();
          camera.resize();
        });
  observer?.observe(board);
  return observer;
}

function connect(
  host: HTMLElement,
  board: HTMLElement,
  props: SurfaceProps,
  onZoom: (zoomed: boolean) => void
) {
  const camera = new BoardCamera(host, board, onZoom);
  const contacts = new BoardContacts(camera, props);
  const session: BoardSession = { camera, contacts };
  const scope = new AbortController();
  const options = { signal: scope.signal, capture: true };
  bindContacts(board, contacts, options);
  bindWheel(board, session, options);
  bindFitKeys(host, session, options);
  bindZoomControl(host, session, props.onMagnify, options);
  camera.resize();
  const observer = observeBoard(board, session);
  return {
    cancel: () => contacts.cancel(),
    dispose() {
      scope.abort();
      contacts.cancel();
      observer?.disconnect();
    },
  };
}

/** Owns only the playable grid and its fitted viewing window. */
export function QuoridorSurface(props: SurfaceProps): JSX.Element {
  const [host, setHost] = createSignal<HTMLDivElement>();
  const [zoomed, setZoomed] = createSignal(false);
  let controls: ReturnType<typeof connect> | undefined;
  createEffect(host, (element) => {
    const board = element?.querySelector<HTMLElement>(
      '[data-board-theme="quoridor"]'
    );
    if (!element || !board) return;
    controls = connect(element, board, props, setZoomed);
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
      <button
        type="button"
        data-zoom-control=""
        aria-label={zoomed() ? props.fitLabel : props.zoomLabel}
        title={zoomed() ? props.fitLabel : props.zoomLabel}
      >
        <span data-zoom-in="" aria-hidden="true">
          ＋
        </span>
        <span data-zoom-out="" aria-hidden="true">
          ↙
        </span>
      </button>
    </div>
  );
}
