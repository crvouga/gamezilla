type BannedWord = {
  readonly word: string;
  readonly pattern: RegExp;
  readonly instead: string;
};

const BANNED: readonly BannedWord[] = [
  {
    word: 'e2e',
    pattern:
      /(?<![0-9A-Za-z])[eE]2[eE](?![0-9a-f])|(?<=[a-z])E2[Ee](?![0-9a-z])/,
    instead:
      'spec (behavior tests, `test:spec`), harness (`tests/harness/`) or test hooks (`VITE_TEST_HOOKS`)',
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

function lineViolations(
  file: TextFile,
  word: string,
  pattern: RegExp,
  instead: string
): string[] {
  return file.text
    .split('\n')
    .flatMap((line, index) =>
      pattern.test(line)
        ? [`${file.path}:${index + 1}: "${word}" — write ${instead}`]
        : []
    );
}

export function bannedWordViolations(input: {
  readonly paths: readonly string[];
  readonly files: readonly TextFile[];
}): readonly string[] {
  const out: string[] = [];
  for (const { word, pattern, instead } of BANNED) {
    for (const path of input.paths) {
      if (pattern.test(path)) out.push(`${path}: "${word}" — write ${instead}`);
    }
    for (const file of input.files) {
      out.push(...lineViolations(file, word, pattern, instead));
    }
  }
  return out;
}
