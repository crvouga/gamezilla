import { expect } from 'bun:test';
import { workerName } from '@libs/infra-shared-ts/wrangler';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import { Then } from './define';
import { requireSecret } from './live-world';

const CF_API = 'https://api.cloudflare.com/client/v4';
const ROOM_CLASS = 'RoomServer';

type Binding = Readonly<Record<string, unknown>>;

function bindingsOf(body: unknown): readonly Binding[] {
  if (typeof body !== 'object' || body === null || !('result' in body))
    throw new Error('Cloudflare script settings has no result');
  const result: unknown = body.result;
  if (typeof result !== 'object' || result === null || !('bindings' in result))
    throw new Error('Cloudflare script settings has no bindings');
  if (!Array.isArray(result.bindings))
    throw new Error('Cloudflare script bindings are not a list');
  return result.bindings.filter(
    (binding): binding is Binding =>
      typeof binding === 'object' && binding !== null
  );
}

async function scriptBindings(
  http: HttpClient,
  script: string
): Promise<readonly Binding[]> {
  const path = `/workers/scripts/${script}/settings`;
  const res = await http.fetch(
    `${CF_API}/accounts/${requireSecret('CLOUDFLARE_ACCOUNT_ID')}${path}`,
    {
      headers: {
        Authorization: `Bearer ${requireSecret('CLOUDFLARE_API_TOKEN')}`,
      },
    }
  );
  expect(res.status, `Cloudflare API ${path}`).toBe(200);
  return bindingsOf(await res.json());
}

Then('spaces can open in this environment', async (w) => {
  const bindings = await scriptBindings(w.http, workerName(w.deployed()));
  expect(bindings).toContainEqual(
    expect.objectContaining({
      type: 'durable_object_namespace',
      name: 'ROOM',
      class_name: ROOM_CLASS,
    })
  );
});

Then('the app can take people into a space', async (w) => {
  const bindings = await scriptBindings(w.http, workerName(w.deployed()));
  expect(bindings).toContainEqual(
    expect.objectContaining({
      type: 'durable_object_namespace',
      name: 'ROOM',
      class_name: ROOM_CLASS,
    })
  );
});
