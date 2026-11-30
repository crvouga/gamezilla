const COMPAT_DATE_LINE = /^compatibility_date\s*=\s*"(\d{4}-\d{2}-\d{2})"/m;
const WORKERD_DATE = /compatibilityDate\s*=\s*"(\d{4}-\d{2}-\d{2})"/;

export function readCompatibilityDate(wranglerToml: string): string | null {
  return COMPAT_DATE_LINE.exec(wranglerToml)?.[1] ?? null;
}

export function readWorkerdSupportedDate(workerdMain: string): string | null {
  return WORKERD_DATE.exec(workerdMain)?.[1] ?? null;
}

export function compatibilityDateProblem(
  configured: string,
  supported: string
): string | null {
  if (configured <= supported) return null;
  return `compatibility_date "${configured}" is newer than "${supported}", the newest date the pinned workerd supports — bump wrangler in the root catalog or lower the date`;
}
