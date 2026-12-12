import { useRouter } from '@pkgs/ui-root-client-ts/app-router';
import type { JSX } from '@solidjs/web';
import {
  RouteStubScreenView,
  type RouteStubScreenViewProps,
} from './route-stub-screen-view';

export type RouteStubProps = Omit<
  RouteStubScreenViewProps,
  'onGoToSpaces' | 'onGoBack'
>;

/**
 * Wires `RouteStubScreenView`'s ways out to the router: replace with Spaces,
 * or back, when this app pushed the screen before it.
 */
export function RouteStub(props: RouteStubProps): JSX.Element {
  const router = useRouter();
  return (
    <RouteStubScreenView
      screenId={props.screenId}
      title={props.title}
      ancestors={props.ancestors}
      notFound={props.notFound}
      onGoToSpaces={() => router.replace('/')}
      onGoBack={router.canGoBack() ? () => router.back() : undefined}
    />
  );
}
