import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Download,
  Loader2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Star,
  Volume2,
} from "lucide-react";
import type { ScriptBeat, TakeRecord } from "../types/studio";
import {
  base64ToWavBlobUrl,
  estimateReadSeconds,
  formatTimecode,
  getTakeWavFilename,
  triggerWavDownload,
} from "../utils/storage";

interface WaveformPlayerProps {
  take: TakeRecord | null;
  beats: ScriptBeat[];
  targetSeconds: number;
  isGenerating: boolean;
  generatingLabel: string;
  errorMessage: string | null;
  onDismissError: () => void;
  onGenerate: () => void;
  onToggleStar: (id: string) => void;
}

const SPEED_OPTIONS = [0.9, 1.0, 1.05, 1.15];
const BAR_COUNT = 128;

export const WaveformPlayer: React.FC<WaveformPlayerProps> = ({
  take,
  beats,
  targetSeconds,
  isGenerating,
  generatingLabel,
  errorMessage,
  onDismissError,
  onGenerate,
  onToggleStar,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);

  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [loop, setLoop] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1.0);
  const [hoverProgress, setHoverProgress] = useState<number | null>(null);
  const [meterLevel, setMeterLevel] = useState(0);
  const [downloadedTakeId, setDownloadedTakeId] = useState<string | null>(null);

  const handleDownloadWav = () => {
    if (!take) return;
    triggerWavDownload(take);
    setDownloadedTakeId(take.id);
    window.setTimeout(() => {
      setDownloadedTakeId((current) => (current === take.id ? null : current));
    }, 2000);
  };

  // Beat proportion markers along the waveform
  const beatMarkers = useMemo(() => {
    const weights = beats.map((b) => Math.max(0.6, estimateReadSeconds(b.text)));
    const total = weights.reduce((acc, w) => acc + w, 0);
    if (total <= 0) return [];
    let running = 0;
    return beats.map((beat, idx) => {
      const start = running / total;
      running += weights[idx];
      return {
        id: beat.id,
        label: beat.label,
        start,
        end: running / total,
      };
    });
  }, [beats]);

  // Build object URL and decode waveform peaks whenever take changes
  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setMeterLevel(0);

    if (!take?.audioBase64) {
      setAudioUrl(null);
      setPeaks([]);
      setDuration(0);
      return;
    }

    const url = base64ToWavBlobUrl(take.audioBase64);
    setAudioUrl(url);
    setDuration(take.durationSec || 0);

    let cancelled = false;
    const decodePeaks = async () => {
      try {
        const binary = atob(take.audioBase64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }
        const ctx = new AudioContext();
        const decoded = await ctx.decodeAudioData(bytes.buffer.slice(0));
        if (!cancelled) {
          setDuration(decoded.duration);
          const channel = decoded.getChannelData(0);
          const step = Math.max(1, Math.floor(channel.length / BAR_COUNT));
          const computed: number[] = [];
          let maxPeak = 0.01;
          for (let i = 0; i < BAR_COUNT; i++) {
            const start = i * step;
            const end = Math.min(start + step, channel.length);
            let peak = 0;
            for (let j = start; j < end; j++) {
              const abs = Math.abs(channel[j]);
              if (abs > peak) peak = abs;
            }
            if (peak > maxPeak) maxPeak = peak;
            computed.push(peak);
          }
          setPeaks(computed.map((v) => Math.max(0.06, v / maxPeak)));
        }
        await ctx.close();
      } catch {
        if (!cancelled) {
          setPeaks(Array.from({ length: BAR_COUNT }, () => 0.25));
        }
      }
    };

    void decodePeaks();

    return () => {
      cancelled = true;
      URL.revokeObjectURL(url);
    };
  }, [take]);

  // Keep loop and playbackRate synced on audio element
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.loop = loop;
    audio.playbackRate = playbackRate;
  }, [loop, playbackRate, audioUrl]);

  // Real-time playhead & Web Audio analyser polling
  useEffect(() => {
    const tick = () => {
      const audio = audioRef.current;
      if (audio && !audio.paused) {
        setCurrentTime(audio.currentTime);
        if (analyserRef.current) {
          const data = new Uint8Array(analyserRef.current.fftSize);
          analyserRef.current.getByteTimeDomainData(data);
          let sumSq = 0;
          for (let i = 0; i < data.length; i++) {
            const norm = (data[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / data.length);
          setMeterLevel(Math.min(1, rms * 3.4));
        }
        rafRef.current = requestAnimationFrame(tick);
      } else {
        setMeterLevel(0);
      }
    };

    if (isPlaying) {
      rafRef.current = requestAnimationFrame(tick);
    }
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
      }
    };
  }, [isPlaying]);

  // Draw crisp studio waveform on high-DPI canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;
    const midY = h / 2;
    ctx.clearRect(0, 0, w, h);

    // Subtle center axis hairline
    ctx.fillStyle = "#e4e4e7";
    ctx.fillRect(0, midY - 0.5, w, 1);

    // Beat divider hairlines
    if (beatMarkers.length > 1) {
      ctx.strokeStyle = "#e4e4e7";
      ctx.lineWidth = 1;
      for (let i = 1; i < beatMarkers.length; i++) {
        const x = Math.round(beatMarkers[i].start * w) + 0.5;
        ctx.beginPath();
        ctx.moveTo(x, 6);
        ctx.lineTo(x, h - 6);
        ctx.stroke();
      }
    }

    const activePeaks =
      peaks.length > 0
        ? peaks
        : Array.from({ length: BAR_COUNT }, (_, i) => {
            const wave =
              0.16 +
              0.12 * Math.sin(i * 0.24) +
              0.08 * Math.cos(i * 0.57);
            return Math.max(0.08, wave);
          });

    const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
    const gap = 2;
    const barWidth = Math.max(1.5, (w - gap * (activePeaks.length - 1)) / activePeaks.length);

    for (let i = 0; i < activePeaks.length; i++) {
      const x = i * (barWidth + gap);
      const barCenterRatio = (x + barWidth / 2) / w;
      const amp = activePeaks[i];
      const barH = Math.max(3, amp * (h - 24));
      const y = midY - barH / 2;

      if (!take) {
        ctx.fillStyle = "#e4e4e7";
      } else if (barCenterRatio <= progress) {
        ctx.fillStyle = "#E60023";
      } else if (hoverProgress !== null && barCenterRatio <= hoverProgress) {
        ctx.fillStyle = "#a1a1aa";
      } else {
        ctx.fillStyle = "#d4d4d8";
      }

      ctx.beginPath();
      ctx.roundRect(x, y, barWidth, barH, 1.5);
      ctx.fill();
    }

    // Playhead needle
    if (take && duration > 0) {
      const px = Math.round(progress * w) + 0.5;
      ctx.strokeStyle = "#18181b";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, 4);
      ctx.lineTo(px, h - 4);
      ctx.stroke();
    }

    // Hover scrub hairline
    if (take && hoverProgress !== null) {
      const hx = Math.round(hoverProgress * w) + 0.5;
      ctx.strokeStyle = "rgba(24, 24, 27, 0.28)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, 4);
      ctx.lineTo(hx, h - 4);
      ctx.stroke();
    }
  }, [peaks, currentTime, duration, hoverProgress, take, beatMarkers]);

  const ensureAnalyserConnected = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audioCtxRef.current) {
      const ctx = new AudioContext();
      audioCtxRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyserRef.current = analyser;
      const source = ctx.createMediaElementSource(audio);
      sourceNodeRef.current = source;
      source.connect(analyser);
      analyser.connect(ctx.destination);
    } else if (audioCtxRef.current.state === "suspended") {
      void audioCtxRef.current.resume();
    }
  };

  const handlePlayPause = async () => {
    const audio = audioRef.current;
    if (!audio || !audioUrl) return;
    ensureAnalyserConnected();
    if (audio.paused) {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  };

  const handleRewind = () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = 0;
    setCurrentTime(0);
  };

  const handleSeekFromClientX = (clientX: number) => {
    const canvas = canvasRef.current;
    const audio = audioRef.current;
    if (!canvas || !audio || !take || duration <= 0) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    audio.currentTime = ratio * duration;
    setCurrentTime(audio.currentTime);
  };

  const deltaSeconds =
    take && duration > 0 ? Number((duration - targetSeconds).toFixed(1)) : null;

  return (
    <section
      aria-label="Master voiceover deck"
      className="bg-white border border-zinc-200 rounded-xl p-5"
    >
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          preload="auto"
          onEnded={() => {
            setIsPlaying(false);
            setCurrentTime(duration);
          }}
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }}
        />
      )}

      {/* Error banner if synthesis failed */}
      {errorMessage && (
        <div
          role="alert"
          className="mb-4 flex items-center justify-between gap-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            onClick={onDismissError}
            className="text-xs font-medium text-red-700 hover:text-red-950 whitespace-nowrap shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top metadata row — clean unboxed typography */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-semibold text-zinc-900 truncate">
              {take ? `Take ${String(take.takeNumber).padStart(2, "0")} — ${take.label}` : "Master Voiceover Deck"}
            </h2>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
            {take ? (
              <>
                <span>
                  {take.mode === "dual" && take.secondaryVoiceName
                    ? `${take.voiceName} & ${take.secondaryVoiceName}`
                    : take.voiceName}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {(take.sampleRate / 1000).toFixed(0)} kHz WAV
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {duration.toFixed(2)}s / {targetSeconds}s spot
                </span>
                {deltaSeconds !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        Math.abs(deltaSeconds) <= 1.5
                          ? "text-emerald-700 font-medium"
                          : deltaSeconds > 1.5
                          ? "text-amber-700 font-medium"
                          : "text-zinc-600"
                      }
                    >
                      {Math.abs(deltaSeconds) <= 1.5
                        ? "On target"
                        : deltaSeconds > 0
                        ? `+${deltaSeconds}s over target`
                        : `${Math.abs(deltaSeconds)}s under target`}
                    </span>
                  </>
                )}
              </>
            ) : (
              <>
                <span>Ready to synthesize with Gemini 3.8 Flash TTS</span>
                <span aria-hidden="true">·</span>
                <span>24 kHz mono studio WAV</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {targetSeconds}s commercial window
                </span>
              </>
            )}
          </div>
        </div>

        {/* Timecode & live level meter */}
        <div className="flex items-center gap-5 shrink-0">
          <div className="hidden sm:flex items-center gap-2" aria-label="Audio output level">
            <Volume2 className="w-3.5 h-3.5 text-zinc-400" />
            <div className="w-20 h-1.5 bg-zinc-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#E60023] transition-transform duration-75 origin-left"
                style={{ transform: `scaleX(${Math.max(0.02, meterLevel)})` }}
              />
            </div>
          </div>
          <div className="font-mono text-sm font-medium text-zinc-900 tabular-nums">
            {formatTimecode(currentTime)}{" "}
            <span className="text-zinc-400">/ {formatTimecode(duration)}</span>
          </div>
        </div>
      </div>

      {/* Waveform stage */}
      <div className="relative rounded-lg bg-zinc-50 border border-zinc-200/80 px-3 py-3">
        {isGenerating ? (
          <div className="h-24 flex flex-col items-center justify-center gap-2.5">
            <div className="flex items-center gap-2 text-sm font-medium text-zinc-800">
              <Loader2 className="w-4 h-4 animate-spin text-[#E60023]" />
              <span>{generatingLabel || "Synthesizing studio take..."}</span>
            </div>
            <p className="text-xs text-zinc-500">
              Rendering vocal tone, cadence, and beat pacing in 24 kHz WAV
            </p>
          </div>
        ) : (
          <>
            <canvas
              ref={canvasRef}
              onClick={(e) => handleSeekFromClientX(e.clientX)}
              onMouseMove={(e) => {
                if (!take) return;
                const rect = e.currentTarget.getBoundingClientRect();
                setHoverProgress(
                  Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
                );
              }}
              onMouseLeave={() => setHoverProgress(null)}
              className={`w-full h-24 block ${
                take ? "cursor-pointer" : "cursor-default"
              }`}
            />

            {/* Empty overlay prompt when no take exists yet */}
            {!take && (
              <div className="absolute inset-0 flex items-center justify-center bg-zinc-50/70 backdrop-blur-[1px] rounded-lg">
                <button
                  type="button"
                  onClick={onGenerate}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#E60023] hover:bg-[#C8001E] rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Generate First Studio Take
                </button>
              </div>
            )}
          </>
        )}

        {/* Subtle beat timeline labels beneath waveform */}
        {beatMarkers.length > 0 && (
          <div className="mt-2 pt-2 border-t border-zinc-200/70 flex items-center text-[11px] text-zinc-500 overflow-hidden">
            {beatMarkers.map((marker, idx) => (
              <div
                key={marker.id}
                style={{ width: `${(marker.end - marker.start) * 100}%` }}
                className="truncate pr-2"
                title={marker.label}
              >
                <span className="font-mono text-zinc-400 mr-1">
                  {String(idx + 1).padStart(2, "0")}
                </span>
                <span>{marker.label}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Transport & export control bar */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePlayPause}
            disabled={!take || isGenerating}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-zinc-900 hover:bg-zinc-800 disabled:bg-zinc-200 disabled:text-zinc-400 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {isPlaying ? (
              <>
                <Pause className="w-4 h-4 fill-current" />
                Pause
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" />
                Play Take
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleRewind}
            disabled={!take || isGenerating}
            aria-label="Rewind to start"
            title="Rewind to start"
            className="p-2 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 disabled:text-zinc-300 disabled:hover:bg-transparent rounded-lg transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setLoop((v) => !v)}
            disabled={!take || isGenerating}
            aria-pressed={loop}
            title="Loop playback"
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              loop
                ? "bg-zinc-900 text-white"
                : "text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 disabled:text-zinc-300"
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
            Loop
          </button>
        </div>

        {/* Speed auditioning & take export */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Audition playback speed"
            className="flex items-center gap-0.5 p-0.5 bg-zinc-100 rounded-lg"
          >
            {SPEED_OPTIONS.map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => setPlaybackRate(rate)}
                className={`px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  playbackRate === rate
                    ? "bg-white text-zinc-900 font-medium shadow-xs"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                {rate.toFixed(rate === 1 || rate === 0.9 ? 1 : 2)}x
              </button>
            ))}
          </div>

          {take && (
            <button
              type="button"
              onClick={() => onToggleStar(take.id)}
              aria-pressed={take.starred}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                take.starred
                  ? "border-amber-300 bg-amber-50 text-amber-800"
                  : "border-zinc-200 text-zinc-700 hover:bg-zinc-50"
              }`}
            >
              <Star
                className={`w-3.5 h-3.5 ${
                  take.starred ? "fill-amber-500 text-amber-500" : ""
                }`}
              />
              {take.starred ? "Selected" : "Select"}
            </button>
          )}

          <button
            type="button"
            onClick={handleDownloadWav}
            disabled={!take || isGenerating}
            title={
              take
                ? `Download ${getTakeWavFilename(take)}`
                : "Generate a voiceover take to export WAV"
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-50 disabled:border-zinc-200 disabled:text-zinc-400 disabled:hover:bg-white rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {take && downloadedTakeId === take.id ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                WAV Downloaded
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                Download WAV
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
};
