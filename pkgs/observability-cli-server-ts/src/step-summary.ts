// @io-wall-ok filesystem

import { appendFileSync } from 'node:fs';

export function appendStepSummary(
  summaryPath: string | undefined,
  markdown: string
): void {
  if (summaryPath !== undefined && summaryPath !== '') {
    appendFileSync(summaryPath, `\n${markdown}\n`);
  }
}
