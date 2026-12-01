import { expect, type Page } from '@playwright/test';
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
    const flatten = (rules: CSSRuleList): CSSRule[] =>
      Array.from(rules).flatMap((rule) =>
        'cssRules' in rule ? flatten(rule.cssRules as CSSRuleList) : [rule]
      );
    const declared = Array.from(document.styleSheets)
      .flatMap((sheet) => flatten(sheet.cssRules))
      .filter((rule): rule is CSSStyleRule => rule instanceof CSSStyleRule)
      .flatMap((rule) => Array.from(rule.style))
      .filter((name) => owned.test(name));
    return [...new Set(declared)];
  }, THEME_OWNED.source);
}

function paintedElements(
  page: Page,
  theme: readonly (readonly [string, string])[]
): Promise<Painted[]> {
  return page.evaluate((entries) => {
    for (const [name, value] of entries) {
      document.documentElement.style.setProperty(name, value);
    }
    return Array.from(document.body.querySelectorAll('*')).map((element) => {
      const style = getComputedStyle(element);
      const component = element.getAttribute('data-component');
      return {
        label:
          component === null
            ? element.tagName.toLowerCase()
            : `${element.tagName.toLowerCase()}[${component}]`,
        shadow: style.boxShadow,
        filter: style.filter,
      };
    });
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
