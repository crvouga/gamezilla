import { type HarnessAppBuilds, pageAppBuildScript } from './app-build';

type PageView = {
  evaluate(script: string): Promise<unknown>;
};

export type WebviewAppBuild = {
  readonly apply: () => Promise<void>;
  readonly stop: () => void;
};

export function webviewAppBuild(
  view: PageView,
  builds: HarnessAppBuilds,
  deviceId: string
): WebviewAppBuild {
  const apply = async () => {
    const build = builds.of(deviceId);
    if (build === 'outdated') await view.evaluate(pageAppBuildScript(build));
  };
  const stop = builds.watch(deviceId, async (build) => {
    await view.evaluate(pageAppBuildScript(build));
  });
  return { apply, stop };
}
