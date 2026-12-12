import { useConfigService } from '@libs/auth-client-ts/config-service-context';
import { useMyDeviceId } from '@libs/auth-client-ts/use-current-user';
import {
  useFreshAuthToken,
  useGetFreshAuthToken,
} from '@libs/auth-client-ts/use-fresh-auth-token';
import { SPACE_ROOM_MODULE_NAME } from '@libs/spaces-shared-ts/space-room-topic';
import {
  apiUrlToRoomAdmissionUrl,
  requestRoomTicket,
} from '@libs/spaces-shared-ts/space-room-url';
import { useHttpClient } from '@pkgs/http-client-client-ts/solid';
import { type Accessor, untrack } from 'solid-js';

export type SpaceRoomAdmission =
  | { readonly verdict: 'admitted' }
  | { readonly verdict: 'refused'; readonly reason: string }
  | { readonly verdict: 'unknown'; readonly reason: string };

function errorTextOf(body: unknown): string {
  if (typeof body !== 'object' || body === null || !('error' in body))
    return 'refused';
  return typeof body.error === 'string' ? body.error : 'refused';
}

async function refusalReason(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    return errorTextOf(body);
  } catch {
    return 'refused';
  }
}

export async function readSpaceRoomAdmission(
  response: Response
): Promise<SpaceRoomAdmission> {
  if (response.ok) return { verdict: 'admitted' };
  if (response.status === 403)
    return { verdict: 'refused', reason: await refusalReason(response) };
  return { verdict: 'unknown', reason: `status ${response.status}` };
}

export function useSpaceRoomAdmission(
  spaceId: Accessor<string>
): () => Promise<SpaceRoomAdmission> {
  const http = useHttpClient();
  const configService = useConfigService();
  const deviceId = useMyDeviceId();
  const ambientToken = useFreshAuthToken();
  const getFreshToken = useGetFreshAuthToken();
  return async () => {
    try {
      const token =
        (await getFreshToken().catch(() => null)) ?? untrack(ambientToken);
      const apiUrl = configService.getApiUrl();
      const topic = `space:${untrack(spaceId)}`;
      const installId = untrack(deviceId);
      const roomTicket = await requestRoomTicket(
        (url, init) => http.fetch(url, init),
        { apiUrl, topic, installId, sessionToken: token }
      );
      const response = await http.fetch(
        apiUrlToRoomAdmissionUrl({
          apiUrl,
          topic,
          module: SPACE_ROOM_MODULE_NAME,
          roomTicket,
          installId,
          clientId: null,
        })
      );
      return await readSpaceRoomAdmission(response);
    } catch (cause) {
      return {
        verdict: 'unknown',
        reason: cause instanceof Error ? cause.message : String(cause),
      };
    }
  };
}
