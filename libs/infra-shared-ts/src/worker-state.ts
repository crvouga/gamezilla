import type { HttpClient } from '@pkgs/http-client-shared-ts/types';
import { z } from 'zod';
import type { WorkerDomain, WorkerNamespace } from './worker-lifecycle';

const namespaceSchema = z.object({
  id: z.string(),
  script: z.string(),
  class: z.string(),
});
const domainSchema = z.object({
  hostname: z.string(),
  service: z.string(),
  zone_id: z.string(),
});
const bindingSchema = z.object({
  name: z.string(),
  type: z.string(),
  namespace_id: z.string().optional(),
});
const writeEnvelopeSchema = z.object({
  success: z.boolean(),
  errors: z
    .array(z.object({ code: z.number(), message: z.string() }))
    .nullish(),
});
const NAMESPACE_PAGE_SIZE = 100;
const MAX_NAMESPACE_PAGES = 1000;
const MISSING_WORKER = Symbol('missing-worker');
const missingWorkerSchema = z.object({
  success: z.literal(false),
  errors: z.array(z.object({ code: z.number() })),
});

export class WorkerState {
  constructor(
    private readonly http: HttpClient,
    private readonly accountId: string,
    private readonly token: string
  ) {}

  private async read(path: string, allowMissing = false): Promise<unknown> {
    const response = await this.http.fetch(
      `https://api.cloudflare.com/client/v4/accounts/${this.accountId}/${path}`,
      { headers: { Authorization: `Bearer ${this.token}` } }
    );
    if (allowMissing && response.status === 404) {
      const error = missingWorkerSchema.safeParse(await response.json());
      if (
        error.success &&
        error.data.errors.some((item) => item.code === 10007)
      )
        return MISSING_WORKER;
    }
    if (!response.ok)
      throw new Error(`Cloudflare inventory ${path}: HTTP ${response.status}`);
    const envelope = z
      .object({ success: z.literal(true), result: z.unknown() })
      .parse(await response.json());
    return envelope.result;
  }

  private async write(
    method: 'PUT' | 'DELETE',
    path: string,
    body?: unknown
  ): Promise<void> {
    const response = await this.http.fetch(
      `https://api.cloudflare.com/client/v4/accounts/${this.accountId}/${path}`,
      {
        method,
        headers: {
          Authorization: `Bearer ${this.token}`,
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }
    );
    const envelope = writeEnvelopeSchema.safeParse(
      await response.json().catch(() => null)
    );
    if (!response.ok || !envelope.success || !envelope.data.success) {
      const errors = envelope.success
        ? (envelope.data.errors ?? [])
            .map((error) => `${String(error.code)} ${error.message}`)
            .join('; ')
        : '';
      throw new Error(
        `Cloudflare ${method} ${path}: HTTP ${String(response.status)}${errors.length > 0 ? ` (${errors})` : ''}`
      );
    }
  }

  async attachDomain(domain: WorkerDomain): Promise<void> {
    await this.write(
      'PUT',
      `workers/scripts/${domain.service}/domains/records`,
      {
        override_scope: false,
        override_existing_origin: true,
        override_existing_dns_record: false,
        origins: [{ hostname: domain.hostname, zone_id: domain.zone_id }],
      }
    );
  }

  async deleteScript(script: string): Promise<void> {
    await this.write('DELETE', `workers/scripts/${script}?force=true`);
  }

  async namespaces(): Promise<readonly WorkerNamespace[]> {
    const namespaces: WorkerNamespace[] = [];
    for (let page = 1; page <= MAX_NAMESPACE_PAGES; page += 1) {
      const result = z
        .array(namespaceSchema)
        .parse(
          await this.read(
            `workers/durable_objects/namespaces?page=${String(page)}&per_page=${String(NAMESPACE_PAGE_SIZE)}`
          )
        );
      namespaces.push(...result);
      if (result.length < NAMESPACE_PAGE_SIZE) return namespaces;
    }
    throw new Error(
      `Cloudflare Durable Object namespaces exceed ${String(MAX_NAMESPACE_PAGES)} pages of ${String(NAMESPACE_PAGE_SIZE)}`
    );
  }

  async domains(): Promise<readonly WorkerDomain[]> {
    return z.array(domainSchema).parse(await this.read('workers/domains'));
  }

  async scriptExists(script: string): Promise<boolean> {
    const settings = await this.read(
      `workers/scripts/${script}/settings`,
      true
    );
    if (settings === MISSING_WORKER) return false;
    z.object({ bindings: z.array(bindingSchema) }).parse(settings);
    return true;
  }

  async roomNamespaceId(script: string): Promise<string> {
    const settings = z
      .object({ bindings: z.array(bindingSchema) })
      .parse(await this.read(`workers/scripts/${script}/settings`));
    const room = settings.bindings.find(
      (binding) =>
        binding.type === 'durable_object_namespace' && binding.name === 'ROOM'
    );
    if (room?.namespace_id === undefined)
      throw new Error('Application ROOM binding is missing');
    return room.namespace_id;
  }
}
