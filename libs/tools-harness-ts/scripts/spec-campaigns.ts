// @io-wall-ok filesystem
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import {
  arrayOf,
  isRecord,
  isString,
  optional,
  parseJson,
  recordOf,
} from './json-narrow';

export type SpecCampaign = {
  readonly dir: string;
  readonly domain: string;
};

export function campaignOwnershipProblems(
  campaigns: readonly SpecCampaign[],
  owners: ReadonlyMap<string, readonly string[]>
): readonly string[] {
  return [...new Set(campaigns.map((campaign) => campaign.domain))]
    .filter((domain) => owners.get(domain)?.length !== 1)
    .map(
      (domain) =>
        `specs/${domain}/: a Quint campaign must have exactly one owner`
    );
}

type CampaignTasks = SpecCampaign & {
  readonly scripts: Readonly<Record<string, string>>;
  readonly tasks: Readonly<
    Record<string, { readonly inputs?: readonly string[] }>
  >;
  readonly sources: readonly string[];
};

type CampaignManifest = {
  readonly quintCampaignDomains?: readonly string[];
  readonly scripts?: CampaignTasks['scripts'];
};

type CampaignTurbo = { readonly tasks?: CampaignTasks['tasks'] };

const CONTRACT_PART = /^test:contract:\d+$/;

const isStringArray = arrayOf(isString);
const isOptionalStringArray = optional(isStringArray);
const isStringRecord = recordOf(isString);

function isCampaignManifest(value: unknown): value is CampaignManifest {
  return (
    isRecord(value) &&
    isOptionalStringArray(value['quintCampaignDomains']) &&
    optional(isStringRecord)(value['scripts'])
  );
}

function isTurboTaskInputs(
  value: unknown
): value is { readonly inputs?: readonly string[] } {
  return isRecord(value) && isOptionalStringArray(value['inputs']);
}

const isTurboTaskTable = recordOf(isTurboTaskInputs);

function isCampaignTurbo(value: unknown): value is CampaignTurbo {
  return isRecord(value) && optional(isTurboTaskTable)(value['tasks']);
}

export function contractPartNames(
  scripts: Readonly<Record<string, string>>
): readonly string[] {
  return Object.keys(scripts)
    .filter((name) => CONTRACT_PART.test(name))
    .sort();
}

export function contractGateCovered(
  packageName: string,
  scripts: Readonly<Record<string, string>>,
  gatingTasks: ReadonlySet<string>
): boolean {
  if (gatingTasks.has(`${packageName}#test:contract`)) return true;
  const parts = contractPartNames(scripts);
  return (
    parts.length > 0 &&
    parts.every((name) => gatingTasks.has(`${packageName}#${name}`))
  );
}

function runsCampaignFile(
  scripts: Readonly<Record<string, string>>,
  task: string,
  path: string
): boolean {
  if (scripts[task]?.includes(path)) return true;
  if (task !== 'test:contract') return false;
  const parts = contractPartNames(scripts);
  return (
    parts.length > 0 && parts.every((name) => scripts[name]?.includes(path))
  );
}

function campaignInputLists(
  tasks: CampaignTasks['tasks'],
  task: string
): readonly (readonly string[] | undefined)[] {
  if (tasks[task] !== undefined) return [tasks[task]?.inputs];
  if (task !== 'test:contract') return [undefined];
  const parts = Object.keys(tasks).filter((name) => CONTRACT_PART.test(name));
  if (parts.length === 0) return [undefined];
  return parts.map((name) => tasks[name]?.inputs);
}

export function campaignTaskProblems(input: CampaignTasks): readonly string[] {
  const problems: string[] = [];
  const verifications = {
    test: ['simulation.test.ts', 'effectiveness.test.ts'],
    'test:contract': ['model-checks.test.ts'],
  };
  for (const [task, files] of Object.entries(verifications)) {
    for (const file of files) {
      const path = `tests/quint/${file}`;
      if (!runsCampaignFile(input.scripts, task, path)) {
        problems.push(`${input.dir}/package.json: ${task} must run ${path}`);
      }
    }
    for (const source of new Set([`specs/${input.domain}`, ...input.sources])) {
      const glob = `$TURBO_ROOT$/${source}/**`;
      const missing = campaignInputLists(input.tasks, task).some(
        (inputs) => !inputs?.includes(glob)
      );
      if (missing) {
        problems.push(
          `${input.dir}/turbo.json: ${task} inputs must include "${glob}"`
        );
      }
    }
  }
  return problems;
}

export function specCampaigns(root: string): readonly SpecCampaign[] {
  return ['apps', 'libs', 'pkgs'].flatMap((tier) =>
    Array.from(
      new Bun.Glob(`${tier}/*/package.json`).scanSync({ cwd: root }),
      slashPath
    )
      .sort()
      .flatMap((path) => {
        const manifest = parseJson(
          readFileSync(join(root, path), 'utf8'),
          isCampaignManifest,
          path
        );
        return (manifest.quintCampaignDomains ?? []).map((domain: string) => ({
          dir: path.slice(0, -'/package.json'.length),
          domain,
        }));
      })
  );
}

function readCampaignTasks(turboPath: string): CampaignTasks['tasks'] {
  if (!existsSync(turboPath)) return {};
  const turbo = parseJson(
    readFileSync(turboPath, 'utf8'),
    isCampaignTurbo,
    turboPath
  );
  return turbo.tasks ?? {};
}

function nonQuintProblems(root: string, domain: string): string[] {
  return Array.from(
    new Bun.Glob(`specs/${domain}/*`).scanSync({ cwd: root }),
    slashPath
  )
    .filter(
      (file) =>
        !file.endsWith('.qnt') && !file.endsWith('/ubiquitous-language.yml')
    )
    .map((file) => `${file}: a Quint campaign runs only .qnt modules`);
}

function quintModuleProblems(
  root: string,
  paths: readonly string[]
): { readonly problems: string[]; readonly sources: string[] } {
  const problems: string[] = [];
  const sources = new Set<string>();
  for (const path of paths) {
    const text = readFileSync(join(root, path), 'utf8');
    const declared = /^\/\/ Sources: (.+)$/m.exec(text)?.[1]?.split(', ') ?? [];
    for (const source of declared) sources.add(source);
    if (!/^\/\/ @spec-(?:meta|interpretation)(?:\s|$)/.test(text)) {
      problems.push(
        `${path}: campaign modules must declare @spec-interpretation or @spec-meta`
      );
    }
  }
  return { problems, sources: [...sources] };
}

function campaignProblemsFor(
  root: string,
  { dir, domain }: SpecCampaign
): readonly string[] {
  const manifest = parseJson(
    readFileSync(join(root, dir, 'package.json'), 'utf8'),
    isCampaignManifest,
    `${dir}/package.json`
  );
  const tasks = readCampaignTasks(join(root, dir, 'turbo.json'));
  const moduleFiles = Array.from(
    new Bun.Glob(`specs/${domain}/*.qnt`).scanSync({ cwd: root }),
    slashPath
  );
  const modules = quintModuleProblems(root, moduleFiles);
  return [
    ...nonQuintProblems(root, domain),
    ...(moduleFiles.length === 0
      ? [`specs/${domain}/: campaign has no Quint modules`]
      : []),
    ...modules.problems,
    ...(modules.sources.length === 0
      ? [`specs/${domain}/: campaign must compose declared source domains`]
      : []),
    ...campaignTaskProblems({
      dir,
      domain,
      scripts: manifest.scripts ?? {},
      tasks,
      sources: modules.sources,
    }),
  ];
}

export function campaignProblems(
  root: string,
  campaigns: readonly SpecCampaign[]
): readonly string[] {
  return campaigns.flatMap((campaign) => campaignProblemsFor(root, campaign));
}
