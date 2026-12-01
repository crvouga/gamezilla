import { materialVariables } from '@pkgs/ui-root-shared-ts/document-palette';

export const THEME_CONTRACT: readonly string[] = materialVariables().map(
  ([name]) => name
);

const RECESSED_EDGE =
  'inset 0 0 0 var(--ui-ring-hairline) var(--ui-color-text-secondary)';

function flatValue(name: string): string {
  if (name === '--ui-elev-inset') return RECESSED_EDGE;
  if (name.startsWith('--ui-lighting-')) return '0';
  return 'none';
}

export function flatTheme(): ReadonlyMap<string, string> {
  return new Map(
    [...new Set(THEME_CONTRACT)].map((name) => [name, flatValue(name)])
  );
}

export function productionTheme(): ReadonlyMap<string, string> {
  return new Map(materialVariables().map(([name, value]) => [name, value]));
}
