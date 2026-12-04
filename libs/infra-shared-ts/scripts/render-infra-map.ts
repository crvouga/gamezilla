#!/usr/bin/env bun
// @io-wall-ok filesystem process
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import { deliveryOf, scriptsOf } from '../src/infra-delivery';
import { buildInfraModel } from '../src/infra-model';
import { renderInfraMap } from '../src/infra-render';
import { systemOverview } from '../src/infra-system';
import { workerAppOf } from '../src/infra-worker-app';

const PKG_DIR = join(import.meta.dirname, '..');
const REPO_ROOT = join(PKG_DIR, '..', '..');
const OUT_DIR = join(PKG_DIR, '.cache');
const OUT_HTML = join(OUT_DIR, 'infra-map.html');
const WORKFLOWS = '.github/workflows';
const WRANGLER = 'apps/product-ts/wrangler.toml';
const INFRA_TASKS = 'libs/infra-server-ts/package.json';

const SOURCE = /(\.tf|\.json|\.tftpl|\.hcl|\.rego)$/;
const SKIP = new Set(['.terraform', 'node_modules', '.cache']);

type TreeEntry = {
  readonly path: string;
  readonly name: string;
  readonly directory: boolean;
};

const MAX_TREE_ENTRIES = 100_000;

function entriesOf(dir: string): TreeEntry[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => !SKIP.has(entry.name))
    .map((entry) => ({
      path: join(dir, entry.name),
      name: entry.name,
      directory: entry.isDirectory(),
    }))
    .reverse();
}

function collect(dir: string, into: Map<string, string>): void {
  const pending = entriesOf(dir);
  for (let visited = 0; visited < MAX_TREE_ENTRIES; visited += 1) {
    const entry = pending.pop();
    if (entry === undefined) return;
    if (entry.directory) pending.push(...entriesOf(entry.path));
    else if (SOURCE.test(entry.name)) {
      into.set(
        slashPath(relative(PKG_DIR, entry.path)),
        readFileSync(entry.path, 'utf8')
      );
    }
  }
  if (pending.length > 0) {
    throw new RangeError(`${dir} exceeds ${String(MAX_TREE_ENTRIES)} entries`);
  }
}

const readRepo = (path: string): string =>
  readFileSync(join(REPO_ROOT, path), 'utf8');

function repoSources(): Map<string, string> {
  const files = new Map<string, string>();
  for (const name of readdirSync(join(REPO_ROOT, WORKFLOWS)).sort()) {
    if (/\.ya?ml$/.test(name)) {
      files.set(`${WORKFLOWS}/${name}`, readRepo(`${WORKFLOWS}/${name}`));
    }
  }
  files.set(WRANGLER, readRepo(WRANGLER));
  files.set(INFRA_TASKS, readRepo(INFRA_TASKS));
  return files;
}

function digestOf(sources: readonly ReadonlyMap<string, string>[]): string {
  const hasher = new Bun.CryptoHasher('sha256');
  const all = new Map(sources.flatMap((s) => [...s]));
  for (const path of [...all.keys()].sort()) {
    hasher.update(`${path}\u0000${all.get(path)}\u0000`);
  }
  return `sha256:${hasher.digest('hex').slice(0, 16)}`;
}

const sources = new Map<string, string>();
collect(join(PKG_DIR, 'tofu'), sources);
collect(join(PKG_DIR, 'policy'), sources);
const repo = repoSources();

const workflows = deliveryOf(
  [...repo]
    .filter(([path]) => path.startsWith(`${WORKFLOWS}/`))
    .map(([path, text]) => ({
      file: path.slice(WORKFLOWS.length + 1),
      doc: Bun.YAML.parse(text),
    })),
  scriptsOf(JSON.parse(repo.get(INFRA_TASKS) ?? '{}'))
);
const app = workerAppOf(WRANGLER, Bun.TOML.parse(repo.get(WRANGLER) ?? ''));
const model = buildInfraModel(sources);

const html = renderInfraMap(model, {
  digest: digestOf([sources, repo]),
  system: systemOverview(model, workflows, app),
});

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(OUT_HTML, html);
process.stdout.write(
  `wrote ${slashPath(relative(REPO_ROOT, OUT_HTML))} (${html.length} bytes)\n`
);
