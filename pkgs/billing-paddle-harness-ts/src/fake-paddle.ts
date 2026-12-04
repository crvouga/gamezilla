import { signPaddlePayload } from '@pkgs/billing-paddle-shared-ts/signature';
import type {
  PaddleCustomer,
  PaddleNotificationSetting,
  PaddlePrice,
  PaddleProduct,
  PaddleSubscription,
} from '@pkgs/billing-paddle-shared-ts/wire';
import {
  PADDLE_CUSTOM_DATA,
  PADDLE_SIGNATURE_HEADER,
} from '@pkgs/billing-paddle-shared-ts/wire';
import {
  isCustomData,
  isJsonRecord,
  isString,
  type JsonRecord,
  priceFields,
  productFields,
} from './fake-paddle-bodies';

export type FakePaddleSubscription = {
  readonly id: string;
  readonly customerId: string;
  readonly status: string;
  readonly periodEndMs: number | null;
  readonly scheduledChange: 'cancel' | 'pause' | null;
  readonly canceledAtMs: number | null;
  readonly pausedAtMs: number | null;
  readonly catalogPriceId: string | null;
  readonly accountId?: string;
};

export type FakePaddleTransaction = {
  readonly id: string;
  readonly customerId: string | null;
  readonly priceId: string;
  readonly customData: Readonly<Record<string, unknown>> | null;
  readonly status: string;
};

export type FakePaddleFetch = (
  input: RequestInfo | URL,
  init?: RequestInit
) => Promise<Response>;

type Json = JsonRecord;

const PAGE_DEFAULT = 50;

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

function error(status: number, code: string, detail: string): Response {
  return Response.json(
    {
      error: { type: 'request_error', code, detail },
      meta: { request_id: 'req_fake' },
    },
    { status }
  );
}

function ok(data: unknown, status = 200): Response {
  return Response.json({ data, meta: { request_id: 'req_fake' } }, { status });
}

function firstPriceId(body: Json): string {
  const items = body['items'];
  const first: unknown = Array.isArray(items) ? items[0] : undefined;
  const priceId = isJsonRecord(first) ? first['price_id'] : undefined;
  return isString(priceId) ? priceId : '';
}

export class FakePaddle {
  readonly customers = new Map<string, PaddleCustomer>();
  readonly transactions: FakePaddleTransaction[] = [];
  readonly portals: string[] = [];
  readonly products = new Map<string, PaddleProduct>();
  readonly prices = new Map<string, PaddlePrice>();
  readonly notificationSettings = new Map<string, PaddleNotificationSetting>();
  private readonly subscriptions = new Map<string, FakePaddleSubscription>();
  private seq = 0;
  down = false;

  constructor(
    readonly origin = 'http://paddle.fake:12112',
    readonly apiKey = 'pdl_sdbx_apikey_fake',
    readonly webhookSecret = 'pdl_ntfset_fake'
  ) {}

  private nextId(prefix: string): string {
    this.seq += 1;
    return `${prefix}_${String(this.seq).padStart(26, '0')}`;
  }

  setSubscription(subscription: FakePaddleSubscription): void {
    this.subscriptions.set(subscription.id, subscription);
  }

  subscription(id: string): FakePaddleSubscription | undefined {
    return this.subscriptions.get(id);
  }

  seedPrice(catalogPriceId: string): PaddlePrice {
    const price: PaddlePrice = {
      id: this.nextId('pri'),
      product_id: 'pro_seeded',
      description: catalogPriceId,
      name: catalogPriceId,
      status: 'active',
      billing_cycle: { interval: 'month', frequency: 1 },
      trial_period: null,
      unit_price: { amount: '700', currency_code: 'USD' },
      unit_price_overrides: [],
      custom_data: { [PADDLE_CUSTOM_DATA.catalogPriceId]: catalogPriceId },
    };
    this.prices.set(price.id, price);
    return price;
  }

  private priceByLookupKey(catalogPriceId: string | null): PaddlePrice {
    const found = [...this.prices.values()].find(
      (p) =>
        p.custom_data?.[PADDLE_CUSTOM_DATA.catalogPriceId] === catalogPriceId
    );
    return (
      found ?? {
        id: 'pri_foreign',
        product_id: 'pro_foreign',
        description: 'foreign',
        name: null,
        status: 'active',
        billing_cycle: { interval: 'month', frequency: 1 },
        trial_period: null,
        unit_price: { amount: '100', currency_code: 'USD' },
        unit_price_overrides: [],
        custom_data:
          catalogPriceId === null
            ? null
            : { [PADDLE_CUSTOM_DATA.catalogPriceId]: catalogPriceId },
      }
    );
  }

  private subscriptionJson(s: FakePaddleSubscription): PaddleSubscription {
    return {
      id: s.id,
      status: s.status,
      customer_id: s.customerId,
      custom_data:
        s.accountId === undefined
          ? null
          : { [PADDLE_CUSTOM_DATA.accountId]: s.accountId },
      current_billing_period:
        s.periodEndMs === null
          ? null
          : {
              starts_at: iso(s.periodEndMs - 86_400_000),
              ends_at: iso(s.periodEndMs),
            },
      scheduled_change:
        s.scheduledChange === null || s.periodEndMs === null
          ? null
          : {
              action: s.scheduledChange,
              effective_at: iso(s.periodEndMs),
              resume_at: null,
            },
      canceled_at: s.canceledAtMs === null ? null : iso(s.canceledAtMs),
      paused_at: s.pausedAtMs === null ? null : iso(s.pausedAtMs),
      items: [
        { status: 'active', price: this.priceByLookupKey(s.catalogPriceId) },
      ],
    };
  }

  private page<T>(url: URL, listed: readonly T[], idOf: (t: T) => string) {
    const perPage = Number(url.searchParams.get('per_page') ?? PAGE_DEFAULT);
    const after = url.searchParams.get('after');
    const byId = url.searchParams.get('order_by') === 'id[ASC]';
    const all = byId
      ? [...listed].sort((a, b) => (idOf(a) < idOf(b) ? -1 : 1))
      : listed;
    const start =
      after === null
        ? 0
        : byId
          ? all.filter((item) => idOf(item) <= after).length
          : all.findIndex((item) => idOf(item) === after) + 1;
    const data = all.slice(start, start + perPage);
    const hasMore = start + perPage < all.length;
    const last = data[data.length - 1];
    const next = new URL(url.toString());
    if (last !== undefined) next.searchParams.set('after', idOf(last));
    return Response.json({
      data,
      meta: {
        request_id: 'req_fake',
        pagination: {
          per_page: perPage,
          has_more: hasMore,
          estimated_total: all.length,
          next: `https://api.paddle.com${next.pathname}${next.search}`,
        },
      },
    });
  }

  private createCustomer(body: Json): Response {
    const email = typeof body['email'] === 'string' ? body['email'] : '';
    if (email.length === 0) {
      return error(400, 'invalid_field', 'email is required');
    }
    const existing = [...this.customers.values()].find(
      (c) => c.email === email
    );
    if (existing !== undefined) {
      return error(
        409,
        'customer_already_exists',
        `customer email conflicts with customer of id ${existing.id}`
      );
    }
    const customData = body['custom_data'];
    const customer: PaddleCustomer = {
      id: this.nextId('ctm'),
      email,
      custom_data: isCustomData(customData) ? customData : null,
    };
    this.customers.set(customer.id, customer);
    return ok(customer, 201);
  }

  private createTransaction(body: Json): Response {
    const priceId = firstPriceId(body);
    if (!this.prices.has(priceId)) {
      return error(400, 'invalid_field', `price ${priceId} not found`);
    }
    const customerId =
      typeof body['customer_id'] === 'string' ? body['customer_id'] : null;
    if (customerId !== null && !this.customers.has(customerId)) {
      return error(404, 'not_found', `Entity ${customerId} not found`);
    }
    const id = this.nextId('txn');
    const customData = body['custom_data'];
    this.transactions.push({
      id,
      customerId,
      priceId,
      customData: isJsonRecord(customData) ? customData : null,
      status: 'ready',
    });
    return ok(this.transactionJson(id), 201);
  }

  private updateTransaction(id: string, body: Json): Response {
    const index = this.transactions.findIndex((t) => t.id === id);
    const found = this.transactions[index];
    if (found === undefined)
      return error(404, 'not_found', `Entity ${id} not found`);
    if (body['status'] !== 'canceled' || found.status !== 'ready')
      return error(400, 'transaction_immutable', `${id} cannot change`);
    this.transactions[index] = { ...found, status: 'canceled' };
    return ok(this.transactionJson(id));
  }

  private transactionJson(id: string) {
    return {
      id,
      checkout: { url: `https://pay.example.test/checkout?_ptxn=${id}` },
    };
  }

  private listFilter(url: URL) {
    const customerId = url.searchParams.get('customer_id');
    const statuses = url.searchParams.get('status')?.split(',') ?? null;
    return (item: { readonly customerId: string | null; status: string }) =>
      (customerId === null || item.customerId === customerId) &&
      (statuses === null || statuses.includes(item.status));
  }

  private lists(method: string, url: URL): Response | null {
    if (method !== 'GET') return null;
    if (url.pathname === '/transactions') return this.listTransactions(url);
    if (url.pathname === '/subscriptions') return this.listSubscriptions(url);
    return null;
  }

  private listTransactions(url: URL): Response {
    const keep = this.listFilter(url);
    const all = this.transactions
      .filter(keep)
      .map((transaction) => this.transactionJson(transaction.id));
    return this.page(url, all, (transaction) => transaction.id);
  }

  private listSubscriptions(url: URL): Response {
    const keep = this.listFilter(url);
    const all = [...this.subscriptions.values()]
      .filter(keep)
      .map((subscription) => this.subscriptionJson(subscription));
    return this.page(url, all, (subscription) => subscription.id);
  }

  private upsert<T extends { readonly id: string }>(
    store: Map<string, T>,
    id: string | null,
    body: Json,
    create: (id: string) => T
  ): Response {
    if (id === null) {
      const created = create(this.nextId(''));
      store.set(created.id, created);
      return ok(created, 201);
    }
    const live = store.get(id);
    if (live === undefined)
      return error(404, 'not_found', `Entity ${id} not found`);
    const updated = { ...live, ...body };
    store.set(id, updated);
    return ok(updated);
  }

  private catalog(method: string, url: URL, body: Json): Response | null {
    const [, collection, id] = url.pathname.split('/');
    const recordId = id ?? null;
    if (collection === 'products') {
      return this.productCatalog(method, url, recordId, body);
    }
    if (collection === 'prices') {
      return this.priceCatalog(method, url, recordId, body);
    }
    if (collection === 'notification-settings') {
      return this.notificationCatalog(method, recordId, body);
    }
    return null;
  }

  private productCatalog(
    method: string,
    url: URL,
    id: string | null,
    body: Json
  ): Response {
    if (method === 'GET') {
      const status = url.searchParams.get('status');
      const all = [...this.products.values()].filter(
        (p) => status === null || p.status === status
      );
      return this.page(url, all, (p) => p.id);
    }
    return this.upsert(this.products, id, body, (seq) => ({
      status: 'active',
      description: null,
      custom_data: null,
      tax_category: 'standard',
      name: '',
      ...productFields(body),
      id: `pro${seq}`,
    }));
  }

  private priceCatalog(
    method: string,
    url: URL,
    id: string | null,
    body: Json
  ): Response {
    if (method === 'GET') {
      const status = url.searchParams.get('status');
      const productId = url.searchParams.get('product_id');
      const all = [...this.prices.values()].filter(
        (p) =>
          (status === null || p.status === status) &&
          (productId === null || p.product_id === productId)
      );
      return this.page(url, all, (p) => p.id);
    }
    return this.upsert(this.prices, id, body, (seq) => ({
      status: 'active',
      name: null,
      trial_period: null,
      billing_cycle: null,
      unit_price_overrides: [],
      custom_data: null,
      description: '',
      product_id: '',
      unit_price: { amount: '0', currency_code: 'USD' },
      ...priceFields(body),
      id: `pri${seq}`,
    }));
  }

  private notificationCatalog(
    method: string,
    id: string | null,
    body: Json
  ): Response {
    if (method === 'GET') return ok([...this.notificationSettings.values()]);
    return this.upsert(this.notificationSettings, id, body, (seq) => ({
      active: true,
      type: 'url' as const,
      description: '',
      destination: '',
      subscribed_events: [],
      ...body,
      id: `ntfset${seq}`,
      endpoint_secret_key: `pdl_ntfset${seq}_secret`,
    }));
  }

  private route(method: string, url: URL, body: Json): Response {
    return (
      this.customerRoute(method, url, body) ??
      this.transactionRoute(method, url, body) ??
      this.portalRoute(method, url) ??
      this.subscriptionRoute(method, url) ??
      this.lists(method, url) ??
      this.catalog(method, url, body) ??
      error(404, 'not_found', url.pathname)
    );
  }

  private customerRoute(method: string, url: URL, body: Json): Response | null {
    if (url.pathname !== '/customers') return null;
    if (method === 'POST') return this.createCustomer(body);
    if (method === 'GET') return this.findCustomers(url);
    return null;
  }

  private findCustomers(url: URL): Response {
    const email = url.searchParams.get('email');
    return ok(
      [...this.customers.values()].filter(
        (c) => email === null || c.email === email
      )
    );
  }

  private transactionRoute(
    method: string,
    url: URL,
    body: Json
  ): Response | null {
    if (method === 'POST' && url.pathname === '/transactions') {
      return this.createTransaction(body);
    }
    const match = /^\/transactions\/([^/]+)$/.exec(url.pathname);
    if (method !== 'PATCH' || match === null) return null;
    return this.updateTransaction(decodeURIComponent(match[1] ?? ''), body);
  }

  private portalRoute(method: string, url: URL): Response | null {
    const match = /^\/customers\/([^/]+)\/portal-sessions$/.exec(url.pathname);
    if (method !== 'POST' || match === null) return null;
    return this.openPortal(decodeURIComponent(match[1] ?? ''));
  }

  private openPortal(customerId: string): Response {
    if (!this.customers.has(customerId)) {
      return error(404, 'not_found', `Entity ${customerId} not found`);
    }
    this.portals.push(customerId);
    const id = this.nextId('cpls');
    return ok(
      {
        id,
        urls: {
          general: {
            overview: `https://customer-portal.paddle.test/${id}?token=fake`,
          },
        },
      },
      201
    );
  }

  private subscriptionRoute(method: string, url: URL): Response | null {
    const match = /^\/subscriptions\/([^/]+)$/.exec(url.pathname);
    if (method !== 'GET' || match === null) return null;
    return this.subscriptionResponse(decodeURIComponent(match[1] ?? ''));
  }

  private subscriptionResponse(id: string): Response {
    const found = this.subscriptions.get(id);
    return found === undefined
      ? error(404, 'not_found', 'Entity not found')
      : ok(this.subscriptionJson(found));
  }

  readonly fetch: FakePaddleFetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (this.down) {
      return error(500, 'internal_error', 'Paddle unavailable');
    }
    const headers = new Headers(init?.headers);
    if (headers.get('authorization') !== `Bearer ${this.apiKey}`) {
      return error(403, 'forbidden', 'invalid API key');
    }
    const raw = typeof init?.body === 'string' ? init.body : '';
    const parsed: unknown = raw.length > 0 ? JSON.parse(raw) : {};
    const body: Json = isJsonRecord(parsed) ? parsed : {};
    return this.route(init?.method ?? 'GET', url, body);
  };

  webhook(args: {
    readonly eventType: string;
    readonly subscriptionId: string;
    readonly timestampS: number;
    readonly secret?: string;
    readonly tamper?: boolean;
  }): { readonly headers: Headers; readonly rawBody: string } {
    const current = this.subscriptions.get(args.subscriptionId);
    const rawBody = JSON.stringify({
      event_id: this.nextId('evt'),
      event_type: args.eventType,
      occurred_at: iso(args.timestampS * 1000),
      notification_id: this.nextId('ntf'),
      data:
        current === undefined
          ? { id: args.subscriptionId }
          : this.subscriptionJson(current),
    });
    const header = signPaddlePayload({
      secret: args.secret ?? this.webhookSecret,
      payload: args.tamper === true ? `${rawBody} ` : rawBody,
      timestampS: args.timestampS,
    });
    return {
      headers: new Headers({ [PADDLE_SIGNATURE_HEADER]: header }),
      rawBody,
    };
  }
}
