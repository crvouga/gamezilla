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
  'design-system-client-ts',
  'game-sensory-client-ts',
  'game-coach-client-ts',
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
  return readdirSync(root, { recursive: true })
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

const MAX_SUBSTITUTION_PASSES = 25;

type SubstitutionPass = { text: string; substituted: boolean };

function substitutePass(
  value: string,
  variables: ReadonlyMap<string, string>
): SubstitutionPass {
  let substituted = false;
  const text = value.replace(
    /var\(\s*(--[\w-]+)\s*(?:,\s*((?:[^()]|\([^()]*\))*))?\)/g,
    (whole, name: string, fallback: string | undefined) => {
      const found = variables.get(name);
      if (found !== undefined) {
        substituted = true;
        return found;
      }
      if (fallback === undefined) return whole;
      substituted = true;
      return fallback.trim();
    }
  );
  return { text, substituted };
}

export function resolve(
  value: string,
  variables: ReadonlyMap<string, string>
): string {
  let current = value;
  for (let pass = 0; pass < MAX_SUBSTITUTION_PASSES; pass++) {
    const step = substitutePass(current, variables);
    if (!step.substituted) return step.text;
    current = step.text;
  }
  throw new Error(`circular custom property in ${value}`);
}

export function shadowLayers(value: string): string[] {
  if (/^(?:none|initial|inherit|unset)$/.test(value.trim())) return [];
  return value.split(/,(?![^(]*\))/).map((layer) => layer.trim());
}
