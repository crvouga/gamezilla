import type { SecretString } from '@pkgs/secret-string-shared-ts/secret-string';

export type SecretStoreGetInit = {
  signal?: AbortSignal;
  force?: boolean;
};

export type SecretStoreSetInit = {
  signal?: AbortSignal;
};

export interface SecretStore {
  getRequired(name: string, init?: SecretStoreGetInit): Promise<SecretString>;

  getOptional(
    name: string,
    init?: SecretStoreGetInit
  ): Promise<SecretString | null>;

  getRequiredMany(
    names: readonly string[],
    init?: SecretStoreGetInit
  ): Promise<Record<string, SecretString>>;

  getOptionalMany(
    names: readonly string[],
    init?: SecretStoreGetInit
  ): Promise<Record<string, SecretString | null>>;

  setSecret(
    name: string,
    value: string,
    init?: SecretStoreSetInit
  ): Promise<void>;
}
