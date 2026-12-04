import type { Recipe } from './kit';
import { click, cloth, key, recipe, softs, swish } from './kit';

const NAVIGATION: readonly Recipe[] = [
  recipe('navigation.click', 'touch', 'Default button press', [
    cloth(120, 45, 700, { gain: 0.6 }),
    key(165, 44, 0, 0.75),
  ]),
  recipe('navigation.clickPrimary', 'touch', 'Primary call to action', [
    key(195, 52),
    cloth(140, 50, 800, { gain: 0.45 }),
    ...softs(['D5'], 0, 45, { startMs: 6, gain: 0.35 }),
  ]),
  recipe('navigation.clickSecondary', 'touch', 'Secondary or ghost button', [
    cloth(108, 44, 650, { gain: 0.65 }),
    key(145, 42, 0, 0.65),
  ]),
  recipe('navigation.clickDestructive', 'touch', 'Destructive action button', [
    key(120, 70),
    cloth(90, 80, 900, { gain: 0.6 }),
    click(2200, 0, 0.3),
  ]),
  recipe('navigation.tabSwitch', 'control', 'A tab becomes the selected one', [
    cloth(130, 55, 650, { gain: 0.9 }),
    key(155, 40, 0, 0.45),
  ]),
  recipe('navigation.pageForward', 'touch', 'Move to the next page', [
    swish(1200, 75, 22, { gain: 0.65 }),
    cloth(130, 42, 650, { gain: 0.45 }),
  ]),
  recipe('navigation.pageBack', 'touch', 'Move to the previous page', [
    swish(900, 75, 40, { gain: 0.65 }),
    cloth(105, 42, 600, { gain: 0.45 }),
  ]),
  recipe('navigation.back', 'touch', 'Go back one screen', [
    cloth(110, 46, 650, { gain: 0.75 }),
    key(135, 42, 0, 0.6),
  ]),
  recipe('navigation.forward', 'touch', 'Go forward one screen', [
    cloth(140, 42, 750, { gain: 0.7 }),
    key(175, 38, 0, 0.65),
  ]),
  recipe('navigation.modalOpen', 'control', 'A dialog opens', [
    swish(900, 140, 55, { gain: 0.6 }),
    cloth(130, 70, 650, { gain: 0.75 }),
  ]),
  recipe('navigation.modalClose', 'control', 'A dialog closes', [
    swish(680, 115, 25, { gain: 0.55 }),
    cloth(95, 65, 580, { gain: 0.75 }),
  ]),
  recipe('navigation.dropdownOpen', 'control', 'A menu opens', [
    swish(1050, 90, 35, { gain: 0.6 }),
    cloth(135, 50, 680, { gain: 0.7 }),
  ]),
  recipe('navigation.dropdownSelect', 'touch', 'A menu item is chosen', [
    cloth(130, 46, 700, { gain: 0.75 }),
    key(165, 42, 0, 0.6),
  ]),
  recipe('navigation.accordionExpand', 'control', 'A section expands', [
    swish(950, 110, 45, { gain: 0.6 }),
    cloth(125, 55, 650, { gain: 0.65 }),
  ]),
  recipe('navigation.accordionCollapse', 'control', 'A section collapses', [
    swish(720, 95, 25, { gain: 0.55 }),
    cloth(100, 52, 580, { gain: 0.65 }),
  ]),
];

const FORMS: readonly Recipe[] = [
  recipe('forms.checkboxOn', 'touch', 'A box is checked', [
    cloth(135, 42, 700, { gain: 0.6 }),
    key(185, 42, 0, 0.75),
  ]),
  recipe('forms.checkboxOff', 'touch', 'A box is cleared', [
    cloth(105, 42, 620, { gain: 0.65 }),
    key(135, 42, 0, 0.65),
  ]),
  recipe('forms.radioSelect', 'touch', 'A radio option is chosen', [
    cloth(130, 40, 680, { gain: 0.65 }),
    key(170, 38, 0, 0.7),
  ]),
  recipe('forms.toggleOn', 'control', 'A switch turns on', [
    cloth(135, 46, 700, { gain: 0.65 }),
    key(185, 44, 4, 0.75),
  ]),
  recipe('forms.toggleOff', 'control', 'A switch turns off', [
    cloth(105, 46, 620, { gain: 0.65 }),
    key(135, 44, 4, 0.7),
  ]),
  recipe('forms.sliderTick', 'touch', 'A slider passes a step', [
    click(3200, 0, 0.45),
    key(220, 20, 0, 0.65),
  ]),
  recipe('forms.sliderCommit', 'touch', 'A slider is released', [
    cloth(130, 44, 700, { gain: 0.65 }),
    key(175, 42, 0, 0.7),
  ]),
  recipe('forms.validationSuccess', 'control', 'A field passes its check', [
    cloth(130, 45, 700, { gain: 0.55 }),
    ...softs(['A4'], 0, 65, { startMs: 6, gain: 0.55 }),
  ]),
  recipe('forms.validationError', 'control', 'A field fails its check', [
    key(130, 60),
    ...softs(['F#4'], 0, 90, { gain: 0.8 }),
  ]),
  recipe('forms.pickerOpen', 'control', 'A picker opens', [
    swish(1000, 100, 40, { gain: 0.6 }),
    cloth(130, 52, 650, { gain: 0.7 }),
  ]),
  recipe('forms.pickerSelect', 'control', 'A picker value is chosen', [
    cloth(135, 46, 700, { gain: 0.65 }),
    key(175, 42, 0, 0.7),
  ]),
  recipe('forms.stepperUp', 'touch', 'A value steps up', [
    cloth(140, 38, 700, { gain: 0.6 }),
    key(185, 38, 0, 0.7),
  ]),
  recipe('forms.stepperDown', 'touch', 'A value steps down', [
    cloth(110, 38, 620, { gain: 0.6 }),
    key(140, 38, 0, 0.7),
  ]),
];

const FEEDBACK: readonly Recipe[] = [
  recipe('feedback.success', 'feedback', 'An action succeeded', [
    cloth(135, 50, 700, { gain: 0.65 }),
    ...softs(['D4', 'A4'], 45, 70, { startMs: 8, gain: 0.6 }),
  ]),
  recipe('feedback.successSubtle', 'feedback', 'A quiet success', [
    cloth(130, 45, 700, { gain: 0.6 }),
    ...softs(['A4'], 0, 65, { startMs: 6, gain: 0.55 }),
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
    cloth(120, 45, 650, { gain: 0.5 }),
    ...softs(['E4'], 0, 90, { startMs: 6, gain: 0.65 }),
  ]),
  recipe('feedback.confirmation', 'feedback', 'A choice is confirmed', [
    key(175, 45),
    cloth(125, 48, 700, { gain: 0.55 }),
    ...softs(['A4'], 0, 70, { startMs: 8, gain: 0.5 }),
  ]),
  recipe('feedback.cancel', 'feedback', 'An action is cancelled', [
    cloth(100, 55, 600, { gain: 0.6 }),
    ...softs(['E4', 'D4'], 45, 65, { startMs: 6, gain: 0.65 }),
  ]),
  recipe('feedback.retry', 'feedback', 'An action is tried again', [
    key(170, 44),
    ...softs(['E4'], 0, 65, { startMs: 8, gain: 0.55 }),
  ]),
];

export const INTERFACE_RECIPES: readonly Recipe[] = [
  ...NAVIGATION,
  ...FORMS,
  ...FEEDBACK,
];
