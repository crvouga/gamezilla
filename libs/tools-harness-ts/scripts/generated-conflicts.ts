export type GeneratedRule = {
  readonly name: string;
  readonly matches: (path: string) => boolean;
  readonly settle: 'theirs' | 'untrack';
  readonly rebuild: readonly string[] | null;
};

export const GENERATED_RULES: readonly GeneratedRule[] = [
  {
    name: 'bun.lock',
    matches: (path) => path === 'bun.lock',
    settle: 'theirs',
    rebuild: ['bun', 'install'],
  },
  {
    name: 'Lingui catalog',
    matches: (path) =>
      /^libs\/app-root-shared-ts\/locales\/[^/]+\/messages\.po$/u.test(path),
    settle: 'untrack',
    rebuild: ['bun', 'run', 'i18n:compile'],
  },
  {
    name: 'Biome scope slices',
    matches: (path) =>
      path === 'biome.shared.json' || path.endsWith('/biome-scope.json'),
    settle: 'theirs',
    rebuild: ['bun', 'run', 'cache:sync'],
  },
];

export type GeneratedPlan = {
  readonly generated: readonly {
    readonly path: string;
    readonly rule: GeneratedRule;
  }[];
  readonly manual: readonly string[];
  readonly rebuilds: readonly (readonly string[])[];
};

export function planGeneratedConflicts(
  conflicted: readonly string[],
  rules: readonly GeneratedRule[] = GENERATED_RULES
): GeneratedPlan {
  const generated: { path: string; rule: GeneratedRule }[] = [];
  const manual: string[] = [];
  for (const path of conflicted) {
    const rule = rules.find((candidate) => candidate.matches(path));
    if (rule) generated.push({ path, rule });
    else manual.push(path);
  }
  const rebuilds = rules
    .filter((rule) => rule.rebuild !== null)
    .filter((rule) => generated.some((entry) => entry.rule === rule))
    .map((rule) => rule.rebuild as readonly string[]);
  return { generated, manual, rebuilds };
}

export function settleCommand(path: string, rule: GeneratedRule): string[] {
  return rule.settle === 'theirs'
    ? ['git', 'checkout', '--theirs', '--', path]
    : ['git', 'rm', '--cached', '--quiet', '--', path];
}

export function generatedConflictHint(
  plan: GeneratedPlan,
  settled = false
): string {
  if (plan.generated.length === 0) return '';
  const settle = settled
    ? []
    : plan.generated.map(({ path, rule }) =>
        settleCommand(path, rule).join(' ')
      );
  const rebuild = plan.rebuilds.map((command) => command.join(' '));
  const files = plan.generated.map(({ path }) => path).join(', ');
  return [
    settled
      ? `Generated files were settled to trunk's copy, not merged: ${files}.`
      : `These conflicted files are generated; do not merge them by hand: ${files}.`,
    'After resolving the rest, and before committing the merge, run:',
    ...[...settle, ...rebuild].map((line) => `  ${line}`),
    'then `git add` what they changed.',
  ].join('\n');
}
