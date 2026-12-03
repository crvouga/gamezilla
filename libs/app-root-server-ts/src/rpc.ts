import { type ApplyGlobalResponse, hc } from 'hono/client';
import type { createServer } from './create-server';

export type WithGlobalApiErrors<TAppType> = ApplyGlobalResponse<
  TAppType,
  {
    401: { json: { error: string } };
    500: { json: { error: string } };
  }
>;

function createGenericServerRpcClient<TAppType>(serverUrl: string) {
  const base = serverUrl.replace(/\/+$/, '');
  return hc<WithGlobalApiErrors<TAppType>>(`${base}/`);
}

export type AppType = Awaited<ReturnType<typeof createServer>>;

export type AppTypeWithGlobalErrors = WithGlobalApiErrors<AppType>;

export function createServerRpcClient(serverUrl: string) {
  return createGenericServerRpcClient<AppType>(serverUrl);
}

export type ServerRpcClient = ReturnType<typeof createServerRpcClient>;
