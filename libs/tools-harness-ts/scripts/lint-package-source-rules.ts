// @io-wall-ok filesystem
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { findNamingViolations } from '../naming/naming-rules';
import { bannedWordViolations, isWordedFile } from './banned-words';
import { designProfile, designVocabularyViolations } from './design-vocabulary';
import { determinismLintViolations } from './determinism-lint';
import { layoutStabilityViolations } from './layout-stability';
import { REPO_ROOT, readChecked } from './lint-package-inputs';
import { isPackageManifest, type PackageManifest } from './lint-package-shapes';
import { notificationIndependenceViolations } from './notification-independence';
import { tsconfigViolations } from './p10-config-policy';
import {
  isPlatformGoverned,
  platformBoundaryViolations,
  platformSources,
} from './platform-boundaries';
import { PLATFORM_EXCEPTIONS } from './platform-exceptions';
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

export function layoutStabilityOk(
  pkg: string,
  sources: readonly { path: string; text: string }[]
): boolean {
  return clean(
    pkg,
    'a region must hold its place while its data is pending — nothing on screen may move when it settles (libs/tools-harness-ts/scripts/layout-stability.ts)',
    layoutStabilityViolations(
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
    'nondeterminism enters only through declared boundaries — read docs/DETERMINISM.md for the pattern each message points to',
    determinismLintViolations({ root: REPO_ROOT, pkg, manifest, files })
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
