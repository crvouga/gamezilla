export function crashRecovery(error: Error): 'reload' | 'retry' {
  return /^(?:Failed to fetch dynamically imported module\b|error loading dynamically imported module\b|Importing a module script failed\b|Unable to preload CSS for\b)/i.test(
    error.message
  )
    ? 'reload'
    : 'retry';
}
