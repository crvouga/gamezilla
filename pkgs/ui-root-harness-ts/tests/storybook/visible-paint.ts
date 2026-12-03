import type { Locator } from '@playwright/test';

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
