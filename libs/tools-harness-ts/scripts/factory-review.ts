import { linkedIssue } from './factory-branches';
import type { FactoryConfig } from './factory-config';
import {
  type FactoryDeps,
  roleIdentityError,
  UNTRUSTED_NOTICE,
  wrapUntrusted,
} from './factory-context';
import type { FactoryPull, FactoryReview } from './factory-github';
import { done, errorText, failed, idle, type Outcome } from './factory-outcome';
import {
  parseProvenance,
  platformGuardError,
  type WorkerProvenance,
} from './factory-provenance';
import { isPaused } from './factory-queue';
import { classifyProtectedPaths } from './factory-scope';

export type ReviewDecision = 'approve' | 'request-changes';

export type ReviewOptions = {
  readonly pull?: number;
  readonly decision?: ReviewDecision;
  readonly comment?: string;
  readonly provenance?: WorkerProvenance;
};

type SpecSummary = {
  readonly number: number;
  readonly title: string;
  readonly body: string;
  readonly labels: readonly string[];
};

function reviewerProvenanceTrailers(
  provenance: WorkerProvenance
): readonly string[] {
  return [
    `Factory-Reviewer-Platform: ${provenance.platform}`,
    `Factory-Reviewer-CLI: ${provenance.cli}`,
    `Factory-Reviewer-Model: ${provenance.model}`,
    `Factory-Reviewer-Vendor: ${provenance.vendor}`,
  ];
}

function isAgentPull(config: FactoryConfig, pull: FactoryPull): boolean {
  return (
    pull.labels.includes(config.labels.agent) ||
    pull.headRef.startsWith('factory/') ||
    /^Factory-Worker:/m.test(pull.body)
  );
}

function reviewerEligibilityError(
  deps: FactoryDeps,
  reviewerLogin: string,
  provenance: WorkerProvenance
): string | undefined {
  const guardError = platformGuardError(
    deps.config,
    provenance,
    deps.meteredEnvKeys
  );
  if (guardError !== undefined) return guardError;
  const roleError = roleIdentityError(deps.config, 'reviewer', reviewerLogin);
  if (roleError !== undefined) return roleError;
  if (deps.config.reviewers.length === 0)
    return 'no independent reviewers are configured; see operatorActions (scoped-role-identities) in factory config';
  if (provenance.platform === 'unknown' || provenance.vendor === 'unknown')
    return 'review requires recorded reviewer platform and vendor (--platform and --cli/--model or --vendor)';
  const configured = deps.config.reviewers.find(
    (entry) => entry.login === reviewerLogin
  );
  if (configured === undefined)
    return `${reviewerLogin} is not listed in reviewers in factory config`;
  if (
    configured.platform.toLowerCase() !== provenance.platform ||
    configured.vendor.toLowerCase() !== provenance.vendor
  )
    return `reviewer ${reviewerLogin} is configured for ${configured.platform}/${configured.vendor}, not ${provenance.platform}/${provenance.vendor}`;
  return undefined;
}

function independenceError(
  pull: FactoryPull,
  reviewerLogin: string,
  provenance: WorkerProvenance
): string | undefined {
  if (reviewerLogin === pull.author)
    return `reviewer ${reviewerLogin} cannot review their own pull request #${String(pull.number)}`;
  const builder = parseProvenance(pull.body);
  if (builder.platform === 'unknown' || builder.vendor === 'unknown')
    return `pull request #${String(pull.number)} is missing builder Factory-Platform or Factory-Vendor provenance`;
  if (provenance.platform === builder.platform)
    return `reviewer platform ${provenance.platform} matches builder platform ${builder.platform}; cross-platform independence required`;
  if (provenance.vendor === builder.vendor)
    return `reviewer vendor ${provenance.vendor} matches builder vendor ${builder.vendor}; cross-vendor independence required`;
  return undefined;
}

function alreadyReviewedHead(
  reviews: readonly FactoryReview[],
  reviewerLogin: string,
  headSha: string
): boolean {
  return reviews.some(
    (entry) =>
      entry.commitId === headSha &&
      entry.author === reviewerLogin &&
      (entry.state === 'APPROVED' || entry.state === 'CHANGES_REQUESTED')
  );
}

async function pickCandidate(
  deps: FactoryDeps,
  reviewerLogin: string,
  provenance: WorkerProvenance
): Promise<FactoryPull | undefined> {
  const open = (await deps.gh.openPulls())
    .filter(
      (pull) => pull.open && !pull.isDraft && isAgentPull(deps.config, pull)
    )
    .toSorted((a, b) => a.number - b.number);
  let fallback: FactoryPull | undefined;
  for (const pull of open) {
    if (independenceError(pull, reviewerLogin, provenance) !== undefined)
      continue;
    const reviews = await deps.gh.pullReviews(pull.number);
    if (alreadyReviewedHead(reviews, reviewerLogin, pull.headSha)) continue;
    const changed = await deps.gh.pullFiles(pull.number);
    const { tier1, tier2 } = classifyProtectedPaths(deps.config, changed);
    if (tier1.length > 0) continue;
    if (tier2.length > 0) return pull;
    fallback ??= pull;
  }
  return fallback;
}

async function specPayload(
  deps: FactoryDeps,
  pull: FactoryPull
): Promise<SpecSummary | null> {
  const issueNumber = linkedIssue(pull);
  if (issueNumber === undefined) return null;
  try {
    const issue = await deps.gh.issue(issueNumber);
    return {
      number: issue.number,
      title: wrapUntrusted(`issue #${String(issue.number)} title`, issue.title),
      body: wrapUntrusted(`issue #${String(issue.number)} body`, issue.body),
      labels: issue.labels,
    };
  } catch (error) {
    deps.log(
      `could not read linked spec #${String(issueNumber)}: ${errorText(error)}`
    );
    return null;
  }
}

async function reviewBundle(
  deps: FactoryDeps,
  pull: FactoryPull,
  reviewerLogin: string,
  provenance: WorkerProvenance
): Promise<Outcome> {
  const [changedPaths, diff, spec] = await Promise.all([
    deps.gh.pullFiles(pull.number),
    deps.gh.pullDiff(pull.number),
    specPayload(deps, pull),
  ]);
  const { tier1, tier2 } = classifyProtectedPaths(deps.config, changedPaths);
  const builderProvenance = parseProvenance(pull.body);
  return done(`prepared isolated review bundle for #${String(pull.number)}`, {
    kind: 'review',
    isolation: 'spec-and-diff-only',
    pull: {
      number: pull.number,
      headSha: pull.headSha,
      title: wrapUntrusted(
        `pull request #${String(pull.number)} title`,
        pull.title
      ),
      changedPaths,
      tier1Paths: tier1,
      tier2Paths: tier2,
      builderProvenance,
    },
    spec,
    diff: wrapUntrusted(`pull request #${String(pull.number)} diff`, diff),
    reviewer: {
      login: reviewerLogin,
      provenance,
      trailers: reviewerProvenanceTrailers(provenance),
    },
    cli: deps.cli,
    instructions: deps.instructions.review,
    untrustedNotice: UNTRUSTED_NOTICE,
  });
}

async function postDecision(
  deps: FactoryDeps,
  target: {
    readonly pull: FactoryPull;
    readonly decision: ReviewDecision;
    readonly comment: string;
  },
  reviewerLogin: string,
  provenance: WorkerProvenance
): Promise<Outcome> {
  if (target.comment.trim() === '')
    return failed('review decision requires a non-empty --comment');
  const changedPaths = await deps.gh.pullFiles(target.pull.number);
  const { tier1, tier2 } = classifyProtectedPaths(deps.config, changedPaths);
  if (target.decision === 'approve' && tier1.length > 0)
    return failed(
      'cannot approve a pull request touching Tier 1 protected paths; Tier 1 changes require human maintainer approval',
      { tier1Paths: tier1 }
    );
  const event = target.decision === 'approve' ? 'APPROVE' : 'REQUEST_CHANGES';
  const body = [
    target.comment.trim(),
    '',
    ...reviewerProvenanceTrailers(provenance),
  ].join('\n');
  await deps.gh.submitReview(target.pull.number, {
    commitId: target.pull.headSha,
    event,
    body,
  });
  return done(`submitted ${event} review for #${String(target.pull.number)}`, {
    kind: 'review',
    pull: target.pull.number,
    headSha: target.pull.headSha,
    event,
    reviewer: reviewerLogin,
    provenance,
    tier1Paths: tier1,
    tier2Paths: tier2,
  });
}

function pausedReviewOutcome(decision: ReviewDecision | undefined): Outcome {
  return decision === undefined
    ? idle('the factory is paused', { paused: true })
    : failed('the factory is paused; review submission rejected', {
        paused: true,
      });
}

async function resolveReviewTarget(
  deps: FactoryDeps,
  options: ReviewOptions,
  reviewerLogin: string,
  provenance: WorkerProvenance
): Promise<FactoryPull | Outcome> {
  if (options.decision !== undefined && options.pull === undefined)
    return failed('review --decision requires a pull request number');
  const pull =
    options.pull !== undefined
      ? await deps.gh.pull(options.pull)
      : await pickCandidate(deps, reviewerLogin, provenance);
  if (pull === undefined) return idle('nothing to review', { paused: false });
  const conflict = independenceError(pull, reviewerLogin, provenance);
  return conflict === undefined ? pull : failed(conflict);
}

export async function review(
  deps: FactoryDeps,
  options: ReviewOptions = {}
): Promise<Outcome> {
  if (isPaused(deps.config, await deps.gh.openIssues()))
    return pausedReviewOutcome(options.decision);
  const provenance = options.provenance ?? deps.provenance;
  const reviewerLogin = await deps.gh.viewer();
  const eligibilityError = reviewerEligibilityError(
    deps,
    reviewerLogin,
    provenance
  );
  if (eligibilityError !== undefined) return failed(eligibilityError);
  const target = await resolveReviewTarget(
    deps,
    options,
    reviewerLogin,
    provenance
  );
  if ('code' in target) return target;
  if (options.decision !== undefined)
    return postDecision(
      deps,
      {
        pull: target,
        decision: options.decision,
        comment: options.comment ?? '',
      },
      reviewerLogin,
      provenance
    );
  return reviewBundle(deps, target, reviewerLogin, provenance);
}
