import {
  createFitObserver,
  settleBeforePaint,
} from '@pkgs/ui-root-client-ts/observe-element-resize';
import { BREAKPOINT_MIN_TABLET } from '@pkgs/ui-root-shared-ts/breakpoints';
import { spacing } from '@pkgs/ui-root-shared-ts/scale';
import { maxWidth } from '@pkgs/ui-root-shared-ts/sizes';
import { type Accessor, createEffect, createSignal } from 'solid-js';

const MAX_DOM_DEPTH = 4096;

function ancestorsOf(element: HTMLElement): readonly HTMLElement[] {
  const found: HTMLElement[] = [];
  let parent = element.parentElement;
  for (let depth = 0; parent !== null && depth < MAX_DOM_DEPTH; depth++) {
    found.push(parent);
    parent = parent.parentElement;
  }
  return found;
}

function previousSiblingsOf(
  element: Element | null | undefined
): readonly Element[] {
  const parent = element?.parentElement;
  if (!element || !parent) return [];
  const siblings = Array.from(parent.children);
  return siblings.slice(0, siblings.indexOf(element));
}

function followingSiblingsOf(
  element: Element | null | undefined
): readonly Element[] {
  const parent = element?.parentElement;
  if (!element || !parent) return [];
  const siblings = Array.from(parent.children);
  return siblings.slice(siblings.indexOf(element) + 1);
}

export function contentTop(stage: HTMLElement): number {
  let top = stage.getBoundingClientRect().top;
  for (const parent of ancestorsOf(stage)) top += parent.scrollTop;
  return top;
}

export function belowStage(stage: HTMLElement, rect: DOMRect): number {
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

export function layoutTargets(stage: HTMLElement): ReadonlySet<Element> {
  const targets = new Set<Element>();
  for (const node of [stage, ...ancestorsOf(stage)]) {
    targets.add(node);
    for (const sibling of previousSiblingsOf(node)) targets.add(sibling);
  }
  return targets;
}

export function createViewportSquareFit(
  root: Accessor<HTMLElement | undefined>,
  enabled: Accessor<boolean>,
  region?: Accessor<HTMLElement | undefined>,
  content?: Accessor<HTMLElement | undefined>
): Accessor<number | undefined> {
  const [limit, setLimit] = createSignal<number>();
  createEffect(
    () => [enabled(), root(), region?.(), content?.()] as const,
    ([on, stage, regionBox, drawnBoard]) => {
      if (!on) {
        setLimit(undefined);
        return undefined;
      }
      const view = stage?.ownerDocument.defaultView;
      if (!stage || !view) return undefined;
      const read = () => {
        const rect = stage.getBoundingClientRect();
        if (view.innerWidth < BREAKPOINT_MIN_TABLET || rect.width <= 0) {
          setLimit(undefined);
          return undefined;
        }
        const box = regionBox?.offsetHeight ?? 0;
        const drawn = drawnBoard?.offsetHeight ?? 0;
        const chrome = Math.max(0, rect.height - box + drawn - rect.width);
        const height = view.visualViewport?.height ?? view.innerHeight;
        const below = belowStage(stage, rect);
        const available =
          height - contentTop(stage) - chrome - below - spacing[4];
        const fit = Math.max(maxWidth.form, Math.floor(available));
        setLimit(fit);
        return fit;
      };
      read();
      const cancelSettle = settleBeforePaint(view, read);
      const observer = createFitObserver(view, read);
      for (const target of layoutTargets(stage)) observer?.observe(target);
      for (const row of followingSiblingsOf(stage.parentElement))
        observer?.observe(row);
      view.addEventListener('resize', read);
      view.visualViewport?.addEventListener('resize', read);
      stage.addEventListener('ui-testing:element-layout', read);
      return () => {
        cancelSettle();
        observer?.disconnect();
        view.removeEventListener('resize', read);
        view.visualViewport?.removeEventListener('resize', read);
        stage.removeEventListener('ui-testing:element-layout', read);
      };
    }
  );
  return limit;
}
