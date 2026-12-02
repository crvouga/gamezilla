import { useConfigService } from '@libs/auth-client-ts/config-service-context';
import { useClientRequestAuth } from '@libs/auth-client-ts/use-client-request-auth';
import { clientAuthHeaders } from '@libs/auth-shared-ts/client-request-auth';
import { useHttpClient } from '@pkgs/http-client-client-ts/solid';
import { jsonField } from './json-field';

export function useConfirmCheckout(): (sessionId: string) => Promise<boolean> {
  const config = useConfigService();
  const auth = useClientRequestAuth();
  const { fetch: fetchFn } = useHttpClient();
  return async (sessionId: string): Promise<boolean> => {
    const base = config.getApiUrl().replace(/\/$/, '');
    const res = await fetchFn(`${base}/api/billing/checkout/return`, {
      method: 'POST',
      headers: clientAuthHeaders(auth, { requireAccountIdForBearer: true }),
      body: JSON.stringify({ sessionId }),
    });
    if (!res.ok) return false;
    const body: unknown = await res.json();
    return jsonField(body, 'confirmed') === true;
  };
}
