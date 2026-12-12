import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import type { SpaceScreenChrome } from '../../src/space-shell/index';
import type { SpaceStoryViewpoint } from './space-story-viewpoint';

export function SpaceExampleFrame(props: {
  children: JSX.Element;
}): JSX.Element {
  return (
    <div
      class="box h-dvh min-h-0 overflow-hidden"
      {...dataAttrs({ component: 'ExampleRoot' })}
    >
      {props.children}
    </div>
  );
}

export type SpaceExampleSpies = {
  onBack: () => void;
  onMembers: () => void;
  onSettings: () => void;
  onMinimize: () => void;
  onLeave: () => void;
  onStop: () => void;
  onPersonAction: (personId: string, action: string) => void;
};

export function spaceExampleChrome(
  spies: SpaceExampleSpies & { role: SpaceStoryViewpoint }
): SpaceScreenChrome {
  return {
    spaceName: 'bob’s space',
    onBack: spies.onBack,
    onMembers: spies.onMembers,
    onSettings: spies.onSettings,
    onLeave: spies.onLeave,
    onStop: spies.role === 'host' ? spies.onStop : undefined,
    onMinimize: spies.onMinimize,
    onPersonAction: spies.onPersonAction,
  };
}
