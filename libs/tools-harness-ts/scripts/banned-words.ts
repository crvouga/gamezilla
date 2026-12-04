type BannedWord = {
  readonly word: string;
  readonly pattern: RegExp;
  readonly instead: string;
  readonly exempt?: RegExp;
};

const NO_DEBT =
  'the finished design now: delete the code or move it onto its owner in this change; the repo keeps no debt markers, ledgers, baselines or pinned counts (AGENTS.md, "No technical debt")';
const DEBT_POLICY_FILES =
  /^AGENTS\.md$|^docs\/CI_REQUIREMENTS\.md$|^libs\/tools-harness-ts\/cache-hygiene\.json$|^libs\/tools-harness-ts\/scripts\/cache-(hygiene(\.test)?|policy-json)\.ts$/;

const BANNED: readonly BannedWord[] = [
  {
    word: 'e2e',
    pattern:
      /(?<![0-9A-Za-z])[eE]2[eE](?![0-9a-f])|(?<=[a-z])E2[Ee](?![0-9a-z])/,
    instead:
      'spec (behavior tests, `test:spec`), harness (`tests/harness/`) or test hooks (`VITE_TEST_HOOKS`)',
  },
  {
    word: 'debt marker',
    pattern: /(\/\/|\/\*|^\s*\*|#)\s*(TODO|FIXME|HACK|XXX)\b/,
    instead: NO_DEBT,
    exempt: DEBT_POLICY_FILES,
  },
  {
    word: 'technical debt',
    pattern:
      /tech(nical)?[ -]debt|feature[ _-]debt|\bstill debt\b|\bdebt ledger\b|\bpinned count\b/i,
    instead: NO_DEBT,
    exempt: DEBT_POLICY_FILES,
  },
  {
    word: 'grandfathered',
    pattern:
      /\bgrandfather(ed|ing)?\b|known[ -]violations?\b|\bbaseline of violations\b/i,
    instead: NO_DEBT,
    exempt: DEBT_POLICY_FILES,
  },
];

export type TextFile = { readonly path: string; readonly text: string };

const TEXT_FILE =
  /\.(ts|tsx|js|mjs|cjs|mts|cts|json|jsonc|md|yml|yaml|feature|qnt|html|css|sh|toml|grit)$/;
const EXEMPT =
  /(^|\/)libs\/tools-harness-ts\/scripts\/banned-words(\.test)?\.ts$|^scripts\/banned-words(\.test)?\.ts$|(^|\/)\.agents\/skills\/(impeccable|ui-ux-pro-max)\//;

export function isWordedFile(path: string): boolean {
  return TEXT_FILE.test(path) && !EXEMPT.test(path);
}

function pathViolations(
  banned: BannedWord,
  paths: readonly string[]
): string[] {
  return paths
    .filter((path) => banned.pattern.test(path))
    .map((path) => `${path}: "${banned.word}" — write ${banned.instead}`);
}

function lineViolations(banned: BannedWord, file: TextFile): string[] {
  if (banned.exempt?.test(file.path)) return [];
  const out: string[] = [];
  const lines = file.text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (banned.pattern.test(lines[i] ?? '')) {
      out.push(
        `${file.path}:${i + 1}: "${banned.word}" — write ${banned.instead}`
      );
    }
  }
  return out;
}

export function bannedWordViolations(input: {
  readonly paths: readonly string[];
  readonly files: readonly TextFile[];
}): readonly string[] {
  const out: string[] = [];
  for (const banned of BANNED) {
    out.push(...pathViolations(banned, input.paths));
    for (const file of input.files) out.push(...lineViolations(banned, file));
  }
  return out;
}
