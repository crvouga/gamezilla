// @io-wall-ok platform

import type { MotionPreferencePort } from '@pkgs/device-shared-ts/motion-preference';
import { createMotionPreference } from '@pkgs/device-shared-ts/motion-preference';

export function wallWebMotionPreference(): MotionPreferencePort {
  const query = window.matchMedia('(prefers-reduced-motion: reduce)');
  return {
    reduced: () => query.matches,
    subscribe: (listener) => {
      const changed = () => listener(query.matches);
      query.addEventListener('change', changed);
      return () => query.removeEventListener('change', changed);
    },
  };
}

export function controllableWebMotionPreference() {
  const source = wallWebMotionPreference();
  const preference = createMotionPreference(source.reduced());
  source.subscribe(preference.setReduced);
  return preference;
}
