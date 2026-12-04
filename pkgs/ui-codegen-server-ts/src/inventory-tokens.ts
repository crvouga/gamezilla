import type { CssVarFact, TokenFact } from './inventory-types';
import { walkBounded } from './inventory-walk';

type Node = { readonly [key: string]: unknown };

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const ALIAS = /^\{([^}]+)\}$/;

function valueText(value: unknown): string {
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function tokenFact(path: string, node: Node, inheritedType: string): TokenFact {
  const value = node['$value'];
  const alias =
    typeof value === 'string' ? (value.match(ALIAS)?.[1] ?? null) : null;
  return {
    path,
    type: typeof node['$type'] === 'string' ? node['$type'] : inheritedType,
    value: valueText(value),
    alias,
    description:
      typeof node['$description'] === 'string' ? node['$description'] : '',
  };
}

type Frame = {
  readonly node: Node;
  readonly path: readonly string[];
  readonly type: string;
};

function frameType(node: Node, inheritedType: string): string {
  return typeof node['$type'] === 'string' ? node['$type'] : inheritedType;
}

function childFrames(frame: Frame): Frame[] {
  if ('$value' in frame.node) return [];
  const type = frameType(frame.node, frame.type);
  return Object.entries(frame.node).flatMap(([key, child]) =>
    isNode(child) && !key.startsWith('$')
      ? [{ node: child, path: [...frame.path, key], type }]
      : []
  );
}

export function flattenTokens(tree: unknown): TokenFact[] {
  const out: TokenFact[] = [];
  const roots: Frame[] = isNode(tree)
    ? [{ node: tree, path: [], type: '' }]
    : [];
  walkBounded(roots, childFrames, (frame) => {
    if ('$value' in frame.node) {
      out.push(
        tokenFact(
          frame.path.join('.'),
          frame.node,
          frameType(frame.node, frame.type)
        )
      );
    }
  });
  return out;
}

export function readCssVars(css: string): CssVarFact[] {
  const out: CssVarFact[] = [];
  const blocks = css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .matchAll(/([^{}]+)\{([^{}]*)\}/g);
  for (const [, selector = '', body = ''] of blocks) {
    const block = selector.trim().replace(/\s+/g, ' ');
    for (const [, name = '', value = ''] of body.matchAll(
      /(--[\w-]+)\s*:\s*([^;]+);/g
    )) {
      out.push({ block, name, value: value.trim().replace(/\s+/g, ' ') });
    }
  }
  return out;
}
