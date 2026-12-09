import { parseFactoryConfig } from './factory-config';
import type { FactoryInstructions } from './factory-context';

export const TEST_CONFIG = parseFactoryConfig(
  JSON.stringify({
    trusted: ['owner', 'alice', 'github-actions[bot]'],
    labels: {
      goal: 'goal',
      ready: 'agent-ready',
      triage: 'triage',
      claimed: 'claimed',
      agent: 'agent-generated',
      bugReport: 'bug-report',
      paused: 'factory-paused',
      allowGovernance: 'allow-governance-change',
      repairPrefix: 'repair-',
      planned: 'planned',
      ciFailure: 'ci-failure',
    },
    excludeLabels: ['do-not-merge', 'triage'],
    priorityLabels: ['ci-failure', 'bug-report', 'bug'],
    maxRepairRounds: 3,
    maxExpiredClaims: 3,
    leaseMinutes: 45,
    reapGraceMinutes: 5,
    maxChildIssuesPerGoal: 5,
    protectedPaths: ['.github/**', '**/*.tf'],
    reviewProtectedPaths: ['package.json', 'libs/auth-*/**'],
    platforms: {
      t3code: {
        authMode: 'subscription-cli',
        allowed: true,
        notes: 'subscription CLIs',
      },
      paradev: {
        authMode: 'subscription-cli',
        allowed: true,
        notes: 'subscription CLIs',
      },
      orca: {
        authMode: 'subscription-cli',
        allowed: true,
        notes: 'subscription CLIs',
      },
      'super.engineering': {
        authMode: 'subscription-cli',
        allowed: true,
        notes: 'subscription CLIs',
      },
      'claude-routines': {
        authMode: 'subscription-oauth',
        allowed: true,
        notes: 'subscription oauth',
      },
      'codex-automations': {
        authMode: 'subscription-cli',
        allowed: true,
        notes: 'subscription login',
      },
      antigravity: {
        authMode: 'subscription-oauth',
        allowed: true,
        notes: 'subscription login',
      },
      'cursor-automations': {
        authMode: 'metered-api',
        allowed: false,
        notes: 'flagged metered API billing',
      },
    },
    roles: {
      worker: [],
      planner: [],
      reviewer: [],
    },
    reviewers: [],
    quotaBudgets: {
      claude: { maxActiveClaims: 2, cooldownMinutes: 5 },
      codex: { maxActiveClaims: 2, cooldownMinutes: 5 },
    },
    idleAlertMinutes: 120,
    operatorActions: [],
    requiredChecks: ['verify:end', 'factory-scope'],
    baseBranch: 'main',
    localVerify: ['verify'],
    worktreeSetup: ['setup'],
    regressionTest: 'test {files}',
    testFilePattern: '\\.test\\.ts$',
    createLabels: true,
    controlIssueTitle: 'Software factory control',
    failureBreaker: { maxIssues: 3, windowMinutes: 60 },
  }),
  'test config'
);

export const TEST_INSTRUCTIONS: FactoryInstructions = {
  harnessPrompt: ['run next'],
  issue: ['fix the issue'],
  repair: ['repair the pull request'],
  goal: ['plan the goal'],
  review: ['review the diff against the spec'],
  join: ['join'],
};
