import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseChecked } from './checked-shape';
import {
  BUDGETS_PATH,
  type CiBudgets,
  ciBudgetsGuard,
  parseCiBudgets,
  type SerializedJob,
  type StageBudget,
} from './ci-budgets';

export type Draft<T> = { -readonly [K in keyof T]: Draft<T[K]> };

export const REPOSITORY_ROOT = join(import.meta.dirname, '../../..');

function readBudgetsText(): string {
  return readFileSync(join(REPOSITORY_ROOT, BUDGETS_PATH), 'utf8');
}

export function loadBudgets(): CiBudgets {
  return parseCiBudgets(readBudgetsText());
}

export function editBudgets(
  change: (draft: Draft<CiBudgets>) => void
): CiBudgets {
  const draft: Draft<CiBudgets> = parseChecked(
    ciBudgetsGuard,
    readBudgetsText(),
    BUDGETS_PATH
  );
  change(draft);
  return draft;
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
