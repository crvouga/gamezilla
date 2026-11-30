import { describe, expect, test } from 'bun:test';

import {
  containsBlockedTerm,
  normalizeForMatch,
} from '@pkgs/word-filter-shared-ts/match';

describe('normalizeForMatch', () => {
  test('folds case, leetspeak, accents and separators', () => {
    expect(normalizeForMatch('F.U_C-k')).toBe('fuck');
    expect(normalizeForMatch('5h1t')).toBe('shit');
    expect(normalizeForMatch('@$$')).toBe('ass');
    expect(normalizeForMatch('Fück')).toBe('fuck');
  });
});

describe('containsBlockedTerm', () => {
  // regression: word-filter-repeat-bypass
  test('refuses a term whose letters are repeated any number of times', () => {
    expect(containsBlockedTerm('faggggot')).toBe(true);
    expect(containsBlockedTerm('pusssy')).toBe(true);
    expect(containsBlockedTerm('fuuck')).toBe(true);
  });

  // regression: word-filter-accent-bypass
  test('refuses a term disguised with accents', () => {
    expect(containsBlockedTerm('fück')).toBe(true);
  });

  test('a shorter letter run than the term stays clean', () => {
    expect(containsBlockedTerm('Nigeria')).toBe(false);
    expect(containsBlockedTerm('fagot')).toBe(false);
  });

  test('an ordinary word that merely holds a blocked term stays clean', () => {
    expect(containsBlockedTerm('Scunthorpe')).toBe(false);
    expect(containsBlockedTerm('scunthorpe_fan')).toBe(false);
    expect(containsBlockedTerm('fire retardant')).toBe(false);
    expect(containsBlockedTerm('scunthorpe_cunt')).toBe(true);
  });

  test('accepts ordinary usernames', () => {
    expect(containsBlockedTerm('BraveTiger482')).toBe(false);
    expect(containsBlockedTerm('alice')).toBe(false);
    expect(containsBlockedTerm('')).toBe(false);
  });
});
