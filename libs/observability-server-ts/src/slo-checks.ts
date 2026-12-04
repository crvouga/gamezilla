import { HISTOGRAM_BOUNDARIES } from '@pkgs/observability-root-shared-ts/metric-contract';
import {
  alertedObjective,
  bundleIssues,
  standardAlerts,
} from '@pkgs/openslo-shared-ts/alert-policy';
import type { OpenSloDoc, Slo } from '@pkgs/openslo-shared-ts/model';
import { ENVIRONMENT_PLACEHOLDER } from './alert-links';
import type { AlertRule } from './alert-rule';
import {
  EMITTED_METRICS,
  type EmittedMetric,
  emittedMetric,
  emittedSeriesNames,
  labelOf,
  labelsOf,
  seriesNamesOf,
} from './emitted-metrics';
import { freshnessIssues } from './evidence-freshness';
import { tierOf, tiersFor } from './slo-alerts';
import type { Indicator, Matcher, MetricIndicator } from './slo-indicators';
import { INDICATORS, isSampled, metricIndicators } from './slo-indicators';
import { bucketLabel } from './slo-promql';

export type ObjectiveFile = {
  readonly path: string;
  readonly live: boolean;
  readonly doc: OpenSloDoc;
};

export function catalogIssues(
  files: readonly ObjectiveFile[]
): readonly string[] {
  const issues: string[] = [];
  const names = INDICATORS.map((i) => i.sli);
  for (const [i, name] of names.entries()) {
    if (names.indexOf(name) !== i)
      issues.push(`the catalog names indicator ${name} twice`);
  }
  for (const file of files) issues.push(...bindingIssues(file));
  const liveSlis = new Set(
    files.flatMap((file) =>
      file.live ? file.doc.slos.map((slo) => slo.indicator) : []
    )
  );
  for (const entry of INDICATORS) {
    if (!liveSlis.has(entry.sli)) {
      issues.push(
        `the catalog binds indicator ${entry.sli}, which no SLO of a live objective file uses`
      );
    }
  }
  for (const indicator of metricIndicators())
    issues.push(...indicatorIssues(indicator));
  issues.push(...freshnessIssues());
  for (const file of files) issues.push(...policyIssues(file));
  return issues;
}

function bindingIssues(file: ObjectiveFile): readonly string[] {
  const issues: string[] = [];
  for (const slo of file.doc.slos) {
    const bound = INDICATORS.some((i) => i.sli === slo.indicator);
    if (file.live && !bound) {
      issues.push(
        `${file.path}: SLO ${slo.name} uses indicator ${slo.indicator}, which the catalog (libs/observability-server-ts/src/slo-indicators.ts) does not bind to an instrument`
      );
    }
    if (!file.live && bound) {
      issues.push(
        `${file.path}: indicator ${slo.indicator} is in the catalog but this file is not marked "# live"`
      );
    }
  }
  return issues;
}

const TYPE_FOR_KIND: Readonly<Record<MetricIndicator['kind'], string>> = {
  'counter-ratio': 'counter',
  'histogram-under': 'histogram',
  'sample-share': 'gauge',
  'sample-under': 'gauge',
};

export function indicatorIssues(indicator: MetricIndicator): readonly string[] {
  const found = EMITTED_METRICS.find(
    (m) => m.contract.name === indicator.metric
  );
  if (found === undefined) {
    return [`${indicator.sli}: no emitted metric named ${indicator.metric}`];
  }
  return [
    ...typeIssues(indicator, found),
    ...matcherIssuesOf(indicator),
    ...kindIssues(indicator, found),
    ...failureCountIssues(indicator),
  ];
}

function typeIssues(
  indicator: MetricIndicator,
  found: EmittedMetric
): readonly string[] {
  const want = TYPE_FOR_KIND[indicator.kind];
  if (found.contract.type === want) return [];
  return [
    `${indicator.sli}: ${indicator.kind} needs a ${want}, but ${indicator.metric} is a ${found.contract.type}`,
  ];
}

function matcherIssuesOf(indicator: MetricIndicator): readonly string[] {
  const matchers: readonly Matcher[] =
    indicator.kind === 'counter-ratio'
      ? [...indicator.scope, ...indicator.good]
      : indicator.scope;
  return matchers.flatMap((matcher) =>
    matcherIssues(indicator.sli, matcher, emittedMetric(indicator.metric))
  );
}

function kindIssues(
  indicator: MetricIndicator,
  found: EmittedMetric
): readonly string[] {
  if (indicator.kind === 'counter-ratio') {
    return indicator.good.length === 0
      ? [
          `${indicator.sli}: every event would be good; name what makes one good`,
        ]
      : [];
  }
  if (indicator.kind === 'histogram-under') {
    return boundIssues(
      indicator.sli,
      indicator.underSeconds,
      found.contract.unit
    );
  }
  if (indicator.kind === 'sample-under' && found.contract.unit !== 's') {
    return [
      `${indicator.sli}: a bound in seconds needs a gauge in seconds, not ${found.contract.unit}`,
    ];
  }
  return [];
}

function failureCountIssues(indicator: MetricIndicator): readonly string[] {
  const counts = indicator.failureCounts;
  if (counts === undefined || counts.page >= counts.push) return [];
  return [
    `${indicator.sli}: its failure-count page (${String(counts.page)}) needs at least as many bad events as its push (${String(counts.push)})`,
  ];
}

function matcherIssues(
  sli: string,
  matcher: Matcher,
  metric: EmittedMetric
): readonly string[] {
  const vocabulary = metric.contract.dimensions[matcher.dimension];
  if (vocabulary === undefined) {
    return [
      `${sli}: ${metric.contract.name} has no dimension ${matcher.dimension} (it has ${Object.keys(metric.contract.dimensions).join(', ') || 'none'})`,
    ];
  }
  if (matcher.values.length === 0) {
    return [`${sli}: the ${matcher.dimension} matcher selects nothing`];
  }
  if (metric.openDimensions.includes(matcher.dimension)) return [];
  return matcher.values
    .filter((value) => !vocabulary.includes(value))
    .map(
      (value) =>
        `${sli}: ${matcher.dimension} is never "${value}" (it is one of ${vocabulary.join(', ')})`
    );
}

function boundIssues(
  sli: string,
  seconds: number,
  unit: string
): readonly string[] {
  const issues: string[] = [];
  if (unit !== 's') {
    issues.push(
      `${sli}: a bound in seconds needs a histogram in seconds, not ${unit}`
    );
  }
  if (!HISTOGRAM_BOUNDARIES.includes(seconds)) {
    issues.push(
      `${sli}: ${String(seconds)}s is not a bucket boundary, so no series counts "at most ${String(seconds)}s" (boundaries: ${HISTOGRAM_BOUNDARIES.join(', ')})`
    );
  }
  if (!/^"[0-9]+(\.[0-9]+)?"$/.test(bucketLabel(seconds))) {
    issues.push(
      `${sli}: ${String(seconds)}s does not print as a plain bucket label`
    );
  }
  return issues;
}

function policyIssues(file: ObjectiveFile): readonly string[] {
  const issues: string[] = [];
  for (const slo of file.doc.slos) {
    const indicator: Indicator | undefined = INDICATORS.find(
      (i) => i.sli === slo.indicator
    );
    if (indicator === undefined) continue;
    issues.push(...sloPolicyIssues(file.path, slo, indicator));
  }
  return issues;
}

function sloPolicyIssues(
  path: string,
  slo: Slo,
  indicator: Indicator
): readonly string[] {
  const where = `${path}: SLO ${slo.name}`;
  const issues = tierIssues(slo, where);
  if (slo.objectives.length !== 1) {
    return [
      ...issues,
      `${where} has ${String(slo.objectives.length)} objectives; an alerted SLO has exactly one`,
    ];
  }
  return [
    ...issues,
    ...budgetingIssues(slo, indicator, where),
    ...bundleIssuesOf(slo, where),
  ];
}

function tierIssues(slo: Slo, where: string): readonly string[] {
  try {
    tierOf(slo);
    return [];
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    return [`${where}: ${message}`];
  }
}

function budgetingIssues(
  slo: Slo,
  indicator: Indicator,
  where: string
): readonly string[] {
  const issues: string[] = [];
  if (!slo.timeWindow.isRolling)
    issues.push(`${where} must use a rolling window`);
  const sliced = isSampled(indicator);
  if (!sliced && slo.budgetingMethod !== 'Occurrences') {
    issues.push(
      `${where} must be budgeted by Occurrences; counts cannot be sliced`
    );
  }
  if (sliced && slo.budgetingMethod !== 'Timeslices') {
    issues.push(
      `${where} must be budgeted by Timeslices: each sample is one run of a check`
    );
  }
  return issues;
}

function bundleIssuesOf(slo: Slo, where: string): readonly string[] {
  if (alertedObjective(slo).target === 1) return [];
  const tiers = tiersFor(slo);
  return bundleIssues(slo, standardAlerts({ slo, tiers })).map(
    (issue) => `${where}: ${issue}`
  );
}

export function ruleIssues(rules: readonly AlertRule[]): readonly string[] {
  const issues: string[] = [];
  const keys = rules.map((r) => r.key);
  for (const rule of rules) {
    const where = `alert rule ${rule.key} (${rule.name})`;
    if (keys.indexOf(rule.key) !== keys.lastIndexOf(rule.key))
      issues.push(`${where} is declared twice`);
    for (const field of [
      'owner',
      'runbook_url',
      'investigate_command',
      'summary',
    ] as const) {
      if (rule[field].trim() === '') issues.push(`${where} has no ${field}`);
    }
    if (!rule.investigate_command.startsWith('bun obs ')) {
      issues.push(
        `${where}: investigate_command must be a bun obs command, got "${rule.investigate_command}"`
      );
    }
    if (!ENVIRONMENT_MATCHER.test(rule.expr)) {
      issues.push(
        `${where} does not select its environment (by label, or by a job's environment suffix), so environments sharing the stack would mix`
      );
    }
    issues.push(...expressionIssues(rule.expr).map((i) => `${where}: ${i}`));
  }
  return issues;
}

const ENVIRONMENT_MATCHER = new RegExp(
  `[a-z_]+=~?"[^"]*${ENVIRONMENT_PLACEHOLDER}[^"]*"`
);

const SELECTOR = /([a-zA-Z_:][a-zA-Z0-9_:]*)\{([^}]*)\}/g;
const MATCH = /([a-zA-Z_][a-zA-Z0-9_]*)\s*(=~|!~|!=|=)\s*"([^"]*)"/g;
const BACKEND_SERIES = new Set(['target_info', 'up']);

export function expressionIssues(expr: string): readonly string[] {
  const issues: string[] = [];
  const known = emittedSeriesNames();
  const selected: string[] = [];
  for (const [, name = '', body = ''] of expr.matchAll(SELECTOR)) {
    if (BACKEND_SERIES.has(name)) continue;
    if (!known.has(name)) {
      issues.push(`selects ${name}, which no emitted metric produces`);
      continue;
    }
    selected.push(name);
    issues.push(...labelProblems(name, body));
  }
  issues.push(...groupingProblems(expr, selected));
  return issues;
}

const GROUPING = /\b(?:by|without)\s*\(([^)]*)\)/g;

function groupingProblems(
  expr: string,
  selected: readonly string[]
): readonly string[] {
  if (selected.length === 0) return [];
  const carried = new Set(
    selected.flatMap((series) => {
      const metric = metricOfSeries(series);
      return metric === undefined ? [] : [...labelsOf(metric)];
    })
  );
  return [...expr.matchAll(GROUPING)]
    .flatMap(([, labels = '']) => labels.split(','))
    .map((label) => label.trim())
    .filter((label) => label !== '' && !carried.has(label))
    .filter((label, i, all) => all.indexOf(label) === i)
    .map((label) => `splits by ${label}, which no series it reads carries`);
}

function metricOfSeries(series: string): EmittedMetric | undefined {
  return EMITTED_METRICS.find((m) => seriesNamesOf(m).includes(series));
}

type LabelClause = {
  readonly label: string;
  readonly op: string;
  readonly value: string;
};

function labelProblems(series: string, body: string): readonly string[] {
  const metric = metricOfSeries(series);
  if (metric === undefined) return [];
  const labels = labelsOf(metric);
  return [...body.matchAll(MATCH)].flatMap(
    ([, label = '', op = '', value = '']) =>
      labelIssue(series, metric, labels, { label, op, value })
  );
}

function labelIssue(
  series: string,
  metric: EmittedMetric,
  labels: ReadonlySet<string>,
  clause: LabelClause
): readonly string[] {
  if (!labels.has(clause.label)) {
    return [`${series} has no label ${clause.label}`];
  }
  if (clause.label === 'le') return bucketIssues(series, clause.value);
  return valueIssues(series, metric, clause);
}

function bucketIssues(series: string, value: string): readonly string[] {
  const bounds = HISTOGRAM_BOUNDARIES.map(String);
  return value
    .split('|')
    .filter((bound) => !bounds.includes(bound))
    .map(
      (bound) =>
        `${series}{le} is never "${bound}" (it is one of ${bounds.join(', ')})`
    );
}

function valueIssues(
  series: string,
  metric: EmittedMetric,
  { label, op, value }: LabelClause
): readonly string[] {
  const dimension = Object.keys(metric.contract.dimensions).find(
    (d) => labelOf(d) === label
  );
  const vocabulary =
    dimension === undefined ? undefined : metric.contract.dimensions[dimension];
  if (
    vocabulary === undefined ||
    metric.openDimensions.includes(dimension ?? '')
  )
    return [];
  const values = op.includes('~') ? value.split('|') : [value];
  return values
    .filter((candidate) => !vocabulary.includes(candidate))
    .map(
      (v) =>
        `${series}{${label}} is never "${v}" (it is one of ${vocabulary.join(', ')})`
    );
}
