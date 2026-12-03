import type {
  ClientConfigDbRow,
  ClientRuntimeConfig,
} from '@libs/app-config-shared-ts/parse-client-config';
import {
  DEFAULT_CLIENT_RUNTIME_CONFIG,
  parseClientConfigRows,
} from '@libs/app-config-shared-ts/parse-client-config';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { type Accessor, createMemo } from 'solid-js';
import { clientConfigRowsQuery } from './client-config-queries';

export function useClientConfig(): {
  readonly config: Accessor<ClientRuntimeConfig>;
  readonly rows: Accessor<readonly ClientConfigDbRow[]>;
  readonly isLoading: Accessor<boolean>;
} {
  const query = createQuery(clientConfigRowsQuery);
  const config = createMemo(() =>
    query.rows().length === 0
      ? DEFAULT_CLIENT_RUNTIME_CONFIG
      : parseClientConfigRows(query.rows())
  );
  return {
    config,
    rows: query.rows,
    isLoading: query.isLoading,
  };
}
