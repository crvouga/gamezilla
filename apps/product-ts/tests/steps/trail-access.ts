import { workerName } from '@libs/infra-shared-ts/wrangler';
import type { TrailAccess } from '@libs/observability-server-ts/trail-probes';
import { type LiveWorld, requireSecret } from './live-world';

/** The deployed Worker's trail in Workers Logs, read with the Cloudflare token Health already holds. */
export function trailAccess(w: LiveWorld): TrailAccess {
  return {
    http: w.http,
    accountId: requireSecret('CLOUDFLARE_ACCOUNT_ID'),
    token: requireSecret('CLOUDFLARE_API_TOKEN'),
    service: workerName(w.env),
  };
}
