import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';

export type TopicDecision = 'subscribe' | 'withhold' | 'reauthorize';

export class TopicGrants {
  private granted: ReadonlySet<Topic> | null = null;
  private readonly refused = new Set<Topic>();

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

  namesTopics(): boolean {
    return this.granted !== null;
  }

  isGranted(topic: Topic): boolean {
    return this.granted === null || this.granted.has(topic);
  }

  subscribable(wanted: readonly Topic[]): Topic[] {
    return wanted.filter((topic) => this.isGranted(topic));
  }

  unasked(wanted: readonly Topic[]): Topic[] {
    return wanted.filter(
      (topic) => !this.isGranted(topic) && !this.refused.has(topic)
    );
  }

  withheld(wanted: readonly Topic[]): Topic[] {
    return wanted.filter((topic) => this.refused.has(topic));
  }

  decide(topic: Topic): TopicDecision {
    if (this.isGranted(topic)) return 'subscribe';
    return this.refused.has(topic) ? 'withhold' : 'reauthorize';
  }

  forget(topic: Topic): void {
    this.refused.delete(topic);
  }
}
