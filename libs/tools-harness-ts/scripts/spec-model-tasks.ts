import { formatPhaseArg, parsePhaseArg } from './model-phase';
import { MAX_MODEL_PARTS, MODELS_RUNNER, SPECS_DIR } from './spec-constants';

type ModelPackage = {
  readonly dir: string;
  readonly name: string;
  readonly models: readonly string[];
};

export type ModelSplit = {
  readonly count: number | undefined;
  readonly proofParts?: number;
  readonly proofGroups?: readonly string[];
  readonly phaseParts?: Readonly<Record<string, number>>;
  readonly inputsOf: (task: string) => readonly string[] | undefined;
};

const MODEL_TASK = /^verify:models:\d+(?::\d+)?$/;

function modelDomains(models: readonly string[]): readonly string[] {
  return [...new Set(models.map((uri) => uri.split('/')[1] ?? ''))].sort();
}

function unhashedModel(
  pkg: Pick<ModelPackage, 'dir' | 'name'>,
  task: string,
  taskInputs: readonly string[] | undefined,
  domains: readonly string[]
): readonly string[] {
  return domains.flatMap((domain) => {
    const input = `$TURBO_ROOT$/${SPECS_DIR}/${domain}/*.qnt`;
    return (taskInputs ?? []).includes(input)
      ? []
      : [
          `${pkg.dir}/turbo.json: ${task} inputs must include "${input}" so a model change re-verifies ${pkg.name}`,
        ];
  });
}

function proofPartProblems(
  pkg: ModelPackage,
  scripts: Readonly<Record<string, string>>,
  parts: ModelSplit
): readonly string[] {
  const count = parts.proofParts ?? 0;
  if (pkg.models.length !== 1) {
    return [
      `${pkg.dir}/package.json: proofParts splits the one model this package verifications — it has ${String(pkg.models.length)}`,
    ];
  }
  if (!Number.isInteger(count) || count < 2 || count > MAX_MODEL_PARTS) {
    return [
      `${pkg.dir}/package.json: proofParts must be an integer from 2 to ${String(MAX_MODEL_PARTS)}`,
    ];
  }
  const groups = resolveProofGroups(parts, count);
  if ('error' in groups) {
    return [`${pkg.dir}/package.json: ${groups.error}`];
  }
  return proofScriptProblems({
    pkg,
    scripts,
    parts,
    count,
    groups: groups.groups,
  });
}

function resolveProofGroups(
  parts: ModelSplit,
  count: number
): { readonly groups: readonly string[] } | { readonly error: string } {
  const declared = parts.proofGroups;
  if (declared === undefined) {
    return {
      groups: Array.from({ length: count }, (_, index) => String(index)),
    };
  }
  const covered: number[] = [];
  for (const [at, group] of declared.entries()) {
    const parsed = parsePhaseArg(`${group}/${String(count)}`);
    const canonical =
      parsed === null ? null : formatPhaseArg(parsed.indexes, count);
    if (parsed === null || canonical !== `${group}/${String(count)}`) {
      return {
        error: `proofGroups[${String(at)}] must be canonical phases inside ${String(count)}, like "0-3,5"`,
      };
    }
    covered.push(...parsed.indexes);
  }
  if (new Set(covered).size !== count || covered.length !== count) {
    return {
      error: `proofGroups must cover each of the ${String(count)} phases once`,
    };
  }
  return { groups: declared };
}

function proofScriptProblems(input: {
  readonly pkg: ModelPackage;
  readonly scripts: Readonly<Record<string, string>>;
  readonly parts: ModelSplit;
  readonly count: number;
  readonly groups: readonly string[];
}): readonly string[] {
  const { pkg, scripts, parts, count, groups } = input;
  const domains = modelDomains(pkg.models);
  const out: string[] = [];
  if (scripts['verify:models'] !== undefined) {
    out.push(
      `${pkg.dir}/package.json: "verify:models" would verify every phase again — the ${String(groups.length)} tasks replace it; delete it`
    );
  }
  for (const [index, group] of groups.entries()) {
    const name = `verify:models:${String(index)}`;
    const want = `${MODELS_RUNNER} --phase ${group}/${String(count)}`;
    if (scripts[name] !== want)
      out.push(`${pkg.dir}/package.json: "${name}" must be "${want}"`);
    out.push(...unhashedModel(pkg, name, parts.inputsOf(name), domains));
  }
  const limit =
    parts.proofGroups === undefined
      ? `proofParts (${String(count)})`
      : `${String(groups.length)} proof groups`;
  for (const name of Object.keys(scripts)) {
    if (!MODEL_TASK.test(name)) continue;
    const index = Number(name.split(':')[2]);
    if (index >= groups.length) {
      out.push(
        `${pkg.dir}/package.json: "${name}" is past ${limit} — delete it`
      );
    }
  }
  return out;
}

function strayModelTask(
  name: string,
  count: number,
  phaseParts: ModelSplit['phaseParts']
): string | null {
  const pieces = name.split(':');
  const index = Number(pieces[2]);
  if (!Number.isInteger(index) || index >= count) {
    return `"${name}" is past modelParts (${String(count)}) — delete it`;
  }
  if (pieces.length !== 4) return null;
  const phases = phaseParts?.[String(index)];
  const phase = Number(pieces[3]);
  if (phases === undefined) {
    return `"${name}" is a phase of no split — declare phaseParts or delete it`;
  }
  if (!Number.isInteger(phase) || phase >= phases) {
    return `"${name}" is past phaseParts["${String(index)}"] (${String(phases)}) — delete it`;
  }
  return null;
}

function oneModelPart(input: {
  readonly pkg: Pick<ModelPackage, 'dir' | 'name'>;
  readonly scripts: Readonly<Record<string, string>>;
  readonly parts: ModelSplit;
  readonly index: number;
  readonly count: number;
  readonly domains: readonly string[];
}): readonly string[] {
  const { pkg, scripts, parts, index, count, domains } = input;
  const phases = parts.phaseParts?.[String(index)];
  if (phases === undefined) {
    const name = `verify:models:${String(index)}`;
    const want = `${MODELS_RUNNER} --part ${String(index)}/${String(count)}`;
    return [
      ...(scripts[name] === want
        ? []
        : [`${pkg.dir}/package.json: "${name}" must be "${want}"`]),
      ...unhashedModel(pkg, name, parts.inputsOf(name), domains),
    ];
  }
  if (!Number.isInteger(phases) || phases < 2) {
    return [
      `${pkg.dir}/package.json: phaseParts["${String(index)}"] must be an integer of at least 2`,
    ];
  }
  const whole = `verify:models:${String(index)}`;
  const out: string[] = [];
  if (scripts[whole] !== undefined) {
    out.push(
      `${pkg.dir}/package.json: "${whole}" would verify every phase again — the ${String(phases)} phases replace it; delete it`
    );
  }
  for (let phase = 0; phase < phases; phase++) {
    const name = `${whole}:${String(phase)}`;
    const want = `${MODELS_RUNNER} --part ${String(index)}/${String(count)} --phase ${String(phase)}/${String(phases)}`;
    if (scripts[name] !== want)
      out.push(`${pkg.dir}/package.json: "${name}" must be "${want}"`);
    out.push(...unhashedModel(pkg, name, parts.inputsOf(name), domains));
  }
  return out;
}

function noModelProblems(
  pkg: ModelPackage,
  scripts: Readonly<Record<string, string>>,
  partNames: readonly string[]
): readonly string[] {
  const script = scripts['verify:models'];
  return [script === undefined ? [] : ['verify:models'], partNames]
    .flat()
    .map(
      (name) =>
        `${pkg.dir}/package.json: "${name}" verifies no Quint models — delete it`
    );
}

function proofSplitProblems(
  pkg: ModelPackage,
  scripts: Readonly<Record<string, string>>,
  parts: ModelSplit
): readonly string[] {
  if (parts.count !== undefined) {
    return [
      `${pkg.dir}/package.json: proofParts replaces modelParts — delete one`,
    ];
  }
  return proofPartProblems(pkg, scripts, parts);
}

type ModelTaskScope = {
  readonly pkg: ModelPackage;
  readonly scripts: Readonly<Record<string, string>>;
  readonly partNames: readonly string[];
  readonly domains: readonly string[];
};

function unsplitModelProblems(
  scope: ModelTaskScope,
  inputs: readonly string[] | undefined
): readonly string[] {
  const { pkg, scripts, partNames, domains } = scope;
  if (scripts['verify:models'] !== MODELS_RUNNER) {
    return [
      `${pkg.dir}/package.json: "verify:models" must be "${MODELS_RUNNER}" — it has Quint models to verify`,
    ];
  }
  return [
    ...partNames.map(
      (name) =>
        `${pkg.dir}/package.json: "${name}" is a part of no split — declare modelParts or delete it`
    ),
    ...unhashedModel(pkg, 'verify:models', inputs, domains),
  ];
}

function strayTaskProblems(
  pkg: Pick<ModelPackage, 'dir'>,
  partNames: readonly string[],
  count: number,
  phaseParts: ModelSplit['phaseParts']
): string[] {
  return partNames.flatMap((name) => {
    const stray = strayModelTask(name, count, phaseParts);
    return stray === null ? [] : [`${pkg.dir}/package.json: ${stray}`];
  });
}

function splitModelProblems(
  scope: ModelTaskScope,
  parts: ModelSplit,
  count: number
): readonly string[] {
  const { pkg, scripts, partNames, domains } = scope;
  const most = Math.min(MAX_MODEL_PARTS, pkg.models.length);
  if (!Number.isInteger(count) || count < 2 || count > most) {
    return [
      `${pkg.dir}/package.json: modelParts must be an integer from 2 to ${String(most)} — a part holds at least one of the package's ${String(pkg.models.length)} models`,
    ];
  }
  const out: string[] = [];
  if (scripts['verify:models'] !== undefined) {
    out.push(
      `${pkg.dir}/package.json: "verify:models" would verify every model again — the ${String(count)} parts replace it; delete it`
    );
  }
  out.push(...strayTaskProblems(pkg, partNames, count, parts.phaseParts));
  for (let index = 0; index < count; index++)
    out.push(...oneModelPart({ pkg, scripts, parts, index, count, domains }));
  return out;
}

export function modelTaskProblems(
  pkg: ModelPackage,
  scripts: Readonly<Record<string, string>>,
  inputs: readonly string[] | undefined,
  parts?: ModelSplit
): readonly string[] {
  const partNames = Object.keys(scripts).filter((name) =>
    MODEL_TASK.test(name)
  );
  if (pkg.models.length === 0) return noModelProblems(pkg, scripts, partNames);
  if (parts?.proofParts !== undefined)
    return proofSplitProblems(pkg, scripts, parts);
  const scope: ModelTaskScope = {
    pkg,
    scripts,
    partNames,
    domains: modelDomains(pkg.models),
  };
  if (parts === undefined || parts.count === undefined)
    return unsplitModelProblems(scope, inputs);
  return splitModelProblems(scope, parts, parts.count);
}
