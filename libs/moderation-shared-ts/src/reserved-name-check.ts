import {
  NAMESPACE,
  PRODUCT,
} from '@libs/product-identity-shared-ts/product-identity';
import { predicateCheck } from '@pkgs/moderation-shared-ts/check';
import { normalizeForMatch } from '@pkgs/word-filter-shared-ts/match';

const TEAM_WORDS: readonly string[] = [
  'admin',
  'administrator',
  'moderator',
  'mod',
  'official',
  'staff',
  'support',
];

function nameWords(text: string): readonly string[] {
  return text
    .split(/[\s_.-]+|(?<=[a-z])(?=[A-Z])/)
    .map((word) => normalizeForMatch(word.replace(/\d+$/, '')))
    .filter((word) => word.length > 0);
}

function spellsName(
  words: readonly string[],
  names: ReadonlySet<string>
): boolean {
  for (let start = 0; start < words.length; start += 1) {
    let joined = '';
    for (let end = start; end < words.length; end += 1) {
      joined += words[end];
      if (names.has(joined)) return true;
    }
  }
  return false;
}

export function reservedNameMatcher(
  productNames: readonly string[]
): (text: string) => boolean {
  const names = new Set(productNames.map((name) => nameWords(name).join('')));
  const reserved = new Set([...names, ...TEAM_WORDS]);
  return (text) => {
    const words = nameWords(text);
    return words.some((word) => reserved.has(word)) || spellsName(words, names);
  };
}

export const isReservedName = reservedNameMatcher([
  PRODUCT.brand.name,
  PRODUCT.brand.shortName,
  NAMESPACE,
  ...PRODUCT.aliases,
]);

export const reservedNameCheck = predicateCheck({
  id: 'impersonation.reserved-name',
  version: 1,
  code: 'reserved_name',
  matches: isReservedName,
});
