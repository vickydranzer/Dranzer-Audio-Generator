import React, { useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Loader2,
  Play,
  Plus,
  Trash2,
  Wand2,
} from "lucide-react";
import { VOCAL_CUES_DUAL, VOCAL_CUES_SINGLE } from "../data/presets";
import type {
  ScriptBeat,
  ScriptViewMode,
  SpotMode,
} from "../types/studio";
import { estimateReadSeconds } from "../utils/storage";

interface ScriptEditorProps {
  projectName: string;
  targetSeconds: number;
  mode: SpotMode;
  speakerAName: string;
  speakerBName: string;
  scriptView: ScriptViewMode;
  beats: ScriptBeat[];
  isGenerating: boolean;
  auditioningBeatId: string | null;
  isPolishing: boolean;
  onProjectNameChange: (name: string) => void;
  onTargetSecondsChange: (seconds: number) => void;
  onScriptViewChange: (view: ScriptViewMode) => void;
  onUpdateBeat: (id: string, patch: Partial<ScriptBeat>) => void;
  onAddBeat: () => void;
  onRemoveBeat: (id: string) => void;
  onMoveBeat: (index: number, direction: -1 | 1) => void;
  onReplaceAllBeatsText: (fullText: string) => void;
  onAuditionBeat: (beat: ScriptBeat) => void;
  onPolishScript: () => void;
}

const TARGET_WINDOWS = [15, 20, 30];

export const ScriptEditor: React.FC<ScriptEditorProps> = ({
  projectName,
  targetSeconds,
  mode,
  speakerAName,
  speakerBName,
  scriptView,
  beats,
  isGenerating,
  auditioningBeatId,
  isPolishing,
  onProjectNameChange,
  onTargetSecondsChange,
  onScriptViewChange,
  onUpdateBeat,
  onAddBeat,
  onRemoveBeat,
  onMoveBeat,
  onReplaceAllBeatsText,
  onAuditionBeat,
  onPolishScript,
}) => {
  const [focusedBeatId, setFocusedBeatId] = useState<string | null>(
    beats[0]?.id ?? null
  );
  const textareaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const fullScriptRef = useRef<HTMLTextAreaElement | null>(null);

  const combinedScript = useMemo(
    () => beats.map((b) => b.text).join("\n\n"),
    [beats]
  );

  const { totalWords, totalSeconds } = useMemo(() => {
    const joined = beats.map((b) => b.text).join(" ");
    const cleaned = joined
      .replace(/<[^>]+>/g, " ")
      .replace(/\|[^|]+\|/g, " ")
      .trim();
    const words = cleaned ? cleaned.split(/\s+/).filter(Boolean).length : 0;
    const secs = beats.reduce((sum, b) => sum + estimateReadSeconds(b.text), 0);
    return { totalWords: words, totalSeconds: Number(secs.toFixed(1)) };
  }, [beats]);

  const vocalCues = mode === "dual" ? VOCAL_CUES_DUAL : VOCAL_CUES_SINGLE;

  const insertCueAtCursor = (cueValue: string) => {
    if (scriptView === "full" && mode === "single") {
      const el = fullScriptRef.current;
      if (!el) return;
      const start = el.selectionStart ?? combinedScript.length;
      const end = el.selectionEnd ?? combinedScript.length;
      const updated =
        combinedScript.slice(0, start) + cueValue + combinedScript.slice(end);
      onReplaceAllBeatsText(updated);
      requestAnimationFrame(() => {
        el.focus();
        const pos = start + cueValue.length;
        el.setSelectionRange(pos, pos);
      });
      return;
    }

    const targetId =
      focusedBeatId && beats.some((b) => b.id === focusedBeatId)
        ? focusedBeatId
        : beats[0]?.id;
    if (!targetId) return;
    const beat = beats.find((b) => b.id === targetId);
    if (!beat) return;

    const el = textareaRefs.current[targetId];
    const start = el?.selectionStart ?? beat.text.length;
    const end = el?.selectionEnd ?? beat.text.length;
    const nextText = beat.text.slice(0, start) + cueValue + beat.text.slice(end);
    onUpdateBeat(targetId, { text: nextText });

    requestAnimationFrame(() => {
      if (el) {
        el.focus();
        const pos = start + cueValue.length;
        el.setSelectionRange(pos, pos);
      }
    });
  };

  const timingStatus =
    totalSeconds <= targetSeconds + 1.2 && totalSeconds >= targetSeconds - 3.5
      ? "On pace"
      : totalSeconds > targetSeconds + 1.2
      ? "Trim copy"
      : "Room to breathe";

  return (
    <section
      aria-label="Commercial script editor"
      className="bg-white border border-zinc-200 rounded-xl p-5 flex flex-col"
    >
      {/* Spot title + view toggle */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-zinc-200">
        <div className="flex-1 min-w-[200px]">
          <label htmlFor="spot-title-input" className="sr-only">
            Spot project name
          </label>
          <input
            id="spot-title-input"
            type="text"
            value={projectName}
            onChange={(e) => onProjectNameChange(e.target.value)}
            className="w-full text-lg font-semibold text-zinc-900 bg-transparent border-0 p-0 focus:outline-none focus:ring-0"
            placeholder="Untitled Commercial Spot"
          />
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
            <span className="font-mono tabular-nums text-zinc-800 font-medium">
              ~{totalSeconds.toFixed(1)}s read
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{totalWords} words</span>
            <span aria-hidden="true">·</span>
            <span
              className={
                timingStatus === "On pace"
                  ? "text-emerald-700 font-medium"
                  : timingStatus === "Trim copy"
                  ? "text-amber-700 font-medium"
                  : "text-zinc-500"
              }
            >
              {timingStatus} ({targetSeconds}s slot)
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Target window selector */}
          <div
            role="group"
            aria-label="Target commercial duration"
            className="flex items-center gap-0.5 p-0.5 bg-zinc-100 rounded-lg"
          >
            {TARGET_WINDOWS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => onTargetSecondsChange(sec)}
                className={`px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  targetSeconds === sec
                    ? "bg-white text-zinc-900 font-medium shadow-xs"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>

          {mode === "single" && (
            <div
              role="group"
              aria-label="Script editor view"
              className="flex items-center gap-0.5 p-0.5 bg-zinc-100 rounded-lg"
            >
              <button
                type="button"
                onClick={() => onScriptViewChange("beats")}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  scriptView === "beats"
                    ? "bg-white text-zinc-900 shadow-xs"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                Beat Sheet
              </button>
              <button
                type="button"
                onClick={() => onScriptViewChange("full")}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  scriptView === "full"
                    ? "bg-white text-zinc-900 shadow-xs"
                    : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                Full Script
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Vocal cues & timing assistant bar */}
      <div className="py-3 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-zinc-500 mr-1">Insert cue:</span>
          {vocalCues.map((cue) => (
            <button
              key={cue.label}
              type="button"
              title={cue.title}
              onClick={() => insertCueAtCursor(cue.value)}
              className="px-2 py-1 text-xs font-mono text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {cue.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onPolishScript}
          disabled={isPolishing || isGenerating || beats.length === 0}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-700 border border-zinc-200 hover:bg-zinc-50 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          {isPolishing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Wand2 className="w-3.5 h-3.5" />
          )}
          Fit Copy to {targetSeconds}s
        </button>
      </div>

      {/* Editor Body */}
      {scriptView === "full" && mode === "single" ? (
        <div className="pt-4">
          <label
            htmlFor="full-script-textarea"
            className="block text-xs font-medium text-zinc-600 mb-2"
          >
            Continuous commercial read (rendered in one unified studio pass)
          </label>
          <textarea
            ref={fullScriptRef}
            id="full-script-textarea"
            rows={10}
            value={combinedScript}
            onChange={(e) => onReplaceAllBeatsText(e.target.value)}
            placeholder="Write your commercial voiceover script here..."
            className="w-full px-4 py-3.5 text-base leading-relaxed text-zinc-900 bg-zinc-50/70 border border-zinc-200 rounded-lg focus:bg-white focus:outline-none focus:border-zinc-900 resize-y"
          />
          <p className="mt-2 text-xs text-zinc-500">
            Separate paragraphs with a blank line to automatically map them back into individual beats.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-zinc-200">
          {beats.map((beat, index) => {
            const beatSec = estimateReadSeconds(beat.text);
            const isAuditioningThis = auditioningBeatId === beat.id;

            return (
              <div key={beat.id} className="py-4 first:pt-4 last:pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <span className="font-mono text-xs font-semibold text-zinc-400 tabular-nums shrink-0">
                      {String(index + 1).padStart(2, "0")}.
                    </span>

                    <input
                      type="text"
                      value={beat.label}
                      onChange={(e) =>
                        onUpdateBeat(beat.id, { label: e.target.value })
                      }
                      aria-label={`Beat ${index + 1} label`}
                      className="text-sm font-semibold text-zinc-900 bg-transparent border-0 p-0 focus:outline-none w-40 sm:w-48"
                    />

                    {mode === "dual" && (
                      <select
                        value={beat.speaker || speakerAName}
                        onChange={(e) =>
                          onUpdateBeat(beat.id, { speaker: e.target.value })
                        }
                        aria-label={`Speaker for beat ${index + 1}`}
                        className="px-2 py-1 text-xs font-medium text-zinc-800 bg-zinc-100 border border-zinc-200 rounded-md focus:outline-none focus:border-zinc-900"
                      >
                        <option value={speakerAName}>{speakerAName}</option>
                        <option value={speakerBName}>{speakerBName}</option>
                      </select>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono text-xs text-zinc-400 tabular-nums mr-1.5">
                      ~{beatSec.toFixed(1)}s
                    </span>

                    <button
                      type="button"
                      onClick={() => onAuditionBeat(beat)}
                      disabled={isGenerating || !beat.text.trim()}
                      title="Audition only this beat"
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:text-zinc-900 hover:bg-zinc-100 disabled:opacity-40 rounded-md transition-colors whitespace-nowrap shrink-0"
                    >
                      {isAuditioningThis ? (
                        <Loader2 className="w-3 h-3 animate-spin text-[#E60023]" />
                      ) : (
                        <Play className="w-3 h-3 fill-current" />
                      )}
                      Audition
                    </button>

                    <button
                      type="button"
                      onClick={() => onMoveBeat(index, -1)}
                      disabled={index === 0}
                      aria-label="Move beat up"
                      className="p-1.5 text-zinc-400 hover:text-zinc-900 disabled:opacity-30 rounded-md"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onMoveBeat(index, 1)}
                      disabled={index === beats.length - 1}
                      aria-label="Move beat down"
                      className="p-1.5 text-zinc-400 hover:text-zinc-900 disabled:opacity-30 rounded-md"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onRemoveBeat(beat.id)}
                      disabled={beats.length <= 1}
                      aria-label="Remove beat"
                      className="p-1.5 text-zinc-400 hover:text-red-600 disabled:opacity-30 rounded-md"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Per-beat pacing / delivery cue */}
                <div className="mb-2">
                  <input
                    type="text"
                    value={beat.cue}
                    onChange={(e) =>
                      onUpdateBeat(beat.id, { cue: e.target.value })
                    }
                    placeholder="Delivery cue for this beat (e.g., Curious and inviting, slight vocal smile)"
                    aria-label={`Delivery cue for beat ${index + 1}`}
                    className="w-full px-3 py-1.5 text-xs text-zinc-600 bg-zinc-50 border border-zinc-200/80 rounded-md focus:bg-white focus:text-zinc-900 focus:outline-none focus:border-zinc-900"
                  />
                </div>

                {/* Spoken commercial copy */}
                <textarea
                  ref={(el) => {
                    textareaRefs.current[beat.id] = el;
                  }}
                  rows={beat.text.length > 90 ? 3 : 2}
                  value={beat.text}
                  onFocus={() => setFocusedBeatId(beat.id)}
                  onChange={(e) =>
                    onUpdateBeat(beat.id, { text: e.target.value })
                  }
                  placeholder="Enter spoken voiceover copy for this beat..."
                  aria-label={`Spoken copy for beat ${index + 1}`}
                  className="w-full px-3.5 py-2.5 text-[15px] leading-relaxed text-zinc-900 bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-zinc-900 resize-y"
                />
              </div>
            );
          })}
        </div>
      )}

      {/* Add beat footer */}
      {(scriptView === "beats" || mode === "dual") && (
        <div className="mt-3 pt-3 border-t border-zinc-200 flex items-center justify-between">
          <button
            type="button"
            onClick={onAddBeat}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-700 hover:text-zinc-900 hover:bg-zinc-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Beat
          </button>
          <span className="text-xs text-zinc-400">
            Each beat sends tailored style direction to Gemini 3.8 Flash TTS
          </span>
        </div>
      )}
    </section>
  );
};
