/**
 * Runs a best-effort browser call (pointer capture, audio teardown) and reports
 * whether it completed. A false result is the typed failure the caller may
 * inspect; the call itself never throws.
 */
export function attemptQuietly(action: () => void): boolean {
  try {
    action();
    return true;
  } catch {
    return false;
  }
}
