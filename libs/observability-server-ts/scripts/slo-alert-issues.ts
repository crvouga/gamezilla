#!/usr/bin/env bun
// @io-wall-ok filesystem process environment

import { readFileSync } from 'node:fs';
import { wallClock } from '@pkgs/clock-shared-ts/wall';
import { isRecord } from '../src/json-shape';
import {
  type AlertIncident,
  type AlertSignal,
  alertIssueTitle,
  formatAlertIssue,
  groupIncidents,
  parseAlertDispatch,
  resolvedComment,
} from '../src/slo-alert-signal';
import { sloIssueId } from '../src/slo-issue-marker';
import { planIssues } from '../src/slo-issue-plan';
import {
  closeSloIssue,
  editSloIssue,
  ensureSloLabels,
  listSloIssues,
  openSloIssue,
} from './slo-issue-github';

function printLine(text: string): void {
  process.stdout.write(`${text}\n`);
}

function clientPayload(path: string): unknown {
  const event: unknown = JSON.parse(readFileSync(path, 'utf8'));
  return isRecord(event) ? event['client_payload'] : undefined;
}

function sync(input: {
  readonly repository: string;
  readonly owner: string;
  readonly runUrl: string;
  readonly incidents: readonly AlertIncident[];
}): void {
  const { repository, owner, runUrl } = input;
  const resolved = new Set(
    input.incidents.filter((i) => !i.firing).map((i) => i.id)
  );
  const plan = planIssues({
    failing: input.incidents
      .filter((incident) => incident.firing)
      .map((incident) => ({ id: incident.id, value: incident })),
    open: listSloIssues(repository, 'open'),
    closed: listSloIssues(repository, 'closed'),
    nowMs: wallClock.now(),
    mayClose: (id) => resolved.has(id),
  });
  const byId = new Map(input.incidents.map((i) => [i.id, i]));
  if (plan.create.length > 0) ensureSloLabels(repository);
  for (const incident of plan.create)
    openSloIssue({
      repository,
      owner,
      title: alertIssueTitle(incident),
      body: formatAlertIssue({ incident, runUrl }),
      page: incident.page,
    });
  for (const { issue, value } of plan.update)
    editSloIssue({ repository, issue, page: value.page, body: null });
  for (const issue of plan.close) {
    const incident = byId.get(sloIssueId(issue.body) ?? '');
    if (incident !== undefined)
      closeSloIssue({
        repository,
        issue,
        comment: resolvedComment({ incident, runUrl }),
      });
  }
  for (const incident of plan.recentlyResolved)
    printLine(
      `slo alerts: ${incident.id} is firing, but its issue closed recently; not queued again yet`
    );
  for (const incident of plan.overflow)
    printLine(
      `::warning title=SLO alerts::${incident.id} is firing but the open SLO issue cap is reached; Grafana repeats the alert`
    );
  printLine(
    `slo alerts: ${plan.create.length} opened, ${plan.update.length} refreshed, ${plan.close.length} closed, ${plan.recentlyResolved.length} held, ${plan.overflow.length} over the cap`
  );
}

function usableSignals(env: NodeJS.ProcessEnv): readonly AlertSignal[] {
  const parsed = parseAlertDispatch(
    clientPayload(env['GITHUB_EVENT_PATH'] ?? '')
  );
  for (const reason of parsed.rejected)
    printLine(`::warning title=SLO alerts::ignored: ${reason}`);
  if (parsed.signals.length === 0) {
    printLine('slo alerts: nothing in the dispatch was usable');
    process.exitCode = 1;
  }
  return parsed.signals;
}

function main(env: NodeJS.ProcessEnv): void {
  const repository = env['GITHUB_REPOSITORY'] ?? '';
  if (repository === '' || (env['GITHUB_EVENT_PATH'] ?? '') === '')
    throw new Error('GITHUB_EVENT_PATH and GITHUB_REPOSITORY must be set');
  const signals = usableSignals(env);
  if (signals.length === 0) return;
  sync({
    repository,
    owner: env['CI_TRIAGE_OWNER'] ?? '',
    runUrl: `${env['GITHUB_SERVER_URL'] ?? 'https://github.com'}/${repository}/actions/runs/${env['GITHUB_RUN_ID'] ?? ''}`,
    incidents: groupIncidents(signals),
  });
}

try {
  main(process.env);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  printLine(`::error title=SLO alerts::${message}`);
  process.exitCode = 1;
}
