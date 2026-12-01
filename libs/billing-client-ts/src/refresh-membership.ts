export type RefreshMembershipDeps = {
  readonly ask: () => Promise<boolean>;
  readonly refresh: () => void;
};

export async function refreshMembership(
  deps: RefreshMembershipDeps
): Promise<boolean> {
  let confirmed: boolean;
  try {
    confirmed = await deps.ask();
  } catch {
    return false;
  }
  if (confirmed) deps.refresh();
  return confirmed;
}
