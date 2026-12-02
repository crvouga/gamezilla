// @io-wall-ok filesystem process
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { posix, resolve } from 'node:path';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import ts from 'typescript';
import { isStorybookSource } from '../storybook/entrypoints';
import { visualScenarios } from '../storybook/scenarios';
import { storyContract } from './storybook-contracts';
import { manifestErrors } from './storybook-manifests';
import {
  componentModule,
  components,
  files,
  imports,
  resolveComponentImport,
  source,
} from './storybook-source';

const root = slashPath(resolve(import.meta.dirname, '../../..'));
const harness = 'pkgs/ui-root-harness-ts/';
const packageFiles = files(resolve(root, 'pkgs'));
const libraryFiles = files(resolve(root, 'libs'));
const all = [
  ...packageFiles,
  ...libraryFiles,
  ...files(resolve(root, 'apps')),
].filter((f) => /\.[cm]?tsx?$/.test(f));
const parsed = all
  .filter((f) => componentModule(f.slice(root.length + 1)) !== null)
  .map((f) => ({ path: f.slice(root.length + 1), ast: source(f) }));
const references = all
  .filter((f) =>
    readFileSync(f, 'utf8').match(
      /-client-ts\/|storybook|\.example|\/fixtures\//
    )
  )
  .flatMap((f) =>
    imports(source(f)).map((i) => ({
      ...i,
      originalModule: i.module,
      module: resolveComponentImport(f.slice(root.length + 1), i.module),
      path: f.slice(root.length + 1),
    }))
  );
const stories = all.filter((f) =>
  /(?:pkgs|libs)\/[^/]+-client-ts\/src\/.+\.stories\.tsx$/.test(f)
);
type IndexedStory = {
  id: string;
  type: string;
  title: string;
  importPath: string;
  name: string;
};
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isIndexedStory(value: unknown): value is IndexedStory {
  return (
    isRecord(value) &&
    typeof value['id'] === 'string' &&
    typeof value['type'] === 'string' &&
    typeof value['title'] === 'string' &&
    typeof value['importPath'] === 'string' &&
    typeof value['name'] === 'string'
  );
}

function readIndexedEntries(indexPath: string): IndexedStory[] {
  const parsed: unknown = JSON.parse(readFileSync(indexPath, 'utf8'));
  if (!isRecord(parsed) || !isRecord(parsed['entries']))
    throw new TypeError(`${indexPath} has no entries object`);
  const values = Object.values(parsed['entries']);
  const entries = values.filter(isIndexedStory);
  if (entries.length !== values.length)
    throw new TypeError(`${indexPath} has malformed story entries`);
  return entries;
}

const indexedStories = readIndexedEntries(
  resolve(root, harness, '.cache/storybook/index.json')
).filter((entry) => entry.type === 'story');
const errors = manifestErrors(resolve(root, harness, '.cache/storybook'));
const edges = parsed.flatMap(({ path, ast }) =>
  imports(ast).map((i) => ({
    from: requireComponentModule(path),
    to: resolveComponentImport(path, i.module),
  }))
);
const MAX_COVERAGE_STEPS = 100_000;

function directStories(module: string): string[] {
  return references
    .filter(
      (r) =>
        r.module === module &&
        (r.path.endsWith('.example.tsx') || r.path.endsWith('.stories.tsx'))
    )
    .flatMap((r) =>
      stories.filter(
        (s) =>
          s === resolve(root, r.path) ||
          s.endsWith(
            r.path.split('/').at(-1)?.replace('.example.tsx', '.stories.tsx') ??
              '?'
          )
      )
    );
}

function importersOf(module: string): string[] {
  return edges.filter((e) => e.to === module).map((e) => e.from);
}

function indirectCoverage(module: string): string[] {
  const visited = new Set<string>();
  const pending = [module];
  const result: string[] = [];
  for (let step = 0; step < MAX_COVERAGE_STEPS; step++) {
    const current = pending.pop();
    if (current === undefined) return result;
    if (visited.has(current)) continue;
    visited.add(current);
    result.push(...directStories(current));
    pending.push(...importersOf(current).reverse());
  }
  throw new RangeError(
    `indirect coverage of ${module} exceeds ${MAX_COVERAGE_STEPS} steps`
  );
}
type Reference = (typeof references)[number];
function storyCoverage(module: string, refs: Reference[]) {
  const fixtures = refs.filter((ref) => ref.path.endsWith('.example.tsx'));
  const fixtureNames = new Set(
    fixtures.map((ref) =>
      ref.path.split('/').at(-1)?.replace('.example.tsx', '.stories.tsx')
    )
  );
  const direct = new Set(
    refs
      .filter((ref) => ref.path.endsWith('.stories.tsx'))
      .map((ref) => ref.path)
  );
  const directCoverage = stories.filter(
    (path) =>
      fixtureNames.has(path.split('/').at(-1)) ||
      direct.has(path.slice(root.length + 1))
  );
  return {
    fixtures,
    coverage: [...new Set([...directCoverage, ...indirectCoverage(module)])],
  };
}
function indexedCoverage(coverage: string[]) {
  const paths = new Set(
    coverage.map((path) =>
      slashPath(path)
        .replace(`${root}/${harness}`, '')
        .replace(`${root}/pkgs/`, '../')
        .replace(`${root}/libs/`, '../../libs/')
    )
  );
  return indexedStories.filter((entry) =>
    paths.has(
      entry.importPath.startsWith('./')
        ? entry.importPath.slice(2)
        : entry.importPath
    )
  );
}
function componentTests(refs: Reference[]): string[] {
  return refs
    .filter((ref) => ref.path.includes('/tests/'))
    .map((ref) => ref.path);
}

function componentConsumers(refs: Reference[]): string[] {
  return refs
    .filter(
      (ref) =>
        !ref.path.endsWith('.stories.tsx') &&
        !ref.path.endsWith('.example.tsx') &&
        !ref.path.includes('/storybook/') &&
        !ref.path.includes('/tests/')
    )
    .map((ref) => ref.path);
}

type ComponentCoverageState = {
  coverage: string[];
  indexed: IndexedStory[];
  documented: boolean;
};

function reportComponentGaps(
  path: string,
  name: string,
  state: ComponentCoverageState
): void {
  const required = path.startsWith('pkgs/') || name.endsWith('ScreenView');
  const provider = name.endsWith('Provider');
  if (required && !state.coverage.length && !provider)
    errors.push(
      `${path}: ${name} is exported but has no story. Import the production component in a CSF story or fixture.`
    );
  if (state.coverage.length && !state.indexed.length)
    errors.push(
      `${path}: ${name} has source stories but no usable Storybook index entry. Rebuild Storybook and fix the CSF exports.`
    );
  if (required && !state.documented && !provider)
    errors.push(
      `${path}: document ${name}'s purpose and contract with source JSDoc.`
    );
}

function requireComponentModule(path: string): string {
  const module = componentModule(path);
  if (module === null) throw new Error(`No component module for ${path}`);
  return module;
}

function componentEntry(path: string, ast: ts.SourceFile, name: string) {
  const module = requireComponentModule(path);
  const refs = references.filter(
    (ref) => ref.module === module && ref.name === name
  );
  const { fixtures, coverage } = storyCoverage(module, refs);
  const tests = componentTests(refs);
  const declaration = ast.statements.find(
    (node) => ts.isFunctionDeclaration(node) && node.name?.text === name
  );
  const docs = documentation(ast, declaration);
  const indexed = indexedCoverage(coverage);
  reportComponentGaps(path, name, {
    coverage,
    indexed,
    documented: docs,
  });
  return {
    name,
    category: indexed[0]?.title.split('/')[0] ?? 'Context',
    storyIds: indexed.map((story) => story.id),
    module,
    implementation: path,
    fixtures: fixtures.map((fixture) => fixture.path),
    stories: coverage.map((story) => story.slice(root.length + 1)),
    tests: coverage.length
      ? [...new Set([...tests, `${harness}tests/storybook/stories.checks.ts`])]
      : tests,
    consumers: componentConsumers(refs),
    documented: docs,
  };
}

function isDocumentationComment(comment: string): boolean {
  return (
    comment.startsWith('/**') &&
    !comment.includes('@jsxImportSource') &&
    comment.length > 20
  );
}

function hasDeclarationJsDoc(
  ast: ts.SourceFile,
  declaration: ts.Node | undefined
): boolean {
  const comments = declaration ? ts.getJSDocCommentsAndTags(declaration) : [];
  return comments.some(
    (comment) => comment.getText(ast).replace(/\s/g, '').length > 12
  );
}

function hasDocumentationComment(text: string): boolean {
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    false,
    ts.LanguageVariant.JSX,
    text
  );
  for (let scanned = 0; scanned <= text.length; scanned++) {
    const token = scanner.scan();
    if (token === ts.SyntaxKind.EndOfFileToken) return false;
    if (
      token === ts.SyntaxKind.MultiLineCommentTrivia &&
      isDocumentationComment(scanner.getTokenText())
    )
      return true;
  }
  throw new RangeError('documentation scan exceeded the source length');
}

function documentation(
  ast: ts.SourceFile,
  declaration: ts.Node | undefined
): boolean {
  return (
    hasDeclarationJsDoc(ast, declaration) || hasDocumentationComment(ast.text)
  );
}
const entries = parsed.flatMap(({ path, ast }) =>
  components(ast).map((name) => componentEntry(path, ast, name))
);
for (const story of stories) {
  const contract = storyContract(story);
  const relative = story.slice(root.length + 1);
  const implementation =
    contract.component &&
    resolveComponentImport(relative, contract.component.module);
  const production = entries.find(
    (entry) =>
      entry.module === implementation && entry.name === contract.component?.name
  );
  if (!production)
    errors.push(
      `${relative}: CSF component must reference an exported production component, never a demonstration implementation.`
    );
  else if (posix.dirname(relative) !== posix.dirname(production.implementation))
    errors.push(
      `${relative}: colocate this story with ${production.implementation}, and its component styles.`
    );
  if (!contract.exports.length || !indexedCoverage([story]).length)
    errors.push(
      `${relative}: missing usable CSF story exports. Fix the exports and rebuild Storybook.`
    );
}
for (const ref of references) {
  if (isStorybookSource(ref.path)) continue;
  const internalPackage =
    /\/(ui-root|game-ui|game-board-ui|space-ui)-client-ts\/src\//.exec(
      ref.originalModule
    )?.[1];
  if (internalPackage !== undefined)
    errors.push(
      `${ref.path}: use the supported public @pkgs/${internalPackage}-client-ts module exports`
    );
  if (
    /^@pkgs\/(ui-root|ui-catalog|ui-devtools|chess-board-root|assistant|collab-ui|feedback)-client-ts\/[^/]+\//.test(
      ref.originalModule
    )
  )
    errors.push(
      `${ref.path}: ${ref.originalModule} bypasses the public component entrypoint. Import the component's single module name instead.`
    );
  if (
    /storybook|\/fixtures\/|\.(example|stories)(?:\.[cm]?tsx?)?$/.test(
      ref.module
    )
  )
    errors.push(
      `${ref.path}: ${ref.module} leaks preview infrastructure into production`
    );
}
for (const file of [...packageFiles, ...libraryFiles])
  if (file.includes('/baselines/') && file.endsWith('.png'))
    errors.push(
      `${file.slice(root.length + 1)}: stored screenshot reference. Stories are not compared against pictures; remove it and assert what the story must show in its play function.`
    );
const report = {
  components: entries,
  storyFiles: stories.length,
  visualScenarios: indexedStories.flatMap((story) => visualScenarios(story))
    .length,
  errors,
};
const out = resolve(root, harness, '.cache');
mkdirSync(out, { recursive: true });
writeFileSync(
  resolve(out, 'storybook-coverage.json'),
  `${JSON.stringify(report, null, 2)}\n`
);
writeFileSync(
  resolve(out, 'storybook-coverage.md'),
  `# Storybook coverage\n\n${entries.length} component exports; ${stories.length} story files.\n\n| Category | Component | Implementation | Stories | Tests | Source JSDoc |\n| --- | --- | --- | --- | --- | --- |\n${entries.map((entry) => `| ${entry.category} | ${entry.name} | ${entry.implementation} | ${entry.storyIds.length} | ${entry.tests.length} | ${entry.documented ? 'yes' : 'no'} |`).join('\n')}\n\n${errors.join('\n')}\n`
);
process.stdout.write(
  `${entries.length} UI exports, ${stories.length} story files, ${errors.length} violations\n`
);
for (const error of errors) console.error(error);
if (errors.length) process.exitCode = 1;
