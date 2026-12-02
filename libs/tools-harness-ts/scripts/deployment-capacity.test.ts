import { describe, expect, test } from 'bun:test';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';
import { type CiBudgets, SECONDS_PER_DAY } from './ci-budgets';
import { editBudgets, loadBudgets } from './ci-budgets-fixture';
import {
  capacityViolations,
  coalescedPromotions,
  dailyCapacity,
  evenlySpacedArrivals,
  nearestRank,
  queuedPromotions,
  serializedSectionSeconds,
  sustainedUtilization,
  waitSeconds,
} from './deployment-capacity';

const budgets = loadBudgets;

function withSection(seconds: number): CiBudgets {
  return editBudgets((d) => {
    const first = Object.values(d.throughput.serializedJobs)[0];
    if (first !== undefined) first.budgetSeconds = seconds;
  });
}

describe('the declared architecture', () => {
  test('supports 500 deployments a day within the utilization limit', () => {
    const declared = budgets();
    expect(capacityViolations(declared)).toEqual([]);
    expect(dailyCapacity(declared)).toBeGreaterThanOrEqual(1000);
    expect(sustainedUtilization(declared)).toBeLessThanOrEqual(0.5);
  });

  // regression: release-serialized-whole-pipeline
  test('a whole release serialized behind one slot cannot', () => {
    const wholeRelease = withSection(141);
    expect(sustainedUtilization(wholeRelease)).toBeGreaterThan(0.8);
    expect(capacityViolations(wholeRelease).join('\n')).toContain('utilized');
  });

  test('a release at its 300 second ceiling cannot even reach 288 a day', () => {
    const ceiling = withSection(300);
    expect(dailyCapacity(ceiling)).toBeLessThan(500);
    expect(capacityViolations(ceiling)).not.toEqual([]);
  });

  test('the serialized section is the busiest regular group', () => {
    expect(serializedSectionSeconds(budgets())).toBe(80);
  });
});

describe('sustained and burst load', () => {
  const section = serializedSectionSeconds(budgets());

  test('500 evenly spread deployments never wait for the slot', () => {
    const waits = queuedPromotions(
      evenlySpacedArrivals(500, SECONDS_PER_DAY),
      section
    ).map(waitSeconds);
    expect(nearestRank(waits, 100)).toBe(0);
  });

  test('a burst of 60 merges in one minute promotes the newest within two sections', () => {
    const arrivals = evenlySpacedArrivals(60, 60);
    const promotions = coalescedPromotions(arrivals, section);
    const newest = promotions.at(-1);
    expect(newest?.finishedAt).not.toBeNull();
    expect(
      (newest?.finishedAt ?? 0) - (arrivals.at(-1) ?? 0)
    ).toBeLessThanOrEqual(2 * section);
    expect(
      promotions.filter((p) => p.startedAt !== null).length
    ).toBeLessThanOrEqual(3);
  });

  test('an uncoalesced burst would queue for most of an hour', () => {
    const waits = queuedPromotions(evenlySpacedArrivals(60, 60), section).map(
      waitSeconds
    );
    expect(nearestRank(waits, 100)).toBeGreaterThan(2000);
  });
});

type Promotion = ReturnType<typeof coalescedPromotions>[number];

function startedPromotions(arrivals: number[], service: number): Promotion[] {
  return coalescedPromotions(arrivals, service).filter(
    (p) => p.startedAt !== null
  );
}

function startOrder(promoted: Promotion[]): Promotion[] {
  return [...promoted].sort((a, b) => (a.startedAt ?? 0) - (b.startedAt ?? 0));
}

function arrivalsInOrder(ordered: Promotion[]): boolean {
  return ordered.every(
    (p, i) => i === 0 || p.arrivedAt >= (ordered[i - 1]?.arrivedAt ?? 0)
  );
}

function slotsExclusive(ordered: Promotion[]): boolean {
  return ordered.every(
    (p, i) => i === 0 || (p.startedAt ?? 0) >= (ordered[i - 1]?.finishedAt ?? 0)
  );
}

function orderedAndExclusive(arrivals: number[], service: number): boolean {
  const promoted = startedPromotions(arrivals, service);
  const ordered = startOrder(promoted);
  const newest = Math.max(...arrivals);
  const newestPromoted = promoted.some((p) => p.arrivedAt === newest);
  return arrivalsInOrder(ordered) && slotsExclusive(ordered) && newestPromoted;
}

function withinOneSection(arrivals: number[], service: number): boolean {
  return coalescedPromotions(arrivals, service).every(
    (p) => waitSeconds(p) <= service
  );
}

describe('coalesced promotions', () => {
  test('promotion order follows arrival order and slots never overlap', () => {
    assertProperty(
      'coalesced promotions are ordered and exclusive',
      fc.property(
        fc.array(fc.integer({ min: 0, max: 7200 }), {
          minLength: 1,
          maxLength: 200,
        }),
        fc.integer({ min: 1, max: 120 }),
        (arrivals, service) => orderedAndExclusive(arrivals, service)
      )
    );
  });

  test('a coalesced commit waits at most one section for the slot', () => {
    assertProperty(
      'coalesced waits are bounded by the section',
      fc.property(
        fc.array(fc.integer({ min: 0, max: 7200 }), {
          minLength: 1,
          maxLength: 200,
        }),
        fc.integer({ min: 1, max: 120 }),
        (arrivals, service) => withinOneSection(arrivals, service)
      )
    );
  });
});
