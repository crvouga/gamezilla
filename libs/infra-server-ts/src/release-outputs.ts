import { fieldOf } from './wire-shape.ts';
import type { Upload } from './worker-release';

export type DataOutcome = 'applied' | 'superseded';

export function releaseOutputLines(upload: Upload): readonly string[] {
  return upload.mode === 'version'
    ? [`mode=version`, `version_id=${upload.versionId}`]
    : ['mode=migration', 'version_id='];
}

export function dataOutputLines(outcome: DataOutcome): readonly string[] {
  return [`data=${outcome}`];
}

export function parseClaimRecord(text: string): DataOutcome {
  const outcome = fieldOf(JSON.parse(text), 'outcome');
  if (outcome === 'claimed') return 'applied';
  if (outcome === 'superseded') return outcome;
  throw new Error(`release data claim has no outcome: ${text.slice(0, 120)}`);
}
