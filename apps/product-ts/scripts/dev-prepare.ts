// @io-wall-ok filesystem process

import { existsSync } from 'node:fs';
import { devStackOptions } from './dev-options';
import { resolveDevRepoRoot } from './dev-repo-root';
import { removeManifest } from './manifest';
import { createStackPlan } from './stack-plan';
import { syntheticPopulationStackSecrets } from './synthetic-population-sidecars';

const options = devStackOptions();
const repoRoot = resolveDevRepoRoot(import.meta.dir, existsSync);
removeManifest(repoRoot, options.instanceId);
const plan = await createStackPlan(repoRoot, options);
syntheticPopulationStackSecrets(plan.dataDir);
process.stdout.write(
  `[stack] instance ${options.instanceId} — api ${plan.apiOrigin}` +
    `${plan.webOrigin === null ? '' : `, web ${plan.webOrigin}`}\n`
);
