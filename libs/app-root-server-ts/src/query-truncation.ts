import type { Logger } from '@pkgs/logger-shared-ts/logger';
import { createMetric } from '@pkgs/observability-root-shared-ts/metric-contract';
import type { QueryTruncation } from '@pkgs/sync-engine-server-ts/run-query';

export function countTruncatedQuery(
  log: Pick<Logger, 'warn'>
): (clip: QueryTruncation) => void {
  return (clip) => {
    log.warn('query snapshot truncated at its limit', {
      queryName: clip.queryName,
      limit: clip.limit,
    });
    createMetric({
      name: 'sync.query.truncations',
      description: 'Query snapshots clipped to their row limit',
      type: 'counter',
      unit: '{snapshot}',
      dimensions: {},
      environmentScoped: true,
    })(1, {});
  };
}
