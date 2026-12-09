// @io-wall-ok filesystem
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  arrayOf,
  type Guard,
  integerBetween,
  isBoolean,
  isObjectValue,
  isString,
  objectOf,
  recordOf,
} from './checked-shape';

export const FACTORY_CONFIG_PATH = 'libs/tools-harness-ts/factory/config.json';

export const FACTORY_INSTRUCTIONS_PATH =
  'libs/tools-harness-ts/factory/instructions.json';

const LABEL_KEYS = [
  'goal',
  'ready',
  'triage',
  'claimed',
  'agent',
  'bugReport',
  'paused',
  'allowGovernance',
  'repairPrefix',
  'planned',
  'ciFailure',
] as const;

type LabelKey = (typeof LABEL_KEYS)[number];

export type FactoryLabels = Readonly<Record<LabelKey, string>>;

export type PlatformPolicy = {
  readonly authMode: string;
  readonly allowed: boolean;
  readonly notes: string;
};

export type RoleIdentities = {
  readonly worker: readonly string[];
  readonly planner: readonly string[];
  readonly reviewer: readonly string[];
};

export type ReviewerConfig = {
  readonly login: string;
  readonly platform: string;
  readonly vendor: string;
};

export type QuotaBudget = {
  readonly maxActiveClaims: number;
  readonly cooldownMinutes: number;
};

export type OperatorAction = {
  readonly id: string;
  readonly summary: string;
  readonly steps: readonly string[];
};

export type FactoryConfig = {
  readonly trusted: readonly string[];
  readonly labels: FactoryLabels;
  readonly excludeLabels: readonly string[];
  readonly priorityLabels: readonly string[];
  readonly maxRepairRounds: number;
  readonly maxExpiredClaims: number;
  readonly leaseMinutes: number;
  readonly reapGraceMinutes: number;
  readonly maxChildIssuesPerGoal: number;
  readonly protectedPaths: readonly string[];
  readonly reviewProtectedPaths: readonly string[];
  readonly platforms: Readonly<Record<string, PlatformPolicy>>;
  readonly roles: RoleIdentities;
  readonly reviewers: readonly ReviewerConfig[];
  readonly maxActiveClaims?: number;
  readonly quotaBudgets: Readonly<Record<string, QuotaBudget>>;
  readonly idleAlertMinutes: number;
  readonly operatorActions: readonly OperatorAction[];
  readonly requiredChecks: readonly string[];
  readonly baseBranch: string;
  readonly localVerify: readonly string[];
  readonly worktreeSetup: readonly string[];
  readonly regressionTest?: string;
  readonly testFilePattern: string;
  readonly createLabels: boolean;
  readonly controlIssueTitle: string;
  readonly failureBreaker: {
    readonly maxIssues: number;
    readonly windowMinutes: number;
  };
};

const isText: Guard<string> = (value): value is string =>
  isString(value) && value.trim() !== '';

const isTextList = arrayOf(isText);

const isNonEmptyTextList: Guard<readonly string[]> = (
  value
): value is readonly string[] => isTextList(value) && value.length > 0;

const isRegExpSource: Guard<string> = (value): value is string => {
  if (!isText(value)) return false;
  try {
    return new RegExp(value).source.length > 0;
  } catch {
    return false;
  }
};

const isRegressionCommand: Guard<string> = (value): value is string =>
  isText(value) && value.includes('{files}');

const isLabels: Guard<FactoryLabels> = (value): value is FactoryLabels =>
  isObjectValue(value) && LABEL_KEYS.every((key) => isText(value[key]));

const isPlatformPolicy = objectOf({
  authMode: isText,
  allowed: isBoolean,
  notes: isText,
});

const isPlatforms: Guard<Readonly<Record<string, PlatformPolicy>>> = (
  value
): value is Readonly<Record<string, PlatformPolicy>> =>
  recordOf(isPlatformPolicy)(value) && Object.keys(value).length > 0;

const isRoles: Guard<RoleIdentities> = objectOf({
  worker: isTextList,
  planner: isTextList,
  reviewer: isTextList,
});

const isReviewerList: Guard<readonly ReviewerConfig[]> = arrayOf(
  objectOf({ login: isText, platform: isText, vendor: isText })
);

const isQuotaBudget = objectOf({
  maxActiveClaims: integerBetween(1, 20),
  cooldownMinutes: integerBetween(0, 1440),
});

const isQuotaBudgets: Guard<Readonly<Record<string, QuotaBudget>>> = (
  value
): value is Readonly<Record<string, QuotaBudget>> =>
  recordOf(isQuotaBudget)(value) && Object.keys(value).length > 0;

const isOperatorActions: Guard<readonly OperatorAction[]> = arrayOf(
  objectOf({
    id: isText,
    summary: isText,
    steps: isNonEmptyTextList,
  })
);

const FIELDS: Readonly<Record<string, Guard<unknown>>> = {
  trusted: isNonEmptyTextList,
  labels: isLabels,
  excludeLabels: isTextList,
  priorityLabels: isTextList,
  maxRepairRounds: integerBetween(1, 10),
  maxExpiredClaims: integerBetween(1, 10),
  leaseMinutes: integerBetween(5, 1440),
  reapGraceMinutes: integerBetween(1, 60),
  maxChildIssuesPerGoal: integerBetween(1, 20),
  protectedPaths: isNonEmptyTextList,
  reviewProtectedPaths: isNonEmptyTextList,
  platforms: isPlatforms,
  roles: isRoles,
  reviewers: isReviewerList,
  quotaBudgets: isQuotaBudgets,
  idleAlertMinutes: integerBetween(5, 10080),
  operatorActions: isOperatorActions,
  requiredChecks: isNonEmptyTextList,
  baseBranch: isText,
  localVerify: isNonEmptyTextList,
  worktreeSetup: isTextList,
  testFilePattern: isRegExpSource,
  createLabels: isBoolean,
  controlIssueTitle: isText,
  failureBreaker: objectOf({
    maxIssues: integerBetween(1, 100),
    windowMinutes: integerBetween(1, 1440),
  }),
};

const OPTIONAL_FIELDS: Readonly<Record<string, Guard<unknown>>> = {
  maxActiveClaims: integerBetween(1, 50),
  regressionTest: isRegressionCommand,
};

function unknownKeys(
  value: Readonly<Record<string, unknown>>,
  known: readonly string[],
  where: string
): string[] {
  return Object.keys(value)
    .filter((key) => !known.includes(key))
    .map((key) => `${where}${key} is not a known setting`);
}

export function factoryConfigErrors(value: unknown): readonly string[] {
  if (!isObjectValue(value)) return ['the config must be a JSON object'];
  const known = [...Object.keys(FIELDS), ...Object.keys(OPTIONAL_FIELDS)];
  const errors = unknownKeys(value, known, '');
  for (const [key, guard] of Object.entries(FIELDS))
    if (!guard(value[key])) errors.push(`${key} is missing or invalid`);
  for (const [key, guard] of Object.entries(OPTIONAL_FIELDS))
    if (value[key] !== undefined && !guard(value[key]))
      errors.push(`${key} is invalid`);
  const labels = value['labels'];
  if (isObjectValue(labels))
    errors.push(...unknownKeys(labels, LABEL_KEYS, 'labels.'));
  return errors;
}

const isFactoryConfig: Guard<FactoryConfig> = (value): value is FactoryConfig =>
  factoryConfigErrors(value).length === 0;

export function parseFactoryConfig(
  text: string,
  source: string
): FactoryConfig {
  const parsed: unknown = JSON.parse(text);
  if (isFactoryConfig(parsed)) return parsed;
  const errors = factoryConfigErrors(parsed);
  throw new TypeError(
    `invalid factory config ${source}:\n${errors.map((error) => `  - ${error}`).join('\n')}`
  );
}

export function factoryRoot(): string {
  return join(import.meta.dirname, '../../..');
}

export function loadFactoryConfig(root: string = factoryRoot()): FactoryConfig {
  const path = join(root, FACTORY_CONFIG_PATH);
  return parseFactoryConfig(readFileSync(path, 'utf8'), path);
}

const GLOB_TOKEN = /\*\*\/|\/\*\*$|\*\*|\*|\?/g;

const GLOB_REPLACEMENT: Readonly<Record<string, string>> = {
  '**/': '(?:.*/)?',
  '/**': '(?:/.*)?',
  '**': '.*',
  '*': '[^/]*',
  '?': '[^/]',
};

export function globToRegExp(glob: string): RegExp {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  const source = escaped.replace(
    GLOB_TOKEN,
    (token) => GLOB_REPLACEMENT[token] ?? token
  );
  return new RegExp(`^${source}$`);
}

export function protectedMatches(
  paths: readonly string[],
  globs: readonly string[]
): readonly string[] {
  const patterns = globs.map(globToRegExp);
  return paths
    .filter((path) => patterns.some((pattern) => pattern.test(path)))
    .sort();
}

export function repairLabel(config: FactoryConfig, round: number): string {
  return `${config.labels.repairPrefix}${String(round)}`;
}

export function factoryLabelNames(config: FactoryConfig): readonly string[] {
  const { repairPrefix, ...named } = config.labels;
  const rounds = Array.from(
    { length: config.maxRepairRounds },
    (_, index) => `${repairPrefix}${String(index + 1)}`
  );
  return [...new Set([...Object.values(named), ...rounds])];
}
