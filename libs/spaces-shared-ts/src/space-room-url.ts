export type SpaceRoomWebSocketUrlArgs = {
  apiUrl: string;
  topic: string;
  module: string;
  sessionToken: string | null;
  installId: string | null;
  clientId: string | null;
};

export function apiUrlToRoomWebSocketUrl(
  args: SpaceRoomWebSocketUrlArgs
): string {
  const { apiUrl, topic, sessionToken, installId, clientId } = args;
  const base = apiUrl.replace(/\/$/, '');
  const wsBase = base.replace(/^http:/, 'ws:').replace(/^https:/, 'wss:');
  const u = new URL(`${wsBase}/api/room`);
  u.searchParams.set('topic', topic);
  u.searchParams.set('module', args.module);
  if (sessionToken !== null && sessionToken.length > 0) {
    u.searchParams.set('token', sessionToken);
    if (installId !== null && installId.length > 0) {
      u.searchParams.set('anonId', installId);
    }
  } else if (installId !== null && installId.length > 0) {
    u.searchParams.set('anonId', installId);
  }
  if (clientId !== null && clientId.length > 0) {
    u.searchParams.set('clientId', clientId);
  }
  return u.toString();
}

export function apiUrlToRoomAdmissionUrl(
  args: SpaceRoomWebSocketUrlArgs
): string {
  const u = new URL(apiUrlToRoomWebSocketUrl(args));
  u.protocol = u.protocol === 'wss:' ? 'https:' : 'http:';
  return u.toString();
}
