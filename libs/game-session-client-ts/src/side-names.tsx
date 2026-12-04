import { t } from '@lingui/core/macro';
import { present } from '@pkgs/assert-root-shared-ts/present';

export function sideNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  const head = names.slice(0, -1).join(', ');
  const last = present(names.at(-1), 'names.at(-1)');
  return t`${head} and ${last}`;
}
