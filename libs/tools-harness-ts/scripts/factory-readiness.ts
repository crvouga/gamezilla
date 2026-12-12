// @io-wall-ok filesystem process
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PR_TASKS } from './ci-stage';
import {
  governanceInvariantViolations,
  REQUIRED_GOVERNANCE_PATHS,
} from './governance-violations';
import { MAIN_VERIFY_TASKS } from './turbo-ci-catalog';
import { catalogStageViolations } from './verification-stage';
import { NIGHTLY_SUITES } from './verify-profile';
import { readTaskCosts } from './verify-task-costs';

export function repositoryReadinessViolations(root: string): readonly string[] {
  const files: Record<string, string | null> = {};
  for (const path of REQUIRED_GOVERNANCE_PATHS)
    files[path] = readOptional(root, path);
  const workflowDir = join(root, '.github/workflows');
  if (existsSync(workflowDir)) {
    for (const name of readdirSync(workflowDir)) {
      if (!name.endsWith('.yml') && !name.endsWith('.yaml')) continue;
      const path = `.github/workflows/${name}`;
      files[path] = readFileSync(join(workflowDir, name), 'utf8');
    }
  }
  const checksDir = join(
    root,
    'libs/infra-shared-ts/tofu/modules/repository/required-checks'
  );
  if (existsSync(checksDir)) {
    for (const name of readdirSync(checksDir)) {
      if (!name.endsWith('.json')) continue;
      const path = `libs/infra-shared-ts/tofu/modules/repository/required-checks/${name}`;
      files[path] = readFileSync(join(checksDir, name), 'utf8');
    }
  }
  const nightly = Object.values(NIGHTLY_SUITES).flatMap((suite) => [
    ...suite.tasks,
  ]);
  return [
    ...governanceInvariantViolations(files),
    ...catalogStageViolations({
      tasks: [...MAIN_VERIFY_TASKS, ...nightly],
      prTasks: PR_TASKS,
      costs: readTaskCosts(),
    }),
  ];
}

function readOptional(root: string, path: string): string | null {
  const absolute = join(root, path);
  return existsSync(absolute) ? readFileSync(absolute, 'utf8') : null;
}

if (import.meta.main) {
  const violations = repositoryReadinessViolations(
    join(import.meta.dirname, '../../..')
  );
  if (violations.length > 0) {
    for (const violation of violations) console.error(violation);
    process.exitCode = 1;
  } else process.stdout.write('factory-readiness: integrity holds\n');
}
