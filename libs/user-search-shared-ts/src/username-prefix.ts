export function usernamePrefix(query: string): string {
  return `${query.trim().toLowerCase().replace(/[!%_]/g, '!$&')}%`;
}
