import { afterEach, expect, test } from 'bun:test';
import { createSpacesClient } from '@libs/spaces-client-ts/sub-client';
import { cleanup } from '@solidjs/testing-library';

afterEach(cleanup);

test('spaces sub-client defines prefetch so end/leave modals are loaded before going offline', () => {
  const client = createSpacesClient({
    registry: { games: [], clients: [] },
  });
  expect(client.prefetch).toBeDefined();
});
