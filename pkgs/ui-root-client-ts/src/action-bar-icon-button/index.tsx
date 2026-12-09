import { dynamic, type JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import { ActionBarLabeledControl } from '../action-bar-labeled-control/index';
import type { ActionBarIconItem } from '../action-bar-logic';
import { actionBarGlyphSize } from '../action-bar-logic';
import { iconPixels } from '../create-icon/index';
import { IconButton, iconButtonPixels } from '../icon-button/index';

export type ActionBarIconButtonProps = {
  item: ActionBarIconItem;
  buttonSize: number;
  showInlineLabel: boolean;
  slotWidth: number;
};

/** Render an ActionBar icon button with an optional inline label. */
export function ActionBarIconButton(
  props: ActionBarIconButtonProps
): JSX.Element {
  const disabled = (): boolean =>
    props.item.disabled === true || props.item.loading === true;
  const Glyph = dynamic(() => props.item.icon);

  const onClick = (): void => {
    if (disabled()) return;
    props.item.onClick();
  };

  const glyph = (): JSX.Element => (
    <div class="box items-center justify-center">
      <Glyph
        size={iconPixels(actionBarGlyphSize(props.buttonSize))}
        color="icon"
      />
    </div>
  );

  return (
    <Show
      when={props.showInlineLabel}
      fallback={
        <IconButton
          size={iconButtonPixels(props.buttonSize)}
          label={props.item.label}
          onClick={onClick}
          tooltip="hover"
          disabled={disabled()}
          dataSet={props.item.dataSet}
        >
          {glyph()}
        </IconButton>
      }
    >
      <ActionBarLabeledControl
        caption={props.item.shortLabel ?? props.item.label}
        label={props.item.label}
        buttonSize={props.buttonSize}
        slotWidth={props.slotWidth}
        disabled={disabled()}
        onClick={onClick}
        dataSet={props.item.dataSet}
      >
        {glyph()}
      </ActionBarLabeledControl>
    </Show>
  );
}
