#!/usr/bin/env bun
// @io-wall-ok filesystem process environment locale

import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { recordEvidence } from '@pkgs/conformance-server-ts/evidence-store';
import { sha256 } from '@pkgs/conformance-shared-ts/evidence';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import { modelInvariants } from '@pkgs/quint-server-ts/simulate';
import {
  modelTemporalProperties,
  type TemporalResult,
  verifyTemporal,
} from '@pkgs/quint-server-ts/temporal';
import type { VerifyResult } from '@pkgs/quint-server-ts/verify';
import { verify as quintVerify } from '@pkgs/quint-server-ts/verify';
import {
  DEFAULT_VERIFY_STEPS,
  DEFAULT_VERIFY_TIMEOUT_MS,
} from '@pkgs/quint-shared-ts/registry';
import { modelShapeIssues } from '@pkgs/quint-shared-ts/shape';
import { formatModelShapeIssue } from '@pkgs/quint-shared-ts/shape-model';
import type { PhaseArg } from './model-phase';
import { parsePhaseArg } from './model-phase';
import { withModelWorkspace } from './model-verify-workspace';
import { withSolverSlot } from './solver-slots';
import { REPO_ROOT } from './spec-constants';
import type { SpecPackage } from './spec-packages';
import { specPackages } from './spec-packages';

const CONCURRENCY = Math.max(
  1,
  Math.min(4, Number(process.env['MODEL_VERIFY_CONCURRENCY'] ?? '4') || 4)
);
const REPORT_DIR = '.cache/harness-report/models';
const VERIFY_STEPS = /\bverifySteps:\s*(\d+)/;
const MODEL_BINDING = /\bmodel:\s*['"]([a-z0-9-]+)['"]/;
const INDUCTIVE_INVARIANT = /\binductiveInvariant:\s*['"]([A-Za-z_]\w*)['"]/;
const ENCODING = /\bencoding:\s*['"](fun-arrays)['"]/;
const INVARIANT_MODE = /\binvariantMode:\s*['"](before|after)['"]/;
const SEPARATE_INDUCTION = /\bseparateInduction:\s*true\b/;
const INDUCTION_CASE_GROUP_SIZE = /\binductionCaseGroupSize:\s*(\d+)/;
const BOUNDED_INVARIANT_GROUP_SIZE = /\bboundedInvariantGroupSize:\s*(\d+)/;
const CONCRETE_TYPES = /\binferPolymorphicTypes:\s*false\b/;
const SHORT_CIRCUIT = /\bshortCircuit:\s*true\b/;
const VERIFY_TIMEOUT_MS = /\bverifyTimeoutMs:\s*([\d_]+)/;

export type ModelVerify = {
  readonly specUri: string;
  readonly steps: number;
  readonly inductiveInvariant: string | null;
  readonly encoding?: 'fun-arrays';
  readonly invariantMode?: 'before' | 'after';
  readonly separateInduction?: true;
  readonly inductionCaseGroupSize?: number;
  readonly boundedInvariantGroupSize?: number;
  readonly inferPolymorphicTypes?: false;
  readonly shortCircuit?: true;
  readonly timeoutMs: number;
};

export function verifyStepsOf(bindingText: string | null): number {
  const match = bindingText === null ? null : VERIFY_STEPS.exec(bindingText);
  return match?.[1] === undefined ? DEFAULT_VERIFY_STEPS : Number(match[1]);
}

export function verifyTimeoutOf(bindingText: string | null): number {
  const match =
    bindingText === null ? null : VERIFY_TIMEOUT_MS.exec(bindingText);
  return match?.[1] === undefined
    ? DEFAULT_VERIFY_TIMEOUT_MS
    : Number(match[1].replaceAll('_', ''));
}

export function modelEncodingOf(
  bindingText: string | null
): 'fun-arrays' | undefined {
  return bindingText !== null && ENCODING.test(bindingText)
    ? 'fun-arrays'
    : undefined;
}

function bindingTexts(dir: string): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  const quintDir = join(REPO_ROOT, dir, 'tests/quint');
  if (!existsSync(quintDir)) return out;
  for (const file of new Bun.Glob('**/*.ts').scanSync({ cwd: quintDir })) {
    const text = readFileSync(join(quintDir, file), 'utf8');
    const model = MODEL_BINDING.exec(text)?.[1];
    if (model !== undefined) out.set(model, text);
  }
  return out;
}

export function modelVerifications(
  pkg: Pick<SpecPackage, 'dir' | 'models'>
): readonly ModelVerify[] {
  const texts = bindingTexts(pkg.dir);
  return modelVerificationsFromBindings(pkg.models, texts);
}

type OptionalFields = Pick<
  ModelVerify,
  | 'encoding'
  | 'invariantMode'
  | 'separateInduction'
  | 'inductionCaseGroupSize'
  | 'boundedInvariantGroupSize'
  | 'inferPolymorphicTypes'
  | 'shortCircuit'
>;

function bindingFlag(binding: string | null, pattern: RegExp): boolean {
  return binding !== null && pattern.test(binding);
}

function invariantModeOf(
  binding: string | null
): 'before' | 'after' | undefined {
  const mode = binding === null ? undefined : INVARIANT_MODE.exec(binding)?.[1];
  return mode === 'before' || mode === 'after' ? mode : undefined;
}

function numberIn(binding: string | null, pattern: RegExp): number | undefined {
  const text = binding === null ? undefined : pattern.exec(binding)?.[1];
  return text === undefined ? undefined : Number(text);
}

function flagOptions(binding: string | null): OptionalFields {
  const encoding = modelEncodingOf(binding);
  const invariantMode = invariantModeOf(binding);
  return {
    ...(encoding === undefined ? {} : { encoding }),
    ...(invariantMode === undefined ? {} : { invariantMode }),
    ...(bindingFlag(binding, CONCRETE_TYPES)
      ? { inferPolymorphicTypes: false as const }
      : {}),
    ...(bindingFlag(binding, SHORT_CIRCUIT)
      ? { shortCircuit: true as const }
      : {}),
    ...(bindingFlag(binding, SEPARATE_INDUCTION)
      ? { separateInduction: true as const }
      : {}),
  };
}

function sizeOptions(binding: string | null): OptionalFields {
  const groupSize = numberIn(binding, INDUCTION_CASE_GROUP_SIZE);
  const boundedGroupSize = numberIn(binding, BOUNDED_INVARIANT_GROUP_SIZE);
  return {
    ...(groupSize === undefined ? {} : { inductionCaseGroupSize: groupSize }),
    ...(boundedGroupSize === undefined
      ? {}
      : { boundedInvariantGroupSize: boundedGroupSize }),
  };
}

function verificationOf(
  specUri: string,
  texts: ReadonlyMap<string, string>
): ModelVerify {
  const stem = specUri.replace(/^.*\//, '').replace(/\.qnt$/, '');
  const binding = texts.get(stem) ?? null;
  return {
    specUri,
    steps: verifyStepsOf(binding),
    timeoutMs: verifyTimeoutOf(binding),
    inductiveInvariant:
      binding === null
        ? null
        : (INDUCTIVE_INVARIANT.exec(binding)?.[1] ?? null),
    ...flagOptions(binding),
    ...sizeOptions(binding),
  };
}

export function modelVerificationsFromBindings(
  models: readonly string[],
  texts: ReadonlyMap<string, string>
): readonly ModelVerify[] {
  return models
    .map((specUri) => verificationOf(specUri, texts))
    .sort((a, b) => a.specUri.localeCompare(b.specUri));
}

export type ModelPart = { readonly index: number; readonly count: number };

export function modelPartOf(argv: readonly string[]): ModelPart | null {
  const at = argv.indexOf('--part');
  if (at < 0) return null;
  const match = /^(\d+)\/(\d+)$/.exec(argv[at + 1] ?? '');
  const index = Number(match?.[1]);
  const count = Number(match?.[2]);
  if (match === null || count < 1 || index >= count)
    throw new Error(
      `verify-models: --part wants k/n with 0 <= k < n, got ${String(argv[at + 1])}`
    );
  return { index, count };
}

export function modelPhaseOf(argv: readonly string[]): PhaseArg | null {
  const at = argv.indexOf('--phase');
  if (at < 0) return null;
  const parsed = parsePhaseArg(argv[at + 1] ?? '');
  if (parsed === null)
    throw new Error(
      `verify-models: --phase wants k/n or a,b-c/n with every index in range, got ${String(argv[at + 1])}`
    );
  return parsed;
}

export function modelPartVerifications(
  verifications: readonly ModelVerify[],
  part: ModelPart | null
): readonly ModelVerify[] {
  return part === null
    ? verifications
    : verifications.filter(
        (_, position) => position % part.count === part.index
      );
}

type Verdict = {
  readonly verify: ModelVerify;
  readonly ok: boolean;
  readonly detail: string;
};

type Run = {
  readonly reportDir: string;
  readonly packageName: string;
  readonly phase: PhaseArg | null;
};

type Obligation = {
  readonly id: string;
  readonly status: 'pass' | 'fail';
  readonly detail: string;
};

function record(
  run: Run,
  verify: ModelVerify,
  text: string,
  obligations: readonly Obligation[]
): void {
  recordEvidence(run.reportDir, {
    specUri: verify.specUri,
    kind: 'dynamics',
    specSha256: sha256(text),
    packageName: run.packageName,
    obligations: obligations.map((obligation) => ({
      id: obligation.id,
      layer: 'specification',
      status: obligation.status,
      detail: obligation.detail,
    })),
  });
}

function printLine(text: string): void {
  process.stdout.write(`${text}\n`);
}

async function runVerify(run: Run, verify: ModelVerify): Promise<Verdict> {
  const specPath = join(REPO_ROOT, verify.specUri);
  const text = readFileSync(specPath, 'utf8');
  const shape = modelShapeIssues(text, verify.specUri).map((found) =>
    formatModelShapeIssue(verify.specUri, found)
  );
  if (shape.length > 0) {
    const detail = shape.join('\n');
    record(run, verify, text, [{ id: 'shape', status: 'fail', detail }]);
    printLine(`FAIL ${verify.specUri} · shape`);
    return { verify, ok: false, detail };
  }
  return verifyModel(run, verify, text);
}

type ModelCheck = {
  readonly specPath: string;
  readonly invariants: readonly string[];
  readonly properties: readonly string[];
};

function checkModel(
  run: Run,
  verify: ModelVerify,
  model: ModelCheck
): Promise<TemporalResult | VerifyResult> {
  const { specPath, invariants, properties } = model;
  const outName = verify.specUri.replace(/\W+/g, '-');
  return withSolverSlot(
    (): Promise<TemporalResult | VerifyResult> =>
      properties.length > 0
        ? verifyTemporal({
            specPath,
            properties,
            invariants,
            outDir: join(run.reportDir, 'tlc', outName),
            timeoutMs: verify.timeoutMs,
          })
        : quintVerify({
            specPath,
            invariants,
            maxSteps: verify.steps,
            ...solverStrategy(verify),
            ...(run.phase === null ? {} : { phase: run.phase }),
            outDir: join(run.reportDir, 'apalache', outName),
            timeoutMs: verify.timeoutMs,
          })
  );
}

function statesSuffix(result: TemporalResult | VerifyResult): string {
  return result.ok && 'statesExplored' in result && 'searchDepth' in result
    ? ` (${result.statesExplored} distinct states; graph search depth ${result.searchDepth})`
    : '';
}

type ObligationSummary = {
  readonly detail: string;
  readonly strategy: string;
  readonly states: string;
};

function obligationsOf(
  run: Run,
  properties: readonly string[],
  result: TemporalResult | VerifyResult,
  summary: ObligationSummary
): readonly Obligation[] {
  const { detail, strategy, states } = summary;
  const verifyId =
    run.phase === null ? 'verify' : `verify:${run.phase.indexes.join('.')}`;
  return [
    { id: 'shape', status: 'pass', detail: 'valid aggregate shape' },
    { id: verifyId, status: result.ok ? 'pass' : 'fail', detail },
    ...properties.map(
      (property): Obligation => ({
        id: `temporal:${property}`,
        status: result.ok ? 'pass' : 'fail',
        detail: result.ok
          ? `TLC verified ${property} across the ${strategy}${states}`
          : result.output,
      })
    ),
  ];
}

async function verifyModel(
  run: Run,
  verify: ModelVerify,
  text: string
): Promise<Verdict> {
  const specPath = join(REPO_ROOT, verify.specUri);
  const invariants = modelInvariants(text);
  const properties = modelTemporalProperties(text);
  const result = await checkModel(run, verify, {
    specPath,
    invariants,
    properties,
  });
  const strategy = modelStrategy(verify, properties);
  const states = statesSuffix(result);
  const proved =
    result.ok && 'invariants' in result ? result.invariants : invariants;
  const detail = result.ok
    ? `${proved.join(', ')} hold by ${strategy}${states}`
    : result.output;
  record(
    run,
    verify,
    text,
    obligationsOf(run, properties, result, { detail, strategy, states })
  );
  const took = result.ok ? ` (${(result.durationMs / 1000).toFixed(1)} s)` : '';
  printLine(
    `${result.ok ? 'ok  ' : 'FAIL'} ${verify.specUri} · ${strategy}${states}${took}`
  );
  return { verify, ok: result.ok, detail };
}

function solverStrategy(verify: ModelVerify) {
  return {
    ...(verify.encoding === undefined ? {} : { encoding: verify.encoding }),
    ...(verify.invariantMode === undefined
      ? {}
      : { invariantMode: verify.invariantMode }),
    ...(verify.shortCircuit === undefined
      ? {}
      : { shortCircuit: verify.shortCircuit }),
    ...(verify.separateInduction === true ? { separateInduction: true } : {}),
    ...(verify.inductionCaseGroupSize === undefined
      ? {}
      : { inductionCaseGroupSize: verify.inductionCaseGroupSize }),
    ...(verify.boundedInvariantGroupSize === undefined
      ? {}
      : { boundedInvariantGroupSize: verify.boundedInvariantGroupSize }),
    ...(verify.inferPolymorphicTypes === undefined
      ? {}
      : { inferPolymorphicTypes: verify.inferPolymorphicTypes }),
    ...(verify.inductiveInvariant === null
      ? {}
      : { inductiveInvariant: verify.inductiveInvariant }),
  };
}

function modelStrategy(
  verify: ModelVerify,
  properties: readonly string[]
): string {
  if (properties.length > 0) return 'complete finite graph, including cycles';
  if (verify.inductiveInvariant === null)
    return `every state within ${verify.steps} steps`;
  return `induction through ${verify.inductiveInvariant}: initial states, preservation, and implication`;
}

async function runAll(
  run: Run,
  verifications: readonly ModelVerify[]
): Promise<readonly Verdict[]> {
  const verdicts: Verdict[] = [];
  let next = 0;
  const worker = async (): Promise<void> => {
    // Each pass takes one unclaimed model; a worker never needs more passes than there are models.
    for (let pass = 0; pass <= verifications.length; pass++) {
      const verify = verifications[next++];
      if (verify === undefined) return;
      verdicts.push(await runVerify(run, verify));
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return verdicts;
}

if (import.meta.main) {
  const dir = slashPath(relative(REPO_ROOT, process.cwd()));
  const pkg = specPackages().find((candidate) => candidate.dir === dir);
  if (pkg === undefined || pkg.models.length === 0) {
    console.error(
      `verify-models: ${dir} runs no Quint models — run it from a package's verify:models`
    );
    process.exit(1);
  }
  const args = process.argv.slice(2);
  const part = modelPartOf(args);
  const phase = modelPhaseOf(args);
  const verifications = modelPartVerifications(modelVerifications(pkg), part);
  if (verifications.length === 0) {
    console.error(
      `verify-models: ${dir} has no model in part ${String(part?.index)}/${String(part?.count)} — lower modelParts`
    );
    process.exit(1);
  }
  const verdicts = await withModelWorkspace(
    join(REPO_ROOT, dir),
    (reportDir) =>
      runAll(
        { reportDir, packageName: `${pkg.name}#verify:models`, phase },
        verifications
      ),
    verifications.map((verify) => verify.specUri),
    phase !== null
  );
  const failed = verdicts.filter((verdict) => !verdict.ok);
  if (failed.length > 0) {
    console.error(
      `${pkg.name} models verify failed:\n${failed
        .map(
          (verdict) =>
            `  ${verdict.verify.specUri}:\n    ${verdict.detail.replace(/\n/g, '\n    ')}`
        )
        .join('\n')}`
    );
    process.exit(1);
  }
  printLine(
    `ok: ${String(verifications.length)} Quint models model-verified (${join(dir, REPORT_DIR)})`
  );
}
