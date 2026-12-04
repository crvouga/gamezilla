import type { Harness } from '@libs/harness-ts/create-harness';
import type { HarnessLoadBalancerRoute } from '@libs/harness-ts/load-balancer';
import type {
  ProductHarnessLoadBalancerNode,
  ProductHarnessLogBuffer,
  ProductHarnessSqlNode,
} from '@pkgs/harness-console-shared-ts/ports';
import { createProductHarnessLogBuffer } from '@pkgs/harness-console-shared-ts/product-harness-log-buffer';
import type { SessionMaps } from './product-harness-session-teardown';
import { fireDomainWake, notify } from './product-harness-session-teardown';

export function makeProductHarnessLoadBalancerNode(
  harness: Harness,
  logs: ProductHarnessLogBuffer
): ProductHarnessLoadBalancerNode {
  return {
    id: harness.loadBalancer.id,
    address: harness.loadBalancer.id,
    logs,
    inspect: () => harness.loadBalancer.inspect(),
  };
}

function serverLogsFor(maps: SessionMaps, id: string): ProductHarnessLogBuffer {
  const existing = maps.serverLogs.get(id);
  if (existing !== undefined) return existing;
  const logs = createProductHarnessLogBuffer();
  maps.serverLogs.set(id, logs);
  return logs;
}

function makeServerNode(
  harness: Harness,
  maps: SessionMaps,
  id: string
): ProductHarnessSqlNode {
  return {
    id,
    address: id,
    sqlClient: harness.serverSql.sqlClient,
    logs: serverLogsFor(maps, id),
  };
}

function routeEntry(route: HarnessLoadBalancerRoute) {
  const target = route.to ?? 'no healthy backend';
  const level: 'error' | 'debug' = route.to === null ? 'error' : 'debug';
  return {
    at: route.at,
    level,
    msg: `${route.method} ${route.path} · ${route.from} → ${target}`,
  };
}

export function bindLoadBalancerRouteLogs(args: {
  readonly harness: Harness;
  readonly maps: SessionMaps;
  readonly balancerLogs: ProductHarnessLogBuffer;
}): () => void {
  return args.harness.loadBalancer.onRoute((route) => {
    const entry = routeEntry(route);
    args.balancerLogs.append(entry);
    if (route.to !== null) serverLogsFor(args.maps, route.to).append(entry);
  });
}

export async function addProductHarnessServer(
  harness: Harness,
  maps: SessionMaps,
  id?: string
): Promise<ProductHarnessSqlNode> {
  const requested = id?.trim();
  if (
    requested !== undefined &&
    requested !== '' &&
    maps.servers.has(requested)
  ) {
    throw new Error(`harness server '${requested}' already exists`);
  }
  await harness.spawnServer(requested === '' ? undefined : requested);
  const added = refreshProductHarnessServers(harness, maps);
  if (added === null) throw new Error('harness server did not boot');
  return added;
}

export async function removeProductHarnessServer(
  harness: Harness,
  maps: SessionMaps,
  id: string
): Promise<void> {
  if (!maps.servers.has(id)) return;
  await harness.dropServer(id);
  harness.heal(id);
  harness.restart(id);
  maps.serverLogs.delete(id);
  refreshProductHarnessServers(harness, maps);
}

export function refreshProductHarnessServers(
  harness: Harness,
  maps: SessionMaps
): ProductHarnessSqlNode | null {
  const ids = harness.serverIds();
  maps.servers.clear();
  for (const serverId of ids) {
    maps.servers.set(serverId, makeServerNode(harness, maps, serverId));
  }
  notify(maps);
  fireDomainWake(maps, 'topology');
  const last = ids.at(-1);
  return last === undefined ? null : (maps.servers.get(last) ?? null);
}
