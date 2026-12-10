import { describe, expect, test } from 'bun:test';
import { WorkerState } from '@libs/infra-shared-ts/worker-state';
import type { HttpClient } from '@pkgs/http-client-shared-ts/types';

const namespace = {
  id: 'room-storage',
  script: 'app-dev',
  class: 'RoomServer',
};
const reply = (result: unknown): Response =>
  Response.json({ success: true, result });

async function onlyExplicitMissingScriptConfirmsAbsence(): Promise<void> {
  const state = (response: Response): WorkerState =>
    new WorkerState({ fetch: async () => response }, 'account', 'token');
  expect(await state(reply({ bindings: [] })).scriptExists('old-worker')).toBe(
    true
  );
  expect(
    await state(
      Response.json(
        { success: false, errors: [{ code: 10007 }] },
        {
          status: 404,
        }
      )
    ).scriptExists('old-worker')
  ).toBe(false);
  for (const response of [
    Response.json(
      { success: false, errors: [{ code: 10000 }] },
      { status: 401 }
    ),
    Response.json(
      { success: false, errors: [{ code: 10000 }] },
      { status: 404 }
    ),
    reply(null),
    reply({}),
  ])
    await expect(state(response).scriptExists('old-worker')).rejects.toThrow();
}

async function readsEveryNamespacePage(): Promise<void> {
  const requests: string[] = [];
  const http: HttpClient = {
    fetch: async (input, init) => {
      const url = String(input);
      requests.push(url);
      expect(new Headers(init?.headers).get('Authorization')).toBe(
        'Bearer test-token'
      );
      return reply(
        url.includes('page=1&')
          ? Array.from({ length: 100 }, (_, index) => ({
              ...namespace,
              id: String(index),
            }))
          : [namespace]
      );
    },
  };
  const state = new WorkerState(http, 'test-account', 'test-token');
  const all = await state.namespaces();
  expect(all).toHaveLength(101);
  expect(all[100]).toEqual(namespace);
  expect(requests).toEqual(
    [1, 2].map(
      (page) =>
        `https://api.cloudflare.com/client/v4/accounts/test-account/workers/durable_objects/namespaces?page=${String(page)}&per_page=100`
    )
  );
}

async function readsDomainsAndBoundNamespace(): Promise<void> {
  const state = new WorkerState(
    {
      fetch: async (input) => {
        return reply(
          String(input).endsWith('/settings')
            ? {
                bindings: [
                  {
                    name: 'ROOM',
                    type: 'durable_object_namespace',
                    namespace_id: namespace.id,
                  },
                ],
              }
            : [
                {
                  hostname: 'app.example.test',
                  service: namespace.script,
                  zone_id: 'zone',
                },
              ]
        );
      },
    },
    'account',
    'token'
  );
  expect(await state.domains()).toEqual([
    {
      hostname: 'app.example.test',
      service: namespace.script,
      zone_id: 'zone',
    },
  ]);
  expect(await state.roomNamespaceId(namespace.script)).toBe(namespace.id);
}

async function failedInventoryNeverLooksEmpty(): Promise<void> {
  for (const response of [
    new Response('unavailable', { status: 503 }),
    Response.json({ success: false, result: [] }),
    reply([{ id: 'unowned-storage' }]),
  ]) {
    const state = new WorkerState(
      { fetch: async () => response },
      'account',
      'token'
    );
    await expect(state.namespaces()).rejects.toThrow();
  }
  const state = new WorkerState(
    { fetch: async () => reply({ bindings: [] }) },
    'account',
    'token'
  );
  await expect(state.roomNamespaceId('app')).rejects.toThrow(
    'ROOM binding is missing'
  );
}

async function domainRefusalsCarryCloudflareReason(): Promise<void> {
  const domains = [
    { hostname: 'app.example.test', service: 'app-prod', zone_id: 'zone' },
  ];
  const refusing = new WorkerState(
    {
      fetch: async () =>
        Response.json(
          {
            success: false,
            errors: [{ code: 100117, message: 'hostname in use' }],
          },
          { status: 409 }
        ),
    },
    'account',
    'token'
  );
  await expect(
    refusing.pointDomains('app-production', domains)
  ).rejects.toThrow('HTTP 409; 100117: hostname in use');
}

async function movesDomainsAndDeletesScripts(): Promise<void> {
  const requests: { url: string; method: string; body: unknown }[] = [];
  const state = new WorkerState(
    {
      fetch: async (input, init) => {
        requests.push({
          url: String(input),
          method: init?.method ?? 'GET',
          body:
            typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
        });
        return reply(null);
      },
    },
    'account',
    'token'
  );
  const domains = [
    { hostname: 'app.example.test', service: 'app-prod', zone_id: 'zone' },
  ];
  await state.checkDomains('app-prod', domains);
  await state.pointDomains('app-production', domains);
  await state.deleteScript('app-prod');
  expect(requests).toEqual([
    {
      url: 'https://api.cloudflare.com/client/v4/accounts/account/workers/scripts/app-prod/domains/changeset?replace_state=true',
      method: 'POST',
      body: [{ hostname: 'app.example.test', zone_id: 'zone' }],
    },
    {
      url: 'https://api.cloudflare.com/client/v4/accounts/account/workers/scripts/app-production/domains/records',
      method: 'PUT',
      body: {
        override_scope: true,
        override_existing_origin: true,
        override_existing_dns_record: true,
        origins: [{ hostname: 'app.example.test', zone_id: 'zone' }],
      },
    },
    {
      url: 'https://api.cloudflare.com/client/v4/accounts/account/workers/scripts/app-prod?force=true',
      method: 'DELETE',
      body: undefined,
    },
  ]);
  for (const response of [
    Response.json({ success: false, errors: [] }, { status: 403 }),
    Response.json({ success: false, errors: [] }),
    new Response('unavailable', { status: 503 }),
  ]) {
    const failing = new WorkerState(
      { fetch: async () => response.clone() },
      'account',
      'token'
    );
    await expect(failing.deleteScript('app-prod')).rejects.toThrow(
      'Cloudflare DELETE'
    );
  }
}

describe('Cloudflare Worker inventory', () => {
  test(
    'moves custom domains and deletes a script, failing on any refusal',
    movesDomainsAndDeletesScripts
  );
  test(
    "a refused domain move names Cloudflare's reason",
    domainRefusalsCarryCloudflareReason
  );
  test(
    'only an explicit missing-script response confirms Worker absence',
    onlyExplicitMissingScriptConfirmsAbsence
  );
  test(
    'reads every namespace page through the injected HTTP port',
    readsEveryNamespacePage
  );
  test(
    'reads domains and the exact bound room namespace',
    readsDomainsAndBoundNamespace
  );
  test(
    'failed, malformed or incomplete inventory never looks like an empty account',
    failedInventoryNeverLooksEmpty
  );
});
