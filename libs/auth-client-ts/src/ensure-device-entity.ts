import { ensureDeviceMutation } from '@libs/auth-shared-ts/ensure-device-mutation';
import { wallWebUserAgent } from '@pkgs/device-client-ts/wall-web-device';
import type { MutationClient } from '@pkgs/sync-engine-client-ts/create-mutation-client';

export type DeviceSnapshot = {
  readonly platform: string | null;
  readonly os_name: string | null;
  readonly os_version: string | null;
  readonly device_model_name: string | null;
  readonly device_brand: string | null;
  readonly device_name: string | null;
  readonly app_version: string | null;
  readonly app_build_number: string | null;
  readonly user_agent: string | null;
};

export function collectDeviceSnapshot(): DeviceSnapshot {
  return {
    platform: 'web',
    os_name: null,
    os_version: null,
    device_model_name: null,
    device_brand: null,
    device_name: null,
    app_version: null,
    app_build_number: null,
    user_agent: wallWebUserAgent(),
  };
}

export class EnsureDeviceEntity {
  constructor(private readonly mutationClient: MutationClient) {}

  async run(): Promise<void> {
    const snapshot = collectDeviceSnapshot();
    const result = await this.mutationClient.mutate(
      ensureDeviceMutation,
      snapshot
    );
    if (!result.ok) throw new Error(result.failures[0]?.message);
  }
}
