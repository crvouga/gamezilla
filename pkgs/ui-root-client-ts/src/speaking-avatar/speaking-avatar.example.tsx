import { useTimers } from '@pkgs/clock-client-ts/solid';
import { SpeakingAvatar } from '@pkgs/ui-root-client-ts/speaking-avatar';
import type { JSX } from '@solidjs/web';
import { createSignal, onCleanup } from 'solid-js';
import { ExampleRoot } from '../../storybook/fixtures/example-root';

const ROTATING_LINES = [
  'Your move.',
  'Nice — you found the fork.',
  'Wrong — try again.',
  'Solved! On to the next one.',
];

const ROTATE_INTERVAL_MS = 4500;

function RotatingMessage(): JSX.Element {
  const timers = useTimers();
  const [index, setIndex] = createSignal(0);
  const id = timers.setInterval(() => {
    setIndex((i) => (i + 1) % ROTATING_LINES.length);
  }, ROTATE_INTERVAL_MS);
  onCleanup(() => timers.clearInterval(id));
  return (
    <SpeakingAvatar message={ROTATING_LINES[index()] ?? ''} speak={false} />
  );
}

export default function SpeakingAvatarExample(): JSX.Element {
  return (
    <ExampleRoot gap="xl">
      <p class="text textCaption">{'Static message'}</p>
      <SpeakingAvatar message="Hello! I'm your puzzle coach." speak={false} />

      <p class="text textCaption">{'Rotating message (re-types on change)'}</p>
      <RotatingMessage />

      <p class="text textCaption">
        {'One fixed line (over a board): cut words open over what is below'}
      </p>
      <div class="box w-80">
        <SpeakingAvatar
          message="That move would leave your pawn on h5 hanging: it can be captured without a recapture."
          numberOfLines={1}
          fixedHeight
          speak={false}
        />
      </div>

      <p class="text textCaption">{'Pleased, concerned and thinking'}</p>
      <SpeakingAvatar
        message="That wins the queen!"
        mood="pleased"
        speak={false}
      />
      <SpeakingAvatar
        message="Careful: your knight is undefended."
        mood="concerned"
        speak={false}
      />
      <SpeakingAvatar message="" bubbleResolving speak={false} />

      <p class="text textCaption">{'Larger avatar'}</p>
      <SpeakingAvatar
        message="A larger portrait."
        avatarSize={96}
        speak={false}
      />
    </ExampleRoot>
  );
}
