// @io-wall-ok environment
import {
  LOCAL_SECRETS_ENV,
  type SecretsEnv,
  secretsEnv,
} from '@libs/infra-shared-ts/envs';

export type SecretInput = {
  readonly env: SecretsEnv;
  readonly secretValue: string;
  readonly secrets: ReadonlyMap<string, string>;
};

export type SecretConfig = {
  readonly name: string;
  readonly hint: string;
  readonly optional?: boolean;
  readonly pushToApiWorker?: boolean;
  readonly managedBy?: 'tofu';
  validate(input: SecretInput): Promise<void>;
};

export class Secret {
  readonly name: string;
  readonly hint: string;
  readonly optional: boolean;
  readonly pushToApiWorker: boolean;
  readonly managedBy: 'tofu' | null;
  readonly validate: (input: SecretInput) => Promise<void>;

  constructor(config: SecretConfig) {
    this.name = config.name;
    this.hint = config.hint;
    this.optional = config.optional === true;
    this.pushToApiWorker = config.pushToApiWorker === true;
    this.managedBy = config.managedBy ?? null;
    this.validate = config.validate.bind(config);
  }
}

export async function validateSecretOrError(
  secret: Secret,
  input: SecretInput
): Promise<string | null> {
  try {
    await secret.validate(input);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

export function requireNonEmpty(value: string, label?: string): void {
  if (value.trim().length === 0) {
    throw new Error(
      label !== undefined ? `${label} must be non-empty` : 'Must be non-empty'
    );
  }
}

export function requireHttpsUrl(value: string, label?: string): void {
  const v = value.trim();
  requireNonEmpty(v, label);
  let url: URL;
  try {
    url = new URL(v);
  } catch {
    throw new Error(
      label !== undefined
        ? `${label} must be a valid URL`
        : 'Must be a valid URL'
    );
  }
  if (url.protocol !== 'https:') {
    throw new Error(
      label !== undefined ? `${label} must use https://` : 'Must use https://'
    );
  }
}

export function activeSecretsEnv(): SecretsEnv {
  return secretsEnv((process.env['SECRETS_ENV'] ?? LOCAL_SECRETS_ENV).trim());
}
