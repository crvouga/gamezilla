import {
  storedText,
  type UserWritten,
} from '@libs/moderation-shared-ts/user-written';

export function titleText(
  title: UserWritten | string | null | undefined
): string {
  return storedText(title) ?? '';
}
