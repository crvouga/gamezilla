export type CacheFileFs = {
  readonly writeFileSync: (path: string, data: string) => void;
  readonly renameSync: (from: string, to: string) => void;
  readonly rmSync: (path: string, options: { readonly force: true }) => void;
};

const BUSY_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);

function isBusy(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    BUSY_CODES.has(String((error as { readonly code?: unknown }).code))
  );
}

export function publishCacheFile(
  fs: CacheFileFs,
  file: string,
  tmp: string,
  code: string
): void {
  fs.writeFileSync(tmp, code);
  try {
    fs.renameSync(tmp, file);
  } catch (error) {
    fs.rmSync(tmp, { force: true });
    if (!isBusy(error)) throw error;
  }
}
