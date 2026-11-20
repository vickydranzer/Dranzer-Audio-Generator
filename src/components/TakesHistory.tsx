import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Download,
  Pause,
  Play,
  Search,
  Star,
  Trash2,
} from "lucide-react";
import type { TakeRecord } from "../types/studio";
import {
  base64ToWavBlobUrl,
  formatTimecode,
  triggerWavDownload,
} from "../utils/storage";

interface TakesHistoryProps {
  takes: TakeRecord[];
  activeTakeId: string | null;
  onSelectTake: (take: TakeRecord) => void;
  onRestoreTakeConfig: (take: TakeRecord) => void;
  onToggleStar: (id: string) => void;
  onDeleteTake: (id: string) => void;
  onGoToBooth: () => void;
}

export const TakesHistory: React.FC<TakesHistoryProps> = ({
  takes,
  activeTakeId,
  onSelectTake,
  onRestoreTakeConfig,
  onToggleStar,
  onDeleteTake,
  onGoToBooth,
}) => {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "starred">("all");
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
      }
    };
  }, []);

  const filteredTakes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return takes.filter((take) => {
      if (filter === "starred" && !take.starred) return false;
      if (!q) return true;
      return (
        take.projectName.toLowerCase().includes(q) ||
        take.label.toLowerCase().includes(q) ||
        take.scriptPreview.toLowerCase().includes(q) ||
        take.voiceName.toLowerCase().includes(q)
      );
    });
  }, [takes, query, filter]);

  const handleTogglePlay = async (take: TakeRecord) => {
    if (playingId === take.id && audioRef.current) {
      audioRef.current.pause();
      setPlayingId(null);
      return;
    }

    if (audioRef.current) {
      audioRef.current.pause();
    }
    if (blobUrlRef.current) {
      URL.revokeObjectURL(blobUrlRef.current);
    }

    const url = base64ToWavBlobUrl(take.audioBase64);
    blobUrlRef.current = url;
    const audio = new Audio(url);
    audioRef.current = audio;
    audio.onended = () => setPlayingId(null);
    setPlayingId(take.id);
    try {
      await audio.play();
    } catch {
      setPlayingId(null);
    }
  };

  const formatTimestamp = (iso: string) => {
    try {
      return new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(iso));
    } catch {
      return "";
    }
  };

  return (
    <section
      aria-label="Recorded studio takes"
      className="bg-white border border-zinc-200 rounded-xl overflow-hidden"
    >
      {/* Toolbar */}
      <div className="p-5 border-b border-zinc-200 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-zinc-900">
            Session Takes
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Compare generated voiceover takes side-by-side and restore any brief into the booth
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter takes..."
              aria-label="Filter recorded takes"
              className="pl-8 pr-3 py-1.5 text-xs bg-zinc-50 border border-zinc-200 rounded-lg focus:bg-white focus:outline-none focus:border-zinc-900 w-48"
            />
          </div>

          <div className="flex items-center gap-0.5 p-0.5 bg-zinc-100 rounded-lg">
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === "all"
                  ? "bg-white text-zinc-900 shadow-xs"
                  : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              All ({takes.length})
            </button>
            <button
              type="button"
              onClick={() => setFilter("starred")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                filter === "starred"
                  ? "bg-white text-zinc-900 shadow-xs"
                  : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              Selected ({takes.filter((t) => t.starred).length})
            </button>
          </div>
        </div>
      </div>

      {/* Empty state */}
      {takes.length === 0 ? (
        <div className="py-16 px-6 text-center">
          <h3 className="text-sm font-semibold text-zinc-900">
            No voiceover takes recorded yet
          </h3>
          <p className="mt-1 text-sm text-zinc-500 max-w-md mx-auto">
            Generate your first commercial take in the Studio Booth. Every take is stored locally in your browser with its exact script and direction snapshot.
          </p>
          <button
            type="button"
            onClick={onGoToBooth}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#E60023] hover:bg-[#C8001E] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Open Studio Booth
          </button>
        </div>
      ) : filteredTakes.length === 0 ? (
        <div className="py-12 px-6 text-center text-sm text-zinc-500">
          No takes match your current filter.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-200 bg-zinc-50/70 text-xs font-medium text-zinc-500">
                <th className="py-3 pl-5 pr-3 w-20">Take</th>
                <th className="py-3 px-3">Spot & Script Preview</th>
                <th className="py-3 px-3 w-36">Voice</th>
                <th className="py-3 px-3 w-28 text-right">Duration</th>
                <th className="py-3 px-3 w-36 text-right">Recorded</th>
                <th className="py-3 pl-3 pr-5 w-48 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 text-sm">
              {filteredTakes.map((take) => {
                const isPlaying = playingId === take.id;
                const isActive = activeTakeId === take.id;

                return (
                  <tr
                    key={take.id}
                    className={`transition-colors ${
                      isActive ? "bg-zinc-50" : "hover:bg-zinc-50/60"
                    }`}
                  >
                    <td className="py-3.5 pl-5 pr-3 align-middle">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleTogglePlay(take)}
                          aria-label={isPlaying ? "Pause take" : "Play take"}
                          className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
                            isPlaying
                              ? "bg-[#E60023] text-white"
                              : "bg-zinc-100 text-zinc-800 hover:bg-zinc-200"
                          }`}
                        >
                          {isPlaying ? (
                            <Pause className="w-3.5 h-3.5 fill-current" />
                          ) : (
                            <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                          )}
                        </button>
                        <span className="font-mono text-xs font-semibold text-zinc-700 tabular-nums">
                          #{String(take.takeNumber).padStart(2, "0")}
                        </span>
                      </div>
                    </td>

                    <td className="py-3.5 px-3 align-middle max-w-md">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectTake(take);
                          onGoToBooth();
                        }}
                        className="text-left group"
                      >
                        <div className="font-medium text-zinc-900 group-hover:text-[#E60023] transition-colors">
                          {take.projectName}
                          <span className="text-zinc-400 font-normal">
                            {" "}
                            · {take.label}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-500 line-clamp-1 mt-0.5">
                          {take.scriptPreview}
                        </p>
                      </button>
                    </td>

                    <td className="py-3.5 px-3 align-middle text-xs text-zinc-700">
                      {take.mode === "dual" && take.secondaryVoiceName
                        ? `${take.voiceName} + ${take.secondaryVoiceName}`
                        : take.voiceName}
                    </td>

                    <td className="py-3.5 px-3 align-middle text-right font-mono text-xs text-zinc-800 tabular-nums">
                      {formatTimecode(take.durationSec)}
                    </td>

                    <td className="py-3.5 px-3 align-middle text-right text-xs text-zinc-500 tabular-nums whitespace-nowrap">
                      {formatTimestamp(take.createdAt)}
                    </td>

                    <td className="py-3.5 pl-3 pr-5 align-middle text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onToggleStar(take.id)}
                          aria-label={
                            take.starred ? "Remove selection" : "Mark as selected"
                          }
                          title={take.starred ? "Selected take" : "Select take"}
                          className="p-1.5 text-zinc-400 hover:text-amber-600 rounded-md"
                        >
                          <Star
                            className={`w-4 h-4 ${
                              take.starred
                                ? "fill-amber-500 text-amber-500"
                                : ""
                            }`}
                          />
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            onRestoreTakeConfig(take);
                            onGoToBooth();
                          }}
                          title="Load take script & direction into Booth"
                          className="p-1.5 text-zinc-500 hover:text-zinc-900 rounded-md"
                        >
                          <ArrowUpRight className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => triggerWavDownload(take)}
                          title="Download 24 kHz WAV"
                          className="p-1.5 text-zinc-500 hover:text-zinc-900 rounded-md"
                        >
                          <Download className="w-4 h-4" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onDeleteTake(take.id)}
                          title="Delete take"
                          className="p-1.5 text-zinc-400 hover:text-red-600 rounded-md"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
