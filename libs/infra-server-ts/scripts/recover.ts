// @io-wall-ok timers filesystem environment
import { appendFileSync, readFileSync } from 'node:fs';
import { requireReleaseWorkflow } from '../src/release-context.ts';
import {
  type HealthPorts,
  PROMOTION_SMOKE_POLICY,
  RECOVERY_SMOKE_POLICY,
  smokeCheck,
} from '../src/release-health.ts';
import {
  type CloudflareCall,
  cloudflare,
  healthy,
  productTargets,
  required,
  rollback,
} from './rollback.ts';
import { writeLine } from './stdout-line.ts';

export type Recovery =
  | { readonly action: 'none' }
  | {
      readonly action: 'rolled-back';
      readonly from: string | undefined;
      readonly to: string;
    };

export async function recover(options: {
  readonly call: CloudflareCall;
  readonly accountId: string;
  readonly workerName: string;
  readonly healthUrls: readonly string[];
  readonly ports: HealthPorts;
}): Promise<Recovery> {
  const unhealthy = await smokeCheck(
    options.ports,
    options.healthUrls,
    PROMOTION_SMOKE_POLICY
  );
  if (unhealthy.length === 0) return { action: 'none' };
  const result = await rollback(options);
  const stillFailing = await smokeCheck(
    options.ports,
    options.healthUrls,
    RECOVERY_SMOKE_POLICY
  );
  if (stillFailing.length > 0) {
    throw new Error(
      `rolled back to ${result.to}, but ${stillFailing.join(', ')} does not answer ok`
    );
  }
  return { action: 'rolled-back', ...result };
}

async function main(): Promise<void> {
  requireReleaseWorkflow(process.env);
  const envFile = new URL(
    '../../infra-shared-ts/tofu/envs/prd.tfvars.json',
    import.meta.url
  );
  const { workerName, healthUrls } = productTargets(
    readFileSync(envFile, 'utf8'),
    required('PRODUCT_IDENTITY_JSON')
  );
  const outcome = await recover({
    call: cloudflare(required('CLOUDFLARE_API_TOKEN')),
    accountId: required('CLOUDFLARE_ACCOUNT_ID'),
    workerName,
    healthUrls,
    ports: {
      probe: healthy,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    },
  });
  const line =
    outcome.action === 'none'
      ? `Production answers ok on ${workerName}; no rollback needed.`
      : `Recovered ${workerName}: rolled back from ${outcome.from ?? 'none'} to ${outcome.to}.`;
  writeLine(line);
  const summary = process.env['GITHUB_STEP_SUMMARY'];
  if (summary) appendFileSync(summary, `### Release recovery\n\n${line}\n`);
}

if (import.meta.main) {
  await main();
}
