export interface DecodedClip {
  buffer: AudioBuffer;
  peaks: number[];
  duration: number;
}

interface ActiveVoice {
  clipId: string;
  source: AudioBufferSourceNode;
  gain: GainNode;
  startedAtCtxTime: number;
  offsetSec: number;
  durationSec: number;
}

const CURVE_SAMPLES = 64;

function createEqualPowerFadeIn(samples = CURVE_SAMPLES): Float32Array {
  const curve = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const t = i / (samples - 1);
    curve[i] = Math.sin(t * (Math.PI / 2));
  }
  return curve;
}

function createEqualPowerFadeOut(
  startGain: number,
  samples = CURVE_SAMPLES
): Float32Array {
  const curve = new Float32Array(samples);
  const safeStart = Math.max(0, Math.min(1, startGain));
  for (let i = 0; i < samples; i++) {
    const t = i / (samples - 1);
    curve[i] = safeStart * Math.cos(t * (Math.PI / 2));
  }
  return curve;
}

export class CrossfadeAudioEngine {
  private ctx: AudioContext | null = null;
  private cache = new Map<string, DecodedClip>();
  private activeVoice: ActiveVoice | null = null;
  private fadingSources = new Set<AudioBufferSourceNode>();

  private ensureContext(): AudioContext {
    if (!this.ctx || this.ctx.state === "closed") {
      this.ctx = new AudioContext();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  async decodeClip(
    clipId: string,
    base64Wav: string,
    barCount = 112
  ): Promise<DecodedClip> {
    const cached = this.cache.get(clipId);
    if (cached) return cached;

    const ctx = this.ensureContext();
    const binary = atob(base64Wav);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }

    const buffer = await ctx.decodeAudioData(bytes.buffer.slice(0));
    const channel = buffer.getChannelData(0);
    const step = Math.max(1, Math.floor(channel.length / barCount));
    const rawPeaks: number[] = [];
    let maxPeak = 0.01;

    for (let i = 0; i < barCount; i++) {
      const start = i * step;
      const end = Math.min(start + step, channel.length);
      let peak = 0;
      for (let j = start; j < end; j++) {
        const abs = Math.abs(channel[j]);
        if (abs > peak) peak = abs;
      }
      if (peak > maxPeak) maxPeak = peak;
      rawPeaks.push(peak);
    }

    const decoded: DecodedClip = {
      buffer,
      peaks: rawPeaks.map((v) => Math.max(0.06, v / maxPeak)),
      duration: buffer.duration,
    };

    this.cache.set(clipId, decoded);
    return decoded;
  }

  getCached(clipId: string): DecodedClip | undefined {
    return this.cache.get(clipId);
  }

  evictClip(clipId: string): void {
    this.cache.delete(clipId);
    if (this.activeVoice?.clipId === clipId) {
      this.pause(0.04);
    }
  }

  isPlaying(): boolean {
    return this.activeVoice !== null;
  }

  getActiveClipId(): string | null {
    return this.activeVoice?.clipId ?? null;
  }

  getCurrentTime(): number {
    if (!this.activeVoice || !this.ctx) return 0;
    const elapsed = Math.max(
      0,
      this.ctx.currentTime - this.activeVoice.startedAtCtxTime
    );
    return Math.min(
      this.activeVoice.durationSec,
      this.activeVoice.offsetSec + elapsed
    );
  }

  private fadeOutVoice(voice: ActiveVoice, fadeSec: number): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const now = ctx.currentTime;
    const duration = Math.max(0.02, fadeSec);
    voice.source.onended = null;

    try {
      const currentVal = voice.gain.gain.value;
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setValueCurveAtTime(
        createEqualPowerFadeOut(currentVal),
        now + 0.002,
        duration
      );
    } catch {
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setValueAtTime(voice.gain.gain.value, now);
      voice.gain.gain.linearRampToValueAtTime(0, now + duration);
    }

    this.fadingSources.add(voice.source);
    try {
      voice.source.stop(now + duration + 0.025);
    } catch {
      // Source may already be stopped
    }

    voice.source.onended = () => {
      this.fadingSources.delete(voice.source);
      try {
        voice.source.disconnect();
        voice.gain.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    };
  }

  playClip(
    clipId: string,
    buffer: AudioBuffer,
    options?: {
      offsetSec?: number;
      crossfadeSec?: number;
      onEnded?: () => void;
    }
  ): void {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const hadPrevious = this.activeVoice !== null;
    const isSwitchingTakes =
      hadPrevious && this.activeVoice?.clipId !== clipId;

    // Equal-power cross-fade when switching takes (~220ms), subtle anti-click ramp otherwise (~20ms)
    const fadeSec =
      options?.crossfadeSec ?? (isSwitchingTakes ? 0.22 : 0.02);

    if (this.activeVoice) {
      this.fadeOutVoice(this.activeVoice, fadeSec);
      this.activeVoice = null;
    }

    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.connect(gain);
    gain.connect(ctx.destination);

    const safeOffset = Math.max(
      0,
      Math.min(options?.offsetSec ?? 0, Math.max(0, buffer.duration - 0.01))
    );

    if (fadeSec >= 0.04) {
      try {
        gain.gain.setValueAtTime(0, now);
        gain.gain.setValueCurveAtTime(
          createEqualPowerFadeIn(),
          now + 0.002,
          fadeSec
        );
      } catch {
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(1, now + fadeSec);
      }
    } else {
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(1, now + fadeSec);
    }

    source.start(now, safeOffset);

    const voice: ActiveVoice = {
      clipId,
      source,
      gain,
      startedAtCtxTime: now,
      offsetSec: safeOffset,
      durationSec: buffer.duration,
    };
    this.activeVoice = voice;

    source.onended = () => {
      if (this.activeVoice?.source === source) {
        this.activeVoice = null;
        try {
          source.disconnect();
          gain.disconnect();
        } catch {
          // Ignore
        }
        options?.onEnded?.();
      }
    };
  }

  pause(fadeOutSec = 0.045): number {
    if (!this.activeVoice) return 0;
    const pos = this.getCurrentTime();
    const voice = this.activeVoice;
    this.activeVoice = null;
    this.fadeOutVoice(voice, fadeOutSec);
    return pos;
  }

  dispose(): void {
    if (this.activeVoice) {
      this.activeVoice.source.onended = null;
      try {
        this.activeVoice.source.stop();
      } catch {
        // Ignore
      }
      this.activeVoice = null;
    }
    for (const src of this.fadingSources) {
      try {
        src.stop();
      } catch {
        // Ignore
      }
    }
    this.fadingSources.clear();
    this.cache.clear();
    if (this.ctx && this.ctx.state !== "closed") {
      void this.ctx.close();
    }
    this.ctx = null;
  }
}
