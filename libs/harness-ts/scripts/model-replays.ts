// @io-wall-ok filesystem process dynamic

import { existsSync, writeFileSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import {
  drawModelInstances,
  instancesReplayPlan,
} from '@pkgs/quint-server-ts/model-instances';
import { quintBinding } from '@pkgs/quint-shared-ts/registry';
import type { ReplayPlans } from './replay-plans';
import { REPLAY_PLAN_PATH, readReplayPlans } from './replay-plans';
import type { PlannedModel } from './spec-parts';
import { packageSpecs } from './spec-sources';

export function formatReplayPlans(plans: ReplayPlans): string {
  const sorted = Object.fromEntries(
    Object.keys(plans)
      .sort()
      .map((model) => [model, plans[model]])
  );
  return `${JSON.stringify(sorted, null, 2)}\n`;
}

async function writePlans(dir: string): Promise<void> {
  const root = resolve(import.meta.dirname, '../../..');
  const entry = join(dir, 'tests/quint/index.ts');
  if (!existsSync(entry)) throw new Error(`${dir}: no tests/quint/index.ts`);
  await import(entry);
  const previous = readReplayPlans(dir);
  const plans: Record<string, PlannedModel> = {};
  for (const specPath of packageSpecs(dir, root)) {
    if (!specPath.endsWith('.qnt')) continue;
    const model = basename(specPath, '.qnt');
    const specUri = slashPath(relative(root, specPath));
    const binding = quintBinding(model);
    const instances = drawModelInstances({
      specPath,
      specUri,
      model,
      binding,
      outDir: join(dir, '.cache/replay-plan', model),
      copyTraces: false,
    });
    const cost = previous?.[model]?.nightlyReplayCost;
    plans[model] = {
      ...instancesReplayPlan(instances, binding),
      ...(cost === undefined ? {} : { nightlyReplayCost: cost }),
    };
    process.stdout.write(`quint: planned ${model}\n`);
  }
  writeFileSync(join(dir, REPLAY_PLAN_PATH), formatReplayPlans(plans));
}

if (import.meta.main) {
  if (process.argv[2] !== '--write') {
    console.error('model-replays: pass --write in a package directory');
    process.exit(1);
  }
  await writePlans(process.cwd());
  process.exit(0);
}
