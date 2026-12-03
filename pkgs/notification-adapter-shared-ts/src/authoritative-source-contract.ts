import { expect, test } from 'bun:test';
import type { AuthoritativeSource } from './authoritative-source';

export type AuthoritativeSourceContractHarness<Key, Fact> = {
  readonly source: AuthoritativeSource<Key, Fact>;
  present(): Promise<Key>;
  absent(): Promise<Key>;
  setUnavailable(unavailable: boolean): void;
};

const DISCOVERY_PAGE_LIMIT = 1000;

async function discoverAll<Key>(
  discover: NonNullable<AuthoritativeSource<Key, unknown>['discover']>
): Promise<readonly Key[]> {
  const keys: Key[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < DISCOVERY_PAGE_LIMIT; page += 1) {
    const found = await discover(cursor);
    keys.push(...found.keys);
    if (found.next === null) return keys;
    expect(found.next).not.toBe(cursor);
    cursor = found.next;
  }
  throw new Error(
    `discovery did not finish within ${DISCOVERY_PAGE_LIMIT} pages`
  );
}

export type AuthoritativeSourceContractOptions = {
  readonly discovers: boolean;
};

function describeDiscovery<Key, Fact>(
  open: () => Promise<AuthoritativeSourceContractHarness<Key, Fact>>
): void {
  test('discovery pages to an end and finds every present fact once', async () => {
    const harness = await open();
    const { discover } = harness.source;
    if (discover === undefined) throw new Error('discovery is not offered');
    const key = await harness.present();
    const keys = (await discoverAll(discover)).map((found) =>
      JSON.stringify(found)
    );
    expect(keys).toContain(JSON.stringify(key));
    expect(new Set(keys).size).toBe(keys.length);
  });
}

export function describeAuthoritativeSourceContract<Key, Fact>(
  open: () => Promise<AuthoritativeSourceContractHarness<Key, Fact>>,
  options: AuthoritativeSourceContractOptions
): void {
  test(`discovery is ${options.discovers ? 'offered' : 'not offered'}`, async () => {
    const { source } = await open();
    expect(source.discover !== undefined).toBe(options.discovers);
  });
  if (options.discovers) describeDiscovery(open);

  test('the authority is named', async () => {
    const { source } = await open();
    expect(source.authority.trim().length).toBeGreaterThan(0);
  });

  test('a present fact reads back without any notification', async () => {
    const harness = await open();
    const key = await harness.present();
    expect(await harness.source.readAuthoritative(key)).not.toBeNull();
  });

  test('reading is repeatable and changes nothing', async () => {
    const harness = await open();
    const key = await harness.present();
    const first = await harness.source.readAuthoritative(key);
    expect(await harness.source.readAuthoritative(key)).toEqual(first);
  });

  test('an absent fact reads as null', async () => {
    const harness = await open();
    const key = await harness.absent();
    expect(await harness.source.readAuthoritative(key)).toBeNull();
  });

  test('an unreachable authority throws instead of reading as absent', async () => {
    const harness = await open();
    const key = await harness.present();
    harness.setUnavailable(true);
    await expect(harness.source.readAuthoritative(key)).rejects.toThrow();
  });
}
