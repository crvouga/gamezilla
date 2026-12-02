import { useConfigService } from '@libs/auth-client-ts/config-service-context';
import { useClientRequestAuth } from '@libs/auth-client-ts/use-client-request-auth';
import { clientAuthHeaders } from '@libs/auth-shared-ts/client-request-auth';
import {
  CATALOGUE_SOURCES_ROUTE,
  type SavedCatalogueSource,
  savedCatalogueSourceSchema,
} from '@libs/game-puzzle-catalogue-shared-ts/catalogue-load';
import { useHttpClient } from '@pkgs/http-client-client-ts/solid';
import type { PuzzleCatalogueSource } from '@pkgs/turn-game-shared-ts/game-puzzles';
import { untrack } from 'solid-js';

export class CatalogueSourceRequestError extends Error {
  constructor(
    readonly status: number,
    detail: string,
    name: string
  ) {
    super(`${name} request failed (${String(status)}). ${detail}`);
  }
}

const SOURCES_PATH = `/api${CATALOGUE_SOURCES_ROUTE}`;

function sourceField(value: unknown): unknown {
  return typeof value === 'object' && value !== null && 'source' in value
    ? value.source
    : undefined;
}

export function useCatalogueSourceApi(
  source: Pick<PuzzleCatalogueSource, 'key' | 'name'>
) {
  const config = useConfigService();
  const auth = useClientRequestAuth();
  const http = useHttpClient();
  const request = async (suffix: string, init: RequestInit) => {
    const credentials = untrack(() =>
      clientAuthHeaders(auth, { requireAccountIdForBearer: true })
    );
    const response = await http.fetch(
      `${config.getApiUrl().replace(/\/$/, '')}${SOURCES_PATH}/${source.key}${suffix}`,
      { ...init, headers: { ...credentials, ...init.headers } }
    );
    if (!response.ok) {
      const detail = await response.text();
      throw new CatalogueSourceRequestError(
        response.status,
        detail,
        source.name
      );
    }
    return response;
  };
  const readSource = async (
    response: Response
  ): Promise<SavedCatalogueSource | null> => {
    const source = sourceField(await response.json());
    return source === null ? null : savedCatalogueSourceSchema.parse(source);
  };
  return {
    read: async (signal: AbortSignal) =>
      readSource(await request('', { method: 'GET', signal })),
    save: async (saved: SavedCatalogueSource, signal: AbortSignal) =>
      readSource(
        await request('', {
          method: 'POST',
          signal,
          body: JSON.stringify(saved),
          headers: { 'content-type': 'application/json' },
        })
      ),
    upload: async (
      id: string,
      part: number,
      csv: string,
      signal: AbortSignal
    ) => {
      const response = await request(`/${id}/${String(part)}`, {
        method: 'PUT',
        signal,
        body: csv,
        headers: { 'content-type': 'text/csv' },
      });
      await response.body?.cancel();
    },
  };
}
