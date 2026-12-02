import { isRecord } from './records';

export const SPEC_KINDS = [
  'behavior',
  'dynamics',
  'decisions',
  'structure',
  'objectives',
] as const;
export type SpecKind = (typeof SPEC_KINDS)[number];

export const LAYERS = [
  'specification',
  'implementation',
  'system',
  'release',
  'completeness',
] as const;
export type Layer = (typeof LAYERS)[number];

export type ObligationStatus = 'pass' | 'fail';

export type Obligation = {
  readonly id: string;
  readonly layer: Layer;
  readonly status: ObligationStatus;
  readonly detail?: string;
};

export type EvidenceRecord = {
  readonly specUri: string;
  readonly kind: SpecKind;
  readonly specSha256: string;
  readonly packageName: string;
  readonly obligations: readonly Obligation[];
};

export function sha256(text: string): string {
  return new Bun.CryptoHasher('sha256').update(text).digest('hex');
}

export function evidenceKey(specUri: string): string {
  return specUri
    .replace(/^specs\//, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function isEvidenceRecord(value: unknown): value is EvidenceRecord {
  if (!isRecord(value)) return false;
  return (
    typeof value['specUri'] === 'string' &&
    typeof value['kind'] === 'string' &&
    SPEC_KINDS.includes(value['kind']) &&
    typeof value['specSha256'] === 'string' &&
    typeof value['packageName'] === 'string' &&
    Array.isArray(value['obligations']) &&
    value['obligations'].every(isObligation)
  );
}

function isObligation(value: unknown): value is Obligation {
  if (!isRecord(value)) return false;
  return (
    typeof value['id'] === 'string' &&
    typeof value['layer'] === 'string' &&
    LAYERS.includes(value['layer']) &&
    (value['status'] === 'pass' || value['status'] === 'fail')
  );
}
