export function branchComparison(result: {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}): string {
  if (result.status === 0) return comparisonStatus(result.stdout);
  if (
    result.stderr.includes('No common ancestor between ') &&
    result.stderr.includes('(HTTP 404)')
  )
    return 'unrelated';
  if (
    result.stderr.includes('this diff is temporarily unavailable') &&
    result.stderr.includes('(HTTP 500)')
  )
    return 'unavailable';
  throw new Error(`GitHub maintenance failed: ${result.stderr}`);
}

function comparisonStatus(stdout: string): string {
  const body: unknown = JSON.parse(stdout);
  if (
    typeof body === 'object' &&
    body !== null &&
    'status' in body &&
    typeof body.status === 'string'
  )
    return body.status;
  throw new Error(`GitHub comparison has no status: ${stdout}`);
}
