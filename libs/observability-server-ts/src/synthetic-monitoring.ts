import type { MetricContract } from '@pkgs/observability-root-shared-ts/metric-contract';

export const PROBE_CHECKS = ['app-shell', 'api-ready', 'broker'] as const;

export type ProbeCheck = (typeof PROBE_CHECKS)[number];

export function probeJob(check: ProbeCheck, environment: string): string {
  return `${check}-${environment}`;
}

export const PROBE_SUCCESS_METRIC: MetricContract = {
  name: 'probe_success',
  description:
    'Synthetic Monitoring: 1 when a probe reached its target and every assertion held, 0 otherwise',
  type: 'gauge',
  unit: '{result}',
  dimensions: { job: PROBE_CHECKS },
};

export const PROBE_DURATION_METRIC: MetricContract = {
  name: 'probe_duration_seconds',
  description:
    'Synthetic Monitoring: how long one probe took, from DNS lookup to the last byte',
  type: 'gauge',
  unit: 's',
  dimensions: { job: PROBE_CHECKS },
};

export const PROBE_CERT_EXPIRY_METRIC: MetricContract = {
  name: 'probe_ssl_earliest_cert_expiry',
  description:
    'Synthetic Monitoring: when the earliest certificate the probe was shown expires (Unix seconds)',
  type: 'gauge',
  unit: '',
  dimensions: { job: PROBE_CHECKS },
};

export const PROBE_EVERY_SECONDS: Readonly<Record<ProbeCheck, number>> = {
  'app-shell': 60,
  'api-ready': 60,
  broker: 600,
};
