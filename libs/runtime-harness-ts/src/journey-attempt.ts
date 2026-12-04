export async function attemptSucceeds(
  attempt: () => Promise<unknown>
): Promise<boolean> {
  try {
    await attempt();
    return true;
  } catch {
    return false;
  }
}
