/** Preserve a forty-second propagation grace; at most seventy seconds per host. */
export const SMOKE_ATTEMPTS = 6;
export const SMOKE_INTERVAL_MS = 8000;
export const SMOKE_PROBE_TIMEOUT_MS = 5000;

export type HealthPorts = {
  readonly probe: (url: string) => Promise<boolean>;
  readonly sleep: (ms: number) => Promise<void>;
};

async function healthy(ports: HealthPorts, url: string): Promise<boolean> {
  for (let attempt = 1; attempt <= SMOKE_ATTEMPTS; attempt += 1) {
    if (await ports.probe(url)) return true;
    if (attempt < SMOKE_ATTEMPTS) await ports.sleep(SMOKE_INTERVAL_MS);
  }
  return false;
}

/** Returns hosts that fail the same health verdict for release and recovery. */
export async function smokeCheck(
  ports: HealthPorts,
  urls: readonly string[]
): Promise<readonly string[]> {
  const results = await Promise.all(urls.map((url) => healthy(ports, url)));
  return urls.filter((_, index) => !results[index]);
}
