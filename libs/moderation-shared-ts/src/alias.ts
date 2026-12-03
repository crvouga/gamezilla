import { containsBlockedTerm } from '@pkgs/word-filter-shared-ts/match';
import {
  adjectives,
  animals,
  uniqueNamesGenerator,
} from 'unique-names-generator';

const numbers = Array.from({ length: 900 }, (_, i) => String(100 + i));
const MAX_ATTEMPTS = 8;

function aliasOnce(seed: string): string {
  return uniqueNamesGenerator({
    dictionaries: [adjectives, animals, numbers],
    length: 3,
    separator: ' ',
    style: 'capital',
    seed,
  });
}

export function moderationAlias(subjectId: string): string {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const candidate = aliasOnce(`${subjectId}:alias:${String(attempt)}`);
    if (!containsBlockedTerm(candidate)) return candidate;
  }
  return aliasOnce(`${subjectId}:alias`);
}
