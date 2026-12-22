import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AudioLines,
  Check,
  Download,
  FileText,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  Upload,
  Wand2,
} from "lucide-react";
import studioMicBanner from "./assets/images/studio_mic_banner_1797905995781.jpg";
import { VOICE_ROSTER } from "./data/presets";
import type { VoiceId } from "./types/studio";
import { CrossfadeAudioEngine } from "./utils/audioEngine";
import {
  base64ToWavBlobUrl,
  estimateReadSeconds,
  formatTimecode,
} from "./utils/storage";

interface GeneratedAudio {
  id: string;
  index: number;
  title: string;
  voiceName: VoiceId;
  targetDurationSec: number;
  durationSec: number;
  sampleRate: number;
  audioBase64: string;
  createdAt: string;
}

type GenderFilter = "All" | "Female" | "Male";

const DEFAULT_SCRIPT = `Hi, I’m Vicky, a video editor. I built DAG to power my own video projects with fast, crisp AI voiceovers—and made it completely free so fellow editors and creators can elevate their work too.`;

const DEFAULT_DIRECTION = `Voice: Bright, polished, studio-clean female commercial narrator with crisp diction and a natural vocal smile.
Tone: Warm, upbeat, modern, and effortlessly confident—friendly and genuine, never overly salesy.
Pacing: Snappy, natural creator-promo tempo with clean pauses and a warm, welcoming finish.`;

const BAR_COUNT = 112;
const CROSSFADE_SECONDS = 0.24;

// Subtle signature acoustic bar pattern per voice (decorative visual identity)
const VOICE_WAVE_SIGNATURE: Record<VoiceId, number[]> = {
  Kore: [0.45, 0.92, 0.65, 0.85, 0.42],
  Zephyr: [0.35, 0.62, 0.88, 0.56, 0.34],
  Puck: [0.68, 0.96, 0.52, 0.9, 0.6],
  Charon: [0.55, 0.72, 0.94, 0.74, 0.52],
  Fenrir: [0.62, 0.86, 0.76, 0.95, 0.48],
};

function parseUploadedScript(filename: string, raw: string): string {
  if (filename.toLowerCase().endsWith(".srt")) {
    return raw
      .replace(/\r\n/g, "\n")
      .split(/\n{2,}/)
      .map((block) =>
        block
          .split("\n")
          .filter(
            (line) =>
              !/^\d+$/.test(line.trim()) &&
              !/\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->/.test(line)
          )
          .join(" ")
          .trim()
      )
      .filter(Boolean)
      .join("\n\n");
  }
  return raw.trim();
}

function downloadWavFile(clip: GeneratedAudio): string {
  const slug = clip.title
    .toLowerCase()
    .replace(/\.[^.]+$/, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const filename = `${slug || "voiceover"}-${clip.voiceName.toLowerCase()}-${String(
    clip.index
  ).padStart(2, "0")}.wav`;

  const url = base64ToWavBlobUrl(clip.audioBase64);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return filename;
}

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<CrossfadeAudioEngine | null>(null);
  const rafRef = useRef<number | null>(null);

  if (!engineRef.current) {
    engineRef.current = new CrossfadeAudioEngine();
  }

  const [script, setScript] = useState(DEFAULT_SCRIPT);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [voiceName, setVoiceName] = useState<VoiceId>("Kore");
  const [genderFilter, setGenderFilter] = useState<GenderFilter>("All");
  const [targetDuration, setTargetDuration] = useState<number>(15);
  const [direction, setDirection] = useState(DEFAULT_DIRECTION);

  const handleSelectVoice = (nextVoiceId: VoiceId) => {
    setVoiceName(nextVoiceId);
    const nextVoice = VOICE_ROSTER.find((v) => v.id === nextVoiceId);
    if (!nextVoice) return;
    setDirection((prev) => {
      if (!prev.trim()) return prev;
      if (nextVoice.gender === "Male") {
        return prev
          .replace(/\bfemale\b/gi, (m) => (m[0] === "F" ? "Male" : "male"))
          .replace(/\bwoman\b/gi, (m) => (m[0] === "W" ? "Man" : "man"));
      }
      return prev
        .replace(/\bmale\b/gi, (m) => (m[0] === "M" ? "Female" : "female"))
        .replace(/\bman\b/gi, (m) => (m[0] === "M" ? "Woman" : "woman"));
    });
  };

  const [clips, setClips] = useState<GeneratedAudio[]>([]);
  const [activeClipId, setActiveClipId] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isFittingScript, setIsFittingScript] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [exportedClipId, setExportedClipId] = useState<string | null>(null);

  // Audio player state
  const [peaks, setPeaks] = useState<number[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isCrossfading, setIsCrossfading] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hoverRatio, setHoverRatio] = useState<number | null>(null);

  const activeClip = useMemo(
    () => clips.find((c) => c.id === activeClipId) ?? clips[0] ?? null,
    [clips, activeClipId]
  );

  const filteredVoices = useMemo(
    () =>
      genderFilter === "All"
        ? VOICE_ROSTER
        : VOICE_ROSTER.filter((v) => v.gender === genderFilter),
    [genderFilter]
  );

  const { wordCount, estSeconds } = useMemo(() => {
    const cleaned = script.trim();
    const words = cleaned ? cleaned.split(/\s+/).filter(Boolean).length : 0;
    return { wordCount: words, estSeconds: estimateReadSeconds(cleaned) };
  }, [script]);

  const faderPercent = Math.max(0, Math.min(100, ((targetDuration - 15) / 45) * 100));
  const paceDelta = estSeconds - targetDuration;
  const paceRatio = targetDuration > 0 ? Math.min(100, (estSeconds / targetDuration) * 100) : 0;
  const needsFit = script.trim().length > 0 && Math.abs(paceDelta) >= 4;

  const paceBarColor =
    Math.abs(paceDelta) < 4
      ? "#FF6A2B"
      : paceDelta > 0
      ? "#F87171"
      : "#A1A1AA";

  const paceLabel = !script.trim()
    ? "Paste or upload a script to check timing"
    : Math.abs(paceDelta) < 4
    ? "On pace for target length"
    : paceDelta > 0
    ? `~${paceDelta.toFixed(1)}s over target`
    : `~${Math.abs(paceDelta).toFixed(1)}s under target`;

  // Clean up Web Audio context on unmount
  useEffect(() => {
    const engine = engineRef.current;
    return () => {
      engine?.dispose();
    };
  }, []);

  // Decode & hydrate waveform peaks whenever activeClip changes
  useEffect(() => {
    if (!activeClip) {
      setPeaks([]);
      setDuration(0);
      setCurrentTime(0);
      setIsPlaying(false);
      return;
    }

    const engine = engineRef.current;
    if (!engine) return;

    const cached = engine.getCached(activeClip.id);
    if (cached) {
      setPeaks(cached.peaks);
      setDuration(cached.duration);
      return;
    }

    let cancelled = false;
    setDuration(activeClip.durationSec || 0);

    engine
      .decodeClip(activeClip.id, activeClip.audioBase64, BAR_COUNT)
      .then((decoded) => {
        if (!cancelled) {
          setPeaks(decoded.peaks);
          setDuration(decoded.duration);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPeaks(Array.from({ length: BAR_COUNT }, () => 0.28));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeClip]);

  // Smooth playhead polling via Web Audio clock
  useEffect(() => {
    const tick = () => {
      const engine = engineRef.current;
      if (engine && engine.isPlaying()) {
        setCurrentTime(engine.getCurrentTime());
        rafRef.current = requestAnimationFrame(tick);
      }
    };
    if (isPlaying) {
      rafRef.current = requestAnimationFrame(tick);
    }
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [isPlaying]);

  // Render high-DPI studio waveform with warm signal gradient & hover playhead
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const w = rect.width;
      const h = rect.height;
      const midY = h / 2;
      ctx.clearRect(0, 0, w, h);

      // Subtle center reference hairline
      ctx.fillStyle = "rgba(255, 255, 255, 0.045)";
      ctx.fillRect(0, midY - 0.5, w, 1);

      const bars =
        peaks.length > 0
          ? peaks
          : Array.from({ length: BAR_COUNT }, (_, i) => {
              const wave =
                0.22 +
                0.18 * Math.abs(Math.sin(i * 0.16)) +
                0.12 * Math.abs(Math.cos(i * 0.43));
              return Math.min(0.62, wave);
            });

      const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
      const gap = 2.5;
      const barW = Math.max(1.5, (w - gap * (bars.length - 1)) / bars.length);

      const playedGrad = ctx.createLinearGradient(0, 6, 0, h - 6);
      playedGrad.addColorStop(0, "#FF8A4C");
      playedGrad.addColorStop(0.5, "#FF5A1F");
      playedGrad.addColorStop(1, "#D93E14");

      for (let i = 0; i < bars.length; i++) {
        const x = i * (barW + gap);
        const ratio = (x + barW / 2) / w;
        const barH = Math.max(4, bars[i] * (h - 18));
        const y = midY - barH / 2;

        if (!activeClip) {
          ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
        } else if (ratio <= progress) {
          ctx.fillStyle = playedGrad;
        } else if (hoverRatio !== null && ratio <= hoverRatio) {
          ctx.fillStyle = "rgba(255, 138, 76, 0.34)";
        } else {
          ctx.fillStyle = "rgba(255, 255, 255, 0.2)";
        }

        ctx.beginPath();
        ctx.roundRect(x, y, barW, barH, Math.min(2, barW / 2));
        ctx.fill();
      }

      // Hover scrub preview line
      if (activeClip && hoverRatio !== null) {
        const hx = Math.max(0, Math.min(w, hoverRatio * w));
        ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
        ctx.fillRect(hx - 0.5, 4, 1, h - 8);
      }

      // Crisp active playhead needle
      if (activeClip && duration > 0) {
        const px = Math.max(1, Math.min(w - 1, progress * w));
        ctx.fillStyle = "#FFFFFF";
        ctx.fillRect(px - 1, 2, 2, h - 4);
      }
    };

    draw();
    window.addEventListener("resize", draw);
    return () => window.removeEventListener("resize", draw);
  }, [peaks, currentTime, duration, activeClip, hoverRatio]);

  const startClipPlayback = useCallback(
    async (
      clip: GeneratedAudio,
      options?: { offsetSec?: number; crossfadeSec?: number }
    ) => {
      const engine = engineRef.current;
      if (!engine) return;

      const wasPlayingAnother =
        engine.isPlaying() && engine.getActiveClipId() !== clip.id;

      try {
        const decoded = await engine.decodeClip(
          clip.id,
          clip.audioBase64,
          BAR_COUNT
        );
        setPeaks(decoded.peaks);
        setDuration(decoded.duration);

        const offset = options?.offsetSec ?? 0;
        const fadeSec =
          options?.crossfadeSec ??
          (wasPlayingAnother ? CROSSFADE_SECONDS : 0.025);

        if (wasPlayingAnother) {
          setIsCrossfading(true);
          window.setTimeout(() => setIsCrossfading(false), 240);
        }

        engine.playClip(clip.id, decoded.buffer, {
          offsetSec: offset,
          crossfadeSec: fadeSec,
          onEnded: () => {
            setIsPlaying(false);
            setCurrentTime(decoded.duration);
          },
        });

        setCurrentTime(offset);
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    },
    []
  );

  // Switch between takes with a smooth studio cross-fade when auditioning
  const handleSelectTake = useCallback(
    async (clip: GeneratedAudio) => {
      const engine = engineRef.current;
      if (!engine) return;

      if (activeClip?.id === clip.id) {
        if (engine.isPlaying()) {
          const pausedAt = engine.pause(0.05);
          setCurrentTime(pausedAt);
          setIsPlaying(false);
        } else {
          const startAt = currentTime >= duration - 0.05 ? 0 : currentTime;
          await startClipPlayback(clip, {
            offsetSec: startAt,
            crossfadeSec: 0.03,
          });
        }
        return;
      }

      setActiveClipId(clip.id);
      await startClipPlayback(clip, {
        offsetSec: 0,
        crossfadeSec: engine.isPlaying() ? CROSSFADE_SECONDS : 0.06,
      });
    },
    [activeClip, currentTime, duration, startClipPlayback]
  );

  const handleFileLoad = async (file: File | undefined | null) => {
    if (!file) return;
    setErrorMessage(null);
    try {
      const raw = await file.text();
      const parsed = parseUploadedScript(file.name, raw);
      if (!parsed) {
        setErrorMessage("The uploaded file appears to be empty.");
        return;
      }
      setScript(parsed);
      setUploadedFileName(file.name);
    } catch {
      setErrorMessage(
        "Could not read that file. Please upload a .txt, .md, or .srt script."
      );
    }
  };

  const handleGenerate = async () => {
    if (isGenerating) return;
    const trimmed = script.trim();
    if (!trimmed) {
      setErrorMessage("Upload or paste a script before generating audio.");
      return;
    }

    setErrorMessage(null);
    setIsGenerating(true);

    try {
      const res = await fetch("/api/tts/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "single",
          voiceName,
          targetDurationSec: targetDuration,
          scriptView: "full",
          fullScript: trimmed,
          styleDirection: direction.trim(),
        }),
      });

      const data = (await res.json()) as {
        audioBase64?: string;
        durationSec?: number;
        sampleRate?: number;
        error?: string;
      };

      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || "Audio generation failed.");
      }

      const nextIndex =
        clips.length > 0 ? Math.max(...clips.map((c) => c.index)) + 1 : 1;

      const created: GeneratedAudio = {
        id: `clip-${Date.now()}`,
        index: nextIndex,
        title: uploadedFileName || "voiceover-script",
        voiceName,
        targetDurationSec: targetDuration,
        durationSec: data.durationSec ?? 0,
        sampleRate: data.sampleRate ?? 24000,
        audioBase64: data.audioBase64,
        createdAt: new Date().toLocaleTimeString([], {
          hour: "numeric",
          minute: "2-digit",
        }),
      };

      const engine = engineRef.current;
      const wasPlaying = engine?.isPlaying() ?? false;

      if (engine) {
        void engine.decodeClip(created.id, created.audioBase64, BAR_COUNT);
      }

      setClips((prev) => [created, ...prev]);
      setActiveClipId(created.id);

      if (wasPlaying) {
        void startClipPlayback(created, {
          offsetSec: 0,
          crossfadeSec: CROSSFADE_SECONDS,
        });
      } else {
        setCurrentTime(0);
        setIsPlaying(false);
      }
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : "Audio generation failed."
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleFitScriptToDuration = async () => {
    if (isFittingScript || isGenerating || !script.trim()) return;
    setErrorMessage(null);
    setIsFittingScript(true);
    try {
      const res = await fetch("/api/script/polish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          script: script.trim(),
          targetSeconds: targetDuration,
          styleDirection: direction.trim(),
        }),
      });
      const data = (await res.json()) as { script?: string; error?: string };
      if (!res.ok || !data.script) {
        throw new Error(data.error || "Could not adjust script length.");
      }
      setScript(data.script);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not adjust script length."
      );
    } finally {
      setIsFittingScript(false);
    }
  };

  const handlePlayPause = async () => {
    const engine = engineRef.current;
    if (!engine || !activeClip) return;

    if (engine.isPlaying()) {
      const pos = engine.pause(0.05);
      setCurrentTime(pos);
      setIsPlaying(false);
    } else {
      const startAt = currentTime >= duration - 0.05 ? 0 : currentTime;
      await startClipPlayback(activeClip, {
        offsetSec: startAt,
        crossfadeSec: 0.025,
      });
    }
  };

  const handleRestart = async () => {
    const engine = engineRef.current;
    if (!engine || !activeClip) return;
    if (engine.isPlaying()) {
      await startClipPlayback(activeClip, { offsetSec: 0, crossfadeSec: 0.04 });
    } else {
      setCurrentTime(0);
    }
  };

  const handleSeek = async (e: React.MouseEvent<HTMLCanvasElement>) => {
    const engine = engineRef.current;
    if (!engine || !activeClip || duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetSec = ratio * duration;
    setCurrentTime(targetSec);
    if (engine.isPlaying()) {
      await startClipPlayback(activeClip, {
        offsetSec: targetSec,
        crossfadeSec: 0.035,
      });
    }
  };

  const handleWaveformMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!activeClip || duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setHoverRatio(ratio);
  };

  const handleDeleteClip = (clipId: string) => {
    engineRef.current?.evictClip(clipId);
    setClips((prev) => {
      const next = prev.filter((c) => c.id !== clipId);
      if (activeClipId === clipId) {
        setActiveClipId(next[0]?.id ?? null);
        setIsPlaying(false);
        setCurrentTime(0);
      }
      return next;
    });
  };

  const handleExport = (clip: GeneratedAudio | null) => {
    if (!clip) return;
    downloadWavFile(clip);
    setExportedClipId(clip.id);
    window.setTimeout(() => {
      setExportedClipId((cur) => (cur === clip.id ? null : cur));
    }, 2000);
  };

  const timelineMarks = useMemo(() => {
    if (!duration || duration <= 0) return [];
    const steps = 4;
    return Array.from({ length: steps + 1 }, (_, idx) =>
      formatTimecode((duration * idx) / steps)
    );
  }, [duration]);

  return (
    <div className="min-h-screen bg-[#0B0C0F] text-zinc-100 flex flex-col">
      {/* Sticky Single-Row Studio Header (3-zone contract) */}
      <header className="sticky top-0 z-30 h-16 bg-[#0B0C0F]/85 backdrop-blur-md border-b border-white/[0.07]">
        <div className="h-full max-w-6xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="inline-flex items-center gap-3 whitespace-nowrap shrink-0">
            <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#FF753B] to-[#D93D14] text-white flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.28),0_4px_14px_rgba(255,90,31,0.3)]">
              <AudioLines className="w-4 h-4" />
            </span>
            <span className="font-display text-[15px] font-semibold tracking-tight text-zinc-50">
              Dranzer Audio Generation
            </span>
          </div>

          <div className="hidden md:flex items-center gap-2.5 text-xs text-zinc-500 whitespace-nowrap shrink-0">
            <span>Script</span>
            <span aria-hidden="true">·</span>
            <span>Voice</span>
            <span aria-hidden="true">·</span>
            <span>Export WAV</span>
          </div>

          <button
            type="button"
            onClick={() => handleExport(activeClip)}
            disabled={!activeClip || isGenerating}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 bg-white/[0.06] border-white/[0.12] text-zinc-100 hover:bg-white/[0.11] hover:border-white/[0.2] disabled:bg-white/[0.02] disabled:border-white/[0.06] disabled:text-zinc-600"
          >
            {activeClip && exportedClipId === activeClip.id ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                Exported WAV
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                Export WAV
              </>
            )}
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
        {/* Compact Atmospheric Studio Hero */}
        <section className="relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121419] min-h-[168px] sm:min-h-[188px] flex items-center">
          <img
            src={studioMicBanner}
            alt="Condenser studio microphone with warm amber rim lighting"
            className="absolute inset-0 w-full h-full object-cover object-[72%_42%] opacity-75 pointer-events-none select-none"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-r from-[#0C0D11] via-[#0C0D11]/90 to-[#0C0D11]/25 pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#0C0D11]/70 via-transparent to-transparent pointer-events-none"
          />

          <div className="relative z-10 px-6 sm:px-9 py-7 sm:py-8 max-w-2xl">
            <h1 className="font-display text-2xl sm:text-4xl font-semibold tracking-tight text-white leading-[1.12]">
              Crisp voiceovers, ready for your timeline.
            </h1>
            <p className="mt-2.5 text-sm sm:text-[15px] text-zinc-300 leading-relaxed max-w-xl">
              Upload a script, cast a natural voice, dial your runtime from 15 to 60 seconds, and export clean broadcast WAV audio—free for editors and creators.
            </p>
          </div>
        </section>

        {errorMessage && (
          <div
            role="alert"
            className="flex items-center justify-between gap-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-xs font-medium text-red-300 hover:text-white whitespace-nowrap shrink-0 transition-colors"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Primary Studio Workspace: Script Deck + Voice Casting Deck */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* 01. Script Deck */}
          <section
            aria-label="Script input"
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              void handleFileLoad(e.dataTransfer.files?.[0]);
            }}
            className={`lg:col-span-7 relative rounded-2xl border p-5 sm:p-6 flex flex-col transition-colors ${
              isDragging
                ? "border-[#FF5A1F] bg-[#FF5A1F]/[0.06]"
                : "border-white/[0.08] bg-[#121419]"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
              <div>
                <div className="flex items-baseline gap-2.5">
                  <span className="font-mono text-xs font-medium text-[#FF7A45] tabular-nums">
                    01
                  </span>
                  <h2 className="font-display text-lg font-semibold tracking-tight text-zinc-50">
                    Script
                  </h2>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                  <span className="font-mono tabular-nums">
                    {wordCount} {wordCount === 1 ? "word" : "words"}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    ~{estSeconds.toFixed(1)}s read
                  </span>
                  {uploadedFileName && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-zinc-200 font-medium">
                        <FileText className="w-3 h-3 text-[#FF7A45]" />
                        {uploadedFileName}
                      </span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.md,.srt,text/plain"
                  className="hidden"
                  onChange={(e) => {
                    void handleFileLoad(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-100 bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.09] rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload File
                </button>
                {script.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setScript("");
                      setUploadedFileName(null);
                    }}
                    className="px-2.5 py-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Clear
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setScript(DEFAULT_SCRIPT);
                      setUploadedFileName(null);
                    }}
                    className="px-2.5 py-1.5 text-xs font-medium text-[#FF7A45] hover:text-[#FFA078] rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Load default
                  </button>
                )}
              </div>
            </div>

            <div className="relative flex-1 flex flex-col">
              <textarea
                value={script}
                onChange={(e) => setScript(e.target.value)}
                placeholder="Paste your voiceover script here, or drop a .txt, .md, or .srt file..."
                aria-label="Voiceover script text"
                className="flex-1 min-h-[290px] w-full px-4 py-4 text-[15px] sm:text-base leading-7 text-zinc-100 placeholder:text-zinc-500 bg-[#0B0C0F]/85 border border-white/[0.08] rounded-xl focus:bg-[#0B0C0F] focus:outline-none focus:border-[#FF5A1F]/70 transition-colors resize-y"
              />
              {isDragging && (
                <div className="pointer-events-none absolute inset-0 rounded-xl border-2 border-dashed border-[#FF5A1F] bg-[#0B0C0F]/80 flex items-center justify-center">
                  <span className="inline-flex items-center gap-2 text-sm font-medium text-white">
                    <Upload className="w-4 h-4 text-[#FF7A45]" />
                    Drop your .txt, .md, or .srt script
                  </span>
                </div>
              )}
            </div>

            {/* Pacing Fit Meter */}
            <div className="mt-4 pt-3.5 border-t border-white/[0.07] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-zinc-300">
                  <span>{paceLabel}</span>
                  <span aria-hidden="true" className="text-zinc-600">
                    ·
                  </span>
                  <span className="font-mono text-zinc-500 tabular-nums">
                    {estSeconds.toFixed(1)}s / {targetDuration}s target
                  </span>
                </div>

                {needsFit && (
                  <button
                    type="button"
                    onClick={() => void handleFitScriptToDuration()}
                    disabled={isFittingScript || isGenerating}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#FF7A45] hover:text-[#FFA078] disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    {isFittingScript ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Wand2 className="w-3.5 h-3.5" />
                    )}
                    Fit script to {targetDuration}s
                  </button>
                )}
              </div>

              <svg
                viewBox="0 0 100 4"
                preserveAspectRatio="none"
                aria-hidden="true"
                className="w-full h-1.5 rounded-full overflow-hidden block"
              >
                <rect width="100" height="4" rx="2" fill="rgba(255,255,255,0.08)" />
                <rect
                  width={Math.max(0, Math.min(100, paceRatio))}
                  height="4"
                  rx="2"
                  fill={paceBarColor}
                />
              </svg>

              <p className="text-[11px] text-zinc-500">
                Supports drag-and-drop for .txt, .md, and .srt subtitle files.
              </p>
            </div>
          </section>

          {/* 02. Voice & Delivery Deck */}
          <section
            aria-label="Voice selection"
            className="lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#121419] p-5 sm:p-6 flex flex-col justify-between gap-5"
          >
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-baseline gap-2.5">
                    <span className="font-mono text-xs font-medium text-[#FF7A45] tabular-nums">
                      02
                    </span>
                    <h2 className="font-display text-lg font-semibold tracking-tight text-zinc-50">
                      Voice & Delivery
                    </h2>
                  </div>
                  <p className="text-xs text-zinc-400 mt-1">
                    Cast a narrator and shape pacing
                  </p>
                </div>

                {/* Gender Filter Segmented Control */}
                <div
                  role="tablist"
                  aria-label="Filter voices by gender"
                  className="inline-flex items-center p-0.5 rounded-lg bg-[#0B0C0F] border border-white/[0.08] shrink-0"
                >
                  {(["All", "Female", "Male"] as GenderFilter[]).map((tab) => {
                    const active = genderFilter === tab;
                    return (
                      <button
                        key={tab}
                        role="tab"
                        aria-selected={active}
                        type="button"
                        onClick={() => setGenderFilter(tab)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                          active
                            ? "bg-white/[0.12] text-white"
                            : "text-zinc-500 hover:text-zinc-200"
                        }`}
                      >
                        {tab}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Voice Cards */}
              <div className="grid grid-cols-1 gap-2">
                {filteredVoices.map((voice) => {
                  const selected = voiceName === voice.id;
                  const bars = VOICE_WAVE_SIGNATURE[voice.id];
                  return (
                    <button
                      key={voice.id}
                      type="button"
                      onClick={() => handleSelectVoice(voice.id)}
                      className={`group w-full text-left px-3.5 py-2.5 rounded-xl border transition-all duration-150 flex items-start gap-3 ${
                        selected
                          ? "border-[#FF5A1F]/70 bg-[#FF5A1F]/[0.1] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                          : "border-white/[0.07] bg-[#0B0C0F]/55 hover:bg-white/[0.04] hover:border-white/[0.14]"
                      }`}
                    >
                      {/* Acoustic voice signature glyph */}
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border transition-colors ${
                          selected
                            ? "bg-[#FF5A1F]/20 border-[#FF5A1F]/40"
                            : "bg-white/[0.04] border-white/[0.07] group-hover:bg-white/[0.07]"
                        }`}
                      >
                        <svg viewBox="0 0 20 16" className="w-4 h-3.5">
                          {bars.map((amp, i) => {
                            const h = Math.max(3, amp * 13);
                            const y = (16 - h) / 2;
                            return (
                              <rect
                                key={i}
                                x={i * 4 + 0.5}
                                y={y}
                                width="2.4"
                                height={h}
                                rx="1.2"
                                fill={selected ? "#FF7A45" : "#71717A"}
                              />
                            );
                          })}
                        </svg>
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-sm font-semibold ${
                              selected ? "text-white" : "text-zinc-200"
                            }`}
                          >
                            {voice.name}
                          </span>
                          <span
                            className={`text-[11px] font-medium ${
                              selected ? "text-[#FF9E75]" : "text-zinc-500"
                            }`}
                          >
                            {voice.gender}
                          </span>
                        </div>
                        <p
                          className={`text-xs mt-0.5 line-clamp-1 ${
                            selected ? "text-zinc-300" : "text-zinc-400"
                          }`}
                        >
                          {voice.timbre}
                        </p>
                        {selected && (
                          <p className="text-[11px] text-zinc-400 mt-1 line-clamp-1">
                            Best for: {voice.bestFor}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Target Audio Duration Fader (15s - 60s) */}
              <div className="pt-2">
                <div className="flex items-center justify-between gap-2 mb-2.5">
                  <label
                    htmlFor="audio-duration-slider"
                    className="text-xs font-medium text-zinc-300"
                  >
                    Target Duration
                  </label>
                  <span className="font-mono text-sm font-semibold text-white tabular-nums">
                    {targetDuration}s
                  </span>
                </div>

                <div className="relative flex items-center h-5">
                  <svg
                    viewBox="0 0 100 6"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                    className="w-full h-1.5 rounded-full overflow-hidden pointer-events-none"
                  >
                    <rect
                      width="100"
                      height="6"
                      rx="3"
                      fill="rgba(255,255,255,0.1)"
                    />
                    <rect
                      width={faderPercent}
                      height="6"
                      rx="3"
                      fill="#FF5A1F"
                    />
                  </svg>
                  <input
                    id="audio-duration-slider"
                    type="range"
                    min={15}
                    max={60}
                    step={1}
                    value={targetDuration}
                    onChange={(e) => setTargetDuration(Number(e.target.value))}
                    className="studio-fader absolute inset-0 bg-transparent"
                  />
                </div>

                <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono text-zinc-500 tabular-nums">
                  {[15, 30, 45, 60].map((mark) => (
                    <button
                      key={mark}
                      type="button"
                      onClick={() => setTargetDuration(mark)}
                      className={`hover:text-zinc-100 transition-colors ${
                        targetDuration === mark
                          ? "text-[#FF7A45] font-semibold"
                          : ""
                      }`}
                    >
                      {mark}s
                    </button>
                  ))}
                </div>
              </div>

              {/* Voice & Pacing Notes */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="style-direction"
                    className="text-xs font-medium text-zinc-300"
                  >
                    Direction Notes (optional)
                  </label>
                  {direction && (
                    <button
                      type="button"
                      onClick={() => setDirection("")}
                      className="text-[11px] text-zinc-500 hover:text-zinc-200 transition-colors"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <textarea
                  id="style-direction"
                  rows={3}
                  value={direction}
                  onChange={(e) => setDirection(e.target.value)}
                  placeholder="Describe tone, pace, or delivery cues..."
                  className="w-full px-3.5 py-2.5 text-xs leading-relaxed text-zinc-200 placeholder:text-zinc-500 bg-[#0B0C0F]/85 border border-white/[0.08] rounded-xl focus:bg-[#0B0C0F] focus:outline-none focus:border-[#FF5A1F]/70 transition-colors resize-y"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={isGenerating || !script.trim()}
              className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3.5 text-sm font-semibold text-white bg-gradient-to-b from-[#FF6B2E] to-[#E24217] hover:from-[#FF7942] hover:to-[#EC4C21] disabled:from-zinc-800 disabled:to-zinc-800 disabled:text-zinc-500 rounded-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.24),0_8px_24px_rgba(255,90,31,0.28)] disabled:shadow-none active:scale-[0.99] transition-all duration-150 whitespace-nowrap"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Generating Audio...
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  Generate Audio
                </>
              )}
            </button>
          </section>
        </div>

        {/* 03. Broadcast Waveform Monitor & Export Console */}
        <section
          aria-label="Audio output and WAV export"
          className="rounded-2xl border border-white/[0.08] bg-[#121419] p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <div className="flex items-baseline gap-2.5">
                <span className="font-mono text-xs font-medium text-[#FF7A45] tabular-nums">
                  03
                </span>
                <h2 className="font-display text-lg font-semibold tracking-tight text-zinc-50">
                  Listen & Export
                </h2>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                {activeClip ? (
                  <>
                    <span className="font-mono text-zinc-200 tabular-nums">
                      Take #{String(activeClip.index).padStart(2, "0")}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-zinc-200">{activeClip.voiceName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {activeClip.targetDurationSec}s target
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {(activeClip.sampleRate / 1000).toFixed(0)} kHz WAV
                    </span>
                  </>
                ) : (
                  <span>
                    Generate your first take to preview the waveform and export a studio WAV
                  </span>
                )}
              </div>
            </div>

            <div className="font-mono text-base sm:text-lg font-medium tracking-tight text-zinc-50 tabular-nums">
              {formatTimecode(currentTime)}{" "}
              <span className="text-zinc-500">
                / {formatTimecode(duration)}
              </span>
            </div>
          </div>

          <div className="rounded-xl bg-[#0B0C0F] border border-white/[0.08] px-4 py-3.5">
            {timelineMarks.length > 0 && !isGenerating && (
              <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500 mb-2 tabular-nums">
                {timelineMarks.map((mark, i) => (
                  <span key={`${mark}-${i}`}>{mark}</span>
                ))}
              </div>
            )}

            {isGenerating ? (
              <div className="h-[88px] flex items-center justify-center gap-2.5 text-sm text-zinc-300">
                <Loader2 className="w-4 h-4 animate-spin text-[#FF6A2B]" />
                <span>Synthesizing voiceover with {voiceName}...</span>
              </div>
            ) : (
              <canvas
                ref={canvasRef}
                onClick={(e) => void handleSeek(e)}
                onMouseMove={handleWaveformMouseMove}
                onMouseLeave={() => setHoverRatio(null)}
                className={`w-full h-[88px] block transition-opacity duration-200 ${
                  isCrossfading ? "opacity-70" : "opacity-100"
                } ${activeClip ? "cursor-pointer" : "cursor-default"}`}
              />
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handlePlayPause()}
                disabled={!activeClip || isGenerating}
                className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-full transition-all duration-150 whitespace-nowrap shrink-0 disabled:bg-white/[0.06] disabled:text-zinc-600 ${
                  isPlaying
                    ? "bg-[#FF5A1F] text-white hover:bg-[#FF6E38]"
                    : "bg-zinc-100 text-[#0B0C0F] hover:bg-white"
                }`}
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-4 h-4 fill-current" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    Play
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleRestart()}
                disabled={!activeClip || isGenerating}
                aria-label="Restart playback"
                className="p-2.5 text-zinc-400 hover:text-white hover:bg-white/[0.07] disabled:text-zinc-700 rounded-full transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              {activeClip && (
                <span className="hidden sm:inline text-xs text-zinc-500 pl-1">
                  Click waveform to scrub
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => handleExport(activeClip)}
              disabled={!activeClip || isGenerating}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-gradient-to-b from-[#FF6B2E] to-[#E24217] hover:from-[#FF7942] hover:to-[#EC4C21] disabled:from-white/[0.06] disabled:to-white/[0.06] disabled:text-zinc-600 rounded-xl shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] disabled:shadow-none transition-all duration-150 whitespace-nowrap shrink-0"
            >
              {activeClip && exportedClipId === activeClip.id ? (
                <>
                  <Check className="w-4 h-4" />
                  Downloaded WAV
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  Download WAV
                </>
              )}
            </button>
          </div>

          {/* Session Takes Dock with smooth cross-fade auditioning */}
          {clips.length > 0 && (
            <div className="mt-6 pt-5 border-t border-white/[0.07]">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h3 className="text-xs font-medium text-zinc-300">
                  Session takes
                </h3>
                {clips.length > 1 && (
                  <span className="text-[11px] text-zinc-500">
                    Click any take to cross-fade audition
                  </span>
                )}
              </div>

              <div className="divide-y divide-white/[0.06] border border-white/[0.06] rounded-xl overflow-hidden bg-[#0B0C0F]/60">
                {clips.map((clip) => {
                  const isSelected = activeClip?.id === clip.id;
                  const isThisPlaying = isSelected && isPlaying;
                  return (
                    <div
                      key={clip.id}
                      className={`px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs transition-colors ${
                        isSelected
                          ? "bg-[#FF5A1F]/[0.08]"
                          : "hover:bg-white/[0.03]"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void handleSelectTake(clip)}
                        className="flex-1 text-left flex items-center gap-3 min-w-0"
                      >
                        <span
                          className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                            isThisPlaying
                              ? "bg-[#FF5A1F] text-white"
                              : isSelected
                              ? "bg-zinc-100 text-[#0B0C0F]"
                              : "bg-white/[0.08] text-zinc-300"
                          }`}
                        >
                          {isThisPlaying ? (
                            <Pause className="w-3 h-3 fill-current" />
                          ) : (
                            <Play className="w-3 h-3 fill-current ml-0.5" />
                          )}
                        </span>
                        <span className="font-mono text-zinc-500 tabular-nums">
                          #{String(clip.index).padStart(2, "0")}
                        </span>
                        <span
                          className={`font-medium truncate ${
                            isSelected ? "text-white" : "text-zinc-200"
                          }`}
                        >
                          {clip.voiceName}
                        </span>
                        <span aria-hidden="true" className="text-zinc-600">
                          ·
                        </span>
                        <span className="font-mono text-zinc-300 tabular-nums">
                          {formatTimecode(clip.durationSec)}
                        </span>
                        <span
                          aria-hidden="true"
                          className="hidden sm:inline text-zinc-600"
                        >
                          ·
                        </span>
                        <span className="hidden sm:inline text-zinc-500 font-mono tabular-nums">
                          {clip.createdAt}
                        </span>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleExport(clip)}
                          className="px-2.5 py-1 text-xs font-medium text-zinc-300 hover:text-white hover:bg-white/[0.08] rounded-md transition-colors whitespace-nowrap"
                        >
                          {exportedClipId === clip.id ? "Saved" : "WAV"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteClip(clip.id)}
                          aria-label="Delete take"
                          className="p-1.5 text-zinc-500 hover:text-red-400 hover:bg-red-500/10 rounded-md transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </main>

      <footer className="py-5 px-4 sm:px-6 text-center text-xs text-zinc-500">
        Dranzer Audio Generation · Built by Vicky for fellow editors and creators
      </footer>
    </div>
  );
}
