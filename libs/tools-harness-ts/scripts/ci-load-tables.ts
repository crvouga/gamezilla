import type { ConeLoad, FamilyLoad, LoadReport, PackageLoad } from './ci-load';
import {
  RUNNER_COUNT,
  RUNNER_RAM_GIB,
  RUNNER_VCPU,
  type RunnerFit,
  SLACK_SECONDS,
  SPEC_WORKER_CAP,
  WARM_START_SECONDS,
  WORK_BUDGET_SECONDS,
} from './ci-runner-capacity';

export function intro(report: LoadReport): string {
  return [
    'Unmeasured scripts follow `estimateTask`: the family median when that family has a sample, otherwise 60 seconds.',
    `${String(report.staleCostKeys)} cost keys name tasks outside the current graph and stay out of the cold total.`,
    'The unit-test median is one second, the recorder floor. A family with no sample, such as an unmeasured `verify:board-contract`, reserves 60 seconds until a cold Verification is harvested.',
  ].join(' ');
}

export function summaryTable(report: LoadReport): string {
  return [
    '| | |',
    '| --- | --- |',
    row('Packages', String(report.packages)),
    row('Verify scripts', String(report.tasks)),
    row('Measured scripts', String(report.measuredTasks)),
    row('Estimated scripts', String(report.estimatedTasks)),
    row('Stale cost keys', String(report.staleCostKeys)),
    row('Cold CPU', seconds(report.coldSeconds)),
    row(
      'Spec parts',
      `${seconds(report.specSeconds)} across ${String(report.specTasks)} tasks`
    ),
    row('Longest task', `${report.poleTask} ${seconds(report.poleSeconds)}`),
  ].join('\n');
}

export function familyTable(families: readonly FamilyLoad[]): string {
  const lines = ['| Family | Tasks | CPU |', '| --- | --- | --- |'];
  for (const family of families)
    lines.push(
      `| ${family.family} | ${String(family.tasks)} | ${seconds(family.seconds)} |`
    );
  return lines.join('\n');
}

export function leafTable(report: LoadReport): string {
  return [
    `${String(report.leaves.length)} leaves have verification scripts. On the warm runner their tasks run together, so the wall clock is the longest task plus the ${String(WARM_START_SECONDS)} s warm start.`,
    '',
    '| | |',
    '| --- | --- |',
    row('Leaf CPU, median', seconds(report.leafOwnP50)),
    row('Leaf CPU, 90th percentile', seconds(report.leafOwnP90)),
    row('Longest leaf task, 90th percentile', seconds(report.leafPoleP90)),
    row('Longest leaf task', seconds(report.leafPoleMax)),
  ].join('\n');
}

export function leafPackages(leaves: readonly PackageLoad[]): string {
  const lines = ['| Package | CPU | Longest task |', '| --- | --- | --- |'];
  for (const leaf of leaves)
    lines.push(
      `| ${leaf.name} | ${seconds(leaf.seconds)} | ${leaf.poleTask} ${seconds(leaf.poleSeconds)} |`
    );
  return lines.join('\n');
}

export function coneTable(cones: readonly ConeLoad[]): string {
  const lines = [
    'A cone is the package plus every transitive workspace dependent. A source change misses this CPU. The wall clock is the longest task in the cone when the runner has the slots below, because dependents wait on `src`, and `src` is not the long task.',
    '',
    '| Package | Packages | CPU | Longest task |',
    '| --- | --- | --- | --- |',
  ];
  for (const cone of cones)
    lines.push(
      `| ${cone.name} | ${String(cone.packages)} | ${seconds(cone.seconds)} | ${cone.poleTask} ${seconds(cone.poleSeconds)} |`
    );
  return lines.join('\n');
}

export function fitTable(fit: RunnerFit): string {
  return [
    `Slot allocation target ${String(WORK_BUDGET_SECONDS)} s. Warm start ${String(WARM_START_SECONDS)} s. Verdict slack ${String(SLACK_SECONDS)} s. Spec workers stay at or under ${String(SPEC_WORKER_CAP)} per runner.`,
    '',
    '| | |',
    '| --- | --- |',
    row('Runners per verification', String(fit.runners)),
    row('Spec slots per runner', String(fit.specSlots)),
    row('Other slots per runner', String(fit.otherSlots)),
    row('Cores required per runner', String(fit.cores)),
    row('Memory required per runner', `${String(fit.memoryGib)} GiB`),
    row('Estimated makespan', seconds(fit.makespanSeconds)),
    row(
      'Provision',
      `${String(RUNNER_COUNT)} × ${String(RUNNER_VCPU)} vCPU, ${String(RUNNER_RAM_GIB)} GB, Linux x64`
    ),
    row('Fits', fit.fits ? 'yes' : 'no'),
  ].join('\n');
}

function row(label: string, value: string): string {
  return `| ${label} | ${value} |`;
}

function seconds(value: number): string {
  return `${String(value)} s`;
}
