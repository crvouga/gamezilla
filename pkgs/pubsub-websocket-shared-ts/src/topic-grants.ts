/**
 * Which wanted topics a connection may subscribe to, given the topics the
 * hub granted it when it connected.
 *
 * Grants are decided once per connection, from the stored rows, so a topic
 * the person was given after connecting (a newly joined room) is not among
 * them. Asking the hub for it would only be refused; reconnecting with the
 * same answer would do it again forever. Instead:
 *
 * - a topic the grants name is subscribed;
 * - a topic wanted when the connection opened, and not granted, is left
 *   out: the fresh answer was no, so the connection stays as it is;
 * - a topic wanted only after the connection opened, and not granted, asks
 *   for a fresh connection once (a newly joined room arrives that way).
 *
 * Interest dropped and taken up again earns one more fresh answer.
 * Grants that name no topics grant everything (a service connection).
 */
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';

/** What to do with a topic wanted while a session is up. */
export type TopicDecision = 'subscribe' | 'withhold' | 'reauthorize';

export class TopicGrants {
  private granted: ReadonlySet<Topic> | null = null;
  private readonly refused = new Set<Topic>();

  /**
   * Fresh credentials arrived. `wantedAtFetch` is what was wanted when they
   * were asked for; each of those they do not grant is refused.
   */
  afterAuthorization(
    granted: readonly Topic[] | undefined,
    wantedAtFetch: readonly Topic[]
  ): void {
    this.granted = granted === undefined ? null : new Set(granted);
    this.refused.clear();
    for (const topic of wantedAtFetch) {
      if (!this.isGranted(topic)) this.refused.add(topic);
    }
  }

  /** Whether the current credentials list their topics (null grants all). */
  namesTopics(): boolean {
    return this.granted !== null;
  }

  isGranted(topic: Topic): boolean {
    return this.granted === null || this.granted.has(topic);
  }

  /** Topics wanted now and granted, to subscribe on connect. */
  subscribable(wanted: readonly Topic[]): Topic[] {
    return wanted.filter((topic) => this.isGranted(topic));
  }

  /** Topics wanted now that the current credentials were never asked about. */
  unasked(wanted: readonly Topic[]): Topic[] {
    return wanted.filter(
      (topic) => !this.isGranted(topic) && !this.refused.has(topic)
    );
  }

  /** Topics wanted now that fresh credentials did not grant. */
  withheld(wanted: readonly Topic[]): Topic[] {
    return wanted.filter((topic) => this.refused.has(topic));
  }

  decide(topic: Topic): TopicDecision {
    if (this.isGranted(topic)) return 'subscribe';
    return this.refused.has(topic) ? 'withhold' : 'reauthorize';
  }

  /** Nothing wants `topic` any more; wanting it again asks afresh. */
  forget(topic: Topic): void {
    this.refused.delete(topic);
  }
}
