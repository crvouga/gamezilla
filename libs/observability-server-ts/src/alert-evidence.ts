import type { ObjectiveFailure } from '@pkgs/openslo-shared-ts/failure';
import type { AlertEvidence, WorkItemsDocument } from './alert-work-items';
import {
  buildWorkItem,
  evidenceArgs,
  exampleTraces,
  groupFailures,
  investigateCommand,
  missingEvidence,
  orderWorkItems,
  searchTraces,
  summarizeEvidence,
  traceArgs,
  traceMessages,
} from './alert-work-items';

export type ObsOutcome = {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
};

export type EvidencePorts = {
  readonly obs: (args: readonly string[]) => ObsOutcome;
  readonly report: (evidence: AlertEvidence) => void;
  readonly nowMs: () => number;
  readonly deadlineMs: number;
};

const OPENED_TRACES = 3;

function whatObsSaid(text: string): string {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(
      (l) =>
        l !== '' &&
        !l.startsWith('obs/v1') &&
        !l.startsWith('source:') &&
        !l.startsWith('next:')
    );
  const errors = lines.filter((l) => /^(error:|store unreachable:)/i.test(l));
  const said = errors.length > 0 ? errors : lines;
  return said.length === 0 ? 'no output' : said.join('; ');
}

export function collectEvidence(
  failures: readonly ObjectiveFailure[],
  ports: EvidencePorts
): AlertEvidence {
  const report = (evidence: AlertEvidence): AlertEvidence => {
    ports.report(evidence);
    return evidence;
  };
  const command = investigateCommand(failures);
  const args = evidenceArgs(command);
  if (args === null) {
    return report(
      missingEvidence(
        command,
        'skipped',
        command === null
          ? 'the objective gives no investigate command'
          : 'only read-only bun obs searches (errors, slow, last) are run'
      )
    );
  }
  if (ports.nowMs() >= ports.deadlineMs)
    return report(
      missingEvidence(command, 'skipped', 'the evidence time budget was spent')
    );
  const search = ports.obs(args);
  const found = searchTraces(search.stdout);
  if (found === null) {
    const why =
      search.code === null
        ? 'the query did not finish in time'
        : `bun obs exited ${String(search.code)}: ${whatObsSaid(search.stderr || search.stdout)}`;
    return report(missingEvidence(command, 'unavailable', why));
  }
  const opened: string[] = [];
  const summarize = () =>
    summarizeEvidence({
      command: `bun obs ${args.join(' ')}`,
      traces: found.traces,
      truncated: found.truncated,
      messages: traceMessages(opened),
    });
  let evidence = report(summarize());
  for (const ref of exampleTraces(found.traces).slice(0, OPENED_TRACES)) {
    if (ports.nowMs() >= ports.deadlineMs) break;
    opened.push(ports.obs(traceArgs(args, ref.traceId)).stdout);
    evidence = report(summarize());
  }
  return evidence;
}

export function buildWorkItemsDocument(input: {
  readonly failures: readonly ObjectiveFailure[];
  readonly environments: readonly string[];
  readonly generatedAt: string;
  readonly ports: EvidencePorts;
}): WorkItemsDocument {
  const outcomes = new Map<string, ObsOutcome>();
  const ports: EvidencePorts = {
    ...input.ports,
    obs: (args) => {
      const key = JSON.stringify(args);
      const prior = outcomes.get(key);
      if (prior !== undefined) return prior;
      const outcome = input.ports.obs(args);
      outcomes.set(key, outcome);
      return outcome;
    },
  };
  const ordered = orderWorkItems(groupFailures(input.failures));
  return {
    version: 1,
    generatedAt: input.generatedAt,
    environments: input.environments,
    items: ordered.map((failures) =>
      buildWorkItem(failures, collectEvidence(failures, ports))
    ),
  };
}
