import {
  type FactoryConfig,
  protectedMatches,
  type ReviewerConfig,
} from './factory-config';
import { parseProvenance, parseReviewerProvenance } from './factory-provenance';

export type ScopeReview = {
  readonly state: string;
  readonly commitId: string;
  readonly author: string;
  readonly isBot: boolean;
  readonly body: string;
};

export type ScopeInput = {
  readonly labels: readonly string[];
  readonly headRef: string;
  readonly headSha?: string;
  readonly author?: string;
  readonly body: string;
  readonly changedPaths: readonly string[];
  readonly paused?: boolean;
  readonly reviews?: readonly ScopeReview[];
};

export type ProtectedHits = {
  readonly tier1: readonly string[];
  readonly tier2: readonly string[];
};

function isFactoryPull(config: FactoryConfig, input: ScopeInput): boolean {
  return (
    input.labels.includes(config.labels.agent) ||
    input.headRef.startsWith('factory/') ||
    /^Factory-Worker:/m.test(input.body)
  );
}

export function allowsGovernance(
  config: FactoryConfig,
  labels: readonly string[]
): boolean {
  return labels.includes(config.labels.allowGovernance);
}

export function tier1PathsChanged(
  config: FactoryConfig,
  changedPaths: readonly string[]
): readonly string[] {
  return protectedMatches(changedPaths, config.protectedPaths);
}

export function tier2PathsChanged(
  config: FactoryConfig,
  changedPaths: readonly string[]
): readonly string[] {
  const tier1 = new Set(tier1PathsChanged(config, changedPaths));
  return protectedMatches(changedPaths, config.reviewProtectedPaths).filter(
    (path) => !tier1.has(path)
  );
}

export function classifyProtectedPaths(
  config: FactoryConfig,
  changedPaths: readonly string[]
): ProtectedHits {
  const tier1 = tier1PathsChanged(config, changedPaths);
  const tier1Set = new Set(tier1);
  const tier2 = protectedMatches(
    changedPaths,
    config.reviewProtectedPaths
  ).filter((path) => !tier1Set.has(path));
  return { tier1, tier2 };
}

function matchesReviewerIdentity(
  config: FactoryConfig,
  input: ScopeInput,
  review: ScopeReview
): ReviewerConfig | undefined {
  if (review.state !== 'APPROVED' || review.isBot) return undefined;
  if (input.headSha !== undefined && review.commitId !== input.headSha)
    return undefined;
  if (input.author !== undefined && review.author === input.author)
    return undefined;
  return config.reviewers.find((entry) => entry.login === review.author);
}

function validReviewProvenance(
  config: FactoryConfig,
  reviewer: ReviewerConfig,
  reviewBody: string,
  builder: { readonly platform: string; readonly vendor: string }
): boolean {
  const provenance = parseReviewerProvenance(reviewBody);
  if (provenance.platform === 'unknown' || provenance.vendor === 'unknown')
    return false;
  if (
    provenance.platform !== reviewer.platform.toLowerCase() ||
    provenance.vendor !== reviewer.vendor.toLowerCase()
  )
    return false;
  if (config.platforms[provenance.platform]?.allowed === false) return false;
  return (
    provenance.platform !== builder.platform &&
    provenance.vendor !== builder.vendor
  );
}

function validTier2Review(
  config: FactoryConfig,
  input: ScopeInput,
  builderPlatform: string,
  builderVendor: string
): boolean {
  const builder = { platform: builderPlatform, vendor: builderVendor };
  return (input.reviews ?? []).some((review) => {
    const reviewer = matchesReviewerIdentity(config, input, review);
    if (reviewer === undefined) return false;
    return validReviewProvenance(config, reviewer, review.body, builder);
  });
}

function tier2ReviewError(
  config: FactoryConfig,
  input: ScopeInput,
  tier2: readonly string[]
): string | undefined {
  if (allowsGovernance(config, input.labels)) return undefined;
  if (config.reviewers.length === 0)
    return `Tier 2 review-protected paths require a configured independent reviewer or ${config.labels.allowGovernance}: ${tier2.join(', ')}`;
  const builder = parseProvenance(input.body);
  if (builder.platform === 'unknown' || builder.vendor === 'unknown')
    return `Tier 2 review-protected paths require Factory-Platform and Factory-Vendor provenance: ${tier2.join(', ')}`;
  if (validTier2Review(config, input, builder.platform, builder.vendor))
    return undefined;
  return `Tier 2 review-protected paths require an independent APPROVE review from another platform and vendor than ${builder.platform}/${builder.vendor}: ${tier2.join(', ')}`;
}

export function scopeViolations(
  config: FactoryConfig,
  input: ScopeInput
): readonly string[] {
  if (!isFactoryPull(config, input)) return [];
  if (input.paused === true)
    return [
      'the factory is paused; agent pull requests cannot merge while paused',
    ];
  const { tier1, tier2 } = classifyProtectedPaths(config, input.changedPaths);
  const errors: string[] = [];
  if (tier1.length > 0 && !allowsGovernance(config, input.labels))
    for (const path of tier1)
      errors.push(
        `${path} is protected; an agent change to it needs the ${config.labels.allowGovernance} label`
      );
  if (tier2.length > 0) {
    const tier2Error = tier2ReviewError(config, input, tier2);
    if (tier2Error !== undefined) errors.push(tier2Error);
  }
  return errors;
}
