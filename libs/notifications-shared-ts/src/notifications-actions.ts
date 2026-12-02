import { parseJsonObject } from './payload-schema';

export type InboxApiFetch = (
  path: string,
  init?: RequestInit
) => Promise<Response>;

export type NotificationsClientDeps = {
  readonly apiBaseUrl: string;
  readonly fetchFn: InboxApiFetch;
};

export class InboxRefusal extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'InboxRefusal';
    this.status = status;
  }
}

function explainedRefusal(body: string): string {
  const refusal = parseJsonObject(body)['error'];
  return typeof refusal === 'string' ? refusal : '';
}

async function inboxApiJson(opts: {
  deps: NotificationsClientDeps;
  path: string;
  init?: RequestInit;
}): Promise<void> {
  const url = `${opts.deps.apiBaseUrl}/api/notifications${opts.path}`;
  const response = await opts.deps.fetchFn(url, {
    ...opts.init,
    headers: {
      'Content-Type': 'application/json',
      ...(opts.init?.headers ?? {}),
    },
  });
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    const explained = explainedRefusal(body);
    if (response.status < 500 && explained.length > 0) {
      throw new InboxRefusal(response.status, explained);
    }
    throw new Error(
      `Notifications API ${opts.path} failed: ${String(response.status)}${
        body.length > 0 ? ` ${body}` : ''
      }`
    );
  }
  await response.json();
}

export async function markInteractionReadRemote(
  deps: NotificationsClientDeps,
  interactionId: string
): Promise<void> {
  await inboxApiJson({
    deps,
    path: `/notifications/${encodeURIComponent(interactionId)}/read`,
    init: { method: 'POST' },
  });
}

export async function markAllInteractionsReadRemote(
  deps: NotificationsClientDeps
): Promise<void> {
  await inboxApiJson({
    deps,
    path: '/notifications/read-all',
    init: { method: 'POST' },
  });
}

export async function archiveInteractionRemote(
  deps: NotificationsClientDeps,
  interactionId: string
): Promise<void> {
  await inboxApiJson({
    deps,
    path: `/notifications/${encodeURIComponent(interactionId)}/archive`,
    init: { method: 'POST' },
  });
}

export async function dismissInteractionRemote(
  deps: NotificationsClientDeps,
  interactionId: string
): Promise<void> {
  await inboxApiJson({
    deps,
    path: `/notifications/${encodeURIComponent(interactionId)}/dismiss`,
    init: { method: 'POST' },
  });
}

export async function performNotificationActionRemote(
  deps: NotificationsClientDeps,
  interactionId: string,
  actionId: string
): Promise<void> {
  await inboxApiJson({
    deps,
    path: `/notifications/${encodeURIComponent(interactionId)}/actions/${encodeURIComponent(actionId)}`,
    init: { method: 'POST' },
  });
}

export async function backfillNotificationsRemote_REMOVED(
  deps: NotificationsClientDeps
): Promise<void> {
  await inboxApiJson({
    deps,
    path: '/backfill',
    init: { method: 'POST' },
  });
}
