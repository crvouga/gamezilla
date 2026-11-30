import type { Locator } from '@playwright/test';

/**
 * Everything that paints an element's look, as one comparable string.
 *
 * A state (pressed, selected, checked) must look different from its rest,
 * but which property the design uses to show it is the design's choice: a
 * shadow today, a fill or an edge tomorrow. Compare this instead of pinning
 * one property (owner direction, 2026-11-30: visual changes do not fail CI).
 */
export function visiblePaint(node: Locator): Promise<string> {
  return node.evaluate((element) => {
    const style = getComputedStyle(element);
    return [
      style.backgroundColor,
      style.backgroundImage,
      style.borderColor,
      style.boxShadow,
      style.color,
      style.filter,
      style.opacity,
      style.outlineColor,
      style.transform,
      style.translate,
      style.scale,
    ].join('|');
  });
}
