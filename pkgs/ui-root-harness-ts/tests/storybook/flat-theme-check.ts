import type { Page } from '@playwright/test';
import { expect } from '../../storybook/browser-test';
import { flatValue } from './flat-values';

const THEME_OWNED = /^--ui-(?:finish|elev|drop|motion|lighting)-/;

type Painted = {
  readonly label: string;
  readonly shadow: string;
  readonly filter: string;
};

function themeOwnedNames(page: Page): Promise<string[]> {
  return page.evaluate((pattern) => {
    const owned = new RegExp(pattern);
    const pending: CSSRule[] = Array.from(document.styleSheets).flatMap(
      (sheet) => Array.from(sheet.cssRules)
    );
    const declared: string[] = [];
    for (let steps = 0; steps < 1_000_000; steps++) {
      const rule = pending.pop();
      if (!rule) break;
      if (rule instanceof CSSStyleRule)
        declared.push(
          ...Array.from(rule.style).filter((name) => owned.test(name))
        );
      if (rule instanceof CSSStyleRule || rule instanceof CSSGroupingRule)
        pending.push(...Array.from(rule.cssRules));
    }
    return [...new Set(declared)];
  }, THEME_OWNED.source);
}

function paintedElements(
  page: Page,
  theme: readonly (readonly [string, string])[]
): Promise<Painted[]> {
  return page.evaluate((entries) => {
    const style = document.createElement('style');
    style.textContent = `*, *::before, *::after { ${entries
      .map(([name, value]) => `${name}: ${value} !important;`)
      .join(' ')} }`;
    document.head.append(style);
    const chrome = '[class^="sb-"], [class*=" sb-"], #storybook-docs';
    const painted = Array.from(document.body.querySelectorAll('*'))
      .filter((element) => element.closest(chrome) === null)
      .map((element) => {
        const computed = getComputedStyle(element);
        const component = element.getAttribute('data-component');
        return {
          label:
            component === null
              ? element.tagName.toLowerCase()
              : `${element.tagName.toLowerCase()}[${component}]`,
          shadow: computed.boxShadow,
          filter: computed.filter,
        };
      });
    style.remove();
    return painted;
  }, theme);
}

function castLayers(shadow: string): string[] {
  return shadow
    .split(/,(?![^(]*\))/)
    .map((layer) => layer.trim())
    .filter((layer) => {
      if (layer === 'none' || layer.includes('inset')) return false;
      const [x = 0, y = 0, blur = 0] = (
        layer.match(/-?\d*\.?\d+px/g) ?? []
      ).map(Number.parseFloat);
      return x !== 0 || y !== 0 || blur !== 0;
    });
}

export async function expectNoDepthUnderFlatTheme(page: Page): Promise<void> {
  const names = await themeOwnedNames(page);
  expect(names.length, 'the page declares the theme contract').toBeGreaterThan(
    20
  );
  const painted = await paintedElements(
    page,
    names.map((name) => [name, flatValue(name)] as const)
  );
  const offenders = painted.flatMap((element) => [
    ...castLayers(element.shadow).map(
      (layer) => `${element.label} casts ${layer}`
    ),
    ...(element.filter.includes('drop-shadow')
      ? [`${element.label} drops ${element.filter}`]
      : []),
  ]);
  expect(
    offenders,
    'under a flat theme nothing the design system draws casts a shadow'
  ).toEqual([]);
}
