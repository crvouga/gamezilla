import {
  type IssueView,
  isGateLabel,
  type PullView,
} from './issue-factory-parsers';

export const FACTORY_BRANCH_PREFIX = 'factory/issue-';
export const FACTORY_LABEL = 'agent-generated';

const CLOSING_KEYWORD =
  '\\b(?:clos(?:e|es|ed)|fix(?:|es|ed)|resolv(?:e|es|ed))\\s+#(\\d+)';

export function factoryIssueNumber(ref: string): number | undefined {
  const match = /^factory\/issue-(\d+)(?:-|$)/.exec(ref);
  if (match === null) return undefined;
  const number = Number(match[1]);
  if (!Number.isSafeInteger(number) || number < 1) return undefined;
  return number;
}

export function bodyWithClose(body: string, issue: number): string {
  const line = `Closes #${String(issue)}`;
  const trimmed = body.replace(/\s+$/u, '');
  if (trimmed.length === 0) return `${line}\n`;
  return `${trimmed}\n\n${line}\n`;
}

export function closesIssue(body: string, issue: number): boolean {
  for (const match of body.matchAll(new RegExp(CLOSING_KEYWORD, 'gi'))) {
    const number = Number(match[1]);
    if (number === issue) return true;
  }
  return false;
}

export function sameRepository(pull: PullView): boolean {
  return (
    pull.headRepository.length > 0 &&
    pull.headRepository === pull.baseRepository
  );
}

export function claimsIssue(pull: PullView, issue: number): boolean {
  if (pull.state !== 'open' || !sameRepository(pull)) return false;
  if (factoryIssueNumber(pull.headRef) === issue) return true;
  return closesIssue(pull.body, issue);
}

export function isFactoryPull(pull: PullView): boolean {
  return (
    pull.state === 'open' &&
    sameRepository(pull) &&
    (pull.labels.includes(FACTORY_LABEL) ||
      factoryIssueNumber(pull.headRef) !== undefined)
  );
}

export function admitsIssue(issue: IssueView): boolean {
  return (
    issue.state === 'open' && !issue.labels.some((label) => isGateLabel(label))
  );
}
