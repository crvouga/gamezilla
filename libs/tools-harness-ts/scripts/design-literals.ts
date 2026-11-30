/**
 * Type, radius, spacing and motion literals in a stylesheet outside the
 * design system. A component or product package that writes CSS (a game
 * board, a console) reads these values from the token layer
 * (`var(--ui-font-size-*)`, `var(--ui-radius-*)`, `var(--ui-space-*)`,
 * `var(--ui-duration-*)`, `var(--ui-easing-*)`), so retuning a token
 * retunes it too. Run by `design-vocabulary.ts` for the `component` and
 * `product` profiles; the design system's own stylesheets are where those
 * tokens are spent.
 */

type LiteralRule = {
  readonly name: string;
  readonly properties: RegExp;
  readonly literal: RegExp;
  readonly instead: string;
};

/** A length: `12px`, `0.5rem`, `1.25em`. Zero is not a literal. */
const LENGTH = /(?<![\w.-])(?:\d*\.)?\d*[1-9]\d*(?:\.\d+)?(?:px|rem|em)\b/;
const DURATION = /(?<![\w.-])\d+(?:\.\d+)?m?s\b/;
const EASING = /cubic-bezier\(|\bease(?:-in|-out|-in-out)?\b/;

const RULES: readonly LiteralRule[] = [
  {
    name: 'raw type size',
    properties: /^(?:font-size|line-height|letter-spacing)$/,
    literal: LENGTH,
    instead: '`var(--ui-font-size-*)` / `var(--ui-leading-*)`',
  },
  {
    name: 'raw font weight',
    properties: /^font-weight$/,
    literal: /^\d+$/,
    instead: '`var(--ui-font-weight-*)`',
  },
  {
    name: 'raw font face',
    properties: /^font-family$/,
    literal: /^(?!var\(|inherit$|initial$|unset$)/,
    instead: '`var(--ui-font-sans)` / `var(--ui-font-display)`',
  },
  {
    name: 'raw font shorthand',
    properties: /^font$/,
    literal: new RegExp(`${LENGTH.source}|(?<![\\w.-])[1-9]00\\b`),
    instead: 'the `--ui-text-<style>-*` variables',
  },
  {
    name: 'raw radius',
    properties: /^border(?:-[a-z]+)*-radius$/,
    literal: LENGTH,
    instead: '`var(--ui-radius-*)`',
  },
  {
    name: 'raw spacing',
    properties: /^(?:padding|margin|gap|row-gap|column-gap)(?:-[a-z-]+)?$/,
    literal: LENGTH,
    instead: '`var(--ui-space-*)`',
  },
  {
    name: 'raw motion',
    properties: /^(?:transition|animation)(?:-duration|-timing-function)?$/,
    literal: new RegExp(`${DURATION.source}|${EASING.source}`),
    instead: '`var(--ui-duration-*)` and `var(--ui-easing-*)`',
  },
];

/**
 * A frame-stepped activity indicator (`steps(n)`) keeps the revolution its
 * markup is checked against (`startup-shell-check.ts`); it eases nothing.
 */
function exempt(property: string, value: string): boolean {
  return property.startsWith('animation') && /\bsteps\(/.test(value);
}

/** Every literal in `code` (comments already blanked), as messages. */
export function literalViolations(path: string, code: string): string[] {
  const out: string[] = [];
  for (const match of code.matchAll(
    /(?:^|[;{])\s*([\w-]+)\s*:\s*([^;{}]+)(?=[;}]|$)/g
  )) {
    const property = (match[1] ?? '').toLowerCase();
    const value = (match[2] ?? '').trim().replace(/\s+/g, ' ');
    if (property.startsWith('--') || exempt(property, value)) continue;
    const rule = RULES.find(
      (r) => r.properties.test(property) && r.literal.test(value)
    );
    if (rule === undefined) continue;
    const at = match.index + match[0].indexOf(match[1] ?? '');
    const line = code.slice(0, at).split('\n').length;
    out.push(
      `${path}:${line}: ${rule.name} "${property}: ${value}" — use ${rule.instead}`
    );
  }
  return out;
}
