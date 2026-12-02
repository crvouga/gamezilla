export async function attemptBestEffort(
  action: () => Promise<unknown>
): Promise<boolean> {
  try {
    await action();
    return true;
  } catch {
    return false;
  }
}
