import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { For, onSettled } from 'solid-js';
import {
  bindWordPointers,
  type Contact,
} from '../word-tile-board/word-tile-navigation';
import styles from './tile-rack.module.css';

export type TileRackTile = {
  readonly id: string;
  readonly letter: string;
  readonly points: number;
  readonly selected: boolean;
  readonly placed: boolean;
  readonly label: string;
  readonly enabled: boolean;
};

export type TileRackProps = {
  readonly label: string;
  readonly testId: string;
  readonly tiles: readonly TileRackTile[];
  /** Defaults to `${testId}-${id}`. */
  readonly placement?: RackPlacement | undefined;
  readonly tileTestId?: ((id: string) => string) | undefined;
  readonly onActivate: (id: string) => void;
};

/**
 * A player's own rack of tiles: one button per tile with its letter and
 * value. A selected tile is raised and a placed one shown as an empty slot
 * (both also said in its label). Tiles stay mounted as the rack is
 * reordered, so focus survives.
 */
export function TileRack(props: TileRackProps): JSX.Element {
  let rack: HTMLDivElement | undefined;
  onSettled(() =>
    rack ? bindRackDrag(rack, () => props.placement) : undefined
  );
  return (
    <div class={styles['frame']}>
      <div
        ref={rack}
        data-drag-enabled={String(props.placement !== undefined)}
        class={styles['rack']}
        role="group"
        aria-label={props.label}
        data-testid={props.testId}
        {...dataAttrs({ component: 'TileRack' })}
      >
        <For each={props.tiles} keyed={(tile) => tile.id}>
          {(tile) => (
            <SdkButton
              type="button"
              class={styles['tile']}
              data-testid={
                props.tileTestId?.(tile().id) ?? `${props.testId}-${tile().id}`
              }
              data-rack-tile={tile().id}
              data-selected={String(tile().selected)}
              data-placed={String(tile().placed)}
              aria-pressed={tile().selected ? 'true' : 'false'}
              aria-label={tile().label}
              aria-disabled={tile().enabled ? 'false' : 'true'}
              onClick={() => {
                if (tile().enabled) props.onActivate(tile().id);
              }}
            >
              <span class={styles['letter']} aria-hidden="true">
                {tile().placed ? '' : tile().letter}
              </span>{' '}
              <span class={styles['points']} aria-hidden="true">
                {tile().placed ? '' : tile().points}
              </span>
            </SdkButton>
          )}
        </For>
      </div>
    </div>
  );
}

type RackPlacement = {
  readonly boardId: string;
  readonly place: (tile: string, square: string) => void;
};

type Contacts = ReadonlyMap<number, Contact>;

function rackTileAt(event: PointerEvent): HTMLElement | undefined {
  if (!(event.target instanceof Element)) return undefined;
  return event.target.closest<HTMLElement>('[data-rack-tile]') ?? undefined;
}

function dropCellAt(
  doc: Document,
  binding: RackPlacement,
  p: Contact
): HTMLElement | undefined {
  const hit = doc
    .elementFromPoint(p.x, p.y)
    ?.closest<HTMLElement>('[data-cell]');
  if (
    hit?.closest('[data-drop-board]')?.getAttribute('data-drop-board') ===
      binding.boardId &&
    hit.dataset['state'] === 'empty' &&
    hit.getAttribute('aria-disabled') === 'false'
  )
    return hit;
  return undefined;
}

function liftFace(doc: Document, rack: HTMLElement, tile: HTMLElement) {
  const face = doc.createElement('span');
  face.className = styles['floating'] ?? '';
  face.setAttribute('aria-hidden', 'true');
  face.append(...Array.from(tile.children, (part) => part.cloneNode(true)));
  face.popover = 'manual';
  rack.append(face);
  face.showPopover();
  tile.setAttribute('data-lifted', 'true');
  return face;
}

type RackDrag = {
  readonly doc: Document;
  readonly rack: HTMLElement;
  readonly tile: HTMLElement;
  readonly id: string;
  readonly binding: RackPlacement;
  readonly pointerId: number;
  readonly placement: () => RackPlacement | undefined;
};

function dragRackTile({
  doc,
  rack,
  tile,
  id,
  binding,
  pointerId,
  placement,
}: RackDrag) {
  let face: HTMLElement | undefined;
  let target: HTMLElement | undefined;
  const find = (p: Contact) => dropCellAt(doc, binding, p);
  const clear = () => {
    target?.removeAttribute('data-drop-target');
    tile.removeAttribute('data-lifted');
    face?.remove();
  };
  const move = (_previous: Contacts, current: Contacts) => {
    const p = current.get(pointerId);
    if (!p) return;
    const floating = face ?? liftFace(doc, rack, tile);
    face = floating;
    floating.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
    const next = find(p);
    if (target !== next) {
      target?.removeAttribute('data-drop-target');
      next?.setAttribute('data-drop-target', 'true');
      target = next;
    }
  };
  const release = (p: Contact) => {
    const square = find(p)?.dataset['cell'];
    clear();
    if (
      square &&
      tile.isConnected &&
      tile.getAttribute('aria-disabled') === 'false'
    )
      placement()?.place(id, square);
  };
  return { allowPinch: false, move, release, cancel: clear };
}

function startRackDrag(
  doc: Document,
  rack: HTMLElement,
  placement: () => RackPlacement | undefined,
  event: PointerEvent
) {
  const tile = rackTileAt(event);
  const binding = placement();
  if (!tile || !binding || tile.getAttribute('aria-disabled') === 'true')
    return undefined;
  const id = tile.dataset['rackTile'];
  if (!id) return undefined;
  return dragRackTile({
    doc,
    rack,
    tile,
    id,
    binding,
    pointerId: event.pointerId,
    placement,
  });
}

function bindRackDrag(
  rack: HTMLElement,
  placement: () => RackPlacement | undefined
) {
  const doc = rack.ownerDocument;
  return bindWordPointers(rack, (event) =>
    startRackDrag(doc, rack, placement, event)
  );
}
