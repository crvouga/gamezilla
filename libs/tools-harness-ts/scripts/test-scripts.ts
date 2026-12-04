// @io-wall-ok filesystem
export const GATE_TEST_SCRIPTS = [
  'test',
  'test:contract',
  'test:contract:render',
  'test:spec',
  'test:integration',
] as const;

export const POSIX_TEST_SCRIPT = 'test:posix';

const SPEC_RUNNER = 'libs/harness-ts/scripts/test-spec.ts';
const HARNESS_DIR = 'tests/harness/';
const HARNESS_PRELOAD = '@libs/harness-ts/preload';

const BANNED_FLAGS: readonly { readonly flag: string; readonly why: string }[] =
  [
    {
      flag: '--pass-with-no-tests',
      why: 'a broken path filter would pass silently — drop the flag, and drop the script if the package has no tests',
    },
    {
      flag: '--rerun-each',
      why: 'reruns hide flakes — fix the flaky test',
    },
    {
      flag: '--retry',
      why: 'retries hide flakes — fix the flaky test',
    },
  ];

const TEST_FILE = /\.(test|spec)\.(ts|tsx)$/;

const NATIVE_RUNNERS = [
  'libs/tools-harness-ts/scripts/swift-task.ts test',
  'libs/tools-harness-ts/scripts/xcode-task.ts test',
] as const;
const NATIVE_TEST_FILE = /^tests\/.*\.swift$/;

type ParsedBunTest = {
  readonly filters: readonly string[];
  readonly ignores: readonly string[];
};

const FLAGS_WITH_VALUE = new Set([
  '--preload',
  '--tsconfig-override',
  '--timeout',
  '--conditions',
  '--reporter',
  '--reporter-outfile',
  '--test-name-pattern',
  '-t',
]);

function unquote(value: string): string {
  return value.replace(/^['"]|['"]$/g, '');
}

const ENV_ASSIGNMENT_TOKEN = /^[A-Za-z_][A-Za-z0-9_]*=/;

function parseBunTest(script: string): ParsedBunTest | null {
  const tokens = script.trim().split(/\s+/);
  const firstCommandToken = tokens.findIndex(
    (token) => !ENV_ASSIGNMENT_TOKEN.test(token)
  );
  const start = firstCommandToken === -1 ? tokens.length : firstCommandToken;
  if (tokens[start] !== 'bun' || tokens[start + 1] !== 'test') return null;
  const filters: string[] = [];
  const ignores: string[] = [];
  let skipValue = false;
  for (const token of tokens.slice(start + 2)) {
    if (skipValue) {
      skipValue = false;
    } else if (token.startsWith('--path-ignore-patterns=')) {
      ignores.push(unquote(token.slice('--path-ignore-patterns='.length)));
    } else if (FLAGS_WITH_VALUE.has(token)) {
      skipValue = true;
    } else if (!token.startsWith('-')) {
      filters.push(unquote(token).replace(/^\.\//, ''));
    }
  }
  return { filters, ignores };
}

function matchesFilter(file: string, filter: string): boolean {
  return filter.includes('*')
    ? new Bun.Glob(filter).match(file)
    : file.includes(filter);
}

function filesRunBy(
  script: string,
  testFiles: readonly string[]
): readonly string[] | null {
  if (script.includes(SPEC_RUNNER)) {
    return testFiles.filter((file) => file.startsWith(HARNESS_DIR));
  }
  if (NATIVE_RUNNERS.some((runner) => script.endsWith(runner))) {
    return testFiles.filter((file) => NATIVE_TEST_FILE.test(file));
  }
  const parsed = parseBunTest(script);
  if (parsed === null) return null;
  return testFiles.filter(
    (file) =>
      !parsed.ignores.some((glob) => new Bun.Glob(glob).match(file)) &&
      (parsed.filters.length === 0 ||
        parsed.filters.some((filter) => matchesFilter(file, filter)))
  );
}

const CONTRACT_PART_SCRIPT = /^test:contract:\d+$/;

function solidWithoutCompilerConfig(script: string): boolean {
  return (
    /(?:^|\s)bun\s/.test(script) &&
    script.includes('@pkgs/bun-test-solid-client-ts/') &&
    !/--tsconfig-override(?:=|\s+)\.\.\/\.\.\/tsconfig\.json(?:\s|$)/.test(
      script
    )
  );
}

function harnessWithoutTimeout(script: string): boolean {
  return (
    script.includes(HARNESS_PRELOAD) && !/--timeout(?:=|\s+)\d/.test(script)
  );
}

function scriptViolations(name: string, script: string): string[] {
  const out: string[] = [];
  if (solidWithoutCompilerConfig(script))
    out.push(
      `"${name}" loads Solid without the canonical compiler config — add --tsconfig-override ../../tsconfig.json so isolated runs resolve the same workspace modules`
    );
  if (!name.startsWith('test')) return out;
  if (harnessWithoutTimeout(script))
    out.push(
      `"${name}" preloads ${HARNESS_PRELOAD} without --timeout: bun applies the preload's default timeout to the first test file only, so pass PRODUCT_HARNESS_TIMEOUT_MS (--timeout 240000)`
    );
  for (const { flag, why } of BANNED_FLAGS) {
    if (script.includes(flag)) out.push(`"${name}" uses ${flag}: ${why}`);
  }
  return out;
}

function gateScriptNames(scripts: Readonly<Record<string, string>>): string[] {
  return [
    ...GATE_TEST_SCRIPTS,
    ...Object.keys(scripts).filter((name) => CONTRACT_PART_SCRIPT.test(name)),
    POSIX_TEST_SCRIPT,
  ];
}

function runsSpecs(script: string, specDomains: readonly string[]): boolean {
  return script.includes(SPEC_RUNNER) && specDomains.length > 0;
}

function gateViolations(
  input: {
    readonly scripts: Readonly<Record<string, string>>;
    readonly specDomains?: readonly string[];
  },
  testFiles: readonly string[]
): { readonly problems: string[]; readonly reached: ReadonlySet<string> } {
  const problems: string[] = [];
  const reached = new Set<string>();
  for (const name of gateScriptNames(input.scripts)) {
    const script = input.scripts[name];
    if (script === undefined) continue;
    const files = filesRunBy(script, testFiles);
    if (files === null) {
      problems.push(
        `"${name}" is not \`bun test …\`, the harness spec runner or a native test runner, so which tests it runs cannot be verified`
      );
      continue;
    }
    if (files.length === 0 && !runsSpecs(script, input.specDomains ?? [])) {
      problems.push(
        `"${name}" runs no test files — delete the script, or fix its path filter`
      );
    }
    for (const file of files) reached.add(file);
  }
  return { problems, reached };
}

export function testScriptViolations(input: {
  readonly scripts: Readonly<Record<string, string>>;
  readonly files: readonly string[];
  readonly specDomains?: readonly string[];
}): readonly string[] {
  const testFiles = input.files.filter(
    (file) =>
      (TEST_FILE.test(file) || NATIVE_TEST_FILE.test(file)) &&
      !file.startsWith('node_modules/')
  );
  const gate = gateViolations(input, testFiles);
  const orphans = testFiles.filter((file) => !gate.reached.has(file));
  return [
    ...Object.entries(input.scripts).flatMap(([name, script]) =>
      scriptViolations(name, script)
    ),
    ...gate.problems,
    ...(orphans.length > 0
      ? [
          `test files no gate script runs (${[...GATE_TEST_SCRIPTS, POSIX_TEST_SCRIPT].join(', ')}) — they never execute:\n    ${orphans.join('\n    ')}`,
        ]
      : []),
  ];
}
