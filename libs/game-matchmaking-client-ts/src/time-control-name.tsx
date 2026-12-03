import { daysPerMoveOf } from '@libs/game-matchmaking-shared-ts/time-control';
import { t } from '@lingui/core/macro';

function untimed(id: string | null | undefined): boolean {
  return id?.split('/').at(-1) === 'play';
}

export function timeControlText(id: string | null | undefined): string {
  if (untimed(id)) return '';
  const days = daysPerMoveOf(id);
  if (days === 0) return id?.split('/').at(-1) ?? '';
  return days === 1 ? t`1 day per move` : t`${days} days per move`;
}

export function timeControlChoiceText(id: string): string {
  const days = daysPerMoveOf(id);
  if (days === 0) return id.split('/').at(-1) ?? '';
  return days === 1 ? t`1 day` : t`${days} days`;
}

export function timeControlWords(id: string | null | undefined): string {
  if (untimed(id)) return '';
  if (daysPerMoveOf(id) !== 0) return timeControlText(id);
  const [minutes, seconds] = (id?.split('/').at(-1) ?? '').split('+');
  if (minutes === undefined || minutes === '') return '';
  return seconds === undefined || seconds === '0'
    ? t`${minutes} min`
    : t`${minutes} min + ${seconds} sec`;
}
