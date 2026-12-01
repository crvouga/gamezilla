import { expect, test } from 'bun:test';
import {
  explicitRouteGroup,
  ROUTE_GROUPS,
  routeGroupOf,
} from '@libs/observability-shared-ts/route-groups';
import { appSubServers } from '@libs/runtime-server-ts/app-sub-servers';
import { APP } from '@libs/runtime-shared-ts/app-subs';
import { composeSubServers } from '@libs/sub-shared-ts/compose-server';
import { mountedApi, noRooms } from './mounted-api.fixture';

const routes = [
  ...new Set((await mountedApi()).routes.map((route) => route.path)),
].sort();

test('every route the API mounts has a route group of its own, so no new route is counted by default', () => {
  const answering = routes.filter((route) => route !== '/api/*');
  expect(answering.length).toBeGreaterThan(30);
  expect(
    answering.filter((route) => explicitRouteGroup(route) === null)
  ).toEqual([]);
});

test('machines are kept apart from people on the routes only machines call', () => {
  const machine = routes.filter((route) => routeGroupOf(route) === 'machine');
  expect(machine).toContain('/api/health');
  expect(machine).toContain('/api/synthetic-population-worker/claim');
  // regression: synthetic-population-live-route-ungrouped
  expect(routes.filter((r) => routeGroupOf(r) === 'telemetry')).toEqual([
    '/api/observability/v1/:signal',
    '/api/observatory-live/*',
    '/api/observatory-live/end',
    '/api/observatory-live/frame',
    '/api/observatory-live/heartbeat',
  ]);
  for (const group of ROUTE_GROUPS) {
    expect(routes.some((route) => routeGroupOf(route) === group)).toBe(true);
  }
});

test('the product API serves administration under /api/admin and drains its puzzle loads', async () => {
  const admin = routes.filter((path) => path.startsWith('/api/admin/'));
  expect(admin).toContain('/api/admin/puzzle-management/sources/:key');
  expect(admin.some((path) => path.startsWith('/api/admin/observatory/'))).toBe(
    true
  );
  expect(
    admin.some((path) => path.startsWith('/api/admin/synthetic-population'))
  ).toBe(true);
  expect(
    routes.filter((path) => path.startsWith('/api/puzzle-management'))
  ).toEqual([]);
  expect(
    composeSubServers(
      appSubServers({ billing: null, rooms: noRooms })
    ).outboxConsumers.get('chess.import-puzzles')
  ).toBeDefined();
  expect(await APP.mutations()).toHaveProperty('startPuzzleImport');
  expect(await APP.mutations()).toHaveProperty('stopPuzzleImport');
  expect(APP.queries).toHaveProperty('chessPuzzleImport');
});
