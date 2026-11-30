import type { ConfigService } from '@libs/auth-shared-ts/config-service-types';

import { getServerBaseUrl } from './api-servers';

export type CreateConfigServiceArgs = {
  readonly apiUrl?: string;
};

export function createConfigService(
  args: CreateConfigServiceArgs = {}
): ConfigService {
  const apiUrl = args.apiUrl;
  return {
    getApiUrl(): string {
      return apiUrl ?? getServerBaseUrl();
    },
  };
}
