import { useAfterOpeningReveal } from '@libs/app-env-client-ts/opening-reveal-context';
import { deferredModule } from '@libs/app-root-client-ts/create-client';
import type { JSX } from '@solidjs/web';
import { type Component, createSignal, onSettled, Show } from 'solid-js';

type ReporterComponent = Component<{ readonly children: JSX.Element }>;
type LoadedReporter = { readonly component: ReporterComponent };

const LIVE_REPORTER = deferredModule(
  () => import('@libs/observatory-client-ts/live-session-reporter')
);

function currentReporter(): LoadedReporter | null {
  const loaded = LIVE_REPORTER.peek();
  return loaded === undefined
    ? null
    : { component: loaded.LiveSessionReporter };
}

export function prefetchLiveSessionReporter(): Promise<void> {
  return LIVE_REPORTER.load().then(() => undefined);
}

export function DeferredLiveSessionReporter(props: {
  readonly children: JSX.Element;
}): JSX.Element {
  const afterReveal = useAfterOpeningReveal();
  const [reporter, setReporter] = createSignal<LoadedReporter | null>(
    currentReporter()
  );
  onSettled(() => {
    const start = (): void => {
      void LIVE_REPORTER.load()
        .then((mod) => setReporter({ component: mod.LiveSessionReporter }))
        .catch(() => undefined);
    };
    if (afterReveal === null) start();
    else afterReveal(start);
  });
  return (
    <>
      <Show when={reporter()} keyed>
        {(loaded) => <loaded.component>{null}</loaded.component>}
      </Show>
      {props.children}
    </>
  );
}
