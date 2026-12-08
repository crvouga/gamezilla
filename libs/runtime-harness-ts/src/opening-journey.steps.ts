import { stepsFor } from '@pkgs/gherkin-shared-ts/registry';
import type {
  JourneyWorld,
  OpeningResult,
  ScreensOpening,
} from './journey-types';
import { movedScreens } from './moved-screens';

const { When, Then } = stepsFor<JourneyWorld>();

function observedOpening(w: JourneyWorld): OpeningResult {
  if (!w.opening) throw new Error('No app opening was observed');
  return w.opening;
}

function observedScreens(w: JourneyWorld): ScreensOpening {
  if (!w.screens) throw new Error('No screens were reopened');
  return w.screens;
}

function missed(result: OpeningResult): Error {
  return new Error(`Opening missed its objective: ${JSON.stringify(result)}`);
}

When('they open the app and choose Settings', async (w) => {
  w.opening = await w.journey.openAndChooseSettings();
});

Then('they can open Settings without seeing an opening screen', (w) => {
  const result = observedOpening(w);
  if (result.kind === 'simulated') {
    if (!result.settingsVisible || result.spinnerShown) throw missed(result);
    return;
  }
  if (
    result.settingsAtMs === null ||
    result.spinnerAtMs !== null ||
    !result.runtimeSettingsVisible
  )
    throw missed(result);
});

Then(
  'they can open Settings in under one second without seeing an opening screen',
  (w) => {
    const result = observedOpening(w);
    if (result.kind === 'simulated') {
      if (
        !result.settingsVisible ||
        result.spinnerShown ||
        result.settingsAtMs >= 1000
      )
        throw missed(result);
      return;
    }
    if (
      result.settingsAtMs === null ||
      result.settingsAtMs >= 1000 ||
      result.spinnerAtMs !== null ||
      !result.runtimeSettingsVisible
    )
      throw missed(result);
  }
);

Then('nothing on screen moved while the app opened', (w) => {
  const result = observedOpening(w);
  if (result.kind === 'simulated') return;
  if (result.layoutShift !== 0) throw missed(result);
});

When('they reopen each screen of the app', async (w) => {
  w.screens = await w.journey.reopenEachScreen();
});

Then('nothing on any screen moved while it opened', (w) => {
  const result = observedScreens(w);
  if (result.kind === 'simulated') {
    if (result.screens.length === 0) throw new Error('The app has no screens');
    const unsettled = result.screens
      .filter((screen) => !screen.settled)
      .map((screen) => screen.path);
    if (unsettled.length > 0)
      throw new Error(
        `Screens that did not settle while reopening: ${JSON.stringify(unsettled)}`
      );
    return;
  }
  const moved = movedScreens(result.openings);
  if (result.openings.length === 0 || moved.length > 0)
    throw new Error(
      `Screens that moved while opening: ${JSON.stringify(moved)}`
    );
});
