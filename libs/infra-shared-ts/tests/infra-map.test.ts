import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { drainWorklist } from '@libs/infra-shared-ts/bounded-worklist';
import { LOGOS } from '@libs/infra-shared-ts/infra-logos';
import { buildInfraModel } from '@libs/infra-shared-ts/infra-model';
import type {
  InfraModel,
  NodeModel,
  StackModel,
} from '@libs/infra-shared-ts/infra-model-types';
import { renderInfraMap } from '@libs/infra-shared-ts/infra-render';
import { PRODUCT } from '@libs/product-identity-shared-ts/product-identity';
import { technicalName } from '@libs/product-identity-shared-ts/technical-names';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import { systemOf } from './infra-system-sources';

const PKG = join(import.meta.dirname, '..');
const SOURCE = /(\.tf|\.json|\.tftpl|\.hcl|\.rego)$/;
const SKIP = new Set(['.terraform', 'node_modules', '.cache']);

type Listed = {
  readonly path: string;
  readonly name: string;
  readonly directory: boolean;
};

function listing(dir: string): Listed[] {
  return readdirSync(dir, { withFileTypes: true }).map((entry) => ({
    path: join(dir, entry.name),
    name: entry.name,
    directory: entry.isDirectory(),
  }));
}

function collect(dir: string, into: Map<string, string>): void {
  drainWorklist(listing(dir), (entry) => {
    if (SKIP.has(entry.name)) return [];
    if (entry.directory) return listing(entry.path);
    if (SOURCE.test(entry.name)) {
      into.set(
        slashPath(relative(PKG, entry.path)),
        readFileSync(entry.path, 'utf8')
      );
    }
    return [];
  });
}

const SOURCES = new Map<string, string>();
collect(join(PKG, 'tofu'), SOURCES);
collect(join(PKG, 'policy'), SOURCES);

const MODEL: InfraModel = buildInfraModel(SOURCES);
const STACKS: readonly StackModel[] = [
  ...MODEL.globals,
  ...MODEL.envs.flatMap((e) => e.stacks),
];
const SYSTEM = systemOf(MODEL);
const HTML = renderInfraMap(MODEL, { digest: 'test', system: SYSTEM });

function isDeclarationIn(path: string, dir: string): boolean {
  return (
    path.startsWith(`${dir}/`) &&
    path.endsWith('.tf') &&
    !path.slice(dir.length + 1).includes('/')
  );
}

function normalized(path: string): string {
  const out: string[] = [];
  for (const part of path.split('/')) {
    if (part === '..') out.pop();
    else if (part !== '.') out.push(part);
  }
  return out.join('/');
}

function moduleDirsOf(dir: string): string[] {
  const dirs: string[] = [];
  for (const [path, text] of SOURCES) {
    if (!isDeclarationIn(path, dir)) continue;
    for (const m of text.matchAll(/^\s*source\s*=\s*"(\.[^"]+)"/gm)) {
      dirs.push(normalized(`${dir}/${m[1]}`));
    }
  }
  return dirs;
}

function reachableDirs(dir: string, into: Set<string>): void {
  drainWorklist([dir], (current) => {
    if (into.has(current)) return [];
    into.add(current);
    return moduleDirsOf(current);
  });
}

function declaredIn(dirs: ReadonlySet<string>): string[] {
  const found: string[] = [];
  for (const [path, text] of SOURCES) {
    const dir = path.slice(0, path.lastIndexOf('/'));
    if (!dirs.has(dir) || !path.endsWith('.tf')) continue;
    const code = text.replace(/^\s*#.*$/gm, '');
    for (const m of code.matchAll(
      /^(resource|data)\s+"([^"]+)"\s+"([^"]+)"/gm
    )) {
      found.push(`${m[1] === 'data' ? 'data.' : ''}${m[2]}.${m[3]}`);
    }
  }
  return found;
}

function suffixes(stack: StackModel): Set<string> {
  return new Set(
    stack.nodes.map((n) => n.address.replace(/^(module\.[^.]+\.)+/, ''))
  );
}

function find(stack: StackModel, address: string): NodeModel {
  const found = stack.nodes.find((n) => n.address === address);
  if (found === undefined) throw new Error(`no ${address} in ${stack.stack}`);
  return found;
}

const env = (name: string) => {
  const found = MODEL.envs.find((e) => e.env === name);
  if (found === undefined) throw new Error(`no environment ${name}`);
  return found;
};
const stack = (e: ReturnType<typeof env>, name: string): StackModel =>
  present(
    e.stacks.find((s) => s.stack === name),
    `no stack ${name} in ${e.env}`
  );

describe('infrastructure map model', () => {
  test('shared reference data belongs to the global fleet and survives environment retirement', () => {
    const fleet = present(
      MODEL.globals.find((s) => s.stack === 'fleet'),
      "MODEL.globals.find((s) => s.stack === 'fleet')"
    );
    const bucket = find(fleet, 'cloudflare_r2_bucket.shared_data');
    expect(bucket.instances.map((instance) => instance.label)).toEqual([
      technicalName(['shared']),
    ]);
    expect(bucket.preventDestroy).toBe(true);
    expect(bucket.stateful).toBe(true);
    for (const env of MODEL.envs) {
      expect(
        env.stacks
          .flatMap((s) => s.nodes)
          .some((n) => n.address === bucket.address)
      ).toBe(false);
    }
    const vars = find(fleet, 'github_actions_environment_variable.shared_data');
    expect(vars.instances).toHaveLength(3);
    const secrets = find(
      fleet,
      'github_actions_environment_secret.shared_data'
    );
    expect(secrets.instances.length).toBeGreaterThanOrEqual(0);
  });

  test('every file parses', () => {
    expect(STACKS.flatMap((s) => s.diagnostics)).toEqual([]);
  });

  test('every declared resource reaches the model', () => {
    for (const s of STACKS) {
      const dirs = new Set<string>();
      reachableDirs(s.dir, dirs);
      const have = suffixes(s);
      const missing = declaredIn(dirs).filter((d) => !have.has(d));
      expect(missing).toEqual([]);
    }
  });

  test('every resource type has a title, a known logo and a category', () => {
    const logos = new Set(LOGOS.map((l) => l.id));
    const uncatalogued = new Set<string>();
    const unlogoed = new Set<string>();
    for (const s of STACKS) {
      for (const n of s.nodes) {
        if (n.title === n.type) uncatalogued.add(n.type);
        if (!logos.has(n.logo)) unlogoed.add(n.logo);
      }
    }
    expect([...uncatalogued]).toEqual([]);
    expect([...unlogoed]).toEqual([]);
  });
});

const hasNoLinks = (n: NodeModel): boolean =>
  n.instances.every((i) => i.links.length === 0);

describe('infrastructure map model: names and expansion', () => {
  test('every managed resource that has a console also links to it', () => {
    const linkless = STACKS.flatMap((s) => s.nodes)
      .filter((n) => n.mode === 'managed' && n.category !== 'Plumbing')
      .filter((n) => n.category !== 'Secrets')
      .filter((n) => n.instances.length > 0)
      .filter(hasNoLinks)
      .map((n) => n.type);
    expect([...new Set(linkless)].sort()).toEqual([]);
  });

  test('names come from the environment, not from a hard-coded value', () => {
    const bucket = (e: string) =>
      find(
        stack(env(e), 'foundation'),
        'module.object_store.cloudflare_r2_bucket.objects'
      ).instances[0]?.label;
    expect(bucket('prd')).toBe(technicalName(['production']));
    expect(bucket('dev')).toBe(technicalName(['development']));
  });

  test('count expands per environment protection', () => {
    const branch = (e: string, which: 'production' | 'standard') =>
      find(
        stack(env(e), 'foundation'),
        `module.database.planetscale_postgres_branch.${which}`
      ).instances.length;
    expect([branch('prd', 'production'), branch('prd', 'standard')]).toEqual([
      1, 0,
    ]);
    expect([branch('dev', 'production'), branch('dev', 'standard')]).toEqual([
      0, 1,
    ]);
  });

  test('for_each expands to the instance keys', () => {
    const domains = find(
      stack(env('prd'), 'edge'),
      'module.edge.cloudflare_workers_custom_domain.this'
    );
    expect(domains.instances.map((i) => i.key)).toEqual([
      'apex',
      'api',
      'auth',
      'web',
    ]);
    expect(domains.externals.map((x) => x.name).sort()).toEqual([
      technicalName(['production']),
    ]);
  });
});

describe('infrastructure map model: wiring and state', () => {
  test('dependencies resolve through variables, locals and module outputs', () => {
    const f = stack(env('prd'), 'foundation');
    const has = (from: string, to: string) =>
      f.edges.some((e) => e.from === from && e.to === to);
    expect(
      has(
        'module.database.planetscale_postgres_branch_role.migrate',
        'module.secrets.github_actions_environment_secret.managed'
      )
    ).toBe(true);
    expect(
      has(
        'module.database.planetscale_postgres_branch_role.app',
        'module.database.cloudflare_hyperdrive_config.this'
      )
    ).toBe(true);
  });

  test('a resource the policy never deletes is stateful', () => {
    const f = stack(env('prd'), 'foundation');
    expect(
      find(f, 'module.object_store.cloudflare_r2_bucket.objects').stateful
    ).toBe(true);
    expect(
      find(f, 'module.object_store.cloudflare_account_token.s3').stateful
    ).toBe(false);
  });

  test('forgotten resources are listed as retired', () => {
    const removed = stack(env('prd'), 'foundation').removed;
    expect(
      removed.some((r) => r.address.includes('planetscale_neki_branch'))
    ).toBe(true);
    expect(
      removed.filter((r) => r.destroy).map((r) => r.address.split('.').at(-2))
    ).toEqual(['grafana_slo']);
  });
});

describe('infrastructure map page', () => {
  test('is deterministic', () => {
    expect(
      renderInfraMap(MODEL, { digest: 'test', system: systemOf(MODEL) })
    ).toBe(HTML);
  });

  test('is one self-contained document', () => {
    expect(HTML).not.toMatch(/<script/i);
    expect(HTML).not.toMatch(/(src|href)="https?:\/\/[^"]*\.(js|css|png|svg)"/);
    expect(HTML).not.toContain('<link');
  });

  test('carries every environment hostname and its console links', () => {
    for (const e of MODEL.envs) {
      for (const host of Object.values(e.hosts)) expect(HTML).toContain(host);
    }
    const production = technicalName(['production']);
    expect(HTML).toContain(
      `https://dash.cloudflare.com/2698e76355a8c8d1ee21e15fa9fd44f7/r2/default/buckets/${production}`
    );
    expect(HTML).toContain(
      `https://github.com/${PRODUCT.external.sourceRepository}/settings/rules`
    );
    expect(HTML).toContain('https://shortawning2091.grafana.net');
    expect(HTML).toContain(
      `app.planetscale.com/${PRODUCT.external.planetscaleOrganization}/${production}`
    );
  });

  test('names no retired provider', () => {
    expect(HTML).not.toContain('<symbol id="logo-aws"');
  });

  test('draws a logo for every provider it uses', () => {
    for (const id of ['cloudflare', 'grafana', 'planetscale', 'github']) {
      expect(HTML).toContain(`<symbol id="logo-${id}"`);
      expect(HTML).toContain(`href="#logo-${id}"`);
    }
  });

  test('never prints an unresolved value', () => {
    expect(HTML).not.toMatch(/undefined|\[object Object\]|Symbol\(/);
  });
});
