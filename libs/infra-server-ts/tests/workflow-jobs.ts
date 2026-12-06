import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  dict,
  either,
  type Infer,
  isJsonRecord,
  list,
  optional,
  parseShape,
  shape,
  text,
} from '@libs/infra-server-ts/wire-shape';

const workflowStep = shape({
  name: optional(text),
  uses: optional(text),
  run: optional(text),
  env: optional(isJsonRecord),
});

const workflowJob = shape({
  needs: optional(either(text, list(text))),
  if: optional(text),
  concurrency: optional(either(text, isJsonRecord)),
  outputs: optional(isJsonRecord),
  env: optional(isJsonRecord),
  steps: list(workflowStep),
});

const workflowFile = shape({ jobs: dict(workflowJob) });

export type WorkflowJob = Infer<typeof workflowJob>;

export function workflowJobs(
  fileName: string
): Readonly<Record<string, WorkflowJob>> {
  const source = readFileSync(
    join(import.meta.dir, '../../../.github/workflows', fileName),
    'utf8'
  );
  return parseShape(workflowFile, Bun.YAML.parse(source), fileName).jobs;
}
