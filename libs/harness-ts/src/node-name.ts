import { present } from '@pkgs/assert-root-shared-ts/present';

const MAX_LETTER_DIGITS = 12;

export function normalizeHarnessNodeId(id: string, prefix: string): string {
  const normalized = id
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return normalized === prefix ? `${prefix}-a` : normalized;
}

export function nextHarnessNodeId(
  prefix: string,
  taken: ReadonlySet<string>
): string {
  const candidates = Array.from(
    { length: taken.size + 1 },
    (_, index) => `${prefix}-${letterSuffix(index)}`
  );
  return present(
    candidates.find((candidate) => !taken.has(candidate)),
    `an unused ${prefix} node id`
  );
}

function letterSuffix(index: number): string {
  let value = index + 1;
  let suffix = '';
  for (let digit = 0; digit < MAX_LETTER_DIGITS && value > 0; digit += 1) {
    value -= 1;
    suffix = String.fromCharCode(97 + (value % 26)) + suffix;
    value = Math.floor(value / 26);
  }
  if (value > 0)
    throw new RangeError(
      `node index ${String(index)} exceeds the node id letter range`
    );
  return suffix;
}
