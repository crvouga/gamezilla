// @io-wall-ok filesystem
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';

const REPO_ROOT = join(import.meta.dirname, '../../..');
const ENTRY_REL = 'apps/product-client-ts/src/main.tsx';
const TSCONFIG_REL = 'tsconfig.paths.json';

const STATIC_FROM =
  /(?:^|[;\n])\s*(?:export|import)\s+(?!type\b)(?:[\s\S]*?\s+from\s+|[\s]*)['"]([^'"]+)['"]/g;

const SIDE_EFFECT_IMPORT = /(?:^|[;\n])\s*import\s+['"]([^'"]+)['"]/g;

const DYNAMIC_IMPORT_RE =
  /(?<!\w)import\s*\(\s*(?:'([^']+)'|"([^"]+)"|`([^`$]*)`)\s*\)/g;

const ARROW_BODY_RE = /=>\s*$/;
const TYPEOF_RE = /\btypeof\s*$/;
const TYPE_POSITION_RE = /[:|&<]\s*$/;
const IMPORT_TYPE_PROPERTY_RE = /^\s*\)\s*\./;

const BRACKET_OPENERS: ReadonlySet<string> = new Set(['{', '(', '[']);
const BRACKET_CLOSERS: ReadonlySet<string> = new Set(['}', ')', ']']);

export type PathAlias = {
  readonly pattern: string;
  readonly targets: string[];
};

export type DynamicImportHit = {
  readonly specifier: string;
  readonly line: number;
  readonly topLevel: boolean;
  readonly declared: boolean;
};

export const DEFERRAL_CALLS = ['deferredModule', 'deferredComponent'] as const;

const DECLARED_DEFERRAL_RE = new RegExp(
  `\\b(?:${DEFERRAL_CALLS.join('|')})(?:<[^>]*>)?\\(\\s*(?:async\\s*)?\\(\\s*\\)\\s*=>\\s*$`
);

const NAMED_LOADER_RE =
  /(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?\(\s*\)\s*=>\s*$/;

function loaderBinding(before: string): string | undefined {
  const match = NAMED_LOADER_RE.exec(before);
  if (match === null) return undefined;
  return match[1];
}

function bindingFeedsDeferral(source: string, name: string): boolean {
  const call = new RegExp(
    `\\b(?:${DEFERRAL_CALLS.join('|')})(?:<[^>]*>)?\\(\\s*${name}\\b`
  );
  return call.test(source);
}

function namedLoaderIsDeclared(source: string, before: string): boolean {
  const name = loaderBinding(before);
  if (name === undefined) return false;
  return bindingFeedsDeferral(source, name);
}

type TsconfigPaths = Record<string, string[]>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isStringArray(value: unknown): value is string[] {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

function isTsconfigPaths(value: unknown): value is TsconfigPaths {
  return isRecord(value) && Object.values(value).every(isStringArray);
}

function compilerPathsOf(tsconfigAbs: string, raw: unknown): TsconfigPaths {
  const compilerOptions = isRecord(raw) ? raw['compilerOptions'] : undefined;
  const paths = isRecord(compilerOptions)
    ? compilerOptions['paths']
    : undefined;
  if (paths === undefined) return {};
  if (!isTsconfigPaths(paths)) {
    throw new Error(
      `[critical-path] ${tsconfigAbs} compilerOptions.paths must map each pattern to a string array`
    );
  }
  return paths;
}

export function loadPathAliases(tsconfigAbs: string): PathAlias[] {
  const raw: unknown = JSON.parse(readFileSync(tsconfigAbs, 'utf8'));
  const aliases: PathAlias[] = Object.entries(
    compilerPathsOf(tsconfigAbs, raw)
  ).map(([pattern, targets]) => ({
    pattern,
    targets: targets.map((t) => t.replace(/^\.\//, '')),
  }));
  return aliases.sort((a, b) => b.pattern.length - a.pattern.length);
}

const EAGER_AVATAR_ART = '@dicebear/collection';

const SEEDED_CATALOG_MODULES: ReadonlySet<string> = new Set([
  'game-puzzle-packs',
  'sokoban-catalog',
  'numberlink-catalog',
  'boxoban.json',
  'numberlink-catalog.json',
  'numberlink-tsunagi-catalog.json',
]);

const SEED_PACKS_SUFFIX = '-seed-packs';

export function isSeededCatalogSpecifier(specifier: string): boolean {
  const last = specifier.split('/').at(-1) ?? '';
  const name = last.replace(/\.(?:[cm]?[jt]sx?)$/, '');
  return SEEDED_CATALOG_MODULES.has(name) || name.endsWith(SEED_PACKS_SUFFIX);
}

export function isDeniedSpecifier(specifier: string): boolean {
  return (
    specifier.startsWith(
      '@pkgs/harness-console-client-ts/product-harness-screen'
    ) ||
    specifier === EAGER_AVATAR_ART ||
    isSeededCatalogSpecifier(specifier)
  );
}

export function isDeniedResolvedPath(absPath: string): boolean {
  return absPath
    .split('\\')
    .join('/')
    .includes('/pkgs/harness-console-client-ts/src/product-harness-screen.');
}

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

export function collectStaticSpecifiers(source: string): string[] {
  const text = stripComments(source);
  const out = new Set<string>();
  for (const re of [STATIC_FROM, SIDE_EFFECT_IMPORT]) {
    for (const match of text.matchAll(re)) {
      const spec = match[1];
      if (spec !== undefined && spec.length > 0) out.add(spec);
    }
  }
  return [...out];
}

function advanceBracketDepth(depth: number, chunk: string): number {
  return [...chunk].reduce((current, ch) => {
    if (BRACKET_OPENERS.has(ch)) return current + 1;
    if (BRACKET_CLOSERS.has(ch)) return Math.max(0, current - 1);
    return current;
  }, depth);
}

function isTypeOnlyImportCall(before: string, after: string): boolean {
  return (
    TYPEOF_RE.test(before) ||
    TYPE_POSITION_RE.test(before) ||
    IMPORT_TYPE_PROPERTY_RE.test(after)
  );
}

function lineOfSnippet(
  source: string,
  snippet: string,
  before: string
): number {
  const origIdx = source.indexOf(snippet);
  return origIdx >= 0
    ? source.slice(0, origIdx).split('\n').length
    : before.split('\n').length;
}

function toDynamicImportHit(args: {
  readonly match: RegExpMatchArray;
  readonly index: number;
  readonly depth: number;
  readonly text: string;
  readonly source: string;
}): DynamicImportHit | undefined {
  const { match, index, depth, text, source } = args;
  const specifier = match[1] ?? match[2] ?? match[3] ?? '';
  const before = text.slice(0, index);
  const after = text.slice(index + match[0].length);
  if (specifier.length === 0 || isTypeOnlyImportCall(before, after)) {
    return undefined;
  }
  return {
    specifier,
    line: lineOfSnippet(source, match[0], before),
    topLevel: depth === 0 && !ARROW_BODY_RE.test(before),
    declared:
      DECLARED_DEFERRAL_RE.test(before) || namedLoaderIsDeclared(text, before),
  };
}

type DynamicImportPosition = {
  readonly depth: number;
  readonly cursor: number;
};

function visitDynamicImport(args: {
  readonly match: RegExpMatchArray;
  readonly position: DynamicImportPosition;
  readonly text: string;
  readonly source: string;
  readonly hits: DynamicImportHit[];
}): DynamicImportPosition {
  const { match, position, text, source, hits } = args;
  const index = match.index ?? 0;
  const depth = advanceBracketDepth(
    position.depth,
    text.slice(position.cursor, index)
  );
  const hit = toDynamicImportHit({ match, index, depth, text, source });
  if (hit !== undefined) hits.push(hit);
  return { depth, cursor: index + match[0].length };
}

export function collectDynamicImports(source: string): DynamicImportHit[] {
  const text = stripComments(source);
  const hits: DynamicImportHit[] = [];
  [...text.matchAll(DYNAMIC_IMPORT_RE)].reduce<DynamicImportPosition>(
    (position, match) =>
      visitDynamicImport({ match, position, text, source, hits }),
    { depth: 0, cursor: 0 }
  );
  return hits;
}

function tryFile(absNoExt: string): string | undefined {
  for (const ext of ['.ts', '.tsx', '.js', '.jsx', '.mts', '.cts']) {
    const candidate = `${absNoExt}${ext}`;
    if (existsSync(candidate)) return candidate;
  }
  for (const ext of ['.ts', '.tsx', '.js', '.jsx']) {
    const candidate = join(absNoExt, `index${ext}`);
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

function firstDefined<Item, Found>(
  items: readonly Item[],
  pick: (item: Item) => Found | undefined
): Found | undefined {
  for (const item of items) {
    const found = pick(item);
    if (found !== undefined) return found;
  }
  return undefined;
}

function wildcardTargetHead(target: string): string {
  return target.endsWith('/*')
    ? target.slice(0, -2)
    : target.replace(/\/\*$/, '').replace(/\*$/, '');
}

function resolveWildcardAlias(
  alias: PathAlias,
  specifier: string,
  repoRoot: string
): string | undefined {
  const head = alias.pattern.slice(0, -2);
  if (specifier !== head && !specifier.startsWith(`${head}/`)) return undefined;
  const rest = specifier === head ? '' : specifier.slice(head.length + 1);
  return firstDefined(alias.targets, (target) => {
    const targetHead = wildcardTargetHead(target);
    const mapped = rest.length === 0 ? targetHead : join(targetHead, rest);
    return tryFile(join(repoRoot, mapped));
  });
}

function resolveExactTarget(abs: string): string | undefined {
  const hit = tryFile(abs);
  if (hit !== undefined) return hit;
  return existsSync(abs) ? abs : undefined;
}

function resolveExactAlias(
  alias: PathAlias,
  specifier: string,
  repoRoot: string
): string | undefined {
  if (specifier !== alias.pattern) return undefined;
  return firstDefined(alias.targets, (target) =>
    resolveExactTarget(join(repoRoot, target.replace(/\*$/, '')))
  );
}

export function resolveImport(args: {
  readonly specifier: string;
  readonly fromFile: string;
  readonly repoRoot: string;
  readonly aliases: readonly PathAlias[];
}): string | undefined {
  const { specifier, fromFile, repoRoot, aliases } = args;
  if (specifier.startsWith('.')) {
    return tryFile(resolve(dirname(fromFile), specifier));
  }
  return firstDefined(aliases, (alias) =>
    alias.pattern.endsWith('/*')
      ? resolveWildcardAlias(alias, specifier, repoRoot)
      : resolveExactAlias(alias, specifier, repoRoot)
  );
}

export type CriticalPathViolation = {
  readonly fromRel: string;
  readonly specifier: string;
  readonly reason: string;
};

const CRITICAL_PATH_WALK_LIMIT = 100_000;

const CRAWLED_SPECIFIER_PREFIXES: readonly string[] = [
  '.',
  '@libs/',
  '@pkgs/',
  '@apps/',
];

type WalkOptions = {
  readonly repoRoot: string;
  readonly aliases: readonly PathAlias[];
};

type ModuleWalk = {
  readonly queue: string[];
  readonly seen: Set<string>;
  readonly files: string[];
  readonly violations: CriticalPathViolation[];
};

function violationFrom(
  options: WalkOptions,
  file: string,
  specifier: string,
  reason: string
): CriticalPathViolation {
  return {
    fromRel: slashPath(relative(options.repoRoot, file)),
    specifier,
    reason,
  };
}

function crawlSpecifier(args: {
  readonly file: string;
  readonly specifier: string;
  readonly options: WalkOptions;
  readonly violations: CriticalPathViolation[];
}): string | undefined {
  const { file, specifier, options, violations } = args;
  if (isDeniedSpecifier(specifier)) {
    violations.push(
      violationFrom(
        options,
        file,
        specifier,
        'specifier is on the critical-path denylist'
      )
    );
    return undefined;
  }
  if (!CRAWLED_SPECIFIER_PREFIXES.some((p) => specifier.startsWith(p))) {
    return undefined;
  }
  const resolved = resolveImport({
    specifier,
    fromFile: file,
    repoRoot: options.repoRoot,
    aliases: options.aliases,
  });
  if (resolved === undefined) return undefined;
  if (isDeniedResolvedPath(resolved)) {
    violations.push(
      violationFrom(
        options,
        file,
        specifier,
        'resolved module is on the critical-path denylist'
      )
    );
    return undefined;
  }
  return resolved;
}

function visitNextModule(walk: ModuleWalk, options: WalkOptions): boolean {
  const file = walk.queue.pop();
  if (file === undefined) return true;
  if (walk.seen.has(file)) return false;
  walk.seen.add(file);
  walk.files.push(file);
  if (!existsSync(file)) return false;
  const source = readFileSync(file, 'utf8');
  for (const specifier of collectStaticSpecifiers(source)) {
    const next = crawlSpecifier({
      file,
      specifier,
      options,
      violations: walk.violations,
    });
    if (next !== undefined) walk.queue.push(next);
  }
  return false;
}

export function walkCriticalPath(args: {
  readonly entryAbs: string;
  readonly repoRoot: string;
  readonly aliases: readonly PathAlias[];
}): { readonly files: string[]; readonly violations: CriticalPathViolation[] } {
  const walk: ModuleWalk = {
    queue: [args.entryAbs],
    seen: new Set<string>(),
    files: [],
    violations: [],
  };
  for (let step = 0; step < CRITICAL_PATH_WALK_LIMIT; step++) {
    if (visitNextModule(walk, args)) {
      return { files: walk.files, violations: walk.violations };
    }
  }
  throw new Error(
    `[critical-path] module walk did not finish within ${String(CRITICAL_PATH_WALK_LIMIT)} steps`
  );
}

export function scanUndeclaredDynamicImports(args: {
  readonly files: readonly string[];
  readonly repoRoot: string;
}): CriticalPathViolation[] {
  const violations: CriticalPathViolation[] = [];
  for (const file of args.files) {
    if (!existsSync(file)) continue;
    const source = readFileSync(file, 'utf8');
    const fromRel = slashPath(relative(args.repoRoot, file));
    for (const hit of collectDynamicImports(source)) {
      if (hit.declared) continue;
      violations.push({
        fromRel: `${fromRel}:${String(hit.line)}`,
        specifier: hit.specifier,
        reason: `import() on the opening path outside ${DEFERRAL_CALLS.join(' / ')} — declare the deferral so the shell prefetches it`,
      });
    }
  }
  return violations;
}

export function criticalPathViolations(): CriticalPathViolation[] {
  const entryAbs = join(REPO_ROOT, ENTRY_REL);
  if (!existsSync(entryAbs)) {
    throw new Error(`[critical-path] missing entry ${ENTRY_REL}`);
  }
  const aliases = loadPathAliases(join(REPO_ROOT, TSCONFIG_REL));
  const { files, violations } = walkCriticalPath({
    entryAbs,
    repoRoot: REPO_ROOT,
    aliases,
  });
  return [
    ...violations,
    ...scanUndeclaredDynamicImports({ files, repoRoot: REPO_ROOT }),
  ];
}
