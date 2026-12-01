import { Skeleton, SkeletonContent } from '@pkgs/ui-root-client-ts/skeleton';
import type { JSX } from '@solidjs/web';
import { ExampleRoot } from '../../storybook/fixtures/example-root';

function SectionLabel(props: { label: string }): JSX.Element {
  return <p class="text textSectionLabel">{props.label}</p>;
}

export default function SkeletonExample(): JSX.Element {
  return (
    <ExampleRoot>
      <SectionLabel label='Rows (variant="rows")' />
      <SkeletonContent variant="rows" />

      <SectionLabel label='Avatar and text (variant="avatarText")' />
      <SkeletonContent variant="avatarText" count={4} />

      <SectionLabel label='Tiles (variant="tiles")' />
      <SkeletonContent variant="tiles" />

      <SectionLabel label='Board (variant="board")' />
      <div class="box w-full max-w-ui-prose">
        <SkeletonContent variant="board" />
      </div>

      <SectionLabel label="Single pieces" />
      <div class="box flex-col gap-2">
        <Skeleton width="80%" height="text" />
        <Skeleton width="100%" height="text" />
        <Skeleton width="60%" height="text" />
      </div>
      <div class="box flex-row gap-3 items-center">
        <Skeleton size="lg" shape="circle" />
        <Skeleton width="50%" height="text" />
      </div>
      <Skeleton width="100%" height="media" shape="rect" />
    </ExampleRoot>
  );
}
