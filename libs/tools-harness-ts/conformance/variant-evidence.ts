import type {
  Layer,
  Obligation,
  SpecKind,
} from '@pkgs/conformance-shared-ts/evidence';
import type { SpecVariants } from '@pkgs/conformance-shared-ts/variants';

export const key = (layer: Layer, id: string): string => `${layer}\n${id}`;

export type VariantEvidence = {
  readonly fresh: ReadonlyMap<string, Obligation> | null;
  readonly staleIds: ReadonlySet<string>;
};

export const VARIANT_STATUSES = [
  'passed',
  'failed',
  'stale',
  'required but missing',
  'not applicable',
] as const;
export type VariantStatus = (typeof VARIANT_STATUSES)[number];

export type VariantCell = {
  readonly spec: string;
  readonly variant: string;
  readonly status: VariantStatus;
};

export function variantLayer(kind: SpecKind): Layer | null {
  if (kind === 'behavior') return 'system';
  if (kind === 'dynamics') return 'implementation';
  return null;
}

const tagged = (id: string, variant: string): boolean =>
  id.endsWith(` [${variant}]`);

type Need = {
  readonly what: string;
  readonly matches: (k: string) => boolean;
};

function needsOf(
  layer: Layer,
  scenarios: readonly string[] | null,
  variant: string
): readonly Need[] {
  if (scenarios === null)
    return [
      {
        what: `no ${layer} verdict`,
        matches: (k) => k.startsWith(`${layer}\n`) && tagged(k, variant),
      },
    ];
  return scenarios.map((name) => {
    const want = key(layer, `scenario:${name} [${variant}]`);
    return {
      what: `scenario "${name}" has no ${layer} verdict`,
      matches: (k) => k === want,
    };
  });
}

type Judged = {
  readonly status: Exclude<VariantStatus, 'not applicable'>;
  readonly problems: readonly string[];
};

function judge(
  path: string,
  evidence: VariantEvidence | undefined,
  needs: readonly Need[],
  variant: string
): Judged {
  const fresh = [...(evidence?.fresh?.entries() ?? [])];
  const stale = [...(evidence?.staleIds ?? [])];
  let failed = false;
  const staleProblems: string[] = [];
  const missing: string[] = [];
  for (const need of needs) {
    const found = fresh.filter(([k]) => need.matches(k));
    if (found.some(([, obligation]) => obligation.status === 'fail'))
      failed = true;
    if (found.length > 0) continue;
    if (stale.some(need.matches))
      staleProblems.push(
        `${path}: stale evidence for ${variant} — ${need.what} from the current text, only from another; run its suite again`
      );
    else
      missing.push(
        `${path}: required but missing for ${variant} — ${need.what}`
      );
  }
  const problems = [...staleProblems, ...missing];
  if (failed) return { status: 'failed', problems };
  if (staleProblems.length > 0) return { status: 'stale', problems };
  if (missing.length > 0) return { status: 'required but missing', problems };
  return { status: 'passed', problems };
}

export function variantProblems(input: {
  readonly path: string;
  readonly layer: Layer;
  readonly scenarios: readonly string[] | null;
  readonly evidence: VariantEvidence | undefined;
  readonly requirement: SpecVariants;
}): readonly string[] {
  const { path, layer, scenarios, evidence, requirement } = input;
  if (requirement.required.length === 0)
    return [
      `${path}: its host requires no variant to run it — nothing proves it`,
    ];
  return requirement.required.flatMap(
    (variant) =>
      judge(path, evidence, needsOf(layer, scenarios, variant), variant)
        .problems
  );
}

export function variantCells(input: {
  readonly path: string;
  readonly kind: SpecKind;
  readonly scenarios: readonly string[];
  readonly evidence: VariantEvidence | undefined;
  readonly requirement: SpecVariants;
}): readonly VariantCell[] {
  const layer = variantLayer(input.kind);
  if (layer === null) return [];
  const scenarios = input.kind === 'behavior' ? input.scenarios : null;
  return input.requirement.variants.map((variant) => ({
    spec: input.path,
    variant,
    status: input.requirement.required.includes(variant)
      ? judge(
          input.path,
          input.evidence,
          needsOf(layer, scenarios, variant),
          variant
        ).status
      : 'not applicable',
  }));
}

export function variantSummary(cells: readonly VariantCell[]): string {
  return VARIANT_STATUSES.map(
    (status) =>
      `${String(cells.filter((cell) => cell.status === status).length)} ${status}`
  ).join(' · ');
}
