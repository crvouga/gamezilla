import { useTimers } from '@pkgs/clock-client-ts/solid';
import {
  type CoachMood,
  SpeakingAvatar,
} from '@pkgs/ui-root-client-ts/speaking-avatar';
import type { JSX } from '@solidjs/web';
import { createSignal, For, onCleanup } from 'solid-js';
import { ExampleRoot } from '../../storybook/fixtures/example-root';

const ROTATING_LINES = [
  'Your move.',
  'Nice — you found the fork.',
  'Wrong — try again.',
  'Solved! On to the next one.',
];

const MOODS = [
  'calm',
  'pleased',
  'delighted',
  'kind',
  'curious',
  'thinking',
  'surprised',
  'concerned',
  'alarmed',
] as const satisfies readonly CoachMood[];

const MOOD_LINES: Readonly<Record<CoachMood, string>> = {
  calm: 'Your move.',
  pleased: 'That wins the queen!',
  delighted: 'Checkmate. What a finish.',
  kind: 'Not that one. Have another look.',
  curious: 'What does their last move want?',
  thinking: 'One move here attacks two things at once.',
  surprised: 'They left something loose.',
  concerned: 'Careful: your knight is undefended.',
  alarmed: 'They are threatening checkmate.',
};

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

      <p class="text textCaption">{'Every face'}</p>
      <For each={MOODS}>
        {(mood) => (
          <SpeakingAvatar
            message={MOOD_LINES[mood]}
            mood={mood}
            numberOfLines={1}
            speak={false}
          />
        )}
      </For>
      <SpeakingAvatar message="" bubbleResolving speak={false} />

      <p class="text textCaption">
        {'A standing remark: shown, not announced'}
      </p>
      <SpeakingAvatar
        message="Knights and bishops first."
        hushed
        speak={false}
      />

      <p class="text textCaption">{'Larger avatar'}</p>
      <SpeakingAvatar
        message="A larger portrait."
        avatarSize={96}
        speak={false}
      />
    </ExampleRoot>
  );
}
