import { BrandIcon } from '@pkgs/ui-root-client-ts/brand-icon';
import type { JSX } from '@solidjs/web';
import { ExampleRoot } from '../../storybook/fixtures/example-root';

export default function BrandIconExample(): JSX.Element {
  return (
    <ExampleRoot>
      <div class="box flex-row gap-4 items-center">
        <BrandIcon name="google" size="md" />
        <BrandIcon name="google" size="xl" />
        <BrandIcon name="google" size="2xl" />
      </div>
    </ExampleRoot>
  );
}
