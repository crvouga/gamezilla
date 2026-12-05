import type { TokenTree } from './design-tokens';
import { aliasPath, isTokenTree } from './design-tokens';

export const TOKEN_TYPES = [
  'color',
  'dimension',
  'fontFamily',
  'fontWeight',
  'duration',
  'cubicBezier',
  'number',
  'shadow',
  'typography',
] as const;
export type TokenType = (typeof TOKEN_TYPES)[number];

export type TokenIssue = { readonly path: string; readonly message: string };

type FlatToken = {
  readonly path: string;
  readonly value: unknown;
  readonly type: string | undefined;
};

const GROUP_KEYS = new Set(['$type', '$description', '$extensions']);
const TOKEN_KEYS = new Set(['$value', '$type', '$description', '$extensions']);
const NAME_FORBIDDEN = /[{}.]/;
const ALIAS_DEPTH_MAX = 16;

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isQuantity(value: unknown, units: readonly string[]): boolean {
  return (
    isTokenTree(value) &&
    isNumber(value['value']) &&
    typeof value['unit'] === 'string' &&
    units.includes(value['unit'])
  );
}

function isColor(value: unknown): boolean {
  if (!isTokenTree(value) || typeof value['colorSpace'] !== 'string') {
    return false;
  }
  const components = value['components'];
  const alpha = value['alpha'];
  return (
    Array.isArray(components) &&
    components.length === 3 &&
    components.every((item) => isNumber(item) || item === 'none') &&
    (alpha === undefined || (isNumber(alpha) && alpha >= 0 && alpha <= 1))
  );
}

function isCubicBezier(value: unknown): boolean {
  if (!Array.isArray(value) || value.length !== 4 || !value.every(isNumber)) {
    return false;
  }
  const [x1, , x2] = value;
  return [x1, x2].every((x) => x !== undefined && x >= 0 && x <= 1);
}

function isFontFamily(value: unknown): boolean {
  if (typeof value === 'string') return value.length > 0;
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((item) => typeof item === 'string' && item.length > 0)
  );
}

function isShadow(value: unknown): boolean {
  if (!isTokenTree(value)) return false;
  if ('inset' in value && typeof value['inset'] !== 'boolean') return false;
  const color = value['color'];
  return (
    (isColor(color) || aliasPath(color) !== undefined) &&
    ['offsetX', 'offsetY', 'blur', 'spread'].every((key) =>
      isQuantity(value[key], ['px', 'rem'])
    )
  );
}

const TYPOGRAPHY_PARTS = [
  'fontFamily',
  'fontSize',
  'fontWeight',
  'lineHeight',
] as const;

function isTypography(value: unknown): boolean {
  if (!isTokenTree(value)) return false;
  return TYPOGRAPHY_PARTS.every((part) => aliasPath(value[part]) !== undefined);
}

const VALUE_VERIFICATIONS: Readonly<
  Record<TokenType, (value: unknown) => boolean>
> = {
  color: isColor,
  dimension: (value) => isQuantity(value, ['px', 'rem']),
  fontFamily: isFontFamily,
  fontWeight: (value) =>
    (isNumber(value) && value >= 1 && value <= 1000) ||
    (typeof value === 'string' && value.length > 0),
  duration: (value) => isQuantity(value, ['ms', 's']),
  cubicBezier: isCubicBezier,
  number: isNumber,
  shadow: (value) =>
    Array.isArray(value)
      ? value.length > 0 && value.every(isShadow)
      : isShadow(value),
  typography: isTypography,
};

function isTokenType(type: string | undefined): type is TokenType {
  return TOKEN_TYPES.includes(type ?? '');
}

function checkKeys(
  node: TokenTree,
  path: string,
  allowed: ReadonlySet<string>,
  issues: TokenIssue[]
): void {
  for (const key of Object.keys(node)) {
    if (key.startsWith('$') && !allowed.has(key)) {
      issues.push({ path, message: `unknown property ${key}` });
    }
  }
}

type Flat = {
  readonly tokens: Map<string, FlatToken>;
  readonly issues: TokenIssue[];
};

type PendingNode = {
  readonly name: string | undefined;
  readonly path: string;
  readonly node: unknown;
  readonly inherited: string | undefined;
};

const TOKEN_TREE_NODE_MAX = 100_000;

function declaredType(
  node: TokenTree,
  path: string,
  out: Flat
): string | undefined {
  const own = node['$type'];
  if (own !== undefined && typeof own !== 'string') {
    out.issues.push({ path, message: '$type must be a string' });
  }
  return typeof own === 'string' ? own : undefined;
}

function flattenToken(
  node: TokenTree,
  path: string,
  type: string | undefined,
  out: Flat
): void {
  checkKeys(node, path, TOKEN_KEYS, out.issues);
  for (const key of Object.keys(node)) {
    if (!key.startsWith('$')) {
      out.issues.push({ path, message: `a token cannot hold ${key}` });
    }
  }
  out.tokens.set(path, { path, value: node['$value'], type });
}

function childrenOf(
  node: TokenTree,
  path: string,
  type: string | undefined,
  out: Flat
): PendingNode[] {
  checkKeys(node, path, GROUP_KEYS, out.issues);
  const children = Object.keys(node).filter((key) => !key.startsWith('$'));
  if (children.length === 0 && path !== '') {
    out.issues.push({ path, message: 'a leaf must have a $value' });
  }
  return children.map((name) => ({
    name,
    path: path === '' ? name : `${path}.${name}`,
    node: node[name],
    inherited: type,
  }));
}

function visitNode(
  node: TokenTree,
  path: string,
  inherited: string | undefined,
  out: Flat
): readonly PendingNode[] {
  const type = declaredType(node, path, out) ?? inherited;
  if ('$value' in node) {
    flattenToken(node, path, type, out);
    return [];
  }
  return childrenOf(node, path, type, out);
}

function visitPending(entry: PendingNode, out: Flat): readonly PendingNode[] {
  if (entry.name !== undefined && NAME_FORBIDDEN.test(entry.name)) {
    out.issues.push({ path: entry.path, message: 'name contains { } or .' });
  }
  if (!isTokenTree(entry.node)) {
    out.issues.push({ path: entry.path, message: 'a leaf needs a $value' });
    return [];
  }
  return visitNode(entry.node, entry.path, entry.inherited, out);
}

function flatten(tree: TokenTree, out: Flat): void {
  const pending: PendingNode[] = [
    { name: undefined, path: '', node: tree, inherited: undefined },
  ];
  for (let visits = 0; visits < TOKEN_TREE_NODE_MAX; visits++) {
    const next = pending.pop();
    if (next === undefined) return;
    pending.push(...[...visitPending(next, out)].reverse());
  }
  if (pending.length === 0) return;
  throw new Error(
    `design token tree has more than ${TOKEN_TREE_NODE_MAX} nodes`
  );
}

type Resolved = { readonly value: unknown; readonly type: string | undefined };

function resolve(
  token: FlatToken,
  tokens: ReadonlyMap<string, FlatToken>
): Resolved | string {
  let current = token;
  for (let depth = 0; depth < ALIAS_DEPTH_MAX; depth++) {
    const path = aliasPath(current.value);
    if (path === undefined) {
      return { value: current.value, type: token.type ?? current.type };
    }
    const target = tokens.get(path);
    if (target === undefined) return `alias {${path}} names no token`;
    if (
      token.type !== undefined &&
      target.type !== undefined &&
      target.type !== token.type
    ) {
      return `alias {${path}} is a ${target.type}, not a ${token.type}`;
    }
    current = target;
  }
  return 'alias is circular';
}

export function validateDesignTokens(tree: unknown): readonly TokenIssue[] {
  if (!isTokenTree(tree)) return [{ path: '', message: 'not an object' }];
  const out: Flat = { tokens: new Map(), issues: [] };
  flatten(tree, out);
  const issues = out.issues;
  for (const token of out.tokens.values()) {
    const resolved = resolve(token, out.tokens);
    if (typeof resolved === 'string') {
      issues.push({ path: token.path, message: resolved });
    } else if (!isTokenType(resolved.type)) {
      issues.push({
        path: token.path,
        message: `no resolvable $type (${String(resolved.type)})`,
      });
    } else if (!VALUE_VERIFICATIONS[resolved.type](resolved.value)) {
      issues.push({
        path: token.path,
        message: `$value is not a ${resolved.type}`,
      });
    }
  }
  return issues;
}

export function designTokenPaths(tree: unknown): readonly string[] {
  if (!isTokenTree(tree)) return [];
  const out: Flat = { tokens: new Map(), issues: [] };
  flatten(tree, out);
  return [...out.tokens.keys()];
}
