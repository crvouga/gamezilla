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

export type ResponsiveTable<T extends string | number> = (
  value: T
) => readonly string[];

function splitRow(value: string, row: string): readonly string[] {
  const classes = row.split(' ');
  if (classes.length !== SLOTS.length) {
    throw new Error(
      `responsive row for ${value} needs ${SLOTS.length} classes`
    );
  }
  return classes;
}

export function responsiveTable<T extends string | number>(
  rows: Readonly<Record<T, string>>
): ResponsiveTable<T> {
  const table = new Map<string, readonly string[]>();
  for (const [value, row] of Object.entries<string>(rows)) {
    table.set(value, splitRow(value, row));
  }
  return (value) => {
    const classes = table.get(String(value));
    if (classes === undefined) {
      throw new Error(`no responsive row for ${String(value)}`);
    }
    return classes;
  };
}

export function responsiveClass<T extends string | number>(
  table: ResponsiveTable<T>,
  value: Responsive<T> | undefined
): string {
  if (value === undefined) return '';
  if (typeof value !== 'object') return table(value)[0] ?? '';
  const classes: string[] = [];
  SLOTS.forEach((slot, index) => {
    const at = value[slot];
    if (at !== undefined) classes.push(table(at)[index] ?? '');
  });
  return classes.join(' ');
}
