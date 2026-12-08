import { isRecord, isString } from './json-shape';
import { redact } from './redact';
import {
  sloIssueMarker,
  sloIssueSince,
  sloIssueSinceMarker,
} from './slo-issue-marker';

export const ALERT_EVENT_TYPE = 'grafana-alert';

const MAX_ALERTS = 10;
const SUMMARY_CHARS = 300;
const BODY_LIMIT = 20_000;
const NAME = /^[a-z0-9][a-z0-9-]{0,99}$/;
const ENVIRONMENT = /^[a-z][a-z0-9-]{0,31}$/;
const ALERT_NAME = /^[A-Za-z0-9][A-Za-z0-9 ._:()/-]{0,159}$/;
const OWNER = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const HTTPS_URL =
  /^https:\/\/[A-Za-z0-9.-]{1,253}(?::\d{1,5})?(?:\/[A-Za-z0-9._~:/?#[\]@!$&*+,;=%-]{0,1000})?$/;
const COMMAND = /^bun obs [A-Za-z0-9 ._:=/@,-]{1,300}$/;

export type AlertSignal = {
  readonly id: string;
  readonly environment: string;
  readonly slo: string;
  readonly alertname: string;
  readonly route: 'page' | 'push';
  readonly firing: boolean;
  readonly startsAt: string;
  readonly summary: string;
  readonly owner: string;
  readonly runbookUrl: string | null;
  readonly dashboardUrl: string | null;
  readonly investigateCommand: string | null;
};

export type AlertIncident = {
  readonly id: string;
  readonly environment: string;
  readonly slo: string;
  readonly page: boolean;
  readonly firing: boolean;
  readonly signals: readonly AlertSignal[];
};

export type ParsedAlerts = {
  readonly signals: readonly AlertSignal[];
  readonly rejected: readonly string[];
};

function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

function stringMap(value: unknown): Readonly<Record<string, string>> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, string] =>
      isString(entry[1])
    )
  );
}

function matching(value: string | undefined, pattern: RegExp): string | null {
  return value !== undefined && pattern.test(value) ? value : null;
}

function plainText(text: string | undefined): string {
  const one = redact(text ?? '')
    .replace(/[^\x20-\x7e]+/g, ' ')
    .replace(/[<>@`|\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return one.length > SUMMARY_CHARS ? `${one.slice(0, SUMMARY_CHARS)}…` : one;
}

function timestamp(text: string | undefined): string | null {
  const ms = text === undefined ? Number.NaN : Date.parse(text);
  return Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null;
}

type Identity = {
  readonly environment: string;
  readonly alertname: string;
  readonly route: 'page' | 'push';
  readonly slo: string;
};

function routeOf(value: string | undefined): 'page' | 'push' | null {
  return value === 'page' || value === 'push' ? value : null;
}

function sloOf(
  labels: Readonly<Record<string, string>>,
  alertname: string
): string | null {
  const given = labels['slo'];
  if (given !== undefined) return matching(given, NAME);
  const derived = slug(alertname);
  return derived === '' ? null : derived;
}

function identityOf(
  labels: Readonly<Record<string, string>>
): Identity | string {
  const environment = matching(labels['environment'], ENVIRONMENT);
  if (environment === null) return 'an alert has no valid environment label';
  const alertname = matching(labels['alertname'], ALERT_NAME);
  if (alertname === null) return 'an alert has no valid alertname label';
  const route = routeOf(labels['route']);
  if (route === null) return 'an alert has an unknown route label';
  const slo = sloOf(labels, alertname);
  if (slo === null) return 'an alert has an invalid slo label';
  return { environment, alertname, route, slo };
}

function firingOf(status: unknown): boolean | null {
  if (status === 'firing') return true;
  return status === 'resolved' ? false : null;
}

function signalOf(raw: unknown): AlertSignal | string {
  if (!isRecord(raw)) return 'an alert is not an object';
  const labels = stringMap(raw['labels']);
  const notes = stringMap(raw['annotations']);
  const identity = identityOf(labels);
  if (isString(identity)) return identity;
  const startsAt = timestamp(
    isString(raw['startsAt']) ? raw['startsAt'] : undefined
  );
  if (startsAt === null) return 'an alert has no valid startsAt';
  const firing = firingOf(raw['status']);
  if (firing === null) return 'an alert has an unknown status';
  return {
    id: `${identity.environment}:${identity.slo}`,
    ...identity,
    firing,
    startsAt,
    summary: plainText(notes['summary']),
    owner: matching(labels['owner'], OWNER) ?? 'unknown',
    runbookUrl: matching(notes['runbook_url'], HTTPS_URL),
    dashboardUrl: matching(notes['dashboard_url'], HTTPS_URL),
    investigateCommand: matching(notes['investigate_command'], COMMAND),
  };
}

export function parseAlertDispatch(payload: unknown): ParsedAlerts {
  if (!isRecord(payload) || payload['version'] !== 1)
    return { signals: [], rejected: ['the payload is not version 1'] };
  const alerts: unknown = payload['alerts'];
  if (!Array.isArray(alerts) || alerts.length === 0)
    return { signals: [], rejected: ['the payload has no alerts'] };
  const parsed = alerts.slice(0, MAX_ALERTS).map(signalOf);
  return {
    signals: parsed.filter((entry): entry is AlertSignal => !isString(entry)),
    rejected: parsed.filter(isString),
  };
}

export function groupIncidents(
  signals: readonly AlertSignal[]
): readonly AlertIncident[] {
  const byId = new Map<string, AlertSignal[]>();
  for (const signal of signals)
    byId.set(signal.id, [...(byId.get(signal.id) ?? []), signal]);
  return [...byId].map(([id, group]) => {
    const [first] = group;
    return {
      id,
      environment: first?.environment ?? '',
      slo: first?.slo ?? '',
      page: group.some((signal) => signal.firing && signal.route === 'page'),
      firing: group.some((signal) => signal.firing),
      signals: group,
    };
  });
}

export function alertIssueTitle(incident: AlertIncident): string {
  return `SLO failing in ${incident.environment}: ${incident.slo}`;
}

function signalLines(signal: AlertSignal): readonly string[] {
  return [
    `### ${signal.alertname}`,
    '',
    `- Route: ${signal.route}`,
    `- Since: ${signal.startsAt}`,
    `- Owner: ${signal.owner}`,
    ...(signal.summary === '' ? [] : [`- Summary: ${signal.summary}`]),
    ...(signal.runbookUrl === null ? [] : [`- Runbook: ${signal.runbookUrl}`]),
    ...(signal.dashboardUrl === null
      ? []
      : [`- Dashboard: ${signal.dashboardUrl}`]),
    ...(signal.investigateCommand === null
      ? []
      : [`- Investigate: \`${signal.investigateCommand}\``]),
    '',
  ];
}

export function formatAlertIssue(input: {
  readonly incident: AlertIncident;
  readonly runUrl: string;
}): string {
  const { incident } = input;
  const firing = incident.signals.filter((signal) => signal.firing);
  const earliest = firing.map((signal) => signal.startsAt).sort()[0] ?? '';
  const body = [
    sloIssueMarker(incident.id),
    sloIssueSinceMarker(sloIssueSince(null, earliest)),
    '',
    `A Grafana alert is firing for \`${incident.slo}\` in **${incident.environment}**${incident.page ? ' and pages a person' : ''}. Filed by ${input.runUrl}.`,
    '',
    'Find why real traffic is bad now, fix the cause in the product on one pull request, and pin it with a regression test. Do not loosen the objective, its target, its window, its alert policy or this alert to make it pass. Alerts measure recent traffic, so check the evidence the investigate command returns before changing code; if the cause is already fixed on `main`, close this issue as fixed with that evidence. This issue is closed automatically when Grafana resolves the alert, and the daily Health run adds full evidence to it.',
    '',
    ...firing.flatMap(signalLines),
  ].join('\n');
  return redact(body).slice(0, BODY_LIMIT);
}

export function resolvedComment(input: {
  readonly incident: AlertIncident;
  readonly runUrl: string;
}): string {
  const names = input.incident.signals
    .filter((signal) => !signal.firing)
    .map((signal) => signal.alertname);
  return `Grafana resolved ${names.join(', ')} for \`${input.incident.slo}\` in ${input.incident.environment}: ${input.runUrl}`;
}
