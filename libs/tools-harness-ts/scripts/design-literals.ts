type LiteralRule = {
  readonly name: string;
  readonly properties: RegExp;
  readonly literal: RegExp;
  readonly instead: string;
};

const LENGTH = /(?<![\w.-])(?:\d*\.)?\d*[1-9]\d*(?:\.\d+)?(?:px|rem)\b/;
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

function exempt(property: string, value: string): boolean {
  return property.startsWith('animation') && /\bsteps\(/.test(value);
}

function blankFontFaces(code: string): string {
  return code.replace(/@font-face\s*\{[^}]*\}/g, (rule) =>
    rule.replace(/[^\n]/g, ' ')
  );
}

export function literalViolations(path: string, source: string): string[] {
  const out: string[] = [];
  const code = blankFontFaces(source);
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
