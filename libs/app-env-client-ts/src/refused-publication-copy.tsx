import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';

function parseMeta(meta: string): unknown {
  try {
    const value: unknown = JSON.parse(meta);
    return value;
  } catch {
    return undefined;
  }
}

function firstIssue(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || !('issues' in value))
    return null;
  return Array.isArray(value.issues) ? value.issues[0] : null;
}

function issueCode(issue: unknown): string | null {
  return typeof issue === 'object' &&
    issue !== null &&
    'code' in issue &&
    typeof issue.code === 'string'
    ? issue.code
    : null;
}

function publicationIssue(meta: string | null): string | null {
  if (meta === null) return null;
  return issueCode(firstIssue(parseMeta(meta)));
}

export function useRefusedPublicationCopy(): (
  code: string,
  meta: string | null
) => string | undefined {
  const { t } = useLingui();
  return (code, meta) => {
    if (code !== 'PUZZLE_PUBLICATION_INVALID') return undefined;
    const issue = publicationIssue(meta);
    if (issue === 'PACK_PUZZLE_UNAVAILABLE')
      return t`A chosen puzzle is no longer available. Your pack draft is kept. Choose an available puzzle, or publish that puzzle again, then choose Publish for this pack.`;
    if (issue === 'PACK_PUZZLE_UNPUBLISHED')
      return t`A chosen puzzle has not been published. Your pack draft is kept. Publish its puzzles first, then choose Publish for this pack.`;
    if (issue === 'PACK_EMPTY')
      return t`Your pack draft is kept. Add a published puzzle, then choose Publish again.`;
    return t`Your draft is kept. Check its validation details, correct the draft, then choose Publish again.`;
  };
}
