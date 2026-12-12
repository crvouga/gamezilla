import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';

export function FriendsCountPlaceholder(): JSX.Element {
  return <Text variant="label">–</Text>;
}
