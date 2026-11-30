import { describe, expect, test } from 'bun:test';
import {
  bumpEpoch,
  connect,
  corruptStore,
  fillPool,
  freePool,
  get,
  killTabAction,
  ownerId,
  ownerRows,
  put,
  sqlClientWeb,
  tabIdList,
  wipeCount,
} from '@pkgs/sql-client-root-harness-ts/system';

describe('sql-client web multi-tab system PBT', () => {
  test('check explores tabs, pool exhaustion, corruption, epochs', async () => {
    const report = await sqlClientWeb.explore({
      episodes: 4,
      steps: 10,
      seed: 1,
      stopOnViolation: true,
      time: { weight: 1, minMs: 0, maxMs: 5_000 },
    });
    expect(report.ok).toBe(true);
  }, 180_000);

  test('named fault pins recover to a usable cache', async () => {
    await using s1 = await sqlClientWeb.run({ seed: 1 });
    await s1.apply(connect, 't0');
    await s1.apply(put, { tabId: 't0', key: 'a', value: '1' });
    await s1.apply(fillPool);
    await s1.apply(killTabAction, 't0');
    expect(await s1.read(ownerRows)).toEqual({});
    expect(await s1.read(wipeCount)).toBe(0);
    await s1.apply(freePool);
    await s1.apply(connect, 't0');
    expect(await s1.read(get, 't0', 'a')).toBe('1');
    expect(await s1.read(wipeCount)).toBe(0);

    await using s2 = await sqlClientWeb.run({ seed: 1 });
    await s2.apply(corruptStore);
    await s2.apply(connect, 't0');
    await s2.apply(put, { tabId: 't0', key: 'a', value: '1' });
    expect(await s2.read(get, 't0', 'a')).toBe('1');

    await using s3 = await sqlClientWeb.run({ seed: 1 });
    await s3.apply(connect, 't0');
    await s3.apply(put, { tabId: 't0', key: 'a', value: '1' });
    await s3.apply(bumpEpoch);
    await s3.apply(killTabAction, 't0');
    await s3.apply(connect, 't0');
    expect(await s3.read(get, 't0', 'a')).toBeNull();
    expect(await s3.read(ownerRows)).toEqual({});

    await using s4 = await sqlClientWeb.run({ seed: 1 });
    await s4.apply(connect, 't0');
    await s4.apply(connect, 't1');
    await s4.apply(put, { tabId: 't0', key: 'a', value: '1' });
    await s4.apply(killTabAction, 't0');
    expect(await s4.read(get, 't1', 'a')).toBe('1');
  }, 120_000);

  test('start boots a store plus tabs and elects one owner', async () => {
    await using s = await sqlClientWeb.run({ seed: 7 });
    expect(await s.read(tabIdList)).toEqual(['t0', 't1']);
    expect(await s.read(ownerId)).toBeNull();

    await s.apply(connect, 't0');
    await s.apply(connect, 't1');

    expect(await s.read(ownerId)).toBe('t0');
    expect(await s.read(ownerRows)).toEqual({});
  });
});
