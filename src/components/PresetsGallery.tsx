import React from "react";
import { ArrowRight } from "lucide-react";
import { SPOT_PRESETS } from "../data/presets";
import type { SpotProject } from "../types/studio";

interface PresetsGalleryProps {
  activeProjectId: string;
  onLoadPreset: (preset: SpotProject) => void;
}

export const PresetsGallery: React.FC<PresetsGalleryProps> = ({
  activeProjectId,
  onLoadPreset,
}) => {
  return (
    <section aria-label="Commercial spot presets" className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold text-zinc-900">
          Commercial Spot Presets
        </h2>
        <p className="text-sm text-zinc-500 mt-1">
          Load a curated voiceover brief and beat structure directly into the Studio Booth.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {SPOT_PRESETS.map((preset) => {
          const isCurrent = activeProjectId === preset.id;

          return (
            <article
              key={preset.id}
              className="bg-white border border-zinc-200 rounded-xl p-5 flex flex-col justify-between gap-5"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-zinc-900">
                      {preset.name}
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                      <span>{preset.brand}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {preset.targetSeconds}s spot
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {preset.mode === "dual"
                          ? `${preset.direction.voiceName} & ${preset.direction.secondaryVoiceName}`
                          : preset.direction.voiceName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{preset.beats.length} beats</span>
                    </div>
                  </div>
                </div>

                <p className="mt-3 text-sm text-zinc-600 leading-relaxed">
                  {preset.summary}
                </p>

                <div className="mt-4 pt-4 border-t border-zinc-100 space-y-2 text-xs text-zinc-600">
                  <p className="line-clamp-2">
                    <span className="font-semibold text-zinc-800">Voice: </span>
                    {preset.direction.voiceBrief}
                  </p>
                  <p className="line-clamp-2">
                    <span className="font-semibold text-zinc-800">Pacing: </span>
                    {preset.direction.pacingBrief}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-zinc-100">
                <span className="text-xs text-zinc-500">
                  {isCurrent ? "Currently active in booth" : "Ready to load"}
                </span>

                <button
                  type="button"
                  onClick={() => onLoadPreset(preset)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    isCurrent
                      ? "bg-zinc-100 text-zinc-900 hover:bg-zinc-200"
                      : "bg-zinc-900 text-white hover:bg-zinc-800"
                  }`}
                >
                  {isCurrent ? "Reset to Default" : "Load into Booth"}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
