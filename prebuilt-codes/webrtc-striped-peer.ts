/**
 * WebRTC 4-Channel Striped SCTP DataChannel Pool + STUN/TURN Helper
 *
 * Stripes binary payloads across 4 parallel RTCDataChannels to maximize
 * SCTP throughput and minimize head-of-line blocking, with backpressure
 * management via bufferedAmountLowThreshold.
 */

export const DEFAULT_STUN_SERVERS: readonly RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export interface IceConfigOptions {
  stunServers?: RTCIceServer[];
  turnServers?: RTCIceServer[];
  iceTransportPolicy?: RTCIceTransportPolicy;
  iceCandidatePoolSize?: number;
}

/**
 * Builds an RTCConfiguration combining STUN defaults with optional TURN relays.
 */
export function buildRtcConfig(options: IceConfigOptions = {}): RTCConfiguration {
  const iceServers: RTCIceServer[] = [
    ...(options.stunServers ?? DEFAULT_STUN_SERVERS),
    ...(options.turnServers ?? []),
  ];

  return {
    iceServers,
    iceTransportPolicy: options.iceTransportPolicy ?? 'all',
    iceCandidatePoolSize: options.iceCandidatePoolSize ?? 4,
    bundlePolicy: 'max-bundle',
    rtcpMuxPolicy: 'require',
  };
}

export interface StripedPeerOptions {
  /** Number of parallel SCTP data channels (default: 4). */
  channelCount?: number;
  /** Prefix used for channel labels (default: 'stripe'). */
  labelPrefix?: string;
  /** High-water mark in bytes before pausing writes (default: 4 MiB). */
  highWaterMark?: number;
  /** Low-water mark in bytes to resume writes (default: 1 MiB). */
  lowWaterMark?: number;
  /** Ordered delivery per stripe (default: true). */
  ordered?: boolean;
  /** Callback fired whenever a binary message arrives on any stripe. */
  onBinaryMessage?: (data: ArrayBuffer, channelIndex: number) => void;
  /** Callback fired when all stripes are open and ready. */
  onAllOpen?: () => void;
}

/**
 * Manages a pool of parallel RTCDataChannels over a single RTCPeerConnection.
 */
export class StripedDataChannelPool {
  private readonly pc: RTCPeerConnection;
  private readonly channelCount: number;
  private readonly labelPrefix: string;
  private readonly highWaterMark: number;
  private readonly lowWaterMark: number;
  private readonly ordered: boolean;
  private readonly onBinaryMessage?: (data: ArrayBuffer, channelIndex: number) => void;
  private readonly onAllOpen?: () => void;

  private readonly channels: Array<RTCDataChannel | null>;
  private rrCursor = 0;
  private allOpenNotified = false;

  constructor(pc: RTCPeerConnection, options: StripedPeerOptions = {}) {
    this.pc = pc;
    this.channelCount = Math.max(1, options.channelCount ?? 4);
    this.labelPrefix = options.labelPrefix ?? 'stripe';
    this.highWaterMark = options.highWaterMark ?? 4 * 1024 * 1024;
    this.lowWaterMark = options.lowWaterMark ?? 1 * 1024 * 1024;
    this.ordered = options.ordered ?? true;
    this.onBinaryMessage = options.onBinaryMessage;
    this.onAllOpen = options.onAllOpen;
    this.channels = new Array<RTCDataChannel | null>(this.channelCount).fill(null);
  }

  /**
   * Offerer side: proactively creates all N parallel SCTP data channels.
   */
  createChannels(): RTCDataChannel[] {
    const created: RTCDataChannel[] = [];
    for (let i = 0; i < this.channelCount; i++) {
      const dc = this.pc.createDataChannel(`${this.labelPrefix}-${i}`, {
        ordered: this.ordered,
      });
      this.attachChannel(dc, i);
      created.push(dc);
    }
    return created;
  }

  /**
   * Answerer side: binds incoming RTCDataChannels matching the stripe prefix.
   */
  attachIncomingChannel(dc: RTCDataChannel): boolean {
    const prefix = `${this.labelPrefix}-`;
    if (!dc.label.startsWith(prefix)) return false;
    const index = Number.parseInt(dc.label.slice(prefix.length), 10);
    if (!Number.isInteger(index) || index < 0 || index >= this.channelCount) {
      return false;
    }
    this.attachChannel(dc, index);
    return true;
  }

  private attachChannel(dc: RTCDataChannel, index: number): void {
    dc.binaryType = 'arraybuffer';
    dc.bufferedAmountLowThreshold = this.lowWaterMark;
    this.channels[index] = dc;

    dc.onopen = () => {
      if (!this.allOpenNotified && this.openCount === this.channelCount) {
        this.allOpenNotified = true;
        this.onAllOpen?.();
      }
    };

    dc.onmessage = (event: MessageEvent) => {
      if (event.data instanceof ArrayBuffer) {
        this.onBinaryMessage?.(event.data, index);
      } else if (event.data instanceof Blob) {
        void event.data.arrayBuffer().then((buf) => {
          this.onBinaryMessage?.(buf, index);
        });
      }
    };

    dc.onclose = () => {
      if (this.channels[index] === dc) {
        this.channels[index] = null;
      }
    };
  }

  get openCount(): number {
    let count = 0;
    for (const ch of this.channels) {
      if (ch && ch.readyState === 'open') count++;
    }
    return count;
  }

  /**
   * Selects the open stripe with the lowest bufferedAmount (tie-broken via round-robin).
   */
  private pickBestChannel(): RTCDataChannel {
    let best: RTCDataChannel | null = null;
    for (let offset = 0; offset < this.channelCount; offset++) {
      const idx = (this.rrCursor + offset) % this.channelCount;
      const ch = this.channels[idx];
      if (!ch || ch.readyState !== 'open') continue;
      if (!best || ch.bufferedAmount < best.bufferedAmount) {
        best = ch;
      }
    }
    if (!best) {
      throw new Error('No open RTCDataChannel available in striped pool.');
    }
    this.rrCursor = (this.rrCursor + 1) % this.channelCount;
    return best;
  }

  /**
   * Sends a binary frame across the least-congested stripe, awaiting drain if needed.
   */
  async sendStriped(payload: ArrayBuffer | Uint8Array): Promise<void> {
    const channel = this.pickBestChannel();

    if (channel.bufferedAmount >= this.highWaterMark) {
      await new Promise<void>((resolve, reject) => {
        const onLow = () => {
          cleanup();
          resolve();
        };
        const onClose = () => {
          cleanup();
          reject(new Error(`DataChannel ${channel.label} closed while draining.`));
        };
        const cleanup = () => {
          channel.removeEventListener('bufferedamountlow', onLow);
          channel.removeEventListener('close', onClose);
        };
        channel.addEventListener('bufferedamountlow', onLow, { once: true });
        channel.addEventListener('close', onClose, { once: true });
      });
    }

    if (payload instanceof Uint8Array) {
      channel.send(payload as Uint8Array<ArrayBuffer>);
    } else {
      channel.send(payload);
    }
  }

  /**
   * Closes all managed data channels.
   */
  close(): void {
    for (let i = 0; i < this.channels.length; i++) {
      const ch = this.channels[i];
      if (ch && ch.readyState !== 'closed') {
        ch.close();
      }
      this.channels[i] = null;
    }
    this.allOpenNotified = false;
  }
}
