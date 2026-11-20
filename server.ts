import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_VOICES = new Set(["Kore", "Zephyr", "Puck", "Charon", "Fenrir"]);
const MALE_VOICES = new Set(["Puck", "Charon", "Fenrir"]);

function alignStyleWithVoiceGender(style: string, voiceName: string): string {
  const isMale = MALE_VOICES.has(voiceName);
  const cleaned = isMale
    ? style
        .replace(/\bfemale\b/gi, "male")
        .replace(/\bwoman\b/gi, "man")
        .replace(/\bgirl\b/gi, "guy")
    : style
        .replace(/\bmale\b/gi, "female")
        .replace(/\bman\b/gi, "woman");

  const genderHint = isMale
    ? "Spoken by a natural male voice."
    : "Spoken by a natural female voice.";

  return cleaned.trim() ? `${genderHint} ${cleaned.trim()}` : genderHint;
}

interface BeatPayload {
  id: string;
  label: string;
  speaker?: string;
  cue: string;
  text: string;
}

interface TtsRequestBody {
  mode?: "single" | "dual";
  voiceName?: string;
  secondaryVoiceName?: string;
  speakerAName?: string;
  speakerBName?: string;
  voiceBrief?: string;
  toneBrief?: string;
  pacingBrief?: string;
  styleDirection?: string;
  targetDurationSec?: number;
  beats?: BeatPayload[];
  fullScript?: string;
  scriptView?: "beats" | "full";
}

interface PolishRequestBody {
  targetSeconds?: number;
  voiceBrief?: string;
  toneBrief?: string;
  pacingBrief?: string;
  styleDirection?: string;
  script?: string;
  beats?: BeatPayload[];
  projectName?: string;
}

function getGenAIClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      apiVersion: "v1beta",
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function isWavBuffer(buf: Buffer): boolean {
  return (
    buf.length >= 44 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WAVE"
  );
}

function extractWavPcm(buf: Buffer): {
  pcm: Buffer;
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
} {
  if (!isWavBuffer(buf)) {
    return { pcm: buf, sampleRate: 24000, channels: 1, bitsPerSample: 16 };
  }

  let sampleRate = 24000;
  let channels = 1;
  let bitsPerSample = 16;
  let offset = 12;

  while (offset + 8 <= buf.length) {
    const chunkId = buf.subarray(offset, offset + 4).toString("ascii");
    const chunkSize = buf.readUInt32LE(offset + 4);
    const dataStart = offset + 8;

    if (chunkId === "fmt " && dataStart + 16 <= buf.length) {
      channels = buf.readUInt16LE(dataStart + 2);
      sampleRate = buf.readUInt32LE(dataStart + 4);
      bitsPerSample = buf.readUInt16LE(dataStart + 14);
    } else if (chunkId === "data") {
      const end = Math.min(dataStart + chunkSize, buf.length);
      return {
        pcm: buf.subarray(dataStart, end),
        sampleRate,
        channels,
        bitsPerSample,
      };
    }

    offset = dataStart + chunkSize + (chunkSize % 2);
  }

  return {
    pcm: buf.subarray(44),
    sampleRate,
    channels,
    bitsPerSample,
  };
}

function buildWavFromPcm(
  pcm: Buffer,
  sampleRate = 24000,
  channels = 1,
  bitsPerSample = 16
): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;

  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(pcm.length, 40);

  return Buffer.concat([header, pcm]);
}

function mergeAudioClips(base64Clips: string[]): {
  wavBase64: string;
  durationSec: number;
  sampleRate: number;
} {
  const buffers = base64Clips.map((b64) => Buffer.from(b64, "base64"));

  if (buffers.length === 1 && isWavBuffer(buffers[0])) {
    const info = extractWavPcm(buffers[0]);
    const byteRate = (info.sampleRate * info.channels * info.bitsPerSample) / 8;
    const durationSec = byteRate > 0 ? info.pcm.length / byteRate : 0;
    return {
      wavBase64: buffers[0].toString("base64"),
      durationSec: Number(durationSec.toFixed(2)),
      sampleRate: info.sampleRate,
    };
  }

  let sampleRate = 24000;
  let channels = 1;
  let bitsPerSample = 16;
  const pcmParts: Buffer[] = [];

  for (let i = 0; i < buffers.length; i++) {
    const info = extractWavPcm(buffers[i]);
    if (i === 0) {
      sampleRate = info.sampleRate;
      channels = info.channels;
      bitsPerSample = info.bitsPerSample;
    }
    pcmParts.push(info.pcm);
  }

  const combinedPcm = Buffer.concat(pcmParts);
  const combinedWav = buildWavFromPcm(
    combinedPcm,
    sampleRate,
    channels,
    bitsPerSample
  );
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const durationSec = byteRate > 0 ? combinedPcm.length / byteRate : 0;

  return {
    wavBase64: combinedWav.toString("base64"),
    durationSec: Number(durationSec.toFixed(2)),
    sampleRate,
  };
}

function composeStyleDirection(
  voiceBrief: string,
  toneBrief: string,
  pacingBrief: string,
  beatCue?: string
): string {
  const sections: string[] = [];
  if (voiceBrief.trim()) sections.push(`Voice: ${voiceBrief.trim()}`);
  if (toneBrief.trim()) sections.push(`Tone: ${toneBrief.trim()}`);
  if (pacingBrief.trim()) sections.push(`Pacing: ${pacingBrief.trim()}`);
  if (beatCue && beatCue.trim()) {
    sections.push(`Delivery for this line: ${beatCue.trim()}`);
  }
  return sections.join(" ");
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const status =
        typeof err === "object" && err !== null && "status" in err
          ? Number((err as { status?: number }).status)
          : 0;
      const isRetryable = status === 429 || status >= 500 || status === 0;
      if (!isRetryable || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 650 * attempt));
    }
  }
  throw lastError;
}

function formatApiError(err: unknown): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const status =
    typeof err === "object" && err !== null && "status" in err
      ? Number((err as { status?: number }).status)
      : 500;

  if (
    status === 403 ||
    rawMessage.includes("PERMISSION_DENIED") ||
    rawMessage.includes("API_KEY_INVALID")
  ) {
    return {
      status: 403,
      message:
        "API key permission error. Please check your Gemini API key in Settings > Secrets.",
    };
  }
  if (status === 429 || rawMessage.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message:
        "Rate limit reached on the Gemini TTS endpoint. Please wait a moment and try again.",
    };
  }
  if (status === 400) {
    return {
      status: 400,
      message: `Invalid synthesis request: ${rawMessage}`,
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMessage || "Voiceover synthesis failed. Please try again.",
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "4mb" }));

  app.post("/api/tts/generate", async (req, res) => {
    try {
      const body = (req.body ?? {}) as TtsRequestBody;
      const mode = body.mode === "dual" ? "dual" : "single";
      const voiceName = ALLOWED_VOICES.has(body.voiceName ?? "")
        ? (body.voiceName as string)
        : "Kore";
      const secondaryVoiceName = ALLOWED_VOICES.has(
        body.secondaryVoiceName ?? ""
      )
        ? (body.secondaryVoiceName as string)
        : "Puck";

      const speakerAName = (body.speakerAName || "Host A").trim();
      const speakerBName = (body.speakerBName || "Host B").trim();
      const voiceBrief = body.voiceBrief ?? "";
      const toneBrief = body.toneBrief ?? "";
      const pacingBrief = body.pacingBrief ?? "";

      const activeBeats = (body.beats ?? []).filter(
        (b) => b && typeof b.text === "string" && b.text.trim().length > 0
      );

      const useFullScript =
        mode === "single" &&
        body.scriptView === "full" &&
        typeof body.fullScript === "string" &&
        body.fullScript.trim().length > 0;

      if (!useFullScript && activeBeats.length === 0) {
        res.status(400).json({
          error: "Add at least one line of script copy before generating audio.",
        });
        return;
      }

      const ai = getGenAIClient();

      const baseStyle =
        typeof body.styleDirection === "string" && body.styleDirection.trim()
          ? body.styleDirection.trim()
          : composeStyleDirection(voiceBrief, toneBrief, pacingBrief);

      const targetSec =
        typeof body.targetDurationSec === "number" &&
        Number.isFinite(body.targetDurationSec)
          ? Math.max(15, Math.min(60, Math.round(body.targetDurationSec)))
          : null;

      const durationNote = targetSec
        ? `Target total duration: approximately ${targetSec} seconds. Pace the delivery and natural pauses so the complete read finishes smoothly near ${targetSec} seconds.`
        : "";

      const rawDirectStyle = [baseStyle, durationNote]
        .filter(Boolean)
        .join(" ");
      const directStyle = alignStyleWithVoiceGender(rawDirectStyle, voiceName);

      const parts = useFullScript
        ? [
            {
              text: body.fullScript!.trim(),
              speechMetadata: { style: directStyle },
            },
          ]
        : activeBeats.map((beat) => {
            const style = composeStyleDirection(
              voiceBrief,
              toneBrief,
              pacingBrief,
              beat.cue
            );
            if (mode === "dual") {
              const speaker =
                beat.speaker === speakerBName ? speakerBName : speakerAName;
              const lineText = beat.text.trim().startsWith(`${speaker}:`)
                ? beat.text.trim()
                : `${speaker}: ${beat.text.trim()}`;
              return {
                text: lineText,
                speechMetadata: {
                  speaker,
                  style,
                },
              };
            }
            return {
              text: beat.text.trim(),
              speechMetadata: {
                style,
              },
            };
          });

      const speechConfig =
        mode === "dual"
          ? {
              multiSpeakerVoiceConfig: {
                speakerVoiceConfigs: [
                  {
                    speaker: speakerAName,
                    voiceConfig: {
                      prebuiltVoiceConfig: { voiceName },
                    },
                  },
                  {
                    speaker: speakerBName,
                    voiceConfig: {
                      prebuiltVoiceConfig: { voiceName: secondaryVoiceName },
                    },
                  },
                ],
              },
            }
          : {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            };

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: "gemini-3.8-flash-tts",
          contents: [
            {
              role: "user",
              parts,
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig,
          },
        })
      );

      const responseParts = response.candidates?.[0]?.content?.parts ?? [];
      const audioClips: string[] = [];
      for (const part of responseParts) {
        if (part.inlineData?.data) {
          audioClips.push(part.inlineData.data);
        }
      }

      if (audioClips.length === 0) {
        res.status(502).json({
          error:
            "No audio data was returned by gemini-3.8-flash-tts. Try adjusting the script or direction brief.",
        });
        return;
      }

      const merged = mergeAudioClips(audioClips);

      res.json({
        audioBase64: merged.wavBase64,
        mimeType: "audio/wav",
        durationSec: merged.durationSec,
        sampleRate: merged.sampleRate,
        model: "gemini-3.8-flash-tts",
        voiceName,
        secondaryVoiceName: mode === "dual" ? secondaryVoiceName : undefined,
      });
    } catch (err: unknown) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post("/api/script/polish", async (req, res) => {
    try {
      const body = (req.body ?? {}) as PolishRequestBody;
      const targetSeconds = Math.max(
        15,
        Math.min(60, Math.round(Number(body.targetSeconds) || 15))
      );
      const targetWords = Math.round((targetSeconds / 60) * 150);
      const ai = getGenAIClient();

      // Simple full-script mode
      if (typeof body.script === "string" && body.script.trim().length > 0) {
        const prompt = [
          `You are a senior commercial voiceover copywriter.`,
          `Rewrite or adapt the script below so that when spoken aloud naturally, it lasts approximately ${targetSeconds} seconds (around ${targetWords} words).`,
          `Preserve the core message, brand name, and signature closing line if present. Return ONLY the spoken script text with clean paragraph spacing—no stage directions, labels, or markdown.`,
          body.styleDirection?.trim()
            ? `Voice & pacing direction:\n${body.styleDirection.trim()}`
            : "",
          `Original script:\n${body.script.trim()}`,
        ]
          .filter(Boolean)
          .join("\n\n");

        const response = await withRetry(() =>
          ai.models.generateContent({
            model: "gemini-4-hydrogen",
            contents: prompt,
          })
        );

        const adapted = (response.text ?? "").trim();
        if (!adapted) {
          res.status(502).json({ error: "Could not adapt script duration." });
          return;
        }
        res.json({ script: adapted });
        return;
      }

      const beats = (body.beats ?? []).filter((b) => b && b.text?.trim());
      if (beats.length === 0) {
        res.status(400).json({ error: "No script provided to fit." });
        return;
      }

      const prompt = [
        `You are a senior commercial copywriter and voiceover director.`,
        `Refine the following commercial voiceover beats so the full read lands cleanly around ${targetSeconds} seconds (approximately ${targetWords} words at a brisk SaaS-promo cadence).`,
        `Preserve the exact brand name, signature taglines, and beat rhythm.`,
        `Project: ${body.projectName || "Commercial Spot"}`,
        `Voice brief: ${body.voiceBrief || ""}`,
        `Tone brief: ${body.toneBrief || ""}`,
        `Pacing brief: ${body.pacingBrief || ""}`,
        `Current beats JSON:`,
        JSON.stringify(
          beats.map((b) => ({
            id: b.id,
            label: b.label,
            speaker: b.speaker,
            cue: b.cue,
            text: b.text,
          }))
        ),
      ].join("\n");

      const response = await withRetry(() =>
        ai.models.generateContent({
          model: "gemini-4-hydrogen",
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                beats: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      label: { type: Type.STRING },
                      cue: { type: Type.STRING },
                      text: { type: Type.STRING },
                    },
                    required: ["id", "label", "cue", "text"],
                  },
                },
              },
              required: ["beats"],
            },
          },
        })
      );

      const parsed = JSON.parse((response.text ?? "{}").trim()) as {
        beats?: Array<{ id: string; label: string; cue: string; text: string }>;
      };

      if (!parsed.beats || parsed.beats.length === 0) {
        res.status(502).json({ error: "Could not refine script beats." });
        return;
      }

      res.json({ beats: parsed.beats });
    } catch (err: unknown) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  const isProd = process.env.NODE_ENV === "production";
  const distDir = path.resolve(__dirname, "dist");

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get("/{*splat}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Dranzer Audio Generation listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
