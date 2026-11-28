import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type {
  PubSub,
  PubSubStatus,
} from '@pkgs/pubsub-root-shared-ts/interface';
import {
  decodePayload,
  encodePayload,
} from '@pkgs/pubsub-root-shared-ts/payload';
import { PubSubClosedError } from '@pkgs/pubsub-root-shared-ts/pubsub-closed-error';
import { PubSubPublishError } from '@pkgs/pubsub-root-shared-ts/pubsub-publish-error';
import type { Topic } from '@pkgs/pubsub-root-shared-ts/topic';
import { assertValidTopic } from '@pkgs/pubsub-root-shared-ts/topic';
import { deferredModule } from '@pkgs/async-root-shared-ts/deferred';
import type { IClientOptions, MqttClient } from 'mqtt';
import { rememberMqttClientId } from './mqtt-client-id';
import {
  isRefusalCode,
  MqttPublishRefusedError,
} from './mqtt-publish-refused-error';
import { fullJitterDelayMs } from './reconnect-backoff';
import { TopicGrants } from './topic-grants';

type Handler = (data: unknown) => void;

/**
 * The MQTT client library loads when the first connection opens, after
 * the credentials it waits for anyway, so it is not part of a page's first
 * load. A failed load is a failed connect: retried on the reconnect timer.
 */
const MQTT = deferredModule(() => import('mqtt'));

export type MqttAuthFn = () => Promise<{
  username: string;
  password: string;
  /**
   * The topics these credentials grant. When given, only those are
   * subscribed, so one topic the broker would refuse never ends the session.
   */
  topics?: readonly Topic[] | undefined;
}>;

export type MqttConnectFn = (url: string, opts: IClientOptions) => MqttClient;

/** MQTT QoS for publish + subscribe (offline session queues require QoS 1+). */
export const MQTT_PUBSUB_QOS = 1 as const;

/** Broker session lifetime after disconnect, in seconds. */
export const MQTT_SESSION_EXPIRY_SEC = 600;

export type MqttPubSubOptions = {
  url: string;
  auth: MqttAuthFn;
  /** Stable MQTT client id reused across reconnects to resume its broker session. */
  clientIdPrefix: string;
  /** Injectable timers for reconnect delay. */
  timers: Timers;
  /** Injectable RNG for reconnect jitter. */
  random: () => number;
  /** Receives connect / transport / contained-handler warnings. */
  logger: Logger;
  reconnect?: { baseMs?: number; maxMs?: number };
  keepaliveSec?: number;
  /** MQTT protocol version; Aedes currently requires 3.1.1. */
  protocolVersion?: 4 | 5;
  /** Injectable for unit tests. Defaults to `mqtt.connect`, loaded on first connect. */
  connectFn?: MqttConnectFn;
  /**
   * Logical topic → broker topic. Identity, except on AWS IoT where `:`
   * would split a topic ARN. Must be injective: inbound messages are matched
   * by comparing the wire topic back to each logical subscription.
   */
  toWireTopic?: (topic: string) => string;
};

export function createMqttPubSub(options: MqttPubSubOptions): PubSub {
  return new MqttPubSub(options);
}

class MqttPubSub implements PubSub {
  private readonly url: string;
  private readonly auth: MqttAuthFn;
  private readonly clientId: string;
  private readonly baseMs: number;
  private readonly maxMs: number;
  private readonly keepaliveSec: number;
  private readonly protocolVersion: 4 | 5;
  private readonly connectFn: MqttConnectFn | undefined;
  private readonly toWireTopic: (topic: string) => string;
  private readonly timers: Timers;
  private readonly random: () => number;
  private readonly logger: Logger;

  private client: MqttClient | null = null;
  private currentStatus: PubSubStatus = 'connecting';
  private closed = false;
  private reconnectAttempt = 0;
  private reconnectTimer: unknown | null = null;
  private readonly topics = new Map<Topic, Set<Handler>>();
  private readonly pendingSubscriptions = new Map<Topic, number>();
  private readonly grants = new TopicGrants();
  private subscriptionSerial = 0;
  private readonly statusListeners = new Set<(s: PubSubStatus) => void>();
  private connectWaiters = new Set<() => void>();

  constructor(options: MqttPubSubOptions) {
    this.url = options.url;
    this.auth = options.auth;
    this.clientId = options.clientIdPrefix;
    this.baseMs = options.reconnect?.baseMs ?? 500;
    this.maxMs = options.reconnect?.maxMs ?? 30_000;
    this.keepaliveSec = options.keepaliveSec ?? 30;
    this.protocolVersion = options.protocolVersion ?? 5;
    this.connectFn = options.connectFn;
    this.toWireTopic = options.toWireTopic ?? ((topic) => topic);
    this.timers = options.timers;
    this.random = options.random;
    this.logger = options.logger;
    rememberMqttClientId(this, this.clientId);
    void this.openConnection();
  }

  async publish(topic: Topic, data: unknown): Promise<void> {
    this.assertOpen();
    assertValidTopic(topic);
    const payload = encodePayload(data);
    await this.waitUntilConnected();
    const client = this.requireClient();
    // A topic the credentials do not grant is never sent: the broker would
    // refuse it, and reconnecting for a fresh answer took the whole session
    // (every subscription, every multiplayer command) down with it.
    if (!this.grants.isGranted(topic)) {
      throw new PubSubPublishError(
        `Publish error: ${topic} is not granted by this session's credentials`
      );
    }
    try {
      await publishQos1(client, this.toWireTopic(topic), payload);
    } catch (error) {
      // A refusal the broker answered over a live connection (an MQTT 5
      // reason code) leaves that connection healthy. Only credentials that
      // name no topics may be stale enough for a fresh answer to help.
      const refusal = error instanceof MqttPublishRefusedError;
      const reconnect = !refusal || !this.grants.namesTopics();
      if (reconnect && !this.closed && this.client === client) {
        this.scheduleReconnect();
      }
      throw error;
    }
  }

  subscribe(topic: Topic, handler: Handler): () => void {
    this.assertOpen();
    assertValidTopic(topic);
    let set = this.topics.get(topic);
    const isFirst = !set;
    if (!set) {
      set = new Set();
      this.topics.set(topic, set);
    }
    set.add(handler);
    if (isFirst && this.client?.connected) {
      this.subscribeWanted(this.client, topic);
    }
    return () => this.unsubscribeHandler(topic, handler);
  }

  status(): PubSubStatus {
    return this.closed ? 'down' : this.currentStatus;
  }

  onStatus(cb: (s: PubSubStatus) => void): () => void {
    if (this.closed) return () => undefined;
    this.statusListeners.add(cb);
    return () => {
      this.statusListeners.delete(cb);
    };
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.clearReconnectTimer();
    this.topics.clear();
    this.pendingSubscriptions.clear();
    this.statusListeners.clear();
    this.setStatus('down');
    const client = this.client;
    this.client = null;
    // Explicitly discard the broker session; reconnects retain it instead.
    client?.end(false, {
      reasonCode: 0,
      properties: { sessionExpiryInterval: 0 },
    });
    this.flushConnectWaiters();
  }

  private unsubscribeHandler(topic: Topic, handler: Handler): void {
    const set = this.topics.get(topic);
    if (!set) return;
    set.delete(handler);
    if (set.size > 0) return;
    this.topics.delete(topic);
    this.pendingSubscriptions.delete(topic);
    this.grants.forget(topic);
    if (this.client?.connected) {
      this.client.unsubscribe(this.toWireTopic(topic));
      this.markSubscriptionReady(this.client);
    }
  }

  private async openConnection(): Promise<void> {
    if (this.closed) return;
    this.setStatus('connecting');
    try {
      const wantedAtFetch = [...this.topics.keys()];
      const creds = await this.auth();
      const connect =
        this.connectFn ?? (await MQTT.load()).default.connect;
      if (this.closed) return;
      this.grants.afterAuthorization(creds.topics, wantedAtFetch);
      const clientOptions: IClientOptions = {
        clientId: this.clientId,
        username: creds.username,
        password: creds.password,
        clean: false,
        reconnectPeriod: 0,
        keepalive: this.keepaliveSec,
        protocolVersion: this.protocolVersion,
        ...(this.protocolVersion === 5
          ? {
              properties: {
                sessionExpiryInterval: MQTT_SESSION_EXPIRY_SEC,
              },
            }
          : {}),
      };
      const client = connect(this.url, clientOptions);
      this.client = client;
      this.wireClient(client);
    } catch (err) {
      this.logger.warn('connect failed', { error: String(err) });
      this.setStatus('down');
      this.scheduleReconnect();
    }
  }

  private wireClient(client: MqttClient): void {
    client.on('connect', () => {
      if (this.closed || this.client !== client) return;
      this.pendingSubscriptions.clear();
      this.subscribeGranted(client);
    });
    client.on('close', () => {
      if (this.closed || this.client !== client) return;
      this.setStatus('down');
      this.scheduleReconnect();
    });
    client.on('offline', () => {
      if (this.closed || this.client !== client) return;
      this.setStatus('down');
    });
    client.on('message', (topic, buf) => {
      this.dispatchMessage(topic, buf.toString('utf8'));
    });
    client.on('error', (err) => {
      this.logger.warn('mqtt error', { error: String(err) });
    });
  }

  /**
   * On connect: every wanted topic the credentials grant. A topic they were
   * asked about and refused is left out (said once); one wanted since they
   * were fetched asks for fresh credentials.
   */
  private subscribeGranted(client: MqttClient): void {
    const wanted = [...this.topics.keys()];
    const withheld = this.grants.withheld(wanted);
    if (withheld.length > 0) {
      this.logger.debug('topics not granted; left out of the session', {
        topics: withheld,
      });
    }
    this.subscribeTopics(client, this.grants.subscribable(wanted));
    if (this.grants.unasked(wanted).length > 0) this.scheduleReconnect();
  }

  /** A topic first wanted while connected. */
  private subscribeWanted(client: MqttClient, topic: Topic): void {
    const decision = this.grants.decide(topic);
    if (decision === 'subscribe') {
      this.subscribeTopics(client, [topic]);
    } else if (decision === 'reauthorize') {
      this.scheduleReconnect();
    } else {
      this.logger.debug('topics not granted; left out of the session', {
        topics: [topic],
      });
    }
  }

  private subscribeTopics(client: MqttClient, topics: readonly Topic[]): void {
    const requests = topics.map((topic) => ({
      topic,
      serial: ++this.subscriptionSerial,
    }));
    // Register the entire batch before synchronous broker callbacks can run.
    for (const request of requests)
      this.pendingSubscriptions.set(request.topic, request.serial);
    this.setStatus('connecting');
    for (const request of requests)
      this.sendSubscription(client, request.topic, request.serial);
    this.markSubscriptionReady(client);
  }

  private sendSubscription(
    client: MqttClient,
    topic: Topic,
    serial: number
  ): void {
    client.subscribe(
      this.toWireTopic(topic),
      { qos: MQTT_PUBSUB_QOS },
      (error, grants) => {
        if (
          this.closed ||
          this.client !== client ||
          this.pendingSubscriptions.get(topic) !== serial
        )
          return;
        if (error || !grants?.every((grant) => grant.qos < 128)) {
          // The refusal ends the session, so the rest of its batch fails with
          // it: say so once per attempt, not once per topic.
          if (this.reconnectTimer === null) {
            this.logger.warn(
              'subscription rejected; refreshing authorization',
              { topic, pending: this.pendingSubscriptions.size }
            );
          }
          this.scheduleReconnect();
          return;
        }
        this.pendingSubscriptions.delete(topic);
        this.markSubscriptionReady(client);
      }
    );
  }

  private markSubscriptionReady(client: MqttClient): void {
    if (
      this.closed ||
      this.client !== client ||
      !client.connected ||
      this.pendingSubscriptions.size > 0 ||
      this.reconnectTimer !== null
    )
      return;
    // Only a session the broker accepted whole starts the backoff over. One
    // that connects and has a topic refused would otherwise retry at the
    // shortest delay forever.
    this.reconnectAttempt = 0;
    // A connected signal must follow SUBACK, so consumers can repair a
    // snapshot read before the broker began delivering the desired topics.
    this.setStatus('connected');
    if (this.currentStatus === 'connected') this.flushConnectWaiters();
  }

  private logicalTopic(wireTopic: string): Topic | undefined {
    for (const topic of this.topics.keys()) {
      if (this.toWireTopic(topic) === wireTopic) return topic;
    }
    return undefined;
  }

  private dispatchMessage(wireTopic: string, raw: string): void {
    const data = decodePayload(raw, this.logger);
    if (data === undefined) return;
    const topic = this.logicalTopic(wireTopic);
    if (topic === undefined) return;
    const set = this.topics.get(topic);
    if (!set) return;
    for (const handler of [...set]) {
      try {
        handler(data);
      } catch (err) {
        this.logger.warn('handler error contained', { error: String(err) });
      }
    }
  }

  private scheduleReconnect(): void {
    if (this.closed || this.reconnectTimer) return;
    const delay = fullJitterDelayMs(
      this.reconnectAttempt,
      this.baseMs,
      this.maxMs,
      this.random
    );
    this.reconnectAttempt += 1;
    this.setStatus('connecting');
    this.reconnectTimer = this.timers.setTimeout(() => {
      this.reconnectTimer = null;
      const old = this.client;
      this.client = null;
      // Force-drop without sending expiry 0, preserving the broker session.
      old?.end(true);
      void this.openConnection();
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (!this.reconnectTimer) return;
    this.timers.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private setStatus(next: PubSubStatus): void {
    if (this.currentStatus === next) return;
    this.currentStatus = next;
    for (const cb of [...this.statusListeners]) {
      try {
        cb(next);
      } catch (err) {
        this.logger.warn('onStatus error contained', { error: String(err) });
      }
    }
  }

  private waitUntilConnected(): Promise<void> {
    if (this.closed) return Promise.reject(new PubSubClosedError());
    if (this.client?.connected && this.currentStatus === 'connected')
      return Promise.resolve();
    return new Promise((resolve, reject) => {
      const finish = () => {
        this.connectWaiters.delete(finish);
        if (this.closed) reject(new PubSubClosedError());
        else resolve();
      };
      this.connectWaiters.add(finish);
    });
  }

  private flushConnectWaiters(): void {
    for (const w of [...this.connectWaiters]) w();
    this.connectWaiters.clear();
  }

  private requireClient(): MqttClient {
    if (!this.client?.connected) {
      throw new PubSubPublishError('PubSub MQTT client is not connected');
    }
    return this.client;
  }

  private assertOpen(): void {
    if (this.closed) throw new PubSubClosedError();
  }
}

function publishQos1(
  client: MqttClient,
  topic: string,
  payload: string
): Promise<void> {
  return new Promise((resolve, reject) => {
    client.publish(
      topic,
      payload,
      { qos: MQTT_PUBSUB_QOS, retain: false },
      (err) => {
        if (err) {
          const message =
            err instanceof Error ? err.message : 'MQTT publish failed';
          reject(
            isRefusalCode(reasonCodeOf(err))
              ? new MqttPublishRefusedError(message)
              : new PubSubPublishError(message)
          );
        } else {
          resolve();
        }
      }
    );
  });
}

/** The MQTT 5 reason code a broker refused with, if it sent one. */
function reasonCodeOf(err: unknown): number | undefined {
  if (typeof err !== 'object' || err === null || !('code' in err)) {
    return undefined;
  }
  const { code } = err;
  return typeof code === 'number' ? code : undefined;
}
