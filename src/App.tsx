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

const DEFAULT_SCRIPT = `Hi, I’m Vicky, a video editor. I built DAG to power my own video projects with fast, crisp AI voiceovers—and made it completely free so fellow editors and creators can elevate their work too.`;

const DEFAULT_DIRECTION = `Voice: Bright, polished, studio-clean female commercial narrator with crisp diction and a natural vocal smile.
Tone: Warm, upbeat, modern, and effortlessly confident—friendly and genuine, never overly salesy.
Pacing: Snappy, natural creator-promo tempo with clean pauses and a warm, welcoming finish.`;

const BAR_COUNT = 112;
const CROSSFADE_SECONDS = 0.24;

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

  const activeClip = useMemo(
    () => clips.find((c) => c.id === activeClipId) ?? clips[0] ?? null,
    [clips, activeClipId]
  );

  const { wordCount, estSeconds } = useMemo(() => {
    const cleaned = script.trim();
    const words = cleaned ? cleaned.split(/\s+/).filter(Boolean).length : 0;
    return { wordCount: words, estSeconds: estimateReadSeconds(cleaned) };
  }, [script]);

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

  // Render crisp studio waveform
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;
    const midY = h / 2;
    ctx.clearRect(0, 0, w, h);

    const bars =
      peaks.length > 0
        ? peaks
        : Array.from({ length: BAR_COUNT }, (_, i) =>
            Math.max(0.1, 0.18 + 0.1 * Math.sin(i * 0.25))
          );

    const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
    const gap = 2;
    const barW = Math.max(1.5, (w - gap * (bars.length - 1)) / bars.length);

    for (let i = 0; i < bars.length; i++) {
      const x = i * (barW + gap);
      const ratio = (x + barW / 2) / w;
      const barH = Math.max(3, bars[i] * (h - 14));
      const y = midY - barH / 2;

      ctx.fillStyle = !activeClip
        ? "#e4e4e7"
        : ratio <= progress
        ? "#E60023"
        : "#d4d4d8";

      ctx.beginPath();
      ctx.roundRect(x, y, barW, barH, 1.5);
      ctx.fill();
    }
  }, [peaks, currentTime, duration, activeClip]);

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

      // Clicking the currently active take toggles play/pause smoothly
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

      // Switching to a different take: cross-fade cleanly into the new take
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

      // Pre-decode so waveform appears immediately and cross-fade is instant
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

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 flex flex-col">
      {/* Simple Top Bar */}
      <header className="h-16 bg-white border-b border-zinc-200 px-6 flex items-center justify-between gap-6">
        <div className="inline-flex items-center gap-2.5 text-base font-bold tracking-tight text-zinc-900 whitespace-nowrap shrink-0">
          <span className="w-7 h-7 rounded-lg bg-[#E60023] text-white flex items-center justify-center">
            <AudioLines className="w-4 h-4" />
          </span>
          Dranzer Audio Generation
        </div>

        <button
          type="button"
          onClick={() => handleExport(activeClip)}
          disabled={!activeClip || isGenerating}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-zinc-900 bg-white border border-zinc-300 hover:bg-zinc-50 disabled:border-zinc-200 disabled:text-zinc-400 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          {activeClip && exportedClipId === activeClip.id ? (
            <>
              <Check className="w-4 h-4 text-emerald-600" />
              Exported WAV
            </>
          ) : (
            <>
              <Download className="w-4 h-4" />
              Export WAV
            </>
          )}
        </button>
      </header>

      {/* Main Centered Simple Workspace */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        {errorMessage && (
          <div
            role="alert"
            className="flex items-center justify-between gap-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={() => setErrorMessage(null)}
              className="text-xs font-medium text-red-700 hover:text-red-950 whitespace-nowrap shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Step 1 + Step 2 Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* 1. Upload / Paste Script */}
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
            className={`lg:col-span-7 bg-white border rounded-xl p-5 flex flex-col transition-colors ${
              isDragging ? "border-[#E60023] bg-red-50/20" : "border-zinc-200"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h1 className="text-base font-semibold text-zinc-900">
                  01. Upload or Paste Script
                </h1>
                <div className="mt-0.5 flex items-center gap-2 text-xs text-zinc-500">
                  <span className="font-mono tabular-nums">
                    {wordCount} words
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    ~{estSeconds.toFixed(1)}s read
                  </span>
                  {uploadedFileName && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-zinc-700 font-medium">
                        <FileText className="w-3 h-3" />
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-800 bg-zinc-100 hover:bg-zinc-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Upload File
                </button>
                {script.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setScript("");
                      setUploadedFileName(null);
                    }}
                    className="px-2.5 py-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            <textarea
              value={script}
              onChange={(e) => setScript(e.target.value)}
              placeholder="Paste your voiceover script here, or drop a .txt, .md, or .srt file..."
              aria-label="Voiceover script text"
              className="flex-1 min-h-[280px] w-full px-4 py-3.5 text-[15px] leading-relaxed text-zinc-900 bg-zinc-50/70 border border-zinc-200 rounded-lg focus:bg-white focus:outline-none focus:border-zinc-900 resize-y"
            />
            <p className="mt-2.5 text-xs text-zinc-400">
              Supports drag-and-drop for .txt, .md, and .srt subtitle files.
            </p>
          </section>

          {/* 2. Choose Voice + Direction + Generate */}
          <section
            aria-label="Voice selection"
            className="lg:col-span-5 bg-white border border-zinc-200 rounded-xl p-5 flex flex-col justify-between gap-5"
          >
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-semibold text-zinc-900">
                  02. Choose Voice
                </h2>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Pick a voice and optional delivery style
                </p>
              </div>

              <div className="grid grid-cols-1 gap-1.5">
                {VOICE_ROSTER.map((voice) => {
                  const selected = voiceName === voice.id;
                  return (
                    <button
                      key={voice.id}
                      type="button"
                      onClick={() => handleSelectVoice(voice.id)}
                      className={`w-full text-left px-3.5 py-2.5 rounded-lg border transition-colors ${
                        selected
                          ? "border-zinc-900 bg-zinc-900 text-white"
                          : "border-zinc-200 bg-white text-zinc-900 hover:bg-zinc-50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium">
                          {voice.name}
                        </span>
                        <span
                          className={`text-xs ${
                            selected ? "text-zinc-300" : "text-zinc-500"
                          }`}
                        >
                          {voice.gender}
                        </span>
                      </div>
                      <p
                        className={`text-xs mt-0.5 line-clamp-1 ${
                          selected ? "text-zinc-300" : "text-zinc-500"
                        }`}
                      >
                        {voice.timbre}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Target Audio Duration Slider (15s - 60s) */}
              <div className="pt-1">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="audio-duration-slider"
                    className="text-xs font-medium text-zinc-700"
                  >
                    Audio Duration
                  </label>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-zinc-900 tabular-nums">
                      {targetDuration}s
                    </span>
                    {script.trim().length > 0 &&
                      Math.abs(estSeconds - targetDuration) >= 4 && (
                        <button
                          type="button"
                          onClick={() => void handleFitScriptToDuration()}
                          disabled={isFittingScript || isGenerating}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#E60023] hover:text-[#C8001E] disabled:opacity-50 whitespace-nowrap"
                        >
                          {isFittingScript ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Wand2 className="w-3 h-3" />
                          )}
                          Fit script
                        </button>
                      )}
                  </div>
                </div>

                <input
                  id="audio-duration-slider"
                  type="range"
                  min={15}
                  max={60}
                  step={1}
                  value={targetDuration}
                  onChange={(e) => setTargetDuration(Number(e.target.value))}
                  className="w-full h-1.5 bg-zinc-200 rounded-lg appearance-none cursor-pointer accent-[#E60023]"
                />

                <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono text-zinc-400 tabular-nums">
                  {[15, 30, 45, 60].map((mark) => (
                    <button
                      key={mark}
                      type="button"
                      onClick={() => setTargetDuration(mark)}
                      className={`hover:text-zinc-900 transition-colors ${
                        targetDuration === mark ? "text-zinc-900 font-semibold" : ""
                      }`}
                    >
                      {mark}s
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="style-direction"
                    className="text-xs font-medium text-zinc-700"
                  >
                    Voice & Pacing Notes (optional)
                  </label>
                  {direction && (
                    <button
                      type="button"
                      onClick={() => setDirection("")}
                      className="text-xs text-zinc-400 hover:text-zinc-700"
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
                  className="w-full px-3 py-2 text-xs leading-relaxed text-zinc-800 bg-zinc-50/70 border border-zinc-200 rounded-lg focus:bg-white focus:outline-none focus:border-zinc-900 resize-y"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleGenerate()}
              disabled={isGenerating || !script.trim()}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#E60023] hover:bg-[#C8001E] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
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

        {/* 3. Play & Export Audio */}
        <section
          aria-label="Audio output and WAV export"
          className="bg-white border border-zinc-200 rounded-xl p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold text-zinc-900">
                03. Listen & Export
              </h2>
              <div className="mt-0.5 flex items-center gap-2 text-xs text-zinc-500">
                {activeClip ? (
                  <>
                    <span>Take #{String(activeClip.index).padStart(2, "0")}</span>
                    <span aria-hidden="true">·</span>
                    <span>{activeClip.voiceName}</span>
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
                    Your generated audio will appear here ready to play and export
                  </span>
                )}
              </div>
            </div>

            <div className="font-mono text-sm font-medium text-zinc-900 tabular-nums">
              {formatTimecode(currentTime)}{" "}
              <span className="text-zinc-400">/ {formatTimecode(duration)}</span>
            </div>
          </div>

          <div className="rounded-lg bg-zinc-50 border border-zinc-200/80 px-3 py-3">
            {isGenerating ? (
              <div className="h-16 flex items-center justify-center gap-2 text-sm text-zinc-700">
                <Loader2 className="w-4 h-4 animate-spin text-[#E60023]" />
                <span>Synthesizing voiceover with {voiceName}...</span>
              </div>
            ) : (
              <canvas
                ref={canvasRef}
                onClick={(e) => void handleSeek(e)}
                className={`w-full h-16 block transition-opacity duration-200 ${
                  isCrossfading ? "opacity-75" : "opacity-100"
                } ${activeClip ? "cursor-pointer" : "cursor-default"}`}
              />
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handlePlayPause()}
                disabled={!activeClip || isGenerating}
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
                    Play
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => void handleRestart()}
                disabled={!activeClip || isGenerating}
                aria-label="Restart playback"
                className="p-2 text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100 disabled:text-zinc-300 rounded-lg transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleExport(activeClip)}
              disabled={!activeClip || isGenerating}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#E60023] hover:bg-[#C8001E] disabled:bg-zinc-200 disabled:text-zinc-400 rounded-lg transition-colors whitespace-nowrap shrink-0"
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

          {/* Session takes list with smooth equal-power cross-fade auditioning */}
          {clips.length > 1 && (
            <div className="mt-5 pt-4 border-t border-zinc-200">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium text-zinc-500">
                  Session takes — click any take to cross-fade audition
                </span>
              </div>
              <div className="divide-y divide-zinc-100">
                {clips.map((clip) => {
                  const isSelected = activeClip?.id === clip.id;
                  const isThisPlaying = isSelected && isPlaying;
                  return (
                    <div
                      key={clip.id}
                      className={`py-2 px-2 -mx-2 rounded-lg flex items-center justify-between gap-3 text-xs transition-colors ${
                        isSelected ? "bg-zinc-50" : "hover:bg-zinc-50/70"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void handleSelectTake(clip)}
                        className={`flex-1 text-left flex items-center gap-2.5 min-w-0 ${
                          isSelected
                            ? "font-semibold text-zinc-900"
                            : "text-zinc-600 hover:text-zinc-900"
                        }`}
                      >
                        <span
                          className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                            isThisPlaying
                              ? "bg-[#E60023] text-white"
                              : "bg-zinc-200/80 text-zinc-700"
                          }`}
                        >
                          {isThisPlaying ? (
                            <Pause className="w-3 h-3 fill-current" />
                          ) : (
                            <Play className="w-3 h-3 fill-current ml-0.5" />
                          )}
                        </span>
                        <span className="font-mono text-zinc-400 tabular-nums">
                          #{String(clip.index).padStart(2, "0")}
                        </span>
                        <span>{clip.voiceName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {formatTimecode(clip.durationSec)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="text-zinc-400">{clip.createdAt}</span>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleExport(clip)}
                          className="px-2.5 py-1 text-zinc-700 hover:text-zinc-900 hover:bg-zinc-200/60 rounded-md whitespace-nowrap"
                        >
                          {exportedClipId === clip.id ? "Saved" : "WAV"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteClip(clip.id)}
                          aria-label="Delete take"
                          className="p-1 text-zinc-400 hover:text-red-600 rounded-md"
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
    </div>
  );
}
