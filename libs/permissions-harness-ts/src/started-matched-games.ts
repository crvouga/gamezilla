import type { CaseInput } from '@libs/permissions-shared-ts/people';
import { countInput, DMN_INPUT } from '@libs/permissions-shared-ts/people';
import { utcMidnightOf } from '@libs/permissions-shared-ts/puzzle-ledger';

export function startedMatchedGameTimes(
  input: CaseInput,
  nowMs: number
): readonly string[] {
  const midnight = utcMidnightOf(nowMs);
  const at = (ms: number) => new Date(ms).toISOString();
  return [
    ...Array.from({ length: countInput(input, DMN_INPUT.matchedToday) }, () =>
      at(midnight)
    ),
    ...Array.from({ length: countInput(input, DMN_INPUT.matchedEarlier) }, () =>
      at(midnight - 1)
    ),
  ];
}
