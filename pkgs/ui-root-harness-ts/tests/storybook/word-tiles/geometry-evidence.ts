import type { Page, TestInfo } from '@playwright/test';
import { retainEvidence } from './retained-evidence';

const GEOMETRY_SELECTORS = [
  '[data-testid="game-session-seat-near"]',
  '[data-testid="game-session-board-rack"]',
  '[data-testid="game-session-board-submit"]',
  '[data-testid="game-session-board-more"]',
  '[aria-label="Scrollable word board"]',
];

export async function recordGeometry(
  page: Page,
  info: TestInfo
): Promise<void> {
  const elements = await page.evaluate(
    measureSelectedElements,
    GEOMETRY_SELECTORS
  );
  const along = await page.evaluate(measureBandsAroundBoard);
  const geometry = {
    bands: along.bands,
    viewport: along.viewport,
    documentHeight: along.documentHeight,
    scroll: along.scroll,
    elements,
  };
  if (info.status !== info.expectedStatus)
    process.stdout.write(
      `[word-tiles-geometry] ${info.title} ${JSON.stringify(geometry)}\n`
    );
  await retainEvidence(info, 'geometry.json', {
    body: JSON.stringify(geometry, null, 2),
    contentType: 'application/json',
  });
}

function measureSelectedElements(selectors: string[]) {
  const maxAncestorDepth = 256;
  const box = (rect: DOMRect) => ({
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
  });
  return selectors.map((selector) => {
    const element = document.querySelector<HTMLElement>(selector);
    if (!element) return { selector, missing: true };
    const rect = element.getBoundingClientRect();
    const ancestors = [];
    let parent = element.parentElement;
    for (let depth = 0; parent && depth < maxAncestorDepth; depth++) {
      const css = getComputedStyle(parent);
      if (css.overflowX !== 'visible' || css.overflowY !== 'visible')
        ancestors.push({
          component: parent.dataset['component'] ?? parent.tagName,
          rect: box(parent.getBoundingClientRect()),
          overflowX: css.overflowX,
          overflowY: css.overflowY,
          scrollHeight: parent.scrollHeight,
          clientHeight: parent.clientHeight,
        });
      parent = parent.parentElement;
    }
    const hit = document.elementFromPoint(
      rect.x + rect.width / 2,
      rect.y + rect.height / 2
    );
    return {
      selector,
      rect: box(rect),
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
      centerUncovered: hit !== null && element.contains(hit),
      ancestors,
    };
  });
}

function measureBandsAroundBoard() {
  const maxAncestorDepth = 256;
  const datasetAttribute = (element: Element, name: string): string | null => {
    const dataset: DOMStringMap =
      element instanceof HTMLElement || element instanceof SVGElement
        ? element.dataset
        : {};
    return dataset[name] ?? null;
  };
  const rowGapOf = (element: Element | null): string | null =>
    element ? getComputedStyle(element).rowGap : null;
  const bands = [];
  const board = document.querySelector('[aria-label="Scrollable word board"]');
  let node = board;
  for (
    let depth = 0;
    node && node !== document.body && depth < maxAncestorDepth;
    depth++
  ) {
    for (const sibling of Array.from(node.parentElement?.children ?? [])) {
      const rect = sibling.getBoundingClientRect();
      if (rect.height <= 4) continue;
      bands.push({
        depth: bands.length,
        tag: sibling.tagName,
        component: datasetAttribute(sibling, 'component'),
        testId: datasetAttribute(sibling, 'testid'),
        onPath: sibling === node,
        top: Math.round(rect.top),
        height: Math.round(rect.height),
        marginTop: getComputedStyle(sibling).marginTop,
        gap: rowGapOf(node.parentElement),
      });
    }
    if (bands.length > 80) break;
    node = node.parentElement;
  }
  return {
    bands,
    viewport: { width: innerWidth, height: innerHeight },
    documentHeight: document.documentElement.scrollHeight,
    scroll: { x: scrollX, y: scrollY },
  };
}
