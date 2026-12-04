import ts from 'typescript';
import {
  type Capability,
  LOCAL_TIME_METHODS,
  LOCALE_METHODS,
} from './determinism-catalog';
import {
  isModuleLoader,
  literalText,
  type Resolver,
  resolvePath,
  unwrap,
} from './determinism-path-resolver';

function dateCallArgs(node: ts.Node): number | undefined {
  const parent = node.parent;
  if (
    (ts.isNewExpression(parent) || ts.isCallExpression(parent)) &&
    parent.expression === node
  )
    return parent.arguments?.length ?? 0;
  return undefined;
}

function dateCallUse(
  node: ts.Expression,
  args: number | undefined
): [Capability, string] | undefined {
  const constructed = ts.isNewExpression(node.parent);
  if (args === undefined) return ['clock', 'Date used as a value'];
  if (args === 0) return ['clock', constructed ? 'new Date()' : 'Date()'];
  if (args >= 2 && constructed)
    return ['locale', 'new Date(year, month, …) reads the local time zone'];
  return constructed ? undefined : ['clock', 'Date(value) renders the clock'];
}

export function dateUse(node: ts.Expression): [Capability, string] | undefined {
  const parent = node.parent;
  if (ts.isPropertyAccessExpression(parent) && parent.expression === node)
    return undefined;
  if (ts.isElementAccessExpression(parent) && parent.expression === node)
    return ['clock', 'Date[computed]'];
  if (
    ts.isBinaryExpression(parent) &&
    parent.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword
  )
    return undefined;
  return dateCallUse(node, dateCallArgs(node));
}

function isUndefinedLiteral(node: ts.Expression | undefined): boolean {
  if (node === undefined) return false;
  const inner = unwrap(node);
  return ts.isIdentifier(inner) && inner.text === 'undefined';
}

function hasTimeZone(argument: ts.Expression | undefined): boolean {
  if (argument === undefined) return false;
  const options = unwrap(argument);
  if (!ts.isObjectLiteralExpression(options))
    return !isUndefinedLiteral(options);
  return options.properties.some(
    (property) =>
      ts.isSpreadAssignment(property) ||
      (property.name !== undefined &&
        (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) &&
        property.name.text === 'timeZone')
  );
}

export function intlUse(
  path: string,
  call: ts.CallExpression | ts.NewExpression
): string | undefined {
  const args = call.arguments ?? [];
  if (!path.startsWith('Intl.')) return undefined;
  const member = path.slice('Intl.'.length);
  if (member === 'DateTimeFormat')
    return hasTimeZone(args[1])
      ? undefined
      : 'Intl.DateTimeFormat without an explicit locale and timeZone';
  if (/^(getCanonicalLocales|supportedValuesOf)$/.test(member))
    return undefined;
  return args.length === 0 || isUndefinedLiteral(args[0])
    ? `Intl.${member} without an explicit locale`
    : undefined;
}

function missingLocale(
  call: ts.CallExpression,
  method: string,
  needed: number
): boolean {
  return (
    call.arguments.length < needed ||
    isUndefinedLiteral(call.arguments[0]) ||
    (needed === 2 &&
      method.startsWith('toLocale') &&
      !hasTimeZone(call.arguments[1]))
  );
}

export function localeMethodUse(call: ts.CallExpression): string | undefined {
  const callee = unwrap(call.expression);
  if (!ts.isPropertyAccessExpression(callee)) return undefined;
  const method = callee.name.text;
  if (LOCAL_TIME_METHODS.has(method))
    return `${method}() reads the local time zone — use the UTC variant`;
  const needed = LOCALE_METHODS.get(method);
  if (needed === undefined || !missingLocale(call, method, needed))
    return undefined;
  return method === 'localeCompare' || method.endsWith('Case')
    ? `${method}() without an explicit locale`
    : `${method}() without an explicit locale and timeZone`;
}

const DYNAMIC_CALLEES: ReadonlySet<string> = new Set(['eval', 'Function']);

export function dynamicCodeUse(
  call: ts.CallExpression | ts.NewExpression,
  resolver: Resolver
): string | undefined {
  const path = resolvePath(call.expression, resolver);
  if (path !== undefined && DYNAMIC_CALLEES.has(path))
    return `${path}() compiles code at runtime`;
  if (!ts.isCallExpression(call)) return undefined;
  const callee = unwrap(call.expression);
  if (!isModuleLoader(callee, resolver.checker)) return undefined;
  if (call.arguments[0] === undefined) return undefined;
  return literalText(call.arguments[0]) === undefined
    ? 'a computed module specifier hides the dependency'
    : undefined;
}
