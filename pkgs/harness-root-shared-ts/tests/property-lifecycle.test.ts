import { describe, expect, test } from 'bun:test';
import { defineProperty } from '@pkgs/harness-root-shared-ts/define-property';
import type { ExampleApp } from './example-app';
import { exampleApp, inc } from './example-app';

type Model = { seen: number };

type Lifecycle = {
  setups: number;
  checks: number;
  lastSeen: number;
  lastActionName: string | null;
};

function lifecycleSystem(counts: Lifecycle) {
  return exampleApp({
    properties: [
      defineProperty({
        name: 'lifecycle',
        setup: (s: ExampleApp): Model => {
          counts.setups += 1;
          return { seen: s.n };
        },
        check: (_s: ExampleApp, model: Model, action) => {
          counts.checks += 1;
          counts.lastActionName = action?.name ?? null;
          counts.lastSeen = model.seen + 1;
          return { seen: counts.lastSeen };
        },
      }),
    ],
  });
}

describe('property setup / check / dispose', () => {
  test('setup once, check each checkpoint with action, dispose check on dispose', async () => {
    const counts: Lifecycle = {
      setups: 0,
      checks: 0,
      lastSeen: -1,
      lastActionName: null,
    };
    const sys = lifecycleSystem(counts);

    const steps = 20;
    {
      await using s = await sys.run({ seed: 1 });
      expect(counts.setups).toBe(1);
      expect(counts.checks).toBe(1);
      expect(counts.lastActionName).toBe(null);

      for (let i = 0; i < steps; i++) {
        await s.apply(inc, 1);
      }
      expect(counts.setups).toBe(1);
      expect(counts.checks).toBe(1 + steps);
      expect(counts.lastActionName === 'inc').toBe(true);
      expect(inc.is({ name: 'inc', args: [1] })).toBe(true);
      expect(inc.is(null)).toBe(false);
    }

    expect(counts.checks).toBe(1 + steps + 1);
    expect(counts.lastActionName).toBe(null);
    expect(counts.lastSeen).toBe(1 + steps + 1);
  });
});
