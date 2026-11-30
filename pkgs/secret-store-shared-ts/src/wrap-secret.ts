import { SecretString } from '@pkgs/secret-string-shared-ts/secret-string';

export function wrapSecret(name: string, value: string): SecretString {
  return new SecretString(name, value);
}

export function wrapSecretOptional(
  name: string,
  value: string | null
): SecretString | null {
  return value === null ? null : new SecretString(name, value);
}
