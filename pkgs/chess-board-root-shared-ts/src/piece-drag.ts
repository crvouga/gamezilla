export const TOUCH_ZOOM = 1.8;
export const TOUCH_BASE_ANCHOR = 0.88;

export type DragGeometry = {
  readonly cellPx: number;
  readonly zoom: number;
  readonly anchorY: number;
};

export function dragGeometry(cellPx: number, touch: boolean): DragGeometry {
  return touch
    ? { cellPx, zoom: TOUCH_ZOOM, anchorY: TOUCH_BASE_ANCHOR }
    : { cellPx, zoom: 1, anchorY: 0.5 };
}

export function avatarTransform(x: number, y: number, g: DragGeometry): string {
  const side = g.cellPx * g.zoom;
  return `translate(${x - side / 2}px, ${y - side * g.anchorY}px)`;
}

export function handoverTransform(
  x: number,
  y: number,
  g: DragGeometry
): string {
  const side = g.cellPx * g.zoom;
  const cx = x;
  const cy = y - side * g.anchorY + side / 2;
  const translate = `translate(${cx - g.cellPx / 2}px, ${cy - g.cellPx / 2}px)`;
  return g.zoom === 1 ? translate : `${translate} scale(${g.zoom})`;
}

export type PieceDragClasses = {
  readonly piece: string;
  readonly avatar: string;
  readonly avatarTouch: string;
  readonly lifted: string;
};

export type PieceDragBegin = {
  readonly element: HTMLElement;
  readonly clientX: number;
  readonly clientY: number;
  readonly cellPx: number;
  readonly touch: boolean;
};

export type PieceDrag = {
  readonly begin: (args: PieceDragBegin) => void;
  readonly move: (clientX: number, clientY: number) => void;
  readonly end: (origin: {
    readonly left: number;
    readonly top: number;
  }) => HTMLElement | null;
  readonly element: () => HTMLElement | null;
  readonly dispose: () => void;
};

function createAvatar(doc: Document, classes: PieceDragClasses): HTMLElement {
  const avatar = doc.createElement('div');
  avatar.className = `${classes.piece} ${classes.avatar}`;
  avatar.setAttribute('aria-hidden', 'true');
  avatar.dataset['dragAvatar'] = '';
  if ('showPopover' in avatar) avatar.setAttribute('popover', 'manual');
  doc.body.append(avatar);
  return avatar;
}

function togglePopover(avatar: HTMLElement, open: boolean): void {
  if (!avatar.hasAttribute('popover') || !avatar.isConnected) return;
  if (open) avatar.showPopover();
  else avatar.hidePopover();
}

function showAvatar(avatar: HTMLElement): void {
  avatar.style.display = 'block';
  togglePopover(avatar, true);
}

function hideAvatar(avatar: HTMLElement): void {
  togglePopover(avatar, false);
  avatar.style.display = 'none';
}

export function createPieceDrag(classes: PieceDragClasses): PieceDrag {
  let avatar: HTMLElement | null = null;
  let element: HTMLElement | null = null;
  let geometry: DragGeometry | null = null;
  let x = 0;
  let y = 0;

  const write = (): void => {
    if (avatar === null || geometry === null) return;
    avatar.style.transform = avatarTransform(x, y, geometry);
  };

  return {
    begin(args) {
      avatar ??= createAvatar(args.element.ownerDocument, classes);
      element = args.element;
      geometry = dragGeometry(args.cellPx, args.touch);
      x = args.clientX;
      y = args.clientY;
      if (avatar.dataset['piece'] !== args.element.dataset['piece']) {
        avatar.style.backgroundImage = args.element.style.backgroundImage;
      }
      avatar.dataset['piece'] = args.element.dataset['piece'] ?? '';
      avatar.classList.toggle(classes.avatarTouch, args.touch);
      const side = `${geometry.cellPx * geometry.zoom}px`;
      avatar.style.width = side;
      avatar.style.height = side;
      write();
      showAvatar(avatar);
      args.element.classList.add(classes.lifted);
    },
    move(clientX, clientY) {
      if (element === null) return;
      x = clientX;
      y = clientY;
      write();
    },
    end(origin) {
      const released = element;
      const g = geometry;
      element = null;
      geometry = null;
      if (avatar !== null) hideAvatar(avatar);
      if (released === null || g === null) return released;
      released.style.transform = handoverTransform(
        x - origin.left,
        y - origin.top,
        g
      );
      released.classList.remove(classes.lifted);
      return released;
    },
    element: () => element,
    dispose() {
      avatar?.remove();
      avatar = null;
      element = null;
      geometry = null;
    },
  };
}

export type HoverSquare = {
  readonly show: (col: number, row: number) => void;
  readonly hide: () => void;
  readonly setTouch: (touch: boolean) => void;
};

export function createHoverSquare(
  element: () => HTMLElement | undefined,
  touchClass: string,
  isTarget?: (column: number, row: number) => boolean
): HoverSquare {
  let shown = -1;
  return {
    show(col, row) {
      const node = element();
      const cell = row * 8 + col;
      if (node === undefined || cell === shown) return;
      if (shown < 0) node.style.visibility = 'visible';
      shown = cell;
      if (isTarget) node.toggleAttribute('data-legal-drop', isTarget(col, row));
      node.style.transform = `translate(${col * 100}%, ${row * 100}%)`;
    },
    hide() {
      const node = element();
      if (node === undefined || shown < 0) return;
      shown = -1;
      node.removeAttribute('data-legal-drop');
      node.style.visibility = 'hidden';
    },
    setTouch(touch) {
      element()?.classList.toggle(touchClass, touch);
    },
  };
}
