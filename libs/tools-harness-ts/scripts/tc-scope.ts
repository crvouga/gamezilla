// @io-wall-ok filesystem
const TS_FILE = /\.(ts|tsx|mts|cts)$/;

const TC_PROJECT = /\btsc\b.*\s-p\s+(\S+)/;

type TsConfig = {
  readonly include?: readonly string[];
  readonly exclude?: readonly string[];
};

export function parseTsConfig(text: string): TsConfig {
  const withoutComments = text.replace(
    /("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g,
    (_match, string: string | undefined) => string ?? ''
  );
  return JSON.parse(withoutComments.replace(/,(\s*[}\]])/g, '$1')) as TsConfig;
}

function toGlob(pattern: string): string {
  const path = pattern.replace(/^\.\//, '').replace(/\/$/, '');
  const last = path.split('/').pop() ?? '';
  return path.includes('*') || last.includes('.') ? path : `${path}/**/*`;
}

export function tcProject(tcScript: string | undefined): string | null {
  const match = tcScript === undefined ? null : TC_PROJECT.exec(tcScript);
  return match?.[1]?.replace(/^\.\//, '') ?? null;
}

export function tcScopeViolations(input: {
  readonly tcScript: string | undefined;
  readonly tsconfigText: string | null;
  readonly files: readonly string[];
}): readonly string[] {
  const sources = input.files.filter(
    (file) =>
      TS_FILE.test(file) &&
      !file.endsWith('.d.ts') &&
      !file.startsWith('node_modules/') &&
      !file.startsWith('dist/')
  );
  if (sources.length === 0) return [];
  const project = tcProject(input.tcScript);
  if (project === null) {
    return [
      `has TypeScript files but no \`tc\` script of the form \`tsc --noEmit … -p <tsconfig>\` — nothing type-checks them`,
    ];
  }
  if (input.tsconfigText === null) {
    return [`\`tc\` verifications ${project}, which does not exist`];
  }
  const config = parseTsConfig(input.tsconfigText);
  const include = (config.include ?? ['**/*']).map(
    (pattern) => new Bun.Glob(toGlob(pattern))
  );
  const exclude = (config.exclude ?? []).map(
    (pattern) => new Bun.Glob(toGlob(pattern))
  );
  const unchecked = sources.filter(
    (file) =>
      !include.some((glob) => glob.match(file)) ||
      exclude.some((glob) => glob.match(file))
  );
  if (unchecked.length === 0) return [];
  return [
    `files outside ${project}'s include — \`bun test\` strips their types unchecked; include them:\n    ${unchecked.join('\n    ')}`,
  ];
}
