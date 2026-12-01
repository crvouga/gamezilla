import { compositionViolations } from './design-composition';
import { literalViolations } from './design-literals';
import {
  materialViolations,
  scriptedPaintViolations,
} from './design-materials';

export type DesignSource = { readonly path: string; readonly text: string };

export type DesignProfile = 'design-system' | 'component' | 'product';

type Rule = {
  readonly name: string;
  readonly test: (token: string) => boolean;
  readonly instead: string;
};

const TYPE_UTILITY =
  /^(text-(xs|sm|base|lg|xl|[2-9]xl|2xs|micro|nano|caption|action)|font-(thin|extralight|light|normal|medium|semibold|bold|extrabold|black|display|sans|mono)|leading-.+|tracking-.+|uppercase|italic)$/;

const OFF_GRID =
  /^-?(p[xytrblse]?|m[xytrblse]?|gap(-[xy])?|space-[xy]|w|h|size|min-[wh]|max-[wh]|inset(-[xy])?|top|right|bottom|left|start|end|translate-[xy]|basis|scroll-[mp][xytrblse]?)-\d*\.\d+$/;

const RAW_COLOR = /^(#[0-9a-fA-F]{3,8}|(rgba?|hsla?|oklch|oklab|color-mix)\()/;

function utility(token: string): string {
  return token.split(':').at(-1) ?? token;
}

const TOKEN_RULES: readonly Rule[] = [
  {
    name: 'arbitrary value',
    test: (token) => /-\[[^\]]+\]$/.test(utility(token)),
    instead: 'a token step or a design-system component',
  },
  {
    name: 'raw color',
    test: (token) => RAW_COLOR.test(token),
    instead: 'a color token (`text-tint`, `var(--ui-color-*)`)',
  },
  {
    name: 'local surface gradient',
    test: (token) => GRADIENT.test(token),
    instead: 'a material finish (`var(--ui-finish-*)`)',
  },
  {
    name: 'off-grid step',
    test: (token) => OFF_GRID.test(utility(token)),
    instead: 'a whole step on the 4px grid (`gap-2`, `p-3`)',
  },
  {
    name: 'dark variant',
    test: (token) => /(^|:)dark:/.test(token),
    instead: 'a shared palette token',
  },
];

const PAINT_RULES: readonly Rule[] = [
  {
    name: 'ad-hoc type',
    test: (token) => TYPE_UTILITY.test(utility(token)),
    instead:
      'a type role (`P` / `Text` `variant`, `H1`–`H6` `size`, or `text textTitle | textHeading | textSubtitle | textBody | textBodyBold | textLabel | textCaption | textFootnote` inside the design system)',
  },
  {
    name: 'shadow',
    test: (token) => /^(drop-)?shadow(-.+)?$/.test(utility(token)),
    instead: 'a shared component with the appropriate material depth',
  },
];

function rulesFor(profile: DesignProfile): readonly Rule[] {
  return profile === 'design-system'
    ? TOKEN_RULES
    : [...TOKEN_RULES, ...PAINT_RULES];
}

const COLOR_SOURCES = [
  /(^|\/)tokens\.css$/,
  /(^|\/)brand-logos\/index\.tsx$/,
  /(^|\/)social-provider-config\/index\.tsx$/,
];

const STRING_LITERAL = /'([^'\\\n]|\\.)*'|"([^"\\\n]|\\.)*"|`([^`\\]|\\.)*`/g;
const CSS_COLOR =
  /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|color-mix)\(/g;

function stripComments(line: string): string {
  const trimmed = line.trimStart();
  if (trimmed.startsWith('//') || trimmed.startsWith('*')) return '';
  if (trimmed.startsWith('/*')) return '';
  return line;
}

function literalTokens(line: string): readonly string[] {
  const out: string[] = [];
  for (const match of stripComments(line).matchAll(STRING_LITERAL)) {
    const body = match[0].slice(1, -1);
    for (const token of body.split(/\s+/)) {
      if (token.length > 0) out.push(token);
    }
  }
  return out;
}

export function isDesignSource(path: string): boolean {
  return /\.(tsx?|css)$/.test(path) && !/(^|\/)tests\//.test(path);
}

function isProductMarkup(path: string): boolean {
  return /(^|\/)src\/.*\.tsx$/.test(path);
}

function allowsColor(path: string): boolean {
  return COLOR_SOURCES.some((pattern) => pattern.test(path));
}

function scriptViolations(
  file: DesignSource,
  rules: readonly Rule[]
): string[] {
  const out: string[] = [];
  const lines = file.text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    for (const token of literalTokens(lines[i] ?? '')) {
      const rule = rules.find((r) => r.test(token));
      if (rule === undefined) continue;
      if (rule.name === 'raw color' && allowsColor(file.path)) continue;
      out.push(
        `${file.path}:${i + 1}: ${rule.name} "${token}" — use ${rule.instead}`
      );
    }
  }
  return out;
}

const DRAWN_GRADIENTS: Readonly<Record<string, readonly string[]>> = {
  'src/chess-board/chess-board.module.css': [
    '.background',
    '.wash[data-kind="check"]',
    '.hint',
    '.hintCapture',
  ],
  'src/chess-board-squares/move-marks.module.css': [
    '.mark[data-kind="check"]::after',
  ],
  'src/board.css': [
    '[data-board-theme="quoridor"][data-fill] [data-goal="true"]',
    '[data-board-theme="quoridor"][data-fill] [data-cell="e5"][data-goal="true"]',
  ],
  'src/warehouse.module.css': [
    '[data-board-theme="warehouse"] [data-marked="true"]::after',
  ],
  'src/cell-grid-board/cell-grid-board.module.css': [
    '.board[data-board-theme="checkered"] .cell[data-emphasis="pending"], .board[data-board-theme="checkered"] .cell[data-emphasis="preview"]',
    '.board[data-board-theme="sokoban"] .cell[data-identity="four"] .glyph',
  ],
  'src/cell-grid-board/cell-grid-board-battleship.module.css': [
    '.board[data-battleship-surface="target"] .cell[data-tone="open"]',
  ],
  'src/tile-board/tile-board.module.css': ['.mark'],
  'src/disc-drop-board/disc-drop-board.module.css': [
    '.board [data-winning="true"]',
  ],
  'src/game-move-list/game-move-list.module.css': [
    '[data-game-fixed="true"] [data-game-slot="history"] .list[data-layout="table"] .heading::after',
  ],
};

const GRADIENT = /(?:repeating-)?(?:linear|radial|conic)-gradient\(/i;
const CANVAS_OWNERS = new Set(['html', 'html[data-app-shell]', '.themeHost']);
const DEPTH = /^var\(--ui-(?:elev-[a-z-]+|shadow-float)\)$/;
const RING =
  /^(?:inset )?0 0 0 var\(--ui-ring-(?:hairline|edge|focus|band)\) (?:var\(--[\w-]+\)|currentColor)$/;
const ACCENT_STRIPES = new Set([
  '0 0 0 100vmax var(--ui-color-scrim)',
  'inset 4px 0 0 var(--ui-color-tint-active)',
  'inset 0 var(--ui-space-xs) var(--result-accent)',
  'inset 0 calc(-1 * var(--ui-space-1)) var(--ui-color-game-hearts-accent)',
  'inset var(--ui-space-hairline) 0 currentColor',
  'inset calc(-1 * var(--ui-space-hairline)) 0 currentColor',
]);

function selectorAt(code: string, offset: number): string {
  const open = code.lastIndexOf('{', offset);
  const previous = Math.max(
    code.lastIndexOf('{', open - 1),
    code.lastIndexOf('}', open - 1)
  );
  return code
    .slice(previous + 1, open)
    .trim()
    .replace(/\s+/g, ' ');
}

function materialIssue(
  file: DesignSource,
  code: string,
  match: RegExpExecArray
): string | undefined {
  const offset = match.index;
  const property = match[1]?.toLowerCase() ?? '';
  const value = (match[2] ?? '').trim().replace(/\s+/g, ' ');
  if (
    value.includes('var(--ui-finish-canvas)') &&
    !selectorAt(code, offset)
      .split(',')
      .every((owner) => CANVAS_OWNERS.has(owner.trim()))
  )
    return 'page gradient on a nested surface — leave the layout transparent or use its own surface finish';
  if (/^--ui-(elev|finish|drop)-/.test(property))
    return 'local material definition — define the finish or elevation in the shared token generator';
  if (
    GRADIENT.test(value) &&
    !/^(?:-webkit-)?mask(?:-image)?$/.test(property)
  ) {
    const drawing =
      (property === 'background' ||
        property === 'background-image' ||
        property === '--warehouse-stencil') &&
      DRAWN_GRADIENTS[file.path]?.includes(selectorAt(code, offset));
    if (!drawing)
      return 'local surface gradient — use a material finish (`var(--ui-finish-*)`)';
  }
  if (
    property === 'box-shadow' &&
    !/^(?:none|initial|inherit|unset|revert|revert-layer)$/.test(value)
  ) {
    const layers = value.split(',').map((layer) => layer.trim());
    if (
      layers.some(
        (layer) =>
          !(DEPTH.test(layer) || RING.test(layer) || ACCENT_STRIPES.has(layer))
      )
    ) {
      return 'local surface shadow — use a material elevation (`var(--ui-elev-*)`) or a ring at a width token (`0 0 0 var(--ui-ring-*) <color>`)';
    }
  }
  if (/\bdrop-shadow\(/i.test(value)) {
    const windowOutline =
      file.path === 'src/word-tile-board/word-tile-overview.module.css' &&
      selectorAt(code, offset) === '.window' &&
      value === 'drop-shadow(0 0 1px var(--ui-color-board-card-ink))';
    if (!windowOutline)
      return 'local drop shadow — use a material elevation (`var(--ui-elev-*)`)';
  }
  return undefined;
}

function stylesheetViolations(
  file: DesignSource,
  profile: DesignProfile
): string[] {
  if (profile === 'design-system' && file.path === 'src/tokens.css') return [];
  const out: string[] = [];
  const code = file.text.replace(/\/\*[\s\S]*?\*\//g, (comment) =>
    comment.replace(/[^\n]/g, ' ')
  );
  const lines = code.split('\n');
  for (let i = 0; i < lines.length; i++) {
    for (const match of (lines[i] ?? '').matchAll(CSS_COLOR)) {
      out.push(
        `${file.path}:${i + 1}: raw color "${match[0]}" — use a color token (\`var(--ui-color-*)\`)`
      );
    }
  }
  out.push(...literalViolations(file.path, code));
  out.push(
    ...materialViolations(
      file.path,
      code,
      profile === 'design-system' ? 'design-system' : 'component'
    )
  );
  if (
    !/--ui-finish-canvas|gradient\(|box-shadow\s*:|drop-shadow\(|--ui-(elev|finish|drop)-[\w-]+\s*:/i.test(
      code
    )
  )
    return out;
  for (const match of code.matchAll(
    /(?:^|[;{])\s*([\w-]+)\s*:\s*([^;{}]+)(?=[;}]|$)/g
  )) {
    const property = match[1] ?? '';
    const issue = materialIssue(file, code, match);
    if (issue !== undefined) {
      const at = match.index + match[0].indexOf(property);
      out.push(
        `${file.path}:${code.slice(0, at).split('\n').length}: ${issue}`
      );
    }
  }
  return out;
}

export function designVocabularyViolations(
  files: readonly DesignSource[],
  profile: DesignProfile = 'product'
): readonly string[] {
  const rules = rulesFor(profile);
  const out: string[] = [];
  for (const file of files) {
    if (!isDesignSource(file.path)) continue;
    if (file.path.endsWith('.css')) {
      out.push(...stylesheetViolations(file, profile));
      continue;
    }
    out.push(...scriptViolations(file, rules));
    out.push(...scriptedPaintViolations(file.path, file.text));
    if (profile === 'product' && isProductMarkup(file.path)) {
      out.push(...compositionViolations(file));
    }
  }
  return out;
}

const PRODUCT_PACKAGES = [
  /^libs\/[a-z0-9-]+-client-ts$/,
  /^apps\/(product-client|product)-ts$/,
  /^pkgs\/(feedback|harness-console)-client-ts$/,
];

export const DESIGN_SYSTEM_PACKAGES: ReadonlySet<string> = new Set([
  'pkgs/ui-root-client-ts',
  'pkgs/game-ui-client-ts',
  'pkgs/game-board-ui-client-ts',
  'pkgs/space-ui-client-ts',
]);

export function designProfile(pkg: string): DesignProfile | null {
  if (DESIGN_SYSTEM_PACKAGES.has(pkg)) return 'design-system';
  if (PRODUCT_PACKAGES.some((pattern) => pattern.test(pkg))) return 'product';
  if (/^pkgs\/[a-z0-9-]+-client-ts$/.test(pkg)) return 'component';
  return null;
}
