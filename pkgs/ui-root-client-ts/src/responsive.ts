import type { BreakpointToken } from '@pkgs/ui-root-shared-ts/token-names';
import { BREAKPOINT_TOKENS } from '@pkgs/ui-root-shared-ts/token-names';

export type Responsive<T> =
  | T
  | {
      readonly base?: T | undefined;
      readonly sm?: T | undefined;
      readonly md?: T | undefined;
      readonly lg?: T | undefined;
      readonly xl?: T | undefined;
    };

type Slot = 'base' | BreakpointToken;

const SLOTS: readonly Slot[] = ['base', ...BREAKPOINT_TOKENS];

export type ResponsiveTable<T extends string | number> = Readonly<
  Record<T, readonly string[]>
>;

export function responsiveTable<T extends string | number>(
  rows: Readonly<Record<T, string>>
): ResponsiveTable<T> {
  const table: Record<string, readonly string[]> = {};
  for (const [value, row] of Object.entries<string>(rows)) {
    const classes = row.split(' ');
    if (classes.length !== SLOTS.length) {
      throw new Error(
        `responsive row for ${value} needs ${SLOTS.length} classes`
      );
    }
    table[value] = classes;
  }
  return table as ResponsiveTable<T>;
}

export function responsiveClass<T extends string | number>(
  table: ResponsiveTable<T>,
  value: Responsive<T> | undefined
): string {
  if (value === undefined) return '';
  if (typeof value !== 'object') return table[value][0] ?? '';
  const classes: string[] = [];
  SLOTS.forEach((slot, index) => {
    const at = value[slot];
    if (at !== undefined) classes.push(table[at][index] ?? '');
  });
  return classes.join(' ');
}
