import { assertCommitDateIso } from '@pkgs/git-shared-ts/git';
import { dateTimeFormat } from '@pkgs/intl-format-client-ts/intl-format';

export function formatCommitDate(iso: string, locale: string): string {
  assertCommitDateIso(iso);
  return dateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(new Date(iso));
}
