import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { NotificationSource } from './authoritative-source';
import { isNotificationShapedPath } from './notification-paths';

export type NotificationReceipt = {
  readonly request: Request;
  readonly rawBody: string;
  readonly params: Readonly<Record<string, string>>;
};

export type NotificationReply = {
  readonly status: ContentfulStatusCode;
  readonly body: Readonly<Record<string, unknown>>;
};

export type NotificationReading<Hint> =
  | { readonly kind: 'hint'; readonly hint: Hint }
  | { readonly kind: 'reply'; readonly reply: NotificationReply };

export type Reconcile<Hint, Outcome> = (hint: Hint) => Promise<Outcome>;

export type NotificationObservation =
  | { readonly kind: 'replied'; readonly status: ContentfulStatusCode }
  | { readonly kind: 'failed' };

export type NotificationRoute<Hint, Outcome> = {
  readonly name: string;
  readonly source: NotificationSource;
  readonly read: (
    receipt: NotificationReceipt
  ) => Promise<NotificationReading<Hint>>;
  readonly reconcile: Reconcile<Hint, Outcome>;
  readonly reply: (outcome: Outcome) => NotificationReply;
  readonly observe?: (observation: NotificationObservation) => void;
};

export type RouteDeclaration =
  | {
      readonly kind: 'notification';
      readonly name: string;
      readonly source: NotificationSource;
      readonly reconcile: Reconcile<never, unknown>;
    }
  | { readonly kind: 'interactive-return'; readonly reason: string };

const ROUTE_DECLARATION = Symbol.for('notification-adapter.route-declaration');
const HONO_COMPOSED_HANDLER = '__COMPOSED_HANDLER';

export type RouteHandler = (c: Context) => Promise<Response>;

export type DeclaredHandler = RouteHandler & {
  readonly [ROUTE_DECLARATION]: RouteDeclaration;
};

function declared(
  handler: RouteHandler,
  declaration: RouteDeclaration
): DeclaredHandler {
  return Object.assign(handler, { [ROUTE_DECLARATION]: declaration });
}

async function replyTo<Hint, Outcome>(
  route: NotificationRoute<Hint, Outcome>,
  receipt: NotificationReceipt
): Promise<NotificationReply> {
  const reading = await route.read(receipt);
  if (reading.kind === 'reply') return reading.reply;
  return route.reply(await route.reconcile(reading.hint));
}

export function defineNotificationRoute<Hint, Outcome>(
  route: NotificationRoute<Hint, Outcome>
): DeclaredHandler {
  const handle = async (c: Context): Promise<Response> => {
    let reply: NotificationReply;
    try {
      reply = await replyTo(route, {
        request: c.req.raw,
        rawBody: await c.req.text(),
        params: c.req.param(),
      });
    } catch (error: unknown) {
      route.observe?.({ kind: 'failed' });
      throw error;
    }
    route.observe?.({ kind: 'replied', status: reply.status });
    return c.json(reply.body, reply.status);
  };
  return declared(handle, {
    kind: 'notification',
    name: route.name,
    source: route.source,
    reconcile: route.reconcile,
  });
}

export function defineInteractiveReturn(
  reason: string,
  handler: RouteHandler
): DeclaredHandler {
  return declared(handler, { kind: 'interactive-return', reason });
}

export type MountedRoute = {
  readonly method: string;
  readonly path: string;
  readonly handler: unknown;
};

export type DeclaredRoute = {
  readonly method: string;
  readonly path: string;
  readonly declaration: RouteDeclaration;
};

const DECLARATION_KINDS: readonly string[] = [
  'notification',
  'interactive-return',
];

// Hono wraps middleware-composed handlers, so a declaration can sit several
// wrappers deep; no mounted route nests anywhere near this many.
const MAX_COMPOSED_HANDLER_DEPTH = 64;

function isRouteDeclaration(value: unknown): value is RouteDeclaration {
  return (
    typeof value === 'object' &&
    value !== null &&
    'kind' in value &&
    typeof value.kind === 'string' &&
    DECLARATION_KINDS.includes(value.kind)
  );
}

function declarationCarriedBy(handler: unknown): RouteDeclaration | null {
  if (typeof handler !== 'function') return null;
  const declaration: unknown = Reflect.get(handler, ROUTE_DECLARATION);
  return isRouteDeclaration(declaration) ? declaration : null;
}

export function routeDeclarationOf(handler: unknown): RouteDeclaration | null {
  let current: unknown = handler;
  for (
    let depth = 0;
    depth < MAX_COMPOSED_HANDLER_DEPTH && typeof current === 'function';
    depth++
  ) {
    const declaration = declarationCarriedBy(current);
    if (declaration !== null) return declaration;
    current = Reflect.get(current, HONO_COMPOSED_HANDLER);
  }
  return null;
}

function sourceViolation(source: NotificationSource): string | null {
  if (source.kind === 'push-only') {
    return source.gap.trim() === ''
      ? 'declares a push-only source without naming the gap it leaves'
      : null;
  }
  if (typeof source.readAuthoritative !== 'function') {
    return 'declares an authoritative source without readAuthoritative';
  }
  if (source.discover !== undefined && typeof source.discover !== 'function') {
    return 'declares a discovery capability that is not a function';
  }
  return null;
}

function declarationViolation(declaration: RouteDeclaration): string | null {
  if (declaration.kind === 'interactive-return') {
    return declaration.reason.trim() === ''
      ? 'is an interactive return without a reason'
      : null;
  }
  if (typeof declaration.reconcile !== 'function') {
    return 'declares no reconcile entry point';
  }
  return sourceViolation(declaration.source);
}

export type NotificationRouteAudit = {
  readonly declared: readonly DeclaredRoute[];
  readonly violations: readonly string[];
};

function undeclaredNotificationShapedRoutes(
  routes: readonly MountedRoute[]
): readonly string[] {
  const declared = new Set<string>();
  const shaped = new Set<string>();
  for (const route of routes) {
    const where = `${route.method} ${route.path}`;
    if (routeDeclarationOf(route.handler) !== null) declared.add(where);
    else if (isNotificationShapedPath(route.path)) shaped.add(where);
  }
  return [...shaped].filter((where) => !declared.has(where));
}

export function auditNotificationRoutes(
  routes: readonly MountedRoute[]
): NotificationRouteAudit {
  const violations = undeclaredNotificationShapedRoutes(routes).map(
    (where) =>
      `${where} receives a provider notification but is not registered through defineNotificationRoute (or defineInteractiveReturn when a person's browser carries the result): a notification is a hint, and its handler may only call a declared reconcile entry point`
  );
  const declaredRoutes: DeclaredRoute[] = [];
  for (const route of routes) {
    const declaration = routeDeclarationOf(route.handler);
    if (declaration === null) continue;
    declaredRoutes.push({
      method: route.method,
      path: route.path,
      declaration,
    });
    const problem = declarationViolation(declaration);
    if (problem !== null)
      violations.push(`${route.method} ${route.path} ${problem}`);
  }
  return { declared: declaredRoutes, violations };
}
