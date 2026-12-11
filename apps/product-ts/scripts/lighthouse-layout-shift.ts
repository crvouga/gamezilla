export const ENTRY_POINTS = [
  '/',
  '/search',
  '/profile',
  '/more',
  '/accounts',
  '/privacy',
] as const;

const REPEATS = 3;

export type AuditRun = {
  readonly name: string;
  readonly path: string;
  readonly form: 'mobile' | 'desktop';
  readonly file: string;
};

type ShiftReport = {
  readonly audits?: Readonly<
    Record<string, { readonly numericValue?: number } | undefined>
  >;
};

export type AuditedRun = {
  readonly name: string;
  readonly report: ShiftReport;
};

function runOf(path: string, form: AuditRun['form'], repeat: number): AuditRun {
  const name = `${path} ${form} run ${String(repeat)}`;
  const slug = name.replaceAll(/[^a-z0-9]+/g, '-').replace(/^-/, '');
  return {
    name,
    path,
    form,
    file:
      path === '/' && form === 'mobile' && repeat === 1
        ? 'lighthouse.json'
        : `lighthouse-${slug}.json`,
  };
}

export function auditRuns(): readonly AuditRun[] {
  const repeats = Array.from({ length: REPEATS }, (_, index) =>
    runOf('/', 'mobile', index + 1)
  );
  return [
    ...repeats,
    ...ENTRY_POINTS.filter((path) => path !== '/').map((path) =>
      runOf(path, 'mobile', 1)
    ),
    runOf('/', 'desktop', 1),
  ];
}

export function layoutShiftFailures(
  audited: readonly AuditedRun[]
): readonly string[] {
  const missing = auditRuns()
    .filter(({ name }) => !audited.some((run) => run.name === name))
    .map(({ name }) => `${name} was never audited for layout shift`);
  const shifted = audited.flatMap(({ name, report }) => {
    const shift = report.audits?.['cumulative-layout-shift']?.numericValue;
    if (typeof shift !== 'number' || !Number.isFinite(shift))
      return [`${name} did not measure cumulative-layout-shift`];
    return shift === 0
      ? []
      : [`${name} has a cumulative layout shift of ${String(shift)}, not 0`];
  });
  return [...missing, ...shifted];
}
