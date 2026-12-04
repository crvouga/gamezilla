import { useDenialView } from '@libs/permissions-client-ts/denial-surface';
import { DefineBackButton } from '@libs/spaces-client-ts/spaces-nav-context';
import { placeBehind } from '@pkgs/turn-game-client-ts/screen-places';
import {
  type ScreenPlaceNavigation,
  useScreenPlace,
} from '@pkgs/turn-game-client-ts/use-screen-place';
import { useNavigationState } from '@pkgs/ui-root-client-ts/app-router';
import { LoadingState } from '@pkgs/ui-root-client-ts/loading-state';
import type { Href } from '@pkgs/ui-root-shared-ts/href';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createMemo,
  createSignal,
  onFlush,
  Show,
  untrack,
} from 'solid-js';
import type {
  CatalogueLoad,
  CatalogueLoadClient,
} from './catalogue-load-client';
import {
  CATALOGUE_LOAD_PLACES,
  type CatalogueLoadPlace,
  type CatalogueLoadStage,
  catalogueLoadLink,
  catalogueLoadStage,
  catalogueSourceStatus,
} from './catalogue-load-places';
import { CatalogueLoadScreenView } from './catalogue-load-screen-view';
import type {
  CatalogueLoadFrameView,
  CatalogueSourceView,
} from './catalogue-load-view';

export type CatalogueLoadFrame =
  | {
      readonly kind: 'space';
      readonly onLeave: () => void;
      readonly leaveLabel?: string | undefined;
    }
  | {
      readonly kind: 'route';
      readonly parent: { readonly name: JSX.Element; readonly href: Href };
    };

export type CatalogueLoadScreenProps = {
  readonly client: CatalogueLoadClient;
  readonly frame: CatalogueLoadFrame;
};

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function useCatalogueSource(
  load: CatalogueLoad,
  nav: ScreenPlaceNavigation<CatalogueLoadPlace>
): {
  readonly source: Accessor<CatalogueSourceView>;
  readonly save: () => Promise<void>;
} {
  const [saveError, setSaveError] = createSignal((): string | null => {
    load.chosenFile();
    return null;
  });
  const source = createMemo((): CatalogueSourceView => {
    const check = load.source();
    const chosen = load.chosenFile();
    return {
      status: catalogueSourceStatus({
        known: check.known,
        checking: check.checking,
        failed: check.error !== null,
        saved: check.filename !== null,
        chosen: chosen !== null,
        uploading: load.upload() !== null,
      }),
      filename: check.filename,
      chosen: chosen?.name ?? null,
      checkError: check.error,
      saveError: saveError(),
      upload: load.upload(),
    };
  });
  const save = async (): Promise<void> => {
    setSaveError(null);
    try {
      const saving = load.save();
      onFlush(() => {
        if (load.upload() !== null) nav.home();
      });
      await saving;
    } catch (cause) {
      setSaveError(message(cause));
      nav.open({ screen: 'source' });
      throw cause;
    }
  };
  return { source, save };
}

function useLoadStage(load: CatalogueLoad): Accessor<CatalogueLoadStage> {
  return createMemo(() =>
    catalogueLoadStage({
      allowed: load.decision().allowed,
      uploading: load.upload() !== null,
      job: load.job()?.status ?? null,
    })
  );
}

function loadFrameView(
  frame: CatalogueLoadFrame,
  nav: ScreenPlaceNavigation<CatalogueLoadPlace>
): CatalogueLoadFrameView {
  return frame.kind === 'route'
    ? { kind: 'routed', parent: frame.parent, onBack: nav.back }
    : { kind: 'embedded' };
}

function LoadBackButton(props: {
  frame: CatalogueLoadFrame;
  nav: ScreenPlaceNavigation<CatalogueLoadPlace>;
  leaves: Accessor<boolean>;
}): JSX.Element {
  return (
    <Show when={props.frame.kind === 'space' ? props.frame : null} keyed>
      {(space) => (
        <DefineBackButton
          onPress={() => {
            if (!props.nav.back()) space.onLeave();
          }}
          label={props.leaves() ? space.leaveLabel : undefined}
        />
      )}
    </Show>
  );
}

/**
 * The platform's catalogue loader for one game: reads the game's facts
 * (`client.useLoad`), derives the stage, keeps this device's place and
 * renders `CatalogueLoadScreenView`. Back steps to the hub from the place
 * behind it and leaves the loader from a stage's home.
 */
export function CatalogueLoadScreen(
  props: CatalogueLoadScreenProps
): JSX.Element {
  const load = untrack(() => props.client.useLoad());
  const stage = useLoadStage(load);
  const nav = useScreenPlace(
    CATALOGUE_LOAD_PLACES,
    stage,
    useNavigationState('catalogue-load-place')
  );
  const denial = useDenialView({
    get decision() {
      return load.decision();
    },
  });
  const file = useCatalogueSource(load, nav);
  const leaves = createMemo(
    () => placeBehind(CATALOGUE_LOAD_PLACES, stage(), nav.place()) === null
  );
  const frame = createMemo(() => loadFrameView(props.frame, nav));
  return (
    <>
      <LoadBackButton frame={props.frame} nav={nav} leaves={leaves} />
      <Show when={!load.loading()} fallback={<LoadingState />}>
        <CatalogueLoadScreenView
          frame={frame()}
          copy={props.client.copy}
          stage={stage()}
          place={nav.place()}
          onOpen={nav.open}
          link={catalogueLoadLink({
            online: load.online(),
            ready: load.ready(),
          })}
          denial={stage() === 'denied' ? denial() : undefined}
          pool={load.pool()}
          job={load.job()}
          source={file.source()}
          onSelectFile={load.selectFile}
          onSave={file.save}
          onRecheck={load.recheck}
          onStart={load.start}
          onStop={load.stop}
        />
      </Show>
    </>
  );
}
