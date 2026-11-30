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
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record['specUri'] === 'string' &&
    typeof record['kind'] === 'string' &&
    (SPEC_KINDS as readonly string[]).includes(record['kind']) &&
    typeof record['specSha256'] === 'string' &&
    typeof record['packageName'] === 'string' &&
    Array.isArray(record['obligations']) &&
    record['obligations'].every(isObligation)
  );
}

function isObligation(value: unknown): value is Obligation {
  if (typeof value !== 'object' || value === null) return false;
  const obligation = value as Record<string, unknown>;
  return (
    typeof obligation['id'] === 'string' &&
    typeof obligation['layer'] === 'string' &&
    (LAYERS as readonly string[]).includes(obligation['layer']) &&
    (obligation['status'] === 'pass' || obligation['status'] === 'fail')
  );
}
