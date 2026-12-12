// @io-wall-ok filesystem
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { KNOWN_BUGS_DIR } from '../goal/known-bugs';
import { findNamingViolations } from '../naming/naming-rules';
import { bannedWordViolations, isWordedFile } from './banned-words';
import { designProfile, designVocabularyViolations } from './design-vocabulary';
import { determinismLintViolations } from './determinism-lint';
import { intlFormatterViolations } from './intl-formatters';
import { layoutEnforcementViolations } from './layout-enforcement';
import { layoutGeometryViolations } from './layout-geometry';
import { layoutStabilityViolations } from './layout-stability';
import { REPO_ROOT, readChecked } from './lint-package-inputs';
import {
  isPackageManifest,
  isSolidScope,
  type PackageManifest,
} from './lint-package-shapes';
import { notificationIndependenceViolations } from './notification-independence';
import { tsconfigViolations } from './p10-config-policy';
import {
  isPlatformGoverned,
  platformBoundaryViolations,
  platformSources,
} from './platform-boundaries';
import { PLATFORM_EXCEPTIONS } from './platform-exceptions';
import { isSourceModule, sourceCommentViolations } from './source-comments';
import { sqlPerfViolations } from './sql-perf-lint';
import { sqlVerifyViolations } from './sql-verify';
import {
  isStylesheetOrConfig,
  stylesheetConfigViolations,
} from './stylesheet-config-comments';
import { packageToolchainViolations } from './toolchain-policy';
import { unsettledQueryViolations } from './unsettled-queries';
import { unusedWorkspaceDependencies } from './unused-dependencies';

export function namingOk(paths: readonly string[]): boolean {
  const violations = findNamingViolations([...paths]);
  for (const v of violations) {
    console.error(
      `naming: ${v.kind} ${v.path} → ${v.suggested} (Markdown docs SCREAMING_SNAKE_CASE.md, everything else lower-kebab-case; fix with \`bun run naming:fix\`)`
    );
  }
  return violations.length === 0;
}

export function clean(
  pkg: string,
  reason: string,
  violations: readonly string[]
): boolean {
  if (violations.length === 0) return true;
  console.error(`${pkg}: ${reason}:\n  ${violations.join('\n  ')}`);
  return false;
}

export function wordsOk(pkg: string, paths: readonly string[]): boolean {
  return clean(
    pkg,
    'banned words and debt markers (libs/tools-harness-ts/scripts/banned-words.ts)',
    bannedWordViolations({
      paths,
      files: paths.filter(isWordedFile).map((path) => ({
        path,
        text: readFileSync(join(REPO_ROOT, path), 'utf8'),
      })),
    })
  );
}

export function designVocabularyOk(
  pkg: string,
  sources: readonly { path: string; text: string }[]
): boolean {
  const profile = designProfile(pkg);
  const ui = sources.some((source) => /\.(tsx|css)$/.test(source.path));
  return clean(
    pkg,
    'UI speaks the design vocabulary — screens compose @pkgs/ui-root-client-ts components, and every type role, surface, step and color is a token (libs/tools-harness-ts/scripts/design-vocabulary.ts)',
    profile === null || !ui ? [] : designVocabularyViolations(sources, profile)
  );
}

export function unsettledQueriesOk(
  pkg: string,
  sources: readonly { path: string; text: string }[]
): boolean {
  return clean(
    pkg,
    'a screen must never draw before the local database has answered (libs/tools-harness-ts/scripts/unsettled-queries.ts)',
    unsettledQueryViolations(
      sources.map((s) => ({ path: `${pkg}/${s.path}`, text: s.text }))
    )
  );
}

function readWholeFile(path: string): string | undefined {
  const full = join(REPO_ROOT, path);
  return existsSync(full) ? readFileSync(full, 'utf8') : undefined;
}

export function layoutStabilityOk(
  pkg: string,
  sources: readonly { path: string; text: string }[]
): boolean {
  const files = sources.map((s) => ({
    path: `${pkg}/${s.path}`,
    text: s.text,
  }));
  return clean(
    pkg,
    'a region must hold its place while its data is pending — nothing on screen may move when it settles (libs/tools-harness-ts/scripts/layout-stability.ts, layout-geometry.ts)',
    [
      ...layoutStabilityViolations(files),
      ...layoutGeometryViolations(files),
      ...layoutEnforcementViolations(pkg, readWholeFile),
    ]
  );
}

export function intlFormattersOk(
  pkg: string,
  sources: readonly { path: string; text: string }[]
): boolean {
  return clean(
    pkg,
    'Intl formatters are built once and reused — never inside a function (libs/tools-harness-ts/scripts/intl-formatters.ts)',
    intlFormatterViolations(
      sources.map((s) => ({ path: `${pkg}/${s.path}`, text: s.text }))
    )
  );
}

export function notificationIndependenceOk(
  pkg: string,
  sources: readonly { path: string; text: string }[]
): boolean {
  return clean(
    pkg,
    'notifications are hints: an adapter only verifies and calls its reconcile entry point, and no handler leaves an obligation in memory (libs/tools-harness-ts/scripts/notification-independence.ts)',
    notificationIndependenceViolations(
      sources.map((s) => ({ path: `${pkg}/${s.path}`, text: s.text }))
    )
  );
}

export function sqlVerifyOk(
  pkg: string,
  sources: readonly { path: string; text: string }[]
): boolean {
  return clean(
    pkg,
    'SQL is a static sql template checked against the schema (libs/tools-harness-ts/scripts/sql-verify.ts)',
    sqlVerifyViolations(
      sources.map((source) => ({ path: `${pkg}/${source.path}`, text: source.text }))
    )
  );
}

export function sqlPerfOk(
  pkg: string,
  sources: readonly { path: string; text: string }[]
): boolean {
  return clean(
    pkg,
    'SQL performance standard — no N+1 SQL in loops, no LOWER/UPPER in predicates, no SELECT-list subqueries, no >3-branch constant UNION ALL (libs/tools-harness-ts/scripts/sql-perf-lint.ts)',
    sqlPerfViolations(
      sources.map((s) => ({ path: `${pkg}/${s.path}`, text: s.text }))
    )
  );
}

export function platformBoundaryOk(
  pkg: string,
  sources: readonly { path: string; text: string }[]
): boolean {
  return clean(
    pkg,
    'native-quality platform boundary — gestures, viewport, history, haptics, platform detection and global listeners belong to the design system and the device port, not to this package (libs/tools-harness-ts/scripts/platform-boundaries.ts)',
    isPlatformGoverned(pkg)
      ? platformBoundaryViolations({
          pkgDir: pkg,
          files: platformSources(sources),
          exceptions: PLATFORM_EXCEPTIONS,
        })
      : []
  );
}

export function unusedDependenciesOk(
  pkg: string,
  language: string | undefined,
  pkgFiles: readonly string[] | null
): boolean {
  return clean(
    pkg,
    "declares workspace dependencies nothing in it uses — each reruns this package's verifications on every change to it; remove them",
    pkgFiles === null || language !== 'typescript'
      ? []
      : unusedWorkspaceDependencies(join(REPO_ROOT, pkg), pkgFiles)
  );
}

export function tsconfigsOk(owner: string, files: readonly string[]): boolean {
  return clean(
    owner === '' ? '(root)' : owner,
    'compiler options may never weaken the base (libs/tools-harness-ts/scripts/p10-config-policy.ts)',
    files
      .filter((path) => /(^|\/)tsconfig[^/]*\.json$/.test(path))
      .flatMap((path) =>
        tsconfigViolations(path, readFileSync(join(REPO_ROOT, path), 'utf8'))
      )
  );
}

export function determinismOk(
  pkg: string,
  manifest: PackageManifest,
  files: readonly { path: string; text: string }[]
): boolean {
  return clean(
    pkg,
    'nondeterminism enters only through declared boundaries (libs/tools-harness-ts/scripts/determinism-policy.ts)',
    determinismLintViolations({ root: REPO_ROOT, pkg, manifest, files })
  );
}

function registeredRegressionTest(id: string): string | undefined {
  const entry = join(REPO_ROOT, KNOWN_BUGS_DIR, `${id}.json`);
  if (!existsSync(entry)) return undefined;
  const bug: unknown = JSON.parse(readFileSync(entry, 'utf8'));
  return typeof bug === 'object' &&
    bug !== null &&
    'regressionTest' in bug &&
    typeof bug.regressionTest === 'string'
    ? bug.regressionTest
    : undefined;
}

export function sourceCommentsOk(
  scope: string,
  files: readonly { readonly path: string; readonly text: string }[]
): boolean {
  const violations: string[] = [];
  for (const file of files) {
    if (isSourceModule(file.path)) {
      violations.push(
        ...sourceCommentViolations(
          file.path,
          file.text,
          registeredRegressionTest
        )
      );
    } else if (isStylesheetOrConfig(file.path)) {
      violations.push(...stylesheetConfigViolations(file.path, file.text));
    }
  }
  return clean(
    scope,
    'unstructured comments are forbidden; express intent in code, types, or tests (libs/tools-harness-ts/scripts/source-comments.ts)',
    violations
  );
}

export function solidScopeOk(): boolean {
  const scope = readChecked(
    'libs/tools-harness-ts/port/solid-scope.json',
    isSolidScope
  );
  const paths = [
    ...scope.dirs,
    ...scope.files,
    ...(scope.reactivityDirs ?? []),
    ...(scope.noDestructureDirs ?? []),
  ];
  const stale = paths
    .filter((entry) => !existsSync(join(REPO_ROOT, entry)))
    .map(
      (entry) =>
        `libs/tools-harness-ts/port/solid-scope.json: stale path "${entry}" no longer exists`
    );
  return clean(
    '(root)',
    'solid-scope.json must list only existing paths',
    stale
  );
}

export function toolchainOk(
  pkg: string,
  files: readonly string[] | null,
  sources: readonly { path: string; text: string }[]
): boolean {
  return clean(
    pkg,
    'toolchain policy — one canonical tool per responsibility (libs/tools-harness-ts/scripts/toolchain-policy.ts)',
    packageToolchainViolations({
      manifest: readChecked(`${pkg}/package.json`, isPackageManifest),
      paths: files ?? [],
      sources: sources.map((source) => ({
        path: `${pkg}/${source.path}`,
        text: source.text,
      })),
    })
  );
}
