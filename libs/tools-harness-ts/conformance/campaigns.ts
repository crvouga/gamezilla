// @io-wall-ok filesystem
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SpecFile } from '@pkgs/conformance-shared-ts/proofs';
import {
  asRecord,
  asString,
  asStringMap,
  optionalField,
  requiredField,
} from '../scripts/json-checks';
import {
  campaignProblems,
  contractGateCovered,
  specCampaigns,
} from '../scripts/spec-campaigns';
import { REPO_ROOT } from '../scripts/spec-constants';

type CampaignManifest = {
  readonly name: string;
  readonly scripts: Readonly<Record<string, string>>;
};

function campaignManifest(path: string): CampaignManifest {
  const record = asRecord(JSON.parse(readFileSync(path, 'utf8')), path);
  return {
    name: requiredField(record, 'name', asString, path),
    scripts: optionalField(record, 'scripts', asStringMap, path) ?? {},
  };
}

function gateProblems(
  root: string,
  domain: string,
  owner: { readonly dir: string },
  gatingTasks: ReadonlySet<string>
): string[] {
  const manifest = campaignManifest(join(root, owner.dir, 'package.json'));
  const problems: string[] = [];
  for (const task of ['test', 'test:contract']) {
    const id = `${manifest.name}#${task}`;
    const covered =
      task === 'test'
        ? gatingTasks.has(id)
        : contractGateCovered(manifest.name, manifest.scripts, gatingTasks);
    if (!covered)
      problems.push(`specs/${domain}/: the release gate does not run ${id}`);
  }
  return problems;
}

function dynamicSpecs(
  root: string,
  domain: string,
  bound: boolean
): SpecFile[] {
  return readdirSync(join(root, 'specs', domain))
    .filter((name) => name.endsWith('.qnt'))
    .sort()
    .map(
      (name): SpecFile => ({
        path: `specs/${domain}/${name}`,
        context: domain,
        kind: 'dynamics',
        bound,
        harness: false,
        live: false,
      })
    );
}

export function campaignBindings(
  gatingTasks: ReadonlySet<string>,
  root = REPO_ROOT
): {
  readonly domains: ReadonlySet<string>;
  readonly specs: readonly SpecFile[];
  readonly problems: readonly string[];
} {
  const campaigns = specCampaigns(root);
  const problems = [...campaignProblems(root, campaigns)];
  const domains = new Set(campaigns.map((campaign) => campaign.domain));
  const specs: SpecFile[] = [];
  for (const domain of domains) {
    const owners = campaigns.filter((campaign) => campaign.domain === domain);
    const before = problems.length;
    if (owners.length !== 1)
      problems.push(
        `specs/${domain}/: a Quint campaign must have exactly one owner`
      );
    for (const owner of owners)
      problems.push(...gateProblems(root, domain, owner, gatingTasks));
    const bound = problems.length === before && before === 0;
    specs.push(...dynamicSpecs(root, domain, bound));
  }
  return { domains, specs, problems };
}
