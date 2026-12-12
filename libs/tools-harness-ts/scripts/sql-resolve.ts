import ts from 'typescript';
import { isFixtureSqlPath } from './sql-boundary';

export type SqlIssue = {
  readonly path: string;
  readonly line: number;
  readonly rule: string;
  readonly detail: string;
};

export type SqlStatement = {
  readonly path: string;
  readonly line: number;
  readonly sql: string;
  readonly engine: boolean;
};

type Kind =
  | 'sql'
  | 'ident'
  | 'idents'
  | 'raw'
  | 'unsafe'
  | 'join'
  | 'bulk'
  | 'empty';

type Binding =
  | { readonly kind: Kind }
  | { readonly kind: 'list'; readonly values: readonly string[] }
  | { readonly kind: 'text'; readonly value: string }
  | { readonly kind: 'value' }
  | { readonly kind: 'table'; readonly name: string }
  | { readonly kind: 'tables'; readonly names: readonly string[] }
  | { readonly kind: 'fragment'; readonly sql: string }
  | { readonly kind: 'bad'; readonly rule: string; readonly detail: string };

type Resolved =
  | { readonly kind: 'value' }
  | { readonly kind: 'literal'; readonly value: string }
  | { readonly kind: 'literals'; readonly values: readonly string[] }
  | { readonly kind: 'table'; readonly name: string }
  | { readonly kind: 'tables'; readonly names: readonly string[] }
  | { readonly kind: 'sqls'; readonly sqls: readonly string[] }
  | { readonly kind: 'bad'; readonly rule: string; readonly detail: string };

const SQL_SPEC = '@pkgs/sql-root-shared-ts/sql';
const SQL_FILE = 'pkgs/sql-root-shared-ts/src/sql.ts';
const SQL_REHYDRATE = new Set([
  SQL_FILE,
  'libs/app-root-shared-ts/src/wrap-sql-client.ts',
  'libs/app-root-shared-ts/src/test-local-sql.ts',
  'pkgs/sync-engine-client-ts/src/local-scope-hash.ts',
  'pkgs/sync-engine-shared-ts/src/managed-columns.ts',
  'pkgs/sql-client-sqlite-web-shared-ts/src/sql-wire.ts',
  'pkgs/sql-client-sqlite-web-client-ts/src/sql-host-entry.ts',
]);
const DRIVERS = new Set(['bun:sqlite', 'better-sqlite3', 'pg', 'postgres']);
const EXEC_METHODS = new Set(['query', 'run', 'exec', 'prepare', 'all', 'get']);
const IDENT_TEXT = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$/;
const STATEMENT = /^(?:select|insert|update|delete|with)\b/i;
const LIST_FAN_LIMIT = 16;

type FileFacts = {
  readonly path: string;
  readonly source: ts.SourceFile;
  readonly exports: ReadonlyMap<string, Binding>;
};

type InlinableFn = ts.FunctionDeclaration | ts.ArrowFunction | ts.FunctionExpression;

export type DiscoverInput = {
  readonly sources: readonly { readonly path: string; readonly text: string }[];
  readonly read: (path: string) => string | null;
  readonly engine: (path: string) => boolean;
};

function lineOf(source: ts.SourceFile, node: ts.Node): number {
  return source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
}

function issue(
  path: string,
  source: ts.SourceFile,
  node: ts.Node,
  rule: string,
  detail: string
): SqlIssue {
  return { path, line: lineOf(source, node), rule, detail };
}

function normalize(path: string): string {
  const parts: string[] = [];
  for (const part of path.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return parts.join('/');
}

function unwrap(expr: ts.Expression): ts.Expression {
  let current = expr;
  for (;;) {
    if (ts.isParenthesizedExpression(current) || ts.isAsExpression(current) || ts.isSatisfiesExpression(current)) {
      current = current.expression;
      continue;
    }
    if (ts.isNonNullExpression(current)) {
      current = current.expression;
      continue;
    }
    return current;
  }
}

function fan(left: readonly string[], right: readonly string[]): string[] {
  const out: string[] = [];
  for (const prefix of left)
    for (const suffix of right) out.push(`${prefix}${suffix}`);
  return out;
}

export function discoverSql(input: DiscoverInput): {
  readonly statements: readonly SqlStatement[];
  readonly issues: readonly SqlIssue[];
} {
  const texts = new Map<string, string>();
  for (const source of input.sources) texts.set(source.path, source.text);
  const facts = new Map<string, FileFacts>();
  const loading = new Set<string>();
  const statements: SqlStatement[] = [];
  const issues: SqlIssue[] = [];
  const fnsByFile = new Map<string, Map<string, InlinableFn>>();
  const fnsByName = new Map<string, InlinableFn[]>();
  const returnsSql = new WeakMap<InlinableFn, boolean>();
  const inlineStack = new Set<string>();
  let inlinePath = '';

  function readFile(path: string): string | null {
    return texts.get(path) ?? input.read(path);
  }

  function resolveSpecifier(from: string, spec: string): string | null {
    if (spec === SQL_SPEC) return SQL_FILE;
    if (spec.startsWith('.')) {
      const slash = from.lastIndexOf('/');
      const base = normalize(`${slash < 0 ? '' : from.slice(0, slash)}/${spec}`);
      for (const suffix of ['', '.ts', '.tsx', '/index.ts', '/index.tsx']) {
        const candidate = `${base}${suffix}`;
        if (readFile(candidate) !== null) return candidate;
      }
      return null;
    }
    if (!spec.startsWith('@')) return null;
    const slash = spec.indexOf('/');
    if (slash < 0) return null;
    const name = spec.slice(slash + 1);
    const sub = name.indexOf('/');
    const pkg = sub < 0 ? name : name.slice(0, sub);
    const rest = sub < 0 ? 'index' : name.slice(sub + 1);
    for (const root of ['pkgs', 'libs', 'apps']) {
      for (const suffix of ['.ts', '.tsx', '/index.ts', '/index.tsx']) {
        const candidate = `${root}/${pkg}/src/${rest}${suffix}`;
        if (readFile(candidate) !== null) return candidate;
      }
    }
    return null;
  }

  function moduleFacts(path: string): FileFacts | null {
    const cached = facts.get(path);
    if (cached !== undefined) return cached;
    if (loading.has(path)) return null;
    const text = readFile(path);
    if (text === null) return null;
    loading.add(path);
    const previousPath = inlinePath;
    inlinePath = path;
    const source = ts.createSourceFile(
      path,
      text,
      ts.ScriptTarget.Latest,
      true,
      path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
    );
    registerFns(path, source);
    const exports = new Map<string, Binding>();
    const local = new Map<string, Binding>();
    for (const statement of source.statements) {
      if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
        const resolved = resolveSpecifier(path, statement.moduleSpecifier.text);
        const imported = resolved === null ? null : moduleFacts(resolved);
        const clause = statement.importClause;
        if (clause === undefined || imported === null) continue;
        if (clause.name !== undefined) {
          const binding = imported.exports.get('default');
          if (binding !== undefined) local.set(clause.name.text, binding);
        }
        const named = clause.namedBindings;
        if (named !== undefined && ts.isNamedImports(named)) {
          for (const element of named.elements) {
            const binding = imported.exports.get(element.propertyName?.text ?? element.name.text);
            if (binding !== undefined) local.set(element.name.text, binding);
          }
        }
      }
      if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (!ts.isIdentifier(declaration.name) || declaration.initializer === undefined)
            continue;
          const binding = evalExpr(declaration.initializer, local, new Map(), false);
          if (binding === null || binding.kind === 'value') continue;
          const stored = storedBinding(binding);
          if (stored !== null) local.set(declaration.name.text, stored);
        }
      }
    }
    for (const statement of source.statements) {
      if (
        ts.isExportDeclaration(statement) &&
        statement.exportClause !== undefined &&
        ts.isNamedExports(statement.exportClause)
      ) {
        const from = statement.moduleSpecifier;
        const imported =
          from !== undefined && ts.isStringLiteral(from)
            ? moduleFacts(resolveSpecifier(path, from.text) ?? '')
            : null;
        for (const element of statement.exportClause.elements) {
          const localName = element.propertyName?.text ?? element.name.text;
          const binding =
            imported?.exports.get(localName) ?? local.get(localName);
          if (binding !== undefined) exports.set(element.name.text, binding);
        }
      }
      if (
        ts.isFunctionDeclaration(statement) &&
        statement.name !== undefined &&
        statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword)
      ) {
        if (statement.name.text === 'sql' && path === SQL_FILE)
          exports.set('default', { kind: 'sql' });
      }
      if (!ts.isVariableStatement(statement)) continue;
      const exported = statement.modifiers?.some(
        (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword
      );
      if (exported !== true) continue;
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name)) continue;
        const binding = local.get(declaration.name.text);
        if (binding !== undefined) exports.set(declaration.name.text, binding);
      }
    }
    if (path === SQL_FILE) {
      exports.set('default', { kind: 'sql' });
      exports.set('sql', { kind: 'sql' });
      exports.set('ident', { kind: 'ident' });
      exports.set('idents', { kind: 'idents' });
      exports.set('raw', { kind: 'raw' });
      exports.set('unsafe', { kind: 'unsafe' });
      exports.set('join', { kind: 'join' });
      exports.set('bulk', { kind: 'bulk' });
      exports.set('empty', { kind: 'empty' });
    }
    const file = { path, source, exports };
    facts.set(path, file);
    loading.delete(path);
    inlinePath = previousPath;
    return file;
  }

  function registerFns(path: string, source: ts.SourceFile): void {
    if (fnsByFile.has(path)) return;
    const local = new Map<string, InlinableFn>();
    const add = (name: string, fn: InlinableFn): void => {
      local.set(name, fn);
      const found = fnsByName.get(name);
      if (found === undefined) fnsByName.set(name, [fn]);
      else found.push(fn);
    };
    for (const statement of source.statements) {
      if (ts.isFunctionDeclaration(statement) && statement.name !== undefined)
        add(statement.name.text, statement);
      if (!ts.isVariableStatement(statement)) continue;
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name) || declaration.initializer === undefined) continue;
        const initializer = declaration.initializer;
        if (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer))
          add(declaration.name.text, initializer);
      }
    }
    fnsByFile.set(path, local);
  }

  function storedBinding(resolved: Resolved): Binding | null {
    if (resolved.kind === 'bad')
      return { kind: 'bad', rule: resolved.rule, detail: resolved.detail };
    if (resolved.kind === 'literal') return { kind: 'text', value: resolved.value };
    if (resolved.kind === 'literals') return { kind: 'list', values: resolved.values };
    if (resolved.kind === 'value') return { kind: 'value' };
    if (resolved.kind === 'table') return { kind: 'table', name: resolved.name };
    if (resolved.kind === 'tables') return { kind: 'tables', names: resolved.names };
    if (resolved.kind === 'sqls' && resolved.sqls.length === 1) {
      const sql = resolved.sqls[0];
      return sql === undefined ? null : { kind: 'fragment', sql };
    }
    return null;
  }

  function literalValues(resolved: Resolved): readonly string[] | null {
    if (resolved.kind === 'literal') return [resolved.value];
    if (resolved.kind === 'literals') return resolved.values;
    return null;
  }

  function loopValues(resolved: Resolved | null): readonly string[] | null {
    if (resolved === null) return null;
    if (resolved.kind === 'table') return [resolved.name];
    if (resolved.kind === 'tables') return resolved.names;
    return literalValues(resolved);
  }

  function staticTemplate(
    node: ts.TemplateExpression,
    env: ReadonlyMap<string, Binding>,
    loops: ReadonlyMap<string, readonly string[]>,
    engine: boolean
  ): Resolved {
    let text = node.head.text;
    for (const span of node.templateSpans) {
      const resolved = evalExpr(span.expression, env, loops, engine);
      if (resolved?.kind !== 'literal') return { kind: 'value' };
      text += resolved.value + span.literal.text;
    }
    return { kind: 'literal', value: text };
  }

  function propertyName(
    node: ts.PropertyAccessExpression,
    env: ReadonlyMap<string, Binding>,
    loops: ReadonlyMap<string, readonly string[]>,
    engine: boolean
  ): Resolved | null {
    if (node.name.text !== 'name') return null;
    const object = evalExpr(node.expression, env, loops, engine);
    if (object?.kind === 'table') return { kind: 'literal', value: object.name };
    if (object?.kind === 'literal' && IDENT_TEXT.test(object.value)) return object;
    if (object?.kind === 'literals' && object.values.every((value) => IDENT_TEXT.test(value)))
      return object;
    return null;
  }

  function objectStringProp(node: ts.ObjectLiteralExpression, name: string): string | null {
    for (const property of node.properties) {
      if (!ts.isPropertyAssignment(property)) continue;
      const key = property.name;
      const keyName = ts.isIdentifier(key)
        ? key.text
        : ts.isStringLiteral(key)
          ? key.text
          : null;
      if (keyName !== name) continue;
      const value = unwrap(property.initializer);
      return ts.isStringLiteral(value) ? value.text : null;
    }
    return null;
  }

  function definedTable(node: ts.CallExpression): Resolved | null {
    const callee = unwrap(node.expression);
    if (!ts.isIdentifier(callee) || callee.text !== 'defineTable') return null;
    const argument = node.arguments[0];
    if (argument === undefined) return null;
    const object = unwrap(argument);
    if (!ts.isObjectLiteralExpression(object)) return null;
    const name = objectStringProp(object, 'name');
    if (name === null || !IDENT_TEXT.test(name)) return null;
    return { kind: 'table', name };
  }

  function pushResolved(
    resolved: Resolved | null,
    strings: string[],
    tables: string[]
  ): boolean {
    if (resolved === null) return false;
    if (resolved.kind === 'literal') {
      strings.push(resolved.value);
      return true;
    }
    if (resolved.kind === 'literals') {
      strings.push(...resolved.values);
      return true;
    }
    if (resolved.kind === 'table') {
      tables.push(resolved.name);
      return true;
    }
    if (resolved.kind === 'tables') {
      tables.push(...resolved.names);
      return true;
    }
    return false;
  }

  function evalCollection(
    node: ts.ArrayLiteralExpression,
    env: ReadonlyMap<string, Binding>,
    loops: ReadonlyMap<string, readonly string[]>,
    engine: boolean
  ): Resolved | null {
    const strings: string[] = [];
    const tables: string[] = [];
    for (const element of node.elements) {
      const expr = ts.isSpreadElement(element) ? element.expression : element;
      if (!ts.isExpression(expr)) return null;
      if (!pushResolved(evalExpr(expr, env, loops, engine), strings, tables)) return null;
      if (strings.length > 0 && tables.length > 0) return null;
    }
    if (tables.length > 0) return { kind: 'tables', names: tables };
    return { kind: 'literals', values: strings };
  }

  function mappedLiterals(
    node: ts.CallExpression,
    env: ReadonlyMap<string, Binding>,
    loops: ReadonlyMap<string, readonly string[]>,
    engine: boolean
  ): Resolved | null {
    if (!ts.isPropertyAccessExpression(node.expression) || node.expression.name.text !== 'map')
      return null;
    const callback = node.arguments[0];
    if (
      callback === undefined ||
      (!ts.isArrowFunction(callback) && !ts.isFunctionExpression(callback))
    )
      return null;
    const parameter = callback.parameters[0];
    if (parameter === undefined || !ts.isIdentifier(parameter.name)) return null;
    const samples = loopValues(evalExpr(node.expression.expression, env, loops, engine));
    if (samples === null || samples.length === 0 || samples.length > 64) return null;
    const values: string[] = [];
    for (const sample of samples) {
      const next = new Map(env);
      next.set(parameter.name.text, { kind: 'text', value: sample });
      const body = callbackBody(callback, next, loops, engine);
      const literals = body === null || body.kind === 'bad' ? null : literalValues(body);
      const value = literals?.length === 1 ? literals[0] : undefined;
      if (value === undefined) return null;
      values.push(value);
    }
    return { kind: 'literals', values };
  }

  function mappedRepresentative(
    node: ts.CallExpression,
    env: ReadonlyMap<string, Binding>,
    loops: ReadonlyMap<string, readonly string[]>,
    engine: boolean
  ): Resolved | null {
    const callback = mapCallback(node);
    const target = node.expression;
    if (callback === null || !ts.isPropertyAccessExpression(target)) return null;
    const samples = loopValues(evalExpr(target.expression, env, loops, engine));
    if (samples !== null) return null;
    const parameter = callback.parameters[0];
    if (parameter === undefined || !ts.isIdentifier(parameter.name)) return null;
    const next = new Map(env);
    next.set(parameter.name.text, { kind: 'value' });
    const body = callbackBody(callback, next, loops, engine);
    if (body?.kind === 'bad') return body;
    if (body?.kind === 'sqls')
      return { kind: 'sqls', sqls: body.sqls.slice(0, 1) };
    if (body === null && callbackBuildsSql(callback)) return null;
    if (
      body === null ||
      body.kind === 'value' ||
      body.kind === 'literal' ||
      body.kind === 'literals'
    )
      return { kind: 'value' };
    return null;
  }

  function mapCallback(
    node: ts.CallExpression
  ): ts.ArrowFunction | ts.FunctionExpression | null {
    if (!ts.isPropertyAccessExpression(node.expression) || node.expression.name.text !== 'map')
      return null;
    const callback = node.arguments[0];
    if (callback === undefined) return null;
    if (!ts.isArrowFunction(callback) && !ts.isFunctionExpression(callback)) return null;
    return callback;
  }

  function callbackBuildsSql(callback: ts.ArrowFunction | ts.FunctionExpression): boolean {
    const names = new Set(['sql', 'join', 'bulk', 'raw', 'unsafe', 'ident', 'idents']);
    let found = false;
    const visit = (node: ts.Node): void => {
      if (found) return;
      if (ts.isTaggedTemplateExpression(node)) found = true;
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        names.has(node.expression.text)
      )
        found = true;
      ts.forEachChild(node, visit);
    };
    visit(callback);
    return found;
  }

  function evalExpr(
    expr: ts.Expression,
    env: ReadonlyMap<string, Binding>,
    loops: ReadonlyMap<string, readonly string[]>,
    engine: boolean
  ): Resolved | null {
    const node = unwrap(expr);
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
      return { kind: 'literal', value: node.text };
    if (
      ts.isNumericLiteral(node) ||
      node.kind === ts.SyntaxKind.TrueKeyword ||
      node.kind === ts.SyntaxKind.FalseKeyword ||
      node.kind === ts.SyntaxKind.NullKeyword
    )
      return { kind: 'value' };
    if (ts.isTemplateExpression(node)) return staticTemplate(node, env, loops, engine);
    if (ts.isPropertyAccessExpression(node)) {
      const named = propertyName(node, env, loops, engine);
      if (named !== null) return named;
    }
    if (ts.isIdentifier(node)) {
      const loop = loops.get(node.text);
      if (loop !== undefined) return { kind: 'literals', values: loop };
      const binding = env.get(node.text);
      if (binding === undefined) return null;
      if (binding.kind === 'text') return { kind: 'literal', value: binding.value };
      if (binding.kind === 'value') return { kind: 'value' };
      if (binding.kind === 'list') return { kind: 'literals', values: binding.values };
      if (binding.kind === 'table') return { kind: 'table', name: binding.name };
      if (binding.kind === 'tables') return { kind: 'tables', names: binding.names };
      if (binding.kind === 'fragment') return { kind: 'sqls', sqls: [binding.sql] };
      if (binding.kind === 'empty') return { kind: 'sqls', sqls: [''] };
      if (binding.kind === 'bad')
        return { kind: 'bad', rule: binding.rule, detail: binding.detail };
      return null;
    }
    if (ts.isArrayLiteralExpression(node)) return evalCollection(node, env, loops, engine);
    if (ts.isConditionalExpression(node)) {
      const whenTrue = evalExpr(node.whenTrue, env, loops, engine);
      const whenFalse = evalExpr(node.whenFalse, env, loops, engine);
      if (whenTrue === null || whenFalse === null) return null;
      if (whenTrue.kind === 'bad') return whenTrue;
      if (whenFalse.kind === 'bad') return whenFalse;
      if (whenTrue.kind === 'sqls' && whenFalse.kind === 'sqls')
        return { kind: 'sqls', sqls: [...whenTrue.sqls, ...whenFalse.sqls] };
      const left = literalValues(whenTrue);
      const right = literalValues(whenFalse);
      if (left !== null && right !== null)
        return { kind: 'literals', values: [...left, ...right] };
      if (whenTrue.kind === 'value' && whenFalse.kind === 'value')
        return { kind: 'value' };
      return {
        kind: 'bad',
        rule: 'sql-opaque-fragment',
        detail: 'conditional SQL mixes values and fragments',
      };
    }
    if (ts.isTaggedTemplateExpression(node)) {
      const tag = tagKind(node.tag, env);
      if (tag !== 'sql') return null;
      return templateText(node.template, env, loops, engine);
    }
    if (!ts.isCallExpression(node)) return null;
    const defined = definedTable(node);
    if (defined !== null) return defined;
    const mapped = mappedLiterals(node, env, loops, engine);
    if (mapped !== null) return mapped;
    const representative = mappedRepresentative(node, env, loops, engine);
    if (representative !== null) return representative;
    const called = tagKind(node.expression, env);
    if (called === null) return inlineCall(node, env, loops, engine);
    if (called === 'empty') return { kind: 'sqls', sqls: [''] };
    if (called === 'join' || called === 'bulk')
      return evalListCall(node, env, loops, engine, called);
    if (called === 'ident' || called === 'idents' || called === 'raw' || called === 'unsafe') {
      const argument = node.arguments[0];
      if (argument === undefined)
        return { kind: 'bad', rule: 'sql-dynamic-ident', detail: `${called}() needs an argument` };
      const resolved = evalExpr(argument, env, loops, engine);
      const literals = resolved === null || resolved.kind === 'bad' ? null : literalValues(resolved);
      if (called === 'raw' || called === 'unsafe') {
        const rule = called === 'raw' ? 'sql-raw' : 'sql-unsafe';
        if (literals === null || literals.length === 0)
          return {
            kind: 'bad',
            rule,
            detail: `${called}() argument is not static SQL text. Use ident() or idents() for names.`,
          };
        if (engine) return { kind: 'sqls', sqls: [...literals] };
        return {
          kind: 'bad',
          rule,
          detail: `${called}() builds SQL from a string. Use ident() or idents() for names, and keep engine SQL in an engine-boundary file.`,
        };
      }
      if (engine && (literals === null || literals.some((value) => !IDENT_TEXT.test(value))))
        return { kind: 'sqls', sqls: ['dynamic_name'] };
      if (resolved === null || resolved.kind === 'bad')
        return (
          resolved ?? {
            kind: 'bad',
            rule: 'sql-dynamic-ident',
            detail: `${called}() argument is not a static identifier`,
          }
        );
      if (literals === null)
        return {
          kind: 'bad',
          rule: 'sql-dynamic-ident',
          detail: `${called}() argument is not a static identifier`,
        };
      if (literals.length === 0 || literals.some((value) => !IDENT_TEXT.test(value)))
        return {
          kind: 'bad',
          rule: 'sql-dynamic-ident',
          detail: `${called}() only accepts static identifiers`,
        };
      return {
        kind: 'sqls',
        sqls: called === 'idents' ? [literals.join(', ')] : literals,
      };
    }
    return inlineCall(node, env, loops, engine);
  }

  function opaqueList(kind: 'join' | 'bulk'): Resolved {
    const detail =
      kind === 'bulk'
        ? 'bulk() row shape is not visible. Fix: pass an array literal, or map each row to an array literal of values, so the column count is static.'
        : 'join() list is not a static array of fragments. Fix: pass an array literal of sql tags, or write the statement as one template.';
    return { kind: 'bad', rule: 'sql-opaque-fragment', detail };
  }

  function glueLiteral(
    expr: ts.Expression | undefined,
    fallback: string,
    env: ReadonlyMap<string, Binding>,
    loops: ReadonlyMap<string, readonly string[]>,
    engine: boolean
  ): string | Resolved {
    if (expr === undefined) return fallback;
    const resolved = evalExpr(expr, env, loops, engine);
    if (resolved?.kind === 'literal') return resolved.value;
    return {
      kind: 'bad',
      rule: 'sql-opaque-fragment',
      detail: 'join() and bulk() separators must be string literals.',
    };
  }

  function asPieces(resolved: Resolved | null): readonly string[] | Resolved {
    if (resolved?.kind === 'bad') return resolved;
    if (resolved?.kind === 'sqls') return resolved.sqls;
    return ['?'];
  }

  function combineParts(
    parts: readonly (readonly string[])[],
    separator: string,
    prefix: string,
    suffix: string
  ): readonly string[] | null {
    let acc = [prefix];
    for (let index = 0; index < parts.length; index += 1) {
      const alts = parts[index] ?? ['?'];
      const glue = index === 0 ? '' : separator;
      const next: string[] = [];
      for (const head of acc) {
        for (const alt of alts) {
          next.push(`${head}${glue}${alt}`);
          if (next.length > LIST_FAN_LIMIT) return null;
        }
      }
      acc = next;
    }
    return acc.map((sql) => `${sql}${suffix}`);
  }

  function arrayPieces(
    expr: ts.Expression,
    env: ReadonlyMap<string, Binding>,
    loops: ReadonlyMap<string, readonly string[]>,
    engine: boolean
  ): readonly (readonly string[])[] | Resolved | null {
    const node = unwrap(expr);
    if (!ts.isArrayLiteralExpression(node)) return null;
    const parts: (readonly string[])[] = [];
    for (const element of node.elements) {
      if (!ts.isExpression(element)) return null;
      const piece = asPieces(evalExpr(element, env, loops, engine));
      if (!Array.isArray(piece)) return piece;
      parts.push(piece);
    }
    return parts;
  }

  function mapPieces(
    call: ts.CallExpression,
    env: ReadonlyMap<string, Binding>,
    loops: ReadonlyMap<string, readonly string[]>,
    engine: boolean
  ): readonly (readonly string[])[] | Resolved | null {
    if (!ts.isPropertyAccessExpression(call.expression) || call.expression.name.text !== 'map')
      return null;
    const callback = call.arguments[0];
    if (callback === undefined || (!ts.isArrowFunction(callback) && !ts.isFunctionExpression(callback)))
      return null;
    const parameter = callback.parameters[0];
    if (parameter === undefined || !ts.isIdentifier(parameter.name)) return null;
    const resolvedIter = evalExpr(call.expression.expression, env, loops, engine);
    const values = resolvedIter === null ? null : literalValues(resolvedIter);
    if (values === null) return piecesFromResolved(mappedRepresentative(call, env, loops, engine));
    const parts: (readonly string[])[] = [];
    for (const sample of values) {
      const next = new Map(env);
      next.set(parameter.name.text, { kind: 'text', value: sample });
      const piece = asPieces(callbackBody(callback, next, loops, engine));
      if (!Array.isArray(piece)) return piece;
      parts.push(piece);
    }
    return parts;
  }

  function callbackBody(
    callback: ts.ArrowFunction | ts.FunctionExpression,
    env: ReadonlyMap<string, Binding>,
    loops: ReadonlyMap<string, readonly string[]>,
    engine: boolean
  ): Resolved | null {
    const body = callback.body;
    if (body === undefined) return null;
    if (!ts.isBlock(body)) return evalExpr(body, env, loops, engine);
    return returnOf(body, env, loops, engine);
  }

  function evalListCall(
    node: ts.CallExpression,
    env: ReadonlyMap<string, Binding>,
    loops: ReadonlyMap<string, readonly string[]>,
    engine: boolean,
    kind: 'join' | 'bulk'
  ): Resolved {
    const list = node.arguments[0];
    if (list === undefined) return opaqueList(kind);
    const separator = glueLiteral(node.arguments[1], ',', env, loops, engine);
    if (typeof separator !== 'string') return separator;
    const prefix = glueLiteral(node.arguments[2], '', env, loops, engine);
    if (typeof prefix !== 'string') return prefix;
    const suffix = glueLiteral(node.arguments[3], '', env, loops, engine);
    if (typeof suffix !== 'string') return suffix;
    if (kind === 'bulk') return evalBulk(list, separator, prefix, suffix, env, loops, engine);
    const parts = listParts(list, env, loops, engine);
    if (parts === null || (Array.isArray(parts) && parts.length === 0)) return opaqueList('join');
    if (!Array.isArray(parts)) return parts;
    const sqls = combineParts(parts, separator, prefix, suffix);
    if (sqls === null)
      return {
        kind: 'bad',
        rule: 'sql-opaque-fragment',
        detail: 'join() has too many alternatives to check. Fix: split the statement.',
      };
    return { kind: 'sqls', sqls };
  }

  function listParts(
    expr: ts.Expression,
    env: ReadonlyMap<string, Binding>,
    loops: ReadonlyMap<string, readonly string[]>,
    engine: boolean
  ): readonly (readonly string[])[] | Resolved | null {
    const fromArray = arrayPieces(expr, env, loops, engine);
    if (fromArray !== null) return fromArray;
    const node = unwrap(expr);
    if (ts.isCallExpression(node)) {
      const mapped = mapPieces(node, env, loops, engine);
      if (mapped !== null) return mapped;
    }
    return piecesFromResolved(evalExpr(expr, env, loops, engine));
  }

  function piecesFromResolved(
    resolved: Resolved | null
  ): readonly (readonly string[])[] | Resolved | null {
    if (resolved === null) return null;
    if (resolved.kind === 'bad') return resolved;
    if (resolved.kind === 'sqls') return [resolved.sqls];
    if (
      resolved.kind === 'value' ||
      resolved.kind === 'literal' ||
      resolved.kind === 'literals'
    )
      return [['?']];
    return null;
  }

  function evalBulk(
    list: ts.Expression,
    separator: string,
    prefix: string,
    suffix: string,
    env: ReadonlyMap<string, Binding>,
    loops: ReadonlyMap<string, readonly string[]>,
    engine: boolean
  ): Resolved {
    const rows = bulkRows(list, separator, env, loops, engine);
    if (rows === null) return opaqueList('bulk');
    if (!Array.isArray(rows)) return rows;
    const sqls = combineParts(rows, separator, prefix, suffix);
    if (sqls === null)
      return {
        kind: 'bad',
        rule: 'sql-opaque-fragment',
        detail: 'bulk() has too many alternatives to check. Fix: split the insert.',
      };
    return { kind: 'sqls', sqls };
  }

  function bulkRows(
    expr: ts.Expression,
    separator: string,
    env: ReadonlyMap<string, Binding>,
    loops: ReadonlyMap<string, readonly string[]>,
    engine: boolean
  ): readonly (readonly string[])[] | Resolved | null {
    const node = unwrap(expr);
    if (ts.isArrayLiteralExpression(node)) {
      const rows: (readonly string[])[] = [];
      for (const element of node.elements) {
        if (!ts.isExpression(element)) return null;
        const row = formatBulkRow(element, separator, env, loops, engine);
        if (row === null) return null;
        if (!Array.isArray(row)) return row;
        rows.push(row);
      }
      return rows;
    }
    if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return null;
    if (node.expression.name.text !== 'map') return null;
    const callback = node.arguments[0];
    if (callback === undefined || (!ts.isArrowFunction(callback) && !ts.isFunctionExpression(callback)))
      return null;
    const bodyExpr = conciseArray(callback);
    if (bodyExpr === null) return null;
    const row = formatBulkRow(bodyExpr, separator, env, loops, engine);
    if (row === null || !Array.isArray(row)) return row;
    return [row];
  }

  function conciseArray(
    callback: ts.ArrowFunction | ts.FunctionExpression
  ): ts.Expression | null {
    const body = callback.body;
    if (body === undefined || ts.isBlock(body)) return null;
    return ts.isArrayLiteralExpression(unwrap(body)) ? body : null;
  }

  function formatBulkRow(
    expr: ts.Expression,
    separator: string,
    env: ReadonlyMap<string, Binding>,
    loops: ReadonlyMap<string, readonly string[]>,
    engine: boolean
  ): readonly string[] | Resolved | null {
    const parts = arrayPieces(expr, env, loops, engine);
    if (parts === null || !Array.isArray(parts)) return parts;
    const sqls = combineParts(parts, separator, '(', ')');
    return sqls === null ? null : sqls;
  }

  function nestedSqlTemplate(node: ts.Node, env: ReadonlyMap<string, Binding>): boolean {
    let parent = node.parent;
    while (parent !== undefined) {
      if (ts.isTaggedTemplateExpression(parent) && tagKind(parent.tag, env) === 'sql') return true;
      parent = parent.parent;
    }
    return false;
  }

  function tagKind(
    expr: ts.Expression,
    env: ReadonlyMap<string, Binding>
  ): Kind | null {
    const node = unwrap(expr);
    if (ts.isIdentifier(node)) {
      const binding = env.get(node.text);
      if (binding === undefined) return null;
      if (
        binding.kind === 'sql' ||
        binding.kind === 'ident' ||
        binding.kind === 'idents' ||
        binding.kind === 'raw' ||
        binding.kind === 'unsafe' ||
        binding.kind === 'join' ||
        binding.kind === 'bulk' ||
        binding.kind === 'empty'
      )
        return binding.kind;
    }
    return null;
  }

  function templateText(
    template: ts.TemplateLiteral,
    env: ReadonlyMap<string, Binding>,
    loops: ReadonlyMap<string, readonly string[]>,
    engine: boolean
  ): Resolved {
    if (ts.isNoSubstitutionTemplateLiteral(template))
      return { kind: 'sqls', sqls: [template.text] };
    let sqls = [template.head.text];
    for (const span of template.templateSpans) {
      const resolved = evalExpr(span.expression, env, loops, engine);
      if (resolved?.kind === 'bad') return resolved;
      const pieces = resolved?.kind === 'sqls' ? resolved.sqls : ['?'];
      sqls = fan(sqls, pieces).map((sql) => `${sql}${span.literal.text}`);
    }
    return { kind: 'sqls', sqls };
  }

  function inlineCall(
    node: ts.CallExpression,
    env: ReadonlyMap<string, Binding>,
    loops: ReadonlyMap<string, readonly string[]>,
    engine: boolean
  ): Resolved | null {
    const callee = unwrap(node.expression);
    if (!ts.isIdentifier(callee)) return null;
    if (inlineStack.has(callee.text) || inlineStack.size >= 8) return null;
    const declaration = functionByName(callee.text);
    if (declaration === null || declaration.body === undefined) return null;
    if (!functionReturnsSql(declaration)) return null;
    inlineStack.add(callee.text);
    const params = new Map(env);
    declaration.parameters.forEach((parameter, index) => {
      if (!ts.isIdentifier(parameter.name)) return;
      const argument = node.arguments[index] ?? parameter.initializer;
      if (argument === undefined) return;
      const resolved = evalExpr(argument, env, loops, engine);
      const stored = resolved === null || resolved.kind === 'bad' ? null : storedBinding(resolved);
      if (stored !== null) params.set(parameter.name.text, stored);
    });
    try {
      return returnOf(declaration.body, params, loops, engine);
    } finally {
      inlineStack.delete(callee.text);
    }
  }

  function functionReturnsSql(fn: InlinableFn): boolean {
    const cached = returnsSql.get(fn);
    if (cached !== undefined) return cached;
    const body = fn.body;
    const text = body === undefined ? '' : body.getText();
    const found = /[A-Za-z_$][\w$]*\s*`|\b(?:ident|idents|raw|unsafe|join|bulk|empty)\s*\(/.test(text);
    returnsSql.set(fn, found);
    return found;
  }

  function functionByName(name: string): InlinableFn | null {
    const local = fnsByFile.get(inlinePath)?.get(name);
    if (local !== undefined) return local;
    const hits = fnsByName.get(name);
    if (hits === undefined || hits.length !== 1) return null;
    return hits[0] ?? null;
  }

  function returnOf(
    body: ts.Block | ts.ConciseBody,
    env: ReadonlyMap<string, Binding>,
    loops: ReadonlyMap<string, readonly string[]>,
    engine: boolean
  ): Resolved | null {
    if (!ts.isBlock(body)) return evalExpr(body, env, loops, engine);
    const found: Resolved[] = [];
    const visit = (node: ts.Node): void => {
      if (ts.isReturnStatement(node) && node.expression !== undefined) {
        const resolved = evalExpr(node.expression, env, loops, engine);
        if (resolved !== null) found.push(resolved);
      }
      ts.forEachChild(node, visit);
    };
    visit(body);
    const first = found[0];
    if (first === undefined) return null;
    if (first.kind === 'bad') return first;
    if (first.kind === 'sqls') {
      const sqls: string[] = [];
      for (const item of found) {
        if (item.kind !== 'sqls') return null;
        sqls.push(...item.sqls);
      }
      return { kind: 'sqls', sqls };
    }
    return first;
  }

  for (const source of input.sources) moduleFacts(source.path);

  for (const source of input.sources) {
    const file = facts.get(source.path);
    if (file === undefined) continue;
    const engine = input.engine(source.path);
    inlinePath = source.path;
    const env = new Map<string, Binding>();
    const deferredImports: {
      readonly node: ts.ImportSpecifier;
      readonly kind: 'raw' | 'unsafe';
      readonly local: string;
    }[] = [];
    const fileFacts = moduleFacts(source.path);
    if (fileFacts === null) continue;
    for (const statement of file.source.statements) {
      if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier))
        continue;
      const spec = statement.moduleSpecifier.text;
      if (!engine && DRIVERS.has(spec)) {
        issues.push(
          issue(
            source.path,
            file.source,
            statement,
            'sql-direct-driver',
            `imports ${spec}. Application SQL goes through SqlClient and the sql tag.`
          )
        );
      }
      const resolved = resolveSpecifier(source.path, spec);
      const imported = resolved === null ? null : facts.get(resolved);
      const clause = statement.importClause;
      if (clause === undefined || imported === null) continue;
      if (clause.name !== undefined) {
        const binding = imported.exports.get('default');
        if (binding !== undefined) env.set(clause.name.text, binding);
      }
      const named = clause.namedBindings;
      if (named === undefined || !ts.isNamedImports(named)) continue;
      for (const element of named.elements) {
        if (element.isTypeOnly) continue;
        const binding = imported.exports.get(element.propertyName?.text ?? element.name.text);
        if (binding === undefined) continue;
        env.set(element.name.text, binding);
        if (!engine && (binding.kind === 'raw' || binding.kind === 'unsafe')) {
          deferredImports.push({
            node: element,
            kind: binding.kind,
            local: element.name.text,
          });
        }
      }
    }
    seedTopLevel(file.source, env, engine);
    walk(file.source, source.path, file.source, env, new Map(), engine);
    reportRawImports(source.path, file.source, env, deferredImports);
  }

  function reportRawImports(
    path: string,
    source: ts.SourceFile,
    env: ReadonlyMap<string, Binding>,
    imported: readonly {
      readonly node: ts.ImportSpecifier;
      readonly kind: 'raw' | 'unsafe';
      readonly local: string;
    }[]
  ): void {
    for (const item of imported) {
      if (fixtureImportAllowed(path, source, item.local, item.kind, env)) continue;
      issues.push(
        issue(
          path,
          source,
          item.node,
          item.kind === 'raw' ? 'sql-raw' : 'sql-unsafe',
          `imports ${item.kind}(). Use ident(), idents(), join(), or bulk(). Engine SQL stays in an engine-boundary file.`
        )
      );
    }
  }

  function fixtureImportAllowed(
    path: string,
    source: ts.SourceFile,
    local: string,
    kind: 'raw' | 'unsafe',
    env: ReadonlyMap<string, Binding>
  ): boolean {
    if (!isFixtureSqlPath(path)) return false;
    const uses = bindingUses(source, local, env);
    if (kind === 'unsafe') return uses.calls === 0 && uses.other === 0;
    return uses.other === 0 && uses.calls > 0 && uses.calls === uses.ddlCalls;
  }

  function bindingUses(
    source: ts.SourceFile,
    local: string,
    env: ReadonlyMap<string, Binding>
  ): { calls: number; other: number; ddlCalls: number } {
    const counts = { calls: 0, other: 0, ddlCalls: 0 };
    const visit = (node: ts.Node, shadowed: boolean): void => {
      const nextShadow = shadowed || shadowsName(node, local);
      noteBindingUse(node, nextShadow, local, env, counts);
      ts.forEachChild(node, (child) => visit(child, nextShadow));
    };
    visit(source, false);
    return counts;
  }

  function noteBindingUse(
    node: ts.Node,
    shadowed: boolean,
    local: string,
    env: ReadonlyMap<string, Binding>,
    counts: { calls: number; other: number; ddlCalls: number }
  ): void {
    if (shadowed || !ts.isIdentifier(node) || node.text !== local) return;
    if (ts.isImportSpecifier(node.parent) && node.parent.name === node) return;
    const parent = node.parent;
    if (!ts.isCallExpression(parent) || parent.expression !== node) {
      counts.other += 1;
      return;
    }
    counts.calls += 1;
    if (isFixtureDdl(parent, env)) counts.ddlCalls += 1;
  }

  function shadowsName(node: ts.Node, local: string): boolean {
    if (
      !ts.isFunctionDeclaration(node) &&
      !ts.isFunctionExpression(node) &&
      !ts.isArrowFunction(node) &&
      !ts.isMethodDeclaration(node) &&
      !ts.isConstructorDeclaration(node)
    )
      return false;
    return node.parameters.some(
      (parameter) => ts.isIdentifier(parameter.name) && parameter.name.text === local
    );
  }

  function seedTopLevel(
    source: ts.SourceFile,
    env: Map<string, Binding>,
    engine: boolean
  ): void {
    for (const statement of source.statements) {
      if (!ts.isVariableStatement(statement)) continue;
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name) || declaration.initializer === undefined)
          continue;
        const resolved = evalExpr(declaration.initializer, env, new Map(), engine);
        const stored = resolved === null ? null : storedBinding(resolved);
        if (stored !== null) env.set(declaration.name.text, stored);
        else if (isPrimitiveArrayType(declaration.type))
          env.set(declaration.name.text, { kind: 'value' });
      }
    }
  }

  function bindValueParams(
    node: ts.FunctionLikeDeclaration,
    env: Map<string, Binding>
  ): void {
    for (const parameter of node.parameters) {
      if (!ts.isIdentifier(parameter.name) || !isPrimitiveArrayType(parameter.type)) continue;
      env.set(parameter.name.text, { kind: 'value' });
    }
  }

  function isPrimitiveArrayType(typeNode: ts.TypeNode | undefined): boolean {
    if (typeNode === undefined) return false;
    if (ts.isParenthesizedTypeNode(typeNode)) return isPrimitiveArrayType(typeNode.type);
    if (ts.isArrayTypeNode(typeNode)) return isPrimitiveToken(typeNode.elementType);
    if (
      ts.isTypeOperatorNode(typeNode) &&
      typeNode.operator === ts.SyntaxKind.ReadonlyKeyword
    )
      return isPrimitiveArrayType(typeNode.type);
    if (!ts.isTypeReferenceNode(typeNode) || !ts.isIdentifier(typeNode.typeName))
      return false;
    const name = typeNode.typeName.text;
    if (name !== 'Array' && name !== 'ReadonlyArray') return false;
    const argument = typeNode.typeArguments?.[0];
    return argument !== undefined && isPrimitiveToken(argument);
  }

  function isPrimitiveToken(typeNode: ts.TypeNode): boolean {
    return (
      typeNode.kind === ts.SyntaxKind.StringKeyword ||
      typeNode.kind === ts.SyntaxKind.NumberKeyword ||
      typeNode.kind === ts.SyntaxKind.BooleanKeyword ||
      typeNode.kind === ts.SyntaxKind.BigIntKeyword
    );
  }

  function isValueList(
    expr: ts.Expression,
    env: ReadonlyMap<string, Binding>,
    loops: ReadonlyMap<string, readonly string[]>,
    engine: boolean
  ): boolean {
    const resolved = evalExpr(expr, env, loops, engine);
    return (
      resolved?.kind === 'value' ||
      resolved?.kind === 'literal' ||
      resolved?.kind === 'literals'
    );
  }

  function bindChunkParameter(
    node: ts.Node,
    path: string,
    source: ts.SourceFile,
    env: Map<string, Binding>,
    loops: Map<string, readonly string[]>,
    engine: boolean
  ): boolean {
    if (!ts.isCallExpression(node) || !ts.isIdentifier(node.expression)) return false;
    const name = node.expression.text;
    if (name !== 'runSqlChunks' && name !== 'querySqlChunks') return false;
    const items = node.arguments[0];
    const callback = node.arguments[2];
    if (
      items === undefined ||
      callback === undefined ||
      (!ts.isArrowFunction(callback) && !ts.isFunctionExpression(callback)) ||
      callback.body === undefined
    )
      return false;
    const parameter = callback.parameters[0];
    if (parameter === undefined || !ts.isIdentifier(parameter.name)) return false;
    if (!isValueList(items, env, loops, engine) && !isPrimitiveArrayType(parameter.type))
      return false;
    const next = new Map(env);
    next.set(parameter.name.text, { kind: 'value' });
    walk(items, path, source, env, loops, engine);
    walk(callback.body, path, source, next, loops, engine);
    return true;
  }

  function isFunctionLike(node: ts.Node): node is ts.FunctionLikeDeclaration {
    return (
      ts.isFunctionDeclaration(node) ||
      ts.isFunctionExpression(node) ||
      ts.isArrowFunction(node) ||
      ts.isMethodDeclaration(node) ||
      ts.isConstructorDeclaration(node) ||
      ts.isGetAccessorDeclaration(node) ||
      ts.isSetAccessorDeclaration(node)
    );
  }

  function executableSqlText(
    argument: ts.Expression,
    resolved: Resolved | null
  ): string | null {
    const node = unwrap(argument);
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
      return node.text;
    if (ts.isTemplateExpression(node)) return node.head.text;
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.PlusToken
    ) {
      return executableSqlText(node.left, null) ?? executableSqlText(node.right, null);
    }
    if (resolved?.kind === 'literal') return resolved.value;
    if (resolved?.kind === 'literals')
      return resolved.values.find((value) => looksLikeSql(value)) ?? null;
    return null;
  }

  function isFixtureDdl(
    node: ts.CallExpression,
    env: ReadonlyMap<string, Binding>
  ): boolean {
    const argument = node.arguments[0];
    if (argument === undefined) return false;
    const resolved = evalExpr(argument, env, new Map(), false);
    const literals = resolved === null ? null : literalValues(resolved);
    const text = literals?.length === 1 ? literals[0]?.trim() : undefined;
    if (text === undefined) return false;
    return /^(?:create|drop|alter|pragma|begin|commit|rollback|savepoint|release|vacuum)\b/i.test(
      text
    );
  }

  function looksLikeSql(text: string): boolean {
    return /^(?:select|insert|update|delete|with|pragma|create|drop|alter|begin|commit|rollback|vacuum|explain)\b/i.test(
      text.trim()
    );
  }

  function walk(
    node: ts.Node,
    path: string,
    source: ts.SourceFile,
    env: Map<string, Binding>,
    loops: Map<string, readonly string[]>,
    engine: boolean
  ): void {
    if (isFunctionLike(node) && node.body !== undefined) {
      const next = new Map(env);
      bindValueParams(node, next);
      walk(node.body, path, source, next, loops, engine);
      return;
    }
    if (bindChunkParameter(node, path, source, env, loops, engine)) return;
    if (ts.isForOfStatement(node) && ts.isVariableDeclarationList(node.initializer)) {
      const declaration = node.initializer.declarations[0];
      if (declaration !== undefined && ts.isIdentifier(declaration.name)) {
        const values = loopValues(evalExpr(node.expression, env, loops, engine));
        if (values !== null) {
          const next = new Map(loops);
          next.set(declaration.name.text, values);
          walk(node.statement, path, source, env, next, engine);
          return;
        }
      }
    }
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer !== undefined
    ) {
      const resolved = evalExpr(node.initializer, env, loops, engine);
      const stored = resolved === null ? null : storedBinding(resolved);
      if (stored !== null) env.set(node.name.text, stored);
      else if (isPrimitiveArrayType(node.type))
        env.set(node.name.text, { kind: 'value' });
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const name = node.expression.name.text;
      const argument = node.arguments[0];
      if (!engine && EXEC_METHODS.has(name) && argument !== undefined) {
        const resolved = evalExpr(argument, env, loops, engine);
        const text = executableSqlText(argument, resolved);
        if (text !== null && looksLikeSql(text)) {
          issues.push(
            issue(
              path,
              source,
              argument,
              'sql-untracked-exec',
              `${name}() received a string. Pass a sql tagged template so the statement is parameterized and checked.`
            )
          );
        }
      }
      if (!engine && name === 'unsafe') {
        issues.push(
          issue(
            path,
            source,
            node,
            'sql-unsafe',
            'calls unsafe SQL. Use the sql tag, or move this driver call into an engine-boundary file.'
          )
        );
      }
      if (name === 'map' || node.expression.name.text === 'mapSqlPerTable') {
        const callback = node.arguments[1] ?? node.arguments[0];
        const iterable = name === 'map' ? node.expression.expression : node.arguments[0];
        if (
          iterable !== undefined &&
          callback !== undefined &&
          (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback))
        ) {
          const values = loopValues(evalExpr(iterable, env, loops, engine));
          const parameter = callback.parameters[0];
          if (values !== null && parameter !== undefined && ts.isIdentifier(parameter.name)) {
            const next = new Map(loops);
            next.set(parameter.name.text, values);
            walk(callback.body, path, source, env, next, engine);
            return;
          }
        }
      }
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'mapSqlPerTable') {
      const iterable = node.arguments[0];
      const callback = node.arguments[1];
      if (
        iterable !== undefined &&
        callback !== undefined &&
        (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback))
      ) {
        const values = loopValues(evalExpr(iterable, env, loops, engine));
        const parameter = callback.parameters[0];
        if (values !== null && parameter !== undefined && ts.isIdentifier(parameter.name)) {
          const next = new Map(loops);
          next.set(parameter.name.text, values);
          walk(callback.body, path, source, env, next, engine);
          return;
        }
      }
    }
    if (ts.isNewExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'Sql' && !SQL_REHYDRATE.has(path)) {
      issues.push(
        issue(
          path,
          source,
          node,
          'sql-constructor',
          'constructs Sql directly. Use the sql tag so interpolation stays parameterized.'
        )
      );
    }
    if (ts.isTaggedTemplateExpression(node)) {
      const kind = tagKind(node.tag, env);
      if (kind === 'sql' && !nestedSqlTemplate(node, env)) {
        const resolved = templateText(node.template, env, loops, engine);
        if (resolved.kind === 'bad') {
          const skipped =
            resolved.rule === 'sql-raw' ||
            resolved.rule === 'sql-unsafe' ||
            (engine &&
              (resolved.rule === 'sql-opaque-fragment' || resolved.rule === 'sql-dynamic-ident'));
          if (!skipped) issues.push(issue(path, source, node, resolved.rule, resolved.detail));
        } else if (resolved.kind === 'sqls') {
          for (const sql of resolved.sqls) {
            if (!STATEMENT.test(sql.trim())) continue;
            statements.push({
              path,
              line: lineOf(source, node),
              sql: sql.trim(),
              engine,
            });
          }
        }
      } else if (
        ts.isIdentifier(node.tag) &&
        node.tag.text === 'sql' &&
        kind !== 'sql'
      ) {
        issues.push(
          issue(
            path,
            source,
            node.tag,
            'sql-unresolved-tag',
            'sql tag does not resolve to @pkgs/sql-root-shared-ts/sql. Import that symbol so the statement is checked.'
          )
        );
      }
    }
    if (!engine && ts.isCallExpression(node)) {
      const kind = tagKind(node.expression, env);
      if (kind === 'raw' || kind === 'unsafe') {
        const fixtureDdl = kind === 'raw' && isFixtureSqlPath(path) && isFixtureDdl(node, env);
        if (!fixtureDdl) {
          issues.push(
            issue(
              path,
              source,
              node,
              kind === 'raw' ? 'sql-raw' : 'sql-unsafe',
              `${kind}() is engine-only. Use ident() or idents() for names and the sql tag for statements.`
            )
          );
        }
      }
    }
    ts.forEachChild(node, (child) => {
      walk(child, path, source, env, loops, engine);
    });
  }

  return { statements, issues };
}
