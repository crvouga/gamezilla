import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { DefineBackButton, useGameChoicesName } from './spaces-nav-context';
import { useGameScreen } from './use-game-screen';

export type ModeScreensProps = {
  readonly playing: boolean;
  readonly setup: () => JSX.Element;
  readonly play: () => JSX.Element;
  readonly leavePlay: () => void;
  readonly leaveSetup?: () => void;
  readonly playBackLabel?: string;
};

function ModeBack(props: ModeScreensProps): JSX.Element {
  const navigation = useGameScreen();
  const choices = useGameChoicesName();
  const back = (): void => {
    if (props.playing) return props.leavePlay();
    props.leaveSetup?.();
    navigation.showChoices();
  };
  return (
    <DefineBackButton
      onPress={back}
      label={props.playing ? props.playBackLabel : choices()}
    />
  );
}

export function ModeScreens(props: ModeScreensProps): JSX.Element {
  return (
    <>
      <ModeBack {...props} />
      <Show when={props.playing} fallback={props.setup()}>
        {props.play()}
      </Show>
    </>
  );
}
