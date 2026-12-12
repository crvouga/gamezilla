import paint from '@pkgs/game-ui-client-ts/game-tile/game-tile.module.css';
import {
  type UiCuePort,
  useUiCue,
} from '@pkgs/ui-root-client-ts/theme-context';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { For, onSettled, Show } from 'solid-js';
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
  readonly showPoints?: boolean | undefined;
  readonly onActivate: (id: string) => void;
};

/**
 * A player's own rack of tiles: one button per tile with its letter and
 * value. A selected tile is raised and a placed one shown as an empty slot
 * (both also said in its label). Tiles stay mounted as the rack is
 * reordered, so focus survives.
 */
export function TileRack(props: TileRackProps): JSX.Element {
  const cue = useUiCue();
  let rack: HTMLDivElement | undefined;
  onSettled(() =>
    rack ? bindRackDrag(rack, () => props.placement, cue) : undefined
  );
  return (
    <div class={styles['frame']}>
      <div
        ref={rack}
        data-drag-enabled={String(props.placement !== undefined)}
        class={`${styles['rack']} ${paint['wordSurface']}`}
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
                if (!tile().enabled) return;
                cue(tile().selected ? 'cancel' : 'choose');
                props.onActivate(tile().id);
              }}
            >
              <span class={styles['letter']} aria-hidden="true">
                {tile().placed ? '' : tile().letter}
              </span>{' '}
              <Show when={props.showPoints !== false}>
                <span class={styles['points']} aria-hidden="true">
                  {tile().placed ? '' : tile().points}
                </span>
              </Show>
            </SdkButton>
          )}
        </For>
      </div>
    </div>
  );
}

type RackPlacement = {
  readonly boardId: string;
  readonly swap?: (tile: string, other: string) => void;
  readonly place: (tile: string, square: string) => void;
};

type RackInteraction = NonNullable<
  ReturnType<Parameters<typeof bindWordPointers>[1]>
>;

function bindRackDrag(
  rack: HTMLElement,
  placement: () => RackPlacement | undefined,
  cue: UiCuePort
) {
  return bindWordPointers(rack, (event) =>
    startRackDrag(rack, event, placement, cue)
  );
}

function rackTileAt(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  return target.closest<HTMLElement>('[data-rack-tile]');
}

function createRackFace(doc: Document, rack: HTMLElement, tile: HTMLElement) {
  let face: HTMLElement | undefined;
  return {
    follow(p: Contact): void {
      face ??= mountRackFace(doc, rack, tile);
      face.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
    },
    remove(): void {
      face?.remove();
    },
  };
}

function mountRackFace(
  doc: Document,
  rack: HTMLElement,
  tile: HTMLElement
): HTMLElement {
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

function dropTarget(
  rack: HTMLElement,
  tile: HTMLElement,
  binding: RackPlacement,
  p: Contact
): HTMLElement | undefined {
  const element = rack.ownerDocument.elementFromPoint(p.x, p.y);
  const other = rackTileAt(element);
  if (
    binding.swap &&
    other &&
    other !== tile &&
    rack.contains(other) &&
    other.getAttribute('aria-disabled') === 'false'
  )
    return other;
  const hit = element?.closest<HTMLElement>('[data-cell]');
  if (
    hit?.closest('[data-drop-board]')?.getAttribute('data-drop-board') ===
      binding.boardId &&
    hit.dataset['state'] === 'empty' &&
    hit.getAttribute('aria-disabled') === 'false'
  )
    return hit;
  return undefined;
}

function startRackDrag(
  rack: HTMLElement,
  event: PointerEvent,
  placement: () => RackPlacement | undefined,
  cue: UiCuePort
): RackInteraction | undefined {
  const doc = rack.ownerDocument;
  const tile = rackTileAt(event.target);
  const binding = placement();
  if (!tile || !binding || tile.getAttribute('aria-disabled') === 'true')
    return undefined;
  const id = tile.dataset['rackTile'];
  if (!id) return undefined;
  const face = createRackFace(doc, rack, tile);
  let target: HTMLElement | undefined;
  const clear = () => {
    target?.removeAttribute('data-drop-target');
    tile.removeAttribute('data-lifted');
    face.remove();
  };
  return {
    allowPinch: false,
    move(_previous, current) {
      const p = current.get(event.pointerId);
      if (!p) return;
      const next = dropTarget(rack, tile, binding, p);
      face.follow(p);
      if (target !== next) {
        target?.removeAttribute('data-drop-target');
        next?.setAttribute('data-drop-target', 'true');
        target = next;
      }
    },
    release(p) {
      const current = placement();
      const hit =
        current &&
        current.boardId === binding.boardId &&
        tile.isConnected &&
        tile.getAttribute('aria-disabled') === 'false'
          ? dropTarget(rack, tile, current, p)
          : undefined;
      clear();
      const square = hit?.dataset['cell'];
      const other = hit?.dataset['rackTile'];
      if (square && current) {
        cue('pick');
        current.place(id, square);
      } else if (other && current?.swap) {
        cue('choose');
        current.swap(id, other);
      } else cue('cancel');
    },
    cancel: clear,
  };
}
