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
      human: 'needs-human',
      paused: 'factory-paused',
      allowGovernance: 'allow-governance-change',
      repairPrefix: 'repair-',
      planned: 'planned',
      ciFailure: 'ci-failure',
    },
    excludeLabels: ['needs-human', 'do-not-merge', 'triage'],
    priorityLabels: ['ci-failure', 'bug-report', 'bug'],
    maxRepairRounds: 3,
    leaseMinutes: 45,
    reapGraceMinutes: 5,
    maxChildIssuesPerGoal: 5,
    protectedPaths: ['.github/**', '**/*.tf'],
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
  join: ['join'],
};
