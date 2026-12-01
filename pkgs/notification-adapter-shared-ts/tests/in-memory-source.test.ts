import { describe } from 'bun:test';
import type { AuthoritativeSource } from '@pkgs/notification-adapter-shared-ts/authoritative-source';
import { describeAuthoritativeSourceContract } from '@pkgs/notification-adapter-shared-ts/authoritative-source-contract';

type Order = { readonly id: string; readonly paid: boolean };

function inMemoryOrders(pageSize: number) {
  const orders = new Map<string, Order>();
  let unavailable = false;
  const reachable = () => {
    if (unavailable) throw new Error('orders unreachable');
  };
  const source: AuthoritativeSource<string, Order> = {
    authority: 'orders',
    readAuthoritative: async (id) => {
      reachable();
      return orders.get(id) ?? null;
    },
    discover: async (cursor) => {
      reachable();
      const ids = [...orders.keys()].sort();
      const start = cursor === null ? 0 : Number(cursor);
      const end = start + pageSize;
      return {
        keys: ids.slice(start, end),
        next: end < ids.length ? String(end) : null,
      };
    },
  };
  return {
    source,
    present: async () => {
      for (let n = 0; n < 5; n += 1)
        orders.set(`o${n}`, { id: `o${n}`, paid: true });
      return 'o3';
    },
    absent: async () => 'o-missing',
    setUnavailable: (value: boolean) => {
      unavailable = value;
    },
  };
}

describe('an in-memory order book satisfies the authoritative source contract', () => {
  describeAuthoritativeSourceContract(async () => inMemoryOrders(2), {
    discovers: true,
  });
});
