// @io-wall-ok filesystem
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isRecord } from './verify-plan-shape';

export const ROOT = join(import.meta.dirname, '../../..');

export type Step = {
  name?: string;
  run?: string;
  env?: Record<string, string>;
  uses?: string;
  if?: string;
  'timeout-minutes'?: number | string;
  with?: Record<string, string>;
};
export type Job = {
  name: string;
  strategy?: {
    'fail-fast'?: boolean | string;
    matrix?: { shard?: number[] | string; revision?: string };
  };
  env?: Record<string, string>;
  needs?: string[];
  if?: string;
  uses?: string;
  with?: Record<string, string>;
  permissions?: Record<string, string>;
  'timeout-minutes'?: number;
  steps?: Step[];
};
export type Workflow = {
  on: {
    workflow_dispatch?: { inputs: Record<string, { default: string }> };
    [event: string]: unknown;
  };
  permissions: Record<string, string>;
  env: Record<string, string>;
  concurrency: { group: string; 'cancel-in-progress': boolean | string };
  jobs: Record<string, Job>;
};

function isWorkflowShape(value: unknown): value is Workflow {
  return isRecord(value) && isRecord(value['on']) && isRecord(value['jobs']);
}

export function workflow(file: string): Workflow {
  const parsed: unknown = Bun.YAML.parse(
    readFileSync(join(ROOT, '.github/workflows', file), 'utf8')
  );
  if (!isWorkflowShape(parsed)) throw new Error(`${file} is not a workflow`);
  return parsed;
}
