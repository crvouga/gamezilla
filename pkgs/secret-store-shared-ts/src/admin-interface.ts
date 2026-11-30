export interface SecretAdminStore {
  fetchSecret(name: string, envOverride?: string): Promise<string>;

  secretExists(name: string, envOverride?: string): Promise<boolean>;

  setSecret(name: string, value: string, envOverride?: string): Promise<void>;

  deleteSecret(name: string, envOverride?: string): Promise<void>;

  exportSecrets(envOverride?: string): Promise<ReadonlyMap<string, string>>;

  exportOwnSecrets(envOverride?: string): Promise<ReadonlyMap<string, string>>;

  listSecretNames(envOverride?: string): Promise<readonly string[]>;
}
