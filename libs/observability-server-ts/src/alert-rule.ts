import type { Route } from './slo-alerts';

export type AlertRule = {
  readonly key: string;
  readonly name: string;
  readonly expr: string;
  readonly for: string;
  readonly severity: 'critical' | 'warning';
  readonly owner: string;
  readonly slo: string;
  readonly tier: string;
  readonly route: Route;
  readonly capability: string;
  readonly covers: string;
  readonly slice_label: string;
  readonly summary: string;
  readonly runbook_url: string;
  readonly investigate_command: string;
  readonly logs_path: string;
  readonly traces_path: string;
  readonly budget_spent: string;
  readonly burn_threshold: number;
  readonly budget_expr: string;
  readonly production_only?: true;
};

export function ruleKey(policyName: string): string {
  let hash = 0x811c9dc5;
  for (const char of policyName) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0;
  }
  return `slo-${hash.toString(16).padStart(8, '0')}`;
}

export function percent(share: number): string {
  return `${String(Math.round(share * 1000) / 10)}%`;
}
