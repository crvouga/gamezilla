import { observeBeforePaint } from '@pkgs/ui-root-client-ts/observe-element-resize';
import { BREAKPOINT_MIN_TABLET } from '@pkgs/ui-root-shared-ts/breakpoints';
import { spacing } from '@pkgs/ui-root-shared-ts/scale';
import { maxWidth } from '@pkgs/ui-root-shared-ts/sizes';
import { type Accessor, createEffect, createSignal } from 'solid-js';
import {
  ancestorsOf,
  followingSiblingsOf,
  previousSiblingsOf,
} from './dom-chain';
import { createRoomFitRead } from './room-fit';

const SETTLE_TRIES = 8;

type Fit = {
  readonly square: number | undefined;
  readonly room: number | undefined;
  readonly narrowed: boolean;
};

const UNFITTED: Fit = { square: undefined, room: undefined, narrowed: false };

type StageParts = {
  readonly stage: HTMLElement;
  readonly box: HTMLElement;
  readonly content: HTMLElement | undefined;
  readonly surface: HTMLElement | undefined;
  readonly view: Window;
  readonly square: boolean;
};

function contentTop(stage: HTMLElement): number {
  let top = stage.getBoundingClientRect().top;
  for (const parent of ancestorsOf(stage)) top += parent.scrollTop;
  return top;
}

function belowStage(stage: HTMLElement, rect: DOMRect): number {
  const cell = stage.parentElement;
  const layout = cell?.parentElement;
  if (!cell || !layout) return 0;
  const gap = Number.parseFloat(getComputedStyle(layout).rowGap) || 0;
  let below = 0;
  for (const row of followingSiblingsOf(cell)) {
    const box = row.getBoundingClientRect();
    const under =
      box.top >= rect.bottom - 1 &&
      box.left < rect.right &&
      box.right > rect.left;
    if (box.height > 0 && under) below += box.height + gap;
  }
  return below;
}

function layoutTargets(stage: HTMLElement): ReadonlySet<Element> {
  const targets = new Set<Element>();
  for (const node of [stage, ...ancestorsOf(stage)]) {
    targets.add(node);
    for (const sibling of previousSiblingsOf(node)) targets.add(sibling);
  }
  return targets;
}

function viewportSquareLimit(
  stage: HTMLElement,
  view: Window,
  boxHeight: number,
  drawnHeight: number
): number | undefined {
  const rect = stage.getBoundingClientRect();
  if (view.innerWidth < BREAKPOINT_MIN_TABLET || rect.width <= 0)
    return undefined;
  const chrome = Math.max(
    0,
    rect.height - boxHeight + drawnHeight - rect.width
  );
  const height = view.visualViewport?.height ?? view.innerHeight;
  const below = belowStage(stage, rect);
  const available = height - contentTop(stage) - chrome - below - spacing[4];
  return Math.max(maxWidth.form, Math.floor(available));
}

function setWidth(
  stage: HTMLElement,
  name: string,
  width: number | undefined
): boolean {
  const next = width === undefined ? '' : `${width}px`;
  if (stage.style.getPropertyValue(name) === next) return false;
  if (next === '') stage.style.removeProperty(name);
  else stage.style.setProperty(name, next);
  return true;
}

function isNarrowed(stage: HTMLElement, room: number | undefined): boolean {
  const cell = stage.parentElement;
  return room !== undefined && cell !== null && room < cell.clientWidth - 1;
}

function setNarrowed(stage: HTMLElement, narrowed: boolean): boolean {
  const next = narrowed ? 'true' : undefined;
  if (stage.dataset['boardNarrowed'] === next) return false;
  if (next === undefined) delete stage.dataset['boardNarrowed'];
  else stage.dataset['boardNarrowed'] = next;
  return true;
}

function createSettledRead(parts: StageParts): () => Fit {
  const { stage, box, content, surface, view } = parts;
  const readRoom =
    surface === undefined
      ? () => undefined
      : createRoomFitRead({ stage, box, surface, view });
  return () => {
    let fit = UNFITTED;
    for (let tries = 0; tries < SETTLE_TRIES; tries++) {
      const square = parts.square
        ? viewportSquareLimit(
            stage,
            view,
            box.offsetHeight,
            content?.offsetHeight ?? 0
          )
        : undefined;
      const squareChanged = setWidth(stage, '--game-board-fit', square);
      const room = readRoom();
      const roomChanged = setWidth(stage, '--game-board-room', room);
      const narrowed = isNarrowed(stage, room);
      const narrowedChanged = setNarrowed(stage, narrowed);
      fit = { square, room, narrowed };
      if (!squareChanged && !roomChanged && !narrowedChanged) break;
    }
    return fit;
  };
}

function watchStage(parts: StageParts, read: () => void): () => void {
  const { stage, view } = parts;
  const targets = new Set<Element>(
    parts.square
      ? [...layoutTargets(stage), ...followingSiblingsOf(stage.parentElement)]
      : []
  );
  for (const target of [stage.parentElement, stage, parts.box, parts.surface])
    if (target) targets.add(target);
  const stop = observeBeforePaint(view, targets, read);
  view.addEventListener('resize', read);
  view.visualViewport?.addEventListener('resize', read);
  stage.addEventListener('ui-testing:element-layout', read);
  return () => {
    stop();
    view.removeEventListener('resize', read);
    view.visualViewport?.removeEventListener('resize', read);
    stage.removeEventListener('ui-testing:element-layout', read);
  };
}

export function createStageFit(elements: {
  readonly root: Accessor<HTMLElement | undefined>;
  readonly region: Accessor<HTMLElement | undefined>;
  readonly content: Accessor<HTMLElement | undefined>;
  readonly square?: Accessor<boolean> | undefined;
  readonly workspace?: Accessor<boolean> | undefined;
}): Accessor<Fit> {
  const [fit, setFit] = createSignal<Fit>(UNFITTED);
  createEffect(
    () =>
      [
        elements.root(),
        elements.region(),
        elements.content(),
        elements.square?.() === true,
        elements.workspace?.() === true,
      ] as const,
    ([stage, box, content, square, workspace]) => {
      const view = stage?.ownerDocument.defaultView;
      if (!stage || !box || !view) return undefined;
      const surface = workspace ? undefined : content;
      const parts = { stage, box, content, surface, view, square };
      const settled = createSettledRead(parts);
      const read = (): void => {
        const next = settled();
        setFit((last) =>
          last.square === next.square &&
          last.room === next.room &&
          last.narrowed === next.narrowed
            ? last
            : next
        );
      };
      read();
      return watchStage(parts, read);
    }
  );
  return fit;
}
