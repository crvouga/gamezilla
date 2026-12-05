import ts from 'typescript';
import { lineOf, walk } from './platform-syntax';
import { isProductionSource } from './production-source';

export const DATA_TRANSPORT_CATEGORIES = [
  'ENGINE_TRANSPORT',
  'AUTH_BOOTSTRAP',
  'PROVIDER_INGRESS',
  'BINARY_TRANSFER',
  'ROOM_BOUNDARY',
  'OBSERVABILITY',
  'CONNECTIVITY_PROBE',
  'INJECTED_CLIENT',
] as const;

export type DataTransportCategory = (typeof DATA_TRANSPORT_CATEGORIES)[number];

export type DataTransportOwner = {
  readonly path: string;
  readonly category: DataTransportCategory;
  readonly reason: string;
};

export type DataSource = { readonly path: string; readonly text: string };

export type DataUseRule =
  | 'http-client'
  | 'fetch'
  | 'api-url'
  | 'rpc-client'
  | 'auth-headers'
  | 'socket'
  | 'provider-sdk';

export type DataUse = {
  readonly rule: DataUseRule;
  readonly line: number;
  readonly construct: string;
};

const POLICY_SOURCE = 'libs/tools-harness-ts/scripts/data-boundaries.ts';
export const DATA_TRANSPORT_REGISTRY =
  'libs/tools-harness-ts/scripts/data-transport-owners.ts';

const DESCRIPTIONS: Record<DataUseRule, string> = {
  'http-client': 'reaches the network through an http-client package',
  fetch: 'calls fetch',
  'api-url': 'builds an /api URL',
  'rpc-client': 'builds an RPC client',
  'auth-headers': 'builds authenticated request headers',
  socket: 'opens its own socket or request object',
  'provider-sdk': 'imports a provider SDK or vendor package',
};

const HTTP_CLIENT_MODULE = new RegExp(
  [
    '^@pkgs/http-client-server-ts(/|$)',
    '^@pkgs/http-client-shared-ts/(types|global|deadline-fetch|fresh-connection|hono-http-client|origin-aware-fetch|origin-health-probe|response-scope|run-http-invocation|scoped-http-client)$',
  ].join('|')
);
const SOCKET_MODULE =
  /^@pkgs\/(room-adapter-web-shared-ts\/websocket-transport|pubsub-websocket-shared-ts\/(create-websocket-pubsub|socket))$/;
const HTTP_CLIENT_CONTEXT = /^@pkgs\/http-client-client-ts(\/|$)/;
const HTTP_CLIENT_NAMES = new Set(['useHttpClient', 'HttpClientProvider']);
const RPC_CLIENT_PACKAGE = /^(hono\/client|@hono\/[^/]*client[^/]*)$/;
const PROVIDER_PACKAGE = new RegExp(
  [
    '^@pkgs/billing-(stripe|paddle|providers)(-[a-z]+)*(/|$)',
    '^stripe(/|$)',
    '^@stripe/',
    '^@paddle/',
    '^paddle-',
    '^@crvouga/mockingbird-service-(stripe|oauth)(/|$)',
    '^googleapis(/|$)',
    '^google-auth-library(/|$)',
    '^@google-cloud/',
    '^@react-oauth/google(/|$)',
    '^apple-signin',
  ].join('|')
);
const FETCH_NAME = /^fetch(Fn|Impl)?$/;
const API_URL = /(^|[^A-Za-z0-9_.-])\/api(\/|$)|^https?:\/\/[^/]+\/api(\/|$)/;
const SOCKET_CONSTRUCTORS = new Set([
  'WebSocket',
  'XMLHttpRequest',
  'EventSource',
]);

function staticSpecifier(
  node: ts.ImportDeclaration | ts.ExportDeclaration
): ts.StringLiteral | undefined {
  const specifier = node.moduleSpecifier;
  return specifier !== undefined && ts.isStringLiteral(specifier)
    ? specifier
    : undefined;
}

function dynamicSpecifier(node: ts.Node): ts.StringLiteral | undefined {
  if (!ts.isCallExpression(node)) return undefined;
  const loads =
    node.expression.kind === ts.SyntaxKind.ImportKeyword ||
    (ts.isIdentifier(node.expression) && node.expression.text === 'require');
  const [argument] = loads ? node.arguments : [];
  return argument !== undefined && ts.isStringLiteral(argument)
    ? argument
    : undefined;
}

function importedModule(node: ts.Node): ts.StringLiteral | undefined {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
    return staticSpecifier(node);
  return dynamicSpecifier(node);
}

function typeOnly(node: ts.Node): boolean {
  if (ts.isExportDeclaration(node)) return node.isTypeOnly;
  const clause = ts.isImportDeclaration(node) ? node.importClause : undefined;
  if (clause === undefined) return false;
  const bindings = clause.namedBindings;
  const everyNameIsType =
    clause.name === undefined &&
    bindings !== undefined &&
    ts.isNamedImports(bindings) &&
    bindings.elements.length > 0 &&
    bindings.elements.every((element) => element.isTypeOnly);
  return clause.isTypeOnly || everyNameIsType;
}

function importsHttpClientContext(node: ts.Node): boolean {
  const bindings =
    ts.isImportDeclaration(node) && node.importClause?.namedBindings;
  if (!bindings || !ts.isNamedImports(bindings)) return true;
  return bindings.elements.some((element) =>
    HTTP_CLIENT_NAMES.has((element.propertyName ?? element.name).text)
  );
}

function moduleUse(
  node: ts.Node,
  specifier: ts.StringLiteral
): { rule: DataUseRule; construct: string } | undefined {
  const name = specifier.text;
  const client =
    HTTP_CLIENT_MODULE.test(name) ||
    (HTTP_CLIENT_CONTEXT.test(name) && importsHttpClientContext(node));
  if (client) return { rule: 'http-client', construct: `imports ${name}` };
  if (SOCKET_MODULE.test(name))
    return { rule: 'socket', construct: `imports ${name}` };
  if (RPC_CLIENT_PACKAGE.test(name))
    return { rule: 'rpc-client', construct: `imports ${name}` };
  if (PROVIDER_PACKAGE.test(name))
    return { rule: 'provider-sdk', construct: `imports ${name}` };
  return undefined;
}

function calleeName(expression: ts.Expression): string | undefined {
  if (ts.isIdentifier(expression)) return expression.text;
  if (ts.isPropertyAccessExpression(expression)) return expression.name.text;
  return undefined;
}

function fetchCallUse(node: ts.CallExpression): string | undefined {
  const name = calleeName(node.expression);
  const bare = ts.isIdentifier(node.expression);
  const named = name !== undefined && FETCH_NAME.test(name);
  return named && (bare || name === 'fetch') ? `${name}(…)` : undefined;
}

function fetchAccessUse(node: ts.PropertyAccessExpression): string | undefined {
  const isCallee =
    ts.isCallExpression(node.parent) && node.parent.expression === node;
  return node.name.text === 'fetch' && !isCallee
    ? `${node.expression.getText()}.fetch`
    : undefined;
}

function fetchUse(node: ts.Node): string | undefined {
  if (ts.isCallExpression(node)) return fetchCallUse(node);
  if (ts.isPropertyAccessExpression(node)) return fetchAccessUse(node);
  if (ts.isTypeQueryNode(node) && node.exprName.getText() === 'fetch')
    return 'typeof fetch';
  return undefined;
}

function textOf(node: ts.Node): string | undefined {
  const isText =
    ts.isStringLiteral(node) ||
    ts.isNoSubstitutionTemplateLiteral(node) ||
    ts.isTemplateHead(node) ||
    ts.isTemplateMiddle(node) ||
    ts.isTemplateTail(node);
  return isText ? node.text : undefined;
}

function textUse(
  node: ts.Node
): Pick<DataUse, 'rule' | 'construct'> | undefined {
  const text = textOf(node);
  return text !== undefined && API_URL.test(text)
    ? { rule: 'api-url', construct: `URL ${JSON.stringify(text)}` }
    : undefined;
}

function identifierUse(
  node: ts.Node
): Pick<DataUse, 'rule' | 'construct'> | undefined {
  return ts.isIdentifier(node) && node.text === 'clientAuthHeaders'
    ? { rule: 'auth-headers', construct: 'clientAuthHeaders' }
    : undefined;
}

function callUse(
  node: ts.Node
): Pick<DataUse, 'rule' | 'construct'> | undefined {
  if (!ts.isCallExpression(node)) return undefined;
  if (ts.isIdentifier(node.expression) && node.expression.text === 'hc')
    return { rule: 'rpc-client', construct: 'hc(…)' };
  return calleeName(node.expression) === 'sendBeacon'
    ? { rule: 'socket', construct: 'sendBeacon(…)' }
    : undefined;
}

function constructorUse(
  node: ts.Node
): Pick<DataUse, 'rule' | 'construct'> | undefined {
  return ts.isNewExpression(node) &&
    ts.isIdentifier(node.expression) &&
    SOCKET_CONSTRUCTORS.has(node.expression.text)
    ? { rule: 'socket', construct: `new ${node.expression.text}(…)` }
    : undefined;
}

function otherUse(
  node: ts.Node
): Pick<DataUse, 'rule' | 'construct'> | undefined {
  return (
    textUse(node) ??
    identifierUse(node) ??
    callUse(node) ??
    constructorUse(node)
  );
}

function useAt(
  node: ts.Node
): { rule: DataUseRule; construct: string } | undefined {
  const module = typeOnly(node) ? undefined : importedModule(node);
  const fromModule = module === undefined ? undefined : moduleUse(node, module);
  if (fromModule !== undefined) return fromModule;
  const fetched = fetchUse(node);
  if (fetched !== undefined) return { rule: 'fetch', construct: fetched };
  return otherUse(node);
}

export function dataUses(file: DataSource): readonly DataUse[] {
  const source = ts.createSourceFile(
    file.path,
    file.text,
    ts.ScriptTarget.Latest,
    true,
    /\.tsx$/.test(file.path) ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  );
  const out: DataUse[] = [];
  walk(source, (node) => {
    const use = useAt(node);
    if (use !== undefined) out.push({ ...use, line: lineOf(source, node) });
  });
  return out;
}

function instead(rule: DataUseRule): string {
  const action = `define a query (defineQuery with implementQuery, read with createQuery) or a mutation (defineMutation with implementMutation, observed with useMutationOutcome) instead`;
  const vendor =
    rule === 'provider-sdk'
      ? '; provider SDKs belong behind the server-side provider adapter that implements the operation'
      : '';
  return `${action}${vendor}; see ${POLICY_SOURCE}`;
}

function diagnostic(path: string, use: DataUse): string {
  return `${path}:${use.line}: [data-${use.rule}] ${DESCRIPTIONS[use.rule]} (${use.construct}) — ${instead(use.rule)}`;
}

function stale(owner: DataTransportOwner): string {
  return `${owner.path}: [data-${owner.category}] stale transport owner — the file no longer uses a network client, delete the entry in ${DATA_TRANSPORT_REGISTRY}`;
}

function injectedOnly(path: string, uses: readonly DataUse[]): string[] {
  return uses
    .filter((use) => use.rule !== 'fetch')
    .map(
      (use) =>
        `${path}:${use.line}: [data-INJECTED_CLIENT] ${DESCRIPTIONS[use.rule]} (${use.construct}) — an injected-client file may only call the HttpClient it is handed, never build a URL, import a client or open a socket; see ${POLICY_SOURCE}`
    );
}

const GOVERNED_PACKAGE = [
  /^libs\/[^/]+-(client|shared)-ts$/,
  /^apps\/product-(client-)?ts$/,
  /^pkgs\/[^/]+-client-ts$/,
];

export function isDataGoverned(pkgDir: string): boolean {
  return GOVERNED_PACKAGE.some((pattern) => pattern.test(pkgDir));
}

export function dataSources(
  files: readonly DataSource[]
): readonly DataSource[] {
  return files.filter(
    (file) =>
      /^src\//.test(file.path) &&
      isProductionSource(file.path) &&
      !/(^|\/)tests\/|\.checks\.tsx?$|\.d\.ts$/.test(file.path)
  );
}

export function dataBoundaryViolations(args: {
  readonly pkgDir: string;
  readonly files: readonly DataSource[];
  readonly owners: readonly DataTransportOwner[];
  readonly transportPackages: readonly string[];
}): readonly string[] {
  if (args.transportPackages.includes(args.pkgDir)) return [];
  const out: string[] = [];
  const used = new Set<DataTransportOwner>();
  for (const file of args.files) {
    const path = `${args.pkgDir}/${file.path}`;
    const uses = dataUses(file);
    if (uses.length === 0) continue;
    const owner = args.owners.find((candidate) => candidate.path === path);
    if (owner === undefined)
      out.push(...uses.map((use) => diagnostic(path, use)));
    else {
      used.add(owner);
      if (owner.category === 'INJECTED_CLIENT')
        out.push(...injectedOnly(path, uses));
    }
  }
  for (const owner of args.owners) {
    if (owner.path.startsWith(`${args.pkgDir}/`) && !used.has(owner))
      out.push(stale(owner));
  }
  return out;
}
