import React from "react";
import { RotateCcw } from "lucide-react";
import {
  QUICK_DIRECTION_MODIFIERS,
  VOICE_ROSTER,
} from "../data/presets";
import type { SpotMode, VoiceDirection, VoiceId } from "../types/studio";

interface DirectionPanelProps {
  mode: SpotMode;
  direction: VoiceDirection;
  onModeChange: (mode: SpotMode) => void;
  onDirectionChange: (patch: Partial<VoiceDirection>) => void;
  onResetDirection: () => void;
}

export const DirectionPanel: React.FC<DirectionPanelProps> = ({
  mode,
  direction,
  onModeChange,
  onDirectionChange,
  onResetDirection,
}) => {
  const applyModifier = (
    field: "voiceBrief" | "toneBrief" | "pacingBrief",
    snippet: string
  ) => {
    const current = direction[field].trim();
    if (current.toLowerCase().includes(snippet.toLowerCase())) return;
    const separator = current.length === 0 ? "" : current.endsWith(".") ? " " : " ";
    onDirectionChange({ [field]: `${current}${separator}${snippet}` });
  };

  return (
    <section
      aria-label="Voice direction"
      className="bg-white border border-zinc-200 rounded-xl p-5 flex flex-col gap-5"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-zinc-900">
            Voice Direction
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Direct timbre, emotional tone, and rhythmic pacing
          </p>
        </div>

        <button
          type="button"
          onClick={onResetDirection}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Brief
        </button>
      </div>

      {/* Format mode segmented control */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-zinc-700">Format</span>
          <span className="text-xs text-zinc-500">
            {mode === "single" ? "Single narrator" : "Two-voice dialogue"}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-1 p-1 bg-zinc-100 rounded-lg">
          <button
            type="button"
            onClick={() => onModeChange("single")}
            className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === "single"
                ? "bg-white text-zinc-900 shadow-xs"
                : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            Single Narrator
          </button>
          <button
            type="button"
            onClick={() => onModeChange("dual")}
            className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === "dual"
                ? "bg-white text-zinc-900 shadow-xs"
                : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            Dual Speaker
          </button>
        </div>
      </div>

      {/* Studio Voice Talent Selection */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-xs font-medium text-zinc-700">
            {mode === "dual" ? "Primary Voice (Speaker A)" : "Voice Talent"}
          </label>
          <span className="text-xs text-zinc-500">
            {VOICE_ROSTER.find((v) => v.id === direction.voiceName)?.gender} · Studio Prebuilt
          </span>
        </div>

        <div className="grid grid-cols-1 gap-1.5">
          {VOICE_ROSTER.map((voice) => {
            const active = direction.voiceName === voice.id;
            return (
              <button
                key={voice.id}
                type="button"
                onClick={() =>
                  onDirectionChange({ voiceName: voice.id as VoiceId })
                }
                className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors ${
                  active
                    ? "border-zinc-900 bg-zinc-900 text-white"
                    : "border-zinc-200 bg-white text-zinc-900 hover:border-zinc-300 hover:bg-zinc-50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium">{voice.name}</span>
                  <span
                    className={`text-xs ${
                      active ? "text-zinc-300" : "text-zinc-500"
                    }`}
                  >
                    {voice.gender}
                  </span>
                </div>
                <p
                  className={`text-xs mt-0.5 line-clamp-1 ${
                    active ? "text-zinc-300" : "text-zinc-500"
                  }`}
                >
                  {voice.timbre}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Secondary speaker controls for dual-speaker mode */}
      {mode === "dual" && (
        <div className="pt-4 border-t border-zinc-200 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="speaker-a-name"
                className="block text-xs font-medium text-zinc-700 mb-1"
              >
                Speaker A Name
              </label>
              <input
                id="speaker-a-name"
                type="text"
                value={direction.speakerAName}
                onChange={(e) =>
                  onDirectionChange({ speakerAName: e.target.value })
                }
                className="w-full px-3 py-2 text-sm bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-zinc-900"
              />
            </div>
            <div>
              <label
                htmlFor="speaker-b-name"
                className="block text-xs font-medium text-zinc-700 mb-1"
              >
                Speaker B Name
              </label>
              <input
                id="speaker-b-name"
                type="text"
                value={direction.speakerBName}
                onChange={(e) =>
                  onDirectionChange({ speakerBName: e.target.value })
                }
                className="w-full px-3 py-2 text-sm bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-zinc-900"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="secondary-voice-select"
              className="block text-xs font-medium text-zinc-700 mb-1"
            >
              Secondary Voice ({direction.speakerBName || "Speaker B"})
            </label>
            <select
              id="secondary-voice-select"
              value={direction.secondaryVoiceName}
              onChange={(e) =>
                onDirectionChange({
                  secondaryVoiceName: e.target.value as VoiceId,
                })
              }
              className="w-full px-3 py-2 text-sm bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-zinc-900"
            >
              {VOICE_ROSTER.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} — {v.gender} ({v.timbre})
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Structured Voice / Tone / Pacing Director's Brief */}
      <div className="pt-4 border-t border-zinc-200 space-y-4">
        <div>
          <label
            htmlFor="brief-voice"
            className="block text-xs font-semibold text-zinc-800 mb-1.5"
          >
            Voice
          </label>
          <textarea
            id="brief-voice"
            rows={3}
            value={direction.voiceBrief}
            onChange={(e) => onDirectionChange({ voiceBrief: e.target.value })}
            placeholder="Describe age, gender, texture, diction, and vocal smile..."
            className="w-full px-3 py-2.5 text-sm leading-relaxed text-zinc-900 bg-zinc-50/70 border border-zinc-200 rounded-lg focus:bg-white focus:outline-none focus:border-zinc-900 resize-y"
          />
        </div>

        <div>
          <label
            htmlFor="brief-tone"
            className="block text-xs font-semibold text-zinc-800 mb-1.5"
          >
            Tone
          </label>
          <textarea
            id="brief-tone"
            rows={3}
            value={direction.toneBrief}
            onChange={(e) => onDirectionChange({ toneBrief: e.target.value })}
            placeholder="Describe emotional energy, confidence, and brand references..."
            className="w-full px-3 py-2.5 text-sm leading-relaxed text-zinc-900 bg-zinc-50/70 border border-zinc-200 rounded-lg focus:bg-white focus:outline-none focus:border-zinc-900 resize-y"
          />
        </div>

        <div>
          <label
            htmlFor="brief-pacing"
            className="block text-xs font-semibold text-zinc-800 mb-1.5"
          >
            Pacing
          </label>
          <textarea
            id="brief-pacing"
            rows={4}
            value={direction.pacingBrief}
            onChange={(e) => onDirectionChange({ pacingBrief: e.target.value })}
            placeholder="Describe tempo, pauses, rhythmic hits, and closing cadence..."
            className="w-full px-3 py-2.5 text-sm leading-relaxed text-zinc-900 bg-zinc-50/70 border border-zinc-200 rounded-lg focus:bg-white focus:outline-none focus:border-zinc-900 resize-y"
          />
        </div>

        {/* Functional quick-append direction refinements */}
        <div>
          <span className="block text-xs font-medium text-zinc-500 mb-2">
            Quick direction refinements
          </span>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_DIRECTION_MODIFIERS.map((mod) => (
              <button
                key={mod.id}
                type="button"
                onClick={() => applyModifier(mod.field, mod.snippet)}
                className="px-2.5 py-1.5 text-xs font-medium text-zinc-700 bg-zinc-100 hover:bg-zinc-200/80 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {mod.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
