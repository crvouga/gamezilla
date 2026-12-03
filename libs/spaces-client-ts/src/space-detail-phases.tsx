import type { SpacePresence } from '@libs/spaces-shared-ts/resolve-space-presence';
import type { JSX } from '@solidjs/web';
import { Match, Switch } from 'solid-js';

export type SpaceDetailPhasesProps = {
  readonly presence: SpacePresence;
  /** The space's own screen; `live` once the viewer's session is open. */
  readonly stage: (live: () => boolean) => JSX.Element;
  readonly ended: JSX.Element;
  readonly join: JSX.Element;
};

/**
 * Which screen `/space/:id` shows. Finding out and being in the space are one
 * stage with a `live` flag, so the rows around it stay mounted between the
 * two and nothing blinks.
 */
export function SpaceDetailPhases(props: SpaceDetailPhasesProps): JSX.Element {
  const live = (): boolean => props.presence.status === 'active';
  const joinedEnded = (): boolean =>
    props.presence.status === 'join' && props.presence.ended;
  return (
    <Switch>
      <Match when={props.presence.status !== 'join'}>{props.stage(live)}</Match>
      <Match when={joinedEnded()}>{props.ended}</Match>
      <Match when={true}>{props.join}</Match>
    </Switch>
  );
}
