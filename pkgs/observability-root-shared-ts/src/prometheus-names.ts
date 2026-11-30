import type { MetricContract } from './metric-contract';

const UNIT_SUFFIXES: Readonly<Record<string, string>> = {
  s: 'seconds',
  ms: 'milliseconds',
  us: 'microseconds',
  ns: 'nanoseconds',
  min: 'minutes',
  h: 'hours',
  d: 'days',
  By: 'bytes',
  KiBy: 'kibibytes',
  MiBy: 'mebibytes',
  '%': 'percent',
};

export function escapePrometheusName(name: string): string {
  return name.replace(/[^a-zA-Z0-9_:]/g, '_').replace(/_{2,}/g, '_');
}

function unitSuffix(unit: string): string | null {
  const withoutAnnotations = unit.replace(/\{[^}]*\}/g, '').trim();
  if (withoutAnnotations === '' || withoutAnnotations === '1') return null;
  const parts = withoutAnnotations.split('/');
  const words = parts.map((part) => UNIT_SUFFIXES[part] ?? part);
  const joined = words.length === 2 ? words.join('_per_') : words.join('_');
  return escapePrometheusName(joined);
}

export type PrometheusSeries =
  | { readonly kind: 'counter'; readonly total: string }
  | { readonly kind: 'gauge'; readonly value: string }
  | {
      readonly kind: 'histogram';
      readonly bucket: string;
      readonly sum: string;
      readonly count: string;
    };

export function prometheusFamily(
  contract: Pick<MetricContract, 'name' | 'unit' | 'type'>
): string {
  const base = escapePrometheusName(contract.name);
  const suffix = unitSuffix(contract.unit);
  return suffix === null || base.endsWith(`_${suffix}`)
    ? base
    : `${base}_${suffix}`;
}

export function prometheusSeries(
  contract: Pick<MetricContract, 'name' | 'unit' | 'type'>
): PrometheusSeries {
  const family = prometheusFamily(contract);
  if (contract.type === 'counter') {
    return {
      kind: 'counter',
      total: family.endsWith('_total') ? family : `${family}_total`,
    };
  }
  if (contract.type === 'gauge') return { kind: 'gauge', value: family };
  return {
    kind: 'histogram',
    bucket: `${family}_bucket`,
    sum: `${family}_sum`,
    count: `${family}_count`,
  };
}
