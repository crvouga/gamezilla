import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';

export function clientConfigTopic(): Topic {
  return 'system:client_config';
}

export function clientConfigChannels(): Topic[] {
  return [clientConfigTopic()];
}
