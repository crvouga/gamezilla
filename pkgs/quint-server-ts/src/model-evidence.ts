// @io-wall-ok filesystem

import { readFileSync } from 'node:fs';
import { recordEvidence } from '@pkgs/conformance-server-ts/evidence-store';
import type { Layer, Obligation } from '@pkgs/conformance-shared-ts/evidence';
import { sha256 } from '@pkgs/conformance-shared-ts/evidence';

export type ModelEvidenceInput = {
  readonly packageName: string;
  readonly specPath: string;
  readonly specUri: string;
  readonly reportDir: string;
};

export type RecordObligation = (obligation: Obligation) => void;

export function modelEvidence(input: ModelEvidenceInput): RecordObligation {
  const specSha256 = sha256(readFileSync(input.specPath, 'utf8'));
  return (obligation) =>
    recordEvidence(input.reportDir, {
      specUri: input.specUri,
      kind: 'dynamics',
      specSha256,
      packageName: input.packageName,
      obligations: [obligation],
    });
}

const DETAIL_CHARS = 2000;

export function failureDetail(cause: unknown): string {
  const text = cause instanceof Error ? cause.message : String(cause);
  return text.length <= DETAIL_CHARS ? text : `${text.slice(0, DETAIL_CHARS)}…`;
}

export async function decide(input: {
  readonly record: RecordObligation;
  readonly id: string;
  readonly layer: Layer;
  readonly body: () => Promise<string | undefined> | string | undefined;
}): Promise<void> {
  const { record, id, layer } = input;
  let detail: string | undefined;
  try {
    detail = await input.body();
  } catch (cause) {
    record({ id, layer, status: 'fail', detail: failureDetail(cause) });
    throw cause;
  }
  record(
    detail === undefined
      ? { id, layer, status: 'pass' }
      : { id, layer, status: 'pass', detail }
  );
}
