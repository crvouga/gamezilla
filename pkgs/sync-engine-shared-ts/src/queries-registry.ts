import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { QueryContract, QueryRegistry } from './queries-types';
import { isResultQuery } from './queries-types';
import { validateQueryChannels } from './validate-topics';

export function queryRegistry(qs: readonly QueryContract[]): QueryRegistry {
  const out: Record<string, QueryContract> = {};
  for (const q of qs) {
    assert.ok(out[q.name] === undefined, `Duplicate query name: ${q.name}`);
    assert.ok(
      isResultQuery(q) ||
        (q.limit !== undefined && Number.isFinite(q.limit) && q.limit > 0),
      `Query ${q.name}: hard limit required`
    );
    validateQueryChannels(q);
    out[q.name] = q;
  }
  return out;
}
