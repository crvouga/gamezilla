const MARKER = /<!-- slo-failure:(\S+) -->/;
const SINCE = /<!-- slo-failure-since:(\S+) -->/;

export function sloIssueId(body: string): string | null {
  return MARKER.exec(body)?.[1] ?? null;
}

export function sloIssueMarker(id: string): string {
  return `<!-- slo-failure:${id} -->`;
}

export function sloIssueSince(previous: string | null, now: string): string {
  return (previous === null ? null : SINCE.exec(previous)?.[1]) ?? now;
}

export function sloIssueSinceMarker(since: string): string {
  return `<!-- slo-failure-since:${since} -->`;
}
