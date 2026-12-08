import { UiTestError } from '@pkgs/ui-testing-root-shared-ts/ui-test-error';
import { ancestorChain } from './dom-bounds';
import { isDomVisible } from './dom-visibility';

const DISABLEABLE_SELECTOR =
  'button, input, select, textarea, optgroup, option';
const TABBABLE_SELECTOR = [
  'a[href]',
  'button',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  'summary',
  '[contenteditable]:not([contenteditable="false"])',
  '[tabindex]',
].join(', ');

function computedStyle(element: Element): CSSStyleDeclaration | null {
  const view = element.ownerDocument.defaultView;
  if (view === null) return null;
  try {
    return view.getComputedStyle(element);
  } catch {
    return null;
  }
}

function pointerEventsState(element: Element): 'none' | 'auto' | null {
  const inline =
    element instanceof HTMLElement ? element.style.pointerEvents : '';
  if (inline === 'none') return 'none';
  if (inline !== '') return 'auto';
  const computed = computedStyle(element)?.pointerEvents ?? '';
  if (computed === 'none') return 'none';
  if (computed !== '' && computed !== 'auto') return 'auto';
  if (element.classList.contains('pointer-events-none')) return 'none';
  if (element.classList.contains('pointer-events-auto')) return 'auto';
  return null;
}

export function hasPointerEventsNone(element: Element): boolean {
  for (const node of ancestorChain(element)) {
    const state = pointerEventsState(node);
    if (state === 'none') return true;
    if (state === 'auto') return false;
  }
  return false;
}

function disabledByFieldset(element: Element): boolean {
  let parent = element.parentElement;
  for (let depth = 0; depth < 256 && parent !== null; depth++) {
    if (parent.tagName === 'FIELDSET' && parent.hasAttribute('disabled')) {
      const firstLegend = parent.querySelector(':scope > legend');
      if (firstLegend === null || !firstLegend.contains(element)) return true;
    }
    parent = parent.parentElement;
  }
  return false;
}

export function isNativelyDisabled(element: Element): boolean {
  for (const node of ancestorChain(element)) {
    if (node.matches(DISABLEABLE_SELECTOR) && node.hasAttribute('disabled')) {
      return true;
    }
    if (node.tagName === 'BUTTON' && disabledByFieldset(node)) return true;
  }
  if (element.matches(DISABLEABLE_SELECTOR) && disabledByFieldset(element)) {
    return true;
  }
  return false;
}

function isScrimInactive(node: Element): boolean {
  if (
    node.hasAttribute('hidden') ||
    node.hasAttribute('inert') ||
    node.hasAttribute('data-ending-style')
  ) {
    return true;
  }
  if (node instanceof HTMLElement) {
    const { display, visibility, opacity } = node.style;
    if (display === 'none' || visibility === 'hidden' || opacity === '0') {
      return true;
    }
  }
  const computed = computedStyle(node);
  return (
    computed?.display === 'none' ||
    computed?.visibility === 'hidden' ||
    computed?.opacity === '0'
  );
}

function isBlockingScrim(scrim: Element): boolean {
  if (!scrim.isConnected) return false;
  if (hasPointerEventsNone(scrim)) return false;
  return !ancestorChain(scrim).some(isScrimInactive);
}

function layerZIndex(element: Element): number {
  const inline =
    element instanceof HTMLElement
      ? Number.parseInt(element.style.zIndex, 10)
      : Number.NaN;
  if (Number.isFinite(inline)) return inline;
  const computed = Number.parseInt(computedStyle(element)?.zIndex ?? '', 10);
  return Number.isFinite(computed) ? computed : 0;
}

function isAboveLayer(node: Element, scrimLayer: Element): boolean {
  if (scrimLayer.contains(node)) return true;
  const overlayHost = node.closest('[data-component="OverlayPortalHost"]');
  const stackHost = scrimLayer.closest('[data-component="SurfaceStackHost"]');
  if (overlayHost !== null && stackHost !== null) {
    return layerZIndex(overlayHost) >= layerZIndex(stackHost);
  }
  const stackRoot = scrimLayer.closest('[data-component="SurfaceStackRoot"]');
  if (stackRoot !== null && !stackRoot.contains(node)) {
    return (
      (stackRoot.compareDocumentPosition(node) &
        Node.DOCUMENT_POSITION_FOLLOWING) !==
      0
    );
  }
  const nodeLayer = node.closest('[data-component="SurfaceStackLayer"]');
  if (nodeLayer !== null && nodeLayer !== scrimLayer) {
    const nodeZ = layerZIndex(nodeLayer);
    const scrimZ = layerZIndex(scrimLayer);
    if (nodeZ !== scrimZ) return nodeZ > scrimZ;
    return (
      (scrimLayer.compareDocumentPosition(nodeLayer) &
        Node.DOCUMENT_POSITION_FOLLOWING) !==
      0
    );
  }
  return false;
}

export function isOccludedByModalScrim(
  element: Element,
  roots: readonly ParentNode[]
): boolean {
  for (const root of roots) {
    const scrims = root.querySelectorAll('[data-component="ModalScrim"]');
    for (const scrim of scrims) {
      if (!isBlockingScrim(scrim)) continue;
      const layer =
        scrim.closest('[data-component="SurfaceStackLayer"]') ??
        scrim.closest('[data-component="ModalBackdrop"]') ??
        scrim.parentElement;
      if (layer !== null && !isAboveLayer(element, layer)) return true;
    }
  }
  return false;
}

export function assertPointerActionable(
  element: Element,
  roots: readonly ParentNode[]
): void {
  if (!element.isConnected) {
    throw new UiTestError('solid-dom: detached element cannot receive input');
  }
  if (ancestorChain(element).some((node) => node.hasAttribute('inert'))) {
    throw new UiTestError(
      'solid-dom: element is inside an inert subtree and cannot receive input'
    );
  }
  if (hasPointerEventsNone(element)) {
    throw new UiTestError(
      'solid-dom: element has pointer-events: none and cannot receive input'
    );
  }
  if (isOccludedByModalScrim(element, roots)) {
    throw new UiTestError('solid-dom: element is occluded by a modal scrim');
  }
}

export function assertTapActionable(
  element: Element,
  roots: readonly ParentNode[]
): void {
  assertPointerActionable(element, roots);
  if (isNativelyDisabled(element)) {
    throw new UiTestError('solid-dom: disabled control cannot be tapped');
  }
}

function effectiveTabIndex(element: HTMLElement): number {
  const attr = element.getAttribute('tabindex');
  if (attr !== null) {
    const parsed = Number.parseInt(attr, 10);
    return Number.isFinite(parsed) ? parsed : -1;
  }
  return 0;
}

function collectVisibleTabbables(
  roots: readonly ParentNode[]
): readonly HTMLElement[] {
  const seen = new Set<HTMLElement>();
  const positive: { readonly el: HTMLElement; readonly order: number }[] = [];
  const natural: HTMLElement[] = [];
  for (const root of roots) {
    for (const candidate of root.querySelectorAll(TABBABLE_SELECTOR)) {
      if (!(candidate instanceof HTMLElement) || seen.has(candidate)) continue;
      seen.add(candidate);
      if (isNativelyDisabled(candidate)) continue;
      if (!isDomVisible(candidate)) continue;
      const order = effectiveTabIndex(candidate);
      if (order < 0) continue;
      if (order > 0) positive.push({ el: candidate, order });
      else natural.push(candidate);
    }
  }
  positive.sort((a, b) => a.order - b.order);
  return [...positive.map((entry) => entry.el), ...natural];
}

export function nextTabbableElement(
  roots: readonly ParentNode[],
  current: Element | null,
  direction: 'forward' | 'backward'
): HTMLElement | null {
  const items = collectVisibleTabbables(roots);
  if (items.length === 0) return null;
  const reverse = direction === 'backward';
  const idx = current instanceof HTMLElement ? items.indexOf(current) : -1;
  if (idx === -1) {
    return reverse ? (items[items.length - 1] ?? null) : (items[0] ?? null);
  }
  const next = reverse
    ? (idx - 1 + items.length) % items.length
    : (idx + 1) % items.length;
  return items[next] ?? null;
}
