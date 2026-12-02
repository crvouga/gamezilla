import type { Recipe } from './kit';
import { bars, bells, click, cloth, key, recipe, softs, swish } from './kit';

const NAVIGATION: readonly Recipe[] = [
  recipe('navigation.click', 'touch', 'Default button press', [
    key(190, 55),
    click(3600, 0, 0.5),
  ]),
  recipe('navigation.clickPrimary', 'touch', 'Primary call to action', [
    key(230, 60),
    click(4200, 0, 0.5),
    ...bars(['A5'], 0, 60, { startMs: 6, gain: 0.45, brightness: 0.6 }),
  ]),
  recipe('navigation.clickSecondary', 'touch', 'Secondary or ghost button', [
    key(160, 50),
    click(3000, 0, 0.4),
  ]),
  recipe('navigation.clickDestructive', 'touch', 'Destructive action button', [
    key(120, 70),
    cloth(90, 80, 900, { gain: 0.6 }),
    click(2200, 0, 0.3),
  ]),
  recipe('navigation.release', 'touch', 'A pressed key lifts', [
    click(4800, 0, 0.8),
    key(320, 20, 0, 0.55),
  ]),
  recipe('navigation.hover', 'touch', 'A pointer rests on a control', [
    click(6000, 0, 0.7),
    key(340, 18, 0, 0.5),
    ...bars(['E5'], 0, 40, { gain: 0.45, brightness: 0.4 }),
  ]),
  recipe('navigation.focus', 'touch', 'Keyboard focus lands on a control', [
    ...bars(['E5'], 0, 40, { brightness: 0.4 }),
  ]),
  recipe('navigation.tabSwitch', 'control', 'A tab becomes the selected one', [
    key(200, 55),
    ...bars(['A4'], 0, 100, { startMs: 10, brightness: 0.6 }),
  ]),
  recipe('navigation.pageForward', 'touch', 'Move to the next page', [
    swish(2600, 90, 25, { gain: 0.8 }),
  ]),
  recipe('navigation.pageBack', 'touch', 'Move to the previous page', [
    swish(1800, 90, 50, { gain: 0.8 }),
  ]),
  recipe('navigation.back', 'touch', 'Go back one screen', [
    key(150, 50),
    click(2600, 0, 0.4),
  ]),
  recipe('navigation.forward', 'touch', 'Go forward one screen', [
    key(240, 45),
    click(4200, 0, 0.5),
  ]),
  recipe('navigation.drawerOpen', 'control', 'A sheet slides in', [
    swish(1400, 180, 60, { gain: 0.8 }),
    key(170, 70, 150, 0.9),
  ]),
  recipe('navigation.drawerClose', 'control', 'A sheet slides away', [
    swish(1000, 160, 40, { gain: 0.7 }),
    key(140, 60, 130, 0.8),
  ]),
  recipe('navigation.modalOpen', 'control', 'A dialog opens', [
    swish(1800, 200, 70, { gain: 0.5 }),
    ...bars(['D5', 'A5'], 55, 100, { startMs: 40, gain: 0.8, brightness: 0.6 }),
  ]),
  recipe('navigation.modalClose', 'control', 'A dialog closes', [
    swish(1200, 160, 30, { gain: 0.4 }),
    ...bars(['A5', 'D5'], 50, 90, { startMs: 20, gain: 0.7, brightness: 0.5 }),
  ]),
  recipe('navigation.dropdownOpen', 'control', 'A menu opens', [
    swish(2200, 110, 40, { gain: 0.5 }),
    ...bars(['E5'], 0, 90, { startMs: 30, gain: 0.7, brightness: 0.5 }),
  ]),
  recipe('navigation.dropdownSelect', 'touch', 'A menu item is chosen', [
    key(210, 50),
    ...bars(['A5'], 0, 80, { startMs: 5, gain: 0.6 }),
  ]),
  recipe('navigation.accordionExpand', 'control', 'A section expands', [
    swish(1600, 150, 50, { gain: 0.6 }),
    ...bars(['E5'], 0, 90, { startMs: 60, gain: 0.7, brightness: 0.5 }),
  ]),
  recipe('navigation.accordionCollapse', 'control', 'A section collapses', [
    swish(1100, 130, 30, { gain: 0.5 }),
    ...bars(['A4'], 0, 80, { startMs: 40, gain: 0.7, brightness: 0.5 }),
  ]),
];

const FORMS: readonly Recipe[] = [
  recipe('forms.checkboxOn', 'touch', 'A box is checked', [
    key(210, 45),
    ...bars(['A5'], 0, 60, { startMs: 4, gain: 0.7 }),
  ]),
  recipe('forms.checkboxOff', 'touch', 'A box is cleared', [
    key(150, 45),
    click(2800, 0, 0.4),
  ]),
  recipe('forms.radioSelect', 'touch', 'A radio option is chosen', [
    key(200, 40),
    ...bars(['E5'], 0, 50, { startMs: 4, gain: 0.7 }),
  ]),
  recipe('forms.toggleOn', 'control', 'A switch turns on', [
    key(180, 50),
    ...bars(['D5', 'A5'], 45, 70, { startMs: 10 }),
  ]),
  recipe('forms.toggleOff', 'control', 'A switch turns off', [
    key(150, 50),
    ...softs(['A4', 'D4'], 45, 70, { startMs: 10, gain: 0.8 }),
  ]),
  recipe('forms.sliderTick', 'touch', 'A slider passes a step', [
    click(5200, 0, 0.8),
    key(300, 20, 0, 0.6),
  ]),
  recipe('forms.sliderCommit', 'touch', 'A slider is released', [
    key(200, 45),
    ...bars(['E5'], 0, 70, { startMs: 4, gain: 0.7 }),
  ]),
  recipe('forms.textFieldFocus', 'touch', 'A text field takes focus', [
    click(3000, 0, 0.6),
    key(240, 22, 0, 0.6),
    ...bars(['E5'], 0, 40, { gain: 0.45, brightness: 0.4 }),
  ]),
  recipe('forms.validationSuccess', 'control', 'A field passes its check', [
    ...bars(['A5'], 0, 90),
  ]),
  recipe('forms.validationError', 'control', 'A field fails its check', [
    key(130, 60),
    ...softs(['F#4'], 0, 90, { gain: 0.8 }),
  ]),
  recipe('forms.pickerOpen', 'control', 'A picker opens', [
    swish(2000, 130, 50, { gain: 0.5 }),
    ...bars(['E5'], 0, 90, { startMs: 40, gain: 0.7, brightness: 0.5 }),
  ]),
  recipe('forms.pickerSelect', 'control', 'A picker value is chosen', [
    key(210, 50),
    ...bars(['A5'], 0, 90, { startMs: 5, gain: 0.7 }),
  ]),
  recipe('forms.stepperUp', 'touch', 'A value steps up', [
    key(200, 40),
    ...bars(['E5'], 0, 55, { startMs: 4, gain: 0.7 }),
  ]),
  recipe('forms.stepperDown', 'touch', 'A value steps down', [
    key(150, 40),
    ...bars(['A4'], 0, 55, { startMs: 4, gain: 0.7 }),
  ]),
];

const FEEDBACK: readonly Recipe[] = [
  recipe('feedback.success', 'feedback', 'An action succeeded', [
    ...bars(['D5', 'A5'], 70, 150),
    ...bells(['D6'], 0, 260, { startMs: 140, gain: 0.5 }),
  ]),
  recipe('feedback.successSubtle', 'feedback', 'A quiet success', [
    ...bars(['A5'], 0, 110, { brightness: 0.6 }),
  ]),
  recipe('feedback.failure', 'feedback', 'An action failed', [
    ...softs(['A4', 'E4', 'B3'], 85, 150),
    cloth(90, 160, 1000, { gain: 0.6 }),
  ]),
  recipe('feedback.failureSubtle', 'feedback', 'A quiet failure', [
    ...softs(['E4'], 0, 100),
  ]),
  recipe('feedback.warning', 'feedback', 'Something needs attention', [
    ...softs(['E5', 'E5'], 110, 120),
  ]),
  recipe('feedback.error', 'feedback', 'An error occurred', [
    key(140, 60, 0, 0.8),
    ...softs(['F#4', 'D4'], 80, 130),
  ]),
  recipe('feedback.info', 'feedback', 'A neutral notice', [
    ...bells(['A5'], 0, 120, { gain: 0.8 }),
  ]),
  recipe('feedback.confirmation', 'feedback', 'A choice is confirmed', [
    ...bars(['A5', 'D6'], 65, 130),
  ]),
  recipe('feedback.cancel', 'feedback', 'An action is cancelled', [
    ...softs(['E4', 'D4'], 45, 80),
  ]),
  recipe('feedback.undo', 'feedback', 'A change is undone', [
    ...bars(['F#5', 'D5'], 55, 100),
  ]),
  recipe('feedback.retry', 'feedback', 'An action is tried again', [
    ...bars(['D5', 'E5'], 50, 90),
  ]),
];

export const INTERFACE_RECIPES: readonly Recipe[] = [
  ...NAVIGATION,
  ...FORMS,
  ...FEEDBACK,
];
