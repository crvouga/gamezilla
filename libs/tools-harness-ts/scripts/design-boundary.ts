export type StandaloneSurface = {
  readonly path: RegExp;
  readonly why: string;
};

export const DESIGN_OWNERS: readonly RegExp[] = [
  /^pkgs\/(?:ui-root-client|game-ui-client|game-board-ui-client|space-ui-client|ui-root-shared)-ts\//,
];

export const STANDALONE_SURFACES: readonly StandaloneSurface[] = [
  {
    path: /^pkgs\/assert-crash-browser-shared-ts\/src\/crash-handler-browser-styles\.ts$/,
    why: 'the fatal-error overlay renders when the app and its stylesheets failed to load, so it carries its own look',
  },
  {
    path: /^libs\/infra-shared-ts\/src\/infra-render-style(?:-system)?\.ts$/,
    why: 'standalone HTML reports for operators, outside the app',
  },
  {
    path: /^libs\/infra-shared-ts\/src\/infra-logos\.ts$/,
    why: 'third-party brand marks keep their own colors',
  },
  {
    path: /^libs\/product-brand-shared-ts\/src\/synthetic-identity\.ts$/,
    why: 'artwork for synthetic test identities',
  },
  {
    path: /^pkgs\/ui-testing-solid-dom-shared-ts\/src\/serialize-dom-html\.ts$/,
    why: 'the page a DOM snapshot is drawn onto in tests',
  },
  {
    path: /^pkgs\/colors-shared-ts\/src\//,
    why: 'the color-math library that tokens and contrast checks are computed with',
  },
  {
    path: /^pkgs\/chess-board-root-harness-ts\/src\//,
    why: 'the colors an activity may choose, as the board-options spec states them',
  },
  {
    path: /^pkgs\/ui-root-harness-ts\/(?:scripts|storybook)\//,
    why: 'Storybook and evidence tooling',
  },
  {
    path: /^(?:libs\/tools-harness-ts\/scripts|pkgs\/sync-engine-harness-ts\/scripts|\.agents)\//,
    why: 'developer tooling output',
  },
];

const SOURCE = /\.(?:tsx?|css|html|svg|mjs|js)$/;
const NOT_SOURCE =
  /(?:^|\/)(?:tests?|node_modules|\.cache|dist|generated)\/|\.(?:test|spec)\.|\.d\.ts$|^(?:docs|specs)\//;

const RAW_COLOR =
  /#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?\b|\b(?:rgba?|hsla?|oklch|oklab)\(/;
const RAW_FACE = /font-family\s*:\s*(?!var\(|inherit|initial|unset)[^;\s]/;
const SHADOW_DECLARATION = /(?:box|text)-shadow\s*:\s*([^;}]*)/g;
const NO_SHADOW = /^(?:none|inherit|initial|unset|revert)\b/;

const THEME_ATTRIBUTE = /\bdata-theme\b/;
const COLOR_SCHEME_QUERY = /\bprefers-color-scheme\b/;
const THEME_STORAGE_KEY = /ui\.prefs\/color-scheme/;
const VIEW_TRANSITION_CSS = /(?:view-transition-name|::view-transition)/;
const START_VIEW_TRANSITION = /\bstartViewTransition\b/;
const VIEW_TRANSITION_OWNER =
  /^pkgs\/ui-root-client-ts\/src\/view-transition\.ts$/;

const LEAKS: readonly { name: string; test: RegExp }[] = [
  { name: 'raw color', test: RAW_COLOR },
  { name: 'raw font face', test: RAW_FACE },
  { name: 'theme attribute', test: THEME_ATTRIBUTE },
  { name: 'color-scheme media query', test: COLOR_SCHEME_QUERY },
  { name: 'theme storage key', test: THEME_STORAGE_KEY },
  { name: 'view-transition CSS', test: VIEW_TRANSITION_CSS },
];

export function isAestheticSource(path: string): boolean {
  return SOURCE.test(path) && !NOT_SOURCE.test(path);
}

export function isDesignOwner(path: string): boolean {
  return DESIGN_OWNERS.some((owner) => owner.test(path));
}

export function standaloneReason(path: string): string | undefined {
  return STANDALONE_SURFACES.find((surface) => surface.path.test(path))?.why;
}

export function boundaryHits(path: string, text: string): string[] {
  const out: string[] = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    for (const leak of LEAKS) {
      const match = leak.test.exec(lines[i] ?? '');
      if (match !== null)
        out.push(`${path}:${i + 1}: ${leak.name} "${match[0]}"`);
    }
  }
  for (const match of text.matchAll(SHADOW_DECLARATION)) {
    const value = (match[1] ?? '').trim();
    if (NO_SHADOW.test(value) || value.includes('var(')) continue;
    const line = text.slice(0, match.index).split('\n').length;
    out.push(`${path}:${line}: raw shadow "${value}"`);
  }
  return out;
}

export function boundaryViolations(
  files: readonly { path: string; text: string }[]
): string[] {
  return files
    .filter((file) => isAestheticSource(file.path))
    .filter((file) => !isDesignOwner(file.path))
    .filter((file) => standaloneReason(file.path) === undefined)
    .flatMap((file) => boundaryHits(file.path, file.text))
    .map(
      (hit) =>
        `${hit} — the look of the app lives in the design system: use a token or a component from @pkgs/ui-root-client-ts. A genuinely standalone surface is added to STANDALONE_SURFACES with the reason it cannot use them`
    );
}

export function viewTransitionApiViolations(
  files: readonly { path: string; text: string }[]
): string[] {
  const out: string[] = [];
  for (const file of files) {
    if (!isAestheticSource(file.path)) continue;
    if (VIEW_TRANSITION_OWNER.test(file.path)) continue;
    if (standaloneReason(file.path) !== undefined) continue;
    const lines = file.text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (START_VIEW_TRANSITION.test(lines[i] ?? '')) {
        out.push(
          `${file.path}:${i + 1}: direct startViewTransition usage — use @pkgs/ui-root-client-ts/view-transition instead`
        );
      }
    }
  }
  return out;
}
