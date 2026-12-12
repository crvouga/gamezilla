export type SpaceRoomWebSocketUrlArgs = {
  apiUrl: string;
  topic: string;
  module: string;
  roomTicket: string | null;
  installId: string | null;
  clientId: string | null;
};

export function apiUrlToRoomWebSocketUrl(
  args: SpaceRoomWebSocketUrlArgs
): string {
  const { apiUrl, topic, roomTicket, installId, clientId } = args;
  const base = apiUrl.replace(/\/$/, '');
  const wsBase = base.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:');
  const u = new URL(`${wsBase}/api/room`);
  u.searchParams.set('topic', topic);
  u.searchParams.set('module', args.module);
  if (roomTicket !== null && roomTicket.length > 0) {
    u.searchParams.set('ticket', roomTicket);
  }
  if (installId !== null && installId.length > 0) {
    u.searchParams.set('anonId', installId);
  }
  if (clientId !== null && clientId.length > 0) {
    u.searchParams.set('clientId', clientId);
  }
  return u.toString();
}

export type RoomTicketPost = (
  url: string,
  init: RequestInit
) => Promise<Response>;

export async function requestRoomTicket(
  post: RoomTicketPost,
  args: Pick<SpaceRoomWebSocketUrlArgs, 'apiUrl' | 'topic' | 'installId'> & {
    readonly sessionToken: string | null;
  }
): Promise<string | null> {
  const { apiUrl, topic, installId, sessionToken } = args;
  if (sessionToken === null || sessionToken.trim() === '') return null;
  const headers = new Headers({
    Authorization: `Bearer ${sessionToken}`,
    'Content-Type': 'application/json',
  });
  if (installId !== null) headers.set('x-anon-id', installId);
  const response = await post(`${apiUrl.replace(/\/$/, '')}/api/room-ticket`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ topic }),
    redirect: 'error',
  });
  if (!response.ok)
    throw new Error(
      `Room ticket request failed with status ${response.status}`
    );
  const body: unknown = await response.json();
  if (
    typeof body !== 'object' ||
    body === null ||
    !('ticket' in body) ||
    typeof body.ticket !== 'string' ||
    body.ticket.length === 0
  ) {
    throw new Error('Room ticket response is invalid');
  }
  return body.ticket;
}

export function apiUrlToRoomAdmissionUrl(
  args: SpaceRoomWebSocketUrlArgs
): string {
  const u = new URL(apiUrlToRoomWebSocketUrl(args));
  u.protocol = u.protocol === 'wss:' ? 'https:' : 'http:';
  return u.toString();
}
