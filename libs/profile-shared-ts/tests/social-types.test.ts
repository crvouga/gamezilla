import { describe, expect, test } from 'bun:test';
import {
  coordsToMicros,
  formatVisibleLocation,
  microsToCoords,
} from '../src/social-types';

describe('social-types helpers', () => {
  test('coordsToMicros and microsToCoords round-trip accurately', () => {
    const lat = 37.774929;
    const micros = coordsToMicros(lat);
    expect(micros).toBe(37_774_929);
    expect(microsToCoords(micros)).toBeCloseTo(lat, 6);
  });

  test('formatVisibleLocation respects location granularity and never leaks city when restricted', () => {
    const loc = {
      city: 'San Francisco',
      region: 'California',
      country: 'United States',
    };
    expect(formatVisibleLocation(loc, 'city')).toBe(
      'San Francisco, California, United States'
    );
    expect(formatVisibleLocation(loc, 'region')).toBe(
      'California, United States'
    );
    expect(formatVisibleLocation(loc, 'country')).toBe('United States');
    expect(formatVisibleLocation(loc, 'nobody')).toBeNull();
  });
});
