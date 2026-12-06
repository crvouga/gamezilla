import ts from 'typescript';

export const REQUIRED_COMPILER_OPTIONS: Readonly<Record<string, boolean>> = {
  strict: true,
  noUncheckedIndexedAccess: true,
  exactOptionalPropertyTypes: true,
  noPropertyAccessFromIndexSignature: true,
  noImplicitReturns: true,
  noFallthroughCasesInSwitch: true,
  noImplicitOverride: true,
  useUnknownInCatchVariables: true,
  allowUnreachableCode: false,
  allowUnusedLabels: false,
  forceConsistentCasingInFileNames: true,
  noUnusedLocals: true,
  noUnusedParameters: true,
  verbatimModuleSyntax: true,
  isolatedModules: true,
  noUncheckedSideEffectImports: true,
};

const WEAKENING_OPTIONS: Readonly<Record<string, boolean>> = {
  noImplicitAny: false,
  strictNullChecks: false,
  strictFunctionTypes: false,
  strictBindCallApply: false,
  strictPropertyInitialization: false,
  noImplicitThis: false,
  alwaysStrict: false,
  noCheck: true,
  suppressExcessPropertyErrors: true,
  suppressImplicitAnyIndexErrors: true,
};

export const GUARDED_BIOME_RULES: Readonly<Record<string, string>> = {
  noBannedTypes: 'complexity',
  noCommaOperator: 'complexity',
  noForEach: 'complexity',
  noConstAssign: 'correctness',
  noConstantCondition: 'correctness',
  noEmptyPattern: 'correctness',
  noInvalidUseBeforeDeclaration: 'correctness',
  noSwitchDeclarations: 'correctness',
  noUndeclaredDependencies: 'correctness',
  noUnreachable: 'correctness',
  noUnsafeFinally: 'correctness',
  noUnsafeOptionalChaining: 'correctness',
  noUnusedImports: 'correctness',
  noUnusedInstantiation: 'correctness',
  noUnusedVariables: 'correctness',
  noFloatingPromises: 'nursery',
  noImpliedEval: 'nursery',
  noMisusedPromises: 'nursery',
  useExhaustiveSwitchCases: 'nursery',
  noBlankTarget: 'security',
  noDangerouslySetInnerHtml: 'security',
  noDangerouslySetInnerHtmlWithChildren: 'security',
  noGlobalEval: 'security',
  useConst: 'style',
  noAsyncPromiseExecutor: 'suspicious',
  noConstantBinaryExpressions: 'suspicious',
  noDebugger: 'suspicious',
  noDoubleEquals: 'suspicious',
  noDuplicateDependencies: 'suspicious',
  noDuplicateObjectKeys: 'suspicious',
  noExplicitAny: 'suspicious',
  noExportsInTest: 'suspicious',
  noFallthroughSwitchClause: 'suspicious',
  noImplicitAnyLet: 'suspicious',
  noImportCycles: 'suspicious',
  noPrototypeBuiltins: 'suspicious',
  noRedeclare: 'suspicious',
  noSelfCompare: 'suspicious',
  noSkippedTests: 'suspicious',
  noVar: 'suspicious',
  noWith: 'suspicious',
  useErrorMessage: 'suspicious',
};

export const BIOME_CAPS: Readonly<Record<string, number>> = {
  noExcessiveCognitiveComplexity: 20,
  noExcessiveLinesPerFunction: 70,
  useMaxParams: 4,
  noExcessiveNestedCallbacks: 3,
  noExcessiveLinesPerFile: 500,
  noExcessiveClassesPerFile: 1,
};

type Json = Record<string, unknown>;

function isJson(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function compilerOptionsOf(text: string): Json {
  const parsed = ts.parseConfigFileTextToJson('tsconfig.json', text);
  const options = isJson(parsed.config)
    ? parsed.config['compilerOptions']
    : undefined;
  return isJson(options) ? options : {};
}

export function tsconfigViolations(path: string, text: string): string[] {
  const options = compilerOptionsOf(text);
  const isBase = path === 'tsconfig.base.json';
  const issues: string[] = [];
  for (const [name, required] of Object.entries(REQUIRED_COMPILER_OPTIONS)) {
    const value = options[name];
    if (isBase && value !== required)
      issues.push(`${path}: compilerOptions.${name} must be ${required}`);
    if (!isBase && value !== undefined && value !== required)
      issues.push(
        `${path}: compilerOptions.${name} weakens the base to ${String(value)}`
      );
  }
  for (const [name, weak] of Object.entries(WEAKENING_OPTIONS)) {
    if (options[name] === weak)
      issues.push(
        `${path}: compilerOptions.${name}=${weak} weakens static analysis`
      );
  }
  return issues;
}

function ruleLevel(entry: unknown): string | undefined {
  if (typeof entry === 'string') return entry;
  return isJson(entry) && typeof entry['level'] === 'string'
    ? entry['level']
    : undefined;
}

function ruleLimit(entry: unknown): number | undefined {
  if (!isJson(entry) || !isJson(entry['options'])) return undefined;
  const options = entry['options'];
  const limit = Object.values(options).find(
    (value) => typeof value === 'number'
  );
  return typeof limit === 'number' ? limit : undefined;
}

function lookupRule(rules: Json, group: string, name: string): unknown {
  const groupRules = rules[group];
  return isJson(groupRules) ? groupRules[name] : undefined;
}

function biomeGuardIssues(rules: Json): string[] {
  const issues: string[] = [];
  for (const [name, group] of Object.entries(GUARDED_BIOME_RULES)) {
    if (ruleLevel(lookupRule(rules, group, name)) !== 'error')
      issues.push(`biome.json: linter rule ${group}/${name} must be "error"`);
  }
  return issues;
}

const CAP_GROUPS: Readonly<Record<string, string>> = {
  noExcessiveCognitiveComplexity: 'complexity',
  noExcessiveLinesPerFunction: 'complexity',
  useMaxParams: 'complexity',
  noExcessiveNestedCallbacks: 'nursery',
  noExcessiveLinesPerFile: 'style',
  noExcessiveClassesPerFile: 'style',
};

function biomeCapIssues(rules: Json): string[] {
  const issues: string[] = [];
  for (const [name, cap] of Object.entries(BIOME_CAPS)) {
    const entry = lookupRule(rules, CAP_GROUPS[name] ?? '', name);
    const limit = ruleLimit(entry);
    if (ruleLevel(entry) !== 'error')
      issues.push(`biome.json: ${name} must be "error"`);
    else if (limit === undefined || limit > cap)
      issues.push(`biome.json: ${name} may not exceed ${cap}`);
  }
  return issues;
}

function biomeOverrideIssues(config: Json): string[] {
  return 'overrides' in config
    ? [
        'biome.json: overrides are not allowed; every rule applies to every file',
      ]
    : [];
}

export function biomeViolations(config: unknown): string[] {
  if (!isJson(config) || !isJson(config['linter']))
    return ['biome.json: the linter section is missing'];
  const rules = config['linter']['rules'];
  if (!isJson(rules)) return ['biome.json: linter.rules is missing'];
  return [
    ...biomeGuardIssues(rules),
    ...biomeCapIssues(rules),
    ...biomeOverrideIssues(config),
  ];
}

const OXLINT_REQUIREMENTS: readonly (readonly [RegExp, string])[] = [
  [/denyWarnings:\s*true/, 'options.denyWarnings must be true'],
  [
    /reportUnusedDisableDirectives:\s*'error'/,
    'unused disable directives must be errors',
  ],
  [/typeAware:\s*true/, 'options.typeAware must be true'],
];

export function oxlintViolations(configSource: string): string[] {
  const issues = OXLINT_REQUIREMENTS.filter(
    ([pattern]) => !pattern.test(configSource)
  ).map(([, message]) => `oxlint.config.mts: ${message}`);
  if (/['"]warn['"]/.test(configSource))
    issues.push(
      'oxlint.config.mts: a rule is a warning; every rule is an error or off'
    );
  return issues;
}

export const BLOCKING_WORKFLOWS = [
  'verify-pr.yml',
  'verify-full.yml',
  'deploy.yml',
  'verify-nightly.yml',
  'infra.yml',
] as const;
const EVASIONS = [
  /continue-on-error:\s*(?!false\b)\S+/,
  /\|\|\s*true\b/,
  /^\s*if:\s*false\s*$/m,
];

function blockingText(name: string, text: string): string {
  if (name !== 'verify-full.yml') return text;
  return text
    .replaceAll(
      "continue-on-error: ${{ github.workflow != 'Release' }}",
      'continue-on-error: false'
    )
    .replaceAll(
      /continue-on-error:[ \t]*true(?=[ \t]*\n[ \t]*uses:[ \t]*actions\/upload-artifact@[^\n]*\n[ \t]*with:[ \t]*\n[ \t]*name:[ \t]*(?:observability-traces-|turbo-summary-))/g,
      'continue-on-error: false'
    );
}

export function workflowViolations(
  workflows: ReadonlyMap<string, string>
): string[] {
  const issues: string[] = [];
  for (const name of BLOCKING_WORKFLOWS) {
    const raw = workflows.get(name);
    if (raw === undefined) {
      issues.push(`.github/workflows/${name}: a required workflow is missing`);
      continue;
    }
    const text = blockingText(name, raw);
    for (const evasion of EVASIONS)
      if (evasion.test(text))
        issues.push(
          `.github/workflows/${name}: ${evasion.source} lets a failing check pass`
        );
  }
  return issues;
}

export const P10_ENFORCEMENT_FILES: readonly string[] = [
  'libs/tools-harness-ts/scripts/p10-analyze.ts',
  'libs/tools-harness-ts/scripts/p10-config-policy.ts',
  'libs/tools-harness-ts/scripts/p10-lint.ts',
  'libs/tools-harness-ts/scripts/p10-policy.ts',
  'libs/tools-harness-ts/scripts/p10-recursion.ts',
  'libs/tools-harness-ts/scripts/p10-rules.ts',
  'libs/tools-harness-ts/scripts/p10-scope.ts',
  'libs/tools-harness-ts/scripts/p10-sources.ts',
  'libs/tools-harness-ts/scripts/p10-coverage.ts',
  'libs/tools-harness-ts/scripts/p10-walk.ts',
  'libs/tools-harness-ts/scripts/p10-fixture-shape.ts',
  'libs/tools-harness-ts/scripts/p10-fixtures-control-flow.ts',
  'libs/tools-harness-ts/scripts/p10-fixtures-state-and-types.ts',
  'libs/tools-harness-ts/scripts/p10-loop-bounds.ts',
  'libs/tools-harness-ts/scripts/p10-syntax.ts',
  'libs/tools-harness-ts/scripts/p10-syntax-bans.ts',
  'libs/tools-harness-ts/scripts/lint-package.ts',
  'libs/tools-harness-ts/p10-coverage.json',
  'biome.json',
  'oxlint.config.mts',
  'tsconfig.base.json',
];

export function wiringViolations(lintPackageSource: string): string[] {
  const issues: string[] = [];
  const p10Calls = lintPackageSource.match(/powerOfTenOk\(/g)?.length ?? 0;
  if (p10Calls < 3)
    issues.push(
      'libs/tools-harness-ts/scripts/lint-package.ts: the Power of 10 check must run in every package lint and in the root lint'
    );
  const commentCalls =
    lintPackageSource.match(/sourceCommentsOk\(/g)?.length ?? 0;
  if (commentCalls < 2)
    issues.push(
      'libs/tools-harness-ts/scripts/lint-package.ts: source comment verification must run in every package lint and in the root lint'
    );
  return issues;
}
