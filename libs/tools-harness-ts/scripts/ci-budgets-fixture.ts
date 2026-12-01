// @io-wall-ok filesystem
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BUDGETS_PATH,
  type CiBudgets,
  parseCiBudgets,
  type SerializedJob,
  type StageBudget,
} from './ci-budgets';

export type Draft<T> = { -readonly [K in keyof T]: Draft<T[K]> };

export const REPOSITORY_ROOT = join(import.meta.dirname, '../../..');

export function loadBudgets(): CiBudgets {
  return parseCiBudgets(
    readFileSync(join(REPOSITORY_ROOT, BUDGETS_PATH), 'utf8')
  );
}

export function editBudgets(
  change: (draft: Draft<CiBudgets>) => void
): CiBudgets {
  const draft = structuredClone(loadBudgets()) as Draft<CiBudgets>;
  change(draft);
  return draft as CiBudgets;
}

export function stageOf(
  draft: Draft<CiBudgets>,
  name: string
): Draft<StageBudget> {
  const stage = draft.stages[name];
  if (stage === undefined) throw new Error(`no stage ${name}`);
  return stage;
}

export function serializedJobOf(
  draft: Draft<CiBudgets>,
  name: string
): Draft<SerializedJob> {
  const job = draft.throughput.serializedJobs[name];
  if (job === undefined) throw new Error(`no serialized job ${name}`);
  return job;
}
