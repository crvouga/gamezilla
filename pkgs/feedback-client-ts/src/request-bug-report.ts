import type { BugReportSubject } from '@pkgs/feedback-shared-ts/types';
import type { Command } from '@pkgs/ui-root-client-ts/types';
import type { BugReportController } from './controller';
import type { ShakeControl } from './shake';
import { isBugReportSubject } from './stored-guards';

export const BUG_REPORT_REQUEST_EVENT = 'bug-report:open';

export function requestBugReport(
  target: EventTarget = document,
  subject?: BugReportSubject
): void {
  target.dispatchEvent(
    new CustomEvent<BugReportSubject | null>(BUG_REPORT_REQUEST_EVENT, {
      detail: subject ?? null,
    })
  );
}

export function requestedSubject(event: Event): BugReportSubject | undefined {
  const detail: unknown =
    event instanceof CustomEvent ? event.detail : undefined;
  return isBugReportSubject(detail) ? detail : undefined;
}

export function bugReportCommand(labels: {
  title: string;
  category: string;
}): Command {
  return {
    id: 'bug-report-open',
    title: labels.title,
    category: labels.category,
    keywords: ['bug', 'report', 'problem', 'issue', 'feedback', 'broken'],
    run: () => requestBugReport(),
  };
}

export type BugReports = {
  readonly controller: BugReportController;
  readonly shake: ShakeControl;
};

const mounted = new WeakMap<Document, BugReports>();

export function registerBugReports(
  document: Document,
  bugReports: BugReports
): () => void {
  mounted.set(document, bugReports);
  return () => {
    if (mounted.get(document) === bugReports) mounted.delete(document);
  };
}

export function bugReportsOf(target: Document = document): BugReports | null {
  return mounted.get(target) ?? null;
}
