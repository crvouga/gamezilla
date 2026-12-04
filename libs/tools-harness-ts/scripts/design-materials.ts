import { pairingAllowed } from '@pkgs/ui-root-shared-ts/shadows';

export type MaterialProfile = 'design-system' | 'component';

export type CssDeclaration = {
  readonly property: string;
  readonly value: string;
  readonly line: number;
};

export type CssRule = {
  readonly selector: string;
  readonly declarations: readonly CssDeclaration[];
};

type OpenBlock = {
  selector: string;
  declarations: CssDeclaration[];
};

const FINISH = /var\(--ui-finish-([\w-]+)\)/g;
const ELEVATION = /var\(--ui-elev-([\w-]+)\)/g;
const PLATE_COLOR =
  /^var\(--ui-color-(?:surface|surface-muted|surface-elevated|surface-overlay|background)\)$/;
const NO_PAINT =
  /^(?:none|initial|inherit|unset|revert|revert-layer|transparent)$/;

function lineOf(code: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset; i++) if (code.charCodeAt(i) === 10) line++;
  return line;
}

function declarationOf(text: string, line: number): CssDeclaration | undefined {
  const colon = text.indexOf(':');
  if (colon < 0) return undefined;
  const property = text.slice(0, colon).trim().toLowerCase();
  const value = text
    .slice(colon + 1)
    .trim()
    .replace(/\s+/g, ' ');
  if (!/^-{0,2}[a-z][\w-]*$/.test(property) || value === '') return undefined;
  return { property, value, line };
}

export function parseCssRules(source: string): readonly CssRule[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, (comment) =>
    comment.replace(/[^\n]/g, ' ')
  );
  const rules: CssRule[] = [];
  const stack: OpenBlock[] = [];
  let pendingFrom = 0;
  const flush = (end: number): void => {
    const text = code.slice(pendingFrom, end);
    const top = stack.at(-1);
    const start = pendingFrom + (text.length - text.trimStart().length);
    const declaration = declarationOf(text, lineOf(code, start));
    if (top !== undefined && declaration !== undefined) {
      top.declarations.push(declaration);
    }
  };
  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    if (ch === ';') {
      flush(i);
      pendingFrom = i + 1;
    } else if (ch === '{') {
      const selector = code.slice(pendingFrom, i).trim().replace(/\s+/g, ' ');
      stack.push({ selector, declarations: [] });
      pendingFrom = i + 1;
    } else if (ch === '}') {
      flush(i);
      const closed = stack.pop();
      if (closed !== undefined && closed.declarations.length > 0) {
        rules.push(closed);
      }
      pendingFrom = i + 1;
    }
  }
  return rules;
}

function names(value: string, pattern: RegExp): string[] {
  return [...value.matchAll(pattern)].map((match) => match[1] ?? '');
}

function valueOf(rule: CssRule, ...properties: string[]): string {
  return rule.declarations
    .filter((declaration) => properties.includes(declaration.property))
    .map((declaration) => declaration.value)
    .join(' ');
}

function lineFor(rule: CssRule, ...properties: string[]): number {
  return (
    rule.declarations.find((declaration) =>
      properties.includes(declaration.property)
    )?.line ?? 0
  );
}

function pairingIssues(rule: CssRule): string[] {
  const finishes = names(
    valueOf(rule, 'background', 'background-image'),
    FINISH
  );
  const elevations = names(valueOf(rule, 'box-shadow'), ELEVATION);
  if (elevations.length === 0) return [];
  return finishes
    .filter((finish) => !pairingAllowed(finish, elevations))
    .map(
      (finish) =>
        `${lineFor(rule, 'box-shadow')}: finish "${finish}" with elevation "${elevations.join(' + ')}" is not a physical surface role — pair them as SURFACE_ROLES in @pkgs/ui-root-shared-ts/shadows does`
    );
}

function isFlatPlate(rule: CssRule): boolean {
  const radius = valueOf(rule, 'border-radius');
  if (radius === '' || /^0(?:px)?$/.test(radius) || radius.includes('50%'))
    return false;
  const fill = valueOf(rule, 'background', 'background-color');
  if (!PLATE_COLOR.test(fill.trim())) return false;
  const material = valueOf(
    rule,
    'background',
    'background-image',
    'box-shadow'
  );
  return !/var\(--ui-(?:finish|elev)-/.test(material);
}

function plateIssues(rule: CssRule): string[] {
  if (!isFlatPlate(rule)) return [];
  return [
    `${lineFor(rule, 'background', 'background-color')}: flat plate "${rule.selector}" — a rounded surface is molded: give it a finish and elevation of one physical role (raised, recessed, interactive, piece), or let a design-system component paint it`,
  ];
}

const FORBIDDEN_PAINT = /^(?:text-shadow|backdrop-filter)$/;

function paintIssues(rule: CssRule, profile: MaterialProfile): string[] {
  if (profile === 'component') return [];
  return rule.declarations
    .filter(
      (declaration) =>
        FORBIDDEN_PAINT.test(declaration.property) &&
        !NO_PAINT.test(declaration.value)
    )
    .map(
      (declaration) =>
        `${declaration.line}: "${declaration.property}" is not part of the physical model — surfaces take their light from the finish and elevation roles`
    );
}

const FEEDBACK_SELECTOR =
  /:(?:hover|active)\b|\[aria-(?:pressed|selected|current|checked)=|\[data-(?:pressed|selected|active)=/;
const MOTION_TOKEN = /^(?:none|var\(--ui-motion-(?:lift|press|raise|nudge)\))$/;

function feedbackIssues(rule: CssRule): string[] {
  if (!FEEDBACK_SELECTOR.test(rule.selector)) return [];
  return rule.declarations
    .filter(
      (declaration) =>
        declaration.property === 'transform' &&
        /translate|scale|rotate/.test(declaration.value) &&
        !MOTION_TOKEN.test(declaration.value)
    )
    .map(
      (declaration) =>
        `${declaration.line}: interaction feedback "${declaration.value}" — a surface moves under a pointer only through the theme's \`var(--ui-motion-lift | press | raise | nudge)\``
    );
}

export function materialViolations(
  path: string,
  source: string,
  profile: MaterialProfile
): string[] {
  const out: string[] = [];
  for (const rule of parseCssRules(source)) {
    const issues = [
      ...pairingIssues(rule),
      ...paintIssues(rule, profile),
      ...feedbackIssues(rule),
      ...(profile === 'design-system' ? plateIssues(rule) : []),
    ];
    for (const issue of issues) out.push(`${path}:${issue}`);
  }
  return out;
}

const SCRIPTED_KEY =
  /(?:^\s*|[{,]\s*)(?:['"]([a-z-]+)['"]|(boxShadow|textShadow|backdropFilter|backgroundImage|borderRadius|fontSize|fontWeight|fontFamily))\s*:\s*(.*)$/;
const PAINT_KEYS = new Set([
  'box-shadow',
  'text-shadow',
  'backdrop-filter',
  'filter',
  'background',
  'background-image',
  'boxShadow',
  'textShadow',
  'backdropFilter',
  'backgroundImage',
]);
const GEOMETRY_KEYS = new Set([
  'border-radius',
  'border',
  'outline',
  'font-size',
  'font-weight',
  'font-family',
  'borderRadius',
  'fontSize',
  'fontWeight',
  'fontFamily',
]);
const RAW_LITERAL = /^[`'"](?!var\(|none['"`]|inherit['"`])/;
const STATIC_LITERAL = /^(['"`])(?!var\()(?!none\1|inherit\1)[^$]*\1/;
const SCRIPTED_PAINT_OWNERS = [/(^|\/)social-sign-in-button\/index\.tsx$/];

function leaksRawValue(key: string, value: string): boolean {
  return PAINT_KEYS.has(key)
    ? RAW_LITERAL.test(value)
    : GEOMETRY_KEYS.has(key) && STATIC_LITERAL.test(value);
}

export function scriptedPaintViolations(
  path: string,
  source: string
): string[] {
  if (SCRIPTED_PAINT_OWNERS.some((owner) => owner.test(path))) return [];
  const out: string[] = [];
  const lines = source.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const match = SCRIPTED_KEY.exec(lines[i] ?? '');
    const key = match?.[1] ?? match?.[2];
    if (match === null || key === undefined) continue;
    const value = (match[3] ?? '').trim();
    if (!leaksRawValue(key, value)) continue;
    out.push(
      `${path}:${i + 1}: scripted "${key}" — surface paint and geometry are the design system's: set a custom property the stylesheet reads, or add a component variant`
    );
  }
  return out;
}

const SVG_PAINT =
  /<(linearGradient|radialGradient|feDropShadow|feGaussianBlur|filter|stop)\b/;
const SVG_FINISH_OWNER = /(^|\/)create-icon\/index\.tsx$/;

export function svgPaintViolations(path: string, source: string): string[] {
  if (SVG_FINISH_OWNER.test(path)) return [];
  const out: string[] = [];
  const lines = source.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const match = SVG_PAINT.exec(lines[i] ?? '');
    if (match === null) continue;
    out.push(
      `${path}:${i + 1}: drawn paint "<${match[1]}>" — a drawing takes its depth from the theme: use \`SvgFinish\` (@pkgs/ui-root-client-ts/create-icon) for a gradient and a theme drop for a shadow`
    );
  }
  return out;
}
