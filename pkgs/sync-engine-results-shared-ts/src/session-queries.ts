import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { QueryRegistry } from '@pkgs/sync-engine-shared-ts/queries-types';
import { isResultQuery } from '@pkgs/sync-engine-shared-ts/queries-types';
import type {
  PrewarmIdentity,
  ResultQueryDef,
} from '@pkgs/sync-engine-shared-ts/result-query';

export type SessionQuerySpec = {
  readonly name: string;
  readonly params: Readonly<Record<string, unknown>>;
  readonly version?: number;
};

function isParamsRecord(
  params: unknown
): params is Readonly<Record<string, unknown>> {
  return typeof params === 'object' && params !== null;
}

export function sessionQuery<N extends string, P, R>(
  def: ResultQueryDef<N, P, R>,
  params: P
): SessionQuerySpec {
  assert.ok(
    def.period === undefined,
    `Query ${def.name}: a period query cannot be held for the session`
  );
  assert.ok(
    isParamsRecord(params),
    `Query ${def.name}: session params must be an object`
  );
  return {
    name: def.name,
    params,
    version: def.version,
  };
}

export function prewarmSpecs(
  registry: QueryRegistry,
  identity: PrewarmIdentity
): readonly SessionQuerySpec[] {
  const specs: SessionQuerySpec[] = [];
  for (const def of Object.values(registry)) {
    if (!isResultQuery(def) || def.prewarm === undefined) continue;
    const params = def.prewarm(identity);
    if (params !== null) specs.push(sessionQuery(def, params));
  }
  return specs;
}
