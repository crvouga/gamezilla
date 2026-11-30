import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DeliveryWorkflow } from '@libs/infra-shared-ts/infra-delivery';
import { deliveryOf, scriptsOf } from '@libs/infra-shared-ts/infra-delivery';
import type { InfraModel } from '@libs/infra-shared-ts/infra-model-types';
import type { SystemOverview } from '@libs/infra-shared-ts/infra-system';
import { systemOverview } from '@libs/infra-shared-ts/infra-system';
import type { WorkerApp } from '@libs/infra-shared-ts/infra-worker-app';
import { workerAppOf } from '@libs/infra-shared-ts/infra-worker-app';

/** The repository files the overview reads besides the OpenTofu tree. */
const ROOT = join(import.meta.dirname, '..', '..', '..');
export const WORKFLOW_DIR = join(ROOT, '.github/workflows');
export const WRANGLER = 'apps/product-ts/wrangler.toml';

export const WORKFLOW_TEXTS: ReadonlyMap<string, string> = new Map(
  readdirSync(WORKFLOW_DIR)
    .filter((name) => /\.ya?ml$/.test(name))
    .sort()
    .map((name) => [name, readFileSync(join(WORKFLOW_DIR, name), 'utf8')])
);

export const INFRA_SCRIPTS: Readonly<Record<string, string>> = scriptsOf(
  JSON.parse(
    readFileSync(join(ROOT, 'libs/infra-server-ts/package.json'), 'utf8')
  )
);

export const WRANGLER_DOC: unknown = Bun.TOML.parse(
  readFileSync(join(ROOT, WRANGLER), 'utf8')
);

export const WORKFLOWS: readonly DeliveryWorkflow[] = deliveryOf(
  [...WORKFLOW_TEXTS].map(([file, text]) => ({
    file,
    doc: Bun.YAML.parse(text),
  })),
  INFRA_SCRIPTS
);

export const APP: WorkerApp = workerAppOf(WRANGLER, WRANGLER_DOC);

export function systemOf(model: InfraModel): SystemOverview {
  return systemOverview(model, WORKFLOWS, APP);
}
