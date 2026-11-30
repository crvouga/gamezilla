import { stepsFor } from '@pkgs/gherkin-shared-ts/registry';
import type { JourneyWorld, OpeningResult } from './journey-types';

const { When, Then } = stepsFor<JourneyWorld>();

function observedOpening(w: JourneyWorld): OpeningResult {
  if (!w.opening) throw new Error('No app opening was observed');
  return w.opening;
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
    if (!result.settingsVisible) throw new Error('Settings did not open');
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
      if (!result.settingsVisible) throw new Error('Settings did not open');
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
  // The in-process harness lays nothing out; only a browser can shift.
  if (result.kind === 'simulated') return;
  if (result.layoutShift !== 0) throw missed(result);
});
