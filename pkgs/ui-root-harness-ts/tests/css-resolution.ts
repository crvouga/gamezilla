import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderTokensCss } from '@pkgs/ui-root-shared-ts/css-vars';

export type Declaration = {
  readonly file: string;
  readonly selector: string;
  readonly property: string;
  readonly value: string;
};

const PACKAGES_ROOT = join(import.meta.dir, '..', '..');

export const DESIGN_SYSTEM_PACKAGES = [
  'ui-root-client-ts',
  'game-ui-client-ts',
  'game-board-ui-client-ts',
  'space-ui-client-ts',
  'chess-board-root-client-ts',
  'hearts-board-client-ts',
  'quoridor-board-client-ts',
  'sokoban-board-client-ts',
  'battleship-board-client-ts',
] as const;

function stylesheets(pkg: string): string[] {
  const root = join(PACKAGES_ROOT, pkg);
  return (readdirSync(root, { recursive: true }) as string[])
    .map(String)
    .filter(
      (file) =>
        file.endsWith('.css') &&
        !file.includes('node_modules') &&
        !file.endsWith('tokens.css') &&
        (file.startsWith('src/') || !file.includes('/'))
    )
    .map((file) => join(pkg, file));
}

function ruleDeclarations(
  file: string,
  selector: string,
  body: string
): Declaration[] {
  const out: Declaration[] = [];
  for (const line of body.split(';')) {
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const property = line.slice(0, colon).trim().toLowerCase();
    const value = line
      .slice(colon + 1)
      .trim()
      .replace(/\s+/g, ' ');
    if (property !== '' && value !== '') {
      out.push({ file, selector, property, value });
    }
  }
  return out;
}

function fileDeclarations(file: string): Declaration[] {
  const css = readFileSync(join(PACKAGES_ROOT, file), 'utf8').replace(
    /\/\*[\s\S]*?\*\//g,
    ''
  );
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap((rule) =>
    ruleDeclarations(
      file,
      (rule[1] ?? '').trim().replace(/\s+/g, ' '),
      rule[2] ?? ''
    )
  );
}

export function declarations(): readonly Declaration[] {
  return DESIGN_SYSTEM_PACKAGES.flatMap((pkg) =>
    stylesheets(pkg).flatMap(fileDeclarations)
  );
}

export function rootVariables(): Map<string, string> {
  const root = /:root\s*\{([^}]*)\}/.exec(renderTokensCss())?.[1] ?? '';
  const variables = new Map<string, string>();
  for (const match of root.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    variables.set(match[1] ?? '', (match[2] ?? '').trim());
  }
  return variables;
}

export function resolve(
  value: string,
  variables: ReadonlyMap<string, string>,
  depth = 0
): string {
  if (depth > 24) throw new Error(`circular custom property in ${value}`);
  return value.replace(
    /var\(\s*(--[\w-]+)\s*(?:,\s*((?:[^()]|\([^()]*\))*))?\)/g,
    (whole, name: string, fallback: string | undefined) => {
      const found = variables.get(name);
      if (found !== undefined) return resolve(found, variables, depth + 1);
      return fallback === undefined
        ? whole
        : resolve(fallback.trim(), variables, depth + 1);
    }
  );
}

export function shadowLayers(value: string): string[] {
  if (/^(?:none|initial|inherit|unset)$/.test(value.trim())) return [];
  return value.split(/,(?![^(]*\))/).map((layer) => layer.trim());
}
