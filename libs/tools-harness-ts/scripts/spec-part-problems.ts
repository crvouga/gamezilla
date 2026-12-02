import { join } from 'node:path';
import { specInputProblems } from '@libs/harness-ts/spec-inputs';
import { MAX_SPEC_PARTS, REPO_ROOT } from './spec-constants';
import { type Manifest, readManifest, turboTasks } from './spec-manifests';
import { resolvePackageTask } from './turbo-config';

const SPEC_RUNNER = 'bun run ../../libs/harness-ts/scripts/test-spec.ts';

export function specPartProblems(
  dir: string,
  manifest: Pick<Manifest, 'specParts' | 'scripts'>
): readonly string[] {
  const scripts = manifest.scripts ?? {};
  if (scripts['test:spec'] === undefined) return [];
  const count = manifest.specParts;
  if (
    count === undefined ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > MAX_SPEC_PARTS
  ) {
    return [
      `${dir}/package.json: specParts must be an integer from 1 to ${String(MAX_SPEC_PARTS)} — bun verify runs the suite as test:spec:0 … test:spec:<specParts - 1>`,
    ];
  }
  return [
    ...partScriptProblems(dir, scripts, count),
    ...missingPartProblems(dir, scripts, count),
  ];
}

function partScriptProblems(
  dir: string,
  scripts: Readonly<Record<string, string>>,
  count: number
): string[] {
  const out: string[] = [];
  for (const [name, script] of Object.entries(scripts)) {
    const match = /^test:spec:(\d+)$/.exec(name);
    if (match === null) continue;
    const index = Number(match[1]);
    const want = `${SPEC_RUNNER} --part ${String(index)}/${String(count)}`;
    if (index >= count) {
      out.push(
        `${dir}/package.json: "${name}" is past specParts (${String(count)}) — delete it`
      );
    } else if (script !== want) {
      out.push(`${dir}/package.json: "${name}" must be "${want}"`);
    }
  }
  return out;
}

function missingPartProblems(
  dir: string,
  scripts: Readonly<Record<string, string>>,
  count: number
): string[] {
  const out: string[] = [];
  for (let index = 0; index < count; index++) {
    if (scripts[`test:spec:${String(index)}`] === undefined) {
      out.push(
        `${dir}/package.json: "test:spec:${String(index)}" is missing — "${SPEC_RUNNER} --part ${String(index)}/${String(count)}"`
      );
    }
  }
  return out;
}

export function specPartInputProblems(pkg: {
  readonly dir: string;
}): readonly string[] {
  const tasks = turboTasks(pkg.dir);
  const root = turboTasks('');
  const parts = Object.keys(readManifest(pkg.dir).scripts ?? {}).filter(
    (name) => /^test:spec:\d+$/.test(name)
  );
  return [
    ...specInputProblems(join(REPO_ROOT, pkg.dir), REPO_ROOT),
    ...parts.flatMap((part) => {
      const inputs =
        resolvePackageTask(root[part], tasks[part] ?? {}).inputs ?? [];
      const input = `.cache/spec-inputs/part-${part.split(':').at(-1)}.json`;
      return inputs.includes(input)
        ? []
        : [
            `${pkg.dir}/turbo.json: ${part} inputs must include "${input}" so its assigned specs invalidate the verdict`,
          ];
    }),
  ];
}
