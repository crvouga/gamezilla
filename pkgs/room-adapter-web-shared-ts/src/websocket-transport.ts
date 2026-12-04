// @io-wall-ok network
import { Assert } from '@pkgs/assert-root-shared-ts/assert';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type {
  ClientTransport,
  ClientTransportHandlers,
} from '@pkgs/room-root-shared-ts/transport';
import type { Random } from '@pkgs/uuid-shared-ts/create-id';
import { closeRoomSocket } from './close-room-socket';
import type { HeartbeatState } from './heartbeat';
import {
  acknowledgeHeartbeat,
  clearHeartbeat,
  isPongWire,
  probeHeartbeat,
  raceWithTimeout,
  startHeartbeat,
} from './heartbeat';
import { ReconnectSchedule } from './reconnect-schedule';

const crash: Assert = Assert.crash();

export type WebSocketRoomTransportOptions = {
  url: string | (() => string | Promise<string>);
  reconnectBaseMs?: number;
  reconnectMaxMs?: number;
  reconnectJitterMs?: number;
  heartbeatMs?: number;
  heartbeatTimeoutMs?: number;
  urlResolveTimeoutMs?: number;
  timers: Timers;
  clock: Clock;
  onRoundTrip: (milliseconds: number) => void;
  random: Random;
};

type CloseOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: unknown };

function closeSocketBestEffort(
  socket: WebSocket,
  reason: string
): CloseOutcome {
  try {
    closeRoomSocket(socket, reason);
    return { ok: true };
  } catch (error: unknown) {
    return { ok: false, error };
  }
}

export class WebSocketRoomTransport implements ClientTransport {
  private readonly urlOption: string | (() => string | Promise<string>);
  private readonly heartbeatMs: number;
  private readonly heartbeatTimeoutMs: number;
  private readonly urlResolveTimeoutMs: number;
  private readonly timers: Timers;
  private readonly clock: Clock;
  private readonly onRoundTrip: (milliseconds: number) => void;
  private readonly reconnectSchedule: ReconnectSchedule;

  private socket: WebSocket | null = null;
  private destroyed = false;
  private openGeneration = 0;
  private lastResolvedUrl = '';
  private messageHandlers = new Set<(raw: unknown) => void>();
  private readonly decoder = new TextDecoder();
  private handlerSets: ClientTransportHandlers[] = [];
  private readonly heartbeat: HeartbeatState = {
    interval: null,
    timeout: null,
    sentAt: null,
  };

  constructor(options: WebSocketRoomTransportOptions) {
    if (typeof options.url === 'string') {
      crash.nonEmptyString(options.url, 'WebSocketRoomTransport url required');
      this.lastResolvedUrl = options.url;
    }
    this.urlOption = options.url;
    this.heartbeatMs = options.heartbeatMs ?? 20_000;
    this.heartbeatTimeoutMs = options.heartbeatTimeoutMs ?? 8_000;
    this.urlResolveTimeoutMs = options.urlResolveTimeoutMs ?? 10_000;
    this.timers = options.timers;
    this.clock = options.clock;
    this.onRoundTrip = options.onRoundTrip;
    this.reconnectSchedule = new ReconnectSchedule({
      baseMs: options.reconnectBaseMs ?? 500,
      maxMs: options.reconnectMaxMs ?? 30_000,
      jitterMs: options.reconnectJitterMs ?? 250,
      timers: options.timers,
      random: options.random,
      onDue: () => this.onReconnectDue(),
    });
  }

  get url(): string {
    return this.lastResolvedUrl;
  }

  private async resolveUrl(): Promise<string> {
    const resolved =
      typeof this.urlOption === 'function'
        ? await raceWithTimeout(
            Promise.resolve(this.urlOption()),
            this.urlResolveTimeoutMs,
            'WebSocketRoomTransport url resolve',
            this.timers
          )
        : this.urlOption;
    crash.nonEmptyString(resolved, 'WebSocketRoomTransport url required');
    this.lastResolvedUrl = resolved;
    return resolved;
  }

  get isConnected(): boolean {
    if (typeof WebSocket === 'undefined') return false;
    return this.socket !== null && this.socket.readyState === WebSocket.OPEN;
  }

  connect(): void {
    if (this.destroyed) return;
    if (typeof WebSocket === 'undefined') {
      throw new Error('WebSocket global is not available');
    }
    this.openSocket();
  }

  sendJson(payload: unknown): void {
    const s = this.socket;
    if (s === null || s.readyState !== WebSocket.OPEN) return;
    s.send(JSON.stringify(payload));
  }

  subscribe(handler: (raw: unknown) => void): () => void {
    this.messageHandlers.add(handler);
    return () => {
      this.messageHandlers.delete(handler);
    };
  }

  onHandlers(h: ClientTransportHandlers): () => void {
    this.handlerSets.push(h);
    return () => {
      this.handlerSets = this.handlerSets.filter((x) => x !== h);
    };
  }

  reconnectNow(): void {
    if (this.destroyed) return;
    this.reconnectSchedule.cancel();
    this.reconnectSchedule.reset();
    this.openGeneration += 1;
    clearHeartbeat(this.heartbeat, this.timers);
    this.releaseSocket('reconnect now');
    this.openSocket();
  }

  reconnect(): void {
    this.reconnectNow();
  }

  probeLiveness(): void {
    if (this.destroyed) return;
    if (!this.isConnected) {
      this.reconnectNow();
      return;
    }
    const s = this.socket;
    if (s === null) {
      this.reconnectNow();
      return;
    }
    probeHeartbeat({
      handles: this.heartbeat,
      clock: this.clock,
      timers: this.timers,
      getSocket: () => this.socket,
      heartbeatTimeoutMs: this.heartbeatTimeoutMs,
      onMissed: () => this.reconnectNow(),
    });
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.openGeneration += 1;
    clearHeartbeat(this.heartbeat, this.timers);
    this.reconnectSchedule.cancel();
    if (this.socket !== null) {
      closeRoomSocket(this.socket, 'transport destroyed');
      this.socket = null;
    }
    this.messageHandlers.clear();
    this.handlerSets = [];
  }

  private releaseSocket(reason: string): void {
    const socket = this.socket;
    if (socket === null) return;
    this.socket = null;
    const outcome = closeSocketBestEffort(socket, reason);
    if (!outcome.ok) this.reportError(outcome.error);
  }

  private reportError(error: unknown): void {
    for (const h of this.handlerSets) {
      h.onError?.(error);
    }
  }

  private onReconnectDue(): void {
    if (this.destroyed) return;
    this.openSocket();
  }

  private openSocket(): void {
    if (this.destroyed) return;
    const generation = ++this.openGeneration;
    void (async () => {
      let resolved: string;
      try {
        resolved = await this.resolveUrl();
      } catch {
        if (!this.destroyed && generation === this.openGeneration) {
          this.scheduleReconnect();
        }
        return;
      }
      if (this.destroyed || generation !== this.openGeneration) return;
      this.attachSocket(resolved, generation);
    })();
  }

  private onHeartbeatMissed(generation: number): void {
    if (this.destroyed || generation !== this.openGeneration) return;
    clearHeartbeat(this.heartbeat, this.timers);
    this.releaseSocket('heartbeat missed');
    for (const h of this.handlerSets) {
      h.onClose?.();
    }
    this.reconnectSchedule.reset();
    this.scheduleReconnect();
  }

  private attachSocket(resolved: string, generation: number): void {
    if (this.destroyed || generation !== this.openGeneration) return;
    const ws = new WebSocket(resolved);
    this.socket = ws;

    ws.onopen = () => {
      if (this.destroyed || generation !== this.openGeneration) return;
      this.reconnectSchedule.reset();
      startHeartbeat({
        handles: this.heartbeat,
        clock: this.clock,
        timers: this.timers,
        getSocket: () => this.socket,
        heartbeatMs: this.heartbeatMs,
        heartbeatTimeoutMs: this.heartbeatTimeoutMs,
        onMissed: () => this.onHeartbeatMissed(generation),
      });
      for (const h of this.handlerSets) {
        h.onOpen?.();
      }
    };

    ws.onmessage = (ev: MessageEvent<string | ArrayBuffer>) => {
      if (this.destroyed || generation !== this.openGeneration) return;
      const raw =
        typeof ev.data === 'string' ? ev.data : this.decoder.decode(ev.data);
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw) as unknown;
      } catch {
        return;
      }
      if (isPongWire(parsed)) {
        const elapsed = acknowledgeHeartbeat(
          this.heartbeat,
          this.clock,
          this.timers
        );
        if (elapsed !== null) this.onRoundTrip(elapsed);
        return;
      }
      for (const h of this.messageHandlers) {
        h(parsed);
      }
    };

    ws.onerror = () => {
      if (generation !== this.openGeneration) return;
      for (const h of this.handlerSets) {
        h.onError?.(new Error('WebSocket error'));
      }
    };

    ws.onclose = () => {
      if (this.destroyed || generation !== this.openGeneration) return;
      this.socket = null;
      clearHeartbeat(this.heartbeat, this.timers);
      for (const h of this.handlerSets) {
        h.onClose?.();
      }
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
    if (this.destroyed) return;
    this.reconnectSchedule.schedule();
  }
}
