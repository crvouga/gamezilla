const UNSTRUCTURED_EXTENSION =
  /\.(?:md|mdx|markdown|rst|adoc|asciidoc|txt|mdc|org)$/i;

const FORBIDDEN_DIRS: readonly RegExp[] = [
  /^\.agents\/(skills|docs|commands)\//,
  /^\.claude\/(skills|agents|commands)(\/|$)/,
  /^\.cursor\//,
  /^\.continue\/rules\//,
  /^\.kiro\/steering\//,
  /^\.clinerules\//,
  /^\.windsurf\/(rules|workflows)\//,
  /^\.gemini\/commands\//,
  /^\.github\/prompts\//,
  /^\.factory\/commands(\/|$)/,
  /^\.roo\/commands(\/|$)/,
  /^\.opencode\/commands(\/|$)/,
  /^(?:apps|libs|pkgs)\/[^/]+\/docs\//,
];

const ALLOWED_DOCS_ASSET =
  /^docs\/competitor-ui-catalog\/(?:screenshots\.json|[^/]+\.(?:png|mov))$/;

const ALLOWED_GH_AW_WORKFLOW =
  /^\.github\/(?:workflows|aw\/shared)\/[a-z0-9][a-z0-9-]*\.md$/;

export const ALLOWED_MARKDOWN_BYTES: Readonly<Record<string, number>> = {
  'README.md': 2048,
  'CONTRIBUTING.md': 2048,
  'SECURITY.md': 2048,
  'THIRD_PARTY_NOTICES.md': 8192,
};

const ALLOWED_TEXT_FILES: ReadonlySet<string> = new Set([
  'libs/sokoban-shared-ts/src/catalog/boxoban-levels-license.txt',
  'pkgs/ui-root-client-ts/src/social-sign-in-button/license.txt',
  'pkgs/observability-root-shared-ts/configs/production-error-alert.txt',
  'pkgs/sync-engine-harness-ts/api-reports/client.txt',
  'pkgs/sync-engine-harness-ts/api-reports/server.txt',
  'pkgs/sync-engine-harness-ts/api-reports/shared.txt',
  'pkgs/sync-engine-harness-ts/api-reports/solid.txt',
  'pkgs/sync-engine-harness-ts/api-reports/test.txt',
  'apps/product-ts/legacy-private-imports.txt',
  'libs/infra-server-ts/legacy-private-imports.txt',
  'pkgs/ui-catalog-client-ts/legacy-private-imports.txt',
  'pkgs/ui-devtools-client-ts/legacy-private-imports.txt',
]);

export function forbiddenPath(path: string): boolean {
  if (FORBIDDEN_DIRS.some((pattern) => pattern.test(path))) return true;
  if (path.startsWith('docs/')) return !ALLOWED_DOCS_ASSET.test(path);
  if (!UNSTRUCTURED_EXTENSION.test(path)) return false;
  if (ALLOWED_GH_AW_WORKFLOW.test(path)) return false;
  if (Object.hasOwn(ALLOWED_MARKDOWN_BYTES, path)) return false;
  return !ALLOWED_TEXT_FILES.has(path);
}

export function byteBudgetErrors(
  sizes: ReadonlyMap<string, number>
): readonly string[] {
  const errors: string[] = [];
  for (const [path, maxBytes] of Object.entries(ALLOWED_MARKDOWN_BYTES)) {
    const actual = sizes.get(path);
    if (actual !== undefined && actual > maxBytes) {
      errors.push(
        `unstructured text exceeds budget: ${path} is ${String(actual)} bytes (max ${String(maxBytes)})`
      );
    }
  }
  return errors;
}

function skillsObject(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function skillsLockErrors(text: string): readonly string[] {
  if (text === '') return ['skills-lock.json is missing'];
  const parsed = skillsObject(text);
  if (typeof parsed !== 'object' || parsed === null)
    return ['skills-lock.json is not a JSON object'];
  if (!('skills' in parsed)) return ['skills-lock.json has no skills object'];
  const skills = parsed.skills;
  if (typeof skills !== 'object' || skills === null || Array.isArray(skills))
    return ['skills-lock.json skills must be an object'];
  const count = Object.keys(skills).length;
  if (count === 0) return [];
  return [`skills-lock.json lists ${String(count)} skills`];
}

export function unstructuredTextPathErrors(
  paths: readonly string[]
): readonly string[] {
  return paths
    .filter(forbiddenPath)
    .map((path) => `unstructured text is forbidden: ${path}`);
}

export function agentTextErrors(
  paths: readonly string[],
  skillsLock: string,
  sizes: ReadonlyMap<string, number> = new Map()
): readonly string[] {
  return [
    ...skillsLockErrors(skillsLock),
    ...unstructuredTextPathErrors(paths),
    ...byteBudgetErrors(sizes),
  ];
}
