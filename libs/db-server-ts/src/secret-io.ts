// @io-wall-ok environment
export async function fetchSecret(name: string): Promise<string> {
  const value = process.env[name];
  if (typeof value === 'string' && value.trim().length > 0) return value;
  throw new Error(
    `Secret ${name} is not set in the environment. Inject it via GitHub Actions Secrets/Variables or export it locally.`
  );
}

export async function fetchSecretFrom(
  _env: string,
  name: string
): Promise<string> {
  return fetchSecret(name);
}
